// The new engine's form in the app: arm 1 of the night tests of Dec 2026 (futures, at most one closed deal a turn), at most four own offers a turn, exactly
// as measured there. (How long a person is asked in one turn: src/engine-seat.js ASK_MS.)
export const ENGINE_FORM = { seed: 1, futures: 42, setupFutures: 75, posterior: "B", learnedYes: true, reuseYes: false, byKind: {
  main: { futures: 420, treeTurns: 1, turnWorlds: 2, turnBeam: 6, tailTurns: 4 },
  setupSettlement1: { setupFutures: 480, setupRest: "mix", treeTurns: 0, tailTurns: 16 }, setupSettlement2: { setupFutures: 480, setupRest: "mix", treeTurns: 0, tailTurns: 16 },
  moveRobber: { futures: 160, treeTurns: 1, turnWorlds: 2, turnBeam: 6, tailTurns: 4 }, steal: { futures: 160, treeTurns: 1, turnWorlds: 2, turnBeam: 6, tailTurns: 4 } },
  maxDeals: 1, maxOffersPerTurn: 4 };
