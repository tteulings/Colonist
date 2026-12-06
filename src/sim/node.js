// The package's second door (single-version plan, R3): a headless game for Node and for Web Workers, without a page or a stub DOM.
//   import { bootCore } from "./src/sim/node.js";  const g = bootCore();   (one game per process / worker; bootCore({ fresh: true }) builds another)
// bootCore() builds GameCore with the headless host (global timers, in-memory storage) plus the game-side mixins a headless game runs (the
// 5-6 player build window, the bots' analysis and lab loop, the rule bots, the Master, the Seafarers game side, pass & play seats, the
// statistics recorder, the review recorder (switched off here) and the daily puzzle), in the page's order, then prepares it the way the
// Master search and the lab's "sim" run prepare a game (prepareEngine: synchronous, no presentation). The screen-only mixins (six-ui,
// live-bar, stats-ui, live-stats, the review screens, past games, the Bots page, Back navigation) are left out.
// The mixins still live outside the package (src/six.js, src/ai-analysis.js, ...); they move in later, this file is where they are composed.
import { GameCore, headlessHost, normalizeSettings, discardLimitFor, DEFAULT_SETTINGS, rulePresets, rulePresetInfo, AI_STRATEGY_CATEGORIES, AI_PLAN_WEIGHTS, AI_WEIGHT_KEYS, createBoardGeometry, assignTiles, prepareEngine } from "./index.js";
import { SbpMixin } from "../six.js";
import { AnalysisMixin, LabMixin } from "../ai-analysis.js";
import { TreeMixin } from "../ai-tree.js";
import { RulesMixin } from "../ai-rules.js";
import { MasterMixin } from "../master.js";
import { SeaGame } from "../seafarers/ui.js";
import { HotseatMixin } from "../hotseat.js";
import { StatsMixin, installStats } from "../stats.js";
import { ReviewMixin, installReview } from "../review.js";
import { installDaily } from "../daily-game.js";

/** A game without a screen: GameCore, the headless host and the game-side mixins (same order as the page's class in src/game.js). */
export class HeadlessGame extends GameCore {
  static host = headlessHost(); // shared by the static helpers (saved settings) and every instance, like the one storage of a page
  constructor() {
    super(HeadlessGame.host);
    // the page constructor's state that is not about the screen (src/game.js), same values
    this._applyAllStrategies = true;
    this.analysis = { on: false, paused: false, budget: 0, parked: null, last: null, seq: 0, min: false, lab: null, capture: false }; // _initAnalysis() without its switch (no storage, no toggle)
    this._rushTickSec = null;
    this.confirmMode = null;
    this.undoMode = "timed";
    this._cbAt = 0;
    this.undoState = null;
    this.undoStack = [];
    this.trayMode = null;
    this.maxToasts = 4;
    this.animTime = 0;
    this.lastAnimationTs = 0;
    this.animationFrame = null;
    this.highlightRoll = null;
    this.placementAnims = [];
    this.boardWidth = 1100; // the page's canvas size attributes (what a stub canvas answered)
    this.boardHeight = 560;
    this.pixelRatio = 1;
    this.view = { offsetX: 0, offsetY: 0, scale: 1 };
    this.dragState = { pending: false, active: false, startX: 0, startY: 0, baseOffsetX: 0, baseOffsetY: 0 };
    this.hoverHexId = null;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.hoverPointer = { x: 0, y: 0 };
    this.hoverTooltip = "";
    this.onboardingHold = true;
    this._homeSave = false;
    this.resetGame();
  }
}
const P = HeadlessGame.prototype;
Object.assign(P, SbpMixin, AnalysisMixin, LabMixin, TreeMixin, RulesMixin, MasterMixin);
const AI_PRESETS = rulePresets(), AI_PRESET_INFO = rulePresetInfo();
HeadlessGame.labHelpers = { normalizeSettings, discardLimitFor, DEFAULT_SETTINGS, AI_PRESETS, AI_PRESET_INFO, AI_STRATEGY_CATEGORIES, AI_PLAN_WEIGHTS, AI_WEIGHT_KEYS };
const { _uiVariant, ...SeaGameRules } = SeaGame; // (_uiVariant marks the page's <html> with the board kind: screen only, the core's no-op stays)
Object.assign(P, SeaGameRules);
Object.defineProperties(P, Object.getOwnPropertyDescriptors(HotseatMixin));
Object.assign(P, StatsMixin);
installStats(HeadlessGame);
Object.assign(P, ReviewMixin);
installReview(HeadlessGame);
installDaily(HeadlessGame, { normalizeSettings, loadLast: () => HeadlessGame.loadLastSettings(), createBoardGeometry, assignTiles });

/** The process's (or worker's) headless game, prepared for the bots' search: no review recorder, the analysis panel off.
 *  (kept on globalThis, as src/api/headless.js did: one game even when this module is loaded under two URLs) */
export function bootCore({ fresh = false } = {}) {
  if (globalThis.__apiHeadlessGame && !fresh) return globalThis.__apiHeadlessGame;
  const g = prepareEngine(new HeadlessGame());
  g._rvOff = true; // never records a review
  g.analysis = { on: false, paused: false, budget: 0, parked: null, last: null, seq: 0, min: false, lab: null, capture: false };
  if (!fresh) globalThis.__apiHeadlessGame = g;
  return g;
}
