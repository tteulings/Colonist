// Canvas board renderer for SVG-art themes (Sunny Island and later B/C).
//
// Performance model (see SPEC §1.3):
//  * The static board — island/shallows (with the SVG coast filter), ports, tiles, number tokens —
//    is rasterised ONCE into an offscreen "board layer" canvas at the current device scale and only
//    re-baked when the board, zoom bucket, size/DPR or theme changes. Panning never re-bakes.
//  * The visible canvas is redrawn only when something changed (dirty flag) or while an animation
//    or placement pulse is running: one drawImage of the board layer + pieces drawn as Path2D.
//  * Pieces / robber / hints are vector specs (Path2D) — crisp at any zoom, nothing to bake.
//  * The sea is a CSS layer behind the (transparent) canvas, so idle water costs no canvas work.
import { hexPath, pipCount, f, harbourBadges, harbourScale, pierDot, drawPierDot } from "./art-util.js";
import { motionReduced } from "./manager.js";
import { look as seasonLook, seasonId, drawLights, drawTree, drawFirework, LIGHTS } from "./season.js"; // w92 the seasonal look
import { lakeTile, fogTile, fogSeaTile } from "../maps-art.js"; // v1.99.3 the Lake map's water tile; w81 the fog's tile
// ⚓ Seafarers drawing (only used while game.sea is set)
import { seaArt, portLandHex, bakeSeaMarks, bakeSeaGrid, drawShips, drawPirateAndChips, drawShipSpots, ghostShip, ghostPirate, drawSeaPreview } from "../seafarers/render.js";
/** v0.82: the free gap (art units, per road end) between a road's rounded cap and its node. */
const ROAD_JOINT = 4;
// v0.96 ownership readability (who95 mockup variant A): pieces 15% larger, every settlement / city / road edged in a
// dark outline inside a soft white halo (cream at Night), so a piece reads on any tile whatever its colour.
// Sizes in css px, the same at every zoom.
// (owner review: lighter) 1 px outline, a 1.5 px soft halo each side; the base disc was dropped (it added the least).
export const PIECE_GROW = 1.15, PIECE_OUTLINE_PX = 1, PIECE_HALO_PX = 3;
export const pieceHalo = (night) => (night ? "rgba(255,240,205,.72)" : "rgba(255,255,255,.78)");
/** A piece spec with its body outlines at least `minSw` (art units) wide. */
export const outlined = (spec, minSw) => spec.map((p) => (p.body ? { ...p, sw: Math.max(p.sw || 1, minSw) } : p));

const path2d = new Map();
const P2D = (d) => {
  let p = path2d.get(d);
  if (!p) { p = new Path2D(d); path2d.set(d, p); }
  return p;
};
const HEX_P = (r = 100) => P2D(hexPath(0, 0, r));
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// cubic-bezier easing (same curves as the CSS/WAAPI motion personalities)
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dsx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    let t = x;
    for (let i = 0; i < 6; i += 1) {
      const e = sx(t) - x;
      const d = dsx(t);
      if (Math.abs(e) < 1e-4 || Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(clamp01(t));
  };
}
const easeCache = new Map();
function easing(css) {
  if (!css || css === "linear") return (t) => t;
  let e = easeCache.get(css);
  if (!e) {
    const m = /cubic-bezier\(([^)]+)\)/.exec(css);
    const [a, b, c, d] = m ? m[1].split(",").map(Number) : [0.25, 0.1, 0.25, 1];
    e = bezier(a, b, c, d);
    easeCache.set(css, e);
  }
  return e;
}

/** Interpolate keyframes [{o, ...props, ease}] at progress t (0..1). */
function kf(t, frames) {
  if (t <= frames[0].o) return frames[0];
  for (let i = 1; i < frames.length; i += 1) {
    const b = frames[i];
    if (t <= b.o) {
      const a = frames[i - 1];
      const local = (t - a.o) / (b.o - a.o || 1);
      const e = easing(a.ease)(local);
      const out = {};
      for (const k of Object.keys(b)) if (k !== "o" && k !== "ease") out[k] = (a[k] ?? b[k]) + (b[k] - (a[k] ?? b[k])) * e;
      for (const k of Object.keys(a)) if (!(k in out) && k !== "o" && k !== "ease") out[k] = a[k];
      return out;
    }
  }
  return frames[frames.length - 1];
}

export function drawSpec(ctx, spec, { alpha = 1, k = 1, rim = null, rimW = 6 } = {}) {
  // light rim around the silhouette first, so the piece separates from busy or dark tiles
  if (rim) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = rim;
    ctx.lineJoin = "round";
    for (const s of spec) {
      if (!s.body) continue;
      ctx.lineWidth = (s.sw || 1) + rimW;
      ctx.stroke(P2D(s.d));
    }
    ctx.restore();
  }
  for (const s of spec) {
    ctx.save();
    ctx.globalAlpha = alpha * (s.op ?? 1);
    if (s.dropShadow) {
      ctx.shadowColor = "rgba(27,42,42,.28)";
      ctx.shadowBlur = 4.8 * k;
      ctx.shadowOffsetX = 2 * k;
      ctx.shadowOffsetY = 3 * k;
    }
    if (s.glow) {
      // v0.85: a soft elliptical pool of light ("r,g,b"): full colour at the centre fading to nothing at the rim
      ctx.translate(s.cx, s.cy);
      ctx.scale(1, s.ry / s.rx);
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, s.rx);
      gr.addColorStop(0, `rgba(${s.glow},1)`);
      gr.addColorStop(1, `rgba(${s.glow},0)`);
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(0, 0, s.rx, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      continue;
    }
    let p;
    if (s.el === "ellipse") { p = new Path2D(); p.ellipse(s.cx, s.cy, s.rx, s.ry, 0, 0, Math.PI * 2); }
    else if (s.el === "circle") { p = new Path2D(); p.arc(s.cx, s.cy, s.r, 0, Math.PI * 2); }
    else p = P2D(s.d);
    if (s.fill) { ctx.fillStyle = s.fill; ctx.fill(p); }
    if (s.stroke) {
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = s.stroke;
      ctx.lineWidth = s.sw || 1;
      ctx.lineJoin = "round";
      ctx.lineCap = s.cap || "butt";
      ctx.stroke(p);
    }
    ctx.restore();
  }
}

/** Rasterise an SVG string into a canvas of w×h device pixels. */
async function rasterize(svg, w, h) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const im = new Image();
    im.decoding = "async";
    im.src = url;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Probability pips under a token's number, styled per theme (tokenStyle.pipStyle):
 *  "dot" round dots · "inlay" burned-in holes (dark core, light catch-light on the lower rim) ·
 *  "brush" ink dabs (slightly oval, each turned a little differently, fixed per number). */
function drawPips(ctx, s, n, col) {
  const p = pipCount(n), hot = n === 6 || n === 8, r = s.pipR, style = s.pipStyle || "dot";
  for (let i = 0; i < p; i += 1) {
    const x = (i - (p - 1) / 2) * s.pipGap, y = s.pipY;
    ctx.beginPath();
    if (style === "brush") {
      const rot = (((n * 7 + i * 13) % 9) - 4) * 0.2, jy = (((n + i * 5) % 3) - 1) * 0.3, sz = 0.9 + ((n * 3 + i * 7) % 4) * 0.08;
      ctx.ellipse(x, y + jy, r * 1.3 * sz, r * 0.82 * sz, rot, 0, Math.PI * 2);
      ctx.fillStyle = col; ctx.fill();
    } else if (style === "inlay") {
      const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r);
      g.addColorStop(0, hot ? s.pipHotCore || col : s.pipCore || col); g.addColorStop(1, col);
      ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r + 0.15, Math.PI * 0.1, Math.PI * 0.9);
      ctx.lineWidth = 0.8; ctx.strokeStyle = s.pipLight || "rgba(255,250,235,.95)"; ctx.stroke();
    } else {
      ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    }
  }
}

export class SvgBoardRenderer {
  constructor(game, theme) {
    this.game = game;
    this.theme = theme;
    this.layer = null; // { canvas, minX, minY, W, H, k, key }
    this.bakeGen = 0;
    this.baking = null;
    this.dirty = true;
    this.anims = [];
    this.known = null; // last seen board state for change → animation detection
    this.stats = { frames: 0, drawMs: 0, maxMs: 0, bakes: 0, bakeMs: 0 };
    this.lastKey = "";
  }

  setTheme(theme) {
    this.theme = theme;
    this.layer = null;
    this.invalidateStatic();
  }

  /** Board/theme/size changed: re-bake the static board layer (async). */
  invalidateStatic() {
    this.lastKey = "";
    this.requestDraw();
  }

  requestDraw() { this.dirty = true; }

  /** Forget the previous board state so the next draw does not animate (new game / reload). */
  resync() { this.known = null; this.anims = []; this.requestDraw(); }

  // ── geometry helpers ───────────────────────────────────────────────────
  get u() { return this.game.geometry.hexSize / 100; } // world px per art unit
  toArt(x, y) {
    const g = this.game.geometry;
    return { x: (x - g.centerX) / this.u, y: (y - g.centerY) / this.u };
  }
  hexArt(hex) { return this.toArt(hex.center.x, hex.center.y); }
  nodeArt(id) { const n = this.game.geometry.nodes[id]; return this.toArt(n.x, n.y); }

