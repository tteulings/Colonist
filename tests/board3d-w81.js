// w81 The optional 3D board (src/board3d-view.js, src/board3d/): node tests/board3d-w81.js PORT   (server: node tests/serve.mjs . PORT)   SHOTS=dir  ONLY=main|boards|fall
// 1. off: nothing of src/board3d/ or src/vendor/ is fetched, no 3D canvas; Settings > Appearance > Board has Flat / 3D (nl: Plat / 3D), 44 px high;
// 2. on, in a real game (360 nl light): the set-up stays flat; in the main phase 3D shows; a road and a city built through the game's own API and a moved
//    robber show in the 3D state; choosing a piece / the robber brings the flat board (real taps work there) and 3D comes back; the note comes once;
//    Home over the board stops drawing, coming back starts it; reduced motion draws nothing while nothing changes; the seat and page's own effects use the 3D
//    view (worldToScreen) only while it shows; Flat in Settings removes the canvas; the game's random stream and saved state are not touched;
// 3. six players, Roar Special, Rush, Seafarers, Fog (nothing of a hidden tile in the 3D state): played by the bots, no page error;
// 4. no WebGL, or a lost context: the flat board and a clear line. All: nothing from another host, no page error.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 9482, SHOTS = process.env.SHOTS || null, ONLY = process.env.ONLY || "", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 500) : ""}`); if (!c) fails += 1; };
const ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
async function open(b, { w = 360, h = 780, lang = "nl", pal = "light", on = false, reduced = false, noGl = false, dpr = 1 } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: w < 700, hasTouch: w < 700, serviceWorkers: "block", reducedMotion: reduced ? "reduce" : "no-preference" });
  await ctx.addInitScript(([l, p, o, ng]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.autoDarkToast", "1"); if (o) localStorage.setItem("colonist_board3d", "3d"); } } catch (_) { /* */ }
    if (ng) { const f = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : f.call(this, k, ...a); }; } }, [lang, pal, on, noGl]);
  const page = await ctx.newPage(), errs = [], urls = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("request", (r) => urls.push(r.url())); page.on("console", (m) => { if (/3D board|WebGL|shader/i.test(m.text()) && m.type() !== "log" && !/GPU stall|swiftshader|software/i.test(m.text())) errs.push("console: " + m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(300);
  const G = (f, a) => page.evaluate(f, a), wait = (f, a, ms = 30000) => page.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false);
  return { ctx, page, errs, urls, G, wait, shot: async (n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, n + ".png") }); } } };
}
const start = (p, s) => p.G((s) => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate", ...s }); g.home?.hide?.(); g.home?.close?.(); }, s);
const UP = () => window.__colonistGame._b3d.shown, FLAT = () => { const v = window.__colonistGame._b3d; return !v.shown && window.__colonistGame.canvas.style.visibility !== "hidden"; };
const local = (p) => p.urls.filter((u) => !/^(data|blob):/.test(u) && !/^http:\/\/localhost/.test(u));
/** The human's set-up picks through the game's own call, the bots play theirs. */
async function setup(p) { for (let i = 0; i < 160; i += 1) { const s = await p.G(() => { const g = window.__colonistGame; if (!g.setupPhase) return "done"; const q = g.players[g.setupQueue[g.setupStep]]; if (!q?.isHuman || !g.setupAction) return "bots"; const sp = g.api.spots(q.id), l = [...sp[g.setupAction]]; if (!l.length) return "none"; g._applyPiece(q, { type: g.setupAction, id: l[Math.floor(l.length / 2)] }, true); return "put"; }); if (s === "done") return true; await sleep(150); } return false; }

async function main(b) {
  const p = await open(b), { G, wait, page } = p;
  ok(!p.urls.some((u) => /board3d\/|vendor\//.test(u)) && !(await G(() => document.getElementById("board3d"))), "off: no 3D code fetched");
  await start(p); await sleep(500);
  ok(!p.urls.some((u) => /src\/board3d\/|three-board3d/.test(u)), "off, in a game: still nothing fetched");
  // Settings
  await G(() => window.__colonistGame.home?.show?.()); await sleep(500); await page.locator(".sh-gear").first().tap(); await sleep(600);
  const row = await G(() => { const l = [...document.querySelectorAll("[data-b3d]")]; l[0]?.scrollIntoView({ block: "center" }); return { t: l.map((x) => x.textContent.trim()), h: l.map((x) => Math.round(x.getBoundingClientRect().height)), name: document.getElementById("shB3T")?.innerText, sel: l.map((x) => x.getAttribute("aria-checked")) }; });
  ok(row.t.join() === "Plat,3D" && row.sel.join() === "true,false", "Settings: Bord, Plat / 3D, Plat is on", row); ok(/^Bord/.test(row.name) && !/When you pick/.test(row.name), "Settings: in Dutch", row.name); ok(row.h.every((h) => h >= 40), "Settings: big enough to tap", row.h); await p.shot("settings");
  await page.locator('[data-b3d="3d"]').tap(); ok(await G(() => localStorage.getItem("colonist_board3d")) === "3d", "3D is saved");
  await page.locator(".sh-settings .st-close").tap(); await sleep(400);
  await start(p); await sleep(900); ok(await G(FLAT), "the set-up is on the flat board"); ok(await setup(p), "set-up done");
  ok(await wait(UP), "3D shows in the main phase", await G(() => { const g = window.__colonistGame; return { dead: g._b3d.dead, pa: g.pendingAction, cov: g._b3d.covered() }; }));
  await sleep(1500); await p.shot("main");
  const same = () => G(() => { const g = window.__colonistGame, s = g._b3d.board.state, G0 = g.geometry; return G0.nodes.every((n, i) => (n.structure || null) === (s.nodes[i].structure || null) && (n.owner ?? null) === (s.nodes[i].owner ?? null)) && G0.edges.every((e, i) => (e.owner ?? null) === (s.edges[i].owner ?? null)) && G0.hexes.every((h, i) => h.resource === s.hexes[i].resource && (h.number ?? null) === (s.hexes[i].number ?? null)) && s.robber === g.robberHexId; });
  ok(await same(), "3D shows the position of the game");
  // real builds through the game's API
  const turn = () => wait(() => { const g = window.__colonistGame; if (g.currentPlayer?.isHuman && !g.hasRolled && g.phase !== "main") g.rollDice?.(); return g.currentPlayer?.isHuman && g.api.spots(g.currentPlayer.id) && g._b3d.shown; }, null, 60000);
  ok(await turn(), "your turn in 3D");
  const calls = await G(() => { const g = window.__colonistGame, r = Math.random; let n = 0; Math.random = function () { n += 1; return r(); }; const m = JSON.stringify(g.geometry.nodes.map((q) => q.owner)); g._b3d.sig = ""; g._b3d.show(); g._b3d.board.frame(5, 0.03); Math.random = r; return { n, same: m === JSON.stringify(g.geometry.nodes.map((q) => q.owner)) }; });
  ok(calls.n === 0 && calls.same, "a rebuild takes no number from the game's random stream and writes nothing", calls);
  const built = await G(() => { const g = window.__colonistGame, me = g.players.find((q) => q.isHuman), own = g.geometry.nodes.find((n) => n.owner === me.id && n.structure === "settlement"), e = g.geometry.edges.find((q) => q.owner == null && q.nodes.includes(own.id)); own.structure = "city"; if (e) e.owner = me.id; const land = g.geometry.hexes.find((h) => h.id !== g.robberHexId && h.resource !== "desert"); g.robberHexId = land.id; g.render(); return { node: own.id, edge: e?.id }; });
  ok(await wait(() => { const v = window.__colonistGame._b3d; return v.shown && v.board.state.robber === window.__colonistGame.robberHexId; }), "a change arrives"); ok(await same(), "after a road, a city and the robber: the same position", built);
  await sleep(1800); ok(await G((n) => window.__colonistGame._b3d.board.life.places.some((q) => q.id === n && q.structure === "city"), built.node), "the settlement became a city"); await p.shot("city");
  ok(await G(() => { const g = window.__colonistGame, h = g.geometry.hexes[9], q = g.worldToScreen(h.center.x, h.center.y); return Object.hasOwn(g, "worldToScreen") && q.x > 0 && q.x < g.boardWidth && q.y > 0 && q.y < g.boardHeight; }), "the page's effects start on the 3D tile");
  // choosing a piece: flat, and back
  await G(() => { const g = window.__colonistGame; g.pendingAction = "robber"; g.drawCanvasScene(); });
  ok(await wait(FLAT, null, 3000), "the robber: the flat board"); ok(await G(() => !Object.hasOwn(window.__colonistGame, "worldToScreen")), "the page's effects are back on the flat board");
  ok(await G(() => document.getElementById("b3dNote")?.innerText || "").then((t) => /platte bord/.test(t)), "a note, in Dutch"); ok(await G(() => { const r = window.__colonistGame.canvas.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id; }) === "board", "a tap reaches the flat board"); await p.shot("note");
  await G(() => { const g = window.__colonistGame; g.pendingAction = null; document.getElementById("b3dNote")?.remove(); g.drawCanvasScene(); }); ok(await wait(UP, null, 6000), "and 3D is back");
  await G(() => { const g = window.__colonistGame; g.pendingAction = "road"; g.drawCanvasScene(); }); await wait(FLAT, null, 3000); ok(await G(() => !document.getElementById("b3dNote")), "the note comes once"); await G(() => { const g = window.__colonistGame; g.pendingAction = null; g.drawCanvasScene(); }); await wait(UP, null, 6000);
  // the button, a drag
  const btn = page.locator("#b3dBtn"); const bb = await btn.boundingBox(); ok(bb && bb.height >= 44 && (await btn.innerText()) === "Plat" && await G(() => { const r = document.getElementById("b3dBtn").getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("#b3dBtn") != null; }), "the Plat button, 44 px, free to tap", bb);
  await btn.tap(); ok(await wait(FLAT, null, 3000), "Plat: flat for this turn"); ok((await btn.innerText()) === "3D", "the button offers 3D"); await btn.tap(); ok(await wait(UP, null, 5000), "3D: back at once");
  const yaw = await G(() => window.__colonistGame._b3d.board.view.yaw), r = await G(() => { const q = document.getElementById("board3d").getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height * 0.4]; }); await page.mouse.move(...r); await page.mouse.down(); await page.mouse.move(r[0] + 60, r[1], { steps: 4 }); await page.mouse.up(); ok(Math.abs(await G(() => window.__colonistGame._b3d.board.view.yaw) - yaw) > 0.1, "a drag turns the board");
  await G(() => window.__colonistGame.resetViewTransform()); 
  // covered
  await G(() => window.__colonistGame.home.show()); ok(await wait(() => !window.__colonistGame._b3d.board.running, null, 3000), "Home over the board: no drawing"); const d0 = await G(() => window.__colonistGame._b3d.board.draws); await sleep(700); ok(await G(() => window.__colonistGame._b3d.board.draws) === d0, "nothing drawn meanwhile");
  await G(() => { const g = window.__colonistGame; (g.home.hide || g.home.close).call(g.home); }); ok(await wait(() => window.__colonistGame._b3d.board?.running, null, 6000), "back in the game: it lives again");
  await G(() => { document.querySelector("[data-b3d]"); }); const mem = await G(async () => { const g = window.__colonistGame, m = await import("./src/board3d-view.js"), i = g._b3d.board._.scene; m.setBoard3d(false); return { cv: !!document.getElementById("board3d"), kids: i.children.length, vis: g.canvas.style.visibility, btn: !!document.getElementById("b3dBtn"), own: Object.hasOwn(g, "worldToScreen") }; });
  ok(!mem.cv && !mem.kids && mem.vis !== "hidden" && !mem.btn && !mem.own, "Flat: canvas, scene and button are gone", mem);
  ok(!local(p).length, "nothing from another host", local(p)); ok(!p.errs.length, "no page errors", p.errs); await p.ctx.close();
  // reduced motion
  const q = await open(b, { on: true, reduced: true, lang: "en", pal: "night" }); await start(q); await setup(q); ok(await q.wait(UP), "reduced motion: 3D shows"); await q.G(() => { const g = window.__colonistGame; g._b3d.sync = () => {}; }); await sleep(900); const n0 = await q.G(() => window.__colonistGame._b3d.board.draws); await sleep(1200); const n1 = await q.G(() => window.__colonistGame._b3d.board.draws); ok(n1 - n0 <= 2, "reduced motion: a still board is not drawn again", n1 - n0); ok(await q.G(() => document.getElementById("b3dBtn").textContent) === "Flat", "English button"); await q.shot("night"); ok(!q.errs.length, "no page errors (night)", q.errs); await q.ctx.close();
}

async function boards(b) {
  for (const [name, s, opt] of [["six", { numBots: 5 }, {}], ["roar", { board: "double", numBots: 3 }, {}], ["rush", { mode: "rush" }, {}], ["sea", { board: "seafarers" }, { pal: "night", lang: "en" }], ["fog", { board: "fog" }, {}]]) {
    if (process.env.BOARD && process.env.BOARD !== name) continue; const p = await open(b, { on: true, dpr: 2, ...opt }); await start(p, s); await sleep(500); const st = await setup(p); ok(st, `${name}: set-up done`);
    await p.G(() => { const g = window.__colonistGame; g.startAutoplay?.(); }); ok(await p.wait(UP, null, 40000), `${name}: 3D shows`, await p.G(() => { const g = window.__colonistGame; return { dead: g._b3d.dead, flat: g.pendingAction, cov: g._b3d.covered(), set: g.setupPhase }; })); await sleep(+process.env.PLAY || 9000);
    const r = await p.G(() => { const g = window.__colonistGame, v = g._b3d, s = v.board?.state; if (!s) return null; v.sig = ""; if (v.shown) { v.last = 0; v.show(); } const i = v.board.info(); return { ...i, places: s.nodes.filter((n) => n.structure).length, want: g.geometry.nodes.filter((n) => n.structure).length, ships: s.edges.filter((e) => e.ship && e.owner != null).length, players: g.players.length, hexes: s.hexes.length, leak: s.hexes.filter((h, k) => g.geometry.hexes[k].resource === "fog" && (h.resource !== "fog" || h.number != null)).length, fog: s.hexes.filter((h) => h.resource === "fog").length, dead: v.dead, ports: s.ports.length, gports: g.ports.length }; });
    ok(r && !r.dead && r.places === r.want && r.ports === r.gports && r.calls < 60, `${name}: the position`, r); if (name === "fog") ok(r.fog > 10 && r.leak === 0, "fog: hidden tiles stay hidden", r); console.log(name, JSON.stringify(r)); await p.shot(name); ok(!p.errs.length && !local(p).length, `${name}: no page errors, no other host`, p.errs); await p.ctx.close();
  }
}

async function fall(b) {
  const p = await open(b, { on: true, noGl: true }); await start(p); await sleep(900); ok(await p.G(() => /3D werkt niet/.test(document.getElementById("b3dNote")?.innerText || "")) || await p.G(() => !!window.__colonistGame._b3d.dead), "no WebGL: a clear line"); await setup(p); await sleep(800); ok(await p.G(FLAT) && !p.urls.some((u) => /three-board3d/.test(u)), "no WebGL: the flat board plays on, nothing downloaded"); ok(!p.errs.filter((e) => !/^console/.test(e)).length, "no WebGL: no page errors", p.errs); await p.ctx.close();
  const q = await open(b, { on: true }); await start(q); await setup(q); ok(await q.wait(UP), "3D shows"); await q.G(() => window.__colonistGame._b3d.canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()); ok(await q.wait(FLAT, null, 4000), "a lost context: the flat board"); ok(await q.G(() => /platte bord is terug/.test(document.getElementById("b3dNote")?.innerText || "")), "and a clear line"); ok(!q.errs.filter((e) => !/^console/.test(e)).length, "no page errors", q.errs); await q.ctx.close();
}
(async () => { const b = await chromium.launch({ args: ARGS }); try { if (!ONLY || ONLY === "main") await main(b); if (!ONLY || ONLY === "boards") await boards(b); if (!ONLY || ONLY === "fall") await fall(b); } catch (e) { fails += 1; console.log("CRASH", e.stack.slice(0, 900)); } await b.close(); console.log(fails ? `${fails} of ${checks} FAILED` : `board3d-w81 ok (${checks} checks)`); process.exit(fails ? 1 : 0); })();
