// v2.0.29 phones: with Build opened by hand every legal spot is lit, roads too (calm auto-glow used to hide them).  node tests/road2029.js PORT
const { chromium } = require("playwright");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = +process.argv[2] || 8781;
(async () => {
  const b0 = await chromium.launch();
  const ctx = await b0.newContext({ viewport: { width: 412, height: 923 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); page.on("pageerror", (e) => console.log("ERR", e.message));
  await page.addInitScript(([cm, um]) => { if (cm) localStorage.setItem("colonist.confirmMode", cm); if (um) localStorage.setItem("colonist.undoMode", um); }, [process.env.CM || "", process.env.UM || ""]);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    for (const [k, v] of Object.entries({ colonist_sound: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": "light", "colonist.paletteAuto": "off", "colonist.chipHint": "1" })) localStorage.setItem(k, v); if (window.__P3) {} 
    let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  if (process.env.PORT3) await page.addInitScript(() => { window.__P3 = 1; });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(400);
  await page.evaluate(() => window.__colonistGame.startNewGame({ mode: "classic", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" })); await sleep(800);
  await page.evaluate(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { const e = g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id; g._commitSetup(p, { type: "road", id: e }); } }
    await new Promise((r) => setTimeout(r, 100)); } });
  await sleep(800); await page.evaluate(() => { const g = window.__colonistGame; g.onboarding?.closeTips?.(); g._hideTip?.(); });
  // wait until it's the human's turn, pre_roll
  await page.waitForFunction(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && g.phase === "pre_roll"; }, null, { timeout: 60000 });
  await page.evaluate(() => { const g = window.__colonistGame; const me = g.currentPlayer; let k = 0;
    while (!g.api.spots(me.id).settlement.size && k++ < 6) { const e = [...g.api.spots(me.id, { free: true }).road][0]; g.placeRoad(me, e, { free: true }); } g.render(); });
  await page.evaluate(() => window.__colonistGame.handleHumanRoll()); await sleep(2500);
  await page.waitForFunction(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && !g._robberInProgress?.() && !g.pendingDiscard; }, null, { timeout: 30000 });
  await page.evaluate(() => { const g = window.__colonistGame; Object.assign(g.currentPlayer.resources, { wood: 1, brick: 1, sheep: 3, wheat: 1, ore: 0 }); g.render(); });
  let fails = 0; const ok = (c, m, d) => { console.log((c ? "ok   " : "FAIL ") + m, c ? "" : JSON.stringify(d)); if (!c) fails++; };
  const lit = () => page.evaluate(() => { const s = window.__colonistGame._legalPlacementSpots(); return s && { n: s.nodes.length, e: s.edges.length, calm: !!s.calm }; });
  const a = await lit(); ok(a && a.calm && a.e === 0 && a.n > 0, "auto-glow without Build: calm, only corners lit", a);
  await page.evaluate(() => window.__colonistGame.openBuildTray(true)); await sleep(400);
  const b = await lit(); ok(b && !b.calm && b.e > 0 && b.n > 0, "Build opened: roads AND corners lit", b);
  // tap the middle of a legal road edge: it picks or builds a road
  const pt = await page.evaluate(() => { const g = window.__colonistGame, me = g.currentPlayer, rect = g.canvas.getBoundingClientRect(); const e = g.geometry.edges[[...g.api.spots(me.id).road][0]]; const [n1, n2] = e.nodes.map((i) => g.geometry.nodes[i]); const s = g.worldToScreen((n1.x + n2.x) / 2, (n1.y + n2.y) / 2); return { x: rect.left + s.x * rect.width / g.boardWidth, y: rect.top + s.y * rect.height / g.boardHeight, roads: me.roads.size }; });
  await page.touchscreen.tap(pt.x, pt.y); await sleep(500);
  const c = await page.evaluate(() => { const g = window.__colonistGame; return { cb: g.confirmBuild?.type, roads: g.currentPlayer.roads.size }; });
  if (c.cb === "road") { await page.touchscreen.tap(pt.x, pt.y); await sleep(700); }
  const d = await page.evaluate(() => window.__colonistGame.currentPlayer.roads.size);
  ok(d === pt.roads + 1, "tap on a lit road edge in Build builds the road", { before: pt.roads, after: d, first: c });
  console.log(fails ? `${fails} FAILED` : "ALL OK"); await b0.close(); process.exit(fails ? 1 : 0);
})();
