// w90 3D board, the TABLE look: light and materials like a photo. Physically based (GGX, energy in linear light), one soft light (a window by day, a lamp in
// the evening) and a room around it that is worked out here, no pictures. A calm table can take its time: while nothing moves, every step draws the table once
// with the light seen from another point of the window and one other direction of the room, each with its own shadows, and adds it up. After N steps you have
// true soft shadows, contact shadows, smooth edges and a table that goes slightly out of focus at its far ends; then nothing is drawn any more.
// While something moves there is one quick picture a frame with the same light: a filtered shadow and the dents worked out from a height map.
import { Scene, Mesh, ShaderMaterial, WebGLRenderTarget, DepthTexture, PerspectiveCamera, OrthographicCamera, PlaneGeometry, BufferGeometry, Float32BufferAttribute, Vector2, Vector3, Vector4, Matrix4, Color, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MeshBasicMaterial } from "../vendor/three-board3d.js";
import { rng } from "./geo.js";

const FLOAT = 1015, REPEAT = 1000, MIRROR = 1002, NEAREST = 1003, RGBA = 1023, R2 = [0.7548776662466927, 0.5698402909980532], G = 0.6180339887498949;
/** What a kind of surface looks like: how rough, how much sheen, which grain. */
const KIND = { desk: 0, print: 1, edge: 2, paint: 3, die: 4 };

/** Small seamless grain in four channels: long fibres, fine dust, soft blotches, linen weave. */
function grain() {
  const S = 256, d = new Uint8Array(S * S * 4), R = rng(4711), lay = (w, h) => { const g = Float32Array.from({ length: w * h }, () => R()); return (x, y) => { const u = x / S * w, v = y / S * h, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), q = (m, n) => g[(n % h) * w + (m % w)]; return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; }; };
  const f1 = lay(10, 128), f2 = lay(24, 256), n1 = lay(256, 256), n2 = lay(90, 90), b1 = lay(7, 7), b2 = lay(19, 19), w1 = lay(16, 64), w2 = lay(64, 16);
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) { const i = (y * S + x) * 4, u = Math.abs(Math.sin(x / S * Math.PI * 64)), v = Math.abs(Math.sin(y / S * Math.PI * 64)); d[i] = 255 * (f1(x, y) * 0.55 + f2(x, y) * 0.45); d[i + 1] = 255 * (n1(x, y) * 0.5 + n2(x, y) * 0.5); d[i + 2] = 255 * (b1(x, y) * 0.65 + b2(x, y) * 0.35); d[i + 3] = 255 * Math.max(u * (0.7 + 0.3 * w2(x, y)), v * (0.7 + 0.3 * w1(x, y))); }
  const t = new DataTexture(d, S, S, RGBA); t.wrapS = t.wrapT = REPEAT; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const FULL = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";
/** The table top, sawn from logs: every board is a flat cut through year rings that wander along the trunk. Colour, and how dull it is in alpha. */
const WOOD = `varying vec2 vUv;
  uint hs(uint x){ x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; return x ^ (x >> 16); }
  float h2(ivec2 p){ return float(hs(uint(p.x + 32768) + hs(uint(p.y + 32768))) >> 8) / 16777216.; }
  float vn(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h2(i), h2(i + ivec2(1, 0)), f.x), mix(h2(i + ivec2(0, 1)), h2(i + ivec2(1, 1)), f.x), f.y); }
  float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.3; a *= .5; } return s; }
  void main(){
    float a = vUv.x * 26., b = vUv.y * 13., w = 2.6, id = floor(b / w), y = b - (id + .5) * w; float q1 = h2(ivec2(id, 3)), q2 = h2(ivec2(id, 7)), q3 = h2(ivec2(id, 11)); a += q1 * 90.;
    float cy = (q2 - .5) * 2.4 + .5 * (vn(vec2(a * .1, id)) - .5), cz = .25 + q3 * 1.3 + .5 * (vn(vec2(a * .13, id + 40.)) - .5), r = length(vec2(y - cy, cz)) + .11 * (fb(vec2(a * .22, y * 1.1 + id * 9.)) - .5) + .012 * (fb(vec2(a * 1.4, y * 9.)) - .5);
    float n = r * 8.5 + 1.3 * vn(vec2(r * 3., id)), f = fract(n), late = smoothstep(.25, .93, f) * (1. - smoothstep(.93, 1., f)); late *= .55 + .45 * vn(vec2(floor(n) * 3.7, id));
    float fib = fb(vec2(a * 1.7, y * 46.)), pore = smoothstep(.66, .86, vn(vec2(a * 3.2, y * 120.)) * .7 + .3 * vn(vec2(a * 9., y * 210.))) * (.35 + .65 * (1. - late)), blot = fb(vec2(a * .35, y * .8 + id * 5.));
    vec3 c = mix(vec3(.420, .245, .122), vec3(.205, .098, .043), clamp(late * .78 + (fib - .5) * .8, 0., 1.)); c *= .74 + .55 * blot; c *= .84 + .34 * q1; c = mix(c, c * vec3(1.07, .97, .86), q3); c *= 1. - .45 * pore;
    float e = w * .5 - abs(y), seam = 1. - smoothstep(.004, .02, e), rim = 1. - smoothstep(.02, .07, e); c *= 1. - .82 * seam; c *= 1. - .16 * rim;
    gl_FragColor = vec4(pow(c, vec3(1. / 2.2)), clamp(.40 + .10 * late + .25 * pore + .22 * (blot - .5) + .3 * seam, 0., 1.)); }`;

