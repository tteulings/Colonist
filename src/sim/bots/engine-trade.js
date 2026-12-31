// Player trades for the search engine (branch claude/wip-engine-all): which offers and answers exist, in a cheap order. The SEARCH decides; nothing here
// accepts or refuses, and nothing here asks the Hard bot (no _aiTradeVerdict, no aiEvaluateTrade, no aiTryPlayerTrade). Not registered, not used by the app.
//
//   tradeOffers(g, seat, { info, max })        -> { list, generated, dropped, outside }   own offers in the main turn, best first
//   tradeAnswers(g, seat, offer, { info })     -> the same: accept, reject and counter-offers (`offer`: an open offer or its id)
//   approxAcceptChance(g, seat, deal, { to })  -> APPROXIMATION of "partner `to` says yes", only for when the tree cannot afford the partner's decision
//   turnTrades(g)                              -> this turn's offers and refusals (public), read from the engine's action log
// `g` is the game with its active engine (as decide() in engine-bot.js), or the engine itself. All of them are pure: no change to the game, no Math.random; the same position gives the same list.
//
// list[i] = { action, group, score, gain, partnerGain, pAccept, pHold, enables }   action: ready for engine.apply(); score: the order (roughly VP); the rest: why.
// group "all": to every partner that can still be asked (one that surely cannot pay, or refused it already, is left out of `to`); "one": to one partner.
// dropped = [{ why, n }], and list.length + sum(n) === generated: nothing disappears silently (detail: true also returns every dropped action with its reason);
// outside = what is not generated at all, in words.
//
// INFORMATION. info "seat" (default): a function of what `seat` may know: its own hand, the board, hand sizes, the bank (so the opponents' cards together),
// the public card tracker and the floors this seat knows. Partners' hands are `worlds` hands drawn from that by a fixed stream. info "all": the hands as
// they stand in the game, for a node of the tree where the hidden cards are already sampled (cheaper: one hand per partner). Never use it on the live game.
// A COUNTER-OFFER's legality depends on the maker's hidden hand (engine.isLegal refuses one the maker cannot pay): with info "seat" such an item says
// `certain: false`, and pHold is the chance that it is legal. Judge it with engine.isLegal in the sampled world, and be ready for a refusal on the live game.
import { RESOURCES as RES, COSTS, PIPS } from "../core/constants.js";
import { cleanHand } from "../core/actions.js";
import { mulberry32 } from "../core/state.js";

/** Every limit is a named option (pass any of them in the call's options). */
export const TRADE_OPTS = {
  info: "seat", max: Infinity,
  maxGive: 4, maxWant: 3,        // deals of up to 4 cards for up to 3
  fullGive: 2, fullWant: 2,      // up to 2:2 every deal; a larger one only when it makes a build possible now
  maxRefused: Infinity,          // no more offers this turn once so many of the seat's own were refused by everybody asked
  maxOffersPerTurn: 4,           // THE CAP: offers one seat may open in one turn (a deal that goes through counts too)
  maxDeals: Infinity,            // no more offers this turn once the seat has closed so many deals in it, an accepted counter-offer included (1: as Super Expert+ and Hard)
  refused: "dominated",          // a refused offer comes back: "exact" not the same one to the same partner | "dominated" nor one that is no better for that partner | "none" allowed
  maxCounters: 1,                // counters in one chain (offer -> counter -> ...); at the cap only accept / reject
  worlds: 16, seed: 0x7ade, detail: false, history: null,
  yes: null, yesTop: 60,         // yes(S, g, seat, q, give, want, own) -> { p, k }: a learned chance of a yes (engine-accept.js) in the place of the approximation, for the first yesTop deals of the order; null: the approximation
};

/** The value model behind the ORDER (not a decision): worth of the next builds in VP, discounted per round of waiting. Fitted: see tests/engine-trade.mjs. */
export const TRADE_VALUE = { settlement: 1.6, city: 1.7, development: 0.7, road: 0.25, longest: 1.5, decay: 0.75, second: 0.7, card: 0.03, over: 0.08,
  rival: 0.35, threat: 0.6, accK: 6, accOwn: 0.35, accBias: -0.5 };

