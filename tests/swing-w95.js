// w95 Flat <-> 3D is one island that stands up: the first 3D picture lies exactly over the flat board, there is never a moment without a board, a tap in the middle counts
// for what you see, reduced motion and slow phones only fade, and a game that has shown its flat board never shows the calm sea again.
//   node tests/swing-w95.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT)   ONLY=strip|rules
const { chromium } = require("playwright"), path = require("path"), fs = require("fs");
const port = +process.argv[2] || 9615, OUT = process.argv[3] || "", ONLY = process.env.ONLY || "", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, total = 0; const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 500) : ""}`); };
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), errors = [];
  const open = async ({ pal = "light", ls = {}, dpr = 1, board = "3d" } = {}) => {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((o) => { for (const [k, v] of Object.entries(o)) if (localStorage.getItem(k) == null) localStorage.setItem(k, v); }, { colonist_sound: "off", colonist_lang: "nl", "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.theme": "A", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", colonist_board3d_note: "1", colonist_board3d: board, colonist_board3d_swing: "always", ...ls });
    const page = await ctx.newPage(); page.setDefaultTimeout(60000); page.on("pageerror", (e) => errors.push(e.message)); await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"));
    const G = (f, a) => page.evaluate(f, a), until = (f, ms = 25000) => page.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
    await G(() => document.querySelector(".hm-start").click()); await until(() => !document.querySelector(".sh-home") && window.__colonistGame.setupPhase);
    return { ctx, page, G, until, shot: async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, n + ".png") }); } } };
  };
  const UP = () => { const v = window.__colonistGame._b3d; return v?.shown && v.canvas.classList.contains("on") && !v.board.swinging && getComputedStyle(window.__colonistGame.canvas).visibility === "hidden"; }, DOWN = () => { const v = window.__colonistGame._b3d; return !v.shown && !v.leaving; };
  const MYTURN = () => { const g = window.__colonistGame; return g.setupPhase && g.currentPlayer?.isHuman && g._b3d.board?.marks?.nodes?.length > 5; };
  try {
    if (ONLY !== "rules") {
      const p = await open({ dpr: 2 }); ok(await p.until(UP, 40000), "a new game opens in 3D"); await sleep(400); await p.G(() => { const g = window.__colonistGame; g._b3d.look = () => 0; g._cancelPendingWork?.(); });
      // the 3D picture from straight above against the flat board: every corner
      const off = await p.G(() => { const g = window.__colonistGame, v = g._b3d, B = v.board, f = Object.getPrototypeOf(g).worldToScreen, was = { ...B.view }, o = v.pose(), R = g.canvas.getBoundingClientRect(), C = v.canvas.getBoundingClientRect(); window.__o = o; window.__w = was; Object.assign(B.view, o); const d = g.geometry.nodes.map((n) => { const a = f.call(g, n.x, n.y), [x, z] = v.mod.toBoard(g, n.x, n.y), q = B.project(x, B._.TOP, z); return Math.hypot(R.left + a.x * R.width / g.boardWidth - C.left - q[0], R.top + a.y * R.height / g.boardHeight - C.top - q[1]); }); Object.assign(B.view, was); return Math.max(...d); });
      ok(off < 1, "the first 3D picture lies exactly over the flat board (px)", off); console.log("     off by at most", off.toFixed(2), "px");
      if (OUT) { // the strip: the flat board, and the way up in steps of time
        await p.G(() => { const v = window.__colonistGame._b3d; v.board.stop(); v.canvas.style.visibility = "hidden"; window.__colonistGame.canvas.style.visibility = ""; window.__colonistGame.requestBoardDraw(); }); await sleep(700); await p.shot("swing-flat"); await p.G(() => { const v = window.__colonistGame._b3d; v.canvas.style.visibility = ""; window.__colonistGame.canvas.style.visibility = "hidden"; });
        for (const k of [0, 0.25, 0.5, 0.75, 1]) { await p.G((k) => { const B = window.__colonistGame._b3d.board, s = k * k * (3 - 2 * k); ["yaw", "el", "d", "x", "z"].forEach((n) => { B.view[n] = window.__o[n] + (window.__w[n] - window.__o[n]) * s; }); return new Promise((r) => requestAnimationFrame(() => { B.frame(3, 0); requestAnimationFrame(r); })); }, k); await p.shot(`swing-${Math.round(k * 100)}`); }
      } await p.ctx.close();
    }
    if (ONLY !== "strip") {
      let p = await open(); ok(await p.until(UP, 40000), "a new game opens in 3D, with the swing"); await p.until(MYTURN, 30000);
      // frame by frame: there is always a board, and the sea never comes back
      await p.G(() => { window.__bad = []; window.__steps = new Set(); const t = () => { const g = window.__colonistGame, v = g._b3d, flat = getComputedStyle(g.canvas).visibility !== "hidden", on = v.canvas?.classList.contains("on"); if (!flat && !on) window.__bad.push("no board"); if (document.querySelector(".b3d-wait")) window.__bad.push("sea"); if (v.board?.swinging) window.__steps.add(Math.round(v.board.view.el * 50)); requestAnimationFrame(t); }; t(); });
      await p.G(() => document.getElementById("b3dBtn").click()); ok(await p.until(DOWN), "Flat: the flat board"); let n = await p.G(() => { const x = window.__steps.size; window.__steps.clear(); return x; }); ok(n > 2, "and the island lay down first", n); ok(await p.G(() => { const v = window.__colonistGame._b3d; return Math.abs(v.board.view.el - 1.57) > 0.05 && !v.board.running; }), "3D rests, with its own view kept");
      await sleep(500); await p.G(() => document.getElementById("b3dBtn").click()); ok(await p.until(UP), "3D: back up"); n = await p.G(() => window.__steps.size); ok(n > 2, "standing up from the flat board", n); ok(!(await p.G(() => window.__bad.length)), "never a moment without a board, never the sea again", await p.G(() => [...new Set(window.__bad)]));
      // a tap in the middle, both ways: the spot you saw
      for (const way of ["down", "up"]) {
        ok(await p.until(MYTURN), `(your pick, ${way})`); const at = await p.G(async (way) => { const g = window.__colonistGame, v = g._b3d, B = v.board; v.look = () => 0; g.confirmBuild = null; g._confirmLevel = () => "always"; if (way === "down") v.flat(5000); else { B.swing({ from: v.pose() }); B.release(5000); } await new Promise((r) => setTimeout(r, 2400)); const C = v.canvas.getBoundingClientRect(), id = (window.__ids = [...B.marks.nodes])[Math.floor(window.__ids.length / 2)], q = g.geometry.nodes[id], [x, z] = v.mod.toBoard(g, q.x, q.y), s = B.project(x, B._.TOP, z); return { id, x: C.left + s[0], y: C.top + s[1], el: B.view.el, moving: B.swinging }; }, way);
        // the finger comes down on the picture as it is at that moment
        const hit = await p.G((id) => { const g = window.__colonistGame, v = g._b3d, B = v.board, C = v.canvas.getBoundingClientRect(), q = g.geometry.nodes[id], [x, z] = v.mod.toBoard(g, q.x, q.y), s = B.project(x, B._.TOP, z), e = (t) => new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientX: C.left + s[0], clientY: C.top + s[1] }); v.canvas.dispatchEvent(e("pointerdown")); const still = !B.swinging; v.canvas.dispatchEvent(e("pointerup")); return { still, pick: g.confirmBuild?.id ?? null, built: !!g.geometry.nodes[id].structure, done: !B.swinging, el: B.view.el, shown: v.shown }; }, at.id);
        ok(at.moving && hit.still, `${way}: a finger stops the swing`, [at, hit]); ok(hit.pick === at.id || hit.built, `${way}: the tap is for the spot you saw`, [at, hit]); ok(hit.done && hit.shown === (way === "up"), `${way}: and the board is in its place`, hit); await p.G(() => { const g = window.__colonistGame, v = g._b3d; g.confirmBuild = null; delete v.look; g.render(); }); await p.until(UP, 15000);
      } await p.ctx.close();
      p = await open({ ls: { "colonist.motion": "reduced" } }); ok(await p.until(UP, 40000), "reduced motion: 3D comes"); ok(await p.G(() => { const v = window.__colonistGame._b3d; return v.pose() === null; }), "with a fade only"); await p.G(() => document.getElementById("b3dBtn").click()); ok(await p.until(DOWN, 3000), "and goes with one"); await p.ctx.close();
      p = await open({ ls: { colonist_board3d_swing: "no" } }); ok(await p.until(UP, 40000), "a slow computer: 3D comes"); const s = await p.G(() => ({ lag: Math.round(window.__colonistGame._b3d.board.lag), el: window.__colonistGame._b3d.board.view.el })); ok(s.el < 1.4, "in its usual view", s); console.log("     pictures here take", s.lag, "ms"); await p.ctx.close();
    }
  } catch (e) { fails++; console.log("CRASH", String(e.stack || e).slice(0, 700)); } finally { await b.close(); }
  ok(!errors.length, "no page errors", errors.slice(0, 4)); console.log(fails ? `${fails} of ${total} failed` : `ALL OK (${total})`); process.exit(fails ? 1 : 0);
})();
