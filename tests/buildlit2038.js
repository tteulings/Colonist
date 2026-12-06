// v2.0.38 phones: the spots you can build on light up by themselves (also while a bot's offer is docked), and a doubtful tap between a corner and
// a road means the corner (city > settlement > road).   node tests/buildlit2038.js PORT   (SHOTS=dir saves the calm glow)
const { chromium } = require("playwright");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = +process.argv[2] || 8781;
const SHOTS = process.env.SHOTS || "";
let fails = 0;
const ok = (c, m, d) => { console.log((c ? "ok   " : "FAIL ") + m, c ? "" : JSON.stringify(d)); if (!c) fails++; };

async function run(b0, board, mode, theme) {
  const tag = `${board}-${mode}-${theme}`;
  const ctx = await b0.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); page.on("pageerror", (e) => { console.log("ERR", e.message); fails++; });
  await page.addInitScript((theme) => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    for (const [k, v] of Object.entries({ colonist_sound: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": "light", "colonist.paletteAuto": "off", "colonist.chipHint": "1", "colonist.theme": theme })) localStorage.setItem(k, v);
    let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, theme);
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(400);
  await page.evaluate(([board, mode]) => window.__colonistGame.startNewGame({ mode, board, numBots: 3, botStyleMode: "all", allPreset: "intermediate", winPoints: 14, rushInterval: 60 }), [board, mode]); await sleep(1200);
  await page.evaluate(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { const e = g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id; g._commitSetup(p, { type: "road", id: e }); } }
    await new Promise((r) => setTimeout(r, 100)); } });
  await sleep(800);
  await page.waitForFunction(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && (g.phase === "pre_roll" || g.rush); }, null, { timeout: 60000 }).catch(() => {});
  if (mode !== "rush") { await page.evaluate(() => window.__colonistGame.handleHumanRoll()); await sleep(2500); }
  for (let i = 0; i < 40; i++) { const st = await page.evaluate(() => { const g = window.__colonistGame, me = g.players[0];
      if (g.pendingDiscard && g.pendingDiscard.player?.isHuman) { g._discardSuggest?.(); g._confirmDiscard?.(); }
      else if (g.pendingAction === "robber" && g.currentPlayer === me) { const h = [...g.api.robberHexes(me.id)][0]; g._applyRobber(me, h, g._defaultRobberVictim(h, me)); }
      else if (g.robberVictimOptions?.length) g._applySteal(me, g.robberVictimOptions[0]);
      return g.currentPlayer === me && g.phase === "main" && !g._robberInProgress?.() && !g.pendingDiscard; }); if (st) break; await sleep(500); }
  await page.evaluate(() => { const g = window.__colonistGame, me = g.players[0]; g.pendingIncomingTrade = null; let k = 0;
    while (!g.api.spots(me.id, { free: true }).settlement?.size && k++ < 6) { const e = [...g.api.spots(me.id, { free: true }).road][0]; if (e == null) break; g.placeRoad(me, e, { free: true }); } g.render(); });
  const R = (o) => page.evaluate((o) => { const g = window.__colonistGame; Object.assign(g.players[0].resources, { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }, o); g.render(); }, o);
  const lit = () => page.evaluate(() => { const g = window.__colonistGame, me = g.players[0], S = g.api.spots(me.id), L = g._legalPlacementSpots() || { nodes: [], cities: [], edges: [] };
    return { exp: { n: S.settlement.size, c: S.city.size, e: S.road.size }, got: { n: L.nodes.length, c: (L.cities || []).length, e: L.edges.length }, calm: !!L.calm, tray: g.trayMode, pa: g.pendingAction }; });

  // 1. the calm glow outside Build: every affordable corner / city lights up; roads when nothing else can be built
  await R({ wood: 1, brick: 1, sheep: 1, wheat: 3, ore: 3 }); await sleep(300);
  let L = await lit();
  ok(L.tray !== "build" && L.calm && L.exp.n > 0 && L.got.n === L.exp.n && L.got.c === L.exp.c, `${tag}: settlement + city affordable: all corners and cities lit`, L);
  if (SHOTS) { await sleep(1200); await page.screenshot({ path: `${SHOTS}/${tag}-calm.png` }); }
  await R({ wood: 1, brick: 1 }); await sleep(200); L = await lit();
  ok(L.got.e === L.exp.e && L.exp.e > 0, `${tag}: road only: roads lit`, L);
  // a bot's trade offer docked: the glow stays on
  await R({ wood: 1, brick: 1, sheep: 1, wheat: 3, ore: 3 });
  await page.evaluate(() => { const g = window.__colonistGame; g.pendingIncomingTrade = { fromPlayer: g.players[1], to: g.players[0], give: { wood: 1 }, want: { ore: 1 }, resolve: () => {}, id: 9038 }; g.render(); }); await sleep(200);
  L = await lit();
  ok(L.got.n === L.exp.n && L.got.c === L.exp.c && L.exp.n > 0, `${tag}: bot offer docked: spots still lit`, L);
  await page.evaluate(() => { const g = window.__colonistGame; g.pendingIncomingTrade = null; g.render(); });
  // cards arriving later (trade / production) light the spots on the next render
  await R({}); await sleep(200); L = await lit(); ok(L.got.n === 0 && L.got.e === 0, `${tag}: no cards: nothing lit`, L);
  await R({ wood: 1, brick: 1, sheep: 1, wheat: 1 }); await sleep(200); L = await lit(); ok(L.got.n === L.exp.n && L.exp.n > 0, `${tag}: cards arrive: corners lit`, L);

  // 2. a doubtful tap: corner beats road; a tap clearly on the road's middle stays a road (road2029)
  await R({ wood: 1, brick: 1, sheep: 1, wheat: 3, ore: 3 }); await page.evaluate(() => window.__colonistGame.openBuildTray(true)); await sleep(300);
  const pick = await page.evaluate(() => { const g = window.__colonistGame, me = g.players[0], S = g.api.spots(me.id), G = g.geometry, k = g.view.scale;
    const tryNode = (n, type) => { for (const e of G.nodes[n].edgeIds || G.edges.filter((x) => x.nodes.includes(n)).map((x) => x.id)) if (S.road.has(e)) return { n, e, type }; return null; };
    let c = null; for (const n of S.settlement) if ((c = tryNode(n, "settlement"))) break;
    let cc = null; for (const n of S.city) if ((cc = tryNode(n, "city"))) break;
    const probe = (c, along, perp) => { const A = G.nodes[c.n], B = G.nodes[G.edges[c.e].nodes.find((i) => i !== c.n)]; const L = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / L, uy = (B.y - A.y) / L;
      const x = A.x + ux * along * L - uy * perp / k, y = A.y + uy * along * L + ux * perp / k; const t = g._buildTargetAt(me, x, y, "build"); return { t: t && t.type, Lpx: L * k }; };
    const out = {};
    if (c) { out.mid = probe(c, 0.5, 0); out.doubt = probe(c, 0.38, 8); out.near = probe(c, 0.3, 4); out.edgeOn = probe(c, 0.47, 2); }
    if (cc) { out.cityDoubt = probe(cc, 0.38, 8); out.cityMid = probe(cc, 0.5, 0); }
    return out; });
  ok(pick.mid?.t === "road", `${tag}: tap on a road's middle: road`, pick);
  ok(pick.edgeOn?.t === "road", `${tag}: tap clearly on the road near its middle: road`, pick);
  ok(pick.doubt?.t === "settlement" && pick.near?.t === "settlement", `${tag}: doubtful tap between corner and road: settlement`, pick);
  ok(pick.cityDoubt?.t === "city" && pick.cityMid?.t === "road", `${tag}: doubtful tap at your settlement: city (middle: road)`, pick);
  await ctx.close();
}

(async () => {
  const b0 = await chromium.launch();
  for (const [board, mode, theme] of [["classic", "classic", "A"], ["classic", "classic", "classic"], ["seafarers", "classic", "B"], ["classic", "rush", "C"]]) await run(b0, board, mode, theme);
  console.log(fails ? `${fails} FAILED` : "ALL OK"); await b0.close(); process.exit(fails ? 1 : 0);
})();
