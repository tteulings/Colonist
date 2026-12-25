// w106 New Year's Eve on the 3D boards: now and then one or two bursts of fireworks above the open sea, by preference behind the island at the top of the
// screen, then 20 s or more without any. Two kinds: a peony (rays with a bead at each tip, the tips falling as it fades) and a willow (a ring of sparks
// with drooping trails). By night they glow (added light, a soft glow round the core) and lay a clear streak of light on the water below them; by day
// they are smaller and in deeper colours with a light edge (BURST_DAY in season.js). Never more than one burst a second, no flash and no light over
// the screen. Never while you choose a spot (one that is there fades at once), never when still (reduced motion, calm), never over the land or the
// mist; not part of picking. One draw call: bursts and streaks are instances of one mesh, drawn only while one is there.
import { InstancedMesh, PlaneGeometry, ShaderMaterial, Matrix4, Vector3, Color } from "../vendor/three-board3d.js";

const MAX = 8, LIFE = 2.8, rand = (a, b) => a + Math.random() * (b - a);
const NIGHT = [["#FFD86E", "#FFF0B5"], ["#F49AB0", "#FFE3EA"], ["#9FD8F0", "#E6F7FF"]], DAY = [["#D98A0B", "#F2B630"], ["#D9467A", "#F08AAE"], ["#2F86C8", "#6FB6E6"]]; // as BURST / BURST_DAY in season.js
const VS = `varying vec2 vUv; varying vec3 vK;
void main(){ vUv = position.xy * 2.; vK = instanceColor;
  if (vK.r < .5) { vec4 p = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); p.xy += position.xy * instanceMatrix[0][0]; gl_Position = projectionMatrix * p; }
  else gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }`;
// instanceColor: r 0 burst / 1 its streak on the water, g age (0..1 of its life), b colour (0, 1, 2) + kind (4: willow) + a seed in the fraction
const FS = `varying vec2 vUv; varying vec3 vK; uniform vec3 uC1[3], uC2[3]; uniform float uNight;
float dot_(vec2 p, vec2 c, float r){ return 1. - smoothstep(r * .6, r, length(p - c)); }
void main(){
  float age = vK.g, id = mod(floor(vK.b + .001), 4.), willow = step(3.5, floor(vK.b + .001)), seed = fract(vK.b) * 40.; vec3 c1 = id < .5 ? uC1[0] : id < 1.5 ? uC1[1] : uC1[2], c2 = id < .5 ? uC2[0] : id < 1.5 ? uC2[1] : uC2[2];
  float t = age * ${LIFE.toFixed(1)}, g = 1. - pow(1. - min(t / .55, 1.), 3.), fade = 1. - smoothstep(1.1, ${LIFE.toFixed(1)}, t), a = 0., glow = 0.; vec3 c = c1;
  if (vK.r < .5) {
    vec2 p = vUv / .9; float n = willow > .5 ? 18. : 12., fall = t * t * .045;
    float an = atan(p.y, p.x) + seed, k = an * n / 6.2832, j = floor(k + .5), aj = (j / n) * 6.2832 - seed, r = length(p);
    vec2 dir = vec2(cos(aj), sin(aj));
    float w = .022 + .014 * (1. - uNight), along = dot(p, dir), q = clamp(along / max(g, .01), 0., 1.), drop = fall * q * q; // the further out, the more it falls
    vec2 pq = p + vec2(0., drop); float d = abs(dot(pq, vec2(-dir.y, dir.x))), al = dot(pq, dir);
    float ray, tip;
    if (willow < .5) { ray = (1. - smoothstep(w, w * 2., d)) * smoothstep(g * .28, g * .34, al) * (1. - smoothstep(g * .8, g * .86, al)) * (1. - .6 * smoothstep(.45, 1., age));
      tip = dot_(p, dir * g * .93 - vec2(0., fall), .075) + .8 * dot_(p, vec2(cos(aj + 3.1416 / n), sin(aj + 3.1416 / n)) * g * .6 - vec2(0., fall * .5), .045); }
    else { float trail = (1. - smoothstep(w * .7, w * 1.6, d)) * smoothstep(g * (.55 - .3 * age), g * (.6 - .3 * age), al) * (1. - smoothstep(g * .9, g * .95, al)); ray = trail * (.4 + .6 * q);
      tip = dot_(p, dir * g * .92 - vec2(0., fall * 1.6), .06); }
    a = max(ray, tip); c = mix(c1, c2, tip * .85);
    glow = (exp(-r * r * 7.) * .5 * (1. - age) + exp(-r * r * 2.2) * .12) * (willow > .5 ? .7 : 1.); // the soft glow round the core
    if (uNight > .5) { a = clamp(a * .95 + glow, 0., 1.) * fade; c = mix(c, c2, glow * .6); }
    else { float edge = max((1. - smoothstep(w * 2.2, w * 3.6, d)) * step(g * .26, al) * (1. - smoothstep(g * .84, g * .92, al)) * (1. - willow * .5), dot_(p, dir * g * .93 - vec2(0., fall), .11)); // a light edge: it reads on the light sea
      float core = exp(-r * r * 9.) * .45 * (1. - age); c = a > .02 ? c : vec3(1., .99, .95); a = max(max(a, edge * .7), core) * fade; c = mix(c, vec3(1., .985, .94), core * (1. - max(ray, tip))); }
  } else { // the streak of light on the water: broken ripples, brightest under the burst
    float s = exp(-vUv.x * vUv.x * 7.) * (1. - smoothstep(.15, 1., abs(vUv.y + .1))) * (.55 + .45 * sin(vUv.y * 26. + seed + vUv.x * 3.));
    a = s * mix(.22, .7, uNight) * fade * g; c = mix(c1, c2, .4); }
  gl_FragColor = vec4(c * a, a * (1. - uNight)); // premultiplied: by night added light, by day laid on
}`;

