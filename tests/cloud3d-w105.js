// w105 now and then a little cloud over the 3D boards (src/board3d/cloud.js): at most one draw call more while one is there, none without; the board draws
// no more often for it than the life on it already does; never while you choose a spot, never on the Mist map, never when still.
//   node tests/cloud3d-w105.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT; draws in software)   PART=early: the pictures by day and at night
const { chromium } = require("playwright"); const path = require("path");
const port = +process.argv[2] || 9620, OUT = process.argv[3] || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); };
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const errors = [];
  const open = async ({ island = "world", pal = "light", force = "none", look = "" } = {}) => {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); },
      { colonist_board3d: "3d", colonist_board3d_island: island, colonist_lang: "nl", "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.botSpeed": "0", colonist_board3d_swing: "always", colonist_sound: "off", colonist_review_auto: "off", "colonist.seasonForce": force, ...(look ? { colonist_board3d_look: look } : {}) });
    await ctx.addInitScript(() => { const P = window.WebGL2RenderingContext?.prototype; if (!P) return; let n = 0; window.__dc = { frames: [] };
      for (const k of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) { const f = P[k]; if (f) P[k] = function (...a) { n += 1; return f.apply(this, a); }; }
      window.__dcN = () => n; const tick = () => { if (n) { window.__dc.frames.push(n); if (window.__dc.frames.length > 400) window.__dc.frames.shift(); } n = 0; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await ctx.addInitScript(() => { window.__colonistCloudQuiet = true; }); // only the clouds the test asks for
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`);
    await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 60000 });
    return { ctx, page, cloudNow: (o) => page.evaluate((o) => { window.__colonistCloud = o; }, o), G: (f, a) => page.evaluate(f, a), shot: async (n) => { if (OUT) await page.screenshot({ path: path.join(OUT, n + ".png"), timeout: 90000 }); } };
  };
  const game = async (p, board, bots) => {
    await p.G((o) => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: o.board, numBots: o.bots, seed: 4242, botStyleMode: "all", allPreset: "intermediate" }); g.home?.hide?.(); g.resolveRobber = async () => {}; }, { board, bots });
    for (let i = 0; i < 300; i += 1) { if (await p.G(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; const q = g.players[g.setupQueue[g.setupStep]]; if (q?.isHuman && g.setupAction) { const l = [...g.api.spots(q.id)[g.setupAction]]; if (l.length) g._applyPiece(q, { type: g.setupAction, id: l[l.length >> 1] }, true); } return false; })) break; await sleep(200); }
    const up = await p.page.waitForFunction(() => { const v = window.__colonistGame._b3d; return v.shown && v.board?.ready !== false && !v.board.swinging; }, null, { timeout: 120000 }).then(() => true, () => false); await sleep(2000);
    await p.G(() => document.querySelectorAll("[data-decline]").forEach((b) => b.click())); return up;
  };
  // draw calls per frame (median) and frames drawn in 3 s, left alone (no touch): what the board draws by itself
  const measure = (p, ms = 3000) => p.G(async (ms) => { window.__dc.frames = []; await new Promise((r) => setTimeout(r, ms)); const f = [...window.__dc.frames].sort((a, b) => a - b), c = window.__colonistGame._b3d.board._.cloud.mesh;
    return { calls: f.length ? f[f.length >> 1] : 0, frames: f.length, cloud: c.visible ? c.count : 0 }; }, ms);
  // the same frozen moment painted three times at once (nothing moves in between): the mesh hidden, shown, hidden again; and how many frames the page still gets
  const frozen = (p) => p.G(async (key) => { const v = window.__colonistGame._b3d, m = v.board._[key].mesh, paint = () => { const a = window.__dcN(); v.canvas.paintNow(); return window.__dcN() - a; };
    const was = m.visible, n = m.count; paint(); m.visible = false; const off = paint(); m.visible = n > 0; const on = paint(); m.visible = false; const off2 = paint(); m.visible = was;
    let raf = 0; const t0 = performance.now(); await new Promise((r) => { const f = () => { raf += 1; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
    return { off: Math.min(off, off2), on, shown: n, raf2s: raf }; }, "cloud");
  const cloudNow = (p, o) => p.G((o) => { window.__colonistCloud = o; }, o);
  const run = async (name, opt, board, bots, f) => {
    const t0 = Date.now(), p = await open(opt); const up = await game(p, board, bots); await sleep(1000); const a = await measure(p, 4000);
    await cloudNow(p, f); await sleep(1500); const z = await frozen(p); const c = await measure(p, 4000); await p.shot(name); console.log(name, ((Date.now() - t0) / 1000).toFixed(0) + " s", JSON.stringify({ a, z, c }));
    ok(up && a.cloud === 0 && z.shown >= 2 && z.on <= z.off + 1, `${name}: the same frozen moment: ${z.off} draw calls without the cloud, ${z.on} with it (at most 1 more)`, z);
    ok(c.frames <= a.frames * 1.15 + 3, `${name}: frames drawn in 4 s by itself: ${a.frames} without, ${c.frames} with a cloud (no more than the life already draws)`, { a: a.frames, c: c.frames });
    return p;
  };
  try {
    const part = process.env.PART || "";
    if (part === "checks") {
      const vis = (p) => p.G(() => { const c = window.__colonistGame._b3d.board._.cloud.mesh; return c.visible ? c.count : 0; });
      // the living island: a cloud comes when asked; while you choose a spot it fades away; with reduced motion there is none
      let p = await open({ island: "island" }); let up = await game(p, "island", 3); await p.cloudNow({ at: 0.45, d: 1.15 }); await sleep(1500); const v0 = await vis(p);
      await p.G(() => { const bd = window.__colonistGame._b3d.board, B = bd.state, m = { nodes: B.nodes.slice(0, 6).map((n) => n.id), cities: [], edges: [], hexes: null, color: "#ffffff" }; window.__keep = setInterval(() => bd.spots(m), 150); }); // spots to choose, kept as the view keeps them
      await sleep(2500); const v1 = await vis(p);
      await p.cloudNow({ at: 0.45, d: 1.15 }); await sleep(2500); const v2 = await vis(p); await p.G(() => { clearInterval(window.__keep); window.__colonistGame._b3d.board.spots(null); });
      await p.page.emulateMedia({ reducedMotion: "reduce" }); await sleep(500); await p.cloudNow({ at: 0.45, d: 1.15 }); await sleep(1500); const v3 = await vis(p); await p.ctx.close();
      ok(up && v0 >= 2, "the living island: a cloud (with its shadow) when one comes", v0);
      ok(v1 === 0 && v2 === 0, "while you choose a spot it fades away, and one that would come stays away", { v1, v2 });
      ok(v3 === 0, "reduced motion: no cloud", v3);
      p = await open(); up = await game(p, "fog", 3); const fs = await p.G(() => window.__colonistGame._b3d.style); await p.cloudNow({ at: 0.45, d: 1.15 }); await sleep(1500); const f = await vis(p); await p.ctx.close();
      ok(up && fs === "world" && f === 0, "the Mist map in the realistic world (the live setting): no cloud", { fs, f });
      p = await open({ look: "table" }); up = await game(p, "island", 3); const st = await p.G(() => window.__colonistGame._b3d.style); await p.cloudNow({ at: 0.45, d: 1.15 }); await sleep(1500); const tb = await vis(p); await p.ctx.close();
      ok(up && st === "table" && tb === 0, "the table: no cloud", { st, tb });
    } else {
    let p = await run("cloud-world-360-day-sea", {}, "island", 3, { at: 0.42, d: 1.15, two: true }); await p.cloudNow({ at: 0.5, d: 0.1, two: false }); await sleep(2500); await p.shot("cloud-world-360-day-land"); await p.ctx.close();
    p = await run("cloud-world-360-night-sea", { pal: "night" }, "island", 3, { at: 0.42, d: 1.15, two: true }); await p.ctx.close();
    if (part !== "early") p = await run("cloud-island-360-day", { island: "island" }, "island", 3, { at: 0.5, d: -1.05, two: true }); if (part !== "early") await p.ctx.close();
    }
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
