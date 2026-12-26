// w90 3D board, the TABLE look: two real dice thrown onto the table. The game has already rolled; this file only shows it. It works out a throw first (rigid
// bodies: gravity, bounces, friction, the dice against each other), looks which side ends up on top, and only then puts the pips on, so
// that the sides on top are the ones the game rolled. Chance comes from a stream of its own (rng), never from the game's. No picture code here: pure numbers.
import { rng } from "./geo.js";

export const DIE = 0.62, HALF = DIE / 2;
const CR = 0.07, IN = HALF - CR, GRAV = 150, DT = 1 / 600, M_INV = 1, I_INV = 6 / (DIE * DIE); // a die weighs 1; corners are little balls of radius CR
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? IN : -IN, i & 2 ? IN : -IN, i & 4 ? IN : -IN]);
const UP = [0, 1, 0], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** q = [x, y, z, w] turns v. */
export const turn = (q, v) => { const u = cross(q, v), w = [u[0] + q[3] * v[0], u[1] + q[3] * v[1], u[2] + q[3] * v[2]], t = cross(q, w); return [v[0] + 2 * t[0], v[1] + 2 * t[1], v[2] + 2 * t[2]]; };
const back = (q, v) => turn([-q[0], -q[1], -q[2], q[3]], v);
const hit = (d, r, n, e, mu, o, ro, push = 0) => { // a push along n at r from the middle of d (against o at ro, or the table), with friction
  const va = cross(d.w, r).map((k, i) => k + d.v[i]), vb = o ? cross(o.w, ro).map((k, i) => k + o.v[i]) : [0, 0, 0], v = va.map((k, i) => k - vb[i]), vn = dot(v, n); if (vn > 0 && !push) return 0;
  const rn = cross(r, n), rm = o ? cross(ro, n) : null, k = M_INV + I_INV * dot(rn, rn) + (o ? M_INV + I_INV * dot(rm, rm) : 0), j = Math.max(0, (-(1 + (vn < -1.6 ? e : 0)) * vn + push) / k), t = v.map((q, i) => q - vn * n[i]), tl = Math.hypot(...t);
  const go = (dir, s) => { d.v = d.v.map((q, i) => q + dir[i] * s); d.w = d.w.map((q, i) => q + cross(r, dir)[i] * s * I_INV); if (o) { o.v = o.v.map((q, i) => q - dir[i] * s); o.w = o.w.map((q, i) => q - cross(ro, dir)[i] * s * I_INV); } };
  go(n, j); if (tl > 1e-6) { const f = t.map((q) => -q / tl), rf = cross(r, f), kt = M_INV + I_INV * dot(rf, rf) + (o ? M_INV * 2 : 0); go(f, Math.min(mu * j, tl / kt)); } return j;
};
/** One throw from `from` towards `to`, worked out in small steps (it stops at every yield). Pictures at 120 a second; null if it does not come to rest in time. */
function* thrown(R, from, to, floor, limit, fly = 1) {
  const time = (0.24 + R() * 0.08) * fly /* w112 fly < 1: a lower, quicker arc (the raft at sea lies near the top of the picture) */, dice = [0, 1].map((i) => { const h = (from[2] || 1) + R() * 0.4, s = i ? 1 : -1, T = time + i * 0.03, dx = to[0] - from[0], dz = to[1] - from[1], L = Math.hypot(dx, dz) || 1, sx = -dz / L, sz = dx / L, side = s * 0.4, p = [from[0] + sx * side, floor + h, from[1] + sz * side], q = [R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5], l = Math.hypot(...q); return { p, q: q.map((k) => k / l), v: [dx / T * 0.86 - sx * s * 0.6, (HALF * 1.2 - h) / T + GRAV * T / 2, dz / T * 0.86 - sz * s * 0.6], w: [dz / L * 22 + (R() - 0.5) * 16, (R() - 0.5) * 14, -dx / L * 22 + (R() - 0.5) * 16], first: null, calm: 0 }; });
  const out = [], land = []; let touch = 0, flat = 0;
  for (let s = 0; s * DT < limit; s += 1) {
    if (s % 24 === 23) yield; if (s % 5 === 0) out.push(dice.map((d) => [...d.p, ...d.q]));
    dice.forEach((d) => {
      if (d.calm > 24) return; d.v[1] -= GRAV * DT; d.p = d.p.map((k, i) => k + d.v[i] * DT); const [x, y, z, w] = d.q, [a, b, c] = d.w.map((k) => k * DT / 2), q = [x + a * w + b * z - c * y, y + b * w + c * x - a * z, z + c * w + a * y - b * x, w - a * x - b * y - c * z], l = Math.hypot(...q); d.q = q.map((k) => k / l);
      // the heights of the corners first: most of the time none is near the table
      const [qx, qy, qz, qw] = d.q, m0 = 1 - 2 * (qy * qy + qz * qz), m1 = 2 * (qx * qy - qz * qw), m2 = 2 * (qx * qz + qy * qw), m3 = 2 * (qx * qy + qz * qw), m4 = 1 - 2 * (qx * qx + qz * qz), m5 = 2 * (qy * qz - qx * qw), m6 = 2 * (qx * qz - qy * qw), m7 = 2 * (qy * qz + qx * qw), m8 = 1 - 2 * (qx * qx + qy * qy), low = IN * (Math.abs(m3) + Math.abs(m4) + Math.abs(m5));
      let down = 0; const near = d.p[1] - low - CR - floor < 0.0006; if (near) for (let k = 0; k < 8; k += 1) {
        const c = CORNERS[k], r = [m0 * c[0] + m1 * c[1] + m2 * c[2], m3 * c[0] + m4 * c[1] + m5 * c[2], m6 * c[0] + m7 * c[1] + m8 * c[2]], gap = d.p[1] + r[1] - CR - floor;
        if (gap < 0.0006) { down += 1; for (let q = 0; q < 2; q += 1) { const j = hit(d, [r[0], r[1] - CR, r[2]], UP, 0.42, 0.42, null, null, gap < -0.002 && !q ? Math.min(3, -gap * 60) : 0); if (d.first == null && j > 0) d.first = s * DT; } }
      }
      if (down) { const f = Math.exp(-DT * 5); d.w = d.w.map((k) => k * f); d.v[0] *= Math.exp(-DT * 2.5); d.v[2] *= Math.exp(-DT * 2.5); } if (down >= 4 && Math.hypot(...d.v) < 0.35 && Math.hypot(...d.w) < 1.6) d.calm += 1; else d.calm = Math.max(0, d.calm - 2);
    });
    const [A, C] = dice; if (Math.hypot(...A.p.map((k, i) => k - C.p[i])) < DIE * 1.75) [[A, C], [C, A]].forEach(([a, b]) => CORNERS.forEach((c0) => { // a corner of one inside the other
      const r = turn(a.q, c0), P = r.map((k, i) => k + a.p[i]), l = back(b.q, P.map((k, i) => k - b.p[i])), o = l.map((k) => Math.abs(k) - HALF - CR), m = o.indexOf(Math.max(...o)); if (o[m] >= 0) return; const nl = [0, 0, 0]; nl[m] = Math.sign(l[m]); const n = turn(b.q, nl), rp = r.map((k, i) => k - n[i] * CR), rb = P.map((k, i) => k - n[i] * CR - b.p[i]); if (hit(a, rp, n, 0.4, 0.25, b, rb, Math.min(4, -o[m] * 50))) { touch += 1; a.calm = b.calm = 0; } }));
    if (dice.every((d) => d.calm > 24)) { flat = s * DT; break; }
  }
  if (!flat) return null; out.push(dice.map((d) => [...d.p, ...d.q])); return { frames: out, dice, touch, end: flat, first: Math.min(...dice.map((d) => d.first ?? 9)) };
}
const AX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** The pips: which number is on +x, -x, +y, -y, +z, -z, with `n` on side `up`; opposite sides make seven. */
export function pips(up, n, R) { const v = Array(6); v[up] = n; v[up ^ 1] = 7 - n; const rest = [1, 2, 3].filter((k) => k !== n && 7 - k !== n), ax = [0, 2, 4].filter((k) => k !== (up & 6)); if (R() < 0.5) ax.reverse(); ax.forEach((a, i) => { const s = R() < 0.5 ? 0 : 1; v[a + s] = rest[i]; v[a + 1 - s] = 7 - rest[i]; }); return v; }
/** A throw that ends in time; it does not depend on the roll, so it can be worked out before there is one. Tries throws until one lies flat, the dice having touched and not leaning on each other. A throw is the same
 *  anywhere on a table, so it is moved until it ends inside `room` ({ x0, x1, z0, z1 }); hits(x, y, z) says where the board and its pieces are in the way.
 *  { frames: 120 a second, [x, y, z, qx, qy, qz, qw] for each die; pips(roll): the numbers on the sides of each die; first: s of the first landing; end }. */
