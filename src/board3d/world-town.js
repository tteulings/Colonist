// w91 3D board, the WORLD look: what people and nature put on the land. Trees, hedges, boulders and bales; plastered houses under roofs in the player's
// colour, a walled city round a castle and a church; paved roads between kerbs in the player's colour. Every shape once, drawn many times.
import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry } from "../vendor/three-board3d.js";
import { Batch, M, rng, col, mixc, box, cone, cyl, ico, gable, SEAT, WINDOW } from "./geo.js";
import { ridgeSnow } from "./season3d.js"; // w99 snow on the ridge, in the season
import { placeGeos, hillY } from "./places.js";

const TAU = Math.PI * 2, PLASTER = ["#F3E9CF", "#EBDDBE", "#E9DFCA"], TIMBER = "#5B4433", STONE = "#B9B1A1", STONE2 = "#9A9384", CASTLE = "#F1E9D6", SLATE = "#5A5F68";
/** A geometry with round shading: points, their own normals and colours (linear). */
function smoothGeo(P, N, C) { const g = new BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new Float32BufferAttribute(a, k)); at("position", P, 3); at("normal", N, 3); at("color", C, 3); at("mk", new Float32Array(P.length / 3), 1); return g; }
function blobs(list, lean) { // round lumps: [x, y, z, rx, ry, colour below, colour above]
  const P = [], N = [], C = [], R = rng(31); list.forEach(([x, y, z, rx, ry, lo, hi, d = lean ? 0 : 1]) => {
    const g = new IcosahedronGeometry(1, d), p = g.attributes.position, seen = new Map(), a = col(lo), b = col(hi);
    for (let i = 0; i < p.count; i += 1) { const v = [p.getX(i), p.getY(i), p.getZ(i)], k = v.map((q) => q.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, 0.8 + R() * 0.36); const s = seen.get(k), t = Math.max(0, Math.min(1, v[1] * 0.55 + 0.5)); P.push(x + v[0] * rx * s, y + v[1] * ry * s, z + v[2] * rx * s); N.push(...v); C.push(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t); } g.dispose(); });
  return smoothGeo(P, N, C);
}
export function pine(lean) { // tiers of drooping boughs, dark inside and lighter at the tips
  const P = [], N = [], C = [], n = lean ? 5 : 11, tiers = lean ? [[0.026, 0.120, 0.052], [0.075, 0.185, 0.036]] : [[0.014, 0.074, 0.053], [0.042, 0.102, 0.046], [0.070, 0.130, 0.038], [0.098, 0.160, 0.029], [0.126, 0.194, 0.019]], a = col("#182A1C"), b = col("#456036"); tiers.forEach(([y0, y1, r], k) => { for (let i = 0; i < n; i += 1) { const t = (q) => (q / n) * TAU + k * 0.6, w = (q) => r * (q % 2 ? 0.80 : 1.1), p = (q) => [Math.cos(t(q)) * w(q % n), y0 - (q % 2 ? 0 : 0.008), Math.sin(t(q)) * w(q % n)], nn = (q) => { const l = Math.hypot(1, 0.55); return [Math.cos(t(q)) / l, 0.55 / l, Math.sin(t(q)) / l]; }; P.push(0, y1, 0, ...p(i + 1), ...p(i)); N.push(...nn(i + 0.5).map((v, m) => (m === 1 ? v + 0.4 : v)), ...nn(i + 1), ...nn(i)); [0.55, 1, 1].forEach((f) => C.push(a.r + (b.r - a.r) * f, a.g + (b.g - a.g) * f, a.b + (b.b - a.b) * f)); } }); return smoothGeo(P, N, C); }
