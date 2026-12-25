// w107 the season on the game table: a few still things on the wood BESIDE the board. Christmas: fir twigs with red berries round a candle, which burns in the
// evening, and a loose twig. New Year (31 December and 1 January): a plate of oliebollen with sugar and paper streamers, and the candle in its twigs. One mesh, so one draw call. Nothing moves.
// Where they lie is worked out after the place of the dice is known (./toss.js): in sight in the starting view, off the board and clear of dice, harbour cards, buttons and bars. No room = smaller, or not there.
import { CylinderGeometry, ConeGeometry, LatheGeometry, IcosahedronGeometry, BufferGeometry, Float32BufferAttribute, Vector2, Vector3, Quaternion, Matrix4 } from "../vendor/three-board3d.js";
import { M, col, rng } from "./geo.js";

const TAU = Math.PI * 2, UP = new Vector3(0, 1, 0), SIZES = [1, 0.88, 0.76, 0.66];
/** What lies there per season: kind, radius and height in board units (a tile is 1.73 wide). */
export const THINGS = { xmas: [["candle", 0.98, 0.5], ["twig", 0.8, 0.12]], newyear: [["plate", 0.8, 0.5], ["candle", 0.86, 0.5], ["streamers", 0.85, 0.2]] };

/** Places for things: [{ kind, x, z, r, h, k }]. view: { W, H, project }, no: boxes in px, reach(x, z): how far the board goes in that direction. In small steps: a phone does this between two pictures. */
export function* findPlaces(things, view, no, reach, floor) {
  const out = [], ring = Array.from({ length: 12 }, (_, i) => [Math.cos(i / 12 * TAU), Math.sin(i / 12 * TAU)]);
  for (const [kind, R, h] of things) {
    let best = null;
    for (const k of SIZES) {
      const r = R * k; let low = 1e9;
      for (let z = -9; z <= 9; z += 0.15) { yield; for (let x = -7; x <= 7; x += 0.15) {
        if (Math.hypot(x, z) - reach(x, z) < r * 0.6) continue; const c = view.project([x, floor, z]); if (c[0] < 0 || c[1] < 0 || c[0] > view.W || c[1] > view.H) continue;
        const gap = Math.min(...ring.map(([a, b]) => { const X = x + a * r, Z = z + b * r; return Math.hypot(X, Z) - reach(X, Z); })); if (gap < 0.07) continue;
        const pts = ring.map(([a, b]) => view.project([x + a * r, floor, z + b * r])).concat([view.project([x, floor + h * k, z])]); if (pts.some(([a, b]) => a < 3 || b < 3 || a > view.W - 3 || b > view.H - 3)) continue;
        const rx = (Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]))) / 2; if (no.some(([a, b, d, e]) => pts.some(([X, Y]) => X > a - 4 && X < d + 4 && Y > b - 4 && Y < e + 4) || Math.hypot(Math.max(a - c[0], 0, c[0] - d), Math.max(b - c[1], 0, c[1] - e)) < rx * 0.9)) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.15)) continue;
        const s = gap * 0.5 - z * 0.12 /* rather near you */ - out.reduce((q, o) => q + Math.min(6, Math.hypot(o.x - x, o.z - z)) * 0.3, 0) /* the second one somewhere else */; if (s < low) { low = s; best = { kind, x, z, r, h: h * k, k }; }
      } }
      if (best) break;
    }
    if (best) out.push(best);
  }
  return out;
}

const between = (a, b, w0, w1 = w0) => { const d = b.clone().sub(a), L = d.length(); return new Matrix4().compose(a.clone().addScaledVector(d, 0.5), new Quaternion().setFromUnitVectors(UP, d.normalize()), new Vector3(w0, L, w1)); };
const NEEDLE = new ConeGeometry(1, 1, 3, 1, true), STEM = new CylinderGeometry(0.7, 1, 1, 6, 1, true), BALL = new IcosahedronGeometry(1, 2), GRAIN = new IcosahedronGeometry(1, 0), DOT = new CylinderGeometry(0.024, 0.024, 0.006, 8), GREENS = ["#3E6B3A", "#4C7C43", "#2F5A35", "#5E8C4C", "#3A6646"];

