// w81 3D board: low-poly building blocks. A triangle batch with one colour and one "kind" per triangle, and the pieces made of it. No models are
// loaded, everything is made here. The kind (attribute mk) tells the shared material (./material.js) what a triangle is:
export const PLAIN = 0, SEAT = 1, WINDOW = 2, TRIM = 3, LAMP = 4, YARD = 5, EDGE_INK = 6; // EDGE_INK: the seat colour, dark for the white player (w104)
import { BufferGeometry, Float32BufferAttribute, Color, Matrix4, Vector3, BoxGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, OctahedronGeometry, LatheGeometry, Vector2, ExtrudeGeometry, Shape, Euler, Quaternion, TorusGeometry, PlaneGeometry } from "../vendor/three-board3d.js";

import { look as seasonLook } from "../themes/season.js"; // w92 the seasonal look (read when a geometry is built)
export const SNOW3 = "#F4F8FB";
export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const col = (c) => (c instanceof Color ? c : new Color(c));
export const mixc = (a, b, t) => col(a).clone().lerp(col(b), t);
const _v = new Vector3(), _q = new Quaternion(), _e = new Euler();
/** Matrix from position, yaw (or [x, y, z] rotation) and scale. */
export const M = (x = 0, y = 0, z = 0, rot = 0, s = 1) => {
  _e.set(...(Array.isArray(rot) ? rot : [0, rot, 0]));
  return new Matrix4().compose(new Vector3(x, y, z), _q.setFromEuler(_e), Array.isArray(s) ? new Vector3(...s) : new Vector3(s, s, s));
};

export class Batch {
  constructor() { this.p = []; this.c = []; this.k = []; }
  tri(a, b, c, color, mk = 0) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let i = 0; i < 3; i += 1) { this.c.push(color.r, color.g, color.b); this.k.push(mk); } }
  quad(a, b, c, d, color, mk = 0) { this.tri(a, b, c, color, mk); this.tri(a, c, d, color, mk); }
  /** color: a colour, a number (a grey shade in linear light: how much of the seat colour), or (x, y, z of the triangle's centre in the geometry's own space) => either. */
  add(geo, m, color, mk = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position, lin = (v) => (typeof v === "number" && v < 9 ? new Color().setRGB(v, v, v) : col(v)), fn = typeof color === "function" ? color : null, k = fn ? null : lin(color);
    const v = new Vector3(), e = m ? m.elements : null;
    for (let i = 0; i < a.count; i += 3) {
      let cc = k;
      if (fn) { let x = 0, y = 0, z = 0; for (let j = 0; j < 3; j += 1) { x += a.getX(i + j); y += a.getY(i + j); z += a.getZ(i + j); } cc = lin(fn(x / 3, y / 3, z / 3)); }
      for (let j = 0; j < 3; j += 1) { v.fromBufferAttribute(a, i + j); if (e) v.applyMatrix4(m); this.p.push(v.x, v.y, v.z); this.c.push(cc.r, cc.g, cc.b); this.k.push(mk); }
    }
    return this;
  }
  get tris() { return this.p.length / 9; }
  /** The finished arrays (positions, flat normals, colours, kinds): kept per tile and per town, so a change on the board rebuilds only what it touches. */
  freeze() {
    const p = new Float32Array(this.p), n = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
      for (let j = 0; j < 9; j += 3) { n[i + j] = x / l; n[i + j + 1] = y / l; n[i + j + 2] = z / l; }
    }
    return { p, n, c: new Float32Array(this.c), k: new Uint8Array(this.k) };
  }
  build() { return joined([this.freeze()]); }
}
/** One geometry of several frozen batches. */
export function joined(list) {
  const len = list.reduce((s, b) => s + b.k.length, 0), p = new Float32Array(len * 3), n = new Float32Array(len * 3), c = new Float32Array(len * 3), k = new Float32Array(len); let o = 0;
  list.forEach((b) => { p.set(b.p, o * 3); n.set(b.n, o * 3); c.set(b.c, o * 3); k.set(b.k, o); o += b.k.length; });
  const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(p, 3)); g.setAttribute("normal", new Float32BufferAttribute(n, 3)); g.setAttribute("color", new Float32BufferAttribute(c, 3)); g.setAttribute("mk", new Float32BufferAttribute(k, 1));
  return g;
}

