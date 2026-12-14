// The base-game rules engine, DOM-free (single-version plan, lane R). `GameCore` holds the rules of a game of Colonist: state, setup queue,
// rolls and production, builds, trades, robber, development cards, scoring, winner, the turn loop and the legacy bots' planning. The page's
// game (`src/game.js`, `class ColonistFullGame extends GameCore`) adds the screen: board drawing, panels, input, sound, animation.
//
// Two seams keep the rules free of the browser:
//  1. `this.host`: the environment services the rules need (timers, a frame callback, "is the tab hidden", local / session storage). The page
//     passes `browserHost()` of src/game.js (the window / document / localStorage of the page, looked up at call time); a worker or Node gets
//     `headlessHost()` below (the global timers, no frames, in-memory storage), which is what the old Proxy DOM (src/master/dom.js, removed in R4) answered.
//  2. Presentation hooks: every place where a rule used to touch the screen calls a method instead (`render()`, `_softRender()`, `_ui*()`, ...).
//     GameCore defines each as a no-op; the page's class overrides it with the drawing code. A rule never reads the DOM back, so a game without
//     a screen plays exactly the same moves (and draws the same Math.random numbers, in the same order) as one with a screen.
//
// Variants reach the rules through the variant descriptor and its rule module (V2): `this.variant` (src/sim/rules/variants.js: seats, board
// kind, caps, win target) and `this.rules` (src/sim/rules/modules.js: fixed hooks for placement, the thief, production, scoring, the turn,
// the bots' pieces and the saved game; CLASSIC_RULES or SEA_RULES, whose state is `this.sea`, the Seafarers rules object, null on a board
// without ships). Other variants keep their own hooks: the Sbp mixin (src/six.js), `this.daily`, `this.rush` (src/sim/README.md, "rules-core").

import { TERRAIN_NAME, RESOURCES, COSTS_SEA as COSTS, PIECE_LIMITS_SEA as PIECE_LIMITS, BANK_SIZE, BIG_BANK_SIZE, DICE_WAYS as DICE_WEIGHT, DEV_CARD_TYPES, DEV_DECK, deckList } from "../core/constants.js"; // (COSTS / PIECE_LIMITS carry the Seafarers ship: it is only looked up when this.sea)
import { hasResources, sumResources } from "../core/state.js"; // (the same two helpers the page's game.js had its own copies of)
import { presetStrategies, presetInfo } from "../bots/registry.js";
import { isRulesBot } from "../bots/ai-rules.js";
import { BASIS } from "../bots/basis.js"; // w55 the basic rules both basic bots share
import { mapLayout, assignMapTiles, assignMapPorts, newShapeSeed, randomShapeHexes } from "./maps.js";
import { VARIANTS, layoutOf, variantOf, isVariant, DEFAULT_VARIANT, maxBotsOf, assertVariant, winPointsOf } from "./variants.js"; // the variant descriptor (V0): seats, board kind, caps, target
import { Seafarers } from "./seafarers/rules.js"; // the Seafarers rule module (game.sea)
import { installSeaAI } from "../bots/seafarers-ai.js"; // its bots, installed where a Seafarers game is dealt
import { CLASSIC_RULES, rulesFor } from "./modules.js"; // the variants' rule modules behind fixed hooks (V2)
import { randSeaMap, randSeaSave } from "./seafarers/randsea.js";
import { createBoardGeometry, assignTiles, assignPorts, makeBoard } from "./boards.js"; // the board dealer (S2b: makeBoard and its classic generators)
import { bigAxialHexes, BIG_CENTER_SHIFT, isBigTable, assignBigTiles, assignBigPorts, createBigDevDeck } from "./six-board.js"; // the 5-6 player island
import { RES_NAME_EN as RESOURCE_LABEL } from "../core/constants.js"; // (= src/resources.js RES_EN, checked by tests/sim-shims.mjs)
import { createEmitter, eventText } from "../core/events.js"; // the journal's English line per event (the page translates it for display)

// ── The rules kit: settings, hands, the board and its generators (moved from src/game.js; the page imports them back from the index) ──

/** The characters' seat order, cleaned (the same rule as src/themes/seats.js cleanLook, which is page-side). */
const cleanLook = (v) => {
  if (!Array.isArray(v) || v.length !== 6) return [0, 1, 2, 3, 4, 5];
  const seen = new Set(v);
  return v.every((c) => Number.isInteger(c) && c >= 0 && c < 6) && seen.size === 6 ? v.slice() : [0, 1, 2, 3, 4, 5];
};

// The bots (strategy dials, names, taglines) live in the bot registry: AI_PRESETS (id -> dials) and AI_PRESET_INFO (id -> label, tagline,
// glyph) are views of it, read ONCE, the first time they are needed: the page reads them when src/game.js loads, after its Grandmaster
// switch is installed ("grandmaster" is in only while its flag is on); a worker / Node game when it normalizes its first settings.
let AI_PRESETS = null, AI_PRESET_INFO = null;
export function rulePresets() { if (!AI_PRESETS) { AI_PRESETS = presetStrategies(); AI_PRESET_INFO = presetInfo(); } return AI_PRESETS; }
export function rulePresetInfo() { rulePresets(); return AI_PRESET_INFO; }

