/* Game code, loaded only when a game is opened. Kept out of index.html so the app starts faster. */
window.__gameStubs = Object.assign({}, GAMES);
/* ---------- Chess rules (squares are 0-63, row 0 = black's side) ---------- */
const CH_N = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const CH_B = [[1,1],[1,-1],[-1,1],[-1,-1]], CH_R = [[1,0],[-1,0],[0,1],[0,-1]];
const CH_D = { B: CH_B, R: CH_R, Q: CH_B.concat(CH_R), K: CH_B.concat(CH_R) };

function chGen(b, i, ep, cr, attackOnly) {
  const p = b[i], col = p[0], t = p[1], r = i >> 3, c = i & 7, out = [];
  const add = (nr, nc) => {
    if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return false;
    const j = nr * 8 + nc, q = b[j];
    if (q && q[0] === col) return false;
    out.push(j); return !q;
  };
  if (t === "P") {
    const d = col === "w" ? -1 : 1;
    for (const dc of [-1, 1]) {
      const nr = r + d, nc = c + dc;
      if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
      const j = nr * 8 + nc;
      if (attackOnly || (b[j] && b[j][0] !== col) || j === ep) out.push(j);
    }
    if (!attackOnly) {
      const j = (r + d) * 8 + c;
      if (!b[j]) { out.push(j); if (r === (col === "w" ? 6 : 1) && !b[j + d * 8]) out.push(j + d * 8); }
    }
  } else if (t === "N") {
    CH_N.forEach(([dr, dc]) => add(r + dr, c + dc));
  } else {
    CH_D[t].forEach(([dr, dc]) => {
      let nr = r + dr, nc = c + dc;
      while (add(nr, nc) && t !== "K") { nr += dr; nc += dc; }
    });
    if (t === "K" && !attackOnly && cr) {
      const h = col === "w" ? 60 : 4, en = col === "w" ? "b" : "w";
      if (i === h && !chAttacked(b, h, en)) {
        if (cr[col + "K"] && !b[h + 1] && !b[h + 2] && b[h + 3] === col + "R" && !chAttacked(b, h + 1, en) && !chAttacked(b, h + 2, en)) out.push(h + 2);
        if (cr[col + "Q"] && !b[h - 1] && !b[h - 2] && !b[h - 3] && b[h - 4] === col + "R" && !chAttacked(b, h - 1, en) && !chAttacked(b, h - 2, en)) out.push(h - 2);
      }
    }
  }
  return out;
}

function chAttacked(b, sq, by) {
  for (let j = 0; j < 64; j++) if (b[j] && b[j][0] === by && chGen(b, j, -1, null, true).includes(sq)) return true;
  return false;
}
function chInCheck(b, col) { return chAttacked(b, b.indexOf(col + "K"), col === "w" ? "b" : "w"); }

function chDo(b, f, t, ep) {
  const n = b.slice(), p = n[f];
  n[t] = p; n[f] = null;
  if (p[1] === "P" && t === ep) n[t + (p[0] === "w" ? 8 : -8)] = null;           // en passant
  if (p[1] === "K" && Math.abs(t - f) === 2) { const rf = t > f ? f + 3 : f - 4, rt = t > f ? f + 1 : f - 1; n[rt] = n[rf]; n[rf] = null; }
  if (p[1] === "P" && (t >> 3 === 0 || t >> 3 === 7)) n[t] = p[0] + "Q";          // promote to queen
  return n;
}

function chLegal(s, i) {
  const p = s.cells[i]; if (!p) return [];
  return chGen(s.cells, i, s.ep, s.cr).filter(t => !chInCheck(chDo(s.cells, i, t, s.ep), p[0]));
}

/* ---------- More games ---------- */
/* ---------- Uno (2 players, shared seed keeps both decks identical) ---------- */
const rng = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const unoDeck = n => { const d = []; "RYGB".split("").forEach(c => { d.push(c + 0); for (let v = 1; v < 10; v++) d.push(c + v, c + v); ["s", "r", "+"].forEach(x => d.push(c + x, c + x)); });
  for (let i = 0; i < 4; i++) d.push("W", "W4");
  const r = rng(seed + round * 97 + n); for (let i = d.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [d[i], d[j]] = [d[j], d[i]]; } return d; };
