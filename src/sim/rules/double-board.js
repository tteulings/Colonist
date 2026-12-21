// Roar Special (board id "double", w51; called the Big board in the code comments): two base sets on one table, for 3-6 players. Pure data and generators; every random draw goes through
// `rand` (the game passes its one stream, Math.random; makeBoard its seeded generator), like ./six-board.js whose generators it reuses.
//
// Two base sets combined:
//   38 land hexes   2 x the base 19: 8 forest, 6 hills, 8 pasture, 8 fields, 6 mountains, 2 deserts (never side by side). Shape: an
//                   elongated hexagon, rows 3-4-5-6-5-6-5-4 (6 wide at most, like the 5-6 island, so it fills a 360 px phone as wide).
//   36 tokens       2 x the base 18 (2 and 12 twice, 3-6 and 8-11 four times). 6 and 8 never touch; the balanced map also keeps equal numbers
//                   and 2/12 apart and every resource on fair numbers (the 5-6 island's generator, ./six-board.js assignPoolTiles).
//   15 harbours     five 3:1 and two 2:1 of every resource, evenly spaced round the coast (not on the 4 tip hexes of the 6-wide rows), never two on one corner (not 2 x 9: the coast is
//                   44 sides, not 2 x 30, and 15 keeps the base game's one harbour per ~3 sides).
//   resources       38 cards of each kind (2 x 19); development cards 2 x 25 = 50 (28 knights, 4 road building, 4 year of plenty, 4 monopoly,
//                   10 victory points).
//   pieces          7 settlements, 5 cities, 20 roads per player (the base 5 / 4 / 15 is too few for 13 points on a board this size).
//   target          13 points (fixed). One robber. Longest road (5+) and Largest army (3+) as in the base game. With 5-6 players the
//                   extension's Special Building Phase applies (./six-sbp.js: it follows the seat count, whatever the board).
//   Rush (w66)      the same table, bank, deck, pieces and 13 points (Rush keeps the target on every board); no build window (Rush has
//                   none); the roll interval follows the seat count as on the Island (15 s by default at 5-6, ./six-sbp.js BIG_RUSH_INTERVAL).
// (literal numbers, no import of ../core/constants.js: constants.js -> variants.js -> this file is an import cycle; the values are 2 x
// BANK_SIZE and 2 x DEV_DECK, checked by tests/big-w51.js)
import { assignPoolTiles } from "./six-board.js";

export const DOUBLE_HEX_COUNT = 38;
export const DOUBLE_WIN_POINTS = 13;
export const DOUBLE_BANK_SIZE = 38; // 2 x 19
export const DOUBLE_DEV_DECK = Object.freeze({ knight: 28, roadBuilding: 4, yearOfPlenty: 4, monopoly: 4, victoryPoint: 10 }); // 2 x 25
export const DOUBLE_LIMITS = Object.freeze({ road: 20, settlement: 7, city: 5 });

const POOL = [
  ...Array(8).fill("wood"), ...Array(6).fill("brick"), ...Array(8).fill("sheep"),
  ...Array(8).fill("wheat"), ...Array(6).fill("ore"), "desert", "desert",
];
const BASE_NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
const NUMBERS = [...BASE_NUMBERS, ...BASE_NUMBERS];
// 15, not 2 x 9: the coast is 44 sides, not 2 x 30, so 18 would put a harbour on almost every other side (15 keeps the base game's ~1 in 3)
const PORTS = ["any", "any", "any", "any", "any", "wood", "brick", "sheep", "wheat", "ore", "wood", "brick", "sheep", "wheat", "ore"];

/** Row lengths top to bottom: an elongated hexagon, 6 hexes at its widest (like the 5-6 player island), so it fills a phone's width as that one does. */
export const DOUBLE_ROWS = Object.freeze([3, 4, 5, 6, 5, 6, 5, 4]);
/** Axial coordinates (pointy-top, rows = r) of the 38 hexes: every row centred on x = 0 (x = q + r / 2 in hex widths). */
export function doubleAxialHexes() {
  const out = [];
  DOUBLE_ROWS.forEach((len, i) => {
    const r = i - 4;
    for (let k = 0; k < len; k += 1) out.push({ q: -(len - 1) / 2 + k - r / 2, r });
  });
  return out;
}

/** Tiles of the 38 hexes ("beginner" has no official layout: balanced). The two deserts never touch (dealt again when they do, up to 40 times).
 *  Returns the robber's starting hex (one of the two deserts). */
export function assignDoubleTiles(geometry, mapMode = "random", rand = Math.random) {
  const mode = mapMode === "random" ? "random" : "balanced";
  const touch = () => { const d = geometry.hexes.filter((h) => h.resource === "desert"); return d.length === 2 && geometry.edges.some((e) => e.hexIds.length === 2 && e.hexIds.includes(d[0].id) && e.hexIds.includes(d[1].id)); };
  let robber = assignPoolTiles(geometry, mode, rand, POOL, NUMBERS, 30);
  for (let t = 0; t < 40 && touch(); t += 1) robber = assignPoolTiles(geometry, mode, rand, POOL, NUMBERS, 30);
  return robber;
}

