// Analysis mode and the AI Lab, the game's half (moved from src/ai-analysis.js in lane R; the page keeps the switch, the panel, the board
// overlay, the step-through framing and the lab's board tools: src/ai-analysis.js AnalysisMixin / LabMixin, which are these plus that half).
// AnalysisCore: the bots' decision notes (what each decision looked at, read-only: a game plays the same with analysis on or off), the
// Pause / Step / Resume gate, and the board words the search and the review use (_hexName, _spotLabel, _thiefLabel). LabCore: the lab's
// headless quick games (_labBoot "sim", _labSimStart / _labSimStep), which the Master worker, the daily benchmark and the tests play.
// A redraw of the panel goes through the presentation hook _renderAnalysis (GameCore: nothing; the page draws).
import { RESOURCES as R5, COSTS, PIPS as DICE, RES_NAME_EN as RES_LABEL } from "../core/constants.js"; // (RES_NAME_EN = src/resources.js RES_EN, checked by tests/sim-shims.mjs)

const COST = { road: COSTS.road, settlement: COSTS.settlement, city: COSTS.city, development: COSTS.development };
const DEV_TITLE = { knight: "Knight", monopoly: "Monopoly", yearOfPlenty: "Year of Plenty", roadBuilding: "Road Building" };

const fmt = (v) => (v == null || !Number.isFinite(v) ? "–" : (Math.round(v * 10) / 10).toFixed(1).replace("-0.0", "0.0"));
const has = (h, c) => Object.entries(c).every(([r, n]) => (h[r] || 0) >= n);
const cardsText = (h) => R5.filter((r) => h[r] > 0).map((r) => `${h[r]} ${RES_LABEL[r]}`).join(" + ") || "nothing";
const dims0 = () => ({ placement: 0, expansion: 0, trading: 0, devCards: 0, awareness: 0 });
// the lab's own seeded stream (its quick games' o.seed)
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

