import { THEMES, storedThemeId, saveThemeId, loadFonts, installSprite, applyMotionAttr, icon, avatarSvg, avatarLive, avatarAnimOn, dieSvg, cardSvg, motionReduced, SEAT_PRESETS, setLook, getLook, cleanLook, avatarChar, awardStat, paletteTick } from "./themes/manager.js";
import { SvgBoardRenderer, drawSpec, PIECE_GROW, PIECE_OUTLINE_PX, PIECE_HALO_PX, pieceHalo, outlined } from "./themes/board-renderer.js";
import { Fx } from "./themes/fx.js";
import { initAvatarAnim, avatarLogEvent, avatarTick } from "./avatar-anim.js"; // v1.91 avatar animations
import { SettingsUI, renderQuickToggle } from "./themes/settings-ui.js";
import { TERRAIN_NAME, DEV_NAME, CARD_TEXT, harbourBadges, harbourScale, harbourScaleWanted, seaHarbourScale, pierDot, drawPierDot } from "./themes/art-util.js";
import { Onboarding, introSeen } from "./themes/onboarding.js";
import { Home, GameMenu, openNewGame } from "./shell.js"; // v1.99 the shell: Play tab, tab bar, New game sheet, Pause sheet
import { SoundEngine } from "./sound.js";
import { mapLayout, isMapBoard, isSeaBoard, assignMapTiles, assignMapPorts, randomShapeHexes, newShapeSeed } from "./maps.js"; // v1.99.3 Lake, Isthmus, Random shape
import { isBigTable, bigAxialHexes, BIG_CENTER_SHIFT, BIG_BANK_SIZE, BIG_RUSH_INTERVAL, assignBigTiles, assignBigPorts, createBigDevDeck, SbpMixin } from "./six.js";
import { SixUiMixin } from "./six-ui.js";
import { HotseatMixin } from "./hotseat.js";
import { Names, cleanName, sameName, openNamesSheet, dispName, openCharacterSheet, charGridHtml, pickChar, charLabel } from "./names.js";
import { StatsMixin, installStats } from "./stats.js"; // end-of-game statistics: the recorder
import { StatsUiMixin } from "./stats-ui.js"; // … the stats screen, heatmaps and the replay
import { LiveStatsMixin, installLiveStats } from "./live-stats.js"; // … and the same cards during the game
import { ReviewMixin, installReview } from "./review.js"; // v1.02 post-game review: the decision recorder
import { ReviewUiMixin, installReviewUi } from "./review-ui.js"; // … missed chances and Show
import { HistoryMixin, installHistory } from "./history.js"; // v1.07 Past games (IndexedDB)
import { BotsPageMixin } from "./bots-page.js";
import { NavMixin } from "./nav.js"; // v1.26 Back gesture: history entries follow the open screens and sheets // v1.23 the Bots page (leaderboard, strength ladder, strength vs accuracy)
import { installPost } from "./post-install.js"; // v1.99 post-game UI
import { installDaily } from "./daily-game.js"; // v1.99.5 Dagpuzzel: the game side (dice, cards, limit, own save)
import { DailyUi } from "./daily-ui.js"; // … and its screens
import { ReviewGameMixin, installReviewGame } from "./review-game.js"; // v1.03 … the Game review (Monte Carlo accuracy)
import { ReviewTurnMixin } from "./review-turn.js"; // v1.56 step mode by turn
import { ReviewLuckMixin } from "./review-luck.js"; // v1.31 … luck in win chance (every roll, steal and card draw replayed)
import { ReviewRecapMixin } from "./review-recap.js"; // v1.62 AI recap
import { VdAiMixin } from "./review-vd-ai.js"; // v2.0.27 the why-verdict's AI themes
import { ReviewExplainMixin } from "./review-explain.js"; // v1.64 Why?
import { ReviewAiMixin } from "./review-ai.js"; // v1.73 AI tab
import { ReviewAiPageMixin } from "./review-ai-page.js"; // v1.83 the AI tab's dynamic page
import { ReviewLedgerMixin } from "./review-ledger.js"; // v1.90 the step ledger: refinement, progress credit, the card block and the round view
import { LessonsMixin, installLessons } from "./lessons.js"; // v1.71 Lessons
import { ReviewRefineMixin } from "./review-refine.js"; // v1.81 refine close / lean decisions with more futures
import { ReviewReasonsMixin } from "./review-reasons.js"; // v1.82 why A beats B, from the futures
import { ReviewAgainMixin } from "./review-again.js"; // v1.41 … Review again (a saved game with today's engine)
import { AnalysisMixin, LabMixin } from "./ai-analysis.js";
import { TreeMixin } from "./ai-tree.js"; // v0.87 AI Lab decision tree
import { RulesMixin, isRulesBot } from "./ai-rules.js"; // v0.87 "Simple" rulebook bot
import { presetHighlight, BOT_PROFILES } from "./bot-profiles.js";
import { presetStrategies, presetInfo } from "./bots/registry.js"; // step 4: the one list of bots // v1.04 Settings › Bots: which preset chip is lit
import { framedAvatar, profileLabel, profileOf, openProfileSheet, pickerExtras, tableList, presetCards, dots, superOff, byStrength } from "./bot-profile-ui.js"; // v1.04 bot profile frames + sheet
import { LiveBarMixin } from "./live-bar.js"; // v1.59 optional live win-chance bar
import { MasterMixin } from "./master.js"; // v0.90 "Master": Expert + a Monte Carlo search in a Web Worker
// ⚓ Seafarers ("Heading for New Shores"): engine, bots, board and UI live in src/seafarers/*;
// this file only calls in through hooks marked with ⚓.
import { createEmitter, eventToText } from "./core/events.js"; // architecture step 5: the game talks in events
import { hostOn, hostRecover, mainPhase as hostMainPhase } from "./bots/inapp.js"; // follow-up of step 4: the bot host plays the bots' main phase in the app
import { createUiEngine } from "./ui/intent.js?v=2039"; // (versioned: a release bumps it with the rest, so a stale copy never meets a newer game.js) architecture step 3: human input goes through the Action API
import { randSeaMap, randSeaSave } from "./seafarers/randsea.js";
import { Seafarers, SeaGame, drawClassicSea, WIN_POINTS as SEA_WIN_POINTS } from "./seafarers/index.js";

import { RESOURCES, COSTS_SEA as COSTS, PIECE_LIMITS_SEA as PIECE_LIMITS, BANK_SIZE, DICE_WAYS as DICE_WEIGHT, DEV_CARD_TYPES, DEV_DECK, deckList } from "./core/constants.js"; // (COSTS / PIECE_LIMITS carry the Seafarers ship: it is only looked up when this.sea)
import { GameCore } from "./sim/index.js"; // lane R: the DOM-free rules engine this page's game extends (src/sim/rules/game-core.js)
// lane R: the page's environment for the rules (GameCore's `this.host`): the window's timers and frames, the document's visibility, the page's
// storage, each looked up at call time (a test may swap them after the game is built). A worker / Node game gets headlessHost() instead.
const BROWSER_HOST = {
  kind: "browser",
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id),
  setInterval: (fn, ms) => window.setInterval(fn, ms),
  clearInterval: (id) => window.clearInterval(id),
  frame: (fn) => window.requestAnimationFrame(fn),
  hidden: () => document.hidden,
  wide: () => window.innerWidth > 1080,
  get local() { return localStorage; },
  get session() { return sessionStorage; },
};
/** Sunny Island colour palette from <html data-palette> (default light; v0.85: + night). */
const currentPalette = () => { const p = document.documentElement.dataset.palette; return p === "vivid" || p === "night" || p === "dusk" ? p : "light"; };
const RESOURCE_SHORT = { wood: "Wd", brick: "Br", sheep: "Sh", wheat: "Wh", ore: "Or" };
// Glossary names (shared/glossary.md): cards are Lumber / Brick / Wool / Grain / Ore
import { RES_EN as RESOURCE_LABEL, RES_NL, RES_ICON_URL } from "./resources.js";
import { oicon, cicon, uicon } from "./ui-icons.js";
import { installShakeRoll } from "./shake-roll.js"; // v2.0.34 shake the phone to roll
import { startLocalizer, tr, onLang, localize, lang as langNow } from "./i18n.js"; // v1.87 English / Dutch for the whole app
startLocalizer();
const DEV_SHORT = { knight: "Knight", monopoly: "Monopoly", yearOfPlenty: "Plenty", roadBuilding: "Roads", victoryPoint: "Point" }; // the always-visible name on a held card
const RESOURCE_ICON_PATH = {
  wood: "./assets/icons/resource-wood-v3.svg",
  brick: "./assets/icons/resource-brick-v2.svg",
  sheep: "./assets/icons/resource-sheep-v2.svg",
  wheat: "./assets/icons/resource-wheat-v2.svg",
  ore: "./assets/icons/resource-ore-v2.svg",
};
const RESOURCE_COLORS = {
  wood: "#4a7c3f",
  brick: "#c66536",
  sheep: "#7ec850",
  wheat: "#d9bc52",
  ore: "#8b96a8",
  desert: "#d6c28e",
  gold: "#e5bc52", // ⚓ Seafarers gold field
};


const PLAYER_CONFIG = [
  // Names: a homage to the Dutch Cluedo cast (portraits: src/themes/portraits.js). Seat 0 is "You";
  // its persona is Rosa Roodhart (fullName; "Roodhart" wherever the seat is named as a bot).
  // short: the label in the phone player strip, where the full surname would not fit at 360px.
  // v0.75 seat colours (colonist.io order): red · blue · orange · green · ivory · purple; the theme overrides these
  { name: "You", hsName: "Roodhart", fullName: "Rosa Roodhart", color: "#E0312B", isHuman: true, avatar: "./assets/avatars/avatar-human.svg?v=57" },
  { name: "Blaauw", fullName: "Mevrouw Blaauw van Draet", color: "#2F6FE6", isHuman: false, avatar: "./assets/avatars/avatar-pioneer.svg?v=57" },
  { name: "Geelen", short: "Geelen", fullName: "Kolonel Van Geelen", color: "#F7931E", isHuman: false, avatar: "./assets/avatars/avatar-sage.svg?v=57" },
  { name: "Groen", short: "Groen", fullName: "Dominee Groenewoud", color: "#1E9E8E", isHuman: false, avatar: "./assets/avatars/avatar-vector.svg?v=57" },
  // seats 5 and 6 (5–6 player games); colours come from the theme (see src/themes/seats.js)
  { name: "De Wit", fullName: "Mevrouw De Wit", color: "#EDE6D3", isHuman: false, avatar: "" },
  { name: "Pimpel", fullName: "Professor Pimpel", color: "#72309F", isHuman: false, avatar: "" },
];

const SQRT3 = Math.sqrt(3);
const BOARD_RADIUS = 2;
// Layout breakpoints (keep in sync with themes/base.css): phones = narrow OR short (landscape)
const MOBILE_MQ = "(max-width: 900px), (max-height: 500px)";
const LANDSCAPE_MQ = "(max-height: 500px) and (orientation: landscape)";
// v1.87: focus rings are for the keyboard only: a tap (or a script moving focus to Start Game / Skip) never leaves one behind.
// html[data-input="kbd"] switches on with the first Tab / arrow key and off again with the next pointer press (see coherence.css).
try {
  const de = document.documentElement;
  window.addEventListener("keydown", (e) => { if (["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " "].includes(e.key) && de.dataset.input !== "kbd") de.dataset.input = "kbd"; }, true);
  ["pointerdown", "touchstart", "mousedown"].forEach((t) => window.addEventListener(t, () => { if (de.dataset.input === "kbd") delete de.dataset.input; }, { capture: true, passive: true }));
} catch { /* no DOM (tests) */ }
const HARBOUR_FREE = 18; // v0.86: css px of open pier between a coast corner and its harbour pill (see _fitTarget)
const TURN_LIMIT = 500;

// ── AI Strategy Configuration ──────────────────────────────────────────
const AI_STRATEGY_CATEGORIES = {
  placement: {
    label: "Placement",
    levels: ["simple", "medium", "complex"],
    descriptions: {
      simple:  "Picks spots with highest dice probability only",
      medium:  "Weighs scarcity, diversity, ports, and spots rivals are heading for",
      complex: "Also targets missing resources, specific ports, avoids robber magnets",
    },
  },
  expansion: {
    label: "Expansion",
    levels: ["simple", "medium", "complex"],
    descriptions: {
      simple:  "Builds whatever it can afford in a fixed order; roads to the nearest spot",
      medium:  "Plans its next build (settlement, city or card) by points and production per expected turn, and saves cards for it",
      complex: "Same plan, plus races for Longest road and values reachable ports",
    },
  },
  trading: {
    label: "Trading",
    levels: ["none", "conservative", "balanced", "aggressive"],
    descriptions: {
      none:         "Never trades",
      conservative: "Bank and port trades only, when they bring its next build at least a turn closer",
      balanced:     "Bank/port trades plus fair player deals that bring its plan closer; refuses lopsided offers and never helps a leader",
      aggressive:   "Offers deals to everyone each turn, pays 2-for-1 to finish a build now, accepts small but real gains",
    },
  },
  devCards: {
    label: "Dev Cards",
    levels: ["none", "reactive", "strategic"],
    descriptions: {
      none:      "Never buys or plays dev cards",
      reactive:  "Buys with spare cards, plays when obviously useful; Monopoly on what it needs",
      strategic: "Chases Largest army, holds Monopoly for the biggest estimated haul of what it needs",
    },
  },
  awareness: {
    label: "Awareness",
    levels: ["none", "basic", "advanced"],
    descriptions: {
      none:     "Ignores who is winning; robber blocks the busiest opponent tile, steals at random",
      basic:    "Robs the richest opponent, won't trade with a leader",
      advanced: "Targets the leader on points, reads public card counts, shifts to points near the endgame",
    },
  },
};

// The bots (strategy dials, names, taglines) live in src/bots/registry.js: one list for this screen, the AI Lab, the Bots page and the review.
// AI_PRESETS (id -> dials) and AI_PRESET_INFO (id -> label, tagline, glyph) are views of it; "grandmaster" is in only while its flag is on.
const AI_PRESETS = presetStrategies();
const AI_PRESET_INFO = presetInfo();

// v1.11 Settings › Bots: the dials in plain words (label + one word per level)
const DIAL_WORDS = {
  placement: { label: "Where it settles", w: { simple: "Best numbers", medium: "Balanced", complex: "Plans ahead" } },
  expansion: { label: "How it builds", w: { simple: "Any build", medium: "Next best", complex: "Races roads" } },
  trading:   { label: "Trading", w: { none: "Never", conservative: "Bank", balanced: "Fair deals", aggressive: "Lots" } },
  devCards:  { label: "Dev cards", w: { none: "Never", reactive: "When handy", strategic: "Plans them" } },
  awareness: { label: "Reads the table", w: { none: "Ignores", basic: "Robs richest", advanced: "Hunts leader" } },
};

// Plain-language one-liners for each AI level, shown in the new-game screen
const AI_LEVEL_PLAIN = {
  placement: {
    simple:  "settles on the biggest numbers and ignores the rest.",
    medium:  "picks good numbers but also mixes resources and grabs useful ports.",
    complex: "also plans for resources it lacks, eyes 2:1 ports and dodges robber magnets.",
  },
  expansion: {
    simple:  "builds whatever it can afford, roads toward the nearest open spot.",
    medium:  "picks its next build (settlement, city or card) by what pays off soonest, and saves cards for it.",
    complex: "plans the same way, and also races for Longest road and ports it can reach.",
  },
  trading: {
    none:         "never trades.",
    conservative: "trades only with the bank or its ports, when that gets its next build a turn sooner.",
    balanced:     "also makes fair deals with players that help its plan; never helps the leader.",
    aggressive:   "offers deals every turn and pays 2-for-1 to finish a build, but never takes a bad deal.",
  },
  devCards: {
    none:      "never buys development cards.",
    reactive:  "buys with spare cards, plays a card when the use is obvious.",
    strategic: "chases Largest army and saves Monopoly for a big haul of what it needs.",
  },
  awareness: {
    none:     "ignores who is winning; robber just blocks the busiest tile.",
    basic:    "robs the richest opponent, won't trade with someone about to win.",
    advanced: "targets the leader, counts cards in the open and shifts gear near the end.",
  },
};
const AI_LEVEL_LABEL = { conservative: "Careful", aggressive: "Eager", simple: "Basic" }; // v0.87: "Basic", so the level never reads like the Simple bot
const AI_DIMENSION_HINT = {
  placement: "where it settles", expansion: "how it grows", trading: "how deal-happy",
  devCards: "knights, monopoly…", awareness: "watches others",
};

const DEFAULT_AI_STRATEGY = { ...AI_PRESETS.intermediate };

// Planner weights (see _aiPlan), tuned with the bot tournament harness:
//   devCard        value of a development card in VP (reactive); devStrategic: extra for strategic
//   prodVPPerCard  VP worth of one card of future production
//   turnsLeft      turns the planner assumes are left (advanced awareness reads the race instead)
//   etaOffset      goals are ranked by value / (ETA + etaOffset)
//   sideBuildDelay a build off the plan is fine if it delays the planned one by at most this many turns
//   roadPenalty    spot-ranking penalty per road needed (medium / complex expansion)
const AI_PLAN_WEIGHTS = {
  devCard: 0.85, devStrategic: 0.25, prodVPPerCard: 0.12, turnsLeft: 10, etaOffset: 1, sideBuildDelay: 0.5,
  roadPenalty: { medium: 0.45, complex: 0.4 },
};

// v0.87 AI Lab "Calculation" weights: strategy.w = { num, variety, scarcity, port, margin, road, prod,
// patience, card, leader }, each a multiplier on the term named in AI_WEIGHT_INFO (missing = 1). Only the
// lab sets them (your bot, and the same bot in its tournament games); with none set every score is
// computed exactly as before (multiplying by 1 is exact in floating point).
const NO_W = Object.freeze({});
const AI_WEIGHT_KEYS = ["num", "variety", "scarcity", "port", "margin", "road", "prod", "patience", "card", "leader"];
const aiW = (player) => player?.strategy?.w || NO_W;
// Planner weights with the lab multipliers applied (the shared table itself when none are set)
function aiPlanWeights(w) {
  if (!w || w === NO_W || !AI_WEIGHT_KEYS.some((k) => w[k] != null && w[k] !== 1)) return AI_PLAN_WEIGHTS;
  const B = AI_PLAN_WEIGHTS, k = (x) => w[x] ?? 1;
  return { ...B, devCard: B.devCard * k("card"), devStrategic: B.devStrategic * k("card"), prodVPPerCard: B.prodVPPerCard * k("prod"),
    etaOffset: B.etaOffset * k("patience"), roadPenalty: { medium: B.roadPenalty.medium * k("road"), complex: B.roadPenalty.complex * k("road") } };
}

// ── Game settings (new-game screen) ──
const DEFAULT_SETTINGS = {
  mode: "classic",          // "classic" | "rush"
  winPoints: 10,            // 5-15
  discardLimit: 7,          // 7-12: holding more than this on a 7 discards half
  friendlyRobber: false,    // robber can't hit players with <= 2 public VP
  dice: "random",           // "random" | "balanced" | "deck"
  map: "random",            // "random" | "balanced" | "beginner"
  board: "island",          // ⚓ "island" (basic) | "seafarers" (Heading for New Shores) | v1.99.3 "lake" | "isthmus" | "shape" (src/maps.js; 2-4 players)
  numBots: 3,               // 1-5 (4-5 bots: the 5–6 player island + Special Building Phase; Seafarers: 1-3)
  rushInterval: 8,          // seconds between automatic rolls (Rush; v0.93: 15 → 8 s, options 5 / 8 / 15)
  botStyleMode: "all",      // "all" | "each"
  allPreset: "intermediate",// preset applied to every bot ("custom" when hand-tuned)
  allStrategy: { ...AI_PRESETS.intermediate },
  perBot: ["builder", "trader", "shark", "builder", "trader"],
  humans: [false, false, false, false, false], // pass & play: seats 1-5 played by a person (Classic only)
  names: ["", "", "", "", "", ""],               // pass & play names per seat ("" = the seat's persona name)
  look: [0, 1, 2, 3, 4, 5], // v1.99.3 characters: look[seat] = the character (index into PLAYER_CONFIG, which fixes its colour) sitting in that seat; always a permutation of 0..5; seat 0 is you
};
const RUSH_INTERVALS = [5, 8, 15];
const RUSH_DISCARD_SECONDS = 20;
const RUSH_ROBBER_SECONDS = 30;
const RUSH_ROBBER_PICK_SECONDS = 20; // v2.00.6 the human has picked a tile / is choosing whom to rob: the 7 clock is topped up to this (never cut short by the 30 s that started with the 7)
const RUSH_CHOICE_MAX_MS = 45000; // v1.95: a dev card's sub-choice (Monopoly / Year of Plenty pick, free roads, Knight's robber) holds the Rush table this long at most
const RUSH_OFFER_MS = 6000;     // a bot's offer to you stays up this long (Rush game clock; v0.93: 10 → 6 s)
const RUSH_OFFER_FADE_MS = 700; // v0.93: the last stretch of an offer: the card fades out before it is auto-declined
const RUSH_READY_CAP_MS = 1000; // v0.93: once you are Ready the next roll comes within this (wall clock; bots never hold the table)
const RUSH_HURRY_TICK_MS = 300; // v0.93: bot tick while you are Ready (their last moves, back to back)
const RUSH_TICK_MS = [1000, 2000]; // v0.93: bot tick range otherwise (was 1.5–3.5 s; an 8 s roll leaves room for a few moves)
const RUSH_TRADE_NOTICE_MS = 3000;
const RUSH_TICKER_DWELL_MS = 1600; // v0.93: a Rush ticker line stays at least this long (readable before the next one) // v0.93: a bot↔bot trade stays in the ticker at most this long
const TRADE_LINE = /\btraded\b/; // "Blaauw traded 1 Wool with Groenewoud for 1 Ore." / "Blaauw traded 2 Lumber for 1 Ore." / "You traded with …"
const RUSH_OFFER_ROOM = 66;     // v0.93 phones: the board keeps this room above the hand for the whole Rush game (offers never resize it)
// v0.96 phone board fit (see _phoneFrame)
const LIVE_KEY = "colonist.live"; // v0.96 (sessionStorage): this tab is in a live game, so a reload resumes it
const TAP_REACH_PX = 22;       // v2.0.1: a tap reaches the nearest legal corner / road within 22 css px (a 44 px target) at every zoom
const TAP_SLOP_PX = 10;        // a finger that stays within this many css px of where it landed is a tap, not a pan
const TAP_AIM_MAX_MS = 1500;   // v2.0.1: a slow, careful tap on a legal spot still builds (was: the hold callout took it after 450 ms)
const HEX_HOLD_MS = 450;        // v0.96: press and hold a hex this long for its "who it pays" callout
const BOARD_MARGIN = 12;        // css px of breathing room between the land (with its harbour pills) and the HUD, the hand, the screen edges
const BANK_LOW = 5;             // v1.01: a hand card's bank label turns amber at this stock or less (red at 0)
const CORNER_ZONE_PX = 17;      // v2.0.38 css px around a legal corner where a tap means the corner, not the road beside it (half a ~34 px fingertip)
const BUILD_FIT_MIN = 0.8;        // v2.0.37 phones: the board may shrink to this share of its size to fit above the open build card (else it pans)
const HAND_LIP = 16;            // the hand's cards start this far below the top of its fan (--fan-h)
const OFFER_ROOM = 74, OFFER_MAX_COST = 0.06;
const PILL_MIN_FONT = 12.3;     // css px: a harbour pill's ratio ("2:1") never reads smaller than 12 px on a phone           // Rush: kept free of land above the hand's margin, where a trade offer card docks
const LANDSCAPE_HEX_PX = 25, LANDSCAPE_MAX_ZOOM = 1.45, LANDSCAPE_ZOOM_BELOW = 20; // landscape phones: a land fitted under 20 css px per hex (Seafarers) opens zoomed in to about 25
const LAND_BEACH_X = 0.98, LAND_BEACH_Y = 1.08; // a land hex with its beach, in hex radii from its centre
const HAND_MOVERS = new Set(["stole", "discarded", "traded", "bankTraded", "goldTaken", "goldStruck", "devPlayed", "produced", "received"]); // v2.0.11 events after which some hand is not what the chips last showed
const RUSH_DISCARD_LIMIT = 9;   // v0.93: Rush discards only above 9 cards on a 7 (Classic: settings.discardLimit, 7 by default)

/** Cards you may hold on a 7 without discarding: the setting, at least 9 in Rush. */
function discardLimitFor(s) {
  const lim = Number(s?.discardLimit) || 7;
  return s?.mode === "rush" ? Math.max(RUSH_DISCARD_LIMIT, lim) : lim;
}
const UNDO_MS = 8000; // a placement can be taken back for this long (builds that were not confirmed first)
const CONFIRM_MODES = ["always", "unsure", "never"];
const UNDO_MODES = ["timed", "always"]; // Settings > Game > Undo: 8 seconds (default) | Always (until something new happens)
const CONFIRM_TAP_GUARD_MS = 380; // a 2nd tap this soon on a picked spot is a double tap, never a confirm
const ROBBER_SETTLE_MS = 2800; // one victim (or none): the robber move resolves by itself after this
const SHORT_DEV = { knight: "Knight", roadBuilding: "Roads", yearOfPlenty: "Plenty", monopoly: "Monopoly" };
// v0.84: one line per card for the bubble over a selected card in the hand
const DEV_EFFECT = { knight: "move the robber, steal 1 card", roadBuilding: "2 free roads", yearOfPlenty: "take any 2 cards from the bank",
  monopoly: "everyone hands you 1 kind of resource", victoryPoint: "+1 point, kept secret" };
const CLASSIC_OFFER_MS = 8000; // Classic: a bot's offer is declined automatically after this (v0.86: 15 → 8 s, the bot's turn waits for it)
const OFFER_QUEUE_MAX = 3;     // Rush: the open offer card + at most 2 waiting behind it

const FRIENDLY_ROBBER_VP = 2;

function normalizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === "object" ? raw : {}) };
  s.mode = s.mode === "rush" ? "rush" : "classic";
  s.winPoints = clamp(Math.round(Number(s.winPoints)) || 10, 5, 15);
  s.discardLimit = clamp(Math.round(Number(s.discardLimit)) || 7, 7, 12);
  s.friendlyRobber = !!s.friendlyRobber;
  if (!["random", "balanced", "deck"].includes(s.dice)) s.dice = "random";
  if (!["random", "balanced", "beginner"].includes(s.map)) s.map = "random";
  s.board = isSeaBoard(s.board) || isMapBoard(s.board) ? s.board : "island"; // v2.0.1 + "randsea" // ⚓ + v1.99.3 "lake" | "isthmus" | "shape"
  // Seafarers (Heading for New Shores) is a 3-4 player scenario: at most 3 bots there
  s.numBots = clamp(Math.round(Number(s.numBots)) || 3, 1, isSeaBoard(s.board) || isMapBoard(s.board) ? 3 : PLAYER_CONFIG.length - 1);
  // v0.93: 5 / 8 / 15 s (older 10 → 8, 20 / 30 → 15); the old 15 s default moves to the new 8 s default once
  const ri = Number(s.rushInterval);
  if (!(Number(s.rushPace) >= 93) && ri === 15) s.rushInterval = DEFAULT_SETTINGS.rushInterval;
  else if (!RUSH_INTERVALS.includes(ri)) s.rushInterval = Number.isFinite(ri) && ri > 0 ? RUSH_INTERVALS.reduce((a, b) => (Math.abs(b - ri) < Math.abs(a - ri) ? b : a)) : DEFAULT_SETTINGS.rushInterval;
  s.rushInterval = Number(s.rushInterval);
  s.rushPace = 93;
  s.botStyleMode = s.botStyleMode === "each" ? "each" : "all";
  if (!AI_PRESET_INFO[s.allPreset]) s.allPreset = "intermediate";
  const strat = { ...DEFAULT_AI_STRATEGY, ...(s.allStrategy || {}) };
  Object.keys(AI_STRATEGY_CATEGORIES).forEach((k) => {
    if (!AI_STRATEGY_CATEGORIES[k].levels.includes(strat[k])) strat[k] = DEFAULT_AI_STRATEGY[k];
  });
  s.allStrategy = strat;
  const per = Array.isArray(s.perBot) ? s.perBot : [];
  s.perBot = DEFAULT_SETTINGS.perBot.map((d, i) => (AI_PRESETS[per[i]] ? per[i] : d));
  // Pass & play: which other seats a person plays (never in Rush), and their names
  const hum = Array.isArray(s.humans) ? s.humans : [];
  s.humans = DEFAULT_SETTINGS.humans.map((_, i) => s.mode !== "rush" && !!hum[i]);
  const nm = Array.isArray(s.names) ? s.names : [];
  s.names = DEFAULT_SETTINGS.names.map((_, i) => String(nm[i] ?? "").replace(/\s+/g, " ").trim().slice(0, 14));
  s.look = cleanLook(s.look); // a save from before v1.99.3 has none: the default characters
  return s;
}

/** Pass & play: more than one person at the table with these settings. */
function hotseatOn(s) {
  return !!s && s.mode !== "rush" && (s.humans || []).slice(0, s.numBots).some(Boolean);
}

/** Who sits in a seat: a person or a bot, and the name shown (pass & play: the chosen name, else the persona). */
function seatSpec(s, id) {
  const cfg = PLAYER_CONFIG[cleanLook(s?.look)[id]]; // v1.99.3: the character in this seat (its name, portrait and colour)
  const isHuman = id === 0 || (s?.mode !== "rush" && !!s?.humans?.[id - 1]);
  const botName = cfg === PLAYER_CONFIG[0] ? cfg.hsName : cfg.name; // Rosa is "You" only in seat 0; as a bot she is Roodhart
  if (!isHuman || !hotseatOn(s)) return isHuman && id === 0 ? { isHuman, name: "You", short: undefined } : { isHuman, name: botName, short: cfg.short };
  const name = (s.names?.[id] || "").trim() || `Player ${id + 1}`; // pass & play: chosen name, else "Player 2" (never a bot's name)
  return { isHuman, name, short: name === botName ? cfg.short : name.length > 9 ? `${name.slice(0, 8)}…` : undefined };
}

// Which preset (if any) a strategy object matches exactly
function presetForStrategy(strategy) {
  if (!strategy) return null;
  const keys = Object.keys(AI_STRATEGY_CATEGORIES);
  const match = Object.entries(AI_PRESETS).find(([, p]) => keys.every((k) => p[k] === strategy[k]) && (p.policy || "score") === (strategy.policy || "score"));
  return match ? match[0] : "custom";
}

// All 36 ordered two-dice outcomes, shuffled (balanced dice / event deck)
function createDiceDeck() {
  const cards = [];
  for (let a = 1; a <= 6; a += 1) for (let b = 1; b <= 6; b += 1) cards.push([a, b]);
  return shuffle(cards);
}

function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeEmptyResources() {
  return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
}

function makeFullBank(size = BANK_SIZE) {
  return Object.fromEntries(RESOURCES.map((r) => [r, size]));
}

function makeEmptyDevCards() {
  return { knight: 0, roadBuilding: 0, yearOfPlenty: 0, monopoly: 0 };
}

function sumResources(resources) {
  return RESOURCES.reduce((acc, resource) => acc + resources[resource], 0);
}

function resourceString(resources) {
  const parts = RESOURCES.filter(r => resources[r] > 0).map(r => `${resources[r]} ${RESOURCE_LABEL[r]}`);
  return parts.length ? parts.join(", ") : "nothing";
}

function copyResources(resources) {
  const copy = makeEmptyResources();
  RESOURCES.forEach((r) => {
    copy[r] = resources[r];
  });
  return copy;
}

function hasResources(resources, cost) {
  return Object.entries(cost).every(([type, amount]) => resources[type] >= amount);
}

function missingCostString(resources, cost) {
  const missing = Object.entries(cost)
    .map(([type, amount]) => {
      const deficit = Math.max(0, amount - resources[type]);
      if (deficit <= 0) return null;
      return `${deficit} ${RESOURCE_LABEL[type]}`;
    })
    .filter(Boolean);
  return missing.length ? missing.join(", ") : "";
}

function payCost(resources, cost) {
  Object.entries(cost).forEach(([type, amount]) => {
    resources[type] -= amount;
  });
}

function pointKey(point) {
  return `${Math.round(point.x * 10) / 10},${Math.round(point.y * 10) / 10}`;
}

function edgeKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function axialToPixel(q, r, size, cx, cy) {
  return {
    x: cx + size * SQRT3 * (q + r / 2),
    y: cy + size * 1.5 * r,
  };
}

function getHexCorners(center, size) {
  const corners = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = ((60 * i - 30) * Math.PI) / 180;
    corners.push({
      x: center.x + size * Math.cos(angle),
      y: center.y + size * Math.sin(angle),
    });
  }
  return corners;
}

function createAxialHexes(radius) {
  const hexes = [];
  for (let q = -radius; q <= radius; q += 1) {
    for (let r = -radius; r <= radius; r += 1) {
      const s = -q - r;
      if (Math.abs(s) <= radius) {
        hexes.push({ q, r });
      }
    }
  }
  return hexes;
}

// ⚓ layout: Seafarers hex list; big: the 30-hex 5–6 player island (src/six.js) instead of the 19-hex one
// shaped: a map board (src/maps.js) - the layout is centred in the frame and, with more than 5 rows, drawn with smaller hexes (like the 7-row 5-6 player island)
function createBoardGeometry(canvasWidth, canvasHeight, layout = null, big = false, shaped = false) {
  const aspect = canvasWidth / canvasHeight;
  // On tall screens (mobile portrait), allow larger hexes by loosening the width constraint
  const wDiv = aspect < 1 ? 11 : 14.5;
  const hDiv = aspect < 1 ? 7.6 : 8.2;
  // the big island has 7 rows instead of 5: smaller hexes keep it about the same size in world units
  const shapeRows = shaped && layout ? Math.max(...layout.map((a) => a.r)) - Math.min(...layout.map((a) => a.r)) + 1 : 5;
  const hexSize = Math.min(canvasWidth / wDiv, canvasHeight / hDiv) * (big ? 5 / 7 : shapeRows > 5 ? 5 / shapeRows : 1);
  const centerX = canvasWidth * 0.46;
  const centerY = canvasHeight * 0.5;

  const nodeByKey = new Map();
  const edgeByKey = new Map();
  const nodes = [];
  const edges = [];
  const hexes = [];

  const createNode = (point) => {
    const key = pointKey(point);
    if (nodeByKey.has(key)) return nodeByKey.get(key);
    const id = nodes.length;
    nodes.push({
      id,
      x: point.x,
      y: point.y,
      owner: null,
      structure: null,
      adjacentHexes: [],
      edgeIds: [],
      neighbors: [],
      ports: [],
    });
    nodeByKey.set(key, id);
    return id;
  };

  const createEdge = (a, b) => {
    const key = edgeKey(a, b);
    if (edgeByKey.has(key)) return edgeByKey.get(key);
    const id = edges.length;
    edges.push({ id, nodes: [a, b], owner: null, hexIds: [] });
    edgeByKey.set(key, id);
    nodes[a].edgeIds.push(id);
    nodes[b].edgeIds.push(id);
    return id;
  };

  let originX = big && !layout ? centerX + hexSize * SQRT3 * BIG_CENTER_SHIFT : centerX, originY = centerY;
  if (shaped && layout) { // the middle of the layout's box sits at the middle of the frame
    const xs = layout.map((a) => a.q + a.r / 2), rs = layout.map((a) => a.r);
    originX = centerX - hexSize * SQRT3 * (Math.min(...xs) + Math.max(...xs)) / 2;
    originY = centerY - hexSize * 1.5 * (Math.min(...rs) + Math.max(...rs)) / 2;
  }
  for (const axial of layout || (big ? bigAxialHexes() : createAxialHexes(BOARD_RADIUS))) {
    const center = axialToPixel(axial.q, axial.r, hexSize, originX, originY);
    const corners = getHexCorners(center, hexSize);
    const nodeIds = corners.map(createNode);
    const edgeIds = [];
    const hexId = hexes.length;
    for (let i = 0; i < 6; i += 1) {
      const edgeId = createEdge(nodeIds[i], nodeIds[(i + 1) % 6]);
      edgeIds.push(edgeId);
      if (!edges[edgeId].hexIds.includes(hexId)) {
        edges[edgeId].hexIds.push(hexId);
      }
    }
    nodeIds.forEach((nodeId) => nodes[nodeId].adjacentHexes.push(hexId));
    hexes.push({
      id: hexId,
      q: axial.q,
      r: axial.r,
      center,
      corners,
      nodes: nodeIds,
      edges: edgeIds,
      resource: null,
      number: null,
      ...(axial.kind ? { kind: axial.kind, key: axial.key, island: axial.island !== undefined ? axial.island : { L: 0, W: 1, S: 2, E: 3 }[axial.kind] ?? null } : {}), // ⚓
      ...(axial.lake ? { lake: true } : {}), ...(axial.neck ? { neck: true } : {}), // v1.99.3 map boards: the lake is the desert drawn as water, the neck is the isthmus's desert
    });
  }

  edges.forEach((edge) => {
    const [a, b] = edge.nodes;
    if (!nodes[a].neighbors.includes(b)) nodes[a].neighbors.push(b);
    if (!nodes[b].neighbors.includes(a)) nodes[b].neighbors.push(a);
  });

  return { hexSize, centerX, centerY, hexes, nodes, edges };
}

// Official beginner layout, rows top to bottom (pointy-top hexes, rows = axial r)
const BEGINNER_LAYOUT = [
  ["ore", 10], ["sheep", 2], ["wood", 9],
  ["wheat", 12], ["brick", 6], ["sheep", 4], ["brick", 10],
  ["wheat", 9], ["wood", 11], ["desert", null], ["wood", 3], ["ore", 8],
  ["wood", 8], ["ore", 3], ["wheat", 4], ["sheep", 5],
  ["brick", 5], ["wheat", 6], ["sheep", 11],
];

function hexNeighborSets(geometry) {
  const hexNeighbors = geometry.hexes.map(() => new Set());
  geometry.edges.forEach((edge) => {
    if (edge.hexIds.length === 2) {
      hexNeighbors[edge.hexIds[0]].add(edge.hexIds[1]);
      hexNeighbors[edge.hexIds[1]].add(edge.hexIds[0]);
    }
  });
  return hexNeighbors;
}

// Map setting: "random" | "balanced" | "beginner". Returns the robber (desert) hex id.
function assignTiles(geometry, mapMode = "random") {
  if (mapMode === "beginner") {
    const ordered = [...geometry.hexes].sort((a, b) => a.r - b.r || a.q - b.q);
    let desertId = 0;
    ordered.forEach((hex, i) => {
      hex.resource = BEGINNER_LAYOUT[i][0];
      hex.number = BEGINNER_LAYOUT[i][1];
      if (hex.resource === "desert") desertId = hex.id;
    });
    return desertId;
  }
  if (mapMode === "balanced") return assignBalancedTiles(geometry);
  return assignRandomTiles(geometry);
}

// Pips (number of dice combos out of 36) per number token
function tokenPips(number) {
  return number ? 6 - Math.abs(7 - number) : 0;
}

// Fair map: no adjacent 6/8, no adjacent equal numbers or 2/12, no 3 same tiles in a cluster,
// and every resource's pips close to its fair share (no resource hogs the good numbers).
function assignBalancedTiles(geometry) {
  const hexNeighbors = hexNeighborSets(geometry);
  let best = null;
  let bestScore = Infinity;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    assignRandomTiles(geometry);
    const hexes = geometry.hexes;
    // Hard constraints on number placement
    let ok = true;
    for (const hex of hexes) {
      if (!hex.number) continue;
      for (const nid of hexNeighbors[hex.id]) {
        const n = hexes[nid].number;
        if (!n) continue;
        if (n === hex.number || (tokenPips(n) === 1 && tokenPips(hex.number) === 1)) { ok = false; break; }
      }
      if (!ok) break;
    }
    if (!ok) continue;
    // Pip spread: each resource's average pips per tile vs the board average (58 / 18)
    const pips = {};
    const counts = {};
    hexes.forEach((hex) => {
      if (hex.resource === "desert") return;
      pips[hex.resource] = (pips[hex.resource] || 0) + tokenPips(hex.number);
      counts[hex.resource] = (counts[hex.resource] || 0) + 1;
    });
    const avg = 58 / 18;
    let score = 0;
    let maxDev = 0;
    RESOURCES.forEach((r) => {
      const dev = Math.abs(pips[r] / counts[r] - avg);
      score += dev * dev;
      maxDev = Math.max(maxDev, dev);
    });
    if (score < bestScore) {
      bestScore = score;
      best = hexes.map((h) => ({ resource: h.resource, number: h.number }));
    }
    if (maxDev <= 0.6) break;
  }
  let desertId = 0;
  if (best) {
    geometry.hexes.forEach((hex, i) => {
      hex.resource = best[i].resource;
      hex.number = best[i].number;
    });
  }
  geometry.hexes.forEach((hex) => { if (hex.resource === "desert") desertId = hex.id; });
  return desertId;
}

function assignRandomTiles(geometry) {
  const resourcePool = [
    "wood", "wood", "wood", "wood",
    "brick", "brick", "brick",
    "sheep", "sheep", "sheep", "sheep",
    "wheat", "wheat", "wheat", "wheat",
    "ore", "ore", "ore",
    "desert",
  ];

  // Build hex adjacency map via shared edges
  const hexNeighbors = geometry.hexes.map(() => new Set());
  geometry.edges.forEach((edge) => {
    if (edge.hexIds.length === 2) {
      hexNeighbors[edge.hexIds[0]].add(edge.hexIds[1]);
      hexNeighbors[edge.hexIds[1]].add(edge.hexIds[0]);
    }
  });

  // Shuffle resources with constraint: no 3+ adjacent tiles of same resource
  let robberHexId = 0;
  for (let attempt = 0; attempt < 300; attempt++) {
    const resources = shuffle([...resourcePool]);
    let valid = true;
    // Assign temporarily
    geometry.hexes.forEach((hex, idx) => {
      hex.resource = resources[idx];
    });
    // Check: for each hex, count how many neighbors share the same resource
    for (let i = 0; i < geometry.hexes.length; i++) {
      const res = geometry.hexes[i].resource;
      if (res === "desert") continue;
      let sameCount = 0;
      for (const nid of hexNeighbors[i]) {
        if (geometry.hexes[nid].resource === res) sameCount++;
      }
      // If a hex has 2+ neighbors of the same type, it forms a cluster of 3
      if (sameCount >= 2) { valid = false; break; }
    }
    if (valid) break;
  }

  geometry.hexes.forEach((hex, idx) => {
    if (hex.resource === "desert") {
      hex.number = null;
      robberHexId = idx;
    }
  });

  // Assign numbers ensuring 6 and 8 are never adjacent
  const numbers = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  const nonDesertHexIds = geometry.hexes.filter(h => h.resource !== "desert").map(h => h.id);

  for (let attempt = 0; attempt < 200; attempt++) {
    const shuffled = shuffle([...numbers]);
    let valid = true;
    nonDesertHexIds.forEach((hexId, i) => {
      geometry.hexes[hexId].number = shuffled[i];
    });
    for (const hexId of nonDesertHexIds) {
      const num = geometry.hexes[hexId].number;
      if (num !== 6 && num !== 8) continue;
      for (const neighborId of hexNeighbors[hexId]) {
        const nNum = geometry.hexes[neighborId].number;
        if (nNum === 6 || nNum === 8) { valid = false; break; }
      }
      if (!valid) break;
    }
    if (valid) break;
  }

  return robberHexId;
}

function assignPorts(geometry) {
  const coastalEdges = geometry.edges.filter((edge) => edge.hexIds.length === 1);

  // Sort coastal edges by angle from center for even spacing
  const cx = geometry.centerX;
  const cy = geometry.centerY;
  coastalEdges.forEach(edge => {
    const p1 = geometry.nodes[edge.nodes[0]];
    const p2 = geometry.nodes[edge.nodes[1]];
    edge._angle = Math.atan2((p1.y + p2.y) / 2 - cy, (p1.x + p2.x) / 2 - cx);
  });
  coastalEdges.sort((a, b) => a._angle - b._angle);

  // Pick 9 evenly spaced edges around the coast
  const totalCoastal = coastalEdges.length;
  const step = totalCoastal / 9;
  const offset = Math.floor(Math.random() * Math.floor(step));
  const chosen = [];
  for (let i = 0; i < 9; i++) {
    const idx = Math.floor(offset + i * step) % totalCoastal;
    chosen.push(coastalEdges[idx]);
  }

  const portTypes = shuffle(["any", "any", "any", "any", "wood", "brick", "sheep", "wheat", "ore"]);
  const ports = [];
  chosen.forEach((edge, idx) => {
    const type = portTypes[idx];
    ports.push({ edgeId: edge.id, type, nodes: edge.nodes });
    edge.nodes.forEach((nodeId) => {
      geometry.nodes[nodeId].ports.push(type);
    });
  });
  return ports;
}

function createDevelopmentDeck() {
  return shuffle(deckList(DEV_DECK));
}

function chooseRandomWeighted(candidates) {
  const total = candidates.reduce((acc, c) => acc + c.weight, 0);
  if (total <= 0) return candidates[Math.floor(Math.random() * candidates.length)];
  let value = Math.random() * total;
  for (const candidate of candidates) {
    value -= candidate.weight;
    if (value <= 0) return candidate;
  }
  return candidates[candidates.length - 1];
}

function distancePointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  const t = ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  const x = x1 + clamped * dx;
  const y = y1 + clamped * dy;
  return Math.hypot(px - x, py - y);
}

// ⚓ Seafarers: for planning, a gold field counts as the resource the player is shortest of
function prodRes(hex, inc) {
  if (hex.resource !== "gold") return hex.resource;
  let best = "wheat";
  RESOURCES.forEach((r) => { if ((inc[r] || 0) < (inc[best] || 0)) best = r; });
  return best;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

class ColonistFullGame extends GameCore {
  static host = BROWSER_HOST; // the static helpers (saved settings) read the page's storage
  constructor() {
    super(BROWSER_HOST);
    this.events = createEmitter(); // step 5: every fact the rules produce goes through this one emitter (src/core/events.js)
    this._installEventSubscribers();
    this.canvas = document.querySelector("#board");
    this.ctx = this.canvas.getContext("2d");
    this.logContainer = document.querySelector("#log");
    this.railLog = document.querySelector("#railLog");
    this.logToggle = document.querySelector("#logToggle");
    this.scoreboard = document.querySelector("#scoreboard");
    this.toastStack = document.querySelector("#toastStack");
    this.leftPlayerPanel = document.querySelector("#leftPlayerPanel");
    this.rightPlayerPanel = document.querySelector("#rightPlayerPanel");
    this.resourceCardStrip = document.querySelector("#resourceCardStrip");
    this.handStrip = document.querySelector("#handStrip");
    this.bankStrip = document.querySelector("#bankStrip");
    this.actionPrompt = document.querySelector("#actionPrompt");
    this.actionPromptAvatar = document.querySelector("#actionPromptAvatar");
    this.actionPromptText = document.querySelector("#actionPromptText");
    this.actionPromptBuild = document.querySelector("#actionPromptBuild");

    this.nextTurnBtn = document.querySelector("#nextTurnBtn");
    this.autoplayBtn = document.querySelector("#autoplayBtn");
    this.resetBtn = document.querySelector("#resetBtn");
    this.resetViewBtn = document.querySelector("#resetViewBtn");
    this.rollDiceBtn = document.querySelector("#rollDiceBtn");
    this.endTurnBtn = document.querySelector("#endTurnBtn");
    this.buildRoadBtn = document.querySelector("#buildRoadBtn");
    this.buildSettlementBtn = document.querySelector("#buildSettlementBtn");
    this.buildCityBtn = document.querySelector("#buildCityBtn");
    this.buyDevBtn = document.querySelector("#buyDevBtn");
    this.playDevBtn = document.querySelector("#playDevBtn");
    this.devCardPicker = document.querySelector("#devCardPicker");
    this.devPickerCards = document.querySelector("#devPickerCards");
    this.playKnightBtn = document.querySelector("#playKnightBtn");
    this.playRoadBuildingBtn = document.querySelector("#playRoadBuildingBtn");
    this.playYearOfPlentyBtn = document.querySelector("#playYearOfPlentyBtn");
    this.playMonopolyBtn = document.querySelector("#playMonopolyBtn");
    this.tradeBankBtn = document.querySelector("#tradeBankBtn");
    this._buildTradeSheet();
    this.giveResourceSelect = document.querySelector("#giveResourceSelect");
    this.getResourceSelect = document.querySelector("#getResourceSelect");
    this.speedRange = document.querySelector("#speedRange");
    this.victimPanel = document.querySelector("#victimPanel");
    this.victimOptionsEl = document.querySelector("#victimOptions");
    // Trade modal elements
    this.tradeModal = document.querySelector("#tradeModal");
    this.tradeModalClose = document.querySelector("#tradeModalClose");
    this.tradeExecuteBtn = document.querySelector("#tradeExecuteBtn");
    this.tradeOfferGrid = document.querySelector("#tradeOfferGrid");
    this.tradeRequestGrid = document.querySelector("#tradeRequestGrid");
    this.tradeProposalBtn = document.querySelector("#tradeProposalBtn");
    this.tradeProposalResult = document.querySelector("#tradeProposalResult");
    // Incoming trade elements
    this.incomingTradePanel = document.querySelector("#incomingTradePanel");
    this.incomingTradeHeader = document.querySelector("#incomingTradeHeader");
    this.incomingTradeBody = document.querySelector("#incomingTradeBody");
    this.acceptTradeBtn = document.querySelector("#acceptTradeBtn");
    this.rejectTradeBtn = document.querySelector("#rejectTradeBtn");
    this.pendingIncomingTrade = null;
    this.tradeOffer = makeEmptyResources();
    this.tradeRequest = makeEmptyResources();
    this.tradeLocked = false; // set while a player-trade proposal awaits confirmation
    this.pendingRobberFlow = null; // { rollerId, discards: [{ playerId, count }] } during a 7
    // Supply overview
    this.supplyOverview = document.querySelector("#supplyOverview");
    // Persistent dice display
    this.lastDiceDisplay = document.querySelector("#lastDiceDisplay");
    this.lastDice = null; // { d1, d2 }
    this.lastRollPlayer = null;
    // Discard panel
    this.discardPanel = document.querySelector("#discardPanel");
    this.discardInfo = document.querySelector("#discardInfo");
    this.discardCards = document.querySelector("#discardCards");
    this.discardSelected = document.querySelector("#discardSelected");
    this.discardConfirmBtn = document.querySelector("#discardConfirmBtn");
    this.pendingDiscard = null; // { player, count, selected: {} }
    // Build cost reference
    this.costReference = document.querySelector("#costReference");
    this.costRefItems = document.querySelector("#costRefItems");
    this._initCostReference();
    // AI strategy panel
    this.aiStrategyPanel = document.querySelector("#aiStrategyPanel");
    this._applyAllStrategies = true;
    // Analysis mode (Settings › Game): the bots' candidate scores on the board + Pause / Step (src/ai-analysis.js)
    this._initAnalysis();

    // Sound engine
    this.soundToggle = document.querySelector("#soundToggle");
    this.soundEnabled = true;
    try { this.soundEnabled = localStorage.getItem("colonist_sound") !== "off"; } catch (_) {}
    this.sound = new SoundEngine({ enabled: () => this.soundEnabled });
    this.volumeRange = document.querySelector("#volumeRange");
    this.volumeValue = document.querySelector("#volumeValue");
    const syncVolumeUi = () => {
      if (!this.volumeRange) return;
      this.volumeRange.disabled = !this.soundEnabled;
      this.volumeRange.closest(".st-volume")?.classList.toggle("off", !this.soundEnabled);
      if (this.volumeValue) this.volumeValue.textContent = `${Math.round(this.sound.volume * 100)}%`;
    };
    if (this.soundToggle) {
      this.soundToggle.checked = this.soundEnabled;
      this.soundToggle.addEventListener("change", () => {
        this.soundEnabled = this.soundToggle.checked;
        try { localStorage.setItem("colonist_sound", this.soundEnabled ? "on" : "off"); } catch (_) {}
        syncVolumeUi();
        if (this.soundEnabled) this.sfx.click();
      });
    }
    if (this.volumeRange) {
      this.volumeRange.value = String(Math.round(this.sound.volume * 100));
      this.volumeRange.addEventListener("input", () => { this.sound.setVolume(Number(this.volumeRange.value) / 100); syncVolumeUi(); });
      // a short preview when the thumb is released
      this.volumeRange.addEventListener("change", () => this.sfx.buildSettlement());
    }
    syncVolumeUi();
    this._rushTickSec = null;

    // Settings › Game: "Confirm builds" Always / When unsure / Never (v1.20). Nothing stored = When unsure.
    // The v1.0x checkbox maps on: on = Always, off = When unsure.
    this.confirmMode = null;
    try {
      const m = localStorage.getItem("colonist.confirmMode"), old = localStorage.getItem("colonist.confirmPlacements");
      this.confirmMode = CONFIRM_MODES.includes(m) ? m : old === "on" ? "always" : old === "off" ? "unsure" : null;
    } catch (_) {}
    // Settings > Game > Undo: "timed" (8 s, the default; nothing stored) | "always" (every build of this turn, last first, until something new happens)
    this.undoMode = "timed";
    try { if (localStorage.getItem("colonist.undoMode") === "always") this.undoMode = "always"; } catch (_) {}
    this._cbAt = 0;
    this._renderConfirmSetting();
    this.undoState = null; // the last placement that can still be taken back (see undoLast)
    this.undoStack = [];   // "Undo always": the placements before it, oldest first (undoState is the newest)
    this.trayMode = null;  // phones: "build" | "cards" while that tray replaces the dock buttons
    this.devPick = null;   // Year of Plenty / Monopoly picks in the dock: { type, count, picks, limits }

    this.maxLogEntries = 260;
    this.maxToasts = 4;
    this.autoplayInterval = null;
    this.aiTurnTimeout = null;
    this.gameGen = 0; // bumped on reset/load; delayed callbacks from older games are ignored
    this._timers = new Set();
    this.settings = normalizeSettings(ColonistFullGame.loadLastSettings());
    this.rush = null; // Rush-mode state (null in Classic)
    this.diceDeck = [];
    this.lastDiceTotal = null;
    this.rushHud = document.querySelector("#rushHud");
    this.rushReadyBtn = document.querySelector("#rushReadyBtn");
    this.rushOffersEl = document.querySelector("#rushOffers");
    this.rushSevenPanel = document.querySelector("#rushSevenPanel");
    this.modeBadge = document.querySelector("#modeBadge");
    this.bank = makeFullBank();
    this.robberBusy = false; // true while a 7/Knight robber flow waits on the human
    this.turnSerial = 0; // bumped each endTurn; used to invalidate stale trade buttons
    this.animTime = 0;
    this.lastAnimationTs = 0;
    this.animationFrame = null;
    this.highlightRoll = null; // { number, startTime } — highlights hexes with rolled number
    this.placementAnims = []; // [{ x, y, type, startTime }] — build placement pop animations
    this.boardWidth = Number(this.canvas.getAttribute("width")) || 1100;
    this.boardHeight = Number(this.canvas.getAttribute("height")) || 560;
    this.pixelRatio = 1;
    this.view = { offsetX: 0, offsetY: 0, scale: 1 };
    this.dragState = { pending: false, active: false, startX: 0, startY: 0, baseOffsetX: 0, baseOffsetY: 0 };
    this.hoverHexId = null;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.hoverPointer = { x: 0, y: 0 };
    this.hoverTooltip = "";

    this._initTheme();
    this.configureCanvasResolution();
    this.fitCanvasToContainer();
    this.populateResourceSelects();
    this.bindControls();
    this._bindThemeUI();
    this.onboarding = new Onboarding(this, { costs: COSTS, labels: RESOURCE_LABEL });
    this.dailyUi = new DailyUi(this);
    this.home = new Home(this, {
      saved: () => this._savedSummary(),
      last: () => normalizeSettings(ColonistFullGame.loadLastSettings()),
      introSeen,
      onContinue: () => this.continueSavedGame(),
      onStartLast: () => this.startNewGame(normalizeSettings(ColonistFullGame.loadLastSettings())),
      onAdjust: () => this._showDifficultyModal(),
      deps: () => this._shellDeps(),
      historyCount: () => this.hist?.count ?? null,
    });
    this.menu = new GameMenu(this, {
      onHome: () => this.goHome(),
      onGiveUp: () => this.dailyUi.giveUpSheet(),
      onNewGame: () => this._showDifficultyModal(),
      onSettings: () => this.settingsUI.open("look", { from: "pause" }),
      onIntro: () => this.onboarding.showIntro(0, false),
      onStats: () => this.liveStatsOpen(),
    });
    const oldSlot = this.histOldSlot(); // read now: the resetGame() below clears a finished game
    this.hist.open().then(() => this.histMigrate(oldSlot)).then(() => { if (this.home?.open) this.home.render(); }); // the last game of the old storage becomes the first past game
    // Every launch opens on the home screen. A saved game is restored behind it but held (no bots,
    // no Rush clock, nothing saved) until Continue; without one a fresh board waits behind it.
    this.onboardingHold = true;
    this._homeSave = this._hasResumableSave() && this.loadFromStorage();
    if (!this._homeSave) this.resetGame();
    this._buildStrategyUI();
    this.startAnimationLoop();
    // v0.96: a RELOAD of a running game (the tab was in a live game: colonist.live in this tab's session storage) goes
    // straight back into it; a fresh launch still opens on Home (Continue)
    if (this._homeSave && this._wasLive()) { this.continueSavedGame(); return; }
    if (this._dailyBoot?.()) return; // a reload in the middle of a daily run goes back into it
    this.home.show();
  }

  /** This tab was in a live game when it was reloaded (set while a game runs, cleared on Home). */
  _wasLive() { try { return sessionStorage.getItem(LIVE_KEY) === "1"; } catch (_) { return false; } }
  _markLive(on) { try { if (on) sessionStorage.setItem(LIVE_KEY, "1"); else sessionStorage.removeItem(LIVE_KEY); } catch (_) { /* private mode */ } }

  /** Leave the home hold (a game is started, or bots take over). */
  _releaseOnboarding(resume = true) {
    if (!this.onboardingHold) return;
    if (resume && this._homeSave) { this.continueSavedGame(); return; } // e.g. "Watch bots play" from home: the held save goes live
    this.onboardingHold = false;
    this._homeSave = false;
    this.uiPaused = false;
    this.home?.close();
    this.onboarding?.close();
    if (this._chipEnterPending) window.setTimeout(() => { if (!this.onboardingHold) this._playStripEntrance(); }, 120);
    if (resume && this.setupPhase && !this.setupAction) this.processSetupQueue();
  }

  /** A stored, unfinished game that Continue can resume. */
  _hasResumableSave() {
    try {
      const raw = localStorage.getItem(ColonistFullGame.STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      return data && data.winnerId == null;
    } catch (_) { return false; }
  }

  /** v1.99.3: the characters the NEXT game starts with (the New game settings; the game on screen keeps its own). */
  _nextLook() { return normalizeSettings(ColonistFullGame.loadLastSettings()).look; }
  /** Settings > You: your portrait in the character you picked for the next game. */
  profileAvatarHtml() { return avatarChar(this._nextLook()[0], "sh-av"); }
  /** Settings > You > Change: the character sheet (grid of characters + your name), saved at once for the next game. */
  openCharacterSheet(o = {}) {
    const last = normalizeSettings(ColonistFullGame.loadLastSettings());
    return openCharacterSheet({ look: last.look, numBots: last.numBots, onClose: o.onClose,
      onLook: (look) => ColonistFullGame.saveLastSettings({ ...normalizeSettings(ColonistFullGame.loadLastSettings()), look }) });
  }

  /** What the home screen shows on its Continue button (null: nothing to continue). */
  _savedSummary() {
    if (!this._homeSave || this.winner || !this.players?.length) return null;
    return {
      mode: (this.isRush() || this.settings?.mode === "rush" ? "Rush" : "Classic") + (this.sea ? " · " + this.seaLabel() : ""), // ⚓
      turn: this.turn || 1,
      players: this.players.map((p) => ({ name: p.name, seat: p.id, vp: p.isHuman && !this.hotseat ? p.victoryPoints : (p.publicVictoryPoints ?? p.victoryPoints) })),
    };
  }

  /** Home › Continue: the held save is loaded again, now live (bots, Rush clock, saving resume). */
  continueSavedGame() {
    this._markLive(true);
    this.onboardingHold = false;
    this._homeSave = false;
    this.uiPaused = false;
    this.home.close();
    this.onboarding?.close();
    this._chipEnterPending = true;
    if (!this.loadFromStorage()) this.resetGame();
    window.setTimeout(() => { if (this._chipEnterPending) this._playStripEntrance(); }, 120);
    this._buildStrategyUI();
  }

  /** Menu › Home: save and pause the game, then show the home screen (Continue picks it up again). */
  goHome() {
    this.menu?.close();
    this.settingsUI?.close();
    document.querySelector(".newgame-modal")?.remove();
    try { this.closeTradeModal?.(); this.hideDevCardPicker?.(); this.toggleLog?.(false); this._syncScrim?.(); } catch (_) { /* nothing open */ }
    if (!this.onboardingHold && !this.winner) this.saveToStorage();
    this._homeSave = !this.winner && this._hasResumableSave();
    this._markLive(false);
    this._cancelPendingWork();
    this.onboardingHold = true;
    this.uiPaused = true;
    this.home.show();
  }

  /** Canvas backing-store ratio: up to 3x for the SVG-art renderer (crisp tiles when zoomed on phones). */
  _targetPixelRatio() {
    return clamp(window.devicePixelRatio || 1, 1, this.theme?.canvasArt ? 3 : 2);
  }

  configureCanvasResolution() {
    this.pixelRatio = this._targetPixelRatio();
    this.canvas.width = Math.round(this.boardWidth * this.pixelRatio);
    this.canvas.height = Math.round(this.boardHeight * this.pixelRatio);
    this.canvas.style.width = this.boardWidth + "px";
    this.canvas.style.height = this.boardHeight + "px";
    this.ctx.imageSmoothingEnabled = true;
  }

  fitCanvasToContainer() {
    const container = this.canvas.parentElement;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    const dpr = this._targetPixelRatio();
    if (w !== this.boardWidth || h !== this.boardHeight || dpr !== this.pixelRatio) {
      this.boardWidth = w;
      this.boardHeight = h;
      this.configureCanvasResolution();
      this.rebuildGeometry();
      this.fitView();
      this.boardRenderer?.invalidateStatic();
    }
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.margin = "0";
  }

  /** v1.99.3 the hex list of a map board (Lake, Isthmus, Random shape) or null. */
  _mapBoard() { return mapLayout(this.settings?.board, this.mapShape); }
  /** The board's geometry from its layout: the Seafarers scenario, a map board's shape, the 5-6 player island or the classic 19 hexes. */
  _newGeometry() {
    const sea = this._seaLayout(), map = sea ? null : this._mapBoard();
    return createBoardGeometry(this.boardWidth, this.boardHeight, sea || map, this.bigBoard, !!map);
  }

  rebuildGeometry() {
    if (!this.geometry) return;
    const oldHexes = this.geometry.hexes.map(h => ({ resource: h.resource, number: h.number }));
    const oldNodes = this.geometry.nodes.map(n => ({ owner: n.owner, structure: n.structure }));
    const oldEdges = this.geometry.edges.map(e => ({ owner: e.owner, ship: e.ship }));
    this.geometry = this._newGeometry();
    this.geometry.hexes.forEach((hex, i) => {
      hex.resource = oldHexes[i].resource;
      hex.number = oldHexes[i].number;
    });
    this.geometry.nodes.forEach((node, i) => {
      node.owner = oldNodes[i].owner;
      node.structure = oldNodes[i].structure;
    });
    this.geometry.edges.forEach((edge, i) => {
      edge.owner = oldEdges[i].owner;
      if (oldEdges[i].ship) edge.ship = true; // ⚓
    });
    // Restore port data on nodes
    this.geometry.nodes.forEach(n => { n.ports = []; });
    this.ports.forEach(p => {
      p.nodes.forEach(nodeId => {
        if (!this.geometry.nodes[nodeId].ports.includes(p.type)) {
          this.geometry.nodes[nodeId].ports.push(p.type);
        }
      });
    });
  }

  handleResize() {
    // Remember zoom + the board point in the middle of the view (in hex units: geometry is rebuilt),
    // but only when the player zoomed in themselves: a fit computed while the chrome was still
    // laying out (hand fan, browser bars) must never turn into a "zoom" on the next resize.
    let keep = null;
    if (this.geometry && this._userZoomed && this._fitScale && this.view.scale > this._fitScale * 1.01) {
      const g = this.geometry, w = this.screenToWorld(this.boardWidth / 2, this.boardHeight / 2);
      keep = { z: this.view.scale / this._fitScale, ax: (w.x - g.centerX) / g.hexSize, ay: (w.y - g.centerY) / g.hexSize };
    }
    this._updateLayoutMode();
    this.fitCanvasToContainer();
    this.fitView();
    if (keep) {
      const g = this.geometry, scale = this._fitScale * keep.z;
      this.view.scale = scale;
      this.view.offsetX = this.boardWidth / 2 - (g.centerX + keep.ax * g.hexSize) * scale;
      this.view.offsetY = this.boardHeight / 2 - (g.centerY + keep.ay * g.hexSize) * scale;
      this._clampView();
      this._userZoomed = true;
    }
    this.boardRenderer?.invalidateStatic();
    this._invalidateUI();
    this.render();
  }

  startAnimationLoop() {
    const frameInterval = 1000 / 32;
    const step = (ts) => {
      this.animationFrame = window.requestAnimationFrame(step);
      if (document.hidden) {
        this.lastAnimationTs = ts;
        return;
      }
      // SVG-art themes: the renderer redraws only when something changed or moves
      if (this.boardRenderer) {
        this.lastAnimationTs = ts;
        this.boardRenderer.frame(ts);
        return;
      }
      // Classic: the original animated canvas at ~30 fps
      if (!this.lastAnimationTs) this.lastAnimationTs = ts;
      const deltaMs = ts - this.lastAnimationTs;
      if (deltaMs < frameInterval && !this._classicDirty) return;
      this._classicDirty = false;
      this.lastAnimationTs = ts;
      this.animTime += deltaMs * 0.001;
      this.drawCanvasScene();
    };
    this.animationFrame = window.requestAnimationFrame(step);
  }

  populateResourceSelects() {
    [this.giveResourceSelect, this.getResourceSelect].forEach((select) => {
      select.innerHTML = "";
      RESOURCES.forEach((resource) => {
        const option = document.createElement("option");
        option.value = resource;
        option.textContent = resource;
        select.appendChild(option);
      });
    });
    this.giveResourceSelect.value = "wood";
    this.getResourceSelect.value = "brick";
  }

  bindControls() {
    this.nextTurnBtn.addEventListener("click", () => {
      this.scheduleAiTurnsUntilHuman();
    });
    this.autoplayBtn.addEventListener("click", () => {
      if (this.autoplayInterval) this.stopAutoplay();
      else this.startAutoplay();
    });
    this.resetBtn.addEventListener("click", () => {
      this.stopAutoplay();
      const drawer = document.querySelector("#settingsDrawer");
      if (drawer) drawer.removeAttribute("open");
      this._showDifficultyModal();
    });
    this.resetViewBtn.addEventListener("click", () => this.resetViewTransform());
    // The dock's primary button (Roll dice / End turn / Ready) sits right under the trade sheet's
    // Offer / Bank buttons and near the offer card's ✓ / ✗. When a tap there closes the sheet, the
    // next tap (a double tap, an impatient second tap, a ghost click) must not roll / end the turn.
    this.rollDiceBtn.addEventListener("click", (e) => {
      if (this._primaryTapGuarded(e)) return;
      this.handleHumanRoll();
    });
    this.endTurnBtn.addEventListener("click", (e) => {
      if (this._primaryTapGuarded(e)) return;
      this.handleHumanEndTurn();
    });
    this.buildRoadBtn.addEventListener("click", () => this.setPendingAction("road"));
    this.buildSettlementBtn.addEventListener("click", () => this.setPendingAction("settlement"));
    this.buildCityBtn.addEventListener("click", () => this.setPendingAction("city"));
    this.buildShipBtn = document.querySelector("#buildShipBtn"); // ⚓ Seafarers (hidden on the basic island)
    this.buildShipBtn?.addEventListener("click", () => this.setPendingAction("ship"));
    this.moveShipBtn = document.querySelector("#moveShipBtn"); // ⚓ v1.18 Move ship in the build sheet
    this.moveShipBtn?.addEventListener("click", () => this._seaMoveButton());
    this.buyDevBtn.addEventListener("click", () => { this._buyFrom = this.buyDevBtn; this.handleHumanBuyDevCard(); });
    this.playDevBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleDevCardPicker();
    });
    this.playKnightBtn.addEventListener("click", () => this.handleHumanPlayDevCard("knight"));
    this.playRoadBuildingBtn.addEventListener("click", () =>
      this.handleHumanPlayDevCard("roadBuilding"),
    );
    this.playYearOfPlentyBtn.addEventListener("click", () =>
      this.handleHumanPlayDevCard("yearOfPlenty"),
    );
    this.playMonopolyBtn.addEventListener("click", () => this.handleHumanPlayDevCard("monopoly"));
    this.tradeBankBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openTradeModal();
    });
    this.tradeModalClose?.addEventListener("click", () => this.closeTradeModal());
    this.tradeModal?.addEventListener("click", (e) => { if (e.target === this.tradeModal) this.closeTradeModal(); });

    this.tradeExecuteBtn?.addEventListener("click", () => this.handleHumanBankTrade());
    this.tradeProposalBtn?.addEventListener("click", () => this._onTradeProposalBtn());
    this.acceptTradeBtn?.addEventListener("click", () => { this._guardPrimaryTap(650, this.incomingTradePanel); this.resolveIncomingTrade(true); });
    this.rejectTradeBtn?.addEventListener("click", () => { this._guardPrimaryTap(650, this.incomingTradePanel); this.resolveIncomingTrade(false); });
    this.discardConfirmBtn?.addEventListener("click", () => this._confirmDiscard());
    this.rushReadyBtn?.addEventListener("click", (e) => { if (!this._primaryTapGuarded(e)) this.toggleRushReady(); });
    document.addEventListener("click", (e) => {
      if (this.devCardPicker && this.devCardPicker.style.display !== "none" &&
          !this.devCardPicker.contains(e.target) && e.target !== this.playDevBtn) {
        this.hideDevCardPicker();
      }
    });
    // Bot speed: 0 (slow) … 100 (fast), right = faster; remembered between visits
    try {
      const saved = localStorage.getItem("colonist.botSpeed");
      if (saved != null && Number.isFinite(Number(saved))) this.speedRange.value = String(Number(saved));
    } catch (_) {}
    this._syncSpeedLabel();
    this.speedRange.addEventListener("change", () => {
      try { localStorage.setItem("colonist.botSpeed", this.speedRange.value); } catch (_) {}
    });
    this.speedRange.addEventListener("input", () => {
      this._syncSpeedLabel();
      if (this.autoplayInterval) {
        this.stopAutoplay();
        this.startAutoplay();
      }
    });
    // Selecting a spot only redraws the board; refresh the status pill / confirm pill too
    this.canvas.addEventListener("click", (event) => {
      if (this._suppressClick) { this._suppressClick = false; return; } // the click that ends a mouse drag
      this.handleBoardClick(event);
      this.renderStatusAndControls();
    });
    this.canvas.addEventListener("mousemove", (event) => this.handleCanvasMouseMove(event));
    this.canvas.addEventListener("mouseleave", () => this.handleCanvasMouseLeave());
    this.canvas.addEventListener("mousedown", (event) => this.handleCanvasMouseDown(event));
    window.addEventListener("mouseup", () => this.handleCanvasMouseUp());
    window.addEventListener("mousemove", (event) => {
      if (event.target !== this.canvas && (this.dragState.pending || this.dragState.active)) this.handleCanvasMouseMove(event);
    });
    this.canvas.addEventListener("wheel", (event) => this.handleCanvasWheel(event), { passive: false });
    this.canvas.style.touchAction = "none"; // the board owns every touch gesture (no page zoom / scroll)
    this._bindTouchGestures();
    window.addEventListener("keydown", (event) => this.handleKeyboardShortcut(event));
    this.logToggle.addEventListener("click", () => this.toggleLog());
    window.addEventListener("resize", () => this._queueResize(true));
  }

  /**
   * v1.04: one coalesced re-layout for every resize source (window resize, media-query flips, the board's
   * ResizeObserver). Coming back from another app Android resizes the window two or three times (bars, then
   * full screen); each used to rebuild + redraw the whole board, so the app froze for a moment. Now the
   * burst settles first (and nothing runs while hidden), then a single pass runs, and only if the board's
   * box really changed (`force`: a layout mode may have flipped, so always run).
   */
  _queueResize(force = false) {
    this._rzForce = this._rzForce || force;
    if (document.hidden) { this._rzPending = true; return; }
    clearTimeout(this._rzTimer);
    this._rzTimer = setTimeout(() => {
      this._rzTimer = 0;
      const f = this._rzForce; this._rzForce = false; this._rzPending = false;
      if (document.hidden) { this._rzPending = true; this._rzForce = f; return; }
      const box = this.canvas.parentElement, r = box?.getBoundingClientRect();
      if (!f && r && Math.round(r.width) === this.boardWidth && Math.round(r.height) === this.boardHeight && this._targetPixelRatio() === this.pixelRatio) return;
      this.handleResize();
    }, 200);
  }

  toggleLog(force) {
    const isOpen = this.railLog.classList.toggle("open", force ?? !this.railLog.classList.contains("open"));
    this.logToggle?.classList.toggle("active", isOpen);
    if (isOpen) this.logContainer.scrollTop = this.logContainer.scrollHeight;
    this._syncScrim?.();
  }

  get currentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  /** Building is allowed: your main phase, or your Special Building Phase window (5–6 players). */
  _buildPhase() {
    return this.phase === "main" || this.phase === "sbp";
  }

  // Wrap a callback so it only runs if the game hasn't been reset/reloaded since it was created.
  _guard(fn) {
    const gen = this.gameGen;
    return (...args) => (gen === this.gameGen ? fn(...args) : undefined);
  }

  // Tracked, generation-guarded setTimeout for game-flow callbacks.
  _later(fn, ms) {
    const guarded = this._guard(fn);
    const id = this.host.setTimeout(() => {
      this._timers.delete(id);
      guarded();
    }, ms);
    this._timers.add(id);
    return id;
  }

  // Cancel timers, loops and pending prompts belonging to the current game.
  _cancelPendingWork() {
    this.gameGen += 1;
    this._timers.forEach((id) => this.host.clearTimeout(id));
    this._timers.clear();
    this.stopAutoplay();
    this.stopAiTurnLoop();
    this._aiDiceAnimating = false;
    if (this.analysis) { this.analysis.parked = null; this.analysis.last = null; this.analysis.budget = 0; }
    this.robberBusy = false;
    this.pendingRobberFlow = null;
    this.diceResult = null;
    this.pendingDiscard = null;
    this.pendingIncomingTrade = null;
    this._uiDropPending(); // the page: the discard and incoming-trade panels close, the dice and picker overlays go
    this._dropUndo?.();
    this._cancelRobberTimer?.();
    this.devPick = null;
    this.devPlayed = null;
    this.trayMode = null;
    this._botTicks = new Map();
    if (this.rush) this.rush.offers = [];
    this._lastOffersKey = null;
    this._lastVotersKey = null;
    this._lastNext7Key = null;
    if (this.rushOffersEl) this.rushOffersEl.innerHTML = "";
  }

  // ── Presentation hooks (lane R): the rules (GameCore, src/sim/rules/game-core.js) call these where they used to touch the screen; GameCore's
  // versions do nothing, these draw. They only write to the DOM, never read game state back into the rules.
  /** A game's pending work was cancelled: the discard and incoming-trade panels close, the dice and picker overlays go. */
  _uiDropPending() {
    if (this.discardPanel) this.discardPanel.style.display = "none";
    if (this.incomingTradePanel) this.incomingTradePanel.style.display = "none";
    document.querySelectorAll(".dice-overlay, #resourcePickerOverlay").forEach((el) => el.remove());
  }

  /** endTurn(): last turn's "✓ Traded …" hint and the proposal result belong to the turn they happened in (v0.92). */
  _uiTurnEnded() {
    { const h = typeof document !== "undefined" && document.querySelector?.("#tradeHint"); if (h && h.classList?.contains("ok")) this._tradeHint("", ""); }
    if (this.tradeProposalResult) this.tradeProposalResult.innerHTML = "";
  }

  /** Watch-bots-play started / stopped: the button's label. */
  _uiAutoplay(on) { this.autoplayBtn.textContent = on ? "Stop watching" : "Watch bots play"; }

  /** A Rush game started: the live feed is part of the Rush HUD on wide screens. */
  _uiRushStarted() { if (this.host.wide() && this.railLog && !this.railLog.classList.contains("open")) this.toggleLog(); }

  /** A Rush roll: the dice flash (v2.0.28 the class is taken off after it, so the next roll needs no forced reflow to restart it); on a 7 the
   *  7-pause panel (with its discard buttons) opens right away, so the tumbling dice go underneath it instead of over the buttons. */
  _uiRushRolled(total) {
    if (this.lastDiceDisplay) this._pulseClass(this.lastDiceDisplay, "rush-flash", 950);
    if (total === 7) {
      document.body.classList.add("fx-under-sheets");
      window.clearTimeout(this._fxUnderTimer);
      this._fxUnderTimer = window.setTimeout(() => document.body.classList.remove("fx-under-sheets"), 2200);
    }
  }

  // ── Bank & piece supply ──
  payToBank(player, cost) {
    this.emit({ type: "paid", seat: player.id, cost }); // public: builds, bank trades and discards are visible (the card tracker listens)
    payCost(player.resources, cost);
    RESOURCES.forEach((r) => { this.bank[r] += cost[r] || 0; });
  }

  takeFromBank(player, resource, amount = 1) {
    const n = Math.min(amount, this.bank[resource]);
    this.emit({ type: "received", seat: player.id, cards: { [resource]: n } });
    this.bank[resource] -= n;
    player.resources[resource] += n;
    return n;
  }

  piecesLeft(player, type) {
    if (type === "ship") return this.sea ? this.sea.shipsLeft(player) : 0; // ⚓
    const used = type === "road" ? player.roads.size : type === "settlement" ? player.settlements.size : player.cities.size;
    return PIECE_LIMITS[type] - used;
  }

  getCanvasPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * this.boardWidth) / rect.width,
      y: ((event.clientY - rect.top) * this.boardHeight) / rect.height,
    };
  }

  screenToWorld(x, y) {
    return {
      x: (x - this.view.offsetX) / this.view.scale,
      y: (y - this.view.offsetY) / this.view.scale,
    };
  }

  worldToScreen(x, y) {
    return {
      x: x * this.view.scale + this.view.offsetX,
      y: y * this.view.scale + this.view.offsetY,
    };
  }

  resetViewTransform() {
    if (!this.geometry) return;
    this._userZoomed = false;
    this._animateView(this._fitTarget(true), 300); // v0.96: the Fit button always shows the whole land
  }

  resetGame() {
    this._api?.reset(); // the API's action log and open offer belong to the game that ended
    this._cancelPendingWork();
    this.removeGameOverOverlay();
    this.clearStorage();
    this._seaNew(); // ⚓ game.sea (null unless the board is Seafarers)
    // 5–6 players: the 30-hex island, 24 cards of each resource, 34 development cards (src/six.js)
    this.bigBoard = !this.sea && !isMapBoard(this.settings.board) && isBigTable(this.settings.numBots + 1);
    this.mapShape = null; this.mapSeed = null;
    if (this.settings.board === "randsea") { this.mapSeed = this._seaSeedOverride ?? newShapeSeed(); this._seaSeedOverride = null; this.mapShape = randSeaMap(this.mapSeed).cells; } // (_seaSeedOverride: tests pick the seed) // v2.0.1 a new archipelago every game (seeded; the save keeps the seed and the layout)
    if (this.settings.board === "shape") { this.mapSeed = newShapeSeed(); this.mapShape = randomShapeHexes(this.mapSeed); } // a new land every game; the saved game keeps the hex list
    this.geometry = this._newGeometry();
    this.robberHexId = this.sea ? this._seaAssignBoard(this.settings.map, createBoardGeometry, assignTiles)
      : this._mapBoard() ? assignMapTiles(this.geometry, this.settings.map)
      : this.bigBoard ? assignBigTiles(this.geometry, this.settings.map) : assignTiles(this.geometry, this.settings.map);
    this.ports = this.sea ? this._seaPorts() : this._mapBoard() ? assignMapPorts(this.geometry) : this.bigBoard ? assignBigPorts(this.geometry) : assignPorts(this.geometry);
    this.devDeck = this.bigBoard ? createBigDevDeck() : createDevelopmentDeck();
    this.bankSize = this.bigBoard ? BIG_BANK_SIZE : BANK_SIZE;
    this.bank = makeFullBank(this.bankSize);
    this.diceDeck = [];
    this.lastDiceTotal = null;
    this.rush = null;
    this.sbp = null;
    this.sbpRecent = null;

    const strategies = this._strategiesFromSettings();
    this.viewerId = 0; // pass & play: the human holding the phone
    this._hsLastAck = null; // v0.86: nobody has tapped "I'm …" in this game yet
    this.handHidden = false;
    this._hsNote = null;
    this._hsSecrets = null;
    setLook(this.settings.look); // v1.99.3: the characters at this table (colours, portraits, names)
    this.players = PLAYER_CONFIG.slice(0, this.settings.numBots + 1).map((_, id) => {
      const config = PLAYER_CONFIG[this.settings.look[id]];
      const seat = seatSpec(this.settings, id);
      return {
      id,
      name: seat.name,
      fullName: config.fullName,
      short: seat.short,
      color: config.color,
      isHuman: seat.isHuman,
      avatar: config.avatar,
      personality: seat.isHuman ? null : strategies[id].personality,
      resources: makeEmptyResources(),
      roads: new Set(),
      ships: new Set(), // ⚓ Seafarers
      settlements: new Set(),
      cities: new Set(),
      devCards: makeEmptyDevCards(),
      newDevCards: makeEmptyDevCards(),
      devVictoryPoints: 0,
      knightsPlayed: 0,
      longestRoadLength: 0,
      victoryPoints: 0,
      publicVictoryPoints: 0,
      strategy: seat.isHuman ? null : { ...strategies[id].strategy },
      rushDevPlayed: false,   // Rush: a dev card was played this roll interval
      rushTradeTried: false,  // Rush (bots): already tried a player trade this roll interval
    }; });
    this.handHidden = this.hotseat; // pass & play: the first placement starts behind the cover

    this.logEntries = [];
    this.rollHistory = {}; // { 2: 0, 3: 0, ... 12: 0 }
    for (let i = 2; i <= 12; i++) this.rollHistory[i] = 0;
    this.turn = 1;
    this.currentPlayerIndex = 0;
    this.phase = "pre_roll";
    this.lastRoll = null;
    this.winner = null;
    this.pendingAction = null;
    this.robberContext = null;
    this.robberVictimOptions = [];
    this.confirmBuild = null; // { type: "road"|"settlement"|"city", id: edgeId|nodeId }
    this.freeRoadsRemaining = 0; // Road Building dev card
    this.turnSerial = 0;
    if (this.victimPanel) this.victimPanel.style.display = "none";
    if (this.tradeProposalResult) this.tradeProposalResult.innerHTML = "";
    if (this.incomingTradePanel) this.incomingTradePanel.style.display = "none";
    this.pendingIncomingTrade = null;
    this.tradeOffer = makeEmptyResources();
    this.tradeRequest = makeEmptyResources();
    this.hideTradePanel();
    this.currentTurnPlayedDevCard = false;
    this.longestRoadHolder = null;
    this.largestArmyHolder = null;
    this.fitView();
    this.boardRenderer?.resync();
    this._applyThemeToPlayers();
    this.hoverHexId = null;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.hoverTooltip = "";
    this.canvas.style.cursor = "grab";

    this._stReset(); // the end-of-game statistics log (src/stats.js)
    this._masterBusy = null; this._rushMasterBusy = null;
    this._masterWarm(); // v0.90: load the Master's worker before its first decision
    this.initialPlacement();
    this.recomputeScores();
    this.emit({ type: "gameStarted", sea: !!this.sea, rush: this.isRush(), winPoints: this.sea ? this.winPoints : this.settings.winPoints });
    this.render();
  }

  /** v0.93: the discard limit in play (Rush: at least 9). */
  _discardLimit() { return discardLimitFor(this.settings); }

  isRush() {
    return this.settings?.mode === "rush";
  }

  get winPoints() {
    return this.sea ? SEA_WIN_POINTS : this.settings.winPoints; // ⚓ Seafarers: 14
  }

  // Per-bot strategy + personality label derived from the new-game settings
  _strategiesFromSettings() {
    const s = this.settings;
    const out = {};
    for (let id = 1; id <= s.numBots; id += 1) {
      if (s.botStyleMode === "each") {
        const preset = s.perBot[id - 1];
        out[id] = { strategy: { ...AI_PRESETS[preset] }, personality: preset };
      } else {
        out[id] = { strategy: { ...s.allStrategy }, personality: presetForStrategy(s.allStrategy) };
      }
    }
    return out;
  }

  static LAST_SETTINGS_KEY = "colonist_last_settings";

  static loadLastSettings() {
    try {
      const raw = this.envHost().local.getItem(ColonistFullGame.LAST_SETTINGS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }

  static saveLastSettings(settings) {
    try { this.envHost().local.setItem(ColonistFullGame.LAST_SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
  }

  // Start a fresh game with the given settings
  startNewGame(settings) {
    this._releaseOnboarding(false);
    this._markLive(true);
    this.settings = normalizeSettings(settings);
    ColonistFullGame.saveLastSettings(this.settings);
    this._hostBroken = false; // a new game gets the host's in-app bots again
    this.resetGame();
    this._buildStrategyUI();
  }

  initialPlacement() {
    this.setupPhase = true;
    const order = this.daily ? this.players.map((p) => p.id) : shuffle(this.players.map((p) => p.id)); // the daily puzzle: you set up first
    this.setupQueue = [...order, ...order.slice().reverse()];
    this.currentPlayerIndex = order[0];
    this.setupStep = 0;
    this.setupAction = null;
    this.lastSetupNodeId = null;
    this.processSetupQueue();
  }

  processSetupQueue() {
    if (this.setupStep >= this.setupQueue.length) {
      this.setupPhase = false;
      this.setupAction = null;
      this.currentPlayerIndex = this.setupQueue[0]; // first player in setup order starts the game
      this.phase = "pre_roll";
      this.confirmBuild = null;
      this.hoverTooltip = ""; // drop a stale "Confirm" tooltip from the last setup placement
      this.sea?.onNewTurn(); // ⚓ set-up ships may move from the first turn on
      this.emit({ type: "note", key: "initialPlacementDone" });
      this.recomputeScores(); // v0.81: the chips show both set-up settlements at once
      this._tickerPromptKey = null; this._tickerPrompt = ""; this._lastLogKey = null; // and the ticker drops "Now place a road…"
      if (this.isRush()) {
        this._startRush();
        return;
      }
      this.saveToStorage();
      this.render();
      if (!this.currentPlayer.isHuman && !this.autoplayInterval) {
        this.scheduleAiTurnsUntilHuman();
      }
      return;
    }

    const playerId = this.setupQueue[this.setupStep];
    const player = this.players[playerId];
    this.currentPlayerIndex = playerId;

    if (this._isInteractive(player)) {
      // a resumed save may stop between the set-up settlement and its road (or ship): carry on with that piece
      const pend = this.setupAction === "road" && this.lastSetupNodeId != null && this._setupNodeOpen(player, this.lastSetupNodeId) ? this.lastSetupNodeId : this._setupNodeWaiting(player);
      if (pend != null) {
        this.setupAction = "road";
        this.lastSetupNodeId = pend;
        if (this.sea) this.sea.setupPiece = "road"; // ⚓
        this.confirmBuild = null;
        this.render();
        return;
      }
      this.setupAction = "settlement";
      this.emit({ type: "note", key: "placeSettlement" });
      this.render();
      return;
    }
    if (this.onboardingHold) { this.render(); return; } // first launch: wait for the welcome sheet
    if (this._aiHeld()) { this._aiPark(() => this.processSetupQueue()); this.render(); return; } // analysis mode: wait for Step

    // a resumed save may stop after a bot's set-up settlement but before its road / ship: finish that piece, no second settlement
    const waiting = this._setupNodeWaiting(player);
    if (waiting != null) { this._aiSetupRoad(player, waiting); return; }

    // v0.90 Master: the spot is searched in the worker; the placement continues when it answers
    if (this._masterLive(player) && this._masterSetup(player)) { this.render(); return; }
    this._aiSetupPlace(player, this.getBestInitialSettlementNode(player));
  }

  /** True when the settlement at `nodeId` has no road or ship of `player` on any side yet. */
  _setupNodeOpen(player, nodeId) {
    return player.settlements.has(nodeId) && !this.geometry.nodes[nodeId].edgeIds.some((e) => this.geometry.edges[e].owner === player.id);
  }
  /** The set-up settlement that still waits for its first road / ship (same rule as the engine's _setupNode), or null. */
  _setupNodeWaiting(player) {
    for (const n of player.settlements) if (this._setupNodeOpen(player, n)) return n;
    return null;
  }

  // A bot's set-up settlement (then, after a short pause, its road)
  _aiSetupPlace(player, nodeId) {
    if (nodeId == null) { this.setupStep++; this.processSetupQueue(); return; }
    if (this._aiRec()) this._aiNoteSetup(player, nodeId);
    this.placeSettlement(player, nodeId, true);
    this.emit({ type: "built", seat: player.id, piece: "settlement", at: nodeId, how: "setup" });
    this.recomputeScores();
    this.render();
    this._aiSetupRoad(player, nodeId);
  }

  /** The road (or ship) half of a bot's set-up turn, with the round-2 resources (given here, at road time) and the step advance. */
  _aiSetupRoad(player, nodeId) {
    this._later(() => this._aiGate(() => {
      let piece = "road", at = null;
      if (this.sea) { // ⚓ Seafarers: a road, or a ship from a coastal settlement
        const pc = this.sea.aiSetupPiece(player, nodeId);
        if (pc?.type === "ship") { this.sea.placeShip(player, pc.id, { free: true, setupNode: nodeId }); piece = "ship"; }
        else if (pc) this.placeRoad(player, pc.id, { free: true, setupNode: nodeId });
        at = pc ? pc.id : null;
      } else {
        const cands = this._aiRec() ? [] : null;
        const roadId = this.getBestRoadFromNode(player, nodeId, cands);
        if (cands) this._aiNoteSetupRoad(player, nodeId, roadId, cands);
        if (roadId != null) this.placeRoad(player, roadId, { free: true, setupNode: nodeId });
        at = roadId;
      }
      if (this.setupStep >= this.players.length) {
        this.geometry.nodes[nodeId].adjacentHexes.forEach((hexId) => {
          const hex = this.geometry.hexes[hexId];
          if (RESOURCES.includes(hex.resource)) this.takeFromBank(player, hex.resource, 1);
        });
      }
      this.emit({ type: "built", seat: player.id, piece, at, how: "setup" });
      this.recomputeScores();
      this.render();
      this.setupStep++;
      this._later(() => this.processSetupQueue(), 350);
    }), 400);
  }

  /** The Action API the UI plays through (src/ui/intent.js): legal spots for the highlights, apply() for every committed move. */
  get api() { return this._api || (this._api = createUiEngine(this)); }

  /** Commit a staged / tapped piece through the API (set-up: place; otherwise: build). A refusal flashes the engine's reason. */
  _applyPiece(player, cb, setup = false) {
    const edgeLike = cb.type === "road" || cb.type === "ship";
    const a = { actor: player.id, type: setup ? "place" : "build", piece: cb.type, ...(edgeLike ? { edge: cb.id } : { node: cb.id }) };
    const r = this.api.act(a);
    if (r.bug) console.warn("[engine bug]", a, r);
    if (!r.ok) { // the spot is no longer legal (taken meanwhile, cards spent): what _commitBuild does when the placement fails
      this.confirmBuild = null;
      if (setup) { this._flashPrompt((!r.bug && /cannot go there$/.test(r.reason || "") && this._spotWhy(a)) || this._say(r.bug ? "" : r.reason)); return false; }
      if (r.bug) { this._flashPrompt(this._say("")); this.render(); return false; }
      if (this.rush) this.emit({ type: "note", key: "tooSlow" });
      this.render();
    }
    return r.ok;
  }

  /** v1.99.1: WHY a spot is refused, in one line: occupied, too close to another settlement (distance rule) or not connected. "" = no specific reason (the generic line is used). */
  _spotWhy(a) {
    const geo = this.geometry, edgeLike = a.piece === "road" || a.piece === "ship";
    if (a.piece === "city") return "";
    if (edgeLike) {
      const e = geo.edges[a.edge];
      if (!e) return "";
      if (e.owner != null) return "That spot is taken.";
      if (a.type === "place") return "Not connected: put it next to your new settlement.";
      return "Not connected: build next to your own roads or settlements.";
    }
    const n = geo.nodes[a.node];
    if (!n) return "";
    if (n.structure != null) return "That spot is taken.";
    if (n.neighbors.some((id) => geo.nodes[id].structure != null)) return "Too close to another settlement: keep two roads apart.";
    if (this.sea && !this.sea.nodeIsLand(a.node)) return "Settlements go on land.";
    if (a.type === "build") return "Not connected: build next to your own roads.";
    return "";
  }

  /** The engine's reason for a refusal in the app's own words (one short sentence per case; the Dutch table has them). */
  _say(reason) {
    const m = /^not enough cards for a (road|settlement|city|ship|development card)$/.exec(reason || "");
    if (m) return `Not enough cards for a ${m[1]}.`;
    if (/cannot go there$/.test(reason || "")) return "That spot isn't available.";
    if (/no prompt right now/.test(reason || "")) return "Not your move right now.";
    return "That isn't possible right now.";
  }

  /** Move the robber (or the pirate) through the API; `victim` is the staged choice, used when several can be robbed. */
  _applyRobber(player, hexId, victim = null, auto = false) {
    const a = { actor: player.id, type: "moveRobber", hex: hexId, ...(this.sea ? { target: this._seaHexKind(hexId) } : {}) };
    const r = auto ? this.api.dispatch(a, { victim, auto: true }) : this.api.act(a, { victim }); // auto: a host timeout moves it for the human (flagged in the log, no message on a refusal)
    if (!r.ok && !r.bug && !auto) this._flashPrompt(this._say(r.reason));
    return r.ok;
  }

  /** Rob this player through the API (several victims on the tile). */
  _applySteal(player, victim) {
    const r = this.api.act({ actor: player.id, type: "steal", victim });
    if (!r.ok && !r.bug) this._flashPrompt(this._say(r.reason));
    return r.ok;
  }

  /** The victim chosen in the dock (UiEngine._do_steal). */
  _humanStealNow(player, vid) {
    this.stealFromVictim(player, vid);
    this.robberContext = null;
    this.robberVictimOptions = [];
    if (this.victimPanel) this.victimPanel.style.display = "none";
    this.saveToStorage();
    this.render();
  }

  /** Why a tap on a spot does nothing (the engine's words), or "": only when a piece is chosen (or in set-up) and the tap landed on a corner / edge of the board. */
  _tapWhy(player, x, y) {
    let pa = this.setupPhase ? this.setupAction : this.pendingAction;
    // v2.0.29 a tap in Build that hits no legal spot: say why for the edge or corner under the finger
    // v2.0.37 also a tap with no piece chosen (nothing lit: no cards, or a corner that can't take one): a corner only (a stray tap on a
    // road while looking around stays quiet); your own settlement there means a city
    const none = !pa && !this.setupPhase;
    if ((pa === "build" || none) && !this.setupPhase) {
      const e = none ? null : this.findEdgeAt(x, y, () => true), n = this.findNodeAt(x, y, () => true), nd = n != null ? this.geometry.nodes[n] : null;
      pa = nd ? (nd.structure === "settlement" && nd.owner === player.id ? "city" : "settlement") : e != null ? "road" : "";
    }
    if (!["road", "settlement", "city", "ship"].includes(pa)) return "";
    const edgeLike = pa === "road" || pa === "ship";
    const id = edgeLike ? this.findEdgeAt(x, y, () => true) : this.findNodeAt(x, y, () => true);
    if (id == null) return "";
    const a = { actor: player.id, type: this.setupPhase ? "place" : "build", piece: pa, ...(edgeLike ? { edge: id } : { node: id }) };
    const r = this.api.isLegal(a);
    return r.ok ? "" : (/cannot go there$/.test(r.reason || "") && this._spotWhy(a)) || this._say(r.reason);
  }

  handleSetupClick(x, y) {
    const player = this.players[this.setupQueue[this.setupStep]];
    if (!player.isHuman) return;

    // Confirm placements on: the ✓ / Place commits the selected spot
    if (this.confirmBuild && this.hitTestConfirmIcon(x, y)) {
      const cb = this.confirmBuild;
      if (cb.type === this.setupAction) { this._applyPiece(player, cb, true); return; }
    }

    // the legal spots are the engine's: set-up settlements, or the roads (Seafarers: and ships) next to the new settlement
    const spots = this.api.spots(player.id);
    let target = null;
    if (this.setupAction === "settlement") {
      const nodeId = this.findNodeAt(x, y, (id) => spots.settlement.has(id));
      if (nodeId != null) target = { type: "settlement", id: nodeId };
    } else if (this.setupAction === "road" && this.sea) {
      target = this._seaSetupEdgeAt(player, x, y); // ⚓ road or ship
    } else if (this.setupAction === "road") {
      const edgeId = this.findEdgeAt(x, y, (id) => spots.road.has(id));
      if (edgeId != null) target = { type: "road", id: edgeId };
    }
    if (!target) { this.confirmBuild = null; const why = this._tapWhy(player, x, y); if (why) this._flashPrompt(why); this.drawCanvasScene(); return; }
    // Default: a tap on a legal spot places it (the settlement can be taken back until the road is down)
    if (this._confirmLevel() !== "always") { this._applyPiece(player, target, true); return; }
    this.confirmBuild = target;
    this._cbAt = performance.now();
    this.drawCanvasScene();
  }

  /** Place a setup settlement or road. */
  _commitSetup(player, cb) {
    this.confirmBuild = null;
    { const p = this.getBuildPosition(cb); if (p) this._lastBuild = { t: performance.now(), x: p.x, y: p.y }; }
    if (cb.type === "settlement" && this.setupAction === "settlement") {
      const ev = this._undoAlways() && this.stats && !this._replay ? (this._stSync(), this.stats.ev.length) : null; // Undo always: the statistics log goes back with it
      if (!this.placeSettlement(player, cb.id, true)) return;
      this.emit({ type: "built", seat: player.id, piece: "settlement", at: cb.id, how: "setup", log: false });
      this.lastSetupNodeId = cb.id;
      this.setupAction = "road";
      if (this.sea) this.sea.setupPiece = "road"; // ⚓
      const logLen = this.logEntries.length;
      this.emit({ type: "note", key: "placeRoad" });
      // Undo stays offered until the road is placed (no time limit)
      this._setUndo({ kind: "setup", id: cb.id, pid: player.id, icon: "settlement", label: "Settlement placed", noun: "", logLen, ev }, 0);
      this.render();
      return;
    }
    if ((cb.type === "road" || cb.type === "ship") && this.setupAction === "road") {
      const placed = cb.type === "ship" ? this.sea?.placeShip(player, cb.id, { free: true, setupNode: this.lastSetupNodeId }) // ⚓
        : this.placeRoad(player, cb.id, { free: true, setupNode: this.lastSetupNodeId });
      if (!placed) return;
      this._dropUndo();
      this.emit({ type: "built", seat: player.id, piece: cb.type, at: cb.id, how: "setup", log: false });
      if (this.setupStep >= this.players.length) {
        this.geometry.nodes[this.lastSetupNodeId].adjacentHexes.forEach((hexId) => {
          const hex = this.geometry.hexes[hexId];
          if (RESOURCES.includes(hex.resource)) this.takeFromBank(player, hex.resource, 1);
        });
      }
      this.setupStep++;
      this.setupAction = null;
      this.lastSetupNodeId = null;
      this.saveToStorage();
      this.processSetupQueue();
      this.render();
    }
  }

  /** v2.0.11 One render soon (several card moves in a row share it): the chips and rows show the real hands while a bot is still in the middle of its turn. */
  _softRender() {
    if (this._softRT) return;
    this._softRT = window.setTimeout(() => { this._softRT = null; if (this.geometry) this.render(); }, 60);
  }

  /** Emit a game event (src/core/events.js): the log line, the sound, the animations and the card tracker are subscribers of it. */
  emit(ev) { return this.events.emit(ev); }

  /**
   * The subscribers every game starts with. "trk" is the public card tracker (bots read it, so headless games keep it); "log", "sfx", "fx" and "anim"
   * are presentation: a headless engine (prepareEngine) simply removes them.
   */
  _installEventSubscribers() {
    const bus = this.events;
    // the public card tracker: what any seat could know about the others' hands (builds, bank trades, discards, payouts, steals, Monopoly, bot trades)
    bus.on("trk", (e) => {
      switch (e.type) {
        case "paid": this._aiTrkNote(this.players[e.seat], e.cost, -1); break;
        case "received": this._aiTrkNote(this.players[e.seat], e.cards, 1); break;
        case "stole": this._aiTrkSteal(this.players[e.victim], this.players[e.seat], e.res); break; // before the card moves: the card itself stays hidden from the others
        case "devPlayed": if (e.card === "monopoly") this._aiTrkMonopoly(this.players[e.seat], e.res, e.collected); break;
        case "traded":
          if (e.style !== "ai") { // the estimate never noted these; the certain part does (a trade is public)
            if (!this.__noTrk && this.players[e.seat] && this.players[e.partner]) {
              this._aiLbNote(this.players[e.seat], e.gave, -1); this._aiLbNote(this.players[e.seat], e.got, 1);
              this._aiLbNote(this.players[e.partner], e.got, -1); this._aiLbNote(this.players[e.partner], e.gave, 1);
            }
            break;
          }
          this._aiTrkNote(this.players[e.seat], e.gave, -1); this._aiTrkNote(this.players[e.seat], e.got, 1);
          this._aiTrkNote(this.players[e.partner], e.got, -1); this._aiTrkNote(this.players[e.partner], e.gave, 1);
          break;
        default:
      }
    });
    bus.on("stats", (e) => this._stOnEvent(e)); // the end-of-game statistics recorder (src/stats.js)
    this.attachLog();
    bus.on("sfx", (e) => {
      switch (e.type) {
        case "built": if (e.sfx !== false) { if (e.piece === "settlement") this.sfx.buildSettlement(); else if (e.piece === "city") this.sfx.buildCity(); else this.sfx.buildRoad(); } break;
        case "shipMoved": this.sfx.buildRoad(); break;
        case "rolled": if (e.rush) this.sfx.diceRoll(); else this.sfx.diceResult(); break;
        case "robberMoved": this.sfx.robber(); break;
        case "stole": this.sfx.steal(); break;
        case "traded": if (e.style !== "ai" && e.style !== "api") this.sfx.trade(); break;
        case "devBought": this.sfx.devCard(); break;
        case "devPlayed": if (e.interactive && (e.card === "yearOfPlenty" || e.card === "monopoly")) this.sfx.trade?.(); break;
        case "note": if (e.key === "tooSlow") this.sfx.error(); else if (e.key === "moveRobber" || e.key === "moveRobberSea") this.sfx.robberPrompt(); break;
        default:
      }
    });
    bus.on("fx", (e) => {
      const fx = this.fx;
      if (HAND_MOVERS.has(e.type)) this._softRender(); // v2.0.11 a bot's steal / Monopoly / trade / discard changes hands in the middle of its turn: the chips follow at once, not at the end of its move
      switch (e.type) {
        case "rolled": if (e.rush) fx?.diceRoll(e.d1, e.d2); break;
        case "built": if (e.how === "free") fx?.freeRoad?.(e.seat, e.at, e.i || 0, e.piece === "ship"); break;
        case "stole": this._showStealAnimation(this.players[e.seat], this.players[e.victim], e.res); break;
        case "payout": this.showResourceGainToasts(e.gains); break; // the cards fly from their tiles; toasts and a chime for the gain
        case "devPlayed":
          if (e.card === "yearOfPlenty") fx?.yearOfPlenty?.(e.seat, e.gained);
          else if (e.card === "monopoly") fx?.monopoly?.(e.seat, e.res, e.collected);
          break;
        default:
      }
    });
    // the pop-in animation of a piece that appears on the board
    bus.on("anim", (e) => {
      if (e.type !== "placed") return;
      const geo = this.geometry, color = this.players[e.seat]?.color;
      if (e.piece === "road") {
        const [a, b] = geo.edges[e.at].nodes, p1 = geo.nodes[a], p2 = geo.nodes[b];
        this.placementAnims.push({ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, type: "road", startTime: Date.now(), color });
      } else {
        const node = geo.nodes[e.at];
        this.placementAnims.push({ x: node.x, y: node.y, type: e.piece, startTime: Date.now(), color });
      }
    });
  }

  /** (Re)attach the journal: one line of English per event that has one (the display translates it). A headless engine detaches it; a harness that wants the text attaches it again. */
  attachLog() {
    this.events.on("log", (e) => {
      const text = eventToText(e, "en", this);
      if (text != null) this.addLog(text, e.type === "buildWindow" ? { sbp: true } : null);
      if (e.type === "stole" && this.hotseat) this._hsStealNotes(this.players[e.seat], this.players[e.victim], RESOURCE_LABEL[e.res]);
    });
  }

  /** Headless: nothing is shown, heard or animated. The card tracker stays (the bots read it); `keepLog` keeps the journal too. */
  detachPresentation({ keepLog = false, keepStats = false } = {}) {
    ["sfx", "fx", "anim", ...(keepStats ? [] : ["stats"])].forEach((n) => this.events.off(n));
    if (!keepLog) this.events.off("log");
  }

  addLog(text, meta = null) {
    const entry = { text, meta, time: Date.now() };
    if (this.rush) entry.clock = this.rush.clockMs; // Rush feed timestamp (mm:ss of game time)
    this.logEntries.push(entry);
    avatarLogEvent(this, text); // v1.91: a build, a big payout, a robbery or a 7 makes that portrait react
    if (this.logEntries.length > this.maxLogEntries) {
      this.logEntries = this.logEntries.slice(-this.maxLogEntries);
    }
    if (this.shouldToast(text)) this.pushToast(text);
  }

  shouldToast(text) {
    // Rush is busy: the feed carries the play-by-play, toasts only for the big moments
    if (this.rush) return /(\bwins?\b|moved robber)/i.test(text);
    if (this._sbpQuiet) return false; // bots building between turns: one summary line instead
    return /(rolled|built|upgraded|traded|played|stole|\bwins?\b|moved robber|\bcollects?\b)/i.test(text);
  }

  pushToast(text, cls = "") {
    if (!this.toastStack) return;
    const toast = document.createElement("div");
    toast.className = `toast ${cls}`.trim();
    toast.innerHTML = `${icon(this._logIcon(text))}<div>${this._enrichLogText(text)}</div>`;
    this.toastStack.appendChild(toast);
    while (this.toastStack.children.length > this.maxToasts) {
      this.toastStack.removeChild(this.toastStack.firstChild);
    }
    // Longer display for robber-related events so the player can follow what happened
    const duration = /(robber|stole|discard)/i.test(text) || /^(Monopoly|Year of Plenty):/.test(text) ? 4500 : /^Trade done/.test(text) ? 3200 : 2600;
    window.setTimeout(() => {
      if (!toast.parentElement) return;
      toast.style.opacity = "0";
      toast.style.transform = "translateY(-4px)";
      window.setTimeout(() => toast.remove(), 180);
    }, duration);
  }

  // Dice setting: "random" (independent dice), "balanced" (colonist.io-style: a 36-card deck of
  // all two-dice outcomes reshuffled when 12 cards remain, and a repeat of the previous total is
  // redrawn once with 30% probability) or "deck" (36-card event deck, reshuffled when empty).
  rollDice() {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    const mode = this.settings?.dice || "random";
    let d1;
    let d2;
    if (mode === "random") {
      d1 = 1 + Math.floor(Math.random() * 6);
      d2 = 1 + Math.floor(Math.random() * 6);
    } else {
      const minLeft = mode === "balanced" ? 12 : 0;
      if (!Array.isArray(this.diceDeck) || this.diceDeck.length <= minLeft) this.diceDeck = createDiceDeck();
      const draw = () => this.diceDeck.splice(Math.floor(Math.random() * this.diceDeck.length), 1)[0];
      let card = draw();
      if (mode === "balanced" && card[0] + card[1] === this.lastDiceTotal && Math.random() < 0.3) {
        const redraw = draw();
        this.diceDeck.push(card); // the repeat goes back into the deck
        card = redraw;
      }
      [d1, d2] = card;
    }
    this.lastDiceTotal = d1 + d2;
    return { total: d1 + d2, d1, d2 };
  }

  handleHumanRoll() {
    if (this.hotseat && (this.hsCoverOn != null || this._hsAway())) return; // pass & play: not this holder's move
    if (this.isRush()) { this.toggleRushReady(); return; }
    const player = this.currentPlayer;
    if (!player || !player.isHuman || this.winner) return;
    if (this.phase !== "pre_roll" || (this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */) return;
    // v1.32: one roll per turn. A second Roll while the dice still turn (the R key, a direct call) started a second animation whose
    // roll could land after End turn, in the next player's turn ("You rolled" twice, a robber left pending: the game hung)
    if (this._humanRolling === this.gameGen) return;
    this._humanRolling = this.gameGen;
    const r = this.api.act({ actor: player.id, type: "roll" });
    if (!r.ok) { this._humanRolling = null; this._flashPrompt(this._say(r.reason)); }
  }

  /** The roll the API carries out for a human seat (UiEngine._do_roll): the dice turn, then the roll phase runs. */
  _humanRollNow(player) {
    const turnSerial = this.turnSerial;
    this._dropUndo();
    this.devPlayed = null;
    this.trayMode = null;
    if (this.rollDiceBtn) this.rollDiceBtn.disabled = true;
    this.animateDiceRoll(() => {
      this._humanRolling = null;
      if (this.currentPlayer !== player || this.turnSerial !== turnSerial) return; // the turn moved on meanwhile: this roll is void
      this.executeRollPhase(player);
      this.saveToStorage();
      this.render();
    });
  }

  _renderDieFace(dieEl, value) {
    // Render dot-face dice using a 3x3 grid of pips
    // Layout: positions are [TL, TM, TR, ML, MM, MR, BL, BM, BR]
    const layouts = {
      1: [0,0,0, 0,1,0, 0,0,0],
      2: [0,0,1, 0,0,0, 1,0,0],
      3: [0,0,1, 0,1,0, 1,0,0],
      4: [1,0,1, 0,0,0, 1,0,1],
      5: [1,0,1, 0,1,0, 1,0,1],
      6: [1,0,1, 1,0,1, 1,0,1],
    };
    const layout = layouts[value] || layouts[1];
    dieEl.innerHTML = "";
    for (let i = 0; i < 9; i++) {
      const pip = document.createElement("div");
      pip.className = layout[i] ? "pip" : "pip hidden";
      dieEl.appendChild(pip);
    }
  }

  animateDiceRoll(callback, rollerPlayer = null) {
    callback = this._guard(callback);
    const result = this.rollDice();
    this.diceResult = result;
    this.sfx.diceRoll();
    const ms = this.fx ? this.fx.diceRoll(result.d1, result.d2) : 600;
    window.setTimeout(() => callback(), ms);
  }

  animateResourceGain(gains) {
    const strip = document.getElementById("resourceCardStrip");
    if (!strip) return;
    gains.forEach(({ resource, amount }) => {
      for (let i = 0; i < amount; i++) {
        const floater = document.createElement("div");
        floater.className = "resource-floater";
        floater.textContent = `+${RESOURCE_LABEL[resource]}`;
        floater.style.setProperty("--res-color", RESOURCE_COLORS[resource]);
        strip.appendChild(floater);
        setTimeout(() => floater.remove(), 900);
      }
    });
  }

  handleHumanEndTurn() {
    if (this.hotseat && (this.hsCoverOn != null || this._hsAway())) return; // pass & play: not this holder's move
    if (this.isRush()) return; // no turns in Rush
    const player = this.currentPlayer;
    if (!player || !player.isHuman || this.winner) return;
    if (this.phase !== "main" || (this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */) return;
    if (this.devPick) return; // finish Year of Plenty / Monopoly first
    const r = this.api.act({ actor: player.id, type: "endTurn" });
    if (!r.ok) this._flashPrompt(this._say(r.reason));
  }

  /** End the human's turn (UiEngine._do_endTurn). */
  _humanEndTurnNow(player) {
    this._dropUndo();
    this.trayMode = null;
    this.hideTradePanel();
    this.endTurn();
    this.saveToStorage();
    this.scheduleAiTurnsUntilHuman();
  }

  setPendingAction(action, { keepTray = false } = {}) {
    const player = this.currentPlayer;
    if (!player || !player.isHuman || this.winner || !this._buildPhase()) return;
    if ((this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */) return; // Cannot override robber placement / discard
    if (["road", "settlement", "city", "ship"].includes(action) && !this.api.tools(player.id)[action].ok) return; // pieces left, cards (the engine's tools(): ⚓ ships only in Seafarers)
    if (this.freeRoadsRemaining > 0 && action !== "road" && action !== "ship") return; // Road Building: place the free roads (or ships) first
    this._keepUndo();
    if (this.sea) this.sea.moveSel = null; // ⚓
    this.pendingAction = this.pendingAction === action ? null : action;
    this.confirmBuild = null;
    this._autoPick = false;
    if (!keepTray && this.trayMode === "cards") this.trayMode = null;
    this.canvas.style.cursor = this.pendingAction ? "crosshair" : "grab";
    this.hideTradePanel();
    this.sfx.click();
    this.render();
  }

  handleHumanBuyDevCard() {
    const player = this.currentPlayer;
    if (!player || !player.isHuman || this.winner || !this._buildPhase() || (this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */) return;
    if (!hasResources(player.resources, COSTS.development) || !this.devDeck.length) {
      this._flashPrompt(this.devDeck.length ? `A card costs ${resourceString(COSTS.development)} · you need ${missingCostString(player.resources, COSTS.development)}` : "The development deck is empty");
      return;
    }
    const r = this.api.act({ actor: player.id, type: "buyDev" });
    if (!r.ok) this._flashPrompt(this._say(r.reason));
  }

  /** Buy a development card for the human (UiEngine._do_buyDev). */
  _humanBuyDevNow(player) {
    this._dropUndo();
    // one tap: no confirm (with "Confirm placements" on this is still one tap — buying is explicit)
    this.buyDevelopmentCard(player);
    // leave a build mode the purchase made unaffordable
    if (this.pendingAction && this.pendingAction !== "robber" && !this.freeRoadsRemaining && !this._canPlaceAnything(player)) { this.pendingAction = null; this.confirmBuild = null; }
    if (this.trayMode === "build" && !["road", "settlement", "city", "development"].some((t) => hasResources(player.resources, COSTS[t]))) this.trayMode = null;
    if (this.sbp) this._sbpAfterHumanBuild();
    this.recomputeScores();
    if (this.rush) this._rushAfterAction(player);
    else { this.checkForWinner(player); this.saveToStorage(); this.render(); }
  }

  // Verb suffix for log grammar: "You discard" vs "Sage AI discards"
  _s(player) {
    return this._you(player) ? "" : "s";
  }

  _hexLabel(hex) {
    if (hex.resource === "sea") return "the sea"; // ⚓
    if (hex.lake) return "the Lake"; // v1.99.3
    if (hex.resource === "desert" || !hex.number) return "the Desert";
    return `${TERRAIN_NAME[hex.resource]} ${hex.number}`;
  }

  _robberInProgress() {
    return this.robberBusy || this.pendingAction === "robber" || !!this.pendingDiscard || this.robberVictimOptions?.length > 0;
  }

  handleHumanPlayDevCard(type) {
    const player = this.currentPlayer;
    if (!player || !player.isHuman || this.winner) return;
    if (!this.canPlayDevelopmentCard(player, type) || this._seaHumanBlocked()) return; // checks phase (Knight may be played before rolling)
    if (this.devPick) return;
    const r = this.api.act({ actor: player.id, type: "playDev", card: type });
    if (!r.ok) this._flashPrompt(this._say(r.reason));
  }

  /** Play a development card for the human (UiEngine._do_playDev); the prompts it opens (robber, free roads, picks) are the game's own state. */
  _humanPlayDevNow(player, type) {
    this.hideDevCardPicker();
    this._dropUndo();
    this.trayMode = null;
    this._trayFocus = null;
    if (this.pendingAction && this.pendingAction !== "robber") { this.pendingAction = null; this.confirmBuild = null; }
    // a card played by mistake can be taken back until it does something (see _cancelDevPlay)
    const logLen = this.logEntries.length;
    const d = { type, pid: player.id, la: this.largestArmyHolder, ev: this.stats?.ev?.length };
    const played = this.playDevelopmentCard(player, type);
    if (played) {
      d.logs = this.logEntries.slice(logLen);
      d.free = this.freeRoadsRemaining;
      this.devPlayed = this.devPick || this.pendingAction === "robber" || this.freeRoadsRemaining ? d : null;
    }
    this.sfx.click();
    if (played) {
      this.recomputeScores();
      this.checkForWinner(player);
      this.render();
    }
    return played;
  }

  toggleDevCardPicker() {
    // Cards live in the dock tray now (phones and desktop): one tap on a card plays it
    this.openCardsTray();
  }

  _legacyDevCardPicker() {
    if (!this.devCardPicker) return;
    if (this.devCardPicker.style.display === "none") {
      this.toggleBuildSheet?.(false);
      this.hideTradePanel();
      this.renderDevCardPicker();
      this.devCardPicker.style.display = "";
    } else {
      this.hideDevCardPicker();
    }
  }

  hideDevCardPicker() {
    if (this.devCardPicker) this.devCardPicker.style.display = "none";
  }

  renderDevCardPicker() {
    if (!this.devPickerCards) return;
    const human = this._me();
    if (!human) return;
    const canPlay = this.currentPlayer.isHuman;
    const rush = this.isRush();
    const lead = document.querySelector("#devPickerLead");
    if (lead) lead.textContent = rush ? "One card per roll. Cards bought now can be played after the next roll." : "One card per turn. Cards bought this turn can be played next turn.";
    const types = [...DEV_CARD_TYPES, "victoryPoint"];
    const owned = types.filter((t) => (t === "victoryPoint" ? human.devVictoryPoints : human.devCards[t] + human.newDevCards[t]) > 0);
    if (!owned.length) {
      this.devPickerCards.innerHTML = `<p class="lead" style="grid-column:1/-1">No development cards yet. Buy one for ${resourceString(COSTS.development)}.</p>`;
      return;
    }
    this.devPickerCards.innerHTML = owned.map((t) => {
      if (t === "victoryPoint") {
        return `<div class="dev-item">${`<span class="card">${cardSvg(t)}<span class="count">${human.devVictoryPoints}</span></span>`}<span class="dn">Victory Point</span><span class="dd">Counts automatically</span></div>`;
      }
      const count = human.devCards[t] + human.newDevCards[t];
      const enabled = canPlay && human.devCards[t] > 0 && this.canPlayDevelopmentCard(human, t);
      const why = human.devCards[t] === 0 ? (rush ? "New — after the next roll" : "New — play next turn") : CARD_TEXT[t];
      return `<div class="dev-item${enabled ? "" : " none"}"><span class="card">${cardSvg(t)}<span class="count">${count}</span></span><span class="dn">${DEV_NAME[t]}</span><span class="dd">${why}</span>
        <button type="button" class="btn primary dev-picker-btn" data-dev-type="${t}" ${enabled ? "" : "disabled"}>Play</button></div>`;
    }).join("");
    this.devPickerCards.querySelectorAll(".dev-picker-btn:not(:disabled)").forEach((btn) => {
      btn.addEventListener("click", () => this.handleHumanPlayDevCard(btn.dataset.devType));
    });
  }

  /** v1.20 a second tap of a double tap lands right where a piece was just placed: it must not pick or build the next one. */
  _isEchoTap(event) {
    const lb = this._lastBuild;
    if (!lb || performance.now() - lb.t > CONFIRM_TAP_GUARD_MS) return false;
    const { x: sx, y: sy } = this.getCanvasPoint(event);
    const w = this.screenToWorld(sx, sy), k = this.view.scale || 1;
    return Math.hypot(w.x - lb.x, w.y - lb.y) * k < 48;
  }

  handleBoardClick(event) {
    if (this.hotseat && (this.hsCoverOn != null || this._hsAway())) return; // pass & play: not this holder's move
    if (!this._viaIcon && this._isEchoTap(event)) return;
    if (this.setupPhase) {
      const { x: sx, y: sy } = this.getCanvasPoint(event);
      const world = this.screenToWorld(sx, sy);
      this.handleSetupClick(world.x, world.y);
      return;
    }
    const player = this.currentPlayer;
    if (!player || !player.isHuman || this.winner) return;
    if (this._seaHumanBlocked()) return; // ⚓ pick your gold first
    // v0.81: the compact trade sheet leaves the board visible (pinch / pan to look) — a tap there builds nothing
    if (this.isMobileLayout && this.tradeModal && this.tradeModal.style.display !== "none") return;
    // Robber placement is allowed before rolling (Knight); everything else needs the main phase
    const robberMode = this.pendingAction === "robber";
    if (!this._buildPhase() && !(robberMode && (this.phase === "pre_roll" || this.phase === "seven"))) {
      // v2.0.37 a tap on a corner before the roll: say so (it used to do nothing, as if the spot could not be built on)
      if (this.phase === "pre_roll" && !robberMode && !this.pendingDiscard) { const c = this.getCanvasPoint(event), w = this.screenToWorld(c.x, c.y); if (this.findNodeAt(w.x, w.y, () => true) != null) this._flashPrompt("Roll the dice first, then build."); }
      return;
    }
    if (this.pendingDiscard || this.robberVictimOptions?.length > 0) return;

    const { x: sx, y: sy } = this.getCanvasPoint(event);
    const world = this.screenToWorld(sx, sy);
    const x = world.x;
    const y = world.y;
    this._tapAt = { x, y, t: performance.now() }; // v2.0.37 the spot tapped last stays in view when the build card opens (_revealSpots)

    // Robber: a tap picks the tile. One victim (or none): it resolves by itself after a short
    // moment with Undo / Now in the dock; several: tap a portrait in the dock. With "Confirm
    // placements" on, the dock's Place button (or a second tap on the tile) commits.
    if (robberMode) {
      const cb = this.confirmBuild?.type === "robber" ? this.confirmBuild : null;
      if (cb && !this.isMobileLayout && this.hitTestConfirmIcon(x, y)) {
        this._applyRobber(player, cb.id, cb.victim);
        return;
      }
      const hexId = this.findHexAt(x, y);
      if (hexId == null) return;
      const legalHex = this.api.robberHexes(player.id).has(hexId); // the engine's moveRobber targets
      if (this.sea && this.sea.thief !== this._seaHexKind(hexId) && legalHex) this.sea.thief = this._seaHexKind(hexId); // ⚓ land = robber, sea = pirate
      if (!legalHex) {
        this._flashPrompt(this._robberBlockedReason(hexId, player), 4200);
        this.sfx.error?.();
        return;
      }
      const victims = this._stealVictims(hexId, player);
      if (cb && cb.id === hexId && (this.confirmPlacements || victims.length <= 1)) {
        // second tap on the chosen tile = go
        this._applyRobber(player, cb.id, cb.victim ?? this._defaultRobberVictim(hexId, player));
        return;
      }
      this.confirmBuild = { type: "robber", id: hexId,
        victim: victims.length === 1 ? victims[0] : this.confirmPlacements ? this._defaultRobberVictim(hexId, player) : null };
      if (!this.confirmPlacements && victims.length <= 1) this._startRobberTimer();
      else this._cancelRobberTimer();
      this._rushPickExtend(); // v2.00.6 choosing in Rush: the clock gets room for the tile and the victim
      this.sfx.click();
      this.render();
      return;
    }

    // ⚓ Seafarers: a lifted ship goes to the tapped dotted spot; a tap on an open-end ship lifts it
    if (this.pendingAction === "moveShip") { this._seaMoveTap(player, x, y); return; }
    if (this.sea && (!this.pendingAction || this.pendingAction === "build") && !this.freeRoadsRemaining) {
      // v1.31 a tap that reaches one of your movable ships: the nearer meaning wins (the corner / build spot or the ship);
      // when it could be either, a small chooser asks (Settlement · Move ship), like the Road / Ship chooser
      const ship = this._seaShipAt(player, x, y);
      if (ship != null) {
        const intent = this._seaShipTapIntent(player, ship, x, y);
        if (intent.act === "move") { this._seaStartMove(player, ship); return; }
        if (intent.act === "ask") { this._seaChooseShipOrBuild(player, ship, intent.targets, x, y); return; }
      }
    }

    if (!this.pendingAction) {
      // No build mode: a tap on a spot you could build selects it (Place / ✓ confirms) —
      // a stray tap while looking around never spends cards.
      const target = this._autoDetectTarget(player, x, y);
      if (!target) { const why = this._tapWhy(player, x, y); if (why) { this._flashPrompt(why); this.sfx.error?.(); this.render(); } return; } // v2.0.37 a tap on a corner that can't take a piece says why
      if (target.both) { this._seaChoosePiece(player, target, x, y, true); return; } // ⚓ v0.98: Road or Ship?
      this.pendingAction = target.type;
      this.confirmBuild = target;
      this._cbAt = performance.now();
      this._autoPick = true; // picked by a mode-less tap: the next tap may still mean another kind of piece
      this.canvas.style.cursor = "crosshair";
      this.sfx.click();
      this.render();
      return;
    }

    // The ✓ above a selected spot (desktop) / Place (phones) commits it
    if (this.confirmBuild && this.hitTestConfirmIcon(x, y)) {
      this._applyPiece(player, this.confirmBuild);
      return;
    }

    // Build mode: the legal spot under the finger. After a mode-less pick, every kind of piece is
    // still in play (v0.73: a road picked by mistake used to lock the next tap to roads, so a tap on
    // the corner built that road), and only a tap on the same spot builds.
    const auto = this._autoPick && this.confirmBuild && this.pendingAction === this.confirmBuild.type && this.pendingAction !== "robber";
    // v0.84 calm auto-glow (only corners lit): the usual corner-vs-road rule; a lit corner then builds in one tap (the
    // quiet roads around it make nothing ambiguous), an unlit road is only picked (below)
    const calm = !auto && this._isAutoGlow() && this._legalPlacementSpots()?.calm;
    let target = auto ? this._autoDetectTarget(player, x, y) : this._buildTargetAt(player, x, y);
    if (calm && target && target.type !== "road" && target.type !== "ship" && !target.multi) target = { ...target, ambiguous: false };
    if (!target) { this.confirmBuild = null; if (auto) { this.pendingAction = null; this._autoPick = false; this._syncAutoGlow(); } const why = this._tapWhy(player, x, y); if (why) this._flashPrompt(why); this.render(); return; }
    if (target.both) { // ⚓ v0.98: a coast edge that takes a road or a ship: a tiny Road / Ship chooser (a 2nd tap keeps the pick)
      if (this.confirmBuild && this.confirmBuild.id === target.id && (this.confirmBuild.type === "road" || this.confirmBuild.type === "ship")) target = this.confirmBuild;
      else { this._seaChoosePiece(player, target, x, y, auto); return; }
    }
    if (!auto && this._isAutoGlow() && !this._spotLit(target)) {
      // v2.0.37 the finger is on a corner that can't take a settlement (too close, not connected): say why, rather than pick the quiet road beside it
      const n = this.findNodeAt(x, y, () => true), nd = n != null ? this.geometry.nodes[n] : null, L = this.geometry.hexSize, k = this.view.scale || 1;
      if (nd && Math.hypot(x - nd.x, y - nd.y) <= Math.max(0.36 * L, Math.min(14 / k, 0.3 * L))) {
        const why = this._tapWhy(player, x, y);
        if (why) { this.confirmBuild = null; this._flashPrompt(why); this.sfx.error?.(); this.render(); return; }
      }
      // v0.84: auto-glow keeps roads quiet while a corner is lit; a tap on such an unlit road is a pick that waits for Place
      this.pendingAction = target.type;
      this.confirmBuild = { ...target, ambiguous: true };
      this._cbAt = performance.now();
      this._autoPick = true;
      this.sfx.click();
      this.render();
      return;
    }
    const lvl = this._confirmLevel();
    const same = this.confirmBuild && this.confirmBuild.type === target.type && this.confirmBuild.id === target.id;
    // Direct building (Never, or When unsure with a clear tap) builds at once; in between a corner and a road, or at a
    // Seafarers corner that also takes ships / roads, the chosen spot is shown first. Always: the spot is shown first.
    // A second tap on the shown spot builds it, but not when it follows within CONFIRM_TAP_GUARD_MS (a double tap).
    const direct = !auto && (lvl === "never" || (lvl === "unsure" && !target.ambiguous));
    const quick = same && performance.now() - this._cbAt >= CONFIRM_TAP_GUARD_MS;
    if (direct || quick) { this._applyPiece(player, target); return; }
    if (same) { this.render(); return; }
    if (auto) this.pendingAction = target.type;
    this.confirmBuild = target;
    this._cbAt = performance.now();
    this.sfx.click();
    this.render();
  }

  /**
   * ⚓ v1.31 A tap within reach of your own movable ship: { act: "build" } (go on with the normal build tap),
   * { act: "move" } or { act: "ask", target }. Distances in CSS px, so the rule is the same at every zoom:
   *  - a build spot clearly nearer than the ship (a corner within max(36% of an edge, 12 px), or a spot at most
   *    half as far as the ship's middle) builds; the build card being open also keeps building first (as before);
   *  - a tap clearly on the ship's middle (at most half as far as the build spot, and at least max(45% of an edge,
   *    18 px) from the corner) lifts the ship;
   *  - anything in between asks.
   */
  _seaShipTapIntent(player, ship, x, y) {
    const cb = this.confirmBuild;
    if (cb && this.hitTestConfirmIcon(x, y)) return { act: "build" };
    const t = this.pendingAction ? this._buildTargetAt(player, x, y) : this._autoDetectTarget(player, x, y);
    if (t && cb && cb.type === t.type && cb.id === t.id) return { act: "build" }; // a 2nd tap on the shown spot
    if (t && this.trayMode === "build") return { act: "build" };
    const geo = this.geometry, k = this.view.scale || 1;
    const mid = (id, f) => {
      const [a, b] = geo.edges[id].nodes.map((n) => geo.nodes[n]);
      return distancePointToSegment(x, y, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, b.x - (b.x - a.x) * f, b.y - (b.y - a.y) * f) * k;
    };
    const [sa, sb] = geo.edges[ship].nodes.map((n) => geo.nodes[n]);
    const L = Math.hypot(sb.x - sa.x, sb.y - sa.y) * k || geo.hexSize * k;
    const dShip = mid(ship, 0.35);
    const isCorner = (x) => !!x && (x.type === "settlement" || x.type === "city");
    // the corner the finger may have meant: the build target, else a buildable corner a little further out (the ship's
    // open end often is one, and the usual corner radius left only a ~2 px band where the tap could ask)
    let corner = isCorner(t) ? t : null;
    if (!corner && !this.freeRoadsRemaining && (!this.pendingAction || this.pendingAction === "build")) {
      const r = Math.max(0.5 * L, 26) / k;
      let best = null, bd = r;
      const S = this.api.spots(player.id, { free: false });
      geo.nodes.forEach((n) => {
        const d = Math.hypot(x - n.x, y - n.y);
        if (d < bd && (S.city.has(n.id) || S.settlement.has(n.id))) { bd = d; best = n.id; }
      });
      if (best != null) corner = { type: S.city.has(best) ? "city" : "settlement", id: best, ambiguous: true };
    }
    const edgeT = t && !isCorner(t) ? t : null;
    if (corner) {
      const n = geo.nodes[corner.id], dB = Math.hypot(x - n.x, y - n.y) * k;
      if (corner === t && (dB <= Math.max(0.36 * L, 12) || dB * 2 <= dShip)) return { act: "build" };
      if (dShip * 2 <= dB && dB >= Math.max(0.45 * L, 18)) return { act: "move" };
      return { act: "ask", targets: edgeT ? [corner, edgeT] : [corner] };
    }
    if (!edgeT) return { act: "move" };
    const dB = mid(edgeT.id, 0.25), dS = mid(ship, 0.25);
    if (dB * 2 <= dS) return { act: "build" };
    if (dS * 2 <= dB) return { act: "move" };
    return { act: "ask", targets: [edgeT] };
  }


  /** Mode-less tap: a city upgrade, a settlement spot or a road you can afford right now. */
  _autoDetectTarget(player, x, y) {
    // same picking as build mode: a tap near a corner means the corner, mid-edge means the road
    return this._buildTargetAt(player, x, y, this.freeRoadsRemaining > 0 ? "road" : "build");
  }

  /**
   * In build mode ("build" = every piece you can afford): the legal spot the finger meant.
   * v0.73: when a corner (settlement/city) and a road are both in reach, the corner wins within
   * 36% of an edge length (at least 14 CSS px) of it. A fingertip aimed at a corner lands a few px
   * off it, and the old rule (the road's middle half vs. the corner, each scaled by its own hit
   * radius) gave every tap more than ~15% along the edge to the road, i.e. ~5 px at fit on a phone.
   * Outside that zone the nearer of the corner and the road's middle 40% wins. Such a tap is
   * marked `ambiguous`, so a direct build shows the target first instead of placing it.
   * v0.74: a tap clearly on the road's middle (at most half as far from the middle 40% as from
   * the corner) is not ambiguous, so it still builds in one tap with Undo. At fit on a phone an
   * edge is ~30 px, so the corner's hit radius reaches the edge's middle and v0.73 marked every
   * road tap ambiguous, turning one-tap road building into two taps.
   */
  _buildTargetAt(player, x, y, pa = this.pendingAction) {
    const free = this.freeRoadsRemaining > 0;
    const all = pa === "build";
    const wantRoad = pa === "road" || (all && !free);
    const wantSet = pa === "settlement" || (all && !free);
    const wantCity = pa === "city" || (all && !free);
    let node = null, edge = null, ambiguous = false;
    const S = this.api.spots(player.id, { free }); // legal spots (engine): the hit-test only offers those
    // ⚓ Seafarers: an edge may take a road or a ship ("ship" mode: ships only; Road Building: either)
    const sea = this.sea, wantShip = !!sea && (pa === "ship" || all || free);
    const edgeType = (id) => (sea ? this._seaEdgeType(player, id, pa === "build" ? null : pa, free, S) : "road");
    if (wantSet || wantCity) node = this.findNodeAt(x, y, (id) => (wantCity && S.city.has(id)) || (wantSet && S.settlement.has(id)));
    if (wantRoad || wantShip) edge = this.findEdgeAt(x, y, (id) => (sea ? edgeType(id) != null : S.road.has(id)));
    if (node != null && edge != null) {
      ambiguous = true;
      const k = this.view.scale || 1; // world units -> CSS px
      const n = this.geometry.nodes[node];
      const [a, b] = this.geometry.edges[edge].nodes.map((id) => this.geometry.nodes[id]);
      const L = Math.hypot(b.x - a.x, b.y - a.y) || this.geometry.hexSize;
      const dn = Math.hypot(x - n.x, y - n.y);
      // v2.0.38 the corner (a settlement / city: worth more than a road) wins a doubtful tap. Its zone is half a fingertip (CORNER_ZONE_PX,
      // a 9 mm finger is ~34 css px) up to 45% of the edge (v2.0.1: at fit on a 5-6 player board an edge is ~30 px; the road keeps its middle);
      // outside it the road wins only a tap clearly on it (at most half as far from its middle 40% as from the corner), else the corner
      // (still marked ambiguous, so "When unsure" shows it before it is built)
      if (dn <= Math.max(0.36 * L, Math.min(CORNER_ZONE_PX / k, 0.45 * L))) edge = null;
      else {
        const t = 0.3, ax = a.x + (b.x - a.x) * t, ay = a.y + (b.y - a.y) * t, bx = b.x - (b.x - a.x) * t, by = b.y - (b.y - a.y) * t;
        const ds = distancePointToSegment(x, y, ax, ay, bx, by);
        if (ds <= 0.5 * dn) { node = null; ambiguous = false; }
        else edge = null;
      }
    }
    if (node != null) {
      // ⚓ v1.20 a Seafarers corner that also takes a road or a ship (coast, harbour, ship end) always asks: a tap near it
      // may mean the piece beside it. `multi` survives the calm auto-glow rule.
      const multi = !!sea && !free && (all || pa === "settlement" || pa === "city") && this.geometry.nodes[node].edgeIds.some((e) => this._seaEdgeType(player, e, null, false, S) != null);
      return { type: S.city.has(node) && wantCity ? "city" : "settlement", id: node, ambiguous: ambiguous || (multi && all), ...(multi ? { multi: true } : {}) };
    }
    if (edge != null) {
      const both = !!sea && this._seaBoth(player, edge, pa === "build" ? null : pa, free, S); // ⚓ v0.98: Road / Ship chooser
      return both ? { type: edgeType(edge), id: edge, ambiguous, both } : { type: edgeType(edge), id: edge, ambiguous };
    }
    return null;
  }

  /** Build the piece (pay, place, score). Offers Undo for a few seconds unless the game just ended. */
  _commitBuild(player, cb) {
    const before = { pa: this.pendingAction, tray: this.trayMode, free: this.freeRoadsRemaining,
      lr: this.longestRoadHolder, la: this.largestArmyHolder, logLen: this.logEntries.length };
    const always = this._undoAlways();
    this._keepUndo();
    if (always) Object.assign(before, this._undoSnap(player), { sOrder: [...player.settlements] }); // the public card tracker and the statistics log, to put back exactly
    this._autoPick = false;
    let built = false;
    let paid = null;
    let isle = null; // ⚓ island bonus earned by this settlement
    if (cb.type === "ship") { // ⚓ Seafarers
      const isFree = this.freeRoadsRemaining > 0;
      if (this.sea?.placeShip(player, cb.id, { free: isFree })) {
        if (!isFree) { this.payToBank(player, COSTS.ship); paid = COSTS.ship; this.emit({ type: "built", seat: player.id, piece: "ship", at: cb.id, how: "paid" }); }
        else {
          this.freeRoadsRemaining -= 1;
          if (this.freeRoadsRemaining > 0 && !this._hasLegalRoad(player, true)) this.freeRoadsRemaining = 0;
          this.emit({ type: "built", seat: player.id, piece: "ship", at: cb.id, how: "free", remaining: this.freeRoadsRemaining, i: 0 });
        }
        built = true;
      }
    } else if (cb.type === "road") {
      const isFreeRoad = this.freeRoadsRemaining > 0;
      if (this.placeRoad(player, cb.id, { free: isFreeRoad })) {
        if (!isFreeRoad) { this.payToBank(player, COSTS.road); paid = COSTS.road; }
        else {
          this.freeRoadsRemaining -= 1;
          // No pieces or legal spots left — forfeit the remaining free road
          if (this.freeRoadsRemaining > 0 && !this._hasLegalRoad(player, true)) this.freeRoadsRemaining = 0;
          this.emit({ type: "built", seat: player.id, piece: "road", at: cb.id, how: "free", remaining: this.freeRoadsRemaining, i: 0 });
        }
        if (!isFreeRoad) this.emit({ type: "built", seat: player.id, piece: "road", at: cb.id, how: "paid" });
        built = true;
      }
    } else if (cb.type === "settlement") {
      if (this.placeSettlement(player, cb.id, false)) {
        this.payToBank(player, COSTS.settlement); paid = COSTS.settlement;
        this.emit({ type: "built", seat: player.id, piece: "settlement", at: cb.id, how: "paid" });
        if (this.sea) isle = this._seaOnSettlement(player, cb.id); // ⚓ +2 for a new island
        built = true;
      }
    } else if (cb.type === "city") {
      if (this.placeCity(player, cb.id, false)) {
        this.payToBank(player, COSTS.city); paid = COSTS.city;
        this.emit({ type: "built", seat: player.id, piece: "city", at: cb.id, how: "paid" });
        built = true;
      }
    }
    this.confirmBuild = null;
    if (!built) {
      if (this.rush) this.emit({ type: "note", key: "tooSlow" });
      this.render();
      return false;
    }
    const animPos = this.getBuildPosition(cb);
    if (animPos) this._lastBuild = { t: performance.now(), x: animPos.x, y: animPos.y };
    if (animPos) this.placementAnims.push({ ...animPos, type: cb.type, startTime: Date.now() });
    // Road Building: stay in road mode while free roads remain; otherwise leave build mode
    if (this.freeRoadsRemaining > 0) this.pendingAction = "road";
    else { this.pendingAction = null; this.canvas.style.cursor = "grab"; }
    this.trayMode = null;
    if (this.devPlayed?.type === "roadBuilding") this.devPlayed = null; // the card took effect
    const undo = { kind: "build", type: cb.type, id: cb.id, pid: player.id, paid, ...before, isle, dock: !!isle && !always, // ⚓ a new island: Undo / OK in the dock (Undo always: the Undo pill, End turn stays)
      icon: cb.type, noun: cb.type === "settlement" ? "" : cb.type, label: { road: before.free ? "Free road placed" : "Road built", ship: before.free ? "Free ship placed" : "Ship built", settlement: isle ? "+2 points · New island" : "Settlement built", city: "City built" }[cb.type] };
    if (this.rush) {
      this._rushAfterAction(player);
    } else {
      if (this.sbp) this._sbpAfterHumanBuild();
      this.recomputeScores();
      this.checkForWinner(player);
      this.saveToStorage();
      this.render();
    }
    undo.logs = this.logEntries.slice(before.logLen);
    if (this.winner) this._dropUndo();
    else if (always) this._setUndo(undo, 0); // no time limit: until a roll, a card, a trade, a steal or End turn
    else if (this._confirmLevel() !== "always") this._setUndo(undo);
    return true;
  }

  /** Move the robber to a chosen (legal) tile and steal — the confirm step of robber mode. */
  _commitRobber(player, hexId, chosenVictim = null) {
    if (this.pendingAction !== "robber" || !this._robberHexAllowed(hexId, player)) return;
    if (!this._rvNoRec) this._cancelRobberTimer();
    this.confirmBuild = null;
    this.devPlayed = null; // a Knight can no longer be taken back
    const hex = this.geometry.hexes[hexId];
    const pirate = !!this.sea && hex.resource === "sea"; // ⚓
    if (pirate) this.sea.pirateHexId = hexId; else this.robberHexId = hexId;
    if (this.sea) this.sea.thief = null;
    this.emit({ type: "robberMoved", seat: player.id, hex: hexId, pirate });
    this.pendingAction = null;

    // Check for steal victims
    const victims = this._stealVictims(hexId, player);
    if (victims.length === 0) {
      if (!this._rvNoRec) this.emit({ type: "noVictim", seat: player.id }); // _rvNoRec: the Rush auto move, silent as v1.96's moveRobberAndSteal
      this.robberContext = null;
    } else if (victims.length === 1 || victims.includes(chosenVictim)) {
      this.stealFromVictim(player, victims.includes(chosenVictim) ? chosenVictim : victims[0]);
      this.robberContext = null;
    } else {
      // Multiple victims — show selection panel
      this.robberVictimOptions = victims;
      if (!this._rvNoRec) this._rushPickExtend();
      this.showVictimPanel(player, victims);
    }
    if (this._rvNoRec) return; // the Rush auto move saves and renders afterwards, as v1.96 did
    this.saveToStorage();
    this.render();
  }

  handleCanvasMouseMove(event) {
    const { x: sx, y: sy } = this.getCanvasPoint(event);
    this.hoverPointer.x = sx;
    this.hoverPointer.y = sy;
    const ds = this.dragState;
    if (ds.pending && !ds.active && Math.hypot(sx - ds.startX, sy - ds.startY) > 4) {
      ds.active = true; // a press only becomes a drag once it moves; a still press stays a click
      this._setViewMoving(true);
    }
    if (ds.active) {
      this.view.offsetX = ds.baseOffsetX + (sx - ds.startX);
      this.view.offsetY = ds.baseOffsetY + (sy - ds.startY);
      this._clampView();
      this.canvas.style.cursor = "grabbing";
      this._viewChanged();
      return;
    }
    const world = this.screenToWorld(sx, sy);
    this.updateHoverTargets(world.x, world.y);
    this.drawCanvasScene();
  }

  handleCanvasMouseLeave() {
    this.hoverHexId = null;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.hoverTooltip = "";
    if (!this.dragState.active) this.canvas.style.cursor = this.pendingAction ? "crosshair" : "grab";
    this.drawCanvasScene();
  }

  handleCanvasMouseDown(event) {
    if (event.button !== 0) return;
    this._stopViewMotion();
    const ds = this.dragState;
    const { x: sx, y: sy } = this.getCanvasPoint(event);
    ds.pending = true;
    ds.active = false;
    ds.startX = sx;
    ds.startY = sy;
    ds.baseOffsetX = this.view.offsetX;
    ds.baseOffsetY = this.view.offsetY;
  }

  handleCanvasMouseUp() {
    const ds = this.dragState;
    const dragged = ds.active;
    ds.pending = false;
    ds.active = false;
    if (!dragged) return;
    this._suppressClick = true; // the click event that follows a drag is not a board click
    window.setTimeout(() => { this._suppressClick = false; }, 0);
    this.canvas.style.cursor = this.pendingAction ? "crosshair" : "grab";
    this._setViewMoving(false);
    this.drawCanvasScene();
  }

  /** Mouse wheel zooms at the pointer; trackpad pinch (ctrl+wheel) zooms smoothly; two-finger trackpad scroll pans. */
  handleCanvasWheel(event) {
    event.preventDefault();
    this._stopViewMotion();
    let dx = event.deltaX, dy = event.deltaY;
    if (event.deltaMode === 1) { dx *= 16; dy *= 16; } else if (event.deltaMode === 2) { dx *= 400; dy *= 400; }
    const pt = this.getCanvasPoint(event);
    if (event.ctrlKey) this.zoomAt(pt.x, pt.y, Math.exp(-clamp(dy, -60, 60) * 0.01));
    else if (Math.abs(dx) > 0.5) {
      this.view.offsetX -= dx;
      this.view.offsetY -= dy;
      this._clampView();
      this._viewChanged();
    } else this.zoomAt(pt.x, pt.y, Math.exp(-clamp(dy, -120, 120) * 0.0022));
    this._setViewMoving(true);
    clearTimeout(this._wheelTimer);
    this._wheelTimer = window.setTimeout(() => this._setViewMoving(false), 160);
  }

  // ── Touch: native-map style gestures ────────────────────────────────────
  // One finger: tap = select/confirm (unchanged rules), drag = pan (with momentum).
  // Two fingers: pinch-zoom anchored at the midpoint + pan with the midpoint.
  // Double tap (only when no placement is in progress) toggles fit <-> 2x at the tapped point.
  _bindTouchGestures() {
    const ts = (this.touchState = { mode: null, startX: 0, startY: 0, lastX: 0, lastY: 0, startTime: 0, samples: [], pair: null, lastTapTime: 0, lastTapX: 0, lastTapY: 0 });
    const pt = (t) => this.getCanvasPoint(t);
    const pairOf = (list) => {
      const a = pt(list[0]), b = pt(list[1]);
      return { midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2, dist: Math.hypot(b.x - a.x, b.y - a.y) };
    };
    const startPan = (touch) => {
      const p = pt(touch);
      ts.mode = "pan";
      ts.lastX = p.x;
      ts.lastY = p.y;
      ts.samples = [{ t: performance.now(), x: p.x, y: p.y }];
      this._setViewMoving(true);
    };
    this.canvas.addEventListener("touchstart", (event) => {
      event.preventDefault();
      const wasMoving = !!this._coasting; // v1.20 a finger that stops a coasting (flung) board is not a tap
      this._stopViewMotion();
      this.dragState.pending = false;
      this.dragState.active = false;
      if (event.touches.length >= 2) {
        ts.mode = "pinch";
        ts.pair = pairOf(event.touches);
        ts.lastTapTime = 0;
        this._setViewMoving(true);
      } else if (event.touches.length === 1) {
        const p = pt(event.touches[0]);
        ts.mode = "tap";
        ts.stopTap = wasMoving && event.touches.length === 1;
        ts.startX = ts.lastX = p.x;
        ts.startY = ts.lastY = p.y;
        ts.startTime = event.timeStamp; // event time: a busy main thread must not turn a tap into a long press
        ts.startCX = event.touches[0].clientX; ts.startCY = event.touches[0].clientY;
        ts.aim = this._aimsLegalSpot(p.x, p.y); // v2.0.1: a finger resting on a legal spot is placing, not asking about the hex
        ts.samples = [{ t: ts.startTime, x: p.x, y: p.y }];
        // v0.96: hold a hex still for HEX_HOLD_MS: who it pays (a tap, a drag or a pinch cancels the hold)
        clearTimeout(ts.holdTimer);
        ts.holdTimer = window.setTimeout(() => {
          if (ts.mode !== "tap" || ts.aim || !this.showHexCallout(ts.startX, ts.startY)) return;
          ts.mode = "hold";
          try { navigator.vibrate?.(12); } catch (_) { /* no haptics */ }
        }, HEX_HOLD_MS);
      }
      if (event.touches.length >= 2) clearTimeout(ts.holdTimer);
      if (ts.mode !== "hold") this.hideHexCallout();
    }, { passive: false });

    this.canvas.addEventListener("touchmove", (event) => {
      event.preventDefault();
      if (ts.mode === "pinch" && event.touches.length >= 2) {
        const pair = pairOf(event.touches);
        const prev = ts.pair;
        const world = this.screenToWorld(prev.midX, prev.midY);
        const f = prev.dist > 0 ? pair.dist / prev.dist : 1;
        this.view.scale = clamp(this.view.scale * f, this._minScale(), this._maxScale());
        this._userZoomed = true;
        this.view.offsetX = pair.midX - world.x * this.view.scale;
        this.view.offsetY = pair.midY - world.y * this.view.scale;
        this._clampView();
        ts.pair = pair;
        this._viewChanged();
        return;
      }
      if (event.touches.length !== 1) return;
      const p = pt(event.touches[0]);
      if (ts.mode === "tap" && Math.hypot(p.x - ts.startX, p.y - ts.startY) > TAP_SLOP_PX) {
        ts.mode = "pan";
        this._setViewMoving(true);
      }
      if (ts.mode !== "pan") return;
      this.view.offsetX += p.x - ts.lastX;
      this.view.offsetY += p.y - ts.lastY;
      if (this.sea && this._fitScale && this.view.scale > this._fitScale * 1.01) this._userZoomed = true; // 🌊 a manual pan also parks the auto camera
      ts.lastX = p.x;
      ts.lastY = p.y;
      const now = event.timeStamp;
      ts.samples.push({ t: now, x: p.x, y: p.y });
      while (ts.samples.length > 2 && now - ts.samples[0].t > 100) ts.samples.shift();
      this._clampView();
      this._viewChanged();
    }, { passive: false });

    const end = (event, cancelled) => {
      if (event.cancelable) event.preventDefault();
      if (event.touches.length > 0) {
        // pinch → one finger left: keep panning with it (no jump)
        if (ts.mode === "pinch" && event.touches.length === 1) startPan(event.touches[0]);
        else if (event.touches.length >= 2) ts.pair = pairOf(event.touches);
        return;
      }
      const mode = ts.mode;
      ts.mode = null;
      clearTimeout(ts.holdTimer);
      if (mode === "hold") { ts.lastTapTime = 0; return; } // the callout stays up until the next touch
      if (mode === "pan" && !cancelled) {
        const s0 = ts.samples[0], s1 = ts.samples[ts.samples.length - 1];
        const dt = s1.t - s0.t;
        if (dt > 0 && event.timeStamp - s1.t < 60) this._startMomentum((s1.x - s0.x) / dt, (s1.y - s0.y) / dt);
        else this._setViewMoving(false);
        return;
      }
      if (mode === "pan" || mode === "pinch") { this._setViewMoving(false); return; }
      if (mode !== "tap" || cancelled || event.timeStamp - ts.startTime > (ts.aim ? TAP_AIM_MAX_MS : 600)) return;
      if (ts.stopTap) { ts.stopTap = false; ts.lastTapTime = 0; return; } // it only stopped the board moving
      const touch = event.changedTouches[0];
      // v2.0.1: a tap lands where the finger first came down (it never left the slop): the lift point drifts a few px
      const p = pt({ clientX: ts.startCX ?? touch.clientX, clientY: ts.startCY ?? touch.clientY });
      const now = event.timeStamp;
      // While placing (setup, build/robber mode, or a ✓ is showing) a quick second tap is a
      // selection/confirmation, never a double-tap zoom
      const placing = !!(this.setupPhase || (this.pendingAction && !this._isAutoGlow()) || this.confirmBuild || this.robberVictimOptions?.length > 0
        || this.pendingDiscard || this.devPick || this.pendingIncomingTrade || this.tradeModal?.style.display !== "none");
      // v0.81: taps that fall between the hand's cards (the fan lies over the board) never zoom the board
      const fanTop = this.isMobileLayout ? this.resourceCardStrip?.getBoundingClientRect().top : null;
      const inFan = fanTop != null && fanTop > 0 && touch.clientY >= fanTop - 8;
      if (!placing && !inFan && now - ts.lastTapTime < 320 && Math.hypot(p.x - ts.lastTapX, p.y - ts.lastTapY) < 36) {
        ts.lastTapTime = 0;
        this.handleDoubleTapZoom(touch.clientX, touch.clientY);
        return;
      }
      // Hover targets come from the tap point itself (never from an earlier drag)
      const world = this.screenToWorld(p.x, p.y);
      this.updateHoverTargets(world.x, world.y);
      this.handleBoardClick({ clientX: ts.startCX ?? touch.clientX, clientY: ts.startCY ?? touch.clientY });
      this.hoverNodeId = this.hoverEdgeId = this.hoverHexId = null;
      this.hoverTooltip = "";
      this.renderStatusAndControls();
      ts.lastTapTime = placing ? 0 : now;
      ts.lastTapX = p.x;
      ts.lastTapY = p.y;
    };
    this.canvas.addEventListener("touchend", (event) => end(event, false), { passive: false });
    this.canvas.addEventListener("touchcancel", (event) => end(event, true), { passive: false });
    // v0.96: desktop — right-click a hex for the same callout; any other press closes it
    this.canvas.addEventListener("contextmenu", (event) => { event.preventDefault(); const p = this.getCanvasPoint(event); this.showHexCallout(p.x, p.y); });
    document.addEventListener("pointerdown", (event) => { if (event.button === 0 && event.pointerType === "mouse") this.hideHexCallout(); }, true);
  }

  /** v2.0.1 Is (x, y) (canvas css px) on a legal spot of the action in progress (set-up piece, build, robber)? Read-only. */
  _aimsLegalSpot(x, y) {
    try {
      const player = this.setupPhase ? this.players[this.setupQueue[this.setupStep]] : this.currentPlayer;
      if (!player?.isHuman || this.winner) return false;
      const w = this.screenToWorld(x, y);
      if (this.setupPhase) {
        const spots = this.api.spots(player.id);
        if (this.setupAction === "settlement") return this.findNodeAt(w.x, w.y, (id) => spots.settlement.has(id)) != null;
        if (this.setupAction === "road") return this.sea ? !!this._seaSetupEdgeAt(player, w.x, w.y) : this.findEdgeAt(w.x, w.y, (id) => spots.road.has(id)) != null;
        return false;
      }
      if (this.pendingAction === "robber") { const id = this.findHexAt(w.x, w.y); return id != null && this.api.robberHexes(player.id).has(id); }
      if (!this.pendingAction || !this._buildPhase()) return false;
      return !!this._buildTargetAt(player, w.x, w.y);
    } catch (_) { return false; }
  }

  /** v0.96 long-press (phones) / right-click (desktop) on a hex: a small callout above it — what the hex is, who it
   *  pays on its number ("Pays: Blaauw ×1 · You ×2 (city)", with avatars) and whether the robber / pirate blocks it.
   *  (x, y) in canvas css px. Returns false where there is no hex (the press then does nothing). */
  showHexCallout(x, y) {
    const g = this.geometry;
    if (!g || !this.players?.length) return false;
    const w = this.screenToWorld(x, y);
    let hex = null, best = g.hexSize * 0.95;
    g.hexes.forEach((h) => { const d = Math.hypot(h.center.x - w.x, h.center.y - w.y); if (d < best) { best = d; hex = h; } });
    if (!hex) return false;
    const robber = this.robberHexId === hex.id, pirate = this.sea?.pirateHexId === hex.id;
    if (hex.resource === "sea" && !pirate) return false;
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const name = (p) => (p.isHuman && this.players.filter((q) => q.isHuman).length === 1 ? "You" : p.short || p.name);
    const by = new Map();
    g.nodes.forEach((n) => {
      if (!n.structure || n.owner == null || !(n.adjacentHexes || []).includes(hex.id)) return;
      const e = by.get(n.owner) || { n: 0, city: false };
      e.n += n.structure === "city" ? 2 : 1; e.city = e.city || n.structure === "city";
      by.set(n.owner, e);
    });
    const title = hex.resource === "sea" ? "Sea" + (this._seaStyle?.() ? " · " + this.seaLabel().split(" · ")[1] : "") : hex.lake ? "Lake" : `${TERRAIN_NAME[hex.resource] || hex.resource}${hex.number ? ` · ${hex.number}` : ""}`;
    let pays;
    if (hex.resource === "sea") pays = "";
    else if (hex.resource === "desert" || !hex.number) pays = `<div class="hc-row hc-none">Pays nobody</div>`;
    else if (!by.size) pays = `<div class="hc-row hc-none">No one builds here yet</div>`;
    else pays = `<div class="hc-row"><span class="hc-lbl">${robber ? "Would pay" : "Pays"}</span>${[...by.entries()].sort((a, b) => b[1].n - a[1].n || a[0] - b[0]).map(([pid, e]) => {
      const p = this.players[pid];
      return `<span class="hc-who" style="--seat:var(--p${pid})">${this._av(p, "hc-av")}<b style="color:var(--p${pid}-text)">${esc(name(p))}</b>&nbsp;×${e.n}${e.city ? " <i>(city)</i>" : ""}</span>`;
    }).join('<span class="hc-dot">·</span>')}</div>`;
    const block = robber ? `<div class="hc-row hc-block">Robber here: pays nothing until it moves</div>`
      : pirate ? `<div class="hc-row hc-block">Pirate here: no ships may pass next to it</div>` : "";
    let el = this._hexCallout;
    if (!el) {
      el = this._hexCallout = document.createElement("div");
      el.className = "hex-callout"; el.setAttribute("role", "status");
      (this.canvas.parentElement || document.body).appendChild(el);
    }
    el.innerHTML = `<div class="hc-title">${esc(title)}</div>${pays}${block}`;
    el.hidden = false;
    // above the hex (below it when there is no room), kept inside the board with a 8 px margin
    const c = this.worldToScreen(hex.center.x, hex.center.y), r = g.hexSize * this.view.scale;
    const bw = this.boardWidth, cw = el.offsetWidth, ch = el.offsetHeight;
    const top = c.y - r - ch - 6 >= 8 ? c.y - r - ch - 6 : Math.min(this.boardHeight - ch - 8, c.y + r + 6);
    el.style.left = `${Math.round(clamp(c.x - cw / 2, 8, Math.max(8, bw - cw - 8)))}px`;
    el.style.top = `${Math.round(Math.max(8, top))}px`;
    clearTimeout(this._hexCalloutTimer);
    this._hexCalloutTimer = window.setTimeout(() => this.hideHexCallout(), 5000);
    return true;
  }

  hideHexCallout() {
    clearTimeout(this._hexCalloutTimer);
    if (this._hexCallout && !this._hexCallout.hidden) this._hexCallout.hidden = true;
  }

  // ── View: limits, clamping, motion ──────────────────────────────────────
  _minScale() { return this._fitScale; }
  _maxScale() { return this._fitScale * (this.sea ? 3.4 : this.bigBoard ? 3 : 2.5); } // ⚓ the Seafarers map is bigger: zoom in further

  /** Island bounds (world) and the visible board area (screen), shared by fit and clamping. */
  _viewFrame() {
    const g = this.geometry, hs = g.hexSize;
    const mobile = this.isMobileLayout;
    this._hScale = 0; // v0.78: re-chosen below on phones (see harbourScale)
    if (mobile && this.app) return this._phoneFrame();
    const xs = g.hexes.map((h) => h.center.x), ys = g.hexes.map((h) => h.center.y);
    // ⚓ Seafarers: the whole scenario frame (outer sea hexes included, ships may sail there)
    const mx = hs * (this.sea ? 0.9 : 1.75), my = hs * (this.sea ? 1.0 : 1.7);
    const box = { minX: Math.min(...xs) - mx, maxX: Math.max(...xs) + mx, minY: Math.min(...ys) - my, maxY: Math.max(...ys) + my };
    // v0.76: harbour pills that sit further out than the margin (bays of the 5–6 player board) widen the box
    harbourBadges(this, harbourScale(this)).forEach((q) => {
      const u = hs / 100, bx = g.centerX + q.x * u, by = g.centerY + q.y * u, hw = (q.w / 2 + 6) * u, hh = (q.h / 2 + 6) * u;
      box.minX = Math.min(box.minX, bx - hw); box.maxX = Math.max(box.maxX, bx + hw); box.minY = Math.min(box.minY, by - hh); box.maxY = Math.max(box.maxY, by + hh);
    });
    const vp = { l: 10, t: 10, W: Math.max(50, this.boardWidth - 20), H: Math.max(50, this.boardHeight - 20) };
    return { box, vp };
  }

  /** v0.96 phones: the LAND (land hexes with their beach, plus every harbour pill) is fitted into the free area between
   *  the HUD and the hand, with the same breathing room (BOARD_MARGIN css px) to the HUD, the hand and both screen
   *  edges. Seafarers fits its islands, not its sea frame (ships may sail past the fit; pan or zoom out to see them).
   *  The trade-offer room above the hand is kept free only where the board has height to spare (it never shrinks the
   *  board, and offers coming and going never move it). */
  _phoneFrame() {
    const g = this.geometry, hs = g.hexSize, u = hs / 100;
    const land = g.hexes.filter((h) => h.resource !== "sea");
    const hexes = land.length ? land : g.hexes;
    const xs = hexes.map((h) => h.center.x), ys = hexes.map((h) => h.center.y);
    const box0 = { minX: Math.min(...xs) - LAND_BEACH_X * hs, maxX: Math.max(...xs) + LAND_BEACH_X * hs, minY: Math.min(...ys) - LAND_BEACH_Y * hs, maxY: Math.max(...ys) + LAND_BEACH_Y * hs };
    const cs = getComputedStyle(this.app), M = BOARD_MARGIN;
    const fan = parseFloat(cs.getPropertyValue("--fan-h")) || 112;
    const boardTop = parseFloat(cs.getPropertyValue("--board-top")) || 0;
    let ins;
    if (this.labMode) ins = { t: 8, r: 8, b: 8, l: 8 }; // AI Lab board: its own frame, nothing over it
    // portrait: the hand's cards start HAND_LIP px below the top of its fan; landscape: the hand sits in the right column
    else if (this.isLandscapePhone) ins = { t: boardTop + M - 6 + (this._chromeTopPad || 0), r: M, b: M, l: M };
    else ins = { t: boardTop + M + (this._chromeTopPad || 0), r: M, b: fan - HAND_LIP + M + (this._trayUp || 0), l: M };
    const vp = { l: ins.l, t: ins.t, W: Math.max(50, this.boardWidth - ins.l - ins.r), H: Math.max(50, this.boardHeight - ins.t - ins.b) };
    const withPills = (s) => {
      const b = { ...box0 };
      harbourBadges(this, s).forEach((q) => {
        const bx = g.centerX + q.x * u, by = g.centerY + q.y * u, hw = (q.w / 2) * u, hh = (q.h / 2) * u;
        b.minX = Math.min(b.minX, bx - hw); b.maxX = Math.max(b.maxX, bx + hw); b.minY = Math.min(b.minY, by - hh); b.maxY = Math.max(b.maxY, by + hh);
      });
      return b;
    };
    const fitOf = (b) => Math.min(vp.W / (b.maxX - b.minX), vp.H / (b.maxY - b.minY));
    // v0.78: the harbour pills grow on phones (ratio >= 12 px) but never at the cost of the board: the largest pill scale
    // that costs the board at most 4% of the size the v0.77-size pills (scale 1.38) allow
    let box = withPills(1.38), hS = 1.38;
    const kp = this._pillKept(); // v2.0.34 a steal picker is up: the pills keep the size the last full fit chose (see _fitTarget)
    const k0 = kp ? 0 : fitOf(box);
    if (kp) { hS = kp.hScale; box = withPills(hS); }
    for (let s = this.sea && this._hPx ? seaHarbourScale(this._hPx, true) : harbourScaleWanted(hs); !kp && s > 1.38; s -= 0.08) {
      const b = withPills(s);
      if (fitOf(b) >= k0 * 0.96) { box = b; hS = s; break; }
    }
    // the ratio text (25·s art units, see harbourBadges) never under PILL_MIN_FONT css px at the fitted size
    // (v0.99: landscape too, where the Classic boards do not open zoomed and were left at 10-11.5 px. Seafarers landscape
    // keeps its own sizing: its pills follow the fitted hex (seaHarbourScale) and read >= 12.7 px at Fit; growing them in
    // the first sizing pass shrinks that hex and widens the coast clearance until a strait's pill no longer finds sea)
    // (v1.00: Seafarers landscape too: a pill that slides out along its normal can cost the board a little height, and a
    // strait too narrow for the grown pill now gets the compact one, see harbourBadges)
    for (let i = 0; i < 3 && !kp; i += 1) {
      const need = Math.min(3, (PILL_MIN_FONT * 100) / (25 * hs * fitOf(box)));
      if (need <= hS + 0.005) break;
      hS = need; box = withPills(hS);
    }
    this._hScale = hS;
    if (!this.labMode && !this.isLandscapePhone && this.isRush() && !this.winner) {
      // Rush (bots offer you trades all game): the docked offer card's room above the hand is kept free of land, so an
      // offer never covers a tile and offers coming and going never move the board (v0.93). Where the land has height to
      // spare (the island is width-bound on a phone) that room comes out of the spare height and costs the board nothing.
      const slack = vp.H - (box.maxY - box.minY) * fitOf(box);
      // (centred, the bottom gap is half the slack: take d off the bottom so that d + (slack - d) / 2 = OFFER_ROOM)
      // On a height-bound board (Seafarers, 5–6 players) the room may cost the land at most OFFER_MAX_COST of its size;
      // beyond that a docked offer overlaps the lowest coast for its few seconds rather than the board staying small.
      const R = OFFER_ROOM, d = slack >= 2 * R ? 0 : slack >= R ? 2 * R - slack : R;
      const landH = (box.maxY - box.minY) * fitOf(box);
      vp.H -= Math.min(d, Math.max(0, slack) + OFFER_MAX_COST * landH);
    }
    return { box, vp };
  }

  /** Keep the island in view. On an axis where it is larger than the view it must cover the view
   *  edge to edge; where it is smaller it must stay inside, and that slack shrinks smoothly to
   *  "centred" as the zoom approaches fit (so the fitted board never drifts, and pinches stay anchored). */
  _clampView(v = this.view) {
    if (!this.geometry) return v;
    const { box, vp } = this._viewFrame();
    v.scale = clamp(v.scale, this._minScale(), this._maxScale());
    const t = clamp((v.scale / this._minScale() - 1) / 0.06, 0, 1);
    const axis = (off, min, max, start, size) => {
      const span = (max - min) * v.scale;
      const give = size * 0.12 * t; // a little overscroll once zoomed, so pinches near an edge stay anchored
      if (span <= size) {
        const centred = start + size / 2 - ((min + max) / 2) * v.scale;
        const slack = ((size - span) / 2) * t + give;
        return clamp(off, centred - slack, centred + slack);
      }
      return clamp(off, start + size - max * v.scale - give, start - min * v.scale + give);
    };
    v.offsetX = axis(v.offsetX, box.minX, box.maxX, vp.l, vp.W);
    v.offsetY = axis(v.offsetY, box.minY, box.maxY, vp.t, vp.H);
    return v;
  }

  /** The view moved: redraw on the next animation frame (at most once per frame). */
  _viewChanged() {
    if (this.boardRenderer) this.boardRenderer.requestDraw();
    else this._classicDirty = true;
    // zoomed in, the board runs under the hand: the fan gets a solid backdrop (nothing shows through the cards)
    const zoomed = !!(this._fitScale && this.view.scale > this._fitScale * 1.05);
    if (zoomed !== this._zoomedCls) { this._zoomedCls = zoomed; this.app?.classList.toggle("board-zoomed", zoomed); }
  }

  /** While the view moves, the SVG renderer reuses its cached layer (scaled) and re-bakes afterwards. */
  _setViewMoving(on) {
    this.viewMoving = on;
    if (!on) this.boardRenderer?.requestDraw();
  }

  _stopViewMotion() {
    if (this._viewAnim) { cancelAnimationFrame(this._viewAnim); this._viewAnim = null; }
    this._coasting = false;
    this._setViewMoving(false);
  }

  _startMomentum(vx, vy) {
    if (Math.hypot(vx, vy) < 0.25 || motionReduced()) { this._setViewMoving(false); return; }
    let last = performance.now();
    this._coasting = true;
    const step = (now) => {
      // A frame's timestamp can precede the touchend's performance.now(): skip such frames instead
      // of reading "no movement" as having hit an edge (which used to kill the glide at random).
      const dt = Math.min(40, now - last);
      if (dt <= 0) { this._viewAnim = requestAnimationFrame(step); return; }
      last = now;
      const bx = this.view.offsetX, by = this.view.offsetY;
      this.view.offsetX += vx * dt;
      this.view.offsetY += vy * dt;
      this._clampView();
      if (Math.abs(this.view.offsetX - bx) < 0.01) vx = 0; // reached an edge on this axis
      if (Math.abs(this.view.offsetY - by) < 0.01) vy = 0;
      const decay = Math.exp(-dt / 325);
      vx *= decay;
      vy *= decay;
      this._viewChanged();
      if (Math.hypot(vx, vy) < 0.02) { this._viewAnim = null; this._coasting = false; this._setViewMoving(false); return; }
      this._viewAnim = requestAnimationFrame(step);
    };
    this._setViewMoving(true);
    this._viewAnim = requestAnimationFrame(step);
  }

  /** Animate the view to a target (ease-out, anchored at the zoom's fixed point; instant with reduced motion). */
  _animateView(target, dur = 280) {
    this._stopViewMotion();
    const from = { ...this.view };
    const to = this._clampView({ ...target });
    if (motionReduced() || dur <= 0) {
      Object.assign(this.view, to);
      this._viewChanged();
      return;
    }
    // Fixed point F of the transform from→to: F = off + w*scale for the same world point w in both views.
    const ds = to.scale - from.scale;
    let fixed = null;
    if (Math.abs(ds) > 1e-6) {
      const wx = (from.offsetX - to.offsetX) / ds, wy = (from.offsetY - to.offsetY) / ds;
      fixed = { wx, wy, sx: from.offsetX + wx * from.scale, sy: from.offsetY + wy * from.scale };
    }
    const t0 = performance.now();
    this._setViewMoving(true);
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      if (fixed) {
        const sc = from.scale * Math.pow(to.scale / from.scale, e);
        this.view.scale = sc;
        this.view.offsetX = fixed.sx - fixed.wx * sc;
        this.view.offsetY = fixed.sy - fixed.wy * sc;
      } else {
        this.view.offsetX = from.offsetX + (to.offsetX - from.offsetX) * e;
        this.view.offsetY = from.offsetY + (to.offsetY - from.offsetY) * e;
      }
      if (t >= 1) Object.assign(this.view, to);
      this._viewChanged();
      if (t < 1) this._viewAnim = requestAnimationFrame(step);
      else { this._viewAnim = null; this._setViewMoving(false); }
    };
    this._viewAnim = requestAnimationFrame(step);
  }

  /** Zoom by factor f keeping the board point under (sx, sy) fixed. */
  zoomAt(sx, sy, f) {
    const before = this.screenToWorld(sx, sy);
    this.view.scale = clamp(this.view.scale * f, this._minScale(), this._maxScale());
    this._userZoomed = true;
    this.view.offsetX = sx - before.x * this.view.scale;
    this.view.offsetY = sy - before.y * this.view.scale;
    this._clampView();
    this._viewChanged();
  }

  handleDoubleTapZoom(clientX, clientY) {
    const pt = this.getCanvasPoint({ clientX, clientY });
    // Toggle between the fitted board and 2x at the tapped point
    if (this.view.scale < this._fitScale * 1.5) {
      const w = this.screenToWorld(pt.x, pt.y);
      const scale = this._fitScale * 2;
      this._userZoomed = true;
      this._animateView({ scale, offsetX: pt.x - w.x * scale, offsetY: pt.y - w.y * scale });
    } else {
      this._userZoomed = false;
      this._animateView(this._fitTarget());
    }
  }

  handleKeyboardShortcut(event) {
    if (document.querySelector(".newgame-modal")) return; // setup screen owns the keyboard
    if (this.home?.open || this.menu?.open) return; // home screen / menu: no game shortcuts
    const target = event.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "SELECT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && this.undoState) {
      this.undoLast();
      event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "enter" && this.confirmBuild && this.currentPlayer?.isHuman) {
      // Enter confirms the selected spot / robber tile (Confirm placements on)
      this._confirmViaIcon();
      event.preventDefault();
      return;
    }
    if (key === "u" && this.undoState) {
      this.undoLast();
      event.preventDefault();
      return;
    }

    if (key === "escape") {
      if (this.devSel || this._handInfoOpen) { this.devSel = null; this._closeHandInfo(); this.renderResourceCards(); return; }
      if (this.devPlayed && this._cancelDevPlay()) return;
      if (this.trayMode) this.closeTray();
      if (this.confirmBuild?.type === "robber") {
        this._cancelRobberTimer();
        this.confirmBuild = null;
        this.render();
      } else if (this.confirmBuild) {
        this.confirmBuild = null;
        this.drawCanvasScene();
      } else if (this.pendingAction && this.pendingAction !== "robber") {
        this.pendingAction = null;
        this.confirmBuild = null;
        this.canvas.style.cursor = "grab";
        this.render();
      }
      // Close trade panel and sheets on Escape
      this.hideTradePanel();
      this.hideDevCardPicker();
      this.toggleBuildSheet?.(false);
      if (this.railLog?.classList.contains("open") && this.isMobileLayout) this.toggleLog(false);
      return;
    }

    if (this.winner) return;

    if (key === "r") {
      this.handleHumanRoll();
      event.preventDefault();
      return;
    }
    if (key === "e" || (key === "s" && this.sbp?.human)) {
      // E / S: End turn, or Skip / Done your build window (5–6 players)
      if (this.sbp?.human) this.sbpSkip(); else this.handleHumanEndTurn();
      event.preventDefault();
      return;
    }
    if (key === "1") {
      this.setPendingAction("road");
      event.preventDefault();
      return;
    }
    if (key === "2") {
      this.setPendingAction("settlement");
      event.preventDefault();
      return;
    }
    if (key === "3") {
      this.setPendingAction("city");
      event.preventDefault();
      return;
    }
    if (key === "4" && this.sea) { // ⚓
      this.setPendingAction("ship");
      event.preventDefault();
      return;
    }
    if (key === "b") {
      this.handleHumanBuyDevCard();
      event.preventDefault();
      return;
    }
    if (key === "p") {
      this.toggleDevCardPicker();
      event.preventDefault();
      return;
    }
    if (key === "t") {
      this.openTradeModal();
      event.preventDefault();
      return;
    }
    if (key === "a") {
      if (this.autoplayInterval) this.stopAutoplay();
      else this.startAutoplay();
      this.render();
      event.preventDefault();
      return;
    }
    if (key === "v") {
      this.resetViewTransform();
      event.preventDefault();
    }
    if (key === "n" && this.winner) {
      this.stopAutoplay();
      this.resetGame();
      event.preventDefault();
    }
  }

  updateHoverTargets(worldX, worldY) {
    this.hoverHexId = null;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.hoverTooltip = "";

    // Confirm icon hover detection
    if (this.confirmBuild && this.hitTestConfirmIcon(worldX, worldY)) {
      this.hoverTooltip = "Confirm";
      this.canvas.style.cursor = "pointer";
      return;
    }

    const player = this.currentPlayer;
    const humanMain = player?.isHuman && this._buildPhase();

    if (this.setupPhase && player?.isHuman) {
      if (this.setupAction === "settlement") {
        const spots = this.api.spots(player.id);
        const nodeId = this.findNodeAt(worldX, worldY, (id) => spots.settlement.has(id));
        if (nodeId != null) {
          this.hoverNodeId = nodeId;
          this.hoverTooltip = "Place settlement";
          this.canvas.style.cursor = "pointer";
          return;
        }
      } else if (this.setupAction === "road") {
        const edgeId = this.sea ? this._seaSetupEdgeAt(player, worldX, worldY)?.id ?? null // ⚓
          : this.findEdgeAt(worldX, worldY, (id) => this.api.spots(player.id).road.has(id));
        if (edgeId != null) {
          this.hoverEdgeId = edgeId;
          this.hoverTooltip = "Place road";
          this.canvas.style.cursor = "pointer";
          return;
        }
      }
      this.canvas.style.cursor = "crosshair";
      return;
    }

    // Robber placement: highlight hovered hex
    if (player?.isHuman && this.pendingAction === "robber") { // also before rolling (Knight)
      const hexId = this.findHexAt(worldX, worldY);
      if (hexId != null && this.api.robberHexes(player.id).has(hexId)) {
        this.hoverHexId = hexId;
        const hex = this.geometry.hexes[hexId];
        const label = hex.lake ? "Lake" : hex.resource === "desert" ? "Desert" : RESOURCE_LABEL[hex.resource] || TERRAIN_NAME[hex.resource]; // ⚓ "Gold field"
        // No tooltip — hex highlight is enough
        this.canvas.style.cursor = "pointer";
      } else {
        this.canvas.style.cursor = "crosshair";
      }
      return;
    }

    if (humanMain && this.pendingAction === "build") {
      const t = this._buildTargetAt(player, worldX, worldY);
      if (t?.type === "road" || t?.type === "ship") this.hoverEdgeId = t.id; // ⚓ ship
      else if (t) this.hoverNodeId = t.id;
      this.canvas.style.cursor = t ? "pointer" : "crosshair";
      return;
    }
    if (humanMain && ["road", "ship", "moveShip"].includes(this.pendingAction)) { // ⚓ ship / move ship
      const spots = this._legalPlacementSpots() || { edges: [], ships: [] };
      const edgeId = this.findEdgeAt(worldX, worldY, (id) => spots.edges.includes(id) || (spots.ships || []).includes(id));
      if (edgeId != null) {
        this.hoverEdgeId = edgeId;
        this.canvas.style.cursor = "pointer";
      } else {
        this.canvas.style.cursor = "crosshair";
      }
      return;
    }
    if (humanMain && (this.pendingAction === "settlement" || this.pendingAction === "city")) {
      const spots = this.api.spots(player.id);
      const nodeId = this.findNodeAt(worldX, worldY, (id) => (this.pendingAction === "settlement" ? spots.settlement : spots.city).has(id));
      const buildable = nodeId != null;
      if (buildable) {
        this.hoverNodeId = nodeId;
        this.canvas.style.cursor = "pointer";
      } else {
        this.canvas.style.cursor = "crosshair";
      }
      return;
    }

    this.canvas.style.cursor = "grab";
  }

  findHexAt(x, y) {
    for (const hex of this.geometry.hexes) {
      if (pointInPolygon(x, y, hex.corners)) return hex.id;
    }
    return null;
  }

  /** Nearest node within a finger-sized radius (≥ 22 CSS px, ≥ 38% of an edge — v0.73: was 28%, smaller
   *  than the corner zone of _buildTargetAt when zoomed in); `accept` limits it to legal spots. */
  findNodeAt(x, y, accept = null) {
    let bestId = null;
    const hitRadius = Math.max(TAP_REACH_PX / (this.view.scale || 1), this.geometry.hexSize * 0.38);
    let bestDist = hitRadius;
    this.geometry.nodes.forEach((node) => {
      if (accept && !accept(node.id)) return;
      const dist = Math.hypot(x - node.x, y - node.y);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = node.id;
      }
    });
    return bestId;
  }

  /** Nearest edge within a finger-sized radius (v2.0.1: ≥ 22 CSS px like corners, was 16: a 44 px target); `accept` limits it to legal spots. */
  findEdgeAt(x, y, accept = null) {
    let bestId = null;
    const hitRadius = Math.max(TAP_REACH_PX / (this.view.scale || 1), this.geometry.hexSize * 0.18);
    let bestDist = hitRadius;
    this.geometry.edges.forEach((edge) => {
      if (accept && !accept(edge.id)) return;
      const [a, b] = edge.nodes;
      const p1 = this.geometry.nodes[a];
      const p2 = this.geometry.nodes[b];
      const dist = distancePointToSegment(x, y, p1.x, p1.y, p2.x, p2.y);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = edge.id;
      }
    });
    return bestId;
  }

  executeRollPhase(player) {
    if (this.phase !== "pre_roll" || this.setupPhase) return Promise.resolve();
    if (this.diceResult) {
      this.lastRoll = this.diceResult.total;
      this.lastDice = { d1: this.diceResult.d1, d2: this.diceResult.d2 };
      this.lastRollPlayer = player;
      this.diceResult = null;
    } else {
      const r = this.rollDice();
      this.lastRoll = r.total;
      this.lastDice = { d1: r.d1, d2: r.d2 };
      this.lastRollPlayer = player;
    }
    this.phase = "main";
    if (this.rollHistory[this.lastRoll] != null) this.rollHistory[this.lastRoll]++;
    this._stRoll(player, this.lastDice.d1, this.lastDice.d2);
    this.emit({ type: "rolled", seat: player.id, turn: this.turn, total: this.lastRoll, d1: this.lastDice.d1, d2: this.lastDice.d2 });
    // Highlight matching hex tokens
    if (this.lastRoll !== 7) {
      this.highlightRoll = { number: this.lastRoll, startTime: Date.now() };
    }
    this.checkForWinner(player);
    // Returns a promise that settles once any robber flow (discards, robber move, steal) is done
    if (this.lastRoll === 7) return this.resolveRobber(player, "rolled a 7");
    this.distributeResources(this.lastRoll); // (the payout event makes the cards fly and the toasts: a subscriber)
    return Promise.resolve();
  }

  distributeResources(roll) {
    const owed = this.players.map(() => makeEmptyResources());
    const goldOwed = this.players.map(() => 0); // ⚓ Seafarers gold fields: cards of free choice
    this.geometry.hexes.forEach((hex) => {
      if (hex.id === this.robberHexId || hex.number !== roll) return;
      hex.nodes.forEach((nodeId) => {
        const node = this.geometry.nodes[nodeId];
        if (node.owner == null || node.structure == null) return;
        if (hex.resource === "gold") { goldOwed[node.owner] += node.structure === "city" ? 2 : 1; return; }
        owed[node.owner][hex.resource] += node.structure === "city" ? 2 : 1;
      });
    });
    // Bank shortage rule: if the bank can't pay everyone owed a resource, nobody gets it —
    // unless only one player is owed it, in which case they get whatever is left.
    const gainByPlayer = this.players.map(() => makeEmptyResources());
    RESOURCES.forEach((resource) => {
      const claimants = owed.flatMap((o, id) => (o[resource] > 0 ? [id] : []));
      const totalOwed = claimants.reduce((sum, id) => sum + owed[id][resource], 0);
      if (!totalOwed) return;
      if (totalOwed > this.bank[resource] && claimants.length > 1) {
        this.emit({ type: "bankShort", res: resource });
        return;
      }
      claimants.forEach((id) => {
        gainByPlayer[id][resource] = this.takeFromBank(this.players[id], resource, owed[id][resource]);
      });
    });
    gainByPlayer.forEach((gain, playerId) => {
      if (sumResources(gain) > 0) {
        this.emit({ type: "produced", seat: playerId, gain });
      }
    });
    if (this.sea && goldOwed.some((n) => n > 0)) this.sea.payGold(goldOwed, gainByPlayer, this.isRush() ? null : this.currentPlayer); // ⚓ after the normal cards
    this.emit({ type: "payout", roll, gains: gainByPlayer });
    return gainByPlayer;
  }

  // A human seat is driven interactively unless autoplay is running all seats.
  _isInteractive(player) {
    return player.isHuman && !this.autoplayInterval;
  }

  // Rolled 7: everyone with more than the discard limit (7; Rush 9) discards half, then the robber moves.
  // Returns a promise that resolves once discards are done and the robber has been handled
  // (for an interactive human roller: once robber placement mode has been entered).
  resolveRobber(currentPlayer, reason) {
    // Collect players that need to discard
    const discardQueue = [];
    this.players.forEach((player) => {
      const total = sumResources(player.resources);
      if (total <= this._discardLimit()) return;
      const discardCount = Math.floor(total / 2);
      if (this._isInteractive(player)) {
        discardQueue.push({ player, count: discardCount });
      } else {
        this._autoDiscard(player, discardCount);
        this.emit({ type: "discarded", seat: player.id, n: discardCount, reason });
      }
    });

    if (!discardQueue.length) {
      if (this._masterLive(currentPlayer)) return this._masterRobber(currentPlayer); // v0.90: searched tile
      this.moveRobber(currentPlayer);
      return Promise.resolve();
    }
    // Human discards first; the rest of the turn waits on this promise.
    // The flow is kept in serializable form so a reload can resume it.
    this.pendingRobberFlow = {
      rollerId: currentPlayer.id,
      discards: discardQueue.map(({ player, count }) => ({ playerId: player.id, count })),
    };
    this.saveToStorage();
    return this._runPendingRobberFlow();
  }

  // Bot discard: drop the cards that hurt its build plan least (keeps the cards for the build
  // closest to completion / its current goal; surplus it could trade away goes first).
  _autoDiscard(player, count) {
    if (isRulesBot(player)) return this._rulesDiscard(player, count); // v0.87 Simple: what it has most of
    const selected = makeEmptyResources();
    const hand = copyResources(player.resources);
    let plan = null;
    try { plan = this._aiPlan(player); } catch (_) { plan = null; }
    for (let i = 0; i < count; i += 1) {
      let best = null;
      let bestVal = Number.NEGATIVE_INFINITY;
      RESOURCES.forEach((r) => {
        if (hand[r] <= 0) return;
        hand[r] -= 1;
        // tie-break: drop from the biggest pile (most replaceable)
        const v = (plan ? this._aiKeepValue(plan, hand) : 0) + hand[r] * 1e-4;
        hand[r] += 1;
        if (v > bestVal) { bestVal = v; best = r; }
      });
      if (!best) break;
      hand[best] -= 1;
      selected[best] += 1;
    }
    this.payToBank(player, selected);
    return selected;
  }

  // ── Friendly robber ──
  // Players (other than the mover) with <= 2 public VP are protected when the rule is on.
  _isRobberProtected(playerId, mover) {
    if (!this.settings.friendlyRobber || playerId === mover?.id) return false;
    return (this.players[playerId]?.publicVictoryPoints ?? 0) <= FRIENDLY_ROBBER_VP;
  }

  _hexTouchesProtected(hex, mover) {
    return hex.nodes.some((nodeId) => {
      const owner = this.geometry.nodes[nodeId].owner;
      return owner != null && this._isRobberProtected(owner, mover);
    });
  }

  // Hexes the robber may move to (falls back to any other hex if the rule blocks them all)
  _legalRobberHexes(mover) {
    // ⚓ Seafarers: the robber stays on land, the pirate at sea (sea.thief picks one, null = either)
    if (this.sea) return this.sea.legalThiefHexes(mover, this.sea.thief, this.settings.friendlyRobber
      ? (h) => (h.resource === "sea" ? this.sea.hexTouchesShipOf(h, (o) => this._isRobberProtected(o, mover)) : this._hexTouchesProtected(h, mover)) : null);
    const others = this.geometry.hexes.filter((h) => h.id !== this.robberHexId);
    if (!this.settings.friendlyRobber) return others;
    const strict = others.filter((h) => !this._hexTouchesProtected(h, mover));
    return strict.length ? strict : others;
  }

  _robberHexAllowed(hexId, mover) {
    if (this.sea) { // ⚓ judged for the piece that goes there (land: robber, sea: pirate)
      const prev = this.sea.thief;
      this.sea.thief = this._seaHexKind(hexId);
      try { return this._legalRobberHexes(mover).some((h) => h.id === hexId); } finally { this.sea.thief = prev; }
    }
    return this._legalRobberHexes(mover).some((h) => h.id === hexId);
  }

  // Players the mover may steal from on a hex
  _stealVictims(hexId, mover) {
    if (this.sea && this.geometry.hexes[hexId].resource === "sea") return this.sea.shipVictims(hexId, mover, (o) => this._isRobberProtected(o, mover)); // ⚓ pirate: ship owners
    const victims = new Set();
    this.geometry.hexes[hexId].nodes.forEach((nodeId) => {
      const owner = this.geometry.nodes[nodeId].owner;
      if (owner == null || owner === mover.id || this._isRobberProtected(owner, mover)) return;
      if (sumResources(this.players[owner].resources) > 0) victims.add(owner);
    });
    return [...victims];
  }

  // Run (or resume after reload) the pending discards, then move the robber.
  _runPendingRobberFlow() {
    const flow = this.pendingRobberFlow;
    this.robberBusy = true;
    const next = () => {
      const item = flow.discards[0];
      if (!item) return Promise.resolve();
      return this._showDiscardUI(this.players[item.playerId], item.count).then(this._guard(() => {
        flow.discards.shift();
        return next();
      }));
    };
    return next().then(this._guard(() => {
      this.robberBusy = false;
      this.pendingRobberFlow = null;
      const roller = this.players[flow.rollerId];
      if (this._masterLive(roller)) return this._masterRobber(roller).then(this._guard(() => { this.saveToStorage(); this.render(); })); // v0.90
      this.moveRobber(roller);
      this.saveToStorage();
      this.render();
    }));
  }

  // Robber move + steal only (no discards) — used directly by the Knight card.
  moveRobber(currentPlayer) {
    if (this._isInteractive(currentPlayer)) {
      this.robberContext = { playerId: currentPlayer.id };
      this.pendingAction = "robber";
      if (this.sea) { this.sea.thief = null; this.sea.moveSel = null; } // ⚓ robber or pirate: chosen in the dock or by the tapped hex
      this.emit({ type: "note", key: this.sea ? "moveRobberSea" : "moveRobber" });
      this.render();
      return;
    }
    const targetHexId = this._masterRobberPick ?? this.chooseRobberHex(currentPlayer); // v0.90: a Master's searched tile (Knight)
    this._masterRobberPick = null;
    if (this._aiRec()) this._aiNoteRobber(currentPlayer, targetHexId);
    this.moveRobberAndSteal(currentPlayer, targetHexId);
  }

  // Robber placement by awareness level. Scores are in "cards": production blocked over the
  // ~10 rolls the robber usually stays, plus the card stolen.
  //   none:     blocks the busiest opponent tile, ignoring who is winning
  //   basic:    also counts the steal, leans on players with more public VP
  //   advanced: hunts the public VP leader (hard when near the win)
  chooseRobberHex(currentPlayer) {
    if (this.sea && !this.sea._evalRobber) return this.sea.chooseThiefHex(currentPlayer); // ⚓ robber or pirate
    if (isRulesBot(currentPlayer)) return this._rulesRobber(currentPlayer).pick?.id ?? this.robberHexId; // v0.87 Simple: the leader's best tile
    const legal = this._legalRobberHexes(currentPlayer);
    let bestHex = legal[0]?.id ?? this.robberHexId;
    let bestScore = Number.NEGATIVE_INFINITY;
    this._aiRobberCandidates(currentPlayer, legal).forEach(({ id, score }) => {
      if (score > bestScore) {
        bestScore = score;
        bestHex = id;
      }
    });
    return bestHex;
  }

  // Every legal robber tile with the bot's score; `parts` splits it (blocked cards, leader weighting,
  // own tiles, the steal) and `dmg` is the opponents' expected loss in cards (analysis only).
  _aiRobberCandidates(currentPlayer, legal = this._legalRobberHexes(currentPlayer)) {
    const awareness = this._aiStrat(currentPlayer).awareness;
    const others = this.players.filter((p) => p.id !== currentPlayer.id);
    const avgVP = others.reduce((a, p) => a + p.publicVictoryPoints, 0) / Math.max(1, others.length);
    const topVP = Math.max(...others.map((p) => p.publicVictoryPoints));
    const kLead = this._aiStrat(currentPlayer).w?.leader ?? 1;
    const weight = (owner) => { const v = weight0(owner); return kLead === 1 ? v : 1 + (v - 1) * kLead; };
    const weight0 = (owner) => {
      if (awareness === "none") return 1;
      const p = this.players[owner];
      if (awareness === "basic") return Math.max(0.5, 1 + 0.15 * (p.publicVictoryPoints - avgVP));
      if (p.publicVictoryPoints < topVP) return 0.8;
      return p.publicVictoryPoints >= this.winPoints - 3 ? 3 : 1.8;
    };
    return legal.map((hex) => {
      const pips = hex.number && hex.resource !== "desert" ? DICE_WEIGHT[hex.number] : 0;
      let score = 0;
      const parts = { block: 0, leader: 0, own: 0, steal: 0 };
      const victims = new Set();
      hex.nodes.forEach((nodeId) => {
        const node = this.geometry.nodes[nodeId];
        if (node.owner == null || node.structure == null) return;
        const cards = (pips / 36) * (node.structure === "city" ? 2 : 1) * 10;
        if (node.owner === currentPlayer.id) { score -= cards * (awareness === "none" ? 1 : 1.5); parts.own -= cards * (awareness === "none" ? 1 : 1.5); }
        else {
          score += cards * weight(node.owner);
          parts.block += cards;
          parts.leader += cards * (weight(node.owner) - 1);
          if (!this._isRobberProtected(node.owner, currentPlayer) && sumResources(this.players[node.owner].resources) > 0) victims.add(node.owner);
        }
      });
      if (awareness !== "none" && victims.size) {
        // a steal is worth about a card; more from a big (public) hand that may hold what we need
        const steal = Math.max(...[...victims].map((v) => Math.min(1.5, 0.6 + sumResources(this.players[v].resources) * 0.08) * weight(v)));
        score += steal;
        parts.steal = steal;
      }
      return { id: hex.id, score, parts, dmg: parts.block + (victims.size ? 1 : 0) };
    });
  }

  // Who to steal from: none = random; basic = biggest hand; advanced = leader / likeliest useful card
  // (public card-count estimates only — never the hidden hands).
  _aiChooseVictim(currentPlayer, victims) {
    if (isRulesBot(currentPlayer) && victims.length) return this._rulesLeader(currentPlayer, victims).id; // v0.87 Simple: the leader
    const awareness = this._aiStrat(currentPlayer).awareness;
    if (victims.length <= 1 || awareness === "none") return victims[Math.floor(Math.random() * victims.length)];
    const handSize = (id) => sumResources(this.players[id].resources);
    if (awareness === "basic") return victims.slice().sort((a, b) => handSize(b) - handSize(a))[0];
    let need = null;
    try { need = this._aiPlan(currentPlayer).goals[0]?.cost || null; } catch (_) { need = null; }
    const topVP = Math.max(...this.players.filter((p) => p.id !== currentPlayer.id).map((p) => p.publicVictoryPoints));
    let best = victims[0];
    let bestScore = Number.NEGATIVE_INFINITY;
    victims.forEach((id) => {
      const p = this.players[id];
      const est = this._aiEstimate(p);
      const n = Math.max(1e-6, sumResources(est));
      const useful = need ? RESOURCES.reduce((a, r) => a + ((need[r] || 0) > currentPlayer.resources[r] ? est[r] / n : 0), 0) : 0;
      let score = useful * 2 + Math.min(8, handSize(id)) * 0.1;
      if (p.publicVictoryPoints === topVP) score += 0.6;
      if (p.publicVictoryPoints >= this.winPoints - 2) score += 2;
      if (score > bestScore) { bestScore = score; best = id; }
    });
    return best;
  }

  moveRobberAndSteal(currentPlayer, targetHexId) {
    const pirate = !!this.sea && this.geometry.hexes[targetHexId].resource === "sea"; // ⚓
    if (pirate) this.sea.pirateHexId = targetHexId; else this.robberHexId = targetHexId;
    this.emit({ type: "robberMoved", seat: currentPlayer.id, hex: targetHexId, pirate });
    const victims = this._stealVictims(targetHexId, currentPlayer);
    if (!victims.length) return;
    this._doSteal(currentPlayer, this._aiChooseVictim(currentPlayer, victims));
  }

  _doSteal(currentPlayer, victimId) {
    const victim = this.players[victimId];
    // Pick a random card from the victim's hand (weighted by count per resource)
    const available = RESOURCES.filter((r) => victim.resources[r] > 0).map((r) => ({
      resource: r,
      weight: victim.resources[r],
    }));
    if (!available.length) return;
    const stolen = chooseRandomWeighted(available).resource;
    // emitted as the card moves: the card tracker (the card itself stays hidden from the other players) reads the hands before it does; the log
    // (pass & play: "a card", thief and victim see which one privately), the sound and the animation follow
    this.emit({ type: "stole", seat: currentPlayer.id, victim: victimId, res: stolen });
    victim.resources[stolen] -= 1;
    currentPlayer.resources[stolen] += 1;
  }

  _animateStealCard(thief, victim, resource) {
    const boardPanel = document.querySelector(".board-panel");
    if (!boardPanel || !this.scoreboard) return;
    const boardRect = boardPanel.getBoundingClientRect();

    // Find victim avatar position (source)
    const victimEl = this.scoreboard.querySelector(`.player-card-mini:nth-child(${victim.id + 1}) .player-avatar`);
    const thiefEl = this.scoreboard.querySelector(`.player-card-mini:nth-child(${thief.id + 1}) .player-avatar`);
    let srcX, srcY, dstX, dstY;
    if (victimEl) {
      const r = victimEl.getBoundingClientRect();
      srcX = r.left + r.width / 2 - boardRect.left;
      srcY = r.top + r.height / 2 - boardRect.top;
    } else {
      srcX = boardRect.width - 30;
      srcY = 30 + victim.id * 40;
    }
    if (thiefEl) {
      const r = thiefEl.getBoundingClientRect();
      dstX = r.left + r.width / 2 - boardRect.left;
      dstY = r.top + r.height / 2 - boardRect.top;
    } else {
      dstX = boardRect.width - 30;
      dstY = 30 + thief.id * 40;
    }

    const card = document.createElement("div");
    card.className = `flying-card ${resource}`;
    card.innerHTML = `<img src="${RESOURCE_ICON_PATH[resource]}" alt="${resource}" />`;
    card.style.left = `${srcX}px`;
    card.style.top = `${srcY}px`;
    card.style.setProperty("--fly-x", `${dstX - srcX}px`);
    card.style.setProperty("--fly-y", `${dstY - srcY}px`);
    card.style.borderColor = "rgba(200, 50, 50, 0.5)";
    boardPanel.appendChild(card);
    setTimeout(() => card.remove(), 600);
  }

  /**
   * Trade result: the cards you receive fly from `src` (the result line, the offer card) into your
   * hand, or into the sheet's hand row while the trade sheet is open, ending in a "+n"; the slots you
   * paid from dip briefly. Without a source (or with reduced motion) only the "+n" pops.
   */
  _animateTradeCards(give, get, src = null) {
    window.setTimeout(() => {
      const sheetOpen = this.tradeModal && this.tradeModal.style.display !== "none";
      const target = (r) => (sheetOpen ? document.querySelector(`#tradeOfferGrid [data-hand="${r}"]`) : null)
        || document.querySelector(`#resourceCardStrip .card[data-card="${r}"]`);
      const sr = src?.getBoundingClientRect?.();
      const canFly = !!(this.fx && sr && sr.width && !motionReduced());
      let k = 0;
      RESOURCES.forEach((r) => {
        const t = target(r);
        if (!t) return;
        if (give[r]) this._pulseClass(t, "tr-down", 700);
        if (!get[r]) return;
        if (!canFly) { this.fx?.plus(t, get[r]); this._pulseClass(t, "tr-up", 700); return; }
        for (let i = 0; i < get[r]; i += 1) {
          const last = i === get[r] - 1;
          window.setTimeout(() => this._flyTradeCard(r, sr, t, last ? get[r] : 0), (k += 1) * 140);
        }
      });
    }, 60);
  }

  _pulseClass(el, cls, ms) {
    // the forced reflow only restarts an animation that is already on (v2.0.28: a class that is off starts its keyframes when added; the reflow
    // was a full layout of the page in the middle of a bot's move)
    if (el.classList.contains(cls)) { el.classList.remove(cls); void el.offsetWidth; }
    el.classList.add(cls);
    window.setTimeout(() => el.classList.remove(cls), ms);
  }

  _flyTradeCard(res, sr, target, plusN) {
    const fx = this.fx;
    const tr = target.getBoundingClientRect();
    if (!fx || !tr.width) return;
    const cw = 34;
    const sx = sr.left + sr.width / 2, sy = sr.top + sr.height / 2;
    const dx = tr.left + tr.width / 2 - sx, dy = tr.top + tr.height / 2 - sy;
    const el = fx.actor(cardSvg(res), sx - cw / 2, sy - cw * 0.7, cw, "fx-card");
    fx.A(el, [
      { transform: "translate(0,0) scale(.6)", opacity: 0 },
      { transform: `translate(${dx * 0.35}px,${dy * 0.35 - 28}px) scale(1)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${dx}px,${dy}px) scale(.75)`, opacity: 1, offset: 0.9 },
      { transform: `translate(${dx}px,${dy}px) scale(.75)`, opacity: 0 },
    ], { duration: 640, easing: "ease-in-out" });
    fx.later([el], 700);
    window.setTimeout(() => {
      if (plusN) fx.plus(target, plusN);
      this._pulseClass(target, "tr-up", 700);
    }, 620 * (fx.M?.k || 1));
  }

  _showStealAnimation(thief, victim, resource) {
    const youInvolved = this.hotseat ? this._seesPrivate(thief) || this._seesPrivate(victim) : thief.isHuman || victim.isHuman;
    this.fx?.steal(thief.id, victim.id, resource, youInvolved);
  }

  stealFromVictim(currentPlayer, victimId) {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    this._doSteal(currentPlayer, victimId);
  }

  showVictimPanel(currentPlayer, victimIds) {
    // The choice is made in the dock tray (portraits); robberVictimOptions drives it
    this.render();
  }

  _legacyVictimPanel(currentPlayer, victimIds) {
    if (!this.victimPanel || !this.victimOptionsEl) return;
    this.victimOptionsEl.innerHTML = "";
    victimIds.forEach((vid) => {
      const v = this.players[vid];
      const totalCards = sumResources(v.resources);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "victim-btn";
      btn.innerHTML = `${this._av(v)}<span class="who pc-${v.id}">${v.name}</span><span class="vc">${icon("cards")}${totalCards} card${totalCards === 1 ? "" : "s"}</span>`;
      btn.addEventListener("click", this._guard(() => {
        if (!this.robberVictimOptions?.includes(vid)) return;
        this._applySteal(currentPlayer, vid);
      }));
      this.victimOptionsEl.appendChild(btn);
    });
    this.victimPanel.style.display = "";
  }

  // ── Trade sheet ──────────────────────────────────────────────────────

  /**
   * v0.76: one trade panel, no Bank | Players tabs. You pick what you give and what you get once;
   * the footer then offers both routes side by side: the bank (your best rate — 4:1, 3:1 or a 2:1
   * harbour — applied by itself) and "Offer" to the players, whose answers appear on their avatars
   * (✓ tap to trade · ✗ · ⇄ counter-offer).
   * The markup is built here, not taken from index.html: a phone that still has an older cached
   * index.html (with the new game.js) then shows the same sheet as everyone else.
   */
  _buildTradeSheet() {
    const el = document.querySelector("#tradeModal");
    if (!el) return;
    el.className = "sheet trade-sheet";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-labelledby", "tradeTitle");
    el.innerHTML = `<div class="grab"></div>
      <div class="sheet-head"><h3 id="tradeTitle">${icon("trade")}Trade</h3>
        <button type="button" id="tradeModalClose" class="btn ghost icon-only" aria-label="Close">${icon("close")}</button></div>
      <div class="trade-body" id="tradeBody">
        <div class="tlbl give"><span>You give</span><small class="tlbl-na">tap a card to give it</small></div>
        <div id="tradeOfferGrid" class="tgrid give" role="group" aria-label="You give"></div>
        <div class="tlbl"><span>You get</span><small class="tlbl-na">from the bank or a player</small></div>
        <div id="tradeRequestGrid" class="tgrid get" role="group" aria-label="You get"></div>
        <div class="tplayers" id="tradePlayers">
          <div class="tp-head"><span>Players</span><small id="tradePlayersNote"></small></div>
          <div class="tp-row" id="tradePlayerRow"></div>
          <div id="tradeProposalResult" class="trade-result" aria-live="polite"></div>
        </div>
      </div>
      <div class="trade-foot">
        <p class="trade-hint" id="tradeHint" aria-live="polite"></p>
        <div class="btnrow two">
          <button type="button" id="tradeExecuteBtn" class="btn route bank"></button>
          <button type="button" id="tradeProposalBtn" class="btn route offer primary"></button>
        </div>
      </div>
      <select id="giveResourceSelect" hidden></select>
      <select id="getResourceSelect" hidden></select>`;
    el.style.display = "none";
  }

  /** Why the human can't trade right now (null = trading is open). Classic: your main phase; Rush: any time. */
  _tradeBlockedReason() {
    const human = this._me();
    if (!human || this.winner) return "The game is over.";
    if (this.setupPhase) return "Trading opens after setup.";
    if (this.pendingDiscard) return "Hand back your cards first.";
    if (this._robberInProgress()) return "Move the robber first.";
    if (this._seaHumanBlocked()) return "Pick your gold first."; // ⚓
    if (this.isRush()) return this.rush && !this.rush.paused && this.phase === "main" ? null : "Trading resumes after the robber.";
    if (this.currentPlayer !== human) return "Trading opens on your turn.";
    if (this.phase === "pre_roll") return "Roll the dice first, then you can trade.";
    if (this.phase === "sbp") return "No trading in the build window · build or buy with your own cards";
    return this.phase === "main" ? null : "Trading opens on your turn.";
  }

  openTradeModal() {
    if (this.hotseat && (this.hsCoverOn != null || this._hsAway())) return; // pass & play: not this holder's move
    if (!this.tradeModal) return;
    // Toggle: if already open, close it
    if (this.tradeModal.style.display !== "none") {
      this.closeTradeModal();
      return;
    }
    const why = this._tradeBlockedReason();
    if (why) {
      this.pushToast(why, "important");
      return;
    }
    if (this.trayMode) this.closeTray(); // the Build card makes room for the Trade sheet
    this.tradeModal.style.display = "";
    this.tradeOffer = makeEmptyResources();
    this.tradeRequest = makeEmptyResources();
    this.tradeLocked = false;
    this._tradeAsked = null;
    this._tradeAnswers = null;
    if (this.tradeProposalResult) this.tradeProposalResult.innerHTML = "";
    this._refreshTradeGrids();
    this._syncScrim?.();
  }

  closeTradeModal() {
    if (!this.tradeModal) return;
    if (this.tradeModal.style.display !== "none" && this.tradeProposalResult) {
      this.tradeProposalResult.innerHTML = ""; // drop any pending counter-offer buttons
    }
    this.tradeLocked = false;
    this._tradeAsked = null;
    this._tradeAnswers = null;
    this._markStripAnswers();
    if (this.tradeModal.style.display !== "none") this._guardPrimaryTap(650, this.tradeModal);
    this.tradeModal.style.display = "none";
    this._syncScrim?.();
  }

  hideTradePanel() {
    this.closeTradeModal();
  }

  /**
   * A sheet / offer button just closed what covered the dock: hold off the primary button briefly.
   * v0.86: only where that sheet / offer card was (its rect, a few px of slack): a second tap of a double
   * tap lands there; a deliberate tap on Roll / End turn / Ready elsewhere goes through. No element (or
   * one not on screen): the whole screen is guarded, as before.
   */
  _guardPrimaryTap(ms = 650, el = null) {
    this._primaryGuardUntil = performance.now() + ms;
    const r = el?.getBoundingClientRect?.();
    const M = 8;
    this._primaryGuardRect = r && r.width > 0 && r.height > 0 ? { l: r.left - M, t: r.top - M, r: r.right + M, b: r.bottom + M } : null;
  }

  /** True (and the tap is swallowed) while a tap could still be meant for the sheet that just closed. */
  _primaryTapGuarded(e) {
    if (!(performance.now() < (this._primaryGuardUntil || 0))) return false;
    const g = this._primaryGuardRect;
    // a pointer tap outside the closed sheet / card is meant for the button (keyboard clicks have detail 0)
    if (g && e && e.detail > 0 && Number.isFinite(e.clientX) && !(e.clientX >= g.l && e.clientX <= g.r && e.clientY >= g.t && e.clientY <= g.b)) return false;
    e?.preventDefault?.();
    e?.stopPropagation?.();
    return true;
  }

  /** The players' answers belong to the offer they were given: any change to the picks clears them. */
  _clearTradeAnswers() {
    this._tradeAsked = null;
    this._tradeAnswers = null;
    if (this.tradeProposalResult) this.tradeProposalResult.innerHTML = "";
    this._markStripAnswers();
  }

  /** Add (+1) or take back (-1) one card on the give or get side. Never give and get the same kind. */
  _tradePick(side, r, d) {
    const player = this.currentPlayer;
    if (!player?.isHuman) return;
    const mine = side === "give" ? this.tradeOffer : this.tradeRequest;
    const other = side === "give" ? this.tradeRequest : this.tradeOffer;
    const max = side === "give" ? player.resources[r] : this.bankSize || BANK_SIZE;
    if (d > 0 && mine[r] >= max && mine[r] > 0 && this._tradeTapToggle) {
      // v0.81: a tap on a card that can take no more puts one back (the "−" on its chip does too)
      d = -1;
    } else if (d > 0 && mine[r] >= max) {
      this._tradeHint(side === "give" ? `You have ${player.resources[r]} ${RESOURCE_LABEL[r]}.` : "");
      this.sfx.error?.();
      return;
    }
    mine[r] = clamp(mine[r] + d, 0, max);
    if (d > 0) other[r] = 0;
    this._clearTradeAnswers();
    this.sfx.click();
    this._refreshTradeGrids();
  }

  buildTradeGrids() {
    const player = this.currentPlayer;
    if (!player) return;
    this._renderTradePicks(this.tradeOfferGrid, "give", player);
    this._renderTradePicks(this.tradeRequestGrid, "get", player);
    this._renderTradePlayers(player);
  }

  /**
   * One row of five resource tiles. Tap a tile: one more of that card; the "−" under a picked tile
   * takes one back. Give tiles show what you hold (and what is left after the trade).
   */
  _renderTradePicks(container, side, player) {
    if (!container) return;
    const picks = side === "give" ? this.tradeOffer : this.tradeRequest;
    // v0.96: every give card carries its bank rate (4:1 / 3:1 / 2:1); a harbour that beats your usual rate is accented
    const baseRate = Math.max(...RESOURCES.map((r) => this.getPlayerTradeRate(player, r)).filter((x) => x > 2), 3);
    // v0.81: mini versions of the hand's own cards (same art, same tone-on-tone numeral / stack edges):
    // give shows what you hold; get shows what the bank still has, small and grey (v0.96: no big number on the card, it
    // read as "you get 18"; an empty bank pile is struck through).
    container.innerHTML = RESOURCES.map((r) => {
      const n = picks[r] || 0;
      const have = player.resources[r];
      const name = RESOURCE_LABEL[r];
      const stock = this.bank[r];
      const usable = side === "give" ? have > 0 : true;
      const out = side === "get" && stock <= 0;
      const rate = this.getPlayerTradeRate(player, r);
      // v1.31 (ux-132): one meaning per number. The card's numeral is what you hold NOW; under every card (give and get)
      // "4 → 2": now → after this trade, so nobody has to count. The bank route's own result is on its button.
      const after = have - (this.tradeOffer[r] || 0) + (this.tradeRequest[r] || 0);
      const num = side === "give" ? have : stock;
      const arrow = `<span class="na">${have} → <b class="${after < have ? "dn" : "up"}">${after}</b></span>`;
      // v1.43: the get row is about what you can GET: the bank's stock is always on the card (tag); your own count only once
      // you ask for that card ("you 2 → 3"), so it no longer reads as what the other players hold
      const sub = side === "give" ? (n ? arrow : "") // v1.89: the card's numeral is the count; "have → after" appears only once a card is picked
        : out ? "bank empty" : n ? `<span class="na">you ${have} → <b class="up">${after}</b></span>` : `<span class="na tbk${this._bankLow(stock)}" title="The bank has ${stock} ${name}">${icon("bank")}${stock}</span>`;
      const low = side === "get" && stock > 0 && stock <= 3 ? `<span class="rate-tag low" title="The bank has ${stock} ${name} left">${stock} left</span>` : "";
      const label = side === "give" ? `Give one more ${name} (you have ${have}${n ? `, giving ${n}, ${after} after` : ""})` : `Get one more ${name} (you have ${have}${n ? `, asking ${n}, ${after} after` : ""}) · bank has ${stock}`;
      return `<div class="tcell ${r}${n ? " pick" : ""}${usable ? "" : " none"}${out ? " out" : ""}" data-hand="${side === "give" ? r : ""}" data-res="${r}">
        <button type="button" class="tpick" data-${side}="${r}" aria-label="${label}" ${usable ? "" : "aria-disabled=\"true\""}>${side === "give" ? `<span class="rate-tag${rate < baseRate ? " port" : ""}" title="${rate} ${name} for 1 card from the bank">${rate}:1</span>` : low}<span class="tcard card" data-card="${r}" data-n="${Math.max(1, Math.min(num, 4))}">${cardSvg(r)}${side === "give" ? `<span class="tnum">${num}</span>` : ""}</span><small${side === "get" ? ' class="stock"' : ""}>${sub}</small></button>
        ${n ? `<b class="tbadge">${n}</b>` : ""}<button type="button" class="tminus" data-${side}-minus="${r}" aria-label="${side === "give" ? "Give" : "Get"} one ${name} less" ${n ? "" : "tabindex=\"-1\" aria-hidden=\"true\""}>${icon("minus")}</button>
      </div>`;
    }).join("");
    container.querySelectorAll("button").forEach((b) => {
      const [k, r] = Object.entries(b.dataset)[0] || [];
      if (!k || !r) return;
      b.addEventListener("click", () => {
        if (k.endsWith("Minus")) { if (picks[r] > 0) this._tradePick(side, r, -1); return; }
        if (side === "give" && player.resources[r] < 1) { this._tradeHint(`You have no ${RESOURCE_LABEL[r]}.`); return; }
        this._tradeTapToggle = true;
        try { this._tradePick(side, r, 1); } finally { this._tradeTapToggle = false; }
      });
    });
  }

  /** The players you can offer to: avatar + name; after an offer each carries its answer (✓ ✗ ⇄). */
  _renderTradePlayers(player) {
    const row = document.querySelector("#tradePlayerRow");
    const note = document.querySelector("#tradePlayersNote");
    if (!row) return;
    const ans = this._tradeAnswers;
    const others = this.players.filter((p) => p.id !== player.id);
    const picked = sumResources(this.tradeOffer) > 0 && sumResources(this.tradeRequest) > 0;
    row.style.setProperty("--n", others.length);
    row.innerHTML = others.map((p) => {
      // pass & play: another person is asked directly (the phone goes to them)
      if (this.hotseat && p.isHuman) return `<button type="button" class="tp ask pc-${p.id}" data-ask="${p.id}" ${picked ? "" : "aria-disabled=\"true\""} aria-label="Ask ${p.name}">
        <span class="tp-av">${this._av(p)}</span><span class="who pc-${p.id}">${p.name}</span><span class="tp-n" title="${sumResources(p.resources)} cards in hand">${icon("cards")}${sumResources(p.resources)}</span><em class="tp-go">Ask</em></button>`;
      const v = this._tradeVerdict(p.id);
      const badge = v === "yes" ? icon("check") : v === "no" ? icon("close") : v === "counter" ? icon("trade") : "";
      const word = v === "yes" ? "accepts · tap to trade" : v === "no" ? "declines" : v === "counter" ? "counter-offer" : "";
      return `<button type="button" class="tp pc-${p.id}${v ? ` ${v}` : ""}" data-partner="${p.id}" ${v === "yes" ? "" : "aria-disabled=\"true\""} aria-label="${p.name}${word ? `: ${word}` : ""}">
        <span class="tp-av">${this._av(p)}${badge ? `<i class="tp-st ${v}">${badge}</i>` : ""}</span>
        <span class="who pc-${p.id}">${p.short || p.name}</span><span class="tp-n" title="${sumResources(p.resources)} cards in hand">${icon("cards")}${sumResources(p.resources)}</span>${v === "yes" ? '<em class="tp-go">Trade</em>' : ""}
      </button>`;
    }).join("");
    row.querySelectorAll("button.tp.ask").forEach((b) => b.addEventListener("click", () => {
      if (b.getAttribute("aria-disabled") === "true") { this._tradeHint(`Pick what you give and get, then ask ${this.players[Number(b.dataset.ask)].name}.`); return; }
      this._hsAsk(this.players[Number(b.dataset.ask)]);
    }));
    row.querySelectorAll("button.tp.yes").forEach((b) => b.addEventListener("click", () => {
      const partner = this.players[Number(b.dataset.partner)];
      this._executePlayerTrade(partner, ans.offer, ans.request);
    }));
    this._markStripAnswers();
    if (note) {
      const yes = ans ? ans.responses.filter((x) => x.accepts).length : 0;
      note.textContent = !ans ? (sumResources(this.tradeOffer) && sumResources(this.tradeRequest) ? (this.hotseat ? "Tap a person to ask, or ask the bots" : "tap Offer to ask them") : "")
        : yes ? "tap a ✓ to trade" : ans.counter ? "no takers · one counter-offer" : "no takers this time";
    }
  }

  /**
   * The bank route for the current picks (null fields + `why` when there is none). The rate is
   * applied by itself: picking 1 Lumber still trades your 4 (or 3, or 2 at a harbour) — the button
   * says so. With nothing picked to give, the best card you can spare at your rate is used.
   */
  _bankPlan(player) {
    const req = this.tradeRequest, off = this.tradeOffer;
    const k = sumResources(req);
    const getT = RESOURCES.filter((r) => req[r] > 0);
    if (!k) return { why: "pick what you get" };
    const out = getT.find((r) => this.bank[r] < req[r]);
    if (out) return { why: `bank is out of ${RESOURCE_LABEL[out]}` };
    const offT = RESOURCES.filter((r) => off[r] > 0);
    if (offT.length > 1) return { why: "one kind only" };
    if (offT.length === 1) {
      const give = offT[0], rate = this.getPlayerTradeRate(player, give), n = rate * k;
      if (player.resources[give] < n) return { why: `needs ${n} ${RESOURCE_LABEL[give]}`, give, rate, n };
      return { give, rate, n, k };
    }
    const cands = RESOURCES.filter((r) => !getT.includes(r))
      .map((r) => ({ r, rate: this.getPlayerTradeRate(player, r) }))
      .filter((c) => player.resources[c.r] >= c.rate * k)
      .sort((a, b) => a.rate - b.rate || (player.resources[b.r] - b.rate * k) - (player.resources[a.r] - a.rate * k));
    if (!cands.length) return { why: "not enough of one kind" };
    const { r, rate } = cands[0];
    return { give: r, rate, n: rate * k, k, auto: true };
  }

  /** v1.88: the route buttons' one-line reason (titles stay "Bank"/"Offer"; the hint line keeps the full text). */
  _shortWhy(why) {
    return String(why || "").replace(/^pick what you get$/, "pick to get").replace(/^bank is out of (.+)$/, "bank has no $1")
      .replace(/^not enough of one kind$/, "need 1 kind").replace(/^needs (\d+) (.+)$/, "needs $1 $2");
  }

  /** The footer line (always on screen): a short reason, or ("ok") what the last trade did. */
  _tradeHint(text, cls = "") {
    const hint = document.querySelector("#tradeHint");
    if (!hint) return;
    hint.textContent = text;
    hint.className = `trade-hint${cls ? ` ${cls}` : ""}`;
    // v0.93 Rush: "✓ Traded …" is a short confirmation (there is no turn end to clear it)
    if (cls === "ok" && this.rush) {
      window.clearTimeout(this._tradeHintTimer);
      this._tradeHintTimer = this._later(() => { if (hint.textContent === text) this._tradeHint("", ""); }, RUSH_TRADE_NOTICE_MS);
    }
  }

  _refreshTradeGrids() {
    this.buildTradeGrids();
    this.updateTradeButtons();
  }

  /** Your hand changed while the sheet is open (Rush rolls, a steal): redraw it, keep picks you can still pay. */
  _syncTradeSheet() {
    if (!this.tradeModal || this.tradeModal.style.display === "none") return;
    const player = this.currentPlayer;
    if (!player?.isHuman) return;
    RESOURCES.forEach((r) => { this.tradeOffer[r] = Math.min(this.tradeOffer[r], player.resources[r]); });
    const hint = document.querySelector("#tradeHint");
    const keep = hint?.classList.contains("ok") ? hint.textContent : null;
    this._refreshTradeGrids();
    if (keep) this._tradeHint(keep, "ok");
  }

  /** A player's answer to your open offer ("yes" | "no" | "counter" | ""), also shown on the top strip. */
  _tradeVerdict(id) {
    const ans = this._tradeAnswers;
    const a = ans?.responses.find((x) => x.player.id === id);
    return !a ? "" : a.accepts ? "yes" : ans.counter?.player.id === id ? "counter" : "no";
  }

  /** Mirror the answers on the top player strip (the sheet leaves it visible). */
  _markStripAnswers() {
    document.querySelectorAll(".pstrip .pchip[data-seat]").forEach((c) => {
      const v = this._tradeVerdict(Number(c.dataset.seat));
      if (v) c.dataset.trade = v; else delete c.dataset.trade;
    });
  }

  /** "4 [Lumber] → 1 [Ore]" for the route buttons. */
  _tradeDealHtml(give, get) {
    const side = (res) => RESOURCES.filter((r) => res[r] > 0).map((r) => `<span class="rd">${res[r]}${icon(r)}</span>`).join("");
    return `${side(give)}<span class="ar">→</span>${side(get)}`;
  }

  updateTradeButtons() {
    const player = this.currentPlayer;
    if (!player || !player.isHuman) return;
    const offerTotal = sumResources(this.tradeOffer);
    const requestTotal = sumResources(this.tradeRequest);
    // Route 1: the bank (or your harbour)
    const plan = this._bankPlan(player);
    this._bankPlanNow = plan.k ? plan : null;
    if (this.tradeExecuteBtn) {
      const ok = !!plan.k;
      this.tradeExecuteBtn.disabled = !ok;
      // v1.31 (ux-132): the bank takes rate × cards, which may differ from the picks: its own "Lumber 4 → 0" is shown here
      const where = !ok ? "" : `${plan.rate < 4 ? `${plan.rate}:1 · ` : ""}${RESOURCE_LABEL[plan.give]} ${player.resources[plan.give]} → ${player.resources[plan.give] - plan.n}`;
      this.tradeExecuteBtn.classList.toggle("ready", ok);
      const giveRes = makeEmptyResources();
      if (plan.give) giveRes[plan.give] = plan.n;
      const top = ok ? this._tradeDealHtml(giveRes, this.tradeRequest) : "Bank";
      const sub = ok ? where : this._shortWhy(plan.why);
      this.tradeExecuteBtn.classList.toggle("idle", !ok);
      this.tradeExecuteBtn.innerHTML = `${icon("bank")}<span class="rt"><b>${top}</b><small>${sub}</small></span>`;
      this.tradeExecuteBtn.setAttribute("aria-label", ok
        ? `Trade ${plan.n} ${RESOURCE_LABEL[plan.give]} → ${RESOURCES.filter((r) => this.tradeRequest[r] > 0).map((r) => `${this.tradeRequest[r]} ${RESOURCE_LABEL[r]}`).join(" + ")} with the ${plan.rate < 4 ? `harbour (${plan.rate}:1)` : "bank"}; you keep ${player.resources[plan.give] - plan.n} ${RESOURCE_LABEL[plan.give]}`
        : `Bank: ${plan.why}`);
    }
    // Route 2: offer to the players
    const askKey = JSON.stringify([this.tradeOffer, this.tradeRequest]);
    const askedSame = this._tradeAsked === askKey;
    const hs = this.hotseat; // pass & play: Offer asks the bots; people are asked one by one (Ask)
    const n = this.players.filter((p) => p.id !== player.id && !(hs && p.isHuman)).length;
    const who = (k) => (hs ? `${k} bot${k === 1 ? "" : "s"}` : `${k} player${k === 1 ? "" : "s"}`);
    if (this.tradeProposalBtn) {
      this.tradeProposalBtn.disabled = !(offerTotal > 0 && requestTotal > 0) || askedSame || n === 0;
      // sent: a calm outline button (green stays for ✓ accept only)
      this.tradeProposalBtn.classList.toggle("primary", !askedSame);
      this.tradeProposalBtn.classList.toggle("sent", askedSame);
      const ans = askedSame ? this._tradeAnswers : null;
      const noTakers = !!ans && !ans.responses.some((x) => x.accepts) && !ans.counter;
      const sub = askedSame ? (noTakers ? "change the offer to try again" : "edit to ask again") : !offerTotal ? "pick to give" : !requestTotal ? "pick to get" : n === 0 ? "no bots at the table" : `to ${who(n)}`;
      this.tradeProposalBtn.innerHTML = `${icon("trade")}<span class="rt"><b>${askedSame ? (noTakers ? "No takers" : "Offer sent") : hs ? "Ask the bots" : "Offer"}</b><small>${sub}</small></span>`;
      this.tradeProposalBtn.setAttribute("aria-label", askedSame ? "Offered to the players · change your offer to ask again" : `Offer to the players${offerTotal && requestTotal ? "" : `: ${sub}`}`);
    }
    const hint = document.querySelector("#tradeHint");
    if (!hint?.classList.contains("ok")) this._tradeHint("");
  }

  /** Bank / harbour route: your rate × each card you get, in one tap. */
  handleHumanBankTrade() {
    const player = this.currentPlayer;
    if (!player || !player.isHuman || this.winner || this.phase !== "main" || (this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */) return;
    const plan = this._bankPlan(player);
    if (!plan.k) {
      if (plan.why) this._tradeHint(`Bank: ${plan.why}.`);
      this.sfx.error();
      return;
    }
    const gets = RESOURCES.filter((r) => this.tradeRequest[r] > 0);
    const giveRes = makeEmptyResources();
    const getRes = makeEmptyResources();
    let ok = true;
    for (const r of gets) {
      for (let i = 0; i < this.tradeRequest[r]; i += 1) {
        if (!this.api.act({ actor: player.id, type: "tradeBank", give: plan.give, get: r }).ok) { ok = false; break; } // one maritime trade per card

        giveRes[plan.give] += plan.rate;
        getRes[r] += 1;
      }
      if (!ok) break;
    }
    if (sumResources(getRes) > 0) {
      // the "You get" tile the player tapped is where the new card flies from
      const src = this.tradeRequestGrid?.querySelector(`[data-res="${gets[0]}"]`)?.getBoundingClientRect();
      this.tradeOffer = makeEmptyResources();
      this.tradeRequest = makeEmptyResources();
      this._clearTradeAnswers();
      const msg = `Traded ${giveRes[plan.give]} ${RESOURCE_LABEL[plan.give]} → ${resourceString(getRes)}`;
      this._tradeHint(`✓ ${msg}`, "ok");
      this._refreshTradeGrids();
      this._tradeHint(`✓ ${msg}`, "ok");
      this._animateTradeCards(giveRes, getRes, src ? { getBoundingClientRect: () => src } : null);
      this.sfx.trade();
      this._dropUndo();
      // Done unless another bank trade is possible ("trade again" stays open)
      if (!RESOURCES.some((r) => player.resources[r] >= this.getPlayerTradeRate(player, r))) this.closeTradeModal();
    } else {
      this._tradeHint("That trade is not possible right now.");
      this.sfx.error();
    }
    this.render();
  }

  // A player trade is only valid on the proposer's own main phase, in the same turn it was
  // proposed, with nothing blocking and both sides still holding the cards.
  _playerTradeStillValid(proposer, turnSerial, partner, proposerGives, partnerGives) {
    return !this.winner && this.phase === "main" && this.currentPlayer === proposer
      && this.turnSerial === turnSerial && !this._robberInProgress()
      && hasResources(proposer.resources, proposerGives) && hasResources(partner.resources, partnerGives);
  }

  /** Footer "Offer" button: ask every player at once. */
  _onTradeProposalBtn() {
    this.handleHumanPlayerTrade();
  }

  /** Swap cards between two players (a gives aGives, b gives bGives). */
  _resStr(hand) { return resourceString(hand); } // the log wording of a hand ("1 Lumber, 2 Ore"), for the Action API's deal lines

  _swapCards(a, aGives, b, bGives) {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    RESOURCES.forEach((r) => {
      a.resources[r] += (bGives[r] || 0) - (aGives[r] || 0);
      b.resources[r] += (aGives[r] || 0) - (bGives[r] || 0);
    });
  }

  /**
   * Swap with a player who said yes (or whose counter-offer you accepted: `counterId`). The yes is the partner's `respondTrade accept` on the
   * offer (the bot answered when the offer was made; this tap carries it out), a counter is the human's accept of the bot's counter-offer.
   */
  _executePlayerTrade(partner, gave, got, counterId = null) {
    const player = this.currentPlayer;
    const ans = this._tradeAnswers;
    if (!player?.isHuman || !partner) return;
    if (!this._playerTradeStillValid(player, ans ? ans.turnSerial : this.turnSerial, partner, gave, got)) {
      this._clearTradeAnswers();
      this._refreshTradeGrids();
      this._tradeHint("Trade no longer valid.");
      return;
    }
    const id = counterId ?? ans?.offerId ?? null;
    const ui = { swap: { partner, gave, got } };
    const r = id != null && this.api.hasOffer(id)
      ? (counterId != null ? this.api.act({ actor: player.id, type: "respondTrade", offer: id, answer: "accept" }, ui) : this.api.dispatchFor(partner.id, { type: "respondTrade", offer: id, answer: "accept" }, ui))
      : null;
    if (r && !r.ok) { this._tradeHint(this._say(r.reason)); return; }
    if (!r) this._playerTradeSwapNow(player, partner, gave, got); // no offer on the table (a script calling this directly): the same swap
  }

  /** The swap and what the sheet shows after it (UiEngine._do_respondTrade, accept). */
  _playerTradeSwapNow(player, partner, gave, got) {
    const src = document.querySelector(`#tradePlayerRow [data-partner="${partner.id}"]`)?.getBoundingClientRect();
    this._swapCards(player, gave, partner, got);
    this.emit({ type: "traded", seat: player.id, partner: partner.id, gave, got, style: "human" });
    this.tradeOffer = makeEmptyResources();
    this.tradeRequest = makeEmptyResources();
    this._clearTradeAnswers();
    const msg = `✓ Traded with ${partner.name}: ${resourceString(gave)} → ${resourceString(got)}`;
    this._tradeHint(msg, "ok");
    this._refreshTradeGrids();
    this._tradeHint(msg, "ok");
    this.render();
    this._animateTradeCards(gave, got, src ? { getBoundingClientRect: () => src } : null);
  }

  handleHumanPlayerTrade() {
    const player = this.currentPlayer;
    if (!player || !player.isHuman || this.phase !== "main" || (this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */) return;
    // Snapshot the offer — the picks may change before the player taps a ✓
    const offer = copyResources(this.tradeOffer);
    const request = copyResources(this.tradeRequest);
    // a refusal shows in the footer hint (and the result line, for screen readers)
    const refuse = (msg) => { this._tradeHint(msg); if (this.tradeProposalResult) this.tradeProposalResult.textContent = msg; };
    if (sumResources(offer) === 0 || sumResources(request) === 0) { refuse("Select resources to give and get."); return; }
    if (RESOURCES.some((r) => offer[r] > 0 && request[r] > 0)) { refuse("Can't give and get the same resource."); return; }
    const short = RESOURCES.find((r) => player.resources[r] < offer[r]);
    if (short) { refuse(`Not enough ${RESOURCE_LABEL[short]}.`); return; }
    const bots = this.players.filter((o) => o.id !== player.id && !o.isHuman).map((o) => o.id);
    const r = this.api.act({ actor: player.id, type: "offerTrade", to: bots.length ? bots : "all", give: offer, want: request });
    if (!r.ok) refuse(this._say(r.reason));
  }

  /** Ask the bots about the human's offer (UiEngine._do_offerTrade): every bot answers at once, one may counter; nothing trades until a ✓ is tapped. */
  _humanOfferNow(player, offer, request, offerId) {
    // Propose to all players — collect responses
    const responses = [];
    for (const other of this.players) {
      if (other.id === player.id || other.isHuman) continue;
      responses.push({ player: other, accepts: this.aiEvaluateTrade(other, offer, request) });
    }
    const acceptors = responses.filter((r) => r.accepts).map((r) => r.player);
    // Nobody says yes: one bot may come back with a counter-offer
    const counter = acceptors.length ? null : this._generateCounterOffer(player, offer, request);
    if (!acceptors.length) this.emit(counter ? { type: "tradeAnswered", answer: "counter", seat: counter.player.id } : { type: "tradeAnswered", answer: "allRejected" });
    // v0.82: never trade on the Offer tap, also when exactly one bot says yes — its ✓ / Trade on the portrait waits
    // for your one tap (the sheet stays open until then)
    this._tradeAnswers = { offer, request, responses, counter, turnSerial: this.turnSerial, offerId, counterId: counter ? this.api.openCounter(counter, player) : null };
    this._tradeAsked = JSON.stringify([offer, request]);
    const res = this.tradeProposalResult;
    if (res) {
      // A counter-offer: what you'd give and get, with one-tap ✓ / ✗
      res.innerHTML = counter ? `<div class="tcounter pc-${counter.player.id}">${this._av(counter.player)}
          <div class="tc-body"><span class="who pc-${counter.player.id}">${counter.player.name}</span> counters:
            <span class="tc-deal"><span class="give">You give</span> ${this._offerSide(counter.want, player)} <span class="get">You get</span> ${this._offerSide(counter.give)}</span></div>
          <button type="button" class="tc-no" data-counter-no aria-label="Decline ${counter.player.name}'s counter-offer">${icon("close")}</button>
          <button type="button" class="tc-yes" data-partner="${counter.player.id}" data-counter="1" aria-label="Accept ${counter.player.name}'s counter-offer">${icon("check")}</button>
        </div>` : "";
      res.querySelector("[data-counter]")?.addEventListener("click", () => this._executePlayerTrade(counter.player, counter.want, counter.give, this._tradeAnswers?.counterId ?? null));
      res.querySelector("[data-counter-no]")?.addEventListener("click", () => {
        this.emit({ type: "tradeAnswered", answer: "counterDeclined", seat: counter.player.id });
        if (this._tradeAnswers) this._tradeAnswers.counter = null;
        res.innerHTML = "";
        this._renderTradePlayers(player);
      });
    }
    this._refreshTradeGrids();
    if (!acceptors.length && !counter) {
      const easy = responses.some((x) => isRulesBot(x.player) || ["none", "conservative"].includes(this._aiStrat(x.player)?.trading));
      this._tradeHint(`No takers${easy ? " · Easy bots only trade when it lets them build right away" : ""} · change the offer to try again.`);
    }
    // the answers sit above the footer: bring them into view
    window.requestAnimationFrame(() => document.querySelector("#tradePlayers")?.scrollIntoView?.({ block: "nearest", behavior: motionReduced() ? "auto" : "smooth" }));
  }

  /** "1 [Grain] Grain (have 1)" chips for an offer side. */
  _offerSide(cards, mine = null) {
    return RESOURCES.filter((r) => cards[r] > 0).map((r) =>
      `<span class="oc ${r}"><b>${cards[r]}</b><span class="ocard card" data-card="${r}">${cardSvg(r)}</span><span class="on">${RESOURCE_LABEL[r]}</span>${mine ? ` <small class="${mine.resources[r] >= cards[r] ? "" : "short"}">(have ${mine.resources[r]})</small>` : ""}</span>`).join('<span class="plus">+</span>');
  }

  // ── AI Trade Evaluation ─────────────────────────────────────────────

  // Would this bot accept: it receives `theyGive`, hands over `theyWant`, from `proposer`?
  // Rules (balanced/aggressive only): never help a public leader near the win; cards received must be
  // >= cards given, except a 2-for-1 that completes a build right now and beats the bank; and the
  // trade must clearly improve its own plan (best build value per expected turn).
  aiEvaluateTrade(aiPlayer, theyGive, theyWant, proposer = this.currentPlayer) {
    return this._aiTradeVerdict(aiPlayer, theyGive, theyWant, proposer).ok;
  }

  // The bot's verdict on a deal: { ok, why, before, after } (plan scores before / after the swap).
  _aiTradeVerdict(aiPlayer, theyGive, theyWant, proposer = this.currentPlayer) {
    const no = (why, extra = {}) => ({ ok: false, why, ...extra });
    if (isRulesBot(aiPlayer)) return this._rulesTradeVerdict(aiPlayer, theyGive, theyWant); // v0.87 Simple
    const strat = this._aiStrat(aiPlayer);
    if (strat.trading === "none" || strat.trading === "conservative") return no("doesn't deal with players");
    if (RESOURCES.some((r) => aiPlayer.resources[r] < (theyWant[r] || 0))) return no("doesn't have the cards");
    if (RESOURCES.some((r) => (theyWant[r] || 0) > 0 && (theyGive[r] || 0) > 0)) return no("same card both ways");
    const given = sumResources(theyWant);
    const got = sumResources(theyGive);
    if (!given || !got) return no("empty deal");
    if (proposer && proposer.id !== aiPlayer.id && this._aiHelpsLeader(proposer)) return no("won't help the leader");
    // Advanced awareness: no deals with anyone clearly ahead of it
    if (strat.awareness === "advanced" && proposer && proposer.id !== aiPlayer.id
      && proposer.publicVictoryPoints >= aiPlayer.publicVictoryPoints + 2) return no("proposer is ahead");

    const plan = this._aiPlan(aiPlayer);
    if (!plan.goals.length) return no("nothing to build");
    const after = copyResources(aiPlayer.resources);
    RESOURCES.forEach((r) => { after[r] += (theyGive[r] || 0) - (theyWant[r] || 0); });
    if (got < given) {
      if (given - got > 1) return no("too lopsided");
      const completes = plan.goals.some((g) => !hasResources(aiPlayer.resources, this._aiStepCost(g))
        && hasResources(after, this._aiStepCost(g)));
      const cheapestRate = Math.min(...RESOURCES.filter((r) => theyWant[r] > 0).map((r) => (plan.rates ? plan.rates[r] : 4)));
      if (!completes || given >= cheapestRate) return no("not worth more cards");
    }
    const before = this._aiBestScore(plan, aiPlayer.resources);
    const afterScore = this._aiBestScore(plan, after);
    const margin = (strat.trading === "aggressive" ? 0.03 : 0.08) * (strat.w?.margin ?? 1);
    const ok = afterScore > before * (1 + margin) + 1e-6;
    return { ok, why: ok ? "brings its plan closer" : "gain too small", before, after: afterScore };
  }

  // A public leader close to winning (visible VP only): bots won't trade with them.
  _aiHelpsLeader(partner) {
    const pv = partner.publicVictoryPoints;
    if (pv >= this.winPoints - 2) return true;
    const top = Math.max(...this.players.map((p) => p.publicVictoryPoints));
    return pv >= Math.round(this.winPoints * 0.7) && pv >= top;
  }

  // Generate a counter-offer: "I'll give you what you want, but I need X from you instead"
  _generateCounterOffer(humanPlayer, humanOffer, humanRequest) {
    const requestedRes = RESOURCES.filter(r => humanRequest[r] > 0);
    if (!requestedRes.length || this._aiHelpsLeader(humanPlayer)) return null;
    const offeredRes = RESOURCES.filter(r => humanOffer[r] > 0);

    for (const ai of this.players) {
      if (ai.isHuman || ai.id === humanPlayer.id) continue;
      const strat = this._aiStrat(ai).trading;
      if (strat === "none" || strat === "conservative") continue;
      if (ai.resources[requestedRes[0]] < 1) continue;
      // What the bot's plan is short of (and not what the human already offered or asked for)
      const goal = this._aiPlan(ai).goals[0];
      if (!goal) continue;
      const newNeeds = RESOURCES.filter((r) => (goal.cost[r] || 0) > ai.resources[r]
        && !offeredRes.includes(r) && !requestedRes.includes(r) && humanPlayer.resources[r] > 0);
      for (const need of newNeeds) {
        const want = makeEmptyResources();
        want[need] = 1;
        const give = makeEmptyResources();
        give[requestedRes[0]] = 1;
        // Only counter with a deal the bot itself would accept
        if (this.aiEvaluateTrade(ai, want, give, humanPlayer)) return { player: ai, give, want };
      }
    }
    return null;
  }

  // AI proposes trades during its turn: 1-for-1 of a spare card for one its plan is short of
  // (aggressive bots also try 2-for-1 when that finishes a build now). Partners are picked from
  // public information only (estimated hands), never from looking at hidden cards.
  aiTryPlayerTrade(aiPlayer, opts = {}) {
    const log = this._aiRec() ? { offers: [] } : null;
    const res = this._aiTryPlayerTrade(aiPlayer, opts, log);
    if (log && log.offers.length) this._aiNoteTrade(aiPlayer, log, res);
    return res;
  }

  // `dry` (AI Lab decision tree): every partner answers as a bot and nothing is exchanged; the result says
  // who would take which offer.
  _aiTryPlayerTrade(aiPlayer, { botsOnly = false, dry = false } = {}, log = null) {
    if (isRulesBot(aiPlayer)) return null; // v0.87 Simple: never offers
    const strat = this._aiStrat(aiPlayer).trading;
    if (strat === "none" || strat === "conservative") return null;
    const plan = this._aiPlan(aiPlayer);
    const goal = plan.goals[0];
    if (!goal || goal.eta === 0) return null;
    const hand = aiPlayer.resources;
    if (log) { log.plan = plan; log.hand = copyResources(hand); }
    const cost = goal.cost;
    const second = plan.goals[1]?.cost || {};
    const short = (r) => (cost[r] || 0) - hand[r];
    const needs = RESOURCES.filter((r) => short(r) > 0)
      .sort((a, b) => short(b) / (plan.incTurn[b] + 0.05) - short(a) / (plan.incTurn[a] + 0.05));
    const spare = (r) => hand[r] - (cost[r] || 0);
    const surplus = RESOURCES.filter((r) => spare(r) > 0)
      .sort((a, b) => (spare(b) - (second[b] || 0) * 0.5) - (spare(a) - (second[a] || 0) * 0.5));
    if (!needs.length || !surplus.length) return null;
    const offers = [];
    for (const wanted of needs) {
      for (const giving of surplus) {
        if (giving === wanted) continue;
        const offer = makeEmptyResources();
        const request = makeEmptyResources();
        offer[giving] = 1;
        request[wanted] = 1;
        offers.push({ offer, request });
        if (strat === "aggressive" && spare(giving) >= 2) {
          const after = copyResources(hand);
          after[giving] -= 2;
          after[wanted] += 1;
          if (hasResources(after, this._aiStepCost(goal))) {
            const offer2 = makeEmptyResources();
            offer2[giving] = 2;
            offers.push({ offer: offer2, request });
          }
        }
      }
    }
    const maxOffers = strat === "aggressive" ? 6 : 2;
    const partners = this.players.filter((p) => p.id !== aiPlayer.id && !this._aiHelpsLeader(p))
      .sort((a, b) => a.publicVictoryPoints - b.publicVictoryPoints);
    for (const { offer, request } of offers.slice(0, maxOffers)) {
      const after = copyResources(hand);
      RESOURCES.forEach((r) => { after[r] += request[r] - offer[r]; });
      const eta = this._aiEta(cost, after, plan.incTurn, plan.rates);
      const entry = log ? { give: offer, get: request, goal: goal.label, eta0: goal.eta, eta, answers: [] } : null;
      if (entry) log.offers.push(entry);
      if (eta > goal.eta - (strat === "aggressive" ? 0.1 : 0.25)) { if (entry) entry.skip = true; continue; }
      const wanted = RESOURCES.find((r) => request[r] > 0);
      for (const other of partners) {
        if (!dry && this._isInteractive(other)) {
          // Never put an offer in front of the human that they can't pay: the game checks the real hand
          if (botsOnly || !hasResources(other.resources, request)) continue;
          // Show incoming trade popup to human — handled async (during autoplay the human seat is a bot)
          if (entry) entry.answers.push({ pid: other.id, ok: null, why: this.hotseat ? `asked ${other.name}` : "asked you" });
          return { type: "human", fromPlayer: aiPlayer, give: offer, want: request, toPlayer: other };
        }
        if (this._aiEstimate(other)[wanted] < 0.5) continue; // probably doesn't hold it (public estimate)
        const verdict = this._aiTradeVerdict(other, offer, request, aiPlayer);
        if (entry) entry.answers.push({ pid: other.id, ok: verdict.ok, why: verdict.why, before: verdict.before, after: verdict.after });
        if (verdict.ok && dry) return { type: "done", dry: true, partner: other, give: offer, want: request };
        if (verdict.ok) {
          this._stTrade(aiPlayer, other, offer, request);
          RESOURCES.forEach((r) => {
            aiPlayer.resources[r] -= offer[r];
            aiPlayer.resources[r] += request[r];
            other.resources[r] -= request[r];
            other.resources[r] += offer[r];
          });
          this.emit({ type: "traded", seat: aiPlayer.id, partner: other.id, gave: offer, got: request, style: "ai" }); // (the card tracker notes the swap)
          return { type: "done" };
        }
      }
    }
    return null;
  }

  _renderTradeCards(resources) {
    let html = '<div class="offer-cards incoming-trade-cards">';
    RESOURCES.forEach((r) => {
      for (let i = 0; i < (resources[r] || 0); i += 1) html += `<span class="card incoming-trade-card ${r}" title="${RESOURCE_LABEL[r]}">${cardSvg(r)}</span>`;
    });
    return html + "</div>";
  }

  /**
   * A bot offers the human a trade (Classic, during the bot's turn). Shown as the same calm,
   * non-blocking card as in Rush — board and hand stay usable — and declined automatically
   * after 15 s (a thin bar shows the time left).
   */
  showIncomingTrade(fromPlayer, give, want, to = this._me()) {
    return new Promise((resolve) => {
      // pass & play, one person asks another: the cover hands over the phone even if they can't pay
      // (the ✓ is then disabled), so the answer never gives their hand away
      const ask = !!(fromPlayer?.isHuman && to?.isHuman);
      if (ask ? !hasResources(fromPlayer.resources, give) : !this._offerPossible(fromPlayer, give, want, to)) { resolve(false); return; }
      this._offerSeq = (this._offerSeq || 0) + 1;
      const id = this._offerSeq;
      this.pendingIncomingTrade = { fromPlayer, to, give, want, resolve, id, ask, ms: CLASSIC_OFFER_MS };
      // pass & play: no time limit (the phone first has to reach the right person)
      // v1.2x: touching / holding the card pauses the countdown (as in Rush)
      if (!this.hotseat) {
        let left = CLASSIC_OFFER_MS;
        const tick = () => {
          if (this.pendingIncomingTrade?.id !== id) return;
          if (!this._offerHeld) left -= 100;
          if (left > 0) { this._later(tick, 100); return; }
          this.emit({ type: "tradeAnswered", answer: "expired", from: fromPlayer.id });
          this.resolveIncomingTrade(false, true);
        };
        this._later(tick, 100);
      }
      if (this.hotseat) this.render(); // pass & play: the cover hands the phone to the receiver first
      else this._renderRushOffers();
    });
  }

  /** Answer a bot's offer (accept / decline / it ran out): the human's `respondTrade`. An accept that can no longer be paid is answered "no", as before. */
  resolveIncomingTrade(accepted, expired = false) {
    const pit = this.pendingIncomingTrade;
    if (!pit) return;
    const human = pit.to || this._me();
    const pay = !!accepted && !!human && hasResources(human.resources, pit.want) && hasResources(pit.fromPlayer.resources, pit.give);
    const r = human ? this.api.act({ actor: human.id, type: "respondTrade", offer: pit.id, answer: pay ? "accept" : "reject" }, { incoming: { accepted, expired } }) : { ok: false };
    if (!r.ok) this._resolveIncomingNow(accepted, expired); // no seat to answer for it: the old path
  }

  /** The answer to a bot's offer (UiEngine._do_respondTrade): the swap, the log lines, the promise the bot's turn waits on. */
  _resolveIncomingNow(accepted, expired = false) {
    if (!this.pendingIncomingTrade) return;
    const { fromPlayer, give, want, resolve } = this.pendingIncomingTrade;
    const human = this.pendingIncomingTrade.to || this._me();
    if (accepted && human && !(hasResources(human.resources, want) && hasResources(fromPlayer.resources, give))) {
      accepted = false;
      this.emit({ type: "tradeAnswered", answer: "void", from: fromPlayer.id });
    } else if (accepted && human) {
      this._animateTradeCards(want, give, this._offerCardEl());
      // AI gives 'give' to human, human gives 'want' to AI
      this._stTrade(fromPlayer, human, give, want);
      RESOURCES.forEach((r) => {
        human.resources[r] -= want[r];
        human.resources[r] += give[r];
        fromPlayer.resources[r] -= give[r];
        fromPlayer.resources[r] += want[r];
      });
      this.emit({ type: "traded", seat: human.id, partner: fromPlayer.id, gave: want, got: give, style: "incoming" });
      if (this._you(human)) this.pushToast(`Trade done: got ${resourceString(give)} for ${resourceString(want)}`, "important");
    } else if (!expired) {
      this.emit({ type: "tradeAnswered", answer: "rejected", seat: human.id, from: fromPlayer.id });
    }
    this.pendingIncomingTrade = null;
    if (this.incomingTradePanel) this.incomingTradePanel.style.display = "none";
    this._renderRushOffers();
    this.render();
    resolve(accepted);
  }

  canBuildRoad(player, edgeId, options = {}) {
    if (this.sea) return this.sea.canBuildRoad(player, edgeId, options, hasResources(player.resources, COSTS.road)); // ⚓
    const edge = this.geometry.edges[edgeId];
    if (!edge || edge.owner != null) return false;
    if (this.piecesLeft(player, "road") <= 0) return false;
    const { free = false, setupNode = null } = options;
    if (!free && !hasResources(player.resources, COSTS.road)) return false;
    if (setupNode != null) return edge.nodes.includes(setupNode);

    const connected = edge.nodes.some((nodeId) => {
      const node = this.geometry.nodes[nodeId];
      const ownedOrEmpty = node.owner == null || node.owner === player.id;
      if (!ownedOrEmpty) return false;
      return node.owner === player.id || node.edgeIds.some((id) => this.geometry.edges[id].owner === player.id);
    });
    return connected;
  }

  canBuildSettlement(player, nodeId, setup = false) {
    const node = this.geometry.nodes[nodeId];
    if (!node || node.structure != null) return false;
    if (this.piecesLeft(player, "settlement") <= 0) return false;
    if (node.neighbors.some((neighborId) => this.geometry.nodes[neighborId].structure != null)) return false;
    if (this.sea && (!this.sea.nodeIsLand(nodeId) || (setup && this.sea.islandOfNode(nodeId) !== 0))) return false; // ⚓ land only; set-up on the main island
    if (setup) return true;
    if (!hasResources(player.resources, COSTS.settlement)) return false;
    return node.edgeIds.some((edgeId) => this.geometry.edges[edgeId].owner === player.id);
  }

  canBuildCity(player, nodeId, free = false) {
    const node = this.geometry.nodes[nodeId];
    if (!node || node.owner !== player.id || node.structure !== "settlement") return false;
    if (this.piecesLeft(player, "city") <= 0) return false; // upgrading returns the settlement piece
    if (!free && !hasResources(player.resources, COSTS.city)) return false;
    return true;
  }

  _hasLegalRoad(player, free) {
    return this.geometry.edges.some((edge) => this.canBuildRoad(player, edge.id, { free }) || this.canBuildShip(player, edge.id, { free })); // ⚓ or a ship
  }

  placeRoad(player, edgeId, options = {}) {
    if (!this.canBuildRoad(player, edgeId, options)) return false;
    this.geometry.edges[edgeId].owner = player.id;
    player.roads.add(edgeId);
    this.emit({ type: "placed", seat: player.id, piece: "road", at: edgeId }); // the placement animation is a subscriber
    return true;
  }

  placeSettlement(player, nodeId, setup = false) {
    if (!this.canBuildSettlement(player, nodeId, setup)) return false;
    const node = this.geometry.nodes[nodeId];
    node.owner = player.id;
    node.structure = "settlement";
    player.settlements.add(nodeId);
    this.emit({ type: "placed", seat: player.id, piece: "settlement", at: nodeId });
    return true;
  }

  placeCity(player, nodeId, free = false) {
    if (!this.canBuildCity(player, nodeId, free)) return false;
    const node = this.geometry.nodes[nodeId];
    node.structure = "city";
    player.settlements.delete(nodeId);
    player.cities.add(nodeId);
    this.emit({ type: "placed", seat: player.id, piece: "city", at: nodeId });
    return true;
  }

  getPlayerTradeRate(player, resource) {
    let rate = 4;
    const nodeIds = [...player.settlements, ...player.cities];
    nodeIds.forEach((nodeId) => {
      const ports = this.geometry.nodes[nodeId].ports;
      ports.forEach((type) => {
        if (type === "any") rate = Math.min(rate, 3);
        if (type === resource) rate = Math.min(rate, 2);
      });
    });
    return rate;
  }

  performBankTrade(player, give, get) {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    if (this.phase === "sbp") return false; // Special Building Phase: no maritime trade either
    const rate = this.getPlayerTradeRate(player, give);
    if (give === get || player.resources[give] < rate || this.bank[get] < 1) return false;
    this.emit({ type: "paid", seat: player.id, cost: { [give]: rate } }); // (the cards go straight to the bank below)
    player.resources[give] -= rate;
    this.bank[give] += rate;
    this.takeFromBank(player, get, 1);
    this.emit({ type: "bankTraded", seat: player.id, give, get, rate });
    return true;
  }

  buyDevelopmentCard(player) {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    if (!this.devDeck.length) {
      this.emit({ type: "note", key: "deckEmpty" });
      return false;
    }
    if (!hasResources(player.resources, COSTS.development)) {
      // Bots probe this every turn: keep it out of the player-visible ticker/journal
      if (player.isHuman) this.emit({ type: "note", key: "cannotAfford", seat: player.id });
      else this._aiLog(player, "Cannot afford a development card.");
      return false;
    }
    this.payToBank(player, COSTS.development);
    const card = this.devDeck.pop();
    if (card === "victoryPoint") player.devVictoryPoints += 1; else player.newDevCards[card] += 1;
    this.emit({ type: "devBought", seat: player.id, card, human: !!player.isHuman });
    if (player.isHuman) this._devDrawn(card);
    // a bought Victory Point card counts, and wins, at the purchase for a bot as it does for a person (_humanBuyDevNow counts it itself)
    if (!this._isInteractive(player)) { this.recomputeScores(); this.checkForWinner(player); }
    return true;
  }

  _getDevCardDescription(card) {
    const descriptions = {
      knight: "Move the robber and steal a resource",
      roadBuilding: "Build 2 roads for free",
      yearOfPlenty: "Take any 2 resources from the bank",
      monopoly: "Take all of 1 resource type from all players",
    };
    return descriptions[card] || "";
  }

  /** A bought card flies from the Buy button into your hand; the ticker names it. Nothing else. */
  _devDrawn(type) {
    const from = this._buyFrom && this._buyFrom.isConnected ? this._buyFrom.getBoundingClientRect() : null;
    this._buyFrom = null;
    this._newDevPulse = type;
    const fresh = this.isRush() ? "playable after the next roll" : "play it next turn";
    this._flashPrompt(type === "victoryPoint" ? "You drew a Victory Point (secret, counts at once)" : `You drew ${DEV_NAME[type]} · ${fresh}`, 3200);
    window.clearTimeout(this._newDevTimer);
    this._newDevTimer = window.setTimeout(() => { this._newDevPulse = null; this.renderResourceCards(); }, 1800);
    window.requestAnimationFrame(() => this.fx?.devToHand?.(type, from));
  }

  _showDevCardPopup(title, description) {
    const type = Object.keys(DEV_NAME).find((k) => DEV_NAME[k] === title) || "knight";
    this.fx?.devReveal(type);
    const stack = document.getElementById("toastStack");
    if (!stack) return;
    const toast = document.createElement("div");
    toast.className = "toast dev-card-toast";
    toast.innerHTML = `<span class="card">${cardSvg(type)}</span><div>You drew <b>${title}</b><span class="sub">${description}</span></div>`;
    stack.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(-4px)";
      setTimeout(() => toast.remove(), 180);
    }, 4000);
  }

  canPlayDevelopmentCard(player, type) {
    if (this.isRush()) return this._rushCanPlayDev(player, type);
    if (this.winner || this.setupPhase || this.currentTurnPlayedDevCard) return false;
    if (player !== this.currentPlayer || !(player.devCards[type] > 0)) return false;
    // Knight may be played before rolling; the other cards only after
    if (this.phase !== "main" && !(type === "knight" && this.phase === "pre_roll")) return false;
    // Not while a robber move, discard, steal choice, trade prompt or free-road placement is pending
    if (this._robberInProgress() || this.pendingIncomingTrade || this.freeRoadsRemaining > 0 || this.devPick) return false;
    if (type === "yearOfPlenty" && sumResources(this.bank) === 0) return false;
    if (type === "roadBuilding" && !this._hasLegalRoad(player, true)) return false;
    return true;
  }

  playDevelopmentCard(player, type) {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    if (!this.canPlayDevelopmentCard(player, type)) return false;
    player.devCards[type] -= 1;
    if (this.isRush()) player.rushDevPlayed = true;
    else this.currentTurnPlayedDevCard = true;

    if (type === "knight") {
      // Knight only moves the robber and steals — no discards (that's for rolling a 7)
      player.knightsPlayed += 1;
      this.emit({ type: "devPlayed", seat: player.id, card: "knight" });
      // Largest Army is counted, and a win declared, the moment the Knight is played, before the robber moves (a person's card always did; the bots counted after the robbery)
      this.recomputeScores();
      this.checkForWinner(player);
      if (this.winner) return true;
      this.moveRobber(player);
    } else if (type === "roadBuilding") {
      if (this._isInteractive(player)) {
        // Human: enter interactive free-road-placement mode
        this.freeRoadsRemaining = Math.min(2, this.piecesLeft(player, "road") + (this.sea ? this.sea.shipsLeft(player) : 0)); // ⚓ roads or ships
        this.pendingAction = "road";
        this.emit({ type: "devPlayed", seat: player.id, card: "roadBuilding", interactive: true });
        this.render();
        return true; // Don't call recomputeScores yet, will be called after placement
      }
      let built = 0;
      for (let i = 0; i < 2; i += 1) {
        if (this.sea) { // ⚓ Seafarers: 2 roads, 2 ships or one of each (rulebook p. 5 §8)
          const pc = this.sea.aiFreePiece(player);
          if (!pc) break;
          if (pc.type === "ship" ? this.sea.placeShip(player, pc.id, { free: true }) : this.placeRoad(player, pc.id, { free: true })) { built += 1; this.emit({ type: "built", seat: player.id, piece: pc.type === "ship" ? "ship" : "road", at: pc.id, how: "free", i, log: false, sfx: false }); this.recomputeScores(); this.checkForWinner(player); if (this.winner) break; } // Longest Road is counted after each free road (as _commitBuild does for a person)
          continue;
        }
        const edgeId = this.chooseStrategicRoadEdge(player, true);
        if (edgeId == null) break;
        if (this.placeRoad(player, edgeId, { free: true })) { built += 1; this.emit({ type: "built", seat: player.id, piece: "road", at: edgeId, how: "free", i, log: false, sfx: false }); this.recomputeScores(); this.checkForWinner(player); if (this.winner) break; }
      }
      this.emit({ type: "devPlayed", seat: player.id, card: "roadBuilding", built });
    } else if (type === "yearOfPlenty") {
      if (this._isInteractive(player)) {
        // Can only take what the bank actually has: pick in the dock (no popup)
        const count = Math.min(2, sumResources(this.bank));
        this.devPick = { type: "yearOfPlenty", count, picks: [] };
        this.render();
        return true;
      }
      const picks = this.chooseYearOfPlentyResources(player);
      const gained = picks.filter((resource) => this.takeFromBank(player, resource, 1) > 0);
      this.emit({ type: "devPlayed", seat: player.id, card: "yearOfPlenty", gained });
    } else if (type === "monopoly") {
      if (this._isInteractive(player)) {
        this.devPick = { type: "monopoly", count: 1, picks: [] };
        this.render();
        return true;
      }
      const target = this.chooseBestMonopolyResource(player);
      let collected = 0;
      this.players.forEach((other) => {
        if (other.id === player.id) return;
        collected += other.resources[target];
        other.resources[target] = 0;
      });
      player.resources[target] += collected;
      this.emit({ type: "devPlayed", seat: player.id, card: "monopoly", res: target, collected });
    }

    this.recomputeScores();
    return true;
  }

  // Year of Plenty: the cards its planned build is short of (then the next build's), bank permitting
  chooseYearOfPlentyResources(player) {
    const bank = copyResources(this.bank);
    const picks = [];
    const take = (resource) => {
      if (picks.length < 2 && bank[resource] > 0) {
        bank[resource] -= 1;
        picks.push(resource);
      }
    };
    const hand = copyResources(player.resources);
    const goals = this._aiPlan(player).goals;
    for (const goal of goals.slice(0, 2)) {
      RESOURCES.forEach((r) => {
        for (let k = hand[r]; k < (goal.cost[r] || 0) && picks.length < 2; k += 1) { take(r); hand[r] += 1; }
      });
    }
    ["wheat", "ore", ...RESOURCES].forEach(take);
    return picks;
  }

  // Monopoly target from public card-count estimates, valued by need: cards its plan is short of
  // count fully, extra cards count as what they would fetch at its bank/port rate.
  _aiMonopolyPick(player) {
    const plan = this._aiPlan(player);
    const goal = plan.goals[0];
    let best = { resource: "wheat", count: 0, value: Number.NEGATIVE_INFINITY };
    RESOURCES.forEach((r) => {
      const count = this.players.reduce((acc, other) => (other.id === player.id ? acc : acc + this._aiEstimate(other)[r]), 0);
      const short = goal ? Math.max(0, (goal.cost[r] || 0) - player.resources[r]) : 0;
      const rate = plan.rates ? plan.rates[r] : 4;
      const value = Math.min(count, short) + Math.max(0, count - short) / rate * 1.5;
      if (value > best.value) best = { resource: r, count, value, short };
    });
    return best;
  }

  chooseBestMonopolyResource(player) {
    return this._aiMonopolyPick(player).resource;
  }

  autoPlayCurrentTurn() {
    // Never roll during setup, and never act while a roll/robber/trade flow is still in flight
    if (this.winner || this.setupPhase || this.isRush()) return; // Rush bots run on their own ticks
    if (this._aiDiceAnimating || this.robberBusy || this.pendingDiscard || this.pendingIncomingTrade) return;
    if (this._aiHeld() || this.analysis?.parked) return; // analysis mode: bots wait for Step / Resume
    if (this._masterBusy) return; // v0.90: a Master bot is thinking (its turn goes on when the worker answers)
    if (this.phase === "sbp") { this._sbpRun(); return; } // build phase between turns (bots, or you while watching)
    const player = this.currentPlayer;
    if (this.phase === "pre_roll") {
      if (this._robberInProgress()) return; // human placing robber from a pre-roll Knight
      this.maybePlayKnightBeforeRoll(player);
      if (this._aiHeld()) { this.render(); return; } // analysis mode: the knight was this step; roll on the next one
      // Show dice animation for AI players too
      if (!player.isHuman) {
        this._aiDiceAnimating = true;
        this.animateDiceRoll(() => {
          // _aiDiceAnimating stays set until the delayed main phase starts, so no other
          // loop tick can act on this turn in between
          const robberDone = this.executeRollPhase(player);
          this.render();
          // Delay before AI actions so card-deal animation plays out
          // Longer delay on 7 so the robber move + steal are visible
          const fast = this._botsFast(); // v1.99 Fast: 800 -> 450 ms (the cards are dealt by then: bots' flights are skipped, see fx.js), the robber's 1800 -> 1400
          const actionDelay = this.lastRoll !== 7 ? (fast ? 450 : 800) : (fast ? 1400 : 1800);
          // Wait for the robber flow (e.g. the human discarding) before continuing the turn
          robberDone.then(this._guard(() => (this._masterPrefetch(player), this._later(() => this._aiGate(() => {
            this._aiDiceAnimating = false;
            if (this.winner) return;
            if (this.phase === "main" && this.currentPlayer === player) {
              const result = this.executeAiMainPhase(player);
              if (result === "async") return;
              this.endTurn();
            }
            this.saveToStorage();
            this.render();
            if (!this.winner && !this.autoplayInterval && !this.currentPlayer.isHuman) {
              this.scheduleAiTurnsUntilHuman();
            }
          }), actionDelay))));
        }, player);
        return; // Wait for animation
      }
      this.executeRollPhase(player);
      if (this.robberBusy || this.winner) return; // resumes on a later tick once resolved
    }
    if (this.phase === "main") {
      if (this._robberInProgress()) return;
      const result = this.executeAiMainPhase(player);
      if (result === "async") return; // Will resume after human responds to trade
      this.endTurn();
    }
  }

  executeAiMainPhase(player, skipPlayerTrade = false) {
    if (this._masterLive(player)) return this._masterMainPhase(player, skipPlayerTrade); // v0.90: searched steps (always "async")
    if (!this._aiRec() && hostOn(this, player)) { // step 4 follow-up: Bot.decide -> isLegal -> apply (bots/inapp.js); analysis mode keeps its own stepping
      let r = null;
      try { r = hostMainPhase(this, player, skipPlayerTrade); } catch (err) { // a throw (or an answer judged illegal) in the host: the old driver plays this phase and the rest of the game
        console.error("bot host failed, falling back to the old driver:", err);
        this._hostBroken = true; hostRecover(this); r = null;
      }
      if (r === "done") return "done";
      if (r?.human) { // a deal asked of the person at the table: the card, then the rest of the turn
        const t = r.human;
        this._pendingAiTradePlayer = player;
        this.showIncomingTrade(t.fromPlayer, t.give, t.want, t.toPlayer).then(this._guard(() => {
          if (this.winner || this.currentPlayer !== player) return;
          if (this.executeAiMainPhase(player, true) === "async") return;
          this._aiMainPhaseDone(player);
        }));
        return "async";
      }
    }
    const s = player.strategy || {};
    this._aiLog(player, `Main phase — strategy: placement=${s.placement}, expansion=${s.expansion}, trading=${s.trading}, devCards=${s.devCards}, awareness=${s.awareness}`);
    this._aiLog(player, `Resources: ${resourceString(player.resources)} (${sumResources(player.resources)} total)`);
    // The turn runs as a chain of steps: a dev card, one player trade, then up to 10 build/trade actions
    // (aggressive traders deal with the other bots up to 2 more times). Each step is one decision, so
    // analysis mode can hold the bot between them (Pause / Step); otherwise the chain runs straight through.
    let stage = 0;
    let actions = 0;
    let deals = 0;
    let humanTrade = null;
    const actionFns = this._getActionPriority(player);
    const aggressive = this._aiStrat(player).trading === "aggressive";
    const tick = () => {
      if (stage === 0) {
        stage = 1;
        if (!this.winner && this.maybePlayBestDevCard(player)) return "more";
      }
      if (stage === 1) {
        stage = 2;
        // Try player-to-player trade once per turn
        if (!skipPlayerTrade && !this.winner) { // (a Knight or a bought card can win the turn before the trade)
          const seq0 = this.analysis?.seq;
          const tradeResult = this.aiTryPlayerTrade(player);
          if (tradeResult && tradeResult.type === "human") { humanTrade = tradeResult; return "human"; }
          if (tradeResult) return "more";
          // v0.83 analysis mode: a trade that found no deal is a decision too: hold before the next one
          if (this._aiHeld() && this.analysis.seq !== seq0) return "more";
        }
      }
      if (this.winner) return "end";
      if (actions < 10) {
        for (const fn of actionFns) {
          if (fn()) { actions++; return "more"; }
        }
      }
      // Aggressive traders keep dealing with the other bots after building (up to 2 more deals)
      if (aggressive && deals < 2) {
        deals += 1;
        if (this.aiTryPlayerTrade(player, { botsOnly: true })?.type === "done") return "more";
      }
      return "end";
    };
    let sync = true;
    let result = null;
    const finish = () => {
      if (this._aiRec() && !this.winner) this._aiNoteEnd(player);
      this.recomputeScores();
      this.checkForWinner(player);
      if (sync) result = "done";
      else this._aiMainPhaseDone(player);
    };
    const drive = () => {
      for (;;) {
        // v0.83 analysis mode: every decision waits while held — also the first one after you answered a
        // bot's offer (the turn restarts here and used to take one decision past Pause / Step)
        if (this._aiHeld() && !this.winner) { this._aiPark(drive); return; }
        const r = tick();
        if (r === "human") {
          // Need async human response — pause AI turn, show popup
          this._pendingAiTradePlayer = player;
          this.showIncomingTrade(humanTrade.fromPlayer, humanTrade.give, humanTrade.want, humanTrade.toPlayer).then(this._guard(() => {
            // Resume AI turn after human responds
            if (this.winner || this.currentPlayer !== player) return;
            if (this.executeAiMainPhase(player, true) === "async") return;
            this._aiMainPhaseDone(player);
          }));
          return;
        }
        if (r === "end") {
          // v0.83 analysis mode: "Ends turn" is a decision of its own; while held it waits for the next Step
          if (this._aiHeld() && !this.winner) { this._aiPark(finish); return; }
          finish();
          return;
        }
        if (this._aiHeld()) { this._aiPark(drive); return; }
      }
    };
    drive();
    sync = false;
    return result || "async";
  }

  // A bot's main phase that finished later (after a human trade answer, or after analysis-mode steps)
  _aiMainPhaseDone(player) {
    if (this.winner || this.currentPlayer !== player) { this.render(); return; }
    this.endTurn();
    this.saveToStorage();
    this.render();
    if (!this.winner && !this.currentPlayer.isHuman) this.scheduleAiTurnsUntilHuman();
  }

  _aiLog(player, msg) {
    if (this.aiDebugLog) this.emit({ type: "note", key: "aiDebug", seat: player.id, msg });
  }

  // Ordered action functions; each returns true when it did something. Rush calls them one per tick.
  // expansion "simple": fixed order (whatever it can afford first). Otherwise one planned step at a time.
  _getActionPriority(player) {
    if (isRulesBot(player)) return [() => this._rulesStep(player)]; // v0.87 Simple: the rulebook
    const s = this._aiStrat(player);
    if (s.expansion !== "simple") return [() => this._aiPlannedStep(player)];
    const dev = () => s.devCards !== "none" && this.devDeck.length > 0
      && hasResources(player.resources, COSTS.development) && this.buyDevelopmentCard(player);
    // analysis mode: note what each fixed-order action looked at when it acts
    const rec = (kind, fn) => () => {
      if (!this._aiRec()) return fn();
      const snap = this._aiSimpleSnap(player, kind);
      const ok = fn();
      if (ok) this._aiNoteSimple(player, kind, snap);
      return ok;
    };
    return [
      rec("settlement", () => this.tryBuildSettlement(player)),
      rec("city", () => this.tryBuildCity(player)),
      rec("road", () => this.tryBuildRoad(player)),
      rec("ship", () => (this.sea ? this.sea.aiSimpleShip(player) : false)), // ⚓
      rec("dev", dev),
      rec("bank", () => this.tryTradeForGoal(player)),
    ];
  }

  maybePlayBestDevCard(player) {
    if (isRulesBot(player)) return false; // v0.87 Simple: only rule 3 (Knight on its own tile)
    const strat = player.strategy?.devCards || "reactive";
    if (strat === "none") return false;
    if ((this.isRush() ? player.rushDevPlayed : this.currentTurnPlayedDevCard) || this.phase !== "main") return false;

    const play = (type, reason = null) => {
      const why = this._aiRec() ? (reason ?? this._aiDevReason(player, type)) : null; // analysis: read before the card changes things
      const ok = this.playDevelopmentCard(player, type);
      if (ok && why != null) this._aiNoteDev(player, type, why);
      return ok;
    };
    const knightWhy = player.devCards.knight > 0 ? this._aiKnightReason(player) : null;
    if (knightWhy != null) {
      return play("knight", knightWhy);
    }
    if (player.devCards.monopoly > 0 && this.shouldPlayMonopoly(player)) {
      return play("monopoly");
    }
    if (player.devCards.yearOfPlenty > 0 && this.shouldPlayYearOfPlenty(player)) {
      return play("yearOfPlenty");
    }
    if (player.devCards.roadBuilding > 0 && this.shouldPlayRoadBuilding(player)) {
      return play("roadBuilding");
    }
    return false;
  }

  shouldPlayKnight(player) {
    return this._aiKnightReason(player) != null;
  }

  // Why a knight is worth playing now (null: hold it). The text is shown by analysis mode.
  _aiKnightReason(player) {
    const strat = this._aiStrat(player).devCards;
    const badRobber = this.geometry.hexes[this.robberHexId].nodes.some((nodeId) => {
      const node = this.geometry.nodes[nodeId];
      return node.owner === player.id;
    });
    if (badRobber) return "The robber blocks its own tile";

    // Playing this knight would claim Largest army
    const armyHolder = this.largestArmyHolder;
    const holderKnights = armyHolder != null ? this.players[armyHolder].knightsPlayed : 2;
    if (armyHolder !== player.id && player.knightsPlayed + 1 > holderKnights) return "Claims Largest army (+2)";
    if (strat === "strategic") {
      // Strategic: keep a lead in the army race (or build toward it), else hold the knight in reserve
      const rival = Math.max(0, ...this.players.filter((p) => p.id !== player.id).map((p) => p.knightsPlayed));
      if (armyHolder === player.id) return rival >= player.knightsPlayed - 1 ? "Keeps its Largest army lead" : null;
      if (player.knightsPlayed + 2 >= holderKnights) return "Builds toward Largest army";
    }

    // Otherwise only worth it to block a high-yield hex of the (publicly) leading opponent
    const target = this.chooseRobberHex(player);
    if (target === this.robberHexId) return null;
    const hex = this.geometry.hexes[target];
    if (!hex.number || DICE_WEIGHT[hex.number] < 4) return null;
    const leader = this.players
      .filter((p) => p.id !== player.id)
      .sort((a, b) => b.publicVictoryPoints - a.publicVictoryPoints)[0];
    if (!leader || leader.publicVictoryPoints < player.publicVictoryPoints) return null;
    return hex.nodes.some((nodeId) => this.geometry.nodes[nodeId].owner === leader.id) ? `Blocks the leader's ${hex.number}` : null;
  }

  // AI: play a Knight before rolling when the robber is sitting on one of our hexes.
  // Strategic bots also play a knight they would play anyway this turn before rolling (the stolen card
  // can combine with this roll), unless they hold a progress card to play after the roll.
  maybePlayKnightBeforeRoll(player) {
    if (player.isHuman && !this.autoplayInterval) return false;
    if (isRulesBot(player)) return false; // v0.87 Simple: the Knight is rule 3 of its turn
    const strat = this._aiStrat(player).devCards;
    if (strat === "none") return false;
    if (!this.canPlayDevelopmentCard(player, "knight")) return false;
    const robberOnUs = this.geometry.hexes[this.robberHexId].nodes.some(
      (nodeId) => this.geometry.nodes[nodeId].owner === player.id,
    );
    const progress = player.devCards.monopoly + player.devCards.yearOfPlenty + player.devCards.roadBuilding > 0;
    const kr = !robberOnUs && strat === "strategic" && !progress ? this._aiKnightReason(player) : null;
    if (!robberOnUs && kr == null) return false;
    const why = this._aiRec() ? `${robberOnUs ? "The robber blocks its own tile" : kr} (before rolling)` : null;
    const played = this.playDevelopmentCard(player, "knight");
    if (played && why) this._aiNoteDev(player, "knight", why);
    if (played) {
      this.recomputeScores();
      this.checkForWinner(player);
    }
    return played;
  }

  shouldPlayMonopoly(player) {
    const strat = this._aiStrat(player).devCards;
    const pick = this._aiMonopolyPick(player);
    if (pick.count < 2) return false;
    if (strat === "strategic") {
      // Strategic: fire when the estimated haul covers what it is short of, or is big
      if (pick.short > 0 && pick.count >= pick.short && pick.value >= 2) return true;
      return pick.value >= 3.5;
    }
    return pick.value >= 2.5;
  }

  shouldPlayYearOfPlenty(player) {
    const picks = this.chooseYearOfPlentyResources(player);
    if (picks.length < 2) return false;
    if (this._aiStrat(player).devCards !== "strategic") return true;
    // Strategic: play when the two cards let it build now or bring its plan clearly closer
    const plan = this._aiPlan(player);
    const goal = plan.goals[0];
    if (!goal) return true;
    const after = copyResources(player.resources);
    picks.forEach((r) => { after[r] += 1; });
    if (hasResources(after, this._aiStepCost(goal))) return true;
    return this._aiEta(goal.cost, player.resources, plan.incTurn, null) - this._aiEta(goal.cost, after, plan.incTurn, null) >= 1.5;
  }

  shouldPlayRoadBuilding(player) {
    if (this.sea) return !!this.sea.aiFreePiece(player); // ⚓
    if (this._aiStrat(player).devCards !== "strategic") return this.chooseStrategicRoadEdge(player, true) != null;
    // Strategic: save it for roads the plan actually needs (toward a spot, or Longest road)
    const planned = this._aiPlan(player).goals.find((g) => g.edge != null);
    return !!planned && this.canBuildRoad(player, planned.edge, { free: true });
  }

  tryBuildSettlement(player, nodeId = null) {
    if (!hasResources(player.resources, COSTS.settlement)) return false;
    const candidates = nodeId != null
      ? (this.canBuildSettlement(player, nodeId, false) ? [{ nodeId, score: this.getNodeProductionScore(nodeId, player) }] : [])
      : this.getBuildableSettlementNodes(player);
    if (!candidates.length) return false;
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (!this.placeSettlement(player, best.nodeId, false)) return false;
    this.payToBank(player, COSTS.settlement);
    this.emit({ type: "built", seat: player.id, piece: "settlement", at: best.nodeId, how: "paid" });
    if (this.sea) this._seaOnSettlement(player, best.nodeId); // ⚓ +2 for a new island
    this._aiLog(player, `Chose settlement at node ${best.nodeId} (score ${best.score.toFixed(2)}, ${candidates.length} options)`);
    this.recomputeScores();
    this.checkForWinner(player);
    return true;
  }

  tryBuildCity(player, target = null) {
    if (!hasResources(player.resources, COSTS.city)) return false;
    const nodeId = target ?? this.getBestCityTarget(player);
    if (nodeId == null) return false;
    if (!this.placeCity(player, nodeId, false)) return false;
    this.payToBank(player, COSTS.city);
    this.emit({ type: "built", seat: player.id, piece: "city", at: nodeId, how: "paid" });
    this._aiLog(player, `Upgraded node ${nodeId} — highest dice probability settlement`);
    this.recomputeScores();
    this.checkForWinner(player);
    return true;
  }

  tryBuildRoad(player) {
    if (!hasResources(player.resources, COSTS.road)) return false;
    // Don't build roads if we should save resources for a settlement
    const canAffordSettlement = hasResources(player.resources, COSTS.settlement);
    const hasBuildableSpot = this.getBuildableSettlementNodes(player).length > 0;
    if (canAffordSettlement && hasBuildableSpot) return false; // Build settlement instead
    // Don't build more than 2 roads ahead without a settlement target
    const strat = player.strategy?.expansion || "medium";
    if (strat !== "complex") {
      const target = this.selectRoadExpansionTarget(player, strat);
      if (target == null && player.roads.size >= player.settlements.size * 3) return false;
    }
    const edgeId = this.chooseStrategicRoadEdge(player, false);
    if (edgeId == null) return false;
    if (!this.placeRoad(player, edgeId, { free: false })) return false;
    this.payToBank(player, COSTS.road);
    this.emit({ type: "built", seat: player.id, piece: "road", at: edgeId, how: "paid" });
    this._aiLog(player, `Expansion strategy: ${player.strategy?.expansion || "medium"}`);
    this.recomputeScores();
    this.checkForWinner(player);
    return true;
  }

  // Bank/port trade toward the bot's current goal (see _aiBankTradeToward)
  tryTradeForGoal(player) {
    const plan = this._aiPlan(player);
    return plan.goals.length ? this._aiBankTradeToward(player, plan, plan.goals[0]) : false;
  }

  // ── AI planner ──────────────────────────────────────────────────────
  // Every bot keeps a ranked list of candidate builds ("goals"): a city, its best few settlement
  // spots (with the roads needed to reach them), a development card and, for complex expansion,
  // a Longest road grab. Each goal has a value (VP + production it adds, converted to VP over the
  // turns that are likely left) and an ETA (expected turns until affordable from income, plus bank
  // and port trades). Goals are ranked by value per turn: value / (ETA + 1).

  _aiStrat(player) {
    return player?.strategy ? { ...DEFAULT_AI_STRATEGY, ...player.strategy } : DEFAULT_AI_STRATEGY;
  }

  // Expected cards per roll by resource (the robber's tile produces nothing)
  _aiIncome(player) {
    const inc = makeEmptyResources();
    const add = (nodeId, amount) => this.geometry.nodes[nodeId].adjacentHexes.forEach((hexId) => {
      const hex = this.geometry.hexes[hexId];
      if (!hex.number || hex.resource === "desert" || hexId === this.robberHexId) return;
      inc[prodRes(hex, inc)] += (DICE_WEIGHT[hex.number] / 36) * amount;
    });
    player.settlements.forEach((n) => add(n, 1));
    player.cities.forEach((n) => add(n, 2));
    return inc;
  }

  // Cards per roll a building at this node adds; resources we barely produce count extra
  _aiNodeProd(nodeId, inc) {
    let v = 0;
    this.geometry.nodes[nodeId].adjacentHexes.forEach((hexId) => {
      const hex = this.geometry.hexes[hexId];
      if (!hex.number || hex.resource === "desert") return;
      const res = prodRes(hex, inc);
      const w = inc[res] < 0.03 ? 1.35 : inc[res] < 0.1 ? 1.15 : 1;
      v += (DICE_WEIGHT[hex.number] / 36) * w * (hexId === this.robberHexId ? 0.6 : 1);
    });
    return v;
  }

  // Expected turns until `cost` is affordable from `hand` with income `inc` (cards per turn).
  // With `rates` the bot may also trade surplus at those bank/port rates; each card bought that way
  // adds a small penalty. Without `rates`: income only.
  _aiEta(cost, hand, inc, rates) {
    const MAX = 30;
    let def = 0;
    let tNo = 0;
    for (const r of RESOURCES) {
      const need = (cost[r] || 0) - hand[r];
      if (need > 0) {
        def += need;
        tNo = Math.max(tNo, inc[r] > 1e-6 ? need / inc[r] : MAX);
      }
    }
    if (def <= 0) return 0;
    tNo = Math.min(MAX, tNo);
    if (!rates) return tNo;
    let capNow = 0;
    for (const r of RESOURCES) {
      const spare = hand[r] - (cost[r] || 0);
      if (spare > 0) capNow += Math.floor(spare / rates[r]);
    }
    if (capNow >= def) return 0.3 * def;
    // eng-130 speed: gap(t) without a [d, c] array per call (same arithmetic in the same order)
    let gd = 0, gc = 0;
    const gap = (t) => {
      let d = 0;
      let c = 0;
      for (const r of RESOURCES) {
        const x = (cost[r] || 0) - hand[r] - inc[r] * t;
        if (x > 0) d += x;
        else c -= x / rates[r];
      }
      gd = d; gc = c;
    };
    gap(tNo);
    if (gd > gc) return tNo;
    let lo = 0;
    let hi = tNo;
    for (let i = 0; i < 10; i += 1) {
      const mid = (lo + hi) / 2;
      gap(mid);
      if (gd <= gc) hi = mid;
      else lo = mid;
    }
    gap(hi);
    const d = gd;
    return Math.min(tNo, hi + 0.3 * d);
  }

  // Cost of the next concrete action toward a goal (a road first when the spot is not reached yet)
  _aiStepCost(goal) {
    if (goal.via === "ship" && goal.dist > 0) return COSTS.ship; // ⚓ next ship toward a sea goal
    if (goal.type === "road" || (goal.type === "settlement" && goal.dist > 0)) return COSTS.road;
    return goal.type === "city" ? COSTS.city : goal.type === "dev" ? COSTS.development : COSTS.settlement;
  }

  // Road distances (0-1 BFS: own roads are free) from the bot's network to every node, plus the
  // first new road to build on that path.
  _aiRoadReach(player) {
    const nodes = this.geometry.nodes;
    const dist = new Array(nodes.length).fill(Infinity);
    const first = new Array(nodes.length).fill(null);
    // eng-130 speed: a typed deque in place of Array shift / unshift (same order, same result); the plain array if it ever overflows
    const net = this.getRoadNetworkNodes(player);
    const cap = 16 * (nodes.length + this.geometry.edges.length) + 64;
    const queue = this._rrBuf && this._rrBuf.length === cap ? this._rrBuf : (this._rrBuf = new Int32Array(cap));
    let head = cap >> 1, tail = head;
    net.forEach((n) => { dist[n] = 0; queue[tail++] = n; });
    const seaK = this.sea ? this.sea._seaStatic() : null;
    while (head < tail) {
      if (head <= 0 || tail >= cap) return this._aiRoadReachArr(player);
      const u = queue[head++];
      const node = nodes[u];
      if (node.owner != null && node.owner !== player.id) continue; // can't build past an opponent's town
      for (const edgeId of node.edgeIds) {
        const edge = this.geometry.edges[edgeId];
        if (edge.owner != null && edge.owner !== player.id) continue;
        if (seaK && (edge.ship || seaK.seaE[edgeId])) continue; // ⚓ roads: land and coast only
        const v = edge.nodes[0] === u ? edge.nodes[1] : edge.nodes[0];
        const w = edge.owner === player.id ? 0 : 1;
        if (dist[u] + w >= dist[v]) continue;
        dist[v] = dist[u] + w;
        first[v] = w ? (first[u] ?? edgeId) : first[u];
        if (w) queue[tail++] = v;
        else queue[--head] = v;
      }
    }
    return { dist, first };
  }

  /** The original _aiRoadReach (Array deque): the overflow fallback of the fast one. */
  _aiRoadReachArr(player) {
    const nodes = this.geometry.nodes;
    const dist = new Array(nodes.length).fill(Infinity);
    const first = new Array(nodes.length).fill(null);
    const queue = [];
    this.getRoadNetworkNodes(player).forEach((n) => { dist[n] = 0; queue.push(n); });
    while (queue.length) {
      const u = queue.shift();
      const node = nodes[u];
      if (node.owner != null && node.owner !== player.id) continue;
      for (const edgeId of node.edgeIds) {
        const edge = this.geometry.edges[edgeId];
        if (edge.owner != null && edge.owner !== player.id) continue;
        if (this.sea && (edge.ship || this.sea.edgeKind(edgeId) === "sea")) continue;
        const v = edge.nodes[0] === u ? edge.nodes[1] : edge.nodes[0];
        const w = edge.owner === player.id ? 0 : 1;
        if (dist[u] + w >= dist[v]) continue;
        dist[v] = dist[u] + w;
        first[v] = w ? (first[u] ?? edgeId) : first[u];
        if (w) queue.push(v);
        else queue.unshift(v);
      }
    }
    return { dist, first };
  }

  // A buildable road that makes our longest road longer (null if none)
  _aiRoadExtendEdge(player) {
    let best = null;
    let bestLen = player.longestRoadLength;
    this.geometry.edges.forEach((edge) => {
      if (!this.canBuildRoad(player, edge.id, { free: true })) return;
      edge.owner = player.id;
      player.roads.add(edge.id);
      const len = this.computeLongestRoadLength(player);
      edge.owner = null;
      player.roads.delete(edge.id);
      if (len > bestLen) { bestLen = len; best = edge.id; }
    });
    return best;
  }

  _aiDevValue(player, strat, W) {
    let v = W.devCard;
    if (strat.devCards === "strategic") {
      v += W.devStrategic;
      const holder = this.largestArmyHolder;
      const mine = player.knightsPlayed + player.devCards.knight + player.newDevCards.knight;
      if (holder !== player.id) {
        const need = (holder != null ? this.players[holder].knightsPlayed + 1 : 3) - mine;
        v += need <= 2 ? 0.6 : need <= 3 ? 0.25 : 0;
      } else {
        const rival = Math.max(...this.players.filter((p) => p.id !== player.id).map((p) => p.knightsPlayed));
        if (rival >= player.knightsPlayed - 1) v += 0.35;
      }
      if (this.winPoints - player.victoryPoints <= 2) v += 0.2; // a VP card could win it
    }
    return v;
  }

  _aiPlan(player) {
    // eng-130 speed, only inside a search's rollout (src/master/sim.js sets _planMemo, a fresh one per rollout): the plan is asked
    // again on an unchanged position about one call in three (a partner's verdict on each offer, the next step after a trade that
    // fell through). Within one rollout pieces only grow, so piece counts + hands + robber / pirate / ships + awards + deck size
    // + the strategy object pin the position the plan reads.
    const M = this._planMemo;
    if (!M) return this._aiPlan0(player);
    const k = this._planKey(player), m = M[player.id];
    if (m && m.k === k && m.s === player.strategy) return m.plan;
    const plan = this._aiPlan0(player);
    M[player.id] = { k, s: player.strategy, plan };
    return plan;
  }

  _planKey(player) {
    const r = player.resources, d = player.devCards, n = player.newDevCards;
    let k = `${r.wood},${r.brick},${r.sheep},${r.wheat},${r.ore}|${d.knight},${d.roadBuilding},${d.yearOfPlenty},${d.monopoly},${n.knight}|${this.robberHexId}|${this.devDeck.length}|${this.longestRoadHolder}|${this.largestArmyHolder}`;
    for (const q of this.players) {
      k += `|${q.settlements.size},${q.cities.size},${q.roads.size},${q.publicVictoryPoints},${q.victoryPoints},${q.knightsPlayed},${q.longestRoadLength}`;
      if (q.ships) { k += ":"; for (const e of q.ships) k += e + ","; }
    }
    if (this.sea) k += `|${this.sea.pirateHexId}`;
    return k;
  }

  _aiPlan0(player) {
    const strat = this._aiStrat(player);
    const W = aiPlanWeights(strat.w);
    const kPort = strat.w?.port ?? 1;
    const R = this.players.length; // rolls per round
    const inc = this._aiIncome(player);
    const incTurn = makeEmptyResources();
    RESOURCES.forEach((r) => { incTurn[r] = inc[r] * R; });
    let rates = null;
    if (strat.trading !== "none") {
      rates = {};
      RESOURCES.forEach((r) => { rates[r] = this.getPlayerTradeRate(player, r); });
    }
    // Turns likely left: advanced awareness reads the race (production matters less near the end)
    let tLeft = W.turnsLeft;
    if (strat.awareness === "advanced") {
      const leader = Math.max(...this.players.filter((p) => p.id !== player.id).map((p) => p.publicVictoryPoints));
      const left = Math.min(this.winPoints - player.victoryPoints, this.winPoints - leader);
      tLeft = clamp(left * 2.2, 2, 16);
    }
    const prodVP = (prod) => prod * R * tLeft * W.prodVPPerCard;
    const goals = [];
    const add = (g) => {
      g.value = g.vp + prodVP(g.prod || 0) + (player.victoryPoints + g.vp >= this.winPoints ? 6 : 0);
      // value split for analysis mode: VP, production (at the default horizon), horizon shift, win bonus
      const base = (g.prod || 0) * R * W.turnsLeft * W.prodVPPerCard;
      g.parts = { vp: g.vp, prod: base, horizon: prodVP(g.prod || 0) - base, win: player.victoryPoints + g.vp >= this.winPoints ? 6 : 0 };
      goals.push(g);
    };
    // City on the best-producing settlement
    if (this.piecesLeft(player, "city") > 0 && player.settlements.size) {
      let best = null;
      player.settlements.forEach((nodeId) => {
        const prod = this._aiNodeProd(nodeId, inc);
        if (!best || prod > best.prod) best = { nodeId, prod };
      });
      add({ type: "city", label: "City", cost: COSTS.city, vp: 1, prod: best.prod, nodeId: best.nodeId });
    }
    // ⚓ Seafarers: coastal spots reached by ships (new islands score their +2)
    if (this.sea) this.sea.addSeaGoals(player, { add, inc, strat, profile: this.getResourceIncomeProfile(player), roadReach: this._aiRoadReach(player) });
    // Settlement spots in reach (a few best by the placement level's own judgement)
    const roadsLeft = this.piecesLeft(player, "road");
    let lastSpots = null; // every spot in reach with its ranking score (analysis mode shows them)
    if (this.piecesLeft(player, "settlement") > 0) {
      const reach = this._aiRoadReach(player);
      const maxD = Math.min(strat.expansion === "complex" ? 4 : 3, roadsLeft);
      const profile = this.getResourceIncomeProfile(player);
      const pen = W.roadPenalty[strat.expansion] ?? W.roadPenalty.medium;
      const spots = [];
      this.geometry.nodes.forEach((node) => {
        const d = reach.dist[node.id];
        if (!(d <= maxD) || node.structure != null) return;
        if (node.neighbors.some((n) => this.geometry.nodes[n].structure != null)) return;
        if (d > 0 && reach.first[node.id] == null) return;
        let h = this.getNodeProductionScore(node.id, player, profile) - d * pen;
        // complex expansion values reachable ports; v0.87: only when the placement level doesn't already
        // (medium / complex placement score ports inside getNodeProductionScore: counted once)
        if (strat.expansion === "complex" && strat.placement === "simple") {
          node.ports.forEach((type) => { h += (type === "any" ? 0.3 : profile[type] >= 0.12 ? 0.8 : 0) * kPort; });
        }
        spots.push({ nodeId: node.id, d, h });
      });
      spots.sort((a, b) => b.h - a.h);
      lastSpots = spots;
      spots.slice(0, strat.expansion === "simple" ? 1 : 3).forEach(({ nodeId, d }) => {
        const cost = { ...COSTS.settlement };
        cost.wood += d;
        cost.brick += d;
        let prod = this._aiNodeProd(nodeId, inc);
        this.geometry.nodes[nodeId].ports.forEach((type) => { prod += (type === "any" ? 0.03 : inc[type] > 0.1 ? 0.05 : 0) * kPort; });
        add({ type: "settlement", label: d ? `Settlement (+${d} road${d > 1 ? "s" : ""})` : "Settlement",
          cost, vp: 1, prod, nodeId, dist: d, edge: d ? reach.first[nodeId] : null });
      });
    }
    // Development card
    if (strat.devCards !== "none" && this.devDeck.length > 0) {
      add({ type: "dev", label: "Development card", cost: COSTS.development, vp: this._aiDevValue(player, strat, W), prod: 0 });
    }
    // Longest road grab (complex expansion): 1-2 roads away from taking the 2 VP
    if (strat.expansion === "complex" && roadsLeft > 0 && this.longestRoadHolder !== player.id) {
      const holder = this.longestRoadHolder;
      const k = (holder != null ? this.players[holder].longestRoadLength + 1 : 5) - player.longestRoadLength;
      if (k >= 1 && k <= 2 && roadsLeft >= k) {
        const edge = this._aiRoadExtendEdge(player);
        const nearWin = holder != null && this.players[holder].publicVictoryPoints >= this.winPoints - 3;
        if (edge != null) add({ type: "road", label: "Longest road", cost: { wood: k, brick: k }, vp: 2 + (nearWin && strat.awareness === "advanced" ? 1 : 0), prod: 0, edge });
      }
    }
    const plan = { strat, inc, incTurn, rates, goals, R, W, spots: lastSpots };
    goals.forEach((g) => {
      g.eta = this._aiEta(g.cost, player.resources, incTurn, rates);
      g.score = g.value / (g.eta + W.etaOffset);
    });
    if (strat.expansion === "simple") {
      // Simple: chase whatever is fewest cards away (settlement, city, card)
      const order = { settlement: 0, city: 1, road: 2, dev: 3 };
      const missing = (g) => RESOURCES.reduce((a, r) => a + Math.max(0, (g.cost[r] || 0) - player.resources[r]), 0);
      goals.sort((a, b) => missing(a) - missing(b) || order[a.type] - order[b.type]);
    } else {
      goals.sort((a, b) => b.score - a.score);
    }
    return plan;
  }

  _aiBestScore(plan, hand) {
    let best = 0;
    plan.goals.forEach((g) => {
      best = Math.max(best, g.value / (this._aiEta(g.cost, hand, plan.incTurn, plan.rates) + plan.W.etaOffset));
    });
    return best;
  }

  // How much a hand is worth to the plan (best goal counts most); used to pick discards
  _aiKeepValue(plan, hand) {
    const scores = plan.goals.map((g) => g.value / (this._aiEta(g.cost, hand, plan.incTurn, plan.rates) + plan.W.etaOffset)).sort((a, b) => b - a);
    return (scores[0] || 0) + 0.35 * (scores[1] || 0) + 0.15 * (scores[2] || 0);
  }

  // Bank/port trades that make `cost` affordable right now, spending only cards beyond it
  // (cheapest rate first, sparing the next build's cards). Null if impossible.
  _aiTradesToComplete(hand, cost, rates, spare = {}) {
    const h = copyResources(hand);
    const bank = copyResources(this.bank);
    const trades = [];
    for (let guard = 0; guard < 6; guard += 1) {
      const short = RESOURCES.filter((r) => (cost[r] || 0) > h[r]);
      if (!short.length) return trades;
      const want = short.filter((r) => bank[r] > 0).sort((a, b) => (cost[b] - h[b]) - (cost[a] - h[a]))[0];
      if (!want) return null;
      const donors = RESOURCES.filter((r) => r !== want && h[r] - (cost[r] || 0) >= rates[r])
        .sort((a, b) => rates[a] - rates[b] || (spare[a] || 0) - (spare[b] || 0) || h[b] - h[a]);
      if (!donors.length) return null;
      const d = donors[0];
      h[d] -= rates[d];
      bank[d] += rates[d];
      h[want] += 1;
      bank[want] -= 1;
      trades.push([d, want]);
    }
    return null;
  }

  // Trade with the bank (or ports) toward a goal, protecting the goal's own cards:
  //  1. a set of trades that lets it take the next step right now, if waiting would take >= 1 turn;
  //  2. (balanced/aggressive) one trade that brings the whole goal >= 1 turn closer.
  // Holding more cards than the discard limit lowers both bars (a 7 would cost half the hand).
  _aiBankTradeToward(player, plan, goal) {
    const t = this._aiBankTradePick(player, plan, goal);
    if (!t.trades) return false;
    if (t.kind === "complete") {
      let done = 0;
      for (const [give, get] of t.trades) {
        this._aiLog(player, `Bank trade toward ${goal.label}: ${give} → ${get} (${plan.rates[give]}:1)`);
        if (this.performBankTrade(player, give, get)) done += 1;
        else break;
      }
      return done > 0;
    }
    const [[give, get]] = t.trades;
    this._aiLog(player, `Bank trade toward ${goal.label}: ${give} → ${get} (saves ${t.gain.toFixed(1)} turns)`);
    return this.performBankTrade(player, give, get);
  }

  // The bank/port trade(s) _aiBankTradeToward would make now, read-only (the AI Lab's decision tree shows
  // it): { kind: "complete" | "one", trades: [[give, get], ...], gain, stepWait } or { trades: null, why }.
  _aiBankTradePick(player, plan, goal) {
    if (!plan.rates) return { trades: null, why: "doesn't trade" };
    const hand = copyResources(player.resources);
    const over = this._aiOverLimit(player);
    const next = plan.goals.find((g) => g !== goal)?.cost || {};
    const step = this._aiStepCost(goal);
    const stepWait = this._aiEta(step, hand, plan.incTurn, null);
    if (stepWait >= 1 || (over && stepWait > 0)) {
      const trades = this._aiTradesToComplete(hand, step, plan.rates, next);
      if (trades && trades.length) return { kind: "complete", trades, stepWait };
    }
    if (plan.strat.trading === "conservative") return { trades: null, why: stepWait === 0 ? "not needed" : "no trade pays the next step" };
    const cost = goal.cost;
    const wait = this._aiEta(cost, hand, plan.incTurn, null);
    if (wait === 0) return { trades: null, why: "not needed" };
    let best = null;
    RESOURCES.forEach((give) => {
      const rate = plan.rates[give];
      if (hand[give] - (cost[give] || 0) < rate) return;
      RESOURCES.forEach((get) => {
        if (get === give || this.bank[get] < 1 || (cost[get] || 0) <= hand[get]) return;
        const h2 = copyResources(hand);
        h2[give] -= rate;
        h2[get] += 1;
        const gain = wait - this._aiEta(cost, h2, plan.incTurn, null);
        const v = gain - ((next[give] || 0) > h2[give] ? 0.3 : 0);
        if (!best || v > best.v) best = { give, get, gain, v };
      });
    });
    if (best && (best.gain >= 1 || (over && best.gain > 0))) return { kind: "one", trades: [[best.give, best.get]], gain: best.gain, stepWait };
    return { trades: null, why: best ? `best trade saves only ${best.gain.toFixed(1)} turns` : "no spare cards to trade", stepWait };
  }

  // Holding more cards than the discard limit: a 7 would cost half the hand
  _aiOverLimit(player) {
    return sumResources(player.resources) > this._discardLimit();
  }

  _aiTryGoal(player, goal) {
    switch (goal.type) {
      case "city": return this.tryBuildCity(player, goal.nodeId);
      case "settlement": return goal.dist > 0 ? (goal.via === "ship" ? this.sea.aiBuildShip(player, goal.edge) : this._aiBuildRoad(player, goal.edge)) : this.tryBuildSettlement(player, goal.nodeId); // ⚓ via ship
      case "road": return this._aiBuildRoad(player, goal.edge);
      case "dev": return this.devDeck.length > 0 && hasResources(player.resources, COSTS.development) && this.buyDevelopmentCard(player);
      default: return false;
    }
  }

  // One planned action: build the top goal (or its next road), else trade toward it, else a side
  // build that doesn't delay it (any useful build when holding more cards than the discard limit).
  _aiPlannedStep(player) {
    const plan = this._aiPlan(player);
    // analysis mode: the plan as the bot sees it now, noted once the step is taken
    const snap = this._aiRec() ? this._aiPlanSnap(player, plan) : null;
    if (snap) snap.steps = this._aiStepsNow("build", player); // v0.87 Step through (analysis on only)
    const done = (goal, act) => { if (snap) this._aiNotePlan(player, snap, goal, act); return true; };
    if (this.sea && this.sea.aiMoveStep(player, plan)) return done(null, "ship"); // ⚓ a free ship move toward a target
    const [goal, ...rest] = plan.goals;
    if (!goal) return false;
    if (hasResources(player.resources, this._aiStepCost(goal)) && this._aiTryGoal(player, goal)) return done(goal, "build");
    if (this._aiBankTradeToward(player, plan, goal)) return done(goal, "bank");
    const over = this._aiOverLimit(player);
    for (const side of rest) {
      const step = this._aiStepCost(side);
      if (!hasResources(player.resources, step)) continue;
      const after = copyResources(player.resources);
      payCost(after, step);
      const delay = this._aiEta(goal.cost, after, plan.incTurn, plan.rates) - goal.eta;
      if ((delay <= plan.W.sideBuildDelay || over) && this._aiTryGoal(player, side)) return done(side, "side");
    }
    return false;
  }

  // ── Public card tracking ──
  // What any player at the table could know about each hand: production, builds, bank trades,
  // discards, Monopoly and bot trades are public; a stolen card is not (spread by the victim's
  // estimate). Estimates are reconciled to the public hand sizes, so they never read hidden cards.
  _aiTrk() {
    if (this._aiCardTrack?.players === this.players) return this._aiCardTrack;
    const est = this.players.map((p) => this._aiSpread(p, sumResources(p.resources), makeEmptyResources()));
    this._aiCardTrack = { players: this.players, est, lb: this.players.map(() => makeEmptyResources()) };
    return this._aiCardTrack;
  }

  // v2.00 The certain part of the public tracker: lb[seat][r] is a whole-number floor on what a seat holds, built only from public events
  // (payouts, builds, bank trades, discards, Monopoly, trades) and from the steals the single human was part of. The estimate (est) is a
  // probability spread and can be fractional; this is what the "Steal from..." picker shows. A tracker rebuilt without it starts at zero (all "?").
  _aiLb(seat) { const t = this._aiTrk(); return (t.lb ||= this.players.map(() => makeEmptyResources()))[seat]; }

  _aiLbNote(player, delta, sign) {
    if (!player || !this.players?.includes(player)) return;
    const lb = this._aiLb(player.id);
    RESOURCES.forEach((r) => { if (delta[r]) lb[r] = Math.max(0, lb[r] + sign * delta[r]); });
  }

  /** A steal: the card is hidden from the others (worst case: it was any kind the victim is sure to hold); the one human in the game
   *  sees it when they are the thief or the victim (`res`). */
  _aiLbSteal(victim, thief, res = null) {
    if (!this.players.includes(victim) || !this.players.includes(thief)) return;
    const v = this._aiLb(victim.id), t = this._aiLb(thief.id);
    if (res) { v[res] = Math.max(0, v[res] - 1); t[res] += 1; return; }
    RESOURCES.forEach((r) => { v[r] = Math.max(0, v[r] - 1); });
  }

  /** What the human seat can know of `player`'s hand: { known: {res: n} (certain, never more than the real hand), unknown: k }; known + unknown = hand size. */
  _publicHand(player) {
    const total = sumResources(player.resources);
    const lb = this._aiLb(player.id), known = {};
    let sum = 0;
    RESOURCES.forEach((r) => { known[r] = Math.max(0, Math.min(lb[r], player.resources[r])); sum += known[r]; }); // never above the real hand (a missed event cannot over-claim)
    if (sum > total) { RESOURCES.forEach((r) => { known[r] = 0; }); sum = 0; }
    return { known, unknown: total - sum };
  }

  // Add n unknown cards to an estimate, split by the player's (public) production profile
  _aiSpread(player, n, into) {
    if (n <= 0) return into;
    const inc = this.geometry ? this._aiIncome(player) : makeEmptyResources();
    const total = sumResources(inc);
    RESOURCES.forEach((r) => { into[r] += n * (total > 0 ? inc[r] / total : 0.2); });
    return into;
  }

  _aiTrkNote(player, delta, sign) {
    if (this.__noTrk) return; // the bot host (bots/probe.js): the planner's probe has noted this move already
    if (!player || !this.players?.includes(player)) return;
    const e = this._aiTrk().est[player.id];
    RESOURCES.forEach((r) => { if (delta[r]) e[r] = Math.max(0, e[r] + sign * delta[r]); });
    this._aiLbNote(player, delta, sign);
  }

  _aiTrkSteal(victim, thief, res = null) {
    const humans = this.players.filter((p) => p.isHuman);
    this._aiLbSteal(victim, thief, !this.hotseat && humans.length === 1 && (humans[0] === victim || humans[0] === thief) ? res : null);
    const est = this._aiEstimate(victim);
    const n = sumResources(est);
    if (n <= 0) return;
    const t = this._aiTrk().est[thief.id];
    RESOURCES.forEach((r) => { const share = est[r] / n; est[r] = Math.max(0, est[r] - share); t[r] += share; });
  }

  _aiTrkMonopoly(player, resource, collected) {
    const trk = this._aiTrk();
    this.players.forEach((p) => { if (p.id !== player.id) trk.est[p.id][resource] = 0; });
    trk.est[player.id][resource] += collected;
    this.players.forEach((p) => { if (p.id !== player.id) this._aiLb(p.id)[resource] = 0; });
    this._aiLb(player.id)[resource] += collected;
  }

  // Estimated hand of a player, reconciled to their public card count
  _aiEstimate(player) {
    const e = this._aiTrk().est[player.id];
    const total = sumResources(player.resources);
    const sum = sumResources(e);
    if (sum > total + 1e-9) {
      const k = sum > 0 ? total / sum : 0;
      RESOURCES.forEach((r) => { e[r] *= k; });
    } else if (sum < total - 1e-9) {
      this._aiSpread(player, total - sum, e);
    }
    return e;
  }

  _aiBuildRoad(player, edgeId) {
    if (edgeId == null || !this.canBuildRoad(player, edgeId, { free: false })) return false;
    if (!this.placeRoad(player, edgeId, { free: false })) return false;
    this.payToBank(player, COSTS.road);
    this.emit({ type: "built", seat: player.id, piece: "road", at: edgeId, how: "paid" });
    this.recomputeScores();
    this.checkForWinner(player);
    return true;
  }

  getResourceIncomeProfile(player) {
    const income = makeEmptyResources();
    [...player.settlements, ...player.cities].forEach((nodeId) => {
      const node = this.geometry.nodes[nodeId];
      const amount = node.structure === "city" ? 2 : 1;
      node.adjacentHexes.forEach((hexId) => {
        const hex = this.geometry.hexes[hexId];
        if (!hex.number || hex.resource === "desert") return;
        income[prodRes(hex, income)] += (DICE_WEIGHT[hex.number] / 36) * amount;
      });
    });
    return income;
  }

  // `parts` (optional, analysis only): receives the score split by AI dimension. It never changes the score.
  // `parts.terms` (optional, AI Lab decision tree): receives the same score split by term (num, scarcity,
  // variety, port, sets, magnet, contest) with the lab weight that scales each one.
  getNodeProductionScore(nodeId, player, incomeProfile = null, parts = null) {
    const node = this.geometry.nodes[nodeId];
    const P = parts || {};
    const put = (k, v) => { if (parts) P[k] = (P[k] || 0) + v; };
    const T = parts?.terms || null;
    const term = (k, v) => { if (T) T[k] = (T[k] || 0) + v; };
    const w = aiW(player);
    const kNum = w.num ?? 1, kVar = w.variety ?? 1, kScar = w.scarcity ?? 1, kPort = w.port ?? 1;
    if (node.structure != null) return Number.NEGATIVE_INFINITY;
    if (node.neighbors.some((neighborId) => this.geometry.nodes[neighborId].structure != null)) {
      return Number.NEGATIVE_INFINITY;
    }

    const strat = player.strategy?.placement || "medium";

    // ── Simple: pure dice probability ──
    if (strat === "simple") {
      let score = 0;
      node.adjacentHexes.forEach((hexId) => {
        const hex = this.geometry.hexes[hexId];
        if (hex.resource === "desert" || !hex.number) return;
        score += (DICE_WEIGHT[hex.number] / 6) * kNum;
        put("placement", (DICE_WEIGHT[hex.number] / 6) * kNum);
        term("num", (DICE_WEIGHT[hex.number] / 6) * kNum);
      });
      return score;
    }

    // ── Medium (default): scarcity + diversity + ports + contested spots ──
    const income = incomeProfile || this.getResourceIncomeProfile(player);
    const resourceSeen = new Set();
    const here0 = makeEmptyResources();
    let score = 0;
    node.adjacentHexes.forEach((hexId) => {
      const hex = this.geometry.hexes[hexId];
      if (hex.resource === "desert" || !hex.number) return;
      const res = prodRes(hex, income);
      here0[res] += DICE_WEIGHT[hex.number] / 36;
      // v0.87: scarcity discriminates: full bonus (x1.6) for a resource it doesn't produce yet, none from
      // ~0.22 cards per roll up (it used to be x1.4-1.6 for almost everything: income never neared 0.85)
      const scarcityWeight = 1 + Math.max(0, 1 - income[res] / 0.22) * 0.6 * kScar;
      score += (DICE_WEIGHT[hex.number] / 6) * scarcityWeight * kNum;
      put("placement", (DICE_WEIGHT[hex.number] / 6) * scarcityWeight * kNum);
      term("num", (DICE_WEIGHT[hex.number] / 6) * kNum);
      term("scarcity", (DICE_WEIGHT[hex.number] / 6) * (scarcityWeight - 1) * kNum);
      resourceSeen.add(res);
    });
    score += resourceSeen.size * 0.42 * kVar;
    put("placement", resourceSeen.size * 0.42 * kVar);
    term("variety", resourceSeen.size * 0.42 * kVar);

    const ports = node.ports;
    if (ports.includes("any")) { score += 0.4 * kPort; put("trading", 0.4 * kPort); term("port", 0.4 * kPort); }
    // a matching 2:1 harbour: its resource is (or with this spot will be) produced at >= 0.12 cards per roll
    // (v0.87: was > 0.5, which no income ever reaches)
    const port2 = ports.some((type) => type !== "any" && income[type] + here0[type] >= 0.12);
    if (port2) { score += 0.4 * kPort; put("trading", 0.4 * kPort); term("port", 0.4 * kPort); }

    // v0.87 contest: an opponent's road already ends at this spot, so they are heading for it: taking it
    // first also denies them (replaces a "blocking" term that could never fire: a spot next to a
    // building is not buildable at all)
    let blockValue = 0;
    const rivals = new Set();
    node.edgeIds.forEach((edgeId) => { const o = this.geometry.edges[edgeId].owner; if (o != null && o !== player.id) rivals.add(o); });
    blockValue = rivals.size * 0.3;
    score += blockValue;
    put("awareness", blockValue);
    term("contest", blockValue);

    // ── Complex: board-wide scarcity, resource sets, matching 2:1 ports, robber magnets ──
    if (strat === "complex") {
      const boardW = this._aiBoardScarcity();
      const here = makeEmptyResources();
      node.adjacentHexes.forEach((hexId) => {
        const hex = this.geometry.hexes[hexId];
        if (hex.resource === "desert" || !hex.number) return;
        const res = prodRes(hex, income);
        here[res] += DICE_WEIGHT[hex.number] / 36;
        score += (DICE_WEIGHT[hex.number] / 6) * ((boardW[res] ?? 1) - 1) * kScar;
        put("placement", (DICE_WEIGHT[hex.number] / 6) * ((boardW[res] ?? 1) - 1) * kScar);
        term("scarcity", (DICE_WEIGHT[hex.number] / 6) * ((boardW[res] ?? 1) - 1) * kScar);
        if (income[res] < 0.05) { score += 0.35 * kScar; put("placement", 0.35 * kScar); term("scarcity", 0.35 * kScar); } // a resource we don't produce yet
      });
      const has = (r) => income[r] + here[r] > 0.02;
      if (has("ore") && has("wheat") && (here.ore > 0 || here.wheat > 0)) { score += 0.35; put("expansion", 0.35); term("sets", 0.35); }  // city set
      if (has("wood") && has("brick") && (here.wood > 0 || here.brick > 0)) { score += 0.3; put("expansion", 0.3); term("sets", 0.3); } // road set
      // 2:1 port for a resource we (will) produce well
      ports.forEach((type) => {
        // (v0.87: 0.8 in all, the medium level's 0.4 included)
        const v = (port2 ? 0.4 : 0.8) * kPort;
        if (type !== "any" && income[type] + here[type] >= 0.12) { score += v; put("trading", v); term("port", v); }
      });
      // Slight penalty for 6/8 hexes (robber targets)
      node.adjacentHexes.forEach((hexId) => {
        const hex = this.geometry.hexes[hexId];
        // v0.87: a real (if modest) penalty: 0.1 per 6/8 tile (was 0.05, too small to change a pick)
        if (hex.number === 6 || hex.number === 8) { const m = 0.1 * DICE_WEIGHT[hex.number] / 5; score -= m; put("awareness", -m); term("magnet", -m); }
      });
    }

    return score;
  }

  // Per-resource weight from how much of it the board produces (rare resources are worth more)
  _aiBoardScarcity() {
    if (this._aiBoardW?.geometry === this.geometry) return this._aiBoardW.w;
    const pips = makeEmptyResources();
    this.geometry.hexes.forEach((hex) => { if (hex.number && RESOURCES.includes(hex.resource)) pips[hex.resource] += DICE_WEIGHT[hex.number]; });
    const avg = sumResources(pips) / RESOURCES.length;
    const w = makeEmptyResources();
    RESOURCES.forEach((r) => { w[r] = clamp(avg / Math.max(1, pips[r]), 0.8, 1.5); });
    this._aiBoardW = { geometry: this.geometry, w };
    return w;
  }

  // Every set-up spot the bot considers, with its score (node order). The pick is the first best one.
  _aiSetupCandidates(player) {
    const out = [];
    this.geometry.nodes.forEach((node) => {
      if (this.sea && !this.canBuildSettlement(player, node.id, true)) return; // ⚓ set-up: main island only
      const score = this.getNodeProductionScore(node.id, player);
      if (!Number.isFinite(score)) return;
      out.push({ id: node.id, score });
    });
    return out;
  }

  getBestInitialSettlementNode(player) {
    if (isRulesBot(player)) return this._rulesSetupSpot(player)?.id ?? null; // v0.87 Simple: most pips
    let bestNodeId = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    this._aiSetupCandidates(player).forEach(({ id, score }) => {
      if (score > bestScore) {
        bestScore = score;
        bestNodeId = id;
      }
    });
    return bestNodeId;
  }

  getBestRoadFromNode(player, nodeId, out = null) {
    if (isRulesBot(player)) return this._rulesSetupRoad(player, nodeId, out);
    const node = this.geometry.nodes[nodeId];
    let bestEdge = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    let fallbackEdge = null;
    node.edgeIds.forEach((edgeId) => {
      const edge = this.geometry.edges[edgeId];
      if (edge.owner != null) return;
      if (fallbackEdge == null) fallbackEdge = edgeId;
      const other = edge.nodes[0] === nodeId ? edge.nodes[1] : edge.nodes[0];
      if (this.geometry.nodes[other].structure != null) return;
      // The adjacent node is never buildable (distance rule), so score the best
      // settlement spot one step further out along this road
      let score = Number.NEGATIVE_INFINITY;
      this.geometry.nodes[other].neighbors.forEach((nextId) => {
        if (nextId === nodeId) return;
        score = Math.max(score, this.getNodeProductionScore(nextId, player));
      });
      if (out) out.push({ id: edgeId, score });
      if (score > bestScore) {
        bestScore = score;
        bestEdge = edgeId;
      }
    });
    return bestEdge ?? fallbackEdge;
  }

  getBuildableSettlementNodes(player) {
    const result = [];
    this.geometry.nodes.forEach((node) => {
      if (!this.canBuildSettlement(player, node.id, false)) return;
      result.push({ nodeId: node.id, score: this.getNodeProductionScore(node.id, player) });
    });
    return result;
  }

  getBestCityTarget(player) {
    let best = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    player.settlements.forEach((nodeId) => {
      let score = 0;
      this.geometry.nodes[nodeId].adjacentHexes.forEach((hexId) => {
        const hex = this.geometry.hexes[hexId];
        if (!hex.number || hex.resource === "desert") return;
        score += DICE_WEIGHT[hex.number] / 6;
      });
      if (score > bestScore) {
        bestScore = score;
        best = nodeId;
      }
    });
    return best;
  }

  chooseStrategicRoadEdge(player, freeBuild) {
    const strat = player.strategy?.expansion || "medium";

    // Simple: just pick best adjacent edge
    if (strat === "simple") {
      return this.getFallbackRoad(player, freeBuild);
    }

    // Medium + Complex: follow the build plan (road toward the planned spot / Longest road)
    const planned = this._aiPlan(player).goals.find((g) => g.edge != null);
    if (planned && this.canBuildRoad(player, planned.edge, { free: freeBuild })) return planned.edge;

    // Complex: check if we should chase longest road
    if (strat === "complex") {
      const lrEdge = this._longestRoadChaseEdge(player, freeBuild);
      if (lrEdge != null) return lrEdge;
    }

    // Medium + Complex: pathfind to best expansion target
    const targetNode = this.selectRoadExpansionTarget(player, strat);
    if (targetNode != null) {
      const path = this.pathToNode(player, targetNode);
      if (path && path.length) {
        const candidate = path[0];
        if (this.canBuildRoad(player, candidate, { free: freeBuild })) return candidate;
      }
    }
    return this.getFallbackRoad(player, freeBuild);
  }

  _longestRoadChaseEdge(player, freeBuild) {
    // If we're within 2 of longest road holder, or no holder yet, try to extend
    const holderLen = this.longestRoadHolder != null ? this.players[this.longestRoadHolder].longestRoadLength : 4;
    if (player.longestRoadLength >= holderLen - 2 || this.longestRoadHolder === player.id) {
      // Find edge that extends our longest road
      let bestEdge = null;
      let bestLen = player.longestRoadLength;
      this.geometry.edges.forEach((edge) => {
        if (!this.canBuildRoad(player, edge.id, { free: freeBuild })) return;
        // Simulate: would this road increase our longest road?
        const connected = edge.nodes.some(nid =>
          this.geometry.nodes[nid].edgeIds.some(eid => this.geometry.edges[eid].owner === player.id)
        );
        if (connected) {
          // Heuristic: edges extending from endpoints of current network are better
          const endpoints = edge.nodes.filter(nid => {
            const n = this.geometry.nodes[nid];
            return n.owner == null || n.owner === player.id;
          });
          if (endpoints.length > 0) {
            const extScore = bestLen + 1;
            if (extScore > bestLen) {
              bestLen = extScore;
              bestEdge = edge.id;
            }
          }
        }
      });
      if (bestEdge != null && player.longestRoadLength >= holderLen - 1) return bestEdge;
    }
    return null;
  }

  selectRoadExpansionTarget(player, strat) {
    const w = aiW(player);
    const pathPenalty = (strat === "complex" ? 0.3 : 0.45) * (w.road ?? 1);
    let bestNode = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    this.geometry.nodes.forEach((node) => {
      if (node.structure != null) return;
      if (node.neighbors.some((neighborId) => this.geometry.nodes[neighborId].structure != null)) return;
      const path = this.pathToNode(player, node.id);
      if (!path || !path.length) return;
      // Complex: also consider ports we don't have
      let portBonus = 0;
      if (strat === "complex" && node.ports.length > 0 && (player.strategy?.placement || "medium") === "simple") { // v0.87: once (see _aiPlan)
        const income = this.getResourceIncomeProfile(player);
        node.ports.forEach(type => {
          if (type !== "any" && income[type] >= 0.12) portBonus += 0.8 * (w.port ?? 1);
          else if (type === "any") portBonus += 0.3 * (w.port ?? 1);
        });
      }
      const score = this.getNodeProductionScore(node.id, player) + portBonus - path.length * pathPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestNode = node.id;
      }
    });
    return bestNode;
  }

  pathToNode(player, targetNodeId) {
    const startNodes = this.getRoadNetworkNodes(player);
    if (!startNodes.length) return null;
    const visited = new Set(startNodes);
    const queue = startNodes.map((nodeId) => ({ nodeId, newEdges: [] }));

    while (queue.length) {
      const current = queue.shift();
      if (current.nodeId === targetNodeId) return current.newEdges;
      for (const edgeId of this.geometry.nodes[current.nodeId].edgeIds) {
        const edge = this.geometry.edges[edgeId];
        if (edge.owner != null && edge.owner !== player.id) continue;
        if (this.sea && (edge.ship || this.sea.edgeKind(edgeId) === "sea")) continue; // ⚓ roads: land and coast only
        const next = edge.nodes[0] === current.nodeId ? edge.nodes[1] : edge.nodes[0];
        if (visited.has(next)) continue;
        const nextNode = this.geometry.nodes[next];
        if (nextNode.owner != null && nextNode.owner !== player.id && next !== targetNodeId) continue;
        visited.add(next);
        queue.push({
          nodeId: next,
          newEdges: edge.owner == null ? [...current.newEdges, edgeId] : current.newEdges,
        });
      }
    }
    return null;
  }

  getRoadNetworkNodes(player) {
    const nodes = new Set();
    player.roads.forEach((edgeId) => {
      const edge = this.geometry.edges[edgeId];
      nodes.add(edge.nodes[0]);
      nodes.add(edge.nodes[1]);
    });
    player.settlements.forEach((nodeId) => nodes.add(nodeId));
    player.cities.forEach((nodeId) => nodes.add(nodeId));
    return [...nodes];
  }

  getFallbackRoad(player, freeBuild) {
    const candidates = [];
    this.geometry.edges.forEach((edge) => {
      if (!this.canBuildRoad(player, edge.id, { free: freeBuild })) return;
      const [a, b] = edge.nodes;
      const score = Math.max(this.getNodeProductionScore(a, player), this.getNodeProductionScore(b, player));
      candidates.push({ edgeId: edge.id, score });
    });
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].edgeId;
  }

  computeLongestRoadLength(player) {
    if (this.sea) return this.sea.tradeRouteLength(player); // ⚓ Longest trade route: roads + ships
    if (!player.roads.size) return 0;
    // eng-130 speed: the answer depends only on the road edges and on which of their end nodes a rival holds; memoised on exactly
    // that (the bots' searches recompute every player's road after every build, ~20 % of their time)
    const E = this.geometry.edges, N = this.geometry.nodes, pid = player.id;
    let key = "";
    for (const id of player.roads) {
      const en = E[id].nodes, o0 = N[en[0]].owner, o1 = N[en[1]].owner;
      key += id + (o0 != null && o0 !== pid ? "a" : "") + (o1 != null && o1 !== pid ? "b" : "") + ",";
    }
    if (this._lrGeo !== this.geometry) { this._lrMemo = new Map(); this._lrGeo = this.geometry; } // a new board: new node / edge layout
    const memo = this._lrMemo;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const len = this._longestRoadDfs(player);
    if (memo.size > 50000) memo.clear();
    memo.set(key, len);
    return len;
  }

  _longestRoadDfs(player) {
    const playerEdgeIds = [...player.roads];
    const incident = new Map();
    playerEdgeIds.forEach((edgeId) => {
      const edge = this.geometry.edges[edgeId];
      edge.nodes.forEach((nodeId) => {
        if (!incident.has(nodeId)) incident.set(nodeId, []);
        incident.get(nodeId).push(edgeId);
      });
    });

    const blocked = (nodeId) => {
      const owner = this.geometry.nodes[nodeId].owner;
      return owner != null && owner !== player.id;
    };

    const dfs = (nodeId, usedEdges) => {
      if (usedEdges.size > 0 && blocked(nodeId)) return 0;
      let best = 0;
      const options = incident.get(nodeId) || [];
      options.forEach((edgeId) => {
        if (usedEdges.has(edgeId)) return;
        usedEdges.add(edgeId);
        const edge = this.geometry.edges[edgeId];
        const next = edge.nodes[0] === nodeId ? edge.nodes[1] : edge.nodes[0];
        best = Math.max(best, 1 + dfs(next, usedEdges));
        usedEdges.delete(edgeId);
      });
      return best;
    };

    let longest = 0;
    incident.forEach((_, nodeId) => {
      longest = Math.max(longest, dfs(nodeId, new Set()));
    });
    return longest;
  }

  recomputeScores() {
    this.players.forEach((player) => {
      player.longestRoadLength = this.computeLongestRoadLength(player);
    });
    const prevLR = this.longestRoadHolder, prevLA = this.largestArmyHolder;
    this.updateLongestRoadHolder();
    this.updateLargestArmyHolder();
    // v0.73: the journal says when an award moves (it only showed as a small badge before)
    if (this.players.length && !this._loadingState) {
      this._announceAward("longestRoad", prevLR, this.longestRoadHolder);
      this._announceAward("largestArmy", prevLA, this.largestArmyHolder);
    }

    this.players.forEach((player, idx) => {
      const base = player.settlements.size + player.cities.size * 2 + player.devVictoryPoints + (this.sea ? this.sea.bonusVP(player) : 0); // ⚓ +2 per new island
      const roadBonus = this.longestRoadHolder === idx ? 2 : 0;
      const armyBonus = this.largestArmyHolder === idx ? 2 : 0;
      player.victoryPoints = base + roadBonus + armyBonus;
      // What opponents can see: hidden Victory Point cards excluded
      player.publicVictoryPoints = player.victoryPoints - player.devVictoryPoints;
    });
  }

  /** An award changed hands (the journal says so; before v0.73 it only showed as a small badge). */
  _announceAward(award, prev, now) {
    if (prev === now) return;
    this.emit({ type: "award", award, seat: now, prev });
  }

  // VP shown to the human: full total for their own seat, public total for everyone else.
  displayVictoryPoints(player) {
    return this._seesPrivate(player) ? player.victoryPoints : player.publicVictoryPoints;
  }

  updateLongestRoadHolder() {
    const lengths = this.players.map((p) => p.longestRoadLength);
    const maxLength = Math.max(...lengths);
    if (maxLength < 5) {
      this.longestRoadHolder = null;
      return;
    }
    const leaders = lengths.flatMap((length, idx) => (length === maxLength ? [idx] : []));
    if (leaders.length === 1) {
      this.longestRoadHolder = leaders[0];
      return;
    }
    if (this.longestRoadHolder != null && leaders.includes(this.longestRoadHolder)) return;
    this.longestRoadHolder = null;
  }

  updateLargestArmyHolder() {
    const sizes = this.players.map((p) => p.knightsPlayed);
    const maxSize = Math.max(...sizes);
    if (maxSize < 3) {
      this.largestArmyHolder = null;
      return;
    }
    const leaders = sizes.flatMap((size, idx) => (size === maxSize ? [idx] : []));
    if (leaders.length === 1) {
      this.largestArmyHolder = leaders[0];
      return;
    }
    if (this.largestArmyHolder != null && leaders.includes(this.largestArmyHolder)) return;
    this.largestArmyHolder = null;
  }

  checkForWinner(player) {
    // You can only win on your own turn (uses the full total incl. hidden VP cards);
    // in Rush there are no turns, so anyone wins the moment they reach the target
    if (this.winner || this.setupPhase) return false;
    if (this.phase === "sbp") return false; // building between turns never wins: only on your own turn
    if (!this.isRush() && player !== this.currentPlayer) return false;
    if (player.victoryPoints >= this.winPoints) {
      this.winner = player;
      this.phase = "game_over";
      this.emit({ type: "won", seat: player.id, points: player.victoryPoints });
      this.stopAutoplay();
      if (this.rush) this._stopRushTimers();
      this.saveToStorage();
      this.showGameOverOverlay();
      return true;
    }
    return false;
  }

  endTurn() {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    this.host.setTimeout(() => this._palCalmTick(), 0); // v1.04 proposal: Auto · time of day switches between turns
    if (this.winner) return;
    const player = this.currentPlayer;
    this.emit({ type: "turnEnded", seat: player.id, turn: this.turn });
    DEV_CARD_TYPES.forEach((type) => {
      player.devCards[type] += player.newDevCards[type];
      player.newDevCards[type] = 0;
    });

    this.pendingAction = null;
    this.confirmBuild = null;
    this._dropUndo();
    this.devPlayed = null;
    this.trayMode = null;
    this.currentTurnPlayedDevCard = false;
    this.freeRoadsRemaining = 0;
    this.lastRoll = null;
    this.sea?.onNewTurn(); // ⚓ ship move + "built this turn" reset
    // Invalidate any trade confirm/accept buttons left over from this turn
    this.turnSerial += 1;
    this._uiTurnEnded(); // the page: last turn's trade hint and proposal result go
    this.tradeLocked = false;

    // 5–6 players: the others may build first (Special Building Phase, src/six.js); it ends in _advanceTurn()
    if (this._sbpBegin(player)) return;
    this._advanceTurn();
  }

  /** Pass the dice to the next player (after the Special Building Phase, if any). */
  _advanceTurn() {
    this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
    // A new round starts when play returns to the first player in setup order
    if (this.currentPlayerIndex === (this.setupQueue?.[0] ?? 0)) this.turn += 1;
    this.phase = "pre_roll";
    // A player who already has 10 VP (e.g. after an opponent's road was cut) wins at turn start
    this.checkForWinner(this.currentPlayer);

    if (this.turn > TURN_LIMIT && !this.winner) {
      const leader = this.players.reduce((best, current) =>
        current.victoryPoints > best.victoryPoints ? current : best,
      );
      this.winner = leader;
      this.phase = "game_over";
      this.emit({ type: "turnLimit", seat: leader.id });
      this.stopAutoplay();
      this.showGameOverOverlay();
    }
    this.saveToStorage();
    this.render();
  }

  /**
   * Pause between bot moves in ms. The whole slider maps linearly, right = faster:
   * bot turns 2300 ms (Slow) … 280 ms (Fast); "Watch bots play" turns 3000 … 500 ms.
   * The default (93) is about twice as fast as the old 72: ~425 ms per bot move.
   */
  botStepMs(kind = "bot") {
    const min = Number(this.speedRange?.min ?? 0), max = Number(this.speedRange?.max ?? 100);
    const v = Number(this.speedRange?.value);
    const t = Number.isFinite(v) && max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0.93;
    const [slow, fast] = kind === "autoplay" ? [3000, 500] : [2300, 280];
    return Math.round(slow - t * (slow - fast));
  }

  /** v1.99: the bot speed slider is on Fast / "Snel" (a bot move every 450 ms or quicker): the waits around a bot turn shrink (not at Normal and slower). */
  _botsFast() { return this.botStepMs() <= 450; }

  /** "Bots: Intermediate" for the in-game menu header ("" when no bots). */
  _botLevelLabel() {
    const names = [...new Set(this.players.filter((q) => !q.isHuman && q.strategy).map((q) => {
      const k = q.personality && AI_PRESET_INFO[q.personality] ? q.personality : presetForStrategy(q.strategy);
      return AI_PRESET_INFO[k]?.label || "Custom";
    }))];
    return names.length ? `Bots: ${names.join(", ")}` : "";
  }

  _syncSpeedLabel() {
    if (!this.speedRange) return;
    const ms = this.botStepMs();
    const word = ms >= 1900 ? "Slow" : ms >= 1300 ? "Relaxed" : ms >= 750 ? "Normal" : "Fast";
    this.speedRange.setAttribute("aria-valuetext", `${word} (${(ms / 1000).toFixed(1)} s per bot move)`);
  }

  startAutoplay() {
    if (this.winner) return;
    this._releaseOnboarding();
    this.stopAiTurnLoop();
    const delay = this.botStepMs("autoplay");
    this.autoplayInterval = this.host.setInterval(this._guard(() => {
      this.autoPlayCurrentTurn();
      this.render();
    }), delay);
    this._uiAutoplay(true);
    // Rush: the human seat joins the bot ticks while autoplay runs
    if (this.rush && !this.setupPhase) {
      const human = this._me();
      if (human) this._scheduleBotTick(human, 500);
    }
    // Setup waiting on the human's settlement: let autoplay place it (rolling waits for setup to finish)
    if (this.setupPhase && this.setupAction === "settlement") {
      this.setupAction = null;
      this.confirmBuild = null;
      this.processSetupQueue();
    }
  }

  stopAutoplay() {
    if (!this.autoplayInterval) return;
    this.host.clearInterval(this.autoplayInterval);
    this.autoplayInterval = null;
    this._uiAutoplay(false);
  }

  stopAiTurnLoop() {
    if (!this.aiTurnTimeout) return;
    this.host.clearTimeout(this.aiTurnTimeout);
    this.aiTurnTimeout = null;
  }

  scheduleAiTurnsUntilHuman() {
    if (this.winner || this.autoplayInterval || this.setupPhase || this.isRush()) return;
    if (this.currentPlayer.isHuman) return;
    if (this.aiTurnTimeout) return;

    const cadence = this.botStepMs();
    const step = this._guard(() => {
      this.aiTurnTimeout = null;
      if (this.winner || this.autoplayInterval || this.setupPhase || this.currentPlayer.isHuman || this._aiDiceAnimating) {
        if (this.currentPlayer.isHuman && !this.winner) this.sfx.yourTurn();
        this.render();
        return;
      }
      this.autoPlayCurrentTurn();
      // If dice is animating, don't schedule next step — the animation callback handles it
      if (this._aiDiceAnimating) return;
      this.render();
      if (!this.winner && !this.autoplayInterval && !this.currentPlayer.isHuman) {
        this.aiTurnTimeout = this.host.setTimeout(step, cadence);
      }
    });
    this.aiTurnTimeout = this.host.setTimeout(step, this._botsFast() ? 250 : 500); // v1.99 Fast: the beat before the first bot of a round 500 -> 250 ms
  }

  // ══ Rush mode ═══════════════════════════════════════════════════════
  // No turns: after the snake setup everyone builds, trades and plays dev cards at any time.
  // The dice roll automatically every N seconds (or as soon as every player votes Ready).
  // The game only pauses on a 7: discards, then the robber is moved by players in a fixed
  // rotating order. All timers go through _later(), so reset/new game cancels them.

  // Whether a seat is driven by the bot loop (the human seat too while autoplay runs)
  _rushIsBot(player) {
    return !player.isHuman || !!this.autoplayInterval;
  }

  _startRush(saved = null) {
    const n = this.players.length;
    this.rush = {
      rollNo: 0,
      remainingMs: this.settings.rushInterval * 1000,
      clockMs: 0,
      ready: [],
      robberOrder: this.setupQueue.slice(0, n),
      robberIdx: 0,
      paused: false,
      seven: null, // { stage: "discard"|"robber", discards: [{ playerId, count }], moverId, leftMs }
      offers: [],  // bot trade offers to the human, a queue (front = the open card): { id, fromId, give, want, armed, expiresAt }
      offeredBy: [], // v0.86: bots that made you an offer this roll interval (one each)
      declined: [],  // v0.86: deals you declined this roll interval (never offered again before the next roll)
      ...(saved || {}),
    };
    this.rush.offers = (this.rush.offers || []).filter((o) => this.players[o.fromId]);
    this.rush.offeredBy = this.rush.offeredBy || [];
    this.rush.declined = this.rush.declined || [];
    this._offerSeq = this.rush.offers.reduce((m, o) => Math.max(m, o.id), 0);
    const human = this._me();
    this.currentPlayerIndex = human ? human.id : 0; // the human may act at any time
    this.turn = this.rush.rollNo;
    this.phase = this.rush.seven ? "seven" : "main";
    this.rush.paused = !!this.rush.seven;
    this._botTicks = new Map();
    this._readyAtWall = human && this.rush.ready.includes(human.id) ? performance.now() : null; // resumed while Ready: roll soon
    if (!saved) this.emit({ type: "rushStarted", interval: this.settings.rushInterval });
    // The live feed is part of the Rush HUD on wide screens
    this._uiRushStarted();
    this._rushLastTs = performance.now();
    this._later(() => this._rushLoop(), 200);
    this.players.forEach((p, i) => {
      if (this._rushIsBot(p)) this._scheduleBotTick(p, 900 + i * 700 + Math.random() * 600);
    });
    if (this.rush.seven) this._rushRunSevenStage();
    this.saveToStorage();
    this.render();
  }

  _stopRushTimers() {
    // Loop and bot ticks stop themselves once a winner exists; drop pending offers
    if (this.rush) this.rush.offers = [];
    this._renderRushOffers();
  }

  _scheduleBotTick(player, delay) {
    if (!this._botTicks) this._botTicks = new Map();
    if (this._botTicks.has(player.id)) return;
    const id = this._later(() => {
      this._botTicks.delete(player.id);
      this._rushBotTick(player);
    }, delay);
    this._botTicks.set(player.id, id);
  }

  // Master clock: counts down to the next roll, runs 7-pause deadlines, expires offers.
  _rushLoop() {
    const r = this.rush;
    if (!r || this.winner) return;
    this._later(() => this._rushLoop(), 200);
    const now = performance.now();
    const dt = Math.min(1000, now - (this._rushLastTs || now));
    this._rushLastTs = now;
    // Everything freezes while the tab is hidden or the new-game screen is open
    if (this.host.hidden() || this.uiPaused || this._aiHeld()) return; // analysis mode Pause freezes Rush too
    this._rushSaveMs = (this._rushSaveMs || 0) + dt;
    if (this._rushSaveMs >= 3000) {
      this._rushSaveMs = 0;
      this.saveToStorage();
    }
    const choice = this._rushChoiceOpen();
    if (!choice) r.choiceMs = 0;
    const held = this._trayIsHeld(); // v2.00.6 a finger on a victim button holds the robber clock (as a finger on an offer holds its clock)
    if (choice) {
      // v1.95: the table waits while you make the choice a development card asks for (dice, bots and offers stand still),
      // for at most RUSH_CHOICE_MAX_MS; then the card is given back (or the robber placed for you) and the game goes on
      if (!held) r.choiceMs = (r.choiceMs || 0) + dt;
      if (r.choiceMs >= RUSH_CHOICE_MAX_MS) this._rushChoiceExpire();
    } else if (!r.paused) {
      r.clockMs += dt;
      r.remainingMs -= dt;
      const allReady = this.players.every((p) => r.ready.includes(p.id));
      // v0.93: once you are Ready the bots get RUSH_READY_CAP_MS to finish (they tick fast meanwhile), then the dice roll
      const capped = this._rushHumanReady() && this._readyAtWall != null && now - this._readyAtWall >= RUSH_READY_CAP_MS;
      if (r.remainingMs <= 0 || allReady || capped) {
        this._rushRoll();
        return;
      }
    } else if (r.seven && Number.isFinite(r.seven.leftMs)) {
      if (!held) r.seven.leftMs -= dt;
      if (r.seven.leftMs <= 0) this._rushSevenTimeout();
    }
    this._updateTrayCountdown();
    // v0.93: a finger on the open card holds its clock (reading it never runs it out)
    if (this._offerHeld && r.offers[0]?.armed && !r.paused) r.offers[0].expiresAt += dt;
    // only the open card's clock runs (offers waiting behind it start theirs when they come up)
    if (r.offers.some((o) => o.armed && o.expiresAt <= r.clockMs)) {
      r.offers = r.offers.filter((o) => !(o.armed && o.expiresAt <= r.clockMs));
      this._renderRushOffers();
    }
    this._renderRushHud();
    this._updateOfferTimers();
  }

  /**
   * v1.95: the human is in the middle of a development card's choice: Monopoly / Year of Plenty pick, the free roads of Road Building,
   * a Knight's robber move. Fair rule: in Rush the whole table (dice clock, bots, offers) waits for it, at most RUSH_CHOICE_MAX_MS.
   */
  _rushChoiceOpen() {
    const r = this.rush, me = this._me();
    if (!r || !me || r.paused || this.winner || this.setupPhase || this.autoplayInterval) return false;
    if (r.choiceMs >= RUSH_CHOICE_MAX_MS) return false;
    return !!(this.devPick || this.freeRoadsRemaining > 0 || (this.devPlayed && (this.pendingAction === "robber" || this.robberVictimOptions?.length)));
  }

  /**
   * v2.00.6 The human has picked a tile for the robber, or is choosing whom to rob: the clock never runs out under their finger.
   * The 7's robber clock (30 s from the 7) is topped up to RUSH_ROBBER_PICK_SECONDS; a Knight's choice hold gets the same room.
   * Only a top-up: a longer clock is left alone, and nothing here can end the wait earlier.
   */
  _rushPickExtend() {
    const r = this.rush;
    if (!r) return;
    const keep = RUSH_ROBBER_PICK_SECONDS * 1000;
    if (r.seven?.stage === "robber" && Number.isFinite(r.seven.leftMs) && this._isInteractive(this.players[r.seven.moverId])) r.seven.leftMs = Math.max(r.seven.leftMs, keep);
    else if (this._rushChoiceOpen() && (r.choiceMs || 0) > RUSH_CHOICE_MAX_MS - keep) r.choiceMs = RUSH_CHOICE_MAX_MS - keep;
    this._updateTrayCountdown();
  }

  /** Milliseconds the human has left for the robber / steal choice in Rush, or null (classic, a bot's 7, nothing to choose). */
  _robberLeftMs() {
    const r = this.rush;
    if (!r || this.winner) return null;
    if (r.seven?.stage === "robber" && this._isInteractive(this.players[r.seven.moverId]) && Number.isFinite(r.seven.leftMs)) return Math.max(0, r.seven.leftMs);
    if (!r.paused && this._rushChoiceOpen()) return Math.max(0, RUSH_CHOICE_MAX_MS - (r.choiceMs || 0));
    return null;
  }

  /** The tray's own countdown (0:23) is written in place: the tray is never rebuilt for a clock tick. */
  _updateTrayCountdown() {
    const t = document.querySelector("#dockPicker .steal-t");
    if (!t) return;
    const ms = this._robberLeftMs();
    const txt = ms == null ? "" : `0:${String(Math.min(59, Math.ceil(ms / 1000))).padStart(2, "0")}`;
    if (t.textContent !== txt) t.textContent = txt;
    t.hidden = ms == null;
    t.classList.toggle("low", ms != null && ms <= 5000);
  }

  _trayIsHeld() { return !!this._trayDown && performance.now() - this._trayDown.t < 8000; }

  /** v2.00.6 Victim buttons act on pointerup (matched by the player they name, not by the DOM node): a tap whose button was redrawn
   *  between finger-down and finger-up still counts, and the click that follows is ignored. */
  _victimKeyAt(x, y, fallback) {
    const el = (Number.isFinite(x) && Number.isFinite(y) && document.elementFromPoint(x, y)) || fallback;
    const b = el?.closest?.("[data-victim],[data-steal]");
    return b ? (b.dataset.victim != null ? "v" : "s") + (b.dataset.victim ?? b.dataset.steal) : null;
  }

  _trayPtrDown(e) {
    const key = this._victimKeyAt(e.clientX, e.clientY, e.target);
    this._trayDown = key ? { key, x: e.clientX, y: e.clientY, t: performance.now() } : null;
  }

  _trayPtrUp(e) {
    const d = this._trayDown;
    this._trayEndHold();
    if (!d || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) return; // a drag, not a tap
    const key = this._victimKeyAt(e.clientX, e.clientY, e.target);
    if (key !== d.key) return;
    const b = document.querySelector(`#dockPicker [data-${key[0] === "v" ? "victim" : "steal"}="${key.slice(1)}"]`);
    if (!b || b.disabled) return;
    this._trayPtrAt = performance.now();
    this._onTrayClick({ target: b });
  }

  _trayPtrEnd() { this._trayEndHold(); }

  _trayEndHold() {
    if (!this._trayDown) return;
    this._trayDown = null;
    if (this._trayPending) { this._trayPending = false; this._renderTray(); } // a redraw that waited for the finger to lift
  }

  /** The choice took too long: the card goes back to the hand (nothing happened yet), else what is left is settled for you. */
  _rushChoiceExpire() {
    const me = this._me();
    this._flashPrompt("Time's up: card kept", 3200);
    if (this.devPlayed && this._cancelDevPlay()) return;
    this.devPick = null; this.devPlayed = null;
    // what is left of Road Building is let go: the human's `skipFree`, made by the host (flagged auto)
    if (!(me && this.freeRoadsRemaining > 0 && (this.pendingAction === "road" || !this.pendingAction) && this.api.dispatch({ actor: me.id, type: "skipFree" }, { auto: true }).ok)) {
      this.freeRoadsRemaining = 0;
      if (this.pendingAction === "road") this.pendingAction = null;
    }
    if (me && (this.pendingAction === "robber" || this.robberVictimOptions?.length)) this._rushAutoFinishHumanRobber(me);
    this._rushAfterAction(me);
  }

  _rushRoll() {
    const r = this.rush;
    if (!r || this.winner || r.paused) return;
    r.rollNo += 1;
    this.turn = r.rollNo;
    r.remainingMs = this.settings.rushInterval * 1000;
    r.ready = [];
    r.readyAt = null;
    this._readyAtWall = null;
    const res = this.rollDice();
    this.lastRoll = res.total;
    this.lastDice = { d1: res.d1, d2: res.d2 };
    this.lastRollPlayer = null;
    if (this.rollHistory[res.total] != null) this.rollHistory[res.total] += 1;
    this._stRoll(null, res.d1, res.d2);
    // New roll interval: last interval's purchases become playable, one dev card each again
    this.players.forEach((p) => {
      DEV_CARD_TYPES.forEach((t) => {
        p.devCards[t] += p.newDevCards[t];
        p.newDevCards[t] = 0;
      });
      p.rushDevPlayed = false;
      p.rushTradeTried = false;
    });
    r.offeredBy = []; // v0.86: a new roll interval: each bot may make you one offer again
    r.declined = [];
    if (this.sea) { // ⚓ a new roll interval: one ship move each again; an unpicked gold choice is made for you
      if (this.pendingAction === "moveShip") { this.pendingAction = null; this.sea.moveSel = null; }
      this.sea.onNewTurn();
      this.players.forEach((p) => { if (this.sea.goldFor(p.id)) this._goldAuto(p); });
    }
    this._palCalmTick(); // v1.04 proposal: in Rush, Auto · time of day switches on a roll
    this.emit({ type: "rolled", rush: true, rollNo: r.rollNo, total: res.total, d1: res.d1, d2: res.d2 });
    this._uiRushRolled(res.total); // the page: the dice flash; on a 7 the tumbling dice go under the 7-pause panel
    if (res.total === 7) {
      this._rushBeginSeven();
    } else {
      this.highlightRoll = { number: res.total, startTime: Date.now() };
      this.distributeResources(res.total);
    }
    this._rushAfterAction();
  }

  // ── The 7: discards, then the robber (game paused) ──
  _rushBeginSeven() {
    const r = this.rush;
    r.paused = true;
    this.phase = "seven";
    const human = this._me();
    // Drop half-finished human build selections; finish a robber move left from a Knight
    if (this.pendingAction && this.pendingAction !== "robber") this.pendingAction = null;
    if (this.confirmBuild?.type !== "robber") this.confirmBuild = null;
    this._dropUndo();
    this.trayMode = null;
    if (this.devPlayed?.type === "roadBuilding") { this.devPlayed = null; this.freeRoadsRemaining = 0; }
    if (this.devPick) { if (!this._cancelDevPlay()) this.devPick = null; } // a pick still open on a 7: the card goes back to the hand
    this.canvas.style.cursor = "grab";
    this.hideTradePanel();
    this.hideDevCardPicker();
    if (human) this._rushAutoFinishHumanRobber(human);
    const moverId = r.robberOrder[r.robberIdx % r.robberOrder.length];
    r.robberIdx += 1;
    const discards = [];
    this.players.forEach((p) => {
      const total = sumResources(p.resources);
      if (total <= this._discardLimit()) return;
      const count = Math.floor(total / 2);
      if (this._isInteractive(p)) {
        discards.push({ playerId: p.id, count });
      } else {
        this._autoDiscard(p, count);
        this.emit({ type: "discarded", seat: p.id, n: count });
      }
    });
    r.seven = { stage: discards.length ? "discard" : "robber", discards, moverId, leftMs: Infinity };
    this._rushRunSevenStage();
  }

  _rushRunSevenStage() {
    const r = this.rush;
    const seven = r?.seven;
    if (!seven || this.winner) return;
    if (seven.stage === "discard") {
      const item = seven.discards[0];
      if (!item) {
        seven.stage = "robber";
        this._rushRunSevenStage();
        return;
      }
      seven.leftMs = RUSH_DISCARD_SECONDS * 1000;
      this._showDiscardUI(this.players[item.playerId], item.count).then(this._guard(() => {
        if (this.rush?.seven !== seven) return;
        seven.discards.shift();
        this._rushRunSevenStage();
      }));
    } else {
      const mover = this.players[seven.moverId];
      if (this._isInteractive(mover)) {
        seven.leftMs = RUSH_ROBBER_SECONDS * 1000;
        if (this.pendingAction !== "robber" && !this.robberVictimOptions?.length) this.moveRobber(mover);
        this._rushWaitHumanRobber(seven);
      } else {
        seven.leftMs = Infinity;
        const place = (pick) => {
          if (this.rush?.seven !== seven) return;
          const hexId = pick ?? this.chooseRobberHex(mover);
          if (this._aiRec()) this._aiNoteRobber(mover, hexId);
          this.moveRobberAndSteal(mover, hexId);
          this._rushEndSeven();
        };
        // v1.17 a Master / Super Expert seat searches its tile (about 0.25 s, inside the usual pause)
        if (this._masterLive(mover)) this._later(() => { if (this.rush?.seven === seven) this._rushMasterHex(mover).then(this._guard(place)); }, 1100);
        else this._later(() => place(null), 1400);
      }
    }
    this.saveToStorage();
    this.render();
  }

  _rushWaitHumanRobber(seven) {
    this._later(() => {
      if (this.rush?.seven !== seven) return;
      if (this.pendingAction === "robber" || this.robberVictimOptions?.length) {
        this._rushWaitHumanRobber(seven);
        return;
      }
      this._rushEndSeven();
    }, 250);
  }

  // A 7-pause deadline ran out: random discard for the human, or auto-place the robber.
  _rushSevenTimeout() {
    const seven = this.rush.seven;
    seven.leftMs = Infinity;
    if (seven.stage === "discard" && this.pendingDiscard) {
      this._discardAuto(); // v0.81: the Suggest choice, with a toast
    } else if (seven.stage === "robber") {
      const human = this.players[seven.moverId];
      this.emit({ type: "note", key: "robberTimeUp" });
      this._rushAutoFinishHumanRobber(human);
    }
  }

  // Complete a human robber move (placement and/or victim choice) automatically.
  _rushAutoFinishHumanRobber(human) {
    // a tile is already chosen: finish that move
    const cb = this.confirmBuild?.type === "robber" ? this.confirmBuild : null;
    if (cb && this.pendingAction === "robber" && this._robberHexAllowed(cb.id, human)) {
      const victim = cb.victim ?? this._defaultRobberVictim(cb.id, human);
      if (!this._applyRobber(human, cb.id, victim, true)) this._commitRobber(human, cb.id, victim); // the engine holds no prompt for it: as before
    }
    if (this.confirmBuild?.type === "robber") this.confirmBuild = null;
    if (this.robberVictimOptions?.length) {
      const victim = this.robberVictimOptions[0];
      if (!this.api.dispatch({ actor: human.id, type: "steal", victim }, { auto: true }).ok) { // the engine holds no prompt for it: as before
        this.robberVictimOptions = [];
        if (this.victimPanel) this.victimPanel.style.display = "none";
        this.stealFromVictim(human, victim);
        this.robberContext = null;
      }
    }
    if (this.pendingAction === "robber") {
      const hexId = this.chooseRobberHex(human), vs = this._stealVictims(hexId, human);
      this._rvNoRec = true; // v1.96 moved this robber through moveRobberAndSteal, which the review recorder does not record for a person: the action path must not record it either
      let done; try { done = this._applyRobber(human, hexId, vs.length ? this._aiChooseVictim(human, vs) : null, true); } finally { this._rvNoRec = false; }
      if (!done) {
        this.pendingAction = null;
        this.robberContext = null;
        this.canvas.style.cursor = "grab";
        this.moveRobberAndSteal(human, hexId);
      }
    }
  }

  _rushEndSeven() {
    const r = this.rush;
    if (!r || !r.seven) return;
    r.seven = null;
    r.paused = false;
    this.phase = "main";
    r.remainingMs = this.settings.rushInterval * 1000;
    this._rushLastTs = performance.now();
    this._rushAfterAction();
  }

  // ── Bots ──
  _rushBotTick(player) {
    const r = this.rush;
    if (!r || this.winner || !this.players.includes(player)) return;
    if (!this._rushIsBot(player)) return; // human seat left autoplay
    if (this.host.hidden() || r.paused || this.uiPaused || this._aiHeld() || this._rushChoiceOpen()) { // v1.95: not while you choose
      this._scheduleBotTick(player, 600);
      return;
    }
    if (this._masterLive(player) && !this.setupPhase && this._rushMasterTick(player)) return; // v1.17 Master / Super Expert in Rush: a searched step
    const acted = this._rushBotAct(player);
    if (acted) {
      r.ready = r.ready.filter((id) => id !== player.id);
      this._rushAfterAction(player);
    } else if (!r.ready.includes(player.id)) {
      r.ready.push(player.id); // nothing useful to do: vote to roll now
      this._renderRushHud();
      this._lastScoreKey = null;
      this.renderScoreboard();
    }
    // v0.93: 1–2 s between a bot's moves (was 1.5–3.5 s); while you are Ready its last moves come back to back
    if (!this.winner) this._scheduleBotTick(player, this._rushHumanReady() ? RUSH_HURRY_TICK_MS : RUSH_TICK_MS[0] + Math.random() * (RUSH_TICK_MS[1] - RUSH_TICK_MS[0]));
  }

  /** v0.93: the human has voted Ready for this roll (bots hurry, the roll comes within RUSH_READY_CAP_MS). */
  _rushHumanReady() {
    const me = this._me();
    return !!(this.rush && me && !this.autoplayInterval && this.rush.ready.includes(me.id));
  }

  /** v0.93: you are Ready: every bot's next tick comes now (decisions unchanged, only sooner). */
  _rushHurryBots() {
    if (!this._botTicks) return;
    this.players.forEach((p, i) => {
      if (!this._rushIsBot(p)) return;
      const id = this._botTicks.get(p.id);
      if (id != null) { this.host.clearTimeout(id); this._timers.delete(id); this._botTicks.delete(p.id); }
      this._scheduleBotTick(p, 80 + i * 260); // staggered: each bot's piece lands on its own beat
    });
  }

  // One bot action per tick, using the Classic AI decision functions.
  _rushBotAct(player, tradeOnly = false) {
    if (!tradeOnly) {
      if (this.maybePlayBestDevCard(player)) return true;
      for (const fn of this._getActionPriority(player)) {
        if (fn()) return true;
      }
    }
    if (!player.rushTradeTried) {
      player.rushTradeTried = true;
      const result = this.aiTryPlayerTrade(player);
      if (result?.type === "done") return true;
      if (result?.type === "human") return this._rushOfferToHuman(result.fromPlayer, result.give, result.want);
    }
    return false;
  }

  // After any Rush action: scores, contested spots, win check for everyone, save and redraw.
  _rushAfterAction(actor = null) {
    const human = this._me();
    if (actor !== human) this._dropUndo(); // a roll or a bot move may build on what Undo would take back
    this.recomputeScores();
    if (this.confirmBuild && human && !this._confirmBuildStillValid(human)) {
      this.confirmBuild = null;
      this.emit({ type: "note", key: "spotTaken" });
    }
    const order = actor ? [actor, ...this.players.filter((p) => p !== actor)] : this.players;
    for (const p of order) {
      if (this.checkForWinner(p)) break;
    }
    this.saveToStorage();
    this.render();
  }

  _confirmBuildStillValid(player) {
    const cb = this.confirmBuild;
    if (!cb) return true;
    const S = this.api.spots(player.id);
    if (cb.type === "road" || cb.type === "ship" || cb.type === "settlement" || cb.type === "city") return !!S[cb.type]?.has(cb.id);
    return true;
  }

  _rushCanPlayDev(player, type) {
    if (this.winner || this.setupPhase || !this.rush || this.rush.paused || this.phase !== "main") return false;
    if (player.rushDevPlayed || !(player.devCards[type] > 0)) return false;
    if (this._isInteractive(player)
      && (this._robberInProgress() || this.freeRoadsRemaining > 0 || this.devPick)) return false;
    if (type === "yearOfPlenty" && sumResources(this.bank) === 0) return false;
    if (type === "roadBuilding" && !this._hasLegalRoad(player, true)) return false;
    return true;
  }

  /**
   * v0.93: Ready is one tap and final for this roll (no toggling back): open offers to you are dropped,
   * the bots finish their moves quickly and the dice roll within RUSH_READY_CAP_MS.
   */
  toggleRushReady() {
    const r = this.rush;
    const human = this._me();
    if (!r || !human || r.paused || this.winner || this.setupPhase || this.autoplayInterval) return;
    if (r.ready.includes(human.id) || this._rushChoiceOpen()) return;
    const res = this.api.act({ actor: human.id, type: "ready" });
    if (!res.ok) this._flashPrompt(this._say(res.reason));
  }

  /** Vote to roll now (UiEngine._do_ready). */
  _humanReadyNow(human) {
    const r = this.rush;
    r.ready.push(human.id);
    r.readyAt = r.clockMs;
    this._readyAtWall = performance.now();
    const rollNo = r.rollNo; // the cap runs on its own timer too (the 200 ms loop may come late on a busy phone)
    this._later(() => { if (this.rush === r && r.rollNo === rollNo && !r.paused && !this.winner && this._rushHumanReady()) this._rushRoll(); }, RUSH_READY_CAP_MS);
    if (r.offers.length) { r.offers = []; this._renderRushOffers(); }
    this._rushHurryBots();
    this.sfx.click();
    this._lastScoreKey = null;
    this.render();
  }

  // ── Bot trade offers to the human: non-blocking cards in the feed corner ──
  _rushOfferToHuman(fromPlayer, give, want) {
    const r = this.rush;
    if (!this._offerPossible(fromPlayer, give, want)) return false;
    if (this._rushHumanReady()) return false; // v0.93: you are Ready: no new offers before the roll
    // v0.86: one card at a time; offers made while it is open wait behind it ("+2 more"). At most one offer
    // per bot per roll interval, a deal you declined is not offered again before the next roll, and a bot
    // whose earlier offer still waits does not stack a second one
    r.offeredBy = r.offeredBy || [];
    r.declined = r.declined || [];
    if (r.offeredBy.includes(fromPlayer.id) || r.declined.includes(this._offerKey(fromPlayer.id, give, want))) return false;
    if (r.offers.some((o) => o.fromId === fromPlayer.id) || r.offers.length >= OFFER_QUEUE_MAX) return false;
    r.offeredBy.push(fromPlayer.id);
    this._offerSeq = (this._offerSeq || 0) + 1;
    r.offers.push({ id: this._offerSeq, fromId: fromPlayer.id, give: { ...give }, want: { ...want }, armed: false, expiresAt: null });
    this.emit({ type: "offered", seat: fromPlayer.id, give, want, style: "rush" });
    this._renderRushOffers();
    return true;
  }

  /** "2|0,0,0,1,0>1,0,0,0,0": who offers what for what (the declined-deal memory). */
  _offerKey(fromId, give, want) {
    return `${fromId}|${RESOURCES.map((x) => give[x] || 0).join(",")}>${RESOURCES.map((x) => want[x] || 0).join(",")}`;
  }

  /** The open (front) card's time starts when it comes up. */
  _armRushOffer() {
    const r = this.rush, o = r?.offers?.[0];
    if (o && !o.armed) { o.armed = true; o.expiresAt = r.clockMs + RUSH_OFFER_MS; }
  }

  /** A bot's Rush offer answered by the human: `respondTrade` (an accept that can no longer be paid is answered "no" and the old code logs it). */
  _answerRushOffer(offerId, yes) {
    const human = this._me(), o = this.rush?.offers.find((x) => x.id === offerId);
    if (!human || !o) { this._resolveRushOffer(offerId, yes); return; }
    const pay = yes && hasResources(human.resources, o.want) && hasResources(this.players[o.fromId].resources, o.give);
    const r = this.api.act({ actor: human.id, type: "respondTrade", offer: offerId, answer: pay ? "accept" : "reject" }, { rushOffer: { yes } });
    if (!r.ok) this._resolveRushOffer(offerId, yes); // a pick is open or the clock holds: the card still answers as it always did
  }

  _resolveRushOffer(offerId, accept) {
    const r = this.rush;
    if (!r) return;
    const offer = r.offers.find((o) => o.id === offerId);
    if (!offer) return;
    this._offerHeld = false;
    r.offers = r.offers.filter((o) => o.id !== offerId);
    const from = this.players[offer.fromId];
    const human = this._me();
    if (!accept) r.declined = [...(r.declined || []), this._offerKey(offer.fromId, offer.give, offer.want)];
    if (accept) {
      if (r.paused || this.winner || !hasResources(human.resources, offer.want) || !hasResources(from.resources, offer.give)) {
        this.emit({ type: "tradeAnswered", answer: "void", from: from.id });
      } else {
        this._stTrade(from, human, offer.give, offer.want);
        RESOURCES.forEach((res) => {
          human.resources[res] += offer.give[res] - offer.want[res];
          from.resources[res] += offer.want[res] - offer.give[res];
        });
        this._animateTradeCards(offer.want, offer.give, this._offerCardEl());
        this.emit({ type: "traded", seat: human.id, partner: from.id, gave: offer.want, got: offer.give, style: "rush" });
        this.pushToast(`Trade done: got ${resourceString(offer.give)} for ${resourceString(offer.want)}`, "important");
        this._rushAfterAction(human);
      }
    }
    this._renderRushOffers();
    this.render();
  }

  /** Can this offer still happen: you hold what the bot wants and the bot holds what it gives? */
  _offerPossible(fromPlayer, give, want, human = this._me()) {
    return !!(human && fromPlayer && hasResources(human.resources, want) && hasResources(fromPlayer.resources, give));
  }

  /** The visible offer card (source of the cards that fly into your hand when you accept). */
  _offerCardEl() {
    const el = this.rushOffersEl?.querySelector(".rush-offer:last-child");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { getBoundingClientRect: () => r };
  }

  /**
   * Bot trade offers to the human (Rush offers + a Classic incoming offer). Phones: one calm card
   * docked just above your hand; the board makes room for it (it never covers tiles), "+n" when
   * more wait. Offers you can no longer pay (or the bot can't) disappear on their own.
   */
  _renderRushOffers() {
    const el = this.rushOffersEl;
    if (!el) return;
    if (!el.__hold) { // v0.93: touching / holding the card pauses its countdown
      el.__hold = true;
      const on = (e) => { if (e.target.closest?.(".rush-offer")) { this._offerHeld = true; el.classList.add("held"); } };
      const off = () => { this._offerHeld = false; el.classList.remove("held"); };
      el.addEventListener("pointerdown", on);
      ["pointerup", "pointercancel", "pointerleave"].forEach((t) => el.addEventListener(t, off));
    }
    const pit = this.pendingIncomingTrade;
    if (this.rush?.offers?.length) {
      const keep = this.rush.offers.filter((o) => this._offerPossible(this.players[o.fromId], o.give, o.want));
      if (keep.length !== this.rush.offers.length) this.rush.offers = keep;
      this._armRushOffer();
    }
    let pitOk = !!pit && this._offerPossible(pit.fromPlayer, pit.give, pit.want, pit.to);
    if (pit?.ask && hasResources(pit.fromPlayer.resources, pit.give)) pitOk = true; // pass & play: the ✓ shows whether they can pay
    if (pit && !pitOk && !this.rush) {
      const id = pit.id;
      this._later(() => { if (this.pendingIncomingTrade?.id === id) this.resolveIncomingTrade(false, true); }, 0);
    }
    // pass & play: the offer waits behind the cover until its receiver holds the phone
    const queue = this.winner ? [] : this.rush ? this.rush.offers : pitOk && !(this.hotseat && (this.handHidden || this.viewerId !== pit.to?.id)) ? [{ id: pit.id, fromId: pit.fromPlayer.id, give: pit.give, want: pit.want, classic: true }] : [];
    const offers = queue.slice(0, 1); // v0.86: one card at a time, the rest wait behind it
    const waiting = queue.slice(1);
    const human = pit?.to || this._me();
    const collapsed = !!this.rush && !!this._offersCollapsed && queue.length > 0; // v0.93: folded into a small "offers" pill
    // v2.00.6 while the robber / steal picker is open the offer card waits (its clock stands still in a 7 anyway): it sat on the lower third of the victim buttons
    const yielding = !!this.rush && this._offersYield();
    el.classList.toggle("yield", yielding);
    const key = queue.map((o) => o.id).join(",") + this.theme?.id + "|" + collapsed + "|" + (human ? human.id + ":" + RESOURCES.map((r) => human.resources[r]).join(",") : "");
    if (key === this._lastOffersKey) return;
    this._lastOffersKey = key;
    const n = (res) => RESOURCES.filter((r) => res[r] > 0);
    // "1 [Lumber] Lumber": count, a 26 px icon and the name
    // v0.81: the hand's own card art in miniature (not the flat square icons)
    const side = (res) => n(res).map((r) => `<span class="oc ${r}"><b>${res[r]}</b><span class="ocard card" data-card="${r}">${cardSvg(r)}</span><span class="on">${RESOURCE_LABEL[r]}</span></span>`).join('<span class="plus">+</span>');
    const words = (res) => n(res).map((r) => `${res[r]} ${RESOURCE_LABEL[r]}`).join(" + ");
    el.dataset.more = "";
    // a new card that comes up right after you answered the previous one: its buttons wait a moment
    // (the second tap of a double tap must not answer the next offer)
    const front = offers[0];
    const arriving = !!front && this._offerAnsweredAt && performance.now() - this._offerAnsweredAt < 600 && front.id !== this._offerFrontId;
    this._offerFrontId = front?.id ?? null;
    if (arriving) this._offerTapBlockUntil = performance.now() + 450;
    const more = waiting.length ? `<span class="offer-peek p1" aria-hidden="true"></span>${waiting.length > 1 ? '<span class="offer-peek p2" aria-hidden="true"></span>' : ""}
      <span class="offer-more" role="note" aria-label="${waiting.length} more offer${waiting.length === 1 ? "" : "s"} waiting">${waiting.map((o) => this._av(this.players[o.fromId], "om-av")).join("")}<b>+${waiting.length} more</b></span>` : "";
    el.classList.toggle("has-more", waiting.length > 0 && !collapsed);
    el.classList.toggle("collapsed", collapsed);
    if (collapsed) {
      el.innerHTML = `<button type="button" class="offers-pill" data-expand aria-label="Show ${queue.length} trade offer${queue.length === 1 ? "" : "s"}">${queue.map((o) => this._av(this.players[o.fromId], "om-av")).join("")}<b>${queue.length} offer${queue.length === 1 ? "" : "s"}</b><span class="chev" aria-hidden="true">▴</span></button>`;
      el.querySelector("[data-expand]").addEventListener("click", () => { this._offersCollapsed = false; this._lastOffersKey = null; this._renderRushOffers(); });
      this._updateOfferTimers();
      this._setOfferRoom();
      return;
    }
    el.innerHTML = more + offers.map((o) => {
      const p = this.players[o.fromId];
      const ok = this._offerPossible(p, o.give, o.want, human);
      return `<div class="rush-offer${o.classic ? " classic" : " rush"}${this.hotseat ? " no-timer" : ""}${o.classic && this.hotseat ? " hs-offer" : ""}${arriving ? " arriving" : ""}" data-offer="${o.id}" role="group" aria-label="${p.name} offers ${words(o.give)} for your ${words(o.want)}" style="--offer-ms:${CLASSIC_OFFER_MS}ms">
        ${o.classic ? this._av(p, "rush-offer-avatar") : `<button type="button" class="rush-offer-hide" data-hide aria-label="Hide offers${waiting.length ? ` (${waiting.length} more waiting)` : ""}" title="Hide offers">${this._av(p, "rush-offer-avatar")}<span class="chev" aria-hidden="true">▾</span>${waiting.length ? `<span class="om-n" aria-hidden="true">+${waiting.length}</span>` : ""}</button>`}
        <div class="rush-offer-body">
          ${(() => {
            const warn = human && this._offerCostsBuild(human, o) ? `<span class="owarn" role="img" aria-label="You could not build ${this._offerCostsBuild(human, o)} after this" title="You could not build ${this._offerCostsBuild(human, o)} after this"><svg viewBox="0 0 20 18" aria-hidden="true"><path d="M10 1.5 19 16.5H1Z" fill="#F2B233" stroke="#8A5A00" stroke-width="1.4" stroke-linejoin="round"/><path d="M10 6.5v5" stroke="#3A2600" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="14" r="1.2" fill="#3A2600"/></svg></span>` : "";
            // v0.93 Rush: one compact row, "Give … → Get …" (each half stays together when it wraps)
            return o.classic ? `${this.hotseat ? `<div class="ro-from"><b>${p.name}</b> offers</div>` : ""}<div class="rush-offer-deal"><span class="ol give">You give</span><span class="grp">${side(o.want)}${warn}</span><span class="ol get">You get</span><span class="grp">${side(o.give)}</span></div>`
              : `<div class="rush-offer-deal"><span class="pr"><span class="ol give">Give</span><span class="grp">${side(o.want)}${warn ? warn.replace("</svg></span>", `</svg><em>no ${this._offerCostsBuild(human, o).replace(/^an? /, "").replace("development card", "card")} after</em></span>`) : ""}</span></span><span class="pr"><span class="ol get">Get</span><span class="grp">${side(o.give)}</span></span></div>`;
          })()}
        </div>
        <button type="button" class="rush-offer-decline" data-decline="${o.id}" aria-label="Decline">${icon("close")}${o.classic && this.hotseat ? "<span>Decline</span>" : ""}</button>
        <button type="button" class="rush-offer-accept" data-accept="${o.id}" aria-label="Accept: give ${words(o.want)}, get ${words(o.give)}" ${ok ? "" : "disabled"}>${icon("check")}${o.classic && this.hotseat ? "<span>Accept</span>" : ""}</button>
        <span class="offer-time" aria-hidden="true"><i></i></span>
      </div>`;
    }).join("");
    const resolve = (id, yes) => {
      if (performance.now() < (this._offerTapBlockUntil || 0)) return; // the next card just came up
      this._guardPrimaryTap(650, el.querySelector(".rush-offer:last-child"));
      this._offerAnsweredAt = performance.now();
      return pit && !this.rush ? this.resolveIncomingTrade(yes) : this._answerRushOffer(id, yes);
    };
    el.querySelectorAll("[data-accept]").forEach((b) => b.addEventListener("click", () => resolve(Number(b.dataset.accept), true)));
    el.querySelectorAll("[data-decline]").forEach((b) => b.addEventListener("click", () => resolve(Number(b.dataset.decline), false)));
    el.querySelector("[data-hide]")?.addEventListener("click", () => { this._offersCollapsed = true; this._lastOffersKey = null; this._renderRushOffers(); });
    this._updateOfferTimers();
    this._setOfferRoom();
    // A new offer on top: briefly mark the cards it asks for in your hand
    const top = offers[offers.length - 1];
    if (top && top.id !== this._askedHighlightId) {
      this._askedHighlightId = top.id;
      n(top.want).forEach((r) => {
        const card = document.querySelector(`#resourceCardStrip .card[data-card="${r}"]`);
        if (card) this._pulseClass(card, "asked", 2600);
      });
    }
  }

  /** What you can build now but could not after accepting this offer ("a city"), or "" — the offer bar's only warning. */
  _offerCostsBuild(human, o) {
    const after = copyResources(human.resources);
    RESOURCES.forEach((r) => { after[r] += (o.give[r] || 0) - (o.want[r] || 0); });
    const names = { city: "a city", settlement: "a settlement", road: "a road", development: "a development card" };
    const k = Object.keys(names).find((t) => COSTS[t] && hasResources(human.resources, COSTS[t]) && !hasResources(after, COSTS[t]));
    return k ? names[k] : "";
  }

  /** Phones: while an offer is up the board's fit area ends above it, so the card never covers tiles. */
  _offersYield() {
    return !!this.robberVictimOptions?.length || (this.pendingAction === "robber" && this.confirmBuild?.type === "robber" && this._stealVictims(this.confirmBuild.id, this.currentPlayer).length > 1);
  }

  _setOfferRoom() {
    if (!this.app) return;
    const card = this.rushOffersEl?.querySelector(".rush-offer:last-child");
    const mobile = this.isMobileLayout;
    // v0.93 Rush: a fixed room for the whole game, so offers coming and going never zoom the board in and out
    const rushRoom = mobile && this.rush && !this.winner && !this.setupPhase;
    const room = rushRoom ? RUSH_OFFER_ROOM : mobile && card ? Math.ceil(card.getBoundingClientRect().height) + 6 : 0;
    if (room === (this._offerRoom || 0)) return;
    const atFit = mobile && this._fitScale && Math.abs(this.view.scale - this._fitScale) < this._fitScale * 0.02;
    this._offerRoom = room;
    this.app.classList.toggle("offer-open", room > 0);
    this.app.style.setProperty("--offer-room", `${room}px`);
    this._renderAnalysis?.(); // the analysis panel moves above (or back down from) the offer card
    if (!mobile || !this.geometry) return;
    if (atFit) this._animateView(this._fitTarget(), 320);
    else { this._fitTarget(); this._clampView(); this._viewChanged(); }
  }

  /** Rush offers: the time-left bar follows the game clock (it stops while the game is paused). */
  _updateOfferTimers() {
    const r = this.rush;
    if (!r || !this.rushOffersEl) return;
    this.rushOffersEl.querySelectorAll("[data-offer]").forEach((card) => {
      const o = r.offers.find((x) => x.id === Number(card.dataset.offer));
      if (!o) return;
      card.style.setProperty("--left", String(clamp((o.expiresAt - r.clockMs) / RUSH_OFFER_MS, 0, 1)));
      card.classList.toggle("expiring", o.armed && o.expiresAt - r.clockMs <= RUSH_OFFER_FADE_MS); // v0.93: fades out before the auto-decline
    });
  }

  // ── Rush HUD: countdown ring, Ready votes, next-7 badge, header badge, 7-pause panel ──
  _renderRushHud() {
    const rushOn = this.isRush() && this.rush && !this.setupPhase;
    const live = !!rushOn && !this.winner;
    const wasLive = document.body.classList.contains("rush-live");
    document.body.classList.toggle("rush-mode", this.isRush());
    document.body.classList.toggle("rush-live", live);
    // The HUD takes room above the board on small screens: refit the canvas when it appears
    if (live !== wasLive) {
      window.requestAnimationFrame(() => {
        this._alignScoreboardToHeader();
        this._setOfferRoom(); // v0.93: the fixed Rush room for offers (phones)
        this.handleResize();
      });
    }
    if (this.modeBadge) {
      this.modeBadge.hidden = !this.isRush();
      if (this.isRush()) {
        const t = rushOn
          ? `Rush · Roll #${this.rush.rollNo} · ${formatClock(this.rush.clockMs)}`
          : "Rush · setup";
        if (this.modeBadge.__txt !== t) { this.modeBadge.__txt = t; this.modeBadge.textContent = t; } // v2.0.28 this runs every 200 ms: write only a change (every DOM write restyles)
      }
    }
    if (!this.rushHud) return;
    this.rushHud.hidden = !rushOn || !!this.winner;
    this._placeRushTicker(live);
    this._renderSevenPanel();
    if (!rushOn) return;
    const r = this.rush;
    const total = this.settings.rushInterval * 1000;
    const left = Math.max(0, r.remainingMs);
    const secs = Math.ceil(left / 1000);
    const titleEl = this.rushHud.querySelector("#rushTitle");
    const hold = !r.paused && this._rushChoiceOpen();
    const titleHtml = r.paused ? "<b>Paused</b> · robber!" : hold ? "<b>Paused</b> · your pick" : `Next roll · <b>Roll #${r.rollNo + 1}</b>`;
    if (titleEl && titleEl.__html !== titleHtml) { titleEl.__html = titleHtml; titleEl.innerHTML = titleHtml; } // v2.0.28 only a change is written (200 ms ticks)
    const secEl = this.rushHud.querySelector("#rushSeconds"), secTxt = r.paused ? "7" : String(secs);
    if (secEl && secEl.__txt !== secTxt) { secEl.__txt = secTxt; secEl.textContent = secTxt; }
    const label = this.rushHud.querySelector("#rushSecondsLabel"), labTxt = r.paused || hold ? "paused" : "seconds";
    if (label && label.__txt !== labTxt) { label.__txt = labTxt; label.textContent = labTxt; }
    const ring = this.rushHud.querySelector("#rushRingFill");
    if (ring) {
      const c = 2 * Math.PI * 44;
      if (ring.__c !== c) { ring.__c = c; ring.style.strokeDasharray = `${c}`; }
      const off = `${c * (1 - left / total)}`;
      if (ring.__off !== off) { ring.__off = off; ring.style.strokeDashoffset = off; }
    }
    this.rushHud.classList.toggle("paused", r.paused || hold);
    this.rushHud.classList.toggle("urgent", !r.paused && !hold && secs <= 3);
    // very soft ticks on the last three seconds (once per second)
    if (!r.paused && !hold && secs >= 1 && secs <= 3 && !this.uiPaused) {
      if (this._rushTickSec !== secs) { this._rushTickSec = secs; this.sfx.rushTick(secs === 1); }
    } else this._rushTickSec = null;
    const human = this._me();
    const n = this.players.length;
    const humanReady = r.ready.includes(human?.id);
    if (this.rushReadyBtn) {
      // v0.93: one tap, final for this roll: "Roll now" → "Rolling…" (the dice come within RUSH_READY_CAP_MS)
      const html = humanReady
        ? `${icon("check")}<span class="rr">Rolling…<small>you're done</small></span>`
        : `${icon("dice")}<span class="rr">Roll now<small>I'm done · ${r.ready.length}/${n} ready</small></span>`;
      if (this.rushReadyBtn.__html !== html) { this.rushReadyBtn.__html = html; this.rushReadyBtn.innerHTML = html; }
      this.rushReadyBtn.classList.toggle("is-ready", humanReady);
      const dis = r.paused || hold || !!this.autoplayInterval || humanReady;
      if (this.rushReadyBtn.disabled !== dis) this.rushReadyBtn.disabled = dis;
      const aria = humanReady ? "Rolling the dice" : `Roll now: you're done (${r.ready.length} of ${n} ready)`;
      if (this.rushReadyBtn.__aria !== aria) { this.rushReadyBtn.__aria = aria; this.rushReadyBtn.setAttribute("aria-label", aria); }
    }
    const votersKey = `${r.ready.join(",")}|${n}`;
    const voters = this.rushHud.querySelector("#rushVoters");
    if (voters && votersKey !== this._lastVotersKey) {
      this._lastVotersKey = votersKey;
      voters.innerHTML = this.players.map((p) => `<span class="rush-voter pc-${p.id}${r.ready.includes(p.id) ? " ready" : ""}" title="${p.name}${r.ready.includes(p.id) ? " is ready" : ""}">
        ${this._av(p)}<span class="rush-voter-dot"></span><span class="rush-voter-name">${p.isHuman ? "You" : p.name.replace(/ AI$/, "")}</span></span>`).join("");
    }
    const next7 = this.rushHud.querySelector("#rushNext7");
    if (next7) {
      const nextId = r.robberOrder[r.robberIdx % r.robberOrder.length];
      const np = this.players[nextId];
      const key = `${nextId}`;
      // v0.96 phones: the next mover's strip chip wears a small "7" (the HUD's Next 7 column gave its room to the journal line)
      this.playerStrip?.querySelectorAll(".pchip[data-seat]").forEach((c) => {
        const on = Number(c.dataset.seat) === nextId && !this.winner;
        if (c.classList.contains("next7") !== on) c.classList.toggle("next7", on);
        const tt = `${np?.isHuman ? "You move" : `${np?.name} moves`} the robber on the next 7`;
        if (on) { if (c.__t7 !== tt) { c.__t7 = tt; c.title = tt; } } else if (c.__t7 || c.title.endsWith("on the next 7")) { c.__t7 = null; c.removeAttribute("title"); }
      });
      if (np && key !== this._lastNext7Key) {
        this._lastNext7Key = key;
        next7.innerHTML = `<span class="rush-next7-label">Next 7</span>
          <span class="rush-next7-player" title="Next 7: the robber is moved by ${np.isHuman ? "you" : np.name}">${this._av(np)}<span class="nm who pc-${np.id}">${np.isHuman ? "You" : np.name}</span></span>`;
      }
    }
  }

  /**
   * v0.94 phones (portrait): in a live Rush game the journal line moves into the Rush HUD, one row with the
   * clock ring, the Ready dots and the next-7 badge; the board gets the ticker's row back. Back in place otherwise.
   */
  _placeRushTicker(live) {
    const tk = this.tickerEl || (this.tickerEl = document.querySelector("#ticker"));
    const mid = this.rushHud?.querySelector(".rush-mid");
    const row = document.querySelector("#mtop .tkrow");
    if (!tk || !mid || !row) return;
    const want = !!live && window.matchMedia("(max-width: 900px) and (min-height: 501px)").matches;
    const home = want ? mid : row;
    if (tk.parentElement !== home) {
      home.prepend(tk);
      document.body.classList.toggle("rush-merged", want);
      window.requestAnimationFrame(() => this.handleResize()); // the board takes the freed row
    }
  }

  /** v0.96: the ONE instruction for the step you are on while you move the robber (⚓ or the pirate): choose which,
   *  then tap a hex, then steal. */
  _thiefStep(mover = this.currentPlayer) {
    const cb = this.confirmBuild?.type === "robber" ? this.confirmBuild : null;
    if (this.robberVictimOptions?.length || (cb && this._stealVictims?.(cb.id, mover)?.length)) return "steal: pick a player below";
    if (cb) return "confirm the hex below";
    if (this.sea && this.sea.thief == null) return "choose Robber or Pirate below";
    if (this.sea && this.sea.thief === "pirate") return "tap a sea hex for the pirate";
    return "tap a hex on the board";
  }

  _renderSevenPanel() {
    const panel = this.rushSevenPanel;
    if (!panel) return;
    const seven = this.isRush() && !this.winner ? this.rush?.seven : null;
    const slot = panel.querySelector(".rush-seven-discard-slot");
    // In Rush the discard picker lives inside the 7-pause panel; in Classic it floats on its own
    if (this.discardPanel) {
      const home = this.isRush() && slot ? slot : document.querySelector("#app");
      if (home && this.discardPanel.parentElement !== home) home.appendChild(this.discardPanel);
    }
    panel.hidden = !seven;
    if (!seven) return;

    const mover = this.players[seven.moverId];
    const humanPlacing = seven.stage === "robber" && this._isInteractive(mover);
    panel.classList.toggle("robber-placing", humanPlacing);
    panel.classList.add("compact"); // a calm top banner: discards happen in the hand, the robber on the board
    // v0.96 phones: the banner starts under the player strip, so the scores stay in view through the whole 7
    const strip = this.isMobileLayout && !this.isLandscapePhone ? document.getElementById("playerStrip")?.getBoundingClientRect() : null;
    panel.style.setProperty("--seven-top", strip?.height ? `${Math.round(strip.bottom)}px` : "0px");
    const secs = Number.isFinite(seven.leftMs) ? Math.max(0, Math.ceil(seven.leftMs / 1000)) : null;
    const frozen = panel.querySelector(".rush-seven-frozen");
    const setHtml = (el, html) => { if (el && el.__html !== html) { el.__html = html; el.innerHTML = html; } }; // v2.0.28 this runs every 200 ms during a 7: only a change is written (the chips carry six avatars)
    if (frozen && frozen.__txt !== `timer frozen at ${this.settings.rushInterval}s`) { frozen.__txt = `timer frozen at ${this.settings.rushInterval}s`; frozen.textContent = frozen.__txt; }
    const discardStep = panel.querySelector(".rush-seven-discard");
    if (discardStep) {
      const pendingIds = seven.discards.map((d) => d.playerId);
      const timerHtml = seven.stage === "discard" && secs != null ? `<span class="rush-seven-timer">${oicon("clock")}0:${String(secs).padStart(2, "0")} left</span>` : "";
      const status = this.players.map((p) => {
        const cards = sumResources(p.resources);
        let state = "safe ✓";
        let cls = "safe";
        if (pendingIds.includes(p.id)) { state = pendingIds[0] === p.id ? "choosing…" : "waiting"; cls = "choosing"; }
        return `<span class="rush-seven-chip ${cls}">${this._av(p)}${p.isHuman ? "You" : p.name} · ${cards}<em>${state}</em></span>`;
      }).join("");
      setHtml(discardStep.querySelector(".rush-seven-step-title"),
        `<span class="rush-step-num">1</span>Discard half if you hold more than ${this._discardLimit()}${timerHtml}`);
      setHtml(discardStep.querySelector(".rush-seven-chips"), status);
      discardStep.classList.toggle("done", seven.stage !== "discard");
    }
    const robberStep = panel.querySelector(".rush-seven-robber");
    if (robberStep) {
      const order = this.rush.robberOrder;
      const nexts = [1, 2, 3].slice(0, order.length - 1)
        .map((k) => this.players[order[(this.rush.robberIdx - 1 + k) % order.length]])
        .map((p) => `<span class="who pc-${p.id}">${p.isHuman ? "You" : p.name}</span>`).join(", then ");
      let state = "waiting for discards";
      if (seven.stage === "robber") {
        state = humanPlacing
          ? `${this._thiefStep(mover)}${secs != null ? ` · 0:${String(secs).padStart(2, "0")}` : ""}`
          : "choosing a hex…";
      }
      robberStep.classList.toggle("later", seven.stage === "discard"); // v0.96: one step at a time (the next one waits)
      setHtml(robberStep, `<div class="rush-seven-step-title"><span class="rush-step-num">2</span>Robber moved by
          ${this._av(mover, "rush-seven-avatar")}<span class="who pc-${mover.id}">${mover.isHuman ? "You" : mover.name}</span>
          <span class="rush-seven-state">${state}</span></div>
        ${nexts ? `<div class="rush-seven-next">Then the order continues: next 7 → ${nexts}.</div>` : ""}`);
    }
  }

  // ── Game-over overlay & restart ──────────────────────────────────────
  // showGameOverOverlay() / removeGameOverOverlay(): the end-of-game flow lives in src/stats-ui.js

  // ── Session persistence ──────────────────────────────────────────────
  static STORAGE_KEY = "colonist_save_v3";

  serializeState() {
    return {
      hexes: this.geometry.hexes.map(h => ({ resource: h.resource, number: h.number })),
      ...(this.mapShape ? { shape: this.settings.board === "randsea" ? randSeaSave(this.mapShape) : this.mapShape.map(c => ({ q: c.q, r: c.r })), shapeSeed: this.mapSeed } : {}), // v1.99.3 Random shape: the land itself
      ports: this.ports.map(p => ({ edgeId: p.edgeId, type: p.type, nodes: p.nodes })),
      robberHexId: this.robberHexId,
      nodes: this.geometry.nodes
        .filter(n => n.owner != null)
        .map(n => ({ id: n.id, owner: n.owner, structure: n.structure })),
      edges: this.geometry.edges
        .filter(e => e.owner != null)
        .map(e => ({ id: e.id, owner: e.owner })),
      sea: this.sea ? this.sea.toJSON() : null, // ⚓ Seafarers: pirate, bonuses, moves, gold picks
      shipEdges: this.sea ? this.geometry.edges.filter((e) => e.ship).map((e) => e.id) : undefined,
      players: this.players.map(p => ({
        isHuman: !!p.isHuman, // pass & play: who is a person
        name: p.name,
        resources: { ...p.resources },
        roads: [...p.roads],
        ...(this.sea ? { ships: [...p.ships] } : {}),
        settlements: [...p.settlements],
        cities: [...p.cities],
        devCards: { ...p.devCards },
        newDevCards: { ...p.newDevCards },
        devVictoryPoints: p.devVictoryPoints,
        knightsPlayed: p.knightsPlayed,
        longestRoadLength: p.longestRoadLength,
        victoryPoints: p.victoryPoints,
        strategy: p.strategy ? { ...p.strategy } : null,
        personality: p.personality || null,
        rushDevPlayed: !!p.rushDevPlayed,
        rushTradeTried: !!p.rushTradeTried,
      })),
      settings: (({ look, ...rest }) => (look && look.some((c, i) => c !== i) ? { ...rest, look: look.slice() } : rest))(this.settings), // v1.99.3: the look is stored only when it is not the default (a default game serializes exactly as before)
      rush: this.rush ? JSON.parse(JSON.stringify({ ...this.rush, seven: this.rush.seven && { ...this.rush.seven, leftMs: Number.isFinite(this.rush.seven.leftMs) ? this.rush.seven.leftMs : null } })) : null,
      diceDeck: this.diceDeck,
      lastDiceTotal: this.lastDiceTotal,
      devDeck: [...this.devDeck],
      turn: this.turn,
      currentPlayerIndex: this.currentPlayerIndex,
      phase: this.phase,
      lastRoll: this.lastRoll,
      rollHistory: { ...this.rollHistory },
      winnerId: this.winner ? this.winner.id : null,
      pendingAction: this.pendingAction === "build" ? null : this.pendingAction, // v0.84: build mode / auto-glow comes back by itself
      robberContext: this.robberContext,
      currentTurnPlayedDevCard: this.currentTurnPlayedDevCard,
      freeRoadsRemaining: this.freeRoadsRemaining,
      bank: { ...this.bank },
      pendingRobberFlow: this.pendingRobberFlow,
      robberVictimOptions: this.robberVictimOptions,
      longestRoadHolder: this.longestRoadHolder,
      largestArmyHolder: this.largestArmyHolder,
      logEntries: this.logEntries.slice(-60),
      setupPhase: this.setupPhase,
      setupQueue: this.setupQueue,
      setupStep: this.setupStep,
      setupAction: this.setupAction,
      lastSetupNodeId: this.lastSetupNodeId,
      sbp: this.sbp ? JSON.parse(JSON.stringify(this.sbp)) : null, // 5–6 players: mid build window
      stats: this._stSave(), // end-of-game statistics log (src/stats.js)
    };
  }

  saveToStorage() {
    if (this._saveTimer) { this.host.clearTimeout(this._saveTimer); this._saveTimer = null; }
    if (!this.geometry || !this.players?.length || this.onboardingHold) return;
    try {
      const json = JSON.stringify(this.serializeState());
      if (json === this._lastSavedJson) return;
      if (this._setSave(json)) { this._lastSavedJson = json; this._saveWarned = 0; }
      else {
        // v1.98 warn once, then again at most every 5 minutes while saves keep failing (never one toast per render)
        const t = Date.now();
        if (!this._saveWarned || t - this._saveWarned > 300000) { this._saveWarned = t; this.pushToast?.("Couldn't save your game: this device's storage is full. Free some space.", "important"); }
      }
    } catch (_) { /* private mode — ignore */ }
  }

  /** v1.98 write the save; on a full storage drop data that is rebuilt anyway and try again, before giving the save up.
   *  Only two things qualify: the saved lab runs (the lab, not the game) and the cached review recording of THIS running game
   *  (it is still in memory and is written again at the next End turn). Lesson practice and the review history are never touched.
   *  A removal that does not make the save fit is put back, so nothing is deleted for nothing. */
  _setSave(json) {
    const K = ColonistFullGame.STORAGE_KEY;
    const ls = this.host.local;
    try { ls.setItem(K, json); return true; } catch (_) { /* quota: make room */ }
    for (const k of ["colonist.lab.runs", "colonist_review_v1"]) {
      let old = null;
      try { old = ls.getItem(k); } catch (_) { continue; }
      if (old == null) continue;
      if (k === "colonist_review_v1") { // only this running game's own recording, which is still in memory
        let id = null; try { id = JSON.parse(old)?.id; } catch (_) { /* unreadable: leave it */ }
        if (!this._rv?.id || id !== this._rv.id) continue;
      }
      try {
        ls.removeItem(k);
        ls.setItem(K, json);
        if (k === "colonist_review_v1" && this._rv) this._rv.bytes = 0;
        return true;
      } catch (_) { // still full: put it back
        try { ls.setItem(k, old); } catch (_2) { /* nothing more to do */ }
      }
    }
    return false;
  }

  // Every state change ends in render(), so render() queues a save: builds, bank and player
  // trades, accepted offers and dev-card buys/plays survive a reload (no "undo by reloading").
  // Coalesced (at most one write per 250 ms, never postponed by further renders); identical states
  // are not rewritten; pagehide / going to the background flush it immediately.
  _queueSave() {
    if (this._saveTimer) return;
    this._saveTimer = this.host.setTimeout(() => { this._saveTimer = null; this.saveToStorage(); }, 250);
  }

  // Strategy persistence — survives game resets
  static STRATEGY_KEY = "colonist_ai_strategies";

  _saveStrategies() {
    // Mid-game strategy edits also update the personality badges
    this.players.forEach((p) => { if (p.strategy) p.personality = presetForStrategy(p.strategy); });
    this._lastScoreKey = null;
    if (this.scoreboard) this.renderScoreboard();
    this.saveToStorage();
    try {
      const data = {};
      this.players.forEach(p => { if (p.strategy) data[p.id] = { ...p.strategy }; });
      this.host.local.setItem(ColonistFullGame.STRATEGY_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  _loadStrategies() {
    try {
      const raw = this.host.local.getItem(ColonistFullGame.STRATEGY_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) { return {}; }
  }

  clearStorage() {
    if (this._saveTimer) { this.host.clearTimeout(this._saveTimer); this._saveTimer = null; }
    this._lastSavedJson = null;
    try { this.host.local.removeItem(ColonistFullGame.STORAGE_KEY); } catch (_) {}
  }

  /** Restore the saved game; `state` (a serializeState() object) restores that instead (AI Lab: watching quick games). */
  loadFromStorage(state = null) {
    let raw;
    if (!state) try { raw = this.host.local.getItem(ColonistFullGame.STORAGE_KEY); } catch (_) { return false; }
    if (!state && !raw) return false;
    let data = state;
    if (!data) try { data = JSON.parse(raw); } catch (_) { this.clearStorage(); return false; }
    this._cancelPendingWork();
    // Older saves have no settings: Classic with the standard rules
    // a saved game keeps its own roll pace (the v0.93 move of the 15 s default to 8 s is for new games only)
    this.settings = normalizeSettings(data.settings ? { rushPace: 93, ...data.settings } : { ...DEFAULT_SETTINGS, numBots: (data.players?.length || 4) - 1 });
    this.diceDeck = Array.isArray(data.diceDeck) ? data.diceDeck : [];
    this.lastDiceTotal = data.lastDiceTotal ?? null;
    this.rush = null;

    // Rebuild geometry (deterministic layout); 30 tiles = the 5–6 player island, ⚓ or the Seafarers board
    this.mapShape = this.settings.board === "randsea" && Array.isArray(data.shape) ? data.shape.map((c) => ({ q: c.q, r: c.r, i: c.i, ...(c.p ? { p: 1 } : {}) })) : this.settings.board === "shape" && Array.isArray(data.shape) ? data.shape.map((c) => ({ q: c.q, r: c.r })) : null; // v1.99.3 a random shape comes back from the save
    this.mapSeed = this.mapShape ? data.shapeSeed ?? null : null;
    if ((this.settings.board === "shape" || this.settings.board === "randsea") && !this.mapShape) { this.clearStorage(); return false; }
    this.bigBoard = data.hexes?.length === 30 && !this._seaLayout() && !this._mapBoard();
    this.bankSize = this.bigBoard ? BIG_BANK_SIZE : BANK_SIZE;
    this.sbp = null;
    this.sbpRecent = null;
    this.geometry = this._newGeometry();

    // Restore hex tiles
    if (!data.hexes || data.hexes.length !== this.geometry.hexes.length) { this.clearStorage(); return false; }
    data.hexes.forEach((saved, i) => {
      this.geometry.hexes[i].resource = saved.resource;
      this.geometry.hexes[i].number = saved.number;
    });
    this.robberHexId = data.robberHexId;

    // Restore ports
    this.ports = [];
    if (data.ports) {
      data.ports.forEach(p => {
        this.ports.push({ edgeId: p.edgeId, type: p.type, nodes: p.nodes });
        p.nodes.forEach(nodeId => {
          if (!this.geometry.nodes[nodeId].ports.includes(p.type)) {
            this.geometry.nodes[nodeId].ports.push(p.type);
          }
        });
      });
    }

    // Restore node ownership
    if (data.nodes) {
      data.nodes.forEach(n => {
        this.geometry.nodes[n.id].owner = n.owner;
        this.geometry.nodes[n.id].structure = n.structure;
      });
    }

    // Restore edge ownership
    if (data.edges) {
      data.edges.forEach(e => {
        this.geometry.edges[e.id].owner = e.owner;
      });
    }

    // Restore players
    if (!Array.isArray(data.players) || data.players.length < 2 || data.players.length > PLAYER_CONFIG.length) {
      this.clearStorage();
      return false;
    }
    this.viewerId = null; // pass & play: the cover asks who holds the phone
    this._hsLastAck = null; // v0.86: nobody has tapped "I'm …" in this game yet
    this.handHidden = true;
    this._hsNote = null;
    this._hsSecrets = null;
    setLook(this.settings.look); // v1.99.3: the saved game's own characters (a save from before has none: the defaults)
    this.players = data.players.map((saved, id) => {
      const config = PLAYER_CONFIG[this.settings.look[id]];
      const spec = seatSpec(this.settings, id);
      const seat = typeof saved.isHuman === "boolean" ? { ...spec, isHuman: id === 0 || saved.isHuman, name: (saved.isHuman ? saved.name : dispName(saved.name)) || spec.name } : spec;
      if (seat.name !== spec.name) seat.short = seat.name === (config === PLAYER_CONFIG[0] ? config.hsName : config.name) ? config.short : seat.name.length > 9 ? `${seat.name.slice(0, 8)}…` : undefined;
      return {
        id,
        name: seat.name,
        fullName: config.fullName,
        short: seat.short,
        color: config.color,
        isHuman: seat.isHuman,
        avatar: config.avatar,
        resources: { ...saved.resources },
        roads: new Set(saved.roads),
        settlements: new Set(saved.settlements),
        cities: new Set(saved.cities),
        devCards: { ...saved.devCards },
        newDevCards: { ...saved.newDevCards },
        devVictoryPoints: saved.devVictoryPoints,
        knightsPlayed: saved.knightsPlayed,
        longestRoadLength: saved.longestRoadLength,
        victoryPoints: saved.victoryPoints,
        publicVictoryPoints: saved.victoryPoints - (saved.devVictoryPoints || 0),
        strategy: seat.isHuman ? null : (saved.strategy ? { ...saved.strategy } : { ...DEFAULT_AI_STRATEGY }),
        personality: seat.isHuman ? null : (saved.personality || presetForStrategy(saved.strategy || DEFAULT_AI_STRATEGY)),
        rushDevPlayed: !!saved.rushDevPlayed,
        rushTradeTried: !!saved.rushTradeTried,
      };
    });
    this._seaRestore(data); // ⚓ game.sea + ships (null in a normal game)
    // Older saves have no bank: everything not in a hand is in the bank
    this.bank = makeFullBank(this.bankSize);
    RESOURCES.forEach((r) => {
      this.bank[r] = data.bank && Number.isFinite(data.bank[r])
        ? data.bank[r]
        : this.bankSize - this.players.reduce((sum, p) => sum + (p.resources[r] || 0), 0);
    });

    this.devDeck = data.devDeck || [];
    this.turn = data.turn;
    this.currentPlayerIndex = data.currentPlayerIndex;
    this.phase = data.phase;
    this.lastRoll = data.lastRoll;
    this.rollHistory = data.rollHistory || {};
    for (let i = 2; i <= 12; i++) if (!this.rollHistory[i]) this.rollHistory[i] = 0;
    this.winner = data.winnerId != null ? this.players[data.winnerId] : null;
    this.pendingAction = data.pendingAction;
    this.robberContext = data.robberContext || null;
    this.robberVictimOptions = [];
    this.currentTurnPlayedDevCard = data.currentTurnPlayedDevCard;
    this.freeRoadsRemaining = data.freeRoadsRemaining || 0;
    this.confirmBuild = null;
    this.turnSerial = 0;
    this.longestRoadHolder = data.longestRoadHolder;
    this.largestArmyHolder = data.largestArmyHolder;
    this.logEntries = data.logEntries || [];
    this.setupPhase = data.setupPhase || false;
    const ids = this.players.map((p) => p.id);
    this.setupQueue = data.setupQueue || [...ids, ...ids.slice().reverse()];
    this.setupStep = data.setupStep || 0;
    this.setupAction = data.setupAction || null;
    this.lastSetupNodeId = data.lastSetupNodeId ?? null;
    this._stRestore(data.stats); // the statistics log travels with the save (src/stats.js)
    if (data.sbp && this.phase === "sbp" && Array.isArray(data.sbp.order)) this.sbp = data.sbp;
    else if (this.phase === "sbp") this.phase = "main"; // a damaged save: let the turn owner carry on

    this.fitView();
    this.boardRenderer?.resync();
    this._applyThemeToPlayers();
    this.hoverHexId = null;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.hoverTooltip = "";
    this.canvas.style.cursor = "grab";

    this.emit({ type: "note", key: "sessionRestored" });
    this.render();
    // Resumed games always open fitted: refit once the layout (hand fan, browser bars) has settled,
    // unless the player has already zoomed in by then.
    window.setTimeout(() => { if (!this._userZoomed && this.geometry) { this.fitCanvasToContainer(); this.fitView(); this.render(); } }, 350);
    if (this.onboardingHold) return true; // behind the home screen: resumes on Continue
    if (this.winner) {
      this.showGameOverOverlay({ quiet: true }); // v1.28 opened again: straight to the end screen, no replayed intro
    } else if (this.setupPhase) {
      this.processSetupQueue();
    } else if (this.isRush()) {
      const saved = data.rush || {};
      if (saved.seven && saved.seven.leftMs == null) saved.seven.leftMs = Infinity;
      if (Array.isArray(data.robberVictimOptions) && data.robberVictimOptions.length) {
        this.robberVictimOptions = data.robberVictimOptions;
        this.showVictimPanel(this._me(), this.robberVictimOptions);
      }
      this._startRush(saved);
    } else {
      // Resume an interrupted 7: pending discards, then the robber move
      // (a pending human robber placement is restored via pendingAction)
      if (data.pendingRobberFlow?.discards) {
        this.pendingRobberFlow = data.pendingRobberFlow;
        this._runPendingRobberFlow();
      } else if (Array.isArray(data.robberVictimOptions) && data.robberVictimOptions.length && this.currentPlayer.isHuman) {
        this.robberVictimOptions = data.robberVictimOptions;
        this.showVictimPanel(this.currentPlayer, this.robberVictimOptions);
      }
      if (this.sbp) this._sbpResume(); // inside the Special Building Phase (5–6 players)
      else if (!this.currentPlayer.isHuman) this.scheduleAiTurnsUntilHuman();
    }
    return true;
  }

  drawBoardBackdrop() {
    const ctx = this.ctx;
    const w = this.boardWidth;
    const h = this.boardHeight;
    const t = this.animTime || 0;

    // Warm-tinted blue ocean — slightly muted/desaturated for Claude feel
    const ocean = ctx.createRadialGradient(w * 0.47, h * 0.48, 50, w * 0.47, h * 0.48, w * 0.62);
    ocean.addColorStop(0, "#5aadcc");
    ocean.addColorStop(0.4, "#4090b0");
    ocean.addColorStop(1, "#2a6a88");
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);

    // Animated caustic light patches
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const cx = w * (0.1 + Math.sin(t * 0.3 + i * 2.1) * 0.08 + (i % 4) * 0.22);
      const cy = h * (0.1 + Math.cos(t * 0.25 + i * 1.7) * 0.06 + Math.floor(i / 4) * 0.3);
      const r = 30 + Math.sin(t * 0.6 + i * 3.2) * 15;
      const alpha = 0.025 + Math.sin(t * 0.8 + i * 1.5) * 0.015;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 250, 230, ${alpha})`;
      ctx.fill();
    }
    ctx.restore();

    // Flowing wave lines
    ctx.strokeStyle = "rgba(255, 248, 230, 0.05)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 18; i++) {
      const yBase = h * 0.05 + i * (h / 16);
      const phase = t * 0.4 + i * 0.7;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = yBase + Math.sin(x / 90 + phase) * 3.5 + Math.sin(x / 45 + phase * 1.3) * 2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Returns bezier control points for a wobbly edge between two points.
  // Uses midpoint-seeded hash so shared edges between hexes always match.
  _wobblyEdge(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5;
    const edgeSeed1 = Math.sin(mx * 0.173 + my * 0.291) * 43758.5453;
    const edgeSeed2 = Math.sin(mx * 0.317 + my * 0.119) * 23421.6312;
    const w1 = (edgeSeed1 - Math.floor(edgeSeed1) - 0.5) * 6;
    const w2 = (edgeSeed2 - Math.floor(edgeSeed2) - 0.5) * 6;
    const fwd = ax < bx || (ax === bx && ay < by);
    const s1 = fwd ? w1 : -w2;
    const s2 = fwd ? w2 : -w1;
    return {
      cp1x: ax + dx * 0.33 + nx * s1, cp1y: ay + dy * 0.33 + ny * s1,
      cp2x: ax + dx * 0.66 + nx * s2, cp2y: ay + dy * 0.66 + ny * s2,
    };
  }

  drawHexPath(corners, wobbly = false) {
    const ctx = this.ctx;
    ctx.beginPath();
    if (!wobbly) {
      corners.forEach((corner, idx) => {
        if (idx === 0) ctx.moveTo(corner.x, corner.y);
        else ctx.lineTo(corner.x, corner.y);
      });
    } else {
      const n = corners.length;
      corners.forEach((corner, idx) => {
        const next = corners[(idx + 1) % n];
        if (idx === 0) ctx.moveTo(corner.x, corner.y);
        const cp = this._wobblyEdge(corner.x, corner.y, next.x, next.y);
        ctx.bezierCurveTo(cp.cp1x, cp.cp1y, cp.cp2x, cp.cp2y, next.x, next.y);
      });
    }
    ctx.closePath();
  }

  drawTokenPips(hex) {
    if (hex.number == null) return;
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;
    const pips = DICE_WEIGHT[hex.number];
    // v0.76: pips scale with the token (smaller for 2/12) and hang a fixed gap under the digits' baseline
    const ps = 0.75 + 0.25 * (pips / 5);
    const radius = 2.2 * s * ps;
    const spacing = 5.2 * s * ps;
    const startX = hex.center.x - ((pips - 1) * spacing) / 2;
    const fs = Math.round(this.geometry.hexSize * 0.38 * ps);
    const y = hex.center.y + fs * 0.22 + 5.5 * s * ps;
    ctx.fillStyle = hex.number === 6 || hex.number === 8 ? "#be1a1a" : "#18212c";
    for (let i = 0; i < pips; i += 1) {
      ctx.beginPath();
      ctx.arc(startX + i * spacing, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawRoundedRect(x, y, width, height, radius) {
    const ctx = this.ctx;
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  drawHex(hex) {
    const ctx = this.ctx;
    const tileStyle = {
      wood: "#3a7d3a",
      brick: "#c86a42",
      sheep: "#7cc844",
      wheat: "#dab84e",
      ore: "#8a96a8",
      desert: "#dcc58a",
    };
    this.drawHexPath(hex.corners, true);
    ctx.save();
    ctx.shadowColor = "rgba(38, 73, 106, 0.32)";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = hex.lake ? "#4f9fb8" : tileStyle[hex.resource] || RESOURCE_COLORS[hex.resource]; // v1.99.3 the lake is water
    ctx.fill();
    ctx.restore();

    const hxs = this.geometry.hexSize;
    const sc = hxs / 74;
    this.drawHexPath(hex.corners, true);
    const surface = ctx.createLinearGradient(hex.center.x - 38 * sc, hex.center.y - 38 * sc, hex.center.x + 38 * sc, hex.center.y + 38 * sc);
    surface.addColorStop(0, "rgba(255,250,230,0.22)");
    surface.addColorStop(0.5, "rgba(255,255,255,0)");
    surface.addColorStop(1, "rgba(44,24,16,0.12)");
    ctx.fillStyle = surface;
    ctx.fill();

    // Organic texture: soft splotches for watercolor/parchment feel
    ctx.save();
    this.drawHexPath(hex.corners, true);
    ctx.clip();
    for (let i = 0; i < 8; i += 1) {
      const sx = hex.center.x + Math.sin(hex.id * 7.3 + i * 1.9) * 28 * sc;
      const sy = hex.center.y + Math.cos(hex.id * 5.2 + i * 2.2) * 26 * sc;
      const radius = (6 + ((hex.id + i) % 5)) * sc;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = i % 3 === 0 ? "rgba(255,250,230,0.08)" : i % 3 === 1 ? "rgba(44,24,16,0.05)" : "rgba(255,255,255,0.04)";
      ctx.fill();
    }
    ctx.restore();

    this.drawHexPath(hex.corners, true);
    ctx.strokeStyle = "rgba(160, 130, 70, 0.6)";
    ctx.lineWidth = 2.5 * sc;
    ctx.stroke();

    // Tile artwork layer: show clear resource iconography on the board itself.
    this.drawTileArtwork(hex);

    if (hex.number != null) {
      // Scale token + font by dice probability: common numbers (6,8) are bigger, rare (2,12) smaller
      const pips = DICE_WEIGHT[hex.number] || 1;
      const probScale = 0.75 + 0.25 * (pips / 5); // range: 0.80 (2/12) → 1.0 (6/8)
      const tokenR = hxs * 0.36 * probScale;
      ctx.save();
      ctx.shadowColor = "rgba(44, 24, 16, 0.3)";
      ctx.shadowBlur = 8 * sc;
      ctx.shadowOffsetY = 3 * sc;
      ctx.beginPath();
      ctx.arc(hex.center.x, hex.center.y, tokenR, 0, Math.PI * 2);
      const token = ctx.createRadialGradient(hex.center.x - 6 * sc, hex.center.y - 7 * sc, 2 * sc, hex.center.x, hex.center.y, tokenR + 2 * sc);
      token.addColorStop(0, "rgba(255,250,238,0.98)");
      token.addColorStop(1, "rgba(232,220,200,0.95)");
      ctx.fillStyle = token;
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(hex.center.x, hex.center.y, tokenR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(160, 130, 70, 0.4)";
      ctx.lineWidth = 1.5 * sc;
      ctx.stroke();

      ctx.fillStyle = hex.number === 6 || hex.number === 8 ? "#be1a1a" : "#18212c";
      ctx.font = `bold ${Math.round(hxs * 0.38 * probScale)}px Inter, sans-serif`;
      ctx.textAlign = "center";
      // v0.76: digits sit on their baseline so the pips (drawTokenPips) keep a steady gap below them
      ctx.textBaseline = "alphabetic";
      ctx.fillText(String(hex.number), hex.center.x, hex.center.y + Math.round(hxs * 0.38 * probScale) * 0.22);
      ctx.textBaseline = "middle";
      this.drawTokenPips(hex);
    }

    const label = hex.lake ? "Lake" : hex.resource === "desert" ? "Desert" : RESOURCE_LABEL[hex.resource] || TERRAIN_NAME[hex.resource]; // ⚓ "Gold field"
    ctx.fillStyle = "rgba(44, 24, 16, 0.5)";
    ctx.font = `600 ${Math.round(hxs * 0.12)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, hex.center.x, hex.center.y + hxs * 0.43);

    if (hex.id === this.robberHexId) {
      const s = (hxs / 74) * 0.75;
      ctx.save();
      ctx.translate(hex.center.x, hex.center.y);
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 8 * s;
      ctx.shadowOffsetY = 2 * s;
      ctx.fillStyle = "#1a2030";
      ctx.beginPath();
      ctx.arc(0, -17 * s, 9 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-14 * s, 14 * s);
      ctx.lineTo(-8 * s, -3 * s);
      ctx.lineTo(0, -10 * s);
      ctx.lineTo(8 * s, -3 * s);
      ctx.lineTo(14 * s, 14 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#8a95a5";
      ctx.lineWidth = 1.5 * s;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -17 * s, 9 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawTileArtwork(hex) {
    const ctx = this.ctx;
    const t = this.animTime || 0;
    const pulse = 0.5 + Math.sin(t * 1.2 + hex.id * 0.7) * 0.5;
    const artScale = this.geometry.hexSize / 74;
    ctx.save();
    this.drawHexPath(hex.corners, true);
    ctx.clip();
    ctx.translate(hex.center.x, hex.center.y);
    ctx.scale(artScale, artScale);
    ctx.translate(-hex.center.x, -hex.center.y);

    const cx = hex.center.x;
    const cy = hex.center.y;

    if (hex.resource === "wood") {
      ctx.fillStyle = "rgba(41, 112, 54, 0.26)";
      ctx.fillRect(cx - 40, cy - 5, 80, 34);
      const drawTree = (x, y, s, swaySeed) => {
        const sway = Math.sin(t * 1.8 + swaySeed) * 1.3;
        ctx.fillStyle = "rgba(35, 108, 49, 0.68)";
        ctx.beginPath();
        ctx.moveTo(x + sway * 0.3, y - 14 * s);
        ctx.lineTo(x - 11 * s + sway, y + 4 * s);
        ctx.lineTo(x + 11 * s + sway, y + 4 * s);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(74, 149, 78, 0.72)";
        ctx.beginPath();
        ctx.moveTo(x + sway * 0.24, y - 8 * s);
        ctx.lineTo(x - 9 * s + sway, y + 8 * s);
        ctx.lineTo(x + 9 * s + sway, y + 8 * s);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(85, 58, 28, 0.62)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + sway * 0.2, y + 8 * s);
        ctx.lineTo(x + sway * 0.2, y + 15 * s);
        ctx.stroke();
      };
      drawTree(cx - 18, cy + 13, 0.9, hex.id * 0.8);
      drawTree(cx, cy + 6, 1.05, hex.id * 1.1 + 2);
      drawTree(cx + 18, cy + 12, 0.88, hex.id * 1.4 + 4);
    } else if (hex.resource === "brick") {
      ctx.fillStyle = "rgba(166, 83, 51, 0.34)";
      ctx.fillRect(cx - 34, cy + 5, 68, 26);
      ctx.fillStyle = "rgba(194, 102, 65, 0.72)";
      ctx.fillRect(cx - 27, cy + 2, 54, 8);
      ctx.fillRect(cx - 31, cy + 10, 24, 8);
      ctx.fillRect(cx - 3, cy + 10, 24, 8);
      ctx.fillRect(cx - 23, cy + 18, 24, 8);
      ctx.fillRect(cx + 5, cy + 18, 24, 8);
      ctx.strokeStyle = "rgba(136, 63, 37, 0.62)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx - 27, cy + 2, 54, 8);
      ctx.strokeRect(cx - 31, cy + 10, 24, 8);
      ctx.strokeRect(cx - 3, cy + 10, 24, 8);
      ctx.strokeRect(cx - 23, cy + 18, 24, 8);
      ctx.strokeRect(cx + 5, cy + 18, 24, 8);
      ctx.fillStyle = `rgba(245, 214, 194, ${0.18 + pulse * 0.12})`;
      ctx.fillRect(cx - 29, cy + 2, 6, 24);
    } else if (hex.resource === "sheep") {
      ctx.fillStyle = "rgba(125, 175, 86, 0.28)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 20, 40, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(246, 252, 244, 0.95)";
      const bob = Math.sin(t * 2 + hex.id * 0.9) * 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 12 + bob, 14, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - 11, cy + 10 + bob, 6, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + 11, cy + 10 + bob, 6, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(58, 71, 88, 0.72)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 14 + bob, 5.5, 4.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(58, 71, 88, 0.7)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy + 18);
      ctx.lineTo(cx - 4, cy + 24);
      ctx.moveTo(cx + 4, cy + 18);
      ctx.lineTo(cx + 4, cy + 24);
      ctx.stroke();
    } else if (hex.resource === "wheat") {
      ctx.fillStyle = "rgba(170, 132, 44, 0.24)";
      ctx.fillRect(cx - 42, cy + 3, 84, 32);
      ctx.strokeStyle = "rgba(183, 145, 45, 0.55)";
      ctx.lineWidth = 1;
      const wave = Math.sin(t * 1.8 + hex.id * 0.5) * 2.4;
      for (let i = -35; i <= 35; i += 9) {
        ctx.beginPath();
        ctx.moveTo(cx + i, cy + 4);
        ctx.lineTo(cx + i + 10 + wave, cy + 33);
        ctx.stroke();
      }
      const stalk = (x, y, sway) => {
        ctx.strokeStyle = "rgba(129, 95, 25, 0.78)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + sway, y + 16);
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y + 4);
        ctx.lineTo(x - 4 + sway, y + 7);
        ctx.moveTo(x, y + 8);
        ctx.lineTo(x + 4 + sway, y + 11);
        ctx.stroke();
      };
      stalk(cx - 10, cy + 6, wave * 0.35);
      stalk(cx, cy + 4, wave * 0.42);
      stalk(cx + 10, cy + 6, wave * 0.3);
    } else if (hex.resource === "ore") {
      ctx.fillStyle = "rgba(108, 122, 145, 0.35)";
      ctx.beginPath();
      ctx.moveTo(cx - 34, cy + 28);
      ctx.lineTo(cx - 16, cy + 8);
      ctx.lineTo(cx - 3, cy + 20);
      ctx.lineTo(cx + 12, cy + 2);
      ctx.lineTo(cx + 34, cy + 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(125, 141, 165, 0.62)";
      ctx.beginPath();
      ctx.moveTo(cx - 28, cy + 28);
      ctx.lineTo(cx - 12, cy + 10);
      ctx.lineTo(cx - 2, cy + 21);
      ctx.lineTo(cx + 10, cy + 8);
      ctx.lineTo(cx + 27, cy + 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(220, 229, 240, 0.72)";
      ctx.beginPath();
      ctx.moveTo(cx + 5, cy + 10);
      ctx.lineTo(cx + 10, cy + 8);
      ctx.lineTo(cx + 14, cy + 13);
      ctx.closePath();
      ctx.fill();
      const glint = 0.22 + pulse * 0.33;
      ctx.fillStyle = `rgba(255,255,255,${glint})`;
      ctx.beginPath();
      ctx.arc(cx - 6, cy + 12, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 9, cy + 16, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (hex.lake) {
      const sc = this.geometry.hexSize / 74;
      ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = Math.max(1.5, 2.2 * sc); ctx.lineCap = "round"; // two ripples
      [[-18, -4], [6, 14]].forEach(([dx, dy]) => { ctx.beginPath(); ctx.moveTo(cx + (dx - 16) * sc, cy + dy * sc); ctx.quadraticCurveTo(cx + (dx - 8) * sc, cy + (dy - 7) * sc, cx + dx * sc, cy + dy * sc); ctx.quadraticCurveTo(cx + (dx + 8) * sc, cy + (dy + 7) * sc, cx + (dx + 16) * sc, cy + dy * sc); ctx.stroke(); });
    } else if (hex.resource === "desert") {
      const dune = ctx.createLinearGradient(cx - 36, cy + 16, cx + 36, cy + 38);
      dune.addColorStop(0, "rgba(188, 147, 70, 0.58)");
      dune.addColorStop(1, "rgba(154, 118, 48, 0.34)");
      ctx.fillStyle = dune;
      ctx.beginPath();
      ctx.moveTo(cx - 42, cy + 26);
      ctx.bezierCurveTo(cx - 20, cy + 8, cx + 3, cy + 42, cx + 44, cy + 19);
      ctx.lineTo(cx + 44, cy + 42);
      ctx.lineTo(cx - 42, cy + 42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(129, 96, 36, 0.55)";
      ctx.fillRect(cx + 14, cy - 7, 4, 14);
      ctx.fillRect(cx + 10, cy - 1, 12, 4);
      ctx.fillRect(cx + 16, cy - 12, 2, 5);
      ctx.fillRect(cx + 13, cy - 9, 8, 2);
      ctx.strokeStyle = `rgba(184, 140, 72, ${0.18 + pulse * 0.2})`;
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i += 1) {
        const y = cy + 4 + i * 7;
        ctx.beginPath();
        ctx.moveTo(cx - 34, y);
        ctx.bezierCurveTo(cx - 20, y - 4, cx + 8, y + 4, cx + 30, y - 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Classic harbours (v0.78): the same pill as the themed boards (harbourBadges) — the resource glyph (the card
   *  icon without its coloured tile, so a brick harbour never reads as a red player) beside the ratio in bold, or
   *  just "3:1"; two piers to the coast corners, each with a small accent dot 12.5 px out (v0.86, see pierDot; none on
   *  a corner that holds a piece). */
  drawPorts() {
    const ctx = this.ctx, g = this.geometry, u = g.hexSize / 100, s = harbourScale(this);
    const portColor = { wood: "#4a7c3f", brick: "#b5532e", sheep: "#5f9a36", wheat: "#b8931f", ore: "#6a7588", any: "#3d5f72" };
    if (!this._portImgs) {
      this._portImgs = {};
      // the card icons sit on a coloured rounded tile: drop the tile (the first two <rect>s), keep the glyph
      Object.entries(RESOURCE_ICON_PATH).forEach(([r, src]) => {
        const im = new Image(); im.onload = () => this.render?.(); this._portImgs[r] = im;
        fetch(src).then((res) => res.text()).then((svg) => { im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace(/<rect x="4" y="4"[^>]*\/>/, "").replace(/<rect x="8" y="8"[^>]*\/>/, "")); }).catch(() => { im.src = src; });
      });
    }
    const badges = harbourBadges(this, s);
    this.ports.forEach((port, pi) => {
      const q = badges[pi]; if (!q) return;
      const W = q.w * u, H = q.h * u;
      let bx = g.centerX + q.x * u, by = g.centerY + q.y * u;
      // zoomed in: keep the whole pill on screen (its piers follow)
      const shift = this._keepOnScreen(bx - W / 2, by - H / 2, W, H);
      bx += shift.x; by += shift.y;
      const P = (x, y) => [bx + (x - q.x) * u, by + (y - q.y) * u];
      const color = portColor[port.type] || portColor.any;
      const W2 = (p) => ({ x: g.centerX + p.x * u, y: g.centerY + p.y * u });
      const pairs = q.piers.map(([n, e, kn]) => [W2(n), P(e[0], e[1]), kn && W2({ x: kn[0], y: kn[1] })]);
      ctx.save();
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      pairs.forEach(([n, e, kn]) => {
        ctx.beginPath(); ctx.moveTo(n.x, n.y); if (kn) ctx.lineTo(kn.x, kn.y); ctx.lineTo(e[0], e[1]);
        ctx.strokeStyle = "#6b5236"; ctx.lineWidth = 6 * s * u; ctx.stroke();
        ctx.strokeStyle = "#c9a874"; ctx.lineWidth = 3.4 * s * u; ctx.stroke();
      });
      q.piers.forEach((pr) => {
        if (g.nodes[pr[0].id]?.structure) return;
        const t = pierDot(pr, u * (this._fitScale || this.view.scale || 1), q), w = W2(t);
        if (t.hidden) return;
        drawPierDot(ctx, { x: w.x, y: w.y, r: t.r * u, ri: t.ri * u }, color, "rgba(245, 239, 228, .95)");
      });
      // pill: cream, the resource colour only as an outline accent
      ctx.shadowColor = "rgba(15, 23, 34, 0.35)"; ctx.shadowBlur = 5 * s * u; ctx.shadowOffsetY = 2 * s * u;
      this.drawRoundedRect(bx - W / 2, by - H / 2, W, H, (q.r) * u);
      ctx.fillStyle = q.icon ? "#f5efe4" : "#F7F1E3"; ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = q.icon ? color : "#b9a786"; ctx.lineWidth = (q.icon ? 2.4 : 1.6) * s * u; ctx.stroke();
      if (this.sea) { // ⚓ v0.94: a dark rim so the pill's edge reads >= 3:1 on the bright sea (as on the themed boards)
        const rw = 2.4 / (this.view.scale || 1);
        this.drawRoundedRect(bx - W / 2 - rw / 2, by - H / 2 - rw / 2, W + rw, H + rw, q.r * u + rw / 2);
        ctx.strokeStyle = "#123238"; ctx.lineWidth = rw; ctx.stroke();
      }
      if (q.icon) {
        const [ix, iy] = P(q.icon.x, q.icon.y), is = q.icon.size * u * 1.2;
        const im = this._portImgs[port.type];
        if (im && im.complete && im.naturalWidth) {
          // the glyph as a solid silhouette in the resource colour (cached per type)
          this._portGlyphs = this._portGlyphs || {};
          let gc = this._portGlyphs[port.type];
          if (!gc) {
            gc = document.createElement("canvas"); gc.width = gc.height = 128;
            const x2 = gc.getContext("2d"); x2.drawImage(im, 0, 0, 128, 128);
            x2.globalCompositeOperation = "source-in"; x2.fillStyle = color; x2.fillRect(0, 0, 128, 128);
            this._portGlyphs[port.type] = gc;
          }
          ctx.drawImage(gc, ix - is / 2, iy - is / 2, is, is);
        }
      }
      const [tx, ty] = P(q.text.x, q.text.y);
      ctx.fillStyle = "#1a3a52"; ctx.font = `800 ${q.text.size * u}px Inter, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.fillText(port.type === "any" ? "3:1" : "2:1", tx, ty);
      ctx.restore();
    });
  }

  /** World-space offset that moves a world-space box fully inside the visible part of the canvas (6px margin). */
  _keepOnScreen(x, y, w, h) {
    const k = this.view.scale || 1;
    const M = 6;
    // visible part of the canvas, in canvas units (the canvas can be wider than the screen)
    let minX = M, maxX = this.boardWidth - M, minY = M, maxY = this.boardHeight - M;
    const r = this.canvas.getBoundingClientRect();
    if (r.width) {
      const ux = this.boardWidth / r.width, uy = this.boardHeight / r.height;
      minX = Math.max(minX, (M - r.left) * ux); maxX = Math.min(maxX, (window.innerWidth - M - r.left) * ux);
      minY = Math.max(minY, (M - r.top) * uy); maxY = Math.min(maxY, (window.innerHeight - M - r.top) * uy);
    }
    const a = this.worldToScreen(x, y), bw = w * k, bh = h * k;
    let dx = 0, dy = 0;
    if (bw <= maxX - minX) { if (a.x < minX) dx = minX - a.x; else if (a.x + bw > maxX) dx = maxX - (a.x + bw); }
    if (bh <= maxY - minY) { if (a.y < minY) dy = minY - a.y; else if (a.y + bh > maxY) dy = maxY - (a.y + bh); }
    return { x: dx / k, y: dy / k };
  }

  drawNodeDots() {
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;
    this.geometry.nodes.forEach((node) => {
      if (node.owner != null) return;
      ctx.beginPath();
      ctx.arc(node.x, node.y, 3.5 * s, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(240, 235, 220, 0.45)";
      ctx.fill();
      ctx.strokeStyle = "rgba(196, 162, 101, 0.3)";
      ctx.lineWidth = 0.8 * s;
      ctx.stroke();
    });
  }

  /** Legal spots while the human places something (setup or build mode), or null. Shared by both renderers. */
  /** Legal spots for the current placement: settlement nodes, city nodes (own settlements), roads. */
  _legalPlacementSpots() {
    const player = this.currentPlayer;
    if (!player?.isHuman || this.winner) return null;
    const nodes = [], cities = [], edges = [];
    const g = this.geometry;
    if (this.setupPhase) {
      if (!this.setupAction) return null;
      if (this.setupAction === "settlement") nodes.push(...this.api.spots(player.id).settlement);
      else if (this.setupAction === "road" && this.lastSetupNodeId != null && this.sea) return { nodes, cities, ...this._seaSetupSpots(player), type: "road" }; // ⚓
      else if (this.setupAction === "road" && this.lastSetupNodeId != null) edges.push(...this.api.spots(player.id).road);
      return { nodes, cities, edges, type: this.setupAction };
    }
    const type = this.pendingAction;
    if (!type || type === "robber") return null;
    if (type === "moveShip") return { nodes, cities, edges, ships: this.sea?.moveSel?.targets || [], type }; // ⚓
    const free = this.freeRoadsRemaining > 0;
    const all = type === "build" && !free;
    const ships = [];
    const S = this.api.spots(player.id, { free }); // the legal spots are the engine's
    if (type === "settlement" || all) nodes.push(...S.settlement);
    if (type === "city" || all) cities.push(...S.city);
    if (type === "road" || all || (type === "build" && free)) edges.push(...S.road);
    // ⚓ Seafarers: ship spots (a coast edge that also takes a road is shown as a road spot)
    if (this.sea && (type === "ship" || all || free)) S.ship.forEach((id) => { if (type === "ship" || !edges.includes(id)) ships.push(id); });
    // v0.84 auto-glow (phones): calm — roads / ships only light up while no settlement or city can be built
    if (all && this.isMobileLayout && this.trayMode !== "build" && (nodes.length || cities.length)) return { nodes, cities, edges: [], ships: [], type, calm: true };
    return { nodes, cities, edges, ships, type };
  }

  /** v0.82: no land dim while placing any more (kept as a no-op for the draw order). */
  _dimForPlacement() { this._dimFrom = null; }

  /** Classic board: legal spots only, kept quiet (v0.82, as on the themed boards): a thin soft white ring with a
   *  small dot of your colour at each corner, thin faint dashes in your colour for roads; only a very slow faint
   *  opacity drift (none with reduced motion). Tap targets are unchanged. */
  drawBuildableHighlights() {
    const spots = this._legalPlacementSpots();
    if (!spots) return;
    const ctx = this.ctx;
    const px = 1 / (this.view.scale || 1); // world units per CSS pixel
    const cb = this.confirmBuild;
    const pc = this._classicPc(this.currentPlayer.id);
    const now = performance.now(), key = `${spots.type}:${spots.nodes.join(",")}:${(spots.cities || []).join(",")}:${spots.edges.join(",")}`;
    if (key !== this._spotKey) { this._spotKey = key; this._spotStart = now; }
    const reduced = motionReduced();
    const e = reduced ? 1 : Math.min(1, (now - this._spotStart) / 500);
    const br = reduced ? 0.5 : 0.5 - 0.5 * Math.cos(((now - this._spotStart) / 3600) * Math.PI * 2);
    const fade = e * (0.82 + 0.18 * br);
    const busy = spots.nodes.length + (spots.cities || []).length > 20 ? [0.5, 0.7] : [1, 1]; // set-up: quieter dots
    // v0.84: one piece chosen on the build card: its spots a little stronger (ring, dot, dashes)
    const k = !this.setupPhase && ["road", "settlement", "city", "ship"].includes(spots.type) ? 1.35 : 1;
    ctx.save();
    ctx.lineCap = "round";
    spots.edges.forEach((id) => {
      if (cb && cb.type === "road" && cb.id === id) return;
      const [a, b] = this.geometry.edges[id].nodes.map((n) => this.geometry.nodes[n]);
      const t = 0.22, ax = a.x + (b.x - a.x) * t, ay = a.y + (b.y - a.y) * t, bx = b.x - (b.x - a.x) * t, by = b.y - (b.y - a.y) * t;
      ctx.globalAlpha = Math.min(1, 0.75 * k) * fade; ctx.setLineDash([4 * px, 5 * px]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
      ctx.strokeStyle = pc.base; ctx.lineWidth = 2.5 * k * px; ctx.stroke();
    });
    ctx.setLineDash([]);
    [...spots.nodes.map((id) => [id, false]), ...(spots.cities || []).map((id) => [id, true])].forEach(([id, isCity]) => {
      if (cb && cb.id === id && cb.type !== "road") return;
      const n = this.geometry.nodes[id];
      const r = isCity ? 15 * px : 7 * px;
      ctx.globalAlpha = fade;
      if (!this.setupPhase) { // v2.0.38 your turn's spots read clearly (as on the themed boards, see board-renderer drawPlacement)
        const R = isCity ? r : 9 * px * (k > 1 ? 1.12 : 1);
        const halo = ctx.createRadialGradient(n.x, n.y, R * 0.4, n.x, n.y, R + 7 * px);
        halo.addColorStop(0, "rgba(255,255,255,.55)"); halo.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(n.x, n.y, R + 7 * px, 0, Math.PI * 2); if (isCity) ctx.arc(n.x, n.y, R, 0, Math.PI * 2, true); ctx.fill(); // a city: the house stays clear
        ctx.beginPath(); ctx.arc(n.x, n.y, R, 0, Math.PI * 2); ctx.lineWidth = 4.6 * px; ctx.strokeStyle = "rgba(16,22,28,.62)"; ctx.stroke();
        ctx.lineWidth = 2.6 * px; ctx.strokeStyle = "#fff"; ctx.stroke();
        if (!isCity) { ctx.beginPath(); ctx.arc(n.x, n.y, 4.2 * px, 0, Math.PI * 2); ctx.fillStyle = pc.base; ctx.fill(); ctx.lineWidth = 1.6 * px; ctx.strokeStyle = "#fff"; ctx.stroke(); }
        return;
      }
      ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = k > 1 ? "rgba(255, 255, 255, 0.82)" : "rgba(255, 255, 255, 0.55)"; ctx.lineWidth = 1.5 * k * px; ctx.stroke();
      if (!isCity) {
        ctx.globalAlpha = fade * busy[0];
        ctx.beginPath(); ctx.arc(n.x, n.y, 3 * busy[1] * (k > 1 ? 1.2 : 1) * px, 0, Math.PI * 2); ctx.fillStyle = pc.base; ctx.fill();
        ctx.strokeStyle = pc.line; ctx.lineWidth = 0.8 * px; ctx.stroke();
      }
    });
    ctx.restore();
  }


  drawRoads() {
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;
    ctx.lineCap = "round";
    this.geometry.edges.forEach((edge) => {
      const [a, b] = edge.nodes;
      const p1 = this.geometry.nodes[a];
      const p2 = this.geometry.nodes[b];
      const cp = this._wobblyEdge(p1.x, p1.y, p2.x, p2.y);

      if (edge.owner == null) {
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.bezierCurveTo(cp.cp1x, cp.cp1y, cp.cp2x, cp.cp2y, p2.x, p2.y);
        ctx.strokeStyle = "rgba(255, 248, 230, 0.1)";
        ctx.lineWidth = 2 * s;
        ctx.setLineDash([5 * s, 4 * s]);
        ctx.stroke();
        ctx.setLineDash([]);
        return;
      }

      // v0.79: the themed boards' road (src/themes/board-renderer.js strokeRoad) on the hand-drawn curve: a soft
      // shadow, a light rim, the piece's dark line, its base colour and a light top stroke, sized like the themed pieces
      const pc = this._classicPc(edge.owner), w = (this.isMobileLayout ? 1.25 : 1.05) * 0.74 * s; // 0.74·s = one art unit
      // v0.82: each road is its own piece — the curve stops short of both nodes (cap radius + a small joint, as on the
      // themed boards), so neighbouring roads never melt into one stroke
      const L = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1, t0 = Math.min(0.3, (7 * w + 4 * 0.74 * s) / L), t1 = 1 - t0;
      const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const sub = (P, ta, tb) => { // de Casteljau: the part of the cubic between ta and tb
        const split = (Q, t) => { const a = lerp(Q[0], Q[1], t), b = lerp(Q[1], Q[2], t), c = lerp(Q[2], Q[3], t), d = lerp(a, b, t), e = lerp(b, c, t), f = lerp(d, e, t); return [[Q[0], a, d, f], [f, e, c, Q[3]]]; };
        const right = split(P, ta)[1]; return split(right, (tb - ta) / (1 - ta))[0]; };
      const C = sub([{ x: p1.x, y: p1.y }, { x: cp.cp1x, y: cp.cp1y }, { x: cp.cp2x, y: cp.cp2y }, { x: p2.x, y: p2.y }], t0, t1);
      const curve = () => { ctx.beginPath(); ctx.moveTo(C[0].x, C[0].y); ctx.bezierCurveTo(C[1].x, C[1].y, C[2].x, C[2].y, C[3].x, C[3].y); };
      ctx.save(); ctx.translate(1.5 * s, 2.6 * s); curve(); ctx.strokeStyle = "rgba(13, 17, 25, 0.35)"; ctx.lineWidth = 16 * w; ctx.stroke(); ctx.restore();
      // v0.96: a dark outline >= 1.5 css px each side in a white halo, as on the themed boards
      const cpx = (this.pixelRatio || 1) / Math.abs(ctx.getTransform().a), outer = Math.max(14 * w, 10 * w + 2 * PIECE_OUTLINE_PX * cpx);
      curve(); ctx.strokeStyle = pieceHalo(false); ctx.lineWidth = outer + PIECE_HALO_PX * cpx; ctx.stroke();
      curve(); ctx.strokeStyle = pc.line; ctx.lineWidth = outer; ctx.stroke();
      curve(); ctx.strokeStyle = pc.base; ctx.lineWidth = 10 * w; ctx.stroke();
      ctx.save(); ctx.translate(-0.6 * s, -1 * s); ctx.globalAlpha = 0.85; curve(); ctx.strokeStyle = pc.light; ctx.lineWidth = 2.2 * w; ctx.stroke(); ctx.restore();
    });

  }

  drawStructures() {
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;

    // v0.81: the legal spots (setup and build mode) are drawn once, by drawBuildableHighlights (no blue blink here)
    // v0.79: the themed boards' pieces (Sunny Island house / city specs, drawn with the same drawSpec) in the seat's
    // piece shades, at the themed size (one art unit = 0.74·s here; the themed renderer's piece scale 1.34 / 1.12)
    const BP = this.theme.boardPieces;
    this.geometry.nodes.forEach((node) => {
      if (node.owner == null || node.structure == null) return;
      const pc = this._classicPc(node.owner);
      const isCity = node.structure === "city";
      const k = 0.74 * s * (this.isMobileLayout ? 1.34 : 1.12) * PIECE_GROW; // v0.96: as the themed boards (larger, outlined, haloed)
      ctx.save();
      ctx.translate(node.x, node.y);
      ctx.scale(k, k);
      ctx.translate(0, isCity ? BP.cityDy : BP.settlementDy);
      const dk = Math.abs(ctx.getTransform().a), ap = (this.pixelRatio || 1) / dk; // art units per css px
      drawSpec(ctx, outlined(isCity ? BP.city(pc) : BP.settlement(pc), PIECE_OUTLINE_PX * ap), { k: dk, rim: pieceHalo(false), rimW: PIECE_HALO_PX * ap });
      ctx.restore();
    });

    // Draw confirm-build icon above selected spot
    this.drawBuildConfirmIcon();
    this.drawUndoHighlight();
  }

  /** v1.20 the piece that Undo would take back wears a ring while the Undo pill is up. */
  drawUndoHighlight() {
    const u = this.undoState;
    if (!u || u.kind !== "build" || u.dock) return;
    const pos = this.getBuildPosition({ type: u.type, id: u.id });
    if (!pos) return;
    const ctx = this.ctx, s = this.geometry.hexSize / 74;
    const pc = this.players[u.pid]?.color || "#fff";
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.lineWidth = 4 * s;
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath(); ctx.arc(0, 0, 21 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2.5 * s;
    ctx.strokeStyle = pc;
    ctx.setLineDash([5 * s, 4 * s]);
    ctx.beginPath(); ctx.arc(0, 0, 21 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  drawBuildConfirmIcon() {
    if (!this.confirmBuild) return;
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;
    const cb = this.confirmBuild;
    const ic = this.getConfirmIconCenter();
    const cx = ic.x;

    // Position icon above the spot
    const iconY = ic.y;
    const iconR = 16 * s;
    const bounce = Math.sin(Date.now() / 200) * 2 * s;
    const iy = iconY + bounce;

    ctx.save();

    // Shadow
    ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
    ctx.shadowBlur = 8 * s;
    ctx.shadowOffsetY = 2 * s;

    // Circle background
    ctx.beginPath();
    ctx.arc(cx, iy, iconR, 0, Math.PI * 2);
    ctx.fillStyle = "#22a854";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.5 * s;
    ctx.stroke();

    ctx.shadowColor = "transparent";

    // Draw building type icon inside the circle
    ctx.save();
    ctx.translate(cx, iy);
    const iconScale = s * 0.75;
    ctx.scale(iconScale, iconScale);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;

    if (cb.type === "settlement") {
      // Small house shape
      ctx.beginPath();
      ctx.moveTo(-8, 7);
      ctx.lineTo(-8, -1);
      ctx.lineTo(0, -9);
      ctx.lineTo(8, -1);
      ctx.lineTo(8, 7);
      ctx.closePath();
      ctx.fill();
    } else if (cb.type === "city") {
      // City shape
      ctx.beginPath();
      ctx.rect(-10, -4, 20, 12);
      ctx.moveTo(-10, -4);
      ctx.lineTo(0, -13);
      ctx.lineTo(10, -4);
      ctx.closePath();
      ctx.fill();
    } else if (cb.type === "road") {
      // Road: thick diagonal line
      ctx.beginPath();
      ctx.moveTo(-8, 4);
      ctx.lineTo(8, -4);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.stroke();
    } else {
      // Robber: a check mark
      ctx.beginPath();
      ctx.moveTo(-8, 0); ctx.lineTo(-2, 6); ctx.lineTo(9, -7);
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 3.5; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.stroke();
    }
    ctx.restore();

    // Small downward pointer triangle
    ctx.beginPath();
    ctx.moveTo(cx - 6 * s, iy + iconR - 1 * s);
    ctx.lineTo(cx + 6 * s, iy + iconR - 1 * s);
    ctx.lineTo(cx, iy + iconR + 7 * s);
    ctx.closePath();
    ctx.fillStyle = "#22a854";
    ctx.fill();

    ctx.restore();
  }

  getBuildPosition(cb) {
    if (cb.type === "robber") return { ...this.geometry.hexes[cb.id].center };
    if (cb.type === "road" || cb.type === "ship") {
      const edge = this.geometry.edges[cb.id];
      const [a, b] = edge.nodes;
      const p1 = this.geometry.nodes[a];
      const p2 = this.geometry.nodes[b];
      return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    }
    const node = this.geometry.nodes[cb.id];
    return { x: node.x, y: node.y };
  }

  getConfirmIconCenter() {
    if (!this.confirmBuild) return null;
    const s = this.geometry.hexSize / 74;
    const cb = this.confirmBuild;
    const p = this.getBuildPosition(cb);
    // robber: the ✓ floats over the top of the chosen tile
    return { x: p.x, y: p.y - (cb.type === "robber" ? this.geometry.hexSize * 0.55 : 30 * s), r: 16 * s };
  }

  hitTestConfirmIcon(worldX, worldY) {
    // v0.73: phones draw no ✓ on the board (the Place pill confirms), so a finger must never hit an
    // invisible one: its zone sat right above the picked spot and swallowed taps on the corner above
    // a picked road, building the road. Only Place's own synthetic tap (_confirmViaIcon) gets through.
    if (this.isMobileLayout && !this._viaIcon) return false;
    const icon = this.getConfirmIconCenter();
    if (!icon) return false;
    // Use a generous hit radius for touch
    const hitR = icon.r * 1.8;
    const dx = worldX - icon.x;
    const dy = worldY - icon.y;
    return dx * dx + dy * dy <= hitR * hitR;
  }

  drawRobberModeOverlay() {
    if (this.pendingAction !== "robber" || !this.currentPlayer?.isHuman) return;
    const ctx = this.ctx;
    const px = 1 / (this.view.scale || 1);
    const mover = this.currentPlayer;
    const legal = this.api.robberHexes(mover.id);
    const sel = this.confirmBuild?.type === "robber" ? this.confirmBuild.id : null;
    this.geometry.hexes.forEach((hex) => {
      if (!legal.has(hex.id)) {
        // Current robber location / friendly-robber protected: dimmed, not a target
        this.drawHexPath(hex.corners, true);
        ctx.fillStyle = "rgba(10, 25, 35, 0.42)";
        ctx.fill();
        return;
      }
      if (hex.id === sel || hex.id === this.hoverHexId) {
        // v0.82: a thin soft outline on the tile under the finger / the picked one (no heavy white rim)
        this.drawHexPath(hex.corners, true);
        ctx.strokeStyle = "rgba(20, 32, 36, 0.3)";
        ctx.lineWidth = 2 * px;
        ctx.stroke();
      }
    });
  }

  drawRollHighlight() {
    if (!this.highlightRoll) return;
    const elapsed = Date.now() - this.highlightRoll.startTime;
    if (elapsed > 2000) { this.highlightRoll = null; return; }
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;
    const alpha = Math.max(0, 1 - elapsed / 2000);
    const pulse = 0.5 + Math.sin(elapsed / 150) * 0.5;
    const num = this.highlightRoll.number;

    this.geometry.hexes.forEach((hex) => {
      if (hex.number !== num || hex.id === this.robberHexId) return;
      // Glowing border around matching hexes
      this.drawHexPath(hex.corners, true);
      ctx.strokeStyle = `rgba(255, 220, 40, ${alpha * (0.6 + pulse * 0.4)})`;
      ctx.lineWidth = 4 * s;
      ctx.stroke();
      // Bright fill
      this.drawHexPath(hex.corners, true);
      ctx.fillStyle = `rgba(255, 240, 100, ${alpha * 0.12})`;
      ctx.fill();
      // Glow on the number token
      ctx.beginPath();
      ctx.arc(hex.center.x, hex.center.y, this.geometry.hexSize * 0.32, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 200, 0, ${alpha * (0.5 + pulse * 0.5)})`;
      ctx.lineWidth = 3 * s;
      ctx.stroke();
    });
  }

  drawPlacementAnims() {
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;
    const now = Date.now();
    this.placementAnims = this.placementAnims.filter((anim) => {
      const elapsed = now - anim.startTime;
      if (elapsed > 800) return false;

      const t = elapsed / 800; // 0..1
      // Bounce ease: overshoot then settle
      const scale = t < 0.3 ? (t / 0.3) * 1.5 : 1.5 - (t - 0.3) / 0.7 * 0.5;
      const alpha = t < 0.2 ? 1 : 1 - (t - 0.2) / 0.8;
      const color = anim.color || (anim.type === "road" ? "#5ab8d8" : "#dab84e");

      ctx.save();
      ctx.translate(anim.x, anim.y);
      ctx.globalAlpha = alpha * 0.8;

      // Outer expanding ring
      const ringR = 18 * s * scale;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3 * s;
      ctx.stroke();

      // Second softer ring
      ctx.beginPath();
      ctx.arc(0, 0, ringR * 1.3, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha * 0.3;
      ctx.lineWidth = 1.5 * s;
      ctx.stroke();

      // Inner flash
      if (t < 0.25) {
        ctx.globalAlpha = (1 - t / 0.25) * 0.6;
        ctx.beginPath();
        ctx.arc(0, 0, ringR * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 250, 238, 0.8)";
        ctx.fill();
      }

      // Sparkle particles
      if (t < 0.6) {
        const particleAlpha = (1 - t / 0.6) * 0.7;
        for (let i = 0; i < 6; i++) {
          const angle = (i / 6) * Math.PI * 2 + t * 2;
          const dist = ringR * (0.8 + t * 0.5);
          const px = Math.cos(angle) * dist;
          const py = Math.sin(angle) * dist;
          ctx.globalAlpha = particleAlpha;
          ctx.beginPath();
          ctx.arc(px, py, 2 * s, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        }
      }

      ctx.restore();
      return true;
    });
  }

  drawHoverEffects() {
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;
    if (this.hoverHexId != null) {
      const hex = this.geometry.hexes[this.hoverHexId];
      const isRobberMode = this.pendingAction === "robber";
      this.drawHexPath(hex.corners, true);
      ctx.strokeStyle = isRobberMode ? "rgba(220, 50, 50, 0.85)" : "rgba(35, 132, 204, 0.75)";
      ctx.lineWidth = 3 * s;
      ctx.stroke();
      this.drawHexPath(hex.corners, true);
      ctx.fillStyle = isRobberMode ? "rgba(220, 50, 50, 0.15)" : "rgba(76, 175, 255, 0.08)";
      ctx.fill();
    }
    if (this.hoverEdgeId != null) {
      const edge = this.geometry.edges[this.hoverEdgeId];
      const [a, b] = edge.nodes;
      const p1 = this.geometry.nodes[a];
      const p2 = this.geometry.nodes[b];
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = "rgba(39, 201, 255, 0.95)";
      ctx.lineWidth = 6 * s;
      ctx.stroke();
    }
    if (this.hoverNodeId != null) {
      const node = this.geometry.nodes[this.hoverNodeId];
      ctx.beginPath();
      ctx.arc(node.x, node.y, 8 * s, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(39, 201, 255, 0.65)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(node.x, node.y, 8 * s, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(10, 45, 77, 0.8)";
      ctx.lineWidth = 2 * s;
      ctx.stroke();
    }
  }

  drawHoverTooltip() {
    if (!this.hoverTooltip) return;
    // The ✓ tooltip is stale once the confirmation it pointed at is gone
    if (this.hoverTooltip === "Confirm" && !this.confirmBuild) { this.hoverTooltip = ""; return; }
    const ctx = this.ctx;
    const s = this.geometry.hexSize / 74;
    const x = this.hoverPointer.x + 14 * s;
    const y = this.hoverPointer.y - 28 * s;
    ctx.save();
    ctx.font = `700 ${Math.round(12 * s)}px Inter, sans-serif`;
    const width = Math.max(90 * s, ctx.measureText(this.hoverTooltip).width + 16 * s);
    const height = 24 * s;
    this.drawRoundedRect(x, y, width, height, 7 * s);
    ctx.fillStyle = "rgba(15, 42, 69, 0.9)";
    ctx.fill();
    ctx.strokeStyle = "rgba(166, 218, 255, 0.7)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#e8f6ff";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(this.hoverTooltip, x + 8 * s, y + height / 2);
    ctx.restore();
  }

  renderResourceCards() {
    const human = this._me();
    if (!human || !this.resourceCardStrip) return;
    const devCounts = {};
    DEV_CARD_TYPES.forEach((t) => { devCounts[t] = human.devCards[t] + human.newDevCards[t]; });
    devCounts.victoryPoint = human.devVictoryPoints;
    const total = sumResources(human.resources);
    const devTotal = Object.values(devCounts).reduce((a, b) => a + b, 0);
    const lbl = this.handSummary?.parentElement;
    if (lbl?.firstChild?.nodeType === 3) lbl.firstChild.textContent = this.hotseat && !this.handHidden ? `${human.name}'s hand ` : "Your hand ";
    if (this.handSummary) this.handSummary.textContent = `${total} resource card${total === 1 ? "" : "s"} · ${devTotal} development card${devTotal === 1 ? "" : "s"}`;
    this.renderHandBar(human, total, devTotal);
    const pd = this.pendingDiscard?.player === human ? this.pendingDiscard : null;
    this.handArea?.classList.toggle("discarding", !!pd);
    // v0.84: dev cards carry their state in the hand: ready (playable now), new ("next turn"), VP; a tap selects one
    const devState = (t) => (t === "victoryPoint" ? "vp" : human.devCards[t] === 0 ? "next" : this._devReady(human, t) ? "ready" : "held");
    if (this.devSel && !(devCounts[this.devSel] > 0) || this.handHidden || pd) this.devSel = null;
    const devStates = [...DEV_CARD_TYPES, "victoryPoint"].map((t) => (devCounts[t] ? devState(t) : ""));
    this._renderHandTotal(human, total, devTotal, pd);
    this._syncBankLabels();
    const key = JSON.stringify([human.id, this.handHidden, human.resources, devCounts, human.newDevCards, this.theme.id, this.isMobileLayout, pd?.selected || null, this._newDevPulse || null, devStates, this.devSel, this.isRush()]);
    if (key === this._lastHandKey) { this._placeDevBubble(); return; }
    this._lastHandKey = key;
    this._syncTradeSheet();
    const devTypes = [...DEV_CARD_TYPES, "victoryPoint"].filter((t) => devCounts[t] > 0);
    const n = RESOURCES.length + devTypes.length;
    // Mobile: a gentle fan (±3°); desktop ignores the rotation
    const fan = (i) => `--rot:${((i - (n - 1) / 2) * 2.6).toFixed(1)}deg;--dy:${(Math.abs(i - (n - 1) / 2) * 1.6).toFixed(1)}px`;
    // v1.01: the bank's stock of each kind, small and muted under its card (not while the hand is hidden)
    const bk = (r) => (this.handHidden ? "" : this._bankLabelHtml(r));
    let html = RESOURCES.map((r, i) => {
      const c = human.resources[r];
      // 0 of a kind: an empty outlined slot (small icon, name, "0"), never a faded picture that reads as a card you hold
      if (!c) return `<button type="button" class="card empty slot" data-card="${r}" style="${fan(i)}" aria-label="${RESOURCE_LABEL[r]}: none" title="No ${RESOURCE_LABEL[r]}"><span class="slot-ic">${icon(r)}</span><span class="slot-n">0</span><span class="slot-name">${RESOURCE_LABEL[r]}</span>${bk(r)}</button>`;
      if (pd) {
        // discarding: the badge shows what you keep, the tag what goes back
        // v0.81: the card keeps its full count, big; a card you hand back from lifts, with a chip in
        // its own tone ("−2 of 4") and a "−" that puts one back. Tapping a fully picked card puts one back too.
        const sel = pd.selected[r];
        return `<button type="button" class="card dcard${sel ? " marked" : ""}" data-card="${r}" style="${fan(i)}" data-n="${Math.min(c, 4)}" aria-label="${RESOURCE_LABEL[r]}: ${c}${sel ? `, ${sel} to hand back` : ""}" title="Tap to hand back one ${RESOURCE_LABEL[r]}">${cardSvg(r)}<span class="count">${c}</span><span class="rib" aria-hidden="true"><b>${c}</b><span>${RESOURCE_LABEL[r]}</span></span>${sel ? `<span class="dsel"><b>−${sel}</b><small>of ${c}</small><span class="dminus" data-unmark="${r}" role="button" aria-label="Put one ${RESOURCE_LABEL[r]} back">−</span></span>` : ""}${bk(r)}</button>`;
      }
      return `<button type="button" class="card" data-card="${r}" style="${fan(i)}" aria-label="${RESOURCE_LABEL[r]}: ${c}" title="${RESOURCE_LABEL[r]} — tap to trade" data-n="${Math.min(c, 4)}">${cardSvg(r)}<span class="count">${c}</span><span class="rib" aria-hidden="true"><b>${c}</b><span>${RESOURCE_LABEL[r]}</span></span>${bk(r)}</button>`;
    }).join("");
    if (devTypes.length) {
      const when = this.isRush() ? "after roll" : "next turn";
      html += '<span class="sep"></span>' + devTypes.map((t, j) => {
        const st = devState(t);
        const fresh = st === "next";
        const name = DEV_NAME[t];
        const sel = this.devSel === t;
        const tag = st === "vp" ? '<span class="dtag dt-vp" aria-hidden="true">+1 pt</span>' : fresh ? `<span class="dtag dt-nx" aria-hidden="true">${when}</span>` : "";
        const play = sel && st === "ready" ? `<span class="dplay" data-dev-go="${t}" role="button" aria-label="Play ${name}">Play</span>` : "";
        return `<button type="button" class="card dev ds-${st}${fresh ? " new" : ""}${sel ? " dsel-on" : ""}${this._newDevPulse === t ? " drawn" : ""}" data-dev="${t}" style="${fan(RESOURCES.length + j)}" aria-pressed="${sel}" aria-label="${name}: ${devCounts[t]}${fresh ? ` (playable ${when})` : st === "ready" ? " (tap to play)" : ""}" title="${name}: ${CARD_TEXT[t]}${fresh ? ` — playable ${when}` : ""}" data-n="${Math.min(devCounts[t], 4)}">${cardSvg(t)}<span class="count">${devCounts[t]}</span><span class="rib" aria-hidden="true"><b>${devCounts[t]}</b><span>${DEV_SHORT[t] || name}</span></span>${tag}${play}</button>`;
      }).join("");
    }
    this.resourceCardStrip.style.setProperty("--hn", String(n));
    this.resourceCardStrip.toggleAttribute("data-crowd", n >= 8);
    this.resourceCardStrip.toggleAttribute("data-deep", RESOURCES.some((r) => human.resources[r] >= 7)); // v1.87: big stacks: the bank pills step aside
    this.resourceCardStrip.innerHTML = html;
    this.resourceCardStrip.querySelectorAll(".card[data-card]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (this.pendingDiscard?.player === human) {
          if (e.target.closest("[data-unmark]")) this._discardUnmark(el.dataset.card);
          else this._discardMark(el.dataset.card, true);
          return;
        }
        if (!this.currentPlayer?.isHuman || this.phase !== "main" || this.tradeLocked || (this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */ || this.devPick) return;
        const res = el.dataset.card;
        if (human.resources[res] <= 0) return;
        // Open trade with this card picked as "give" (the bank route applies your rate by itself)
        this.toggleBuildSheet(false);
        this.hideDevCardPicker();
        if (this.tradeModal.style.display === "none") this.openTradeModal();
        if (this.tradeModal.style.display === "none") return;
        this.tradeOffer[res] = Math.min(human.resources[res], (this.tradeOffer[res] || 0) + 1);
        if (this.tradeRequest[res]) this.tradeRequest[res] = 0;
        this._clearTradeAnswers();
        this._refreshTradeGrids();
        this.sfx.click();
      });
    });
    this.resourceCardStrip.querySelectorAll(".card[data-dev]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.pendingDiscard || this.devPick) return;
        const t = el.dataset.dev;
        if (e.target.closest("[data-dev-go]") && this.devSel === t) { this._playSelectedDev(t); return; }
        this._selectDev(this.devSel === t ? null : t);
      });
    });
    this._placeDevBubble();
    const strip = this.resourceCardStrip;
    window.requestAnimationFrame(() => this.handArea?.classList.toggle("fits", strip.scrollWidth <= strip.clientWidth + 2));
  }

  /** v1.01: the bank's stock of one resource, under its card in the hand: "[bank] 17", muted; 5 or fewer amber, 0 red. */
  _bankLabelHtml(r) {
    const n = this.bank[r];
    return `<span class="bk-lbl${this._bankLow(n)}" data-bk="${r}" aria-hidden="true">${icon("bank")}<b>${n}</b></span>`;
  }

  _bankLow(n) { return n <= 0 ? " out" : n <= BANK_LOW ? " low" : ""; }

  /** v1.01: keep the labels in step with the bank between hand re-renders (rolls, builds, trades, discards, monopoly…). */
  _syncBankLabels() {
    this.resourceCardStrip?.querySelectorAll(".bk-lbl[data-bk]").forEach((el) => {
      const n = this.bank[el.dataset.bk];
      if (el.__n === n) return;
      el.__n = n;
      const b = el.querySelector("b");
      if (b && b.textContent !== String(n)) b.textContent = n;
      el.className = `bk-lbl${this._bankLow(n)}`;
    });
  }

  /** v0.84: a development card can be played from the hand right now (your turn, the holder's own move). */
  _devReady(human, t) {
    if (!human || t === "victoryPoint" || this.devPick || this.pendingDiscard) return false;
    if (this.hotseat && (this.hsCoverOn != null || this._hsAway() || this.handHidden)) return false;
    if (this._seaHumanBlocked?.()) return false;
    return this.canPlayDevelopmentCard(human, t);
  }

  /** v0.84: tap a development card in the hand: it lifts with its effect in a bubble (and Play when it can be played). */
  _selectDev(t) {
    if (t && (this.pendingDiscard || this.devPick || this.handHidden)) return;
    if (t && this.hotseat && (this.hsCoverOn != null || this._hsAway())) return;
    this._closeHandInfo();
    this.devSel = t || null;
    this.sfx.click();
    this.renderResourceCards();
  }

  _playSelectedDev(t) {
    const human = this._me();
    this.devSel = null;
    if (!this._devReady(human, t)) { this._flashPrompt(this._devWhyNot(t)); this.render(); return; }
    this.handleHumanPlayDevCard(t);
  }

  /** The one-line effect bubble over the selected card (fixed, so it never scrolls with the fan). */
  _placeDevBubble() {
    let b = document.getElementById("devBubble");
    const t = this.devSel;
    const el = t ? this.resourceCardStrip?.querySelector(`.card[data-dev="${t}"]`) : null;
    if (!el) { if (b) b.hidden = true; return; }
    if (!b) {
      b = document.createElement("div");
      b.id = "devBubble"; b.className = "dev-bubble"; b.setAttribute("role", "status");
      (this.app || document.body).appendChild(b);
    }
    const human = this._me();
    const st = t === "victoryPoint" ? "vp" : human.devCards[t] === 0 ? "next" : this._devReady(human, t) ? "ready" : "held";
    const sub = st === "vp" ? "Counts at once" : st === "next" ? `New card · play it ${this.isRush() ? "after the next roll" : "next turn"}` : st === "held" ? this._devWhyNot(t) : "";
    const html = `<b>${DEV_NAME[t]}</b> · ${DEV_EFFECT[t]}${sub ? `<small>${sub}</small>` : ""}`;
    if (b.__html !== html) { b.__html = html; b.innerHTML = html; }
    b.hidden = false;
    b.dataset.state = st;
    const place = () => {
      if (this.devSel !== t || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      // v0.86 landscape phones: the hand is a grid in the side column, so the bubble sits to the card's left
      const side = !!this.isLandscapePhone;
      b.classList.toggle("side", side);
      if (side) {
        const bw = Math.min(b.offsetWidth, r.left - 16), bh = b.offsetHeight;
        const y = Math.max(8, Math.min(window.innerHeight - 8 - bh, r.top + r.height / 2 - bh / 2));
        b.style.left = `${Math.max(8, r.left - 10 - bw)}px`; b.style.top = `${y}px`; b.style.bottom = "auto";
        b.style.setProperty("--ay", `${Math.round(r.top + r.height / 2 - y)}px`);
        return;
      }
      b.style.top = "";
      const W = window.innerWidth, w = Math.min(b.offsetWidth, W - 16);
      const x = Math.max(8, Math.min(W - 8 - w, r.left + r.width / 2 - w / 2));
      b.style.left = `${x}px`;
      b.style.bottom = `${window.innerHeight - r.top + 8}px`;
      b.style.setProperty("--ax", `${Math.round(r.left + r.width / 2 - x)}px`);
    };
    place();
    window.requestAnimationFrame(place);
    window.setTimeout(place, 240); // after the lift transition
  }

  /** v0.84: your totals as a small pill over the hand (the bank + totals popover opens from it). */
  _renderHandTotal(human, total, devTotal, pd) {
    if (!this.handArea) return;
    let el = this.handTotalEl;
    if (!el) {
      el = this.handTotalEl = document.createElement("button");
      el.type = "button"; el.id = "handTotal"; el.className = "hand-total";
      el.addEventListener("click", (e) => { e.stopPropagation(); this._toggleHandInfo(); });
      this.handArea.appendChild(el);
    }
    const limit = this._discardLimit();
    const over = total > limit;
    const who = this.hotseat && !this.handHidden ? human : null;
    const key = [total, devTotal, over, who?.id, who?.name, !!pd, this.handHidden, this.theme?.id].join("|");
    el.hidden = !!pd || !!this.handHidden;
    if (el.__key === key) { if (this._handInfoOpen) this._renderHandInfo(); return; }
    el.__key = key;
    el.classList.toggle("warn", over);
    el.className = `hand-total${over ? " warn" : ""}${who ? ` named pc-${who.id}` : ""}`;
    el.setAttribute("aria-label", `${who ? `${who.name}: ` : ""}${total} resource card${total === 1 ? "" : "s"}, ${devTotal} development card${devTotal === 1 ? "" : "s"}${over ? `, more than ${limit}` : ""}. Tap for the bank`);
    el.innerHTML = `${who ? `<i class="ht-dot" aria-hidden="true"></i><span class="ht-who">${who.name}</span>` : ""}${icon("cards")}<b>${total}</b>${devTotal ? `<span class="ht-dev">${icon("devcard")}<b>${devTotal}</b></span>` : ""}<span class="ht-bank" aria-hidden="true">${icon("bank")}</span>`;
    if (this._handInfoOpen) this._renderHandInfo();
  }

  _toggleHandInfo(open = !this._handInfoOpen) {
    if (open && (this.handHidden || this.pendingDiscard)) return;
    this._handInfoOpen = open;
    if (open) { this.devSel = null; this.renderResourceCards(); this.sfx.click(); }
    this._renderHandInfo();
  }

  _closeHandInfo() { if (this._handInfoOpen) this._toggleHandInfo(false); }

  /** The bank + totals popover: compact labels only (numbers first). */
  _renderHandInfo() {
    let pop = document.getElementById("handInfo");
    const human = this._me();
    if (!this._handInfoOpen || !human || !this.handTotalEl || this.handTotalEl.hidden) { if (pop) pop.hidden = true; this._handInfoOpen = false; return; }
    if (!pop) {
      pop = document.createElement("div");
      pop.id = "handInfo"; pop.className = "hand-info"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Your cards and the bank");
      (this.app || document.body).appendChild(pop);
    }
    const total = sumResources(human.resources);
    const dev = [...DEV_CARD_TYPES.map((t) => [t, human.devCards[t] + human.newDevCards[t]]), ["victoryPoint", human.devVictoryPoints]].filter(([, n]) => n > 0);
    const devTotal = dev.reduce((a, [, n]) => a + n, 0);
    const limit = this._discardLimit();
    const deck = this.devDeck ? this.devDeck.length : 0;
    const mini = (k, n, low, sym = `cardm-${k}`, tip = "") => `<span class="hi-c${low ? " low" : ""}"${tip ? ` title="${tip}"` : ""}><svg class="hi-card" viewBox="0 0 250 350" aria-hidden="true"><use href="#${sym}"/></svg><b>${n}</b></span>`;
    const who = this.hotseat ? `${human.name}` : "You";
    pop.innerHTML = `<div class="hi-h"><span>${who}</span><span class="hi-n${total > limit ? " warn" : ""}">${icon("cards")}<b>${total}</b>${total > limit ? `<small>max ${limit}</small>` : ""}</span><span class="hi-n">${icon("devcard")}<b>${devTotal}</b></span></div>`
      + (dev.length ? `<div class="hi-dev">${dev.map(([t, n]) => `<span>${n > 1 ? `${n}× ` : ""}${t === "victoryPoint" ? "pt" : SHORT_DEV[t]}</span>`).join("")}</div>` : "")
      + `<div class="hi-h hi-bank"><span>${icon("bank")}Bank</span></div>`
      + `<div class="hi-row">${RESOURCES.map((r) => mini(r, this.bank[r], this.bank[r] <= 3)).join("")}<i class="hi-sep" aria-hidden="true"></i>${mini("deck", deck, deck <= 3, "card-back", `${deck} development card${deck === 1 ? "" : "s"} left in the deck`).replace("hi-c", "hi-c hi-deck")}</div>`;
    pop.hidden = false;
    const r = this.handTotalEl.getBoundingClientRect();
    // v0.86 landscape phones: the pill heads the side column, so the popover opens below it, to its left edge
    const below = !!this.isLandscapePhone;
    pop.classList.toggle("below", below);
    if (below) { pop.style.top = `${r.bottom + 8}px`; pop.style.bottom = "auto"; }
    else { pop.style.top = ""; pop.style.bottom = `${window.innerHeight - r.top + 8}px`; }
    const pr = pop.getBoundingClientRect();
    pop.style.setProperty("--ax", `${Math.round(r.left + r.width / 2 - pr.left)}px`);
  }

  /** The preset a hand-tuned bot is closest to (profile sheet, "Custom · like X"). */
  _closestPreset(strategy) {
    return presetHighlight([strategy], AI_PRESETS, Object.keys(AI_STRATEGY_CATEGORIES)).closest;
  }

  renderScoreboard() {
    // Build a key from all visible data — skip re-render if unchanged (preserves tooltip)
    const readyIds = this.rush && !this.setupPhase ? this.rush.ready : null;
    const scoreKey = this.players.map((p, i) =>
      `${i}:${this.displayVictoryPoints(p)}:${sumResources(p.resources)}:${p.settlements.size}:${p.cities.size}:${p.roads.size}:${p.knightsPlayed}:${p.longestRoadLength}:${this.longestRoadHolder}:${this.largestArmyHolder}:${this.currentPlayerIndex}:${p.personality}:${readyIds ? readyIds.includes(p.id) : "-"}:${DEV_CARD_TYPES.reduce((s, t) => s + p.devCards[t] + p.newDevCards[t], 0) + p.devVictoryPoints}`
    ).join("|") + `:${!!this.winner}:${this.isRush()}:${this.theme.id}:${this.setupPhase}:${this._sixKey()}:${this.viewerId}:${this.handHidden}:${avatarAnimOn()}`;
    if (scoreKey === this._lastScoreKey) return;
    this._lastScoreKey = scoreKey;
    const rows = [];
    const chips = [];
    // v2.0.28 only the seats whose row / chip changed are rebuilt, and a seat's avatar (about 95 SVG nodes, two per seat) is kept while its markup is the
    // same: the new HTML carries a placeholder that the old avatar element takes. The full rebuild ran on every bot move and re-parsed and restyled
    // twelve avatars (plus the avatar-anim sweep's forced layout); with six seats it was the largest single cost of a Rush game on a phone.
    const AV = '<i data-avk=""></i>', avRow = [], avChip = [];
    this.players.forEach((player, idx) => {
      const active = idx === (this._hsActiveSeat?.() ?? this._turnOwnerIndex()) && !this.winner && !(this.isRush() && !this.setupPhase);
      const isReady = !!readyIds?.includes(player.id);
      const persona = player.personality ? AI_PRESET_INFO[player.personality] : null;
      const personaBadge = persona
        ? `<span class="persona-badge persona-${player.personality}" title="${persona.label}: ${persona.tagline}">${persona.glyph ? `${persona.glyph} ` : ""}${persona.label}</span>`
        : "";
      const totalCards = sumResources(player.resources);
      const totalDev = DEV_CARD_TYPES.reduce((sum, t) => sum + player.devCards[t] + player.newDevCards[t], 0) + player.devVictoryPoints; // how many is public (VP cards included), only the kind is secret
      const awards = (this.longestRoadHolder === player.id ? (this.sea ? `<span title="Longest trade route (+2 points)">${icon("tradeRoute")}</span>` : `<span title="Longest road (+2 points)">${icon("longestRoad")}</span>`) : "") // ⚓
        + (this.largestArmyHolder === player.id ? `<span title="Largest army (+2 points)">${icon("largestArmy")}</span>` : "");
      const vp = this.displayVictoryPoints(player);
      // knights played and road length only once they mean something (knights > 0, a road of 3+ or the award);
      // v0.75: the award holder's number sits on a gold pill with "+2" (gold: never a seat colour)
      const lr = this.longestRoadHolder === player.id, la = this.largestArmyHolder === player.id;
      const over = totalCards > this._discardLimit();
      const stats = [
        `<span data-stat="cards"${over ? ' class="warn"' : ""} title="${totalCards} resource card${totalCards === 1 ? "" : "s"}${over ? ` (more than ${this._discardLimit()}: hands back half on a 7)` : ""}">${icon("cards")}${totalCards}</span>`,
        totalDev > 0 ? `<span data-stat="dev" title="${totalDev} development card${totalDev === 1 ? "" : "s"}">${icon("devcard")}${totalDev}</span>` : "",
        awardStat("knights", player.knightsPlayed, la, `${player.knightsPlayed} knight${player.knightsPlayed === 1 ? "" : "s"} played${la ? " · Largest army (+2 points)" : ` (${this.largestArmyHolder != null ? this.players[this.largestArmyHolder].knightsPlayed + 1 : 3}+ to take Largest army)`}`, "knight"),
        this.sea // ⚓ Seafarers: the trade route counts roads + ships
          ? awardStat("road", player.longestRoadLength, lr, `Trade route ${player.longestRoadLength}${lr ? " · Longest trade route (+2 points)" : " (5+ to win Longest trade route)"}`, "tradeRoute")
          : awardStat("road", player.longestRoadLength, lr, `Longest road ${player.longestRoadLength}${lr ? " · Longest road (+2 points)" : " (5+ to win Longest road)"}`, "road"),
        this.sea && this.sea.bonus[player.id]?.length ? `<span data-stat="isle" class="award" title="New islands: ${this.sea.bonus[player.id].length} (+${this.sea.bonusVP(player)} points)">${icon("island")}${this.sea.bonus[player.id].length}</span>` : "", // ⚓
      ].filter(Boolean);
      rows.push(`<div class="prow player-card-mini pc-${idx}${active ? " active" : ""}${isReady ? " rush-ready" : ""}" data-seat="${idx}">
        ${(avRow[idx] = this._av(player, "player-avatar"), AV)}
        <div class="nm"><span class="pname">${player.name}${isReady ? '<span class="ready-pill" title="Voted to roll now">Ready</span>' : ""}</span>
          <span class="tag">${this._you(player) ? "Your colony" : player.isHuman ? "Pass &amp; play" : personaBadge}</span>
          <div class="stats">${stats.join("")}<span class="badges">${awards}</span>${this._lbPctHtml?.(idx) || ""}</div></div>
        <div class="vp player-vp" title="Points — tap for details">${vp}<small>points</small></div></div>`);
      // ⚓ v0.94: on the strip chip the new-island count rides on the avatar (a 4th stat overflowed the 360 px chip and
      // was cut off, with the player's name squeezed); the scoreboard row keeps it in its stats line
      const isles = this.sea ? this.sea.bonus[player.id]?.length || 0 : 0;
      const miniStats = stats.slice(1).filter((x) => !x.includes('data-stat="isle"'));
      const isleChip = isles ? `<span class="isle-chip" title="New islands: ${isles} (+${this.sea.bonusVP(player)} points)">${icon("island")}<b>${isles}</b></span>` : "";
      // ⚓ v0.86: at sea (first to 14) your own badge carries the goal: "3/14"; the others stay plain
      const goal = this.sea && player === this._me() && this._seesPrivate(player) ? `<span class="vgoal">/${this.winPoints}</span>` : "";
      // v1.87 ONE chip for 2 to 6 players (no separate 5-6 layout): avatar + points tile on the first row (the tile carries a small
      // star = points, a crown for the single leader, a hammer while the seat builds between turns), the name, then cards + development
      // cards, then knights played + road length. Every number is an icon and a figure of 12 px or more; a tap / long press on the chip names them all.
      // v2.0.31 the tile carries a mark only when it means something: a crown on every leader (ties too), the hammer while the seat
      // builds between turns; the trophy on every tile was noise. The stats use the one flat glyph set (cicon, src/ui-icons.js).
      const lead = (this._sixLeader?.() || []).includes(idx), building = (this._sbpMarkedSeats?.() || []).includes(idx);
      const tileIc = building ? icon("build") : lead ? cicon("crown") : "";
      const chipStats = [
        `<span data-stat="cards"${over ? ' class="warn"' : ""} title="${totalCards} resource card${totalCards === 1 ? "" : "s"}${over ? ` (more than ${this._discardLimit()}: hands back half on a 7)` : ""}">${cicon("cards")}${totalCards}</span>`,
        totalDev > 0 ? `<span data-stat="dev" title="${totalDev} development card${totalDev === 1 ? "" : "s"}">${cicon("devcard")}${totalDev}</span>` : "",
        awardStat("knights", player.knightsPlayed, la, `${player.knightsPlayed} knight${player.knightsPlayed === 1 ? "" : "s"} played${la ? " · Largest army (+2 points)" : ` (${this.largestArmyHolder != null ? this.players[this.largestArmyHolder].knightsPlayed + 1 : 3}+ to take Largest army)`}`, "knight", cicon),
        this.sea // the titles are the scoreboard's (translated); the held award's says "+2 points"
          ? awardStat("road", player.longestRoadLength, lr, `Trade route ${player.longestRoadLength}${lr ? " · Longest trade route (+2 points)" : " (5+ to win Longest trade route)"}`, "road", cicon)
          : awardStat("road", player.longestRoadLength, lr, `Longest road ${player.longestRoadLength}${lr ? " · Longest road (+2 points)" : " (5+ to win Longest road)"}`, "road", cicon),
      ];
      const pickStat = (k) => chipStats.find((x) => x.includes(`data-stat="${k}"`)) || "";
      chips.push(`<div class="pchip pc-${idx}${active ? " active" : ""}${isReady ? " ready" : ""}${lead ? " leader" : ""}${building ? " building" : ""}" data-seat="${idx}"${this._tradeVerdict?.(idx) ? ` data-trade="${this._tradeVerdict(idx)}"` : ""} role="button" tabindex="0" aria-label="${player.name}: ${vp} points${goal ? ` of ${this.winPoints}` : ""}, ${totalCards} cards, ${totalDev} development cards${lead ? ", in the lead" : ""}${building ? ", building" : ""}${profileLabel(this, player)}${this._lbAria?.(idx) || ""}"${player.fullName && !player.isHuman ? ` title="${player.fullName}"` : ""}>
        <div class="row">${(avChip[idx] = framedAvatar(this, player), AV)}<div class="vpn${goal ? " goal" : ""}${lead ? " lead" : ""}"${lead ? ' title="In the lead"' : ""}><b>${vp}${goal}</b>${tileIc ? `<i class="vpi" title="${building ? "Building between turns" : "In the lead"}">${tileIc}</i>` : ""}</div>${this._lbPctHtml?.(idx) || ""}</div>
        <div class="pn">${player.short || player.name}</div>
        <div class="mini main">${pickStat("cards")}${pickStat("dev")}</div>
        <div class="mini feats">${pickStat("knights")}${pickStat("road")}</div>${isleChip}</div>`);
    });
    const changed = this._patchSeats("sb", this.scoreboard, rows, avRow);
    const goal = this.scoreboard.parentElement?.querySelector("h2 .sub");
    if (goal && /points wins/.test(goal.textContent)) goal.textContent = `First to ${this.winPoints} points wins${this.sea ? " · " + this.seaLabel() : ""}`; // ⚓ 14 at sea
    if (this.playerStrip) {
      // 5–6 players: six compact chips in one row (src/six-ui.js)
      changed.push(...this._patchSeats("st", this.playerStrip, chips, avChip));
      this.playerStrip.style.setProperty("--n", this.players.length);
      this._sixStripAttrs();
      this._chipMotion();
    }
    const wire = (el) => {
      const player = this.players[Number(el.dataset.seat)];
      const vpEl = el.querySelector(".player-vp");
      if (vpEl) {
        vpEl.style.cursor = "help";
        vpEl.addEventListener("mouseenter", () => this._showVPTooltip(player, vpEl));
        vpEl.addEventListener("mouseleave", () => this._hideVPTooltip());
      }
      // v1.87 long press (or right click) on any chip: the numbers explained (cards, dev cards, knights, road, points) — on a bot's chip a tap opens its profile
      if (el.classList.contains("pchip")) {
        let lp = null, fired = false;
        const stop = () => { clearTimeout(lp); lp = null; };
        el.addEventListener("pointerdown", () => { fired = false; stop(); lp = setTimeout(() => { fired = true; this._showVPTooltip(player, el); setTimeout(() => this._hideVPTooltip(), 6000); }, 480); });
        ["pointerup", "pointercancel", "pointerleave", "pointermove"].forEach((t) => el.addEventListener(t, (ev) => { if (t === "pointermove" && Math.abs(ev.movementX || 0) + Math.abs(ev.movementY || 0) < 3) return; stop(); }));
        el.addEventListener("click", (e) => { if (fired) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; } }, true);
        el.addEventListener("contextmenu", (e) => { if (e.pointerType === "touch" || fired) e.preventDefault(); });
      }
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        // v1.89: a tap (not only a long press) on any chip names its numbers; a bot's legend ends in a link to its profile sheet
        if (document.getElementById("vpTooltip")) { this._hideVPTooltip(); return; }
        this._dismissChipHint?.(true);
        this._showVPTooltip(player, el, el.classList.contains("pchip") && profileOf(this, player) ? { profile: true } : null);
        const dismiss = () => { this._hideVPTooltip(); document.removeEventListener("click", dismiss); };
        setTimeout(() => document.addEventListener("click", dismiss, { once: true }), 50);
        setTimeout(() => this._hideVPTooltip(), 4000);
      });
    };
    changed.forEach(wire);
  }

  /**
   * v2.0.28 Put the seats' HTML (each with one avatar placeholder) into `box`: a seat whose HTML and avatar are unchanged keeps its element; a changed one
   * is replaced, keeping its avatar element when the avatar's markup is the same. Anything else in the box (another layout, a new game) rebuilds it all.
   * Returns the new seat elements (to wire).
   */
  _patchSeats(kind, box, htmls, avs) {
    const K = (this._seatC ||= {});
    let C = K[kind];
    const kids = box.children;
    const fresh = !C || C.players !== this.players || C.box !== box || kids.length !== htmls.length || htmls.some((_, i) => kids[i] !== C.el[i]);
    if (fresh) C = K[kind] = { players: this.players, box, html: [], av: [], avEl: [], el: [] };
    const out = [];
    const fill = (el, i) => {
      const ph = el.querySelector("i[data-avk]");
      if (C.avEl[i] && C.av[i] === avs[i]) ph.replaceWith(C.avEl[i]);
      else { ph.insertAdjacentHTML("afterend", avs[i]); const a = ph.nextElementSibling; ph.remove(); C.avEl[i] = a; C.av[i] = avs[i]; }
      C.html[i] = htmls[i]; C.el[i] = el; out.push(el);
    };
    if (fresh) {
      const keep = K["keep" + kind]; // a full rebuild of the same table still reuses the avatars
      if (keep && keep.players === this.players) { C.avEl = keep.avEl; C.av = keep.av; }
      box.innerHTML = htmls.join("");
      [...box.children].forEach(fill);
    } else {
      htmls.forEach((h, i) => {
        if (C.html[i] === h && C.av[i] === avs[i]) return;
        const old = C.el[i];
        old.insertAdjacentHTML("afterend", h);
        const el = old.nextElementSibling;
        old.remove();
        fill(el, i);
      });
    }
    K["keep" + kind] = { players: this.players, avEl: C.avEl, av: C.av };
    return out;
  }

  /** v1.86 motion on the player strip: the chip of the player whose turn it is pulses once, the points pill bumps when the
   *  points change, the card count ticks, a newly held Longest road / Largest army pops in and the strip eases in once per
   *  game. CSS classes on transform / opacity only (themes/coherence.css); reduced motion is handled by the 1 ms rule
   *  in base.css. The previous values are kept per seat, a fresh game (other players or a load) only runs the entrance. */
  _chipMotion() {
    const strip = this.playerStrip; if (!strip) return;
    const prev = this._chipPrev, now = {};
    strip.querySelectorAll("[data-seat]").forEach((el) => {
      const id = el.dataset.seat;
      now[id] = { vp: el.querySelector(".vpn, .sx-vp")?.textContent || "", cards: el.querySelector('[data-stat="cards"]')?.textContent || "", aw: el.querySelectorAll(".award").length, active: el.classList.contains("active") };
    });
    const same = prev && Object.keys(prev).join() === Object.keys(now).join();
    this._chipPrev = now;
    if (!same) {
      // v1.88: the entrance waits for the Home screen to close (it used to play behind it, unseen); tests can replay it with _playStripEntrance()
      if (this.onboardingHold) { this._chipEnterPending = true; return; }
      this._playStripEntrance();
      return;
    }
    const pop = (el, cls) => { if (!el) return; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 800); };
    strip.querySelectorAll("[data-seat]").forEach((el) => {
      const id = el.dataset.seat, a = prev[id], b = now[id];
      if (b.active && !a.active) pop(el, "mo-turn");
      if (b.vp !== a.vp) pop(el.querySelector(".vpn, .sx-vp"), "mo-bump");
      if (b.cards !== a.cards) pop(el.querySelector('[data-stat="cards"]'), "mo-tick");
      if (b.aw > a.aw) pop(el.querySelector(".award"), "mo-award");
    });
  }

  /** The strip's entrance: the chips ease down one after another (~0.7 s). Replayable: `__colonistGame._playStripEntrance()`. */
  _playStripEntrance() {
    const strip = this.playerStrip; if (!strip) return;
    this._chipEnterPending = false;
    window.clearTimeout(this._chipInTimer);
    strip.classList.remove("mo-in");
    void strip.offsetWidth; // restart the animation
    strip.classList.add("mo-in");
    this._chipInTimer = window.setTimeout(() => strip.classList.remove("mo-in"), 1100);
    window.clearTimeout(this._chipHintTimer);
    this._chipHintTimer = window.setTimeout(() => this._showChipHint(), 1300);
  }

  /** v1.89 first game only: one dismissible hint under the strip that the chips explain themselves on a tap. Stored once seen. */
  _showChipHint() {
    const strip = this.playerStrip;
    if (!strip || this.onboardingHold || this.hotseat || document.getElementById("chipHint")) return;
    let seen = false; try { seen = localStorage.getItem("colonist.chipHint") === "1"; } catch (_) { /* private mode */ }
    const r = strip.getBoundingClientRect();
    if (seen || !r.width || !r.height) return;
    try { localStorage.setItem("colonist.chipHint", "1"); } catch (_) { /* private mode */ }
    const tk = document.querySelector(".tkrow, #ticker");
    const top = Math.max(r.bottom, tk ? tk.getBoundingClientRect().bottom : 0) + 6;
    const el = document.createElement("div");
    el.id = "chipHint"; el.className = "chip-hint"; el.setAttribute("role", "status");
    el.style.top = `${top}px`;
    el.innerHTML = `<span class="chip-hint-t">Tap a player to see what the numbers mean</span><button type="button" class="chip-hint-x" aria-label="Dismiss">${icon("close")}</button>`;
    el.querySelector("button").addEventListener("click", () => this._dismissChipHint());
    document.body.appendChild(el);
    this._chipHintGone = window.setTimeout(() => this._dismissChipHint(), 11000);
  }
  _dismissChipHint() {
    window.clearTimeout(this._chipHintGone);
    window.clearTimeout(this._chipHintTimer);
    const el = document.getElementById("chipHint");
    if (el) { el.classList.add("out"); window.setTimeout(() => el.remove(), 260); }
  }

  renderTopPanels() {
    // Header now shows cost reference + bank supply — no player panels needed
  }

  _alignScoreboardToHeader() {
    const header = document.querySelector(".table-header");
    const rail = document.querySelector(".rail-players");
    if (!header || !rail || window.innerWidth > 1080) return;
    const headerH = header.getBoundingClientRect().height;
    rail.style.top = `${headerH}px`;
    // Set board-area padding so canvas starts right below the fixed scoreboard
    const boardArea = document.querySelector(".board-area");
    if (boardArea) {
      const railBottom = headerH + rail.getBoundingClientRect().height;
      const boardTop = boardArea.getBoundingClientRect().top;
      let pad = Math.max(0, railBottom - boardTop + 2);
      // Rush: the compact HUD row sits between the scoreboard and the board
      const hud = this.rushHud;
      if (hud && !hud.hidden) {
        hud.style.top = `${pad + 2}px`;
        pad += hud.getBoundingClientRect().height + 6;
      }
      boardArea.style.paddingTop = `${pad}px`;
    }
  }

  _enrichLogText(text) {
    text = tr(text); // v1.87 the sentence in the app language first (the journal stores English); names stay as they are
    let html = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    // "2 Lumber" → "2 [icon] Lumber"
    RESOURCES.forEach((r) => {
      const regex = new RegExp(`\\b(\\d+)\\s+(${RESOURCE_LABEL[r]}|${RES_NL[r].toLowerCase()})\\b`, "g");
      html = html.replace(regex, (m, n, w) => `${n} ${icon(r)} ${w}`);
    });
    // Player names in their colour: one pass over whole names, the longest first (v1.41: "Super Expert" no longer showed "Expert" inside it as another player)
    const byName = new Map(this.players.filter((p) => p.name).map((p) => [p.name, p]));
    this.players.forEach((p) => { if (p.name && tr(p.name) !== p.name) byName.set(tr(p.name), p); });
    if (byName.size) {
      const alt = [...byName.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
      html = html.replace(new RegExp(`(?<![\\w-])(${alt})(?![\\w-])`, "g"), (m) => { const p = byName.get(m); return p ? `<span class="who pc-${p.id}">${m}</span>` : m; });
    }
    return html;
  }

  /** The journal rows (one or two elements as HTML strings) of one log entry. */
  _logRowsOf(entry, rush) {
    const text = typeof entry === "string" ? entry : entry.text;
    const stamp = rush && entry && Number.isFinite(entry.clock) ? `<span class="time feed-time">${formatClock(entry.clock)}</span>` : "";
    let m = /^Turn (\d+): (.+) rolled (\d+)\.$/.exec(text);
    if (m) return [`<div class="jturn">Turn ${m[1]} · ${m[2]}</div>`, `<div class="jrow">${icon("dice")}<div class="t">${this._enrichLogText(m[2])} rolled <b>${m[3]}</b></div></div>`];
    m = /^Roll #(\d+): rolled (\d+)\.$/.exec(text);
    if (m) return [`<div class="jturn feed-roll">Roll ${m[1]}${stamp ? ` · ${formatClock(entry.clock)}` : ""}</div>`, `<div class="jrow">${icon("dice")}<div class="t">Dice rolled <b>${m[2]}</b></div></div>`];
    const cls = /\bwins?\b/.test(text) ? " win winner" : /^(Session restored|Initial placement|Place your|Now place)/.test(text) ? " dim" : "";
    return [`<div class="jrow${cls}">${icon(this._logIcon(text))}<div class="t">${stamp}${this._enrichLogText(text)}</div></div>`];
  }

  renderLog() {
    const rush = this.isRush();
    const last = this.logEntries[this.logEntries.length - 1];
    const key = `${this.logEntries.length}:${last?.time}:${last?.text}:${rush}:${this.theme.id}:${this.currentPlayerIndex}:${this.phase}`;
    if (key === this._lastLogKey) return;
    this._lastLogKey = key;
    const title = this.railLog?.querySelector("h2");
    if (title && title.dataset.mode !== String(rush)) {
      title.dataset.mode = String(rush);
      title.innerHTML = `${icon("log")}${rush ? "Live feed" : "Journal"} <span class="sub">Newest at the bottom</span>
        <button class="btn ghost icon-only sheet-close" id="journalClose" aria-label="Close journal">${icon("close")}</button>`;
      title.querySelector("#journalClose").addEventListener("click", () => this.toggleLog(false));
    }
    // v1.99: the rows of the lines already on screen are kept; a new line appends its row(s) and the oldest drop off (the full rebuild of up to 40 rows,
    // each with its icon and name-colouring passes, came with every single log line). The full rebuild stays for everything else (a new game, an undo,
    // a language / theme / name change, a line edited in place).
    const win = this.logEntries.slice(rush ? -40 : -30), C = this._logC, el = this.logContainer;
    const sig = `${rush}|${this.theme.id}|${langNow()}|${this.players.map((p) => p.name).join("\u0001")}`;
    let inc = false;
    if (C && C.sig === sig && C.el === el && C.items.length && win.every((e) => e && typeof e === "object")) {
      const old = C.items, j = win.indexOf(old[old.length - 1].e), s0 = old.length - 1 - j;
      if (j >= 0 && s0 >= 0) {
        let ok = el.children.length === old.reduce((n, it) => n + it.n, 0);
        for (let i = 0; ok && i <= j; i++) { const it = old[s0 + i]; if (win[i] !== it.e || win[i].text !== it.text || win[i].clock !== it.clock) ok = false; }
        if (ok) {
          let drop = 0; for (let i = 0; i < s0; i++) drop += old[i].n;
          while (drop-- > 0) el.removeChild(el.firstChild);
          const items = old.slice(s0), rows = [];
          for (let i = j + 1; i < win.length; i++) { const r = this._logRowsOf(win[i], rush); rows.push(...r); items.push({ e: win[i], text: win[i].text, clock: win[i].clock, n: r.length }); }
          if (rows.length) el.insertAdjacentHTML("beforeend", rows.join(""));
          C.items = items; inc = true;
        }
      }
    }
    if (!inc) {
      const items = [], rows = [];
      win.forEach((entry) => { const r = this._logRowsOf(entry, rush); rows.push(...r); items.push({ e: entry, text: entry && entry.text, clock: entry && entry.clock, n: r.length }); });
      el.innerHTML = rows.join("");
      this._logC = { sig, el, items };
    }
    // the scroll to the newest line is a layout read: only where the journal is on screen (on a phone: while its sheet is open; opening it scrolls, see toggleLog)
    if (!this.isMobileLayout || this.railLog?.classList.contains("open")) el.scrollTop = el.scrollHeight;
    // Mobile: one-line ticker with the newest entry (or the next step, see renderStatusAndControls)
    // System noise ("Session restored.", …) and trade-offer lines never fill the ticker:
    // show the newest real event, or else what happens next.
    if (this.tickerText && !this._tickerPrompt) {
      // trade offers are already on screen as a card (Rush) or a sheet (Classic): don't repeat them here
      const NOISE = /^(Session restored|Initial placement complete|Game (saved|loaded))|\boffers you\b/;
      const setupDone = !this.setupPhase && last?.text === "Initial placement complete."; // v0.81: say whose turn it is, not the last set-up step
      // v0.93 Rush: a trade line ("… traded …") is a short notice: after RUSH_TRADE_NOTICE_MS the line falls back
      const now = Date.now();
      const stale = (e) => rush && TRADE_LINE.test(e.text) && now - e.time >= RUSH_TRADE_NOTICE_MS;
      // v0.93 Rush: the payout lines of a roll ("… collects …") stay in the feed; the ticker keeps "Dice rolled N"
      // (your own gain flies into your hand) instead of flicking through every collector
      const payout = (e) => rush && /\bcollects?\b|^Bank is short/.test(e.text);
      // v0.96: once the newest line has expired (a Rush trade notice) the ticker shows what happens next, never an
      // older line again (a stale "Dice rolled 8." used to come back 2–4 s after the trade line replaced it)
      const top = setupDone ? null : [...this.logEntries].reverse().find((e) => !NOISE.test(e.text.replace(/^Turn \d+: /, "")) && !payout(e));
      const real = top && !stale(top) ? top : null;
      if (rush && real && TRADE_LINE.test(real.text)) {
        window.clearTimeout(this._tradeNoticeTimer);
        this._tradeNoticeTimer = this._later(() => { this._lastLogKey = null; this.renderLog(); }, RUSH_TRADE_NOTICE_MS - (now - real.time) + 20);
      }
      let own = this._ownRollSummary();
      let line = null;
      // v1.2x: never keep a stale "Roll: …" / "<bot> collects …" once the turn has moved on
      const cpNow = this.currentPlayer;
      const humanRollNext = !rush && !this.setupPhase && !this.winner && cpNow?.isHuman && this.phase === "pre_roll";
      if (cpNow && !cpNow.isHuman) own = "";
      if (humanRollNext) {
        line = [this._enrichLogText("Your turn · roll the dice"), "dice"];
      } else if (own) {
        // Right after your roll the line is about YOU, not the last bot that collected
        line = [this._enrichLogText(own), "dice"];
      } else if (real) {
        // v1.04: the dice chip owns the total. Rush: "Roll: +1 Brick" / "Roll: nothing for you", Classic bot: "Blaauw rolled."
        let t = real.text.replace(/^Turn \d+: /, "").replace(/ rolled \d+\./, " rolled.");
        const rm = /^Roll #(\d+): rolled \d+\.?$/.exec(real.text);
        if (rm) {
          const at = this.logEntries.indexOf(real), mine = this.logEntries.slice(at + 1).map((e) => /^You collect (.+)\.$/.exec(e.text)).find(Boolean);
          t = `Roll: ${mine ? mine[1].split(", ").map((x) => `+${x}`).join(" · ") : `nothing for you${this._nothingWhy(Number(/rolled (\d+)/.exec(real.text)?.[1]))}`}`;
        }
        line = [this._enrichLogText(t), this._logIcon(real.text)];
      } else if (this.currentPlayer && !this.winner) {
        const cp = this.currentPlayer;
        const t = rush && !this.setupPhase ? "Rush · build and trade until the next roll"
          : cp.isHuman ? (this.phase === "pre_roll" ? "Your turn · roll the dice" : "Your turn · build, trade or play a card")
          : `${cp.name} is ${this._masterBusy?.pid === cp.id ? "thinking…" : "playing"}`;
        line = [this._enrichLogText(t) + (!cp.isHuman && this._masterBusy?.pid === cp.id ? ' <span class="th-s" data-think></span>' : ""), cp.isHuman && this.phase === "pre_roll" ? "dice" : "log"];
      }
      if (line) this._setTickerLine(line[0], line[1], rush && !this.setupPhase && !this.winner);
    }
  }

  /**
   * One ticker line. v0.93 Rush: a line stays at least RUSH_TICKER_DWELL_MS before the next one replaces it
   * (the newest waiting line comes up then; the feed keeps them all).
   */
  _setTickerLine(html, ic, dwell = false) {
    window.clearTimeout(this._tickerDwellTimer);
    if (this._tickerPrompt) return;
    if (html === this._tickerShown) return;
    const now = performance.now();
    const wait = dwell && this._tickerShownAt ? RUSH_TICKER_DWELL_MS - (now - this._tickerShownAt) : 0;
    if (wait > 0) {
      this._tickerDwellTimer = this._later(() => this._setTickerLine(html, ic, false), wait);
      return;
    }
    this._tickerShown = html;
    this._tickerShownAt = now;
    this.tickerText.innerHTML = html;
    if (this.tickerIcon) this.tickerIcon.innerHTML = icon(ic);
  }

  /** "Roll: +1 Lumber" (the dice chip shows the total) while nothing but the payout has happened since your roll. */
  _ownRollSummary() {
    const L = this.logEntries;
    let i = L.length - 1;
    const quiet = /\bcollects?\b|^Bank is short|^(Session restored|Game (saved|loaded))/; // v1.99.1: the "Session restored." line a reload appends must not hide your own roll (the ticker showed the last bot's payout)
    while (i >= 0 && quiet.test(L[i].text)) i -= 1;
    const m = i >= 0 ? /^Turn \d+: You rolled (\d+)\.$/.exec(L[i].text) : null;
    if (!m || m[1] === "7") return "";
    const mine = L.slice(i + 1).map((e) => /^You collect (.+)\.$/.exec(e.text)).find(Boolean);
    const gain = mine ? mine[1].split(", ").map((p) => `+${p}`).join(" · ") : `nothing for you${this._nothingWhy(Number(m[1]))}`;
    return `Roll: ${gain}`;
  }

  /** " · robber blocks your 6" / " · nothing on 8" for a roll that paid the human nothing. */
  _nothingWhy(n) {
    if (!n || n === 7) return "";
    try {
      const me = this._me?.() || this.players.find((q) => q.isHuman);
      if (!me) return "";
      const mine = this.geometry.hexes.filter((h) => h.number === n && h.nodes.some((id) => this.geometry.nodes[id].owner === me.id));
      if (mine.some((h) => h.id === this.robberHexId)) return ` · robber blocks your ${n}`;
      if (!mine.length) return ` · nothing on ${n}`;
    } catch (_) {}
    return "";
  }

  renderStatusAndControls() {
    const rushOn = this.isRush() && !this.setupPhase;
    const humanTurn = this.currentPlayer.isHuman && !this.winner;
    const mainPhase = this.phase === "main";
    const preRoll = this.phase === "pre_roll";
    const noDevPlayed = rushOn ? !this.currentPlayer.rushDevPlayed : !this.currentTurnPlayedDevCard;
    const human = this._me() || this.currentPlayer;
    const active = this.currentPlayer;
    const hasRoadCost = hasResources(human.resources, COSTS.road);
    const hasSettlementCost = hasResources(human.resources, COSTS.settlement);
    const hasCityCost = hasResources(human.resources, COSTS.city);
    const hasDevCost = hasResources(human.resources, COSTS.development);
    const roadMissing = missingCostString(human.resources, COSTS.road);
    const settlementMissing = missingCostString(human.resources, COSTS.settlement);
    const cityMissing = missingCostString(human.resources, COSTS.city);
    const devMissing = missingCostString(human.resources, COSTS.development);
    const inSetup = this.setupPhase;
    const robberBlocking = (this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */;
    const placeName = { road: "a road", settlement: "a settlement", city: "a city" };

    const setButtonState = (button, enabled, disabledHint, enabledHint = "") => {
      if (!button) return;
      button.disabled = !enabled;
      button.title = enabled ? enabledHint : disabledHint;
    };

    // ── status pill (desktop turn banner; mobile uses the ticker) ──
    let title = humanTurn ? "Your turn" : `${active.name}'s turn`;
    let status;
    const mobile = this.isMobileLayout;
    // words follow the pointer: "tap" on touch screens, "click" with a mouse
    const touch = mobile || window.matchMedia?.("(pointer: coarse)").matches;
    const tapW = touch ? "Tap" : "Click", tapw = touch ? "tap" : "click";
    const confirmHint = mobile ? "Tap Place (or the spot again) to confirm" : "Click ✓ or the spot again · Enter confirms";
    const setupRound = this.setupStep < this.players.length ? 1 : 2;
    if (this.setupPhase && this.setupAction && humanTurn) {
      title = `Setup ${setupRound} of 2`;
      status = this.confirmBuild ? confirmHint
        : this.setupAction === "settlement" ? `${tapW} a spot for your ${setupRound === 1 ? "first" : "second"} settlement` : `${tapW} a road next to it`;
    } else if (this.setupPhase) {
      status = "Placing a starting settlement…";
    } else if (this.winner) {
      title = `${this.winner.name} win${this._s(this.winner)}!`;
      status = `${this.winner.victoryPoints} points`;
    } else if (rushOn && this.phase === "seven" && this.pendingAction !== "robber") {
      title = "Robber!";
      status = "Game paused — discards, then the robber";
    } else if (humanTurn && this.pendingAction === "robber") {
      status = this.confirmBuild ? "Robber: confirm below" : this.sea?.thief === "pirate" ? "Move the pirate" : "Move the robber";
    } else if (rushOn && mainPhase && (!this.pendingAction || (this._isAutoGlow() && this.trayMode !== "build"))) {
      title = "Rush";
      status = this.autoplayInterval ? "Bots are playing for you" : "Build, trade or play a card any time";
    } else if (humanTurn && this.phase === "sbp") {
      // 5–6 players: your Special Building Phase window (src/six.js)
      title = "Your build window";
      status = this.pendingAction ? (this.confirmBuild ? confirmHint : `${tapW} a marked spot to build`) : this._sbpStatus();
    } else if (humanTurn && preRoll) {
      status = "Roll the dice to start your turn";
    } else if (humanTurn && mainPhase) {
      if (this.pendingAction) {
        if (this.confirmBuild) status = confirmHint;
        else status = this.freeRoadsRemaining > 0 ? `Free road · ${this.freeRoadsRemaining} left · ${tapw} a marked spot`
          : mobile && this.pendingAction === "build" ? (this.trayMode === "build" ? "Pick a piece or tap a lit spot" : "Your turn · tap a lit spot")
          : mobile ? ({ road: "Road · tap a lit edge", ship: "Ship · tap a lit edge", settlement: "Settlement · tap a lit corner", city: "City · tap a lit settlement" }[this.pendingAction] || `${tapW} a marked spot to build`)
          : this.pendingAction === "build" ? `${tapW} a marked spot to build` : `${placeName[this.pendingAction] || this.pendingAction} · ${tapw} a marked spot`;
      } else {
        status = "Build, trade or play a card";
      }
    } else {
      status = preRoll ? "Rolling the dice…" : "Thinking…";
    }
    // The dock tray (build, cards, picks, robber, discard) says what to do in the same line
    const tray = this._renderTray();
    this._renderBuildCard(tray);
    if (tray?.hint) status = tray.hint;
    const flash = (this._flash && this._flash.until > Date.now() ? this._flash.text : null) || this._seaStatus(); // ⚓ "New island! …"
    if (flash) status = flash;
    if (this.actionPromptText) this.actionPromptText.textContent = status;
    // Phones: the ticker line becomes the instruction while you have to act (place, robber, discard)
    const sbpLine = !flash && !tray && !this.pendingAction && this._sbpWindowOpen() ? this._sbpTickerHtml() : "";
    const mustAct = !this.winner && (!!flash || !!tray || !!sbpLine || (this.setupPhase && humanTurn && this.setupAction) || (humanTurn && this.pendingAction && !(this._isAutoGlow() && this.trayMode !== "build")) || !!this.pendingDiscard);
    const prompt = mustAct ? status : "";
    // Cancel sits right in the instruction line: leave build mode / a tray, or take back a card played by mistake
    const devCancel = !!this.devPlayed && ((this.devPlayed.type === "knight" && this.pendingAction === "robber" && !this.confirmBuild)
      || (this.devPlayed.type === "roadBuilding" && this.freeRoadsRemaining === this.devPlayed.free));
    const canCancel = humanTurn && !this.setupPhase && !this.pendingDiscard && (devCancel || (tray && ["build", "cards"].includes(tray.mode))
      || !!((this.confirmBuild && this.confirmBuild.type !== "robber") || (this.pendingAction && this.pendingAction !== "robber" && !this.freeRoadsRemaining && !(this._isAutoGlow() && this.trayMode !== "build"))));
    const tickerCancel = document.querySelector("#tickerCancel");
    // ⚓ v0.86: a gold pick with a card taken: the same slot takes the last pick back
    const goldUndo = tray?.mode === "gold" && !!this._seaGoldUndoable?.();
    if (tickerCancel) {
      tickerCancel.hidden = !(mustAct && (canCancel || goldUndo));
      const word = goldUndo ? "Undo" : "Cancel";
      if (tickerCancel.textContent !== word) tickerCancel.textContent = word;
    }
    // v0.81: the robber (and a discard) is an instruction, not a log line: the ticker turns into an action prompt
    const robberAct = !this.winner && !!prompt && ((humanTurn || rushOn) && this.pendingAction === "robber" && !this.confirmBuild && !this.robberVictimOptions?.length || (!!this.pendingDiscard && this.pendingDiscard.player === human));
    document.querySelector("#ticker")?.classList.toggle("act", robberAct);
    // the setup step chip only where the line has room (phones show it in the dock instead)
    const stepChip = this.setupPhase && humanTurn && this.setupAction && window.innerWidth > 430 ? `Setup ${setupRound} of 2` : "";
    const promptKey = prompt + "|" + stepChip + "|" + (tray?.mode || "");
    if (promptKey !== (this._tickerPromptKey || "|")) {
      this._tickerPromptKey = promptKey;
      this._tickerPrompt = prompt;
      this._lastLogKey = null;
      document.querySelector("#ticker")?.classList.toggle("prompt", !!prompt);
      window.clearTimeout(this._tickerDwellTimer); this._tickerShown = null; // a prompt takes the line (the log line comes back after it)
      if (prompt && this.tickerText) {
        this.tickerText.innerHTML = sbpLine || `<span class="tk-main">${prompt}</span>${stepChip ? `<span class="tk-step">${stepChip}</span>` : ""}`;
        const ic = { gold: "gold", thief: "robber", moveShip: "ship", moved: "ship", setupPiece: "ship", island: "island" }[tray?.mode] // ⚓
          || (this.sea && this.pendingAction === "robber" && this.confirmBuild && this._seaHexKind(this.confirmBuild.id) === "pirate" ? "pirate" : null)
          || (this.pendingDiscard || this.pendingAction === "robber" || tray?.mode === "victims" ? "robber"
          : tray?.mode === "cards" || tray?.mode === "pick" ? "devcard" : this.confirmBuild?.type || (this.pendingAction !== "build" && this.pendingAction) || this.setupAction || "build");
        if (this.tickerIcon) this.tickerIcon.innerHTML = icon(ic);
      }
      if (!prompt) this.renderLog();
    }
    if (this.turnBannerTitle) this.turnBannerTitle.textContent = title;
    if (this.actionPromptAvatar) {
      const seat = String(active.id);
      if (this.actionPromptAvatar.dataset.seat !== seat || this.actionPromptAvatar.dataset.theme !== this.theme.id) {
        this.actionPromptAvatar.dataset.seat = seat;
        this.actionPromptAvatar.dataset.theme = this.theme.id;
        this.actionPromptAvatar.innerHTML = this._av(active);
      }
    }
    if (this.turnBanner) this.turnBanner.className = `turn-banner pc-${(rushOn ? human : active).id}`;
    if (this.cancelActionBtn) {
      this.cancelActionBtn.hidden = !(canCancel || goldUndo);
      this.cancelActionBtn.dataset.goldUndo = goldUndo ? "1" : "";
      const html = goldUndo ? "Undo" : 'Cancel <span class="kbd">Esc</span>';
      if (this.cancelActionBtn.innerHTML !== html) this.cancelActionBtn.innerHTML = html;
    }

    // ── primary action: Roll dice ↔ End turn (Classic), Ready (Rush), waiting bar (opponent) ──
    const rollBtn = this.rollDiceBtn;
    const endBtn = this.endTurnBtn;
    const buildPanel = this.actionPromptBuild;
    const oppTurn = !rushOn && !this.winner && !humanTurn && !tray; // v0.81: a tray (discard on a bot's 7, gold) needs the dock
    this.app?.classList.toggle("opp-turn", oppTurn);
    if (rollBtn) {
      rollBtn.style.display = !rushOn && !inSetup && humanTurn && preRoll && !robberBlocking ? "inline-flex" : "none";
      rollBtn.disabled = inSetup || !(humanTurn && preRoll) || robberBlocking || this._humanRolling === this.gameGen; // v1.32: not while the dice turn
    }
    if (endBtn) {
      endBtn.style.display = !rushOn && humanTurn && mainPhase && !inSetup && !robberBlocking ? "inline-flex" : "none";
      // also while Road Building's free roads are still to be placed
      // v0.84: a chosen piece (build card) never blocks End turn; Road Building's free roads still do
      endBtn.disabled = inSetup || !(humanTurn && mainPhase) || robberBlocking || (!!this.pendingAction && !["build", "road", "settlement", "city", "ship"].includes(this.pendingAction)) || this.freeRoadsRemaining > 0 || !!this.devPick;
    }
    // v0.81: while you must move the robber the primary slot is a disabled "Move robber" (End turn / Ready wait)
    const robberWait = !this.winner && this.pendingAction === "robber" && !!this.currentPlayer?.isHuman && (humanTurn || rushOn);
    if (this.rushReadyBtn) this.rushReadyBtn.hidden = !rushOn || !!this.winner || robberWait;
    if (this.waitingBar) {
      let wait = "";
      if (this.winner) {
        wait = ""; // after "See board": one clean New game button instead (below)
      } else if (robberWait) {
        wait = `${icon(this.sea?.thief === "pirate" ? "pirate" : "robber")}<div class="wt">Move ${this.sea?.thief === "pirate" ? "pirate" : "robber"}<small>${tapw} a tile</small></div>`;
      } else if (inSetup && humanTurn && !rushOn) {
        wait = `${icon(this.setupAction || "settlement")}<div class="wt">Setup ${setupRound} of 2<small>${this.setupAction === "road" ? "Last step: a road" : "Then add a road"}</small></div>`;
      } else if (oppTurn) {
        wait = `${this._av(active)}<div class="wt">${active.name} is ${this._masterBusy?.pid === active.id && this._masterBusy.kind !== "trade" ? 'thinking… <span class="th-s" data-think></span>' : "playing"}</div><div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>`; // v0.76: no sub-line (a Trade tap says when trading opens)
      }
      const wkey = `${wait.length}:${active.id}:${preRoll}:${inSetup}:${!!this.winner}:${this.pendingAction}:${this.setupAction}:${setupRound}:${this.confirmBuild?.type}`;

      if (this.waitingBar.dataset.key !== wkey) {
        this.waitingBar.dataset.key = wkey;
        this.waitingBar.innerHTML = wait;
        this.waitingBar.querySelector("[data-newgame]")?.addEventListener("click", () => this._showDifficultyModal());
      }
      this.waitingBar.hidden = !wait;
      this.waitingBar.classList.toggle("robber-wait", !!wait && robberWait);
      this.waitingBar.setAttribute("aria-disabled", String(!!wait && robberWait));
    }
    const newGameBtn = document.querySelector("#newGameMainBtn");
    if (newGameBtn) {
      const over = !!this.winner && !document.querySelector(".game-over-overlay");
      newGameBtn.hidden = !over;
      if (over) { rollBtn && (rollBtn.style.display = "none"); endBtn && (endBtn.style.display = "none"); }
    }

    if (buildPanel) buildPanel.style.display = this.pendingDiscard ? "none" : ""; // hidden while discarding; otherwise shown, disabled when not usable

    // Hide trade panel when not in main phase or during robber
    if (robberBlocking || !humanTurn || !mainPhase) this.hideTradePanel();

    this.nextTurnBtn.disabled = !!this.winner || humanTurn || this.autoplayInterval != null || this.isRush();
    const canBuildNow = humanTurn && this._buildPhase() && !robberBlocking;
    const piecesHint = (type) => (this.piecesLeft(human, type) <= 0 ? `No ${type}s left` : null);
    const T = this.api.tools(human.id); // the engine's view of what the seat can pay for / still has
    setButtonState(this.buildRoadBtn, canBuildNow && T.road.ok,
      piecesHint("road") || (roadMissing ? `Need ${roadMissing}` : "Not available now"), "Build a road (1)");
    setButtonState(this.buildSettlementBtn, canBuildNow && T.settlement.ok,
      piecesHint("settlement") || (settlementMissing ? `Need ${settlementMissing}` : "Not available now"), "Build a settlement (2)");
    setButtonState(this.buildCityBtn, canBuildNow && T.city.ok,
      piecesHint("city") || (cityMissing ? `Need ${cityMissing}` : "Not available now"), "Upgrade to a city (3)");
    if (this.buildShipBtn) { // ⚓ Seafarers
      const shipMissing = missingCostString(human.resources, COSTS.ship);
      setButtonState(this.buildShipBtn, !!this.sea && canBuildNow && T.ship.ok,
        this.sea && this.piecesLeft(human, "ship") <= 0 ? "No ships left" : shipMissing ? `Need ${shipMissing}` : "Not available now", "Build a ship (4)");
      const left = this.buildShipBtn.querySelector(".left");
      if (left) left.textContent = this.sea ? `${this.piecesLeft(human, "ship")} left` : "";
      const need = this.buildShipBtn.querySelector(".need");
      if (need) { const have = { ...human.resources }; need.querySelectorAll("[data-r]").forEach((ic) => { const r = ic.dataset.r; const ok = have[r] > 0; if (ok) have[r] -= 1; ic.classList.toggle("miss", !ok); }); }
      this.buildShipBtn.classList.toggle("selected-action", this.pendingAction === "ship");
    }
    if (this.moveShipBtn) { // ⚓ v1.18: always listed, with the reason when no ship can move
      const mover = this.sea ? this._seaMover?.() : null, n = mover ? this._seaMovable(mover).length : 0;
      setButtonState(this.moveShipBtn, n > 0 && this.pendingAction !== "moveShip", this.sea?.moved?.has(mover?.id) ? "Moved this turn" : "No ship can move now", "Move a ship (once a turn)");
      const left = this.moveShipBtn.querySelector(".left");
      if (left) left.textContent = !this.sea ? "" : n > 0 ? `${n} can move` : this.sea.moved?.has(mover?.id) ? "moved" : "none can";
    }
    setButtonState(this.buyDevBtn, canBuildNow && T.dev.ok,
      this.devDeck.length <= 0 ? "Deck empty" : devMissing ? `Need ${devMissing}` : "Not available now", "Buy a development card (B)");
    // pieces left + which cost icons are still missing
    [["road", this.buildRoadBtn], ["settlement", this.buildSettlementBtn], ["city", this.buildCityBtn], ["development", this.buyDevBtn]].forEach(([type, btn]) => {
      if (!btn) return;
      const left = btn.querySelector(".left");
      if (left) left.textContent = type === "development" ? `${this.devDeck.length} in deck` : `${this.piecesLeft(human, type)} left`;
      const need = btn.querySelector(".need");
      if (need) {
        const have = { ...human.resources };
        need.querySelectorAll("[data-r]").forEach((ic) => {
          const r = ic.dataset.r;
          const ok = have[r] > 0;
          if (ok) have[r] -= 1;
          ic.classList.toggle("miss", !ok);
        });
      }
    });
    if (this.tradeBankBtn) {
      this.tradeBankBtn.style.display = this.pendingDiscard ? "none" : "inline-flex";
      // Not disabled: a tap when trading is closed says why ("Roll the dice first…") instead of doing nothing
      const tradeWhy = this._tradeBlockedReason();
      this.tradeBankBtn.disabled = false;
      this.tradeBankBtn.setAttribute("aria-disabled", String(!!tradeWhy));
      this.tradeBankBtn.title = tradeWhy || "Trade (T)";
    }

    const canPlayDev = (type) => humanTurn && this.canPlayDevelopmentCard(human, type);
    this.playKnightBtn.disabled = !canPlayDev("knight");
    this.playRoadBuildingBtn.disabled = !canPlayDev("roadBuilding");
    this.playYearOfPlentyBtn.disabled = !canPlayDev("yearOfPlenty");
    this.playMonopolyBtn.disabled = !canPlayDev("monopoly");
    if (this.playDevBtn) {
      const showPlayDev = !inSetup && noDevPlayed && DEV_CARD_TYPES.some(canPlayDev);
      this.playDevBtn.style.display = showPlayDev ? "inline-flex" : "none";
      if (!showPlayDev && !this.isMobileLayout) this.hideDevCardPicker();
    }
    // Cards: the badge counts every development card (same number as on your player chip);
    // the button only stands out when one of them can be played right now
    const mDot = document.querySelector("#mCardsDot");
    const playableNow = !inSetup && noDevPlayed && DEV_CARD_TYPES.some(canPlayDev);
    if (mDot) {
      const nDev = DEV_CARD_TYPES.reduce((s, t) => s + human.devCards[t] + human.newDevCards[t], 0) + human.devVictoryPoints;
      mDot.hidden = !nDev;
      mDot.textContent = String(nDev);
      mDot.classList.toggle("go", playableNow);
    }
    // …or when you can buy one now: Cards then opens on "Buy card" (it used to look locked, v0.74 bug)
    const canBuyDev = canBuildNow && hasDevCost && this.devDeck.length > 0 && !this.pendingDiscard && !this.devPick;
    const mCards = document.querySelector("#mCardsBtn");
    if (mCards) {
      mCards.classList.toggle("quiet", !playableNow && !canBuyDev);
      mCards.classList.toggle("canbuy", canBuyDev && !playableNow);
      const lbl = playableNow ? "Cards: play a development card" : canBuyDev ? `Cards: buy a development card (${resourceString(COSTS.development)})` : "Cards: your development cards";
      if (mCards.getAttribute("aria-label") !== lbl) { mCards.setAttribute("aria-label", lbl); mCards.title = lbl; }
    }
    const mBuild = document.querySelector("#mBuildBtn");
    if (mBuild) mBuild.disabled = !canBuildNow;
    this._renderBuyBtn(human, canBuildNow && humanTurn && (!this.hotseat || this.currentPlayer === human));

    [this.buildRoadBtn, this.buildSettlementBtn, this.buildCityBtn].forEach((btn) => btn?.classList.remove("selected-action"));
    if (this.pendingAction === "road") this.buildRoadBtn?.classList.add("selected-action");
    if (this.pendingAction === "settlement") this.buildSettlementBtn?.classList.add("selected-action");
    if (this.pendingAction === "city") this.buildCityBtn?.classList.add("selected-action");

    // ── mobile confirm pill: the Place button sits right above the thumb ──
    if (this.confirmPill) {
      // Robber: the pill grows into a compact sheet (desktop: a popover) with everyone on the tile
      // (the robber's choice lives in the dock tray)
      const info = null; // v0.69: Place lives in the dock tray (mode "confirm"); the floating pill is retired
      this.confirmPill.hidden = !info;
      this.confirmPill.classList.toggle("robber", !!info?.robber);
      const vEl = document.querySelector("#confirmPillVictims");
      if (info) {
        document.querySelector("#confirmPillIcon").innerHTML = icon(info.icon);
        document.querySelector("#confirmPillTitle").textContent = info.title;
        const subEl = document.querySelector("#confirmPillSub");
        if (info.subHtml) subEl.innerHTML = info.subHtml; else subEl.textContent = info.sub;
      }
      if (vEl) {
        const html = info?.robber ? this._robberVictimsHtml(info.robber, this.confirmBuild.victim) : "";
        if (vEl.__html !== html) { vEl.innerHTML = html; vEl.__html = html; }
        vEl.hidden = !html;
      }
      // Phones: keep the chosen tile in sight; the robber sheet moves to the top when the tile is low
      let atTop = false;
      if (info?.robber && this.isMobileLayout) {
        const hex = this.geometry.hexes[this.confirmBuild.id];
        atTop = this.worldToScreen(hex.center.x, hex.center.y).y > this.boardHeight * 0.5;
      }
      this.confirmPill.classList.toggle("at-top", atTop);
    }
    this._renderSbpControls(); // 5–6 players: Skip / Done while your build window is open
  }

  // ── Persistent Dice Display ──────────────────────────────────────────
  renderLastDice() {
    const el = this.lastDiceDisplay;
    if (!el) return;
    if (!this.lastDice || !this.lastRoll) {
      el.style.display = "none";
      this._lastDiceKey = null;
      return;
    }
    el.style.display = "flex";
    const key = `${this.lastDice.d1}:${this.lastDice.d2}:${this.lastRoll}:${this.turn}:${this.rush?.rollNo}:${this.theme.id}`;
    if (key === this._lastDiceKey) return;
    const fresh = this._lastDiceKey != null;
    this._lastDiceKey = key;
    let label = "Robber!";
    if (this.lastRoll !== 7) {
      const terr = [...new Set(this.geometry.hexes.filter((h) => h.number === this.lastRoll && h.id !== this.robberHexId).map((h) => TERRAIN_NAME[h.resource]))];
      label = terr.length ? `${terr.join(" & ")} paid out` : "Nothing paid out";
    }
    el.innerHTML = `${dieSvg(this.lastDice.d1, "die-svg")}${dieSvg(this.lastDice.d2, "die-svg")}<span class="sum">${this.lastRoll}</span><span class="dl">${label}</span>
      <button class="stats-btn" type="button" title="Roll statistics" aria-label="Roll statistics">${icon("dice")}</button>`;
    el.title = `Last roll ${this.lastRoll}`;
    el.querySelector(".stats-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      document.getElementById("rollStatsPanel")?.classList.toggle("open");
    });
    if (fresh) {
      this._pulseClass(el, "flash", 950); // v2.0.28 as rush-flash: off after its 900 ms, so the next roll restarts it without a forced reflow
    }
    this.renderRollStats();
  }

  renderRollStats() {
    let panel = document.getElementById("rollStatsPanel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "rollStatsPanel";
      panel.className = "roll-stats-panel";
      this.lastDiceDisplay.parentElement.appendChild(panel);
    }
    const totalRolls = Object.values(this.rollHistory).reduce((a, b) => a + b, 0);
    if (totalRolls === 0) {
      panel.innerHTML = '<span class="roll-stats-empty">No rolls yet</span>';
      return;
    }
    const maxCount = Math.max(...Object.values(this.rollHistory), 1);
    let barsHTML = "";
    for (let n = 2; n <= 12; n++) {
      const count = this.rollHistory[n] || 0;
      const pct = Math.round((count / maxCount) * 100);
      const isHot = n === 6 || n === 8;
      const isLast = n === this.lastRoll;
      barsHTML += `
        <div class="roll-bar-col${isLast ? " last-roll" : ""}">
          <span class="roll-bar-count">${count || ""}</span>
          <div class="roll-bar" style="height:${Math.max(pct, 4)}%">
            <div class="roll-bar-fill${isHot ? " hot" : ""}"></div>
          </div>
          <span class="roll-bar-label">${n}</span>
        </div>`;
    }
    panel.innerHTML = `
      <div class="roll-stats-header">Rolls <span class="roll-stats-total">(${totalRolls})</span></div>
      <div class="roll-bars">${barsHTML}</div>
    `;
  }

  // ── Sound effects (synthesised in src/sound.js: soft wood, paper and mallet sounds) ──
  // Muted by the Sounds toggle, silent until the first user gesture, throttled in the engine.
  sfx = {
    diceRoll: () => this.sound.play("diceRoll"),
    diceResult: () => this.sound.play("diceResult"),
    buildRoad: () => this.sound.play("buildRoad"),
    buildSettlement: () => this.sound.play("buildSettlement"),
    buildCity: () => this.sound.play("buildCity"),
    trade: () => this.sound.play("trade"),
    tradeReject: () => this.sound.play("tradeReject"),
    robber: () => this.sound.play("robber"),
    robberPrompt: () => this.sound.play("robberPrompt"),
    steal: () => this.sound.play("steal"),
    devCard: () => this.sound.play("devCard"),
    yourTurn: () => this.sound.play("yourTurn"),
    victory: () => this.sound.play("victory"),
    click: () => this.sound.play("click"),
    error: () => this.sound.play("error"),
    rushTick: (last = false) => this.sound.play("rushTick", last),
    /** kinds: resource kinds you gained (louder, pitched per resource); empty = bots only */
    resourceGain: (kinds = []) => this.sound.play("resourceGain", kinds),
  };

  // ── New-game sheet (v1.99: src/shell.js) ───────────────────────────────
  // Type, opponents, level, map, explain; "More rules" and "Levels" are second layers. The last choice is remembered.
  _shellDeps() {
    return {
      AI_PRESETS, AI_PRESET_INFO, PLAYER_CONFIG, DEFAULT_SETTINGS, RUSH_INTERVALS, RUSH_DISCARD_LIMIT, BIG_RUSH_INTERVAL,
      normalizeSettings, loadLast: () => ColonistFullGame.loadLastSettings(), saveLast: (x) => ColonistFullGame.saveLastSettings(normalizeSettings(x)), isBigTable, discardLimitFor, hotseatOn, presetForStrategy,
      byStrength, Names, cleanName, sameName, openNamesSheet, openProfileSheet, avatarChar, getLook, charGridHtml, pickChar, charLabel,
    };
  }
  _showDifficultyModal({ friend = false } = {}) { return openNewGame(this, this._shellDeps(), { friend }); }
  shellLevelLabel(k) { return AI_PRESET_INFO[k]?.label || "Custom"; }

  // ── AI Strategy Config UI ─────────────────────────────────────────────
  _buildStrategyUI() {
    const panel = this.aiStrategyPanel;
    if (!panel) return;

    panel.innerHTML = "";

    // v1.11 Settings › Bots: who is at the table (also the picker), All bots | One bot, the preset cards, a preview
    // line, and the dials as 3-4 step selectors with plain words behind "Fine-tune".
    const axes = Object.keys(AI_STRATEGY_CATEGORIES);
    const aiPlayers = this.players.filter((p) => p.strategy);
    const sel = aiPlayers.find((p) => p.id === this._botSel) || aiPlayers[0] || null;
    const all = this._applyAllStrategies || aiPlayers.length < 2;
    const targets = all ? aiPlayers : sel ? [sel] : [];
    const table = tableList(this, {
      sel: all ? null : sel?.id,
      onSelect: (id) => { this._botSel = id; this._applyAllStrategies = false; this._buildStrategyUI(); },
    });
    if (table) panel.appendChild(table);
    if (aiPlayers.length > 1) {
      const seg = document.createElement("div");
      seg.className = "bs-seg bs-mode";
      seg.setAttribute("role", "group");
      seg.setAttribute("aria-label", "Change");
      [[true, "All bots"], [false, "One bot"]].forEach(([v, text]) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = text;
        btn.setAttribute("aria-pressed", String(all === v));
        btn.addEventListener("click", () => { this._applyAllStrategies = v; this._buildStrategyUI(); });
        seg.appendChild(btn);
      });
      table.querySelector("h4").after(seg);
    }

    if (targets.length) {
      const hl = presetHighlight(targets.map((p) => p.strategy), AI_PRESETS, axes);
      panel.appendChild(presetCards(this, byStrength(Object.keys(AI_PRESETS)), hl, (name) => {
        targets.forEach((p) => { delete p.strategy.policy; Object.assign(p.strategy, AI_PRESETS[name]); });
        this._saveStrategies();
        this._buildStrategyUI();
      }));
      const who = all ? (aiPlayers.length > 1 ? "All bots" : aiPlayers[0].name) : sel.name;
      const pv = document.createElement("p");
      pv.className = "bs-preview";
      const key = hl.active && hl.active !== "custom" ? hl.active : hl.closest;
      const lvl = BOT_PROFILES[key]?.level;
      pv.innerHTML = hl.mixed ? `<b>${who}</b> differ. Pick a card to match them.`
        : `<b>${who}</b> ${all && aiPlayers.length > 1 ? "play" : "plays"} ${hl.active === "custom" ? `a custom mix, closest to ${AI_PRESET_INFO[key]?.label}` : `like ${AI_PRESET_INFO[key]?.label}`}${lvl ? ` ${dots(lvl, "bp-dots", BOT_PROFILES[key].beyond)}` : ""}${(key === "super" || key === "superplus") && superOff(this) ? ` <small class="bs-warn">Not searched in ${superOff(this) === "5\u20136 players" ? "5\u20136 player games" : superOff(this)}: it plays as an Expert here.</small>` : ""}`;
      panel.appendChild(pv);
    }

    // Fine-tune: the dials, collapsed
    const tune = document.createElement("details");
    tune.className = "bs-tune";
    tune.open = !!this._tuneOpen;
    tune.addEventListener("toggle", () => { this._tuneOpen = tune.open; });
    const sum = document.createElement("summary");
    sum.textContent = "Fine-tune";
    tune.appendChild(sum);
    const what = document.createElement("p");
    what.className = "bs-tune-what";
    what.textContent = "Change single traits. The bot becomes Custom.";
    tune.appendChild(what);
    panel.appendChild(tune);

    if (targets.length) {
      const lead = targets[0];
      Object.entries(AI_STRATEGY_CATEGORIES).forEach(([key, cat]) => {
        const words = DIAL_WORDS[key];
        const same = targets.every((p) => p.strategy[key] === lead.strategy[key]);
        const row = document.createElement("div");
        row.className = "bs-dial";
        const lab = document.createElement("div");
        lab.className = "bs-dial-l";
        lab.textContent = words.label;
        const seg = document.createElement("div");
        seg.className = "bs-seg";
        seg.setAttribute("role", "group");
        seg.setAttribute("aria-label", words.label);
        const hint = document.createElement("div");
        hint.className = "bs-dial-h";
        hint.textContent = same ? (AI_LEVEL_PLAIN[key]?.[lead.strategy[key]] || "").replace(/^./, (c) => c.toUpperCase()) : "Differs per bot.";
        cat.levels.forEach((level) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.textContent = words.w[level];
          btn.setAttribute("aria-pressed", String(same && lead.strategy[key] === level));
          btn.addEventListener("click", () => {
            targets.forEach((p) => { p.strategy[key] = level; delete p.strategy.policy; });
            this._saveStrategies();
            this._buildStrategyUI(); // the lit card follows the dials
          });
          seg.appendChild(btn);
        });
        row.append(lab, seg, hint);
        tune.appendChild(row);
      });
    }
  }

  /**
   * Phones: the slim line above the hand. v0.84: only the discard summary ("Hand back 4 of 8 · keep 4") lives here;
   * your totals are the pill over the hand (with the bank popover), the bank is also in Trade and live stats.
   */
  renderHandBar(human = this._me(), total = human ? sumResources(human.resources) : 0) {
    const el = this.handBar;
    if (!el || !human) return;
    const pd = this.pendingDiscard?.player === human ? this.pendingDiscard : null;
    const key = [total, pd ? `${pd.count}:${sumResources(pd.selected)}` : ""].join("|");
    if (key === this._lastHandBarKey) return;
    this._lastHandBarKey = key;
    el.hidden = !pd;
    if (!pd) { el.innerHTML = ""; return; }
    const sel = sumResources(pd.selected);
    el.innerHTML = `<span class="hb-total hb-discard${sel === pd.count ? " done" : ""}" data-total="${total}">${icon("robber")}<span>Hand back <b>${pd.count}</b> of <b>${total}</b> · keep <b>${total - pd.count}</b></span>${sel ? `<i class="hb-prog">${sel}/${pd.count}</i>` : ""}</span>`;
  }

  // ── Supply Overview ─────────────────────────────────────────────────
  renderSupplyOverview() {
    const el = this.supplyOverview;
    if (!el) return;
    const devRemaining = this.devDeck ? this.devDeck.length : 0;
    const key = `${RESOURCES.map((r) => this.bank[r]).join(",")}:${devRemaining}:${this.theme.id}`;
    if (key === this._lastSupplyKey) return;
    this._lastSupplyKey = key;
    el.innerHTML = `${icon("bank")}${RESOURCES.map((r) => `<span class="r" title="${RESOURCE_LABEL[r]} in the bank">${icon(r)}${this.bank[r]}</span>`).join("")}
      <span class="dv" title="Development cards left">${icon("devcard")}${devRemaining}</span>`;
  }

  // ── Build Cost Reference ──────────────────────────────────────────────
  _initCostReference() {
    const items = [
      { key: "road", label: "Road", icon: "road", cost: COSTS.road },
      { key: "settlement", label: "Settlement", icon: "settlement", cost: COSTS.settlement },
      { key: "city", label: "City", icon: "city", cost: COSTS.city },
      { key: "development", label: "Card", icon: "devcard", cost: COSTS.development },
      { key: "ship", label: "Ship", icon: "ship", cost: COSTS.ship, cls: "sea-only" }, // ⚓ shown in Seafarers games only
    ];
    const icons = (cost) => RESOURCES.filter((r) => (cost[r] || 0) > 0)
      .flatMap((r) => Array(cost[r]).fill(`<svg class="ic" viewBox="-50 -50 100 100" data-r="${r}" aria-label="${RESOURCE_LABEL[r]}"><use href="#ic-${r}" x="-50" y="-50" width="100" height="100"/></svg>`)).join("");
    if (this.costRefItems) {
      this.costRefItems.innerHTML = items.map((it) => `<div class="cost${it.cls ? ` ${it.cls}` : ""}" title="${it.label}: ${resourceString(it.cost)}">${icon(it.icon)}<span>${it.label}</span><span class="res">${icons(it.cost)}</span></div>`).join("");
    }
    items.forEach((it) => {
      const need = document.querySelector(`.bbtn .need[data-cost="${it.key}"]`);
      if (need) need.innerHTML = icons(it.cost);
    });
  }

  // ── Discard UI ──────────────────────────────────────────────────────
  _showDiscardUI(player, discardCount) {
    return new Promise((resolve) => {
      if (!this.discardPanel) { resolve(); return; }
      // Inline: tap the cards in your hand to mark them; the dock tray counts and hands them back
      this.pendingDiscard = { player, count: discardCount, selected: makeEmptyResources(), resolve, order: [], lastActAt: Date.now() };
      this._discardWatch(this.pendingDiscard);
      this.toggleBuildSheet?.(false);
      this.hideDevCardPicker();
      this.hideTradePanel();
      this._dropUndo();
      this.trayMode = null;
      if (this.pendingAction && this.pendingAction !== "robber") { this.pendingAction = null; this.confirmBuild = null; }
      this.render();
    });
  }

  _renderDiscardCards() {
    if (!this.pendingDiscard) return;
    const { player, count, selected } = this.pendingDiscard;
    const totalSelected = sumResources(selected);
    this.discardCards.innerHTML = RESOURCES.map((r) => {
      const have = player.resources[r];
      const sel = selected[r];
      // the badge shows what you keep; the line under it what goes back
      return `<div class="rcell${sel ? " pick" : ""}${have ? "" : " dim"}" data-res="${r}">
        <button type="button" class="card discard-card" data-add="${r}" aria-label="Hand back 1 ${RESOURCE_LABEL[r]} (keeping ${have - sel})" ${have ? "" : "disabled"}>${cardSvg(r)}<span class="count">${have - sel}</span></button>
        <span class="n">${sel ? `−${sel}` : "·"}</span>
        <div class="step"><button type="button" data-sub="${r}" aria-label="One less" ${sel ? "" : "disabled"}>−</button><button type="button" data-add="${r}" aria-label="One more" ${sel < have && totalSelected < count ? "" : "disabled"}>+</button></div></div>`;
    }).join("");
    const change = (r, d) => {
      const cur = sumResources(this.pendingDiscard.selected);
      if (d > 0 && (cur >= count || this.pendingDiscard.selected[r] >= player.resources[r])) return;
      this.pendingDiscard.selected[r] = clamp(this.pendingDiscard.selected[r] + d, 0, player.resources[r]);
      this.sfx.click();
      this._renderDiscardCards();
    };
    this.discardCards.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => change(b.dataset.add, 1)));
    this.discardCards.querySelectorAll("[data-sub]").forEach((b) => b.addEventListener("click", () => change(b.dataset.sub, -1)));
    this.discardSelected.textContent = `${totalSelected} of ${count} chosen · you keep ${sumResources(player.resources) - totalSelected}`;
    const lbl = document.querySelector("#discardConfirmLabel");
    if (lbl) lbl.textContent = totalSelected === count ? `Hand back ${count} cards` : `Choose ${count - totalSelected} more`;
    this.discardConfirmBtn.disabled = totalSelected !== count;
  }

  _confirmDiscard() {
    const pd = this.pendingDiscard;
    if (!pd) return;
    if (this._applyDepth > 0) return this._confirmDiscardNow(); // called by apply() itself (an engine driving the game): the action is already being applied
    const cards = {};
    RESOURCES.forEach((r) => { if (pd.selected[r] > 0) cards[r] = pd.selected[r]; });
    if (sumResources(cards) !== pd.count) { this._confirmDiscardNow(); return; } // not a count the dock lets through (a script, an auto-discard): handed back as marked, as before
    const r = this.api.act({ actor: pd.player.id, type: "discard", cards }, this._autoNow ? { auto: true } : null);
    if (!r.ok) { this._flashPrompt(this._say(r.reason)); this.sfx.error?.(); }
  }

  /** Hand the marked cards back (UiEngine._do_discard). */
  _confirmDiscardNow() {
    if (!this.pendingDiscard) return;
    const { player, selected, resolve } = this.pendingDiscard;
    this.payToBank(player, selected);
    const total = sumResources(selected);
    this.emit({ type: "discarded", seat: player.id, n: total });
    this.pendingDiscard = null;
    if (this.discardPanel) this.discardPanel.style.display = "none";
    this.sfx.click();
    this.render();
    resolve();
  }

  // ── Resource Gain Toasts for all players ─────────────────────────────
  showResourceGainToasts(gainByPlayer) {
    // Cards fly from the producing tiles to the hand (you) or to the player's portrait (bots)
    this.fx?.flyResources(gainByPlayer, this.lastRoll);
    const human = this._me();
    if (gainByPlayer.some((g) => sumResources(g) > 0)) {
      const mine = human && gainByPlayer[human.id] ? RESOURCES.filter((r) => gainByPlayer[human.id][r] > 0) : [];
      window.setTimeout(() => this.sfx.resourceGain(mine), 900);
    }
    const gain = human ? gainByPlayer[human.id] : null;
    if (!gain || !sumResources(gain) || !this.toastStack) return;
    const res = RESOURCES.filter((r) => gain[r] > 0);
    const terr = [...new Set(this.geometry.hexes.filter((h) => h.number === this.lastRoll && res.includes(h.resource)).map((h) => TERRAIN_NAME[h.resource]))];
    const toast = document.createElement("div");
    toast.className = "toast resource-gain-toast";
    toast.innerHTML = `<span class="card">${cardSvg(res[0])}</span><div>${res.map((r) => `<span class="plus">+${gain[r]}</span> ${RESOURCE_LABEL[r]}`).join(" · ")}<span class="sub">from the ${terr.join(" & ")} ${this.lastRoll}</span></div>`;
    this.toastStack.appendChild(toast);
    while (this.toastStack.children.length > this.maxToasts) this.toastStack.removeChild(this.toastStack.firstChild);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(-4px)";
      setTimeout(() => toast.remove(), 180);
    }, 2800);
  }

  _animateCardDeal(player, gain, startDelay = 0) {
    const boardPanel = document.querySelector(".board-panel");
    if (!boardPanel) return;
    const boardRect = boardPanel.getBoundingClientRect();

    // Find player's avatar position in scoreboard as the target
    const avatarEl = this.scoreboard?.querySelector(`.player-card-mini:nth-child(${player.id + 1}) .player-avatar`);
    let targetX, targetY;
    if (avatarEl) {
      const avatarRect = avatarEl.getBoundingClientRect();
      targetX = avatarRect.left + avatarRect.width / 2 - boardRect.left;
      targetY = avatarRect.top + avatarRect.height / 2 - boardRect.top;
    } else {
      targetX = boardRect.width - 30;
      targetY = 30 + player.id * 40;
    }

    // Cards originate from the supply/bank area (bottom-right of board)
    const supplyEl = document.getElementById("supplyOverview");
    let bankX, bankY;
    if (supplyEl) {
      const sr = supplyEl.getBoundingClientRect();
      bankX = sr.left + sr.width / 2 - boardRect.left;
      bankY = sr.top + sr.height / 2 - boardRect.top;
    } else {
      bankX = boardRect.width - 60;
      bankY = boardRect.height - 20;
    }

    let cardIndex = 0;
    RESOURCES.forEach(r => {
      if (gain[r] <= 0) return;
      for (let i = 0; i < gain[r]; i++) {
        const screenX = bankX;
        const screenY = bankY;

        const flyDelay = startDelay + cardIndex * 80;
        cardIndex++;

        setTimeout(() => {
          const card = document.createElement("div");
          card.className = `flying-card ${r}`;
          card.innerHTML = `<img src="${RESOURCE_ICON_PATH[r]}" alt="${r}" />`;
          card.style.left = `${screenX}px`;
          card.style.top = `${screenY}px`;
          card.style.setProperty("--fly-x", `${targetX - screenX}px`);
          card.style.setProperty("--fly-y", `${targetY - screenY}px`);
          boardPanel.appendChild(card);
          setTimeout(() => card.remove(), 600);
        }, flyDelay);
      }
    });
  }

  // ── VP Breakdown Tooltip ────────────────────────────────────────────
  _showVPTooltip(player, anchorEl, opts = null) {
    this._hideVPTooltip();
    const settlements = player.settlements.size;
    const cities = player.cities.size;
    const roads = player.roads.size;
    const devVP = this._seesPrivate(player) ? player.devVictoryPoints : 0; // opponents' VP cards stay hidden
    const longestRoad = this.longestRoadHolder === player.id ? 2 : 0;
    const largestArmy = this.largestArmyHolder === player.id ? 2 : 0;
    const total = settlements + cities * 2 + devVP + longestRoad + largestArmy + (this.sea ? this.sea.bonusVP(player) : 0); // ⚓
    const totalDevCards = DEV_CARD_TYPES.reduce((sum, t) => sum + player.devCards[t] + player.newDevCards[t], 0) + player.devVictoryPoints; // public count, VP cards included

    const tip = document.createElement("div");
    tip.className = "vp-tooltip";
    tip.id = "vpTooltip";

    // v0.84: what matters most first — cards and development cards in hand, knights, road — then the points, then pieces
    const row = (label, value, cls = "") => `<div class="vp-tooltip-row${cls}"><span class="vp-tooltip-label">${label}</span><span class="vp-tooltip-value">${value}</span></div>`;
    const cardsN = sumResources(player.resources);
    const limit = this._discardLimit();
    let html = `<div class="vp-tooltip-section">${this._you(player) ? "Your hand" : "In hand"}</div>`;
    html += `<div class="vp-tooltip-grid">`
      + `<span${cardsN > limit ? ' class="warn"' : ""}>${cicon("cards")}<b>${cardsN}</b><small>cards</small></span>`
      + `<span>${cicon("devcard")}<b>${totalDevCards}</b><small>dev cards</small></span>`
      + `<span>${cicon("knight")}<b>${player.knightsPlayed}</b><small>knights</small></span>`
      + `<span>${cicon("road")}<b>${player.longestRoadLength}</b><small>${this.sea ? "trade route" : "longest road"}</small></span></div>`;
    const lbw = this._lbOf?.(this.players.indexOf(player)); // v1.99.9 the live win chance, with the model it comes from
    if (lbw) html += row(tr("Win chance"), `<b>${lbw.pct}</b> <small>${this._lbModel()}</small>`) + (this._lbSumNote() ? `<div class="vp-tooltip-row"><small>${this._lbSumNote()}</small></div>` : "");
    html += '<div class="vp-tooltip-section" style="margin-top:0.35rem">Points</div>';
    const vpRows = [
      { label: `Settlements (${settlements}/5)`, value: settlements },
      { label: `Cities (${cities}/4)`, value: `${cities} × 2 = ${cities * 2}` },
    ];
    if (devVP > 0) vpRows.push({ label: "Dev points", value: devVP });
    if (longestRoad) vpRows.push({ label: this.sea ? "Longest trade route" : "Longest road", value: 2 }); // ⚓
    vpRows.push(...this._seaVpRows(player));
    if (largestArmy) vpRows.push({ label: "Largest army", value: 2 });
    vpRows.push({ label: "Total", value: total, total: true });
    html += vpRows.map((r) => row(r.label, r.value, r.total ? " vp-tooltip-total" : "")).join("");
    html += '<div class="vp-tooltip-section" style="margin-top:0.35rem">Pieces</div>';
    html += row("Roads", `${roads}/15`);
    if (this.sea) html += row("Ships", `${player.ships.size}/15`); // ⚓
    if (opts?.profile) html += `<button type="button" class="vp-tooltip-prof">Bot profile<span aria-hidden="true"> ›</span></button>`;
    tip.innerHTML = html;
    tip.querySelector(".vp-tooltip-prof")?.addEventListener("click", (ev) => { ev.stopPropagation(); this._hideVPTooltip(); openProfileSheet(this, { player }); });

    const rect = anchorEl.getBoundingClientRect();
    document.body.appendChild(tip);
    localize(tip); // v1.87 Dutch is longer: translate before the tooltip is measured and placed
    // Position below the anchor, clamped to viewport
    const tipRect = tip.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 4;
    // v0.84 phones: open under the ticker, so the next action stays readable
    const tk = this.isMobileLayout && !this.isLandscapePhone && anchorEl.closest(".pstrip") ? document.querySelector(".tkrow, #ticker") : null;
    if (tk) top = Math.max(top, tk.getBoundingClientRect().bottom + 4);
    // v1.88: and under the board tools (Fit, zoom + / -), never over them
    if (tk) document.querySelectorAll("#fitBoardBtn, #zoomInBtn, #zoomOutBtn").forEach((b) => { const r = b.getBoundingClientRect(); if (r.width && r.top < top + tipRect.height && r.bottom > top && r.left < left + tipRect.width && r.right > left) top = Math.max(top, r.bottom + 6); });
    // Keep within viewport
    if (left + tipRect.width > window.innerWidth - 8) left = window.innerWidth - tipRect.width - 8;
    if (left < 8) left = 8;
    if (top + tipRect.height > window.innerHeight - 8) top = rect.top - tipRect.height - 4;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  _hideVPTooltip() {
    const tip = document.getElementById("vpTooltip");
    if (tip) tip.remove();
  }

  // `limits` (optional): max picks per resource, e.g. the bank's stock for Year of Plenty
  _showResourcePicker(title, count, onConfirm, limits = null) {
    const existing = document.getElementById("resourcePickerOverlay");
    if (existing) existing.remove();
    const overlay = document.createElement("div");
    overlay.id = "resourcePickerOverlay";
    overlay.className = "resource-picker-overlay tm-modal";
    const picks = [];
    const renderPicker = () => {
      const n = (r) => picks.filter((p) => p === r).length;
      overlay.innerHTML = `
        <div class="resource-picker-panel" role="dialog" aria-label="${title}">
          <div class="resource-picker-title">${title}</div>
          <div class="resource-picker-selected">${picks.length} of ${count} chosen${picks.length ? `: ${picks.map((p) => RESOURCE_LABEL[p]).join(", ")}` : ""}</div>
          <div class="resource-picker-grid">
            ${RESOURCES.map((r) => `
              <button type="button" class="resource-picker-btn ${r}" data-res="${r}"${(limits && n(r) >= limits[r]) || picks.length >= count ? " disabled" : ""}>
                <span class="card">${cardSvg(r)}</span><span>${RESOURCE_LABEL[r]}</span><span class="pk">${n(r) ? `×${n(r)}` : ""}</span>
              </button>`).join("")}
          </div>
          <div class="resource-picker-actions">
            <button type="button" class="btn resource-picker-undo" ${picks.length ? "" : "disabled"}>Undo</button>
            <button type="button" class="btn primary resource-picker-confirm" ${picks.length === count ? "" : "disabled"}>${icon("check")}Confirm</button>
          </div>
        </div>`;
      overlay.querySelectorAll(".resource-picker-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (picks.length >= count || btn.disabled) return;
          picks.push(btn.dataset.res);
          this.sfx.click();
          renderPicker();
        });
      });
      overlay.querySelector(".resource-picker-undo").addEventListener("click", () => { picks.pop(); renderPicker(); });
      overlay.querySelector(".resource-picker-confirm").addEventListener("click", () => {
        if (picks.length !== count) return;
        overlay.remove();
        onConfirm(picks);
      });
    };
    renderPicker();
    document.body.appendChild(overlay);
  }

  // ══ Theme layer (src/themes/*, themes/*.css) ═════════════════════════
  // Themes change art, tokens and motion only; the DOM below is shared by every theme.

  _initTheme() {
    this.theme = THEMES[storedThemeId()];
    document.documentElement.dataset.theme = this.theme.id;
    applyMotionAttr();
    try { document.documentElement.dataset.handCounts = localStorage.getItem("colonist.handCounts") || "stack"; } catch (_) { /* private mode */ }
    this.theme.setPalette?.(currentPalette());
    installSprite(this.theme);
    this.app = document.querySelector("#app");
    this.fx = new Fx(this);
    initAvatarAnim(this);
    this.boardRenderer = this.theme.canvasArt ? new SvgBoardRenderer(this, this.theme) : null;
    this._fitScale = 1;
    const $ = (s) => document.querySelector(s);
    this.playerStrip = $("#playerStrip");
    this.tickerText = $("#tickerText");
    this.tickerIcon = $("#tickerIcon");
    this.turnBanner = $("#turnBanner");
    this.turnBannerTitle = $("#turnBannerTitle");
    this.cancelActionBtn = $("#cancelActionBtn");
    this.confirmPill = $("#confirmPill");
    this.waitingBar = $("#waitingBar");
    this.handSummary = $("#handSummary");
    this.handBar = $("#handBar");
    this.handArea = $("#handArea");
    this.scrim = $("#scrim");
    this.mtop = $("#mtop");
    this.boardWrap = $("#boardWrap");
    this._updateLayoutMode();
    loadFonts(this.theme).then(() => {
      this.boardRenderer?.invalidateStatic();
      this._invalidateUI();
      if (this.players) this.render();
    });
  }

  _updateLayoutMode() {
    // Phones in any orientation (incl. landscape: short screens) use the touch layout
    this.isMobileLayout = window.matchMedia(MOBILE_MQ).matches;
    this.isLandscapePhone = window.matchMedia(LANDSCAPE_MQ).matches;
  }

  _bindThemeUI() {
    const $ = (s) => document.querySelector(s);
    this.settingsUI = new SettingsUI(this);
    $("#settingsBtn")?.addEventListener("click", () => this.settingsUI.open("look"));
    $("#mMenuBtn")?.addEventListener("click", () => this.menu.show());
    $("#menuBtn")?.addEventListener("click", () => this.menu.show());
    renderQuickToggle($("#themeToggle"), this);
    $("#fitBoardBtn")?.addEventListener("click", () => this.resetViewTransform());
    $("#zoomInBtn")?.addEventListener("click", () => this.zoomBy(1.2));
    $("#zoomOutBtn")?.addEventListener("click", () => this.zoomBy(1 / 1.2));
    $("#tickerMore")?.addEventListener("click", () => this.toggleLog(true));
    $("#tickerText")?.addEventListener("click", () => this.toggleLog(true));
    $("#journalClose")?.addEventListener("click", () => this.toggleLog(false));
    $("#mBuildBtn")?.addEventListener("click", () => this.openBuildTray());
    $("#dockPicker")?.addEventListener("click", (e) => {
      // v2.00.6 a victim button already handled on pointerup (see _trayPtrUp) must not act twice on the click that follows
      if (this._trayPtrAt && performance.now() - this._trayPtrAt < 700 && e.target.closest?.("[data-victim],[data-steal]")) { this._trayPtrAt = 0; return; }
      this._onTrayClick(e);
    });
    $("#dockPicker")?.addEventListener("pointerdown", (e) => this._trayPtrDown(e));
    $("#dockPicker")?.addEventListener("pointerup", (e) => this._trayPtrUp(e));
    $("#dockPicker")?.addEventListener("pointercancel", () => this._trayPtrEnd());
    $("#buildSheetClose")?.addEventListener("click", () => this.toggleBuildSheet(false));
    $("#mCardsBtn")?.addEventListener("click", (e) => { e.stopPropagation(); this.openCardsTray(); });
    $("#mBuyBtn")?.addEventListener("click", (e) => this._onBuyBtn(e));
    // v0.84: a tap anywhere else lets go of a selected card / closes the bank popover and the dock tip
    document.addEventListener("pointerdown", (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (this.devSel && !t.closest("#resourceCardStrip .card[data-dev], #devBubble")) { this.devSel = null; this.renderResourceCards(); }
      if (this._handInfoOpen && !t.closest("#handTotal, #handInfo")) this._toggleHandInfo(false);
      if (!t.closest("#mBuyBtn, #dockTip")) this._hideTip();
      // a player's breakdown closes on any tap elsewhere too (a board tap never makes a click event)
      if (document.getElementById("vpTooltip") && !t.closest("#vpTooltip, [data-seat]")) this._hideVPTooltip();
    }, true);
    $("#devPickerClose")?.addEventListener("click", () => this.hideDevCardPicker());
    this.cancelActionBtn?.addEventListener("click", () => { if (this.cancelActionBtn.dataset.goldUndo && this._seaGoldUndoable?.()) this._seaGoldUndo(); else this.cancelPlacement(); });
    $("#tickerCancel")?.addEventListener("click", (e) => { e.stopPropagation(); if (this._seaGoldUndoable?.()) this._seaGoldUndo(); else this.cancelPlacement(); });
    $("#newGameMainBtn")?.addEventListener("click", () => this._showDifficultyModal());
    $("#confirmPillCancel")?.addEventListener("click", () => { this.confirmBuild = null; this.render(); });
    $("#confirmPillPlace")?.addEventListener("click", () => this._confirmViaIcon());
    $("#confirmPillVictims")?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-victim]");
      const cb = this.confirmBuild;
      if (!b || cb?.type !== "robber") return;
      const id = Number(b.dataset.victim);
      if (!this._stealVictims(cb.id, this.currentPlayer).includes(id)) return;
      cb.victim = id;
      this.sfx.click();
      this.render();
    });
    // choosing something in the mobile build sheet closes it
    this.actionPromptBuild?.addEventListener("click", (e) => {
      if (e.target.closest(".bbtn") && this.isMobileLayout) window.setTimeout(() => this.toggleBuildSheet(false), 0);
    });
    this.scrim?.addEventListener("click", () => {
      this.toggleBuildSheet(false);
      this.hideDevCardPicker();
      if (this.railLog?.classList.contains("open")) this.toggleLog(false);
      if (this.tradeModal?.style.display !== "none" && !this.tradeLocked) this.closeTradeModal();
      this._syncScrim();
    });
    this._bindSheetSwipe();
    const cards = this.resourceCardStrip;
    cards?.addEventListener("scroll", () => this.handArea?.classList.toggle("scrolled", cards.scrollLeft > 8), { passive: true });
    // Keep the scrim in sync with whichever sheet code opens or closes
    const mo = new MutationObserver(() => this._syncScrim());
    [this.tradeModal, this.devCardPicker, this.victimPanel, this.discardPanel, this.incomingTradePanel, this.railLog, this.app].forEach((el) => {
      if (el) mo.observe(el, { attributes: true, attributeFilter: ["style", "class"] });
    });
    window.matchMedia(MOBILE_MQ).addEventListener?.("change", () => this._queueResize(true));
    window.matchMedia(LANDSCAPE_MQ).addEventListener?.("change", () => this._queueResize(true));
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) { if (this._rzPending) this._queueResize(); else this.boardRenderer?.requestDraw(); }
      else this.saveToStorage(); // backgrounded on a phone: may be killed without pagehide
    });
    window.addEventListener("pagehide", () => this.saveToStorage());
    window.addEventListener("resize", () => this._clampFloaters());
    // The board area changes size without a window resize (chrome bars laying out after load, the
    // hand fan, sheets): keep the canvas backing store in step with its box, or the board is drawn
    // squeezed and taps land in the wrong place.
    const box = this.canvas.parentElement;
    if (box && window.ResizeObserver) {
      new ResizeObserver(() => this._queueResize(false)).observe(box);
    }
    // Sunny Island colour palette (<html data-palette="light|vivid">): re-bake the board in place
    document.addEventListener("colonist:palette", () => this._applyPalette());
    new MutationObserver(() => this._applyPalette()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette"] });
    // v1.04 proposal (dusk-104): Auto · time of day never switches while you are mid-move — not during your own build /
    // trade phase, a placement, the robber, or in Rush (there it waits for the next roll). Turn changes and Rush rolls
    // call _palCalmTick(); the minute timer covers the home screen and bot turns.
    window.__colonistPaletteGate = () => this._palForce || (!this.isRush?.() && !this.pendingAction && !this.confirmBuild && !this.setupPhase && !(this.currentPlayer?.isHuman && this.phase === "main") && !this._robberInProgress?.());
  }

  _palCalmTick() { this._palForce = true; try { paletteTick(); } finally { this._palForce = false; } }

  /** Bottom sheets (trade, journal, settings): drag the top edge down to dismiss, like the grabber says. */
  _bindSheetSwipe() {
    let drag = null;
    const SHEETS = "#tradeModal, #railLog.open, #devCardPicker"; // v1.99: Settings is a page now, no swipe-down
    const dismiss = (el) => {
      if (el.id === "tradeModal") { if (!this.tradeLocked) this.closeTradeModal(); else return false; }
      else if (el.id === "railLog") this.toggleLog(false);
      else if (el.id === "devCardPicker") this.hideDevCardPicker();
      else if (el.classList.contains("st-card")) this.settingsUI?.close();
      this._syncScrim();
      return true;
    };
    document.addEventListener("touchstart", (e) => {
      if (!this.isMobileLayout || e.touches.length !== 1) return;
      const el = e.target.closest(SHEETS);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const t = e.touches[0];
      // only from the top strip (grabber + title) so lists inside still scroll
      if (t.clientY - r.top > 64 || e.target.closest("button, input, select, [role=tab]")) return;
      drag = { el, y0: t.clientY, dy: 0 };
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (!drag) return;
      drag.dy = Math.max(0, e.touches[0].clientY - drag.y0);
      drag.el.style.transition = "none";
      drag.el.style.translate = `0 ${drag.dy}px`;
    }, { passive: true });
    const end = () => {
      if (!drag) return;
      const { el, dy } = drag;
      drag = null;
      el.style.transition = "translate 180ms ease-out";
      el.style.translate = "";
      if (dy > 80) dismiss(el);
      window.setTimeout(() => { el.style.transition = ""; }, 200);
    };
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", end, { passive: true });
  }

  _applyPalette() {
    const T = this.theme;
    // v1.04 proposal: a soft (Auto) switch fades a snapshot of the old board out over the re-baked one
    const soft = document.documentElement.classList.contains("pal-fade") && this.canvas?.width && !motionReduced();
    let snap = null;
    if (soft && T?.paletteId !== currentPalette()) {
      try {
        snap = document.createElement("canvas");
        snap.width = this.canvas.width; snap.height = this.canvas.height;
        snap.getContext("2d").drawImage(this.canvas, 0, 0);
        const r = this.canvas.getBoundingClientRect(), pr = this.canvas.offsetParent?.getBoundingClientRect() || { left: 0, top: 0 };
        snap.style.cssText = `position:absolute;left:${r.left - pr.left}px;top:${r.top - pr.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none;z-index:1`;
      } catch (e) { snap = null; }
    }
    if (!T?.setPalette || !T.setPalette(currentPalette())) return;
    if (snap && this.canvas.offsetParent) {
      this.canvas.offsetParent.appendChild(snap);
      snap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1400, easing: "ease-in-out", fill: "forwards" }).onfinish = () => snap.remove();
    }
    installSprite(T);
    this._applyThemeToPlayers();
    this._invalidateUI();
    this.boardRenderer?.invalidateStatic();
    this.render();
  }

  // Floating pills and popovers never poke out of the screen: after layout, any that crosses the
  // left/right edge (narrow phones, an odd container width, long names) is shifted back inside.
  _clampFloaters() {
    if (this._clampRaf) return;
    this._clampRaf = window.requestAnimationFrame(() => {
      this._clampRaf = 0;
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const M = 8;
      document.querySelectorAll(ColonistFullGame.FLOATERS).forEach((el) => {
        if (el.hidden || !el.offsetParent && getComputedStyle(el).position !== "fixed") return;
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        const cur = parseFloat(el.style.translate) || 0; // shift applied last time
        const left = r.left - cur, right = r.right - cur;
        let dx = 0;
        if (right > vw - M) dx = vw - M - right;
        if (left + dx < M) dx = M - left;
        dx = Math.round(dx);
        if (dx !== cur) el.style.translate = dx ? `${dx}px 0` : "";
      });
    });
  }

  static FLOATERS = "#confirmPill, .confirm-pill, .ai-reasoning-popup, .rush-offers, .toasts, .update-chip, .vp-tooltip";

  _syncScrim() {
    if (!this.scrim) return;
    const shown = (el) => el && el.style.display !== "none" && !el.closest(".rush-seven");
    const mobile = this.isMobileLayout;
    const any = mobile
      ? this.app?.classList.contains("build-open") || this.railLog?.classList.contains("open") || [this.devCardPicker, this.victimPanel, this.discardPanel, this.incomingTradePanel].some(shown) // v0.81: the compact trade sheet leaves the board visible
      : [this.victimPanel, this.discardPanel, this.incomingTradePanel].some(shown);
    this.scrim.hidden = !any;
    this.app?.classList.toggle("trade-open", !!(mobile && shown(this.tradeModal)));
  }

  toggleBuildSheet(force) {
    const open = force ?? !this.app.classList.contains("build-open");
    this.app.classList.toggle("build-open", open && this.isMobileLayout);
    if (open) { this.hideDevCardPicker(); this.hideTradePanel(); }
    this._syncScrim();
  }

  cancelPlacement() {
    // a card played by mistake (Knight before a tile, Road Building before a road) goes back to the hand
    if (this.devPlayed && this._cancelDevPlay()) return;
    if (this.trayMode && !(this.confirmBuild && this.confirmBuild.type !== "robber")) { this.closeTray(); return; }
    if (this.confirmBuild && this.confirmBuild.type !== "robber") this.confirmBuild = null;
    if (this.pendingAction && this.pendingAction !== "robber") {
      this.pendingAction = null;
      this.canvas.style.cursor = "grab";
    }
    if (this.sea) this.sea.moveSel = null; // ⚓
    this.render();
  }

  /** The confirm pill / Place button: same path as tapping the ✓ on the board. */
  _confirmViaIcon() {
    const ic = this.getConfirmIconCenter();
    if (!ic) return;
    if (this.confirmBuild?.type === "robber") {
      this._applyRobber(this.currentPlayer, this.confirmBuild.id, this.confirmBuild.victim);
      return;
    }
    this._viaIcon = true;
    try {
      if (this.setupPhase) {
        this.handleSetupClick(ic.x, ic.y);
        this.render();
        return;
      }
      const s = this.worldToScreen(ic.x, ic.y);
      const rect = this.canvas.getBoundingClientRect();
      this.handleBoardClick({ clientX: rect.left + (s.x * rect.width) / this.boardWidth, clientY: rect.top + (s.y * rect.height) / this.boardHeight });
    } finally { this._viaIcon = false; }
  }

  // ══ Direct manipulation: Undo, dock trays, inline pickers ═══════════════
  // Phones: Build / Cards / Year of Plenty / Monopoly / robber / discard replace the four dock
  // buttons with a "tray" in the same 60 px row (no sheets, no scrim); the ticker line above the
  // board says what to do. Desktop uses the same tray in its action area.

  /** v0.86 "Steal from…" with 3+ victims: a two-column grid of rows (full names, "cards · VP"); an odd last one spans both. */
  /** v2.00 One "Steal from…" button's content and aria-label: portrait, name, "N cards · X pts" and what the human can KNOW of the hand (public tracker,
   *  certain cards first, then "?×k"); the real hidden hand is never read for the icons. known + unknown = the hand size. */
  _victimInner(p) {
    const n = sumResources(p.resources), pts = this.displayVictoryPoints(p), h = this._publicHand(p), nl = langNow() === "nl";
    const kinds = Object.keys(h.known).filter((r) => h.known[r] > 0);
    const chips = kinds.map((r) => `<i class="vr" data-res="${r}"><img src="${RES_ICON_URL[r]}" alt="" draggable="false"><b>${h.known[r]}</b></i>`).join("")
      + (h.unknown > 0 ? `<i class="vr vq" data-unknown="${h.unknown}"><b>?${kinds.length || h.unknown > 9 ? h.unknown : "×" + h.unknown}</b></i>` : "");
    const words = kinds.map((r) => `${h.known[r]} ${(nl ? RES_NL : RESOURCE_LABEL)[r].toLowerCase()}`);
    if (h.unknown > 0) words.push(`${h.unknown} ${nl ? "onbekend" : "unknown"}`);
    const aria = `${p.name}: ${words.length ? words.join(", ") + ", " : nl ? "geen kaarten, " : "no cards, "}${pts} ${nl ? (pts === 1 ? "punt" : "punten") : (pts === 1 ? "point" : "points")}`.replace(/"/g, "&quot;");
    return { aria, html: `${this._av(p)}<span class="vn"><b class="who pc-${p.id}">${p.name}</b><small>${n} card${n === 1 ? "" : "s"} · ${pts} pts</small>${n ? `<span class="vh" aria-hidden="true">${chips}</span>` : ""}</span>` };
  }

  _victimGrid(btns) {
    return btns.length >= 3 ? `<div class="vgrid" data-n="${btns.length}">${btns.join("")}</div>` : btns.join("");
  }

  // ── Confirm builds (v1.20) ──────────────────────────────────────────
  /** "always" (tap picks the spot, Confirm builds) | "unsure" (picks only close calls) | "never" (builds at once, Undo). */
  _confirmLevel() {
    return this.confirmMode || "unsure"; // nothing stored: When unsure (also on touch)
  }

  /** The old boolean: true only when "Always" was chosen on purpose (robber / Year of Plenty keep their own quick flow otherwise). */
  get confirmPlacements() { return this.confirmMode === "always"; }
  set confirmPlacements(on) { this.confirmMode = on ? "always" : "unsure"; }

  _setConfirmMode(mode) {
    if (!CONFIRM_MODES.includes(mode)) return;
    this.confirmMode = mode;
    try { localStorage.setItem("colonist.confirmMode", mode); localStorage.removeItem("colonist.confirmPlacements"); } catch (_) {}
    this._dropUndo();
    this._cancelRobberTimer();
    this.confirmBuild = null;
    this._renderConfirmSetting();
    this.render();
  }

  /** Settings › Game: the 3-way "Confirm builds" row (one short line each; details behind ⓘ). */
  _renderConfirmSetting() {
    const host = document.querySelector("#confirmModeRow");
    if (!host) return;
    const cur = this._confirmLevel();
    const LINES = { always: "Tap a spot, then Confirm.", unsure: "Asks only when a tap is unclear.", never: "Builds at once. Undo for 8 s." };
    host.innerHTML = `<div class="cm-h"><b id="cmLbl">Confirm builds</b><button type="button" class="cm-info" data-cm-info aria-label="More about Confirm builds" aria-expanded="false" title="What the three options do">How it works</button></div>
      <div class="seg cm-seg" role="radiogroup" aria-labelledby="cmLbl">${CONFIRM_MODES.map((m) => `<button type="button" role="radio" data-cm="${m}" aria-checked="${cur === m}" class="${cur === m ? "on" : ""}">${{ always: "Always", unsure: "When unsure", never: "Never" }[m]}</button>`).join("")}</div>
      <small class="st-note cm-line">${LINES[cur]}</small>
      <small class="st-note cm-more" hidden>Always: a tap shows the spot, Confirm builds it. When unsure: builds at once, but asks when a tap could mean two things (corner or road, road or ship; Seafarers coast corners). Never: every tap builds; Undo for 8 s.</small>`;
    host.querySelectorAll("[data-cm]").forEach((b) => b.addEventListener("click", () => this._setConfirmMode(b.dataset.cm)));
    host.querySelector("[data-cm-info]").addEventListener("click", (e) => { const m = host.querySelector(".cm-more"); m.hidden = !m.hidden; e.currentTarget.setAttribute("aria-expanded", String(!m.hidden)); });
    this._renderUndoSetting();
  }

  /** v2.01 Settings > Game > Undo: 8 seconds (the default) or Always. Always = every placement of this turn can be taken back, last first,
   *  until something happens that shows hidden or random information or involves another player (see _undoBarrier). Not in Rush (bots and
   *  the clock act at the same time) and not in a 5-6 player build window; there the 8 seconds stay. */
  _undoAlways() { return this.undoMode === "always" && !this.rush && !this.sbp; }

  _setUndoMode(mode) {
    if (!UNDO_MODES.includes(mode)) return;
    this.undoMode = mode;
    try { if (mode === "always") localStorage.setItem("colonist.undoMode", mode); else localStorage.removeItem("colonist.undoMode"); } catch (_) {}
    this._dropUndo();
    this._renderUndoSetting();
    this.render();
  }

  /** Settings > Game: the 2-way "Undo" row (short line each, like Confirm builds). */
  _renderUndoSetting() {
    const host = document.querySelector("#undoModeRow");
    if (!host) return;
    const cur = this.undoMode;
    const LINES = { timed: "Take a build back for 8 seconds.", always: "Take builds back, last first, until you roll, trade, buy a card or end your turn." };
    host.innerHTML = `<div class="cm-h"><b id="umLbl">Undo</b></div>
      <div class="seg cm-seg um-seg" role="radiogroup" aria-labelledby="umLbl">${UNDO_MODES.map((m) => `<button type="button" role="radio" data-um="${m}" aria-checked="${cur === m}" class="${cur === m ? "on" : ""}">${{ timed: "8 seconds", always: "Always" }[m]}</button>`).join("")}</div>
      <small class="st-note cm-line um-line">${LINES[cur]}</small>`;
    host.querySelectorAll("[data-um]").forEach((b) => b.addEventListener("click", () => this._setUndoMode(b.dataset.um)));
  }

  /** What Undo must put back besides the pieces: the public card tracker of the builder and the statistics log (Undo always only). */
  _undoSnap(player) {
    const t = this._aiTrk(), snap = { trk: { est: { ...t.est[player.id] }, lb: { ...this._aiLb(player.id) } } };
    if (this.stats && !this._replay) { this._stSync(); snap.ev = this.stats.ev.length; }
    return snap;
  }

  /** The statistics log forgets an undone placement (Undo always): its events go, the board snapshot follows the board. */
  _undoStats(u) {
    if (u.ev == null || !this.stats || this._replay) return;
    this.stats.ev.length = Math.min(this.stats.ev.length, u.ev);
    this._stBase = this._stSnap();
    this.stats.vp[this.stats.steps.length] = this.players.map((q) => q.victoryPoints);
  }

  /** Benign UI moves (opening the Build tray, picking a piece): the 8 s Undo goes, an Undo-always stack stays. */
  _keepUndo() { if (!this._undoAlways()) this._dropUndo(); }

  /** Something that shows hidden or random information, or involves another player (roll, card bought or played, steal, trade, discard, End turn):
   *  nothing before it can be taken back any more. Only acts in Undo always (the 8 s Undo keeps its old call sites). */
  _undoBarrier() { if (this.undoState || this.undoStack?.length) this._dropUndo(); }

  /** Offer to take back the last placement (ms = 0: until something else happens). */
  _setUndo(u, ms = UNDO_MS) {
    if (this._undoTimer) { window.clearTimeout(this._undoTimer); this._timers.delete(this._undoTimer); this._undoTimer = null; }
    const prev = this.undoState, stackable = (x) => x && (x.kind === "build" || x.kind === "moveShip");
    // Undo always: a build or ship move goes on top of the ones before it (same player, same turn); anything else replaces them
    if (this._undoAlways() && ms === 0 && stackable(u) && stackable(prev) && prev.pid === u.pid) this.undoStack.push(prev);
    else this.undoStack = [];
    this.undoState = u;
    u.ms = ms;
    this.requestBoardDraw?.(); // the ring on the built piece
    if (ms) {
      // v0.81: a dock tray tied to the undo ("Ship moved") goes with it, and End turn comes back
      this._undoTimer = this._later(() => { this._undoTimer = null; if (this.undoState === u) { this._dropUndo(); if (u.dock) this.render(); } }, ms);
    }
    this._renderUndo();
  }

  _dropUndo() {
    if (this._undoTimer) { window.clearTimeout(this._undoTimer); this._timers?.delete(this._undoTimer); this._undoTimer = null; }
    if (this.undoStack?.length) this.undoStack = [];
    if (!this.undoState) return;
    this.undoState = null;
    this._renderUndo();
    this.requestBoardDraw?.();
  }

  _renderUndo() {
    let el = document.querySelector("#undoToast");
    // docked in the ticker row on phones / under the turn banner on desktop: it never covers tiles
    const home = document.querySelector(this.isMobileLayout ? "#mtop .tkrow" : "#boardWrap .lefttop");
    if (!el) {
      if (!home) return;
      el = document.createElement("div");
      el.id = "undoToast";
      el.className = "undo-toast";
      el.setAttribute("role", "status");
      el.hidden = true;
      el.addEventListener("click", (e) => { if (e.target.closest("[data-undo]")) this.undoLast(); });
    }
    if (home && el.parentElement !== home) home.appendChild(el);
    const u = this.undoState;
    if (!u || u.dock) { el.hidden = true; el.innerHTML = ""; home?.style.removeProperty("--ut-w"); return; } // ⚓ a ship move offers Undo in the dock
    el.hidden = false;
    el.classList.toggle("timed", !!u.ms);
    el.style.setProperty("--undo-ms", `${u.ms || 0}ms`);
    el.innerHTML = `${icon(u.icon || "check")}<span class="ut">${u.label}</span><button type="button" class="btn primary ut-btn" data-undo aria-label="Undo: ${u.label}${this.undoStack?.length ? ` (${this.undoStack.length + 1})` : ""}">${icon("undo")}Undo${u.noun ? ` ${u.noun}` : ""}${this.undoStack?.length ? `<small class="ut-n" aria-hidden="true">${this.undoStack.length + 1}</small>` : ""}</button><span class="ut-time" aria-hidden="true"><i></i></span>`;
    if (home?.classList.contains("tkrow")) home.style.setProperty("--ut-w", `${Math.ceil(el.getBoundingClientRect().width || 112)}px`); // v1.89 the ticker text stops before the pill
  }

  /** Take back the last placement (or Year of Plenty picks): pieces, cards, bonuses and the log line. */
  undoLast() {
    const u = this.undoState;
    if (!u) return;
    const rest = this.undoStack; // Undo always: the placements before this one (a failed undo drops them all: the board is not as expected)
    this._dropUndo();
    const p = this.players[u.pid];
    const g = this.geometry;
    const dropLogs = (list) => { if (list?.length) this.logEntries = this.logEntries.filter((e) => !list.includes(e)); };
    if (u.kind === "setup") {
      const node = g.nodes[u.id];
      if (!this.setupPhase || this.setupAction !== "road" || node.owner !== p.id) return;
      node.owner = null; node.structure = null; p.settlements.delete(u.id);
      this.emit({ type: "unbuilt", seat: p.id, piece: "settlement", at: u.id });
      this.setupAction = "settlement";
      this.lastSetupNodeId = null;
      this.logEntries.length = Math.min(this.logEntries.length, u.logLen);
      this._undoStats(u);
    } else if (u.kind === "build") {
      if (u.paid && !hasResources(this.bank, u.paid)) return;
      if (u.type === "ship") { // ⚓
        if (!this.sea?.removeShip(p, u.id)) return;
      } else if (u.type === "road") {
        const e = g.edges[u.id];
        if (e.owner !== p.id) return;
        e.owner = null; p.roads.delete(u.id);
      } else if (u.type === "settlement") {
        const n = g.nodes[u.id];
        if (n.owner !== p.id || n.structure !== "settlement") return;
        n.owner = null; n.structure = null; p.settlements.delete(u.id);
        if (u.isle) { this.sea?.dropBonus(p, u.isle.island); this._seaIslandNote = null; } // ⚓
      } else {
        const n = g.nodes[u.id];
        if (n.owner !== p.id || n.structure !== "city") return;
        n.structure = "settlement"; p.cities.delete(u.id);
        if (u.sOrder) { p.settlements.clear(); u.sOrder.forEach((id) => p.settlements.add(id)); } else p.settlements.add(u.id); // (the set keeps its order: the saved game is exactly as before)
      }
      if (u.paid) {
        RESOURCES.forEach((r) => { this.bank[r] -= u.paid[r] || 0; p.resources[r] += u.paid[r] || 0; });
        this.emit({ type: "received", seat: p.id, cards: u.paid }); // the refund
      }
      this.emit({ type: "unbuilt", seat: p.id, piece: u.type, at: u.id });
      const pos = this.getBuildPosition({ type: u.type, id: u.id });
      this.placementAnims = this.placementAnims.filter((a) => a.x !== pos.x || a.y !== pos.y);
      this.freeRoadsRemaining = u.free;
      this.pendingAction = u.pa;
      this.trayMode = u.tray;
      this.longestRoadHolder = u.lr;
      this.largestArmyHolder = u.la;
      dropLogs(u.logs);
      this.recomputeScores();
      if (u.trk) { const t = this._aiTrk(); t.est[p.id] = { ...u.trk.est }; t.lb[p.id] = { ...u.trk.lb }; } // the tracker forgets the build: exactly as before it
      this._undoStats(u); // and so does the statistics log
    } else if (u.kind === "moveShip") { // ⚓
      this._seaUndoMove(u);
    } else if (u.kind === "gold") { // ⚓ v0.86: the last gold pick, taken back as a whole
      if (!this._seaUndoGold(u)) return;
    } else if (u.kind === "yop") {
      if (!u.picks.every((r) => p.resources[r] > 0)) return;
      u.picks.forEach((r) => { p.resources[r] -= 1; this.bank[r] += 1; });
      this.emit({ type: "paid", seat: p.id, cost: u.picks.reduce((o, r) => { o[r] = (o[r] || 0) + 1; return o; }, {}) }); // the cards go back to the bank
      dropLogs(u.logs);
      this.devPick = { type: "yearOfPlenty", count: u.picks.length, picks: [] };
      this.recomputeScores();
    }
    if (rest.length && this._undoAlways()) { // the one before comes up next
      this.undoStack = rest;
      const next = this.undoStack.pop();
      this.undoState = next;
      this.requestBoardDraw?.();
      this._renderUndo();
    }
    this.sfx.click();
    this.saveToStorage();
    this.render();
  }

  /** ["ore","ore"] -> "+2 Ore"; ["ore","wheat"] -> "+1 Ore +1 Grain" */
  _plusList(list) {
    return RESOURCES.filter((r) => list.includes(r)).map((r) => `+${list.filter((x) => x === r).length} ${RESOURCE_LABEL[r]}`).join(" ") || "nothing";
  }

  /** A short line in the ticker / turn banner (e.g. why a tile can't take the robber). */
  _flashPrompt(text, ms = 2600) {
    this._flash = { text, until: Date.now() + ms };
    document.querySelector("#ticker")?.classList.add("flash"); // v1.99.2: a refusal reason wraps to two lines (never cut off with "…")
    this.renderStatusAndControls();
    window.clearTimeout(this._flashTimer);
    this._flashTimer = window.setTimeout(() => { this._flash = null; this._tickerPromptKey = null; document.querySelector("#ticker")?.classList.remove("flash"); this.renderStatusAndControls(); }, ms);
  }

  _robberBlockedReason(hexId, mover) {
    if (hexId === this.robberHexId) return "The robber is already on that tile — pick another one";
    if (this.sea && hexId === this.sea.pirateHexId) return "The pirate is already there — pick another sea hex"; // ⚓
    const prot = [...new Set(this.geometry.hexes[hexId].nodes.map((id) => this.geometry.nodes[id].owner)
      .filter((o) => o != null && this._isRobberProtected(o, mover)))].map((o) => this.players[o].name);
    return prot.length ? `${prot.join(" and ")} ${prot.length > 1 ? "are" : "is"} protected · players with ${FRIENDLY_ROBBER_VP} points or fewer can't be robbed` : "The robber can't go there";
  }

  _startRobberTimer() {
    this._cancelRobberTimer();
    const cb = this.confirmBuild;
    this._robberTimerAt = Date.now();
    this._robberTimer = this._later(() => {
      this._robberTimer = null;
      if (this.confirmBuild !== cb || this.pendingAction !== "robber" || !this.currentPlayer?.isHuman) return;
      this._applyRobber(this.currentPlayer, cb.id, cb.victim);
    }, ROBBER_SETTLE_MS);
  }

  _cancelRobberTimer() {
    if (!this._robberTimer) return;
    window.clearTimeout(this._robberTimer);
    this._timers?.delete(this._robberTimer);
    this._robberTimer = null;
  }

  /** Take back a development card that was played by mistake, before it did anything. */
  _cancelDevPlay() {
    const d = this.devPlayed;
    if (!d) return false;
    const p = this.players[d.pid];
    if (d.type === "knight" && (this.pendingAction !== "robber" || this.confirmBuild)) return false;
    if (d.type === "roadBuilding" && this.freeRoadsRemaining !== d.free) return false;
    this.devPlayed = null;
    p.devCards[d.type] += 1;
    if (this.isRush()) p.rushDevPlayed = false; else this.currentTurnPlayedDevCard = false;
    if (d.type === "knight") {
      p.knightsPlayed -= 1;
      this.largestArmyHolder = d.la;
      this.pendingAction = null;
      this.robberContext = null;
    } else if (d.type === "roadBuilding") {
      this.freeRoadsRemaining = 0;
      this.pendingAction = null;
    } else {
      this.devPick = null;
    }
    this.logEntries = this.logEntries.filter((e) => !d.logs.includes(e));
    if (d.ev != null && this.stats?.ev?.length > d.ev) this.stats.ev.length = d.ev; // and its stats events (the Knight, a Largest army award)
    this.canvas.style.cursor = "grab";
    this.recomputeScores();
    this.saveToStorage();
    this.render();
    return true;
  }

  /** Phones: Build opens the build tray and shows every spot you can build on right away. */
  openBuildTray(force) {
    const open = force ?? this.trayMode !== "build";
    if (!open) { this.closeTray(); return; }
    const player = this.currentPlayer;
    if (!player?.isHuman || this.winner || !this._buildPhase() || (this._robberInProgress() || this._seaHumanBlocked()) /* ⚓ gold pick */ || this.devPick) return;
    this._keepUndo();
    this.hideTradePanel();
    this.trayMode = "build";
    this.confirmBuild = null;
    this._autoPick = false;
    if (!this.freeRoadsRemaining) this.pendingAction = this._canPlaceAnything(player) ? "build" : null;
    this.canvas.style.cursor = this.pendingAction ? "crosshair" : "grab";
    this.sfx.click();
    this.render();
  }

  /** v0.84: there is no Cards tray any more; "P" / the old entry points select a card in the hand instead
   *  (the first one you can play, else the first you hold). */
  openCardsTray(focus = null) {
    if (this.hotseat && (this.hsCoverOn != null || this._hsAway() || this.handHidden)) return; // pass & play: not this holder's move
    if (this._robberInProgress() || this.devPick) return;
    const h = this._me();
    if (!h) return;
    const held = [...DEV_CARD_TYPES.filter((t) => h.devCards[t] + h.newDevCards[t] > 0), ...(h.devVictoryPoints ? ["victoryPoint"] : [])];
    const t = focus && held.includes(focus) ? focus : held.find((x) => this._devReady(h, x)) || held[0];
    if (!t) { this._flashPrompt(`No development cards · Buy card costs ${resourceString(COSTS.development)}`); this.render(); return; }
    this._selectDev(this.devSel === t && !focus ? null : t);
  }

  closeTray() {
    if (this.trayMode === "build" && this.pendingAction && this.pendingAction !== "robber" && !this.freeRoadsRemaining) {
      this.pendingAction = null;
      this.confirmBuild = null;
      this.canvas.style.cursor = "grab";
    }
    this.trayMode = null;
    this._trayFocus = null;
    this.render();
  }

  _canPlaceAnything(player) {
    const S = this.api.spots(player.id, { free: false });
    return S.road.size > 0 || S.settlement.size > 0 || S.city.size > 0;
  }

  /** Discard on a 7: tap cards in your hand to mark them (no sheet). */
  _discardMark(res, toggle = false) {
    const pd = this.pendingDiscard;
    if (!pd) return;
    const sel = sumResources(pd.selected);
    if (sel >= pd.count || pd.selected[res] >= pd.player.resources[res]) {
      // a tap on a lifted card that can take no more puts one back (easy to change your mind)
      if (toggle && pd.selected[res] > 0) { this._discardUnmark(res); return; }
      this.sfx.error?.(); return;
    }
    pd.selected[res] += 1;
    pd.lastActAt = Date.now();
    (pd.order ||= []).push(res);
    this.sfx.click();
    this.render();
  }

  /** Put one card back: the last one picked (Undo = one step), or one of `res`. */
  _discardUnmark(res = null) {
    const pd = this.pendingDiscard;
    if (!pd) return;
    let r = res;
    if (r) {
      if (!(pd.selected[r] > 0)) return;
      const i = (pd.order || []).lastIndexOf(r);
      if (i >= 0) pd.order.splice(i, 1);
    } else r = pd.order?.pop() || RESOURCES.find((x) => pd.selected[x] > 0);
    if (!r || !(pd.selected[r] > 0)) return;
    pd.selected[r] -= 1;
    pd.lastActAt = Date.now();
    this.sfx.click();
    this.render();
  }

  /** "Suggest": hand back from your biggest piles first, keeping one of each kind where possible. */
  _discardSuggest() {
    const pd = this.pendingDiscard;
    if (!pd) return;
    this._discardSuggestPick(pd);
    pd.lastActAt = Date.now();
    this.sfx.click();
    this.render();
  }

  _discardSuggestPick(pd) {
    const left = copyResources(pd.player.resources);
    const sel = makeEmptyResources();
    for (let i = 0; i < pd.count; i += 1) {
      const r = RESOURCES.slice().sort((a, b) => left[b] - left[a])[0];
      if (!left[r]) break;
      left[r] -= 1; sel[r] += 1;
    }
    pd.selected = sel;
    pd.order = RESOURCES.flatMap((r) => Array(sel[r]).fill(r));
  }

  /** v0.81 safety net: nobody answered the discard (60 s idle / Rush clock out): hand back the Suggest choice. */
  _discardAuto() {
    const pd = this.pendingDiscard;
    if (!pd) return;
    this._discardSuggestPick(pd);
    const who = this._you(pd.player) ? "you" : pd.player.name;
    this.pushToast(`Time's up · ${pd.count} card${pd.count === 1 ? "" : "s"} handed back for ${who}`);
    this.emit({ type: "note", key: "discardTimeUp", count: pd.count });
    this._autoNow = true; // the host's timeout: the discard action is flagged auto
    try { this._confirmDiscard(); } finally { this._autoNow = false; }
  }

  _discardWatch(pd) {
    this._later(() => {
      if (this.pendingDiscard !== pd || this.winner) return;
      if (this.rush) return; // Rush: its own 7 clock (_rushSevenTimeout)
      const now = Date.now();
      if (this.hsCoverOn != null || document.hidden) pd.lastActAt = now; // the phone is being passed / app in background
      if (now - pd.lastActAt >= (this.discardIdleMs ?? 60000)) this._discardAuto();
      else this._discardWatch(pd);
    }, 1000);
  }

  /** Year of Plenty / Monopoly pick in the dock. */
  _pickTap(res) {
    const dp = this.devPick;
    const player = this.currentPlayer;
    if (!dp || !player?.isHuman) return;
    if (dp.type === "monopoly") {
      dp.picks = dp.picks[0] === res ? [] : [res];
      this.sfx.click();
      this.render();
      return;
    }
    const n = dp.picks.filter((r) => r === res).length;
    if (dp.picks.length >= dp.count || this.bank[res] - n <= 0) return;
    dp.picks.push(res);
    this.sfx.click();
    if (dp.picks.length === dp.count) this._finishPick();
    else this.render();
  }

  _finishPick() {
    const dp = this.devPick;
    const player = this.currentPlayer;
    if (!dp || !player?.isHuman || dp.picks.length !== dp.count) return;
    if (this._applyDepth > 0) return this._humanPickNow(player); // called by apply() itself
    const a = dp.type === "yearOfPlenty" ? { actor: player.id, type: "pick", resources: dp.picks.slice() } : { actor: player.id, type: "pick", resource: dp.picks[0] };
    const r = this.api.act(a);
    if (!r.ok) this._flashPrompt(this._say(r.reason));
  }

  /** Take the picked cards (UiEngine._do_pick): Year of Plenty from the bank, Monopoly from the table. */
  _humanPickNow(player) {
    const dp = this.devPick;
    this.devPick = null;
    this.devPlayed = null;
    const logLen = this.logEntries.length;
    if (dp.type === "yearOfPlenty") {
      const gained = dp.picks.filter((resource) => this.takeFromBank(player, resource, 1) > 0);
      this.emit({ type: "devPlayed", seat: player.id, card: "yearOfPlenty", gained, interactive: true });
      if (this.rush) this.pushToast(`Year of Plenty: ${this._plusList(gained)}`, "dev-result");
      if (!this.confirmPlacements) this._setUndo({ kind: "yop", pid: player.id, picks: gained, logs: this.logEntries.slice(logLen), icon: "devcard", label: `Took ${gained.map((r) => RESOURCE_LABEL[r]).join(" + ")}` });
    } else {
      const target = dp.picks[0];
      let collected = 0, donors = 0;
      this.players.forEach((other) => {
        if (other.id === player.id) return;
        collected += other.resources[target];
        if (other.resources[target] > 0) donors += 1;
        other.resources[target] = 0;
      });
      player.resources[target] += collected;
      this.emit({ type: "devPlayed", seat: player.id, card: "monopoly", res: target, collected, interactive: true });
      // v1.95 Rush keeps toasts for the big moments: the result of your own card is one of them
      if (this.rush) this.pushToast(collected ? `Monopoly: +${collected} ${RESOURCE_LABEL[target]} from ${donors} player${donors === 1 ? "" : "s"}` : `Monopoly: nobody had any ${RESOURCE_LABEL[target]}`, "dev-result");
    }
    this.recomputeScores();
    if (this.rush) this._rushAfterAction(player);
    else { this.checkForWinner(player); this.saveToStorage(); this.render(); }
  }

  /** Small resource icons for a cost (tray buttons). */
  _costChips(type) {
    const cost = COSTS[type] || {};
    return `<span class="tcost">${RESOURCES.filter((r) => cost[r]).flatMap((r) => Array(cost[r]).fill(`<i class="cc ${r}">${icon(r)}</i>`)).join("")}</span>`;
  }

  /** What the tray shows now (null = the normal dock buttons). */
  _trayView() {
    const human = this._me();
    if (!human || this.winner) return null;
    const cur = this.currentPlayer;
    const tbtn = (attrs, inner, cls = "") => `<button type="button" class="tbtn ${cls}" ${attrs}>${inner}</button>`;
    const close = (attr = "data-tray-close", label = "Close") => tbtn(`${attr} aria-label="${label}"`, icon("close"), "tclose");
    const pd = this.pendingDiscard;
    if (pd) {
      const sel = sumResources(pd.selected);
      const total = sumResources(pd.player.resources);
      const keep = total - pd.count; // v0.82: what you end up with (matches the summary over the hand), not hand − picked so far
      return { mode: "discard",
        hint: sel === pd.count ? `Hand back ${pd.count} cards · keep ${keep}` : sel ? `${this.hotseat ? "" : "Robber! "}Pick ${pd.count - sel} more card${pd.count - sel === 1 ? "" : "s"}` : this.hotseat ? `${pd.player.name} discards · ${cur.name} rolled 7` : `Robber! Hand back ${pd.count} cards`,
        html: `<div class="tinfo dsum"><b>${sel}<small>/${pd.count}</small></b><span>chosen<small>keep ${keep}</small></span></div>`
          + tbtn("data-discard-suggest", `${icon("hint")}<span>Suggest</span>`)
          + tbtn(`data-discard-undo ${sel ? "" : "disabled"}`, `${icon("undo")}<span>Undo</span>`)
          + tbtn(`data-discard-ok ${sel === pd.count ? "" : "disabled"}`, `${icon("check")}<span>Hand back</span>`, "primary wide") };
    }
    const goldTray = this.sea ? this._seaTrayGold(human, tbtn) : null; // ⚓ gold pick (also during a bot's turn)
    if (goldTray) return goldTray;
    if (!cur?.isHuman) return null;
    const cb = this.confirmBuild;
    const seaTray = this.sea && !this.robberVictimOptions?.length ? this._seaTray(human, cur, tbtn, close) : null; // ⚓ robber/pirate, move ship, set-up ship
    if (seaTray) return seaTray;
    if (this.robberVictimOptions?.length) {
      return { mode: "victims", hint: "Steal from…",
        html: `<div class="steal-h">${icon("robber")}<span>Steal from…</span><b class="steal-t" hidden></b><small>1 random card</small></div>` + this._victimGrid(this.robberVictimOptions.map((id) => { const p = this.players[id]; const vi = this._victimInner(p);
          return tbtn(`data-steal="${id}" aria-label="${vi.aria}"`, vi.html, `victim pc-${id}`); })) };
    }
    if (this.pendingAction === "robber" && cb?.type === "robber") {
      const info = this._robberTileInfo(cb.id, cur);
      const hex = info.hex;
      const where = this._hexLabel(hex); // ⚓ "the sea" for the pirate
      const blocks = info.prod ? `blocks ${RESOURCE_LABEL[info.prod.res] || TERRAIN_NAME[info.prod.res]} on ${info.prod.num}` : hex.resource === "sea" ? "no ships here for now" : "produces nothing";
      const own = info.own ? " (yours too)" : "";
      const vic = info.victims;
      const pir = this.sea && hex.resource === "sea" ? this._seaPirateText(cb.id, cur) : null; // ⚓ the pirate's own words
      const lead = pir ? pir.hint : `Robber on ${where} · ${blocks}${own}`, sub = pir ? pir.sub : `${where} · ${blocks}`;
      if (vic.length > 1 && (!cb.victim || this.confirmPlacements)) {
        return { mode: "robber", hint: "Steal from…",
          html: `<div class="steal-h">${icon("robber")}<span>Steal from…</span><b class="steal-t" hidden></b><small>${pir ? lead : `${where} · ${blocks}${own}`}</small></div>` + this._victimGrid(vic.map((id) => { const p = this.players[id]; const vi = this._victimInner(p);
            return tbtn(`data-victim="${id}" aria-pressed="${cb.victim === id}" aria-label="${vi.aria}"`, vi.html, `victim pc-${id}${cb.victim === id ? " sel" : ""}`); }))
            + (this.confirmPlacements ? tbtn(`data-rob-now ${cb.victim != null ? "" : "disabled"}`, `${icon("check")}<span>Place</span>`, "primary") : "")
            + close("data-rob-undo", "Pick another tile") };
      }
      const v = vic.length ? this.players[cb.victim ?? vic[0]] : null;
      const timed = !this.confirmPlacements && !!this._robberTimer;
      return { mode: "robber", key: `${this._robberTimerAt}`,
        hint: lead,
        html: `<div class="tinfo rob${timed ? " timed" : ""}" style="--settle-ms:${ROBBER_SETTLE_MS}ms">${v ? this._av(v) : icon(pir ? "pirate" : "robber")}<span>${v ? `Rob <b class="who pc-${v.id}">${v.name}</b>` : "Nobody to rob"}<small>${sub}</small></span><i class="ttime" aria-hidden="true"></i></div>`
          + tbtn("data-rob-undo", `${icon("undo")}<span>${this.confirmPlacements ? "Back" : "Undo"}</span>`)
          + tbtn("data-rob-now", `${icon("check")}<span>${this.confirmPlacements ? "Place" : v ? "Rob now" : "Done"}</span>`, "primary") };
    }
    // a selected spot (Confirm placements on, or a tap outside build mode): Place sits in the dock,
    // nothing floats over the tiles
    if (cb && cb.type !== "robber" && this.isMobileLayout && (this.setupPhase ? !!this.setupAction : this._buildPhase())) {
      const info = this._confirmPillInfo();
      return { mode: "confirm", hint: `${info.title} ${info.sub}`,
        html: `<div class="tinfo">${icon(info.icon)}<span>${info.title}<small>${info.sub}</small></span></div>`
          + tbtn("data-place-cancel", `${icon("close")}<span>Cancel</span>`)
          + tbtn("data-place", `${icon("check")}<span>Confirm</span>`, "primary") };
    }
    const dp = this.devPick;
    if (dp) {
      const mono = dp.type === "monopoly";
      const res = RESOURCES.map((r) => {
        const n = dp.picks.filter((x) => x === r).length;
        const off = mono ? false : dp.picks.length >= dp.count || this.bank[r] - n <= 0;
        return tbtn(`data-pick="${r}" ${off ? "disabled" : ""} aria-pressed="${n > 0}"`, `<span class="card">${cardSvg(r)}</span><span>${RESOURCE_LABEL[r]}</span>${n ? `<i class="pk">${mono ? "✓" : `×${n}`}</i>${mono ? "" : `<i class="pk-minus" data-unpick="${r}" role="button" aria-label="Put one ${RESOURCE_LABEL[r]} back">−</i>`}` : ""}`, `res${n ? " sel" : ""}`);
      }).join("");
      const last = mono && dp.picks.length ? tbtn("data-pick-ok", `${icon("check")}<span>Take</span>`, "primary")
        : !mono && dp.picks.length ? tbtn("data-pick-undo aria-label=\"Undo pick\"", icon("undo"), "tclose")
        : tbtn(`data-pick-cancel aria-label="Keep the card" title="Keep the card"`, `${icon("close")}<span>Keep</span>`, "tclose tback");
      return { mode: "pick", hint: mono
          ? (dp.picks.length ? `Take every ${RESOURCE_LABEL[dp.picks[0]]} from all players? Tap Take` : "Monopoly: pick a resource, everyone hands you theirs")
          : `Year of Plenty: tap ${dp.count - dp.picks.length} card${dp.count - dp.picks.length === 1 ? "" : "s"} to take from the bank`,
        html: res + last };
    }
    return null;
  }

  /** v0.84 phones: why a piece can't be built now (null = it can), for the build card and its taps. */
  _buildWhy(human, t) {
    if (!this._buildPhase()) return { short: "not now", text: "Build after rolling, on your turn" };
    if (this.piecesLeft(human, t) <= 0) return { short: "none left", text: `No ${t === "city" ? "cities" : `${t}s`} left` };
    const free = this.freeRoadsRemaining > 0 && (t === "road" || t === "ship");
    const miss = free ? [] : RESOURCES.filter((r) => (COSTS[t][r] || 0) > human.resources[r]).map((r) => [r, COSTS[t][r] - human.resources[r]]);
    if (miss.length) return { miss, short: "need", text: `${t === "settlement" ? "Settlement" : t[0].toUpperCase() + t.slice(1)} · you need ${missingCostString(human.resources, COSTS[t])} more` };
    const S = this.api.spots(human.id, { free }); // set-up has no build card; a set-up phase never gets here (not _buildPhase)
    if (!S[t]?.size) return { short: "no spot", text: `No free spot for a ${t}${t === "ship" ? " · Ships start from a coastal settlement or road" : ""}` };
    if (this.freeRoadsRemaining > 0 && t !== "road" && t !== "ship") return { short: "roads first", text: "Place the free roads first" };
    return null;
  }

  /** Mini cost cards (the hand's card art, small). `have`: grey out the ones you still lack. */
  _miniCost(cost, have = null, only = null) {
    const left = have ? { ...have } : null;
    return RESOURCES.filter((r) => cost[r]).flatMap((r) => Array(cost[r]).fill(r)).map((r) => {
      const ok = !left || left[r] > 0;
      if (left && ok) left[r] -= 1;
      if (only === "missing" && ok) return "";
      return `<i class="mini-card${ok ? "" : " miss"}" data-r="${r}"><svg viewBox="0 0 250 350" aria-hidden="true"><use href="#cardm-${r}"/></svg></i>`;
    }).join("");
  }

  /** v0.84 phones: the small build card over the hand (Build button). Road / (Ship) / Settle / City with their
   *  costs as mini cards; a greyed row says why (the cards you lack, none left, no spot). Choosing a row lights
   *  only those spots; choosing it again goes back to all lit spots. End turn stays available. */
  _renderBuildCard(tray = null) {
    let el = document.getElementById("buildCard");
    const human = this._me();
    const open = this.isMobileLayout && this.trayMode === "build" && !!human && this.currentPlayer === human && !tray;
    this.app?.classList.toggle("build-card-open", open);
    document.querySelector("#mBuildBtn")?.classList.toggle("on", open);
    if (!open) { if (el) el.hidden = true; this._setBuildCardUp(0); return; }
    if (!el) {
      el = document.createElement("div");
      el.id = "buildCard"; el.className = "build-card"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Build");
      el.addEventListener("click", (e) => { e.stopPropagation(); this._onBuildCardClick(e); });
      (this.app || document.body).appendChild(el);
    }
    const pa = this.pendingAction;
    const row = (t, label) => {
      const w = this._buildWhy(human, t);
      const free = this.freeRoadsRemaining > 0 && (t === "road" || t === "ship");
      const foot = !w ? `<span class="bc-n">${free ? "free" : `${this.piecesLeft(human, t)} left`}</span>`
        : w.miss ? `<span class="bc-need"><b>need</b>${w.miss.map(([r, n]) => `<span class="bc-miss">${n}<i class="mini-card"><svg viewBox="0 0 250 350" aria-hidden="true"><use href="#cardm-${r}"/></svg></i>${RESOURCE_LABEL[r]}</span>`).join("")}</span>`
        : `<span class="bc-need">${w.short}</span>`;
      return `<button type="button" class="bc-row${pa === t ? " sel" : ""}${w ? " off" : ""}" data-bc="${t}" aria-pressed="${pa === t}" aria-disabled="${!!w}" aria-label="${label}${w ? `: ${w.text}` : ""}">`
        + `<span class="bc-top">${uicon(t)}<span class="bc-name">${label}</span></span><span class="bc-cost">${free ? "" : this._miniCost(COSTS[t], human.resources)}</span>${foot}</button>`;
    };
    const html = row("road", "Road") + (this.sea ? row("ship", "Ship") : "") + row("settlement", "Settle") + row("city", "City");
    if (el.__html !== html) { el.__html = html; el.innerHTML = html; }
    el.hidden = false;
    // v0.86 landscape phones: the card takes the hand's place in the side column (CSS: column + width, here: its top)
    if (this.isLandscapePhone) { el.style.bottom = ""; el.style.top = `${Math.round(this.handArea?.getBoundingClientRect().top || 44)}px`; this._setBuildCardUp(0); return; }
    const top = this.resourceCardStrip?.getBoundingClientRect().top || 0;
    const tot = this.handTotalEl && !this.handTotalEl.hidden ? this.handTotalEl.getBoundingClientRect().top : top;
    el.style.bottom = `${window.innerHeight - Math.min(top + 14, tot) + 6}px`;
    // v2.0.37 the card lies over the bottom of the board: that room comes off the board's frame (the spot you meant to build on hid under it)
    const cv = this.canvas?.getBoundingClientRect?.(), fan = parseFloat(getComputedStyle(this.app || document.body).getPropertyValue("--fan-h")) || 112;
    const cardTop = el.getBoundingClientRect().top;
    this._setBuildCardUp(cv?.height ? Math.max(0, Math.round(cv.bottom - (fan - HAND_LIP) - cardTop + 6)) : 0);
  }

  /** v2.0.37 phones: the room (css px) the open build card takes off the bottom of the board's frame, 0 when closed. */
  _setBuildCardUp(up) {
    if (Math.abs(up - (this._bcUp || 0)) <= 2) return;
    this._bcUp = up;
    this._setTrayUp(Math.max(this._stealUp || 0, up), up > 0);
  }

  /** The room a picker or the build card takes off the bottom of the board (phones). Fitted (not zoomed in by the player): the board is
   *  refitted into the room above it. For the build card, a refit that would shrink the board below BUILD_FIT_MIN of its size, or a view
   *  the player zoomed, keeps its zoom and pans instead so the legal spots (at least the one tapped last) are above the card. */
  _setTrayUp(up, reveal = false) {
    if (Math.abs(up - (this._trayUp || 0)) <= 2) return;
    const grow = up > (this._trayUp || 0), v0 = this.view && { ...this.view };
    this._trayUp = up;
    if (!this.geometry) return;
    const kept = this._trayKeep && Math.abs(this.view.scale - this._trayKeep) < 1e-6; // the zoom kept when the card opened: closing refits
    this._trayKeep = null;
    if (!this._userZoomed || kept) {
      this.fitCanvasToContainer?.(); this.fitView();
      if (reveal && grow && v0?.scale && this.view.scale < v0.scale * BUILD_FIT_MIN) {
        // the fit into the room above the card is too small: keep the zoom (parked like a zoom of the player's, so no camera glides away) and pan
        Object.assign(this.view, this._clampView({ ...this.view, scale: v0.scale, offsetX: v0.offsetX, offsetY: v0.offsetY }));
        this._userZoomed = true; this._trayKeep = this.view.scale;
        this._viewChanged();
        this._revealSpots(0);
      }
    } else if (reveal && grow) this._revealSpots(220);
    this.requestBoardDraw?.();
  }

  /** v2.0.37 Pan (same zoom) so the lit build spots sit in the board's free area: all of them when they fit, else the one tapped last
   *  (or the one nearest the free area). */
  _revealSpots(dur = 220) {
    const s = this._legalPlacementSpots();
    if (!s || !this.geometry) return;
    const g = this.geometry, v = this.view;
    const mid = (id) => { const [a, b] = g.edges[id].nodes.map((n) => g.nodes[n]); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const pts = [...s.nodes, ...(s.cities || [])].map((id) => g.nodes[id]).concat([...s.edges, ...(s.ships || [])].map(mid));
    if (!pts.length) return;
    const { vp } = this._viewFrame();
    const scr = (p) => ({ x: v.offsetX + p.x * v.scale, y: v.offsetY + p.y * v.scale, w: p });
    const S = pts.map(scr);
    const box = (L) => ({ l: Math.min(...L.map((q) => q.x)), r: Math.max(...L.map((q) => q.x)), t: Math.min(...L.map((q) => q.y)), b: Math.max(...L.map((q) => q.y)) });
    let b = box(S);
    if (b.r - b.l > vp.W || b.b - b.t > vp.H) {
      const ta = this._tapAt && performance.now() - this._tapAt.t < 60000 ? this._tapAt : null;
      const cx = vp.l + vp.W / 2, cy = vp.t + vp.H / 2;
      const d = (q) => (ta ? Math.hypot(q.w.x - ta.x, q.w.y - ta.y) * v.scale : Math.hypot(Math.max(0, vp.l - q.x, q.x - vp.l - vp.W), Math.max(0, vp.t - q.y, q.y - vp.t - vp.H)) + 0.001 * Math.hypot(q.x - cx, q.y - cy));
      b = box([S.reduce((m, q) => (d(q) < d(m) ? q : m))]);
    }
    const shift = (lo, hi, a, size) => (lo < a ? a - lo : hi > a + size ? a + size - hi : 0);
    const dx = shift(b.l, b.r, vp.l, vp.W), dy = shift(b.t, b.b, vp.t, vp.H);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    this._animateView({ scale: v.scale, offsetX: v.offsetX + dx, offsetY: v.offsetY + dy }, dur);
  }

  _onBuildCardClick(e) {
    const b = e.target.closest("[data-bc]");
    if (!b) return;
    const t = b.dataset.bc;
    const human = this._me();
    const w = human && this._buildWhy(human, t);
    if (w) { this._flashPrompt(w.text); this.sfx.error?.(); this.render(); return; }
    if (this.pendingAction === t && !this.freeRoadsRemaining) { this.pendingAction = "build"; this.confirmBuild = null; this.sfx.click(); this.render(); return; }
    this.setPendingAction(t, { keepTray: true });
  }

  /** v0.84 phones: the build mode that is on by itself in your main phase ("auto-glow"): settlement corners and
   *  city rings glow quietly; roads only while no settlement or city can be built. */
  _autoGlowWanted() {
    if (!this.isMobileLayout || this.winner || this.setupPhase || this.phase !== "main" || this.autoplayInterval != null) return false;
    const cur = this.currentPlayer;
    if (!cur?.isHuman || this._me() !== cur) return false;
    if (this.hotseat && (this.hsCoverOn != null || this._hsAway() || this.handHidden)) return false;
    // v2.0.38 a bot's trade offer docked over the hand no longer puts the glow out (bots offer all game in Rush: your spots went dark,
    // as if nothing could be built); a tap on a lit spot still builds as before
    if (this._robberInProgress() || this._seaHumanBlocked?.() || this.devPick || this.freeRoadsRemaining > 0) return false;
    return this._canPlaceAnything(cur);
  }

  _syncAutoGlow() {
    if (!this.players || !this.geometry) return;
    const want = this._autoGlowWanted();
    if (want && !this.pendingAction && !this.confirmBuild) { this.pendingAction = "build"; this._autoPick = false; }
    else if (!want && this.pendingAction === "build" && this.trayMode !== "build" && !this.confirmBuild && this.isMobileLayout) this.pendingAction = null;
  }

  /** Auto-glow (or the build card with nothing chosen): every lit spot builds; roads stay quiet while a corner is lit. */
  _isAutoGlow() {
    return this.isMobileLayout && this.pendingAction === "build" && !this.freeRoadsRemaining && !this.setupPhase;
  }

  /** The spot a tap found is one of the lit ones (auto-glow hides roads while a corner is lit). */
  _spotLit(t) {
    const s = this._legalPlacementSpots();
    if (!s || !t) return false;
    if (t.type === "road") return s.edges.includes(t.id);
    if (t.type === "ship") return (s.ships || []).includes(t.id);
    if (t.type === "city") return (s.cities || []).includes(t.id);
    return s.nodes.includes(t.id);
  }

  /** v0.84 dock: Buy card (one tap buys; greyed it shows only the cards you lack and a tap says what's missing). */
  _renderBuyBtn(human, canBuildNow) {
    const b = this.mBuyBtn || (this.mBuyBtn = document.querySelector("#mBuyBtn"));
    if (!b || !human) return;
    const deck = this.devDeck ? this.devDeck.length : 0;
    const afford = hasResources(human.resources, COSTS.development);
    const can = canBuildNow && afford && deck > 0 && !this.pendingDiscard && !this.devPick;
    const cost = !deck ? '<span class="mb-why">deck empty</span>' : this._miniCost(COSTS.development, human.resources, afford ? null : "missing");
    const key = `${can}|${cost}`;
    b.setAttribute("aria-disabled", String(!can));
    b.classList.toggle("off", !can);
    if (b.__key === key) return;
    b.__key = key;
    b.innerHTML = `${icon("devcard")}<span class="mlbl">Buy card</span><span class="mb-cost">${cost}</span>`;
    const lbl = can ? `Buy a development card (${resourceString(COSTS.development)})` : `Buy card: ${this._buyWhy(human)}`;
    b.setAttribute("aria-label", lbl); b.title = lbl;
  }

  _buyWhy(human) {
    if (!this.devDeck?.length) return "the development deck is empty";
    if (!hasResources(human.resources, COSTS.development)) return `you need ${missingCostString(human.resources, COSTS.development)} more`;
    if (this.phase === "pre_roll") return "roll the dice first";
    if (!this.currentPlayer?.isHuman || this.currentPlayer !== human) return "buy on your turn";
    return "not right now";
  }

  _onBuyBtn(e) {
    e.stopPropagation();
    const human = this._me();
    if (!human) return;
    if (this.hotseat && (this.hsCoverOn != null || this._hsAway() || this.handHidden)) return;
    if (this.mBuyBtn?.getAttribute("aria-disabled") !== "true") { this._hideTip(); this._buyFrom = this.mBuyBtn; this.devSel = null; this.handleHumanBuyDevCard(); return; }
    const why = this._buyWhy(human);
    this._showTip(this.mBuyBtn, `<b>Buy card</b> · ${this._miniCost(COSTS.development)}<small>${why[0].toUpperCase()}${why.slice(1)}</small>`);
    this.sfx.error?.();
  }

  /** A small bubble over a dock button (closes by itself or on the next tap). */
  _showTip(anchor, html) {
    let t = document.getElementById("dockTip");
    if (!t) { t = document.createElement("div"); t.id = "dockTip"; t.className = "dev-bubble dock-tip"; t.setAttribute("role", "status"); (this.app || document.body).appendChild(t); }
    t.innerHTML = html; t.hidden = false;
    const r = anchor.getBoundingClientRect(), W = window.innerWidth, w = Math.min(t.offsetWidth, W - 16);
    const x = Math.max(8, Math.min(W - 8 - w, r.left + r.width / 2 - w / 2));
    t.style.left = `${x}px`; t.style.bottom = `${window.innerHeight - r.top + 8}px`; t.style.setProperty("--ax", `${Math.round(r.left + r.width / 2 - x)}px`);
    window.clearTimeout(this._tipTimer);
    this._tipTimer = window.setTimeout(() => this._hideTip(), 3200);
  }

  _hideTip() { const t = document.getElementById("dockTip"); if (t) t.hidden = true; }

  _renderTray() {
    const el = document.querySelector("#dockPicker");
    if (!el) return null;
    const v = this._trayView();
    this.app?.classList.toggle("tray-open", !!v);
    // v2.0.15 placing the robber / pirate: the hand strip lies over the bottom of the board (Seafarers frames reach under it) and took the
    // tap meant for a legal hex there: while a tile is to be picked the strip lets touches through to the board (see styles.css .robber-pick)
    this.app?.classList.toggle("robber-pick", this.pendingAction === "robber" && !this.pendingDiscard && !(this.robberVictimOptions?.length > 0));
    el.hidden = !v;
    el.dataset.mode = v?.mode || "";
    const key = v ? v.mode + "|" + (v.key || "") + "|" + v.html : "";
    if (el.__key !== key) {
      // v2.00.6 the steal pickers are updated in place (names, card counts, tile line), never rebuilt for a change that is not about the choice,
      // and not at all while a finger is down on a victim button
      const steal = v && (v.mode === "victims" || v.mode === "robber") && el.dataset.mode === v.mode && el.querySelector(".victim");
      if (steal && this._trayIsHeld()) this._trayPending = true;
      else if (steal && this._patchTray(el, v.html)) el.__key = key;
      else { el.__key = key; el.innerHTML = v ? v.html : ""; }
    }
    this._updateTrayCountdown();
    // v2.00 the robber pickers sit above the hand fan (css); the board is fitted into the room above them
    const up = v && (v.mode === "victims" || v.mode === "robber") && el.querySelector(".victim") && this.isMobileLayout && !this.isLandscapePhone ? Math.round(el.getBoundingClientRect().height + 8 + 16) : 0;
    this._stealUp = up;
    this._setTrayUp(Math.max(up, this._bcUp || 0)); // v2.0.37 (the open build card's room too, see _renderBuildCard)
    return v;
  }

  /** Copy what changed inside the picker's buttons / header onto the buttons that are already there. False when the buttons themselves differ. */
  _patchTray(el, html) {
    const t = document.createElement("template"); t.innerHTML = html;
    const olds = [...el.querySelectorAll("button")], news = [...t.content.querySelectorAll("button")];
    if (olds.length !== news.length) return false;
    const sig = (b) => { const c = b.cloneNode(false); c.removeAttribute("aria-label"); return c.outerHTML; };
    if (olds.some((b, i) => sig(b) !== sig(news[i]))) return false;
    const oh = el.querySelector(".steal-h"), nh = t.content.querySelector(".steal-h");
    if (!!oh !== !!nh) return false;
    olds.forEach((b, i) => { if (b.innerHTML !== news[i].innerHTML) b.innerHTML = news[i].innerHTML; if (b.getAttribute("aria-label") !== news[i].getAttribute("aria-label")) b.setAttribute("aria-label", news[i].getAttribute("aria-label") || ""); });
    if (oh) { const ns = nh.querySelector("small"), os = oh.querySelector("small"); if (ns && os && os.innerHTML !== ns.innerHTML) os.innerHTML = ns.innerHTML; }
    return true;
  }

  _onTrayClick(e) {
    const un = e.target.closest("[data-unpick]");
    if (un && this.devPick) { // v0.81: the "−" on a picked card puts one back
      const i = this.devPick.picks.lastIndexOf(un.dataset.unpick);
      if (i >= 0) { this.devPick.picks.splice(i, 1); this.sfx.click(); this.render(); }
      return;
    }
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const d = b.dataset;
    const cur = this.currentPlayer;
    if (this._seaTrayClick(d)) return; // ⚓
    if ("discardOk" in d) { if (this.pendingDiscard && sumResources(this.pendingDiscard.selected) === this.pendingDiscard.count) this._confirmDiscard(); return; }
    if ("discardUndo" in d) { this._discardUnmark(); return; }
    if ("discardSuggest" in d) { this._discardSuggest(); return; }
    if (d.steal != null) {
      const vid = Number(d.steal);
      if (!this.robberVictimOptions?.includes(vid)) { this.render(); return; }
      this._applySteal(cur, vid);
      return;
    }
    const cb = this.confirmBuild?.type === "robber" ? this.confirmBuild : null;
    if (d.victim != null && cb) {
      const id = Number(d.victim);
      if (!this._stealVictims(cb.id, cur).includes(id)) { // v2.00.6 the list changed under the finger (the cards are gone): say so, show the list as it is now
        this._flashPrompt(`${this.players[id]?.name || "That player"} has nothing to steal any more`, 2600);
        this.render();
        return;
      }
      if (this.confirmPlacements) { cb.victim = id; this.sfx.click(); this.render(); }
      else this._applyRobber(cur, cb.id, id);
      return;
    }
    if ("robNow" in d && cb) { this._applyRobber(cur, cb.id, cb.victim ?? this._defaultRobberVictim(cb.id, cur)); return; }
    if ("robUndo" in d) { this._cancelRobberTimer(); this.confirmBuild = null; this.sfx.click(); this.render(); return; }
    if ("place" in d) { this._confirmViaIcon(); return; }
    if ("placeCancel" in d) { this.confirmBuild = null; if (this._autoPick) { this.pendingAction = null; this._autoPick = false; } this.render(); return; }
    if (d.pick) { this._pickTap(d.pick); return; }
    if ("pickOk" in d) { this._finishPick(); return; }
    if ("pickUndo" in d) { this.devPick?.picks.pop(); this.render(); return; }
    if ("pickCancel" in d) { this._cancelDevPlay(); return; }
    if (d.devPlay) {
      if (b.getAttribute("aria-disabled") === "true") { this._trayFocus = d.devPlay; this._flashPrompt(this._devWhyNot(d.devPlay)); this.render(); return; }
      this.handleHumanPlayDevCard(d.devPlay);
      return;
    }
    if ("trayBuy" in d) { this._buyFrom = b; this.handleHumanBuyDevCard(); return; }
    if (d.trayBuild) {
      if (this.pendingAction === d.trayBuild) { this.pendingAction = "build"; this.confirmBuild = null; this.sfx.click(); this.render(); }
      else this.setPendingAction(d.trayBuild, { keepTray: true });
      return;
    }
    if ("trayClose" in d) this.closeTray();
  }

  _devWhyNot(t) {
    const h = this._me();
    if (!h) return "";
    if (h.devCards[t] === 0) return this.isRush() ? `${DEV_NAME[t]} is new: playable after the next roll` : `${DEV_NAME[t]} is new: play it next turn`;
    if (!this.currentPlayer?.isHuman) return "Cards are played on your turn";
    if (this.phase === "sbp") return "No cards in the build window · play it on your turn";
    if (this.isRush() ? h.rushDevPlayed : this.currentTurnPlayedDevCard) return "One development card per turn";
    if (this.phase === "pre_roll" && t !== "knight") return "Roll the dice first (only a Knight can be played before)";
    if (t === "roadBuilding") return "No free spot for a road";
    return `${DEV_NAME[t]} can't be played right now`;
  }

  zoomBy(f) {
    const cx = this.boardWidth / 2, cy = this.boardHeight / 2;
    const w = this.screenToWorld(cx, cy);
    const scale = clamp(this.view.scale * f, this._minScale(), this._maxScale());
    this._userZoomed = f > 1 || scale > this._fitScale * 1.01;
    this._animateView({ scale, offsetX: cx - w.x * scale, offsetY: cy - w.y * scale }, 220);
  }

  /** 🌊 Seafarers camera: the main island (largest land cluster) plus every piece on the board, with one hex of margin. */
  _seaFocusBox() {
    if (this.settings?.board === "randsea") return null; // v2.0.6 Random Seafarers opens on the WHOLE map (islands lie anywhere: a crop on the home island cut the outer ones off at the screen edge)
    const g = this.geometry, hs = g.hexSize, land = g.hexes.filter((h) => h.resource !== "sea");
    if (!land.length) return null;
    const seen = new Set(); let best = [];
    land.forEach((h) => {
      if (seen.has(h)) return;
      const comp = [h]; seen.add(h);
      for (let i = 0; i < comp.length; i += 1) land.forEach((o) => { if (!seen.has(o) && Math.hypot(o.center.x - comp[i].center.x, o.center.y - comp[i].center.y) < hs * 1.9) { seen.add(o); comp.push(o); } });
      if (comp.length > best.length) best = comp;
    });
    const pts = best.map((h) => h.center);
    g.nodes.forEach((n) => { if (n.owner != null || n.structure) pts.push({ x: n.x, y: n.y }); });
    g.edges.forEach((e) => { if (e.owner != null) e.nodes.forEach((id) => pts.push({ x: g.nodes[id].x, y: g.nodes[id].y })); });
    // v1.87: the harbour pills of the main island count too (the 2:1 pills ran past both screen edges)
    const u = hs / 100, hp = [];
    harbourBadges(this, harbourScale(this)).forEach((q) => {
      const x = g.centerX + q.x * u, y = g.centerY + q.y * u;
      if (best.some((h) => Math.hypot(h.center.x - x, h.center.y - y) < hs * 2.6)) hp.push({ x0: x - (q.w / 2) * u, x1: x + (q.w / 2) * u, y0: y - (q.h / 2) * u, y1: y + (q.h / 2) * u });
    });
    const m = hs * 1.45; // margin around the outermost centres: the hex itself plus a little sea (pieces and harbours stay in view)
    const mx = hs * 1.15; // sideways a phone has no room to spare: the hex plus a sliver of sea
    const pad = hs * 0.12;
    return { minX: Math.min(Math.min(...pts.map((q) => q.x)) - mx, ...hp.map((q) => q.x0 - pad)), maxX: Math.max(Math.max(...pts.map((q) => q.x)) + mx, ...hp.map((q) => q.x1 + pad)),
      minY: Math.min(Math.min(...pts.map((q) => q.y)) - m, ...hp.map((q) => q.y0 - pad)), maxY: Math.max(Math.max(...pts.map((q) => q.y)) + m, ...hp.map((q) => q.y1 + pad)) };
  }

  /** 🌊 A piece outside the zoomed area (new island): glide out so everything stays in view. Never zooms in by itself. */
  _seaCamera() {
    if (!this.sea || !this.geometry || this._userZoomed || this._viewAnim || this.labMode || !this._fitScale) return;
    const g = this.geometry; let k = 0;
    g.nodes.forEach((n) => { if (n.owner != null || n.structure) k += 1; });
    g.edges.forEach((e) => { if (e.owner != null) k += 1; });
    if (k === this._seaCamKey) return;
    this._seaCamKey = k;
    const t = this._fitTarget();
    if (t.scale < this.view.scale * 0.97) this._animateView(t, 350);
  }

  /** The fitted view (also records the fit scale = minimum zoom). */
  _fitTarget(whole = false) {
    // v2.0.34 while a steal picker sits over the bottom of the board (_trayUp, phones) the board is fitted into the room above it, but the harbour
    // pills keep the sizing of the last fit without it: a new pill size / clearance / font floor means a fresh harbour layout for every step of
    // the search below (4-8 s on a desktop core for a 60-70 hex Seafarers map, far longer on a phone: the game froze when you chose whom to rob)
    return this._fitTarget1(whole, this._pillKept());
  }

  /** v2.0.34 The pill sizing of the last full phone fit while a steal picker is up (null otherwise): every fit and clamp then lays the pills out once. */
  _pillKept() { return this._trayUp > 0 && this.isMobileLayout && this._pillKeep?.geo === this.geometry ? this._pillKeep : null; }

  _fitTarget1(whole, kp) {
    // v0.86: the harbour pills keep enough coast clearance that each pier has HARBOUR_FREE css px of open sea (room
    // for the harbour dot, 12.5 px out, past the 7 px build-spot ring). Chosen from the fit the default clearance
    // gives (one step, so it never oscillates); costs the board ~5% on a 360 px phone, nothing on a big screen.
    this._chromeTopPad = 0;
    if (this.geometry && kp) { this._hClear = kp.hClear; this._hPx = kp.hPx; }
    else if (this.geometry) {
      // (a docked trade offer is left out, so the pills don't move while one comes and goes)
      this._hClear = 30; this._fitNoOffer = true;
      this._hPx = 0; // ⚓ Seafarers: the pill size follows the fitted hex size (see harbourScale), chosen from this first fit
      const f0 = this._viewFrame(); this._fitNoOffer = false;
      const s0 = Math.min(f0.vp.W / (f0.box.maxX - f0.box.minX), f0.vp.H / (f0.box.maxY - f0.box.minY));
      if (this.sea) this._hPx = this.geometry.hexSize * s0;
      const pxArt = (this.geometry.hexSize / 100) * s0;
      this._hClear = pxArt > 0 ? Math.max(30, Math.ceil(HARBOUR_FREE / pxArt)) : 30;
    }
    const fit = () => {
      const { box, vp } = this._viewFrame();
      const scale = Math.min(vp.W / (box.maxX - box.minX), vp.H / (box.maxY - box.minY));
      return { scale, offsetX: vp.l + vp.W / 2 - ((box.minX + box.maxX) / 2) * scale, offsetY: vp.t + vp.H / 2 - ((box.minY + box.maxY) / 2) * scale };
    };
    const fitClear = () => {
      this._chromeTopPad = 0;
      let t2 = fit();
      // ⚓ v0.94 (v0.96: every board): push the land down until no harbour pill or land hex (so no road or harbour) sits
      // under the Fit button or the dice chip (a few passes: the fit may shrink a little each time)
      if (this.isMobileLayout && this.geometry && !this.labMode) {
        for (let i = 0; i < 8; i += 1) {
          const pad = this._chromePad(t2);
          if (pad <= 0.5) break;
          this._chromeTopPad += pad;
          t2 = fit();
        }
      }
      return t2;
    };
    // v1.00: a harbour pill that collides may shrink a little (see harbourBadges), but its ratio never reads under
    // PILL_MIN_FONT css px at this fit: the floor (art units) is taken from the fit and re-checked once it settles
    this._hMinFontArt = kp ? kp.hMin : 0;
    let t = fitClear();
    for (let i = 0; i < 3 && this.geometry && !kp; i += 1) {
      const m = (PILL_MIN_FONT * 1.01) / ((this.geometry.hexSize / 100) * t.scale);
      if (this._hMinFontArt && m <= this._hMinFontArt + 1e-3) break;
      this._hMinFontArt = Math.max(this._hMinFontArt, m);
      t = fitClear();
    }
    if (!kp && this.isMobileLayout && this.geometry) this._pillKeep = { geo: this.geometry, hScale: this._hScale, hClear: this._hClear, hPx: this._hPx, hMin: this._hMinFontArt };
    this._fitScale = t.scale;
    let seaFocused = false;
    const clearTools = () => { // v1.88: a zoomed-in view also keeps the land out from under the Fit / zoom / dice row
      if (!this.isMobileLayout || this.labMode || !this.geometry) return;
      const pad = this._chromePad(t);
      if (pad > 0.5) t = this._clampView({ ...t, offsetY: t.offsetY + pad });
    };
    if (!whole && this.sea && !this.labMode && this.geometry) {
      const f = this._seaFocusBox();
      if (f) {
        const { vp } = this._viewFrame();
        const s = clamp(Math.min(vp.W / (f.maxX - f.minX), vp.H / (f.maxY - f.minY)), t.scale, this._maxScale());
        if (s > t.scale * 1.08) {
          seaFocused = true;
          t = this._clampView({ scale: s, offsetX: vp.l + vp.W / 2 - ((f.minX + f.maxX) / 2) * s, offsetY: vp.t + vp.H / 2 - ((f.minY + f.maxY) / 2) * s });
          clearTools();
        }
      }
    }
    // v0.96 landscape phones: the land is height-bound there (the Seafarers hexes were ~19 px, their numbers unreadable).
    // The board opens zoomed in to a comfortable hex size, on your pieces, and pans; Fit (whole) shows all of it.
    if (!whole && !seaFocused && this.isLandscapePhone && !this.labMode && this.geometry) {
      const hexPx = this.geometry.hexSize * t.scale, z = clamp(LANDSCAPE_HEX_PX / hexPx, 1, LANDSCAPE_MAX_ZOOM);
      if (hexPx < LANDSCAPE_ZOOM_BELOW && z > 1.02) {
        const { box, vp } = this._viewFrame(), me = this._me?.();
        const mine = me ? this.geometry.nodes.filter((n) => n.structure && n.owner === me.id) : [];
        const c = mine.length ? { x: mine.reduce((a, n) => a + n.x, 0) / mine.length, y: mine.reduce((a, n) => a + n.y, 0) / mine.length } : { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
        const s = t.scale * z;
        // v0.99: the crop never hides the top coast under the ticker. With no pieces yet (setup) the view starts at the
        // top of the land (its pills included) and crops the bottom, off the screen's edge; on your pieces, a harbour pill
        // the frame's top edge would cut moves into view (the view moves; the pill stays on its harbour)
        let oy = mine.length ? vp.t + vp.H / 2 - c.y * s : vp.t - box.minY * s;
        if (mine.length) {
          const u = this.geometry.hexSize / 100, g = this.geometry;
          harbourBadges(this, harbourScale(this)).forEach((q) => {
            const top = oy + (g.centerY + (q.y - q.h / 2) * u) * s, bot = oy + (g.centerY + (q.y + q.h / 2) * u) * s;
            if (top < vp.t && bot > vp.t - 8) oy += vp.t - top;
          });
          oy = Math.min(oy, vp.t - box.minY * s); // never past the land's own top
        }
        t = this._clampView({ scale: s, offsetX: vp.l + vp.W / 2 - c.x * s, offsetY: oy });
      }
    }
    return t;
  }

  /** ⚓ How far (css px) the fitted view `t` must move down so that no harbour pill / land hex is under the floating
   *  board tools: the Fit button (top left) and the dice chip (top right; before the first roll: the room it will
   *  take, so the board does not jump when it appears). 0 when clear. */
  _chromePad(t) {
    const cv = this.canvas?.getBoundingClientRect?.();
    if (!cv || !cv.width) return 0;
    const rel = (r) => ({ l: r.left - cv.left, r: r.right - cv.left, t: r.top - cv.top, b: r.bottom - cv.top });
    const rects = [];
    const fitBtn = document.getElementById("fitBoardBtn")?.getBoundingClientRect();
    if (fitBtn?.width) {
      rects.push(rel(fitBtn));
      // v1.88: the zoom + / - buttons sit in the row beside Fit (see _placeZoomButtons): the land is pushed below them too, so they never cover a harbour or a hex
      const fb = rel(fitBtn), zl = fb.r + 8;
      rects.push({ l: zl, r: zl + 38, t: fb.t, b: fb.t + 38 }, { l: zl + 46, r: zl + 84, t: fb.t, b: fb.t + 38 });
    }
    const lt = document.querySelector("#boardWrap .lefttop")?.getBoundingClientRect(), dice = this.lastDiceDisplay?.getBoundingClientRect();
    if (dice?.width) rects.push(rel(dice));
    else if (lt) rects.push({ l: lt.right - cv.left - 132, r: lt.right - cv.left, t: lt.top - cv.top, b: lt.top - cv.top + 44 });
    if (!rects.length) return 0;
    const g = this.geometry, u = g.hexSize / 100, M = 6;
    const S = (wx, wy) => ({ x: t.offsetX + wx * t.scale, y: t.offsetY + wy * t.scale });
    const items = [];
    harbourBadges(this, harbourScale(this)).forEach((q) => { const a = S(g.centerX + (q.x - q.w / 2) * u, g.centerY + (q.y - q.h / 2) * u), b = S(g.centerX + (q.x + q.w / 2) * u, g.centerY + (q.y + q.h / 2) * u); items.push({ l: a.x, r: b.x, t: a.y, b: b.y }); });
    // (v0.96: the whole hex, so no road on its edges either)
    g.hexes.forEach((h) => { if (h.resource === "sea") return; const a = S(h.center.x - 0.87 * g.hexSize, h.center.y - g.hexSize), b = S(h.center.x + 0.87 * g.hexSize, h.center.y + g.hexSize); items.push({ l: a.x, r: b.x, t: a.y, b: b.y }); });
    let pad = 0;
    rects.forEach((c) => items.forEach((it) => { if (it.l < c.r + M && it.r > c.l - M && it.t < c.b + M && it.b > c.t - M) pad = Math.max(pad, c.b + M - it.t); }));
    return pad;
  }

  /** Fit the island (with harbours) into the visible board area. */
  fitView() {
    if (!this.geometry) return;
    this._stopViewMotion();
    this._seaCamKey = null;
    this._userZoomed = false;
    Object.assign(this.view, this._fitTarget());
    this._viewChanged();
    this._placeZoomButtons();
  }

  /** v1.87 phones: the zoom + / - buttons take the first free slot (beside Fit, under Fit, left edge low, right under the dice) where no harbour
   *  pill sits under them in the fitted view, so none is ever covered at 360 px (they stacked down the left edge over the 2:1 harbours).
   *  The board is not pushed for them (that cost ~6% of its size); a pan or zoom afterwards is the player's own doing. */
  _placeZoomButtons() {
    const wrap = document.querySelector("#boardWrap .board-tools"), zi = document.getElementById("zoomInBtn"), zo = document.getElementById("zoomOutBtn"), fit = document.getElementById("fitBoardBtn");
    if (!wrap || !zi || !zo || !fit || !this.isMobileLayout || !this.geometry || this.labMode) { wrap?.style.removeProperty("--zx"); return; }
    const cv = this.canvas?.getBoundingClientRect?.(), wr = wrap.getBoundingClientRect(), fr = fit.getBoundingClientRect();
    if (!cv?.width || !wr.width) return;
    const Z = 38, G = 8, v = this.view, g = this.geometry, u = g.hexSize / 100, M = 6;
    const S = (wx, wy) => ({ x: v.offsetX + wx * v.scale, y: v.offsetY + wy * v.scale });
    const pills = harbourBadges(this, harbourScale(this)).map((q) => { const a = S(g.centerX + (q.x - q.w / 2) * u, g.centerY + (q.y - q.h / 2) * u), b = S(g.centerX + (q.x + q.w / 2) * u, g.centerY + (q.y + q.h / 2) * u); return { l: a.x, r: b.x, t: a.y, b: b.y }; });
    const dice = this.lastDiceDisplay?.getBoundingClientRect?.(), W = cv.width, H = cv.height;
    const fl = fr.left - cv.left, ft = fr.top - cv.top, fb = ft + fr.height;
    const slots = [
      [[fl + fr.width + G, ft], [fl + fr.width + G + Z + G, ft]], // a row beside Fit
      [[fl, fb + G], [fl, fb + G + Z + G]], // under Fit (the old column)
      [[fl + fr.width + G + Z + G + Z + G, ft], [fl + fr.width + G + Z + G + Z + G + Z + G, ft]],
      [[W - 10 - Z, (dice?.width ? dice.bottom - cv.top : ft + 50) + G], [W - 10 - Z, (dice?.width ? dice.bottom - cv.top : ft + 50) + G + Z + G]], // right edge under the dice
      [[fl, H - 250], [fl, H - 250 + Z + G]],
    ];
    // v1.88: land hexes count too (a button over a hex hides its number or a road), and with no free slot the one with the least under it wins
    const hexes = g.hexes.filter((h) => h.resource !== "sea").map((h) => { const a = S(h.center.x - 0.87 * g.hexSize, h.center.y - g.hexSize), b = S(h.center.x + 0.87 * g.hexSize, h.center.y + g.hexSize); return { l: a.x, r: b.x, t: a.y, b: b.y }; });
    const items = pills.concat(hexes);
    const hit = (x, y) => items.filter((p) => p.l < x + Z + M && p.r > x - M && p.t < y + Z + M && p.b > y - M).length;
    const cost = (sl) => sl.reduce((a, [x, y]) => a + (x >= 0 && x + Z <= W ? hit(x, y) : 99), 0);
    const pick = slots.find((sl) => cost(sl) === 0) || slots.slice().sort((a, b) => cost(a) - cost(b))[0];
    const bx = wr.left - cv.left, by = wr.top - cv.top; // the buttons are positioned inside .board-tools
    zi.style.cssText = `position:absolute;left:${(pick[0][0] - bx).toFixed(0)}px;top:${(pick[0][1] - by).toFixed(0)}px`;
    zo.style.cssText = `position:absolute;left:${(pick[1][0] - bx).toFixed(0)}px;top:${(pick[1][1] - by).toFixed(0)}px`;
  }

  requestBoardDraw() {
    if (this.boardRenderer) this.boardRenderer.requestDraw();
    else this.drawCanvasScene();
  }

  /** Switch theme instantly — no reload, game state untouched. */
  setTheme(id) {
    const T = THEMES[id];
    if (!T || T === this.theme) return;
    try {
      const snap = document.createElement("canvas");
      snap.width = this.canvas.width;
      snap.height = this.canvas.height;
      snap.getContext("2d").drawImage(this.canvas, 0, 0);
      snap.className = "theme-snapshot";
      snap.style.width = "100%";
      snap.style.height = "100%";
      this.canvas.parentElement.appendChild(snap);
      window.setTimeout(() => { snap.style.opacity = "0"; }, 60);
      window.setTimeout(() => snap.remove(), 520);
    } catch (_) { /* tainted or empty canvas: skip the cross-fade */ }
    const root = document.documentElement;
    root.classList.add("theme-switching");
    window.setTimeout(() => root.classList.remove("theme-switching"), 420);
    this.theme = T;
    saveThemeId(id);
    root.dataset.theme = id;
    T.setPalette?.(currentPalette());
    installSprite(T);
    if (T.canvasArt) {
      if (this.boardRenderer) this.boardRenderer.setTheme(T);
      else this.boardRenderer = new SvgBoardRenderer(this, T);
      this.boardRenderer.resync();
    } else {
      this.boardRenderer = null;
      this.lastAnimationTs = 0;
    }
    this._applyThemeToPlayers();
    this._initCostReference();
    renderQuickToggle(document.querySelector("#themeToggle"), this);
    this._invalidateUI();
    loadFonts(T).then(() => {
      this.boardRenderer?.invalidateStatic();
      this._invalidateUI();
      this.render();
    });
    this.fitCanvasToContainer();
    this.fitView();
    this.render();
  }

  /** v0.79 Classic canvas: a seat's piece shades (base / light / dark / line) — the same values the chips use. */
  _classicPc(seat) {
    const T = this.theme;
    const key = T.seatKeys?.[seat];
    return (T.pc && key && T.pc[key]) || T.seatPc?.[seat] || { base: this.players[seat]?.color || "#888", light: "#fff", dark: "#333", line: "#0f1722" };
  }

  _applyThemeToPlayers() {
    const T = this.theme;
    (this.players || []).forEach((p) => {
      p.color = T.textColors ? T.textColors[T.seatKeys[p.id]] : T.seatColors[p.id];
    });
    this._lastScoreKey = null;
  }

  _invalidateUI() {
    this._lastScoreKey = null;
    this._lastHandKey = null;
    this._lastOffersKey = null;
    this._lastVotersKey = null;
    this._lastNext7Key = null;
    this._lastLogKey = null;
    this._lastDiceKey = null;
    this._lastSupplyKey = null;
  }

  _av(player, cls = "") { return cls === "player-avatar" ? avatarLive(player.id, cls) : avatarSvg(player.id, cls); } // v1.91: the rail portrait can animate

  /** Element to fly things to/from for a player (avatar in the strip or the rail). */
  playerAnchor(pid) {
    const sel = this.isMobileLayout ? `#playerStrip [data-seat="${pid}"] .avatar` : `#scoreboard [data-seat="${pid}"] .avatar`;
    return document.querySelector(sel);
  }

  /** Turn spotlight + badge transfers, detected from state changes between renders. */
  _themeEffects() {
    if (!this.players || !this.fx) return;
    avatarTick(this); // v1.91: turn pulse, thinking dots
    const now = { gen: this.gameGen, cur: this.currentPlayerIndex, lr: this.longestRoadHolder, la: this.largestArmyHolder, setup: this.setupPhase };
    const p = this._fxPrev;
    this._fxPrev = now;
    if (!p || p.gen !== now.gen) return;
    if (!this.isRush() && !now.setup && !p.setup && p.cur !== now.cur && !this.winner) this.fx.spotlight(now.cur);
    if (now.lr !== p.lr && now.lr != null) this.fx.badge(this.sea ? "tradeRoute" : "longestRoad", p.lr, now.lr); // ⚓
    if (now.la !== p.la && now.la != null) this.fx.badge("largestArmy", p.la, now.la);
  }

  _logIcon(text) {
    if (/^Build window/.test(text)) return "build";
    if (/\bwins?\b/.test(text)) return "vp";
    if (/rolled|^Roll #/.test(text)) return "dice";
    if (/robber|stole|discard/i.test(text)) return "robber";
    if (/Longest (trade )?route/i.test(text)) return "tradeRoute"; // ⚓
    if (/Longest road/i.test(text)) return "longestRoad";
    if (/new island/.test(text)) return "island"; // ⚓ Seafarers
    if (/pirate/.test(text)) return "pirate";
    if (/gold/.test(text)) return "gold";
    if (/\bship\b/.test(text)) return "ship";
    if (/Largest army/i.test(text)) return "largestArmy";
    if (/Knight/.test(text)) return "knight";
    if (/Monopoly/.test(text)) return "monopoly";
    if (/Year of Plenty/.test(text)) return "yearOfPlenty";
    if (/Road Building/.test(text)) return "roadBuilding";
    if (/development|Victory Point card|You drew/.test(text)) return "devcard";
    if (/trade|traded|offers/i.test(text)) return "trade";
    if (/city/i.test(text)) return "city";
    if (/settlement/i.test(text)) return "settlement";
    if (/road/i.test(text)) return "road";
    const res = RESOURCES.find((r) => text.includes(RESOURCE_LABEL[r]));
    if (res) return res;
    return "log";
  }

  /** What a robber on this tile means: production blocked, who touches it, who can be robbed. */
  _robberTileInfo(hexId, mover) {
    const hex = this.geometry.hexes[hexId];
    const prod = hex.resource !== "desert" && hex.number ? { res: hex.resource, num: hex.number, pips: DICE_WEIGHT[hex.number] || 0 } : null;
    const touch = new Map();
    hex.nodes.forEach((nid) => {
      const n = this.geometry.nodes[nid];
      if (n.owner == null) return;
      const t = touch.get(n.owner) || { s: 0, c: 0 };
      if (n.structure === "city") t.c += 1; else t.s += 1;
      touch.set(n.owner, t);
    });
    const victims = this._stealVictims(hexId, mover);
    const opp = this.players.filter((p) => p.id !== mover.id);
    const vps = opp.map((p) => this.displayVictoryPoints(p));
    const top = Math.max(...vps);
    const leaderId = vps.filter((v) => v === top).length === 1 ? opp[vps.indexOf(top)].id : null;
    const rows = [...touch.keys()].filter((pid) => pid !== mover.id).sort((a, b) => a - b).map((pid) => {
      const p = this.players[pid];
      return { id: pid, name: p.name, vp: this.displayVictoryPoints(p), cards: sumResources(p.resources),
        dev: DEV_CARD_TYPES.reduce((n, t) => n + p.devCards[t] + p.newDevCards[t], 0) + p.devVictoryPoints,
        s: touch.get(pid).s, c: touch.get(pid).c, canRob: victims.includes(pid), leader: pid === leaderId };
    });
    return { hex, prod, rows, victims, own: touch.get(mover.id) || null };
  }

  /** Preselected victim for a robber tile: the one with most points, then most cards. */
  _defaultRobberVictim(hexId, mover) {
    const v = this._stealVictims(hexId, mover);
    if (!v.length) return null;
    const key = (id) => this.displayVictoryPoints(this.players[id]) * 100 + sumResources(this.players[id].resources);
    return v.slice().sort((a, b) => key(b) - key(a))[0];
  }

  /** Inner HTML for the robber sheet's victim list (inside the confirm pill / desktop popover). */
  _robberVictimsHtml(info, chosen) {
    const bld = (r) => [r.c ? `${r.c} cit${r.c === 1 ? "y" : "ies"}` : "", r.s ? `${r.s} settlement${r.s === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
    const pick = info.victims.length > 1;
    let h = "";
    if (!info.rows.length) h += `<div class="cp-none">Nobody to rob here</div>`;
    else if (!info.victims.length) h += `<div class="cp-none">Nobody to rob here: no cards in hand</div>`;
    else if (pick) h += `<div class="cp-ask">Rob whom? You take 1 random card.</div>`;
    info.rows.forEach((r) => {
      const sel = r.canRob && r.id === chosen;
      const tag = r.canRob ? "button" : "div";
      h += `<${tag}${r.canRob ? ` type="button" role="radio" aria-checked="${sel}" data-victim="${r.id}"` : ""} class="cp-victim pc-${r.id}${sel ? " sel" : ""}${r.canRob ? "" : " off"}">`
        + `${this._av(this.players[r.id])}<span class="cv-main"><span class="cv-name"><b class="who pc-${r.id}">${r.name}</b>${r.leader ? '<span class="cv-lead">Leader</span>' : ""}</span>`
        + `<span class="cv-meta"><span title="Resource cards">${icon("cards")}${r.cards}</span><span title="Development cards">${icon("devcard")}${r.dev}</span><span class="cv-bld">${bld(r)}</span></span></span>`
        + `<span class="cv-vp">${r.vp}<small>pts</small></span>${pick && r.canRob ? '<span class="cv-radio" aria-hidden="true"></span>' : ""}</${tag}>`;
    });
    if (info.own) h += `<div class="cp-note">Your ${info.own.c ? "city" : "settlement"}${info.own.s + info.own.c > 1 ? "s" : ""} here would be blocked too</div>`;
    return h;
  }

  _confirmPillInfo() {
    const cb = this.confirmBuild;
    if (!cb) return null;
    const terr = (nodeId) => this.geometry.nodes[nodeId].adjacentHexes.map((hid) => this.geometry.hexes[hid])
      .filter((h) => h.number && h.resource !== "desert").map((h) => `${RESOURCE_LABEL[h.resource] || TERRAIN_NAME[h.resource]} ${h.number}`).join(" · "); // ⚓ gold fields, no sea
    if (cb.type === "robber") {
      const hex = this.geometry.hexes[cb.id];
      const where = hex.lake ? "the Lake" : hex.resource === "desert" || !hex.number ? "the Desert" : `${TERRAIN_NAME[hex.resource]} ${hex.number}`;
      const info = this._robberTileInfo(cb.id, this.currentPlayer);
      const p = info.prod;
      const subHtml = p
        ? `Blocks ${icon(p.res)}${RESOURCE_LABEL[p.res]} on <b>${p.num}</b> <span class="cp-pips${p.pips >= 5 ? " hot" : ""}" title="${p.pips} of 36 rolls">${"•".repeat(p.pips)}</span>`
        : "Produces nothing";
      return { icon: "robber", title: `Robber on ${where}`, sub: p ? `Blocks ${RESOURCE_LABEL[p.res]} on ${p.num}` : "Produces nothing", subHtml, robber: info };
    }
    if (cb.type === "road") {
      const free = this.setupPhase || this.freeRoadsRemaining > 0;
      return { icon: "road", title: "Road here?", sub: free ? "Free road" : "Costs 1 Lumber + 1 Brick" };
    }
    if (cb.type === "ship") return { icon: "ship", title: "Ship here?", sub: this.setupPhase || this.freeRoadsRemaining > 0 ? "Free ship" : "Costs 1 Lumber + 1 Wool" }; // ⚓
    if (cb.type === "city") return { icon: "city", title: "Upgrade to a city?", sub: `Produces double · ${terr(cb.id) || "no tiles"}` };
    return { icon: "settlement", title: "Settlement here?", sub: `Touches ${terr(cb.id) || "only the coast"}` };
  }

  drawCanvasScene() {
    if (!this.geometry) return;
    if (this.boardRenderer) {
      this.boardRenderer.requestDraw();
      return;
    }
    this.ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    this.ctx.clearRect(0, 0, this.boardWidth, this.boardHeight);
    this.drawBoardBackdrop();
    this.ctx.save();
    this.ctx.translate(this.view.offsetX, this.view.offsetY);
    this.ctx.scale(this.view.scale, this.view.scale);
    this.geometry.hexes.forEach((hex) => { if (hex.resource !== "sea") this.drawHex(hex); }); // ⚓ sea hexes: open water
    this.drawRobberModeOverlay();
    this.drawRollHighlight();
    this._dimForPlacement(); // v0.81
    this.drawNodeDots();
    if (!this.sea) this.drawPorts();
    this.drawRoads();
    if (this.sea) { drawClassicSea(this, this.ctx); this.drawPorts(); } // ⚓ ships, pirate, +2 chips, ship spots; v0.94: harbours above the ships
    this.drawStructures();
    this.drawBuildableHighlights();
    this.drawAnalysisOverlay(this.ctx); // analysis mode: the bot's candidate scores
    this.drawPlacementAnims();
    this.drawHoverEffects();
    this.ctx.restore();
    this.drawHoverTooltip();
  }

  render() {
    this._seaCamera(); // 🌊 Seafarers: glide out when a piece lands outside the zoomed area
    this._hsSync(); // pass & play: hide hands / ask for the phone before anything private is drawn
    this._syncAutoGlow(); // v0.84 phones: your main phase lights the spots you can build by itself
    this._queueSave();
    this.drawCanvasScene();
    this.renderTopPanels();
    this.renderResourceCards();
    this.renderScoreboard();
    this.renderLog();
    this.renderStatusAndControls();
    this.renderLastDice();
    this.renderSupplyOverview();
    this._renderRushHud();
    this._renderRushOffers();
    this._themeEffects();
    this._syncScrim();
    this._clampFloaters();
    this._renderAnalysis();
    this._lbTick();
    if (!document.body.dataset.gameReady) {
      document.body.dataset.gameReady = "true";
    }
  }
}

// 5–6 players: Special Building Phase engine + bots (src/six.js) and its UI (src/six-ui.js)
Object.assign(ColonistFullGame.prototype, SbpMixin, SixUiMixin, AnalysisMixin, LabMixin, TreeMixin, RulesMixin, MasterMixin);
// AI Lab (lab.html): settings + bot tables for its engine iframes
ColonistFullGame.labHelpers = { normalizeSettings, discardLimitFor, DEFAULT_SETTINGS, AI_PRESETS, AI_PRESET_INFO, AI_STRATEGY_CATEGORIES, AI_LEVEL_LABEL, AI_PLAN_WEIGHTS, AI_WEIGHT_KEYS };
Object.assign(ColonistFullGame.prototype, LiveBarMixin);
Object.assign(ColonistFullGame.prototype, SeaGame); // ⚓ Seafarers game-side methods (src/seafarers/ui.js)
// Pass & play (src/hotseat.js): defineProperties keeps its `hotseat` getter a getter
Object.defineProperties(ColonistFullGame.prototype, Object.getOwnPropertyDescriptors(HotseatMixin));
// End-of-game statistics: recorder (src/stats.js) + stats screen and replay (src/stats-ui.js)
Object.assign(ColonistFullGame.prototype, StatsMixin, StatsUiMixin);
installStats(ColonistFullGame);
Object.assign(ColonistFullGame.prototype, LiveStatsMixin); // live stats during the game (src/live-stats.js)
installLiveStats(ColonistFullGame);
Object.assign(ColonistFullGame.prototype, ReviewMixin, ReviewUiMixin, ReviewGameMixin, ReviewLuckMixin, ReviewTurnMixin, ReviewAgainMixin, ReviewRefineMixin, ReviewReasonsMixin, ReviewRecapMixin, VdAiMixin, ReviewExplainMixin, ReviewAiMixin, ReviewAiPageMixin, ReviewLedgerMixin, LessonsMixin); // v1.02/1.03 post-game review (src/review*.js)
installReview(ColonistFullGame);
installReviewUi(ColonistFullGame);
installReviewGame(ColonistFullGame);
Object.defineProperties(ColonistFullGame.prototype, Object.getOwnPropertyDescriptors(HistoryMixin)); // v1.07 (keeps the `hist` getter a getter)
Object.assign(ColonistFullGame.prototype, BotsPageMixin); // v1.23
installHistory(ColonistFullGame);
installLessons(ColonistFullGame);
installPost(ColonistFullGame); // v1.99 last: it replaces review, scorecard, Terugblik and Bots screens
installDaily(ColonistFullGame, { normalizeSettings, loadLast: () => ColonistFullGame.loadLastSettings(), createBoardGeometry, assignTiles }); // v1.99.5 outermost: the daily puzzle
Object.assign(ColonistFullGame.prototype, NavMixin); // v1.26

const game = new ColonistFullGame();
window.__colonistGame = game; // debug/testing handle
window.__colonistLook = getLook; // debug/testing handle: the characters at the table (v1.99.3)
onLang(() => { try { game._lastLogKey = null; game.render?.(); if (game.home?.open) game.home.render(); } catch (_) { /* the page is localized by src/i18n.js anyway */ } }); // v1.87 a new language: the journal and Home are built again
game._navInstall(); // v1.26 Back closes the top screen / sheet (src/nav.js)
installShakeRoll(game); // v2.0.34 a shake = a tap on Roll dice (src/shake-roll.js)
if (document.documentElement.dataset.labwatch) game._watchBoot(); // lab-137 an AI Lab game watched full screen (the normal game screen, spectator)
else if (document.documentElement.dataset.lab) game._labBoot(document.documentElement.dataset.lab); // AI Lab engine (lab.html)
else { // v1.99.7 index.html#bots (Back from the AI Lab): the Bots page opens
  if (location.hash === "#bots") { let n = 0; const go = () => { if (document.body.dataset.gameReady || n++ > 100) game.botsOpen?.(); else setTimeout(go, 100); }; go(); }
  // lab-131 a game of the AI Lab's last run, opened from the lab (index.html?labgame=ID&what=replay|review&pid=N)
  const q = new URLSearchParams(location.search), lg = q.get("labgame");
  if (lg) { let n = 0; const go = () => { if (document.body.dataset.gameReady || n++ > 100) game.histOpenLab(lg, q.get("what") || "stats", q.get("pid") != null ? Number(q.get("pid")) : null); else setTimeout(go, 100); }; go(); }
}
window.__colonistSplashDone?.(); // v1.27 Home or the resumed game is built: the launch splash (index.html) fades out after this frame
