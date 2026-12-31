// v1.99 The FACTS layer of the post-game analysis (pure data + formatting; no DOM reads). Every number that any post-game screen shows is a typed fact
//   { id, seat, unit, value, label, source }
// in ONE store per review and seat (built once with the model, src/post-model.js `build`, cached with it). The screens (src/post-ui.js, post-tabs.js, post-hist.js)
// may NOT do arithmetic on a displayed number: they ask the store for a fact and the formatter renders it by its unit. The glossary (docs/design/glossary-v199.md)
// defines every id; tests/facts199-ui.js checks that every number on a screen sits in an element with data-fact="<id>:<seat>" and equals the store.
//
// units: wc (win chance, %) · wcDelta (a change of win chance, signed %) · lead (how far a best move was ahead of the next option; NEVER win chance) · pts (game points)
//        count · cards (signed card difference) · acc (Accuracy/Precisie 0-100) · turn · margin (the ± of a move) · rate (win chance per move, 1 decimal)
//        pp (w43: a difference between two spots of one pick in percentage points, signed, no % sign: "1a +9" = 9 points more win chance than your spot)
import { isNL } from "./i18n.js";
import { seOf, SCORE_TRIVIAL as TRIVIAL, STAR_MIN } from "./sim/index.js";
import { inScope, kindOfDecision, tallyKinds, tallyRows } from "./review/coach-rules.js";
import { whyVerdict, TH as VTH, MOVE_THEMES, startPart, startHard } from "./review/verdict.js";
import { measureThemes } from "./review/verdict-data.js";
import { setupChain, setupLineOf } from "./review/setup-line.js";

const r0 = Math.round;
const KIND4 = ["strong", "close", "could", "err"];
const fin = (v) => typeof v === "number" && Number.isFinite(v);
export const UNITS = ["wc", "wcDelta", "lead", "pts", "count", "cards", "acc", "turn", "margin", "rate", "pp"];
const WORDS = {
  en: { wc: "win chance", lead: "lead", pt: "point", pts: "points", card: "card", cards: "cards", dots: "dots" },
  nl: { wc: "winkans", lead: "voorsprong", pt: "punt", pts: "punten", card: "kaart", cards: "kaarten", dots: "stippen" },
};
export const words = () => WORDS[isNL() ? "nl" : "en"];
const loc = () => (isNL() ? "nl-NL" : "en-US");
/** a magnitude in the language's number style (Dutch decimal comma), `dec` decimals */
export const numStr = (v, dec = 0) => { try { return Math.abs(v).toLocaleString(loc(), { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: false }); } catch (_) { return String(Math.abs(v)); } };
const sg = (v, dec = 0) => { const r = Math.round(Math.abs(v) * 10 ** dec) / 10 ** dec; return r === 0 ? "±" : v > 0 ? "+" : "−"; };
const ordinal = (n) => (isNL() ? `${n}e` : `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`);
/** the text of a fact by its unit. o: { word: add the unit word ("+7% win chance", "3 points"), abs: no sign, bare: no % sign } */
export function fmt(f, o = {}) {
  if (!f || !fin(f.value)) return "–";
  const v = f.value, dec = o.dec ?? f.dec ?? 0, W = words(), pct = o.bare ? "" : "%", n = numStr(v, dec), u = f.unit;
  switch (u) {
    case "wc": return `${n}${pct}`;
    case "wcDelta": { const t = `${o.abs ? "" : sg(v, dec)}${n}${pct}`; return o.word ? `${t} ${W.wc}` : t; }
    case "lead": return `+${n}${pct}${o.word === false ? "" : ` ${W.lead}`}`;
    case "pts": return o.word ? `${n} ${r0(v) === 1 ? W.pt : W.pts}` : `${o.plus && r0(v) > 0 ? "+" : o.plus && r0(v) < 0 ? "−" : ""}${n}`;
    case "cards": { const t = `${o.abs ? "" : sg(v, dec)}${n}`; return o.word ? `${t} ${Math.abs(r0(v)) === 1 ? W.card : W.cards}` : t; }
    case "count": return o.ord ? ordinal(v) : o.signed ? `${sg(v, dec)}${n}` : n;
    case "margin": return `±${numStr(v, 1)}${pct}`;
    case "rate": return `${numStr(v, 1)}${pct}`;
    case "pp": return `${sg(v, dec)}${n}`;
    default: return n; // acc, turn
  }
}

/** one store; ids are strings ("startCost"), seats are numbers (or "-" for facts of no seat). A ref is "id" or "id:seat". */
export class Facts {
  constructor(seat = 0, tag = "") { this.seat = seat; this.tag = tag; this.map = new Map(); this.data = {}; }
  key(id, seat) { return `${id}:${seat}`; }
  put(id, seat, unit, value, label = null, source = "post-facts", dec) {
    if (!fin(value)) return null;
    const f = { id, seat, unit, value, label: label || `fact.${id.replace(/\.\d+/g, "")}`, source }; if (dec != null) f.dec = dec;
    this.map.set(this.key(id, seat), f); return f;
  }
  ref(ref) { const i = String(ref).lastIndexOf(":"); return i > 0 && /^(\d+|-)$/.test(ref.slice(i + 1)) ? [ref.slice(0, i), ref.slice(i + 1) === "-" ? "-" : +ref.slice(i + 1)] : [ref, this.seat]; }
  get(ref) { const [id, seat] = this.ref(ref); return this.map.get(this.key(id, seat)) || null; }
  has(ref) { return !!this.get(ref); }
  v(ref) { const f = this.get(ref); return f ? f.value : null; }
  t(ref, o) { const f = this.get(ref); return f ? fmt(f, o) : "–"; }
  keyOf(ref) { const [id, seat] = this.ref(ref); return this.key(id, seat); }
  all() { return [...this.map.values()]; }
  // ── html: every number element carries data-fact ──
  /** a plain number */
  n(ref, o = {}) { const f = this.get(ref); if (!f) return `<span class="px-n z">–</span>`; return `<span class="px-n${o.cls ? ` ${o.cls}` : ""}" data-fact="${this.keyOf(ref)}"${o.bare ? " data-pts" : ""}${o.word ? " data-i18n-skip" : ""}>${fmt(f, o)}</span>`; } // (data-pts: a win-chance change shown as bare points, "−27", by design)
  /** a signed win-chance change as a pill: green ▲ / tinted ▼ for everybody; ±0 stays neutral */
  d(ref, o = {}) {
    const f = this.get(ref); if (!f) return `<b class="px-d z">–</b>`;
    const r = Math.round(f.value * 10 ** (o.dec ?? f.dec ?? 0)), cls = r > 0 ? "up" : r < 0 ? "dn" : "z", k = this.keyOf(ref);
    return `<b class="px-d ${cls}" data-fact="${k}"${o.word ? " data-i18n-skip" : ""}>${r > 0 ? `<i aria-hidden="true">▲</i>` : r < 0 ? `<i aria-hidden="true">▼</i>` : ""}${fmt(f, o)}</b>`;
  }
  /** "+14 lead": the lead of a best move over the next option (never a win-chance change) */
  lead(ref) { const f = this.get(ref); if (!f) return ""; return `<span class="px-lead" data-fact="${this.keyOf(ref)}" data-i18n-skip><b>${fmt(f, { word: false })}</b><small>${words().lead}</small></span>`; }
  /** a phrase with numbers in it: "{n} of {n2} decisions are scored". vars: [ref, opts?] = a number of the store; anything else is plain text (names are never read as refs). The whole phrase is ONE element
   *  with data-fact="ref ref ..." (the localizer reads the phrase as one text, so English templates still turn Dutch). */
  ph(tpl, vars = {}, o = {}) {
    const keys = []; const sub = {}; let pts = false;
    Object.entries(vars).forEach(([k, v]) => {
      if (Array.isArray(v)) { const [ref, oo = {}] = v; if (oo.bare) pts = true; if (this.has(ref)) { keys.push(this.keyOf(ref)); sub[k] = this.t(ref, oo); } else sub[k] = "–"; } else sub[k] = v == null ? "–" : String(v);
    });
    const text = tpl.replace(/\{(\w+)\}/g, (m, k) => (k in sub ? sub[k] : m));
    return keys.length ? `<span class="px-ph" data-fact="${keys.join(" ")}"${pts ? " data-pts" : ""}${o.skip ? " data-i18n-skip" : ""}>${text}</span>` : text;
  }
  /** the same, for a sentence already in the app language (data-i18n-skip) built from `atr` keys: numbers in `vars` are replaced by their tagged element */
  tag(ref, o = {}) { return this.has(ref) ? this.n(ref, o) : "–"; }
}

