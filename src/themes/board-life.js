// w80 "Levend bord" / Living board: the 2D DRAWING of the board life simulated in board-life-sim.js (which holds what is where, in board
// coordinates, so a 3D board can reuse it). Purely cosmetic: reads the game state, never writes it, never touches Math.random.
//  * one overlay canvas (#boardLife) right above #board, pointer-events none, ONE requestAnimationFrame loop at <= 30 fps; the static board is
//    never redrawn for it. It stops when the page is hidden, the setting is off or motion is reduced, and idles (a 250 ms poll, nothing drawn)
//    while the board is covered (Home, Settings, a sheet), a pinch / pan runs, cards / dice fly, or you place a piece / move the robber (the legal
//    spots and the robber targets always win).
//  * never over a number token, a harbour pill or the robber / pirate: after each tier the overlay erases those areas (destination-out); boats,
//    birds and sheep are also erased over buildings and ships.
//  * worked patches (static): drawn into the main board canvas under the roads and pieces (drawPatchesArt / drawPatchesWorld), so they cost
//    nothing per frame; they grow in when a town is placed and grey out under the robber. They show while the setting is on (also with reduced
//    motion: they do not move).
import { motionReduced } from "./manager.js";
import { harbourBadges, harbourScale } from "./art-util.js";
import { LifeSim, clamp01 } from "./board-life-sim.js";

const KEY = "colonist.boardLife";
export function boardLifePref() { try { return localStorage.getItem(KEY) !== "off"; } catch (_) { return true; } }
export function setBoardLifePref(on) { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (_) { /* private mode */ } }
/** The animations run: the setting is on and motion is not reduced. */
export const boardLifeOn = () => boardLifePref() && !motionReduced();

const FRAME_MS = 33; // <= 30 fps
const TAU = Math.PI * 2;
const RES_TINT = { wood: "#5E8F3A", brick: "#C0643A", sheep: "#F4F1E6", wheat: "#E9C04A", ore: "#9AA6B4" };