function shuffled(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The coast sides in order round the island (a walk from side to side over shared corners), starting at the side right of the top
 *  (the smallest angle from the centre, so a seed always deals the same). */
export function coastWalk(geometry, cx, cy) {
  const coast = geometry.edges.filter((e) => e.hexIds.length === 1);
  const ang = (e) => { const a = geometry.nodes[e.nodes[0]], b = geometry.nodes[e.nodes[1]]; return Math.atan2((a.y + b.y) / 2 - cy, (a.x + b.x) / 2 - cx); };
  const at = new Map(); coast.forEach((e) => e.nodes.forEach((n) => { if (!at.has(n)) at.set(n, []); at.get(n).push(e); }));
  const first = coast.reduce((m, e) => (ang(e) < ang(m) ? e : m), coast[0]);
  const out = [first], seen = new Set([first.id]);
  // walk clockwise on screen (y down: increasing angle)
  let node = ang({ nodes: [first.nodes[1], first.nodes[1]] }) > ang({ nodes: [first.nodes[0], first.nodes[0]] }) ? first.nodes[1] : first.nodes[0];
  while (out.length < coast.length) {
    const nx = (at.get(node) || []).find((e) => !seen.has(e.id));
    if (!nx) break;
    out.push(nx); seen.add(nx.id); node = nx.nodes[0] === node ? nx.nodes[1] : nx.nodes[0];
  }
  return out.length === coast.length ? out : coast.sort((a, b) => ang(a) - ang(b));
}

/** The best ways to put `n` harbours on a ring of `L` coast sides: only on `ok` sides, never two side by side (they would share a corner),
 *  the gaps along the coast as even as the allowed sides let them be (least sum of squared differences from L / n). Every best set, sorted. */
export function evenCoastPicks(L, n, ok) {
  const want = L / n, cost = (g) => (g - want) * (g - want);
  let best = Infinity; const sets = new Map();
  for (let s0 = 0; s0 < L; s0 += 1) {
    if (!ok[s0]) continue;
    // dp[c][j]: least cost with c + 1 picks, the first at s0 and the last at s0 + j (j < L), every gap >= 2
    const dp = Array.from({ length: n }, () => new Array(L).fill(Infinity)), from = Array.from({ length: n }, () => new Array(L).fill(-1));
    dp[0][0] = 0;
    for (let c = 1; c < n; c += 1) for (let j = 2 * c; j < L; j += 1) {
      if (!ok[(s0 + j) % L]) continue;
      for (let i = 2 * (c - 1); i <= j - 2; i += 1) { const v = dp[c - 1][i] + cost(j - i); if (v < dp[c][j]) { dp[c][j] = v; from[c][j] = i; } }
    }
    for (let j = 2 * (n - 1); j <= L - 2; j += 1) {
      const v = dp[n - 1][j] + cost(L - j);
      if (v > best + 1e-9) continue;
      if (v < best - 1e-9) { best = v; sets.clear(); }
      const pick = []; for (let c = n - 1, k = j; c >= 0; k = from[c][k], c -= 1) pick.push((s0 + k) % L);
      pick.sort((a, b) => a - b); sets.set(pick.join(), pick);
    }
  }
  return [...sets.values()].sort((a, b) => (a.join() < b.join() ? -1 : 1));
}

/** 15 harbours evenly spaced along the coast (about every 3rd of its 44 sides, measured along the coast, as on the base island), none on the
 *  four tip hexes of the 6-wide rows; a harbour never shares a corner with another one. Of the evenest layouts the seed picks one.
 *  w77: the spacing used to step through the 32 allowed sides sorted by angle: a harbour on every 2nd side at both ends and a 9-side
 *  gap down each long flank (no harbour from the 3rd to the 6th row); now the flanks get one in the notch of the 5-wide row (gaps 4). */
export function assignDoublePorts(geometry, rand = Math.random) {
  let cx = 0, cy = 0;
  geometry.hexes.forEach((h) => { cx += h.center.x; cy += h.center.y; });
  cx /= geometry.hexes.length; cy /= geometry.hexes.length;
  // no harbour on the four tip hexes of the two 6-wide rows: a pill there sticks out a hex further than any other and was cut off by
  // the screen edge at a 360 px fit
  const far = Math.max(...geometry.hexes.map((h) => Math.abs(h.center.x - cx))) - geometry.hexSize * 0.5;
  const coast = coastWalk(geometry, cx, cy), L = coast.length, n = PORTS.length;
  const sets = evenCoastPicks(L, n, coast.map((e) => Math.abs(geometry.hexes[e.hexIds[0]].center.x - cx) < far));
  const pick = sets[Math.floor(rand() * sets.length)];
  const types = shuffled(PORTS, rand);
  return pick.map((k, i) => {
    const e = coast[k];
    e.nodes.forEach((x) => geometry.nodes[x].ports.push(types[i]));
    return { edgeId: e.id, type: types[i], nodes: e.nodes };
  });
}
