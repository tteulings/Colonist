// w91 3D board, the WORLD look: the shape of the land. One height map for the whole island: every tile rises out of low ground along its sides, so that roads,
// places and the spots you tap keep the height they always had, while the middle of a tile is a real mountain, wood, field or pit. Also where every tree stands.
import { clamp, smooth, inHexN, S3, TOP, isLand } from "./terrain.js";
import { rng, M } from "./geo.js";
import { around } from "./world-mist.js";

export const KINDS = { sea: 0, wood: 1, sheep: 2, wheat: 3, brick: 4, ore: 5, desert: 6, gold: 7, lake: 8, fog: 9 };
export const kindOf = (h) => KINDS[h.lake ? "lake" : h.resource] ?? 6;
const hash = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), p = hash(i, j), q = hash(i + 1, j), u = hash(i, j + 1), v = hash(i + 1, j + 1); return p + (q - p) * s + (u - p + (p - q - u + v) * s) * t; }
export const fbm = (x, y, n = 4) => { let a = 0.5, s = 0, w = 0; for (let i = 0; i < n; i += 1) { s += a * noise(x, y); w += a; a *= 0.5; const t = x * 1.6 + y * 1.2 + 11.3; y = y * 1.6 - x * 1.2 + 7.1; x = t; } return s / w; };
/** Sharp crests with worn flanks: each finer ridge is only cut into the parts that already stand high. */
const ridged = (x, y, n = 5) => { let a = 0.55, s = 0, w = 1; for (let i = 0; i < n; i += 1) { let r = 1 - Math.abs(noise(x, y) * 2 - 1); r *= r; s += a * r * w; w = clamp(r * 1.7, 0, 1); a *= 0.48; const t = x * 1.65 + y * 1.25 + 5.7; y = y * 1.65 - x * 1.25 + 3.3; x = t; } return s; };

/** The lattice the tiles lie on: from a point to the tile it is in. */
export function lattice(hexes) {
  const o = hexes[0], cell = new Map(), key = (q, r) => q * 512 + r, axial = (x, z) => { const r = z / 1.5, q = x / S3 - r / 2; let a = Math.round(q), b = Math.round(r); const c = Math.round(-q - r), da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c + q + r); if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c; return [a, b]; };
  hexes.forEach((h) => { const [q, r] = axial(h.x - o.x, h.z - o.z); cell.set(key(q, r), h); h.q_ = q; h.r_ = r; });
  return { ox: o.x, oz: o.z, at: (x, z) => { const [q, r] = axial(x - o.x, z - o.z); return cell.get(key(q, r)); } };
}

