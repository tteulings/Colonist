// w91 3D board, the WORLD look: light, ground, water and materials of a real landscape seen from the air. The shape of the land is in ./world-land.js, the
// towns in ./world-town.js. No pictures are loaded: the ground is painted once on the graphics chip into two textures (colour + shade, slope + gloss), so that a
// frame only looks them up. One sun with soft shadows (baked with the position, like the living island), sky light, drifting cloud shadows, a light haze, a film curve.
import { ShaderMaterial, WebGLRenderTarget, OrthographicCamera, PlaneGeometry, BufferGeometry, Float32BufferAttribute, Mesh, Scene, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Color, Vector2, Vector3, Matrix4 } from "../vendor/three-board3d.js";
import { rng } from "./geo.js";
import { landJob, kindOf, isLand } from "./world-land.js";
import { makeMist, around, RISE } from "./world-mist.js";
import { clamp } from "./terrain.js";
import { seasonWorld } from "./season3d.js"; // w99 the winter look, in the season

const REPEAT = 1000, NEAREST = 1003, RGBA = 1023;
export const LEVELS = { full: { bake: 2048, grid: 200, map: 300, taps: 4, lean: false }, light: { bake: 1024, grid: 130, map: 300, taps: 1, lean: true } };

/** Seamless grain: r fine, g middle, b broad, a crests. */
function grainTexture() {
  const S = 256, d = new Uint8Array(S * S * 4), R = rng(911), lay = (n) => { const g = Float32Array.from({ length: n * n }, () => R()); return (x, y) => { const u = x / S * n, v = y / S * n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), q = (m, k) => g[(k % n) * n + (m % n)]; return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; }; }, f = [[128, 64, 32], [32, 16, 64], [4, 8, 16]].map((l) => l.map(lay)), c = [lay(12), lay(27)];
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) { const i = (y * S + x) * 4; f.forEach((l, k) => { d[i + k] = 255 * (l[0](x, y) * 0.5 + l[1](x, y) * 0.3 + l[2](x, y) * 0.2); }); d[i + 3] = 255 * ((1 - Math.abs(c[0](x, y) * 2 - 1)) * 0.6 + (1 - Math.abs(c[1](x, y) * 2 - 1)) * 0.4); }
  const t = new DataTexture(d, S, S, RGBA); t.wrapS = t.wrapT = REPEAT; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Small waves as slopes (rg) and height (b), seamless: many short sines that fit the square, all from about one side. */
function waveTexture() {
  const S = 256, d = new Uint8Array(S * S * 4), R = rng(77), W = Array.from({ length: 34 }, (_, i) => { const k = 2 + i * 0.62, a = 0.7 + (R() - 0.5) * 2.3; const m = Math.round(Math.cos(a) * k), n = Math.round(Math.sin(a) * k); const f = R() * 6.283, g = 1 / (1.6 + Math.hypot(m, n)), E = new Float32Array(S), C = new Float32Array(S); for (let q = 0; q < S; q += 1) { const t = q / S * 6.28318 + f; E[q] = Math.exp(Math.sin(t) - 1) * g; C[q] = Math.cos(t) * E[q]; } return [m, n, E, C]; }); // (whole waves in the square: one round of each is enough)
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) { let h = 0, p = 0, q = 0; for (const [m, n, E, C] of W) { const t = (m * x + n * y) & (S - 1), c = C[t]; h += E[t]; p += c * m; q += c * n; } const i = (y * S + x) * 4; d[i] = clamp(128 + p * 17, 0, 255); d[i + 1] = clamp(128 + q * 17, 0, 255); d[i + 2] = clamp(h * 62, 0, 255); d[i + 3] = 255; }
  const t = new DataTexture(d, S, S, RGBA); t.wrapS = t.wrapT = REPEAT; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** Light, shared by land, pieces and water. */
const LIGHT = `
  uniform vec3 uSunDir, uSun, uSkyTop, uSkyLow, uGround, uHaze; uniform vec4 uFog; uniform highp sampler2DShadow uShadow; uniform mat4 uShadowM; uniform float uT, uNight, uExp; uniform sampler2D uGrain, uMist; uniform vec2 uCloud, uMistAt; uniform float uLift;
  float sunAt(vec3 p){ vec4 q = uShadowM * vec4(p, 1.); vec3 c = q.xyz / q.w; if (c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1. || c.z > 1.) return 1.; c.z -= .0012;
    #if TAPS > 1
    const float r = 2.1 / 2048.; float s = texture(uShadow, c + vec3(r, .4 * r, 0.)) + texture(uShadow, c + vec3(-r, -.4 * r, 0.)) + texture(uShadow, c + vec3(-.4 * r, r, 0.)) + texture(uShadow, c + vec3(.4 * r, -r, 0.)); return smoothstep(0., 1., s * .25);
    #else
    return texture(uShadow, c);
    #endif
  }
  float clouds(vec2 p){ vec2 q = p * .021 + vec2(uT * .0011, uT * .0005); float n = texture2D(uGrain, q).b; return 1. - uCloud.x * smoothstep(uCloud.y, uCloud.y + .13, n); }
  float veil(vec2 p){ float c = 1.; if (uMistAt.x > 0.) { vec2 q = texture2D(uMist, (p + uSunDir.xz / max(.35, uSunDir.y) * .32) * uMistAt.x + uMistAt.y).rg; c *= 1. - .5 * smoothstep(.03, .5, mix(q.g, q.r, uLift)); } return c; } // the shadow of the mist (world-mist.js)
  float cloud(vec2 p){ return clouds(p) * veil(p); }
  vec3 sky(vec3 n){ return mix(uGround, mix(uSkyLow, uSkyTop, clamp(n.y, 0., 1.)), smoothstep(-.6, .35, n.y)); }
  vec3 air(vec3 c, vec3 p){ float d = distance(p, cameraPosition), f = (1. - exp(-max(0., d - uFog.x) * uFog.y)) * uFog.z * exp(-max(0., p.y) * uFog.w); return mix(c, uHaze, f); }
  vec3 crv(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
  /** From light to picture: a film curve with a soft shoulder, half on brightness, so that the colours of the players stay theirs. */
  vec3 film(vec3 c){ c *= uExp; float l = max(1e-4, dot(c, vec3(.2126, .7152, .0722))); c = mix(crv(c), min(vec3(1.), c * (crv(vec3(l)).x / l)), .7); return pow(c, vec3(1. / 2.2)); }`;

