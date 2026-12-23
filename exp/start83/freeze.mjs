// w83: writes src/map-spots.js, the fixed positions on the map cards, from exp/start83/positions.js (so the start screen builds no board).   node exp/start83/freeze.mjs > src/map-spots.js
import { IDS, position } from "./positions.js";
const L = { wood: "w", sheep: "s", wheat: "h", brick: "b", ore: "o", gold: "g", desert: "d", lake: "l", fog: "f" }, n = (v) => Math.round(v * 100), out = {};
for (const id of IDS) {
  const p = position(id), land = p.hexes.filter((h) => h.resource !== "sea"), solid = (i) => { const h = p.hexes[i]; return h.resource !== "sea" && h.resource !== "fog" && !h.lake; };
  const xy = (e) => e.nodes.flatMap((i) => [n(p.nodes[i].x), n(p.nodes[i].y)]);
  const o = { land: land.map((h) => `${h.lake ? "l" : L[h.resource]}${n(h.x)},${n(h.y)}`).join(" "), towns: p.nodes.filter((v) => v.structure).sort((a, b) => a.y - b.y).map((v) => [v.owner, v.structure === "city" ? 1 : 0, n(v.x), n(v.y)]), roads: p.edges.filter((e) => e.owner != null && !e.ship).map((e) => [e.owner, ...xy(e)]) };
  if (p.port && id !== "fog") { const e = p.edges[p.port.edgeId], q = p.hexes[e.hexIds.find(solid)], l = Math.hypot(p.port.x - q.x, p.port.y - q.y); o.port = [...xy(e), n((p.port.x - q.x) / l), n((p.port.y - q.y) / l)]; }
  out[id] = o;
}
process.stdout.write(`// w83 the fixed positions on the map cards of the start screen (src/map-thumbs.js draws them): one real board of the game per map, kept as numbers so no
// board has to be made when the start screen opens. Written by exp/start83/freeze.mjs. In hundredths of a hex, from the middle of the land.
// land: terrain letter (w wood, s wool, h grain, b brick, o ore, g gold, d desert, l lake, f fog) + x,y. towns: [seat, city, x, y]. roads: [seat, x1, y1, x2, y2]. port: both corners and the way out to sea.
export const SPOTS = {\n${Object.entries(out).map(([k, v]) => `  ${k}: ${JSON.stringify(v).replace(/"(\w+)":/g, "$1: ")},`).join("\n")}\n};\n`);
