// w92 the seasonal look on the 3D boards, in small parts that any 3D board can use (the island, the realistic world, the game table).
// Everything is built into the meshes (vertex colours, the LAMP kind that glows at night): no extra draw calls, nothing moves.
// Read look() when a mesh is built; when the setting changes the board is built again (board3d-view.js seasonChanged()).
//   look3d()                          the season or null (season.js look())
//   snowLine(base)                    the height (0..1 of a peak) above which a mountain is white
//   groundSnow(kind, x, z, id, c)     a few still patches of snow on forest and mountain ground (c: the Color there; returns a Color)
//   decoratedFir(b, X, y, Z, s = 1)   the decorated fir: three snowy tiers, baubles and lights (LAMP), a star; foot at (X, y, Z)
//   roofSnow(b, o)                    snow on a house roof: o = { gable: true, W, H, R, D, z0 } or { hip: true, W, H, R, f }
//   gableLights(b, W, H, R, z)        a string of tiny warm lights along a front gable (LAMP)
import { OctahedronGeometry } from "../vendor/three-board3d.js";
import { M, col, cone, cyl, ico, gable, LAMP, SNOW3 } from "./geo.js";
import { look } from "../themes/season.js";

export const look3d = () => look();
export { SNOW3 };
const BULBS = ["#FFD86E", "#FF9F5A", "#FFF0B5", "#F2614A"];

export const snowLine = (base) => (look()?.snow ? Math.min(base, 0.44) : base);

export function groundSnow(kind, x, z, id, c) {
  if (!look()?.snow || (kind !== "wood" && kind !== "ore")) return c;
  return Math.sin(x * 7.1 + id * 2.3) * Math.cos(z * 6.3 - id) > 0.62 - (kind === "ore" ? 0.12 : 0) ? c.clone().lerp(col("#F2F6F9"), 0.82) : c;
}

export function decoratedFir(b, X, y, Z, s = 1) {
  b.add(cyl(0.018 * s, 0.022 * s, 0.06 * s, 6), M(X, y + 0.03 * s, Z), "#6B4A2E");
  [[0.13, 0.17, 0.13], [0.1, 0.15, 0.22], [0.066, 0.13, 0.31]].forEach(([r, hh, yy], i) => b.add(cone(r * s, hh * s, 8), M(X, y + yy * s, Z, i * 0.4), (cx, cy) => (cy > hh * s * 0.18 ? SNOW3 : ["#2E7A44", "#33844A", "#3C9052"][i])));
  b.add(new OctahedronGeometry(0.022 * s), M(X, y + 0.395 * s, Z, 0.4), "#FFD45A", LAMP);
  for (let k = 0; k < 14; k += 1) { const a = k * 2.4, t = (k % 7) / 7, rr = (0.11 - t * 0.075) * s, yy = (0.09 + t * 0.24 + (k > 6 ? 0.012 : 0)) * s; b.add(ico(0.0085 * s), M(X + Math.cos(a) * rr, y + yy, Z + Math.sin(a) * rr), ["#FFD86E", "#C8402E", "#FFF0B5", "#E0B43A", "#FF9F5A"][k % 5], LAMP); }
}

export function roofSnow(b, o) {
  if (o.gable) { const rise = o.R - o.H; b.add(gable(o.W * 0.52 + 0.006, 0.003, rise * 0.5 + 0.006, o.D), M(0, o.H - 0.004 + 0.005 + rise * 0.48, o.z0 || 0), SNOW3); return; }
  const x = o.W / 2 + 0.009, z = o.f + 0.009, r = 0.028, y0 = o.H + (o.R - o.H) * 0.55, s = 0.45, w = x * s + r * (1 - s);
  b.quad([-w, y0, z * s], [w, y0, z * s], [r, o.R + 0.003, 0], [-r, o.R + 0.003, 0], col(SNOW3)); b.quad([w, y0, -z * s], [-w, y0, -z * s], [-r, o.R + 0.003, 0], [r, o.R + 0.003, 0], col(SNOW3));
}

export function gableLights(b, W, H, R, z) {
  [0.12, 0.34, 0.56, 0.78].forEach((t, i) => [-1, 1].forEach((sd) => b.add(ico(0.0042), M(sd * (W / 2) * (1 - t), H + (R - H) * t - 0.004, z), BULBS[(i + (sd > 0 ? 2 : 0)) % 4], LAMP)));
}
