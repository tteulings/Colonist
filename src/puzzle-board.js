// v2.0.19 DAILY PUZZLE on the REAL board: the game's own board renderer (src/themes/board-renderer.js: the illustrated tiles, number tokens,
// harbours with boats, the real settlement / city / road pieces, the robber, the sea) draws the puzzle position into the puzzle card's canvas.
// It is a second SvgBoardRenderer on a small game-shaped object built from the bank (the shared geometry + this puzzle's tiles, harbours and pieces),
// so the live game is never touched. The board is fitted to its content (tiles + harbour pills and boats), taps go through the game's own
// picking (findNodeAt / findEdgeAt / findHexAt with its finger-sized reach), and the option markers are a thin SVG layer on top (screen px).
//   new PuzzleBoard(game, bank, p) · mount(wrap) · optionAt(clientX, clientY, cis) -> ci | null · marks(markers, sel) · screenOf(focus) · stop()
//   w48 ghost({ f, piece, label } | null): a see-through piece (settlement, city, road, robber) with its label pill on an option's spot, on its own layer (svg.pz-gl, under the
//   markers) so it glides from spot to spot (a CSS transform, 150 ms; none under prefers-reduced-motion) while a finger drags over the options.
import { SvgBoardRenderer } from "./themes/board-renderer.js";
import { THEMES } from "./themes/manager.js";
import { puzzleGame } from "./puzzle.js";

const BEST = "var(--q-best, #2B8A4C)";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const f1 = (v) => (+v).toFixed(1);
const house = (col) => `<path d="M-9,7 V-1 L0,-9 L9,-1 V7 Z" fill="${col}" stroke="#fff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke"/>`;
const city = (col) => `<path d="M-11,8 V-2 H-3 V-8 L3,-13 L9,-8 V-2 H11 V8 Z" fill="${col}" stroke="#fff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke"/>`;

export { puzzleGame }; // w55 the game-shaped position now lives in src/puzzle.js (pure: the difficulty reads the board too)

/** the box (world px) of everything the renderer draws: the land tiles and every harbour pill with its boat (r: the renderer, for its harbour layout) */
function boxOf(g, r) {
  const G = g.geometry, u = G.hexSize / 100, xs = [], ys = [];
  G.hexes.forEach((h) => { if (h.resource === "sea") return; h.corners.forEach((c) => { xs.push(c.x); ys.push(c.y); }); });
  let pd = []; try { pd = r.portData(); } catch (_) { /* no harbours */ }
  pd.forEach(({ badge: q }) => [q, q.ship].forEach((b) => { if (!b) return; xs.push(G.centerX + (b.x - b.w / 2) * u, G.centerX + (b.x + b.w / 2) * u); ys.push(G.centerY + (b.y - b.h / 2) * u, G.centerY + (b.y + b.h / 2) * u); }));
  const m = G.hexSize * 0.12; // the beach round the island
  return { minX: Math.min(...xs) - m, maxX: Math.max(...xs) + m, minY: Math.min(...ys) - m, maxY: Math.max(...ys) + m };
}

const wrap3 = (b) => !!b.wrap?.classList.contains("b3d-in"); // the drawn board lies hidden under the 3D one: no pictures of it

