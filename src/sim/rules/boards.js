// Boards: one seeded generator interface for every board the game deals (S2b).
//
//   makeBoard({ kind, seed | rng, players, map, mapSeed, width, height }) -> { kind, board, players, big, mapSeed, shape, layout, geometry,
//                                                                               hexes, ports, robber, pirate, rng }
//
// kind: "classic" (the 19-hex island; 5-6 players: the 30-hex island of the extension), "classic-double" (the Big board, 38 hexes, 3-6
// players: ./double-board.js), "fog" (w81 Fog, a 55-hex frame with a random 30-hex island, 3-4 players, ./fog-board.js: dealt face up, band = the clear hexes), "map:lake", "map:isthmus", "random-shape",
// "sea:newShores" (the fixed Seafarers scenario "Heading for New Shores") or "sea-random" (Random Seafarers). The settings ids of the game
// ("island", "lake", "isthmus", "shape", "seafarers", "randsea") are accepted too (boardKindFor maps them). map: "random" | "balanced" |
// "beginner" (the tile mode of settings.map). players: 2-6 on the classic island, 2-4 on every other board (what normalizeSettings allows;
// anything else is refused, never silently clamped). mapSeed: pick the shape / archipelago directly instead of drawing it from the stream.
//
// Randomness: every draw goes through ONE generator, `rng` if given (a game passes its own stream so it keeps drawing exactly what it drew
// before), else mulberry32(seed). The draws are the game's own, in the game's order (src/game.js resetGame): the shape seed (Random shape /
// Random Seafarers), then the tiles, then the harbours. So makeBoard({ kind, seed }) deals the same board as a game reset right after
// Math.random = mulberry32(seed) (newGame, the AI Lab and the golden games seed it that way), and the next value of the returned `rng` is the
// game's next draw (it shuffles the development deck next). tests/sim-fp.mjs (part "boards") checks both for every kind x 3 seeds.
//
// The classic generators below (createBoardGeometry, assignTiles, assignPorts and their helpers) are a copy of the functions of the same name
// in src/game.js, with the random source passed in; game.js still uses its own until lane R makes resetGame call makeBoard (R2). Until then
// sim-fp's "boards" part is the check that the two stay the same. The 5-6 island (./six-board.js), the map boards (./maps.js), Random
// Seafarers (./seafarers/randsea.js) and the Seafarers harbours / tiles below are the game's only copies (src/seafarers/ui.js calls them).
import { RESOURCES } from "../core/constants.js";
import { mulberry32 } from "../core/state.js";
import { mapLayout, newShapeSeed, randomShapeHexes, assignMapTiles, assignMapPorts } from "./maps.js";
import { bigAxialHexes, BIG_CENTER_SHIFT, assignBigTiles, assignBigPorts, isBigTable } from "./six-board.js";
import { layoutHexes, mainCenter, ISLAND_TILES, PIRATE_START } from "./seafarers/scenario.js";
import { doubleAxialHexes, assignDoubleTiles, assignDoublePorts } from "./double-board.js";
import { randSeaMap, randSeaLayout } from "./seafarers/randsea.js";
import { fogAxialHexes, assignFogTiles, assignFogPorts, fogBandIds } from "./fog-board.js";

/** The board kinds makeBoard deals, by the game's settings.board id. */
export const BOARD_KINDS = { island: "classic", lake: "map:lake", isthmus: "map:isthmus", shape: "random-shape", seafarers: "sea:newShores", randsea: "sea-random", double: "classic-double", fog: "fog" };
const BOARD_OF = Object.fromEntries(Object.entries(BOARD_KINDS).map(([b, k]) => [k, b]));
/** settings.board (or a kind) -> the makeBoard kind; null when unknown. */
export const boardKindFor = (b) => BOARD_KINDS[b] ?? (BOARD_OF[b] ? b : null);
/** The seat range a board kind is dealt for (the game's normalizeSettings: Seafarers and the map boards seat 2-4). */
export const boardPlayers = (kind) => (boardKindFor(kind) === "classic" ? [2, 6] : boardKindFor(kind) === "classic-double" ? [3, 6] : boardKindFor(kind) === "fog" ? [3, 4] : [2, 4]);

