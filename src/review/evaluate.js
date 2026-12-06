// Moved into the package (single-version plan, lane R): src/sim/review/evaluate.js. This old path re-exports it from the package index and
// keeps the page-only reviewModel (it reads the device's preference from localStorage, which the package may not).
export { REVIEW_ENGINES, REVIEW_ENGINE, REVIEW, REVIEW_BUDGET, ANALYSIS_BOOST, engineId, REVIEW_MODELS, modelOfId, analysisOpts, ACC, SCORED_KINDS, TRIVIAL, SE_SHRINK, EVAL_KINDS, accuracyOf, playedMove, evaluateRecord, gameAccuracy, summarize, needsFull, todoOf, reviewStatus, rescoreReview, liftReview, REFINE_N, refineOpts, refineResult, vcOf, seOf, VERDICTS, SEVERE, WORSE, FMT, LIMITS, SETUP_LIMITS, GREAT, BEST_LEAD, CLASSES, clsOf, markOfCls, gpOf, tradeShow, decide, totals } from "../sim/index.js";
import { REVIEW_MODELS } from "../sim/index.js";
/** The model the person chose (Settings, a device preference); Standard by default. */
export function reviewModel() { try { const m = localStorage.getItem("colonist_review_model"); return REVIEW_MODELS[m] ? m : "standard"; } catch (_) { return "standard"; } }
