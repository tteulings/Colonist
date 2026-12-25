// w103 3D board, the WORLD look: the mist of the Mist map, one bank over every tile nobody has found. It is made from what everybody sees: which tiles are
// still covered, and nothing else is known here (src/board3d/adapter.js; test: tests/board3d-mist-w103.mjs). In the middle it lets nothing through at all;
// towards the tiles in sight it gets lower and thinner, and beyond the edge of the map it lies out over the sea.
import { BufferGeometry, Float32BufferAttribute, DataTexture, LinearFilter } from "../vendor/three-board3d.js";
import { inHexN, S3 } from "./terrain.js";

/** Distance to a tile of size 1 (0 inside). */
export const toHex = (x, z) => { if (inHexN(x, z) <= 1) return 0; let d = 9; for (let i = 0; i < 6; i += 1) { const a = (60 * i - 30) * Math.PI / 180, ax = Math.cos(a), az = Math.sin(a), ex = Math.cos(a + Math.PI / 3) - ax, ez = Math.sin(a + Math.PI / 3) - az, t = Math.max(0, Math.min(1, (x - ax) * ex + (z - az) * ez)); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t)); } return d; };
const nearest = (l, x, z, most) => { let d = most; for (const h of l) { const u = x - h.x, v = z - h.z; if (Math.hypot(u, v) - 1 < d) d = Math.min(d, toHex(u, v)); } return d; };
/** The places round the map where there is no tile: open sea. */
export function around(hexes) { const key = (x, z) => `${Math.round(x * 4)},${Math.round(z * 4)}`, on = new Set(hexes.map((h) => key(h.x, h.z))), out = []; hexes.forEach((h) => { for (let i = 0; i < 6; i += 1) { const x = h.x + Math.cos(i * Math.PI / 3) * S3, z = h.z + Math.sin(i * Math.PI / 3) * S3, k = key(x, z); if (!on.has(k)) { on.add(k); out.push({ x, z }); } } }); return out; }

/** For a vertex shader: how far the ground at p still has to come up (a tile that was just found rises while the mist opens; at most six at once). Its sides stay where they are: roads and towns do not move. */
export const RISE = "uniform vec4 uUp[6]; float rise(vec2 p){ float y = 0.; for (int i = 0; i < 6; i++) { vec2 l = abs(p - uUp[i].xy); float d = max(l.x, l.x * .5 + l.y * .8660254) / .8660254; y += uUp[i].z * smoothstep(.98, .74, d); } return y; }";
const PLAIN = Object.fromEntries(Object.entries({ wood: [58, 76, 36], sheep: [96, 136, 70], wheat: [212, 170, 84], brick: [186, 108, 68], ore: [124, 124, 122], desert: [214, 186, 134], gold: [214, 170, 70] })); // as a picture has them (0..255)
const LOW = 0.5, HIGH = 1.1;
/** How deep in the mist a point is: 0 at its edge, more further in. */
export const depthIn = (fog, clear, x, z) => {
  const far = nearest(fog, x, z, 0.4) / 0.4; if (far <= 0) return nearest(clear, x, z, HIGH); let e = 0; for (const h of fog) { const d = Math.hypot(x - h.x, z - h.z); if (d < 4) e += Math.exp(-3 * d); } // beyond the map: a round, soft edge, not the outline of the tiles
  const o = e ? -Math.log(e) / 3 - 0.45 + 0.23 * Math.sin(x * 1.9 + z * 0.8 + 1.1) + 0.17 * Math.sin(z * 2.7 - x * 1.3) + 0.09 * Math.sin(x * 4.3 + z * 3.1) : 9; /* ragged by where it lies, nothing else */ return o >= 1.8 ? -0.28 : Math.min(nearest(clear, x, z, HIGH), HIGH + (0.8 - Math.max(0, o) * 0.6 - HIGH) * far);
};

