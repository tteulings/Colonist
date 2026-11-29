// v2.0.6 Random Seafarers, islands anywhere: node tests/randsea2006.js PORT [bot games per shape-style cell=2] [SHOTS=dir]   (server: node tests/serve.mjs ROOT PORT; ONLY=headless|browser)
//  1. 600 seeds, every rule of v2.0.1 on the new frames: 19 home hexes with the classic pool, outer pools, gold on different islands, no 6/8 side by side, no two lands touching, the sea in one piece,
//     >= 12 start spots, the pirate on open sea, the same seed the same map; land share playable;
//  2. VARIETY: frame shapes (tall / square / wide, 7 sizes), the home island's place on a 3 x 3 grid (all nine used, none over 30%), styles, sister arrangements, far shores on the far side, outer islands all round;
//  3. old games: the style of a seed is the v2.0.1 style, a v2.0.1 saved layout loads as it was saved (no regenerating);
//  4. in the engine (all shapes): ships reach every island, nine harbours on the home coast, set-up, save / load;
//  5. headless bot games over the shapes x styles (all finish);
//  6. in the browser (360x780, 412x923): the WHOLE map in view on start, hexes big enough; 4 screenshots (412x923 NL night).
const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 9231, PER = +process.argv[3] || 2, SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const STYLES = ["home", "sister", "many", "far"], SHAPES = ["tall", "square", "wide"];
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const FRAME_SIZES = ["6x10", "6x9", "7x10", "7x9", "7x8", "8x8", "8x7"];
const count = (a, f) => a.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});

