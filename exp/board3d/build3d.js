// Low-poly building blocks: a triangle batch with one colour per triangle, and the pieces made of it. No models are loaded, everything is made here.
import { BufferGeometry, Float32BufferAttribute, Color, Matrix4, Vector3, BoxGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, OctahedronGeometry, CapsuleGeometry, LatheGeometry, Vector2, ExtrudeGeometry, Shape, Euler, Quaternion, TorusGeometry } from "three";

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
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, color) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let i = 0; i < 3; i += 1) this.c.push(color.r, color.g, color.b); }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  /** color: a colour, or (x, y, z of the triangle's centre in the geometry's own space) => colour. */
  add(geo, m, color) {
    const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position, fn = typeof color === "function" ? color : null, k = fn ? null : col(color);
    for (let i = 0; i < a.count; i += 3) {
      const t = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(a, i + j));
      const cc = fn ? col(fn((t[0].x + t[1].x + t[2].x) / 3, (t[0].y + t[1].y + t[2].y) / 3, (t[0].z + t[1].z + t[2].z) / 3)) : k;
      t.forEach((v) => { if (m) v.applyMatrix4(m); this.p.push(v.x, v.y, v.z); this.c.push(cc.r, cc.g, cc.b); });
    }
    return this;
  }
  get tris() { return this.p.length / 9; }
  build() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.p, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** The geometry pushed out by e along its smooth normals: drawn from the inside it is the light rim round a piece. */
export function grown(geo, e) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()), a = g.attributes.position, map = new Map(), n = new Vector3(), u = new Vector3(), w = new Vector3(), A = new Vector3();
  const key = (i) => `${Math.round(a.getX(i) * 2e3)},${Math.round(a.getY(i) * 2e3)},${Math.round(a.getZ(i) * 2e3)}`;
  for (let i = 0; i < a.count; i += 3) {
    A.fromBufferAttribute(a, i); u.fromBufferAttribute(a, i + 1).sub(A); w.fromBufferAttribute(a, i + 2).sub(A); n.crossVectors(u, w);
    if (n.lengthSq() < 1e-14) continue;
    n.normalize();
    for (let j = 0; j < 3; j += 1) { const k = key(i + j), l = map.get(k) || []; if (!l.some((q) => q.dot(n) > 0.99)) l.push(n.clone()); map.set(k, l); }
  }
  const off = [];
  for (let i = 0; i < a.count; i += 1) { u.set(0, 0, 0); (map.get(key(i)) || []).forEach((q) => u.add(q)); const l = u.length() || 1; u.multiplyScalar(Math.min(1.6, 1.25) * e / l); off.push(a.getX(i) + u.x, a.getY(i) + u.y, a.getZ(i) + u.z); }
  g.setAttribute("position", new Float32BufferAttribute(off, 3));
  return g;
}

export const box = (w, h, d) => new BoxGeometry(w, h, d);
export const cone = (r, h, n = 6, hs = 1) => new ConeGeometry(r, h, n, hs);
export const cyl = (r0, r1, h, n = 8) => new CylinderGeometry(r0, r1, h, n);
export const ico = (r, d = 0) => new IcosahedronGeometry(r, d);
export const capsule = (r, l) => new CapsuleGeometry(r, l, 3, 8);
export const lathe = (pts, n = 12) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), n);
/** A house body: gable front at z = +d/2, floor at y = 0. */
export function gable(w, wall, ridge, d) {
  const s = new Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, wall); s.lineTo(0, ridge); s.lineTo(-w / 2, wall); s.closePath();
  const g = new ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g;
}

