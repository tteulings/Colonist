// w106 New Year's Eve on the 3D boards: now and then one or two small bursts of fireworks above the open sea and behind the island, then 20 s or more
// without any. By night they glow (added light) with a soft streak on the water; by day they are smaller and in deeper colours (BURST_DAY in
// season.js). Never more than one burst a second, no flash and no light over the screen. Never while you choose a spot (one that is there fades
// quickly), never when still (reduced motion, calm), never over the land or the mist; not part of picking. One draw call: bursts and streaks are
// instances of one mesh, drawn only while one is there.
import { InstancedMesh, PlaneGeometry, ShaderMaterial, Matrix4, Vector3, Color } from "../vendor/three-board3d.js";

const MAX = 8, LIFE = 2.4, rand = (a, b) => a + Math.random() * (b - a);
const NIGHT = [["#FFD86E", "#FFF0B5"], ["#F49AB0", "#FFE3EA"], ["#9FD8F0", "#E6F7FF"]], DAY = [["#D98A0B", "#F2B630"], ["#D9467A", "#F08AAE"], ["#2F86C8", "#6FB6E6"]]; // as BURST / BURST_DAY in season.js
const VS = `varying vec2 vUv; varying vec3 vK;
void main(){ vUv = position.xy * 2.; vK = instanceColor;
  if (vK.r < .5) { vec4 p = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); p.xy += position.xy * instanceMatrix[0][0]; gl_Position = projectionMatrix * p; }
  else { gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); } }`;
// instanceColor: r 0 burst / 1 its streak on the water, g age (0..1 of its life), b colour (0, 1, 2) + a seed in the fraction
const FS = `varying vec2 vUv; varying vec3 vK; uniform vec3 uC1[3], uC2[3]; uniform float uNight;
void main(){
  float age = vK.g, id = floor(vK.b + .001), seed = fract(vK.b) * 40.; vec3 c1 = id < .5 ? uC1[0] : id < 1.5 ? uC1[1] : uC1[2], c2 = id < .5 ? uC2[0] : id < 1.5 ? uC2[1] : uC2[2];
  float t = age * ${LIFE.toFixed(1)}, g = 1. - pow(1. - min(t / .5, 1.), 3.), fade = 1. - smoothstep(.9, ${LIFE.toFixed(1)}, t), a, add = uNight; vec3 c;
  if (vK.r < .5) {
    vec2 p = vUv; p.y += t * t * .035; float r = length(p), n = 13. - mod(id, 2.) * 2., an = atan(p.y, p.x) + seed, k = an * n / 6.2832, j = floor(k + .5), d = abs(k - j) * 6.2832 / n * r;
    float w = .022 + .012 * (1. - uNight), ray = (1. - smoothstep(w, w * 2., d)) * smoothstep(g * (.3 + .12 * mod(j, 2.)), g * (.3 + .12 * mod(j, 2.)) + .05, r) * (1. - smoothstep(g * .82, g * .88, r)) * (1. - .55 * smoothstep(.5, 1., age));
    vec2 b = vec2(cos((j / n) * 6.2832 - seed), sin((j / n) * 6.2832 - seed)) * g * .95, b2 = vec2(cos(((j + .5) / n) * 6.2832 - seed), sin(((j + .5) / n) * 6.2832 - seed)) * g * .62;
    float bead = 1. - smoothstep(.05, .075, length(p - b)), spark = 1. - smoothstep(.028, .045, length(p - b2)), halo = exp(-pow(length(p - b) / .12, 2.)) * .35 * uNight + exp(-r * r * 9.) * .25 * uNight * (1. - age);
    a = max(max(ray, bead), spark); c = mix(c1, c2, max(bead, spark) * .8);
    a = clamp(a + halo, 0., 1.) * fade * (uNight > .5 ? .9 : 1.);
    if (uNight < .5) { float edge = max(max((1. - smoothstep(w * 2.2, w * 3.4, d)) * step(g * .3, r) * (1. - smoothstep(g * .85, g * .92, r)), 1. - smoothstep(.08, .11, length(p - b))), 1. - smoothstep(.04, .065, length(p - b2))); // a light edge: it reads on the light sea
      c = mix(vec3(1., .99, .955), c, a > .01 ? clamp(a * 1.4, 0., 1.) : 0.); a = max(a, edge * .7 * fade); }
  } else { float s = exp(-vUv.x * vUv.x * 10.) * (1. - smoothstep(.2, 1., abs(vUv.y))) * (.6 + .4 * sin(vUv.y * 22. + seed)); a = s * .32 * fade * uNight * g; c = c1; }
  gl_FragColor = vec4(c * a, a * (1. - add)); // premultiplied: by night added light, by day laid on
}`;