export function makeThrow(o) { const g = findThrow(o); let q = g.next(); while (!q.done) q = g.next(); return q.value; }
/** The same in small steps, for the idle moments of a phone. A throw stays true when it is turned round the upright axis: every one is tried at a few angles. */
export function* findThrow({ seed, from, room, floor, limit = 0.8, tries = 45, ms = 1e9, hits = () => false, view = () => 0, fly = 1, sight = null }) {
  /* w112 sight(p): is this point in the picture? Then both dice are in it for at least half of their flight (until the first landing), or it is not a throw to show */
  const share = (t, a, dx, dz) => { const m = Math.max(1, Math.min(t.frames.length, Math.ceil(t.first * 120) + 1)); let k = 0; for (let i = 0; i < m; i += 1) if (t.frames[i].every((d) => { const o = about(d, a); return sight([o[0] + dx, o[1], o[2] + dz]); })) k += 1; return k / m; };
  const R = rng(seed), P = rng(seed + 77), mid = [(room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2]; let best = null, low = 1e9, n = 0; const t0 = performance.now();
  for (; n < tries && !(best && low <= GOOD && performance.now() - t0 > ms); n += 1) {
    const t = yield* thrown(R, from, mid, floor, limit, fly); if (!t) continue; const up = t.dice.map((d) => AX.map((a) => turn(d.q, a)[1])); if (up.some((u) => Math.max(...u) < 0.998)) continue;
    const e0 = t.dice.map((d) => [...d.p, ...d.q]);
    for (const a of ANGLES) {
      const ends = e0.map((d) => about(d, a)), put = (k, a1, b1) => { const l = Math.min(ends[0][k], ends[1][k]) - DIE * 0.62, h = Math.max(ends[0][k], ends[1][k]) + DIE * 0.62, w = Math.max(0, h - l - (b1 - a1)); return [clampTo(mid[k ? 1 : 0] - (l + h) / 2, a1 - l, b1 - h), w]; }, [dx, ox] = put(0, room.x0, room.x1), [dz, oz] = put(2, room.z0, room.z1), gap = Math.hypot(ends[0][0] - ends[1][0], ends[0][2] - ends[1][2]);
      let c = Math.abs(a) * 0.05 + (ox + oz) * 20 + Math.max(0, DIE * 1.3 - gap) * 6 + Math.max(0, gap - 1.7) + (t.touch ? 0 : 0.35) + Math.max(0, 0.45 - t.end);
      if (c < low) c += view(ends.map((e) => [e[0] + dx, e[1], e[2] + dz, ...e.slice(3)])); if (c < low) c += t.frames.reduce((q, f) => q + f.filter((d) => { const o = about(d, a); return hits(o[0] + dx, o[1] - HALF * 1.4, o[2] + dz); }).length, 0) * 0.5; if (sight && c < low) { const k = share(t, a, dx, dz); c += k < 0.5 ? GOOD + 1 : (1 - k) * 0.3; }
      if (c < low) { low = c; best = { ...t, a, dx, dz, up: up.map((u) => u.indexOf(Math.max(...u))) }; }
    }
    if (low < 0.12) break; yield;
  }
  if (!best || low > GOOD) return null; const frames = best.frames.map((f) => f.map((d) => { const o = about(d, best.a); o[0] += best.dx; o[2] += best.dz; return o; })), last = frames.at(-1), ord = last[0][0] <= last[1][0] ? [0, 1] : [1, 0]; // the first number lies on the left
  return { frames, pips: (roll) => best.up.map((u, i) => pips(u, roll[ord[i]], P)), top: best.up, first: best.first, end: best.end, cost: low, tries: Math.min(tries, n + 1), touch: best.touch };
}
const ANGLES = [0, 0.12, -0.12, 0.25, -0.25, 0.4, -0.4, 0.55, -0.55];
/** A die [x, y, z, qx, qy, qz, qw], with the whole throw turned by `a` round the upright axis. */
const about = ([x, y, z, i, j, k, w], a) => { const c = Math.cos(a), s = Math.sin(a), C = Math.cos(a / 2), S = Math.sin(a / 2); return [x * c + z * s, y, z * c - x * s, C * i + S * k, C * j + S * w, C * k - S * i, C * w - S * j]; };
const GOOD = 0.9; // worse than this lies on the board, half out of sight or on the other die: not a throw to show
/** The outline on the screen of a die that lies there: its eight corners through project([x, y, z]) -> [px, py]. */
export const seenDie = (d, project) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const c = turn(d.slice(3), [i & 1 ? HALF : -HALF, i & 2 ? HALF : -HALF, i & 4 ? HALF : -HALF]); return project([d[0] + c[0], d[1] + c[1], d[2] + c[2]]); });
/** The room in px between two convex shapes on the screen, given by points (below 0: one covers part of the other). */
export function apart(A, B) {
  let best = -1e9; const hull = (l) => { const p = [...l].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (q) => { const o = []; q.forEach((c) => { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (c[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (c[0] - o.at(-2)[0]) <= 0) o.pop(); o.push(c); }); return o.slice(0, -1); }; return [...half(p), ...half(p.reverse())]; };
  [hull(A), hull(B)].forEach((h) => h.forEach((a, i) => { const b = h[(i + 1) % h.length], nx = b[1] - a[1], ny = a[0] - b[0], l = Math.hypot(nx, ny) || 1, s = (P) => P.map((p) => (p[0] * nx + p[1] * ny) / l), x = s(A), y = s(B); best = Math.max(best, Math.min(...x) - Math.max(...y), Math.min(...y) - Math.max(...x)); })); return best;
}
/** Two dice that already lie there: for calm motion, a game that is opened again, and when no throw was found in time. */
export function atRest({ seed, room, floor }) {
  const R = rng(seed), P = rng(seed + 77), w = room.x1 - room.x0, at = [0.28, 0.72].map((k, i) => { const a = (R() - 0.5) * 0.9; return [room.x0 + w * k, floor + HALF, (room.z0 + room.z1) / 2 + (i ? -1 : 1) * Math.min(0.2, (room.z1 - room.z0 - DIE * 1.3) / 2), 0, Math.sin(a / 2), 0, Math.cos(a / 2)]; });
  return { frames: [at], pips: (roll) => roll.map((n) => pips(2, n, P)), top: [2, 2], first: 0, end: 0, cost: 0, tries: 0, touch: 0 };
}
const clampTo = (v, a, b) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)));