/** Sizes in hex units (hexSize = 1), read off the 2D art. Chimney tops are what the smoke uses. */
export const TOWN_YAW = 0.06;
const HOUSE = { w: 0.36, wall: 0.31, ridge: 0.55, d: 0.36 }, HALL = { w: 0.38, wall: 0.5, ridge: 0.8, d: 0.44 };
const chimney = (b, rim, m, x, z, y0, y1) => {
  const g = box(0.075, y1 - y0, 0.075), cap = box(0.1, 0.035, 0.1);
  b.add(g, m.clone().multiply(M(x, (y0 + y1) / 2, z)), "#A9523A"); b.add(cap, m.clone().multiply(M(x, y1, z)), "#7E3524");
  rim.add(grown(g, 0.02), m.clone().multiply(M(x, (y0 + y1) / 2, z)), "#fff"); rim.add(grown(cap, 0.02), m.clone().multiply(M(x, y1, z)), "#fff");
  return new Vector3(x, y1 + 0.03, z).applyMatrix4(m);
};
function gabled(b, rim, m, S, pc) {
  const { w, wall, ridge, d } = S, g = gable(w, wall, ridge, d);
  b.add(g, m, (x, y, z) => (z > d / 2 - 0.01 ? pc.base : mixc(pc.base, pc.dark, 0.5)));
  rim.add(grown(g, 0.026), m, "#fff");
  const run = w / 2, rise = ridge - wall, len = Math.hypot(run, rise) + 0.045, an = Math.atan2(rise, run);
  const slab = box(len, 0.035, d + 0.07);
  [-1, 1].forEach((s) => { const r = m.clone().multiply(M(s * (run / 2 + 0.012), wall + rise / 2 + 0.006, 0, [0, 0, -s * an])); b.add(slab, r, pc.light); rim.add(grown(slab, 0.026), r, "#fff"); });
}
/** Rows of tiles: thin darker lines along both roof slopes and a ridge cap. */
function tiles(b, m, S, pc) {
  const { w, wall, ridge, d } = S, run = w / 2, rise = ridge - wall, an = Math.atan2(rise, run), line = mixc(pc.light, pc.base, 0.55);
  [-1, 1].forEach((s) => [0.2, 0.45, 0.7, 0.93].forEach((t) => b.add(box(0.014, 0.012, d + 0.075), m.clone().multiply(M(s * (run * t + 0.022), ridge - rise * t + 0.022, 0, [0, 0, -s * an])), line)));
  b.add(box(0.045, 0.03, d + 0.085), m.clone().multiply(M(0, ridge + 0.028, 0)), mixc(pc.light, "#fff", 0.25));
}
const FRAME = "#F3E9D2";
/** A framed window on a wall: side 0 = in the front (normal z), +-1 = in a side wall (normal x). */
function pane(b, win, at, x, y, z, w, h, side) {
  const o = side ? [box(0.012, h, w), box(0.02, 0.016, w + 0.03), box(0.02, 0.016, w + 0.045), box(0.02, h, 0.014), box(0.018, h, 0.01)] : [box(w, h, 0.012), box(w + 0.03, 0.016, 0.02), box(w + 0.045, 0.016, 0.02), box(0.014, h, 0.02), box(0.01, h, 0.018)];
  win.add(o[0], at(x, y, z), "#fff"); b.add(o[1], at(x, y + h / 2, z), FRAME); b.add(o[2], at(x, y - h / 2, z), FRAME);
  [-1, 1].forEach((k) => b.add(o[3], side ? at(x, y, z + k * w / 2) : at(x + k * w / 2, y, z), FRAME)); b.add(o[4], at(x, y, z), FRAME);
}
function door(b, at, z, w, h, pc) {
  b.add(box(w, h, 0.012), at(0, h / 2, z), pc.line); [-1, 1].forEach((k) => b.add(box(0.018, h + 0.01, 0.02), at(k * (w / 2 + 0.006), h / 2, z), FRAME));
  b.add(box(w + 0.045, 0.02, 0.026), at(0, h + 0.012, z), FRAME); b.add(box(w + 0.05, 0.022, 0.05), at(0, 0.018, z + 0.02), "#B9AE98"); b.add(box(0.014, 0.014, 0.012), at(w * 0.28, h * 0.5, z + 0.008), "#E7C15A");
}
export function settlement(b, rim, win, m, pc) {
  const S = HOUSE, f = S.d / 2 + 0.004, at = (...a) => m.clone().multiply(M(...a));
  gabled(b, rim, m, S, pc); tiles(b, m, S, pc); door(b, at, f, 0.1, 0.17, pc);
  [-1, 1].forEach((s) => pane(b, win, at, s * (S.w / 2 + 0.003), 0.18, 0, 0.1, 0.1, s));
  win.add(cyl(0.04, 0.04, 0.012, 8), at(0, 0.34, f, [Math.PI / 2, 0, 0]), "#fff"); b.add(new TorusGeometry(0.043, 0.008, 4, 10), at(0, 0.34, f), FRAME);
  return [chimney(b, rim, m, 0.1, -0.08, 0.36, 0.64)];
}
export function city(b, rim, win, m, pc) {
  const S = HALL, f = S.d / 2 + 0.004, at = (...a) => m.clone().multiply(M(0.1, 0, 0).multiply(M(...a)));
  gabled(b, rim, at(), S, pc); tiles(b, at(), S, pc); door(b, at, f, 0.12, 0.2, pc);
  win.add(cyl(0.056, 0.056, 0.012, 10), at(0, 0.54, f, [Math.PI / 2, 0, 0]), "#fff"); b.add(new TorusGeometry(0.06, 0.01, 4, 12), at(0, 0.54, f), FRAME);
  [-0.09, 0.09].forEach((x) => pane(b, win, at, x, 0.36, f, 0.07, 0.1, 0));
  [-1, 1].forEach((s) => [-0.1, 0.1].forEach((z) => pane(b, win, at, s * (S.w / 2 + 0.003), 0.33, z, 0.08, 0.12, s)));
  // the low wing on the left
  const w = 0.28, h = 0.28, d = 0.34, wing = box(w, h, d), W = (...a) => m.clone().multiply(M(-0.22, 0, 0).multiply(M(...a)));
  b.add(wing, W(0, h / 2, 0), (x, y, z) => (z > d / 2 - 0.01 ? pc.base : mixc(pc.base, pc.dark, 0.5)));
  const roof = new Shape(); roof.moveTo(-w / 2 - 0.02, h); roof.lineTo(w / 2, h); roof.lineTo(w / 2, h + 0.13); roof.closePath();
  const rg = new ExtrudeGeometry(roof, { depth: d + 0.05, bevelEnabled: false }); rg.translate(0, 0, -(d + 0.05) / 2);
  b.add(rg, W(), pc.light); rim.add(grown(wing, 0.026), W(0, h / 2, 0), "#fff"); rim.add(grown(rg, 0.026), W(), "#fff");
  [0.2, 0.5, 0.8].forEach((t) => b.add(box(0.014, 0.012, d + 0.06), W(-w / 2 - 0.02 + (w + 0.02) * t, h + 0.13 * t + 0.004, 0, [0, 0, 0.41]), mixc(pc.light, pc.base, 0.55)));
  [-0.07, 0.05].forEach((x) => pane(b, win, W, x, 0.15, d / 2 + 0.004, 0.06, 0.08, 0));
  // the tower behind the wing: with it a city is never taken for a town
  const tw = box(0.16, 0.8, 0.16), hat = new ConeGeometry(0.15, 0.24, 4), T = (...a) => m.clone().multiply(M(-0.16, 0, -0.13).multiply(M(...a)));
  b.add(tw, T(0, 0.4, 0), (x, y, z) => (z > 0.07 ? pc.base : mixc(pc.base, pc.dark, 0.5))); b.add(box(0.185, 0.03, 0.185), T(0, 0.79, 0), FRAME); b.add(hat, T(0, 0.92, 0, Math.PI / 4), pc.light);
  rim.add(grown(tw, 0.024), T(0, 0.4, 0), "#fff"); rim.add(grown(hat, 0.026), T(0, 0.92, 0, Math.PI / 4), "#fff");
  pane(b, win, T, 0, 0.66, 0.084, 0.05, 0.09, 0); [-1, 1].forEach((s) => pane(b, win, T, s * 0.083, 0.66, 0, 0.05, 0.09, s));
  b.add(cyl(0.006, 0.006, 0.14, 4), T(0, 1.09, 0), "#6A4A30"); b.add(box(0.09, 0.05, 0.006), T(0.05, 1.12, 0), pc.base);
  return [chimney(b, rim, m, 0.2, -0.1, 0.55, 0.9), chimney(b, rim, m, -0.31, 0.04, 0.28, 0.5)];
}
/** Small stock near a town: a barrel, a crate, a sack; and a bit of fence. y = 0 is the ground. */
export function barrel(b, m, s = 1) { const g = lathe([[0.001, 0], [0.032, 0], [0.041, 0.045], [0.032, 0.09], [0.001, 0.09]], 8), k = M(0, 0, 0, 0, s); b.add(g, m.clone().multiply(k), (x, y) => (y > 0.088 ? "#C79A68" : "#9A6B40")); [0.022, 0.068].forEach((y) => b.add(cyl(0.041, 0.041, 0.01, 8), m.clone().multiply(k).multiply(M(0, y, 0)), "#4E4A46")); }
export function crate(b, m, s = 1) { const at = (...a) => m.clone().multiply(M(0, 0, 0, 0, s)).multiply(M(...a)); b.add(box(0.08, 0.07, 0.08), at(0, 0.035, 0), "#B98F5E"); [0.012, 0.062].forEach((y) => b.add(box(0.086, 0.014, 0.086), at(0, y, 0), "#8A6440")); }
export function fence(b, m, n = 3) { const at = (...a) => m.clone().multiply(M(...a)); for (let i = 0; i <= n; i += 1) b.add(box(0.016, 0.085, 0.016), at((i - n / 2) * 0.075, 0.035, 0), "#A57A50"); [0.035, 0.062].forEach((y) => b.add(box(n * 0.075 + 0.02, 0.012, 0.009), at(0, y, 0.004), "#C49A6A")); }

