// w99 3D board, the WORLD look: the ships of the players and the pirate. A hull with a broad band in the player's colour, and apart from it one big square sail that
// always looks toward you from the starting view, so that hull and sail both read on a small phone. The hem of the sail is unbleached cloth (dark for the white player).
import { Batch, M, col, box, cyl, SEAT, WINDOW } from "./geo.js";

const HEM = "#EFE3C4", WOOD = "#6E4A2E", DARK = "#4A3220", DECK = "#C79F6C", at = (x, l) => l[0] + (l[1] - l[0]) * x;
/** Half breadth, height of the rail and depth of the keel, from the stern (x = -.25) to the bow (.27). */
const RIBS = [[-0.25, 0.072, 0.124, 0.0], [-0.17, 0.094, 0.108, -0.03], [-0.05, 0.106, 0.090, -0.04], [0.08, 0.095, 0.090, -0.04], [0.19, 0.054, 0.104, -0.03], [0.27, 0.004, 0.124, 0.01]], RAIL = 0.66; // the rail is broad and in the colour of the player: you look down on it
/** The hull, its bow toward +x, the water at y = 0. */
export function hullGeo() {
  const b = new Batch(), shade = (s) => col("#fff").clone().multiplyScalar(s), wall = (p, q, f0, f1, c, mk) => [1, -1].forEach((s) => { const P = ([x, w, h, k], f) => [x, at(f, [k, h]), s * w * (0.62 + 0.38 * Math.min(1, f * 1.5))], a = P(p, f0), d = P(q, f0), e = P(q, f1), g = P(p, f1); if (s > 0) b.quad(a, d, e, g, c, mk); else b.quad(d, a, g, e, c, mk); });
  for (let i = 0; i + 1 < RIBS.length; i += 1) { const p = RIBS[i], q = RIBS[i + 1]; wall(p, q, 0, 0.42, col(WOOD), 0); wall(p, q, 0.42, 0.94, shade(1), SEAT); wall(p, q, 0.94, 1.06, col(HEM), 0); { const o = (r, s) => [r[0], r[2] + 0.008, s * r[1] * 1.02], n = (r, s) => [r[0], r[2] + 0.006, s * r[1] * RAIL]; b.quad(o(p, 1), o(q, 1), n(q, 1), n(p, 1), shade(1), SEAT); b.quad(n(p, -1), n(q, -1), o(q, -1), o(p, -1), shade(1), SEAT); } const y = (r) => r[2] - 0.012, w = (r) => r[1] * RAIL * 1.02; b.quad([p[0], y(p), w(p)], [q[0], y(q), w(q)], [q[0], y(q), -w(q)], [p[0], y(p), -w(p)], col(i % 2 ? DECK : "#BA915F"), 0); }
  { const [x, w, h, k] = RIBS[0], f = (y) => 0.62 + 0.38 * Math.min(1, (y - k) / (h - k) * 1.5); b.quad([x, k, -w * f(k)], [x, k, w * f(k)], [x, h, w], [x, h, -w], shade(0.8), SEAT); [-1, 1].forEach((s) => b.quad([x - 0.001, 0.062, s * 0.024 - 0.009], [x - 0.001, 0.062, s * 0.024 + 0.009], [x - 0.001, 0.084, s * 0.024 + 0.009], [x - 0.001, 0.084, s * 0.024 - 0.009], col("#2B2622"), WINDOW)); }
  b.add(box(0.085, 0.034, 0.112), M(-0.2, 0.105, 0), (x, y) => (y > 0.015 ? DECK : WOOD)); b.add(cyl(0.007, 0.010, 0.36, 6), M(0.02, 0.24, 0), DARK); b.add(cyl(0.004, 0.006, 0.12, 5), M(0.305, 0.135, 0, [0, 0, -1.15]), DARK); b.add(box(0.045, 0.02, 0.04), M(0.12, 0.07, 0), "#8A6038");
  return b.build();
}
const TALL = 0.25, FOOT = 0.14, belly = (u, v) => 0.075 * Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.8)) * (1 - 0.55 * (u * 2 - 1) ** 2);
/** A point of the sail: u 0..1 across, v 0..1 from the yard down. The yard lies at y = 0, so that the cloth can roll out; it leans back, for you look down on it. */
const cloth = (u, v, out = 0) => { const w = 0.145 + 0.03 * v, y = -v * TALL, z = belly(u, v) + out; return [(u * 2 - 1) * w, y * 0.88 + z * 0.42, -y * 0.42 + z * 0.88]; };
/** The sail, toward +z. black: the sail of the pirate, with a skull. */
export function sailOf(black) {
  const b = new Batch(), n = 6, m = 5, dark = col("#17151C"), white = col("#F2EBDC"); for (let i = 0; i < n; i += 1) for (let j = 0; j < m; j += 1) { const f = (a, w) => (a === 0 ? 0 : a === w ? 1 : 0.085 + 0.83 * (a - 1) / (w - 2)), [u0, u1, v0, v1] = [f(i, n), f(i + 1, n), f(j, m), f(j + 1, m)], hem = i === 0 || i === n - 1 || j === m - 1, c = black ? (hem ? col("#3A3640") : dark) : hem ? col(HEM) : col("#fff").clone().multiplyScalar(i % 2 ? 0.93 : 1), k = black || hem ? 0 : SEAT, a = cloth(u0, v1), d = cloth(u1, v1), e = cloth(u1, v0), g = cloth(u0, v0); b.quad(a, d, e, g, c, k); b.quad(d, a, g, e, c, k); }
  if (black) { const p = (x, y, o = 0.008) => cloth(0.5 + x, 0.46 - y, o), round = (x, y, rx, ry, c, o) => { for (let i = 0; i < 10; i += 1) { const q = (k) => p(x + Math.cos(k / 10 * Math.PI * 2) * rx, y + Math.sin(k / 10 * Math.PI * 2) * ry, o); b.tri(p(x, y, o), q(i), q(i + 1), c); } }, bar = (x0, y0, x1, y1, w) => { const l = Math.hypot(x1 - x0, y1 - y0), a = -(y1 - y0) / l * w, c = (x1 - x0) / l * w; b.quad(p(x0 - a, y0 - c), p(x1 - a, y1 - c), p(x1 + a, y1 + c), p(x0 + a, y0 + c), white); };
    bar(-0.27, -0.36, 0.27, -0.06, 0.03); bar(-0.27, -0.06, 0.27, -0.36, 0.03); round(0, 0.09, 0.21, 0.21, white, 0.012); b.quad(p(-0.11, -0.19, 0.012), p(0.11, -0.19, 0.012), p(0.11, 0, 0.012), p(-0.11, 0, 0.012), white); [-1, 1].forEach((s) => round(s * 0.085, 0.07, 0.055, 0.065, dark, 0.016)); }
  b.add(cyl(0.007, 0.007, 0.33, 5), M(0, 0, 0, [0, 0, Math.PI / 2]), DARK); return b.build();
}
/** Where the yard hangs on the mast. */
export const YARD = [0.02, FOOT + TALL * 0.9, 0];
