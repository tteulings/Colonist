// w112 Real dice for the living island and the realistic world, as on the game table (./table.js): two dice thrown onto a small wooden raft on the open sea,
// in the light of the scene, landing on the rolled numbers. The throw itself comes from ./dice.js and ./toss.js (worked out before the roll, in idle moments);
// this file is only the "table" they land on: where the island is in the way, the raft, the dice and how they look. Nothing here touches the game or its chance.
import { Mesh, BoxGeometry, ShaderMaterial, Vector3, MeshLambertMaterial } from "../vendor/three-board3d.js";
import { Batch, M } from "./geo.js";
import { DIE, HALF, atRest } from "./dice.js";
import { TOP } from "./terrain.js";

const DECK = 0.06; // the raft's deck over the water: the dice lie on it
const VS = `varying vec3 vL, vN; void main(){ vL = position; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`;
// a die of ivory resin with black pips, lit by the sun (or the moon) of the scene, a soft sky light from above
const FS = `varying vec3 vL, vN; uniform float uHalf, uPips[6]; uniform vec3 uSun, uSunC, uSky; uniform float uA;
void main(){
  vec3 l = vL / uHalf, a3 = abs(l); int ax = a3.x > a3.y && a3.x > a3.z ? 0 : a3.y > a3.z ? 1 : 2; vec2 q = ax == 0 ? l.yz : ax == 1 ? l.xz : l.xy; float sg = ax == 0 ? l.x : ax == 1 ? l.y : l.z; int side = ax * 2 + (sg > 0. ? 0 : 1); float num = 0.; for (int i = 0; i < 6; i++) if (i == side) num = uPips[i];
  vec2 pc = clamp(floor(q / .5 + .5), -1., 1.), d = q - pc * .5; bool mid = pc == vec2(0.), slash = pc.x * pc.y > .5, other = pc.x * pc.y < -.5, row = pc.x == 0. && pc.y != 0. ? false : pc.y == 0. && pc.x != 0.; bool on = mid ? mod(num, 2.) > .5 : slash ? num > 1.5 : other ? num > 3.5 : row ? num > 5.5 : false;
  float r = length(d) / .185, w = max(fwidth(length(q)) / .185, .03), k = on ? 1. - smoothstep(1. - w, 1. + w, r) : 0.;
  vec3 N = normalize(vN), alb = mix(vec3(.93, .89, .80), vec3(.04, .045, .05), k); float dif = max(0., dot(N, uSun)), sky = .55 + .45 * N.y;
  vec3 c = alb * (uSunC * dif + uSky * sky) + vec3(.06) * pow(max(0., dot(reflect(-uSun, N), vec3(0., 1., 0.))), 24.) * (1. - k);
  gl_FragColor = vec4(c, uA);
}`;

/** makeRaft(scene, { own, radius(): where the island ends (as far as the dice are concerned), signs(): [[x, z]] harbour signs, light(): { sun: Vector3 towards it, night } })
 *  → the "table" makeToss needs: reach, floor, inWay, signs, rest, roll, rolling, clearDice, busy, dice; and away(): the dice and the raft are gone (a moment after the result). */
