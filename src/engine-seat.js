// The new engine as an extra bot at the table (a test: nobody gets it without choosing it). The worker and the engine's files are loaded only in a game
// with such a seat. The kill switch ?engine=0 (src/bots/registry.js engineFlag): installEngineSeat() returns at once and no method is wrapped.
//
// A seat with the policy "engine" has EVERY choice made by src/engine/worker.js, one question at a time: start spots and roads, the Knight before the
// roll, its own turn (builds, bank, cards, offers), discards, the robber and its victim, card picks, answers to offers and counter-offers.
//   * Time limit per choice (LIMIT). Past it the worker is stopped and the Hard bot makes that choice; counted per kind (stats). After MAX_FELL in a row
//     Hard plays the rest of the game and the page says so.
//   * The engine reads this turn's trades and bought cards from a public log the app does not have: kept here (E.log), saved with the game. The answers
//     its own offers got in this game (E.heard) are kept too.
//   * Classic turn play with 3 or 4 players only; in any other game such a seat becomes a Super Expert+.
import { redact, presetStrategies } from "./sim/index.js";
import { engineFlag } from "./bots/registry.js";
import { BOT_PROFILES } from "./bot-profiles.js";
import { engineCovers } from "./bot-profile-ui.js";
import { CURRENT } from "./engine/versions.js";
import { isNL } from "./i18n.js";

const RES = ["wood", "brick", "sheep", "wheat", "ore"];
export const LIMIT = { setupSettlement: 20000, main: 10000, default: 8000 }; // ms
const LOAD_LIMIT = 30000, MAX_FELL = 3, MAX_STEPS = 24, GAP_MS = 120;
const ASK_MS = 8000, ASK_LEAST = 3000; // a person's time for ALL offers of one turn of this bot together (one offer of any bot has 8 s); with less than ASK_LEAST left nobody asks again this turn: that counts as a no
const full = (h) => Object.fromEntries(RES.map((r) => [r, h?.[r] || 0]));
const clean = (h) => Object.fromEntries(RES.filter((r) => h?.[r]).map((r) => [r, h[r]]));
const same = (a, b) => RES.every((r) => (a?.[r] || 0) === (b?.[r] || 0));
const has = (p, h) => RES.every((r) => p.resources[r] >= (h?.[r] || 0));
const count = (h) => RES.reduce((a, r) => a + (h?.[r] || 0), 0);
const say = (en, nl) => (isNL() ? nl : en);

// ── the worker ──
const W = { w: null, ready: null, seq: 0, waiting: new Map(), loadMs: null };
function start() {
  if (W.ready) return W.ready;
  W.ready = new Promise((resolve) => {
    let w; const t0 = performance.now(), fail = () => { clearTimeout(t); if (W.w === w) stop(); resolve(null); };
    const t = setTimeout(() => fail(), LOAD_LIMIT);
    try { w = W.w = new Worker(new URL("./engine/worker.js?v=2232", import.meta.url), { type: "module" }); } catch (_) { clearTimeout(t); W.ready = null; resolve(null); return; }
    w.onmessage = (e) => {
      if (e.data.type === "ready") { clearTimeout(t); W.loadMs = Math.round(performance.now() - t0); resolve(w); return; }
      const f = W.waiting.get(e.data.id); if (f) { W.waiting.delete(e.data.id); f(e.data); }
    };
    w.onerror = (e) => { console.warn("engine worker failed", e.message || e); fail(); };
  });
  return W.ready;
}
/** End the worker (a choice cannot be stopped any other way); every open question gets no answer. The next question starts a new one. */
function stop() { try { W.w?.terminate(); } catch (_) { /* gone */ } W.w = W.ready = null; const open = [...W.waiting.values()]; W.waiting.clear(); open.forEach((f) => f(null)); }
async function request(msg, limit) {
  const w = await start(); if (!w) return { why: "load" };
  return new Promise((resolve) => {
    const id = ++W.seq; let t = 0;
    W.waiting.set(id, (r) => { clearTimeout(t); if (r?.type === "error") console.warn("engine:", r.message); resolve(r?.type === "choice" ? r : { why: r ? "error" : "stopped" }); });
    t = setTimeout(() => { if (!W.waiting.delete(id)) return; stop(); start(); resolve({ why: "time" }); }, limit);
    w.postMessage({ ...msg, id });
  });
}

