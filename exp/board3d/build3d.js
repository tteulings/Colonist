// Low-poly building blocks: a triangle batch with one colour per triangle, and the pieces made of it. No models are loaded, everything is made here.
import { BufferGeometry, Float32BufferAttribute, Color, Matrix4, Vector3, BoxGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, OctahedronGeometry, CapsuleGeometry, LatheGeometry, Vector2, ExtrudeGeometry, Shape, Euler, Quaternion } from "three";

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
export function settlement(b, rim, win, m, pc) {
  const S = HOUSE, f = S.d / 2 + 0.004;
  gabled(b, rim, m, S, pc);
  b.add(box(0.1, 0.17, 0.012), m.clone().multiply(M(0, 0.085, f)), pc.line);
  win.add(box(0.012, 0.1, 0.1), m.clone().multiply(M(S.w / 2 + 0.003, 0.17, 0)), "#fff"); win.add(box(0.012, 0.1, 0.1), m.clone().multiply(M(-S.w / 2 - 0.003, 0.17, 0)), "#fff");
  win.add(cyl(0.042, 0.042, 0.012, 8), m.clone().multiply(M(0, 0.33, f, [Math.PI / 2, 0, 0])), "#fff");
  return [chimney(b, rim, m, 0.1, -0.08, 0.36, 0.64)];
}
export function city(b, rim, win, m, pc) {
  const S = HALL, f = S.d / 2 + 0.004, at = (...a) => m.clone().multiply(M(0.1, 0, 0).multiply(M(...a)));
  gabled(b, rim, at(), S, pc);
  b.add(box(0.12, 0.2, 0.012), at(0, 0.1, f), pc.line);
  win.add(cyl(0.058, 0.058, 0.012, 10), at(0, 0.5, f, [Math.PI / 2, 0, 0]), "#fff");
  [-1, 1].forEach((s) => [-0.1, 0.1].forEach((z) => win.add(box(0.012, 0.12, 0.08), at(s * (S.w / 2 + 0.003), 0.34, z), "#fff")));
  // the low wing on the left
  const w = 0.28, h = 0.28, d = 0.34, wing = box(w, h, d), W = (...a) => m.clone().multiply(M(-0.22, 0, 0).multiply(M(...a)));
  b.add(wing, W(0, h / 2, 0), (x, y, z) => (z > d / 2 - 0.01 ? pc.base : mixc(pc.base, pc.dark, 0.5)));
  const roof = new Shape(); roof.moveTo(-w / 2 - 0.02, h); roof.lineTo(w / 2, h); roof.lineTo(w / 2, h + 0.13); roof.closePath();
  const rg = new ExtrudeGeometry(roof, { depth: d + 0.05, bevelEnabled: false }); rg.translate(0, 0, -(d + 0.05) / 2);
  b.add(rg, W(), pc.light); rim.add(grown(wing, 0.026), W(0, h / 2, 0), "#fff"); rim.add(grown(rg, 0.026), W(), "#fff");
  [-0.06, 0.06].forEach((x) => win.add(box(0.06, 0.075, 0.012), W(x, 0.15, d / 2 + 0.004), "#fff"));
  return [chimney(b, rim, m, 0.2, -0.1, 0.55, 0.9), chimney(b, rim, m, -0.27, -0.06, 0.28, 0.5)];
}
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
export function wagonGeo(pc) {
  const b = new Batch(), W = "#A57A50", H = "#8A5A36";
  b.add(box(0.27, 0.055, 0.15), M(-0.06, 0.085, 0), W);
  const hood = new CylinderGeometry(0.088, 0.088, 0.25, 10, 7, false, 0, Math.PI); // half a barrel along x
  b.add(hood, M(-0.06, 0.11, 0, [0, 0, Math.PI / 2], [1.15, 1, 1]), (x, y) => (Math.abs(y) < 0.05 ? pc.base : "#FFFBF0"));
  [-0.15, 0.03].forEach((x) => [-1, 1].forEach((s) => { b.add(cyl(0.05, 0.05, 0.02, 10), M(x, 0.05, s * 0.088, [Math.PI / 2, 0, 0]), "#5E4028"); b.add(cyl(0.018, 0.018, 0.026, 6), M(x, 0.05, s * 0.089, [Math.PI / 2, 0, 0]), "#D9BC8C"); }));
  [-1, 1].forEach((s) => b.add(box(0.14, 0.012, 0.012), M(0.14, 0.085, s * 0.04), "#6A4A30"));
  b.add(box(0.15, 0.075, 0.066), M(0.225, 0.12, 0), H); b.add(box(0.05, 0.1, 0.045), M(0.305, 0.175, 0, [0, 0, -0.5]), H);
  b.add(box(0.075, 0.04, 0.04), M(0.342, 0.212, 0, [0, 0, -0.35]), H); b.add(box(0.03, 0.08, 0.016), M(0.29, 0.195, 0, [0, 0, -0.5]), "#3A2618"); b.add(box(0.02, 0.075, 0.02), M(0.143, 0.11, 0, [0, 0, -0.25]), "#3A2618");
  [0.17, 0.28].forEach((x) => [-1, 1].forEach((s) => b.add(box(0.02, 0.09, 0.02), M(x, 0.045, s * 0.022), "#6E4528")));
  return b.build();
}
export function boatGeo(sail) {
  const b = new Batch(), s = new Shape(); s.moveTo(-0.2, 0); s.lineTo(0.06, -0.075); s.lineTo(0.24, 0); s.lineTo(0.06, 0.075); s.lineTo(-0.2, 0.06); s.lineTo(-0.2, -0.06); s.closePath();
  const hull = new ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: false }); hull.rotateX(-Math.PI / 2);
  b.add(hull, M(0, -0.02, 0), (x, y) => (y > 0.085 ? "#C79A68" : "#6E4B30"));
  b.add(cyl(0.009, 0.011, 0.46, 5), M(0.02, 0.27, 0), "#4A3220");
  const d2 = (P, c) => { b.tri(...P, col(c)); b.tri(P[0], P[2], P[1], col(c)); };
  d2([[0.0, 0.47, 0], [0.0, 0.11, 0], [-0.22, 0.13, 0.05]], sail); d2([[0.045, 0.44, 0], [0.045, 0.12, 0], [0.22, 0.12, -0.03]], mixc(sail, "#E8DDC4", 0.35));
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
