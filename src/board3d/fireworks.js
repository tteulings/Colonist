// w106 New Year's Eve on the 3D boards: now and then one or two bursts of fireworks above the open sea, by preference behind the island at the top of the
// screen, then 20 s or more without any. A burst: thin sparks of unequal length and brightness that fade towards their end and fall a little, a few
// loose points outside, a bright core with a soft glow, in two warm colours (gold with red, gold with white); a thin smoke trail up from the sea. By
// night they add light and lay a streak of light on the water below; by day they are smaller and deeper in colour. Never more than one burst a second,
// no flash and no light over the screen. Never while you choose a spot (one that is there fades at once), never when still (reduced motion, calm),
// never over the land or the mist; not part of picking. One draw call: bursts, trails and streaks are instances of one mesh, drawn only while one is there.
import { InstancedMesh, PlaneGeometry, ShaderMaterial, Matrix4, Vector3, Color } from "../vendor/three-board3d.js";

const MAX = 12, LIFE = 2.8, rand = (a, b) => a + Math.random() * (b - a);
// two kinds, both warm: gold sparks with red tips and points, gold sparks with white ones (by day deeper, they must read on the light sea)
const NIGHT = [["#FFC94D", "#FF5A3C"], ["#FFD978", "#FFF7E6"]], DAY = [["#C77A06", "#C8322A"], ["#B8740A", "#FFFFFF"]];
const VS = `varying vec2 vUv; varying vec3 vK;
void main(){ vUv = position.xy * 2.; vK = instanceColor;
  if (vK.r < .5 || vK.r > 1.5) { vec4 p = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); p.xy += position.xy * vec2(instanceMatrix[0][0], instanceMatrix[1][1]); gl_Position = projectionMatrix * p; }
  else gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }`;
// instanceColor: r 0 burst / 1 its streak on the water / 2 the thin smoke trail up from the sea, g age (0..1 of its life), b kind (0, 1) + a seed in the fraction
const FS = `varying vec2 vUv; varying vec3 vK; uniform vec3 uC1[2], uC2[2]; uniform float uNight;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
void main(){
  float age = vK.g, id = floor(vK.b + .001), seed = fract(vK.b) * 40.; vec3 c1 = id < .5 ? uC1[0] : uC1[1], c2 = id < .5 ? uC2[0] : uC2[1];
  float t = age * ${LIFE.toFixed(1)}, g = 1. - pow(1. - min(t / .5, 1.), 3.), fade = 1. - smoothstep(1., ${LIFE.toFixed(1)}, t), a = 0.; vec3 c = c1;
  if (vK.r < .5) {
    vec2 p = vUv / .92; float r = length(p), n = 26., fall = t * t * .05;
    float an = atan(p.y, p.x) + seed, k = an * n / 6.2832, j = floor(k + .5), aj = (j / n) * 6.2832 - seed + (h1(j + seed) - .5) * .12;
    float L = g * (.5 + .5 * h1(j * 1.7 + seed)), b = .45 + .55 * h1(j * 3.1 + seed); // sparks of unequal length and brightness
    vec2 dir = vec2(cos(aj), sin(aj)); vec2 pq = p + vec2(0., fall * pow(clamp(dot(p, dir) / max(L, .01), 0., 1.), 2.)); // the outer ends fall
    float al = dot(pq, dir), d = abs(dot(pq, vec2(-dir.y, dir.x))), w = mix(.016, .011, uNight) * (1. + .6 * (1. - age));
    float spark = (1. - smoothstep(w, w * 2.2, d)) * smoothstep(.06, .16, al) * (1. - smoothstep(L * .45, L, al)) * b * step(al, L); // fades towards its end
    float tip = (1. - smoothstep(.018, .034, length(pq - dir * L * .97))) * b * (1. - .5 * age);
    float pts = 0.; for (int i = 0; i < 7; i++) { float fi = float(i), q = fi * 2.399 + seed, rr = g * (1.02 + .2 * h1(fi + seed * 3.)); vec2 o = vec2(cos(q), sin(q)) * rr - vec2(0., fall * 1.3); pts += (1. - smoothstep(.014, .03, length(p - o))) * (.5 + .5 * sin(t * 9. + fi * 4.)); } // a few loose points outside
    float core = exp(-r * r * 40.) * (1. - smoothstep(.3, 1.4, t)) + exp(-r * r * 6.) * .18 * (1. - age); // a bright core and a soft glow round it
    c = mix(c1, c2, clamp(tip + pts, 0., 1.)); c = mix(c, vec3(1., .97, .86), clamp(core * 1.4, 0., 1.));
    a = clamp(spark + tip + pts * .9 + core, 0., 1.) * fade;
  } else if (vK.r < 1.5) { // the streak of light on the water: broken ripples, brightest under the burst
    float s = exp(-vUv.x * vUv.x * 7.) * (1. - smoothstep(.15, 1., abs(vUv.y + .1))) * (.55 + .45 * sin(vUv.y * 26. + seed + vUv.x * 3.));
    a = s * mix(.3, .9, uNight) * fade * g; c = mix(c1, c2, .3);
  } else { // the thin smoke trail the rocket left, from the sea up to the burst, drifting a little
    float y = vUv.y * .5 + .5, x = vUv.x + sin(y * 7. + seed) * .25 * y, line = 1. - smoothstep(.08, .3, abs(x));
    a = line * smoothstep(0., .25, y) * (1. - smoothstep(.85, 1., y)) * mix(.42, .3, uNight) * (1. - smoothstep(.3, 1., age)); c = mix(vec3(.93, .93, .9), vec3(.75, .72, .7), uNight); if (uNight > .5) a *= .7;
  }
  float add = uNight * step(vK.r, 1.5); // by night the burst and the streak add light; the smoke is laid on
  gl_FragColor = vec4(c * a, a * (1. - add));
}`;

