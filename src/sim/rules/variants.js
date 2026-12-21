// Variants: one descriptor per board choice of the game (V0). Pure data plus small pure functions; no DOM, no randomness.
//
// A variant is what settings.board names ("island", "lake", "isthmus", "shape", "seafarers", "randsea"). Its descriptor says everything the
// rules, the bots and the win chance need to know about it, so code asks the descriptor instead of testing board ids:
//   family     "classic" | "maps" | "seafarers" | "double" (the Big board: two base sets on one table, ./double-board.js) | "fog" (w81: an island
//              explored under the fog, ./fog-board.js and ./fog.js; caps.fog)
//   players    [min, max] seats the rules support (the 5-6 player island is the classic variant with a seat-count layout, see layoutFor)
//   board      { kind } the makeBoard kind (./boards.js)
//   caps       capabilities: pieces, thieves, ships, gold, islands, fog, harbors, beginnerLayout, randomShape, shipMove, setupOn
//   winPoints  { def, edit } the target; edit = [lo, hi] when the player may set it, null when the variant fixes it (Seafarers: 14)
//   terms      the word set the texts use ("classic" | "sea")
//   scenario   the fixed Seafarers scenario, or null
//   bank, devDeck, limits  (optional) the variant's own bank size per resource, development deck and piece limits; absent = the base game's
//              (the 5-6 player table's 24 / 34 follow the seat count, not the variant: GameCore.bigBoard)
//   rush       false when the variant is Classic only (none today; the Big board plays Rush too since w66)
// Unsupported combinations (an unknown board, a seat count outside `players`, e.g. Seafarers for 5-6) are refused by checkVariant / assertVariant,
// never silently clamped. normalizeSettings (./game-core.js) still clamps what a person picked on the settings screen into the supported range.
//
// The old predicates (src/maps.js isSeaBoard / isMapBoard / mapName / MAP_MAX_BOTS, src/sim/core/constants.js costsFor / limitsFor, the
// Seafarers boardKind label) give the same answers as the ones derived here; tests/variants2040.mjs checks that for every board id.
import { COSTS, COSTS_SEA, PIECE_LIMITS, PIECE_LIMITS_SEA } from "../core/constants.js";
import { BOARD_KINDS } from "./boards.js";
import { WIN_POINTS as SEA_WIN_POINTS } from "./seafarers/scenario.js";
import { SEA_STYLES, SEA_STYLE_NAME, SEA_STYLE_NL } from "./seafarers/randsea.js";
import { BIG_MIN_PLAYERS } from "./six-board.js";
import { doubleAxialHexes, DOUBLE_WIN_POINTS, DOUBLE_BANK_SIZE, DOUBLE_DEV_DECK, DOUBLE_LIMITS } from "./double-board.js";
import { fogAxialHexes, FOG_WIN_POINTS, FOG_LIMITS } from "./fog-board.js";
import { mapLayout } from "./maps.js";
import { layoutHexes } from "./seafarers/scenario.js";
import { randSeaLayout } from "./seafarers/randsea.js";

const CLASSIC_CAPS = Object.freeze({
  pieces: Object.freeze(["road", "settlement", "city"]), thieves: Object.freeze(["robber"]), ships: false, gold: false, islands: false,
  fog: false, harbors: "classic", beginnerLayout: true, randomShape: false, shipMove: false, setupOn: "any",
});
const SEA_CAPS = Object.freeze({
  ...CLASSIC_CAPS, pieces: Object.freeze(["road", "ship", "settlement", "city"]), thieves: Object.freeze(["robber", "pirate"]), ships: true, gold: true,
  islands: true, harbors: "scenario", beginnerLayout: false, shipMove: true, setupOn: "main",
});
const EDIT_POINTS = Object.freeze({ def: 10, edit: Object.freeze([5, 15]) });
const SEA_POINTS = Object.freeze({ get def() { return SEA_WIN_POINTS; }, edit: null }); // fixed target (read when asked: see def below)

// board.kind and the Random Seafarers styles are read when asked, not at load: boards.js and randsea.js reach this registry through maps.js /
// constants.js (the old predicates are views of it), so a module that is loaded first must not find this file reading theirs.
const getter = (o, k, f) => Object.defineProperty(o, k, { enumerable: true, get: f });
const def = (v) => {
  const d = { scenario: null, styles: null, ...v, board: getter({}, "kind", () => BOARD_KINDS[v.id]), players: Object.freeze(v.players) };
  Object.freeze(d.board);
  if (typeof v.styles === "function") { let s = null; getter(d, "styles", () => (s ??= Object.freeze([...v.styles()]))); }
  if (v.lazy) { delete d.lazy; for (const [k, f] of Object.entries(v.lazy)) getter(d, k, f); } // read when asked (./double-board.js sits inside the same import cycle)
  return Object.freeze(d);
};

