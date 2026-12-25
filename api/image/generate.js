/**
 * Free image generation  —  POST /api/image/generate      (Game Room v90)
 *
 * Runs as a Vercel serverless function (api/image/generate.js) and as an Express route in server.ts.
 * No npm packages: Node 18+ fetch and Buffer only. API keys stay on the server, never in the browser.
 *
 * Providers, tried in this order (a provider with no key set is skipped at once):
 *   1) Cloudflare Workers AI  flux-1-schnell   env: CF_ACCOUNT_ID + CF_API_TOKEN   (free daily allowance, no card)
 *      Backup accounts: CF_ACCOUNT_ID2 + CF_API_TOKEN2 (also ...3 and ...4). When one account's daily allowance is used up (or its token is
 *      refused) the next account answers, and the used-up one is left alone until 00:00 UTC, when Cloudflare refills it.
 *   2) Hugging Face (optional, usually NOT worth it)  env: HF_TOKEN   free accounts get under about $0.10 of credit a month, and FLUX.1-schnell
 *      was reportedly removed from its free route in July 2026. Skipped silently when no token is set; if you set one and it fails, the reason is shown.
 *   3) Pollinations (with key) gen.pollinations.ai   env: POLLINATIONS_API_KEY      (optional, free key from enter.pollinations.ai)
 *   +  "Best quality" (Nano Banana), only when the page asks for quality:"best" and Data saver is off. Uses the same POLLINATIONS_API_KEY and
 *      spends that account's free Pollen; model from env NANO_MODEL (default "nanobanana", reportedly also "nanobanana-2" / "nanobanana-pro").
 *      Google's own Gemini API has NO free tier for any Nano Banana model (checked against Google's pricing pages), so this goes through Pollinations.
 *      If it can't run (no key, out of Pollen) the normal providers above answer and the reason is shown.
 *   4) Pollinations (no key)   image.pollinations.ai                                (legacy anonymous endpoint, zero setup, can be throttled)
 *
 * Request  { prompt, style?, aspect?, seed?, lite?, provider? }
 * Response { imageDataUrl, mime, bytes, width, height, seed, provider, model, lite, elapsedMs }
 * Errors   { error: "friendly text", detail?: [...] }
 *
 * Notes
 *  - Cloudflare's flux-1-schnell documents only two inputs, prompt and steps (no width / height / seed), so only those are sent.
 *    It always draws a square; the page crops the picture to the chosen shape.
 *  - Each provider gets only part of the time budget, so one that hangs can never starve the next one.
 *  - Light protection: same-site requests only, 6 pictures per minute per visitor, and a daily cap per warm server instance.
 */

const MAX_IMAGE_BYTES = 2_500_000;                              // a weird response must never flood a slow phone
const PER_MINUTE = 6;
const DAILY_MAX = Math.max(20, parseInt(process.env.IMAGE_DAILY_MAX || "300", 10) || 300);

const STYLE_SUFFIXES = {
  auto: "",
  anime: ", anime illustration style, crisp line art, vibrant balanced colors",
  photo: ", realistic photograph, natural lighting, sharp focus, 35mm lens",
  sticker: ", cute vinyl sticker illustration, bold white outline, clean flat background, playful chibi style",
  pixel: ", retro 16-bit pixel art, crisp pixels, charming indie game aesthetic",
  sketch: ", clean pencil and ink sketchbook drawing, expressive hand-drawn shading",
  watercolor: ", soft watercolor painting, delicate brush texture, warm pastel wash",
};

const ASPECT_SIZES = {
  normal: { "1:1": [768, 768], "4:3": [768, 576], "3:4": [576, 768], "16:9": [896, 512], "9:16": [512, 896] },
  lite:   { "1:1": [512, 512], "4:3": [512, 384], "3:4": [384, 512], "16:9": [640, 360], "9:16": [360, 640] },   // about half the pixels: faster and much smaller
};

/* ---------- small helpers ---------- */
function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