export class PuzzleBoard {
  constructor(game, bank, p) {
    this.game = game;
    this.g = puzzleGame(bank, p);
    const T = game.theme?.canvasArt ? game.theme : THEMES.A; // (Classic draws with the legacy game canvas code: the puzzle uses the Sunny art then)
    this.r = new SvgBoardRenderer(this.g, T); this.g.theme ||= T;
    this.g._tapK = () => this.S; // the game's own picking (optionAt) asks how large the board is under a finger
    this.raf = 0; this.wrap = null; this.ro = null;
  }
  /** draw into a fresh .pz-board element (a canvas + the marker layer), sized to its width; keeps drawing until the element leaves the page */
  mount(wrap) {
    this.wrap = wrap;
    const cv = wrap.querySelector("canvas"), g = this.g;
    const B = this.box || (this.box = boxOf(g, this.r)), pad = 6;
    const w = Math.max(200, Math.round(wrap.clientWidth || 320)), h = Math.min(Math.round((w - 2 * pad) * (B.maxY - B.minY) / (B.maxX - B.minX) + 2 * pad), Math.max(240, Math.round(Math.min((window.innerHeight || 800) * 0.5, (typeof this.maxH === "function" ? this.maxH(w) : this.maxH) ?? Infinity)))); // w53 maxH (the host): what leaves the first rows above the bar // w53 a tall map (the Isthmus) at most half the screen high: the strip stays above the bar
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    wrap.style.height = `${h}px`;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    g.ctx = cv.getContext("2d"); g.boardWidth = w; g.boardHeight = h; g.pixelRatio = dpr;
    const scale = Math.min((w - 2 * pad) / (B.maxX - B.minX), (h - 2 * pad) / (B.maxY - B.minY)); // fit to content, like the game's fit zoom: the whole board, harbours and boats included
    g.view = { scale, offsetX: w / 2 - ((B.minX + B.maxX) / 2) * scale, offsetY: h / 2 - ((B.minY + B.maxY) / 2) * scale };
    g._fitScale = g.view.scale;
    wrap.querySelectorAll("svg.pz-mk, svg.pz-gl").forEach((svg) => svg.setAttribute("viewBox", `0 0 ${w} ${h}`));
    this.w = w; this.h = h;
    this.game._b3d?.lend?.(cv, w, h, { g, up: () => this.onResize?.() }); // w111 in the chosen 3D style: the 3D board comes into this box
    this.r.requestDraw();
    this.loop();
    if (!this.ro && typeof ResizeObserver === "function") {
      let last = w;
      this.ro = new ResizeObserver(() => { const nw = Math.round(this.wrap?.clientWidth || 0); if (nw && Math.abs(nw - last) > 2 && this.wrap?.isConnected) { last = nw; this.mount(this.wrap); this.onResize?.(); } });
    }
    if (this.ro) { this.ro.disconnect(); this.ro.observe(wrap); }
  }
  loop() {
    if (this.raf) return;
    const step = (now) => {
      this.raf = 0;
      if (!this.wrap?.isConnected) { this.ro?.disconnect(); return; }
      this.stood();
      if (!wrap3(this)) try { this.r.frame(now); } catch (e) { console.warn("puzzle board", e); }
      if (this.r.layer && this.wrap.dataset.baked !== "1") this.wrap.dataset.baked = "1";
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  /** w111 where the board stood in each picture, while the page scrolls (choosing an option scrolls its row clear of the bar) */
  stood() { const r = this.wrap.getBoundingClientRect(), l = (this.trail ||= []), q = l.at(-1); if (!q || Math.abs(q.x - r.left) + Math.abs(q.y - r.top) > 0.5) { l.push({ t: performance.now(), x: r.left, y: r.top }); if (l.length > 90) l.shift(); } }
  /** How far the board has moved since the moment t (an event's timeStamp): a busy phone hears of a finger some pictures late, and it aimed at the board it saw */
  slid(t) { if (!this.wrap || !(t > 0)) return [0, 0]; const r = this.wrap.getBoundingClientRect(), q = this.trail?.findLast((p) => p.t <= t); return q ? [r.left - q.x, r.top - q.y] : [0, 0]; }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; this.ro?.disconnect(); this.wrap = null; }

  /** w111 the 3D board, while it shows this puzzle */
  get v3() { const v = this.game._b3d; return v?.lent?.up && v.lent.of?.g === this.g ? v : null; }
  /** css px per world unit, on the board that is up */
  get S() { return this.v3?.lentScale ?? this.g.view.scale; }
  /** world -> css px inside the board */
  xy(p) { const q = this.v3?.lentAt(p); if (q) return q; const V = this.g.view; return [p.x * V.scale + V.offsetX, p.y * V.scale + V.offsetY]; }
  /** where an option's marker sits: { x, y, kind: node | edge | hex, a, b (edge ends) } (a road toward a spot: its road) */
  screenOf(f) {
    if (!f) return null;
    const G = this.g.geometry;
    if (f.edge != null && G.edges[f.edge]) {
      const [a, b] = G.edges[f.edge].nodes.map((n) => this.xy(G.nodes[n]));
      return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, kind: "edge", a, b };
    }
    const nid = f.city ?? f.node;
    if (nid != null && G.nodes[nid]) { const [x, y] = this.xy(G.nodes[nid]); return { x, y, kind: "node", city: f.city != null }; }
    if (f.hex != null && G.hexes[f.hex]) { const [x, y] = this.xy(G.hexes[f.hex].center); return { x, y, kind: "hex", r: G.hexSize * this.S }; }
    return null;
  }
  /** the option under a tap (the game's own picking and reach), among the shown options cis (with their focus) */
  optionAt(clientX, clientY, opts) {
    const cv = this.wrap?.querySelector("canvas"); if (!cv) return null;
    const rc = cv.getBoundingClientRect(), V = this.g.view;
    let x = ((clientX - rc.left) / rc.width * this.w - V.offsetX) / V.scale, y = ((clientY - rc.top) / rc.height * this.h - V.offsetY) / V.scale, q3 = this.v3?.lentFrom(clientX, clientY); if (q3) ({ x, y } = q3);
    const at = opts.map(({ ci, f }) => ({ ci, s: this.screenOf(f), f })).filter((o) => o.s);
    const G = this.game, g = this.g;
    const byNode = new Map(at.filter((o) => o.s.kind === "node").map((o) => [o.f.city ?? o.f.node, o.ci]));
    const byEdge = new Map(at.filter((o) => o.s.kind === "edge").map((o) => [o.f.edge, o.ci]));
    const byHex = new Map(at.filter((o) => o.s.kind === "hex").map((o) => [o.f.hex, o.ci]));
    if (byNode.size && G.findNodeAt) { const id = G.findNodeAt.call(g, x, y, (i) => byNode.has(i)); if (id != null) return byNode.get(id); }
    if (byEdge.size && G.findEdgeAt) { const id = G.findEdgeAt.call(g, x, y, (i) => byEdge.has(i)); if (id != null) return byEdge.get(id); }
    if (byHex.size && G.findHexAt) { const id = G.findHexAt.call(g, x, y); if (id != null && byHex.has(id)) return byHex.get(id); }
    return null;
  }

