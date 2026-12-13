// v1.03 Game review: one recorded decision, checked by the Master's Monte Carlo search (src/master/search.js
// agent.evaluate). The move that was played races the moves the Master would consider on the same random
// futures (the hidden cards re-dealt and the dice fixed the same way for every move, 14 turns of normal bot
// play, scored as a win chance). Loss = max(0, win%(best) − win%(played)), the best taken over the moves
// still in the race at the end, less one standard error of its paired gap (the best of several noisy
// estimates is otherwise biased upward). Accuracy per decision is chess.com-style on that loss in
// percentage points, and the game's accuracy is the mean over the decisions that were a real choice
// (development-card buys and plays are scored since the 14-turn look-ahead sees them, see SCORED_KINDS).
// Forced (nothing else to compare) and trivial (every move within TRIVIAL of the played one) decisions
// are left out. Player trades, discards and turn starts are not searched (the Master doesn't either).
import { makeMaster, shipMoveLabel } from "../bots/search.js";
import { explain } from "./why.js";
import { attribute } from "./why-mc.js";
import { checkpoints } from "../bots/trace.js";
import { aimPack } from "../bots/aims.js";
import { BOT_BANDS } from "./bands.js";
import { searchStrategy } from "../core/load.js";
import { FMT, LIMITS, SETUP_LIMITS, GREAT, BEST_LEAD, CLASSES, TRIVIAL as TRIV, TRIVIAL_Z, SE_SHRINK as SHRINK, clsOf, markOfCls, vcOf, derive, gpOf, avgLost, rescoreResult, unknownRateLabel, liftSameStep, limitsFor, moreAsk } from "./score.js";
export { vcOf, seOf, VERDICTS, SEVERE, WORSE, FMT, LIMITS, SETUP_LIMITS, GREAT, BEST_LEAD, CLASSES, clsOf, markOfCls, gpOf, tradeShow, decide, totals } from "./score.js";