/** Where the rules have sea there is water you see: the ways a ship can take, as segments [x0, z0, x1, z1, how wide]. Along every side between two sea tiles, from the one tile to the other across it, and beside every coast where a ship may lie. Beyond the edge of the map it is sea too. None on a map without sea tiles. */
export function lanes(B) {
  const out = [], port = new Set((B.ports || []).map((p) => p.edgeId)); if (!B.edges || !B.hexes.some((h) => h.resource === "sea")) return out;
  const sea = new Map(), key = (x, z) => `${Math.round(x * 4)},${Math.round(z * 4)}`, dry = new Set(), six = [0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * Math.PI / 3) * S3, Math.sin(i * Math.PI / 3) * S3]); B.hexes.forEach((h) => (h.resource === "sea" ? sea.set(key(h.x, h.z), h) : dry.add(key(h.x, h.z))));
  for (let k = 0; k < 2; k += 1) [...(k ? sea.values() : B.hexes)].forEach((h) => six.forEach(([a, b]) => { const q = key(h.x + a, h.z + b); if (!sea.has(q) && !dry.has(q)) sea.set(q, { x: h.x + a, z: h.z + b, far: true }); }));
  sea.forEach((h) => six.forEach(([a, b], i) => { if (i > 2) return; const q = sea.get(key(h.x + a, h.z + b)); if (!q) return;
    const mx = h.x + a / 2, mz = h.z + b / 2, ux = -b / S3 / 2, uz = a / S3 / 2, end = (s) => (dry.has(key(mx + ux * 3 * s, mz + uz * 3 * s)) ? 0.1 : 1) * s, p = end(-1), r = end(1); if ((h.far || q.far) && (p !== -0.1 || r !== 0.1)) return; /* beyond the map the coast is free, unless two shores meet there */ out.push([h.x, h.z, q.x, q.z]); // across the side they share, and along it, but not up to a corner of the land
    out.push([mx + ux * p, mz + uz * p, mx + ux * r, mz + uz * r]); }));
  sea.forEach((h) => { if (!h.far) return; const l = six.map(([a, b]) => dry.has(key(h.x + a, h.z + b))); if (l.filter((v, i) => v && !l[(i + 1) % 6]).length < 2) return; let u = 0, v = 0; six.forEach(([a, b], i) => { if (l[i]) { u -= a; v -= b; } }); const s = Math.hypot(u, v); if (s < 0.1) { const i = l.indexOf(true); u = -six[i][1]; v = six[i][0]; } const k = 1.9 / Math.hypot(u, v); out.push([h.x, h.z, h.x + u * k, h.z + v * k, 1.4]); if (s < 0.1) out.push([h.x, h.z, h.x - u * k, h.z - v * k, 1.4]); }); // two shores on one tile beyond the map: open water out to the sea
  B.edges.forEach((e) => {
    const w = e.hexIds.map((i) => B.hexes[i]).filter((h) => h.resource === "sea"); if (w.length !== 1 || e.hexIds.length < 2) return;
    const [A, C] = e.nodes.map((i) => B.nodes[i]), mx = (A.x + C.x) / 2, mz = (A.z + C.z) / 2, l = Math.hypot(w[0].x - mx, w[0].z - mz), o = berth(port.has(e.id)) / l, k = 0.24, x = mx + (w[0].x - mx) * o, z = mz + (w[0].z - mz) * o; out.push([x - (C.x - A.x) * k, z - (C.z - A.z) * k, x + (C.x - A.x) * k, z + (C.z - A.z) * k, 0.72]);
  }); return out;
}
/** How far from its side of a coast tile a ship lies: near enough to see which side it is; closer still between the two jetties of a harbour. */
export const berth = (harbour) => (harbour ? 0.27 : 0.38);