export class BoardLife {
  constructor(game) {
    this.g = game;
    this.cv = null; this.ctx = null;
    this.raf = 0; this.timer = 0; this.last = 0;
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

  /** Art metrics in world units (token size / offset, robber spot, piece scale). */
  metrics() {
    const g = this.g, R = g.boardRenderer, hs = this.hs, u = hs / 100, G = g.geometry;
    if (!R) return { tokR: hs * 0.45, tokDy: 0, robPos: (id) => ({ ...G.hexes[id].center }), pieceK: 1.3 };
    return { tokR: ((R.theme.tokenStyle?.r || 27) * R.tokenScale + 5) * u, tokDy: (R.theme.tokenDy || 0) * u,
      robPos: (id) => { const p = R.robberPos(id); return { x: G.centerX + p.x * u, y: G.centerY + p.y * u }; }, pieceK: R.pieceScale * 1.15 };
  }

  // ── the loop ──
  sync() {
    if (!this.on || document.hidden) { this.stop(); return; }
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

  clear() { if (this.ctx && !this.cleared) { this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); } this.cleared = true; }

  tick(ts) {
    this.raf = 0;
    if (!this.on || document.hidden) { this.stop(); return; }
    const why = this.pauseReason(ts);
    this.stats.paused = why;
    if (why) { this.clear(); this.last = 0; this.timer = setTimeout(() => { this.timer = 0; this.raf = requestAnimationFrame((t) => this.tick(t)); }, 250); return; }
    if (this.last && ts - this.last < FRAME_MS - 2) { this.raf = requestAnimationFrame((t) => this.tick(t)); return; }
    const dt = this.last ? Math.min(100, ts - this.last) : FRAME_MS;
    this.last = ts;
    const t0 = performance.now();
    try { this.frame(ts, dt / 1000); } catch (e) { console.warn("board life", e); }
    const ms = performance.now() - t0;
    this.stats.frames += 1; this.stats.drawMs += ms; if (ms > this.stats.maxMs) this.stats.maxMs = ms;
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  pauseReason(now) {
    const g = this.g;
    if (!g.geometry || !g.players?.length || !g.canvas) return "no game";
    if (g.viewMoving) return "view";
    // you place a piece or move the robber: the legal spots / targets on the board win
    const me = g.currentPlayer?.isHuman && !g.winner;
    if (me && (g.setupPhase ? g.setupAction : g.pendingAction)) return "placing";
    if (now - this.pauseAt < 300) return this.pauseWhy;
    this.pauseAt = now;
    let why = "";
    const fxl = document.getElementById("fxLayer");
    if (document.body.classList.contains("home-open")) why = "home";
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
      this.cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block";
      if (!this.cv.isConnected) g.canvas.after(this.cv);
      this.ctx = this.cv.getContext("2d");
    }
    const d = Math.min(2, g.pixelRatio || 1), w = Math.round(g.boardWidth * d), h = Math.round(g.boardHeight * d);
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    return d;
  }

  /** The erase paths (world units), rebuilt with the model. hard: tokens, harbour pills, robber, pirate, fog; soft: + buildings, ships. */
  exclusions() {
    const S = this.sim, M = S.model, g = this.g, G = g.geometry, hs = this.hs, u = hs / 100;
    if (this.ex && this.exV === S.version) return this.ex;
    const hard = new Path2D(), soft = new Path2D(), pills = [];
    const circ = (P, x, y, r) => { P.moveTo(x + r, y); P.arc(x, y, r, 0, TAU); };
    M.tokens.forEach((t) => circ(hard, t.x, t.y, t.r));
    G.hexes.forEach((h) => { if (h.resource === "fog") circ(hard, h.center.x, h.center.y, hs * 0.95); });
    if (M.robberAt) { circ(hard, M.robberAt.x, M.robberAt.y, hs * 0.44); const c = G.hexes[M.robber].center; circ(hard, c.x, c.y, hs * 0.4); }
    if (M.pirate != null && G.hexes[M.pirate]) circ(hard, G.hexes[M.pirate].center.x, G.hexes[M.pirate].center.y, hs * 0.6);
    try {
      harbourBadges(g, harbourScale(g)).forEach((q) => [q, q.ship].forEach((b) => {
        if (!b) return;
        const x = G.centerX + (b.x - b.w / 2 - 4) * u, y = G.centerY + (b.y - b.h / 2 - 4) * u, w = (b.w + 8) * u, h = (b.h + 8) * u;
        hard.rect(x, y, w, h); pills.push({ x, y, w, h });
      }));
    } catch (_) { /* no harbours */ }
    M.blds.forEach((n) => circ(soft, n.x, n.y - hs * 0.14, hs * 0.36));
    G.edges.forEach((e) => { if (e.owner != null && e.ship) { const A = G.nodes[e.nodes[0]], B = G.nodes[e.nodes[1]]; circ(soft, (A.x + B.x) / 2, (A.y + B.y) / 2, hs * 0.3); } });
    this.ex = { hard, soft, pills }; this.exV = S.version;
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
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    this.cleared = false;
    ctx.setTransform(v.scale * d, 0, 0, v.scale * d, v.offsetX * d, v.offsetY * d);
    const px = 1 / v.scale, night = this.night();
    // tier 1: boats, birds, sheep (erased over buildings, ships, tokens, pills, robber)
    S.boats.forEach((b) => this.drawBoat(ctx, b, now, px, night));
    S.wagons.forEach((w) => { if (w.kind === "ship") this.drawBoat(ctx, w, now, px, night); });
    this.drawSheep(ctx, now, px, night);
    this.drawBirds(ctx, now, px, night);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000"; ctx.fill(ex.soft); ctx.fill(ex.hard);
    ctx.globalCompositeOperation = "source-over";
    // tier 2: lamplight, wagons, smoke, sparks (erased over tokens, pills, robber)
    if (night) this.drawLamps(ctx, now);
    S.wagons.forEach((w) => { if (w.kind !== "ship") this.drawWagon(ctx, w, now, px, night); });
    this.drawPuffs(ctx, now, px, night);
    this.drawSparks(ctx, now, px);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fill(ex.hard);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  /** An upright side-view covered wagon (like the houses, boats and robber): a light canvas hood with a stripe in the player's colour, a wooden
   *  bed, two wheels, a brown ox in front; thin outline; mirrored by the travel direction, tilted at most a little on a slanting road. */
  drawWagon(ctx, w, now, px, night) {
    const S = this.sim, p = S.at(w), a = S.fade(w);
    if (a <= 0) return;
    const c = this.pc(w.seat), b = Math.max(this.hs * 0.155, 6.6 * px), lw = Math.max(0.75 * px, b * 0.065);
    const flip = Math.cos(p.ang) < 0 ? -1 : 1;
    let rel = flip > 0 ? p.ang : Math.PI - p.ang; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
    const tilt = Math.abs(rel) < 0.9 ? Math.max(-0.22, Math.min(0.22, rel * 0.4)) : 0;
    const jolt = Math.abs(Math.sin(now / 120 + (w.phase || 0))) * b * 0.05;
    const ink = "rgba(40,28,18,.85)";
    ctx.save();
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
    const S = this.sim, p = S.at(bt), a = S.fade(bt);
    if (a <= 0) return;
    const b = Math.max(this.hs * 0.13, 5.5 * px), flip = Math.cos(p.ang) < 0 ? -1 : 1, bob = Math.sin(now / 420 + (bt.phase || 0)) * b * 0.08;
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
      const q = S.sheepAt(s, now);
      if (q.alpha <= 0) return;
      ctx.globalAlpha = q.alpha;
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
      f.birds.forEach(({ x, y, flap }) => { ctx.beginPath(); ctx.moveTo(x - w, y - flap * w); ctx.quadraticCurveTo(x - w * 0.4, y - flap * w * 0.2, x, y); ctx.quadraticCurveTo(x + w * 0.4, y - flap * w * 0.2, x + w, y - flap * w); ctx.stroke(); });
    });
    ctx.globalAlpha = 1;
  }

