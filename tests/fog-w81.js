// w81 Fog (board id "fog", NL "Mist"): an island of 30 hexes; a clear band of 12 in the middle, the rest under the fog until a road or a settlement
// touches it. 3-4 players, 12 points, the first to reveal a land hex takes a card of it.
//   node tests/fog-w81.js PORT [SHOTS=dir]     (server: node tests/serve.mjs ROOT PORT)     ONLY=headless | ONLY=bots | ONLY=browser   GAMES=100
// 1. the board, 200 seeds x random / balanced: rows 3-4-5-6-5-4-3, the band (12: the desert with the robber + 11 land), 2 lakes outside the band (one
//    above, one below), the terrain and token pools, 6/8 apart (balanced: no equal or 2/12 neighbours), 9 harbours on the coast, never on one corner;
// 2. the variant: 3-4 players (2 and 5 refused), 12 points whatever the setting, Classic only, 17 / 6 / 4 pieces, the label "Fog" / "Mist";
// 3. a dealt game hides the fog: 18 fogged hexes (resource "fog", no number, no lake mark), only the band's harbours on the board and on corners, the
//    engine's view knows no more; the set-up settles on the band only;
// 4. the reveal: a road (or a settlement) on a fogged corner lifts the fog from the hexes it touches, the first revealer takes 1 card from the bank (the
//    cards add up), the log says so (en + nl), a desert / lake gives nothing, the set-up gives nothing, a harbour shows when its coast is in sight;
// 5. the robber goes to revealed land only (never the fog, never a lake);
// 6. hidden information: the bots' first moves (until the first reveal) are the same whatever lies under the fog (the hidden tiles shuffled),
//    and the search's sampled world goes back to the truth after the snapshot;
// 7. determinism (same seed, same game), the save (serializeState -> loadFromStorage keeps the fog), the win at 12 (not at 11);
// 8. ONLY=bots: GAMES (100) bot-only games, 3 and 4 players, all finish, avg rounds, wins by seat;
// 9. the browser, 360x780 nl light and 412x915 en dark: the Mist card, a game: the fog on screen, the whole island at Fit, no sideways scroll, a few
//    rounds with a reveal and its animation, the log line in the right language, no page errors; SHOTS: picker / start / reveal / mid-game.
const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 9222, SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);

