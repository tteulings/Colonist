// w103 3D board, the WORLD look: the mist of the Mist map, one bank over every tile nobody has found. It is made from what everybody sees: which tiles are
// still covered, and nothing else is known here (src/board3d/adapter.js; test: tests/board3d-mist-w103.mjs). In the middle it lets nothing through at all;
// towards the tiles in sight it gets lower and thinner, and beyond the edge of the map it lies out over the sea.
import { BufferGeometry, Float32BufferAttribute } from "../vendor/three-board3d.js";
import { inHexN, S3 } from "./terrain.js";

/** Distance to a tile of size 1 (0 inside). */
export const toHex = (x, z) => { if (inHexN(x, z) <= 1) return 0; let d = 9; for (let i = 0; i < 6; i += 1) { const a = (60 * i - 30) * Math.PI / 180, ax = Math.cos(a), az = Math.sin(a), ex = Math.cos(a + Math.PI / 3) - ax, ez = Math.sin(a + Math.PI / 3) - az, t = Math.max(0, Math.min(1, (x - ax) * ex + (z - az) * ez)); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); } return d; };
const nearest = (l, x, z, most) => { let d = most; for (const h of l) { const u = x - h.x, v = z - h.z; if (Math.hypot(u, v) - 1 < d) d = Math.min(d, toHex(u, v)); } return d; };
/** The places round the map where there is no tile: open sea. */
export function around(hexes) { const key = (x, z) => `${Math.round(x * 4)},${Math.round(z * 4)}`, on = new Set(hexes.map((h) => key(h.x, h.z))), out = []; hexes.forEach((h) => { for (let i = 0; i < 6; i += 1) { const x = h.x + Math.cos(i * Math.PI / 3) * S3, z = h.z + Math.sin(i * Math.PI / 3) * S3, k = key(x, z); if (!on.has(k)) { on.add(k); out.push({ x, z }); } } }); return out; }

/** For a vertex shader: how far the ground at p still has to come up (a tile that was just found rises while the mist opens; at most three at once). Its sides stay where they are: roads and towns do not move. */
export const RISE = "uniform vec4 uUp[3]; float rise(vec2 p){ float y = 0.; for (int i = 0; i < 3; i++) { vec2 l = abs(p - uUp[i].xy); float d = max(l.x, l.x * .5 + l.y * .8660254) / .8660254; y += uUp[i].z * smoothstep(.98, .74, d); } return y; }";
const LOW = 0.5, HIGH = 1.1;
/** How deep in the mist a point is: 0 at its edge, more further in. */
export const depthIn = (fog, clear, x, z) => { const o = nearest(fog, x, z, 1); return o >= 0.95 ? -0.1 : Math.min(nearest(clear, x, z, HIGH), o > 0 ? 0.62 - o * 0.95 : HIGH); };