export const AnalysisCore = {
  /** Recording candidate lists (analysis on, or the lab capturing a decision). */
  /** v0.91: your own turn in a classic game (not watching autoplay, not stepping through a decision). */
  _aiHumanTurn() { return !!(this.players?.length && !this.winner && !this.isRush?.() && this.currentPlayer?.isHuman && !this.autoplayInterval); },

  _aiAutoMin() { const a = this.analysis; return !!(a && !a.stepView && this._aiHumanTurn() && a.openTurn !== this.turnSerial); },

  _aiRec() { const a = this.analysis; return !!(a && (a.on || a.capture)); },

  /** Bots must wait: paused with no Step left. */
  _aiHeld() { const a = this.analysis; return !!(a && a.on && a.paused && a.budget <= 0); },

  /** Park the bot's next step until Step / Resume. */
  _aiPark(fn) { this.analysis.parked = this._guard(fn); this._renderAnalysis(); },

  _aiGate(fn) { if (this._aiHeld()) this._aiPark(fn); else fn(); },

  aiPause() { const a = this.analysis; a.paused = true; a.budget = 0; this._renderAnalysis(); },

  aiResume() { const a = this.analysis; if (a.stepView) this._aiStepUnframe(); a.stepView = null; a.paused = false; a.budget = 0; this._aiKick(); this._renderAnalysis(); },

  /** One more decision, then hold again. */
  aiStep() { const a = this.analysis; if (a.stepView) this._aiStepUnframe(); a.stepView = null; a.paused = true; a.budget = 1; this._aiKick(); this._renderAnalysis(); },

  _aiKick() {
    const a = this.analysis;
    if (a.parked) { const f = a.parked; a.parked = null; f(); return; }
    // Classic: wake the bot loop now instead of at its next poll
    if (!this.winner && !this.setupPhase && !this.isRush() && !this.autoplayInterval && this.currentPlayer && !this.currentPlayer.isHuman && !this._aiDiceAnimating) {
      this.stopAiTurnLoop();
      this.scheduleAiTurnsUntilHuman();
    }
  },

  /** A bot decision was made: show it (and use up a Step). */
  _aiNote(dec) {
    const a = this.analysis;
    if (!dec) return;
    // pass & play: a person's seat played by the bot code (autoplay) would show that person's hand: bots only
    if (this.hotseat && this.players?.[dec.pid]?.isHuman) return;
    a.seq += 1;
    dec.seq = a.seq;
    if (a.capture) { a.captured = dec; return; }
    a.last = dec;
    if (a.stepView) this._aiStepUnframe();
    a.stepView = null;
    if (a.on && a.paused) a.budget = Math.max(0, a.budget - 1);
    this._renderAnalysis();
    this.requestBoardDraw?.();
  },

  // ── explain: decision objects ────────────────────────────────────────────
  // { kind, pid, title, score, dims, parts, alts:[{label, score}], note, nodes:[{id, s}], cities, edges, hexes:[{id, s, dmg}],
  //   pick:{ node, edge, hex, city }, offers }
  /** eng-130: where a hex lies on the board ("top left", "centre"). */
  _hexWhere(hexId) {
    const g = this.geometry, h = g.hexes[hexId];
    const cx = g.hexes.reduce((a, o) => a + o.center.x, 0) / g.hexes.length, cy = g.hexes.reduce((a, o) => a + o.center.y, 0) / g.hexes.length;
    const dx = h.center.x - cx, dy = h.center.y - cy, r = g.hexSize * 0.5;
    const v = dy < -r ? "top" : dy > r ? "bottom" : "", hz = dx < -r ? "left" : dx > r ? "right" : "";
    return v && hz ? `${v} ${hz}` : v || hz || "centre";
  },

  /** eng-130: "Robber on Ore 8" / "Pirate on the sea, top left". */
  _thiefLabel(hexId) {
    const sea = this.sea && this.geometry.hexes[hexId]?.resource === "sea";
    return `${sea ? "Pirate" : "Robber"} on ${this._hexName(hexId)}`;
  },

  _spotLabel(nodeId) {
    // "Lumber 4, Ore 3, Grain 8" (resource words, so the label reads without the board in front of you)
    const hs = this.geometry.nodes[nodeId].adjacentHexes.map((h) => this.geometry.hexes[h]).filter((h) => h.number);
    return hs.length ? hs.map((h) => (RES_LABEL[h.resource] ? `${RES_LABEL[h.resource]} ${h.number}` : String(h.number))).join(", ") : "coast";
  },

  /** w111 Where a road goes: "Road toward Grain 4, Lumber 9" (the end that is not `from`, or the end where the player has nothing yet). */
  _roadLabel(player, edgeId, from = null) {
    const n = this.geometry.nodes, mine = (id) => player.settlements.has(id) || player.cities.has(id) || (n[id].edgeIds || []).some((e) => e !== edgeId && player.roads.has(e));
    const [a, b] = this.geometry.edges[edgeId].nodes, to = from === a ? b : from === b ? a : mine(b) && !mine(a) ? a : b; return `Road toward ${this._spotLabel(to)}`;
  },

  _nodeDims(player, nodeId) {
    const parts = dims0();
    const score = this.getNodeProductionScore(nodeId, player, null, parts);
    return { score, dims: parts };
  },

  _aiExplainSetup(player) {
    if (player.strategy?.policy === "rules") { // v0.87 Simple: the spot with the most pips
      const ids = this._rulesSetupSpots(player);
      const b = this._rulesSetupSpot(player);
      if (!b) return null;
      const alts = ids.filter((id) => id !== b.id).map((id) => ({ id, s: this._rulesPips(id) })).sort((x, y) => y.s - x.s).slice(0, 3).map((c) => ({ label: `Spot on ${this._spotLabel(c.id)}`, score: c.s }));
      return { kind: "setup", pid: player.id, title: "Settlement · most dice dots", score: b.pips, dims: dims0(), alts, rules: null, fmt: "int",
        note: `Rule: most dice dots (${b.pips}), tie → more resources (${b.kinds})`, nodes: ids.map((id) => ({ id, s: this._rulesPips(id) })), pick: { node: b.id } };
    }
    const cands = this._aiSetupCandidates(player);
    let best = null;
    cands.forEach((c) => { if (!best || c.score > best.score) best = c; });
    if (!best) return null;
    const { dims } = this._nodeDims(player, best.id);
    const alts = cands.filter((c) => c.id !== best.id).sort((x, y) => y.score - x.score).slice(0, 3)
      .map((c) => ({ label: `Spot on ${this._spotLabel(c.id)}`, score: c.score }));
    return { kind: "setup", pid: player.id, title: "Settlement", score: best.score, dims, alts,
      note: `Best: Spot on ${this._spotLabel(best.id)} of ${cands.length} spots`, nodes: cands.map((c) => ({ id: c.id, s: c.score })), pick: { node: best.id } };
  },

  _aiNoteSetup(player, nodeId) {
    const d = this._aiExplainSetup(player);
    if (d) { d.pick.node = nodeId; d.steps = this._aiStepsNow("setup", player); this._aiNote(d); }
  },

  /** v0.87 "Step through this decision": the ordered steps, read before the move is made (analysis on only). */
  _aiStepsNow(mode, player) {
    if (!this.analysis?.on || this.analysis.capture) return null;
    return this._aiTree(mode, player, { planOnly: true })?.steps || null;
  },

  _aiNoteSetupRoad(player, nodeId, roadId, cands) {
    const best = cands.find((c) => c.id === roadId);
    const dims = dims0();
    if (best && Number.isFinite(best.score)) dims.placement = best.score;
    this._aiNote({ kind: "setupRoad", pid: player.id, title: this._roadLabel(player, roadId, nodeId), score: best && Number.isFinite(best.score) ? best.score : null, dims,
      alts: cands.filter((c) => c.id !== roadId && Number.isFinite(c.score)).sort((a, b) => b.score - a.score).slice(0, 3).map((c) => ({ label: this._roadLabel(player, c.id, nodeId), score: c.score, focus: { edge: c.id } })),
      note: "Points at the best spot one step further", edges: cands.filter((c) => Number.isFinite(c.score)).map((c) => ({ id: c.id, s: c.score })),
      nodes: [{ id: nodeId, s: 0 }], pick: { edge: roadId } });
  },

  _aiExplainRobber(player, chosen = null) {
    if (player.strategy?.policy === "rules" && !this.sea) { // v0.87 Simple: the leader's tile with the most pips
      const r = this._rulesRobber(player);
      if (!r.pick) return null;
      const pick = chosen != null ? r.cands.find((c) => c.id === chosen) || r.pick : r.pick;
      return { kind: "robber", pid: player.id, title: "Robber · leader's best tile", score: pick.lead, dims: dims0(), alts: [], fmt: "int",
        note: `Rule: the leader (${r.leader?.name || "–"})'s tile with the most dice dots, never its own · steals from the leader`,
        hexes: r.cands.filter((c) => !c.own).map((c) => ({ id: c.id, s: c.lead, dmg: c.lead ? c.lead / 36 * 10 : null })), pick: { hex: pick.id } };
    }
    if (this.sea) {
      return { kind: "robber", pid: player.id, title: "Robber", score: null, dims: dims0(), alts: [], note: "Robber or pirate: by expected damage", hexes: chosen != null ? [{ id: chosen, s: 1, dmg: null }] : [], pick: { hex: chosen } };
    }
    const cands = this._aiRobberCandidates(player);
    if (!cands.length) return null;
    let best = null;
    cands.forEach((c) => { if (!best || c.score > best.score) best = c; });
    const pick = chosen != null ? cands.find((c) => c.id === chosen) || best : best;
    const dims = dims0();
    dims.awareness = pick.score;
    const p = pick.parts;
    const bits = [`blocks ${fmt(p.block)} cards`];
    if (Math.abs(p.leader) > 0.05) bits.push(`leader ${p.leader > 0 ? "+" : ""}${fmt(p.leader)}`);
    if (p.steal) bits.push(`steal ${fmt(p.steal)}`);
    if (p.own) bits.push(`own ${fmt(p.own)}`);
    return { kind: "robber", pid: player.id, title: "Robber", score: pick.score, dims, parts: p,
      alts: cands.filter((c) => c.id !== pick.id).sort((a, b) => b.score - a.score).slice(0, 3).map((c) => ({ label: this._hexName(c.id), score: c.score })),
      note: bits.join(" · "), hexes: cands.map((c) => ({ id: c.id, s: c.score, dmg: c.dmg })), pick: { hex: pick.id } };
  },

  _hexName(hexId) {
    const h = this.geometry.hexes[hexId];
    if (h.resource === "sea") return `the sea, ${this._hexWhere(hexId)}`; // eng-130 Seafarers: the pirate's hexes
    if (!h.number) return h.lake ? "Lake" : h.resource === "desert" ? "Desert" : "Tile";
    const base = `${RES_LABEL[h.resource] || h.resource} ${h.number}`;
    // v0.91: two tiles can share a name ("Ore 8"): add where it lies on the board
    const twin = this.geometry.hexes.some((o) => o !== h && o.number === h.number && o.resource === h.resource);
    if (!twin) return base;
    const g = this.geometry, cx = g.hexes.reduce((a, o) => a + o.center.x, 0) / g.hexes.length, cy = g.hexes.reduce((a, o) => a + o.center.y, 0) / g.hexes.length;
    const dx = h.center.x - cx, dy = h.center.y - cy, r = g.hexSize * 0.5;
    const v = dy < -r ? "top" : dy > r ? "bottom" : "", hz = dx < -r ? "left" : dx > r ? "right" : "";
    return `${base}, ${v && hz ? `${v} ${hz}` : v || hz || "centre"}`;
  },

  _aiNoteRobber(player, hexId) {
    const d = this._aiExplainRobber(player, hexId);
    if (d) d.steps = this._aiStepsNow("robber", player);
    this._aiNote(d);
  },

  _aiDevReason(player, type) {
    if (type === "knight") return this._aiKnightReason(player) || "Knight";
    if (type === "monopoly") {
      const pick = this._aiMonopolyPick(player);
      return `${RES_LABEL[pick.resource]}: ~${fmt(pick.count)} cards expected (worth ${fmt(pick.value)})`;
    }
    if (type === "yearOfPlenty") {
      const picks = this.chooseYearOfPlentyResources(player);
      return `Takes ${picks.map((r) => RES_LABEL[r]).join(" + ")} for its next build`;
    }
    return "Two free roads toward its plan";
  },

  _aiNoteDev(player, type, why) {
    // v0.83: a Knight moves the robber first (noted by moveRobber): one decision, so it is folded into that
    // robber note instead of being a second one (Step used to let the Knight through after the robber)
    const a = this.analysis, prev = a?.capture ? a.captured : a?.last;
    if (type === "knight" && prev && prev.kind === "robber" && prev.pid === player.id && prev.seq === a.seq && !prev.knight) {
      prev.knight = true;
      prev.title = `${DEV_TITLE.knight || "Knight"} · Robber`;
      prev.note = [why, prev.note].filter(Boolean).join(" · ");
      prev.dims = { ...prev.dims, devCards: (prev.dims?.devCards || 0) + 1 };
      this._renderAnalysis();
      return;
    }
    const dims = dims0();
    dims.devCards = 1;
    this._aiNote({ kind: "dev", pid: player.id, title: DEV_TITLE[type] || "Card", score: null, dims, alts: [], note: why });
  },

  _aiNoteTrade(player, log, res) {
    const plan = log.plan, hand = log.hand;
    const score = (h) => (plan ? this._aiBestScore(plan, h) : 0);
    const base = score(hand);
    const offers = log.offers.map((o) => {
      const less = { ...hand };
      R5.forEach((r) => { less[r] -= o.give[r] || 0; });
      const plus = { ...less };
      R5.forEach((r) => { plus[r] += o.get[r] || 0; });
      const sLess = score(less), sPlus = score(plus);
      return { ...o, given: base - sLess, received: sPlus - sLess };
    });
    const acc = res?.type === "done" ? offers.find((o) => o.answers.some((x) => x.ok)) : null;
    const dims = dims0();
    if (acc) dims.trading = acc.received - acc.given;
    const title = acc ? "Trade" : res?.type === "human" ? (this.hotseat && res.toPlayer ? `Offer to ${res.toPlayer.name}` : "Offer to you") : "Trade (no deal)";
    this._aiNote({ kind: "trade", pid: player.id, title, score: acc ? acc.received - acc.given : null, dims, alts: [], offers,
      note: offers.length ? `Toward ${offers[0].goal}` : "" });
  },

  /** Score split of one plan goal over the five dimensions (adds up to the goal's score). */
  _aiGoalDims(player, plan, g, hand) {
    const dims = dims0();
    const off = plan.W.etaOffset;
    const etaNo = this._aiEta(g.cost, hand, plan.incTurn, null);
    const s0 = g.value / (etaNo + off);
    dims.trading = g.score - s0; // bank / port trades make it sooner
    const k = 1 / (etaNo + off);
    const p = g.parts || { vp: g.vp, prod: 0, horizon: 0, win: 0 };
    if (g.type === "dev") dims.devCards += p.vp * k;
    else if (g.type === "road") { dims.expansion += Math.min(2, p.vp) * k; dims.awareness += Math.max(0, p.vp - 2) * k; }
    else dims.expansion += p.vp * k;
    dims.placement += p.prod * k;
    dims.awareness += (p.horizon + p.win) * k;
    return dims;
  },

  /** v0.89 display only: the whole road route behind `_aiRoadReach`'s distance to `nodeId`. The same 0-1 BFS
   *  (same order, own roads free) with a parent link per node, so the route has dist[nodeId] new roads and
   *  starts with reach.first[nodeId]. New roads in build order; [] on its own roads; null out of reach.
   *  Never called by a bot move: `_aiRoadReach` itself is unchanged. */
  _aiReachPath(player, nodeId) {
    const nodes = this.geometry.nodes;
    const dist = new Array(nodes.length).fill(Infinity);
    const par = new Array(nodes.length).fill(null);
    const queue = [];
    this.getRoadNetworkNodes(player).forEach((n) => { dist[n] = 0; queue.push(n); });
    while (queue.length) {
      const u = queue.shift();
      const node = nodes[u];
      if (node.owner != null && node.owner !== player.id) continue;
      for (const edgeId of node.edgeIds) {
        const edge = this.geometry.edges[edgeId];
        if (edge.owner != null && edge.owner !== player.id) continue;
        if (this.sea && (edge.ship || this.sea.edgeKind(edgeId) === "sea")) continue;
        const v = edge.nodes[0] === u ? edge.nodes[1] : edge.nodes[0];
        const w = edge.owner === player.id ? 0 : 1;
        if (dist[u] + w >= dist[v]) continue;
        dist[v] = dist[u] + w;
        par[v] = { u, e: edgeId, w };
        if (w) queue.push(v);
        else queue.unshift(v);
      }
    }
    if (!Number.isFinite(dist[nodeId])) return null;
    const out = [];
    for (let v = nodeId, guard = 0; par[v] && guard < nodes.length; guard += 1) { if (par[v].w) out.push(par[v].e); v = par[v].u; }
    return out.reverse();
  },

  /** v0.89 display only: reach as an extra layer on a plan. Every settlement spot in reach (plan.spots, same
   *  order and rank) with its roads, turns to afford (the real _aiEta, the plan's own value for planned spots)
   *  and the closest rival that needs fewer roads (one _aiRoadReach per opponent); `out`: free spots that
   *  are out of reach or blocked. */
  _aiReachInfo(player, plan) {
    const g = this.geometry;
    if (!plan || !plan.spots || this.piecesLeft(player, "settlement") <= 0) return null;
    const rivals = this.players.filter((p) => p.id !== player.id).map((p) => ({ p, r: this._aiRoadReach(p) }));
    const goalEta = new Map(plan.goals.filter((x) => x.type === "settlement" && x.via !== "ship").map((x) => [x.nodeId, x.eta]));
    const spots = plan.spots.map((s) => {
      const cost = { ...COST.settlement };
      cost.wood += s.d; cost.brick += s.d;
      const eta = goalEta.has(s.nodeId) ? goalEta.get(s.nodeId) : this._aiEta(cost, player.resources, plan.incTurn, plan.rates);
      let rival = null;
      // v0.92: a real race only: the rival needs strictly fewer roads (on a tie this bot builds first: it is deciding now)
      rivals.forEach(({ p, r }) => { const d = r.dist[s.nodeId]; if (d < s.d && (!rival || d < rival.d)) rival = { pid: p.id, d }; });
      return { id: s.nodeId, d: s.d, h: s.h, eta, rival };
    });
    const inReach = new Set(spots.map((s) => s.id));
    // (v0.89 polish) × only near the player: free spots within 4 plain hops of its network that the bot
    // can't plan for (too many roads, or a rival's town / road in the way)
    const hop = new Array(g.nodes.length).fill(Infinity), q = [];
    this.getRoadNetworkNodes(player).forEach((n) => { hop[n] = 0; q.push(n); });
    while (q.length) { const u = q.shift(); if (hop[u] >= 4) continue; g.nodes[u].neighbors.forEach((m) => { if (hop[m] > hop[u] + 1) { hop[m] = hop[u] + 1; q.push(m); } }); }
    const out = [];
    g.nodes.forEach((n) => {
      if (inReach.has(n.id) || !(hop[n.id] <= 4) || n.structure != null || n.neighbors.some((m) => g.nodes[m].structure != null)) return;
      if (this.sea && !n.adjacentHexes.some((h) => g.hexes[h] && g.hexes[h].resource !== "sea")) return;
      out.push(n.id);
    });
    return { spots, out };
  },

  /** v0.89: "+2 roads · ~4 turns" (the same words in the lab list, the steps and the in-game card). */
  _reachText(s) {
    const roads = s.d ? `+${s.d} road${s.d > 1 ? "s" : ""}` : "on its roads";
    const t = s.eta < 0.05 ? "can build now" : `~${Math.max(1, Math.round(s.eta))} turn${Math.round(s.eta) > 1 ? "s" : ""}`;
    return `${roads} · ${t}`;
  },

  _rivalText(s) {
    if (!s.rival) return "";
    const p = this.players[s.rival.pid];
    return `${p.name}: ${s.rival.d ? `${s.rival.d} road${s.rival.d > 1 ? "s" : ""} away` : "on its roads"}`;
  },

  _aiPlanSnap(player, plan) {
    const hand = { ...player.resources };
    return {
      hand, plan, spots: plan.spots,
      dims: new Map(plan.goals.map((g) => [g, this._aiGoalDims(player, plan, g, hand)])),
      pieces: { s: new Set(player.settlements), c: new Set(player.cities), r: new Set(player.roads) },
    };
  },

  /** A plan as analysis data: chosen goal highlighted, its spot/road on the board, the other goals as alternatives. */
  _aiPlanDecision(player, snap, goal, act) {
    const plan = snap.plan;
    const nodes = (snap.spots || []).map((s) => ({ id: s.nodeId, s: s.h }));
    const edges = [];
    const cities = [];
    plan.goals.forEach((g) => {
      if (g.edge != null && !edges.some((e) => e.id === g.edge)) edges.push({ id: g.edge, s: g.score });
      if (g.type === "city") cities.push({ id: g.nodeId, s: g.score });
    });
    const pick = {};
    if (goal) {
      if (goal.type === "settlement" && goal.dist > 0) { pick.edge = goal.edge; pick.node = goal.nodeId; }
      else if (goal.type === "settlement") pick.node = goal.nodeId;
      else if (goal.type === "city") pick.city = goal.nodeId;
      else if (goal.type === "road") pick.edge = goal.edge;
    }
    let title = goal ? goal.label : "Ship move";
    let note = goal ? (goal.eta === 0 ? "Affordable now" : `~${fmt(goal.eta)} turns away`) : "";
    if (act === "bank") {
      const d = {};
      R5.forEach((r) => { d[r] = player.resources[r] - snap.hand[r]; });
      const gave = R5.filter((r) => d[r] < 0).map((r) => `${-d[r]} ${RES_LABEL[r]}`).join(" + ");
      const got = R5.filter((r) => d[r] > 0).map((r) => `${d[r]} ${RES_LABEL[r]}`).join(" + ");
      title = "Bank trade";
      note = gave ? `${gave} → ${got} · for ${goal.label}` : `Toward ${goal.label}`;
    } else if (act === "side") note = "Side build: doesn't delay the plan";
    else if (act === "end") { title = "Ends turn"; note = goal ? `Saving for ${goal.label}${goal.eta ? ` (~${fmt(goal.eta)} turns)` : ""}` : "Nothing to build"; }
    else if (goal && goal.type === "settlement" && goal.dist > 0) title = `Road → ${goal.label.replace(/ \(.*\)/, "")}`;
    return {
      kind: "plan", pid: player.id, title, score: goal ? goal.score : null, dims: goal ? snap.dims.get(goal) : dims0(), steps: snap.steps || null,
      alts: plan.goals.filter((g) => g !== goal).slice(0, 3).map((g) => ({ label: g.label.replace(/ \(\+(\d) roads?\)/, " +$1r").replace("Development card", "Dev card"), score: g.score })),
      note, nodes, edges, cities, pick,
    };
  },

  _aiNotePlan(player, snap, goal, act) { this._aiNote(this._aiPlanDecision(player, snap, goal, act)); },

  _aiNoteEnd(player) {
    if (player.strategy?.policy === "rules") { const d = this._rulesDecision(player, this._rulesCheck(player)); d.steps = this._aiStepsNow("build", player); this._aiNote(d); return; } // v0.87 Simple
    const plan = this._aiPlan(player);
    const snap = this._aiPlanSnap(player, plan);
    snap.steps = this._aiStepsNow("build", player);
    this._aiNote(this._aiPlanDecision(player, snap, plan.goals[0] || null, "end"));
  },

  // Beginner-style fixed order (expansion "simple"): what each action compared
  _aiSimpleSnap(player, kind) {
    const snap = { hand: { ...player.resources }, s: new Set(player.settlements), c: new Set(player.cities), r: new Set(player.roads), cands: [] };
    if (kind === "settlement" && has(player.resources, COST.settlement)) {
      snap.cands = this.getBuildableSettlementNodes(player).map((c) => ({ id: c.nodeId, s: c.score }));
      let best = null;
      snap.cands.forEach((c) => { if (!best || c.s > best.s) best = c; });
      if (best) snap.best = { id: best.id, dims: this._nodeDims(player, best.id).dims };
    }
    if (kind === "city" && has(player.resources, COST.city)) {
      snap.cands = [...player.settlements].map((id) => ({ id, s: this.geometry.nodes[id].adjacentHexes.reduce((a, h) => a + (DICE[this.geometry.hexes[h].number] || 0) / 6, 0) }));
    }
    if (kind === "road" && has(player.resources, COST.road)) {
      this.geometry.edges.forEach((e) => {
        if (!this.canBuildRoad(player, e.id, { free: false })) return;
        snap.cands.push({ id: e.id, s: Math.max(...e.nodes.map((n) => this.getNodeProductionScore(n, player))) });
      });
    }
    return snap;
  },

  _aiNoteSimple(player, kind, snap) {
    const dims = dims0();
    const newNode = [...player.settlements].find((n) => !snap.s.has(n));
    const newCity = [...player.cities].find((n) => !snap.c.has(n));
    const newEdge = [...player.roads].find((e) => !snap.r.has(e));
    const others = (id) => snap.cands.filter((c) => c.id !== id && Number.isFinite(c.s)).sort((a, b) => b.s - a.s).slice(0, 3);
    let d = { kind: "simple", pid: player.id, title: kind, score: null, dims, alts: [], note: "Fixed order: builds what it can afford" };
    if (kind === "settlement" && newNode != null) {
      const c = snap.cands.find((x) => x.id === newNode);
      if (snap.best?.id === newNode) Object.assign(dims, snap.best.dims); // split read before building
      d = { ...d, title: "Settlement", score: c ? c.s : null, nodes: snap.cands.map((x) => ({ id: x.id, s: x.s })), pick: { node: newNode },
        alts: others(newNode).map((x) => ({ label: `Spot on ${this._spotLabel(x.id)}`, score: x.s, focus: { node: x.id } })) };
    } else if (kind === "city" && newCity != null) {
      const c = snap.cands.find((x) => x.id === newCity);
      dims.placement = c ? c.s : 0;
      d = { ...d, title: "City", score: c ? c.s : null, cities: snap.cands.map((x) => ({ id: x.id, s: x.s })), pick: { city: newCity },
        alts: others(newCity).map((x) => ({ label: `City on ${this._spotLabel(x.id)}`, score: x.s, focus: { city: x.id } })) };
    } else if (kind === "road" && newEdge != null) {
      const c = snap.cands.find((x) => x.id === newEdge);
      dims.expansion = c && Number.isFinite(c.s) ? c.s : 0;
      d = { ...d, title: this._roadLabel(player, newEdge), score: c && Number.isFinite(c.s) ? c.s : null, edges: snap.cands.filter((x) => Number.isFinite(x.s)).map((x) => ({ id: x.id, s: x.s })), pick: { edge: newEdge },
        alts: others(newEdge).map((x) => ({ label: this._roadLabel(player, x.id), score: x.s, focus: { edge: x.id } })) };
    } else if (kind === "dev") {
      dims.devCards = 1;
      d = { ...d, title: "Development card", note: "Buys a card with spare cards" };
    } else if (kind === "bank") {
      const delta = {};
      R5.forEach((r) => { delta[r] = player.resources[r] - snap.hand[r]; });
      d = { ...d, title: "Bank trade", note: `${cardsText(Object.fromEntries(R5.map((r) => [r, Math.max(0, -delta[r])])))} → ${cardsText(Object.fromEntries(R5.map((r) => [r, Math.max(0, delta[r])])))}` };
    } else if (kind === "ship") d = { ...d, title: "Ship" };
    this._aiNote(d);
  },

  _aiStepUnframe() {
    const a = this.analysis;
    if (a?.stepPrevView) { Object.assign(this.view, a.stepPrevView); a.stepPrevView = null; this._viewChanged?.(); }
  },

  /** Steps for a decision noted without them (dev cards, trades, fixed-order builds): what it looked at → choice. */
  _aiGenericSteps(d) {
    // w111 what it chose is A, the next best B, C, D: the same letters in the list and on the board
    const S = [], where = d.pick && Object.values(d.pick).some((v) => v != null) ? d.pick : null, opts = d.alts?.length && where && d.alts.every((x) => x.focus) ? [{ label: where.node != null ? `Spot on ${this._spotLabel(where.node)}` : where.city != null ? `City on ${this._spotLabel(where.city)}` : d.title, score: d.score, focus: where, chosen: true }, ...d.alts].map((x, i) => ({ ...x, letter: "ABCD"[i] })) : null;
    const seen = { nodes: d.kind === "setupRoad" ? [] : d.nodes, cities: d.cities, edges: d.edges, hexes: d.hexes, ...(opts ? { noLabels: true, badges: opts.map((x) => ({ text: x.letter, ...x.focus, ...(x.chosen ? {} : { tone: "alt" }) })) } : {}) };
    const n = (seen.nodes?.length || 0) + (d.cities?.length || 0) + (d.edges?.length || 0) + (d.hexes?.length || 0);
    if (n) S.push({ title: "What it looked at", sub: `${n} candidate${n > 1 ? "s" : ""} on the board`, rows: [], overlay: { ...seen, badges: null } });
    if (d.offers?.length) S.push({ title: "Offers", sub: `${d.offers.length} considered`, rows: d.offers.slice(0, 4).map((o) => ({ label: `${cardsText(o.give)} → ${cardsText(o.get)}`, sub: o.skip ? "not closer" : o.answers.map((x) => `${this.players[x.pid].name} ${x.ok ? "✓" : x.ok === false ? "✗" : "?"}`).join(" · ") || "no taker", vt: "none" })), overlay: {} });
    if (opts) S.push({ title: "Options", sub: "with the score of each", rows: opts.map((x) => ({ letter: x.letter, label: x.label, v: x.score, vt: Number.isFinite(x.score) ? "score" : "none", chosen: !!x.chosen, focus: x.focus })), overlay: seen });
    else if (d.alts?.length) S.push({ title: "Next best", sub: "what it passed on", rows: d.alts.map((x) => ({ label: x.label, v: x.score, vt: Number.isFinite(x.score) ? "score" : "none", bar: x.score })), overlay: seen });
    S.push({ title: "Choice", sub: opts ? `A · ${opts[0].label}` : d.title, text: d.note || "", rows: [], overlay: { ...seen, ...(opts ? { badges: [seen.badges[0]] } : {}), pick: d.pick || {}, focus: where } });
    return S;
  },

};