// ── registry: the test reads the text of any fact back from the page ──
const REG = typeof WeakMap !== "undefined" ? new WeakMap() : null; // review object -> Map(pid -> Facts)
const GLOBAL = { hist: null, bots: null, histrows: [] };
export const setGlobal = (k, S) => { if (k === "histrows") { GLOBAL.histrows.push(S); if (GLOBAL.histrows.length > 300) GLOBAL.histrows.shift(); } else GLOBAL[k] = S; };
if (typeof window !== "undefined") {
  window.__postFacts = {
    /** formatted text of a "id:seat" ref for the review that is open now (and the history / bots stores): the same string the screens show */
    text(ref, o) { const g = window.__colonistGame; const m = g?._rv && REG?.get(g._rv); const stores = [...(m ? m.values() : []), GLOBAL.hist, GLOBAL.bots, ...[...GLOBAL.histrows].reverse()].filter(Boolean); for (const S of stores) { if (S.has(ref)) return S.t(ref, o); } return null; },
    has(ref) { return this.text(ref) != null; },
    /** every fact that is the number of ONE roll (f.roll = the roll's step), of the review that is open now: { id, seat, step, value, text }. The audit (tests/facts199-ui.js) requires one value per (seat, step) on every screen. */
    rolls() { const g = window.__colonistGame; const m = g?._rv && REG?.get(g._rv); const out = []; (m ? m.values() : []).forEach((S) => S.all().forEach((f) => { if (f.roll != null) out.push({ id: f.id, seat: f.seat, step: f.roll, value: f.value, text: S.t(`${f.id}:${f.seat}`) }); })); return out; },
    /** { value, unit, dec } of a ref, for the audit test */
    fact(ref) { const g = window.__colonistGame; const m = g?._rv && REG?.get(g._rv); const stores = [...(m ? m.values() : []), GLOBAL.hist, GLOBAL.bots, ...[...GLOBAL.histrows].reverse()].filter(Boolean); for (const S of stores) { const f = S.get(ref); if (f) return { value: f.value, unit: f.unit, dec: f.dec ?? 0, id: f.id, seat: f.seat }; } return null; },
  };
}
export const register = (R, pid, S) => { if (!R || !REG) return; let mm = REG.get(R); if (!mm) { mm = new Map(); REG.set(R, mm); } mm.set(pid, S); };

