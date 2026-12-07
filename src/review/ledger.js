// v1.90 THE STEP LEDGER (pure: no DOM, no engine). Every recorded position of a game is valued once (src/review/step-mc.js, in the review's worker, 25 futures, the same
// seeds in every position), so the change of every seat's win chance between two consecutive positions is a STEP, and the steps of a round add up to the round's change
// EXACTLY (telescoping: step i = value(position i+1) - value(position i), always from the stored values). The card's chart, its headline and the ledger numbers all read this one
// series (the Win chance tab keeps its own).
//   store (R.luck.res): "pos:<i>" { F, v, w }  A, every position (w: the futures, packed, paired by index across positions)
//                       "ref:<i>" { F, v, w }  the same position again at more futures (the steps that are shown are refined until their +-se is at most SE_MAX)
//                       "pas:<i>" { F, v, w }  B, the position "end the turn instead" before the first action of a player-turn (the progress credit, an estimate, never in a total)
// A step's +-se comes from the futures of its two positions (futures j of both positions share their seeds, so the difference is much steadier than either value).
// v2.0.40 W2: the ledger reads THE win-chance estimator W (src/sim/mc/w.js, step-mc.js wValue / wBest) instead. Same store, new keys (the old ones stay as they are):
//                       "w:<i>"  { k: "w", id: W_ID, F, v, se, o }   W at every distinct position (o: the winner of every future, one char each; adaptive F)
//                       "wr:<i>" the same W at more futures (F fixed, LG.WREF; futures 0..F-1, the first ones those of "w:")
//                       "wp:<i>" W of "end the turn instead" (the progress credit)
//                       "wb:<i>" { k: "wb", id, label, F, v, se, o }  W after the review's BEST move of decision record i (any seat; only where the review
//                                found a better move: result.best), the move applied once by its label (src/sim candidatesFor)
//   An entry of another id (another W) is not read and is computed again. makeLedger reads W ("w") once W is complete, or while the store has no
//   complete set of the old entries; a store with only the old ones (a review saved before v2.0.40, the tests' fixtures) keeps its old ledger ("pos").
export const LG = { F: 25, REF: [100, 300, 800], LAST_STEPS: 3, SE_MAX: 0.02, SHOW_MIN: 0.025, REFINE_MIN: 0.02, TOP: 5, ROWS: 3, ROW_MIN: 0.1, PASS_F: 25, PASS_MIN: 0.02,
  WREF: [128], WPASS: 128 }; // W: one refinement level (a W future is a whole game: ~60x a 7-turn one), and the pass credit's second level
