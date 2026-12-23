// The 3D board and the flat living board together: node tests/board3d-life-w81.js PORT [SHOTS=dir]   (server: node tests/serve.mjs . PORT)
// While 3D shows, the flat overlay (wagons, boats, smoke) is hidden and draws nothing; back on flat it runs again; 3D once more hides it again.
const { chromium } = require("playwright"); const port = +process.argv[2] || 9482;
let fails = 0; const ok = (c, m, x) => { console.log(`${c ? "ok  " : "FAIL"} ${m} ${JSON.stringify(x)}`); if (!c) fails += 1; };
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    const c = await b.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await c.addInitScript(() => { localStorage.setItem("colonist_board3d", "3d"); localStorage.setItem("colonist_lang", "nl"); localStorage.setItem("colonist.palette", "light"); localStorage.setItem("colonist_sound", "off"); });
    const p = await c.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await p.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 30000 });
    await p.evaluate(() => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" }); g.home?.hide?.(); g.home?.close?.(); });
    for (let i = 0; i < 160; i += 1) { if (await p.evaluate(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; const q = g.players[g.setupQueue[g.setupStep]]; if (q?.isHuman && g.setupAction) { const l = [...g.api.spots(q.id)[g.setupAction]]; if (l.length) g._applyPiece(q, { type: g.setupAction, id: l[l.length >> 1] }, true); } return false; })) break; await p.waitForTimeout(150); }
    const state = () => p.evaluate(() => { const g = window.__colonistGame, L = g.boardLife, e = document.getElementById("boardLife"); return { shown: g._b3d.shown, paused: L.stats.paused, frames: L.stats.frames, overlay: e ? getComputedStyle(e).display : "none", flat: g.canvas.style.visibility }; });
    const up = () => p.waitForFunction(() => window.__colonistGame._b3d.shown, null, { timeout: 60000 }).then(() => true, () => false);
    const still = async (tag) => { await p.waitForTimeout(700); const a = await state(); await p.waitForTimeout(1500); const z = await state(); ok(z.shown && z.paused === "3d" && z.overlay === "none" && z.frames === a.frames, `${tag}: the flat overlay is hidden and draws nothing`, { a, z }); };
    ok(await up(), "3D shows", await state()); await still("3D");
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/3d.png` });
    await p.evaluate(() => document.getElementById("b3dBtn").click());
    const runs = await p.waitForFunction(() => { const g = window.__colonistGame, L = g.boardLife, e = document.getElementById("boardLife"); return !g._b3d.shown && L.stats.paused === "" && e && getComputedStyle(e).display !== "none"; }, null, { timeout: 20000 }).then(() => true, () => false);
    ok(runs, "flat: the living board runs again", await state());
    if (process.env.SHOTS) { await p.waitForTimeout(2500); await p.screenshot({ path: `${process.env.SHOTS}/flat.png` }); }
    await p.evaluate(() => document.getElementById("b3dBtn").click()); ok(await up(), "3D again", await state()); await still("3D again");
    ok(!errs.length, "no page errors", errs);
  } finally { await b.close(); }
  console.log(fails ? `FAILED ${fails}` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
