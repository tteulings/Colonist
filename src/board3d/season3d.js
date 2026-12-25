// w92 the seasonal look on the 3D boards, in small parts that any 3D board can use (the island, the realistic world, the game table).
// Everything is built into the meshes (vertex colours, the LAMP kind that glows at night): no extra draw calls, nothing moves.
// Read look() when a mesh is built; when the setting changes the board is built again (board3d-view.js seasonChanged()).
//   look3d()                          the season or null (season.js look())
//   snowLine(base)                    the height (0..1 of a peak) above which a mountain is white
//   groundSnow(kind, x, z, id, c)     a few still patches of snow on forest and mountain ground (c: the Color there; returns a Color)
//   beachSnow(k, x, z, id)            w104 snow on the inner beach of the living island (k: the band, 0 next to the land)
//   decoratedFir(b, X, y, Z, s = 1)   the decorated fir: three snowy tiers, baubles and lights (LAMP), a star; foot at (X, y, Z)
//   roofSnow(b, o)                    snow on a house roof: o = { gable: true, W, H, R, D, z0 } or { hip: true, W, H, R, f }
//   gableLights(b, W, H, R, z)        a string of tiny warm lights along a front gable (LAMP)
import { Shape, ExtrudeGeometry } from "../vendor/three-board3d.js";
import { M, col, cone, cyl, ico, gable, LAMP, SNOW3 } from "./geo.js";
import { look } from "../themes/season.js";

export const look3d = () => look();
export { SNOW3 };
const BULBS = ["#FFD86E", "#FF9F5A", "#FFF0B5", "#F2614A"];

export const snowLine = (base) => (look()?.snow ? Math.min(base, 0.44) : base);

export function groundSnow(kind, x, z, id, c) {
  if (!look()?.snow || (kind !== "wood" && kind !== "ore")) return c;
  return Math.sin(x * 7.1 + id * 2.3) * Math.cos(z * 6.3 - id) > 0.62 - (kind === "ore" ? 0.12 : 0) ? c.clone().lerp(col("#F2F6F9"), 0.82) : c;
}

/** w104 a little snow on the inner beach of the living island (band 0 and 1 of six, from the land out): patches, not a ring. */
export function beachSnow(k, x, z, id) {
  if (!look()?.snow || k > 1) return false;
  return Math.sin(x * 9.3 + id) * Math.cos(z * 8.1 - id * 1.7) > (k ? 0.25 : -0.3);
}
export const BEACH_SNOW = "#EDF2F6";

