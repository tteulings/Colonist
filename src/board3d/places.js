// w81 3D board: villages and towns as you see them on a campaign map, many tiny houses seen from high up. A settlement is an open village of eight
// houses round a yard; a city is walled, its houses packed in two rings that climb to a clock tower and a hall. Every house is an instance of one of
// three shapes (own size and shade each); the seat colour is the tint of the instance. Seen from afar a house is only its walls and roof.
import { TorusGeometry } from "../vendor/three-board3d.js";
import { Batch, M, rng, col, mixc, box, cone, cyl, ico, gable, PLAIN, SEAT, WINDOW, TRIM, LAMP, YARD } from "./geo.js";

const CREAM = "#F1E6CC", WOOD = "#A57A50", DARK = "#6E4C30", STONE = "#CDC4B1", STONE2 = "#ADA492", TAU = Math.PI * 2;
const WALL = 0.74, WALL2 = 0.62, ROOF = 1, ROOF2 = 0.86; // how much of the seat colour a wall and a roof show
/** Footprint radius, and how far from the corner a road ends (0 = it runs on into the next road). */
export const RADIUS = { settlement: 0.285, city: 0.345 };

// ── the house shapes: about 0.095 wide, 0.115 deep, front at +z ──
function house(kind, near) {
  const b = new Batch(), W = [0.092, 0.088, 0.108][kind], D = [0.112, 0.118, 0.1][kind], H = [0.082, 0.07, 0.076][kind], R = [0.15, 0.142, 0.132][kind], f = D / 2;
  const walls = box(W, H + 0.03, D); b.add(walls, M(0, H / 2 - 0.015, 0), (x, y, z) => (Math.abs(z) > f - 0.002 ? WALL : WALL2), SEAT);
  if (kind < 2) { b.add(gable(W + 0.012, 0.005, R - H + 0.005, D + (kind ? 0.012 : -0.012)), M(0, H - 0.004, kind ? 0 : -0.007), (x, y, z) => (Math.abs(z) > f - 0.012 ? WALL : x > 0 ? ROOF : ROOF2), SEAT); } else { // a hipped roof
    const e = 0.007, x = W / 2 + e, z = f + e, r = 0.026, q = (a, c, d, g, s) => (g ? b.quad(a, c, d, g, col("#fff").clone().multiplyScalar(s), SEAT) : b.tri(a, c, d, col("#fff").clone().multiplyScalar(s), SEAT));
    const A = [-x, H, z], B = [x, H, z], C = [x, H, -z], E = [-x, H, -z], P = [-r, R, 0], Q = [r, R, 0]; q(A, B, Q, P, ROOF); q(C, E, P, Q, ROOF2); q(B, C, Q, null, 0.93); q(E, A, P, null, 0.9);
  }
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
/** The ground of a village: trodden earth, with a lane to each road. */
function villageYard() { const b = new Batch(), r = rng(5), K = 24, R = RADIUS.settlement, c = (l) => mixc(l ? "#C9AC78" : "#B9A66E", "#A98F5C", r() * 0.5); for (let i = 0; i < K; i += 1) { const a = (i / K) * TAU, a2 = ((i + 1) / K) * TAU, lane = i % 8 === 0 || i % 8 === 7, j = (k) => R * (k % 8 === 0 || k % 8 === 1 || k % 8 === 7 ? 1 : 0.96 + 0.05 * Math.sin((k % K) * 2.3)); b.tri([0, 0.012, 0], P3(0.12, a2, 0.012), P3(0.12, a, 0.012), col(c(true)), YARD); b.quad(P3(0.12, a, 0.012), P3(0.12, a2, 0.012), P3(j(i + 1), a2, 0.012), P3(j(i), a, 0.012), col(c(lane)), YARD); b.quad(P3(j(i), a, 0.012), P3(j(i + 1), a2, 0.012), P3(j(i + 1) * 1.05, a2, -0.05), P3(j(i) * 1.05, a, -0.05), col("#A98F5C"), YARD); } return b.build(); }
/** The ground of a city: cobbles in three terraces, the wall with six small towers and a gate over every road. */
function cityGround() {
  const b = new Batch(), K = 36, disc = (r, y, y0, c1, c2) => { for (let i = 0; i < K; i += 1) { const a = (i / K) * TAU, a2 = ((i + 1) / K) * TAU; b.tri([0, y, 0], P3(r, a2, y), P3(r, a, y), col(i % 2 ? c1 : c2), YARD); b.quad(P3(r, a, y), P3(r, a2, y), P3(r * 1.02, a2, y0), P3(r * 1.02, a, y0), col(STONE2), YARD); } };
  disc(0.345, 0.014, -0.05, "#C2B8A3", "#B8AE98"); disc(0.205, 0.05, 0.01, "#CBC1AD", "#BFB5A0"); disc(0.095, 0.085, 0.045, "#D2C9B6", "#C6BCA8"); return b.build();
}
function wallGeo() {
  const b = new Batch(), r = 0.33, n = 6; D3.forEach((d) => { for (let i = 0; i < n; i += 1) { const a = d + (15 + (i + 0.5) * 15) * Math.PI / 180, p = P3(r, a, 0.028); b.add(box(0.022, 0.085, 0.09), M(...p, -a), i % 2 ? STONE : "#C2B8A4"); b.add(box(0.028, 0.012, 0.028), M(p[0], 0.076, p[2], -a), STONE); }
    [-1, 1].forEach((s) => { const p = P3(r + 0.004, d + s * 0.25); b.add(cyl(0.024, 0.029, 0.14, 7), M(p[0], 0.055, p[2]), (x, y) => (y > 0.03 ? "#D8CFBC" : "#BDB39E")); b.add(cone(0.033, 0.055, 7), M(p[0], 0.152, p[2]), 0.98, SEAT); });
    const g = P3(r + 0.004, d); b.add(box(0.026, 0.024, 0.14), M(g[0], 0.112, g[2], -d), STONE); b.add(gable(0.04, 0.004, 0.028, 0.14), M(g[0], 0.123, g[2], -d), 0.9, SEAT); [-1, 1].forEach((s) => { const q = P3(r + 0.004, d + s * 0.36); b.add(box(0.006, 0.012, 0.006), M(q[0] * 1.09, 0.09, q[2] * 1.09), "#FFE7A6", LAMP); }); });
  return b.build();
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
function farWall() { const b = new Batch(), r = 0.33, n = 4; D3.forEach((d) => { for (let i = 0; i < n; i += 1) { const a = d + (15 + (i + 0.5) * 22.5) * Math.PI / 180, p = P3(r - 0.004, a, 0.026); b.add(box(0.026, 0.1, 0.134), M(...p, -a), i % 2 ? STONE : "#C2B8A4"); } [-1, 1].forEach((s) => { const p = P3(r + 0.004, d + s * 0.25); b.add(cyl(0.025, 0.029, 0.14, 5), M(p[0], 0.055, p[2]), (x, y) => (y > 0.03 ? "#D8CFBC" : "#BDB39E")); b.add(cone(0.033, 0.055, 5), M(p[0], 0.152, p[2]), 0.98, SEAT); }); const g = P3(r + 0.004, d); b.add(gable(0.04, 0.026, 0.05, 0.14), M(g[0], 0.1, g[2], -d), 0.9, SEAT); }); return b.build(); }
function farGround() { const b = new Batch(), K = 24, R = 0.345; for (let i = 0; i < K; i += 1) { const a = (i / K) * TAU, a2 = ((i + 1) / K) * TAU; b.tri([0, 0.05, 0], P3(0.2, a2, 0.045), P3(0.2, a, 0.045), col("#C5BBA7"), YARD); b.quad(P3(0.2, a, 0.045), P3(0.2, a2, 0.045), P3(R, a2, 0.014), P3(R, a, 0.014), col("#BDB39E"), YARD); b.quad(P3(R, a, 0.014), P3(R, a2, 0.014), P3(R * 1.02, a2, -0.05), P3(R * 1.02, a, -0.05), col(STONE2), YARD); } return b.build(); }

/** Every shape once: near = close up, far = from the starting view. */
export function placeGeos() {
  const near = {}, far = {}; [0, 1, 2].forEach((k) => { near["h" + k] = house(k, true); far["h" + k] = house(k, false); });
  Object.assign(near, { tower: towerGeo(), hall: hallGeo(), wall: wallGeo(), city: cityGround() }); Object.assign(far, { tower: farTower(), hall: farHall(), wall: farWall(), city: farGround() });
  return { near, far, both: { village: villageYard() }, detail: { yard: yardThings(), market: marketThings() } };
}

// ── the layout of one place ──
const face = (a) => Math.PI / 2 - a; // the turn that lets a front (+z) look along the angle a (x right, z down)
/** The angles (x right, z down) at which the three sides leave a corner. */
export const sideAngles = (n, nodes) => { const q = nodes[n.neighbors[0]], a = Math.atan2(q.z - n.z, q.x - n.x); return [a, a + TAU / 3, a - TAU / 3]; };
/** n: { id, x, z, structure }, dirs: the angles at which its sides leave, view: the angle from the board to you. Returns [{ g, m, s (shade), t (when it rises, 0..1), muted }]. */
export function layoutPlace(n, dirs, view, y) {
  const out = [], rnd = rng(n.id * 97 + (n.structure === "city" ? 7 : 1)), diff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), add = (g, r, a, look, o = {}) => out.push({ g, m: M(n.x + Math.cos(a) * r, y + (o.y || 0), n.z + Math.sin(a) * r, face(look), o.s || 1), s: o.shade ?? (rnd() - 0.5) * 0.3, t: o.t ?? rnd() * 0.5 });
  const arcs = dirs.map((d) => d + Math.PI / 3).sort((a, b) => diff(a, view) - diff(b, view)), toYou = (a) => (diff(a, view) < Math.PI / 2 ? a : a + Math.PI); // arcs[0] is the side toward you
  const hs = (y1, w = 1) => [w * (0.88 + rnd() * 0.22), y1 * (0.9 + rnd() * 0.25), w * (0.88 + rnd() * 0.2)], deg = Math.PI / 180;
  if (n.structure !== "city") {
    add("village", 0, 0, 0, { shade: 0, t: 0 }); out[out.length - 1].m = M(n.x, y, n.z, -dirs[0]);
    arcs.forEach((c, i) => (i ? [-37, 0, 37] : [-34, 34]).forEach((o, j) => { const a = c + (o + (rnd() - 0.5) * 7) * deg, big = i === 1 && j === 1, turn = big ? 0 : (i + j + n.id) % 3 === 1 ? Math.PI / 2 : 0; add("h" + (big ? 0 : (i * 3 + j + n.id) % 3), 0.198 + rnd() * 0.018, a, toYou(a) + turn + (rnd() - 0.5) * 0.35, { s: big ? [1.12, 1.55, 1.12] : hs(i ? 1.08 : 0.86, i ? 1 : 0.9) }); }));
    add("yard", 0, 0, view, { shade: 0, t: 0.6 });
    return out;
  }
  add("city", 0, 0, 0, { shade: 0, t: 0 }); add("wall", 0, 0, 0, { shade: 0, t: 0.15 }); out.slice(-2).forEach((o) => { o.m = M(n.x, y, n.z, -dirs[0]); });
  arcs.forEach((c, i) => [-37, -12.5, 12.5, 37].forEach((o, j) => { const a = c + (o + (rnd() - 0.5) * 4) * deg; add("h" + ((i + j * 2 + n.id) % 3), 0.262 + rnd() * 0.008, a, toYou(a) + ((i + j + n.id) % 4 === 1 ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.16, { s: hs(1.12, 0.94), y: 0.012, t: 0.2 + rnd() * 0.35 }); }));
  [-26, 26].forEach((o, j) => { const a = arcs[1] + o * deg; add("h" + ((j + n.id) % 2), 0.148, a, toYou(a) + (rnd() - 0.5) * 0.15, { s: hs(1.4, 0.98), y: 0.048, t: 0.5 }); });
  add("hall", 0.142, arcs[2], toYou(arcs[2]) + 0.12, { shade: -0.1, y: 0.048, t: 0.6 }); add("tower", 0.02, arcs[0] + Math.PI, view, { shade: 0.04, y: 0.075, t: 0.75 }); add("market", 0, 0, arcs[0], { shade: 0, t: 0.7 });
  return out;
}
/** Where the flag of a city flies. */
export const flagAt = (n, dirs, view, y) => { const t = layoutPlace(n, dirs, view, y).find((o) => o.g === "tower").m.elements; return [t[12], t[13] + 0.545, t[14]]; };

// ── small life (each one instanced draw call) ──
export function villagerGeo() { const b = new Batch(); b.add(cyl(0.007, 0.018, 0.045, 6), M(0, 0.026, 0), 1, SEAT); b.add(ico(0.0105), M(0, 0.057, 0), "#F3CBA6"); b.add(cyl(0.017, 0.017, 0.003, 7), M(0, 0.063, 0), "#E9CF8E"); b.add(cyl(0.007, 0.0095, 0.01, 6), M(0, 0.069, 0), "#E9CF8E"); return b.build(); }
export function henGeo() { const b = new Batch(); b.add(ico(0.0125), M(0, 0.017, 0, 0, [1.25, 1, 0.9]), 1, SEAT); b.add(ico(0.007), M(0.014, 0.03, 0), 1, SEAT); b.add(cone(0.003, 0.008, 3), M(0.0225, 0.029, 0, [0, 0, -Math.PI / 2]), "#F2A03C"); b.add(box(0.007, 0.005, 0.002), M(0.014, 0.0375, 0), "#E0352B"); return b.build(); }
export function sailGeo() { const b = new Batch(); for (let i = 0; i < 4; i += 1) { const m = M(0, 0, 0, [0, 0, i * Math.PI / 2]); b.add(box(0.007, 0.13, 0.006), m.clone().multiply(M(0, 0.065, 0)), DARK); b.add(box(0.032, 0.095, 0.004), m.clone().multiply(M(0.018, 0.08, 0.002, [0, 0.2, 0])), "#FFFAEC"); [0.045, 0.08, 0.115].forEach((y) => b.add(box(0.034, 0.004, 0.006), m.clone().multiply(M(0.018, y, 0.003)), WOOD)); } b.add(ico(0.012), M(0, 0, 0.004), DARK); return b.build(); }
/** The winding wheel of a big mine. */
export function headWheelGeo() { const b = new Batch(); b.add(new TorusGeometry(0.05, 0.0065, 4, 14), M(), "#4A4E54"); b.add(cyl(0.009, 0.009, 0.022, 6), M(0, 0, 0, [Math.PI / 2, 0, 0]), "#C9A24A"); for (let i = 0; i < 3; i += 1) b.add(box(0.096, 0.006, 0.005), M(0, 0, 0, [0, 0, i * Math.PI / 3]), "#6B7078"); return b.build(); }
export function flagGeo() { const b = new Batch(), n = 6, L = 0.105, y = (i, s) => s * 0.03 * (1 - (i / n) * 0.25), c = col("#fff"); for (let i = 0; i < n; i += 1) { const A = [(i / n) * L, y(i, -1), 0], B = [((i + 1) / n) * L, y(i + 1, -1), 0], C = [((i + 1) / n) * L, y(i + 1, 1), 0], D = [(i / n) * L, y(i, 1), 0]; b.quad(A, B, C, D, c, SEAT); b.quad(D, C, B, A, c, SEAT); } return b.build(); }
