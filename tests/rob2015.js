// v2.0.15 robber taps + off-turn trade button (phone 412x923 touch).  node tests/rob2015.js [ROOT] [PORT]   (serves ROOT itself; default repo, 8951)
//  1. every legal robber hex is tappable (centre, number token, near each corner) in Classic, Rush, Seafarers (land + pirate), after an own 7 and a knight
//  2. the Trade button during another player's turn (Classic and Rush)
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..")), PORT = +process.argv[3] || 8951;
const mime = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".mjs": "application/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const server = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; fs.readFile(path.join(ROOT, u), (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": mime[path.extname(u)] || "application/octet-stream", "Cache-Control": "no-store" }); r.end(d); }); });
const MODES = [
  { id: "classic", s: { mode: "classic", board: "classic", numBots: 3 } },
  { id: "rush", s: { mode: "rush", board: "classic", numBots: 3, rushInterval: 15 } },
  { id: "seafarers", s: { mode: "classic", board: "seafarers", map: "beginner", numBots: 3 } },
  { id: "randsea", s: { mode: "classic", board: "seafarers", map: "random", numBots: 3 } },
];
async function open(browser, s) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 923 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    for (const [k, v] of Object.entries({ colonist_sound: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": "light", "colonist.paletteAuto": "off", "colonist.chipHint": "1" })) localStorage.setItem(k, v);
    let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(400);
  await page.evaluate((s) => window.__colonistGame.startNewGame({ ...s, botStyleMode: "all", allPreset: "intermediate" }), s); await sleep(800);
  await page.evaluate(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { const e = g.sea ? [...g.api.spots(p.id).road][0] : g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id; g._commitSetup(p, { type: "road", id: e }); } }
    await new Promise((r) => setTimeout(r, 100)); } });
  await sleep(800); await page.evaluate(() => { const g = window.__colonistGame; g.onboarding?.closeTips?.(); g._hideTip?.(); });
  return { ctx, page, errs };
}
// freeze the bots, hand the human the move and open the robber stage like a Knight / own 7 would
const ARM = (via) => { const g = window.__colonistGame; g.stopAutoplay?.(); const me = g._me ? g._me() : g.players.find((p) => p.isHuman);
  g.confirmBuild = null; g.robberVictimOptions = []; g.pendingAction = null;
  window.__applied = []; g._applyRobber = (pl, id) => { window.__applied.push(id); }; // record, never advance the game (a timer would otherwise end the stage mid-sweep)
  if (g.rush) { if (g.rush.seven) g._rushEndSeven(); g.rush.offers = []; if (via === "seven") { g.rush.robberIdx = Math.max(0, g.rush.robberOrder.indexOf(me.id)); g._rushBeginSeven(); } else { g.phase = "pre_roll"; g.rush.paused = true; g.moveRobber(me); } } // Rush: freeze the roll clock, a background 7 would end the stage mid-sweep
  else { g.currentPlayerIndex = me.id; g.phase = via === "seven" ? "seven" : "pre_roll"; g.moveRobber(me); }
  g.render(); return { pa: g.pendingAction, phase: g.phase, legal: [...g.api.robberHexes(me.id)].filter((h) => h !== g.sea?.pirateHexId), sea: !!g.sea }; }; // the pirate's own hex is listed but answers "already there"
const PTS = (id) => { const g = window.__colonistGame, h = g.geometry.hexes[id], rect = g.canvas.getBoundingClientRect(), f = (x, y) => { const s = g.worldToScreen(x, y); return { x: rect.left + s.x * rect.width / g.boardWidth, y: rect.top + s.y * rect.height / g.boardHeight }; };
  const out = [{ k: "center", ...f(h.center.x, h.center.y) }];
  h.corners.forEach((c, i) => out.push({ k: "corner" + i, ...f(h.center.x + (c.x - h.center.x) * 0.6, h.center.y + (c.y - h.center.y) * 0.6) }));
  return out.map((p) => ({ ...p, onCanvas: document.elementFromPoint(p.x, p.y) === g.canvas })); };