const unoOk = (u, c) => c[0] === "W" || c[0] === u.col || (u.top[0] !== "W" && c[1] === u.top[1]);
GAMES.uno = {
  name: "Uno", tag: "Cards · 2 players", blurb: "Match colour or number. Skip, +2, wilds and +4 included. Empty your hand to win.",
  cols: 1, rows: 0, uno: true,
  icon: `<svg viewBox="0 0 72 72"><rect width="72" height="72" fill="#1d4455"/><rect x="18" y="10" width="36" height="52" rx="7" fill="#ff6b57" stroke="#fff" stroke-width="2"/><text x="36" y="43" font-size="17" font-weight="700" text-anchor="middle" fill="#fff">UNO</text></svg>`,
  start() { const d = unoDeck(0), h = { host: d.splice(0, 7), guest: d.splice(0, 7) }; const t = d.splice(d.findIndex(c => c[0] !== "W" && /\d/.test(c[1])), 1)[0]; return { deck: d, hand: h, top: t, col: t[0], n: 1 }; },
  apply(s, m, role) {
    const u = s.cells, h = u.hand[role], o = u.hand[other(role)];
    const draw = (a, n) => { for (; n--;) { if (!u.deck.length) u.deck = unoDeck(u.n++); a.push(u.deck.pop()); } };
    if (m.d) { draw(h, 1); return 0; }
    const c = h[m.p]; if (!c || !unoOk(u, c)) return null;
    h.splice(m.p, 1); u.top = c; u.col = c[0] === "W" ? ("RYGB".includes(m.c) && m.c ? m.c : "R") : c[0];
    if (c[1] === "s" || c[1] === "r") s.keep = true;
    if (c[1] === "+") { draw(o, 2); s.keep = true; }
    if (c === "W4") { draw(o, 4); s.keep = true; }
    return 0;
  },
  after(s, role) { return s.cells.hand[role].length ? null : "win"; }
};
function unoUI() {
  const u = S.cells, me = u.hand[myRole], my = S.turn === myRole && !S.winner, cc = { R: "#ff6b57", Y: "#ffd23f", G: "#5fd3b5", B: "#4aa3df", W: "#33474f" };
  const lab = c => c === "W" ? "★" : c === "W4" ? "+4" : ({ s: "⊘", r: "⇄", "+": "+2" })[c[1]] || c[1];
  const card = (c, k, x) => `<button class="uc${x || ""}" ${k != null ? `data-k="${k}"` : ""} style="background:${cc[c[0]]}">${lab(c)}</button>`;
  $("board").innerHTML = `<div>${dnH(oppName)}: ${u.hand[other(myRole)].length} cards</div>
    <div class="um"><button class="uc back" data-d="1" ${my ? "" : "disabled"}>Draw</button>${card(u.top)}<span class="ucol" style="background:${cc[u.col]}"></span></div>
    ${S.pick != null ? `<div class="up">${"RYGB".split("").map(c => `<button class="uc" data-c="${c}" style="background:${cc[c]}"></button>`).join("")}</div>` : ""}
    <div class="uh">${me.map((c, k) => card(c, k, my && unoOk(u, c) ? " ok" : "")).join("")}</div>`;
}
function rvFlips(c, i, role) {
  const r = i >> 3, x = i & 7, out = [];
  for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
    if (!dx && !dy) continue;
    let y = r + dy, z = x + dx; const t = [];
    while (y >= 0 && y < 8 && z >= 0 && z < 8 && c[y * 8 + z] && c[y * 8 + z] !== role) { t.push(y * 8 + z); y += dy; z += dx; }
    if (t.length && y >= 0 && y < 8 && z >= 0 && z < 8 && c[y * 8 + z] === role) out.push(...t);
  }
  return out;
}
const rvHas = (c, role) => c.some((v, i) => !v && rvFlips(c, i, role).length);
GAMES.reversi = {
  name: "Reversi", tag: "8 × 8 board", blurb: "Trap your opponent's discs between yours to flip them. Most discs wins.",
  cols: 8, rows: 8,
  icon: `<svg viewBox="0 0 72 72"><rect width="72" height="72" fill="#2f7a68"/><g fill="#245c4e"><circle cx="18" cy="18" r="8"/><circle cx="54" cy="18" r="8"/><circle cx="18" cy="54" r="8"/><circle cx="54" cy="54" r="8"/></g>
    <circle cx="30" cy="30" r="8" fill="#ff6b57"/><circle cx="44" cy="30" r="8" fill="#ffd23f"/><circle cx="30" cy="44" r="8" fill="#ffd23f"/><circle cx="44" cy="44" r="8" fill="#ff6b57"/></svg>`,
  label: () => "", moveFor: i => i,
  start() { const b = Array(64).fill(null); b[27] = b[36] = "host"; b[28] = b[35] = "guest"; return b; },
  apply(s, m, role) {
    if (s.cells[m]) return null;
    const f = rvFlips(s.cells, m, role); if (!f.length) return null;
    s.cells[m] = role; f.forEach(j => s.cells[j] = role); return m;
  },
  after(s, role) {
    const o = other(role); s.pass = false;
    if (rvHas(s.cells, o)) return null;
    if (rvHas(s.cells, role)) { s.keep = true; s.pass = true; return null; }
    const h = s.cells.filter(v => v === "host").length, g = s.cells.filter(v => v === "guest").length;
    s.note = h + " – " + g;
    if (h === g) return "draw";
    s.wr = h > g ? "host" : "guest"; return "win";
  }
};

/* ---------- v86: Live Doodle + Dots & Boxes + Checkers + Word Duel + Memory Match ---------- */
/* ================= 1. LIVE DOODLE / SKETCH PAD ================= */
const DDL_COLORS = ["#111111", "#e63946", "#2a9d8f", "#2563eb", "#f4a261", "#9b5de5", "#ffffff"];
const DDL_WORDS = [
  "cat","house","pizza","rocket","umbrella","guitar","rainbow","bicycle","coffee","octopus",
  "glasses","cactus","snowman","camera","crown","butterfly","burger","island","moon","train",
  "ghost","flower","headphones","lighthouse","penguin","cake","key","cloud","dragon","boat"
];

