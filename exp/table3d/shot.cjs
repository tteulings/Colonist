// w90 mockup pictures of the TABLE look (ONLY=island,table for both), then the table close up. The app itself never asks for the look.
//   node exp/table3d/shot.cjs W H lang palette OUTPREFIX   (server: node tests/serve.mjs . 9617)   A game that is not far enough yet is kept in OUTPREFIX.save.json: run again.
const { chromium } = require("playwright"), fs = require("fs");
const [W, H, lang, pal, out] = process.argv.slice(2), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), saved = `${out}.save.json`;
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0) + "s", ...a);
  try {
    const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
    const keep = fs.existsSync(saved) ? JSON.parse(fs.readFileSync(saved)) : null;
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, { ...(keep || {}), colonist_sound: "off", colonist_lang: lang, "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.theme": "A", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.explain": "off", colonist_review_auto: "off", colonist_board3d_note: "1", colonist_board3d: "flat" });
    const page = await ctx.newPage(); page.on("pageerror", (e) => console.log("ERR", e.stack.slice(0, 500))); page.on("console", (m) => /3D board/.test(m.text()) && console.log("LOG", m.text().slice(0, 600)));
    await page.route(/src\/board3d-view\.js/, async (r) => { const q = await r.fetch(), t = await q.text(); await r.fulfill({ response: q, body: t.replace("createBoard3D(this.canvas, {", "createBoard3D(this.canvas, { ...(window.__b3d || {}),").replace("pad: () => this.pads()", "pad: () => (window.__b3d?.grow ? window.__b3d.grow(this.pads()) : this.pads())") }); });
    await page.goto("http://localhost:9617/index.html?lbapi=http://localhost:1"); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); log("ready");
    if (keep) { await page.click(".sh-continue", { timeout: 8000 }); await sleep(1500); log("resumed"); } else { await page.evaluate(() => { const g = window.__colonistGame; g.startNewGame({ ...g.settings, mode: "classic", board: "island", players: 4, numBots: 3 }); }); await sleep(300); }
    const at = () => page.evaluate(() => { const g = window.__colonistGame, h = g.players[g.currentPlayer?.id ?? g.currentPlayerIndex], n = g.geometry.nodes.filter((q) => q.structure === "city").length; return { setup: g.setupPhase, turn: g.turn, me: !!h?.isHuman && !g.hasRolled && !g.setupPhase, n, over: !!g.gameOver }; });
    let q = await at(); const good = (o) => o.me && ((o.n >= 2 && o.turn >= 8) || o.turn > 18);
    if (!good(q)) { await page.evaluate(() => window.__colonistGame.startAutoplay()); while (Date.now() - t0 < 72000) { await sleep(120); q = await at(); if (good(q)) break; } await page.evaluate(() => window.__colonistGame.stopAutoplay()); await sleep(1500); fs.writeFileSync(saved, JSON.stringify(await page.evaluate(() => ({ ...localStorage })))); q = await at(); }
    log(JSON.stringify(q)); if (!good(q)) { console.log("not far enough yet: run again"); return; }
    await sleep(800); await page.evaluate(() => { const g = window.__colonistGame, h = g.players.find((q) => q.isHuman); Object.assign(h.resources, { wood: 2, brick: 1, sheep: 1, wheat: 3, ore: 2 }); g.render(); });
    log(JSON.stringify(await page.evaluate(() => document.elementsFromPoint(5, 118).map((e) => `${e.tagName}#${e.id}.${e.className} ${getComputedStyle(e).backgroundColor} ${getComputedStyle(e).backgroundImage.slice(0, 40)}`))));
    for (const style of (process.env.ONLY || "table").split(",")) {
      await page.evaluate(async (style) => {
        const V = await import("./src/board3d-view.js"); V.setBoard3d(false); let over = null, sym = "", P = "";
        if (style === "table") { const A = (await import("./src/themes/sunny/art.js")).default; P = document.documentElement.dataset.palette; A.setPalette("light"); sym = A.uiDefs(); A.setPalette(P || "light"); }
        document.getElementById("wmock")?.remove(); if (style === "table") { const w = document.getElementById("boardWrap").getBoundingClientRect(), a = document.querySelector(".app").getBoundingClientRect(), up = w.top - a.top, dn = a.bottom - w.bottom; over = (q) => ({ ...q, top: q.top + up, bottom: q.bottom + dn }); const s = document.createElement("style"), n = P === "night"; s.id = "wmock"; s.textContent = `html, html[data-theme], html .app, html .board-wrap { --sea-bg: ${n ? "#20140B" : "#8F5C31"} !important; --sea-image: none !important; } html .app, html .board-wrap, html body { background: ${n ? "#20140B" : "#8F5C31"} !important; } #boardWrap canvas:not(#board3d) { visibility: hidden; } #boardWrap { overflow: visible !important; } #board3d { -webkit-mask-image: none !important; mask-image: none !important; top: ${-up}px !important; height: calc(100% + ${up + dn}px) !important; }`; document.head.append(s); } window.__b3d = style === "table" ? { style, art: () => sym, grow: over } : {}; V.setBoard3d(true);
      }, style);
      await page.waitForFunction(() => window.__colonistGame._b3d?.shown, null, { timeout: 30000 }); await sleep(3500); await page.screenshot({ path: `${out}-${style}.png` });
      if (style === "table") { await page.evaluate(() => { const b = window.__colonistGame._b3d.board, v = b.view; Object.assign(v, { d: v.d * 0.5, el: 0.62, yaw: v.yaw + 0.45 }); b.zoomed(); }); await sleep(2500); await page.screenshot({ path: `${out}-close.png` }); }
      log(style, JSON.stringify(await page.evaluate(() => { const b = window.__colonistGame._b3d.board; b.touch(); return b.info(); })));
    }
  } catch (e) { console.log("CRASH", String(e.stack).slice(0, 700)); } finally { await b.close(); }
})();