/** The painter of the ground: which tile, how high, how steep decide what lies there. out: 0 = colour + shade, 1 = slope of the fine relief + gloss. */
const PAINT = `precision highp int; varying vec2 vUv; uniform sampler2D uH, uTiles, uGrain; uniform float uR, uBake; uniform vec4 uO; uniform int uOut; uniform vec4 uPit[6];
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
    float pa = fb(p * 6.3 + 40.); vec3 grass = mix(mix(C(70., 92., 42.), C(108., 122., 60.), n), C(146., 142., 84.), smoothstep(.45, .8, b) * .6); grass = mix(grass, C(140., 118., 80.), smoothstep(.60, .74, pa) * .5); grass *= .74 + .5 * f;
    if (k == 1) { c = mix(C(44., 62., 30.), C(76., 88., 42.), smoothstep(.3, .75, n)) * (.7 + .6 * f); w *= 1.6; }
    else if (k == 2) { vec3 q = parcel(id, l); float t = q.y; c = mix(C(74., 122., 58.), C(118., 156., 82.), n) * (t < 1. ? .88 : t < 2. ? 1.1 : 1.); if (t == 3.) c = mix(c, C(150., 168., 98.), .5); if (t == 2.) c = mix(c, C(96., 138., 80.), .5); c = mix(c, C(140., 132., 86.), smoothstep(.58, .72, pa) * .4); c = mix(c, C(146., 164., 98.), smoothstep(.55, .8, b) * .35); c *= .74 + .5 * f; float r = abs(fract((l.x * cos(q.z) + l.y * sin(q.z)) * 9.) - .5) * 2.; if (t == 1.) c *= .95 + .1 * smoothstep(.4, .6, r); c = mix(c, C(82., 96., 44.), 1. - smoothstep(.012, .04, q.x)); c = mix(grass, c, smoothstep(.02, .1, e)); }
    else if (k == 3) { vec3 q = parcel(id, l); float t = q.y, s = (l.x * -sin(q.z) + l.y * cos(q.z)) + (y - .15) * .55 + .012 * sin((l.x * cos(q.z) + l.y * sin(q.z)) * 5. + id), row = .5 + .5 * sin(s * 6.28318 * 21.), tram = smoothstep(.40, .46, abs(fract(s * 4.2) - .5));
      if (t < 1.) { c = mix(C(214., 164., 60.), C(236., 196., 98.), n * .7 + .3 * f); c *= .86 + .22 * row; c = mix(c, C(168., 122., 52.), tram * .7); w = .016 + .006 * row - .014 * tram; } // ripe grain
      else if (t < 2.) { c = mix(C(222., 194., 124.), C(204., 170., 98.), n) * (.86 + .2 * row); w = .003 * row; } // stubble
      else if (t < 3.) { c = mix(C(112., 78., 48.), C(142., 102., 64.), n) * (.72 + .46 * row); w = .010 * row; } // ploughed
      else { c = mix(C(196., 172., 70.), C(168., 164., 66.), n) * (.86 + .22 * row); w = .012 + .005 * row; } // still turning
      float ed = smoothstep(.012, .036, q.x); c = mix(C(104., 112., 50.) * (.8 + .4 * f), c, ed); w *= ed; float in_ = smoothstep(.055, .1, e + (n - .5) * .05); c = mix(grass, c, in_); w = mix(f * .008, w, in_); }
    else if (k == 4) { vec2 pt = uPit[int(mod(id, 6.))].xy; float r = length((l - pt) * vec2(.88, 1.)) + (vn(p * 2.3 + vec2(40., 0.)) - .5) * .09, inp = 1. - smoothstep(.40, .50, r); vec3 clay = mix(C(186., 92., 54.), C(214., 128., 82.), n); float st = sin(y * 170. + n * 3.); clay *= .82 + .12 * st + .22 * f; clay = mix(clay, C(142., 62., 38.), smoothstep(.5, 1.6, sl) * .75); vec3 dry = mix(C(190., 124., 84.), C(164., 132., 78.), smoothstep(.4, .7, n)) * (.8 + .4 * f); c = mix(mix(grass, dry, smoothstep(.08, .24, e + (n - .5) * .2) * .85), clay, inp); w = f * .012 + inp * .004 * st; float wet = (1. - smoothstep(-.055, -.045, y)) * inp; c = mix(c, C(66., 116., 112.), wet); gl = mix(gl, .9, wet); w *= 1. - wet; }
    else if (k == 5) { float h = y - .15, st = fb(vec2(p.x * 2. + y * 3., y * 26. + n * 3.)), rock_ = smoothstep(.45, .95, sl + (n - .5) * .5); vec3 rock = mix(C(96., 98., 104.), C(158., 154., 148.), st); rock = mix(rock, C(126., 112., 98.), smoothstep(.55, .8, fb(p * 1.7 + 4.)) * .6); float ck = abs(vn(vec2(p.x * 9. + p.y * 4., p.y * 9. - p.x * 4.) + n * 3.) - .5) + .35 * abs(vn(p * 27.) - .5), crack = 1. - smoothstep(.0, .075, ck), bed = fract(y * 21. + n * 2.4 + p.x * .5), ledge = smoothstep(.0, .16, bed) * smoothstep(1., .55, bed); rock = mix(rock, C(112., 98., 84.), step(.5, fract(y * 10.5 + n * 1.2 + p.x * .25)) * .35); rock *= (.66 + .55 * f) * (.84 + .20 * ledge) * (1. - .5 * crack); vec3 scree = mix(C(128., 124., 112.), C(150., 146., 134.), f), alp = mix(C(88., 104., 54.), C(124., 126., 78.), n) * (.8 + .4 * f); c = mix(alp, scree, smoothstep(.1, .3, h + (n - .5) * .2)); c = mix(c, rock, rock_); w = mix(f * .012, st * .022 + f * .02 + ledge * .008 - crack * .02, rock_);
      float hol = (H(p + vec2(.07, 0.)) + H(p - vec2(.07, 0.)) + H(p + vec2(0., .07)) + H(p - vec2(0., .07))) * .25 - y, sn = smoothstep(.30, .44, h + (n - .5) * .16 - max(0., sl - 1.05) * .20 + clamp(hol * 5., -.08, .2)); sn *= 1. - .55 * crack * rock_; sn = smoothstep(.2, .8, sn + (f - .5) * .35); c = mix(c, vec3(.80, .85, .93), sn); w = mix(w, n * .014 + f * .004, sn); gl = mix(.10, .22, sn); }
    else if (k == 6) { float q = sin((p.x * .9 + p.y * 1.9 + 1.1 * fb(p * 1.6)) * 58.); c = mix(C(224., 192., 132.), C(238., 214., 160.), n) * (.92 + .1 * f) * (.97 + .03 * q); c = mix(c, C(198., 158., 104.), smoothstep(.35, .9, sl) * .5); w = .0035 * q + g * .001; c = mix(grass, c, smoothstep(.02, .14, e + (n - .5) * .16)); }
    else if (k == 7) { vec3 rock = mix(C(74., 62., 58.), C(122., 104., 92.), f) * (.8 + .4 * n); float a = abs(fb(p * 2.1 + id * 3.7) - .5), a2 = abs(fb(p * 4.6 + id + 20.) - .5), seam = max(1. - smoothstep(.022, .046, a), .55 * (1. - smoothstep(.003, .012, a2))) * smoothstep(.05, .16, e); c = mix(grass * .8, rock, smoothstep(.02, .12, e + (n - .5) * .14)); c = mix(c, mix(C(188., 146., 34.), C(252., 222., 118.), smoothstep(.40, .62, g * .5 + f * .5)), seam); w = f * .016 + seam * .010; gl = mix(gl, .46, seam); } // dark rock with broad seams of gold
    else if (k == 8) { float wet = 1. - smoothstep(.098, .112, y); c = mix(grass, C(170., 156., 110.), 1. - smoothstep(.112, .135, y)); c = mix(c, mix(C(34., 92., 108.), C(78., 148., 140.), smoothstep(-.02, .1, y)), wet); gl = mix(gl, 1., wet); w *= 1. - wet; }
    else if (k == 9) { c = mix(C(176., 188., 192.), C(214., 222., 224.), n); w = n * .02; }
    else c = grass;
    // steep banks show earth, whatever grows on top
    if (k != 5 && k != 4 && k != 6 && k != 7 && k != 9) c = mix(c, C(126., 106., 76.) * (.7 + .5 * f), smoothstep(.95, 1.7, sl) * .8);
    return vec4(c, w); }
  vec4 ground(vec2 p, out float gl){
    float y = H(p); vec2 d = vec2(.03, 0.); float sl = length(vec2(H(p + d.xy) - H(p - d.xy), H(p + d.yx) - H(p - d.yx))) / .06; vec2 wb = (vec2(vn(p * 4.3), vn(p * 4.3 + 31.)) - .5) * .11, a = axial(p + wb), m = mid(a), l = p - m; vec4 t = cell(a); float e = 1. - inhex(l + wb), g0; vec4 c;
    // outside the tiles: grass above, then sand and rock, then the bottom of the sea. (One call: every other one makes the program that much longer to build.)
    bool wet = t.r < .5; c = kind(wet ? 0 : int(t.r + .5), wet ? 0. : t.g, p, l, y, sl, wet ? 1. : max(0., e), g0); gl = g0;
    float n = fb(p * 5.), f = fb(p * 21.), off = texture2D(uH, p / (2. * uR) + .5).g; bool out_ = t.r < .5; float coast = max(smoothstep(.135, .10, y + (n - .5) * .03), out_ ? smoothstep(0., .16, off + (n - .5) * .30 - mix(.12, .78, smoothstep(.30, .66, vn(p * .85 + 50.)))) : 0.); // a wide beach here, green down to the water there
    if (out_ || y < .12 && t.r != 4. && t.r != 8.) { vec3 sand = mix(C(226., 206., 160.), C(202., 176., 126.), n) * (.93 + .12 * f), rock = mix(C(112., 106., 98.), C(164., 154., 138.), fb(vec2(p.x * 3. + p.y * 3., y * 40.))) * (.7 + .5 * f); float rk = smoothstep(.55, .95, sl + (n - .5) * .3); vec3 s = mix(sand, rock, rk); s = mix(s, s * vec3(.66, .63, .58), smoothstep(.035, .006, y)); c.rgb = mix(c.rgb, s, max(coast, out_ ? smoothstep(.6, 1., sl) : 0.)); c.w = mix(c.w, rk * f * .03 + (1. - rk) * f * .004, coast); gl = mix(gl, mix(.05, .4, smoothstep(.03, .0, y)), coast); }
    // the low ground between two tiles: an old track with verges, so that every tile can be told apart
    if (!out_) { vec2 pw = p + wb * .5 + (vec2(vn(p * 1.9 + 9.), vn(p * 1.9 + 77.)) - .5) * .045; float s = 1. - inhex(pw - mid(axial(pw))), wv = 0., tw = .010 + .009 * vn(p * 5. + 3.), tr = 1. - smoothstep(tw, tw + .017, s); tr *= .62 + .38 * smoothstep(.25, .5, f + n * .3); float rut = smoothstep(.004, .0, abs(s - tw * .55)); vec4 o = vec4(0.); c.rgb = mix(c.rgb, C(74., 86., 40.) * (.75 + .5 * f), (1. - smoothstep(.03, .085, s + wv)) * .55 * (1. - coast)); c.rgb = mix(c.rgb, mix(C(200., 176., 132.), C(158., 130., 92.), f) * (1. - .25 * rut), tr * .86 * (1. - coast)); c.w *= 1. - tr * .7;
      if (t.b > .5) { float in_ = smoothstep(.02, .08, s), lu = dot(c.rgb, vec3(.3, .6, .1)); c.rgb = mix(c.rgb, mix(vec3(lu), vec3(.09, .10, .115), .5) * .8, in_ * .62); } }
    return c; }
  void main(){ vec2 p = (vUv - .5) * 2. * uR; float gl = 0., q = 2. * uR / uBake; vec4 c = vec4(0.); vec3 hw = vec3(0.); for (int i = 0; i < 3; i++) { if (i > 0 && uOut == 0) break; float g1; vec4 a = ground(p + vec2(i == 1 ? q : 0., i == 2 ? q : 0.), g1); if (i == 0) { c = a; gl = g1; } hw[i] = a.w; }
    if (uOut == 0) { float y = H(p), o = 0.; for (int i = 0; i < 12; i++) { float an = float(i) * .5236; vec2 d = vec2(cos(an), sin(an)); for (int j = 1; j < 4; j++) { float r = .035 * float(j * j); o += clamp((H(p + d * r) - y) / r - .06, 0., 1.4) * (j == 1 ? .4 : .5); } } gl_FragColor = vec4(pow(c.rgb, vec3(1. / 2.2)), clamp(1. - o / 13., .25, 1.)); }
    else { float hx = hw.y - hw.x, hz = hw.z - hw.x, k = 2.5 * uR / 256.; vec2 s = vec2(H(p + vec2(k * .5, 0.)) - H(p - vec2(k * .5, 0.)), H(p + vec2(0., k * .5)) - H(p - vec2(0., k * .5))) / k + vec2(hx, hz) / q * .8; s = s / (1. + length(s)); gl_FragColor = vec4(s * .5 + .5, gl, 1.); } }`;

