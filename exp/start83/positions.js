// w83 mockup: one fixed position per map for the pictures on the map cards (used by variant A, drawn, and variant B, the 3D pictures).
// The boards come from the game's own makeBoard (fixed seeds); the houses, roads and the harbour are put near hand-picked points.
import { makeBoard } from "../../src/sim/index.js";
export const IDS = ["island", "fog", "double", "seafarers", "lake", "isthmus", "shape", "randsea"];
const SEED = { island: 5, fog: 3, double: 4, seafarers: 7, lake: 9, isthmus: 2, shape: 3, randsea: 5 };
// targets in hex units from the middle of the land: [seat, structure, x, y]; road: from one town to the next
const TOWNS = {
  island: [[0, "city", -1.7, -1], [0, "settlement", -0.9, 1.5], [1, "settlement", 1.7, 1], [1, "settlement", 0.9, -1.5]],
  fog: [[0, "city", -1.7, 0.5], [0, "settlement", 0, 0.9], [1, "settlement", 2.6, -0.5]],
  double: [[0, "city", -2.6, -1], [0, "settlement", -1.7, 1.5], [1, "settlement", 2.6, 1], [1, "city", 1.7, -2], [2, "settlement", 0, 3.5]],
  seafarers: [[0, "city", -1, -2], [0, "settlement", 0.8, -1], [1, "settlement", 2.6, 3.6]],
  lake: [[0, "city", -1.7, 1], [0, "settlement", -1.7, -1], [1, "settlement", 1.7, -1], [1, "settlement", 0.9, 2.5]],
  isthmus: [[0, "city", 0, -1], [0, "settlement", -1.7, -2.4], [1, "settlement", 0, 1], [1, "settlement", 1.8, 2.4]],
  shape: [[0, "city", -1, 0.5], [0, "settlement", 1, -1], [1, "settlement", 3.4, -1.2]],
  randsea: [[0, "city", -1, -1], [0, "settlement", 1, 1], [1, "settlement", 4.6, 0]],
};
const PORT = { island: [2.6, -2], fog: [9, 9], double: [4, 2.6], seafarers: [-3, 0], lake: [3, 0], isthmus: [2, -2], shape: [0, 3], randsea: [0, 4] };
export function deal(id, seed = SEED[id]) {
  const kind = { island: "classic", lake: "map:lake", isthmus: "map:isthmus", shape: "random-shape", seafarers: "sea:newShores", randsea: "sea-random", double: "classic-double", fog: "fog" }[id];
  return makeBoard({ kind, seed, players: 4, map: "balanced", ...(id === "shape" || id === "randsea" ? { mapSeed: seed } : {}) });
}
const SHIPS = { seafarers: [[0, 1.6, 1.9], [1, -3.6, 2.6], [0, -5, -2]], randsea: [[0, 3.2, -0.4], [1, -3.4, -1], [1, 2.4, 3.4]] }; // [seat, x, y]
/** { id, board, hexes, nodes, edges, ports, port } with x, y in hex sizes from the middle of the land. */
export function position(id, seed) {
  const b = deal(id, seed), G = b.geometry, s = G.hexSize, band = b.band && new Set(b.band);
  if (band) b.hexes.forEach((h) => { if (!band.has(h.id)) { h.resource = "fog"; h.number = null; h.lake = false; } });
  const land = b.hexes.filter((h) => h.resource !== "sea"), mid = (k) => (Math.min(...land.map((h) => h.center[k])) + Math.max(...land.map((h) => h.center[k]))) / 2, ox = mid("x"), oy = mid("y");
  const X = (p) => (p.x - ox) / s, Y = (p) => (p.y - oy) / s;
  const hexes = b.hexes.map((h) => ({ id: h.id, x: X(h.center), y: Y(h.center), resource: h.resource, number: h.number, lake: !!h.lake, nodes: h.nodes, edges: h.edges }));
  const nodes = G.nodes.map((n) => ({ id: n.id, x: X(n), y: Y(n), owner: null, structure: null, neighbors: n.neighbors, adjacentHexes: n.adjacentHexes }));
  const edges = G.edges.map((e) => ({ id: e.id, nodes: e.nodes, hexIds: e.hexIds, owner: null, ship: false }));
  const solid = (i) => !["sea", "fog"].includes(hexes[i].resource) && !hexes[i].lake, dry = (n) => n.adjacentHexes.filter(solid).length, placed = [];
  TOWNS[id].forEach(([seat, structure, x, y]) => {
    const free = nodes.filter((n) => dry(n) >= 1 && !n.structure && !n.neighbors.some((i) => nodes[i].structure)).sort((a, c) => Math.hypot(a.x - x, a.y - y) - Math.hypot(c.x - x, c.y - y));
    Object.assign(free[0], { owner: seat, structure }); placed.push(free[0]);
  });
  const road = (A, B) => { // the shortest way over land that no other seat's town blocks
    const from = new Map([[A.id, null]]), q = [A.id];
    while (q.length) { const i = q.shift(); if (i === B.id) break; nodes[i].neighbors.forEach((j) => { const e = edges.find((k) => k.nodes.includes(i) && k.nodes.includes(j)); if (!from.has(j) && e.hexIds.some(solid) && e.owner == null && (nodes[j].owner ?? A.owner) === A.owner) { from.set(j, i); q.push(j); } }); }
    if (from.has(B.id)) for (let j = B.id; from.get(j) != null; j = from.get(j)) edges.find((k) => k.nodes.includes(j) && k.nodes.includes(from.get(j))).owner = A.owner;
  };
  for (let i = 1; i < placed.length; i += 1) if (placed[i].owner === placed[i - 1].owner) road(placed[i - 1], placed[i]);
  (SHIPS[id] || []).forEach(([seat, x, y]) => { const d = (e) => { const [a, c] = e.nodes.map((i) => nodes[i]); return Math.hypot((a.x + c.x) / 2 - x, (a.y + c.y) / 2 - y); }; Object.assign(edges.filter((e) => e.owner == null && e.hexIds.every((i) => hexes[i].resource === "sea")).sort((a, c) => d(a) - d(c))[0], { owner: seat, ship: true }); });
  const ports = (b.ports || []).filter((p) => edges[p.edgeId].hexIds.some(solid)).map((p) => { const [a, c] = edges[p.edgeId].nodes.map((i) => nodes[i]); return { edgeId: p.edgeId, type: p.type, x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }; });
  const [px, py] = PORT[id], port = [...ports].sort((a, c) => Math.hypot(a.x - px, a.y - py) - Math.hypot(c.x - px, c.y - py))[0] || null;
  return { id, hexes, nodes, edges, ports, port, robber: b.robber };
}
