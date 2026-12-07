// The Daily puzzle's grade (moved from src/puzzle.js in S5; src/puzzle.js re-exports it). Pure: the page, the puzzle tools and the server's
// build step (api/scripts/build-grades.mjs -> api/grades.json, the leaderboard's copy) all grade with this one function.
// The class limits are the review's scoring tables (./score.js: LIMITS, SETUP_LIMITS; moved into the package from src/review/score.js in lane R).
import { LIMITS, SETUP_LIMITS, STAR_MIN } from "./score.js";

/** The grade of option ci of puzzle p: { cls: best | good | could | mistake | blunder, loss (whole win-chance points, ≥ 0), best: index of the best }.
 *  w42 the review's classes (score.js GRADES): "best" is the starred Good (Good ★): the top option, and only when it is CLEARLY the best (the next option at
 *  least STAR_MIN behind; the bank's numbers carry no standard error, so the 2 points alone). Any other option within the Good limit (and a top option that
 *  is not clearly ahead) is "good"; could = Weaker. The letters of api/grades.json and the server's points (core.js) stay: b 3, g 2, c 1, m / x 0. */
export function grade(p, ci) {
  const c = p.c || [], best = 0, pick = c[ci];
  if (!pick) return null;
  const loss = Math.max(0, c[best].w - pick.w); // in win-% points (the bank stores %)
  const lim = p.k === "setup" ? SETUP_LIMITS : LIMITS;
  const rest = c.filter((_, k) => k !== best).map((o) => o.w), lead = rest.length ? c[best].w - Math.max(...rest) : Infinity;
  const k = lim.find(([at]) => loss < at)[1];
  const cls = ci === best ? (lead >= STAR_MIN * 100 ? "best" : "good") : k === "best" ? "good" : k;
  return { cls, loss: Math.round(loss), best };
}
