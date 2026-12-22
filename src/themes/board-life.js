// w80 "Levend bord" / Living board: small, purely cosmetic life on the board. It reads the game state, never writes it, and uses its own
// random numbers (never Math.random: the game swaps Math.random for seeded streams in places), so rules, bots, RNG and the golden games are untouched.
//  * one overlay canvas (#boardLife) right above #board, pointer-events none, drawn by ONE requestAnimationFrame loop at <= 30 fps; the static
//    board is never redrawn for it. The loop stops when the page is hidden, the setting is off or motion is reduced, and idles (a 250 ms poll,
//    nothing drawn) while the board is covered (Home, Settings, a sheet), a pinch / pan runs, or cards / dice fly over the board.
//  * life: wagons in the player's colour along that player's own roads (building to building; they turn at corners, fade at the ends, turn back
//    from the robber's tile), boats on the sea round the island between harbours (more near a harbour a player owns, the sail in that colour; on
//    Seafarers also along ship routes, steering clear of the pirate), chimney smoke (a city more; none while the robber blocks the tile), warm
//    lamplight at dusk / night, sheep on pastures and birds circling over forests (both flee the robber and a 7).
//  * reactions to the game's events (the "life" bus subscriber in game.js): a new road gets a wagon driving onto it, a new town a puff, a roll a
//    burst of work on the producing tiles' patches (a wagon leaves a producing town, sheep hop on wool), a harbour trade a boat, a player trade a
//    wagon between the two, Longest road / Largest army a few sparkles.
//  * worked patches (static): on each tile next to a town, a small field / mine / clay pit / lumber camp / pen in the tile's corner toward the town
//    (larger for a city). They are drawn into the main board canvas under the roads and pieces (drawPatches*), so they cost nothing per frame;
//    they grow in when the town is placed and grey out under the robber.
//  * never over a number token, a harbour pill, the robber / pirate: after each tier the overlay erases those areas (destination-out); boats,
//    birds and sheep are also erased over buildings and ships.
import { motionReduced } from "./manager.js";
import { harbourBadges, harbourScale } from "./art-util.js";

const KEY = "colonist.boardLife";
export function boardLifePref() { try { return localStorage.getItem(KEY) !== "off"; } catch (_) { return true; } }
export function setBoardLifePref(on) { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (_) { /* private mode */ } }
/** The animations run: the setting is on and motion is not reduced. (The static patches only need the setting.) */
export const boardLifeOn = () => boardLifePref() && !motionReduced();

const FRAME_MS = 33; // <= 30 fps
const TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const RES_TINT = { wood: "#5E8F3A", brick: "#C0643A", sheep: "#F4F1E6", wheat: "#E9C04A", ore: "#9AA6B4", gold: "#F2C14E" };

export class BoardLife {
  constructor(game) {
    this.g = game;
    this.cv = null; this.ctx = null;
    this.raf = 0; this.timer = 0; this.last = 0;
    this.R = mulberry((performance.now() * 1000) | 0);
    this.model = null; this.sig = ""; this.sigAt = 0;
    this.wagons = []; this.boats = []; this.puffs = []; this.birds = []; this.sheep = []; this.sparks = [];
    this.nextPuff = new Map(); this.nextWagon = new Map(); this.nextBoat = 0; this.nextFlock = 0;
    this.grow = new Map(); // node id -> grow start (patches)
    this.scatterUntil = 0; this.lastProduce = 0;
    this.pauseWhy = ""; this.pauseAt = 0; this.cleared = true;
    this.stats = { frames: 0, drawMs: 0, maxMs: 0, running: false, paused: "", reactions: {} };
    this._vis = () => this.sync();
    document.addEventListener("visibilitychange", this._vis);
    this.sync();
  }

  get on() { return boardLifeOn(); }
  get hs() { return this.g.geometry?.hexSize || 40; }

  // ── the loop ─────────────────────────────────────────────────────────────
  /** (Re)start or stop after a change of setting, motion preference or page visibility. */
  sync() {
    if (!this.on || document.hidden) { this.stop(); return; }
    if (!this.raf && !this.timer) { this.stats.running = true; this.last = 0; this.raf = requestAnimationFrame((t) => this.tick(t)); }
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.raf = 0; this.timer = 0; this.stats.running = false;
    this.wagons = []; this.boats = []; this.puffs = []; this.birds = []; this.sparks = []; this.sheep = [];
    this.clear();
  }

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

