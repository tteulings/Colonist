// w105 Now and then a little cloud over the 3D boards: one small soft cloud, sometimes two, drifting slowly across with its soft shadow on land and sea,
// then a minute or more without any. By preference it passes over the sea and the rim; over land it is thin, and numbers and signs lie above it (their
// render order is higher and it writes no depth). While you choose a spot no new one comes and one that is there fades away. Never part of picking.
// Not on the Mist map, not when still (reduced motion, calm) or on the lighter level. One draw call: the shadows and the clouds are instances of one mesh.
import { InstancedMesh, PlaneGeometry, ShaderMaterial, Matrix4, Vector3, Color } from "../vendor/three-board3d.js";
import { isLand } from "./terrain.js";

const MAX = 4, UP = 1.5, SPEED = 0.13, rand = (a, b) => a + Math.random() * (b - a);
const VS = `varying vec2 vUv; varying vec4 vK; varying vec2 vW;
void main(){ vUv = uv * 2. - 1.; vK = vec4(instanceColor, 0.); vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`;
// instanceColor: r 0 shadow / 1 cloud, g opacity, b seed; uSnow: a few flakes under a Christmas cloud
const FS = `varying vec2 vUv; varying vec4 vK; varying vec2 vW; uniform float uNight, uR, uT, uSnow;
float lobe(vec2 p, vec2 c, float r){ vec2 d = (p - c) / r; return exp(-dot(d, d) * 2.2); }
void main(){
  float s = vK.z * 50., f = lobe(vUv, vec2(0.), .55) + lobe(vUv, vec2(-.42 + .1 * sin(s * 3.1), .08 * cos(s * 2.)), .38) + lobe(vUv, vec2(.4, -.04 + .1 * sin(s * 5.3)), .36)
    + lobe(vUv, vec2(.12 * cos(s * 7.), .3), .3) + .7 * lobe(vUv, vec2(-.15 + .1 * sin(s * 11.), -.3), .28);
  float land = mix(.42, 1., smoothstep(uR - .4, uR + .7, length(vW))); // thin over the island, fuller over the sea
  float a;
  vec3 c;
  if (vK.x < .5) { a = smoothstep(.3, 1.2, f) * .2 * (1. - .3 * uNight); c = vec3(.06, .16, .17); }
  else { a = smoothstep(.42, 1.05, f) * mix(.78, .45, uNight); c = mix(vec3(.8, .85, .9), vec3(1.), smoothstep(.6, 1.7, f + vUv.y * .4)) * mix(1., .52, uNight) * mix(vec3(1.), vec3(.86, .92, 1.08), uNight); }
  gl_FragColor = vec4(c, a * land * vK.y);
  if (uSnow > .5 && vK.x < .5) { vec2 g = vUv * 9. + vec2(0., uT * .7); vec2 id = floor(g); vec2 q = fract(g) - .5 - .25 * vec2(sin(id.y * 7.1 + id.x), cos(id.x * 3.3)); float k = step(.7, fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5));
    gl_FragColor = mix(gl_FragColor, vec4(1.), k * (1. - smoothstep(.04, .09, length(q))) * smoothstep(.2, .9, f) * vK.y * .8); }
}`;

/** makeCloud(scene, { own, top, order }) → { board(B), step(dt, o), mesh }. o: { off, busy, night, sun: Vector3 (towards the sun), snow, t } */
export function makeCloud(scene, { own, top, order = 9 }) {
  const geo = own(new PlaneGeometry(1, 1)); geo.rotateX(-Math.PI / 2);
  const u = { uNight: { value: 0 }, uR: { value: 3 }, uT: { value: 0 }, uSnow: { value: 0 } };
  const mat = own(new ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: u, vertexShader: VS, fragmentShader: FS }));
  const mesh = new InstancedMesh(geo, mat, MAX); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false; mesh.raycast = () => {}; mesh.setColorAt(0, new Color()); scene.add(mesh); const k = mesh.instanceColor;
  let R = 3, list = [], wait = rand(35, 70), fade = 1, forced = null;
  const m = new Matrix4(), off = new Vector3();
  function begin(f) {
    const ang = f?.ang ?? rand(0, Math.PI * 2), rim = f ? f.d : Math.random() < 0.72 ? rand(0.9, 1.3) : rand(0.15, 0.6), d = rim * (R + 0.4) * (Math.random() < 0.5 && !f ? -1 : 1);
    const dir = [Math.cos(ang), Math.sin(ang)], n = [-dir[1], dir[0]], L = Math.sqrt(Math.max(1, (R + 4.5) ** 2 - d * d)), two = f ? f.two : Math.random() < 0.35;
    const one = (lag, side, size) => ({ x0: n[0] * (d + side) - dir[0] * L, z0: n[1] * (d + side) - dir[1] * L, dir, L, s: -lag + (f ? f.at * 2 * L : 0), size, seed: rand(0, 1), stretch: rand(1.3, 1.7) });
    list = [one(0, 0, rand(1.5, 2)), ...(two ? [one(rand(1.2, 2.2), rand(-0.9, 0.9), rand(1, 1.4))] : [])]; fade = 1;
  }
  return {
    mesh,
    board(B) { const l = B.hexes.filter(isLand); R = Math.max(2, ...l.map((h) => Math.hypot(h.x, h.z) + 0.85)); u.uR.value = R; list = []; wait = rand(35, 70); },
    /** __colonistCloud (tests, pictures): { at: 0..1 along the way, d: how far out (1 = the coast), ang, two } starts one at once */
    force(f) { forced = f; },
    step(dt, o) {
      if (o.off) { list = []; mesh.visible = false; return; }
      if (forced) { begin(forced); forced = null; }
      if (!list.length) { mesh.visible = false; if (o.busy || o.quiet) return; if ((wait -= dt) > 0) return; wait = rand(65, 120); begin(); }
      if (o.busy) fade = Math.max(0, fade - dt / 1.2); // while you choose a spot it fades away
      list.forEach((c) => { c.s += dt * SPEED; }); list = fade > 0 ? list.filter((c) => c.s < 2 * c.L + 1) : [];
      if (!list.length) { mesh.visible = false; return; }
      u.uNight.value = o.night ? 1 : 0; u.uT.value = o.t || 0; u.uSnow.value = o.snow ? 1 : 0; off.copy(o.sun).multiplyScalar(-UP / Math.max(0.3, o.sun.y)); off.y = 0;
      let i = 0; list.forEach((c) => {
        const s = Math.max(0, c.s), x = c.x0 + c.dir[0] * s, z = c.z0 + c.dir[1] * s, ends = Math.min(1, s / 1.5, (2 * c.L - s) / 1.5), a = Math.max(0, ends) * fade * (c.s < 0 ? 0 : 1), ang = Math.atan2(-c.dir[1], c.dir[0]);
        [[0, off.x, top + 0.03, off.z], [1, 0, top + UP, 0]].forEach(([kind, dx, y, dz]) => {
          m.makeRotationY(ang).scale(new Vector3(c.size * c.stretch, 1, c.size)).setPosition(x + dx, y, z + dz); mesh.setMatrixAt(i, m); k.setXYZ(i, kind, a, c.seed); i += 1;
        });
      });
      mesh.count = i; mesh.instanceMatrix.needsUpdate = true; k.needsUpdate = true; mesh.visible = true;
    },
  };
}