export const leaf = (lean) => blobs(lean ? [[0, 0.072, 0, 0.052, 0.05, "#26381D", "#6C8240", 0], [0.026, 0.05, 0.016, 0.034, 0.032, "#26381D", "#5F7639", 0]] : [[0, 0.068, 0, 0.042, 0.040, "#1E2E18", "#5F7639"], [0.012, 0.106, 0.004, 0.022, 0.018, "#3E5429", "#7C914C", 0], [-0.020, 0.094, 0.018, 0.022, 0.018, "#3A5027", "#738A46", 0], [-0.016, 0.092, -0.024, 0.021, 0.018, "#3A5027", "#738A46", 0], [0.034, 0.080, -0.014, 0.021, 0.018, "#31461F", "#6C8240", 0], [0.024, 0.074, 0.032, 0.022, 0.018, "#31461F", "#6C8240", 0], [-0.042, 0.068, -0.002, 0.021, 0.019, "#2C401E", "#647B3B", 0]], lean);
export const bush = () => blobs([[0, 0.014, 0, 0.027, 0.021, "#26381D", "#5E7539", 0]], true);
export const rock = () => blobs([[0, 0.012, 0, 0.034, 0.026, "#6A635A", "#A39A8A", 1], [0.026, 0.006, 0.014, 0.018, 0.014, "#6A635A", "#9C9384", 0]], true);
/** Lumps of gold beside each other: pale facets on top, dark brass below: a cold yellow, never the orange of a player, as metal has it, and one glint. */
export const nugget = () => { const b = new Batch(); [[0, 0.024, 0, 0.044], [0.052, 0.012, 0.022, 0.026], [-0.036, 0.010, 0.036, 0.020]].forEach(([x, y, z, r], k) => b.add(new IcosahedronGeometry(r, 0), M(x, y, z, [k, k * 2, 0.4], [1.2, 0.95, 1]), (a, c, d) => { const u = c / r + 0.25 * Math.sin(a / r * 5 + d / r * 3 + k); return u > 0.45 ? "#FFE07A" : u > 0.05 ? "#F0BC22" : u > -0.3 ? "#B28412" : "#58400A"; }));
  const g = [-0.012, 0.074, -0.010]; [0, 1, 2, 3].forEach((i) => { const a = i * Math.PI / 2 + 0.4, c = Math.cos(a), s = Math.sin(a), l = i % 2 ? 0.030 : 0.044, w = 0.006; b.tri([g[0] + s * w, g[1], g[2] - c * w], [g[0] - s * w, g[1], g[2] + c * w], [g[0] + c * l, g[1], g[2] + s * l], col("#FFFFFF")); b.tri([g[0] - s * w, g[1], g[2] + c * w], [g[0] + s * w, g[1], g[2] - c * w], [g[0] + c * l, g[1], g[2] + s * l], col("#FFFFFF")); }); return b.build(); };
export const bale = () => { const b = new Batch(); b.add(cyl(0.019, 0.019, 0.026, 8), M(0, 0.017, 0, [Math.PI / 2, 0, 0]), (x, y) => (Math.abs(y) > 0.012 ? "#C9A25A" : "#DDBB74")); return b.build(); };