// ── the classic island: a copy of src/game.js (createBoardGeometry, assignTiles, assignPorts), the random source passed in ──
const SQRT3 = Math.sqrt(3);
const BOARD_RADIUS = 2;
const pointKey = (point) => `${Math.round(point.x * 10) / 10},${Math.round(point.y * 10) / 10}`;
const edgeKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const axialToPixel = (q, r, size, cx, cy) => ({ x: cx + size * SQRT3 * (q + r / 2), y: cy + size * 1.5 * r });
function getHexCorners(center, size) {
  const corners = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = ((60 * i - 30) * Math.PI) / 180;
    corners.push({ x: center.x + size * Math.cos(angle), y: center.y + size * Math.sin(angle) });
  }
  return corners;
}
function createAxialHexes(radius) {
  const hexes = [];
  for (let q = -radius; q <= radius; q += 1) for (let r = -radius; r <= radius; r += 1) if (Math.abs(-q - r) <= radius) hexes.push({ q, r });
  return hexes;
}
function shuffle(list, rand) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * The board's geometry (hexes, corners = nodes, sides = edges) in canvas pixels. layout: a hex list (Seafarers, a map board) or null for the
 * classic 19 hexes; big: the 30-hex 5-6 player island; shaped: a map board (centred in the frame, smaller hexes above 5 rows).
 */
export function createBoardGeometry(canvasWidth, canvasHeight, layout = null, big = false, shaped = false) {
  const aspect = canvasWidth / canvasHeight;
  const wDiv = aspect < 1 ? 11 : 14.5;
  const hDiv = aspect < 1 ? 7.6 : 8.2;
  const shapeRows = shaped && layout ? Math.max(...layout.map((a) => a.r)) - Math.min(...layout.map((a) => a.r)) + 1 : 5;
  const hexSize = Math.min(canvasWidth / wDiv, canvasHeight / hDiv) * (big ? 5 / 7 : shapeRows > 5 ? 5 / shapeRows : 1);
  const centerX = canvasWidth * 0.46;
  const centerY = canvasHeight * 0.5;
  const nodeByKey = new Map(), edgeByKey = new Map();
  const nodes = [], edges = [], hexes = [];
  const createNode = (point) => {
    const key = pointKey(point);
    if (nodeByKey.has(key)) return nodeByKey.get(key);
    // v2.0.51 two hexes' copies of one corner can sit either side of a 0.1 px rounding boundary (seen on the 38-hex Big board at a
    // 360 px fit: two corners and a missing shared edge); a miss first looks for a corner within 0.05 px in the 8 neighbouring keys
    const kx = Math.round(point.x * 10), ky = Math.round(point.y * 10);
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
      const near = nodeByKey.get(`${(kx + dx) / 10},${(ky + dy) / 10}`);
      if (near !== undefined && Math.hypot(nodes[near].x - point.x, nodes[near].y - point.y) < 0.05) return near;
    }
    const id = nodes.length;
    nodes.push({ id, x: point.x, y: point.y, owner: null, structure: null, adjacentHexes: [], edgeIds: [], neighbors: [], ports: [] });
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
  if (shaped && layout) {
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
      if (!edges[edgeId].hexIds.includes(hexId)) edges[edgeId].hexIds.push(hexId);
    }
    nodeIds.forEach((nodeId) => nodes[nodeId].adjacentHexes.push(hexId));
    hexes.push({
      id: hexId, q: axial.q, r: axial.r, center, corners, nodes: nodeIds, edges: edgeIds, resource: null, number: null,
      ...(axial.kind ? { kind: axial.kind, key: axial.key, island: axial.island !== undefined ? axial.island : { L: 0, W: 1, S: 2, E: 3 }[axial.kind] ?? null } : {}),
      ...(axial.lake ? { lake: true } : {}), ...(axial.neck ? { neck: true } : {}),
    });
  }
  edges.forEach((edge) => {
    const [a, b] = edge.nodes;
    if (!nodes[a].neighbors.includes(b)) nodes[a].neighbors.push(b);
    if (!nodes[b].neighbors.includes(a)) nodes[b].neighbors.push(a);
  });
  return { hexSize, centerX, centerY, hexes, nodes, edges };
}