// v1.03 review engines: the ONE place where the depth of the Game review is chosen. After the game there is
// time, so each decision gets a deeper search than a Master move. `sec`: CPU seconds of one decision in one request on a desktop core
// (w47: the fixture game post199/r1, 10 decisions a seat, the kinds interleaved), a record of the engine's cost, NOT a time estimate:
// every time the app shows comes from src/review/eta.js (this device's measured rate; its defaults rest on a phone's run). `bands`: the bots' accuracy measured with that
// engine (src/review-game.js shows them only as an average over 5+ games).
//   full  1000 rollouts, 14-turn look-ahead (18 in set-up). As a playing seat (rel89 harness, paired):
//         +12.5 ± 12.7 pp over Master-100 vs 3 Experts; loss SD between two runs 0.85 pp (Master-100: 3.3).
//   b     300 rollouts, 12-turn look-ahead (16 in set-up): the lighter option, not yet measured.
//   m100  the Master's own budget (100 rollouts, 8 turns): the v1.03 first calibration.
export const REVIEW_ENGINES = {
  // calibrated (seat 0 at each level vs 3 Intermediate, 16 games per level, mean per game ± SE; the per-game
  // SD is 4–17, highest for the weak bots): Simple 78.3 ± 4.3, Beginner 82.1 ± 3.1, Intermediate 87.5 ± 1.9,
  // Expert 88.1 ± 1.4, Master-100 90.6 ± 1.0. In order with every decision kind scored, dev cards included
  // (the 14-turn look-ahead sees them; with the 8-turn m100 engine they had to be left out).
  // eng-124 (study-124): Monte Carlo with the boosted-tree leaf "gbm" (src/master/leaf-gbm.js). Against played-out truth (301
  // positions, 625 futures per move to the end) MC gbm 100 futures x 14 turns: MAE 5.3 win-% points, same best move 69 % (fit leaf
  // 1000 x 14: 5.9, 63 %; the old full engine is close to fit 250-1000 x 14). nPer: futures per move on average (budget = nPer x
  // number of moves, successive halving as before), so a decision with many moves gets more. Formula v5 (ACC.ver): a result
  // judged by the old leaf ("fit") is provisional and gets Re-check (needsFull / reviewStatus.stale).
  // v1.42 a fixed budget on every device (the user's rule: depth, never a time cap; the lanes only make it faster): 100 futures a move,
  // 20 turns (24 in set-up), the look-ahead v1.40 measured best for its cost (ANALYSIS_BOOST had it on several lanes only)
  // w41 steady grades: 60 futures a move in the race (was 100), then 25 more at a time for the best move and the played move while the
  // loss sits within 1 se of a class limit (score.js moreAsk; up to 300 futures; at most steady.per x moves extra, a cap counted in
  // rollouts, never in time); "no real choice" only when sure (score.js TRIVIAL_Z). Measured on 443 decisions x 3 search seeds against a
  // reference of 8x the futures (scratchpad w41g): decisions that flip between scored and not 16.0 % -> 4.3 %, class changes 49.7 % ->
  // 37.2 % (two classes or more apart: 8.5 % -> 4.7 %), the same class as the reference 61.8 % -> 67.9 %, a class that contradicts it
  // 7.1 % -> 4.6 %; rollouts 0.83x over all decisions, 0.96x over the real choices (the bench's review proxy).
  full: { budget: { nPer: 60, timeMs: 0, depth: 20, setupDepth: 24, leaf: "gbm" }, steady: { z: 1, batch: 25, nMax: 300, per: 150 }, trivialZ: TRIVIAL_Z, sec: 0.63, k: 0.10, trivial: 0.02, scored: ["setup", "build", "bank", "buy", "play", "robber", "end", "shipmove"], // eng-130 shipmove: Seafarers
    // v1.16: k 0.10 (stricter curve, was 0.06) and Best = any move under 1 point. Bands: every preset's own moves scored like a
    // human's (the seat plays on as Expert), the same 300 positions as v1.21, now with the gbm leaf (eng-124). [name, accuracy, SE]
    bands: BOT_BANDS },
  b: { budget: { n: 300, timeMs: 6000, depth: 12, setupDepth: 16 }, sec: 2, bands: null },
  // v1.42 the review models the person picks (REVIEW_MODELS): "direct" (Quick) is the gbm model straight on the position after each move,
  // no futures played (2 per move only for the hidden cards); "deep" (Deep) is more futures and a longer look-ahead than "full"
  // (Standard). Measured against played-out truth (scratchpad rerev142/tests/rv-model.mjs on eng130's rv-var truth, 75 decisions, 300
  // futures a move to the end): best move found (truth gap > 2 pp) Quick 46 %, Standard 57 %, Deep 59 %; loss MAE 3.36 / 3.06 / 3.00 pp
  // (Deep - Standard -0.06 [-0.25, +0.15]); r(loss) 0.68 / 0.73 / 0.78; time 6 ms / 5.9 s / 15.8 s a decision (Deep 2.7x) with v1.42's budgets on that
  // bench. w47: today's budgets (w41 steady) on one request at a time, CPU 4 ms / 0.63 s / 1.69 s (Deep 2.7x); on a recent phone with 3 lanes a
  // Deep review's own decisions came to ~0.6 s each, wall (src/review/eta.js).
  direct: { budget: { nPer: 2, timeMs: 0, depth: 0, setupDepth: 0, leaf: "gbm" }, sec: 0.004, k: 0.10, trivial: 0.02, scored: ["setup", "build", "bank", "buy", "play", "robber", "end", "shipmove"], bands: null },
  // w41 Deep: the same steady design scaled (190 futures a move in the race, the best pair up to 750 in steps of 50): rollouts 0.87x of
  // v2.0.40's Deep over the protocol's 443 decisions, 0.96x over the real choices (replayed, one seed); its stability was not measured
  deep: { budget: { nPer: 190, timeMs: 0, depth: 24, setupDepth: 28, leaf: "gbm" }, steady: { z: 1, batch: 50, nMax: 750, per: 375 }, trivialZ: TRIVIAL_Z, sec: 1.69, k: 0.10, trivial: 0.02, scored: ["setup", "build", "bank", "buy", "play", "robber", "end", "shipmove"], bands: null },
  m100: { budget: { n: 160, timeMs: 0, leaf: "fit" }, sec: 0.14, k: 0.08, trivial: 0.02, scored: ["setup", "build", "bank", "robber", "end", "shipmove"], bands: [["Simple", 85], ["Beginner", 86], ["Intermediate", 88], ["Expert", 89]] },
};
export const REVIEW_ENGINE = "full";
export const REVIEW = REVIEW_ENGINES[REVIEW_ENGINE];
export const REVIEW_BUDGET = REVIEW.budget;
// v1.40 several review lanes (src/review.js round): part of the extra cores buys speed, part buys precision. ANALYSIS_BOOST: what an
// engine's search gets on top of its budget when it runs on more than one lane (measured, see the note at the value). One lane: as before.
// Measured (scratchpad eng130/tests/rv-var.mjs, 75 recorded decisions, truth = 300 futures a move played to the end): for ~1.3x the work
// a longer look-ahead (20 turns, 24 in set-up) beats more futures (143 a move): the played move's loss MAE 3.06 vs 3.27 pp (bootstrap
// -0.21 [-0.41, -0.01]), its win chance MAE 7.7 vs 8.4 pp; 143 futures: -0.00 pp (no gain); 120 x 17: -0.10. The quick round: speed only.
export const ANALYSIS_BOOST = { full: null, m100: null }; // v1.42 none: every budget is fixed (the lanes only make it faster)
/** v1.41 what judged a review: the accuracy curve, the leaf and the deep round's look-ahead (20 on several lanes, 14 on one). Reviews of
 *  another id are from another engine: your average counts only today's (Review again brings an older one up to date). */
