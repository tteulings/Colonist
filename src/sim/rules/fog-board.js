// w81 Fog (board id "fog", NL "Mist"): an island you explore. Pure data and generators (no DOM); every random draw goes through `rand` (the game passes its one
// stream, Math.random; makeBoard its seeded generator), like ./double-board.js. The rules of the fog (what is hidden, when it lifts, the discovery card)
// live in ./fog.js; this file only deals the TRUE board, everything face up. The game then covers what lies under the fog (./fog.js fogDealt).
//
// r2 (the island's shape is random too): the board is a FIXED frame of 55 hexes (rows 5-6-7-6-7-6-7-6-5, every row centred on x = 0), the same
// for every seed, so neither the frame, the screen fit nor the art gives the shape away. Inside it every seed grows its own island:
//   the clear band  13 hexes in the middle are land and visible from the start: the middle five of the 7-wide middle row and the middle four of the
//                   rows above and below. 12 resource tiles (3 forest, 2 hills, 3 pasture, 2 fields, 2 mountains) and the desert (the robber starts
//                   there), so every seat finds fair set-up spots in sight.
//   the island      FOG_LAND (30) hexes that are not sea: the band, grown out at random hex by hex (a hex with more land around it is likelier, so the
//                   island stays one piece and fairly round; it may reach the frame's edge). Under the fog: 15 resource tiles (3 of each) and
//                   2 lakes (one in the upper half, one in the lower half where it can, inland where it can). A lake is water: no number, pays nobody.
//   the sea         the other 25 hexes of the frame. The fog covers sea and land alike.
//   27 tokens       2, 3-11 three times each (no 7), 12 twice. 6 and 8 never touch; balanced: no equal or 2/12 neighbours either, and the clear band's
//                   tokens close to the board's average.
//   9 harbours      four 3:1 and one 2:1 of every resource, spread round the island's coast (sorted by angle round its middle), never two on one
//                   corner. A harbour shows when every hex beside its coast side is in sight.
// The counts (30 not-sea, 27 land, the pools, 2 lakes, 9 harbours) are fixed and public: the bots' expectations of a fogged hex read them.
// Literal numbers, no import of ../core/constants.js (constants.js -> variants.js -> this file is an import cycle, as for ./double-board.js).

export const FOG_ROWS = Object.freeze([5, 6, 7, 6, 7, 6, 7, 6, 5]);
export const FOG_HEX_COUNT = 55; // the frame
export const FOG_LAND = 30; // hexes that are not sea (land, the desert, the lakes)
export const FOG_WIN_POINTS = 12;
export const FOG_PLAYERS = Object.freeze([3, 4]);
/** Pieces per player: an island to explore, so a few more roads; one settlement more for the 12 points. */
export const FOG_LIMITS = Object.freeze({ road: 17, settlement: 6, city: 4 });
export const FOG_LAKES = 2;
/** Cards for the first look at a land hex (taken from the bank when it has one). */
export const FOG_BONUS = 1;
/** Does the set-up already pay the discovery card? (no: the set-up's second settlement pays its own start cards) */
export const FOG_BONUS_IN_SETUP = false;
export const FOG_BAND_POOL = Object.freeze({ wood: 3, brick: 2, sheep: 3, wheat: 2, ore: 2 }); // + the desert
export const FOG_HIDDEN_POOL = Object.freeze({ wood: 3, brick: 3, sheep: 3, wheat: 3, ore: 3 }); // + the lakes
export const FOG_NUMBERS = Object.freeze([2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12]);
export const FOG_PORTS = Object.freeze(["any", "any", "any", "any", "wood", "brick", "sheep", "wheat", "ore"]);

