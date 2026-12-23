// w80 "Levend bord" / Living board: the 2D DRAWING of the board life simulated in board-life-sim.js (which holds what is where, in board
// coordinates, so a 3D board can reuse it). Purely cosmetic: reads the game state, never writes it, never touches Math.random.
//  * one overlay canvas (#boardLife) right above #board, pointer-events none, ONE requestAnimationFrame loop at 15 fps (overlay at most 1.25
//    device px per css px); the static board is never redrawn for it. It stops when the page is hidden, the setting is off or motion is reduced,
//    or after a drawing failure (once), and idles (a 250 ms poll, nothing drawn) while the board is covered (Home, Settings, a sheet, the review /
//    stats / replay), a replay runs, a pinch / pan runs, cards / dice fly, or you place a piece / move the robber (the legal spots and the robber
//    targets always win).
//  * never over a number token, a harbour pill, the robber / pirate or fog. A wagon stays solid along its road and goes UNDER a token, label or the robber
//    (a wagon touching one is drawn clipped round it); near the pirate or in the fog it is hidden whole. The
//    other sprites fade out whole before they would touch one (clearance); boats, birds and sheep also keep off the buildings and ships.
//  * the overlay covers only what it can draw: the tiles, the boats' sea lane, the smoke's full height (so nothing is cut in a straight line).
//  * worked patches: drawn in the main board canvas under the roads and pieces. Themed boards: from ONE cached bitmap at the board layer's size
//    and scale (drawPatchesArt / landCache), rebuilt only when the towns, robber, fog, palette or the layer (theme, style, zoom level) change, and
//    drawn as vectors only while a patch grows in; a pinch scales the bitmap. The Classic style's canvas draws them as vectors with the board
//    (drawPatchesWorld). A drawing failure turns the land off, never the board. They show while the setting is on (also with reduced motion).
import { motionReduced } from "./manager.js";
import { harbourBadges, harbourScale } from "./art-util.js";
import { LifeSim, clamp01 } from "./board-life-sim.js";

const KEY = "colonist.boardLife";
export function boardLifePref() { try { return localStorage.getItem(KEY) !== "off"; } catch (_) { return true; } }
export function setBoardLifePref(on) { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (_) { /* private mode */ } }
/** The animations run: the setting is on and motion is not reduced. */
export const boardLifeOn = () => boardLifePref() && !motionReduced();

const FRAME_MS = 66; // 15 fps: smooth enough for slow wagons (about one css px a frame at phone size) and smoke; each frame re-composites the whole overlay, so fewer frames is the big saving
const TAU = Math.PI * 2;
const RES_TINT = { wood: "#5E8F3A", brick: "#C0643A", sheep: "#F4F1E6", wheat: "#E9C04A", ore: "#9AA6B4" };

export class BoardLife {
  constructor(game) {
    this.g = game;
    this.cv = null; this.ctx = null;
    this.raf = 0; this.timer = 0; this.last = 0;
    this.frameMs = FRAME_MS; this.maxDpr = 1.25; // the overlay at most 1.25 device px per css px: its small soft sprites look the same as at 1.5 (checked side by side), and it costs about a third less raster
    this.sim = new LifeSim(game, () => this.metrics());
    this.ex = null; this.exV = -1;
    this.pauseWhy = ""; this.pauseAt = -1e9; this.cleared = true;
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
    this.clear();
  }

  /** The setting changed: the loop and the patches (main canvas) follow. */
  changed() { this.sync(); this.g.boardRenderer?.requestDraw(); if (!this.g.boardRenderer) this.g.drawCanvasScene?.(); }

