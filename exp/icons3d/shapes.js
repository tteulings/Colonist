// w83 mockup: the game's pictorial icons as small 3D objects, made of the 3D board's own low-poly building blocks. About 1 unit large, y up,
// few and chunky parts so that they still read at 16 to 24 px. SEAT parts are white here and take the player's colour as a tint.
import { Batch, M, SEAT, box, cone, cyl, ico, lathe, gable, col, mixc, robberGeo } from "../../src/board3d/geo.js";
import { Shape, ExtrudeGeometry, OctahedronGeometry, TorusGeometry } from "../../src/vendor/three-board3d.js";
const slab = (pts, d, curve = 6) => { const s = new Shape(); pts(s); const g = new ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: curve }); g.translate(0, 0, -d / 2); return g; };
const poly = (l) => (s) => { l.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); };
const round = (w, h, r) => (s) => { const x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); };
const star = (R, r, n = 5) => poly(Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r : R; return [Math.cos(a) * q, Math.sin(a) * q]; }));
const PI = Math.PI, W = "#FFFFFF";
const wing = (b, w, wall, ridge, d, x, z, c = "#FBF1DA") => { // a house with a roof that hangs over, in the player's colour
  b.add(gable(w, wall, ridge, d), M(x, 0, z), c); const L = Math.hypot(w / 2, ridge - wall), a = Math.atan2(ridge - wall, w / 2), t = 0.09;
  [-1, 1].forEach((s) => b.add(box(L + 0.14, t, d + 0.14), M(x + s * (w / 4 + 0.03), (wall + ridge) / 2 + 0.02, z, [0, 0, -s * a]), s < 0 ? W : 0.8, SEAT));
};
export const SHAPES = {
  wood(b) {
    const log = (x, y, z = 0) => { b.add(cyl(0.25, 0.25, 1.25, 12), M(x, y, z, [PI / 2, 0, 0]), "#9A6238"); b.add(cyl(0.2, 0.2, 0.03, 12), M(x, y, z + 0.63, [PI / 2, 0, 0]), "#F3D5A0"); b.add(cyl(0.09, 0.09, 0.03, 8), M(x, y, z + 0.65, [PI / 2, 0, 0]), "#C98F55"); };
    log(-0.27, 0.25); log(0.27, 0.25, 0.04); log(0, 0.71, 0.02);
  },
  brick(b) { [[-0.33, 0.17], [0.33, 0.17], [0, 0.52]].forEach(([x, y], i) => { b.add(box(0.61, 0.31, 0.5), M(x, y, 0), ["#D2603C", "#DC6E48", "#E47B54"][i]); }); },
  sheep(b) {
    [[0, 0.6, 0, 0.4], [-0.3, 0.56, 0, 0.32], [0.26, 0.6, 0, 0.32], [-0.08, 0.82, 0, 0.28], [0, 0.58, 0.18, 0.32], [-0.26, 0.6, 0.14, 0.26]].forEach(([x, y, z, r]) => b.add(ico(r, 1), M(x, y, z, x), "#FFFCF2"));
    b.add(ico(0.21, 1), M(0.56, 0.72, 0.16, [0, -0.5, -0.45], [1.25, 0.9, 0.85]), "#3B352F"); [-1, 1].forEach((s) => b.add(ico(0.08, 0), M(0.44, 0.86, 0.14 + s * 0.17, 0, [0.8, 0.7, 1.5]), "#3B352F"));
    [-0.28, 0.2].forEach((x) => [-0.12, 0.2].forEach((z) => b.add(cyl(0.065, 0.055, 0.36, 6), M(x, 0.16, z), "#3B352F")));
  },
  wheat(b) {
    [-0.5, -0.25, 0, 0.25, 0.5].forEach((a, i) => { const z = i % 2 ? 0.08 : 0, m = M(0, 0.42, z, [0, 0, -a]); b.add(cyl(0.045, 0.045, 0.8, 5), m.clone().multiply(M(0, 0.02, 0)), "#D9A23A");
      [0, 1, 2].forEach((k) => [-1, 1].forEach((s) => b.add(new OctahedronGeometry(0.1), m.clone().multiply(M(s * 0.065, 0.42 + k * 0.15, 0, [0, 0, -s * 0.45], [0.75, 1.35, 0.8])), k === 1 ? "#F6C445" : "#FBD768"))); b.add(new OctahedronGeometry(0.09), m.clone().multiply(M(0, 0.86, 0, 0, [0.75, 1.4, 0.8])), "#FCE08A"); });
    [-0.35, -0.12, 0.12, 0.35].forEach((a) => b.add(cyl(0.05, 0.05, 0.42, 5), M(a * 0.5, 0.05, 0.03, [0, 0, a]), "#C98F2C")); b.add(cyl(0.16, 0.16, 0.13, 9), M(0, 0.3, 0.04), "#B5452A");
  },
  ore(b) {
    const rock = (x, y, z, s, r, c) => b.add(ico(s, 0), M(x, y, z, r, [1, 0.88, 0.9]), (px, py) => mixc(c, "#E4ECF4", Math.max(0, py / s) * 0.6));
    rock(-0.3, 0.34, 0, 0.4, [0.3, 0.4, 0.1], "#73839B"); rock(0.36, 0.27, 0.08, 0.32, [0.1, 1.2, 0.4], "#66768F"); rock(0.05, 0.68, -0.08, 0.36, [0.5, 0.2, 0.6], "#8494AC");
    [[0.02, 0.24, 0.42, 0.15, 0], [-0.42, 0.62, 0.25, 0.1, 0.3], [0.3, 0.72, 0.2, 0.11, -0.4]].forEach(([x, y, z, s, a]) => b.add(new OctahedronGeometry(s), M(x, y, z, [0.2, 0.4, a], [0.9, 1.5, 0.9]), "#7FE0F0"));
  },
  road(b) {
    // w84 a winding road with kerbs in the player's colour and a dashed line, tipped towards the viewer (a straight slab read as a plank with holes)
    const n = 28, at = (t) => [0.4 * Math.sin((t - 0.5) * 5), (0.5 - t) * 1.75], m = M(0, 0.6, 0, [0.62 - PI / 2, 0, 0.42]);
    const band = (w, d, z, c, k = 0, t0 = 0, t1 = 1) => { const L = [], R = []; for (let i = 0; i <= n; i += 1) { const t = t0 + (t1 - t0) * i / n, [x, y] = at(t), [x1, y1] = at(t + 0.001), l = Math.hypot(x1 - x, y1 - y), nx = -(y1 - y) / l * w / 2, ny = (x1 - x) / l * w / 2; L.push([x + nx, y + ny]); R.unshift([x - nx, y - ny]); } b.add(slab(poly([...L, ...R]), d), m.clone().multiply(M(0, 0, z)), c, k); };
    band(0.8, 0.16, 0, W, SEAT); band(0.52, 0.05, 0.1, "#6B5E52"); [0.1, 0.42, 0.74].forEach((t) => band(0.1, 0.03, 0.14, "#FFF3D2", 0, t, t + 0.17));
  },
  settlement(b) { b.add(box(0.17, 0.46, 0.17), M(0.24, 0.98, -0.16), "#A0543C"); wing(b, 0.92, 0.5, 1, 0.92, 0, 0); b.add(box(0.24, 0.36, 0.04), M(0, 0.18, 0.47), "#5B3B28"); b.add(box(0.05, 0.19, 0.2), M(0.47, 0.28, 0.02), "#5B4A3A"); },
  city(b) {
    b.add(box(0.56, 1.02, 0.56), M(-0.42, 0.51, -0.12), "#F3E6C8"); b.add(cone(0.52, 0.56, 4), M(-0.42, 1.3, -0.12, PI / 4), W, SEAT); b.add(box(0.15, 0.25, 0.04), M(-0.42, 0.76, 0.17), "#5B4A3A");
    wing(b, 0.84, 0.42, 0.84, 0.8, 0.38, 0.1); b.add(box(0.24, 0.32, 0.04), M(0.38, 0.16, 0.51), "#5B3B28"); b.add(box(0.05, 0.18, 0.2), M(0.81, 0.24, 0.12), "#5B4A3A"); b.add(box(0.44, 0.34, 0.26), M(-0.36, 0.17, 0.28), W, SEAT);
  },
  ship(b) {
    const hull = (y, k, h, c, mk = 0) => { const g = slab((s) => { s.moveTo(-0.66 * k, 0.2 * k); s.lineTo(-0.66 * k, -0.2 * k); s.quadraticCurveTo(0.1, -0.34 * k, 0.8 * k, 0); s.quadraticCurveTo(0.1, 0.34 * k, -0.66 * k, 0.2 * k); }, h, 5); g.rotateX(-PI / 2); b.add(g, M(0, y, 0), c, mk); };
    hull(0.1, 0.84, 0.2, "#7A4F30"); hull(0.26, 1, 0.16, W, SEAT); hull(0.35, 0.94, 0.03, "#D8AE78"); b.add(cyl(0.035, 0.045, 1.25, 6), M(0.02, 0.92, 0), "#5E3F28");
    b.add(slab((s) => { s.moveTo(0, 0); s.quadraticCurveTo(-0.62, 0.12, -0.72, 0.05); s.quadraticCurveTo(-0.5, 0.75, 0, 1.02); s.closePath(); }, 0.07), M(-0.04, 0.5, 0), "#FFFAEC");
    b.add(slab((s) => { s.moveTo(0, 0); s.lineTo(0.6, 0.02); s.quadraticCurveTo(0.32, 0.5, 0, 0.86); s.closePath(); }, 0.07), M(0.1, 0.5, 0), W, SEAT);
  },
  pirate(b) {
    const hull = (y, k, h, c, mk = 0) => { const g = slab((s) => { s.moveTo(-0.66 * k, 0.2 * k); s.lineTo(-0.66 * k, -0.2 * k); s.quadraticCurveTo(0.1, -0.34 * k, 0.8 * k, 0); s.quadraticCurveTo(0.1, 0.34 * k, -0.66 * k, 0.2 * k); }, h, 5); g.rotateX(-PI / 2); b.add(g, M(0, y, 0), c, mk); };
    hull(0.1, 0.84, 0.2, "#7A4F30"); hull(0.26, 1, 0.16, "#4A5560"); hull(0.35, 0.94, 0.03, "#8A6A48"); b.add(cyl(0.035, 0.045, 1.25, 6), M(0.02, 0.92, 0), "#5E3F28");
    b.add(slab((s) => { s.moveTo(0, 0); s.quadraticCurveTo(-0.62, 0.12, -0.72, 0.05); s.quadraticCurveTo(-0.5, 0.75, 0, 1.02); s.closePath(); }, 0.07), M(-0.04, 0.5, 0), "#39424C");
    b.add(slab((s) => { s.moveTo(0, 0); s.lineTo(0.6, 0.02); s.quadraticCurveTo(0.32, 0.5, 0, 0.86); s.closePath(); }, 0.07), M(0.1, 0.5, 0), "#4A5560");
    b.add(ico(0.13, 1), M(-0.24, 0.95, 0.07, 0, [1, 1, 0.5]), "#FFF4DA"); b.add(box(0.13, 0.09, 0.08), M(-0.24, 0.83, 0.07), "#FFF4DA"); [-0.05, 0.05].forEach((x) => b.add(ico(0.035, 0), M(-0.24 + x, 0.95, 0.135), "#20262C"));
  },
  crown(b) {
    b.add(cyl(0.6, 0.55, 0.26, 20), M(0, 0.13, 0), "#D99E2A"); b.add(cyl(0.5, 0.5, 0.02, 20), M(0, 0.265, 0), "#8A3A56");
    for (let i = 0; i < 6; i += 1) { const a = i / 6 * PI * 2 + 0.5, at = M(Math.sin(a) * 0.52, 0.24, Math.cos(a) * 0.52, [0, a, 0]); b.add(slab(poly([[-0.31, 0], [0.31, 0], [0, 0.62]]), 0.1), at, "#F2C243"); b.add(ico(0.1, 1), at.clone().multiply(M(0, 0.64, 0)), "#FFE9A8"); b.add(ico(0.075, 1), at.clone().multiply(M(0, 0.2, 0.05, 0, [1, 1, 0.6])), i % 2 ? "#3FA7B0" : "#C2303A"); }
  },
  devcard(b) {
    const card = (x, z, a, c, rim) => { const m = M(x, 0.62, z, [0, 0, a]), at = (...q) => m.clone().multiply(M(...q)); b.add(slab(round(0.86, 1.2, 0.12), 0.07), m, rim); b.add(slab(round(0.7, 1.04, 0.08), 0.03), at(0, 0, 0.045), c); return at; };
    card(-0.16, -0.16, 0.24, "#7A5AA8", "#EFE3C6"); const at = card(0.1, 0.06, -0.1, "#6A3FA0", "#FFF8E6"); b.add(slab(star(0.31, 0.135), 0.09), at(0, 0, 0.09), "#F7C948");
  },
  knight(b) {
    const sw = M(0.02, 0.62, -0.14, [0, 0, -0.72]), at = (...q) => sw.clone().multiply(M(...q)); b.add(box(0.15, 1.3, 0.06), at(0, 0.3, 0), "#E3EAF0"); b.add(cone(0.108, 0.2, 4), at(0, 1.04, 0, PI / 4, [1, 1, 0.42]), "#E3EAF0"); b.add(box(0.5, 0.11, 0.13), at(0, -0.62, 0), "#E2B33C"); b.add(box(0.11, 0.3, 0.11), at(0, -0.8, 0), "#7A4F30");
    const sh = (k) => (s) => { s.moveTo(-0.46 * k, 0.5 * k); s.quadraticCurveTo(0, 0.62 * k, 0.46 * k, 0.5 * k); s.lineTo(0.46 * k, 0.02 * k); s.quadraticCurveTo(0.4 * k, -0.42 * k, 0, -0.66 * k); s.quadraticCurveTo(-0.4 * k, -0.42 * k, -0.46 * k, 0.02 * k); s.closePath(); };
    b.add(slab(sh(1), 0.12), M(0, 0.62, 0.1), "#E2B33C"); b.add(slab(sh(0.8), 0.06), M(0, 0.62, 0.18), "#B8283A"); [0.86, 0.56].forEach((y) => b.add(slab(poly([[-0.31, 0], [0, 0.2], [0.31, 0], [0.31, -0.13], [0, 0.07], [-0.31, -0.13]])  , 0.05), M(0, y - 0.05, 0.22, 0, [y > 0.7 ? 1 : 0.86, 1, 1]), "#FFF4DA"));
  },
  robber(b) {
    b.add(lathe([[0.001, 0], [0.5, 0], [0.52, 0.1], [0.36, 0.56], [0.24, 0.78], [0.001, 0.8]], 14), M(), (x, y) => mixc("#3A434C", "#5F6D7A", y)); b.add(lathe([[0.001, -0.06], [0.24, 0], [0.34, 0.2], [0.3, 0.42], [0.14, 0.62], [0.001, 0.7]], 14), M(0, 0.72, 0), "#55626E");
    b.add(ico(0.225, 1), M(0, 0.94, 0.15, 0, [1, 0.92, 0.9]), "#1A2026"); [-0.09, 0.09].forEach((x) => b.add(ico(0.055, 1), M(x, 0.96, 0.335), "#FFE9A8")); b.add(ico(0.2, 1), M(0.44, 0.2, 0.3, 0, [1, 1.05, 1]), "#D9B36C"); b.add(cone(0.1, 0.16, 7), M(0.44, 0.45, 0.3, [PI, 0, 0]), "#B98B45");
  },
  dice(b) {
    b.add(box(0.98, 0.98, 0.98), M(0, 0.49, 0), "#FFF8E8"); const pip = (x, y, z, r) => b.add(cyl(0.115, 0.115, 0.03, 12), M(x, y, z, r), "#B5342A"), q = 0.26;
    [[-q, -q], [q, q], [0, 0], [-q, q], [q, -q]].forEach(([u, v]) => pip(u, 0.49 + v, 0.49, [PI / 2, 0, 0])); [[-q, q], [q, -q], [0, 0]].forEach(([u, v]) => pip(0.49, 0.49 + u, v, [0, 0, PI / 2])); [[0, 0]].forEach(([u, v]) => pip(u, 0.98, v, 0));
  },
  puzzle(b) {
    const g = slab((s) => { s.moveTo(-0.5, -0.5); s.lineTo(0.5, -0.5); s.lineTo(0.5, -0.12); s.bezierCurveTo(0.6, -0.12, 0.62, -0.24, 0.76, -0.22); s.bezierCurveTo(0.95, -0.18, 0.95, 0.18, 0.76, 0.22); s.bezierCurveTo(0.62, 0.24, 0.6, 0.12, 0.5, 0.12); s.lineTo(0.5, 0.5); s.lineTo(0.12, 0.5); s.bezierCurveTo(0.12, 0.6, 0.24, 0.62, 0.22, 0.76); s.bezierCurveTo(0.18, 0.95, -0.18, 0.95, -0.22, 0.76); s.bezierCurveTo(-0.24, 0.62, -0.12, 0.6, -0.12, 0.5); s.lineTo(-0.5, 0.5); s.lineTo(-0.5, 0.14); s.bezierCurveTo(-0.3, 0.26, -0.18, 0.16, -0.18, 0); s.bezierCurveTo(-0.18, -0.16, -0.3, -0.26, -0.5, -0.14); s.closePath(); }, 0.3, 5); b.add(g, M(0, 0.5, 0), "#3FA7B0");
  },
  replay(b) { b.add(cyl(0.62, 0.62, 0.2, 24), M(0, 0.62, 0, [PI / 2, 0, 0]), "#C98F55"); b.add(cyl(0.5, 0.5, 0.05, 24), M(0, 0.62, 0.1, [PI / 2, 0, 0]), "#FFF8E6"); b.add(box(0.1, 0.42, 0.05), M(0, 0.79, 0.15), "#33424A"); b.add(box(0.34, 0.1, 0.05), M(0.13, 0.62, 0.15), "#33424A"); },
  bars(b) { [[-0.42, 0.5, "#3FA7B0"], [0, 1.1, "#E2B33C"], [0.42, 0.78, "#D9714E"]].forEach(([x, h, c]) => b.add(box(0.33, h, 0.33), M(x, h / 2, 0), c)); },
  trophy(b) { b.add(lathe([[0.001, 0], [0.34, 0], [0.34, 0.14], [0.12, 0.2], [0.09, 0.42], [0.3, 0.56], [0.42, 0.84], [0.46, 1.18], [0.4, 1.18], [0.3, 0.84], [0.001, 0.72]], 16), M(), (x, y) => (y < 0.16 ? "#7A4F30" : "#F0BC3C")); [-1, 1].forEach((s) => b.add(new TorusGeometry(0.2, 0.05, 6, 14), M(s * 0.48, 0.9, 0), "#D99E2A")); },
  trade(b) { const ar = poly([[-0.62, -0.13], [0.1, -0.13], [0.1, -0.34], [0.62, 0], [0.1, 0.34], [0.1, 0.13], [-0.62, 0.13]]); b.add(slab(ar, 0.2), M(0.08, 0.95, 0), "#3FA06A"); b.add(slab(ar, 0.2), M(-0.08, 0.34, 0, [0, 0, PI]), "#E08A2E"); },
  build(b) { const m = M(0, 0.6, 0, [0, 0, -0.7]), at = (...q) => m.clone().multiply(M(...q)); b.add(cyl(0.085, 0.1, 1.25, 8), at(0, -0.12, 0), "#B9824E"); b.add(box(0.72, 0.32, 0.34), at(0.02, 0.55, 0), "#76879A"); b.add(box(0.12, 0.4, 0.42), at(0.36, 0.55, 0), "#A9B8C6"); },
};
export const TINTED = ["road", "settlement", "city", "ship"];
export function shape(id) { const b = new Batch(); SHAPES[id](b); return b.build(); }