// ── packing: the futures of one position (futures x seats, every future normalised to 100%) as 2 base-36 characters a value ──
export function packW(W) {
  let s = "";
  for (const w of W) for (const x of w) { const k = Math.max(0, Math.min(1295, Math.round(x * 1295))); s += (k < 36 ? "0" : "") + k.toString(36); }
  return s;
}
export function unpackW(s, n) {
  const W = []; if (!s || !n) return W;
  for (let p = 0; p + 2 * n <= s.length; p += 2 * n) { const w = []; for (let q = 0; q < n; q++) w.push(parseInt(s.slice(p + 2 * q, p + 2 * q + 2), 36) / 1295); W.push(w); }
  return W;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const posKey = (r) => `${r.st}|${JSON.stringify(r.trk)}|${r.pid}|${r.ts}`;

/** alias[i] = the record whose valuation stands for position i (identical positions are valued once); null: no position recorded. */
export function aliasOf(recs) {
  const out = []; let prevKey = null, prev = null;
  recs.forEach((r, i) => {
    if (!r || typeof r.st !== "string") { out.push(null); return; }
    const k = posKey(r);
    if (prev != null && k === prevKey) { out.push(prev); return; }
    prevKey = k; prev = i; out.push(i);
  });
  return out;
}
/** The events the worker runs: one per distinct position (src/review-luck.js adds them to the luck run). */
export function posEvents(recs) {
  const al = aliasOf(recs), out = [];
  al.forEach((c, i) => { if (c === i) out.push({ kind: "pos", s: 0, i, e: 1e6 + i, rec: { st: recs[i].st, trk: recs[i].trk, ts: recs[i].ts, pid: recs[i].pid }, F: LG.F }); });
  return out;
}
export const roundOf = (r) => (r.k === "setup" ? 0 : r.t);

/** v2.0.40 a stored W entry of the current estimator (id W_ID, the winner chars present). */
export const wOk = (e) => (e && e.id === W_ID && Array.isArray(e.v) && typeof e.o === "string" ? e : null);
/** v2.0.40 W2: the events of W at every distinct position ("w:<i>"; the luck run adds them, src/review-luck.js). me: the reader of the line
 *  (the information model "decider": that seat's own cards stay true; -1 / none: every seat sampled). */
export function wEvents(recs, { me = -1 } = {}) {
  const al = aliasOf(recs), out = [];
  al.forEach((c, i) => { if (c === i) out.push({ kind: "w", s: 0, i, e: 1e6 + i, me, rec: { st: recs[i].st, trk: recs[i].trk, ts: recs[i].ts, pid: recs[i].pid } }); });
  return out;
}
/** v2.0.40 view: another seat's decision is judged from ITS view: W after its played move seen by that seat ("wd:<i>", the position before
 *  record i+1, me = the decider), the partner of its "wb:<i>" (the line's own W of that position is the reader's view). Only for the decisions
 *  whose W after the best move is computed (not reused) and whose decider is not the reader. wb: wbEvents' list. */
export function wdEvents(recs, wb, me = -1) {
  const out = [];
  (wb || []).forEach((e) => { const j = e.i + 1, r = recs[j]; if (e.reuse || e.rec.pid === me || !r || typeof r.st !== "string") return;
    out.push({ kind: "wd", s: 0, i: e.i, e: 3e6 + e.i, me: e.rec.pid, pri: e.pri, loss: e.loss, rec: { st: r.st, trk: r.trk, ts: r.ts, pid: r.pid } }); });
  return out;
}
/** v2.0.40 W2: the events of W after the best move ("wb:<i>"): every reviewed decision (any seat) whose result has a best move other than the played one.
 *  reviews: { pid: { results } } (or a list of results).
 *  v2.0.40 W-eff: what is already known is not computed again. A decision whose review found NO loss (result.loss === 0: the best move's gain
 *  is inside the search's own noise, the review counts the played move as best) gets `reuse: true`: W after the best move is W after the played
 *  move, the next position's own W (the run stores a reference, { same: 1 }, and computes nothing). Every event carries `pri`, the order of
 *  value for the run (ledgerOrder): 0 a decision of a viewing seat (viewers: the seats the review is read for), 1 another seat's decision the
 *  review marked (mark other than "good"), 2 a routine one; and `loss` (the review's loss, larger first within a class). */
export function wbEvents(recs, reviews, { viewers = null } = {}) {
  const out = [], seen = new Set(), all = Array.isArray(reviews) ? reviews : Object.values(reviews || {}).flatMap((rv) => rv?.results || []);
  const vw = viewers ? new Set(viewers) : null;
  all.forEach((x) => {
    const r = x && recs[x.i], lab = x?.best?.label;
    if (!r || typeof r.st !== "string" || !lab || lab === x.label || seen.has(x.i)) return;
    seen.add(x.i);
    const pri = vw && vw.has(r.pid) ? 0 : x.mark && x.mark !== "good" ? 1 : 2, loss = typeof x.loss === "number" ? x.loss : null;
    out.push({ kind: "wb", s: 0, i: x.i, e: 2e6 + x.i, label: lab, pri, loss, ...(loss === 0 ? { reuse: true } : {}), rec: { st: r.st, trk: r.trk, ts: r.ts, pid: r.pid, k: r.k, a: r.a, t: r.t, s: r.s, e: r.e } });
  });
  return out.sort((a, b) => a.i - b.i);
}
/** v2.0.40 W-eff: the stored entry of a reused "wb:" (W after the best move = W after the played move: the next position's W). */
export const wbReuse = (ev) => ({ k: "wb", id: W_ID, pv: WB_ID, label: ev.label, same: 1 });
/** v2.0.40 W-eff: the winner chars of the position after the played move of decision ev.i (its pairing partner), in the DECIDER's view, or
 *  null (not valued yet, another W or view, the end of the game): the line's own W of that position when the decider is the line's reader
 *  (me), else its "wd:<i>". */
export function wbPair(recs, res, ev, me = -1) {
  const j = ev.i + 1, q = ev.rec.pid; if (j >= recs.length) return null;
  const c = aliasOf(recs)[j]; if (c == null) return null;
  const e = q === me ? wOk(res?.[`w:${c}`]) : wOk(res?.[`wd:${ev.i}`]); return e && e.o.length && (e.me ?? -1) === q ? e.o : null;
}
/** v2.0.40 W-eff PROGRESSIVE ORDER of the background run (the luck run's events and the ledger's): what the review is read for first.
 *    0  the viewing seats' own decisions: W of the positions before and after each of their decision records, then W after their best moves;
 *    1  the rest of the game in play order: W of every other position and the luck events, interleaved by their place in the game (so the
 *       line and the luck list fill from the start);
 *    2  W after the other seats' best moves: the decisions the review marked first, then the routine ones, larger loss first.
 *  A reused "wb" (no work) goes first. Pure: the same events in a stable order (ties by the input order). viewers: seats; recs: the records. */
export function ledgerOrder(events, recs, viewers = []) {
  const vw = new Set(viewers || []), own = new Set();
  (recs || []).forEach((r, i) => { if (r && vw.has(r.pid) && r.k !== "roll" && r.k !== "turn") { own.add(i); own.add(i + 1); } });
  const at = (i) => { const r = recs?.[i]; return r && typeof r.e === "number" ? r.e : i; };
  const key = (ev) => {
    if (ev.kind === "wb" || ev.kind === "wd") { // (another seat's "wd:" right before its "wb:", the pair partner first)
      if (ev.reuse) return [-1, ev.i, 0, 0]; if (ev.pri === 0) return [0, 1e9 + ev.i, 0, 1]; return [2, ev.pri === 1 ? 0 : 1, -(ev.loss || 0), ev.i + (ev.kind === "wd" ? 0 : 0.5)]; }
    if (ev.kind === "w") return own.has(ev.i) ? [0, ev.i, 0, 0] : [1, at(ev.i), 0, 0];
    return [1, typeof ev.e === "number" ? ev.e : 0, 1, 0]; // a luck event at global event index e (after the position before it)
  };
  return events.map((ev, k) => ({ ev, k, key: key(ev) })).sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2] || a.key[3] - b.key[3] || a.k - b.k).map((x) => x.ev);
}
/** v2.0.40 is the stored result of a ledger event valid (computed with this W; wb: for this best label)? */
export function ldHave(res, ev, key) {
  const e = res?.[key]; if (!e) return false;
  if (ev.kind === "w" || ev.kind === "wd") return e.id === W_ID && (e.me ?? -1) === (ev.me ?? -1); // (v2.0.40 view: another reader, another W)
  if (ev.kind === "wb") return e.id === W_ID && e.label === ev.label && e.pv === WB_ID && !!e.same === !!ev.reuse; // (W-eff: the paired rule's id; a reuse stays a reuse)
  return true;
}
/** v2.0.40 which entries a ledger of this store reads: "w" (W) when every distinct position has its W, or when the old set is not complete either; else "pos". */
export function ledgerMode(recs, res = {}) {
  const al = aliasOf(recs), heads = al.filter((c, i) => c === i);
  if (heads.every((c) => res[`w:${c}`]?.id === W_ID)) return "w";
  return heads.length && heads.every((c) => !!res[`pos:${c}`]) ? "pos" : "w";
}