export function engineId(lanes = 1, model = "standard") { // v1.42 the model and its budget only (lanes: speed, never the result)
  if (model === "quick") return `${ACC.id}-${REVIEW_BUDGET.leaf || "v1"}-direct`;
  if (model === "deep") { const b = REVIEW_ENGINES.deep.budget; return `${ACC.id}-${b.leaf}-deep-n${b.nPer}d${b.depth}`; }
  return `${ACC.id}-${REVIEW_BUDGET.leaf || "v1"}-n${REVIEW_BUDGET.nPer}d${REVIEW_BUDGET.depth}`;
}
/** v1.42 the review models: the engine of the final round (Quick: the only round). A review's model is read back from its engId. */
export const REVIEW_MODELS = {
  quick: { eng: "direct", label: "Quick" },
  standard: { eng: "full", label: "Standard" },
  deep: { eng: "deep", label: "Deep" },
};
// (reviewModel(), the model the person chose, is a device preference in the page's storage: it stays at src/review/evaluate.js)
export const modelOfId = (id) => (!id ? null : /-direct$/.test(id) ? "quick" : /-deep-/.test(id) ? "deep" : "standard");
/** The evaluate options of one decision: the engine, plus its boost on several lanes. */
export function analysisOpts(eng, lanes = 1) {
  const o = eng === REVIEW_ENGINE ? {} : { engine: eng };
  const b = lanes > 1 ? ANALYSIS_BOOST[eng] : null;
  return b ? { ...o, budget: { ...(eng === REVIEW_ENGINE ? REVIEW_BUDGET : REVIEW_ENGINES[eng]?.budget), ...b } } : o;
}

// accuracy = a·e^(−k·loss%) − b: chess.com's win%-based curve, steeper (k 0.08 instead of 0.0435) because
// these win chances come from an 8-turn look-ahead and move less than a chess engine's. Calibrated on the
// bots' own decisions (2 × 24 games per level, see BANDS in src/review-game.js).
// v1.08 formula version 2: per move on the raw gap A−B (what the screen shows), the game's accuracy = (weighted mean +
// harmonic mean) / 2 over the real choices, weighted by the stake (spread of the options). ACC.id tags stored scores.
export const ACC = { a: 103.1668, k: REVIEW.k ?? 0.08, b: 3.1669, ver: 5, // eng-124 v5: the gbm leaf (v4: fit)
  get id() { return `k${this.k}v${this.ver}`; } };
