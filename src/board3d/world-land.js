// w91 3D board, the WORLD look: the shape of the land. One height map for the whole island: every tile rises out of low ground along its sides, so that roads,
// places and the spots you tap keep the height they always had, while the middle of a tile is a real mountain, wood, field or pit. Also where every tree stands.
import { clamp, smooth, inHexN, S3, TOP, isLand } from "./terrain.js";
import { rng, M } from "./geo.js";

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

export function makeLand(B, home, R, N) {
  const hs = Math.sin(home.yaw), hc = Math.cos(home.yaw), L = lattice(B.hexes), dry = B.hexes.filter((h) => h.resource !== "sea"), pitOf = (h) => { const a = [235, 180, 120, 60, 345, 290][h.id % 6] * Math.PI / 180; return [Math.cos(a) * 0.3, Math.sin(a) * 0.3]; };
  const corner = (x, z) => { let d = 9; for (let i = 0; i < 6; i += 1) { const a = (60 * i - 30) * Math.PI / 180; d = Math.min(d, Math.hypot(x - Math.cos(a), z - Math.sin(a))); } return d; };
  /** The land inside a tile (local x, z), above the low ground. */
  function relief(h, x, z) {
    const X = h.x + x, Z = h.z + z, e = 1 - inHexN(x, z), w = noise(X * 2.3 + 40, Z * 2.3) - 0.5, c = smooth(0.38, 0.66, corner(x, z) + w * 0.08), f = smooth(0.1, 0.44, e + w * 0.1) * c, n = fbm(X * 1.7 + 9, Z * 1.7 + 3, 4) - 0.5;
    switch (kindOf(h)) {
      case 5: { const wx = (fbm(X * 2.1, Z * 2.1, 3) - 0.5) * 0.7, wz = (fbm(X * 2.1 + 31, Z * 2.1 + 17, 3) - 0.5) * 0.7, back = smooth(-0.75, 0.55, -(x * hs + z * hc)), m = ridged((X + wx) * 1.55 + h.id * 0.37, (Z + wz) * 1.55 + 5, 6), f1 = smooth(0.05, 0.6, e + w * 0.16) * c, y = (0.42 + 0.95 * back) * m * (0.5 + 0.6 * f1); return f1 * (0.09 + (y < 0.62 ? y : 0.62 + (y - 0.62) * 0.5)); }
      case 1: return f * (0.05 + 0.2 * (n + 0.32));
      case 2: return f * (0.04 + 0.19 * (n + 0.34));
      case 3: return f * (0.03 + 0.15 * (n + 0.34));
      case 4: { const [px, pz] = pitOf(h), r = Math.hypot((x - px) * 0.88, z - pz) + w * 0.09, q = clamp(1 - r / 0.43, 0, 1), k = q * 5, st = (Math.floor(k) + smooth(0.62, 1, k - Math.floor(k))) / 5; return f * (0.07 + 0.2 * (n + 0.32)) * (1 - smooth(0, 0.16, q)) + 0.055 * Math.exp(-((r - 0.45) ** 2) / 0.004) * f - 0.24 * st * smooth(0.1, 0.24, e) * c; }
      case 6: { const u = X * 0.75 + Z * 1.5 + 0.9 * (fbm(X * 1.1, Z * 1.1, 3) - 0.5), k = u * 2.1 - Math.floor(u * 2.1), d = k < 0.72 ? smooth(0, 0.72, k) : 1 - smooth(0.72, 1, k); return f * (0.03 + 0.15 * d * (0.45 + noise(X * 1.3 + 3, Z * 1.3)) ); }
      case 7: { const s = Math.abs(z - 0.16 * Math.sin(x * 4 + h.id)); return f * (0.05 + 0.22 * (n + 0.35)) * smooth(0.04, 0.2, s) - 0.055 * smooth(0.09, 0.03, s) * smooth(0.1, 0.22, e); }
      case 8: return -0.21 * smooth(0.14, 0.4, e + w * 0.12);
      case 9: return 0.03 * f;
      default: return 0;
    }
  }
  /** Distance to a tile of size 1 (0 inside). */
  const outside = (x, z) => { let d = 9; if (inHexN(x, z) <= 1) return 0; for (let i = 0; i < 6; i += 1) { const a = (60 * i - 30) * Math.PI / 180, ax = Math.cos(a), az = Math.sin(a), bx = Math.cos(a + Math.PI / 3), bz = Math.sin(a + Math.PI / 3), t = clamp((x - ax) * (bx - ax) + (z - az) * (bz - az), 0, 1); d = Math.min(d, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t)); } return d; };
  /** How far a point lies outside the island, and the tile it lies nearest to. */
  function shore(x, z) {
    let d = 9, near = null; for (const h of dry) { const dx = x - h.x, dz = z - h.z; if (Math.hypot(dx, dz) - 1 >= d) continue; const e = outside(dx, dz); if (e < d) { d = e; near = h; } } return [d, near];
  }
  function height(x, z) {
    const h = L.at(x, z); if (h && h.resource !== "sea") return TOP + relief(h, x - h.x, z - h.z);
    const [d, near] = shore(x, z); if (d > 3) return -0.75; const k = near ? kindOf(near) : 0, n = fbm(x * 1.1 + 60, z * 1.1, 4) - 0.5, rock = smooth(0.44, 0.6, noise(x * 0.9 + 7, z * 0.9 + 20) + (k === 5 ? 0.26 : k === 4 ? 0.12 : k === 1 ? 0.04 : -0.14)), cape = near ? smooth(0.56, 0.36, corner(x - near.x, z - near.z)) : 0 /* a town on the coast stands on firm ground */, end = 0.47 + 0.52 * n + cape * 0.05, t0 = Math.max(0.09 + 0.25 * cape, rock * (end - 0.13)), y = TOP * (1 - smooth(t0, Math.max(end + 0.03, t0 + 0.1), d)), low = d - end;
    return y + (d > 0.3 ? 0.05 * rock * (noise(x * 13, z * 13) - 0.45) * smooth(0.3, 0.4, d) * smooth(0.75, 0.5, d) : 0) - (low > 0 ? 0.035 * smooth(0, 0.12, low) + 0.09 * smooth(0.05, 0.6, low) + 0.62 * smooth(0.2, 1.9, low) : 0);
  }
  const H = new Float32Array(N * N), D = new Float32Array(N * N), S = 2 * R / (N - 1); for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) { const x = i * S - R, z = j * S - R, h = L.at(x, z); H[j * N + i] = height(x, z); D[j * N + i] = h && h.resource !== "sea" ? 0 : shore(x, z)[0]; }
  const at = (x, z) => { const u = clamp((x + R) / S, 0, N - 1.001), v = clamp((z + R) / S, 0, N - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b; };
  return { H, D, N, R, S, at, lattice: L, pitOf, corner, slope: (x, z) => Math.hypot(at(x + 0.03, z) - at(x - 0.03, z), at(x, z + 0.03) - at(x, z - 0.03)) / 0.06 };
}