// ── cost arithmetic: ONE place ──
const fit = (vals, total) => { // largest remainder: integers (same sign as total) that add up to `total`
  const base = vals.map((v) => Math.trunc(v)), rem = vals.map((v, i) => [Math.abs(v - base[i]), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  let left = total - base.reduce((a, b) => a + b, 0); const step = left >= 0 ? 1 : -1;
  for (let k = 0; left !== 0 && k < 60; k += 1) { base[rem[k % rem.length][1]] += step; left -= step; }
  return base;
};
/** start picks, clear errors and other moves, in whole percent of win chance given up (raw, as the review measured them), the cap on the moves AFTER the start (the best win chance ever held).
 *  The start is shown raw (no scaling). Only the moves after it are limited by the cap, so start + moves = total always holds. */
export function costOf({ start = 0, errors = 0, other = 0, cap = 100 } = {}) {
  const zRaw = errors + other, zet = Math.min(zRaw, Math.max(0, cap - start));
  const [e, o] = zRaw === zet || !zRaw ? [errors, other] : fit([(errors * zet) / zRaw, (other * zet) / zRaw], zet);
  return { start, errors: e, other: o, moves: zet, total: start + zet, capped: zet < zRaw, cap, raw: zRaw };
}

/** places: the winner is 1st, the others by points; equal points share a place. ids: seat ids in table order (winner first), pts: seat id -> points. Returns { seat: { place, tie } } (tie = how many seats share the place) */
export function placesOf(ids, pts) { const out = {}, rest = ids.slice(1); ids.forEach((q, k) => { out[q] = k === 0 ? { place: 1, tie: 1 } : { place: 2 + rest.filter((z) => pts(z) > pts(q)).length, tie: rest.filter((z) => pts(z) === pts(q)).length }; }); return out; }
/** the facts of the whole table (every seat): points, Accuracy, luck, cost split, counts. g: the game, tab: tableOf(g), A: the analysis data layer (or null) */
export function tableFacts(S, g, tab, A) {
  const P = (id, seat, unit, v, label, src, dec) => S.put(id, seat, unit, v, label, src, dec);
  tab.seats.forEach((s) => {
    const q = s.id;
    P("pts", q, "pts", s.pts, "fact.pts", "game");
    if (s.acc != null) P("acc", q, "acc", s.acc, "fact.acc", "summarize");
    const lk = A?.luck?.[q]; if (s.luck != null && lk) { P("luck", q, "wcDelta", lk.total, "fact.luck", "luckSplit"); P("lkSeat", q, "wcDelta", lk.seat, "fact.lkSeat", "luckSplit"); P("lkDice", q, "wcDelta", lk.dice, "fact.lkDice", "luckSplit"); P("lkSteal", q, "wcDelta", lk.steal, "fact.lkSteal", "luckSplit"); P("lkDraw", q, "wcDelta", lk.draw, "fact.lkDraw", "luckSplit"); }
    if (s.cards != null) P("cards", q, "cards", s.cards, "fact.cards", "luck");
    if (s.src) Object.entries(s.src).forEach(([k, v]) => { if (typeof v === "number") P(`src.${k}`, q, "pts", v, "fact.src", "stats.sources"); });
    const bs = A?.bySeat?.[q];
    if (bs?.raw) {
      const c = costOf(bs.raw);
      P("startCost", q, "wcDelta", -c.start, "fact.startCost", "decisions"); P("errCost", q, "wcDelta", -c.errors, "fact.errCost", "decisions"); P("otherCost", q, "wcDelta", -c.other, "fact.otherCost", "decisions");
      P("moveCost", q, "wcDelta", -c.moves, "fact.moveCost", "decisions"); P("movesTotal", q, "wcDelta", -c.total, "fact.movesTotal", "decisions");
      P("errors", q, "count", bs.errors, "fact.errors", "decisions");
      // ONE kind per decision (coach-rules kindOfDecision): the tiles, the list, the Numbers sheet and the history sheet all count these
      // v2.1 the quality rows per seat (coach-rules qualityOf): "q.<row>:<seat>" and their sum "q.n:<seat>" (= that seat's scored decisions = fam.strong + close + could + err + out + start)
      if (bs.quality) { let tot = 0; Object.entries(bs.quality).forEach(([k, v]) => { P(`q.${k}`, q, "count", v, "fact.q", "decisions"); tot += v; }); P("q.n", q, "count", tot, "fact.q", "decisions"); if (bs.nAll != null) P("q.all", q, "count", Math.max(bs.nAll, tot), "fact.qAll", "recorder"); } // v2.0.35 q.all: every decision of that seat ("4 of 19": the rest had one option or no real choice)
      if (bs.kinds) { const K = bs.kinds; ["strong", "close", "could", "err", "out", "start"].forEach((k) => P(`fam.${k}`, q, "count", K[k], "fact.fam", "decisions")); P("fam.good", q, "count", K.strong + K.close, "fact.fam", "decisions"); }
      if (bs.rows) { P("row.good", q, "count", bs.rows.good, "fact.fam", "decisions"); P("row.weak", q, "count", bs.rows.weak, "fact.fam", "decisions"); P("num.cls.good", q, "count", bs.rows.good, "num.cls.good", "decisions"); P("num.cls.could", q, "count", bs.rows.weak, "num.cls.could", "decisions"); } // w42 Good = strong moves + close calls (one class)
    }
    const bf = A?.facts?.[q]; if (bf) ["settlement", "city", "road", "cards", "bank", "player"].forEach((k) => P(`num.${k === "settlement" ? "settlements" : k === "city" ? "cities" : k === "road" ? "roads" : k}`, q, "count", bf[k], `num.${k}`, "stats")), P("num.firstCity", q, "turn", bf.firstCity, "num.firstCity", "stats");
  });
  // places: the winner is 1st; the others by points, equal points share a place ("tied 3rd"): place:seat and tie:seat (how many seats share the place) are facts of every screen that names a place
  if (g.winner) { const pl = placesOf(tab.order, (q) => tab.seats[q].pts); tab.order.forEach((q) => { P("place", q, "count", pl[q].place, "fact.place", "game"); P("tie", q, "count", pl[q].tie, "fact.tie", "game"); }); }
  tab.seats.forEach((s) => { if (s.luck != null && !S.has(`luck:${s.id}`)) P("luck", s.id, "wcDelta", s.luck, "fact.luck", "luckSplit"); if (s.running) { P("runJ", s.id, "count", s.running.j, "fact.run", "review"); P("runN", s.id, "count", s.running.n, "fact.run", "review"); } });
  return S;
}
export const tableStore = (g, tab) => { const S = new Facts(tab.me, "table"); tableFacts(S, g, tab, null); return S; };

// ───────────────────────── the builder ─────────────────────────
const NUMROW = { points: "pts", acc: "acc", cost: "movesTotal", luck: "luck", "cls.errors": "errors" };
/** the id a Numbers-sheet row reads (shared with the screens that show the same number) */
export const numRef = (id) => NUMROW[id] || (/^pts\.(opening|mid|end)$/.test(id) ? `tempo.${id.slice(4)}` : `num.${id}`);
const RES = ["wood", "brick", "sheep", "wheat", "ore"];

/** the whole table + the viewing seat's facts. g: the game, m: the model of seat m.pid (post-model build), tab: tableOf(g). */
export function buildFacts(g, m, tab) {
  const S = new Facts(m.pid), pid = m.pid, A = m.A, n = m.n, P = (id, seat, unit, v, label, src, dec) => S.put(id, seat, unit, v, label, src, dec);
  tableFacts(S, g, tab, A);
  if (A?.tempo?.phases) A.tempo.phases.forEach((ph) => ph.gain.forEach((v, q) => P(`tempo.${ph.id}`, q, "pts", v, "fact.tempo", "tempo")));
  if (A?.tempo?.setup) A.tempo.setup.forEach((v, q) => P("tempo.start", q, "pts", v, "fact.tempo", "tempo"));
  // the hidden points (development-card victory points, only known at the end): what is left of the final points after the start and the phases, so start + phases + hidden = final for every seat
  if (A?.tempo?.phases && A.tempo.setup) { let any = false; tab.seats.forEach((s) => { const q = s.id, vis = S.v(`tempo.start:${q}`) + A.tempo.phases.reduce((a, ph) => a + (S.v(`tempo.${ph.id}:${q}`) ?? 0), 0), h = (S.v(`pts:${q}`) ?? vis) - vis; P("tempo.hidden", q, "pts", h, "fact.tempoHidden", "tempo"); if (h > 0) any = true; }); S.data.tempoHidden = any; }
  const target = g.winPoints || 10; P("target", "-", "pts", target, "fact.target", "settings");
  P("lim.small", "-", "wc", 1, "fact.lim", "constant"); P("lim.err", "-", "wc", 6, "fact.lim", "constant"); P("lim.set1", "-", "wc", 5, "fact.lim", "constant"); P("lim.set2", "-", "wc", 10, "fact.lim", "constant"); P("lim.set3", "-", "wc", 18, "fact.lim", "constant"); P("lim.triv", "-", "wc", Math.round(TRIVIAL * 100), "fact.lim", "constant"); // v2.0.35 every option within this of the played one: no real choice, not scored
  if (A?.limits) { ["opening", "mid", "end"].forEach((k) => { P(`ph.${k}.from`, "-", "turn", A.limits[k][0], "fact.phRange", "limits"); P(`ph.${k}.to`, "-", "turn", A.limits[k][1], "fact.phRange", "limits"); }); P("lim.turns", "-", "count", A.limits.nTurns, "fact.lim", "limits"); }
  P("lim.star", "-", "wc", Math.round(STAR_MIN * 100), "fact.lim", "constant"); // w42 the star of a Good move: every other option at least this far behind (and by twice its own margin)
  P("lim.dots", "-", "count", 6, "fact.lim", "constant"); P("lim.picks", "-", "count", 2, "fact.lim", "constant");
  // ── the viewing seat ──
  const me = pid, bsMe = A?.bySeat?.[me], ds = m.ds, errs = m.errs, c = m.counts;
  const cost = bsMe?.raw ? costOf(bsMe.raw) : null;
  S.cost = cost;
  if (cost) {
    P("capNote", me, "wc", cost.cap, "fact.cap", "decisions");
    P("moveRaw", me, "wcDelta", -cost.raw, "fact.moveRaw", "decisions");
    // the real errors as the review measured them, before the cap: the cards list these, the header shows what counts (errCost); they differ only when the cap shrinks them
    P("errRaw", me, "wcDelta", -bsMe.raw.errors, "fact.errRaw", "decisions");
  }
  // counts
  const startN = ds.filter((d) => d.k === "setup" && d.cls !== "triv").length;
  P("decisions", me, "count", c.total, "fact.decisions", "recorder"); P("scored", me, "count", c.scored, "fact.scored", "decisions"); P("oneOption", me, "count", Math.max(0, c.total - c.scored), "fact.oneOption", "recorder");
  P("startN", me, "count", startN, "fact.startN", "decisions"); P("otherN", me, "count", Math.max(0, c.scored - errs.length - startN), "fact.otherN", "decisions");
  // the Moves list is the ONE source of its tiles: every row (a non-start, scored, in-scope move) has one kind (coach-rules kindOfDecision), the tiles count those kinds
  {
    const kind = {}; m.ds.forEach((d) => { const k = kindOfDecision(d); if (KIND4.includes(k)) kind[d.i] = k; });
    const others = m.other.filter((d) => d.cls !== "triv" && inScope(d)).sort((a, b) => b.gp - a.gp || a.i - b.i), top = others.filter((d) => d.gp >= 1).slice(0, 3);
    const miss = [...errs, ...top], shown = new Set(miss.map((d) => d.i)), rest = others.filter((d) => !shown.has(d.i));
    if (!S.has(`fam.strong:${me}`)) { const K = tallyKinds(m.ds); KIND4.concat(["out", "start"]).forEach((k) => P(`fam.${k}`, me, "count", K[k], "fact.fam", "decisions")); P("fam.good", me, "count", K.strong + K.close, "fact.fam", "decisions"); }
    if (!S.has(`row.good:${me}`)) { const W = tallyRows(m.ds); P("row.good", me, "count", W.good, "fact.fam", "decisions"); P("row.weak", me, "count", W.weak, "fact.fam", "decisions"); }
    P("restN", me, "count", rest.length, "fact.restN", "decisions");
    // the small differences: close calls and could-be-better moves that cost 1% or more (the Overview list, the "other moves" pillar and the Moves tab are the same rows)
    const small = m.ds.filter((d) => (kind[d.i] === "close" || kind[d.i] === "could") && d.gp >= 1).sort((a, b) => b.gp - a.gp || a.i - b.i);
    P("smallDiff", me, "count", small.length, "fact.smallDiff", "decisions"); P("notErrors", me, "count", small.length, "fact.notErrors", "decisions");
    S.data.miss = miss; S.data.rest = rest; S.data.kind = kind; S.data.small = small; S.data.restLt1 = (rest.length ? Math.max(...rest.map((d) => d.gp)) : 0) < 1;
  }
  // every decision: its cost, its margin, the win chance after it
  ds.forEach((d) => {
    P(`mv.${d.i}.cost`, me, "wcDelta", -d.gp, "fact.mvCost", "decisions"); P(`mv.${d.i}.B`, me, "wc", d.B, "fact.mvB", "decisions"); P(`mv.${d.i}.A`, me, "wc", d.A, "fact.mvA", "decisions");
    const se = seOf(d.x); if (se != null) P(`mv.${d.i}.margin`, me, "margin", Math.max(0.5, Math.round(se * 1000) / 10), "fact.margin", "decisions");
  });
  // visible points before an error / a rule chip
  const win = target;
  m.lesson1.forEach((e) => { if (e.vis != null) P(`mv.${e.i}.vis`, me, "pts", e.vis, "fact.vis", "stats.vp"); });
  (m.lesson3 || []).forEach((r, k) => { P(`rule.${r.phase}.cost`, me, "wcDelta", r.cost, "fact.ruleCost", "phaseCost"); r.chips.forEach((q, j) => { if (q.gp != null) P(`mv.${q.i}.cost`, me, "wcDelta", -q.gp, "fact.mvCost", "decisions"); if (q.pts != null) P(`rule.${r.phase}.pts.${j}`, me, "pts", q.pts, "fact.vis", "stats.vp"); }); });
  void win;
  // pillars and the phase costs
  const startC = cost ? cost.start : ds.filter((d) => d.k === "setup").reduce((a, d) => a + d.gp, 0);
  if (cost) {
    const lim = A.limits, phKey = (t) => (t <= lim.opening[1] ? "opening" : t <= lim.mid[1] ? "mid" : "end"), raw = { opening: 0, mid: 0, end: 0 };
    errs.forEach((d) => { raw[phKey(d.t)] += d.gp; });
    const tot = raw.opening + raw.mid + raw.end, ph = tot ? fit([raw.opening, raw.mid, raw.end].map((v) => (v * cost.errors) / tot), cost.errors) : [0, 0, 0];
    ["opening", "mid", "end"].forEach((k, i) => P(`phase.${k}`, me, "wcDelta", -ph[i], "fact.phaseCost", "decisions"));
  }
  // the start review: picks, the best spot, the shortlist
  const picks = m.start?.picks || [];
  picks.forEach((p) => {
    const nn = p.n; P(`pick${nn}.win`, me, "wc", p.win, "fact.pickWin", "review.cands"); P(`pick${nn}.best`, me, "wc", p.best, "fact.pickBest", "review.cands"); P(`pick${nn}.cost`, me, "wcDelta", -p.gp, "fact.pickCost", "review.cands"); P(`pick${nn}.gain`, me, "wcDelta", p.gp, "fact.pickGain", "review.cands");
    if (p.spot) { P(`pick${nn}.dots`, me, "count", p.spot.total, "fact.dots", "board"); RES.forEach((r) => { if (p.spot.dots?.[r] > 0) P(`pick${nn}.dots.${r}`, me, "count", p.spot.dots[r], "fact.dots", "board"); }); }
    const top = p.shortlist?.[0]; if (top?.spot) P(`pick${nn}.bestDots`, me, "count", top.spot.total, "fact.dots", "board");
    // w43 sl<n>.<k>.dv: every other spot against your pick, in percentage points (the best spot: A - B = the pick's gap exactly)
    (p.shortlist || []).forEach((q, k) => { if (!(q.played || q.best)) { P(`sl${nn}.${k}.win`, me, "wc", q.win, "fact.slWin", "review.cands"); } if (!q.played && fin(q.win) && fin(p.win)) P(`sl${nn}.${k}.dv`, me, "wcDelta", q.win - p.win, "fact.slDiff", "review.cands"); if (q.spot) { P(`sl${nn}.${k}.dots`, me, "count", q.spot.total, "fact.dots", "board"); RES.forEach((r) => { if (q.spot.dots?.[r] > 0) P(`sl${nn}.${k}.dots.${r}`, me, "count", q.spot.dots[r], "fact.dots", "board"); }); } });
  });
  S.slRef = (nn, k, p) => { const q = p.shortlist[k]; return { dv: q.played ? null : `sl${nn}.${k}.dv`, win: q.played ? `pick${nn}.win` : q.best ? `pick${nn}.best` : `sl${nn}.${k}.win`, dots: q.spot ? (q.played ? `pick${nn}.dots` : k === 0 ? `pick${nn}.bestDots` : `sl${nn}.${k}.dots`) : null }; };
  // best moves: the lead over the next option
  (m.bestRows || []).forEach((o) => P(`lead.${o.d.i}`, me, "lead", o.gain, "fact.lead", "decisions"));
  // tempo / builds / income / measures / rival
  m.builds?.rows?.forEach((rw, q) => P("builds", q, "count", rw.length, "fact.builds", "stats"));
  m.income?.forEach((r) => { r.res.forEach((v, k) => P(`inc.${RES[k]}`, r.id, "count", v, "fact.inc", "stats.prod")); P("inc.tot", r.id, "count", r.tot, "fact.inc", "stats.prod"); });
  m.measures?.forEach((r) => {
    r.vals.forEach((v, q) => { P(`meas.${r.k}`, q, "count", v, "fact.meas", "stats", Number.isInteger(v) ? 0 : 1); P(`rank.${r.k}`, q, "count", 1 + r.vals.filter((z) => z > v).length, "fact.rank", "stats"); });
    P(`measBest.${r.k}`, me, "count", r.bestOther, "fact.measBest", "stats", Number.isInteger(r.bestOther) ? 0 : 1); P(`measDiff.${r.k}`, me, "count", r.diff, "fact.measDiff", "stats", Number.isInteger(r.diff) ? 0 : 1);
  });
  if (m.measures?.length) { const up = m.measures.filter((r) => r.mark === "up").length, dn = m.measures.filter((r) => r.mark === "dn").length; P("planUp", me, "count", up, "fact.plan", "stats"); P("planDn", me, "count", dn, "fact.plan", "stats"); }
  if (m.rival) { const R = m.rival; P("rival.theirs", me, "pts", R.theirs, "fact.rival", "tempo"); P("rival.mine", me, "pts", R.mine, "fact.rival", "tempo"); P("rival.theirBuilds", me, "count", R.theirBuilds, "fact.builds", "stats"); P("rival.myBuilds", me, "count", R.myBuilds, "fact.builds", "stats"); }
  // the key moments: one fact set per step
  const tl = m.timeline;
  if (tl) {
    const put = (p) => { const dice = p.dice ?? p.a - p.b, after = p.e - p.a, mv = p.move ? after : 0; P(`mom.${p.S}.d`, me, "wcDelta", p.d, "fact.momD", "win chance"); P(`mom.${p.S}.move`, me, "wcDelta", mv, "fact.momMove", "win chance"); P(`mom.${p.S}.dice`, me, "wcDelta", dice, "fact.momDice", "win chance").roll = p.S; P(`mom.${p.S}.rest`, me, "wcDelta", p.d - dice - mv, "fact.momRest", "win chance"); const st = g._st?.steps?.[p.S - 1]; if (st && st[2] != null) P(`mom.${p.S}.roll`, me, "count", st[2] + st[3], "fact.roll", "stats"); };
    // v2.0.24 a ROUND moment (the pins and the list under the Overview's chart): its number is the line's change over that turn, split into own move · dice · rest (rnd.<T>.*);
    // the dice part is the luck run's numbers of the round's rolls added up (so it is not "one roll": no .roll tag). The step moments the headline names keep mom.<S>.*.
    const putR = (p) => { P(`${p.k}.d`, me, "wcDelta", p.d, "fact.momD", "win chance"); P(`${p.k}.move`, me, "wcDelta", p.move, "fact.momMove", "win chance"); P(`${p.k}.dice`, me, "wcDelta", p.dice, "fact.momDice", "win chance"); P(`${p.k}.rest`, me, "wcDelta", p.rest, "fact.momRest", "win chance"); if (p.rollS != null && p.roll != null) P(`${p.k}.roll`, me, "count", p.roll, "fact.roll", "stats"); };
    [...tl.pins, ...(tl.all || [])].forEach((p) => (p.round ? putR(p) : put(p))); (tl.steps || []).forEach(put);
    P("momN", me, "count", tl.pins.length + (tl.all || []).filter((p) => !tl.pins.some((q) => q.T === p.T)).length, "fact.momN", "win chance");
    // v2.0.41 the Move quality table's Start row: every seat's win chance right after the set-up (the round line's first point, the same number as su.after / vd.after of the Moves
    // board's start box) minus the fair share (100 / players, su.fair), whole percent. The id carries the viewed seat (start.<me>.d:<seat>): the round line is the one of THIS page's
    // model, and the review's stores are searched together, so another page's (later, refined) line never collides with it
    const fs = r0(100 / (m.n || g.players.length)); Object.entries(tl.lines || {}).forEach(([q, ln]) => { if (ln?.length) P(`start.${me}.d`, +q, "wcDelta", r0(ln[0][1] * 100) - fs, "fact.startD", "win chance"); });
    const mine = tl.lines[me]; if (mine?.length) { P("tl.from", me, "wc", r0(mine[0][1] * 100), "fact.tl", "win chance"); P("tl.to", me, "wc", r0(mine[mine.length - 1][1] * 100), "fact.tl", "win chance"); }
  }
  P("takeN", me, "count", (m.takeaway || []).length, "fact.takeN", "takeaway");
  setupFacts(S, g, m);
  // the waterfall: fair share, start picks, moves, luck, the others, the end
  resultOf(S, g, m);
  waterfall(S, g, m, cost);
  headlineFacts(S, g, m);
  verdictFacts(S, g, m);
  return S;
}

/** v2.0.25 the why-verdict (src/review/verdict.js): the measured win chance right after the set-up (vd.after: the first value of the round line), the highest one held after it (vd.peak),
 *  and the bucket the rule picks from the store's own facts (fair, luck, lkSeat, moveCost, pts, target, acc). S.data.vd = null when a base number is missing (no waterfall, no line).
 *  v2.0.26 THEMES: the concrete themes' numbers (src/review/verdict-data.js measureThemes) go into the store too (vd.<theme>.*), only for the themes that fired; vd.refs[theme] maps each
 *  placeholder of the theme's words to its fact. */
function verdictFacts(S, g, m) {
  const me = m.pid, line = m.timeline?.lines?.[me]; S.data.vd = null;
  // w73 the real errors in the Move quality table (Mistake + Blunder, start picks included) of you and the winner: "the winner played well" only when the winner made no more
  const errsOf = (a, b, val) => { const e = (q) => (S.has(`q.n:${q}`) ? (val(`q.mistake:${q}`) ?? 0) + (val(`q.blunder:${q}`) ?? 0) : null); const err = e(a), werr = b === a ? null : e(b); return err != null && werr != null ? { err, werr } : {}; };
  if (!line?.length || !S.has(`fair:${me}`) || !S.has(`moveCost:${me}`) || g.winner?.id == null) return;
  S.put("vd.after", me, "wc", r0(line[0][1] * 100), "fact.vdAfter", "win chance"); S.put("vd.peak", me, "wc", r0(Math.max(...line.map((q) => q[1])) * 100), "fact.vdPeak", "win chance");
  const w = g.winner.id, others = g.players.map((p) => p.id).filter((q) => q !== me), v = (r) => S.v(r);
  const thin = (S.v(`scored:${me}`) ?? 99) < 5; // (post-ui THIN: too few scored moves, the moves are not judged)
  const cost = S.cost, scale = cost?.raw ? cost.moves / cost.raw : 1;
  let mt = null; try { mt = measureThemes(g, m, { scale }); } catch (e) { mt = null; }
  const vd = whyVerdict({ thin, won: w === me, n: g.players.length, fair: v(`fair:${me}`), after: v(`vd.after:${me}`), peak: v(`vd.peak:${me}`), luck: v(`luck:${me}`), seat: v(`lkSeat:${me}`), prior: v(`su.anchor:${me}`), moves: v(`moveCost:${me}`),
    pts: v(`pts:${me}`), target: v("target:-"), second: others.length ? Math.max(...others.map((q) => v(`pts:${q}`) ?? 0)) : null, acc: thin ? null : v(`acc:${me}`), wacc: w === me ? null : v(`acc:${w}`), ...errsOf(me, w, v), ...(mt || {}) });
  if (vd) {
    vd.winner = w; vd.hasLuck = S.has(`luck:${me}`); vd.refs = {}; vd.res = {};
    const P = (id, unit, val, src) => (S.put(`vd.${id}`, me, unit, val, `fact.vd.${id.replace(/\..*$/, "")}`, src) ? `vd.${id}:${me}` : null);
    const second = others.slice().sort((a, b) => (v(`pts:${b}`) ?? 0) - (v(`pts:${a}`) ?? 0))[0];
    vd.themes.forEach((t) => {
      const id = t.id, R = (vd.refs[id] = {});
      if (MOVE_THEMES.includes(id)) { const x = mt.mv[id]; R.n = P(`${id}.n`, "count", x.n, "decisions"); R.cost = P(`${id}.cost`, "wcDelta", -x.cost, "decisions"); }
      else if (id === "boxed") { R.n = P("boxed.n", "count", mt.box.n, "board"); R.T = P("boxed.T", "count", mt.box.T, "board"); R.r = P("boxed.r", "count", VTH.boxRoads, "constant"); }
      else if (id === "ceiling") { R.max = P("ceiling.max", "pts", mt.ceil.max, "board"); R.target = P("ceiling.target", "pts", v("target:-"), "settings"); }
      else if (id === "stuck") { R.n = P("stuck.n", "count", mt.stuck.n, "hand"); R.h = P("stuck.h", "count", VTH.stuckHand, "constant"); vd.res[id] = mt.stuck.res; }
      else if (id === "discard") R.n = P("discard.n", "count", mt.disc.n, "stats");
      else if (id === "robbed") { R.n = P("robbed.n", "count", mt.rob.n, "board"); R.next = P("robbed.next", "count", mt.rob.next, "board"); }
      else if (id === "scarce") { R.n = P("scarce.n", "count", mt.scarce.n, "stats.prod"); R.T = P("scarce.T", "count", mt.scarce.T, "stats.prod"); R.other = P("scarce.other", "count", mt.scarce.other, "stats.prod"); vd.res[id] = mt.scarce.res; }
      else if (id === "close" && w === me && second != null) R.second = `pts:${second}`;
      else if (id === "turn") { R.t = P("turn.t", "turn", mt.top.t, "decisions"); R.cost = P("turn.cost", "wcDelta", -mt.top.cost, "decisions"); vd.kinds = { pk: mt.top.pk, bk: mt.top.bk }; }
      else if (id === "event") { R.t = P("event.t", "turn", mt.ev.t, "luck"); R.cost = P("event.cost", "wcDelta", mt.ev.w, "luck"); if (mt.ev.roll != null) R.roll = P("event.roll", "count", mt.ev.roll, "luck"); vd.ev = { kind: mt.ev.kind, up: mt.ev.w > 0 }; }
      else if (id === "cold") { mt.cold.nums.forEach((x, i) => { R[`num${i + 1}`] = P(`cold.num${i + 1}`, "count", x.num, "stats.dice"); }); R.obs = P("cold.obs", "count", mt.cold.obs, "stats.dice"); R.exp = P("cold.exp", "count", mt.cold.exp, "stats.dice"); }
    });
  }
  S.data.vd = vd;
}

/** The result line of a game ("Blaauw won 10–5"): the winner and the two point facts it names. It needs no review, so a game with too few scored moves (no waterfall) still says who won. */
function resultOf(S, g, m) {
  const me = m.pid, w = g.winner?.id ?? null; S.data.res = null; if (w == null) return;
  const oth = tab0(S, g).filter((q) => q !== w).sort((a, b) => (S.v(`pts:${b}`) ?? 0) - (S.v(`pts:${a}`) ?? 0)), won = w === me;
  S.data.res = { won, winner: g.players[w].name, left: `pts:${won ? me : w}`, right: won ? `pts:${oth[0]}` : `pts:${me}` };
}

/** Fair share + start picks + moves + luck + others = end, exactly (whole percent). Luck is each seat's own estimate (seat order included); the others are the remainder. */
function waterfall(S, g, m, cost) {
  const me = m.pid, A = m.A, L = A?.you?.ledger; if (!L || !cost) { S.data.wf = null; return; }
  const P = (id, unit, v, label) => S.put(id, me, unit, v, label, "waterfall");
  const lk = A.luck?.[me], hasLuck = !!lk, from = L.from, to = L.to;
  // v2.0.39 with the set-up line (setupFacts): the start is the measured prior (board and seat order, not the fair share), then the start picks (minus their regret), then the others'
  // picks and the re-measuring between picks (setupRest) up to the win chance right after the set-up. The seat order is then inside the prior, so the luck row leaves it out (wfLuck).
  const su = S.has(`su.anchor:${me}`) && S.has(`su.after:${me}`), prior = su ? S.v(`su.anchor:${me}`) : null, aftSu = su ? S.v(`su.after:${me}`) : null;
  const start = -cost.start, moves = -cost.moves, luck = hasLuck ? (su ? lk.total - (lk.seat || 0) : lk.total) : 0;
  const rest = su ? aftSu - prior - start : null, others = su ? to - aftSu - moves - luck : to - from - start - moves - luck;
  // the real result: the review's last measured point can be before the end of the game; the step to 100% (won) or 0% (lost) is its own fact
  const wId = g.winner?.id ?? null, fin0 = wId == null ? null : wId === me ? 100 : 0, after = fin0 != null && fin0 !== to ? fin0 - to : null, endV = after != null ? fin0 : to;
  P("fair", "wc", from, "fact.fair"); P("end", "wc", endV, "fact.end"); if (after != null) S.put("afterLast", me, "wcDelta", after, "fact.afterLast", "waterfall"); S.put("startCost", me, "wcDelta", start, "fact.startCost", "decisions"); S.put("moveCost", me, "wcDelta", moves, "fact.moveCost", "decisions");
  if (hasLuck) S.put("luck", me, "wcDelta", lk.total, "fact.luck", "luckSplit"); P("others", "wcDelta", others, "fact.others");
  if (su) { P("wf.board", "wcDelta", prior - from, "fact.wfBoard"); P("setupRest", "wcDelta", rest, "fact.setupRest"); if (hasLuck) P("wfLuck", "wcDelta", luck, "fact.wfLuck"); }
  P("wf.to", "wc", to, "fact.wfRun");
  const run = su ? [from, prior, prior + start, aftSu, aftSu + moves, aftSu + moves + luck, to] : [from, from + start, from + start + moves, from + start + moves + luck, to]; if (after != null) run.push(endV); run.forEach((v, i) => P(`wf.run.${i}`, "wc", v, "fact.wfRun"));
  const lo = Math.min(0, ...run), hi = Math.max(100, ...run), span = hi - lo || 1, pc = (v) => Math.round(((v - lo) / span) * 1000) / 10;
  const seg = (a, b) => ({ left: pc(Math.min(a, b)), width: Math.max(1.2, Math.round((Math.abs(b - a) / span) * 1000) / 10) });
  const k0 = su ? 2 : 1, last = run.length - (after != null ? 2 : 1);
  S.data.wf = { hasLuck, run, su, geo: { fair: seg(0, from), board: su ? seg(0, prior) : null, start: seg(run[k0 - 1], run[k0]), rest: su ? seg(run[2], run[3]) : null, moves: seg(run[k0 + (su ? 1 : 0)], run[k0 + (su ? 2 : 1)]), luck: seg(run[last - 2], run[last - 1]), others: seg(run[last - 1], run[last]), after: after != null ? seg(run[last], run[last + 1]) : null, end: seg(0, endV) }, after: after != null };
  P("perMove", "rate", m.counts.scored ? Math.abs(moves) / m.counts.scored : null, "fact.perMove");
  // sub-lines: the start picks that cost, the biggest miss after the start, the biggest roll on the side of the luck total
  const costly = (m.start?.picks || []).filter((p) => p.gp >= 1); S.data.wf.picks = costly.map((p) => p.n);
  // w42 the biggest miss is a move the Overview rows call weaker or an error (coach-rules kindOfDecision "could" / "err"), never a close call ("Nipte keuze"); with no such
  // move but a costly close call there is no miss line at all (wf.missAny: some move cost 1 or more, so "no miss of 1 or more" would not be true either)
  const costlyMv = m.ds.filter((d) => d.k !== "setup" && d.cls !== "triv" && inScope(d) && d.gp >= 1);
  const miss = costlyMv.filter((d) => ["could", "err"].includes(kindOfDecision(d))).sort((a, b) => b.gp - a.gp || a.i - b.i)[0] || null; S.data.wf.miss = miss; S.data.wf.missAny = costlyMv.length > 0;
  const sw = swings(g, me), sign = luck >= 0 ? 1 : -1;
  const roll = sw.filter((x) => !x.seven && x.roll != null && Math.sign(x.dice) === sign && Math.abs(x.dice) >= 1).sort((p, q) => Math.abs(q.dice) - Math.abs(p.dice))[0] || null;
  if (roll) { S.put("roll1.d", me, "wcDelta", roll.dice, "fact.roll1", "win chance").roll = roll.S; S.put("roll1.n", me, "count", roll.roll, "fact.roll", "stats"); S.data.wf.roll = roll; }
}

/** v2.0.39 the set-up line of the viewed seat (src/review/setup-line.js via m.su). w43 every "before" number is the ANCHOR: su.anchor = the win chance right before this seat's FIRST
 *  pick, measured by that pick's own check (its best option; the picks before it are inside it). Then su.after (right after the set-up = the round line's first point, another
 *  estimator and moment), su.mine (the seat's own pick steps = minus its start regret = startCost), su.rest = after - anchor - mine = su.oth (the others' picks after the anchor) +
 *  su.jn (the re-measuring between picks, the last step to the round line included), su.start = after - anchor, and every pick: su.p.<j>.b / .a / .d (before, after, step), .jn (the
 *  junction before it), .margin (the review's own margin of the picker's gap, the seat's own picks only). Whole percent, so they add up exactly. su.early: picks before the anchor.
 *  w43b the summary card splits the rest only where it is a game event: su.btw = the others' picks BETWEEN the seat's own picks (su.nb of them), su.rst = su.rest - su.btw (the
 *  others' picks after the seat's last pick and the re-measuring between the per-pick checks and the game line: estimator drift, never shown as its own line). */
function setupFacts(S, g, m) {
  const me = m.pid, L = m.su, P = (id, unit, v, label, src = "setup line") => S.put(id, me, unit, v, label, src);
  S.data.su = null; if (!L) return;
  P("su.anchor", "wc", L.anchor, "fact.suAnchor"); P("su.fair", "wc", r0(100 / m.n), "fact.fair"); P("su.seat", "wcDelta", L.anchor - r0(100 / m.n), "fact.suSeat"); /* w44 the seat and the board against a fair share (context, not in the set-up sum) */ P("su.mine", "wcDelta", L.mine, "fact.suMine"); P("su.last", "wc", L.last, "fact.suLast"); P("su.early", "count", L.early, "fact.suEarly");
  if (L.after != null) { P("su.after", "wc", L.after, "fact.vdAfter"); P("su.rest", "wcDelta", L.rest, "fact.setupRest"); P("su.start", "wcDelta", L.after - L.anchor, "fact.suStart"); P("su.close", "wcDelta", L.close, "fact.suJn"); P("su.jn", "wcDelta", L.jn, "fact.suJn"); P("su.oth", "wcDelta", L.oth, "fact.suOth"); P("su.btw", "wcDelta", L.btw, "fact.suBtw"); P("su.rst", "wcDelta", L.rst, "fact.suRst"); P("su.nb", "count", L.nb, "fact.suNb"); if (L.two) P("su.j2", "wcDelta", L.j2, "fact.suJ2"); P("su.rx", "wcDelta", L.rx, "fact.suRx"); } // w45 the rest as re-check at the last pick (su.j2) + the others and drift (su.rx)
  L.picks.forEach((p) => {
    const k = `su.p.${p.j}`; P(`${k}.b`, "wc", p.b, "fact.suB"); P(`${k}.a`, "wc", p.a, "fact.suA"); P(`${k}.d`, "wcDelta", p.d, "fact.suD"); P(`${k}.jn`, "wcDelta", p.jn, "fact.suJn");
    if (p.pid === me) { if (p.se != null) P(`${k}.margin`, "margin", Math.max(0.5, Math.round(p.se * 1000) / 10), "fact.margin", "decisions"); P(`${k}.gp`, "wcDelta", -p.gp, "fact.pickCost", "decisions"); }
  });
  S.data.su = { picks: L.picks.map((p) => ({ j: p.j, pid: p.pid, k: p.k, mine: p.pid === me, best: p.best, i: p.i })), after: L.after != null, j1: L.j1, early: L.early };
}
/** w43 the anchor of a seat (its win chance right before its first set-up pick, by that pick's own check), or null (no line: old reviews, set-up picks not all reviewed). */
export function anchorOf(g, pid) {
  const R = g?._rv; if (!R?.revs || !R.recs) return null;
  try { const L = setupLineOf(setupChain(R.revs, R.recs, g.players.length), pid); return L ? L.anchor : null; } catch (_) { return null; }
}

/** the piece a player built in a step ("settlement" | "city" | "road") or "card" for a development card bought, else null */
export const buildKindAt = (st, S, actor) => { let k = null; try { (st.stepEvents?.[S] || []).forEach((e) => { if (e[1] === "b" && e[2] === actor && ["s", "c", "r"].includes(e[3])) k = { s: "settlement", c: "city", r: "road" }[e[3]]; else if (e[1] === "v" && e[2] === actor && !k) k = "card"; }); } catch (_) { k = null; } return k; };
const tab0 = (S, g) => g.players.map((p) => p.id);
/** THE roll fact (v1.99 r1): what ONE roll did to a seat's win chance, in whole percent, always the luck run's own number for that roll (src/review-luck.js, the value the Luck tab lists).
 *  Map: step S (1-based) -> percent. The timeline, the waterfall, the headline, the Luck tab and the AI tab all read this one number; the review's before/after look only
 *  gives the step's TOTAL swing and the actor's own move. Empty while the luck run has no result for the roll (then the look's own a - b stands in, and no luck is shown anywhere). */
export function rollLuckMap(g, pid) {
  const m = new Map(); let L = null; try { L = g._lkStore?.(); } catch (_) { L = null; }
  if (L?.res) Object.values(L.res).forEach((r) => { if (r && r.k === "dice" && r.l && r.l[pid] != null && Number.isFinite(r.s)) m.set(r.s + 1, r0(r.l[pid] * 100)); });
  return m;
}
/** every step of the game as this seat's win-chance swing, in whole percent: { S, T, actor, roll, seven, b, a, e, d, dice, move }. d = the step's total swing (the review's look, e - b), dice = the roll's luck (rollLuckMap),
 *  move = the actor's own play after the roll (e - a, only when the seat is the actor). The pin line "move · dice · rest" has rest = d - dice - move (what is left of the swing). */
export function swings(g, pid) {
  const st = g._st; let look = null; try { look = g._rvLook(); } catch (_) { look = null; }
  if (!look || !st) return [];
  const awards = new Set((st.awards || []).map((q) => q.s)), lk = rollLuckMap(g, pid);
  return look.steps.map((x) => { const stp = st.steps[x.S - 1], b = r0(x.b[pid] * 100), a = r0(x.a[pid] * 100), e = r0(x.e[pid] * 100), actor = stp && stp[1] >= 0 ? stp[1] : null, roll = stp ? stp[2] + stp[3] : null;
    return { S: x.S, T: st.turnOf[x.S], actor, roll, seven: roll === 7, b, a, e, d: e - b, dice: lk.has(x.S) ? lk.get(x.S) : a - b, move: actor === pid ? e - a : 0 }; }).filter((x) => x.actor != null && !awards.has(x.S));
}

/** The start really was behind (src/review/verdict.js startWeak on the same parts as the why-verdict): after = the round line's first value (the measured win chance right after the
 *  set-up), fair = the ledger's fair share, minus the seat order of the luck run. false when a part is missing (then the start is never blamed). */
export function startBehind(g, pid, A) {
  let look = null; try { look = g._rvLook(); } catch (_) { look = null; }
  const b0 = look?.steps?.[0]?.b?.[pid], fair = A?.you?.ledger?.from ?? (g.players?.length ? r0(100 / g.players.length) : null), lk = A?.luck?.[pid];
  if (b0 == null) return false;
  const after = r0(b0 * 100); // v2.0.41 the verdict's rule (startHard): a weak start part AND below the fair share by more than START_MARGIN
  return startHard(startPart({ after, fair, luck: lk ? lk.total : null, seat: lk ? lk.seat : null, prior: anchorOf(g, pid) }), fair, after);
}
/** the start picks are a REASON of the result (a "Start pick" or "Despite: start pick" row of the player page's Why card) only when they cost nothing or the start really was behind;
 *  else their cost is only a comparison with best play (a neutral row). cost: the startCost fact (<= 0). */
export const startIsReason = (g, pid, A, cost) => !cost || startBehind(g, pid, A);
/** What the headline says, from the numbers alone (A = the analysis data layer, pid = the seat): { won, own, luck }
 *  own: { k: "start" (pick: the one costly pick, or null) | "miss" (i: the decision) | "best" (S, T: the step) | "clean" }, the biggest OWN-controlled part
 *  luck: { k: "own", good } when the seat's own luck is large (8% or more), else { k: "roller", actor, Ts, steps, sum, good } = the rolls of ONE other player that moved this seat's win chance
 *  on the side of the result (8% or more together), else null. Luck is only named when it is large, and then with whose rolls they were. */
export function headPlan(g, pid, won, A) {
  const bs = A?.bySeat?.[pid], ds = A?.you?.ds; if (!bs?.raw || !ds) return null;
  const cost = costOf(bs.raw), side = (v) => (won ? v : -v), sw = swings(g, pid);
  const miss = ds.filter((d) => d.k !== "setup" && d.cls !== "triv" && inScope(d) && d.gp >= 1).sort((a, b) => b.gp - a.gp || a.i - b.i)[0] || null;
  const best = won ? sw.filter((x) => x.move >= 8).sort((a, b) => b.move - a.move)[0] || null : null;
  // v2.0.32 the start is only named when it really was behind: the verdict's own start part (win chance after the set-up - fair share - seat order) is weak (verdict.js startWeak).
  // cost.start is what the picks gave up against the best picks found (a counterfactual): a large one with a fair-share start is no "despite your start" (live game v2.0.31: 25% after, fair 25%, picks -41%).
  const weak = startBehind(g, pid, A);
  let own;
  if (won) own = weak && cost.start >= 5 ? { k: "start" } : best ? { k: "best", S: best.S, T: best.T, kind: buildKindAt(g._st, best.S, pid) || "move" } : miss && miss.gp >= 5 ? { k: "miss", i: miss.i } : { k: "clean" };
  else { const mc = miss ? miss.gp : 0, cs = weak ? cost.start : 0; own = cs >= 3 && cs >= mc ? { k: "start" } : mc >= 3 ? { k: "miss", i: miss.i } : cs >= 3 ? { k: "start" } : { k: "clean" }; }
  if (own.k === "start") { const cp = (A.you.startReview?.picks || []).filter((p) => p.gp >= 1).sort((a, b) => b.gp - a.gp); own.pick = cp[0]?.n ?? null; own.single = cp.length === 1 && cp[0].gp === cost.start; }
  const lkv = A.luck?.[pid]?.total; let luck = null;
  if (lkv != null && Math.abs(lkv) >= 8) {
    // the Luck tab's total (every roll, steal, draw and the seat order). One roll is NAMED only when it is large: at least 5% and at least half of the total, on the total's side (so the name is never false);
    // otherwise the headline says the luck was spread over many rolls and names nobody.
    const big = sw.filter((x) => !x.seven && x.roll != null && Math.sign(x.dice) === Math.sign(lkv) && Math.abs(x.dice) >= 5 && Math.abs(x.dice) >= Math.abs(lkv) / 2).sort((a, b) => Math.abs(b.dice) - Math.abs(a.dice) || a.S - b.S)[0] || null;
    luck = { k: "own", good: lkv > 0, ev: big ? { S: big.S, T: big.T, actor: big.actor, roll: big.roll } : null };
  }
  else {
    const byActor = new Map(); sw.filter((x) => !x.seven && x.actor !== pid && side(x.dice) >= 3).forEach((x) => { (byActor.get(x.actor) || byActor.set(x.actor, []).get(x.actor)).push(x); });
    let top = null; byActor.forEach((l, a) => { const t2 = l.sort((p, q) => side(q.dice) - side(p.dice)).slice(0, 2).filter((x, i, arr) => arr.findIndex((y) => y.T === x.T) === i), sum = t2.reduce((s, x) => s + x.dice, 0); if (Math.abs(sum) >= 8 && (!top || Math.abs(sum) > Math.abs(top.sum))) top = { actor: a, steps: t2.sort((p, q) => p.T - q.T), sum }; });
    if (top) luck = { k: "roller", actor: top.actor, Ts: top.steps.map((x) => x.T), steps: top.steps.map((x) => x.S), sum: top.sum, good: won };
  }
  return { won, own, luck };
}
function headlineFacts(S, g, m) {
  const plan = headPlan(g, m.pid, m.won, m.A); S.data.head = plan;
  // a named roller is a PART of the others row ("among them"): it is only named when it is on the row's side and not bigger than the row
  if (plan?.luck?.k === "roller") { const ot = S.v(`others:${m.pid}`); if (ot == null || Math.sign(ot) !== Math.sign(plan.luck.sum) || Math.abs(plan.luck.sum) > Math.abs(ot)) plan.luck = null; }
  if (plan?.luck?.k === "own" && plan.luck.ev) { const e = plan.luck.ev; S.put("hl.ev.d", m.pid, "wcDelta", S.v(`mom.${e.S}.dice:${m.pid}`) ?? (swings(g, m.pid).find((x) => x.S === e.S)?.dice ?? 0), "fact.hlRoll", "headline").roll = e.S; S.put("hl.ev.n", m.pid, "count", e.roll, "fact.roll", "stats"); }
  if (plan?.luck?.k === "roller") { S.put("hl.rolls", m.pid, "wcDelta", plan.luck.sum, "fact.hlRolls", "headline"); if (S.data.wf) S.data.wf.rolls = plan.luck; }
}

// ── luck rows (Luck tab) ──
/** The rows of one seat's luck list, in the unit asked: win chance or cards. Every value is a fact in the store. Groups are one per TURN (a roll, a card and a steal of one turn add up).
 *  Cards mode: a group is in cards when one of its events has a card figure (a die roll), else in win chance (a 7, a steal, a drawn card: they have no card count). */
export function luckRows(S, g, m, q, unit, showOthers) {
  const cards = unit === "cards", pre = `lk${cards ? "c" : "w"}`;
  let list = []; try { list = g._lkList(q).filter((x) => x.own); } catch (_) { list = []; }
  const seatW = (() => { try { return g._lkSeat(q); } catch (_) { return 0; } })();
  const ev = list.map((x) => ({ x, win: Math.round(x.w * 100), cards: x.ev.kind === "dice" && x.cards != null && x.exp != null && x.ev.roll !== 7 ? Math.round((x.cards - x.exp) * 10) / 10 : null, t: (() => { try { return g._lkWhen(x.ev); } catch (_) { return ""; } })() }));
  const isOwn = (e) => e.x.ev.kind !== "dice" || e.x.ev.roller === q;
  // v1.99 r1: ONE ROW PER EVENT. A roll, a steal and a card of the same turn used to be added into one row named after the biggest of them ("Groen stole a card from You (+2)  +12%"): that number was not the steal's.
  // Now every row is one event with its own number, the same one the timeline, the overview and the AI tab show for that roll.
  const group = (l, tag) => l.map((e) => {
    const t = e.t, inCards = cards && e.cards != null, v = inCards ? e.cards : e.win, sum = Math.round(v), id = `${pre}${tag}.${t}.${e.x.ev.e}`;
    const fr = S.put(id, q, inCards ? "cards" : "wcDelta", sum, "fact.lkRow", "luck");
    const ev0 = e.x.ev; let lab = null; if (fr && !inCards && ev0.kind === "dice") fr.roll = ev0.s + 1; // (the roll's step: every screen shows the same number for it)
    if (ev0.kind === "dice") { const rid = `${id}.roll`; S.put(rid, q, "count", ev0.roll, "fact.roll", "luck"); lab = { k: "dice", who: ev0.roller, n: `${rid}:${q}`, rush: !!ev0.rush };
      // a 7 is "cards lost" only when this seat really discarded on it (a "d" event of the seat in the roll's step, src/sim/review/stats.js); else it is worded as any other roll
      if (ev0.roll === 7 && (g._st?.stepEvents?.[ev0.s + 1] || []).some((d) => d[1] === "d" && d[2] === q && d[3] > 0)) lab.lost = true; }
    else if (ev0.kind === "steal") lab = { k: "steal", thief: ev0.thief, victim: ev0.victim }; else if (ev0.kind === "dev") lab = { k: "dev", who: ev0.pid, vp: ev0.card === "victoryPoint" };
    return { t, S: ev0.kind === "dice" ? ev0.s + 1 : null, id: `${id}:${q}`, more: null, sum, lab, inCards };
  });
  const own = group(ev.filter(isOwn), ""), oth = group(ev.filter((e) => !isOwn(e)), "o");
  const big = own.filter((G) => Math.abs(G.sum) >= 0.5).sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum)), small = own.filter((G) => Math.abs(G.sum) < 0.5);
  S.put(`${pre}.${q}.more`, q, "count", Math.max(0, big.length - 8), "fact.lkMore", "luck"); S.put(`${pre}.${q}.nsmall`, q, "count", small.length, "fact.lkMore", "luck");
  const othEv = ev.filter((e) => !isOwn(e)), oval = (e) => Math.round(cards ? e.cards ?? 0 : e.win); // (whole numbers: the group's sum is exactly the sum of its rows)
  S.put(`${pre}.${q}.nOth`, q, "count", othEv.length, "fact.lkMore", "luck");
  S.put(`${pre}.${q}.othSum`, q, cards ? "cards" : "wcDelta", othEv.reduce((a, e) => a + oval(e), 0), "fact.lkOth", "luck");
  let bigO = null; if (othEv.length) { const e = othEv.slice().sort((a, b) => Math.abs(oval(b)) - Math.abs(oval(a)))[0]; { const fb = S.put(`${pre}.${q}.othBig`, q, cards ? "cards" : "wcDelta", oval(e), "fact.lkOthBig", "luck"); if (fb && !cards && e.x.ev.kind === "dice") fb.roll = e.x.ev.s + 1; } bigO = { id: `${pre}.${q}.othBig:${q}`, t: e.t }; }
  let total = null;
  if (cards) { S.put(`${pre}.${q}.total`, q, "cards", Math.round(ev.reduce((a, e) => a + (e.cards ?? 0), 0)), "fact.lkTotal", "luck"); total = `${pre}.${q}.total:${q}`; } else total = S.has(`luck:${q}`) ? `luck:${q}` : null;
  return { big, small, oth: showOthers ? oth.sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum)) : [], othN: othEv.length, bigO, seatId: seatW ? `lkSeat:${q}` : null, total, pre, nMore: big.length - 8, nSmall: small.length, nOthRef: `${pre}.${q}.nOth:${q}`, moreRef: `${pre}.${q}.more:${q}`, smallRef: `${pre}.${q}.nsmall:${q}`, othSum: `${pre}.${q}.othSum:${q}` };
}