  /** "" = draw; otherwise why the loop idles. DOM checks are cached for 300 ms. */
  pauseReason(now) {
    const g = this.g;
    if (!g.geometry || !g.players?.length || !g.canvas) return "no game";
    if (g.viewMoving) return "view";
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

  // ── the model: networks, coast, exclusions (rebuilt when the board changes) ──
  signature() {
    const g = this.g, G = g.geometry;
    return [G.hexes.length, G.hexSize.toFixed(2), G.centerX.toFixed(1), g.theme?.id, g.isMobileLayout, g.robberHexId, g.sea?.pirateHexId ?? "", g._hScale || "",
      G.edges.map((e) => (e.owner == null ? "." : e.owner + (e.ship ? "s" : ""))).join(""), G.nodes.map((n) => (n.structure ? n.structure[0] + n.owner : ".")).join(""),
      (g.ports || []).map((p) => p.edgeId).join(","), g.fog ? G.hexes.map((h) => h.resource[0]).join("") : ""].join("|");
  }

  refreshModel(now, force = false) {
    if (!force && this.model && now - this.sigAt < 300) return;
    this.sigAt = now;
    const s = this.signature();
    if (s === this.sig && this.model) return;
    const prev = this.model;
    this.sig = s;
    this.model = this.buildModel();
    if (prev && prev.geo !== this.model.geo) { this.wagons = []; this.boats = []; this.birds = []; this.sheep = []; this.puffs = []; this.sparks = []; }
    else if (prev) this.afterChange(prev);
  }

  buildModel() {
    const g = this.g, G = g.geometry, hs = G.hexSize, R = g.boardRenderer, u = hs / 100;
    const isLand = (h) => h && h.resource !== "sea" && h.resource !== "fog" && !h.lake;
    const robber = g.robberHexId, pirate = g.sea?.pirateHexId;
    const blocked = new Set(); // edges on the robber's tile
    G.edges.forEach((e) => { if (e.hexIds.includes(robber)) blocked.add(e.id); });
    const roadAdj = new Map(), shipAdj = new Map(); // seat -> Map(node -> [{e, o}])
    const add = (M, seat, a, e, o) => { if (!M.has(seat)) M.set(seat, new Map()); const m = M.get(seat); if (!m.has(a)) m.set(a, []); m.get(a).push({ e, o }); };
    G.edges.forEach((e) => {
      if (e.owner == null) return;
      const [a, b] = e.nodes, M = e.ship ? shipAdj : roadAdj;
      add(M, e.owner, a, e.id, b); add(M, e.owner, b, e.id, a);
    });
    const blds = G.nodes.filter((n) => n.structure);
    // the coast: an edge with exactly one land hex and open (non-fog) water or nothing on its other side
    const coastAdj = new Map(), normal = new Map(), nodeN = new Map();
    G.edges.forEach((e) => {
      const hx = e.hexIds.map((id) => G.hexes[id]);
      const land = hx.filter(isLand);
      if (land.length !== 1) return;
      if (hx.some((h) => h.resource === "fog" || h.lake)) return;
      const [a, b] = e.nodes, A = G.nodes[a], B = G.nodes[b], mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
      let nx = mx - land[0].center.x, ny = my - land[0].center.y; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      if (pirate != null && G.hexes[pirate] && Math.hypot(mx + nx * hs * 0.4 - G.hexes[pirate].center.x, my + ny * hs * 0.4 - G.hexes[pirate].center.y) < hs * 1.05) return; // clear of the pirate
      normal.set(e.id, { x: nx, y: ny, mx, my });
      [[a, b], [b, a]].forEach(([p, q]) => { if (!coastAdj.has(p)) coastAdj.set(p, []); coastAdj.get(p).push({ e: e.id, o: q }); const v = nodeN.get(p) || { x: 0, y: 0 }; v.x += nx; v.y += ny; nodeN.set(p, v); });
    });
    nodeN.forEach((v) => { const l = Math.hypot(v.x, v.y) || 1; v.x /= l; v.y /= l; });
    const ports = (g.ports || []).filter((p) => normal.has(p.edgeId));
    // exclusions (world units)
    const hard = new Path2D(), soft = new Path2D();
    const circ = (P, x, y, r) => { P.moveTo(x + r, y); P.arc(x, y, r, 0, TAU); };
    const tokR = R ? ((R.theme.tokenStyle?.r || 27) * R.tokenScale + 5) * u : hs * 0.45, tokDy = R ? (R.theme.tokenDy || 0) * u : 0;
    const tokens = [];
    G.hexes.forEach((h) => {
      if (h.number && h.resource !== "fog") { tokens.push({ x: h.center.x, y: h.center.y + tokDy, r: tokR }); circ(hard, h.center.x, h.center.y + tokDy, tokR); }
      if (h.resource === "fog") { const r = hs * 0.95; circ(hard, h.center.x, h.center.y, r); }
    });
    const robPos = (id) => { const c = G.hexes[id].center; if (!R) return { x: c.x, y: c.y }; const p = R.robberPos(id); return { x: G.centerX + p.x * u, y: G.centerY + p.y * u }; };
    if (robber != null && G.hexes[robber]) { const p = robPos(robber); circ(hard, p.x, p.y, hs * 0.44); circ(hard, G.hexes[robber].center.x, G.hexes[robber].center.y, hs * 0.4); }
    if (pirate != null && G.hexes[pirate]) circ(hard, G.hexes[pirate].center.x, G.hexes[pirate].center.y, hs * 0.6);
    const pills = [];
    try {
      harbourBadges(g, harbourScale(g)).forEach((q) => {
        [q, q.ship].forEach((b) => { if (!b) return; const x = G.centerX + (b.x - b.w / 2 - 4) * u, y = G.centerY + (b.y - b.h / 2 - 4) * u, w = (b.w + 8) * u, h = (b.h + 8) * u; hard.rect(x, y, w, h); pills.push({ x, y, w, h }); });
      });
    } catch (_) { /* no harbours */ }
    blds.forEach((n) => { circ(soft, n.x, n.y - hs * 0.14, hs * 0.36); });
    G.edges.forEach((e) => { if (e.owner != null && e.ship) { const A = G.nodes[e.nodes[0]], B = G.nodes[e.nodes[1]]; circ(soft, (A.x + B.x) / 2, (A.y + B.y) / 2, hs * 0.3); } });
    const forests = G.hexes.filter((h) => h.resource === "wood" && h.id !== robber);
    const pastures = G.hexes.filter((h) => h.resource === "sheep");
    return { geo: G, hs, roadAdj, shipAdj, blds, blocked, coastAdj, normal, nodeN, ports, hard, soft, tokens, pills, forests, pastures, robber, pirate, tokR, tokDy };
  }

  /** The board changed under the life: wagons turn back from a road the robber now blocks, boats from the pirate, birds / sheep flee. */
  afterChange(prev) {
    const M = this.model;
    if (M.robber !== prev.robber) {
      this.wagons.forEach((w) => { if (w.kind !== "ship" && w.edges.slice(w.seg()).some((e) => M.blocked.has(e))) this.turnBack(w); });
      this.flee(M.robber);
    }
    if (M.pirate !== prev.pirate) this.boats.forEach((b) => { if (b.edges.slice(b.seg()).some((e) => e != null && !M.normal.has(e))) this.turnBack(b); });
    // a piece taken back (Undo) or a road gone: drop the wagons on it
    this.wagons = this.wagons.filter((w) => w.kind === "trade" || w.edges.every((e) => this.g.geometry.edges[e]?.owner === w.seat));
  }

  // ── paths ──
  /** A path object along points; `edges[i]` = the board edge of segment i. */
  path(pts, edges, o) {
    const cum = [0];
    for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const p = { pts, edges, cum, L: cum[cum.length - 1], d: 0, ...o };
    p.seg = () => { let i = 0; while (i < p.cum.length - 2 && p.cum[i + 1] < p.d) i += 1; return i; };
    return p;
  }

  at(p, d) {
    const { pts, cum } = p;
    let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i += 1;
    const a = pts[i], b = pts[i + 1], sl = cum[i + 1] - cum[i] || 1, t = clamp01((d - cum[i]) / sl);
    let ang = Math.atan2(b.y - a.y, b.x - a.x);
    const c = this.hs * 0.1;
    if (i < pts.length - 2 && cum[i + 1] - d < c) { // round the corner
      const n = pts[i + 2], a2 = Math.atan2(n.y - b.y, n.x - b.x);
      let da = a2 - ang; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
      ang += da * 0.5 * (1 - (cum[i + 1] - d) / c);
    } else if (i > 0 && d - cum[i] < c) {
      const q = pts[i - 1], a0 = Math.atan2(a.y - q.y, a.x - q.x);
      let da = ang - a0; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
      ang -= da * 0.5 * (1 - (d - cum[i]) / c);
    }
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang };
  }

