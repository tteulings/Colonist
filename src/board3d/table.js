// w90 (mockup) 3D board, the TABLE look: the same position as a board game made of cardboard and painted wood, lying on a table under a lamp. Nothing
// moves here. The scene (./scene.js) keeps its camera, light, picking and marks; with options.style = "table" it asks this file for everything you see:
// cardboard tiles printed with the app's own tile drawings, a ring of sea pieces cut to the shape of the island, number discs, harbour cards and wooden
// pieces in the seat colours. All shapes and prints are made here. One mesh per texture: a handful of draw calls.
import { Mesh, MeshLambertMaterial, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter, Shape, Vector2, Vector3, ExtrudeGeometry, CylinderGeometry, LatheGeometry, PlaneGeometry, Matrix4 } from "../vendor/three-board3d.js";
import { M, col, mixc, rng, outlineGeo } from "./geo.js";
import { outlineMaterial } from "./material.js";
import { icon } from "./labels.js";
import { TOP, isLand } from "./terrain.js";

const THICK = 0.21, DESK = TOP - THICK - 0.012, SEA = 0.64, HW = 0.47, HH = 0.3 /* half a harbour card */, DISC = 0.45, TAU = Math.PI * 2, S3 = Math.sqrt(3), KINDS = ["wood", "sheep", "wheat", "brick", "ore", "desert", "gold"];
const CARD_EDGE = "#C9B48C", CARD_CORE = "#A98F63";
/** Triangles with a normal, a colour and a place in one texture. */
class Sheet {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  /** part: 0 the flat faces of an extruded shape, 1 its sides, undefined everything; color and uv may be functions of the corner (its own space, before m). */
  add(geo, m, color, uv, part) {
    const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position, b = g.attributes.normal, v = new Vector3(), w = new Vector3(), fn = typeof color === "function" ? color : null, k = fn ? null : col(color), t = m || new Matrix4();
    const runs = part == null ? [{ start: 0, count: a.count }] : g.groups.filter((q) => q.materialIndex === part);
    runs.forEach(({ start, count }) => { for (let i = start; i < start + count; i += 1) { v.fromBufferAttribute(a, i); w.fromBufferAttribute(b, i); const c = fn ? col(fn(v, w)) : k, q = uv ? uv(v) : [0, 0]; v.applyMatrix4(t); w.transformDirection(t); this.p.push(v.x, v.y, v.z); this.n.push(w.x, w.y, w.z); this.c.push(c.r, c.g, c.b); this.u.push(q[0], q[1]); } });
    return this;
  }
  build() { const g = new BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new Float32BufferAttribute(a, k)); at("position", this.p, 3); at("normal", this.n, 3); at("color", this.c, 3); at("uv", this.u, 2); return g; }
}
/** A flat piece cut from board: outline in (x, z), lying from y = 0 up to h, with a slightly rounded upper edge. */
function cut(pts, h, bevel = 0.012) {
  const s = new Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); s.closePath();
  const g = new ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 }); g.translate(0, 0, bevel); g.rotateX(-Math.PI / 2); return g;
}
/** The cut edge of cardboard: pale paper above and below, the grey-brown board between. */
const edge = (h) => (v) => (v.y > h * 0.86 ? "#EFE4CB" : v.y > h * 0.7 || v.y < h * 0.12 ? CARD_EDGE : CARD_CORE);
const hexPts = (r) => [0, 1, 2, 3, 4, 5].map((i) => { const a = (60 * i - 30) * Math.PI / 180; return [Math.cos(a) * r, Math.sin(a) * r]; });
const roundRect = (w, h, r, n = 5) => [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sz, q]) => Array.from({ length: n + 1 }, (_, i) => { const a = (q + i / n) * Math.PI / 2; return [sx * (w - r) + Math.cos(a) * r, sz * (h - r) + Math.sin(a) * r]; }));
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
const texture = (c, wrap) => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; t.minFilter = LinearMipmapLinearFilter; if (wrap) t.wrapS = t.wrapT = 1000; return t; };
/** How far (x, z) lies outside a tile (negative: inside). */
const off = (h, x, z) => { x = Math.abs(x - h.x); z = Math.abs(z - h.z); return Math.max(x, x * 0.5 + z * S3 / 2) - S3 / 2; };

