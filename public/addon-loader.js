/* Game Room Universal Auto Add-on Loader (works with v106 and every future version)
 * - ZERO startup delay for cached add-ons: anything already saved in CacheStorage loads immediately (0 KB network).
 * - ZERO startup cost on Sarah's slow connection: uncached downloads wait until after chat boot.
 * - Version-independent: safely detects optional Game Room globals instead of assuming fixed code.
 * - Auto-attaches Settings -> Add-ons card whenever the Settings button (#gear) is clicked.
 * - Uses ?v=<sha256> so sw.js caches every add-on permanently until it actually changes.
 */
(function () {
  const OFF_KEY = "gr-addons-off";
  const MANIFEST_KEY = "gr-addons-m";
  const loaded = {};
  let manifest = null;
  let loadingManifest = null;

  function getOff() {
    try { return JSON.parse(localStorage.getItem(OFF_KEY) || "{}"); } catch { return {}; }
  }
  function setOff(map) {
    try { localStorage.setItem(OFF_KEY, JSON.stringify(map)); } catch {}
  }
  function readSavedManifest() {
    try {
      const d = JSON.parse(localStorage.getItem(MANIFEST_KEY) || "null");
      return d && Array.isArray(d.addons) ? d : null;
    } catch { return null; }
  }
  function saveManifest(d) {
    try { if (d && Array.isArray(d.addons)) localStorage.setItem(MANIFEST_KEY, JSON.stringify(d)); } catch {}
  }
  function getMe() {
    try { return typeof ME === "string" ? ME : ""; } catch { return ""; }
  }
  function isSarah() {
    return getMe() === "Sarah";
  }
  function isSajjad() {
    return getMe() === "Sajjad";
  }
  function isAllowedForUser(a) {
    if (!a || !a.id || !a.entry) return false;
    if ((a.sajjadOnly || a.liteOk === false) && isSarah()) return false;
    return true;
  }
  function isLite() {
    try { return typeof window.liteNet === "function" && !!window.liteNet(); } catch { return false; }
  }
  function getBuild() {
    try { return typeof BUILD !== "undefined" ? BUILD : null; } catch { return null; }
  }

  window.GR_ADDON_API = {
    version: 1,
    getBuild,
    isLite,
    toast: (msg, ms) => { try { if (typeof clockToast === "function") clockToast(msg, ms); } catch {} },
    registerGame: (key, def) => {
      try {
        if (typeof GAMES !== "object" || !/^[\w-]+$/.test(key) || !def || GAMES[key]) return false;
        const g = GAMES[key] = Object.assign({ name: key, blurb: "Add-on game", tag: "Add-on", icon: "" }, def, { addon: true });
        addGameCard(key, g);
        return true;
      } catch (e) { console.warn(e); return false; }
    },
    getLoaded: () => Object.keys(loaded).filter(k => loaded[k] === "ok"),
    reload: () => window.loadGameRoomAddons(true),
  };

  async function fetchManifest(force) {
    if (manifest && !force) return manifest;
    if (loadingManifest && !force) return loadingManifest;
    loadingManifest = fetch("addons/manifest.json" + (force ? "?t=" + Date.now() : ""), {
      cache: force ? "no-store" : "default",
    })
      .then(r => { if (!r.ok) throw 0; return r.json(); })
      .then(d => {
        manifest = d && Array.isArray(d.addons) ? d : { addons: [] };
        saveManifest(manifest);
        return manifest;
      })
      .catch(() => manifest || readSavedManifest() || { addons: [] })
      .finally(() => { loadingManifest = null; });
    return loadingManifest;
  }

  function addonEntryUrl(a) {
    const v = encodeURIComponent(a.hash || a.version || "1");
    return a.entry + "?v=" + v;
  }

  async function isAddonCached(a) {
    try {
      if (!window.caches || !a || !a.entry) return false;
      const hit = await caches.match(new URL(addonEntryUrl(a), location.href).href);
      return !!hit;
    } catch { return false; }
  }

  function loadAddon(a) {
    if (!isAllowedForUser(a)) return Promise.resolve(false);
    if (loaded[a.id]) return Promise.resolve(true);
    loaded[a.id] = "loading";
    const v = encodeURIComponent(a.hash || a.version || "1");
    if (a.css) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = a.css + "?v=" + v;
      document.head.appendChild(l);
    }
    return new Promise(resolve => {
      const sc = document.createElement("script");
      sc.async = true;
      sc.src = a.entry + "?v=" + v;
      sc.onload = () => { loaded[a.id] = "ok"; resolve(true); };
      sc.onerror = () => { delete loaded[a.id]; resolve(false); };
      document.head.appendChild(sc);
    });
  }

  async function loadList(list) {
    await Promise.all(list.map(loadAddon));
  }

  window.loadGameRoomAddons = async function (force) {
    const m = await fetchManifest(force);
    const off = getOff();
    const lite = isLite();
    const list = m.addons.filter(a => !off[a.id] && isAllowedForUser(a) && (!lite || isSajjad() || a.liteOk !== false));
    await loadList(list);
    return m.addons;
  };

  /* Load cached add-ons immediately with zero wait; defer only uncached downloads */
  let started = false;
  const wanted = () => { try { return ME === "Sarah" && PREFS.ad ? PREFS.ad.v.filter(isAllowedForUser) : []; } catch (e) { return []; } };
  window.grAddonsSync = () => {
    const list = wanted();
    if (!list.length) return;
    if (started) { list.forEach(loadAddon); return; }
    list.forEach(a => isAddonCached(a).then(ok => { if (ok) loadAddon(a); }));
  };

  async function bootCachedAddons() {
    const off = getOff();
    const lite = isLite();
    if (lite) {
      const list = wanted();
      await Promise.all(list.map(async a => { if (await isAddonCached(a)) return loadAddon(a); }));
      return;
    }
    const saved = readSavedManifest();
    if (saved) {
      const list = saved.addons.filter(a => !off[a.id] && isAllowedForUser(a));
      await Promise.all(list.map(async a => { if (await isAddonCached(a)) return loadAddon(a); }));
    }
  }

  bootCachedAddons();
  window.addEventListener("load", () => {
    setTimeout(() => { started = true; window.grAddonsSync(); }, 5000);
    setTimeout(() => { if (!isLite()) window.loadGameRoomAddons(false); }, 400);
    setTimeout(() => { if (!isLite()) window.loadGameRoomAddons(true); }, 5000);
  });
  window.addEventListener("online", () => window.grAddonsSync());
  setInterval(() => { if (!document.hidden) window.grAddonsSync(); }, 60000);

  /* Sajjad's picker, opened from the panel that has "Update Sarah's app" */
  window.grAddonsForHer = async function () {
    const make = (tag, text, cls) => { const x = document.createElement(tag); if (text) x.textContent = text; if (cls) x.className = cls; return x; };
    const ov = make("div", "", "modal"), p = make("div", "", "panel"), list = make("div", "Loading…"), note = make("p", ""), row = make("div", "", "cact");
    const send = make("button", "Send to Sarah", "btn"), close = make("button", "Close", "btn ghost");
    send.type = close.type = "button"; send.disabled = true; close.onclick = () => ov.remove();
    row.append(send, close); p.append(make("h2", "Add-ons for Sarah"), list, note, row); ov.append(p); document.body.append(ov);
    const m = await fetchManifest(true), have = {};
    (PREFS.ad ? PREFS.ad.v : []).forEach(a => { have[a.id] = 1; });
    if (!m.addons.length) { list.textContent = manifest ? "No add-ons installed yet." : "Could not get the list. Check the internet and try again."; return; }
    list.textContent = "";
    const pickable = m.addons.filter(a => !a.sajjadOnly && a.liteOk !== false);
    const boxes = pickable.map(a => {
      const label = make("label"), box = make("input"); box.type = "checkbox"; box.checked = !!have[a.id];
      label.style.cssText = "display:flex;gap:10px;align-items:center;padding:8px 0";
      label.append(box, make("span", `${a.name || a.id} (${Math.max(1, Math.round((a.bytes || 0) / 1024))} KB)`)); list.append(label);
      return [box, a];
    });
    send.disabled = false;
    send.onclick = async () => {
      send.disabled = true; note.textContent = "Sending…";
      const n = await adSet(boxes.filter(x => x[0].checked).map(x => x[1]));
      note.textContent = n ? "Saved. Her phone picks it up within about a minute while the app is open, or the next time she opens it." : "Could not send. Check the internet and try again.";
      send.disabled = false;
    };
  };

  window.renderAddonSettings = async function () {
    const host = document.getElementById("sMain") || document.getElementById("settings");
    if (!host) return;
    let card = document.getElementById("grAddonsCard");
    if (!card) {
      card = document.createElement("div");
      card.id = "grAddonsCard";
      card.className = "dbcard";
      host.appendChild(card);
    }
    card.innerHTML = `<h3>Add-ons</h3><div class="dbnow" id="grAddonsList">Loading add-ons…</div><div class="cact"><button class="btn ghost" id="grAddonsRef" type="button">Check for add-ons</button></div>`;
    const listEl = card.querySelector("#grAddonsList");
    card.querySelector("#grAddonsRef").onclick = async () => {
      listEl.textContent = "Checking…";
      await window.loadGameRoomAddons(true);
      window.renderAddonSettings();
    };
    const m = await fetchManifest(false);
    const off = getOff();
    if (!m.addons.length) {
      listEl.textContent = "No add-ons installed yet. Drop a .js or .zip into addons-inbox/ on GitHub.";
      return;
    }
    listEl.innerHTML = "";
    m.addons.filter(isAllowedForUser).forEach(a => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)";
      const info = document.createElement("div");
      const nameEl = document.createElement("b");
      nameEl.textContent = String(a.name || a.id);
      const metaEl = document.createElement("small");
      metaEl.style.color = "var(--muted)";
      metaEl.textContent = ` v${String(a.version || "1.0")} · ${Math.max(1, Math.round((a.bytes || 0) / 1024))} KB`;
      info.append(nameEl, metaEl);
      if (a.description) {
        const desc = document.createElement("div");
        desc.style.cssText = "font-size:.78rem;color:var(--muted)";
        desc.textContent = String(a.description);
        info.append(desc);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn ghost";
      const enabled = !off[a.id];
      btn.textContent = enabled ? "On" : "Off";
      btn.onclick = () => {
        const cur = getOff();
        if (enabled) cur[a.id] = 1; else delete cur[a.id];
        setOff(cur);
        if (enabled) window.GR_ADDON_API.toast("Disabled on this phone (reload to unload).");
        else loadAddon(a).then(() => window.GR_ADDON_API.toast((a.name || a.id) + " loaded!"));
        window.renderAddonSettings();
      };
      row.append(info, btn);
      listEl.appendChild(row);
    });
  };

  document.addEventListener("click", ev => {
    const t = ev.target && ev.target.closest ? ev.target.closest("#gear, [aria-label*='Setting' i]") : null;
    if (t) setTimeout(() => { window.renderAddonSettings(); }, 80);
  }, { passive: true });
})();