/** Every variant, in the order the game offers them. */
export const VARIANTS = Object.freeze({
  island: def({ id: "island", family: "classic", players: [2, 6], name: { en: "Island", nl: "Eiland" }, caps: CLASSIC_CAPS, winPoints: EDIT_POINTS, terms: "classic" }),
  lake: def({ id: "lake", family: "maps", players: [2, 4], name: { en: "Lake", nl: "Meer" }, caps: Object.freeze({ ...CLASSIC_CAPS, harbors: "map" }), winPoints: EDIT_POINTS, terms: "classic" }),
  isthmus: def({ id: "isthmus", family: "maps", players: [2, 4], name: { en: "Isthmus", nl: "Landengte" }, caps: Object.freeze({ ...CLASSIC_CAPS, harbors: "map" }), winPoints: EDIT_POINTS, terms: "classic" }),
  shape: def({ id: "shape", family: "maps", players: [2, 4], name: { en: "Random shape", nl: "Willekeurige vorm" }, caps: Object.freeze({ ...CLASSIC_CAPS, harbors: "map", randomShape: true }), winPoints: EDIT_POINTS, terms: "classic" }),
  seafarers: def({ id: "seafarers", family: "seafarers", players: [2, 4], name: { en: "Seafarers", nl: "Zeevaarders" }, caps: SEA_CAPS, winPoints: SEA_POINTS, terms: "sea", scenario: "newShores" }),
  double: def({ id: "double", family: "double", players: [3, 6], name: { en: "Roar Special", nl: "Roar Special" }, caps: Object.freeze({ ...CLASSIC_CAPS, harbors: "double", beginnerLayout: false }),
    winPoints: Object.freeze({ get def() { return DOUBLE_WIN_POINTS; }, edit: null }), terms: "classic",
    lazy: { bank: () => DOUBLE_BANK_SIZE, devDeck: () => DOUBLE_DEV_DECK, limits: () => DOUBLE_LIMITS } }),
  // w81 Fog: 30 hexes, 12 in sight from the start, the rest under the fog until a road or settlement touches them (./fog.js). 3-4 players, 12 points, Classic only
  fog: def({ id: "fog", family: "fog", players: [3, 4], name: { en: "Fog", nl: "Mist" }, caps: Object.freeze({ ...CLASSIC_CAPS, fog: true, harbors: "fog", beginnerLayout: false }),
    winPoints: Object.freeze({ get def() { return FOG_WIN_POINTS; }, edit: null }), terms: "classic", rush: false,
    lazy: { limits: () => FOG_LIMITS } }),
  randsea: def({ id: "randsea", family: "seafarers", players: [2, 4], name: { en: "Random Seafarers", nl: "Willekeurige Zeevaarders" }, caps: Object.freeze({ ...SEA_CAPS, randomShape: true }), winPoints: SEA_POINTS, terms: "sea", styles: () => SEA_STYLES }),
});
export const VARIANT_IDS = Object.freeze(Object.keys(VARIANTS));
export const DEFAULT_VARIANT = "island";

/** The board id of a settings object, a saved meta, a game / state ({ settings }) or a plain id. */
const boardIdOf = (x) => (typeof x === "string" ? x : x?.board ?? x?.settings?.board ?? null);
/** The descriptor of x (a descriptor, settings, meta, state, game or id); null when x names no variant. */
export const variantById = (x) => (x && VARIANTS[x.id] === x ? x : VARIANTS[boardIdOf(x)] ?? null);
/** The descriptor of x, falling back to the classic island for no board / an unknown one (what normalizeSettings does with an unknown board). */
export const variantOf = (x) => variantById(x) ?? VARIANTS[DEFAULT_VARIANT];
export const isVariant = (b) => Object.hasOwn(VARIANTS, b);