async function headless() {
  const R = await import("../src/seafarers/randsea.js"), V1 = await import("./fixtures/randsea-v2001.mjs");
  const { g, playGame, hostMode } = await import("./golden/lib.mjs");
  // ── 1. the rules over 600 seeds ──
  const SEEDS = 600, bad = {}, maps = [];
  const note = (st, why) => { bad[st + ": " + why] = (bad[st + ": " + why] || 0) + 1; };
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const m = R.randSeaMap(seed), st = m.style, C = m.cells, at = new Map(C.map((c) => [c.q + "," + c.r, c])); maps.push(m);
    const home = C.filter((c) => c.i === 0), outer = C.filter((c) => c.i > 0), cnt = (L, k) => L.filter((c) => c.res === k).length;
    if (C.length !== m.cols * m.rows || !FRAME_SIZES.includes(m.cols + "x" + m.rows) || !SHAPES.includes(m.shape)) note(st, "frame");
    if (home.length !== 19) note(st, "home size " + home.length);
    if (!["wood", "brick", "sheep", "wheat", "ore", "desert"].every((k, j) => cnt(home, k) === [4, 3, 4, 4, 3, 1][j])) note(st, "home pool");
    if (!same(home.map((c) => c.n).filter(Boolean).sort((a, b) => a - b), [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12])) note(st, "home numbers");
    if (outer.length !== 9 && outer.length !== 12) note(st, "outer size " + outer.length);
    const gold = outer.filter((c) => c.res === "gold");
    if (gold.length !== (outer.length === 9 ? 2 : 3) || new Set(gold.map((c) => c.i)).size !== gold.length) note(st, "gold fields");
    if (outer.length === 9 && !same(outer.map((c) => c.n).sort((a, b) => a - b), [2, 3, 4, 5, 6, 8, 9, 10, 11])) note(st, "outer numbers");
    if (outer.some((c) => !c.n || !["gold", "wheat", "brick", "ore", "sheep", "wood"].includes(c.res))) note(st, "outer tile");
    if (home.some((c) => c.res === "gold")) note(st, "gold on the home island");
    const share = (home.length + outer.length) / C.length; if (share < 0.36 || share > 0.62) note(st, "land share " + share.toFixed(2));
    for (const c of C) for (const [a, b] of DIRS) {
      const o = at.get(c.q + a + "," + (c.r + b)); if (!o || c.i < 0 || o.i < 0) continue;
      if (c.i !== o.i) note(st, "two islands touch");
      if (c.n && o.n && (c.n === 6 || c.n === 8) && (o.n === 6 || o.n === 8)) note(st, "adjacent 6/8");
    }
    if (C.filter((c) => c.p).length !== 1 || C.find((c) => c.p).i !== -1) note(st, "pirate");
    else { const p = C.find((c) => c.p), open = (c) => c.i < 0 && !DIRS.some(([a, b]) => at.get(c.q + a + "," + (c.r + b))?.i >= 0); if (!open(p) && C.some(open)) note(st, "pirate next to land although open sea exists"); }
    const sea = C.filter((c) => c.i < 0), seen = new Set([sea[0].q + "," + sea[0].r]), stk = [sea[0]];
    while (stk.length) { const c = stk.pop(); for (const [a, b] of DIRS) { const k = c.q + a + "," + (c.r + b), o = at.get(k); if (o && o.i < 0 && !seen.has(k)) { seen.add(k); stk.push(o); } } }
    if (seen.size !== sea.length) note(st, "sea not in one piece");
    if (R.startSpots(C) < 12) note(st, "start spots " + R.startSpots(C));
    if (st === "sister" && new Set(home.map((c) => c.q + "," + c.r)).size !== 19) note(st, "home");
    if (!same(R.randSeaMap(seed).cells, m.cells) || !same(JSON.parse(JSON.stringify(m.cells)), m.cells)) note(st, "not deterministic");
  }
  ok(!Object.keys(bad).length, `${SEEDS} seeds: frame, counts, pools, 6/8, gold, islands apart, one sea, land share, start spots, pirate, determinism`, bad);

  // ── 2. variety ──
  const cell = (m) => R.randSeaHomeCell(m.cells).join(""), cells = count(maps, cell), shapes = count(maps, (m) => m.shape), styles = count(maps, (m) => m.style), sizes = count(maps, (m) => m.cols + "x" + m.rows);
  const worst = Math.max(...Object.values(cells)) / SEEDS;
  ok(Object.keys(cells).length === 9 && worst <= 0.3, `the home island's place on the 3x3 grid: all nine used, none over 30% (largest ${(worst * 100).toFixed(1)}%)`, cells);
  ok(SHAPES.every((s) => shapes[s] >= SEEDS * 0.2) && FRAME_SIZES.every((s) => sizes[s] >= 10), `frame shapes ${JSON.stringify(shapes)}, sizes ${JSON.stringify(sizes)}`);
  ok(STYLES.every((s) => styles[s] >= SEEDS * 0.2), `styles ${JSON.stringify(styles)}`);
  const perStyle = Object.fromEntries(STYLES.map((s) => [s, new Set(maps.filter((m) => m.style === s).map(cell)).size]));
  ok(STYLES.every((s) => perStyle[s] >= (s === "far" ? 7 : 8)), "every style puts its home on many places of the grid (distinct grid cells per style)", perStyle);
  const homesByShape = Object.fromEntries(SHAPES.map((s) => [s, new Set(maps.filter((m) => m.shape === s).map(cell)).size]));
  ok(homesByShape.tall >= 3 && homesByShape.square >= 8 && homesByShape.wide >= 8, "home places per frame shape", homesByShape);
  const ctr = (L) => ({ x: L.reduce((a, c) => a + c.q + c.r / 2, 0) / L.length, y: L.reduce((a, c) => a + c.r * 0.866, 0) / L.length });
  const comps = (L) => { const k = new Set(L.map((c) => c.q + "," + c.r)), seen = new Set(), out = []; L.forEach((c) => { if (seen.has(c)) return; const part = [c]; seen.add(c); for (let i = 0; i < part.length; i += 1) L.forEach((o) => { if (!seen.has(o) && DIRS.some(([a, b]) => o.q === part[i].q + a && o.r === part[i].r + b)) { seen.add(o); part.push(o); } }); out.push(part); }); return out; };
  // sister isles: two or three separate home islands in different arrangements
  const arr = {}; maps.filter((m) => m.style === "sister").forEach((m) => {
    const P = comps(m.cells.filter((c) => c.i === 0)).map(ctr); let k;
    if (P.length === 3) k = "triangle"; else { const dx = Math.abs(P[0].x - P[1].x), dy = Math.abs(P[0].y - P[1].y); k = dy < dx * 0.4 ? "side" : dx < dy * 0.4 ? "stack" : "diagonal"; }
    const key = P.length + ":" + k; arr[key] = (arr[key] || 0) + 1;
  });
  const sisterBad = maps.filter((m) => m.style === "sister" && ![2, 3].includes(comps(m.cells.filter((c) => c.i === 0)).length)).length;
  ok(sisterBad === 0 && Object.keys(arr).length >= 4 && ["2:side", "2:stack", "2:diagonal"].filter((k) => arr[k] >= 3).length >= 2 && (arr["3:triangle"] || 0) >= 3, "sister isles: separate medium islands, side by side / stacked / diagonal pairs and three-island arrangements", arr);
  // far shores: the cluster across open water on the far side
  const farD = maps.filter((m) => m.style === "far").map((m) => { const h = m.cells.filter((c) => c.i === 0), o = m.cells.filter((c) => c.i > 0), a = ctr(h), b = ctr(o), gap = Math.min(...o.map((c) => Math.min(...h.map((d) => Math.hypot(c.q + c.r / 2 - d.q - d.r / 2, (c.r - d.r) * 0.866))))); return { d: Math.hypot(a.x - b.x, a.y - b.y), gap, dir: Math.abs(a.x - b.x) > Math.abs(a.y - b.y) * 1.1 ? "across" : Math.abs(a.y - b.y) > Math.abs(a.x - b.x) * 1.1 ? "up-down" : "corner" }; });
  const farDirs = count(farD, (f) => f.dir);
  ok(farD.every((f) => f.d >= 4.2 && f.gap >= 3.1) && Object.keys(farDirs).length === 3, "far shores: the cluster lies across open sea from home, in every direction kind", { minCentreDist: +Math.min(...farD.map((f) => f.d)).toFixed(1), minGap: +Math.min(...farD.map((f) => f.gap)).toFixed(1), farDirs });
  // outer islands all round the home island (home style): they sit on several sides
  const sides = {}; maps.filter((m) => m.style === "home").forEach((m) => { const h = ctr(m.cells.filter((c) => c.i === 0)); const s = new Set(); m.cells.filter((c) => c.i > 0).forEach((c) => { const a = Math.atan2((c.r * 0.866) - h.y, c.q + c.r / 2 - h.x); s.add(Math.floor(((a + Math.PI) / (2 * Math.PI)) * 4) % 4); }); sides[s.size] = (sides[s.size] || 0) + 1; });
  ok((sides[1] || 0) + (sides[2] || 0) > 0 && (sides[3] || 0) + (sides[4] || 0) >= 20, "home style: the small islands sit on one side as a chain or all round the home island", sides);
  ok(new Set(maps.map((m) => JSON.stringify(m.cells.map((c) => c.i)))).size >= SEEDS * 0.99, "600 seeds give (nearly) 600 different layouts");

  // ── 3. old games ──
  let sameStyle = 0; const N1 = 1500; for (let s = 1; s <= N1; s += 1) if (R.randSeaStyle(s) === V1.randSeaStyle(s)) sameStyle += 1;
  ok(sameStyle / N1 >= 0.995, `a seed keeps its v2.0.1 style label (${sameStyle}/${N1}), so saved games and Past games read the same`);
  const OLD = [3, 17, 41, 77, 104, 233, 512, 999].map((s) => ({ s, v1: V1.randSeaMap(s) })), olds = [];
  const { g: G0 } = await import("./golden/lib.mjs");
  for (const { s, v1 } of OLD) {
    G0._seaSeedOverride = s; G0._labNewBoard({ board: "randsea", players: 4, map: "random", seed: s });
    const state = JSON.parse(JSON.stringify(G0.serializeState())), C = v1.cells;
    // a v2.0.1 save: the old layout, tiles and pirate (hexes are in layout order); no pieces yet
    state.shape = V1.randSeaSave(C); state.shapeSeed = s; state.hexes = C.map((c) => ({ resource: c.i < 0 ? "sea" : c.res, number: c.i < 0 ? null : c.n ?? null }));
    state.robberHexId = C.findIndex((c) => c.res === "desert"); state.sea.pirateHexId = C.findIndex((c) => c.p); state.nodes = []; state.edges = []; state.ports = [];
    G0.mapShape = null; G0.mapSeed = null; G0.geometry = null; G0.onboardingHold = true;
    const r = G0.loadFromStorage(state);
    const got = r && G0.geometry.hexes.map((h) => [h.q, h.r, h.resource, h.number, h.island]), want = C.map((c) => [c.q, c.r, c.i < 0 ? "sea" : c.res, c.i < 0 ? null : c.n ?? null, c.i < 0 ? null : c.i]);
    olds.push({ s, loaded: !!r, same: same(got, want), pirate: r && G0.sea.pirateHexId === state.sea.pirateHexId, style: r && G0._seaStyle() === V1.randSeaStyle(s), regenerated: !same(R.randSeaMap(s).cells.map((c) => [c.q, c.r, c.i]), C.map((c) => [c.q, c.r, c.i])), frame: v1.cells.length });
  }
  ok(olds.every((o) => o.loaded && o.same && o.pirate && o.style), `v2.0.1 saved layouts load exactly as saved (hexes, tiles, numbers, islands, pirate): ${olds.length} old maps`, olds.map((o) => o.s + (o.same ? "" : "!")).join(" "));
  ok(olds.filter((o) => o.regenerated).length >= 6, "(the test is meaningful: the new generator makes other maps for those seeds)", olds.filter((o) => o.regenerated).length);

  // ── 4. in the engine, over all shapes ──
  const bad2 = {}, per = {}; const n2 = (st, why) => { bad2[st + ": " + why] = (bad2[st + ": " + why] || 0) + 1; };
  const wantPer = 10; let tried = 0;
  for (let seed = 1; seed <= 3000 && SHAPES.some((s) => STYLES.some((t) => (per[s + t] || 0) < 3)); seed += 1) {
    const m = R.randSeaMap(seed), st = m.style + "/" + m.shape; if ((per[m.shape + m.style] || 0) >= 3) continue; per[m.shape + m.style] = (per[m.shape + m.style] || 0) + 1; tried += 1;
    g._seaSeedOverride = seed;
    g._labNewBoard({ board: "randsea", players: 4, map: seed % 3 ? "random" : "balanced", seed });
    const G = g.geometry, H = G.hexes, E = G.edges, sea = g.sea;
    if (H.length !== m.cols * m.rows) n2(st, "hex count");
    const lane = (e) => e.hexIds.filter((h) => sea.isLandHex(h)).length < 2;
    const seen = new Set(), stk = [];
    G.nodes.forEach((n) => { if (n.adjacentHexes.some((h) => H[h].island === 0) && sea.nodeIsCoast(n.id)) { seen.add(n.id); stk.push(n.id); } });
    while (stk.length) { const id = stk.pop(); G.nodes[id].edgeIds.forEach((eid) => { const e = E[eid]; if (!lane(e)) return; e.nodes.forEach((o) => { if (!seen.has(o)) { seen.add(o); stk.push(o); } }); }); }
    new Set(H.filter((h) => h.island > 0).map((h) => h.island)).forEach((i) => { if (!G.nodes.some((n) => seen.has(n.id) && sea.nodeIsLand(n.id) && sea.islandOfNode(n.id) === i)) n2(st, "island not reachable by ship"); });
    const ps = g.ports; if (ps.length !== 9) n2(st, "harbour count");
    if (!ps.every((p) => E[p.edgeId].hexIds.filter((h) => H[h].island === 0).length === 1 && E[p.edgeId].hexIds.every((h) => H[h].island === 0 || H[h].resource === "sea"))) n2(st, "harbour off the home coast");
    if (!same(ps.map((p) => p.type).sort(), ["any", "any", "any", "any", "brick", "ore", "sheep", "wheat", "wood"])) n2(st, "harbour kinds");
    const cs = ps.flatMap((p) => p.nodes); if (new Set(cs).size !== cs.length) n2(st, "harbours share a corner");
    if (H[g.robberHexId].resource !== "desert" || H[sea.pirateHexId]?.resource !== "sea") n2(st, "robber / pirate");
    g._labAutoSetup();
    if (!g.players.every((p) => p.settlements.size === 2) || ![...g.players.flatMap((p) => [...p.settlements])].every((n) => sea.islandOfNode(n) === 0)) n2(st, "set-up on the home land");
    const state = JSON.parse(JSON.stringify(g.serializeState())), before = { hexes: H.map((h) => [h.q, h.r, h.resource, h.number, h.island]), ports: ps.map((p) => [p.edgeId, p.type]), pirate: sea.pirateHexId, st: g._seaStyle(), seed: g.mapSeed };
    g.mapShape = null; g.mapSeed = null; g.geometry = null; g.onboardingHold = true; const r = g.loadFromStorage(state);
    const after = r && { hexes: g.geometry.hexes.map((h) => [h.q, h.r, h.resource, h.number, h.island]), ports: g.ports.map((p) => [p.edgeId, p.type]), pirate: g.sea.pirateHexId, st: g._seaStyle(), seed: g.mapSeed };
    if (!r || !same(before, after)) n2(st, "save/restore differs");
  }
  ok(!Object.keys(bad2).length, `${tried} boards in the engine over shapes x styles: ships reach every island, nine harbours, robber, pirate, set-up, save / load`, bad2);

  // ── 5. bots over shapes x styles ──
  hostMode.on = true;
  const LADDER = [["expert", "intermediate", "simple", "trader"], ["shark", "builder", "expert"], ["intermediate", "intermediate", "intermediate", "intermediate"], ["trader", "expert", "intermediate"]];
  const pickSeed = (shape, style, k) => { let n = 0; for (let s = 1; s < 6000; s += 1) { const m = R.randSeaMap(s); if (m.style === style && m.shape === shape && n++ === k) return s; } return 1; };
  const rows = []; let err = null;
  try {
    for (const shape of SHAPES) for (const style of STYLES) for (let k = 0; k < PER; k += 1) {
      const seed = pickSeed(shape, style, k); g._seaSeedOverride = seed;
      const r = playGame({ id: "r", seed: 9100 + rows.length * 13, seats: LADDER[rows.length % LADDER.length], board: "randsea", map: rows.length % 3 === 1 ? "balanced" : "random" });
      rows.push({ shape, style, seed, turns: r.turns, done: r.winner != null && Math.max(...r.vp) >= 14, isles: g.sea ? Object.values(g.sea.bonus).reduce((a, l) => a + l.length, 0) : 0 });
    }
  } catch (e) { err = String(e.stack || e).split("\n").slice(0, 3).join(" | "); }
  const t = rows.map((r) => r.turns).sort((a, b) => a - b);
  ok(!err && rows.length === SHAPES.length * STYLES.length * PER && rows.every((r) => r.done) && rows.length >= (PER >= 2 ? 24 : 0), `${rows.length} bot games over 3 shapes x 4 styles: all finished (14 points), no host errors; turns ${t[0]}-${t[t.length - 1]} (median ${t[t.length >> 1]})`, err || { byShape: count(rows, (r) => r.shape), islandBonusesPerGame: +(rows.reduce((a, r) => a + r.isles, 0) / Math.max(1, rows.length)).toFixed(1) });
}

