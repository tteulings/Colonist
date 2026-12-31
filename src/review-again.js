// v1.41 Review again: a saved game checked anew with today's engine: the people's own reviews (quick, then deep), the luck, then the
// bots' reviews (OTHERS' policy). It runs beside the old results: every block (a player's review, the luck) is computed into a copy
// and replaces the old one only when it is complete, so the screen keeps the old numbers until then and Stop keeps them for good.
// The history keeps one entry per game (the same record is written again), and your accuracy record takes the new accuracy.
// Each review and the luck carry a stamp (the app version and an id of the engine): "reviewed with v1.40", and the button gets more
// weight when the engine has changed since.
import { reviewRequest, reviewLaneCount, GM_WORKERS, SEA_LEAF, reviewLaneDown } from "./master.js";
import { REVIEW, REVIEW_ENGINE, REVIEW_ENGINES, FMT, needsFull, liftReview, analysisOpts, engineId, REVIEW_MODELS, modelOfId } from "./sim/index.js";
import { reviewModel } from "./review/evaluate.js"; // the page's device preference
import { itemOpts, needsOpening, openingRun, setupWork, ALL_TIMEOUT } from "./review/setup-spots.js"; // w48 Start spots in review: All / Fast
import { OTHERS } from "./review.js";
import { LUCK_ID, luckKey, luckRecord } from "./review-luck.js";
import { APP_VERSION } from "./themes/settings-ui.js";
import { etaWork, etaUnit, etaLanes, etaText, etaTimer, etaRecordFrac, etaFrac, kindOf, SETUP_UNITS } from "./review/eta.js";
import * as D from "./review/depth.js";
import { DEPTH_NAME, BOT_NAME } from "./review-depth.js";
import { t as tt } from "./i18n.js";

// w72 ONE DEPTH CHOICE. The sheet used to offer the review MODELS (Quick / Standard / Deep: the search that finds the best move of a decision,
// src/sim/review/evaluate.js), while the win chance card offers the review DEPTH (Standard / Deep / Super deep: how many futures W plays to
// judge the gap best - played, src/review/depth.js). Two pickers, the same words, other things. The sheet now offers the depth scale and maps
// it onto both: the model decides WHICH move is best (Deep's longer search finds it a little more often: 59% vs 57%), the futures decide
// HOW SURE the verdict is (the gap's +- 6.5 / 2.9 / 1.5 points). Quick (the model alone, 46%, rough) is not offered: a review again is
// for a better review, and the card has no Quick.
//   std    the Standard model, the Standard futures (adaptive, ~50 a position)
//   deep   the Deep model, then the same background Deep run as the card's Diep (256 futures a move and the line, the pill)
//   super  the Deep model; then Super deep on the card (1024 futures, one move at a time on request)
export const RA_LEVELS = ["std", "deep", "super"];
export const raModelOf = (lv) => (lv === "std" ? "standard" : "deep");
const raLevel = (x) => (RA_LEVELS.includes(x) ? x : x === "deep" ? "deep" : "std"); // (an older pick: a model name)
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/** what each level gets you in plain words, and its margin (measured, src/review/depth.js: the error of the gap against a 4096-future reference) */
const RA_GET = { std: "a quick overview", deep: "the whole game accurately, you can keep playing", super: "only the moves you tap, very precise" };
const RA_PM = { std: "±6% per move", deep: "±3% per move", super: "±1.5% per move" };

/** Today's engine for a model (src/review/evaluate.js engineId: the model and its fixed budget, the same on every device). */
export const currentEngineId = (model = reviewModel()) => engineId(1, model); // v1.42 the same on every device
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hiddenTab = () => typeof document !== "undefined" && (document.hidden || document.visibilityState === "hidden");
// w47 every time estimate comes from src/review/eta.js (this device's measured lane-seconds per decision and per luck event; until it has
// run a review, defaults anchored on a recent phone). The fixed desktop seconds x phone factor that were here quoted a Deep review of a
// 4-player game at about 28 min where it took about 2.5 min.