  artBounds() {
    const G = this.game, hs = G.geometry.hexes.map((h) => this.hexArt(h));
    const xs = hs.map((h) => h.x), ys = hs.map((h) => h.y);
    const m = 175;
    let minX = Math.min(...xs) - 100 - m, maxX = Math.max(...xs) + 100 + m;
    let minY = Math.min(...ys) - 100 - m, maxY = Math.max(...ys) + 100 + m;
    // w78 the layer also reaches every harbour (pill, ship, pier knees, with the bake's 16-unit box margin): on a phone a pill can lie
    // further out than the fixed 175 (Roar Special's 12 px pills are wider than its small hexes), and a pill past the layer's edge was
    // baked off it: cut in half, or gone with only its piers left running out to sea (a 2:1 harbour nobody could see)
    const hk = [G.geometry, G.geometry.hexSize, harbourScale(G), G._hClear || 30, G._hMinFontArt || 0, (G.ports || []).map((p) => p.edgeId + p.type).join()].join("|");
    if (this._abKey !== hk || this._abGeo !== G.geometry) {
      this._abKey = hk; this._abGeo = G.geometry;
      const e = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }, M = 16;
      const add = (x, y, hw = 0, hh = 0) => { e.x0 = Math.min(e.x0, x - hw - M); e.x1 = Math.max(e.x1, x + hw + M); e.y0 = Math.min(e.y0, y - hh - M); e.y1 = Math.max(e.y1, y + hh + M); };
      if (G.ports?.length) harbourBadges(G, harbourScale(G)).forEach((q) => { add(q.x, q.y, q.w / 2, q.h / 2); if (q.ship) add(q.ship.x, q.ship.y, q.ship.w / 2, q.ship.h / 2); q.piers.forEach(([, , kn]) => { if (kn) add(kn[0], kn[1]); }); });
      this._abExt = e;
    }
    const e = this._abExt;
    minX = Math.min(minX, e.x0); maxX = Math.max(maxX, e.x1); minY = Math.min(minY, e.y0); maxY = Math.max(maxY, e.y1);
    return { minX, minY, W: maxX - minX, H: maxY - minY };
  }

  /** Device pixels per art unit for the current view, bucketed so zooming re-bakes rarely.
   *  Capped by layer area (≈12 MP on phones, 16 MP on desktop) — enough for max zoom at 3x DPR. */
  targetK() {
    const g = this.game;
    const raw = this.u * g.view.scale * g.pixelRatio;
    const b = Math.pow(2, Math.ceil(Math.log2(raw) * 4) / 4);
    const { W, H } = this.artBounds();
    const cap = Math.sqrt((g.isMobileLayout ? 12e6 : 16e6) / (W * H));
    return Math.min(b, cap);
  }

  /** v0.86: the harbour dots (art units), DOT_OUT css px out along each pier at the fitted zoom (cached per fit). */
  harbourDots() {
    const L = this.layer;
    if (!L?.ticks) return [];
    const pxArt = this.u * (this.game._fitScale || this.game.view.scale || 1);
    if (L._dotsK !== pxArt) { L._dotsK = pxArt; L._dots = L.ticks.map((t) => ({ ...pierDot(t.pier, pxArt, t.badge), fill: t.fill, line: t.line })); }
    return L._dots;
  }

  /** v0.76: one readable pill per harbour, placed fully in the sea (shared layout, see harbourBadges). */
  portData() {
    const badges = harbourBadges(this.game, harbourScale(this.game));
    return (this.game.ports || []).map((port, i) => {
      const q = badges[i];
      return { a: q.a, b: q.b, mx: q.mx, my: q.my, nx: q.nx, ny: q.ny, res: port.type === "any" ? null : port.type, ratio: port.type === "any" ? "3:1" : "2:1", noBoat: !!this.game.sea, s: q.k || harbourScale(this.game), badge: q, piers: q.piers };
    });
  }

  boardKey(k) {
    const g = this.game.geometry;
    return [this.theme.id, this.theme.paletteId || "", seasonId(), k.toFixed(3), this.tokenScale, harbourScale(this.game), this.game._hClear || 30, (this.game._hMinFontArt || 0).toFixed(2), !!this.game.sea, g.hexSize.toFixed(2), g.hexes.map((h) => h.resource + h.number).join("") + (this.game.mapShape || this.game.settings?.board === "lake" ? "|" + g.hexes.map((h) => (h.lake ? "L" : "") + Math.round(h.center.x) + "," + Math.round(h.center.y)).join(";") : ""), (this.game.ports || []).map((p) => p.edgeId + p.type).join(",")].join("|");
  }

  /**
   * Bake the static layer in small pieces so no single main-thread task is long (a re-bake runs
   * right after every pinch / zoom): the island once at a modest resolution (soft shapes), each
   * harbour in its own small box, and ONE raster per terrain type stamped onto every hex of that
   * type. Each rasterize awaits an image decode, so the browser can paint in between.
   */
  async bake(k, key) {
    const T = this.theme;
    const gen = ++this.bakeGen;
    const t0 = performance.now();
    const b = this.artBounds();
    const sea = !!this.game.sea; // ⚓ Seafarers: beaches round the islands only; sea hexes get faint marks
    const fogGame = !!this.game.fog; // w81 Fog: beaches round the land in sight only (the fog covers land and sea alike: no coastline ahead)
    const centers = this.game.geometry.hexes.filter((h) => (fogGame ? h.resource !== "sea" && h.resource !== "fog" : !sea || h.resource !== "sea") && !h.lake).map((h) => this.hexArt(h)); // v1.99.3 the lake is water: no beach under it
    // w81 r3 Fog on a board that is a frame of sea on a table (Wood): the frame holds the whole fog frame, one continuous sea under fog and water
    const frameCenters = fogGame && T.id === "B" ? this.game.geometry.hexes.map((h) => this.hexArt(h)) : centers;
    const portData = this.portData();
    const ports = portData.map((p) => T.port(p));
    const defs = `<defs>${T.boardDefs()}</defs>`;
    const svgOf = (x, y, w, h, kk, body) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${f(x)} ${f(y)} ${f(w)} ${f(h)}" width="${Math.round(w * kk)}" height="${Math.round(h * kk)}">${defs}${body}</svg>`;
    // Fonts must be ready before the token numbers are drawn into the layer.
    try { await Promise.all([document.fonts.load(`${T.tokenStyle.weight} ${T.tokenStyle.size}px ${T.tokenStyle.font}`), document.fonts.load(`700 12px ${T.tokenStyle.labelFont}`)]); } catch (_) { /* fallback font */ }
    if (gen !== this.bakeGen) return;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(b.W * k));
    canvas.height = Math.max(1, Math.round(b.H * k));
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    const at = (x, y) => [(x - b.minX) * k, (y - b.minY) * k];
    if (sea) bakeSeaMarks(this, ctx, b, k);
    // w81 r3 Fog: the sea that came out of the fog gets its own water tile; under the beach (its coast) where the theme draws one, else above the frame
    const seaTiles = async () => {
      const S = 103, F = this.game.fog, hs = this.game.geometry.hexes.filter((h) => h.resource === "sea" && F.found[h.id] >= 0); // (found by a seat: the lift at the game's end leaves open water)
      if (!hs.length) return true;
      const spr = await rasterize(svgOf(-S, -S, 2 * S, 2 * S, k, fogSeaTile(this.fogNight())), 2 * S * k, 2 * S * k);
      if (gen !== this.bakeGen) return false;
      hs.forEach((h) => { const c = this.hexArt(h); ctx.drawImage(spr, ...at(c.x - S, c.y - S), 2 * S * k, 2 * S * k); });
      return true;
    };
    if (fogGame && T.id !== "B" && !(await seaTiles())) return;
    // 1. beach + shallows (blurry by design: half resolution is invisible, and much cheaper)
    const ki = Math.min(k, 1.2);
    const isl = await rasterize(svgOf(b.minX, b.minY, b.W, b.H, ki, T.island(frameCenters)), b.W * ki, b.H * ki);
    if (gen !== this.bakeGen) return;
    ctx.drawImage(isl, 0, 0, canvas.width, canvas.height);
    if (fogGame && T.id === "B" && !(await seaTiles())) return;
    if (sea) bakeSeaGrid(this, ctx, b, k); // ⚓ v0.98: the faint sea grid, above the shallows, under the harbours
    // 2. harbours, each in a box around its piers + badge (w81 r3 Fog: after the tiles, so a pill that reaches over the fog stays on top)
    const drawPorts = async () => { for (let i = 0; i < ports.length; i += 1) {
      const { a, b: bb, badge: q } = portData[i], M = 16, sh = q.ship || q;
      const kx = q.piers.filter((p) => p[2]).map((p) => p[2][0]), ky = q.piers.filter((p) => p[2]).map((p) => p[2][1]); // v0.81: pier knees
      const x0 = Math.min(a.x, bb.x, q.x - q.w / 2, sh.x - sh.w / 2, ...kx) - M, x1 = Math.max(a.x, bb.x, q.x + q.w / 2, sh.x + sh.w / 2, ...kx) + M;
      const y0 = Math.min(a.y, bb.y, q.y - q.h / 2, sh.y - sh.h / 2, ...ky) - M, y1 = Math.max(a.y, bb.y, q.y + q.h / 2, sh.y + sh.h / 2, ...ky) + M;
      const pc = await rasterize(svgOf(x0, y0, x1 - x0, y1 - y0, k, ports[i].svg), (x1 - x0) * k, (y1 - y0) * k);
      if (gen !== this.bakeGen) return;
      ctx.drawImage(pc, ...at(x0, y0), (x1 - x0) * k, (y1 - y0) * k);
    } return true; };
    if (!fogGame && !(await drawPorts())) return;
    // 3. tiles: one raster per terrain type
    const S = 103;
    const sprites = {};
    for (const h of this.game.geometry.hexes) {
      if (h.resource === "sea") continue; // ⚓
      const sk = h.lake ? "lake" : h.resource;
      if (!sprites[sk]) {
        const art = h.lake ? (this.game.fog ? lakeTile(true, this.fogNight()) : lakeTile()) : h.resource === "fog" ? fogTile(this.fogNight()) : h.resource === "gold" ? seaArt(T).goldTile() : T.tile(h.resource); // ⚓ gold field, v1.99.3 lake
        sprites[sk] = await rasterize(svgOf(-S, -S, 2 * S, 2 * S, k, art), 2 * S * k, 2 * S * k);
        if (gen !== this.bakeGen) return;
      }
      const c = this.hexArt(h);
      ctx.drawImage(sprites[sk], ...at(c.x - S, c.y - S), 2 * S * k, 2 * S * k);
    }
    if (fogGame && !(await drawPorts())) return;
    ctx.setTransform(k, 0, 0, k, -b.minX * k, -b.minY * k);
    // number tokens
    this.game.geometry.hexes.forEach((hex) => {
      if (!hex.number) return;
      const c = this.hexArt(hex);
      this.drawToken(ctx, c.x, c.y + (T.tokenDy || 0), hex.number, k);
    });
    // port ratio labels (and the "?" of a 3:1 badge): drawn here so they use the page font
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ports.forEach(({ label, labels }) => (labels || [label]).forEach((l) => {
      ctx.fillStyle = l.color || T.palette.ink;
      ctx.font = `${l.weight || 700} ${l.size}px ${l.font || T.tokenStyle.labelFont}`;
      ctx.fillText(l.text, l.x, l.y);
    }));
    // v0.81: harbour-corner marks are drawn live, so a corner with a piece on it shows none (v0.86: dots, see harbourDots)
    const ticks = portData.flatMap((p, i) => p.piers.map((pr) => ({ id: pr[0].id, pier: pr, badge: p.badge, ...(ports[i].tick || { fill: "#7E949B", line: "rgba(0,0,0,.5)" }) })));
    // ⚓ v0.94: Seafarers pills are re-drawn live above the ships and the pirate (see drawSeaPills)
    this.layer = { canvas, ...b, k, key, ticks, pills: sea ? portData.map((p) => p.badge) : null };
    const ms = performance.now() - t0;
    this.stats.bakes += 1;
    this.stats.bakeMs += ms;
    this.requestDraw();
  }

  /** Pieces are drawn larger on phones so they read clearly against the tiles. */
  get pieceScale() { return this.game.isMobileLayout ? 1.34 : 1.12; }

  /** Number tokens grow on phones so the digits stay readable (≈14 px at 390 wide). */
  get tokenScale() {
    if (!this.game.isMobileLayout) return 1;
    // v0.96: where the fitted hex is small (a landscape phone, the 6-player board on a short phone) the tokens grow up
    // to 15% more, so their numbers stay readable; chosen from the fit, so zooming never resizes them
    const fx = (this.game._fitScale || 0) * (this.game.geometry?.hexSize || 0);
    return fx > 0 && fx < 24 ? 1.38 * Math.min(1.15, 24 / fx) : 1.38;
  }

  drawToken(ctx, x, y, n, k) {
    const s = this.theme.tokenStyle;
    const hot = n === 6 || n === 8;
    const col = hot ? s.hot : s.ink;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(this.tokenScale, this.tokenScale);
    ctx.shadowColor = "rgba(27,42,42,.28)";
    ctx.shadowBlur = 4.8 * k;
    ctx.shadowOffsetX = 2 * k;
    ctx.shadowOffsetY = 3 * k;
    if (s.torn) { // a theme's own disc outline: [[path, colour], ...], bottom first (the Paper style's torn discs)
      s.torn.forEach(([d, fill]) => { ctx.fillStyle = fill; ctx.fill(P2D(d)); ctx.shadowColor = "transparent"; });
    } else {
    ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.fillStyle = s.fill; ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 1.2; ctx.strokeStyle = s.ring; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, s.r - 4, 0, Math.PI * 2); ctx.lineWidth = 1; ctx.strokeStyle = s.inner; ctx.stroke();
    }
    ctx.fillStyle = col;
    ctx.font = `${s.weight} ${hot ? s.hotSize : s.size}px ${s.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(String(n), 0, hot ? s.hotDy : s.dy);
    drawPips(ctx, s, n, hot ? s.pipHot || col : s.pipInk || col);
    ctx.restore();
  }

  // ── change detection → animations ──────────────────────────────────────
  snapshot() {
    const g = this.game.geometry;
    const nodes = new Map();
    g.nodes.forEach((n) => { if (n.structure) nodes.set(n.id, n.structure + ":" + n.owner); });
    const edges = new Set(g.edges.filter((e) => e.owner != null).map((e) => e.id));
    const fog = this.game.fog ? new Set(g.hexes.filter((h) => h.resource === "fog").map((h) => h.id)) : null; // w81 Fog: the hexes still under the fog
    const ports = this.game.fog ? new Set((this.game.ports || []).map((p) => p.edgeId)) : null; // w81 Fog: the harbours in sight
    return { nodes, edges, robber: this.game.robberHexId, gen: this.game.gameGen, roll: this.game.highlightRoll, fog, ports };
  }

  detectChanges(now) {
    const cur = this.snapshot();
    const prev = this.known;
    this.known = cur;
    if (!prev || prev.gen !== cur.gen) return;
    const M = this.theme.motion;
    for (const [id, v] of cur.nodes) {
      const old = prev.nodes.get(id);
      if (old === v) continue;
      const [type] = v.split(":");
      if (type === "settlement" && old && old.startsWith("city")) continue; // Undo of a city: no drop
      if (type === "city" && old && old.startsWith("settlement")) this.anims.push({ kind: "city", id, start: now, dur: 1350 * M.k });
      else this.anims.push({ kind: "drop", id, start: now, dur: 1100 * M.k });
    }
    for (const id of cur.edges) if (!prev.edges.has(id)) this.anims.push({ kind: "road", id, start: now, dur: 700 * M.k });
    if (prev.robber != null && cur.robber !== prev.robber) this.anims.push({ kind: "robber", from: prev.robber, to: cur.robber, start: now, dur: 1400 * M.k });
    if (cur.roll && cur.roll !== prev.roll && cur.roll.number) this.anims.push({ kind: "glow", number: cur.roll.number, start: now, dur: 2500 });
    // w81 the fog lifts: one clear sequence per hex (clouds part, the tile shows, a brief gold ring), the hexes of one look ~150 ms apart; a harbour
    // that comes into sight pulses once when its coast has shown
    if (prev.fog && cur.fog) {
      let i = 0;
      const nRev = [...prev.fog].filter((id) => !cur.fog.has(id)).length, step = nRev > 8 ? 40 : 150; // the end of the game lifts it all: a quick ripple
      prev.fog.forEach((id) => { if (!cur.fog.has(id)) this.anims.push({ kind: "reveal", id, start: now + step * i++, dur: 1300 * M.k }); });
      if (prev.ports && cur.ports) cur.ports.forEach((e) => { if (!prev.ports.has(e)) this.anims.push({ kind: "portPulse", edgeId: e, start: now + step * i + 500, dur: 1300 }); });
    }
  }

  /** w81 the fog's night colours: only on a board drawn at night (Sunny Island's Night / Dusk art); Wood and Silhouette keep their daylight board. */
  fogNight() { return (this.theme.chrome || this.theme.id) === "A" && ["night", "dusk"].includes(document.documentElement.dataset.palette); }

  animFor(kind, id) { return this.anims.find((a) => a.kind === kind && a.id === id); }

  // ── frame ────────────────────────────────────────────────────────────────
  /** Called from the game's rAF loop. Draws only when needed. */
  frame(now) {
    const g = this.game;
    if (!g.geometry) return;
    const k = this.targetK();
    const key = this.boardKey(k);
    // While a pinch / pan / zoom animation runs, keep drawing the cached layer scaled (cheap, 60 fps);
    // re-rasterise at the new scale once the view comes to rest.
    if (key !== this.lastKey && !(g.viewMoving && this.layer)) {
      this.lastKey = key;
      clearTimeout(this._bakeTimer);
      const delay = this.layer ? 90 : 0;
      this._bakeTimer = setTimeout(() => this.bake(k, key).catch((e) => console.warn("board bake failed", e)), delay);
    }
    this.detectChanges(now);
    this.anims = this.anims.filter((a) => now - a.start < a.dur);
    // Placement (v0.81): the legal spots breathe slowly while you place (~30 fps is plenty for that; reduced
    // motion: a static ring, so only the one-off entrance and the bobbing ✓ on desktop redraw)
    const placing = this.placementActive();
    const pulsing = placing && (now - (this._placeStart || 0) < 1300 || (g.confirmBuild && !g.isMobileLayout) || !motionReduced());
    // v0.81 robber mode: the lifted robber hovers and the legal tiles breathe until a tile is chosen
    const robberWait = this.robberModeOn();
    if (robberWait && this._robModeStart == null) this._robModeStart = now;
    if (!robberWait) this._robModeStart = null;
    if (!this.dirty && !this.anims.length && !(pulsing && now - (this._lastPulse || 0) > 30) && !(robberWait && !motionReduced())) return;
    this.dirty = false;
    this._lastPulse = now;
    const t0 = performance.now();
    this.draw(now);
    const ms = performance.now() - t0;
    this.stats.frames += 1;
    this.stats.drawMs += ms;
    if (ms > this.stats.maxMs) this.stats.maxMs = ms;
  }

  /** The human must move the robber (or pirate) and has not picked a tile yet. */
  robberModeOn() {
    const g = this.game;
    return !g.winner && g.pendingAction === "robber" && !!g.currentPlayer?.isHuman && g.confirmBuild?.type !== "robber" && !g.robberVictimOptions?.length;
  }

  placementActive() {
    const g = this.game;
    const human = g.currentPlayer?.isHuman;
    if (g.winner) return false;
    if (g.setupPhase) return !!(human && g.setupAction);
    return !!(human && g.pendingAction);
  }

  draw(now) {
    const g = this.game, T = this.theme, ctx = g.ctx, u = this.u;
    const reduced = motionReduced();
    ctx.setTransform(g.pixelRatio, 0, 0, g.pixelRatio, 0, 0);
    ctx.clearRect(0, 0, g.boardWidth, g.boardHeight);
    ctx.save();
    ctx.translate(g.view.offsetX, g.view.offsetY);
    ctx.scale(g.view.scale, g.view.scale);
    ctx.translate(g.geometry.centerX, g.geometry.centerY);
    ctx.scale(u, u);
    const devK = u * g.view.scale * g.pixelRatio; // device px per art unit (for shadows)

    // 1. static board layer
    const L = this.layer;
    if (L) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(g.boardLife?.landLayer(this) || L.canvas, L.minX, L.minY, L.W, L.H); // w80: the layer with the worked land in it
    } else {
      this.drawFallbackBoard(ctx, devK);
    }

    if (this.land) this.drawLand(ctx); // w111
    // 1a. w81 Fog: a hex the fog just lifted from: the cloud cover thins and drifts apart, a light ring shows where
    if (g.fog) this.drawFogFrontier(ctx);
    this.anims.forEach((a) => { if (a.kind === "reveal") this.drawReveal(ctx, a, now, reduced); else if (a.kind === "portPulse") this.drawPortPulse(ctx, a, now, reduced); });

    // 1b. harbour corners: a small accent tick where each pier meets the coast (under every piece and marker;
    //     none on a corner that holds a settlement / city)
    if (L?.ticks) this.harbourDots().forEach((t) => { if (!t.hidden && !g.geometry.nodes[t.id]?.structure) drawPierDot(ctx, t, t.fill, t.line); });

    // 2. rolled number: calm outline on the producing tiles
    const glow = this.anims.find((a) => a.kind === "glow");
    if (glow) this.drawGlow(ctx, glow, now, reduced);

    // 3. robber dim (cross-fades while the robber moves)
    const rob = this.anims.find((a) => a.kind === "robber");
    const robT = rob ? clamp01((now - rob.start) / rob.dur) : 1;
    if (rob && !reduced) {
      this.dimHex(rob.from, 1 - clamp01((robT * 1400 - 200) / 500));
      this.dimHex(rob.to, clamp01((robT * 1400 - 900) / 500));
    } else this.dimHex(g.robberHexId, 1);

    // 3a. w92 the seasonal look: the decorated tree on the desert (under the robber and the pieces)
    this._season = seasonLook();
    this.drawSeasonTree(ctx);
    this.drawSeasonFireworks(ctx);

    // 3b. w80 Living board: the worked patches beside the towns (static; under the placement dim, the robber targets, roads and pieces)
    g.boardLife?.drawPatchesArt(ctx, this);

    // 4. robber-mode targets
    // 4b. build / setup placement: the board dims a touch so the legal spots (drawn on top, step 8) pop
    // (v0.82: before the robber's legal-tile outlines, so those stay at full strength)
    if (this.placementActive()) this.dimForPlacement(ctx, now, reduced);
    else this._dimFrom = null;
    if (g.pendingAction === "robber" && g.currentPlayer?.isHuman) this.drawRobberTargets(ctx, now, reduced);


    // 5. roads
    this.drawRoads(ctx, now, reduced);
    if (g.sea) drawShips(this, ctx, now, reduced, devK, drawSpec); // ⚓ ships sail between roads and buildings

    // 6. buildings, y-sorted
    const blds = g.geometry.nodes.filter((n) => n.structure).sort((a, b) => a.y - b.y);
    blds.forEach((n) => this.drawBuilding(ctx, n, now, reduced, devK));

    // 7. robber
    this.drawRobber(ctx, rob, robT, reduced, devK);
    if (g.sea) drawPirateAndChips(this, ctx, now, reduced, devK, drawSpec); // ⚓ pirate, +2 island chips

    g._drawStealSpots?.(ctx, (p) => this.toArt(p.x, p.y), 1 / (this.u * g.view.scale), g.geometry.hexSize / this.u); // w86 whom you can rob on the chosen tile
    if (g.sea) this.drawSeaPills(ctx); // ⚓ harbour pills on top of ships (v0.94)

    // 8. placement hints + ghost + confirm
    if (this.placementActive()) this.drawPlacement(ctx, now, reduced, devK);
    if (g.sea && g._seaPreview) drawSeaPreview(this, ctx, devK); // ⚓ v1.31 what each option of the Build / Move ship chooser means
    if (g.pendingAction === "robber" && g.confirmBuild?.type === "robber" && !g.isMobileLayout && g.currentPlayer?.isHuman) this.drawConfirm(ctx, now, reduced, devK);

    // 8b. analysis mode: the bot's candidate scores (calm glows, dashed roads, robber damage)
    g.drawAnalysisOverlayArt?.(ctx);

    // 9. dust / sparks
    this.anims.forEach((a) => this.drawParticles(ctx, a, now, reduced));
    ctx.restore();
  }

  /** ⚓ v0.94 Seafarers: ships sail right past the harbours (a coastal chain ran over a pill), so each pill is copied
   *  from the baked layer again above the ships and the pirate, and gets a dark rim (v0.96: 2 css px dark teal #0F3034): a cream pill on the
   *  bright Seafarers sea was ~1.5:1, the rim makes its edge >= 3:1 on any sea. Piers and dots stay under the pieces. */
  drawSeaPills(ctx) {
    const L = this.layer, g = this.game;
    if (!L?.pills) return;
    const px = 1 / (this.u * g.view.scale), rw = 1.5 * px; // v1.86: 1.5 px, resource-coloured; v0.96: a thinner dark-teal rim (was 2.4 px near-black: read as a sticker); >= 3:1 on every sea
    const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); };
    const T = ctx.getTransform();
    // v1.86 the rim is the harbour's own colour, darkened (like the main-island pills' resource outline), not one dark teal
    const RIM = { wood: "#1F5A2B", brick: "#7A2F18", sheep: "#3F6A1A", wheat: "#7A5410", ore: "#3A4558", any: "#2A4650" };
    L.pills.forEach((q, qi) => {
      const rim = RIM[g.ports?.[qi]?.type] || RIM.any;
      const x0 = q.x - q.w / 2, y0 = q.y - q.h / 2;
      ctx.save();
      rr(x0, y0, q.w, q.h, q.r); ctx.clip();
      const sx = (x0 - L.minX) * L.k, sy = (y0 - L.minY) * L.k;
      ctx.drawImage(L.canvas, sx, sy, q.w * L.k, q.h * L.k, x0, y0, q.w, q.h);
      ctx.restore();
      // v1.00: the rim filled out to whole device pixels (outer edge rounded outward, inner edge onto the pill's own edge
      // pixel), so it never lands as two half-strength rows: a crisp 2 px dark-teal ring at any sub-pixel position
      const fl = (v, a, e, up) => (a ? ((up ? Math.ceil : Math.floor)(a * v + e - (up ? 1e-3 : -1e-3)) - e) / a : v);
      const ox0 = fl(x0 - rw, T.a, T.e, false), oy0 = fl(y0 - rw, T.d, T.f, false), ox1 = fl(x0 + q.w + rw, T.a, T.e, true), oy1 = fl(y0 + q.h + rw, T.d, T.f, true);
      const ix0 = fl(x0, T.a, T.e, true), iy0 = fl(y0, T.d, T.f, true), ix1 = fl(x0 + q.w, T.a, T.e, false), iy1 = fl(y0 + q.h, T.d, T.f, false);
      ctx.beginPath();
      if (ctx.roundRect) { ctx.roundRect(ox0, oy0, ox1 - ox0, oy1 - oy0, q.r + rw); ctx.roundRect(ix0, iy0, ix1 - ix0, iy1 - iy0, Math.max(0, q.r - (iy0 - y0))); } else { ctx.rect(ox0, oy0, ox1 - ox0, oy1 - oy0); ctx.rect(ix0, iy0, ix1 - ix0, iy1 - iy0); }
      if (this.theme.seaPillRim) { ctx.fillStyle = this.theme.seaPillRim; ctx.fill("evenodd"); } // v1.87 no extra dark rim: the pill is the same cream pill with its own resource outline as on a classic board
    });
  }

  drawFallbackBoard(ctx) {
    const T = this.theme, P = T.palette;
    const fill = { wood: P.forest[0], brick: P.terra[0], sheep: P.pasture[0], wheat: P.wheat[0], ore: P.slate[0], desert: P.desert[0], gold: "#E5BC52" };
    this.game.geometry.hexes.forEach((h) => {
      if (h.resource === "sea") return; // ⚓
      const c = this.hexArt(h);
      ctx.save(); ctx.translate(c.x, c.y);
      ctx.fillStyle = P.sand; ctx.fill(HEX_P(110));
      ctx.fillStyle = fill[h.resource] || P.sand; ctx.fill(HEX_P(97));
      ctx.restore();
      if (h.number) this.drawToken(ctx, c.x, c.y + (T.tokenDy || 0), h.number, 1);
    });
  }

  /** w111 A still picture (the AI tab, the heat maps) next to a board in 3D: the drawn tiles in the colours of that board. The numbers keep theirs; the pieces come later. */
  drawLand(ctx) {
    const T = this.theme, r = (T.tokenStyle?.r || 15) * this.tokenScale + 3;
    this.game.geometry.hexes.forEach((h) => {
      const c = this.hexArt(h), col = !h.lake && this.land[h.resource]; if (!col) return; const p = new Path2D(HEX_P(97)); if (h.number) p.arc(0, T.tokenDy || 0, r, 0, Math.PI * 2);
      ctx.save(); ctx.translate(c.x, c.y); ctx.fillStyle = col; ctx.globalCompositeOperation = "color"; ctx.globalAlpha = 0.85; ctx.fill(p, "evenodd"); ctx.globalCompositeOperation = "multiply"; ctx.globalAlpha = 0.32; ctx.fill(p, "evenodd"); ctx.restore();
    });
  }

  dimHex(hexId, a) {
    if (hexId == null || a <= 0) return;
    const ctx = this.game.ctx;
    const c = this.hexArt(this.game.geometry.hexes[hexId]);
    ctx.save(); ctx.translate(c.x, c.y);
    ctx.globalAlpha = a;
    ctx.fillStyle = this.theme.dimFill;
    ctx.fill(HEX_P(97));
    ctx.restore();
  }

  /** w81 Fog: the reveal of one hex, one sequence: until its turn (the hexes of one look are staggered) the hex stays fully covered; then the cover
   *  parts in a short beat (two cloud halves slide apart and fade), the tile shows with its number, and a brief gold ring closes it. The baked layer
   *  may still show the fog or already the tile under the cover: the cover is opaque until it parts, so nothing shows early. Reduced motion: the cover
   *  fades, the ring shows. */
  drawReveal(ctx, a, now, reduced) {
    const h = this.game.geometry.hexes[a.id];
    if (!h) return;
    const t = (now - a.start) / a.dur, c = this.hexArt(h);
    const night = this.fogNight();
    const base = night ? "#7C8997" : "#D6E1E8", puff = night ? "rgba(226,232,239,.95)" : "rgba(255,255,255,.95)";
    ctx.save(); ctx.translate(c.x, c.y);
    const part = clamp01(t / 0.35); // the cover parts in the first third
    if (part < 1) {
      const e = reduced ? part : easing("cubic-bezier(.4,0,.2,1)")(part);
      ctx.save(); ctx.clip(HEX_P(100));
      ctx.globalAlpha = 1 - e;
      ctx.fillStyle = base; ctx.fill(HEX_P(100));
      if (!reduced) {
        ctx.fillStyle = puff;
        [[-1, -0.35, 44], [1, 0.3, 40], [-0.7, 0.55, 30], [0.75, -0.6, 28]].forEach(([dx, dy, r]) => {
          ctx.beginPath(); ctx.ellipse(dx * (20 + 90 * e), dy * (20 + 40 * e), r * 1.4, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
        });
      }
      ctx.restore();
    }
    // r3: every new hex, sea too; inset from the corners so a piece standing there (the new settlement) keeps clear of it
    const rt = clamp01((t - 0.3) / 0.7);
    if (rt > 0 && rt < 1) {
      ctx.globalAlpha = Math.sin(rt * Math.PI) * 0.95;
      ctx.lineWidth = 8;
      ctx.strokeStyle = night ? "#FFD979" : "#F2C14E";
      ctx.lineJoin = "round";
      ctx.stroke(HEX_P(72));
    }
    ctx.restore();
  }

  /** w81 Fog: a harbour that came into sight: one gold ring round its badge, widening and fading. */
  drawPortPulse(ctx, a, now, reduced) {
    const t = (now - a.start) / a.dur;
    if (t <= 0 || t >= 1) return;
    const i = (this.game.ports || []).findIndex((p) => p.edgeId === a.edgeId), q = i >= 0 ? this.portData()[i]?.badge : null;
    if (!q) return;
    const night = this.fogNight();
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.95;
    ctx.lineWidth = 6 * (1 - t) + 2;
    ctx.strokeStyle = night ? "#FFD979" : "#E7A92E";
    const r = (Math.max(q.w || 60, q.h || 30) * 0.6) * (reduced ? 1 : 1 + 0.6 * t);
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  /** w81 Fog: the first time you could build into the fog (your turn, after the set-up: a fogged hex one road away from your pieces) the one-time
   *  hint says so (r3: no outlines on the board any more). */
  drawFogFrontier(ctx) {
    const g = this.game, me = g.currentPlayer;
    if (!me?.isHuman || g.setupPhase || g.winner || g.phase === "robber" || !g.fog) return;
    const G = g.geometry, near = new Set();
    const mine = new Set([...me.settlements, ...me.cities]);
    me.roads.forEach((e) => G.edges[e].nodes.forEach((n) => mine.add(n)));
    mine.forEach((n) => G.nodes[n].edgeIds.forEach((eid) => {
      const e = G.edges[eid]; if (e.owner != null) return;
      e.nodes.forEach((m) => G.nodes[m].adjacentHexes.forEach((h) => { if (G.hexes[h].resource === "fog") near.add(h); }));
    }));
    if (!near.size) return; // r3: no outlines (they read as unexplained); the one-time hint says it in words
    if (!this._fogHinted) { try { this._fogHinted = g._fogHintOnce?.() !== false; } catch (_) { this._fogHinted = true; /* a hint must not break the frame */ } }
  }

  /** Rolled number: a calm warm outline on the producing tiles that fades in and out (no glow, no flashing). */
  drawGlow(ctx, a, now, reduced) {
    const g = this.game;
    const el = now - a.start;
    const fadeIn = reduced ? 1 : clamp01(el / 300);
    const fadeOut = 1 - clamp01((el - 1900) / 600);
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0) return;
    g.geometry.hexes.forEach((h) => {
      if (h.number !== a.number || h.id === g.robberHexId) return;
      const c = this.hexArt(h);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.globalAlpha = alpha;
      ctx.lineJoin = "round";
      ctx.lineWidth = 7;
      ctx.strokeStyle = "rgba(255,247,222,.95)";
      ctx.stroke(HEX_P(91));
      ctx.restore();
    });
  }

  /**
   * Robber mode: tiles the robber may not go to are dimmed, every legal tile carries a soft outline that
   * breathes slowly (static with reduced motion) until one is chosen, and the chosen (or hovered) tile
   * gets a solid white outline plus a ghost robber.
   */
  drawRobberTargets(ctx, now = performance.now(), reduced = false) {
    const g = this.game, mover = g.currentPlayer;
    const legal = new Set(g._legalRobberHexes(mover).map((h) => h.id));
    const sel = g.confirmBuild?.type === "robber" ? g.confirmBuild.id : null;
    const px = 1 / (this.u * g.view.scale);
    g.geometry.hexes.forEach((h) => {
      // ⚓ Seafarers: the sea is never dimmed (robber mode simply ignores it; pirate mode dims the land)
      if (!legal.has(h.id)) { if (h.id !== g.robberHexId && !(g.sea && h.resource === "sea")) { this.dimHex(h.id, 1); this.dimHex(h.id, 1); } return; }
      const c = this.hexArt(h);
      // v0.82: no white rim on every legal tile (nearly all of them are legal: it read as heavy borders). The
      // illegal tiles are dimmed (above); the legal ones only brighten very slightly on a slow beat, and the tile
      // under the finger / mouse (or the picked one) gets a thin outline in soft ink. The hovering robber and the
      // ticker prompt stay the main cue.
      if (sel == null && h.id !== g.hoverHexId && h.id !== g.robberHexId && !(g.sea && h.id === g.sea.pirateHexId)) {
        const t = ((now - (this._robModeStart ?? now)) / 2400) * Math.PI * 2;
        // v1.86 r7: a visible ring (soft white over a thin dark one, so it reads on pale and dark tiles, Night too) that pulses
        const k = reduced ? 0.85 : 0.75 + 0.25 * Math.sin(t);
        ctx.save(); ctx.translate(c.x, c.y);
        ctx.fillStyle = `rgba(255,255,255,${(0.05 + 0.05 * k).toFixed(3)})`; ctx.fill(HEX_P(97));
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(4.5, 4 * px); ctx.strokeStyle = `rgba(20,32,36,${(0.28 * k).toFixed(3)})`; ctx.stroke(HEX_P(86));
        ctx.lineWidth = Math.max(3, 2.8 * px); ctx.strokeStyle = `rgba(255,255,255,${(0.95 * k).toFixed(3)})`; ctx.stroke(HEX_P(86));
        ctx.restore();
        return;
      }
      if (h.id === sel || h.id === g.hoverHexId) {
        ctx.save(); ctx.translate(c.x, c.y);
        ctx.lineJoin = "round";
        if (h.id === sel) [[7, "rgba(16,30,36,.7)"], [4, "#FFFFFF"]].forEach(([w, c]) => { ctx.lineWidth = w * px; ctx.strokeStyle = c; ctx.stroke(HEX_P(90)); }); // w86 the chosen tile stands out
        else { ctx.lineWidth = Math.max(2, 1.5 * px); ctx.strokeStyle = "rgba(20,32,36,.3)"; ctx.stroke(HEX_P(93)); }
        ctx.restore();
      }
    });
    const ghostAt = sel ?? (g.hoverHexId != null && legal.has(g.hoverHexId) ? g.hoverHexId : null);
    if (ghostAt != null && g.sea && g.geometry.hexes[ghostAt].resource === "sea") ghostPirate(this, ctx, ghostAt, sel != null ? 0.75 : 0.5, drawSpec); // ⚓
    else if (ghostAt != null) {
      const rp = this.robberPos(ghostAt);
      ctx.save(); ctx.translate(rp.x, rp.y + 32); ctx.scale(this.pieceScale, this.pieceScale); ctx.translate(0, -32);
      drawSpec(ctx, this.theme.pieces.robber, sel != null ? { k: this.u * g.view.scale * g.pixelRatio, rim: this.theme.rim, rimW: this.theme.rimW ?? 5 } : { alpha: 0.5 });
      ctx.restore();
    }
  }

  roadEnds(edge, trim = this.theme.road.trim) {
    const a = this.nodeArt(edge.nodes[0]), b = this.nodeArt(edge.nodes[1]);
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy), k = trim / L;
    return [{ x: a.x + dx * k, y: a.y + dy * k }, { x: b.x - dx * k, y: b.y - dy * k }];
  }

  /** A road segment, or (a = [[a, b], ...]) several stroked as one path. `pass` (0 shadow, 1 rim,
   *  2 outline, 3 body, 4 highlight) draws a single layer: the board draws all roads layer by layer
   *  as joined paths, so touching segments meet seamlessly and translucent layers never double up. */
  strokeRoad(ctx, a, b, c, alpha = 1, rim = true, pass = null) {
    const R = this.theme.road;
    const w = this.game.isMobileLayout ? 1.25 : 1.05;
    const on = (i) => pass == null || pass === i;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = "round";
    const list = Array.isArray(a) ? a : [[a, b]];
    const line = () => { ctx.beginPath(); list.forEach(([p, q]) => { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }); };
    if (R.torn) { // a theme's own road outline (the Paper style's torn strips), in the same layers
      const px = 1 / (this.u * this.game.view.scale), outer = Math.max(R.outer * w, R.inner * w + 2 * PIECE_OUTLINE_PX * px);
      const strip = (width) => { const path = new Path2D(); list.forEach(([p, q]) => path.addPath(new Path2D(R.torn(p, q, width)))); return path; };
      if (on(0)) { ctx.save(); ctx.translate(2, 3.5); ctx.fillStyle = R.shadow; ctx.fill(strip(outer + 2)); ctx.restore(); }
      if (on(1) && rim) { ctx.strokeStyle = pieceHalo(this.night); ctx.lineWidth = PIECE_HALO_PX * px; ctx.lineJoin = "round"; ctx.stroke(strip(outer)); }
      if (on(2)) { ctx.fillStyle = c.line || c.dark; ctx.fill(strip(outer)); }
      if (on(3)) { ctx.fillStyle = c.base; ctx.fill(strip(R.inner * w)); }
      ctx.restore();
      return;
    }
    if (on(0)) { ctx.save(); ctx.translate(2, 3.5); line(); ctx.strokeStyle = R.shadow; ctx.lineWidth = R.outer * w + 2; ctx.stroke(); ctx.restore(); }
    // v0.96: the outline at least 1 css px each side of the body, in a soft 1.5 css px white (Night: cream) halo
    const px = 1 / (this.u * this.game.view.scale), outer = Math.max(R.outer * w, R.inner * w + 2 * PIECE_OUTLINE_PX * px);
    if (on(1) && rim) { line(); ctx.strokeStyle = pieceHalo(this.night); ctx.lineWidth = outer + PIECE_HALO_PX * px; ctx.stroke(); }
    if (on(2)) { line(); ctx.strokeStyle = c.line || c.dark; ctx.lineWidth = outer; ctx.stroke(); }
    if (on(3)) { line(); ctx.strokeStyle = c.base; ctx.lineWidth = R.inner * w; ctx.stroke(); }
    if (on(4)) { ctx.save(); ctx.translate(-0.8, -1.4); ctx.globalAlpha = alpha * 0.85; line(); ctx.strokeStyle = c.light; ctx.lineWidth = R.hi * w; ctx.stroke(); ctx.restore(); }
    ctx.restore();
  }

  pc(player) { return this.theme.pc[this.theme.seatKeys[player.id]] || this.theme.pc.blue; }

  /** All built roads, layer by layer (v0.82: each segment inset from its nodes, so the pieces stay countable;
   *  the joined paths are separate sub-paths that no longer touch), buildings drawn after sit on the nodes. */
  drawRoads(ctx, now, reduced) {
    const g = this.game;
    const segs = g.geometry.edges.filter((e) => e.owner != null && !e.ship).map((e) => this.roadSeg(e, g.players[e.owner], now, reduced)); // ⚓ ships drawn apart
    // shadow + rim: one path for every settled road; outline/body/highlight: one path per player
    const settled = segs.filter((s) => s.alpha >= 1), fading = segs.filter((s) => s.alpha < 1);
    const groups = new Map();
    settled.forEach((s) => { if (!groups.has(s.c)) groups.set(s.c, []); groups.get(s.c).push([s.a, s.b]); });
    const all = settled.map((s) => [s.a, s.b]);
    if (all.length) { this.strokeRoad(ctx, all, null, null, 1, true, 0); this.strokeRoad(ctx, all, null, null, 1, true, 1); }
    for (let pass = 2; pass <= 4; pass += 1) groups.forEach((list, c) => this.strokeRoad(ctx, list, null, c, 1, true, pass));
    fading.forEach((s) => this.strokeRoad(ctx, s.a, s.b, s.c, s.alpha, true));
  }

  /** v0.82 "two roads melt into one": every road is its own piece. Each segment stops short of its nodes by its
   *  cap radius plus ROAD_JOINT art units, so its outline closes around both rounded ends and a small joint
   *  (~2–3 px at fit on a phone, growing with zoom) shows at every node, also where two players' roads meet. */
  roadInset() { return (this.theme.road.outer * (this.game.isMobileLayout ? 1.25 : 1.05)) / 2 + ROAD_JOINT; }

  roadSeg(edge, player, now, reduced) {
    let [a, b] = this.roadEnds(edge, this.roadInset());
    const an = this.animFor("road", edge.id);
    let alpha = 1;
    if (an) {
      const t = clamp01((now - an.start) / an.dur);
      if (reduced) alpha = clamp01(t / 0.3);
      else {
        const p = Math.max(0.02, easing(this.theme.motion.out)(t));
        b = { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
        alpha = 0.4 + 0.6 * clamp01(t / 0.2);
      }
    }
    return { a, b, c: this.pc(player), alpha };
  }

  drawBuilding(ctx, node, now, reduced, devK) {
    const T = this.theme, g = this.game;
    const player = g.players[node.owner];
    const c = this.pc(player);
    const p = this.toArt(node.x, node.y);
    const M = T.motion;
    const drop = this.animFor("drop", node.id);
    const city = this.animFor("city", node.id);
    const isCity = node.structure === "city";
    // w80: a settlement you can upgrade right now wears its round marker; its chimney would poke out above it, so it is left off meanwhile
    if (this._noChimAt !== now) { this._noChimAt = now; this._noChim = this.placementActive() ? new Set(this.legalSpots().cities || []) : null; }
    let spec = isCity ? T.pieces.city(c) : T.pieces.settlement(c);
    if (!isCity && this._noChim?.has(node.id)) spec = spec.filter((q) => !q.chimney);
    const dy = isCity ? T.pieces.cityDy : T.pieces.settlementDy;
    if (city && !reduced) {
      const t = now - city.start;
      // old settlement sinks (0..450ms), city rises (380..1130ms)
      const o = kf(clamp01(t / (450 * M.k)), [{ o: 0, sx: 1, sy: 1, y: 0, a: 1, ease: M.inOut }, { o: 0.4, sx: 1.1, sy: 0.85, y: 0, a: 1, ease: M.inOut }, { o: 1, sx: 0.2, sy: 0.2, y: 30, a: 0 }]);
      if (o.a > 0.01) this.stamp(ctx, T.pieces.settlement(c), p.x, p.y + T.pieces.settlementDy, o, devK);
      const n = kf(clamp01((t - 380 * M.k) / (750 * M.k)), [{ o: 0, sx: 0.2, sy: 0.4, y: 40, a: 0, ease: M.pop }, { o: 0.55, sx: 0.95, sy: 1.15, y: -14, a: 1, ease: M.pop }, { o: 0.75, sx: M.squash[0] * 0.95, sy: M.squash[1] * 1.05, y: 0, a: 1, ease: M.pop }, { o: 1, sx: 1, sy: 1, y: 0, a: 1 }]);
      if (t > 380 * M.k) this.stamp(ctx, spec, p.x, p.y + dy, n, devK);
      return;
    }
    if (drop && !reduced) {
      const t = clamp01((now - drop.start) / (900 * M.k));
      const [sx, sy] = M.squash;
      const s = kf(t, [{ o: 0, y: -110, sx: 0.9, sy: 1.12, a: 0, ease: M.fall }, { o: 0.15, a: 1, y: -88, sx: 0.9, sy: 1.12, ease: M.fall }, { o: 0.45, y: 0, sx: 0.92, sy: 1.1, a: 1, ease: "linear" }, { o: 0.55, y: 0, sx, sy, a: 1, ease: M.out }, { o: 0.72, y: -8, sx: 0.96, sy: 1.05, a: 1, ease: M.inOut }, { o: 1, y: 0, sx: 1, sy: 1, a: 1 }]);
      this.stamp(ctx, spec, p.x, p.y + dy, s, devK);
      return;
    }
    const fade = (drop || city) && reduced ? clamp01((now - (drop || city).start) / 220) : 1;
    this.stamp(ctx, spec, p.x, p.y + dy, { sx: 1, sy: 1, y: 0, a: fade }, devK);
    // w92 the seasonal look: a string of tiny warm lights on the town (still; at night they glow softly)
    if (fade >= 1 && this._season?.lights) {
      const k = this.pieceScale * PIECE_GROW;
      ctx.save(); ctx.translate(p.x, p.y + dy); ctx.scale(k, k);
      drawLights(ctx, LIGHTS[isCity ? "city" : "settlement"], this.night);
      ctx.restore();
    }
  }

  /** w92 the seasonal look: one decorated tree on each desert, on the side away from the robber's spot (still). */
  drawSeasonTree(ctx) {
    if (!this._season?.tree) return;
    const g = this.game, side = (this.theme.robberDx || 46) >= 0 ? -1 : 1;
    g.geometry.hexes.forEach((h) => {
      if (h.resource !== "desert" || h.lake) return;
      if (g.fog && !(g.fog.found?.[h.id] >= 0)) return; // (Fog: nothing of a tile still under the fog)
      const c = this.hexArt(h);
      drawTree(ctx, c.x + side * 42, c.y + 40, 82, this.night);
    });
  }

  /** w98 New Year's Eve: three still bursts of fireworks over the sea round the island, where they keep off the tiles, the harbour labels
   *  and each other (the same places for the same board). */
  drawSeasonFireworks(ctx) {
    if (!this._season?.fireworks) return;
    const g = this.game, land = g.geometry.hexes.filter((h) => h.resource !== "sea").map((h) => this.hexArt(h)); if (!land.length) return;
    const far = Math.max(...land.map((c) => Math.hypot(c.x, c.y))), labels = [];
    try { if (g.ports?.length) harbourBadges(g, harbourScale(g)).forEach((q) => { labels.push(q); if (q.ship) labels.push(q.ship); }); } catch (_) { /* none */ }
    const gap = (x, y) => Math.min(...land.map((c) => Math.hypot(c.x - x, c.y - y) - 125 /* (the beach too) */), ...labels.map((q) => Math.hypot(Math.max(Math.abs(q.x - x) - q.w / 2, 0), Math.max(Math.abs(q.y - y) - q.h / 2, 0))));
    const spots = []; for (let i = 0; i < 36; i += 1) { const a = (i / 36) * Math.PI * 2, R = far + 150, x = Math.cos(a) * R, y = Math.sin(a) * R * 0.92; const gp = gap(x, y); spots.push({ x, y, gp, s: Math.min(gp, 90) - y * 0.05 }); }
    const box = this.fireworkBox(ctx), fits = (p, r) => !box || (p.x - r * 1.15 > box.x0 && p.x + r * 1.15 < box.x1 && p.y - r * 1.15 > box.y0 && p.y + r * 1.15 < box.y1);
    const room = spots.filter((p) => p.gp > 60 /* (room of its own; the slight wish for the top does not count here) */).sort((p, q) => q.s - p.s), pick = [];
    // w98 the open sea under the island (above the hand cards): one bigger burst there, the largest that fits whole
    if (box) { let big = null; for (const x of [0, -90, 90, -180, 180]) for (let y = far * 0.5; y < box.y1; y += 15) { const gp = gap(x, y); if (gp <= 60) continue;
      const r = Math.min(95, gp * 0.8, (box.y1 - y) / 1.15, (y - box.y0) / 1.15, (x - box.x0) / 1.15, (box.x1 - x) / 1.15); if (r >= 50 && (!big || r > big.r + 2)) big = { x, y, gp, r }; }
      if (big) pick.push(big); }
    room.forEach((p) => { const r = Math.min(62, Math.max(34, p.gp * 0.8)); if (pick.length < 3 && fits(p, r) /* w98 whole on the screen, not cut by its edge or under the zoom buttons */ && pick.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > Math.max(260, q.r + r + 90))) pick.push({ ...p, r }); });
    if (!pick.length) { const p = room.find((q) => fits(q, 28)); if (p) pick.push({ ...p, r: 28 }); } // w98 no New Year without one burst: a smaller one, never nearer the labels
    this._fwPicks = pick.map(({ x, y, r }) => ({ x, y, r })); // (for the tests)
    pick.forEach((p, i) => drawFirework(ctx, p.x, p.y, p.r, this.night, i));
  }

  /** w98 The part of the board you see at Fit, in art units: the canvas without the zoom buttons on top and the hand cards over its bottom. Taken while the view is at Fit
   *  and kept while you zoom or pan, so the bursts do not hop about under your finger. */
  fireworkBox(ctx) {
    const g = this.game;
    const W = g.boardWidth, H = g.boardHeight, pr = g.pixelRatio || 1, sig = `${W}x${H}`;
    if (g._userZoomed && this._fwBox?.sig === sig) return this._fwBox; // (a new window size or a turned phone refits, and the area is worked out again)
    try {
      if (!W || !H) return this._fwBox || null;
      const now = performance.now(); if (this._fwTopSig !== sig) this._fwAt = now;
      if (this._fwTopSig !== sig || (now - this._fwAt < 4000 && now - (this._fwLast || 0) > 500)) { // (read in the first seconds at a canvas size, while the hand settles; not each frame)
        this._fwLast = now;
        const cr = ctx.canvas.getBoundingClientRect(), t = document.querySelector(".board-tools")?.getBoundingClientRect();
        this._fwTop = t && t.height && t.bottom > cr.top && t.top < cr.top + cr.height / 3 ? t.bottom - cr.top + 4 : 0; this._fwTopSig = sig;
        // and what lies over its bottom (the hand cards, the bar): from the bottom up, the first row where the board itself is on top
        let y = Math.min(cr.bottom, window.innerHeight) - 2; const xs = [0.2, 0.5, 0.8].map((f) => cr.left + cr.width * f), mine = (e) => e === ctx.canvas || ctx.canvas.contains(e);
        while (y > cr.top + cr.height / 2 && !xs.every((x) => { const e = document.elementFromPoint(x, y); return !!e && (mine(e) || (e.tagName === "CANVAS" && e.parentElement === ctx.canvas.parentElement)); })) y -= 6;
        this._fwBot = Math.max(0, cr.bottom - y);
      }
      const m = ctx.getTransform().inverse(), a = m.transformPoint(new DOMPoint(0, this._fwTop * pr)), b = m.transformPoint(new DOMPoint(W * pr, (H - (this._fwBot || 0)) * pr));
      const box = { sig, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) };
      if (!g._userZoomed) this._fwBox = box; return box;
    } catch (_) { return this._fwBox || null; }
  }

  get night() { return this.theme.paletteId === "night" || this.theme.paletteId === "dusk"; } // v1.04 proposal: dusk = lights on

  /** Draw a piece spec (scaled for the device) with squash/stretch around its base (y≈+16). v0.96: 15% larger, a
   *  1 css px dark outline in a soft white (Night: cream) halo. */
  stamp(ctx, spec, x, y, s, devK) {
    const a = s.a ?? 1, k = this.pieceScale * PIECE_GROW;
    ctx.save();
    ctx.translate(x, y + (s.y || 0));
    ctx.scale(k, k);
    ctx.translate(0, 16);
    ctx.scale(s.sx ?? 1, s.sy ?? 1);
    ctx.translate(0, -16);
    const ap = 1 / (this.u * this.game.view.scale * k); // art units per css px at this size
    drawSpec(ctx, outlined(spec, PIECE_OUTLINE_PX * ap), { alpha: a, k: devK, rim: pieceHalo(this.night), rimW: PIECE_HALO_PX * ap });
    ctx.restore();
  }

  robberPos(hexId) {
    const c = this.hexArt(this.game.geometry.hexes[hexId]);
    const extra = (this.tokenScale - 1) * this.theme.tokenStyle.r;
    return { x: c.x + this.theme.robberDx + extra, y: c.y + this.theme.robberDy };
  }

  /** The robber's flight at t (0..1 of the anim): its place on the ground (art units, x, y), lift (art units, up < 0), turn and squash.
   *  Also used by the living board to keep its wagons behind the robber where it flies (drawRobber and that must agree). */
  robberFlight(rob, t) {
    const M = this.theme.motion, a = this.robberPos(rob.from), b = this.robberPos(rob.to);
    const v = kf(clamp01(t * 1400 / 1100), [{ o: 0, p: 0, lift: 0, rot: 0, sx: 1, sy: 1, ease: M.out }, { o: 0.12, p: 0.15, lift: -14, rot: -8, sx: 1.05, sy: 0.95, ease: M.inOut }, { o: 0.5, p: 0.5, lift: -80, rot: 8, sx: 1.08, sy: 1.08, ease: M.fall }, { o: 0.85, p: 1, lift: 0, rot: 0, sx: M.squash[0], sy: M.squash[1], ease: M.out }, { o: 1, p: 1, lift: 0, rot: 0, sx: 1, sy: 1 }]);
    return { ...v, x: a.x + (b.x - a.x) * v.p, y: a.y + (b.y - a.y) * v.p };
  }

  drawRobber(ctx, rob, t, reduced, devK) {
    const g = this.game, T = this.theme, M = T.motion;
    const now = () => performance.now();
    if (g.robberHexId == null) return;
    // v0.81: once you picked a tile the robber is shown THERE (one robber, not a ghost plus the old one)
    if (!rob && g.pendingAction === "robber" && g.currentPlayer?.isHuman && g.confirmBuild?.type === "robber"
      && !(g.sea && g.geometry.hexes[g.confirmBuild.id]?.resource === "sea")) return;
    let pos = this.robberPos(g.robberHexId), s = { sx: 1, sy: 1, rot: 0 }, sh = 1;
    if (rob && !reduced) {
      const v = this.robberFlight(rob, t);
      pos = { x: v.x, y: v.y };
      sh = 1 + v.lift / 160;
      // shadow on the ground, robber lifted above it
      ctx.save(); ctx.globalAlpha = 0.25 * sh; ctx.fillStyle = "#1B2A2A";
      ctx.beginPath(); ctx.ellipse(pos.x + 2, pos.y + 32, 16 * sh, 5 * sh, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      s = { sx: v.sx, sy: v.sy, rot: v.rot };
      pos = { x: pos.x, y: pos.y + v.lift };
    } else if (this.robberModeOn() && !(g.sea && g.sea.thief === "pirate")) {
      // v0.81: the robber lifts off its tile (a short hop) and hovers until it is placed — "move me".
      // Reduced motion: no hop, no bob; it simply stands a little raised with a shadow under it.
      const el = now() - (this._robModeStart ?? now());
      let lift;
      if (reduced) lift = -12;
      else {
        const hop = clamp01(el / 520);
        lift = hop < 1 ? -26 * Math.sin(hop * Math.PI) - 12 * hop : -12 - 4 * Math.sin(((el - 520) / 1400) * Math.PI * 2);
      }
      const shs = 1 + lift / 120;
      ctx.save(); ctx.globalAlpha = 0.28 * shs; ctx.fillStyle = "#1B2A2A";
      ctx.beginPath(); ctx.ellipse(pos.x + 2, pos.y + 32, 15 * shs, 4.5 * shs, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      pos = { x: pos.x, y: pos.y + lift };
    }
    const k = this.pieceScale;
    this.robberDrawn = { x: pos.x, y: pos.y, flying: !!(rob && !reduced) }; // w80 the living board keeps its wagons behind the robber where it is drawn now (also in flight)
    ctx.save();
    ctx.translate(pos.x, pos.y + 32);
    ctx.rotate((s.rot * Math.PI) / 180);
    ctx.scale(s.sx * k, s.sy * k);
    ctx.translate(0, -32);
    drawSpec(ctx, T.pieces.robber, { k: devK, rim: T.rim, rimW: T.rimW ?? 5 });
    ctx.restore();
  }

  legalSpots() {
    return this.game._legalPlacementSpots() || { nodes: [], cities: [], edges: [], type: null };
  }

  /** v0.81: while placing, every land tile gets a light wash of the theme's dim colour (fades in), so the
   *  lit spots stand out. Pieces are drawn after it and stay at full strength. */
  /** v0.82: no land dim while placing any more (the user found the v0.81 lit spots + dim far too strong). */
  dimForPlacement() { this._dimFrom = null; }

  /**
   * Legal spots only, kept quiet (v0.82, much more subtle than v0.81): each corner is a thin soft ring (~1.5 px,
   * white at ~55%) with a small dot in your colour, no halo; roads are thin faint dashes in your colour, no band.
   * The only motion is a very slow, faint opacity drift (none with reduced motion). The tap targets are unchanged
   * (hit-testing never looked at what is drawn here). Sizes are in screen pixels so they read the same at every zoom.
   */
  drawPlacement(ctx, now, reduced, devK) {
    const g = this.game;
    const { nodes, edges, type, cities = [], ships = [] } = this.legalSpots();
    if (!type || type === "robber") return;
    const cb = g.confirmBuild;
    const px = 1 / (this.u * g.view.scale); // art units per CSS pixel
    const human = g.players[0];
    const c = this.pc(g.currentPlayer || human);
    const key = `${type}:${nodes.join(",")}:${cities.join(",")}:${edges.join(",")}:${ships.join(",")}`;
    if (key !== this._placeKey) { this._placeKey = key; this._placeStart = now; }
    const t = reduced ? 1 : clamp01((now - this._placeStart) / 500);
    const e = easing(this.theme.motion.out)(t); // entrance: the spots fade in once
    // very slow, faint drift 0..1 (reduced motion: held)
    const br = reduced ? 0.5 : 0.5 - 0.5 * Math.cos(((now - this._placeStart) / 3600) * Math.PI * 2);
    const fade = e * (0.82 + 0.18 * br);
    // set-up (most corners legal): quieter dots, ~50% opacity at ~70% size, so the board doesn't turn busy
    const busy = nodes.length + cities.length > 20 ? [0.8, 0.85] : [1, 1];
    // v0.84: one piece chosen on the build card: its spots a little stronger (ring, dot, dashes)
    const k = !g.setupPhase && ["road", "settlement", "city", "ship"].includes(type) ? 1.35 : 1;
    // v2.0.38 your turn's build spots (not set-up's many corners) read clearly on every theme and palette: a soft light halo, a dark
    // outline under the white ring (light tiles: wheat, pasture, desert) and your colour's dot in a white rim (it sat on your own road unseen)
    const strong = !g.setupPhase;
    let quiet = 1; // w51 a set-up spot outside the ten best: drawn at a third of the strength
    const ring = (x, y, r, dot) => {
      if (strong) {
        const R = dot ? 9 * px * (k > 1 ? 1.12 : 1) : r, w = (dot ? 1 : 1.25) * px;
        ctx.save(); ctx.translate(x, y); ctx.globalAlpha = fade;
        const halo = ctx.createRadialGradient(0, 0, R * 0.4, 0, 0, R + 7 * px);
        halo.addColorStop(0, "rgba(255,255,255,.55)"); halo.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, R + 7 * px, 0, Math.PI * 2); if (!dot) ctx.arc(0, 0, R, 0, Math.PI * 2, true); ctx.fill(); // a city: the house stays clear
        ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.lineWidth = 4.6 * w; ctx.strokeStyle = "rgba(16,22,28,.62)"; ctx.stroke();
        ctx.lineWidth = 2.6 * w; ctx.strokeStyle = "#fff"; ctx.stroke();
        if (dot) { ctx.beginPath(); ctx.arc(0, 0, 4.2 * px, 0, Math.PI * 2); ctx.fillStyle = c.base; ctx.fill(); ctx.lineWidth = 1.6 * px; ctx.strokeStyle = "#fff"; ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 5 * px, 0, Math.PI * 2); ctx.lineWidth = 0.9 * px; ctx.strokeStyle = "rgba(16,22,28,.55)"; ctx.stroke(); }
        ctx.restore();
        return;
      }
      ctx.save(); ctx.translate(x, y); ctx.globalAlpha = fade * quiet;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.lineWidth = 2.2 * k * px; ctx.strokeStyle = k > 1 ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.85)"; ctx.stroke();
      if (dot) { ctx.globalAlpha = fade * busy[0] * quiet; ctx.beginPath(); ctx.arc(0, 0, 3 * busy[1] * (k > 1 ? 1.2 : 1) * px, 0, Math.PI * 2); ctx.fillStyle = c.base; ctx.fill(); ctx.lineWidth = 0.8 * px; ctx.strokeStyle = c.line || c.dark || "rgba(0,0,0,.4)"; ctx.stroke(); }
      ctx.restore();
    };
    edges.forEach((id) => {
      if (cb && cb.type === "road" && cb.id === id) return;
      const [a, b] = this.roadEnds(g.geometry.edges[id]);
      ctx.save(); ctx.lineCap = "round"; ctx.globalAlpha = Math.min(1, 0.95 * k) * fade;
      ctx.setLineDash([6 * px, 5 * px]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineWidth = 3.6 * k * px; ctx.strokeStyle = c.base; ctx.stroke();
      ctx.restore();
    });
    if (ships.length) drawShipSpots(this, ctx, ships, cb, { a: 0.4 * fade, e: 0.5 }, c); // ⚓ ghost hulls on the legal edges (v0.98)
    // w51 Roar Special's set-up offers ~90 corners: the ten richest (most pips, ties at the tenth included) at full strength, the rest faded
    const top = g.setupPhase && g.settings?.board === "double" && nodes.length > 20 ? (() => {
      const pips = (id) => g.geometry.nodes[id].adjacentHexes.reduce((a, h) => a + (g.geometry.hexes[h]?.number ? pipCount(g.geometry.hexes[h].number) : 0), 0);
      const sc = nodes.map(pips), cut = [...sc].sort((a, b) => b - a)[Math.min(9, sc.length - 1)];
      return new Set(nodes.filter((_, i) => sc[i] >= cut));
    })() : null;
    nodes.forEach((id) => {
      if (cb && cb.id === id && !["road", "ship"].includes(cb.type)) return;
      const p = this.nodeArt(id);
      quiet = top && !top.has(id) ? 0.34 : 1;
      ring(p.x, p.y, 7 * px * (quiet < 1 ? 0.8 : 1), true);
    });
    quiet = 1;
    cities.forEach((id) => {
      if (cb && cb.id === id && cb.type !== "road") return;
      const p = this.nodeArt(id);
      ring(p.x, p.y - 4, 30, false); // around the settlement itself
    });
    // hover preview (desktop) — a fainter ghost
    const hoverNode = g.hoverNodeId != null && (!cb || cb.id !== g.hoverNodeId) && (nodes.includes(g.hoverNodeId) || cities.includes(g.hoverNodeId)) ? g.hoverNodeId : null;
    const hoverEdge = g.hoverEdgeId != null && (!cb || cb.id !== g.hoverEdgeId) && (edges.includes(g.hoverEdgeId) || ships.includes(g.hoverEdgeId)) ? g.hoverEdgeId : null;
    if (hoverNode != null) this.ghost(ctx, cities.includes(hoverNode) ? "city" : "settlement", hoverNode, c, 0.45, devK);
    if (hoverEdge != null) this.ghost(ctx, edges.includes(hoverEdge) ? "road" : "ship", hoverEdge, c, 0.45, devK);
    if (cb && cb.type !== "robber") {
      this.ghost(ctx, cb.type, cb.id, c, 1, devK);
      if (!g.isMobileLayout) this.drawConfirm(ctx, now, reduced, devK);
    }
  }


  ghost(ctx, type, id, c, alpha, devK) {
    const g = this.game, T = this.theme;
    if (type === "ship") { ghostShip(this, ctx, id, c, alpha, devK, drawSpec); return; } // ⚓
    if (type === "road") {
      const [a, b] = this.roadEnds(g.geometry.edges[id]);
      this.strokeRoad(ctx, a, b, c, 0.6 * alpha, false);
      return;
    }
    const p = this.nodeArt(id);
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.globalAlpha = alpha;
    const picked = alpha >= 1; // v1.20 the chosen spot: a bolder dashed ring on a dark under-ring and a see-through piece, so it never reads as built
    ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.fillStyle = picked ? "rgba(251,246,234,.42)" : "rgba(251,246,234,.3)"; ctx.fill();
    if (picked) { ctx.lineWidth = 5; ctx.strokeStyle = "rgba(20,30,40,.4)"; ctx.stroke(); }
    ctx.setLineDash([5, 4]); ctx.lineWidth = picked ? 3 : 2; ctx.strokeStyle = "#FBF6EA"; ctx.stroke(); ctx.setLineDash([]);
    ctx.translate(0, type === "city" ? -4 : -3);
    ctx.scale(this.pieceScale * PIECE_GROW, this.pieceScale * PIECE_GROW);
    drawSpec(ctx, type === "city" ? T.pieces.city(c) : T.pieces.settlement(c), { alpha: (picked ? 0.62 : 0.75) * alpha, k: devK });
    ctx.restore();
  }

  /** Confirm button above the selected spot (desktop). Same hit area as game.getConfirmIconCenter(). */
  drawConfirm(ctx, now, reduced, devK) {
    const g = this.game, icon = g.getConfirmIconCenter();
    if (!icon) return;
    const p = this.toArt(icon.x, icon.y);
    const r = icon.r / this.u;
    const bob = reduced ? 0 : Math.sin(now / 260) * 2;
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.shadowColor = "rgba(27,42,42,.3)"; ctx.shadowBlur = 6 * devK; ctx.shadowOffsetY = 2 * devK;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = this.theme.confirm.fill; ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 2.5; ctx.strokeStyle = this.theme.confirm.ring; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.42, 0); ctx.lineTo(-r * 0.12, r * 0.3); ctx.lineTo(r * 0.45, -r * 0.32);
    ctx.lineWidth = r * 0.2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = this.theme.confirm.ring; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6, r - 1); ctx.lineTo(6, r - 1); ctx.lineTo(0, r + 8); ctx.closePath(); ctx.fillStyle = this.theme.confirm.fill; ctx.fill();
    ctx.restore();
  }

  drawParticles(ctx, a, now, reduced) {
    if (reduced) return;
    const M = this.theme.motion;
    const el = now - a.start;
    if (a.kind === "drop") {
      const t = (el - 460 * M.k) / (600 * M.k);
      if (t <= 0 || t >= 1) return;
      const p = this.nodeArt(a.id);
      const e = easing(M.out)(t);
      for (let i = 0; i < 5; i += 1) {
        const ang = ((i * 72 + 20) * Math.PI) / 180;
        const d = 4 + (30 + i * 3) * e;
        ctx.save();
        ctx.globalAlpha = t < 0.2 ? (t / 0.2) * 0.9 : 0.9 * (1 - (t - 0.2) / 0.8);
        ctx.translate(p.x + Math.cos(ang) * d, p.y + 14 + Math.sin(ang) * d * 0.45);
        const r = 7 * (0.3 + 1.1 * e);
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = "#F4EEE1"; ctx.fill();
        ctx.beginPath(); ctx.arc(1.5, 1.5, r * 0.7, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,.05)"; ctx.fill();
        ctx.restore();
      }
    }
  }

  /** Screen (CSS px, relative to the canvas) position of a hex centre — used by DOM effects. */
  hexScreen(hexId) {
    const g = this.game, h = g.geometry.hexes[hexId];
    return g.worldToScreen(h.center.x, h.center.y);
  }
}