/** What stands on a tile: trees, hedges, bales and boulders, each { x, z (on the board), a, s, k (0..1), t (shade) }. ok(x, z, r): is there room? */
export function plant(land, h, ok, lean) {
  const rnd = rng(h.id * 977 + 5), out = { pine: [], leaf: [], bush: [], rock: [], bale: [] }, kind = kindOf(h), put = (l, x, z, s, t = 1) => out[l].push({ m: M(h.x + x, land.at(h.x + x, h.z + z) - 0.006, h.z + z, rnd() * 6.283, [s, s * (0.86 + rnd() * 0.3), s]), t: t * (0.84 + rnd() * 0.3) });
  const spread = (step, f) => { const n = Math.ceil(1 / step); for (let j = -n; j <= n; j += 1) for (let i = -n; i <= n; i += 1) { const x = (i + (j % 2 ? 0.5 : 0) + (rnd() - 0.5) * 0.8) * step, z = (j + (rnd() - 0.5) * 0.8) * step * 0.87, e = 1 - inHexN(x, z); if (e > 0) f(x, z, e, rnd()); } }, q = lean ? 1.3 : 1;
  if (kind === 1) spread(0.098 * q, (x, z, e, k) => { const n = noise((h.x + x) * 2.1 + 5, (h.z + z) * 2.1), g = noise((h.x + x) * 3.4 + 70, (h.z + z) * 3.4); if (e < 0.085 + 0.1 * n || g > 0.86 || !ok(x, z, 0.03)) return; const s = smooth(0.06, 0.2, e) * 0.35 + 0.72 + k * 0.38; put(n + (k - 0.5) * 0.5 > 0.5 ? "leaf" : "pine", x, z, s); });
  if (kind === 5) spread(0.105 * q, (x, z, e, k) => { const y = land.at(h.x + x, h.z + z) - TOP, n = noise((h.x + x) * 2.6, (h.z + z) * 2.6 + 9); if (e < 0.08 || y > 0.16 + n * 0.12 || land.slope(h.x + x, h.z + z) > 0.95 || n < 0.42 || !ok(x, z, 0.03)) return; put(k > 0.86 ? "rock" : "pine", x, z, k > 0.86 ? 0.7 + k : 0.6 + k * 0.35, 0.92); });
  // fields and meadows: hedges on the lines between the parcels (the same lines the ground is painted with, see parcel()), and a tree here and there
  if (kind === 2 || kind === 3) { spread(0.052 * q, (x, z, e, k) => { const p = parcel(h, x, z); if (e < 0.1 || p.d > 0.02 || p.d < -1 || !ok(x, z, 0.02) || noise((h.x + x) * 5, (h.z + z) * 5) > 0.72) return; put(k > (kind === 2 ? 0.86 : 0.95) ? "leaf" : "bush", x, z, k > 0.86 ? 0.62 + k * 0.3 : 0.8 + k * 0.5); }); spread(0.19, (x, z, e, k) => { if (e < 0.13 || !ok(x, z, 0.05)) return; const p = parcel(h, x, z); if (kind === 3 ? p.c === 1 && k < 0.8 : false) put("bale", x, z, 0.9); else if (kind === 2 && k > 0.88) put("leaf", x, z, 0.85 + rnd() * 0.4); }); }
  if (kind === 4) spread(0.13 * q, (x, z, e, k) => { const [px, pz] = land.pitOf(h); if (e < 0.09 || Math.hypot(x - px, z - pz) < 0.56 || k > 0.5 || !ok(x, z, 0.03)) return; put(k > 0.4 ? "rock" : k > 0.2 ? "bush" : "pine", x, z, 0.8 + k * 0.6); });
  if (kind === 6) spread(0.24, (x, z, e, k) => { if (e < 0.12 || k > 0.42 || !ok(x, z, 0.05)) return; put(k > 0.18 ? "rock" : "bush", x, z, 0.7 + k, 1.1); });
  if (kind === 7) spread(0.12 * q, (x, z, e, k) => { if (e < 0.1 || k > 0.4 || land.at(h.x + x, h.z + z) < TOP || !ok(x, z, 0.03)) return; put(k > 0.3 ? "rock" : "pine", x, z, 0.75 + k); });
  if (kind === 8) spread(0.1 * q, (x, z, e, k) => { if (e < 0.09 || e > 0.22 || k > 0.5 || !ok(x, z, 0.03)) return; put(k > 0.3 ? "leaf" : "bush", x, z, 0.75 + k * 0.5); });
  return out;
}
/** The fields of a tile: cut by two long lines and a few cross ones. d: distance to the nearest line, c: which crop, a: the direction of the rows. The painter has the same function (PARCEL). */
export function parcel(h, x, z) {
  const an = (h.id % 5) * 0.63 + 0.3, u = x * Math.cos(an) + z * Math.sin(an) + 0.05 * Math.sin(z * 4 + h.id), v = z * Math.cos(an) - x * Math.sin(an) + 0.05 * Math.sin(x * 3.4 + h.id * 2), row = Math.floor((v + 0.95) / 0.44), dv = Math.abs(v + 0.95 - Math.round((v + 0.95) / 0.44) * 0.44), sh = ((row * 0.37 + h.id * 0.13) % 1) * 0.6, W = 0.62, cu = Math.floor((u + 2 + sh) / W), du = Math.abs(u + 2 + sh - Math.round((u + 2 + sh) / W) * W);
  return { d: Math.min(du, dv), c: Math.floor(hash(cu + h.id * 7, row + 3) * 4), a: an + (hash(cu * 3, row + h.id) > 0.5 ? Math.PI / 2 : 0) };
}
export { isLand };
