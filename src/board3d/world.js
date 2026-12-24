// w91 3D board, the WORLD look: light, ground, water and materials of a real landscape seen from the air. The shape of the land is in ./world-land.js, the
// towns in ./world-town.js. No pictures are loaded: the ground is painted once on the graphics chip into two textures (colour + shade, slope + gloss), so that a
// frame only looks them up. One sun with soft shadows (baked with the position, like the living island), sky light, drifting cloud shadows, a light haze, a film curve.
import { ShaderMaterial, WebGLRenderTarget, OrthographicCamera, PlaneGeometry, BufferGeometry, Float32BufferAttribute, Mesh, Scene, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Color, Vector2, Vector3, Matrix4 } from "../vendor/three-board3d.js";
import { rng } from "./geo.js";
import { makeLand, kindOf, isLand } from "./world-land.js";
import { clamp } from "./terrain.js";

const REPEAT = 1000, NEAREST = 1003, RGBA = 1023;
export const LEVELS = { full: { bake: 2048, grid: 230, map: 512, taps: 5, lean: false }, light: { bake: 1024, grid: 140, map: 384, taps: 1, lean: true } };

/** Seamless grain: r fine, g middle, b broad, a crests. */
function grainTexture() {
  const S = 256, d = new Uint8Array(S * S * 4), R = rng(911), lay = (n) => { const g = Float32Array.from({ length: n * n }, () => R()); return (x, y) => { const u = x / S * n, v = y / S * n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), q = (m, k) => g[(k % n) * n + (m % n)]; return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; }; }, f = [[128, 64, 32], [32, 16, 64], [4, 8, 16]].map((l) => l.map(lay)), c = [lay(12), lay(27)];
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) { const i = (y * S + x) * 4; f.forEach((l, k) => { d[i + k] = 255 * (l[0](x, y) * 0.5 + l[1](x, y) * 0.3 + l[2](x, y) * 0.2); }); d[i + 3] = 255 * ((1 - Math.abs(c[0](x, y) * 2 - 1)) * 0.6 + (1 - Math.abs(c[1](x, y) * 2 - 1)) * 0.4); }
  const t = new DataTexture(d, S, S, RGBA); t.wrapS = t.wrapT = REPEAT; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Small waves as slopes (rg) and height (b), seamless: many short sines that fit the square, all from about one side. */
function waveTexture() {
  const S = 256, d = new Uint8Array(S * S * 4), R = rng(77), W = Array.from({ length: 34 }, (_, i) => { const k = 2 + i * 0.62, a = 0.7 + (R() - 0.5) * 2.3; const m = Math.round(Math.cos(a) * k), n = Math.round(Math.sin(a) * k); return [m, n, R() * 6.283, 1 / (1.6 + Math.hypot(m, n))]; });
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) { let h = 0, p = 0, q = 0; W.forEach(([m, n, f, a]) => { const t = (m * x + n * y) / S * 6.28318 + f, s = Math.sin(t), e = Math.exp(s - 1), c = Math.cos(t) * e * a; h += e * a; p += c * m; q += c * n; }); const i = (y * S + x) * 4; d[i] = clamp(128 + p * 17, 0, 255); d[i + 1] = clamp(128 + q * 17, 0, 255); d[i + 2] = clamp(h * 62, 0, 255); d[i + 3] = 255; }
  const t = new DataTexture(d, S, S, RGBA); t.wrapS = t.wrapT = REPEAT; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** Light, shared by land, pieces and water. */
