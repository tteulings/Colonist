// v2.0.37 phones: a tap on a settlement corner builds (or says why it can't), and opening Build never hides a legal spot under the build card.
// node tests/buildspot2037.js PORT  (SHOTS=dir saves screenshots)
const { chromium } = require("playwright");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = +process.argv[2] || 8781;
const SHOTS = process.env.SHOTS || "";
let fails = 0;
const ok = (c, m, d) => { console.log((c ? "ok   " : "FAIL ") + m, c ? "" : JSON.stringify(d)); if (!c) fails++; };

async function run(b0, W, H, board) {
  const tag = `${board}-${W}`;
  const ctx = await b0.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); page.on("pageerror", (e) => { console.log("ERR", e.message); fails++; });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    for (const [k, v] of Object.entries({ colonist_sound: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": "light", "colonist.paletteAuto": "off", "colonist.chipHint": "1" })) localStorage.setItem(k, v);
    let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(400);
  await page.evaluate((board) => window.__colonistGame.startNewGame({ mode: "classic", board, numBots: 3, botStyleMode: "all", allPreset: "intermediate", winPoints: 14 }), board); await sleep(1200);
  await page.evaluate(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { const e = g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id; g._commitSetup(p, { type: "road", id: e }); } }
    await new Promise((r) => setTimeout(r, 100)); } });
  await sleep(800); await page.evaluate(() => { const g = window.__colonistGame; g.onboarding?.closeTips?.(); g._hideTip?.(); });
  await page.waitForFunction(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && g.phase === "pre_roll"; }, null, { timeout: 60000 });
  await page.evaluate(() => { const g = window.__colonistGame; const me = g.currentPlayer; let k = 0;
    while (g.api.spots(me.id, { free: true }).road.size && k++ < 8) { const e = [...g.api.spots(me.id, { free: true }).road][k % 2 ? 0 : g.api.spots(me.id, { free: true }).road.size - 1]; g.placeRoad(me, e, { free: true }); } g.render(); });
  // screen point (page css px) of a corner
  const P = (id) => page.evaluate((id) => { const g = window.__colonistGame, r = g.canvas.getBoundingClientRect(), n = g.geometry.nodes[id], s = g.worldToScreen(n.x, n.y); return { x: r.left + s.x * r.width / g.boardWidth, y: r.top + s.y * r.height / g.boardHeight }; }, id);
  const flash = () => page.evaluate(() => { const g = window.__colonistGame; return g._flash && g._flash.until > Date.now() ? g._flash.text : ""; });
  const clearFlash = () => page.evaluate(() => { window.__colonistGame._flash = null; });
  // the corner tapped on is free of the hand / HUD (else the tap is not the board's)
  const onBoard = (p) => page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.tagName === "CANVAS", p);

  // 1. before the roll: a tap on a corner says to roll first
  const own = await page.evaluate(() => { const g = window.__colonistGame; return [...g.currentPlayer.settlements][0]; });
  const near = await page.evaluate((own) => window.__colonistGame.geometry.nodes[own].neighbors.find((id) => window.__colonistGame.geometry.nodes[id].structure == null), own);
  let p = await P(near); await clearFlash(); await page.touchscreen.tap(p.x, p.y); await sleep(300);
  ok(/Roll the dice first/.test(await flash()), `${tag}: tap before the roll says roll first`, await flash());

  await page.evaluate(() => window.__colonistGame.handleHumanRoll()); await sleep(2500);
  // a 7: hand back / move the robber by script (the test is about building)
  for (let i = 0; i < 40; i++) {
    const st = await page.evaluate(() => { const g = window.__colonistGame, me = g.currentPlayer;
      if (g.pendingDiscard && g.pendingDiscard.player?.isHuman) { g._discardSuggest?.(); g._confirmDiscard?.(); }
      else if (g.pendingAction === "robber" && me?.isHuman && !g.pendingDiscard) { const h = [...g.api.robberHexes(me.id)][0]; g._applyRobber(me, h, g._defaultRobberVictim(h, me)); }
      else if (g.robberVictimOptions?.length && me?.isHuman) g._applySteal(me, g.robberVictimOptions[0]);
      return me?.isHuman && !g._robberInProgress?.() && !g.pendingDiscard && !g.pendingIncomingTrade; });
    if (st) break; await sleep(500);
  }
  await page.waitForFunction(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && !g._robberInProgress?.() && !g.pendingDiscard && !g.pendingIncomingTrade; }, null, { timeout: 30000 })
    .catch(async (e) => { console.log("state", await page.evaluate(() => { const g = window.__colonistGame; return { ph: g.phase, cur: g.currentPlayer?.name, rob: g._robberInProgress?.(), pd: !!g.pendingDiscard, tr: !!g.pendingIncomingTrade, gold: g._seaHumanBlocked?.(), pa: g.pendingAction }; })); throw e; });
  const legal = await page.evaluate(() => { const g = window.__colonistGame, me = g.currentPlayer; me.resources = { wood: 1, brick: 1, sheep: 1, wheat: 1, ore: 0 }; const s = [...g.api.spots(me.id).settlement]; me.resources = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }; g._syncAutoGlow(); g.render(); return s; });
  ok(legal.length > 0, `${tag}: there are settlement spots`, legal);
  // lowest legal corner on screen
  const pts = []; for (const id of legal) pts.push({ id, ...(await P(id)) });
  pts.sort((a, b) => b.y - a.y);
  const low = pts.find((q) => true);

  // 2. no cards: a tap on a legal corner says what's missing (it used to do nothing)
  await clearFlash(); p = await P(low.id); ok(await onBoard(p), `${tag}: lowest spot is on the board`, p);
  await page.touchscreen.tap(p.x, p.y); await sleep(300);
  ok(/Not enough cards for a settlement/.test(await flash()), `${tag}: no cards: tap says not enough cards`, { f: await flash(), pa: await page.evaluate(() => window.__colonistGame.pendingAction) });
  // 3. a corner next to your own settlement: too close
  await page.evaluate(() => { const g = window.__colonistGame; Object.assign(g.currentPlayer.resources, { wood: 1, brick: 1, sheep: 1, wheat: 1 }); g.render(); }); await sleep(300);
  await clearFlash(); p = await P(near); await page.touchscreen.tap(p.x, p.y); await sleep(300);
  ok(/Too close/.test(await flash()), `${tag}: too-close corner says why`, await flash());
  await page.evaluate(() => { const g = window.__colonistGame; if (g._autoPick) { g.confirmBuild = null; g.pendingAction = null; g._autoPick = false; g._syncAutoGlow(); g.render(); } });
  // 4. with cards: one tap on the lowest legal corner builds it (or shows it, a 2nd tap builds)
  const n0 = await page.evaluate(() => window.__colonistGame.currentPlayer.settlements.size);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-1before-tap.png` });
  p = await P(low.id); await page.touchscreen.tap(p.x, p.y); await sleep(700);
  if (await page.evaluate(() => window.__colonistGame.confirmBuild?.type === "settlement")) { p = await P(low.id); await page.touchscreen.tap(p.x, p.y); await sleep(700); }
  const n1 = await page.evaluate(() => window.__colonistGame.currentPlayer.settlements.size);
  ok(n1 === n0 + 1, `${tag}: tap on a legal corner builds without opening Build`, { n0, n1 });

  // 5. Build opened: no legal spot under the build card (fitted view, then a zoomed-in view)
  const check = async (what) => {
    const r = await page.evaluate(() => { const g = window.__colonistGame, me = g.currentPlayer, c = g.canvas.getBoundingClientRect(), bc = document.getElementById("buildCard");
      const top = bc && !bc.hidden ? bc.getBoundingClientRect().top : null;
      const S = g._legalPlacementSpots(); const ids = S ? [...S.nodes, ...(S.cities || [])] : [];
      const ys = ids.map((id) => { const n = g.geometry.nodes[id], s = g.worldToScreen(n.x, n.y); return { id, y: c.top + s.y * c.height / g.boardHeight, x: c.left + s.x * c.width / g.boardWidth }; });
      return { top, ys, scale: g.view.scale, fit: g._fitScale, zoomed: g._userZoomed, tap: g._tapAt }; });
    return r;
  };
  const give = () => page.evaluate(() => { const g = window.__colonistGame; Object.assign(g.currentPlayer.resources, { wood: 2, brick: 2, sheep: 2, wheat: 4, ore: 3 }); g.render(); });
  await give(); await sleep(300);
  const s0 = await page.evaluate(() => window.__colonistGame.view.scale);
  await page.evaluate(() => window.__colonistGame.openBuildTray(true)); await sleep(700);
  let r = await check();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-2build-open.png` });
  ok(r.top != null && r.ys.length > 0, `${tag}: build card open with spots lit`, r);
  ok(r.ys.every((q) => q.y < r.top - 6), `${tag}: no lit corner under the build card (fit)`, { top: r.top, ys: r.ys.map((q) => Math.round(q.y)) });
  ok(r.scale >= s0 * 0.79, `${tag}: board not shrunk below 80%`, { s0, s: r.scale });
  await page.evaluate(() => window.__colonistGame.closeTray()); await sleep(600);
  const s1 = await page.evaluate(() => window.__colonistGame.view.scale);
  ok(Math.abs(s1 - s0) / s0 < 0.02, `${tag}: closing Build restores the fit`, { s0, s1 });
  // zoomed in on the top of the board, tap the lowest lit corner's neighbourhood first, then open Build
  const lowNow = (await check()).ys.sort((a, b) => b.y - a.y)[0];
  await page.evaluate((id) => { const g = window.__colonistGame, n = g.geometry.nodes[id]; g._tapAt = { x: n.x, y: n.y, t: performance.now() }; g.zoomBy(2.2); }, lowNow.id); await sleep(600);
  await page.evaluate(() => window.__colonistGame.openBuildTray(true)); await sleep(800);
  r = await check();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-3build-zoomed.png` });
  const q = r.ys.find((y) => y.id === lowNow.id);
  ok(q && q.y < r.top - 6 && q.y > 0, `${tag}: zoomed in: the tapped spot is above the build card`, { top: r.top, q });
  await ctx.close();
}

(async () => {
  const b0 = await chromium.launch();
  for (const [W, H] of [[360, 780], [412, 923]]) for (const board of ["classic", "seafarers"]) await run(b0, W, H, board);
  console.log(fails ? `${fails} FAILED` : "ALL OK"); await b0.close(); process.exit(fails ? 1 : 0);
})();