/** makeFireworks(scene, { own, order }) → { mesh, board(R), step(dt, o), salvo() }
 *  o: { off, busy, night, spots: () => [{ x, y, z, r }] places free now (open sea, behind the island, on the screen, off signs and buttons), sea: water height } */
export function makeFireworks(scene, { own, order = 8 }) {
  const geo = own(new PlaneGeometry(1, 1)), u = { uC1: { value: [0, 1, 2].map(() => new Color()) }, uC2: { value: [0, 1, 2].map(() => new Color()) }, uNight: { value: 0 } };
  const mat = own(new ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, uniforms: u, vertexShader: VS, fragmentShader: FS }));
  const mesh = new InstancedMesh(geo, mat, MAX); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false; mesh.raycast = () => {}; mesh.setColorAt(0, new Color()); scene.add(mesh);
  const k = mesh.instanceColor, m = new Matrix4(), up = new Vector3(), q = [];
  let list = [], wait = rand(6, 14), queue = [], night = null, kind = 0;
  const colours = (o) => { if (night === o) return; night = o; (o ? NIGHT : DAY).forEach(([a, b], i) => { u.uC1.value[i].set(a); u.uC2.value[i].set(b); }); u.uNight.value = o ? 1 : 0; };
  const launch = (o) => { const l = o.spots().filter((s) => list.every((b) => Math.hypot(b.x - s.x, b.z - s.z) > 1.4)); if (!l.length) return; const s = l[Math.floor(Math.random() * Math.min(l.length, 4))]; list.push({ ...s, t: 0, id: kind++ % 3, seed: rand(0.05, 0.95) }); };
  return {
    mesh,
    salvo() { if (queue.length || list.length > 2) return; queue = [0, 1.1, 2.2, 3.3]; },
    /** __colonistFireworks (tests, pictures): launch now, n bursts at once (spread by age) */
    force(n = 2) { q.push(n); },
    step(dt, o) {
      colours(!!o.night);
      if (o.off) { list = []; queue = []; mesh.visible = false; return; }
      while (q.length) { const n = q.shift(); for (let i = 0; i < n; i += 1) { launch(o); if (list.length) list[list.length - 1].t = 0.75 - i * 0.12; } }
      if (o.busy) { queue = []; list.forEach((b) => { b.t = Math.max(b.t, LIFE - 0.5); }); } // while you choose a spot: what is there fades at once, nothing new
      else if (queue.length) { queue = queue.map((s) => s - dt); while (queue.length && queue[0] <= 0) { queue.shift(); launch(o); } }
      else if (!o.quiet && (wait -= dt) <= 0) { wait = rand(20, 38); queue = Math.random() < 0.4 ? [0, rand(1.2, 1.9)] : [0]; } // one or two, then 20 s or more
      list.forEach((b) => { b.t += dt; }); list = list.filter((b) => b.t < LIFE);
      if (!list.length) { mesh.visible = false; return; }
      let i = 0; list.forEach((b) => { const age = b.t / LIFE;
        m.makeScale(b.r * 2, b.r * 2, 1).setPosition(b.x, b.y, b.z); mesh.setMatrixAt(i, m); k.setXYZ(i, 0, age, b.id + b.seed); i += 1;
        if (o.night && i < MAX) { const dx = o.cam.x - b.x, dz = o.cam.z - b.z, L = Math.hypot(dx, dz) || 1; up.set(dx / L, 0, dz / L); // a streak on the water from under the burst towards you
          m.makeRotationY(Math.atan2(-up.x, -up.z)); m.multiply(new Matrix4().makeRotationX(-Math.PI / 2)).scale(new Vector3(b.r * 0.7, b.r * 2.6, 1)).setPosition(b.x + up.x * b.r * 1.2, o.sea + 0.012, b.z + up.z * b.r * 1.2); mesh.setMatrixAt(i, m); k.setXYZ(i, 1, age, b.id + b.seed); i += 1; }
      });
      mesh.count = i; mesh.instanceMatrix.needsUpdate = true; k.needsUpdate = true; mesh.visible = true;
    },
  };
}
