// The review by the new engine: one recorded move of a person (src/review.js) becomes one question to the engine, asked with the person's own view only.
//   questionOf(rec)  -> { kind, played, offers } or { none: reason }     labelOf(r) -> "same" | "even" | "small" | "clear" | null (not weighed)
// The rules were fixed before the first run (30 Dec 2026):
//   * The played move stays in the race to the end; the difference is paired (the same futures), its error is the standard error of that difference.
//   * No verdict ("even") where the difference is not above its 95% margin (Z standard errors; 31 Dec 2026: was one standard error), or is TINY after rounding,
//     or the played move is not behind. Otherwise "small" under BIG, "clear" from BIG on. The page shows the same margin.
//   * The best move is picked from a noisy race, so the shown loss is on average a little too high: the page says so.
import { loadPosition } from "../sim/core/load.js";
import { redact, playedMove } from "../sim/index.js";

export const Z = 1.96, TINY = 1; // the margin in standard errors; tenths of a point that say nothing
export const BIG = 0.03; // 3 points of win chance, as on the comparison page
const RES = ["wood", "brick", "sheep", "wheat", "ore"], hand = (h) => Object.fromEntries(RES.filter((r) => h?.[r]).map((r) => [r, h[r]]));

/** What each kind of record misses for a full question (what a later recording must add). */
export const MISSING = {
  incoming: "the offer itself (what was given and asked) and who else was asked", ownDeal: "the offer as it was made, and the answers", road: "the start road is not a record of its own",
  victim: "the robbed player", refused: "refused offers, own offers without a deal and counter-offers are not recorded", log: "the offers made earlier in the same turn", free: "the first road of Road Building decides the second",
};

export function questionOf(rec) {
  const a = rec.a || {}, me = rec.pid, st = JSON.parse(rec.st), q = (kind, played, more = {}) => ({ kind, played: { actor: me, ...played }, offers: false, ...more });
  const pre = st.phase === "pre_roll";
  switch (rec.k) {
    case "setup": return q("setupSettlement", { type: "place", piece: "settlement", node: a.n });
    case "turn": return (st.players[me].devCards?.knight || 0) > 0 && !st.currentTurnPlayedDevCard ? q("preRoll", { type: "roll" }) : { none: "nothing to choose" };
    case "build": return a.free ? q("freeRoad", { type: "build", piece: "road", edge: a.id }) : q("main", a.type === "road" ? { type: "build", piece: "road", edge: a.id } : { type: "build", piece: a.type, node: a.id });
    case "bank": return a.tr?.length ? q("main", { type: "tradeBank", give: a.tr[0][0], get: a.tr[0][1] }) : { none: "not recorded" };
    case "buy": return q("main", { type: "buyDev" });
    case "play": return q(pre ? "preRoll" : "main", { type: "playDev", card: a.t });
    case "robber": return q("moveRobber", { type: "moveRobber", hex: a.hex });
    case "end": return q("main", { type: "endTurn" });
    case "discard": return q("discard", { type: "discard", cards: hand(a.sel) }, { discards: [{ playerId: me, count: a.n }], roller: st.currentPlayerIndex });
    case "ptrade": return { none: a.incoming ? "incoming" : "ownDeal" };
    default: return { none: "not a choice" };
  }
}

/** The message for core.js choose(): the position as the person saw it. g: a headless game to load it in; base: the board of the recording. */
export function messageOf(g, base, rec, id) {
  const q = questionOf(rec); if (q.none) return q;
  const st = JSON.parse(rec.st), P = st.players;
  loadPosition(g, { state: { ...st, ...base }, trk: rec.trk, turnSerial: rec.ts, seat: rec.pid });
  g.players.forEach((p, i) => { p.isHuman = !!P[i].isHuman; if (P[i].strategy) p.strategy = { ...P[i].strategy }; }); // (the loader makes everyone a bot)
  const { state, trk } = redact(g, rec.pid);
  return { game: id, kind: q.kind, seat: rec.pid, state, trk, turnSerial: rec.ts, log: [{ a: { type: "endTurn" } }], seq: 0, heard: [], must: q.played, offers: q.offers, ...(q.discards ? { discards: q.discards, roller: q.roller } : {}) };
}

/** The label of one weighed choice (r: core.js weigh()). */
export function labelOf(r) {
  if (!r) return null; if (r.same) return "same";
  if (!r.played) return null;
  if (/wins at once/.test(r.played.why || "")) return "clear";
  const d = r.played.gap; if (!d || d.se == null || !(d.n > 1)) return null;
  const loss = -d.m; if (!(loss > 0) || Z * d.se >= loss || Math.round(loss * 1000) <= TINY) return "even";
  return loss >= BIG ? "clear" : "small";
}

/** A move in the words of the old review (its English label: src/post-text.js puts it in the language), read in the position g holds; null: shown by its kind. */
export function wordsOf(g, seat, a) {
  const rec = { place: () => ({ k: "setup", a: { n: a.node } }), build: () => ({ k: "build", a: { type: a.piece, id: a.piece === "road" ? a.edge : a.node } }), tradeBank: () => ({ k: "bank", a: { tr: [[a.give, a.get]] } }),
    buyDev: () => ({ k: "buy" }), playDev: () => ({ k: "play", a: { t: a.card } }), moveRobber: () => ({ k: "robber", a: { hex: a.hex } }), endTurn: () => ({ k: "end" }) }[a.type]?.();
  return rec ? playedMove(g, g.players[seat], rec)?.label ?? null : null;
}

/** The whole review of one seat, one record at a time. g: a headless game to load positions in; choose: makeSeatEngine of ANOTHER headless game. */
export function makeReviewer(g, choose) {
  return function one(base, rec, id) {
    const m = messageOf(g, base, rec, id); if (m.none) return { none: m.none };
    const say = (a) => ({ a, label: wordsOf(g, rec.pid, a) }), r = choose(m), w = r.review, d = w.played?.gap;
    return { kind: m.kind, label: labelOf(w), played: say(m.must), best: say(w.best), diff: d && d.se != null ? { m: d.m, se: d.se, pm: Z * d.se, n: d.n } : null, futures: r.futures, ms: r.ms };
  };
}
/** Does the review ask the engine about this record? (null: yes, else why not; without loading it: the page counts them first) The start is judged by the classic review
 *  only (31 Dec 2026): played out to the end, the sign of the engine's difference on a start spot turned round with the strength of the opponents. */
export const asks = (rec) => (rec.k === "setup" ? "start" : questionOf(rec).none || null);