// Development cards (buy / play) are checked and marked but not scored: their value lies mostly beyond the
// 8-turn look-ahead (a hidden deck, Largest army later), and scoring them put the bot levels out of order.
export const SCORED_KINDS = REVIEW.scored || ["setup", "build", "bank", "robber", "end"];
export const TRIVIAL = REVIEW.trivial ?? TRIV; // every alternative within 2 points of win chance: not a real choice (calibrated)
export const SE_SHRINK = SHRINK;  // the loss is the best gap less this many standard errors (winner's curse)
export const EVAL_KINDS = ["setup", "build", "bank", "buy", "play", "robber", "end", "shipmove"]; // eng-130 shipmove: Seafarers

import { RES_NAME_EN as RL } from "../core/constants.js"; // (= src/resources.js RES_EN, checked by tests/sim-shims.mjs)
const DEV = { knight: "Knight", roadBuilding: "Road Building", yearOfPlenty: "Year of Plenty", monopoly: "Monopoly" };
import { COSTS_SEA as COST } from "../core/constants.js"; // (ship: used only when gg.sea; the Classic modes never look it up)
const r4 = (x) => Math.round(x * 1e4) / 1e4;

export function accuracyOf(loss, k = ACC.k) {
  return Math.max(0, Math.min(100, ACC.a * Math.exp(-k * loss * 100) - ACC.b));
}
// v1.21 classes, the gap in whole percent and the totals live in ./score.js (one definition for every screen).

/** eng-130 Seafarers: "Ship toward 6·9" (the end of the new ship away from the player's network). */
function shipLabel(g, p, edgeId) {
  try {
    const ed = g.geometry.edges[edgeId];
    const mine = (n) => g.geometry.nodes[n].owner === p.id || g.geometry.nodes[n].edgeIds.some((e) => e !== edgeId && g.geometry.edges[e].owner === p.id);
    const far = ed.nodes.find((n) => !mine(n));
    return far != null ? `Ship toward ${g._spotLabel(far)}` : "Ship";
  } catch (_) { return "Ship"; }
}
/** "Road toward 10·12·5": the end of the new road that is not already part of the player's network. */
function roadLabel(g, p, edgeId) {
  try {
    const G = g.geometry, ed = G.edges[edgeId];
    const mine = (n) => G.nodes[n].owner === p.id || G.nodes[n].edgeIds.some((e) => e !== edgeId && G.edges[e].owner === p.id);
    const far = ed.nodes.find((n) => !mine(n));
    return far != null ? `Road toward ${g._spotLabel(far)}` : `Road ${g._spotLabel(ed.nodes[0])} – ${g._spotLabel(ed.nodes[1])}`; // v1.17 a road between two spots of your own network says where it is
  } catch (_) { return "Road"; }
}