async function browser() {
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const R = await import("../src/seafarers/randsea.js");
  const b = await chromium.launch();
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  // a map of every shape x style, picked in node
  const SHOT_SET = [["home", "tall"], ["sister", "square"], ["many", "wide"], ["far", "wide"]]; // the four maps of the screenshots
  const picks = []; for (const shape of SHAPES) for (const style of STYLES) for (let s = 40; s < 4000; s += 1) { const m = R.randSeaMap(s); if (m.shape === shape && m.style === style) { picks.push({ shape, style, seed: s }); break; } }
  for (const vp of [{ width: 360, height: 780 }, { width: 412, height: 923 }].filter((v) => !process.env.VP || +process.env.VP === v.width)) {
    const { page, errors } = await T.newPage(b, { seed: null, speed: 25, palette: "night", viewport: vp, port });
    if (vp.width === 412) { await page.evaluate(() => { localStorage.setItem("colonist_lang", "nl"); sessionStorage.setItem("keep", "1"); }); await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(500); }
    const G = (f, a) => page.evaluate(f, a);
    page.on("framenavigated", (f) => { if (f === page.mainFrame() && process.env.DEBUG) console.log("navigated", f.url()); });
    const rows = []; let shots = 0;
    for (const p of picks) {
      await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); // (the page may have reloaded itself: wait for the app)
      await G(() => window.__colonistGame.goHome()); await sleep(250);
      await G((s) => { const g = window.__colonistGame; g._seaSeedOverride = s; g.startNewGame({ mode: "classic", board: "randsea", numBots: 3, winPoints: 5 }); }, p.seed);
      await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
      await sleep(700);
      const fit = () => G(() => {
        const g = window.__colonistGame, v = g.view, hs = g.geometry.hexSize, W = g.boardWidth, H = g.boardHeight; let mn = [1e9, 1e9], mx = [-1e9, -1e9];
        g.geometry.hexes.forEach((h) => { if (h.resource === "sea") return; const x = h.center.x * v.scale + v.offsetX, y = h.center.y * v.scale + v.offsetY, rx = 0.87 * hs * v.scale, ry = hs * v.scale; mn = [Math.min(mn[0], x - rx), Math.min(mn[1], y - ry)]; mx = [Math.max(mx[0], x + rx), Math.max(mx[1], y + ry)]; });
        return { inside: mn[0] >= -0.5 && mn[1] >= -0.5 && mx[0] <= W + 0.5 && mx[1] <= H + 0.5, hexPx: +(hs * v.scale).toFixed(1), atFit: Math.abs(v.scale - g._fitScale) < g._fitScale * 0.02, mn: mn.map(Math.round), mx: mx.map(Math.round), W, H };
      });
      const f0 = await fit();
      // after the set-up (the bots and a person placing their first settlements and roads) the camera stays on the whole map
      await G(T.humanStepFn);
      for (let i = 0; i < 400; i += 1) { const r = await G(() => window.__humanStep()); if (await G(() => !window.__colonistGame.setupPhase)) break; await sleep(r === "wait" ? 40 : 10); }
      await sleep(900);
      const f1 = await fit(), same0 = await G(() => !window.__colonistGame.setupPhase);
      rows.push({ ...p, setup: f0, after: f1, done: same0 });
      if (vp.width === 412 && SHOTS && SHOT_SET.some(([st, sh]) => st === p.style && sh === p.shape)) { await page.screenshot({ path: path.join(SHOTS, `fit-${p.style}-${p.shape}-412-nl-night.png`) }); shots += 1; }
    }
    const badFit = rows.filter((r) => !r.setup.inside || !r.setup.atFit || !r.after.inside), minPx = Math.min(...rows.map((r) => Math.min(r.setup.hexPx, r.after.hexPx)));
    ok(badFit.length === 0 && rows.every((r) => r.done), `${vp.width}x${vp.height}: the whole map is in view at the start and after the set-up on ${rows.length} maps (every shape x style); smallest hex ${minPx}px`, badFit.slice(0, 3));
    ok(minPx >= (vp.width === 360 ? 18 : 21), `${vp.width}x${vp.height}: hexes stay big enough (${minPx}px >= ${vp.width === 360 ? 18 : 21})`);
    ok(!errors.length, `${vp.width}x${vp.height}: no page errors`, errors.slice(0, 3));
    await page.context().close();
  }
  await b.close();
}

(async () => {
  if (process.env.ONLY !== "browser") await headless();
  if (process.env.ONLY !== "headless") await browser();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
