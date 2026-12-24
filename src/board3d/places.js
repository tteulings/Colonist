// w81 3D board: villages and towns as you see them on a campaign map, many tiny houses seen from high up. A settlement is an open village of eight
// houses round a yard; a city is walled, its houses packed in two rings that climb to a clock tower and a hall. Every house is an instance of one of
// three shapes (own size and shade each); the seat colour is the tint of the instance. Seen from afar a house is only its walls and roof.
import { TorusGeometry } from "../vendor/three-board3d.js";
import { Batch, M, rng, col, mixc, box, cone, cyl, ico, gable, PLAIN, SEAT, WINDOW, TRIM, LAMP, YARD, SNOW3 } from "./geo.js";
import { look as seasonLook } from "../themes/season.js"; // w92 the seasonal look

const CREAM = "#F1E6CC", WOOD = "#A57A50", DARK = "#6E4C30", STONE = "#CDC4B1", STONE2 = "#ADA492", TAU = Math.PI * 2;
const WALL = 0.74, WALL2 = 0.62, ROOF = 1, ROOF2 = 0.86; // how much of the seat colour a wall and a roof show
/** Footprint radius, and how far from the corner a road ends (0 = it runs on into the next road). */
export const RADIUS = { settlement: 0.265, city: 0.365 };

