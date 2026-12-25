// Sends "Sarah sent a message" to Sajjad's phone through Firebase Cloud Messaging. No message text is ever sent.
// Needs the FIREBASE_SERVICE_ACCOUNT environment variable (the whole private key file) in Vercel.
import crypto from "node:crypto";

let cached = { token: "", until: 0 };
const account = () => { try { return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || ""); } catch { return null; } };
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");

async function accessToken(sa) {
  if (Date.now() < cached.until) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 });
  const sig = crypto.sign("RSA-SHA256", Buffer.from(body), sa.private_key).toString("base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: body + "." + sig }) });
  if (!r.ok) throw new Error("google sign-in failed " + r.status);
  const j = await r.json();
  cached = { token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
  return cached.token;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const sa = account();
  // open /api/notify in a browser to check the setup
  if (req.method === "GET") return res.status(200).json({ ready: !!(sa && sa.private_key), project: sa ? sa.project_id : null });
  if (req.method !== "POST") return res.status(405).end();
  if (!sa) return res.status(503).json({ error: "not set up" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = null; } }
  const token = b && b.token;
  if (typeof token !== "string" || !/^[\w:-]{20,4096}$/.test(token)) return res.status(400).json({ error: "bad token" });
  try {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: "POST", headers: { Authorization: "Bearer " + await accessToken(sa), "Content-Type": "application/json" },
      body: JSON.stringify({ message: { token, notification: { title: "Sarah", body: "Sent you a message" }, android: { priority: "high", collapse_key: "gr-chat", notification: { tag: "gr-chat", sound: "default" } } } })
    });
    return res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status });
  } catch (e) { return res.status(502).json({ ok: false, error: String(e.message || e) }); }
}
