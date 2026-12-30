// The seat's OWN TURN worked out completely (engine-bot.js option `ownTurn`): every move, every card a steal can take, every card a buy can draw; no sampling
// inside the turn. A position is valued by the value model at the turn's end.
// Hidden cards: the turn is played in `worlds` dealt worlds AT ONCE. A plan node is what the seat sees (its own cards, the board, how many cards the others
// hold, the bank): all worlds that look the same there share one choice, taken on their average. So no choice can depend on a card the seat does not see.
// EXACT with open hands (one world, the deck's true content). With hidden cards it is exact for the dealt worlds only: a sample of what the others may hold.
import { RESOURCES as RES } from "../core/constants.js";
import { mulberry32 } from "../core/state.js";
import { rootOptions, innerOptions } from "./engine-options.js";

class TooBig extends Error {}
class NotAlone extends Error {} // the roll is still to come (a Knight before it), or somebody else has to choose: not worked out here, the search samples it
const first = (a) => (a.piece === "city" ? 0 : a.piece === "settlement" ? 1 : a.type === "playDev" ? 2 : 3); // what can win the turn is looked at first
/** What the seat to move sees, as far as its own turn can change it. */
export function seenKey(g, seat, pr) {
  const p = g.players[seat], srt = (s) => [...s].sort((a, b) => a - b).join();
  return [pr ? `${pr.kind}${pr.actor}${pr.count ?? ""}/${pr.node ?? ""}/${pr.victims ?? ""}` : "-", RES.map((r) => `${p.resources[r]}/${g.bank[r]}`), Object.values(p.devCards), Object.values(p.newDevCards), p.devVictoryPoints, g.devDeck.length, g.robberHexId, g.currentTurnPlayedDevCard ? 1 : 0, g.freeRoadsRemaining | 0,
    srt(p.roads), srt(p.settlements), srt(p.cities), g.players.map((q) => `${RES.reduce((a, r) => a + q.resources[r], 0)}.${q.knightsPlayed}`)].join("|");
}
const COST = { road: { wood: 1, brick: 1 }, settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 }, city: { wheat: 2, ore: 3 } };
/**
 * Is there a line that wins this turn for certain, the same in every dealt world (no card drawn, stolen or called)? For turns too big to work out.
 * A step is a build or a card; bank trades are only made when the next build needs them (a trade made earlier can always wait: rates only get better, and what is
 * paid goes back to the bank). A position whose cards cannot bring the missing points any more is dropped. A Knight counts only as the last step: it can always wait.
 * -> { line: [{ k: what the seat sees, a: action }, ...] | null, looked, cut: the budget ran out, so "none" proves nothing }
 */