/** Official beginner layout, rows top to bottom (pointy-top hexes, rows = axial r). */
export const BEGINNER_LAYOUT = [
  ["ore", 10], ["sheep", 2], ["wood", 9],
  ["wheat", 12], ["brick", 6], ["sheep", 4], ["brick", 10],
  ["wheat", 9], ["wood", 11], ["desert", null], ["wood", 3], ["ore", 8],
  ["wood", 8], ["ore", 3], ["wheat", 4], ["sheep", 5],
  ["brick", 5], ["wheat", 6], ["sheep", 11],
];
function hexNeighborSets(geometry) {
  const hexNeighbors = geometry.hexes.map(() => new Set());
  geometry.edges.forEach((edge) => {
    if (edge.hexIds.length === 2) { hexNeighbors[edge.hexIds[0]].add(edge.hexIds[1]); hexNeighbors[edge.hexIds[1]].add(edge.hexIds[0]); }
  });
  return hexNeighbors;
}
const tokenPips = (number) => (number ? 6 - Math.abs(7 - number) : 0);

/** Tiles of the classic 19 hexes. mapMode "random" | "balanced" | "beginner". Returns the robber (desert) hex id. */
export function assignTiles(geometry, mapMode = "random", rand = Math.random) {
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
  if (mapMode === "balanced") return assignBalancedTiles(geometry, rand);
  return assignRandomTiles(geometry, rand);
}

// Fair map: no adjacent 6/8, no adjacent equal numbers or 2/12, no 3 same tiles in a cluster, every resource's pips close to its fair share.
function assignBalancedTiles(geometry, rand) {
  const hexNeighbors = hexNeighborSets(geometry);
  let best = null;
  let bestScore = Infinity;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    assignRandomTiles(geometry, rand);
    const hexes = geometry.hexes;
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
  if (best) geometry.hexes.forEach((hex, i) => { hex.resource = best[i].resource; hex.number = best[i].number; });
  geometry.hexes.forEach((hex) => { if (hex.resource === "desert") desertId = hex.id; });
  return desertId;
}