/** The land in one go. */
export function makeLand(...a) { const j = landJob(...a); let r = j.next(); while (!r.done) r = j.next(); return r.value; }
/** The same in small pieces (a generator that stops after every row), so that the game goes on meanwhile. was, near: an earlier land of this board, of which only the tiles in `near` changed. */
export function* landJob(B, home, R, N, was = null, near = null) {
  const hs = Math.sin(home.yaw), hc = Math.cos(home.yaw), L = lattice(B.hexes), covered = (h) => h.resource === "fog" /* what lies there nobody knows */, dry = B.hexes.filter((h) => h.resource !== "sea" && !covered(h)), pitOf = (h) => { const a = [235, 180, 120, 60, 345, 290][h.id % 6] * Math.PI / 180; return [Math.cos(a) * 0.3, Math.sin(a) * 0.3]; };
  const corner = (x, z) => { let d = 9; for (let i = 0; i < 6; i += 1) { const a = (60 * i - 30) * Math.PI / 180; d = Math.min(d, Math.hypot(x - Math.cos(a), z - Math.sin(a))); } return d; };
  /** The land inside a tile (local x, z), above the low ground. */
  function relief(h, x, z) {
    const X = h.x + x, Z = h.z + z, e = 1 - inHexN(x, z), w = noise(X * 2.3 + 40, Z * 2.3) - 0.5, c = smooth(0.38, 0.66, corner(x, z) + w * 0.08), f = smooth(0.1, 0.44, e + w * 0.1) * c, hx = X + (noise(X * 1.2 + 5, Z * 1.2) - 0.5) * 0.9, hz = Z + (noise(X * 1.2 + 25, Z * 1.2 + 9) - 0.5) * 0.9, g = smooth(0.08, 0.62, e + w * 0.22) * c, n = (fbm(hx * 1.15 + 9, hz * 1.9 + 3, 4) - 0.5) * 1.35;
    switch (kindOf(h)) {
      case 5: { const wx = (fbm(X * 2.1, Z * 2.1, 3) - 0.5) * 0.7, wz = (fbm(X * 2.1 + 31, Z * 2.1 + 17, 3) - 0.5) * 0.7, back = smooth(-0.75, 0.55, -(x * hs + z * hc)), m = ridged((X + wx) * 1.7 + h.id * 0.37, (Z + wz) * 1.7 + 5, 6), f1 = smooth(0.04, 0.42, e + w * 0.14) * c, a = x * hc - z * hs, b = -(x * hs + z * hc), top = 0.27 + 0.16 * Math.sin(a * 3.1 + h.id) + wx * 0.25 /* one ridge that winds along the far side of the tile, behind the number, with spurs toward you */,
        spine = Math.max(0, 1 - Math.abs(b - top) / (b > top ? 0.40 : 0.56)); let y = 0.30 * Math.pow(spine, 1.2);
        for (let i = 0; i < 4; i += 1) { const u = [-0.5, -0.16, 0.2, 0.52][i] + (hash(h.id, i) - 0.5) * 0.12, t = [0.44, 0.8, 0.62, 0.4][(i + h.id) % 2 ? i : 3 - i] * (0.9 + 0.2 * hash(i, h.id)), da = a - u, db = b - top - (hash(i + 9, h.id) - 0.5) * 0.12, l = Math.hypot(da, db) + 1e-4, an = Math.atan2(db, da), rib = 1 + 0.16 * Math.sin(an * 3 + i * 2 + h.id) + 0.09 * Math.sin(an * 7 + l * 9 + i); y = Math.max(y, t * Math.pow(Math.max(0, 1 - l * rib / (0.24 + 0.36 * t)), 1.12)); } // three or four peaks on the ridge
        return f1 * (0.04 + y * (0.74 + 0.5 * m) + m * 0.10 * (0.3 + 0.7 * spine)); }
      case 1: return g * Math.max(0.01, 0.075 + 0.32 * n);
      case 2: return g * Math.max(0.01, 0.065 + 0.27 * n);
      case 3: return g * Math.max(0.01, 0.055 + 0.23 * n);
      case 4: { const [px, pz] = pitOf(h), r = Math.hypot((x - px) * 0.88, z - pz) + w * 0.09, q = clamp(1 - r / 0.43, 0, 1), k = q * 5, st = (Math.floor(k) + smooth(0.62, 1, k - Math.floor(k))) / 5; return f * (0.07 + 0.2 * (n + 0.32)) * (1 - smooth(0, 0.16, q)) + 0.055 * Math.exp(-((r - 0.45) ** 2) / 0.004) * f - 0.24 * st * smooth(0.1, 0.24, e) * c; }
      case 6: { const u = X * 0.75 + Z * 1.5 + 0.9 * (fbm(X * 1.1, Z * 1.1, 3) - 0.5), k = u * 2.1 - Math.floor(u * 2.1), d = k < 0.72 ? smooth(0, 0.72, k) : 1 - smooth(0.72, 1, k); return f * (0.03 + 0.15 * d * (0.45 + noise(X * 1.3 + 3, Z * 1.3)) ); }
      case 7: { const m = ridged(X * 1.5 + h.id * 0.41, Z * 1.5 + 9, 5), back = smooth(-0.5, 0.7, -(x * hs + z * hc)); return f * (0.03 + (0.10 + 0.22 * back) * m); } // low dark crags, higher at the far side
      case 8: return -0.21 * smooth(0.14, 0.4, e + w * 0.12);
      case 9: return 0.03 * f;
      default: return 0;
    }
  }
  /** Distance to a tile of size 1 (0 inside). */
  const outside = (x, z) => { let d = 9; if (inHexN(x, z) <= 1) return 0; for (let i = 0; i < 6; i += 1) { const a = (60 * i - 30) * Math.PI / 180, ax = Math.cos(a), az = Math.sin(a), bx = Math.cos(a + Math.PI / 3), bz = Math.sin(a + Math.PI / 3), t = clamp((x - ax) * (bx - ax) + (z - az) * (bz - az), 0, 1); d = Math.min(d, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t)); } return d; };
  // The coast forgets the hexes: how much land lies round a point (a soft mask of the tiles) decides where the shore runs, with a small bay at every harbour.
  const SIG = 0.8, C = 130, CS = 2 * R / (C - 1), soft = was && !B.mist ? was.soft : (() => {
    let a = new Float32Array(C * C); for (let j = 0; j < C; j += 1) for (let i = 0; i < C; i += 1) { const h = L.at(i * CS - R, j * CS - R); a[j * C + i] = h && h.resource !== "sea" && !covered(h) ? 1 : 0; }
    const r = Math.ceil(2.6 * SIG / CS), w = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-(((k - r) * CS) ** 2) / (2 * SIG * SIG))), t = w.reduce((p, q) => p + q);
    [1, C].forEach((st) => { const o = new Float32Array(C * C); for (let j = 0; j < C; j += 1) for (let i = 0; i < C; i += 1) { let v = 0; const at_ = st === 1 ? i : j; for (let k = -r; k <= r; k += 1) if (at_ + k >= 0 && at_ + k < C) v += w[k + r] * a[j * C + i + k * st]; o[j * C + i] = v / t; } a = o; }); return a; })();
  const shape = (x, z) => { const u = clamp((x + R) / CS, 0, C - 1.001), v = clamp((z + R) / CS, 0, C - 1.001), i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, k = j * C + i; return (soft[k] * (1 - p) + soft[k + 1] * p) * (1 - q) + (soft[k + C] * (1 - p) + soft[k + C + 1] * p) * q; };
  const heads = (B.ports || []).map((p) => { const e = B.edges?.[p.edgeId]; if (!e) return null; const [A, Q] = e.nodes.map((n) => B.nodes[n]), h = B.hexes[e.hexIds.find((n) => isLand(B.hexes[n])) ?? e.hexIds[0]], mx = (A.x + Q.x) / 2, mz = (A.z + Q.z) / 2, l = Math.hypot(mx - h.x, mz - h.z) || 1; return { x: mx + (mx - h.x) / l * 0.72, z: mz + (mz - h.z) / l * 0.72 }; }).filter(Boolean);
  /** How far a point lies outside the island, and the tile it lies nearest to. */
  function shore(x, z) {
    let d = 9, near = null; for (const h of dry) { const q = Math.hypot(x - h.x, z - h.z) - 0.93; if (q < d) d = q; } if (d > 1.8) return [d, null]; /* open sea: near enough */ d = 9; for (const h of dry) { const dx = x - h.x, dz = z - h.z; if (Math.hypot(dx, dz) - 1 >= d + 0.9) continue; const e = outside(dx, dz); if (e < d) { d = e; near = h; } } if (d <= 0) return [d, near]; const g = shape(x, z), e = g > 0.004 ? SIG * 0.6 * Math.log((1 - g) / g) : 9; let c = Math.max(d - 0.75, Math.min(d + 0.02 + 0.5 * smooth(0.30, 0.52, d) /* firm ground under a town on the coast, beyond it the soft line */, e)); for (const p of heads) { const q = (x - p.x) ** 2 + (z - p.z) ** 2; if (q < 0.9) c += 0.62 * Math.exp(-q / 0.16); } return [Math.max(0.001, c), near, d];
  }
  const ways = lanes(B), narrow = ways.length > 0 || !!B.mist /* the whole game the same coast */, KEEP = 0.55, row = new Map(); ways.forEach((s) => { for (let j = Math.floor(Math.min(s[1], s[3]) - KEEP); j <= Math.max(s[1], s[3]) + KEEP; j += 1) for (let i = Math.floor(Math.min(s[0], s[2]) - KEEP); i <= Math.max(s[0], s[2]) + KEEP; i += 1) { const k = i * 1000 + j; if (!row.has(k)) row.set(k, []); row.get(k).push(s); } });
  /** Distance to the nearest way of a ship; 9: far. */
  const lane = (x, z) => { let d = 9; for (const [a, b, c, e, w = 1] of row.get(Math.floor(x) * 1000 + Math.floor(z)) || []) { const u = c - a, v = e - b, t = clamp(((x - a) * u + (z - b) * v) / (u * u + v * v || 1), 0, 1); d = Math.min(d, Math.hypot(x - a - u * t, z - b - v * t) / w); } return d; };
  const isle = new Map(); if (ways.length) dry.forEach((h, k) => { if (isle.has(h)) return; const todo = [h]; isle.set(h, k); while (todo.length) { const p = todo.pop(); dry.forEach((q) => { if (!isle.has(q) && Math.hypot(p.x - q.x, p.z - q.z) < 1.9) { isle.set(q, k); todo.push(q); } }); } });
  /** Distance to the nearest tile of another island than `near`. */
  const beyond = (x, z, near) => { let d = 9; for (const h of dry) { if (isle.get(h) === isle.get(near)) continue; const u = x - h.x, v = z - h.z; if (Math.hypot(u, v) - 1 < Math.min(d, 1.8)) d = Math.min(d, outside(u, v)); } return d; };
  const seas = ways.length ? B.hexes.filter((h) => h.resource === "sea") : [], openSea = (x, z) => { let d = 9; for (const h of seas) { const u = x - h.x, v = z - h.z, q = u * u + v * v; if (q < d) d = q; } return Math.sqrt(d); }; // how far from the nearest sea tile
  // Under the mist: beside land in sight the low ground goes on, beside water in sight the water does, and further in there is nothing but the bottom of the sea, under a mist that lets nothing through.
  const wet = B.mist ? [...B.hexes.filter((h) => h.resource === "sea"), ...around(B.hexes)] : [], dist = (l, x, z) => { let d = 9; for (const h of l) { const u = x - h.x, v = z - h.z; if (Math.hypot(u, v) - 1 < Math.min(d, 1.8)) d = Math.min(d, outside(u, v)); } return d; };
  const under = (x, z) => { const a = Math.min(2, dist(dry, x, z)), b = Math.min(2, dist(wet, x, z)); off = a; const w = smooth(0, 1, 0.5 + (b - a) * 2.2); return -0.35 + (TOP + 0.35 - 0.5 * smooth(0.30, 0.95, a)) * w; };
  let off = 0; // of the last point outside: how far out it was
  function height(x, z) {
    off = 0;
    const h = L.at(x, z); if (h && covered(h)) return under(x, z); if (h && h.resource !== "sea") return TOP + relief(h, x - h.x, z - h.z);
    const [d, near, true_ = 9] = shore(x, z); off = d; if (d > 3) return -0.75; const k = near ? kindOf(near) : 0, n = fbm(x * 1.1 + 60, z * 1.1, 4) - 0.5, rock = smooth(0.44, 0.6, noise(x * 0.62 + 7, z * 0.62 + 20) + (k === 5 ? 0.2 : k === 4 ? 0.08 : k === 1 ? 0.05 : -0.08)), end = Math.max(0.56, 0.70 + 0.8 * n + 0.8 * (noise(x * 0.62 + 90, z * 0.62) - 0.5) + 0.16 * (noise(x * 3.1, z * 3.1 + 50) - 0.5) - 0.05 * rock), t0 = Math.max(0.40, rock * (end - 0.10), end - 0.24), y = (TOP + 0.075 * rock * smooth(0.36, 0.5, d)) * (1 - smooth(t0, Math.max(end + 0.03, t0 + 0.1), d)), low = d - end;
    let bed = 9; if (narrow) { // a sea map: a narrow coast that cuts the corners, a slope of sand or a rocky edge, and under every ship deep water. Where no ship can come it is as free as on the Island
      const g = clamp(shape(x, z), 0.001, 0.999), c = Math.max(true_ - 0.24, Math.min(true_ + 0.04, SIG * 0.6 * Math.log((1 - g) / g) + 0.05)) + 0.16 * n + 0.09 * (noise(x * 2.3 + 9, z * 2.3 + 70) - 0.5), free = lane(x, z), wild = smooth(1.0, 1.7, openSea(x, z)); bed = TOP - (0.95 + 1.9 * rock) * Math.max(0, c - 0.13 - 0.10 * rock) + 1.4 * wild; if (free < 0.36) bed = Math.min(bed, -0.40 + 0.62 * smooth(0.07, 0.35, free + 0.05 * n)); const gap = near ? beyond(x, z, near) - true_ : 9; if (gap < 0.5) bed = Math.min(bed, -0.40 + 0.62 * smooth(0.06, 0.48, gap)); /* halfway to another island it is deep, on the map and beyond it */ bed = Math.max(-0.75, bed); }
    return Math.min(bed, y + (d > 0.3 ? 0.05 * rock * (noise(x * 13, z * 13) - 0.45) * smooth(0.4, 0.5, d) * smooth(0.95, 0.7, d) : 0) - (low > 0 ? 0.035 * smooth(0, 0.12, low) + 0.09 * smooth(0.05, 0.6, low) + 0.62 * smooth(0.12, 1.1, low) : 0));
  }
  const H = new Float32Array(N * N), D = new Float32Array(N * N), S = 2 * R / (N - 1); if (was) { H.set(was.H); D.set(was.D); }
  for (let j = 0; j < N; j += 1) { const z = j * S - R, row = was && near.filter((h) => Math.abs(h.z - z) < 1.05); if (row && !row.length) continue; for (let i = 0; i < N; i += 1) { const x = i * S - R; if (row && !row.some((h) => Math.abs(h.x - x) < 0.95)) continue; H[j * N + i] = height(x, z); D[j * N + i] = narrow ? off * 1.7 : off; /* a narrow coast has its beach sooner */ } yield; }
  if (narrow && (!was || B.mist)) { // what does not hang on to a tile is no island: down with it
    const held = new Uint8Array(N * N), todo = []; dry.forEach((h) => { const k = Math.round((h.z + R) / S) * N + Math.round((h.x + R) / S); held[k] = 1; todo.push(k); });
    while (todo.length) { const k = todo.pop(), i = k % N; for (const q of [i ? k - 1 : -1, i < N - 1 ? k + 1 : -1, k - N, k + N]) if (q >= 0 && q < N * N && !held[q] && (H[q] > -0.13 || D[q] === 0)) { held[q] = 1; todo.push(q); } }
    yield; for (let k = 0; k < N * N; k += 1) if (!held[k] && H[k] > -0.24) H[k] = -0.24;
  }
  const at = (x, z) => { const u = clamp((x + R) / S, 0, N - 1.001), v = clamp((z + R) / S, 0, N - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b; };
  return { sea: narrow, H, D, N, R, S, soft, at, lattice: L, pitOf, corner, slope: (x, z) => Math.hypot(at(x + 0.03, z) - at(x - 0.03, z), at(x, z + 0.03) - at(x, z - 0.03)) / 0.06 };
}