/** Where the harbour cards lie: near their own side of the island, on the screen in the starting view (which is as wide as the land), off the land, off each
 *  other and clear of every corner where a village or city may come, now or later. The printed jetties lead to the two corners. */
function layCards(B, land, wide) {
  const nodes = B.nodes.filter((n) => n.adjacentHexes.some((i) => isLand(B.hexes[i]))), list = B.ports.map((p) => { const e = B.edges[p.edgeId], [A, C] = e.nodes.map((i) => B.nodes[i]), h = B.hexes[e.hexIds.find((i) => isLand(B.hexes[i])) ?? e.hexIds[0]], mx = (A.x + C.x) / 2, mz = (A.z + C.z) / 2, L = Math.hypot(mx - h.x, mz - h.z); return { type: p.type, A, C, mx, mz, nx: (mx - h.x) / L, nz: (mz - h.z) / L }; });
  const best = (p, rest) => {
    let low = 1e9, at = null;
    for (let d = -0.72; d <= 0.78; d += 0.06) /* below 0.3: beside the widest row, in the bend above or under it */ for (let s = -1.6; s <= 1.6; s += 0.1) {
      const x = p.mx + p.nx * d - p.nz * s, z = p.mz + p.nz * d + p.nx * s, lim = wide * (1 - Math.max(0, z) * 0.018); let c = Math.abs(s) * 0.7 + Math.abs(d - 0.3) * 1.2 + Math.max(0, Math.abs(x) + HW - lim) * 400;
      for (const u of [-1, -0.5, 0, 0.5, 1]) for (const w of [-1, 0, 1]) for (const h of land) c += Math.max(0, -off(h, x + u * HW, z + w * HH) - 0.03) * 8;
      c += Math.max(0, Math.min(...land.map((h) => off(h, x, z))) - 0.44) * 7; /* on the ring, not on the table */
      for (const o of rest) if (Math.abs(o.x - x) < HW * 2 + 0.03 && Math.abs(o.z - z) < HH * 2 + 0.03) c += 50;
      for (const n of nodes) { const a = Math.min(x + HW, n.x + 0.3) - Math.max(x - HW, n.x - 0.3), b = Math.min(z + HH, n.z + 0.14) - Math.max(z - HH, n.z - 0.5); if (a > 0 && b > 0) c += a * b * 30; }
      if (c < low) { low = c; at = { x, z }; }
    }
    return Object.assign(p, at);
  };
  list.sort((a, b) => Math.abs(b.mx) - Math.abs(a.mx)).forEach((p, i) => best(p, list.slice(0, i))); for (let k = 0; k < 2; k += 1) list.forEach((p) => best(p, list.filter((o) => o !== p))); return list;
}

