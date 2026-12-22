// Towns and cities as small places, in two styles: A "knus" (cosy storybook) and B "haven" (neat harbour town). Everything goes into shared
// batches, so a style is a handful of draw calls however many towns there are. A place is laid out in its own frame: x to the right and z toward
// you in the starting view, mirrored (k = -1) for the corners whose roads point the other way, so the houses always stand between the roads.
import { BufferGeometry, Float32BufferAttribute, Vector3, TorusGeometry, ConeGeometry, SphereGeometry } from "three";
import { Batch, M, rng, col, mixc, box, cone, cyl, ico, lathe, gable, grown, pane, barrel, crate } from "./build3d.js";

const CREAM = "#F6EDD8", WOOD = "#A57A50", DARK = "#6E4C30", STONE = "#C9C0AC", STONE2 = "#A9A08E";
/** A closed solid from loose triangles, turned outward from a point inside it. */
class Solid {
  constructor(c) { this.c = c; this.p = []; this.k = []; }
  tri(a, b, d, color) {
    const n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
    const o = [0, 1, 2].reduce((s, i) => s + n[i] * ((a[i] + b[i] + d[i]) / 3 - this.c[i]), 0); if (o < 0) [b, d] = [d, b];
    this.p.push(...a, ...b, ...d); this.k.push(col(color));
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  into(S, m, e = 0.017) { const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(this.p, 3)); let i = 0; S.b.add(g, m, () => this.k[i++]); if (e) S.rim.add(grown(g, e), m, "#fff"); }
}
const solid = (S, g, m, color, e = 0.017) => { S.b.add(g, m, color); if (e) S.rim.add(grown(g, e), m, "#fff"); };

