// w96 3D board: how a road, a village, a city and the robber arrive. Only looks: the piece counts and can be tapped from the first moment, nothing waits for this.
// Everything here is a function of u, how far the work is (0..1); scene.js draws it. On a light board the houses simply rise.
import { BufferGeometry, Float32BufferAttribute } from "../vendor/three-board3d.js";
import { Batch, M, box, SEAT, WINDOW } from "./geo.js";

const clamp = (v) => Math.max(0, Math.min(1, v)), part = (u, a, b) => clamp((u - a) / (b - a)), out3 = (k) => 1 - (1 - k) ** 3, ease = (k) => k * k * (3 - 2 * k);
/** Seconds a piece of your own takes; opt.tempo makes it shorter for the others and for a fast game. */
export const TAKES = { settlement: 1.15, city: 1.2, road: 0.95, robber: 0.9 }, FADE = 0.35, SETTLE = 0.45;

function pick(g, want, look = (k) => k) { // some triangles of a finished shape, as a shape of their own
  const A = g.attributes, L = {}, names = Object.keys(A); names.forEach((n) => { L[n] = []; });
  want(A).forEach((i) => names.forEach((n) => { const a = A[n], s = a.itemSize; for (let j = 0; j < 3; j += 1) for (let q = 0; q < s; q += 1) { const v = a.array[(i + j) * s + q]; L[n].push(n === "mk" ? look(v) : v); } }));
  const o = new BufferGeometry(); names.forEach((n) => o.setAttribute(n, new Float32BufferAttribute(L[n], A[n].itemSize))); return o;
}
const all = (A) => Array.from({ length: A.position.count / 3 }, (_, i) => i * 3);
/** The walls, their windows still dark, and the roof (what has the player's colour). */
export const wallsOf = (g) => pick(g, (A) => all(A).filter((i) => A.mk.array[i] !== SEAT), (k) => (k === WINDOW ? 0 : k)), roofOf = (g) => pick(g, (A) => all(A).filter((i) => A.mk.array[i] === SEAT));
/** The city wall with its stones in order round the town, so that a part of the list is a part of the wall. */
export const roundOf = (g) => pick(g, (A) => { const p = A.position.array, a = (i) => Math.atan2(p[i * 3 + 2] + p[i * 3 + 5] + p[i * 3 + 8], p[i * 3] + p[i * 3 + 3] + p[i * 3 + 6]); return all(A).sort((i, j) => a(i) - a(j)); });
/** Scaffolding round one house: posts, two rails and a brace, in fresh wood; you see from the first moment whose it is. */
export function scaffold() {
  const b = new Batch(), X = 0.035, Z = 0.045, H = 0.082, w = 0.0045, wood = "#D9B273", dark = "#A97F48";
  [[-X, -Z], [X, -Z], [X, Z], [-X, Z]].forEach(([x, z]) => b.add(box(w, H, w), M(x, H / 2, z), wood)); [0.042, H].forEach((y) => { [-Z, Z].forEach((z) => { if (y < 0.05) b.add(box(X * 2 + 0.012, w, w), M(0, y, z), dark); else b.add(box(X * 2 + 0.016, 0.009, 0.012), M(0, y, z), 1, SEAT); }); [-X, X].forEach((x) => { if (y < 0.05) b.add(box(w, w, Z * 2 + 0.012), M(x, y, 0), dark); else b.add(box(0.012, 0.009, Z * 2 + 0.016), M(x, y, 0), 1, SEAT); }); }); // the top rail in the colour of the player
  b.add(box(w * 0.8, Math.hypot(X * 2, 0.04), w * 0.8), M(0, 0.062, Z, [0, 0, -Math.atan2(X * 2, 0.04)]), dark); return b.build();
}

