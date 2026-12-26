// w81 3D board: from the live game to the plain position the renderer draws. READ ONLY, and only what every player may see: the tiles, numbers and
// harbours of game.geometry / game.ports (in Fog an unfound tile is just "fog" there; game.fog's own maps are never touched), owners, roads, robber.
import { SEAT_PC_DAY } from "../themes/seats.js";
export { createBoard3D } from "./scene.js";
export { recall, keep } from "./pace.js";
/** A short text that changes when anything on the board changes. */
export function boardSig(g) {
  const G = g.geometry, th = g.theme; return [`${g.gameGen}:${boardKey(g)}`, G.hexes.map((h) => `${h.resource}${h.number ?? ""}${h.lake ? "l" : ""}`).join(), G.nodes.map((n) => (n.structure ? `${n.id}${n.structure[0]}${n.owner}` : "")).join(""), G.edges.map((e) => (e.owner != null ? `${e.id}${e.ship ? "s" : "r"}${e.owner}` : "")).join("."), g.robberHexId, g.sea?.pirateHexId, (g.ports || []).map((p) => p.edgeId + p.type).join(), g.players.map((p) => pcOf(th, p).base).join(), bonus(g).join()].join("|");
}
const pcOf = (th, p) => th.pc?.[th.seatKeys?.[p.id]] || th.seatPc?.[p.id] || SEAT_PC_DAY.blue, /* w84 Classic has only seatPc: 3D stopped there */ bonus = (g) => (g.sea?.bonusChips ? g.sea.bonusChips().map((b) => b.nodeId) : []);
export const seatColor = (g, p) => pcOf(g.theme, p).base;
// w97 The key of a board: a new one means new land. The game's own number (gameGen) also goes up when the same game is loaded again; while the tiles, numbers,
// harbours and the number of players are the ones last drawn, it is the same board and only the pieces are set again.
const ids = new WeakMap(); let made = 0, last = null; // last: the board drawn last
const face = (g) => [g.players.length, g.fog ? "fog" : "", g.geometry.nodes.length, ...g.geometry.hexes.map((h) => `${h.q},${h.r}${h.resource}${h.resource === "fog" ? "" : h.number ?? ""}${h.lake ? "l" : ""}`), ...(g.ports || []).map((p) => p.edgeId + p.type)].join();
export function boardKey(g) {
  const G = g.geometry; if (last && ((last.gen === g.gameGen && last.G === G) /* land found in the fog is no new board */ || last.face === face(g))) return last.key;
  if (!ids.has(G)) ids.set(G, (made += 1)); return `${g.gameGen}:${ids.get(G)}`;
}
let frame = null; // the middle of the board stays where it was when a game finds land in the fog
export function position(g) {
  const G = g.geometry, key = boardKey(g), s = G.hexSize; last = { key, gen: g.gameGen, G, face: face(g) }; if (frame?.key !== key) { const l = g.fog ? G.hexes : G.hexes.filter((h) => h.resource !== "sea"), xs = l.map((h) => h.center.x / s), ys = l.map((h) => h.center.y / s); frame = { key, x: (Math.min(...xs) + Math.max(...xs)) / 2 - G.hexes[0].center.x / s, y: (Math.min(...ys) + Math.max(...ys)) / 2 - G.hexes[0].center.y / s }; }
  const ox = G.hexes[0].center.x / s + frame.x, oy = G.hexes[0].center.y / s + frame.y, x = (p) => p.x / s - ox, z = (p) => p.y / s - oy, seats = []; g.players.forEach((p) => { const c = pcOf(g.theme, p); seats[p.id] = { base: c.base, dark: c.dark, light: c.light, line: c.line }; });
  return {
    key, mist: !!g.fog, hexes: G.hexes.map((h) => ({ id: h.id, x: x(h.center), z: z(h.center), resource: h.resource, number: h.resource === "fog" ? null : h.number, lake: !!h.lake, nodes: h.nodes, edges: h.edges })),
    nodes: G.nodes.map((n) => ({ id: n.id, x: x(n), z: z(n), owner: n.owner, structure: n.structure, neighbors: n.neighbors, adjacentHexes: n.adjacentHexes })), edges: G.edges.map((e) => ({ id: e.id, nodes: e.nodes, hexIds: e.hexIds, owner: e.owner, ship: !!e.ship })),
    ports: (g.ports || []).map((p) => ({ edgeId: p.edgeId, type: PORT[p.type] || "any" })), robber: g.robberHexId ?? null, pirate: g.sea?.pirateHexId ?? null, seats, bonus: bonus(g),
  };
}
const PORT = { wood: "wood", brick: "brick", sheep: "sheep", wheat: "wheat", ore: "ore" };
/** And back: the renderer's units to the game's. */
export function fromBoard(g, x, z) { const G = g.geometry, s = G.hexSize; if (frame?.key !== boardKey(g)) position(g); return { x: (x + G.hexes[0].center.x / s + frame.x) * s, y: (z + G.hexes[0].center.y / s + frame.y) * s }; }
/** World units of the game to the renderer's (hex size = 1). */
export function toBoard(g, x, y) { const G = g.geometry, s = G.hexSize; if (frame?.key !== boardKey(g)) position(g); return [x / s - G.hexes[0].center.x / s - frame.x, y / s - G.hexes[0].center.y / s - frame.y]; }
