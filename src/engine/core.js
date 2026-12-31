// The new engine behind one question (worker.js in the page, or Node in the tests): a seat's own view of the position in, its choice out.
//   m: { game, kind, seat, state, trk, turnSerial        state / trk: redact(g, seat), never the true hands
//        log, seq       the running turn's public log ([{ a }], it starts at the last endTurn) and the number of the last offer made in this game
//        heard          the answers this seat's own offers got in this game: [{ q, k, yes }] (k: what the engine expected of q, by kind of partner)
//        discards, roller  a 7: who still has to discard how many, this seat first       offer  { id, from, to, give, want, counterOf } the offer to answer }
//   -> { acts, fallback, per, ms, futures }   acts: the choice, and what belongs to it (a Knight: tile, victim; a start spot: its road; a card: its picks).
//        fallback: what to play when the maker of an offer cannot pay the counter-offer in acts[0]; per: what the engine expects of the asked partners
import { loadPosition } from "../sim/core/load.js";
import { createEngine } from "../sim/core/engine.js";
import { referenceStrategy } from "../sim/bots/registry.js";
import { makeEngineSearch } from "../sim/bots/engine-bot.js";
import { newBelief, heard } from "../sim/bots/engine-accept.js";
import { ACCEPT_MODEL } from "../sim/bots/engine-accept-model.js";
import { ENGINE_FORM } from "./versions.js";

const FOLLOW = new Set(["setupRoad", "moveRobber", "steal", "yearOfPlenty", "monopoly", "freeRoad"]);
const RES = ["wood", "brick", "sheep", "wheat", "ore"];

// A review may think longer than a bot at the table: its own number of futures for discarding (the bot has 42 in all, 8 to 12 per option). Not a version of the bot.
const REVIEW_KIND = { discard: { futures: 420 } };

/** The review's numbers of one choice: the played move against the engine's best on the same futures (gap: played minus best, with its standard error). */
function weigh(d) {
  const R = d.record, L = R.options.map((x) => ({ act: x.acts[0], n: x.n || 0, value: x.value ?? null, se: x.se ?? null, gap: x.gap || null, status: x.status, ...(x.why ? { why: x.why } : {}) })), mine = R.options.findIndex((x) => x.must);
  return { best: d.action, same: mine >= 0 && R.options[mine].status === "chosen", played: mine < 0 ? null : L[mine], win: R.win?.map((w) => w.m) ?? null, winSe: R.win?.map((w) => w.se) ?? null, options: L.filter((x) => x.n).sort((a, b) => b.value - a.value).slice(0, 6), notWeighed: R.notEvaluated || null };
}

/** g: a headless game of its own (bootCore()). */
export function makeSeatEngine(g, form = ENGINE_FORM) {
  let game = null; const seats = new Map(); // seat -> its search (it remembers the rest of a turn it has worked out)
  // an offer reaches Hard's rule without its zeros here, and the sums became NaN ("empty deal"): fill them in (only in this copy of the game)
  const v0 = g._aiTradeVerdict, full = (h) => { const o = {}; for (const r of RES) o[r] = h?.[r] || 0; return o; };
  g._aiTradeVerdict = function (q, give, want, from) { return v0.call(this, q, full(give), full(want), from); };
  return function choose(m) {
    const t0 = performance.now();
    if (m.game !== game) { game = m.game; seats.clear(); }
    let S = m.must ? makeEngineSearch({ ...form, byKind: { ...form.byKind, ...REVIEW_KIND }, must: m.must }) : seats.get(m.seat); if (!S) seats.set(m.seat, (S = makeEngineSearch(form)));
    const people = m.state.players.map((p) => !!p.isHuman);
    loadPosition(g, { state: m.state, trk: m.trk, turnSerial: m.turnSerial, seat: m.seat, kind: m.kind });
    // in the futures a person and this bot play by Hard's rule, every other bot by its own (the loader gives seat 0 the Medium dials: it is a person in most games)
    g.players.forEach((p, i) => { const own = m.state.players[i].strategy; p.strategy = people[i] || !own || own.policy === "engine" ? referenceStrategy() : { ...own }; });
    if (m.kind === "discard") { g.pendingRobberFlow = { rollerId: m.roller, discards: m.discards }; g.robberBusy = true; }
    if (m.kind === "moveRobber") { g.robberContext = { playerId: m.seat }; g.pendingAction = "robber"; }
    const e = createEngine(g).takeControl("all"), R = Math.random;
    try {
      e._log = m.log.slice(); e._offerSeq = m.seq;
      if (m.offer) e._offers = [{ answered: {}, ...m.offer, to: [m.seat] }];
      const belief = newBelief(ACCEPT_MODEL, g.players.length); m.heard.forEach((h) => heard(belief, h.q, h.k, h.yes));
      const prompt = (k) => e.prompts().find((p) => p.actor === m.seat && (k ? p.kind === k : FOLLOW.has(p.kind)));
      let pr = prompt(m.kind); if (!pr) throw new Error(`engine: no ${m.kind} prompt, got ${e.prompts().map((p) => p.kind)}`);
      const acts = []; let fallback = null, per = null, futures = 0;
      while (pr && acts.length < 6) {
        const d = S.decide(e, pr, { info: "seat", memo: null, belief, ...(m.must ? { value: true, offers: !!m.offers } : {}) });
        if (!d) { if (acts.length) break; throw new Error("engine: this position is not covered"); }
        futures += d.record?.used || 0;
        if (m.must) return { review: weigh(d), futures, ms: Math.round(performance.now() - t0) };
        if (!acts.length) { if (d.action.answer === "counter") fallback = d.fallback; if (d.per) per = d.per.map((x) => ({ q: x.q, k: Array.from(x.k) })); }
        acts.push(d.action);
        const a = d.action; if (!(a.type === "place" || a.type === "playDev" || a.type === "moveRobber" || acts.length > 1)) break;
        if (!e.apply(a).ok || g.winner) break;
        pr = prompt(null);
      }
      return { acts, fallback, per, futures, ms: Math.round(performance.now() - t0) };
    } finally { Math.random = R; e.release(); }
  };
}
