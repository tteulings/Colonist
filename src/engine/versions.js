// The versions of the new engine that were ever in the app, newest last. The app has ONE of them, CURRENT: the best one measured so far. Its model is
// src/sim/bots/engine-model.js. A version never changes once it is live (old games and reviews carry its id): anything else is a new entry, a new model
// file and a new CURRENT. (How long a person is asked in one turn is the page's business: src/engine-seat.js ASK_MS.)
export const ENGINE_VERSIONS = {
  // MISTAKE: 2.2.34 (31 Dec 2026) shipped v1 with an older value model (run1) under the name and the figures of allpairs. Games stored as "v1" were played
  // by that one. Its strength in whole games was never measured. v1.1 is the engine that was measured (called v1 in the stored test results).
  v1: { model: "run1", modelId: "b3063d", measured: null },
  // futures, at most one closed deal and four own offers a turn: "arm 1" of the night tests of 30 Dec 2026
  "v1.1": { model: "run3/allpairs", modelId: "7f48d1", form: { seed: 1, futures: 42, setupFutures: 75, posterior: "B", learnedYes: true, reuseYes: false, byKind: {
  main: { futures: 420, treeTurns: 1, turnWorlds: 2, turnBeam: 6, tailTurns: 4 },
  setupSettlement1: { setupFutures: 480, setupRest: "mix", treeTurns: 0, tailTurns: 16 }, setupSettlement2: { setupFutures: 480, setupRest: "mix", treeTurns: 0, tailTurns: 16 },
  moveRobber: { futures: 160, treeTurns: 1, turnWorlds: 2, turnBeam: 6, tailTurns: 4 }, steal: { futures: 160, treeTurns: 1, turnWorlds: 2, turnBeam: 6, tailTurns: 4 } },
  maxDeals: 1, maxOffersPerTurn: 4 },
    measured: "end to end on 265 new boards (530 games) with Super Expert+ and two Hard: wins minus those of Super Expert+ +26.6 points [19.8, 33.4], at 1.41 times its CPU per game",
    measuredEarlier: "the same table on 150 older boards (300 games): +29.0 points [19.3, 38.7], 1.38 times the CPU (not pooled with the figure above)",
    limits: "against bots only, none of which makes counter-offers; weak players and people are not measured, nor other modes; its win chance is not calibrated" },
};
export const CURRENT = "v1.1";
export const ENGINE_FORM = ENGINE_VERSIONS[CURRENT].form;
/** Does the engine's review weigh the start picks too? Off since 31 Dec 2026: the start is judged by the classic review. true: the engine weighs them again, also in a
 *  result that was made without them (only what is missing is computed). The one switch, read by src/engine/review.js and src/review-engine.js. */
export const REVIEW_STARTS = false;
/** From this strength of every bot in the game (registry level, 4 = Hard) the engine's review is the first side and starts by itself; Infinity: the classic review is first in
 *  every game and the engine waits for a tap. Why Infinity (31 Dec 2026): the later choices each review puts on top, played out to the end, by a rule fixed beforehand.
 *  Agreed / clearly opposite / undecided: against Hard the engine 4 / 1 / 5, classic 5 / 0 / 1; against Easy and Medium the engine 8 / 3 / 5, classic 10 / 0 / 1. Small numbers. */
export const REVIEW_LEVEL = Infinity;
/** The strength of the bots the engine was measured against: below it the engine's side says so. */
export const MEASURED_LEVEL = 4;
