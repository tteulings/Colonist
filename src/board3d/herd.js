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
    scatter() { list.forEach((q) => { q.wait = 0; q.fright = 1.6; if (!q.pen) { q.to = away(q, q.x + R() - 0.5, q.z + R() - 0.5); q.run = 2; } }); },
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

/** Birds: a flock over up to three forests; when the robber comes to a forest, or on a 7, they fly up. */
export function makeBirds() {
  const N = 5, UP = 3.6; let flocks = [], burst = [];
  const R = rng(777);
  return {
    get flocks() { return flocks; }, get burst() { return burst; },
    /** woods: the forests everyone can see, without the robber's. */
    set(woods) { const ids = new Set(woods.map((h) => h.id)); flocks = flocks.filter((f) => ids.has(f.h.id)); const rest = woods.filter((h) => !flocks.some((f) => f.h.id === h.id)).sort((a, b) => (a.id * 7) % 11 - (b.id * 7) % 11); while (flocks.length < Math.min(3, woods.length)) { const h = rest.shift(); flocks.push({ h, a: h.id * 1.3, dir: h.id % 2 ? 1 : -1, in: 0, up: 9 }); } },
    /** From the trees of tile h, away from (x, z). */
    fly(h, x, z) { for (let i = 0; i < 11; i += 1) { const a = R() * TAU, r = 0.25 + R() * 0.5, X = h.x + Math.cos(a) * r, Z = h.z + Math.sin(a) * r, d = Math.atan2(Z - z, X - x) + (R() - 0.5) * 0.9; burst.push({ x: X, z: Z, dx: Math.cos(d), dz: Math.sin(d), t: -R() * 0.35, v: 0.75 + R() * 0.5, k: R() }); } },
    startle() { flocks.forEach((f) => { f.up = 0; }); },
    clear() { burst = []; flocks = []; },
    /** out(x, y, z, yaw, size) for every bird now. */
    step(dt, out) {
      flocks.forEach((f) => { f.a += dt * f.dir * (f.up < 2.4 ? 1.5 : 0.62); f.in = Math.min(1, f.in + dt / 1.6); f.up += dt; const e = f.up < 2.4 ? Math.sin(f.up / 2.4 * Math.PI) : 0; for (let i = 0; i < N; i += 1) { const a = f.a - f.dir * (i * 0.52 + Math.sin(f.a * 0.7 + i) * 0.08), r = 0.44 + (i % 2) * 0.13 + Math.sin(f.a * 1.3 + i * 2) * 0.05 + e * 0.3; out(f.h.x + Math.cos(a) * r, 0.92 + (i % 3) * 0.07 + Math.sin(f.a * 2 + i) * 0.03 + e * 0.55, f.h.z + Math.sin(a) * r, -a - f.dir * Math.PI / 2, f.in); } });
      burst = burst.filter((b) => (b.t += dt) < UP); burst.forEach((b) => { if (b.t < 0) return; const q = b.t / UP, d = b.v * b.t * (0.5 + 0.5 * Math.min(1, b.t)); out(b.x + b.dx * d + Math.sin(b.t * 3 + b.k * 9) * 0.05, 0.5 + 1.25 * (1 - (1 - q) ** 2.4), b.z + b.dz * d, Math.atan2(-b.dz, b.dx), Math.min(1, b.t * 5) * Math.min(1, (1 - q) * 3)); });
    },
  };
}

/** The part of its way a wagon may use: up to the robber's tile. shut[i]: leg i of the way lies on that tile. */
export function openPart(w) {
  const END = 0.3, parts = []; let a = null; w.shut.forEach((s, i) => { if (!s && a == null) a = i; if (a != null && (s || i === w.shut.length - 1)) { const b = s ? i : i + 1; parts.push([a ? w.cum[a] + 0.12 : END, b < w.shut.length ? w.cum[b] - 0.12 : w.L - END]); a = null; } });
  const l = parts.filter(([p, q]) => q - p > 0.12), far = ([p, q]) => (w.d < p ? p - w.d : w.d > q ? w.d - q : 0); if (!l.length) { const e = w.d < w.L / 2 ? END : w.L - END; return [e, e]; /* nowhere to go: into the nearest town */ } return l.sort((p, q) => far(p) - far(q))[0];
}
/** Drives a wagon: there and back, or first a start, a stop and a quick way back when the robber is ahead. */
export function drive(w, dt) {
  if (dt <= 0) return; w.jolt = Math.max(0, (w.jolt || 0) - dt); w.turn = Math.max(0, (w.turn || 0) - dt / 0.45); if (w.jolt > 0) return; if (w.flip) { w.flip = false; w.dir *= -1; w.turn = 1; }
  const out = w.d < w.lo - 1e-6 ? 1 : w.d > w.hi + 1e-6 ? -1 : 0; w.rush = Math.max(0, (w.rush || 0) - dt); const swap = (dir) => { if (w.dir !== dir) { w.dir = dir; if (w.d > 0.46 && w.d < w.L - 0.46) w.turn = 1; } };
  if (w.hi - w.lo < 0.01 && !out) { w.d = w.lo; return; } if (out) swap(out); const v = (w.rush > 0 || out ? 0.36 : 0.15) * dt; w.d += w.dir * v; w.roll += v; if (out) { if ((w.d - (out > 0 ? w.lo : w.hi)) * out > 0) w.d = out > 0 ? w.lo : w.hi; return; } if (w.d > w.hi) { w.d = w.hi; swap(-1); } else if (w.d < w.lo) { w.d = w.lo; swap(1); }
}
/** The robber came: is this wagon in its way (on its tile, or heading for it)? */
export function scare(w) { const on = w.d < w.lo - 1e-6 || w.d > w.hi + 1e-6, near = w.dir > 0 ? w.hi < w.L - 0.31 && w.hi - w.d < 1.3 : w.lo > 0.31 && w.d - w.lo < 1.3; if (!on && !near) return; w.jolt = 0.75; w.rush = 3; w.flip = !on; }