/** The ledger of a game. recs: the records ({ k, pid, t, st? }), n seats, winner (a seat), res: the stored entries (see above). mode: "w" | "pos"
 *  (default ledgerMode: W once it is complete). led.mode, led.K (the keys it reads: pos / ref / pas), led.best(i) the "wb:" entry of decision i. */
export function makeLedger({ recs, n, winner, res = {}, mode = null }) {
  const N = recs.length, alias = aliasOf(recs), fin = Array.from({ length: n }, (_, q) => (q === winner ? 1 : 0)), unp = new Map();
  const W = (mode || ledgerMode(recs, res)) === "w";
  const K = W ? { pos: "w:", ref: "wr:", pas: "wp:" } : { pos: "pos:", ref: "ref:", pas: "pas:" };
  const led = { N, n, winner, recs, res, alias, fin, mode: W ? "w" : "pos", K };
  const okE = W ? wOk : (e) => (e && Array.isArray(e.v) && e.w ? e : null);
  const ent = (i) => { // the best entry of position i (null: not valued yet)
    if (i >= N) return { F: Infinity, v: fin, fin: true };
    const c = alias[i]; if (c == null) return null;
    const r = okE(res[`${K.ref}${c}`]), p = okE(res[`${K.pos}${c}`]);
    return r && p ? (r.F >= p.F ? r : p) : r || p || null;
  };
  /** the futures of a stored entry (W: one-hot rows from the winner chars; the old: normalised rows) */
  led.unpack = (e) => { if (!e || e.fin) return null; let w = unp.get(e); if (!w) { w = W ? wUnpack(e.o, n) : unpackW(e.w, n); unp.set(e, w); } return w; };
  /** the form a valued position is stored in (value results -> store) */
  led.keep = (x) => (W ? { k: "w", id: x.id, F: x.F, v: x.v, se: x.se, o: x.o } : { F: x.F, v: x.v, w: x.w });
  /** v2.0.40 W after the best move of decision record i: { label, F, v, se, o, W } or null (none stored, another W, or (label given) another best) */
  led.best = (i, label) => {
    const r = res[`wb:${i}`];
    if (r && r.id === W_ID && r.same) { if (label != null && r.label !== label) return null; const a = ent(i + 1); return a ? { label: r.label, same: true, F: a.F, v: a.v, se: a.se || Array(n).fill(0), o: a.o || "", W: a.fin ? [] : led.unpack(a) } : null; } // v2.0.40 W-eff: reused (= after the played move)
    const e = wOk(r); if (!e || (label != null && e.label !== label)) return null; return { ...e, W: led.unpack(e) };
  };
  /** v2.0.40 view: W after the PLAYED move of decision i in the decider's view (the partner of led.best): the line's own entry of position i+1
   *  when the decider reads the line (me), else the "wd:<i>" entry; null when not valued. */
  led.played = (i, me = -1) => { const q = recs[i]?.pid; if (q === me) { const a = ent(i + 1); return a ? { ...a, W: a.fin ? [] : led.unpack(a) } : null; } const e = wOk(res[`wd:${i}`]); return e && (e.me ?? -1) === q ? { ...e, W: led.unpack(e) } : null; };
  const Wof = (e) => led.unpack(e);
  /** v2.0.41 the line smoother (src/review/line-smooth.js): W of every valued position read together with its neighbours (W mode only); cached
   *  until another entry is stored (a new position or a refinement). sm.at.get(c) = the smoothed chances of distinct position c. */
  const heads = alias.map((c, i) => (c === i ? i : -1)).filter((i) => i >= 0), kinds = lineKinds(recs, heads);
  let sm = null;
  const smooth = (c0, e0) => { // (the store is checked once per task: entries arrive in tasks of their own (the worker's messages), and a draw reads
    // hundreds of positions in one; recomputed too when the entry read is not the one the cache was built from)
    if (sm && sm.fresh && sm.ent.get(c0) === e0) return sm;
    const nk = Object.keys(res).length;
    if (sm && sm.nk === nk && sm.ent.get(c0) === e0) { const m = sm; m.fresh = true; queueMicrotask(() => { m.fresh = false; }); return m; }
    const E = heads.map((c) => { const e = ent(c); return e && !e.fin ? e : null; });
    const out = E.some(Boolean) ? smoothLine(E, kinds, n) : []; // (the result is not an observation of the last position: the last step can be the winning move)
    sm = { nk, fresh: true, ent: new Map(heads.map((c, k) => [c, E[k]])), at: new Map(heads.map((c, k) => [c, out[k]])) }; const m = sm; queueMicrotask(() => { m.fresh = false; }); return sm;
  };
  /** the seats' win chances at position i (0 .. N): the last valued position at or before i; null before the first. v2.0.41 W: the smoothed line. */
  led.v = (i) => { for (let k = Math.min(i, N); k >= 0; k--) { const e = ent(k); if (e) return W && LS.on && !e.fin ? smooth(alias[k], e).at.get(alias[k]) || e.v : e.v; } return null; };
  /** v2.0.41 W of position i as measured (the stored entry, not smoothed). */
  led.vRaw = (i) => { for (let k = Math.min(i, N); k >= 0; k--) { const e = ent(k); if (e) return e.v; } return null; };
  /** the win chances at a moment inside the game: after the events before global event index `upto` (the first record that starts at or after it; the final result when none does) */
  led.atEvent = (upto) => { let k = N; for (let i = 0; i < N; i++) { const r = recs[i]; if (r && typeof r.e === "number" && r.e >= upto) { k = i; break; } } return led.v(k); };
  led.F = (i) => { const e = ent(i); return e ? e.F : 0; };
  const has = (i) => (W ? res[`w:${i}`]?.id === W_ID : !!res[`pos:${i}`]);
  /** v2.0.40 W-eff progressive: is position i valued with its own entry (not a value carried from an earlier position)? i >= N: the result. */
  led.ready = (i) => i >= N || (alias[i] != null && has(alias[i]));
  /** the first record index whose position is not valued yet (N: the whole line is there); the line is exact up to it. */
  led.prefix = () => { for (let i = 0; i < N; i++) if (alias[i] != null && !has(alias[i])) return i; return N; };
  led.complete = () => alias.every((c, i) => c == null || c !== i || has(i)) && !!ent(0);
  led.valued = () => alias.filter((c, i) => c === i && has(i)).length;
  led.total = () => alias.filter((c, i) => c === i).length;
  /** step i (record i): { d: change per seat (value(i+1) - value(i)), se: per seat, F } */
  led.step = (i) => {
    const a = ent(i), b = ent(i + 1), va = led.v(i), vb = led.v(i + 1); if (!va || !vb) return null;
    const d = vb.map((x, q) => x - va[q]);
    if (!a || !b || a === b) return { d, se: Array(n).fill(0), F: a ? a.F : 0 };
    const Wa = Wof(a), Wb = Wof(b), F = Math.min(Wa ? Wa.length : Infinity, Wb ? Wb.length : Infinity), se = [];
    if (!Number.isFinite(F) || F < 2) return { d, se: Array(n).fill(0), F: Number.isFinite(F) ? F : 0 };
    for (let q = 0; q < n; q++) { const x = Array.from({ length: F }, (_, j) => (Wb ? Wb[j][q] : fin[q]) - (Wa ? Wa[j][q] : fin[q])), m = mean(x); se.push(Math.sqrt(x.reduce((s, y) => s + (y - m) ** 2, 0) / (F - 1) / F)); }
    return { d, se, F };
  };
  /** the futures of position i for pairing ([] when unknown / final) */
  led.W = (i) => Wof(ent(i));
  led.entry = ent;
  /** rounds: set-up is round 0, then 1..T. { t, a, b (first / last record), v0, v1 (before / after), d } */
  led.rounds = () => {
    if (led._rounds && led._rn === N) return led._rounds;
    const by = new Map(); recs.forEach((r, i) => { if (!r) return; const t = roundOf(r); if (!Number.isFinite(t)) return; const g = by.get(t); if (g) { g.b = i; } else by.set(t, { t, a: i, b: i }); });
    led._rounds = [...by.values()].sort((x, y) => x.t - y.t); led._rn = N; return led._rounds;
  };
  led.round = (t) => { const r = led.rounds().find((x) => x.t === t); if (!r) return null; const v0 = led.v(r.a), v1 = led.v(r.b + 1); return v0 && v1 ? { ...r, v0, v1, d: v1.map((x, q) => x - v0[q]) } : null; };
  /** the chart's series: Map turn -> fractions per seat (0: after set-up, t: after round t), the shape of src/review/ai-facts.js aiSeries */
  led.series = () => {
    const by = new Map(); let maxT = 0;
    led.rounds().forEach((r) => { const v = led.v(r.b + 1); if (v) { by.set(r.t, v); maxT = Math.max(maxT, r.t); } });
    if (!by.has(0)) { const v = led.v(0); if (v) by.set(0, v); }
    return { by, maxT, src: "ledger" };
  };
  return led;
}