  /** Soft chimney puffs: a few overlapping discs that grow, rise, drift and fade; visible on light and dark boards. */
  drawPuffs(ctx, now, px, night) {
    const hs = this.hs, r0 = Math.max(hs * 0.07, 3 * px);
    this.sim.puffs.forEach((p) => {
      const t = (now - p.t0) / p.life; if (t < 0 || t >= 1) return;
      const r = (r0 + hs * 0.12 * t) * p.s, x = p.x + p.dx * t + Math.sin(t * 5) * hs * 0.02, y = p.y - hs * 0.5 * t;
      const a = Math.min(clamp01(t / 0.12), 1 - t);
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = night ? "rgba(40,52,66,.35)" : "rgba(70,70,70,.22)";
      ctx.beginPath(); ctx.arc(x + r * 0.12, y + r * 0.14, r * 1.06, 0, TAU); ctx.fill(); // a soft shade, so the puff reads on pale tiles
      ctx.fillStyle = night ? "#C6CEDA" : "#FAF8F3";
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.arc(x - r * 0.55, y + r * 0.25, r * 0.7, 0, TAU); ctx.arc(x + r * 0.5, y + r * 0.3, r * 0.6, 0, TAU); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  drawLamps(ctx, now) {
    const hs = this.hs;
    ctx.globalCompositeOperation = "lighter";
    this.sim.model.blds.forEach((n, i) => {
      const city = n.structure === "city", r = hs * (city ? 0.5 : 0.36), k = 0.14 + 0.05 * Math.sin(now / 900 + i * 1.3) + (city ? 0.05 : 0);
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
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  // ── worked patches (main canvas) ──
  drawPatchesArt(ctx, R) {
    const G = this.g.geometry; if (!G || !boardLifePref()) return;
    ctx.save(); ctx.scale(1 / R.u, 1 / R.u); ctx.translate(-G.centerX, -G.centerY);
    this.drawPatchesWorld(ctx);
    ctx.restore();
  }

  drawPatchesWorld(ctx) {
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
    const S = this.sim, pos = (p) => { const q = S.at(p); return { x: q.x, y: q.y, seg: S.seg(p), edge: p.edges[S.seg(p)], seat: p.seat, kind: p.kind, back: !!p.back, fresh: !!p.fresh, partner: p.partner, a: S.fade(p) }; };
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

/** One worked piece of land: a soft organic patch in the town's corner of the tile, in the tile's own colours (no outline). */
function drawLand(ctx, p, tile, o) {
  const { hs, night, paper } = o;
  let seed = p.seed + 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // the patch: from the corner along both hex sides, back round a rounded irregular inner edge; clipped to the tile
  const out = (P, k) => ({ x: p.N.x + (P.x - p.N.x) * k, y: p.N.y + (P.y - p.N.y) * k });
  const shape = () => {
    const P = new Path2D();
    const n0 = out(p.C, -0.15);
    P.moveTo(n0.x, n0.y); P.lineTo(p.E1.x + (p.E1.x - p.N.x) * 0.02, p.E1.y + (p.E1.y - p.N.y) * 0.02);
    if (paper) { // torn paper: the inner edge in small ragged steps
      const pts = []; for (let i = 0; i <= 18; i += 1) { const t = i / 18, a = bez(p.E1, p.c1, p.c2, p.E2, t); pts.push({ x: a.x + (rnd() - 0.5) * hs * 0.035, y: a.y + (rnd() - 0.5) * hs * 0.035 }); }
      pts.forEach((q) => P.lineTo(q.x, q.y));
    } else P.bezierCurveTo(p.c1.x, p.c1.y, p.c2.x, p.c2.y, p.E2.x, p.E2.y);
    P.closePath();
    return P;
  };
  const hex = new Path2D(); p.corners.forEach((c, i) => (i ? hex.lineTo(c.x, c.y) : hex.moveTo(c.x, c.y))); hex.closePath();
  ctx.save(); ctx.clip(hex);
  const land = shape();
  let base;
  if (p.res === "wheat") base = mix(tile, [118, 78, 40], 0.7);
  else if (p.res === "sheep") base = mix(mix(tile, [255, 255, 255], 0.3), [170, 226, 100], 0.4);
  else if (p.res === "wood") base = mix(tile, [214, 198, 128], 0.75);
  else if (p.res === "brick") base = mix(tile, [238, 172, 120], 0.7);
  else base = mix(tile, [214, 208, 194], 0.72);
  if (night) base = mix(base, [20, 30, 40], 0.18);
  // a soft rim (blended edge), then the patch
  ctx.lineJoin = "round";
  ctx.strokeStyle = css(base, 0.35); ctx.lineWidth = hs * 0.07; ctx.stroke(land);
  ctx.strokeStyle = css(base, 0.5); ctx.lineWidth = hs * 0.035; ctx.stroke(land);
  ctx.fillStyle = css(base, 0.96); ctx.fill(land);
  if (paper) { ctx.strokeStyle = night ? "rgba(235,228,210,.55)" : "rgba(252,248,236,.9)"; ctx.lineWidth = Math.max(o.px * 1.2, hs * 0.018); ctx.stroke(land); }
  ctx.save(); ctx.clip(land);
  const dir = Math.atan2(p.D.y - p.N.y, p.D.x - p.N.x);
  if (p.res === "wheat") {
    // straight furrows along a hex side; rows of ripe gold among the tilled soil. A city: a second plot (the other side's half) in another
    // tone with its furrows along the other side, a thin path between
    const ripe = mix(tile, [250, 204, 70], 0.75), dark = mix(base, [60, 40, 20], 0.4), green = mix(tile, [150, 178, 80], 0.45);
    const furrows = (E, rows, tone) => {
      const ux = (E.x - p.N.x), uy = (E.y - p.N.y), ul = Math.hypot(ux, uy) || 1, nx = -uy / ul, ny = ux / ul;
      const sgn = (p.D.x - p.N.x) * nx + (p.D.y - p.N.y) * ny > 0 ? 1 : -1;
      for (let i = 0; i <= rows; i += 1) {
        const off = sgn * (i + 0.5) * hs * 0.075, x0 = p.N.x + nx * off - (ux / ul) * hs * 0.3, y0 = p.N.y + ny * off - (uy / ul) * hs * 0.3;
        const kind = (i + p.seed) % 3;
        ctx.strokeStyle = kind === 0 ? css(dark, 0.5) : kind === 1 ? css(ripe, night ? 0.75 : 0.95) : css(tone, night ? 0.6 : 0.8);
        ctx.lineWidth = kind === 0 ? hs * 0.022 : hs * 0.045;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + (ux / ul) * hs * 1.4, y0 + (uy / ul) * hs * 1.4); ctx.stroke();
      }
    };
    if (p.city) {
      const half = new Path2D(); half.moveTo(p.N.x + (p.N.x - p.D.x), p.N.y + (p.N.y - p.D.y)); half.lineTo(p.D.x + (p.D.x - p.N.x) * 2, p.D.y + (p.D.y - p.N.y) * 2); half.lineTo(p.E1.x + (p.E1.x - p.N.x), p.E1.y + (p.E1.y - p.N.y)); half.closePath();
      ctx.save(); ctx.clip(half); furrows(p.E1, 9, green); ctx.restore();
      ctx.save(); ctx.fillStyle = css(mix(base, [200, 150, 60], 0.25), 0.9); const rest = new Path2D(); rest.rect(p.N.x - hs * 2, p.N.y - hs * 2, hs * 4, hs * 4); rest.addPath(half); ctx.clip(rest, "evenodd"); ctx.fill(land); furrows(p.E2, 9, mix(tile, [196, 170, 70], 0.5)); ctx.restore();
      ctx.strokeStyle = css(mix(tile, [245, 232, 200], 0.6), 0.95); ctx.lineWidth = hs * 0.03;
      ctx.beginPath(); ctx.moveTo(p.N.x, p.N.y); ctx.lineTo(p.D.x + (p.D.x - p.N.x) * 0.4, p.D.y + (p.D.y - p.N.y) * 0.4); ctx.stroke();
    } else furrows(p.E1, 8, green);
  } else if (p.res === "brick" || p.res === "ore" || p.res === "wood") {
    // a clay terrace (steps), a gravel yard (grit), a clearing (grass tufts): texture inside the land
    const dk = mix(base, [70, 50, 30], 0.35), lt = mix(base, [255, 255, 255], 0.35);
    if (p.res === "brick") { [0.35, 0.6, 0.85].forEach((t) => { ctx.beginPath(); ctx.arc(p.N.x, p.N.y, t * hs * 0.6, dir - 1.6, dir + 1.6); ctx.strokeStyle = css(dk, 0.5); ctx.lineWidth = hs * 0.022; ctx.stroke(); ctx.beginPath(); ctx.arc(p.N.x, p.N.y, t * hs * 0.6 + hs * 0.025, dir - 1.6, dir + 1.6); ctx.strokeStyle = css(lt, 0.45); ctx.lineWidth = hs * 0.015; ctx.stroke(); }); }
    else { for (let i = 0; i < 40; i += 1) { const t = rnd(), q = bez(p.E1, p.c1, p.c2, p.E2, t), a2 = rnd() * 0.9 + 0.05, x = p.N.x + (q.x - p.N.x) * a2, y = p.N.y + (q.y - p.N.y) * a2; ctx.fillStyle = css(i % 2 ? dk : lt, p.res === "ore" ? 0.6 : 0.45); ctx.beginPath(); ctx.arc(x, y, hs * (p.res === "ore" ? 0.014 : 0.02), 0, TAU); ctx.fill(); } }
  } else if (p.res === "sheep") {
    // a mown meadow: light mowing stripes; a low hedge (A) or a few loose posts with a rail (B) along the inner curve only; sheep grazing
    ctx.strokeStyle = css(mix(base, [255, 255, 255], 0.3), 0.6); ctx.lineWidth = hs * 0.05;
    for (let i = 1; i <= 5; i += 2) { ctx.beginPath(); ctx.arc(p.N.x, p.N.y, (i / 6) * hs * 0.6, dir - 1.6, dir + 1.6); ctx.stroke(); }
  }
  ctx.restore();
  // things standing on the land (not clipped to the patch: they may stand over its edge)
  const hedge = mix(tile, [40, 84, 34], 0.6);
  if (p.res === "sheep") { // a low hedge along the inner curve only
    ctx.fillStyle = css(night ? mix(hedge, [10, 20, 30], 0.3) : hedge, 0.95);
    for (let i = 0; i <= 14; i += 1) { const q = bez(p.E1, p.c1, p.c2, p.E2, 0.06 + i * 0.063); ctx.beginPath(); ctx.arc(q.x, q.y, hs * (0.03 + 0.012 * ((i * 7 + p.seed) % 3)), 0, TAU); ctx.fill(); }
    const sx = p.spot.x, sy = p.spot.y, b = hs * 0.05;
    drawSheep1(ctx, sx, sy, b, 1, o.px, night);
    if (p.city) drawSheep1(ctx, sx + (p.other.x - sx) * 0.45, sy + (p.other.y - sy) * 0.45 + hs * 0.04, b * 0.95, -1, o.px, night);
  } else if (p.res === "wood") { // a clearing: stumps, the log pile in it
    const ink = night ? "#0E1418" : "#3A2C1E", lw = Math.max(o.px * 0.8, hs * 0.012), lr = hs * 0.04;
    ctx.lineWidth = lw; ctx.strokeStyle = ink;
    [[0.35, 0.2], [0.6, 0.55]].forEach(([a, t]) => { const q = { x: p.other.x + (p.D.x - p.other.x) * a, y: p.other.y + (p.D.y - p.other.y) * a }; ctx.beginPath(); ctx.ellipse(q.x, q.y + t * 0, lr * 0.8, lr * 0.55, 0, 0, TAU); ctx.fillStyle = night ? "#A88A5E" : "#D9BC8C"; ctx.fill(); ctx.stroke(); });
    [[-1, 0], [0, 0], [1, 0], [-0.5, -0.86], [0.5, -0.86], [0, -1.72]].forEach(([i, j]) => { const x = p.spot.x + i * lr * 2.02, y = p.spot.y + j * lr * 1.05; ctx.beginPath(); ctx.arc(x, y, lr, 0, TAU); ctx.fillStyle = night ? "#8E6B44" : "#B98A55"; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, lr * 0.45, 0, TAU); ctx.strokeStyle = "rgba(110,70,35,.6)"; ctx.stroke(); ctx.strokeStyle = ink; });
  } else if (p.res === "brick") { // a dug terrace of bare clay with the brick stack in it
    ctx.strokeStyle = css(mix(base, [90, 40, 20], 0.4), 0.6); ctx.lineWidth = hs * 0.02;
    ctx.beginPath(); ctx.moveTo(p.c1.x, p.c1.y); ctx.quadraticCurveTo(p.D.x, p.D.y, p.c2.x, p.c2.y); ctx.stroke();
    const bw = hs * 0.075, bh = hs * 0.042, ink = night ? "#0E1418" : "#3A2C1E";
    ctx.fillStyle = night ? "#B2603A" : "#D27248"; ctx.strokeStyle = ink; ctx.lineWidth = Math.max(o.px * 0.8, hs * 0.012);
    [[0, 3], [1, 2], [2, 1]].forEach(([row, n]) => { for (let i = 0; i < n; i += 1) { ctx.beginPath(); ctx.rect(p.spot.x - (n * bw) / 2 + i * bw, p.spot.y + bh - (row + 1) * bh, bw, bh); ctx.fill(); ctx.stroke(); } });
  } else if (p.res === "ore") { // a levelled gravel yard in front of the mine
    ctx.fillStyle = css(mix(base, [60, 60, 60], 0.35), 0.6);
    for (let i = 0; i < 14; i += 1) { const t = rnd(), q = bez(p.E1, p.c1, p.c2, p.E2, t), a = rnd() * 0.6 + 0.2; ctx.beginPath(); ctx.arc(p.N.x + (q.x - p.N.x) * a, p.N.y + (q.y - p.N.y) * a, hs * 0.012, 0, TAU); ctx.fill(); }
    const r2 = hs * 0.11, x = p.spot.x, y = p.spot.y, ink = night ? "#0E1418" : "#3A2C1E";
    ctx.lineWidth = Math.max(o.px * 0.8, hs * 0.012); ctx.strokeStyle = ink;
    ctx.beginPath(); ctx.moveTo(x - r2, y + r2 * 0.4); ctx.quadraticCurveTo(x - r2 * 0.75, y - r2 * 0.95, x, y - r2); ctx.quadraticCurveTo(x + r2 * 0.75, y - r2 * 0.95, x + r2, y + r2 * 0.4); ctx.closePath();
    ctx.fillStyle = night ? "#5D6670" : "#8C96A0"; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r2 * 0.42, y + r2 * 0.4); ctx.lineTo(x - r2 * 0.42, y - r2 * 0.1); ctx.arc(x, y - r2 * 0.1, r2 * 0.42, Math.PI, 0); ctx.lineTo(x + r2 * 0.42, y + r2 * 0.4); ctx.closePath();
    ctx.fillStyle = "#1E1A18"; ctx.fill(); ctx.strokeStyle = "#8A6038"; ctx.stroke();
  }
  ctx.restore();
}

function bez(A, B, C, D, t) { const u = 1 - t; return { x: u * u * u * A.x + 3 * u * u * t * B.x + 3 * u * t * t * C.x + t * t * t * D.x, y: u * u * u * A.y + 3 * u * u * t * B.y + 3 * u * t * t * C.y + t * t * t * D.y }; }