// ── the house shapes: about 0.095 wide, 0.115 deep, front at +z ──
function house(kind, near) {
  const b = new Batch(), W = [0.092, 0.088, 0.108][kind], D = [0.112, 0.118, 0.1][kind], H = [0.082, 0.07, 0.076][kind], R = [0.15, 0.142, 0.132][kind], f = D / 2;
  const walls = box(W, H + 0.03, D); b.add(walls, M(0, H / 2 - 0.015, 0), (x, y, z) => (Math.abs(z) > f - 0.002 ? WALL : WALL2), SEAT);
  if (kind < 2) { b.add(gable(W + 0.012, 0.005, R - H + 0.005, D + (kind ? 0.012 : -0.012)), M(0, H - 0.004, kind ? 0 : -0.007), (x, y, z) => (Math.abs(z) > f - 0.012 ? WALL : x > 0 ? ROOF : ROOF2), SEAT); } else { // a hipped roof
    const e = 0.007, x = W / 2 + e, z = f + e, r = 0.026, q = (a, c, d, g, s) => (g ? b.quad(a, c, d, g, col("#fff").clone().multiplyScalar(s), SEAT) : b.tri(a, c, d, col("#fff").clone().multiplyScalar(s), SEAT));
    const A = [-x, H, z], B = [x, H, z], C = [x, H, -z], E = [-x, H, -z], P = [-r, R, 0], Q = [r, R, 0]; q(A, B, Q, P, ROOF); q(C, E, P, Q, ROOF2); q(B, C, Q, null, 0.93); q(E, A, P, null, 0.9);
  }
  // w92 the seasonal look: snow on the upper half of the roof (its own colour, not the seat's), and on a near house a string of tiny
  // warm lights along the front gable (lamps: they glow at night)
  const L = seasonLook();
  if (L?.snow) {
    if (kind < 2) { const rw = W + 0.012, rise = R - H; b.add(gable(rw * 0.52 + 0.006, 0.003, rise * 0.5 + 0.006, D + (kind ? 0.018 : -0.004)), M(0, H - 0.004 + 0.005 + rise * 0.48, kind ? 0 : -0.007), SNOW3); }
    else { const x = W / 2 + 0.009, z = f + 0.009, r = 0.028, y0 = H + (R - H) * 0.55, s = 0.45; b.quad([-x * s - r * (1 - s), y0, z * s], [x * s + r * (1 - s), y0, z * s], [r, R + 0.003, 0], [-r, R + 0.003, 0], col(SNOW3)); b.quad([x * s + r * (1 - s), y0, -z * s], [-x * s - r * (1 - s), y0, -z * s], [-r, R + 0.003, 0], [r, R + 0.003, 0], col(SNOW3)); }
  }
  if (L?.lights && near && kind < 2) { const z = f + (kind ? 0.009 : 0.004); [0.12, 0.34, 0.56, 0.78].forEach((t, i) => [-1, 1].forEach((sd) => b.add(ico(0.0042), M(sd * (W / 2) * (1 - t), H + (R - H) * t - 0.004, z), ["#FFD86E", "#FF9F5A", "#FFF0B5", "#F2614A"][(i + (sd > 0 ? 2 : 0)) % 4], LAMP))); }
  const pane = (x, y, w, h, z = f, s = 1) => { if (near) b.add(box(w + 0.007, h + 0.007, 0.004), M(x, y, s * (z + 0.0005)), CREAM, TRIM); const p = near ? box(w, h, 0.006) : null; if (p) b.add(p, M(x, y, s * (z + 0.001)), "#2A2420", WINDOW); else { const a = [x - w / 2, y - h / 2, z + 0.001], c = [x + w / 2, y + h / 2, z + 0.001]; b.quad(a, [c[0], a[1], a[2]], c, [a[0], c[1], a[2]], col("#2A2420"), WINDOW); } };
  if (!near) { [-1, 1].forEach((s) => pane(s * W * 0.22, H * 0.68, 0.016, 0.022)); return b.build(); }
  b.add(box(W + 0.006, 0.022, D + 0.006), M(0, 0.006, 0), STONE, TRIM);
  if (kind === 0) { // the stepped gable: three steps with a thin light coping
    const st = 3, sh = (R - H + 0.012) / st; for (let i = 0; i < st; i += 1) { const w = W * (1.02 - i * 0.3); b.add(box(w, sh + 0.002, 0.012), M(0, H + sh * (i + 0.5), f - 0.004), 0.82, SEAT); b.add(box(w + 0.004, 0.0035, 0.015), M(0, H + sh * (i + 1), f - 0.004), CREAM, TRIM); }
    pane(0, H + 0.022, 0.012, 0.016, f + 0.002);
  } else if (kind === 1) { pane(0, H + 0.02, 0.014, 0.016, f + 0.006); b.add(box(W + 0.012, 0.004, 0.006), M(0, H - 0.002, f + 0.006), CREAM, TRIM); } else { b.add(gable(0.036, 0.018, 0.034, 0.05), M(0, H + 0.004, 0.026), (x, y, z) => (Math.abs(z) > 0.024 ? WALL : ROOF), SEAT); pane(0, H + 0.014, 0.014, 0.014, 0.0515); }
  [-1, 1].forEach((s) => pane(s * W * 0.25, H * 0.74, 0.015, 0.02)); pane(W * 0.25, H * 0.3 + 0.004, 0.015, 0.018); pane(-W * 0.22, H * 0.7, 0.014, 0.018, f, -1);
  b.add(box(0.018, 0.034, 0.006), M(-W * 0.24, 0.018, f + 0.001), "#3B2B22"); [-1, 1].forEach((s) => b.add(box(0.005, 0.018, 0.014), M(s * W / 2, H * 0.66, 0), "#2A2420", WINDOW));
  if (kind) { b.add(box(0.014, 0.05, 0.014), M(W * 0.24, R - 0.012, -D * 0.2), "#A9523A"); b.add(box(0.018, 0.006, 0.018), M(W * 0.24, R + 0.014, -D * 0.2), "#7E3524"); }
  return b.build();
}
/** The clock tower: the landmark of a city, seen from afar. Foot at y = 0. */
function towerGeo() {
  const b = new Batch(), at = M; b.add(box(0.098, 0.08, 0.098), at(0, 0.02, 0), STONE); b.add(box(0.082, 0.24, 0.082), at(0, 0.17, 0), (x, y, z) => (Math.abs(z) > 0.04 ? 0.9 : 0.72), SEAT);
  b.add(box(0.1, 0.012, 0.1), at(0, 0.292, 0), CREAM, TRIM); b.add(box(0.062, 0.055, 0.062), at(0, 0.324, 0), CREAM); b.add(box(0.086, 0.009, 0.086), at(0, 0.354, 0), CREAM, TRIM); b.add(cone(0.062, 0.15, 4), at(0, 0.432, 0, Math.PI / 4), (x) => (x > 0 ? 1.12 : 0.92), SEAT);
  [0, 1, 2, 3].forEach((q) => { const a = q * Math.PI / 2, X = Math.sin(a), Z = Math.cos(a), r = [Math.PI / 2, 0, -a]; b.add(cyl(0.031, 0.031, 0.006, 12), at(X * 0.041, 0.246, Z * 0.041, r), "#FFFDF5"); b.add(box(0.004, 0.019, 0.004), at(X * 0.0455, 0.254, Z * 0.0455, a), "#2A2420"); b.add(box(0.014, 0.004, 0.004), at(X * 0.0455 + Z * 0.006, 0.246, Z * 0.0455 - X * 0.006, a), "#2A2420"); b.add(box(0.026, 0.034, 0.006), at(X * 0.03, 0.324, Z * 0.03, a), "#2A2420", WINDOW); [0.095, 0.17].forEach((y) => { b.add(box(0.026, 0.038, 0.004), at(X * 0.0412, y, Z * 0.0412, a), CREAM, TRIM); b.add(box(0.019, 0.031, 0.006), at(X * 0.0415, y, Z * 0.0415, a), "#2A2420", WINDOW); }); });
  b.add(cyl(0.003, 0.004, 0.075, 4), at(0, 0.54, 0), DARK); b.add(ico(0.007), at(0, 0.58, 0), "#E7C15A"); return b.build();
}
/** The hall: long, with a steep roof, tall windows and a small ridge turret. */
function hallGeo() {
  const b = new Batch(), W = 0.105, D = 0.18, H = 0.1; b.add(box(W, H + 0.03, D), M(0, H / 2 - 0.015, 0), (x, y, z) => (Math.abs(z) > 0.08 ? 0.8 : WALL2), SEAT); b.add(gable(W + 0.014, 0.005, 0.105, D - 0.01), M(0, H - 0.004, -0.006), (x, y, z) => (Math.abs(z) > 0.08 ? 0.8 : x > 0 ? 1.06 : 0.9), SEAT);
  b.add(gable(W + 0.012, 0.02, 0.128, 0.013), M(0, H - 0.008, D / 2), 0.86, SEAT); [-1, 1].forEach((s) => { for (let i = 0; i < 4; i += 1) b.add(box(0.005, 0.05, 0.016), M(s * W / 2, H * 0.55, -0.062 + i * 0.041), "#2A2420", WINDOW); });
  b.add(box(0.038, 0.06, 0.005), M(0, 0.03, D / 2 + 0.007), "#3B2B22"); b.add(new TorusGeometry(0.02, 0.0035, 4, 12), M(0, H + 0.038, D / 2 + 0.0075), CREAM, TRIM); b.add(cyl(0.019, 0.019, 0.005, 12), M(0, H + 0.038, D / 2 + 0.007, [Math.PI / 2, 0, 0]), "#2A2420", WINDOW); [-1, 1].forEach((s) => b.add(box(0.013, 0.045, 0.005), M(s * 0.036, H * 0.62, D / 2 + 0.007), "#2A2420", WINDOW));
  b.add(box(0.026, 0.05, 0.026), M(0, H + 0.1, -0.05), CREAM, TRIM); b.add(cone(0.022, 0.05, 4), M(0, H + 0.15, -0.05, Math.PI / 4), 1, SEAT); return b.build();
}
const D3 = [0, 1, 2].map((i) => i * TAU / 3), P3 = (r, a, y = 0) => [Math.cos(a) * r, y, Math.sin(a) * r]; // roads leave at 0, 120 and 240 degrees of a place's own frame
/** The ground of a village: trodden earth of no particular shape, that runs out along the three roads. */
const blob = (a) => 0.225 + 0.028 * Math.sin(a * 2 + 0.7) + 0.022 * Math.sin(a * 5 + 2) + 0.014 * Math.cos(a * 3);
function villageYard() { const b = new Batch(), r = rng(5), K = 30, c = () => mixc("#C2A874", "#A98F5C", r() * 0.6); for (let i = 0; i < K; i += 1) { const a = (i / K) * TAU, a2 = ((i + 1) / K) * TAU; b.tri([0, 0.012, 0], P3(0.12, a2, 0.012), P3(0.12, a, 0.012), col(c()), YARD); b.quad(P3(0.12, a, 0.012), P3(0.12, a2, 0.012), P3(blob(a2), a2, 0.012), P3(blob(a), a, 0.012), col(c()), YARD); b.quad(P3(blob(a), a, 0.012), P3(blob(a2), a2, 0.012), P3(blob(a2) + 0.012, a2, -0.05), P3(blob(a) + 0.012, a, -0.05), col("#A98F5C"), YARD); } return b.build(); }
/** The town wall: [degrees, radius] of its corners in the city's own frame. The gates (0, 120, 240) lie at one distance, the rest is as the land allowed. */
const WALLS = [[-15, 0.372], [15, 0.372], [47, 0.425], [80, 0.385], [105, 0.366], [135, 0.366], [165, 0.318], [200, 0.345], [225, 0.366], [255, 0.366], [287, 0.43], [318, 0.408]].map(([a, q]) => [a * Math.PI / 180, q]);
const wallR = (a) => { a = ((a % TAU) + TAU) % TAU; for (let i = 0; i < WALLS.length; i += 1) { const [a0, r0] = WALLS[i], [b0, r1] = WALLS[(i + 1) % WALLS.length], w = (((b0 - a0) % TAU) + TAU) % TAU, d = (((a - a0) % TAU) + TAU) % TAU; if (d <= w) return r0 * r1 * Math.sin(w) / (r0 * Math.sin(d) + r1 * Math.sin(w - d)); } return 0.36; };
/** The town hill: the ground rises from the wall to the tower. */
export const hillY = (q) => 0.014 + 0.075 * Math.max(0, 1 - q / 0.33);
function cityGround(K = 36) { const b = new Batch(), rings = K > 30 ? [0, 0.1, 0.2, 0.29] : [0, 0.17, 0.29]; for (let i = 0; i < K; i += 1) { const a = (i / K) * TAU, a2 = ((i + 1) / K) * TAU; rings.forEach((q, k) => { const o = rings[k + 1], R0 = o ?? wallR(a), R1 = o ?? wallR(a2), c = col((i + k) % 2 ? "#CBC1AD" : "#BDB39E"); if (!q) b.tri([0, hillY(0), 0], P3(R1, a2, hillY(R1)), P3(R0, a, hillY(R0)), c, YARD); else b.quad(P3(q, a, hillY(q)), P3(q, a2, hillY(q)), P3(R1, a2, hillY(R1)), P3(R0, a, hillY(R0)), c, YARD); }); const A = wallR(a), C = wallR(a2); b.quad(P3(A, a, 0.014), P3(C, a2, 0.014), P3(C + 0.01, a2, -0.05), P3(A + 0.01, a, -0.05), col(STONE2), YARD); } return b.build(); }
function wallGeo(near) {
  const b = new Batch(), n = near ? 7 : 5; WALLS.forEach(([a, q], i) => {
    const [a2, q2] = WALLS[(i + 1) % WALLS.length], A = P3(q - 0.012, a), C = P3(q2 - 0.012, a2), dx = C[0] - A[0], dz = C[2] - A[2], L = Math.hypot(dx, dz), yaw = -Math.atan2(dz, dx), at = (t) => [A[0] + dx * t, A[2] + dz * t], gate = i % 4 === 0;
    const h = gate ? 0.052 : 0.085; b.add(cyl(0.024, 0.029, 0.09 + h, n), M(A[0], h / 2 - 0.01, A[2]), (x, y) => (y > 0.03 ? "#D8CFBC" : "#BDB39E")); b.add(cone(0.034, i % 4 < 2 ? 0.066 : 0.042, n), M(A[0], h + 0.035 + (i % 4 < 2 ? 0.033 : 0.021), A[2]), 0.98, SEAT);
    if (gate) { const [x, z] = at(0.5); b.add(box(L - 0.02, 0.026, 0.028), M(x, 0.1, z, yaw), STONE); b.add(gable(0.042, 0.004, 0.03, L - 0.02), M(x, 0.112, z, yaw + Math.PI / 2), 0.9, SEAT); if (near) [-1, 1].forEach((s) => { const [u, v] = at(0.5 + s * 0.36); b.add(box(0.007, 0.012, 0.007), M(u * 1.09, 0.08, v * 1.09), "#FFE7A6", LAMP); }); return; }
    const k = near ? Math.max(2, Math.round(L / 0.075)) : 1; for (let j = 0; j < k; j += 1) { const [x, z] = at((j + 0.5) / k); b.add(box(L / k + 0.004, 0.09, 0.022), M(x, 0.026, z, yaw), j % 2 ? STONE : "#C2B8A4"); if (near) b.add(box(0.026, 0.014, 0.028), M(x, 0.077, z, yaw), STONE); }
  }); return b.build();
}
// ── the yard of a village and the market of a city, close up only; built with the side that faces you at +z ──
const lantern = (b, x, z, y = 0.014) => { b.add(cyl(0.0035, 0.005, 0.075, 5), M(x, y + 0.037, z), "#3A4046"); b.add(box(0.013, 0.017, 0.013), M(x, y + 0.083, z), "#FFF3C4", LAMP); b.add(cone(0.0125, 0.009, 4), M(x, y + 0.096, z, Math.PI / 4), "#3A4046"); };
const barrel = (b, x, z, y) => { b.add(cyl(0.012, 0.012, 0.024, 7), M(x, y + 0.012, z), "#9A6B40"); b.add(cyl(0.013, 0.013, 0.004, 7), M(x, y + 0.017, z), "#4E4A46"); };
const tree = (b, x, z, s = 1, y = 0.012) => { b.add(cyl(0.005 * s, 0.007 * s, 0.05 * s, 5), M(x, y + 0.02 * s, z), DARK); b.add(ico(0.034 * s, 1), M(x, y + 0.066 * s, z), (a, c) => (c > 0.005 ? "#8CC077" : "#5E9A55")); };
function yardThings() {
  const b = new Batch(), y = 0.012; b.add(cyl(0.022, 0.024, 0.026, 9), M(0, y + 0.012, 0.01), STONE); b.add(cyl(0.016, 0.016, 0.002, 9), M(0, y + 0.026, 0.01), "#3E7E92"); [-1, 1].forEach((s) => b.add(box(0.005, 0.056, 0.005), M(s * 0.02, y + 0.038, 0.01), DARK)); b.add(gable(0.038, 0.003, 0.02, 0.056), M(0, y + 0.064, 0.01, Math.PI / 2), 1, SEAT);
  [-1, 1].forEach((s) => b.add(box(0.004, 0.055, 0.004), M(-0.078 + s * 0.042, y + 0.026, 0.085, 0), WOOD)); b.add(box(0.084, 0.002, 0.002), M(-0.078, y + 0.05, 0.085), "#F3E9D2"); [["#FFFFFF", 0.02], ["#FFE9A8", 0.016], ["#BFE3F2", 0.018]].forEach(([c, w], i) => b.add(box(w, 0.022, 0.003), M(-0.106 + i * 0.027, y + 0.038, 0.085, [0.1 * (i % 2 ? 1 : -1), 0, 0]), c));
  b.add(box(0.066, 0.01, 0.044), M(0.1, y + 0.002, 0.082), "#7E5A3A"); [-0.012, 0.012].forEach((z, r) => [-0.022, 0, 0.022].forEach((x) => b.add(ico(0.0065), M(0.1 + x, y + 0.011, 0.082 + z), r ? "#F08A3C" : "#6FAE60"))); tree(b, -0.09, -0.03, 0.9); lantern(b, 0.052, 0.045, y); [[0, 0], [1, 0], [0.5, 1]].forEach(([i, j]) => b.add(cyl(0.008, 0.008, 0.046, 6), M(0.09 + i * 0.016, y + 0.008 + j * 0.014, -0.03, [Math.PI / 2, 0, 0]), "#A87748")); return b.build();
}
function marketThings() {
  const b = new Batch(), y = 0.05; [[-0.055, 0.15, 0.2], [0.05, 0.158, -0.15]].forEach(([x, z, r], q) => { const m = M(x, y, z, r), at = (...a) => m.clone().multiply(M(...a)); [[-1, 1, 0.056], [1, 1, 0.056], [-1, -1, 0.074], [1, -1, 0.074]].forEach(([a, c, h]) => b.add(box(0.0045, h, 0.0045), at(a * 0.034, h / 2, c * 0.019), DARK)); b.add(box(0.068, 0.024, 0.024), at(0, 0.014, 0.01), WOOD); for (let i = 0; i < 6; i += 1) b.add(box(0.0133, 0.0045, 0.057), at((i - 2.5) * 0.0133, 0.069, 0, [0.42, 0, 0]), i % 2 ? "#FFF6E0" : "#FFFFFF", i % 2 ? PLAIN : SEAT); [["#E0452E", -0.02], ["#F2B233", 0.002], ["#7FB23E", 0.022]].forEach(([c, u]) => [0, 0.009].forEach((v) => b.add(ico(0.0058), at(u + (q ? 0.002 : 0), 0.028, 0.008 + v), c))); });
  [[-0.11, 0.165], [0.105, 0.165]].forEach(([x, z]) => lantern(b, x, z, y)); barrel(b, 0.0, 0.165, y); barrel(b, 0.016, 0.176, y); [-0.8, 0.8, 2.3, -2.3].forEach((a) => lantern(b, Math.sin(a) * 0.215, Math.cos(a) * 0.215, 0.014)); return b.build();
}

