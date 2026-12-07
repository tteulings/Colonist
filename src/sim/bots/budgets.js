// The search bots' budgets (moved from src/master.js, which keeps the Web Worker pools): Master, Super Expert(+), Grandmaster, Rush, and the
// Seafarers leaf. Pure data and one function (budgetFor); the page's worker count (GM_WORKERS, it reads navigator) stays in src/master.js.
// v1.42 every budget is a fixed amount of work a move ("depth, not time"): so a bot is as strong on every device as it was measured.
// Time is only the emergency brake (wallCapMs, a very slow device). capMs: the expected think time on a phone, for the "thinking" ring.
export const WALL_CAP_MS = 6000;
export const MASTER_BUDGET = { n: 100, timeMs: 0, wallCapMs: WALL_CAP_MS, capMs: 500 };
// v1.10 "Super Expert": the same search, up to 1000 rollouts in an anytime, time-sliced search (about 3 s cap per decision),
// 14 turns deep (18 in set-up). `leaf` is the one place that picks the position evaluator at the end of a rollout (v1 now).
// earlyZ/earlyMin: stop once one move leads all others by 3 standard errors after 40 futures (saves time in clear spots).
// v1.42 545 futures a move (counted, rollClock; the time slices of the halving are slices of that work): what a phone did in the old 3 s
// (estimate, speed125 / speed130), the Super Expert+ of the measured head to head with the Grandmaster.
// sv-depth: a set-up spot looks 34 turn ends ahead (18 before) and races the Expert's top 12 spots (6 before), at the same CPU: the set-up's
// counted rollouts are setupWork x timeMs (438 of the Grandmaster's 1090: a 34-deep future costs ~2.5x an 18-deep one). Measured (paired
// decision quality, W-scored to the end, equal CPU): +1.91 pp a set-up decision [+1.15, +2.57] classic, +3.05 [+1.79, +4.41] Seafarers,
// +1.83 [+0.89, +2.83] 5-6 seats; it holds under judges with another policy (Builder) or jitter 0.4. Main turns stay 14 deep (8, 20, 30 and
// to the end were not better).
export const SUPER_BUDGET = { n: 1000, timeMs: 545, rollClock: true, timeSlice: true, depth: 14, setupDepth: 34, topSetup: 12, setupWork: 438 / 1090, earlyZ: 3, earlyMin: 40, wallCapMs: WALL_CAP_MS, capMs: 3000 };
// bot-125 "Super Expert+" (working name): the Super Expert's budget, but every playout ends in the boosted value model
// (src/master/leaf-gbm.js, the review's leaf) instead of the v1 score. Rush: the same small Rush cap, with the gbm leaf too.
export const SUPER_PLUS_BUDGET = { ...SUPER_BUDGET, leaf: "gbm" };
// eng-130 "Grandmaster": the Super Expert+ search (gbm leaf, 3 s, 14 turns, 18 in set-up; sv-depth: 34 in set-up) run by several Web Workers at once
// (src/master/parallel.js; GM_WORKERS), each on its own share of the futures, plus the speed work of eng-130: about 3x the
// futures of a Super Expert+ in the same 3 s. n is only the upper bound for fast machines.
// v1.42 1090 futures a move, twice the Super Expert+ (as measured: +23 pp head to head); spread over GM_WORKERS workers.
export const GRANDMASTER_BUDGET = { ...SUPER_PLUS_BUDGET, n: 3000, timeMs: 1090 };
// eng-130 Seafarers: the leaf every search bot uses there. The hand-made v1 score is worse than a uniform guess on Seafarers
// positions (log-loss 1.404 vs 1.318, 300 played-out games); "gbm" there is the Seafarers model (src/master/leaf-gbm-sea-model.js, 1.043).
export const SEA_LEAF = "gbm";
/** The search budget of a policy ("master" | "super" | "superplus" | "grandmaster"); sea: a Seafarers game (eng-130). */
export const budgetFor = (policy, rush = false, sea = false) => {
  const b = rush ? { ...RUSH_BUDGET, ...(policy === "superplus" || policy === "grandmaster" ? { leaf: "gbm" } : {}), ...(policy === "grandmaster" ? { timeMs: 40 } : {}) }
    : { ...(policy === "grandmaster" ? GRANDMASTER_BUDGET : policy === "superplus" ? SUPER_PLUS_BUDGET : policy === "super" ? SUPER_BUDGET : MASTER_BUDGET) };
  if (sea) b.leaf = SEA_LEAF;
  // v1.42 a Seafarers future costs ~3x an island one (ships, the sea reach): a third of the futures keeps the think time of the island
  // board (measured: 545 Seafarers futures took 6-9 s a move on a busy desktop, the emergency brake): Super Expert(+) 182, Grandmaster 363
  if (sea && !rush && b.rollClock) b.timeMs = Math.round(b.timeMs / 3);
  // Rush in Seafarers: a Seafarers future costs ~3x an island one, so 250 ms buys only a handful on a phone (measured 9 on a busy
  // desktop): the search may only overrule the Expert with at least 8 shared futures
  if (sea && rush) b.minFut = 8;
  // sv-depth: the set-up's own counted budget (the deeper set-up look-ahead at the main turn's CPU), on every board; Rush keeps its own
  if (!rush && b.setupWork) b.setupTimeMs = Math.round(b.timeMs * b.setupWork);
  return b;
};
// v1.17 Rush: a bot moves every 1-2 s while the dice clock runs, so its search gets a small cap (the 7's robber too; set-up has no clock
// and keeps the full budget). Master and Super Expert search alike there (a Super Expert's longer look-ahead needs the time it doesn't get).
// v1.42 a fixed 20 futures a move (the Grandmaster 40), what a phone did in the old quarter second (estimate), as in the Rush ratings;
// the emergency brake 1.5 s (the dice clock runs).
export const RUSH_BUDGET = { n: 100, timeMs: 20, rollClock: true, depth: 8, setupDepth: 12, wallCapMs: 1500, capMs: 250 };
export const isSearchPolicy = (policy) => policy === "master" || policy === "super" || policy === "superplus" || policy === "grandmaster";
/** The policies with the Super Expert's long search (3 s, 14 turns). */
export const isSuperPolicy = (policy) => policy === "super" || policy === "superplus" || policy === "grandmaster";