/** The engine behind a game (or the engine itself). */
const engineOf = (x) => { const e = x.g && x.prompts ? x : x.__api?.active; if (!e) throw new Error("engine-trade: this game has no active engine"); return e; };
const N5 = [0, 1, 2, 3, 4];
const arr = (h) => RES.map((r) => (h && h[r]) || 0);
const total = (a) => a[0] + a[1] + a[2] + a[3] + a[4];
const keyOf = (a) => a[0] + 32 * (a[1] + 32 * (a[2] + 32 * (a[3] + 32 * a[4])));
const hand = (a) => { const o = {}; N5.forEach((i) => { if (a[i]) o[RES[i]] = a[i]; }); return o; };
const covers = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] >= b[2] && a[3] >= b[3] && a[4] >= b[4];
const COST = Object.fromEntries(Object.entries(COSTS).map(([k, c]) => [k, arr(c)]));
const plus = (a, b, k = 1) => a.map((x, i) => x + k * b[i]);

// ── what is on the table (public) ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** What seat p can build towards: production per round, bank rates and its targets [{ id, cost, worth, now }] (now: allowed as soon as the cards are there). */
function seatModel(g, p, V) {
  const G = g.geometry, inc = [0, 0, 0, 0, 0], n = g.players.length;
  const add = (nd, k) => G.nodes[nd].adjacentHexes.forEach((h) => { const x = G.hexes[h], i = RES.indexOf(x.resource); if (i >= 0 && x.number && h !== g.robberHexId) inc[i] += (k * n * (PIPS[x.number] || 0)) / 36; });
  p.settlements.forEach((nd) => add(nd, 1)); p.cities.forEach((nd) => add(nd, 2));
  // the nearest free building spot: 0, 1 or 2 roads away
  const mine = new Set([...p.settlements, ...p.cities]), free = (x) => G.nodes[x].structure == null && G.nodes[x].neighbors.every((m) => G.nodes[m].structure == null);
  p.roads.forEach((ed) => G.edges[ed].nodes.forEach((x) => mine.add(x)));
  let near = 9, edge = [...mine].filter((x) => G.nodes[x].owner == null || G.nodes[x].owner === p.id);
  let canRoad = false;
  const seen = new Set(mine);
  for (let d = 0; d <= 2 && near === 9; d++) {
    if (edge.some(free)) near = d;
    const next = [];
    for (const x of edge) for (const ed of G.nodes[x].edgeIds) {
      const E = G.edges[ed]; if (E.owner != null) continue;
      if (d === 0) canRoad = true;
      const y = E.nodes[0] === x ? E.nodes[1] : E.nodes[0];
      if (!seen.has(y) && (G.nodes[y].owner == null || G.nodes[y].owner === p.id)) { seen.add(y); next.push(y); }
    }
    edge = next;
  }
  const T = [], roads = canRoad ? g.piecesLeft(p, "road") : 0;
  if (near <= 2 && near <= roads && g.piecesLeft(p, "settlement") > 0) T.push({ id: "settlement", cost: plus(COST.settlement, COST.road, near), worth: V.settlement, now: near === 0 });
  if (p.settlements.size && g.piecesLeft(p, "city") > 0) T.push({ id: "city", cost: COST.city, worth: V.city, now: true });
  if (g.devDeck.length) T.push({ id: "development", cost: COST.development, worth: V.development, now: true });
  if (roads > 0) {
    T.push({ id: "road", cost: COST.road, worth: V.road, now: true });
    const holder = g.longestRoadHolder, hid = holder == null ? null : typeof holder === "object" ? holder.id : holder;
    const need = hid === p.id ? 9 : Math.max(5, ...g.players.filter((q) => q.id !== p.id).map((q) => (q.id === hid ? q.longestRoadLength + 1 : 0))) - p.longestRoadLength;
    if (need >= 1 && need <= 2 && need <= roads) T.push({ id: "longest", cost: plus([0, 0, 0, 0, 0], COST.road, need), worth: V.longest, now: need === 1 });
  }
  const rate = RES.map((r) => g.getPlayerTradeRate(p, r)), limit = g._discardLimit?.() ?? 7, memo = new Map();
  /** rounds until `cost` can be paid from h: production, and the bank for what is left over */
  const eta = (h, c) => {
    let a = -1;
    for (let t = 0; t <= 8; t++) {
      let lack = 0, conv = 0;
      for (let i = 0; i < 5; i++) { const x = h[i] + inc[i] * t - c[i]; if (x < 0) lack -= x; else conv += t === 0 ? Math.floor(x / rate[i]) : x / rate[i]; }
      const f = lack - conv;
      if (f <= 1e-9) return t === 0 ? 0 : t - 1 + Math.max(0.1, a > 0 ? a / (a - f) : 1);
      a = f;
    }
    return 8 + a;
  };
  /** worth of a hand: the best next build, then the best one after it from what is left */
  const value = (h) => {
    const k = keyOf(h), m = memo.get(k); if (m !== undefined) return m;
    let best = 0;
    for (const t of T) {
      const e1 = eta(h, t.cost), v1 = t.worth * V.decay ** e1, rest = h.map((x, i) => Math.max(0, x - t.cost[i]));
      let v2 = 0;
      for (const u of T) { if (u === t && t.id !== "development") continue; const w = u.worth * V.decay ** (e1 + eta(rest, u.cost)); if (w > v2) v2 = w; }
      if (v1 + V.second * v2 > best) best = v1 + V.second * v2;
    }
    const n5 = total(h), v = best + V.card * Math.min(n5, limit) - V.over * Math.max(0, n5 - limit);
    memo.set(k, v); return v;
  };
  return { p, T, value, inc, rate, near, enables: (h0, h1) => T.filter((t) => t.now && covers(h1, t.cost) && !covers(h0, t.cost)).map((t) => t.id) };
}