async function headless() {
  const M = await import("../src/sim/index.js");
  const C = await import("../src/sim/core/constants.js");
  const FB = await import("../src/sim/rules/fog-board.js");
  const BAND = new Set(FB.fogBandIds());
  // ── 1. the boards ──
  const bad = {}; const note = (why) => { bad[why] = (bad[why] || 0) + 1; };
  const numsWant = [...FB.FOG_NUMBERS].sort((a, b) => a - b).join();
  const terrWant = { wood: 6, brick: 5, sheep: 6, wheat: 5, ore: 5, desert: 1 };
  for (let seed = 1; seed <= 200; seed += 1) for (const map of ["random", "balanced"]) {
    const B = M.makeBoard({ kind: "fog", seed, players: 3 + (seed % 2), map });
    const G = B.geometry, H = G.hexes, nb = H.map(() => new Set());
    G.edges.forEach((e) => { if (e.hexIds.length === 2) { nb[e.hexIds[0]].add(e.hexIds[1]); nb[e.hexIds[1]].add(e.hexIds[0]); } });
    if (H.length !== 30) note("not 30 hexes");
    const rows = [...new Set(H.map((h) => h.r))].sort((a, b) => a - b).map((r) => H.filter((h) => h.r === r).length).join("-");
    if (rows !== "3-4-5-6-5-4-3") note("rows " + rows);
    if (!same([...BAND].sort((a, b) => a - b), [...(B.band || [])].sort((a, b) => a - b)) || BAND.size !== 12) note("band");
    const cnt = {}; H.filter((h) => !h.lake).forEach((h) => { cnt[h.resource] = (cnt[h.resource] || 0) + 1; });
    if (!same(Object.keys(cnt).sort().map((k) => [k, cnt[k]]), Object.keys(terrWant).sort().map((k) => [k, terrWant[k]]))) note("terrain counts " + JSON.stringify(cnt));
    const lakes = H.filter((h) => h.lake);
    if (lakes.length !== 2 || lakes.some((h) => BAND.has(h.id) || h.number) || lakes[0].r * lakes[1].r >= 0) note("lakes: 2, outside the band, one above one below, no token");
    const bandCnt = {}; H.filter((h) => BAND.has(h.id)).forEach((h) => { bandCnt[h.resource] = (bandCnt[h.resource] || 0) + 1; });
    if (!same(bandCnt, { ...bandCnt, ...FB.FOG_BAND_POOL, desert: 1 }) || Object.keys(bandCnt).length !== 6) note("band pool " + JSON.stringify(bandCnt));
    if (H.filter((h) => h.number).map((h) => h.number).sort((a, b) => a - b).join() !== numsWant) note("tokens");
    if (H.some((h) => !h.lake && (h.resource === "desert") !== (h.number == null))) note("a desert with a token / land without");
    H.forEach((h) => nb[h.id].forEach((j) => {
      const a = h.number, b = H[j].number; if (!a || !b) return;
      if ([6, 8].includes(a) && [6, 8].includes(b)) note("6/8 side by side");
      if (map !== "random" && (a === b || ([2, 12].includes(a) && [2, 12].includes(b)))) note("balanced: equal or 2/12 neighbours");
    }));
    if (H[B.robber].resource !== "desert" || !BAND.has(B.robber)) note("robber not on the band's desert");
    const types = B.ports.map((p) => p.type).sort().join();
    if (B.ports.length !== 9 || types !== [...FB.FOG_PORTS].sort().join()) note("harbours " + types);
    const used = new Set(); B.ports.forEach((p) => { const e = G.edges[p.edgeId]; if (e.hexIds.length !== 1 || H[e.hexIds[0]].lake) note("harbour off the coast"); p.nodes.forEach((n) => { if (used.has(n)) note("two harbours on a corner"); used.add(n); }); });
    const land = H.filter((h) => !h.lake).map((h) => h.id), seen = new Set([land[0]]), st = [land[0]];
    while (st.length) { const i = st.pop(); nb[i].forEach((j) => { if (!H[j].lake && !seen.has(j)) { seen.add(j); st.push(j); } }); }
    if (seen.size !== 28) note("land not connected");
  }
  ok(!Object.keys(bad).length, "boards: 200 seeds x random / balanced: rows, band, lakes, terrain, tokens, 6/8 apart, 9 harbours, robber, connected", bad);
  { const a = M.makeBoard({ kind: "fog", seed: 9, players: 4 }), b = M.makeBoard({ kind: "fog", seed: 9, players: 4 });
    ok(same(a.hexes.map((h) => [h.resource, h.number, !!h.lake]), b.hexes.map((h) => [h.resource, h.number, !!h.lake])) && same(a.ports.map((p) => [p.edgeId, p.type]), b.ports.map((p) => [p.edgeId, p.type])), "boards: a seed deals the same board"); }
  for (const n of [2, 5]) { let refused = false; try { M.makeBoard({ kind: "fog", seed: 1, players: n }); } catch (_) { refused = true; } ok(refused, `boards: ${n} players are refused`); }

  // ── 2. the variant ──
  const V = M.VARIANTS.fog;
  ok(V && same(V.players, [3, 4]) && M.winPointsOf(V, { winPoints: 8 }) === 12 && M.winPointsOf(V, { winPoints: 15 }) === 12 && !M.rushOf(V) && (V.bank ?? C.BANK_SIZE) === C.BANK_SIZE, "variant: 3-4 players, 12 points whatever the setting, Classic only, 19 cards a resource");
  ok(same(M.limitsOf(V), { road: 17, settlement: 6, city: 4 }), "variant: 6 settlements / 4 cities / 17 roads", M.limitsOf(V));
  ok(!M.checkVariant("fog", 2).ok && M.checkVariant("fog", 3).ok && M.checkVariant("fog", 4).ok && !M.checkVariant("fog", 5).ok, "variant: checkVariant 3-4");
  ok(M.variantLabel({ board: "fog" }) === "Fog" && M.variantLabel({ board: "fog" }, "nl") === "Mist", "variant: the Past games label is Fog / Mist", [M.variantLabel({ board: "fog" }), M.variantLabel({ board: "fog" }, "nl")]);
  ok(M.winPointsOf("island", { winPoints: 8 }) === 8 && M.rushOf("island") && M.rushOf("double") && same(M.limitsOf("island"), C.PIECE_LIMITS), "variant: the Island and Roar Special keep their answers");

  const L = await import("./golden/lib.mjs");
  const { g, playGame } = L;
  const H = g.constructor.labHelpers;
  const s = H.normalizeSettings({ board: "fog", numBots: 1, mode: "rush", winPoints: 7 });
  ok(s.numBots === 2 && s.mode === "classic" && s.board === "fog", "settings: Fog seats 3 at least and plays Classic", s && { numBots: s.numBots, mode: s.mode });
  ok(H.normalizeSettings({ board: "fog", numBots: 5 }).numBots === 3, "settings: Fog seats 4 at most");

  // ── 3. a dealt game hides the fog ──
  const deal = (seed, n = 4) => { Math.random = L.mulberry32(seed); g.settings = H.normalizeSettings({ ...H.DEFAULT_SETTINGS, board: "fog", numBots: n - 1, map: "balanced" }); g.onboardingHold = true; g.resetGame(); };
  deal(81);
  const F = g.fog, GH = g.geometry.hexes;
  const fogged = GH.filter((h) => h.resource === "fog");
  ok(F && fogged.length === 18 && fogged.every((h) => h.number == null && !h.lake && !BAND.has(h.id)) && GH.filter((h) => BAND.has(h.id)).every((h) => h.resource !== "fog"), "deal: 18 fogged hexes (no number, no lake mark), the band in sight", { n: fogged.length });
  ok(g.winPoints === 12 && g.players.length === 4, "deal: 12 points, 4 players", { wp: g.winPoints });
  const portsIn = g.ports.every((p) => g.geometry.edges[p.edgeId].hexIds.every((id) => BAND.has(id)));
  const nodePorts = g.geometry.nodes.reduce((a, n) => a + n.ports.length, 0);
  ok(F.ports.length === 9 && portsIn && nodePorts === g.ports.length * 2, "deal: only the harbours on the band's coast are on the board and on corners", { shown: g.ports.length, nodePorts });
  { const E = await import("../src/sim/core/engine.js");
    let view = null;
    try { const eng = E.createEngine(g, {}); view = eng.view(0); eng.release(); } catch (e) { view = { err: String(e) }; }
    const vb = view?.board;
    const leak = vb ? vb.hexes.filter((h) => !BAND.has(h.id) && (h.resource !== "fog" || h.number != null)).length : -1;
    ok(vb && leak === 0, "deal: the engine's view of the board shows the fog, not what lies under it", { leak, err: view?.err }); }
  { const spots = g.setupPhase ? g.geometry.nodes.map((n) => n.id).filter((id) => g.canBuildSettlement(g.players[0], id, true)) : null;
    const off = spots ? spots.filter((id) => !g.geometry.nodes[id].adjacentHexes.some((h) => BAND.has(h))).length : -1;
    ok(spots && spots.length > 0 && off === 0, "deal: the set-up's settlements stand on the band", { spots: spots?.length, off }); }

  // ── 4. the reveal ──
  { const P = g.players[1];
    g.setupPhase = false; g.phase = "main";
    // a settlement on a band corner next to the fog, then a road from it that touches a fogged hex
    const N = g.geometry.nodes, E2 = g.geometry.edges;
    const okSpot = (id) => N[id].structure == null && N[id].neighbors.every((x) => N[x].structure == null);
    const start = N.find((n) => okSpot(n.id) && n.adjacentHexes.some((h) => BAND.has(h)) && n.adjacentHexes.every((h) => GH[h].resource !== "fog") && n.neighbors.some((x) => N[x].adjacentHexes.some((h) => GH[h].resource === "fog" && !F.truth[h].l && F.truth[h].r !== "desert")));
    g.placeSettlement(P, start.id, true);
    const bandUntouched = F.n === 0;
    const to = start.neighbors.find((x) => N[x].adjacentHexes.some((h) => GH[h].resource === "fog" && !F.truth[h].l && F.truth[h].r !== "desert"));
    const edge = E2.find((e) => e.nodes.includes(start.id) && e.nodes.includes(to));
    const want = N[to].adjacentHexes.filter((h) => GH[h].resource === "fog");
    const res = want.map((h) => F.truth[h].r).filter((r) => C.RESOURCES.includes(r));
    P.resources = { ...P.resources, wood: P.resources.wood + 1, brick: P.resources.brick + 1 }; g.bank.wood -= 1; g.bank.brick -= 1; // (placeRoad does not pay: the test hands the road over)
    const before = { ...P.resources }, bankBefore = { ...g.bank };
    const events = []; g.events.on("w81r", (e) => { if (e.type === "fogRevealed") events.push(e); });
    const placed = g.placeRoad(P, edge.id);
    g.events.off("w81r");
    const gained = C.RESOURCES.reduce((a, k) => a + (P.resources[k] - before[k]), 0);
    const wantGain = {}; res.forEach((r) => { wantGain[r] = (wantGain[r] || 0) + 1; });
    const gainOk = C.RESOURCES.every((k) => P.resources[k] - before[k] === (wantGain[k] || 0) && bankBefore[k] - g.bank[k] === (wantGain[k] || 0));
    ok(bandUntouched && placed && want.every((h) => GH[h].resource === F.truth[h].r && GH[h].number === F.truth[h].n) && F.n === want.length, "reveal: a road onto a fogged corner lifts the fog from the hexes it touches (a band settlement lifts none)", { want, n: F.n });
    ok(gained === res.length && gainOk && C.RESOURCES.every((k) => g.bank[k] + g.players.reduce((a, p) => a + p.resources[k], 0) === 19), "reveal: one card per land hex revealed, from the bank (the cards add up)", { gained, res, bank: g.bank, bankBefore });
    ok(want.every((h) => F.found[h] === P.id), "reveal: the finder is remembered");
    const EV = await import("../src/sim/core/events.js");
    const logs = events.map((e) => EV.eventText(e, g)).filter(Boolean);
    ok(events.length === want.length && logs.length === want.length && logs.every((t) => /discovered [A-Z][a-z]+ \(\d+\)(: \+1 [A-Z][a-z]+)?\.$/.test(t)) && logs.some((t) => /: \+1/.test(t)), "reveal: the log says who discovered what (with the card)", logs);
    const I = await import("../src/i18n.js");
    I.setLang("nl"); for (let i = 0; i < 100 && I.tr("Wool") === "Wool"; i += 1) await sleep(20); // (the Dutch tables load on demand)
    const nlLines = logs.map((t) => I.tr(t)); I.setLang("en");
    ok(nlLines.every((t) => /ontdekte [A-Z][a-z]+ \(\d+\)(: \+1 [a-z]+)?\.$/.test(t)), "reveal: the log line in Dutch", nlLines);
    ok(["{who} discovered a lake.", "{who} discovered the desert."].length && EV.eventText({ type: "fogRevealed", seat: 1, hex: 0, res: "lake", number: null, bonus: 0 }, g).includes("discovered a lake"), "reveal: a lake has its own line");
    // a second road along the same corner: nothing new, no card
    const e2 = E2.find((e) => e.nodes.includes(to) && e.id !== edge.id && e.owner == null && e.nodes.every((x) => N[x].adjacentHexes.every((h) => GH[h].resource !== "fog")));
    const again = { ...P.resources };
    if (e2) { g.placeRoad(P, e2.id); ok(C.RESOURCES.every((k) => P.resources[k] === again[k]), "reveal: a road in sight reveals nothing, no card"); }
    // the set-up gives no card
    deal(82); g.setupPhase = true;
    const Q = g.players[2], N3 = g.geometry.nodes, H3 = g.geometry.hexes;
    const sNode = N3.find((n) => n.structure == null && n.adjacentHexes.some((h) => BAND.has(h)) && n.adjacentHexes.some((h) => H3[h].resource === "fog" && C.RESOURCES.includes(g.fog.truth[h].r)));
    const qb = { ...Q.resources };
    g.placeSettlement(Q, sNode.id, true);
    ok(g.fog.n > 0 && C.RESOURCES.every((k) => Q.resources[k] === qb[k]), "reveal: a set-up settlement on the band's edge lifts the fog but takes no card", { n: g.fog.n });
    // a desert / lake gives nothing; a harbour shows once its coast is in sight
    deal(83); g.setupPhase = false;
    const R = g.players[0], F4 = g.fog, H4 = g.geometry.hexes;
    const lake = H4.findIndex((h, i) => F4.truth[i].l);
    const rb = { ...R.resources };
    const shown0 = g.ports.length;
    const allNodes = g.geometry.nodes.map((n) => n.id);
    g.fog.rev.forEach((v, i) => {}); // (no-op: readability)
    g.rules.onPlaced(g, R, g.geometry.hexes[lake].nodes, false);
    const lakeOk = H4[lake].lake === true && H4[lake].resource !== "fog";
    const lakeCards = C.RESOURCES.reduce((a, k) => a + R.resources[k] - rb[k], 0);
    const landAround = new Set(g.geometry.hexes[lake].nodes.flatMap((n) => g.geometry.nodes[n].adjacentHexes).filter((h) => h !== lake && C.RESOURCES.includes(F4.truth[h].r)));
    const newlyLand = [...landAround].filter((h) => F4.found[h] === R.id).length;
    ok(lakeOk && lakeCards === newlyLand, "reveal: a lake shows its water and gives no card (only the land around it does)", { lakeCards, newlyLand });
    g.rules.onPlaced(g, R, allNodes, false);
    ok(g.fog.n === 18 && g.ports.length === 9 && g.geometry.nodes.reduce((a, n) => a + n.ports.length, 0) === 18 && shown0 < 9 && same(g.ports.map((p) => p.type).sort(), [...FB.FOG_PORTS].sort()), "reveal: with every hex in sight all 9 harbours show (and sit on their corners)", { shown0, shown: g.ports.length });
    ok(C.RESOURCES.every((k) => g.bank[k] >= 0 && g.bank[k] + g.players.reduce((a, p) => a + p.resources[k], 0) === 19), "reveal: the bank never goes below 0 (no card when it is empty)", g.bank);
  }

  // ── 5. the robber ──
  { deal(84); g.setupPhase = false;
    const legal = g.rules.thiefHexes(g, g.players[0]).map((h) => h.id);
    ok(legal.length > 0 && legal.every((id) => { const h = g.geometry.hexes[id]; return h.resource !== "fog" && !h.lake && id !== g.robberHexId; }), "robber: only revealed land, not where it stands", { n: legal.length });
    g.rules.onPlaced(g, g.players[0], g.geometry.nodes.map((n) => n.id), false);
    const all = g.rules.thiefHexes(g, g.players[0]).map((h) => h.id);
    ok(all.length === 27 && all.every((id) => !g.geometry.hexes[id].lake), "robber: with all in sight, every land hex but its own (27), never a lake", { n: all.length }); }

  // ── 6. hidden information ──
  { const SEATS = ["expert", "master", "superplus", "intermediate"];
    const perturb = (gg) => { // shuffle what lies under the fog: tiles over the fogged hexes, numbers over their land, the hidden harbours' types
      const T0 = gg.fog.truth, U = T0.map((_, i) => i).filter((i) => !gg.fog.rev[i]);
      let x = 7; const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
      const tiles = U.map((i) => ({ r: T0[i].r, l: T0[i].l })), nums = U.map((i) => T0[i].n).filter((n) => n != null);
      for (let k = tiles.length - 1; k > 0; k -= 1) { const j = Math.floor(rnd() * (k + 1)); [tiles[k], tiles[j]] = [tiles[j], tiles[k]]; }
      for (let k = nums.length - 1; k > 0; k -= 1) { const j = Math.floor(rnd() * (k + 1)); [nums[k], nums[j]] = [nums[j], nums[k]]; }
      const t = T0.slice(); let m = 0; U.forEach((i, k) => { t[i] = { r: tiles[k].r, l: tiles[k].l, n: tiles[k].r === "desert" || tiles[k].l ? null : nums[m++] }; });
      gg.fog.truth = t; gg.fog.world = t;
      const hid = gg.fog.ports.map((_, i) => i).filter((i) => !gg.fog.stype[i]), ty = hid.map((i) => gg.fog.ports[i].type).reverse();
      hid.forEach((i, k) => { gg.fog.ports[i].type = ty[k]; gg.fog.wtypes[i] = ty[k]; });
    };
    // the first move that touches a hex outside the band is the first reveal (everything outside it starts under the fog)
    const firstTouch = (log) => { const G = g.geometry; return log.findIndex((m) => { const [, k, x] = m.split(" "); const nodes = k === "set" ? [+x] : k === "road" ? G.edges[+x].nodes : []; return nodes.some((n) => G.nodes[n].adjacentHexes.some((h) => !BAND.has(h))); }); };
    const firstMoves = (shuffle, seed, seats) => {
      g.resetGame = function () { Object.getPrototypeOf(this).resetGame.call(this); if (this.fog && shuffle) perturb(this); };
      try { const r = playGame({ id: "fog-hide", seed, seats, board: "fog", map: "balanced", stopTurn: 1 }); return { log: r.log, cut: firstTouch(r.log) }; }
      finally { delete g.resetGame; }
    };
    let bad = [], n = 0;
    for (const seats of [SEATS, ["superplus", "grandmaster", "expert", "builder"], ["shark", "trader", "simple", "master"]]) for (const seed of [4242, 4243, 4244, 4245]) {
      const a = firstMoves(false, seed, seats), b = firstMoves(true, seed, seats);
      let k = 0; while (k < a.log.length && k < b.log.length && a.log[k] === b.log[k]) k += 1;
      n += 1; if (!(a.cut >= 0 && k > a.cut)) bad.push({ seed, seats: seats.join(), sameMoves: k, firstReveal: a.cut, diff: [a.log[k], b.log[k]] });
    }
    ok(!bad.length, `hidden: ${n} set-ups (rule and search bots) play the same moves, up to and including the first reveal, whatever lies under the fog`, bad); }
  { deal(85); g.setupPhase = false;
    const before = JSON.stringify(g.geometry.hexes.map((h) => [h.resource, h.number, !!h.lake])), ports0 = JSON.stringify(g.ports);
    const MC = await import("../src/sim/mc/determinize.js");
    const snap = g.rules.snapState(g);
    const rng = (() => { let x = 5; return () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x80000000); })();
    try { (MC.determinize || MC.default)?.(g, g.players[0], rng); } catch (_) { g.rules.determinizeHidden(g, rng); }
    if (g.fog.world === g.fog.truth) g.rules.determinizeHidden(g, rng);
    const sampled = g.fog.world !== g.fog.truth;
    g.rules.onPlaced(g, g.players[0], g.geometry.nodes.map((n) => n.id), false);
    const diff = g.geometry.hexes.filter((h, i) => h.resource !== g.fog.truth[i].r || h.number !== g.fog.truth[i].n).length;
    g.rules.restoreState(g, snap);
    const back = JSON.stringify(g.geometry.hexes.map((h) => [h.resource, h.number, !!h.lake])) === before && JSON.stringify(g.ports) === ports0 && g.fog.world === g.fog.truth && g.fog.n === 0;
    ok(sampled && diff > 0 && back, "hidden: the search's rollouts reveal a sampled world (not the truth), the snapshot puts the fog and the truth back", { sampled, diff, back }); }

  // ── 7. determinism, the save, the win ──
  { const a = playGame({ id: "fog-det", seed: 77, seats: ["expert", "intermediate", "superplus"], board: "fog", map: "random", stopTurn: 60 });
    const b = playGame({ id: "fog-det", seed: 77, seats: ["expert", "intermediate", "superplus"], board: "fog", map: "random", stopTurn: 60 });
    ok(a.movesHash === b.movesHash && a.stateHash === b.stateHash && a.winner === b.winner, "determinism: the same seed plays the same game", [a.movesHash, b.movesHash, a.turns]); }
  { playGame({ id: "fog-save", seed: 31, seats: ["expert", "expert", "expert", "expert"], board: "fog", map: "balanced", stopTurn: 8 });
    const st = JSON.parse(JSON.stringify(g.serializeState()));
    const look = () => ({ hexes: g.geometry.hexes.map((h) => [h.resource, h.number, !!h.lake]), ports: g.ports.map((p) => [p.edgeId, p.type]), nodePorts: g.geometry.nodes.map((n) => n.ports.join()), rev: [...g.fog.rev], found: [...g.fog.found], truth: g.fog.truth });
    const a = look();
    g.settings = H.normalizeSettings({ ...H.DEFAULT_SETTINGS, board: "island", numBots: 3 }); g.resetGame();
    const loaded = g.loadFromStorage(st);
    const b = g.fog ? look() : null;
    ok(loaded !== false && b && same(a, b) && g.variant?.id === "fog" && g.winPoints === 12 && a.rev.reduce((x, y) => x + y, 0) > 12, "save: a game under the fog comes back (what is revealed, by whom, the truth, the harbours in sight)", { loaded, v: g.variant?.id });
    if (b) { const n0 = g.fog.n; g.rules.onPlaced(g, g.players[0], g.geometry.nodes.map((n) => n.id), false); ok(g.geometry.hexes.every((h, i) => h.resource === g.fog.truth[i].r) && g.fog.n > n0, "save: the loaded game reveals from the saved truth"); } }
  { deal(86); g.setupPhase = false; g.phase = "main";
    const P = g.players[0]; g.currentPlayerIndex = 0;
    const vp = (n) => { Object.defineProperty(P, "victoryPoints", { value: n, configurable: true, writable: true }); };
    let won11 = false, won12 = false;
    try { vp(11); g.winner = null; g.checkForWinner(P); won11 = !!g.winner; vp(12); g.checkForWinner(P); won12 = !!g.winner; } catch (e) { won12 = "ERR " + e.message; }
    ok(!won11 && won12 === true, "win: 11 points is not enough, 12 wins", { won11, won12 });
    delete P.victoryPoints; g.winner = null; }
}

