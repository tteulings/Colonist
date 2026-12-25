// w80 "Levend bord" / Living board: the 2D DRAWING of the board life simulated in board-life-sim.js (which holds what is where, in board
// coordinates, so a 3D board can reuse it). Purely cosmetic: reads the game state, never writes it, never touches Math.random.
//  * one overlay layer (#boardLife, a div right above #board, pointer-events none, holding one canvas at up to 1.25 device px per css px).
//    Each sprite (a wagon, a boat, a sheep's pasture, a smoke puff, a flock, a lamp, a burst of sparks) is a small cached bitmap, redrawn only
//    when its look changes (a wagon turning, a puff's last shape); each frame only the places that changed are cleared and the sprites there
//    drawn again from those bitmaps (a board-sized layer redrawn whole each frame costs a slow phone too much, more so at 2-3x). ONE loop at
//    15 fps (a timer, then one requestAnimationFrame); the static board is never redrawn for it. It stops when the page is hidden, the
//    setting is off or motion is reduced, or after a
//    drawing failure (once), and idles (a 250 ms poll, the layer hidden) while the board is covered (Home, Settings, a sheet, the review /
//    stats / replay), a replay runs, a pinch / pan runs, cards / dice fly, or you place a piece / move the robber (the legal spots and the
//    robber targets always win). w82: a pause fades the layer out (220 ms) and it fades back in only after 0.8 s without one; the spots a
//    phone lights by itself on your turn do not pause it (the life keeps clear of them); a picked piece or a spot you must pick does.
//  * w82 calm ("te druk"): few things move at once and each starts on its own (see LIMITS / CALM_GAP in board-life-sim.js).
//  * never over a number token, a harbour pill, the robber / pirate or fog. A wagon stays solid along its road and goes UNDER a token, a label
//    or the robber where it is drawn now, also in flight (a wagon touching one is drawn clipped round it, one clip per shape); near the pirate
//    or in the fog it is hidden whole. The other sprites fade out whole before they would touch one (clearance); boats, birds and sheep also
//    keep off the buildings and ships. Each sprite's bitmap is sized to all of it (nothing cut in a straight line).
//  * worked patches: drawn in the main board canvas under the roads and pieces. Themed boards: from ONE cached bitmap at the board layer's size
//    and scale (drawPatchesArt / landCache), rebuilt only when the towns, robber, fog, palette or the layer (theme, style, zoom level) change, and
//    drawn as vectors only while a patch grows in; a pinch scales the bitmap. The Classic style's canvas draws them as vectors with the board
//    (drawPatchesWorld). A drawing failure turns the land off, never the board. They show while the setting is on (also with reduced motion).
import { trainPieces, drawLoco, drawCar, drawLocoEnd, drawCarEnd, drawPuff, drawRails } from "./train.js"; // w94 the train instead of the covered wagon
const trainRails = () => { try { return localStorage.getItem("colonist.trainRails") === "on"; } catch (_) { return false; } }; // (rails under the train: to compare, off by default)
import { motionReduced } from "./manager.js";
import { harbourBadges, harbourScale } from "./art-util.js";
import { LifeSim, clamp01 } from "./board-life-sim.js";

const KEY = "colonist.boardLife";
export function boardLifePref() { try { return localStorage.getItem(KEY) !== "off"; } catch (_) { return true; } }
export function setBoardLifePref(on) { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (_) { /* private mode */ } }
/** The animations run: the setting is on and motion is not reduced. */
export const boardLifeOn = () => boardLifePref() && !motionReduced();

const FADE_OUT = 220, FADE_IN = 320, RESUME_MS = 800; // w82: a pause fades the life out, and it fades back in only after RESUME_MS without one (no 0.3 s pops between two effects)
const FRAME_MS = 66; // 15 fps: smooth enough for slow wagons (about one css px a frame at phone size) and smoke; each changed frame hands the whole layer to the compositor, so fewer frames is the big saving
const TAU = Math.PI * 2;
const RES_TINT = { wood: "#5E8F3A", brick: "#C0643A", sheep: "#F4F1E6", wheat: "#E9C04A", ore: "#9AA6B4" };

