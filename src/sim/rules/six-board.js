// 5-6 players, the board: the 30-hex island, its tiles and harbours, and the extension's development deck (moved from src/six.js in S2b; the
// Special Building Phase stays there). Pure: every random draw goes through `rand` (default Math.random, the game's one stream, so a game
// draws exactly what it drew before; makeBoard in ./boards.js passes its seeded generator).
//
// Rules: CATAN 5–6 Player Extension (Catan Studio, 5th ed. rulebook): 11 more terrain hexes (1 desert,
// 2 each of fields/forest/pasture/mountains/hills) on top of the base 19 = 30 hexes in rows
// 3-4-5-6-5-4-3; 28 number tokens that replace the base set (2 and 12 twice, 3–6 and 8–11 three times);
// 2 more harbours (one 3:1, one 2:1 wool) = 11; 9 more development cards (6 Knights, 1 Monopoly,
// 1 Year of Plenty, 1 Road Building) = 34.
export const BIG_MIN_PLAYERS = 5;
export const BIG_HEX_COUNT = 30;

const BIG_RESOURCE_POOL = [
  ...Array(6).fill("wood"), ...Array(5).fill("brick"), ...Array(6).fill("sheep"),
  ...Array(6).fill("wheat"), ...Array(5).fill("ore"), "desert", "desert",
];
const BIG_NUMBERS = [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12];
const BIG_PORTS = ["any", "any", "any", "any", "any", "wood", "brick", "sheep", "sheep", "wheat", "ore"];
import { RESOURCES as RES, BIG_DEV_DECK, deckList } from "../core/constants.js";
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);

function shuffled(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A big table (5–6 players) plays on the 30-hex island. */
export const isBigTable = (players) => players >= BIG_MIN_PLAYERS;

/** Axial coordinates (pointy-top, rows = r) of the 30-hex island: rows of 3-4-5-6-5-4-3. */
export function bigAxialHexes() {
  const hexes = [];
  for (let r = -3; r <= 3; r += 1) {
    for (let q = -3; q <= 2; q += 1) {
      const s = q + r;
      if (s >= -3 && s <= 2) hexes.push({ q, r });
    }
  }
  return hexes;
}
/** The rows above are centred half a hex left of the origin: shift x by this many hex widths. */
export const BIG_CENTER_SHIFT = 0.5;

function neighbourSets(geometry) {
  const nb = geometry.hexes.map(() => new Set());
  geometry.edges.forEach((e) => {
    if (e.hexIds.length === 2) { nb[e.hexIds[0]].add(e.hexIds[1]); nb[e.hexIds[1]].add(e.hexIds[0]); }
  });
  return nb;
}

/** Terrain: no tile with two neighbours of its own kind (no clusters of three). */
function placeTerrain(geometry, nb, rand, POOL = BIG_RESOURCE_POOL) {
  let best = null;
  for (let attempt = 0; attempt < 2000; attempt += 1) {
    const pool = shuffled(POOL, rand);
    let bad = 0;
    for (let i = 0; i < pool.length && bad === 0; i += 1) {
      if (pool[i] === "desert") continue;
      let same = 0;
      nb[i].forEach((j) => { if (pool[j] === pool[i]) same += 1; });
      if (same >= 2) bad += 1;
    }
    best = pool;
    if (!bad) break;
  }
  geometry.hexes.forEach((h, i) => { h.resource = best[i]; h.number = null; });
}

/**
 * Number tokens by randomised backtracking. Always: 6 and 8 never touch. Strict (balanced map):
 * no equal numbers side by side and no 2 next to a 12.
 */
function placeNumbers(geometry, nb, strict, rand, NUMBERS = BIG_NUMBERS) {
  const cells = geometry.hexes.filter((h) => h.resource !== "desert").map((h) => h.id);
  const counts = {};
  NUMBERS.forEach((n) => { counts[n] = (counts[n] || 0) + 1; });
  // most constrained first: the red numbers, then by neighbour count
  const assign = new Map();
  const ok = (id, n) => {
    for (const j of nb[id]) {
      const m = assign.get(j);
      if (m == null) continue;
      if (pips(n) === 5 && pips(m) === 5) return false;
      if (strict && (m === n || (pips(n) === 1 && pips(m) === 1))) return false;
    }
    return true;
  };
  const order = shuffled(cells, rand);
  let steps = 0;
  const solve = (k) => {
    if (k === order.length) return true;
    if ((steps += 1) > 20000) return false;
    const id = order[k];
    // red numbers first while they last, so they get spread before the board fills up
    const nums = shuffled(Object.keys(counts).map(Number).filter((n) => counts[n] > 0), rand)
      .sort((a, b) => (pips(b) === 5) - (pips(a) === 5));
    for (const n of nums) {
      if (!ok(id, n)) continue;
      counts[n] -= 1; assign.set(id, n);
      if (solve(k + 1)) return true;
      counts[n] += 1; assign.delete(id);
    }
    return false;
  };
  const solved = solve(0);
  if (!solved) {
    // practically never: fall back to a plain shuffle (6/8 rule only best-effort)
    assign.clear();
    shuffled(NUMBERS, rand).forEach((n, i) => assign.set(cells[i], n));
  }
  cells.forEach((id) => { geometry.hexes[id].number = assign.get(id); });
  return solved;
}

/**
 * Tiles for the 30-hex island. "random": terrain without clusters of three, 6/8 apart. "balanced"
 * (and "beginner", which has no official 5–6 layout): also no equal or 2/12 neighbours and every
 * resource's average pips close to the board average. Returns the robber's starting (desert) hex id.
 */
export function assignBigTiles(geometry, mapMode = "random", rand = Math.random) {
  return assignPoolTiles(geometry, mapMode, rand, BIG_RESOURCE_POOL, BIG_NUMBERS);
}
/** The generator behind assignBigTiles for any terrain pool and token list (the Big board, ./double-board.js, deals 38 tiles with it). */
// retries: deal again (terrain and numbers) when the number search gave up and fell back to a plain shuffle; the 5-6 island keeps 0 (its draws
// stay exactly as they were), the Big board's 38 hexes ask for a few.
export function assignPoolTiles(geometry, mapMode, rand, POOL, NUMBERS, retries = 0) {
  const nb = neighbourSets(geometry);
  if (mapMode === "random") {
    for (let t = 0; t <= retries; t += 1) {
      placeTerrain(geometry, nb, rand, POOL);
      if (placeNumbers(geometry, nb, false, rand, NUMBERS)) break;
    }
  } else {
    const total = NUMBERS.reduce((a, n) => a + pips(n), 0);
    const avg = total / NUMBERS.length;
    let best = null;
    let bestScore = Infinity;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      placeTerrain(geometry, nb, rand, POOL);
      if (!placeNumbers(geometry, nb, true, rand, NUMBERS) && retries) continue;
      const p = {};
      const c = {};
      geometry.hexes.forEach((h) => {
        if (h.resource === "desert") return;
        p[h.resource] = (p[h.resource] || 0) + pips(h.number);
        c[h.resource] = (c[h.resource] || 0) + 1;
      });
      let score = 0;
      let maxDev = 0;
      RES.forEach((r) => { const d = Math.abs(p[r] / c[r] - avg); score += d * d; maxDev = Math.max(maxDev, d); });
      if (score < bestScore) { bestScore = score; best = geometry.hexes.map((h) => ({ resource: h.resource, number: h.number })); }
      if (maxDev <= 0.5) break;
    }
    if (best) geometry.hexes.forEach((h, i) => { h.resource = best[i].resource; h.number = best[i].number; });
  }
  const deserts = geometry.hexes.filter((h) => h.resource === "desert");
  return deserts[Math.floor(rand() * deserts.length)].id;
}

