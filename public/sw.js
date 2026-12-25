// Game Room service worker.
// An update must never put pressure on a slow phone (Sarah's), so:
// - NOTHING is downloaded when this file changes (no pre-caching) and the new worker never takes over an open page (no skipWaiting / claim).
// - The saved app is never thrown away: the cache has ONE fixed name, and an older versioned cache (gameroom-v43 ...) is moved into it, not deleted and re-downloaded.
//   So a release no longer needs a new cache name: change index.html and it arrives by itself. Do not rename CACHE again.
// - On a slow-line phone (the page leaves a flag in the FLAG cache) the saved copy opens AT ONCE; the app is checked for a new version at most once every 6 h
//   (24 h on 2G / data saver), 15 s after the page has started, at low priority. Small files (config, icons) are checked in the background the same way.
// - Other phones: the app is network-first (fresh copy if the line answers in ~2.5 s, otherwise the saved copy).
// - Stickers, emoji pictures and the two big libraries (PeerJS, mqtt) are cache-first: they download once. Only GET requests are handled; API / Firebase / MQTT traffic is never touched.
const CACHE = "gameroom-app", STK = "gameroom-stickers-v2", EMJ = "gameroom-emoji-v2", LIB = "gameroom-libs-v1", FLAG = "gameroom-flags-v1";
const SLOW_MS = 2500, UPD_KEY = "__upd", WAIT_MS = 15000, EVERY_MS = 6 * 3600e3, EVERY_POOR_MS = 24 * 3600e3;
self.addEventListener("install", () => {});                                      // nothing to download here, on purpose
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const ks = await caches.keys(), olds = ks.filter(k => /^gameroom-v\d+$/.test(k)).sort((a, b) => parseInt(a.slice(10)) - parseInt(b.slice(10)));
    const first = !olds.length && !ks.includes(CACHE);                           // a brand-new install (nothing saved before)
    if (olds.length) {                                                           // keep the saved app of the older version: copy it over locally, no download
      const dst = await caches.open(CACHE);
      for (const k of olds) { const src = await caches.open(k); for (const rq of await src.keys()) { const rs = await src.match(rq); if (rs) await dst.put(rq, rs); } }
      await Promise.all(olds.map(k => caches.delete(k)));
    }
    if (first) await self.clients.claim();                                       // only a first install takes over the page; an update waits for the next open
  })());
});
function cacheFirst(r, name) {
  return caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok) { const copy = res.clone(); caches.open(name).then(c => c.put(r, copy)).catch(() => {}); } return res; }));
}
const isLite = () => caches.match(self.registration.scope + "__lite", { cacheName: FLAG });
async function updDue() {
  try {
    const f = await caches.open(FLAG), m = await f.match(UPD_KEY), last = m ? +(await m.text()) || 0 : 0;
    const c = self.navigator && navigator.connection, poor = !!c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""));
    return Date.now() - last > (poor ? EVERY_POOR_MS : EVERY_MS);
  } catch (err) { return true; }
}
/* A slow line: open the saved copy AT ONCE. The check for a newer copy runs later, in the background, and (for the app itself) only when it is due. */
function staleFirst(e, throttle) {
  const r = e.request, ku = new URL(r.url), key = (r.mode === "navigate" && ku.search) ? ku.origin + ku.pathname : r;
  const net = () => fetch(r).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {}); } return res; });
  e.waitUntil((async () => {
    if (throttle && !(await updDue())) return;
    await new Promise(res => setTimeout(res, WAIT_MS));                          // let the page start and connect first
    try {
      const res = await fetch(r.url, { priority: "low" });
      if (res.ok) { const c = await caches.open(CACHE); await c.put(key, res.clone()); if (throttle) { const f = await caches.open(FLAG); await f.put(UPD_KEY, new Response(String(Date.now()))); } }
    } catch (err) {}
  })());
  return caches.match(key).then(m => m || (r.mode === "navigate" ? caches.match("index.html") : null)).then(m => m || net());
}
function networkFirst(r) {
  const ku = new URL(r.url), key = (r.mode === "navigate" && ku.search) ? ku.origin + ku.pathname : r;   // a shared link (?text=...) must not be saved as its own copy of the app
  return new Promise(resolve => {
    let settled = false;
    const finish = res => { if (!settled && res) { settled = true; resolve(res); } };
    const fallback = () => caches.match(key).then(m => m || (r.mode === "navigate" ? caches.match("index.html") : null));
    const timer = setTimeout(() => { fallback().then(finish); }, SLOW_MS);
    fetch(r).then(res => {
      clearTimeout(timer);
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {}); }
      finish(res);
    }).catch(() => { clearTimeout(timer); fallback().then(m => { if (m) finish(m); else if (!settled) { settled = true; resolve(Response.error()); } }); });
  });
}
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;
  if (u.hostname === "cdn.jsdelivr.net" && u.pathname.indexOf("/twemoji@") >= 0) { e.respondWith(cacheFirst(r, EMJ)); return; }
  if ((u.hostname === "cdnjs.cloudflare.com" && u.pathname.indexOf("/peerjs/") >= 0) ||
      (u.hostname === "cdn.jsdelivr.net" && (u.pathname.indexOf("/npm/peerjs@") >= 0 || u.pathname.indexOf("/npm/mqtt@") >= 0 || u.pathname.indexOf("/npm/lamejs@") >= 0))) { e.respondWith(cacheFirst(r, LIB)); return; }
  if (u.origin !== location.origin || u.pathname.indexOf("/api/") === 0) return;
  if ((u.pathname === "/addon-loader.js" || u.pathname.indexOf("/addons/") === 0) && u.search) { e.respondWith(cacheFirst(r, LIB)); return; }

  if ((u.pathname === "/image-studio.js" || u.pathname === "/games-bundle.js") && u.search) { e.respondWith(cacheFirst(r, LIB)); return; }
  if (u.pathname.indexOf("/stickers/") >= 0) { e.respondWith(cacheFirst(r, STK)); return; }
  e.respondWith(isLite().then(f => f ? staleFirst(e, r.mode === "navigate") : networkFirst(r)));
});

// Tapping a message notification brings the app forward and opens the chat.
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) { if ("focus" in c) { c.postMessage({ t: "openchat" }); return c.focus(); } }
    return self.clients.openWindow("./?chat=1");
  }));
});
