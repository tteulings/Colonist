// w81 3D board: what lives on the island and how it answers to the game. The sheep graze, hop when their tile pays and run from the robber or on a 7;
// birds circle over forests and fly up; a wagon turns back from the robber's tile. Own random numbers, no writes to the game, and only tiles everyone can see.
import { rng } from "./geo.js";
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), turnTo = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/** One herd for the whole board. free(h, x, z): may a sheep stand there (local x, z)? */
export function makeHerd(free) {
  const R = rng(20251), all = new Map(); let list = [];
  const way = (h, a, b) => [0.25, 0.5, 0.75].every((t) => free(h, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
  /** A new spot: near by to graze, or as far as possible from (fx, fz) to flee. */
  const near = (q) => { for (let i = 0; i < 10; i += 1) { const a = R() * TAU, r = 0.14 + R() * 0.24, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r; if (free(q.h, x, z) && way(q.h, [q.x, q.z], [x, z]) && !(q.shy && Math.hypot(x - q.shy[0], z - q.shy[1]) < 0.62)) return [x, z]; } return null; };
  const away = (q, fx, fz) => { let best = null, top = -9; for (let i = 0; i < 26; i += 1) { const a = R() * TAU, r = 0.36 + R() * 0.42, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!free(q.h, x, z)) continue; const s = Math.hypot(x - fx, z - fz) - (way(q.h, [q.x, q.z], [x, z]) ? 0 : 0.5) - (list.some((o) => o !== q && o.h === q.h && o.to && Math.hypot(o.to[0] - x, o.to[1] - z) < 0.13) ? 0.6 : 0) + R() * 0.12; if (s > top) { top = s; best = [x, z]; } } return best; };
  return {
    get list() { return list; }, clear() { all.clear(); list = []; },
    /** After the board changed: every sheep stays where it was, new ones start at their own spot. */
    set(sheep) {
      const n = new Map(), seen = new Map(); list = sheep.map((s) => { const i = n.get(s.h.id) || 0; n.set(s.h.id, i + 1); const key = `${s.h.id}:${i}`, o = all.get(key), pen = !!s.s; const q = o && o.pen === pen ? o : { x: s.x, z: s.z, yaw: s.a, wait: s.k * 4, hop: 9, run: 0, to: null, step: s.k * 9, k: s.k }; Object.assign(q, { h: s.h, home: s, pen, size: s.s || 1 }); if (pen) { q.x = s.x; q.z = s.z; q.to = null; } else { const spot = () => away(q, 0.4, -0.12) || [s.x, s.z]; q.rest = free(s.h, s.x, s.z) ? [s.x, s.z] : q.rest && free(s.h, ...q.rest) ? q.rest : spot(); if (!o) [q.x, q.z] = q.rest; else if (!free(s.h, q.x, q.z)) { q.to = spot(); q.run = 1; } } seen.set(key, q); return q; }); all.clear(); seen.forEach((q, k) => all.set(k, q));
    },
    /** Run from a point on the board (x, z); on: it stands on this very tile, and they keep away from it. */
    flee(id, x, z, on) { list.forEach((q) => { if (q.h.id !== id) return; const fx = x - q.h.x, fz = z - q.h.z; q.shy = on ? [fx, fz] : null; q.wait = 0; q.fright = 1.6; if (!q.pen) { q.to = away(q, fx, fz); q.run = 1; } }); },
    calmDown(id) { list.forEach((q) => { if (q.h.id === id) q.shy = null; }); },
    /** A 7: all of them this way and that, for a moment. */
    scatter() { list.forEach((q) => { if (q.shy) return; /* it is busy with the robber */ q.wait = 0; q.fright = 1.6; if (!q.pen) { q.to = away(q, q.x + R() - 0.5, q.z + R() - 0.5); q.run = 2; } }); },
    hop(ids) { list.forEach((q) => { if (ids.includes(q.h.id)) { q.hop = -q.k * 0.35; q.to = null; q.wait = 2.4; } }); },
    /** dt 0: nothing moves. Gives y of the jump, and how far the head is down. */
    step(dt) {
      if (dt > 0) list.forEach((q) => {
        q.hop += dt; if (q.fright > 0) q.fright -= dt; if (q.pen) { q.yaw += Math.sin(q.step += dt * 0.6) * dt * 0.5; return; }
        if (!q.to) { q.wait -= dt; if (q.wait <= 0) { q.to = near(q); q.wait = 1.2 + R() * 3.4; q.run = 0; } return; }
        const dx = q.to[0] - q.x, dz = q.to[1] - q.z, L = Math.hypot(dx, dz), v = q.run ? 0.62 : 0.13; q.yaw += clamp(turnTo(q.yaw, Math.atan2(-dz, dx)), -dt * (q.run ? 14 : 5), dt * (q.run ? 14 : 5)); q.step += dt * (q.run ? 15 : 7);
        if (L <= v * dt) { [q.x, q.z] = q.to; q.to = null; if (q.run > 1) { q.run -= 1; q.to = away(q, q.x, q.z); } else { q.run = 0; q.wait = 1 + R() * 3; } } else { q.x += dx / L * v * dt; q.z += dz / L * v * dt; }
      });
    },
    up(q) { const e = q.hop, jump = e > 0 && e < 1.95 ? Math.abs(Math.sin(e / 0.65 * Math.PI)) * 0.19 : 0; return Math.max(jump, q.pen && q.fright > 0 ? Math.abs(Math.sin(q.fright * 9)) * 0.05 : 0, q.to ? Math.abs(Math.sin(q.step)) * (q.run ? 0.05 : 0.014) : 0); },
    /** Reduced motion: everyone at their own spot, still. */
    still() { list.forEach((q) => { [q.x, q.z] = q.rest || [q.home.x, q.home.z]; q.yaw = q.home.a; q.to = q.shy = null; q.hop = 9; q.run = q.fright = 0; }); },
  };
}

/** Calm, as on the flat board (src/themes/board-life-sim.js): one flock of three at a time over one forest, then a quiet sky for 15 to 30 seconds.
 *  Only the robber and a 7 send up a bigger flight, and that heads for the sea. */
export function makeBirds() {
  const N = 3, UP = 3.6, R = rng(777); let flock = null, burst = [], woods = [], towns = [], last = -1, wait = 6 + R() * 8;
  const api = {
    get flocks() { return flock ? [flock] : []; }, get burst() { return burst; },
    /** woods: the forests everyone can see, without the robber's. */
    set(l, places = []) { woods = l; towns = places; if (flock && !l.some((h) => h.id === flock.h.id)) { flock = null; wait = 15 + R() * 15; } },
    /** From the trees of tile h, away from (x, z) or out to sea: the way that passes the fewest towns, as you see them (what flies at height y is seen lean * y further back). */
    way(h, x, z, lean) {
      const far = Math.hypot(h.x, h.z) > 0.9, want = far ? Math.atan2(h.z, h.x) : Math.atan2(h.z - z, h.x - x); let out = want, least = 1e9;
      for (let k = 0; k < 24; k += 1) { const a = want + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * TAU / 24; let c = Math.abs(turnTo(want, a)) * (far ? 1.2 : 0.5); for (let d = 0.5; d < 4; d += 0.35) { const y = 0.5 + 1.25 * (1 - (1 - Math.min(1, d / 4)) ** 2.4), X = h.x + Math.cos(a) * d - lean[0] * y, Z = h.z + Math.sin(a) * d - lean[1] * y; towns.forEach((t) => { if (Math.hypot(t.x - X, t.z - Z) < 0.5 + d * 0.13) c += 1; }); } if (c < least - 1e-9) { least = c; out = a; } }
      return { out, least };
    },
    fly(h, x, z, n = 11, lean = [0, 0], out = api.way(h, x, z, lean).out) {
      wait = Math.max(wait, 15);
      for (let i = 0; i < n; i += 1) { const a = R() * TAU, r = 0.15 + R() * 0.3, d = out + (R() - 0.5) * 0.36; burst.push({ x: h.x + Math.cos(a) * r, z: h.z + Math.sin(a) * r, dx: Math.cos(d), dz: Math.sin(d), t: -R() * 0.35, v: 0.75 + R() * 0.5, k: R() }); } },
    /** A 7: the flock goes up, and a flight leaves the forest with the clearest way out to sea, clear of the towns (not when the robber just sent one up). */
    startle(lean = [0, 0]) { if (flock) flock.up = 0; if (!woods.length || burst.length) return; const l = woods.map((h) => { const w = api.way(h, 0, 0, lean); return { h, w, c: w.least - Math.hypot(h.x, h.z) * 0.4 }; }).sort((a, b) => a.c - b.c)[0]; api.fly(l.h, 0, 0, 7, lean, l.w.out); },
    clear() { burst = []; flock = null; woods = []; last = -1; wait = 6 + R() * 8; },
    /** out(x, y, z, yaw, size) for every bird now. lean: how far toward the viewer a circle at height 1 must lie to be seen over its own tile. free: nothing else started just now.
     *  True when a flock starts. */
    step(dt, out, lean = [0, 0], free = true) {
      let began = false; if (!flock && dt > 0) { wait -= dt; if (wait <= 0 && free && !burst.length && woods.length) { const l = woods.length > 1 ? woods.filter((h) => h.id !== last) : woods, h = l[Math.floor(R() * l.length)]; last = h.id; flock = { h, a: R() * TAU, dir: R() < 0.5 ? 1 : -1, t: 0, life: 7 + R() * 2, up: 9 }; began = true; } }
      if (flock) {
        const f = flock, L = Math.hypot(...lean) || 1, ux = lean[0] / L, uz = lean[1] / L; f.t += dt; f.up += dt; f.a += dt * f.dir * (f.up < 2.4 ? 1.5 : 0.75); const e = f.up < 2.4 ? Math.sin(f.up / 2.4 * Math.PI) : 0, k = clamp(Math.min(f.t, f.life - f.t) / 0.9, 0, 1), Y = 0.4 + 0.35 * k + e * 0.22;
        if (f.t >= f.life) { flock = null; wait = 15 + R() * 15; } else for (let i = 0; i < N; i += 1) { const a = f.a - f.dir * (i * 0.6 + Math.sin(f.a * 0.7 + i) * 0.08), r = 0.515 + (i % 2) * 0.025 + Math.sin(f.a * 1.3 + i * 2) * 0.015 + e * 0.05, y = Y + i * 0.05, cx = Math.cos(a) * r, cz = Math.sin(a) * r, s = (cx * ux + cz * uz) * 0.1; /* round the number, never over it: a little longer in the direction you look, so that it is seen nearly round */ out(f.h.x + cx + ux * s + lean[0] * (y - 0.15), y, f.h.z + cz + uz * s + lean[1] * (y - 0.15), -a - f.dir * Math.PI / 2, k); }
      }
      burst = burst.filter((b) => (b.t += dt) < UP); burst.forEach((b) => { if (b.t < 0) return; const q = b.t / UP, d = b.v * b.t * (0.5 + 0.5 * Math.min(1, b.t)); out(b.x + b.dx * d + Math.sin(b.t * 3 + b.k * 9) * 0.05, 0.5 + 1.25 * (1 - (1 - q) ** 2.4), b.z + b.dz * d, Math.atan2(-b.dz, b.dx), Math.min(1, b.t * 5) * Math.min(1, (1 - q) * 3)); });
      return began;
    },
  };
  return api;
}

/** Chimney smoke: at most three towns at a time, each for a while, then the next. How thick the smoke of town i of n is at time t. */
export function smoking(t, i, n) { if (n <= 3) return 1; const q = t / 14, k = Math.floor(q), p = q - k; if ((((i - k * 3) % n) + n) % n > 2) return 0; return clamp(p / 0.12, 0, 1) * clamp((1 - p) / 0.12, 0, 1); }

/** The part of its way a wagon may use: up to the robber's tile. shut[i]: leg i of the way lies on that tile. */
const END = 0.3; // inside the town at either end
export function openPart(w) {
  const parts = []; let a = null; w.shut.forEach((s, i) => { if (!s && a == null) a = i; if (a != null && (s || i === w.shut.length - 1)) { const b = s ? i : i + 1; parts.push([a ? w.cum[a] + 0.12 : END, b < w.shut.length ? w.cum[b] - 0.12 : w.L - END]); a = null; } });
  const l = parts.filter(([p, q]) => q - p > 0.12), far = ([p, q]) => (w.d < p ? p - w.d : w.d > q ? w.d - q : 0); if (!l.length) { const e = w.d < w.L / 2 ? END : w.L - END; return [e, e]; /* nowhere to go: into the nearest town */ } return l.sort((p, q) => far(p) - far(q))[0];
}
/** Drives a wagon to the town ahead (true: it is there), or first a start, a stop and a quick way back when the robber is ahead. */
export function drive(w, dt) {
  if (dt <= 0) return; w.jolt = Math.max(0, (w.jolt || 0) - dt); w.turn = Math.max(0, (w.turn || 0) - dt / 0.45); if (w.jolt > 0) return; if (w.flip) { w.flip = false; w.dir *= -1; w.turn = 1; }
  const out = w.d < w.lo - 1e-6 ? 1 : w.d > w.hi + 1e-6 ? -1 : 0; w.rush = Math.max(0, (w.rush || 0) - dt); const swap = (dir) => { if (w.dir !== dir) { w.dir = dir; if (w.d > 0.46 && w.d < w.L - 0.46) w.turn = 1; } };
  if (w.hi - w.lo < 0.01 && !out) { w.d = w.lo; return true; } if (out) swap(out); const v = (w.rush > 0 || out ? 0.36 : 0.15) * dt; w.d += w.dir * v; w.roll += v; if (out) { if ((w.d - (out > 0 ? w.lo : w.hi)) * out > 0) w.d = out > 0 ? w.lo : w.hi; return; } if (w.d >= w.hi && w.dir > 0) { w.d = w.hi; if (w.hi > w.L - END - 1e-6) return true; swap(-1); } else if (w.d <= w.lo && w.dir < 0) { w.d = w.lo; if (w.lo < END + 1e-6) return true; swap(1); }
  return false;
}
/** The robber came: is this wagon in its way (on its tile, or heading for it)? */
export function scare(w) { if (!w.on) return; const on = w.d < w.lo - 1e-6 || w.d > w.hi + 1e-6, near = w.dir > 0 ? w.hi < w.L - 0.31 && w.hi - w.d < 1.3 : w.lo > 0.31 && w.d - w.lo < 1.3; if (!on && !near) return; w.jolt = 0.75; w.rush = 3; w.flip = !on; }
/** The board changed: a wagon on the road goes on from where it is, also when its way is now part of a longer one; if its road is gone, so is the wagon. */
export function carry(o, w) {
  Object.assign(w, { on: false, d: END, dir: 1, roll: o?.roll || 0, last: o?.last ?? -1 }); if (!o?.on) return w; const point = (q, d) => { let i = 0; while (i < q.cum.length - 2 && q.cum[i + 1] < d) i += 1; const t = (d - q.cum[i]) / (q.cum[i + 1] - q.cum[i]), A = q.pts[i], C = q.pts[i + 1]; return [A[0] + (C[0] - A[0]) * t, A[1] + (C[1] - A[1]) * t]; };
  const p = point(o, o.d), n = point(o, Math.min(o.L, o.d + 0.05)); let best = 0.03, at = null; for (let d = 0; d <= w.L; d += 0.02) { const q = point(w, d), l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < best) { best = l; at = d; } } if (at == null) return w;
  if (o.L === w.L && best < 0.011) at = Math.abs(at - o.d) < 0.03 ? o.d : at; const m = point(w, Math.min(w.L, at + 0.05)), q = point(w, at), same = (n[0] - p[0]) * (m[0] - q[0]) + (n[1] - p[1]) * (m[1] - q[1]) >= 0; return Object.assign(w, { on: true, d: at, dir: same ? o.dir : -o.dir, face: o.face == null ? undefined : same ? o.face : -o.face, _trip: o._trip, _load: o._load /* w94 the train keeps looking the same way */, jolt: o.jolt, turn: o.turn, rush: o.rush, flip: o.flip });
}
/** Who drives when, as on the flat board: one wagon on the whole board (cap 2 on a big one), from town to town, then some quiet seconds and the next player's. */
export function makeTrips() {
  const R = rng(4242); let wait = 2 + R() * 2, n = 0; const rest = () => 4 + R() * 4;
  return {
    clear() { wait = 2 + R() * 2; n = 0; },
    /** True when one sets off. */
    step(dt, walks, cap, free = true) {
      if (dt <= 0) return false; walks.forEach((w) => { if (w.on && drive(w, dt)) { w.on = false; wait = rest(); } }); wait -= dt; const out = walks.filter((w) => w.on); if (wait > 0 || !free || out.length >= cap) return false;
      const can = walks.filter((w) => !w.on && w.hi - w.lo > 0.5 && (w.lo < END + 1e-6 || w.hi > w.L - END - 1e-6) && !out.some((o) => o.pts.some((p) => w.pts.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.1)))).sort((a, b) => a.last - b.last); if (!can.length) return false;
      const w = can[0], a = w.lo < END + 1e-6, b = w.hi > w.L - END - 1e-6, fwd = a && b ? n % 2 === 0 : a; n += 1; Object.assign(w, { on: true, last: n, d: fwd ? w.lo : w.hi, dir: fwd ? 1 : -1, jolt: 0, turn: 0, rush: 0, flip: false }); wait = rest(); return true;
    },
  };
}
