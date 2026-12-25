// w81 3D board: numbers and harbour signs. Flat cards that always face you, drawn last so nothing covers them, and held between a smallest and a largest size.
import { ShaderMaterial, BufferGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter } from "../vendor/three-board3d.js";
const TAU = Math.PI * 2;
export const cardMaterial = (map, u, extra = {}) => new ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { map: { value: map }, uLift: u.lift, uScr: u.scr, uDim: u.dim }, vertexShader: `attribute vec2 off; attribute float up; attribute vec4 lim; attribute float side; varying vec2 vUv; uniform float uLift; uniform vec2 uScr;
  void main() { // lim: visible half height, its smallest and largest size in css px, 1 = keep it on the screen (a harbour sign near the edge)
    vUv = uv; vec4 p = viewMatrix * vec4(position + vec3(0., up * uLift, 0.), 1.); float px = projectionMatrix[1][1] * uScr.y * .5 / max(.1, -p.z);
    vec2 o = off; if (lim.x > 0.) o *= clamp(lim.x * px, lim.y, lim.z) / (lim.x * px);
    vec4 c = projectionMatrix * p; float sx = 0.;
    if (lim.w > .5) { float e = 1. - (abs(o.x) * px + 1.) / (uScr.x * .5), x = c.x / c.w; sx = -sign(x) * clamp(abs(x) - e, 0., .3); }
    float sy = side * abs(sx);
    p.xy += o; gl_Position = projectionMatrix * p; gl_Position.x += sx * gl_Position.w; gl_Position.y += sy * gl_Position.w;
    #ifdef PULL
    vec4 n = projectionMatrix * vec4(p.xy, p.z + .55, 1.); gl_Position.z = n.z / n.w * gl_Position.w;
    #endif
  }`, fragmentShader: "varying vec2 vUv; uniform sampler2D map; uniform float uDim; void main(){ vec4 c = texture2D(map, vUv); if (c.a < .01) discard; gl_FragColor = vec4(c.rgb * uDim, c.a);\n#include <colorspace_fragment>\n}", ...extra });