// ── what is kept per game ──
let made = 0; // (no Math.random here: a game without this bot must draw exactly the same luck as before)
const fresh = () => ({ gid: `${Date.now()}-${++made}`, v: CURRENT, seq: 0, log: [{ a: { type: "endTurn" } }], offers: [], heard: {}, stats: {}, done: [], inRow: 0, off: false });
const E = (g) => (g._eng ||= fresh());
const isSeat = (p) => !!p && !p.isHuman && p.strategy?.policy === "engine";
const covered = (g) => !g.labMode && !g._labSim && !g._replay && engineCovers(g);
const live = (g, p) => isSeat(p) && covered(g) && !E(g).off && typeof Worker !== "undefined";
const anyLive = (g) => g.players?.some((p) => live(g, p));

/** One choice. Resolves with the worker's answer, or null: Hard decides. A game that is gone meanwhile gets no answer at all. */
function ask(g, kind, player, extra = {}, busy = true) {
  const e = E(g), gen = g.gameGen, { state, trk } = redact(g, player.id), t0 = performance.now(), limit = window.__engineLimit ?? LIMIT[kind] ?? LIMIT.default;
  delete state.eng;
  const was = { t: g.turn, ts: g.turnSerial, seat: player.id, kind, hand: RES.map((r) => player.resources[r]), ...(extra.offer ? { offer: extra.offer } : {}) };
  if (busy) { g._masterBusy = { pid: player.id, kind, t0, cap: 1000, super: true }; try { g.renderLog(); g.renderStatusAndControls(); } catch (_) { /* no screen */ } g._thinkTick(true); }
  return new Promise((resolve) => request({ type: "choose", game: e.gid, kind, seat: player.id, state, trk, turnSerial: g.turnSerial, log: e.log, seq: e.seq, heard: e.heard[player.id] || [], ...extra }, limit).then((r) => {
    if (gen !== g.gameGen) return;
    const ms = Math.round(performance.now() - t0), s = (e.stats[kind] ||= { n: 0, ms: 0, max: 0, own: 0, ownMax: 0, fell: 0, why: {} }), ok = !!r.acts?.length;
    s.n++; s.ms += ms; s.max = Math.max(s.max, ms);
    if (ok) { s.own += r.ms; s.ownMax = Math.max(s.ownMax, r.ms); } // (the worker's own time, without the wait for it)
    if (ok) e.inRow = 0; else fell(g, kind, r.why);
    e.done.push({ ...was, ms, limit, ...(ok ? { own: Math.round(r.ms), acts: r.acts } : { hard: r.why }) }); // one line per choice, for the player's own export
    if (busy) { g._masterBusy = null; g._thinkTick(false); try { g.renderLog(); g.renderStatusAndControls(); } catch (_) { /* no screen */ } }
    resolve(ok ? r : null);
  }));
}
function fell(g, kind, why) {
  const e = E(g), s = (e.stats[kind] ||= { n: 0, ms: 0, max: 0, own: 0, ownMax: 0, fell: 0, why: {} });
  s.fell++; s.why[why] = (s.why[why] || 0) + 1;
  if (++e.inRow >= MAX_FELL && !e.off) { e.off = true; g.pushToast?.(say("The new engine is too slow here: the Hard bot plays on for it.", "De nieuwe engine is hier te traag: de bot Moeilijk speelt voor hem verder."), "important"); }
}
/** This game's choices: { kinds, choices, fell, off, loadMs } (shown nowhere by the app itself; the preview and the tests read it). */
export function engineStats(g) { const e = E(g), k = Object.values(e.stats); return { version: e.v, kinds: e.stats, choices: k.reduce((a, s) => a + s.n, 0), fell: k.reduce((a, s) => a + s.fell, 0), off: e.off, loadMs: W.loadMs, done: e.done }; }

