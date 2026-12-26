// Analysis mode ("AI lens"): while a bot decides, its candidate moves and their scores are drawn on the
// real board (spots as soft glows with a score, roads as dashed lines, robber tiles with the expected
// damage), and a small panel splits the chosen move's score over the five bot dimensions with the top-3
// alternatives. Pause / Step / Resume hold the bots between decisions.
//
// The bots' decision code (src/game.js) only *reports* what it looked at: the candidate lists come from
// the same functions that pick the move (_aiSetupCandidates, _aiRobberCandidates, _aiPlan, ...), and
// everything here is read-only, so a game plays out the same with analysis on or off.
//
// The AI Lab (lab.html) uses the same explain functions + overlay on its own board (see _lab*).

import { AnalysisCore, LabCore, stepStripHtml, stepCardHtml, RESOURCES as R5 } from "./sim/index.js"; // (the game's half of both mixins: src/sim/bots/analysis.js)

export const AI_DIMS = [
  ["placement", "Placement"], ["expansion", "Expansion"], ["trading", "Trading"], ["devCards", "Dev Cards"], ["awareness", "Awareness"],
];
import { RES_EN as RES_LABEL } from "./resources.js";
import { isNL } from "./i18n.js";
const KEY = "colonist.aiAnalysis";
const MIN_KEY = "colonist.aiAnalysisMin";
const UNIT = "AI score — higher is better";