// ── hidden hands ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** hands[w][q]: the opponents' hands as `seat` may imagine them (info "seat"), or as they stand (info "all"). `holds`: { q, cards } shown by an open offer. */
function handsOf(g, seat, o, holds = null) {
  if (o.info === "all") return [g.players.map((p) => arr(p.resources))];
  if (o.info !== "seat") throw new Error(`engine-trade: unknown info ${o.info}`);
  const opp = g.players.filter((p) => p.id !== seat).map((p) => p.id), size = g.players.map((p) => total(arr(p.resources))); // sizes: public
  const pool = [0, 0, 0, 0, 0]; opp.forEach((q) => arr(g.players[q].resources).forEach((x, i) => { pool[i] += x; })); // their cards together: public (the bank and the own hand give it)
  const trk = g._aiTrkOut?.() || null;
  const fl = [], est = [];
  opp.forEach((q) => {
    const t = trk?.[q], f = (t?.fl && (t.fl.o?.[seat] || t.fl.p) || [0, 0, 0, 0, 0]).map((x) => Math.floor(x));
    if (holds && holds.q === q) holds.cards.forEach((x, i) => { f[i] = Math.max(f[i], x); });
    fl[q] = total(f) <= size[q] ? f : holds && holds.q === q ? holds.cards.slice() : [0, 0, 0, 0, 0];
    const e = { wood: t?.wood || 0, brick: t?.brick || 0, sheep: t?.sheep || 0, wheat: t?.wheat || 0, ore: t?.ore || 0 }, sum = total(arr(e)); // brought to the public hand size, as game-core _aiEstimate, on a copy
    if (sum > size[q] + 1e-9) RES.forEach((r) => { e[r] *= size[q] / sum; }); else if (sum < size[q] - 1e-9) g._aiSpread(g.players[q], size[q] - sum, e);
    est[q] = arr(e);
  });
  for (const i of N5) if (opp.reduce((a, q) => a + fl[q][i], 0) > pool[i]) opp.forEach((q) => { fl[q][i] = holds && holds.q === q ? Math.min(holds.cards[i], pool[i]) : 0; });
  const rnd = mulberry32(o.seed), out = [];
  for (let w = 0; w < o.worlds; w++) {
    const left = pool.slice(), H = g.players.map(() => null);
    opp.forEach((q) => { H[q] = fl[q].slice(); N5.forEach((i) => { left[i] -= fl[q][i]; }); });
    opp.forEach((_, k) => { // (the first to draw changes per world: the last one gets what is left)
      const q = opp[(k + w) % opp.length], h = H[q];
      for (let c = total(h); c < size[q]; c++) {
        let sum = 0; const x = N5.map((i) => { const v = left[i] > 0 ? Math.max(0.05, est[q][i] - h[i]) : 0; sum += v; return v; });
        let u = rnd() * sum, i = 0; while (i < 4 && (u >= x[i] || !x[i])) { u -= x[i]; i++; }
        while (left[i] <= 0) i = (i + 4) % 5; // (rounding at the end of the wheel)
        h[i]++; left[i]--;
      }
    });
    out.push(H);
  }
  return out;
}

