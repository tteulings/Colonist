// w99 Where the Christmas tree may stand on its tile: the tree and its star, as the camera sees them, stay inside the tile, clear of its
// corners and edges (the roads and towns there) and of the number. The tree hides the ground behind it up to about its own height
// (the camera looks down at about 48 degrees), so that strip counts too. It prefers the side behind the number, and the tree gets smaller
// before it may stick out. Plain numbers only: no three.js, so a node test can check it.

/** Where the trees of the board stand now (board units, by hex id): for the tests. */
export const placed = new Map();

/** The tree's outline on the ground as the camera sees it, for a tree of scale s at (x, z): circles from its foot to its star. */
export function treeShadow(x, z, s, hs, hc) {
  const H = 0.505 * s; // the four tiers and the star of decoratedFir()
  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => ({ x: x - hs * t * H, z: z - hc * t * H, r: Math.max(0.05 * s, 0.135 * s * (1 - 0.85 * t)) }));
}

/**
 * The spot { x, z, s } for a tree on hex h (x, z relative to its centre), or null. corners: the hex's corners in the same units as h
 * (a corner is 1 from the middle). avoid: [{ x, z, r }] relative to the middle (the number, the robber). ok(x, z, s): any other test on the foot.
 * from: [x, z] candidates; the first scale from sMax down (by 8%) to sMin that has a spot wins, the one farthest back.
 */
export function treeSpot(h, corners, { sMax, sMin = sMax * 0.5, hs, hc, margin = 0.1, avoid = [], ok = () => true, from = null }) {
  const P = corners.map((n) => [n.x - h.x, n.z - h.z]).sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
  if (P.length < 3) return null;
  const sides = P.map((a, i) => { const b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; let nx = -dz / L, nz = dx / L; if (nx * -a[0] + nz * -a[1] < 0) { nx = -nx; nz = -nz; } return { a, nx, nz }; });
  const inside = (c, m) => sides.every(({ a, nx, nz }) => (c.x - a[0]) * nx + (c.z - a[1]) * nz >= c.r + m);
  const C = from || [0.2, 0.27, 0.34, 0.41, 0.48, 0.55, 0.62].flatMap((r) => Array.from({ length: 24 }, (_, k) => [Math.cos(k * Math.PI / 12) * r, Math.sin(k * Math.PI / 12) * r]));
  const back = ([x, z]) => x * hs + z * hc; // smaller: farther from the camera
  for (let s = sMax; s >= sMin - 1e-6; s *= 0.92) {
    const fit = C.filter(([x, z]) => ok(x, z, s) && treeShadow(x, z, s, hs, hc).every((c) => inside(c, margin) && avoid.every((o) => Math.hypot(c.x - o.x, c.z - o.z) >= c.r + o.r)));
    if (fit.length) { const [x, z] = fit.sort((a, b) => back(a) - back(b))[0]; placed.set(h.id, { x: h.x + x, z: h.z + z, s }); return { x, z, s }; }
  }
  return null;
}