/** Every step's change for a round, with the exact telescoping total: { steps: [{ i, d, se }], d (round) } (null while a position is missing). */
export function roundSteps(led, t) {
  const r = led.round(t); if (!r) return null;
  const steps = []; for (let i = r.a; i <= r.b; i++) { const s = led.step(i); if (!s) return null; steps.push({ i, ...s }); }
  return { ...r, steps };
}

// ── what a step was (page side data: the records, the statistics log, the hexes) ──
import { RESOURCES as RES5, W_ID, WB_ID, wUnpack, diffSettled } from "../sim/index.js";
import { smoothLine, lineKinds, LS } from "./line-smooth.js";
/** { i, k, pid, type, chance, ... }: type roll (sum, prod: seat -> [resources], hexes), robber (hex, steal), build (what, at), dev (card), play (card), bank, ptrade, setup, other. */
export function describeStep(i, ctx) {
  const { recs, steps, ev, hexes } = ctx, r = recs[i], it = { i, k: r.k, pid: r.pid, chance: false };
  if (r.k === "roll" || r.k === "turn") {
    const st = steps?.[r.s]; it.type = "roll"; it.chance = true; it.sum = st ? st[2] + st[3] : null; it.prod = {}; const hx = new Set();
    (ev || []).forEach((e) => { if (e[0] === r.s + 1 && e[1] === "P") { (it.prod[e[2]] = it.prod[e[2]] || []).push(...Array(e[5] || 1).fill(RES5[e[4]])); hx.add(e[3]); } });
    it.hexes = [...hx].map((h) => ({ id: h, res: hexes?.[h]?.resource, num: hexes?.[h]?.number }));
    // v1.99 r1 the roll's number is the luck run's (src/review-luck.js), the same one the Luck tab, the timeline and the Overview show for this roll; the step's own change (value after - value before) stays the step's total
    const lx = ctx.res ? diceResOf(ctx.res).get(r.s) : null; if (lx && Array.isArray(lx.l)) it.dl = lx.l;
  } else if (r.k === "robber") { it.type = "robber"; it.hex = r.a?.hex; const t = (ev || []).find((e) => e[0] === r.s && e[1] === "t" && e[2] === r.pid); if (t) it.taken = { from: t[3] }; }
  else if (r.k === "build") { it.type = "build"; it.what = r.a?.type; it.at = r.a?.id; }
  else if (r.k === "buy") { // v1.90.2 a purchase is two things: its expected value (the player CHOSE to buy: Keuze) and how much the card drawn differs from the expected card (Geluk, the luck run's own number for that draw)
    it.type = "dev"; it.chance = true; const v = (ev || []).find((e) => e[0] === r.s && e[1] === "v" && e[2] === r.pid); it.card = v ? v[3] : null;
    const j = (ev || []).findIndex((e, k) => k >= (r.e ?? 0) && e && e[0] === r.s && e[1] === "v" && e[2] === r.pid), x = ctx.res && j >= 0 ? ctx.res[`dev:${r.s}:${j}`] : null;
    if (x && Array.isArray(x.l)) it.dl = x.l; else if (x && x.skip === "one kind") it.dl = "none"; // (no luck result yet: the whole step stays luck, as before; one kind left in the deck: nothing was left to chance)
  }
  else if (r.k === "play") { it.type = "play"; it.card = r.a?.t; }
  else if (r.k === "bank") { it.type = "bank"; it.tr = r.a?.tr; }
  else if (r.k === "ptrade") it.type = "ptrade";
  else it.type = r.k;
  return it;
}
const DICE_IDX = typeof WeakMap !== "undefined" ? new WeakMap() : null;
/** the luck run's dice results by roll step (stats step index): Map s -> result (rebuilt when the store has more entries) */
function diceResOf(res) {
  const n = Object.keys(res).length, c = DICE_IDX && DICE_IDX.get(res); if (c && c.n === n) return c.m;
  const m = new Map(); Object.values(res).forEach((x) => { if (x && x.k === "dice" && Array.isArray(x.l)) m.set(x.s, x); }); if (DICE_IDX) DICE_IDX.set(res, { n, m }); return m;
}
const ACTION = new Set(["build", "bank", "play", "ptrade", "dev"]);

