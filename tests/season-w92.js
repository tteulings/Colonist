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
  const open = async ({ w = 360, h = 780, lang = "nl", pal = "light", force = "xmas", season = "on" } = {}) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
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
    await p.shot("season-home-360-nl-light");
    const off0 = await p.G((f) => { localStorage.setItem("colonist.season", "off"); window.dispatchEvent(new Event("colonist-season")); return { cls: document.documentElement.classList.contains("season-xmas"), rects: (0, eval)(`(${f})`)() }; }, RECTS.toString());
    ok(!off0.cls, "setting off: the look goes at once");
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
    await p.ctx.close();
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