const cleanText = (raw, maxLen) => String(raw || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, maxLen);
const short = (s, n = 140) => String(s || "").replace(/\s+/g, " ").slice(0, n);

async function fetchWithTimeout(url, options, timeoutMs) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new Error("timeout")), timeoutMs);
  try { return await fetch(url, { ...options, signal: ac.signal }); }
  finally { clearTimeout(timer); }
}

async function readImageBytes(res, fallbackMime) {
  const ct = String(res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok) {
    let detail = "";
    try { detail = short(await res.text(), 160); } catch {}
    throw new Error(`HTTP ${res.status}${detail ? ": " + detail : ""}`);
  }
  if (ct && !ct.startsWith("image/") && !ct.includes("octet-stream")) {
    let detail = "";
    try { detail = short(await res.text(), 120); } catch {}
    throw new Error(`Not an image (${ct})${detail ? ": " + detail : ""}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 512) throw new Error("Empty or invalid image returned");
  if (buf.length > MAX_IMAGE_BYTES) throw new Error("Image larger than the safety limit");
  return { buf, mime: ct.startsWith("image/") ? ct.split(";")[0].trim() : fallbackMime };
}

/* Real size of a PNG / JPEG, read from its header (so the page can tell whether the provider honoured the shape) */
function imageSize(buf) {
  try {
    if (buf[0] === 0x89 && buf[1] === 0x50) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m === 0xff) { i++; continue; }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch {}
  return null;
}

/* Plain-language reason for a Cloudflare failure, shown in the picture window so a skipped provider is never a mystery */
function cfReason(status, why) {
  const w = String(why || "");
  if (status === 401 || status === 403 || /authenticat|permission|unauthori/i.test(w)) return "token not accepted: create it from the \"Workers AI\" template and check the Account ID";
  if (status === 404) return "Account ID looks wrong (HTTP 404)";
  if (status === 429 || /allocation|quota|limit|neurons/i.test(w)) return "free daily allowance used up (HTTP " + status + ")";
  return "HTTP " + status + (w ? ": " + short(w, 90) : "");
}

/* ---------- Provider 1: Cloudflare Workers AI ---------- */
/* Cloudflare accounts: CF_ACCOUNT_ID / CF_API_TOKEN, then the same names ending in 2, 3, 4. */
const CF_SUFFIXES = ["", "2", "3", "4"];
const cfCreds = sx => ({ id: (process.env["CF_ACCOUNT_ID" + sx] || "").trim(), token: (process.env["CF_API_TOKEN" + sx] || "").trim() });
const cfHas = sx => { const c = cfCreds(sx); return !!(c.id && c.token); };

/* An account that is used up (or refused) is left alone for a while, so the next picture does not waste time on it (per warm server instance) */
const resting = new Map();                                                            // key -> { until, note }
function restOf(key) { const r = resting.get(key); if (!r) return null; if (Date.now() >= r.until) { resting.delete(key); return null; } return r; }
export function resetCloudflareRest() { resting.clear(); }                           // used by the tests
function cfRest(status, why) {
  const w = String(why || "");
  if (status === 429 || /allocation|quota|neurons|daily/i.test(w)) { const d = new Date(); return { until: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1), note: "used up for today (back at 00:00 UTC)" }; }
  if (status === 401 || status === 403) return { until: Date.now() + 15 * 60000, note: "token refused, paused for 15 minutes" };
  return null;                                                                       // timeouts and server errors are not "used up": try again next time
}

async function tryCloudflare({ id: accountId, token }, { prompt, lite, timeoutMs }) {
  const model = "@cf/black-forest-labs/flux-1-schnell";
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`;
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: lite ? 4 : 6 }),            // ONLY the documented inputs (prompt, steps); without a seed every call is a fresh picture
  }, timeoutMs);

  const ct = String(res.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("application/json")) {
    const data = await res.json().catch(() => null);
    const b64 = data && data.result && data.result.image;
    if (!res.ok || !b64) {
      const why = data && Array.isArray(data.errors) && data.errors[0] && data.errors[0].message;
      const e = new Error(cfReason(res.status, why)); e.rest = cfRest(res.status, why); throw e;
    }
    const buf = Buffer.from(b64, "base64");
    if (buf.length < 512) throw new Error("Cloudflare returned an empty image");
    if (buf.length > MAX_IMAGE_BYTES) throw new Error("Cloudflare image too large");
    return { buf, mime: "image/jpeg", provider: "cloudflare", model: "flux-1-schnell" };
  }
  const img = await readImageBytes(res, "image/jpeg");
  return { ...img, provider: "cloudflare", model: "flux-1-schnell" };
}