/** A fir twig from (x, z) in direction a, len long, with side shoots; it lies on the wood and lifts a little at the tip. */
function* twig(s, x, z, a, len, r) {
  const shoot = (p, dir, L, w) => {
    const bend = (r() - 0.5) * 0.35, at = (t) => new Vector3(p.x + Math.cos(dir + bend * t) * L * t, p.y + 0.02 * t * L, p.z + Math.sin(dir + bend * t) * L * t), n = Math.round(L * 74);
    for (let i = 0; i < 5; i += 1) s.add(STEM, between(at(i / 5), at((i + 1) / 5), 0.013 * w * (1 - i * 0.12)), "#6B4A2E");
    for (let i = 0; i < n; i += 1) {
      const t = 0.05 + 0.95 * i / n, q = at(t), side = i % 3 - 1, lean = 0.55 + r() * 0.3, l = (0.15 + r() * 0.05) * (1 - 0.45 * t * t) * w, f = dir + bend * t + side * lean + (side ? 0 : (r() - 0.5) * 0.5), up = side ? 0.12 + r() * 0.25 : 0.45 + r() * 0.2;
      s.add(NEEDLE, between(q, q.clone().add(new Vector3(Math.cos(f) * Math.cos(up) * l, Math.sin(up) * l, Math.sin(f) * Math.cos(up) * l)), 0.0115, 0.0115), GREENS[Math.floor(r() * 5)]);
    }
    return at;
  };
  const main = shoot(new Vector3(x, 0.03, z), a, len, 1); for (const [t, d] of [[0.22, 1], [0.36, -1], [0.55, 1], [0.68, -1]]) { yield; shoot(main(t), a + d * (0.72 + r() * 0.15), len * (0.52 - t * 0.35), 0.86); }
}
const berries = (s, x, z, r) => { for (let i = 0; i < 3; i += 1) { const a = i / 3 * TAU + r(), q = 0.062; s.add(BALL, M(x + Math.cos(a) * q, 0.062 + (i === 2 ? 0.035 : 0), z + Math.sin(a) * q, 0, 0.056), (v) => (v.y > 0.86 ? "#F08A72" : i ? "#C4261F" : "#A91D1B")); } };

function* candle(s, r, night) {
  for (const [i, a] of [0.35, 1.62, 2.75, 3.95, 5.15].entries()) { yield; const b = a + (r() - 0.5) * 0.2; yield* twig(s, Math.cos(b) * 0.2, Math.sin(b) * 0.2, b + 0.5, 0.62 + (i % 2) * 0.07, r); } for (const a of [0.9, 3.3, 4.7]) { yield; berries(s, Math.cos(a) * 0.4, Math.sin(a) * 0.4, r); } yield;
  const dish = [[0.001, 0.02], [0.24, 0.02], [0.3, 0.075], [0.315, 0.075], [0.26, 0], [0.001, 0]].reverse(), wax = [[0.19, 0], [0.19, 0.4], [0.182, 0.43], [0.165, 0.435], [0.14, 0.41], [0.001, 0.4]], G = (p, n = 28) => new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), n);
  s.add(G(dish), M(0, 0.01, 0), "#B08A4A"); yield; s.add(G(wax), M(0, 0.03, 0), night ? (v) => (v.y > 0.3 ? col("#FFD9A0").multiplyScalar(1 + (v.y - 0.3) * 9) : "#F3E3C6") : "#F6EBD6"); s.add(STEM, M(0, 0.47, 0, 0, [0.011, 0.09, 0.011]), "#2A221C");
  if (night) s.add(G([[0.001, 0], [0.04, 0.03], [0.052, 0.075], [0.038, 0.15], [0.015, 0.215], [0.001, 0.25]], 12), M(0, 0.485, 0), (v) => col(v.y < 0.05 ? "#FFB347" : "#FFE2A0").multiplyScalar(v.y < 0.05 ? 7 : 12));
}

/** A curled paper streamer that rolled out over the wood: a corkscrew lying on its side, looser and looser, so that you see its bands from above. */
function streamer(s, x, z, a, len, color, r) {
  const c = Math.cos(a), n = Math.sin(a), N = 132, w = 0.088, turns = 5.5, P = [], Q = [], hue = col(color), back = hue.clone().lerp(col("#FFFFFF"), 0.45), sway = (r() - 0.5) * 0.5, at = (t) => { const R = 0.082 + 0.045 * t, f = t * turns * TAU + a; return [len * (t * 0.8 + t * t * 0.2), 0.004 + R * 0.8 * (1 + Math.sin(f)), Math.cos(f) * R + sway * t * t]; };
  const put = (list, i, j) => { const [u0, y, v] = at(i / N), u = u0 + (j - 0.5) * w; list.push(x + c * u - n * v, y, z + n * u + c * v); };
  for (let i = 0; i < N; i += 1) { const quad = [[i, 0], [i, 1], [i + 1, 1], [i, 0], [i + 1, 1], [i + 1, 0]]; quad.forEach(([p, q]) => put(P, p, q)); [...quad].reverse().forEach(([p, q]) => put(Q, p, q)); }
  [[P, hue], [Q, back]].forEach(([l, k]) => { const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(l, 3)); g.computeVertexNormals(); s.add(g, null, k); });
}

