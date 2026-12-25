// w80 Living board: the SIMULATION (no drawing, no DOM, no canvas). Everything is in board coordinates (the geometry's world units: node / hex
// centre x, y; hexSize), so any renderer (the 2D overlay in board-life.js, a later 3D board) can show the same life.
// It reads the game state and never writes it; its random numbers are its own (never Math.random, which the game swaps for seeded streams).
//  * wagons along each player's own roads (town to town, a few per player, turning back from the robber's tile), boats round the coast between
//    harbours (more near harbours a player owns; Seafarers: also along ship routes; clear of the pirate), chimney puffs (none while the robber
//    blocks the tile), sheep on pastures, flocks circling forests, sparks for reactions
//  * reactions to the game's events (onEvent): built road / town / ship, rolled (produce / 7), robberMoved, bankTraded, traded, award
//  * worked patches: one per (town, neighbouring tile) in the tile's corner toward the town (patches())
// Positions: path entities are { pts, cum, L, d, edges, kind, seat }; at(p) gives { x, y, ang }. Everything else carries x, y (world units).

const TAU = Math.PI * 2;
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const PATCH_RES = ["wheat", "ore", "brick", "wood", "sheep"];
// w82 calm ("te druk"): few things move at once, each start on its own (CALM_GAP after the last eye-catching start), real quiet gaps
export const LIMITS = { wagonsPerSeat: 1, wagonsBoard: 2, wagons: 2, boats: 1, flocks: 1, smokers: 3, puffs: 14, sparks: 16 };
export const CALM_GAP = 1600; // ms between two eye-catching starts (a wagon, a boat, a flock, a sheep's hop, a reaction)

export class LifeSim {
  /** metrics(): { tokR, tokDy, robPos(hexId) -> {x,y}, pieceK } in world units, from the renderer (the token size / robber spot are art details). */
  constructor(game, metrics) {
    this.g = game;
    this.metrics = metrics;
    this.R = mulberry((performance.now() * 1000) | 0);
    this.model = null; this.sig = ""; this.sigAt = -1e9; this.version = 0;
    this.wagons = []; this.boats = []; this.puffs = []; this.birds = []; this.sheep = []; this.sparks = [];
    this.nextPuff = new Map(); this.nextWagon = new Map(); this.nextBoat = 0; this.nextFlock = 0;
    this.grow = new Map(); // node id -> time its patches started to grow
    this.scatterUntil = 0; this.lastProduce = 0; this.lastStart = -1e9; this.nextHop = 0; this.smokers = new Map();
    this.reactions = {}; this.heard = {};
  }

  get hs() { return this.g.geometry?.hexSize || 40; }

  reset() { this.wagons = []; this.boats = []; this.puffs = []; this.birds = []; this.sheep = []; this.sparks = []; this.nextPuff.clear(); this.nextWagon.clear(); this.smokers.clear(); this.nextAny = null; this.nextBoat = 0; this.nextFlock = 0; }

  /** w82: one eye-catching start at a time: free once CALM_GAP has passed since the last one. */
  calm(now) { return now - this.lastStart >= CALM_GAP; }
  started(now) { this.lastStart = now; }
  /** Wagons on the move at most: one, two on a big board (reactions included). */
  get wagonCap() { return this.big ? LIMITS.wagonsBoard : 1; }
  /** A big board: five or six players, or the double board (Roar Special). */
  get big() { return (this.g.players?.length || 0) >= 5 || this.g.settings?.board === "double"; }

  // ── the model ──
  signature() {
    const g = this.g, G = g.geometry;
    return [G.hexes.length, G.hexSize.toFixed(2), G.centerX.toFixed(1), g.theme?.id, g.isMobileLayout, g.robberHexId, g.sea?.pirateHexId ?? "", g._hScale || "",
      G.edges.map((e) => (e.owner == null ? "." : e.owner + (e.ship ? "s" : ""))).join(""), G.nodes.map((n) => (n.structure ? n.structure[0] + n.owner : ".")).join(""),
      (g.ports || []).map((p) => p.edgeId).join(","), g.fog ? G.hexes.map((h) => h.resource[0]).join("") : ""].join("|");
  }

  /** Rebuild the model when the board changed (checked at most every 300 ms unless forced). Returns true when it changed. */
  refresh(now, force = false) {
    if (!force && this.model && now - this.sigAt < 300) return false;
    this.sigAt = now;
    const s = this.signature();
    if (s === this.sig && this.model) return false;
    const prev = this.model;
    this.sig = s;
    this.model = this.build();
    this.version += 1;
    if (prev && prev.geo !== this.model.geo) this.reset();
    else if (prev) this.afterChange(prev);
    return true;
  }

