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
      window.__dcN = () => n; window.__dc.ticks = 0; const tick = () => { window.__dc.ticks += 1; if (n) { window.__dc.frames.push(n); if (window.__dc.frames.length > 400) window.__dc.frames.shift(); } n = 0; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await ctx.addInitScript(() => { window.__colonistFireworksQuiet = true; }); // only the bursts the test asks for
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("console", m.type(), m.text().slice(0, 300)); });
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`);
    await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 60000 });
    return { ctx, page, G: (f, a) => page.evaluate(f, a), shot: async (n) => { if (OUT) await page.screenshot({ path: path.join(OUT, n + ".png"), timeout: 90000 }); } };
  };
  const game = async (p, board, bots) => {
    await p.G((o) => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: o.board, numBots: o.bots, seed: 4242, botStyleMode: "all", allPreset: "intermediate" }); g.home?.hide?.(); g.resolveRobber = async () => {}; }, { board, bots });
    for (let i = 0; i < 300; i += 1) { if (await p.G(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; const q = g.players[g.setupQueue[g.setupStep]]; if (q?.isHuman && g.setupAction) { const l = [...g.api.spots(q.id)[g.setupAction]]; if (l.length) g._applyPiece(q, { type: g.setupAction, id: l[l.length >> 1] }, true); } return false; })) break; await sleep(200); }
    const up = await p.page.waitForFunction(() => { const v = window.__colonistGame._b3d; return v.shown && v.board?.ready !== false && !v.board.swinging; }, null, { timeout: 120000 }).then(() => true, () => false); await sleep(2000);
    await p.G(() => document.querySelectorAll("[data-decline]").forEach((b) => b.click())); return up;
  };
  // draw calls per frame (median) and frames drawn in 3 s, left alone (no touch): what the board draws by itself
  const measure = (p, ms = 3000) => p.G(async (ms) => { const c = window.__colonistGame._b3d.board._.fw.mesh, fw = c.visible ? c.count : 0; window.__dc.frames = []; window.__dc.ticks = 0; await new Promise((r) => setTimeout(r, ms)); const ticks = window.__dc.ticks; const f = [...window.__dc.frames].sort((a, b) => a - b);
    return { ticks, share: ticks ? +(f.length / ticks).toFixed(2) : 0, calls: f.length ? f[f.length >> 1] : 0, high: f.length ? f[f.length - 1] : 0, frames: f.length, fw }; }, ms);
  // the same frozen moment painted three times at once (nothing moves in between): the mesh hidden, shown, hidden again; and how many frames the page still gets
  const frozen = (p) => p.G(async (key) => { const v = window.__colonistGame._b3d, m = v.board._[key].mesh, paint = () => { const a = window.__dcN(); v.canvas.paintNow(); return window.__dcN() - a; };
    const gl = v.canvas.getContext("webgl2"), cost = () => { const t = performance.now(); v.canvas.paintNow(); gl.finish(); return performance.now() - t; };
    const cv2 = document.createElement("canvas"); cv2.width = v.canvas.width >> 1; cv2.height = v.canvas.height >> 1; const c2 = cv2.getContext("2d", { willReadFrequently: true }); const px = () => { c2.clearRect(0, 0, cv2.width, cv2.height); c2.drawImage(v.canvas, 0, 0, cv2.width, cv2.height); return c2.getImageData(0, 0, cv2.width, cv2.height).data; }; // what the canvas shows, read in the same task as the paint
    const was = m.visible, n = m.count; paint(); m.visible = false; const off = paint(); m.visible = n > 0; const on = paint(); m.visible = false; const off2 = paint(); m.visible = false; const msOff = cost(); m.visible = n > 0; const msOn = cost(); m.visible = false; v.canvas.paintNow(); const A = px(); m.visible = n > 0; v.canvas.paintNow(); const Bp = px(); m.visible = was; let changed = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - Bp[i]) + Math.abs(A[i + 1] - Bp[i + 1]) + Math.abs(A[i + 2] - Bp[i + 2]) > 40) changed += 1;
    let raf = 0; const t0 = performance.now(); await new Promise((r) => { const f = () => { raf += 1; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
    return { off: Math.min(off, off2), on, shown: n, raf2s: raf, msOff: Math.round(msOff), msOn: Math.round(msOn), changed }; }, "fw");
  const cloudNow = (p, o) => p.G((o) => { window.__colonistFireworks = o; }, o);
  const run = async (name, opt, board, bots, f) => {
    const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + " s", p = await open(opt); const up = await game(p, board, bots); console.log(name, "up", up, T());
    const a = await measure(p); console.log(name, "before", JSON.stringify(a), T());
    await p.G(() => { window.__colonistFireworksHold = 0.3; }); await cloudNow(p, f); await sleep(600); const z = await frozen(p); // (held at one age: on this slow machine a burst may be nearly over before the paint) console.log(name, "frozen", JSON.stringify(z), T());
    // with a cloud there as well (2.2.7): each of the two at most one draw call more, at one frozen moment
    await p.G(() => { window.__colonistFireworksHold = 0.3; window.__colonistCloud = { at: 0.45, d: 1.15 }; }); await cloudNow(p, f); await sleep(600);
    const two = await p.G(() => { const v = window.__colonistGame._b3d, F = v.board._.fw.mesh, C = v.board._.cloud.mesh, n = () => window.__dcN(), paint = () => { const a = n(); v.canvas.paintNow(); return n() - a; }, wf = F.visible, wc = C.visible, r = {};
      paint(); for (const [k, f_, c_] of [["none", 0, 0], ["fw", 1, 0], ["cloud", 0, 1], ["both", 1, 1]]) { F.visible = !!f_ && F.count > 0; C.visible = !!c_ && C.count > 0; r[k] = paint(); } F.visible = wf; C.visible = wc; r.fwN = F.count; r.cloudN = C.count; return r; });
    console.log(name, "with a cloud too", JSON.stringify(two));
    ok(two.fwN > 0 && two.cloudN > 0 && two.fw <= two.none + 1 && two.cloud <= two.none + 1 && two.both <= two.none + 2, `${name}: bursts and a cloud at one frozen moment: ${two.none} draw calls, ${two.fw} with the bursts, ${two.cloud} with the cloud, ${two.both} with both (each at most 1 more)`, two);
    await p.G(() => { window.__colonistFireworksHold = 0.3; }); await cloudNow(p, f); await sleep(600); const held = await p.G(() => { const c = window.__colonistGame._b3d.board._.fw.mesh; return c.visible ? c.count : 0; }); await p.shot(name); await p.G(() => { window.__colonistFireworksHold = null; }); console.log(name, "picture", held, T());
    const per = []; for (let i = 0; i < 6; i += 1) per.push(await p.G(() => new Promise((r) => { let k = 0; const t0 = performance.now(), f = () => { k += 1; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(k); }; requestAnimationFrame(f); }))); console.log(name, "frames per second after the picture", JSON.stringify(per), T());
    const b = await measure(p); console.log(name, "after", JSON.stringify(b), T());
    ok(up && a.fw === 0 && z.shown >= 1 && z.on <= z.off + 1 && z.changed > 100, `${name}: the same frozen moment: ${z.off} draw calls without the bursts, ${z.on} with ${z.shown / 3} burst(s) (at most 1 more); ${z.changed} pixels differ (they are really drawn)`, z);
    ok(z.raf2s >= 1 && b.frames >= 1, `${name}: the page keeps drawing while a burst is there (${z.raf2s} frames in 2 s on this machine) and after it`, { raf2s: z.raf2s, after: b.frames });
    ok(b.fw === 0, `${name}: after the bursts nothing of them is drawn any more (${b.calls} draw calls, ${a.calls} before; the board's own life draws every frame either way, ${a.share} / ${b.share} of the frames here)`, { a, b });
    return p;
  };
  try {
    const part = process.env.PART || "";
    const only = process.env.ONLY || ""; let p;
    if (only !== "night") { p = await run("ny-world-360-day", {}, "island", 3, 2); await p.ctx.close(); }
    if (only !== "day") { p = await run("ny-world-360-night", { pal: "night" }, "island", 3, 2); await p.ctx.close(); }
    if (part !== "early") { p = await run("ny-island-360-night", { pal: "night", island: "island" }, "island", 3, 2); await p.ctx.close(); }
    if (part !== "early") { /* polish: picking, Mist, calm (to come) */ }
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