/** The recorded move as something the search can play again in any future (null: not searchable). */
export function playedMove(g, p, rec) {
  const a = rec.a || {};
  const done = (gg, q) => { gg.recomputeScores(); gg.checkForWinner(q); return true; };
  switch (rec.k) {
    case "setup": return { node: a.n, label: `Settlement on ${g._spotLabel(a.n)}`, focus: { node: a.n },
      apply(gg, q) {
        const save = Object.prototype.hasOwnProperty.call(gg, "getBestInitialSettlementNode") ? gg.getBestInitialSettlementNode : null;
        const base = gg._masterBaseInit || ((x) => gg.constructor.prototype.getBestInitialSettlementNode.call(gg, x));
        let used = false;
        gg.getBestInitialSettlementNode = (x) => { if (!used && x.id === q.id) { used = true; return a.n; } return base(x); };
        try { gg.setupAction = null; gg.processSetupQueue(); } finally { if (save) gg.getBestInitialSettlementNode = save; else delete gg.getBestInitialSettlementNode; }
        return used ? true : false;
      } };
    case "build": {
      const t = a.type;
      if (t === "road") return { label: roadLabel(g, p, a.id), focus: { edge: a.id },
        apply(gg, q) { const free = gg.freeRoadsRemaining > 0; if (!gg.placeRoad(q, a.id, { free })) return false; if (free) gg.freeRoadsRemaining -= 1; else gg.payToBank(q, COST.road); return done(gg, q); } };
      if (t === "settlement") return { label: `Settlement on ${g._spotLabel(a.id)}`, focus: { node: a.id },
        apply(gg, q) { if (!gg.placeSettlement(q, a.id, false)) return false; gg.payToBank(q, COST.settlement); return done(gg, q); } };
      if (t === "ship") return { label: shipLabel(g, p, a.id), focus: { edge: a.id }, // eng-130 Seafarers
        apply(gg, q) { if (!gg.sea || !gg.sea.placeShip(q, a.id, {})) return false; gg.payToBank(q, COST.ship); return done(gg, q); } };
      if (t === "city") return { label: `City on ${g._spotLabel(a.id)}`, focus: { city: a.id },
        apply(gg, q) { if (!gg.placeCity(q, a.id, false)) return false; gg.payToBank(q, COST.city); return done(gg, q); } };
      return null;
    }
    case "bank": {
      // v1.21 the label counts CARDS: a 4:1 trade gives 4 (the rate was noted with the trade, or comes from the harbours at that moment)
      const give = {}, get = {};
      (a.tr || []).forEach(([x, y, rt]) => { give[x] = (give[x] || 0) + (rt || (g.getPlayerTradeRate ? g.getPlayerTradeRate(p, x) : 4)); get[y] = (get[y] || 0) + 1; });
      return { label: `Bank trade ${Object.entries(give).map(([r, n]) => `${n} ${RL[r]}`).join(" + ")} → ${Object.entries(get).map(([r, n]) => `${n} ${RL[r]}`).join(" + ")}`, focus: null,
        apply(gg, q) { for (const [x, y] of a.tr || []) if (!gg.performBankTrade(q, x, y)) return false; return true; } };
    }
    case "buy": return { label: "Development card", focus: null, apply(gg, q) { return gg.buyDevelopmentCard(q) ? done(gg, q) : false; } };
    case "play": return { label: `Play ${DEV[a.t] || a.t}`, dev: a.t, focus: null, apply(gg, q) { return gg.playDevelopmentCard(q, a.t) !== false ? done(gg, q) : false; } };
    case "end": return { label: "End turn", focus: null, apply(gg) { gg.endTurn(); return "ended"; } };
    case "shipmove": return { label: shipMoveLabel(g, p, a.to), focus: { edge: a.to }, // eng-130 Seafarers: the free ship move
      apply(gg, q) { return gg.sea && gg.sea.moveShip(q, a.from, a.to) ? done(gg, q) : false; } };
    case "robber": return { hex: a.hex, label: g._thiefLabel ? g._thiefLabel(a.hex) : `Robber on ${g._hexName(a.hex)}`, focus: { hex: a.hex },
      apply(gg, q) { gg.moveRobberAndSteal(q, a.hex); return true; } };
    default: return null;
  }
}

const kindMain = (rec) => rec.k !== "robber" && rec.k !== "setup"; // v1.61 Aims at: the main phase (a set-up spot or a robber move has no build plan)

