// w81 3D board mockup: the position, as a plain object in the game's own scheme. hexes: axial q, r (pointy-top, r = row) in the order and with
// the ids of createBoardGeometry; nodes / edges: keyed by the ids of the same geometry, owner = seat. This is what a live game would hand over
// (hex.resource / number, node.owner / structure, edge.owner, ports, robberHexId). The position is the one of the 2D reference picture.
const T = { wood: "wood", brick: "brick", sheep: "sheep", wheat: "wheat", ore: "ore", desert: "desert" };
const row = (r, q0, list) => list.map(([resource, number], i) => ({ q: q0 + i, r, resource: T[resource], number: number ?? null }));
export const BOARD = {
  hexes: [
    ...row(-2, 0, [["wood", 5], ["sheep", 6], ["brick", 10]]),
    ...row(-1, -1, [["wheat", 8], ["wheat", 11], ["sheep", 5], ["wood", 8]]),
    ...row(0, -2, [["ore", 4], ["brick", 10], ["wood", 9], ["brick", 3], ["ore", 3]]),
    ...row(1, -2, [["sheep", 2], ["wheat", 9], ["ore", 12], ["desert"]]),
    ...row(2, -2, [["wheat", 11], ["sheep", 6], ["wood", 4]]),
  ],
  players: [{ seat: 0, color: "red" }, { seat: 1, color: "blue" }, { seat: 2, color: "orange" }, { seat: 3, color: "green" }],
  robber: [0, -2], // q, r
  // corners as [q, r, i]: corner i of a hex, i = 0..5 as in getHexCorners (0 = upper right, clockwise: 1 lower right, 2 bottom, 3 lower left, 4 upper left, 5 top)
  towns: [
    [0, "settlement", [0, -2, 5]], [0, "settlement", [0, -2, 3]], [0, "settlement", [1, -1, 0]],
    [1, "settlement", [2, -1, 0]], [1, "city", [-1, 0, 4]], [1, "city", [1, 0, 0]], [1, "settlement", [2, 0, 1]],
    [2, "city", [0, -2, 1]], [2, "settlement", [-1, 1, 1]],
    [3, "settlement", [0, 0, 0]], [3, "settlement", [-1, 1, 5]], [3, "settlement", [-2, 1, 1]],
  ],
  // sides as [q, r, i]: side i runs from corner i to corner i + 1
  roads: [
    [0, [0, -2, 4]], [0, [0, -2, 3]], [0, [1, -1, 0]],
    [1, [-1, 0, 4]], [1, [2, -1, 0]], [1, [2, 0, 4]], [1, [2, 0, 5]], [1, [2, 0, 0]],
    [2, [1, -2, 2]], [2, [-1, 1, 0]],
    [3, [1, 0, 4]], [3, [-1, 1, 4]], [3, [-1, 1, 5]], [3, [-1, 1, 3]], [3, [-2, 2, 5]], [3, [-2, 2, 0]],
  ],
  ports: [
    ["any", [0, -2, 5]], ["any", [2, -2, 4]], ["wheat", [2, -1, 0]], ["ore", [2, 0, 1]], ["any", [0, 2, 0]],
    ["brick", [-1, 2, 2]], ["wood", [-2, 2, 3]], ["sheep", [-2, 0, 2]], ["any", [-1, -1, 4]],
  ],
};

/** Puts the position on a geometry of createBoardGeometry, exactly the fields a live game has. */
export function applyBoard(geo, B = BOARD) {
  const at = (q, r) => geo.hexes.find((h) => h.q === q && h.r === r);
  B.hexes.forEach((h) => Object.assign(at(h.q, h.r), { resource: h.resource, number: h.number }));
  B.towns.forEach(([seat, structure, [q, r, i]]) => Object.assign(geo.nodes[at(q, r).nodes[i]], { owner: seat, structure }));
  B.roads.forEach(([seat, [q, r, i]]) => { geo.edges[at(q, r).edges[i]].owner = seat; });
  const ports = B.ports.map(([type, [q, r, i]]) => { const e = geo.edges[at(q, r).edges[i]]; return { edgeId: e.id, type, nodes: e.nodes }; });
  return { geometry: geo, players: B.players, ports, robberHexId: at(...B.robber).id };
}