let ddlLive = { strokes: [], cur: null, color: 0, size: 8, mode: "coop", word: "", drawer: "host", guesses: [], solvedBy: null };

function ddlDrawStroke(ctx, st, w, h) {
  if (!st || st.length < 4) return;
  const col = DDL_COLORS[st[0]] || "#111", lw = Math.max(1, (st[1] / 1000) * Math.min(w, h));
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo((st[2] / 1000) * w, (st[3] / 1000) * h);
  if (st.length === 4) ctx.lineTo((st[2] / 1000) * w + 0.1, (st[3] / 1000) * h);
  else for (let i = 4; i < st.length; i += 2) ctx.lineTo((st[i] / 1000) * w, (st[i + 1] / 1000) * h);
  ctx.stroke();
}

function ddlRepaint(cv, strokes, cur) {
  if (!cv) return;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cv.width, cv.height);
  for (const st of strokes) ddlDrawStroke(ctx, st, cv.width, cv.height);
  if (cur) ddlDrawStroke(ctx, cur, cv.width, cv.height);
}

/* Converts vector strokes into a tiny compressed JPEG (<15 KB) to send into DM chat */
function ddlSendToChat(strokes) {
  if (!strokes.length || typeof sendPhoto !== "function") return;
  const c = document.createElement("canvas"); c.width = 480; c.height = 360;
  ddlRepaint(c, strokes, null);
  c.toBlob(blob => {
    if (!blob) return;
    const f = new File([blob], "doodle.jpg", { type: "image/jpeg" });
    sendPhoto(f, true);
    if (typeof clockToast === "function") clockToast("Doodle sent to chat!");
  }, "image/jpeg", 0.65);
}

GAMES.doodle = {
  name: "Live Doodle", tag: "Draw / Guess", blurb: "Draw together live or play Draw & Guess using tiny vector strokes.",
  cols: 1, rows: 1, doodle: true,
  icon: `<svg viewBox="0 0 72 72"><rect width="72" height="72" fill="#2b2d42"/><path d="M16 50c8-18 18-24 26-10s12 4 14-12" fill="none" stroke="#ff6b57" stroke-width="5" stroke-linecap="round"/><circle cx="20" cy="22" r="5" fill="#ffd23f"/><circle cx="34" cy="18" r="4" fill="#5fd3b5"/></svg>`,
  start() {
    ddlLive = { strokes: [], cur: null, color: 0, size: 8, mode: "coop", word: DDL_WORDS[((seed || 1) + (round || 0)) % DDL_WORDS.length], drawer: "host", guesses: [], solvedBy: null };
    return { ok: true };
  },
  apply() { return null; },
  after() { return null; }
};

function onDoodleNet(d) {
  if (!d || d.t !== "doodle") return;
  if (d.act === "stroke" && Array.isArray(d.st)) { ddlLive.strokes.push(d.st); ddlLive.cur = null; }
  else if (d.act === "live" && Array.isArray(d.st)) ddlLive.cur = d.st;
  else if (d.act === "undo") ddlLive.strokes.pop();
  else if (d.act === "clear") { ddlLive.strokes = []; ddlLive.cur = null; }
  else if (d.act === "mode") {
    ddlLive.mode = d.mode; ddlLive.drawer = d.drawer || "host"; ddlLive.word = d.word || "";
    ddlLive.strokes = []; ddlLive.cur = null; ddlLive.guesses = []; ddlLive.solvedBy = null;
  } else if (d.act === "guess") {
    const g = String(d.text || "").trim();
    if (!g) return;
    ddlLive.guesses.push({ by: d.by || oppName, text: g });
    if (ddlLive.word && g.toLowerCase() === ddlLive.word.toLowerCase() && !ddlLive.solvedBy) {
      ddlLive.solvedBy = d.by || oppName;
      scores[other(myRole)]++;
    }
  }
  const cv = $("ddlCv");
  if (cv && d.act !== "guess" && d.act !== "mode") ddlRepaint(cv, ddlLive.strokes, ddlLive.cur);
  else if (G && G.doodle) doodleUI();
}

