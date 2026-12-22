// w81 3D board, first mockup: one island in three.js that you can turn and zoom. Not wired to the game; it reads one plain position (data.js) on
// the game's own geometry (createBoardGeometry). Draw calls stay low: everything that stands still is merged, everything that repeats is instanced.
import { WebGLRenderer, Scene, PerspectiveCamera, Color, Mesh, InstancedMesh, MeshLambertMaterial, MeshBasicMaterial, ShaderMaterial, DirectionalLight, HemisphereLight, PCFShadowMap, SRGBColorSpace, NoToneMapping, Vector3, Matrix4, CircleGeometry, BufferGeometry, Float32BufferAttribute, CanvasTexture, DataTexture, RedFormat, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, DataUtils, BackSide, AdditiveBlending, Raycaster, Plane, Vector2, PlaneGeometry } from "three";
import { createBoardGeometry } from "../../src/sim/rules/boards.js";
import { SEAT_COLORS_3D as SEATS, P } from "./palette.js";
import { BOARD, applyBoard } from "./data.js";
import { Batch, M, rng, col, mixc, box, cone, cyl, ico, road, robber, wagonGeo, wheelGeo, legGeo, WHEELS, LEGS, WHEEL_R, barrel, crate, fence, boatGeo, sheepGeo, pineGeo, treeGeo, grainGeo } from "./build3d.js";
import { newStyle, place as buildPlace, workshop, villagerGeo, henGeo, catGeo, sailGeo, flagGeo } from "./towns.js";

const $ = (id) => document.getElementById(id);
const canvas = $("c"), S3 = Math.sqrt(3), TAU = Math.PI * 2, TOP = 0.15, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mqReduce = matchMedia("(prefers-reduced-motion: reduce)");
const still = () => mqReduce.matches;

function fail(text) { $("msg").textContent = text; $("msg").classList.add("on"); $("hint").remove(); document.querySelector(".bar").style.display = "none"; }

// ── the position, in hex units: x to the right, z toward you, y up ──
const POS = applyBoard(createBoardGeometry(1000, 1000), BOARD), G = POS.geometry;
const ux = (p) => (p.x - G.centerX) / G.hexSize, uz = (p) => (p.y - G.centerY) / G.hexSize;
const HEX = G.hexes.map((h) => ({ ...h, x: ux(h.center), z: uz(h.center) })), NODE = G.nodes.map((n) => ({ ...n, x: ux(n), z: uz(n) }));
const colorOf = (seat) => SEATS[POS.players[seat].color];
const inHexN = (x, z) => Math.max(Math.abs(x) / (S3 / 2), Math.abs(x * 0.5 + z * (S3 / 2)) / (S3 / 2), Math.abs(x * 0.5 - z * (S3 / 2)) / (S3 / 2)); // 0 centre, 1 side

// ── the relief of a tile, local x, z ──
const PITS = new Map(), pitOf = (h) => { // the clay pit lies in the corner farthest from any town
  if (!PITS.has(h.id)) { const T = h.nodes.map((i) => NODE[i]).filter((n) => n.structure), c = [230, 170, 110, 50, 350, 290].map((d) => { const a = d * Math.PI / 180, x = Math.cos(a) * 0.43, z = Math.sin(a) * 0.43; return { x, z, q: Math.min(1.2, ...T.map((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z))) }; }); PITS.set(h.id, c.reduce((a, b) => (b.q > a.q + 0.01 ? b : a))); }
  return PITS.get(h.id);
};
function relief(h, x, z) {
  const e = 1 - inHexN(x, z), PIT = pitOf(h), f = smooth(0.03, 0.4, e) * h.nodes.reduce((v, i) => (NODE[i].structure ? Math.min(v, smooth(0.42, 0.74, Math.hypot(h.x + x - NODE[i].x, h.z + z - NODE[i].z))) : v), 1), s = h.id * 1.7;
  const n = Math.sin(x * 3.1 + s) * Math.cos(z * 2.7 - s) * 0.5 + Math.sin(x * 6.3 - z * 4.9 + s * 2) * 0.25;
  switch (h.resource) {
    case "wood": return f * (0.06 + 0.07 * n);
    case "sheep": return f * (0.06 + 0.07 * n);
    case "wheat": return f * (0.045 + 0.02 * n);
    case "desert": return f * (0.05 + 0.055 * Math.sin((x * 0.8 + z * 1.6) * 4.4 + Math.sin(x * 3 + s)));
    case "ore": return f * (0.08 + 0.05 * n);
    case "brick": {
      const r = Math.hypot((x - PIT.x) / 1.15, z - PIT.z), mound = 0.2 * Math.exp(-((x - 0.42) ** 2 + (z + 0.3) ** 2) / 0.05) + 0.15 * Math.exp(-((x + 0.45) ** 2 + (z - 0.3) ** 2) / 0.05);
      const step = r < 0.13 ? -0.125 : r < 0.2 ? -0.075 : r < 0.27 ? -0.02 : 0;
      return f * (0.05 + 0.03 * n + mound) + (r < 0.27 ? step - 0.02 : 0.045 * Math.exp(-((r - 0.33) ** 2) / 0.004));
    }
    default: return 0;
  }
}
const ground = (h, x, z) => TOP + relief(h, x, z);

const HOME = { yaw: Math.PI / 6, el: 0.84 }; // the starting view: turned 30 degrees, so the narrow side of the island faces the width of a phone
const scene = new Scene();
let renderer;
try { renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); } catch (_) { renderer = null; }