/** Is this seat count a combination the rules support? { ok, error } (error says why not). */
export function checkVariant(board, players) {
  const V = variantById(board);
  if (!V) return { ok: false, error: `unknown variant ${JSON.stringify(board)} (one of ${VARIANT_IDS.join(", ")})` };
  const [lo, hi] = V.players;
  if (!(Number.isInteger(players) && players >= lo && players <= hi)) return { ok: false, error: `${V.name.en} is played by ${lo}-${hi} players, not ${players}` };
  return { ok: true, error: null };
}
/** checkVariant that throws (RangeError) on an unsupported combination; returns the descriptor. */
export function assertVariant(board, players) {
  const c = checkVariant(board, players);
  if (!c.ok) throw new RangeError(`variants: ${c.error}`);
  return VARIANTS[board];
}

/** The most bots the variant seats (players.max - 1). */
export const maxBotsOf = (V) => variantOf(V).players[1] - 1;
/** The table layout for n seats: "big" is the 30-hex island of the 5-6 player extension (classic family only). */
export const layoutFor = (V, n) => (variantOf(V).family === "classic" && n >= BIG_MIN_PLAYERS ? "big" : "standard");
/** The hex layout of the variant's board: { hexes, shaped }. hexes null = the classic island (19 hexes, or the 30-hex 5-6 player island);
 *  shape = the game's random shape / archipelago (game.mapShape), needed for Random shape and Random Seafarers. shaped: a map board's shape. */
export function layoutOf(V, shape = null) {
  V = variantOf(V);
  if (V.caps.ships) return { hexes: V.scenario === "newShores" ? layoutHexes() : shape ? randSeaLayout(shape) : null, shaped: false };
  if (V.family === "maps") { const hexes = mapLayout(V.id, shape); return { hexes, shaped: !!hexes }; }
  if (V.family === "double") return { hexes: doubleAxialHexes(), shaped: true };
  if (V.family === "fog") return { hexes: fogAxialHexes(), shaped: true }; // w81
  return { hexes: null, shaped: false };
}
/** The win target of a game of this variant with these settings (Seafarers: fixed 14; the others: settings.winPoints, default 10). */
export const winPointsOf = (V, settings) => { const W = variantOf(V).winPoints; return W.edit ? Number(settings?.winPoints ?? W.def) : W.def; };
/** Costs and piece limits of the variant (constants.js tables; the ship only where caps.ships). */
export const costsOf = (V) => (variantOf(V).caps.ships ? COSTS_SEA : COSTS);
export const limitsOf = (V) => (variantOf(V).limits ?? (variantOf(V).caps.ships ? PIECE_LIMITS_SEA : PIECE_LIMITS));
/** Does the variant play Rush too? (false: Classic only; every variant does since w66, the Big board included) */
export const rushOf = (V) => variantOf(V).rush !== false;
/** The fewest seats the variant is dealt for (the Big board: 3). */
export const minPlayersOf = (V) => variantOf(V).players[0];

/** The derived forms of the old predicates (same answers as src/maps.js; checked by tests/variants2040.mjs). */
export const variantHasShips = (b) => !!variantById(b)?.caps.ships;
export const variantIsMap = (b) => variantById(b)?.family === "maps";
/** The short board name the old mapName gave (empty for the classic island and fixed Seafarers; "Random" for Random Seafarers). */
export const variantShortName = (b) => (variantIsMap(b) ? VARIANTS[b].name.en : b === "randsea" ? "Random" : "");

/** The kind line of a past game from its meta { mode, board, sty } ("Classic", "Rush · Lake", "Seafarers · Random · Many isles"); lang "en" | "nl". */
export function variantLabel(m, lang = "en") {
  const nl = lang === "nl", V = variantById(m?.board);
  const head = V?.caps.ships ? (nl ? "Zeevaarders" : "Seafarers") : m?.mode === "rush" ? "Rush" : nl ? "Klassiek" : "Classic";
  if (V?.family === "fog") return V.name[nl ? "nl" : "en"]; // w81 "Fog" / "Mist" (Classic only)
  if (V?.family === "double") return (m?.mode === "rush" ? "Rush · " : "") + V.name[nl ? "nl" : "en"]; // w66 Rush on the Big board: "Rush · Roar Special"
  if (V?.family === "maps") return head + " · " + V.name[nl ? "nl" : "en"];
  if (V?.id === "randsea") { const st = (nl ? SEA_STYLE_NL : SEA_STYLE_NAME)[m.sty]; return head + " · " + (nl ? "Willekeurig" : "Random") + (st ? " · " + st : ""); }
  return head;
}