// ── prints ──
/** Table top: broad boards with a quiet grain. Repeats. */
function woodCanvas() {
  const S = 1024, [c, x] = canvas(S, S), R = rng(904), N = 4, w = S / N;
  for (let b = 0; b < N; b += 1) {
    x.save(); x.beginPath(); x.rect(0, b * w, S, w); x.clip(); x.fillStyle = ["#B07B49", "#A8733F", "#B6834F", "#A97543"][b]; x.fillRect(0, b * w, S, w); const ph = R() * 9;
    for (let i = 0; i < 46; i += 1) { const y0 = b * w + R() * w, a = 2 + R() * 7; x.beginPath(); for (let q = 0; q <= S; q += 16) { const y = y0 + Math.sin(q / S * TAU + ph + y0 * 0.02) * a + Math.sin(q / S * TAU * 2 + ph * 2) * a * 0.4; if (q) x.lineTo(q, y); else x.moveTo(q, y); } x.strokeStyle = R() < 0.62 ? `rgba(88,50,22,${0.05 + R() * 0.13})` : `rgba(240,196,140,${0.05 + R() * 0.1})`; x.lineWidth = 0.8 + R() * 3; x.stroke(); }
    x.fillStyle = "rgba(60,32,14,.5)"; x.fillRect(0, b * w, S, 2.5); x.fillStyle = "rgba(255,222,170,.2)"; x.fillRect(0, b * w + 2.5, S, 2); x.restore();
  }
  return c;
}
/** The number discs and the harbour cards. */
function printCanvas() {
  const W = 2048, H = 1280, [c, x] = canvas(W, H), pos = {}; x.textAlign = "center";
  // a number lies with its grey back up while the robber stands on the tile
  [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].flatMap((n) => [[n, false], [n, true]]).forEach(([n, gone], i) => {
    const px = (i % 8) * 256, py = Math.floor(i / 8) * 256, hot = n === 6 || n === 8, ink = gone ? "#3E4240" : hot ? "#B5301C" : "#26302F"; pos[gone ? `x${n}` : n] = [px / W, py / H, 256 / W, 256 / H]; x.fillStyle = gone ? "#A7A294" : "#F8EFD9"; x.fillRect(px, py, 256, 256); x.save(); x.translate(px + 128, py + 128);
    x.beginPath(); x.arc(0, 0, 113, 0, TAU); x.lineWidth = 5; x.strokeStyle = gone ? "#7E7A6E" : hot ? "#D08A6C" : "#C7B188"; x.stroke(); x.fillStyle = ink; x.font = "700 162px Outfit, system-ui, sans-serif"; x.textBaseline = "alphabetic"; x.save(); x.scale(1, 1.06); /* tall figures: they lie down, you look at them aslant */ x.fillText(n, 0, 40); x.restore(); const k = 6 - Math.abs(7 - n); for (let j = 0; j < k; j += 1) { x.beginPath(); x.arc((j - (k - 1) / 2) * 25, 78, 9.5, 0, TAU); x.fill(); } x.restore();
  });
  const RIM = { wood: "#4F8A46", brick: "#C0623F", sheep: "#7D9F45", wheat: "#C9952F", ore: "#6C7D94", any: "#8A6A44" };
  ["any", "wood", "brick", "sheep", "wheat", "ore"].forEach((k, i) => {
    const w = 512, h = 256, px = (i % 4) * w, py = 768 + Math.floor(i / 4) * h, any = k === "any"; pos[k] = [px / W, py / H, w / W, h / H]; x.save(); x.translate(px + w / 2, py + h / 2); x.fillStyle = RIM[k]; x.fillRect(-w / 2, -h / 2, w, h); x.beginPath(); x.roundRect(-w / 2 + 22, -h / 2 + 22, w - 44, h - 44, 44); x.fillStyle = "#F8EFD9"; x.fill();
    x.fillStyle = "#26302F"; x.font = "700 180px Outfit, system-ui, sans-serif"; x.textBaseline = "alphabetic"; x.fillText(any ? "3:1" : "2:1", any ? 0 : 84, 62); if (!any) { x.translate(-146, 2); x.scale(1.9, 1.8); icon(x, k); } x.restore();
  });
  return { c, pos };
}