/** A flat five-pointed star, its face turned to the camera (yaw: where the camera looks from; tilted back to meet its look from above). */
function star(r, yaw) {
  const sh = new Shape(); for (let i = 0; i < 10; i += 1) { const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.44 : r; if (i) sh.lineTo(Math.cos(a) * q, Math.sin(a) * q); else sh.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
  const g = new ExtrudeGeometry(sh, { depth: r * 0.22, bevelEnabled: false }); g.clearGroups(); /* one draw with the rest of its batch, not one per face group (and again in the shadow) */ g.translate(0, 0, -r * 0.11); g.rotateX(-0.45); g.rotateY(yaw); return g;
}
export function decoratedFir(b, X, y, Z, s = 1, yaw = 0) {
  // w99 a real Christmas tree: four pointed tiers with snow on their tops, a bright star, coloured balls that read by day, warm lights (lamps:
  // bright beads by day, glowing at night)
  b.add(cyl(0.018 * s, 0.022 * s, 0.06 * s, 6), M(X, y + 0.03 * s, Z), "#6B4A2E");
  [[0.135, 0.16, 0.12], [0.11, 0.15, 0.2], [0.085, 0.14, 0.28], [0.058, 0.14, 0.355]].forEach(([r, hh, yy], i) => b.add(cone(r * s, hh * s, 9), M(X, y + yy * s, Z, i * 0.4), (cx, cy) => (cy > hh * s * 0.22 ? SNOW3 : ["#25693A", "#2E7A44", "#33844A", "#3C9052"][i])));
  b.add(star(0.05 * s, yaw), M(X, y + 0.455 * s, Z), "#FFD23A", LAMP);
  for (let k = 0; k < 12; k += 1) { const a = k * 2.4 + 0.6, t = (k % 6) / 6, rr = (0.122 - t * 0.08) * s, yy = (0.08 + t * 0.26) * s; b.add(ico(0.0135 * s), M(X + Math.cos(a) * rr, y + yy, Z + Math.sin(a) * rr), ["#D2302A", "#F2B82E", "#2F6FD0"][k % 3]); }
  for (let k = 0; k < 18; k += 1) { const a = k * 2.4, t = (k % 9) / 9, rr = (0.118 - t * 0.08) * s, yy = (0.09 + t * 0.27 + (k > 8 ? 0.012 : 0)) * s; b.add(ico(0.0105 * s), M(X + Math.cos(a) * rr, y + yy, Z + Math.sin(a) * rr), ["#FFE6A0", "#FFD86E", "#FFF0C8"][k % 3], LAMP); }
}

export function roofSnow(b, o) {
  if (o.gable) { const rise = o.R - o.H, f = 0.22; b.add(gable(o.W * f + 0.006, 0.003, rise * f + 0.006, o.D), M(0, o.R - rise * (f + 0.02) + 0.001, o.z0 || 0), SNOW3); return; } // w99 a narrow edge on the ridge: the roof keeps its colour
  const x = o.W / 2 + 0.009, z = o.f + 0.009, r = 0.028, y0 = o.H + (o.R - o.H) * 0.8, s = 0.2, w = x * s + r * (1 - s);
  b.quad([-w, y0, z * s], [w, y0, z * s], [r, o.R + 0.003, 0], [-r, o.R + 0.003, 0], col(SNOW3)); b.quad([w, y0, -z * s], [-w, y0, -z * s], [-r, o.R + 0.003, 0], [r, o.R + 0.003, 0], col(SNOW3));
}

export function gableLights(b, W, H, R, z) {
  [0.12, 0.34, 0.56, 0.78].forEach((t, i) => [-1, 1].forEach((sd) => b.add(ico(0.0042), M(sd * (W / 2) * (1 - t), H + (R - H) * t - 0.004, z), BULBS[(i + (sd > 0 ? 2 : 0)) % 4], LAMP)));
}

// ── w99 the realistic world (./world.js): the snow goes into its shaders when they are made, so it costs no draw call and no texture ──
// The ground painter (baked once into the ground texture): the snow line on the mountains lower down, and soft white bands where the eye
// expects snow at one glance: the whole grass rim round the island white up to the beach, a soft uneven edge inside each tile (off the
// road lines, with gaps), the green colder and paler;
// the middle of every tile keeps its colour. Trees and hedges (the leafy material) get white tops.
// Roofs: ridgeSnow() below. Roads, walls, numbers, signs, building spots and the pieces' rings stay as they are.
const P_ORE = "sn = smoothstep(.30, .44, h +", P_END = "    return c; }\n  void main(){";
const P_LAYER = "    { vec3 SN = vec3(.86, .89, .93); float lay = smoothstep(.125, .15, y);"
  + " if (!out_) { float gr = smoothstep(.0, .06, c.g - max(c.r, c.b)), lu = dot(c.rgb, vec3(.3, .59, .11)); c.rgb = mix(c.rgb, mix(vec3(lu), c.rgb, .72) * vec3(.97, 1., 1.05) * 1.06, gr * .8);" // the green colder and paler
  + " float edge = smoothstep(.035, .06, e) * (1. - smoothstep(.07, .15 + (vn(p * 3.1 + 11.) - .5) * .07, e)) * smoothstep(.36, .56, vn(p * 1.7 + 3.)); c.rgb = mix(c.rgb, SN, edge * lay * .85); c.w *= 1. - edge * lay * .5; }" // a soft uneven snow edge inside each tile, off the road lines, with gaps
  + " else { float rim = (1. - coast) * lay * (.86 + .12 * smoothstep(.2, .0, off)); c.rgb = mix(c.rgb, SN, rim); c.w *= 1. - rim * .8; } }\n";
const R_AT2 = "N = normalize(N + (vec3(t.r, t.g, t.b) - .5) * 1.2 + (t3.rgb - .5) * 1.3 * near);", R_SNOW = " alb = mix(alb, mix(vec3(.86, .90, .95), vec3(.36, .38, .43), uNight), smoothstep(.72, .93, N.y) * .7 * smoothstep(.19, .24, vP.y)); /* w99 snow on the tops of the trees */";
// at night snow is a plain grey (less blue than the ground round it), about half as bright, and darker than the roads and houses: only the windows and the tree glow
const N_LAND = "/* pasture by moonlight */", N_LAND2 = " alb = mix(alb, vec3(dot(alb, vec3(.3, .59, .11))) * vec3(.21, .2, .18), uNight * smoothstep(.16, .4, min(alb.r, min(alb.g, alb.b))) * (1. - smoothstep(.1, .22, max(alb.r, max(alb.g, alb.b)) - min(alb.r, min(alb.g, alb.b))))); /* w99 snow by night: a plain grey, about half as bright, a touch warm so the blue moonlight does not turn it into rivers */";
const N_PIECE = "        ao = clamp(.55 + (vP.y - .15) * 5., .62, 1.);", N_PIECE2 = "        alb = mix(alb, alb * vec3(.48, .50, .55), uNight * smoothstep(.5, .72, min(alb.r, min(alb.g, alb.b))) * (1. - vSeat) * (1. - vGlow)); /* w99 snow by night */\n";
/** Gives a material of the world its winter, in the season with the setting on (anything else passes unchanged). */
export function seasonWorld(m) {
  if (!m?.isShaderMaterial || !look()?.snow) return m;
  const f = m.fragmentShader || "";
  if (f.includes(P_ORE) && f.includes(P_END)) m.fragmentShader = f.replace(P_ORE, "sn = smoothstep(.05, .15, h +").replace(P_END, P_LAYER + P_END);
  else if (f.includes(N_LAND)) m.fragmentShader = f.replace(N_LAND, N_LAND + N_LAND2);
  else if (f.includes(N_PIECE)) m.fragmentShader = f.replace(N_PIECE, N_PIECE2 + N_PIECE).replace(R_AT2, R_AT2 + R_SNOW);
  return m;
}

/** w99 The realistic world's houses (./world-town.js): a cap of snow along the ridge only, so the seat's colour stays on most of the roof.
 *  gable: the two slopes from (±X, y0) up to the ridge (0, R) over z = -Z..Z; hip: the long slopes A-C-Q-P and F-G-P-Q. */
export function ridgeSnow(b, o) {
  if (!look()?.snow) return;
  const t = 0.72, up = 0.0014, S = col(SNOW3), L = (a, c) => a.map((v, i) => v + (c[i] - v) * t);
  if (o.gable) { const { X, Z, y0, R } = o, x = X * (1 - t), y = y0 + (R - y0) * t + up; b.quad([x, y, Z], [x, y, -Z], [0, R + up, -Z], [0, R + up, Z], S); b.quad([-x, y, -Z], [-x, y, Z], [0, R + up, Z], [0, R + up, -Z], S); return; }
  const { A, C, F, G, P, Q } = o, lift = (v) => [v[0], v[1] + up, v[2]]; b.quad(lift(L(A, P)), lift(L(C, Q)), lift(Q), lift(P), S); b.quad(lift(L(F, Q)), lift(L(G, P)), lift(P), lift(Q), S);
}
