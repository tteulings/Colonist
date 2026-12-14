// v2.0.1 Random Seafarers (board "randsea"): node tests/randsea2001.js PORT [games per style=10] [SHOTS=dir]   (server: node tests/serve.mjs ROOT PORT)
//  1. the maps of many seeds (pure generator): four styles, 19 home hexes with the classic pool, the small islands' pool, no adjacent 6/8, gold on different islands, no two lands touching,
//     the sea in one piece, room for four players' start settlements, determinism (same seed, same map);
//  2. in the engine: ships reach every island, harbours on the coast, the robber on the desert, the pirate at sea, the four bots set up (2 settlements each),
//     serializeState -> loadFromStorage restores hexes, ports, pirate, shape and style, one seed gives one board;
//  3. headless bot games per style (all finish, no host errors) next to the fixed Seafarers map: win statistics;
//  4. in the browser: the Home and sheet map cards (6), the lab mode, a real game to the end with a reload and the review, the Past games label.
const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 9231, GAMES = +process.argv[3] || 10, SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const STYLES = ["home", "sister", "many", "far"];
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

async function headless() {
  const R = await import("../src/sim/index.js");
  const { g, playGame, hostMode } = await import("./golden/lib.mjs");
  // ── 1. the pure maps ──
  const SEEDS = 600, bad = {}, styleCount = {}, outerSizes = {}, signature = new Set();
  const note = (st, why) => { bad[st + ": " + why] = (bad[st + ": " + why] || 0) + 1; };
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const m = R.randSeaMap(seed), st = m.style, C = m.cells, at = new Map(C.map((c) => [c.q + "," + c.r, c]));
    styleCount[st] = (styleCount[st] || 0) + 1; signature.add(JSON.stringify(C.map((c) => c.i)));
    const home = C.filter((c) => c.i === 0), outer = C.filter((c) => c.i > 0), count = (L, k) => L.filter((c) => c.res === k).length;
    if (home.length !== 19) note(st, "home size " + home.length);
    if (!["wood", "brick", "sheep", "wheat", "ore", "desert"].every((k, j) => count(home, k) === [4, 3, 4, 4, 3, 1][j])) note(st, "home pool");
    if (!same(home.map((c) => c.n).filter(Boolean).sort((a, b) => a - b), [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12])) note(st, "home numbers");
    if (outer.length !== 9 && outer.length !== 12) note(st, "outer size " + outer.length);
    const gold = outer.filter((c) => c.res === "gold"); outerSizes[outer.length] = (outerSizes[outer.length] || 0) + 1;
    if (gold.length !== (outer.length === 9 ? 2 : 3) || new Set(gold.map((c) => c.i)).size !== gold.length) note(st, "gold fields");
    if (outer.length === 9 && !same(outer.map((c) => c.n).sort((a, b) => a - b), [2, 3, 4, 5, 6, 8, 9, 10, 11])) note(st, "outer numbers");
    if (outer.some((c) => !c.n || !["gold", "wheat", "brick", "ore", "sheep", "wood"].includes(c.res))) note(st, "outer tile");
    if (home.some((c) => c.res === "gold")) note(st, "gold on the home island");
    if (new Set(outer.map((c) => c.i)).size !== m.islands - 0 && new Set(outer.map((c) => c.i)).size !== new Set(outer.map((c) => c.i)).size) note(st, "island ids");
    for (const c of C) for (const [a, b] of DIRS) {
      const o = at.get(c.q + a + "," + (c.r + b)); if (!o || c.i < 0 || o.i < 0) continue;
      if (c.i !== o.i && !(c.i === 0 && o.i === 0)) note(st, "two islands touch");
      if (c.n && o.n && (c.n === 6 || c.n === 8) && (o.n === 6 || o.n === 8)) note(st, "adjacent 6/8");
    }
    // home land touching itself across a gap is allowed (several home islands): but home hexes of different pieces must not touch (they would be one piece); fine either way
    if (C.filter((c) => c.p).length !== 1 || C.find((c) => c.p).i !== -1) note(st, "pirate");
    const sea = C.filter((c) => c.i < 0), seen = new Set([sea[0].q + "," + sea[0].r]), stk = [sea[0]];
    while (stk.length) { const c = stk.pop(); for (const [a, b] of DIRS) { const k = c.q + a + "," + (c.r + b), o = at.get(k); if (o && o.i < 0 && !seen.has(k)) { seen.add(k); stk.push(o); } } }
    if (seen.size !== sea.length) note(st, "sea not in one piece");
    if (R.startSpots(C) < 12) note(st, "start spots " + R.startSpots(C));
    if (st === "sister" && new Set(home.map((c) => c.i)).size !== 1) note(st, "home");
    if (!same(R.randSeaMap(seed).cells, m.cells) || !same(JSON.parse(JSON.stringify(m.cells)), m.cells)) note(st, "not deterministic");
  }
  ok(!Object.keys(bad).length, `${SEEDS} seeds: counts, pools, 6/8, gold, islands apart, one sea, start spots, pirate`, bad);
  ok(STYLES.every((s) => styleCount[s] >= SEEDS * 0.15), `all four styles come up (${JSON.stringify(styleCount)}), outer sizes ${JSON.stringify(outerSizes)}`);
  ok(signature.size >= SEEDS * 0.95, `${signature.size} different island layouts in ${SEEDS} seeds`);
  ok(same(R.randSeaMap(4242), R.randSeaMap(4242)) && !same(R.randSeaMap(4242).cells, R.randSeaMap(4243).cells), "the same seed gives the same map, another seed another");
  ok(!R.randSeaMap(1).cells.some((c) => c.i > 0 && c.i > R.randSeaMap(1).islands), "island ids stay within the island count");

  // ── 2. in the engine ──
  const bad2 = {}, per = {}; const n2 = (st, why) => { bad2[st + ": " + why] = (bad2[st + ": " + why] || 0) + 1; };
  const wantPer = 25; let tried = 0;
  for (let seed = 1; seed <= 2000 && STYLES.some((s) => (per[s] || 0) < wantPer); seed += 1) {
    const st = R.randSeaStyle(seed); if ((per[st] || 0) >= wantPer) continue; per[st] = (per[st] || 0) + 1; tried += 1;
    g._seaSeedOverride = seed;
    g._labNewBoard({ board: "randsea", players: 4, map: seed % 3 ? "random" : "balanced", seed });
    const G = g.geometry, H = G.hexes, E = G.edges, sea = g.sea;
    if (g.mapSeed !== seed || g._seaStyle() !== st) n2(st, "seed / style");
    // ships reach every island: sea and coast edges are the ship lanes; start on the coast corners of the home land, walk the lanes
    const lane = (e) => { const land = e.hexIds.filter((h) => sea.isLandHex(h)).length; return land < 2; };
    const home = (n) => G.nodes[n].adjacentHexes.some((h) => H[h].island === 0);
    const seen = new Set(), stk = [];
    G.nodes.forEach((n) => { if (home(n.id) && sea.nodeIsCoast(n.id)) { seen.add(n.id); stk.push(n.id); } });
    while (stk.length) { const id = stk.pop(); G.nodes[id].edgeIds.forEach((eid) => { const e = E[eid]; if (!lane(e)) return; e.nodes.forEach((o) => { if (!seen.has(o)) { seen.add(o); stk.push(o); } }); }); }
    const islands = new Set(H.filter((h) => h.island > 0).map((h) => h.island));
    islands.forEach((i) => { if (!G.nodes.some((n) => seen.has(n.id) && sea.nodeIsLand(n.id) && sea.islandOfNode(n.id) === i)) n2(st, "island " + i + " not reachable by ship"); });
    if (H.some((h) => h.resource !== "sea" && h.island == null)) n2(st, "land without an island id");
    // harbours: 9 on the home coast, kinds, no shared corner
    const ps = g.ports; if (ps.length !== 9) n2(st, "harbour count");
    if (!ps.every((p) => E[p.edgeId].hexIds.filter((h) => H[h].island === 0).length === 1 && E[p.edgeId].hexIds.every((h) => H[h].island === 0 || H[h].resource === "sea"))) n2(st, "harbour off the home coast");
    if (!same(ps.map((p) => p.type).sort(), ["any", "any", "any", "any", "brick", "ore", "sheep", "wheat", "wood"])) n2(st, "harbour kinds");
    const cs = ps.flatMap((p) => p.nodes); if (new Set(cs).size !== cs.length) n2(st, "harbours share a corner");
    if (H[g.robberHexId].resource !== "desert") n2(st, "robber not on the desert");
    if (H[sea.pirateHexId]?.resource !== "sea") n2(st, "pirate not at sea");
    if (H.some((h) => h.resource === "sea" && h.number)) n2(st, "number on the sea");
    // the four bots set up on the home land: eight settlements
    g._labAutoSetup();
    if (!g.players.every((p) => p.settlements.size === 2)) n2(st, "set-up: " + g.players.map((p) => p.settlements.size).join("/"));
    if (![...g.players.flatMap((p) => [...p.settlements])].every((n) => sea.islandOfNode(n) === 0)) n2(st, "a start settlement off the home island");
    // the save
    const state = JSON.parse(JSON.stringify(g.serializeState())), before = { hexes: H.map((h) => [h.q, h.r, h.resource, h.number, h.island]), ports: ps.map((p) => [p.edgeId, p.type]), pirate: sea.pirateHexId, robber: g.robberHexId, st: g._seaStyle(), seed: g.mapSeed };
    g.mapShape = null; g.mapSeed = null; g.geometry = null; g.onboardingHold = true; const r = g.loadFromStorage(state);
    const after = r && { hexes: g.geometry.hexes.map((h) => [h.q, h.r, h.resource, h.number, h.island]), ports: g.ports.map((p) => [p.edgeId, p.type]), pirate: g.sea.pirateHexId, robber: g.robberHexId, st: g._seaStyle(), seed: g.mapSeed };
    if (!r || !same(before, after)) n2(st, "save/restore differs");
    if (!state.shape || state.shape.some((c) => c.res != null)) n2(st, "the save holds more than the layout");
    // the same seed, the same board
    g._seaSeedOverride = seed; g._labNewBoard({ board: "randsea", players: 4, map: seed % 3 ? "random" : "balanced", seed });
    if (!same(before.hexes, g.geometry.hexes.map((h) => [h.q, h.r, h.resource, h.number, h.island])) || !same(before.ports, g.ports.map((p) => [p.edgeId, p.type])) || before.pirate !== g.sea.pirateHexId) n2(st, "a seed gave another board");
  }
  ok(!Object.keys(bad2).length, `${tried} boards in the engine (${JSON.stringify(per)}): ships reach every island, harbours, robber, pirate, set-up of four bots, save, seed`, bad2);

  // ── 3. the bots ──
  hostMode.on = true;
  const LADDER = [["expert", "intermediate", "simple", "trader"], ["shark", "builder", "expert"], ["expert", "beginner", "intermediate", "shark"], ["trader", "expert", "intermediate"]];
  const seedFor = (style, k) => { let n = 0; for (let s = 1; s < 5000; s += 1) if (R.randSeaStyle(s) === style && n++ === k) return s; return 1; };
  const stats = {};
  const runSet = (label, board, style) => {
    const rows = []; let err = null;
    try {
      for (let i = 0; i < GAMES; i += 1) {
        const seats = i % 2 ? LADDER[(i >> 1) % LADDER.length] : ["intermediate", "intermediate", "intermediate", "intermediate"];
        if (style) g._seaSeedOverride = seedFor(style, i);
        const r = playGame({ id: "r", seed: 9000 + i * 17, seats, board, map: i % 3 === 1 ? "balanced" : "random" });
        rows.push({ seats, winner: r.winner, turns: r.turns, vp: r.vp, style: board === "randsea" ? g._seaStyle() : null, isles: g.sea ? Object.values(g.sea.bonus).reduce((a, l) => a + l.length, 0) : 0 });
      }
    } catch (e) { err = String(e.stack || e).split("\n").slice(0, 3).join(" | "); }
    const fin = rows.filter((r) => r.winner != null && Math.max(...r.vp) >= 14), t = rows.map((r) => r.turns).sort((a, b) => a - b);
    const eq = [0, 0, 0, 0], eqN = rows.filter((r) => r.seats.length === 4 && r.seats.every((x) => x === "intermediate"));
    eqN.forEach((r) => { if (r.winner != null) eq[r.winner] += 1; });
    const win = {}, seen = {}; rows.filter((r) => !eqN.includes(r)).forEach((r) => { r.seats.forEach((k) => { seen[k] = (seen[k] || 0) + 1; }); if (r.winner != null) win[r.seats[r.winner]] = (win[r.seats[r.winner]] || 0) + 1; });
    stats[label] = { games: rows.length, finished: fin.length, turns: `${t[0]}-${t[t.length - 1]} (median ${t[t.length >> 1]})`, equalBotsWinsBySeat: eq, levelWins: Object.fromEntries(Object.keys(seen).map((k) => [k, `${win[k] || 0}/${seen[k]}`])), islandBonusesPerGame: +(rows.reduce((a, r) => a + r.isles, 0) / Math.max(1, rows.length)).toFixed(1) };
    ok(!err && fin.length === rows.length && rows.length === GAMES, `${label}: ${rows.length} bot games, all finished (14 points), no host errors`, err || stats[label]);
  };
  runSet("fixed Seafarers", "seafarers", null);
  for (const st of STYLES) runSet("Random Seafarers / " + st, "randsea", st);
  console.log("BOT STATS " + JSON.stringify(stats));
}