  build() {
    const g = this.g, G = g.geometry, hs = G.hexSize, m = this.metrics();
    const isLand = (h) => h && h.resource !== "sea" && h.resource !== "fog" && !h.lake;
    const robber = g.robberHexId, pirate = g.sea?.pirateHexId;
    const blocked = new Set();
    G.edges.forEach((e) => { if (e.hexIds.includes(robber)) blocked.add(e.id); });
    const roadAdj = new Map(), shipAdj = new Map();
    const add = (M, seat, a, e, o) => { if (!M.has(seat)) M.set(seat, new Map()); const mm = M.get(seat); if (!mm.has(a)) mm.set(a, []); mm.get(a).push({ e, o }); };
    G.edges.forEach((e) => { if (e.owner == null) return; const [a, b] = e.nodes, M = e.ship ? shipAdj : roadAdj; add(M, e.owner, a, e.id, b); add(M, e.owner, b, e.id, a); });
    const blds = G.nodes.filter((n) => n.structure);
    const coastAdj = new Map(), normal = new Map(), nodeN = new Map();
    G.edges.forEach((e) => {
      const hx = e.hexIds.map((id) => G.hexes[id]), land = hx.filter(isLand);
      if (land.length !== 1 || hx.some((h) => h.resource === "fog" || h.lake)) return;
      const [a, b] = e.nodes, A = G.nodes[a], B = G.nodes[b], mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
      let nx = mx - land[0].center.x, ny = my - land[0].center.y; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      if (pirate != null && G.hexes[pirate] && Math.hypot(mx + nx * hs * 0.4 - G.hexes[pirate].center.x, my + ny * hs * 0.4 - G.hexes[pirate].center.y) < hs * 1.05) return;
      normal.set(e.id, { x: nx, y: ny, mx, my });
      [[a, b], [b, a]].forEach(([p, q]) => { if (!coastAdj.has(p)) coastAdj.set(p, []); coastAdj.get(p).push({ e: e.id, o: q }); const v = nodeN.get(p) || { x: 0, y: 0 }; v.x += nx; v.y += ny; nodeN.set(p, v); });
    });
    nodeN.forEach((v) => { const l = Math.hypot(v.x, v.y) || 1; v.x /= l; v.y /= l; });
    const ports = (g.ports || []).filter((p) => normal.has(p.edgeId));
    const tokens = G.hexes.filter((h) => h.number && h.resource !== "fog").map((h) => ({ x: h.center.x, y: h.center.y + m.tokDy, r: m.tokR }));
    const robberAt = robber != null && G.hexes[robber] ? m.robPos(robber) : null;
    const forests = G.hexes.filter((h) => h.resource === "wood" && h.id !== robber);
    const pastures = G.hexes.filter((h) => h.resource === "sheep");
    return { geo: G, hs, roadAdj, shipAdj, blds, blocked, coastAdj, normal, nodeN, ports, tokens, robber, robberAt, pirate, forests, pastures };
  }

  afterChange(prev) {
    const M = this.model, G = this.g.geometry;
    if (M.robber !== prev.robber) {
      this.wagons.forEach((w) => { if (w.kind !== "ship" && w.edges.slice(this.seg(w)).some((e) => M.blocked.has(e))) this.turnBack(w); });
      this.flee(M.robber);
    }
    if (M.pirate !== prev.pirate) this.boats.forEach((b) => { if (b.edges.slice(this.seg(b)).some((e) => e != null && !M.normal.has(e))) this.turnBack(b); });
    this.wagons = this.wagons.filter((w) => w.kind === "trade" || w.edges.every((e) => G.edges[e]?.owner === w.seat));
    // a town gone (Undo): its patches' grow entry goes too
    [...this.grow.keys()].forEach((id) => { if (!G.nodes[id]?.structure) this.grow.delete(id); });
  }

  // ── paths ──
  path(pts, edges, o) {
    const cum = [0];
    for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    return { pts, edges, cum, L: cum[cum.length - 1], d: 0, ...o };
  }

  /** w94 the train (trainLen long, set by the living board) must be seen (the locomotive and three quarters of its car) solid at some
   *  moment, else it does not set off: at a town end it is behind the house for about 0.2 hex from the corner (the path starts 0.05 hex
   *  from it), at an open end it fades in a very short way. */
  tooShort(p, townA, townB) {
    const T = this.trainLen; if (!T) return false; const hs = this.hs, inA = townA ? hs * 0.15 : hs * 0.08, inB = townB ? hs * 0.15 : hs * 0.08;
    return p.L - inA - inB - T < -hs * 0.005;
  }

  seg(p, d = p.d) { let i = 0; while (i < p.cum.length - 2 && p.cum[i + 1] < d) i += 1; return i; }