/* ---------- Provider 2: Hugging Face Inference ---------- */
async function tryHuggingFace({ prompt, width, height, seed, lite, timeoutMs }) {
  const token = (process.env.HF_TOKEN || "").trim();
  const models = lite ? ["black-forest-labs/FLUX.1-schnell"] : ["black-forest-labs/FLUX.1-schnell", "stabilityai/stable-diffusion-xl-base-1.0"];
  const t0 = Date.now();
  let lastErr = null;
  for (const model of models) {
    const left = timeoutMs - (Date.now() - t0);
    if (left < 2500) break;
    try {
      const res = await fetchWithTimeout(`https://router.huggingface.co/hf-inference/models/${model}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "image/jpeg,image/png" },
        body: JSON.stringify({ inputs: prompt, parameters: { width, height, num_inference_steps: model.includes("schnell") ? 4 : 20, seed } }),
      }, left);
      const img = await readImageBytes(res, "image/jpeg");
      return { ...img, provider: "huggingface", model: model.split("/")[1] || model };
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error("Hugging Face generation failed");
}

/* ---------- Provider 3 + 4: Pollinations ---------- */
async function tryPollinationsKey({ prompt, width, height, seed, timeoutMs }) {
  const key = (process.env.POLLINATIONS_API_KEY || "").trim();
  const qs = new URLSearchParams({ model: "flux", width: String(width), height: String(height), seed: String(seed), nologo: "true" });
  const res = await fetchWithTimeout(`https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${qs}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: "image/jpeg,image/webp,image/png" },
  }, timeoutMs);
  const img = await readImageBytes(res, "image/jpeg");
  return { ...img, provider: "pollinations", model: "flux" };
}

async function tryPollinationsAnon({ prompt, width, height, seed, lite, timeoutMs }) {
  const model = lite ? "turbo" : "flux";
  const qs = new URLSearchParams({ model, width: String(width), height: String(height), seed: String(seed), nologo: "true", enhance: "false" });
  const res = await fetchWithTimeout(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${qs}`, {
    headers: { Accept: "image/jpeg,image/webp,image/png", "User-Agent": "GameRoom-App/1.0" },
  }, timeoutMs);
  const img = await readImageBytes(res, "image/jpeg");
  return { ...img, provider: "pollinations", model };
}

/* ---------- Optional "Best quality": Nano Banana through Pollinations (needs the free key; spends its free Pollen) ---------- */
function nanoReason(status, why) {
  const w = String(why || "");
  if (status === 401 || status === 403) return "key not accepted (check POLLINATIONS_API_KEY)";
  if (status === 402 || /pollen|balance|insufficient|payment/i.test(w)) return "out of free Pollen for now (it refills over time)";
  if (status === 429) return "rate limited, try again in a minute (HTTP 429)";
  return "HTTP " + status + (w ? ": " + short(w, 90) : "");
}
async function tryNanoBanana({ prompt, width, height, seed, timeoutMs }) {
  const key = (process.env.POLLINATIONS_API_KEY || "").trim();
  const model = cleanText(process.env.NANO_MODEL, 40).replace(/[^a-z0-9._-]/gi, "") || "nanobanana";
  const qs = new URLSearchParams({ model, width: String(width), height: String(height), seed: String(seed), nologo: "true" });
  const res = await fetchWithTimeout(`https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${qs}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: "image/jpeg,image/webp,image/png" },
  }, timeoutMs);
  if (!res.ok) { let why = ""; try { why = short(await res.text(), 160); } catch {} throw new Error(nanoReason(res.status, why)); }
  const img = await readImageBytes(res, "image/jpeg");
  return { ...img, provider: "pollinations", model };
}
const NANO = { name: "nano banana", group: "nano", on: () => !!(process.env.POLLINATIONS_API_KEY || "").trim(), run: tryNanoBanana };

