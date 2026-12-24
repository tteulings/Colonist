// w93 Board = 3D: a game opens in 3D. Its files come in with the page, the board is built behind the start screen, and until it is there a calm sea lies where the
// flat board would be, never longer than the limit (4 s; 1.5 s when you have to pick; 0.7 s in Rush), and not at all without WebGL, without the files or in Seafarers' set-up.
//   node tests/open3d-w93.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT)   ONLY=opens|limits
const { chromium } = require("playwright"), path = require("path"), fs = require("fs");
const port = +process.argv[2] || 9619, OUT = process.argv[3] || "", ONLY = process.env.ONLY || "", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, total = 0; const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 500) : ""}`); };
/** Every frame: what the player sees. */
const WATCH = () => {
  window.__see = []; let last = ""; const tick = () => {
    const g = window.__colonistGame, v = g?._b3d, w = document.getElementById("boardWrap"); if (g?.canvas && w) {
      const r = w.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), s = document.getElementById("splash") || !(e && w.contains(e)) ? "start" : v?.shown ? (v.board?.since != null ? "3d" : "sea") : getComputedStyle(g.canvas).visibility === "hidden" ? "sea" : "flat";
      if (s !== last) { last = s; window.__see.push([s, Math.round(performance.now())]); }
    } requestAnimationFrame(tick); }; requestAnimationFrame(tick);
};
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), errors = [];
  const open = async ({ pal = "light", lang = "nl", board = "3d", motion = "", files = "", noGl = false, ls = {} } = {}) => {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, { colonist_sound: "off", colonist_lang: lang, "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.theme": "A", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", colonist_board3d_note: "1", colonist_board3d: board, ...(motion ? { "colonist.motion": motion } : {}), ...ls });
    if (noGl) await ctx.addInitScript(() => { const f = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : f.call(this, k, ...a); }; });
    await ctx.addInitScript(WATCH); const page = await ctx.newPage(), got = []; page.setDefaultTimeout(60000); page.on("pageerror", (e) => errors.push(e.message)); page.on("request", (r) => { if (/board3d\/|three-board3d/.test(r.url())) got.push([r.url().split("/src/")[1], Date.now()]); });
    if (files === "blocked") await page.route(/three-board3d/, (r) => r.abort()); if (files === "hanging") await page.route(/three-board3d/, () => {});
    const go = async () => { await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash")); };
    await go(); const G = (f, a) => page.evaluate(f, a);
    /** Opens a game; when the flat board, the sea and 3D came into sight, in ms after the tap. */
    const tap = (q) => G((q) => { window.__see = window.__see.slice(-1); window.__at = performance.now(); document.querySelector(q).click(); }, q), seen = () => G(() => window.__see.filter((x) => x[0] !== "start").map(([s, t]) => [s, Math.round(t - window.__at)])), until = (s, ms) => page.waitForFunction((s) => window.__see.some((x) => x[0] === s && x[1] >= window.__at), s, { timeout: ms }).then(() => true, () => false);
    return { ctx, page, got, G, go, tap, seen, until, shot: async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, n + ".png") }); } } };
  };
  const first = (l, s) => l.find((x) => x[0] === s)?.[1] ?? null, NEW = ".hm-start", BACK = ".sh-continue", pick = async (p, q) => { await p.G((q) => document.querySelector(`[data-q="${q}"]`).click(), q); await sleep(400); };
  try {
    if (ONLY !== "limits") {
      let p = await open({ board: "flat" }); await sleep(1500); ok(!p.got.length && await p.G(() => !document.querySelector('link[href*="board3d"]')), "Flat: nothing of 3D is fetched", p.got); await p.tap(NEW); await p.until("flat", 9000); let l = await p.seen(); ok(l[0]?.[0] === "flat" && l.length === 1, "Flat: the flat board, as always", l); await p.ctx.close();
      // built behind the start screen
      p = await open(); const need = await p.G(async () => { const seen = new Set(), walk = async (u) => { if (seen.has(u) || !/board3d/.test(u)) return; seen.add(u); const t = await (await fetch(u)).text(); for (const m of t.matchAll(/from\s*"(\.[^"]+)"/g)) await walk(new URL(m[1], u).href); }; await walk(new URL("./src/board3d/adapter.js", location.href).href); const have = [...document.querySelectorAll('link[rel="modulepreload"]')].map((x) => x.href); return [...seen].filter((u) => !have.includes(u)); }); ok(!need.length, "every 3D file comes in with the page", need);
      ok(await p.page.waitForFunction(() => window.__colonistGame._b3d.board?.draws > 0, null, { timeout: 25000 }).then(() => true, () => false), "the board is built and drawn once behind the start screen"); ok(await p.G(() => { const v = window.__colonistGame._b3d; return !v.shown && !v.board.running && getComputedStyle(v.canvas).visibility === "hidden"; }), "and costs nothing there");
      await p.tap(NEW); ok(await p.until("3d", 25000), "a new game: 3D comes"); l = await p.seen(); console.log("     a new game, board ready:", JSON.stringify(l)); { const f = first(l, "flat"); ok(f == null || f >= 1400, "the flat board is not seen first (or only after the limit)", l); }
      ok(await p.G(() => { const v = window.__colonistGame._b3d; return !v.fresh; }) || first(l, "flat") != null, "the first tap in 3D counts"); ok(await p.page.waitForFunction(() => !document.getElementById("b3dWait") && !document.querySelector(".b3d-wait"), null, { timeout: 6000 }).then(() => true, () => false), "the line is gone"); await sleep(400); await p.shot("open3d-new-360-nl");
      // reload with a game going on, and open it at once
      await p.G(() => window.__colonistGame.goHome()); await sleep(400); await p.go(); await p.tap(BACK); ok(await p.until("3d", 25000), "a game to resume: 3D comes, with no other touch"); l = await p.seen(); console.log("     resumed at once after a reload:", JSON.stringify(l)); { const f = first(l, "flat"); ok(f == null || f >= 1400, "resumed: the flat board is not seen first (or only after the limit)", l); } await p.ctx.close();
    }
    if (ONLY !== "opens") {
      // the files never arrive: the limit
      let p = await open({ files: "hanging", pal: "night", motion: "reduced" }); await p.tap(NEW); await p.until("sea", 9000); await sleep(500); const line = await p.G(() => { const e = document.querySelector("#b3dWait span"), s = e && getComputedStyle(e); return e && { text: e.textContent, anim: s.animationName, op: s.opacity, menu: [...document.querySelectorAll("#dock button, #dock .btn")].filter((x) => { const r = x.getBoundingClientRect(); return r.width && x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).length }; });
      ok(line?.text === "3D-bord laden\u2026" && line.anim === "none" && line.op === "1", "dark, reduced motion: a calm sea with one line, nothing moves", line); ok(line?.menu > 0, "the bar below can be used", line); ok(await p.until("flat", 12000), "then the flat board"); let l = await p.seen(); const f = first(l, "flat") - first(l, "sea"); ok(f > 700 && f < 6000, "no longer than the limit (and 2 s for a slow computer)", l); console.log("     files that never come:", JSON.stringify(l));
      ok(await p.G(() => { const g = window.__colonistGame; g._b3d.look(); return !g._b3d.veiled && getComputedStyle(g.canvas).visibility === "visible"; }), "and it stays"); if (OUT) { await p.G(() => { const v = window.__colonistGame._b3d; v.look = () => 0; v.seen = false; v.since = performance.now() + 6e4; v.veil(); }); await sleep(300); await p.shot("open3d-wait-360-nl-night"); } await p.ctx.close();
      p = await open({ files: "hanging" }); await pick(p, "mode:rush"); await p.tap(NEW); ok(await p.until("flat", 9000), "Rush: the flat board"); l = await p.seen(); ok(await p.G(() => window.__colonistGame.isRush()) && first(l, "flat") - (first(l, "sea") ?? 0) < 2700, "Rush: after 0.7 s (and 2 s for a slow computer)", l); console.log("     Rush, files that never come:", JSON.stringify(l)); await p.shot("open3d-rush-360-nl"); await p.ctx.close();
      p = await open({ lang: "en", files: "blocked" }); await p.page.waitForFunction(() => window.__colonistGame._b3d.bare, null, { timeout: 9000 }).catch(() => ok(false, "the missing files are noticed behind the start screen")); await p.tap(NEW); ok(await p.until("flat", 9000), "no files: the flat board"); l = await p.seen(); ok(l[0]?.[0] === "flat", "no files: the flat board at once, no sea", l); console.log("     no files:", JSON.stringify(l)); await p.ctx.close();
      p = await open({ noGl: true }); await p.tap(NEW); await p.until("flat", 9000); l = await p.seen(); ok(l[0]?.[0] === "flat", "no WebGL: the flat board from the start", l); await p.ctx.close();
      p = await open({ files: "hanging" }); await pick(p, "board:randsea"); await p.tap(NEW); await p.until("flat", 9000); l = await p.seen(); ok(await p.G(() => !!window.__colonistGame.sea) && first(l, "flat") != null && first(l, "flat") - (first(l, "sea") ?? first(l, "flat")) < 2700, "Seafarers' set-up is on the flat board: at once", l); await p.ctx.close();
    }
  } catch (e) { fails++; console.log("CRASH", String(e.stack || e).slice(0, 700)); } finally { await b.close(); }
  ok(!errors.length, "no page errors", errors.slice(0, 4)); console.log(fails ? `${fails} of ${total} failed` : `ALL OK (${total})`); process.exit(fails ? 1 : 0);
})();
