// w81 3D board: the land. One tile at a time: buildTile(h) gives frozen triangles (ground + everything that stands still on it) and the lists of what
// is instanced (trees, grain, sheep) or moves (mill sails, winding wheels). A tile depends only on itself, the places on its corners, the roads on its
// sides and the robber, so a move on the board rebuilds one to three tiles. Things that stand in the way of a town or a road are left out, the rest
// of the tile stays exactly where it was.
import { OctahedronGeometry } from "../vendor/three-board3d.js";
import { Batch, M, rng, col, mixc, box, cone, cyl, ico, gable, lathe, WINDOW, LAMP } from "./geo.js";
import { RADIUS } from "./places.js";
import { look3d, snowLine, groundSnow, decoratedFir, beachSnow, BEACH_SNOW } from "./season3d.js"; // w92 the seasonal look
import { treeSpot, placed } from "./tree-spot.js"; // w99 the tree stays inside its tile, as seen

export const TOP = 0.15, S3 = Math.sqrt(3), TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const inHexN = (x, z) => Math.max(Math.abs(x) / (S3 / 2), Math.abs(x * 0.5 + z * (S3 / 2)) / (S3 / 2), Math.abs(x * 0.5 - z * (S3 / 2)) / (S3 / 2)); // 0 centre, 1 side
export const isLand = (h) => h.resource !== "sea" && h.resource !== "fog" && !h.lake;
const P = {
  sand: "#E9D6A8", sand2: "#D3BA84", wood: ["#4F8F4C", "#3C7340", "#76B068"], sheep: ["#B0D272", "#93B95A", "#CDE698"], wheat: ["#E6BC58", "#CF9F40", "#F2D07E"],
  brick: ["#DC7650", "#BE5F3C", "#EC9A78"], ore: ["#93A2B4", "#76879C", "#B6C2D0"], desert: ["#EFD8A4", "#DCBF85", "#F6E7C2"], gold: ["#D9B45A", "#B98F3C", "#EFD28A"], lake: ["#5FB9C6", "#3F9DB0", "#8AD3DA"], fog: ["#C9D3D6", "#B4C0C5", "#E2E9EA"],
};
const CLIFF = "#2B3438";