function start() {
  const params = new URLSearchParams(location.search);
  let dpr = Math.min(devicePixelRatio || 1, 2);
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false; // the shadows are baked once: only small things move, they get a soft blob
  const lambert = new MeshLambertMaterial({ vertexColors: true });

  // ── light ──
  const sun = new DirectionalLight("#fff", 1), sky = new HemisphereLight("#fff", "#fff", 1);
  sun.position.set(-3.4, 9, 5.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 2.5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025;
  Object.assign(sun.shadow.camera, { left: -6.4, right: 6.4, top: 6, bottom: -6, near: 1, far: 22 });
  scene.add(sun, sky);

  // ── sea: one disc, coloured by the distance to the coast (a small field made here), with bands, foam and glints that drift ──
  const N = 192, R = 9, field = new Uint16Array(N * N);
  const coast = (x, z) => { let d = 9; HEX.forEach((h) => { const v = (inHexN(x - h.x, z - h.z) - 1) * (S3 / 2), q = Math.hypot(x - h.x, z - h.z) - 1; d = Math.min(d, Math.max(v, q * 0.9)); }); return d; };
  for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) field[j * N + i] = DataUtils.toHalfFloat(clamp(coast((i / (N - 1) * 2 - 1) * R, (j / (N - 1) * 2 - 1) * R), -1, 6));
  const dist = new DataTexture(field, N, N, RedFormat, HalfFloatType); dist.minFilter = dist.magFilter = LinearFilter; dist.needsUpdate = true;
  const seaU = { uDist: { value: dist }, uT: { value: 0 }, uNight: { value: 0 } };
  const seaMat = new MeshLambertMaterial({ color: "#fff" });
  seaMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, seaU);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position.xz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec2 vW; uniform sampler2D uDist; uniform float uT, uNight;
      vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }`).replace("#include <color_fragment>", `
      float d = texture2D(uDist, vW / ${(2 * R).toFixed(1)} + .5).r;
      float a = atan(vW.y, vW.x), w = sin(a * 23. + uT * .5) * .025 + sin(a * 41. - uT * .33) * .018;
      float lap = sin(uT * .8 + a * 3.) * .035;
      vec3 deep = lin(vec3(.169,.549,.596)), sea = lin(vec3(.235,.663,.690)), mid = lin(vec3(.416,.796,.765)), shal = lin(vec3(.651,.894,.839));
      vec3 c = mix(sea, deep, smoothstep(1.6, 5.5, d));
      c = mix(c, mix(sea, mid, .55), 1. - smoothstep(.98, 1.0, d + w * 1.6));
      c = mix(c, mid, 1. - smoothstep(.68, .70, d + w));
      c = mix(c, shal, 1. - smoothstep(.45, .47, d + w + lap * .6));
      float f = d + w * .7 + lap; c = mix(c, vec3(.93, .98, .95), (1. - smoothstep(.0, .022, abs(f - .335))) * .85);
      // long soft swell and small crests
      float sw = sin(vW.x * 1.3 + vW.y * 2.1 + uT * .6) * .5 + sin(vW.x * -2.2 + vW.y * 1.2 - uT * .45) * .5; c *= 1. + sw * .035;
      vec2 g = vec2(vW.x * 1.1 + sin(vW.y * 1.7) * .3, vW.y * 2.3), id = floor(g); float rnd = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5);
      vec2 q = fract(g) - .5; float arc = abs(q.y + q.x * q.x * 1.6 - .08 * sin(uT * .7 + rnd * 6.)); float on = step(.8, rnd) * smoothstep(.0, .6, sin(uT * .5 + rnd * 40.) + .35);
      c = mix(c, vec3(.85, .97, .95), (1. - smoothstep(.02, .055, arc)) * smoothstep(.36, .2, abs(q.x)) * on * smoothstep(1.0, 1.3, d) * .4);
      diffuseColor.rgb = c;`);
  };
  const seaGeo = new CircleGeometry(60, 48); seaGeo.rotateX(-Math.PI / 2);
  const sea = new Mesh(seaGeo, seaMat); sea.position.y = -0.02; sea.receiveShadow = true; scene.add(sea);

  // ── land: beach, tiles, everything that stands still ──
  const land = new Batch(), decor = new Batch(), piece = new Batch(), rim = new Batch();
  const ringPts = (h, r, y, k = 6, jag = 0) => { const out = [], rnd = rng(h.id * 31 + Math.round(r * 100)); for (let i = 0; i < k * 3; i += 1) { const a = (i / (k * 3)) * TAU - Math.PI / 6, f = i % 3 ? 0.94 : 1; const rr = r * f * (1 + (rnd() - 0.5) * jag); out.push([h.x + Math.cos(a) * rr, y, h.z + Math.sin(a) * rr]); } return out; };
  const fan = (h, a, b, c0) => a.forEach((p, i) => { const j = (i + 1) % a.length; if (!b) land.tri([h.x, p[1], h.z], a[j], p, c0); else land.quad(p, a[j], b[j], b[i], c0); });
  HEX.forEach((h) => { // the beach: a flat sand plate under every tile that slopes into the water
    const a = ringPts(h, 1.19, 0.105, 6, 0.03), b = ringPts(h, 1.3, 0.05, 6, 0.05), c = ringPts(h, 1.42, -0.06, 6, 0.04);
    // the plate, left out where it would lie under the middle of a tile (a clay pit is dug deeper than the beach)
    const under = (x, z) => HEX.some((o) => inHexN(x - o.x, z - o.z) < 0.8), sand = col(P.sand);
    a.forEach((p, i) => { const n = a[(i + 1) % a.length], at = (e, r) => [h.x + (e[0] - h.x) * r, 0.105, h.z + (e[2] - h.z) * r]; for (let k = 0; k < 6; k += 1) { const r0 = 0.68 + k * 0.32 / 6, r1 = r0 + 0.32 / 6, A = at(p, r0), B = at(n, r0), C = at(n, r1), D = at(p, r1); if (!under((A[0] + C[0]) / 2, (A[2] + C[2]) / 2)) land.quad(A, B, C, D, sand); } }); fan(h, a, b, mixc(P.sand, P.sand2, 0.35)); fan(h, b, c, col(P.sand2));
  });
  const TILE = { wood: P.forest, sheep: P.pasture, wheat: P.wheat, brick: P.terra, ore: P.slate, desert: P.desert };
  const K = 12, RT = 0.955;
  const robbed = (h) => h.id === POS.robberHexId;
  const tileCol = (h, lx, lz, y) => {
    const [base, dk, lt] = TILE[h.resource], n = Math.sin(lx * 17.3 + lz * 9.1 + h.id) * 0.5 + Math.sin(lz * 23.7 - lx * 5.3) * 0.5;
    let c = mixc(base, n > 0 ? lt : dk, Math.abs(n) * 0.13 + clamp((y - 0.07) * 1.6, 0, 0.3) * (n > 0 ? 1 : 0.4));
    if (h.resource === "brick") { const PIT = pitOf(h), r = Math.hypot((lx - PIT.x) / 1.15, lz - PIT.z); if (r < 0.13) c = col("#8A4528"); else if (r < 0.2) c = col("#A8502F"); else if (r < 0.27) c = col("#C0623F"); }
    if (robbed(h)) c.lerp(col("#2B3438"), 0.42);
    return c;
  };
  HEX.forEach((h) => {
    const cor = [0, 1, 2, 3, 4, 5].map((i) => { const a = (60 * i - 30) * Math.PI / 180; return [Math.cos(a) * RT, Math.sin(a) * RT]; });
    for (let s = 0; s < 6; s += 1) {
      const A = cor[s], B = cor[(s + 1) % 6], pt = (i, j) => { const x = (A[0] * (i - j) + B[0] * j) / K, z = (A[1] * (i - j) + B[1] * j) / K; return [h.x + x, ground(h, x, z), h.z + z]; };
      const tri = (a, b, c) => land.tri(a, b, c, tileCol(h, (a[0] + b[0] + c[0]) / 3 - h.x, (a[2] + b[2] + c[2]) / 3 - h.z, (a[1] + b[1] + c[1]) / 3 - TOP));
      for (let i = 0; i < K; i += 1) for (let j = 0; j <= i; j += 1) { tri(pt(i, j), pt(i + 1, j + 1), pt(i + 1, j)); if (j < i) tri(pt(i, j), pt(i, j + 1), pt(i + 1, j + 1)); }
      const o = 1.02, lo = (p) => [h.x + p[0] * o, 0.09, h.z + p[1] * o], hi = (p) => [h.x + p[0], TOP, h.z + p[1]];
      land.quad(hi(A), hi(B), lo(B), lo(A), mixc(P.sand2, TILE[h.resource][1], 0.35));
    }
  });

  // placing things on a tile: free = away from the number, the sides and the worked land of towns
  const townAt = (h) => h.nodes.map((id) => NODE[id]).filter((n) => n.structure);
  const freeAt = (h, x, z, r, used, { mid = 0.36, side = 0.13, town = 0.62, tall = 0 } = {}) => {
    if (Math.hypot(x, z) < mid || 1 - inHexN(x, z) < side) return false;
    if (townAt(h).some((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) < town)) return false;
    if (robbed(h) && Math.hypot(x - ROB.x, z - ROB.z) < 0.32) return false;
    if (tall && hidesRoad(h.x + x, h.z + z, r, tall)) return false;
    return !used.some((u) => Math.hypot(u.x - x, u.z - z) < u.r + r);
  };
  // tall things stay out of the way of the roads: not beside one, and not right in front of one as seen from the starting view
  const roadPts = G.edges.filter((e) => e.owner != null).flatMap((e) => { const [A, B] = e.nodes.map((i) => NODE[i]); return [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => [A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t]); });
  const hc = Math.cos(HOME.yaw), hs = Math.sin(HOME.yaw);
  const hidesRoad = (x, z, r, tall) => roadPts.some(([a, b]) => { const dx = x - a, dz = z - b, side = dx * hc - dz * hs, front = dx * hs + dz * hc; return Math.hypot(dx, dz) < r + 0.1 || (Math.abs(side) < r + 0.03 && front > 0 && front < tall); });
  const ROB = { x: 0.42, z: -0.08 };
  const scatter = (h, count, r, seed, opt) => { const rnd = rng(h.id * 977 + seed), out = [], used = opt?.used || []; for (let t = 0; t < 700 && out.length < count; t += 1) { const x = (rnd() * 2 - 1) * 0.86, z = (rnd() * 2 - 1) * 0.95; if (!freeAt(h, x, z, r, used, opt)) continue; const p = { x, z, r, k: rnd(), a: rnd() * TAU }; used.push(p); out.push(p); } return out; };
  const pines = [], trees = [], grain = [], sheep = [];
  const put = (list, h, p, s, tint = 1) => list.push({ m: M(h.x + p.x, ground(h, p.x, p.z) - 0.01, h.z + p.z, p.a, s), tint: tint * (robbed(h) ? 0.62 : 1) });
  HEX.forEach((h) => {
    const rnd = rng(h.id + 5), used = [], dim = (c) => (robbed(h) ? mixc(c, "#2B3438", 0.42) : col(c));
    if (h.resource === "wood") {
      scatter(h, 13, 0.1, 1, { used, side: 0.13, mid: 0.42, tall: 0.42 }).forEach((p) => put(pines, h, p, 0.85 + p.k * 0.5, 0.9 + p.k * 0.2));
      scatter(h, 6, 0.1, 2, { used, side: 0.14, mid: 0.42, tall: 0.32 }).forEach((p) => put(trees, h, p, 0.8 + p.k * 0.35, 0.86 + p.k * 0.16));
    }
    if (h.resource === "sheep") {
      scatter(h, 2, 0.12, 3, { used, tall: 0.32 }).forEach((p) => put(trees, h, p, 0.8 + p.k * 0.2, 1.06));
      scatter(h, 5, 0.12, 4, { used, side: 0.2 }).forEach((p) => sheep.push({ h, ...p }));
      scatter(h, 4, 0.05, 5, { used }).forEach((p) => decor.add(ico(0.05, 0), M(h.x + p.x, ground(h, p.x, p.z) + 0.015, h.z + p.z, p.a, [1.3, 0.8, 1]), dim("#7FA04C")));
    }
    if (h.resource === "wood") {
      scatter(h, 3, 0.05, 21, { used, mid: 0.3 }).forEach((p) => { decor.add(cyl(0.026, 0.034, 0.05, 7), M(h.x + p.x, ground(h, p.x, p.z) + 0.02, h.z + p.z), (x, y) => dim(y > 0.024 ? "#E3C796" : "#8A6440")); });
      scatter(h, 1, 0.13, 22, { used, mid: 0.24, side: 0.2 }).forEach((p) => { const y = ground(h, p.x, p.z); [[-1, 0], [0, 0], [1, 0], [-0.5, 1], [0.5, 1]].forEach(([i, j]) => decor.add(cyl(0.024, 0.024, 0.19, 7), M(h.x + p.x + i * 0.05, y + 0.024 + j * 0.041, h.z + p.z, [Math.PI / 2, 0, 0]), (x, Y) => dim(Math.abs(Y) > 0.094 ? "#EBCF9C" : "#A87748"))); });
    }
    if (h.resource === "sheep") {
      scatter(h, 16, 0.035, 23, { used, mid: 0.12, side: 0.09 }).forEach((p, i) => { const y = ground(h, p.x, p.z), c = ["#FFFFFF", "#FFD95A", "#F08FA8", "#FFFFFF", "#C9A2F0"][i % 5]; [[0, 0], [0.035, 0.018], [-0.02, 0.032]].forEach(([a, b]) => { decor.add(cone(0.004, 0.036, 3), M(h.x + p.x + a, y + 0.016, h.z + p.z + b), dim("#6FA04A")); decor.add(cone(0.014, 0.014, 5), M(h.x + p.x + a, y + 0.036, h.z + p.z + b, [Math.PI, 0, 0]), dim(c)); }); });
      scatter(h, 3, 0.06, 24, { used, mid: 0.25 }).forEach((p) => { decor.add(ico(0.04 + p.k * 0.02, 0), M(h.x + p.x, ground(h, p.x, p.z) + 0.01, h.z + p.z, p.a, [1.3, 0.75, 1]), dim("#B9B7A8")); decor.add(ico(0.024, 0), M(h.x + p.x + 0.055, ground(h, p.x, p.z) + 0.008, h.z + p.z + 0.02, p.a), dim("#A3A294")); });
    }
    if (h.resource === "wheat") { // rows of standing grain, a mown strip, sheaves
      const an = (h.id % 3) * Math.PI / 3 + 0.12, cx = Math.cos(an), sz = Math.sin(an);
      const inField = (x, z, m = 0.1) => 1 - inHexN(x, z) > m && !townAt(h).some((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) < 0.6);
      for (let i = -9; i <= 9; i += 1) for (let k = -16; k < 16; k += 1) {
        const v = i * 0.093, u = (k + 0.5) * 0.058, at = (U, V) => [cx * U - sz * V, sz * U + cx * V], [x, z] = at(u, v), mown = i === 3 || i === -4;
        if (!inField(x, z, 0.07)) continue;
        const q = (U, V) => { const [X, Z] = at(U, V); return [h.x + X, ground(h, X, Z) + 0.007, h.z + Z]; }; // the soft strip of soil under a row
        decor.quad(q(u - 0.03, v - 0.02), q(u - 0.03, v + 0.02), q(u + 0.03, v + 0.02), q(u + 0.03, v - 0.02), dim(mown ? "#F3DB9C" : "#D2A548"));
        if (!mown && Math.hypot(x, z) > 0.24) grain.push({ m: M(h.x + x + (rnd() - 0.5) * 0.016, ground(h, x, z), h.z + z + (rnd() - 0.5) * 0.016, rnd() * 6, 0.85 + rnd() * 0.35), tint: (0.92 + rnd() * 0.12) * (robbed(h) ? 0.62 : 1) });
      }
      scatter(h, 1, 0.1, 6, { used, mid: 0.42, tall: 0.32 }).forEach((p) => put(trees, h, p, 0.85, 1));
      [[3, -0.3], [3, 0.35], [-4, 0.1]].forEach(([i, u]) => { const v = i * 0.093, x = cx * u - sz * v, z = sz * u + cx * v; if (1 - inHexN(x, z) > 0.12 && freeAt(h, x, z, 0, [], { mid: 0.3 })) decor.add(cone(0.045, 0.11, 6), M(h.x + x, ground(h, x, z) + 0.05, h.z + z), dim("#E5B85A")); });
    }
    if (h.resource === "brick") {
      const PIT = pitOf(h); used.push({ ...PIT, r: 0.3 });
      scatter(h, 3, 0.09, 7, { used, tall: 0.35 }).forEach((p) => put(pines, h, p, [0.7, 0.85 + p.k * 0.2, 0.7][0], 1.05));
      scatter(h, 5, 0.07, 8, { used }).forEach((p) => decor.add(ico(0.05 + p.k * 0.03, 0), M(h.x + p.x, ground(h, p.x, p.z) + 0.01, h.z + p.z, p.a, [1.2, 0.75, 1]), dim(p.k > 0.5 ? "#C0623F" : "#D8805C")));
      scatter(h, 2, 0.12, 25, { used, mid: 0.24, side: 0.16 }).forEach((p, q) => { const y = ground(h, p.x, p.z); for (let j = 0; j < 3; j += 1) for (let i = 0; i < (j < 2 ? 8 : 3); i += 1) decor.add(box(0.066, 0.03, 0.033), M(h.x + p.x + ((i % 2) - 0.5) * 0.07, y + 0.012 + j * 0.032, h.z + p.z + (Math.floor(i / 2) - 1.5) * 0.037), dim((i * 3 + j + q) % 4 < 2 ? "#E08A5E" : (i + j) % 2 ? "#CB6A42" : "#B95434")); });
      // a ladder into the pit
      decor.add(box(0.02, 0.3, 0.012), M(h.x + PIT.x + 0.11, TOP - 0.03, h.z + PIT.z - 0.03, [0, 0, -0.5]), "#8A6038"); decor.add(box(0.02, 0.3, 0.012), M(h.x + PIT.x + 0.11, TOP - 0.03, h.z + PIT.z + 0.04, [0, 0, -0.5]), "#8A6038");
      for (let i = 0; i < 4; i += 1) decor.add(box(0.014, 0.012, 0.08), M(h.x + PIT.x + 0.06 + i * 0.033, TOP - 0.12 + i * 0.06, h.z + PIT.z + 0.005), "#A57A50");
    }
    if (h.resource === "ore") {
      const cand = [[-0.36, -0.46, 0.33, 0.92], [0.34, -0.5, 0.3, 0.78], [0.6, -0.12, 0.22, 0.5], [-0.6, 0.02, 0.22, 0.44], [-0.36, 0.46, 0.2, 0.32], [0.4, 0.44, 0.2, 0.34]];
      cand.forEach(([x, z, r, hh], i) => {
        const near = Math.min(9, ...townAt(h).map((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z))); if (near < 0.66) return; if (hidesRoad(h.x + x, h.z + z, r * 0.6, hh * 0.55)) hh *= 0.6;
        const f = near < 0.66 ? 0.72 : 1, g = cone(r * f, hh * f, 8, 9), a = g.attributes.position, H = hh * f;
        for (let k = 0; k < a.count; k += 1) { const X = a.getX(k), Y = a.getY(k), Z = a.getZ(k), t = Math.atan2(Z, X), q = 1 + 0.2 * Math.sin(t * 3 + h.id + i * 2) * (Y > H * 0.45 ? 0.3 : 1) + 0.07 * Math.sin(Y * 25 + t * 5) + 0.07 * (k % 2 ? 1 : -1) * (Y < H * 0.42 ? 1 : 0) * (Math.floor((Y / H + 0.5) * 9.01) % 2 ? 1 : -0.4); a.setXYZ(k, X * q, Y, Z * q); }
        decor.add(g, M(h.x + x, TOP + H / 2 - 0.03, h.z + z, i * 1.1 + h.id), (X, Y, Z) => { const t = Y / H + 0.5; return dim(t > 0.66 + 0.09 * Math.sin(Math.atan2(Z, X) * 3 + i) ? "#F7FAFC" : ["#76869A", "#8A9AAD", "#7D8DA0", "#98A7B8", "#8595A8", "#A8B5C4", "#93A2B4", "#B0BCC9", "#A3B1C0"][Math.min(8, Math.floor(t * 9))]); });
      });
      // bare rock with some grain: slabs, cracks, moss and grit
      const flatAt = (x, z, up) => [h.x + x, ground(h, x, z) + up, h.z + z], free = (x, z) => 1 - inHexN(x, z) > 0.06 && !townAt(h).some((n) => Math.hypot(h.x + x - n.x, h.z + z - n.z) < 0.5), R2 = rng(h.id * 53 + 2), any = () => [(R2() * 2 - 1) * 0.84, (R2() * 2 - 1) * 0.92];
      for (let i = 0; i < 26; i += 1) { const [x, z] = any(), r = 0.05 + R2() * 0.075, k = 6, a0 = R2() * 6; if (!free(x, z)) continue; const c = dim(["#A9B5C2", "#7F8FA3", "#9FAF9A", "#B4BECA", "#8796A9"][i % 5]), pt = (j) => { const a = a0 + (j / k) * TAU, q = r * (0.7 + 0.4 * Math.abs(Math.sin(j * 2.3 + i))); return flatAt(x + Math.cos(a) * q * 1.3, z + Math.sin(a) * q, 0.008); }; if (!free(x + r, z) || !free(x - r, z) || !free(x, z + r) || !free(x, z - r)) continue; for (let j = 0; j < k; j += 1) decor.tri(flatAt(x, z, 0.009 + (i % 5 === 3 ? 0.014 : 0)), pt(j + 1), pt(j), c); }
      for (let i = 0; i < 9; i += 1) { let [x, z] = any(), a = R2() * 6; for (let j = 0; j < 4; j += 1) { const x2 = x + Math.cos(a) * 0.07, z2 = z + Math.sin(a) * 0.07, w = 0.006 * (1 - j / 5), nx = -Math.sin(a) * w, nz = Math.cos(a) * w; if (!free(x, z) || !free(x2, z2)) break; decor.quad(flatAt(x + nx, z + nz, 0.011), flatAt(x2 + nx, z2 + nz, 0.011), flatAt(x2 - nx, z2 - nz, 0.011), flatAt(x - nx, z - nz, 0.011), dim("#64748A")); x = x2; z = z2; a += (R2() - 0.5) * 1.5; } }
      for (let i = 0; i < 70; i += 1) { const [x, z] = any(); if (free(x, z)) decor.add(cone(0.009 + R2() * 0.012, 0.016 + R2() * 0.012, 4), M(...flatAt(x, z, 0.006), R2() * 6), dim(i % 3 ? "#8493A6" : "#B9C3CE")); }
      scatter(h, 6, 0.06, 9, { used: cand.map(([x, z, r]) => ({ x, z, r: r * 0.8 })), side: 0.09 }).forEach((p) => decor.add(ico(0.045 + p.k * 0.035, 0), M(h.x + p.x, ground(h, p.x, p.z) + 0.01, h.z + p.z, p.a, [1.2, 0.8, 1]), dim(p.k > 0.5 ? "#A9B5C2" : "#7C8B9C")));
    }
    if (h.resource === "desert") {
      scatter(h, 4, 0.12, 10, { used, mid: 0.2 }).forEach((p) => { for (let i = 0; i < 7; i += 1) decor.add(cone(0.02, 0.17, 3), M(h.x + p.x + Math.cos(i * 0.9) * 0.035, ground(h, p.x, p.z) + 0.06, h.z + p.z + Math.sin(i * 0.9) * 0.035, [Math.sin(i * 0.9) * 0.7, 0, -Math.cos(i * 0.9) * 0.7]), i % 2 ? "#6FA06A" : "#8CB87C"); });
      scatter(h, 2, 0.12, 11, { used, mid: 0.2 }).forEach((p) => { const y = ground(h, p.x, p.z), X = h.x + p.x, Z = h.z + p.z; decor.add(cyl(0.032, 0.036, 0.3, 7), M(X, y + 0.14, Z), "#5F9A5C"); decor.add(ico(0.033), M(X, y + 0.29, Z), "#78B070"); decor.add(cyl(0.02, 0.02, 0.1, 6), M(X + 0.055, y + 0.15, Z, [0, 0, 1.57]), "#5F9A5C"); decor.add(cyl(0.02, 0.022, 0.1, 6), M(X + 0.1, y + 0.19, Z), "#78B070"); });
      scatter(h, 6, 0.08, 12, { used, mid: 0.15 }).forEach((p) => decor.add(ico(0.04 + p.k * 0.05, 0), M(h.x + p.x, ground(h, p.x, p.z) + 0.01, h.z + p.z, p.a, [1.3, 0.7, 1]), "#D9BA82"));
    }
  });

  // each town gets one workshop of its surroundings, a city two (a mine is there anyway)
  const mills = [], kilns = []; let farms = 0;
  NODE.filter((n) => n.structure).forEach((n) => { const c = n.adjacentHexes.filter((i) => HEX[i].resource !== "desert"), o = c.map((_, i) => c[(i + n.id) % c.length]).sort((a, b) => (HEX[a].resource === "ore") - (HEX[b].resource === "ore")); n.shop = o[0]; n.shop2 = n.structure === "city" ? o[1] : null; });
  // ── worked land: one patch per town and tile, in the corner toward the town (as in the 2D living board) ──
  NODE.filter((n) => n.structure).forEach((n) => n.adjacentHexes.forEach((id) => {
    const h = HEX[id], dx = h.x - n.x, dz = h.z - n.z, L = Math.hypot(dx, dz), a0 = Math.atan2(dz, dx), big = n.structure === "city", rho = big ? 0.68 : 0.6, rnd = rng(n.id * 71 + id);
    const at = (r, a) => { const X = n.x + Math.cos(a0 + a) * r, Z = n.z + Math.sin(a0 + a) * r; return [X, ground(h, X - h.x, Z - h.z) + 0.012, Z]; }, dim = (c) => (robbed(h) ? mixc(c, "#2B3438", 0.42) : col(c));
    const base = { wheat: mixc(P.wheat[0], "#966C3A", 0.38), sheep: "#C6E48E", wood: mixc(P.forest[0], "#A08A56", 0.5), brick: mixc(P.terra[0], "#E8A470", 0.55), ore: mixc(P.slate[0], "#D4CEC0", 0.6) }[h.resource];
    if (!base || L > 1.1) return;
    const rad = (a) => rho * (1 - 0.08 * Math.cos(a * 5 + n.id)), W = 0.9, k = 9;
    for (let i = 0; i < k; i += 1) for (let j = 0; j < 4; j += 1) { const a = -W + (i / k) * 2 * W, b = -W + ((i + 1) / k) * 2 * W, r = (q, f) => 0.16 + (rad(q) - 0.16) * f; land.quad(at(r(a, j / 4), a), at(r(b, j / 4), b), at(r(b, (j + 1) / 4), b), at(r(a, (j + 1) / 4), a), mixc(dim(base), "#fff", ((i + j) % 2) * 0.05)); }
    const on = (r, a, up = 0) => { const p = at(r, a); return [p[0], p[1] + up, p[2]]; };
    { const T = (r, a, y = 0) => M(...on(r, a, -0.012), -a0 - a + y); if (h.resource !== "sheep" && h.resource !== "ore") fence(decor, T(rho + 0.03, 0.5, Math.PI / 2), 4); }
    if (h.resource === "wheat") for (let i = 0; i < 9; i += 1) for (let j = 0; j < 8; j += 1) { const u = 0.36 + j * 0.045, v = (i - 4) * 0.068, r = Math.hypot(u, v), a = Math.atan2(v, u); if (r > rho - 0.03 || r < (big ? 0.47 : 0.4) || Math.abs(a) > 0.8 || (n.shop === id && Math.hypot(r * Math.cos(a - (big ? 0.5 : 0.12)) - 0.53, r * Math.sin(a - (big ? 0.5 : 0.12))) < 0.13)) continue; grain.push({ m: M(...on(r, a, -0.01), rnd() * 6, 0.62 + rnd() * 0.15), tint: 1.05 * (robbed(h) ? 0.62 : 1) }); }
    if (n.shop === id || n.shop2 === id) { const p = on(h.resource === "ore" ? 0.5 : 0.53, h.resource === "ore" ? 0.62 : big ? 0.5 : 0.12, -0.012), w = workshop(decor, h.resource, M(p[0], p[1], p[2], HOME.yaw + ((n.id % 3) - 1) * 0.25), colorOf(n.owner), h.resource === "wheat" && farms++ % 2); if (w.sail) mills.push(w.sail); if (w.smoke) kilns.push(w.smoke); }
    if (h.resource === "sheep") { for (let i = 0; i <= 13; i += 1) { if (i === 5 || i === 6) continue; const a = -W + (i / 13) * 2 * W; decor.add(ico(0.04 + rnd() * 0.015, 0), M(...on(rad(a), a, 0.02), rnd() * 6), dim(i % 2 ? "#5E8F3E" : "#6FA04A")); } sheep.push({ h, pen: 1, x: at(0.5, -0.32)[0] - h.x, z: at(0.5, -0.32)[2] - h.z, k: rnd(), a: rnd() * 6 }); }
    if (h.resource === "wood") { [[0.5, -0.62], [0.56, -0.12], [0.46, 0.72]].forEach(([r, a]) => { decor.add(cyl(0.028, 0.034, 0.05, 7), M(...on(r, a, 0.02)), (x, y) => dim(y > 0.024 ? "#E3C796" : "#8A6440")); });
      [[-1, 0], [0, 0], [1, 0], [-0.5, 1], [0.5, 1], [0, 2]].forEach(([i, j]) => { const p = on(0.51, -0.36, 0.024 + j * 0.04), t = a0 + Math.PI / 2; decor.add(cyl(0.024, 0.024, 0.16, 7), M(p[0] + Math.cos(t) * i * 0.05, p[1], p[2] + Math.sin(t) * i * 0.05, [0, -a0, Math.PI / 2]), (x, y) => dim(Math.abs(y) > 0.079 ? "#EBCF9C" : "#A87748")); }); }
    if (h.resource === "brick") { [[0, 3], [1, 2], [2, 1]].forEach(([j, c]) => { for (let i = 0; i < c; i += 1) { const p = on(0.52, -0.38, 0.02 + j * 0.036), t = a0 + Math.PI / 2, o = (i - (c - 1) / 2) * 0.07; decor.add(box(0.05, 0.033, 0.065), M(p[0] + Math.cos(t) * o, p[1], p[2] + Math.sin(t) * o, -a0), dim((i + j) % 2 ? "#D9774E" : "#C25F38")); } }); }
    if (h.resource === "ore") { // a mine in the hillside by the town, its mouth to the open tile
      const C = Math.cos(a0), D = Math.sin(a0), R1 = (r, side, up) => { const q = on(r, 0, up); return [q[0] - D * side, q[1], q[2] + C * side]; }, y = -a0 + Math.PI / 2, F = 0.6;
      [[0.52, 0, 0.115, 1.1], [0.51, 0.09, 0.08, 0.9], [0.52, -0.095, 0.075, 0.9]].forEach(([r, w, k, u], i) => decor.add(ico(k, 1), M(...R1(r, w, 0), y + i, [1.05, u, 0.95]), (X, Y) => dim(Y > k * 0.45 ? "#A9B5C1" : Y > 0 ? "#8C96A0" : "#76808B")));
      decor.add(box(0.088, 0.115, 0.05), M(...R1(F - 0.012, 0, 0.055), y), "#1E1A18"); [-1, 1].forEach((s) => decor.add(box(0.022, 0.135, 0.03), M(...R1(F + 0.012, s * 0.054, 0.06), y), "#8A6038")); decor.add(box(0.15, 0.026, 0.036), M(...R1(F + 0.012, 0, 0.135), y), "#A5754A");
      { const O = 0.68; // rails and an ore cart
        [-1, 1].forEach((s) => decor.add(box(0.2, 0.01, 0.009), M(...R1(F + 0.115, s * 0.027, 0.012), -a0), "#5A5F66")); for (let i = 0; i < 6; i += 1) decor.add(box(0.014, 0.008, 0.082), M(...R1(F + 0.035 + i * 0.032, 0, 0.003), -a0), "#8A6038");
        decor.add(cyl(0.05, 0.036, 0.05, 4), M(...R1(O, 0, 0.055), -a0 + Math.PI / 4), "#7A5636"); decor.add(box(0.078, 0.01, 0.078), M(...R1(O, 0, 0.08), -a0), "#4E4A46"); [[0, 0, 0.026], [0.02, 0.014, 0.018], [-0.02, -0.012, 0.018]].forEach(([u, w, r]) => decor.add(ico(r, 0), M(...R1(O + u, w, 0.092), 1), dim("#C3CEDB")));
        [-1, 1].forEach((s) => [-0.022, 0.022].forEach((u) => decor.add(cyl(0.013, 0.013, 0.008, 7), M(...R1(O + u, s * 0.03, 0.026), [Math.PI / 2, 0, a0]), "#3A3E44"))); }
      for (let i = 0; i < 9; i += 1) { const q = on(0.45 + rnd() * 0.15, (rnd() - 0.5) * 1.6, 0.008); decor.add(ico(0.014 + rnd() * 0.012), M(...q), dim("#9AA5B0")); } }
  }));

  // ── pieces ──
  const STY = { A: newStyle(), B: newStyle() }, towns = NODE.filter((n) => n.structure);
  G.edges.forEach((e) => { if (e.owner == null) return; const [A, B] = e.nodes.map((i) => NODE[i]); road(piece, rim, M((A.x + B.x) / 2, TOP + 0.075, (A.z + B.z) / 2, -Math.atan2(B.z - A.z, B.x - A.x)), 0.8, colorOf(e.owner)); });
  towns.forEach((n) => { n.side = NODE[n.neighbors[0]] && n.neighbors.some((i) => Math.abs(NODE[i].x - n.x) < 0.01 && NODE[i].z < n.z) ? 1 : -1; ["A", "B"].forEach((k) => buildPlace(STY[k], k, n, n.side, HOME.yaw, TOP + 0.012, colorOf(n.owner))); }); // side: which way its three roads point
  const rh = HEX[POS.robberHexId]; robber(piece, rim, M(rh.x + ROB.x, ground(rh, ROB.x, ROB.z) - 0.01, rh.z + ROB.z, 0.15));

  // ── harbours: two jetties from the corners to a landing, the sign floats above it ──
  const signs = [], plank = (A, B) => { const dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz), n = Math.round(L / 0.075), y = -Math.atan2(dz, dx); for (let i = 0; i <= n; i += 1) { const t = i / n; decor.add(box(0.06, 0.022, 0.13), M(A[0] + dx * t, 0.125, A[1] + dz * t, y), i % 2 ? "#B08A5C" : "#9C7850"); } [0.35, 0.68, 1].forEach((t) => [-1, 1].forEach((s) => decor.add(cyl(0.017, 0.02, 0.22, 5), M(A[0] + dx * t - (dz / L) * s * 0.07, 0.07, A[1] + dz * t + (dx / L) * s * 0.07), "#6E5238"))); };
  POS.ports.forEach((p) => {
    const [A, B] = p.nodes.map((i) => NODE[i]), h = HEX[G.edges[p.edgeId].hexIds[0]], mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, L = Math.hypot(mx - h.x, mz - h.z), nx = (mx - h.x) / L, nz = (mz - h.z) / L, ex = mx + nx * 0.66, ez = mz + nz * 0.66;
    [A, B].forEach((n) => { const s = 0.2; plank([n.x + nx * 0.1 + (mx - n.x) * 0.08, n.z + nz * 0.1 + (mz - n.z) * 0.08], [ex + (n.x - mx) * s, ez + (n.z - mz) * s]); });
    { const q = POS.ports.indexOf(p), X = ex + nx * 0.02, Z = ez + nz * 0.02; for (let i = -2; i <= 2; i += 1) decor.add(box(0.075, 0.024, 0.2), M(X + (-nz) * i * 0.08, 0.128, Z + nx * i * 0.08, -Math.atan2(nx, -nz)), i % 2 ? "#B08A5C" : "#9C7850"); (q % 2 ? barrel : crate)(decor, M(X - nz * 0.13, 0.14, Z + nx * 0.13, 0.4)); crate(decor, M(X + nz * 0.12, 0.14, Z - nx * 0.12, 0.8), 0.85); }
    signs.push({ type: p.type, x: mx + nx * 0.78, z: mz + nz * 0.78 });
  });

  const mk = (b, mat, cast = true) => { const m = new Mesh(b.build(), mat); m.castShadow = cast; m.receiveShadow = cast; scene.add(m); return m; };
  mk(land, lambert); mk(decor, lambert); mk(piece, lambert);
  const lampMat = new MeshBasicMaterial({ color: "#FFF3C4" });
  const rimMat = new MeshBasicMaterial({ color: "#FBF6EA", side: BackSide }), winMat = new MeshBasicMaterial({ color: "#2A2420" });
  mk(rim, rimMat, false);
  Object.values(STY).forEach((s) => { s.smoke.push(...kilns); s.mesh = [mk(s.b, lambert), mk(s.rim, rimMat, false), mk(s.win, winMat, false), mk(s.lamp, lampMat, false)]; });
  let style = params.get("style") === "B" ? "B" : "A", chimneys = STY[style].smoke;
  const inst = (geo, list, cast = true) => { const m = new InstancedMesh(geo, lambert, list.length); const c = new Color(); list.forEach((t, i) => { m.setMatrixAt(i, t.m); m.setColorAt(i, c.setScalar(t.tint ?? 1)); }); m.castShadow = cast; m.receiveShadow = cast; m.frustumCulled = false; scene.add(m); return m; };
  inst(pineGeo(), pines); inst(treeGeo(), trees); inst(grainGeo(), grain, false);
  sheep.forEach((s) => { s.m = M(); });
  const flock = inst(sheepGeo(), sheep, false);

  // ── life: wagons between towns, boats, smoke; soft blobs as their shadow ──
  const people = towns.flatMap((n) => Array.from({ length: n.structure === "city" ? 4 : 2 }, (_, i) => ({ n, i, k: i * 0.37 + rng(n.id * 9)() }))), hens = towns.filter((n) => n.structure !== "city").flatMap((n) => [0, 1, 2].map((i) => ({ n, i, k: rng(n.id * 5 + i)() }))), cats = towns.filter((n) => n.id % 2 || n.structure === "city");
  const crowd = (geo, list, tint) => { const m = new InstancedMesh(geo, lambert, Math.max(1, list.length)), c = new Color(); list.forEach((o, i) => m.setColorAt(i, c.set(tint(o, i)))); m.frustumCulled = false; scene.add(m); return m; };
  const folk = crowd(villagerGeo(), people, (o, i) => ["#FFD9A0", "#BFE3F2", "#F6B8B0", "#D9F0B4", "#E3CCF5"][i % 5]), poultry = crowd(henGeo(), hens, (o) => (o.k > 0.5 ? "#FFFFFF" : "#D99A5E")), cat = crowd(catGeo(), cats, (o, i) => ["#E89A4C", "#5A5650", "#FFFFFF"][i % 3]), sails = crowd(sailGeo(), mills, () => "#fff");
  const local = (n, x, z, y = 0) => { const c = Math.cos(HOME.yaw), s = Math.sin(HOME.yaw), X = x * n.side; return [n.x + X * c + z * s, TOP + 0.024 + y, n.z - X * s + z * c]; }; // a point of a town's own frame
  cats.forEach((n, i) => cat.setMatrixAt(i, M(...local(n, n.structure === "city" ? -0.2 : 0.09, n.structure === "city" ? 0.245 : 0.1), 1 + n.id, 1.25)));
  const flagU = { value: 0 }, flagMat = new MeshLambertMaterial({ vertexColors: true });
  flagMat.onBeforeCompile = (s) => { s.uniforms.uT = flagU; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT;").replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat fw = position.x * 7.; transformed.z += sin(position.x * 48. - uT * 6. + instanceMatrix[3].x) * .016 * fw; transformed.y -= position.x * .12 + sin(position.x * 30. - uT * 5.) * .004 * fw;"); };
  const flags = new InstancedMesh(flagGeo(), flagMat, Math.max(1, STY.A.flags.length)); flags.frustumCulled = false; scene.add(flags); { const c = new Color(); STY.A.flags.forEach(([, k], i) => flags.setColorAt(i, c.set(k))); }
  const walks = findWalks();
  const wagons = walks.map((w, i) => { const m = new Mesh(wagonGeo(colorOf(w.seat), i), lambert); scene.add(m); return { ...w, m, d: w.L * [0.3, 0.55, 0.72, 0.4][i % 4], dir: i % 2 ? -1 : 1 }; });
  const many = (geo, n) => { const m = new InstancedMesh(geo, lambert, n); m.frustumCulled = false; scene.add(m); return m; }, wheels = many(wheelGeo(), wagons.length * 4), legs = many(legGeo(), wagons.length * 4);
  const boats = [["#FCF8EE", 5.75, 0.5, 0.05], [SEATS.red.base, 6.0, -2.3, -0.04], ["#FCF8EE", 5.85, 2.62, 0.045], [SEATS.blue.base, 6.1, 1.35, -0.05]].map(([c, r, a, v]) => { const m = new Mesh(boatGeo(c), lambert); m.scale.setScalar(1.25); scene.add(m); return { m, r, a, v }; });
  const blobMat = new MeshBasicMaterial({ color: "#0F2A2A", transparent: true, opacity: 0.24, depthWrite: false }), blobGeo = new CircleGeometry(1, 14); blobGeo.rotateX(-Math.PI / 2);
  const blobs = new InstancedMesh(blobGeo, blobMat, sheep.length + wagons.length + boats.length + people.length); blobs.frustumCulled = false; blobs.renderOrder = 1; scene.add(blobs);
  // smoke: soft puffs that face you (one instanced quad; the matrix carries place, size, fade and turn)
  const PUFF = 6, pc2 = document.createElement("canvas"); pc2.width = pc2.height = 128;
  { const x = pc2.getContext("2d"); [[64, 70, 44], [42, 62, 30], [84, 56, 32], [62, 42, 30], [88, 80, 26], [40, 84, 26]].forEach(([a, b, r]) => { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, "rgba(255,255,255,.55)"); g.addColorStop(0.5, "rgba(255,255,255,.28)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }); }
  const smokeU = { map: { value: new CanvasTexture(pc2) }, uC: { value: new Color("#fff") }, uA: { value: 0.75 } };
  const smoke = new InstancedMesh(new PlaneGeometry(1, 1), new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: smokeU, vertexShader: "varying vec2 vUv; varying float vA; void main(){ vUv = uv; vA = instanceMatrix[0][1]; float r = instanceMatrix[0][2]; vec4 p = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); p.xy += mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy * instanceMatrix[0][0]; gl_Position = projectionMatrix * p; }", fragmentShader: "varying vec2 vUv; varying float vA; uniform sampler2D map; uniform vec3 uC; uniform float uA; void main(){ float a = texture2D(map, vUv).a * vA * uA; gl_FragColor = vec4(uC, a);\n#include <colorspace_fragment>\n}" }), Math.max(STY.A.smoke.length, STY.B.smoke.length) * PUFF); smoke.frustumCulled = false; smoke.renderOrder = 6; scene.add(smoke);

  function findWalks() { // town to town over one player's roads
    const out = [];
    POS.players.forEach((_, seat) => {
      const adj = new Map(); G.edges.forEach((e) => { if (e.owner === seat) { const [a, b] = e.nodes; adj.set(a, [...(adj.get(a) || []), b]); adj.set(b, [...(adj.get(b) || []), a]); } });
      let best = null; const own = (i) => NODE[i].structure && NODE[i].owner === seat;
      const go = (path) => { const l = path[path.length - 1]; if (path.length > 1 && own(l)) { if (!best || path.length > best.length) best = path; return; } (adj.get(l) || []).forEach((n) => { if (!path.includes(n)) go([...path, n]); }); };
      [...adj.keys()].filter(own).forEach((i) => go([i]));
      if (!best) return;
      const pts = best.map((i) => [NODE[i].x, NODE[i].z]), cum = [0]; for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      out.push({ seat, pts, cum, L: cum[cum.length - 1] });
    });
    return out;
  }
  const along = (w, d) => { d = clamp(d, 0, w.L); let i = 0; while (i < w.cum.length - 2 && w.cum[i + 1] < d) i += 1; const t = (d - w.cum[i]) / (w.cum[i + 1] - w.cum[i]), A = w.pts[i], B = w.pts[i + 1]; return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; };
  const mm = new Matrix4();
  function life(t, dt) {
    let b = 0; const blob = (x, y, z, r, s = 1) => blobs.setMatrixAt(b++, mm.copy(M(x, y, z, r, [s, 1, s * 0.62])));
    sheep.forEach((s, i) => { // graze, take a few steps, turn
      const ph = t * 0.13 + s.k * 20, seg = Math.floor(ph), f = smooth(0.7, 1, ph - seg), dir = (n) => s.a + Math.sin(n * 12.9 + s.k * 50) * 1.6, off = (n) => [Math.sin(n * 7.3 + s.k * 9) * 0.05, Math.cos(n * 5.1 + s.k * 7) * 0.05], A = off(seg), B = off(seg + 1);
      const x = s.x + A[0] + (B[0] - A[0]) * f, z = s.z + A[1] + (B[1] - A[1]) * f, y = ground(s.h, x, z), yaw = dir(seg) + (dir(seg + 1) - dir(seg)) * f;
      flock.setMatrixAt(i, M(s.h.x + x, y + Math.abs(Math.sin(f * 9.4)) * 0.012, s.h.z + z, yaw, 1.15)); blob(s.h.x + x + 0.02, y + 0.02, s.h.z + z, yaw, 0.1);
    });
    flock.instanceMatrix.needsUpdate = true;
    people.forEach((o, i) => { // to and fro through the yard (the open side between the roads), with a stop at each end
      const u = (t * 0.045 + o.k) % 1, go = u < 0.5 ? smooth(0.06, 0.44, u) : 1 - smooth(0.56, 0.94, u), back = u > 0.5, city = o.n.structure === "city", side = city && o.i > 1, a = side ? -0.62 + go * 1.2 : 3.5 + go * 1.38 + o.i * 0.06, r = (city ? 0.352 : 0.3) - (o.i % 2) * 0.035, step = go > 0.01 && go < 0.99;
      const p = local(o.n, Math.cos(a) * r, -Math.sin(a) * r, step ? Math.abs(Math.sin(t * 9 + o.k * 9)) * 0.006 : 0), h = a + (back ? -1 : 1) * Math.PI / 2, yaw = HOME.yaw + (o.n.side > 0 ? h : Math.PI - h); folk.setMatrixAt(i, M(p[0], p[1], p[2], yaw, 1.3)); blob(p[0], TOP + 0.027, p[2], 0, 0.028);
    });
    hens.forEach((o, i) => { const q = t * 0.3 + o.k * 9, sg = Math.floor(q), f = smooth(0.75, 1, q - sg), w = (n) => [0.02 + o.i * 0.035 + Math.sin(n * 7.1 + o.i) * 0.03, 0.26 + Math.cos(n * 4.3 + o.i * 2) * 0.025], A = w(sg), B = w(sg + 1), peck = q - sg < 0.6 && Math.sin(t * 11 + o.i) > 0.3 ? -0.5 : 0; poultry.setMatrixAt(i, M(...local(o.n, A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f), [0, sg * 2.4 + o.i, peck], 1.25)); });
    mills.forEach((m, i) => sails.setMatrixAt(i, mm.copy(m).multiply(M(0, 0, 0, [0, 0, -t * 0.7 - i]))));
    folk.instanceMatrix.needsUpdate = poultry.instanceMatrix.needsUpdate = sails.instanceMatrix.needsUpdate = true; flagU.value = t;
    wagons.forEach((w) => {
      w.d += w.dir * dt * 0.13; if (w.d > w.L - 0.3) { w.d = w.L - 0.3; w.dir = -1; } if (w.d < 0.3) { w.d = 0.3; w.dir = 1; }
      const p = along(w, w.d), q = along(w, w.d + 0.09), o = along(w, w.d - 0.09), yaw = -Math.atan2((q[1] - o[1]) * w.dir, (q[0] - o[0]) * w.dir), s = smooth(0.3, 0.46, Math.min(w.d, w.L - w.d));
      w.m.visible = s > 0.02; w.m.position.set(p[0], TOP + 0.126, p[1]); w.m.rotation.y = yaw; w.m.scale.setScalar(Math.max(s, 0.01));
      blob(p[0], TOP + 0.129, p[1], yaw, 0.12 * s);
      const base = M(p[0], TOP + 0.126, p[1], yaw, Math.max(s, 0.01)), i = wagons.indexOf(w); w.roll = (w.roll || 0) + dt * 0.13; // turned by the way it went
      WHEELS.forEach(([x, y, z], k) => wheels.setMatrixAt(i * 4 + k, mm.copy(base).multiply(M(x, y, z, [0, 0, -w.roll / WHEEL_R]))));
      LEGS.forEach(([x, y, z, ph], k) => legs.setMatrixAt(i * 4 + k, mm.copy(base).multiply(M(x, y, z, [0, 0, Math.sin(w.roll * 42 + ph) * 0.42]))));
    });
    wheels.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = true;
    boats.forEach((w, i) => { const a = w.a + t * w.v * 0.35, r = w.r + Math.sin(a * 6 + i) * 0.12; w.m.position.set(Math.cos(a) * r, 0.02 + Math.sin(t * 1.3 + i) * 0.012, Math.sin(a) * r); w.m.rotation.set(Math.sin(t * 1.1 + i) * 0.05, -a - (w.v > 0 ? Math.PI / 2 : -Math.PI / 2), 0); blob(w.m.position.x + 0.05, 0.012, w.m.position.z, w.m.rotation.y, 0.3); });
    blobs.instanceMatrix.needsUpdate = true;
    chimneys.forEach((c, i) => { for (let k = 0; k < PUFF; k += 1) { const u = (t * 0.17 + k / PUFF + i * 0.37) % 1, E = mm.identity().elements; E[0] = 0.07 + u * 0.24; E[1] = smooth(0, 0.1, u) * (1 - smooth(0.35, 1, u)); E[2] = i + k * 2 + u; E[12] = c.x + u * u * 0.3 + Math.sin(u * 5 + i) * 0.02; E[13] = c.y + u * 0.55; E[14] = c.z - u * u * 0.08; smoke.setMatrixAt(i * PUFF + k, mm); } });
    for (let i = chimneys.length * PUFF; i < smoke.count; i += 1) { const E = mm.identity().elements; E[0] = 0; E[1] = 0; smoke.setMatrixAt(i, mm); }
    smoke.instanceMatrix.needsUpdate = true;
  }

  // ── numbers and harbour signs: flat, always facing you, drawn last so nothing can cover them ──
  const lift = { value: 0.3 }, scr = { value: new Vector2(1, 1) }, dimU = { value: 1 };
  const boardMat = (map, extra = {}) => new ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { map: { value: map }, uLift: lift, uScr: scr, uDim: dimU }, vertexShader: `attribute vec2 off; attribute float up; attribute vec4 lim; attribute float side; varying vec2 vUv; uniform float uLift; uniform vec2 uScr;
    void main() { // lim: visible half height, its smallest and largest size in css px, 1 = keep it on the screen (a harbour sign near the edge)
      vUv = uv; vec4 p = viewMatrix * vec4(position + vec3(0., up * uLift, 0.), 1.); float px = projectionMatrix[1][1] * uScr.y * .5 / max(.1, -p.z);
      vec2 o = off; if (lim.x > 0.) o *= clamp(lim.x * px, lim.y, lim.z) / (lim.x * px);
      vec4 c = projectionMatrix * p; float sx = 0.;
      if (lim.w > .5) { float e = 1. - (abs(o.x) * px + 1.) / (uScr.x * .5) + .06, x = c.x / c.w; sx = -sign(x) * clamp(abs(x) - e, 0., .22); }
      float sy = side * abs(sx);
      p.xy += o; gl_Position = projectionMatrix * p; gl_Position.x += sx * gl_Position.w; gl_Position.y += sy * gl_Position.w;
      #ifdef PULL
      vec4 n = projectionMatrix * vec4(p.xy, p.z + .55, 1.); gl_Position.z = n.z / n.w * gl_Position.w;
      #endif
    }`, fragmentShader: "varying vec2 vUv; uniform sampler2D map; uniform float uDim; void main(){ vec4 c = texture2D(map, vUv); if (c.a < .01) discard; gl_FragColor = vec4(c.rgb * uDim, c.a);\n#include <colorspace_fragment>\n}", ...extra });
  const cards = (list) => { const p = [], o = [], u = [], up = [], lim = [], ix = []; list.forEach((c, i) => { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { p.push(c.x, c.y, c.z); o.push(a * c.w, b * c.h); up.push(c.up ?? 1); lim.push(...(c.lim || [0, 0, 0, 0])); u.push(c.u[0] + (a > 0 ? c.u[2] : 0), 1 - (c.u[1] + (b > 0 ? 0 : c.u[3]))); }); ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }); const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(p, 3)); g.setAttribute("off", new Float32BufferAttribute(o, 2)); g.setAttribute("up", new Float32BufferAttribute(up, 1)); g.setAttribute("side", new Float32BufferAttribute(new Float32Array(list.length * 4), 1)); g.setAttribute("lim", new Float32BufferAttribute(lim, 4)); g.setAttribute("uv", new Float32BufferAttribute(u, 2)); g.setIndex(ix); return g; };
  const atlas = drawAtlas();
  const tex = new CanvasTexture(atlas.cv); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4; tex.minFilter = LinearMipmapLinearFilter; tex.premultiplyAlpha = false;
  const list = [...signs.map((s) => ({ x: s.x, y: 0.22, z: s.z, w: 0.56, h: 0.28, up: 0.25, lim: [0.19, 8.5, 17, 1], u: atlas.at(`p${s.type}`) })), ...HEX.filter((h) => h.number).map((h) => ({ x: h.x, y: TOP + 0.05, z: h.z, w: 0.375, h: 0.375, lim: [0.3, 11.5, 23, 0], u: atlas.at(robbed(h) ? "robbed" : `n${h.number}`) }))];
  const labels = new Mesh(cards(list), boardMat(tex)); labels.frustumCulled = false; labels.renderOrder = 10; scene.add(labels);

  function drawAtlas() {
    const W = 2048, H = 1024, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const x = cv.getContext("2d"), pos = {}, C = 256;
    const token = (k, n, i, gone) => { const px = (i % 8) * C, py = Math.floor(i / 8) * C; pos[k] = [px / W, py / H, C / W, C / H]; x.save(); x.translate(px + C / 2, py + C / 2);
      const hot = n === 6 || n === 8, r = 102; x.shadowColor = "rgba(20,30,30,.45)"; x.shadowBlur = 12; x.shadowOffsetY = 6; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fillStyle = gone ? "#A9ABA6" : "#FBF6EA"; x.fill(); x.shadowColor = "transparent"; x.lineWidth = 3; x.strokeStyle = gone ? "#8A8C88" : "#E2D3B4"; x.stroke(); x.beginPath(); x.arc(0, 0, r - 8, 0, TAU); x.lineWidth = 2.5; x.stroke();
      x.fillStyle = gone ? "#3A4448" : hot ? "#BF3A25" : "#2E3A3D"; x.font = "700 122px Outfit, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.fillText(n, 0, 33); const pips = 6 - Math.abs(7 - n); for (let j = 0; j < pips; j += 1) { x.beginPath(); x.arc((j - (pips - 1) / 2) * 21, 62, 8, 0, TAU); x.fill(); } x.restore(); };
    [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].forEach((n, i) => token(`n${n}`, n, i)); token("robbed", HEX[POS.robberHexId].number || 7, 10, true);
    const RIM = { wood: "#4F8A46", brick: "#C0623F", sheep: "#84A94C", wheat: "#C9952F", ore: "#6C7D94", any: "#D8C9A8" };
    ["any", "wood", "brick", "sheep", "wheat", "ore"].forEach((k, i) => { const w = 384, h = 192, px = (i % 5) * w, py = 512 + Math.floor(i / 5) * h; pos[`p${k}`] = [px / W, py / H, w / W, h / H]; x.save(); x.translate(px + w / 2, py + h / 2);
      const any = k === "any", hw = any ? 116 : 166; x.shadowColor = "rgba(10,40,45,.45)"; x.shadowBlur = 12; x.shadowOffsetY = 6; x.beginPath(); x.roundRect(-hw, -66, hw * 2, 132, 66); x.fillStyle = "#FBF6EA"; x.fill(); x.shadowColor = "transparent"; x.lineWidth = 9; x.strokeStyle = RIM[k]; x.stroke();
      x.fillStyle = "#2E3A3D"; x.font = "700 92px Outfit, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(any ? "3:1" : "2:1", any ? 0 : 54, 7); if (!any) { x.translate(-88, 0); icon(x, k); } x.restore(); });
    return { cv, at: (k) => pos[k] };
  }
  function icon(x, k) {
    const e = (a, b, r, s, c, t = 0) => { x.beginPath(); x.ellipse(a, b, r, s, t, 0, TAU); x.fillStyle = c; x.fill(); };
    if (k === "wood") { x.fillStyle = "#7A5A3C"; x.fillRect(-6, 22, 12, 24); [[34, 6, 32], [28, -14, 12], [20, -44, -14]].forEach(([w, a, b], i) => { x.beginPath(); x.moveTo(0, a - 22); x.lineTo(w, b); x.lineTo(-w, b); x.closePath(); x.fillStyle = ["#457A42", "#5E9A55", "#7DB56C"][i]; x.fill(); }); }
    if (k === "brick") [[-34, 8], [2, 8], [-16, -20]].forEach(([a, b]) => { x.fillStyle = "#D06A45"; x.fillRect(a, b, 33, 24); x.strokeStyle = "#7E3C22"; x.lineWidth = 4; x.strokeRect(a, b, 33, 24); });
    if (k === "sheep") { x.fillStyle = "#2E2A26"; x.fillRect(-16, 16, 7, 20); x.fillRect(10, 16, 7, 20); e(0, 2, 36, 25, "#8A8478"); e(0, 2, 32, 21, "#fff"); e(33, -8, 13, 12, "#2E2A26"); }
    if (k === "wheat") { x.strokeStyle = "#A8833A"; x.lineWidth = 6; x.beginPath(); x.moveTo(0, 44); x.lineTo(0, -20); x.stroke(); e(0, -32, 9, 15, "#E0A832"); [-14, 6, 24].forEach((y) => { e(-13, y, 8, 15, "#E0A832", -0.6); e(13, y, 8, 15, "#EDC25E", 0.6); }); }
    if (k === "ore") { const f = (P, c) => { x.beginPath(); P.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = c; x.fill(); }; f([[-36, 28], [-24, -14], [2, -32], [28, -14], [38, 26], [8, 38]], "#728399"); f([[-24, -14], [2, -32], [28, -14], [4, -2]], "#C3CEDB"); f([[-36, 28], [-24, -14], [4, -2], [8, 38]], "#93A2B4"); }
  }

  // lamplight at night: one soft glow per town and per landing
  const gc = document.createElement("canvas"); gc.width = gc.height = 64; { const x = gc.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,196,110,.85)"); g.addColorStop(0.35, "rgba(255,170,80,.32)"); g.addColorStop(1, "rgba(255,150,60,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  const gt = new CanvasTexture(gc); gt.colorSpace = SRGBColorSpace;
  const glow = new Mesh(cards([...NODE.filter((n) => n.structure).map((n) => ({ x: n.x, y: TOP + 0.2, z: n.z, w: n.structure === "city" ? 0.85 : 0.65, h: n.structure === "city" ? 0.7 : 0.55, up: 0, u: [0, 0, 1, 1] })), ...STY.A.lamps.map((p) => ({ x: p.x, y: p.y, z: p.z, w: 0.13, h: 0.13, up: 0, u: [0, 0, 1, 1] })), ...signs.map((s) => ({ x: s.x, y: 0.15, z: s.z, w: 0.5, h: 0.4, up: 0, u: [0, 0, 1, 1] }))]), boardMat(gt, { blending: AdditiveBlending, depthTest: true, defines: { PULL: 1 }, uniforms: { map: { value: gt }, uLift: { value: 0 }, uScr: scr, uDim: { value: 0.5 } } }));
  glow.frustumCulled = false; glow.renderOrder = 5; glow.visible = false; scene.add(glow);

  let dirty = true, clock = 3, hintT = 0, night = params.has("night");
  function setNight(on) {
    night = on;
    sun.color.set(on ? "#9DB9F0" : "#FFE9C4"); sun.intensity = on ? 0.62 : 2.75; sky.color.set(on ? "#5C78A8" : "#E4F2FF"); sky.groundColor.set(on ? "#2A3A4A" : "#D9C49A"); sky.intensity = on ? 0.95 : 1.65;
    winMat.color.set(on ? "#FFD480" : "#2A2420"); lampMat.color.set(on ? "#FFE7A6" : "#FFF3C4"); rimMat.color.set(on ? "#8E9AA0" : "#FBF6EA"); smokeU.uA.value = on ? 0.4 : 0.75; smokeU.uC.value.set(on ? "#A9BACB" : "#FFFFFF"); blobMat.opacity = on ? 0.35 : 0.24; dimU.value = on ? 0.8 : 1; glow.visible = on;
    scene.background = new Color(on ? "#10323E" : "#2F939D"); document.body.classList.toggle("night", on); const b = $("night"); b.querySelector("path").setAttribute("d", on ? "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19" : "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"); b.setAttribute("aria-pressed", String(on)); b.querySelector("span").textContent = on ? "Dag" : "Nacht"; dirty = true;
  }

  function setStyle(k) {
    style = k; chimneys = STY[k].smoke; Object.entries(STY).forEach(([n, s]) => s.mesh.forEach((m) => { m.visible = n === k; })); STY[k].flags.forEach(([p], i) => flags.setMatrixAt(i, M(p.x, p.y, p.z, HOME.yaw + 0.25, 1))); flags.instanceMatrix.needsUpdate = true;
    ["A", "B"].forEach((n) => $(`st${n}`).setAttribute("aria-pressed", String(n === k))); if (clock) life(clock, 0); renderer.shadowMap.needsUpdate = true; dirty = true;
  }
  ["A", "B"].forEach((k) => { $(`st${k}`).onclick = () => { setStyle(k); const h = $("hint"); h.textContent = k === "A" ? "Stijl A: knus sprookjesdorp" : "Stijl B: net havenstadje"; h.classList.remove("off"); clearTimeout(hintT); hintT = setTimeout(gone, 2200); }; });

  // ── camera: a turntable round a point on the board ──
  const cam = new PerspectiveCamera(46, 1, 0.3, 120), EL = [0.56, 1.45], v = { yaw: HOME.yaw, el: HOME.el, d: 20, x: 0, z: 0 }; let vel = { yaw: 0, el: 0 }, fit = 20, homeZ = 0, tween = null, W = 1, H = 1;
  // what the starting view must show: every number, town and road, and every tile (its outer 12 percent may touch the edge)
  const FIT = [...HEX.flatMap((h) => [0, 1, 2, 3, 4, 5].map((i) => { const a = (60 * i - 30) * Math.PI / 180; return [h.x + Math.cos(a) * 0.88, TOP, h.z + Math.sin(a) * 0.88]; })), ...NODE.filter((n) => n.structure).flatMap((n) => [[-0.22, 0], [0.22, 0], [0, -0.22], [0, 0.22]].map(([a, b]) => [n.x + a, 0.4, n.z + b]))].map((p) => new Vector3(...p));
  function place(o = v) { const c = Math.cos(o.el); cam.position.set(o.x + Math.sin(o.yaw) * c * o.d, TOP + Math.sin(o.el) * o.d, o.z + Math.cos(o.yaw) * c * o.d); cam.lookAt(o.x, TOP, o.z); cam.updateMatrixWorld(); }
  const DMIN = 2.6, dMax = () => fit * 1.3;
  function keep() { v.el = clamp(v.el, ...EL); v.d = clamp(v.d, DMIN, dMax()); const r = 4.3 * clamp(1.15 - (v.d - DMIN) / (fit - DMIN), 0.12, 1), l = Math.hypot(v.x, v.z - homeZ); if (l > r) { v.x *= r / l; v.z = homeZ + (v.z - homeZ) * r / l; } }
  function resize() {
    const atHome = Math.abs(v.d - fit) < 0.01; W = innerWidth; H = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
    const q = new Vector3(), fits = (d) => { place({ ...HOME, x: 0, z: 0, d }); return FIT.every((p) => { q.copy(p).project(cam); return Math.abs(q.x) < 1 - 8 / W && Math.abs(q.y) < 1 - 140 / H; }); };
    let a = 5, b = 60; for (let i = 0; i < 22; i += 1) { const m = (a + b) / 2; if (fits(m)) b = m; else a = m; } fit = b; clearSigns(); if (atHome || resize.first === undefined) v.d = fit; resize.first = false; keep(); dirty = true;
  }
  /** A harbour sign that is held inside the screen in the starting view steps up or down along the edge, off the roads, towns and numbers there. */
  function clearSigns() {
    place({ ...HOME, x: 0, z: 0, d: fit }); const q = new Vector3(), at = (x, y, z) => { q.set(x, y, z).project(cam); return [q.x * W / 2, -q.y * H / 2]; }, a = labels.geometry.attributes.side, ppu = H / (2 * Math.tan(cam.fov * Math.PI / 360) * fit);
    const keepOff = [...roadPts.map(([x, z]) => [...at(x, TOP + 0.1, z), 5]), ...NODE.filter((n) => n.structure).flatMap((n) => [[...at(n.x, 0.3, n.z), 13], [...at(n.x, 0.6, n.z), 10]]), ...HEX.filter((h) => h.number).map((h) => [...at(h.x, TOP + 0.2, h.z), 14])];
    const pos = signs.map((s) => at(s.x, 0.27, s.z)), hw = 0.5 * ppu, hh = 0.2 * ppu;
    signs.forEach((s, i) => {
      const e = W / 2 * 1.06 - 0.56 * ppu - 1, over = clamp(Math.abs(pos[i][0]) - e, 0, 0.11 * W), x = pos[i][0] - Math.sign(pos[i][0]) * over; let best = 0, low = 1e9;
      if (over > 1) for (let dy = -90; dy <= 90; dy += 3) { const y = pos[i][1] + dy, hit = keepOff.filter(([a1, b1, r]) => Math.hypot(Math.max(0, Math.abs(a1 - x) - hw), Math.max(0, Math.abs(b1 - y) - hh)) < r).length + pos.filter((p, k) => k !== i && Math.abs(p[0] - x) < hw * 2 && Math.abs(p[1] - y) < hh * 2 + 2).length, c = hit * 200 + Math.abs(dy); if (c < low) { low = c; best = dy; } }
      const v0 = over > 1 ? (-best / (H / 2)) / (over / (W / 2)) : 0; for (let k = 0; k < 4; k += 1) a.setX(i * 4 + k, v0);
    });
    a.needsUpdate = true;
  }
  const ray = new Raycaster(), flat = new Plane(new Vector3(0, 1, 0), -TOP), onGround = (px, py) => { place(); ray.setFromCamera(new Vector2(px / W * 2 - 1, 1 - py / H * 2), cam); return ray.ray.intersectPlane(flat, new Vector3()); };
  const zoomAt = (k, x0, y0, x1 = x0, y1 = y0) => { const a = onGround(x0, y0); v.d = clamp(v.d * k, DMIN, dMax()); const b = onGround(x1, y1); if (a && b) { v.x += clamp(a.x - b.x, -2, 2); v.z += clamp(a.z - b.z, -2, 2); } keep(); dirty = true; };
  const fingers = new Map(); let pinch = null, lastMove = 0;
  const gone = () => { const h = $("hint"); if (h) h.classList.add("off"); };
  const span = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, l: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }); vel = { yaw: 0, el: 0 }; tween = null; pinch = fingers.size === 2 ? span() : null; });
  canvas.addEventListener("pointermove", (e) => {
    const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y, ox = f.x, oy = f.y; f.x = e.clientX; f.y = e.clientY; gone(); lastMove = performance.now();
    if (fingers.size === 2 && pinch) { const n = span(); zoomAt(pinch.l / n.l, pinch.x, pinch.y, n.x, n.y); pinch = n; return; }
    if (fingers.size > 2) return;
    if (f.pan) { zoomAt(1, ox, oy, f.x, f.y); return; }
    const k = 4.2 / Math.min(W, 620); v.yaw -= dx * k; v.el += dy * k * 0.8; vel = { yaw: vel.yaw * 0.5 - dx * k * 0.5, el: vel.el * 0.5 + dy * k * 0.4 }; keep(); dirty = true;
  });
  const up = (e) => { fingers.delete(e.pointerId); pinch = fingers.size === 2 ? span() : null; if (still() || performance.now() - lastMove > 60 || fingers.size) vel = { yaw: 0, el: 0 }; };
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up); canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); gone(); tween = null; zoomAt(Math.exp(clamp(e.deltaY, -80, 80) * 0.0022), e.clientX, e.clientY); }, { passive: false });
  canvas.addEventListener("keydown", (e) => { const k = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (k) { v.yaw += k[0]; v.el += k[1]; keep(); dirty = true; e.preventDefault(); } else if (e.key === "+" || e.key === "=") zoomAt(0.88, W / 2, H / 2); else if (e.key === "-") zoomAt(1.14, W / 2, H / 2); else return; gone(); });
  ["gesturestart", "gesturechange"].forEach((n) => document.addEventListener(n, (e) => e.preventDefault(), { passive: false })); // iOS page zoom
  $("reset").onclick = () => { vel = { yaw: 0, el: 0 }; const to = { ...HOME, yaw: Math.round((v.yaw - HOME.yaw) / TAU) * TAU + HOME.yaw, d: fit, x: 0, z: 0 }; if (still()) { Object.assign(v, to); dirty = true; } else tween = { from: { ...v }, to, t: 0 }; };
  $("night").onclick = () => setNight(!night);

  // ── the loop: full speed while you move the board, 30 a second for the life on it, nothing at all when hidden or (reduced motion) still ──
  let raf = 0, last = 0, slow = 0;
  function draw() {
    place(); scr.value.set(W, H); lift.value = 0.1 + 0.2 * (1 - smooth(0.5, 0.95, v.el));
    seaU.uT.value = clock; renderer.render(scene, cam); dirty = false;
  }
  function tick(ts) {
    raf = requestAnimationFrame(tick);
    const active = fingers.size || tween || Math.abs(vel.yaw) + Math.abs(vel.el) > 2e-4, calm = still(), gap = ts - last;
    if (!dirty && !active && (calm || gap < 31)) return;
    const dt = Math.min(0.1, gap / 1000 || 0); last = ts;
    if (tween) { tween.t = Math.min(1, tween.t + dt / 0.6); const k = smooth(0, 1, tween.t); ["yaw", "el", "d", "x", "z"].forEach((n) => { v[n] = tween.from[n] + (tween.to[n] - tween.from[n]) * k; }); if (tween.t >= 1) tween = null; }
    else if (!fingers.size && !calm) { v.yaw += vel.yaw; v.el += vel.el; const f = Math.exp(-dt * 5); vel.yaw *= f; vel.el *= f; keep(); }
    if (!calm) { clock += dt; life(clock, dt); }
    if (active) { slow = gap > 30 ? slow + 1 : Math.max(0, slow - 1); if (slow > 25 && dpr > 1 && !params.has("test")) { dpr = Math.max(1, dpr - 0.35); slow = 0; resize(); } } // a slower phone gets fewer pixels, not fewer frames
    draw();
  }
  const run = () => { cancelAnimationFrame(raf); if (!document.hidden && !params.has("test")) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  document.addEventListener("visibilitychange", run); mqReduce.addEventListener("change", () => { dirty = true; });
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); }); canvas.addEventListener("webglcontextrestored", () => { renderer.shadowMap.needsUpdate = true; dirty = true; run(); });
  addEventListener("resize", resize);

  /** Test hook: per road and town, the part of it that is not covered (by the scene or by a number / sign) and on the screen in the current view. */
  function readable() {
    draw(); const q = new Vector3(), rc = new Raycaster(), solid = scene.children.filter((o) => o.castShadow && o.isMesh), sunken = new Vector3(), k = Math.min(W, H);
    const px = (p) => { q.copy(p).project(cam); return [(q.x + 1) * W / 2, (1 - q.y) * H / 2, H / (2 * Math.tan(cam.fov * Math.PI / 360) * -sunken.copy(p).applyMatrix4(cam.matrixWorldInverse).z)]; };
    const discs = HEX.filter((h) => h.number).map((h) => { const [x, y, u] = px(new Vector3(h.x, TOP + 0.05 + lift.value, h.z)); return [x, y, clamp(0.3 * u, 11.5, 23)]; });
    const seen = (pts) => { let ok = 0, tok = 0; pts.forEach((p) => { const [x, y] = px(p); if (discs.some((d) => Math.hypot(d[0] - x, d[1] - y) < d[2])) { tok += 1; return; } if (x < 0 || x > W || y < 0 || y > H) return; rc.set(cam.position, sunken.copy(p).sub(cam.position).normalize()); const hit = rc.intersectObjects(solid, false)[0]; if (!hit || hit.distance > cam.position.distanceTo(p) - 0.13) ok += 1; }); return [+(ok / pts.length).toFixed(2), +(tok / pts.length).toFixed(2)]; };
    return { k, roads: G.edges.filter((e) => e.owner != null).map((e) => { const [A, B] = e.nodes.map((i) => NODE[i]); return [e.id, colorName(e.owner), ...seen(Array.from({ length: 13 }, (_, i) => { const t = 0.14 + i * 0.06; return new Vector3(A.x + (B.x - A.x) * t, TOP + 0.14, A.z + (B.z - A.z) * t); }))]; }), towns: NODE.filter((n) => n.structure).map((n) => [n.id, colorName(n.owner), ...seen([0.1, 0.25, 0.4, 0.5].flatMap((y) => [-0.1, 0, 0.1].map((a) => new Vector3(n.x + a * Math.cos(v.yaw) + Math.sin(v.yaw) * 0.2, TOP + y, n.z - a * Math.sin(v.yaw) + Math.cos(v.yaw) * 0.2))))]) };
  }
  const colorName = (s) => POS.players[s].color;

  resize(); setNight(night); setStyle(style); life(clock, 0); renderer.shadowMap.needsUpdate = true; draw(); run();
  hintT = setTimeout(gone, 7000);
  window.board3d = { view: v, get fit() { return fit; }, setNight, setStyle, towns, mills, frame(t, dt = 0) { clock = t; life(t, dt); draw(); return this.info(); }, wagons, chimneys, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, dpr }), position: POS, readable };
}

if (!renderer) fail("Deze telefoon of browser kan het 3D-bord niet tonen (WebGL ontbreekt). Het gewone bord werkt wel.");
else Promise.race([document.fonts ? document.fonts.load("700 100px Outfit", "0123456789:") : 0, new Promise((r) => setTimeout(r, 1500))]).catch(() => 0).then(start);