const LIGHT = `
  uniform vec3 uSunDir, uSun, uSkyTop, uSkyLow, uGround, uHaze; uniform vec4 uFog; uniform highp sampler2DShadow uShadow; uniform mat4 uShadowM; uniform float uT, uNight, uExp; uniform sampler2D uGrain; uniform vec2 uCloud;
  float sunAt(vec3 p){ vec4 q = uShadowM * vec4(p, 1.); vec3 c = q.xyz / q.w; if (c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1. || c.z > 1.) return 1.; c.z -= .0012;
    #if TAPS > 1
    float s = texture(uShadow, c) * 2.; const float r = 1.5 / 2048.; s += texture(uShadow, c + vec3(r, .4 * r, 0.)) + texture(uShadow, c + vec3(-r, -.4 * r, 0.)) + texture(uShadow, c + vec3(-.4 * r, r, 0.)) + texture(uShadow, c + vec3(.4 * r, -r, 0.)); return s / 6.;
    #else
    return texture(uShadow, c);
    #endif
  }
  float cloud(vec2 p){ vec2 q = p * .021 + vec2(uT * .0011, uT * .0005); float n = texture2D(uGrain, q).b * .7 + texture2D(uGrain, q * 2.3 + .37).b * .3; return 1. - uCloud.x * smoothstep(uCloud.y, uCloud.y + .13, n); }
  vec3 sky(vec3 n){ return mix(uGround, mix(uSkyLow, uSkyTop, clamp(n.y, 0., 1.)), smoothstep(-.6, .35, n.y)); }
  vec3 air(vec3 c, vec3 p){ float d = distance(p, cameraPosition), f = (1. - exp(-max(0., d - uFog.x) * uFog.y)) * uFog.z * exp(-max(0., p.y) * uFog.w); return mix(c, uHaze, f); }
  vec3 crv(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
  /** From light to picture: a film curve with a soft shoulder, half on brightness, so that the colours of the players stay theirs. */
  vec3 film(vec3 c){ c *= uExp; float l = max(1e-4, dot(c, vec3(.2126, .7152, .0722))); c = mix(crv(c), min(vec3(1.), c * (crv(vec3(l)).x / l)), .7); return pow(c, vec3(1. / 2.2)); }`;