/** world (optional, ./world.js): the land of another look; it gives the height and what grows on a tile, the works round the places stay. */
export function makeTerrain(B, home, world = null) {
  const SEASON = look3d(); placed.clear(); // w92 the seasonal look (read when the island is built)
  const HEX = B.hexes, NODE = B.nodes, EDGE = B.edges, K = HEX.length > 24 ? 9 : 12, RT = 0.955, hc = Math.cos(home.yaw), hs = Math.sin(home.yaw);
  const robbed = (h) => h.id === B.robber, corners = (h) => h.nodes.map((i) => NODE[i]), placesOn = (h) => corners(h).filter((n) => n.structure);
  const ROB = { x: 0.4, z: -0.12 };
  /** Which places work this tile in a big way: cities, at most two of them (a shared tile stays readable). */
  const bigOn = (h) => { const p = placesOn(h).filter((n) => n.structure === "city"); return new Set(p.slice(0, placesOn(h).length > 2 ? 1 : 2).map((n) => n.id)); };
  const key = (h) => [h.resource, h.lake ? 1 : 0, robbed(h) ? 1 : 0, corners(h).map((n) => (n.structure ? `${n.structure[0]}${n.owner}` : "")).join(), h.edges.map((e) => (EDGE[e].owner != null && !EDGE[e].ship ? 1 : 0)).join("")].join("|");

  // ── relief, local x, z ──
  const pit0 = (h) => { const a = [230, 170, 110, 50, 350, 290][h.id % 6] * Math.PI / 180; return { x: Math.cos(a) * 0.4, z: Math.sin(a) * 0.4, s: 1 }; };
  const workAt = (h, n, u, v) => { const dx = h.x - n.x, dz = h.z - n.z, L = Math.hypot(dx, dz); return [n.x + (dx * u - dz * v) / L - h.x, n.z + (dz * u + dx * v) / L - h.z]; };
  const pitsOf = (h) => {
    if (h.resource !== "brick") return []; if (h._pk === key(h)) return h._pits; const big = [...bigOn(h)].map((i) => { const [x, z] = workAt(h, NODE[i], 0.6, -0.12); return { x, z, s: 0.62 }; }), near = placesOn(h);
    const all = [0, 1, 2, 3, 4, 5].map((k) => pit0({ id: h.id + k })).find((p) => near.every((n) => Math.hypot(h.x + p.x - n.x, h.z + p.z - n.z) > 0.8)); h._pk = key(h); h._pits = [...(all ? [all] : []), ...big]; return h._pits;
  };
  function relief(h, x, z) {
    if (world) return world.land.at(h.x + x, h.z + z) - TOP;
    const e = 1 - inHexN(x, z); let c = 1; for (let i = 0; i < 6; i += 1) { const a = (60 * i - 30) * Math.PI / 180; c = Math.min(c, smooth(0.36, 0.66, Math.hypot(x - Math.cos(a), z - Math.sin(a)))); }
    const f = smooth(0.03, 0.4, e) * c, s = h.id * 1.7, n = Math.sin(x * 3.1 + s) * Math.cos(z * 2.7 - s) * 0.5 + Math.sin(x * 6.3 - z * 4.9 + s * 2) * 0.25;
    switch (h.lake ? "lake" : h.resource) {
      case "wood": case "sheep": return f * (0.06 + 0.07 * n);
      case "wheat": return f * (0.045 + 0.02 * n);
      case "desert": return f * (0.05 + 0.055 * Math.sin((x * 0.8 + z * 1.6) * 4.4 + Math.sin(x * 3 + s)));
      case "ore": return f * (0.08 + 0.05 * n);
      case "gold": return f * (0.06 + 0.05 * n) - 0.05 * smooth(0.12, 0.03, Math.abs(z - 0.14 * Math.sin(x * 4 + s))) * smooth(0.05, 0.2, e);
      case "lake": return -0.045 * smooth(0.05, 0.16, e);
      case "fog": return 0.03 + 0.05 * smooth(0, 0.2, e);
      case "brick": {
        let out = 0, pit = 0; pitsOf(h).forEach((p) => { const r = Math.hypot((x - p.x) / 1.15, z - p.z) / p.s; if (r < 0.27) pit = (r < 0.13 ? -0.125 : r < 0.2 ? -0.075 : -0.02) - 0.02; else out += 0.045 * p.s * Math.exp(-((r - 0.33) ** 2) / 0.004); });
        return f * (0.05 + 0.03 * n) + (pit || out);
      }
      default: return 0;
    }
  }
  const ground = (h, x, z) => TOP + relief(h, x, z);

  /** A mountain: a cone with ridges, darker bands and snow. */
  function peak(b, X0, Z0, r, H, i, id, dim, snow = 0.66) {
    snow = snowLine(snow); // w92 the seasonal look: more of the peak white
    const g = cone(r, H, 8, 7), a = g.attributes.position;
    for (let k = 0; k < a.count; k += 1) { const X = a.getX(k), Y = a.getY(k), Z = a.getZ(k), t = Math.atan2(Z, X), q = 1 + 0.2 * Math.sin(t * 3 + id + i * 2) * (Y > H * 0.45 ? 0.3 : 1) + 0.07 * Math.sin(Y * 25 + t * 5) + 0.07 * (k % 2 ? 1 : -1) * (Y < H * 0.42 ? 1 : 0) * (Math.floor((Y / H + 0.5) * 7.01) % 2 ? 1 : -0.4); a.setXYZ(k, X * q, Y, Z * q); }
    b.add(g, M(X0, TOP + H / 2 - 0.03, Z0, i * 1.1 + id), (X, Y, Z) => { const t = Y / H + 0.5; return dim(t > snow + 0.09 * Math.sin(Math.atan2(Z, X) * 3 + i) ? "#F7FAFC" : ["#76869A", "#8A9AAD", "#7D8DA0", "#98A7B8", "#8595A8", "#A8B5C4", "#93A2B4", "#B0BCC9", "#A3B1C0"][Math.min(8, Math.floor(t * 9))]); });
  }

  // w99 a map without a desert (living island): the tree stands on the beach of an outer tile, away from the jetties, the corners and the towns
  const COAST_TREE = (() => { if (!SEASON?.tree || world || HEX.some((h) => h.resource === "desert" && !h.lake)) return null; /* (the lake of the Lake map is a desert tile under water) */ const land = HEX.filter((h) => h.resource !== "sea" && h.resource !== "fog" && !h.lake), far = Math.max(...land.map((h) => Math.hypot(h.x, h.z)), 0);
    const jetty = (B.ports || []).flatMap((p) => (EDGE[p.edgeId]?.nodes || []).map((i) => NODE[i])).filter(Boolean);
    for (const h of land.filter((q) => Math.hypot(q.x, q.z) > far * 0.8).sort((a, b) => (a.x * hs + a.z * hc) - (b.x * hs + b.z * hc))) { const L = Math.hypot(h.x, h.z) || 1, ux = h.x / L, uz = h.z / L;
      const t = treeSpot(h, h.nodes.map((i) => NODE[i]), { sMax: 1.7, sMin: 1.1, hs, hc, avoid: [{ x: 0, z: 0, r: 0.26 }], ok: (x, z) => x * ux + z * uz > 0.15 /* the sea side */ && jetty.every((n) => Math.hypot(n.x - h.x - x, n.z - h.z - z) > 0.7) && placesOn(h).every((n) => Math.hypot(n.x - h.x - x, n.z - h.z - z) > 0.7) });
      if (t) return { id: h.id, ...t }; }
    return null; })();
  // w99 the realistic world in the season: a few decorated firs, on each desert (away from the robber's spot) and on the two forests nearest
  // the middle, clear of the towns; part of the tile's own decor (no draw call of their own; the lights glow at night)
  const FIR_WOODS = new Set(HEX.filter((h) => h.resource === "wood" && !h.lake).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 2).map((h) => h.id));
  function worldFir(h, kind, decor) {
    if (!SEASON?.tree || !(kind === "desert" || (kind === "wood" && FIR_WOODS.has(h.id)))) return;
    const towns = placesOn(h), desert = kind === "desert";
    const t = treeSpot(h, h.nodes.map((i) => NODE[i]), { sMax: desert ? 1.9 : 0.8, sMin: desert ? 0.9 : 0.5, hs, hc, avoid: desert ? [{ x: ROB.x, z: ROB.z, r: 0.2 }, { x: 0, z: 0, r: 0.2 }] : [{ x: 0, z: 0, r: 0.26 }], ok: (x, z) => towns.every((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) > (desert ? 0.6 : 0.5)) });
    if (t) decoratedFir(decor, h.x + t.x, ground(h, t.x, t.z) - 0.01, h.z + t.z, t.s, home.yaw); // the desert's one is the big one: lights and a star
  }
  function buildTile(h) {
    const land = new Batch(), decor = new Batch(), out = { pines: [], trees: [], grain: [], sheep: [], sails: [], wheels: [], houses: [] }, dark = robbed(h), dim = (c) => (dark ? mixc(c, CLIFF, 0.42) : col(c)), shade = dark ? 0.62 : 1, kind = h.lake ? "lake" : h.resource;
    if (kind === "sea") return { frozen: null, ...out };
    if (world) { const towns = placesOn(h), none = { quad() {}, tri() {} }; Object.assign(out, world.plant(h, (x, z, r) => !towns.some((n) => { const dx = h.x + x - n.x, dz = h.z + z - n.z, d = Math.hypot(dx, dz), c = n.structure === "city", off = Math.abs(Math.atan2(dx * (h.z - n.z) - dz * (h.x - n.x), dx * (h.x - n.x) + dz * (h.z - n.z))); return d < (c ? 0.44 : 0.32 * B.big) + r || (d < (c ? 0.76 : 0.64) && off < 0.62); }) && !(dark && Math.hypot(x - ROB.x, z - ROB.z) < 0.17 + r)));
      if (kind === "sheep") { const R0 = rng(h.id * 977 + 4); for (let i = 0; i < 60 && out.sheep.length < 14; i += 1) { const x = (R0() * 2 - 1) * 0.7, z = (R0() * 2 - 1) * 0.75; if (roam(h, x, z)) out.sheep.push({ h, x, z, k: R0(), a: R0() * 6, s: 0.7 }); } }
      if (kind === "fog") { const r0 = rng(h.id * 977 + 77); for (let i = 0; i < 17; i += 1) { const a = i * 2.4, r = 0.1 + 0.62 * Math.sqrt(i / 17), s = 0.13 + r0() * 0.12; decor.add(ico(s, 1), M(h.x + Math.cos(a) * r, TOP + 0.05 + r0() * 0.05, h.z + Math.sin(a) * r, r0() * 6, [1.5, 0.45, 1.2]), "#DCE6EA"); } }
      if (isLand(h)) { const big = bigOn(h); towns.forEach((n) => works(h, n, big.has(n.id), none, decor, out, dim, shade)); out.grain = []; } worldFir(h, kind, decor); return { frozen: [none, decor.freeze()], ...out }; }
    const T = P[kind], pits = pitsOf(h);
    // the beach under every tile, sloping into the water; left out under the middle (a pit is dug deeper than the beach)
    if (kind !== "fog") {
      const ring = (r, y, jag) => { const o = [], rnd = rng(h.id * 31 + Math.round(r * 100)); for (let i = 0; i < 18; i += 1) { const a = (i / 18) * TAU - Math.PI / 6, rr = r * (i % 3 ? 0.94 : 1) * (1 + (rnd() - 0.5) * jag); o.push([h.x + Math.cos(a) * rr, y, h.z + Math.sin(a) * rr]); } return o; };
      const a = ring(1.19, 0.105, 0.03), b = ring(1.3, 0.05, 0.05), c = ring(1.42, -0.06, 0.04), under = (x, z) => HEX.some((o) => o.resource !== "sea" && inHexN(x - o.x, z - o.z) < 0.87), sand = col(P.sand), snowC = col(BEACH_SNOW), segD = (x, z, e) => { const [U, V] = EDGE[e].nodes.map((i) => NODE[i]), dx = V.x - U.x, dz = V.z - U.z, t = clamp(((x - U.x) * dx + (z - U.z) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - U.x - dx * t, z - U.z - dz * t); }, pier = new Set((B.ports || []).map((q) => q.edgeId)), clearBeach = (x, z) => h.edges.every((e) => !(EDGE[e].owner != null && !EDGE[e].ship && segD(x, z, e) < 0.13) && !(pier.has(e) && segD(x, z, e) < 0.3)) /* w104 the snow keeps off the roads and the jetties */, skirt = (p, q, cc) => p.forEach((A, i) => { const j = (i + 1) % p.length; land.quad(A, p[j], q[j], q[i], cc); });
      a.forEach((p, i) => { const n = a[(i + 1) % a.length], at = (e, r) => [h.x + (e[0] - h.x) * r, 0.105, h.z + (e[2] - h.z) * r]; for (let k = 0; k < 6; k += 1) { const r0 = 0.68 + k * 0.32 / 6, r1 = r0 + 0.32 / 6, A = at(p, r0), Q = at(n, r0), C = at(n, r1), D = at(p, r1); const mx = (A[0] + C[0]) / 2, mz = (A[2] + C[2]) / 2; if (!under(mx, mz)) land.quad(A, Q, C, D, beachSnow(k, mx, mz, h.id) && clearBeach(mx, mz) ? snowC : sand); } }); skirt(a, b, mixc(P.sand, P.sand2, 0.35)); skirt(b, c, col(P.sand2));
    }
    const colorAt = (x, z, y) => {
      const n = Math.sin(x * 17.3 + z * 9.1 + h.id) * 0.5 + Math.sin(z * 23.7 - x * 5.3) * 0.5; let c = mixc(T[0], n > 0 ? T[2] : T[1], Math.abs(n) * 0.13 + clamp((y - 0.07) * 1.6, 0, 0.3) * (n > 0 ? 1 : 0.4));
      if (kind === "brick") pits.forEach((p) => { const r = Math.hypot((x - p.x) / 1.15, z - p.z) / p.s; if (r < 0.13) c = col("#8A4528"); else if (r < 0.2) c = col("#A8502F"); else if (r < 0.27) c = col("#C0623F"); });
      c = groundSnow(kind, x, z, h.id, c); // w92 a few patches of snow
      if (kind === "gold" && y < 0.02 && 1 - inHexN(x, z) > 0.12) c = col("#7CC4CC"); if (kind === "lake" && 1 - inHexN(x, z) < 0.1) c = col("#C9BC8C"); return dark ? c.lerp(col(CLIFF), 0.42) : c;
    };
    const cor = [0, 1, 2, 3, 4, 5].map((i) => { const a = (60 * i - 30) * Math.PI / 180; return [Math.cos(a) * RT, Math.sin(a) * RT]; });
    for (let s = 0; s < 6; s += 1) {
      const A = cor[s], Q = cor[(s + 1) % 6], pt = (i, j) => { const x = (A[0] * (i - j) + Q[0] * j) / K, z = (A[1] * (i - j) + Q[1] * j) / K; return [h.x + x, ground(h, x, z), h.z + z]; }, tri = (a, b, c) => land.tri(a, b, c, colorAt((a[0] + b[0] + c[0]) / 3 - h.x, (a[2] + b[2] + c[2]) / 3 - h.z, (a[1] + b[1] + c[1]) / 3 - TOP));
      for (let i = 0; i < K; i += 1) for (let j = 0; j <= i; j += 1) { tri(pt(i, j), pt(i + 1, j + 1), pt(i + 1, j)); if (j < i) tri(pt(i, j), pt(i, j + 1), pt(i + 1, j + 1)); }
      const lo = (p) => [h.x + p[0] * 1.02, kind === "fog" ? -0.02 : 0.09, h.z + p[1] * 1.02], hi = (p) => [h.x + p[0], ground(h, p[0], p[1]), h.z + p[1]]; land.quad(hi(A), hi(Q), lo(Q), lo(A), kind === "fog" ? col("#A9B7BD") : mixc(P.sand2, T[1], 0.35));
    }

    // ── what grows and lies on the tile ──
    const near = placesOn(h), seedR = (s) => rng(h.id * 977 + s), sidePts = h.edges.filter((e) => EDGE[e].owner != null && !EDGE[e].ship).flatMap((e) => { const [A, Q] = EDGE[e].nodes.map((i) => NODE[i]); return [0.15, 0.35, 0.5, 0.65, 0.85].map((t) => [A.x + (Q.x - A.x) * t - h.x, A.z + (Q.z - A.z) * t - h.z]); });
    const hides = (x, z, r, tall) => sidePts.some(([a, b]) => { const dx = x - a, dz = z - b, side = dx * hc - dz * hs, front = dx * hs + dz * hc; return Math.hypot(dx, dz) < r + 0.1 || (Math.abs(side) < r + 0.03 && front > 0 && front < tall); });
    const clear = (x, z, r, { town = 0.7, tall = 0, runs = false } = {}) => !near.some((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) < town) && !(dark && !runs && Math.hypot(x - ROB.x, z - ROB.z) < 0.24 + r) && !(tall && hides(x, z, r, tall));
    // the same tile always scatters the same things in the same places; what is in the way of a town, a road or the robber is left out
    const scatter = (count, r, seed, { used = [], mid = 0.34, side = 0.13, ...o } = {}) => { const rnd = seedR(seed), res = []; for (let t = 0; t < 600 && res.length < count; t += 1) { const x = (rnd() * 2 - 1) * 0.86, z = (rnd() * 2 - 1) * 0.95; if (Math.hypot(x, z) < mid || 1 - inHexN(x, z) < side || used.some((u) => Math.hypot(u.x - x, u.z - z) < u.r + r)) continue; const p = { x, z, r, k: rnd(), a: rnd() * TAU }; used.push(p); res.push(p); } return res.filter((p) => clear(p.x, p.z, r, o)); };
    const put = (list, p, s, tint = 1) => out[list].push({ m: M(h.x + p.x, ground(h, p.x, p.z) - 0.01, h.z + p.z, p.a, s), tint: tint * shade }), on = (p, up = 0) => [h.x + p.x, ground(h, p.x, p.z) + up, h.z + p.z], used = [];
    const flat = (x, z, up) => [h.x + x, ground(h, x, z) + up, h.z + z];
    if (kind === "wood") {
      scatter(19, 0.09, 1, { used, side: 0.12, mid: 0.36, tall: 0.42 }).forEach((p) => put("pines", p, 0.9 + p.k * 0.55, 0.9 + p.k * 0.2)); scatter(7, 0.1, 2, { used, side: 0.14, mid: 0.36, tall: 0.32 }).forEach((p) => put("trees", p, 0.8 + p.k * 0.35, 0.86 + p.k * 0.16));
      scatter(3, 0.05, 21, { used, mid: 0.3 }).forEach((p) => decor.add(cyl(0.026, 0.034, 0.05, 6), M(...on(p, 0.02)), (x, y) => dim(y > 0.024 ? "#E3C796" : "#8A6440")));
    }
    if (kind === "sheep") {
      h._trees = scatter(2, 0.12, 3, { used, tall: 0.32 }); h._trees.forEach((p) => put("trees", p, 0.8 + p.k * 0.2, 1.06)); scatter(5, 0.12, 4, { used, side: 0.2, runs: true /* they walk away from the robber themselves */ }).forEach((p) => out.sheep.push({ h, ...p })); scatter(4, 0.05, 5, { used }).forEach((p) => decor.add(ico(0.05), M(...on(p, 0.015), p.a, [1.3, 0.8, 1]), dim("#7FA04C")));
      scatter(13, 0.035, 23, { used, mid: 0.12, side: 0.09 }).forEach((p, i) => { const y = ground(h, p.x, p.z), c = ["#FFFFFF", "#FFD95A", "#F08FA8", "#FFFFFF", "#C9A2F0"][i % 5]; [[0, 0], [0.035, 0.018], [-0.02, 0.032]].forEach(([a, b]) => { decor.add(cone(0.004, 0.036, 3), M(h.x + p.x + a, y + 0.016, h.z + p.z + b), dim("#6FA04A")); decor.add(cone(0.014, 0.014, 4), M(h.x + p.x + a, y + 0.036, h.z + p.z + b, [Math.PI, 0, 0]), dim(c)); }); });
      scatter(3, 0.06, 24, { used, mid: 0.25 }).forEach((p) => decor.add(ico(0.04 + p.k * 0.02), M(...on(p, 0.01), p.a, [1.3, 0.75, 1]), dim("#B9B7A8")));
    }
    if (kind === "wheat") { // rows of standing grain, a mown strip, sheaves
      const rnd = seedR(40), an = (h.id % 3) * Math.PI / 3 + 0.12, cx = Math.cos(an), sz = Math.sin(an), inField = (x, z) => 1 - inHexN(x, z) > 0.07 && !near.some((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) < 0.66);
      for (let i = -9; i <= 9; i += 1) for (let k = -8; k < 8; k += 1) { // soil in long strips, grain in tufts
        const v = i * 0.093, mown = i === 3 || i === -4, at = (a, q) => [cx * a - sz * q, sz * a + cx * q], q = (a, w) => { const [x, z] = at(a, w); return flat(x, z, 0.007); }, u0 = k * 0.116, [mx, mz] = at(u0 + 0.058, v);
        if (inField(mx, mz) && inField(...at(u0, v)) && inField(...at(u0 + 0.116, v))) decor.quad(q(u0, v - 0.02), q(u0, v + 0.02), q(u0 + 0.116, v + 0.02), q(u0 + 0.116, v - 0.02), dim(mown ? "#F3DB9C" : "#D2A548"));
        for (let j = 0; j < 2; j += 1) { const [x, z] = at(u0 + 0.029 + j * 0.058, v), jx = (rnd() - 0.5) * 0.016, jz = (rnd() - 0.5) * 0.016, a = rnd() * 6, s = 0.62 + rnd() * 0.26, t = 0.92 + rnd() * 0.12; if (!mown && inField(x, z) && Math.hypot(x, z) > 0.24 && !(dark && Math.hypot(x - ROB.x, z - ROB.z) < 0.22)) out.grain.push({ h: h.id, m: M(h.x + x + jx, ground(h, x, z), h.z + z + jz, a, s), tint: t * shade }); }
      }
      scatter(1, 0.1, 6, { used, mid: 0.42, tall: 0.32 }).forEach((p) => put("trees", p, 0.85)); [[3, -0.3], [3, 0.35], [-4, 0.1]].forEach(([i, u]) => { const x = cx * u - sz * i * 0.093, z = sz * u + cx * i * 0.093; if (1 - inHexN(x, z) > 0.12 && clear(x, z, 0) && Math.hypot(x, z) > 0.3) decor.add(cone(0.045, 0.11, 6), M(...flat(x, z, 0.05)), dim("#E5B85A")); });
    }
    if (kind === "brick") {
      pits.forEach((p) => used.push({ ...p, r: 0.3 * p.s })); scatter(3, 0.09, 7, { used, tall: 0.35 }).forEach((p) => put("pines", p, 0.8, 1.05)); scatter(5, 0.07, 8, { used }).forEach((p) => decor.add(ico(0.05 + p.k * 0.03), M(...on(p, 0.01), p.a, [1.2, 0.75, 1]), dim(p.k > 0.5 ? "#C0623F" : "#D8805C")));
      scatter(2, 0.12, 25, { used, mid: 0.24, side: 0.16 }).forEach((p, q) => { for (let j = 0; j < 3; j += 1) for (let i = 0; i < (j < 2 ? 8 : 3); i += 1) decor.add(box(0.066, 0.03, 0.033), M(h.x + p.x + ((i % 2) - 0.5) * 0.07, ground(h, p.x, p.z) + 0.012 + j * 0.032, h.z + p.z + (Math.floor(i / 2) - 1.5) * 0.037), dim((i * 3 + j + q) % 4 < 2 ? "#E08A5E" : (i + j) % 2 ? "#CB6A42" : "#B95434")); });
      pits.forEach((p) => { const s = p.s; [-0.03, 0.04].forEach((d) => decor.add(box(0.02 * s, 0.3 * s, 0.012), M(h.x + p.x + 0.11 * s, TOP - 0.03 * s, h.z + p.z + d * s, [0, 0, -0.5]), "#8A6038")); for (let i = 0; i < 4; i += 1) decor.add(box(0.014, 0.012, 0.08 * s), M(h.x + p.x + (0.06 + i * 0.033) * s, TOP + (-0.12 + i * 0.06) * s, h.z + p.z + 0.005 * s), "#A57A50"); });
    }
    if (kind === "ore") {
      const cand = [[-0.36, -0.46, 0.33, 0.95], [0.34, -0.5, 0.3, 0.82], [0.6, -0.12, 0.22, 0.5], [-0.6, 0.02, 0.22, 0.46], [-0.36, 0.46, 0.2, 0.36], [0.4, 0.44, 0.2, 0.38], [0.02, -0.62, 0.24, 0.62], [0.04, 0.62, 0.17, 0.3], [-0.66, -0.26, 0.16, 0.34], [0.64, 0.2, 0.16, 0.3]], big = bigOn(h), mines = near.map((n) => [...workAt(h, n, big.has(n.id) ? 0.62 : 0.5, 0.1), big.has(n.id) ? 0.34 : 0.2]);
      cand.forEach(([x, z, r, hh], i) => {
        if (near.some((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) < (n.structure === "city" ? 0.5 : 0.36) + r * 0.8) || mines.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r * 0.7) || (dark && Math.hypot(x - ROB.x, z - ROB.z) < r + 0.12)) return; const H = hides(x, z, r * 0.6, hh * 0.55) ? hh * 0.6 : hh; peak(decor, h.x + x, h.z + z, r, H, i, h.id, dim);
      });
      const free = (x, z) => 1 - inHexN(x, z) > 0.06 && !near.some((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) < 0.68), R2 = seedR(53), any = () => [(R2() * 2 - 1) * 0.84, (R2() * 2 - 1) * 0.92]; // bare rock with some grain: slabs, cracks, moss and grit
      for (let i = 0; i < 24; i += 1) { const [x, z] = any(), r = 0.05 + R2() * 0.075, a0 = R2() * 6, k = 6; if (![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => free(x + a, z + b))) continue; const c = dim(["#A9B5C2", "#7F8FA3", "#9FAF9A", "#B4BECA", "#8796A9"][i % 5]), pt = (j) => { const a = a0 + (j / k) * TAU, q = r * (0.7 + 0.4 * Math.abs(Math.sin(j * 2.3 + i))); return flat(x + Math.cos(a) * q * 1.3, z + Math.sin(a) * q, 0.008); }; for (let j = 0; j < k; j += 1) decor.tri(flat(x, z, 0.009 + (i % 5 === 3 ? 0.014 : 0)), pt((j + 1) % k), pt(j), c); }
      for (let i = 0; i < 9; i += 1) { let [x, z] = any(), a = R2() * 6; for (let j = 0; j < 4; j += 1) { const x2 = x + Math.cos(a) * 0.07, z2 = z + Math.sin(a) * 0.07, w = 0.006 * (1 - j / 5), nx = -Math.sin(a) * w, nz = Math.cos(a) * w, ok = free(x, z) && free(x2, z2); if (ok) decor.quad(flat(x + nx, z + nz, 0.011), flat(x2 + nx, z2 + nz, 0.011), flat(x2 - nx, z2 - nz, 0.011), flat(x - nx, z - nz, 0.011), dim("#64748A")); x = x2; z = z2; a += (R2() - 0.5) * 1.5; } }
      for (let i = 0; i < 45; i += 1) { const [x, z] = any(), r = 0.01 + R2() * 0.012, t = R2() * 6; if (free(x, z)) decor.add(cone(r, r * 1.6, 3), M(...flat(x, z, 0.006), t), dim(i % 3 ? "#8493A6" : "#B9C3CE")); }
      scatter(6, 0.06, 9, { used: cand.map(([x, z, r]) => ({ x, z, r: r * 0.8 })), side: 0.09 }).forEach((p) => decor.add(ico(0.045 + p.k * 0.035), M(...on(p, 0.01), p.a, [1.2, 0.8, 1]), dim(p.k > 0.5 ? "#A9B5C2" : "#7C8B9C")));
    }
    if (COAST_TREE?.id === h.id) decoratedFir(decor, h.x + COAST_TREE.x, ground(h, COAST_TREE.x, COAST_TREE.z) - 0.01, h.z + COAST_TREE.z, COAST_TREE.s, home.yaw);
    if (kind === "desert" && SEASON?.tree) { // w92 the decorated fir, on the side away from the robber's spot (ROB), clear of the towns
      const t = treeSpot(h, h.nodes.map((i) => NODE[i]), { sMax: 1.9, sMin: 0.9, hs, hc, avoid: [{ x: ROB.x, z: ROB.z, r: 0.2 }, { x: 0, z: 0, r: 0.2 }], ok: (x, z) => clear(x, z, 0.22, { town: 0.66 }) });
      if (t) { const { x, z } = t, y = ground(h, x, z), X = h.x + x, Z = h.z + z; used.push({ x, z, r: 0.14 * t.s });
        decoratedFir(decor, X, y, Z, t.s, home.yaw); // w99 the tree of the board: as large as fits inside its tile as seen, behind the number if it can
      }
    }
    if (kind === "desert") {
      scatter(4, 0.12, 10, { used, mid: 0.2 }).forEach((p) => { for (let i = 0; i < 7; i += 1) decor.add(cone(0.02, 0.17, 3), M(h.x + p.x + Math.cos(i * 0.9) * 0.035, ground(h, p.x, p.z) + 0.06, h.z + p.z + Math.sin(i * 0.9) * 0.035, [Math.sin(i * 0.9) * 0.7, 0, -Math.cos(i * 0.9) * 0.7]), dim(i % 2 ? "#6FA06A" : "#8CB87C")); });
      scatter(2, 0.12, 11, { used, mid: 0.2 }).forEach((p) => { const y = ground(h, p.x, p.z), X = h.x + p.x, Z = h.z + p.z; decor.add(cyl(0.032, 0.036, 0.3, 7), M(X, y + 0.14, Z), dim("#5F9A5C")); decor.add(ico(0.033), M(X, y + 0.29, Z), dim("#78B070")); decor.add(cyl(0.02, 0.02, 0.1, 6), M(X + 0.055, y + 0.15, Z, [0, 0, 1.57]), dim("#5F9A5C")); decor.add(cyl(0.02, 0.022, 0.1, 6), M(X + 0.1, y + 0.19, Z), dim("#78B070")); });
      scatter(6, 0.08, 12, { used, mid: 0.15 }).forEach((p) => decor.add(ico(0.04 + p.k * 0.05), M(...on(p, 0.01), p.a, [1.3, 0.7, 1]), dim("#D9BA82")));
    }
    if (kind === "gold") { // a gold field: a shallow stream with nuggets, reddish rocks, a few pines
      scatter(4, 0.09, 31, { used, tall: 0.35 }).forEach((p) => put("pines", p, 0.85, 1.02)); scatter(9, 0.07, 32, { used, mid: 0.3 }).forEach((p, i) => (i % 3 ? decor.add(ico(0.05 + p.k * 0.03), M(...on(p, 0.01), p.a, [1.2, 0.8, 1]), dim("#A98B62")) : [[0, 0, 0.045], [0.05, 0.02, 0.03], [-0.03, 0.045, 0.026]].forEach(([a, b, r]) => decor.add(new OctahedronGeometry(r), M(h.x + p.x + a, ground(h, p.x, p.z) + r * 0.6, h.z + p.z + b, p.a, [1.2, 0.9, 1]), dim(r > 0.04 ? "#FFD24A" : "#F2B92E")))));
    }
    if (kind === "lake") scatter(6, 0.07, 33, { mid: 0.2, side: 0.1 }).forEach((p, i) => (i % 2 ? decor.add(cyl(0.05, 0.05, 0.006, 7), M(h.x + p.x, TOP - 0.036, h.z + p.z, p.a), dim("#6FAE60")) : [0, 1, 2].forEach((j) => decor.add(cone(0.007, 0.13, 3), M(h.x + p.x + j * 0.02, TOP + 0.02, h.z + p.z + (j % 2) * 0.02, [0.1 * (j - 1), 0, 0.08]), dim("#7C9A54")))));
    if (kind === "fog") { const rnd = seedR(77); for (let i = 0; i < 17; i += 1) { const a = i * 2.4, r = 0.1 + 0.62 * Math.sqrt(i / 17), s = 0.13 + rnd() * 0.12; decor.add(ico(s, 1), M(h.x + Math.cos(a) * r, TOP + 0.05 + rnd() * 0.05, h.z + Math.sin(a) * r, rnd() * 6, [1.5, 0.55, 1.2]), i % 3 ? "#DDE5E7" : "#CBD6DA"); } }

    if (isLand(h)) { const big = bigOn(h); near.forEach((n) => works(h, n, big.has(n.id), land, decor, out, dim, shade)); }
    return { frozen: [land.freeze(), decor.freeze()], ...out };
  }

  // ── the land a place works: a patch in its corner of the tile. A village has the simple version, a city the big works ──
  function works(h, n, big, land, b, out, dim, shade) {
    const dx = h.x - n.x, dz = h.z - n.z, L = Math.hypot(dx, dz) || 1, cx = dx / L, cz = dz / L, city = n.structure === "city", R0 = RADIUS[n.structure], K = world ? 0.6 : 1 /* the world look has smaller houses: the works keep their measure */, rho = big ? 0.68 : city ? 0.62 : 0.57, rnd = rng(n.id * 71 + h.id), res = h.resource, face = home.yaw, back = Math.PI / 2 - Math.atan2(dz, dx);
    const pos = (u, v, up = 0) => { const X = n.x + cx * u - cz * v, Z = n.z + cz * u + cx * v; return [X, ground(h, X - h.x, Z - h.z) + up, Z]; }, F = (u, v, up, r = face, s = 1) => M(...pos(u, v, up * K), r, Array.isArray(s) ? s.map((q) => q * K) : s * K), pc = B.seat(n.owner), roof = dim(mixc("#80593E", pc.base, 0.1)); // a working building shows a wooden roof with a hint of the seat colour
    const base = { wheat: mixc(P.wheat[0], "#966C3A", 0.38), sheep: "#C6E48E", wood: mixc(P.wood[0], "#A08A56", 0.5), brick: mixc(P.brick[0], "#E8A470", 0.55), ore: mixc(P.ore[0], "#D4CEC0", 0.6), gold: mixc(P.gold[0], "#8A6A3A", 0.3), desert: mixc(P.desert[0], "#C9A36A", 0.3) }[res]; if (!base) return;
    const W = 0.86, k = 10, rad = (a) => rho * (1 - 0.06 * Math.cos(a * 5 + n.id)), at = (r, a, up = 0.012) => pos(Math.cos(a) * r, Math.sin(a) * r, up);
    if (!(res === "brick" && big)) for (let i = 0; i < k; i += 1) for (let j = 0; j < 4; j += 1) { const a = -W + (i / k) * 2 * W, c = -W + ((i + 1) / k) * 2 * W, r = (q, f) => R0 - 0.02 + (rad(q) - R0 + 0.02) * f; land.quad(at(r(a, j / 4), a), at(r(c, j / 4), c), at(r(c, (j + 1) / 4), c), at(r(a, (j + 1) / 4), a), mixc(dim(base), "#fff", ((i + j) % 2) * 0.05)); }
    const lane = (pts, w = 0.017) => {
      if (world) { const [A, C, Q] = pts, n = 14, pt = (t) => { const k = 1 - t, u = A[0] * k * k + 2 * C[0] * k * t + Q[0] * t * t, v = A[1] * k * k + 2 * C[1] * k * t + Q[1] * t * t + 0.012 * Math.sin(t * 7 + n * 0.3 + rho * 40), du = 2 * k * (C[0] - A[0]) + 2 * t * (Q[0] - C[0]), dv = 2 * k * (C[1] - A[1]) + 2 * t * (Q[1] - C[1]), l = Math.hypot(du, dv) || 1; return [u, v, -dv / l, du / l, 0.0105 * (1 - 0.92 * t ** 3) * (0.8 + 0.35 * Math.sin(t * 23 + h.id))]; }, p = (t, s) => { const [u, v, a, c, r] = pt(t); return pos(u + a * r * s, v + c * r * s, 0.0035); }; for (let i = 0; i < n; i += 1) b.quad(p(i / n, 1), p((i + 1) / n, 1), p((i + 1) / n, -1), p(i / n, -1), dim(mixc("#B79B70", "#8E8A56", (i / n) ** 2 * 0.8))); return; } // a trodden path that fades into the grass
      for (let i = 0; i < pts.length - 1; i += 1) { const [u1, v1] = pts[i], [u2, v2] = pts[i + 1], l = Math.hypot(u2 - u1, v2 - v1), nu = -(v2 - v1) / l * w, nv = (u2 - u1) / l * w; for (let j = 0; j < 3; j += 1) { const t = j / 3, s = (j + 1) / 3, p = (q, e) => pos(u1 + (u2 - u1) * q + nu * e, v1 + (v2 - v1) * q + nv * e, 0.017); b.quad(p(t, 1), p(s, 1), p(s, -1), p(t, -1), dim("#C7A877")); } } };
    // outlying cottages: small, in wood and thatch tones with a hint of the seat colour, joined to the place by a lane
    const cottage = (u, v, s = 0.8) => { if (city) u = Math.max(u, 0.54); out.houses.push({ g: `h${1 + (n.id + h.id) % 2}`, m: F(u, v, -0.004, face + (rnd() - 0.5) * 0.9, [s * (0.9 + rnd() * 0.2) / K, s * 0.95 / K, s / K]), h: h.id, c: mixc(mixc("#C79A68", "#B98A5C", rnd()), pc.base, 0.2).multiplyScalar(shade), n: n.id }); };
    lane([[R0 - 0.02, 0], [0.42, big ? 0.02 : 0.05], [big ? 0.56 : 0.5, big ? 0.03 : 0.09]]);

    if (res === "wheat") { // village: one field; city: more fields and a windmill
      const rows = big ? 11 : 8; for (let i = 0; i < rows; i += 1) for (let j = 0; j < 9; j += 1) { const u = R0 + 0.07 + j * 0.042, v = (i - (rows - 1) / 2) * 0.066, r = Math.hypot(u, v); if (r > rho - 0.02 || Math.abs(Math.atan2(v, u)) > 0.8 || Math.abs(v - 0.05) < 0.035 || (big && Math.hypot(u - 0.55, v + 0.13) < 0.13) || (!big && Math.hypot(u - 0.47, v + 0.16) < 0.07)) continue; out.grain.push({ h: h.id, m: F(u, v, 0, rnd() * 6, 0.48 + rnd() * 0.12), tint: 1.05 * shade }); }
      if (big) { const m = F(0.55, -0.13, 0, face + 0.2, 1.5), q = (...a) => m.clone().multiply(M(...a)); b.add(cyl(0.05, 0.078, 0.24, 8), q(0, 0.11, 0), (x, y) => dim(y < -0.07 ? "#A99E8C" : "#F1E7D0")); b.add(cone(0.066, 0.075, 8), q(0, 0.262, 0), roof); b.add(box(0.034, 0.062, 0.01), q(0, 0.04, 0.074, [-0.12, 0, 0]), dim("#6E4C30")); b.add(box(0.022, 0.026, 0.01), q(0, 0.14, 0.061, [-0.12, 0, 0]), "#2A2420", WINDOW); out.sails.push(q(0, 0.225, 0.092)); cottage(0.45, 0.2, 0.85); } else { cottage(0.45, -0.17, 0.78); [[0.4, 0.2], [0.46, 0.17]].forEach(([u, v]) => b.add(cone(0.024, 0.055, 6), F(u, v, 0.024), dim("#E5B85A"))); }
    }
    if (res === "wood") { // village: stumps and a log pile; city: a large clearing with a sawmill
      (big ? [[0.45, -0.3], [0.6, -0.14], [0.42, 0.33], [0.6, 0.16], [0.5, 0.3], [0.4, -0.18]] : [[0.44, -0.24], [0.52, -0.06], [0.42, 0.27]]).forEach(([u, v]) => b.add(cyl(0.02, 0.026, 0.036, 6), F(u, v, 0.012), (x, y) => dim(y > 0.016 ? "#E3C796" : "#8A6440")));
      const pile = (u, v, s = 1) => [[-1, 0], [0, 0], [1, 0], [-0.5, 1], [0.5, 1], [0, 2]].forEach(([i, j]) => b.add(cyl(0.016 * s, 0.016 * s, 0.13, 6), F(u + i * 0.034 * s * K, v, (0.016 + j * 0.028) * s, [0, back, Math.PI / 2]), (x, y) => dim(Math.abs(y) > 0.064 ? "#EBCF9C" : "#A87748")));
      pile(0.47, big ? 0.24 : 0.13, big ? 1.1 : 0.9); if (big) { const m = F(0.57, -0.09, 0, face, 1.1), q = (...a) => m.clone().multiply(M(...a)); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => b.add(box(0.012, 0.11, 0.012), q(x * 0.09, 0.05, z * 0.05), dim("#6E4C30"))); b.add(gable(0.13, 0.008, 0.055, 0.21), q(0, 0.105, 0, Math.PI / 2), roof); b.add(cyl(0.02, 0.02, 0.18, 7), q(-0.01, 0.05, 0.01, [0, 0, Math.PI / 2]), (x, y) => dim(Math.abs(y) > 0.089 ? "#EBCF9C" : "#8E6440")); b.add(cyl(0.04, 0.04, 0.005, 12), q(0.03, 0.058, 0.01, [0, 0, Math.PI / 2]), "#D6DEE4"); [0, 1, 2, 3].forEach((i) => b.add(box(0.13, 0.01, 0.03), q(0.02, 0.006 + i * 0.011, 0.105), dim(i % 2 ? "#D9B27C" : "#EBCF9C"))); b.add(box(0.012, 0.016, 0.012), q(0.09, 0.075, 0.052), "#FFE7A6", LAMP); cottage(0.45, -0.28, 0.75); } else cottage(0.44, -0.12, 0.75);
    }
    if (res === "sheep") { // village: a hedged pen with a shed; city: a bigger meadow with a barn and more sheep
      const m0 = big ? 17 : 12; if (!world) for (let i = 0; i <= m0; i += 1) { if (i === Math.floor(m0 / 2)) continue; const a = -W + (i / m0) * 2 * W; b.add(ico(0.03 + rnd() * 0.013), M(...at(rad(a), a, 0.016), rnd() * 6), dim(i % 2 ? "#5E8F3E" : "#6FA04A")); }
      (big ? [[0.42, 0.25], [0.55, 0.18], [0.5, 0.05]] : [[0.45, 0.17]]).forEach(([u, v]) => { const p = pos(u, v); out.sheep.push({ h, x: p[0] - h.x, z: p[2] - h.z, k: rnd(), a: rnd() * 6, s: 0.8 }); });
      const m = F(big ? 0.55 : 0.44, -0.15, 0, face + 0.15, big ? 1 : 0.62), q = (...a) => m.clone().multiply(M(...a)); b.add(gable(0.15, 0.1, 0.17, 0.19), q(0, -0.01, 0), dim("#B4694A")); [-1, 1].forEach((s) => b.add(box(0.108, 0.012, 0.21), q(s * 0.045, 0.142, 0, [0, 0, -s * 0.76]), roof)); b.add(box(0.068, 0.076, 0.008), q(0, 0.033, 0.096), dim("#F3E9D2")); [-1, 1].forEach((s) => b.add(box(0.09, 0.007, 0.01), q(0, 0.034, 0.099, [0, 0, s * 0.85]), dim("#8A4A34"))); b.add(box(0.022, 0.022, 0.008), q(0, 0.115, 0.096), "#2A2420", WINDOW); if (big) b.add(cyl(0.032, 0.032, 0.05, 8), q(0.13, 0.026, 0.05, [Math.PI / 2, 0, 0.4]), dim("#EBC763"));
    }
    if (res === "brick") { // village: stacks of brick by a hut; city: a terraced pit (in the ground itself) with a kiln
      const stack = (u, v, c0) => [[0, c0], [1, c0 - 1], [2, c0 - 2]].forEach(([j, c]) => { for (let i = 0; i < c; i += 1) b.add(box(0.036, 0.024, 0.048), F(u, v + (i - (c - 1) / 2) * 0.052 * K, 0.012 + j * 0.025, back), dim((i + j) % 2 ? "#D9774E" : "#C25F38")); });
      if (big) { stack(0.5, 0.33, 4); const m = F(0.58, 0.19, 0, face, 1.05), q = (...a) => m.clone().multiply(M(...a)); b.add(lathe([[0.084, -0.01], [0.08, 0.055], [0.062, 0.11], [0.03, 0.148], [0.001, 0.15]], 10), q(0, 0, 0), (x, y) => dim(Math.floor(y * 45) % 2 ? "#C9683F" : "#B4552F")); b.add(cyl(0.024, 0.03, 0.09, 7), q(0, 0.18, 0), dim("#8E4326")); b.add(box(0.05, 0.05, 0.02), q(0, 0.022, 0.078), "#2A1712"); b.add(box(0.034, 0.03, 0.02), q(0, 0.016, 0.081), "#FF9A3C", LAMP); } else { stack(0.45, 0.16, 3); cottage(0.44, -0.15, 0.76); }
    }
    if (res === "gold") { [[0.44, 0.16], [0.5, 0.05]].forEach(([u, v]) => b.add(new OctahedronGeometry(0.022), F(u, v, 0.012), dim("#FFD24A"))); b.add(box(0.12, 0.012, 0.03), F(0.46, -0.05, 0.03, back + 0.4), dim("#A57A50")); cottage(0.45, -0.2, big ? 0.95 : 0.78); if (big) cottage(0.5, 0.24, 0.8); }
    if (res === "ore") mine(h, n, big, b, F, pos, back, dim, roof, out, rnd, cottage);
  }

  /** The mine. Village: one timbered entrance in a rock with a cart on short rails. City: a mining works with a large portal, a winding tower whose wheel
   *  turns, two tracks with three carts, ore heaps, a shed and lanterns. */
  function mine(h, n, big, b, F, pos, back, dim, roof, out, rnd, cottage) {
    const WOOD = "#8A6038", R1 = RADIUS[n.structure], s = big ? 1.55 : 0.85, U = big ? 0.62 : 0.5, V = big ? 0.12 : 0.1; // the hillside stands away from the place, its mouth toward you
    const m = F(U, V, 0, home.yaw, s), q = (...a) => m.clone().multiply(M(...a));
    // it is cut into the foot of a mountain that rises behind the mouth (lower where it would hide the place behind it)
    { const f = (x, z) => x * hs + z * hc, behind = f(n.x, n.z) < f(m.elements[12], m.elements[14]) - 0.2 && Math.abs((n.x - m.elements[12]) * hc - (n.z - m.elements[14]) * hs) < 0.36, H = (big ? 0.5 : 0.27) * (behind ? 0.72 : 1), up = (x, z, r, hh, i) => { const p = q(x / s, 0, z / s).elements; if (world) { r = Math.min(r, 0.11) * (big ? 0.75 : 1); out.rock?.push({ h: h.id, t: 1, m: M(p[12] - hs * r * 0.5, ground(h, p[12] - h.x, p[14] - h.z) - 0.02, p[14] - hc * r * 0.5, i * 1.7 + n.id, [r * 25, r * (22 + 6 * (i === 1)), r * 22]) }); return; } peak(b, p[12], p[14], r, hh, i, n.id + h.id, dim, behind ? 2 : 0.7); };
      if (big) { up(0, behind ? -0.03 : -0.1, 0.19, H, 1); up(-0.15, -0.07, 0.12, H * 0.6, 2); up(0.14, -0.08, 0.11, H * 0.5, 3); } else { up(0, -0.045, 0.11, H, 1); up(0.08, -0.03, 0.065, H * 0.55, 2); }
      b.add(box(0.1, 0.1, 0.05), q(0, 0.03, 0.012), dim("#76869A")); }
    for (let i = 0; i < (big ? 22 : 9); i += 1) { const u = 0.4 + rnd() * 0.34, v = (rnd() - 0.5) * 0.75, w = 0.01 + rnd() * 0.016; if (Math.hypot(u, v) < R1 + 0.05 || Math.hypot(u, v) > 0.74) continue; b.add(i % 4 ? ico(w) : cone(0.012, 0.03, 4), F(u, v, 0.006, i), dim(i % 4 ? ["#9AA5B0", "#7C8B9C", "#B4BECA"][i % 3] : "#7FA06A")); } // rubble and tufts of grass
    b.add(box(0.062, 0.08, 0.03), q(0, 0.036, 0.034), "#1A1614"); [-1, 1].forEach((k) => b.add(box(0.015, 0.092, 0.02), q(k * 0.037, 0.042, 0.046), dim(WOOD))); b.add(box(0.105, 0.018, 0.024), q(0, 0.092, 0.046), dim("#A5754A"));
    const cart = (x, z, r = 0) => { b.add(cyl(0.026, 0.018, 0.026, 4), q(x, 0.03, z, Math.PI / 4 + r), dim("#7A5636")); b.add(box(0.041, 0.005, 0.041), q(x, 0.043, z, r), dim("#4E4A46")); [[0, 0, 0.014], [0.01, 0.006, 0.01], [-0.01, -0.006, 0.01]].forEach(([a, c, k]) => b.add(ico(k), q(x + a, 0.049, z + c, 1), dim("#D2DBE6"))); [-1, 1].forEach((e) => b.add(cyl(0.007, 0.007, 0.044, 6), q(x, 0.012, z + e * 0.012, [0, 0, Math.PI / 2]), dim("#3A3E44"))); };
    const track = (x, z0, z1) => { [-1, 1].forEach((k) => b.add(box(0.005, 0.005, z1 - z0), q(x + k * 0.014, 0.008, (z0 + z1) / 2), dim("#4C5158"))); for (let z = z0; z < z1; z += 0.018) b.add(box(0.043, 0.005, 0.008), q(x, 0.004, z), dim(WOOD)); };
    if (!big) { track(0, 0.05, 0.135); cart(0, 0.1); for (let i = 0; i < 6; i += 1) b.add(ico(0.011 + rnd() * 0.01), F(0.38 + rnd() * 0.14, -0.05 + (rnd() - 0.5) * 0.4, 0.006), dim("#9AA5B0")); cottage(0.43, -0.2, 0.74); return; }
    track(0, 0.05, 0.165); cart(0, 0.075); cart(0, 0.14); track(0.062, 0.075, 0.165); cart(0.062, 0.12);
    // the winding tower stands beside the mouth, where it hides neither the mouth nor the city, a side of the tile or the number
    const scr = (p) => [p[0] * hc - p[2] * hs, p[0] * hs + p[2] * hc], mouth = scr(pos(U, V)), town = scr([n.x, 0, n.z]), num = scr([h.x, 0, h.z]), sides = h.edges.flatMap((e) => { const [A, Q] = EDGE[e].nodes.map((i) => NODE[i]); return [0.3, 0.5, 0.7].map((q) => scr([A.x + (Q.x - A.x) * q, 0, A.z + (Q.z - A.z) * q])); });
    const cost = ([u, v]) => { const [x, f] = scr(pos(u, v)), hid = ([a, c], w) => Math.max(0, 0.08 + w - Math.abs(x - a)) * (f > c - 0.04 && f < c + 0.42 ? 1 : 0); return hid([mouth[0], mouth[1] + 0.1], 0.1) * 4 + hid(town, 0.26) * 2 + hid(num, 0.2) * 2 + (Math.hypot(x - num[0], f - num[1] - 0.1) < 0.36 ? 1 : 0) + Math.max(0, 0.3 - Math.hypot(x - mouth[0], f - mouth[1] - 0.1)) * 3 + sides.reduce((q, p) => q + hid(p, 0.02), 0); };
    const [tu, tv] = [[0.55, -0.2], [0.48, 0.34], [0.5, -0.3], [0.66, -0.14], [0.6, 0.36], [0.42, 0.33]].reduce((a, c) => (cost(c) < cost(a) - 0.02 ? c : a)), flip = tv > 0 ? 1 : -1;
    const t = F(tu, tv, 0, home.yaw + 0.35, 1.3), T = (...a) => t.clone().multiply(M(...a)), H = 0.33;
    [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([x, z]) => b.add(box(0.015, H + 0.02, 0.015), T(x * 0.042, H / 2 - 0.01, z * 0.036, [z * 0.085, 0, x * 0.13]), dim("#7A4E2C"))); [0.1, 0.2].forEach((y) => { const w = 0.095 - y * 0.17; [-1, 1].forEach((z) => { b.add(box(w + 0.03, 0.01, 0.01), T(0, y, z * (0.05 - y * 0.085)), dim("#A5754A")); b.add(box(0.008, 0.115, 0.007), T(0, y - 0.045, z * (0.055 - y * 0.085), [0, 0, 0.75]), dim("#8A6038")); }); });
    b.add(box(0.012, H * 1.08, 0.012), T(-0.1, H / 2 - 0.02, 0, [0, 0, -0.45]), dim("#7A4E2C")); b.add(box(0.075, 0.014, 0.07), T(0, H - 0.012, 0), dim("#A5754A")); b.add(gable(0.085, 0.006, 0.036, 0.095), T(0, H + 0.085, 0), roof); [-1, 1].forEach((z) => b.add(box(0.009, 0.095, 0.009), T(0, H + 0.04, z * 0.034), dim("#7A4E2C"))); out.wheels.push(T(0, H + 0.03, 0)); b.add(box(0.003, H * 0.9, 0.003), T(0.045, H * 0.5, 0), "#3A3E44");
    { const c = F(tu < 0.5 && flip < 0 ? 0.58 : 0.41, flip < 0 && tu < 0.5 ? -0.16 : -0.32, 0, home.yaw - 0.1), C = (...a) => c.clone().multiply(M(...a)); b.add(box(0.11, 0.075, 0.075), C(0, 0.03, 0), dim("#9A7450")); b.add(gable(0.09, 0.006, 0.045, 0.125), C(0, 0.066, 0, Math.PI / 2), roof); [-0.028, 0.028].forEach((x) => b.add(box(0.018, 0.022, 0.006), C(x, 0.042, 0.038), "#2A2420", WINDOW)); } // the shed
    [[0.47, -0.05, 0.042], [0.5, 0.02, 0.032], [0.44, 0.25, 0.036]].forEach(([u, v, r], i) => { b.add(cone(r, r * 1.05, 7), F(u, v, r * 0.45, i), dim(i ? "#7E8B9A" : "#96A3B2")); b.add(ico(r * 0.28), F(u, v, r * 0.98, i), dim("#DCE4EC")); });
    [[0.46, 0.08], [0.57, -0.04], [0.47, 0.27]].forEach(([u, v]) => { b.add(cyl(0.004, 0.005, 0.08, 4), F(u, v, 0.038), "#3A4046"); b.add(box(0.015, 0.019, 0.015), F(u, v, 0.084), "#FFF3C4", LAMP); });
  }
  /** May a sheep stand here (local x, z)? Not under the number, in a town, on the road, by the robber or in a tree. */
  const roam = (h, x, z) => Math.hypot(x, z) > 0.27 && 1 - inHexN(x, z) > 0.2 && !placesOn(h).some((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) < (n.structure === "city" ? 0.78 : 0.68)) && !(robbed(h) && Math.hypot(x - ROB.x, z - ROB.z) < 0.3) && !(h._trees || []).some((p) => Math.hypot(p.x - x, p.z - z) < 0.1);
  return { buildTile, roam, key, ground, relief, ROB, robbed };
}