// ── this turn's trades (public) ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Offers of the running turn from the engine's log: { made: [{ from, to, give, want, counterOf }], refused: [{ from, by, give, want }] }. A counter refuses the
 *  offer it answers. A partner the engine does not control answers inside the offer itself and leaves no answer in the log: such an offer, closed without a
 *  logged deal, counts as refused by those partners. A position loaded without its log knows nothing: pass `history` (this object) yourself. */
export function turnTrades(x) {
  const e = engineOf(x);
  const L = e._log || []; let i = L.length;
  while (i > 0 && L[i - 1].a.type !== "endTurn") i--;
  const T = L.slice(i).map((x) => x.a).filter((a) => a.type === "offerTrade" || a.type === "respondTrade" || a.type === "cancelOffer");
  let id = e._offerSeq - T.filter((a) => a.type === "offerTrade" || a.answer === "counter").length;
  const all = new Map(), deals = [];
  const open = (from, to, give, want, counterOf = null) => all.set(++id, { id, from, to, give: cleanHand(give), want: cleanHand(want), counterOf, no: new Set(), done: false });
  for (const a of T) {
    if (a.type === "offerTrade") { open(a.actor, a.to === "all" ? e.g.players.filter((p) => p.id !== a.actor).map((p) => p.id) : a.to.slice(), a.give, a.want); continue; }
    const o = all.get(a.offer); if (!o) continue;
    if (a.type === "cancelOffer" || a.answer === "accept") { o.done = true; if (a.answer === "accept") deals.push({ from: o.from, by: a.actor }); continue; }
    o.no.add(a.actor);
    if (a.answer === "counter") { o.done = true; open(a.actor, [o.from], a.give, a.want, o.id); }
  }
  const live = new Set((e._offers || []).map((o) => o.id)), made = [], refused = [];
  all.forEach((o) => {
    made.push({ id: o.id, from: o.from, to: o.to, give: o.give, want: o.want, counterOf: o.counterOf });
    o.to.forEach((q) => { if (o.no.has(q) || (!o.done && !live.has(o.id) && !e.controls(q))) refused.push({ from: o.from, by: q, give: o.give, want: o.want }); });
  });
  return { made, refused, deals };
}
/** Did `q` already refuse this deal (or one at least as good for q) from `from` this turn? */
const wasRefused = (R, mode, from, q, give, want) => mode !== "none" && R.some((r) => r.from === from && r.by === q && (mode === "exact" ? keyOf(r.g) === keyOf(give) && keyOf(r.w) === keyOf(want) : covers(r.g, give) && covers(want, r.w)));

// ── deals ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const SETS = []; // SETS[n]: every multiset of exactly n cards, as counts
const setsOf = (n) => (SETS[n] ||= (() => { const out = [], rec = (i, left, a) => { if (i === 4) { out.push([...a, left]); return; } for (let k = left; k >= 0; k--) rec(i + 1, left - k, [...a, k]); }; rec(0, n, []); return out; })());

