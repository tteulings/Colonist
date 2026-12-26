// w111 the letters of a review step (A, B, the class badge) never lie over a harbour sign, without a browser: node tests/marks-signs-w111.mjs   ROUNDS=2 (maps of each kind)
// The real rvMarks() of src/review-game.js on real maps: every corner and road at a harbour and its tile as B, and as A, on the drawn board (whole and zoomed in as a step does) and on a tilted 3D frame.
globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.window ||= globalThis; globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
const { bootCore } = await import("../src/sim/node.js"), { rvMarks, rvPos, signsAt } = await import("../src/review-game.js"), { harbourBadges, harbourScale } = await import("../src/themes/art-util.js");
let sd = 7; Math.random = () => { sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; // the same maps every time
const g = bootCore({ fresh: true }), W = 336, H = 330; let n = 0, bad = 0, near = 0, two = 0; const seen = {};
const fitted = (G, k) => { const xs = G.hexes.map((h) => h.center.x), ys = G.hexes.map((h) => h.center.y), m = G.hexSize * 1.6, x0 = Math.min(...xs) - m, x1 = Math.max(...xs) + m, y0 = Math.min(...ys) - m, y1 = Math.max(...ys) + m, scale = Math.min(W / (x1 - x0), H / (y1 - y0)) * k; return { scale, offsetX: W / 2 - ((x0 + x1) / 2) * scale, offsetY: H / 2 - ((y0 + y1) / 2) * scale }; };
for (const board of ["island", "double", "seafarers"]) for (let round = 0; round < +(process.env.ROUNDS || 2); round++) {
  g.settings = { ...g.settings, board }; g.resetGame(); const G = g.geometry; if (!G?.hexes?.length || !g.ports?.length) { console.log("no board", board); bad++; break; }
  seen[board] = [...(seen[board] || []), `${G.hexes.length} tiles ${g.ports.length} harbours ${g.ports[0].edgeId}`]; for (const mode of ["whole", "zoomed", "3d", "table"]) {
    const in3d = mode === "3d" || mode === "table", V = fitted(G, mode === "zoomed" ? 1.7 : 1), sq = in3d ? 0.78 : 1, S = Object.create(g); Object.assign(S, { isMobileLayout: true, view: V, _hScale: null });
    S._rpXY = (p) => [p.x * V.scale + V.offsetX, (p.y * V.scale + V.offsetY - H / 2) * sq + H / 2]; S._rpU = () => V.scale; const u = G.hexSize / 100, hs = G.hexSize * V.scale;
    const boxes = harbourBadges(S, harbourScale(S)).map((q) => { const [x, y] = S._rpXY({ x: G.centerX + q.x * u, y: G.centerY + q.y * u }), k = (u * V.scale) / 2; return in3d ? { x, y, w: Math.max(10, hs * 0.5), h: Math.max(7, hs * 0.3) } : { x, y, w: q.w * k, h: q.h * k }; });
    S._b3d = in3d ? { style: mode === "table" ? "table" : "world", lent: { up: true, box: { getBoundingClientRect: () => ({ width: W, height: H }) } }, signBoxes: () => boxes } : null; if (JSON.stringify(signsAt(S).map((q) => Math.round(q.x))) !== JSON.stringify(boxes.map((q) => Math.round(q.x)))) { bad++; console.log("XX the signs are elsewhere", board, mode); }
    const foci = g.ports.flatMap((p) => { const e = G.edges[p.edgeId]; return [{ edge: p.edgeId }, ...e.nodes.map((node) => ({ node })), ...e.hexIds.filter((h) => G.hexes[h].resource !== "sea").map((hex) => ({ hex }))]; }), far = { node: G.nodes.find((q) => q.adjacentHexes.length === 3).id };
    for (const [i, f] of foci.entries()) for (const [A, B] of [[null, f], [far, f], [f, far], [foci[(i + 1) % foci.length], f]]) for (const cls of ["great", null]) {
      const svg = rvMarks(S, { cls, same: !A, x: {} }, A, B), L = [...svg.matchAll(/<g transform="translate\(([-\d.]+) ([-\d.]+)\)"><circle r="([\d.]+)"[^>]*\/><text[^>]*>([^<]*)/g)].map((m) => ({ x: +m[1], y: +m[2], r: +m[3], t: m[4] })); n += L.length; seen[mode] = (seen[mode] || 0) + L.length;
      const p = S._rpXY(rvPos(G, B)); if (boxes.some((s) => Math.hypot(p[0] + 13 - s.x, p[1] - 13 - s.y) < 22)) near++;
      const over = L.filter((l) => boxes.some((s) => Math.hypot(Math.max(0, Math.abs(l.x - s.x) - s.w), Math.max(0, Math.abs(l.y - s.y) - s.h)) < l.r - 0.5)); if (over.length) { bad += over.length; if (bad < 12) console.log("XX", board, mode, JSON.stringify({ A, B }), over.map((l) => l.t).join()); }
      two += L.filter((a, j) => L.slice(j + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 2)).length;
    }
  }
}
console.log(`${n} letters (${["whole", "zoomed", "3d", "table"].map((k) => `${k} ${seen[k]}`).join(", ")}; ${["island", "double", "seafarers"].map((k) => new Set(seen[k]).size + " different " + k).join(", ")}), ${near} beside a harbour sign, ${bad} over one, ${two} over each other`); process.exit(bad || !near || n < 5000 ? 1 : 0);