async function bots() {
  const L = await import("./golden/lib.mjs");
  const C = await import("../src/sim/core/constants.js");
  const { g, playGame } = L;
  const N = +process.env.GAMES || 100;
  const POOL = ["expert", "intermediate", "superplus", "simple", "trader", "builder", "shark", "beginner", "expert", "superplus"];
  const wins = {}, seatWins = { 3: [0, 0, 0], 4: [0, 0, 0, 0] }, turns = { 3: [], 4: [] }, problems = [];
  let reveals = 0, bonus = 0, ports = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i += 1) {
    const n = i % 2 ? 4 : 3;
    const seats = Array.from({ length: n }, () => POOL[Math.floor(i / 2) % POOL.length]); // the same bot in every seat: the wins by seat measure the seat
    let r = null, err = null, cards = 0, rev0 = null;
    try { r = playGame({ id: "fog-bots", seed: 5000 + i, seats, board: "fog", map: i % 3 ? "balanced" : "random", stopTurn: 400, onStart: (gg) => { rev0 = gg.fog.rev.slice(); } }); }
    catch (e) { err = String(e.stack || e).split("\n").slice(0, 3).join(" | "); }
    if (r && rev0) cards = g.fog.truth.filter((t, h) => g.fog.rev[h] && !rev0[h] && C.RESOURCES.includes(t.r)).length; // land revealed after the set-up: one card each (while the bank has one)
    if (err || !r || r.winner == null || r.vp[r.winner] < 12) { problems.push({ i, seats, err, turns: r?.turns, vp: r?.vp }); continue; }
    const P = g.players, lim = P.every((p) => p.settlements.size <= 6 && p.cities.size <= 4 && p.roads.size <= 17);
    const sum = C.RESOURCES.every((k) => g.bank[k] + P.reduce((a, p) => a + p.resources[k], 0) === 19);
    if (!lim || !sum) problems.push({ i, lim, sum });
    seatWins[n][r.winner] += 1; turns[n].push(r.turns);
    wins[seats[r.winner]] = (wins[seats[r.winner]] || 0) + 1;
    reveals += g.fog.n; bonus += cards; ports += g.ports.length;
  }
  const avg = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : "-");
  const done = turns[3].length + turns[4].length;
  console.log(`BOTS ${done}/${N} finished in ${((Date.now() - t0) / 1000).toFixed(0)} s; avg rounds 3p ${avg(turns[3])} (min ${Math.min(...turns[3])}, max ${Math.max(...turns[3])}), 4p ${avg(turns[4])} (min ${Math.min(...turns[4])}, max ${Math.max(...turns[4])})`);
  console.log(`BOTS wins by seat: 3p ${JSON.stringify(seatWins[3])}  4p ${JSON.stringify(seatWins[4])}; by bot ${JSON.stringify(wins)}`);
  console.log(`BOTS per game: ${(reveals / Math.max(1, done)).toFixed(1)} of 18 fogged hexes revealed, ${(bonus / Math.max(1, done)).toFixed(1)} land hexes discovered after the set-up (a card each), ${(ports / Math.max(1, done)).toFixed(1)} of 9 harbours in sight at the end`);
  ok(!problems.length, `bots: ${N} bot-only games (3 and 4 players) finish at 12+, pieces within limits, the cards add up`, problems.slice(0, 5));
}