function house(kind, near) {
  const b = new Batch(), [W, D, H, R] = [[0.050, 0.070, 0.044, 0.078], [0.046, 0.086, 0.042, 0.074], [0.062, 0.062, 0.050, 0.090]][kind], wall = PLASTER[kind], sh = (s) => col("#fff").clone().multiplyScalar(s), e = near ? 0.007 : 0.010, X = W / 2 + e, Z = D / 2 + e;
  b.add(box(W, H + 0.03, D), M(0, H / 2 - 0.015, 0), (x, y, z) => (Math.abs(z) > D / 2 - 0.002 ? wall : mixc(wall, "#A5947A", 0.18)));
  if (kind < 2) { const g = (s) => b.tri([-W / 2, H, s * D / 2], [s * W / 2 * (s > 0 ? 1 : -1), H, s * D / 2], [0, R - 0.004, s * D / 2], col(wall)); g(1); b.tri([W / 2, H, -D / 2], [-W / 2, H, -D / 2], [0, R - 0.004, -D / 2], col(wall)); b.quad([X, H - 0.005, Z], [X, H - 0.005, -Z], [0, R, -Z], [0, R, Z], sh(1), SEAT); b.quad([-X, H - 0.005, -Z], [-X, H - 0.005, Z], [0, R, Z], [0, R, -Z], sh(0.86), SEAT); b.quad([-0.004, R - 0.002, Z], [0.004, R - 0.002, Z], [0.004, R - 0.002, -Z], [-0.004, R - 0.002, -Z], sh(0.6), SEAT); ridgeSnow(b, { gable: true, X, Z, y0: H - 0.005, R }); }
  else { const r = 0.014, P = [-r, R, 0], Q = [r, R, 0], A = [-X, H - 0.004, Z], C = [X, H - 0.004, Z], F = [X, H - 0.004, -Z], G = [-X, H - 0.004, -Z]; b.quad(A, C, Q, P, sh(1), SEAT); b.quad(F, G, P, Q, sh(0.84), SEAT); b.tri(C, F, Q, sh(0.95), SEAT); b.tri(G, A, P, sh(0.9), SEAT); ridgeSnow(b, { A, C, F, G, P, Q }); }
  b.add(box(0.009, 0.026, 0.009), M(W * 0.2, R - 0.004, -D * 0.22), "#8A5A44");
  const pane = (x, y, z, s) => { const w = near ? 0.0045 : 0.008, h = near ? 0.006 : 0.008, zz = z + s * 0.0008; const q = [[x - w * s, y - h, zz], [x + w * s, y - h, zz], [x + w * s, y + h, zz], [x - w * s, y + h, zz]]; b.quad(...q, col("#2B2622"), WINDOW); }; [-1, 1].forEach((s) => pane(s * W * 0.24, H * 0.6, D / 2, 1)); pane(0, H * 0.6, -D / 2, -1);
  if (near) { [-1, 1].forEach((s) => { [-0.25, 0.22].forEach((f) => b.add(box(0.002, 0.011, 0.009), M(s * W / 2, H * 0.58, D * f), "#2B2622", WINDOW)); b.add(box(0.0035, H, 0.0035), M(s * (W / 2 - 0.001), H / 2, D / 2), TIMBER); }); b.add(box(W, 0.003, 0.003), M(0, H - 0.003, D / 2 + 0.001), TIMBER); b.add(box(0.011, 0.02, 0.003), M(0, 0.01, D / 2), "#4A3527"); if (kind < 2) b.add(box(0.003, R - H - 0.004, 0.003), M(0, (H + R) / 2 - 0.004, D / 2 + 0.001), TIMBER); b.add(box(0.012, 0.004, 0.012), M(W * 0.2, R + 0.010, -D * 0.22), "#6B4534"); }
  return b.build();
}
/** The castle in the middle of a city: a keep with four round towers under pointed roofs. */
function keep(near) {
  const b = new Batch(), n = near ? 10 : 6; b.add(box(0.088, 0.17, 0.088), M(0, 0.075, 0), (x, y, z) => (Math.abs(z) > 0.04 ? CASTLE : mixc(CASTLE, STONE2, 0.35))); [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([i, k]) => { b.add(box(i ? 0.012 : 0.1, 0.02, k ? 0.012 : 0.1), M(i * 0.045, 0.168, k * 0.045), CASTLE); }); b.add(box(0.04, 0.03, 0.04), M(0, 0.17, 0), mixc(CASTLE, STONE2, 0.2)); // an open roof of light stone, so that it stands out from the roofs of the houses
  [[-1, -1, 0.21], [1, -1, 0.25], [1, 1, 0.18], [-1, 1, 0.18]].forEach(([x, z, h]) => { b.add(cyl(0.020, 0.023, h + 0.02, n), M(x * 0.048, h / 2 - 0.01, z * 0.048), (a, y) => (y > h / 2 - 0.02 ? "#FBF6E8" : CASTLE)); b.add(cyl(0.025, 0.022, 0.012, n), M(x * 0.048, h, z * 0.048), "#FBF6E8"); b.add(cone(0.027, 0.066, n), M(x * 0.048, h + 0.039, z * 0.048), (a) => (a > 0 ? 1 : 0.88), SEAT); if (near) [0.45, 0.78].forEach((t) => b.add(box(0.006, 0.013, 0.004), M(x * 0.048, h * t, z * 0.048 + 0.021), "#2B2622", WINDOW)); });
  [-1, 0, 1].forEach((i) => b.add(box(0.008, 0.017, 0.003), M(i * 0.024, 0.12, 0.0445), "#2B2622", WINDOW)); b.add(cyl(0.0015, 0.002, 0.07, 4), M(0.048, 0.33, -0.048), TIMBER); return b.build();
}
function church(near) {
  const b = new Batch(), W = 0.052, D = 0.12, H = 0.062; b.add(box(W, H + 0.03, D), M(0, H / 2 - 0.015, 0), (x, y, z) => (Math.abs(z) > 0.055 ? "#D8D0BE" : "#C3BAA8")); b.add(gable(W + 0.012, 0.004, 0.052, D + 0.008), M(0, H - 0.003, 0), (x, y, z) => (Math.abs(z) > 0.06 ? 0.8 : x > 0 ? 1 : 0.85), SEAT);
  b.add(box(0.036, 0.16, 0.036), M(0, 0.07, D / 2 + 0.012), (x) => (Math.abs(x) > 0.017 ? "#BDB4A2" : "#D8D0BE")); b.add(cone(0.028, 0.10, 4), M(0, 0.20, D / 2 + 0.012, Math.PI / 4), (x) => (x > 0 ? 1 : 0.84), SEAT); [-1, 1].forEach((s) => { for (let i = 0; i < 4; i += 1) b.add(box(0.003, 0.028, 0.008), M(s * W / 2, H * 0.5, -0.042 + i * 0.027), "#2B2622", WINDOW); if (near) [0, 1, 2].forEach((i) => b.add(box(0.012, 0.045, 0.005), M(s * (W / 2 + 0.005), 0.02, -0.028 + i * 0.027), "#C3BAA8")); }); b.add(box(0.009, 0.016, 0.003), M(0, 0.125, D / 2 + 0.031), "#2B2622", WINDOW); return b.build();
}
/** The same names as placeGeos(): the scene draws them the same way. */
export function townGeos() {
  const G = placeGeos(), near = {}, far = {}; [0, 1, 2].forEach((k) => { near["h" + k] = house(k, true); far["h" + k] = house(k, false); }); Object.assign(near, { tower: keep(true), hall: church(true), wall: G.near.wall, city: G.near.city }); Object.assign(far, { tower: keep(false), hall: church(false), wall: G.far.wall, city: G.far.city });
  return { near, far, both: G.both, detail: G.detail };
}
const face = (a) => Math.PI / 2 - a, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** One place: { g, m, s, t } like layoutPlace(). A village follows its three lanes; a city fills its wall, higher and closer toward the castle. */
export function layoutTown(n, dirs, view, y, big = 1) { // big: a village that much larger about its corner
  const out = [], R = rng(n.id * 131 + (n.structure === "city" ? 7 : 1)), turn = dirs[n.id % 3], city = n.structure === "city", put = (g, x, z, look, s, o = {}) => out.push({ g, m: M(n.x + x, y + (o.y || 0), n.z + z, face(look), s), s: o.shade ?? (R() - 0.5) * 0.36, t: o.t ?? R() * 0.5 }), got = [];
  const free = (x, z, r) => got.every(([a, b, q]) => Math.hypot(a - x, b - z) > r + q), lane = (x, z) => Math.min(...dirs.map((d) => { const u = Math.cos(d), v = Math.sin(d), t = x * u + z * v; return t > 0 ? Math.abs(-x * v + z * u) : 9; }));
  if (!city) {
    put("village", 0, 0, 0, 1.0, { shade: 0, t: 0 }); out[0].m = M(n.x, y, n.z, -turn, [1.08, 1, 1.08]); put("yard", Math.cos(view) * 0.01, Math.sin(view) * 0.01, view, 0.5, { shade: 0, t: 0.6 }); got.push([0, 0, 0.026]);
    // six or seven good houses, one on each side of each lane, gable or eaves to it: a street, not a heap
    dirs.forEach((d, q) => [-1, 1].forEach((s) => { const r = 0.160 + R() * 0.02, off = 0.100 + R() * 0.008, x = Math.cos(d) * r - Math.sin(d) * off * s, z = Math.sin(d) * r + Math.cos(d) * off * s; got.push([x, z, 0.05]); put("h" + ((q * 2 + (s > 0 ? 1 : 0) + n.id) % 3), x, z, d + ((q + n.id) % 2 ? Math.PI / 2 : 0) + (R() - 0.5) * 0.16, [1.76 + R() * 0.12, 1.66 + R() * 0.2, 1.56 + R() * 0.12], { shade: (R() - 0.5) * 0.2 }); }));
    { const d = dirs[(n.id + 1) % 3], s = n.id % 2 ? 1 : -1, r = 0.292, x = Math.cos(d) * r - Math.sin(d) * 0.098 * s, z = Math.sin(d) * r + Math.cos(d) * 0.098 * s; put("h1", x, z, d + (R() - 0.5) * 0.2, [1.5, 1.5, 1.36], { shade: -0.08 }); }
    if (big !== 1) out.forEach(({ m: { elements: e } }) => { for (let i = 0; i < 11; i += 1) e[i] *= big; e[12] = n.x + (e[12] - n.x) * big; e[13] = y + (e[13] - y) * big; e[14] = n.z + (e[14] - n.z) * big; });
    return out;
  }
  put("city", 0, 0, 0, 1, { shade: 0, t: 0 }); put("wall", 0, 0, 0, 1, { shade: 0, t: 0.15 }); out.forEach((o) => { o.m = M(n.x, y, n.z, -turn); });
  const up = (x, z) => hillY(Math.hypot(x, z)) - 0.004, back = view + Math.PI, kx = Math.cos(back) * 0.045, kz = Math.sin(back) * 0.045; put("tower", kx, kz, view, [2.0, 2.5, 2.0], { y: up(kx, kz) - 0.01, shade: 0.05, t: 0.75 }); got.push([kx, kz, 0.105]);
  const ca = back + (n.id % 2 ? 1.25 : -1.25), cx = Math.cos(ca) * 0.18, cz = Math.sin(ca) * 0.18; put("hall", cx, cz, view + 0.35, 1.3, { y: up(cx, cz) - 0.008, shade: 0, t: 0.6 }); got.push([cx, cz, 0.052], [cx + Math.cos(view + 0.35) * 0.05, cz + Math.sin(view + 0.35) * 0.05, 0.04]);
  for (let ring = 0; ring < 3; ring += 1) { const r = 0.135 + ring * 0.068, k = Math.round(TAU * r / 0.094); for (let i = 0; i < k; i += 1) { const a = (i + (ring % 2) * 0.5) / k * TAU + (R() - 0.5) * 0.1, rr = r + (R() - 0.5) * 0.012, x = Math.cos(a) * rr, z = Math.sin(a) * rr, lim = 0.292 + 0.03 * Math.cos(3 * wrap(a - turn) + Math.PI); if (rr > lim || lane(x, z) < 0.05 || !free(x, z, 0.036)) continue; got.push([x, z, 0.036]); put("h" + ((i * 2 + ring + n.id) % 3), x, z, a + (R() < 0.65 ? 0 : Math.PI / 2) + (R() - 0.5) * 0.2, [1.3 + R() * 0.14, 1.25 + R() * 0.25, 1.24 + R() * 0.14], { y: up(x, z), t: 0.2 + R() * 0.4 }); } }
  return out;
}
export const flagTop = (n, dirs, view, y) => { const t = layoutTown(n, dirs, view, y).find((o) => o.g === "tower").m, e = t.elements; return [e[12] + (e[0] * 0.048 - e[8] * 0.048), e[13] + 0.345 * e[5], e[14] + (e[2] * 0.048 - e[10] * 0.048)]; };