/** Evaluate one record. `load(rec)` puts the engine on its position (loadRecord: the review's table model, core/load.js TABLE). */
export function evaluateRecord(g, rec, load, opts = {}) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const base = { k: rec.k, pid: rec.pid, t: rec.t, s: rec.s, e: rec.e };
  if (!EVAL_KINDS.includes(rec.k) || (rec.k === "build" && rec.a?.free)) return { ...base, skip: "n/a" };
  const p = load(rec);
  const g0 = { turn: g.turn };
  if (g.winner) return { ...base, skip: "n/a" };
  if (rec.k === "robber") { g.pendingAction = null; g.robberContext = null; }
  const played = playedMove(g, p, rec);
  if (!played) return { ...base, skip: "n/a" };
  // v1.04 opts.engine: "m100" is the quick first round after a game (the deep round is "full", the default)
  const eng = opts.engine && REVIEW_ENGINES[opts.engine] ? opts.engine : REVIEW_ENGINE, E = REVIEW_ENGINES[eng];
  const bud = { ...(opts.budget || {}) };
  if (opts.explain) { const dp = Math.min(100, Math.max(24, g.players.length * (checkpoints(g.turn)[1] - g.turn + 1))); bud.trace = true; bud.depth = bud.setupDepth = dp; bud.noHalve = true; bud.nPer = bud.nPer || 200; }
  // w48 opts.setupAll (the caller's choice: a person's own pick or the opening, Settings "Start spots in review: All"): every legal spot raced
  // (Seafarers keeps its shortlist; a refinement of one label and an explain run are not a fresh list)
  const setupAll = rec.k === "setup" && !!opts.setupAll && !g.sea && bud.only == null && !opts.explain;
  if (setupAll) { bud.setupSelect = "heuristic"; bud.topSetup = 999; }
  if (bud.only != null && g._rushPos) bud.only = String(bud.only).replace(/^Wait/, "End turn"); // (the stored label says Wait, the engine End turn)
  // w41 the steady extra futures (score.js moreAsk) on the engine's own budget only: not for a refinement (o.only), an explain run, or a
  // caller that sets its own number of futures (tests, measurements)
  const st = E.steady && bud.only == null && bud.nPer == null && bud.n == null && !opts.explain && !bud.noHalve ? E.steady : null;
  if (st) { const lim = limitsFor(rec.k); bud.more = (v) => moreAsk(v, { ...st, trivial: E.trivial ?? TRIV, limits: lim }); bud.morePer = st.per; }
  const agent = makeMaster({ ...(eng === REVIEW_ENGINE ? REVIEW_BUDGET : E.budget), seats: true, aims: kindMain(rec), ...bud }); // seats: every seat's win chance, no extra rollouts
  base.eng = eng;
  base.leaf = (eng === REVIEW_ENGINE ? REVIEW_BUDGET : E.budget).leaf || "v1"; // which score function judged it
  const scored = eng === REVIEW_ENGINE ? SCORED_KINDS : E.scored; // the 8-turn look-ahead can't judge development cards
  const kind = rec.k === "setup" ? "setup" : rec.k === "robber" ? "robber" : "main";
  const r = agent.evaluate(g, p, kind, played, searchStrategy()); // v2.0.41 the table model (core/load.js TABLE): the candidates listed as the reference player, played on by the seat's own strategy
  const ms = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
  if (!r) return { ...base, skip: "forced", label: played.label, ms };
  const mean = (v) => { const x = v.filter((y) => y != null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; };
  const last = r.rounds[r.rounds.length - 1];
  const finalists = last ? last.alive.filter((k) => !last.out.includes(k)) : [0];
  const winP = mean(r.vals[0]);
  const wl = (l) => (g._rushPos ? String(l).replace(/^End turn/, "Wait") : l); // Rush has no turn to end: "do nothing now"
  const cands = r.cands.map((x, k) => ({ label: wl(x.label), focus: x.focus || null, m: r.paired[k].m, se: r.paired[k].se, n: r.paired[k].n, fin: finalists.includes(k), win: winP == null ? null : r4(winP + r.paired[k].m) }));
  const d = derive(cands, E.trivial ?? TRIV, E.trivialZ ?? null);
  const { best, b, lossRaw, loss, spread, lead, trivial, small } = d;
  // v1.11 the likely reason A was stronger, read from the position (src/review/why.js); null when nothing clear separates them
  const why = best && !trivial && b.m >= 0.01 ? explain(g, p, rec, { label: b.label, focus: b.focus }, { label: played.label, focus: played.focus || null }) : null;
  // v1.61 Aims at / Simple choice: where A's and B's futures take the points, the usual next build, and the Expert bot's own pick
  let aim, simple;
  try {
    if (r.aims && best) {
      const ex = r.cands.findIndex((x) => x.c?.kind === "policy");
      const A = aimPack(g, p, r.aims[best], b.label), B = aimPack(g, p, r.aims[0], played.label);
      if (A || B) aim = { A, B };
      const si = ex >= 0 ? ex : 0;
      simple = si === best ? { is: "A" } : si === 0 ? { is: "B" } : { label: wl(r.cands[si].label), win: cands[si].win, fin: cands[si].fin };
    }
  } catch (_) { /* labels only */ }
  const res = { ...base, aim, simple, rush: g._rushPos || undefined, why, label: played.label, focus: played.focus || null, move: { k: rec.k, a: rec.a || {} }, win: winP == null ? null : r4(winP), best: best ? { label: b.label, focus: b.focus, gain: r4(b.m), se: b.se, seats: r.seats?.[best] || null } : null, seats: r.seats?.[0] || null,
    loss, lossRaw, spread, lead, trivial, skip: trivial ? "trivial" : null, acc: trivial || small || !scored.includes(rec.k) ? null : Math.round(accuracyOf(lossRaw) * 10) / 10,
    cands, ...(setupAll ? { all: 1 } : {}), ...(r.spots ? { spots: r.spots.map((x) => [x.node, r4(x.prior)]) } : {}), futures: r.vals[0].filter((v) => v != null).length, rollouts: r.rollouts, ...(r.more ? { more: r.more } : {}), ms };
  // v1.82 explain run (opts.explain): A's and B's paired futures carried the mover's feature records (search.js o.trace): reasons from them
  if (opts.explain && r.feats && best) {
    const A = r.feats[best].map((f, j) => f), B = r.feats[0];
    const at = attribute(A, B, r.vals[best], r.vals[0], { meta: { t0: g0.turn, cp: checkpoints(g0.turn) } });
    res.explain = { n: at.n, gap: at.gap == null ? null : r4(at.gap), se: at.se == null ? null : r4(at.se), reasons: at.reasons, a: b.label, b: played.label, depth: r.depth, ms: Math.round(r.ms), stop: r.stop, ...(opts.debug ? { all: at.all } : {}) };
  }
  res.vc = vcOf(res);
  res.mark = trivial ? "good" : markOfCls(clsOf(res)); // the old three-way mark, now from the same class as everywhere
  return res;
}