// ── the public log of this turn ──
const note = (g, a) => E(g).log.push({ a });
function noteOffer(g, from, to, give, want) { const e = E(g), id = ++e.seq; note(g, { actor: from, type: "offerTrade", to, give: clean(give), want: clean(want) }); e.offers.push({ id, from, to, give: clean(give), want: clean(want) }); return id; }
const noteAnswer = (g, actor, offer, answer) => note(g, { actor, type: "respondTrade", offer, answer });
function noteCounter(g, actor, o, give, want) { const e = E(g), id = ++e.seq; note(g, { actor, type: "respondTrade", offer: o.id, answer: "counter", give: clean(give), want: clean(want) }); e.offers.push({ id, from: actor, to: [o.from], give: clean(give), want: clean(want), counterOf: o.id }); return id; }
function onEvent(g, ev) {
  if (!anyLive(g)) return;
  const e = E(g);
  if (ev.type === "turnEnded") { e.log = [{ a: { type: "endTurn" } }]; e.offers = []; e.no = null; }
  else if (ev.type === "devBought") note(g, { actor: ev.seat, type: "buyDev" });
  else if (ev.type === "traded") { // every closed deal, whoever made the offer
    const find = (from, by, give, want) => { const o = e.offers.filter((x) => x.from === from && x.to.includes(by) && same(x.give, give) && same(x.want, want)).pop(); if (o) noteAnswer(g, by, o.id, "accept"); return !!o; };
    if (!find(ev.seat, ev.partner, ev.gave, ev.got) && !find(ev.partner, ev.seat, ev.got, ev.gave)) { const id = noteOffer(g, ev.seat, [ev.partner], ev.gave, ev.got); noteAnswer(g, ev.partner, id, "accept"); }
  }
}
/** What partner q answered to an offer of this seat: the engine learns from it. */
const hear = (g, seat, per, q, yes) => { const x = per?.find((y) => y.q === q); if (x) (E(g).heard[seat] ||= []).push({ q, k: x.k, yes }); };
function swap(g, a, b, give, want) { // a hands over `give`, b `want`
  give = full(give); want = full(want);
  g._stTrade(a, b, give, want);
  RES.forEach((r) => { a.resources[r] += want[r] - give[r]; b.resources[r] += give[r] - want[r]; });
  g.emit({ type: "traded", seat: a.id, partner: b.id, gave: give, got: want, style: "api" });
}