  turnBack(p) {
    const i = p.seg(), here = this.at(p, p.d);
    const pts = [{ x: here.x, y: here.y }], edges = [];
    for (let k = i; k >= 0; k -= 1) { pts.push(p.pts[k]); edges.push(p.edges[k]); }
    if (pts.length < 2) { p.d = p.L; return; }
    const q = this.path(pts, edges, { kind: p.kind, seat: p.seat, v: p.v * 1.2, sail: p.sail, back: true });
    Object.assign(p, q);
  }

  /** A random walk over `adj` (Map node -> [{e, o}]) from `start`, never back over an edge, `blocked` edges avoided. */
  walk(adj, start, maxE, stop, blocked, first = null) {
    const nodes = [start], edges = [], used = new Set();
    let at = start;
    while (edges.length < maxE) {
      let opts = (adj.get(at) || []).filter((x) => !used.has(x.e) && !(blocked && blocked.has(x.e)));
      if (first != null && !edges.length) opts = opts.filter((x) => x.e === first);
      if (!opts.length) break;
      const x = opts[Math.floor(this.R() * opts.length)];
      used.add(x.e); edges.push(x.e); nodes.push(x.o); at = x.o;
      if (stop(at, edges.length)) break;
    }
    return { nodes, edges };
  }

  /** Points along nodes, trimmed by a0 at the start and a1 at the end. */
  trimmed(nodes, a0, a1, off = null) {
    const G = this.g.geometry;
    const pts = nodes.map((n) => { const N = G.nodes[n]; const o = off ? off(n) : null; return o ? { x: N.x + o.x, y: N.y + o.y } : { x: N.x, y: N.y }; });
    const cut = (A, B, d) => { const l = Math.hypot(B.x - A.x, B.y - A.y) || 1, t = Math.min(0.45, d / l); return { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t }; };
    if (pts.length >= 2) { pts[0] = cut(pts[0], pts[1], a0); const n = pts.length; pts[n - 1] = cut(pts[n - 1], pts[n - 2], a1); }
    return pts;
  }

  spawnWagon(seat, from = null, firstEdge = null, kind = "road") {
    const M = this.model, G = this.g.geometry, hs = this.hs;
    const adj = (kind === "ship" ? M.shipAdj : M.roadAdj).get(seat);
    if (!adj) return null;
    const starts = from != null ? [from] : M.blds.filter((n) => n.owner === seat && adj.has(n.id)).map((n) => n.id);
    if (!starts.length) return null;
    const s = starts[Math.floor(this.R() * starts.length)];
    const w = this.walk(adj, s, 4 + Math.floor(this.R() * 5), (n) => !!G.nodes[n].structure, kind === "ship" ? null : M.blocked, firstEdge);
    if (!w.edges.length) return null;
    const endB = !!G.nodes[w.nodes[w.nodes.length - 1]].structure;
    let off = null;
    if (kind === "ship") { const side = this.R() < 0.5 ? 1 : -1; off = (n) => { const v = M.nodeN.get(n); return v ? { x: v.x * hs * 0.3 * side, y: v.y * hs * 0.3 * side } : null; }; }
    const pts = this.trimmed(w.nodes, G.nodes[s].structure ? hs * 0.3 : hs * 0.12, endB ? hs * 0.3 : hs * 0.14, off);
    const p = this.path(pts, w.edges, { kind, seat, v: hs * (kind === "ship" ? 0.3 : 0.42 + this.R() * 0.16) });
    if (p.L < hs * 0.35) return null;
    this.wagons.push(p);
    return p;
  }

  spawnBoat(port = null, seat = null) {
    const M = this.model, G = this.g.geometry, hs = this.hs;
    if (!M.normal.size) return null;
    let e0 = port ? port.edgeId : null;
    if (e0 == null) { const ps = M.ports.length ? M.ports : [...M.normal.keys()].map((e) => ({ edgeId: e })); e0 = ps[Math.floor(this.R() * ps.length)].edgeId; }
    if (!M.normal.has(e0)) return null;
    const E = G.edges[e0], dir = this.R() < 0.5 ? 0 : 1, a = E.nodes[dir], portEdges = new Set(M.ports.map((p) => p.edgeId));
    const w = this.walk(M.coastAdj, a, 5 + Math.floor(this.R() * 7), (n, k) => k >= 3 && (M.coastAdj.get(n) || []).some((x) => portEdges.has(x.e)), null);
    const off = hs * 0.5, n0 = M.normal.get(e0);
    const pts = [{ x: n0.mx + n0.x * off, y: n0.my + n0.y * off }];
    w.nodes.forEach((n) => { const N = G.nodes[n], v = M.nodeN.get(n) || { x: 0, y: 0 }; pts.push({ x: N.x + v.x * off * 1.05, y: N.y + v.y * off * 1.05 }); });
    const last = w.nodes[w.nodes.length - 1], pe = (M.coastAdj.get(last) || []).find((x) => portEdges.has(x.e) && x.e !== w.edges[w.edges.length - 1]);
    const edges = [e0, ...w.edges];
    if (pe) { const n1 = M.normal.get(pe.e); pts.push({ x: n1.mx + n1.x * off, y: n1.my + n1.y * off }); edges.push(pe.e); }
    if (pts.length < 3) return null;
    const owner = seat ?? this.portOwner(e0);
    const p = this.path(pts, edges, { kind: "boat", seat: owner, v: hs * (0.26 + this.R() * 0.1), phase: this.R() * TAU });
    this.boats.push(p);
    return p;
  }

  portOwner(edgeId) {
    const port = (this.g.ports || []).find((p) => p.edgeId === edgeId), G = this.g.geometry;
    const ns = port?.nodes || G.edges[edgeId]?.nodes || [];
    const n = ns.map((id) => G.nodes[id]).find((x) => x?.structure);
    return n ? n.owner : null;
  }