function doodleUI() {
  const b = $("board");
  const isGuess = ddlLive.mode === "guess";
  const canDraw = !isGuess || ddlLive.drawer === myRole;
  const wordTxt = !isGuess ? "Free Draw (both can draw)"
    : ddlLive.solvedBy ? `${ddlLive.solvedBy} guessed "${ddlLive.word}"!`
    : canDraw ? `Draw this: ${ddlLive.word.toUpperCase()}`
    : `Guess ${dnH(oppName)}'s drawing!`;

  $("score").textContent = scores[myRole] + " : " + scores[other(myRole)];
  $("status").textContent = isGuess ? "Draw & Guess" : "Draw together live";

  b.innerHTML = `<div class="ddl-wrap">
    <div class="ddl-bar">
      <button type="button" id="ddlModeBtn">${isGuess ? "Switch to Free Draw" : "Play Draw & Guess"}</button>
      ${isGuess ? `<button type="button" id="ddlNextBtn">New Word</button>` : ""}
      <button type="button" id="ddlChatBtn">Send to Chat</button>
    </div>
    <div class="ddl-tag">${wordTxt}</div>
    <canvas id="ddlCv" class="ddl-cv" width="600" height="450"></canvas>
    ${canDraw ? `<div class="ddl-bar">
      <div class="ddl-cols" id="ddlCols">${DDL_COLORS.map((c, i) => `<button type="button" class="ddl-sw${ddlLive.color === i ? " on" : ""}" data-ci="${i}" style="background:${c}"></button>`).join("")}</div>
      <div style="display:flex;gap:5px">
        <button type="button" id="ddlSizeBtn">${ddlLive.size === 8 ? "Thin" : ddlLive.size === 18 ? "Med" : "Thick"}</button>
        <button type="button" id="ddlUndoBtn">Undo</button>
        <button type="button" id="ddlClrBtn">Clear</button>
      </div>
    </div>` : ""}
    ${isGuess ? `<form class="ddl-guess" id="ddlGuessF">
      <input id="ddlGuessIn" placeholder="${canDraw ? "Guesses show here…" : "Type your guess…"}" ${canDraw || ddlLive.solvedBy ? "disabled" : ""} autocomplete="off">
      ${!canDraw && !ddlLive.solvedBy ? `<button type="submit">Guess</button>` : ""}
    </form>
    <div style="font-size:.82rem;color:var(--muted);max-height:70px;overflow:auto">${ddlLive.guesses.slice(-5).map(g => `<div><b>${g.by}:</b> ${g.text}</div>`).join("")}</div>` : ""}
  </div>`;

  const cv = $("ddlCv");
  ddlRepaint(cv, ddlLive.strokes, ddlLive.cur);

  $("ddlModeBtn").onclick = () => {
    ddlLive.mode = isGuess ? "coop" : "guess";
    ddlLive.drawer = myRole;
    ddlLive.word = DDL_WORDS[Math.floor(Math.random() * DDL_WORDS.length)];
    ddlLive.strokes = []; ddlLive.cur = null; ddlLive.guesses = []; ddlLive.solvedBy = null;
    conn.send({ t: "doodle", act: "mode", mode: ddlLive.mode, drawer: ddlLive.drawer, word: ddlLive.word });
    doodleUI();
  };
  if ($("ddlNextBtn")) $("ddlNextBtn").onclick = () => {
    ddlLive.drawer = other(ddlLive.drawer);
    ddlLive.word = DDL_WORDS[Math.floor(Math.random() * DDL_WORDS.length)];
    ddlLive.strokes = []; ddlLive.cur = null; ddlLive.guesses = []; ddlLive.solvedBy = null;
    conn.send({ t: "doodle", act: "mode", mode: "guess", drawer: ddlLive.drawer, word: ddlLive.word });
    doodleUI();
  };
  $("ddlChatBtn").onclick = () => ddlSendToChat(ddlLive.strokes);

  if (canDraw) {
    $("ddlCols").onclick = e => {
      const btn = e.target.closest("[data-ci]"); if (!btn) return;
      ddlLive.color = +btn.dataset.ci;
      b.querySelectorAll(".ddl-sw").forEach(x => x.classList.toggle("on", +x.dataset.ci === ddlLive.color));
    };
    $("ddlSizeBtn").onclick = () => { ddlLive.size = ddlLive.size === 8 ? 18 : ddlLive.size === 18 ? 34 : 8; doodleUI(); };
    $("ddlUndoBtn").onclick = () => { ddlLive.strokes.pop(); ddlRepaint(cv, ddlLive.strokes, null); conn.send({ t: "doodle", act: "undo" }); };
    $("ddlClrBtn").onclick = () => { ddlLive.strokes = []; ddlRepaint(cv, ddlLive.strokes, null); conn.send({ t: "doodle", act: "clear" }); };

    let drawing = false, cur = null, lastSent = 0;
    const pt = ev => {
      const r = cv.getBoundingClientRect();
      return [Math.max(0, Math.min(1000, Math.round(((ev.clientX - r.left) / r.width) * 1000))),
              Math.max(0, Math.min(1000, Math.round(((ev.clientY - r.top) / r.height) * 1000)))];
    };
    cv.onpointerdown = ev => {
      ev.preventDefault(); cv.setPointerCapture(ev.pointerId);
      const [x, y] = pt(ev); drawing = true; cur = [ddlLive.color, ddlLive.size, x, y];
      ddlRepaint(cv, ddlLive.strokes, cur);
    };
    cv.onpointermove = ev => {
      if (!drawing || !cur) return;
      const [x, y] = pt(ev), lx = cur[cur.length - 2], ly = cur[cur.length - 1];
      if (Math.hypot(x - lx, y - ly) < 6) return;
      cur.push(x, y);
      ddlRepaint(cv, ddlLive.strokes, cur);
      if (Date.now() - lastSent > 75) { lastSent = Date.now(); conn.send({ t: "doodle", act: "live", st: cur }); }
    };
    const end = () => {
      if (!drawing || !cur) return;
      drawing = false; ddlLive.strokes.push(cur);
      conn.send({ t: "doodle", act: "stroke", st: cur });
      cur = null; ddlRepaint(cv, ddlLive.strokes, null);
    };
    cv.onpointerup = end; cv.onpointercancel = end;
  }

  if ($("ddlGuessF")) $("ddlGuessF").onsubmit = ev => {
    ev.preventDefault();
    const g = $("ddlGuessIn").value.trim(); if (!g) return;
    $("ddlGuessIn").value = "";
    ddlLive.guesses.push({ by: dn(ME), text: g });
    if (g.toLowerCase() === ddlLive.word.toLowerCase() && !ddlLive.solvedBy) {
      ddlLive.solvedBy = dn(ME); scores[myRole]++;
    }
    conn.send({ t: "doodle", act: "guess", by: dn(ME), text: g });
    doodleUI();
  };
}