export function makeRaft(scene, { own, radius, signs = () => [], light }) {
  const dieGeo = own((() => { const g = new BoxGeometry(DIE, DIE, DIE, 10, 10, 10).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, r = 0.075, q = new Vector3(), c = new Vector3(), k = HALF - r; for (let i = 0; i < p.count; i += 1) { q.fromBufferAttribute(p, i); c.set(...[q.x, q.y, q.z].map((v) => Math.min(k, Math.max(-k, v)))); q.sub(c).normalize(); n.setXYZ(i, q.x, q.y, q.z); q.multiplyScalar(r).add(c); p.setXYZ(i, q.x, q.y, q.z); } return g; })());
  const sunU = { uSun: { value: new Vector3(0, 1, 0) }, uSunC: { value: new Vector3(0.8, 0.78, 0.72) }, uSky: { value: new Vector3(0.42, 0.45, 0.5) } };
  const dice = [0, 1].map((i) => { const u = { ...sunU, uHalf: { value: HALF }, uPips: { value: [1, 6, 2, 5, 3, 4] }, uA: { value: 1 } }, m = own(new ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, transparent: true })), e = new Mesh(dieGeo, m); e.frustumCulled = false; e.visible = false; e.renderOrder = 11; e.name = `die${i}`; e.raycast = () => {}; scene.add(e); return { e, u }; });
  // the raft: a few planks side by side on two cross beams, a little lower at the rim than the deck
  const raft = new Mesh(undefined, own(new MeshLambertMaterial({ vertexColors: true }))); raft.visible = false; raft.renderOrder = 2; raft.frustumCulled = false; raft.raycast = () => {}; scene.add(raft);
  let size = null; const build = (w, d) => { const b = new Batch(), n = Math.max(4, Math.round(w / 0.32)), pw = w / n; for (let i = 0; i < n; i += 1) b.add(new BoxGeometry(pw * 0.92, 0.05, d * (0.96 + 0.02 * ((i * 7) % 3))), M(-w / 2 + pw * (i + 0.5), DECK - 0.025, 0), i % 2 ? "#7E5733" : "#9A6B3F");
    [-1, 1].forEach((k) => b.add(new BoxGeometry(w * 1.04, 0.04, 0.09), M(0, DECK - 0.065, k * d * 0.32), "#5E3E24")); raft.geometry.dispose(); raft.geometry = b.build(); };
  let act = null, room = null, gone = 0, restAt = 0;
  const pose = (t) => { const F = act.t.frames, s = Math.min(F.length - 1, t * 120), i = Math.floor(s), f = s - i, A = F[i], B1 = F[Math.min(F.length - 1, i + 1)]; dice.forEach((d, k) => { const a = A[k], b = B1[k]; d.e.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f); d.e.quaternion.set(a[3], a[4], a[5], a[6]).slerp(d.e.quaternion.clone().set(b[3], b[4], b[5], b[6]), f); }); };
  const lit = () => { const L = light(); sunU.uSun.value.copy(L.sun).normalize(); if (L.night) { sunU.uSunC.value.set(0.42, 0.46, 0.56); sunU.uSky.value.set(0.22, 0.25, 0.32); } else { sunU.uSunC.value.set(0.78, 0.74, 0.66); sunU.uSky.value.set(0.42, 0.45, 0.5); } };
  const show = (r) => { room = r; const w = r.x1 - r.x0 + 0.3, d = r.z1 - r.z0 + 0.25; if (!size || size[0] !== w || size[1] !== d) { size = [w, d]; build(w, d); } raft.position.set((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2); raft.visible = true; dice.forEach((x) => { x.u.uA.value = 1; }); };
  const reach = () => radius();
  const inWay = (x, y, z) => Math.hypot(x, z) < radius() && y < TOP + 0.75;
  function roll(t, two, ms, { still = false, onLand } = {}) {
    if (!t) return false; gone = 0; lit(); const r = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }; t.frames.at(-1).forEach((d) => { r.x0 = Math.min(r.x0, d[0] - HALF); r.x1 = Math.max(r.x1, d[0] + HALF); r.z0 = Math.min(r.z0, d[2] - HALF); r.z1 = Math.max(r.z1, d[2] + HALF); });
    show(r); act = { t, k: Math.max(1, t.end * 1000 / ms), at: performance.now(), onLand }; t.pips(two).forEach((p, i) => { dice[i].u.uPips.value = p; dice[i].e.visible = true; }); if (still) { pose(99); act = null; restAt = performance.now(); return true; } restAt = 0; pose(0); return true;
  }
  /** The next picture of the throw; false when the dice lie still. */
  function rolling(now) { if (!act) return false; const t = Math.max(0, now - act.at) / 1000 * act.k; if (act.onLand && t >= act.t.first) { act.onLand(); act.onLand = null; } pose(t); if (t >= act.t.end) { act = null; restAt = now; } return true; }
  return {
    reach, floor: DECK, inWay, get signs() { return signs().map(([x, z]) => [[x - 0.3, TOP + 0.05, z - 0.18], [x + 0.3, TOP + 0.05, z - 0.18], [x + 0.3, TOP + 0.05, z + 0.18], [x - 0.3, TOP + 0.05, z + 0.18]]); },
    rest: (seed, r) => atRest({ seed, room: r, floor: DECK }), roll, rolling, dice, raft, get busy() { return !!act; }, get room() { return room; }, get restAt() { return restAt; }, get endT() { return act ? act.t.end : 0; }, set restAt(v) { restAt = v; },
    clearDice() { act = null; dice.forEach((d) => { d.e.visible = false; }); raft.visible = false; gone = 0; },
    /** a moment after the result the dice and the raft fade out (s: seconds since they came to rest; calm: at once) */
    fade(k) { dice.forEach((d) => { d.u.uA.value = k; }); raft.visible = k > 0.35; if (k <= 0) { dice.forEach((d) => { d.e.visible = false; }); raft.visible = false; } },
    seek(t) { act.at = performance.now() - t * 1000 / act.k; pose(t); }, light: lit,
  };
}
