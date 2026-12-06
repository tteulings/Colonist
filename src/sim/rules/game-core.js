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

  /** The static helpers' host (no instance yet: the saved settings are read before the game is built). */
  static envHost() {
    if (!this.host) this.host = headlessHost();
    return this.host;
  }
}
