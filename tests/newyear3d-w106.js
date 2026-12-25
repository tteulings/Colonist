// w106 New Year on the 3D boards (src/board3d/fireworks.js): at most one draw call more while a burst is there, none without; the board draws
// no more often for it than the life on it already does; never while you choose a spot, never over the land or the mist, never when still.
//   node tests/newyear3d-w106.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT; draws in software)   PART=early: the pictures by day and at night
const { chromium } = require("playwright"); const path = require("path");
const port = +process.argv[2] || 9620, OUT = process.argv[3] || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); };
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const errors = [];
  const open = async ({ island = "world", pal = "light", force = "newyear" } = {}) => {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); },
      { colonist_board3d: "3d", colonist_board3d_island: island, colonist_lang: "nl", "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.botSpeed": "0", colonist_board3d_swing: "always", colonist_sound: "off", colonist_review_auto: "off", "colonist.seasonForce": force });
    await ctx.addInitScript(() => { const P = window.WebGL2RenderingContext?.prototype; if (!P) return; let n = 0; window.__dc = { frames: [] };
      for (const k of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) { const f = P[k]; if (f) P[k] = function (...a) { n += 1; return f.apply(this, a); }; }
      const tick = () => { if (n) { window.__dc.frames.push(n); if (window.__dc.frames.length > 400) window.__dc.frames.shift(); } n = 0; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await ctx.addInitScript(() => { window.__colonistFireworksQuiet = true; }); // only the bursts the test asks for
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`);
    await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 60000 });
    return { ctx, page, G: (f, a) => page.evaluate(f, a), shot: async (n) => { if (OUT) await page.screenshot({ path: path.join(OUT, n + ".png") }); } };
  };
  const game = async (p, board, bots) => {
    await p.G((o) => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: o.board, numBots: o.bots, seed: 4242, botStyleMode: "all", allPreset: "intermediate" }); g.home?.hide?.(); g.resolveRobber = async () => {}; }, { board, bots });
    for (let i = 0; i < 300; i += 1) { if (await p.G(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; const q = g.players[g.setupQueue[g.setupStep]]; if (q?.isHuman && g.setupAction) { const l = [...g.api.spots(q.id)[g.setupAction]]; if (l.length) g._applyPiece(q, { type: g.setupAction, id: l[l.length >> 1] }, true); } return false; })) break; await sleep(200); }
    const up = await p.page.waitForFunction(() => { const v = window.__colonistGame._b3d; return v.shown && v.board?.ready !== false && !v.board.swinging; }, null, { timeout: 120000 }).then(() => true, () => false); await sleep(2000);
    await p.G(() => document.querySelectorAll("[data-decline]").forEach((b) => b.click())); return up;
  };
  // draw calls per frame (median) and frames drawn in 3 s, left alone (no touch): what the board draws by itself
  const measure = (p, ms = 3000) => p.G(async (ms) => { const c = window.__colonistGame._b3d.board._.fw.mesh, fw = c.visible ? c.count : 0; window.__dc.frames = []; await new Promise((r) => setTimeout(r, ms)); const f = [...window.__dc.frames].sort((a, b) => a - b);
    return { calls: f.length ? f[f.length >> 1] : 0, high: f.length ? f[f.length - 1] : 0, frames: f.length, fw }; }, ms);
  const cloudNow = (p, o) => p.G((o) => { window.__colonistFireworks = o; }, o);
  const run = async (name, opt, board, bots, f) => {
    const t0 = Date.now(), p = await open(opt); const up = await game(p, board, bots); const a = await measure(p);
    await cloudNow(p, f); await sleep(500); await p.shot(name); const c = await measure(p, 1200); console.log(name, ((Date.now() - t0) / 1000).toFixed(0) + " s");
    ok(up && a.fw === 0 && c.fw >= 1 && c.calls <= a.calls + 1, `${name}: draw calls ${a.calls} without fireworks, ${c.calls} with a burst (at most 1 more)`, { a, c });
    ok(c.frames * 3000 / 1200 <= a.frames * 1.15 + 3, `${name}: frames drawn in 3 s by itself: ${a.frames} without, ${c.frames} with bursts (no more than the life already draws)`, { a: a.frames, c: c.frames });
    return p;
  };
  try {
    const part = process.env.PART || "";
    let p = await run("ny-world-360-night", { pal: "night" }, "island", 3, 2); await p.ctx.close();
    p = await run("ny-world-360-day", {}, "island", 3, 2); await p.ctx.close();
    if (part !== "early") { p = await run("ny-island-360-night", { pal: "night", island: "island" }, "island", 3, 2); await p.ctx.close(); }
    if (part !== "early") { /* polish: picking, Mist, calm (to come) */ }
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