const COMMON = `
  uniform vec3 uKeyAt, uKey, uAxis, uSkyLo, uSkyHi, uSkyKey, uBounce, uDir, uIrr[4], uWinU, uWinV; uniform float uRef2, uSoft, uFill, uSpan; uniform mat4 uKeyM, uDirM, uTopM; uniform sampler2D uKeyD, uDirD, uTopD, uGrain; uniform vec2 uTopY; uniform vec4 uCandle;
  /** The room, by direction: a dim floor, a lighter ceiling, brighter on the side of the window. */
  vec3 room(vec3 d){ float k = max(0., dot(d, uAxis)); return mix(uSkyLo, uSkyHi, smoothstep(-.1, .9, d.y)) + uSkyKey * k * k + uSkyHi * max(0., d.z) * uFill; }
  float lit(sampler2D t, mat4 m, vec3 p){ vec4 q = m * vec4(p, 1.); vec3 c = q.xyz / q.w * .5 + .5; return c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1. || c.z > 1. ? 1. : step(c.z, texture2D(t, c.xy).r); }
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;
const VERT = `attribute vec4 local; attribute vec3 localN; varying vec3 vW, vN, vC, vL, vLN; varying vec2 vUv; varying float vS;
  void main(){ vec4 w4 = modelMatrix * vec4(position, 1.); vW = w4.xyz; vN = mat3(modelMatrix) * normal; vC = color; vUv = uv; vL = local.xyz; vS = local.w; vLN = localN; gl_Position = projectionMatrix * viewMatrix * w4; }`;
const FRAG = `${COMMON}
  uniform sampler2D map; uniform vec4 uBlur; uniform float uHalf; uniform float uLinen; varying vec3 vW, vN, vC, vL, vLN; varying vec2 vUv; varying float vS;
  uniform float uExp, uNight, uSpin; uniform vec2 uRes;
  #if KIND == 4
  uniform mat3 uTurn; uniform float uPips[6];
  #endif
  FILM
  float D(float nh, float a){ float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.14159 * d * d); }
  float Vs(float nl, float nv, float a){ float k = a * .5; return .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k)); }
  void main(){
    vec3 Ng = normalize(vN), N = Ng, V = normalize(cameraPosition - vW), alb = vC; float rough = .6, coat = 1.;
    #if KIND == 0
      coat = 1. - .5 * uNight;
      float away = smoothstep(uBlur.z, uBlur.z + 6.5, length(vW.xz));
      #ifdef QUICK
      vec4 t = texture2D(map, vUv, away * 1.6); alb = pow(t.rgb, vec3(2.2)); rough = max(t.a, .56); // the lamp is a point here: its mirror image would show every pore
      #else
      vec4 t = texture2D(map, vUv + uBlur.xy * away); alb = pow(t.rgb, vec3(2.2)); vec4 g = texture2D(uGrain, vW.xz * vec2(1.7, .8)); rough = clamp(t.a + (g.b - .5) * .3, .22 + .34 * uNight, .8); // by lamplight no shiny patch near the lamp
      vec2 e = vec2(1. / 2048., 0.); N = normalize(Ng + vec3(texture2D(map, vUv + e.yx).a - t.a, 0., texture2D(map, vUv + e.xy).a - t.a) * .10);
      #endif
    #elif KIND == 1
      alb = texture2D(map, vUv).rgb; if (vC.r < 0.) { /* w107 a tile the robber blocks: its own colour, faded, under slanting pale bands. Not plain grey: that is what a mountain looks like */
        float b = (vW.x + vW.z) * 2.6, w = max(fwidth(b), .02), f = fract(b), k = smoothstep(0., w, f) * (1. - smoothstep(.40, .40 + w, f)); alb = mix(vec3(dot(alb, vec3(.2126, .7152, .0722))), alb, .85); alb = mix(alb * .60, alb * .40 + vec3(.25, .236, .21), k); } alb *= abs(vC); rough = .68; coat = .6;
      #ifndef QUICK
      vec2 q = vW.xz * 1.55; float px = length(fwidth(q)) * 128.; float k = uLinen * (1. - smoothstep(.5, 1.6, px)); vec2 e = vec2(1. / 256., 0.); float a0 = texture2D(uGrain, q).a, ax = texture2D(uGrain, q + e).a - a0, az = texture2D(uGrain, q + e.yx).a - a0; if (Ng.y > .5) N = normalize(Ng - vec3(ax, 0., az) * .55 * k);
      alb *= 1. - .05 * k * (1. - a0); alb *= .97 + .06 * texture2D(uGrain, vW.xz * .9 + vS).b; rough = .60 + .16 * texture2D(uGrain, vW.xz * .37).b;
      #endif
    #elif KIND == 2
      rough = .92; coat = .35;
      #ifdef QUICK
      alb *= .9;
      #else
      float f = texture2D(uGrain, vec2(vW.x + vW.z, vL.y * 5.) * vec2(1.3, 1.)).r, g = texture2D(uGrain, (vW.xz + vL.y) * 4.).g; alb *= .72 + .36 * f + .22 * (g - .5);
      #endif
    #elif KIND == 4
      // a die: cast resin, the pips are drilled out and painted
      vec3 l = vL / uHalf, a3 = abs(l); int ax = a3.x > a3.y && a3.x > a3.z ? 0 : a3.y > a3.z ? 1 : 2; vec2 q = ax == 0 ? l.yz : ax == 1 ? l.xz : l.xy; float sg = ax == 0 ? l.x : ax == 1 ? l.y : l.z; int side = ax * 2 + (sg > 0. ? 0 : 1); float num = 0.; for (int i = 0; i < 6; i++) if (i == side) num = uPips[i];
      vec2 pc = clamp(floor(q / .5 + .5), -1., 1.), d = q - pc * .5; bool mid = pc == vec2(0.), slash = pc.x * pc.y > .5, other = pc.x * pc.y < -.5, row = pc.x == 0. && pc.y != 0. ? false : pc.y == 0. && pc.x != 0.; bool on = mid ? mod(num, 2.) > .5 : slash ? num > 1.5 : other ? num > 3.5 : row ? num > 5.5 : false;
      float r = length(d) / .185, w = max(fwidth(length(q)) / .185, .02), k = on ? 1. - smoothstep(1. - w, 1. + w, r) : 0.; vec4 g = texture2D(uGrain, q * .9 + num); alb = vec3(.80, .745, .63) * (.96 + .07 * g.b); rough = .30 + .14 * g.b;
      if (k > 0.) { vec2 o = d / .185; vec3 nl = ax == 0 ? vec3(0., o) : ax == 1 ? vec3(o.x, 0., o.y) : vec3(o, 0.); N = normalize(Ng - uTurn * nl * .85 * k * smoothstep(.15, 1., r)); alb = mix(alb, vec3(.018, .022, .028), k); rough = .42; }
    #else
      // painted wood: the grain shows through the paint as long dents, a hint of wear on the edges, a satin finish
      vec3 l = vL + vS * 3.7; vec2 q = abs(vLN.x) > .7 ? vec2(l.z, l.y) : abs(vLN.y) > .7 ? vec2(l.x, l.z) : vec2(l.x, l.y); vec4 g = texture2D(uGrain, q * vec2(.55, 1.4)); float gr = smoothstep(.3, .72, g.r), ed = 1. - smoothstep(.80, .985, max(abs(vLN.x), max(abs(vLN.y), abs(vLN.z))));
      #ifdef QUICK
      vec4 g2 = vec4(.5);
      #else
      vec4 g2 = texture2D(uGrain, q * 2.3); float dn = texture2D(uGrain, q * vec2(.55, 1.4) + vec2(0., 1. / 256.)).r - g.r; N = normalize(Ng + (abs(Ng.y) > .7 ? vec3(0., 0., dn) : vec3(0., dn, 0.)) * .42 + (vec3(g2.g, g2.b, g2.r) - .5) * .035);
      #endif
      alb = alb * (.80 + .30 * gr + .08 * (g2.g - .5)) + .016 * gr; alb = mix(alb, alb * 1.45 + .03, ed * (.45 + .45 * smoothstep(.35, .75, g2.b))); rough = .36 + .16 * g2.b + .1 * (1. - g.r);
    #endif
    float nv = max(.02, dot(N, V)), a = rough * rough; vec3 Lv = uKeyAt - vW, L = normalize(Lv), H = normalize(L + V); float nl = max(0., dot(N, L)) * smoothstep(-.02, .08, dot(Ng, L)), fall = uRef2 / dot(Lv, Lv);
    vec3 P = vW + Ng * .010 + L * .012, dif, irr; float s, ao = 1.;
    #ifdef QUICK
      // both look-ups go once to the map and then step around in it: cheap
      float r0 = ign(gl_FragCoord.xy) * 6.2832 + uSpin; s = 0.; if (nl > 0.) { vec4 q0 = uKeyM * vec4(P, 1.); vec3 k0 = q0.xyz / q0.w * .5 + .5; for (int i = 0; i < SOFT; i++) { float an = r0 + float(i) * 2.39996; s += step(k0.z, texture2D(uKeyD, k0.xy + vec2(cos(an), sin(an)) * sqrt((float(i) + .5) / float(SOFT)) * uSoft * uSpan).r); } s /= float(SOFT); }
      float occ = 0.; vec2 t0 = (uTopM * vec4(vW + Ng * .02, 1.)).xy * .5 + .5; for (int i = 0; i < DENT; i++) { float q = (float(i) + .5) / float(DENT), an = r0 + float(i) * 2.39996, d = .03 + .42 * q * q; float h = mix(uTopY.x, uTopY.y, texture2D(uTopD, t0 + vec2(cos(an), -sin(an)) * d * uSpan).r); occ += clamp((h - vW.y - .012) / (d * 1.2), 0., 1.) * mix(1., .55, q); } ao = 1. - .75 * occ / float(DENT);
      irr = max(vec3(0.), uIrr[0] + uIrr[1] * N.x + uIrr[2] * N.y + uIrr[3] * N.z) * ao;
    #else
      s = lit(uKeyD, uKeyM, P); float v = dot(Ng, uDir) > 0. ? lit(uDirD, uDirM, vW + Ng * .010 + uDir * .012) : 0.; irr = room(uDir) * 2. * max(0., dot(N, uDir)) * v;
    #endif
    irr += uBounce * (.55 - .45 * Ng.y) ;
    if (uCandle.w > 0.) { vec3 C = uCandle.xyz - vW; float d2 = dot(C, C); irr += vec3(1., .52, .19) * uCandle.w * (.25 + .75 * max(0., dot(N, C / sqrt(d2 + 1e-4)))) / (d2 + .3) * (1. - smoothstep(2.2, 3.4, sqrt(d2))); } // w107 a candle on the table, by night: a small warm pool
    dif = alb * (uKey * (nl * s * fall) + irr);
    float F0 = .04, fk = pow(1. - max(0., dot(H, V)), 5.), F = F0 + (1. - F0) * fk; vec3 spec = uKey * (3.14159 * min(6., D(max(0., dot(N, H)), max(a, .05)) * Vs(max(nl, .001), nv, a)) * F * nl * s * fall);
    vec3 R = reflect(-V, N); float Fv = F0 + (max(1. - rough, F0) - F0) * pow(1. - nv, 5.); spec += room(normalize(mix(R, N, a))) * Fv * ao;
    vec3 c = dif + spec * coat;
    #ifdef QUICK
      gl_FragColor = vec4(film(c * uExp, gl_FragCoord.xy / uRes), 1.);
    #else
      gl_FragColor = vec4(c, 1.);
    #endif
  }`;
/** From light to picture: a film curve with a soft shoulder and toe, on brightness mostly, so that the colours of the players stay theirs; a slightly darker rim. */
const FILM = `vec3 crv(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
  vec3 film(vec3 c, vec2 p){ vec2 q = p - .5; c *= 1. - VIG * smoothstep(.1, .62, dot(q, q) * 1.35); c *= .66; float l = dot(c, vec3(.2126, .7152, .0722)); vec3 a = crv(c), b = c * (crv(vec3(l)).x / max(l, 1e-4)); c = mix(a, min(b, vec3(1.)), .45); return pow(c, vec3(1. / 2.2)); }`;

/** w109 The graphics chip works behind our back. A new picture starts only when the one before it is really finished, however long that takes: otherwise a slow phone gets a queue that it works through for
 *  a minute. close(kind): this picture was handed over; ready(): may the next one start? Where nothing else on the page moves, a browser may tell very late that a picture is done. So after three times what one
 *  usually takes we ask for a pixel (sure): that answer comes at once if it is done, and otherwise waits for it. The first of its kind also makes the programs: that one gets 5 s. */
export function oneAtATime(gl, sure, onDone, clock = () => performance.now()) {
  let wait = null; const usual = {}; // per kind: how long to wait before asking
  const done = (ms) => { const { k } = wait; usual[k] = Math.max(60, ms * 3); wait = null; onDone(k, ms); };
  return {
    close(k) { if (wait) gl.deleteSync(wait.g); /* drawn without asking: the newest one counts, it is done last */ wait = { g: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), k, t: clock() }; gl.flush(); },
    ready() {
      if (!wait) return true; const now = clock();
      if (gl.clientWaitSync(wait.g, 0, 0) !== gl.TIMEOUT_EXPIRED) { gl.deleteSync(wait.g); done(now - wait.t); return true; }
      if (now - wait.t <= (usual[wait.k] ?? 5000)) return false;
      gl.deleteSync(wait.g); sure(); const end = clock(); if (end - now > 4) done(end - wait.t); /* it was still at work */ else { usual[wait.k] ??= 250; wait = null; } /* only the message was late: that says nothing about the phone */ return true;
    },
  };
}
export function makePhoto(renderer, { night = false, level = "full", onCost = () => {} } = {}) {
  const gl = renderer.getContext(), deep = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float"); gl.getExtension("OES_texture_float_linear");
  const scene = new Scene(), trash = [], own = (o) => { trash.push(o); return o; }, u = (v) => ({ value: v }), quad = new Mesh(own(new PlaneGeometry(2, 2)), null), flat = new Scene(), eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; flat.add(quad);
  const U = { uKeyAt: u(new Vector3(-10, 12, -7)), uKey: u(new Color()), uAxis: u(new Vector3()), uSkyLo: u(new Color()), uSkyHi: u(new Color()), uSkyKey: u(new Color()), uBounce: u(new Color()), uDir: u(new Vector3(0, 1, 0)), uIrr: u([0, 1, 2, 3].map(() => new Vector3())), uWinU: u(new Vector3()), uWinV: u(new Vector3()), uRef2: u(1), uSoft: u(0.04), uFill: u(1.25), uSpan: u(1 / 14), uKeyM: u(new Matrix4()), uDirM: u(new Matrix4()), uTopM: u(new Matrix4()), uKeyD: u(null), uDirD: u(null), uTopD: u(null), uTopY: u(new Vector2()), uGrain: u(own(grain())), uBlur: { value: { x: 0, y: 0, z: 6, w: 0 } }, uExp: u(1), uNight: u(0), uSpin: u(0), uCandle: u(new Vector4()), uRes: u(new Vector2(1, 1)) };
  let lean = level === "light"; const SIZE = lean ? 1024 : 2048, many = () => (!deep ? 0 : lean ? 16 : level === "full" ? 64 : +level); let N = many(); const map = (n) => { const t = own(new WebGLRenderTarget(n, n, { minFilter: NEAREST, magFilter: NEAREST, generateMipmaps: false })); t.depthTexture = own(new DepthTexture(n, n, FLOAT)); t.depthTexture.minFilter = t.depthTexture.magFilter = NEAREST; return t; };
  const keyT = map(SIZE), topT = map(1024), stepT = N && !lean ? map(SIZE) : null, dirT = N && !lean ? map(1024) : null, keyCam = new PerspectiveCamera(40, 1, 1, 60), dirCam = new OrthographicCamera(-8, 8, 8, -8, 0.1, 40), topCam = new OrthographicCamera(-8, 8, 8, -8, 0, 4), blind = own(new MeshBasicMaterial({ side: 2 })); blind.colorWrite = false; topCam.up.set(0, 0, -1);
  const fill = (frag, uniforms, o = {}) => own(new ShaderMaterial({ vertexShader: FULL, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o }));
  const pass = (m, t) => { const c = renderer.autoClear; renderer.autoClear = false; quad.material = m; renderer.setRenderTarget(t); renderer.render(flat, eye); renderer.autoClear = c; };
  // the wood is worked out once, on the graphics chip
  const deskT = own(new WebGLRenderTarget(2048, lean ? 1024 : 2048, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false })); deskT.texture.wrapS = deskT.texture.wrapT = MIRROR; deskT.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); pass(fill(WOOD, {}), deskT); renderer.setRenderTarget(null);
  let sumT = null, oneT = null, n = 0, R = 7, look = null, W = 0, H = 0, vig = 0.3;
  const addMat = fill("varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, vUv); }", { t: u(null) }, { blending: 5, blendSrc: 201, blendDst: 201, blendSrcAlpha: 201, blendDstAlpha: 201, transparent: true });
  const showMat = fill(`varying vec2 vUv; uniform sampler2D t; uniform float k, uExp, uRaw; ${COMMON.match(/float ign[^\n]*/)[0].replace("`", "")}\n${FILM.replaceAll("VIG", "uVig").replace("vec3 crv", "uniform float uVig; vec3 crv")} void main(){ vec3 c = texture2D(t, vUv).rgb * k; if (uRaw < .5) c = film(c * uExp, vUv); /* the lighter level adds up finished pictures */ gl_FragColor = vec4(c + (ign(gl_FragCoord.xy) - .5) / 255., 1.); }`, { t: u(null), k: u(1), uRaw: u(0), uExp: U.uExp, uVig: u(0.3) });
  /** Two programs for every kind of surface: a full one for the exposures and a plain one (few look-ups, no fine grain) for the quick picture. */
  const quicks = [], taps = () => (lean ? { SOFT: 3, DENT: 2 } : { SOFT: 4, DENT: 3 });
  function material(kind, tex = null, o = {}) {
    const uniforms = { ...U, uVig: showMat.uniforms.uVig, map: u(tex), uLinen: u(o.linen ?? 1), uHalf: u(1), ...o.uniforms }, fragmentShader = FRAG.replace("FILM", FILM.replaceAll("VIG", "uVig").replace("vec3 crv", "uniform float uVig; vec3 crv")), make = (defines) => own(new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, defines: { KIND: KIND[kind], ...defines }, vertexColors: true, toneMapped: false })), m = make({});
    m.userData.quick = make({ QUICK: 1, ...taps() }); quicks.push(m.userData.quick); m.userData.quick.userData.full = m; return m;
  }
  const wear = (k) => scene.children.forEach((e) => { const m = e.material.userData[k]; if (m) e.material = m; });
  const deskMat = material("desk", deskT.texture);

  /** Light of the room and the lamp. */
  function light(o) {
    night = !!o; look = night ? { at: [-7.8, 13.4, 2.0], size: [1.0, 1.0], key: [1.62, 1.12, 0.66], lo: [0.050, 0.043, 0.045], hi: [0.10, 0.092, 0.105], side: [0.16, 0.10, 0.06], bounce: [0.05, 0.032, 0.02], exp: 0.92, soft: 0.05, vig: 0.42 } : { at: [-11.4, 11.0, 2.4], size: [2.6, 2.6], key: [1.16, 1.07, 0.95], lo: [0.17, 0.155, 0.14], hi: [0.27, 0.278, 0.30], side: [0.26, 0.27, 0.285], bounce: [0.075, 0.058, 0.042], exp: 1.0, soft: 0.085, vig: 0.26 };
    const p = new Vector3(...look.at), a = p.clone().normalize(), U1 = new Vector3(0, 1, 0).cross(a).normalize(), V1 = a.clone().cross(U1); U.uAxis.value.copy(a); U.uWinU.value.copy(U1); U.uWinV.value.copy(V1); U.uKeyAt.value.copy(p); U.uKey.value.setRGB(...look.key); U.uSkyLo.value.setRGB(...look.lo); U.uSkyHi.value.setRGB(...look.hi); U.uSkyKey.value.setRGB(...look.side); U.uBounce.value.setRGB(...look.bounce); U.uRef2.value = p.lengthSq(); U.uExp.value = look.exp; U.uSoft.value = look.soft; showMat.uniforms.uVig.value = look.vig; U.uNight.value = night ? 1 : 0;
    // the same room as four numbers per colour, for the quick picture
    const room = (d) => { const k = Math.max(0, d.dot(a)) ** 2, q = Math.min(1, Math.max(0, d.y + 0.1)), s = q * q * (3 - 2 * q); return [0, 1, 2].map((i) => look.lo[i] + (look.hi[i] - look.lo[i]) * s + look.side[i] * k + look.hi[i] * Math.max(0, d.z) * U.uFill.value); }, dirs = Array.from({ length: 256 }, (_, i) => way(i, 256)), E = (m) => { const s = [0, 0, 0]; dirs.forEach((d) => { const w = 2 * Math.max(0, d.dot(m)) / dirs.length; if (w) room(d).forEach((c, i) => { s[i] += c * w; }); }); return new Vector3(...s); };
    const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((q) => [E(new Vector3(...q)), E(new Vector3(...q).multiplyScalar(-1))]); U.uIrr.value[0].set(0, 0, 0); ax.forEach(([p1, m1], i) => { U.uIrr.value[i + 1].copy(p1).sub(m1).multiplyScalar(0.5); U.uIrr.value[0].add(p1.clone().add(m1).multiplyScalar(1 / 6)); }); const up = U.uIrr.value[0].clone().add(U.uIrr.value[2]), fix = ax[1][0].clone().sub(up); U.uIrr.value[0].add(fix); // exact for what lies flat
    bake();
  }
  /** Direction i of n over the upper half of the room, evenly spread for any first few. */
  function way(i, n_ = 0) { const x = n_ ? (i + 0.5) / n_ : (0.5 + i * R2[0]) % 1, y = n_ ? (i * G) % 1 : (0.5 + i * R2[1]) % 1, h = 0.03 + 0.97 * x, r = Math.sqrt(1 - h * h), a = y * Math.PI * 2; return new Vector3(Math.cos(a) * r, h, Math.sin(a) * r); }
  function depth(t, cam, m) { cam.updateMatrixWorld(); m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const desk = scene.getObjectByName("desk"); if (desk) desk.visible = false; scene.overrideMaterial = blind; renderer.setRenderTarget(t); renderer.clear(); renderer.render(scene, cam); scene.overrideMaterial = null; if (desk) desk.visible = true; }
  function keyFrom(p, t) { const d = p.length(); keyCam.position.copy(p); keyCam.fov = 2 * Math.atan(R / Math.sqrt(d * d - R * R)) * 180 / Math.PI; keyCam.near = Math.max(0.5, d - R - 0.5); keyCam.far = d + R + 0.5; keyCam.updateProjectionMatrix(); keyCam.lookAt(0, 0, 0); depth(t, keyCam, U.uKeyM.value); U.uKeyD.value = t.depthTexture; }
  const keyM0 = new Matrix4(); let stale = true;
  /** The shadows of the quick picture: only after a change on the table or of the light. */
  function bake() { stale = true; n = 0; }
  function baked() {
    if (!stale || !look) return; stale = false; const p = new Vector3(...look.at); keyFrom(p, keyT); keyM0.copy(U.uKeyM.value); topCam.left = topCam.bottom = -R; topCam.right = topCam.top = R; topCam.position.set(0, 3, 0); topCam.lookAt(0, 0, 0); topCam.near = 0; topCam.far = 4; topCam.updateProjectionMatrix(); depth(topT, topCam, U.uTopM.value); U.uTopD.value = topT.depthTexture; U.uTopY.value.set(3, -1);
  }
  function size() { const c = gl.canvas, w = c.width, h = c.height; if (w === W && h === H) return; W = w; H = h; U.uRes.value.set(W, H); n = 0; if (!N) return; sumT?.dispose(); oneT?.dispose(); const o = { type: HalfFloatType, minFilter: NEAREST, magFilter: NEAREST, generateMipmaps: false }; oneT = new WebGLRenderTarget(W, H, o); sumT = new WebGLRenderTarget(W, H, { ...o, depthBuffer: false }); }
  const clear = new Color("#000");
  /** One quick picture, straight to the screen. */
  function quick(cam) { size(); baked(); n = 0; const p = new Vector3(...look.at); U.uKeyAt.value.copy(p); U.uKeyM.value.copy(keyM0); U.uKeyD.value = keyT.depthTexture; U.uBlur.value.x = U.uBlur.value.y = U.uSpin.value = 0; wear("quick"); renderer.setRenderTarget(null); renderer.setClearColor(clear, 1); renderer.clear(); renderer.render(scene, cam); close("quick"); }
  const cost = { quick: 0, step: 0 }, { close, ready } = oneAtATime(gl, () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }, (k, ms) => { cost[k] = ms; if (k === "quick") onCost(ms); });
  /** One more exposure of the same view; true while more are wanted. */
  function expose(cam) {
    if (!N || n >= N) return false; size(); if (lean) return add(cam); const i = n, f = (k, a) => (0.5 + (i + 1) * a) % 1 - 0.5; if (!i) { renderer.setRenderTarget(sumT); renderer.setClearColor(clear, 0); renderer.clear(); }
    renderer.setClearColor(clear, 1); const p = new Vector3(...look.at).addScaledVector(U.uWinU.value, f(0, R2[0]) * 2 * look.size[0]).addScaledVector(U.uWinV.value, f(0, R2[1]) * 2 * look.size[1]); U.uKeyAt.value.copy(p); keyFrom(p, stepT);
    const d = way(i); U.uDir.value.copy(d); dirCam.left = dirCam.bottom = -R; dirCam.right = dirCam.top = R; dirCam.position.copy(d).multiplyScalar(R + 2); dirCam.near = 0.5; dirCam.far = 2 * R + 4; dirCam.up.set(0, d.y > 0.95 ? 0 : 1, d.y > 0.95 ? 1 : 0); dirCam.lookAt(0, 0, 0); dirCam.updateProjectionMatrix(); depth(dirT, dirCam, U.uDirM.value); U.uDirD.value = dirT.depthTexture;
    const e = cam.projectionMatrix.elements, k = [e[8], e[9]], b = Math.sqrt((i + 0.5) / N), an = i * 2.39996; e[8] += ((i * G) % 1 - 0.5) * 2.2 / W; e[9] += ((0.5 + i * R2[1]) % 1 - 0.5) * 2.2 / H; U.uBlur.value.x = Math.cos(an) * b * 0.0032; U.uBlur.value.y = Math.sin(an) * b * 0.0064;
    wear("full"); renderer.setRenderTarget(oneT); renderer.clear(); renderer.render(scene, cam); e[8] = k[0]; e[9] = k[1]; addMat.uniforms.t.value = oneT.texture; pass(addMat, sumT); renderer.setRenderTarget(null); n += 1; close("step"); return n < N;
  }
  /** The lighter level: the quick picture a few times over, with the look-ups turned and the view shifted by part of a pixel. That takes the grain out of the shadows. */
  function add(cam) {
    baked(); const i = n; U.uKeyAt.value.set(...look.at); U.uKeyM.value.copy(keyM0); U.uKeyD.value = keyT.depthTexture; U.uBlur.value.x = U.uBlur.value.y = 0; U.uSpin.value = i * 2.39996 / 3; if (!i) { renderer.setRenderTarget(sumT); renderer.setClearColor(clear, 0); renderer.clear(); }
    renderer.setClearColor(clear, 1); const e = cam.projectionMatrix.elements, k = [e[8], e[9]]; e[8] += ((i * G) % 1 - 0.5) * 1.6 / W; e[9] += ((0.5 + i * R2[1]) % 1 - 0.5) * 1.6 / H; wear("quick"); renderer.setRenderTarget(oneT); renderer.clear(); renderer.render(scene, cam); e[8] = k[0]; e[9] = k[1]; addMat.uniforms.t.value = oneT.texture; pass(addMat, sumT); renderer.setRenderTarget(null); n += 1; close("step"); return n < N;
  }
  /** This phone needs the lighter level. For good: it never goes back up while the table is there. */
  function lighter() { if (lean) return; lean = true; N = many(); n = 0; quicks.forEach((m) => { Object.assign(m.defines, taps()); m.needsUpdate = true; }); }
  /** Only the depth of everything on the table, for marks that lie on the tiles but under the pieces. */
  function depthOnly(cam) { const c = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); renderer.clearDepth(); scene.overrideMaterial = blind; renderer.render(scene, cam); scene.overrideMaterial = null; renderer.autoClear = c; }
  /** What is there so far, on the screen. */
  function show() { if (!n) return; showMat.uniforms.t.value = sumT.texture; showMat.uniforms.k.value = 1 / n; showMat.uniforms.uRaw.value = lean ? 1 : 0; pass(showMat, null); }
  return { candle(p) { if (p) U.uCandle.value.set(p[0], p[1], p[2], 1.15); else U.uCandle.value.set(0, 0, 0, 0); n = 0; }, scene, material, deskMat, light, bake, quick, expose, ready, cost, show, grow(r) { if (Math.abs(r - R) > 1e-3) { R = r; U.uSpan.value = 0.5 / R; bake(); } }, focus(r) { U.uBlur.value.z = r; }, restart() { n = 0; }, get n() { return n; }, get N() { return N; }, get lean() { return lean; }, lighter, depthOnly, get R() { return R; }, free() { trash.forEach((o) => o.dispose()); sumT?.dispose(); oneT?.dispose(); } };
}