  /** Position and heading at distance d (corners rounded over 0.1 hex). */
  at(p, d = p.d) {
    const { pts, cum } = p, i = this.seg(p, d);
    const a = pts[i], b = pts[i + 1], sl = cum[i + 1] - cum[i] || 1, t = clamp01((d - cum[i]) / sl);
    let ang = Math.atan2(b.y - a.y, b.x - a.x);
    const c = this.hs * 0.1;
    const turn = (x, y) => { let da = y - x; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU; return da; };
    if (i < pts.length - 2 && cum[i + 1] - d < c) { const n = pts[i + 2]; ang += turn(ang, Math.atan2(n.y - b.y, n.x - b.x)) * 0.5 * (1 - (cum[i + 1] - d) / c); }
    else if (i > 0 && d - cum[i] < c) { const q = pts[i - 1]; ang -= turn(Math.atan2(a.y - q.y, a.x - q.x), ang) * 0.5 * (1 - (d - cum[i]) / c); }
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang };
  }

  /** 0..1: fades in over the first and out over the last 0.22 hex. */
  fade(p) { const f = this.hs * 0.25, now = performance.now(); return (p.back ? 1 : clamp01(p.d / f)) * Math.max(clamp01((p.L - p.d) / f), p.holdUntil ? clamp01(1 - (now - p.holdUntil) / 350) : 0) * // (w82: a wagon that stops and startles is seen whole, also with a short way home)
     (p.gone ? clamp01(1 - (now - p.gone) / 400) : 1); }

  /** The robber (or pirate) blocks the way ahead: the wagon / boat stops, startles, mirrors and drives back the way it came, briskly; no fade-in. */
  turnBack(p) {
    const i = this.seg(p), here = this.at(p), now = performance.now();
    const pts = [{ x: here.x, y: here.y }], edges = [];
    for (let k = i; k >= 0; k -= 1) { pts.push(p.pts[k]); edges.push(p.edges[k]); }
    // a short way home: it drives on past its town, onto another of its own roads away from the robber, so the player sees it go
    const M = this.model, G = this.g.geometry, adj = p.kind === "road" ? M?.roadAdj.get(p.seat) : null;
    let len = 0; for (let k = 1; k < pts.length; k += 1) len += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    let homeEnd = p.nodes ? p.nodes[0] : null;
    if (adj && p.nodes && len < this.hs * 0.9) {
      const avoid = new Set(M.blocked); avoid.add(p.edges[0]);
      const w = this.walk(adj, p.nodes[0], 2, () => false, avoid);
      if (w.edges.length) {
        const N = w.nodes.map((n) => ({ x: G.nodes[n].x, y: G.nodes[n].y })), Z = N[N.length - 1], Y = N[N.length - 2], dl = Math.hypot(Z.x - Y.x, Z.y - Y.y) || 1, cut = Math.min(this.hs * 0.45, dl * 0.6);
        N[N.length - 1] = { x: Z.x - ((Z.x - Y.x) / dl) * cut, y: Z.y - ((Z.y - Y.y) / dl) * cut };
        pts.push(...N); edges.push(p.edges[0], ...w.edges); homeEnd = null;
      }
    }
    Object.assign(p, this.path(pts, edges, { kind: p.kind, seat: p.seat, nodes: null, ends: [null, homeEnd], tail: homeEnd != null ? this.trainTail || 0 : 0, v: p.v * 1.3, back: true, phase: p.phase, startle: now, holdUntil: now + 750 }));
  }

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

  trimmed(nodes, a0, a1, off = null) {
    const G = this.g.geometry;
    const pts = nodes.map((n) => { const N = G.nodes[n], o = off ? off(n) : null; return o ? { x: N.x + o.x, y: N.y + o.y } : { x: N.x, y: N.y }; });
    const cut = (A, B, d) => { const l = Math.hypot(B.x - A.x, B.y - A.y) || 1, t = Math.min(0.45, d / l); return { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t }; };
    if (pts.length >= 2) { pts[0] = cut(pts[0], pts[1], a0); const n = pts.length; pts[n - 1] = cut(pts[n - 1], pts[n - 2], a1); }
    return pts;
  }

  spawnWagon(seat, from = null, firstEdge = null, kind = "road") {
    const M = this.model, G = this.g.geometry, hs = this.hs;
    if (kind !== "ship" && this.wagons.filter((w) => w.kind !== "ship" && !w.gone).length >= this.wagonCap) return null;
    const adj = (kind === "ship" ? M.shipAdj : M.roadAdj).get(seat);
    if (!adj) return null;
    const starts = from != null ? [from] : M.blds.filter((n) => n.owner === seat && adj.has(n.id)).map((n) => n.id);
    if (!starts.length) return null;
    const s = starts[Math.floor(this.R() * starts.length)];
    // not onto a road another wagon still has to drive (two would meet head-on and overlap)
    const busy = new Set(kind === "ship" ? [] : M.blocked); this.wagons.forEach((o) => { if (o.kind !== "ship" && !o.gone) o.edges.slice(this.seg(o)).forEach((e) => busy.add(e)); });
    const w = this.walk(adj, s, 2 + Math.floor(this.R() * 4), (n) => !!G.nodes[n].structure, kind === "ship" ? null : busy, firstEdge);
    if (!w.edges.length) return null;
    const endB = !!G.nodes[w.nodes[w.nodes.length - 1]].structure;
    let off = null;
    if (kind === "ship") { const side = this.R() < 0.5 ? 1 : -1; off = (n) => { const v = M.nodeN.get(n); return v ? { x: v.x * hs * 0.3 * side, y: v.y * hs * 0.3 * side } : null; }; }
    const TR = kind === "road" ? 0.05 : 0.32; // w94 the train comes out of the house itself (it is drawn behind it there)
    const pts = this.trimmed(w.nodes, G.nodes[s].structure ? hs * TR : hs * (kind === "road" ? 0.12 : 0.42), endB ? hs * TR : hs * (kind === "road" ? 0.12 : 0.45), off); // an open road end: the wagon has faded before it (it is ~0.3 hex long)
    const p = this.path(pts, w.edges, { kind, seat, nodes: w.nodes, v: hs * (kind === "ship" ? 0.24 : 0.3 + this.R() * 0.06), phase: this.R() * TAU });
    if (p.L < hs * 0.35) return null;
    if (kind === "road") { if (this.tooShort(p, !!G.nodes[s].structure, endB)) return null; p.tail = endB ? this.trainTail || 0 : 0; }
    if (this.wagons.some((o) => { const q = this.at(o); return Math.hypot(q.x - pts[0].x, q.y - pts[0].y) < hs * 0.7; })) return null; // not on top of another
    this.wagons.push(p);
    return p;
  }

  spawnBoat(port = null, seat = null) {
    const M = this.model, G = this.g.geometry, hs = this.hs;
    if (!M.normal.size || this.boats.length >= LIMITS.boats) return null;
    let e0 = port ? port.edgeId : null;
    if (e0 == null) { const ps = M.ports.length ? M.ports : [...M.normal.keys()].map((e) => ({ edgeId: e })); e0 = ps[Math.floor(this.R() * ps.length)].edgeId; }
    if (!M.normal.has(e0)) return null;
    const E = G.edges[e0], a = E.nodes[this.R() < 0.5 ? 0 : 1], portEdges = new Set(M.ports.map((p) => p.edgeId));
    const w = this.walk(M.coastAdj, a, 5 + Math.floor(this.R() * 7), (n, k) => k >= 3 && (M.coastAdj.get(n) || []).some((x) => portEdges.has(x.e)), null);
    const off = hs * 0.55, n0 = M.normal.get(e0);
    const pts = [{ x: n0.mx + n0.x * off, y: n0.my + n0.y * off }];
    w.nodes.forEach((n) => { const N = G.nodes[n], v = M.nodeN.get(n) || { x: 0, y: 0 }; pts.push({ x: N.x + v.x * off * 1.05, y: N.y + v.y * off * 1.05 }); });
    const last = w.nodes[w.nodes.length - 1], pe = (M.coastAdj.get(last) || []).find((x) => portEdges.has(x.e) && x.e !== w.edges[w.edges.length - 1]);
    const edges = [e0, ...w.edges];
    if (pe) { const n1 = M.normal.get(pe.e); pts.push({ x: n1.mx + n1.x * off, y: n1.my + n1.y * off }); edges.push(pe.e); }
    if (pts.length < 3) return null;
    const p = this.path(pts, edges, { kind: "boat", seat: seat ?? this.portOwner(e0), v: hs * (0.2 + this.R() * 0.06), phase: this.R() * TAU });
    this.boats.push(p);
    return p;
  }

  portOwner(edgeId) {
    const G = this.g.geometry, port = (this.g.ports || []).find((p) => p.edgeId === edgeId);
    const n = (port?.nodes || G.edges[edgeId]?.nodes || []).map((id) => G.nodes[id]).find((x) => x?.structure);
    return n ? n.owner : null;
  }

  // ── the clock ──
  step(now, dt) {
    const M = this.model, G = this.g.geometry, hs = this.hs, R = this.R;
    // road wagons: one schedule for the whole board. w82 calm: usually ONE on the move (two only on a big board with roads enough), slow,
    // with a real quiet gap of a few seconds after each one, and never in the same moment as another eye-catching start
    const seats = [...new Set(M.blds.map((n) => n.owner))].filter((seat) => M.roadAdj.get(seat));
    const roads = G.edges.filter((e) => e.owner != null && !e.ship).length;
    const want = this.big && roads >= 14 ? this.wagonCap : 1, moving = this.wagons.filter((w) => w.kind !== "ship" && !w.gone).length;
    if (this.nextAny == null) this.nextAny = now + 1500 + R() * 2500;
    if (moving < want && now >= this.nextAny && seats.length && now >= (this.retryAt || 0) && this.calm(now)) {
      const order = seats.map((seat) => ({ seat, n: this.wagons.filter((w) => w.seat === seat && w.kind === "road").length, last: this.nextWagon.get(seat) ?? -1e9, r: R() }))
        .sort((a, b) => a.n - b.n || a.last - b.last || a.r - b.r);
      let ok = false;
      for (const o of order) { if (o.n >= LIMITS.wagonsPerSeat) continue; if (this.spawnWagon(o.seat)) { this.nextWagon.set(o.seat, now); ok = true; break; } }
      if (ok) { this.started(now); this.nextAny = now + 4000 + R() * 4000; } else this.retryAt = now + 400;
    }
    // boats and Seafarers ships: at most ONE sailing, a quiet sea of several seconds between two
    const sailing = this.boats.length + this.wagons.filter((w) => w.kind === "ship").length;
    if (!sailing && !this.nextBoat) this.nextBoat = now + 4000 + R() * 6000;
    if (!sailing && now >= this.nextBoat && this.calm(now)) {
      const shipSeats = seats.filter((seat) => M.shipAdj.has(seat));
      let ok = null;
      if (shipSeats.length && R() < 0.5) ok = this.spawnWagon(shipSeats[Math.floor(R() * shipSeats.length)], null, null, "ship");
      if (!ok) { const own = M.ports.filter((p) => this.portOwner(p.edgeId) != null); ok = this.spawnBoat(own.length && R() < 0.6 ? own[Math.floor(R() * own.length)] : null); }
      if (ok) { this.started(now); this.nextBoat = 0; } else this.nextBoat = now + 1500;
    }
    const k = now < this.scatterUntil ? 1.3 : 1;
    // keep a gap: a wagon close behind another (or meeting one at a junction) waits a moment (at most 1.5 s, then it goes on)
    const pos = this.wagons.map((w) => this.at(w));
    this.wagons.forEach((w, i) => {
      if (w.holdUntil && now < w.holdUntil) return;
      let wait = false;
      if (w.gone) return;
      if (w.kind !== "ship") pos.forEach((q, j) => { if (j === i || wait || this.wagons[j].gone) return; const a = pos[i], dx = q.x - a.x, dy = q.y - a.y; if (Math.hypot(dx, dy) < hs * 0.45 && dx * Math.cos(a.ang) + dy * Math.sin(a.ang) > 0 && (j < i || this.wagons[j].wait)) wait = true; });
      // it never drives through another: after 1.5 s of waiting it fades away where it stands (it has turned off the road)
      if (wait) { w.wait = (w.wait || 0) + dt * 1000; if (w.wait > 1500) w.gone = now; return; }
      w.wait = 0;
      w.d += w.v * dt * k;
    });
    this.boats.forEach((p) => { if (!(p.holdUntil && now < p.holdUntil)) p.d += p.v * dt * k; });
    this.wagons = this.wagons.filter((p) => p.d < p.L + (p.tail || 0) && !(p.gone && now - p.gone > 450));
    this.boats = this.boats.filter((p) => p.d < p.L);
    // w82 calm: smoke from a few towns at a time (LIMITS.smokers, cities first), each for a while, then another; thin puffs some seconds apart,
    // at most one new puff in any 500 ms (after a pause the towns do not all puff at once)
    this.puffStarts = (this.puffStarts || []).filter((t) => now - t < 500);
    const live = new Set(M.blds.filter((n) => !n.adjacentHexes.includes(M.robber)).map((n) => n.id)); // the robber blocks the tile: no smoke
    [...this.smokers].forEach(([id, until]) => { if (now >= until || !live.has(id)) { this.smokers.delete(id); this.nextPuff.delete(id); } });
    const smoking = new Set(this.puffs.map((q) => q.node)); this.smokers.forEach((_, id) => smoking.add(id)); // (a town just retired still has a puff in the air)
    if (smoking.size < Math.min(LIMITS.smokers, live.size) && now >= (this.nextSmoker || 0)) {
      const free = M.blds.filter((n) => live.has(n.id) && !this.smokers.has(n.id));
      const pick = free.length ? (R() < 0.5 && free.some((n) => n.structure === "city") ? free.filter((n) => n.structure === "city") : free) : [];
      if (pick.length) { const n = pick[Math.floor(R() * pick.length)]; this.smokers.set(n.id, now + 14000 + R() * 12000); this.nextPuff.set(n.id, now + 300 + R() * 2500); }
      this.nextSmoker = now + 2500 + R() * 3000;
    }
    this.smokers.forEach((until, id) => {
      const n = G.nodes[id], due = this.nextPuff.get(id);
      if (!n?.structure || due == null || now < due) return;
      if (this.puffStarts.length) { this.nextPuff.set(id, now + 300 + R() * 700); return; }
      this.puffStarts.push(now);
      const city = n.structure === "city";
      this.nextPuff.set(id, now + (city ? 3200 + R() * 1800 : 4200 + R() * 2600));
      this.addPuff(n, city);
    });
    this.puffs = this.puffs.filter((p) => now - p.t0 < p.life);
    if (this.puffs.length > LIMITS.puffs) this.puffs.splice(0, this.puffs.length - LIMITS.puffs);
    // one flock now and then (a quiet sky of 12-25 s in between), not a sky full of them
    if (!this.nextFlock) this.nextFlock = now + 6000 + R() * 8000;
    if (this.birds.length < LIMITS.flocks && M.forests.length && now >= this.nextFlock && now >= this.scatterUntil && this.calm(now)) {
      const h = M.forests[Math.floor(R() * M.forests.length)]; this.started(now);
      this.birds.push({ hex: h.id, cx: h.center.x, cy: h.center.y, r: hs * 0.62, a0: R() * TAU, dir: R() < 0.5 ? 1 : -1, t0: now, life: 5200 + R() * 2000, n: 2 + Math.floor(R() * 2), flee: null });
      this.nextFlock = now + 5200 + 12000 + R() * 13000;
    }
    this.birds = this.birds.filter((b) => now - b.t0 < b.life);
    if (!this.sheep.length && M.pastures.length) M.pastures.forEach((h) => [0, 1].forEach((j) => {
      const a = (Math.PI / 3) * Math.floor(R() * 6) + Math.PI / 6 + j * Math.PI * 0.9;
      this.sheep.push({ hex: h.id, a, r: hs * (0.6 + R() * 0.06), hopT: 0, fleeT: 0, dx: 0 });
    }));
    // w82 calm: a sheep hops now and then, one at a time (6-14 s apart), never at the same moment as another start
    if (!this.nextHop) this.nextHop = now + 4000 + R() * 6000;
    if (now >= this.nextHop && this.sheep.length && !this.sheep.some((s) => s.hopT) && this.calm(now)) {
      const can = this.sheep.filter((s) => s.hex !== M.robber);
      if (can.length) { const s = can[Math.floor(R() * can.length)]; s.hopT = now; s.dx = (R() - 0.5) * 0.25; this.started(now); }
      this.nextHop = now + 6000 + R() * 8000;
    }
    this.sheep.forEach((s) => { if (s.hopT && now - s.hopT > 600) { s.a += s.dx; s.hopT = 0; } });
    this.sparks = this.sparks.filter((s) => now - s.t0 < s.life);
    if (this.sparks.length > LIMITS.sparks) this.sparks.splice(0, this.sparks.length - LIMITS.sparks);
  }

  /** A puff from the chimney (world units; big > 1 for a celebration). */
  addPuff(n, city, big = 1) {
    const hs = this.hs, m = this.metrics(), C = m.chim?.[city ? "city" : "settlement"] || [{ x: 0, y: -hs * 0.3 }];
    const c = C[Math.floor(this.R() * C.length)];
    if (this.wind == null) this.wind = (this.R() < 0.5 ? -1 : 1) * hs * 0.13; // one wind for the whole board
    this.puffs.push({ x: n.x + c.x, y: n.y + c.y, t0: performance.now(), life: 3000 * big, s: big, dx: this.wind * (0.85 + this.R() * 0.3), ph: this.R() * 6, node: n.id });
  }

  /** A sheep's place now: { x, y, alpha } (world units). */
  sheepAt(s, now) {
    const h = this.g.geometry.hexes[s.hex], hs = this.hs;
    let alpha = 1, r = s.r, hop = 0;
    const onRobber = h.id === this.model.robber;
    if (onRobber || (s.fleeT && now - s.fleeT < 2200)) { const t = clamp01((now - (s.fleeT || now - 2200)) / 900); r = s.r + hs * 0.18 * t; hop = Math.abs(Math.sin(t * Math.PI * 3)) * hs * 0.05; if (onRobber) alpha = 1 - t; }
    if (s.hopT) hop = Math.sin(clamp01((now - s.hopT) / 600) * Math.PI) * hs * 0.06;
    const a = s.a + (s.hopT ? s.dx * clamp01((now - s.hopT) / 600) : 0);
    return { x: h.center.x + Math.cos(a) * r, y: h.center.y + Math.sin(a) * r * 0.9 - hop, alpha };
  }

  /** The birds of a flock now: [{ x, y, flap }] and its alpha. */
  flockAt(b, now) {
    const hs = this.hs, t = (now - b.t0) / b.life, ft = b.flee ? clamp01((now - b.flee) / 1200) : 0;
    const alpha = Math.min(clamp01(t / 0.12), clamp01((1 - t) / 0.15)) * (1 - ft);
    const birds = [];
    for (let i = 0; i < b.n; i += 1) {
      const a = b.a0 + b.dir * (t * 2.4 + i * 0.22), r = b.r * (1 + ft * 1.2) + (i % 2) * hs * 0.06;
      birds.push({ x: b.cx + Math.cos(a) * r, y: b.cy + Math.sin(a) * r * 0.75 - ft * hs * 0.5, flap: 0.25 + 0.35 * Math.sin(now / 110 + i * 1.7) });
    }
    return { alpha, birds };
  }

  flee(hexId) {
    const now = performance.now();
    this.birds.forEach((b) => { if (b.hex === hexId && !b.flee) b.flee = now; });
    this.sheep.forEach((s) => { if (s.hex === hexId) s.fleeT = now; });
  }

  // ── reactions ──
  onEvent(e, hooks = {}) {
    if (!this.g.geometry || !e) return;
    const now = performance.now();
    this.refresh(now, true);
    const M = this.model, G = this.g.geometry, hs = this.hs;
    const count = (k) => { this.reactions[k] = (this.reactions[k] || 0) + 1; };
    // every event heard (w82: most no longer always show something; the calm gate may skip the show)
    const hk = e.type === "built" ? e.piece : e.type; this.heard[hk] = (this.heard[hk] || 0) + 1;
    switch (e.type) {
      case "built": {
        if (e.piece === "road") {
          const E = G.edges[e.at], adj = M.roadAdj.get(e.seat);
          if (!E || !adj) break;
          const route = this.routeTo(adj, e.seat, E);
          // w82: within the wagon limit and on its own moment only (a road is not a big event)
          if (route && this.wagons.filter((w) => w.kind !== "ship" && !w.gone).length < this.wagonCap && this.calm(now) && !this.busyOn(route.edges)) {
            const endB = !!G.nodes[route.nodes[route.nodes.length - 1]].structure;
            const fw = this.path(this.trimmed(route.nodes, hs * 0.05, endB ? hs * 0.05 : hs * 0.12), route.edges, { kind: "road", seat: e.seat, nodes: route.nodes, tail: endB ? this.trainTail || 0 : 0, v: hs * 0.36, fresh: true, phase: 0 });
            if (!this.tooShort(fw, !!G.nodes[route.nodes[0]]?.structure, endB)) { this.wagons.push(fw); this.started(now); count("road"); }
          }
        } else if (e.piece === "settlement" || e.piece === "city") {
          const n = G.nodes[e.at]; if (!n) break;
          this.grow.set(n.id, now);
          hooks.grew?.(now);
          // a new building keeps its small reaction (a ring of five sparks, one puff); the ambient starts wait their turn after it
          // (two built within a moment: the second's sparks wait their turn)
          const at = Math.max(now, (this.lastReact || -1e9) + CALM_GAP * 0.75, this.lastStart + 900); this.lastReact = at;
          for (let i = 0; i < 5; i += 1) this.sparks.push({ x: n.x, y: n.y - hs * 0.15, a: (i / 5) * TAU + this.R() * 0.4, t0: at, life: 800, col: "#FFF6D8", kind: "ring" });
          this.addPuff(n, e.piece === "city", 1.2); this.started(at);
          count("town");
        } else if (e.piece === "ship") { if (!this.boats.length && !this.wagons.some((w) => w.kind === "ship") && this.calm(now) && this.spawnWagon(e.seat, null, null, "ship")) { this.started(now); count("ship"); } }
        break;
      }
      case "rolled": {
        // w82 calm: a 7 no longer scatters the whole board (the robber's own tile reacts when it lands: robberMoved)
        if (e.total === 7) { count("seven"); break; }
        if (now - this.lastProduce < 1200) break;
        this.lastProduce = now;
        const total = e.total;
        setTimeout(() => { if (hooks.alive?.() !== false) this.produce(total); }, e.rush ? 1100 : 700);
        count("roll");
        break;
      }
      case "robberMoved": this.flee(e.hex); this.started(now); count("robber"); break;
      case "bankTraded": {
        if (!(e.rate <= 3)) break;
        const give = typeof e.give === "string" ? e.give : Object.keys(e.give || {})[0];
        const ports = (this.g.ports || []).filter((p) => (e.rate === 2 ? p.type === give : p.type === "any") && this.portOwner(p.edgeId) === e.seat);
        if (ports.length && !this.boats.length && !this.wagons.some((w) => w.kind === "ship") && this.calm(now) && this.spawnBoat(ports[0], e.seat)) { this.started(now); count("harbour"); }
        break;
      }
      case "traded": if (e.partner != null && this.wagons.filter((w) => w.kind !== "ship" && !w.gone).length < this.wagonCap && this.calm(now) && this.tradeWagon(e.seat, e.partner)) { this.started(now); count("trade"); } break;
      case "award": {
        if (e.seat == null) break;
        { const n = M.blds.filter((b) => b.owner === e.seat).sort((a, b) => (b.structure === "city") - (a.structure === "city"))[0]; // one town, not all of them
          const at = Math.max(now, (this.lastReact || -1e9) + CALM_GAP * 0.75, this.lastStart + 900); this.lastReact = at;
          if (n) { for (let k = 0; k < 4; k += 1) this.sparks.push({ x: n.x, y: n.y - hs * 0.2, a: (k / 4) * TAU, t0: at, life: 1000, col: "#FFD96B", kind: "ring" }); this.started(at); } }
        count("award");
        break;
      }
      default:
    }
  }

  routeTo(adj, seat, E) {
    const G = this.g.geometry, M = this.model, prev = new Map(), q = [];
    M.blds.filter((n) => n.owner === seat).forEach((n) => { if (adj.has(n.id)) { prev.set(n.id, null); q.push(n.id); } });
    while (q.length) {
      const a = q.shift();
      if (E.nodes.includes(a)) {
        const b = E.nodes[0] === a ? E.nodes[1] : E.nodes[0], nodes = [a], edges = [];
        let c = a; while (prev.get(c)) { const p = prev.get(c); nodes.unshift(p.n); edges.unshift(p.e); c = p.n; }
        nodes.push(b); edges.push(E.id);
        const k = Math.max(0, edges.length - 6);
        return { nodes: nodes.slice(k), edges: edges.slice(k) };
      }
      (adj.get(a) || []).forEach((x) => { if (x.e !== E.id && !prev.has(x.o) && !(G.nodes[x.o].structure && G.nodes[x.o].owner !== seat)) { prev.set(x.o, { n: a, e: x.e }); q.push(x.o); } });
    }
    return null;
  }

  tradeWagon(a, b) {
    const G = this.g.geometry, M = this.model, hs = this.hs, adj = new Map();
    G.edges.forEach((e) => { if (e.ship || (e.owner !== a && e.owner !== b)) return; const [x, y] = e.nodes; [[x, y], [y, x]].forEach(([p, o]) => { if (!adj.has(p)) adj.set(p, []); adj.get(p).push({ e: e.id, o }); }); });
    const goal = new Set(M.blds.filter((n) => n.owner === b).map((n) => n.id)), prev = new Map(), q = [];
    M.blds.filter((n) => n.owner === a).forEach((n) => { prev.set(n.id, null); q.push(n.id); });
    while (q.length) {
      const c = q.shift();
      if (goal.has(c)) {
        const nodes = [c], edges = []; let k = c; while (prev.get(k)) { const p = prev.get(k); nodes.unshift(p.n); edges.unshift(p.e); k = p.n; }
        if (!edges.length || edges.length > 8 || this.busyOn(edges)) return null;
        const w = this.path(this.trimmed(nodes, hs * 0.32, hs * 0.32), edges, { kind: "trade", seat: a, partner: b, v: hs * 0.6, phase: 0 });
        this.wagons.push(w); return w;
      }
      (adj.get(c) || []).forEach((x) => { if (!prev.has(x.o)) { prev.set(x.o, { n: c, e: x.e }); q.push(x.o); } });
    }
    return null;
  }

  /** A roll's produce, w82 calm: no board-wide burst. ONE worked patch shows it (two small sparks): the human player's if it produced, else
   *  one of the others; no wagons sent off, no sheep hopping; skipped when another start has just happened. */
  produce(total) {
    if (!this.model) return;
    const M = this.model, G = this.g.geometry, now = performance.now();
    if (!this.calm(now)) return;
    const me = this.g.players?.find((p) => p.isHuman)?.id, cand = [];
    G.hexes.filter((h) => h.number === total && h.id !== M.robber && h.resource !== "fog").forEach((h) => {
      M.blds.filter((n) => n.adjacentHexes.includes(h.id)).forEach((n) => { const P = this.patchAt(n, h); if (P) cand.push({ P, mine: n.owner === me }); });
    });
    if (!cand.length) return;
    const mine = cand.filter((c) => c.mine), c = (mine.length ? mine : cand)[Math.floor(this.R() * (mine.length || cand.length))];
    for (let k = 0; k < 2; k += 1) this.sparks.push({ x: c.P.spot.x, y: c.P.spot.y, a: this.R() * TAU, t0: now + k * 200, life: 1200, res: c.P.res, kind: "work" });
    this.started(now);
    this.reactions.produce = (this.reactions.produce || 0) + 1;
  }

  /** Another wagon still has to drive one of these roads (two would meet head-on). */
  busyOn(edges) {
    const busy = new Set(); this.wagons.forEach((o) => { if (o.kind !== "ship" && !o.gone) o.edges.slice(this.seg(o)).forEach((e) => busy.add(e)); });
    return edges.some((e) => busy.has(e));
  }

  // ── worked patches ──
  /** The worked land of town n on tile h: a rounded lobe round the town's corner of the tile (between its two hex sides), its inner edge a
   *  slightly irregular curve. Board coordinates: { N (the corner), C (tile centre), rho (its radius), inner: points of the inner edge from one
   *  hex side to the other, E1 / E2 (its ends on the sides), D (its middle), spot / other (where its things stand: the lower lobe first, the
   *  town's roof hides the upper one), corners (the hex, for clipping), seed }. A city works more land; several towns on one tile share at
   *  most about a quarter of it, so the tile's own art stays dominant; always clear of the number token. null = none. */
  patchAt(n, h) {
    if (!n || !h || !PATCH_RES.includes(h.resource)) return null;
    const G = this.g.geometry, hs = this.hs, m = this.metrics(), city = n.structure === "city";
    const C = h.center, T = { x: C.x, y: C.y + m.tokDy };
    const want = (o) => hs * (o.structure === "city" ? 0.98 : 0.65);
    const towns = G.nodes.filter((o) => o.structure && o.adjacentHexes.includes(h.id));
    const area = towns.reduce((t, o) => t + 1.05 * want(o) ** 2, 0), cap = 0.9 * hs * hs; // a 120-degree lobe: pi/3 * rho^2
    let rho = want(n) * Math.min(1, Math.sqrt(cap / area));
    const a0 = Math.atan2(C.y - n.y, C.x - n.x); // into the tile
    let seed = (n.id * 73856093) ^ (h.id * 19349663);
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const K = 10, wob = [];
    for (let i = 0; i <= K; i += 1) wob.push(1 + (rnd() - 0.5) * 0.18);
    const ptAt = (i, r) => { const a = a0 - Math.PI / 3 + ((2 * Math.PI) / 3) * (i / K); return { x: n.x + Math.cos(a) * r * wob[i], y: n.y + Math.sin(a) * r * wob[i] }; };
    // clear of the token: shrink until every inner point is outside it
    const clear = (r) => { for (let i = 0; i <= K; i += 1) { const q = ptAt(i, r); if (Math.hypot(q.x - T.x, q.y - T.y) < m.tokR + hs * 0.04) return false; } return true; };
    while (rho > hs * 0.2 && !clear(rho)) rho -= hs * 0.02;
    if (rho <= hs * 0.2) return null;
    const inner = []; for (let i = 0; i <= K; i += 1) inner.push(ptAt(i, rho));
    const lobe = (s) => ({ x: n.x + Math.cos(a0 + s * 0.72) * rho * 0.74, y: n.y + Math.sin(a0 + s * 0.72) * rho * 0.74 });
    const l1 = lobe(-1), l2 = lobe(1), spot = l1.y >= l2.y ? l1 : l2, other = spot === l1 ? l2 : l1;
    const corners = G.nodes.filter((o) => o.adjacentHexes.includes(h.id)).map((o) => ({ x: o.x, y: o.y, a: Math.atan2(o.y - C.y, o.x - C.x) })).sort((p, q) => p.a - q.a);
    const D = inner[K >> 1];
    return { N: { x: n.x, y: n.y }, C: { x: C.x, y: C.y }, rho, inner, E1: inner[0], E2: inner[K], D, spot, other, corners, r: hs * (city ? 0.13 : 0.11), res: h.resource, hex: h.id, node: n.id, city, idle: h.id === this.g.robberHexId, seed: (n.id * 31 + h.id * 7) % 997, x: D.x, y: D.y };
  }

  patches() {
    const G = this.g.geometry; if (!G) return [];
    const out = [];
    G.nodes.forEach((n) => { if (!n.structure) return; n.adjacentHexes.forEach((id) => { const h = G.hexes[id]; if (!h || h.resource === "fog") return; const p = this.patchAt(n, h); if (p) out.push(p); }); });
    return out;
  }
}