  /** w53 the number tokens on screen: [{ x, y, r }] (css px inside the board), for keeping letters and pills off them */
  tokens() {
    const R = this.r, T = R.theme || {}, s = T.tokenStyle || { r: 15 }, G = this.g.geometry, u = G.hexSize / 100;
    let ts = 1.38; try { ts = R.tokenScale; } catch (_) { /* default */ }
    const out = G.hexes.filter((h) => h.number && h.resource !== "sea").map((h) => { const [x, y] = this.xy({ x: h.center.x, y: h.center.y + (T.tokenDy || 0) * u }); return { x, y, r: s.r * ts * u * this.S }; });
    const v = this.v3; if (v && !v.board.table) { const r = Math.max(9.6, Math.min(23, 0.3 * v.board.ppu)) * 0.8; out.length = 0; G.hexes.forEach((h) => { if (!h.number || h.resource === "sea") return; const [a, b] = v.mod.toBoard(this.g, h.center.x, h.center.y), [x, y] = v.board.project(a, v.board._.TOP + 0.05, b); out.push({ x, y, r }); }); } // w111 the numbers of the 3D world: in the middle of the tile, in their own size (src/board3d/labels.js), not where a drawn theme puts them
    const rb = this.g.robberHexId != null ? G.hexes[this.g.robberHexId] : null; // w53 the robber is kept free of letters and pills like a token
    if (rb) { const ex = (ts - 1) * s.r, [x, y] = this.xy({ x: rb.center.x + ((T.robberDx ?? 46) + ex) * u, y: rb.center.y + ((T.robberDy ?? -12) - 6) * u }); out.push({ x, y, r: 24 * u * this.S, rob: true }); }
    return out;
  }
  /** w53 the players' pieces on screen as circles (css px): settlements and cities, and three points along each road; the option spots themselves are left out
   *  (skip: their focuses), so a letter can still sit on its own spot */
  pieces(skip = []) {
    const G = this.g.geometry, H = G.hexSize * this.S, out = [];
    const sn = new Set(skip.map((f) => f?.node ?? f?.city).filter((x) => x != null)), se = new Set(skip.map((f) => f?.edge).filter((x) => x != null));
    G.nodes.forEach((n, id) => { if (!n.structure || sn.has(id)) return; const [x, y] = this.xy({ x: n.x, y: n.y }); out.push({ x, y: y - 0.08 * H, r: (n.structure === "city" ? 0.32 : 0.26) * H, pc: 1 }); });
    G.edges.forEach((e, id) => { if (e.owner == null || se.has(id)) return; const a = G.nodes[e.nodes[0]], b = G.nodes[e.nodes[1]]; if (!a || !b) return;
      for (const t of [0.3, 0.5, 0.7]) { const [x, y] = this.xy({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); out.push({ x, y, r: 0.08 * H, pc: 2 }); } });
    return out;
  }
  /** w53 the harbour pills and boats on screen: [{ x0, x1, y0, y1 }] (css px), kept free of letters and pills too */
  ports() {
    const b3 = this.v3?.board; if (b3) { const px = (x, y, z) => b3.project(x, y, z); // the signs of the 3D board hang elsewhere than the drawn ones
      return b3.table ? b3.table.signs.map((l) => { const q = l.map((p) => px(...p)), X = q.map((p) => p[0]), Y = q.map((p) => p[1]); return { x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y) }; })
        : b3.life.signs.map((s) => { const [x, y] = px(s.x, 0.35, s.z), hh = Math.max(7.4, Math.min(17, 0.19 * b3.ppu)), h = hh + 1.5, w = hh * (s.type === "any" ? 1.8 : 2.55) + 1.5; return { x0: x - w, x1: x + w, y0: y - h, y1: y + h }; }); }
    const G = this.g.geometry, u = G.hexSize / 100, out = [];
    let pd = []; try { pd = this.r.portData(); } catch (_) { return out; }
    pd.forEach(({ badge: q }) => [q, q?.ship].forEach((b) => { if (!b) return; const [x0, y0] = this.xy({ x: G.centerX + (b.x - b.w / 2) * u, y: G.centerY + (b.y - b.h / 2) * u }), [x1, y1] = this.xy({ x: G.centerX + (b.x + b.w / 2) * u, y: G.centerY + (b.y + b.h / 2) * u }); out.push({ x0, x1, y0, y1 }); }));
    return out;
  }
  /** w53 r6 the harbours' piers (the thin poles from a pill to its two corners), as screen segments [x1, y1, x2, y2], the last 9 px at the corner left out (an option's letter may sit on its corner) */
  poles() {
    const G = this.g.geometry, u = G.hexSize / 100, out = [];
    let pd = []; try { pd = this.r.portData(); } catch (_) { return out; }
    const P = (q) => this.xy({ x: G.centerX + (q.x ?? q[0]) * u, y: G.centerY + (q.y ?? q[1]) * u });
    pd.forEach(({ badge: q }) => (q?.piers || []).forEach(([c, e, kn]) => {
      const pts = [P(c), ...(kn ? [P(kn)] : []), P(e)];
      for (let i = 0; i + 1 < pts.length; i++) { let [x1, y1] = pts[i]; const [x2, y2] = pts[i + 1];
        if (i === 0) { const L = Math.hypot(x2 - x1, y2 - y1); if (L <= 9) continue; x1 += ((x2 - x1) * 9) / L; y1 += ((y2 - y1) * 9) / L; }
        out.push({ seg: [x1, y1, x2, y2] }); }
    }));
    return out;
  }
  /** w53 the outward direction at a point (away from the island's middle: toward the sea) */
  outward(x, y) { const [cx, cy] = this.xy({ x: this.g.geometry.centerX, y: this.g.geometry.centerY }); const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; }
  /** w53 a label pill (w x h) beside a spot (s.x, s.y; rr its radius): the free place closest to the sea, off the number tokens and the letters (avoid: [{x, y, r}] circles and
   *  [{x0, x1, y0, y1}] boxes), inside the board. Returns its centre and box. */
  placePill(s, rr, w, h, avoid, soft = [], maxFar = 72, lineHard = true) { // (w53 r6 soft: the letters, kept a little further from the pill where it can, so a crowded corner reads as one ring, one pill)
    const [ox, oy] = this.outward(s.x, s.y), gap = 5, tries = [];
    for (const far of [0, 3, 6, 10, 15, 21, 28, 36, 46, 58, 72, 90, 110].filter((f) => f <= maxFar)) for (let k = 0; k < 24; k++) { // (a crowded spot: a little further out, never on a token)
      const a = (k * Math.PI) / 12, ux = Math.cos(a), uy = Math.sin(a);
      const ex = Math.abs(ux) * (w / 2) + Math.abs(uy) * (h / 2); // (from the pill's middle to its edge along u, roughly)
      const x = s.x + ux * (rr + gap + far + ex), y = s.y + uy * (rr + gap + far + h / 2 + Math.abs(ux) * 2);
      tries.push({ x, y, far, pref: -(ux * ox + uy * oy) + far / 4 });
    }
    let best = null;
    for (const t of tries) {
      const x = Math.max(w / 2 + 2, Math.min(this.w - w / 2 - 2, t.x)), y = Math.max(h / 2 + 2, Math.min(this.h - h / 2 - 2, t.y));
      const b = { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 };
      let hit = 0, cross = 0;
      for (const q of avoid) {
        if (q.bd != null) { const g = Math.max(b.x0 - q.x - q.r, q.x - q.r - b.x1, b.y0 - q.y - q.r, q.y - q.r - b.y1); if (g < 3) hit += 3 - g + 4; continue; } // w53 r8 a letter: 3 px clear of the pill's box, its corners too
        if (q.r != null) { const nx = Math.max(b.x0, Math.min(q.x, b.x1)), ny = Math.max(b.y0, Math.min(q.y, b.y1)), d = Math.hypot(q.x - nx, q.y - ny); if (d < q.r + 3) { if (q.pc === 2) cross += (q.r + 3 - d) * 0.6 + 1; else hit += q.r + 3 - d + 4; } } // (w53 r7 a thin road under the pill: allowed, at a cost)
        else { const ix = Math.min(b.x1, q.x1) - Math.max(b.x0, q.x0), iy = Math.min(b.y1, q.y1) - Math.max(b.y0, q.y0); if (ix > 0 && iy > 0) hit += Math.min(ix, iy) + 4; }
      }
      { // w53 r7 the leader line (drawn when the pill sits more than 4 px out) never crosses a number token, a piece or a ring, and keeps 4 px from every letter
        const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, te = Math.min(Math.abs(ux) > 1e-6 ? w / 2 / Math.abs(ux) : 1e9, Math.abs(uy) > 1e-6 ? h / 2 / Math.abs(uy) : 1e9), a0 = rr + 3.5, a1 = d - te;
        if (a1 - a0 > 4) { const x1 = s.x + ux * a0, y1 = s.y + uy * a0, sx = ux * (a1 - a0), sy = uy * (a1 - a0), L2 = sx * sx + sy * sy || 1;
          for (const q of avoid) { if (q.r == null || q.r < 6 || q.pc === 2) continue; const lt = q.bd != null || q.key != null, m = lt ? 4 : 1;
            if (!lt && Math.hypot(q.x - s.x, q.y - s.y) <= rr + 2) continue; // (its own piece, inside the ring)
            const u = Math.max(0, Math.min(1, ((q.x - x1) * sx + (q.y - y1) * sy) / L2)), dd = Math.hypot(x1 + u * sx - q.x, y1 + u * sy - q.y);
            if (dd < q.r + m) { if (lineHard) hit += q.r + m - dd + 2; else cross += q.r + m - dd + 2; } } } }
      const moved = Math.hypot(x - t.x, y - t.y); // (pushed back inside the board: it may now sit on the spot)
      let near = 0; for (const q of soft) { const nx = Math.max(b.x0, Math.min(q.x, b.x1)), ny = Math.max(b.y0, Math.min(q.y, b.y1)), d = Math.hypot(q.x - nx, q.y - ny) - q.r; if (d < 8) near += 8 - d; }
      const score = hit * 1000 + cross * 12 + near + moved * 3 + t.pref * 4 + t.far; // (w53 r6 the shortest free side: each px of leader line counts double)
      if (!best || score < best.score) best = { x, y, r: b, score, hit, moved, far: t.far };
    }
    return best;
  }
  /** w53 the letter badges spread out: two letters closer than 28 px move apart, a letter on a number token moves off it (along the line between them, or toward the sea) */
  spread(items, obst) {
    const MIN = 2 * (items.find((i) => i.m?.role === "cand")?.r ?? 11) + 6, clamp = (it) => { it.x = Math.max(it.r + 2, Math.min(this.w - it.r - 2, it.x)); it.y = Math.max(it.r + 2, Math.min(this.h - it.r - 2, it.y)); };
    const cheb = (a, x, y, o) => Math.max(o.x0 - x - a.r, x - a.r - o.x1, o.y0 - y - a.r, y - a.r - o.y1); // (a letter's box to a pill's box)
    const box = (a, b, dx, dy, d) => (d * (a.r + b.r + 4)) / (Math.max(Math.abs(dx), Math.abs(dy)) || 1e-3); // w53 r8 two letters' boxes 4 px apart too (a diagonal pair needs a little more than its circles: never 'touching' by their corners)
    const dir = (a, bx, by) => { let dx = a.x - bx, dy = a.y - by, d = Math.hypot(dx, dy); if (d < 0.5) { [dx, dy] = this.outward(a.ax, a.ay); d = 1; } return [dx / d, dy / d, d]; };
    for (let it = 0; it < 60; it++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j], [ux, uy, d] = dir(a, b.x, b.y);
        const mn = Math.max(MIN, a.r + b.r + 6, box(a, b, a.x - b.x, a.y - b.y, d)) + (a.fix !== b.fix ? 10 : 8); // (a ring's letter keeps its slot: the other letter moves the whole way, and keeps a little more room; w53 r6 two letters keep 8 px more where there is room)
        if (d < mn - 0.01) { const m = (mn - d) / 2 + 0.2, fa = a.fix && !b.fix ? 0 : !a.fix && b.fix ? 2 : 1, fb = 2 - fa; a.x += ux * m * fa; a.y += uy * m * fa; b.x -= ux * m * fb; b.y -= uy * m * fb; clamp(a); clamp(b); moved = true; }
      }
      for (const a of items) for (const o of obst) {
        if (o.own === a.key && !o.hard) continue;
        if (o.seg) { // w53 r6 a harbour's pier: off the thin pole
          const [x1, y1, x2, y2] = o.seg, sx = x2 - x1, sy = y2 - y1, t = Math.max(0, Math.min(1, ((a.x - x1) * sx + (a.y - y1) * sy) / (sx * sx + sy * sy || 1))), [ux, uy, d] = dir(a, x1 + t * sx, y1 + t * sy), need = a.r + 4.5;
          if (d < need - 0.01) { const m = need - d + 0.2; a.x += ux * m; a.y += uy * m; clamp(a); moved = true; }
          continue;
        }
        if (o.x0 != null) { // a box (a harbour pill): off its nearest edge
          const nx = Math.max(o.x0, Math.min(a.x, o.x1)), ny = Math.max(o.y0, Math.min(a.y, o.y1)), inside = nx === a.x && ny === a.y;
          const [ux, uy, d] = inside ? dir(a, (o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2) : dir(a, nx, ny), need = a.r + 5.5; // (w53 r5 a clear gap to a harbour pill, never touching)
          if (inside || d < need - 0.01) { const m = inside ? need + Math.min(o.x1 - o.x0, o.y1 - o.y0) / 2 : need - d + 0.2; a.x += ux * m; a.y += uy * m; clamp(a); moved = true; } else { const cg = cheb(a, a.x, a.y, o); if (cg < 4 - 0.01) { a.x += ux * (4 - cg + 0.2); a.y += uy * (4 - cg + 0.2); clamp(a); moved = true; } } // w53 r8 its corner too: the letter's box 4 px off the pill's
          continue;
        }
        const [ux, uy, d] = dir(a, o.x, o.y), need = o.r + a.r + 2.5 + (o.own === a.key ? 0 : o.pad || 0); // (the badge's white edge and a little air; o.pad: more where there is room, w53 r6 8 px off a ring)
        if (d < need - 0.01) { const m = need - d + 0.2; a.x += ux * m; a.y += uy * m; clamp(a); moved = true; }
      }
      if (!moved) break;
    }
    // a letter still in a clash (a crowded corner): the nearest free place round its spot, searched ring by ring
    const in3 = !!this.v3, viol = (a, x, y) => { let v = 0;
      for (const b of items) if (b !== a) { const d = Math.hypot(x - b.x, y - b.y), mn = Math.max(MIN, a.r + b.r + 6, box(a, b, x - b.x, y - b.y, d)); if (d < mn) v += (mn - d) * 3; } // (w53 r7 two letters apart first: never touching) // (the extra room by a ring's letter is a wish: a crowded corner settles at the usual gap)
      for (const o of obst) { if (o.own === a.key && !o.hard) continue;
        if (o.seg) { const [x1, y1, x2, y2] = o.seg, sx = x2 - x1, sy = y2 - y1, t = Math.max(0, Math.min(1, ((x - x1) * sx + (y - y1) * sy) / (sx * sx + sy * sy || 1))), d = Math.hypot(x - x1 - t * sx, y - y1 - t * sy); if (d < a.r + 4) v += a.r + 4 - d; continue; }
        if (o.x0 != null) { const nx = Math.max(o.x0, Math.min(x, o.x1)), ny = Math.max(o.y0, Math.min(y, o.y1)), d = Math.hypot(x - nx, y - ny), cg = cheb(a, x, y, o); if (d < a.r + 5.5) v += a.r + 5.5 - d; if (cg < 4) v += 4 - cg;
          if (in3 && [0.2, 0.35, 0.5, 0.65, 0.8].some((t) => { const X = a.ax + (x - a.ax) * t, Y = a.ay + (y - a.ay) * t; return X > o.x0 - 2 && X < o.x1 + 2 && Y > o.y0 - 2 && Y < o.y1 + 2; })) v += 8; } // w111 on the 3D board a letter stands further off: its line does not cross a harbour sign
        else { const d = Math.hypot(x - o.x, y - o.y), pd = o.own === a.key ? 0 : o.pad || 0; if (d < o.r + a.r + 2.5) v += o.r + a.r + 2.5 - d; if (pd && d < o.r + a.r + 2.5 + pd) v += Math.min(pd, o.r + a.r + 2.5 + pd - d) * 0.7; // (w53 r6 a ring's 8 px: a lighter wish, worth a short move)
          if (o.own == null) { const sx = x - a.ax, sy = y - a.ay, L2 = sx * sx + sy * sy || 1, u = Math.max(0, Math.min(1, ((o.x - a.ax) * sx + (o.y - a.ay) * sy) / L2)), q = Math.hypot(a.ax + u * sx - o.x, a.ay + u * sy - o.y); if (q < o.r) v += (o.r - q) * 2; } } } // (nor its line back over a number token)
      if (x < a.r + 2 || x > this.w - a.r - 2 || y < a.r + 2 || y > this.h - a.r - 2) v += 50;
      return v; };
    for (let pass = 0; pass < 3; pass++) for (const a of items) {
      if (viol(a, a.x, a.y) < 0.5) continue;
      let best = null;
      for (let rad = 0; rad <= 64 && !(best && best.v < 0.5); rad += 4) for (let k = 0; k < 24; k++) {
        const x = a.ax + Math.cos((k * Math.PI) / 12) * rad, y = a.ay + Math.sin((k * Math.PI) / 12) * rad, v = viol(a, x, y);
        if (!best || v < best.v - 1e-6) best = { x, y, v };
        if (rad === 0) break;
      }
      if (best && best.v < viol(a, a.x, a.y)) { a.x = best.x; a.y = best.y; }
    }
    // w53 r8 an option's letter just off its spot (the dot would peek out at its edge, a lone dot): back over its spot, else far enough out for a visible line to it
    for (const a of items) { if (a.m?.role !== "cand" || a.s?.kind === "hex") continue;
      const dx = a.x - a.ax, dy = a.y - a.ay, dn = Math.hypot(dx, dy); if (dn <= a.r - 1 || dn >= a.r + 9) continue;
      const v0 = viol(a, a.x, a.y) + 0.05;
      for (const t of [a.r - 1.5, a.r + 9.5]) { const x = a.ax + (dx / dn) * t, y = a.ay + (dy / dn) * t; if (viol(a, x, y) <= v0) { a.x = x; a.y = y; break; } } }
    return items;
  }

  /** the marker layer: [{ key, role: cand | best | you, f, n, label, aria }], live = tappable. w53 the letters never sit on a number token or on each other (spread()),
   *  the You pill goes to the free side toward the sea (placePill()); the Best pill is gone (the gold ring, the strip and the row say it). */
  marks(markers, { live = true, you = "var(--p0, #c0392b)" } = {}) {
    const toks = this.tokens(), R0 = this.g.geometry.hexSize * this.S < 27 ? 9.5 : 11; // (a small board, a wide map: a smaller letter, so it still fits between the tokens)
    const list = [], order = { cand: 0, best: 1, you: 2 };
    [...markers].sort((a, b) => order[a.role] - order[b.role]).forEach((m) => {
      const s = this.screenOf(m.f); if (!s) return;
      let rr = 13;
      if (s.kind === "edge") rr = 15; else if (s.kind === "hex") rr = Math.max(16, s.r * 0.62); else if (m.role !== "cand") rr = 17;
      if (m.role !== "cand" && s.kind !== "hex") { // w53 the Best / You ring stays off the number tokens and off the other ring (two near spots: both smaller)
        toks.forEach((q) => { rr = Math.min(rr, Math.hypot(q.x - s.x, q.y - s.y) - q.r - 4.5); });
        markers.forEach((o) => { if (o === m || o.role === "cand") return; const t = this.screenOf(o.f); if (t) rr = Math.min(rr, Math.hypot(t.x - s.x, t.y - s.y) / 2 - 4); });
        rr = Math.min(rr, 15);
        if (rr < 8) rr = 0; // (no room for a ring: the coloured piece alone, with its letter)
      }
      // the letter: on the spot (a corner, a road), above the number token on a tile; beside the ring for Best / You
      let nx = 0, ny = s.kind === "hex" ? -Math.min(rr, 22) : 0;
      if (m.role !== "cand") { const [ox, oy] = this.outward(s.x, s.y), a = Math.atan2(oy, ox), sx = Math.cos(a) >= 0 ? 1 : -1, sy = Math.sin(a) >= 0 ? 1 : -1, D = ((rr || 10) + 3.5 + 9 + 2) / Math.SQRT2; nx = sx * D; ny = sy * D; } // w53 Best / You: the letter just outside the ring, never over the piece
      list.push({ m, s, rr, key: m.key, x: s.x + nx, y: s.y + ny, ax: s.x, ay: s.y, r: m.role === "cand" ? R0 : 9 });
    });
    const prt = this.ports(), pcs = (this.pcs = this.pieces(markers.map((m) => m.f)).filter((q) => q.pc === 1)) /* (the settlements and cities: a letter may cross a thin road, never sit on a building) */, rings = list.filter((i) => i.m.role !== "cand").map((i) => ({ x: i.s.x, y: i.s.y, r: i.rr ? i.rr + 4.5 : 9, own: i.key, hard: true })); // (a ring: no letter on it, its own neither)
    // w53 r5 a ring's letter: one of the four diagonal slots just outside the ring, the one clearest of tokens, harbours, pieces, the other ring and the other options' spots
    // (their letters sit there); it then stays put and the other letters keep a little extra room from it (no two letters pairing up beside one ring)
    const cSpots = list.filter((i) => i.m.role === "cand").map((i) => ({ x: i.s.x, y: i.s.y })), fixed = [];
    list.filter((i) => i.m.role !== "cand" && i.m.n != null && i.s.kind !== "hex").forEach((i) => {
      const D = ((i.rr || 10) + 3.5 + 9 + 2) / Math.SQRT2, [ox, oy] = this.outward(i.s.x, i.s.y); let best = null;
      const slots = [[1, 1], [1, -1], [-1, 1], [-1, -1]]; if (this.v3) for (const far of [1, 1.2, 1.45]) for (let k = 0; k < 16; k++) slots.push([Math.cos((k * Math.PI) / 8) * Math.SQRT2 * far, Math.sin((k * Math.PI) / 8) * Math.SQRT2 * far]); // w111 a tilted board has other gaps: more places close by, before the letter goes far off
      for (const [sx, sy] of slots) {
        const x = i.s.x + sx * D, y = i.s.y + sy * D; let pen = Math.max(0, Math.hypot(sx, sy) - 1.42) * 6 /* the nearest place first */;
        const near = (qx, qy, need) => { const d = Math.hypot(qx - x, qy - y); if (d < need) pen += need - d; };
        toks.forEach((q) => near(q.x, q.y, q.r + 9 + 3));
        pcs.forEach((q) => near(q.x, q.y, q.r + 9 + 2));
        rings.forEach((q) => { if (q.own !== i.key) near(q.x, q.y, q.r + 9 + 2); });
        prt.forEach((q) => { if (q.x0 != null) near(Math.max(q.x0, Math.min(x, q.x1)), Math.max(q.y0, Math.min(y, q.y1)), 9 + 3); else near(q.x, q.y, q.r + 9 + 3); });
        cSpots.forEach((q) => near(q.x, q.y, 2 * R0 + 16));
        fixed.forEach((q) => near(q.x, q.y, 2 * 9 + 10));
        if (x < 11 || x > this.w - 11 || y < 11 || y > this.h - 11) pen += 40;
        const sc = pen * 10 - (sx * ox + sy * oy) * 4;
        if (!best || sc < best.sc) best = { x, y, sc, pen };
      }
      i.x = best.x; i.y = best.y; if (best.pen < (this.v3 ? 6 : 1)) { i.fix = true; fixed.push(best); } // (no free slot, a crowded corner: the letters share the room as before)
    });
    // w53 the letters first (off tokens, harbours, pieces and the rings), then the You pill next to its ring where they left room
    const avoid = [...toks, ...prt, ...pcs, ...rings.filter((q) => list.find((i) => i.key === q.own)?.m.role !== "you"), ...list.filter((i) => i.m.role === "cand").map((i) => ({ x: i.s.x, y: i.s.y, r: R0 + 1, cs: 1 })) /* (w53 r5 room for the option's letter on its spot) */, ...fixed.map((q) => ({ x: q.x, y: q.y, r: 9 }))];
    const obst = [...toks, ...prt, ...this.poles(), ...pcs, ...rings.map((q) => ({ ...q, pad: 4.5 })), ...list.filter((i) => i.m.role === "cand").map((i) => ({ x: i.s.x, y: i.s.y, r: 3, own: i.key }))]; // (and no letter on another option's spot)
    this.spread(list.filter((i) => i.m.n != null), obst);
    this.badges = list.filter((i) => i.m.n != null).map((i) => ({ key: i.key, x: i.x, y: i.y, r: i.r }));
    const avoid0 = [...avoid], plines = []; let respread = false; // (w53 r6 no room left by the letters: the pill takes its place first and the option letters move round it)
    avoid.push(...this.badges.map((b) => ({ x: b.x, y: b.y, r: b.r + 1, bd: b.key }))); // w53 r5 the letters first, then the You pill where they left room (a line back to its ring when it sits further out)
    const labs = list.filter((i) => i.m.label && i.m.role === "you").map(({ m, s, rr }) => {
      let w = 7.4 * String(m.label).length + 14, h = 19, fs = 12.5; const R0 = rr || 10;
      let P = this.placePill(s, R0, w, h, avoid, this.badges.filter((b) => b.key !== m.key), 46);
      if (P.hit > 0) { const av = [...avoid0.map((q) => (q.cs ? { x: q.x, y: q.y, r: 4 } : q)), ...avoid.filter((q) => q.x0 != null && !avoid0.includes(q))]; let P2 = this.placePill(s, R0, w, h, av, [], 46); const tight = av.map((q) => (q.r != null && q.r > 3 ? { ...q, r: q.r - 2.5 } : q)); for (const sm of [0, 1]) { if (sm) { if (P2.hit === 0) break; const w2 = 6.8 * String(m.label).length + 11, P3 = this.placePill(s, R0, w2, 17, tight, [], 46); if (P3.hit < P2.hit) { P2 = P3; w = w2; h = 17; fs = 11.5; } continue; } for (const k of [0, 5, 10, 15, 20, 25]) { if (P2.hit === 0) break; const P3 = this.placePill(s, R0 - k, w, h, tight, [], k ? 0 : 46); if (P3.hit < P2.hit) P2 = P3; } } /* (touching, not covering: the 3 px of air given up first) */ P = P2; respread = true; } // w53 r8 a line of at most ~50 px; no free place within that: the pill against its ring on the least crowded side (no line), and the letters move round it
      avoid.push(P.r);
      // a pill pushed a little away from its ring (a crowded spot) keeps a short line to it: never a label floating on its own
      const dx = s.x - P.x, dy = s.y - P.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, te = Math.min(Math.abs(ux) > 1e-6 ? w / 2 / Math.abs(ux) : 1e9, Math.abs(uy) > 1e-6 ? h / 2 / Math.abs(uy) : 1e9), gap = d - te - R0 - 3.5;
      if (gap > 4) plines.push({ seg: [P.x + ux * te, P.y + uy * te, P.x + ux * (d - R0 - 3.5), P.y + uy * (d - R0 - 3.5)] });
      const L = `x1="${f1(ux * te)}" y1="${f1(uy * te)}" x2="${f1(ux * (d - R0 - 3.5))}" y2="${f1(uy * (d - R0 - 3.5))}"`, line = gap > 4 ? `<line ${L} stroke="#fff" stroke-width="4.4" stroke-linecap="round"/><line ${L} stroke="var(--pz-pill, #1F2937)" stroke-width="2" stroke-linecap="round"/>` : "";
      return `<g class="lb" pointer-events="none" transform="translate(${f1(P.x)},${f1(P.y)})">${line}<rect x="${f1(-w / 2)}" y="${-h / 2}" width="${f1(w)}" height="${h}" rx="${h / 2}" fill="var(--pz-pill, #1F2937)" stroke="#fff" stroke-width="1.8"/><text y="${fs < 12 ? 4.2 : 4.6}" text-anchor="middle" font-size="${fs}" font-weight="800" fill="#fff" font-family="Inter,sans-serif">${esc(m.label)}</text></g>`;
    }).join("");
    this.pills = avoid.filter((q) => q.x0 != null && !prt.includes(q)); this.plines = plines;
    if (respread) { this.spread(list.filter((i) => i.m.n != null), [...obst, ...this.pills, ...plines]); this.badges = list.filter((i) => i.m.n != null).map((i) => ({ key: i.key, x: i.x, y: i.y, r: i.r })); }
    const items = list.map(({ m, s, rr, x, y }) => {
      const c = m.role === "best" ? BEST : m.role === "you" ? you : "#1F2937"; // w53 r5 the best ring is green, as in the strip, the table and the chip (gold says Weaker)
      let body = "";
      if (s.kind === "edge") {
        const L = `x1="${f1(s.a[0] - s.x)}" y1="${f1(s.a[1] - s.y)}" x2="${f1(s.b[0] - s.x)}" y2="${f1(s.b[1] - s.y)}"`;
        if (m.role !== "cand") body += `<line ${L} stroke="#fff" stroke-width="10" stroke-linecap="round"/><line ${L} stroke="${c}" stroke-width="6" stroke-linecap="round"/>`;
      } else if (s.kind === "hex") {
        if (m.role !== "cand") body += `<circle r="${f1(rr)}" fill="${c}" fill-opacity=".18"/>`;
      }
      const pc = s.kind === "node" && m.role !== "cand" ? (s.city ? city(c) : house(c)) : "";
      if (m.role !== "cand" && rr) body += `<circle r="${f1(rr)}" fill="${pc ? "#fff" : "none"}"${pc ? ' fill-opacity=".92"' : ""} stroke="#fff" stroke-width="7"/><circle r="${f1(rr)}" fill="none" stroke="${c}" stroke-width="3.6"/>`;
      if (pc) body += rr ? `<g transform="scale(${Math.min(1, (rr - 2.5) / (s.city ? 13.6 : 11.4)).toFixed(2)})">${pc}</g>` : pc; // w53 r5 the piece on top of its ring (on a light disc), scaled to fit inside: a city reads as a city, not a disc
      const nx = x - s.x, ny = y - s.y, off = m.role === "cand" && Math.hypot(nx, ny - (s.kind === "hex" ? -Math.min(rr, 22) : 0)) > 3;
      const dn = Math.hypot(nx, ny), Rn = (m.role === "cand" ? R0 : 9) + 1; // w53 r8 a letter off its spot: a short line from the spot's dot to the letter's edge, drawn over the rings and pieces
      const lead = off && s.kind !== "hex" && dn > Rn - 1 ? `<g class="ld" data-k="${esc(m.key)}" transform="translate(${f1(s.x)},${f1(s.y)})">${dn > Rn + 1 ? `<line x1="0" y1="0" x2="${f1((nx * (dn - Rn)) / dn)}" y2="${f1((ny * (dn - Rn)) / dn)}" stroke="#fff" stroke-width="4.6" stroke-linecap="round"/><line x1="0" y1="0" x2="${f1((nx * (dn - Rn)) / dn)}" y2="${f1((ny * (dn - Rn)) / dn)}" stroke="#1F2937" stroke-width="2.4" stroke-linecap="round"/>` : ""}<circle r="3.4" fill="#1F2937" stroke="#fff" stroke-width="1.6"/></g>` : ""; // (a letter within its own radius covers its spot: no dot)
      const far = m.role !== "cand" && m.n != null && s.kind !== "hex" && dn > (rr || 10) + 28, R1 = (rr || 10) + 3.5, own = far ? `<g class="ld" data-k="${esc(m.key)}" transform="translate(${f1(s.x)},${f1(s.y)})">${[["#fff", 4.6], [c, 2.4]].map(([q, w]) => `<line x1="${f1((nx * R1) / dn)}" y1="${f1((ny * R1) / dn)}" x2="${f1((nx * (dn - Rn)) / dn)}" y2="${f1((ny * (dn - Rn)) / dn)}" stroke="${q}" stroke-width="${w}" stroke-linecap="round"/>`).join("")}</g>` : ""; // w111 the letter of your own or the best spot, pushed far off: a line back to its piece
      const num = m.n != null ? `<g class="nm" transform="translate(${f1(nx)},${f1(ny)})"><circle r="${m.role === "cand" ? R0 : 9}" fill="${m.role === "you" ? you : "#1F2937"}" stroke="#fff" stroke-width="2"/><text y="4.4" text-anchor="middle" font-size="12.5" font-weight="800" fill="#fff" font-family="Inter,sans-serif">${m.n}</text></g>` : "";
      const aria = esc(m.aria || [m.label, m.n != null ? `#${m.n}` : ""].filter(Boolean).join(" "));
      const hit = live ? `<circle class="hit" r="22" cx="${f1(nx)}" cy="${f1(ny)}" fill="transparent"/>` : "";
      return { svg: `<g class="mk ${m.role}" data-pmk="${esc(m.key)}" data-role="${m.role}" data-at="${s.kind[0]}${m.f.edge ?? m.f.hex ?? m.f.city ?? m.f.node}"${m.n != null ? ` data-n="${m.n}"` : ""} transform="translate(${f1(s.x)},${f1(s.y)})"${live ? ` tabindex="0" role="button" aria-label="${aria}"` : ""}><circle class="sel" r="${f1(rr + 6)}" cx="${f1(m.role === "cand" ? nx : 0)}" cy="${f1(m.role === "cand" ? ny : 0)}" fill="none"/>${hit}${body}${num}</g>`, lead: lead + own, lab: m.label && m.role === "you" ? [m, s, rr] : null };
    });
    return items.map((i) => i.svg).join("") + `<g class="lds" pointer-events="none">${items.map((i) => i.lead).join("")}</g>` + labs;
  }
  /** w48 the board half of the list <-> board link, the same shape as src/board-link.js createBoardLink (the Start chart, claude/wip-w47-setup), so the two can merge:
   *  highlight(id, { label, piece, color }) -> drawn?, onBoardTap(cb(id, ev)), tap(id, ev) (the host: a tap hit option id), clear(), has(id), destroy(). focusOf(id): the option's focus. */
  link(focusOf) {
    let taps = [];
    return {
      highlight: (id, o = {}) => { const f = id == null ? null : focusOf(id); this.ghost(f ? { key: `o${id}`, ...o, f } : null); return !!f; },
      onBoardTap: (cb) => { taps.push(cb); return () => { taps = taps.filter((x) => x !== cb); }; },
      tap: (id, ev) => { if (id != null) taps.forEach((cb) => cb(id, ev)); },
      clear: () => this.ghost(null), has: (id) => id != null && !!focusOf(id), destroy: () => { taps = []; this.ghost(null); },
    };
  }
  /** w48 the preview piece: g = { f (the option's focus), piece: settle | city | road | robber | null, label, color } or null (hidden). One persistent group, moved by a
   *  CSS transform, so a new spot glides in; it appears in place (no slide in from a corner) when it was hidden. */
  ghost(g) {
    const svg = this.wrap?.querySelector("svg.pz-gl"); if (!svg) return;
    let gh = svg.querySelector("g.pz-gh");
    if (!gh) { svg.innerHTML = `<g class="pz-gh" data-on="0"><g class="pz-gp"></g><g class="pz-gb"></g></g>`; gh = svg.querySelector("g.pz-gh"); }
    const s = g && this.screenOf(g.f);
    if (!s) { gh.dataset.on = "0"; gh.removeAttribute("data-at"); return; }
    const col = g.color || "var(--p0, #c0392b)", wasOff = gh.dataset.on !== "1";
    let body = "", rr = 16;
    if (s.kind === "edge") {
      const L = `x1="${f1(s.a[0] - s.x)}" y1="${f1(s.a[1] - s.y)}" x2="${f1(s.b[0] - s.x)}" y2="${f1(s.b[1] - s.y)}"`;
      body = `<line ${L} stroke="#fff" stroke-width="11" stroke-linecap="round"/><line ${L} stroke="${col}" stroke-width="7" stroke-linecap="round"/>`; rr = 16;
    } else if (s.kind === "hex") {
      rr = Math.max(18, s.r * 0.7);
      body = `<circle r="${f1(rr)}" fill="#111" fill-opacity=".22"/><g transform="translate(0,${f1(-rr * 0.1)})"><circle cy="-9" r="5.6" fill="#2b2b2b" stroke="#fff" stroke-width="2"/><path d="M-7.5,9 Q-8.5,-3 0,-5 Q8.5,-3 7.5,9 Z" fill="#2b2b2b" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></g>`;
    } else {
      body = (g.piece === "city" || s.city ? city(col) : house(col)); rr = 18;
    }
    if (s.kind !== "hex") { this.tokens().forEach((q) => { rr = Math.min(rr, Math.hypot(q.x - s.x, q.y - s.y) - q.r - 5.5); }); rr = Math.max(rr, 11); } // w53 the dashed ring stays off the number tokens
    const ring = `<circle class="pz-gr" r="${f1(rr + 3)}" fill="none" stroke="#fff" stroke-width="2.6" stroke-dasharray="4 3"/>`;
    gh.querySelector(".pz-gp").innerHTML = ring + `<g class="pz-gpc">${body}</g>`;
    // the label: w53 r8 a pill only right by its spot (no line, never pushed in from the board's edge) and on nothing: no number token, piece (a road neither),
    // letter, pill or harbour label. Otherwise just the letter beside the piece, and the host shows the name in the board's caption (this.gCap = the label it could not place).
    const lab = String(g.label || ""), letter = String(g.letter || lab.charAt(0) || ""); let h = 21;
    const avoid = [...this.tokens(), ...this.ports().map((q) => ({ x0: q.x0 - 2, x1: q.x1 + 2, y0: q.y0 - 2, y1: q.y1 + 2 })), ...this.pieces([g.f]).map(({ pc, ...q }) => ({ ...q, r: pc === 2 ? q.r + 1 : q.r })), ...(this.badges || []).filter((q) => q.key !== g.key), ...(this.pills || []), ...(this.plines || []).flatMap(({ seg: [a, b, c, d] }) => [0, 0.25, 0.5, 0.75, 1].map((t) => ({ x: a + (c - a) * t, y: b + (d - b) * t, r: 2.5 })))];
    const fits = (P) => P && P.hit === 0 && P.moved < 0.5;
    let w = 7.2 * lab.length + 16, P = lab ? this.placePill(s, rr + 2, w, h, avoid, [], 6) : null, txt = lab, cap = null;
    if (lab && !fits(P)) { // (the letter alone: a small round badge, the nearest free place, never with a line)
      cap = lab === letter ? null : lab; txt = letter; w = h = 22;
      P = letter ? this.placePill(s, rr + 1, w, h, avoid, [], 6) : null;
      if (P && !fits(P)) P = this.placePill(s, rr - 9, w, h, avoid, [], 0, false); // (no room beside it: on the ring's edge, on its least crowded side, like a badge on the piece)
    }
    this.gCap = cap;
    gh.querySelector(".pz-gb").innerHTML = P ? `<g transform="translate(${f1(P.x - s.x)},${f1(P.y - s.y)})"><rect x="${f1(-w / 2)}" y="${-h / 2}" width="${f1(w)}" height="${h}" rx="${h / 2}" fill="var(--pz-pill, #1F2937)" stroke="#fff" stroke-width="1.8"/><text y="4.6" text-anchor="middle" font-size="12.5" font-weight="800" fill="#fff" font-family="Inter,sans-serif">${esc(txt)}</text></g>` : "";
    const tr = `translate(${f1(s.x)}px, ${f1(s.y)}px)`;
    if (wasOff) { gh.style.transition = "none"; gh.style.transform = tr; void gh.getBoundingClientRect(); gh.style.transition = ""; }
    else gh.style.transform = tr;
    gh.dataset.on = "1"; gh.dataset.at = `${s.kind[0]}${g.f.edge ?? g.f.hex ?? g.f.city ?? g.f.node}`;
  }
}