/** A stretch of road of length 1: paving stones between two kerbs in the player's colour, on a low bank. Its joint: the same, round. */
export function roadGeos() {
  const b = new Batch(), j = new Batch(), f = (p, q, y0, y1, s, c, mk) => b.quad([-0.5 * s, y0, s * p], [0.5 * s, y0, s * p], [0.5 * s, y1, s * q], [-0.5 * s, y1, s * q], c, mk), w = (s) => col("#fff").clone().multiplyScalar(s), pave = col("#C9B48E"), earth = col("#8A7550");
  [1, -1].forEach((s) => { f(0.024, 0, 0.0125, 0.0135, s, pave, 0); f(0.026, 0.024, 0.0165, 0.0125, s, w(0.7), SEAT); f(0.066, 0.026, 0.0125, 0.0165, s, w(1), SEAT); f(0.072, 0.066, 0.002, 0.0125, s, w(0.55), SEAT); f(0.094, 0.072, -0.012, 0.002, s, earth, 0); });
  const n = 14, ring = (r0, y0, r1, y1, c, mk) => { for (let i = 0; i < n; i += 1) { const p = (r, y, q) => [Math.cos(q / n * TAU) * r, y, Math.sin(q / n * TAU) * r]; if (r1) j.quad(p(r0, y0, i + 1), p(r0, y0, i), p(r1, y1, i), p(r1, y1, i + 1), c, mk); else j.tri(p(r0, y0, i + 1), p(r0, y0, i), [0, y1, 0], c, mk); } };
  ring(0.024, 0.0130, 0, 0.0140, pave, 0); ring(0.066, 0.0105, 0.024, 0.0118, w(1), SEAT); ring(0.072, 0.002, 0.066, 0.0105, w(0.55), SEAT); ring(0.094, -0.012, 0.072, 0.002, earth, 0); 
  // the end of a road that goes no further yet: the kerbs draw in and sink, and the stones run out into the lane
  const e = new Batch(), N = 7, L = 0.15, at = (i) => { const t = i / N, k = 1 - t * t; return { x: t * L, a: 0.024 * (0.45 + 0.55 * k), b: 0.066 * (0.34 + 0.66 * k) - 0.012 * t, y: 0.0150 * k - 0.0035 * t, z: 0.094 * (0.36 + 0.64 * k) }; };
  for (let i = 0; i < N; i += 1) { const p = at(i), q = at(i + 1), far = i > N - 3, kerb = (s) => (far ? mixc("#C9B48E", "#8A7550", s) : w(1 - s)); [1, -1].forEach((s) => { const f4 = (r1, y1, r2, y2, R1, Y1, R2, Y2, c, mk) => { const A = [p.x, y1, s * r1], C = [q.x, Y1, s * R1], D = [q.x, Y2, s * R2], E = [p.x, y2, s * r2]; if (s > 0) e.quad(A, C, D, E, c, mk); else e.quad(E, D, C, A, c, mk); }; f4(p.a, p.y - 0.001, 0, p.y, q.a, q.y - 0.001, 0, q.y, pave, 0); f4(p.b, p.y - 0.002, p.a, p.y + 0.001, q.b, q.y - 0.002, q.a, q.y + 0.001, kerb(0), far ? 0 : SEAT); f4(p.z, -0.012, p.b, p.y - 0.002, q.z, -0.012, q.b, q.y - 0.002, earth, 0); }); }
  return [b.build(), j.build(), e.build()];
}
export { SLATE };
