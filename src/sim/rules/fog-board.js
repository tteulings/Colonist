// w81 Fog (board id "fog", NL "Mist"): an island you explore. Pure data and generators (no DOM); every random draw goes through `rand` (the game passes its one
// stream, Math.random; makeBoard its seeded generator), like ./double-board.js. The rules of the fog (what is hidden, when it lifts, the discovery card)
// live in ./fog.js; this file only deals the TRUE board, everything face up. The game then covers what lies under the fog (./fog.js fogDealt).
//
//   30 hexes        rows 3-4-5-6-5-4-3 (the shape of the 5-6 player island: it fits a 360 px phone as that one does), every row centred on x = 0.
//   the clear band  12 hexes in the middle are visible from the start: the whole 6-wide middle row and the middle three of the rows above and below
//                   it. 11 resource tiles (2 forest, 2 hills, 3 pasture, 2 fields, 2 mountains) and the desert (the robber starts there), so every
//                   seat finds fair set-up spots in sight.
//   under the fog   18 hexes: 16 resource tiles (4 forest, 3 hills, 3 pasture, 3 fields, 3 mountains) and 2 lakes (one in the upper half, one in the
//                   lower half, never on the coast). A lake is water: no number, pays nobody, the robber never goes there (the Lake map's lake is a
//                   desert drawn as water; here it is the same `lake` hex).
//   27 tokens       2, 3-11 three times each (no 7), 12 twice. 6 and 8 never touch; balanced: no equal or 2/12 neighbours either, and the clear band's
//                   tokens close to the board's average.
//   9 harbours      four 3:1 and one 2:1 of every resource, evenly spaced round the outer coast, never two on one corner. A harbour on a fogged
//                   coast shows when the fog over its hex lifts.
// The lakes carry no harbour in v1 (a pill inside a one-hex lake does not fit the harbour layout); FOG_LAKE_PORTS keeps the idea configurable.
// Literal numbers, no import of ../core/constants.js (constants.js -> variants.js -> this file is an import cycle, as for ./double-board.js).
import { coastWalk, evenCoastPicks } from "./double-board.js";

export const FOG_ROWS = Object.freeze([3, 4, 5, 6, 5, 4, 3]);
export const FOG_HEX_COUNT = 30;
export const FOG_WIN_POINTS = 12;
export const FOG_PLAYERS = Object.freeze([3, 4]);
/** Pieces per player: a bigger island to explore, so a few more roads; one settlement more for the 12 points. */
export const FOG_LIMITS = Object.freeze({ road: 17, settlement: 6, city: 4 });
export const FOG_LAKES = 2;
export const FOG_LAKE_PORTS = 0;
/** Cards for the first look at a land hex (taken from the bank when it has one). */
export const FOG_BONUS = 1;
/** Does the set-up already pay the discovery card? (no: the set-up's second settlement pays its own start cards) */
export const FOG_BONUS_IN_SETUP = false;
export const FOG_BAND_POOL = Object.freeze({ wood: 2, brick: 2, sheep: 3, wheat: 2, ore: 2 }); // + the desert
export const FOG_HIDDEN_POOL = Object.freeze({ wood: 4, brick: 3, sheep: 3, wheat: 3, ore: 3 }); // + the lakes
export const FOG_NUMBERS = Object.freeze([2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12]);
export const FOG_PORTS = Object.freeze(["any", "any", "any", "any", "wood", "brick", "sheep", "wheat", "ore"]);