/** The biggest rounds (not the set-up): by the larger of |change| of `seats`, biggest first. */
export function bigRounds(led, seats, k = LG.TOP) {
  return led.rounds().filter((r) => r.t >= 1).map((r) => led.round(r.t)).filter(Boolean).sort((x, y) => Math.max(...seats.map((q) => Math.abs(y.d[q]))) - Math.max(...seats.map((q) => Math.abs(x.d[q]))) || x.t - y.t).slice(0, k);
}
/** The steps of a round worth showing: the larger of |change| of `seats` at least SHOW_MIN (whole points: 3 and up after rounding), at most 7, in play order. */
export function shownSteps(led, t, seats, min = LG.SHOW_MIN) {
  const rs = roundSteps(led, t); if (!rs) return [];
  return rs.steps.filter((s) => Math.max(...seats.map((q) => Math.abs(s.d[q]))) >= min).sort((x, y) => Math.max(...seats.map((q) => Math.abs(y.d[q]))) - Math.max(...seats.map((q) => Math.abs(x.d[q])))).slice(0, 7).sort((x, y) => x.i - y.i);
}
/** The largest +-se (win chance fraction) over the shown steps of a round, for `seats`. */
export function roundMaxSe(led, t, seats) { return Math.max(0, ...shownSteps(led, t, seats).map((s) => Math.max(...seats.map((q) => s.se[q])))); }