/** The valuation shared by offers, counters and the acceptance stand-in. */
export function makeScorer(g, seat, o, holds) {
  const V = { ...TRADE_VALUE, ...(o.value || {}) }, P = g.players, me = arr(P[seat].resources), W = handsOf(g, seat, o, holds), M = P.map((p) => seatModel(g, p, V)), v0 = M[seat].value(me);
  const wp = g.winPoints || 10, danger = P.map((p) => V.rival + V.threat * Math.max(0, (p.publicVictoryPoints ?? p.victoryPoints) - (wp - 4)) / 4); // helping a seat near the win costs more
  const base = W.map((H) => P.map((p, q) => (q === seat ? v0 : M[q].value(H[q]))));
  return {
    me, W, M, P,
    own: (give, want) => { const h = me.map((x, i) => x - give[i] + want[i]); return { h, gain: M[seat].value(h) - v0, enables: M[seat].enables(me, h) }; },
    /** partner q: how often it can pay, how often it would like the deal, what the deal is worth to it when it does */
    partner: (q, give, want, gain) => {
      let hold = 0, yes = 0, pg = 0;
      for (let w = 0; w < W.length; w++) {
        const h = W[w][q]; if (!covers(h, want)) continue;
        hold++;
        const d = M[q].value(h.map((x, i) => x + give[i] - want[i])) - base[w][q], y = 1 / (1 + Math.exp(-(V.accK * (d - V.accOwn * Math.max(0, gain)) + V.accBias)));
        yes += y; pg += y * d;
      }
      return { q, hold: hold / W.length, p: yes / W.length, pg: yes > 0 ? pg / yes : 0, net: gain - danger[q] * Math.max(0, yes > 0 ? pg / yes : 0) };
    },
  };
}

const collect = () => { const why = new Map(), items = []; return { why, items, n: 0, drop(w, k, a) { this.n += k; why.set(w, (why.get(w) || 0) + k); if (a) items.push({ action: a(), why: w }); } }; };
const finish = (list, D, o, outside) => {
  list.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1));
  list.forEach((x) => { delete x.key; });
  const generated = list.length + D.n;
  if (list.length > o.max) { list.slice(o.max).forEach((x, i) => D.drop(`rank below max ${o.max}`, 1, o.detail ? () => x.action : null)); list.length = o.max; }
  return { list, generated, dropped: [...D.why].map(([why, n]) => ({ why, n })), ...(o.detail ? { droppedList: D.items } : {}), outside };
};
const outsideOf = (o) => `deals of more than ${o.maxGive} given or ${o.maxWant} asked cards; an offer to two of three partners`;
const mainPrompt = (e, seat) => e.prompts().find((p) => p.actor === seat && (p.kind === "main" || p.kind === "rushAny"));

/** Every deal of the option's sizes seen from `seat`, give cards it holds. visit(give, want, large) */
function eachDeal(me, o, visit) {
  for (let a = 1; a <= o.maxGive; a++) for (const give of setsOf(a)) {
    if (!covers(me, give)) continue;
    for (let b = 1; b <= o.maxWant; b++) for (const want of setsOf(b)) {
      if (N5.some((i) => give[i] && want[i])) continue;
      visit(give, want, a > o.fullGive || b > o.fullWant);
    }
  }
}