function assignRandomTiles(geometry, rand) {
  const resourcePool = ["wood", "wood", "wood", "wood", "brick", "brick", "brick", "sheep", "sheep", "sheep", "sheep", "wheat", "wheat", "wheat", "wheat", "ore", "ore", "ore", "desert"];
  const hexNeighbors = hexNeighborSets(geometry);
  let robberHexId = 0;
  for (let attempt = 0; attempt < 300; attempt++) { // no 3+ adjacent tiles of the same resource
    const resources = shuffle([...resourcePool], rand);
    let valid = true;
    geometry.hexes.forEach((hex, idx) => { hex.resource = resources[idx]; });
    for (let i = 0; i < geometry.hexes.length; i++) {
      const res = geometry.hexes[i].resource;
      if (res === "desert") continue;
      let sameCount = 0;
      for (const nid of hexNeighbors[i]) if (geometry.hexes[nid].resource === res) sameCount++;
      if (sameCount >= 2) { valid = false; break; }
    }
    if (valid) break;
  }
  geometry.hexes.forEach((hex, idx) => { if (hex.resource === "desert") { hex.number = null; robberHexId = idx; } });
  const numbers = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  const nonDesertHexIds = geometry.hexes.filter((h) => h.resource !== "desert").map((h) => h.id);
  for (let attempt = 0; attempt < 200; attempt++) { // 6 and 8 never adjacent
    const shuffled = shuffle([...numbers], rand);
    let valid = true;
    nonDesertHexIds.forEach((hexId, i) => { geometry.hexes[hexId].number = shuffled[i]; });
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

/** 9 harbours evenly spaced round the classic island's coast (4 x 3:1, one 2:1 of every kind). */
export function assignPorts(geometry, rand = Math.random) {
  const coastalEdges = geometry.edges.filter((edge) => edge.hexIds.length === 1);
  const cx = geometry.centerX;
  const cy = geometry.centerY;
  coastalEdges.forEach((edge) => {
    const p1 = geometry.nodes[edge.nodes[0]];
    const p2 = geometry.nodes[edge.nodes[1]];
    edge._angle = Math.atan2((p1.y + p2.y) / 2 - cy, (p1.x + p2.x) / 2 - cx);
  });
  coastalEdges.sort((a, b) => a._angle - b._angle);
  const totalCoastal = coastalEdges.length;
  const step = totalCoastal / 9;
  const offset = Math.floor(rand() * Math.floor(step));
  const chosen = [];
  for (let i = 0; i < 9; i++) chosen.push(coastalEdges[Math.floor(offset + i * step) % totalCoastal]);
  const portTypes = shuffle(["any", "any", "any", "any", "wood", "brick", "sheep", "wheat", "ore"], rand);
  const ports = [];
  chosen.forEach((edge, idx) => {
    const type = portTypes[idx];
    ports.push({ edgeId: edge.id, type, nodes: edge.nodes });
    edge.nodes.forEach((nodeId) => { geometry.nodes[nodeId].ports.push(type); });
  });
  return ports;
}

// ── Seafarers: the scenario's tiles and harbours, Random Seafarers' (src/seafarers/ui.js delegates here) ──

/**
 * New Shores tiles: the main island gets a basic 19-hex board in the chosen map mode (random / balanced / beginner, rulebook p. 8), the
 * small islands their 9 tiles (fixed for Beginner, shuffled otherwise with no 6/8 side by side and the two gold fields on different
 * islands). `mk` / `assign`: the geometry builder and classic tile dealer to use for the main island (the game passes its own).
 * Returns { robber (the desert), pirate (its start) }.
 */
export function seaAssignBoard(geo, mapMode, { mk = createBoardGeometry, assign = assignTiles, rand = Math.random } = {}) {
  const byQR = new Map(geo.hexes.map((h) => [`${h.q},${h.r}`, h]));
  const tmp = mk(1000, 1000);
  assign(tmp, mapMode);
  const c = mainCenter();
  let robber = 0;
  tmp.hexes.forEach((t) => {
    const h = byQR.get(`${t.q + c.q},${t.r + c.r}`);
    h.resource = t.resource; h.number = t.number;
    if (h.resource === "desert") robber = h.id;
  });
  geo.hexes.forEach((h) => { if (h.kind === "s") { h.resource = "sea"; h.number = null; } });
  const keys = Object.keys(ISLAND_TILES);
  let tiles = keys.map((k) => ISLAND_TILES[k]);
  if (mapMode !== "beginner") {
    const byKey = new Map(geo.hexes.map((h) => [h.key, h]));
    const nb = (k) => { const h = byKey.get(k); return geo.hexes.filter((o) => o.id !== h.id && o.island === h.island && o.island != null && Math.hypot(o.center.x - h.center.x, o.center.y - h.center.y) < geo.hexSize * 1.9); };
    for (let i = 0; i < 300; i += 1) {
      const terr = shuffle(tiles.map((t) => t[0]), rand), nums = shuffle(tiles.map((t) => t[1]), rand);
      const cand = keys.map((k, j) => [terr[j], nums[j]]);
      const at = new Map(keys.map((k, j) => [k, cand[j]]));
      const goldIsl = keys.filter((k) => at.get(k)[0] === "gold").map((k) => byKey.get(k).island);
      if (new Set(goldIsl).size < goldIsl.length) continue;
      const hot = keys.some((k) => [6, 8].includes(at.get(k)[1]) && nb(k).some((o) => [6, 8].includes(at.get(o.key)?.[1])));
      if (hot) continue;
      tiles = cand;
      break;
    }
  }
  keys.forEach((k, j) => { const h = geo.hexes.find((x) => x.key === k); h.resource = tiles[j][0]; h.number = tiles[j][1]; });
  return { robber, pirate: geo.hexes.find((h) => h.key === PIRATE_START).id };
}

/** Random Seafarers: the tiles, the robber (desert) and the pirate come from the seeded map's cells; nothing is drawn. { robber, pirate | null } */
export function seaAssignRand(geo, cells) {
  const byQR = new Map(geo.hexes.map((h) => [`${h.q},${h.r}`, h]));
  let robber = 0, pirate = null;
  cells.forEach((c) => {
    const h = byQR.get(`${c.q},${c.r}`);
    if (c.i < 0) { h.resource = "sea"; h.number = null; if (c.p) pirate = h.id; return; }
    h.resource = c.res; h.number = c.n ?? null;
    if (h.resource === "desert") robber = h.id;
  });
  return { robber, pirate };
}

/** New Shores harbours: 9 (5 x 2:1, 4 x 3:1) spread round the main island's coast (rulebook p. 8). */
export function seaPorts(geo, rand = Math.random) {
  const H = geo.hexes;
  const main = (id) => H[id].island === 0;
  const coast = geo.edges.filter((e) => e.hexIds.filter(main).length === 1 && e.hexIds.every((id) => main(id) || H[id].resource === "sea"));
  const mainH = H.filter((h) => h.island === 0);
  const cx = mainH.reduce((a, h) => a + h.center.x, 0) / mainH.length, cy = mainH.reduce((a, h) => a + h.center.y, 0) / mainH.length;
  coast.forEach((e) => { const a = geo.nodes[e.nodes[0]], b = geo.nodes[e.nodes[1]]; e._angle = Math.atan2((a.y + b.y) / 2 - cy, (a.x + b.x) / 2 - cx); });
  coast.sort((a, b) => a._angle - b._angle);
  const step = coast.length / 9, off = Math.floor(rand() * Math.floor(step));
  const types = shuffle(["any", "any", "any", "any", "wood", "brick", "sheep", "wheat", "ore"], rand);
  return Array.from({ length: 9 }, (_, i) => coast[Math.floor(off + i * step) % coast.length]).map((e, i) => {
    e.nodes.forEach((n) => geo.nodes[n].ports.push(types[i]));
    return { edgeId: e.id, type: types[i], nodes: e.nodes };
  });
}

/** Random Seafarers harbours: nine spread evenly round the home land's coast (every home island gets its share), seeded by the map (no stream draw). */
export function seaPortsRand(geo, mapSeed) {
  const H = geo.hexes, rand = mulberry32(((mapSeed || 1) ^ 0x9e3779b9) >>> 0);
  const main = (id) => H[id].island === 0;
  const coast = geo.edges.filter((e) => e.hexIds.filter(main).length === 1 && e.hexIds.every((id) => main(id) || H[id].resource === "sea"));
  const comp = new Map(); let nComp = 0; // home islands: connected groups of home hexes
  H.filter((h) => h.island === 0).forEach((h) => { if (comp.has(h.id)) return; const st = [h.id]; comp.set(h.id, nComp); while (st.length) { const i = st.pop(); H[i].edges.forEach((eid) => geo.edges[eid].hexIds.forEach((j) => { if (main(j) && !comp.has(j)) { comp.set(j, nComp); st.push(j); } })); } nComp += 1; });
  const cen = Array.from({ length: nComp }, (_, c) => { const hs = H.filter((h) => comp.get(h.id) === c); return { n: hs.length, x: hs.reduce((a, h) => a + h.center.x, 0) / hs.length, y: hs.reduce((a, h) => a + h.center.y, 0) / hs.length }; });
  coast.forEach((e) => { const c = comp.get(e.hexIds.find(main)), a = geo.nodes[e.nodes[0]], b = geo.nodes[e.nodes[1]]; e._c = c; e._angle = Math.atan2((a.y + b.y) / 2 - cen[c].y, (a.x + b.x) / 2 - cen[c].x); });
  coast.sort((a, b) => cen[b._c].n - cen[a._c].n || a._c - b._c || a._angle - b._angle);
  const step = coast.length / 9, off = Math.floor(rand() * Math.floor(step));
  const types = ["any", "any", "any", "any", "wood", "brick", "sheep", "wheat", "ore"];
  for (let i = types.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [types[i], types[j]] = [types[j], types[i]]; }
  const used = new Set(), picks = [];
  for (let i = 0; i < 9; i += 1) { // an edge that shares no corner with a harbour already placed
    let k = Math.floor(off + i * step);
    for (let t = 0; t < coast.length && coast[k % coast.length].nodes.some((n) => used.has(n)); t += 1) k += 1;
    const e = coast[k % coast.length]; e.nodes.forEach((n) => used.add(n)); picks.push(e);
  }
  return picks.map((e, i) => {
    e.nodes.forEach((n) => geo.nodes[n].ports.push(types[i]));
    return { edgeId: e.id, type: types[i], nodes: e.nodes };
  });
}

// ── the one entry ──

/** Deal a board. See the head of this file for the options and the guarantees. */
export function makeBoard({ kind = "classic", seed, rng, players = 4, map = "random", mapSeed = null, width = 1100, height = 560 } = {}) {
  const k = boardKindFor(kind);
  if (!k) throw new RangeError(`makeBoard: unknown board kind ${JSON.stringify(kind)} (one of ${Object.values(BOARD_KINDS).join(", ")})`);
  const [lo, hi] = boardPlayers(k);
  if (!(Number.isInteger(players) && players >= lo && players <= hi)) throw new RangeError(`makeBoard: ${k} is dealt for ${lo}-${hi} players, not ${players}`);
  if (!["random", "balanced", "beginner"].includes(map)) throw new RangeError(`makeBoard: map ${JSON.stringify(map)} is not random, balanced or beginner`);
  if (rng == null && seed == null) throw new TypeError("makeBoard: pass a seed (or rng, the stream to draw from)");
  const rand = rng ?? mulberry32(Number(seed) >>> 0);
  const board = BOARD_OF[k];
  const sea = k.startsWith("sea"), big = k === "classic" && isBigTable(players);
  let shape = null;
  if (k === "sea-random") { mapSeed = mapSeed ?? newShapeSeed(rand); shape = randSeaMap(mapSeed).cells; }
  else if (k === "random-shape") { mapSeed = mapSeed ?? newShapeSeed(rand); shape = randomShapeHexes(mapSeed); }
  else mapSeed = null;
  const seaLayout = k === "sea:newShores" ? layoutHexes() : k === "sea-random" ? randSeaLayout(shape) : null;
  const dbl = k === "classic-double"; // the Big board (./double-board.js): 38 hexes, centred and scaled like a map board's shape
  const fog = k === "fog"; // w81 Fog (./fog-board.js): a 55-hex frame, the true board (the game covers what lies under the fog, ./fog.js)
  const mapHexes = sea ? null : dbl ? doubleAxialHexes() : fog ? fogAxialHexes() : mapLayout(board, shape);
  const layout = seaLayout || mapHexes;
  const geometry = createBoardGeometry(width, height, layout, big, !!mapHexes);
  let robber, pirate = null;
  if (dbl) robber = assignDoubleTiles(geometry, map, rand);
  else if (fog) robber = assignFogTiles(geometry, map, rand);
  else if (k === "sea-random") ({ robber, pirate } = seaAssignRand(geometry, shape));
  else if (sea) ({ robber, pirate } = seaAssignBoard(geometry, map, { mk: createBoardGeometry, assign: (g, m) => assignTiles(g, m, rand), rand }));
  else robber = mapHexes ? assignMapTiles(geometry, map, rand) : big ? assignBigTiles(geometry, map, rand) : assignTiles(geometry, map, rand);
  const ports = fog ? assignFogPorts(geometry, rand) : dbl ? assignDoublePorts(geometry, rand) : k === "sea-random" ? seaPortsRand(geometry, mapSeed) : sea ? seaPorts(geometry, rand) : mapHexes ? assignMapPorts(geometry, rand) : big ? assignBigPorts(geometry, rand) : assignPorts(geometry, rand);
  return { kind: k, board, players, big, map, mapSeed, shape, layout, geometry, hexes: geometry.hexes, ports, robber, pirate, rng: rand, ...(fog ? { band: fogBandIds() } : {}) };
}
