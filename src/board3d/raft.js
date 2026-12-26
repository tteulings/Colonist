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

/** S: the dice of the island are shown S times the table's size, S chosen so that a die is about PX wide on the screen in the starting view (the values must be read at 360 on
 *  every map). The throw is worked out at the table's size (./dice.js): toss.js sees everything here divided by S ("die units"), the scene gets it back multiplied. */
let S = 1.5; const PX = 33; // w112 a die is about 30 px wide where the raft lies (measured at the middle of the board, 33: the raft lies farther off), whatever the size of the map; at least 28 at 360
/** makeRaft(scene, { own, radius(): where the island ends for the dice, in world units, signs(): [[x, z]] harbour signs, boats(): [[x, z]], light(): { sun, night } })
 *  → the "table" makeToss needs (in die units): reach, floor, inWay, signs, fixed(V), rest, roll, rolling, clearDice, busy, dice; view(V): the starting view in die units. */
export function makeRaft(scene, { own, radius, signs = () => [], boats = () => [], light }) {
  const dieGeo = own((() => { const g = new BoxGeometry(DIE, DIE, DIE, 10, 10, 10).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, r = 0.075, q = new Vector3(), c = new Vector3(), k = HALF - r; for (let i = 0; i < p.count; i += 1) { q.fromBufferAttribute(p, i); c.set(...[q.x, q.y, q.z].map((v) => Math.min(k, Math.max(-k, v)))); q.sub(c).normalize(); n.setXYZ(i, q.x, q.y, q.z); q.multiplyScalar(r).add(c); p.setXYZ(i, q.x, q.y, q.z); } return g; })());
  const sunU = { uSun: { value: new Vector3(0, 1, 0) }, uSunC: { value: new Vector3(0.8, 0.78, 0.72) }, uSky: { value: new Vector3(0.42, 0.45, 0.5) } };
  const dice = [0, 1].map((i) => { const u = { ...sunU, uHalf: { value: HALF }, uPips: { value: [1, 6, 2, 5, 3, 4] }, uA: { value: 1 } }, m = own(new ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, transparent: true })), e = new Mesh(dieGeo, m); e.frustumCulled = false; e.visible = false; e.renderOrder = 11; e.name = `die${i}`; e.raycast = () => {}; scene.add(e); return { e, u }; });
  // the raft: planks side by side on two cross beams; one mesh, one draw call
  const wood = own(new MeshLambertMaterial({ vertexColors: true, transparent: true })), raft = new Mesh(undefined, wood); raft.visible = false; raft.renderOrder = 2; raft.frustumCulled = false; raft.raycast = () => {}; scene.add(raft);
  let size = null; const build = (w, d) => { const b = new Batch(), n = Math.max(5, Math.round(w / 0.3)), pw = w / n; for (let i = 0; i < n; i += 1) b.add(new BoxGeometry(pw * 0.9, 0.06, d * (0.94 + 0.03 * ((i * 7) % 3))), M(-w / 2 + pw * (i + 0.5), DECK - 0.03, 0), ["#9A6B3F", "#8A5E36", "#A5764A"][i % 3]);
    [-1, 1].forEach((k) => b.add(new BoxGeometry(w * 1.05, 0.05, 0.12), M(0, DECK - 0.075, k * d * 0.3), "#5E3E24")); raft.geometry.dispose(); raft.geometry = b.build(); };
  let act = null, room = null, restAt = 0, since = 0, toss = null; const dk = () => DECK / S;
  const pose = (t) => { const F = act.t.frames, s = Math.min(F.length - 1, t * 120), i = Math.floor(s), f = s - i, A = F[i], B1 = F[Math.min(F.length - 1, i + 1)]; dice.forEach((d, k) => { const a = A[k], b = B1[k]; d.e.position.set((a[0] + (b[0] - a[0]) * f) * S, (a[1] + (b[1] - a[1]) * f) * S, (a[2] + (b[2] - a[2]) * f) * S); d.e.quaternion.set(a[3], a[4], a[5], a[6]).slerp(d.e.quaternion.clone().set(b[3], b[4], b[5], b[6]), f); }); };
  const lit = () => { const L = light(); sunU.uSun.value.copy(L.sun).normalize(); if (L.night) { sunU.uSunC.value.set(0.42, 0.46, 0.56); sunU.uSky.value.set(0.22, 0.25, 0.32); } else { sunU.uSunC.value.set(0.78, 0.74, 0.66); sunU.uSky.value.set(0.42, 0.45, 0.5); } };
  /** the raft under the room of the throws (the same place for every roll on this screen), y: how far it has come up (0..1) */
  const lay = (r, up, a = 1) => { wood.opacity = a; wood.depthWrite = a > 0.99; const w = (r.x1 - r.x0) * S + 0.35, d = (r.z1 - r.z0) * S + 0.3; if (!size || size[0] !== w || size[1] !== d) { size = [w, d]; build(w, d); } raft.position.set((r.x0 + r.x1) / 2 * S, -0.16 * (1 - up), (r.z0 + r.z1) / 2 * S); raft.visible = up > 0; };
  /** the raft under the room of the throws, and wider where a die would lie over its edge: both dice wholly on the wood (a turned die reaches HALF * 1.42 from its middle) */
  const onWood = (r, end) => { if (!r) return r; const e = HALF * 1.42 + 0.08; return { x0: Math.min(r.x0, ...end.map((d) => d[0] - e)), x1: Math.max(r.x1, ...end.map((d) => d[0] + e)), z0: Math.min(r.z0, ...end.map((d) => d[2] - e)), z1: Math.max(r.z1, ...end.map((d) => d[2] + e)) }; };
  /** how far the raft has come up at moment t of the throw, and how much of it is seen: it comes as the dice come into sight, and is all there as the first lands */
  const up = (t) => { const f = Math.max(0.12, act.t.first), k = Math.min(1, Math.max(0, (t - f * 0.6) / (f * 0.4))); return [k, k * k * (3 - 2 * k)]; };
  const inWay = (x, y, z) => Math.hypot(x, z) * S < radius() && y * S < TOP + 0.75;
  const quad = (x, z, a, b) => [[x - a, TOP + 0.05, z - b], [x + a, TOP + 0.05, z - b], [x + a, TOP + 0.05, z + b], [x - a, TOP + 0.05, z + b]];
  function roll(t, two, ms, { still = false, onLand } = {}) {
    if (!t) return false; lit(); room = onWood(toss?.room || room, t.frames.at(-1)); act = { t, k: Math.max(1, t.end * 1000 / ms), at: performance.now(), onLand }; since = act.at; t.pips(two).forEach((p, i) => { dice[i].e.scale.setScalar(S); dice[i].u.uPips.value = p; dice[i].u.uA.value = 1; dice[i].e.visible = true; });
    if (still) { pose(99); act = null; restAt = performance.now(); if (room) lay(room, 1); return true; } restAt = 0; pose(0); if (room) lay(room, 0, 0); return true;
  }
  /** The next picture of the throw; false when the dice lie still. */
  function rolling(now) { if (!act) return false; const t = Math.max(0, now - act.at) / 1000 * act.k; if (act.onLand && t >= act.t.first) { act.onLand(); act.onLand = null; } pose(t); if (room) lay(room, ...up(t)); /* it comes up while the dice fly in, and is there as they land */ if (t >= act.t.end) { act = null; restAt = now; } return true; }
  return {
    /** w112 at sea the dice come over the open water from beside the raft, along the coast and a little from outside, never across the island (a throw over the land did not pass on the Mist) and not from behind the bars at the top of the screen */
    from: (r, side, V) => { const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, o = Math.atan2(cz, cx), d = [1.35, -1.35, 1.1, -1.1][side], at = (j) => { const a = o + Math.sign(d) * (Math.abs(d) + 0.3 * j), out = j ? 0 : 0.8; return [cx + Math.cos(a) * 3.4 + Math.cos(o) * out, cz + Math.sin(a) * 3.4 + Math.sin(o) * out, 0.6]; };
      /* w112 from the open water beside the raft; is that out of the picture (a raft near its top edge), then turned toward the board until it is in it */
      for (let j = 0; V && j < 7; j += 1) { const p = at(j), q = V.project([p[0], 0.8, p[1]]); if (q[0] > 16 && q[0] < V.W - 16 && q[1] > 56 && q[1] < V.H - 16) return p; } return at(0); }, fly: 0.72, inSight: true /* a low, quick arc: the dice stay in the picture */,
    reach: () => (radius() + 0.45) / S, get floor() { return dk(); }, inWay, get signs() { return signs().map(([x, z]) => quad(x / S, z / S, 0.3 / S, 0.18 / S)); },
    /** where the raft may never lie, in px of the starting view: the harbour signs and the boats, with room to spare */
    fixed: (V) => [[0, -100, V.W, 44] /* room above the raft for the arc of the throw: the picture ends at the top */, ...[...signs().map(([x, z]) => quad(x, z, 0.45, 0.3)), ...boats().map(([x, z]) => quad(x, z, 0.55, 0.55))].map((l) => { const p = l.map((q) => V.project(q.map((v) => v / S))), X = p.map((q) => q[0]), Y = p.map((q) => q[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; })],
    view: (V) => { if (!V) return V; const a = V.project([0, TOP, 0]), b = V.project([1, TOP, 0]), u = Math.hypot(b[0] - a[0], b[1] - a[1]) || 30; S = Math.min(3.2, Math.max(1.2, PX / (DIE * u))); return { ...V, key: `${V.key}:raft${S.toFixed(2)}`, edge: V.edge / S, project: (p) => V.project([p[0] * S, p[1] * S, p[2] * S]) }; }, get S() { return S; },
    set toss(t) { toss = t; },
    rest: (seed, r) => atRest({ seed, room: r, floor: dk() }), roll, rolling, dice, raft, get busy() { return !!act; }, /** ms until the dice and the raft are gone (0: not there) */ goneIn(now) { /* by the clock alone, so a tip is not put off for ever when frames stall (a hidden tab) */ return act ? Math.max(0, act.at + act.t.end * 1000 / act.k + 1750 - now) : restAt ? Math.max(0, restAt + 1750 - now) : 0; }, get shown() { return dice[0].e.visible; }, get restAt() { return restAt; }, set restAt(v) { restAt = v; }, get endT() { return act ? act.t.end : 0; }, get firstT() { return act ? act.t.first : 0; },
    clearDice() { act = null; restAt = 0; dice.forEach((d) => { d.e.visible = false; }); raft.visible = false; },
    /** after the result: k from 1 (all there) to 0 (gone) */
    fade(k) { dice.forEach((d) => { d.u.uA.value = k; }); if (room) lay(room, 1, k); /* the raft and the dice fade together */ if (k <= 0) { dice.forEach((d) => { d.e.visible = false; }); raft.visible = false; } },
    seek(t) { act.at = performance.now() - t * 1000 / act.k; since = act.at; pose(t); if (room) lay(room, ...up(t)); }, light: lit,
  };
}