  pc(seat) {
    const g = this.g, p = g.players?.[seat];
    if (!p) return { base: "#888", line: "#1b2228", light: "#bbb" };
    const c = g.boardRenderer ? g.boardRenderer.pc(p) : null;
    return c && c.base ? c : { base: p.color || "#888", line: "#1b2228", light: p.color || "#bbb" };
  }

  night() { const R = this.g.boardRenderer; return !!(R && R.night) || ["night", "dusk"].includes(document.documentElement.dataset.palette) && (this.g.theme?.chrome || this.g.theme?.id) === "A"; }

  // ── simulation ──
  step(now, dt) {
    const M = this.model, G = this.g.geometry, hs = this.hs, R = this.R;
    // wagons: a few per player, more as the network grows
    const seats = new Set(M.blds.map((n) => n.owner));
    seats.forEach((seat) => {
      const roads = M.roadAdj.get(seat); if (!roads) return;
      const nRoads = G.edges.filter((e) => e.owner === seat && !e.ship).length;
      const want = Math.min(3, 1 + Math.floor(nRoads / 5)), have = this.wagons.filter((w) => w.seat === seat && w.kind === "road").length;
      const due = this.nextWagon.get(seat) ?? now + 600 + R() * 2500;
      if (!this.nextWagon.has(seat)) this.nextWagon.set(seat, due);
      if (have < want && now >= due) { this.spawnWagon(seat); this.nextWagon.set(seat, now + 1500 + R() * 4000); }
      if (M.shipAdj.has(seat) && !this.wagons.some((w) => w.seat === seat && w.kind === "ship") && R() < dt * 0.15) this.spawnWagon(seat, null, null, "ship");
    });
    // boats
    const owned = M.ports.filter((p) => this.portOwner(p.edgeId) != null).length;
    const wantB = Math.min(5, Math.min(3, 1 + Math.floor(M.ports.length / 4)) + Math.min(2, owned));
    if (this.boats.length < wantB && now >= this.nextBoat) {
      const own = M.ports.filter((p) => this.portOwner(p.edgeId) != null);
      this.spawnBoat(own.length && R() < 0.6 ? own[Math.floor(R() * own.length)] : null);
      this.nextBoat = now + 2500 + R() * 4500;
    }
    [...this.wagons, ...this.boats].forEach((p) => { p.d += p.v * dt * (now < this.scatterUntil ? 1.3 : 1); });
    this.wagons = this.wagons.filter((p) => p.d < p.L);
    this.boats = this.boats.filter((p) => p.d < p.L);
    // smoke (none while the robber blocks the town's tile)
    M.blds.forEach((n) => {
      if (n.adjacentHexes.includes(M.robber)) return;
      const due = this.nextPuff.get(n.id);
      if (due == null) { this.nextPuff.set(n.id, now + R() * 3000); return; }
      if (now < due) return;
      const city = n.structure === "city";
      this.nextPuff.set(n.id, now + (city ? 1300 + R() * 1300 : 2600 + R() * 2200));
      this.addPuff(n, city);
    });
    this.puffs = this.puffs.filter((p) => now - p.t0 < p.life);
    // birds: up to two flocks circling forests
    if (this.birds.length < 2 && M.forests.length && now >= this.nextFlock && now >= this.scatterUntil) {
      const h = M.forests[Math.floor(R() * M.forests.length)];
      const n = 2 + Math.floor(R() * 2), a0 = R() * TAU, dir = R() < 0.5 ? 1 : -1;
      this.birds.push({ hex: h.id, cx: h.center.x, cy: h.center.y, r: hs * 0.62, a0, dir, t0: now, life: 5200 + R() * 2000, n, flee: null });
      this.nextFlock = now + 2500 + R() * 4000;
    }
    this.birds = this.birds.filter((b) => now - b.t0 < b.life);
    // sheep: two on each pasture (not under fog), placed once
    if (!this.sheep.length && M.pastures.length) M.pastures.forEach((h) => [0, 1].forEach((k) => {
      const a = (Math.PI / 3) * (Math.floor(R() * 6)) + Math.PI / 6 + k * Math.PI * 0.9;
      this.sheep.push({ hex: h.id, a, r: hs * (0.6 + R() * 0.06), hopT: 0, fleeT: 0, next: now + 2000 + R() * 6000, dx: 0 });
    }));
    this.sheep.forEach((s) => {
      if (now >= s.next) { s.hopT = now; s.dx = (R() - 0.5) * 0.25; s.next = now + 3000 + R() * 7000; }
      if (s.hopT && now - s.hopT > 600) { s.a += s.dx; s.hopT = 0; }
    });
    this.sparks = this.sparks.filter((s) => now - s.t0 < s.life);
  }

  addPuff(n, city, big = 1) {
    const hs = this.hs, k = this.g.boardRenderer ? this.g.boardRenderer.pieceScale * 1.15 : 1.3, u = hs / 100;
    const cx = city ? (this.R() < 0.5 ? 4 : -16) : 9, cy = city ? -34 : -24;
    this.puffs.push({ x: n.x + cx * k * u, y: n.y + (cy - 3) * k * u, t0: performance.now(), life: 2300 * big, s: big, dx: (0.06 + this.R() * 0.05) * hs });
  }

  flee(hexId) {
    const now = performance.now();
    this.birds.forEach((b) => { if (b.hex === hexId && !b.flee) b.flee = now; });
    this.sheep.forEach((s) => { if (s.hex === hexId) s.fleeT = now; });
  }

