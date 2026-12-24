// w81 3D board: the sea. One disc coloured by the distance to the coast (a small field made here), with bands, foam and glints that drift.
import { DataTexture, RedFormat, HalfFloatType, LinearFilter, DataUtils, MeshLambertMaterial, CircleGeometry, Mesh } from "../vendor/three-board3d.js";
import { inHexN, S3, clamp } from "./terrain.js";
/** The surf, shared by the sea and the sand. d: distance to the coast (the water meets the sand at SHORE). Lines of foam travel to the coast one behind the other;
 *  each runs up the sand, slows down, and slides back while the sand it reached dries. */
const SURF = `
      uniform sampler2D uDist; uniform float uT, uR;
      const float SHORE = .326, GAP = .46, EVERY = 3.1;
      float hash1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float nois(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash1(i), hash1(i + vec2(1., 0.)), f.x), mix(hash1(i + vec2(0., 1.)), hash1(i + vec2(1., 1.)), f.x), f.y); }
      float coast(vec2 p){ return texture2D(uDist, p / (2. * uR) + .5).r; }
      float beat(vec2 p){ return uT / EVERY + nois(p * .55) * 1.6; } // not the whole coast at once
      vec2 swash(vec2 p){ float q = fract(beat(p) + SHORE / GAP), up = (.07 + .1 * nois(p * 1.7 + 9.)); return vec2(SHORE - up * sin(3.1416 * pow(min(q / .8, 1.), .62)), q); }`;
/** Where the open sea may have crests, in px from the bottom of a picture H high: under the buttons at the top, above the bars at the bottom. A button in the
 *  lower half says nothing about the top; it lifts the bottom only when it stands low, or a column of buttons would take the sea away. */