/** The painter of the ground: which tile, how high, how steep decide what lies there. out: 0 = colour + shade, 1 = slope of the fine relief + gloss. */
const PAINT = `precision highp int; varying vec2 vUv; uniform sampler2D uH, uTiles, uGrain; uniform float uR; uniform vec4 uO; uniform int uOut; uniform vec4 uPit[6];
  uint hs(int i, int j){ uint h = uint(i) * 374761393u + uint(j) * 668265263u; h = (h ^ (h >> 13)) * 1274126177u; return h ^ (h >> 16); }
  float h2(ivec2 p){ return float(hs(p.x, p.y) >> 8) / 16777216.; }
  float vn(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + ivec2(1, 0)), f.x), mix(h2(i + ivec2(0, 1)), h2(i + ivec2(1, 1)), f.x), f.y); }
  float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3; a *= .5; } return s / .97; }
  float H(vec2 p){ return texture2D(uH, p / (2. * uR) + .5).r; }
  const float S3 = 1.7320508;
  vec4 cell(vec2 q){ return texelFetch(uTiles, ivec2(q) + 32, 0) * 255.; }
  vec2 axial(vec2 p){ p -= uO.xy; float r = p.y / 1.5, q = p.x / S3 - r / 2.; vec3 c = vec3(q, r, -q - r), n = floor(c + .5), d = abs(n - c); if (d.x > d.y && d.x > d.z) n.x = -n.y - n.z; else if (d.y > d.z) n.y = -n.x - n.z; return n.xy; }
  vec2 mid(vec2 a){ return uO.xy + vec2(S3 * (a.x + a.y / 2.), 1.5 * a.y); }
  float inhex(vec2 l){ return max(abs(l.x), max(abs(l.x * .5 + l.y * .8660254), abs(l.x * .5 - l.y * .8660254))) / .8660254; }
  vec3 C(float r, float g, float b){ return pow(vec3(r, g, b) / 255., vec3(2.2)); }
  /** d: distance to a line between fields, c: the crop, a: the way the rows run (the same as parcel() in world-land.js, which plants the hedges). */
  vec3 parcel(float id, vec2 l){ float an = mod(id, 5.) * .63 + .3, u = l.x * cos(an) + l.y * sin(an) + .05 * sin(l.y * 4. + id), v = l.y * cos(an) - l.x * sin(an) + .05 * sin(l.x * 3.4 + id * 2.), rw = floor((v + .95) / .44), dv = abs(v + .95 - floor((v + .95) / .44 + .5) * .44), sh = fract(rw * .37 + id * .13) * .6, W = .62, cu = floor((u + 2. + sh) / W), du = abs(u + 2. + sh - floor((u + 2. + sh) / W + .5) * W);
    return vec3(min(du, dv), floor(h2(ivec2(int(cu) + int(id) * 7, int(rw) + 3)) * 4.), an + (h2(ivec2(int(cu) * 3, int(rw) + int(id))) > .5 ? 1.5707963 : 0.)); }
  /** Colour (rgb) and fine height (w) of one kind of ground; gloss goes out by itself. */
  vec4 kind(int k, float id, vec2 p, vec2 l, float y, float sl, float e, out float gl){
    float n = fb(p * 3.1), f = fb(p * 13.), g = vn(p * 61.), b = vn(p * 1.3 + 7.); gl = .06; vec3 c; float w = f * .010 + g * .0025;
    vec3 grass = mix(mix(C(74., 104., 42.), C(116., 138., 62.), n), C(142., 146., 78.), smoothstep(.5, .8, b) * .55); grass *= .82 + .36 * f;
    if (k == 1) { c = mix(C(44., 62., 30.), C(76., 88., 42.), smoothstep(.3, .75, n)) * (.7 + .6 * f); w *= 1.6; }
    else if (k == 2) { vec3 q = parcel(id, l); float t = q.y; c = mix(C(98., 138., 52.), C(140., 166., 74.), n) * (t < 1. ? .92 : t < 2. ? 1.1 : t < 3. ? 1. : 1.02); if (t == 3.) c = mix(c, C(170., 172., 88.), .4); c *= .84 + .3 * f; float r = abs(fract((l.x * cos(q.z) + l.y * sin(q.z)) * 9.) - .5) * 2.; if (t == 1.) c *= .95 + .1 * smoothstep(.4, .6, r); c = mix(c, C(82., 96., 44.), 1. - smoothstep(.012, .04, q.x)); c = mix(grass, c, smoothstep(.02, .1, e)); }
    else if (k == 3) { vec3 q = parcel(id, l); float t = q.y, s = (l.x * -sin(q.z) + l.y * cos(q.z)) + (y - .15) * .55 + .012 * sin((l.x * cos(q.z) + l.y * sin(q.z)) * 5. + id), row = .5 + .5 * sin(s * 6.28318 * 21.), tram = smoothstep(.40, .46, abs(fract(s * 4.2) - .5));
      if (t < 1.) { c = mix(C(214., 164., 60.), C(236., 196., 98.), n * .7 + .3 * f); c *= .86 + .22 * row; c = mix(c, C(168., 122., 52.), tram * .7); w = .016 + .006 * row - .014 * tram; } // ripe grain
      else if (t < 2.) { c = mix(C(222., 194., 124.), C(204., 170., 98.), n) * (.86 + .2 * row); w = .003 * row; } // stubble
      else if (t < 3.) { c = mix(C(112., 78., 48.), C(142., 102., 64.), n) * (.72 + .46 * row); w = .010 * row; } // ploughed
      else { c = mix(C(196., 172., 70.), C(168., 164., 66.), n) * (.86 + .22 * row); w = .012 + .005 * row; } // still turning
      float ed = smoothstep(.012, .036, q.x); c = mix(C(104., 112., 50.) * (.8 + .4 * f), c, ed); w *= ed; float in_ = smoothstep(.055, .1, e + (n - .5) * .05); c = mix(grass, c, in_); w = mix(f * .008, w, in_); }
    else if (k == 4) { vec2 pt = uPit[int(mod(id, 6.))].xy; float r = length((l - pt) * vec2(.88, 1.)) + (vn(p * 2.3 + vec2(40., 0.)) - .5) * .09, inp = 1. - smoothstep(.40, .50, r); vec3 clay = mix(C(186., 92., 54.), C(214., 128., 82.), n); float st = sin(y * 170. + n * 3.); clay *= .82 + .12 * st + .22 * f; clay = mix(clay, C(142., 62., 38.), smoothstep(.5, 1.6, sl) * .75); vec3 dry = mix(C(190., 124., 84.), C(164., 132., 78.), smoothstep(.4, .7, n)) * (.8 + .4 * f); c = mix(mix(grass, dry, smoothstep(.08, .24, e + (n - .5) * .2) * .85), clay, inp); w = f * .012 + inp * .004 * st; float wet = (1. - smoothstep(-.055, -.045, y)) * inp; c = mix(c, C(66., 116., 112.), wet); gl = mix(gl, .9, wet); w *= 1. - wet; }
    else if (k == 5) { float h = y - .15, st = fb(vec2(p.x * 2. + y * 3., y * 26. + n * 3.)), rock_ = smoothstep(.45, .95, sl + (n - .5) * .5); vec3 rock = mix(C(96., 98., 104.), C(158., 154., 148.), st); rock = mix(rock, C(126., 112., 98.), smoothstep(.55, .8, fb(p * 1.7 + 4.)) * .6); rock *= .72 + .5 * f; vec3 scree = mix(C(128., 124., 112.), C(150., 146., 134.), f), alp = mix(C(88., 104., 54.), C(124., 126., 78.), n) * (.8 + .4 * f); c = mix(alp, scree, smoothstep(.1, .3, h + (n - .5) * .2)); c = mix(c, rock, rock_); w = mix(f * .012, st * .034 + f * .02, rock_);
      float sn = smoothstep(.40, .50, h + (n - .5) * .22 - max(0., sl - 1.5) * .11); c = mix(c, vec3(.86, .90, .96), sn); w = mix(w, n * .012, sn); gl = mix(.10, .22, sn); }
    else if (k == 6) { float q = sin((p.x * .9 + p.y * 1.9 + 1.1 * fb(p * 1.6)) * 58.); c = mix(C(224., 192., 132.), C(238., 214., 160.), n) * (.92 + .1 * f) * (.97 + .03 * q); c = mix(c, C(198., 158., 104.), smoothstep(.35, .9, sl) * .5); w = .0035 * q + g * .001; c = mix(grass, c, smoothstep(.02, .14, e + (n - .5) * .16)); }
    else if (k == 7) { c = mix(mix(grass, C(176., 146., 84.), smoothstep(.35, .7, n) * .8), C(206., 166., 84.), smoothstep(.62, .8, f)); float wet = 1. - smoothstep(.105, .118, y); c = mix(c, C(58., 122., 128.), wet); gl = mix(gl, .95, wet); w *= 1. - wet; }
    else if (k == 8) { float wet = 1. - smoothstep(.098, .112, y); c = mix(grass, C(170., 156., 110.), 1. - smoothstep(.112, .135, y)); c = mix(c, mix(C(34., 92., 108.), C(78., 148., 140.), smoothstep(-.02, .1, y)), wet); gl = mix(gl, 1., wet); w *= 1. - wet; }
    else if (k == 9) { c = mix(C(176., 188., 192.), C(214., 222., 224.), n); w = n * .02; }
    else c = grass;
    // steep banks show earth, whatever grows on top
    if (k != 5 && k != 4 && k != 6 && k != 9) c = mix(c, C(126., 106., 76.) * (.7 + .5 * f), smoothstep(.95, 1.7, sl) * .8);
    return vec4(c, w); }
  vec4 ground(vec2 p, out float gl){
    float y = H(p); vec2 d = vec2(.03, 0.); float sl = length(vec2(H(p + d.xy) - H(p - d.xy), H(p + d.yx) - H(p - d.yx))) / .06; vec2 wb = (vec2(vn(p * 4.3), vn(p * 4.3 + 31.)) - .5) * .11, a = axial(p + wb), m = mid(a), l = p - m; vec4 t = cell(a); float e = 1. - inhex(l + wb), g0; vec4 c;
    if (t.r < .5) { // outside the tiles: grass above, then sand and rock, then the bottom of the sea
      c = kind(0, 0., p, l, y, sl, 1., g0); gl = g0;
    } else { c = kind(int(t.r + .5), t.g, p, l, y, sl, max(0., e), g0); gl = g0; }
    float n = fb(p * 5.), f = fb(p * 21.), off = texture2D(uH, p / (2. * uR) + .5).g; bool out_ = t.r < .5; float coast = max(smoothstep(.135, .10, y + (n - .5) * .03), out_ ? smoothstep(.10, .26, off + (n - .5) * .34) : 0.);
    if (out_ || y < .12 && t.r != 4. && t.r != 7. && t.r != 8.) { vec3 sand = mix(C(226., 206., 160.), C(202., 176., 126.), n) * (.93 + .12 * f), rock = mix(C(112., 106., 98.), C(164., 154., 138.), fb(vec2(p.x * 3. + p.y * 3., y * 40.))) * (.7 + .5 * f); float rk = smoothstep(.55, .95, sl + (n - .5) * .3); vec3 s = mix(sand, rock, rk); s = mix(s, s * vec3(.66, .63, .58), smoothstep(.035, .006, y)); c.rgb = mix(c.rgb, s, max(coast, out_ ? smoothstep(.6, 1., sl) : 0.)); c.w = mix(c.w, rk * f * .03 + (1. - rk) * f * .004, coast); gl = mix(gl, mix(.05, .4, smoothstep(.03, .0, y)), coast); }
    // the low ground between two tiles: an old track with verges, so that every tile can be told apart
    if (!out_) { vec2 q = l; float s = 1. - inhex(q), wv = (vn(p * 7.) - .5) * .02, tr = 1. - smoothstep(.014, .030, abs(s + wv)); vec4 o = vec4(0.); c.rgb = mix(c.rgb, C(74., 86., 40.) * (.75 + .5 * f), (1. - smoothstep(.03, .085, s + wv)) * .55 * (1. - coast)); c.rgb = mix(c.rgb, mix(C(196., 172., 128.), C(168., 140., 98.), f), tr * .82 * (1. - coast)); c.w *= 1. - tr * .7;
      if (t.b > .5) { float in_ = smoothstep(.02, .08, s), lu = dot(c.rgb, vec3(.3, .6, .1)); c.rgb = mix(c.rgb, mix(vec3(lu), vec3(.09, .10, .115), .5) * .8, in_ * .62); } }
    return c; }
  void main(){ vec2 p = (vUv - .5) * 2. * uR; float gl; vec4 c = ground(p, gl);
    if (uOut == 0) { float y = H(p), o = 0.; for (int i = 0; i < 12; i++) { float an = float(i) * .5236; vec2 d = vec2(cos(an), sin(an)); for (int j = 1; j < 4; j++) { float r = .035 * float(j * j); o += clamp((H(p + d * r) - y) / r - .06, 0., 1.4) * (j == 1 ? .4 : .5); } } gl_FragColor = vec4(pow(c.rgb, vec3(1. / 2.2)), clamp(1. - o / 13., .25, 1.)); }
    else { float q = 2. * uR / BAKE, g1; vec2 e = vec2(q, 0.); float hx = ground(p + e.xy, g1).w - c.w, hz = ground(p + e.yx, g1).w - c.w, k = 2.5 * uR / 256.; vec2 s = vec2(H(p + vec2(k * .5, 0.)) - H(p - vec2(k * .5, 0.)), H(p + vec2(0., k * .5)) - H(p - vec2(0., k * .5))) / k + vec2(hx, hz) / q * .8; s = s / (1. + length(s)); gl_FragColor = vec4(s * .5 + .5, gl, 1.); } }`;

