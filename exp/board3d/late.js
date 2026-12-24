// A late game with six players on the large island, every place legal (two roads apart): the heaviest board the 3D view has to draw.
export function late(create) {
  const layout = [-3, -2, -1, 0, 1, 2, 3].flatMap((r) => Array.from({ length: 6 - Math.abs(r) }, (_, i) => ({ q: i - (5 - Math.abs(r)) / 2 - r / 2 - 0.5, r }))), G = create(1000, 1000, layout, true), res = ["wood", "sheep", "wheat", "brick", "ore"], num = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11], cols = ["red", "blue", "orange", "green", "ivory", "purple"];
  G.hexes.forEach((h, i) => Object.assign(h, i === 14 ? { resource: "desert", number: null } : { resource: res[(i * 7 + (i >> 2)) % 5], number: num[i % num.length] }));
  const count = Array(6).fill(0); let s = 0;
  G.nodes.forEach((n) => { if (s >= 34 || n.neighbors.some((i) => G.nodes[i].structure) || n.adjacentHexes.length < 2) return; n.owner = s % 6; n.structure = count[n.owner] < 3 ? "city" : "settlement"; count[n.owner] += 1; s += 1; });
  G.nodes.filter((n) => n.structure).forEach((n) => { let at = n; for (let k = 0; k < 3; k += 1) { const e = at.edgeIds.map((i) => G.edges[i]).find((q) => q.owner == null); if (!e) break; e.owner = n.owner; at = G.nodes[e.nodes.find((i) => i !== at.id)]; if (at.structure) break; } });
  // three players join two of their places by road, so that wagons drive here too
  [0, 1, 2, 3, 4, 5].map((seat) => {
    const mine = (i) => G.nodes[i].structure && G.nodes[i].owner === seat; let best = null;
    G.nodes.filter((n) => mine(n.id)).forEach((n) => { const from = new Map([[n.id, null]]), row = [n.id]; while (row.length) { const i = row.shift(); if (i !== n.id && G.nodes[i].structure) { if (mine(i)) { const way = [i]; while (from.get(way[0]) != null) way.unshift(from.get(way[0])); if (!best || way.length < best.length) best = way; } continue; } G.nodes[i].edgeIds.map((e) => G.edges[e]).filter((e) => e.owner == null || e.owner === seat).forEach((e) => { const o = e.nodes.find((q) => q !== i); if (!from.has(o)) { from.set(o, i); row.push(o); } }); } });
    return { seat, best };
  }).filter((o) => o.best).sort((a, b) => a.best.length - b.best.length).slice(0, 3).forEach(({ seat, best }) => { const E = best.slice(1).map((n, i) => G.edges.find((e) => e.nodes.includes(n) && e.nodes.includes(best[i]))); if (E.every((e) => e.owner == null || e.owner === seat)) E.forEach((e) => { e.owner = seat; }); });
  const ports = G.edges.filter((e) => e.hexIds.length === 1).filter((_, i) => i % 3 === 0).slice(0, 11).map((e, i) => ({ edgeId: e.id, type: ["any", "wood", "any", "brick", "sheep", "any", "wheat", "ore", "any", "any", "any"][i], nodes: e.nodes }));
  return { geometry: G, players: cols.map((color, seat) => ({ seat, color })), ports, robberHexId: 14 };
}
