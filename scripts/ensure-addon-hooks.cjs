#!/usr/bin/env node
/**
 * Universal idempotent Game Room add-on hook injector.
 * Runs automatically on every Gameroom-vXX.zip deploy in GitHub Actions.
 * Works across ANY future version of index.html and public/sw.js without fixed line numbers.
 */
const fs = require("fs");
const cp = require("child_process");

function patchIndexHtml(file) {
  if (!fs.existsSync(file)) return false;
  let html = fs.readFileSync(file, "utf8");
  const v = require("crypto").createHash("sha256").update(fs.readFileSync("public/addon-loader.js")).digest("hex").slice(0, 8);
  const tag = `<script src="addon-loader.js?v=${v}" defer></script>`;
  const old = /<script src="addon-loader\.js\?v=\w+" defer><\/script>/;
  const out = old.test(html) ? html.replace(old, tag) : html.replace(/<\/body>(?![\s\S]*<\/body>)/i, tag + "\n</body>");
  if (out !== html) fs.writeFileSync(file, out, "utf8");
  console.log("index.html loads addon-loader.js v=" + v);
  return out !== html;
}

function patchServiceWorker(file) {
  if (!fs.existsSync(file)) return false;
  let sw = fs.readFileSync(file, "utf8");
  if (sw.includes("/addons/") && sw.includes("addon-loader.js")) {
    console.log("sw.js already caches /addon-loader.js and /addons/");
    return false;
  }
  const orig = sw;
  const linePattern = /if\s*\([^)]*\/image-studio\.js[^)]*\)\s*\{\s*e\.respondWith\(cacheFirst\(r,\s*LIB\)\);\s*return;\s*\}/;
  if (linePattern.test(sw)) {
    sw = sw.replace(
      linePattern,
      'if ((u.pathname === "/image-studio.js" || u.pathname === "/games-bundle.js" || u.pathname === "/addon-loader.js" || u.pathname.indexOf("/addons/") === 0) && u.search) { e.respondWith(cacheFirst(r, LIB)); return; }'
    );
  } else {
    // Generic fallback for any future sw.js rewrite: match inside fetch handler right after /api/ bypass
    const rule = '\n  if ((u.pathname === "/addon-loader.js" || u.pathname.indexOf("/addons/") === 0) && u.search) { e.respondWith(cacheFirst(r, LIB)); return; }\n';
    const apiAnchor = /^(.*["']\/api\/["'].*\breturn;.*)$/m;   // the line that skips /api/
    if (apiAnchor.test(sw) && sw.includes("cacheFirst") && sw.includes("LIB")) {
      sw = sw.replace(apiAnchor, "$1" + rule);
    } else {
      // Last-resort safe standalone handler (doesn't rely on cacheFirst/LIB names at all)
      const standalone = `
/* auto-addon-cache */
self.addEventListener("fetch", function (e) {
  try {
    var r = e.request, u = new URL(r.url);
    if (r.method !== "GET" || u.origin !== location.origin) return;
    if ((u.pathname === "/addon-loader.js" || u.pathname.indexOf("/addons/") === 0) && u.search) {
      e.respondWith(caches.open("gameroom-addons-v1").then(function (c) {
        return c.match(r).then(function (m) {
          return m || fetch(r).then(function (res) { if (res.ok) c.put(r, res.clone()); return res; });
        });
      }));
    }
  } catch (err) {}
});
`;
      if (!sw.includes("/* auto-addon-cache */")) sw += standalone;
    }
  }

  // Syntax safety guard: revert immediately if the rewrite ever fails node --check
  const tmp = file.replace(/\.js$/i, "") + ".addon-check.cjs";
  fs.writeFileSync(tmp, sw, "utf8");
  try {
    cp.execFileSync("node", ["--check", tmp], { stdio: "pipe" });
    fs.writeFileSync(file, sw, "utf8");
    console.log("Patched and syntax-verified", file);
    return sw !== orig;
  } catch (err) {
    console.warn("WARNING: skipped sw.js patch due to syntax error:", err.message);
    return false;
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

patchIndexHtml("index.html");
patchServiceWorker("public/sw.js");