export function sureWin({ engine, g, seat }, s0, budget = 12000) {
  const p = g.players[seat], been = new Set(), nl = engine._log.length; let n = 0, cut = false;
  const put = (a) => { Math.random = mulberry32(1); const r = engine.apply(a, { trusted: true, quiet: true }); g.__noTrk = false; engine._log.length = nl; n++; return r.ok; };
  const prompt = () => { const ps = engine.prompts(); return ps.find((x) => x.kind === "respondTrade") || ps[0]; };
  /** Cards at least needed for the points still missing: 4 for a settlement, 5 for a city, the two holders' cards for (nearly) nothing. */
  const hopeless = () => {
    const dev = !g.currentTurnPlayedDevCard, d = p.devCards; let need = g.winPoints - p.victoryPoints, cards = RES.reduce((x, r) => x + p.resources[r], 0) + (dev && d.yearOfPlenty ? 2 : 0);
    if (dev && d.knight && g.largestArmyHolder !== seat) need -= 2;
    if (g.longestRoadHolder !== seat && (cards >= 2 || (dev && d.roadBuilding) || g.freeRoadsRemaining)) { need -= 2; if (need > 0 && !(dev && d.roadBuilding) && !g.freeRoadsRemaining) cards -= 2; }
    return need > 0 && cards < 4 * need;
  };
  /** The ways to pay a build: lists of bank trades (each [give, get]), none when the hand is enough. */
  const ways = (cost) => {
    const h = p.resources, miss = []; for (const r of RES) for (let i = h[r]; i < (cost[r] || 0); i++) miss.push(r);
    if (!miss.length) return [[]];
    for (const r of RES) if (miss.filter((x) => x === r).length > g.bank[r]) return [];
    const room = RES.map((r) => (miss.includes(r) ? 0 : Math.floor((h[r] - (cost[r] || 0)) / g.getPlayerTradeRate(p, r)))), out = [];
    const rec = (i, left, gives) => { if (!left) return out.push(gives.map((r, j) => [r, miss[j]])); if (i === 5) return; for (let k = Math.min(left, room[i]); k >= 0; k--) rec(i + 1, left - k, [...gives, ...Array(k).fill(RES[i])]); };
    rec(0, miss.length, []); return out;
  };
  // the most promising position first: few points missing, a short way to the longest road, few steps. (Only the order: nothing is left out.)
  const B = [[{ s: s0, from: null, step: null, d: 0 }]];
  const far = (d) => { const lead = Math.max(4, ...g.players.map((q) => (q === p ? 0 : q.longestRoadLength))); return 4 * (g.winPoints - p.victoryPoints) + (g.longestRoadHolder === seat ? 0 : Math.max(0, Math.min(4, lead + 1 - p.longestRoadLength))) + d; };
  const next = () => { for (const q of B) if (q && q.length) return q.shift(); return null; };
  for (let x = next(); x && !cut; x = next()) {
    engine._load(x.s); const pr = prompt(); if (!pr || pr.actor !== seat || pr.kind === "preRoll" || hopeless()) { x.s = null; continue; }
    const k = seenKey(g, seat, pr); if (been.has(k)) { x.s = null; continue; } been.add(k);
    const steps = [];
    if (pr.kind === "main") {
      const A = (o) => ({ actor: seat, type: "build", ...o }), G = g.geometry;
      const can = (piece, at) => { const h = { ...p.resources }; Object.assign(p.resources, { wood: 9, brick: 9, sheep: 9, wheat: 9, ore: 9 }); const ok = piece === "road" ? g.canBuildRoad(p, at) : piece === "settlement" ? g.canBuildSettlement(p, at, false) : g.canBuildCity(p, at, false); Object.assign(p.resources, h); return ok; }; // the place, not the price
      const add = (piece, list) => { const W = ways(COST[piece]); if (W.length) for (const a of list) for (const w of W) steps.push([...w.map(([give, get]) => ({ actor: seat, type: "tradeBank", give, get })), a]); };
      add("city", [...p.settlements].filter((m) => can("city", m)).map((node) => A({ piece: "city", node })));
      add("settlement", G.nodes.filter((m) => can("settlement", m.id)).map((m) => A({ piece: "settlement", node: m.id })));
      for (const a of rootOptions(engine, pr)) if (a.type === "playDev" && a.card !== "monopoly" && (a.card !== "knight" || (g.largestArmyHolder !== seat && p.victoryPoints + 2 >= g.winPoints))) steps.push([a]);
      add("road", G.edges.filter((e) => can("road", e.id)).map((e) => A({ piece: "road", edge: e.id })));
    } else for (const a of rootOptions(engine, pr)) if (!["steal", "moveRobber"].includes(a.type)) steps.push([a]);
    for (const st of steps) {
      if (n >= budget) { cut = true; break; }
      engine._load(x.s); let ok = true; for (const a of st) if (!put(a)) { ok = false; break; } if (!ok) continue;
      const y = { from: x, step: st, s: null, d: x.d + 1 };
      if (g.winner) {
        if (g.winner.id !== seat) continue;
        const acts = []; for (let z = y; z.step; z = z.from) acts.unshift(...z.step);
        engine._load(s0); const line = acts.map((a) => { const e = { k: seenKey(g, seat, prompt()), a }; put(a); return e; });
        return { line, looked: n, cut: false };
      }
      y.s = engine._save(); (B[Math.max(0, far(y.d))] ||= []).push(y);
    }
    x.s = null;
  }
  return { line: null, looked: n, cut };
}
/**
 * W: the search's scratch position (engine-bot.js onView). leaf(g) -> win chance per seat. cap: positions x worlds looked at, at most.
 * plus: (0: off) this much win chance extra for every settlement and city of the turn, ONLY in choosing between moves: it is kept apart, as one number after the
 *   win chances of the seats (v[players]), so the win chances themselves never hold it.
 * beam: (Infinity: off) every move of the first step is looked at, below it only so many of the cheap order, from the start
 * -> { of(action): win chances per seat after it, best(key): the planned move, from(trail, key): a plan for a position reached by an offer } | null (too big)
 */
