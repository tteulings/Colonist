// The base-game rules engine, DOM-free (single-version plan, lane R). `GameCore` holds the rules of a game of Colonist: state, setup queue,
// rolls and production, builds, trades, robber, development cards, scoring, winner, the turn loop and the legacy bots' planning. The page's
// game (`src/game.js`, `class ColonistFullGame extends GameCore`) adds the screen: board drawing, panels, input, sound, animation.
//
// Two seams keep the rules free of the browser:
//  1. `this.host`: the environment services the rules need (timers, a frame callback, "is the tab hidden", local / session storage). The page
//     passes `browserHost()` of src/game.js (the window / document / localStorage of the page, looked up at call time); a worker or Node gets
//     `headlessHost()` below (the global timers, no frames, in-memory storage), which is what the Proxy DOM of src/master/dom.js answered.
//  2. Presentation hooks: every place where a rule used to touch the screen calls a method instead (`render()`, `_softRender()`, `_ui*()`, ...).
//     GameCore defines each as a no-op; the page's class overrides it with the drawing code. A rule never reads the DOM back, so a game without
//     a screen plays exactly the same moves (and draws the same Math.random numbers, in the same order) as one with a screen.
//
// Variants (Seafarers, the 5-6 player table, the daily puzzle, Rush) reach the rules through their own hooks: `this.sea` (the Seafarers rules
// object, null on a classic board), the Sbp mixin (src/six.js), `this.daily`, `this.rush`. The list of those hook points is in src/sim/README.md
// ("rules-core").

import { RESOURCES, COSTS_SEA as COSTS, PIECE_LIMITS_SEA as PIECE_LIMITS, BANK_SIZE, DICE_WAYS as DICE_WEIGHT, DEV_CARD_TYPES, DEV_DECK, deckList } from "../core/constants.js"; // (COSTS / PIECE_LIMITS carry the Seafarers ship: it is only looked up when this.sea)
import { hasResources, sumResources } from "../core/state.js"; // (the same two helpers the page's game.js had its own copies of)
import { presetStrategies, presetInfo } from "../bots/registry.js";
import { isRulesBot } from "../bots/ai-rules.js";
import { isMapBoard, isSeaBoard } from "./maps.js";
import { bigAxialHexes, BIG_CENTER_SHIFT } from "../../six.js"; // the 5-6 player island (src/six.js; outside the package until the variant work moves it)
import { RES_EN as RESOURCE_LABEL } from "../../resources.js"; // the English card names of the log lines (pure data)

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

const SQRT3 = Math.sqrt(3);

const BOARD_RADIUS = 2;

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
export function createBoardGeometry(canvasWidth, canvasHeight, layout = null, big = false, shaped = false) {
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
export function assignTiles(geometry, mapMode = "random") {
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

export function assignPorts(geometry) {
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

export { shuffle as shuffled }; // (named apart from the Monte Carlo's in-place shuffle of mc/determinize.js)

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

export class GameCore {
  /** The host the class's static helpers use (saved settings); the page sets its browser host here. */
  static host = null;

  constructor(host = null) {
    this.host = host || new.target.host || headlessHost();
  }

  // ── Presentation hooks: where a rule used to touch the screen. Nothing to show without one; the page's class (src/game.js) draws. ──
  /** A game's pending work was cancelled (panels and overlays of the old game go). */
  _uiDropPending() {}
  /** endTurn(): last turn's trade hint / proposal result go. */
  _uiTurnEnded() {}
  /** Watch-bots-play started (true) / stopped (false). */
  _uiAutoplay(on) {}
  /** A Rush game started. */
  _uiRushStarted() {}
  /** A Rush roll was made (the total). */
  _uiRushRolled(total) {}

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

  // <<rules: next group>>

  /** The static helpers' host (no instance yet: the saved settings are read before the game is built). */
  static envHost() {
    if (!this.host) this.host = headlessHost();
    return this.host;
  }
}