/* ================= 2. DOTS & BOXES ================= */
GAMES.dots = {
  name: "Dots & Boxes", tag: "4 × 4 boxes", blurb: "Connect two dots. Close a box to claim it and go again!",
  cols: 1, rows: 1, dots: true,
  icon: `<svg viewBox="0 0 72 72"><rect width="72" height="72" fill="#1e3547"/><path d="M18 18h36M18 18v36M54 18v36M18 54h36" stroke="#5fd3b5" stroke-width="4" stroke-linecap="round"/><rect x="21" y="21" width="30" height="30" fill="#5fd3b544"/><g fill="#fff"><circle cx="18" cy="18" r="4"/><circle cx="54" cy="18" r="4"/><circle cx="18" cy="54" r="4"/><circle cx="54" cy="54" r="4"/></g></svg>`,
  start() { return { h: Array(20).fill(null), v: Array(20).fill(null), bx: Array(16).fill(null) }; },
  apply(s, m, role) {
    const d = s.cells; if (!m || !d[m.k] || d[m.k][m.i]) return null;
    d[m.k][m.i] = role;
    let gained = 0;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const bi = r * 4 + c;
      if (!d.bx[bi] && d.h[r * 4 + c] && d.h[(r + 1) * 4 + c] && d.v[r * 5 + c] && d.v[r * 5 + c + 1]) {
        d.bx[bi] = role; gained++;
      }
    }
    if (gained) s.keep = true;
    return 0;
  },
  after(s) {
    const bx = s.cells.bx;
    if (bx.some(x => !x)) return null;
    const h = bx.filter(x => x === "host").length, g = bx.filter(x => x === "guest").length;
    s.note = h + " – " + g;
    if (h === g) return "draw";
    s.wr = h > g ? "host" : "guest"; return "win";
  }
};

function dotsUI() {
  const d = S.cells, my = S.turn === myRole && !S.winner, P = 24, SP = 60;
  const col = o => o === "host" ? "#ff6b57" : o === "guest" ? "#ffd23f" : "rgba(255,255,255,.15)";
  let svg = `<div class="dots-wrap"><svg class="dots-svg" viewBox="0 0 288 288">`;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const o = d.bx[r * 4 + c];
    if (o) svg += `<rect x="${P + c * SP + 4}" y="${P + r * SP + 4}" width="${SP - 8}" height="${SP - 8}" rx="8" fill="${o === "host" ? "#ff6b5755" : "#ffd23f55"}"/>`;
  }
  for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
    const i = r * 4 + c, x = P + c * SP, y = P + r * SP, o = d.h[i];
    svg += `<line x1="${x}" y1="${y}" x2="${x + SP}" y2="${y}" stroke="${col(o)}" stroke-width="${o ? 7 : 4}" stroke-linecap="round"/>`;
    if (my && !o) svg += `<line data-k="h" data-i="${i}" x1="${x + 8}" y1="${y}" x2="${x + SP - 8}" y2="${y}" stroke="transparent" stroke-width="24" style="cursor:pointer"/>`;
  }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    const i = r * 5 + c, x = P + c * SP, y = P + r * SP, o = d.v[i];
    svg += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + SP}" stroke="${col(o)}" stroke-width="${o ? 7 : 4}" stroke-linecap="round"/>`;
    if (my && !o) svg += `<line data-k="v" data-i="${i}" x1="${x}" y1="${y + 8}" x2="${x}" y2="${y + SP - 8}" stroke="transparent" stroke-width="24" style="cursor:pointer"/>`;
  }
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) svg += `<circle cx="${P + c * SP}" cy="${P + r * SP}" r="5.5" fill="#fff"/>`;
  svg += `</svg></div>`;
  $("board").innerHTML = svg;
  $("board").querySelectorAll("[data-k]").forEach(el => {
    el.onclick = () => { const m = { k: el.dataset.k, i: +el.dataset.i }; if (tryMove(m, myRole)) conn.send({ t: "move", m }); };
  });
}