/** Adaptive refinement of the steps of one round: the steps that matter (|change| >= REFINE_MIN for `seats`) get their two positions at more futures, in rounds of REF = [100, 300, 800] (the last level for the biggest few only),
 *  until the +-se of every one of them is at most SE_MAX or the budget is used. value(i, F) -> Promise<{ v, se, F, w }>; store(key, entry) keeps it. live(): false stops.
 *  Returns { positions, maxSe, capped } (capped: steps still above SE_MAX at the end: the card says so). */
export async function refineRound(led, t, seats, value, store, { live = () => true, lanes = 1 } = {}) {
  let positions = 0; const REF = led.mode === "w" ? LG.WREF : LG.REF; // v2.0.40 W: its own levels, stored as "wr:"
  const need = () => { const rs = roundSteps(led, t); return rs ? rs.steps.filter((s) => Math.max(...seats.map((q) => Math.abs(s.d[q]))) >= LG.REFINE_MIN) : []; };
  const bad = (s) => Math.max(...seats.map((q) => s.se[q])) > LG.SE_MAX;
  for (const F of REF) {
    let todo = need().filter((s) => bad(s) && led.F(s.i) < F || bad(s) && led.F(s.i + 1) < F); const pos = new Set();
    if (F === REF[REF.length - 1] && REF.length > 1) todo = todo.sort((a, b) => Math.max(...seats.map((q) => Math.abs(b.d[q]))) - Math.max(...seats.map((q) => Math.abs(a.d[q])))).slice(0, LG.LAST_STEPS); // the last, costly level: the biggest few only
    todo.forEach((s) => { [s.i, s.i + 1].forEach((p) => { const c = p >= led.N ? null : led.alias[p]; if (c != null && led.F(p) < F) pos.add(c); }); });
    // the first pass also refines the steps that are shown but already steady, so the two positions of a step carry the same number of futures
    if (F === REF[0]) need().forEach((s) => { [s.i, s.i + 1].forEach((p) => { const c = p >= led.N ? null : led.alias[p]; if (c != null && led.F(p) < F && shownLike(s, seats)) pos.add(c); }); });
    const list = [...pos]; let next = 0;
    const lane = async (w) => { while (next < list.length && live()) { const c = list[next++]; const x = await value(c, F, { lane: w }); if (!x || !live()) return; store(`${led.K.ref}${c}`, led.keep(x)); positions++; } };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(lanes, list.length)) }, (_, w) => lane(w)));
    if (!live()) break;
    if (!need().some(bad)) break;
  }
  const maxSe = roundMaxSe(led, t, seats), capped = need().filter((s) => shownLike(s, seats) && bad(s)).length;
  return { positions, maxSe, capped };
}
const shownLike = (s, seats) => Math.max(...seats.map((q) => Math.abs(s.d[q]))) >= LG.SHOW_MIN;