export function makeWorld(renderer, { own: own0, level = "full", home, sun }) {
  const own = (x) => own0(seasonWorld(x)), L = LEVELS[level] || LEVELS.full, u = (v) => ({ value: v }), grain = own(grainTexture()), waves = own(waveTexture()), quad = new Mesh(own(new PlaneGeometry(2, 2)), null), flat = new Scene(), eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; flat.add(quad);
  const U = { uSunDir: u(new Vector3(0, 1, 0)), uSun: u(new Color()), uSkyTop: u(new Color()), uSkyLow: u(new Color()), uGround: u(new Color()), uHaze: u(new Color()), uFog: { value: [14, 0.05, 0.5, 1.1] }, uShadow: { get value() { return sun.shadow.map?.depthTexture || null; }, set value(_) { /* the shadow map makes it */ } }, uShadowM: { get value() { return sun.shadow.matrix; }, set value(_) { /* same */ } }, uT: u(0), uNight: u(0), uExp: u(1), uGrain: u(grain), uUp: { value: new Array(24).fill(0) }, uPlain: u(null), uPlainAt: { value: [0, 0, 0] } /* see world-mist.js */, uCloud: u(new Vector2(0.4, 0.55)), uLift: u(1), uMist: u(grain), uMistAt: { value: [0, 0] } };
  const tiles = new Uint8Array(64 * 64 * 4), tileT = own(new DataTexture(tiles, 64, 64, RGBA)); tileT.minFilter = tileT.magFilter = NEAREST;
  const target = (aniso, N = L.bake) => { const t = own(new WebGLRenderTarget(N, N, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false })); t.texture.anisotropy = Math.min(aniso, renderer.capabilities.getMaxAnisotropy()); return t; }; let skin = target(L.lean ? 1 : 3), form = target(1);
  const paintU = { uH: u(null), uTiles: u(tileT), uGrain: u(grain), uR: u(6), uO: { value: [0, 0, 0, 0] }, uOut: u(0), uBake: u(L.bake), uPit: { value: [] } }, painter = own(new ShaderMaterial({ vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: PAINT, uniforms: paintU, depthTest: false, depthWrite: false }));
  let mist = null, land = null, field = null, meshGeo = null, sig = "", shape = "";

  // ── materials ──
  const defines = { TAPS: L.taps, ...(L.lean ? { LITE: 1 } : {}) }, mats = [], landU = { ...U, uSkin: u(skin.texture), uForm: u(form.texture), uR: u(6), uSoft: { get value() { return skin.width <= 512 ? 1 / skin.width : 0; }, set value(_) { /* the size of the ground says it */ } } /* a dot of the ground while that is still coarse, else 0 */ };
  const mine = (m) => { mats.push(m); return own(m); }, landMat = mine(new ShaderMaterial({ defines: { ...defines }, uniforms: landU, vertexShader: `${RISE} varying vec3 vP; void main(){ vP = position; vP.y += rise(vP.xz); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`, fragmentShader: `${LIGHT}
    varying vec3 vP; uniform sampler2D uSkin, uForm; uniform float uR, uSoft; uniform sampler2D uPlain; uniform vec3 uPlainAt;
    void main(){ vec2 q = vP.xz / (2. * uR) + .5; if (uSoft > 0.) { q += (texture2D(uGrain, vP.xz * 1.9).rg - .5) * 1.8 * uSoft; } /* a coarse ground from nearby: frayed edges between the tiles, not stairs */
      vec4 a = texture2D(uSkin, q), s = texture2D(uForm, q); vec3 alb = pow(a.rgb, vec3(2.2)); alb *= 1. + uNight * .55 * smoothstep(.02, .10, alb.g - max(alb.r, alb.b) * .9); /* pasture by moonlight */ vec2 g = s.rg * 2. - 1.; g /= max(.06, 1. - length(g));
      if (uPlainAt.z > 0.) { vec2 l = vP.xz - uPlainAt.xy; float r = l.y / 1.5, q = l.x / 1.7320508 - r * .5; vec3 c = vec3(q, r, -q - r), n = floor(c + .5), d = abs(n - c); if (d.x > d.y && d.x > d.z) n.x = -n.y - n.z; else if (d.y > d.z) n.y = -n.x - n.z; vec4 u = texelFetch(uPlain, ivec2(n.xy) + 32, 0); l = abs(l - vec2(1.7320508 * (n.x + n.y * .5), 1.5 * n.y));
        float w = u.a * (1. - smoothstep(.95, 1., max(l.x, l.x * .5 + l.y * .8660254) / .8660254)); alb = mix(alb, pow(u.rgb, vec3(2.2)), w); g *= 1. - w; s.b = mix(s.b, .06, w); } // just found, its ground still to be painted (world-mist.js)
      float px = length(fwidth(vP.xz)), near = 1. - smoothstep(.004, .012, px); 
#ifdef LITE
      vec4 t = vec4(.5);
#else
      vec4 t = texture2D(uGrain, vP.xz * 5.5);
#endif
      alb *= 1. + ((t.r - .5) * .55 + (t.g - .5) * .3) * near; g += (t.rg - .5) * .35 * near;
      vec3 N = normalize(vec3(-g.x, 1., -g.y)), V = normalize(cameraPosition - vP); float nl = max(0., dot(N, uSunDir)), sh = nl > 0. ? sunAt(vP + vec3(0., .004, 0.) + N * .006) * cloud(vP.xz) : 0.; float ao = a.a;
      vec3 c = alb * (uSun * nl * sh + sky(N) * ao + uGround * (1. - ao) * .5); vec3 h = normalize(V + uSunDir); float sp = pow(max(0., dot(N, h)), mix(12., 160., s.b)) * s.b; c += uSun * sp * sh * (.25 + 1.6 * s.b * s.b); if (s.b > .5) c = mix(c, sky(reflect(-V, vec3(0., 1., 0.))) * .8, (s.b - .5) * .5);
      gl_FragColor = vec4(film(air(c, vP)), 1.); }` }));
  /** The material of everything that stands on the land. extra: moves the points; leafy: light shines a little through it, and its colour is broken up. */
  function piece(uFar, uNight, extra = "", { leafy = false, paved = false, cold = false, rocky = false, whole = false, gold = false } = {}) {
    return mine(new ShaderMaterial({ defines: { ...defines, ...(leafy ? { LEAFY: 1 } : {}), ...(paved ? { PAVED: 1 } : {}), ...(cold ? { COLD: 1 } : {}), ...(rocky ? { ROCKY: 1 } : {}), ...(gold ? { GOLD: 1 } : {}), ...(whole ? { WHOLE: 1 } : {}) }, uniforms: { ...U, uFar, uNight }, vertexColors: true, vertexShader: `${RISE} attribute float mk; uniform float uFar, uNight, uT; varying vec3 vP, vN, vC, vL; varying float vGlow, vSeat; varying vec2 vR;
      void main(){ vR = vec2(0.); vec3 transformed = position, tn = vec3(1.); vec4 w = vec4(position, 1.); mat3 r = mat3(1.);
      #ifdef USE_INSTANCING_COLOR
        tn = instanceColor.rgb;
      #endif
      vC = color; vGlow = 0.; vSeat = mk > .5 && mk < 1.5 ? 1. : 0.; if (mk > 3.5 && mk < 4.5) vGlow = 1.; else if (mk > 1.5 && mk < 2.5) vGlow = .92; else if (vSeat > .5) { vC = color * tn; vC = max(vec3(0.), mix(vec3(dot(vC, vec3(.2126, .7152, .0722))), vC, 1.12)); }
      if (mk < .5 && abs(tn.r - .9375) + abs(tn.g - .9375) + abs(tn.b - .9375) < .003) vC = color * vec3(.24, .22, .21); /* the white player: dark walls and dark paving, so that the white roofs and kerbs stand out from paths, sand and boardwalks */
      #ifdef LEAFY
        vC = color * tn;
      #endif
      ${extra}
      #ifdef USE_INSTANCING
        r = mat3(instanceMatrix); w = instanceMatrix * vec4(transformed, 1.); w.y += rise(instanceMatrix[3].xz); vR = vec2(position.x * length(r[0]), position.z); vec3 s2 = vec3(dot(r[0], r[0]), dot(r[1], r[1]), dot(r[2], r[2])); vN = r * (normal / max(s2, vec3(1e-9)));
      #else
        w = vec4(transformed, 1.); w.y += rise(w.xz); vN = normal;
      #endif
      vL = position + w.xyz * .2; vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: `${LIGHT}
      varying vec3 vP, vN, vC, vL; varying float vGlow, vSeat; varying vec2 vR;
      void main(){ vec3 N = normalize(vN), alb = vC; float px = length(fwidth(vP)), near = 1. - smoothstep(.003, .012, px), ao = 1.;
      #ifdef LEAFY
        vec4 t = texture2D(uGrain, vP.xz * 4.7 + vP.y * 2.3); 
#ifdef LITE
        vec4 t3 = vec4(.5);
#else
        vec4 t3 = texture2D(uGrain, vP.xz * 17. + vP.y * 9.);
#endif
        alb *= (.60 + .62 * t.g) * mix(1., .55 + .9 * t3.r, near); 
#ifndef WHOLE
        { vec3 Ve = normalize(cameraPosition - vP); float edge = 1. - abs(dot(N, Ve)); if (near > .05 && edge > .46 + (t.g * .55 + t3.b * .45 - .5) * 1.7) discard; }
#endif
        N = normalize(N + (vec3(t.r, t.g, t.b) - .5) * 1.2 + (t3.rgb - .5) * 1.3 * near);
      #else
        vec4 t = texture2D(uGrain, vP.xz * 9. + vec2(vP.y * 7., vP.y * 5.)); alb *= 1. + (t.r - .5) * .34 * near + (t.g - .5) * .16; if (vSeat > .5) { float up = normalize(vN).y; alb *= .95 + (t.g - .5) * .30; if (up < .93 && up > .2) { float rw = vP.y * 230.; alb *= 1. - near * .34 * smoothstep(.55, .95, fract(rw)) - near * .18 * step(.5, fract(floor(rw) * .37 + (vP.x + vP.z) * 60.)); } }
      #endif
      #ifdef PAVED
        { vec2 q = vec2(vR.x / .019, vR.y / .0118); q.x += .5 * mod(floor(q.y), 2.); vec2 f = abs(fract(q) - .5), id = floor(q); float jt = smoothstep(.34, .47, f.x) + smoothstep(.30, .46, f.y), rn = fract(sin(dot(id, vec2(12.99, 78.23))) * 437.5); alb *= mix(1., (.80 + .34 * rn) * (1. - .42 * min(1., jt)), near * .9); N = normalize(N + near * .35 * vec3((fract(q.x) - .5) * f.x, 0., (fract(q.y) - .5) * f.y)); }
      #endif
      #ifdef ROCKY
        { float n = texture2D(uGrain, vP.xz * .8).g, st = fract(vP.y * 24. + n * 3. + (vP.x + vP.z) * 1.3), lg = smoothstep(0., .2, st) * smoothstep(1., .5, st); vec4 q = texture2D(uGrain, vec2(vP.x + vP.z * .6, vP.y * 1.6) * 3.1); alb *= (.62 + .62 * q.g) * (.80 + .26 * lg) * (1. - .5 * near * smoothstep(.80, .95, t.a)); N = normalize(N + (q.rgb - .5) * vec3(1.3, .8, 1.3)); }
      #endif
      #ifdef GOLD
        alb *= mix(vec3(1.), vec3(1.22, .95, .72), uNight); /* the blue of the moon would make it lime green */
      #endif
        ao = clamp(.55 + (vP.y - .15) * 5., .62, 1.); if (vP.y < .1) ao = 1.;
        float nd = dot(N, uSunDir), nl = max(0., nd), sh = sunAt(vP + normalize(vN) * .012) * cloud(vP.xz); if (vSeat > .5) sh = .6 + .4 * sh; /* a road or roof in the shadow of a castle is still its player's */
      #ifdef LEAFY
        nl = max(0., nd * .78 + .22);
      #endif
        vec3 c = alb * (uSun * nl * sh + sky(N) * ao); 
#if !defined(LEAFY) && !defined(COLD)
        c += alb * uNight * mix(vec3(.30, .16, .055) * (1.15 - .45 * dot(alb, vec3(.3333))), vec3(.17, .150, .140), vSeat);
#endif
        c = mix(c, vec3(4.2, 2.1, .62), vGlow * uNight);
        gl_FragColor = vec4(film(air(c, vP)), 1.); }` }));
  }
  mist = makeMist({ own, mine, LIGHT, U, ShaderMaterial, defines, step: L.lean ? 0.2 : 0.14 });
  let haloK = 0.6; const haloU = { uC: u(new Color()), uA: u(0.6), uN: U.uNight }, haloMat = own(new ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: haloU, vertexShader: "varying vec2 vQ; varying vec3 vS; void main(){ vQ = position.xz; vS = instanceColor.rgb; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }", fragmentShader: "varying vec2 vQ; varying vec3 vS; uniform vec3 uC; uniform float uA, uN; void main(){ float r = length(vQ), a = atan(vQ.y, vQ.x), w = r + .025 * sin(a * 5. + vS.r * 9.) + .018 * sin(a * 11.); float k = 1. - smoothstep(.80, 1., w); gl_FragColor = min(vS.r, min(vS.g, vS.b)) > .97 ? vec4(.96, .91, .78, .5 * k) /* the robber */ : abs(vS.r - .9375) + abs(vS.b - .9375) < .003 || (uN < .5 && abs(vS.r - .95) + abs(vS.b - .95) < .003) /* his ships: by day only */ ? vec4(.07, .065, .06, uA * .75 * k) /* round the white player it is dark */ : vec4(uC, uA * (smoothstep(.55, .80, w) * .45 + .55) * k); }" }));
  // ── the water: how deep it is comes from the height map, so the foam follows every rock ──
  const seaU = { ...U, uH: u(null), uW: u(waves), uR: u(6), uDark: u(1), uFree: { value: [-1e5, 1e5] }, uMoon: { value: [0, 0, 0] }, uGlit: u(1), uDeep: u(new Color("#0d4a72")), uMid: u(new Color("#1a7f93")), uShal: u(new Color("#5cbcab")) };
  const seaMat = mine(new ShaderMaterial({ defines: { ...defines }, uniforms: seaU, vertexShader: "varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }", fragmentShader: `${LIGHT}
    varying vec3 vP; uniform sampler2D uH, uW; uniform float uR; uniform vec3 uDeep, uMid, uShal; uniform float uGlit; ${RISE}
    void main(){ vec2 p = vP.xz, q = p / (2. * uR) + .5; vec2 hh = texture2D(uH, q).rg; float in_ = q.x > .002 && q.y > .002 && q.x < .998 && q.y < .998 ? 1. : 0., off = in_ > .5 ? hh.g : 3., y = in_ > .5 ? hh.r + rise(p) : -.75; y = mix(y, -.75, smoothstep(.72, .98, length(q - .5) * 2.)); float D = max(0., -y);
      vec2 w1 = p * .23 + uT * vec2(.011, .017), w2 = p * .61 - uT * vec2(.021, -.012), w3 = p * 1.7 + uT * vec2(-.03, .043); vec3 a = texture2D(uW, w1).rgb, b = texture2D(uW, w2).rgb;
#ifdef LITE
      vec3 d = b, g = a;
#else
      vec3 d = texture2D(uW, w3).rgb, g = texture2D(uW, p * .087 + uT * vec2(.006, .009)).rgb;
#endif
      float calm_ = .35 + .65 * smoothstep(.02, .3, D); vec2 s = ((g.rg - .5) * .34 + (a.rg - .5) * .34 + (b.rg - .5) * .24 + (d.rg - .5) * .14) * calm_;
      vec3 V = normalize(cameraPosition - vP), N = normalize(vec3(-s.x, 1., -s.y)); vec4 cl = texture2D(uGrain, p * .021 + vec2(uT * .0011, uT * .0005)); float bl = cl.b, sh = 1. - uCloud.x * smoothstep(uCloud.y, uCloud.y + .13, cl.b); 
#ifndef LITE
      if (off < 1.6)
#else
      if (off < .5)
#endif
      sh *= sunAt(vec3(p.x, .01, p.y)); sh *= veil(p);
      vec3 c = mix(uShal, uMid, smoothstep(.0, .20, D)); c = mix(c, uDeep, smoothstep(.06, .74, D + (bl - .5) * .3)); c *= .86 + .42 * bl; vec3 bed = vec3(.60, .50, .32); c = mix(bed * .8, c, smoothstep(-.02, .085, D + (d.b - .5) * .02));
      float nl = max(0., dot(N, uSunDir)); c *= uSun * (.35 + .65 * nl) * sh * .55 + uSkyTop * 1.15; c += c * ((a.b - .42) * .8 + (g.b - .42) * .8) * calm_; // lit from within, lighter on the backs of the waves
      float fr = .02 + .98 * pow(1. - max(0., dot(N, V)), 5.); vec3 R = reflect(-V, N); c = mix(c, mix(uSkyLow, uSkyTop, clamp(R.y, 0., 1.)) * 1.05, fr);
      vec3 h = normalize(V + uSunDir); float dh = max(0., dot(N, h)), sp = min(1.6, pow(dh, 300.) * 7. + pow(dh, 40.) * .12) * min(1., uGlit) + min(.5, pow(max(0., h.y), 6.)) * smoothstep(.66, .84, d.b * .55 + b.b * .45 + (a.b - .4) * .5) * uGlit; c += uSun * sp * sh;
      // foam: two rows of waves that run in, broken up, and a rim that comes and goes against the shore
      if (D < .24 && in_ > .5 && off > .04) { float n = texture2D(uGrain, p * .55).g, n2 = texture2D(uGrain, p * 2.6 + uT * .012).r, n3 = texture2D(uGrain, p * 6.1 - uT * .01).r, ph = off * 5.2 + uT * .34 + n * 2.6, f = fract(ph), row = smoothstep(.70, .95, f) * (1. - smoothstep(.95, 1., f)), fade = 1. - smoothstep(.02, .20, D);
        float rim = 1. - smoothstep(.003, .020 + .008 * sin(uT * .8 + n * 9.), D), F = max(row * fade * smoothstep(.40, .60, n2 * .5 + n * .5), rim * (.7 + .4 * n3)); F *= .55 + .45 * smoothstep(.35, .6, n3); c = mix(c, vec3(.92, .96, .97) * (uSun * .42 * sh + uSkyTop * 1.1), clamp(F, 0., 1.) * .9); }
      if (D > .3) { float cr = smoothstep(.74, .92, a.b * .62 + b.b * .5) * smoothstep(.3, .5, D) * smoothstep(.45, .7, texture2D(uGrain, p * .9 + uT * .01).r); c = mix(c, vec3(.85, .92, .95) * (uSun * .4 * sh + uSkyTop), cr * .35); }
      gl_FragColor = vec4(film(air(c, vP)), 1.); }` }));
  const seaGeo = own(new PlaneGeometry(160, 160)); seaGeo.rotateX(-Math.PI / 2); const seaMesh = new Mesh(seaGeo, seaMat); seaMesh.frustumCulled = false; seaMesh.renderOrder = 0.5;

  // ── the position: the shape of the land once a game (and again where fog lifts), the ground painted from it. All in small pieces: the game goes on meanwhile ──
  const gl_ = renderer.getContext(); let job = null, goal = "", ready = false, timer = 0, painted = "", wanted = null, brush = null, quick = false; let laid = "" /* the game whose ground has been painted as a whole, coarse at least */, sharp = false /* and fine too */, coarse = 0 /* ms the coarse one took */, owing = [] /* places whose new ground is not painted yet: a next change may come first */; let fine = false, spare = [], steps = [], began = 0; const mark = (n) => steps.push([n, Math.round(performance.now() - began)]); const SLOW = 120 /* ms for a sixteenth of the ground (512 x 512) */, FIRST = 256, FINEST = 2048, LONGEST = 90e3 /* ms in sight that painting a ground may take */, HEAVY = 70 /* ms from piece to piece while the board moves: about 42 where a piece takes 10; more, and you would see the pictures stutter */, TRIES = 3; let tries = 0 /* at the finest ground, this game */;  let walked = [] /* where the robber was while the fine ground was being painted: a piece may be from before or after */;
  const kinds = (B) => B.hexes.map((h) => kindOf(h)).join();
  /** Which tile is what, for the painter. */
  function chart(B) { tiles.fill(0); B.hexes.forEach((h) => { if (h.q_ == null) return; const i = ((h.r_ + 32) * 64 + h.q_ + 32) * 4; tiles[i] = kindOf(h) % 9 /* under the mist (9) it is painted as open sea (0) */; tiles[i + 1] = h.id; tiles[i + 2] = h.id === B.robber && isLand(h) ? 1 : 0; tiles[i + 3] = 255; }); tileT.needsUpdate = true; painted = `${B.robber}`; }
  /** Paints one box (0..1) of one of the two textures. last: also make its smaller sizes, which costs as much as the whole texture. */
  function dab(i, [x0, y0, x1, y1], last) {
    const t = i ? form : skin, N = paintU.uBake.value, was = renderer.shadowMap.needsUpdate, q = (v, f) => clamp(Math[f](v * N), 0, N); renderer.shadowMap.needsUpdate = false; quad.material = painter; paintU.uOut.value = i; painter.uniformsNeedUpdate = true;
    t.scissorTest = true; t.scissor.set(q(x0, "floor"), q(y0, "floor"), q(x1, "ceil") - q(x0, "floor"), q(y1, "ceil") - q(y0, "floor")); if (t.set_) t.texture.generateMipmaps = last; t.set_ = true; renderer.setRenderTarget(t); renderer.render(flat, eye); t.texture.generateMipmaps = true; renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = was;
  }
  const boxOf = (h) => { const R = land.R, f = (v) => v / (2 * R) + 0.5; return [f(h.x - 1.02), f(h.z - 1.12), f(h.x + 1.02), f(h.z + 1.12)]; };
  /** Many small boxes close together (a tile found in the mist and all that lies round it): the one box round them, in a few pieces, so that it is done in as few pictures. */
  const around1 = (l) => { const [x0, y0] = [0, 1].map((k) => Math.min(...l.map((q) => q[k]))), [x1, y1] = [2, 3].map((k) => Math.max(...l.map((q) => q[k]))), n = Math.max(1, Math.ceil(Math.max(x1 - x0, y1 - y0) * 4)), w = (x1 - x0) / n, h = (y1 - y0) / n; return Array.from({ length: n * n }, (_, i) => { const x = x0 + (i % n) * w, y = y0 + Math.floor(i / n) * h; return [x, y, x + w, y + h]; }); };
  function mesh() {
    const R = land.R, n = Math.round(L.grid * (land.sea ? clamp(R / 6.1, 1, 1.4) : 1)) /* islands in a sea: about as fine a coast as on the Island */, st = 2 * R / n, id = new Int32Array((n + 1) * (n + 1)).fill(-1), Y = new Float32Array((n + 1) * (n + 1)), P = [], ix = [], v = (i, j) => { const q = j * (n + 1) + i; if (id[q] < 0) { id[q] = P.length / 3; P.push(i * st - R, Y[q], j * st - R); } return id[q]; };
    for (let j = 0; j <= n; j += 1) for (let i = 0; i <= n; i += 1) Y[j * (n + 1) + i] = land.at(i * st - R, j * st - R);
    for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) { const q = j * (n + 1) + i, a = Y[q], b = Y[q + 1], c = Y[q + n + 1], d = Y[q + n + 2]; if (Math.max(a, b, c, d) < -0.05) continue; if (Math.abs(a - d) < Math.abs(b - c)) ix.push(v(i, j), v(i, j + 1), v(i + 1, j + 1), v(i, j), v(i + 1, j + 1), v(i + 1, j)); else ix.push(v(i, j), v(i, j + 1), v(i + 1, j), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1)); }
    meshGeo = new BufferGeometry(); meshGeo.setAttribute("position", new Float32BufferAttribute(P, 3)); meshGeo.setIndex(ix); meshGeo.computeVertexNormals();
  }
  /** yield: a good moment to stop; yield "gpu": until the graphics chip is done; yield f: until f() is true. */
  function* work(B, extent, all, near, on) {
    if (all) { steps = []; began = performance.now(); sharp = false; laid = ""; tries = 0; }
    const now = kinds(B), R = extent + 1.7, next = yield* landJob(B, home, R, L.map, all ? null : land, near); next.key = B.key; next.kinds = now; land = next; yield;
    const half = new Uint16Array(land.H.length * 2); land.H.forEach((v, i) => { half[i * 2] = DataUtils.toHalfFloat(v); half[i * 2 + 1] = DataUtils.toHalfFloat(land.D[i]); }); field?.dispose(); field = new DataTexture(half, L.map, L.map, 1030 /* two channels: height, distance to the tiles */, HalfFloatType); field.minFilter = field.magFilter = LinearFilter; field.needsUpdate = true; paintU.uH.value = seaU.uH.value = field; paintU.uR.value = landU.uR.value = seaU.uR.value = R; yield;
    mesh(); if (B.mist) yield* mist.set(B, R); else mist.off(); yield; paintU.uO.value = [land.lattice.ox, land.lattice.oz, 0, 0]; paintU.uPit.value = [0, 1, 2, 3, 4, 5].map((i) => { const [x, z] = land.pitOf({ id: i }); return [x, z, 0, 0]; }).flat(); yield;
mark("land"); on.land(all); if (near && !all && !quick) on.ready?.(); /* the mist goes now, the painter comes after */ mark("build"); const made = all && !quick ? on.compile() : null; yield () => !brush || brush.done; mark("painter");
    chart(wanted);
    if (!all || quick) { if (all) { paintU.uBake.value = L.bake; [skin, form].forEach((t) => t.setSize(L.bake, L.bake)); } const boxes = all ? grid(4) : near.length > 4 ? around1(near.map(boxOf)) : near.map(boxOf); for (const i of [0, 1]) for (let k = 0; k < boxes.length; k += 1) { dab(i, boxes[k], k === boxes.length - 1); yield "gpu"; } owing = []; laid = B.key; mist.painted(); mark("painted " + boxes.length); if (all) { on.compile(); on.warm(); sharp = true; } ready = true; if (sharp || quick) return; on.ready?.(); /* the fine ground was still to come */ }
    else {
    // first a coarse ground, so that you soon look at the world; the time it takes (a sixty-fourth of the fine one) tells what this graphics chip can do
    paintU.uBake.value = FIRST; [skin, form].forEach((t) => { t.setSize(FIRST, FIRST); t.set_ = false; }); dab(0, [0, 0, 1, 1], true); yield "gpu"; const t = performance.now(); dab(1, [0, 0, 1, 1], true); yield "gpu"; const ms = performance.now() - t; coarse = ms; mark("ground " + Math.round(ms)); yield () => made.done; mark("programs"); on.warm(); yield "gpu"; ready = true; owing = []; laid = B.key; mark("ready"); on.ready?.(); }
    // then the fine one beside it, in pieces of some 10 ms between the pictures, and a change of robber meanwhile is painted afterwards
    const ms = coarse, to = ms * 4 > SLOW * 4 ? 512 : ms * 4 > SLOW ? Math.min(1024, L.bake) : L.bake; yield* finely(to, clamp(Math.ceil(Math.sqrt(ms * (to / FIRST) ** 2 / 10)), 4, 24));
  }
  const grid = (n) => Array.from({ length: n * n }, (_, i) => [(i % n) / n, Math.floor(i / n) / n, (i % n + 1) / n, (Math.floor(i / n) + 1) / n]);
  /** The ground once more, `to` pixels wide, beside the one you see, in n x n pieces. */
  /** It has an end: when it takes too long (extra: as soon as the first pieces show that it will), the ground you see stays, for the rest of the game, and the memory of the new one is given back. */
  function* finely(to, n, extra) {
    let spent = 0, at = performance.now(), k0 = 0; const all = 2 * n * n, tooLong = () => { const t = performance.now(); if (!globalThis.document?.hidden) spent += t - at; at = t; k0 += 1; return spent > LONGEST || (extra && (k0 > 24 ? spent / k0 > HEAVY : k0 > 12 && spent / k0 > 2 * HEAVY)); };
    fine = true; walked = []; spare.forEach((t) => t.dispose()); const was = painted, old = [skin, form], neat = spare = [target(L.lean ? 1 : 3, to), target(1, to)];
    for (const i of [0, 1]) { const l = grid(n); for (let k = 0; k < l.length; k += 1) { yield 24; const now_ = [skin, form]; [skin, form] = neat; paintU.uBake.value = to; dab(i, l[k], k === l.length - 1); [skin, form] = now_; paintU.uBake.value = skin.width; yield "gpu"; if (tooLong()) { spare.forEach((t) => t.dispose()); spare = []; walked = []; fine = false; sharp = true; tries = TRIES; mark("gave up " + to + " at " + k0 + " of " + all); return; } } }
    [skin, form] = neat; paintU.uBake.value = to; landU.uSkin.value = skin.texture; landU.uForm.value = form.texture; old.forEach((x) => x.dispose()); painted = was; fine = false; spare = []; sharp = true; const k = `${wanted.robber}`, l = [...new Set([was, ...walked, k])]; walked = []; if (l.length > 1) { chart(wanted); redo(l); } mark("fine " + to + " in " + n * n);
  }
  /** w115 The size of the ground was chosen while the game was still loading. The phone has shown since that it has time to spare (./pace.js): now the finest one, in the background. */
  function finer(again) { if (job || !ready || !sharp || !land || (!again && (skin.width >= FINEST || tries >= TRIES))) return; tries += 1; /* a tile found in the mist starts it again: not without end */ job = finely(FINEST, clamp(Math.ceil(Math.sqrt(coarse * (FINEST / FIRST) ** 2 / 10)), 12, 24), true); pump(); }
  /** Goes on with the work for some 7 ms, then lets the page breathe. */
  function pump(sync) {
    quick = !!sync;    clearTimeout(timer); const t = performance.now(); let wait = 0;
    while (job) {
      const r = job.next(); if (r.done) { job = null; const w = wanted; recolour(w); w.on.ready?.(); return; } if (sync) continue;
      if (r.value === "gpu") { const f = gl_.fenceSync(gl_.SYNC_GPU_COMMANDS_COMPLETE, 0); gl_.flush(); return hold(() => { if (gl_.isContextLost()) { return true; } const q = gl_.clientWaitSync(f, 0, 0); if (q === gl_.TIMEOUT_EXPIRED) return false; gl_.deleteSync(f); return true; }); }
      if (typeof r.value === "number") { wait = r.value; break; } if (typeof r.value === "function") return hold(r.value); if (performance.now() - t > (ready ? 7 : 14)) { wait = ready ? 4 : 0; break; }
    }
    if (job) timer = setTimeout(pump, wait);
  }
  function hold(f) { const j = job, look = () => { if (job !== j) return; if (f()) pump(); else timer = setTimeout(look, 8); }; timer = setTimeout(look, 4); }
  /** The robber moved: only the tiles it left and came to are painted again. */
  function recolour(B) { const was = painted, k = `${B.robber}`; if (k === was || !land) return; const l = [was, k]; if (fine) walked.push(...l); chart(B); redo(l); }
  function redo(ids) { const l = ids.map((i) => wanted.hexes[i]).filter((h) => h && isLand(h)); [0, 1].forEach((i) => l.forEach((h, j) => dab(i, boxOf(h), j === l.length - 1))); }
  /** Makes the land for this position. on: { land(all), compile(), warm(), ready() }. sync: all of it now (pictures and tests). */
  const repaint = (B) => { if (!job || fine) recolour(B); };
  function want(B, extent, on, sync, later = false) {
    wanted = B; B.on = on; const k = `${B.key}|${kinds(B)}`; if (k === goal) { if (!later) repaint(B); return; } goal = k; fine = false; spare.forEach((t) => t.dispose()); spare = []; if (!brush && !sync) { quad.material = painter; renderer.setRenderTarget(skin); /* the program for painting into a texture is not the one for the screen */ brush = settle(renderer.compileAsync(flat, eye)); renderer.setRenderTarget(null); }
    const all = !land || laid !== B.key || land.key !== B.key || land.R !== extent + 1.7, old = all ? null : land.kinds.split(","), near = all ? null : B.hexes.filter((h, i) => `${kindOf(h)}` !== old[i]), sea = !B.mist && near?.some((h) => kindOf(h) === 0 || old[B.hexes.indexOf(h)] === "0"); if (all) ready = false;
    if (near && B.mist) { const l = [...near]; near.push(...[...B.hexes, ...around(B.hexes)].filter((h) => !l.includes(h) && (h.id == null || kindOf(h) === 0 || kindOf(h) === 9) && l.some((q) => Math.hypot(q.x - h.x, q.z - h.z) < 2.2))); } // the coast and the ground under the mist beside what was found
    if (near) { near.push(...owing.map((o) => (o.id == null ? o : B.hexes[o.id])).filter((o) => !near.some((h) => h === o || (h.x === o.x && h.z === o.z)))); owing = near; }
    job = work(B, extent, all || sea, all || sea ? null : near, on); if (sea && ready) { /* the coast itself changed: everything again, behind the old picture */ } pump(sync);
  }
  const settle = (p) => { const s = { done: false }; p.catch(() => 0).then(() => { s.done = true; }); return s; };
  function stop() { clearTimeout(timer); job = null; fine = false; }

  // ── light ──
  function light(night) {
    haloU.uC.value.set(night ? "#B98A52" : "#F2E6C6").convertLinearToSRGB(); haloK = night ? 0.32 : 0.8;
    const c = (k, r, g, b) => U[k].value.setRGB(r, g, b); U.uNight.value = night ? 1 : 0;
    seaU.uDeep.value.set(night ? "#0d4a72" : "#176f86"); seaU.uMid.value.set(night ? "#1a7f93" : "#2390a0"); // by day toward the colour of the page
    if (night) { seaU.uGlit.value = 0.05; c("uSun", 0.27, 0.37, 0.58); c("uSkyTop", 0.034, 0.056, 0.115); c("uSkyLow", 0.044, 0.068, 0.12); c("uGround", 0.030, 0.036, 0.05); c("uHaze", 0.035, 0.065, 0.115); U.uExp.value = 1.0; U.uFog.value = [13, 0.05, 0.6, 1.0]; U.uCloud.value.set(0.45, 0.53); }
    else { seaU.uGlit.value = 1.5; c("uSun", 3.7, 3.02, 2.12); c("uSkyTop", 0.30, 0.44, 0.68); c("uSkyLow", 0.42, 0.50, 0.58); c("uGround", 0.17, 0.145, 0.10); c("uHaze", 0.50, 0.64, 0.80); U.uExp.value = 0.62; U.uFog.value = [14, 0.035, 0.55, 0.9]; U.uCloud.value.set(0.42, 0.55); }
  }
  // ── the lighter level, for a slower phone (./pace.js decides) ──
  let lite = L.lean;
  function lighter() { if (lite) return; lite = true; mats.forEach((m) => { m.defines.TAPS = 1; m.defines.LITE = 1; m.needsUpdate = true; }); }
  return {
    U, L, haloMat, want, recolour: repaint, settle, stop, get ready() { return ready; }, get sharp() { return sharp; }, get laid() { return laid !== "" && laid === wanted?.key && !owing.length; }, get steps() { return steps; }, lighter, finer, get ground() { return skin.width; }, get finely() { return fine; }, get maps() { return [skin, form]; } /* tests */, get lite() { return lite; }, piece, landMat, light, get land() { return land; }, get mesh() { return meshGeo; }, mist, sea: { mesh: seaMesh, u: seaU, onSand() {}, set() {}, dispose() { field?.dispose(); mist.dispose(); } },
    /** The colour of the sky low over the sea, behind everything. */ get back() { const h = U.uHaze.value; return new Color(h.r, h.g, h.b); },
    frame(t, d) { U.uT.value = t; U.uFog.value[0] = d * 1.04; U.uFog.value[1] = 0.6 / d; haloU.uA.value = haloK * clamp((d - 3) / 11 + 0.35, 0.35, 1); U.uSunDir.value.copy(sun.position).normalize(); },
  };
}