  /** Empty and hidden (display none: an idle transparent layer would still be composited with every board redraw, e.g. while panning). */
  clear() { if (this.ctx && !this.cleared) { this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); this.cv.style.display = "none"; } this.cleared = true; }

  tick(ts) {
    this.raf = 0;
    if (!this.on || document.hidden) { this.stop(); return; }
    const why = this.pauseReason(ts);
    this.stats.paused = why;
    if (why) { this.clear(); this.last = 0; this.timer = setTimeout(() => { this.timer = 0; this.raf = requestAnimationFrame((t) => this.tick(t)); }, 250); return; }
    if (this.last && ts - this.last < this.frameMs - 2) { this.raf = requestAnimationFrame((t) => this.tick(t)); return; }
    const dt = this.last ? Math.min(100, ts - this.last) : FRAME_MS;
    this.last = ts;
    const t0 = performance.now();
    try { this.frame(ts, dt / 1000); } catch (e) { console.warn("living board: stopped", e); this.broken = true; this.stop(); this.clear(); return; } // once, not 25x a second
    const ms = performance.now() - t0;
    this.stats.frames += 1; this.stats.drawMs += ms; if (ms > this.stats.maxMs) this.stats.maxMs = ms;
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  pauseReason(now) {
    const g = this.g;
    if (!g.geometry || !g.players?.length || !g.canvas) return "no game";
    if (g.viewMoving) return "view";
    if (g._replay) return "replay"; // a replay redraws the board with its own state
    // you place a piece or move the robber: the legal spots / targets on the board win
    const me = g.currentPlayer?.isHuman && !g.winner;
    if (me && (g.setupPhase ? g.setupAction : g.pendingAction)) return "placing";
    if (now - this.pauseAt < 300) return this.pauseWhy;
    this.pauseAt = now;
    let why = "";
    const fxl = document.getElementById("fxLayer");
    if (document.body.classList.contains("home-open")) why = "home";
    else if (document.querySelector(".rv, .gs-replay")) why = "review"; // the full-screen review / stats / replay cover the board
    else if (document.querySelector(".sh-settings")) why = "settings";
    else if (g.scrim && !g.scrim.hidden) why = "dialog";
    else if (fxl && fxl.childElementCount) why = "fx";
    else { const r = g.canvas.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) why = "offscreen"; }
    this.pauseWhy = why;
    return why;
  }

  ensureCanvas() {
    const g = this.g;
    if (!this.cv || !this.cv.isConnected) {
      this.cv = document.getElementById("boardLife") || document.createElement("canvas");
      this.cv.id = "boardLife";
      this.cv.setAttribute("aria-hidden", "true");
      this.cv.style.cssText = "position:absolute;pointer-events:none;display:block";
      if (!this.cv.isConnected) g.canvas.after(this.cv);
      this.ctx = this.cv.getContext("2d");
    }
    // only as large as everything it can draw on screen (the tiles, the boats' whole sea lane with their wake and sails, the smoke's full
    // height and drift above every town), not the whole play area: a smaller layer is cheaper to composite with every page frame
    const G = g.geometry, v = g.view, hs = this.hs, S = this.sim, M = S.model, px = 1 / v.scale;
    const wk = `${S.version}|${G.hexes.length}|${hs}|${v.scale.toFixed(4)}`;
    if (!this._wb || this._wb.key !== wk) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const add = (x, y, mx, up = mx, down = mx) => { x0 = Math.min(x0, x - mx); x1 = Math.max(x1, x + mx); y0 = Math.min(y0, y - up); y1 = Math.max(y1, y + down); };
      G.hexes.forEach((h) => add(h.center.x, h.center.y, hs, hs * 1.05));
      if (M) {
        // a boat: its lane lies 0.55-0.58 hex off the coast; hull and wake 2.3 b to a side, the sail 1.35 b up, the fade margin round it
        const bb = Math.max(hs * 0.13, 5.5 * px), bm = bb * 2.6 + hs * 0.05;
        M.nodeN.forEach((n, id) => { const N = G.nodes[id]; if (N) add(N.x + n.x * hs * 0.58, N.y + n.y * hs * 0.58, bm); });
        M.normal.forEach((n) => add(n.mx + n.x * hs * 0.55, n.my + n.y * hs * 0.55, bm));
        // smoke: from each chimney top it rises 0.55 hex, drifts with the wind (<= 0.21 hex) and grows to its largest puff (a town's 1.4x)
        const C = this.chimneys(), pr = (Math.max(hs * 0.05, 2.6 * px) + Math.max(hs * 0.2, 9 * px)) * 1.4 * 1.35;
        M.blds.forEach((n) => (C[n.structure] || []).forEach((c) => add(n.x + c.x, n.y + c.y - hs * 0.55, pr + hs * 0.22, pr, hs * 0.6)));
      }
      this._wb = { key: wk, x0, y0, x1, y1 };
    }
    const W = this._wb, bx = Math.max(0, Math.floor(W.x0 * v.scale + v.offsetX)), by = Math.max(0, Math.floor(W.y0 * v.scale + v.offsetY));
    const bw = Math.max(1, Math.min(g.boardWidth, Math.ceil(W.x1 * v.scale + v.offsetX)) - bx), bh = Math.max(1, Math.min(g.boardHeight, Math.ceil(W.y1 * v.scale + v.offsetY)) - by);
    const d = Math.min(this.maxDpr, g.pixelRatio || 1), w = Math.round(bw * d), h = Math.round(bh * d);
    const ol = (g.canvas.offsetLeft || 0) + bx, ot = (g.canvas.offsetTop || 0) + by;
    if (!this.box || this.box.x !== bx || this.box.y !== by || this.box.w !== bw || this.box.h !== bh || this.box.ol !== ol || this.box.ot !== ot) {
      this.box = { x: bx, y: by, w: bw, h: bh, ol, ot };
      Object.assign(this.cv.style, { left: `${ol}px`, top: `${ot}px`, width: `${bw}px`, height: `${bh}px` });
    }
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    return d;
  }

  /** The erase paths (world units), rebuilt with the model. hard: tokens, harbour pills, robber, pirate, fog; soft: + buildings, ships. */
  exclusions() {
    const S = this.sim, M = S.model, g = this.g, G = g.geometry, hs = this.hs, u = hs / 100;
    if (this.ex && this.exV === S.version) return this.ex;
    const hard = new Path2D(), soft = new Path2D(), pills = [], hardL = [], softL = [];
    // kind: tok (a number token), pill (a harbour label), rob (the robber / pirate), fog; a wagon goes UNDER a token or label (cut out of it),
    // and is hidden whole behind the robber or in the fog
    const circ = (P, x, y, r, kind = "") => { P.moveTo(x + r, y); P.arc(x, y, r, 0, TAU); (P === hard ? hardL : softL).push({ x, y, r, kind }); };
    M.tokens.forEach((t) => circ(hard, t.x, t.y, t.r, "tok"));
    G.hexes.forEach((h) => { if (h.resource === "fog") circ(hard, h.center.x, h.center.y, hs * 0.95, "fog"); });
    if (M.robberAt) {
      circ(hard, M.robberAt.x, M.robberAt.y, hs * 0.44, "rob"); const c = G.hexes[M.robber].center; circ(hard, c.x, c.y, hs * 0.4, "rob");
      // the robber figure itself (a slim upright piece, ~0.5 hex wide and ~0.9 high round its spot): a wagon passes BEHIND it (drawn clipped
      // round these two circles, body and head), so one that turns back right beside it is still seen
      hardL.push({ x: M.robberAt.x, y: M.robberAt.y + hs * 0.08, r: hs * 0.32, kind: "robfig" }, { x: M.robberAt.x, y: M.robberAt.y - hs * 0.3, r: hs * 0.24, kind: "robfig" });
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
    this.ex = { hard, soft, pills, hardL, softL }; this.exV = S.version;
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
    const g = this.g, S = this.sim;
    S.refresh(now);
    S.step(now, dt);
    const ex = this.exclusions();
    const d = this.ensureCanvas(), ctx = this.ctx, v = g.view;
    if (this.cv.style.display === "none") this.cv.style.display = "block";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    this.cleared = false;
    ctx.setTransform(v.scale * d, 0, 0, v.scale * d, (v.offsetX - this.box.x) * d, (v.offsetY - this.box.y) * d);
    const px = 1 / v.scale, night = this.night();
    // tier 1: boats, birds, sheep (erased over buildings, ships, tokens, pills, robber)
    S.boats.forEach((b) => this.drawBoat(ctx, b, now, px, night));
    S.wagons.forEach((w) => { if (w.kind === "ship") this.drawBoat(ctx, w, now, px, night); });
    this.drawSheep(ctx, now, px, night);
    this.drawBirds(ctx, now, px, night);

    // tier 2: lamplight, wagons, smoke, sparks (erased over tokens, pills, robber)
    if (night) this.drawLamps(ctx, now);
    S.wagons.forEach((w) => { if (w.kind !== "ship") this.drawWagon(ctx, w, now, px, night); });
    this.drawPuffs(ctx, now, px, night);
    this.drawSparks(ctx, now, px);
    ctx.globalAlpha = 1;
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
    scan(ex.hardL); if (soft) scan(ex.softL);
    return gap;
  }

  /** The shapes (tokens, labels, the robber figure) a circle touches. */
  touching(x, y, r, out) {
    for (const q of this.ex?.hardL || []) {
      if (q.kind !== "tok" && q.kind !== "pill" && q.kind !== "robfig") continue;
      const d = q.r != null ? Math.hypot(x - q.x, y - q.y) - q.r : Math.hypot(Math.max(q.x - x, 0, x - q.x - q.w), Math.max(q.y - y, 0, y - q.y - q.h));
      if (d < r) out.add(q);
    }
  }

  /** An upright side-view covered wagon (like the houses, boats and robber): a light canvas hood with a stripe in the player's colour, a wooden
   *  bed, two wheels, a brown ox in front; thin outline; mirrored by the travel direction, tilted at most a little on a slanting road. */
  drawWagon(ctx, w, now, px, night) {
    const S = this.sim, p = S.at(w), b = Math.max(this.hs * 0.18, 7.7 * px), flip = Math.cos(p.ang) < 0 ? -1 : 1;
    // solid along the road: it fades only at its route's ends and, whole, near the pirate or into the fog (behind the robber it is clipped) (its own outline: ox to
    // tailboard ~3.1 b long, hood to wheels ~1.6 b high; a circle of 1.55 b round its middle)
    const cx = p.x + flip * 0.45 * b, cy = p.y - 0.2 * b, rr = 1.55 * b;
    const a = S.fade(w) * clamp01((this.gapTo(cx, cy, false, ["pir", "fog"]) - rr) / (rr * 0.3));
    w._a = a;
    if (a <= 0.01) return;
    // it goes UNDER a token / label it touches: drawn clipped to its own box minus those shapes (only then: a clip is not free)
    const under = new Set(); this.touching(cx, cy, rr, under);
    const c = this.pc(w.seat), lw = Math.max(0.75 * px, b * 0.065);
    let rel = flip > 0 ? p.ang : Math.PI - p.ang; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
    const tilt = Math.abs(rel) < 0.9 ? Math.max(-0.22, Math.min(0.22, rel * 0.4)) : 0;
    const st = w.startle ? clamp01((now - w.startle) / 450) : 1;
    const jolt = st < 1 ? Math.sin(st * Math.PI) * b * 0.45 : w.holdUntil && now < w.holdUntil ? 0 : Math.abs(Math.sin(now / 120 + (w.phase || 0))) * b * 0.05; // a startled hop when it turns back
    const ink = "rgba(40,28,18,.85)";
    ctx.save();
    if (under.size) {
      const clip = new Path2D(); clip.rect(cx - rr * 1.3, cy - rr * 1.3, rr * 2.6, rr * 2.6);
      under.forEach((q) => { if (q.r != null) { clip.moveTo(q.x + q.r, q.y); clip.arc(q.x, q.y, q.r, 0, TAU); } else if (clip.roundRect) clip.roundRect(q.x, q.y, q.w, q.h, Math.min(q.h, q.w) / 2); else clip.rect(q.x, q.y, q.w, q.h); });
      ctx.clip(clip, "evenodd");
    }
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y + b * 0.25 - jolt); ctx.scale(flip, 1); ctx.rotate(tilt);
    ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = ink; ctx.lineWidth = lw;
    // the ox: brown body, head, legs, the yoke pole
    ctx.strokeStyle = "#6A4A30"; ctx.lineWidth = lw * 1.6;
    ctx.beginPath(); ctx.moveTo(0.9 * b, -0.05 * b); ctx.lineTo(1.22 * b, -0.08 * b); ctx.moveTo(1.24 * b, 0.02 * b); ctx.lineTo(1.24 * b, 0.33 * b); ctx.moveTo(1.62 * b, 0.02 * b); ctx.lineTo(1.62 * b, 0.33 * b); ctx.stroke();
    ctx.strokeStyle = ink; ctx.lineWidth = lw;
    ctx.fillStyle = night ? "#9A7452" : "#B07E52";
    ctx.beginPath(); ctx.ellipse(1.43 * b, -0.13 * b, 0.36 * b, 0.23 * b, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(1.86 * b, -0.25 * b, 0.15 * b, 0.12 * b, 0.4, 0, TAU); ctx.fill(); ctx.stroke();
    // wooden bed, light hood with the player's stripe
    ctx.beginPath(); ctx.rect(-0.95 * b, -0.3 * b, 1.85 * b, 0.36 * b); ctx.fillStyle = night ? "#8A6646" : "#A57A50"; ctx.fill(); ctx.stroke();
    const hood = new Path2D(); hood.moveTo(-0.92 * b, -0.3 * b); hood.bezierCurveTo(-1.0 * b, -1.42 * b, 0.86 * b, -1.42 * b, 0.8 * b, -0.3 * b); hood.closePath();
    ctx.fillStyle = night ? "#EFE8D6" : "#FFFBF0"; ctx.fill(hood);
    ctx.save(); ctx.clip(hood); ctx.fillStyle = c.base; ctx.fillRect(-1.1 * b, -0.72 * b, 2.1 * b, 0.22 * b); ctx.restore();
    ctx.stroke(hood);
    // two wheels
    [-0.55, 0.5].forEach((x) => { ctx.beginPath(); ctx.arc(x * b, 0.12 * b, 0.25 * b, 0, TAU); ctx.fillStyle = night ? "#6E5038" : "#7E5A3A"; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(x * b, 0.12 * b, 0.07 * b, 0, TAU); ctx.fillStyle = ink; ctx.fill(); });
    ctx.restore();
  }

  drawBoat(ctx, bt, now, px, night) {
    const b = Math.max(this.hs * 0.13, 5.5 * px), S = this.sim, p = S.at(bt), a = S.fade(bt) * this.clearance(p.x, p.y - b * 0.4, b * 2.6, true);
    if (a <= 0.01) return;
    const flip = Math.cos(p.ang) < 0 ? -1 : 1, bob = Math.sin(now / 420 + (bt.phase || 0)) * b * 0.08;
    const sail = bt.seat != null ? this.pc(bt.seat).base : night ? "#E8E2D2" : "#FCF8EE";
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y + bob);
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

  drawSheep(ctx, now, px, night) {
    const S = this.sim, b = Math.max(this.hs * 0.055, 2.6 * px);
    S.sheep.forEach((s, i) => {
      const q = S.sheepAt(s, now), a = q.alpha * this.clearance(q.x, q.y, b * 2.2, true);
      if (a <= 0.01) return;
      ctx.globalAlpha = a;
      drawSheep1(ctx, q.x, q.y, b, i % 2 ? 1 : -1, px, night);
    });
    ctx.globalAlpha = 1;
  }

  drawBirds(ctx, now, px, night) {
    const S = this.sim, hs = this.hs, w = Math.max(hs * 0.075, 3.6 * px);
    ctx.strokeStyle = night ? "#DCE6EE" : "#2B2F33"; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1.2 * px, hs * 0.018);
    S.birds.forEach((fl) => {
      const f = S.flockAt(fl, now);
      ctx.globalAlpha = f.alpha * 0.9;
      if (ctx.globalAlpha <= 0) return;
      const fa = ctx.globalAlpha;
      f.birds.forEach(({ x, y, flap }) => { ctx.globalAlpha = fa * this.clearance(x, y, w * 1.3, true); if (ctx.globalAlpha <= 0.01) return; ctx.beginPath(); ctx.moveTo(x - w, y - flap * w); ctx.quadraticCurveTo(x - w * 0.4, y - flap * w * 0.2, x, y); ctx.quadraticCurveTo(x + w * 0.4, y - flap * w * 0.2, x + w, y - flap * w); ctx.stroke(); });
    });
    ctx.globalAlpha = 1;
  }

  /** Soft chimney puffs: a few overlapping discs that grow, rise, drift and fade; visible on light and dark boards. */
  drawPuffs(ctx, now, px, night) {
    const hs = this.hs, r0 = Math.max(hs * 0.05, 2.6 * px), grow = Math.max(hs * 0.2, 9 * px);
    this.sim.puffs.forEach((p) => {
      const t = (now - p.t0) / p.life; if (t < 0 || t >= 1) return;
      // starts small, white and dense right at the chimney top, then grows, rises, drifts with the wind and thins out
      const r = (r0 + grow * Math.pow(t, 0.8)) * p.s, x = p.x + p.dx * t * t * 1.4 + Math.sin(t * 5 + p.ph) * hs * 0.012 * t, y = p.y - hs * 0.55 * t;
      // old puffs thin out sooner; a puff drifting onto a token (or the robber, a harbour label) fades away whole instead of being cut
      const a = Math.min(clamp01(t / 0.04), Math.pow(1 - t, 2.2)) * this.clearance(x + r * 0.05, y + r * 0.1, r * 1.35);
      ctx.globalAlpha = a * (0.98 - 0.35 * t);
      ctx.fillStyle = night ? "#D2D8E2" : "#FFFFFF";
      const blob = new Path2D(); blob.arc(x, y, r, 0, TAU); if (t > 0.15) { blob.moveTo(x - r * 0.55 + r * 0.7, y + r * 0.25); blob.arc(x - r * 0.55, y + r * 0.25, r * 0.7, 0, TAU); blob.moveTo(x + r * 0.5 + r * 0.6, y + r * 0.3); blob.arc(x + r * 0.5, y + r * 0.3, r * 0.6, 0, TAU); }
      ctx.strokeStyle = night ? "rgba(20,28,40,.5)" : "rgba(80,80,80,.4)"; ctx.lineWidth = Math.max(px * 0.9, hs * 0.012); ctx.stroke(blob); // a faint edge: reads as a puff on pale tiles too
      ctx.fill(blob);
    });
    ctx.globalAlpha = 1;
  }

  drawLamps(ctx, now) {
    const hs = this.hs;
    ctx.globalCompositeOperation = "lighter";
    this.sim.model.blds.forEach((n, i) => {
      const city = n.structure === "city", r0 = hs * (city ? 0.5 : 0.36), r = Math.min(r0, this.gapTo(n.x, n.y - hs * 0.05) - hs * 0.02), k = 0.14 + 0.05 * Math.sin(now / 900 + i * 1.3) + (city ? 0.05 : 0);
      if (r <= hs * 0.05) return; // the glow stays off the tokens and labels
      const gr = ctx.createRadialGradient(n.x, n.y - hs * 0.05, 0, n.x, n.y - hs * 0.05, r);
      gr.addColorStop(0, `rgba(255,196,110,${k.toFixed(3)})`); gr.addColorStop(1, "rgba(255,196,110,0)");
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(n.x, n.y - hs * 0.05, r, 0, TAU); ctx.fill();
    });
    ctx.globalCompositeOperation = "source-over";
  }

  drawSparks(ctx, now, px) {
    const hs = this.hs, r = Math.max(hs * 0.035, 2 * px);
    ctx.strokeStyle = "rgba(40,30,20,.6)"; ctx.lineWidth = Math.max(0.7 * px, hs * 0.008);
    this.sim.sparks.forEach((s) => {
      const t = (now - s.t0) / s.life; if (t < 0 || t >= 1) return;
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.95;
      ctx.fillStyle = s.col || RES_TINT[s.res] || "#FFF";
      const x = s.kind === "ring" ? s.x + Math.cos(s.a) * hs * 0.38 * t : s.x + Math.cos(s.a) * hs * 0.1;
      const y = s.kind === "ring" ? s.y + Math.sin(s.a) * hs * 0.28 * t - hs * 0.1 * t : s.y - hs * 0.28 * t;
      ctx.globalAlpha *= this.clearance(x, y, r * 1.3);
      if (ctx.globalAlpha > 0.01) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.stroke(); }
    });
    ctx.globalAlpha = 1;
  }

  // ── worked patches (main canvas) ──
  /** The board layer with the worked land painted in (one bitmap, the layer's own size): the renderer draws it instead of the bare layer, so the
   *  land costs nothing per redraw. null: draw the bare layer (no land, a patch growing in, or the land failed). */
  landLayer(R) {
    const L = R.layer;
    if (!L || !boardLifePref() || this._landBroken) { this._land = null; return null; }
    if (this.growing()) return null;
    try { return this.landCache(L, R); } catch (e) { this._landBroken = true; this._land = null; console.warn("living board: land off", e); return null; }
  }

  /** Step 3b of the board draw: the land as vectors, only while a patch grows in (or before the first layer); otherwise it is in landLayer. */
  drawPatchesArt(ctx, R) {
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
    if (this._landBroken) return;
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

  /** The tile's own colour near the patch, read once from the baked board layer (so it follows every theme and palette); a preset without one. */
  tileColour(p) {
    const R = this.g.boardRenderer, L = R?.layer, key = `${L ? L.key : "x"}|${p.hex}|${p.node}`;
    this._tc = this._tc || new Map();
    if (this._tc.has(key)) return this._tc.get(key);
    let c = PRESET[p.res] || [180, 170, 120];
    if (L && L.canvas) {
      try {
        const G = this.g.geometry, u = G.hexSize / 100, q = { x: p.C.x + (p.D.x - p.C.x) * 1.0, y: p.C.y + (p.D.y - p.C.y) * 1.0 };
        const sx = Math.round(((q.x - G.centerX) / u - L.minX) * L.k), sy = Math.round(((q.y - G.centerY) / u - L.minY) * L.k), w = Math.max(4, Math.round(10 * L.k));
        const cx = L.canvas.getContext("2d"), d = cx.getImageData(Math.max(0, sx - w), Math.max(0, sy - w), 2 * w, 2 * w).data;
        let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 16) { if (d[i + 3] < 200) continue; r += d[i]; gg += d[i + 1]; b += d[i + 2]; n += 1; }
        if (n > 4) c = [r / n, gg / n, b / n];
      } catch (_) { /* tainted or missing: the preset */ }
    }
    if (this._tc.size > 400) this._tc.clear();
    this._tc.set(key, c);
    return c;
  }

  /** Test hook: what is on the board now (world units). */
  snapshot() {
    const S = this.sim, pos = (p) => { const q = S.at(p); return { x: q.x, y: q.y, seg: S.seg(p), edge: p.edges[S.seg(p)], seat: p.seat, kind: p.kind, back: !!p.back, fresh: !!p.fresh, partner: p.partner, a: S.fade(p), drawn: p._a ?? null, d: p.d, L: p.L }; };
    const now = performance.now();
    return { wagons: S.wagons.map(pos), boats: S.boats.map(pos), puffs: S.puffs.map((p) => ({ node: p.node, t: now - p.t0 })), birds: S.birds.length, sheep: S.sheep.map((s) => ({ hex: s.hex, ...S.sheepAt(s, now) })), sparks: S.sparks.length,
      patches: S.patches(), tokens: S.model?.tokens || [], pills: this.ex?.pills || [], robber: this.g.robberHexId, blocked: [...(S.model?.blocked || [])], reactions: { ...S.reactions }, stats: { ...this.stats } };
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