const CLOUDFLARE = CF_SUFFIXES.map((sx, i) => ({
  name: i === 0 ? "cloudflare" : `cloudflare #${i + 1}`, group: "cloudflare", restKey: "cf" + sx,
  ...(i === 0 ? { setup: "not set up (CF_ACCOUNT_ID and CF_API_TOKEN missing in Vercel)" } : {}),
  configured: () => cfHas(sx),
  on: () => cfHas(sx) && !restOf("cf" + sx),
  run: o => tryCloudflare(cfCreds(sx), o),
}));

const PROVIDERS = [
  ...CLOUDFLARE,
  { name: "huggingface",  group: "huggingface",  on: () => !!(process.env.HF_TOKEN || "").trim(),            run: tryHuggingFace },
  { name: "pollinations (key)", group: "pollinations", on: () => !!(process.env.POLLINATIONS_API_KEY || "").trim(), run: tryPollinationsKey },
  { name: "pollinations", group: "pollinations", on: () => true,                                             run: tryPollinationsAnon },
];

/**
 * Reusable core. Also used by api/gemini/chat.js so an AI chat "draw me ..." request tries the free providers first.
 * opts: { prompt, style, aspect, seed, lite, provider, timeoutMs }
 */
export async function generateFreeImage(opts = {}) {
  const startedAt = Date.now();
  const basePrompt = cleanText(opts.prompt, 500);
  if (!basePrompt) { const e = new Error("Please describe the image you want to create."); e.statusCode = 400; throw e; }

  const lite = !!opts.lite;
  const styleKey = Object.prototype.hasOwnProperty.call(STYLE_SUFFIXES, opts.style) ? opts.style : "auto";
  const aspectKey = Object.prototype.hasOwnProperty.call(ASPECT_SIZES.normal, opts.aspect) ? opts.aspect : "1:1";
  const [width, height] = (lite ? ASPECT_SIZES.lite : ASPECT_SIZES.normal)[aspectKey];
  const seed = Number.isFinite(+opts.seed) && +opts.seed > 0 ? Math.floor(+opts.seed) % 2147483647 : 1 + Math.floor(Math.random() * 2147483646);
  const fullPrompt = (basePrompt + STYLE_SUFFIXES[styleKey]).slice(0, 620);
  const wanted = cleanText(opts.provider, 24).toLowerCase() || "auto";
  const budget = Number.isFinite(+opts.timeoutMs) ? Math.min(25000, Math.max(4000, +opts.timeoutMs)) : (lite ? 14000 : 22000);

  const candidates = PROVIDERS.filter(p => wanted === "auto" || p.group === wanted);
  const active = candidates.filter(p => p.on());
  const notes = [];
  if (String(opts.quality) === "best" && !lite && wanted === "auto") {                 // opt-in "Best quality": Nano Banana first, the free providers behind it
    if (NANO.on()) active.unshift(NANO);
    else notes.push("nano banana: needs POLLINATIONS_API_KEY (a free key from enter.pollinations.ai)");
  }                                                                   // why a provider was skipped or failed: shown in the picture window
  if (wanted === "auto") {
    const anyCf = CLOUDFLARE.some(p => p.configured());
    for (const p of candidates) {
      const set = p.configured ? p.configured() : p.on();
      const r = set && p.restKey && restOf(p.restKey);
      if (r) notes.push(`${p.name}: ${r.note}`);                                       // an account that is resting until tomorrow
      else if (!set && p.setup && !(p.group === "cloudflare" && anyCf)) notes.push(`${p.name}: ${p.setup}`);
    }
  }
  if (!active.length) { const e = new Error("Unknown image provider."); e.statusCode = 400; throw e; }

  for (let i = 0; i < active.length; i++) {
    const remaining = budget - (Date.now() - startedAt);
    if (remaining < 2500) break;
    const last = i === active.length - 1;
    const timeoutMs = Math.min(last ? remaining : Math.max(3000, remaining * 0.6), 18000);   // a hung provider can't use up the whole budget
    try {
      const out = await active[i].run({ prompt: fullPrompt, width, height, seed, lite, timeoutMs });
      const real = imageSize(out.buf) || { width, height };
      return {
        imageDataUrl: `data:${out.mime};base64,${out.buf.toString("base64")}`,
        mime: out.mime, bytes: out.buf.length, width: real.width, height: real.height,
        seed, provider: out.provider, model: out.model, lite, elapsedMs: Date.now() - startedAt,
        ...(notes.length ? { notes } : {}),
      };
    } catch (err) {
      if (err && err.rest && active[i].restKey) resting.set(active[i].restKey, err.rest);
      notes.push(`${active[i].name}: ${short(err && err.message ? err.message : err, 140)}`);
    }
  }
  const e = new Error("Couldn't draw that right now. Please try again in a minute.");
  e.statusCode = 502; e.detail = notes;
  throw e;
}