/** The part of the whole time in which piece i of n goes up. */
export function slot(o, i, n, city) {
  if (o.g === "village" || o.g === "city") return [0, 0.22]; if (o.g === "yard" || o.g === "market") return [0.8, 1]; if (o.g === "wall") return [0.28, 0.74]; if (o.g === "hall") return [0.40, 0.80]; if (o.g === "tower") return [0.50, 0.96];
  const a = (city ? 0.14 : 0.03) + (city ? 0.34 : 0.53) * (n > 1 ? i / (n - 1) : 0); return [a, a + (city ? 0.34 : 0.42)];
}
/** One house while it is built: how high the wood, the walls and the roof are, and how far the roof still has to come down. */
export function house(u, [a, b], late) { // the wood stands round every house at once, only that of the castle and the church comes later
  const p = part(u, a, b); return { p, wood: (late ? out3(part(p, 0, 0.22)) : out3(part(u, -0.03, 0.12))) * (1 - ease(part(p, 0.86, 1))), walls: ease(part(p, 0.16, 0.62)), roof: part(p, 0.56, 0.66), drop: 0.055 * (1 - ease(part(p, 0.58, 0.9))) };
}
/** A shape that simply rises, a touch too far and back. */
export function rises(u, [a, b]) { const s = 1 - part(u, a, b); return Math.max(0.001, 1 + 1.4 * -(s ** 3) + 0.4 * s * s); }
/** The old village makes way while the town hill comes up under it. */
export const leaves = (u) => 1 - ease(part(u, 0.08, 0.34));
export const flagUp = (u) => out3(part(u, 0.9, 1));
/** A road of n stretches: how many lie, and how high above its place each of the others is (null: not in sight yet). */
export function stretches(u, n) { let done = 0; const air = []; for (let i = 0; i < n; i += 1) { const k = part(u, i / n * 0.84, i / n * 0.84 + 0.16); if (k >= 1 && !air.length) done += 1; else if (k > 0 || i === 0) air.push([i, 0.11 * (1 - k * k)]); } return { done, air }; }
/** The robber: down, a small dip as it lands, and the dark on its tile that comes with it. */
export function lands(u) { const f = part(u, 0, 0.52), q = part(u, 0.52, 0.9); return { up: 0.95 * (1 - f * f), squash: f < 1 ? 1.06 : 1 - 0.2 * Math.sin(q * Math.PI) * (1 - q * 0.5), shade: 0.80 - 0.62 * f, rim: out3(part(u, 0.46, 0.86)) }; }

export const DUST = false; // not yet: it does not show in any picture, and until that is understood nothing is drawn for it
/** Little clouds of dust: [when (0..1), x, y, z, size], the same ones every time. */
export function dustFor(kind, o, lean) {
  const l = [], every = lean ? 2 : 1; if (!DUST) return l;
  if (kind === "road") for (let i = 0; i < o.n; i += every) { const t = (i + 0.5) / o.n; const dx = o.x1 - o.x0, dz = o.z1 - o.z0, L = Math.hypot(dx, dz) || 1; [1, -1].forEach((s) => l.push([i / o.n * 0.84 + 0.15, o.x0 + dx * t - dz / L * s * 0.07, 0.03, o.z0 + dz * t + dx / L * s * 0.07, 0.15, -dz / L * s * 0.07, dx / L * s * 0.07])); }
  else if (kind === "robber") for (let i = 0; i < 8; i += every) { const a = i / 8 * Math.PI * 2; l.push([0.52, o.x + Math.cos(a) * 0.10, 0.03, o.z + Math.sin(a) * 0.10, 0.15, Math.cos(a) * 0.14, Math.sin(a) * 0.14]); }
  else { o.houses.forEach(([x, z, s], i) => { if (i % (o.city ? 3 : every) === 0) l.push([s[0] + (s[1] - s[0]) * 0.80, x + (x - o.x) * 0.42, 0.04, z + (z - o.z) * 0.42, 0.21, (x - o.x) * 0.35, (z - o.z) * 0.35]); }); if (o.city) for (let i = 0; i < 10; i += every) { const a = -Math.PI + (i + 0.5) / 10 * Math.PI * 2 - o.turn; l.push([0.28 + 0.46 * (i + 0.5) / 10, o.x + Math.cos(a) * 0.34, 0.03, o.z + Math.sin(a) * 0.34, 0.19, Math.cos(a) * 0.08, Math.sin(a) * 0.08]); } }
  return l;
}