export function makeWorld(renderer, { own, level = "full", home, sun }) {
  const L = LEVELS[level] || LEVELS.full, u = (v) => ({ value: v }), grain = own(grainTexture()), waves = own(waveTexture()), quad = new Mesh(own(new PlaneGeometry(2, 2)), null), flat = new Scene(), eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; flat.add(quad);
  const U = { uSunDir: u(new Vector3(0, 1, 0)), uSun: u(new Color()), uSkyTop: u(new Color()), uSkyLow: u(new Color()), uGround: u(new Color()), uHaze: u(new Color()), uFog: { value: [14, 0.05, 0.5, 1.1] }, uShadow: { get value() { return sun.shadow.map?.depthTexture || null; }, set value(_) { /* the shadow map makes it */ } }, uShadowM: { get value() { return sun.shadow.matrix; }, set value(_) { /* same */ } }, uT: u(0), uNight: u(0), uExp: u(1), uGrain: u(grain), uCloud: u(new Vector2(0.4, 0.55)) };
  const tiles = new Uint8Array(64 * 64 * 4), tileT = own(new DataTexture(tiles, 64, 64, RGBA)); tileT.minFilter = tileT.magFilter = NEAREST;
  const target = () => { const t = own(new WebGLRenderTarget(L.bake, L.bake, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false })); t.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); return t; }, skin = target(), form = target();
  const paintU = { uH: u(null), uTiles: u(tileT), uGrain: u(grain), uR: u(6), uO: { value: [0, 0, 0, 0] }, uOut: u(0), uPit: { value: [] } }, painter = own(new ShaderMaterial({ vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: PAINT.replace("BAKE", `${L.bake}.`), uniforms: paintU, depthTest: false, depthWrite: false }));
  let land = null, field = null, meshGeo = null, sig = "", shape = "";

  // ── materials ──
  const defines = { TAPS: L.taps }, landU = { ...U, uSkin: u(skin.texture), uForm: u(form.texture), uR: u(6) };
  const landMat = own(new ShaderMaterial({ defines, uniforms: landU, vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }", fragmentShader: `${LIGHT}
    varying vec3 vP; uniform sampler2D uSkin, uForm; uniform float uR;
    void main(){ vec2 q = vP.xz / (2. * uR) + .5; vec4 a = texture2D(uSkin, q), s = texture2D(uForm, q); vec3 alb = pow(a.rgb, vec3(2.2)); vec2 g = s.rg * 2. - 1.; g /= max(.06, 1. - length(g));
      float px = length(fwidth(vP.xz)), near = 1. - smoothstep(.004, .012, px); vec4 t = texture2D(uGrain, vP.xz * 5.5), t2 = texture2D(uGrain, vP.xz * 1.6 + .3); alb *= 1. + ((t.r - .5) * .55 + (t.g - .5) * .3) * near + (t2.g - .5) * .16; g += (t.rg - .5) * .35 * near;
      vec3 N = normalize(vec3(-g.x, 1., -g.y)), V = normalize(cameraPosition - vP); float nl = max(0., dot(N, uSunDir)), sh = nl > 0. ? sunAt(vP + vec3(0., .004, 0.) + N * .006) * cloud(vP.xz) : 0.; float ao = a.a;
      vec3 c = alb * (uSun * nl * sh + sky(N) * ao + uGround * (1. - ao) * .5); vec3 h = normalize(V + uSunDir); float sp = pow(max(0., dot(N, h)), mix(12., 160., s.b)) * s.b; c += uSun * sp * sh * (.25 + 1.6 * s.b * s.b); if (s.b > .5) c = mix(c, sky(reflect(-V, vec3(0., 1., 0.))) * .8, (s.b - .5) * .5);
      gl_FragColor = vec4(film(air(c, vP)), 1.); }` }));
  /** The material of everything that stands on the land. extra: moves the points; leafy: light shines a little through it, and its colour is broken up. */
  function piece(uFar, uNight, extra = "", { leafy = false, stone = true } = {}) {
    return own(new ShaderMaterial({ defines: { ...defines, ...(leafy ? { LEAFY: 1 } : {}), ...(stone ? { STONE: 1 } : {}) }, uniforms: { ...U, uFar, uNight }, vertexColors: true, vertexShader: `attribute float mk; uniform float uFar, uNight, uT; varying vec3 vP, vN, vC, vL; varying float vGlow, vSeat;
      void main(){ vec3 transformed = position, tn = vec3(1.); vec4 w = vec4(position, 1.); mat3 r = mat3(1.);
      #ifdef USE_INSTANCING_COLOR
        tn = instanceColor.rgb;
      #endif
      vC = color; vGlow = 0.; vSeat = mk > .5 && mk < 1.5 ? 1. : 0.; if (mk > 3.5 && mk < 4.5) vGlow = 1.; else if (mk > 1.5 && mk < 2.5) vGlow = .92; else if (vSeat > .5) vC = color * tn;
      #ifdef LEAFY
        vC = color * tn;
      #endif
      ${extra}
      #ifdef USE_INSTANCING
        r = mat3(instanceMatrix); w = instanceMatrix * vec4(transformed, 1.); vec3 s2 = vec3(dot(r[0], r[0]), dot(r[1], r[1]), dot(r[2], r[2])); vN = r * (normal / max(s2, vec3(1e-9)));
      #else
        w = vec4(transformed, 1.); vN = normal;
      #endif
      vL = position + w.xyz * .2; vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: `${LIGHT}
      varying vec3 vP, vN, vC, vL; varying float vGlow, vSeat;
      void main(){ vec3 N = normalize(vN), alb = vC; float px = length(fwidth(vP)), near = 1. - smoothstep(.003, .012, px), ao = 1.;
      #ifdef LEAFY
        vec4 t = texture2D(uGrain, vP.xz * 4.7 + vP.y * 2.3); alb *= .72 + .56 * t.g; N = normalize(N + (vec3(t.r, t.g, t.b) - .5) * 1.1);
      #else
        vec4 t = texture2D(uGrain, vP.xz * 9. + vec2(vP.y * 7., vP.y * 5.)); alb *= 1. + (t.r - .5) * .34 * near + (t.g - .5) * .16;
      #endif
        ao = clamp(.55 + (vP.y - .15) * 5., .62, 1.); if (vP.y < .1) ao = 1.;
        float nd = dot(N, uSunDir), nl = max(0., nd), sh = sunAt(vP + normalize(vN) * .012) * cloud(vP.xz);
      #ifdef LEAFY
        nl = max(0., nd * .72 + .28);
      #endif
        vec3 c = alb * (uSun * nl * sh + sky(N) * ao); c += alb * vSeat * uNight * .10; c = mix(c, vec3(2.6, 1.35, .42), vGlow * uNight);
        gl_FragColor = vec4(film(air(c, vP)), 1.); }` }));
  }
  // ── the water: how deep it is comes from the height map, so the foam follows every rock ──
  const seaU = { ...U, uH: u(null), uW: u(waves), uR: u(6), uDark: u(1), uFree: { value: [-1e5, 1e5] }, uMoon: { value: [0, 0, 0] }, uDeep: u(new Color("#07364f")), uMid: u(new Color("#12707f")), uShal: u(new Color("#4fb0a2")) };
  const seaMat = own(new ShaderMaterial({ defines, uniforms: seaU, vertexShader: "varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }", fragmentShader: `${LIGHT}
    varying vec3 vP; uniform sampler2D uH, uW; uniform float uR; uniform vec3 uDeep, uMid, uShal;
    void main(){ vec2 p = vP.xz, q = p / (2. * uR) + .5; float in_ = q.x > .002 && q.y > .002 && q.x < .998 && q.y < .998 ? 1. : 0., y = in_ > .5 ? texture2D(uH, q).r : -.75; y = mix(y, -.75, smoothstep(.72, .98, length(q - .5) * 2.)); float D = max(0., -y), off = in_ > .5 ? texture2D(uH, q).g : 3.;
      vec2 w1 = p * .23 + uT * vec2(.011, .017), w2 = p * .61 - uT * vec2(.021, -.012), w3 = p * 1.7 + uT * vec2(-.03, .043); vec3 a = texture2D(uW, w1).rgb, b = texture2D(uW, w2).rgb, d = texture2D(uW, w3).rgb; float calm_ = .35 + .65 * smoothstep(.02, .3, D); vec2 s = ((a.rg - .5) * .30 + (b.rg - .5) * .22 + (d.rg - .5) * .12) * calm_;
      vec3 V = normalize(cameraPosition - vP), N = normalize(vec3(-s.x, 1., -s.y)); float sh = sunAt(vec3(p.x, .01, p.y)) * cloud(p), bl = texture2D(uGrain, p * .035).b;
      vec3 c = mix(uShal, uMid, smoothstep(.0, .24, D)); c = mix(c, uDeep, smoothstep(.12, .55, D + (bl - .5) * .16)); vec3 bed = vec3(.60, .50, .32); c = mix(bed * .8, c, smoothstep(-.02, .085, D + (d.b - .5) * .02));
      float nl = max(0., dot(N, uSunDir)); c *= uSun * (.35 + .65 * nl) * sh * .55 + uSkyTop * 1.15; c += c * (a.b - .42) * .55; // lit from within, lighter on the backs of the waves
      float fr = .02 + .98 * pow(1. - max(0., dot(N, V)), 5.); vec3 R = reflect(-V, N); c = mix(c, mix(uSkyLow, uSkyTop, clamp(R.y, 0., 1.)) * 1.05, fr);
      vec3 h = normalize(V + uSunDir); float sp = pow(max(0., dot(N, h)), 420.) * 9. + pow(max(0., dot(N, h)), 48.) * .16; c += uSun * sp * sh;
      // foam: two rows of waves that run in, broken up, and a rim that comes and goes against the shore
      if (D < .24 && in_ > .5) { float n = texture2D(uGrain, p * .55).g, n2 = texture2D(uGrain, p * 2.6 + uT * .012).r, n3 = texture2D(uGrain, p * 6.1 - uT * .01).r, ph = off * 5.2 + uT * .34 + n * 2.6, f = fract(ph), row = smoothstep(.70, .95, f) * (1. - smoothstep(.95, 1., f)), fade = 1. - smoothstep(.02, .20, D);
        float rim = 1. - smoothstep(.003, .020 + .008 * sin(uT * .8 + n * 9.), D), F = max(row * fade * smoothstep(.40, .60, n2 * .5 + n * .5), rim * (.7 + .4 * n3)); F *= .55 + .45 * smoothstep(.35, .6, n3); c = mix(c, vec3(.92, .96, .97) * (uSun * .42 * sh + uSkyTop * 1.1), clamp(F, 0., 1.) * .9); }
      { float cr = smoothstep(.74, .92, a.b * .62 + b.b * .5) * smoothstep(.3, .5, D) * smoothstep(.45, .7, texture2D(uGrain, p * .9 + uT * .01).r); c = mix(c, vec3(.85, .92, .95) * (uSun * .4 * sh + uSkyTop), cr * .35); }
      gl_FragColor = vec4(film(air(c, vP)), 1.); }` }));
  const seaGeo = own(new PlaneGeometry(160, 160)); seaGeo.rotateX(-Math.PI / 2); const seaMesh = new Mesh(seaGeo, seaMat); seaMesh.frustumCulled = false; seaMesh.renderOrder = 0.5;

  // ── the position ──
  /** Works out the shape of the land (once a game, or when fog lifts) and paints it (also when the robber moves). True when the shape changed. */
  function set(B, extent) {
    const s = B.key + B.hexes.map((h) => kindOf(h)).join(), k = s + B.robber, fresh = s !== shape; if (k === sig) return false; sig = k;
    if (fresh) {
      shape = s; const R = extent + 1.7; land = makeLand(B, home, R, L.map); const half = new Uint16Array(land.H.length * 2); land.H.forEach((v, i) => { half[i * 2] = DataUtils.toHalfFloat(v); half[i * 2 + 1] = DataUtils.toHalfFloat(land.D[i]); }); field?.dispose(); field = new DataTexture(half, L.map, L.map, 1030 /* two channels: height, distance to the tiles */, HalfFloatType); field.minFilter = field.magFilter = LinearFilter; field.needsUpdate = true; paintU.uH.value = seaU.uH.value = field; paintU.uR.value = landU.uR.value = seaU.uR.value = R;
      const n = L.grid, st = 2 * R / n, id = new Int32Array((n + 1) * (n + 1)).fill(-1), P = [], ix = [], y = (i, j) => land.at(i * st - R, j * st - R), v = (i, j) => { const q = j * (n + 1) + i; if (id[q] < 0) { id[q] = P.length / 3; P.push(i * st - R, y(i, j), j * st - R); } return id[q]; };
      for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) { const a = y(i, j), b = y(i + 1, j), c = y(i, j + 1), d = y(i + 1, j + 1); if (Math.max(a, b, c, d) < -0.05) continue; if (Math.abs(a - d) < Math.abs(b - c)) ix.push(v(i, j), v(i, j + 1), v(i + 1, j + 1), v(i, j), v(i + 1, j + 1), v(i + 1, j)); else ix.push(v(i, j), v(i, j + 1), v(i + 1, j), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1)); }
      meshGeo = new BufferGeometry(); meshGeo.setAttribute("position", new Float32BufferAttribute(P, 3)); meshGeo.setIndex(ix); meshGeo.computeVertexNormals();
      paintU.uO.value = [land.lattice.ox, land.lattice.oz, 0, 0]; paintU.uPit.value = [0, 1, 2, 3, 4, 5].map((i) => { const [x, z] = land.pitOf({ id: i }); return [x, z, 0, 0]; }).flat();
    }
    tiles.fill(0); B.hexes.forEach((h) => { const i = ((h.r_ + 32) * 64 + h.q_ + 32) * 4; tiles[i] = kindOf(h); tiles[i + 1] = h.id; tiles[i + 2] = h.id === B.robber && isLand(h) ? 1 : 0; tiles[i + 3] = 255; }); tileT.needsUpdate = true; paint(); return fresh;
  }
  function paint() { const was = renderer.autoClear, sh = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; quad.material = painter; [skin, form].forEach((t, i) => { paintU.uOut.value = i; painter.uniformsNeedUpdate = true; renderer.setRenderTarget(t); renderer.render(flat, eye); }); renderer.setRenderTarget(null); renderer.autoClear = was; renderer.shadowMap.needsUpdate = sh; }

  // ── light ──
  function light(night) {
    const c = (k, r, g, b) => U[k].value.setRGB(r, g, b); U.uNight.value = night ? 1 : 0;
    if (night) { c("uSun", 0.42, 0.55, 0.80); c("uSkyTop", 0.075, 0.115, 0.20); c("uSkyLow", 0.10, 0.14, 0.20); c("uGround", 0.030, 0.036, 0.05); c("uHaze", 0.035, 0.065, 0.115); U.uExp.value = 1.25; U.uFog.value = [13, 0.05, 0.6, 1.0]; U.uCloud.value.set(0.45, 0.53); }
    else { c("uSun", 3.5, 2.92, 2.15); c("uSkyTop", 0.30, 0.44, 0.68); c("uSkyLow", 0.42, 0.50, 0.58); c("uGround", 0.17, 0.145, 0.10); c("uHaze", 0.50, 0.64, 0.80); U.uExp.value = 0.62; U.uFog.value = [14, 0.035, 0.55, 0.9]; U.uCloud.value.set(0.42, 0.55); }
  }
  return {
    U, L, piece, landMat, set, light, get land() { return land; }, get mesh() { return meshGeo; }, sea: { mesh: seaMesh, u: seaU, onSand() {}, set() {}, dispose() { field?.dispose(); } }, repaint: paint,
    /** The colour of the sky low over the sea, behind everything. */ get back() { const h = U.uHaze.value; return new Color(h.r, h.g, h.b); },
    frame(t, d) { U.uT.value = t; U.uFog.value[0] = d * 1.04; U.uFog.value[1] = 0.6 / d; U.uSunDir.value.copy(sun.position).normalize(); },
  };
}