const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);
const listOf = (pool) => Object.entries(pool).flatMap(([r, n]) => Array(n).fill(r));
function shuffled(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** The 55 hexes of the frame (axial, pointy-top, rows = r), in the order the geometry numbers them; `band`: in the clear middle. */
export function fogAxialHexes() {
  const out = [], mid = (FOG_ROWS.length - 1) / 2;
  FOG_ROWS.forEach((len, i) => {
    const r = i - mid;
    for (let k = 0; k < len; k += 1) {
      const band = (r === 0 && k >= 1 && k <= 5) || (Math.abs(r) === 1 && k >= 1 && k <= 4);
      out.push({ q: -(len - 1) / 2 + k - r / 2, r, ...(band ? { band: true } : {}) });
    }
  });
  return out;
}
const LAYOUT = fogAxialHexes();
/** The ids of the clear band's hexes (the geometry numbers the hexes in layout order). */
export const fogBandIds = () => LAYOUT.map((a, i) => (a.band ? i : -1)).filter((i) => i >= 0);
/** The frame's neighbours by id (from the axial layout, no geometry needed: the search's sampler uses it too). */
const AT = new Map(LAYOUT.map((a, i) => [`${a.q},${a.r}`, i]));
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
export const FOG_NB = Object.freeze(LAYOUT.map((a) => Object.freeze(DIRS.map(([dq, dr]) => AT.get(`${a.q + dq},${a.r + dr}`)).filter((x) => x != null))));

/** Grow an island: `land` (ids, kept) grows by random neighbours until it has `target` hexes; `sea` (ids) never becomes land. A hex with k land
 *  neighbours is picked with weight 1 (k = 1) or 1.5k (one piece, fairly round, with the odd arm or bay). Returns a Set of the land ids. The board's dealer and the search's sampler (./fog.js) share it. */
export function fogGrow(land, sea, target, rand) {
  const L = new Set(land), S = new Set(sea);
  while (L.size < target) {
    const cand = [], w = [];
    let tot = 0;
    for (let id = 0; id < LAYOUT.length; id += 1) {
      if (L.has(id) || S.has(id)) continue;
      const k = FOG_NB[id].reduce((a, j) => a + (L.has(j) ? 1 : 0), 0);
      if (!k) continue;
      const wk = k === 1 ? 1 : k * 1.5; cand.push(id); w.push(wk); tot += wk;
    }
    if (!cand.length) { // nothing touches the land any more (the sampler, boxed in by known sea): any free hex
      const free = LAYOUT.map((_, i) => i).filter((i) => !L.has(i) && !S.has(i));
      if (!free.length) break;
      L.add(free[Math.floor(rand() * free.length)]);
      continue;
    }
    let u = rand() * tot, j = 0;
    while (j < cand.length - 1 && u >= w[j]) { u -= w[j]; j += 1; }
    L.add(cand[j]);
  }
  return L;
}

const connected = (ids) => {
  const set = new Set(ids); if (!set.size) return true;
  const first = set.values().next().value, seen = new Set([first]), st = [first];
  while (st.length) { const i = st.pop(); FOG_NB[i].forEach((j) => { if (set.has(j) && !seen.has(j)) { seen.add(j); st.push(j); } }); }
  return seen.size === set.size;
};

/** Two lakes among the grown (not band) land: inland where it can (most land around), one above and one below the middle where it can, never side by
 *  side, the rest of the land still one piece. */
function pickLakes(land, band, rand) {
  const inner = (id) => FOG_NB[id].length === 6 ? FOG_NB[id].filter((j) => land.has(j)).length : FOG_NB[id].filter((j) => land.has(j)).length - 1;
  const cands = shuffled([...land].filter((id) => !band.has(id)), rand).sort((a, b) => inner(b) - inner(a));
  const out = [];
  for (const half of [-1, 1]) {
    const pref = cands.filter((id) => Math.sign(LAYOUT[id].r) === half);
    for (const id of [...pref, ...cands]) {
      if (out.includes(id) || out.some((o) => FOG_NB[o].includes(id))) continue;
      if (!connected([...land].filter((x) => x !== id && !out.includes(x)))) continue;
      out.push(id); break;
    }
  }
  return out.slice(0, FOG_LAKES);
}

/** Numbers by randomised backtracking over `cells`: 6/8 never touch; strict: no equal and no 2/12 neighbours. false when it gave up. */
function placeNumbers(H, cells, strict, rand) {
  const counts = {}; FOG_NUMBERS.forEach((n) => { counts[n] = (counts[n] || 0) + 1; });
  const assign = new Map();
  const ok = (id, n) => { for (const j of FOG_NB[id]) { const m = assign.get(j); if (m == null) continue; if (pips(n) === 5 && pips(m) === 5) return false; if (strict && (m === n || (pips(n) === 1 && pips(m) === 1))) return false; } return true; };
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
  cells.forEach((id) => { H[id].number = assign.get(id); });
  return solved;
}

/**
 * The true board (everything face up; ./fog.js covers what lies under the fog): the island's shape, then its tiles. "random": the band and the rest
 * each get their own pool, no three of a kind in a cluster, 6/8 apart. "balanced" (and "beginner": there is no official layout): also no equal or 2/12
 * neighbours, and of up to 60 deals the one whose clear band is closest to the board's average and whose resources are most even. The sea's hexes get
 * resource "sea". Returns the robber's hex (the desert, in the band).
 */
export function assignFogTiles(geometry, mapMode = "random", rand = Math.random) {
  const H = geometry.hexes, bandIds = fogBandIds(), band = new Set(bandIds);
  const land = fogGrow(bandIds, [], FOG_LAND, rand);
  const lakes = pickLakes(land, band, rand);
  const strict = mapMode !== "random";
  const avg = FOG_NUMBERS.reduce((a, n) => a + pips(n), 0) / FOG_NUMBERS.length;
  let best = null, bestScore = Infinity;
  for (let attempt = 0; attempt < (strict ? 60 : 8); attempt += 1) {
    const desert = bandIds[Math.floor(rand() * bandIds.length)];
    const fogCells = [...land].filter((id) => !band.has(id) && !lakes.includes(id)).sort((a, b) => a - b), bandCells = bandIds.filter((id) => id !== desert);
    let ok = false;
    for (let t = 0; t < 400 && !ok; t += 1) { // terrain: no tile with two neighbours of its own kind
      const a = shuffled(listOf(FOG_BAND_POOL), rand), b = shuffled(listOf(FOG_HIDDEN_POOL), rand);
      H.forEach((h) => { h.resource = land.has(h.id) ? null : "sea"; h.number = null; delete h.lake; });
      bandCells.forEach((id, i) => { H[id].resource = a[i]; });
      fogCells.forEach((id, i) => { H[id].resource = b[i]; });
      H[desert].resource = "desert";
      lakes.forEach((id) => { H[id].resource = "desert"; H[id].lake = true; });
      ok = H.every((h) => h.resource === "desert" || h.resource === "sea" || FOG_NB[h.id].filter((j) => H[j].resource === h.resource).length < 2);
    }
    const cells = H.filter((h) => h.resource !== "desert" && h.resource !== "sea").map((h) => h.id);
    const solved = placeNumbers(H, cells, strict, rand);
    if (!strict && solved) { best = null; break; }
    const bandPips = bandCells.reduce((s, id) => s + pips(H[id].number), 0), p = {}, c = {};
    cells.forEach((id) => { const h = H[id]; p[h.resource] = (p[h.resource] || 0) + pips(h.number); c[h.resource] = (c[h.resource] || 0) + 1; });
    let score = Math.abs(bandPips / bandCells.length - avg) * 3 + (solved ? 0 : 100);
    Object.keys(p).forEach((r) => { const d = p[r] / c[r] - avg; score += d * d; });
    if (score < bestScore) { bestScore = score; best = H.map((h) => ({ resource: h.resource, number: h.number, lake: !!h.lake })); }
    if (strict && score < 0.6) break;
  }
  if (best) H.forEach((h, i) => { h.resource = best[i].resource; h.number = best[i].number; if (best[i].lake) h.lake = true; else delete h.lake; });
  return H.find((h) => h.resource === "desert" && !h.lake && band.has(h.id)).id;
}

/** The coast a harbour may take: the edges with land on one side and a sea hex of the frame on the other (r4: not the frame's outer rim). kindOf(id): "land" | "sea" | "lake". */
export function fogCoastEdges(geometry, kindOf) {
  return geometry.edges.filter((e) => {
    const k = e.hexIds.map(kindOf);
    return k.length === 2 && k.includes("land") && k.includes("sea"); // r4: a sea hex of the frame on the other side (never the frame's outer rim: its pill would lie off the board)
  });
}

/** `n` harbour edges spread round a coast: sorted by angle round the land's middle, evenly stepped from a random start, the next free edge when a
 *  corner is taken. `taken`: corners already used (a harbour never shares one). */
export function fogSpreadPorts(geometry, coast, n, rand, taken = new Set(), mid = null) {
  if (!coast.length || n <= 0) return [];
  const G = geometry, c = mid || { x: G.centerX, y: G.centerY };
  const ang = (e) => { const a = G.nodes[e.nodes[0]], b = G.nodes[e.nodes[1]]; return Math.atan2((a.y + b.y) / 2 - c.y, (a.x + b.x) / 2 - c.x); };
  const ring = [...coast].sort((a, b) => ang(a) - ang(b) || a.id - b.id), L = ring.length, used = new Set(taken), out = [];
  const step = L / n, off = rand() * step;
  for (let i = 0; i < n; i += 1) {
    const start = Math.floor(off + i * step) % L;
    for (let d = 0; d < L; d += 1) {
      const e = ring[(start + d) % L];
      if (out.includes(e) || e.nodes.some((x) => used.has(x))) continue;
      out.push(e); e.nodes.forEach((x) => used.add(x)); break;
    }
  }
  return out;
}

/** 9 harbours on the island's coast (fogSpreadPorts), the types dealt at random. Every harbour is returned (./fog.js hides the ones not in sight). */
export function assignFogPorts(geometry, rand = Math.random) {
  const H = geometry.hexes, kindOf = (id) => (H[id].resource === "sea" ? "sea" : H[id].lake ? "lake" : "land"), isLand = (id) => kindOf(id) === "land";
  const coast = fogCoastEdges(geometry, kindOf);
  const land = H.filter((h) => isLand(h.id)), mid = { x: land.reduce((a, h) => a + h.center.x, 0) / land.length, y: land.reduce((a, h) => a + h.center.y, 0) / land.length };
  const picks = fogSpreadPorts(geometry, coast, FOG_PORTS.length, rand, new Set(), mid);
  const types = shuffled(FOG_PORTS, rand);
  return picks.map((e, i) => {
    e.nodes.forEach((x) => geometry.nodes[x].ports.push(types[i]));
    return { edgeId: e.id, type: types[i], nodes: e.nodes };
  });
}
