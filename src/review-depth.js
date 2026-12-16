// w67 REVIEW DEPTH on the page: Standard / Deep / Super deep and who plays the futures (src/review/depth.js has the numbers and the store).
//   Standard  today's review; the page shows W's own +- next to the win chance and the gap's +- next to a move's gap.
//   Deep      W at 256 futures: the line (every distinct position) and every judged decision of the reviewed seat (W after the played move and
//             after the review's best move, paired). One background job in the review's worker(s), the decisions first, then the line:
//             progress, Stop, and Continue from what is stored (R.luck.dp, saved with the review).
//   Super     1024 futures, one decision at a time: a button on the current move (progress, Stop).
// Every text here is put in the app language with i18n t() (those blocks carry data-i18n-skip: the localizer does not look at them again; the
// chart's own notes inside the (i) panel are the page's and are localized as before).
// The overlay: with Deep / Super deep chosen, a decision that has its W gap reads its numbers from it (depth.js depthResult) on every screen
// that draws the review (the model of the tabs, the step view, the table); the stored review itself is never changed.
import { reviewRequest, reviewAvailable, reviewLaneCount } from "./master.js";
import { aliasOf, wOk, makeLedger } from "./review/ledger.js";
import { t as tt, isNL } from "./i18n.js";
import * as D from "./review/depth.js";
import { qualityOf } from "./review/coach-rules.js";

