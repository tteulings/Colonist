// v2.0.40 W1: unit tests of the win-chance estimator W (src/sim/mc/w.js) through the package entry. Node, headless engine.
//   node tests/w2040.mjs            (exit 1 on any failure; prints ms per playout)
// Variants: (10) covers classic 3/4/5/6 seats, a 12-point game, Lake, Isthmus, Random shape, Seafarers 3/4 and Random Seafarers 3/4.
// Positions: calib199 s1 (classic, random layout), tests/fixtures/board2010 sea (Seafarers), shape (Random shape) and six (5-6 player island),
// plus fresh boards from newGame (random sea board "randsea", Random shape) at seed 5.
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const { bootCore } = await import(U("src/sim/node.js"));
const S = await import(U("src/sim/index.js"));
const { unpackRecs } = await import(U("src/review/pack.js"));
const { W_MC, W_ID, wHere, wAt, wDiff, wPack, wUnpack, wCount, loadForW, sampleHidden, outcome, setPolicy, capture, reinstate, mulberry32, hash32, newGame, loadPosition } = S;

let fails = 0, plays = 0, playMs = 0;
const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x !== "" ? "  (" + x + ")" : ""}`); if (!ok) fails++; };
const tally = (r) => { plays += r.F; playMs += r.ms; return r; };
const f2 = (a) => a.map((x) => x.toFixed(2)).join(" ");
const g = bootCore();

const calib = (f) => { const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "tests/evals/calib199", f)))); return { E, recs: unpackRecs(E.rv.recs), base: E.rv.base }; };
const fixture = (f) => { const E = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/board2010", f + ".json"))); return { E, recs: unpackRecs(E.rv.recs), base: E.rv.base }; };
const C1 = calib("s1-beginner+simple+intermediate-learner-p10.json.gz"), SEA = fixture("sea"), SHAPE = fixture("shape"), SIX = fixture("six");
/** a fresh board from newGame (set-up not started), loaded as a position */
const fresh = (board, seed) => {
  const keep = Math.random, e = newGame(g, { seats: 4, seed, board }); const st = g.serializeState(); e.release(); Math.random = keep;
  return () => { loadPosition(g, { state: st, seat: 0 }); setPolicy(g, null); return g; };
};
const occupied = (p) => p.settlements.size + p.cities.size;
/** a collector that checks the set-up at the first turn end of every future */
const setupCheck = () => { const c = { bad: 0, seen: 0, first: true, begin() { c.first = true; }, hook() { if (!c.first) return; c.first = false; c.seen++; if (g.setupPhase || g.players.some((p) => occupied(p) < 2)) c.bad++; }, add() {} }; return c; };
/** a collector that hashes the position after every turn end of every future */
const fpState = (gg) => JSON.stringify([gg.turn, gg.currentPlayerIndex, gg.robberHexId, gg.devDeck, gg.bank, gg.longestRoadHolder, gg.largestArmyHolder, gg.sea ? [gg.sea.pirateHexId, [...gg.sea.moved]] : null,
  gg.players.map((p) => [p.resources, p.devCards, p.newDevCards, p.victoryPoints, p.knightsPlayed, [...p.settlements], [...p.cities], [...p.roads], p.ships ? [...p.ships] : null])]);
const hasher = () => { const c = { all: [], h: [], begin() { c.h = []; }, hook() { c.h.push(hash32(fpState(g))); }, add(b, j, gg, v) { c.all.push(v.indexOf(1) + ":" + hash32(c.h.join(","))); } }; return c; };

console.log("W_ID", W_ID, JSON.stringify(W_MC));

// (1) a finished game: the exact one-hot, SE 0, no futures
{
  loadPosition(g, { state: C1.E.state, seat: 0 });
  const r = wHere(g), w = C1.E.calib?.winner ?? g.winner?.id;
  check(!!g.winner && r.F === 0 && r.v.every((x, q) => x === (q === w ? 1 : 0)) && r.se.every((x) => x === 0), "(1) finished game: exact one-hot, SE 0", `winner ${w}, v ${r.v}`);
}

// (2) the empty board: set-up finished by the policies in every future (2 pieces per seat before the first turn end), SE > 0. Classic, Seafarers,
//     Random shape, the 5-6 player island and a random sea board / Random shape from newGame.
{
  const cases = [["calib s1 rec 0", () => loadForW(g, C1.base, C1.recs[0])], ["Seafarers rec 0", () => loadForW(g, SEA.base, SEA.recs[0])], ["Random shape rec 0", () => loadForW(g, SHAPE.base, SHAPE.recs[0])],
    ["6-player island rec 0", () => loadForW(g, SIX.base, SIX.recs[0])], ["random sea board (newGame randsea seed 5)", fresh("randsea", 5)], ["Random shape (newGame shape seed 5)", fresh("shape", 5)]];
  for (const [name, load] of cases) {
    load(); const wasSetup = g.setupPhase, c = setupCheck(), r = tally(wHere(g, { F: 8, collect: [c] }));
    // SE > 0 is required on the classic board (the spec's case); in the Seafarers fixture the person's seat (played by the Expert) wins every
    // future against beginner / simple / intermediate bots (measured 16/16, a 14-point win each), so its SE is a true 0 there
    const seOk = name.startsWith("calib") ? Math.max(...r.se) > 0 : true;
    check(wasSetup && c.seen === 8 && c.bad === 0 && seOk && r.capped === 0 && Math.abs(r.v.reduce((a, b) => a + b, 0) - 1) < 1e-9 && g.setupPhase,
      `(2) ${name}: set-up finished in every future, played to the end${name.startsWith("calib") ? ", SE > 0" : ""}, position kept`, `v ${f2(r.v)}, ${(r.ms / r.F).toFixed(1)} ms/playout, ${(r.te.reduce((a, b) => a + b, 0) / r.F).toFixed(0)} turn ends`);
  }
}

// (3) determinism (adaptive path): the same position twice gives the same W, futures and F; (4) CRN: wDiff of a position with itself is 0
{
  const rec = C1.recs[60], a = tally(wAt(g, C1.base, rec)), b = tally(wAt(g, C1.base, rec));
  check(wPack(a) === wPack(b) && a.F === b.F && a.v.every((x, q) => x === b.v[q]), "(3) determinism: same position twice -> identical W", `F ${a.F}, ${wPack(a).slice(0, 24)}...`);
  const d = wDiff(a, b);
  check(d.F === a.F && d.d.every((x) => x === 0) && d.se.every((x) => x === 0), "(4) CRN: wDiff(position, itself) = 0, SE 0");
  const u = wUnpack(wPack(a), a.v.length);
  check(u.length === a.F && wCount(wPack(a)) === a.F && u.every((w, j) => w.every((x, q) => Math.abs(x - a.W[j][q]) <= 1e-9)), "    packing: wUnpack(wPack(r)) = r.W (a winner digit per future; v2.0.41 cv: + its corrections)");
}

// (5) hidden information: the sampler W uses re-deals a non-acting seat's hand from the public tracker (hand size kept); with an uncertain
//     tracker the true hand is not reproduced in every future
{
  let found = null;
  for (let i = 40; i < C1.recs.length && !found; i += 3) {
    const rec = C1.recs[i]; if (!rec.trk) continue;
    loadForW(g, C1.base, rec);
    const q = g.players.find((p) => p.id !== rec.pid && Object.values(p.resources).reduce((a, b) => a + b, 0) >= 3); if (q) found = { i, q: q.id };
  }
  const rec = C1.recs[found.i]; loadForW(g, C1.base, rec);
  const world = capture(g), p = g.players[found.q], truth = JSON.stringify(p.resources), size = Object.values(p.resources).reduce((a, b) => a + b, 0);
  let same = 0, sizeOk = 0; const K = 24;
  for (let j = 0; j < K; j++) { reinstate(g, world); sampleHidden(g, mulberry32(1000 + j)); if (JSON.stringify(p.resources) === truth) same++; if (Object.values(p.resources).reduce((a, b) => a + b, 0) === size) sizeOk++; }
  reinstate(g, world);
  check(same < K && sizeOk === K, "(5) hidden info: a non-acting seat's hand is sampled from the tracker (size kept, not always the true hand)", `rec ${found.i} seat ${found.q}, true hand in ${same}/${K}`);
}

// (6) the turn cap: a stalled position (nobody can reach the win) ends at the cap, the points leader scored
{
  loadForW(g, C1.base, C1.recs[80]); g.settings.winPoints = 99;
  let lead = 0; const col = { add(b, j, gg, v) { const top = Math.max(...gg.players.map((p) => p.victoryPoints)); const w = gg.players.find((p) => p.victoryPoints === top).id; if (v[w] === 1 && v.reduce((a, x) => a + x, 0) === 1) lead++; } };
  const r = tally(wHere(g, { F: 4, turnCap: 3, cv: false, collect: [col] })); // (v2.0.41: the plain scores, the leader's 1)
  check(r.capped === 4 && lead === 4 && r.te.every((t) => t === 3 * g.players.length), "(6) turn cap: every future stops at turnCap rounds, the leader wins", `capped ${r.capped}, te ${r.te}`);
  g.settings.winPoints = 10;
}

// (7) precision: SE <= seMax, or the Neyman target, or the cap, on 5 calib positions + Seafarers and Random shape positions; F in [min, cap], whole batches
{
  const pos = [[C1, 0.1], [C1, 0.3], [C1, 0.5], [C1, 0.7], [C1, 0.9], [SEA, 0.5], [SHAPE, 0.5]];
  for (const [G, fr] of pos) {
    const i = Math.floor(fr * G.recs.length), r = tally(wAt(g, G.base, G.recs[i])), mx = Math.max(...r.se);
    const target = S.neymanTarget(r.W.slice(0, r.F), r.te.slice(0, r.F), W_MC), okF = r.F >= W_MC.min && r.F <= W_MC.cap && (r.F - W_MC.min) % W_MC.batch === 0;
    check(okF && (mx <= W_MC.seMax || r.F === W_MC.cap || r.F >= target), `(7) adaptive N at ${G === C1 ? "calib s1" : G === SEA ? "Seafarers" : "Random shape"} rec ${i}`,
      `F ${r.F}, max SE ${(100 * mx).toFixed(1)} gp, Neyman target ${target}, v ${f2(r.v)}, ${(r.ms / r.F).toFixed(1)} ms/playout`);
  }
}

// (9) the two speedups are decision-identical: every turn end hashed, with (memo, stats off) vs without (no memo, stats on); classic and Seafarers
{
  for (const [name, G, i] of [["calib s1", C1, 50], ["Seafarers", SEA, 120], ["6-player island", SIX, 40]]) {
    const A = hasher(), B = hasher();
    tally(wAt(g, G.base, G.recs[i], { F: 4, collect: [A] })); tally(wAt(g, G.base, G.recs[i], { F: 4, memo: false, stats: true, collect: [B] }));
    check(A.all.length === 4 && A.all.join() === B.all.join(), `(9) speedups decision-identical (${name} rec ${i}, every turn end hashed)`, A.all.join(" "));
  }
}

// (10) every variant and player count, fresh from newGame (set-up open) and mid-game (the set-up finished and 5 rounds played by the bots, then
//      saved and loaded as a position): set-up finished in every future, every future played to a real win (none at the turn cap) with the
//      winner at or above the game's own target (g.winPoints: 14 on Seafarers boards, the settings' winPoints otherwise; one classic case at 12),
//      v over n seats, packing of up to 6 seats
{
  const variants = [["classic 3 seats", { seats: 3 }], ["classic 4 seats", { seats: 4 }], ["classic 5 seats (5-6 island)", { seats: 5 }], ["classic 6 seats (5-6 island)", { seats: 6 }],
    ["classic 4 seats, 12 points", { seats: 4, winPoints: 12 }], ["map Lake 4 seats", { seats: 4, board: "lake" }], ["map Isthmus 3 seats", { seats: 3, board: "isthmus" }],
    ["Random shape 4 seats", { seats: 4, board: "shape" }], ["Seafarers 3 seats", { seats: 3, board: "seafarers" }], ["Seafarers 4 seats", { seats: 4, board: "seafarers" }],
    ["Random Seafarers 4 seats", { seats: 4, board: "randsea" }], ["Random Seafarers 3 seats", { seats: 3, board: "randsea" }]];
  for (const [name, spec] of variants) {
    const keep = Math.random; let st0, err = null;
    try { const e = newGame(g, { ...spec, seed: 21 }); st0 = g.serializeState(); e.release(); } catch (x) { err = x; } finally { Math.random = keep; }
    if (err) { check(false, `(10) ${name}: newGame`, String(err && err.stack || err).split("\n").slice(0, 3).join(" | ")); continue; }
    const load = (st) => { loadPosition(g, { state: st, seat: 0 }); setPolicy(g, null); return g; };
    // the mid-game position: finish the set-up and play 5 rounds on the loaded fresh board, then save it
    load(st0); const n = g.players.length;
    S.rollFuture(g, { rng: mulberry32(77), dice: mulberry32(78), turns: 5 * n, start: (gg, r) => S.finishSetup(gg, r), determinize: false });
    const mid = g.serializeState(), midOpen = !g.winner && !g.setupPhase;
    for (const [phase, st] of [["fresh", st0], ["mid-game", mid]]) {
      try {
        load(st);
        const target = g.winPoints, want = g.sea ? 14 : spec.winPoints || 10, wasSetup = g.setupPhase, c = setupCheck();
        let won = 0, low = 0; const top = { add(b, j, gg) { if (gg.winner) { won++; if (gg.winner.victoryPoints < gg.winPoints) low++; } } };
        const r = tally(wHere(g, { F: 6, collect: phase === "fresh" ? [c, top] : [top] })), pk = wPack(r), u = wUnpack(pk, n);
        const ok = g.players.length === spec.seats && target === want && r.v.length === n && r.capped === 0 && won === 6 && low === 0 && Math.abs(r.v.reduce((a, b) => a + b, 0) - 1) < 1e-9 &&
          wCount(pk) === 6 && r.y.every((c) => c >= 0 && c < n) && u.every((w, j) => w.every((x, q) => Math.abs(x - r.W[j][q]) <= 1e-9)) && r.v.every((x) => x >= 0 && x <= 1) &&
          (phase === "fresh" ? wasSetup && c.seen === 6 && c.bad === 0 : midOpen);
        check(ok, `(10) ${name}, ${phase}: ${n} seats, target ${target}, set-up finished, played to a win >= target in every future, packing`,
          `v ${f2(r.v)}, winners ${pk}, ${(r.ms / r.F).toFixed(1)} ms/playout, ${(r.te.reduce((a, b) => a + b, 0) / r.F).toFixed(0)} turn ends, won ${won}/6, below target ${low}`);
      } catch (x) { check(false, `(10) ${name}, ${phase}: W threw`, String(x && x.stack || x).split("\n").slice(0, 4).join(" | ")); }
    }
  }
}

// (8) timing
console.log(`(8) timing: ${plays} playouts, ${(playMs / Math.max(1, plays)).toFixed(2)} ms/playout (mixed positions, incl. set-up and Seafarers)`);
console.log(fails ? `W2040 FAIL (${fails})` : "W2040 ALL PASS");
process.exit(fails ? 1 : 0);