/* ================= 3. CHECKERS ================= */
function ckMoves(b, role, onlyIdx) {
  const me = role === "host" ? "h" : "g", dir = role === "host" ? -1 : 1;
  const jumps = [], steps = [];
  for (let i = 0; i < 64; i++) {
    if (onlyIdx != null && onlyIdx >= 0 && i !== onlyIdx) continue;
    const p = b[i]; if (!p || p[0] !== me) continue;
    const r = i >> 3, c = i & 7, dirs = p[1] === "K" ? [-1, 1] : [dir];
    for (const dr of dirs) for (const dc of [-1, 1]) {
      const nr = r + dr, nc = c + dc, jr = r + 2 * dr, jc = c + 2 * dc;
      if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8) {
        const mid = nr * 8 + nc, dst = jr * 8 + jc;
        if (b[mid] && b[mid][0] !== me && !b[dst]) jumps.push({ f: i, t: dst, cap: mid });
      }
      if ((onlyIdx == null || onlyIdx < 0) && nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && !b[nr * 8 + nc]) {
        steps.push({ f: i, t: nr * 8 + nc, cap: -1 });
      }
    }
  }
  return jumps.length ? jumps : steps;
}

GAMES.checkers = {
  name: "Checkers", tag: "8 × 8 board", blurb: "Diagonal jumps, chain captures, and King promotion.",
  cols: 8, rows: 8, checkers: true,
  icon: `<svg viewBox="0 0 72 72"><rect width="72" height="72" fill="#2d5a4c"/><rect x="0" y="0" width="36" height="36" fill="#d7e0dc"/><rect x="36" y="36" width="36" height="36" fill="#d7e0dc"/><circle cx="54" cy="18" r="11" fill="#ffd23f"/><circle cx="18" cy="54" r="11" fill="#ff6b57"/><text x="18" y="59" font-size="14" text-anchor="middle" fill="#fff">♛</text></svg>`,
  start() {
    const b = Array(64).fill(null);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) {
      if (r < 3) b[r * 8 + c] = "gp"; else if (r > 4) b[r * 8 + c] = "hp";
    }
    return b;
  },
  apply(s, m, role) {
    const legal = ckMoves(s.cells, role, s.ckMust ?? -1);
    const mv = legal.find(x => x.f === m.f && x.t === m.t); if (!mv) return null;
    let p = s.cells[mv.f]; s.cells[mv.f] = null;
    if (mv.cap >= 0) s.cells[mv.cap] = null;
    const row = mv.t >> 3;
    const promoted = (p === "hp" && row === 0) || (p === "gp" && row === 7);
    if (promoted) p = p[0] + "K";
    s.cells[mv.t] = p; s.from = mv.f;
    if (mv.cap >= 0 && !promoted && ckMoves(s.cells, role, mv.t).some(x => x.cap >= 0)) {
      s.ckMust = mv.t; s.keep = true;
    } else { s.ckMust = -1; s.keep = false; }
    return mv.t;
  },
  after(s, role) {
    if (s.keep) return null;
    return ckMoves(s.cells, other(role), -1).length ? null : "win";
  }
};

function checkersUI() {
  const b = $("board"), my = S.turn === myRole && !S.winner, me = myRole === "host" ? "h" : "g";
  const all = my ? ckMoves(S.cells, myRole, S.ckMust ?? -1) : [];
  const targets = S.sel != null ? all.filter(x => x.f === S.sel).map(x => x.t) : [];
  let html = `<div class="ck-bd">`;
  for (let k = 0; k < 64; k++) {
    const i = myRole === "guest" ? 63 - k : k, r = i >> 3, c = i & 7, p = S.cells[i];
    const cls = "ck-sq " + ((r + c) % 2 ? "ck-dk" : "ck-lt") + (S.sel === i ? " sel" : "") + (targets.includes(i) ? " mv" : "");
    html += `<button type="button" class="${cls}" data-i="${i}">${p ? `<span class="ck-pc ${p[0]}">${p[1] === "K" ? "♛" : ""}</span>` : ""}</button>`;
  }
  b.innerHTML = html + `</div>`;
  b.querySelectorAll("[data-i]").forEach(el => {
    el.onclick = () => {
      if (!my) return;
      const i = +el.dataset.i;
      if (S.sel != null && targets.includes(i)) {
        const m = { f: S.sel, t: i }; S.sel = null;
        if (tryMove(m, myRole)) conn.send({ t: "move", m });
      } else {
        S.sel = (S.cells[i] && S.cells[i][0] === me && all.some(x => x.f === i)) ? i : null;
        checkersUI();
      }
    };
  });
}