/** makeFireworks(scene, { own, order }) → { mesh, step(dt, o), salvo(), force(n) }
 *  o: { off, busy, night, cam (position), sea (water height), spots: (size) => [{ x, y, z, r }] places free now, the best first } */
export function makeFireworks(scene, { own, order = 8 }) {
  const geo = own(new PlaneGeometry(1, 1)), u = { uC1: { value: [0, 1].map(() => new Color()) }, uC2: { value: [0, 1].map(() => new Color()) }, uNight: { value: 0 } };
  const mat = own(new ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, uniforms: u, vertexShader: VS, fragmentShader: FS }));
  const mesh = new InstancedMesh(geo, mat, MAX); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false; mesh.raycast = () => {}; mesh.setColorAt(0, new Color()); scene.add(mesh);
  const k = mesh.instanceColor, m = new Matrix4(), rx = new Matrix4().makeRotationX(-Math.PI / 2), sc = new Vector3(), q = [];
  let list = [], wait = rand(6, 14), queue = [], night = null, kind = 0;
  const colours = (o) => { if (night === o) return; night = o; (o ? NIGHT : DAY).forEach(([a, b], i) => { u.uC1.value[i].set(a); u.uC2.value[i].set(b); }); u.uNight.value = o ? 1 : 0; };
  const launch = (o) => { const l = o.spots(list); if (!l.length) return false; const s = l[Math.floor(Math.random() * Math.min(l.length, 3))]; kind += 1; list.push({ ...s, t: 0, id: kind % 2, seed: rand(0.05, 0.95) }); return true; };
  let warm = false;
  return {
    mesh,
    /** its program made at once, while the board is built, not at the first burst / cloud (that stalled the page for seconds on a slow chip) */
    warm(renderer, cam) { if (warm) return; warm = true; const v = mesh.visible, n = mesh.count; mesh.visible = true; mesh.count = 1; try { renderer.compile(mesh, cam, scene); } catch (_) { /* (made later then) */ } mesh.visible = v; mesh.count = n; },
    salvo() { if (queue.length || list.length > 2) return; queue = [0, 1.1, 2.2, 3.3]; },
    /** __colonistFireworks (tests, pictures): launch now, n bursts at once (spread by age) */
    force(n = 2) { q.push(n); },
    step(dt, o) {
      colours(!!o.night);
      if (o.off) { list = []; queue = []; mesh.visible = false; return; }
      while (q.length) { const n = q.shift(); for (let i = 0; i < n; i += 1) if (launch(o)) list[list.length - 1].t = 0.9 - i * 0.25; }
      if (o.busy) { queue = []; list.forEach((b) => { b.t = Math.max(b.t, LIFE - 0.5); }); } // while you choose a spot: what is there fades at once, nothing new
      else if (queue.length) { queue = queue.map((s) => s - (o.real ?? dt)); while (queue.length && queue[0] <= 0) { queue.shift(); launch(o); } }
      else if (!o.quiet && (wait -= dt) <= 0) { wait = rand(20, 38); queue = Math.random() < 0.4 ? [0, rand(1.2, 1.9)] : [0]; } // one or two, then 20 s or more
      if (o.hold != null) list.forEach((b) => { b.t = o.hold * LIFE; }); else list.forEach((b) => { b.t += o.real ?? dt; }); // (by the clock: on a slow phone a burst is over just as soon; hold: tests and pictures keep one moment)
      list = list.filter((b) => b.t < LIFE);
      if (!list.length) { mesh.visible = false; return; }
      let i = 0; list.forEach((b) => { if (i > MAX - 3) return; const age = b.t / LIFE, tag = b.id + b.seed;
        const foot = o.sea + 0.02, top_ = b.y - b.r * 0.15; m.makeScale(b.r * 0.16, top_ - foot, 1).setPosition(b.x, (top_ + foot) / 2, b.z); mesh.setMatrixAt(i, m); k.setXYZ(i, 2, age, tag); i += 1; // the smoke trail first, under the burst
        m.makeScale(b.r * 2, b.r * 2, 1).setPosition(b.x, b.y, b.z); mesh.setMatrixAt(i, m); k.setXYZ(i, 0, age, tag); i += 1;
        { const dx = o.cam.x - b.x, dz = o.cam.z - b.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L; // the streak on the water under the burst, long towards you
          m.makeRotationY(Math.atan2(-ux, -uz)).multiply(rx).scale(sc.set(b.r * 0.55, b.r * 2.2, 1)).setPosition(b.x + ux * b.r * 0.5, o.sea + 0.05, b.z + uz * b.r * 0.5); mesh.setMatrixAt(i, m); k.setXYZ(i, 1, age, tag); i += 1; }
      });
      mesh.count = i; mesh.instanceMatrix.needsUpdate = true; k.needsUpdate = true; mesh.visible = true;
    },
  };
}