/** art(): the page's own tile drawings as SVG symbols (#ta-wood ...). onReady: the prints have arrived, draw again. */
export function makeTable(scene, { art, onReady = () => {}, own = (o) => o }) {
  const grow = { value: 0.02 }, rimMat = own(outlineMaterial({ uGrow: grow })), meshes = {}, lit = (map) => own(new MeshLambertMaterial({ map, vertexColors: true })), plainMat = own(new MeshLambertMaterial({ vertexColors: true }));
  const put = (name, sheet, m, o = {}) => { const g = sheet.build ? sheet.build() : sheet; let e = meshes[name]; if (e) { e.geometry.dispose(); e.geometry = g; } else { e = meshes[name] = new Mesh(g, m); e.frustumCulled = false; e.castShadow = !o.flat; e.receiveShadow = true; e.renderOrder = o.order || 0; scene.add(e); } return e; };
  // the table and the light of the lamp on it
  const wood = own(texture(woodCanvas(), true)), desk = new PlaneGeometry(90, 90); desk.rotateX(-Math.PI / 2); desk.translate(0, DESK, 0); { const a = desk.attributes.position, uv = []; for (let i = 0; i < a.count; i += 1) uv.push(a.getX(i) / 9.5 + 0.13, a.getZ(i) / 9.5 + 0.38); desk.setAttribute("uv", new Float32BufferAttribute(uv, 2)); }
  const deskMat = own(new MeshLambertMaterial({ map: wood })); put("desk", desk, deskMat, { flat: true });
  const [lc, lx] = canvas(512, 512); { const g = lx.createRadialGradient(256, 256, 0, 256, 256, 97); [[0, 0], [0.26, 0.04], [0.45, 0.24], [0.7, 0.6], [1, 0.82]].forEach(([a, o]) => g.addColorStop(a, `rgba(34,16,6,${o})`)); lx.fillStyle = g; lx.fillRect(0, 0, 512, 512); }
  const pool = new PlaneGeometry(90, 90); pool.rotateX(-Math.PI / 2); pool.translate(-0.6, DESK + 0.004, 0.2); const poolMat = own(new MeshBasicMaterial({ map: own(texture(lc)), transparent: true, depthWrite: false })); put("lamp", pool, poolMat, { flat: true, order: 0.1 });
  // the tile prints: the app's own drawings
  const T = 640, [tc, tx] = canvas(T * 4, T * 2), tiles = own(texture(tc)); KINDS.forEach((k, i) => { tx.fillStyle = { wood: "#5E9A55", sheep: "#A9C76A", wheat: "#EDC25E", brick: "#D9714E", ore: "#93A2B4", desert: "#E4D0A2", gold: "#EDC25E" }[k]; tx.fillRect((i % 4) * T, Math.floor(i / 4) * T, T, T); });
  const image = new Image(); image.onload = () => { tx.drawImage(image, 0, 0); tiles.needsUpdate = true; onReady(); };
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${T * 4}" height="${T * 2}"><defs>${art()}</defs>${KINDS.map((k, i) => `<svg x="${(i % 4) * T}" y="${Math.floor(i / 4) * T}" width="${T}" height="${T}" viewBox="-100 -100 200 200"><use href="#ta-${k}" x="-87" y="-100" width="174" height="200"/></svg>`).join("")}</svg>`)}`;
  const print = printCanvas(), prints = own(texture(print.c)), seaC = canvas(2048, 2048), seaT = own(texture(seaC[0])), tileMat = lit(tiles), seaMat = lit(seaT), printMat = lit(prints);
  const at = (k, w, h) => (v) => { const q = print.pos[k]; return [q[0] + (v.x / w * 0.5 + 0.5) * q[2], 1 - (q[1] + (v.z / h * 0.5 + 0.5) * q[3])]; };

  // ── the ring of sea ──
  let rob = null, outline = [], ports = [], R0 = 6;
  function sea(B) {
    const solid = B.hexes.filter((h) => h.resource !== "sea"), dist = (x, z) => { let d = 99; for (const h of solid) d = Math.min(d, off(h, x, z)); return d; }, N = 720, wide = Math.max(...solid.map((h) => Math.abs(h.x))) + S3 / 2, far = Math.max(...solid.map((h) => Math.hypot(h.x, h.z))) + 2.4;
    const ray = (a, w) => { const c = Math.cos(a), s = Math.sin(a); let t = far; while (t > 0 && dist(c * t, s * t) > w) t -= 0.05; for (let q = 0.05, i = 0; i < 6; i += 1) { q /= 2; t += dist(c * t, s * t) > w ? -q : q; } return t; };
    const inner = [], raw = [], outer = []; for (let i = 0; i < N; i += 1) { const a = i / N * TAU; inner.push(ray(a, 0.018)); raw.push(ray(a, SEA)); } for (let i = 0; i < N; i += 1) { let s = 0; for (let k = -14; k <= 14; k += 1) s += raw[(i + k + N) % N]; outer.push(s / 29); }
    const get = (l, a) => { const q = ((a / TAU) % 1 + 1) % 1 * N, i = Math.floor(q), f = q - i; return l[i % N] * (1 - f) + l[(i + 1) % N] * f; };
    outline = outer.filter((_, i) => i % 12 === 0).map((r, i) => { const a = i * 12 / N * TAU; return [Math.cos(a) * r, Math.sin(a) * r]; }); R0 = Math.max(...outer) + 0.1;
    // harbour cards lie on the ring, straight for the reader
    ports = layCards(B, solid, wide);
    const P = ports.map((p) => Math.atan2(p.z, p.x)), gap = (a, b) => Math.abs(((a - b) % TAU + TAU * 1.5) % TAU - Math.PI), cuts = Array.from({ length: 6 }, (_, i) => { let best = 0, m = -1; for (let k = -20; k <= 20; k += 1) { const a = (i + 0.5) / 6 * TAU + k * 0.0145, q = Math.min(...P.map((b) => gap(a, b)), 0.3) - Math.abs(k) * 0.002; if (q > m) { m = q; best = a; } } return best; });
    // print: shallow water along the coast, deeper outwards, small waves, a jetty from each harbour card to its two corners
    const S = 2048, x = seaC[1], k = S / 2 / R0; x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = "#2E95A2"; x.fillRect(0, 0, S, S); x.setTransform(k, 0, 0, k, S / 2, S / 2); x.lineJoin = x.lineCap = "round";
    const coast = () => { x.beginPath(); solid.forEach((h) => { hexPts(1).forEach(([a, b], i) => (i ? x.lineTo(h.x + a, h.z + b) : x.moveTo(h.x + a, h.z + b))); x.closePath(); }); };
    [[1.18, "#37A0AA"], [0.84, "#45ADB2"], [0.54, "#62BFBC"], [0.3, "#8ED6CB"], [0.13, "#D6EEDF"]].forEach(([w, c]) => { coast(); x.lineWidth = w; x.strokeStyle = c; x.stroke(); });
    const r = rng(77), free = (X, Z) => ports.every((p) => Math.abs(p.x - X) > 0.62 || Math.abs(p.z - Z) > 0.34); x.strokeStyle = "rgba(226,246,240,.62)"; x.lineWidth = 0.022;
    for (let i = 0, n = 0; i < 900 && n < 64; i += 1) { const a = r() * TAU, q = get(inner, a) + 0.26 + r() * 0.4, X = Math.cos(a) * q, Z = Math.sin(a) * q; if (q > get(outer, a) - 0.14 || !free(X, Z)) continue; n += 1; x.beginPath(); x.moveTo(X - 0.1, Z); x.quadraticCurveTo(X - 0.05, Z - 0.05, X, Z); x.quadraticCurveTo(X + 0.05, Z - 0.05, X + 0.1, Z); x.stroke(); }
    ports.forEach((p) => [p.A, p.C].forEach((n) => { const X = p.x + (n.x - p.x) * 0.2, Z = p.z + (n.z - p.z) * 0.2; [[0.13, "#5E432B", []], [0.095, "#C99F6B", []], [0.095, "#8E6A43", [0.012, 0.055]]].forEach(([w, c, dash]) => { x.lineCap = "butt"; x.setLineDash(dash); x.beginPath(); x.moveTo(n.x, n.z); x.lineTo(X, Z); x.lineWidth = w; x.strokeStyle = c; x.stroke(); }); x.setLineDash([]); }));
    x.beginPath(); for (let i = 0; i < N; i += 1) { const a = i / N * TAU, q = outer[i] - 0.055; if (i) x.lineTo(Math.cos(a) * q, Math.sin(a) * q); else x.moveTo(q, 0); } x.closePath(); x.lineWidth = 0.03; x.strokeStyle = "#F1E6CC"; x.stroke(); seaT.needsUpdate = true;
    // six pieces with a curved cut between them
    const top = new Sheet(), side = new Sheet(), h = THICK - 0.012, uv = (v) => [0.5 + v.x / R0 / 2, 0.5 - v.z / R0 / 2];
    cuts.forEach((c0, i) => {
      const c1 = cuts[(i + 1) % 6] + (i === 5 ? TAU : 0), sway = (c, t, s) => { const lo = get(inner, c), hi = get(outer, c); return [c + (Math.sin(t * TAU) * 0.075 + s * 0.012) / (lo + (hi - lo) * t), t]; }, pt = (a, q) => [Math.cos(a) * q, Math.sin(a) * q], line = [];
      const n = Math.round((c1 - c0) / TAU * N); for (let j = 1; j < n; j += 1) { const a = c0 + (c1 - c0) * j / n; line.push(pt(a, get(outer, a))); } for (let j = 10; j >= 0; j -= 1) { const [a, t] = sway(c1, j / 10, -1); line.push(pt(a, get(inner, a) * (1 - t) + get(outer, a) * t)); } for (let j = n - 1; j > 0; j -= 1) { const a = c0 + (c1 - c0) * j / n; line.push(pt(a, get(inner, a))); } for (let j = 0; j <= 10; j += 1) { const [a, t] = sway(c0, j / 10, 1); line.push(pt(a, get(inner, a) * (1 - t) + get(outer, a) * t)); }
      const g = cut(line, h, 0.008), m = M(0, DESK + 0.002, 0); top.add(g, m, "#FFFFFF", uv, 0); side.add(g, m, edge(h), null, 1);
    });
    put("sea", top, seaMat); put("seaEdge", side, plainMat);
  }

  // ── cardboard on it ──
  function boards(B) {
    const top = new Sheet(), side = new Sheet(), face = new Sheet(), g = cut(hexPts(0.978), THICK, 0.012), disc = new CylinderGeometry(DISC, DISC, 0.05, 44), plate = cut(roundRect(HW, HH, 0.09), 0.055, 0.008);
    B.hexes.filter((h) => h.resource !== "sea").forEach((h) => {
      const r = rng(h.id * 31 + 5), gone = h.id === rob, i = Math.max(0, KINDS.indexOf(h.resource)), flip = h.id % 2 ? -1 : 1, m = M(h.x + (r() - 0.5) * 0.008, DESK + 0.012, h.z + (r() - 0.5) * 0.008, (r() - 0.5) * 0.016);
      top.add(g, m, "#FFFFFF", (v) => [(i % 4 + 0.5 + v.x * flip * 0.5 * 0.99) / 4, 1 - (Math.floor(i / 4) + 0.5 + v.z * 0.5 * 0.99) / 2], 0); side.add(g, m, edge(THICK), null, 1);
      if (!h.number) return; const d = M(h.x + (r() - 0.5) * 0.02, TOP + 0.025, h.z + 0.03 + (r() - 0.5) * 0.02, (r() - 0.5) * 0.1); face.add(disc, d, (v, n) => (n.y > 0.9 ? "#FFFFFF" : gone ? "#8F8672" : "#C9B48C"), (v) => (Math.abs(v.y - 0.025) < 1e-4 ? at(gone ? `x${h.number}` : h.number, DISC, DISC)(v) : [print.pos[2][0] + 0.002, 1 - print.pos[2][1] - 0.002]));
    });
    ports.forEach((p, i) => { const m = M(p.x, TOP - 0.012, p.z, (rng(i * 7 + 3)() - 0.5) * 0.08); face.add(plate, m, "#FFFFFF", at(p.type, HW, HH), 0); side.add(plate, m, "#D8C59C", null, 1); });
    put("tiles", top, tileMat); put("tileEdge", side, plainMat); put("prints", face, printMat);
  }

  // ── painted wood ──
  /** Paint on wood. From above you see little but tops, so the shapes must come from light and shade: slopes that face the lamp are clearly lighter than those that turn away. r: how far the part is turned. */
  const paint = (c, r = 0) => { const a = col(c), lift = col("#1C1814"), cs = Math.cos(r), sn = Math.sin(r), tone = new Map(); return (v, n) => { if (n.y < 0.3) return a; const k = n.y > 0.97 ? 1.08 : Math.round((1.12 - 0.75 * (n.x * cs + n.z * sn) - 0.35 * (n.z * cs - n.x * sn)) * 20) / 20; if (!tone.has(k)) tone.set(k, a.clone().multiplyScalar(k).add(k > 1 ? lift.clone().multiplyScalar((k - 1) * 3) : col("#000"))); return tone.get(k); }; };
  const gabled = (w, wall, ridge, d, b = 0.018) => { const s = new Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, wall); s.lineTo(0, ridge); s.lineTo(-w / 2, wall); s.closePath(); const g = new ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2 }); g.translate(0, 0, -d / 2 + b); return g; };
  const turned = (pts, n = 30) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), n), bar = cut(roundRect(0.5, 0.075, 0.03, 3), 0.115, 0.02), house = gabled(0.34, 0.2, 0.38, 0.38), stack = cut(roundRect(0.045, 0.045, 0.012, 2), 0.22, 0.008), hall = gabled(0.36, 0.3, 0.52, 0.5), tower = (r, h) => turned([[r, 0], [r + 0.006, 0.012], [r, 0.03], [r * 0.95, h], [r * 1.22, h + 0.015], [r * 1.22, h + 0.035], [0.02, h + r * 2.3], [0.001, h + r * 2.32]]), keep = tower(0.175, 0.62), turret = tower(0.135, 0.4), knob = turned([[0.001, -0.055], [0.04, -0.04], [0.056, 0], [0.04, 0.04], [0.001, 0.056]], 14) /* unpainted wood on top of a city's towers: two light dots from above */;
  const robber = turned([[0.001, 0], [0.2, 0], [0.21, 0.02], [0.21, 0.06], [0.19, 0.085], [0.165, 0.1], [0.135, 0.3], [0.1, 0.5], [0.085, 0.58], [0.135, 0.6], [0.14, 0.625], [0.09, 0.645], [0.125, 0.69], [0.142, 0.76], [0.13, 0.84], [0.085, 0.92], [0.035, 1], [0.001, 1.03]]);
  function pieces(B, yaw, chosen) {
    const s = new Sheet(), base = (o) => col(B.seats[o].base);
    B.edges.filter((e) => e.owner != null).forEach((e) => {
      const [A, C] = e.nodes.map((i) => B.nodes[i]), dx = C.x - A.x, dz = C.z - A.z, len = Math.hypot(dx, dz), room = (n) => (n.structure === "city" ? 0.3 : n.structure ? 0.21 : 0.1), a = room(A), b = len - room(C), t = (a + b) / 2 / len, L = b - a; s.add(bar, M(A.x + dx * t, TOP, A.z + dz * t, -Math.atan2(dz, dx) + (rng(e.id + 9)() - 0.5) * 0.05, [L, 1, 1]), paint(base(e.owner)));
    });
    B.nodes.filter((n) => n.structure).forEach((n) => {
      const c = paint(base(n.owner)), at0 = M(n.x, TOP, n.z, yaw + 0.42 + (rng(n.id * 3 + 1)() - 0.5) * 0.3), on = (...a) => at0.clone().multiply(M(...a));
      if (n.structure === "city") { /* always the same way round: a broad hall between a tall and a low tower, twice the width of a village */ const to = (x, z, r = 0) => M(n.x + Math.cos(yaw) * x + Math.sin(yaw) * z, TOP, n.z - Math.sin(yaw) * x + Math.cos(yaw) * z, yaw + r); const d = base(n.owner), k = paint(d); s.add(hall, to(0.02, 0.02, Math.PI / 2), paint(d, Math.PI / 2)); s.add(keep, to(-0.23, 0), k); s.add(turret, to(0.27, 0.05), k); [[-0.23, 0, 1.02, 1], [0.27, 0.05, 0.71, 0.85]].forEach(([x, z, y, q]) => s.add(knob, to(x, z).multiply(M(0, y, 0, 0, q)), "#F0D9AE")); } else { s.add(house, on(0, 0, 0), c); s.add(stack, on(0.09, 0.2, -0.09), c); }
    });
    rob = chosen ?? B.robber; const h = B.hexes[rob]; if (h && isLand(h)) s.add(robber, M(h.x + 0.46, TOP, h.z - 0.3), (v) => (v.y > 0.59 && v.y < 0.635 ? "#C49A62" : v.y > 0.05 && v.y < 0.09 ? "#5A4334" : "#2C2320"));
    const g = s.build(); put("rim", outlineGeo(g), rimMat, { flat: true, order: 1 }); put("wood", g, plainMat, { order: 2 });
  }
  return {
    set(B, yaw, reshaped, chosen) { if (reshaped) sea(B); rob = chosen ?? B.robber; boards(B); pieces(B, yaw, chosen); },
    pieces, get outline() { return outline.map(([x, z]) => [x, TOP - 0.02, z]).concat(ports.flatMap((p) => [[p.x - 0.44, TOP, p.z], [p.x + 0.44, TOP, p.z]])); },
    /** How wide the light line round the wooden pieces is, in board units. */
    rim(k) { grow.value = k; },
    /** The lamp by day and in the evening: [direct colour, strength, from above, from below, strength, what lies beyond the table]. */
    light(night, sun, sky) { sun.color.set(night ? "#FFC78A" : "#FFE6BE"); sun.intensity = night ? 1.6 : 2.5; sky.color.set(night ? "#A9B4D8" : "#FFF4E2"); sky.groundColor.set(night ? "#54433A" : "#D9B78C"); sky.intensity = night ? 0.95 : 1.45; printMat.color.setScalar(night ? 1.3 : 1); /* the numbers come first, in the evening too */ rimMat.color.set(night ? "#C9BBA0" : "#F6EAD2"); poolMat.opacity = night ? 1 : 0.62; return night ? "#1C120C" : "#7A5230"; },
    free() { Object.values(meshes).forEach((m) => m.geometry.dispose()); },
  };
}
