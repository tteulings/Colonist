// v2.0.34 "Loopt vast" (Rush, Seafarers, 4 players, a Samsung S24): the robber / pirate choice froze the game on a phone.
//   node tests/stuck2034.js PORT        (server: node tests/serve.mjs ROOT PORT)
// Cause: when the steal picker opens (or closes) on a phone the board is fitted into the room above it (v2.00). On a 60-70 hex Seafarers map one
// such fit laid the harbour pills out again for every step of its search (pill scale x coast clearance x font floor), and the layout cache (40
// entries, cleared whole) thrashed inside that one fit: 3-8 s on a desktop core per fit, and _seaCamera fitted again right after (another 4 s);
// on a phone the main thread was gone for half a minute or more, the clock ring stood still and no tap did anything.
// Fix: the pills keep the sizing of the last full fit while a picker is up (src/game.js _pillKept) and the layout cache is an LRU of 400.
// Checks, 360x780 touch, Rush + Random Seafarers (a 60-hex map that froze) and the Seafarers map, 4 seats:
//   - a board fit with the picker up costs < 400 ms (twice, so the cache holds), and so does the fit after it closes
//   - forced 7s for the human, real taps: hand 9 (Rush limit, no discard) Robber -> land tile with 2 victims -> picker -> victim; hand 12: discard 6
//     (Suggest + Hand back), then Pirate -> sea tile with 2 ship victims -> picker -> victim; every step's longest task < 1500 ms; each 7 ends
//   - a Knight: the same choice, Cancel takes the card back; Pirate then the choice clock running out keeps the card; nothing stays pending
//   - the 7 clock running out at the choice step and at the picker: the move is made for you and the 7 ends
//   - your "11/14" tile with the crown: the number and the crown sit inside the tile
const { chromium } = require("playwright");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = +process.argv[2] || 8851;
let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); localStorage.setItem("colonist.theme", "A");
    localStorage.setItem("colonist.palette", "light"); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist.chipHint", "1");
    let a = 2034; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(500);
  const G = (f, a) => page.evaluate(f, a);

  const start = async (board, seed) => {
    await G(({ board, seed }) => { const g = window.__colonistGame; g._seaSeedOverride = seed; g.startNewGame({ mode: "rush", board, numBots: 3, botStyleMode: "all", allPreset: "intermediate", rushInterval: 15 }); }, { board, seed });
    await sleep(800);
    await G(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue[g.setupStep]];
      if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) });
        else if (g.setupAction === "road") { const S = g.api.spots(p.id); g._commitSetup(p, { type: "road", id: g.geometry.edges.find((e) => S.road.has(e.id) && e.nodes.includes(g.lastSetupNodeId))?.id ?? [...S.ship][0] }); } }
      await new Promise((r) => setTimeout(r, 100)); } });
    await sleep(1000);
    await G(() => { const g = window.__colonistGame; g.onboarding?.closeTips?.(); g._hideTip?.(); g.rush.offers = []; g._renderRushOffers?.();
      if (!window.__lt) { window.__lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({ type: "longtask", buffered: false }); } });
  };
  const lt = () => G(() => { const m = Math.max(0, ...window.__lt); window.__lt = []; return m; });
  const st = () => G(() => { const g = window.__colonistGame, r = g.rush, me = g._me(); return { seven: r.seven ? r.seven.stage : null, paused: r.paused, pa: g.pendingAction, thief: g.sea?.thief ?? null, cb: g.confirmBuild?.type || null,
    vo: (g.robberVictimOptions || []).length, pd: g.pendingDiscard ? g.pendingDiscard.count : 0, mode: document.querySelector("#dockPicker").dataset.mode || "", dp: g.devPlayed?.type || null,
    hand: Object.values(me.resources).reduce((a, b) => a + b, 0), knights: me.devCards.knight, cancel: !document.querySelector("#tickerCancel").hidden,
    victims: [...document.querySelectorAll("#dockPicker [data-victim], #dockPicker [data-steal]")].length }; });
  const tapSel = async (sel) => { const bx = await page.locator(sel).first().boundingBox(); if (!bx) return false; await page.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height / 2); return true; };
  const hexXY = (id) => G((id) => { const g = window.__colonistGame, h = g.geometry.hexes[id], s = g.worldToScreen(h.center.x, h.center.y), r = g.canvas.getBoundingClientRect(); return { x: r.left + s.x * r.width / g.boardWidth, y: r.top + s.y * r.height / g.boardHeight }; }, id);
  const tapHex = async (id) => { const p = await hexXY(id); await page.touchscreen.tap(p.x, p.y); };
  /** a tile (land: robber, sea: pirate) in clear view whose corners / edges are given to two bots, both holding cards */
  const stageTile = (kind) => G((kind) => {
    const g = window.__colonistGame, me = g._me(), bots = g.players.filter((p) => p !== me), r = g.canvas.getBoundingClientRect();
    const view = (h) => { const s = g.worldToScreen(h.center.x, h.center.y), x = r.left + s.x * r.width / g.boardWidth, y = r.top + s.y * r.height / g.boardHeight; return x > 40 && x < innerWidth - 40 && y > 230 && y < innerHeight - 330; };
    bots.forEach((p) => { if (!Object.values(p.resources).some(Boolean)) p.resources.wood = 2; });
    if (kind === "robber") {
      const hx = g.geometry.hexes.find((h) => h.resource !== "sea" && h.resource !== "desert" && h.id !== g.robberHexId && view(h) && !h.nodes.some((n) => g.geometry.nodes[n].owner === me.id || g.geometry.nodes[n].owner != null && g.geometry.nodes[n].adjacentHexes?.length === 0));
      hx.nodes.forEach((n) => { const nd = g.geometry.nodes[n]; if (nd.owner != null && nd.owner !== me.id) { g.players[nd.owner].settlements?.delete?.(n); g.players[nd.owner].cities?.delete?.(n); } nd.owner = null; nd.structure = null; });
      bots.slice(0, 2).forEach((p, i) => { const n = hx.nodes[i * 3], nd = g.geometry.nodes[n]; nd.owner = p.id; nd.structure = "settlement"; p.settlements?.add?.(n); });
      g.render(); return hx.id;
    }
    const hx = g.geometry.hexes.find((h) => h.resource === "sea" && h.id !== g.sea.pirateHexId && view(h) && h.edges.filter((e) => g.geometry.edges[e].owner == null).length >= 4);
    const free = hx.edges.filter((e) => g.geometry.edges[e].owner == null);
    bots.slice(0, 2).forEach((p, i) => { const e = g.geometry.edges[free[i * 2]]; e.ship = true; e.owner = p.id; p.ships?.add?.(e.id); });
    g.render(); return hx.id;
  }, kind);
  const seven = (hand) => G((hand) => { const g = window.__colonistGame, me = g._me(), r = g.rush; if (r.seven) g._rushEndSeven(); g.rush.offers = []; g._renderRushOffers?.();
    Object.assign(me.resources, hand); r.robberIdx = Math.max(0, r.robberOrder.indexOf(me.id)); g.rollDice = () => { delete g.rollDice; return { d1: 3, d2: 4, total: 7 }; }; g._rushRoll(); }, hand);
  const knight = () => G(() => { const g = window.__colonistGame, me = g._me(); me.devCards.knight = Math.max(1, me.devCards.knight); me.rushDevPlayed = false; g.rush.offers = []; g.render(); g.handleHumanPlayDevCard("knight"); });
  const settle = async (ms = 6000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await st(); if (!s.seven && s.pa !== "robber" && !s.vo && !s.pd) return s; await sleep(150); } return s; };

  for (const [board, seed] of [["randsea", 1], ["seafarers", 3]]) {
    await start(board, seed);
    // ── the fit with the picker up ──
    const fit = await G(() => { const g = window.__colonistGame, out = []; for (const up of [150, 150, 0, 0]) { g._trayUp = up; const t0 = performance.now(); g._fitTarget(); out.push(Math.round(performance.now() - t0)); } g._trayUp = 0; g.fitView(); return out; });
    ok(fit.every((ms) => ms < 400), `${board}: a board fit with the steal picker up / after it closes takes < 400 ms (was 3-8 s per fit on a desktop core)`, fit);
    await lt();

    // ── a 7, hand 9 (the Rush limit): Robber -> land tile with 2 victims -> picker -> victim ──
    await seven({ wood: 0, brick: 4, sheep: 2, wheat: 0, ore: 3 }); await sleep(700);
    let s = await st();
    ok(s.seven === "robber" && s.mode === "thief" && !s.pd, `${board}: 7 with 9 cards: no discard, the dock asks Robber or Pirate`, s);
    const land = await stageTile("robber");
    await tapSel('[data-thief="robber"]'); await sleep(400);
    s = await st(); ok(s.thief === "robber" && s.pa === "robber", `${board}: Robber tapped: robber mode`, s);
    await lt(); await tapHex(land); await sleep(900);
    let long = await lt(); s = await st();
    ok(s.cb === "robber" && s.victims === 2, `${board}: the tile tap opens the steal picker with both victims`, s);
    ok(long < 1500, `${board}: opening the steal picker: longest task < 1500 ms`, long);
    const hand0 = s.hand;
    await tapSel("#dockPicker [data-victim]"); await sleep(900);
    long = await lt(); s = await settle();
    ok(!s.seven && s.pa !== "robber" && s.hand === hand0 + 1, `${board}: the victim tap robs one card and the 7 ends`, s);
    ok(long < 1500, `${board}: closing the picker: longest task < 1500 ms`, long);

    // ── a 7, hand 12: discard 6, then Pirate -> sea tile with 2 ship victims ──
    await seven({ wood: 2, brick: 4, sheep: 2, wheat: 1, ore: 3 }); await sleep(700);
    s = await st(); ok(s.seven === "discard" && s.pd === 6, `${board}: 7 with 12 cards: hand back 6 first`, s);
    await tapSel("[data-discard-suggest]"); await sleep(300); await tapSel("[data-discard-ok]"); await sleep(900);
    s = await st(); ok(s.seven === "robber" && s.hand === 6 && s.mode === "thief", `${board}: after the discard the Robber or Pirate choice`, s);
    const sea = await stageTile("pirate");
    await tapSel('[data-thief="pirate"]'); await sleep(400);
    await lt(); await tapHex(sea); await sleep(900);
    long = await lt(); s = await st();
    ok(s.thief === "pirate" && s.cb === "robber" && s.victims === 2, `${board}: Pirate, then a sea tile with two ships: the steal picker`, s);
    ok(long < 1500, `${board}: pirate picker: longest task < 1500 ms`, long);
    await tapSel("#dockPicker [data-victim]"); await sleep(900);
    s = await settle(); ok(!s.seven && s.pa !== "robber" && s.hand === 7, `${board}: the pirate robs a ship owner, the 7 ends`, s);

    // ── a Knight: Cancel takes it back ──
    await knight(); await sleep(500);
    s = await st(); ok(s.dp === "knight" && s.mode === "thief" && s.cancel, `${board}: Knight: Robber or Pirate, with Cancel`, s);
    const k0 = s.knights;
    await tapSel("#tickerCancel"); await sleep(500);
    s = await st(); ok(s.pa !== "robber" && !s.dp && s.knights === k0 + 1, `${board}: Cancel gives the Knight back, nothing pending`, s);
    // ── a Knight, Pirate, then the choice clock runs out ──
    await knight(); await sleep(400);
    await tapSel('[data-thief="pirate"]'); await sleep(300);
    await G(() => { window.__colonistGame.rush.choiceMs = 44800; });
    s = await settle(4000); ok(s.pa !== "robber" && !s.dp && !s.vo, `${board}: the Knight's choice clock runs out: settled, the game goes on`, s);

    // ── the 7 clock runs out at the choice step, and with the picker open ──
    await seven({ wood: 0, brick: 3, sheep: 2, wheat: 0, ore: 2 }); await sleep(600);
    await G(() => { window.__colonistGame.rush.seven.leftMs = 300; });
    s = await settle(); ok(!s.seven && s.pa !== "robber" && !s.vo, `${board}: 7 clock out at Robber or Pirate: moved for you, the 7 ends`, s);
    await seven({ wood: 0, brick: 3, sheep: 2, wheat: 0, ore: 2 }); await sleep(600);
    const land2 = await stageTile("robber");
    await tapSel('[data-thief="robber"]'); await sleep(300); await tapHex(land2); await sleep(700);
    s = await st(); ok(s.victims === 2, `${board}: picker open again`, s);
    await G(() => { window.__colonistGame.rush.seven.leftMs = 300; });
    s = await settle(); ok(!s.seven && s.pa !== "robber" && !s.vo, `${board}: 7 clock out with the picker open: a victim is robbed for you, the 7 ends`, s);
    ok(Math.max(long, await lt()) < 1500, `${board}: no long freeze over the flows`);
  }

  // ── your "11/14" tile with the crown ──
  const tile = await G(() => { const g = window.__colonistGame, me = g._me(); g.displayVictoryPoints = (p) => (p === me ? 11 : p.id === 1 ? 10 : 8); g._lastScoreKey = null; g.render();
    const t = document.querySelector('#playerStrip [data-seat="0"] .vpn'), R = (e) => e.getBoundingClientRect(), T = R(t), B = R(t.querySelector("b")), I = t.querySelector(".vpi") && R(t.querySelector(".vpi"));
    return { goal: t.classList.contains("goal"), lead: t.classList.contains("lead"), text: t.textContent, inside: !!I && B.top >= T.top - 0.5 && B.bottom <= T.bottom + 0.5 && I.top >= T.top - 0.5 && I.bottom <= T.bottom + 0.5 && B.right <= T.right + 0.5, T: [T.top, T.bottom], B: [B.top, B.bottom], I: I && [I.top, I.bottom] }; });
  ok(tile.goal && tile.lead && tile.text.includes("11/14") && tile.inside, 'your "11/14" tile with the crown: number and crown inside the tile', tile);

  ok(!errors.length, "no page errors", errors.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