const SEL = () => { const g = window.__colonistGame; return { ap: window.__applied.length, cb: g.confirmBuild && g.confirmBuild.type === "robber" ? g.confirmBuild.id : null, rob: g.robberHexId, pa: g.pendingAction, vo: (g.robberVictimOptions || []).length, seven: !!g.rush?.seven }; };
(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const b = await chromium.launch();
  for (const M of MODES) for (const via of ["knight", "seven"]) {
    const { ctx, page, errs } = await open(b, M.s);
    const a = await page.evaluate(ARM, via); await sleep(300);
    ok(a.pa === "robber", `${M.id}/${via}: robber stage open`, a);
    const bad = []; let n = 0;
    for (const id of a.legal.slice(0, 60)) {
      if (await page.evaluate((id) => id === window.__colonistGame.robberHexId || id === window.__colonistGame.sea?.pirateHexId, id)) continue; // "already there" is the right answer on the robber's / pirate's own tile
      for (let k = 0; k < 7; k++) {
        const orig = await page.evaluate(() => { const g = window.__colonistGame; window.__applied.length = 0; g.confirmBuild = null; g._cancelRobberTimer?.(); g.robberVictimOptions = []; g.pendingAction = "robber"; g.render(); return g.robberHexId; });
        await sleep(120); // the dock / board may re-lay out after a render: aim at where the hex really is now
        const p = (await page.evaluate(PTS, id))[k];
        if (!p.onCanvas) { const el = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight ? (e.id || e.className || e.tagName).toString().slice(0, 40) : null; }, [p.x, p.y]); if (el && k === 0) bad.push({ id, k: "covered by", el }); continue; } // a legal hex whose centre is on screen must reach the board (the hand strip used to swallow the bottom row in Seafarers)
        await page.touchscreen.tap(p.x, p.y); await sleep(70);
        const s = await page.evaluate(SEL); n++;
        // a tap near a corner may belong to the neighbouring legal hex: only complain when nothing at all was chosen
        if (!(s.cb != null || s.ap || s.rob !== orig || s.vo)) bad.push({ id, k: p.k, x: Math.round(p.x), y: Math.round(p.y), s });
      }
    }
    ok(bad.length === 0, `${M.id}/${via}: ${n} taps on ${a.legal.length} legal hexes all choose a tile`, bad.slice(0, 6));
    ok(errs.length === 0, `${M.id}/${via}: no page errors`, errs.slice(0, 2));
    await ctx.close();
  }
  // trade button on somebody else's turn: Classic must look closed (and say why on a tap); Rush trades any time
  for (const M of MODES.slice(0, 2)) {
    const { ctx, page } = await open(b, M.s);
    await page.evaluate(() => { const g = window.__colonistGame; g.stopAutoplay?.(); const me = g._me(); if (g.rush) { g.rush.paused = false; g.phase = "main"; } else { g.currentPlayerIndex = g.players.find((p) => p !== me).id; g.phase = "main"; } g.pendingAction = null; g.confirmBuild = null; g.render(); }); await sleep(300);
    const r = await page.evaluate(() => { const g = window.__colonistGame, btn = document.querySelector("#tradeBankBtn"), cs = getComputedStyle(btn), rc = btn.getBoundingClientRect();
      return { rush: !!g.rush, turn: g.currentPlayer?.name, vis: rc.width > 0, aria: btn.getAttribute("aria-disabled"), opacity: +cs.opacity, why: g._tradeBlockedReason(), title: btn.title }; });
    console.log(M.id, "Trade button:", JSON.stringify(r));
    if (!r.rush) {
      // phone dock on a bot's turn in Classic: the Trade button is not offered at all ("<bot> is playing"); if it is ever shown it must be marked closed and give the reason
      ok(!r.vis || (r.aria === "true" && /turn/i.test(r.why || "")), "classic: no live Trade button on a bot's turn (hidden, or marked closed with a reason)", r);
      ok(await page.evaluate(() => { const g = window.__colonistGame; g.openTradeModal(); return g.tradeModal.style.display === "none"; }), "classic: opening trade on a bot's turn opens no sheet");
    } else {
      ok(r.aria === "false" && r.why == null, "rush: Trade is open off-turn (design: no turns)", r);
    }
    await ctx.close();
  }
  await b.close(); server.close(); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