/** 11 harbours, evenly spaced around the coast: five 3:1, two wool 2:1, one 2:1 of every other kind. */
export function assignBigPorts(geometry, rand = Math.random) {
  return assignSpreadPorts(geometry, rand, BIG_PORTS);
}
/** assignBigPorts for any harbour list: evenly spaced round the coast by angle (the Big board passes its 18). */
export function assignSpreadPorts(geometry, rand, PORTS) {
  const coastal = geometry.edges.filter((e) => e.hexIds.length === 1);
  const cx = geometry.centerX;
  const cy = geometry.centerY;
  coastal.forEach((e) => {
    const a = geometry.nodes[e.nodes[0]];
    const b = geometry.nodes[e.nodes[1]];
    e._angle = Math.atan2((a.y + b.y) / 2 - cy, (a.x + b.x) / 2 - cx);
  });
  coastal.sort((a, b) => a._angle - b._angle);
  const n = PORTS.length;
  const step = coastal.length / n;
  const offset = Math.floor(rand() * Math.floor(step));
  const types = shuffled(PORTS, rand);
  const ports = [];
  for (let i = 0; i < n; i += 1) {
    const edge = coastal[Math.floor(offset + i * step) % coastal.length];
    ports.push({ edgeId: edge.id, type: types[i], nodes: edge.nodes });
    edge.nodes.forEach((id) => geometry.nodes[id].ports.push(types[i]));
  }
  return ports;
}

/** 34 development cards: 20 Knights, 3 Road Building, 3 Year of Plenty, 3 Monopoly, 5 Victory Points. */
export function createBigDevDeck(rand = Math.random) {
  return shuffled(deckList(BIG_DEV_DECK), rand);
}