/** The seat's own offers now: each deal to one partner and to all of them (the partners that may be able to pay). */
export function tradeOffers(x, seat, options = {}) {
  const e = engineOf(x), o = { ...TRADE_OPTS, ...options }, g = e.g, D = collect(), list = [], out = outsideOf(o);
  if (!mainPrompt(e, seat)) return { ...finish(list, D, o, out), closed: "this seat cannot offer now" };
  const H = o.history || turnTrades(e), mine = H.made.filter((m) => m.from === seat && m.counterOf == null).length;
  if (mine >= o.maxOffersPerTurn) return { ...finish(list, D, o, out), closed: `the cap: ${mine} offers this turn (maxOffersPerTurn ${o.maxOffersPerTurn})` };
  if (o.maxDeals < Infinity) { const n = (H.deals || []).filter((d) => d.from === seat || d.by === seat).length; if (n >= o.maxDeals) return { ...finish(list, D, o, out), closed: `${n} deals closed this turn (maxDeals ${o.maxDeals})` }; }
  if (o.maxRefused < Infinity) { const lost = H.made.filter((m) => m.from === seat && m.counterOf == null && m.to.every((q) => H.refused.some((r) => r.from === seat && r.by === q && keyOf(arr(r.give)) === keyOf(arr(m.give)) && keyOf(arr(r.want)) === keyOf(arr(m.want))))).length; if (lost >= o.maxRefused) return { ...finish(list, D, o, out), closed: `${lost} offers refused this turn (maxRefused ${o.maxRefused})` }; }
  const S = makeScorer(g, seat, o, null), others = g.players.filter((p) => p.id !== seat).map((p) => p.id);
  const R = H.refused.map((r) => ({ from: r.from, by: r.by, g: arr(r.give), w: arr(r.want) })), pend = (e._offers || []).filter((x) => x.from === seat).flatMap((x) => x.to.map((q) => ({ from: seat, by: q, g: arr(x.give), w: arr(x.want) })));
  const groups = others.length + (others.length > 1 ? 1 : 0);
  eachDeal(S.me, o, (give, want, large) => {
    const mk = (to) => ({ actor: seat, type: "offerTrade", to, give: hand(give), want: hand(want) });
    const each = (w) => { if (o.detail) { others.forEach((q) => D.drop(w, 1, () => mk([q]))); if (groups > others.length) D.drop(w, 1, () => mk("all")); } else D.drop(w, groups); };
    const own = S.own(give, want);
    if (large && !own.enables.length) return each(`larger than ${o.fullGive}:${o.fullWant} and makes no build possible now`);
    const ok = [];
    for (const q of others) {
      const drop = (w) => D.drop(w, 1, o.detail ? () => mk([q]) : null);
      if (wasRefused(R, o.refused, seat, q, give, want)) { drop("this partner refused it this turn (or one at least as good for them)"); continue; }
      if (wasRefused(pend, "exact", seat, q, give, want)) { drop("this offer is still open"); continue; }
      const x = S.partner(q, give, want, own.gain);
      if (!x.hold) { drop(o.info === "all" ? "this partner cannot pay" : `this partner cannot pay in any of ${o.worlds} sampled hands`); continue; }
      ok.push(x);
    }
    const push = (to, xs, group) => {
      let miss = 1, sp = 0, net = 0, pg = 0, no = 1;
      xs.forEach((x) => { miss *= 1 - x.p; no *= 1 - x.hold; sp += x.p; net += x.p * x.net; pg += x.p * x.pg; });
      const p = 1 - miss; net = sp ? net / sp : own.gain; pg = sp ? pg / sp : 0;
      list.push({ ...(o.yes ? { redo: { xs, give, want, own } } : {}), action: mk(to), group, score: net > 0 ? p * net : net, gain: own.gain, partnerGain: pg, pAccept: p, pHold: 1 - no, enables: own.enables, key: `${keyOf(give)}/${keyOf(want)}/${to}` });
    };
    ok.forEach((x) => push([x.q], [x], "one"));
    if (groups > others.length) {
      if (ok.length < 2) D.drop("the offer to all is the offer to the one partner left (or to nobody)", 1, o.detail ? () => mk("all") : null);
      else push(ok.length === others.length ? "all" : ok.map((x) => x.q), ok, "all");
    }
  });
  if (o.yes) learn(S, g, seat, list, o);
  return finish(list, D, o, out);
}

/** The learned chance of a yes for the first deals of the order, and their order by it. The rest keep the approximation and come after them. per: [{ q, p, hold, k }] for each partner asked. */
function learn(S, g, seat, list, o) {
  list.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1)); const memo = new Map(), low = list.length > o.yesTop ? 1e3 : 0;
  list.forEach((x, i) => {
    const { xs, give, want, own } = x.redo; delete x.redo; if (i >= o.yesTop) { x.score -= low; return; }
    let miss = 1, sp = 0, net = 0;
    x.per = xs.map((y) => { const id = `${y.q}/${keyOf(give)}/${keyOf(want)}`; let z = memo.get(id); if (!z) memo.set(id, (z = o.yes(S, g, seat, y.q, give, want, own))); const p = Math.min(z.p, y.hold); miss *= 1 - p; sp += p; net += p * y.net; return { q: y.q, p, hold: y.hold, k: z.k }; });
    x.pAccept = 1 - miss; net = sp ? net / sp : own.gain; x.score = net > 0 ? x.pAccept * net : net;
  });
}