/** The game's numbers from the per-decision results. */
/** Game accuracy (v1.08): the per-move accuracies on the raw gap, weighted by the stake of the position (the spread of
 *  the options, 3–25 points), as (weighted mean + harmonic mean) / 2: a few big mistakes cannot hide among many easy moves. */
export function gameAccuracy(results) {
  const real = results.filter((x) => x.acc != null);
  if (!real.length) return null;
  const a = real.map((x) => Math.max(3, accuracyOf(x.lossRaw ?? x.loss ?? 0))), w = real.map((x) => Math.min(25, Math.max(3, (x.spread ?? 0.1) * 100)));
  const wm = a.reduce((p, v, i) => p + v * w[i], 0) / w.reduce((p, v) => p + v, 0), hm = a.length / a.reduce((p, v) => p + 1 / v, 0);
  return (wm + hm) / 2;
}
export function summarize(results) {
  const real = results.filter((x) => x.acc != null);
  const acc = gameAccuracy(results);
  const cls = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  results.forEach((x) => { const c = clsOf(x); if (c) cls[c] += 1; });
  const count = { good: 0, inacc: 0, miss: 0 };
  results.forEach((x) => { const c = clsOf(x); if (c) count[markOfCls(c)] += 1; });
  return { acc: acc == null ? null : Math.round(acc), n: real.length, checked: results.length, count, cls, lost: avgLost(results) };
}

// ── v1.21 saved reviews: the same numbers and words for every review, old or new ──
/** A result that still needs the deep (full) engine: it comes from the quick round (m100) and is a real choice, or the score function (leaf) it was judged by is not the current one. */
export const needsFull = (x) => !["forced", "n/a"].includes(x.skip) && ((x.eng || "full") === "m100" || (x.leaf || "v1") !== (REVIEW.budget.leaf || "v1"));
const TODO_KINDS = ["setup", "build", "bank", "buy", "play", "robber", "end", "shipmove"]; // eng-130 shipmove: Seafarers
/** The recorded decisions of one person that the review checks (record index i). */
export const todoOf = (recs, pid) => (recs || []).map((r, i) => [r, i]).filter(([r]) => r.pid === pid && TODO_KINDS.includes(r.k) && !(r.k === "build" && r.a?.free));
/** Where a review stands: complete (every decision has its deep result), stale (judged by an old score function), checked/total, deep/total. */
export function reviewStatus(recs, rv) {
  const todo = todoOf(recs, rv?.pid), res = rv?.results || [];
  const at = (i) => res.find((y) => y.i === i);
  const complete = !!rv && todo.length > 0 && todo.every(([, i]) => { const x = at(i); return !!x && !needsFull(x); });
  const stale = res.some((r) => r.eng === REVIEW_ENGINE && (r.leaf || "v1") !== (REVIEW.budget.leaf || "v1"));
  return { complete, stale, todo: todo.length, deep: res.filter((x) => !needsFull(x)).length, any: res.length > 0 };
}
/** Bring a saved review to the current format from its own candidates (no engine): the gap, class inputs, accuracy and bank-trade labels.
 *  Stamps rv.fmt. Returns true when it changed something. */