export class BoardLife {
  constructor(game) {
    this.g = game;
    this.root = null; this.pool = new Map(); this.free = []; this.frameNo = 0; this.paints = 0; this.gone = [];
    this.raf = 0; this.timer = 0; this.last = 0;
    this.frameMs = FRAME_MS; this.maxDpr = 1.25; // the layer's resolution: at most 1.25 device px per css px (its cost each frame grows with its area: 1.5 measured +15% CPU, over the 12% budget)
    this.sim = new LifeSim(game, () => this.metrics());
    this.ex = null; this.exV = -1;
    this.pauseWhy = ""; this.pauseAt = -1e9; this.cleared = true; this.quietAt = 0; this.switches = 0;
    this.stats = { frames: 0, drawMs: 0, maxMs: 0, running: false, paused: "" };
    document.addEventListener("visibilitychange", () => this.sync());
    try { matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => this.changed()); } catch (_) { /* old engine */ }
    this.sync();
  }

  get on() { return boardLifeOn(); }
  get hs() { return this.g.geometry?.hexSize || 40; }

  /** The chimney tops of the board's own house / city art, as offsets from the corner in world units ({ settlement: [{x,y}], city: [...] }):
   *  the art lists them (pieces.chimneys, art units); the themed renderer and the Classic canvas place pieces at the same scale. */
  chimneys() {
    const g = this.g, R = g.boardRenderer, u = this.hs / 100;
    const P = R ? R.theme.pieces : g.theme?.boardPieces, K = (R ? R.pieceScale : g.isMobileLayout ? 1.34 : 1.12) * 1.15;
    const C = P?.chimneys || { settlement: [[10, -28]], city: [[17, -36]] }, out = {};
    ["settlement", "city"].forEach((t) => { const dy = (t === "city" ? P?.cityDy : P?.settlementDy) || 0; out[t] = C[t].map(([x, y]) => ({ x: x * K * u, y: (R ? dy + y * K : (dy + y) * K) * u })); });
    return out;
  }

  /** Art metrics in world units (token size / offset, robber spot, piece scale). */
  metrics() {
    const g = this.g, R = g.boardRenderer, hs = this.hs, u = hs / 100, G = g.geometry;
    if (!R) return { tokR: hs * 0.45, tokDy: 0, robPos: (id) => ({ ...G.hexes[id].center }), pieceK: 1.3, chim: this.chimneys() };
    return { tokR: ((R.theme.tokenStyle?.r || 27) * R.tokenScale + 5) * u, tokDy: (R.theme.tokenDy || 0) * u,
      robPos: (id) => { const p = R.robberPos(id); return { x: G.centerX + p.x * u, y: G.centerY + p.y * u }; }, pieceK: R.pieceScale * 1.15, chim: this.chimneys() };
  }

  // ── the loop ──
  sync() {
    if (!this.on || document.hidden || this.broken) { this.stop(); return; }
    if (!this.raf && !this.timer) { this.stats.running = true; this.last = 0; this.raf = requestAnimationFrame((t) => this.tick(t)); }
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.raf = 0; this.timer = 0; this.stats.running = false;
    this.sim.reset();
    this.clear(true);
  }

  /** The setting changed: the loop and the patches (main canvas) follow. */
  changed() { this.sync(); this.g.boardRenderer?.requestDraw(); if (!this.g.boardRenderer) this.g.drawCanvasScene?.(); }

  /** Hidden (display none: idle sprites would still be composited with every board redraw, e.g. while panning). w82: it fades out over
   *  FADE_OUT ms first (an opacity animation, no redraw), unless `now` (stopped: hidden tab, setting off, reduced motion). */
  clear(now = false) {
    const r = this.root;
    if (r && !this.cleared) {
      this.fadeIn?.cancel(); this.fadeIn = null;
      if (now || !r.animate) r.style.display = "none";
      else {
        this.fadeOut = r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_OUT, fill: "forwards" });
        this.fadeOut.onfinish = () => { if (this.cleared) r.style.display = "none"; };
      }
      this.switches += 1;
    }
    this.cleared = true; this.quietAt = 0;
  }

  /** Shown again (after a pause): fades in over FADE_IN ms. */
  unclear() {
    const r = this.root;
    this.fadeOut?.cancel(); this.fadeOut = null;
    r.style.display = "block"; this.cleared = false; this.full = true; this.switches += 1;
    if (r.animate && this.stats.frames) this.fadeIn = r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_IN });
  }

  tick(ts) {
    this.raf = 0;
    if (!this.on || document.hidden) { this.stop(); return; }
    const why = this.pauseReason(ts);
    this.stats.paused = why;
    // (a pan / pinch moves the board under it, a replay draws another board, the 3D board covers it: gone at once)
    if (why) { this.clear(why === "view" || why === "replay" || why === "3d" || why === "no game"); this.last = 0; this.timer = setTimeout(() => { this.timer = 0; this.raf = requestAnimationFrame((t) => this.tick(t)); }, 200); return; }
    // back from a pause: only once nothing has paused it for RESUME_MS (a card effect right after the dice keeps it out)
    if (this.cleared && this.stats.frames) {
      if (!this.quietAt) this.quietAt = ts;
      if (ts - this.quietAt < RESUME_MS) { this.stats.paused = "resuming"; this.later(120); return; }
    }
    if (this.last && ts - this.last < this.frameMs - 10) { this.later(this.frameMs - (ts - this.last) - 8); return; }
    const dt = this.last ? Math.min(200, ts - this.last) : FRAME_MS;
    this.last = ts;
    const t0 = performance.now();
    try { this.frame(ts, dt / 1000); } catch (e) { console.warn("living board: stopped", e); this.broken = true; this.stop(); this.clear(); return; } // once, not 25x a second
    const ms = performance.now() - t0;
    this.stats.frames += 1; this.stats.drawMs += ms; if (ms > this.stats.maxMs) this.stats.maxMs = ms;
    // wait for the next frame on a timer, not on every screen refresh: an idle requestAnimationFrame still makes the browser run a full
    // frame (style, paint, commit) 60 times a second for the 15 we draw
    this.later(Math.max(0, this.frameMs - (performance.now() - t0) - 8));
  }

  later(ms) { this.timer = setTimeout(() => { this.timer = 0; this.raf = requestAnimationFrame((t) => this.tick(t)); }, ms); }

  pauseReason(now) {
    const g = this.g;
    if (!g.geometry || !g.players?.length || !g.canvas) return "no game";
    if (g.viewMoving) return "view";
    if (g._b3d?.shown || g._b3d?.veiled) return "3d"; // w81 the 3D board covers this one and has its own life
    if (g._replay) return "replay"; // a replay redraws the board with its own state
    // you place a piece or move the robber: the legal spots / targets on the board win
    const me = g.currentPlayer?.isHuman && !g.winner;
    // w82: the spots a phone lights by itself on your turn (auto-glow) do not pause it (the life keeps clear of them: exclusions()); a piece
    // picked, the robber to move, a spot you must pick (setup, free roads) do
    if (me && (g.setupPhase ? g.setupAction : g.pendingAction) && !this.autoLit()) return "placing";
    if (now - this.pauseAt < 300) return this.pauseWhy;
    this.pauseAt = now;
    let why = "";
    const fxl = document.getElementById("fxLayer");
    if (document.body.classList.contains("home-open")) why = "home";
    // live lists (kept up to date by the browser): a querySelector over the whole page every 300 ms cost ~1% CPU on a slow phone
    const live = this._live || (this._live = ["rv", "gs-replay", "sh-settings"].map((c) => document.getElementsByClassName(c)));
    if (live[0].length || live[1].length) why = "review"; // the full-screen review / stats / replay cover the board
    else if (live[2].length) why = "settings";
    else if (g.scrim && !g.scrim.hidden) why = "dialog";
    else if (fxl && fxl.childElementCount) why = "fx";
    else { const r = g.canvas.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) why = "offscreen"; }
    this.pauseWhy = why;
    return why;
  }

  /** Only the phone's auto-glow lights spots now (no piece picked, no build tray open, no spot shown to confirm). */
  autoLit() { const g = this.g; return !!(g._isAutoGlow?.() && g.trayMode !== "build" && !g.confirmBuild && !g.setupPhase); }

  /** The auto-lit spots (world points), re-read at most every 400 ms; [] when none. */
  litSpots(now) {
    if (!this.autoLit()) { this._lit = null; return []; }
    if (this._lit && now - this._lit.at < 400) return this._lit.pts;
    const g = this.g, G = g.geometry, pts = [];
    try {
      const s = g._legalPlacementSpots?.();
      if (s) { [...(s.nodes || []), ...(s.cities || [])].forEach((id) => { const n = G.nodes[id]; if (n) pts.push({ x: n.x, y: n.y, e: 0 }); });
        [...(s.edges || []), ...(s.ships || [])].forEach((id) => { const E = G.edges[id]; if (E) { const A = G.nodes[E.nodes[0]], B = G.nodes[E.nodes[1]]; pts.push({ x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, e: 1 }); } }); }
    } catch (_) { /* no spots */ }
    this._lit = { at: now, pts, sig: pts.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(";") };
    return pts;
  }

  /** The overlay: one <div id="boardLife"> right above #board (its size and place, overflow hidden) holding the layer canvas. Returns the
   *  layer's device px per css px. */
  ensureRoot() {
    const g = this.g;
    if (!this.root || !this.root.isConnected) {
      let el = document.getElementById("boardLife");
      if (el && el.tagName !== "DIV") { el.remove(); el = null; }
      this.root = el || document.createElement("div");
      this.root.id = "boardLife";
      this.root.setAttribute("aria-hidden", "true");
      this.root.style.cssText = "position:absolute;pointer-events:none;overflow:hidden;display:block;contain:strict";
      if (!this.root.isConnected) g.canvas.after(this.root);
      this.pool = new Map(); this.free = []; this.box = null; this.cv = null; this.gone = []; this.lkey = null;
    }
    // the board's place is read (a layout) only when its size changes or every half second, not each frame
    const w = g.boardWidth, h = g.boardHeight, now = performance.now();
    if (!this.box || this.box.w !== w || this.box.h !== h || now - this.box.at > 500) {
      const ol = g.canvas.offsetLeft || 0, ot = g.canvas.offsetTop || 0;
      if (this.box && this.box.ol === ol && this.box.ot === ot && this.box.w === w && this.box.h === h) this.box.at = now;
      else { this.box = { x: 0, y: 0, w, h, ol, ot, at: now }; Object.assign(this.root.style, { left: `${ol}px`, top: `${ot}px`, width: `${w}px`, height: `${h}px` }); }
    }
    const d = Math.min(this.maxDpr, g.pixelRatio || window.devicePixelRatio || 1);
    if (!this.cv) { this.cv = document.createElement("canvas"); this.cv.style.cssText = "position:absolute;left:0;top:0"; this.root.appendChild(this.cv); this.cx = this.cv.getContext("2d"); }
    // the layer covers the island and the sea round it (2.4 hex past the outer tiles: boats, ships, birds), not the whole board box: each
    // changed frame hands the whole layer over, so a smaller one costs less (a sprite that would leave it widens it)
    const v = g.view, G = g.geometry, key = `${v.scale}|${v.offsetX}|${v.offsetY}|${w}|${h}|${G.hexes.length}|${d}`;
    if (this.lkey !== key) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const m = this.hs * 2.4;
      G.hexes.forEach((hx) => { x0 = Math.min(x0, hx.center.x); y0 = Math.min(y0, hx.center.y); x1 = Math.max(x1, hx.center.x); y1 = Math.max(y1, hx.center.y); });
      this.lkey = key;
      this.setLayer((x0 - m) * v.scale + v.offsetX, (y0 - m) * v.scale + v.offsetY, (x1 + m) * v.scale + v.offsetX, (y1 + m) * v.scale + v.offsetY, d);
    }
    return d;
  }

  /** The layer canvas over x0..x1, y0..y1 (css px on the board, kept inside it, in steps of 16 px); a new size or place redraws it whole. */
  setLayer(x0, y0, x1, y1, d) {
    const g = this.g, X0 = Math.max(0, Math.floor(x0 / 16) * 16), Y0 = Math.max(0, Math.floor(y0 / 16) * 16);
    const X1 = Math.min(g.boardWidth, Math.ceil(x1 / 16) * 16), Y1 = Math.min(g.boardHeight, Math.ceil(y1 / 16) * 16);
    const lb = { x: X0, y: Y0, w: Math.max(16, X1 - X0), h: Math.max(16, Y1 - Y0) }, cv = this.cv;
    this.lbox = lb;
    cv.width = Math.round(lb.w * d); cv.height = Math.round(lb.h * d);
    Object.assign(cv.style, { left: `${lb.x}px`, top: `${lb.y}px`, width: `${lb.w}px`, height: `${lb.h}px` });
    this.full = true;
    this.pool.forEach((e) => { e.rect = null; e.dk = null; });
  }

  /** One sprite this frame, a small cached bitmap at the layer's resolution. o: { ax, ay: its anchor (world, now); box: [x0, y0, x1, y1]
   *  round all of it at this anchor (world); z: stacking (boats under sheep under birds under lamps under wagons under smoke under sparks);
   *  a: its opacity; scale (1, round the anchor); sig: what it looks like; paint(ctx): draws it at full opacity in world units }. The bitmap is
   *  redrawn only when sig (or the view) changes; otherwise it is only placed, scaled and faded when composite() draws it: a wagon rolling
   *  along a road, a bobbing boat, a growing puff cost one drawImage. */
  sprite(key, o) {
    const v = this.g.view, k = v.scale, d = this.dpr;
    let e = this.pool.get(key);
    if (!e) {
      e = this.free.pop();
      if (!e) { const cv = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(8, 8) : document.createElement("canvas"); e = { cv, ctx: cv.getContext("2d"), disp: "", z: 0, op: -1, ver: 0 }; }
      e.sig = undefined; this.pool.set(key, e);
    }
    e.seen = this.frameNo;
    const a = Math.min(1, o.a ?? 1), cv = e.cv;
    if (a <= 0.01) { e.disp = "none"; return; }
    const vk = this.vkNow;
    if (o.live) {
      // a sprite whose look changes every frame (a flock flapping, a wagon clipped round a token it passes, sparks): no bitmap (making one
      // each frame costs more than it saves), composite() draws it straight into the layer, inside its box
      const [x0, y0, x1, y1] = o.box;
      e.L = Math.floor((x0 * k + v.offsetX) * d) / d; e.T = Math.floor((y0 * k + v.offsetY) * d) / d;
      e.lw = Math.ceil(((x1 - x0) * k * d + 2) / 8) * 8; e.lh = Math.ceil(((y1 - y0) * k * d + 2) / 8) * 8;
      Object.assign(e, { live: o.paint, sig: undefined, d, s: 1, tx: e.L, ty: e.T, kind: o.z, op: Math.round(a * 50) / 50, disp: "", z: o.z });
      e.ver += 1; return;
    }
    e.live = null;
    if (e.sig !== o.sig || e.vk !== vk) {
      const [x0, y0, x1, y1] = o.box;
      const L = Math.floor((x0 * k + v.offsetX) * d) / d, T = Math.floor((y0 * k + v.offsetY) * d) / d;
      const W = Math.ceil(((x1 - x0) * k * d + 2) / 8) * 8, H = Math.ceil(((y1 - y0) * k * d + 2) / 8) * 8; // in steps of 8 device px
      const ctx = e.ctx;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); }
      ctx.setTransform(k * d, 0, 0, k * d, (v.offsetX - L) * d, (v.offsetY - T) * d);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      o.paint(ctx);
      ctx.globalAlpha = 1;
      // an ImageBitmap to draw from: drawing a canvas onto another copies it each time (~70 us at 4x throttle), a bitmap is ready to use
      if (cv.transferToImageBitmap) { e.bmp?.close?.(); e.bmp = cv.transferToImageBitmap(); } else e.bmp = cv;
      // where the anchor sits in the bitmap (css px): it is placed and scaled round that point
      Object.assign(e, { sig: o.sig, vk, L, T, d, ax0: o.ax, ay0: o.ay, ox: o.ax * k + v.offsetX - L, oy: o.ay * k + v.offsetY - T, kind: o.z });
      this.paints += 1; e.ver += 1;
    }
    // placed (and scaled round its anchor) where it is now: the anchor's bitmap point (ox, oy) lands on the anchor; composite() draws it
    const s = o.scale ?? 1;
    e.s = s; e.tx = o.ax * k + v.offsetX - e.ox * s; e.ty = o.ay * k + v.offsetY - e.oy * s;
    e.op = Math.round(a * 50) / 50; e.disp = ""; e.z = o.z;
  }

  /** Each frame only the places that changed (where a sprite was, where it is now) are cleared and the sprites there drawn again from their
   *  cached bitmaps (drawImage, at whole device px when not scaled: no resampling); the rest of the layer stays as it is. */
  composite() {
    const ctx = this.cx, d = this.dpr, lb = this.lbox, dirty = this.gone.splice(0), list = [];
    // a sprite that would leave the layer widens it (then all is drawn again)
    let ox0 = lb.x, oy0 = lb.y, ox1 = lb.x + lb.w, oy1 = lb.y + lb.h;
    for (const e of this.pool.values()) {
      if (e.disp === "none" || e.tx == null) continue;
      const w = e.live ? e.lw / d : (e.bmp.width * e.s) / d, h = e.live ? e.lh / d : (e.bmp.height * e.s) / d;
      ox0 = Math.min(ox0, e.tx); oy0 = Math.min(oy0, e.ty); ox1 = Math.max(ox1, e.tx + w); oy1 = Math.max(oy1, e.ty + h);
    }
    if ((ox0 < lb.x && lb.x > 0) || (oy0 < lb.y && lb.y > 0) || (ox1 > lb.x + lb.w && lb.x + lb.w < this.g.boardWidth) || (oy1 > lb.y + lb.h && lb.y + lb.h < this.g.boardHeight)) {
      this.setLayer(ox0, oy0, ox1, oy1, d); dirty.length = 0;
    }
    for (const e of this.pool.values()) {
      if (e.disp === "none") { if (e.rect) { dirty.push(e.rect); e.rect = null; e.dk = null; } continue; }
      const x = Math.round((e.tx - this.lbox.x) * d), y = Math.round((e.ty - this.lbox.y) * d), W = e.live ? e.lw : Math.round(e.bmp.width * e.s), H = e.live ? e.lh : Math.round(e.bmp.height * e.s);
      const dk = `${x}|${y}|${W}|${H}|${e.op}|${e.ver}|${e.z}`;
      e.draw = [x, y, W, H];
      if (dk !== e.dk || this.full) {
        // where it was and where it is now, as one place (it moved a pixel or two: one clear instead of two)
        const r = e.rect, u = r ? [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[0] + r[2], x + W) - Math.min(r[0], x), Math.max(r[1] + r[3], y + H) - Math.min(r[1], y)] : [x, y, W, H];
        if (r && u[2] * u[3] > (r[2] * r[3] + W * H) * 1.5) dirty.push(r, [x, y, W, H]); else dirty.push(u);
        e.rect = [x, y, W, H]; e.dk = dk;
      }
      list.push(e);
    }
    if (this.full) { dirty.length = 0; dirty.push([0, 0, this.cv.width, this.cv.height]); this.full = false; }
    if (!dirty.length) return;
    // a sprite that overlaps a cleared place is drawn again whole, so its own place is cleared too (until nothing more joins): then each
    // place is cleared once and every sprite drawn once, no clip path needed
    const hit = (r) => dirty.some(([x, y, W, H]) => r[0] < x + W && r[0] + r[2] > x && r[1] < y + H && r[1] + r[3] > y);
    const redo = new Set(); let grew = true;
    while (grew) { grew = false; list.forEach((e) => { if (!redo.has(e) && hit(e.draw)) { redo.add(e); dirty.push(e.draw); grew = true; } }); }
    list.sort((p, q) => p.z - q.z);
    dirty.forEach(([x, y, W, H]) => ctx.clearRect(x, y, W, H));
    const v = this.g.view, k = v.scale;
    list.forEach((e) => {
      if (!redo.has(e)) return;
      ctx.globalAlpha = e.op;
      if (!e.live) { ctx.drawImage(e.bmp, e.draw[0], e.draw[1], e.draw[2], e.draw[3]); return; }
      ctx.save(); ctx.beginPath(); ctx.rect(e.draw[0], e.draw[1], e.draw[2], e.draw[3]); ctx.clip();
      ctx.setTransform(k * d, 0, 0, k * d, (v.offsetX - this.lbox.x) * d, (v.offsetY - this.lbox.y) * d); e.live(ctx); ctx.restore();
    });
    ctx.globalAlpha = 1;
  }

  /** The sprites not drawn this frame go back to the free list (a few kept for reuse, hidden). */
  sweep() {
    for (const [key, e] of this.pool) if (e.seen !== this.frameNo) this.drop(key, e);
  }

  drop(key, e) {
    this.pool.delete(key);
    if (e.rect) { this.gone.push(e.rect); e.rect = null; e.dk = null; }
    e.disp = "none";
    if (this.free.length < 24) this.free.push(e); else e.bmp?.close?.();
  }

  /** Test hooks: the sprites' alpha at a world point (0..255, the highest), and how many shown sprites touch their own bitmap's edge. */
  alphaAt(x, y) {
    const v = this.g.view; let m = 0;
    if (!this.cv || this.cleared) return 0;
    const sx = Math.floor((x * v.scale + v.offsetX - this.lbox.x) * this.dpr), sy = Math.floor((y * v.scale + v.offsetY - this.lbox.y) * this.dpr);
    if (sx >= 0 && sy >= 0 && sx < this.cv.width && sy < this.cv.height) m = this.cx.getImageData(sx, sy, 1, 1).data[3];
    return m;
  }

  edgeHits() {
    let n = 0; const kinds = {};
    for (const e of this.pool?.values() || []) {
      if (e.disp === "none") continue;
      // its own bitmap (a live sprite drawn into one its box's size), each pixel on the border counted
      const W = e.live ? e.lw : e.bmp.width, H = e.live ? e.lh : e.bmp.height, t = document.createElement("canvas"); t.width = W; t.height = H;
      const tc = t.getContext("2d"), v = this.g.view;
      if (e.live) { tc.setTransform(v.scale * e.d, 0, 0, v.scale * e.d, (v.offsetX - e.L) * e.d, (v.offsetY - e.T) * e.d); e.live(tc); } else tc.drawImage(e.bmp, 0, 0);
      const D = tc.getImageData(0, 0, W, H).data; let h = 0;
      for (let x = 0; x < W; x += 1) { if (D[x * 4 + 3] > 8) h += 1; if (D[((H - 1) * W + x) * 4 + 3] > 8) h += 1; }
      for (let y = 0; y < H; y += 1) { if (D[y * W * 4 + 3] > 8) h += 1; if (D[(y * W + W - 1) * 4 + 3] > 8) h += 1; }
      if (h) { n += 1; kinds[e.kind] = (kinds[e.kind] || 0) + 1; }
    }
    return { n, kinds, sprites: [...(this.pool?.values() || [])].filter((e) => e.disp !== "none").length };
  }

  /** The erase paths (world units), rebuilt with the model. hard: tokens, harbour pills, robber, pirate, fog; soft: + buildings, ships. */
  exclusions() {
    const S = this.sim, M = S.model, g = this.g, G = g.geometry, hs = this.hs, u = hs / 100;
    const lit = this.litSpots(performance.now()), litSig = this._lit?.sig || "";
    if (this.ex && this.exV === S.version && this.exLit === litSig) return this.ex;
    const hard = new Path2D(), soft = new Path2D(), pills = [], hardL = [], softL = [];
    // kind: tok (a number token), pill (a harbour label), rob (the robber / pirate), fog; a wagon goes UNDER a token or label (cut out of it),
    // and is hidden whole behind the robber or in the fog
    const circ = (P, x, y, r, kind = "") => { P.moveTo(x + r, y); P.arc(x, y, r, 0, TAU); (P === hard ? hardL : softL).push({ x, y, r, kind }); };
    M.tokens.forEach((t) => circ(hard, t.x, t.y, t.r, "tok"));
    // the auto-lit spots stay clear and readable: a wagon passes under them (clipped round), the rest keeps off
    lit.forEach((q) => circ(hard, q.x, q.y, hs * (q.e ? 0.24 : 0.27), "spot"));
    G.hexes.forEach((h) => { if (h.resource === "fog") circ(hard, h.center.x, h.center.y, hs * 0.95, "fog"); });
    if (M.robberAt) {
      circ(hard, M.robberAt.x, M.robberAt.y, hs * 0.44, "rob"); const c = G.hexes[M.robber].center; circ(hard, c.x, c.y, hs * 0.4, "rob");
    }
    if (M.pirate != null && G.hexes[M.pirate]) circ(hard, G.hexes[M.pirate].center.x, G.hexes[M.pirate].center.y, hs * 0.6, "pir");
    try {
      harbourBadges(g, harbourScale(g)).forEach((q) => [q, q.ship].forEach((b) => {
        if (!b) return;
        const x = G.centerX + (b.x - b.w / 2 - 4) * u, y = G.centerY + (b.y - b.h / 2 - 4) * u, w = (b.w + 8) * u, h = (b.h + 8) * u;
        hard.rect(x, y, w, h); pills.push({ x, y, w, h }); hardL.push({ x, y, w, h, kind: "pill" });
      }));
    } catch (_) { /* no harbours */ }
    M.blds.forEach((n) => circ(soft, n.x, n.y - hs * 0.14, hs * 0.36));
    G.edges.forEach((e) => { if (e.owner != null && e.ship) { const A = G.nodes[e.nodes[0]], B = G.nodes[e.nodes[1]]; circ(soft, (A.x + B.x) / 2, (A.y + B.y) / 2, hs * 0.3); } });
    this.ex = { hard, soft, pills, hardL, softL }; this.exV = S.version; this.exLit = litSig;
    return this.ex;
  }

  pc(seat) {
    const g = this.g, p = g.players?.[seat];
    if (!p) return { base: "#888", line: "#1b2228", light: "#bbb" };
    const c = g.boardRenderer ? g.boardRenderer.pc(p) : null;
    return c && c.base ? c : { base: p.color || "#888", line: "#1b2228", light: p.color || "#bbb" };
  }

  night() { const R = this.g.boardRenderer; return !!(R && R.night) || (["night", "dusk"].includes(document.documentElement.dataset.palette) && (this.g.theme?.chrome || this.g.theme?.id) === "A"); }

  onEvent(e) {
    if (!this.on || document.hidden) return;
    this.sim.onEvent(e, {
      alive: () => this.on,
      grew: (now) => {
        const R = this.g.boardRenderer;
        if (R) R.anims.push({ kind: "patchGrow", start: now, dur: 900 });
        else { const end = now + 950, kick = () => { this.g._classicDirty = true; if (performance.now() < end) setTimeout(kick, 40); }; kick(); }
      },
    });
  }

  // ── a frame ──
  frame(now, dt) {
    const g = this.g, S = this.sim, hs = this.hs;
    S.refresh(now);
    S.step(now, dt);
    this.exclusions(); this.robberFigure();
    this.dpr = this.ensureRoot();
    if (this.cleared) this.unclear();
    this.frameNo += 1; this.vkNow = `${g.view.scale}|${g.view.offsetX}|${g.view.offsetY}|${this.dpr}`;
    const px = 1 / g.view.scale, night = this.night();
    // boats (and Seafarers ships), sheep, birds, lamplight, wagons, smoke, sparks: each its own small sprite
    S.boats.forEach((bt) => this.boatSprite(bt, now, px, night));
    S.wagons.forEach((w) => { if (w.kind === "ship") this.boatSprite(w, now, px, night); });
    this.sheepSprites(now, px, night);
    const bw = Math.max(hs * 0.075, 3.6 * px);
    S.birds.forEach((fl) => this.flockSprites(fl, now, px, night, bw));
    if (night) S.model.blds.forEach((n, i) => this.lampSprite(n, i, now));
    S.wagons.forEach((w) => { if (w.kind !== "ship") this.wagonSprite(w, now, px, night); });
    S.puffs.forEach((pf) => this.puffSprite(pf, now, px, night));
    const bursts = new Map(); S.sparks.forEach((sp) => { const k = `${Math.round(sp.x)},${Math.round(sp.y)}`; if (!bursts.has(k)) bursts.set(k, []); bursts.get(k).push(sp); });
    bursts.forEach((list, k) => { const s0 = list[0]; this.sprite(`spark${k}`, { ax: s0.x, ay: s0.y, box: [s0.x - hs * 0.5, s0.y - hs * 0.6, s0.x + hs * 0.5, s0.y + hs * 0.4], z: 7, live: true, paint: (c) => this.drawSparks(c, list, now, px) }); });
    this.sweep();
    this.composite();
  }

  /** 0..1: how clear a round sprite (x, y, r: a circle round all of it, world units) is of the "never over" shapes: the number tokens, harbour
   *  labels, robber / pirate and fog (soft: also the buildings and ships). 0 once it touches one, 1 at a gap of half its size: a sprite fades
   *  out whole before it would reach one, so nothing is ever drawn over them and no per-frame erase (a costly composite) is needed. */
  clearance(x, y, r, soft = false) { return clamp01((this.gapTo(x, y, soft) - r) / (r * 0.5)); }

  /** The distance from a point to the nearest "never over" shape's edge (world units; negative inside one). */
  gapTo(x, y, soft = false, only = null) {
    const ex = this.ex; if (!ex) return Infinity;
    let gap = Infinity;
    const scan = (L) => { for (const q of L) { if (only && !only.includes(q.kind)) continue; const d = q.r != null ? Math.hypot(x - q.x, y - q.y) - q.r : Math.hypot(Math.max(q.x - x, 0, x - q.x - q.w), Math.max(q.y - y, 0, y - q.y - q.h)); if (d < gap) gap = d; } };
    scan(ex.hardL); if (this.robNow) scan(this.robNow); if (soft) scan(ex.softL);
    return gap;
  }

  /** The robber figure where the board draws it NOW (also while it flies to its new tile; else on its spot): a slim upright piece, ~0.5 hex
   *  wide and ~0.9 high, as two circles (body, head). A wagon passes BEHIND it (drawn clipped round them), so one that turns back right beside
   *  it is still seen, and the flying robber always stays on top; the other sprites keep clear of it. Per frame (it moves). */
  robberFigure() {
    const g = this.g, R = g.boardRenderer, G = g.geometry, hs = this.hs, M = this.sim.model, u = hs / 100, now = performance.now();
    const fig = (at) => [{ x: at.x, y: at.y + hs * 0.08, r: hs * 0.32, kind: "robfig" }, { x: at.x, y: at.y - hs * 0.3, r: hs * 0.24, kind: "robfig" }];
    const fls = R?.anims?.filter((a) => a.kind === "robber") || [];
    if (fls.length && R.robberDrawn?.flying && R.robberFlight) {
      // in flight: where the board last drew it, and its path from a moment ago (the board draws it with its frame's start time) to our next
      // frame (the board redraws it each screen refresh), so a wagon stays behind it the whole time. Every robber flight the board holds
      // (it draws the first; a second, queued behind it, takes over when that one is removed). Sampled every 8 ms or so, finer where it
      // moves fast (a gap over 0.12 hex is halved), a sample that has hardly moved from the last one left out.
      const d = R.robberDrawn, pts = [{ x: G.centerX + d.x * u, y: G.centerY + d.y * u }], span = this.frameMs + 20;
      fls.forEach((fl) => {
        const at = (k) => { const v = R.robberFlight(fl, clamp01((now + k * span - fl.start) / fl.dur)); return { x: G.centerX + v.x * u, y: G.centerY + (v.y + v.lift) * u }; };
        const add = (q) => { const p = pts[pts.length - 1]; if (Math.hypot(q.x - p.x, q.y - p.y) > hs * 0.06) pts.push(q); };
        let kp = -0.3, qp = at(kp); add(qp);
        for (let k = -0.2; k <= 1.001; k += 0.1) {
          const q = at(k), parts = Math.min(8, Math.ceil(Math.hypot(q.x - qp.x, q.y - qp.y) / (hs * 0.12)));
          for (let j = 1; j < parts; j += 1) add(at(kp + ((k - kp) * j) / parts));
          add(q); kp = k; qp = q;
        }
      });
      this.robNow = pts.flatMap(fig);
    } else {
      // standing: where the game has it and where the board last drew it (they differ for a moment when it is moved, before its flight
      // starts on the board's next redraw)
      const d = R?.robberDrawn, at = d && { x: G.centerX + d.x * u, y: G.centerY + d.y * u };
      this.robNow = [...(M?.robberAt ? fig(M.robberAt) : []), ...(at && (!M?.robberAt || Math.hypot(at.x - M.robberAt.x, at.y - M.robberAt.y) > 0.5) ? fig(at) : [])];
    }
    return this.robNow;
  }


  /** The shapes (tokens, labels, the robber figure) a circle touches. */
  touching(x, y, r, out) {
    for (const q of [...(this.ex?.hardL || []), ...(this.robNow || [])]) {
      if (q.kind !== "tok" && q.kind !== "pill" && q.kind !== "robfig" && q.kind !== "spot") continue;
      const d = q.r != null ? Math.hypot(x - q.x, y - q.y) - q.r : Math.hypot(Math.max(q.x - x, 0, x - q.x - q.w), Math.max(q.y - y, 0, y - q.y - q.h));
      if (d < r) out.add(q);
    }
  }

  wagonSprite(w, now, px, night) {
    // w94 a small steam train (src/themes/train.js): the locomotive and two cars, each at its own place along the road (they follow
    // each other round a corner); turning back it reverses (the locomotive keeps facing the way it came). As long as the wagon was, a bit longer.
    const S = this.sim, b = Math.max(this.hs * 0.18, 7.7 * px) * 1.08; // (the locomotive and its car together about 20 css px at phone size, shorter than the wagon was)
    const at = (d) => { if (d >= 0 && d <= w.L) return S.at(w, d); const e = S.at(w, d < 0 ? 0 : w.L), dd = d < 0 ? d : d - w.L; return { x: e.x + Math.cos(e.ang) * dd, y: e.y + Math.sin(e.ang) * dd, ang: e.ang }; };
    S.trainLen = 2.12 * b; /* the locomotive and three quarters of the car (2.34 b whole) */ S.trainTail = 1.7 * b; // (for the simulation: how long the train is, and how far it drives on into the house at the end)
    const P = trainPieces(at, w, b);
    // solid along the road: it fades only at its route's ends and, whole, near the pirate or into the fog (behind the robber it is clipped)
    const Z = P[P.length - 1], cx = (P[0].x + Z.x) / 2, cy = (P[0].y + Z.y) / 2 - 0.35 * b, rr = Math.hypot(P[0].x - Z.x, P[0].y - Z.y) / 2 + 0.9 * b;
    // no fade at a town end (it comes out from behind the house, see the cut below); a very short one at an open road end
    const GN = this.g.geometry.nodes, ends = w.ends || (w.nodes ? [w.nodes[0], w.nodes[w.nodes.length - 1]] : [null, null]), town = (n) => n != null && !!GN[n]?.structure, f = this.hs * 0.08;
    const fade = w.kind !== "road" ? S.fade(w) : (w.back || town(ends[0]) ? 1 : clamp01(w.d / f)) * Math.max(town(ends[1]) ? 1 : clamp01((w.L - w.d) / f), w.holdUntil ? clamp01(1 - (now - w.holdUntil) / 350) : 0) * (w.gone ? clamp01(1 - (now - w.gone) / 400) : 1);
    const a = fade * clamp01((this.gapTo(cx, cy, false, ["pir", "fog"]) - rr) / (rr * 0.3));
    w._a = a;
    const under = new Set(); if (a > 0.01) this.touching(cx, cy, rr, under);
    // nothing over the house: at the towns at either end of its way the train goes behind the house (cut away there), piece by piece
    if (a > 0.01) ends.filter(town).map((n) => GN[n]).forEach((t) => { const h = { x: t.x, y: t.y - this.hs * 0.08, r: this.hs * 0.21 }; if (Math.hypot(h.x - cx, h.y - cy) < h.r + rr) under.add(h); });
    const st = w.startle ? clamp01((now - w.startle) / 450) : 1;
    const jolt = st < 1 ? Math.sin(st * Math.PI) * b * 0.3 : 0; // a small startled jump when it has to turn back
    P.forEach((q) => {
      const flip = (Math.cos(q.ang) < 0 ? -1 : 1) * (w.back ? -1 : 1); let rel = flip * (w.back ? -1 : 1) > 0 ? q.ang : Math.PI - q.ang; while (rel > Math.PI) rel -= TAU; while (rel < -Math.PI) rel += TAU;
      q.end = Math.abs(Math.cos(q.ang)) < 0.42; q.front = Math.sin(q.ang) * (w.back ? -1 : 1) > 0; // a road up or down the screen: seen end-on (the front when it comes down)
      q.flip = flip; q.tilt = q.end ? 0 : Math.round((Math.abs(rel) < 0.9 ? Math.max(-0.22, Math.min(0.22, rel * 0.4)) : 0) * 100) / 100; q.y += b * 0.25 - jolt;
    });
    // now and then a small puff of steam (about every 6 to 9 s, 1.4 s long); none while it stands startled
    if (!w._puff || now > w._puff + 1400) w._puff = (w._puff ? w._puff : now - 2000 * ((w.phase || 0) % 1)) + 6000 + ((Math.sin((w.phase || 1) * 97 + (w._puff || 0)) + 1) * 1500);
    const pt = now >= w._puff && now < w._puff + 1400 && st >= 1 ? Math.round(((now - w._puff) / 1400) * 14) / 14 : -1;
    const rails = trainRails();
    if (!w._cargo) w._cargo = this.cargoFor(P[0]);
    const ax = P[0].x, ay = P[0].y, r0 = (v) => Math.round(v * 4) / 4;
    const sig = `${P.map((q) => `${r0(q.x - ax)},${r0(q.y - ay)},${q.end ? (q.front ? "F" : "B") : q.flip},${q.tilt}`).join(";")}|${pt}|${b.toFixed(3)}|${w.seat}|${night}|${rails}`;
    const xs = P.map((q) => q.x), ys = P.map((q) => q.y);
    this.sprite(w, { ax, ay, box: [Math.min(...xs) - 1.1 * b, Math.min(...ys) - 1.7 * b, Math.max(...xs) + 1.1 * b, Math.max(...ys) + 0.95 * b], z: 5, a, sig, live: under.size > 0, paint: (ctx) => this.drawTrain(ctx, { P, b, under, cx, cy, rr, seat: w.seat, pt, rails, cargo: w._cargo, at, w }, px, night) });
  }

  /** The two kinds of load of the cars: what the land round the train's start gives (the two nearest land tiles). */
  cargoFor(p) {
    const G = this.g.geometry, KIND = { wood: "wood", brick: "brick", sheep: "sheep", wheat: "wheat", ore: "ore" };
    const near = G.hexes.filter((h) => KIND[h.resource] && !h.lake).map((h) => ({ k: KIND[h.resource], d: Math.hypot(h.center.x - p.x, h.center.y - p.y) })).sort((x, y) => x.d - y.d);
    return [near[0]?.k || "", (near[1] || near[0])?.k || ""];
  }

  drawTrain(ctx, q, px, night) {
    const { P, b, under, cx, cy, rr } = q, c = this.pc(q.seat), lw = Math.max(0.75 * px, b * 0.06), ink = "rgba(40,28,18,.85)";
    ctx.save();
    // one clip per shape (the box minus that shape, even-odd), as the wagon had
    under.forEach((s) => {
      const clip = new Path2D(); clip.rect(cx - rr * 2, cy - rr * 2, rr * 4, rr * 4);
      if (s.r != null) { clip.moveTo(s.x + s.r, s.y); clip.arc(s.x, s.y, s.r, 0, TAU); } else if (clip.roundRect) clip.roundRect(s.x, s.y, s.w, s.h, Math.min(s.h, s.w) / 2); else clip.rect(s.x, s.y, s.w, s.h);
      ctx.clip(clip, "evenodd");
    });
    if (q.rails) { const d0 = Math.min(q.w.d, q.w.d + (q.w.back ? 1 : -1) * 2.6 * b) - 0.6 * b, d1 = Math.max(q.w.d, q.w.d + (q.w.back ? 1 : -1) * 2.6 * b) + 0.6 * b, pts = []; for (let d = d0; d <= d1 + 1e-6; d += b * 0.22) { const p = q.at(d); pts.push({ x: p.x, y: p.y + b * 0.06, ang: p.ang }); } drawRails(ctx, pts, b * 0.2, night); }
    // back to front on the screen: the lower piece last; flat crisp shapes (train.js), no filter
    const order = [...P].sort((x, y) => x.y - y.y), place = (c2, p) => { c2.translate(p.x, p.y); c2.scale(p.flip, 1); if (!p.end) c2.rotate(p.tilt); };
    order.forEach((p) => {
      ctx.save(); place(ctx, p);
      if (p.end) { if (p.kind === "loco") drawLocoEnd(ctx, b, c, night, lw, ink, p.front); else drawCarEnd(ctx, b, c, q.cargo[p.i - 1], night, lw, ink); }
      else if (p.kind === "loco") drawLoco(ctx, b, c, night, lw, ink); else drawCar(ctx, b, c, q.cargo[p.i - 1], night, lw, ink);
      ctx.restore();
    });
    const lp = order.find((p) => p.kind === "loco"); if (lp && q.pt >= 0) { ctx.save(); place(ctx, lp); if (lp.end) ctx.translate(-0.42 * b, 0); drawPuff(ctx, b, q.pt, night); ctx.restore(); }
    ctx.restore();
  }

  boatSprite(bt, now, px, night) {
    const b = Math.max(this.hs * 0.13, 5.5 * px), S = this.sim, p = S.at(bt), a = S.fade(bt) * this.clearance(p.x, p.y - b * 0.4, b * 2.6, true);
    const flip = Math.cos(p.ang) < 0 ? -1 : 1, ax = p.x, ay = p.y + Math.sin(now / 420 + (bt.phase || 0)) * b * 0.08;
    this.sprite(bt, { ax, ay, box: [ax - 2.9 * b, ay - 1.8 * b, ax + 2.9 * b, ay + 1.3 * b], z: 1, a, sig: `${flip}|${b.toFixed(3)}|${bt.seat}|${night}`, paint: (ctx) => this.drawBoat(ctx, ax, ay, b, flip, bt.seat, px, night) });
  }

  drawBoat(ctx, ax, ay, b, flip, seat, px, night) {
    const sail = seat != null ? this.pc(seat).base : night ? "#E8E2D2" : "#FCF8EE";
    ctx.save();
    ctx.translate(ax, ay);
    ctx.strokeStyle = night ? "rgba(210,225,235,.5)" : "rgba(255,255,255,.75)"; ctx.lineWidth = Math.max(1 * px, b * 0.12); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-flip * 1.2 * b, 0.42 * b); ctx.lineTo(-flip * 2.3 * b, 0.5 * b); ctx.moveTo(-flip * 1.1 * b, 0.6 * b); ctx.lineTo(-flip * 1.9 * b, 0.75 * b); ctx.stroke();
    ctx.scale(flip, 1);
    ctx.beginPath(); ctx.moveTo(-1.1 * b, 0.05 * b); ctx.lineTo(1.15 * b, 0.05 * b); ctx.quadraticCurveTo(0.9 * b, 0.62 * b, 0.4 * b, 0.62 * b); ctx.lineTo(-0.7 * b, 0.62 * b); ctx.closePath();
    ctx.fillStyle = "#6E4B30"; ctx.fill(); ctx.lineWidth = Math.max(0.8 * px, b * 0.12); ctx.strokeStyle = "#2A1C12"; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.05 * b, 0.05 * b); ctx.lineTo(0.05 * b, -1.35 * b); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.15 * b, -1.3 * b); ctx.lineTo(0.15 * b, -0.08 * b); ctx.lineTo(0.95 * b, -0.08 * b); ctx.closePath();
    ctx.fillStyle = sail; ctx.fill(); ctx.strokeStyle = "#2A1C12"; ctx.stroke();
    ctx.restore();
  }

  /** The sheep of a pasture in one sprite (fewer layers): redrawn only while one hops, flees or fades. */
  sheepSprites(now, px, night) {
    const S = this.sim, hs = this.hs, b = Math.max(hs * 0.055, 2.6 * px), by = new Map();
    S.sheep.forEach((sh, i) => { const q = S.sheepAt(sh, now); q.a = q.alpha * this.clearance(q.x, q.y, b * 2.2, true); q.f = i % 2 ? 1 : -1; if (!by.has(sh.hex)) by.set(sh.hex, []); by.get(sh.hex).push(q); });
    by.forEach((list, hex) => {
      const c = this.g.geometry.hexes[hex].center, X = hs * 0.86 + 2.1 * b, Y = hs * 0.8 + 1.3 * b;
      const shown = list.filter((q) => q.a > 0.01);
      const sig = `${b.toFixed(3)}|${night}|` + shown.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)},${q.f},${Math.round(q.a * 20)}`).join(";");
      this.sprite(`sheep${hex}`, { ax: c.x, ay: c.y, box: [c.x - X, c.y - Y, c.x + X, c.y + Y], z: 2, a: shown.length ? 1 : 0, sig, paint: (ctx) => shown.forEach((q) => { ctx.globalAlpha = Math.round(q.a * 20) / 20; drawSheep1(ctx, q.x, q.y, b, q.f, px, night); }) });
    });
  }


  /** A flock in one sprite (fewer layers), redrawn each frame: the birds circle and flap. */
  flockSprites(fl, now, px, night, w) {
    const f = this.sim.flockAt(fl, now), lw = Math.max(1.2 * px, this.hs * 0.018);
    const birds = f.birds.map((b) => ({ ...b, a: f.alpha * 0.9 * this.clearance(b.x, b.y, w * 1.3, true) })).filter((b) => b.a > 0.01);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; // the box round where the birds are now (it is redrawn each frame anyway)
    const m = lw * 2 + 2 * px; // the stroke's round caps and its smoothing
    birds.forEach(({ x, y }) => { x0 = Math.min(x0, x - w - m); x1 = Math.max(x1, x + w + m); y0 = Math.min(y0, y - 0.65 * w - m); y1 = Math.max(y1, y + 0.2 * w + m); });
    if (!birds.length) { x0 = x1 = fl.cx; y0 = y1 = fl.cy; }
    this.sprite(fl, { ax: x0, ay: y0, box: [x0, y0, x1, y1], z: 3, a: birds.length ? 1 : 0, live: true, paint: (ctx) => {
      ctx.strokeStyle = night ? "#DCE6EE" : "#2B2F33"; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = lw;
      birds.forEach(({ x, y, flap, a }) => { ctx.globalAlpha = a; ctx.beginPath(); ctx.moveTo(x - w, y - flap * w); ctx.quadraticCurveTo(x - w * 0.4, y - flap * w * 0.2, x, y); ctx.quadraticCurveTo(x + w * 0.4, y - flap * w * 0.2, x + w, y - flap * w); ctx.stroke(); });
    } });
  }



  /** A soft chimney puff: a few overlapping discs that grow, rise, drift and fade; visible on light and dark boards. Drawn once at its largest
   *  size; it grows by its style's scale and thins out by its opacity. */
  puffSprite(p, now, px, night) {
    // smoke drifts under a pixel a frame: it is moved on every other frame (half the redrawing), kept where it is in between
    if (p._o && this.frameNo % 2 && p._o.vk === this.vkNow) { this.sprite(p, p._o); return; }
    const hs = this.hs, t = (now - p.t0) / p.life; if (t < 0 || t >= 1) return;
    const r0 = Math.max(hs * 0.045, 2.3 * px), grow = Math.max(hs * 0.15, 7 * px), R = (r0 + grow) * p.s; // w82: thinner, smaller puffs
    // starts small, white and dense right at the chimney top, then grows, rises, drifts with the wind and thins out
    const r = (r0 + grow * Math.pow(t, 0.8)) * p.s, x = p.x + p.dx * t * t * 1.4 + Math.sin(t * 5 + p.ph) * hs * 0.012 * t, y = p.y - hs * 0.55 * t;
    // old puffs thin out sooner; a puff drifting onto a token (or the robber, a harbour label) fades away whole instead of being cut
    const a = Math.min(clamp01(t / 0.04), Math.pow(1 - t, 2.2)) * this.clearance(x + r * 0.05, y + r * 0.1, r * 1.35) * (0.72 - 0.3 * t);
    const full = t > 0.15, lw = Math.max(px * 0.9, hs * 0.012) * R / r; // the edge keeps its width as it is scaled
    this.sprite(p, p._o = { vk: this.vkNow, ax: x, ay: y, box: [x - 1.25 * R - lw - px, y - R - lw - px, x + 1.1 * R + lw + px, y + R + lw + px], z: 6, a, scale: r / R, sig: `${full}|${R.toFixed(2)}|${Math.round(R / r)}|${night}`, paint: (ctx) => {
      ctx.fillStyle = night ? "#D2D8E2" : "#FFFFFF";
      const blob = new Path2D(); blob.arc(x, y, R, 0, TAU); if (full) { blob.moveTo(x - R * 0.55 + R * 0.7, y + R * 0.25); blob.arc(x - R * 0.55, y + R * 0.25, R * 0.7, 0, TAU); blob.moveTo(x + R * 0.5 + R * 0.6, y + R * 0.3); blob.arc(x + R * 0.5, y + R * 0.3, R * 0.6, 0, TAU); }
      ctx.strokeStyle = night ? "rgba(20,28,40,.5)" : "rgba(80,80,80,.4)"; ctx.lineWidth = lw; ctx.stroke(blob); // a faint edge: reads as a puff on pale tiles too
      ctx.fill(blob);
    } });
  }



  /** Lamplight round a town at night: a warm glow drawn once that pulses by its opacity; it stays off the tokens and labels. */
  lampSprite(n, i, now) {
    const hs = this.hs, city = n.structure === "city", r0 = hs * (city ? 0.5 : 0.36), r = Math.min(r0, this.gapTo(n.x, n.y - hs * 0.05) - hs * 0.02), k = 0.14 + 0.05 * Math.sin(now / 900 + i * 1.3) + (city ? 0.05 : 0);
    const x = n.x, y = n.y - hs * 0.05;
    this.sprite(`lamp${n.id}`, { ax: x, ay: y, box: [x - hs * 0.52, y - hs * 0.52, x + hs * 0.52, y + hs * 0.52], z: 4, a: r <= hs * 0.05 ? 0 : k / 0.24, sig: r.toFixed(2), paint: (ctx) => {
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,196,110,0.24)"); gr.addColorStop(1, "rgba(255,196,110,0)");
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    } });
  }

  drawSparks(ctx, list, now, px) {
    const hs = this.hs, r = Math.max(hs * 0.035, 2 * px);
    ctx.strokeStyle = "rgba(40,30,20,.6)"; ctx.lineWidth = Math.max(0.7 * px, hs * 0.008);
    let drew = false;
    list.forEach((s) => {
      const t = (now - s.t0) / s.life; if (t < 0 || t >= 1) return;
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.95;
      ctx.fillStyle = s.col || RES_TINT[s.res] || "#FFF";
      const x = s.kind === "ring" ? s.x + Math.cos(s.a) * hs * 0.38 * t : s.x + Math.cos(s.a) * hs * 0.1;
      const y = s.kind === "ring" ? s.y + Math.sin(s.a) * hs * 0.28 * t - hs * 0.1 * t : s.y - hs * 0.28 * t;
      ctx.globalAlpha *= this.clearance(x, y, r * 1.3);
      if (ctx.globalAlpha > 0.01) { drew = true; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.stroke(); }
    });
    return drew;
  }

  // ── worked patches (main canvas) ──
  /** The board layer with the worked land painted in (one bitmap, the layer's own size): the renderer draws it instead of the bare layer, so the
   *  land costs nothing per redraw. null: draw the bare layer (no land, a patch growing in, or the land failed). */
  landLayer(R) {
    const L = R.layer;
    if (this.unseen()) return null;
    if (!L || !boardLifePref() || this._landBroken) { this._land = null; return null; }
    if (this.growing()) return null;
    try { return this.landCache(L, R); } catch (e) { this._landBroken = true; this._land = null; console.warn("living board: land off", e); return null; }
  }

  /** w103 The 3D board lies over this one and nobody sees the land here (it has its own fields); when the flat board comes back it is drawn again. */
  unseen() { const g = this.g; return !!g._b3d?.shown && g.canvas?.style.visibility === "hidden"; }

  /** Step 3b of the board draw: the land as vectors, only while a patch grows in (or before the first layer); otherwise it is in landLayer. */
  drawPatchesArt(ctx, R) {
    if (this.unseen()) return;
    const G = this.g.geometry; if (!G || !boardLifePref() || this._landBroken) return;
    if (R.layer && !this.growing()) return;
    try { this.landLive(ctx, R); } catch (e) { this._landBroken = true; console.warn("living board: land off", e); } // never break the main board
  }

  /** A patch is growing in (drawn live meanwhile). An entry ends by time (900 ms), also for a town with no patch (desert / sea only), which
   *  is never drawn and so would never end it otherwise (the land cache would stay off). */
  growing() {
    const G = this.sim.grow; if (!G.size) return false;
    const now = performance.now(); G.forEach((t, id) => { if (now - t > 900) G.delete(id); });
    return boardLifeOn() && G.size > 0;
  }

  landLive(ctx, R) {
    const G = this.g.geometry;
    ctx.save(); ctx.scale(1 / R.u, 1 / R.u); ctx.translate(-G.centerX, -G.centerY);
    this.patchesWorld(ctx);
    ctx.restore();
  }

  /** The layer + land bitmap, rebuilt only when the towns, the robber, the fog, the palette or the layer itself (theme, style, zoom level)
   *  change; a pinch scales it like the layer. One canvas, reused (memory: one more layer-sized bitmap). */
  landCache(L, R) {
    const g = this.g, G = g.geometry;
    const towns = G.nodes.filter((n) => n.structure).map((n) => n.id + (n.structure === "city" ? "c" : "s")).join(",");
    const fog = g.fog ? G.hexes.filter((h) => h.resource === "fog").length : 0;
    const key = `${L.key}|${L.canvas.width}x${L.canvas.height}|${towns}|${g.robberHexId}|${fog}|${this.night() ? 1 : 0}|${g.theme?.id}`;
    if (this._land && this._land.key === key && this._land.src === L.canvas) return this._land.canvas;
    const w = L.canvas.width, h = L.canvas.height, k = w / L.W;
    const cv = this._land?.canvas || document.createElement("canvas");
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const x = cv.getContext("2d");
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.drawImage(L.canvas, 0, 0);
    x.setTransform(k, 0, 0, k, -L.minX * k, -L.minY * k);
    this.landLive(x, R);
    x.setTransform(1, 0, 0, 1, 0, 0);
    this._land = { key, canvas: cv, src: L.canvas };
    this.stats.landBakes = (this.stats.landBakes || 0) + 1;
    return cv;
  }

  /** The Classic style's canvas draws the land here (world units), guarded: a failure turns the land off, never the board. */
  drawPatchesWorld(ctx) {
    if (this._landBroken || this.unseen()) return;
    try { this.patchesWorld(ctx); } catch (e) { this._landBroken = true; console.warn("living board: land off", e); }
  }

  patchesWorld(ctx) {
    const g = this.g; if (!g.geometry || !boardLifePref()) return;
    const now = performance.now(), anim = boardLifeOn(), px = 1 / (g.view?.scale || 1), night = this.night(), S = this.sim;
    const paper = g.theme?.id === "paper";
    S.patches().forEach((p) => {
      const t0 = S.grow.get(p.node);
      let k = 1;
      if (anim && t0 != null) { const t = clamp01((now - t0) / 800); k = 1 - Math.pow(1 - t, 3); if (t >= 1) S.grow.delete(p.node); }
      if (k <= 0.02) return;
      ctx.save();
      // grow out of the town's corner
      ctx.translate(p.N.x, p.N.y); ctx.scale(k, k); ctx.translate(-p.N.x, -p.N.y);
      if (p.idle) ctx.globalAlpha = 0.55;
      drawLand(ctx, p, this.tileColour(p), { px, night, paper, hs: this.hs });
      ctx.restore();
    });
  }

  /** The tile's own colour, read from the baked board layer (so it follows every theme and palette); a preset without one. Read once per look and
   *  kind of tile (the layer stamps one picture on every tile of a kind): reading a canvas back waits for all the drawing that is still under way. */
  tileColour(p) {
    const R = this.g.boardRenderer, L = R?.layer, T = this.g.theme, preset = PRESET[p.res] || [180, 170, 120]; if (!L?.canvas) return preset;
    const key = `${T?.id}|${T?.paletteId || ""}|${this.night() ? 1 : 0}|${p.res}`; this._tc = this._tc || new Map();
    if (this._tc.has(key)) return this._tc.get(key);
    let c = preset;
    try {
      const G = this.g.geometry, u = G.hexSize / 100, sx = Math.round(((p.D.x - G.centerX) / u - L.minX) * L.k), sy = Math.round(((p.D.y - G.centerY) / u - L.minY) * L.k), w = Math.max(4, Math.round(10 * L.k)), N = 16;
      const t = this._probe || (this._probe = document.createElement("canvas")); if (t.width !== N) t.width = t.height = N; const cx = t.getContext("2d", { willReadFrequently: true });
      cx.clearRect(0, 0, N, N); cx.drawImage(L.canvas, sx - w, sy - w, 2 * w, 2 * w, 0, 0, N, N); const d = cx.getImageData(0, 0, N, N).data; this.stats.reads = (this.stats.reads || 0) + 1;
      let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; r += d[i]; gg += d[i + 1]; b += d[i + 2]; n += 1; }
      if (n > 4) c = [r / n, gg / n, b / n];
    } catch (_) { /* tainted or missing: the preset */ }
    if (this._tc.size > 60) this._tc.clear();
    this._tc.set(key, c);
    return c;
  }

  /** Test hook: what is on the board now (world units). */
  snapshot() {
    const S = this.sim, pos = (p) => { const q = S.at(p); return { x: q.x, y: q.y, seg: S.seg(p), edge: p.edges[S.seg(p)], seat: p.seat, kind: p.kind, back: !!p.back, fresh: !!p.fresh, partner: p.partner, a: S.fade(p), drawn: p._a ?? null, d: p.d, L: p.L }; };
    const now = performance.now();
    return { wagons: S.wagons.map(pos), boats: S.boats.map(pos), puffs: S.puffs.map((p) => ({ node: p.node, t: now - p.t0 })), birds: S.birds.length, sheep: S.sheep.map((s) => ({ hex: s.hex, ...S.sheepAt(s, now) })), sparks: S.sparks.length,
      patches: S.patches(), tokens: S.model?.tokens || [], pills: this.ex?.pills || [], robber: this.g.robberHexId, blocked: [...(S.model?.blocked || [])], reactions: { ...S.reactions }, heard: { ...S.heard }, stats: { ...this.stats } };
  }
}

function drawSheep1(ctx, x, y, b, f, px, night) {
  ctx.beginPath(); ctx.ellipse(x, y, b * 1.25, b * 0.85, 0, 0, TAU); ctx.fillStyle = night ? "#E4E2DA" : "#FFFDF6"; ctx.fill();
  ctx.lineWidth = Math.max(0.7 * px, b * 0.22); ctx.strokeStyle = "rgba(40,40,40,.75)"; ctx.stroke();
  ctx.beginPath(); ctx.arc(x + f * b * 1.2, y - b * 0.2, b * 0.48, 0, TAU); ctx.fillStyle = "#2E2A26"; ctx.fill();
}

const PRESET = { wheat: [226, 190, 96], sheep: [150, 196, 96], wood: [92, 140, 70], brick: [196, 104, 66], ore: [150, 158, 168] };
const mix = (c, d, t) => c.map((v, i) => v + (d[i] - v) * t);
const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(",")},${a})`;

/** A point along the patch's inner edge, t in 0..1. */
function inAt(p, t) { const k = Math.max(0, Math.min(p.inner.length - 1.0001, t * (p.inner.length - 1))), i = Math.floor(k), f = k - i, A = p.inner[i], B = p.inner[i + 1]; return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f }; }