// the landmarks as seen from the starting view, and as the shape of the light line round them
function farTower() { const b = new Batch(); b.add(box(0.098, 0.08, 0.098), M(0, 0.02, 0), STONE); b.add(box(0.082, 0.24, 0.082), M(0, 0.17, 0), (x, y, z) => (Math.abs(z) > 0.04 ? 0.9 : 0.72), SEAT); b.add(box(0.064, 0.07, 0.064), M(0, 0.32, 0), CREAM); b.add(box(0.03, 0.034, 0.068), M(0, 0.324, 0), "#2A2420", WINDOW); b.add(cone(0.062, 0.15, 4), M(0, 0.432, 0, Math.PI / 4), (x) => (x > 0 ? 1.12 : 0.92), SEAT); b.add(box(0.046, 0.046, 0.086), M(0, 0.246, 0), "#FFFDF5"); return b.build(); }
function farHall() { const b = new Batch(), W = 0.105, D = 0.18, H = 0.1; b.add(box(W, H + 0.03, D), M(0, H / 2 - 0.015, 0), (x, y, z) => (Math.abs(z) > 0.08 ? 0.8 : WALL2), SEAT); b.add(gable(W + 0.014, 0.005, 0.118, D + 0.006), M(0, H - 0.004, 0), (x, y, z) => (Math.abs(z) > 0.08 ? 0.8 : x > 0 ? 1.06 : 0.9), SEAT); [-1, 1].forEach((s) => b.add(box(0.005, 0.05, 0.1), M(s * W / 2, H * 0.55, 0), "#2A2420", WINDOW)); return b.build(); }