/** The player-turns of a round that did something (a build, a trade, a card): [{ pid, from, to, acts }] (record indexes; from = the first action, to = the last). */
export function actionTurns(led, t, ctx) {
  const r = led.round(t); if (!r) return [];
  const by = new Map();
  for (let i = r.a; i <= r.b; i++) { const it = describeStep(i, ctx); if (!ACTION.has(it.type)) continue; const g = by.get(it.pid); if (g) { g.to = i; g.acts.push(i); if (it.type === "dev") g.drawn = true; } else by.set(it.pid, { pid: it.pid, from: i, to: i, acts: [i], drawn: it.type === "dev" }); }
  return [...by.values()];
}
/** B, the progress credit of a player-turn: the position after its last action against "end the turn instead" right before its first action (same futures), per seat:
 *  { d, se, F, pid, from, to } or null (not valued yet). An estimate: it never enters a total. */
export function progressOf(led, turn) {
  const p = led.res[`${led.K.pas}${turn.from}`]; if (!p || (led.mode === "w" && !wOk(p))) return null;
  const Wp = led.unpack(p), Wb = led.W(turn.to + 1), n = led.n, fin = led.fin, F = Math.min(Wp.length, Wb ? Wb.length : Infinity);
  if (!Number.isFinite(F) || F < 2) return null;
  const d = [], se = [];
  for (let q = 0; q < n; q++) { const x = Array.from({ length: F }, (_, j) => (Wb ? Wb[j][q] : fin[q]) - Wp[j][q]), m = mean(x); d.push(m); se.push(Math.sqrt(x.reduce((s, y) => s + (y - m) ** 2, 0) / (F - 1) / F)); }
  return { d, se, F, pid: turn.pid, from: turn.from, to: turn.to, drawn: !!turn.drawn };
}
/** Value the progress credit of the player-turns of a round that matter. value(i, F, { pass: true }). Returns the credits (>= PASS_MIN for the seats or the mover). */
export async function creditRound(led, t, seats, ctx, value, store, { live = () => true } = {}) {
  const out = [];
  for (const turn of actionTurns(led, t, ctx)) {
    if (!live()) break;
    const c0 = led.alias[turn.from]; if (c0 == null) continue;
    const W = led.mode === "w", key = `${led.K.pas}${turn.from}`, F2 = W ? LG.WPASS : 100; // v2.0.40 W: "wp:", first the adaptive W, then F2 futures
    // v2.0.40 W-eff: the first W of "end the turn instead" is paired with the position after the turn (pairAt) and stops once the player's credit is
    // settled (step-mc wValue, w.js pairSettled); the second level only for a credit that is still not settled
    if (W ? !wOk(led.res[key]) : !led.res[key]) { const x = await value(turn.from, W ? null : LG.PASS_F, { pass: true, ...(W ? { pairAt: turn.to + 1, q: turn.pid } : {}) }); if (!x || !live()) break; store(key, led.keep(x)); }
    let c = progressOf(led, turn);
    if (c && Math.max(...seats.map((q) => c.se[q])) > LG.SE_MAX && c.F < F2 && !(W && diffSettled(c.d, c.se, turn.pid, c.F))) { const x = await value(turn.from, F2, { pass: true }); if (x && live()) { store(key, led.keep(x)); c = progressOf(led, turn); } }
    if (c) out.push(c);
  }
  return out;
}
