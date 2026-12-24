// w92 the seasonal look (src/themes/season.js): Christmas from 1 December to 6 January by the phone's clock, the setting
// "Seizoenssfeer" / "Seasonal look" switches it off at once; the land kinds stay apart; nothing moves in the layout.
//   node tests/season-w92.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT)
const { chromium } = require("playwright"); const path = require("path");
const port = +process.argv[2] || 9620, OUT = process.argv[3] || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" && !c ? "  " + JSON.stringify(x) : ""}`); };

// where every visible button and card on the page is (rounded), to compare with and without the season
const RECTS = () => [...document.querySelectorAll("button, .sh-card, .sh-sheet, .hm-brand, h1, .hm-map")].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [e.className.toString().slice(0, 24), Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(":"); });
// the baked board: the mean colour of each land kind (a ring between the number token and the tile edge)
const LAND = () => {
  const g = window.__colonistGame, R = g.boardRenderer, L = R?.layer; if (!L) return null;
  const x = L.canvas.getContext("2d"), out = {};
  g.geometry.hexes.forEach((h) => {
    if (!["wood", "sheep", "wheat", "brick", "ore", "desert"].includes(h.resource) || out[h.resource]) return;
    const c = R.hexArt(h); let s = [0, 0, 0], n = 0;
    for (let a = 0; a < 24; a += 1) for (const rr of [48, 62, 74]) {
      const px = Math.round((c.x + Math.cos(a / 3.82) * rr - L.minX) * L.k), py = Math.round((c.y + Math.sin(a / 3.82) * rr - L.minY) * L.k);
      const d = x.getImageData(px, py, 1, 1).data; s = s.map((v, i) => v + d[i]); n += 1;
    }
    out[h.resource] = s.map((v) => Math.round(v / n));
  });
  return { land: out, key: L.key };
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

(async () => {
  const b = await chromium.launch(); const errors = [];
  const open = async ({ w = 360, h = 780, lang = "nl", pal = "light", force = "xmas", season = "on", sw = false } = {}) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: sw ? "allow" : "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    await ctx.addInitScript(() => { const mo = new MutationObserver(() => { if (document.body) { window.__atBody = document.documentElement.classList.contains("season-xmas"); mo.disconnect(); } }); mo.observe(document.documentElement, { childList: true, subtree: true }); });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); },
      { colonist_sound: "off", colonist_lang: lang, "colonist.palette": pal, colonist_review_auto: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.autoDarkToast": "1", "colonist.seasonForce": force, "colonist.season": season });
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`);
    await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(900);
    return { ctx, page, G: (f, a) => page.evaluate(f, a), shot: async (n) => { if (OUT) await page.screenshot({ path: path.join(OUT, n + ".png") }); } };
  };
  const game = async (p) => {
    await p.G(() => { const g = window.__colonistGame; g.home?.close?.(); g.startNewGame({ mode: "classic", board: "classic", numBots: 3, seed: 4242 }); });
    await p.page.waitForFunction(() => window.__colonistGame.boardRenderer?.layer, null, { timeout: 15000 }); await sleep(900);
  };
  try {
    // 1. the dates (the phone's own clock): 1 December to 6 January, nothing else
    let p = await open();
    const dates = await p.G(async () => { const m = await import("./src/themes/season.js"); const f = (y, mo, d) => m.seasonFor(new Date(y, mo - 1, d))?.id || "";
      return [f(2026, 11, 30), f(2026, 12, 1), f(2026, 12, 24), f(2026, 12, 31), f(2027, 1, 1), f(2027, 1, 6), f(2027, 1, 7), f(2027, 6, 21)]; });
    ok(dates.join(",") === ",xmas,xmas,xmas,xmas,xmas,,", "Christmas from 1 December to 6 January, not on 30 November, 7 January or in June", dates);
    const stillDefault = await p.G(async () => { const m = await import("./src/themes/season.js"); localStorage.removeItem("colonist.seasonForce"); const a = m.look(); localStorage.setItem("colonist.seasonForce", "xmas"); return { driven: a, forced: m.look()?.id }; });
    ok(stillDefault.driven === null && stillDefault.forced === "xmas", "a test-driven browser shows no season unless the test fixes one (no test depends on the date)", stillDefault);

    // 2. the start screen, Dutch, light: the season's class, and the same layout as without it
    const home = await p.G((f) => ({ cls: document.documentElement.classList.contains("season-xmas"), rects: (0, eval)(`(${f})`)() }), RECTS.toString());
    ok(home.cls, "start screen: the Christmas look is on");
    const LOGO = () => { const e = document.querySelector(".hm-logo"), r = e?.getBoundingClientRect(); return { atBody: window.__atBody, hat: e ? getComputedStyle(e).getPropertyValue("--kt-xmas").trim() : "?", icon: document.querySelector('link[rel="icon"]')?.getAttribute("href"), rect: r ? [r.x, r.y, r.width, r.height].map(Math.round).join() : "" }; };
    const logo = await p.G(LOGO);
    ok(logo.atBody === true && logo.hat === "inline" && /favicon-xmas\.svg$/.test(logo.icon), "logo: the Christmas hat and the tab icon are there before the page body (no flash on the splash)", logo);
    await p.shot("season-home-360-nl-light");
    const off0 = await p.G((f) => { localStorage.setItem("colonist.season", "off"); window.dispatchEvent(new Event("colonist-season")); return { cls: document.documentElement.classList.contains("season-xmas"), rects: (0, eval)(`(${f})`)() }; }, RECTS.toString());
    ok(!off0.cls, "setting off: the look goes at once");
    const logo0 = await p.G(LOGO);
    ok(logo0.hat === "" && /favicon\.svg$/.test(logo0.icon) && logo0.rect === logo.rect, "logo: setting off, the plain logo and tab icon, in the same place", { on: logo, off: logo0 });
    ok(JSON.stringify(off0.rects) === JSON.stringify(home.rects) && home.rects.length > 5, `start screen: every button and card in the same place with and without it (${home.rects.length})`, home.rects.filter((r, i) => r !== off0.rects[i]).slice(0, 4));
    await p.G(() => { localStorage.setItem("colonist.season", "on"); window.dispatchEvent(new Event("colonist-season")); });

    // 3. the board: the land kinds stay apart (pasture is not white, not like the mountains), and the setting switches it off at once
    await game(p); let on = await p.G(LAND);
    ok(on && /xmas/.test(on.key), "board: baked with the Christmas look", on?.key);
    const L = on.land, white = [250, 252, 255];
    ok(dist(L.sheep, white) > 150 && dist(L.sheep, L.ore) > 60, `board: the pasture stays green, apart from the mountains (${Math.round(dist(L.sheep, L.ore))})`, L);
    const kinds = Object.keys(L); let minD = 1e9; kinds.forEach((a) => kinds.forEach((c) => { if (a < c) minD = Math.min(minD, dist(L[a], L[c])); }));
    ok(kinds.length === 6 && minD > 30, `board: the six land kinds told apart (closest pair ${Math.round(minD)})`, L);
    await p.shot("season-board-360-nl-light");
    await p.G(() => { localStorage.setItem("colonist.season", "off"); window.dispatchEvent(new Event("colonist-season")); window.__colonistGame.requestBoardDraw(); });
    await p.page.waitForFunction(() => !/xmas/.test(window.__colonistGame.boardRenderer.layer?.key || "xmas"), null, { timeout: 8000 }).catch(() => {});
    const off = await p.G(LAND);
    ok(off && !/xmas/.test(off.key), "board: setting off, baked without it", off?.key);
    ok(dist(off.land.sheep, L.sheep) < 25 && dist(off.land.wheat, L.wheat) < 25, "board: the land colours stay as they are (pasture and wheat move less than 25)", { on: L, off: off.land });
    // the setting row in Dutch
    const nl = await p.G(() => { const g = window.__colonistGame; g.settingsUI.open("look"); return new Promise((r) => setTimeout(() => r(!!document.querySelector("[data-season]") && /Seizoenssfeer/.test(document.querySelector("#shSeT")?.textContent || "")), 700)); });
    ok(nl, "Settings: the row reads \"Seizoenssfeer\" in Dutch");
    await p.ctx.close();

    // 4. English, dark, 412: the row, the board in the dark
    p = await open({ w: 412, h: 923, lang: "en", pal: "night" });
    await game(p); on = await p.G(LAND);
    ok(on && /xmas/.test(on.key) && dist(on.land.sheep, on.land.ore) > 40, `dark board: Christmas, pasture apart from the mountains (${Math.round(dist(on.land.sheep, on.land.ore))})`, on?.land);
    await p.shot("season-board-412-en-dark");
    const en = await p.G(() => { const g = window.__colonistGame; g.settingsUI.open("look"); return new Promise((r) => setTimeout(() => r(/Seasonal look/.test(document.querySelector("#shSeT")?.textContent || "")), 700)); });
    ok(en, "Settings: the row reads \"Seasonal look\" in English");
    await p.ctx.close();

    // 5. outside the season (forced none): nothing of it
    p = await open({ force: "none" });
    const none = await p.G(() => ({ cls: document.documentElement.className, style: !!document.getElementById("season-style") }));
    ok(!/season-/.test(none.cls) && !none.style, "outside the season: no class, no style", none);
    const ic = await p.G(() => ({ icon: document.querySelector('link[rel="icon"]')?.getAttribute("href"), hat: getComputedStyle(document.querySelector(".hm-logo") || document.body).getPropertyValue("--kt-xmas").trim(), atBody: window.__atBody }));
    ok(/\/favicon\.svg$/.test(ic.icon) && ic.hat === "" && ic.atBody === false, "outside the season: the normal logo and tab icon from the start", ic);
    await p.ctx.close();
    // 6. the app icon: in the season the page points to a second manifest that differs only in its icons, every icon is there, and
    // the game still starts offline after one visit (sw.js has the new files)
    p = await open({ force: "xmas", sw: true });
    const app = await p.G(async () => { const href = (q) => document.querySelector(q)?.getAttribute("href"), mf = href('link[rel="manifest"]'), a = await (await fetch("./manifest.webmanifest")).json(), x = await (await fetch(mf)).json();
      const strip = (m) => JSON.stringify({ ...m, icons: null }), sizes = await Promise.all(x.icons.map((i) => new Promise((r) => { const im = new Image(); im.onload = () => r(`${im.naturalWidth}x${im.naturalHeight}` === i.sizes); im.onerror = () => r(false); im.src = i.src; })));
      return { mf, touch: href('link[rel="apple-touch-icon"]'), same: strip(a) === strip(x), icons: x.icons.length === a.icons.length && x.icons.every((i, k) => i.sizes === a.icons[k].sizes && (i.purpose || "") === (a.icons[k].purpose || "") && /-xmas\.png$/.test(i.src)), sizes }; });
    ok(/manifest-xmas\.webmanifest$/.test(app.mf) && /apple-touch-icon-xmas\.png$/.test(app.touch), "app icon: in the season the page points to the Christmas manifest and home-screen icon", app);
    ok(app.same && app.icons && app.sizes.every(Boolean), "app icon: the Christmas manifest has the same name, id, start_url and scope; only its icons differ, all there at their size", app);
    await p.page.evaluate(() => navigator.serviceWorker?.ready).catch(() => 0);
    const cached = await p.page.waitForFunction(async () => { const k = (await caches.keys()).find((n) => n.startsWith("colonist-")); if (!k) return false; const c = await caches.open(k); return !!(await c.match("./manifest-xmas.webmanifest")) && !!(await c.match("./assets/pwa/apple-touch-icon-xmas.png")); }, null, { timeout: 60000, polling: 1000 }).then(() => true, () => false);
    await p.page.close(); await p.ctx.setOffline(true);
    const q = await p.ctx.newPage(), failed = []; q.on("requestfailed", (r) => failed.push(r.url()));
    await q.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`).catch(() => 0);
    const offStart = await q.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 25000 }).then(() => true, () => false);
    const offLinks = await q.evaluate(() => document.querySelector('link[rel="manifest"]')?.getAttribute("href")).catch(() => "");
    ok(cached && offStart && /xmas/.test(offLinks) && !failed.some((u) => /xmas/.test(u)), "app icon: offline after one visit the game starts, with the Christmas files from the cache", { cached, offStart, failed: failed.filter((u) => /xmas|manifest/.test(u)) });
    await p.ctx.close();
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