/** Every shape once: near = close up, far = from the starting view. */
export function placeGeos() {
  const near = {}, far = {}; [0, 1, 2].forEach((k) => { near["h" + k] = house(k, true); far["h" + k] = house(k, false); });
  Object.assign(near, { tower: towerGeo(), hall: hallGeo(), wall: wallGeo(true), city: cityGround() }); Object.assign(far, { tower: farTower(), hall: farHall(), wall: wallGeo(false), city: cityGround(24) });
  return { near, far, both: { village: villageYard() }, detail: { yard: yardThings(), market: marketThings() } };
}

// ── the layout of one place ──
const face = (a) => Math.PI / 2 - a; // the turn that lets a front (+z) look along the angle a (x right, z down)
/** The angles (x right, z down) at which the three sides leave a corner. */
export const sideAngles = (n, nodes) => { const q = nodes[n.neighbors[0]], a = Math.atan2(q.z - n.z, q.x - n.x); return [a, a + TAU / 3, a - TAU / 3]; };
/** n: { id, x, z, structure }, dirs: the angles at which its sides leave, view: the angle from the board to you. Returns [{ g, m, s (shade), t (when it rises, 0..1), muted }]. */
export function layoutPlace(n, dirs, view, y) {
  const out = [], rnd = rng(n.id * 97 + (n.structure === "city" ? 7 : 1)), diff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), add = (g, r, a, look, o = {}) => out.push({ g, m: M(n.x + Math.cos(a) * r, y + (o.y || 0), n.z + Math.sin(a) * r, face(look), o.s || 1), s: o.shade ?? (rnd() - 0.5) * 0.3, t: o.t ?? rnd() * 0.5 });
  // positions as you see them: x to the right, f toward you; every house keeps off the three streets
  const c = Math.cos(view), q = Math.sin(view), world = (x, f) => [x * q + f * c, -x * c + f * q], flip = n.id % 2 ? 1 : -1, small = n.structure !== "city", turn0 = dirs[n.id % 3];
  const streets = (x, z, w) => { for (const d of dirs) { const u = Math.cos(d), v = Math.sin(d), t = x * u + z * v, s = -x * v + z * u; if (t > 0.03 && Math.abs(s) < w) { const g = (s < 0 ? -1 : 1) * w - s; x -= v * g; z += u * g; } } return [x, z]; };
  const at = (g, x, z, look, o) => add(g, Math.hypot(x, z), Math.atan2(z, x), look, o), hs = (y1, w = 1) => [w * (0.86 + rnd() * 0.26), y1 * (0.85 + rnd() * 0.35), w * (0.86 + rnd() * 0.24)];
  if (small) { // a loose handful of low houses on both sides of a lane
    add("village", 0, 0, 0, { shade: 0, t: 0 }); out[0].m = M(n.x, y, n.z, -turn0, [1, 1, 1]);
    [[-0.19, -0.075], [-0.085, -0.13], [0.03, -0.1], [0.14, -0.13], [-0.13, 0.045], [0.105, 0.005], [0.03, 0.125], [0.2, 0.075]].forEach(([a, f], i) => { const [x, z] = streets(...world(a * flip + (rnd() - 0.5) * 0.03, f + (rnd() - 0.5) * 0.03), 0.072); at("h" + (i === 2 ? 0 : (i * 2 + n.id) % 3), x, z, view + ((i + n.id) % 3 === 1 ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.7, { s: i === 2 ? [1.02, 1.2, 1.02] : hs(0.82, 0.86) }); });
    add("yard", 0.015, view, view, { shade: 0, t: 0.6, s: 0.62 });
    out.forEach((o) => { const e = o.m.elements, k = 1.13; [0, 1, 2, 4, 5, 6, 8, 9, 10].forEach((i) => { e[i] *= k; }); e[12] = n.x + (e[12] - n.x) * k; e[14] = n.z + (e[14] - n.z) * k; }); return out;
  }
  add("city", 0, 0, 0, { shade: 0, t: 0 }); add("wall", 0, 0, 0, { shade: 0, t: 0.15 }); out.forEach((o) => { o.m = M(n.x, y, n.z, -turn0); });
  const sq = dirs.map((d) => d + Math.PI / 3).sort((a, b) => diff(a, view) - diff(b, view))[0], [mx, mz] = [Math.cos(sq) * 0.15, Math.sin(sq) * 0.15], put = (g, x, f, o) => { const [X, Z] = world(x, f); at(g, X, Z, view + (o.a || 0), { ...o, y: hillY(Math.hypot(x, f)) - 0.012 }); return [X, Z]; };
  const T0 = put("tower", 0.035 * flip, -0.075, { shade: 0.1, t: 0.75, s: [1.2, 1.42, 1.2] }), H0 = put("hall", -0.105 * flip, -0.115, { shade: -0.05, t: 0.6, s: [1.12, 1.3, 1.1], a: 0.35 * flip }), spots = [];
  // rows of houses, a little out of line, higher toward the hill
  for (let i = -4; i <= 4; i += 1) for (let j = -4; j <= 4; j += 1) { const [x0, z0] = world(j * 0.088 + (i % 2 ? 0.045 : 0) + (rnd() - 0.5) * 0.022, i * 0.092 + (rnd() - 0.5) * 0.022), [x, z] = streets(x0, z0, 0.06), d = Math.hypot(x, z), a = Math.atan2(z, x); if (d > wallR(a - turn0) - 0.062 || Math.hypot(x - T0[0], z - T0[1]) < 0.095 || Math.hypot(x - H0[0], z - H0[1]) < 0.115 || Math.hypot(x - mx, z - mz) < 0.085 || spots.some((p) => Math.hypot(p.x - x, p.z - z) < 0.074)) continue; spots.push({ x, z, d }); }
  spots.sort((a, b) => a.d - b.d).slice(0, 20).forEach((p, i) => at("h" + ((i * 2 + n.id) % 3), p.x, p.z, view + ((i + n.id) % 4 === 1 ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.3, { s: hs(1.45 - p.d * 1.5, 0.9), y: hillY(p.d + 0.03) - 0.004, t: 0.2 + rnd() * 0.4 }));
  add("market", 0, 0, sq, { shade: 0, t: 0.7 }); return out;
}
/** Where the flag of a city flies. */
export const flagAt = (n, dirs, view, y) => { const t = layoutPlace(n, dirs, view, y).find((o) => o.g === "tower").m.elements; return [t[12], t[13] + 0.545 * 1.42, t[14]]; };

// ── small life (each one instanced draw call) ──
export function villagerGeo() { const b = new Batch(); b.add(cyl(0.007, 0.018, 0.045, 6), M(0, 0.026, 0), 1, SEAT); b.add(ico(0.0105), M(0, 0.057, 0), "#F3CBA6"); b.add(cyl(0.017, 0.017, 0.003, 7), M(0, 0.063, 0), "#E9CF8E"); b.add(cyl(0.007, 0.0095, 0.01, 6), M(0, 0.069, 0), "#E9CF8E"); return b.build(); }
export function henGeo() { const b = new Batch(); b.add(ico(0.0125), M(0, 0.017, 0, 0, [1.25, 1, 0.9]), 1, SEAT); b.add(ico(0.007), M(0.014, 0.03, 0), 1, SEAT); b.add(cone(0.003, 0.008, 3), M(0.0225, 0.029, 0, [0, 0, -Math.PI / 2]), "#F2A03C"); b.add(box(0.007, 0.005, 0.002), M(0.014, 0.0375, 0), "#E0352B"); return b.build(); }
export function sailGeo() { const b = new Batch(); for (let i = 0; i < 4; i += 1) { const m = M(0, 0, 0, [0, 0, i * Math.PI / 2]); b.add(box(0.007, 0.13, 0.006), m.clone().multiply(M(0, 0.065, 0)), DARK); b.add(box(0.032, 0.095, 0.004), m.clone().multiply(M(0.018, 0.08, 0.002, [0, 0.2, 0])), "#FFFAEC"); [0.045, 0.08, 0.115].forEach((y) => b.add(box(0.034, 0.004, 0.006), m.clone().multiply(M(0.018, y, 0.003)), WOOD)); } b.add(ico(0.012), M(0, 0, 0.004), DARK); return b.build(); }
/** The winding wheel of a big mine. */
export function headWheelGeo() { const b = new Batch(); b.add(new TorusGeometry(0.05, 0.0085, 4, 14), M(), "#3A3E46"); b.add(cyl(0.009, 0.009, 0.022, 6), M(0, 0, 0, [Math.PI / 2, 0, 0]), "#C9A24A"); for (let i = 0; i < 3; i += 1) b.add(box(0.096, 0.006, 0.005), M(0, 0, 0, [0, 0, i * Math.PI / 3]), "#6B7078"); return b.build(); }
export function flagGeo() { const b = new Batch(), n = 6, L = 0.105, y = (i, s) => s * 0.03 * (1 - (i / n) * 0.25), c = col("#fff"); for (let i = 0; i < n; i += 1) { const A = [(i / n) * L, y(i, -1), 0], B = [((i + 1) / n) * L, y(i + 1, -1), 0], C = [((i + 1) / n) * L, y(i + 1, 1), 0], D = [(i / n) * L, y(i, 1), 0]; b.quad(A, B, C, D, c, SEAT); b.quad(D, C, B, A, c, SEAT); } return b.build(); }
