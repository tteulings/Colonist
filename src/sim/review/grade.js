// The Daily puzzle's grade (moved from src/puzzle.js in S5; src/puzzle.js re-exports it). Pure: the page, the puzzle tools and the server's
// build step (api/scripts/build-grades.mjs -> api/grades.json, the leaderboard's copy) all grade with this one function.
// The class limits are the review's scoring tables (./score.js: LIMITS, SETUP_LIMITS; moved into the package from src/review/score.js in lane R).
import { LIMITS, SETUP_LIMITS } from "./score.js";

/** The grade of option ci of puzzle p: { cls: best | good | could | mistake | blunder, loss (whole win-chance points, ≥ 0), best: index of the best }. */
export function grade(p, ci) {
  const c = p.c || [], best = 0, pick = c[ci];
  if (!pick) return null;
  const loss = Math.max(0, c[best].w - pick.w); // in win-% points (the bank stores %)
  const lim = p.k === "setup" ? SETUP_LIMITS : LIMITS;
  const cls = ci === best ? "best" : lim.find(([at]) => loss < at)[1];
  return { cls, loss: Math.round(loss), best };
}