/** makeFireworks(scene, { own, order }) → { mesh, step(dt, o), salvo(), force(n) }
 *  o: { off, busy, night, cam (position), sea (water height), spots: (size) => [{ x, y, z, r }] places free now, the best first } */
export function makeFireworks(scene, { own, order = 8 }) {
  const geo = own(new PlaneGeometry(1, 1)), u = { uC1: { value: [0, 1, 2].map(() => new Color()) }, uC2: { value: [0, 1, 2].map(() => new Color()) }, uNight: { value: 0 } };
  const mat = own(new ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, uniforms: u, vertexShader: VS, fragmentShader: FS }));
  const mesh = new InstancedMesh(geo, mat, MAX); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false; mesh.raycast = () => {}; mesh.setColorAt(0, new Color()); scene.add(mesh);
  const k = mesh.instanceColor, m = new Matrix4(), rx = new Matrix4().makeRotationX(-Math.PI / 2), sc = new Vector3(), q = [];
  let list = [], wait = rand(6, 14), queue = [], night = null, kind = 0;
  const colours = (o) => { if (night === o) return; night = o; (o ? NIGHT : DAY).forEach(([a, b], i) => { u.uC1.value[i].set(a); u.uC2.value[i].set(b); }); u.uNight.value = o ? 1 : 0; };
  const launch = (o) => { const l = o.spots(list); if (!l.length) return false; const s = l[Math.floor(Math.random() * Math.min(l.length, 3))]; kind += 1; list.push({ ...s, t: 0, id: kind % 3, willow: kind % 2, seed: rand(0.05, 0.95) }); return true; };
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
      else if (queue.length) { queue = queue.map((s) => s - dt); while (queue.length && queue[0] <= 0) { queue.shift(); launch(o); } }
      else if (!o.quiet && (wait -= dt) <= 0) { wait = rand(20, 38); queue = Math.random() < 0.4 ? [0, rand(1.2, 1.9)] : [0]; } // one or two, then 20 s or more
      list.forEach((b) => { b.t += dt; }); list = list.filter((b) => b.t < LIFE);
      if (!list.length) { mesh.visible = false; return; }
      let i = 0; list.forEach((b) => { const age = b.t / LIFE, tag = b.id + (b.willow ? 4 : 0) + b.seed;
        m.makeScale(b.r * 2, b.r * 2, 1).setPosition(b.x, b.y, b.z); mesh.setMatrixAt(i, m); k.setXYZ(i, 0, age, tag); i += 1;
        if (i < MAX) { const dx = o.cam.x - b.x, dz = o.cam.z - b.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L; // the streak on the water under the burst, long towards you
          m.makeRotationY(Math.atan2(-ux, -uz)).multiply(rx).scale(sc.set(b.r * 0.55, b.r * 2.2, 1)).setPosition(b.x + ux * b.r * 0.5, o.sea + 0.015, b.z + uz * b.r * 0.5); mesh.setMatrixAt(i, m); k.setXYZ(i, 1, age, tag); i += 1; }
      });
      mesh.count = i; mesh.instanceMatrix.needsUpdate = true; k.needsUpdate = true; mesh.visible = true;
    },
  };
}