export function ownTurnPlan(W, { leaf, worlds = 4, cap = 4000, short = 6, seed = 0, plus = 0, beam = Infinity }) {
  const { engine, g, seat } = W, memo = new Map(), n = g.players.length, stat = { looked: 0, short: 0, lazy: 0 };
  let left = cap, keep = Infinity, cut = false; // cut: out of budget is no fault: the turn ends there
  const put = (a, chance) => { Math.random = mulberry32(1); const r = engine.apply(a, { trusted: true, quiet: true, ...(chance ? { chance } : {}) }); g.__noTrk = false; if (!r.ok) throw new Error(`engine-turn: ${JSON.stringify(a)}: ${r.reason}`); };
  const prompt = () => { const ps = engine.prompts(); return ps.find((p) => p.kind === "respondTrade") || ps[0]; };
  const m = plus ? n + 1 : n, avg = (vs) => { const s = new Array(m).fill(0); let w = 0; for (const [v, q] of vs) { w += q; for (let i = 0; i < m; i++) s[i] += (v[i] ?? 0) * q; } return s.map((x) => x / w); };
  const extra = (a, v) => { if (plus && a.type === "build" && a.piece !== "road") v[n] += plus; return v; }, score = (v) => (!plus ? v[seat] : v[seat] > 1 - 1e-9 ? Infinity : v[seat] + v[n]); // (a sure win before everything)
  /** The worlds after an action, grouped by what the seat sees then. parts: [{ s: position, w: weight }] */
  function step(a, parts) {
    const G = new Map(), ends = []; let W1 = 0;
    const note = (w) => {
      W1 += w; stat.looked++; if (--left < 0 && !cut) throw new TooBig();
      if (g.winner) return ends.push([g.players.map((p) => (p.id === g.winner.id ? 1 : 0)), w]);
      if (a.type === "endTurn") return ends.push([leaf(g), w]);
      const pr = prompt(), k = seenKey(g, seat, pr); let x = G.get(k); if (!x) G.set(k, (x = { pr, k, parts: [] })); x.parts.push({ s: engine._save(), w });
    };
    for (const { s, w } of parts) {
      const nl = engine._log.length, back = () => { engine._load(s); engine._log.length = nl; }; back();
      if (a.type === "buyDev") {
        const deck = g.devDeck.slice().sort(), c = {}; for (const t of deck) c[t] = (c[t] || 0) + 1;
        for (const t in c) { back(); const d = deck.slice(); d.splice(d.indexOf(t), 1); g.devDeck = [...d, t]; put(a); note((w * c[t]) / deck.length); }
      } else {
        const hands = g.players.map((p) => ({ ...p.resources })); put(a);
        const st = engine._log.at(-1)?.chance?.find((c) => c.node === "steal");
        if (!st) note(w);
        else {
          const v = g.players.findIndex((p) => p.id !== seat && p.resources[st.outcome] === hands[p.id][st.outcome] - 1), h = hands[v], N = RES.reduce((x, r) => x + h[r], 0);
          for (const r of RES) if (h[r]) { back(); put(a, [{ node: "steal", outcome: r }]); note((w * h[r]) / N); }
        }
      }
      engine._log.length = nl;
    }
    for (const x of G.values()) ends.push([solve(x).v, x.parts.reduce((q, p) => q + p.w, 0)]);
    return avg(ends);
  }
  function solve({ pr, k, parts }) {
    const was = memo.get(k); if (was) return was;
    if (pr.actor !== seat || pr.kind === "preRoll") throw new NotAlone();
    engine._load(parts[0].s);
    const acts = left < 0 ? innerOptions(engine, pr, 1) : keep < Infinity ? innerOptions(engine, pr, keep) : rootOptions(engine, pr).filter((a) => a.type !== "offerTrade").sort((a, c) => first(a) - first(c)); let b = null;
    for (const a of acts) { const v = extra(a, step(a, parts)); if (!b || score(v) > score(b.v) + 1e-12) b = { a, v }; if (v[seat] > 1 - 1e-9) break; } // (a sure win: nothing can be better)
    memo.set(k, b); return b;
  }
  const deal = (from, count) => Array.from({ length: count }, (_, i) => { W.load(); W.sample(mulberry32((seed + 104729 * (from + i + 1)) | 0)); return { s: engine._save(), w: 1 }; });
  const root = deal(0, W.info === "all" ? 1 : worlds);
  const tries = (fn) => { // the whole turn; too big: only the first `short` moves of the cheap order below the first step; then the first 3, an equal share of the budget per action, and where that is used up the turn ends (a plan the seat can really play, so never too high for its worlds)
    for (const q of beam < Infinity ? [beam, ...[short, 3].filter((x) => x < beam)] : [Infinity, short, 3]) { keep = q; cut = q === 3; left = cap; memo.clear(); try { return fn(cut); } catch (e) { if (e instanceof NotAlone) break; if (!(e instanceof TooBig)) throw e; } }
    return null;
  };
  return {
    stat, memo,
    /** The win chances after each action (null: too big; then the search samples the turn as it always did). */
    values(acts) { const r = tries((share) => acts.map((a) => { if (share) left = Math.ceil(cap / acts.length); return extra(a, step(a, root)); })); if (r && keep < Infinity) {
        stat.short = keep; engine._load(root[0].s);
        const w = r.some((v) => v[seat] > 1 - 1e-9) ? null : sureWin(W, root[0].s, 3 * cap), line = w?.line, v = g.players.map((p) => (p.id === seat ? 1 : 0));
        if (w) { stat.looked += w.looked; stat.winCut = w.cut ? 1 : 0; }
        if (line) { stat.win = line.length; line.forEach((x) => memo.set(x.k, { a: x.a, v })); const i = acts.findIndex((a) => JSON.stringify(a) === JSON.stringify(line[0].a)); if (i >= 0) r[i] = v; }
      }
      if (r) W.load(); return r; },
    /** After values(): the win chances of a fixed line whose moves but the last have no luck in them (bank trades, then a build), the rest of the turn by the plan. null: too big. */
    line(acts) { const parts = root.map(({ s, w }) => { engine._load(s); const nl = engine._log.length; acts.slice(0, -1).forEach((a) => put(a)); engine._log.length = nl; return { s: engine._save(), w }; }); left = cap;
      try { return extra(acts.at(-1), step(acts.at(-1), parts)); } catch (e) { if (e instanceof TooBig || e instanceof NotAlone) return null; throw e; } finally { W.load(); } },
    get: (k) => memo.get(k) || null,
    /** The plan in a position the plan did not reach by itself (after an answer to an offer, or a stolen card no dealt world had): the same moves, with the cards the seat saw, played in the dealt worlds that allow them. */
    after(trail, k) {
      const parts = []; let pr = null;
      for (let t = 0; t < 4 && parts.length < root.length; t++) for (const w of t ? deal(t * worlds, worlds) : root) {
        engine._load(w.s); let ok = true, q = 1;
        // (isLegal passes a bank trade the seat cannot pay when another card would do: the rate is checked here)
        for (const { a: a0, got } of trail) { const p = prompt(), a = a0.type === "respondTrade" ? { ...a0, offer: p?.offer } : a0; if (!p || p.actor !== a.actor || !engine.isLegal(a, { prompt: p }).ok || (a.type === "tradeBank" && g.players[seat].resources[a.give] < g.getPlayerTradeRate(g.players[seat], a.give))) { ok = false; break; }
          if (a.type === "buyDev") { const at = g.devDeck.indexOf(got); if (at < 0) { ok = false; break; } g.devDeck.push(g.devDeck.splice(at, 1)[0]); put(a); } // the card the seat drew
          else if (got) { // the card the seat stole: a world counts by the chance that this one is taken there
            const s0 = engine._save(), hands = g.players.map((q) => ({ ...q.resources })); put(a);
            const st = engine._log.at(-1)?.chance?.find((c) => c.node === "steal"), h = st && hands[g.players.findIndex((q) => q.id !== seat && q.resources[st.outcome] === hands[q.id][st.outcome] - 1)];
            if (!h || !h[got]) { ok = false; break; }
            q *= h[got] / RES.reduce((x, r) => x + h[r], 0); engine._load(s0); put(a, [{ node: "steal", outcome: got }]);
          } else put(a);
        }
        if (ok && !g.winner) { const p = prompt(); if (p && seenKey(g, seat, p) === k) { pr = p; parts.push({ s: engine._save(), w: q }); } }
      }
      if (!parts.length) return null;
      stat.lazy++; left = cap;
      try { return solve({ pr, k, parts }); } catch (e) { if (e instanceof TooBig || e instanceof NotAlone) return null; throw e; }
    },
  };
}