// ── history and bots (no review open: global stores, registered for the test hook) ──
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
/** Terugblik progress: Accuracy over the reviewed games, games won, marked moves per game, the selected game, the most missed kind. rev: reviewed games (oldest first), fin: finished games, sel: index in the chart. */
export function histProgress(rev, fin, sel, topKey) {
  const S = new Facts("-", "hist");
  S.put("h.accAvg", "-", "acc", rev.length ? r0(avg(rev.map((m) => m.acc))) : null, "fact.hAcc", "history"); S.put("h.nRev", "-", "count", rev.length, "fact.hN", "history");
  S.put("h.won", "-", "count", fin.filter((m) => m.result === "won").length, "fact.hWon", "history"); S.put("h.fin", "-", "count", fin.length, "fact.hFin", "history");
  const per = rev.map((m) => (m.k99 ? m.k99.err + m.k99.could : null)).filter((v) => v != null); // real errors + could be better: the v1.99 counts of the review
  S.put("h.per", "-", "count", per.length ? avg(per) : null, "fact.hPer", "history", 1);
  const v = rev.slice(-12), s = v[Math.min(sel ?? v.length - 1, v.length - 1)];
  if (s) { S.put("h.selN", "-", "count", Math.min(sel ?? v.length - 1, v.length - 1) + 1, "fact.hSel", "history"); S.put("h.selAcc", "-", "acc", s.acc, "fact.hAcc", "history"); if (s.lk != null) S.put("h.selLk", "-", "wcDelta", s.lk * 100, "fact.hLk", "history"); }
  if (topKey) { const l = rev.slice(-10); S.put("h.mk", "-", "count", l.filter((m) => (m.mist?.[topKey] || 0)).length, "fact.hMk", "history"); S.put("h.mn", "-", "count", Math.min(10, rev.length), "fact.hMk", "history"); }
  setGlobal("hist", S); return S;
}
/** the v1.99 kinds of one saved game (real errors, could be better, close calls: the same counts the review's Moves tiles show, coach-rules kindOfDecision), for the game sheet. m.k99 is stored with the review's list entry. */
export function histKinds(m) { const S = new Facts("-", "histk"), k = m?.k99; if (k) { ["err", "could"].forEach((x) => S.put(`h.k.${m.id}.${x}`, "-", "count", k[x], "fact.hK", "history")); S.put(`h.k.${m.id}.good`, "-", "count", (k.strong || 0) + (k.close || 0), "fact.hK", "history"); } setGlobal("histrows", S); return S; } // w42 a stored entry's old kinds (strong, close) read as the one Good class
/** the counts on the Terugblik screen: all / won / lost games on this device */
export function histCounts(pairs) { const S = new Facts("-", "histcnt"); pairs.forEach(([k, v]) => S.put(`h.cnt.${k}`, "-", "count", v, "fact.hCnt", "history")); setGlobal("histrows", S); return S; }
/** one game row of Terugblik: the points of every seat, the Accuracy */
export function histRow(m) {
  const S = new Facts("-", "histrow"); const id = m.id;
  if (m.acc != null) S.put(`h.acc.${id}`, "-", "acc", m.acc, "fact.hAcc", "history");
  (m.seats || []).forEach((s, i) => S.put(`h.vp.${id}.${i}`, "-", "pts", s.vp, "fact.pts", "history"));
  if (m.me != null && m.seats?.[m.me]) S.put(`h.vp.${id}.me`, "-", "pts", m.seats[m.me].vp, "fact.pts", "history");
  setGlobal("histrows", S); return S;
}
/** the Bots page: every number of the ladder, the precision list and "You vs them". rows: [{ key, win, acc }], you: { n, pct }, levels: youVsLevels() rows */
export function botsFacts(rows, you, levels, minGames) {
  const S = new Facts("-", "bots");
  rows.forEach((r) => { S.put(`bot.win.${r.key}`, "-", "wc", Math.round(r.win.v * 10) / 10, "fact.botWin", "bots", 1); if (r.acc?.v != null) { S.put(`bot.acc.${r.key}`, "-", "acc", r.acc.v, "fact.botAcc", "bots"); S.put(`bot.lo.${r.key}`, "-", "acc", r.acc.v - r.acc.se, "fact.botAcc", "bots"); S.put(`bot.hi.${r.key}`, "-", "acc", r.acc.v + r.acc.se, "fact.botAcc", "bots"); } });
  S.put("you.n", "-", "count", you.n, "fact.youN", "bots"); if (you.pct != null) S.put("you.pct", "-", "wc", you.pct, "fact.youPct", "bots"); S.put("bots.min", "-", "count", minGames, "fact.lim", "constant");
  (levels || []).forEach((r) => { const k = r.level; S.put(`vs.${k}.won`, "-", "count", r.won, "fact.vs", "bots"); S.put(`vs.${k}.n`, "-", "count", r.n, "fact.vs", "bots"); if (r.acc != null) S.put(`vs.${k}.acc`, "-", "acc", r.acc, "fact.vs", "bots"); if (r.n >= minGames) S.put(`vs.${k}.pct`, "-", "wc", r.pct, "fact.vs", "bots"); });
  setGlobal("bots", S); return S;
}
