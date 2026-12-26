// w90 3D board, the TABLE look: the same position as a board game made of cardboard and painted wood, lying on a table. Nothing moves here but the dice. The scene (./scene.js) keeps its camera, light, picking and marks; with options.style = "table" it asks this file for everything you see:
// cardboard tiles printed with the app's own tile drawings, a ring of sea pieces cut to the shape of the island, number discs, harbour cards and wooden
// pieces in the seat colours. All shapes and prints are made here. One mesh per texture: a handful of draw calls.
import { Mesh, BufferGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter, Shape, Vector2, Vector3, ExtrudeGeometry, BoxGeometry, Matrix3, Quaternion, Color, CylinderGeometry, ConeGeometry, LatheGeometry, PlaneGeometry, Matrix4 } from "../vendor/three-board3d.js";
import { M, col, rng } from "./geo.js";
import { makePhoto } from "./photo.js";
import { icon } from "./labels.js";
import { DIE, HALF, atRest } from "./dice.js";
export { makeToss } from "./toss.js";
import { TOP, isLand } from "./terrain.js";
import { look3d } from "./season3d.js";
import { THINGS, findPlaces, lay } from "./table-season.js"; // w107 the season beside the board

const THICK = 0.075, DESK = TOP - THICK - 0.012, SEA = 0.64, SIDE = 0.3 /* the sea left and right of the widest row: narrower, so that its edge stays on the screen while the tiles are as large as the screen allows */, HW = 0.47, HH = 0.3 /* half a harbour card */, DISC = 0.44, TAU = Math.PI * 2, S3 = Math.sqrt(3), KINDS = ["wood", "sheep", "wheat", "brick", "ore", "desert", "gold"];
const BRIGHT = col("#FFFFFF").multiplyScalar(1.22) /* coated paper: the numbers stand out */, BLOCKED = new Color(-1, -1, -1) /* below zero: struck through, see ./photo.js */, CARD_EDGE = "#CDBE9F", CARD_CORE = "#9C8A6C";
/** Triangles with a normal, a colour and a place in one texture. */
class Sheet {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.l = []; this.k = []; }
  /** part: 0 the flat faces of an extruded shape, 1 its sides, undefined everything; color and uv may be functions of the corner (its own space, before m). */
  add(geo, m, color, uv, part) {
    const seed = (this.seed = ((this.seed || 0) + 0.37) % 7);
    const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position, b = g.attributes.normal, v = new Vector3(), w = new Vector3(), fn = typeof color === "function" ? color : null, k = fn ? null : col(color), t = m || new Matrix4();
    const runs = part == null ? [{ start: 0, count: a.count }] : g.groups.filter((q) => q.materialIndex === part);
    runs.forEach(({ start, count }) => { for (let i = start; i < start + count; i += 1) { v.fromBufferAttribute(a, i); w.fromBufferAttribute(b, i); const c = fn ? col(fn(v, w)) : k, q = uv ? uv(v) : [0, 0]; this.l.push(v.x, v.y, v.z, seed); this.k.push(w.x, w.y, w.z); v.applyMatrix4(t); w.transformDirection(t); this.p.push(v.x, v.y, v.z); this.n.push(w.x, w.y, w.z); this.c.push(c.r, c.g, c.b); this.u.push(q[0], q[1]); } });
    return this;
  }
  /** Everything of another sheet, moved by m. */
  join(o, m) { const v = new Vector3(); for (let i = 0; i < o.p.length; i += 3) { v.set(o.p[i], o.p[i + 1], o.p[i + 2]).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.set(o.n[i], o.n[i + 1], o.n[i + 2]).transformDirection(m); this.n.push(v.x, v.y, v.z); } for (const k of ["c", "u", "l", "k"]) for (const x of o[k]) this[k].push(x); return this; }
  build() { const g = new BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new Float32BufferAttribute(a, k)); at("position", this.p, 3); at("normal", this.n, 3); at("color", this.c, 3); at("uv", this.u, 2); at("local", this.l, 4); at("localN", this.k, 3); return g; }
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
const texture = (c, wrap) => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; t.minFilter = LinearMipmapLinearFilter; if (wrap) t.wrapS = t.wrapT = 1000; return t; };
/** How far (x, z) lies outside a tile (negative: inside). */
const off = (h, x, z) => { x = Math.abs(x - h.x); z = Math.abs(z - h.z); return Math.max(x, x * 0.5 + z * S3 / 2) - S3 / 2; };