// ── style A: crooked cottages ──
/** A cottage with walls that bulge, a sagging, leaning roof with shingles and a round-topped door. Front at +z. */
function cottage(S, m, pc, { w = 0.26, d = 0.24, wall = 0.17, ridge = 0.38, lean = 0.03, smoke = false, seed = 1 }) {
  const { b, win } = S, rnd = rng(seed * 131), at = (...a) => m.clone().multiply(M(...a)), wallC = mixc(pc.light, pc.base, 0.5), W = new Solid([0, wall / 2, 0]);
  const ring = (y, s) => { const x = (w / 2) * s, z = (d / 2) * s, c = 0.035; return [[x, y, z - c], [x - c, y, z], [-x + c, y, z], [-x, y, z - c], [-x, y, -z + c], [-x + c, y, -z], [x - c, y, -z], [x, y, -z + c]]; }, R = [ring(-0.03, 0.93), ring(0.035, 0.96), ring(wall * 0.6, 1.02), ring(wall + 0.01, 1)];
  for (let l = 0; l < 3; l += 1) for (let i = 0; i < 8; i += 1) W.quad(R[l][i], R[l][(i + 1) % 8], R[l + 1][(i + 1) % 8], R[l + 1][i], l ? wallC : i % 2 ? STONE : STONE2);
  R[3].forEach((p, i) => W.tri(p, R[3][(i + 1) % 8], [0, wall + 0.01, 0], wallC)); W.into(S, m);
  // the roof: four bays of shingles per side that flare at the eaves and dip in the middle
  const roof = new Solid([lean * 0.3, wall + (ridge - wall) * 0.22, 0]), N = 4, row = [[0, 0], [0.3, 0.38], [0.62, 0.72], [1, 1]], jit = Array.from({ length: 5 }, () => (rnd() - 0.5) * 0.012);
  const P = (s, r, i) => { const t = (i / N) * 2 - 1, top = ridge + 0.035 * t * t + jit[i], e = w / 2 + 0.05, [u, v] = row[r]; return [s * u * e + lean * (1 - u), top + (wall - 0.03 + 0.015 * t * t - top) * v, t * (d / 2 + 0.045)]; };
  [-1, 1].forEach((s) => { for (let i = 0; i < N; i += 1) for (let r = 0; r < 3; r += 1) roof.quad(P(s, r, i), P(s, r, i + 1), P(s, r + 1, i + 1), P(s, r + 1, i), mixc(pc.base, (i + r) % 2 ? pc.light : pc.dark, (i + r) % 2 ? 0.2 : 0.22)); });
  [0, N].forEach((i) => { for (let r = 0; r < 3; r += 1) roof.quad(P(-1, r, i), P(1, r, i), P(1, r + 1, i), P(-1, r + 1, i), mixc(pc.light, pc.base, 0.25)); }); for (let i = 0; i < N; i += 1) roof.quad(P(-1, 3, i), P(1, 3, i), P(1, 3, i + 1), P(-1, 3, i + 1), pc.dark);
  roof.into(S, m, 0.013);
  // barge boards along the front gable, a beam, a round-topped door and small windows
  const zf = d / 2 + 0.049, bar = (A, B, c, k = 0.018) => { const L = Math.hypot(B[0] - A[0], B[1] - A[1]); b.add(box(L + 0.01, k, 0.014), at((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, zf, [0, 0, Math.atan2(B[1] - A[1], B[0] - A[0])]), c); };
  [-1, 1].forEach((s) => { for (let r = 0; r < 3; r += 1) bar(P(s, r, N), P(s, r + 1, N), CREAM); }); win.add(cyl(0.022, 0.022, 0.01, 8), at(lean * 0.5, wall + (ridge - wall) * 0.38, zf + 0.002, [Math.PI / 2, 0, 0]), "#fff"); b.add(new TorusGeometry(0.025, 0.006, 4, 9), at(lean * 0.5, wall + (ridge - wall) * 0.38, zf + 0.002), CREAM);
  const dx = -w * 0.16, dh = Math.min(0.1, wall * 0.62), f = d / 2 + 0.006; b.add(cyl(0.036, 0.036, 0.012, 10), at(dx, dh, f - 0.002, [Math.PI / 2, 0, 0]), CREAM); b.add(box(0.072, dh, 0.012), at(dx, dh / 2, f - 0.002), CREAM); b.add(cyl(0.027, 0.027, 0.014, 10), at(dx, dh, f + 0.002, [Math.PI / 2, 0, 0]), pc.line); b.add(box(0.054, dh, 0.014), at(dx, dh / 2, f + 0.002), pc.line); b.add(ico(0.006), at(dx + 0.016, dh * 0.75, f + 0.011), "#E7C15A");
  pane(b, win, at, w * 0.23, wall * 0.56, f, 0.05, 0.055, 0); b.add(box(0.07, 0.016, 0.024), at(w * 0.23, wall * 0.56 - 0.04, f + 0.01), "#8A5F38"); [-0.02, 0, 0.02].forEach((x, i) => b.add(ico(0.011), at(w * 0.23 + x, wall * 0.56 - 0.027, f + 0.013), ["#F2D04A", "#F08FA8", "#FFFFFF"][i]));
  [-1, 1].forEach((s) => pane(b, win, at, s * (w / 2 + 0.004), wall * 0.55, 0.01, 0.055, 0.06, s));
  if (!smoke) return null;
  const cx = w * 0.26, cy = ridge + 0.03, cm = at(cx, cy, -d * 0.2, [0, 0, -0.13]); solid(S, box(0.056, 0.2, 0.056), cm, "#B2583D", 0.013); b.add(box(0.074, 0.022, 0.074), cm.clone().multiply(M(0, 0.1, 0)), "#7E3524"); b.add(cyl(0.016, 0.02, 0.04, 7), cm.clone().multiply(M(0, 0.13, 0)), "#C9714E");
  return new Vector3(0, 0.16, 0).applyMatrix4(cm);
}
/** The city tower of style A: a plump round tower with a bent pointed hat. */
function roundTower(S, m, pc) {
  const { b, win } = S, at = (...a) => m.clone().multiply(M(...a)), T = new Solid([0, 0.34, 0]), hat = new Solid([0, 0.78, 0]), K = 10;
  const ring = (y, r, ox = 0) => Array.from({ length: K }, (_, i) => [Math.cos((i / K) * 6.2832) * r + ox, y, Math.sin((i / K) * 6.2832) * r]), L = [ring(-0.03, 0.108), ring(0.08, 0.1), ring(0.36, 0.088), ring(0.56, 0.094), ring(0.66, 0.112)], wallC = mixc(pc.light, pc.base, 0.5);
  for (let l = 0; l < 4; l += 1) for (let i = 0; i < K; i += 1) { const j = (i + 1) % K; T.quad(L[l][i], L[l][j], L[l + 1][j], L[l + 1][i], l === 0 ? (i % 2 ? STONE : STONE2) : l === 3 ? CREAM : wallC); } T.into(S, m);
  const Q = [ring(0.655, 0.15), ring(0.74, 0.108, 0.004), ring(0.87, 0.06, 0.016), ring(1.0, 0.024, 0.036), ring(1.07, 0.003, 0.058)];
  for (let l = 0; l < 4; l += 1) for (let i = 0; i < K; i += 1) { const j = (i + 1) % K; hat.quad(Q[l][i], Q[l][j], Q[l + 1][j], Q[l + 1][i], mixc(pc.base, (i + l) % 2 ? pc.light : pc.dark, 0.2)); } Q[0].forEach((p, i) => hat.tri(p, Q[0][(i + 1) % K], [0, 0.655, 0], pc.dark)); hat.into(S, m);
  [0, 1, 2, 3].forEach((q) => { const a = q * Math.PI / 2 + 0.2; win.add(box(0.036, 0.06, 0.014), at(Math.sin(a) * 0.093, 0.46, Math.cos(a) * 0.093, a), "#fff"); win.add(cyl(0.018, 0.018, 0.014, 8), at(Math.sin(a) * 0.093, 0.49, Math.cos(a) * 0.093, [Math.PI / 2, 0, -a]), "#fff"); b.add(box(0.056, 0.014, 0.024), at(Math.sin(a) * 0.095, 0.425, Math.cos(a) * 0.095, a), CREAM); });
  b.add(cyl(0.005, 0.006, 0.16, 5), at(0.058, 1.13, 0), DARK); b.add(ico(0.012), at(0.058, 1.215, 0), "#E7C15A");
  return new Vector3(0.062, 1.17, 0).applyMatrix4(m);
}

// ── style B: tall narrow gabled houses on a stone foot ──
/** A narrow house with a stepped gable in front, a steep roof behind it and windows in neat rows. */
function gableHouse(S, m, pc, { w = 0.16, d = 0.24, wall = 0.3, ridge = 0.46, smoke = false, tone = 0, floors = 2 }) {
  const { b, win } = S, at = (...a) => m.clone().multiply(M(...a)), base = mixc(pc.base, tone > 0 ? pc.light : pc.dark, Math.abs(tone)), f = d / 2 + 0.004;
  b.add(box(w + 0.022, 0.085, d + 0.022), at(0, 0.012, 0), STONE); b.add(box(w + 0.028, 0.012, d + 0.028), at(0, 0.058, 0), "#E3DAC4");
  solid(S, box(w, wall, d), at(0, wall / 2, 0), base); // the roof: a prism, slightly wider than the walls
  const up = gable(w + 0.028, 0.012, ridge - wall + 0.012, d - 0.02); solid(S, up, at(0, wall - 0.006, -0.012), (x, y, z) => (Math.abs(z) > d / 2 - 0.03 ? base : pc.light));
  const run = w / 2 + 0.014, rise = ridge - wall, an = Math.atan2(rise, run); [-1, 1].forEach((s) => [0.3, 0.62, 0.95].forEach((t) => b.add(box(0.01, 0.009, d - 0.02), at(s * run * t, ridge - rise * t + 0.01, -0.012, [0, 0, -s * an]), mixc(pc.light, pc.base, 0.6))));
  // the stepped gable with light coping stones
  const st = 4, sh = (rise + 0.035) / st; for (let i = 0; i < st; i += 1) { const sw = w * (1 - i * 0.235) + 0.004, sy = wall + sh * i; solid(S, box(sw, sh + 0.004, 0.034), at(0, sy + sh / 2, d / 2 - 0.012), base, 0); b.add(box(sw + 0.008, 0.007, 0.04), at(0, sy + sh, d / 2 - 0.012), CREAM); }
   win.add(cyl(0.016, 0.016, 0.01, 8), at(0, wall + rise * 0.42, d / 2 + 0.007, [Math.PI / 2, 0, 0]), "#fff"); b.add(new TorusGeometry(0.019, 0.005, 4, 8), at(0, wall + rise * 0.42, d / 2 + 0.008), CREAM);
  const fh = (wall - 0.07) / floors; for (let i = 0; i < floors; i += 1) [-1, 1].forEach((s) => { if (i === 0 && s < 0) return; const y = 0.07 + fh * (i + 0.52), x = s * w * 0.24, ww = w * 0.22, h = Math.min(0.075, fh * 0.58); b.add(box(ww + 0.012, h + 0.012, 0.01), at(x, y, f - 0.002), CREAM); win.add(box(ww, h, 0.012), at(x, y, f), "#fff"); b.add(box(0.005, h, 0.016), at(x, y, f), CREAM); });
  b.add(box(w * 0.36, fh * 0.92, 0.012), at(-w * 0.23, 0.06 + fh * 0.44, f), CREAM); b.add(box(w * 0.27, fh * 0.82, 0.016), at(-w * 0.23, 0.06 + fh * 0.4, f), pc.line); b.add(box(w * 0.42, 0.03, 0.04), at(-w * 0.23, 0.035, d / 2 + 0.03), "#E3DAC4");
  [-1, 1].forEach((s) => { b.add(box(0.01, 0.07, 0.052), at(s * (w / 2 + 0.001), wall * 0.66, -0.02), CREAM); win.add(box(0.012, 0.058, 0.04), at(s * (w / 2 + 0.003), wall * 0.66, -0.02), "#fff"); });
  if (!smoke) return null; const cm = at(w * 0.24, ridge - 0.01, -d * 0.24); solid(S, box(0.044, 0.16, 0.044), cm, "#A9523A", 0.012); b.add(box(0.06, 0.018, 0.06), cm.clone().multiply(M(0, 0.082, 0)), CREAM); return new Vector3(0, 0.11, 0).applyMatrix4(cm);
}
/** The city tower of style B: a square clock tower with a stone foot, a balustrade and a slim spire. */
function clockTower(S, m, pc) {
  const { b, win } = S, at = (...a) => m.clone().multiply(M(...a));
  solid(S, box(0.176, 0.16, 0.176), at(0, 0.05, 0), STONE); solid(S, box(0.15, 0.6, 0.15), at(0, 0.38, 0), (x, y, z) => (Math.abs(z) > 0.07 ? pc.base : mixc(pc.base, pc.dark, 0.35))); [[0.132, 0.19], [0.68, 0.18]].forEach(([y, w]) => b.add(box(w, 0.02, w), at(0, y, 0), CREAM));
  solid(S, box(0.115, 0.13, 0.115), at(0, 0.75, 0), CREAM, 0.013); const sp = new ConeGeometry(0.105, 0.34, 4); solid(S, sp, at(0, 0.985, 0, Math.PI / 4), (x) => (x > 0 ? pc.light : mixc(pc.light, pc.base, 0.45)));
  [0, 1, 2, 3].forEach((q) => { const a = q * Math.PI / 2, X = Math.sin(a), Z = Math.cos(a), r = [Math.PI / 2, 0, -a]; b.add(cyl(0.05, 0.05, 0.012, 14), at(X * 0.076, 0.59, Z * 0.076, r), CREAM); b.add(cyl(0.041, 0.041, 0.016, 14), at(X * 0.076, 0.59, Z * 0.076, r), "#FFFDF5"); b.add(box(0.006, 0.03, 0.006), at(X * 0.086, 0.602, Z * 0.086, a), "#2A2420"); b.add(box(0.022, 0.006, 0.006), at(X * 0.086 + Z * 0.01, 0.59, Z * 0.086 - X * 0.01, a), "#2A2420"); win.add(box(0.04, 0.07, 0.01), at(X * 0.058, 0.75, Z * 0.058, a), "#fff"); [0.24, 0.42].forEach((y) => pane(b, win, (x, y1, z, ro) => at(X * 0.078, y, Z * 0.078, a).multiply(M(x, y1, z, ro)), 0, 0, 0, 0.042, 0.075, 0)); });
  b.add(cyl(0.005, 0.006, 0.17, 5), at(0, 1.2, 0), DARK); b.add(ico(0.012), at(0, 1.29, 0), "#E7C15A");
  return new Vector3(0.004, 1.245, 0).applyMatrix4(m);
}

// ── things in the yard ──
function well(S, m, pc) { const at = (...a) => m.clone().multiply(M(...a)), b = S.b; b.add(cyl(0.05, 0.055, 0.06, 9), at(0, 0.03, 0), (x, y) => (y > 0.02 ? "#E3DAC4" : STONE2)); b.add(cyl(0.036, 0.036, 0.004, 9), at(0, 0.062, 0), "#3E7E92"); [-1, 1].forEach((s) => b.add(box(0.011, 0.13, 0.011), at(s * 0.045, 0.095, 0), DARK)); b.add(gable(0.09, 0.006, 0.05, 0.13), at(0, 0.155, 0, Math.PI / 2), pc.base); b.add(cyl(0.007, 0.007, 0.09, 5), at(0, 0.125, 0, [0, 0, Math.PI / 2]), WOOD); b.add(cyl(0.012, 0.009, 0.018, 6), at(0.01, 0.095, 0), WOOD); }
function tree(S, m, neat) { const at = (...a) => m.clone().multiply(M(...a)), b = S.b; b.add(cyl(0.01, 0.014, 0.1, 5), at(0, 0.045, 0), DARK); if (neat) { b.add(new SphereGeometry(0.052, 8, 6), at(0, 0.135, 0), (x, y) => (y > 0 ? "#6FAE60" : "#4F8F4C")); b.add(box(0.05, 0.03, 0.05), at(0, 0.012, 0), STONE); } else { b.add(ico(0.066, 1), at(0, 0.14, 0, 0.3), (x, y) => (y > 0.01 ? "#8CC077" : "#5E9A55")); [[0.05, 0.13, 0.03], [-0.03, 0.12, 0.055], [0.01, 0.17, 0.058], [-0.055, 0.15, 0.01]].forEach((p) => b.add(ico(0.011), at(...p), "#D8452E")); } }
function wash(S, m, pc) { const at = (...a) => m.clone().multiply(M(...a)), b = S.b; [-1, 1].forEach((s) => b.add(box(0.01, 0.13, 0.01), at(s * 0.1, 0.06, 0), WOOD)); b.add(box(0.2, 0.004, 0.004), at(0, 0.12, 0), "#F3E9D2"); [["#FFFFFF", 0.044, 0.05], [pc.light, 0.03, 0.04], ["#FFE9A8", 0.036, 0.055], ["#FFFFFF", 0.026, 0.035]].forEach(([c, w, h], i) => b.add(box(w, h, 0.005), at(-0.066 + i * 0.045, 0.119 - h / 2, 0, [0.12 * (i % 2 ? 1 : -1), 0, 0]), c)); }
function garden(S, m, neat) { const at = (...a) => m.clone().multiply(M(...a)), b = S.b; b.add(box(0.15, 0.02, 0.1), at(0, 0.006, 0), "#7E5A3A"); if (neat) [[0, 0.052, 0.16, 0.012], [0, -0.052, 0.16, 0.012]].forEach(([x, z, w, d]) => b.add(box(w, 0.034, d), at(x, 0.012, z), "#4F8F4C")); [-0.028, 0.002, 0.032].forEach((z, r) => [-0.055, -0.018, 0.018, 0.055].forEach((x) => b.add(ico(0.0125), at(x, 0.024, z), ["#6FAE60", "#F08A3C", "#8CC077"][r]))); }
function logs(S, m) { [[-1, 0], [0, 0], [1, 0], [-0.5, 1], [0.5, 1], [0, 2]].forEach(([i, j]) => S.b.add(cyl(0.016, 0.016, 0.1, 6), m.clone().multiply(M(i * 0.033, 0.016 + j * 0.028, 0, [Math.PI / 2, 0, 0])), (x, y) => (Math.abs(y) > 0.049 ? "#EBCF9C" : "#A87748"))); }
function lantern(S, m) { const at = (...a) => m.clone().multiply(M(...a)), b = S.b; b.add(cyl(0.006, 0.009, 0.15, 5), at(0, 0.075, 0), "#3A4046"); S.lamp.add(box(0.024, 0.032, 0.024), at(0, 0.166, 0), "#fff"); b.add(cone(0.024, 0.018, 4), at(0, 0.191, 0, Math.PI / 4), "#3A4046"); return new Vector3(0, 0.166, 0).applyMatrix4(m); }
function stall(S, m, pc) {
  const at = (...a) => m.clone().multiply(M(...a)), b = S.b; [[-1, 1, 0.13], [1, 1, 0.13], [-1, -1, 0.17], [1, -1, 0.17]].forEach(([x, z, h]) => b.add(box(0.01, h, 0.01), at(x * 0.075, h / 2, z * 0.042), DARK)); b.add(box(0.15, 0.05, 0.05), at(0, 0.03, 0.022), WOOD);
  for (let i = 0; i < 6; i += 1) { b.add(box(0.0295, 0.01, 0.125), at((i - 2.5) * 0.0295, 0.157, 0, [0.42, 0, 0]), i % 2 ? CREAM : pc.base); b.add(cone(0.0155, 0.026, 3), at((i - 2.5) * 0.0295, 0.12, 0.058, [Math.PI, 0, 0]), i % 2 ? CREAM : pc.base); }
  [["#E0452E", -0.05], ["#F2B233", 0], ["#7FB23E", 0.05]].forEach(([c, x]) => [[0, 0], [0.018, 0.006], [-0.014, 0.012], [0.004, -0.014]].forEach(([u, z]) => b.add(ico(0.0105), at(x + u, 0.063, 0.024 + z), c)));
}
/** The city wall: an arc per side between the roads, with room left for every road; the front one has the gate. */
function walls(S, F, pc, neat) {
  const b = S.b, r = 0.425; [0, 120, 240].forEach((deg, q) => { const n = 8; for (let i = 0; i < n; i += 1) { const a = (deg - 44 + (i + 0.5) * (88 / n)) * Math.PI / 180, gate = q === 2 && (i === 3 || i === 4); if (gate) continue; const h = neat ? 0.075 : 0.07 + 0.022 * Math.sin(i * 2.7 + q), p = [Math.cos(a) * r, -Math.sin(a) * r];
    b.add(box(0.036, h + 0.03, 0.086), F(p[0], h / 2 - 0.015, p[1], a), i % 2 ? STONE : mixc(STONE, STONE2, neat ? 0.25 : 0.7)); b.add(neat ? box(0.048, 0.014, 0.088) : box(0.044, 0.02, 0.05), F(p[0], h + (neat ? 0.006 : 0.008), p[1], a + (neat ? 0 : 0.1)), neat ? "#E9E1CE" : STONE); } });
  const a = 240 * Math.PI / 180, G = (x, y, z, ro = 0) => F(Math.cos(a) * r, 0, -Math.sin(a) * r, a + Math.PI / 2).multiply(M(x, y, z, ro)); // the gate: two posts, an arch and a little roof
  [-1, 1].forEach((s) => { solid(S, neat ? box(0.045, 0.2, 0.05) : cyl(0.026, 0.032, 0.2, 7), G(s * 0.076, 0.09, 0), neat ? pc.base : STONE, 0.012); b.add(neat ? box(0.056, 0.014, 0.062) : cone(0.04, 0.05, 7), G(s * 0.076, neat ? 0.196 : 0.212, 0), neat ? CREAM : pc.base); }); solid(S, box(0.12, 0.03, 0.036), G(0, 0.172, 0), neat ? CREAM : WOOD, 0.01); b.add(gable(0.06, 0.004, 0.045, 0.17), G(0, 0.188, 0, Math.PI / 2), pc.base);
}
/** The ground of a place: trodden earth (A) or cobbles in rings (B). */
function yard(S, F, r, neat, seed) { const rnd = rng(seed), K = 18, R = Array.from({ length: K }, () => r * (neat ? 1 : 0.94 + rnd() * 0.1)), s = new Solid([0, -0.1, 0]), pt = (i, f, y) => { const a = (i / K) * 6.2832; return [Math.cos(a) * R[i % K] * f, y, Math.sin(a) * R[i % K] * f]; }; for (let i = 0; i < K; i += 1) { [[0, 0.36], [0.36, 0.7], [0.7, 1]].forEach(([p, q], l) => { const c = neat ? mixc("#D2C9B6", "#B5AC9A", ((i + l) % 2) * 0.6) : mixc("#D9BE8E", "#C4A672", rnd() * 0.7); if (p) s.quad(pt(i, p, 0.012), pt(i + 1, p, 0.012), pt(i + 1, q, 0.012), pt(i, q, 0.012), c); else s.tri([0, 0.012, 0], pt(i, q, 0.012), pt(i + 1, q, 0.012), c); }); s.quad(pt(i, 1, 0.012), pt(i + 1, 1, 0.012), pt(i + 1, 1.05, -0.06), pt(i, 1.05, -0.06), neat ? STONE2 : "#B4945F"); } s.into(S, F(0, 0, 0), 0); }

export const newStyle = () => ({ b: new Batch(), rim: new Batch(), win: new Batch(), lamp: new Batch(), smoke: [], flags: [], lamps: [] });
/** Builds one place. n: { id, x, z, structure }, k: 1 or -1 (which way its roads point), yaw: the starting view, y: the ground. */
export function place(S, style, n, k, yaw, y, pc) {
  const neat = style === "B", big = n.structure === "city", base = M(n.x, y, n.z, yaw), F = (x, h, z, r = 0) => base.clone().multiply(M(x * k, h, z, Array.isArray(r) ? r : k > 0 ? r : Math.PI - r)), H = (x, h, z, r = 0) => base.clone().multiply(M(x * k, h, z, r * k)), v = n.id % 3, add = (p) => { if (p) S.smoke.push(p); };
  yard(S, H, big ? 0.41 : 0.345, neat, n.id + 3);
  if (!big && !neat) {
    add(cottage(S, H(-0.1, 0, -0.16, 0.22), pc, { w: 0.27, d: 0.23, wall: 0.2, ridge: 0.45, lean: 0.035, smoke: true, seed: n.id })); cottage(S, H(0.215, 0, 0.0, -0.38), pc, { w: 0.21, d: 0.2, wall: 0.14, ridge: 0.32, lean: -0.03, seed: n.id + 7 });
    if (v !== 1) cottage(S, H(-0.235, 0, 0.115, 0.75), pc, { w: 0.15, d: 0.15, wall: 0.1, ridge: 0.23, lean: 0.02, seed: n.id + 9 }); else tree(S, H(-0.23, 0, 0.11));
    if (v === 0) well(S, H(-0.06, 0.01, 0.2), pc); else if (v === 1) { wash(S, H(-0.1, 0.01, 0.23, 0.15), pc); logs(S, H(0.19, 0.01, 0.2, 0.5)); } else { garden(S, H(-0.06, 0.012, 0.235, -0.15)); tree(S, H(0.27, 0, 0.17)); }
    if (v === 0) wash(S, H(0.2, 0.01, 0.2, -0.5), pc); S.lamps.push(lantern(S, H(0.045, 0.01, 0.13)));
  } else if (!big) {
    add(gableHouse(S, H(-0.125, 0, -0.135, 0.1), pc, { w: 0.17, d: 0.23, wall: 0.33, ridge: 0.5, smoke: true, tone: -0.12 })); gableHouse(S, H(0.05 + 0.012, 0, -0.12, 0.1), pc, { w: 0.155, d: 0.21, wall: 0.25, ridge: 0.4, tone: 0.14 });
    gableHouse(S, H(0.235, 0, 0.06, -0.5), pc, { w: 0.15, d: 0.18, wall: 0.16, ridge: 0.29, floors: 1 }); S.lamps.push(lantern(S, H(0.045, 0.01, 0.13)));
    if (v === 0) { garden(S, H(-0.16, 0.012, 0.21, 0.35), true); tree(S, H(-0.265, 0, 0.09), true); } else if (v === 1) { well(S, H(-0.17, 0.01, 0.17), pc); tree(S, H(0.1, 0, 0.27), true); } else { wash(S, H(-0.17, 0.01, 0.19, 0.4), pc); barrel(S.b, H(0.09, 0.01, 0.24), 0.8); crate(S.b, H(0.15, 0.01, 0.255, 0.4), 0.7); }
  } else {
    walls(S, F, pc, neat); S.flags.push([neat ? clockTower(S, H(0.0, 0, -0.03), pc) : roundTower(S, H(0.0, 0, -0.03), pc), pc.base]);
    if (!neat) {
      add(cottage(S, H(-0.215, 0, -0.19, 0.3), pc, { w: 0.23, d: 0.2, wall: 0.25, ridge: 0.5, lean: 0.04, smoke: true, seed: n.id })); cottage(S, H(0.0, 0, -0.29, -0.05), pc, { w: 0.19, d: 0.16, wall: 0.3, ridge: 0.54, lean: -0.03, seed: n.id + 2 });
      add(cottage(S, H(0.26, 0, -0.1, -0.2), pc, { w: 0.21, d: 0.2, wall: 0.22, ridge: 0.45, lean: 0.03, smoke: true, seed: n.id + 5 })); cottage(S, H(0.265, 0, 0.13, -0.5), pc, { w: 0.18, d: 0.17, wall: 0.14, ridge: 0.31, lean: -0.03, seed: n.id + 8 }); cottage(S, H(-0.29, 0, 0.09, 0.6), pc, { w: 0.17, d: 0.16, wall: 0.13, ridge: 0.3, lean: 0.02, seed: n.id + 11 });
    } else {
      add(gableHouse(S, H(-0.255, 0, -0.14, 0.08), pc, { w: 0.155, d: 0.22, wall: 0.34, ridge: 0.5, smoke: true, tone: -0.15 })); gableHouse(S, H(-0.105, 0, -0.24, 0.08), pc, { w: 0.15, d: 0.2, wall: 0.44, ridge: 0.6, floors: 3, tone: 0.14 });
      add(gableHouse(S, H(0.19, 0, -0.13, -0.08), pc, { w: 0.15, d: 0.2, wall: 0.4, ridge: 0.55, floors: 3, tone: 0.1, smoke: true })); gableHouse(S, H(0.315, 0, -0.03, -0.08), pc, { w: 0.13, d: 0.2, wall: 0.29, ridge: 0.43, tone: -0.12 }); gableHouse(S, H(-0.3, 0, 0.1, 0.5), pc, { w: 0.13, d: 0.16, wall: 0.17, ridge: 0.29, floors: 1 });
    }
    stall(S, H(neat ? 0.17 : 0.09, 0.012, neat ? 0.2 : 0.22, -0.25), pc); [[-0.1, 0.17], [0.285, 0.25]].forEach(([x, z]) => S.lamps.push(lantern(S, H(x, 0.01, z)))); barrel(S.b, H(-0.03, 0.01, 0.12), 0.7);
  }
}
/** A small working building on the land by a town, by the kind of tile. Returns a sail hub (mill) or smoke (kiln) if it has one. */
export function workshop(b, res, m, pc, alt) {
  const at = (...a) => m.clone().multiply(M(...a)), roof = mixc(pc.base, pc.light, 0.2);
  if (res === "wheat" && !alt) { b.add(cyl(0.052, 0.082, 0.24, 8), at(0, 0.11, 0), (x, y) => (y < -0.07 ? STONE2 : "#F1E7D0")); b.add(cone(0.068, 0.075, 8), at(0, 0.262, 0), roof); b.add(box(0.036, 0.065, 0.01), at(0, 0.04, 0.077, [-0.12, 0, 0]), DARK); b.add(cyl(0.007, 0.007, 0.05, 5), at(0, 0.225, 0.072, [Math.PI / 2, 0, 0]), DARK); return { sail: at(0, 0.225, 0.094) }; }
  if (res === "wheat") { b.add(gable(0.17, 0.11, 0.19, 0.2), at(0, -0.01, 0), "#C98F56"); [-1, 1].forEach((s) => b.add(box(0.125, 0.014, 0.225), at(s * 0.05, 0.155, 0, [0, 0, -s * 0.76]), roof)); b.add(box(0.075, 0.085, 0.01), at(0, 0.035, 0.101), "#F6EDD8"); [-1, 1].forEach((s) => b.add(box(0.1, 0.008, 0.012), at(0, 0.036, 0.104, [0, 0, s * 0.85]), "#A5603A")); b.add(cyl(0.036, 0.036, 0.055, 9), at(0.13, 0.03, 0.05, [Math.PI / 2, 0, 0.4]), "#EBC763"); }
  if (res === "wood") { [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => b.add(box(0.014, 0.12, 0.014), at(x * 0.085, 0.055, z * 0.055), DARK)); b.add(box(0.21, 0.014, 0.16), at(0, 0.132, 0, [0.22, 0, 0]), roof); b.add(cyl(0.02, 0.02, 0.2, 7), at(-0.01, 0.055, 0.01, [0, 0, Math.PI / 2]), (x, y) => (Math.abs(y) > 0.099 ? "#EBCF9C" : "#8E6440")); b.add(cyl(0.042, 0.042, 0.006, 12), at(0.03, 0.062, 0.01, [0, 0, Math.PI / 2]), "#C9D2DA"); [0, 1, 2].forEach((i) => b.add(box(0.13, 0.011, 0.03), at(0.02, 0.008 + i * 0.012, 0.115), i % 2 ? "#D9B27C" : "#EBCF9C")); }
  if (res === "sheep") { b.add(gable(0.13, 0.07, 0.125, 0.16), at(0, -0.01, 0), "#B98F5E"); [-1, 1].forEach((s) => b.add(box(0.095, 0.013, 0.185), at(s * 0.038, 0.098, 0, [0, 0, -s * 0.69]), roof)); b.add(box(0.07, 0.055, 0.01), at(0, 0.022, 0.081), "#3A2A1E"); b.add(box(0.07, 0.022, 0.03), at(0.12, 0.012, 0.06), WOOD); b.add(box(0.06, 0.006, 0.02), at(0.12, 0.024, 0.06), "#6FB3C4"); }
  if (res === "brick") { b.add(lathe([[0.084, -0.01], [0.08, 0.055], [0.062, 0.11], [0.03, 0.148], [0.001, 0.15]], 10), at(0, 0, 0), (x, y) => (Math.floor(y * 45) % 2 ? "#C9683F" : "#B4552F")); b.add(cyl(0.024, 0.03, 0.08, 7), at(0, 0.175, 0), "#8E4326"); b.add(box(0.05, 0.05, 0.02), at(0, 0.022, 0.078), "#2A1712"); b.add(box(0.034, 0.03, 0.02), at(0, 0.016, 0.081), "#FF9A3C"); for (let i = 0; i < 5; i += 1) b.add(box(0.045, 0.02, 0.022), at(0.12, 0.01 + Math.floor(i / 2) * 0.021, (i % 2) * 0.026), i % 2 ? "#E08A5E" : "#C25F38"); return { smoke: new Vector3(0, 0.24, 0).applyMatrix4(m) }; }
  if (res === "ore") { b.add(box(0.1, 0.09, 0.09), at(0, 0.035, 0), "#9A7450"); b.add(box(0.135, 0.013, 0.125), at(0, 0.094, 0, [0.2, 0, 0]), roof); b.add(box(0.034, 0.058, 0.01), at(-0.018, 0.024, 0.046), "#3A2A1E"); b.add(box(0.008, 0.09, 0.008), at(0.058, 0.04, 0.05, [0, 0, 0.35]), DARK); b.add(box(0.045, 0.009, 0.009), at(0.043, 0.082, 0.05, [0, 0, 0.35]), "#8C96A0"); }
  return {};
}
// ── small life (each one instanced draw call) ──
export function villagerGeo() { const b = new Batch(); b.add(cyl(0.007, 0.018, 0.045, 7), M(0, 0.026, 0), "#FFFFFF"); b.add(box(0.008, 0.02, 0.034), M(0.002, 0.036, 0), "#EDE6DA"); b.add(ico(0.0105, 1), M(0, 0.057, 0), "#F3CBA6"); b.add(cyl(0.017, 0.017, 0.003, 8), M(0, 0.063, 0), "#E9CF8E"); b.add(cyl(0.007, 0.0095, 0.01, 7), M(0, 0.069, 0), "#E9CF8E"); return b.build(); }
export function henGeo() { const b = new Batch(); b.add(ico(0.0125, 1), M(0, 0.017, 0, 0, [1.25, 1, 0.9]), "#FFFFFF"); b.add(ico(0.007), M(0.014, 0.03, 0), "#FFFFFF"); b.add(cone(0.003, 0.008, 3), M(0.0225, 0.029, 0, [0, 0, -Math.PI / 2]), "#F2A03C"); b.add(box(0.007, 0.005, 0.002), M(0.014, 0.0375, 0), "#E0352B"); b.add(cone(0.007, 0.018, 4), M(-0.017, 0.026, 0, [0, 0, 0.9]), "#EFE6D6"); [-1, 1].forEach((s) => b.add(box(0.002, 0.01, 0.002), M(0, 0.005, s * 0.004), "#F2A03C")); return b.build(); }
export function catGeo() { const b = new Batch(), c = "#FFFFFF"; b.add(ico(0.0145, 1), M(0, 0.017, 0, 0, [0.95, 1.2, 0.85]), c); b.add(ico(0.0105, 1), M(0.007, 0.038, 0), c); [-1, 1].forEach((s) => b.add(cone(0.004, 0.009, 3), M(0.006, 0.05, s * 0.006), c)); b.add(cyl(0.003, 0.004, 0.036, 5), M(-0.018, 0.012, 0.006, [1.2, 0, 0.7]), c); return b.build(); }
export function sailGeo() { const b = new Batch(); for (let i = 0; i < 4; i += 1) { const m = M(0, 0, 0, [0, 0, i * Math.PI / 2]); b.add(box(0.007, 0.13, 0.006), m.clone().multiply(M(0, 0.065, 0)), DARK); b.add(box(0.032, 0.095, 0.004), m.clone().multiply(M(0.018, 0.08, 0.002, [0, 0.2, 0])), "#FFFAEC"); [0.045, 0.08, 0.115].forEach((y) => b.add(box(0.034, 0.004, 0.006), m.clone().multiply(M(0.018, y, 0.003)), WOOD)); } b.add(ico(0.012), M(0, 0, 0.004), DARK); return b.build(); }
export function flagGeo() { const b = new Batch(), n = 6, L = 0.13, y = (i, s) => s * 0.036 * (1 - (i / n) * 0.25), c = col("#fff"); for (let i = 0; i < n; i += 1) { const A = [(i / n) * L, y(i, -1), 0], B = [((i + 1) / n) * L, y(i + 1, -1), 0], C = [((i + 1) / n) * L, y(i + 1, 1), 0], D = [(i / n) * L, y(i, 1), 0]; b.quad(A, B, C, D, c); b.quad(D, C, B, A, c); } return b.build(); }