export const ReviewAgainMixin = {
  /** The stamp a finished block gets. */
  _raStamp(eid = null) { return { app: APP_VERSION, engId: eid || currentEngineId() }; },
  /** What the shown review was made with: { app: "1.40" | null, old: true when the engine (or the luck) has changed since }. */
  _raMadeWith() {
    const R = this._rv, me = this._rvPid ?? this.players?.find((p) => p.isHuman)?.id;
    const rv = R?.revs?.[me] || Object.values(R?.revs || {}).find((x) => this.players[x?.pid]?.isHuman);
    if (!rv) return null;
    const model = modelOfId(rv.engId);
    return { app: rv.app || null, model, old: !model || rv.engId !== currentEngineId(model) || (!!R.luck && R.luck.id !== LUCK_ID) };
  },
  /** Can this game be reviewed again now (a finished game with records, nothing else running)? */
  _raCan() {
    const R = this._rv;
    return !!R?.recs?.length && !!this.winner && !this._rvMid && !this.hotseat && this._rvCovered?.() && !R.again
      && this.players.some((p) => p.isHuman && this._rvTodo(p.id).length && this._rvReviewComplete(p.id));
  },
  /** The work and an estimate of its time, in seconds on this device (src/review/eta.js: the device's measured rate, else the defaults):
   *  { decisions, events, sec, mine, luck, bots } (each part in seconds). */
  _raEstimate(model = "standard") {
    let mine = 0, bots = 0;
    this.players.forEach((p) => {
      if (!p.isHuman && !this._rv.bots) return;
      const k = this._rvTodo(p.id).length;
      if (p.isHuman) mine += k; else bots += k;
    });
    const ev = model === "quick" && this._rv.luck ? 0 : this._lkNa?.() ? 0 : this._lkEvents?.().length || 0; // (Quick keeps the luck there is)
    const W = etaWork({ model, mine, bots, luck: ev, lanes: GM_WORKERS(), setup: setupWork(this._rv.recs, this.players) }); // w48 Start spots: All
    return { decisions: mine + bots, events: ev, sec: Math.round(W.total), mine: W.mine, luck: W.luck, bots: W.bots };
  },
  /** Wall seconds per unit of work on this device's lanes (src/review/eta.js), for a model: q the first look, d the model's deep round,
   *  direct Quick's round, luck an event; b* the same for a bot's decisions. */
  _raUnit(model = "standard") {
    const L = etaLanes(GM_WORKERS()), u = (k) => etaUnit(k) / L, d = model === "deep" ? "deep" : "full";
    return { quick: u("q"), deep: u(d), direct: u("direct"), luck: u("luck"), bq: u("b.q"), bdeep: u(`b.${d}`), bdirect: u("b.direct"), bfrac: etaFrac("bots") };
  },
  _raTime(sec) { return etaText(sec); },

  /** w72 the level the review on screen is read at, in the card's words: the depth chosen there (Deep / Super deep), else Standard (Quick:
   *  a review made with the Quick model). With Deep not finished yet: how far it is. */
  _raLevelText(model, old = false) {
    if (old || model === "quick") return tt("older analysis"); // (w72 an old review never wears a name of today's scale)
    let d = "std"; try { d = this._dpDepth?.() || "std"; } catch (_) { d = "std"; }
    if (d === "std") return tt(DEPTH_NAME.std);
    let L = null; try { L = this._dpCan?.() ? this._dpDeepLeft() : null; } catch (_) { L = null; }
    return L && L.dec && L.done < L.dec ? tt("{x}, {a} of {b} moves", { x: tt(DEPTH_NAME[d]), a: L.done, b: L.dec }) : tt(DEPTH_NAME[d]);
  },
  /** w72 the time of a level, as the card's bands say it (one source: review-depth _dpBandSec / _dpEta, "measuring time…" before the
   *  device has measured its futures): the review itself (src/review/eta.js), plus the Deep run's futures */
  _raLevelTime(lv) { return this._raLevelTimeFor(lv, (m) => this._raEstimate(m).sec); },
  /** the same for any review: revSec(model) the seconds of the review itself (Settings: a typical game, src/review/eta.js ETA_GAME) */
  _raLevelTimeFor(lv, revSec) {
    const band = (sec) => (this._dpBandSec ? this._dpBandSec(sec) : this._raTime(sec)), rev = revSec(raModelOf(lv));
    if (lv === "std") return band(rev);
    if (lv === "deep") return this._dpSec ? `${band(rev + this._dpSec(this._dpGameFut()))}${this._dpEst()}` : band(rev); // ("?": the phone default, not measured here yet)
    return tt("{t} to start", { t: band(rev) });
  },
  /** Super deep's second fact: the time per move you tap */
  _raSuperPer() { return `${tt("then {u} per tapped move", { u: this._dpBandSec(this._dpSec(2 * D.DEPTHS.super.F, 1)) })}${this._dpEst()}`; },
  /** "Opponents in the simulation: as themselves" (and "· you as Builder" when your seat is not played by Expert) */
  _raPolText() {
    let pol = D.POL_DEFAULT; try { pol = D.readPref().pol; } catch (_) { /* default */ }
    return `${tt("Opponents in the simulation: {x}", { x: tt(pol.opp === "expert" ? "all Expert" : "as themselves") })}${pol.me !== "expert" ? ` · ${tt("you as {x}", { x: tt(BOT_NAME[pol.me]) })}` : ""}`;
  },

  /** The row under the review button: what made the review, and Review again (with weight when the engine changed). While it runs:
   *  its progress and Stop. w72 the sheet offers the card's depth scale (Standard / Deep / Super deep), see RA_LEVELS. */
  _raRowHtml() {
    const R = this._rv;
    if (!R?.recs?.length || !this.winner || this._rvMid || this.hotseat) return "";
    const A = R.again;
    if (A) return ""; // v1.55 the progress is the chip in the header (the same popover as the normal review)
    const M = this._raMadeWith();
    if (!M || !this._raCan()) return "";
    let cur = "std"; try { cur = D.readPref().depth; } catch (_) { cur = "std"; }
    const pick = (this._raPick = raLevel(this._raPick || cur)), info = !!this._raInfo;
    const opt = (lv) => `<label class="ra-m${pick === lv ? " on" : ""}"><input type="radio" name="ramodel" value="${lv}"${pick === lv ? " checked" : ""} data-ram="${lv}"><i class="ra-dot" aria-hidden="true"></i><span class="ra-mb"><b>${esc(tt(DEPTH_NAME[lv]))}</b><span class="ra-g">${esc(tt(RA_GET[lv]))}</span><small class="ra-pm">${esc(tt(RA_PM[lv]))}</small><small class="ra-t">${esc(this._raLevelTime(lv))}</small>${lv === "super" ? `<small class="ra-t ra-t2">${esc(this._raSuperPer())}</small>` : ""}</span></label>`;
    const conf = this._raAsk ? `<div class="ra-ask" role="dialog" aria-label="${esc(tt("Review again"))}" data-i18n-skip><div class="ra-hd"><p>${esc(tt("Review this game again with v{x}?", { x: APP_VERSION }))}</p><button type="button" class="lk-ib" data-rainfo aria-expanded="${info}" aria-label="${esc(tt("About the depths"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>
      ${info ? `<p class="lk-it">${esc(tt("The same choice as on the win chance card. Standard: the review's search finds the best move, about 50 futures per move judge it. Deep: a longer search and 256 futures per move, so a move is only called a mistake when it clearly is one. Super deep: 1024 futures, for the move you pick."))}</p>` : ""}
      <div class="ra-ms" role="radiogroup" aria-label="${esc(tt("Review depth"))}">${RA_LEVELS.map(opt).join("")}</div>
      <button type="button" class="ra-pol" data-rapol><span>${esc(this._raPolText())}</span><i aria-hidden="true">›</i></button>
      <div class="ra-go"><button type="button" class="rv-btn" data-raa="no">${esc(tt("Cancel"))}</button><button type="button" class="rv-btn pri" data-raa="go">${esc(tt("Review again"))}</button></div></div>` : "";
    const lv = this._raLevelText(M.model, M.old), made = M.app ? tt("reviewed with v{x} · {y}", { x: M.app, y: lv }) : tt("reviewed with an older version");
    return `<div class="ra-row${M.old ? " old" : ""}"><small data-i18n-skip>${esc(made)}</small>${this._raAsk ? "" : `<button type="button" class="rv-btn${M.old ? " pri" : ""}" data-raagain aria-expanded="false" data-nl="Opnieuw">Review again</button>`}</div>${conf}`; // (w72 the button goes while its sheet is open: Annuleren closes it)
  },
  /** w72 the sheet's Review again: the level's model, then the level on the card (Deep: the background run, as the card's Diep starts it) */
  async _raGo(lv) {
    lv = raLevel(lv); const R = this._rv; if (!R) return;
    const mine = this._dpJobFor?.(R); if (mine) this._dpStop(); // (one analysis at a time: the run of this game stops, Review again replaces its moves)
    D.writePref({ depth: lv });
    (this._dpStopped ||= new Set()).add(R.id); // (no Deep run on its own while the review is redone: it starts below when that is complete)
    this._dpRefresh?.();
    const A = await this._raStart(raModelOf(lv));
    if (!A || A.stop || this._rv !== R) return;
    this._dpStopped.delete(R.id);
    if (lv === "deep" && this._dpCan?.()) this._dpRunGame();
    this._dpRefresh?.(); this._raRedraw();
  },
  /** w72 "Who plays the futures" from the sheet: the card's own panel, open (the review's Game tab) */
  _raPolOpen() {
    this._raAsk = false; this._dpOpen = true; this._engShowSide?.("classic");
    const pid = this._rvPid ?? this.players?.find((p) => p.isHuman)?.id ?? 0;
    if (!this._rvEl) this._rvOpenReview?.(pid, { tab: "game" });
    else { this._rvStep = null; this._rvTab = "game"; this._dpRefresh?.(); this._raRedraw(); }
    setTimeout(() => document.querySelector("[data-dpctl] .dp-pol")?.scrollIntoView({ block: "center" }), 60);
  },
  _raBind(root) {
    root.querySelectorAll("[data-raagain]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); this._raAsk = !this._raAsk; if (this._raAsk) this._raPick = null; this._raRedraw(); })); // (w72 it opens on the stored choice)
    root.querySelectorAll("[data-raa]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); const go = b.dataset.raa === "go"; this._raAsk = false; if (go) this._raGo(this._raPick); else this._raRedraw(); }));
    root.querySelectorAll("[data-rapol]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); this._raPolOpen(); }));
    root.querySelectorAll("[data-ram]").forEach((b) => b.addEventListener("change", (e) => { e.stopPropagation(); this._raPick = b.dataset.ram; this._raRedraw(); }));
    root.querySelectorAll("[data-rainfo]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); this._raInfo = !this._raInfo; this._raRedraw(); }));
    root.querySelectorAll("[data-rastop]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); this._raStop(); }));
  },
  /** Redraw the rows (end screen and the open review), the rest stays. */
  _raRedraw() {
    const h = this._raRowHtml();
    document.querySelectorAll("[data-rabox]").forEach((box) => { if (box.__h === h) return; box.__h = h; box.innerHTML = h; this._raBind(box); });
  },
  _raBox() { return `<div data-rabox>${this._raRowHtml()}</div>`; },

  /** v1.55 Review again as a flow for the header chip: Your moves, Luck, Bots (the same steps as the normal check).
   *  v2.0.36 (user: "the time is per round, several deep rounds per bot; Bots 3/3 while one was still checked"): each step counts MOVES over all its seats, the
   *  first look and the deep check folded into one count ("Bots · 37/72 moves", the bot being checked small), and the time left is for the WHOLE job (_raProg). */
  _raFlow(A) {
    const ph = { mine: 0, luck: 1, bots: 2 }[A.phase] ?? 0, st = (k) => (ph > k ? "done" : ph === k ? "run" : "wait"), steps = [], P = this._raProg(A);
    if (A.people) steps.push({ k: "quick", label: "Your moves", st: st(0), j: P.mine.j, n: P.mine.n, moves: true });
    if (A.hasLuck) steps.push({ k: "luck", label: "Luck", st: st(1), j: ph === 1 ? A.j : ph > 1 ? A.n : 0, n: ph === 1 ? A.n : null, paused: !!A.paused });
    if (A.bots) steps.push({ k: "bots", label: "Bots", st: st(2), j: P.bots.j, n: P.bots.n, moves: true, name: ph === 2 ? A.what.replace(/’s moves$/, "") : "", left: A.bots - (ph === 2 ? A.bi - 1 : 0), tot: A.bots });
    return { steps, cur: steps.find((x) => x.st !== "done") || null, again: true, etaMine: P.eta, etaLuck: 0, etaBots: 0, running: true, stopped: false, started: true };
  },
  /** v2.0.36 the work of the whole job in seconds of this device: every seat's first look and deep check (the deep count is the number of decisions until the first look
   *  has found it), the luck; done = what is finished. The rate is measured once a little is done (else the estimate of _raUnit), and the time left never jumps up
   *  when the next bot starts (w42: it rises at most 1 s per 4 s). { mine: {j, n}, bots: {j, n}: moves done / in total, eta: seconds left }. */
  _raProg(A) {
    const U = (A.U ||= this._raUnit(A.model)), quick = A.model === "quick"; // (the units of the job are fixed at its start: a block recorded meanwhile does not move them)
    let tot = 0, done = 0; const mv = { mine: { j: 0, n: 0 }, bots: { j: 0, n: 0 } };
    (A.plan || []).forEach((e) => {
      const wq = quick ? (e.bot ? U.bdirect : U.direct) : e.bot ? U.bq : U.quick, wd = quick ? 0 : e.bot ? U.bdeep : U.deep;
      const cur = A.cur === e, n = e.n, nd = quick ? 0 : e.nd ?? Math.round(n * (e.fr ?? 1));
      const jq = e.done ? n : cur ? (A.round === "quick" ? A.j : n) : 0, jd = e.done ? nd : cur && A.round === "deep" ? A.j : 0;
      // w48 Start spots "All": a person's own set-up picks raced over every spot, and the opening once (src/review/eta.js SETUP_UNITS), in the deep round
      if (e.sx == null) { const su = !e.bot && !quick ? setupWork(this._rv?.recs, this.players) : null; e.sx = su ? (this._rvTodo(e.pid).filter(([rec]) => rec.k === "setup").length * (SETUP_UNITS.all - SETUP_UNITS.fast) + (su.opening && e === A.plan.find((x) => !x.bot) ? SETUP_UNITS.open : 0)) * wd : 0; }
      const W = wq * n + wd * nd + e.sx, D = wq * jq + wd * jd + (e.done ? e.sx : cur && A.round === "deep" && nd > 0 ? (e.sx * Math.min(jd, nd)) / nd : 0);
      tot += W; done += D;
      // w48 the moves shown: the first look fills the seat's share of the count up to jb (its share of the work with the deep count still estimated),
      // the deep check the rest. jb is fixed from the estimate, so the count never steps back when the first look finds the real deep count
      // (it used to: n·D/W with W re-based on the real count, "Bots 50 -> 49" in again2036)
      const ne = quick ? 0 : Math.round(n * (e.fr ?? 1)), We = wq * n + wd * ne, jb = We > 0 ? Math.round((n * wq * n) / We) : n;
      const g = e.bot ? mv.bots : mv.mine; g.n += n;
      g.j += e.done ? n : jd > 0 || (cur && A.round === "deep") ? jb + (nd > 0 ? Math.round(((n - jb) * Math.min(jd, nd)) / nd) : 0) : We > 0 ? Math.min(jb, Math.round((n * wq * jq) / We)) : 0;
    });
    if (A.hasLuck) { const nl = A.luckN ?? 0, jl = A.phase === "luck" ? A.j : A.phase === "bots" ? nl : 0; tot += U.luck * nl; done += U.luck * jl; }
    const el = (now() - (A.t0 || now())) / 1000, left = Math.max(0, tot - done);
    let eta = done > tot * 0.05 && el > 5 ? (left * el) / Math.max(1e-6, done) : left;
    const t = now();
    // w42 the time left never jumps up: done moves in whole decisions (a deep decision of a bot can take tens of seconds on a busy device, while el keeps
    // growing), so the measured rate can rise for a while; the shown time then rises at most 1 s per 4 s of wall time (it was held 20 s, then jumped to the
    // new estimate: +60 s at once, again2036 on live and on a loaded machine). A lower estimate is taken at once.
    if (A.etaLast != null && eta > A.etaLast) eta = Math.min(eta, A.etaLast + Math.max(0, t - (A.etaT ?? t)) / 4000);
    A.etaLast = eta; A.etaT = t;
    return { ...mv, eta: Math.round(eta) };
  },
  /** Stop: what is not finished keeps its old results. */
  _raStop() { const A = this._rv?.again; if (!A) return; A.stop = true; this._rv.again = null; this._raRedraw(); this._rvChipSync?.(); this._rvTick?.(); },

  /** Review again: the people first, then the luck, then the bots; each block replaces the old one when it is complete. */
  async _raStart(model = reviewModel()) {
    const R = this._rv;
    if (!R || R.again || !this._raCan()) return;
    // what runs now stops (the others' check, the luck); it is all done again below
    if (R.run) { R.run.stop = true; R.run = null; }
    if (R.lrun) { R.lrun.stop = true; R.lrun = null; }
    R.queue = [];
    const A = { stop: false, j: 0, n: 0, what: "", paused: false, model, final: REVIEW_MODELS[model]?.eng || REVIEW_ENGINE };
    R.again = A;
    const id = R.id, live = () => this._rv === R && R.id === id && R.again === A && !A.stop;
    const people = this.players.filter((p) => p.isHuman && this._rvTodo(p.id).length).map((p) => p.id);
    const bots = R.bots ? this.players.filter((p) => !p.isHuman && this._rvTodo(p.id).length).map((p) => p.id) : [];
    const tick = () => { this._raRedraw(); this._rvChipSync?.(); };
    A.people = people.length; A.hasLuck = !R.noLuck && !this._lkNa?.() && !(model === "quick" && R.luck); A.bots = bots.length; A.phase = "mine"; A.bi = 0;
    A.plan = [...people.map((pid) => ({ pid, bot: false })), ...bots.map((pid) => ({ pid, bot: true }))].map((e) => ({ ...e, n: this._rvTodo(e.pid).length, nd: null, fr: etaFrac(e.bot ? "bots" : "mine"), done: false }));
    A.t0 = now(); try { A.luckN = A.hasLuck ? this._lkEvents?.().length || 0 : 0; } catch (_) { A.luckN = 0; }
    this._raRedraw();
    try {
      for (const pid of people) {
        if (!live()) break;
        const rv = await this._raSeat(pid, false, A, live, tick);
        if (!rv || !live()) break;
        R.revs[pid] = rv; if (this.players[pid]?.isHuman) R.review = rv;
        this._rvSave(); this._rvLogGame?.(pid, true); this._rvTick?.(); this._raShow();
      }
      A.phase = "luck";
      if (live() && !R.noLuck && !this._lkNa?.() && !(model === "quick" && R.luck)) { // (Quick keeps the luck there is)
        const L = await this._raLuck(A, live, tick);
        if (L && live()) { if (R.luck?.dp && !L.dp) L.dp = R.luck.dp; /* w72 the deep store goes along: its W of a position stays true, a best move is checked by its label */ R.luck = L; this._rvSave(); this._rvTick?.(); this._rvRender?.(); }
      }
      A.phase = "bots";
      for (const pid of bots) {
        if (!live()) break;
        A.bi++;
        const rv = await this._raSeat(pid, true, A, live, tick);
        if (!rv || !live()) break;
        R.revs[pid] = rv; this._rvSave(); this._rvTick?.(); this._raShow(); // v2.0.36 the bot's new numbers show at once (Result card, Move quality, its page)
      }
    } catch (e) { console.warn("review again", e); }
    if (R.again === A) R.again = null;
    this._rvChipSync?.();
    // w53 a stopped job draws nothing more: _raStop already redrew. Its last request can come back seconds later (a busy phone) and redrew the open
    // review then, over whatever is on screen by that time (an error card and its Back button, a later review); the results kept are saved as before
    if (this._rv === R) { this._rvSave(); this._histSoon?.(); if (!A.stop) { this._raRedraw(); this._rvTick?.(); this._rvRender?.(); if (this._rvEl) this._rvDrawReview?.(); } }
    return A;
  },

  /** v2.0.36 a block is replaced: the end screen and the open review (not a move being looked at) show the new numbers now. */
  _raShow() {
    try { this._rvRender?.(); } catch (e) { console.warn("review again render", e); }
    if (this._rvEl && this._rvStep == null) { try { this._rvLiveFlag = false; this._rvDrawReview?.(); } catch (e) { console.warn("review again draw", e); } }
  },
  /** Run items on the review lanes (results by record index). */
  async _raItems(items, eng, A, live, tick, into) {
    const lanes = await reviewLaneCount(), opts = analysisOpts(eng, lanes), R = this._rv; items = [...items]; // (its own list: a decision without a worker goes to the end)
    if (eng === A.final) A.eid = engineId(lanes, A.model);
    let next = 0;
    const T = etaTimer(kindOf(eng, !!A.cur?.bot), lanes); // w47 this device's rate (src/review/eta.js)
    const lane = async (w) => {
      while (next < items.length) {
        while (live() && hiddenTab()) { if (!A.paused) { A.paused = true; T.pause(); tick(); } await sleep(400); }
        if (A.paused) { A.paused = false; tick(); }
        if (!live() || next >= items.length) return;
        const [rec, i] = items[next++];
        const o = itemOpts(opts, rec, this.players, eng); // w48 an own set-up pick under "All": every free spot
        const t0 = now(), m = await reviewRequest({ type: "evaluate", base: R.base, rec, opts: o }, o.setupAll ? ALL_TIMEOUT : 40000, w);
        if (!live()) return;
        if (!m?.result && reviewLaneDown(w)) { items.push([rec, i]); return; } // no worker here: another lane takes it
        if (m?.result) T.req(now() - t0);
        const r = m?.result ? { ...m.result, i } : { k: rec.k, pid: rec.pid, t: rec.t, s: rec.s, e: rec.e, i, skip: "error", eng };
        const k = into.findIndex((x) => x.i === i);
        if (k >= 0) into[k] = r; else into.push(r);
        A.j += 1; tick();
      }
    };
    await Promise.all(Array.from({ length: lanes }, (_, w) => lane(w)));
    if (next < items.length && live()) { R.down = true; this._raStop(); return; } // no lane is left: the review there was stays
    if (live()) T.end();
  },
  /** One seat's review into a new object: quick round for every decision, then the deep round (a person: every real choice; a bot:
   *  OTHERS' policy, the moves its quick round found to be a real choice). null when stopped. */
  async _raSeat(pid, bot, A, live, tick) {
    const todo = this._rvTodo(pid), results = [], E = (A.plan || []).find((e) => e.pid === pid) || null;
    A.cur = E;
    A.what = bot ? `${this.players[pid].name}’s moves` : this._rvIsYou?.(pid) ? "your moves" : `${this.players[pid].name}’s moves`;
    A.j = 0; A.n = todo.length; A.round = "quick"; tick(); // v1.55 n is this round's work (the deep round gets its own count below)
    if (A.model === "quick") { // v1.42 Quick: the model straight on every decision, one round
      await this._raItems(todo, "direct", A, live, tick, results);
      if (!live()) return null;
      results.sort((a, b) => a.i - b.i);
      if (E) E.done = true;
      const rq = { pid, results, fmt: FMT, total: todo.length, done: true, ...this._raStamp(A.eid) };
      liftReview(rq);
      return rq;
    }
    await this._raItems(todo, "m100", A, live, tick, results);
    if (!live()) return null;
    const quickDone = (x) => x.eng === "m100" && !x.err && (x.trivial || x.skip === "trivial");
    const deep = todo.filter(([, i]) => { const x = results.find((y) => y.i === i); return x && needsFull(x) && !(bot && OTHERS.policy === "real" && quickDone(x)); });
    if (E) E.nd = deep.length;
    etaRecordFrac(bot ? "bots" : "mine", deep.length, todo.length); // w47 the share that goes to the deep round
    A.j = 0; A.n = deep.length; A.round = "deep"; tick();
    // w48 the opening (Start spots: All): a person's review races every spot on the empty board once (the first picker's view), beside the deep round
    const opEng = A.final !== REVIEW_ENGINE ? A.final : REVIEW_ENGINE, old = this._rv?.revs?.[pid] || null;
    let open = !bot && old?.open?.eng === opEng ? old.open : null;
    const opening = !bot && !open && needsOpening(this._rv, { pid }, opEng) ? reviewLaneCount().then((ln) => openingRun(this._rv, opEng, ln, reviewRequest, 0)).then((o) => { open = o; }).catch(() => null) : null;
    await this._raItems(deep, A.final !== REVIEW_ENGINE ? A.final : bot ? OTHERS.engine : REVIEW_ENGINE, A, live, tick, results);
    if (opening) await opening;
    if (!live()) return null;
    results.sort((a, b) => a.i - b.i);
    if (E) E.done = true;
    const rv = { pid, results, ...(open ? { open } : {}), fmt: FMT, total: todo.length, done: true, ...(bot ? { pol: OTHERS.policy } : {}), ...this._raStamp(A.eid) }; // v2.0.35 pol: the bot policy it was made under
    liftReview(rv);
    return rv;
  },
  /** The luck of every chance event into a new store. null when stopped. */
  async _raLuck(A, live, tick) {
    const evs = [...this._lkEvents()], L = { id: LUCK_ID, res: {}, ...this._raStamp() }, R = this._rv;
    A.what = "luck"; A.j = 0; A.n = evs.length; tick();
    const lanes = await reviewLaneCount();
    const keep = R.luck; R.luck = L; let budget; try { budget = this._lkBudget(lanes); } finally { R.luck = keep; } // the budget as for a new run
    let next = 0;
    const T = etaTimer("luck", lanes); // w47 this device's rate
    const lane = async (w) => {
      while (next < evs.length) {
        while (live() && hiddenTab()) { if (!A.paused) { A.paused = true; T.pause(); tick(); } await sleep(400); }
        if (A.paused) { A.paused = false; tick(); }
        if (!live() || next >= evs.length) return;
        const ev = evs[next++];
        const { i, ...plain } = ev;
        const t0 = now(), m = await reviewRequest({ type: "luck", base: R.base, ev: plain, opts: { leaf: this.sea ? SEA_LEAF : REVIEW.budget.leaf || "gbm", ...budget } }, 120000, w);
        if (!live()) return;
        if (!m?.result && reviewLaneDown(w)) { evs.push(ev); return; }
        if (m?.result) T.req(now() - t0);
        L.res[luckKey(ev)] = luckRecord(ev, m?.result);
        A.j += 1; tick();
      }
    };
    await Promise.all(Array.from({ length: lanes }, (_, w) => lane(w)));
    if (next < evs.length && live()) { R.down = true; this._raStop(); return null; }
    if (live()) T.end();
    return live() ? L : null;
  },
};