/* ================= 4. WORD DUEL (5-LETTER RACE) ================= */
const WD_BANK = ("APPLE BEACH BRAIN BREAD BRUSH CHAIR CHEST CHORD CLICK CLOUD CLOCK CRAFT CROWN DANCE DREAM DRINK EARTH FAITH FIELD FLAME FLOOR FRAME FRUIT GHOST GLASS GLOBE GRACE GRAPE GREEN HEART HORSE HOUSE IMAGE JUICE KNIFE LEMON LIGHT LUNCH MAGIC MARCH MATCH METAL MONEY MONTH MUSIC NIGHT NOISE OCEAN ONION PAINT PAPER PARTY PEACE PHONE PIANO PILOT PIZZA PLACE PLANE PLANT PLATE POINT POUND POWER PRESS PRICE PRIDE PRIZE QUEEN QUICK QUIET RADIO RAISE RANGE RATIO REACH REACT RIVER ROBIN ROUND ROUTE ROYAL SCALE SCENE SCOPE SCORE SENSE SERVE SHADE SHAKE SHAPE SHARE SHARP SHEET SHELF SHELL SHIFT SHINE SHIRT SHOCK SHOOT SHORT SHOUT SIGHT SINCE SKILL SLEEP SLICE SLIDE SMALL SMART SMILE SMOKE SNAKE SOLID SOLVE SOUND SOUTH SPACE SPARE SPEAK SPEED SPEND SPICE SPIKE SPLIT SPOKE SPORT SQUAD STAGE STAKE STAND START STATE STEAM STEEL STICK STILL STOCK STONE STORE STORM STORY STRIP STUDY STUFF STYLE SUGAR SUITE SUPER SWEET TABLE TASTE TEACH THEME THERE THICK THING THINK THIRD THOSE THREE THROW TIGHT TIMER TITLE TODAY TOPIC TOTAL TOUCH TOUGH TOWER TRACK TRADE TRAIN TREAT TREND TRIAL TRIBE TRICK TRUCK TRUST TRUTH TWICE UNDER UNION UNITY UNTIL UPPER URBAN USAGE USUAL VALID VALUE VIDEO VIRUS VISIT VITAL VOICE WASTE WATCH WATER WHEEL WHERE WHICH WHILE WHITE WHOLE WHOSE WOMAN WORLD WORRY WORSE WORST WORTH WOULD WOUND WRITE WRONG YIELD YOUNG YOUTH ZEBRA").split(" ");
let wdState = { word: "", my: [], opp: [], cur: "", done: {} };

function wdScore(guess, word) {
  const res = Array(5).fill("x"), left = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === word[i]) res[i] = "g";
    else left[word[i]] = (left[word[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === "g") continue;
    if (left[guess[i]] > 0) { res[i] = "y"; left[guess[i]]--; }
  }
  return res;
}

GAMES.wordle = {
  name: "Word Duel", tag: "5-letter race", blurb: "Race to guess the same 5-letter word. Only colors show to your opponent!",
  cols: 1, rows: 1, wordle: true,
  icon: `<svg viewBox="0 0 72 72"><rect width="72" height="72" fill="#1b262c"/><rect x="10" y="24" width="14" height="14" rx="3" fill="#3aa374"/><rect x="29" y="24" width="14" height="14" rx="3" fill="#d6a62c"/><rect x="48" y="24" width="14" height="14" rx="3" fill="#3aa374"/><text x="17" y="35" font-size="10" font-weight="800" text-anchor="middle" fill="#fff">W</text><text x="36" y="35" font-size="10" font-weight="800" text-anchor="middle" fill="#111">I</text><text x="55" y="35" font-size="10" font-weight="800" text-anchor="middle" fill="#fff">N</text></svg>`,
  start() {
    wdState = { word: WD_BANK[((seed || 1) + (round || 0) * 7) % WD_BANK.length], my: [], opp: [], cur: "", done: {} };
    return { ok: true };
  },
  apply() { return null; },
  after() { return null; }
};

function onWordleNet(d) {
  if (!d || d.t !== "wduel") return;
  wdState.opp = d.rows || [];
  wdState.done[other(myRole)] = d.won ? 1 : (wdState.opp.length >= 6 ? -1 : 0);
  if (d.won && !S.winner) { S.winner = other(myRole); scores[other(myRole)]++; recordResult(); }
  else if (wdState.done.host === -1 && wdState.done.guest === -1 && !S.winner) { S.winner = "draw"; recordResult(); }
  if (G && G.wordle) {
    wordleUI();
    $("again").hidden = !(S.winner === "host" || S.winner === "guest" || S.winner === "draw");
  }
}