export function openBand(q, H) {
  const keep = q.keep || [], high = keep.filter((k) => k[1] + k[3] < H), low = keep.filter((k) => k[1] + k[3] >= H && k[1] > H * 0.85);
  return [Math.max(q.under ?? q.bottom, ...low.map((k) => H - k[1])), H - Math.max(q.top, ...high.map((k) => k[3]))];
}
export function makeSea() {
  const N = 192, field = new Uint16Array(N * N), dist = new DataTexture(field, N, N, RedFormat, HalfFloatType), u = { uDist: { value: dist }, uT: { value: 0 }, uR: { value: 9 }, uDark: { value: 1 }, uFree: { value: [-1e5, 1e5] }, uMoon: { value: [0, 0, 0] } }; dist.minFilter = dist.magFilter = LinearFilter;
  const mat = new MeshLambertMaterial({ color: "#fff" });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position.xz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec2 vW; uniform float uDark; uniform vec2 uFree; uniform vec3 uMoon; ${SURF}
      vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }`).replace("#include <color_fragment>", `
      float d = coast(vW);
      float a = vW.x * 1.9 + vW.y * 1.3, a2 = vW.y * 2.3 - vW.x * 1.1, w = sin(a * 2.3 + uT * .5) * .025 + sin(a2 * 3.1 - uT * .33) * .018, lap = sin(uT * .8 + a * .5) * .035;
      vec3 deep = lin(vec3(.169,.549,.596)), sea = lin(vec3(.235,.663,.690)), mid = lin(vec3(.416,.796,.765)), shal = lin(vec3(.651,.894,.839));
      vec3 c = mix(sea, deep, smoothstep(1.6, 5.5, d));
      c = mix(c, mix(sea, mid, .55), 1. - smoothstep(.98, 1.0, d + w * 1.6));
      c = mix(c, mid, 1. - smoothstep(.68, .70, d + w));
      c = mix(c, shal, 1. - smoothstep(.45, .47, d + w + lap * .6));
      // the swell: broad slow backs on open water, light on the crest
      if (d > .75) { float open_ = smoothstep(.75, 1.7, d), ph = dot(vW, vec2(.95, 1.9)) + (nois(vW * vec2(.42, .3) + 3.) - .5) * 4.2 + uT * 1.05, s1 = sin(ph), sw = s1 * .85 + .15 * sin(vW.x * -2.6 + vW.y * 1.7 + uT * .8);
      float len = smoothstep(.2, .62, nois(vW * vec2(.8, .5) + vec2(uT * .05, 7.))); // a back is long, but it ends somewhere
      c *= 1. + sw * .07 * open_; c = mix(c, mid, pow(max(s1, 0.), 5.) * (.34 + .4 * (1. - uDark)) * len * open_); }
      // foam lines rolling in: sharp in front, a thinning trail behind, broken up along the coast
      float F = 0.;
      if (d < 1.6) { float x = d / GAP + beat(vW) + w * 1.4, id0 = floor(x), fr = fract(x), n1 = nois(vW * 2.1 + id0 * 7.3), trail = exp(-fr * 6.5) + smoothstep(.93, 1., fr);
      float near_ = 1. - smoothstep(.5, 1.32, d + (n1 - .5) * .35), body = smoothstep(.22, .5, n1 + near_ * .35);
      F = clamp(trail * near_ * body, 0., 1.) * .82;
      F = max(F, (1. - smoothstep(.0, .02, abs(d + lap * .4 - SHORE - .012))) * .5); }
      // a few soft crests on open water; none under the buttons and bars (uFree: the free part of the picture, from the bottom, in pixels)
      float open2 = smoothstep(uFree.x, uFree.x + 40., gl_FragCoord.y) * (1. - smoothstep(uFree.y - 40., uFree.y, gl_FragCoord.y));
      if (d > 1.25 && open2 > 0.) { vec2 dr = vW + vec2(.105, .2) * uT, g = vec2(dr.x * 1.1 + sin(dr.y * 1.7) * .3, dr.y * 2.3), id = floor(g); float rnd = hash1(id); // the crests drift with the swell
      vec2 q = fract(g) - .5; float arc = abs(q.y + q.x * q.x * 1.6 - .08 * sin(uT * .7 + rnd * 6.)); float on = step(.95, rnd) * smoothstep(-.1, .9, sin(uT * .5 + rnd * 400.));
      F = max(F, (1. - smoothstep(.0, .1, arc)) * smoothstep(.4, .1, abs(q.x)) * on * smoothstep(1.25, 1.6, d) * open2 * .34); }
      diffuseColor.rgb = mix(c * uDark, vec3(.94, .99, .97) * mix(vec3(.52, .67, .71), vec3(1.), (uDark - .4) / .6), F);`).replace("#include <emissivemap_fragment>", `
      // the moon: its mirror image in the open sea (uMoon: where it is seen, in pixels, and its size there; 0 by day), with a short path of light toward you
      if (uMoon.z > 0.) { vec2 m = (gl_FragCoord.xy - uMoon.xy) / uMoon.z; m.y = -m.y; // from the middle of the moon, in moon widths
      if (abs(m.x) < 3. && m.y > -3. && m.y < 6.4) {
      float r2 = length(m), px = 1. / uMoon.z, deepw = smoothstep(.75, 1.15, d), disc = (1. - smoothstep(1. - px, 1. + px, r2)) * deepw, halo = pow(max(0., 1. - r2 / 2.7), 1.7) * .11;
      vec3 face = mix(lin(vec3(.76, .79, .74)), lin(vec3(.63, .67, .62)), clamp(.45 + dot(m, vec2(.35, .4)), 0., 1.)); // round: lighter at its upper left, with soft seas
      face *= 1. - .13 * (1. - smoothstep(.1, .42, length(m - vec2(-.3, -.08)))) - .15 * (1. - smoothstep(.1, .36, length(m - vec2(.28, .2)))) - .1 * (1. - smoothstep(.08, .3, length(m - vec2(-.05, .55))));
      float row = (m.y - 1.18) / .44, k = floor(row), h1 = hash1(vec2(k, 3.7)), h2 = hash1(vec2(k, 9.1)), glint = 0.; // loose glints below it, each with its own place, width and time
      if (k >= 0. && k < 11.) for (int i = 0; i < 2; i += 1) { float e = float(i), q1 = hash1(vec2(k + e * 17., 5.3)), q2 = hash1(vec2(k + e * 31., 1.9)); if (i == 1 && h2 < .42) break;
        float x0 = (i == 0 ? h1 - .62 : h1 + .12) * (.55 + .06 * k) + sin(uT * .35 + q1 * 6.3) * .05, y0 = .5 + (q2 - .5) * .5, wx = .2 + .2 * q1, sh = .5 + .5 * sin(uT * .8 + q2 * 6.3);
        glint += (1. - smoothstep(wx * .3, wx, abs(m.x - x0))) * (1. - smoothstep(.04, .24, abs(row - k - y0))) * (.55 + .45 * sh); }
      glint *= .3 * pow(1. - clamp(row / 11., 0., 1.), 1.2);
      diffuseColor.rgb *= 1. - disc; totalEmissiveRadiance += face * disc + (vec3(.26, .62, .56) * halo * (1. - disc) + vec3(.56, .70, .64) * glint) * deepw; } }`);
  };
  const geo = new CircleGeometry(70, 48); geo.rotateX(-Math.PI / 2); const mesh = new Mesh(geo, mat); mesh.position.y = -0.02; mesh.receiveShadow = true;
  const coast = (land, x, z) => { let d = 9; for (const h of land) { const dx = x - h.x, dz = z - h.z, q = Math.hypot(dx, dz) - 1; if (q * 0.9 >= d) continue; d = Math.min(d, Math.max((inHexN(dx, dz) - 1) * (S3 / 2), q * 0.9)); } return d; };
  /** The sand under the surf: wet as far as the last wave came, a film of water and a rim of foam that run up and slide back. */
  const onSand = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP; ${SURF}`).replace("#include <color_fragment>", `#include <color_fragment>
      if (vP.y < .1) { float d = coast(vP.xz); if (d > .1) {
        vec2 e = swash(vP.xz); float top = SHORE - (.07 + .1 * nois(vP.xz * 1.7 + 9.)), rim = e.x + (nois(vP.xz * 9.) - .5) * .02;
        diffuseColor.rgb *= 1. - .3 * smoothstep(top - .012, top + .012, d) * (1. - .45 * e.y);
        float under = smoothstep(rim, rim + .012, d); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.38, .77, .67), under * .62 * (1. - .5 * e.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .99, .97), under * (1. - smoothstep(.012, .05, d - rim)) * (1. - e.y * .85)); } }`);
  };
  return { mesh, u, onSand, set(land, R) { u.uR.value = R; for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) field[j * N + i] = DataUtils.toHalfFloat(clamp(coast(land, (i / (N - 1) * 2 - 1) * R, (j / (N - 1) * 2 - 1) * R), -1, 6)); dist.needsUpdate = true; }, dispose() { geo.dispose(); mat.dispose(); dist.dispose(); } };
}