export function road(b, rim, m, len, pc) {
  const g = capsule(0.068, len - 0.136), r = m.clone().multiply(M(0, 0, 0, [0, 0, Math.PI / 2], [0.75, 1, 1]));
  b.add(g, r, (x) => (x > 0.045 ? pc.light : pc.base));
  rim.add(grown(g, 0.026), r, "#fff");
}
export function robber(b, rim, m) {
  const g = lathe([[0.001, 0], [0.2, 0], [0.205, 0.05], [0.165, 0.22], [0.135, 0.42], [0.1, 0.5], [0.13, 0.56], [0.15, 0.65], [0.135, 0.75], [0.08, 0.83], [0.001, 0.87]], 14);
  b.add(g, m, (x, y) => mixc("#22282E", "#4A5560", Math.max(0, y - 0.45) * 0.9));
  rim.add(grown(g, 0.03), m, "#fff");
  b.add(box(0.15, 0.075, 0.03), m.clone().multiply(M(0, 0.67, 0.132)), "#12161A");
  [-0.036, 0.036].forEach((x) => b.add(box(0.036, 0.022, 0.012), m.clone().multiply(M(x, 0.672, 0.15)), "#F4EEE1"));
}

// ── little moving things, each one geometry in one draw call ──
// the covered wagon drives along +x, its wheels stand on y = 0; wheels and legs are separate (instanced) so that they can turn and walk
export const WHEEL_R = 0.042, WHEELS = [-0.145, 0.012].flatMap((x) => [-1, 1].map((s) => [x, WHEEL_R, s * 0.056])), LEGS = [0.163, 0.252].flatMap((x, i) => [-1, 1].map((s) => [x, 0.082, s * 0.017, (i ? Math.PI : 0) + (s > 0 ? Math.PI : 0)]));
export function wagonGeo(pc, load = 0) {
  const b = new Batch(), WOOD = "#A57A50", DARK = "#6E4C30", CV = "#FFFAEC";
  // bed with side boards, tailboard and bench
  b.add(box(0.23, 0.014, 0.094), M(-0.065, 0.066, 0), DARK); [-1, 1].forEach((s) => { b.add(box(0.235, 0.03, 0.009), M(-0.065, 0.087, s * 0.048), WOOD); b.add(box(0.235, 0.007, 0.012), M(-0.065, 0.103, s * 0.049), "#C79A68"); });
  b.add(box(0.009, 0.036, 0.1), M(-0.182, 0.088, 0), WOOD); b.add(box(0.03, 0.009, 0.09), M(0.052, 0.118, 0), "#C79A68"); b.add(box(0.02, 0.012, 0.13), M(WHEELS[0][0], WHEEL_R, 0), DARK); b.add(box(0.02, 0.012, 0.13), M(WHEELS[2][0], WHEEL_R, 0), DARK);
  // the hood: canvas that sags between its hoops, open at the front, a player-colour band round the middle
  const X0 = -0.182, L = 0.205, HO = 4, SUB = 3, A = 9, N = HO * SUB, R0 = 0.062;
  const pt = (i, a, inn = 0) => { const f = (i % SUB) / SUB, r = R0 + (i > N - 1 ? 0.007 : 0) - Math.sin(f * Math.PI) * 0.0045 - inn, t = (a / A) * Math.PI; return [X0 + (i / N) * L + (i === N ? 0.008 : 0), 0.102 + Math.sin(t) * r * 1.22, Math.cos(t) * r]; };
  for (let i = 0; i < N; i += 1) for (let a = 0; a < A; a += 1) { const mid = i >= 4 && i < 8, c = mid ? col(pc.base) : col(i % 2 ? CV : "#F6EEDA"); b.quad(pt(i, a), pt(i + 1, a), pt(i + 1, a + 1), pt(i, a + 1), c); b.quad(pt(i, a + 1, 0.004), pt(i + 1, a + 1, 0.004), pt(i + 1, a, 0.004), pt(i, a, 0.004), mixc(mid ? pc.dark : "#B7A98A", "#3A2E22", 0.25)); }
  for (let h = 0; h <= HO; h += 1) for (let a = 0; a < A; a += 1) { const i = h * SUB, p = pt(i, a, -0.004), q = pt(i, a + 1, -0.004), dx = 0.0045; b.quad([p[0] - dx, p[1], p[2]], [p[0] + dx, p[1], p[2]], [q[0] + dx, q[1], q[2]], [q[0] - dx, q[1], q[2]], col("#B99A6C")); }
  for (let a = 0; a < A; a += 1) { b.tri([X0, 0.104, 0], pt(0, a), pt(0, a + 1), col("#EFE5CC")); } b.add(cyl(0.02, 0.02, 0.004, 8), M(X0 - 0.002, 0.135, 0, [0, 0, Math.PI / 2]), "#6A5A42");
  // the load: sacks, a barrel or logs, seen in the open front and hung at the back
  const sack = (x, y, z) => { b.add(ico(0.021, 1), M(x, y, z, 0.4, [1.05, 1.15, 0.9]), "#D9C08E"); b.add(cyl(0.004, 0.009, 0.012, 5), M(x, y + 0.026, z), "#B8995E"); };
  if (load % 3 === 0) { sack(0.012, 0.096, -0.022); sack(0.008, 0.098, 0.024); sack(-0.03, 0.1, 0); } else if (load % 3 === 1) { b.add(cyl(0.024, 0.024, 0.05, 8), M(0.004, 0.1, 0.018), "#9A6B40"); [0.086, 0.114].forEach((y) => b.add(cyl(0.0255, 0.0255, 0.006, 8), M(0.004, y, 0.018), "#4E4A46")); sack(0.006, 0.096, -0.024); } else [[-0.024, 0.084], [0, 0.084], [0.024, 0.084], [-0.012, 0.103], [0.012, 0.103]].forEach(([z, y]) => b.add(cyl(0.011, 0.011, 0.12, 6), M(-0.03, y, z, [0, 0, Math.PI / 2]), (x, Y) => (Math.abs(Y) > 0.058 ? "#EBCF9C" : "#8E6440")));
  b.add(cyl(0.016, 0.016, 0.034, 8), M(-0.2, 0.082, 0.022), "#8A5F38"); b.add(cyl(0.017, 0.017, 0.005, 8), M(-0.2, 0.09, 0.022), "#4E4A46"); // a water barrel at the back
  // the driver on the bench, in the player's colour, with a straw hat
  b.add(cyl(0.013, 0.02, 0.045, 7), M(0.052, 0.144, 0), pc.base); b.add(box(0.034, 0.013, 0.03), M(0.068, 0.126, 0), "#4A3A2C"); b.add(box(0.011, 0.03, 0.026), M(0.084, 0.108, 0), "#4A3A2C"); [-1, 1].forEach((s) => b.add(box(0.036, 0.009, 0.009), M(0.067, 0.15, s * 0.017, [0, 0, -0.35]), pc.light));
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
export function boatGeo(sail) {
  const b = new Batch(), hullAt = (y, k, h, c) => { const s = new Shape(); s.moveTo(-0.2 * k, 0.055 * k); s.lineTo(-0.2 * k, -0.055 * k); s.quadraticCurveTo(0.02, -0.1 * k, 0.25 * k, 0); s.quadraticCurveTo(0.02, 0.1 * k, -0.2 * k, 0.055 * k); const g = new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 }); g.rotateX(-Math.PI / 2); b.add(g, M(0, y, 0), c); };
  hullAt(-0.02, 0.9, 0.055, "#5E3F28"); hullAt(0.035, 1, 0.035, "#7E5A3A"); hullAt(0.07, 1.03, 0.012, "#C79A68"); hullAt(0.0825, 0.88, 0.002, "#A57A50");
  b.add(cyl(0.007, 0.011, 0.5, 6), M(0.03, 0.32, 0), "#4A3220"); b.add(cyl(0.006, 0.006, 0.25, 5), M(-0.095, 0.125, 0.012, [0, 0.1, Math.PI / 2]), "#4A3220"); b.add(cyl(0.004, 0.007, 0.1, 5), M(0.27, 0.095, 0, [0, 0, -1.35]), "#4A3220");
  const d2 = (P, c) => { b.tri(...P, col(c)); b.tri(P[0], P[2], P[1], col(c)); }, lerp = (A, B, t) => A.map((v, i) => v + (B[i] - v) * t);
  // the main sail in four cloths with a slight belly, a jib in front
  const top = [0.02, 0.54, 0], tack = [0.02, 0.135, 0], clew = [-0.21, 0.135, 0.03];
  for (let i = 0; i < 4; i += 1) { const a = i / 4, c = (i + 1) / 4, p = lerp(tack, top, a), q = lerp(tack, top, c), r = lerp(clew, top, a), s = lerp(clew, top, c), k = i % 2 ? mixc(sail, "#E8DDC4", 0.16) : col(sail); r[2] += Math.sin(a * 3) * 0.02; s[2] += Math.sin(c * 3) * 0.02; d2([p, q, r], k); if (i < 3) d2([q, s, r], k); }
  d2([[0.05, 0.5, 0], [0.06, 0.125, 0.012], [0.265, 0.11, 0]], mixc(sail, "#E8DDC4", 0.35));
  const rope = (A, B) => { const u = new Vector3(...A), v = new Vector3(...B), g = new CylinderGeometry(0.0025, 0.0025, u.distanceTo(v), 3); b.add(g, new Matrix4().compose(u.clone().add(v).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), v.clone().sub(u).normalize()), new Vector3(1, 1, 1)), "#4A3A2C"); };
  rope([0.03, 0.56, 0], [0.31, 0.11, 0]); rope([0.03, 0.56, 0], [-0.2, 0.085, 0]); [-1, 1].forEach((s) => { rope([0.03, 0.46, 0], [0.06, 0.08, s * 0.072]); rope([0.03, 0.46, 0], [-0.02, 0.08, s * 0.074]); });
  d2([[0.03, 0.575, 0], [0.03, 0.55, 0], [-0.05, 0.562, 0.01]], "#C2403A"); crate(b, M(-0.13, 0.083, -0.008, 0.3), 0.55); b.add(box(0.012, 0.09, 0.02), M(-0.21, 0.03, 0), "#4A3220");
  return b.build();
}
export function sheepGeo() {
  const b = new Batch();
  b.add(ico(0.062, 1), M(0, 0.075, 0, 0, [1.25, 0.95, 0.9]), "#FFFDF6"); b.add(ico(0.03, 0), M(0.085, 0.095, 0, 0, [1.2, 1, 0.9]), "#2E2A26");
  [-0.035, 0.035].forEach((x) => [-1, 1].forEach((s) => b.add(box(0.014, 0.05, 0.014), M(x, 0.02, s * 0.028), "#2E2A26")));
  return b.build();
}
export function pineGeo() {
  const b = new Batch(); b.add(cyl(0.02, 0.026, 0.1, 5), M(0, 0.05, 0), "#7A5A3C");
  [[0.115, 0.2, 0.17], [0.09, 0.17, 0.27], [0.06, 0.14, 0.37]].forEach(([r, h, y], i) => b.add(cone(r, h, 7), M(0, y, 0, i * 0.5), ["#3E7A48", "#4C8C52", "#62A460"][i]));
  return b.build();
}
export function treeGeo() {
  const b = new Batch(); b.add(cyl(0.02, 0.028, 0.15, 5), M(0, 0.07, 0), "#7A5A3C");
  b.add(ico(0.115, 1), M(0, 0.22, 0, 0.4, [1, 0.95, 1]), (x, y) => (y > 0.035 ? "#8CC077" : y > -0.04 ? "#6FAE60" : "#548F52"));
  return b.build();
}
/** One tuft of standing grain: thin stalks with a small ear on top. */
export function grainGeo() {
  const b = new Batch();
  [[0, 0, 0], [0.018, 0.012, 0.35], [-0.016, 0.01, -0.3]].forEach(([x, z, t], i) => { const h = 0.095 - i * 0.012, m = M(x, 0, z, [t * 0.5, i, -t]); b.add(cone(0.007, h, 3), m.clone().multiply(M(0, h / 2, 0)), "#DDB658"); b.add(new OctahedronGeometry(0.015), m.clone().multiply(M(0, h, 0, 0, [0.85, 1.9, 0.85])), i ? "#F4D27C" : "#FBE19A"); });
  return b.build();
}