/* ---------- light protection for the public endpoint ---------- */
const visits = new Map();
let dayStart = Date.now(), dayCount = 0;
function tooMany(req) {
  const now = Date.now();
  if (now - dayStart > 86400000) { dayStart = now; dayCount = 0; }
  if (dayCount >= DAILY_MAX) return "The daily image limit is reached for now. Try again tomorrow.";
  const ip = String(req.headers["x-forwarded-for"] || (req.socket && req.socket.remoteAddress) || "?").split(",")[0].trim();
  const recent = (visits.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= PER_MINUTE) return "That's a lot of pictures in a minute. Wait a little and try again.";
  recent.push(now); visits.set(ip, recent); dayCount++;
  if (visits.size > 500) for (const [k, v] of visits) if (!v.length || now - v[v.length - 1] > 60000) visits.delete(k);
  return "";
}

function sameSite(req) {
  const origin = req.headers.origin;
  if (!origin) return true;                                                           // not a browser cross-site call
  try {
    const h = new URL(origin).host, host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    return h === host || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h);
  } catch { return false; }
}

export default async function handler(req, res) {
  if (!sameSite(req)) return sendJson(res, 403, { error: "Not allowed from this site." });
  if (req.method === "GET") {                                                          // open /api/image/generate in a browser to see what is set up
    return sendJson(res, 200, { providers: [...PROVIDERS, NANO].filter(p => !(p.group === "cloudflare" && p.name !== "cloudflare" && !p.configured())).map(p => {
      const set = p.configured ? p.configured() : p.on();
      return { name: p.name, configured: !!set, ...(set && p.restKey && restOf(p.restKey) ? { resting: restOf(p.restKey).note } : {}) };
    }) });
  }
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
  const limited = tooMany(req);
  if (limited) return sendJson(res, 429, { error: limited });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  try {
    const result = await generateFreeImage({
      prompt: body.prompt, style: body.style, aspect: body.aspect, seed: body.seed, lite: body.lite, provider: body.provider, quality: body.quality,
    });
    return sendJson(res, 200, result);
  } catch (err) {
    const status = err && err.statusCode ? err.statusCode : 500;
    const msg = err && err.name === "AbortError" ? "Image generation timed out. Please try again." : (err && err.message) || "Could not generate the image.";
    return sendJson(res, status, { error: msg, ...(err && err.detail ? { detail: err.detail } : {}) });
  }
}