const fmt = (v) => (v == null || !Number.isFinite(v) ? "–" : (Math.round(v * 10) / 10).toFixed(1).replace("-0.0", "0.0"));
const sfmt = (v) => (!Number.isFinite(v) || Math.abs(v) < 0.05 ? "0" : `${v > 0 ? "+" : "−"}${fmt(Math.abs(v))}`);
const has = (h, c) => Object.entries(c).every(([r, n]) => (h[r] || 0) >= n);
const cardsText = (h) => R5.filter((r) => h[r] > 0).map((r) => `${h[r]} ${RES_LABEL[r]}`).join(" + ") || "nothing";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const IC = {
  pause: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor"/></svg>`,
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>`,
  step: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5.5v13l9-6.5z" fill="currentColor"/><rect x="16" y="5.5" width="3" height="13" rx="1.2" fill="currentColor"/></svg>`,
  chev: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14l5-5 5 5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

const AnalysisMixinUi = {
  // ── state + switches ────────────────────────────────────────────────────
  _initAnalysis() {
    let on = false, min = false;
    try { on = localStorage.getItem(KEY) === "on"; min = localStorage.getItem(MIN_KEY) === "1"; } catch (_) { /* private mode */ }
    this.analysis = { on, paused: false, budget: 0, parked: null, last: null, seq: 0, min, lab: null, capture: false };
    const t = document.querySelector("#aiAnalysisToggle");
    if (t) {
      t.checked = on;
      t.addEventListener("change", () => this.setAnalysis(t.checked));
    }
  },

  /** Settings › Game › Analysis mode (remembered). Off: bots never wait and nothing is drawn. */
  setAnalysis(on) {
    const a = this.analysis;
    a.on = !!on;
    try { localStorage.setItem(KEY, a.on ? "on" : "off"); } catch (_) { /* ignore */ }
    const t = document.querySelector("#aiAnalysisToggle");
    if (t) t.checked = a.on;
    if (!a.on) { a.paused = false; a.last = null; this._aiKick(); }
    this._renderAnalysis();
    this.requestBoardDraw?.();
  },

  _aiExplainPlan(player) {
    if (player.strategy?.policy === "rules") return this._rulesDecision(player, this._rulesCheck(player)); // v0.87 Simple
    const plan = this._aiPlan(player);
    const snap = this._aiPlanSnap(player, plan);
    return this._aiPlanDecision(player, snap, plan.goals[0] || null, "build");
  },

  /** v0.87 Step through (in game): move the board so what the step marks sits in the visible part above the
   *  step card (zooming in a little if needed); Close puts the view back. */
  _aiStepFrame() {
    if (this._b3d?.shown) { this._b3d.ana(); return; } // w111 the 3D board makes its own room above the card
    const a = this.analysis, sv = a?.stepView;
    const panel = document.getElementById("aiPanel");
    if (!sv || !this.geometry || !panel || !this.canvas) return;
    const whole = this._aiStepView(); if (whole) { if (!a.stepPrevView) a.stepPrevView = { ...this.view }; this._stopViewMotion?.(); Object.assign(this.view, whole); this._viewChanged?.(); return; }
    const d = this._analysisShown() || {};
    const g = this.geometry, pts = [];
    const nodeP = (id) => g.nodes[id] && pts.push({ x: g.nodes[id].x, y: g.nodes[id].y });
    const hexP = (id) => g.hexes[id] && pts.push({ x: g.hexes[id].center.x, y: g.hexes[id].center.y });
    const edgeP = (id) => { if (!g.edges[id]) return; const [p, q] = g.edges[id].nodes.map((i) => g.nodes[i]); pts.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }); };
    (d.badges || []).forEach((b) => { if (b.hex != null) hexP(b.hex); else if ((b.node ?? b.city) != null) nodeP(b.node ?? b.city); else if (b.edge != null) edgeP(b.edge); });
    if (!pts.length) { const f = d.focus || d.pick || {}; if (f.hex != null) hexP(f.hex); if ((f.node ?? f.city) != null) nodeP(f.node ?? f.city); if (f.edge != null) edgeP(f.edge); }
    if (!pts.length) [...(d.nodes || []), ...(d.cities || [])].slice(0, 8).forEach((n) => nodeP(n.id));
    if (!pts.length) (d.hexes || []).slice(0, 6).forEach((h) => hexP(h.id));
    if (!pts.length) return;
    const cr = this.canvas.getBoundingClientRect(), pr = panel.getBoundingClientRect();
    const { vp } = this._viewFrame();
    const top = vp.t + 8, bottom = Math.min(vp.t + vp.H, pr.top - cr.top) - 10, left = vp.l + 6, right = vp.l + vp.W - 6;
    if (bottom - top < 60) return;
    const M = 26;
    const scr = pts.map((p) => this.worldToScreen(p.x, p.y));
    if (scr.every((p) => p.x >= left + M && p.x <= right - M && p.y >= top + M && p.y <= bottom - M)) return;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const bw = Math.max(1, Math.max(...xs) - Math.min(...xs)), bh = Math.max(1, Math.max(...ys) - Math.min(...ys));
    const scale = clampN(Math.min(this.view.scale, (right - left - 2 * M) / bw, (bottom - top - 2 * M) / bh), this._minScale() * 0.7, this._maxScale());
    if (!a.stepPrevView) a.stepPrevView = { ...this.view };
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    Object.assign(this.view, { scale, offsetX: (left + right) / 2 - cx * scale, offsetY: (top + bottom) / 2 - cy * scale });
    this._viewChanged?.();
  },

  /** w111 Step through on a phone, on the drawn board: the whole map above the card, at one place for every step, as on the 3D board. Null: not now. */
  _aiStepView() {
    if (!this.app?.classList.contains("ana-step") || !this.geometry || this._b3d?.shown) return null; const low = this._aiStepTop(); if (low == null) return null;
    const { box, vp } = this._viewFrame(), top = 16, bottom = low - this.canvas.getBoundingClientRect().top - 12, bw = box.maxX - box.minX, bh = box.maxY - box.minY; if (bottom - top < 60) return null;
    const scale = clampN(Math.min(vp.W / bw, (bottom - top) / bh), this._minScale() * 0.5, this._maxScale());
    return { scale, offsetX: vp.l + vp.W / 2 - ((box.minX + box.maxX) / 2) * scale, offsetY: (top + bottom) / 2 - ((box.minY + box.maxY) / 2) * scale };
  },

  /** w111 The top of the step card at the tallest it can get, in px of the page: what is above it is for the board, the same for every step. */
  _aiStepTop() {
    const el = document.getElementById("aiPanel"), r = el?.getBoundingClientRect(), card = r?.height ? el.querySelector(".sx-card1") : null; if (!r?.height) return null;
    const tall = card ? r.height - card.offsetHeight + (parseFloat(getComputedStyle(card).maxHeight) || 0) : 0; return Math.floor(Math.min(r.top, r.bottom - tall)); // whole px: the camera is the same for every step
  },

  // ── board overlay (both renderers call this in world coordinates) ─────────
  _analysisShown() {
    const a = this.analysis;
    if (!a || !this.geometry) return null;
    if (a.lab) return a.lab;
    if (a.stepView && a.on) { const sv = a.stepView, st = sv.steps[sv.cur], row = sv.sel != null ? st?.rows?.[sv.sel] : null; return { kind: "step", pid: sv.pid, ...(st?.overlay || {}), ...(row?.focus ? { focus: row.focus } : {}) }; } // v0.87 Step through
    if (!a.on || !a.last || this.winner) return null;
    const cp = this.currentPlayer;
    // Your own turn (not watching bots play): your board stays clean
    if (!this.isRush() && cp?.isHuman && !this.autoplayInterval) return null;
    return a.last;
  },

  /** Art-space renderers (themes A/B/C) call this with their transform; it switches to world units. */
  drawAnalysisOverlayArt(ctx) {
    const d = this._analysisShown();
    if (!d) return;
    const g = this.geometry, u = g.hexSize / 100;
    ctx.save();
    ctx.scale(1 / u, 1 / u);
    ctx.translate(-g.centerX, -g.centerY);
    this.drawAnalysisOverlay(ctx, d);
    ctx.restore();
  },

  drawAnalysisOverlay(ctx, d = this._analysisShown()) {
    if (!d) return;
    const g = this.geometry;
    const px = 1 / (this.view.scale || 1); // world units per CSS pixel
    const hs = g.hexSize, font = getComputedStyle(document.body).fontFamily || "sans-serif";
    const color = this.players?.[d.pid]?.color || "#3C75C6";
    const norm = (list) => {
      const v = list.map((x) => x.s).filter(Number.isFinite);
      const lo = Math.min(...v), hi = Math.max(...v);
      return (s) => (!Number.isFinite(s) ? 0 : hi - lo < 1e-9 ? 1 : (s - lo) / (hi - lo));
    };
    const nl = isNL(), label = (x, y, text, strong = false) => {
      if (nl) text = text.replace(".", ",");
      ctx.font = `${strong ? 800 : 700} ${(strong ? 12 : 10.5) * px}px ${font}`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = 3.2 * px; ctx.strokeStyle = "rgba(20,32,44,.82)"; ctx.strokeText(text, x, y);
      ctx.fillStyle = "#fff"; ctx.fillText(text, x, y);
      return ctx.measureText(text).width;
    };
    const pills = new Map(); // v0.89: where each spot's score / letter sits (the reach ring goes around it)
    const pick = d.pick || {};
    // v0.87: two decimals (0.68 and 0.65 must not both read 0.7); whole numbers for pips
    // v0.87: 1 decimal on the board, 2 only when two of the numbered spots would read the same
    const dec = labelDecimals(d);
    const sval = (v) => (d.fmt === "int" ? String(Math.round(v)) : Math.abs(v) >= 10 ? fmt(v) : v.toFixed(dec));
    ctx.save();
    // robber tiles: a soft shade by score, the expected damage under the number token
    if (d.hexes?.length) {
      const t = norm(d.hexes);
      const top = new Set(d.hexes.filter((h) => Number.isFinite(h.s)).sort((a, b) => b.s - a.s).slice(0, 5).map((h) => h.id));
      d.hexes.forEach((h) => {
        const hex = g.hexes[h.id];
        const k = t(h.s);
        ctx.beginPath();
        hex.corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
        ctx.closePath();
        ctx.fillStyle = `rgba(28,24,40,${0.06 + 0.26 * k})`;
        ctx.fill();
        if (h.id === pick.hex) { ctx.lineWidth = 3 * px; ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.stroke(); }
        if (!d.noLabels && h.dmg != null && ((top.has(h.id) && h.dmg > 0.05) || h.id === pick.hex)) label(hex.center.x, hex.center.y + hs * 0.5, `−${fmt(h.dmg)}`, h.id === pick.hex);
      });
    }
    // road candidates: faint dashed lines, the chosen one brighter
    if (d.edges?.length) {
      const t = norm(d.edges);
      ctx.lineCap = "round";
      d.edges.forEach((e) => {
        const [a, b] = g.edges[e.id].nodes.map((n) => g.nodes[n]);
        const chosen = e.id === pick.edge;
        const k = chosen ? 1 : 0.25 + 0.5 * t(e.s);
        const sx = a.x + (b.x - a.x) * 0.2, sy = a.y + (b.y - a.y) * 0.2, ex = b.x - (b.x - a.x) * 0.2, ey = b.y - (b.y - a.y) * 0.2;
        ctx.setLineDash(chosen ? [] : [5 * px, 5 * px]);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey);
        ctx.strokeStyle = `rgba(20,32,44,${0.35 * k})`; ctx.lineWidth = (chosen ? 7 : 5) * px; ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${0.95 * k})`; ctx.lineWidth = (chosen ? 4 : 2.5) * px; ctx.stroke();
      });
      ctx.setLineDash([]);
    }
    // spots: soft glows in the bot's colour, sized by score; numbers on the best few
    const spots = [...(d.nodes || []).map((n) => ({ ...n, city: false })), ...(d.cities || []).map((n) => ({ ...n, city: true }))];
    if (spots.length) {
      const t = norm(spots);
      const ranked = spots.filter((s) => Number.isFinite(s.s)).sort((a, b) => b.s - a.s);
      const numbered = new Set(ranked.slice(0, 6).map((s) => s.id));
      spots.forEach((s) => {
        const n = g.nodes[s.id];
        const k = t(s.s);
        const r = hs * (0.12 + 0.12 * k);
        const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, r);
        grad.addColorStop(0, hexA(color, 0.2 + 0.45 * k));
        grad.addColorStop(1, hexA(color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
      });
      spots.forEach((s) => {
        const n = g.nodes[s.id];
        const chosen = s.city ? s.id === pick.city : s.id === pick.node;
        if (chosen) {
          ctx.beginPath(); ctx.arc(n.x, n.y, hs * 0.2, 0, Math.PI * 2);
          ctx.lineWidth = 4.5 * px; ctx.strokeStyle = "rgba(20,32,44,.35)"; ctx.stroke();
          ctx.lineWidth = 2.5 * px; ctx.strokeStyle = "#fff"; ctx.stroke();
        }
        if ((chosen || numbered.has(s.id)) && Number.isFinite(s.s) && d.kind !== "setupRoad" && !d.noLabels) {
          const y = n.y - (s.city ? hs * 0.3 : 0);
          const w = label(n.x, y, sval(s.s), chosen);
          if (!s.city) pills.set(s.id, { x: n.x, y, hw: w / 2 + 4 * px, hh: 8 * px });
        }
      });
    }
    // v0.89: the road route to a tapped spot (or the chosen far spot): dashed roads in the bot's colour,
    // numbered in build order (1 = the road it builds first)
    const route = d.route?.edges?.length ? d.route.edges.filter((id) => g.edges[id]) : [];
    if (route.length) {
      ctx.save();
      ctx.lineCap = "round";
      route.forEach((id) => {
        const [a, b] = g.edges[id].nodes.map((n) => g.nodes[n]);
        const sx = a.x + (b.x - a.x) * 0.14, sy = a.y + (b.y - a.y) * 0.14, ex = b.x - (b.x - a.x) * 0.14, ey = b.y - (b.y - a.y) * 0.14;
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey);
        ctx.strokeStyle = "rgba(20,32,44,.5)"; ctx.lineWidth = 8 * px; ctx.stroke();
        ctx.setLineDash([7 * px, 5 * px]);
        ctx.strokeStyle = color; ctx.lineWidth = 4.5 * px; ctx.stroke();
      });
      ctx.restore();
    }
    const routeBadges = () => {
      if (!route.length) return;
      ctx.save();
      const tn = g.nodes[d.route.node];
      route.forEach((id, i) => {
        // a little toward the road's start (away from the spot), so a number never hides under the spot's own badge
        let [a, b] = g.edges[id].nodes.map((n) => g.nodes[n]);
        if (tn && Math.hypot(a.x - tn.x, a.y - tn.y) < Math.hypot(b.x - tn.x, b.y - tn.y)) [a, b] = [b, a];
        const x = a.x + (b.x - a.x) * 0.34, y = a.y + (b.y - a.y) * 0.34, r = 8.5 * px;
        ctx.beginPath(); // a rounded square: a road number, not the round 1 / 2 winner marks
        if (ctx.roundRect) ctx.roundRect(x - r, y - r, 2 * r, 2 * r, 4 * px); else ctx.rect(x - r, y - r, 2 * r, 2 * r);
        ctx.fillStyle = "#fff"; ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 3 * px; ctx.fill(); ctx.shadowBlur = 0;
        ctx.lineWidth = 2 * px; ctx.strokeStyle = color; ctx.stroke();
        ctx.font = `800 ${11 * px}px ${font}`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#22302F";
        ctx.fillText(String(i + 1), x, y + 0.5 * px);
      });
      ctx.restore();
    };
    // v0.87 step through: lettered / numbered badges (A, B… candidates; 1, 2 winner and runner-up; pills
    // like "Town" or "2:1") at a node, city, edge or tile
    if (d.badges?.length) {
      const at = (b) => {
        if (b.hex != null && g.hexes[b.hex]) return { x: g.hexes[b.hex].center.x, y: g.hexes[b.hex].center.y - hs * 0.42 };
        const nid = b.node ?? b.city;
        if (nid != null && g.nodes[nid]) return { x: g.nodes[nid].x, y: g.nodes[nid].y - hs * (b.pill ? 0.36 : 0.32) };
        if (b.edge != null && g.edges[b.edge]) { const [a, c] = g.edges[b.edge].nodes.map((n) => g.nodes[n]); return { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }; }
        return null;
      };
      // w111: a badge stands at its own spot, or as close to it as it can without lying on a number or on another badge; one that had to step aside keeps a short line to its spot
      ctx.font = `800 ${11.5 * px}px ${font}`;
      const discs = g.hexes.filter((h) => h.number).map((h) => h.center), disc = Math.max(10 * px, hs * (this._b3d?.table && this._b3d.shown ? 0.42 : 0.36)), half = 9.8 * px, placed = [];
      d.badges.forEach((b) => {
        const home = at(b); if (!home) return;
        const w = Math.max(18 * px, ctx.measureText(b.text).width + 10 * px), nid = b.node ?? b.city, o = b.hex != null ? g.hexes[b.hex].center : nid != null ? g.nodes[nid] : b.edge != null ? home /* on a road: along it, off the numbers on both sides */ : null; if (!o) { placed.push({ b, p: { ...home }, home, w }); return; }
        const over = (p, q, r) => Math.max(0, r - Math.hypot(Math.max(0, Math.abs(p.x - q.x) - (w / 2 - half)), p.y - q.y)) / px; // how deep it lies on a round thing, in px
        const cost = (p) => Math.hypot(p.x - home.x, p.y - home.y) / px * 0.1 + discs.reduce((a, c) => a + over(p, c, disc + half), 0) * 2 + placed.reduce((a, q) => a + over(p, q.p, half + q.w / 2 + px), 0) * 3;
        let p = home, low = cost(home); if (low > 0) (b.edge != null && nid == null && b.hex == null ? [0, 0.15, 0.3, 0.45] : [0, 0.3, 0.45, 0.6, 0.75, 0.95]).forEach((r) => { for (let k = 0; k < (r ? 16 : 1); k += 1) { const q = { x: o.x + Math.sin((k * Math.PI) / 8) * r * hs, y: o.y - Math.cos((k * Math.PI) / 8) * r * hs }, c = cost(q); if (c < low - 1e-6) { low = c; p = q; } } });
        placed.push({ b, p: { x: p.x, y: p.y }, home, w });
      });
      if (this._b3d) this._b3d.anaMarks = placed.map(({ p, w }) => [p.x, p.y, w / 2]); // (tests)
      placed.forEach(({ b, p, home }) => {
        const nid0 = b.node ?? b.city;
        if (Math.hypot(p.x - home.x, p.y - home.y) > 3 * px && nid0 != null && g.nodes[nid0]) {
          const n = g.nodes[nid0];
          ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(p.x, p.y);
          ctx.lineWidth = 3 * px; ctx.strokeStyle = "rgba(20,32,44,.45)"; ctx.stroke();
          ctx.lineWidth = 1.5 * px; ctx.strokeStyle = b.tone === "alt" ? "#fff" : color; ctx.stroke();
          ctx.beginPath(); ctx.arc(n.x, n.y, 2.6 * px, 0, Math.PI * 2); ctx.fillStyle = b.tone === "alt" ? "#fff" : color; ctx.fill();
        }
      });
      placed.forEach(({ b, p, w }) => {
        ctx.font = `800 ${11.5 * px}px ${font}`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        const h = 18 * px;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(p.x - w / 2, p.y - h / 2, w, h, h / 2); else ctx.arc(p.x, p.y, h / 2, 0, Math.PI * 2);
        ctx.fillStyle = b.tone === "alt" ? "rgba(255,255,255,.96)" : b.tone === "dim" ? "rgba(40,48,56,.82)" : color;
        ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 4 * px; ctx.fill(); ctx.shadowBlur = 0;
        ctx.lineWidth = 1.6 * px; ctx.strokeStyle = b.tone === "alt" ? color : "rgba(255,255,255,.95)"; ctx.stroke();
        ctx.fillStyle = b.tone === "alt" ? "#22302F" : "#fff";
        ctx.fillText(b.text, p.x, p.y + 0.5 * px);
        const nid = b.node ?? b.city;
        if (nid != null && b.hex == null) pills.set(nid, { x: p.x, y: p.y, hw: w / 2 + 2.5 * px, hh: h / 2 + 2.5 * px });
      });
    }
    routeBadges();
    // v0.89 reach, a quiet extra layer: a thin ring around each spot's score (solid = on its roads, dashed =
    // 1 road, dotted = 2 or more), a faint × on free spots out of reach or blocked, and a small flag in a
    // rival's colour where that rival needs fewer roads
    if (d.reach) {
      ctx.save();
      ctx.lineCap = "round";
      (d.reach.out || []).forEach((id) => {
        const n = g.nodes[id];
        if (!n) return;
        const k = 3 * px;
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(n.x - k, n.y - k); ctx.lineTo(n.x + k, n.y + k); ctx.moveTo(n.x + k, n.y - k); ctx.lineTo(n.x - k, n.y + k);
        ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = 2.6 * px; ctx.stroke();
        ctx.strokeStyle = "rgba(20,32,44,.32)"; ctx.lineWidth = 1.2 * px; ctx.stroke();
      });
      // a capsule just outside the pill (or badge), so neighbouring spots don't collide
      const caps = (d.reach.spots || []).map((s) => ({ s, at: pills.get(s.id) })).filter((x) => x.at);
      caps.forEach(({ s, at }) => {
        const gap = 1.5 * px, hw = at.hw + gap, hh = at.hh + gap;
        const dash = s.d === 0 ? [] : s.d === 1 ? [4 * px, 2.6 * px] : [0.01 * px, 3 * px];
        ctx.setLineDash(dash);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(at.x - hw, at.y - hh, 2 * hw, 2 * hh, hh); else ctx.arc(at.x, at.y, hw, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(20,32,44,.4)"; ctx.lineWidth = (s.d >= 2 ? 2.8 : 2.4) * px; ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,.92)"; ctx.lineWidth = (s.d >= 2 ? 1.7 : 1.1) * px; ctx.stroke();
      });
      ctx.setLineDash([]);
      caps.forEach(({ s, at }) => {
        if (!s.rival) return;
        // a small flag in the rival's seat colour beside the capsule (v0.92: on the side away from the number
        // tokens, flying outward, so it never covers a token)
        const rc = this.players[s.rival.pid]?.color || "#888";
        const tok = (g.nodes[s.id]?.adjacentHexes || []).map((h) => g.hexes[h]?.center).filter(Boolean);
        const room = (x, y) => Math.min(Infinity, ...tok.map((c) => Math.hypot(c.x - x, c.y - y)));
        const side = room(at.x + at.hw + 8 * px, at.y) >= room(at.x - at.hw - 8 * px, at.y) ? 1 : -1;
        const fx = at.x + side * (at.hw + 3.5 * px), fy = at.y + 6 * px, dir = side;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 13 * px);
        ctx.lineCap = "round"; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 3 * px; ctx.stroke();
        ctx.strokeStyle = "#1E262B"; ctx.lineWidth = 1.5 * px; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx + dir * 0.8 * px, fy - 13 * px); ctx.lineTo(fx + dir * 10.5 * px, fy - 9.2 * px); ctx.lineTo(fx + dir * 0.8 * px, fy - 5.4 * px); ctx.closePath();
        ctx.lineJoin = "round"; ctx.lineWidth = 2.4 * px; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.stroke();
        ctx.fillStyle = rc; ctx.fill();
        ctx.lineWidth = 0.9 * px; ctx.strokeStyle = "rgba(20,32,44,.7)"; ctx.stroke();
      });
      ctx.restore();
    }
    if (d.route?.node != null && g.nodes[d.route.node] && !pills.has(d.route.node)) {
      const n = g.nodes[d.route.node];
      ctx.beginPath(); ctx.arc(n.x, n.y, hs * 0.2, 0, Math.PI * 2);
      ctx.lineWidth = 4.5 * px; ctx.strokeStyle = "rgba(20,32,44,.35)"; ctx.stroke();
      ctx.lineWidth = 2.5 * px; ctx.strokeStyle = color; ctx.stroke();
    }
    // v0.87 lab: the candidate tapped in the decision tree, a dashed ring in the bot's colour
    const f = d.focus;
    if (f) {
      ctx.save();
      ctx.setLineDash([4 * px, 3 * px]);
      ctx.lineCap = "round";
      const ring = (x, y, r) => {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.lineWidth = 6 * px; ctx.strokeStyle = "rgba(20,32,44,.45)"; ctx.stroke();
        ctx.lineWidth = 3.2 * px; ctx.strokeStyle = color; ctx.stroke();
      };
      if (f.hex != null && g.hexes[f.hex]) ring(g.hexes[f.hex].center.x, g.hexes[f.hex].center.y, hs * 0.62);
      const nid = f.node ?? f.city;
      if (nid != null && g.nodes[nid]) ring(g.nodes[nid].x, g.nodes[nid].y, hs * 0.3);
      if (f.edge != null && g.edges[f.edge]) {
        const [a, b] = g.edges[f.edge].nodes.map((n) => g.nodes[n]);
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(a.x + (b.x - a.x) * 0.2, a.y + (b.y - a.y) * 0.2); ctx.lineTo(b.x - (b.x - a.x) * 0.2, b.y - (b.y - a.y) * 0.2);
        ctx.lineWidth = 8 * px; ctx.strokeStyle = "rgba(20,32,44,.45)"; ctx.stroke();
        ctx.lineWidth = 4.5 * px; ctx.strokeStyle = color; ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  },

  _aiStepMode(on) { const c = this.app?.classList; if (!c || c.contains("ana-step") === on) return; c.toggle("ana-step", on); this._renderRushOffers?.(); }, // a trade offer waits as long as the card is there

  // ── panel ─────────────────────────────────────────────────────────────────
  _renderAnalysis() {
    const a = this.analysis;
    if (!a) return;
    let el = document.getElementById("aiPanel");
    const show = a.on && !a.lab && !this.onboardingHold && !!this.players?.length;
    if (!show) { if (el) el.hidden = true; this._aiStepMode(false); return; }
    if (!el) {
      el = document.createElement("section");
      el.id = "aiPanel";
      el.className = "ai-panel";
      el.setAttribute("aria-label", "Bot analysis");
      el.addEventListener("click", (e) => {
        const b = e.target.closest("[data-ai]");
        if (!b) return;
        const k = b.dataset.ai;
        if (k === "pause") this.aiPause();
        else if (k === "resume") this.aiResume();
        else if (k === "step") this.aiStep();
        else if (k === "steps" && a.last) { // v0.87: step through the shown decision (the bots wait meanwhile)
          const d = a.last;
          if (!a.paused) this.aiPause();
          a.stepView = { steps: d.steps?.length ? d.steps : this._aiGenericSteps(d), cur: 0, pid: d.pid, title: d.title };
          this._renderAnalysis(); this.requestBoardDraw?.(); requestAnimationFrame(() => this._aiStepFrame());
        } else if (k === "sprev" || k === "snext") {
          const sv = a.stepView; if (!sv) return;
          sv.cur = Math.max(0, Math.min(sv.steps.length - 1, sv.cur + (k === "snext" ? 1 : -1))); sv.sel = null;
          this._renderAnalysis(); this.requestBoardDraw?.(); requestAnimationFrame(() => this._aiStepFrame());
        } else if (k === "sclose") { a.stepView = null; this._aiStepUnframe(); this._renderAnalysis(); this.requestBoardDraw?.(); }
        else if (k === "sgo") { const sv = a.stepView; if (sv) { sv.cur = Number(b.dataset.step) || 0; sv.sel = null; this._renderAnalysis(); this.requestBoardDraw?.(); requestAnimationFrame(() => this._aiStepFrame()); } }
        else if (k === "srow") { const sv = a.stepView; if (sv) { const i = Number(b.dataset.row); sv.sel = sv.sel === i ? null : i; this._renderAnalysis(); this.requestBoardDraw?.(); } }
        else if (k === "min") {
          // v0.91: on your own turn the panel folds by itself; the chevron opens it for this turn only
          if (this._aiAutoMin()) { a.openTurn = this.turnSerial; this._renderAnalysis(); return; }
          if (a.openTurn === this.turnSerial && this._aiHumanTurn()) { a.openTurn = null; this._renderAnalysis(); return; }
          a.min = !a.min;
          try { localStorage.setItem(MIN_KEY, a.min ? "1" : "0"); } catch (_) { /* ignore */ }
          this._renderAnalysis();
        }
      });
      (document.getElementById("boardWrap") || document.body).appendChild(el);
    }
    el.hidden = false;
    const min = a.min || this._aiAutoMin(); // v0.91: folded on your turn (it showed the last bot's decision over a third of the board)
    el.classList.toggle("min", min);
    el.classList.toggle("stepping", !!a.stepView && !min); // v0.87: a short step card, the board stays visible
    this._aiStepMode(!!a.stepView && !min && !!this.isMobileLayout && innerHeight > innerWidth); // w111 a phone: the card lies over the hand and the buttons while you step through, the board gets their room
    el.classList.toggle("held", this._aiHeld());
    const d = a.last;
    const p = d ? this.players[d.pid] : null;
    const held = this._aiHeld() || !!a.parked;
    const ctl = `<span class="aip-ctl">${a.paused
      ? `<button type="button" data-ai="resume" class="on" aria-label="Resume bots" title="Resume">${IC.play}</button>`
      : `<button type="button" data-ai="pause" aria-label="Pause bots" title="Pause">${IC.pause}</button>`}
      <button type="button" data-ai="step" aria-label="Step: next decision" title="Step (next decision)">${IC.step}</button></span>`;
    const who = p ? `<i class="aip-dot" style="background:${p.color}"></i><b class="aip-t"><span class="aip-n">${esc(p.name)}</span> · <span>${esc(d.title)}</span></b>` : `<b class="aip-t">${a.paused ? "Paused" : "Waiting for a bot move…"}</b>`;
    const score = d && d.score != null ? `<span class="aip-sc" title="${UNIT}">${fmt(d.score)}</span>` : "";
    const head = `<div class="aip-head">${who}${score}${ctl}<button type="button" class="aip-min" data-ai="min" aria-expanded="${!min}" aria-label="${min ? "Show details" : "Hide details"}">${IC.chev}</button></div>`;
    let body = "";
    if (a.stepView && !min) {
      const sv = a.stepView;
      body += `<div class="aip-steps"><div class="aip-shead"><button type="button" class="aip-sarrow" data-ai="sprev" aria-label="Previous step"${sv.cur ? "" : " disabled"}>‹</button>${stepStripHtml(sv.steps, sv.cur).replace(/data-step="/g, 'data-ai="sgo" data-step="')}<button type="button" class="aip-sarrow" data-ai="snext" aria-label="Next step"${sv.cur < sv.steps.length - 1 ? "" : " disabled"}>›</button><button type="button" data-ai="sclose" class="aip-slink">Close</button></div>${stepCardHtml(sv.steps, sv.cur, sv.sel ?? null).replace(/data-row="/g, 'data-ai="srow" data-row="')}</div>`;
    } else if (d && !min && d.rules) {
      // v0.87 Simple bot: its rulebook as a checklist, the rule that fired lit
      body += `<ol class="aip-rules">${d.rules.map((r) => `<li class="${r.ok ? "fired" : "no"}"><b>${r.n}</b> ${esc(r.title)} <span>${r.ok ? "✓" : "✗"} ${esc(r.why)}</span></li>`).join("")}</ol>`;
    } else if (d && !min) {
      const vals = AI_DIMS.map(([k]) => d.dims?.[k] || 0);
      const max = Math.max(0.5, ...vals.map(Math.abs));
      body += `<div class="aip-bars" title="${UNIT}">${AI_DIMS.map(([k, l], i) => {
        const v = vals[i];
        const w = Math.round((Math.abs(v) / max) * 100);
        return `<span class="aip-d${Math.abs(v) < 0.05 ? " zero" : ""}"><span class="aip-l">${l}</span><span class="aip-bar${v < 0 ? " neg" : ""}"><i style="width:${w}%;background:${v < 0 ? "" : p.color}"></i></span><span class="aip-v">${Math.abs(v) < 0.05 ? "–" : fmt(v)}</span></span>`;
      }).join("")}</div>`;
      if (d.offers?.length) {
        body += `<div class="aip-offers">${d.offers.slice(0, 3).map((o) => {
          const ans = o.skip ? `<em class="mute">not closer</em>` : o.answers.length ? o.answers.map((x) => `<em class="${x.ok ? "ok" : x.ok === false ? "no" : "mute"}" title="${esc(x.why || "")}">${esc(this.players[x.pid].name)} ${x.ok ? "✓" : x.ok === false ? "✗" : "?"}</em>`).join("") : `<em class="mute">no taker</em>`;
          return `<div class="aip-offer"><span>${esc(cardsText(o.give))} → ${esc(cardsText(o.get))}</span><span class="aip-gv" title="Value to its plan (${UNIT}): cards given / cards received">${sfmt(-o.given)} / ${sfmt(o.received)}</span>${ans}</div>`;
        }).join("")}</div>`;
      }
      if (d.masterLine) body += `<p class="aip-master">${d.masterLine}</p>`; // v0.90 Master: the verdict in one line
      if (d.note) body += `<p class="aip-note">${esc(d.note)}</p>`;
      if (d.alts?.length) body += `<div class="aip-alts" title="Next best options (${UNIT})">${d.alts.map((x) => `<span><b>${fmt(x.score)}</b> ${esc(x.label)}</span>`).join("")}</div>`;
    }
    if (d && !min && !a.stepView) body += `<button type="button" class="aip-slink aip-sgo" data-ai="steps">Step through this decision ›</button>`;
    const html = head + body;
    if (el._html !== html) {
      el.innerHTML = html; el._html = html;
      // the step strip scrolls sideways on narrow phones: keep the current step in view
      const strip = el.querySelector(".aip-shead .sx-strip"), cur = strip?.querySelector(".cur");
      if (strip && cur) { // v0.92: scroll by whole steps (never a half-cut step at the left), the current one fully in view
        const bs = [...strip.querySelectorAll("button")], c = bs.indexOf(cur), left = (b) => b.offsetLeft - bs[0].offsetLeft;
        let k = 0;
        while (k < c && left(cur) + cur.offsetWidth - left(bs[k]) > strip.clientWidth) k++;
        strip.scrollLeft = strip.scrollWidth > strip.clientWidth + 1 ? left(bs[k]) : 0;
      }
    }
    // Phones: the hand fan overlaps the bottom of the board, so the panel sits just above it
    // (v0.83: and above a docked trade offer: on phones the offer card used to cover the bars and Pause / Step)
    const wrap = el.parentElement?.getBoundingClientRect(), hand = document.getElementById("handArea")?.getBoundingClientRect();
    // (v0.86: only when the hand lies over the board: on landscape phones it has its own column)
    let lift = wrap && hand && hand.height > 0 && hand.top < wrap.bottom && hand.bottom > wrap.top + 40 && hand.left < wrap.right - 1 && hand.right > wrap.left + 1 ? Math.max(0, wrap.bottom - hand.top) : 0;
    if (wrap) document.querySelectorAll(".rush-offers .rush-offer").forEach((c) => {
      const r = c.getBoundingClientRect();
      if (r.height > 0 && r.top < wrap.bottom && r.bottom > wrap.top + 40) lift = Math.max(lift, wrap.bottom - r.top + 4);
    });
    el.style.bottom = `${Math.round(lift + 6)}px`;
    el.dataset.held = held ? "1" : "0";
  },
};
/** The page's AnalysisMixin: the package's AnalysisCore (src/sim) plus this file's screen part (property descriptors, so getters stay getters). */
export const AnalysisMixin = Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(AnalysisCore), ...Object.getOwnPropertyDescriptors(AnalysisMixinUi) });

