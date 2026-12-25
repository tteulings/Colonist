// w83 mockup: the six present characters (src/themes/portraits.js) as small 3D busts, in two styles. a: faceted like the 3D board; b: round and soft.
// Same parts and colours in both; what differs is the number of facets, the smoothing and the proportions. The clothes are the player's colour.
import { M } from "../../src/board3d/geo.js";
import { BufferGeometry, Float32BufferAttribute, Color, Vector3, Matrix4, BoxGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, LatheGeometry, TorusGeometry, Vector2, Shape, ExtrudeGeometry } from "../../src/vendor/three-board3d.js";
export const PEOPLE = ["rosa", "blaauw", "geelen", "groenewoud", "dewit", "pimpel"];
export const SEAT_OF = { rosa: "red", blaauw: "blue", geelen: "orange", groenewoud: "green", dewit: "ivory", pimpel: "purple" };
const SKIN = { rosa: "#F6D3BA", blaauw: "#B0744F", geelen: "#F2C2A2", groenewoud: "#8A5A3B", dewit: "#E2AF86", pimpel: "#F2D6BB" };
const mix = (a, b, t) => new Color(a).lerp(new Color(b), t);
export function person(id, style, seat) {
  const B = style === "b", p = [], n = [], c = [], rp = [], v = new Vector3(), A = new Vector3(), Q = new Vector3(), R = new Vector3();
  let rim = true; const fine = (f) => { rim = false; f(); rim = true; }; // fine parts of the face get no outline of their own
  const put = (geo, m, color, flat = !B) => {
    const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position, no = g.attributes.normal, k = new Color(color), inv = new Matrix4().copy(m).invert().transpose();
    for (let i = 0; i < a.count; i += 3) {
      const T = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(a, i + j).applyMatrix4(m)); A.subVectors(T[1], T[0]); Q.subVectors(T[2], T[0]); R.crossVectors(A, Q); if (R.lengthSq() < 1e-14) continue; R.normalize();
      T.forEach((q, j) => { p.push(q.x, q.y, q.z); if (rim) rp.push(q.x, q.y, q.z); if (flat) n.push(R.x, R.y, R.z); else { v.fromBufferAttribute(no, i + j).transformDirection(inv); n.push(v.x, v.y, v.z); } c.push(k.r, k.g, k.b); });
    }
  };
  const ball = (x, y, z, r, color, s = [1, 1, 1], rot = 0, d = B ? 4 : 1) => put(new IcosahedronGeometry(r, d), head.clone().multiply(M(x, y, z, rot, s)), color);
  const N = B ? 30 : 9, sk = SKIN[id], sk2 = mix(sk, "#6A2E1A", 0.28), INK = "#2A1F1B", C = seat, dark = mix(seat, "#000000", 0.22), pale = mix(seat, "#FFFFFF", 0.3);
  // the bust turns to the viewer (the camera is the same as for the icons), the head a little up
  const turn = M(0, 0, 0, 0.3), k = B ? 1.14 : 1, body = turn.clone().multiply(B ? M(0, 0.06, 0, 0, [0.86, 0.8, 0.92]) : M()), head = turn.clone().multiply(M(0, B ? 1.0 : 1.05, 0, [-0.2, 0, 0], k)); // head parts: (0,0,0) is the middle of the head
  const onBody = (geo, m, color, flat) => put(geo, body.clone().multiply(m), color, flat), onHead = (geo, m, color, flat) => put(geo, head.clone().multiply(m), color, flat);
  // shoulders and neck
  const prof = B ? [[0.001, 0], [0.7, 0], [0.76, 0.06], [0.77, 0.16], [0.74, 0.28], [0.66, 0.39], [0.53, 0.47], [0.36, 0.52], [0.2, 0.55], [0.001, 0.56]] : [[0.001, 0], [0.72, 0], [0.78, 0.12], [0.66, 0.38], [0.36, 0.51], [0.001, 0.55]];
  onBody(new LatheGeometry(prof.map(([x, y]) => new Vector2(x, y)), N), M(0, 0, 0, 0.2, [1, 1, 0.66]), C); onBody(new CylinderGeometry(0.17, 0.2, 0.3, B ? 20 : 8), M(0, 0.58, 0), sk2);
  // head, ears, face
  ball(0, 0, 0, 0.5, sk, B ? [1, 1, 0.94] : [0.92, 1.05, 0.9]);
  const e = B ? 0.18 : 0.175, ez = B ? 0.43 : 0.405, er = B ? 0.09 : 0.08, ey = B ? -0.02 : 0.03;
  rim = false; [-1, 1].forEach((s) => { ball(s * e, ey, ez, er, INK, [0.85, 1.18, 0.6], 0, B ? 3 : 1); ball(s * e - 0.022, ey + 0.035, ez + er * 0.52, 0.028, "#FFFFFF", [1, 1, 0.6], 0, 1); if (id !== "blaauw" && id !== "rosa") { rim = true; ball(s * (B ? 0.49 : 0.45), -0.02, 0, 0.09, sk, [0.6, 1, 0.8]); rim = false; } });
  const brow = { rosa: "#7A2816", blaauw: "#1A1216", geelen: "#B9B2A6", groenewoud: "#1E1917", dewit: "#B0A896", pimpel: "#5E4A3A" }[id];
  [-1, 1].forEach((s) => onHead(new TorusGeometry(0.105, 0.02, 6, 12, 1.7), M(s * (e + 0.015), ey + 0.085, ez + 0.005, [-0.18, s * 0.35, (Math.PI - 1.7) / 2 - s * 0.1]), brow)); // w84 raised, even arches: a friendly look
  ball(0, B ? -0.1 : -0.07, B ? 0.475 : 0.46, B ? 0.05 : 0.066, mix(sk, "#C0603A", 0.22), B ? [1, 0.9, 0.9] : [0.75, 1.15, 0.9]);
  if (B) [-1, 1].forEach((s) => ball(s * 0.27, -0.13, 0.375, 0.07, mix(sk, "#E8606A", 0.4), [1, 0.7, 0.35], [0, s * 0.6, 0]));
  const smile = (col, w = 0.026, y = -0.125, z = 0.425, r = 0.15) => onHead(new TorusGeometry(r, w, B ? 8 : 5, B ? 18 : 6, 2.3), M(0, y, z, [0.25, 0, Math.PI + (Math.PI - 2.3) / 2]), col);
  if (id !== "geelen" && id !== "groenewoud") smile(id === "rosa" ? "#C2303A" : id === "blaauw" ? "#7E2636" : id === "groenewoud" ? "#5A2A20" : "#8A3A30", id === "rosa" || id === "blaauw" ? 0.03 : 0.024);
  rim = true;
  // hair, hats and clothes per person: a cap of hair is a ball a little behind and above the head, so the face stays free
  const cap = (col, r = 0.535, y = 0.13, z = -0.12, s = [1, 1, 1]) => ball(0, y, z, r, col, s);
  if (id === "rosa") {
    const h = "#C24B2C", h2 = "#A53C22"; cap(h, 0.56, 0.12, -0.13, [1, 1, 0.95]); ball(0, -0.32, -0.26, 0.46, h2, [1.15, 1.15, 0.7]);
    [-1, 1].forEach((s) => { ball(s * 0.45, -0.18, -0.02, 0.25, h, [0.72, 1.55, 0.95], [0, 0, s * 0.1]); ball(s * 0.47, -0.55, 0.06, 0.2, h2, [0.85, 1.25, 1], [0, 0, -s * 0.15]); });
    ball(-0.17, 0.37, 0.28, 0.25, h, [1.25, 0.62, 0.8], [0.3, -0.3, 0.45]); ball(0.24, 0.35, 0.27, 0.21, mix(h, "#FFB070", 0.12), [1.1, 0.62, 0.8], [0.3, 0.4, -0.65]);
    fine(() => onBody(new ConeGeometry(0.2, 0.3, B ? 20 : 4), M(0, 0.44, 0.2, [Math.PI + 0.5, B ? 0 : Math.PI / 4, 0], [1, 1, 0.4]), sk));
  } else if (id === "blaauw") {
    const h = "#2B2228", h2 = "#3A2E36"; cap(h, 0.55, 0.12, -0.11); ball(0.02, 0.66, -0.12, 0.2, h2); ball(0.02, 0.53, -0.08, 0.14, "#5F8FDE", [1.15, 0.5, 1.15]);
    ball(-0.19, 0.36, 0.26, 0.24, h, [1.2, 0.55, 0.8], [0.3, -0.35, 0.5]); ball(0.2, 0.36, 0.26, 0.24, h2, [1.2, 0.55, 0.8], [0.3, 0.35, -0.5]); [-1, 1].forEach((s) => { ball(s * 0.45, 0.02, 0.02, 0.17, h, [0.55, 1.35, 0.9]); ball(s * 0.47, -0.24, 0.12, 0.062, "#FFFBEF", [1, 1, 1], 0, B ? 3 : 1); });
    onBody(new TorusGeometry(0.27, 0.07, B ? 12 : 5, N), M(0, 0.52, 0.02, [Math.PI / 2 + 0.12, 0, 0], [1, 0.85, 1]), pale);
  } else if (id === "geelen") {
    const h = "#F1ECE0"; [-1, 1].forEach((s) => { ball(s * 0.42, -0.02, 0, 0.15, h, [0.6, 1.4, 1.1]); ball(s * 0.17, -0.2, 0.42, 0.16, h, [1.5, 0.78, 0.75], [0, s * 0.35, -s * 0.28]); }); ball(0, -0.38, 0.27, 0.24, h, [1.2, 0.95, 0.8]); ball(0, -0.27, 0.45, 0.05, "#8A3A30", [1.3, 0.5, 0.5]);
    onHead(new CylinderGeometry(0.57, 0.5, 0.2, N), M(0, 0.44, -0.05, [-0.08, 0, 0]), C); onHead(new CylinderGeometry(0.34, 0.57, 0.1, N), M(0, 0.585, -0.065, [-0.08, 0, 0]), pale); onHead(new CylinderGeometry(0.51, 0.505, 0.1, N), M(0, 0.3, -0.04, [-0.08, 0, 0]), "#3A2E26");
    ball(0, 0.29, 0.32, 0.34, "#241C18", [1.05, 0.13, 0.72], [0.1, 0, 0]); ball(0, 0.45, 0.48, 0.085, "#F2C84C", [1, 1, 0.5]); fine(() => onHead(new TorusGeometry(0.135, 0.024, 6, B ? 26 : 12), M(e, ey, ez + 0.06, [0, 0.15, 0]), "#C98F1E"));
    [0.33, 0.14].forEach((y, i) => { const z = i ? 0.51 : 0.45; onBody(new IcosahedronGeometry(0.05, B ? 3 : 1), M(0, y, z), "#F2C84C"); }); [-1, 1].forEach((s) => onBody(new BoxGeometry(0.3, 0.05, 0.3), M(s * 0.56, 0.44, 0, [0, 0, -s * 0.45]), "#F2C84C"));
  } else if (id === "groenewoud") {
    const h = "#2B2421", g = "#A39C93"; cap(h, 0.52, 0.12, -0.11, [0.99, 1, 1]); ball(0, 0.4, 0.2, 0.3, h, [1.25, 0.5, 0.8], [0.35, 0, 0]);
    ball(0, -0.31, 0.19, 0.33, g, [1.16, 0.74, 0.92]); [-1, 1].forEach((s) => ball(s * 0.37, -0.17, 0.13, 0.17, g, [0.6, 1.35, 1], [0, 0, s * 0.2])); [-1, 1].forEach((s) => ball(s * 0.1, -0.165, 0.45, 0.07, g, [1.4, 0.42, 0.6], [0, 0, s * 0.12])); fine(() => { smile("#4A1F18", 0.034, -0.15, 0.5, 0.13); ball(0, -0.225, 0.515, 0.07, "#FFF8EC", [1.35, 0.42, 0.45]); });
    onBody(new CylinderGeometry(0.24, 0.3, 0.13, N), M(0, 0.53, 0.02), "#26302C"); onBody(new BoxGeometry(0.17, 0.14, 0.06), M(0, 0.52, 0.29, [-0.25, 0, 0]), "#FFFDF4"); [-1, 1].forEach((s) => onBody(new BoxGeometry(0.1, 0.42, 0.05), M(s * 0.17, 0.27, 0.455, [-0.35, 0, s * 0.3]), dark));
  } else if (id === "dewit") {
    const h = "#FBF8EF", h2 = "#E9E3D3"; cap(h, 0.53, 0.12, -0.13); [[-0.48, 0.02, 0.02], [-0.44, 0.27, 0.1], [-0.28, 0.42, 0.22], [-0.05, 0.47, 0.26], [0.2, 0.44, 0.24], [0.4, 0.3, 0.14], [0.49, 0.05, 0.02], [-0.44, -0.2, -0.05], [0.45, -0.18, -0.05]].forEach(([x, y, z], i) => ball(x, y, z, 0.17, i % 2 ? h2 : h));
    onHead(new CylinderGeometry(0.3, 0.42, 0.18, N), M(0, 0.62, -0.02), "#FFFFFF"); onHead(new TorusGeometry(0.4, 0.05, 6, N), M(0, 0.54, -0.02, [Math.PI / 2, 0, 0]), "#7E8FA6"); onBody(new TorusGeometry(0.27, 0.075, B ? 12 : 5, N), M(0, 0.52, 0.02, [Math.PI / 2 + 0.12, 0, 0], [1, 0.85, 1]), "#7E8FA6"); onBody(new IcosahedronGeometry(0.075, B ? 3 : 1), M(0, 0.44, 0.38), "#F2C84C");
  } else {
    const h = "#947A60", h2 = "#7C644D"; cap(h, 0.54, 0.13, -0.13); [[-0.36, 0.38, 0.1, 0.6], [-0.12, 0.52, 0.12, 0.2], [0.16, 0.53, 0.1, -0.2], [0.39, 0.36, 0.08, -0.7], [-0.47, 0.1, 0, 1.2], [0.48, 0.1, 0, -1.2], [0.02, 0.4, 0.3, 0.5]].forEach(([x, y, z, r], i) => ball(x, y, z, 0.2, i % 2 ? h2 : h, [0.8, 1.25, 0.85], [0, 0, r]));
    fine(() => { [-1, 1].forEach((s) => onHead(new TorusGeometry(0.15, 0.028, 6, B ? 26 : 12), M(s * 0.185, ey, ez + 0.06, [0, s * 0.18, 0]), "#33283A")); onHead(new BoxGeometry(0.1, 0.03, 0.03), M(0, ey + 0.02, ez + 0.09), "#33283A"); });
    onBody(new ConeGeometry(0.19, 0.3, B ? 20 : 4), M(0, 0.42, 0.22, [Math.PI + 0.5, B ? 0 : Math.PI / 4, 0], [1, 1, 0.4]), "#FFF9EE"); [-1, 1].forEach((s) => onBody(new ConeGeometry(0.1, 0.2, B ? 16 : 4), M(s * 0.1, 0.5, 0.34, [0, 0, s * Math.PI / 2]), dark));
  }
  const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(p, 3)); g.setAttribute("normal", new Float32BufferAttribute(n, 3)); g.setAttribute("color", new Float32BufferAttribute(c, 3)); const edge = new BufferGeometry(); edge.setAttribute("position", new Float32BufferAttribute(rp, 3)); g.setAttribute("mk", new Float32BufferAttribute(new Float32Array(p.length / 3), 1)); return { g, edge };
}