export const PLAYER_CONFIG = [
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

export const TURN_LIMIT = 500;

// ── AI Strategy Configuration ──────────────────────────────────────────
export const AI_STRATEGY_CATEGORIES = {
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
    levels: ["none", "conservative", "balanced", "expert", "aggressive"],
    descriptions: {
      none:         "Never trades",
      conservative: "Bank and port trades only, when they bring its next build at least a turn closer",
      balanced:     "Bank/port trades plus fair player deals that bring its plan closer; refuses lopsided offers and never helps a leader",
      expert:       "Fair deals ranked by the gain to its whole plan (any card for any card, up to 6 offers), up to 2 more deals with the bots after building, a 2-for-1 that finishes a build now when the bank asks 3+ (only to a player not ahead); never helps a leader",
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

export const DEFAULT_AI_STRATEGY = { ...presetStrategies().intermediate }; // ("intermediate" is never gated: the same dials as the page's table)

// Planner weights (see _aiPlan), tuned with the bot tournament harness:
//   devCard        value of a development card in VP (reactive); devStrategic: extra for strategic
//   prodVPPerCard  VP worth of one card of future production
//   turnsLeft      turns the planner assumes are left (advanced awareness reads the race instead)
//   etaOffset      goals are ranked by value / (ETA + etaOffset)
//   sideBuildDelay a build off the plan is fine if it delays the planned one by at most this many turns
//   roadPenalty    spot-ranking penalty per road needed (medium / complex expansion)
export const AI_PLAN_WEIGHTS = {
  devCard: 0.85, devStrategic: 0.25, prodVPPerCard: 0.12, turnsLeft: 10, etaOffset: 1, sideBuildDelay: 0.5,
  roadPenalty: { medium: 0.45, complex: 0.4 },
};

// v0.87 AI Lab "Calculation" weights: strategy.w = { num, variety, scarcity, port, margin, road, prod,
// patience, card, leader }, each a multiplier on the term named in AI_WEIGHT_INFO (missing = 1). Only the
// lab sets them (your bot, and the same bot in its tournament games); with none set every score is
// computed exactly as before (multiplying by 1 is exact in floating point).
const NO_W = Object.freeze({});

export const AI_WEIGHT_KEYS = ["num", "variety", "scarcity", "port", "margin", "road", "prod", "patience", "card", "leader"];

export const aiW = (player) => player?.strategy?.w || NO_W;

// Planner weights with the lab multipliers applied (the shared table itself when none are set)
export function aiPlanWeights(w) {
  if (!w || w === NO_W || !AI_WEIGHT_KEYS.some((k) => w[k] != null && w[k] !== 1)) return AI_PLAN_WEIGHTS;
  const B = AI_PLAN_WEIGHTS, k = (x) => w[x] ?? 1;
  return { ...B, devCard: B.devCard * k("card"), devStrategic: B.devStrategic * k("card"), prodVPPerCard: B.prodVPPerCard * k("prod"),
    etaOffset: B.etaOffset * k("patience"), roadPenalty: { medium: B.roadPenalty.medium * k("road"), complex: B.roadPenalty.complex * k("road") } };
}

// ── Game settings (new-game screen) ──
export const DEFAULT_SETTINGS = {
  mode: "classic",          // "classic" | "rush"
  winPoints: VARIANTS[DEFAULT_VARIANT].winPoints.def, // 10 (the registry: 5-15 where the variant lets the player set it)
  discardLimit: 7,          // 7-12: holding more than this on a 7 discards half
  friendlyRobber: false,    // robber can't hit players with <= 2 public VP
  dice: "random",           // "random" | "balanced" | "deck"
  map: "random",            // "random" | "balanced" | "beginner"
  board: "island",          // ⚓ "island" (basic) | "seafarers" (Heading for New Shores) | v1.99.3 "lake" | "isthmus" | "shape" (src/maps.js; 2-4 players)
  numBots: 3,               // 1-5 (4-5 bots: the 5–6 player island + Special Building Phase; Seafarers: 1-3)
  rushInterval: 8,          // seconds between automatic rolls (Rush; v0.93: 15 → 8 s, options 5 / 8 / 15)
  botStyleMode: "all",      // "all" | "each"
  allPreset: "intermediate",// preset applied to every bot ("custom" when hand-tuned)
  allStrategy: { ...presetStrategies().intermediate },
  perBot: ["builder", "trader", "shark", "builder", "trader"],
  humans: [false, false, false, false, false], // pass & play: seats 1-5 played by a person (Classic only)
  names: ["", "", "", "", "", ""],               // pass & play names per seat ("" = the seat's persona name)
  look: [0, 1, 2, 3, 4, 5], // v1.99.3 characters: look[seat] = the character (index into PLAYER_CONFIG, which fixes its colour) sitting in that seat; always a permutation of 0..5; seat 0 is you
};

export const RUSH_INTERVALS = [5, 8, 15];

export const RUSH_DISCARD_LIMIT = 9;   // v0.93: Rush discards only above 9 cards on a 7 (Classic: settings.discardLimit, 7 by default)

/** Cards you may hold on a 7 without discarding: the setting, at least 9 in Rush. */
export function discardLimitFor(s) {
  const lim = Number(s?.discardLimit) || 7;
  return s?.mode === "rush" ? Math.max(RUSH_DISCARD_LIMIT, lim) : lim;
}

export const FRIENDLY_ROBBER_VP = 2;

export function normalizeSettings(raw) {
  rulePresets();
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === "object" ? raw : {}) };
  s.mode = s.mode === "rush" ? "rush" : "classic";
  const WP = VARIANTS[DEFAULT_VARIANT].winPoints; // the editable target's default and range (Seafarers ignores it: winPointsOf)
  s.winPoints = clamp(Math.round(Number(s.winPoints)) || WP.def, WP.edit[0], WP.edit[1]);
  s.discardLimit = clamp(Math.round(Number(s.discardLimit)) || 7, 7, 12);
  s.friendlyRobber = !!s.friendlyRobber;
  if (!["random", "balanced", "deck"].includes(s.dice)) s.dice = "random";
  if (!["random", "balanced", "beginner"].includes(s.map)) s.map = "random";
  s.board = isVariant(s.board) ? s.board : DEFAULT_VARIANT; // the registry's board ids (src/sim/rules/variants.js); anything else: the classic island
  // the seats the variant supports (Seafarers and the map boards: 2-4, the classic island 2-6), never more than there are seats
  s.numBots = clamp(Math.round(Number(s.numBots)) || 3, 1, Math.min(maxBotsOf(s.board), PLAYER_CONFIG.length - 1));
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
  // w55: the Expert family's trading became "expert". Settings saved before keep their preset: the old dials ("balanced") of the chosen
  // preset are read as that preset, so a saved "Expert" table does not turn into a Custom mix.
  const pre = AI_PRESETS[s.allPreset];
  if (pre && pre.trading === "expert" && strat.trading === "balanced" && Object.keys(AI_STRATEGY_CATEGORIES).every((k) => k === "trading" || strat[k] === pre[k])
    && (strat.policy || "score") === (pre.policy || "score")) strat.trading = "expert";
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
export function hotseatOn(s) {
  return !!s && s.mode !== "rush" && (s.humans || []).slice(0, s.numBots).some(Boolean);
}

/** Who sits in a seat: a person or a bot, and the name shown (pass & play: the chosen name, else the persona). */
export function seatSpec(s, id) {
  const cfg = PLAYER_CONFIG[cleanLook(s?.look)[id]]; // v1.99.3: the character in this seat (its name, portrait and colour)
  const isHuman = id === 0 || (s?.mode !== "rush" && !!s?.humans?.[id - 1]);
  const botName = cfg === PLAYER_CONFIG[0] ? cfg.hsName : cfg.name; // Rosa is "You" only in seat 0; as a bot she is Roodhart
  if (!isHuman || !hotseatOn(s)) return isHuman && id === 0 ? { isHuman, name: "You", short: undefined } : { isHuman, name: botName, short: cfg.short };
  const name = (s.names?.[id] || "").trim() || `Player ${id + 1}`; // pass & play: chosen name, else "Player 2" (never a bot's name)
  return { isHuman, name, short: name === botName ? cfg.short : name.length > 9 ? `${name.slice(0, 8)}…` : undefined };
}

// Which preset (if any) a strategy object matches exactly
export function presetForStrategy(strategy) {
  rulePresets();
  if (!strategy) return null;
  const keys = Object.keys(AI_STRATEGY_CATEGORIES);
  const match = Object.entries(AI_PRESETS).find(([, p]) => keys.every((k) => p[k] === strategy[k]) && (p.policy || "score") === (strategy.policy || "score"));
  return match ? match[0] : "custom";
}

// All 36 ordered two-dice outcomes, shuffled (balanced dice / event deck)
export function createDiceDeck() {
  const cards = [];
  for (let a = 1; a <= 6; a += 1) for (let b = 1; b <= 6; b += 1) cards.push([a, b]);
  return shuffle(cards);
}

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function makeEmptyResources() {
  return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
}

export function makeFullBank(size = BANK_SIZE) {
  return Object.fromEntries(RESOURCES.map((r) => [r, size]));
}

export function makeEmptyDevCards() {
  return { knight: 0, roadBuilding: 0, yearOfPlenty: 0, monopoly: 0 };
}

export function resourceString(resources) {
  const parts = RESOURCES.filter(r => resources[r] > 0).map(r => `${resources[r]} ${RESOURCE_LABEL[r]}`);
  return parts.length ? parts.join(", ") : "nothing";
}

export function copyResources(resources) {
  const copy = makeEmptyResources();
  RESOURCES.forEach((r) => {
    copy[r] = resources[r];
  });
  return copy;
}

export function missingCostString(resources, cost) {
  const missing = Object.entries(cost)
    .map(([type, amount]) => {
      const deficit = Math.max(0, amount - resources[type]);
      if (deficit <= 0) return null;
      return `${deficit} ${RESOURCE_LABEL[type]}`;
    })
    .filter(Boolean);
  return missing.length ? missing.join(", ") : "";
}

export function payCost(resources, cost) {
  Object.entries(cost).forEach(([type, amount]) => {
    resources[type] -= amount;
  });
}

export function createDevelopmentDeck() {
  return shuffle(deckList(DEV_DECK));
}

export function chooseRandomWeighted(candidates) {
  const total = candidates.reduce((acc, c) => acc + c.weight, 0);
  if (total <= 0) return candidates[Math.floor(Math.random() * candidates.length)];
  let value = Math.random() * total;
  for (const candidate of candidates) {
    value -= candidate.weight;
    if (value <= 0) return candidate;
  }
  return candidates[candidates.length - 1];
}

// ⚓ Seafarers: for planning, a gold field counts as the resource the player is shortest of
export function prodRes(hex, inc) {
  if (hex.resource !== "gold") return hex.resource;
  let best = "wheat";
  RESOURCES.forEach((r) => { if ((inc[r] || 0) < (inc[best] || 0)) best = r; });
  return best;
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** A saved seat name as the table shows it (src/names.js dispName: two old persona names were shortened; the same table, kept here for loading). */
const DISPLAY_NAMES = { "Van Geelen": "Geelen", "Kolonel Van Geelen": "Geelen", "Groenewoud": "Groen", "Dominee Groenewoud": "Groen" };
const dispName = (n) => (n != null && Object.prototype.hasOwnProperty.call(DISPLAY_NAMES, n) ? DISPLAY_NAMES[n] : n);

export { shuffle as shuffled }; // (named apart from the Monte Carlo's in-place shuffle of mc/determinize.js)

export const RUSH_DISCARD_SECONDS = 20;

export const RUSH_ROBBER_SECONDS = 30;

export const RUSH_ROBBER_PICK_SECONDS = 20; // v2.00.6 the human has picked a tile / is choosing whom to rob: the 7 clock is topped up to this (never cut short by the 30 s that started with the 7)

export const RUSH_CHOICE_MAX_MS = 45000; // v1.95: a dev card's sub-choice (Monopoly / Year of Plenty pick, free roads, Knight's robber) holds the Rush table this long at most

export const RUSH_OFFER_MS = 6000;     // a bot's offer to you stays up this long (Rush game clock; v0.93: 10 → 6 s)

export const RUSH_READY_CAP_MS = 1000; // v0.93: once you are Ready the next roll comes within this (wall clock; bots never hold the table)

export const RUSH_HURRY_TICK_MS = 300; // v0.93: bot tick while you are Ready (their last moves, back to back)

export const RUSH_TICK_MS = [1000, 2000]; // v0.93: bot tick range otherwise (was 1.5–3.5 s; an 8 s roll leaves room for a few moves)

export const OFFER_QUEUE_MAX = 3;     // Rush: the open offer card + at most 2 waiting behind it

// <<rules: kit end>>

/** In-memory Storage (the subset the rules use): what a worker / Node has instead of localStorage / sessionStorage. */
export function memoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
    key: () => null,
    get length() { return store.size; },
  };
}

/** The environment of a game without a screen: the global timers (looked up at call time, so a virtual clock installed later is used),
 *  no animation frames, never hidden, storage in memory. */
export function headlessHost() {
  const local = memoryStorage(), session = memoryStorage();
  return {
    kind: "headless",
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (id) => globalThis.clearInterval(id),
    frame: () => 0,
    hidden: () => false,
    wide: () => false,
    get local() { return local; },
    get session() { return session; },
  };
}

/** Sound effects without a screen: every effect is silent. */
const UNDO_MS = 8000; // a placement can be taken back for this long (builds that were not confirmed first)
const SILENT_SFX = new Proxy({}, { get: () => () => {} });

export class GameCore {
  /** The host the class's static helpers use (saved settings); the page sets its browser host here. */
  static host = null;

  constructor(host = null) {
    this.host = host || new.target.host || headlessHost();
    this.sfx = SILENT_SFX; // the page's class replaces it with its sound effects (a class field, set right after this constructor)
    this.events = createEmitter(); // step 5: every fact the rules produce goes through this one emitter (src/core/events.js)
    this._installEventSubscribers();
    // the rules' state before the first game (resetGame / loadFromStorage fill in the rest)
    this.pendingIncomingTrade = null;
    this.tradeOffer = makeEmptyResources();
    this.tradeRequest = makeEmptyResources();
    this.tradeLocked = false; // set while a player-trade proposal awaits confirmation
    this.pendingRobberFlow = null; // { rollerId, discards: [{ playerId, count }] } during a 7
    this.lastDice = null; // { d1, d2 }
    this.lastRollPlayer = null;
    this.pendingDiscard = null; // { player, count, selected: {} }
    this.devPick = null;   // Year of Plenty / Monopoly picks in the dock: { type, count, picks, limits }
    this.maxLogEntries = 260;
    this.autoplayInterval = null;
    this.aiTurnTimeout = null;
    this.gameGen = 0; // bumped on reset/load; delayed callbacks from older games are ignored
    this._timers = new Set();
    this.settings = normalizeSettings(this.constructor.loadLastSettings());
    this.rush = null; // Rush-mode state (null in Classic)
    this.rules = CLASSIC_RULES; // the variant's rule module (set per game by _seaNew)
    this.diceDeck = [];
    this.lastDiceTotal = null;
    this.bank = makeFullBank();
    this.robberBusy = false; // true while a 7/Knight robber flow waits on the human
    this.turnSerial = 0; // bumped each endTurn; used to invalidate stale trade buttons
  }

  // ── Presentation hooks: where a rule used to touch the screen. Nothing to show without one; the page's class (src/game.js) draws. ──
  /** A game's pending work was cancelled (panels and overlays of the old game go). */
  _uiDropPending() {}
  _uiVariant() {} // the page marks the variant on the document (src/seafarers/ui.js)
  /** endTurn(): last turn's trade hint / proposal result go. */
  _uiTurnEnded() {}
  /** Watch-bots-play started (true) / stopped (false). */
  _uiAutoplay(on) {}
  /** A Rush game started. */
  _uiRushStarted() {}
  /** A Rush roll was made (the total). */
  _uiRushRolled(total) {}
  /** The characters at this table (the page's theme); the journal's portrait reactions; panels, renderer and cursor of the board. */
  _uiLook(look) {}
  _uiLogAdded(text) {}
  _uiPanelsReset() {}
  _uiBoardResync() {}
  _uiCursor(c) {}
  _uiVictimPanelHide() {}
  _uiDiscardPanelHide() {}
  /** A modal dialog is open on the page (the Special Building window's countdown waits). */
  _uiModalOpen() { return false; }
  /** Pass & play: a steal names the card to the thief and the victim only (the page's toasts and covers, src/hotseat-ui.js). */
  _hsStealNotes(thief, victim, label) {}
  /** Analysis mode: the panel shows the last bot decision (src/ai-analysis.js draws it; nothing without a page). */
  _renderAnalysis() {}
  /** A saved game was loaded (the page refits the board once its layout settles). */
  _uiResumed() {}

  // ── The live Master: the page's worker search (src/master.js MasterMixin). Never live in a game without a page (its search bots decide
  //    in-process, src/sim/bots/search.js); these are MasterMixin's answers for a seat that is not live. ──
  _masterLive(p) { return false; }
  _masterWarm() {}
  _masterPrefetch(player) { this._masterPre = null; }
  /** The screen's event subscribers (sound, animation); none without a screen. */
  _installPresentation() {}
  /** The end-of-game statistics recorder's event (src/stats.js, the page); nothing to record without it. */
  _stOnEvent(e) {}
  /** A journal line pops up as a toast (the page decides which). */
  shouldToast(text) { return false; }
  pushToast(text, cls) {}
  // The page's drawing / panel / animation methods the rules call by name (src/game.js and its UI mixins override every one of them). Without
  // a screen they do nothing; the few that answer return what "nothing on screen" means (no undo history, no finger on a tray, no reason text).
  render() {}
  fitView() {}
  renderScoreboard() {}
  hideTradePanel() {}
  hideDevCardPicker() {}
  removeGameOverOverlay() {}
  showGameOverOverlay() {}
  _applyThemeToPlayers() {}
  _renderRushOffers() {}
  _renderRushHud() {}
  _updateOfferTimers() {}
  _updateTrayCountdown() {}
  _flashPrompt() {}
  _palCalmTick() {}
  _refreshTradeGrids() {}
  _clearTradeAnswers() {}
  _tradeHint() {}
  _animateTradeCards() {}
  _devDrawn() {}
  _releaseOnboarding() {}
  _trayIsHeld() { return false; }
  _renderUndo() {}
  _offerCardEl() { return null; }
  _say() { return ""; }

  /** The bot speed slider ({min, max, value}) or null: without a screen, the default pace. */
  _speedSlider() { return null; }

  /** The in-app bot host plays a bot's main phase: only in the page (src/bots/inapp.js); without a screen the rules' own driver plays. */
  _inAppOn(player) { return false; }
  _inAppMainPhase(player, skipPlayerTrade) { return null; }
  _inAppRecover() {}

  // ── The legacy bots: a bot's turn, its plans, trades, cards, spots and roads (the Expert family's planner) ──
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
    if (!this._aiRec() && this._inAppOn(player)) { // step 4 follow-up: Bot.decide -> isLegal -> apply (bots/inapp.js); analysis mode keeps its own stepping
      let r = null;
      try { r = this._inAppMainPhase(player, skipPlayerTrade); } catch (err) { // a throw (or an answer judged illegal) in the host: the old driver plays this phase and the rest of the game
        console.error("bot host failed, falling back to the old driver:", err);
        this._hostBroken = true; this._inAppRecover(); r = null;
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
    const extraDeals = this._aiExtraDeals(player);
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
      // Aggressive and expert traders keep dealing with the other bots after building (up to 2 more deals)
      if (deals < extraDeals) {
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
    const sc = [rec("settlement", () => this.tryBuildSettlement(player)), rec("city", () => this.tryBuildCity(player))]; // w55 BASIS.build: which one first
    return [
      ...(BASIS.build === "city" ? [sc[1], sc[0]] : sc),
      rec("road", () => this.tryBuildRoad(player)),
      rec("ship", () => this.rules.aiShip(this, player)), // Seafarers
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
    if (this.rules.freePieces) return !!this.rules.aiFreePiece(this, player); // Seafarers: a road or a ship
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
    this.rules.onSettlement(this, player, best.nodeId); // Seafarers: +2 for a new island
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
    // speed (same arithmetic, same order, bit-identical): the five resources unrolled into locals, no closure, no per-call arrays.
    // RESOURCES order: wood, brick, sheep, wheat, ore. a_r = (cost[r] || 0) - hand[r] is the first subtraction of every old expression.
    const MAX = 30;
    const cW = cost.wood || 0, cB = cost.brick || 0, cS = cost.sheep || 0, cH = cost.wheat || 0, cO = cost.ore || 0;
    const aW = cW - hand.wood, aB = cB - hand.brick, aS = cS - hand.sheep, aH = cH - hand.wheat, aO = cO - hand.ore;
    const iW = inc.wood, iB = inc.brick, iS = inc.sheep, iH = inc.wheat, iO = inc.ore;
    let def = 0, tNo = 0;
    if (aW > 0) { def += aW; tNo = Math.max(tNo, iW > 1e-6 ? aW / iW : MAX); }
    if (aB > 0) { def += aB; tNo = Math.max(tNo, iB > 1e-6 ? aB / iB : MAX); }
    if (aS > 0) { def += aS; tNo = Math.max(tNo, iS > 1e-6 ? aS / iS : MAX); }
    if (aH > 0) { def += aH; tNo = Math.max(tNo, iH > 1e-6 ? aH / iH : MAX); }
    if (aO > 0) { def += aO; tNo = Math.max(tNo, iO > 1e-6 ? aO / iO : MAX); }
    if (def <= 0) return 0;
    tNo = Math.min(MAX, tNo);
    if (!rates) return tNo;
    const rW = rates.wood, rB = rates.brick, rS = rates.sheep, rH = rates.wheat, rO = rates.ore;
    let capNow = 0, sp;
    if ((sp = hand.wood - cW) > 0) capNow += Math.floor(sp / rW);
    if ((sp = hand.brick - cB) > 0) capNow += Math.floor(sp / rB);
    if ((sp = hand.sheep - cS) > 0) capNow += Math.floor(sp / rS);
    if ((sp = hand.wheat - cH) > 0) capNow += Math.floor(sp / rH);
    if ((sp = hand.ore - cO) > 0) capNow += Math.floor(sp / rO);
    if (capNow >= def) return 0.3 * def;
    // gap(t): d = sum of positive x_r, c = sum of -x_r / rate_r over the others, x_r = a_r - inc_r * t (in resource order)
    let d = 0, c = 0, x;
    x = aW - iW * tNo; if (x > 0) d += x; else c -= x / rW;
    x = aB - iB * tNo; if (x > 0) d += x; else c -= x / rB;
    x = aS - iS * tNo; if (x > 0) d += x; else c -= x / rS;
    x = aH - iH * tNo; if (x > 0) d += x; else c -= x / rH;
    x = aO - iO * tNo; if (x > 0) d += x; else c -= x / rO;
    if (d > c) return tNo;
    let lo = 0;
    let hi = tNo;
    for (let i = 0; i < 10; i += 1) {
      const mid = (lo + hi) / 2;
      d = 0; c = 0;
      x = aW - iW * mid; if (x > 0) d += x; else c -= x / rW;
      x = aB - iB * mid; if (x > 0) d += x; else c -= x / rB;
      x = aS - iS * mid; if (x > 0) d += x; else c -= x / rS;
      x = aH - iH * mid; if (x > 0) d += x; else c -= x / rH;
      x = aO - iO * mid; if (x > 0) d += x; else c -= x / rO;
      if (d <= c) hi = mid;
      else lo = mid;
    }
    d = 0;
    x = aW - iW * hi; if (x > 0) d += x;
    x = aB - iB * hi; if (x > 0) d += x;
    x = aS - iS * hi; if (x > 0) d += x;
    x = aH - iH * hi; if (x > 0) d += x;
    x = aO - iO * hi; if (x > 0) d += x;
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
    const seaK = this.rules.seaStatic(this);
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
        if (this.rules.roadBlocked(this, edge, edgeId)) continue;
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

  // Deals with the other bots after building: aggressive and (w55) expert traders up to 2 more
  _aiExtraDeals(player) {
    const t = this._aiStrat(player).trading;
    return t === "aggressive" || t === "expert" ? 2 : 0;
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
    let k = `${r.wood},${r.brick},${r.sheep},${r.wheat},${r.ore}|${d.knight},${d.roadBuilding},${d.yearOfPlenty},${d.monopoly},${n.knight}|${this.robberHexId}|${this.devDeck.length > 0 ? 1 : 0}|${this.longestRoadHolder}|${this.largestArmyHolder}`;
    for (const q of this.players) {
      k += `|${q.settlements.size},${q.cities.size},${q.roads.size},${q.publicVictoryPoints},${q.victoryPoints},${q.knightsPlayed},${q.longestRoadLength}`;
      if (q.ships) { k += ":"; for (const e of q.ships) k += e + ","; }
    }
    k += this.rules.planKey(this); // Seafarers: the pirate
    return k;
  }

  /** The plan memo's spot cache of a seat (see _aiPlan0): { k, s, reach?, spots? }, reset when a piece count, a ship or the strategy changed. */
  _spotCache(player) {
    const M = this._planMemo, C = M.sp || (M.sp = []);
    let k = "";
    for (const q of this.players) {
      k += `${q.settlements.size},${q.cities.size},${q.roads.size}|`;
      if (q.ships) { for (const e of q.ships) k += e + ","; k += "|"; }
    }
    const c = C[player.id];
    if (c && c.k === k && c.s === player.strategy) return c;
    return (C[player.id] = { k, s: player.strategy });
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
    // speed: the road reach and the ranked spot list read only the pieces on the board, the seat's own buildings (its income profile)
    // and its strategy, never a hand: inside a rollout (plan memo on; pieces only grow there) they are kept per seat under a key of every
    // seat's piece counts (+ ships) and the strategy object, so a plan asked again after a roll or a trade does not search again.
    const SC = this._planMemo ? this._spotCache(player) : null;
    const roadReach = () => (SC ? (SC.reach || (SC.reach = this._aiRoadReach(player))) : this._aiRoadReach(player));
    // ⚓ Seafarers: coastal spots reached by ships (new islands score their +2)
    this.rules.addGoals(this, player, () => ({ add, inc, strat, profile: this.getResourceIncomeProfile(player), roadReach: roadReach() }));
    // Settlement spots in reach (a few best by the placement level's own judgement)
    const roadsLeft = this.piecesLeft(player, "road");
    let lastSpots = null; // every spot in reach with its ranking score (analysis mode shows them)
    if (this.piecesLeft(player, "settlement") > 0) {
      const reach = roadReach();
      const maxD = Math.min(strat.expansion === "complex" ? 4 : 3, roadsLeft);
      const pen = W.roadPenalty[strat.expansion] ?? W.roadPenalty.medium;
      let spots = SC && SC.spots;
      if (!spots) {
      const profile = this.getResourceIncomeProfile(player);
      spots = [];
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
      if (SC) SC.spots = spots;
      }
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
      case "settlement": return goal.dist > 0 ? (goal.via === "ship" ? this.rules.aiBuildShip(this, player, goal.edge) : this._aiBuildRoad(player, goal.edge)) : this.tryBuildSettlement(player, goal.nodeId); // ⚓ via ship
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
    if (this.rules.aiMoveStep(this, player, plan)) return done(null, "ship"); // Seafarers: a free ship move toward a target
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

  // v2.0.40 The certain part, split by who knows it (the hand sampler's floor, src/sim/mc/determinize.js): fp[q][r] = the PUBLIC floor of seat q
  // (public events only; a steal takes one of every kind the victim is sure to hold, for everyone), fo[s][q][r] = seat s's own floor of seat q
  // (the public events plus the steals s made or suffered, whose card s saw). lb above stays the human's view (the picker) exactly as before.
  _aiFl() {
    const t = this._aiTrk(), n = this.players.length;
    if (!t.fp || t.fp.length !== n) t.fp = this.players.map(() => makeEmptyResources());
    if (!t.fo || t.fo.length !== n) t.fo = this.players.map(() => this.players.map(() => makeEmptyResources()));
    return t;
  }

  // The floors must hear every REAL event exactly once (a floor above the true hand is a wrong certainty). The bot host's probe (bots/probe.js)
  // plays a planner step on the live game and the tracker hears its events; the game is then restored and the action applied for real (a
  // second time: the estimate and lb skip some of those through __noTrk, not all: a bot-to-bot deal is noted as "ai" in the probe and as "api"
  // when applied), or the probe's result is adopted as the move itself. So during a probe the floors' notes wait (__flPend) and are kept only
  // when the probe is adopted (_aiFlProbeEnd); outside a probe every event is real and noted, whatever __noTrk says.
  _aiFlDo(fn) { if (this.__probing) (this.__flPend ||= []).push(fn); else fn(); }

  _aiFlProbeEnd(adopted) { const q = this.__flPend; this.__flPend = null; if (adopted && q) q.forEach((fn) => fn()); }

  _aiFlNote(q, delta, sign) { const d = { ...delta }; this._aiFlDo(() => this._aiFlNote1(q, d, sign)); }

  _aiFlNote1(q, delta, sign) {
    const t = this._aiFl(), add = (f) => RESOURCES.forEach((r) => { if (delta[r]) f[r] = Math.max(0, f[r] + sign * delta[r]); });
    add(t.fp[q]); t.fo.forEach((o) => add(o[q]));
  }

  _aiFlSteal(v, th, res) { this._aiFlDo(() => this._aiFlSteal1(v, th, res)); }

  _aiFlSteal1(v, th, res) {
    const t = this._aiFl(), all = (f) => RESOURCES.forEach((r) => { f[r] = Math.max(0, f[r] - 1); });
    all(t.fp[v]);
    t.fo.forEach((o, s) => {
      if (res && RESOURCES.includes(res) && (s === v || s === th)) { o[v][res] = Math.max(0, o[v][res] - 1); o[th][res] += 1; } else all(o[v]);
    });
  }

  /** The public card tracker as a record (rec.trk, the worker's trk, snapshot): per seat the estimate, plus `fl` when any floor is known:
   *  { p: [public floor, RESOURCES order], o: [per observer seat: its floor, or null when it is the public one] }. Old records have no fl. */
  _aiTrkOut() {
    if (this._aiCardTrack?.players !== this.players) return null;
    const t = this._aiCardTrack, A = (f) => RESOURCES.map((r) => f[r]);
    return t.est.map((e, q) => {
      const o = { ...e };
      if (t.fp && t.fo) {
        const p = A(t.fp[q]), os = t.fo.map((x) => { const a = A(x[q]); return a.every((v, i) => v === p[i]) ? null : a; });
        if (p.some((v) => v) || os.some((a) => a)) o.fl = { p, o: os };
      }
      return o;
    });
  }

  /** Put a recorded tracker back (_aiTrkOut's format, or an old record: estimates only, every floor 0). null: no tracker. */
  _aiTrkLoad(trk) {
    if (!Array.isArray(trk) || trk.length !== this.players.length) { this._aiCardTrack = null; return; }
    const R = (a) => { const f = makeEmptyResources(); if (a) RESOURCES.forEach((r, i) => { f[r] = a[i] || 0; }); return f; };
    const est = trk.map(({ fl, ...e }) => e);
    const fp = trk.map((e) => R(e.fl?.p));
    const fo = this.players.map((_, s) => trk.map((e) => R(e.fl ? e.fl.o?.[s] || e.fl.p : null)));
    this._aiCardTrack = { players: this.players, est, fp, fo };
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
    if (player && this.players?.includes(player)) this._aiFlNote(player.id, delta, sign); // (the floors: every real event once, see _aiFlDo)
    if (this.__noTrk) return; // the bot host (bots/probe.js): the planner's probe has noted this move already
    if (!player || !this.players?.includes(player)) return;
    const e = this._aiTrk().est[player.id];
    RESOURCES.forEach((r) => { if (delta[r]) e[r] = Math.max(0, e[r] + sign * delta[r]); });
    this._aiLbNote(player, delta, sign);
  }

  _aiTrkSteal(victim, thief, res = null) {
    const humans = this.players.filter((p) => p.isHuman);
    this._aiLbSteal(victim, thief, !this.hotseat && humans.length === 1 && (humans[0] === victim || humans[0] === thief) ? res : null);
    if (this.players.includes(victim) && this.players.includes(thief)) this._aiFlSteal(victim.id, thief.id, res);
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
    const id = player.id, mono = (f) => { f.forEach((x, q) => { if (q !== id) x[resource] = 0; }); f[id][resource] += collected; };
    this._aiFlDo(() => { const t = this._aiFl(); mono(t.fp); t.fo.forEach(mono); });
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
    if (!parts) return this._nodeScoreFast(nodeId, player, incomeProfile);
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

  // speed: getNodeProductionScore without `parts` (the bots' own calls): the same score, the same additions in the same order, without the
  // analysis bookkeeping (put / term closures, the parts object). Keep in step with getNodeProductionScore.
  _nodeScoreFast(nodeId, player, incomeProfile) {
    const G = this.geometry, node = G.nodes[nodeId];
    const w = aiW(player);
    const kNum = w.num ?? 1, kVar = w.variety ?? 1, kScar = w.scarcity ?? 1, kPort = w.port ?? 1;
    if (node.structure != null) return Number.NEGATIVE_INFINITY;
    const nb = node.neighbors;
    for (let i = 0; i < nb.length; i++) if (G.nodes[nb[i]].structure != null) return Number.NEGATIVE_INFINITY;
    const strat = player.strategy?.placement || "medium";
    const adj = node.adjacentHexes;
    if (strat === "simple") {
      let score = 0;
      for (let i = 0; i < adj.length; i++) {
        const hex = G.hexes[adj[i]];
        if (hex.resource === "desert" || !hex.number) continue;
        score += (DICE_WEIGHT[hex.number] / 6) * kNum;
      }
      return score;
    }
    const income = incomeProfile || this.getResourceIncomeProfile(player);
    const resourceSeen = new Set();
    const here0 = makeEmptyResources();
    let score = 0;
    for (let i = 0; i < adj.length; i++) {
      const hex = G.hexes[adj[i]];
      if (hex.resource === "desert" || !hex.number) continue;
      const res = prodRes(hex, income);
      here0[res] += DICE_WEIGHT[hex.number] / 36;
      const scarcityWeight = 1 + Math.max(0, 1 - income[res] / 0.22) * 0.6 * kScar;
      score += (DICE_WEIGHT[hex.number] / 6) * scarcityWeight * kNum;
      resourceSeen.add(res);
    }
    score += resourceSeen.size * 0.42 * kVar;
    const ports = node.ports;
    if (ports.includes("any")) score += 0.4 * kPort;
    const port2 = ports.some((type) => type !== "any" && income[type] + here0[type] >= 0.12);
    if (port2) score += 0.4 * kPort;
    const rivals = new Set();
    const eids = node.edgeIds;
    for (let i = 0; i < eids.length; i++) { const o = G.edges[eids[i]].owner; if (o != null && o !== player.id) rivals.add(o); }
    score += rivals.size * 0.3;
    if (strat === "complex") {
      const boardW = this._aiBoardScarcity();
      const here = makeEmptyResources();
      for (let i = 0; i < adj.length; i++) {
        const hex = G.hexes[adj[i]];
        if (hex.resource === "desert" || !hex.number) continue;
        const res = prodRes(hex, income);
        here[res] += DICE_WEIGHT[hex.number] / 36;
        score += (DICE_WEIGHT[hex.number] / 6) * ((boardW[res] ?? 1) - 1) * kScar;
        if (income[res] < 0.05) score += 0.35 * kScar;
      }
      const has = (r) => income[r] + here[r] > 0.02;
      if (has("ore") && has("wheat") && (here.ore > 0 || here.wheat > 0)) score += 0.35;
      if (has("wood") && has("brick") && (here.wood > 0 || here.brick > 0)) score += 0.3;
      for (let i = 0; i < ports.length; i++) {
        const type = ports[i], v = (port2 ? 0.4 : 0.8) * kPort;
        if (type !== "any" && income[type] + here[type] >= 0.12) score += v;
      }
      for (let i = 0; i < adj.length; i++) {
        const hex = G.hexes[adj[i]];
        if (hex.number === 6 || hex.number === 8) { const m = 0.1 * DICE_WEIGHT[hex.number] / 5; score -= m; }
      }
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
      if (this.rules.setupFilter && !this.canBuildSettlement(player, node.id, true)) return; // Seafarers: set-up on the main island only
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
    const tie = BASIS.spotTie === "kinds" && this._aiStrat(player).placement === "simple"; // w55 BASIS: the basic placement breaks a tie on dots by more kinds of resource
    this._aiSetupCandidates(player).forEach(({ id, score }) => {
      if (score > bestScore + (tie ? 1e-9 : 0) || (tie && score >= bestScore - 1e-9 && this._rulesKinds(id) > this._rulesKinds(bestNodeId))) {
        bestScore = Math.max(score, bestScore);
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
    // speed (same result): one breadth-first search for every target (see _pathLens) instead of one per target; the income profile once
    const lens = this._pathLens(player);
    const prof = (player.strategy?.placement || "medium") === "simple" ? null : this.getResourceIncomeProfile(player);
    this.geometry.nodes.forEach((node) => {
      if (node.structure != null) return;
      if (node.neighbors.some((neighborId) => this.geometry.nodes[neighborId].structure != null)) return;
      const plen = node.owner == null && lens ? lens[node.id] : ((p) => (p ? p.length : -1))(this.pathToNode(player, node.id));
      if (plen <= 0) return;
      const path = { length: plen };
      // Complex: also consider ports we don't have
      let portBonus = 0;
      if (strat === "complex" && node.ports.length > 0 && (player.strategy?.placement || "medium") === "simple") { // v0.87: once (see _aiPlan)
        const income = this.getResourceIncomeProfile(player);
        node.ports.forEach(type => {
          if (type !== "any" && income[type] >= 0.12) portBonus += 0.8 * (w.port ?? 1);
          else if (type === "any") portBonus += 0.3 * (w.port ?? 1);
        });
      }
      const score = this.getNodeProductionScore(node.id, player, prof) + portBonus - path.length * pathPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestNode = node.id;
      }
    });
    return bestNode;
  }

  /** pathToNode's answer length for EVERY unowned target at once (-1: no path; null: no network). pathToNode's search does not depend on
   *  the target until the target is taken from the queue (its special case only lets a rival-owned target in), and a node's new-edge list
   *  is fixed when it is first queued: so one full run of the same search, in the same order, gives each unowned node's list. */
  _pathLens(player) {
    const startNodes = this.getRoadNetworkNodes(player);
    if (!startNodes.length) return null;
    const G = this.geometry, len = new Int32Array(G.nodes.length).fill(-1);
    const visited = new Set(startNodes);
    const qn = startNodes.slice(), ql = startNodes.map(() => 0);
    for (let h = 0; h < qn.length; h++) {
      const u = qn[h], lu = ql[h];
      if (len[u] < 0) len[u] = lu;
      for (const edgeId of G.nodes[u].edgeIds) {
        const edge = G.edges[edgeId];
        if (edge.owner != null && edge.owner !== player.id) continue;
        if (this.rules.roadBlocked(this, edge, edgeId)) continue; // Seafarers: roads on land and coast only
        const next = edge.nodes[0] === u ? edge.nodes[1] : edge.nodes[0];
        if (visited.has(next)) continue;
        const nextNode = G.nodes[next];
        if (nextNode.owner != null && nextNode.owner !== player.id) continue;
        visited.add(next);
        qn.push(next); ql.push(edge.owner == null ? lu + 1 : lu);
      }
    }
    return len;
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
        if (this.rules.roadBlocked(this, edge, edgeId)) continue; // Seafarers: roads on land and coast only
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
    const route = this.rules.routeLength(this, player); // Seafarers: the longest trade route, roads + ships
    if (route != null) return route;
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

  // ── Rules: state, settings, bank and supply, dice and production, robber, builds, development cards, trades, scoring, the turn and its loop ──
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
    if (type === "ship") return this.rules.shipsLeft(this, player);
    const used = type === "road" ? player.roads.size : type === "settlement" ? player.settlements.size : player.cities.size;
    return PIECE_LIMITS[type] - used;
  }

  /** v0.93: the discard limit in play (Rush: at least 9). */
  _discardLimit() { return discardLimitFor(this.settings); }

  isRush() {
    return this.settings?.mode === "rush";
  }

  get winPoints() {
    return winPointsOf(this.variant ?? this.settings, this.settings); // the variant's target (Seafarers: fixed 14; the others: settings.winPoints)
  }

  // Per-bot strategy + personality label derived from the new-game settings
  _strategiesFromSettings() {
    rulePresets();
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
      const raw = this.envHost().local.getItem(this.LAST_SETTINGS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }

  static saveLastSettings(settings) {
    try { this.envHost().local.setItem(this.LAST_SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
  }

  /** Emit a game event (src/core/events.js): the log line, the sound, the animations and the card tracker are subscribers of it. */
  emit(ev) { return this.events.emit(ev); }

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
    this.rules.afterProduce(this, goldOwed, gainByPlayer); // Seafarers: gold fields, after the normal cards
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
    // Seafarers: the robber stays on land, the pirate at sea (sea.thief picks one, null = either)
    const own = this.rules.thiefHexes(this, mover);
    if (own != null) return own;
    const others = this.geometry.hexes.filter((h) => h.id !== this.robberHexId);
    if (!this.settings.friendlyRobber) return others;
    const strict = others.filter((h) => !this._hexTouchesProtected(h, mover));
    return strict.length ? strict : others;
  }

  _robberHexAllowed(hexId, mover) {
    return this.rules.thiefAllowed(this, hexId, mover) ?? this._legalRobberHexes(mover).some((h) => h.id === hexId); // Seafarers: judged per piece
  }

  // Players the mover may steal from on a hex
  _stealVictims(hexId, mover) {
    const own = this.rules.victims(this, hexId, mover); // Seafarers' pirate: ship owners
    if (own != null) return own;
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
      this.rules.onThiefPrompt(this); // Seafarers: robber or pirate, chosen in the dock or by the tapped hex
      this.emit({ type: "note", key: this.rules.thiefNote });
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
    if (this.rules.ownsThiefPick(this)) return this.rules.chooseThief(this, currentPlayer); // Seafarers: robber or pirate
    if (BASIS.robber === "leader" ? isRulesBot(currentPlayer) || this._aiStrat(currentPlayer).awareness === "none" : false) return this._rulesRobber(currentPlayer).pick?.id ?? this.robberHexId; // v0.87 Simple: the leader's best tile (w55 BASIS.robber: the basic rule of both basic bots)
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
    const pirate = this.rules.placeThief(this, targetHexId); // Seafarers: a sea hex takes the pirate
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

  stealFromVictim(currentPlayer, victimId) {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    this._doSteal(currentPlayer, victimId);
  }

  /** Swap cards between two players (a gives aGives, b gives bGives). */
  _resStr(hand) { return resourceString(hand); } // the log wording of a hand ("1 Lumber, 2 Ore"), for the Action API's deal lines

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

  // Would this bot accept: it receives `theyGive`, hands over `theyWant`, from `proposer`?
  // Rules (balanced/aggressive only): never help a public leader near the win; cards received must be
  // >= cards given, except a 2-for-1 that completes a build right now and beats the bank; and the
  // trade must clearly improve its own plan (best build value per expected turn).
  aiEvaluateTrade(aiPlayer, theyGive, theyWant, proposer = this.currentPlayer) {
    return this._aiTradeVerdict(aiPlayer, theyGive, theyWant, proposer).ok;
  }

  // The bot's verdict on a deal: { ok, why, code, before, after } (plan scores before / after the swap). w56: `code` is a short machine reason
  // (noDeals noCards same empty leader ahead noPlan lopsided notWorth small | good); it never changes `ok` (see _aiTradeWhy for what is SHOWN).
  _aiTradeVerdict(aiPlayer, theyGive, theyWant, proposer = this.currentPlayer) {
    const no = (code, why, extra = {}) => ({ ok: false, why, code, ...extra });
    if (isRulesBot(aiPlayer)) return this._rulesTradeVerdict(aiPlayer, theyGive, theyWant); // v0.87 Simple
    const strat = this._aiStrat(aiPlayer);
    if (strat.trading === "none" || strat.trading === "conservative") return no("noDeals", "doesn't deal with players");
    if (RESOURCES.some((r) => aiPlayer.resources[r] < (theyWant[r] || 0))) return no("noCards", "doesn't have the cards");
    if (RESOURCES.some((r) => (theyWant[r] || 0) > 0 && (theyGive[r] || 0) > 0)) return no("same", "same card both ways");
    const given = sumResources(theyWant);
    const got = sumResources(theyGive);
    if (!given || !got) return no("empty", "empty deal");
    if (proposer && proposer.id !== aiPlayer.id && this._aiHelpsLeader(proposer)) return no("leader", "won't help the leader");
    // Advanced awareness: no deals with anyone clearly ahead of it
    if (strat.awareness === "advanced" && proposer && proposer.id !== aiPlayer.id
      && proposer.publicVictoryPoints >= aiPlayer.publicVictoryPoints + 2) return no("ahead", "proposer is ahead");

    const plan = this._aiPlan(aiPlayer);
    if (!plan.goals.length) return no("noPlan", "nothing to build");
    const after = copyResources(aiPlayer.resources);
    RESOURCES.forEach((r) => { after[r] += (theyGive[r] || 0) - (theyWant[r] || 0); });
    if (got < given) {
      if (given - got > 1) return no("lopsided", "too lopsided");
      const completes = plan.goals.some((g) => !hasResources(aiPlayer.resources, this._aiStepCost(g))
        && hasResources(after, this._aiStepCost(g)));
      const cheapestRate = Math.min(...RESOURCES.filter((r) => theyWant[r] > 0).map((r) => (plan.rates ? plan.rates[r] : 4)));
      if (!completes || given >= cheapestRate) return no("notWorth", "not worth more cards");
    }
    const before = this._aiBestScore(plan, aiPlayer.resources);
    const afterScore = this._aiBestScore(plan, after);
    const margin = (strat.trading === "aggressive" ? 0.03 : 0.08) * (strat.w?.margin ?? 1);
    const ok = afterScore > before * (1 + margin) + 1e-6;
    return { ok, why: ok ? "brings its plan closer" : "gain too small", code: ok ? "good" : "small", before, after: afterScore };
  }

  /**
   * w56 Why a bot said no to YOUR offer, as one GUARDED line key (null when it says yes): never more than the table can know.
   *   noDeals   its trading style never deals with players (the bot's level is public)
   *   ahead     you lead / are too close to the win (public points only; checked first, so it never hints that the bot holds the card)
   *   noUse     what you give does nothing for it: even as a gift your cards would not lift its plan (independent of what it holds)
   *   spare     "can't spare that": it lacks the card OR needs it (one line for both; never says which)
   *   notEnough it has the card and would part with it, but not for this little; shown only when the public card tracker already
   *             proves it holds the asked cards, else it folds into `spare`
   *   notNow    anything else (no plan, an impossible deal): the generic line
   * Pure: reads the verdict and the same plan the verdict reads; decisions are never touched.
   */
  _aiTradeWhy(bot, theyGive, theyWant, proposer = this.currentPlayer) {
    const v = this._aiTradeVerdict(bot, theyGive, theyWant, proposer);
    if (v.ok) return null;
    if (v.code === "noDeals") return "noDeals";
    if (v.code === "same" || v.code === "empty") return "notNow";
    const hand = bot.resources, gift = copyResources(hand), after = copyResources(hand);
    RESOURCES.forEach((r) => { gift[r] += theyGive[r] || 0; after[r] += (theyGive[r] || 0) - (theyWant[r] || 0); });
    let helps, hurts;
    if (isRulesBot(bot)) {
      const before = this._rulesCanBuild(bot, hand);
      helps = this._rulesCanBuild(bot, gift).some((k) => !before.includes(k));
      hurts = helps; // it would build with your cards, but not without the card you ask: it needs it
    } else {
      const strat = this._aiStrat(bot);
      if (proposer && proposer.id !== bot.id && (this._aiHelpsLeader(proposer)
        || (strat.awareness === "advanced" && proposer.publicVictoryPoints >= bot.publicVictoryPoints + 2))) return "ahead";
      const plan = this._aiPlan(bot);
      if (!plan.goals.length) return "notNow";
      const s0 = this._aiBestScore(plan, hand), margin = (strat.trading === "aggressive" ? 0.03 : 0.08) * (strat.w?.margin ?? 1);
      helps = this._aiBestScore(plan, gift) > s0 * (1 + margin) + 1e-6;
      hurts = !RESOURCES.some((r) => hand[r] < (theyWant[r] || 0)) && this._aiBestScore(plan, after) < s0 - 1e-9;
    }
    if (!helps) return "noUse";
    if (v.code === "noCards" || hurts) return "spare";
    const known = this._publicHand(bot).known;
    return RESOURCES.every((r) => known[r] >= (theyWant[r] || 0)) ? "notEnough" : "spare";
  }

  // w55 Expert trading: the deals worth offering, best first. Every 1-for-1 of a card in hand for another, plus a 2-for-1 that finishes
  // the next step of one of its two best builds right now when the bank or harbour asks 3 or more for that card; each is scored by
  // what the hand is worth to the plan afterwards (best build value per expected turn, bank and harbour rates included) and kept when
  // that rises by the deal margin (8%, the Lab's "Deal pickiness"). -> [{ offer, request, gain }]
  _aiExpertOffers(me, plan) {
    const hand = me.resources, v0 = this._aiBestScore(plan, hand), thr = 0.08 * (plan.strat.w?.margin ?? 1), out = [];
    const tops = plan.goals.slice(0, 2).map((g) => this._aiStepCost(g)).filter((c) => !hasResources(hand, c));
    RESOURCES.forEach((give) => {
      RESOURCES.forEach((want) => {
        if (want === give) return;
        for (const n of [1, 2]) {
          if (hand[give] < n) break;
          const after = copyResources(hand);
          after[give] -= n; after[want] += 1;
          if (n === 2 && ((plan.rates?.[give] ?? 4) <= 2 || !tops.some((c) => hasResources(after, c)))) break;
          const v = this._aiBestScore(plan, after);
          if (!(v > v0 * (1 + thr) + 1e-9)) continue;
          const offer = makeEmptyResources(), request = makeEmptyResources();
          offer[give] = n; request[want] = 1;
          out.push({ offer, request, gain: v / (v0 || 1e-9) - 1 });
        }
      });
    });
    return out.sort((a, b) => b.gain - a.gain);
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
    // w55 Expert: its own list (_aiExpertOffers), any card for any card, ranked by the gain to the whole plan
    const gen = strat === "expert" ? this._aiExpertOffers(aiPlayer, plan) : null;
    if (!gen && (!needs.length || !surplus.length)) return null;
    const offers = gen || [];
    if (!gen) {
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
    }
    const maxOffers = strat === "aggressive" || strat === "expert" ? 6 : 2;
    const partners = this.players.filter((p) => p.id !== aiPlayer.id && !this._aiHelpsLeader(p))
      .sort((a, b) => a.publicVictoryPoints - b.publicVictoryPoints);
    for (const { offer, request } of offers.slice(0, maxOffers)) {
      const after = copyResources(hand);
      RESOURCES.forEach((r) => { after[r] += request[r] - offer[r]; });
      const eta = this._aiEta(cost, after, plan.incTurn, plan.rates);
      const entry = log ? { give: offer, get: request, goal: goal.label, eta0: goal.eta, eta, answers: [] } : null;
      if (entry) log.offers.push(entry);
      if (!gen && eta > goal.eta - (strat === "aggressive" ? 0.1 : 0.25)) { if (entry) entry.skip = true; continue; }
      const wanted = RESOURCES.find((r) => request[r] > 0);
      const gives = sumResources(offer);
      for (const other of partners) {
        if (gives > 1 && gen && other.publicVictoryPoints > aiPlayer.publicVictoryPoints) continue; // Expert: a 2-for-1 only to a player not ahead of it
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

  canBuildRoad(player, edgeId, options = {}) {
    const own = this.rules.roadRule(this, player, edgeId, options); // Seafarers: land and coast edges only
    if (own != null) return own;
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
    if (!this.rules.nodeAllowed(this, nodeId, setup)) return false; // Seafarers: land only; set-up on the main island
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
        this.freeRoadsRemaining = Math.min(2, this.piecesLeft(player, "road") + this.piecesLeft(player, "ship")); // roads or ships (none without ships)
        this.pendingAction = "road";
        this.emit({ type: "devPlayed", seat: player.id, card: "roadBuilding", interactive: true });
        this.render();
        return true; // Don't call recomputeScores yet, will be called after placement
      }
      let built = 0;
      for (let i = 0; i < 2; i += 1) {
        if (this.rules.freePieces) { // Seafarers: 2 roads, 2 ships or one of each (rulebook p. 5 §8)
          const pc = this.rules.aiFreePiece(this, player);
          if (!pc) break;
          if (pc.type === "ship" ? this.rules.placeShip(this, player, pc.id, { free: true }) : this.placeRoad(player, pc.id, { free: true })) { built += 1; this.emit({ type: "built", seat: player.id, piece: pc.type === "ship" ? "ship" : "road", at: pc.id, how: "free", i, log: false, sfx: false }); this.recomputeScores(); this.checkForWinner(player); if (this.winner) break; } // Longest Road is counted after each free road (as _commitBuild does for a person)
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
      const base = player.settlements.size + player.cities.size * 2 + player.devVictoryPoints + this.rules.bonusVP(this, player); // Seafarers: +2 per new island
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
    this.rules.onTurnStart(this); // Seafarers: ship move + "built this turn" reset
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
    const sr = this._speedSlider();
    const min = Number(sr?.min ?? 0), max = Number(sr?.max ?? 100);
    const v = Number(sr?.value);
    const t = Number.isFinite(v) && max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0.93;
    const [slow, fast] = kind === "autoplay" ? [3000, 500] : [2300, 280];
    return Math.round(slow - t * (slow - fast));
  }

  /** v1.99: the bot speed slider is on Fast / "Snel" (a bot move every 450 ms or quicker): the waits around a bot turn shrink (not at Normal and slower). */
  _botsFast() { return this.botStepMs() <= 450; }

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

  // ── A new game, the set-up queue, the event bus and the journal ──
  /** The variant of a new or restored game and its rule modules (V2): `this.variant` is the descriptor of settings.board (src/sim/rules/variants.js);
   *  where it has ships the Seafarers module is `this.sea` (saved: its saved state), with the Seafarers bots installed (once). */
  _seaNew(saved = null) {
    const V = (this.variant = variantOf(this.settings));
    if (V.caps.ships) installSeaAI(Seafarers);
    this.sea = V.caps.ships ? new Seafarers(this, saved) : null;
    this.rules = rulesFor(V); // the hooks the rules below call (src/sim/rules/modules.js)
    this._uiVariant(V);
  }

  resetGame() {
    this._api?.reset(); // the API's action log and open offer belong to the game that ended
    this._cancelPendingWork();
    this.removeGameOverOverlay();
    this.clearStorage();
    this._seaNew(); // the variant and its rule modules (game.sea: null unless the board has ships)
    // The board comes from the package's one dealer (src/sim/rules/boards.js makeBoard), drawing from the game's own stream (Math.random, in
    // the same order as before: shape seed, tiles, ports). 5–6 players: the 30-hex island, 24 cards of each resource, 34 development cards.
    // A random shape / Random Seafarers gets a new land every game (seeded; the save keeps the seed and the layout); _seaSeedOverride: tests pick it.
    const V = assertVariant(this.variant.id, this.settings.numBots + 1); // an unsupported seat count is refused here, not dealt
    const randsea = V.caps.ships && V.caps.randomShape; // Random Seafarers: a seeded archipelago (tests may pick the seed)
    const B = makeBoard({ kind: V.board.kind, rng: Math.random, players: this.settings.numBots + 1, map: this.settings.map,
      mapSeed: randsea ? this._seaSeedOverride ?? null : null, width: this.boardWidth, height: this.boardHeight });
    if (randsea) this._seaSeedOverride = null;
    this.bigBoard = B.big;
    this.mapShape = B.shape; this.mapSeed = B.mapSeed;
    this.geometry = B.geometry;
    this.robberHexId = B.robber;
    this.rules.dealt(this, B, randsea); // Seafarers: the pirate's sea hex
    this.ports = B.ports;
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
    this._uiLook(this.settings.look); // v1.99.3: the characters at this table (colours, portraits, names)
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
    this._uiPanelsReset(); // the victim, proposal-result and incoming-trade panels of the old game
    this.pendingIncomingTrade = null;
    this.tradeOffer = makeEmptyResources();
    this.tradeRequest = makeEmptyResources();
    this.hideTradePanel();
    this.currentTurnPlayedDevCard = false;
    this.longestRoadHolder = null;
    this.largestArmyHolder = null;
    this.fitView();
    this._uiBoardResync();
    this._applyThemeToPlayers();
    this.hoverHexId = null;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.hoverTooltip = "";
    this._uiCursor("grab");

    this._stReset(); // the end-of-game statistics log (src/stats.js)
    this._masterBusy = null; this._rushMasterBusy = null;
    this._masterWarm(); // v0.90: load the Master's worker before its first decision
    this.initialPlacement();
    this.recomputeScores();
    this.emit({ type: "gameStarted", sea: !!this.sea, rush: this.isRush(), winPoints: this.winPoints });
    this.render();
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
      this.rules.onTurnStart(this); // Seafarers: set-up ships may move from the first turn on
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
        this.rules.onSetupRoad(this); // Seafarers: road or ship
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
      if (this.rules.freePieces) { // Seafarers: a road, or a ship from a coastal settlement
        const pc = this.rules.aiSetupPiece(this, player, nodeId);
        if (pc?.type === "ship") { this.rules.placeShip(this, player, pc.id, { free: true, setupNode: nodeId }); piece = "ship"; }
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
            if (this.players[e.seat] && this.players[e.partner]) {
              this._aiFlNote(e.seat, e.gave, -1); this._aiFlNote(e.seat, e.got, 1); this._aiFlNote(e.partner, e.got, -1); this._aiFlNote(e.partner, e.gave, 1);
            }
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
    this._installPresentation();
  }

  /** (Re)attach the journal: one line of English per event that has one (the display translates it). A headless engine detaches it; a harness that wants the text attaches it again. */
  attachLog() {
    this.events.on("log", (e) => {
      const text = eventText(e, this);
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
    this._uiLogAdded(text); // v1.91: a build, a big payout, a robbery or a 7 makes that portrait react
    if (this.logEntries.length > this.maxLogEntries) {
      this.logEntries = this.logEntries.slice(-this.maxLogEntries);
    }
    if (this.shouldToast(text)) this.pushToast(text);
  }

  // ── The saved game: serialize, save (coalesced), load ──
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
      sea: this.rules.toJSON(this), // Seafarers: pirate, bonuses, moves, gold picks
      shipEdges: this.rules.shipEdges(this),
      players: this.players.map(p => ({
        isHuman: !!p.isHuman, // pass & play: who is a person
        name: p.name,
        resources: { ...p.resources },
        roads: [...p.roads],
        ...this.rules.playerJSON(this, p),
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
    const K = this.constructor.STORAGE_KEY;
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

  clearStorage() {
    if (this._saveTimer) { this.host.clearTimeout(this._saveTimer); this._saveTimer = null; }
    this._lastSavedJson = null;
    try { this.host.local.removeItem(this.constructor.STORAGE_KEY); } catch (_) {}
  }

  /** Restore the saved game; `state` (a serializeState() object) restores that instead (AI Lab: watching quick games). */
  loadFromStorage(state = null) {
    let raw;
    if (!state) try { raw = this.host.local.getItem(this.constructor.STORAGE_KEY); } catch (_) { return false; }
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
    this.bigBoard = data.hexes?.length === 30 && !layoutOf(this.settings, this.mapShape).hexes; // no variant layout: the classic (or 5-6) island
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
    this._uiLook(this.settings.look); // v1.99.3: the saved game's own characters (a save from before has none: the defaults)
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
    this._uiBoardResync();
    this._applyThemeToPlayers();
    this.hoverHexId = null;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.hoverTooltip = "";
    this._uiCursor("grab");

    this.emit({ type: "note", key: "sessionRestored" });
    this.render();
    this._uiResumed();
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

  // ── Rush: the clock, the rolls, the 7 pause, the bots' ticks and their offers to you ──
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
    this.rules.onRushInterval(this); // Seafarers: one ship move each again; an unpicked gold choice is made for you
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
    this._uiCursor("grab");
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
        this._uiVictimPanelHide();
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
        this._uiCursor("grab");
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

  // ── The engine's doors: set-up / build / robber commits, discards and card picks, the card swap of a trade ──
  /** v1.99.3 the hex list of a map board (Lake, Isthmus, Random shape) or null. */
  _mapBoard() { return mapLayout(this.settings?.board, this.mapShape); }

  /** The board's geometry from its layout: the Seafarers scenario, a map board's shape, the 5-6 player island or the classic 19 hexes. */
  _newGeometry() {
    const L = layoutOf(this.settings, this.mapShape); // the variant's layout (src/sim/rules/variants.js)
    return createBoardGeometry(this.boardWidth, this.boardHeight, L.hexes, this.bigBoard, L.shaped);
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
      this.rules.onSetupRoad(this); // Seafarers: road or ship
      const logLen = this.logEntries.length;
      this.emit({ type: "note", key: "placeRoad" });
      // Undo stays offered until the road is placed (no time limit)
      this._setUndo({ kind: "setup", id: cb.id, pid: player.id, icon: "settlement", label: "Settlement placed", noun: "", logLen, ev }, 0);
      this.render();
      return;
    }
    if ((cb.type === "road" || cb.type === "ship") && this.setupAction === "road") {
      const placed = cb.type === "ship" ? this.rules.placeShip(this, player, cb.id, { free: true, setupNode: this.lastSetupNodeId })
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

  _robberInProgress() {
    return this.robberBusy || this.pendingAction === "robber" || !!this.pendingDiscard || this.robberVictimOptions?.length > 0;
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
      if (this.rules.placeShip(this, player, cb.id, { free: isFree })) {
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
        isle = this.rules.onSettlement(this, player, cb.id); // Seafarers: +2 for a new island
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
    else { this.pendingAction = null; this._uiCursor("grab"); }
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
    const pirate = this.rules.placeThief(this, hexId); // Seafarers: a sea hex takes the pirate
    this.rules.onThiefPlaced(this);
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

  // A player trade is only valid on the proposer's own main phase, in the same turn it was
  // proposed, with nothing blocking and both sides still holding the cards.
  _playerTradeStillValid(proposer, turnSerial, partner, proposerGives, partnerGives) {
    return !this.winner && this.phase === "main" && this.currentPlayer === proposer
      && this.turnSerial === turnSerial && !this._robberInProgress()
      && hasResources(proposer.resources, proposerGives) && hasResources(partner.resources, partnerGives);
  }

  _swapCards(a, aGives, b, bGives) {
    if (this.undoState && this._undoAlways()) this._undoBarrier(); // Undo always: from here on nothing before can be taken back
    RESOURCES.forEach((r) => {
      a.resources[r] += (bGives[r] || 0) - (aGives[r] || 0);
      b.resources[r] += (aGives[r] || 0) - (bGives[r] || 0);
    });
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
    this._uiDiscardPanelHide();
    this.sfx.click();
    this.render();
    resolve();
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

  /** Preselected victim for a robber tile: the one with most points, then most cards. */
  _defaultRobberVictim(hexId, mover) {
    const v = this._stealVictims(hexId, mover);
    if (!v.length) return null;
    const key = (id) => this.displayVictoryPoints(this.players[id]) * 100 + sumResources(this.players[id].resources);
    return v.slice().sort((a, b) => key(b) - key(a))[0];
  }

  // ── presentation-free helpers the core's flows call (dice, log grammar, undo, robber timer) ──
  animateDiceRoll(callback, rollerPlayer = null) {
    callback = this._guard(callback);
    const result = this.rollDice();
    this.diceResult = result;
    this.sfx.diceRoll();
    const ms = this.fx ? this.fx.diceRoll(result.d1, result.d2) : 600;
    this.host.setTimeout(() => callback(), ms);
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

  showVictimPanel(currentPlayer, victimIds) {
    // The choice is made in the dock tray (portraits); robberVictimOptions drives it
    this.render();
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

  // ── Confirm builds (v1.20) ──────────────────────────────────────────
  /** "always" (tap picks the spot, Confirm builds) | "unsure" (picks only close calls) | "never" (builds at once, Undo). */
  _confirmLevel() {
    return this.confirmMode || "unsure"; // nothing stored: When unsure (also on touch)
  }

  /** v2.01 Settings > Game > Undo: 8 seconds (the default) or Always. Always = every placement of this turn can be taken back, last first,
   *  until something happens that shows hidden or random information or involves another player (see _undoBarrier). Not in Rush (bots and
   *  the clock act at the same time) and not in a 5-6 player build window; there the 8 seconds stay. */
  _undoAlways() { return this.undoMode === "always" && !this.rush && !this.sbp; }

  /** Benign UI moves (opening the Build tray, picking a piece): the 8 s Undo goes, an Undo-always stack stays. */
  _keepUndo() { if (!this._undoAlways()) this._dropUndo(); }

  /** Something that shows hidden or random information, or involves another player (roll, card bought or played, steal, trade, discard, End turn):
   *  nothing before it can be taken back any more. Only acts in Undo always (the 8 s Undo keeps its old call sites). */
  _undoBarrier() { if (this.undoState || this.undoStack?.length) this._dropUndo(); }

  /** Offer to take back the last placement (ms = 0: until something else happens). */
  _setUndo(u, ms = UNDO_MS) {
    if (this._undoTimer) { this.host.clearTimeout(this._undoTimer); this._timers.delete(this._undoTimer); this._undoTimer = null; }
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
    if (this._undoTimer) { this.host.clearTimeout(this._undoTimer); this._timers?.delete(this._undoTimer); this._undoTimer = null; }
    if (this.undoStack?.length) this.undoStack = [];
    if (!this.undoState) return;
    this.undoState = null;
    this._renderUndo();
    this.requestBoardDraw?.();
  }

  _cancelRobberTimer() {
    if (!this._robberTimer) return;
    this.host.clearTimeout(this._robberTimer);
    this._timers?.delete(this._robberTimer);
    this._robberTimer = null;
  }

  // ── Confirm builds: the old boolean ──
  /** The old boolean: true only when "Always" was chosen on purpose (robber / Year of Plenty keep their own quick flow otherwise). */
  get confirmPlacements() { return this.confirmMode === "always"; }

  set confirmPlacements(on) { this.confirmMode = on ? "always" : "unsure"; }

  // <<rules: next group>>

  /** The static helpers' host (no instance yet: the saved settings are read before the game is built). */
  static envHost() {
    if (!this.host) this.host = headlessHost();
    return this.host;
  }
}