export function makeMist({ own, mine, LIGHT, U, ShaderMaterial, defines, step }) {
  const uHex = { value: [0, 0] }, mat = mine(new ShaderMaterial({ transparent: true, depthWrite: false, defines: { ...defines }, uniforms: { ...U, uHex }, vertexShader: `
    attribute vec2 deep; varying vec3 vP; varying float vD; uniform float uT, uLift; uniform sampler2D uGrain;
    void main(){ float d = mix(deep.y, deep.x, uLift); vec3 p = position; vec4 a = texture2D(uGrain, p.xz * .062 + uT * vec2(.0016, .0004)), b = texture2D(uGrain, p.xz * .024 - uT * vec2(.0009, .0006)); float n = a.b * .6 + b.g * .4;
      p.y = .13 + smoothstep(0., .3, d) * .07 + smoothstep(.1, 1.05, d) * (.10 + .30 * n); vP = p; vD = d; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, fragmentShader: `${LIGHT}
    varying vec3 vP; varying float vD; uniform vec2 uHex;
    vec2 wind(vec2 p){ return vec2(p.x * .8 + p.y * .6, (p.y * .8 - p.x * .6) * 2.1); }
    float low(vec2 p){ vec2 q = wind(p); return texture2D(uGrain, q * .05 + uT * vec2(.0010, .0003)).b * .6 + texture2D(uGrain, q * .021 - uT * vec2(.0006, .0004)).g * .4; }
    float high(vec2 p){ vec2 q = wind(p); return texture2D(uGrain, q * .036 + uT * vec2(.0030, .0006) + .37).b * .7 + texture2D(uGrain, q * .11 + uT * vec2(.0036, .0010)).b * .3; }
    // the outline of every hidden place, all alike: whether a place is hidden is asked of the same picture that casts the shadow, in the middle of the place
    float ring(vec2 g){ vec2 l = g - uHex; float r = l.y / 1.5, q = l.x / 1.7320508 - r * .5; vec3 c = vec3(q, r, -q - r), n = floor(c + .5), d = abs(n - c); if (d.x > d.y && d.x > d.z) n.x = -n.y - n.z; else if (d.y > d.z) n.y = -n.x - n.z; vec2 m = vec2(1.7320508 * (n.x + n.y * .5), 1.5 * n.y);
      vec2 o = texture2D(uMist, (m + uHex) * uMistAt.x + uMistAt.y).rg; l = abs(l - m); return smoothstep(.055, .02, .8660254 - max(l.x, l.x * .5 + l.y * .8660254)) * smoothstep(.70, .76, mix(o.g, o.r, uLift)); }
    // two layers: a quiet grey-blue one below, that lets nothing through, and drawn-out wisps over it that go faster and lie higher
    void main(){ vec2 p = vP.xz; vec3 to = normalize(cameraPosition - vP); float n = low(p), k = .14; vec2 up = p - to.xz / max(.3, to.y) * .16; float w = smoothstep(.46, .74, high(up)), ws = smoothstep(.46, .74, high(up + uSunDir.xz * .22));
      float e = 1. - smoothstep(.4, .7, vD), a = smoothstep(.02, .46, vD + ((n - .5) * .7 + (w - .4) * .22) * e); a = mix(1., a, e) * smoothstep(0., .14, vD); if (a < .004) discard;
      vec3 N = normalize(vec3((n - low(p + vec2(k, 0.))) / k * .55, 1., (n - low(p + vec2(0., k))) / k * .55)); float nl = clamp(dot(N, uSunDir) * .75 + .25, 0., 1.), sh = clouds(p);
      vec3 base = mix(vec3(.24, .32, .40), vec3(.42, .51, .59), smoothstep(.34, .68, n)) * (1. - .24 * ws * (1. - w)), alb = mix(base, vec3(.60, .68, .74), w * .72); alb = mix(alb, vec3(.46, .54, .60), .5 * uNight) * (1. - .30 * ring(p - to.xz / max(.3, to.y) * (vP.y - .15)));
      vec3 c = alb * (uSun * nl * sh * .46 + sky(N) * .88) * mix(vec3(1.), vec3(1.84, 1.36, 1.0), uNight); gl_FragColor = vec4(film(air(c, vP)), a); }` }));
  let was = null, geo = null, go = false, time = 1, shade = null; // time: 0..1 of a tile being found
  // items: the tiles that rise, and those whose ground is not painted yet. Until it is they have the plain colour of their land (PLAIN), however many there are: a tile that was found never waits under the mist for the painter.
  let items = []; const hue = new Uint8Array(64 * 64 * 4), plain = own(new DataTexture(hue, 64, 64, 1023)); plain.needsUpdate = true; U.uPlain.value = plain; const lift = U.uLift, ease = (k) => k * k * (3 - 2 * k), move = () => { const c = (q) => Math.max(0, Math.min(1, q)), k = c((time - 0.42) / 0.58); lift.value = ease(c(time / 0.6)); /* first the mist goes, then the land comes up */ const up = new Array(24).fill(0); items.filter((q) => q.rise).forEach((q, i) => up.splice(i * 4, 3, q.x, q.z, -LOW * (1 - ease(k)))); U.uUp.value = up; colour(); };
  /** The plain colours, one dot for every place on the map (as the painter's map of the tiles, world.js chart()): any number of tiles at once. */
  let shown = "", ox = 0, oz = 0; function colour() { const s = items.map((q) => `${q.at}:${q.plain}`).join(); if (s === shown) return; shown = s; hue.fill(0); let any = 0; items.forEach((q) => { if (q.plain > 0) { hue.set([...q.c, Math.round(q.plain * 255)], q.at * 4); any = 1; } }); plain.needsUpdate = true; U.uPlainAt.value = [ox, oz, any]; }
  let news = new Set(); const M = {
    /** Its number waits until the land is mostly up. */
    get hidden() { return time < 0.84 && news.size > 0; }, waits: (id) => time < 0.84 && news.has(id),
    mat, get geo() { return geo; }, get lifting() { return go && (time < 1 || items.some((q) => q.done && q.plain > 0)); },
    get gone() { return time >= 1; }, get left() { return was ? was.ids.size : 0; },
    /** The land of what was found is there: now the mist goes up from it. */
    open(calm) { go = true; if (calm) { time = 1; items.forEach((q) => { if (q.done) q.plain = 0; }); } move(); }, pass(dt) { if (go) { time = Math.min(1, time + dt / 1.05); items.forEach((q) => { if (q.done) q.plain = Math.max(0, q.plain - dt / 0.4); }); } move(); },
    /** Its ground is painted too. */
    painted() { items.forEach((q) => { q.done = true; }); go = true; },
    /** The tiles that are covered now. In small pieces, like the land. */
    * set(B, R) {
      const fog = B.hexes.filter((h) => h.resource === "fog"), k = fog.map((h) => h.id).join(); if (was?.k === k && was.key === B.key) return; const clear = B.hexes.filter((h) => h.resource !== "fog"), n = Math.ceil(2 * R / step), s = 2 * R / n, m = n + 1, D = new Float32Array(m * m); for (let j = 0; j < m; j += 1) { for (let i = 0; i < m; i += 1) D[j * m + i] = depthIn(fog, clear, i * s - R, j * s - R); yield; }
      const old = was?.key === B.key ? was : null; go = false; time = old ? 0 : 1; const found = old ? B.hexes.filter((h) => h.resource !== "fog" && old.ids.has(h.id)) : [], rises = found.filter((h) => h.resource !== "sea" && !h.lake); news = new Set(found.map((h) => h.id)); items = [...(old ? items.filter((q) => !q.done).map((q) => ({ ...q, rise: false })) : []), ...rises.map((h, i) => ({ x: h.x, z: h.z, at: (h.r_ + 32) * 64 + h.q_ + 32, rise: i < 6 /* as many as rise() knows; more at once are simply there */, plain: 1, done: false, c: PLAIN[h.resource] || PLAIN.desert }))]; if (rises[0]) { const h = rises[0]; ox = h.x - S3 * (h.q_ + h.r_ / 2); oz = h.z - 1.5 * h.r_; } move();
      const P = [], A = [], ix = [], id = new Int32Array(m * m).fill(-1), v = (q) => { if (id[q] < 0) { id[q] = P.length / 3; const i = q % m, j = (q - i) / m; P.push(i * s - R, 0, j * s - R); A.push(D[q], old?.m === m ? old.D[q] : D[q]); } return id[q]; };
      for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) { const q = j * m + i, c = [q, q + 1, q + m, q + m + 1]; if (Math.max(...c.map((o) => Math.max(D[o], old?.m === m ? old.D[o] : -1))) <= 0) continue; if ((i + j) % 2) ix.push(v(c[0]), v(c[2]), v(c[3]), v(c[0]), v(c[3]), v(c[1])); else ix.push(v(c[0]), v(c[2]), v(c[1]), v(c[1]), v(c[2]), v(c[3])); }
      const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(P, 3)); g.setAttribute("deep", new Float32BufferAttribute(A, 2)); g.setIndex(ix); geo = g;
      const T = new Uint8Array(m * m * 2); for (let q = 0; q < m * m; q += 1) { T[q * 2] = 255 * Math.max(0, Math.min(1, D[q])); T[q * 2 + 1] = old?.m === m ? 255 * Math.max(0, Math.min(1, old.D[q])) : T[q * 2]; } shade?.dispose(); shade = new DataTexture(T, m, m, 1030 /* two channels: now, before */); shade.minFilter = shade.magFilter = LinearFilter; shade.needsUpdate = true; U.uMist.value = shade; uHex.value = [fog[0]?.x || 0, fog[0]?.z || 0]; U.uMistAt.value = [1 / (s * m), (R / s + 0.5) / m]; // for the soft shadow on the land and the sea beside it
      was = { k, key: B.key, m, D, ids: new Set(fog.map((h) => h.id)) };
    },
    off() { U.uMistAt.value = [0, 0]; },
    dispose() { shade?.dispose(); shade = null; },
  };
  return M;
}