/** v0.87: 1 decimal on the board, 2 only when two of the numbered spots would read the same (v0.89: shared
 *  with the lab's spot list, so a row reads exactly like its pill). */
export function labelDecimals(d) {
  const shown = [...(d?.nodes || []), ...(d?.cities || [])].map((x) => x.s).filter(Number.isFinite).sort((a, b) => b - a).slice(0, 6).map((v) => v.toFixed(1));
  return new Set(shown).size < shown.length ? 2 : 1;
}

/** "#rrggbb" + alpha → rgba() */
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function hexA(c, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c || "");
  if (!m) return `rgba(60,117,198,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ── AI Lab engine (lab.html hosts the game in iframes: index.html?lab=view shows the board, ?lab=sim
// plays headless games). In lab mode nothing is saved (index.html makes storage writes no-ops there). ──
const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const LabMixinUi = {

  /** A fresh board (random / balanced, optional seed), no pieces. */
  _labNewBoard(o = {}) {
    const orig = Math.random;
    if (o.seed != null && o.seed !== "") Math.random = mulberry32(Number(o.seed) || 0);
    try {
      this.settings = this._labSettings(o);
      this.onboardingHold = true;
      this.resetGame();
    } finally { Math.random = orig; }
    this._labAfterLoad();
    return true;
  },

  /** Every seat places its two start settlements + roads the way an Intermediate bot would (snake order). */
  _labAutoSetup() {
    const order = this.players.map((p) => p.id);
    const H = this.constructor.labHelpers;
    [...order, ...order.slice().reverse()].forEach((pid, i) => {
      const p = this.players[pid];
      const keep = p.strategy;
      p.strategy = keep || { ...H.AI_PRESETS.intermediate };
      const nodeId = this.getBestInitialSettlementNode(p);
      if (nodeId != null && this.placeSettlement(p, nodeId, true)) {
        if (this.sea) {
          const pc = this.sea.aiSetupPiece(p, nodeId);
          if (pc?.type === "ship") this.sea.placeShip(p, pc.id, { free: true, setupNode: nodeId });
          else if (pc) this.placeRoad(p, pc.id, { free: true, setupNode: nodeId });
        } else {
          const roadId = this.getBestRoadFromNode(p, nodeId);
          if (roadId != null) this.placeRoad(p, roadId, { free: true, setupNode: nodeId });
        }
        if (i >= order.length) this.geometry.nodes[nodeId].adjacentHexes.forEach((h) => { const r = this.geometry.hexes[h].resource; if (R5.includes(r)) this.takeFromBank(p, r, 1); });
      }
      p.strategy = keep;
    });
    this.placementAnims = [];
    this.recomputeScores();
    this.render();
  },

  /** The game in progress (the saved game of this browser), read-only. */
  _labLoadGame() {
    const ok = this.loadFromStorage();
    this._cancelPendingWork();
    this.onboardingHold = true;
    this.uiPaused = true;
    if (!ok) return false;
    this._labAfterLoad(true);
    return true;
  },

  _labAfterLoad(keepPhase = false) {
    if (!keepPhase || this.setupPhase) { this.setupPhase = false; this.setupAction = null; this.phase = "main"; }
    this.pendingAction = null;
    this.confirmBuild = null;
    this.analysis.lab = null;
    this.placementAnims = [];
    this.recomputeScores();
    this.fitView?.();
    this.render();
  },

  _labInfo() {
    return {
      players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, vp: p.victoryPoints, strategy: p.strategy })),
      sea: !!this.sea, big: !!this.bigBoard, turn: this.turn,
    };
  },

  /** Lab tool tap at client coordinates: place / remove a piece or move the robber. */
  _labTap(clientX, clientY, tool, pid) {
    const pt = this.getCanvasPoint({ clientX, clientY });
    const w = this.screenToWorld(pt.x, pt.y);
    const g = this.geometry, P = this.players[pid];
    if (!P) return false;
    const freeSpot = (id) => g.nodes[id].structure == null && !g.nodes[id].neighbors.some((n) => g.nodes[n].structure != null);
    if (tool === "settlement") {
      const id = this.findNodeAt(w.x, w.y, freeSpot);
      if (id == null) return false;
      Object.assign(g.nodes[id], { owner: pid, structure: "settlement" });
      P.settlements.add(id);
    } else if (tool === "city") {
      const id = this.findNodeAt(w.x, w.y, (n) => g.nodes[n].structure === "settlement");
      if (id == null) return false;
      const node = g.nodes[id];
      this.players[node.owner].settlements.delete(id);
      Object.assign(node, { owner: pid, structure: "city" });
      P.cities.add(id);
    } else if (tool === "road") {
      const id = this.findEdgeAt(w.x, w.y, (e) => g.edges[e].owner == null && !(this.sea && this.sea.edgeKind?.(e) === "sea"));
      if (id == null) return false;
      g.edges[id].owner = pid;
      P.roads.add(id);
    } else if (tool === "robber") {
      const hex = this.findHexAt(w.x, w.y);
      if (hex == null || g.hexes[hex.id ?? hex]?.resource === "sea") return false;
      this.robberHexId = hex.id ?? hex;
    } else if (tool === "erase") {
      const nid = this.findNodeAt(w.x, w.y, (n) => g.nodes[n].structure != null);
      if (nid != null) {
        const node = g.nodes[nid];
        const owner = this.players[node.owner];
        if (node.structure === "city") { owner.cities.delete(nid); owner.settlements.add(nid); node.structure = "settlement"; }
        else { owner.settlements.delete(nid); node.structure = null; node.owner = null; }
      } else {
        const eid = this.findEdgeAt(w.x, w.y, (e) => g.edges[e].owner != null);
        if (eid == null) return false;
        this.players[g.edges[eid].owner].roads.delete(eid);
        g.edges[eid].owner = null;
      }
    } else return false;
    this.placementAnims = [];
    this.recomputeScores();
    this.render();
    return true;
  },

  /** Give a seat a hand (Next build heatmap depends on it). */
  _labSetHand(pid, hand) {
    const P = this.players[pid];
    R5.forEach((r) => { const want = Math.max(0, Math.min(hand[r] || 0, this.bank[r] + P.resources[r])); this.bank[r] += P.resources[r] - want; P.resources[r] = want; });
    this.render();
  },

  /** The bot in seat `pid` with `strategy` explains `mode` ("setup" | "build" | "robber"); drawn as a heatmap. */
  _labExplain(mode, pid, strategy) {
    const P = this.players[pid];
    if (!P) return null;
    P.strategy = { ...strategy };
    let d = null;
    try {
      if (mode === "setup") d = this._aiExplainSetup(P);
      else if (mode === "robber") d = this._aiExplainRobber(P);
      else d = this._aiExplainPlan(P);
    } catch (e) { console.warn("lab explain failed", e); d = null; }
    // v0.89: Next build gets reach as an extra layer (rings, ×, rival flags; the list rows' roads and turns)
    let reach = null;
    if (d && mode === "build" && d.kind === "plan") {
      try { reach = this._aiReachInfo(P, this._aiPlan(P)); } catch (e) { console.warn("reach failed", e); reach = null; }
      if (reach) d.reach = reach;
    }
    this.analysis.lab = d || { kind: "none", pid, nodes: [] };
    this.analysis.labBase = null;
    this.requestBoardDraw();
    const tree = this._aiTree(mode, P); // v0.87: the same decision as a tree (src/ai-tree.js)
    const spots = reach ? reach.spots.map((s) => ({ ...s, label: this._spotLabel(s.id), text: this._reachText(s), rivalText: this._rivalText(s), rivalColor: s.rival ? this.players[s.rival.pid].color : null })) : null;
    return d && { title: d.title, score: d.score, fmt: d.fmt || null, dims: d.dims, alts: d.alts, note: d.note, rules: d.rules || null, count: (d.nodes?.length || 0) + (d.hexes?.length || 0) + (d.edges?.length || 0), tree,
      spots, dec: labelDecimals(d), planNode: d.pick?.node ?? null };
  },

  /** v0.89: show the full road route to one spot of the Next build layer (null clears). Display only. */
  _labRoute(nodeId, pid) {
    const a = this.analysis, d = a.lab?.kind === "step" ? a.labBase : a.lab; // Step by step: the heatmap underneath keeps it
    if (!d) return null;
    if (nodeId == null) { d.route = null; this.requestBoardDraw(); return null; }
    const P = this.players[pid ?? d.pid];
    const edges = P ? this._aiReachPath(P, nodeId) : null;
    d.route = edges ? { node: nodeId, edges } : null;
    this.requestBoardDraw();
    return d.route;
  },

  /** v0.89: the reach spot nearest a tap on the board (client coordinates), or null. */
  _labHitSpot(clientX, clientY) {
    const d = this.analysis.lab;
    const ids = new Set((d?.reach?.spots || []).map((s) => s.id));
    if (!ids.size) return null;
    const pt = this.getCanvasPoint({ clientX, clientY });
    const w = this.screenToWorld(pt.x, pt.y);
    const id = this.findNodeAt(w.x, w.y, (n) => ids.has(n));
    return id == null ? null : id;
  },

  /** v0.87: the board for one step of "Step through" (null: back to the heatmap of the last explain). */
  _labOverlay(o, pid) {
    if (!o) { this.analysis.lab = this.analysis.labBase || this.analysis.lab; this.requestBoardDraw(); return; }
    if (!this.analysis.labBase || this.analysis.lab?.kind !== "step") this.analysis.labBase = this.analysis.lab;
    this.analysis.lab = { kind: "step", pid, ...o };
    this.requestBoardDraw();
  },

  /** v0.87: ring one candidate the decision tree points at ({ node | city | edge | hex }, null clears). */
  _labFocus(focus) {
    if (!this.analysis.lab) return;
    this.analysis.lab.focus = focus || null;
    this.requestBoardDraw();
  },

  // ── watching quick games: the view board mirrors the sim iframe's game ──
  /** Show `src` (the sim game) on this board. `fresh`: a new game (full restore); otherwise only the
   *  pieces, robber and scores are copied, so the renderer animates what was built this turn. */
  _labWatch(src, fresh = false) {
    if (!src?.geometry) return false;
    this.onboardingHold = true;
    this.uiPaused = true;
    const same = !fresh && !src.sea && !this.sea && this.geometry && this._labWatchGen === src.gameGen && this.geometry.hexes.length === src.geometry.hexes.length;
    if (!same) {
      this.loadFromStorage(src.serializeState());
      this._labWatchGen = src.gameGen;
      this._labAfterLoad(true);
      this.analysis.lab = null;
      return true;
    }
    const g = this.geometry, sg = src.geometry;
    g.nodes.forEach((n, i) => { n.owner = sg.nodes[i].owner; n.structure = sg.nodes[i].structure; });
    g.edges.forEach((e, i) => { e.owner = sg.edges[i].owner; });
    this.robberHexId = src.robberHexId;
    src.players.forEach((sp, i) => {
      const p = this.players[i];
      if (!p) return;
      p.settlements = new Set(sp.settlements); p.cities = new Set(sp.cities); p.roads = new Set(sp.roads);
      p.resources = { ...sp.resources }; p.devCards = { ...sp.devCards };
      ["victoryPoints", "publicVictoryPoints", "devVictoryPoints", "knightsPlayed", "longestRoadLength"].forEach((k) => { p[k] = sp[k]; });
    });
    this.bank = { ...src.bank };
    this.longestRoadHolder = src.longestRoadHolder;
    this.largestArmyHolder = src.largestArmyHolder;
    this.turn = src.turn;
    this.lastRoll = src.lastRoll;
    this.analysis.lab = null;
    this.render();
    return true;
  },

  // ── lab-137 watching a lab game full screen: index.html?lab=watch is the normal game screen as a spectator. The lab
  //    page hands it the game's position every turn (_watchShow); nothing is played or saved here, no hand, no menu. ──
  _watchBoot() {
    this.home?.close();
    this.onboarding?.close();
    this._cancelPendingWork();
    this.onboardingHold = true; // no bot moves of its own
    this._spectate = true;
  },
  /** Show a lab game's position (serializeState(), every seat a bot, the bots' names already in it). */
  _watchShow(state) {
    this.onboardingHold = true;
    this.loadFromStorage(state);
    this.players.forEach((p) => { p.isHuman = false; });
    this._cancelPendingWork();
    this.onboardingHold = true;
    this.uiPaused = false;
    this.render();
    return true;
  },

  /** Seat summary of the sim game for the lab's caption. */
  _labSimInfo() {
    return { turn: this.turn, winner: this.winner ? this.winner.id : null,
      players: this.players.map((p) => ({ id: p.id, vp: p.victoryPoints, color: p.color })) };
  },

};
/** The page's LabMixin: the package's LabCore (src/sim) plus this file's screen part (property descriptors, so getters stay getters). */
export const LabMixin = Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(LabCore), ...Object.getOwnPropertyDescriptors(LabMixinUi) });