  // ── reactions to the game's events ──
  onEvent(e) {
    if (!this.on || document.hidden || !this.g.geometry || !e) return;
    const now = performance.now();
    this.refreshModel(now, true);
    const M = this.model, G = this.g.geometry, hs = this.hs;
    const count = (k) => { this.stats.reactions[k] = (this.stats.reactions[k] || 0) + 1; };
    switch (e.type) {
      case "built": {
        if (e.piece === "road") {
          // the new road's first wagon: from the nearest own town to and over the new road
          const E = G.edges[e.at]; if (!E) break;
          const adj = M.roadAdj.get(e.seat); if (!adj) break;
          const route = this.routeTo(adj, e.seat, E);
          if (route) {
            const endB = !!G.nodes[route.nodes[route.nodes.length - 1]].structure;
            const pts = this.trimmed(route.nodes, hs * 0.3, endB ? hs * 0.3 : hs * 0.14);
            this.wagons.push(this.path(pts, route.edges, { kind: "road", seat: e.seat, v: hs * 0.55, fresh: true }));
            count("road");
          }
        } else if (e.piece === "settlement" || e.piece === "city") {
          const n = G.nodes[e.at]; if (!n) break;
          this.grow.set(n.id, now);
          this.g.boardRenderer?.anims.push({ kind: "patchGrow", start: now, dur: 900 });
          if (!this.g.boardRenderer) this._legacyGrow(now);
          for (let i = 0; i < 6; i += 1) this.sparks.push({ x: n.x, y: n.y - hs * 0.15, a: (i / 6) * TAU + this.R() * 0.4, t0: now, life: 900, col: "#FFF6D8", kind: "ring" });
          this.addPuff(n, e.piece === "city", 1.3);
          count("town");
        } else if (e.piece === "ship") { this.spawnWagon(e.seat, null, null, "ship"); count("ship"); }
        break;
      }
      case "rolled": {
        if (e.total === 7) { this.scatterUntil = now + 2200; this.birds.forEach((b) => { if (!b.flee) b.flee = now; }); this.sheep.forEach((s) => { s.fleeT = now; }); count("seven"); break; }
        if (now - this.lastProduce < 1200) break;
        this.lastProduce = now;
        const total = e.total;
        setTimeout(() => this.produce(total), e.rush ? 1100 : 700);
        count("roll");
        break;
      }
      case "robberMoved": this.flee(e.hex); count("robber"); break;
      case "bankTraded": {
        if (e.rate > 3) break;
        const give = typeof e.give === "string" ? e.give : Object.keys(e.give || {})[0];
        const ports = (this.g.ports || []).filter((p) => (e.rate === 2 ? p.type === give : p.type === "any") && this.portOwner(p.edgeId) === e.seat);
        if (ports.length) { this.spawnBoat(ports[0], e.seat); count("harbour"); }
        break;
      }
      case "traded": {
        if (e.partner == null) break;
        const w = this.tradeWagon(e.seat, e.partner);
        if (w) count("trade");
        break;
      }
      case "award": {
        if (e.seat == null) break;
        M.blds.filter((n) => n.owner === e.seat).forEach((n, i) => { for (let k = 0; k < 4; k += 1) this.sparks.push({ x: n.x, y: n.y - hs * 0.2, a: (k / 4) * TAU + i, t0: now + i * 120, life: 1100, col: "#FFD96B", kind: "ring" }); });
        count("award");
        break;
      }
      default:
    }
  }

  _legacyGrow(now) { // Classic: the legacy canvas redraws on its own ~30 fps loop when dirty
    const g = this.g, end = now + 950;
    const kick = () => { g._classicDirty = true; if (performance.now() < end) setTimeout(kick, 40); };
    kick();
  }

  /** BFS over `adj` from any own town to edge E; returns nodes/edges ending across E. */
  routeTo(adj, seat, E) {
    const G = this.g.geometry, M = this.model;
    const towns = M.blds.filter((n) => n.owner === seat).map((n) => n.id);
    const prev = new Map(), q = [];
    towns.forEach((t) => { if (adj.has(t)) { prev.set(t, null); q.push(t); } });
    while (q.length) {
      const a = q.shift();
      if (E.nodes.includes(a)) {
        const b = E.nodes[0] === a ? E.nodes[1] : E.nodes[0];
        const nodes = [a], edges = [];
        let c = a; while (prev.get(c)) { const p = prev.get(c); nodes.unshift(p.n); edges.unshift(p.e); c = p.n; }
        nodes.push(b); edges.push(E.id);
        if (edges.length > 6) { const k = edges.length - 6; return { nodes: nodes.slice(k), edges: edges.slice(k) }; }
        return { nodes, edges };
      }
      (adj.get(a) || []).forEach((x) => { if (x.e !== E.id && !prev.has(x.o) && !(G.nodes[x.o].structure && G.nodes[x.o].owner !== seat)) { prev.set(x.o, { n: a, e: x.e }); q.push(x.o); } });
    }
    return null;
  }

  /** A player trade: a wagon from a town of `a` to the nearest town of `b`, over roads of the two (if the two networks touch, <= 8 roads). */
  tradeWagon(a, b) {
    const G = this.g.geometry, M = this.model, hs = this.hs;
    const adj = new Map();
    G.edges.forEach((e) => { if (e.ship || (e.owner !== a && e.owner !== b)) return; const [x, y] = e.nodes; [[x, y], [y, x]].forEach(([p, o]) => { if (!adj.has(p)) adj.set(p, []); adj.get(p).push({ e: e.id, o }); }); });
    const goal = new Set(M.blds.filter((n) => n.owner === b).map((n) => n.id));
    const prev = new Map(), q = [];
    M.blds.filter((n) => n.owner === a).forEach((n) => { prev.set(n.id, null); q.push(n.id); });
    while (q.length) {
      const c = q.shift();
      if (goal.has(c)) {
        const nodes = [c], edges = []; let k = c; while (prev.get(k)) { const p = prev.get(k); nodes.unshift(p.n); edges.unshift(p.e); k = p.n; }
        if (!edges.length || edges.length > 8) return null;
        const w = this.path(this.trimmed(nodes, hs * 0.3, hs * 0.3), edges, { kind: "trade", seat: a, partner: b, v: hs * 0.6 });
        this.wagons.push(w); return w;
      }
      (adj.get(c) || []).forEach((x) => { if (!prev.has(x.o)) { prev.set(x.o, { n: c, e: x.e }); q.push(x.o); } });
    }
    return null;
  }

  /** A roll paid out: the producing tiles' patches work, a wagon leaves a producing town (one per player, at most 3), sheep hop on wool. */
  produce(total) {
    if (!this.on || !this.model) return;
    const M = this.model, G = this.g.geometry, now = performance.now();
    const hexes = G.hexes.filter((h) => h.number === total && h.id !== M.robber && h.resource !== "fog");
    const left = new Set();
    hexes.forEach((h) => {
      M.blds.filter((n) => n.adjacentHexes.includes(h.id)).forEach((n) => {
        const P = this.patchAt(n, h); if (P) for (let k = 0; k < 4; k += 1) this.sparks.push({ x: P.x, y: P.y, a: this.R() * TAU, t0: now + k * 140, life: 1300, col: RES_TINT[h.resource] || "#FFF", kind: "work" });
        if (!left.has(n.owner) && left.size < 3 && this.spawnWagon(n.owner, n.id)) left.add(n.owner);
      });
      if (h.resource === "sheep") this.sheep.forEach((s) => { if (s.hex === h.id) { s.hopT = now; s.dx = (this.R() - 0.5) * 0.3; } });
    });
  }