const tryv = (f, d = null) => { try { return f(); } catch (_) { return d; } };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const med = (a) => { const s = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
export const BOT_NAME = { expert: "Expert", builder: "Builder", trader: "Trader", shark: "Shark" };
export const DEPTH_NAME = { std: "Standard", deep: "Deep", super: "Super deep" };
const CHECK = "Check with more futures";
const QWORD = { great: "Great", good: "Good", weak: "Weaker", mistake: "Mistake", blunder: "Blunder" };

export const ReviewDepthMixin = {
  // ── the choice ──
  _dpPref() { return D.readPref(); },
  _dpDepth() { return this._dpPref().depth; },
  _dpSetDepth(d) {
    d = D.normDepth(d); if (d === this._dpDepth()) return;
    D.writePref({ depth: d });
    this._dpRefresh();
    if (d === "deep" && this._dpCan()) this._dpRunGame(); // Deep: the whole game (resumes from what is stored)
  },
  _dpSetPol(p) {
    const cur = this._dpPref().pol, pol = D.normPol({ ...cur, ...p });
    if (D.polTag(pol) === D.polTag(cur)) return;
    this._dpStop(); D.writePref({ pol }); this._dpRefresh();
    if (this._dpDepth() === "deep" && this._dpCan()) this._dpRunGame();
  },
  /** a review the depth can work on: a finished game with its records in this page, the worker there */
  _dpCan() { const R = this._rv; return !!(R?.recs?.length && R.base && this.winner && reviewAvailable() && !R.noLuck && !R.again); }, // (w72 not while Review again runs: it replaces the moves a deep run judges)
  /** a key that changes whenever a number of the overlay may have changed (the model's cache reads it) */
  _dpSig() { const p = this._dpPref(); return p.depth === "std" ? "" : `${p.depth}${D.polTag(p.pol)}:${this._dpV || 0}`; },

  // ── the store ──
  /** the review a piece of work is about, with what it needs of the game (a run in the background keeps its own: the page may show
   *  another game by then) */
  _dpCx(R = this._rv) { return { R, n: this.players.length, vw: this._ldViewer(), pid: this._rvPid ?? this._ldViewer() }; },
  /** the running job of review R (by game id: the same game opened again is the same job) */
  _dpJobFor(R = this._rv) { const j = this._dpJob; return j && R && j.C.R.id === R.id ? j : null; },
  _dpBucket(pol, make = false, R = this._rv) {
    if (!R) return null;
    const j = this._dpJob; if (j && j.C.R !== R && j.C.R.id === R.id && j.C.R.luck?.dp && R.luck && R.luck.dp !== j.C.R.luck.dp) R.luck.dp = j.C.R.luck.dp; // the same game opened again while its run goes on: one store
    const L = make ? (R === this._rv ? this._lkStore() : R.luck) : R.luck; if (!L) return null;
    const k = D.dpKey(pol);
    if (!L.dp?.[k]) { if (!make) return null; L.dp ||= {}; L.dp[k] = { l: {}, a: {}, b: {} }; }
    return L.dp[k];
  },
  /** where W after the PLAYED move of decision i lives: the line's position (the decider reads the line) or its own "a" entry */
  _dpAKey(i, C = this._dpCx()) {
    const R = C.R, q = R.recs[i]?.pid, vw = C.vw;
    if (q === vw) { const c = aliasOf(R.recs)[i + 1]; return c == null ? null : { kind: "l", key: c, me: vw }; }
    return { kind: "a", key: i, me: q };
  },
  /** Standard's own W of the same position and view (a deep run of the default policy extends its futures) */
  _dpStd(kind, key, me, label, R = this._rv) {
    const res = R?.luck?.res; if (!res) return null;
    if (kind === "l") { const a = wOk(res[`w:${key}`]), b = wOk(res[`wr:${key}`]); const e = a && b ? (b.F >= a.F ? b : a) : a || b; return e && (e.me ?? -1) === me ? e : null; }
    if (kind === "a") { const e = wOk(res[`wd:${key}`]); return e && (e.me ?? -1) === me ? e : null; }
    const e = wOk(res[`wb:${key}`]); return e && e.label === label && !e.same ? e : null;
  },
  /** the stored deep entry, if usable */
  _dpGet(kind, key, me, pol, F = 1, R = this._rv) { const B = this._dpBucket(pol, false, R); const e = B?.[kind]?.[key]; return D.entryOk(e, pol, me, F) ? e : null; },
  /** the targets of the reviewed seat: its decisions with a better move (record indices) */
  _dpTargets(pid = this._rvPid, R = this._rv) {
    const rv = R?.revs?.[pid]; if (!R?.recs) return [];
    const res = R.luck?.res || {}, B = this._dpBucket(this._dpPref().pol, false, R);
    return D.depthTargets(R.recs, rv?.results || []).filter((i) => res[`wb:${i}`]?.skip == null && B?.b?.[i]?.skip == null); // (a best move W cannot play there: another engine's label; Standard skips it too)
  },
  /** the gap of decision i at F futures under pol (null: not computed) */
  _dpGap(i, F, pol, C = this._dpCx()) {
    const R = C.R, x = R?.revs?.[R.recs[i]?.pid]?.results?.find((y) => y.i === i); if (!x?.best) return null;
    const ak = this._dpAKey(i, C); if (!ak) return null;
    const A = this._dpGet(ak.kind, ak.key, ak.me, pol, F, R), Bq = this._dpGet("b", i, ak.me, pol, F, R);
    if (!A || !Bq || Bq.label !== x.best.label) return null;
    return D.pairGap(A, Bq, R.recs[i].pid, C.n, F);
  },
  /** Map i -> gap for the seat's decisions at the chosen depth (Super deep: the 1024 gap where there is one, else the 256 one) */
  _dpGaps(pid, C = this._dpCx()) {
    const { depth, pol } = this._dpPref(), out = new Map(); if (depth === "std") return out;
    for (const i of this._dpTargets(pid, C.R)) {
      const s = depth === "super" ? this._dpGap(i, D.DEPTHS.super.F, pol, C) : null;
      const g = s ? { ...s, depth: "super" } : (() => { const x = this._dpGap(i, D.DEPTHS.deep.F, pol, C); return x ? { ...x, depth: "deep" } : null; })();
      if (g) out.set(i, g);
    }
    return out;
  },
  /** the review of seat pid as the screens read it at the chosen depth (null: Standard, or nothing deep yet: the stored review itself) */
  _dpRv(pid) {
    const R = this._rv, rv = R?.revs?.[pid]; if (!rv?.results?.length || this._dpDepth() === "std") return null;
    const sig = `${this._dpSig()}|${pid}|${rv.results.length}`, C = (this._dpC ||= new Map()), c = C.get(pid);
    if (c && c.sig === sig && c.src === rv.results && c.R === R) return c.rv;
    const gaps = tryv(() => this._dpGaps(pid), new Map());
    const v = gaps.size ? Object.assign(Object.create(Object.getPrototypeOf(rv)), rv, { results: D.overlayResults(rv.results, gaps) }) : null;
    C.set(pid, { sig, src: rv.results, R, rv: v }); return v;
  },
  /** w76 the same view for a review that is no longer on screen (a Deep run that ends in the background), with the run's own context C */
  _dpRvOff(pid, C) {
    const rv = C?.R?.revs?.[pid]; if (!rv?.results?.length || this._dpDepth() === "std") return null;
    const gaps = tryv(() => this._dpGaps(pid, C), new Map());
    return gaps.size ? Object.assign(Object.create(Object.getPrototypeOf(rv)), rv, { results: D.overlayResults(rv.results, gaps) }) : null;
  },
  /** the review the screens draw for seat pid */
  _dpRvOr(pid) { return this._dpRv(pid) || this._rv?.revs?.[pid] || null; },
  /** the line at the chosen depth: the ledger with W of every position that has its deep value (256 futures) in place of Standard's; null:
   *  Standard, or no deep position yet */
  _dpLed() {
    const R = this._rv, { depth, pol } = this._dpPref(); if (depth === "std" || !R?.luck?.res || !this.winner) return null;
    const B = this._dpBucket(pol); if (!B || !Object.keys(B.l).length) return null;
    const vw = this._ldViewer(), n = this.players.length, F = D.DEPTHS.deep.F, res = R.luck.res, k = `${this._dpSig()}|${Object.keys(res).length}|${R.recs.length}`;
    if (this._dpLd?.k === k && this._dpLd.R === R) return this._dpLd.led;
    // only a COMPLETE deep line is drawn (a line of positions at 256 futures next to positions at ~50 would move under the smoother while the run goes)
    const heads = aliasOf(R.recs).map((c, i) => (c === i ? i : -1)).filter((i) => i >= 0), m = Object.assign(Object.create(null), res);
    const all = heads.every((c) => D.entryOk(B.l[c], pol, vw, F));
    if (all) for (const c of heads) { const e = B.l[c], s = D.wSlice(e, F, n); m[`w:${c}`] = { k: "w", id: e.id, me: e.me, F: s.F, v: s.v, se: s.se, o: s.o }; delete m[`wr:${c}`]; }
    const led = all ? tryv(() => makeLedger({ recs: R.recs, n, winner: this.winner.id, res: m, mode: "w" })) : null;
    this._dpLd = { k, R, led }; return led;
  },
  /** the +- of the line for seat q: the median se of its positions (W's own), and the median number of futures */
  _dpLinePm(q = this._rvPid) {
    const led = tryv(() => this._ldLed()); if (!led || led.mode !== "w") return null;
    const se = [], F = [];
    led.alias.forEach((c, i) => { if (c !== i) return; const e = led.entry(i); if (e && !e.fin && e.se) { se.push(e.se[q]); F.push(e.F); } });
    const s = med(se); return s == null ? null : { se: s, F: med(F), n: se.length };
  },
  /** W after the played move of decision i as shown at the chosen depth: { v, se, F, depth } (the mover's) or null */
  _dpAfter(i) {
    const R = this._rv, q = R.recs[i]?.pid, { depth, pol } = this._dpPref(), n = this.players.length, ak = this._dpAKey(i); if (!ak) return null;
    for (const [dk, F] of depth === "super" ? [["super", D.DEPTHS.super.F], ["deep", D.DEPTHS.deep.F]] : depth === "deep" ? [["deep", D.DEPTHS.deep.F]] : []) {
      const e = this._dpGet(ak.kind, ak.key, ak.me, pol, F); if (e) { const s = D.wSlice(e, F, n); return { v: s.v[q], se: s.se[q], F, depth: dk }; }
    }
    const led = tryv(() => this._ldLed()); const e = led ? tryv(() => led.played(i, this._ldViewer())) : null;
    return e && !e.fin && e.se ? { v: e.v[q], se: e.se[q], F: e.F, depth: "std" } : null;
  },

  // ── the work ──
  /** Bring one side of decision / position to F futures (chunks of DP.chunk; each chunk stored at once). kind "l" | "a" | "b". */
  async _dpSide(job, kind, key, me, F, label) {
    const R = job.C.R, pol = job.pol, B = this._dpBucket(pol, true, R), pt = D.polTag(pol) || undefined, ev0 = D.polEv(pol); if (!B) return null;
    let e = this._dpGet(kind, key, me, pol, 1, R); if (e && kind === "b" && e.label !== label) e = null;
    let o0 = e ? e.o : null, have = e ? D.oCount(e.o) : 0;
    if (!e) { const s = this._dpStd(kind, key, me, label, R); if (D.canExtend(s, pol, me)) { o0 = s.o; have = D.oCount(s.o); if (have >= F) { B[kind][key] = { id: s.id, me, F: s.F, v: s.v, se: s.se, o: s.o, ...(kind === "b" ? { label } : {}) }; this._dpV = (this._dpV || 0) + 1; } } } // (Standard has enough futures already: its first F are the value)
    while (have < F) {
      if (!(await this._dpAwake(job))) return false;
      const to = Math.min(F, (Math.floor(have / D.DP.chunk) + 1) * D.DP.chunk);
      const rec = kind === "b" ? R.recs[key] : R.recs[kind === "l" ? key : key + 1];
      const ev = kind === "b"
        ? { kind: "wb", s: 0, label, rec: { st: rec.st, trk: rec.trk, ts: rec.ts, pid: rec.pid, k: rec.k, a: rec.a, t: rec.t, s: rec.s, e: rec.e }, F: to, ...(o0 ? { o0 } : {}), ...(ev0 ? { pol: ev0, pt } : {}) }
        : { kind: "w", s: 0, me, rec: { st: rec.st, trk: rec.trk, ts: rec.ts, pid: rec.pid }, F: to, ...(o0 ? { o0 } : {}), ...(ev0 ? { pol: ev0, pt } : {}) };
      const t0 = now(), m = await reviewRequest({ type: "luck", base: R.base, ev, opts: {} }, 300000, job.lane || 0);
      if (!job.live()) return false;
      const x = m?.result;
      if (!x || x.skip || typeof x.o !== "string" || x.id == null) { if (x?.skip && kind === "b") B.b[key] = { skip: x.skip, label }; return null; }
      const ent = { id: x.id, me: x.me ?? me, F: x.F, v: x.v, se: x.se, o: x.o, ...(pt ? { pt } : {}), ...(kind === "b" ? { label } : {}) };
      const got = D.oCount(x.o) - have; D.noteSpeed(now() - t0, got); const jr = job.root || job; jr.futDone = (jr.futDone || 0) + Math.max(0, got);
      B[kind][key] = ent; o0 = x.o; have = D.oCount(x.o);
      this._dpV = (this._dpV || 0) + 1; job.tick?.(have);
    }
    return true;
  },
  /** one decision to F futures: W after the played move, then after the best move */
  async _dpDecision(job, i, F) {
    const R = job.C.R, x = R.revs?.[R.recs[i]?.pid]?.results?.find((y) => y.i === i), ak = this._dpAKey(i, job.C); if (!x?.best || !ak) return false;
    const a = await this._dpSide(job, ak.kind, ak.key, ak.me, F); if (!a) return a;
    return this._dpSide(job, "b", i, ak.me, F, x.best.label);
  },
  /** Stop (the user's): the job ends, what is computed stays; a Deep run of that game does not resume by itself on the next open */
  _dpStop() { const j = this._dpJob; if (j) { j.stop = true; this._dpJob = null; (this._dpStopped ||= new Set()).add(j.C.R.id); this._dpSave(j.C.R, j.C); this._dpBadge(); this._dpRefresh(); } },
  /** wait while the page is hidden (battery: nothing runs in a hidden tab); false: the job ended meanwhile */
  async _dpAwake(job) {
    const root = job.root || job;
    while (job.live() && typeof document !== "undefined" && document.hidden) { if (!root.paused) { root.paused = true; this._dpBadge(); } await new Promise((r) => setTimeout(r, 500)); }
    if (root.paused) { root.paused = false; this._dpBadge(); } return job.live();
  },
  /** keep what a job computed: the review on screen saves as before; a review no longer on screen (the user went on to another game,
   *  or Home) is written into its history entry (its luck.dp only) */
  _dpSave(R, C = null) {
    if (!R) return;
    if (R === this._rv || (this._rv && this._rv.id === R.id)) { this._rvSave?.(); if (this._histView) this.histUpdateView?.(); return; }
    const H = this.hist; if (!H?.get || !R.id || !R.luck?.dp) return;
    const id = R.id, dp = R.luck.dp;
    (this._dpSaveQ = (this._dpSaveQ || Promise.resolve()).then(async () => {
      try {
        const e = await H.get(id), m0 = H.metas?.find((x) => x.id === id); if (!e?.rv || !m0) return;
        e.rv.luck = { ...(e.rv.luck || R.luck), dp };
        // w76 (user, live 2.0.81: "Lijst update nog steeds niet"): a Deep run goes on after Back; when it ends here, off screen, the games list
        // entry takes the review's Accuracy at this depth too (it kept the number of the moment the person left, until the review was opened again)
        const v = C && m0.me != null && !m0.hn ? tryv(() => this._dpRvOff(m0.me, C)) : null;
        const o = v ? tryv(() => this._histRevOf?.(R.recs, v, m0.me, m0, this._dpDepth())) : null;
        const m = o?.acc != null ? { ...m0, ...o } : m0, moved = m !== m0 && (m.acc !== m0.acc || (m.ad || null) !== (m0.ad || null) || !!m.prov !== !!m0.prov);
        await H.put(m, e, { quiet: !moved });
      } catch (err) { console.warn("deep review save", err); }
    }));
  },
  /** DEEP, the whole game: the reviewed seat's decisions (best first: larger search gap first), then the line. Lanes as the review has. */
  async _dpRunGame() {
    if (!this._dpCan() || this._dpJob) return this._dpJob?.promise;
    const C = this._dpCx(), R = C.R, pid = C.pid, pol = this._dpPref().pol, F = D.DEPTHS.deep.F, vw = C.vw;
    this._dpStopped?.delete(R.id);
    const res = R.revs?.[pid]?.results || [], loss = new Map(res.map((x) => [x.i, x.loss || 0]));
    const dec = this._dpTargets(pid, R).sort((a, b) => loss.get(b) - loss.get(a) || a - b);
    const heads = aliasOf(R.recs).map((c, i) => (c === i ? i : -1)).filter((i) => i >= 0);
    const tasks = [...dec.map((i) => ({ d: i })), ...heads.map((c) => ({ c }))];
    const todo = tasks.filter((t) => (t.d != null ? !this._dpGap(t.d, F, pol, C) && this._dpBucket(pol, false, R)?.b?.[t.d]?.skip == null : !this._dpGet("l", t.c, vw, pol, F, R)));
    const side = this._dpSideFut(F, pol), job = { C, kind: "game", fut: todo.reduce((a, t) => a + (t.d != null ? 2 : 1) * side, 0), futDone: 0, pol, F, pid, n: tasks.length, done: tasks.length - todo.length, dec: dec.length, decDone: dec.length - todo.filter((t) => t.d != null).length, stop: false, t0: now() };
    job.live = () => !job.stop && this._dpJob === job; // (not tied to the screen: leaving the review, or Home, does not stop it)
    this._dpJob = job; this._dpDoneId = null; this._dpPaint();
    job.promise = (async () => {
      const lanes = Math.max(1, await tryv(() => reviewLaneCount(), 1)); this._dpLanesN = lanes; let next = 0, n = 0;
      const lane = async (w) => {
        const j = Object.create(job); j.root = job; j.lane = w; j.live = job.live; j.tick = () => this._dpPaint();
        while (job.live() && next < todo.length) {
          const t = todo[next++];
          try { if (t.d != null) await this._dpDecision(j, t.d, F); else await this._dpSide(j, "l", t.c, vw, F); } catch (e) { console.warn("deep review", e); }
          if (!job.live()) break;
          job.done += 1; if (t.d != null) job.decDone += 1;
          if (++n % 4 === 0) this._dpSave(R, C);
          this._dpPaint(t.d != null);
        }
      };
      await Promise.all(Array.from({ length: lanes }, (_, w) => lane(w)));
      const fin = job.live();
      if (this._dpJob === job) this._dpJob = null;
      if (fin) { job.done = job.n; this._dpDoneId = R.id; }
      this._dpSave(R, C); this._dpBadge();
      if (this._rv && this._rv.id === R.id) this._dpRefresh();
    })();
    return job.promise;
  },
  /** SUPER DEEP, one decision: 1024 futures on both sides, on request */
  async _dpRunOne(i) {
    if (!this._dpCan() || this._dpJob) return;
    const C = this._dpCx(), R = C.R, pol = this._dpPref().pol, F = D.DEPTHS.super.F;
    const job = { C, kind: "one", i, pol, F, stop: false, t0: now(), got: 0 };
    job.live = () => !job.stop && this._dpJob === job;
    const ak = this._dpAKey(i, C), x = R.revs?.[R.recs[i]?.pid]?.results?.find((y) => y.i === i); if (!ak || !x?.best) return;
    const have = (kind, key) => { const e = this._dpGet(kind, key, ak.me, pol, 1, R); return e ? Math.min(F, D.oCount(e.o)) : 0; };
    const a0 = have(ak.kind, ak.key), b0 = have("b", i); job.need = 2 * F; job.base = a0 + b0;
    let a = a0, b = b0;
    job.tick = () => { a = have(ak.kind, ak.key); b = have("b", i); job.got = a + b; this._dpPaint(); };
    this._dpJob = job; job.got = a0 + b0; this._dpPaint();
    job.promise = (async () => {
      try { await this._dpDecision(job, i, F); } catch (e) { console.warn("super deep", e); }
      if (this._dpJob === job) this._dpJob = null;
      this._dpSave(R, C); this._dpBadge();
      if (this._rv && this._rv.id === R.id) this._dpRefresh();
    })();
    return job.promise;
  },

  // ── estimates (the device's measured speed, D.readSpeed) ──
  /** the futures one side still needs to reach F (a deep run of the default policy starts from Standard's own ~48) */
  _dpSideFut(F, pol) { return Math.max(1, F - (D.polIsDefault(pol) ? 48 : 0)); },
  /** seconds for n futures on this device (the review's lanes in parallel) */
  _dpSec(n, lanes = this._dpLanesN || 1) { return (n * D.readSpeed()) / 1000 / Math.max(1, lanes); },
  /** THE estimate text, the only one the screens use (segments, progress rows, the auto option, the Review again sheet, Settings): a band of
   *  the device's measured speed; w72 before any measurement a band of the phone default (D.SPEED_DEFAULT, on the slow side) marked "(estimate)" */
  _dpEta(n, lanes) { return `${this._dpBandSec(this._dpSec(n, lanes))}${this._dpEst()}`; },
  /** w72 " (estimate)" while this device has not measured its futures yet, else "" (put after a time, or after the phrase that holds it) */
  _dpEst() { return D.hasSpeed() ? "" : ` ${tt("(estimate)")}`; },
  /** a time in seconds as the screens' band ("~5 min"; one piece: "< 1 min" never breaks); w72 the Review again sheet quotes its times with it too */
  _dpBandSec(sec) { const b = D.band(sec); return tt(b.k, b.n != null ? { n: b.n } : undefined).replace(/ /g, "\u00a0"); },
  /** "~5 min left" (or "measuring time…" before the first measurement) */
  _dpLeft(n, lanes) { return `${tt("{t} left", { t: this._dpBandSec(this._dpSec(n, lanes)) })}${this._dpEst()}`; },
  /** the whole game at Deep (all its decisions and its line, from nothing): what the auto option costs */
  _dpGameFut() { const L = tryv(() => this._dpDeepLeft()); const side = this._dpSideFut(D.DEPTHS.deep.F, this._dpPref().pol); return L ? 2 * side * L.dec + side * L.heads : 150 * side; },
  /** what Deep still has to do for the whole game: { dec, done, heads, lineDone, fut } (fut: futures still to play) */
  _dpDeepLeft() {
    const k = `${this._dpSig()}|${this._dpV || 0}`; if (this._dpDL?.k === k && this._dpDL.R === this._rv) return this._dpDL.v;
    const v = this._dpDeepLeft0(); this._dpDL = { k, R: this._rv, v }; return v;
  },
  _dpDeepLeft0() {
    const { pol } = this._dpPref(), F = D.DEPTHS.deep.F, dec = this._dpTargets(), vw = this._ldViewer();
    const done = dec.filter((i) => this._dpGap(i, F, pol) || this._dpBucket(pol)?.b?.[i]?.skip != null).length; // (a best move that cannot be played there counts as done)
    const heads = tryv(() => aliasOf(this._rv.recs).filter((c, i) => c === i).length, 0), lineDone = Object.entries(this._dpBucket(pol)?.l || {}).filter(([, e]) => D.entryOk(e, pol, vw, F)).length;
    const side = this._dpSideFut(F, pol);
    return { dec: dec.length, done, heads, lineDone, fut: 2 * side * (dec.length - done) + side * Math.max(0, heads - lineDone) };
  },
  /** the turns (pins of the chart) with a decision of the reviewed seat not judged at the chosen depth yet; null: Standard */
  _dpPendT() {
    const { depth, pol } = this._dpPref(); if (depth === "std" || !this._dpCan()) return null;
    const R = this._rv, st = this._st, out = new Set();
    for (const i of this._dpTargets()) {
      if (this._dpGap(i, D.DEPTHS.deep.F, pol) || this._dpBucket(pol)?.b?.[i]?.skip != null) continue;
      const r = R.recs[i], T = st?.turnOf?.[r.s] ?? r.t; if (T != null) out.add(T);
    }
    return out;
  },
  /** a one-line note under the step header when the chosen depth changed the verdict of this move: "Super deep: Mistake -> Close call (Standard: B costs 4% (±2%))" */
  _dpNote(d) {
    const x = d?.x, z = x?.dp0; if (!x?.dp || !z || z.cls == null) return "";
    const g0 = Math.round(Math.max(0, z.lossRaw ?? z.loss ?? 0) * 100), d0 = { ...d, cls: z.cls, vc: z.vc, gp: g0, gap: Math.max(0, z.lossRaw ?? z.loss ?? 0), se: z.se };
    const word = (q) => (q.cls === "triv" ? null : D.isCloseCall(q.gp, q.gap, q.se) ? "Close call" : (QWORD[qualityOf(q)] || null));
    const a = tryv(() => word(d0)), b = tryv(() => word(d)); if (!a || !b || a === b) return "";
    const was = g0 ? `${tt("B costs {n}%", { n: g0 })}${z.se ? ` (±${D.pmText(z.se)}%)` : ""}` : "±0";
    return `<p class="dp-note" data-i18n-skip>${esc(tt(DEPTH_NAME[x.dp.depth]))}: ${esc(tt(a))} → ${esc(tt(b))} <small>(${esc(tt("Standard said {x}", { x: was }))})</small></p>`;
  },

  // ── in the background ──
  /** Deep chosen, this game's run not finished, not stopped by the user, nothing else running: go on (from what is stored) */
  _dpResumeSoon() {
    if (this._dpResT) return;
    this._dpResT = setTimeout(() => {
      this._dpResT = 0;
      const R = this._rv; if (!R || this._dpJob || this._dpDepth() !== "deep" || !this._dpCan() || this._dpStopped?.has(R.id) || !tryv(() => this._ldReady?.())) return;
      const L = tryv(() => this._dpDeepLeft()); if (L && (L.done < L.dec || L.lineDone < L.heads)) this._dpRunGame();
    }, 0);
  },
  /** after a game (the end screen): with "Analyse every game Deep automatically" on, a Deep run starts once the review and its line are
   *  ready (checked every few seconds while this game is the one on screen) */
  _dpAutoKick() {
    if (!D.readAuto() || this._dpAutoT || typeof setInterval === "undefined") return;
    const id = this._rv?.id; if (!id || this._histView || this.labMode || this._replay) return;
    let k = 0;
    this._dpAutoT = setInterval(() => {
      const R = this._rv, stop = () => { clearInterval(this._dpAutoT); this._dpAutoT = 0; };
      if (!D.readAuto() || !R || R.id !== id || ++k > 900) return stop(); // (another game, or an hour: give up)
      if (this._dpJob || (typeof document !== "undefined" && document.hidden)) return;
      const pid = this._rvPid ?? this._ldViewer();
      if (!this._dpCan() || !tryv(() => this._ldReady?.()) || !tryv(() => this._rvReviewComplete?.(pid))) return;
      stop(); D.writePref({ depth: "deep" }); this._dpRunGame(); this._dpRefresh();
    }, 4000);
  },
  /** the small progress pill outside the review: "Deep 40%" while a run goes on and its review is not on screen; "Deep ✓" when it is done
   *  (a tap opens that game's review; the review on screen hides it) */
  _dpBadge() {
    if (typeof document === "undefined") return;
    const j = this._dpJob, onScreen = (R) => !!(this._rvEl?.isConnected && this._rv && R && this._rv.id === R.id);
    let html = "", id = null;
    if (j?.kind === "game" && !onScreen(j.C.R)) { id = j.C.R.id; const p = Math.round((100 * j.done) / Math.max(1, j.n)), d = this._dpGameDate(id); html = `${esc(tt("Analysis"))}${d ? ` ${esc(d)}` : ""} · ${p}%${j.paused ? ` · ${esc(tt("paused"))}` : ""}`; }
    else if (this._dpDoneId && !j && !onScreen({ id: this._dpDoneId })) { id = this._dpDoneId; const d = this._dpGameDate(id); html = `${esc(tt("Analysis"))}${d ? ` ${esc(d)}` : ""} ${esc(tt("done"))} ›`; }
    else if (this._dpDoneId && onScreen({ id: this._dpDoneId })) this._dpDoneId = null; // (seen)
    let b = document.querySelector(".dp-badge");
    if (!html) { if (b) { b.remove(); this._dpUnpad(); } return; }
    if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "dp-badge"; b.setAttribute("data-i18n-skip", ""); document.body.appendChild(b); }
    b.dataset.dpbadge = id; b.classList.toggle("done", !j); b.setAttribute("aria-label", tt("Deep analysis: open the review"));
    if (b.innerHTML !== html) b.innerHTML = html;
    this._dpBadgePlace(b);
  },
  /** the game's day as the history list says it ("11 nov"); "" when unknown */
  _dpGameDate(id) {
    const m = this.hist?.metas?.find((x) => x.id === id), t = m?.end || m?.start; if (!t) return "";
    try { return new Date(t).toLocaleDateString(isNL() ? "nl-NL" : "en-GB", { day: "numeric", month: "short" }).replace(/\.$/, ""); } catch (_) { return ""; }
  },
  /** the pill sits above whatever is fixed at the bottom of the screen (the tab bar of Home, the bar of a review or a game), 12 px clear of it */
  _dpBadgePlace(b) {
    const H = window.innerHeight; let top = H;
    for (const x of [24, Math.round(window.innerWidth / 2)]) for (const y of [H - 4, H - 30]) {
      for (let e of document.elementsFromPoint(x, y)) {
        for (; e && e !== document.body; e = e.parentElement) {
          if (e === b) break; const cs = getComputedStyle(e);
          if ((cs.position === "fixed" || cs.position === "sticky") && e.offsetHeight < H * 0.5) { const r = e.getBoundingClientRect(); if (r.bottom >= H - 2) top = Math.min(top, r.top); break; }
        }
      }
    }
    const bottom = Math.round(H - top + 12); b.style.bottom = `${bottom}px`;
    // w72 never over a button that does not scroll away: a bottom bar that is not fixed itself (the end screen's Terugkijken / Revanche row
    // sits in a full-screen overlay) lifts the pill 12 px above its highest control
    let hit = null;
    for (const x of [24, Math.round(window.innerWidth / 2), window.innerWidth - 24]) for (const y of [H - 6, H - 30, H - 60]) {
      const e = document.elementsFromPoint(x, y).find((n) => !b.contains(n)); // (the topmost only: what lies under an overlay cannot be tapped)
      const c = e?.closest?.("button, a[href], [role=button], input, select"); if (!c || this._dpScrolls(c)) continue;
      const t = c.getBoundingClientRect().top; if (hit == null || t < hit) hit = t;
    }
    if (hit != null && H - hit + 12 > bottom) b.style.bottom = `${Math.round(H - hit + 12)}px`;
    this._dpPad(b);
  },
  /** a control inside a page that scrolls (it moves away from under the pill; the page gets room for it in _dpPad) */
  _dpScrolls(e) {
    for (let n = e.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) return true; }
    return false;
  },
  /** room for the pill: the page that scrolls under it gets that much more bottom padding (so its last row scrolls clear of the pill and
   *  the pill covers nothing); put back when the pill goes or the page under it changes */
  _dpPad(b) {
    const H = window.innerHeight, x = Math.round(Math.min(window.innerWidth - 2, (b.getBoundingClientRect().left || 12) + 8)), y = Math.round(b.getBoundingClientRect().top + b.offsetHeight / 2);
    let sc = null;
    for (let e of document.elementsFromPoint(x, y)) {
      if (e === b || b.contains(e)) continue;
      for (; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
        const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY)) { sc = e; break; }
      }
      if (sc) break;
    }
    sc ||= document.scrollingElement || document.body;
    const scB = sc === document.scrollingElement || sc === document.body ? H : Math.min(H, sc.getBoundingClientRect().bottom), need = Math.round(scB - b.getBoundingClientRect().top + 8);
    const prev = document.querySelector("[data-dppad]");
    if (prev && prev !== sc) this._dpUnpad();
    if (!sc.hasAttribute("data-dppad")) { sc.setAttribute("data-dppad", sc.style.paddingBottom || ""); sc.dataset.dppadBase = String(parseFloat(getComputedStyle(sc).paddingBottom) || 0); }
    const base = +sc.dataset.dppadBase || 0, want = Math.max(base, need);
    if (sc.style.paddingBottom !== `${want}px`) sc.style.paddingBottom = `${want}px`;
  },
  _dpUnpad() {
    for (const e of document.querySelectorAll("[data-dppad]")) { e.style.paddingBottom = e.getAttribute("data-dppad"); e.removeAttribute("data-dppad"); delete e.dataset.dppadBase; }
  },
  _dpBadgeOpen(id) {
    if (!id) return; if (!this._dpJob) this._dpDoneId = null;
    document.querySelector(".dp-badge")?.remove(); this._dpUnpad();
    tryv(() => this.histView?.(id, "review"));
  },

  // ── drawing ──
  /** everything that shows a depth number is drawn again (the model's cache key reads _dpSig) */
  _dpRefresh() {
    this._dpC = null; this._dpLd = null; this._pgMemo = null; this._dpV = (this._dpV || 0) + 1;
    this._histAccSync?.(); // w75 the review's Accuracy at this depth goes into the games list entry (src/history.js)
    if (!this._rvEl || !this._rv) return;
    tryv(() => (this._rvStep != null ? this._rvDrawReview(this._rvStep) : this._rvDrawReview()));
  },
  /** progress only (no redraw: nothing moves under a finger); a finished decision of a Deep run redraws at most every 4 s */
  _dpPaint(dec = false) {
    this._dpBadge();
    const el = this._rvEl; if (!el || !this._dpJobFor()) return;
    el.querySelectorAll("[data-dpst]").forEach((n) => {
      const h = this._dpStatusHtml(n.dataset.dpst), run = n.querySelector(".dp-run");
      if (run && h.includes('class="dp-run"')) { // a running job: only the bar and its words move (the Stop button stays put under a finger)
        const t = document.createElement("div"); t.innerHTML = h; const r2 = t.querySelector(".dp-run");
        run.querySelector(".dp-bar")?.style.setProperty("--p", r2.querySelector(".dp-bar")?.style.getPropertyValue("--p") || "0%");
        const a = run.querySelector("span"), b = r2.querySelector("span"); if (a && b && a.textContent !== b.textContent) a.textContent = b.textContent;
      } else n.innerHTML = h;
    });
    if (dec && now() - (this._dpDrawT || 0) > 4000 && !el.querySelector("select:focus")) { this._dpDrawT = now(); this._dpC = null; this._dpLd = null; this._pgMemo = null; }
  },
  _dpPmText(se) { return `± ${D.pmText(se)}`; },
  /** the status line of the control: the line's margin, a Deep run's progress (with Stop / Continue); "step": Super deep on the current move */
  _dpStatusHtml(where = "line") {
    const { depth, pol } = this._dpPref(), jAll = this._dpJob, j = this._dpJobFor(); // (jAll: a run of ANOTHER game may be going on in the background)
    const bar = (p, txt) => `<span class="dp-run" role="status"><i class="dp-bar" style="--p:${p}%"></i><span>${esc(txt)}</span></span><button type="button" class="rv-btn dp-stop" data-dpstop>${esc(tt("Stop"))}</button>`;
    if (where === "step") {
      const i = this._rvStep; if (i == null) return "";
      if (j?.kind === "one" && j.i === i) { const p = Math.max(0, Math.min(100, Math.round((100 * j.got) / j.need))); return bar(p, `${tt("Super deep… {n}%", { n: p })} · ${this._dpLeft(Math.max(0, j.need - j.got), 1)}`); }
      const tg = this._dpTargets(this._rv?.recs?.[i]?.pid).includes(i), sg = tg ? this._dpGap(i, D.DEPTHS.super.F, pol) : null;
      if (depth === "super" && tg && !sg) return jAll ? `<small class="dp-w">${esc(tt("Busy: one analysis at a time"))}</small>` : `<button type="button" class="rv-btn dp-sup" data-dpone="${i}">${esc(tt(CHECK))}</button><small class="dp-w">${esc(tt("1024 futures, {t}", { t: this._dpEta(2 * D.DEPTHS.super.F, 1) }))}</small>`;
      return "";
    }
    if (j?.kind === "game") {
      const left = this._dpLeft(Math.max(0, (j.fut || 0) - (j.futDone || 0)));
      if (j.decDone < j.dec) return bar(Math.round((100 * j.decDone) / Math.max(1, j.dec)), `${tt("Deep: move {a} of {b}", { a: Math.min(j.dec, j.decDone + 1), b: j.dec })} · ${left}`);
      const ln = j.n - j.dec, p = Math.max(0, Math.min(100, Math.round((100 * (j.done - j.dec)) / Math.max(1, ln))));
      return bar(p, `${tt("Deep: win chance line {n}%", { n: p })} · ${left}`);
    }
    const lp = this._dpLinePm(), info = `<button type="button" class="dp-i${this._dpInfo ? " on" : ""}" data-dpinfo aria-expanded="${!!this._dpInfo}" aria-label="${esc(tt("What is the margin?"))}"><span>i</span></button>`;
    const tail = `${tt("avg {n} futures per move", { n: Math.round(lp?.F || 0) })}${this._dpPolText()}`, cut = tail.lastIndexOf(" "); // (the (i) stays with the last word)
    const pm = lp ? `<span>${esc(tt("Margin"))} <b class="dp-pm">±${esc(D.pmText(lp.se))}%</b> · ${esc(tail.slice(0, cut + 1))}<span class="dp-nw">${esc(tail.slice(cut + 1))}\u00a0${info}</span></span>` : info;
    if (depth === "std" || !this._dpCan()) return pm;
    if (jAll && !j && depth !== "std") return `${pm}<span class="dp-hint">${esc(tt("Busy: one analysis at a time"))}</span>`;
    if (depth === "super") return `${pm}<span class="dp-hint">${esc(tt("Pick a move and tap ‘{x}’.", { x: tt(CHECK) }))}</span>`;
    const L = this._dpDeepLeft();
    if (L.done >= L.dec && L.lineDone >= L.heads) return pm;
    return `${pm}<span class="dp-go-row"><span>${esc(tt("Deep: {a} of {b} moves checked", { a: L.done, b: L.dec }))}</span><button type="button" class="rv-btn dp-go" data-dpgo>${esc(L.done || L.lineDone ? tt("Continue") : tt("Start"))}</button></span>`;
  },
  /** " · you as Builder" / " · others as Expert" when the futures are not played by the default bots */
  _dpPolText() {
    const { pol } = this._dpPref(); if (D.polIsDefault(pol)) return "";
    return `${pol.me !== "expert" ? ` · ${tt("you as {x}", { x: tt(BOT_NAME[pol.me]) })}` : ""}${pol.opp === "expert" ? ` · ${tt("others as Expert")}` : ""}`;
  },
  /** THE CONTROL (the win chance card of the Game tab): Standard / Deep / Super deep, the status line, and "Who plays the futures" */
  _dpCtl(notes = "") {
    this._dpBind(); this._dpResumeSoon();
    const { depth, pol } = this._dpPref(), open = !!this._dpOpen;
    const L = this._dpCan() ? tryv(() => this._dpDeepLeft()) : null;
    const sub = { std: tt("instant"), deep: L && !L.fut ? tt("all moves, ready") : tt("all moves, {t}", { t: this._dpEta(L ? L.fut : this._dpGameFut()) }), super: tt("per move, {t}", { t: this._dpEta(2 * D.DEPTHS.super.F, 1) }) };
    const autoCost = tt("Costs {t} per game, and battery.", { t: this._dpEta(this._dpGameFut()) });
    const nonDef = !D.polIsDefault(pol) || D.readAuto();
    const seg = D.DEPTH_KEYS.map((k) => `<button type="button" role="radio" aria-checked="${k === depth}" class="${k === depth ? "on" : ""}" data-dpd="${k}"><b>${esc(tt(DEPTH_NAME[k]))}</b><small>${esc(sub[k])}</small></button>`).join("");
    const info = this._dpInfo ? `<div class="dp-info"><p data-i18n-skip>${esc(tt("The real value is usually within this margin; more futures = a smaller margin."))}</p>${notes}</div>` : "";
    const sel = (k, opts) => `<select data-dppol="${k}" aria-label="${esc(tt(k === "me" ? "Your seat plays as" : "Opponents in the simulation"))}">${opts.map(([v, l]) => `<option value="${v}"${pol[k] === v ? " selected" : ""}>${esc(tt(l))}</option>`).join("")}</select>`;
    const more = open ? `<div class="dp-pol" data-i18n-skip><b>${esc(tt("Players in the simulation"))}</b><label><span>${esc(tt("Your seat plays as"))}</span>${sel("me", D.ROLLOUT_ME.map((b) => [b, BOT_NAME[b]]))}</label><label><span>${esc(tt("Opponents in the simulation"))}</span>${sel("opp", [["self", "as themselves"], ["expert", "all Expert"]])}</label><small>${esc(tt("The bots that play every future to the end. Expert is the yardstick."))}</small><label class="dp-auto"><input type="checkbox" data-dpauto${D.readAuto() ? " checked" : ""}><span>${esc(tt("Analyse every game Deep automatically"))}</span></label><small>${esc(tt("In the background after a game, while the app is open; it pauses when the app is not on screen."))} ${esc(autoCost)}</small></div>` : "";
    return `<div class="dp-ctl" data-dpctl><div class="dp-row" data-i18n-skip><div class="dp-seg" role="radiogroup" aria-label="${esc(tt("Review depth"))}">${seg}</div><button type="button" class="dp-more${open ? " on" : ""}${nonDef ? " set" : ""}" data-dpmore aria-expanded="${open}" aria-label="${esc(tt("Players in the simulation"))}${nonDef ? ` (${esc(tt("changed"))})` : ""}">⋯${nonDef ? '<i class="dp-dot" aria-hidden="true"></i>' : ""}</button></div><p class="dp-st" data-dpst="line" data-i18n-skip>${this._dpStatusHtml("line")}</p>${info}${more}</div>`;
  },
  /** the depth block of the step view: W after this move with its +-, and Super deep on request */
  _dpStepHtml(d) {
    if (!d || d.k == null) return "";
    let a = tryv(() => this._dpAfter(d.i)); this._dpBind();
    // Standard: a decision's win chance after the move is the search's own (the B card's number), not the line's W from another sample
    const x = d.x, c0 = x?.cands?.[0];
    if (a?.depth === "std" && x && x.win != null && d.B != null) { const n = c0?.n || 0, v = x.win; a = { v, se: n > 1 ? Math.sqrt(Math.max(1e-4, v * (1 - v)) / n) : a.se, F: n || a.F, depth: "std" }; }
    const lab = a ? (a.depth === "std" ? tt(DEPTH_NAME.std) : tt(DEPTH_NAME[a.depth])) : "";
    const w = a ? `<span>${esc(tt("Win chance after this move"))} <b>${Math.round(a.v * 100)}%</b> <span class="dp-gpm">(±${esc(D.pmText(a.se))}%)</span></span><small>${esc(lab)} · ${esc(tt("{n} futures", { n: a.F }))}</small>` : "";
    const st = this._dpStatusHtml("step");
    return w || st ? `<div class="dp-step" data-i18n-skip>${w ? `<p class="dp-wc">${w}</p>` : ""}<p class="dp-st" data-dpst="step">${st}</p></div>` : "";
  },
  /** one delegated listener on the document (the review is redrawn often) */
  _dpBind() {
    if (this._dpBound || typeof document === "undefined") return; this._dpBound = true;
    document.addEventListener("click", (e) => {
      const t = e.target?.closest?.("[data-dpd],[data-dpmore],[data-dpinfo],[data-dpstop],[data-dpgo],[data-dpone]"); if (!t || !this._rvEl?.contains(t)) return;
      e.stopPropagation();
      if (t.dataset.dpd) this._dpSetDepth(t.dataset.dpd);
      else if (t.hasAttribute("data-dpmore")) { this._dpOpen = !this._dpOpen; this._dpRefresh(); }
      else if (t.hasAttribute("data-dpinfo")) { this._dpInfo = !this._dpInfo; this._dpRefresh(); }
      else if (t.hasAttribute("data-dpstop")) this._dpStop();
      else if (t.hasAttribute("data-dpgo")) this._dpRunGame();
      else if (t.dataset.dpone) this._dpRunOne(+t.dataset.dpone);
    }, true);
    document.addEventListener("change", (e) => { const a = e.target?.closest?.("[data-dpauto]"); if (a && this._rvEl?.contains(a)) { D.writeAuto(a.checked); if (a.checked) this._dpAutoKick(); return; } }, true);
    document.addEventListener("visibilitychange", () => { this._dpBadge(); }); // (a hidden page: the run waits in _dpAwake)
    document.addEventListener("click", (e) => { const t = e.target?.closest?.("[data-dpbadge]"); if (!t) return; e.stopPropagation(); this._dpBadgeOpen(t.dataset.dpbadge); }, true);
    document.addEventListener("change", (e) => { const t = e.target?.closest?.("[data-dppol]"); if (!t || !this._rvEl?.contains(t)) return; this._dpSetPol({ [t.dataset.dppol]: t.value }); }, true);
  },
};
/** Wire the background run into the game class: after a game ends (the end screen) "Analyse every game Deep automatically" may start a
 *  Deep run; the pill outside the review and the hidden-page pause need the page listeners from the start. */
export function installDepth(Cls) {
  const P = Cls.prototype, orig = P.showGameOverOverlay; if (!orig) return;
  P.showGameOverOverlay = function (...a) {
    const r = orig.apply(this, a);
    try { this._dpBind(); this._dpAutoKick(); } catch (e) { console.warn("deep review auto", e); }
    return r;
  };
}