export function rescoreReview(rv) {
  if (!rv?.results || rv.fmt === FMT) return false;
  rv.results = rv.results.map((x) => {
    const E = REVIEW_ENGINES[x.eng || REVIEW_ENGINE] || REVIEW;
    const { lift0, lifted, ...y } = x; // re-derived from the candidates: the lift is applied afresh below
    return rescoreResult(y, { trivial: E.trivial ?? TRIV, trivialZ: E.trivialZ ?? null, scored: x.eng && x.eng !== REVIEW_ENGINE ? E.scored || SCORED_KINDS : SCORED_KINDS, acc: (l) => accuracyOf(l) });
  });
  liftReview(rv);
  rv.fmt = FMT;
  return true;
}
/** v1.29 the same-step lift (score.js liftSameStep) on a review's results, with the accuracy curve. */
export function liftReview(rv) { if (rv?.results) liftSameStep(rv.results, (l) => accuracyOf(l)); return rv; }

// ── v1.81 targeted refinement: a close / lean decision of the person is re-run with the played move against its best alternative only,
// on more paired futures (REFINE_N); the gap, se and class follow. Pure: no engine here. ──
export const REFINE_N = 800; // w41: 800 (400 before): the move check itself now plays up to 300 futures where the class hangs on noise
/** The `opts` of the refinement request for a stored result (null: nothing to refine). */
/** w41 the index of the stored best move among the candidates (several moves can share a label): the one derive() picked. */
const bestIdx = (x) => { const k = x?.cands?.length ? derive(x.cands).best : 0; return k && x.cands[k].label === x.best?.label ? k : x?.cands?.findIndex((c, i) => i && c.label === x.best?.label) ?? -1; };
export const refineOpts = (x) => (x?.best?.label && x.cands?.length > 1 ? { engine: x.eng && x.eng !== REVIEW_ENGINE ? x.eng : undefined, budget: { only: x.best.label, onlyK: bestIdx(x), nPer: REFINE_N, noHalve: true } } : null);
/** Fold the refined run `out` (an evaluate result) into the stored result x (same decision). Returns the new result (x itself is not changed), or null. */
export function refineResult(x, out) {
  if (!x?.best || !out?.cands?.length || (out.skip && out.skip !== "trivial")) return null; // (w41 a refined gap under 2 points is a result too)
  const E = REVIEW_ENGINES[x.eng || REVIEW_ENGINE] || REVIEW;
  const was = { gap: gpOf(x), se: x.best.se, vc: vcOf(x), cls: clsOf(x) };
  const { lift0, lifted, ...y } = x; // the lift is applied afresh by the caller (liftReview)
  if (lift0) Object.assign(y, lift0);
  const bi = bestIdx(y), ri = out.cands.length === 2 && out.cands[1].label === y.best.label ? 1 : out.cands.findIndex((c, k) => k && c.label === y.best.label);
  if (bi < 0 || ri < 0) return null;
  const r = out.cands[ri];
  y.cands = y.cands.map((c, k) => (k === bi ? { ...c, m: r.m, se: r.se, n: r.n, fin: true } : c));
  const z = rescoreResult(y, { trivial: E.trivial ?? TRIV, trivialZ: E.trivialZ ?? null, scored: x.eng && x.eng !== REVIEW_ENGINE ? E.scored || SCORED_KINDS : SCORED_KINDS, acc: (l) => accuracyOf(l) });
  z.refined = { n: r.n, was };
  return z;
}