const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);
const listOf = (pool) => Object.entries(pool).flatMap(([r, n]) => Array(n).fill(r));
function shuffled(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** The 30 hexes (axial, pointy-top, rows = r), in the order the geometry numbers them; `band`: in the clear middle, `lakeSlot`: "top" | "bot" where a
 *  lake may lie (inland, under the fog). */
export function fogAxialHexes() {
  const out = [];
  FOG_ROWS.forEach((len, i) => {
    const r = i - 3;
    for (let k = 0; k < len; k += 1) {
      const band = r === 0 || (Math.abs(r) === 1 && k >= 1 && k <= 3);
      const lakeSlot = Math.abs(r) === 2 && (k === 1 || k === 2) ? (r < 0 ? "top" : "bot") : null;
      out.push({ q: -(len - 1) / 2 + k - r / 2, r, ...(band ? { band: true } : {}), ...(lakeSlot ? { lakeSlot } : {}) });
    }
  });
  return out;
}
const LAYOUT = fogAxialHexes();
/** The ids of the clear band's hexes (the geometry numbers the hexes in layout order). */
export const fogBandIds = () => LAYOUT.map((a, i) => (a.band ? i : -1)).filter((i) => i >= 0);

function neighbourSets(geometry) {
  const nb = geometry.hexes.map(() => new Set());
  geometry.edges.forEach((e) => { if (e.hexIds.length === 2) { nb[e.hexIds[0]].add(e.hexIds[1]); nb[e.hexIds[1]].add(e.hexIds[0]); } });
  return nb;
}

/** Numbers by randomised backtracking over `cells`: 6/8 never touch; strict: no equal and no 2/12 neighbours. false when it gave up. */
function placeNumbers(geometry, nb, cells, strict, rand) {
  const counts = {}; FOG_NUMBERS.forEach((n) => { counts[n] = (counts[n] || 0) + 1; });
  const assign = new Map();
  const ok = (id, n) => { for (const j of nb[id]) { const m = assign.get(j); if (m == null) continue; if (pips(n) === 5 && pips(m) === 5) return false; if (strict && (m === n || (pips(n) === 1 && pips(m) === 1))) return false; } return true; };
  const order = shuffled(cells, rand); let steps = 0;
  const solve = (k) => {
    if (k === order.length) return true;
    if ((steps += 1) > 30000) return false;
    const id = order[k];
    const nums = shuffled(Object.keys(counts).map(Number).filter((n) => counts[n] > 0), rand).sort((a, b) => (pips(b) === 5) - (pips(a) === 5));
    for (const n of nums) { if (!ok(id, n)) continue; counts[n] -= 1; assign.set(id, n); if (solve(k + 1)) return true; counts[n] += 1; assign.delete(id); }
    return false;
  };
  const solved = solve(0);
  if (!solved) { assign.clear(); shuffled(FOG_NUMBERS, rand).forEach((n, i) => assign.set(cells[i], n)); }
  cells.forEach((id) => { geometry.hexes[id].number = assign.get(id); });
  return solved;
}

/**
 * The true tiles of the 30 hexes (everything face up; ./fog.js covers what lies under the fog). "random": the band and the fog each get their own pool,
 * no three of a kind in a cluster, 6/8 apart. "balanced" (and "beginner": there is no official layout): also no equal or 2/12 neighbours, and of 60
 * deals the one whose clear band is closest to the board's average and whose resources are most even. Returns the robber's hex (the desert, in the band).
 */
export function assignFogTiles(geometry, mapMode = "random", rand = Math.random) {
  const nb = neighbourSets(geometry), H = geometry.hexes;
  const band = H.filter((h) => LAYOUT[h.id].band).map((h) => h.id);
  const top = H.filter((h) => LAYOUT[h.id].lakeSlot === "top").map((h) => h.id), bot = H.filter((h) => LAYOUT[h.id].lakeSlot === "bot").map((h) => h.id);
  const strict = mapMode !== "random";
  const avg = FOG_NUMBERS.reduce((a, n) => a + pips(n), 0) / FOG_NUMBERS.length;
  let best = null, bestScore = Infinity;
  for (let attempt = 0; attempt < (strict ? 60 : 8); attempt += 1) {
    const lakes = FOG_LAKES > 0 ? [top[Math.floor(rand() * top.length)], ...(FOG_LAKES > 1 ? [bot[Math.floor(rand() * bot.length)]] : [])] : [];
    const desert = band[Math.floor(rand() * band.length)];
    const fogCells = H.map((h) => h.id).filter((id) => !LAYOUT[id].band && !lakes.includes(id)), bandCells = band.filter((id) => id !== desert);
    let ok = false;
    for (let t = 0; t < 400 && !ok; t += 1) { // terrain: no tile with two neighbours of its own kind
      const a = shuffled(listOf(FOG_BAND_POOL), rand), b = shuffled(listOf(FOG_HIDDEN_POOL), rand);
      H.forEach((h) => { h.resource = null; h.number = null; delete h.lake; });
      bandCells.forEach((id, i) => { H[id].resource = a[i]; });
      fogCells.forEach((id, i) => { H[id].resource = b[i]; });
      H[desert].resource = "desert";
      lakes.forEach((id) => { H[id].resource = "desert"; H[id].lake = true; });
      ok = H.every((h) => h.resource === "desert" || [...nb[h.id]].filter((j) => H[j].resource === h.resource).length < 2);
    }
    const land = H.filter((h) => h.resource !== "desert").map((h) => h.id);
    const solved = placeNumbers(geometry, nb, land, strict, rand);
    if (!strict && solved) { best = null; break; }
    // the band's pips against the board's average, and how even the resources are (balanced only)
    const bandPips = bandCells.reduce((s, id) => s + pips(H[id].number), 0), p = {}, c = {};
    land.forEach((id) => { const h = H[id]; p[h.resource] = (p[h.resource] || 0) + pips(h.number); c[h.resource] = (c[h.resource] || 0) + 1; });
    let score = Math.abs(bandPips / bandCells.length - avg) * 3 + (solved ? 0 : 100);
    Object.keys(p).forEach((r) => { const d = p[r] / c[r] - avg; score += d * d; });
    if (score < bestScore) { bestScore = score; best = H.map((h) => ({ resource: h.resource, number: h.number, lake: !!h.lake })); }
    if (strict && score < 0.6) break;
  }
  if (best) H.forEach((h, i) => { h.resource = best[i].resource; h.number = best[i].number; if (best[i].lake) h.lake = true; else delete h.lake; });
  return H.find((h) => h.resource === "desert" && !h.lake && LAYOUT[h.id].band).id;
}

/** 9 harbours round the outer coast, as evenly spaced as the coast lets them be (./double-board.js evenCoastPicks), none sharing a corner; the seed picks
 *  one of the evenest layouts and deals the types. Every harbour is returned (./fog.js hides the ones on a fogged coast). */
export function assignFogPorts(geometry, rand = Math.random) {
  let cx = 0, cy = 0;
  geometry.hexes.forEach((h) => { cx += h.center.x; cy += h.center.y; });
  cx /= geometry.hexes.length; cy /= geometry.hexes.length;
  const coast = coastWalk(geometry, cx, cy), L = coast.length, n = FOG_PORTS.length;
  const sets = evenCoastPicks(L, n, coast.map(() => true));
  const pick = sets[Math.floor(rand() * sets.length)];
  const types = shuffled(FOG_PORTS, rand);
  return pick.map((k, i) => {
    const e = coast[k];
    e.nodes.forEach((x) => geometry.nodes[x].ports.push(types[i]));
    return { edgeId: e.id, type: types[i], nodes: e.nodes };
  });
}