// w109 what a wooden piece hides of the board behind it in the starting view: a point at height y covers the spot y * 0.51 further back, a little more at the far side and less at the near side,
// and more so on a wide screen (measured from 320 to 1280 wide). Each part: middle x and z, half width, half depth, height at the bottom and at the top, half width and depth at the top.
const HOUSE = [[0, 0, 0.196, 0.216, 0, 0.21, 0.17, 0.19], [0, 0, 0.17, 0.19, 0.2, 0.4, 0.02, 0.19], [0.09, -0.09, 0.05, 0.05, 0.2, 0.44, 0.05, 0.05]], HALL = [[0.03, 0.02, 0.256, 0.126, 0, 0.2, 0.23, 0.1], [0.03, 0.02, 0.23, 0.1, 0.2, 0.37, 0.23, 0.02], [-0.25, 0, 0.145, 0.145, 0, 0.49, 0.145, 0.145], [-0.25, 0, 0.14, 0.14, 0.48, 0.91, 0.01, 0.01], [0.28, 0.02, 0.12, 0.12, 0, 0.33, 0.12, 0.12], [0.28, 0.02, 0.115, 0.115, 0.32, 0.63, 0.01, 0.01]];
/** How a village or city is turned on its corner; a city on the left half stands the other way round, with its tall tower on the land side: that leaves the harbour cards in sight. */
const turnOf = (n, city) => { const r = rng(n.id * 3 + 1)() - 0.5; return city ? (n.x < -0.1 ? Math.PI + 0.36 : -0.36) + r * 0.16 : 0.42 + r * 0.3; };
/** Counts the hidden spots in a rectangle, with a road on every side and a village or city on every corner: hid(x0, z0, x1, z1) -> area. */
function hidden(B, nodes) {
  const S = 0.03, X0 = Math.min(...nodes.map((n) => n.x)) - 1.6, Z0 = Math.min(...nodes.map((n) => n.z)) - 2, W = Math.ceil((Math.max(...nodes.map((n) => n.x)) + 1.6 - X0) / S), H = Math.ceil((Math.max(...nodes.map((n) => n.z)) + 1.6 - Z0) / S), on = new Uint8Array(W * H), sum = new Int32Array((W + 1) * (H + 1));
  const part = (x, z, a, [px, pz, w, d, y0, y1, w1, d1], k = 1) => {
    const c = Math.cos(a), s = Math.sin(a), pts = []; for (const [y, hw, hd] of [[y0 * k, w, d], [y1 * k, w1, d1]].map(([a, ...l]) => [Math.max(0, a - 0.04) /* the top of the card itself */, ...l])) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const u = (px + i * hw) * k, v = (pz + j * hd) * k, X = x + u * c + v * s, Z = z - u * s + v * c; for (const [q, e] of [[0.02, 0.02], [0.095, 0.1]]) pts.push([X * (1 + q * y), Z - y * (0.52 - e * Z)]); }
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const turn = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]), half = (l) => { const h = []; for (const p of l) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }, hull = [...half(pts), ...half(pts.reverse())];
    const zs = hull.map((p) => p[1]); for (let j = Math.floor((Math.min(...zs) - Z0) / S); j <= (Math.max(...zs) - Z0) / S; j += 1) { let lo = 1e9, hi = -1e9; const za = Z0 + j * S, zb = za + S; hull.forEach((p, i) => { const q = hull[(i + 1) % hull.length], low = Math.max(za, Math.min(p[1], q[1])), top = Math.min(zb, Math.max(p[1], q[1])); if (low > top) return; for (const Z of [low, top]) { const X = p[1] === q[1] ? p[0] : p[0] + (q[0] - p[0]) * (Z - p[1]) / (q[1] - p[1]); lo = Math.min(lo, X); hi = Math.max(hi, X); } if (p[1] === q[1]) { lo = Math.min(lo, q[0]); hi = Math.max(hi, q[0]); } });
      if (j >= 0 && j < H) for (let i = Math.max(0, Math.floor((lo - X0) / S)); i <= Math.min(W - 1, (hi - X0) / S); i += 1) on[j * W + i] = 1; }
  };
  B.edges.forEach((e) => { const [A, C] = e.nodes.map((i) => B.nodes[i]); if (nodes.includes(A) && nodes.includes(C)) part((A.x + C.x) / 2, (A.z + C.z) / 2, -Math.atan2(C.z - A.z, C.x - A.x), [0, 0, 0.42, 0.115, 0, 0.13, 0.42, 0.1]); });
  nodes.forEach((n) => { HOUSE.forEach((q) => part(n.x, n.z, turnOf(n, false), q)); HALL.forEach((q) => part(n.x, n.z, turnOf(n, true), q, 0.9)); });
  for (let j = 0; j < H; j += 1) for (let i = 0, l = 0; i < W; i += 1) { l += on[j * W + i]; sum[(j + 1) * (W + 1) + i + 1] = sum[j * (W + 1) + i + 1] + l; }
  const at = (v, o, n, up) => Math.min(n, Math.max(0, up ? Math.ceil((v - o) / S) : Math.floor((v - o) / S)));
  return (x0, z0, x1, z1) => { const a = at(x0, X0, W), b = at(x1, X0, W, true), c = at(z0, Z0, H) * (W + 1), d = at(z1, Z0, H, true) * (W + 1); return (sum[d + b] - sum[c + b] - sum[d + a] + sum[c + a]) * S * S; };
}
/** Where the harbour cards lie: near their own side of the island, on the screen in the starting view (which is as wide as the land), off the land, off each
 *  other and clear of every corner where a village or city may come, now or later; no road, village or city ever hides the print. The printed jetties lead to the two corners. */
function layCards(B, land, wide, which = B.ports, fixed = []) {
  const nodes = B.nodes.filter((n) => n.adjacentHexes.some((i) => isLand(B.hexes[i]))), list = which.map((p) => { const e = B.edges[p.edgeId], [A, C] = e.nodes.map((i) => B.nodes[i]), h = B.hexes[e.hexIds.find((i) => isLand(B.hexes[i])) ?? e.hexIds[0]], mx = (A.x + C.x) / 2, mz = (A.z + C.z) / 2, L = Math.hypot(mx - h.x, mz - h.z); return { type: p.type, A, C, mx, mz, nx: (mx - h.x) / L, nz: (mz - h.z) / L }; });
  const hid = hidden(B, nodes);
  const best = (p, rest) => {
    let low = 1e9, at = null, sure = false; const lost = (c) => (sure ? c >= low : c > low) /* of equals the first in the full round */, by = land.filter((h) => Math.hypot(h.x - p.mx, h.z - p.mz) < 3.4), corners = nodes.filter((n) => Math.hypot(n.x - p.mx, n.z - p.mz) < 2.9); // the others are too far away to count
    // every spot is looked at, but a poor one no further than it takes to know that: first a coarse round for something good to beat (4 times as quick for the same answer)
    for (const step of [4, 1]) for (let i = 0; i <= 25; i += step) for (let j = 0; j <= 32; j += step) {
      const d = -0.72 + i * 0.06 /* below 0.3: beside the widest row, in the bend above or under it */, s = -1.6 + j * 0.1;
      const x = p.mx + p.nx * d - p.nz * s, z = p.mz + p.nz * d + p.nx * s, lim = wide + 0.37 - z * 0.08 /* a narrow phone shows a little less of the near side */; let c = Math.abs(s) * 0.7 + Math.abs(d - 0.42) * 1.2 + (Math.abs(x) + HW > lim ? 58 /* then the starting view stands a little further away (fit in ./scene.js): better than a hidden sign */ : 0) + Math.max(0, Math.abs(x) + HW - wide - 0.2) * 6;
      if (lost(c)) continue; /* quick to look up, so first */ const [l, m] = p.type === "any" ? [0.27, 0.27] : [0.43, 0.41], under = hid(x - l, z - 0.2, x + m, z + 0.21); if (under) c += 60 + under * 400; c += hid(x - HW, z - HH, x + HW, z + HH) * 6;
      if (lost(c)) continue; for (const u of [-1, -0.5, 0, 0.5, 1]) if (!lost(c)) for (const w of [-1, 0, 1]) for (const h of by) { const q = -off(h, x + u * HW, z + w * HH) - 0.03; if (q > 0) c += q * 8 + (q > 0.12 ? 60 : 0) /* a corner of the card may lie over the edge of a tile, never more: there the numbers are */; }
      for (const n of [p.A, p.C]) c += Math.max(0, 0.2 - Math.hypot(Math.max(0, Math.abs(n.x - x) - HW), Math.max(0, Math.abs(n.z - z) - HH))) * 40; /* both piers in sight */
      if (lost(c)) continue; c += Math.max(0, Math.min(...by.map((h) => off(h, x, z))) - 0.44) * 7; /* on the ring, not on the table */
      for (const o of rest) if (Math.abs(o.x - x) < HW * 2 + 0.03 && Math.abs(o.z - z) < HH * 2 + 0.03) c += 120;
      for (const n of corners) { const a = Math.min(x + HW, n.x + 0.3) - Math.max(x - HW, n.x - 0.3), b = Math.min(z + HH, n.z + 0.14) - Math.max(z - HH, n.z - 0.5); if (a > 0 && b > 0) c += a * b * 30; }
      if (!lost(c)) { low = c; at = { x, z }; sure = step === 1; }
    }
    return Object.assign(p, at);
  };
  list.sort((a, b) => Math.abs(b.mx) - Math.abs(a.mx)).forEach((p, i) => best(p, list.slice(0, i).concat(fixed))); for (let k = 0; k < 2; k += 1) list.forEach((p) => best(p, list.filter((o) => o !== p).concat(fixed))); return list;
}