/** One worked piece of land: a soft rounded lobe in the town's corner of the tile, in the tile's own colours (no outline), clipped to the tile. */
function drawLand(ctx, p, tile, o) {
  const { hs, night, paper } = o;
  let seed = p.seed + 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const land = new Path2D();
  const back = { x: p.N.x - (p.C.x - p.N.x) * 0.2, y: p.N.y - (p.C.y - p.N.y) * 0.2 };
  land.moveTo(back.x, back.y);
  const E1o = { x: p.E1.x + (p.E1.x - p.N.x) * 0.15, y: p.E1.y + (p.E1.y - p.N.y) * 0.15 }; land.lineTo(E1o.x, E1o.y); land.lineTo(p.inner[0].x, p.inner[0].y);
  if (paper) p.inner.forEach((q, i) => { if (!i) return; const A = p.inner[i - 1]; for (let k = 1; k <= 3; k += 1) land.lineTo(A.x + (q.x - A.x) * (k / 3) + (rnd() - 0.5) * hs * 0.03, A.y + (q.y - A.y) * (k / 3) + (rnd() - 0.5) * hs * 0.03); });
  else for (let i = 1; i < p.inner.length - 1; i += 1) { const A = p.inner[i], B = p.inner[i + 1], mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2; if (i === p.inner.length - 2) land.quadraticCurveTo(A.x, A.y, B.x, B.y); else land.quadraticCurveTo(A.x, A.y, mx, my); }
  const E2o = { x: p.E2.x + (p.E2.x - p.N.x) * 0.15, y: p.E2.y + (p.E2.y - p.N.y) * 0.15 }; land.lineTo(E2o.x, E2o.y);
  land.closePath();
  const hex = new Path2D(); p.corners.forEach((c, i) => (i ? hex.lineTo(c.x, c.y) : hex.moveTo(c.x, c.y))); hex.closePath();
  ctx.save(); ctx.clip(hex);
  let base;
  if (p.res === "wheat") base = mix(tile, [150, 108, 58], 0.38);
  else if (p.res === "sheep") base = mix(mix(tile, [255, 255, 255], 0.22), [170, 226, 100], 0.3);
  else if (p.res === "wood") base = mix(tile, [104, 128, 64], 0.45);
  else if (p.res === "brick") base = mix(tile, [232, 164, 112], 0.5);
  else base = mix(tile, [212, 206, 192], 0.55);
  if (night) base = mix(base, [20, 30, 40], 0.15);
  // the blended rim: wide faint strokes under the fill
  ctx.lineJoin = "round";
  [[0.11, 0.18], [0.07, 0.3], [0.035, 0.45]].forEach(([w, a]) => { ctx.strokeStyle = css(base, a); ctx.lineWidth = hs * w; ctx.stroke(land); });
  ctx.fillStyle = css(base, 0.9); ctx.fill(land);
  if (paper) { ctx.strokeStyle = night ? "rgba(235,228,210,.5)" : "rgba(252,248,236,.85)"; ctx.lineWidth = Math.max(o.px * 1.1, hs * 0.016); ctx.stroke(land); }
  ctx.save(); ctx.clip(land);
  if (p.res === "wheat") {
    // fine furrows along a hex side, low contrast, small ears of grain along the rows; a city: its second plot along the other side
    const soil = mix(base, [90, 62, 34], 0.25), ear = mix(tile, [246, 210, 96], 0.55);
    const furrows = (E, rows) => {
      const ux = E.x - p.N.x, uy = E.y - p.N.y, ul = Math.hypot(ux, uy) || 1, dx = ux / ul, dy = uy / ul, nx = -dy, ny = dx;
      const sgn = (p.D.x - p.N.x) * nx + (p.D.y - p.N.y) * ny > 0 ? 1 : -1;
      for (let i = 0; i <= rows; i += 1) {
        const off = sgn * (i + 0.5) * hs * 0.07, x0 = p.N.x + nx * off - dx * hs * 0.3, y0 = p.N.y + ny * off - dy * hs * 0.3;
        ctx.strokeStyle = css(soil, night ? 0.35 : 0.4); ctx.lineWidth = hs * 0.012;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + dx * hs * 1.4, y0 + dy * hs * 1.4); ctx.stroke();
        ctx.fillStyle = css(ear, night ? 0.6 : 0.85);
        for (let k = 0; k < 14; k += 1) { const t = (k + ((i * 3 + p.seed) % 2) * 0.5) * 0.1; ctx.beginPath(); ctx.ellipse(x0 + dx * hs * t + nx * sgn * hs * 0.03, y0 + dy * hs * t + ny * sgn * hs * 0.03, hs * 0.014, hs * 0.022, Math.atan2(dy, dx) + 0.5, 0, TAU); ctx.fill(); }
      }
    };
    if (p.city) {
      const half = new Path2D(); half.moveTo(p.N.x + (p.N.x - p.D.x), p.N.y + (p.N.y - p.D.y)); half.lineTo(p.D.x + (p.D.x - p.N.x) * 2, p.D.y + (p.D.y - p.N.y) * 2); half.lineTo(p.E1.x + (p.E1.x - p.N.x), p.E1.y + (p.E1.y - p.N.y)); half.closePath();
      ctx.save(); ctx.clip(half); furrows(p.E1, 9); ctx.restore();
      const rest = new Path2D(); rest.rect(p.N.x - hs * 2, p.N.y - hs * 2, hs * 4, hs * 4); rest.addPath(half);
      ctx.save(); ctx.clip(rest, "evenodd"); ctx.fillStyle = css(mix(base, [200, 170, 90], 0.2), 0.6); ctx.fill(land); furrows(p.E2, 9); ctx.restore();
      ctx.strokeStyle = css(mix(tile, [245, 232, 200], 0.55), 0.8); ctx.lineWidth = hs * 0.022;
      ctx.beginPath(); ctx.moveTo(p.N.x, p.N.y); ctx.lineTo(p.D.x + (p.D.x - p.N.x) * 0.3, p.D.y + (p.D.y - p.N.y) * 0.3); ctx.stroke();
    } else furrows(p.E1, 8);
  } else if (p.res === "brick" || p.res === "ore" || p.res === "wood") {
    // a clay terrace (steps), a gravel yard (grit), a clearing (soft green with bare earth)
    const dk = mix(base, [70, 50, 30], 0.35), lt = mix(base, [255, 255, 255], 0.3);
    if (p.res === "brick") { const a0 = Math.atan2(p.D.y - p.N.y, p.D.x - p.N.x); [0.45, 0.72].forEach((t) => { ctx.beginPath(); ctx.arc(p.N.x, p.N.y, t * p.rho, a0 - 1.2, a0 + 1.2); ctx.strokeStyle = css(dk, 0.4); ctx.lineWidth = hs * 0.018; ctx.stroke(); ctx.beginPath(); ctx.arc(p.N.x, p.N.y, t * p.rho + hs * 0.022, a0 - 1.2, a0 + 1.2); ctx.strokeStyle = css(lt, 0.35); ctx.lineWidth = hs * 0.013; ctx.stroke(); }); }
    else { const earth = p.res === "wood" ? mix(tile, [120, 92, 56], 0.5) : null; for (let i = 0; i < 34; i += 1) { const q = inAt(p, rnd()), a2 = rnd() * 0.85 + 0.08, x = p.N.x + (q.x - p.N.x) * a2, y = p.N.y + (q.y - p.N.y) * a2; ctx.fillStyle = earth && i % 3 === 0 ? css(earth, 0.5) : css(i % 2 ? dk : lt, p.res === "ore" ? 0.5 : 0.35); ctx.beginPath(); ctx.arc(x, y, hs * (p.res === "ore" ? 0.013 : 0.022), 0, TAU); ctx.fill(); } }
  } else if (p.res === "sheep") { // mown stripes
    const a0 = Math.atan2(p.D.y - p.N.y, p.D.x - p.N.x);
    ctx.strokeStyle = css(mix(base, [255, 255, 255], 0.25), 0.45); ctx.lineWidth = hs * 0.045;
    [0.3, 0.62].forEach((t) => { ctx.beginPath(); ctx.arc(p.N.x, p.N.y, t * p.rho, a0 - 1.2, a0 + 1.2); ctx.stroke(); });
  }
  ctx.restore();
  // things standing on the land
  if (p.res === "sheep") { // a low hedge along the curved edge: bushes of varied size, a gap for the gate
    const hedge = mix(tile, [40, 84, 34], 0.6);
    ctx.fillStyle = css(night ? mix(hedge, [10, 20, 30], 0.3) : hedge, 0.95);
    const gate = 0.3 + (p.seed % 5) * 0.1;
    for (let i = 0; i <= 22; i += 1) { const t = 0.04 + i * 0.042; if (Math.abs(t - gate) < 0.07) continue; const q = inAt(p, t); ctx.beginPath(); ctx.arc(q.x + (rnd() - 0.5) * hs * 0.015, q.y + (rnd() - 0.5) * hs * 0.015, hs * (0.018 + rnd() * 0.022), 0, TAU); ctx.fill(); }
    const sx = p.spot.x, sy = p.spot.y, b = hs * 0.05;
    drawSheep1(ctx, sx, sy, b, 1, o.px, night);
    if (p.city) drawSheep1(ctx, sx + (p.other.x - sx) * 0.5, sy + (p.other.y - sy) * 0.5 + hs * 0.03, b * 0.95, -1, o.px, night);
  } else if (p.res === "wood") { // stumps, the log pile in the clearing
    const ink = night ? "#0E1418" : "#3A2C1E", lw = Math.max(o.px * 0.8, hs * 0.012), lr = hs * 0.038;
    ctx.lineWidth = lw; ctx.strokeStyle = ink;
    [0.35, 0.7].forEach((a) => { const q = { x: p.other.x + (p.D.x - p.other.x) * a, y: p.other.y + (p.D.y - p.other.y) * a }; ctx.beginPath(); ctx.ellipse(q.x, q.y, lr * 0.8, lr * 0.55, 0, 0, TAU); ctx.fillStyle = night ? "#A88A5E" : "#D9BC8C"; ctx.fill(); ctx.stroke(); });
    [[-1, 0], [0, 0], [1, 0], [-0.5, -0.86], [0.5, -0.86], [0, -1.72]].forEach(([i, j]) => { const x = p.spot.x + i * lr * 2.02, y = p.spot.y + j * lr * 1.05; ctx.beginPath(); ctx.arc(x, y, lr, 0, TAU); ctx.fillStyle = night ? "#8E6B44" : "#B98A55"; ctx.fill(); ctx.stroke(); });
  } else if (p.res === "brick") {
    const bw = hs * 0.072, bh = hs * 0.04, ink = night ? "#0E1418" : "#3A2C1E";
    ctx.fillStyle = night ? "#B2603A" : "#D27248"; ctx.strokeStyle = ink; ctx.lineWidth = Math.max(o.px * 0.8, hs * 0.012);
    [[0, 3], [1, 2], [2, 1]].forEach(([row, n]) => { for (let i = 0; i < n; i += 1) { ctx.beginPath(); ctx.rect(p.spot.x - (n * bw) / 2 + i * bw, p.spot.y + bh - (row + 1) * bh, bw, bh); ctx.fill(); ctx.stroke(); } });
  } else if (p.res === "ore") {
    const r2 = hs * 0.1, x = p.spot.x, y = p.spot.y, ink = night ? "#0E1418" : "#3A2C1E";
    ctx.lineWidth = Math.max(o.px * 0.8, hs * 0.012); ctx.strokeStyle = ink;
    ctx.beginPath(); ctx.moveTo(x - r2, y + r2 * 0.4); ctx.quadraticCurveTo(x - r2 * 0.75, y - r2 * 0.95, x, y - r2); ctx.quadraticCurveTo(x + r2 * 0.75, y - r2 * 0.95, x + r2, y + r2 * 0.4); ctx.closePath();
    ctx.fillStyle = night ? "#5D6670" : "#8C96A0"; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r2 * 0.42, y + r2 * 0.4); ctx.lineTo(x - r2 * 0.42, y - r2 * 0.1); ctx.arc(x, y - r2 * 0.1, r2 * 0.42, Math.PI, 0); ctx.lineTo(x + r2 * 0.42, y + r2 * 0.4); ctx.closePath();
    ctx.fillStyle = "#1E1A18"; ctx.fill(); ctx.strokeStyle = "#8A6038"; ctx.stroke();
  }
  ctx.restore();
}