/** The same geometry with, per corner, the way it grows (attribute out_): drawn a little larger underneath, it is the light line round a piece. */
export function outlineGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), a = g.attributes.position, map = new Map(), n = new Vector3(), u = new Vector3(), w = new Vector3(), A = new Vector3(), key = (i) => `${Math.round(a.getX(i) * 2e3)},${Math.round(a.getY(i) * 2e3)},${Math.round(a.getZ(i) * 2e3)}`;
  for (let i = 0; i < a.count; i += 3) {
    A.fromBufferAttribute(a, i); u.fromBufferAttribute(a, i + 1).sub(A); w.fromBufferAttribute(a, i + 2).sub(A); n.crossVectors(u, w); if (n.lengthSq() < 1e-14) continue; n.normalize();
    for (let j = 0; j < 3; j += 1) { const k = key(i + j), l = map.get(k) || []; if (!l.some((q) => q.dot(n) > 0.99)) l.push(n.clone()); map.set(k, l); }
  }
  const out = []; for (let i = 0; i < a.count; i += 1) { u.set(0, 0, 0); (map.get(key(i)) || []).forEach((q) => u.add(q)); u.normalize(); out.push(u.x, u.y, u.z); }
  const r = new BufferGeometry(); r.setAttribute("position", a.clone()); r.setAttribute("out_", new Float32BufferAttribute(out, 3)); return r;
}

export const box = (w, h, d) => new BoxGeometry(w, h, d);
export const cone = (r, h, n = 6, hs = 1) => new ConeGeometry(r, h, n, hs);
export const cyl = (r0, r1, h, n = 8) => new CylinderGeometry(r0, r1, h, n);
export const ico = (r, d = 0) => new IcosahedronGeometry(r, d);
export const lathe = (pts, n = 12) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), n);
/** A house body: gable front at z = +d/2, floor at y = 0. */
export function gable(w, wall, ridge, d) {
  const s = new Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, wall); s.lineTo(0, ridge); s.lineTo(-w / 2, wall); s.closePath();
  const g = new ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g;
}

/** Small stock near a town: a barrel, a crate, a sack; and a bit of fence. y = 0 is the ground. */
export function barrel(b, m, s = 1) { const g = lathe([[0.001, 0], [0.032, 0], [0.041, 0.045], [0.032, 0.09], [0.001, 0.09]], 8), k = M(0, 0, 0, 0, s); b.add(g, m.clone().multiply(k), (x, y) => (y > 0.088 ? "#C79A68" : "#9A6B40")); [0.022, 0.068].forEach((y) => b.add(cyl(0.041, 0.041, 0.01, 8), m.clone().multiply(k).multiply(M(0, y, 0)), "#4E4A46")); }
export function crate(b, m, s = 1) { const at = (...a) => m.clone().multiply(M(0, 0, 0, 0, s)).multiply(M(...a)); b.add(box(0.08, 0.07, 0.08), at(0, 0.035, 0), "#B98F5E"); [0.012, 0.062].forEach((y) => b.add(box(0.086, 0.014, 0.086), at(0, y, 0), "#8A6440")); }
export function fence(b, m, n = 3) { const at = (...a) => m.clone().multiply(M(...a)); for (let i = 0; i <= n; i += 1) b.add(box(0.016, 0.085, 0.016), at((i - n / 2) * 0.075, 0.035, 0), "#A57A50"); [0.035, 0.062].forEach((y) => b.add(box(n * 0.075 + 0.02, 0.012, 0.009), at(0, y, 0.004), "#C49A6A")); }

export function robberGeo() {
  const b = new Batch(), m = M(), g = lathe([[0.001, 0], [0.2, 0], [0.205, 0.05], [0.165, 0.22], [0.135, 0.42], [0.1, 0.5], [0.13, 0.56], [0.15, 0.65], [0.135, 0.75], [0.08, 0.83], [0.001, 0.87]], 14);
  b.add(g, m, (x, y) => mixc("#22282E", "#4A5560", Math.max(0, y - 0.45) * 0.9));
  b.add(box(0.15, 0.075, 0.03), m.clone().multiply(M(0, 0.67, 0.132)), "#12161A");
  [-0.036, 0.036].forEach((x) => b.add(box(0.036, 0.022, 0.012), m.clone().multiply(M(x, 0.672, 0.15)), "#F4EEE1"));
  return b.build();
}