// ── prints ──
/** The number discs and the harbour cards. */
function printCanvas() {
  const W = 2048, H = 1280, [c, x] = canvas(W, H), pos = {}; x.textAlign = "center";
  // while the robber stands on the tile its number lies on grey paper, a little aside: just as easy to read
  [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].flatMap((n) => [[n, false], [n, true]]).forEach(([n, gone], i) => {
    const px = (i % 8) * 256, py = Math.floor(i / 8) * 256, hot = n === 6 || n === 8, ink = hot ? (gone ? "#9C2413" : "#B5301C") : gone ? "#1B2322" : "#26302F"; pos[gone ? `x${n}` : n] = [px / W, py / H, 256 / W, 256 / H]; x.fillStyle = gone ? "#D5CFBF" : "#FBF6E8"; x.fillRect(px, py, 256, 256); x.save(); x.translate(px + 128, py + 128);
    x.beginPath(); x.arc(0, 0, 113, 0, TAU); x.lineWidth = 5; x.strokeStyle = gone ? "#8B8576" : hot ? "#D08A6C" : "#C7B188"; x.stroke(); x.fillStyle = ink; x.font = "700 162px Outfit, system-ui, sans-serif"; x.textBaseline = "alphabetic"; x.save(); x.scale(1, 1.06); /* tall figures: they lie down, you look at them aslant */ x.fillText(n, 0, 40); x.restore(); const k = 6 - Math.abs(7 - n); for (let j = 0; j < k; j += 1) { x.beginPath(); x.arc((j - (k - 1) / 2) * 25, 78, 9.5, 0, TAU); x.fill(); } x.restore();
  });
  const RIM = { wood: "#4F8A46", brick: "#C0623F", sheep: "#7D9F45", wheat: "#C9952F", ore: "#6C7D94", any: "#8A6A44" };
  ["any", "wood", "brick", "sheep", "wheat", "ore"].forEach((k, i) => {
    const w = 512, h = 256, px = (i % 4) * w, py = 768 + Math.floor(i / 4) * h, any = k === "any"; pos[k] = [px / W, py / H, w / W, h / H]; x.save(); x.translate(px + w / 2, py + h / 2); x.fillStyle = RIM[k]; x.fillRect(-w / 2, -h / 2, w, h); x.beginPath(); x.roundRect(-w / 2 + 22, -h / 2 + 22, w - 44, h - 44, 44); x.fillStyle = "#F8EFD9"; x.fill();
    x.fillStyle = "#26302F"; x.font = "700 180px Outfit, system-ui, sans-serif"; x.textBaseline = "alphabetic"; x.fillText(any ? "3:1" : "2:1", any ? 0 : 84, 62); if (!any) { x.translate(-146, 2); x.scale(1.9, 1.8); icon(x, k); } x.restore();
  });
  return { c, pos };
}