/** What stands on a tile: trees, hedges, bales and boulders, each { x, z (on the board), a, s, k (0..1), t (shade) }. ok(x, z, r): is there room? */
export function plant(land, h, ok, lean) {
  const rnd = rng(h.id * 977 + 5), out = { pine: [], leaf: [], bush: [], rock: [], bale: [], gold: [] }, kind = kindOf(h), put = (l, x, z, s, t = 1) => out[l].push({ h: h.id, m: M(h.x + x, land.at(h.x + x, h.z + z) - 0.006, h.z + z, rnd() * 6.283, [s, s * (0.86 + rnd() * 0.3), s]), t: t * (0.84 + rnd() * 0.3) });
  const spread = (step, f) => { const n = Math.ceil(1 / step); for (let j = -n; j <= n; j += 1) for (let i = -n; i <= n; i += 1) { const x = (i + (j % 2 ? 0.5 : 0) + (rnd() - 0.5) * 0.8) * step, z = (j + (rnd() - 0.5) * 0.8) * step * 0.87, e = 1 - inHexN(x, z); if (e > 0) f(x, z, e, rnd()); } }, q = lean ? 1.3 : 1;
  if (kind === 1) spread(0.098 * q, (x, z, e, k) => { const n = noise((h.x + x) * 2.1 + 5, (h.z + z) * 2.1), g = noise((h.x + x) * 3.4 + 70, (h.z + z) * 3.4); if (e < 0.115 + 0.08 * n || g > 0.86 || !ok(x, z, 0.03)) return; const s = smooth(0.06, 0.2, e) * 0.35 + 0.72 + k * 0.38; put(n + (k - 0.5) * 0.5 > 0.5 ? "leaf" : "pine", x, z, s); });
  if (kind === 5) spread(0.105 * q, (x, z, e, k) => { const y = land.at(h.x + x, h.z + z) - TOP, n = noise((h.x + x) * 2.6, (h.z + z) * 2.6 + 9); if (e < 0.13 || y > 0.16 + n * 0.12 || land.slope(h.x + x, h.z + z) > 0.95 || n < 0.42 || !ok(x, z, 0.03)) return; put(k > 0.86 ? "rock" : "pine", x, z, k > 0.86 ? 0.3 + k * 0.5 : 0.6 + k * 0.35, 0.92); });
  // fields and meadows: hedges on the lines between the parcels (the same lines the ground is painted with, see parcel()), and a tree here and there
  if (kind === 2 || kind === 3) { spread(0.052 * q, (x, z, e, k) => { const p = parcel(h, x, z); if (e < 0.12 || p.d > 0.02 || p.d < -1 || !ok(x, z, 0.02) || noise((h.x + x) * 5, (h.z + z) * 5) > 0.72) return; put(k > (kind === 2 ? 0.86 : 0.95) ? "leaf" : "bush", x, z, k > 0.86 ? 0.62 + k * 0.3 : 0.8 + k * 0.5); }); spread(0.19, (x, z, e, k) => { if (e < 0.13 || !ok(x, z, 0.05)) return; const p = parcel(h, x, z); if (kind === 3 ? p.c === 1 && k < 0.8 : false) put("bale", x, z, 0.9); else if (kind === 2 && k > 0.88) put("leaf", x, z, 0.85 + rnd() * 0.4); }); }
  if (kind === 4) spread(0.13 * q, (x, z, e, k) => { const [px, pz] = land.pitOf(h); if (e < 0.13 || Math.hypot(x - px, z - pz) < 0.56 || k > 0.5 || !ok(x, z, 0.03)) return; put(k > 0.4 ? "rock" : k > 0.2 ? "bush" : "pine", x, z, 0.8 + k * 0.6); });
  if (kind === 6) spread(0.21, (x, z, e, k) => { if (e < 0.12 || k > 0.42 || !ok(x, z, 0.05)) return; put(k > 0.18 ? "rock" : "bush", x, z, 0.7 + k, 1.1); });
  if (kind === 7) { spread(0.33, (x, z, e, k) => { if (e < 0.2 || Math.hypot(x, z) < 0.38 || k > 0.8 || !ok(x, z, 0.09)) return; put("gold", x, z, 1.9 + k * 1.1, 0.92); }); spread(0.17 * q, (x, z, e, k) => { if (e < 0.12 || k > 0.24 || !ok(x, z, 0.03)) return; put("rock", x, z, 0.8 + k * 2); }); } // a few big lumps between the rocks, and nothing that grows
  if (kind === 8) spread(0.1 * q, (x, z, e, k) => { if (e < 0.09 || e > 0.22 || k > 0.5 || !ok(x, z, 0.03)) return; put(k > 0.3 ? "leaf" : "bush", x, z, 0.75 + k * 0.5); });
  return out;
}
/** The fields of a tile: cut by two long lines and a few cross ones. d: distance to the nearest line, c: which crop, a: the direction of the rows. The painter has the same function (PARCEL). */
export function parcel(h, x, z) {
  const an = (h.id % 5) * 0.63 + 0.3, u = x * Math.cos(an) + z * Math.sin(an) + 0.05 * Math.sin(z * 4 + h.id), v = z * Math.cos(an) - x * Math.sin(an) + 0.05 * Math.sin(x * 3.4 + h.id * 2), row = Math.floor((v + 0.95) / 0.44), dv = Math.abs(v + 0.95 - Math.round((v + 0.95) / 0.44) * 0.44), sh = ((row * 0.37 + h.id * 0.13) % 1) * 0.6, W = 0.62, cu = Math.floor((u + 2 + sh) / W), du = Math.abs(u + 2 + sh - Math.round((u + 2 + sh) / W) * W);
  return { d: Math.min(du, dv), c: Math.floor(hash(cu + h.id * 7, row + 3) * 4), a: an + (hash(cu * 3, row + h.id) > 0.5 ? Math.PI / 2 : 0) };
}
export { isLand };