export function installEngineSeat(Game) {
  // (the profile is there with the switch off too: a finished game against it stays in the list of games)
  BOT_PROFILES.engine ||= { ...BOT_PROFILES.superplus, label: "New engine (test)", tagline: "still being tested", win: null, acc: null, note: `Version ${CURRENT}. How strong it is against people has not been measured.`,
    style: "A new engine, still being tested. It plays every choice on into many possible futures and picks what wins most.",
    good: "It weighs building, trading, cards and the robber in one comparison.",
    weak: "It can think for some seconds, longest for the start spots. Only in Classic with 3 or 4 players: in other games Super Expert+ plays in its place.",
    trades: "Up to four offers of its own in a turn, at most one deal. It answers every offer you make.", robber: "It compares every hex and every victim.", cards: "It works them out together with the rest of its turn." };
  if (!engineFlag()) return;
  const P = Game.prototype, B = {};
  const wrap = (name, fn) => { const b = (B[name] = P[name]); P[name] = function (...a) { return fn.call(this, (...x) => b.apply(this, x), ...a); }; };

  // ── the game: start, save, load ──
  wrap("_installEventSubscribers", function (base) { base(); this.events.on("eng", (ev) => onEvent(this, ev)); });
  wrap("resetGame", function (base, ...a) { this._eng = fresh(); this._engWait = false; return base(...a); });
  wrap("serializeState", function (base) { const s = base(); if (!this._engBare && this.players.some(isSeat)) { const e = E(this); s.eng = { v: e.v, seq: e.seq, log: e.log, offers: e.offers, heard: e.heard, stats: e.stats, done: e.done, off: e.off }; } return s; });
  // the position kept before each move for the review does not need this log (it would hold all of it again, at every move)
  if (P._rvPre) wrap("_rvPre", function (base, ...a) { this._engBare = true; try { return base(...a); } finally { this._engBare = false; } });
  wrap("loadFromStorage", function (base, state = null) {
    let s = state; if (!s) try { const raw = this.host.local.getItem(this.constructor.STORAGE_KEY); s = raw && raw.includes('"eng"') ? JSON.parse(raw) : null; } catch (_) { s = null; }
    this._eng = { ...fresh(), ...(s?.eng ? JSON.parse(JSON.stringify(s.eng)) : {}) };
    if (!this._eng.v.split("+").includes(CURRENT)) this._eng.v += `+${CURRENT}`; // (a saved game goes on with the version of today: both are kept)
    this._engWait = false;
    const r = base(state); if (anyLive(this)) start(); return r;
  });
  const without = (g, fn) => { g._engBase = true; try { return fn(); } finally { g._engBase = false; } };
  wrap("_masterLive", function (base, p) { return (!this._engBase && live(this, p)) || base(p); });
  wrap("_masterWarm", function (base) {
    if (!this.labMode && !covered(this)) this.players.filter(isSeat).forEach((p) => { p.strategy = { ...presetStrategies().superplus }; });
    if (anyLive(this)) start();
    return without(this, base);
  });
  wrap("_masterPrefetch", function (base, p) { if (live(this, p)) { this._masterPre = null; return undefined; } return base(p); });

  // ── what the worker chose, read by the game's own functions while they carry it out ──
  const withPick = (g, pick, fn) => { g._engPick = pick; try { return fn(); } finally { g._engPick = null; g._masterRobberPick = null; } };
  wrap("_aiChooseVictim", function (base, p, victims) { const v = this._engPick?.victim; return v != null && victims.includes(v) ? v : base(p, victims); });
  wrap("chooseYearOfPlentyResources", function (base, p) { return this._engPick?.plenty || base(p); });
  wrap("chooseBestMonopolyResource", function (base, p) { return this._engPick?.monopoly || base(p); });
  wrap("chooseStrategicRoadEdge", function (base, p, free) { const L = this._engPick?.roads; if (!L) return base(p, free); const e = L.shift(); return e != null && this.canBuildRoad(p, e, { free: true }) ? e : null; });
  wrap("getBestRoadFromNode", function (base, p, node, out = null) { const s = this._engRoad; if (s && s.seat === p.id && s.node === node) { this._engRoad = null; if (this.canBuildRoad(p, s.edge, { free: true, setupNode: node })) return s.edge; } return base(p, node, out); });
  wrap("_autoDiscard", function (base, p, n) { const c = this._engDrop?.[p.id]; if (c && count(c) === n && has(p, c)) { const sel = full(c); this.payToBank(p, sel); return sel; } return base(p, n); });
  /** Play a card with the picks that came with it. */
  const playCard = (g, p, acts) => {
    const pick = { roads: null }, card = acts[0].card;
    if (card === "roadBuilding") pick.roads = [];
    for (const a of acts.slice(1)) {
      if (a.type === "moveRobber") pick.hex = a.hex;
      else if (a.type === "steal") pick.victim = a.victim;
      else if (a.type === "pick" && a.resource) pick.monopoly = a.resource;
      else if (a.type === "pick") pick.plenty = [...(pick.plenty || []), ...a.resources];
      else if (a.type === "build") pick.roads.push(a.edge);
    }
    return withPick(g, pick, () => { if (pick.hex != null) g._masterRobberPick = pick.hex; const ok = g.canPlayDevelopmentCard(p, card) && g.playDevelopmentCard(p, card) !== false; g.recomputeScores(); g.checkForWinner(p); return ok; });
  };

  // ── set-up ──
  wrap("_masterSetup", function (base, p) {
    if (!live(this, p)) return base(p);
    ask(this, "setupSettlement", p).then((r) => {
      const node = r?.acts[0].node, ok = node != null && this.canBuildSettlement(p, node, true);
      if (r && !ok) fell(this, "setupSettlement", "illegal");
      this._engRoad = ok && r.acts[1]?.edge != null ? { seat: p.id, node, edge: r.acts[1].edge } : null;
      this._aiSetupPlace(p, ok ? node : this.getBestInitialSettlementNode(p));
    });
    return true;
  });

  // ── before the roll ──
  wrap("autoPlayCurrentTurn", function (base) {
    const p = this.currentPlayer;
    if (this.winner || this.setupPhase || this.isRush() || this.phase !== "pre_roll" || !live(this, p) || this._aiDiceAnimating || this.pendingDiscard || this.pendingIncomingTrade || this._masterBusy || this._aiHeld() || this.analysis?.parked
      || this._robberInProgress() || this._engRolls === this.turnSerial || !this.canPlayDevelopmentCard(p, "knight")) return base();
    this._engRolls = this.turnSerial;
    ask(this, "preRoll", p).then((r) => {
      if (this.winner || this.currentPlayer !== p || this.phase !== "pre_roll") return;
      if (!r) this._engBase = true; // (Hard's own look at the Knight, inside the call below)
      try { if (r?.acts[0].type === "playDev") playCard(this, p, r.acts); else if (!r) this.maybePlayKnightBeforeRoll(p); } finally { this._engBase = false; }
      this.render();
      if (!this.winner) this.autoPlayCurrentTurn();
    });
    return undefined;
  });
  wrap("maybePlayKnightBeforeRoll", function (base, p) { return !this._engBase && live(this, p) ? false : base(p); });

  // ── a 7: discards, the robber ──
  wrap("resolveRobber", function (base, roller, reason) {
    const lim = this._discardLimit(), L = this.players.filter((p) => live(this, p) && count(p.resources) > lim);
    if (!L.length || this.isRush()) return base(roller, reason);
    this.robberBusy = true;
    const drop = {};
    return L.reduce((q, p) => q.then(() => { const due = [p, ...this.players.filter((x) => x !== p && !drop[x.id] && count(x.resources) > lim)].map((x) => ({ playerId: x.id, count: Math.floor(count(x.resources) / 2) })); return ask(this, "discard", p, { discards: due, roller: roller.id }).then((r) => { if (r) drop[p.id] = r.acts[0].cards; }); }), Promise.resolve()).then(() => {
      this.robberBusy = false; this._engDrop = drop;
      try { return base(roller, reason); } finally { this._engDrop = null; this.render(); }
    });
  });
  wrap("_masterRobber", function (base, p) {
    if (!live(this, p)) return base(p);
    this.robberBusy = true;
    return ask(this, "moveRobber", p).then((r) => {
      this.robberBusy = false;
      let hex = r?.acts[0].hex; if (hex == null || hex === this.robberHexId || !this._robberHexAllowed(hex, p)) { if (r) fell(this, "moveRobber", "illegal"); hex = this.chooseRobberHex(p); }
      withPick(this, { victim: r?.acts[1]?.victim }, () => this.moveRobberAndSteal(p, hex));
      this.render();
    });
  });

  // ── its own turn ──
  wrap("_masterMainPhase", function (base, player, skip = false) {
    if (!live(this, player)) return base(player, skipOf(this, player, skip));
    let steps = 0;
    const alive = () => !this.winner && this.currentPlayer === player && this.phase === "main";
    const finish = () => { this._masterBusy = null; this.recomputeScores(); this.checkForWinner(player); this._aiMainPhaseDone(player); };
    const later = (ms = GAP_MS) => { this._masterBusy = { pid: player.id, kind: "main" }; this._later(() => (this._aiHeld() && !this.winner ? this._aiPark(run) : run()), ms); };
    const hard = () => { this._masterBusy = { pid: player.id, kind: "main" }; if (this.maybePlayBestDevCard(player) || this._aiPlannedStep(player)) { this.render(); later(); } else finish(); }; // Hard's own next step
    const run = () => {
      if (this.winner) { finish(); return; }
      if (!alive()) { this._masterBusy = null; this.render(); return; }
      if (this._aiHeld()) { this._aiPark(run); return; }
      if (!live(this, player)) { hard(); return; } // (too slow: Hard plays on)
      if (steps++ >= MAX_STEPS) { finish(); return; }
      ask(this, "main", player).then((r) => {
        if (!alive()) { this._masterBusy = null; this.render(); return; }
        if (!r) { hard(); return; }
        const a = r.acts[0]; this._masterBusy = { pid: player.id, kind: a.type === "offerTrade" ? "trade" : "main" };
        if (a.type === "endTurn") { finish(); return; }
        if (a.type === "offerTrade") { offer(this, player, a, r.per).then(() => { this.render(); later(0); }); return; }
        const ok = a.type === "build" ? (a.piece === "road" ? this._aiBuildRoad(player, a.edge) : a.piece === "city" ? this.canBuildCity(player, a.node) && this.tryBuildCity(player, a.node) : this.tryBuildSettlement(player, a.node))
          : a.type === "buyDev" ? this.buyDevelopmentCard(player) : a.type === "tradeBank" ? this.performBankTrade(player, a.give, a.get) : a.type === "playDev" ? playCard(this, player, r.acts) : false;
        if (!ok) { fell(this, "main", "illegal"); hard(); return; }
        this.render(); later();
      });
    };
    run();
    return "async";
  });

  // ── offers ──
  /** Its own offer: the asked seats answer one after the other, the first yes closes it. */
  async function offer(g, p, a, per) {
    const to = a.to === "all" ? g.players.filter((q) => q !== p).map((q) => q.id) : a.to, id = noteOffer(g, p.id, to, a.give, a.want), give = full(a.give), want = full(a.want);
    for (const i of to) {
      const q = g.players[i]; let yes;
      if (g._isInteractive(q)) {
        const n = E(g).log.length, k = `${g.turnSerial}|${p.id}|${q.id}`, T = g._engAskT?.k === k ? g._engAskT : (g._engAskT = { k, left: ASK_MS, n: 0 });
        if (g.hotseat ? T.n > 0 : T.left < ASK_LEAST) { noteAnswer(g, i, id, "reject"); continue; } // (pass & play has no clock: one question a turn; not learned from, nobody said no)
        const said = B.showIncomingTrade.call(g, p, give, want, q), own = g.pendingIncomingTrade; T.n++;
        if (own && !g.hotseat && T.left < own.left) { own.left = own.ms = T.left; g._renderRushOffers(); }
        yes = (await said) === true; if (own && !g.hotseat) T.left = Math.min(T.left, own.left); if (g.winner) return; const counter = E(g).log.slice(n).some((x) => x.a.answer === "counter"); hear(g, p.id, per, i, yes && !counter); if (!yes) noteAnswer(g, i, id, "reject");
      }
      else if (live(g, q)) yes = await answer(g, p, give, want, q, { id, to, per });
      else { yes = has(q, want) && has(p, give) && B._aiTradeVerdict.call(g, q, give, want, p).ok; hear(g, p.id, per, i, yes); if (yes) swap(g, p, q, give, want); else noteAnswer(g, i, id, "reject"); }
      if (yes) return;
    }
  }
  /** Seat q (this engine) answers an offer of another bot; a yes, or a counter-offer the maker takes, is carried out. -> a deal was made */
  async function answer(g, from, give, want, q, { id = null, to = [q.id], per = null } = {}) {
    id ??= noteOffer(g, from.id, [q.id], give, want);
    const r = await ask(g, "respondTrade", q, { offer: { id, from: from.id, to, give: clean(give), want: clean(want) } });
    let a = r?.acts[0] || { answer: has(q, want) && B._aiTradeVerdict.call(g, q, full(give), full(want), from).ok ? "accept" : "reject" };
    if (a.answer === "counter" && !(has(q, a.give) && has(from, a.want))) a = r.fallback || { answer: "reject" };
    if (a.answer === "accept" && !(has(q, want) && has(from, give))) a = { answer: "reject" };
    hear(g, from.id, per, q.id, a.answer === "accept");
    if (a.answer === "accept") { swap(g, from, q, give, want); return true; }
    if (a.answer !== "counter") { noteAnswer(g, q.id, id, "reject"); return false; }
    const cid = noteCounter(g, q.id, { id, from: from.id }, a.give, a.want); let yes;
    if (live(g, from)) { const s = await ask(g, "respondTrade", from, { offer: { id: cid, from: q.id, to: [from.id], give: clean(a.give), want: clean(a.want), counterOf: id } }); yes = s?.acts[0].answer === "accept"; }
    else yes = B._aiTradeVerdict.call(g, from, full(a.give), full(a.want), q).ok;
    yes = yes && has(q, a.give) && has(from, a.want); hear(g, q.id, r.per, from.id, yes);
    if (yes) swap(g, q, from, a.give, a.want); else noteAnswer(g, from.id, cid, "reject");
    return yes;
  }
  // another bot's planner asks this seat: the question leaves the planner (which cannot wait) the way a question to a person does
  wrap("_aiTryPlayerTrade", function (base, ai, opts = {}, log = null) {
    if (opts.dry || this.__probing || live(this, ai) || !anyLive(this)) return base(ai, opts, log);
    this._engAsk = { from: ai.id, botsOnly: !!opts.botsOnly };
    try { return base(ai, opts, log); } catch (x) { if (x?.engAsk) return { type: "human", ...x.engAsk }; throw x; } finally { this._engAsk = null; }
  });
  wrap("_aiTradeVerdict", function (base, q, give, want, from) {
    const S = this._engSaid, A = this._engAsk;
    if (S && isSeat(q)) { const s = S.find((x) => x.q === q.id && same(x.give, give) && same(x.want, want)); return { ok: !!s?.ok, why: s?.ok ? "wants the deal" : "does not want it" }; }
    if (A && from?.id === A.from && live(this, q)) {
      const e = E(this), k = [from.id, q.id, ...RES.map((r) => `${give[r] || 0}:${want[r] || 0}`)].join("|"), no = (e.no ||= []);
      if (!has(q, want)) return { ok: false, why: "doesn't have the cards" };
      if (A.botsOnly || no.includes(k)) return { ok: false, why: "refused it already" }; // (a Trader's extra deals at the end of its turn cannot wait: a no)
      no.push(k); throw { engAsk: { fromPlayer: from, give, want, toPlayer: q } };
    }
    return base(q, give, want, from);
  });
  wrap("showIncomingTrade", function (base, from, give, want, to = this._me(), counterOf = null) {
    if (!live(this, to)) return base(from, give, want, to, counterOf);
    return answer(this, from, give, want, to).then((ok) => { if (!ok) this._engNo = `${this.turnSerial}|${from.id}`; return ok; });
  });
  /** After a no of this engine the asking bot may go on to its next partner (after a person's no it does not ask again). */
  const skipOf = (g, p, skip) => { if (!skip || g._engNo !== `${g.turnSerial}|${p.id}`) return skip; g._engNo = null; return false; };
  wrap("executeAiMainPhase", function (base, p, skip = false) { return base(p, skipOf(this, p, skip)); });

  // a person's offer: these seats think first, then the sheet shows every answer at once, as always
  wrap("_humanOfferNow", function (base, p, give, want, offerId) {
    const L = this.players.filter((q) => q !== p && live(this, q)); if (!L.length) return base(p, give, want, offerId);
    if (this._engWait) return undefined;
    this._engWait = true;
    const gen = this.gameGen, ts = this.turnSerial, bots = this.players.filter((q) => q !== p && !q.isHuman), id = noteOffer(this, p.id, bots.map((q) => q.id), give, want), said = [];
    this._tradeHint?.(say("Asking…", "Even vragen…"));
    (async () => {
      for (const q of L) {
        const r = await ask(this, "respondTrade", q, { offer: { id, from: p.id, to: bots.map((x) => x.id), give: clean(give), want: clean(want) } }, false);
        let a = r?.acts[0] || { answer: has(q, want) && B._aiTradeVerdict.call(this, q, give, want, p).ok ? "accept" : "reject" };
        if (a.answer === "counter" && !(has(q, a.give) && has(p, a.want))) a = r.fallback || { answer: "reject" };
        said.push({ q: q.id, give, want, ok: a.answer === "accept" && has(q, want), counter: a.answer === "counter" ? { player: q, give: full(a.give), want: full(a.want) } : null, per: r?.per });
      }
    })().finally(() => { if (gen === this.gameGen) this._engWait = false; }).then(() => {
      if (gen !== this.gameGen || this.winner || ts !== this.turnSerial || !this.api.hasOffer(offerId)) return;
      this._engSaid = said;
      try { base(p, give, want, offerId); } finally { this._engSaid = null; }
      const T = this._tradeAnswers; if (!T) return;
      T.responses.forEach((x) => { if (!x.accepts && x.player !== T.counter?.player) noteAnswer(this, x.player.id, id, "reject"); });
      if (T.counter) noteCounter(this, T.counter.player.id, { id, from: p.id }, T.counter.give, T.counter.want);
    });
    return undefined;
  });
  wrap("_generateCounterOffer", function (base, person, give, want) { const c = this._engSaid?.find((x) => x.counter && has(person, x.counter.want)); return c ? c.counter : base(person, give, want); });
  // a person's counter-offer to an offer of this engine
  wrap("_counterAllowed", function (base, src) {
    if (!live(this, src?.from)) return base(src);
    return !!src.to?.isHuman && !this.winner && !this.autoplayInterval && !src.raw.countered && src.raw.counterOf == null && count(src.to.resources) > 0 && count(src.from.resources) > 0;
  });
  wrap("_counterNow", function (base, id, give, want) {
    const src = this._counterSource(id); if (!src || !live(this, src.from)) return base(id, give, want);
    if (this._engWait) return undefined;
    this._engWait = true;
    const gen = this.gameGen, me = E(this).offers.filter((o) => o.from === src.from.id && same(o.give, src.give) && same(o.want, src.want)).pop() || { id: 0, from: src.from.id }, cid = noteCounter(this, src.to.id, me, give, want);
    ask(this, "respondTrade", src.from, { offer: { id: cid, from: src.to.id, to: [src.from.id], give: clean(give), want: clean(want), counterOf: me.id } }, false).then((r) => {
      this._engWait = false;
      if (gen !== this.gameGen || !this._counterSource(id)) return;
      const ok = has(src.from, want) && has(src.to, give) && (r ? r.acts[0].answer === "accept" : B._aiTradeVerdict.call(this, src.from, full(give), full(want), src.to).ok);
      if (!ok) noteAnswer(this, src.from.id, cid, "reject");
      this._engSaid = [{ q: src.from.id, give, want, ok }];
      try { base(id, give, want); } finally { this._engSaid = null; }
    });
    return undefined;
  });
  if (typeof window !== "undefined") window.__engineBot = { stats: () => engineStats(window.__colonistGame), limit: LIMIT };
}