/** The painted prints: resolves to an image that is ready to use, fails without internet. */
export const loadTiles = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i)); i.onerror = () => no(new Error(`no picture: ${url}`)); i.src = url; });
/** Everything on the table, in its own scene with its own light (./photo.js). tiles: the painted prints (loadTiles). */
export function makeTable(renderer, { tiles: image, level, onCost, own = (o) => o }) {
  const photo = makePhoto(renderer, { level, onCost }), { scene } = photo, meshes = {};
  const put = (name, sheet, m) => { const g = sheet.build ? sheet.build() : sheet; let e = meshes[name]; if (e) { e.geometry.dispose(); e.geometry = g; } else { e = meshes[name] = new Mesh(g, m); e.name = name; e.frustumCulled = false; scene.add(e); } return e; };
  // the boards of the table run away from you, not quite straight: nobody lays a game down with a ruler
  { const desk = new PlaneGeometry(90, 90, 8, 8); desk.rotateX(-Math.PI / 2); const s = new Sheet(), c = Math.cos(0.09), n = Math.sin(0.09); s.add(desk, M(0, DESK, 0), "#FFFFFF", (v) => [(v.x * n + v.z * c) / 26 + 0.5, (v.x * c - v.z * n) / 13 + 0.43]); put("desk", s, photo.deskMat); }
  // the prints of the tiles: painted by exp/table3d/paint.py, on paper with a narrow bare margin
  const T = 512, [tc, tx] = canvas(T * 4, T * 2), tiles = own(texture(tc));
  tx.drawImage(image, 0, 0); KINDS.forEach((_, i) => { tx.save(); tx.translate((i % 4 + 0.5) * T, (Math.floor(i / 4) + 0.5) * T); tx.scale(T / 2, T / 2); tx.beginPath(); hexPts(0.972).forEach(([a, b], q) => (q ? tx.lineTo(a, b) : tx.moveTo(a, b))); tx.closePath(); tx.lineWidth = 0.034; tx.strokeStyle = "#EFE5CC"; tx.stroke(); tx.restore(); });
  // w113 maps with water or fog between the land: those are tiles too. Three more prints, made the first time such a board is laid: water, the back of a tile that nobody has turned yet, and a lake
  let rows = 2; const hexLine = (x, r) => { x.beginPath(); hexPts(r).forEach(([a, b], q) => (q ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); };
  function more() {
    if (rows > 2) return; rows = 3; const [k, kx] = canvas(T * 4, T * 2); kx.drawImage(tc, 0, 0); tc.height = T * 3; tx.drawImage(k, 0, 0); const cell = (i, f) => { tx.save(); tx.translate((i % 4 + 0.5) * T, (Math.floor(i / 4) + 0.5) * T); tx.beginPath(); tx.rect(-T / 2, -T / 2, T, T); tx.clip(); tx.scale(T / 2, T / 2); f(tx); tx.restore(); };
    const sea = (x) => { x.fillStyle = "#2F7D8A"; x.fillRect(-1, -1, 2, 2); x.globalCompositeOperation = "overlay"; x.globalAlpha = 0.75; x.drawImage(image, 3 * T, T, T, T, -1, -1, 2, 2); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; // the blue of the ring: the painted water is grey, only its strokes are used
      x.lineWidth = 0.02; x.lineCap = "round"; x.strokeStyle = "rgba(238,244,232,.5)"; [[-0.42, -0.5], [0.36, -0.36], [-0.12, -0.02], [-0.55, 0.3], [0.48, 0.26], [0.02, 0.6]].forEach(([X, Z]) => { x.beginPath(); x.moveTo(X - 0.1, Z); x.quadraticCurveTo(X - 0.05, Z - 0.05, X, Z); x.quadraticCurveTo(X + 0.05, Z - 0.05, X + 0.1, Z); x.stroke(); }); };
    cell(7, (x) => { sea(x); hexLine(x, 0.975); x.lineWidth = 0.03; x.strokeStyle = "rgba(222,238,232,.5)"; x.stroke(); });
    cell(8, (x) => { x.fillStyle = "#7E97A1"; x.fillRect(-1, -1, 2, 2); const r = rng(5); [["#8AA2AB", 9, 0.34], ["#97AEB5", 8, 0.26], ["#A6BABF", 6, 0.18]].forEach(([c, n, s]) => { x.fillStyle = c; for (let i = 0; i < n; i += 1) { const X = r() * 1.7 - 0.85, Y = r() * 1.7 - 0.85, l = s * (1.1 + r() * 0.7); x.beginPath(); x.ellipse(X, Y, l, s * 0.42, 0, 0, TAU); x.ellipse(X - l * 0.3, Y - s * 0.26, l * 0.46, s * 0.36, 0, 0, TAU); x.ellipse(X + l * 0.32, Y - s * 0.18, l * 0.4, s * 0.3, 0, 0, TAU); x.fill(); } });
      hexLine(x, 0.86); x.lineWidth = 0.018; x.strokeStyle = "#E9E2CB"; x.globalAlpha = 0.75; x.stroke(); x.globalAlpha = 1; x.beginPath(); for (let i = 0; i < 16; i += 1) { const a = i / 16 * TAU - Math.PI / 2, l = i % 2 ? 0.075 : i % 4 ? 0.17 : 0.27; x[i ? "lineTo" : "moveTo"](Math.cos(a) * l, Math.sin(a) * l); } x.closePath(); x.fillStyle = "#EFE8D2"; x.fill(); x.beginPath(); x.arc(0, 0, 0.045, 0, TAU); x.fillStyle = "#5F7A85"; x.fill(); hexLine(x, 0.972); x.lineWidth = 0.034; x.strokeStyle = "#D9DCD0"; x.stroke(); });
    cell(9, (x) => { sea(x); [[0.42, "#DDC893"], [0.3, "#C9D6B4"], [0.2, "#7FB9B0"]].forEach(([w, c]) => { hexLine(x, 1); x.lineWidth = w; x.lineJoin = "round"; x.strokeStyle = c; x.stroke(); }); hexLine(x, 0.972); x.lineWidth = 0.034; x.strokeStyle = "#EFE5CC"; x.stroke(); });
    tiles.dispose(); tiles.needsUpdate = true;
  }
  const kindAt = (h) => (h.lake ? 9 : h.resource === "sea" ? 7 : h.resource === "fog" ? 8 : Math.max(0, KINDS.indexOf(h.resource)));
  const [water, wx] = canvas(T, T); wx.drawImage(image, 3 * T, T, T, T, 0, 0, T, T);
  const print = printCanvas(), prints = own(texture(print.c)), seaC = canvas(2048, 2048), seaT = own(texture(seaC[0])), tileMat = photo.material("print", tiles), seaMat = photo.material("print", seaT), printMat = photo.material("print", prints, { linen: 0.6 }), cardMat = photo.material("edge"), paintMat = photo.material("paint");
  const at = (k, w, h) => (v) => { const q = print.pos[k]; return [q[0] + (v.x / w * 0.5 + 0.5) * q[2], 1 - (q[1] + (v.z / h * 0.5 + 0.5) * q[3])]; };

  // ── the ring of sea ──
  let outline = [], ports = [], R0 = 6;
  let night = false, last = null; const DAY_SEA = col("#FFFFFF"), NIGHT_SEA = new Color(0.6, 0.72, 1.3), tone = () => (wet && night ? NIGHT_SEA : DAY_SEA); // lamplight is yellow and would turn a whole board of water green: green pieces drown in that
  let rob = null, wet = false, seaOf = null, broad = 0; // wet: water and fog are tiles here
  /** Harbour cards on a map with water tiles: in the middle of the water tile beside their coast; two that share one, and those at the rim of the board, get a place of their own (layCards). */
  function wetPorts(B, wide) {
    const water = (p) => B.edges[p.edgeId].hexIds.find((i) => B.hexes[i].resource === "sea"), n = {}; B.ports.forEach((p) => { const w = water(p); if (w != null) n[w] = (n[w] || 0) + 1; }); const alone = (p) => n[water(p)] === 1;
    const mid = B.ports.filter(alone).map((p) => { const [A, C] = B.edges[p.edgeId].nodes.map((i) => B.nodes[i]), w = B.hexes[water(p)], mx = (A.x + C.x) / 2, mz = (A.z + C.z) / 2, L = Math.hypot(w.x - mx, w.z - mz); return { type: p.type, A, C, mx, mz, nx: (w.x - mx) / L, nz: (w.z - mz) / L, x: w.x, z: w.z }; });
    const rim = layCards(B, B.hexes, wide, B.ports.filter((p) => water(p) == null), mid); return mid.concat(rim, layCards(B, B.hexes.filter((h) => h.resource !== "sea"), wide, B.ports.filter((p) => n[water(p)] > 1), mid.concat(rim)));
  }
  function sea(B) {
    const solid = wet ? B.hexes : B.hexes.filter((h) => !h.lake), dist = (x, z) => { let d = 99; for (const h of solid) d = Math.min(d, off(h, x, z)); return d; }, N = 720, wide = Math.max(Math.max(...solid.map((h) => Math.abs(h.x))) + S3 / 2, (Math.max(...solid.map((h) => Math.abs(h.z))) + 1) * 0.66 /* a long map stands smaller on the screen: more room beside it */), far = Math.max(...solid.map((h) => Math.hypot(h.x, h.z))) + 2.4;
    const ray = (a, w) => { const c = Math.cos(a), s = Math.sin(a); let t = far; while (t > 0 && dist(c * t, s * t) > w) t -= 0.05; for (let q = 0.05, i = 0; i < 6; i += 1) { q /= 2; t += dist(c * t, s * t) > w ? -q : q; } return t; };
    const inner = [], raw = [], outer = []; for (let i = 0; i < N; i += 1) { const a = i / N * TAU; inner.push(ray(a, 0.018)); raw.push(Math.min(ray(a, SEA), (wide + SIDE) / Math.max(1e-3, Math.abs(Math.cos(a))))); } for (let i = 0; i < N; i += 1) { let s = 0; for (let k = -14; k <= 14; k += 1) s += raw[(i + k + N) % N]; outer.push(s / 29); }
    const get = (l, a) => { const q = ((a / TAU) % 1 + 1) % 1 * N, i = Math.floor(q), f = q - i; return l[i % N] * (1 - f) + l[(i + 1) % N] * f; };
    outline = outer.filter((_, i) => i % 12 === 0).map((r, i) => { const a = i * 12 / N * TAU; return [Math.cos(a) * r, Math.sin(a) * r]; }); R0 = Math.max(...outer) + 0.1;
    // w110 a bay, a lake or a narrow neck: water that a ring round the land would leave open. Then the sea is one sheet that runs on under the tiles
    let open = false; for (let i = 0; i < N && !open; i += 9) { const a = i / N * TAU; for (let t = 0; t < inner[i] - 0.1 && !open; t += 0.15) open = dist(Math.cos(a) * t, Math.sin(a) * t) > 0.06; }
    // harbour cards lie on the ring, straight for the reader
    ports = wet ? wetPorts(B, broad = wide) : layCards(B, solid, wide);
    const P = ports.map((p) => Math.atan2(p.z, p.x)), gap = (a, b) => Math.abs(((a - b) % TAU + TAU * 1.5) % TAU - Math.PI), cuts = Array.from({ length: 6 }, (_, i) => { let best = 0, m = -1; for (let k = -20; k <= 20; k += 1) { const a = (i + 0.5) / 6 * TAU + k * 0.0145, q = Math.min(...P.map((b) => gap(a, b)), 0.3) - Math.abs(k) * 0.002; if (q > m) { m = q; best = a; } } return best; });
    // print: shallow water along the coast, deeper outwards, small waves, a jetty from each harbour card to its two corners
    const S = 2048, x = seaC[1], k = S / 2 / R0; x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = "#1F5C6B"; /* the deepest: the middle of a lake, further from the coast than the bands below */ x.fillRect(0, 0, S, S); x.setTransform(k, 0, 0, k, S / 2, S / 2); x.lineJoin = x.lineCap = "round";
    const coast = () => { x.beginPath(); solid.forEach((h) => { hexPts(1).forEach(([a, b], i) => (i ? x.lineTo(h.x + a, h.z + b) : x.moveTo(h.x + a, h.z + b))); x.closePath(); }); };
    { const stops = [[1.5, "#1F5C6B"], [1.0, "#2B707C"], [0.62, "#43888C"], [0.34, "#6BA59E"], [0.16, "#A3C4B0"], [0.08, "#DDD9BC"]].map(([w, c]) => [w, col(c)]); for (let i = 0; i < 40; i += 1) { const w = 1.5 - i / 39 * 1.42; let q = 0; while (q < stops.length - 2 && stops[q + 1][0] > w) q += 1; const [a, ca] = stops[q], [b, cb] = stops[q + 1]; coast(); x.lineWidth = w; x.strokeStyle = `#${ca.clone().lerp(cb, (a - w) / (a - b)).getHexString()}`; x.stroke(); } }
    { x.save(); x.globalCompositeOperation = "overlay"; x.globalAlpha = 0.7; const p = x.createPattern(water, "repeat"); x.scale(1 / 190, 1 / 190); x.fillStyle = p; x.fillRect(-R0 * 190, -R0 * 190, R0 * 380, R0 * 380); x.restore(); }
    const r = rng(77), free = (X, Z) => ports.every((p) => Math.abs(p.x - X) > 0.62 || Math.abs(p.z - Z) > 0.34); x.strokeStyle = "rgba(238,244,232,.5)"; x.lineWidth = 0.022;
    for (let i = 0, n = 0; i < 900 && n < 64; i += 1) { const a = r() * TAU, q = get(inner, a) + 0.26 + r() * 0.4, X = Math.cos(a) * q, Z = Math.sin(a) * q; if (q > get(outer, a) - 0.14 || !free(X, Z)) continue; n += 1; x.beginPath(); x.moveTo(X - 0.1, Z); x.quadraticCurveTo(X - 0.05, Z - 0.05, X, Z); x.quadraticCurveTo(X + 0.05, Z - 0.05, X + 0.1, Z); x.stroke(); }
    if (!wet) ports.forEach((p) => [p.A, p.C].forEach((n) => { const X = p.x + (n.x - p.x) * 0.2, Z = p.z + (n.z - p.z) * 0.2; [[0.185, "#4A3320", []], [0.135, "#F0D3A0", []], [0.135, "#B98E5C", [0.012, 0.06]]].forEach(([w, c, dash]) => { x.lineCap = "butt"; x.setLineDash(dash); x.beginPath(); x.moveTo(n.x, n.z); x.lineTo(X, Z); x.lineWidth = w; x.strokeStyle = c; x.stroke(); }); x.setLineDash([]); const L = Math.hypot(p.x - n.x, p.z - n.z) || 1, ex = n.x + (p.x - n.x) / L * 0.1, ez = n.z + (p.z - n.z) / L * 0.1; [[0.115, "#4A3320"], [0.085, "#FFF1CF"], [0.04, "#B98E5C"]].forEach(([r_, c]) => { x.beginPath(); x.arc(ex, ez, r_, 0, TAU); x.fillStyle = c; x.fill(); }); /* a landing stage at the corner itself */ }));
    x.beginPath(); for (let i = 0; i < N; i += 1) { const a = i / N * TAU, q = outer[i] - 0.055; if (i) x.lineTo(Math.cos(a) * q, Math.sin(a) * q); else x.moveTo(q, 0); } x.closePath(); x.lineWidth = 0.03; x.strokeStyle = "#F1E6CC"; x.stroke(); seaT.needsUpdate = true;
    // six pieces with a curved cut between them
    const top = new Sheet(), side = new Sheet(), h = THICK - 0.012, uv = (v) => [0.5 + v.x / R0 / 2, 0.5 - v.z / R0 / 2];
    if (open) { const g = cut(outer.map((q, i) => [Math.cos(i / N * TAU) * q, Math.sin(i / N * TAU) * q]), h, 0.008), m = M(0, DESK + 0.002, 0); top.add(g, m, tone(), uv, 0); side.add(g, m, edge(h), null, 1); } else cuts.forEach((c0, i) => {
      const c1 = cuts[(i + 1) % 6] + (i === 5 ? TAU : 0), sway = (c, t, s) => { const lo = get(inner, c), hi = get(outer, c); return [c + (Math.sin(t * TAU) * 0.075 + s * 0.012) / (lo + (hi - lo) * t), t]; }, pt = (a, q) => [Math.cos(a) * q, Math.sin(a) * q], line = [];
      const n = Math.round((c1 - c0) / TAU * N); for (let j = 1; j < n; j += 1) { const a = c0 + (c1 - c0) * j / n; line.push(pt(a, get(outer, a))); } for (let j = 10; j >= 0; j -= 1) { const [a, t] = sway(c1, j / 10, -1); line.push(pt(a, get(inner, a) * (1 - t) + get(outer, a) * t)); } for (let j = n - 1; j > 0; j -= 1) { const a = c0 + (c1 - c0) * j / n; line.push(pt(a, get(inner, a))); } for (let j = 0; j <= 10; j += 1) { const [a, t] = sway(c0, j / 10, 1); line.push(pt(a, get(inner, a) * (1 - t) + get(outer, a) * t)); }
      const g = cut(line, h, 0.008), m = M(0, DESK + 0.002, 0); top.add(g, m, tone(), uv, 0); side.add(g, m, edge(h), null, 1);
    });
    put("sea", top, seaMat); put("seaEdge", side, cardMat); photo.grow(R0 + 1.6); photo.focus(R0 - 0.4);
  }

  // ── cardboard on it ──
  let laid = "";
  const plank = cut(roundRect(0.5, 0.055, 0.012, 2), 0.02, 0.004);
  function boards(B) {
    const now = B.key + rob + (wet && night) + B.hexes.map((h) => h.resource + h.number).join(); if (now === laid) return; laid = now; // a road or a village changes nothing here
    const top = new Sheet(), side = new Sheet(), face = new Sheet(), g = cut(hexPts(0.989), THICK, 0.006), disc = new CylinderGeometry(DISC, DISC, 0.05, 56), plate = cut(roundRect(HW, HH, 0.09), 0.055, 0.008);
    B.hexes.filter((h) => wet || !h.lake /* there the water of the sheet under it shows */).forEach((h) => {
      const r = rng(h.id * 31 + 5), gone = h.id === rob, i = kindAt(h), flip = h.id % 2 ? -1 : 1, m = M(h.x + (r() - 0.5) * 0.012, DESK + 0.012, h.z + (r() - 0.5) * 0.012, (r() - 0.5) * 0.02);
      top.add(g, m, gone && h.number ? BLOCKED : i === 7 || i === 9 ? tone() : "#FFFFFF", (v) => [(i % 4 + 0.5 + v.x * flip * 0.5 * 0.99) / 4, 1 - (Math.floor(i / 4) + 0.5 + v.z * 0.5 * 0.99) / rows], 0); side.add(g, m, edge(THICK), null, 1);
      if (!h.number) return; const d = M(h.x + (r() - 0.5) * 0.02 - (gone ? 0.2 : 0), TOP + 0.025, h.z + 0.03 + (r() - 0.5) * 0.02 + (gone ? 0.12 : 0), (r() - 0.5) * 0.1); face.add(disc, d, (v, n) => (n.y > 0.9 ? (gone ? "#FFFFFF" : BRIGHT) : gone ? "#B8AE98" : "#D9CBA9"), (v) => (Math.abs(v.y - 0.025) < 1e-4 ? at(gone ? `x${h.number}` : h.number, DISC, DISC)(v) : [print.pos[2][0] + 0.002, 1 - print.pos[2][1] - 0.002]));
    });
    ports.forEach((p, i) => { const m = M(p.x, TOP - 0.012, p.z, (rng(i * 7 + 3)() - 0.5) * 0.08); face.add(plate, m, "#FFFFFF", at(p.type, HW, HH), 0); side.add(plate, m, "#D8C59C", null, 1); });
    if (wet) ports.forEach((p) => [p.A, p.C].forEach((n) => { const dx = n.x - p.x, dz = n.z - p.z, l = Math.hypot(dx, dz), a = 0.2, b = l - 0.1; side.add(plank, M(p.x + dx / l * (a + b) / 2, TOP - 0.004, p.z + dz / l * (a + b) / 2, -Math.atan2(dz, dx), [b - a, 1, 1]), "#C49A66"); })); // two planks from the card to its corners
    put("tiles", top, tileMat); put("tileEdge", side, cardMat); put("prints", face, printMat);
  }

  // ── painted wood ──
  const gabled = (w, wall, ridge, d, b = 0.018) => { const s = new Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, wall); s.lineTo(0, ridge); s.lineTo(-w / 2, wall); s.closePath(); const g = new ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2 }); g.translate(0, 0, -d / 2 + b); return g; };
  const turned = (pts, n = 30) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), n), bar = cut(roundRect(0.5, 0.075, 0.03, 3), 0.115, 0.02), house = gabled(0.34, 0.2, 0.38, 0.38), stack = cut(roundRect(0.045, 0.045, 0.012, 2), 0.22, 0.008);
  // a city: a long hall with a steep roof between two square towers, the left one tall, each under a pointed roof; two and a half times the ground of a village
  const spire = (w, h) => { const g = new ConeGeometry(w / Math.SQRT2, h, 4, 1).toNonIndexed(); g.rotateY(Math.PI / 4); g.translate(0, h / 2, 0); g.computeVertexNormals(); return g; }, block = (w, d, h) => cut(roundRect(w / 2, d / 2, 0.012, 2), h, 0.01), CITY = [[gabled(0.2, 0.2, 0.36, 0.46, 0.012), 0.03, 0, 0.02, Math.PI / 2], [block(0.23, 0.23, 0.46), -0.25, 0, 0], [block(0.29, 0.29, 0.03), -0.25, 0.455, 0], [spire(0.275, 0.42), -0.25, 0.483, 0, 0, 1], [block(0.185, 0.185, 0.3), 0.28, 0, 0.02], [block(0.235, 0.235, 0.028), 0.28, 0.295, 0.02], [spire(0.222, 0.3), 0.28, 0.321, 0.02, 0, 1]] /* the last number: a pointed roof, painted a shade lighter */;
  const robber = turned([[0.001, 0], [0.2, 0], [0.21, 0.02], [0.21, 0.06], [0.19, 0.085], [0.165, 0.1], [0.135, 0.3], [0.1, 0.5], [0.085, 0.58], [0.135, 0.6], [0.14, 0.625], [0.09, 0.645], [0.125, 0.69], [0.142, 0.76], [0.13, 0.84], [0.085, 0.92], [0.035, 1], [0.001, 1.03]]);
  // a thin light edge on every piece, as where paint wears off, and a pale foot under it: it stands apart from forest and brick, also for who sees no difference between red and green
  const CREAM = col("#FFF6E2"), worn = (c, ax) => { const e = c.clone().lerp(CREAM, 0.72); return (v, n) => { const a = Math.abs(n[ax]); return a > 0.08 && a < 0.97 ? e : c; }; }, foot = (w, d) => cut(roundRect(w / 2 + 0.026, d / 2 + 0.026, 0.03, 3), 0.016, 0.004), houseFoot = foot(0.34, 0.38), barFoot = cut(roundRect(0.5, 0.101, 0.03, 3), 0.016, 0.004), ridge = cut(roundRect(0.013, 0.185, 0.008, 2), 0.014, 0.004), CITY_FOOT = [[foot(0.46, 0.2), 0.03, 0.02], [foot(0.23, 0.23), -0.25, 0], [foot(0.185, 0.185), 0.28, 0.02]];
  // w113 a ship: a hull with a raised bow, a mast and one full sail. The pirate has the same one, larger and dark
  const slab = (draw, d, b) => { const s = new Shape(); draw(s); const g = new ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2 }); g.translate(0, 0, -d / 2 + b); return g; };
  const hull = slab((s) => { s.moveTo(-0.32, 0.15); s.quadraticCurveTo(-0.27, 0, -0.14, 0); s.lineTo(0.15, 0); s.quadraticCurveTo(0.31, 0.03, 0.37, 0.19); s.quadraticCurveTo(0.2, 0.12, 0, 0.12); s.quadraticCurveTo(-0.2, 0.12, -0.32, 0.15); s.closePath(); }, 0.15, 0.014), sail = slab((s) => { s.moveTo(-0.2, 0.2); s.lineTo(0.23, 0.2); s.quadraticCurveTo(0.25, 0.43, 0.03, 0.58); s.quadraticCurveTo(-0.01, 0.36, -0.2, 0.2); }, 0.05, 0.01), mast = cut(roundRect(0.02, 0.02, 0.006, 2), 0.5, 0.004), shipFoot = cut(roundRect(0.24, 0.1, 0.05, 3), 0.014, 0.004);
  // you look down on the table steeply: a ship leans back a little, so that you see its hull and sail from the side, and a pale rim goes round both
  const LEAN = new Matrix4().makeTranslation(0, 0.05, 0.05).multiply(new Matrix4().makeRotationX(-0.62)), rimOf = (cx, cy, kx, ky) => new Matrix4().makeTranslation(cx * (1 - kx), cy * (1 - ky), -0.012).multiply(new Matrix4().makeScale(kx, ky, 0.8)), HULL_RIM = rimOf(0.02, 0.08, 1.07, 1.24), SAIL_RIM = rimOf(0.02, 0.36, 1.17, 1.17);
  const ship = (s, m0, c, wood, light) => { s.add(shipFoot, m0, light); const m = m0.clone().multiply(LEAN); s.add(hull, m.clone().multiply(HULL_RIM), CREAM); s.add(sail, m.clone().multiply(SAIL_RIM), CREAM); s.add(hull, m, worn(wood, "z")); s.add(mast, m.clone().multiply(M(-0.01, 0.1, 0)), light); s.add(sail, m, worn(c, "z")); };
  // ── the season, beside the board ──
  const season = THINGS[look3d()?.id] || null; let decor = [];
  function* dress() { if (!season) return; const s = new Sheet(), f = yield* lay(s, decor, night, DESK); photo.candle(f); put("season", s, cardMat); photo.bake(); }
  const span = (V, d) => { const l = [[-1, 0], [1, 0], [0, 1], [0, -1]].map(([a, b]) => V.project([d.x + a * d.r, DESK, d.z + b * d.r])).concat([V.project([d.x, DESK + d.h, d.z])]), X = l.map((p) => p[0]), Y = l.map((p) => p[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };
  /** The paint of a player: by day a lighter green, by lamplight a deeper blue than the page has. */
  const paint = (hex, sail) => { const c = col(hex), q = c.getHSL({}, SRGBColorSpace), blue = q.h > 0.53 && q.h < 0.7, green = q.h > 0.38 && q.h < 0.5; if (night && blue && sail) c.setHSL(q.h, q.s, Math.min(0.68, q.l * 1.25), SRGBColorSpace); /* a thin sail turned from the lamp would be black on the water */ else if (night && blue) c.setHSL(q.h + 0.012, Math.min(1, q.s * 1.15), q.l * 0.78, SRGBColorSpace); else if (!night && green) c.setHSL(q.h, q.s * 0.94, q.l + 0.075, SRGBColorSpace); return c; };
  function pieces(B, yaw, chosen) {
    last = [B, yaw, chosen]; const s = new Sheet(), base = (o) => paint(B.seats[o].base);
    B.edges.filter((e) => e.owner != null && e.ship).forEach((e) => { const [A, C] = e.nodes.map((i) => B.nodes[i]), a = -Math.atan2(C.z - A.z, C.x - A.x), c = paint(B.seats[e.owner].base, true); ship(s, M((A.x + C.x) / 2, TOP, (A.z + C.z) / 2, Math.abs(Math.cos(a)) < 0.1 ? 1.0 /* on an upright side a little across it: end-on you would hardly see a ship */ : a > Math.PI / 2 ? a - Math.PI : a <= -Math.PI / 2 ? a + Math.PI : a /* the bow to the right */, 0.98), c, c, CREAM); });
    { const q = B.pirate != null && B.hexes[B.pirate]; if (q) { const by = ports.filter((p) => Math.hypot(p.x - q.x, p.z - q.z) < 0.5).length; ship(s, M(q.x, TOP, q.z - (by ? 0.52 : 0), 0.12, by ? 1.2 : 1.65), col("#2A211D"), col("#3A2A22"), col("#D8B27A")); } }
    B.edges.filter((e) => e.owner != null && !e.ship).forEach((e) => {
      const [A, C] = e.nodes.map((i) => B.nodes[i]), dx = C.x - A.x, dz = C.z - A.z, len = Math.hypot(dx, dz), room = (n) => (n.structure === "city" ? 0.25 : n.structure ? 0.21 : 0.1), a = room(A), b = len - room(C), t = (a + b) / 2 / len, L = b - a; const at0 = M(A.x + dx * t, TOP, A.z + dz * t, -Math.atan2(dz, dx) + (rng(e.id + 9)() - 0.5) * 0.06, [L, 1, 1]); s.add(barFoot, at0.clone().multiply(M(0, 0, 0, 0, [1 + 0.05 / L, 1, 1])), CREAM); s.add(bar, at0, worn(base(e.owner), "y"));
    });
    B.nodes.filter((n) => n.structure).forEach((n) => {
      const own_ = base(n.owner), dim = Math.max(0, 1 - (own_.r * 0.2126 + own_.g * 0.7152 + own_.b * 0.0722) / 0.16), c = n.structure === "city" ? own_.clone().multiplyScalar(1 + 0.7 * dim).lerp(col("#FFF3DC"), 0.03 * dim) : own_ /* a city shows more of its sides than of its top: dark colours get lighter paint, so that it reads as the colour of its roads */, city = n.structure === "city", at0 = M(n.x, TOP, n.z, yaw + turnOf(n, city), city ? 0.9 : 1), seed = s.seed;
      if (city) { CITY_FOOT.forEach(([g, x, z]) => s.add(g, at0.clone().multiply(M(x, 0, z)), CREAM)); CITY.forEach(([g, x, y, z, w = 0, roof], i) => s.add(g, at0.clone().multiply(M(x, y, z, w)), roof ? c.clone().lerp(col("#FFF3DC"), 0.12) : i === 2 || i === 5 ? c.clone().lerp(CREAM, 0.72) /* the light rim under each pointed roof */ : worn(c, i ? "y" : "z"))); } else { s.add(houseFoot, at0, CREAM); s.add(house, at0, worn(c, "z")); s.add(ridge, at0.clone().multiply(M(0, 0.374, 0)), c.clone().lerp(CREAM, 0.72)); s.add(stack, at0.clone().multiply(M(0.09, 0.2, -0.09)), worn(c, "y")); }
    });
    rob = chosen ?? B.robber; const h = B.hexes[rob]; if (h && isLand(h)) s.add(robber, M(h.x + 0.42, TOP, h.z - 0.36, 0, [1.15, 0.92, 1.15]), (v) => (v.y > 0.585 && v.y < 0.64 || v.y > 0.05 && v.y < 0.09 ? "#D8B27A" : "#241B18")); /* dark, with two bands of bare wood; behind the number, never on it */
    put("wood", s, paintMat); photo.bake();
  }
  // ── the dice ──
  const dieGeo = (() => { const g = new BoxGeometry(DIE, DIE, DIE, 14, 14, 14).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, r = 0.075, q = new Vector3(), c = new Vector3(), k = HALF - r; for (let i = 0; i < p.count; i += 1) { q.fromBufferAttribute(p, i); c.set(...[q.x, q.y, q.z].map((v) => Math.min(k, Math.max(-k, v)))); q.sub(c).normalize(); n.setXYZ(i, q.x, q.y, q.z); q.multiplyScalar(r).add(c); p.setXYZ(i, q.x, q.y, q.z); } return new Sheet().add(g, null, "#FFFFFF").build(); })();
  const dice = [0, 1].map((i) => { const u = { uHalf: { value: HALF }, uTurn: { value: new Matrix3() }, uPips: { value: [1, 6, 2, 5, 3, 4] } }, m = own(photo.material("die", null, { uniforms: u })), e = new Mesh(dieGeo, m); e.frustumCulled = false; e.visible = false; e.name = `die${i}`; scene.add(e); return { e, u }; });
  let act = null; const reach = (x, z) => { const a = ((Math.atan2(z, x) / TAU) % 1 + 1) % 1 * outline.length, p = outline[Math.floor(a) % outline.length]; return p ? Math.hypot(...p) : 0; }, qa = new Quaternion(), qb = new Quaternion();
  const pose = (t) => { const F = act.t.frames, s = Math.min(F.length - 1, t * 120), i = Math.floor(s), f = s - i, A = F[i], B1 = F[Math.min(F.length - 1, i + 1)]; dice.forEach((d, k) => { const a = A[k], b = B1[k]; d.e.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f); qa.set(a[3], a[4], a[5], a[6]); qb.set(b[3], b[4], b[5], b[6]); d.e.quaternion.copy(qa.slerp(qb, f)); d.e.updateMatrixWorld(); d.u.uTurn.value.setFromMatrix4(d.e.matrixWorld); }); photo.bake(); };
  /** Is a die there in the way: over the board, or low over the sea at its rim? */
  const inWay = (x, y, z) => { if (decor.some((d) => y < DESK + d.h && Math.hypot(x - d.x, z - d.z) < d.r + 0.1)) return true; const r = reach(x, z) - Math.hypot(x, z); return r > 0 && y < TOP + 0.06 || r > SEA && y < TOP + 0.75; };
  /** Throws the dice for [d1, d2] in at most ms; still: they lie there at once. onLand: the first one touches the table. False if there is no throw. */
  function roll(t, two, ms, { still = false, onLand } = {}) { if (!t) return false; act = { t, k: Math.max(1, t.end * 1000 / ms), at: performance.now(), onLand }; t.pips(two).forEach((p, i) => { dice[i].u.uPips.value = p; dice[i].e.visible = true; }); if (still) { pose(99); act = null; return true; } pose(0); return true; }
  /** The next picture of the throw; false when the dice lie still. */
  function rolling(now) { if (!act) return false; const t = Math.max(0, now - act.at) / 1000 * act.k; if (act.onLand && t >= act.t.first) { act.onLand(); act.onLand = null; } pose(t); if (t >= act.t.end) act = null; return true; }
  return {
    /** The things of the season get their places: after the dice, clear of all in no (boxes in px). keep(V): the boxes they take. */
    *adorn(V, no) { if (!season) return; const signs = ports.map((p) => { const l = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => V.project([p.x + a * HW, TOP + 0.05, p.z + b * HH])), X = l.map((q) => q[0]), Y = l.map((q) => q[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; }); decor = yield* findPlaces(season, V, [...no, ...signs], reach, DESK); decor.forEach((d) => photo.grow(Math.max(photo.R, Math.hypot(d.x, d.z) + d.r + 0.1))); yield* dress(); },
    keep: (V) => decor.map((d) => span(V, d)), get decor() { return decor; },
    inWay, floor: DESK, rest: (seed, room) => atRest({ seed, room, floor: DESK }), roll, rolling, reach, dice, clearDice() { act = null; dice.forEach((d) => { d.e.visible = false; }); photo.bake(); }, get busy() { return !!act; }, seek(t) { act.at = performance.now() - t * 1000 / act.k; pose(t); } /* a chosen moment of the throw (tests, pictures) */,
    get ports() { return ports; }, set(B, yaw, reshaped, chosen) { if (reshaped) { laid = ""; if (wet && seaOf === B.key) ports = wetPorts(B, broad); /* a tile was turned: the sea round the board stays */ else { wet = B.hexes.some((h) => h.resource === "sea" || h.resource === "fog"); if (wet) more(); sea(B); seaOf = B.key; } } rob = chosen ?? B.robber; boards(B); pieces(B, yaw, chosen); },
    /** Only the pieces; with a tile chosen for the robber its number moves aside too. */
    pieces(B, yaw, chosen) { rob = chosen ?? B.robber; boards(B); pieces(B, yaw, chosen); }, get signs() { return ports.map((p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p.x + a * HW, TOP + 0.05, p.z + b * HH])); }, get outline() { return outline.map(([x, z]) => [x, TOP - 0.02, z]).concat(ports.flatMap((p) => [[p.x - 0.44, TOP, p.z], [p.x + 0.44, TOP, p.z]])); },
    photo, light(on) { const turned_ = night !== !!on; night = !!on; photo.light(night); if (turned_ && last) { if (wet) { boards(last[0]); const a = meshes.sea?.geometry.attributes.color, c = tone(); if (a) { for (let i = 0; i < a.count; i += 1) a.setXYZ(i, c.r, c.g, c.b); a.needsUpdate = true; } } pieces(...last); } if (turned_ && decor.length) for (const _ of dress()); },
    free() { Object.values(meshes).forEach((m) => m.geometry.dispose()); photo.free(); },
  };
}