async function browser() {
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const b = await chromium.launch();
  for (const [w, h, lang, pal] of [[360, 780, "nl", "light"], [412, 915, "en", "night"]]) {
    const tag = `${w} ${lang}`;
    const page0 = await T.newPage(b, { seed: 81, speed: 25, palette: pal, viewport: { width: w, height: h }, port });
    const { page } = page0;
    const G = (f, a) => page.evaluate(f, a);
    const shot = async (f) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); } };
    if (lang === "nl") { await G(() => { localStorage.setItem("colonist_lang", "nl"); sessionStorage.setItem("keep", "1"); }); await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(400); }
    const NAME = lang === "nl" ? "Mist" : "Fog";
    // ── Home ──
    const card = page.locator('.hm-quick [data-q="board:fog"]');
    await card.scrollIntoViewIfNeeded().catch(() => {});
    ok(await card.count() === 1 && (await card.innerText()).includes(NAME), `${tag} Home: the "${NAME}" card`, await card.innerText().catch(() => ""));
    await card.tap(); await sleep(300);
    const st = await G(() => JSON.parse(localStorage.getItem("colonist_last_settings") || "null"));
    ok(st?.board === "fog" && st.mode === "classic", `${tag} Home: Fog saved, Classic`, st && { board: st.board, mode: st.mode });
    const q = await G(() => ({ rush: document.querySelector('[data-q="mode:rush"]')?.disabled, p2: document.querySelector('[data-q="players:2"]')?.disabled, p5: document.querySelector('[data-q="players:5"]')?.disabled,
      note: [...document.querySelectorAll(".hm-fognote")].filter((e) => !e.hidden && e.offsetParent).map((e) => e.textContent).join(" "), sx: document.documentElement.scrollWidth - innerWidth }));
    const want = lang === "nl" ? /Ontdek het eiland: een deel ligt onder de mist/ : /Explore the island: part of it lies under the fog/;
    ok(want.test(q.note) && q.sx <= 1, `${tag} Home: the line under the players, no sideways scroll`, q);
    ok(q.p2 !== false && q.p5 !== false, `${tag} Home: 2 and 5 players are off for Fog`, q);
    await page.locator('.hm-quick [data-q="board:fog"]').scrollIntoViewIfNeeded().catch(() => {});
    await shot(`picker-${w}-${lang}.png`);
    // ── a game ──
    await page.locator("[data-home=start]").tap();
    await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
    await sleep(1200);
    const info = await G(() => { const g = window.__colonistGame; return { board: g.settings.board, n: g.geometry.hexes.length, fog: g.geometry.hexes.filter((x) => x.resource === "fog").length, ports: g.ports.length, wp: g.winPoints, players: g.players.length }; });
    ok(info.board === "fog" && info.n === 30 && info.fog >= 14 && info.ports < 9 && info.wp === 12, `${tag} game: Fog is dealt, the fog covers the outside`, info);
    await G(() => window.__colonistGame.fitView()); await sleep(300);
    const fit = await G(() => { const g = window.__colonistGame, v = g.view, cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth;
      const hs = g.geometry.hexes.map((x) => ({ x: (x.center.x * v.scale + v.offsetX) * k, y: (x.center.y * v.scale + v.offsetY) * k })), r = g.geometry.hexSize * v.scale * k;
      return { l: Math.min(...hs.map((p) => p.x)) - r, r: Math.max(...hs.map((p) => p.x)) + r, t: Math.min(...hs.map((p) => p.y)) - r, b: Math.max(...hs.map((p) => p.y)) + r, w: cv.width, h: cv.height,
        corner: r, cornerMax: g.geometry.hexSize * g._maxScale() * k, sx: document.documentElement.scrollWidth - innerWidth }; });
    ok(fit.l >= -2 && fit.r <= fit.w + 2 && fit.t >= -2 && fit.b <= fit.h + 2 && fit.sx <= 1, `${tag} game: the whole island is on screen at Fit, no sideways scroll`, fit);
    ok(fit.cornerMax >= 40, `${tag} game: corners at least 40 px apart at full zoom (${fit.corner.toFixed(1)} px at Fit)`, fit);
    await shot(`start-${w}-${lang}.png`);
    // a few rounds; catch a reveal animation on the way
    await G(T.humanStepFn);
    await G(() => { const g = window.__colonistGame; window.__revealSeen = 0; const R = g.boardRenderer; if (!R) return; const push = R.anims.push.bind(R.anims); const watch = () => { if (R.anims.__w) return; const a = R.anims; const p = a.push; a.push = function (...x) { x.forEach((y) => { if (y && y.kind === "reveal") window.__revealSeen += 1; }); return p.apply(this, x); }; a.__w = 1; }; watch(); setInterval(watch, 50); });
    let shotReveal = false, t0 = Date.now();
    for (let i = 0; i < 3000 && Date.now() - t0 < 240000; i += 1) {
      const r = await G(() => window.__humanStep());
      if (!shotReveal && await G(() => { const R = window.__colonistGame.boardRenderer; return !!R && R.anims.some((a) => a.kind === "reveal" && performance.now() - a.start < 700); })) { shotReveal = true; await sleep(250); await shot(`reveal-${w}-${lang}.png`); }
      if (r === "over") break;
      if (await G(() => !window.__colonistGame.setupPhase && window.__colonistGame.turn >= 7)) break;
      await sleep(r === "wait" ? 40 : 15);
    }
    await sleep(600);
    await shot(`mid-${w}-${lang}.png`);
    const mid = await G(() => { const g = window.__colonistGame; return { turn: g.turn, fog: g.geometry.hexes.filter((x) => x.resource === "fog").length, seen: window.__revealSeen, rows: [...document.querySelectorAll(".jrow .t, .log-entry, .jrow")].map((e) => e.textContent).filter((t) => /ontdekte|discovered/i.test(t)).slice(-3), logs: g.logEntries.filter((e) => /discovered/.test(e.text)).length, sx: document.documentElement.scrollWidth - innerWidth }; });
    ok(mid.fog < info.fog && mid.logs > 0 && mid.sx <= 1, `${tag} game: after ${mid.turn} rounds ${info.fog - mid.fog} hexes revealed, logged`, mid);
    ok(mid.seen > 0 || shotReveal, `${tag} game: the reveal animation ran`, { seen: mid.seen, shotReveal });
    const lineLang = await G(async () => { const g = window.__colonistGame; const I = await import("/src/i18n.js"); return g.logEntries.filter((x) => /discovered/.test(x.text)).map((x) => I.tr(x.text)).slice(-3); });
    ok(lineLang.length > 0 && lineLang.every((t) => (lang === "nl" ? /ontdekte|ontdekt/ : /discovered/).test(t)), `${tag} game: the discovery lines in ${lang}`, lineLang);
    const errs = page0.errors.filter((e) => !/azurewebsites\.net|net::ERR_FAILED/.test(e));
    ok(!errs.length, `${tag}: no page errors`, errs.slice(0, 3));
    await page0.ctx.close();
  }
  await b.close();
}

(async () => {
  const only = process.env.ONLY;
  if (!only || only === "headless") await headless();
  if (!only || only === "bots") await bots();
  if (!only || only === "browser") await browser();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