  // ── drawing ──
  frame(now, dt) {
    const g = this.g;
    this.refreshModel(now);
    this.step(now, dt);
    const d = this.ensureCanvas(), ctx = this.ctx, v = g.view, M = this.model, hs = this.hs;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    this.cleared = false;
    const sc = v.scale * d;
    ctx.setTransform(sc, 0, 0, sc, v.offsetX * d, v.offsetY * d);
    const px = 1 / v.scale; // world units per css px
    const night = this.night();
    // tier 1: boats, birds, sheep (erased over buildings, ships, tokens, pills, robber)
    this.boats.forEach((b) => this.drawBoat(ctx, b, now, px, night));
    this.wagons.forEach((w) => { if (w.kind === "ship") this.drawBoat(ctx, w, now, px, night); });
    this.drawSheep(ctx, now, px, night);
    this.drawBirds(ctx, now, px, night);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000"; ctx.fill(M.soft); ctx.fill(M.hard);
    ctx.globalCompositeOperation = "source-over";
    // tier 2: wagons, smoke, lamplight, sparks (erased over tokens, pills, robber)
    if (night) this.drawLamps(ctx, now);
    this.wagons.forEach((w) => { if (w.kind !== "ship") this.drawWagon(ctx, w, px); });
    this.drawPuffs(ctx, now, px, night);
    this.drawSparks(ctx, now, px);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fill(M.hard);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  fade(p) { const f = this.hs * 0.22; return clamp01(p.d / f) * clamp01((p.L - p.d) / f); }

  drawWagon(ctx, w, px) {
    const p = this.at(w, w.d), a = this.fade(w);
    if (a <= 0) return;
    const c = this.pc(w.seat), b = Math.max(this.hs * 0.085, 3.4 * px);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y); ctx.rotate(p.ang);
    // wheels, the cover (cream with a band in the player's colour), the horse ahead
    ctx.fillStyle = "#2A2420";
    ctx.fillRect(-0.8 * b, -0.72 * b, 0.42 * b, 1.44 * b); ctx.fillRect(0.4 * b, -0.72 * b, 0.42 * b, 1.44 * b);
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-b, -0.55 * b, 2 * b, 1.1 * b, 0.45 * b) : ctx.rect(-b, -0.55 * b, 2 * b, 1.1 * b);
    ctx.fillStyle = "#F6EEDC"; ctx.fill();
    ctx.lineWidth = Math.max(0.7 * px, b * 0.16); ctx.strokeStyle = c.line || "#1b2228"; ctx.stroke();
    ctx.fillStyle = c.base; ctx.fillRect(-0.3 * b, -0.55 * b, 0.6 * b, 1.1 * b);
    ctx.beginPath(); ctx.ellipse(1.55 * b, 0, 0.42 * b, 0.26 * b, 0, 0, TAU); ctx.fillStyle = "#6B4A33"; ctx.fill();
    ctx.restore();
  }

  drawBoat(ctx, bt, now, px, night) {
    const p = this.at(bt, bt.d), a = this.fade(bt);
    if (a <= 0) return;
    const b = Math.max(this.hs * 0.1, 4 * px), flip = Math.cos(p.ang) < 0 ? -1 : 1, bob = Math.sin(now / 420 + (bt.phase || 0)) * b * 0.08;
    const sail = bt.seat != null ? this.pc(bt.seat).base : night ? "#E8E2D2" : "#FCF8EE";
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y + bob);
    // wake
    ctx.strokeStyle = night ? "rgba(210,225,235,.45)" : "rgba(255,255,255,.7)"; ctx.lineWidth = Math.max(0.8 * px, b * 0.12); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-flip * 1.2 * b, 0.42 * b); ctx.lineTo(-flip * 2.3 * b, 0.5 * b); ctx.moveTo(-flip * 1.1 * b, 0.6 * b); ctx.lineTo(-flip * 1.9 * b, 0.75 * b); ctx.stroke();
    ctx.scale(flip, 1);
    ctx.beginPath(); ctx.moveTo(-1.1 * b, 0.05 * b); ctx.lineTo(1.15 * b, 0.05 * b); ctx.quadraticCurveTo(0.9 * b, 0.62 * b, 0.4 * b, 0.62 * b); ctx.lineTo(-0.7 * b, 0.62 * b); ctx.closePath();
    ctx.fillStyle = "#6E4B30"; ctx.fill(); ctx.lineWidth = Math.max(0.6 * px, b * 0.12); ctx.strokeStyle = "#2A1C12"; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.05 * b, 0.05 * b); ctx.lineTo(0.05 * b, -1.35 * b); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.15 * b, -1.3 * b); ctx.lineTo(0.15 * b, -0.08 * b); ctx.lineTo(0.95 * b, -0.08 * b); ctx.closePath();
    ctx.fillStyle = sail; ctx.fill(); ctx.strokeStyle = "rgba(30,30,30,.55)"; ctx.stroke();
    ctx.restore();
  }

  drawSheep(ctx, now, px, night) {
    const G = this.g.geometry, hs = this.hs, M = this.model;
    const b = Math.max(hs * 0.05, 2.2 * px);
    this.sheep.forEach((s, i) => {
      const h = G.hexes[s.hex]; if (!h) return;
      let alpha = 1, r = s.r, hop = 0;
      const fleeing = h.id === M.robber || (s.fleeT && now - s.fleeT < 2200);
      if (fleeing) { const t = clamp01((now - s.fleeT) / 900); r = s.r + hs * 0.18 * t; hop = Math.abs(Math.sin(t * Math.PI * 3)) * b * 0.9; if (h.id === M.robber) alpha = 1 - t; }
      if (s.hopT) hop = Math.sin(clamp01((now - s.hopT) / 600) * Math.PI) * b * 1.1;
      const a = s.a + (s.hopT ? s.dx * clamp01((now - s.hopT) / 600) : 0);
      const x = h.center.x + Math.cos(a) * r, y = h.center.y + Math.sin(a) * r * 0.9 - hop;
      if (alpha <= 0) return;
      ctx.globalAlpha = alpha;
      const f = i % 2 ? 1 : -1;
      ctx.beginPath(); ctx.ellipse(x, y, b * 1.25, b * 0.85, 0, 0, TAU); ctx.fillStyle = night ? "#E4E2DA" : "#FFFDF6"; ctx.fill();
      ctx.lineWidth = Math.max(0.6 * px, b * 0.22); ctx.strokeStyle = "rgba(40,40,40,.7)"; ctx.stroke();
      ctx.beginPath(); ctx.arc(x + f * b * 1.2, y - b * 0.2, b * 0.48, 0, TAU); ctx.fillStyle = "#2E2A26"; ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  drawBirds(ctx, now, px, night) {
    const hs = this.hs;
    ctx.strokeStyle = night ? "#DCE6EE" : "#2B2F33"; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1.1 * px, hs * 0.018);
    const w = Math.max(hs * 0.07, 3.2 * px);
    this.birds.forEach((b) => {
      const t = (now - b.t0) / b.life;
      const ft = b.flee ? clamp01((now - b.flee) / 1200) : 0;
      ctx.globalAlpha = Math.min(clamp01(t / 0.12), clamp01((1 - t) / 0.15)) * (1 - ft) * 0.9;
      if (ctx.globalAlpha <= 0) return;
      for (let i = 0; i < b.n; i += 1) {
        const a = b.a0 + b.dir * (t * 2.4 + i * 0.22), r = b.r * (1 + ft * 1.2) + (i % 2) * hs * 0.06;
        const x = b.cx + Math.cos(a) * r, y = b.cy + Math.sin(a) * r * 0.75 - ft * hs * 0.5;
        const fl = 0.25 + 0.35 * Math.sin(now / 110 + i * 1.7);
        ctx.beginPath(); ctx.moveTo(x - w, y - fl * w); ctx.quadraticCurveTo(x - w * 0.4, y - fl * w * 0.2, x, y); ctx.quadraticCurveTo(x + w * 0.4, y - fl * w * 0.2, x + w, y - fl * w); ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
  }

  drawPuffs(ctx, now, px, night) {
    const hs = this.hs;
    ctx.lineWidth = Math.max(0.6 * px, hs * 0.01);
    this.puffs.forEach((p) => {
      const t = (now - p.t0) / p.life; if (t < 0 || t >= 1) return;
      const r = (hs * 0.035 + hs * 0.06 * t) * p.s, x = p.x + p.dx * t + Math.sin(t * 5) * hs * 0.015, y = p.y - hs * 0.34 * t;
      ctx.globalAlpha = Math.min(clamp01(t / 0.15), 1 - t) * 0.75;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = night ? "#B9C2CE" : "#F1EEE8"; ctx.fill();
      ctx.strokeStyle = night ? "rgba(30,40,55,.35)" : "rgba(80,80,80,.35)"; ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  drawLamps(ctx, now) {
    const hs = this.hs;
    ctx.globalCompositeOperation = "lighter";
    this.model.blds.forEach((n, i) => {
      const city = n.structure === "city", r = hs * (city ? 0.5 : 0.36);
      const k = 0.14 + 0.05 * Math.sin(now / 900 + i * 1.3) + (city ? 0.05 : 0);
      const gr = ctx.createRadialGradient(n.x, n.y - hs * 0.05, 0, n.x, n.y - hs * 0.05, r);
      gr.addColorStop(0, `rgba(255,196,110,${k.toFixed(3)})`); gr.addColorStop(1, "rgba(255,196,110,0)");
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(n.x, n.y - hs * 0.05, r, 0, TAU); ctx.fill();
    });
    ctx.globalCompositeOperation = "source-over";
  }

  drawSparks(ctx, now, px) {
    const hs = this.hs;
    this.sparks.forEach((s) => {
      const t = (now - s.t0) / s.life; if (t < 0 || t >= 1) return;
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.95;
      ctx.fillStyle = s.col; ctx.strokeStyle = "rgba(40,30,20,.55)"; ctx.lineWidth = Math.max(0.6 * px, hs * 0.008);
      const r = Math.max(hs * 0.03, 1.6 * px);
      let x, y;
      if (s.kind === "ring") { x = s.x + Math.cos(s.a) * hs * 0.35 * t; y = s.y + Math.sin(s.a) * hs * 0.25 * t - hs * 0.1 * t; }
      else { x = s.x + Math.cos(s.a) * hs * 0.08; y = s.y - hs * 0.22 * t; }
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  // ── worked patches (static; drawn into the main board canvas, under roads and pieces) ──
  /** Where the patch of town `n` on tile `h` goes (world units): in the corner toward the town, clear of the token. null = none. */
  patchAt(n, h) {
    if (!n || !h || !["wheat", "ore", "brick", "wood", "sheep"].includes(h.resource)) return null;
    const hs = this.hs, R = this.g.boardRenderer, u = hs / 100;
    const tokR = R ? ((R.theme.tokenStyle?.r || 27) * R.tokenScale + 3) * u : hs * 0.42, tokDy = R ? (R.theme.tokenDy || 0) * u : 0;
    const city = n.structure === "city", pr = hs * (city ? 0.17 : 0.13);
    const dx = n.x - h.center.x, dy = n.y - h.center.y, l = Math.hypot(dx, dy) || 1;
    let f = 0.6, x, y;
    for (; f <= 0.76; f += 0.02) { x = h.center.x + dx * f; y = h.center.y + dy * f; if (Math.hypot(x - h.center.x, y - (h.center.y + tokDy)) >= tokR + pr) break; }
    if (f > 0.76) return null;
    return { x, y, r: pr, ang: Math.atan2(dy, dx), res: h.resource, hex: h.id, node: n.id, city };
  }

  patches() {
    const g = this.g, G = g.geometry;
    if (!G || !boardLifePref()) return [];
    const out = [];
    G.nodes.forEach((n) => { if (!n.structure) return; n.adjacentHexes.forEach((id) => { const h = G.hexes[id]; if (!h || h.resource === "fog") return; const p = this.patchAt(n, h); if (p) out.push(p); }); });
    return out;
  }

  /** From the SVG board renderer (ctx in art units round the board centre). */
  drawPatchesArt(ctx, R) {
    const G = this.g.geometry; if (!G || !boardLifePref()) return;
    ctx.save(); ctx.scale(1 / R.u, 1 / R.u); ctx.translate(-G.centerX, -G.centerY);
    this.drawPatchesWorld(ctx);
    ctx.restore();
  }

  /** In world units (the Classic canvas draws in them). */
  drawPatchesWorld(ctx) {
    const g = this.g; if (!g.geometry || !boardLifePref()) return;
    const now = performance.now(), anim = boardLifeOn(), px = 1 / (g.view?.scale || 1);
    const night = this.night();
    this.patches().forEach((p) => {
      const t0 = this.grow.get(p.node);
      let k = 1;
      if (anim && t0 != null) { const t = clamp01((now - t0) / 800); k = t < 1 ? 1 - Math.pow(1 - t, 3) * (1 + 0.0 * t) : 1; if (t >= 1) this.grow.delete(p.node); }
      if (k <= 0.02) return;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.ang + Math.PI / 2); ctx.scale(k, k);
      ctx.globalAlpha = p.hex === g.robberHexId ? 0.38 : 0.95;
      drawPatchArt(ctx, p.res, p.r, Math.max(0.7 * px, p.r * 0.09), night, p.hex === g.robberHexId);
      ctx.restore();
    });
  }

  /** Test hook: what is on the board now (world units). */
  snapshot() {
    const G = this.g.geometry, pos = (p) => { const q = this.at(p, p.d); return { x: q.x, y: q.y, seg: p.seg(), edge: p.edges[p.seg()], seat: p.seat, kind: p.kind, back: !!p.back, fresh: !!p.fresh, partner: p.partner }; };
    return { wagons: this.wagons.map(pos), boats: this.boats.map(pos), puffs: this.puffs.length, birds: this.birds.length, sheep: this.sheep.length, sparks: this.sparks.length,
      patches: this.patches(), tokens: this.model?.tokens || [], pills: this.model?.pills || [], robber: G ? this.g.robberHexId : null, blocked: [...(this.model?.blocked || [])], stats: { ...this.stats } };
  }
}

/** One worked patch, centred at 0,0, "up" (−y) pointing at the hex centre side... rotated so +y points to the town. r = half size. */
function drawPatchArt(ctx, res, r, lw, night, idle) {
  const ink = night ? "rgba(10,16,20,.75)" : "rgba(52,40,28,.8)";
  ctx.lineWidth = lw; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = ink;
  const rr = (x, y, w, h, q) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, q); else ctx.rect(x, y, w, h); };
  if (idle) ctx.filter = "grayscale(1)";
  if (res === "wheat") { // ploughed field with ripe rows
    rr(-r, -r * 0.8, 2 * r, 1.6 * r, r * 0.2); ctx.fillStyle = night ? "#6B5530" : "#9C7A45"; ctx.fill(); ctx.stroke();
    ctx.strokeStyle = night ? "#D8B455" : "#F1D06A"; ctx.lineWidth = lw * 1.6;
    for (let i = -2; i <= 2; i += 1) { ctx.beginPath(); ctx.moveTo(-r * 0.78, i * r * 0.3); ctx.lineTo(r * 0.78, i * r * 0.3); ctx.stroke(); }
  } else if (res === "ore") { // a mine entrance in a rock mound, a tiny cart
    ctx.beginPath(); ctx.moveTo(-r, r * 0.6); ctx.quadraticCurveTo(-r * 0.6, -r * 0.9, 0, -r); ctx.quadraticCurveTo(r * 0.7, -r * 0.9, r, r * 0.6); ctx.closePath();
    ctx.fillStyle = night ? "#5D6670" : "#8C96A0"; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.38, r * 0.6); ctx.lineTo(-r * 0.38, -r * 0.05); ctx.arc(0, -r * 0.05, r * 0.38, Math.PI, 0); ctx.lineTo(r * 0.38, r * 0.6); ctx.closePath();
    ctx.fillStyle = "#1E1A18"; ctx.fill(); ctx.strokeStyle = "#7A5636"; ctx.stroke();
    rr(r * 0.45, r * 0.45, r * 0.5, r * 0.3, r * 0.05); ctx.fillStyle = "#6E4B30"; ctx.fill(); ctx.strokeStyle = ink; ctx.stroke();
  } else if (res === "brick") { // clay pit and a brick stack
    ctx.beginPath(); ctx.ellipse(-r * 0.25, 0, r * 0.7, r * 0.5, 0, 0, TAU); ctx.fillStyle = night ? "#7A3D24" : "#A9542F"; ctx.fill(); ctx.stroke();
    ctx.fillStyle = night ? "#B5643E" : "#D9774A";
    [[0.35, -0.5], [0.35, -0.15], [0.35, 0.2], [0.7, -0.33], [0.7, 0.02]].forEach(([x, y]) => { rr(x * r - r * 0.05, y * r, r * 0.42, r * 0.3, r * 0.04); ctx.fill(); ctx.stroke(); });
  } else if (res === "wood") { // lumber camp: stumps and a log pile
    ctx.fillStyle = night ? "#A88A5E" : "#D7B98A";
    [[-0.55, -0.35], [0.1, -0.55], [-0.2, 0.25]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x * r, y * r, r * 0.24, 0, TAU); ctx.fill(); ctx.stroke(); });
    ctx.fillStyle = night ? "#6A4A2E" : "#8E623A";
    [[0.15, 0.35], [0.15, 0.62], [0.45, 0.48]].forEach(([x, y]) => { rr(x * r, y * r - r * 0.12, r * 0.75, r * 0.24, r * 0.12); ctx.fill(); ctx.stroke(); });
  } else if (res === "sheep") { // a fenced pen
    rr(-r * 0.85, -r * 0.7, 1.7 * r, 1.4 * r, r * 0.25); ctx.fillStyle = night ? "rgba(120,150,90,.55)" : "rgba(190,220,140,.7)"; ctx.fill();
    ctx.strokeStyle = night ? "#C9B48E" : "#7A5A3A"; ctx.lineWidth = lw * 1.2; ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    [[-0.85, -0.7], [0.85, -0.7], [-0.85, 0.7], [0.85, 0.7], [0, -0.7], [0, 0.7]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x * r, y * r, lw * 1.3, 0, TAU); ctx.fill(); });
  }
  if (idle) ctx.filter = "none";
}