function* plate(s, r) {
  const G = (p, n = 48) => new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), n); s.add(G([[0.001, 0], [0.4, 0], [0.44, 0.02], [0.67, 0.085], [0.68, 0.1], [0.66, 0.105], [0.45, 0.05], [0.4, 0.035], [0.001, 0.035]]), null, (v) => { const q = Math.hypot(v.x, v.z); return q > 0.6 && q < 0.645 ? "#3F6F93" : "#EFEAE0"; });
  // round, never quite: dough dropped in hot oil, darker where it burst open, dusted from above
  const ball = (x, y, z, R, k) => { const g = new IcosahedronGeometry(1, 3), p = g.attributes.position, v = new Vector3(), b = (q) => Math.sin(q.x * 3.1 + k) * Math.sin(q.y * 2.7 + k * 2) * Math.sin(q.z * 3.3 + k * 3); for (let i = 0; i < p.count; i += 1) { v.fromBufferAttribute(p, i); const f = 1 + 0.13 * b(v) + 0.035 * Math.sin(v.x * 11 + k) * Math.sin(v.z * 12 - k) + 0.02 * Math.sin(v.y * 17); p.setXYZ(i, v.x * f, v.y * f * 0.9, v.z * f); } const n = g.attributes.normal; for (let i = 0; i < p.count; i += 1) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    const crust = col("#C97F30"), dark = col("#8A4A18"), sugar = col("#FFFDF6").multiplyScalar(1.1), fleck = (v) => Math.sin(v.x * 23 + k * 5) * Math.sin(v.y * 19) * Math.sin(v.z * 21 + k); s.add(g, M(x, y, z, k, R), (v) => { const c = crust.clone().lerp(dark, Math.min(1, Math.max(0, 0.35 + 1.1 * b(v)))), t = v.y - 0.56 + fleck(v) * 0.75; return t > 0 ? c.lerp(sugar, Math.min(0.9, 0.3 + t * 1.9)) : c; }); };
  for (let i = 0; i < 6; i += 1) { yield; const a = i / 6 * TAU + 0.3, q = 0.37 + (r() - 0.5) * 0.03; ball(Math.cos(a) * q, 0.21, Math.sin(a) * q, 0.18 + r() * 0.018, i + 1); } ball(0, 0.22, 0, 0.18, 8); for (const [x, z, i] of [[0.12, 0.09, 0], [-0.15, 0.04, 1], [0.02, -0.16, 2]]) { yield; ball(x, 0.455, z, 0.165 + r() * 0.015, 11 + i); } yield;
  for (let i = 0; i < 46; i += 1) { const a = r() * TAU, q = 0.5 + r() * 0.13; s.add(GRAIN, M(Math.cos(a) * q, 0.075 + (q - 0.5) * 0.17, Math.sin(a) * q, 0, 0.007 + r() * 0.006), "#FFFFFF"); }
}

/** Three streamers that rolled away from each other, and a little confetti. */
function* streamers(s, r) {
  for (const [x, z, a, l, c] of [[-0.66, -0.12, -0.42, 1.0, "#D9483B"], [-0.6, 0.3, 0.12, 1.15, "#F0B02E"], [0.2, -0.36, 0.75, 0.6, "#2F9AA0"]]) { yield; streamer(s, x, z, a, l, c, r); }
  yield; for (let i = 0; i < 26; i += 1) { const a = r() * TAU, q = 0.15 + Math.sqrt(r()) * 0.65; s.add(DOT, M(Math.cos(a) * q, 0.006, Math.sin(a) * q), ["#D9483B", "#F0B02E", "#2F9AA0", "#F4EFE4"][i % 4]); }
}

/** Puts everything into one sheet (table.js Sheet). Returns where a candle burns: [x, y, z] or null. */
export function* lay(s, places, night, floor) {
  let flame = null;
  for (const [i, p] of places.entries()) { yield; const r = rng(i * 53 + 17), own = new s.constructor(); if (p.kind === "candle") { yield* candle(own, r, night); flame = [p.x, floor + 0.62 * p.k, p.z]; } else if (p.kind === "plate") yield* plate(own, r); else if (p.kind === "streamers") yield* streamers(own, r); else { yield* twig(own, -0.62, 0.2, -0.28, 1.2, r); yield* twig(own, -0.5, -0.12, 0.42, 0.85, r); yield; berries(own, -0.42, 0.1, r); berries(own, 0.05, -0.16, r); }
    yield; s.join(own, M(p.x, floor + 0.002, p.z, 0, p.k)); }
  return night ? flame : null;
}
