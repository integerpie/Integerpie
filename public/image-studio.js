/* Game Room IMAGE STUDIO (v91): draw a free AI picture, then send it to the chat, keep it in the AI chat, or save it.
   This file is fetched ONLY when the picture button is tapped (see index.html), so it costs nothing until then.
   The picture is requested from /api/image/generate (a separate function, so it can never slow the text AIs).
   "Data saver" starts ON for Sarah or on a slow line: smaller picture, faster model, smaller file sent to the chat. */
(function () {
  const G = window.GR_STUDIO; if (!G) return;                                   // bridge to the page, set up in index.html
  const QL = G.QL;
  if (!document.getElementById("igCss")) { const st = document.createElement("style"); st.id = "igCss"; st.textContent = `
.ig-ov{--card:var(--panel);--accent:var(--mint);position:fixed;inset:0;z-index:110;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:14px}
.ig-card{width:100%;max-width:440px;max-height:92vh;max-height:92dvh;overflow:auto;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:10px;box-shadow:0 18px 48px rgba(0,0,0,.45)}
.ig-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ig-hd b{font-size:1rem}
.ig-x{background:transparent;border:0;color:var(--muted);font-size:1.2rem;padding:4px 8px;cursor:pointer}
.ig-prompt{width:100%;min-height:68px;max-height:130px;resize:vertical;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--ink);padding:10px;font:inherit;font-size:.92rem;box-sizing:border-box}
.ig-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ig-chip{padding:6px 10px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);font:inherit;font-size:.8rem;cursor:pointer}
.ig-chip.on{background:var(--mint);border-color:var(--mint);color:#fff;font-weight:700}
.ig-lite{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:.8rem;color:var(--muted);padding:6px 10px;border-radius:10px;border:1px solid var(--line)}
.ig-lite input{accent-color:var(--mint);width:16px;height:16px;flex:none}
.ig-prev{position:relative;border-radius:12px;overflow:hidden;border:1px solid var(--line);background:var(--bg);min-height:160px;display:flex;align-items:center;justify-content:center}
.ig-prev img{width:100%;max-height:300px;object-fit:contain;display:block}
.ig-ph{padding:24px 14px;text-align:center;font-size:.84rem;color:var(--muted)}
.ig-meta{font-size:.76rem;color:var(--muted);text-align:center}
.ig-note{font-size:.7rem;color:var(--muted);text-align:center;opacity:.85;word-break:break-word}
.ig-err{font-size:.82rem;color:#ff8678;background:#ff6b5718;border:1px solid #ff6b5744;border-radius:10px;padding:8px 10px}
:root[data-theme=light] .ig-err{color:#b3321f}
.ig-acts{display:flex;flex-wrap:wrap;gap:8px}
.ig-acts .btn{flex:1;min-width:110px}
.ig-spin{width:26px;height:26px;border:3px solid #ffffff30;border-top-color:var(--mint);border-radius:50%;animation:igSpin .8s linear infinite;margin:0 auto 8px}
:root[data-theme=light] .ig-spin{border-color:#00000020;border-top-color:var(--mint)}
@keyframes igSpin{to{transform:rotate(360deg)}}
`; document.head.appendChild(st); }
  const ASPECTS = ["1:1", "4:3", "3:4", "16:9", "9:16"];
  const S = () => ({
    title: QL("Create an image", "Créer une image", "إنشاء صورة"),
    ph: QL("Describe the picture… (e.g. a cozy café on a rainy night)", "Décris l'image… (ex. un café chaleureux un soir de pluie)", "صف الصورة… (مثال: مقهى دافئ في ليلة ممطرة)"),
    st: { auto: QL("Auto", "Auto", "تلقائي"), anime: QL("Anime", "Manga", "أنمي"), photo: QL("Photo", "Photo", "صورة"), sticker: QL("Sticker", "Autocollant", "ملصق"), pixel: QL("Pixel", "Pixel art", "بكسل"), sketch: QL("Sketch", "Croquis", "رسم"), watercolor: QL("Watercolor", "Aquarelle", "ألوان مائية") },
    shape: QL("Shape:", "Format :", "الشكل:"),
    best: QL("Best quality: Nano Banana (slower, limited free use)", "Meilleure qualité : Nano Banana (plus lent, usage gratuit limité)", "أفضل جودة: Nano Banana (أبطأ، استخدام مجاني محدود)"),
    lite: QL("Data saver (smaller and faster on a slow line)", "Économie de données (plus petit et plus rapide sur une connexion lente)", "توفير البيانات (أصغر وأسرع على الإنترنت البطيء)"),
    empty: QL("Your picture appears here. Nothing downloads until you tap Draw.", "Ton image apparaît ici. Rien n'est téléchargé avant d'appuyer sur Dessiner.", "ستظهر صورتك هنا. لا يتم تنزيل شيء قبل الضغط على رسم."),
    draw: QL("Draw", "Dessiner", "ارسم"),
    again: QL("Another one", "Une autre", "نسخة أخرى"),
    toDm: QL("Send to chat", "Envoyer dans la discussion", "إرسال إلى المحادثة"),
    toAi: QL("Add to AI chat", "Ajouter au chat IA", "إضافة إلى محادثة الذكاء الاصطناعي"),
    save: QL("Save", "Enregistrer", "حفظ"),
    busyL: QL("Drawing (fast mode)…", "Dessin en cours (mode rapide)…", "جارٍ الرسم (الوضع السريع)…"),
    busyN: QL("Drawing…", "Dessin en cours…", "جارٍ الرسم…"),
    first: QL("Type a short description first.", "Écris d'abord une courte description.", "اكتب وصفًا قصيرًا أولًا."),
    fail: QL("Couldn't draw that. Try again.", "Impossible de dessiner. Réessaie.", "تعذّر الرسم. حاول مرة أخرى."),
    sendFail: QL("Could not send the image.", "Impossible d'envoyer l'image.", "تعذّر إرسال الصورة."),
    saveFail: QL("Could not save the image.", "Impossible d'enregistrer l'image.", "تعذّر حفظ الصورة."),
    sent: QL("Sent", "Envoyé", "تم الإرسال"),
    close: QL("Close", "Fermer", "إغلاق")
  });
  const isLiteDefault = () => { try { return typeof window.liteNet === "function" && !!window.liteNet(); } catch (e) { return false; } };
  const kbOf = u => Math.max(1, Math.round(String(u || "").length * 0.75 / 1024));

  function loadImg(src) { return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error("decode")); im.src = src; }); }

  /* Some providers (Cloudflare) always draw a square. Centre-crop to the chosen shape so the Shape buttons always work. */
  async function shapeTo(dataUrl, aspect) {
    try {
      const [aw, ah] = aspect.split(":").map(Number), want = aw / ah, im = await loadImg(dataUrl), w = im.naturalWidth, h = im.naturalHeight, have = w / h;
      if (!w || !h || Math.abs(have - want) / want < 0.06) return dataUrl;
      let sw = w, sh = h; if (have > want) sw = Math.round(h * want); else sh = Math.round(w / want);
      const c = document.createElement("canvas"); c.width = sw; c.height = sh;
      c.getContext("2d").drawImage(im, Math.round((w - sw) / 2), Math.round((h - sh) / 2), sw, sh, 0, 0, sw, sh);
      return c.toDataURL("image/jpeg", 0.9);
    } catch (e) { return dataUrl; }
  }

  /* For the shared chat: shrink first (sendPhoto then does its own final JPEG pass, so this one stays high quality) */
  async function shrinkForChat(dataUrl) {
    const im = await loadImg(dataUrl), max = 512, k = Math.min(1, max / Math.max(im.naturalWidth || 1, im.naturalHeight || 1));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("encode")), "image/jpeg", 0.9));
  }

  function dataUrlToBlob(u) {
    const p = String(u || "").split(","), m = /data:([^;]+)/.exec(p[0] || ""), bin = atob(p[1] || ""), a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: m ? m[1] : "image/jpeg" });
  }

  window.openImageGenModal = function (opts) {
    const target = opts && opts.target === "ai" ? "ai" : "dm", L = S();
    const old = document.getElementById("igOv"); if (old) old.remove();
    let style = "auto", aspect = "1:1", lite = isLiteDefault(), best = false, cur = null, ac = null;

    const ov = document.createElement("div"); ov.id = "igOv"; ov.className = "ig-ov";
    ov.innerHTML = `<div class="ig-card" role="dialog" aria-modal="true">
      <div class="ig-hd"><b>${L.title}</b><button type="button" class="ig-x" id="igClose" aria-label="${L.close}">✕</button></div>
      <textarea id="igPrompt" class="ig-prompt" maxlength="500" placeholder="${L.ph}"></textarea>
      <div class="ig-row" id="igStyles">${Object.keys(L.st).map(k => `<button type="button" class="ig-chip${k === style ? " on" : ""}" data-st="${k}">${L.st[k]}</button>`).join("")}</div>
      <div class="ig-row" id="igAspects"><span style="font-size:.78rem;color:var(--muted)">${L.shape}</span>${ASPECTS.map(a => `<button type="button" class="ig-chip${a === aspect ? " on" : ""}" data-as="${a}">${a}</button>`).join("")}</div>
      <label class="ig-lite"><span>${L.lite}</span><input type="checkbox" id="igLite"${lite ? " checked" : ""}></label>
      <label class="ig-lite"><span>${L.best}</span><input type="checkbox" id="igBest"${lite ? " disabled" : ""}></label>
      <div class="ig-prev" id="igPrev"><div class="ig-ph">${L.empty}</div></div>
      <div class="ig-meta" id="igMeta" hidden></div>
      <div class="ig-note" id="igNote" hidden></div>
      <div class="ig-err" id="igErr" hidden></div>
      <div class="ig-acts"><button type="button" class="btn" id="igGo">${L.draw}</button><button type="button" class="btn ghost" id="igRemix" hidden>${L.again}</button></div>
      <div class="ig-acts" id="igOut" hidden><button type="button" class="btn" id="igSend">${target === "ai" ? L.toAi : L.toDm}</button><button type="button" class="btn ghost" id="igSave">${L.save}</button></div>
    </div>`;
    document.body.appendChild(ov);
    const $l = id => ov.querySelector("#" + id), showErr = t => { $l("igErr").textContent = t; $l("igErr").hidden = false; };

    const onKey = e => { if (e.key === "Escape") close(); };
    function close() { if (ac) { try { ac.abort(); } catch (e) {} ac = null; } document.removeEventListener("keydown", onKey); ov.remove(); }
    document.addEventListener("keydown", onKey);
    ov.addEventListener("click", e => { if (e.target === ov && !cur) close(); });           // a finished picture is never closed by a stray tap outside
    $l("igClose").onclick = close;
    $l("igStyles").onclick = e => { const b = e.target.closest("[data-st]"); if (!b) return; style = b.dataset.st; ov.querySelectorAll("[data-st]").forEach(x => x.classList.toggle("on", x.dataset.st === style)); };
    $l("igAspects").onclick = e => { const b = e.target.closest("[data-as]"); if (!b) return; aspect = b.dataset.as; ov.querySelectorAll("[data-as]").forEach(x => x.classList.toggle("on", x.dataset.as === aspect)); };
    $l("igLite").onchange = e => { lite = !!e.target.checked; if (lite) { best = false; $l("igBest").checked = false; } $l("igBest").disabled = lite; };   // Data saver and Best quality exclude each other
    $l("igBest").onchange = e => { best = !!e.target.checked; };
    $l("igPrompt").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(false); } });
    if (opts && opts.prompt) $l("igPrompt").value = String(opts.prompt).slice(0, 500);

    async function run(newSeed) {
      const prompt = $l("igPrompt").value.trim();
      if (!prompt) { showErr(L.first); return; }
      if (ac) { try { ac.abort(); } catch (e) {} }
      const mine = ac = new AbortController();
      $l("igErr").hidden = true; $l("igMeta").hidden = true; $l("igNote").hidden = true; $l("igOut").hidden = true; $l("igGo").disabled = $l("igRemix").disabled = true;
      $l("igPrev").innerHTML = `<div class="ig-ph"><div class="ig-spin"></div>${lite ? L.busyL : L.busyN}</div>`;
      try {
        const res = await fetch("/api/image/generate", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: mine.signal,
          body: JSON.stringify({ prompt, style, aspect, lite, quality: best ? "best" : undefined, seed: newSeed ? 1 + Math.floor(Math.random() * 2147483646) : undefined })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.imageDataUrl) { if (data && data.detail) { try { console.warn("image providers:", data.detail); } catch (e) {} } throw new Error(data.error || L.fail); }
        const shaped = await shapeTo(data.imageDataUrl, aspect), cropped = shaped !== data.imageDataUrl;
        if (mine.signal.aborted) return;
        cur = { dataUrl: shaped, mime: cropped ? "image/jpeg" : (data.mime || "image/jpeg") };
        const img = new Image(); img.alt = prompt;
        img.onload = () => { $l("igMeta").textContent = `${img.naturalWidth}×${img.naturalHeight} · ${kbOf(shaped)} KB · ${data.provider} · ${((data.elapsedMs || 0) / 1000).toFixed(1)}s`; $l("igMeta").hidden = false; };
        if (data.notes && data.notes.length) { $l("igNote").textContent = data.notes.join(" · "); $l("igNote").hidden = false; }   // why a provider was skipped or failed
        img.src = shaped; $l("igPrev").innerHTML = ""; $l("igPrev").appendChild(img);
        $l("igRemix").hidden = false; $l("igOut").hidden = false;
      } catch (e) {
        if (e && e.name === "AbortError") return;
        $l("igPrev").innerHTML = `<div class="ig-ph">${L.fail}</div>`; showErr((e && e.message) || L.fail);
      } finally {
        if (ac === mine) ac = null;
        $l("igGo").disabled = $l("igRemix").disabled = false;
      }
    }
    $l("igGo").onclick = () => run(false);
    $l("igRemix").onclick = () => run(true);

    $l("igSend").onclick = async () => {
      if (!cur) return;
      $l("igSend").disabled = true; $l("igErr").hidden = true;
      try {
        if (target === "ai") {
          if (typeof window.acAddImage !== "function" || !(await window.acAddImage(cur.dataUrl, "Image Studio", "image-studio.jpg"))) throw new Error(L.sendFail);
        } else {
          const blob = await shrinkForChat(cur.dataUrl);
          if (!(await G.sendPhoto(new File([blob], "image-studio.jpg", { type: "image/jpeg" }), true))) throw new Error(L.sendFail);
          G.toast(L.sent + " (" + Math.max(1, Math.round(blob.size / 1024)) + " KB)", 2200);
        }
        close();
      } catch (e) { showErr((e && e.message) || L.sendFail); $l("igSend").disabled = false; }
    };

    $l("igSave").onclick = async () => {
      if (!cur) return;
      try {
        const blob = dataUrlToBlob(cur.dataUrl), name = G.outName(Date.now(), "", cur.mime);
        if (G.isNative() && (await G.nativeSave(blob, name, "image"))) return;
        const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => { try { URL.revokeObjectURL(u); } catch (e) {} }, 5000);
      } catch (e) { G.toast(L.saveFail, 2500); }
    };
    setTimeout(() => { try { $l("igPrompt").focus(); } catch (e) {} }, 60);
  };

})();