/** The answers to an open offer: accept (when payable), reject, and the counter-offers to its maker. accept and reject come first, always; then counters by order. */
export function tradeAnswers(x, seat, offer, options = {}) {
  const e = engineOf(x), o = { ...TRADE_OPTS, ...options }, g = e.g, D = collect(), list = [], out = `counters of more than ${o.maxGive} given or ${o.maxWant} asked cards`;
  const f = typeof offer === "object" ? offer : e._offers.find((x) => x.id === offer);
  if (!f || !f.to.includes(seat) || f.answered?.[seat]) return { ...finish(list, D, o, out), closed: "this offer does not wait for this seat" };
  const get = arr(f.give), pay = arr(f.want), mk = (answer, x) => ({ actor: seat, type: "respondTrade", offer: f.id, answer, ...x });
  const S = makeScorer(g, seat, o, { q: f.from, cards: get }), first = [];
  const can = covers(S.me, pay);
  // the maker showed it holds what it offers; only another deal in between can have changed that
  const makerCan = o.info === "all" ? covers(S.W[0][f.from], get) : total(arr(g.players[f.from].resources)) >= total(get);
  if (can && makerCan) { const x = S.own(pay, get); first.push({ action: mk("accept"), score: x.gain, gain: x.gain, enables: x.enables, certain: true }); }
  else D.drop(can ? "accept: the maker can no longer pay" : "accept: this seat cannot pay", 1, o.detail ? () => mk("accept") : null);
  first.push({ action: mk("reject"), score: 0, gain: 0, enables: [], certain: true });
  const H = o.history || turnTrades(e), made = new Map(H.made.map((m) => [m.id, m]));
  let depth = 0; for (let x = f; x && x.counterOf != null; x = made.get(x.counterOf)) depth++;
  let closed = null;
  if (f.legacy || depth >= o.maxCounters) closed = `counters: ${depth} in this chain (maxCounters ${o.maxCounters})`;
  else {
    const R = H.refused.map((r) => ({ from: r.from, by: r.by, g: arr(r.give), w: arr(r.want) }));
    eachDeal(S.me, o, (give, want, large) => {
      const drop = (w) => D.drop(w, 1, o.detail ? () => mk("counter", { give: hand(give), want: hand(want) }) : null);
      const own = S.own(give, want);
      if (can && makerCan && covers(give, pay) && covers(get, want)) return drop("accepting the offer is at least as good for this seat");
      if (large && !own.enables.length) return drop(`larger than ${o.fullGive}:${o.fullWant} and makes no build possible now`);
      if (wasRefused(R, o.refused, seat, f.from, give, want)) return drop("the maker refused it this turn (or one at least as good for them)");
      const x = S.partner(f.from, give, want, own.gain);
      if (!x.hold) return drop(o.info === "all" ? "the maker cannot pay" : `the maker cannot pay in any of ${o.worlds} sampled hands`);
      list.push({ ...(o.yes ? { redo: { xs: [x], give, want, own } } : {}), action: mk("counter", { give: hand(give), want: hand(want) }), score: x.net > 0 ? x.p * x.net : x.net, gain: own.gain, partnerGain: x.pg, pAccept: x.p, pHold: x.hold, enables: own.enables,
        certain: o.info === "all" || covers(get, want), key: `${keyOf(give)}/${keyOf(want)}` });
    });
  }
  if (o.yes) learn(S, g, seat, list, o);
  const r = finish(list, D, { ...o, max: Math.max(0, o.max - first.length) }, out);
  return { ...r, list: [...first, ...r.list], generated: r.generated + first.length, ...(closed ? { closed } : {}) };
}

/** APPROXIMATION, not a decision: the chance that partner `to` accepts { give, want } from `seat`, from the order's value model on the partner's possible
 *  hands. For a tree without budget for the partner's own search. Accuracy: measured in tests/engine-trade.mjs (against searched partner decisions). */
export function approxAcceptChance(x, seat, { give, want }, { to, ...options } = {}) {
  const o = { ...TRADE_OPTS, ...options }, S = makeScorer(engineOf(x).g, seat, o, null), a = arr(give), b = arr(want);
  const own = S.own(a, b), one = (q) => S.partner(q, a, b, own.gain).p;
  return Array.isArray(to) ? 1 - to.reduce((m, q) => m * (1 - one(q)), 1) : one(to);
}