function wordleUI() {
  const b = $("board"), { word, my, opp, cur } = wdState;
  const kColor = {};
  my.forEach(w => wdScore(w, word).forEach((st, i) => {
    const ch = w[i], curC = kColor[ch];
    if (st === "g" || (st === "y" && curC !== "g") || (!curC && st === "x")) kColor[ch] = st;
  }));

  let grid = `<div class="wd-grid">`;
  for (let r = 0; r < 6; r++) {
    const w = my[r] || (r === my.length ? cur : ""), sc = my[r] ? wdScore(my[r], word) : null;
    for (let c = 0; c < 5; c++) grid += `<div class="wd-cell ${sc ? "wd-" + sc[c] : ""}">${w[c] || ""}</div>`;
  }
  grid += `</div>`;

  let mini = `<div class="wd-mini">`;
  for (let r = 0; r < 6; r++) {
    const sc = opp[r];
    for (let c = 0; c < 5; c++) mini += `<div class="wd-mc ${sc ? "wd-" + sc[c] : ""}"></div>`;
  }
  mini += `</div>`;

  const kbRows = ["QWERTYUIOP", "ASDFGHJKL", "⏎ZXCVBNM⌫"];
  b.innerHTML = `<div class="wd-wrap">
    <div class="wd-top"><span style="font-size:.85rem">${S.winner === "draw" ? `Word was ${word}` : S.winner ? `Word: ${word}` : "Guess simultaneously!"}</span><div><div style="font-size:.7rem;color:var(--muted);margin-bottom:2px">${dnH(oppName)}</div>${mini}</div></div>
    ${grid}
    <div class="wd-kb">${kbRows.map(row => `<div class="wd-kr">${[...row].map(k => `<button type="button" class="wd-k ${kColor[k] ? "wd-" + kColor[k] : ""}" data-wk="${k}">${k}</button>`).join("")}</div>`).join("")}</div>
  </div>`;

  $("score").textContent = scores[myRole] + " : " + scores[other(myRole)];
  if (S.winner) $("status").textContent = S.winner === "draw" ? `Draw! (${word})` : `${S.winner === myRole ? "You" : dn(oppName)} won! (${word})`;
  else $("status").textContent = "Race to solve the word";

  b.querySelectorAll("[data-wk]").forEach(btn => {
    btn.onclick = () => {
      if (S.winner || my.length >= 6) return;
      const k = btn.dataset.wk;
      if (k === "⌫") wdState.cur = wdState.cur.slice(0, -1);
      else if (k === "⏎") {
        if (wdState.cur.length < 5) return;
        const guess = wdState.cur; wdState.cur = ""; my.push(guess);
        const won = guess === word;
        wdState.done[myRole] = won ? 1 : (my.length >= 6 ? -1 : 0);
        conn.send({ t: "wduel", rows: my.map(w => wdScore(w, word)), won });
        if (won) { S.winner = myRole; scores[myRole]++; recordResult(); }
        else if (wdState.done.host === -1 && wdState.done.guest === -1) { S.winner = "draw"; recordResult(); }
      } else if (wdState.cur.length < 5) wdState.cur += k;
      wordleUI();
      $("again").hidden = !(S.winner === "host" || S.winner === "guest" || S.winner === "draw");
    };
  });
}


/* ================= 5. MEMORY MATCH ================= */
const MEM_ICONS = ["🍕","🚀","🐱","🌈","🎮","💎","🌵","🎧"];

GAMES.memory = {
  name: "Memory Match", tag: "4 × 4 pairs", blurb: "Flip two cards to find a match. Match a pair to go again!",
  cols: 1, rows: 1, memory: true,
  icon: `<svg viewBox="0 0 72 72"><rect width="72" height="72" fill="#244858"/><rect x="12" y="14" width="20" height="22" rx="4" fill="#ff6b57"/><rect x="40" y="14" width="20" height="22" rx="4" fill="#2d5f73" stroke="#5fd3b5" stroke-width="2"/><rect x="12" y="40" width="20" height="22" rx="4" fill="#2d5f73" stroke="#5fd3b5" stroke-width="2"/><rect x="40" y="40" width="20" height="22" rx="4" fill="#ffd23f"/></svg>`,
  start() {
    const deck = [...MEM_ICONS, ...MEM_ICONS];
    let x = ((seed || 1) + (round || 0) * 131) >>> 0;
    for (let i = deck.length - 1; i > 0; i--) {
      x = (x * 1664525 + 1013904223) >>> 0;
      const j = x % (i + 1);
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return { deck, matched: Array(16).fill(null), open: [] };
  },
  apply(s, i, role) {
    const d = s.cells;
    if (d.open.length >= 2) d.open = [];
    if (i < 0 || i >= 16 || d.matched[i] || d.open.includes(i)) return null;
    d.open.push(i);
    if (d.open.length === 1) { s.keep = true; return i; }
    const [a, b] = d.open;
    if (d.deck[a] === d.deck[b]) {
      d.matched[a] = d.matched[b] = role;
      d.open = [];
      s.keep = true;
    } else {
      s.keep = false;
      setTimeout(() => { if (typeof S !== "undefined" && S && S.cells === d) { d.open = []; render(); } }, 750);
    }
    return i;
  },
  after(s) {
    const m = s.cells.matched;
    if (m.some(v => !v)) return null;
    const h = m.filter(v => v === "host").length / 2, g = m.filter(v => v === "guest").length / 2;
    s.note = h + " – " + g;
    if (h === g) return "draw";
    s.wr = h > g ? "host" : "guest"; return "win";
  }
};

function memoryUI() {
  const d = S.cells, my = S.turn === myRole && !S.winner;
  $("board").innerHTML = `<div class="mem-bd">${d.deck.map((sym, i) => {
    const own = d.matched[i], up = own || d.open.includes(i);
    const cls = "mem-c" + (up ? "" : " dn") + (own ? (own === "host" ? " h" : " g") : "");
    return `<button type="button" class="${cls}" data-mi="${i}">${up ? sym : "?"}</button>`;
  }).join("")}</div>`;
  $("board").querySelectorAll("[data-mi]").forEach(el => {
    el.onclick = () => {
      if (!my) return;
      const i = +el.dataset.mi;
      if (tryMove(i, myRole)) conn.send({ t: "move", m: i });
    };
  });
}

// keep the menu objects (and any translated names); add the game logic to them
for (const k in window.__gameStubs) { const stub = window.__gameStubs[k], real = GAMES[k]; if (real !== stub) { for (const p in real) if (typeof real[p] === "function" || !(p in stub)) stub[p] = real[p]; GAMES[k] = stub; } }
window.__gamesReady = true;