// ── little moving things, each one geometry in one draw call ──
// the covered wagon drives along +x, its wheels stand on y = 0; wheels and legs are separate (instanced) so that they can turn and walk
export const WHEEL_R = 0.042, WHEELS = [-0.145, 0.012].flatMap((x) => [-1, 1].map((s) => [x, WHEEL_R, s * 0.056])), LEGS = [0.163, 0.252].flatMap((x, i) => [-1, 1].map((s) => [x, 0.082, s * 0.017, (i ? Math.PI : 0) + (s > 0 ? Math.PI : 0)]));
/** The covered wagon; the seat colour comes in as the tint of the instance. */
export function wagonGeo() {
  const b = new Batch(), WOOD = "#A57A50", DARK = "#6E4C30", CV = "#FFFAEC", load = 0;
  // bed with side boards, tailboard and bench
  b.add(box(0.23, 0.014, 0.094), M(-0.065, 0.066, 0), DARK); [-1, 1].forEach((s) => { b.add(box(0.235, 0.03, 0.009), M(-0.065, 0.087, s * 0.048), WOOD); b.add(box(0.235, 0.007, 0.012), M(-0.065, 0.103, s * 0.049), "#C79A68"); });
  b.add(box(0.009, 0.036, 0.1), M(-0.182, 0.088, 0), WOOD); b.add(box(0.03, 0.009, 0.09), M(0.052, 0.118, 0), "#C79A68"); b.add(box(0.02, 0.012, 0.13), M(WHEELS[0][0], WHEEL_R, 0), DARK); b.add(box(0.02, 0.012, 0.13), M(WHEELS[2][0], WHEEL_R, 0), DARK);
  // the hood: canvas that sags between its hoops, open at the front, a player-colour band round the middle
  const X0 = -0.182, L = 0.205, HO = 4, SUB = 3, A = 9, N = HO * SUB, R0 = 0.062;
  const pt = (i, a, inn = 0) => { const f = (i % SUB) / SUB, r = R0 + (i > N - 1 ? 0.007 : 0) - Math.sin(f * Math.PI) * 0.0045 - inn, t = (a / A) * Math.PI; return [X0 + (i / N) * L + (i === N ? 0.008 : 0), 0.102 + Math.sin(t) * r * 1.22, Math.cos(t) * r]; };
  for (let i = 0; i < N; i += 1) for (let a = 0; a < A; a += 1) { const mid = i >= 4 && i < 8, c = mid ? col("#FFFFFF") : col(i % 2 ? CV : "#F6EEDA"); b.quad(pt(i, a), pt(i + 1, a), pt(i + 1, a + 1), pt(i, a + 1), c, mid ? SEAT : PLAIN); b.quad(pt(i, a + 1, 0.004), pt(i + 1, a + 1, 0.004), pt(i + 1, a, 0.004), pt(i, a, 0.004), mixc("#B7A98A", "#3A2E22", 0.25)); }
  for (let h = 0; h <= HO; h += 1) for (let a = 0; a < A; a += 1) { const i = h * SUB, p = pt(i, a, -0.004), q = pt(i, a + 1, -0.004), dx = 0.0045; b.quad([p[0] - dx, p[1], p[2]], [p[0] + dx, p[1], p[2]], [q[0] + dx, q[1], q[2]], [q[0] - dx, q[1], q[2]], col("#B99A6C")); }
  for (let a = 0; a < A; a += 1) { b.tri([X0, 0.104, 0], pt(0, a), pt(0, a + 1), col("#EFE5CC")); } b.add(cyl(0.02, 0.02, 0.004, 8), M(X0 - 0.002, 0.135, 0, [0, 0, Math.PI / 2]), "#6A5A42");
  // the load: sacks, a barrel or logs, seen in the open front and hung at the back
  const sack = (x, y, z) => { b.add(ico(0.021, 1), M(x, y, z, 0.4, [1.05, 1.15, 0.9]), "#D9C08E"); b.add(cyl(0.004, 0.009, 0.012, 5), M(x, y + 0.026, z), "#B8995E"); };
  if (load % 3 === 0) { sack(0.012, 0.096, -0.022); sack(0.008, 0.098, 0.024); sack(-0.03, 0.1, 0); } else if (load % 3 === 1) { b.add(cyl(0.024, 0.024, 0.05, 8), M(0.004, 0.1, 0.018), "#9A6B40"); [0.086, 0.114].forEach((y) => b.add(cyl(0.0255, 0.0255, 0.006, 8), M(0.004, y, 0.018), "#4E4A46")); sack(0.006, 0.096, -0.024); } else [[-0.024, 0.084], [0, 0.084], [0.024, 0.084], [-0.012, 0.103], [0.012, 0.103]].forEach(([z, y]) => b.add(cyl(0.011, 0.011, 0.12, 6), M(-0.03, y, z, [0, 0, Math.PI / 2]), (x, Y) => (Math.abs(Y) > 0.058 ? "#EBCF9C" : "#8E6440")));
  b.add(cyl(0.016, 0.016, 0.034, 8), M(-0.2, 0.082, 0.022), "#8A5F38"); b.add(cyl(0.017, 0.017, 0.005, 8), M(-0.2, 0.09, 0.022), "#4E4A46"); // a water barrel at the back
  // the driver on the bench, in the player's colour, with a straw hat
  b.add(cyl(0.013, 0.02, 0.045, 7), M(0.052, 0.144, 0), "#FFFFFF", SEAT); b.add(box(0.034, 0.013, 0.03), M(0.068, 0.126, 0), "#4A3A2C"); b.add(box(0.011, 0.03, 0.026), M(0.084, 0.108, 0), "#4A3A2C"); [-1, 1].forEach((s) => b.add(box(0.036, 0.009, 0.009), M(0.067, 0.15, s * 0.017, [0, 0, -0.35]), "#FFFFFF", SEAT));
  b.add(ico(0.0125, 1), M(0.054, 0.178, 0), "#E8BE98"); b.add(cyl(0.023, 0.024, 0.004, 9), M(0.053, 0.186, 0), "#E2C27A"); b.add(cyl(0.01, 0.0135, 0.013, 8), M(0.053, 0.194, 0), "#E2C27A");
  // horse: round body, neck, head, mane, tail, collar, girth, shafts and reins
  const H = "#96613A", H2 = "#7E4E2C", MN = "#38241A";
  b.add(ico(0.034, 1), M(0.21, 0.104, 0, 0, [1.75, 0.98, 0.86]), H); b.add(ico(0.03, 1), M(0.172, 0.108, 0, 0, [1, 1.02, 0.95]), H); b.add(ico(0.028, 1), M(0.246, 0.11, 0, 0, [1, 1.08, 0.9]), H);
  b.add(cyl(0.0125, 0.022, 0.064, 7), M(0.272, 0.142, 0, [0, 0, -0.62]), H); b.add(ico(0.017, 1), M(0.294, 0.171, 0, [0, 0, -0.55], [1.25, 0.95, 0.8]), H); b.add(cyl(0.0085, 0.0125, 0.032, 6), M(0.313, 0.158, 0, [0, 0, 0.95]), H2); b.add(ico(0.009, 0), M(0.324, 0.15, 0), "#5A3A26");
  [-1, 1].forEach((s) => { b.add(new ConeGeometry(0.005, 0.017, 4), M(0.286, 0.19, s * 0.007), H2); b.add(box(0.004, 0.004, 0.003), M(0.302, 0.175, s * 0.0135), "#1A1210"); });
  [[0.252, 0.143], [0.262, 0.157], [0.272, 0.171], [0.281, 0.184]].forEach(([x, y]) => b.add(ico(0.0095, 0), M(x, y, 0, 0.5, [1, 1.35, 0.7]), MN));
  b.add(cyl(0.011, 0.003, 0.062, 5), M(0.139, 0.092, 0, [0, 0, -0.28]), MN);
  const collar = new TorusGeometry(0.0275, 0.0055, 5, 10); b.add(collar, M(0.256, 0.121, 0, [0, Math.PI / 2, 0], [0.92, 1.12, 1]), "#4A2A1C"); b.add(new TorusGeometry(0.033, 0.0035, 4, 10), M(0.2, 0.104, 0, [0, Math.PI / 2, 0], [0.9, 1.04, 1]), "#4A2A1C");
  [-1, 1].forEach((s) => { b.add(box(0.21, 0.008, 0.008), M(0.152, 0.094, s * 0.034, [0, 0, 0.07]), WOOD); const A1 = [0.085, 0.149, s * 0.012], B1 = [0.305, 0.163, s * 0.011]; b.add(box(Math.hypot(B1[0] - A1[0], B1[1] - A1[1]), 0.0025, 0.0025), M((A1[0] + B1[0]) / 2, (A1[1] + B1[1]) / 2, A1[2], [0, 0, Math.atan2(B1[1] - A1[1], B1[0] - A1[0])]), "#3A2418"); });
  return b.build();
}
export function wheelGeo() {
  const b = new Batch(); b.add(new TorusGeometry(WHEEL_R - 0.006, 0.006, 4, 14), M(), "#7A5636"); b.add(cyl(0.009, 0.009, 0.018, 7), M(0, 0, 0, [Math.PI / 2, 0, 0]), "#D9BC8C");
  for (let i = 0; i < 4; i += 1) b.add(box((WHEEL_R - 0.008) * 2, 0.0065, 0.006), M(0, 0, 0, [0, 0, (i / 4) * Math.PI]), "#B98F5E");
  return b.build();
}
export function legGeo() { const b = new Batch(); b.add(cyl(0.0095, 0.0065, 0.042, 5), M(0, -0.018, 0), "#8A5732"); b.add(cyl(0.006, 0.0055, 0.034, 5), M(0, -0.054, 0), "#7E4E2C"); b.add(cyl(0.0065, 0.0085, 0.012, 5), M(0, -0.076, 0), "#2E1E16"); return b.build(); }
/** A sailing boat; the sail takes the tint of the instance. */
export function boatGeo() {
  const b = new Batch(), hullAt = (y, k, h, c) => { const s = new Shape(); s.moveTo(-0.2 * k, 0.055 * k); s.lineTo(-0.2 * k, -0.055 * k); s.quadraticCurveTo(0.02, -0.1 * k, 0.25 * k, 0); s.quadraticCurveTo(0.02, 0.1 * k, -0.2 * k, 0.055 * k); const g = new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 }); g.rotateX(-Math.PI / 2); b.add(g, M(0, y, 0), c); };
  hullAt(-0.02, 0.9, 0.055, "#5E3F28"); hullAt(0.035, 1, 0.035, "#7E5A3A"); hullAt(0.07, 1.03, 0.012, "#C79A68"); hullAt(0.0825, 0.88, 0.002, "#A57A50");
  b.add(cyl(0.007, 0.011, 0.5, 6), M(0.03, 0.32, 0), "#4A3220"); b.add(cyl(0.006, 0.006, 0.25, 5), M(-0.095, 0.125, 0.012, [0, 0.1, Math.PI / 2]), "#4A3220"); b.add(cyl(0.004, 0.007, 0.1, 5), M(0.27, 0.095, 0, [0, 0, -1.35]), "#4A3220");
  const d2 = (P, c, mk = SEAT) => { b.tri(...P, col(c), mk); b.tri(P[0], P[2], P[1], col(c), mk); }, lerp = (A, B, t) => A.map((v, i) => v + (B[i] - v) * t);
  // the main sail in four cloths with a slight belly, a jib in front
  const top = [0.02, 0.54, 0], tack = [0.02, 0.135, 0], clew = [-0.21, 0.135, 0.03];
  for (let i = 0; i < 4; i += 1) { const a = i / 4, c = (i + 1) / 4, p = lerp(tack, top, a), q = lerp(tack, top, c), r = lerp(clew, top, a), s = lerp(clew, top, c), k = col(i % 2 ? "#F1F1F1" : "#FFFFFF"); r[2] += Math.sin(a * 3) * 0.02; s[2] += Math.sin(c * 3) * 0.02; d2([p, q, r], k); if (i < 3) d2([q, s, r], k); }
  // w104 a thin edge round the main sail: its own seat colour, so only the white player's sail gets a dark line (EDGE_INK)
  const leech = [0, 1, 2, 3, 4].map((i) => { const q = lerp(clew, top, i / 4); q[2] += Math.sin((i / 4) * 3) * 0.02; return q; }), ring = [tack, top, leech[3], leech[2], leech[1], clew], cx = (tack[0] + top[0] + clew[0]) / 3, cy = (tack[1] + top[1] + clew[1]) / 3;
  ring.forEach((A, i) => { const B2 = ring[(i + 1) % ring.length], w = 0.015, d = [B2[0] - A[0], B2[1] - A[1]], L = Math.hypot(d[0], d[1]) || 1, nx = -d[1] / L * w, ny = d[0] / L * w, s0 = ((A[0] + B2[0]) / 2 - cx) * nx + ((A[1] + B2[1]) / 2 - cy) * ny > 0 ? 1 : -1;
    [-1, 1].forEach((zs) => { const P0 = [A[0], A[1], A[2] + zs * 0.0035], P1 = [B2[0], B2[1], B2[2] + zs * 0.0035], P2 = [B2[0] - s0 * nx, B2[1] - s0 * ny, B2[2] + zs * 0.0035], P3 = [A[0] - s0 * nx, A[1] - s0 * ny, A[2] + zs * 0.0035]; d2([P0, P1, P2], "#FFFFFF", EDGE_INK); d2([P0, P2, P3], "#FFFFFF", EDGE_INK); }); });
  d2([[0.05, 0.5, 0], [0.06, 0.125, 0.012], [0.265, 0.11, 0]], "#E4E4E4");
  const rope = (A, B) => { const u = new Vector3(...A), v = new Vector3(...B), g = new CylinderGeometry(0.0025, 0.0025, u.distanceTo(v), 3); b.add(g, new Matrix4().compose(u.clone().add(v).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), v.clone().sub(u).normalize()), new Vector3(1, 1, 1)), "#4A3A2C"); };
  rope([0.03, 0.56, 0], [0.31, 0.11, 0]); rope([0.03, 0.56, 0], [-0.2, 0.085, 0]); [-1, 1].forEach((s) => { rope([0.03, 0.46, 0], [0.06, 0.08, s * 0.072]); rope([0.03, 0.46, 0], [-0.02, 0.08, s * 0.074]); });
  d2([[0.03, 0.575, 0], [0.03, 0.55, 0], [-0.05, 0.562, 0.01]], "#C2403A", PLAIN); crate(b, M(-0.13, 0.083, -0.008, 0.3), 0.55); b.add(box(0.012, 0.09, 0.02), M(-0.21, 0.03, 0), "#4A3220");
  return b.build();
}
/** What a moving boat leaves on the water, behind it (the boat looks along +x): x 0 at the stern .. 1 in uv. */
export function wakeGeo() { const g = new PlaneGeometry(1.5, 0.95); g.rotateX(-Math.PI / 2); g.translate(-0.93, 0, 0); return g; }
export function dolphinGeo() {
  const b = new Batch(), at = (x) => -x * x * 1.1, seg = [[0.27, 0.012], [0.2, 0.034], [0.1, 0.058], [0, 0.064], [-0.1, 0.05], [-0.2, 0.026], [-0.28, 0.01]], N = 7, P = seg.map(([x, r]) => Array.from({ length: N }, (_, i) => { const a = i / N * Math.PI * 2 + 0.2; return [x, at(x) + Math.sin(a) * r, Math.cos(a) * r * 0.8]; }));
  for (let k = 0; k + 1 < P.length; k += 1) for (let i = 0; i < N; i += 1) { const j = (i + 1) % N, up = Math.sin((i + 0.5) / N * Math.PI * 2 + 0.2) > -0.25; b.quad(P[k][i], P[k][j], P[k + 1][j], P[k + 1][i], col(up ? "#54768A" : "#D9E6E6")); }
  const two = (p, q, r, c) => { b.tri(p, q, r, col(c)); b.tri(p, r, q, col(c)); }; two([0.05, 0.055, 0], [-0.07, 0.045, 0], [-0.07, 0.125, 0], "#48687B"); [1, -1].forEach((s) => { two([-0.26, at(0.27), 0], [-0.36, at(0.33), s * 0.09], [-0.31, at(0.3), 0], "#48687B"); two([0.11, -0.035, s * 0.035], [0.03, -0.035, s * 0.035], [0, -0.09, s * 0.105], "#48687B"); });
  return b.build();
}
/** A bird from above: a small body and two wings (they beat in the shader, by z). It looks along +x. */
export function birdGeo() { const b = new Batch(), two = (p, q, r, c) => { b.tri(p, q, r, col(c)); b.tri(p, r, q, col(c)); }; two([0.05, 0.004, 0], [-0.012, 0.004, 0.012], [-0.012, 0.004, -0.012], "#F7F4EA"); two([-0.012, 0.004, 0.012], [-0.05, 0.002, 0], [-0.012, 0.004, -0.012], "#D8DAD4"); [1, -1].forEach((s) => { two([0.02, 0.004, s * 0.006], [-0.012, 0.004, s * 0.008], [0.012, 0.004, s * 0.07], "#FFFFFF"); two([-0.012, 0.004, s * 0.008], [0.012, 0.004, s * 0.07], [-0.026, 0.004, s * 0.15], "#5A666E"); }); return b.build(); }
export function splashGeo() { const p = [], N = 18, at = (r, i) => { const a = i / N * Math.PI * 2; return [Math.cos(a) * r, 0, Math.sin(a) * r]; }; for (let i = 0; i < N; i += 1) p.push(...at(1, i), ...at(0.74, i + 1), ...at(1, i + 1), ...at(1, i), ...at(0.74, i), ...at(0.74, i + 1)); const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(p, 3)); return g; }
export function sheepGeo() {
  const b = new Batch();
  b.add(ico(0.062, 1), M(0, 0.075, 0, 0, [1.25, 0.95, 0.9]), "#FFFDF6"); b.add(ico(0.03, 0), M(0.085, 0.095, 0, 0, [1.2, 1, 0.9]), "#2E2A26");
  [-0.035, 0.035].forEach((x) => [-1, 1].forEach((s) => b.add(box(0.014, 0.05, 0.014), M(x, 0.02, s * 0.028), "#2E2A26")));
  return b.build();
}
export function pineGeo() {
  const b = new Batch(), snow = !!seasonLook()?.snow; b.add(cyl(0.02, 0.026, 0.1, 5), M(0, 0.05, 0), "#7A5A3C");
  // w92 the seasonal look: the top of each tier white with snow
  [[0.115, 0.2, 0.17], [0.09, 0.17, 0.27], [0.06, 0.14, 0.37]].forEach(([r, h, y], i) => b.add(cone(r, h, 7), M(0, y, 0, i * 0.5), snow ? (x, yy) => (yy > h * (i === 2 ? -0.05 : 0.12) ? SNOW3 : ["#3E7A48", "#4C8C52", "#62A460"][i]) : ["#3E7A48", "#4C8C52", "#62A460"][i]));
  return b.build();
}
export function treeGeo() {
  const b = new Batch(); b.add(cyl(0.02, 0.028, 0.15, 5), M(0, 0.07, 0), "#7A5A3C");
  const snow = !!seasonLook()?.snow; b.add(ico(0.115, 1), M(0, 0.22, 0, 0.4, [1, 0.95, 1]), (x, y) => (snow && y > 0.06 ? SNOW3 : y > 0.035 ? "#8CC077" : y > -0.04 ? "#6FAE60" : "#548F52"));
  return b.build();
}
/** One tuft of standing grain: thin stalks with a small ear on top. */
export function grainGeo() {
  const b = new Batch();
  [[0, 0, 0], [0.02, 0.012, 0.3], [-0.018, 0.004, -0.26]].forEach(([x, z, t], i) => { const h = 0.105 - i * 0.009, m = M(x, 0, z, [t * 0.5, i, -t]); b.add(new ConeGeometry(0.0038, h, 3, 1, true), m.clone().multiply(M(0, h / 2, 0)), "#D8B25A"); b.add(new OctahedronGeometry(0.0085), m.clone().multiply(M(0.002, h, 0, [0, 0, -0.18], [0.9, 2.7, 0.9])), i % 2 ? "#F4D27C" : "#FBE19A"); });
  return b.build();
}

export const grainFarGeo = () => { const b = new Batch(); b.add(new ConeGeometry(0.024, 0.12, 3, 1, true), M(0, 0.055, 0, [Math.PI, 0, 0]), "#EDCB74"); b.add(new ConeGeometry(0.024, 0.02, 3, 1, true), M(0, 0.125, 0), "#FBE19A"); return b.build(); };
