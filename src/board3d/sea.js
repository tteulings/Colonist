// w81 3D board: the sea. One disc coloured by the distance to the coast (a small field made here), with bands, foam and glints that drift.
import { DataTexture, RedFormat, HalfFloatType, LinearFilter, DataUtils, MeshLambertMaterial, CircleGeometry, Mesh } from "../vendor/three-board3d.js";
import { inHexN, S3, clamp } from "./terrain.js";
export function makeSea() {
  const N = 192, field = new Uint16Array(N * N), dist = new DataTexture(field, N, N, RedFormat, HalfFloatType), u = { uDist: { value: dist }, uT: { value: 0 }, uR: { value: 9 }, uDark: { value: 1 } }; dist.minFilter = dist.magFilter = LinearFilter;
  const mat = new MeshLambertMaterial({ color: "#fff" });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position.xz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec2 vW; uniform sampler2D uDist; uniform float uT, uR, uDark;
      vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }`).replace("#include <color_fragment>", `
      float d = texture2D(uDist, vW / (2. * uR) + .5).r;
      float a = vW.x * 1.9 + vW.y * 1.3, a2 = vW.y * 2.3 - vW.x * 1.1, w = sin(a * 2.3 + uT * .5) * .025 + sin(a2 * 3.1 - uT * .33) * .018, lap = sin(uT * .8 + a * .5) * .035;
      vec3 deep = lin(vec3(.169,.549,.596)), sea = lin(vec3(.235,.663,.690)), mid = lin(vec3(.416,.796,.765)), shal = lin(vec3(.651,.894,.839));
      vec3 c = mix(sea, deep, smoothstep(1.6, 5.5, d));
      c = mix(c, mix(sea, mid, .55), 1. - smoothstep(.98, 1.0, d + w * 1.6));
      c = mix(c, mid, 1. - smoothstep(.68, .70, d + w));
      c = mix(c, shal, 1. - smoothstep(.45, .47, d + w + lap * .6));
      float f = d + w * .7 + lap; c = mix(c, vec3(.93, .98, .95), (1. - smoothstep(.0, .022, abs(f - .335))) * .85);
      float sw = sin(vW.x * 1.3 + vW.y * 2.1 + uT * .6) * .5 + sin(vW.x * -2.2 + vW.y * 1.2 - uT * .45) * .5; c *= 1. + sw * .035;
      vec2 g = vec2(vW.x * 1.1 + sin(vW.y * 1.7) * .3, vW.y * 2.3), id = floor(g); float rnd = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5);
      vec2 q = fract(g) - .5; float arc = abs(q.y + q.x * q.x * 1.6 - .08 * sin(uT * .7 + rnd * 6.)); float on = step(.8, rnd) * smoothstep(.0, .6, sin(uT * .5 + rnd * 40.) + .35);
      c = mix(c, vec3(.85, .97, .95), (1. - smoothstep(.02, .055, arc)) * smoothstep(.36, .2, abs(q.x)) * on * smoothstep(1.0, 1.3, d) * .4);
      diffuseColor.rgb = c * uDark;`);
  };
  const geo = new CircleGeometry(70, 48); geo.rotateX(-Math.PI / 2); const mesh = new Mesh(geo, mat); mesh.position.y = -0.02; mesh.receiveShadow = true;
  const coast = (land, x, z) => { let d = 9; for (const h of land) { const dx = x - h.x, dz = z - h.z, q = Math.hypot(dx, dz) - 1; if (q * 0.9 >= d) continue; d = Math.min(d, Math.max((inHexN(dx, dz) - 1) * (S3 / 2), q * 0.9)); } return d; };
  return { mesh, u, set(land, R) { u.uR.value = R; for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) field[j * N + i] = DataUtils.toHalfFloat(clamp(coast(land, (i / (N - 1) * 2 - 1) * R, (j / (N - 1) * 2 - 1) * R), -1, 6)); dist.needsUpdate = true; }, dispose() { geo.dispose(); mat.dispose(); dist.dispose(); } };
}