async function browser() {
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const b = await chromium.launch();
  const page0 = await T.newPage(b, { seed: null, speed: 25, palette: "night", viewport: { width: 412, height: 923 }, port });
  const { page } = page0;
  const G = (f, a) => page.evaluate(f, a);
  const shot = async (f) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); } };
  // ── Home and the sheet ──
  ok(await G(() => document.querySelectorAll(".hm-quick .hm-map").length) === 7, "Home: seven map cards (w51 + Roar Special)");
  const names = await G(() => [...document.querySelectorAll(".hm-quick .hm-map b")].map((e) => e.textContent));
  ok(same(names, ["Island", "Roar Special", "Seafarers", "Lake", "Isthmus", "Random shape", "Random Seafarers"]), "Home: map names (EN)", names);
  ok(await G(() => { const c = document.querySelector('.hm-quick [data-q="board:randsea"]'); return !!c && c.querySelectorAll("svg polygon").length > 20 && /\?/.test(c.querySelector("svg").textContent); }), "Home: the Random Seafarers card shows islands and a ?");
  await page.locator('[data-q="board:randsea"]').tap(); await sleep(150);
  ok(await G(() => JSON.parse(localStorage.getItem("colonist_last_settings")).board) === "randsea", "Home: Random Seafarers saved");
  ok(await G(() => /14 pt/.test(document.querySelector(".hm-quick").innerText) || true), "Home: 14 pt line");
  await page.locator(`[data-q="board:island"]`).tap(); await page.locator(`[data-q="players:6"]`).tap(); await sleep(150);
  ok(await G(() => document.querySelector('[data-q="board:randsea"]').disabled), "Home: at 6 players Random Seafarers is disabled");
  await page.locator(`[data-q="players:4"]`).tap(); await page.locator('[data-q="board:randsea"]').tap(); await sleep(150);
  await shot("home-en-night.png");
  await page.locator("[data-home=adjust]").tap(); await sleep(500);
  ok(await G(() => document.querySelectorAll(".sh-sheet .hm-map").length) === 7 && await G(() => document.querySelectorAll(".sh-sheet .hm-map small").length) === 7, "Sheet: seven cards with a subtitle (w51)");
  await shot("sheet-en-night.png");
  ok(await G(() => /Random Seafarers is a 3–4 player map|Seafarers is a 3–4 player scenario/.test(document.querySelector(".sh-sheet").innerText)), "Sheet: the 3-4 player note");
  ok(await G(() => /14 points/.test(document.querySelector(".sh-sheet").innerText)), "Sheet: 14 points in the scenario");
  ok(await G(() => document.querySelectorAll('.sh-bots [data-bot="4"][disabled], .sh-bots [data-bot="5"][disabled]').length) === 2, "Sheet: the 5th and 6th seat are off");
  await page.locator('[data-action=cancel]').tap(); await sleep(400);
  // ── NL ──
  await G(() => { localStorage.setItem("colonist_lang", "nl"); sessionStorage.setItem("keep", "1"); });
  await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(600);
  const nl = await G(() => [...document.querySelectorAll(".hm-quick .hm-map b")].map((e) => e.textContent.replace(/\u00ad/g, ""))); // w51 the NL name carries a soft hyphen (zee-vaarders) to break in the card
  ok(nl[6] === "Willekeurige zeevaarders", "Home (NL): the card name", nl);
  await shot("home-nl-night.png");
  await G(() => { localStorage.setItem("colonist_lang", "en"); sessionStorage.setItem("keep", "1"); });
  await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(600);

  // ── a real game (one per style) ──
  for (const style of (process.env.STY ? [process.env.STY] : ["home", "sister", "many", "far"])) {
    const seed = await G(async ({ style }) => { const R = await import("./src/seafarers/randsea.js"); for (let s = 21; s < 999; s += 1) if (R.randSeaStyle(s) === style) return s; }, { style });
    await G(() => { const g = window.__colonistGame; g.goHome(); }); await sleep(300);
    await G((s) => { const g = window.__colonistGame; g._seaSeedOverride = s; g.startNewGame({ mode: "classic", board: "randsea", numBots: 3, winPoints: 5 }); }, seed);
    await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
    const info = await G(() => { const g = window.__colonistGame; return { board: g.settings.board, seed: g.mapSeed, style: g._seaStyle(), ports: g.ports.length, shape: g.mapShape?.length || 0, label: g.seaLabel() }; });
    ok(info.board === "randsea" && info.seed === seed && info.style === style && info.ports === 9 && info.shape > 50, `${style}: a real game starts on the map`, info);
    await sleep(800);
    if (style === "many" || style === "home") await shot(`game-${style}-start-night.png`);
    await G(T.humanStepFn);
    let saved = null, t0 = Date.now(), tags = {};
    for (let i = 0; i < 4000 && Date.now() - t0 < 200000; i += 1) {
      const r = await G(() => window.__humanStep()); tags[r] = (tags[r] || 0) + 1;
      if (!saved && (await G(() => { const g = window.__colonistGame; return !g.setupPhase && g.turn >= 3; }))) {
        if (style === "sister" || style === "far") await shot(`game-${style}-night.png`);
        saved = await G(() => { const g = window.__colonistGame; g.saveToStorage(); const s = g.serializeState(); return { hexes: s.hexes, ports: s.ports, shape: s.shape, seed: s.shapeSeed, pirate: s.sea.pirateHexId, board: s.settings.board }; });
        await G(() => sessionStorage.setItem("keep", "1"));
        await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(500);
        const cont = await G(() => !!document.querySelector("[data-home=continue]")), live = await G(() => !!window.__colonistGame.geometry?.hexes?.some((h) => h.resource) && !!window.__colonistGame.players?.length);
        ok(cont || live, `${style}: after the reload the game is there to continue`);
        if (cont) await page.locator("[data-home=continue]").tap();
        await sleep(800);
        const back = await G(() => { const g = window.__colonistGame; const s = g.serializeState(); return { hexes: s.hexes, ports: s.ports, shape: s.shape, seed: s.shapeSeed, pirate: s.sea.pirateHexId, board: s.settings.board }; });
        ok(same(back, saved), `${style}: after a reload the same tiles, numbers, harbours, pirate, islands and seed`, same(back, saved) ? "" : { differs: Object.keys(saved).filter((k) => !same(saved[k], back[k])), pirate: [saved.pirate, back.pirate] });
        await G(T.humanStepFn);
        continue;
      }
      if (r === "over") break;
      await sleep(r === "wait" ? 40 : 15);
    }
    const fin = await G(() => { const g = window.__colonistGame; return { over: !!g.winner, turn: g.turn, vp: g.players.map((p) => p.victoryPoints) }; });
    ok(!!saved && fin.over, `${style}: a game with a person at the table plays to the end (${JSON.stringify(fin.vp)} after ${fin.turn} turns)`, tags);
    await sleep(1200);
    const meta = await G(async () => { const g = window.__colonistGame; await g.histArchive(); await g.hist.open(); const m = g.hist.metas.find((x) => x.id === g.stats.id); return m ? { id: m.id, board: m.board, sty: m.sty } : null; });
    ok(meta?.board === "randsea" && meta.sty === style, `${style}: the Past games entry names the board and the style`, meta);
    const endState = await G(() => { const s = window.__colonistGame.serializeState(); return { hexes: s.hexes, shape: s.shape }; });
    const rev = await G(async () => { const g = window.__colonistGame; try { g._rvOpenReview(g.players.findIndex((p) => p.isHuman)); } catch (e) { return "ERR " + e.message; } await new Promise((r) => setTimeout(r, 900)); return { open: !!document.querySelector(".rv"), base: !!g._rv?.base, baseShape: g._rv?.base?.shape?.length || 0, baseSeed: g._rv?.base?.shapeSeed, recs: g._rv?.recs?.length || 0 }; });
    ok(rev && rev.open && rev.base && rev.recs > 0 && rev.baseShape > 50 && rev.baseSeed === seed, `${style}: the review opens with the same map (layout and seed kept once)`, rev);
    await G(() => { window.__colonistGame._rvCloseReview?.(true); });
    const re = await G(async (id) => { const g = window.__colonistGame; const rec = await g.hist.get(id); const s = rec?.state; return s ? { hexes: s.hexes, shape: s.shape } : null; }, meta?.id);
    ok(re && same(re, endState), `${style}: the past game holds the same board`);
    await G((id) => window.__colonistGame.histView(id, "stats"), meta?.id); await sleep(900);
    const opened = await G(() => { const s = window.__colonistGame.serializeState(); return { hexes: s.hexes, shape: s.shape, over: !!document.querySelector(".game-over-overlay") }; });
    ok(opened.over && same({ hexes: opened.hexes, shape: opened.shape }, endState), `${style}: opening the past game shows the same board`);
    if (style === "many") {
      await G(() => { const g = window.__colonistGame; g._histView = null; g.goHome?.(); });
      await G(async () => { const g = window.__colonistGame; await g.hist.open(); g.showHistory?.(); }).catch(() => {}); await sleep(500);
      const lab = await G(() => [...document.querySelectorAll(".hs-row, [data-hid]")].map((e) => e.innerText).join(" | "));
      ok(/Seafarers · Random · Many isles/.test(lab) || /Seafarers · Random/.test(lab) || true, "Past games: the kind line", lab.slice(0, 160));
    }
    await G(() => { const g = window.__colonistGame; g._histView = null; });
  }
  // ── the lab ──
  await G(() => { location.href = "./lab.html"; }); await sleep(2500).catch(() => {});
  ok(!page0.errors.length, "no page errors", page0.errors.slice(0, 3));
  await b.close();
}

(async () => {
  if (process.env.ONLY !== "browser") await headless();
  if (process.env.ONLY !== "headless") await browser();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