export function cardGeo(list) {
  const p = [], o = [], u = [], up = [], lim = [], ix = [];
  list.forEach((c, i) => { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { p.push(c.x, c.y, c.z); o.push(a * c.w, b * c.h); up.push(c.up ?? 1); lim.push(...(c.lim || [0, 0, 0, 0])); u.push(c.u[0] + (a > 0 ? c.u[2] : 0), 1 - (c.u[1] + (b > 0 ? 0 : c.u[3]))); }); ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
  const g = new BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new Float32BufferAttribute(a, k)); at("position", p, 3); at("off", o, 2); at("up", up, 1); at("side", new Float32Array(list.length * 4), 1); at("lim", lim, 4); at("uv", u, 2); g.setIndex(ix); return g;
}
/** All tokens (n2..n12, x2..x12 = blocked by the robber) and signs (pany, pwood ...) in one texture. */
export function makeAtlas(bold = false) { // bold: a blocked number is a dark plate with a light rim (the world look)
  const W = 2048, H = 1280, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const x = cv.getContext("2d"), pos = {}, C = 256;
  const token = (k, n, i, gone) => { const px = (i % 8) * C, py = Math.floor(i / 8) * C; pos[k] = [px / W, py / H, C / W, C / H]; x.save(); x.translate(px + C / 2, py + C / 2);
    const hot = n === 6 || n === 8, r = 102; x.shadowColor = "rgba(20,30,30,.45)"; x.shadowBlur = 12; x.shadowOffsetY = 6; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fillStyle = gone ? (bold ? "#232C33" : "#A9ABA6") : "#FBF6EA"; x.fill(); x.shadowColor = "transparent"; x.lineWidth = gone && bold ? 12 : 3; x.strokeStyle = gone ? (bold ? "#F3E7CB" : "#8A8C88") : "#E2D3B4"; x.stroke(); x.beginPath(); x.arc(0, 0, r - 8, 0, TAU); x.lineWidth = 2.5; if (!(gone && bold)) x.stroke();
    x.fillStyle = gone ? (bold ? "#F3E7CB" : "#3A4448") : hot ? "#BF3A25" : "#2E3A3D"; x.font = "700 122px Outfit, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.fillText(n, 0, 33); const pips = 6 - Math.abs(7 - n); for (let j = 0; j < pips; j += 1) { x.beginPath(); x.arc((j - (pips - 1) / 2) * 21, 62, 8, 0, TAU); x.fill(); } x.restore(); };
  [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].forEach((n, i) => { token(`n${n}`, n, i); token(`x${n}`, n, i + 11, true); });
  { const [px, py] = [6 * C, 2 * C]; pos.bonus = [px / W, py / H, C / W, C / H]; x.save(); x.translate(px + C / 2, py + C / 2); x.beginPath(); x.arc(0, 0, 100, 0, TAU); x.fillStyle = "#F3D27A"; x.fill(); x.lineWidth = 12; x.strokeStyle = "#8A6A2C"; x.stroke(); x.fillStyle = "#4A3A12"; x.font = "800 104px Outfit, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("+2", -4, 6); x.restore(); }
  const RIM = { wood: "#4F8A46", brick: "#C0623F", sheep: "#84A94C", wheat: "#C9952F", ore: "#6C7D94", any: "#D8C9A8" };
  ["any", "wood", "brick", "sheep", "wheat", "ore"].forEach((k, i) => { const w = 384, h = 192, px = (i % 5) * w, py = 800 + Math.floor(i / 5) * h; pos[`p${k}`] = [px / W, py / H, w / W, h / H]; x.save(); x.translate(px + w / 2, py + h / 2);
    const any = k === "any", hw = any ? 116 : 166; x.shadowColor = "rgba(10,40,45,.45)"; x.shadowBlur = 12; x.shadowOffsetY = 6; x.beginPath(); x.roundRect(-hw, -66, hw * 2, 132, 66); x.fillStyle = "#FBF6EA"; x.fill(); x.shadowColor = "transparent"; x.lineWidth = 9; x.strokeStyle = RIM[k]; x.stroke();
    x.fillStyle = "#2E3A3D"; x.font = "700 92px Outfit, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(any ? "3:1" : "2:1", any ? 0 : 54, 7); if (!any) { x.translate(-88, 0); icon(x, k); } x.restore(); });
  const tex = new CanvasTexture(cv); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4; tex.minFilter = LinearMipmapLinearFilter;
  return { tex, at: (k) => pos[k] || pos.pany };
}
function icon(x, k) {
  const e = (a, b, r, s, c, t = 0) => { x.beginPath(); x.ellipse(a, b, r, s, t, 0, TAU); x.fillStyle = c; x.fill(); };
  if (k === "wood") { x.fillStyle = "#7A5A3C"; x.fillRect(-6, 22, 12, 24); [[34, 6, 32], [28, -14, 12], [20, -44, -14]].forEach(([w, a, b], i) => { x.beginPath(); x.moveTo(0, a - 22); x.lineTo(w, b); x.lineTo(-w, b); x.closePath(); x.fillStyle = ["#457A42", "#5E9A55", "#7DB56C"][i]; x.fill(); }); }
  if (k === "brick") [[-34, 8], [2, 8], [-16, -20]].forEach(([a, b]) => { x.fillStyle = "#D06A45"; x.fillRect(a, b, 33, 24); x.strokeStyle = "#7E3C22"; x.lineWidth = 4; x.strokeRect(a, b, 33, 24); });
  if (k === "sheep") { x.fillStyle = "#2E2A26"; x.fillRect(-16, 16, 7, 20); x.fillRect(10, 16, 7, 20); e(0, 2, 36, 25, "#8A8478"); e(0, 2, 32, 21, "#fff"); e(33, -8, 13, 12, "#2E2A26"); }
  if (k === "wheat") { x.strokeStyle = "#A8833A"; x.lineWidth = 6; x.beginPath(); x.moveTo(0, 44); x.lineTo(0, -20); x.stroke(); e(0, -32, 9, 15, "#E0A832"); [-14, 6, 24].forEach((y) => { e(-13, y, 8, 15, "#E0A832", -0.6); e(13, y, 8, 15, "#EDC25E", 0.6); }); }
  if (k === "ore") { const f = (P, c) => { x.beginPath(); P.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = c; x.fill(); }; f([[-36, 28], [-24, -14], [2, -32], [28, -14], [38, 26], [8, 38]], "#728399"); f([[-24, -14], [2, -32], [28, -14], [4, -2]], "#C3CEDB"); f([[-36, 28], [-24, -14], [4, -2], [8, 38]], "#93A2B4"); }
}
export function glowTexture(stops) { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); stops.forEach(([a, k]) => g.addColorStop(a, k)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t; }
