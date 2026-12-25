// w81 3D board: the one lit material of the board. Per triangle a kind (geo.js): seat-coloured parts take the tint of their instance, light trim
// and stone foot fade into the seat colour as you zoom out (uFar 0..1), windows and lamps light up at night (uNight 0..1).
import { MeshLambertMaterial, MeshBasicMaterial, Color } from "../vendor/three-board3d.js";

export const U = () => ({ uFar: { value: 1 }, uNight: { value: 0 }, uGrow: { value: 0.02 }, uT: { value: 0 } });
export function boardMaterial(u, extra = "") {
  const m = new MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFar = u.uFar; s.uniforms.uNight = u.uNight; s.uniforms.uT = u.uT;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float mk; uniform float uFar, uNight, uT; varying float vGlow, vSeat;").replace("#include <color_vertex>", `
      vec3 tn = vec3(1.);
      #ifdef USE_INSTANCING_COLOR
        tn = mix(instanceColor.rgb, sqrt(instanceColor.rgb), uFar * mix(.34, .42, uNight)); // sunlit from afar: dark seat colours stay colours
      #endif
      vec3 cc = color; vGlow = 0.; vSeat = (mk > .5 && mk < 1.5) || mk > 5.5 ? 1. : 0.;
      if (mk > 5.5) cc = min(tn.r, min(tn.g, tn.b)) > .97 ? vec3(.2, .18, .15) : color * tn; // w104 an edge in the seat colour, dark for the white player
      else if (mk > 4.5) cc = mix(color, tn * .62, uFar * .45);
      else if (mk > 3.5) vGlow = 1.;
      else if (mk > 2.5) cc = mix(color, tn * .95, uFar);
      else if (mk > 1.5) { cc = mix(color, tn * .5, uFar * (1. - uNight)); vGlow = .92; }
      else if (mk > .5) cc = color * tn;
      vColor = vec4(cc, 1.);`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${extra}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uNight; varying float vGlow, vSeat;").replace("#include <opaque_fragment>", "outgoingLight += vColor.rgb * vSeat * uNight * .3; outgoingLight = mix(outgoingLight, vec3(1., .74, .27), vGlow * uNight);\n#include <opaque_fragment>");
  };
  return m;
}
/** The light line round pieces: drawn before them without writing depth, so only what sticks out round the whole group stays in sight. */
export function outlineMaterial(u) {
  const m = new MeshBasicMaterial({ color: new Color("#FBF6EA"), depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGrow = u.uGrow;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 out_; uniform float uGrow;").replace("#include <project_vertex>", `
      vec4 mvPosition = vec4(transformed, 1.); vec3 grow = out_;
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition; grow = normalize(mat3(instanceMatrix) * grow + vec3(0., 1e-5, 0.));
      #endif
      mvPosition.xyz += grow * uGrow; mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}