export const LabCore = {
  _labBoot(mode) {
    this.labMode = mode;
    this.home?.close();
    this.onboarding?.close();
    this._cancelPendingWork();
    this.onboardingHold = true; // no bot moves, no saving
    this.uiPaused = true;
    this.analysis.on = false;
    if (mode === "sim") this._labSimStubs();
  },

  _labSettings(o) {
    const H = this.constructor.labHelpers;
    // v1.99.8: the lab plays every mode the app has: o.mode "classic" | "rush", o.board = the map ("island" | "seafarers" | "lake" | "isthmus" | "shape" | "randsea"),
    // o.map = the layout ("random" | "balanced" | "beginner"), o.dice, o.players (2-6; normalizeSettings keeps Seafarers and the map shapes at 4 at most)
    return H.normalizeSettings({ ...H.DEFAULT_SETTINGS, mode: o.mode === "rush" ? "rush" : "classic", dice: o.dice || "random", map: o.map || "random", numBots: (o.players || 4) - 1,
      board: o.board || (o.sea ? "seafarers" : "island"), botStyleMode: "all", allPreset: "intermediate", allStrategy: { ...H.AI_PRESETS.intermediate } });
  },

  // ── headless quick games (sim iframe) ──
  _labSimStubs() {
    const noop = () => {};
    ["render", "drawCanvasScene", "showResourceGainToasts", "_showStealAnimation", "_animateTradeCards", "_showDevCardPopup",
      "showGameOverOverlay", "pushToast", "saveToStorage", "_queueSave", "scheduleAiTurnsUntilHuman", "_renderAnalysis", "requestBoardDraw",
      "_animateCardDeal", "animateResourceGain", "_flashPrompt"].forEach((k) => { this[k] = noop; });
    this.sfx = new Proxy({}, { get: () => noop });
    this.detachPresentation({ keepLog: true, keepStats: true }); // no sound or animation: the lab keeps its journal and its statistics (v1.96 recorded them)
    this._later = (fn) => { fn(); return 0; };
    // v0.87: no board art in the headless frame (it re-baked the island for every game: ~150 ms of
    // main-thread work per tournament game, which froze the lab page)
    this.boardRenderer = null;
    const addLog = this.addLog.bind(this);
    this.addLog = (t, m) => { if (this.logEntries.length > 300) this.logEntries.splice(0, 200); return addLog(t, m); };
  },

  /** Start one headless game. `strategy`: one per seat (v0.87 tournaments), or one for seat 0 with the
   *  others Intermediate. `o.seed`: the game's own random stream (board, dice, deck: v0.87 common random
   *  numbers, so two tournament runs play the same boards); this iframe only plays lab games. */
  _labSimStart(strategy, o = {}) {
    // step 4 (opt-in, experimental): o.host = the module src/bots/index.js; every seat is then a Bot and the game is played by the bot host loop (same game to the move, ~40% slower)
    this._labHost = o.host && o.mode !== "rush" ? o.host.labSession(this, strategy, o) : null; // (Rush has no turns: the host loop is a turn loop)
    if (this._labHost) return true;
    if (o.seed != null) Math.random = mulberry32(Number(o.seed) >>> 0);
    this.settings = this._labSettings(o);
    if (this.settings.mode === "rush") this._startRush = this._labRushStart; else delete this._startRush; // v1.99.8 Rush: the game's clock runs on timers; the lab plays it by roll intervals
    // v0.90: every seat gets its own bot BEFORE set-up starts (until v0.89 the seats placing ahead of seat 0
    // made their first set-up pick as Intermediate). `o.agents`: the Master search per seat (Web Worker only).
    this.onboardingHold = true;
    this.resetGame(); // set-up runs synchronously below (timers are immediate in sim mode)
    const I = this.constructor.labHelpers.AI_PRESETS.intermediate;
    this.players.forEach((p, i) => { p.isHuman = false; p.strategy = Array.isArray(strategy) ? { ...(strategy[i] || I) } : i === 0 ? { ...strategy } : { ...I }; p.agent = o.agents?.[i] || null; });
    this.onboardingHold = false;
    if (this.setupPhase) { this.setupAction = null; this.processSetupQueue(); }
    this._labSim = { guard: 0 };
    return true;
  },

  /** v1.99.8 Rush without timers: the state _startRush builds, minus its clock, bot ticks and DOM. */
  _labRushStart() {
    const n = this.players.length;
    this.rush = { rollNo: 0, remainingMs: this.settings.rushInterval * 1000, clockMs: 0, ready: [], robberOrder: this.setupQueue.slice(0, n), robberIdx: 0, paused: false, seven: null, offers: [], offeredBy: [], declined: [] };
    this.currentPlayerIndex = 0;
    this.turn = 0;
    this.phase = "main";
    this._botTicks = new Map();
  },

  /** Rush, `n` roll intervals: in each every bot makes its moves (the real game gives a bot a move every 1-2 s of an 8 s interval: up to RUSH_PASSES), then the dice roll
   *  (a 7: discards and the robber, settled at once). Same seed, same game. { done, winner, turns (= rolls) }. */
  _labRushStep(n) {
    const RUSH_PASSES = 6, s = this._labSim;
    for (let k = 0; k < n && !this.winner; k += 1) {
      if (s.guard++ > 2500 || this.rush.rollNo > 300) return { done: true, winner: null, turns: this.rush.rollNo };
      for (let pass = 0; pass < RUSH_PASSES && !this.winner; pass += 1) {
        let acted = false;
        for (const p of this.players) {
          if (this.winner) break;
          if (this._rushBotAct(p)) { acted = true; this._rushAfterAction(p); }
        }
        if (!acted) break;
      }
      if (this.winner) break;
      this._rushRoll();
    }
    return { done: !!this.winner, winner: this.winner ? this.winner.id : null, turns: this.rush.rollNo };
  },

  /** Run up to `n` turns; { done, winner (seat or null), turns }. */
  _labSimStep(n = 40) {
    if (this._labHost) return this._labHost.step(n);
    if (this.rush) return this._labRushStep(n);
    const s = this._labSim;
    for (let k = 0; k < n && !this.winner; k += 1) {
      if (s.guard++ > 2500 || this.turn > 250) return { done: true, winner: null, turns: this.turn };
      if (this.phase === "sbp") { this._sbpRun(); continue; }
      const p = this.currentPlayer;
      if (this.phase === "pre_roll") {
        this.maybePlayKnightBeforeRoll(p);
        this.executeRollPhase(p);
      }
      if (this.winner) break;
      if (this.phase === "main") this.executeAiMainPhase(p);
      if (this.winner) break;
      this.endTurn();
    }
    return { done: !!this.winner, winner: this.winner ? this.winner.id : null, turns: this.turn };
  },

};