export function makeMist({ mine, LIGHT, U, ShaderMaterial, defines, step }) {
  const mat = mine(new ShaderMaterial({ transparent: true, depthWrite: false, defines: { ...defines }, uniforms: { ...U, uLift: { value: 1 } }, vertexShader: `
    attribute vec2 deep; varying vec3 vP; varying float vD; uniform float uT, uLift; uniform sampler2D uGrain;
    void main(){ float d = mix(deep.y, deep.x, uLift); vec3 p = position; vec4 a = texture2D(uGrain, p.xz * .085 + uT * vec2(.0016, .0008)), b = texture2D(uGrain, p.xz * .031 - uT * vec2(.0007, .0011)); float n = a.b * .6 + b.g * .4;
      p.y = .13 + smoothstep(.06, .75, d) * (.15 + .34 * n); vP = p; vD = d; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, fragmentShader: `${LIGHT}
    varying vec3 vP; varying float vD;
    float puff(vec2 p){ vec4 a = texture2D(uGrain, p * .085 + uT * vec2(.0016, .0008)), b = texture2D(uGrain, p * .031 - uT * vec2(.0007, .0011)), c = texture2D(uGrain, p * .21 + uT * vec2(-.0021, .0016)); return a.b * .5 + b.g * .32 + c.g * .30; }
    void main(){ vec2 p = vP.xz; float n = puff(p), k = .05, nx = puff(p + vec2(k, 0.)), nz = puff(p + vec2(0., k)), f = texture2D(uGrain, p * .33 + uT * .003).g;
      float a = smoothstep(.02, .34, vD + (n - .55) * .34 + (f - .5) * .10 * (1. - smoothstep(.3, .6, vD))); if (vD > .62) a = 1.; if (vD <= 0.) a = 0.; a *= smoothstep(0., .07, vD); if (a < .004) discard;
      vec3 N = normalize(vec3((n - nx) / k * .34, 1., (n - nz) / k * .34)); float nl = clamp(dot(N, uSunDir) * .72 + .28, 0., 1.), sh = cloud(p);
      vec3 alb = mix(vec3(.50, .56, .61), vec3(.80, .83, .85), smoothstep(.36, .76, n)); vec3 c = alb * (uSun * nl * sh * .46 + sky(N) * .92) * mix(.9, 1., smoothstep(.0, .5, vD)); gl_FragColor = vec4(film(air(c, vP)), a); }` }));
  let was = null, geo = null, go = false; const lift = mat.uniforms.uLift, up = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], ease = (k) => k * k * (3 - 2 * k), move = () => { const k = Math.max(0, Math.min(1, (lift.value - 0.12) / 0.8)); up.forEach((q) => { q[2] = q[3] ? -LOW * (1 - ease(k)) : 0; }); }, flat = () => { U.uUp.value = up.flat(); };
  let news = new Set(); const M = {
    /** Its number waits until the mist is half gone. */
    get hidden() { return lift.value < 0.5 && news.size > 0; }, waits: (id) => lift.value < 0.5 && news.has(id),
    mat, get geo() { return geo; }, get lifting() { return go && lift.value < 1; },
    /** The ground of what was found is painted: now the mist goes up from it. */
    open(calm) { if (lift.value < 1) { go = true; if (calm) lift.value = 1; move(); flat(); } }, pass(dt) { if (go) lift.value = Math.min(1, lift.value + dt / 1.1); move(); flat(); },
    /** The tiles that are covered now. */
    set(B, R) {
      const fog = B.hexes.filter((h) => h.resource === "fog"), k = fog.map((h) => h.id).join(); if (was?.k === k && was.key === B.key) return; const old = was?.key === B.key ? was : null; go = false; lift.value = old ? 0 : 1; const found = old ? B.hexes.filter((h) => h.resource !== "fog" && old.ids.has(h.id)) : [], rises = found.filter((h) => h.resource !== "sea" && !h.lake); news = new Set(found.map((h) => h.id)); up.forEach((q, i) => { const h = rises.length <= 3 && rises[i]; q[0] = h ? h.x : 0; q[1] = h ? h.z : 0; q[3] = h ? 1 : 0; }); move(); flat();
      const clear = B.hexes.filter((h) => h.resource !== "fog"), n = Math.ceil(2 * R / step), s = 2 * R / n, m = n + 1, D = new Float32Array(m * m), P = [], A = [], ix = [], id = new Int32Array(m * m).fill(-1), v = (q) => { if (id[q] < 0) { id[q] = P.length / 3; const i = q % m, j = (q - i) / m; P.push(i * s - R, 0, j * s - R); A.push(D[q], old?.m === m ? old.D[q] : D[q]); } return id[q]; };
      for (let j = 0; j < m; j += 1) for (let i = 0; i < m; i += 1) D[j * m + i] = depthIn(fog, clear, i * s - R, j * s - R);
      for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) { const q = j * m + i, c = [q, q + 1, q + m, q + m + 1]; if (Math.max(...c.map((o) => Math.max(D[o], old?.m === m ? old.D[o] : -1))) <= 0) continue; if ((i + j) % 2) ix.push(v(c[0]), v(c[2]), v(c[3]), v(c[0]), v(c[3]), v(c[1])); else ix.push(v(c[0]), v(c[2]), v(c[1]), v(c[1]), v(c[2]), v(c[3])); }
      const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(P, 3)); g.setAttribute("deep", new Float32BufferAttribute(A, 2)); g.setIndex(ix); geo = g; was = { k, key: B.key, m, D, ids: new Set(fog.map((h) => h.id)) };
    },
    };
  return M;
}
