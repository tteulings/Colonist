// The review by the new engine (a test), NEXT TO the old review and never in its place: a card on the review's Game tab opens a page with, per own choice, the move
// played, the engine's best move, the difference in win chance with its error, and what the old review said. Nothing loads or computes before "Start"; Stop and
// leaving the page end the worker, what is done is kept with the game. The rules of the labels: src/engine/review.js.
import { esc, IC } from "./review-ui.js";
import { isNL } from "./i18n.js";
import { moveTerse } from "./post-text.js";
import { qLabel } from "./post-ui.js";
import { qualityOf } from "./review/coach-rules.js";
import { engineCovers } from "./bot-profile-ui.js";
import { ENGINE_VERSIONS, CURRENT } from "./engine/versions.js";

const T = {
  en: { card: "New engine’s view (test)", cardSub: "Next to this review, per own choice", only: "Only for Classic with 3 or 4 players", back: "Back to the review", title: "New engine (test)",
    intro: "The new engine looks at each of your own choices: the move you played against its best move. This is a test, next to the normal review.", start: "Start", stop: "Stop", go: "Continue", load: "Loading the engine…",
    prog: (a, b) => `${a} of ${b} choices`, left: (s) => (s < 60 ? "less than a minute left" : `about ${Math.ceil(s / 60)} min left`), stopped: "Stopped", done: (n) => `Done: ${n} choices`, fail: "The engine did not start here.",
    you: "You", best: "New engine", old: "Normal review", same: "Same move", even: "About equal", small: "Small difference", clear: "Clear difference", none: "No number", later: "not checked yet", notIn: "not counted there", pm: "Points are percentage points of win chance. ± is the 95% margin of the sample. It covers only the luck of the futures drawn, not mistakes in the engine’s own model or in how it lets the players play on.", view: "Order", byTurn: "In turn order", byLoss: "Biggest first", diffs: "Hide same moves", empty: "No choices to show", oldV: (v) => `Checked with ${v}.`, again: (v) => `Check again with ${v}`, noChoice: "no real choice",
    costs: (d, e) => `${d} points less win chance (± ${e})`, about: (d, e) => `${d} points (± ${e}): too close to call`, ahead: "your move is not behind", setup: "Set-up", turn: (n) => `Turn ${n}`, roll: "Roll the dice", discard: "Discard", gone: "This choice failed",
    lim: "What this does not do", L: ["It plays a sample of possible futures, never all of them.", "The win chance has not been checked against real results (not calibrated).", "The loss shown is on average a little too high, because the best move is picked from noisy numbers.",
      "About equal: the difference is not above its margin, is 0.1 point or less, or your move is not behind.", "It knows only what you could see: hidden cards are guessed.", "Its view of ending a turn leaves out offers you could have made."],
    miss: (n) => `Not weighed in this game: ${n} trades with players. The game does not record the full offer.`, miss0: "Refused offers, counter-offers and who you robbed are not recorded, so they are not weighed." },
  nl: { card: "Blik van de nieuwe engine (test)", cardSub: "Naast deze review, per eigen keuze", only: "Alleen voor Klassiek met 3 of 4 spelers", back: "Terug naar de review", title: "Nieuwe engine (test)",
    intro: "De nieuwe engine bekijkt elke eigen keuze: de zet die je speelde tegen zijn beste zet. Dit is een test, naast de gewone review.", start: "Start", stop: "Stop", go: "Verder", load: "Engine laden…",
    prog: (a, b) => `${a} van ${b} keuzes`, left: (s) => (s < 60 ? "nog minder dan een minuut" : `nog ongeveer ${Math.ceil(s / 60)} min`), stopped: "Gestopt", done: (n) => `Klaar: ${n} keuzes`, fail: "De engine start hier niet.",
    you: "Jij", best: "Nieuwe engine", old: "Gewone review", same: "Zelfde zet", even: "Ongeveer gelijk", small: "Klein verschil", clear: "Duidelijk verschil", none: "Geen getal", later: "nog niet bekeken", notIn: "telt hier niet mee", pm: "Punten zijn procentpunten winstkans. ± is de marge van 95% van de steekproef. Die dekt alleen het toeval van de getrokken vervolgen, niet fouten in het model van de engine of in hoe hij de spelers laat doorspelen.", view: "Volgorde", byTurn: "Op beurt", byLoss: "Grootste eerst", diffs: "Zelfde zet verbergen", empty: "Geen keuzes om te tonen", oldV: (v) => `Bekeken met ${v}.`, again: (v) => `Opnieuw met ${v}`, noChoice: "geen echte keuze",
    costs: (d, e) => `${d} punt minder winstkans (± ${e})`, about: (d, e) => `${d} punt (± ${e}): te dicht bij elkaar`, ahead: "jouw zet ligt niet achter", setup: "Start", turn: (n) => `Beurt ${n}`, roll: "Dobbelen", discard: "Afleggen", gone: "Deze keuze mislukte",
    lim: "Wat dit niet doet", L: ["Het speelt een steekproef van mogelijke vervolgen, nooit allemaal.", "De winstkans is niet getoetst aan echte uitslagen (niet gekalibreerd).", "Het getoonde verlies is gemiddeld iets te hoog, omdat de beste zet uit ruizige getallen wordt gekozen.",
      "Ongeveer gelijk: het verschil komt niet boven zijn marge uit, is hoogstens 0,1 punt, of jouw zet ligt niet achter.", "Het weet alleen wat jij kon zien: verborgen kaarten worden geschat.", "Bij beurt beëindigen tellen aanbiedingen die je had kunnen doen niet mee."],
    miss: (n) => `Niet gewogen in deze partij: ${n} keer ruilen met spelers. De partij bewaart niet het hele aanbod.`, miss0: "Geweigerde aanbiedingen, tegenboden en wie je beroofde worden niet bewaard, dus ook niet gewogen." },
};
const W = () => T[isNL() ? "nl" : "en"], num = (x) => { const s = (Math.abs(x) * 100).toFixed(1); return isNL() ? s.replace(".", ",") : s; };
const RESN = { en: { wood: "Lumber", brick: "Brick", sheep: "Wool", wheat: "Grain", ore: "Ore" }, nl: { wood: "Hout", brick: "Baksteen", sheep: "Wol", wheat: "Graan", ore: "Erts" } };
const FORMAT = 2; // the layout and the label rule of a kept result
const now = () => ({ v: CURRENT, model: ENGINE_VERSIONS[CURRENT].modelId, f: FORMAT, rows: {}, todo: null, none: {}, done: false });
const isNow = (s) => s.v === CURRENT && s.model === ENGINE_VERSIONS[CURRENT].modelId && s.f === FORMAT;
/** What is kept with the game for this seat (g._rv.engv, saved with the review in the history): { v, model, f, rows: { i: row }, todo, none, done }. A result of
 *  another version stays, under its own version, until the person asks for a new one. */
function store(g, pid) { const E = (g._rv.engv ||= {}); return (E[pid] ||= now()); }
const keep = (g) => { try { g._rvSave?.(); } catch (e) { console.warn("engine review not saved", e); } };

const own = (g) => { const p = g.players?.[g._rvPid]; return !!p?.isHuman && !!g._rv?.recs?.length && !!g.winner && typeof Worker !== "undefined"; };
/** the card on the Game tab ("" when this is not a person's own review) */
export function engineCard(g) {
  if (!own(g)) return ""; const w = W(), ok = engineCovers(g);
  return `<button type="button" class="rv-card gm-ailink gm-eng" data-gmeng data-i18n-skip${ok ? "" : " disabled"}><span>${esc(w.card)}<small>${esc(ok ? w.cardSub : w.only)}</small></span>${ok ? IC.chev : ""}</button>`;
}

function words(x) {
  const w = W(), a = x.a, l = x.label && moveTerse(x.label, isNL() ? "nl" : "en"); if (l) return l;
  if (a.type === "roll") return w.roll;
  if (a.type === "discard") return `${w.discard}: ${Object.entries(a.cards).filter(([, n]) => n).map(([r, n]) => `${n} ${RESN[isNL() ? "nl" : "en"][r]}`).join(", ")}`;
  return x.label || a.type;
}
/** what the old review says of record i */
function oldWord(by, i, k, complete) { const d = by.get(i), w = W(); if (!d) return k === "discard" || complete ? w.notIn : w.later; const q = qualityOf(d); if (!q) return w.noChoice; return `${qLabel(q)}${d.gp > 0 ? ` · ${Math.round(d.gp)}%` : ""}`; }
function rowHtml(by, r, complete) {
  const w = W(), when = r.k === "setup" ? w.setup : w.turn(r.t); if (r.failed) return `<li class="re-row"><div class="re-h"><b>${when}</b><i class="re-l">${w.gone}</i></div></li>`;
  const d = r.diff, gap = r.label === "small" || r.label === "clear" ? (d ? w.costs(num(d.m), num(d.pm)) : "") : r.label === "even" && d ? (d.m >= 0 ? w.ahead : w.about(num(d.m), num(d.pm))) : "";
  const line = (k, v) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`;
  return `<li class="re-row l-${r.label || "none"}"><div class="re-h"><b>${when}</b><i class="re-l">${esc(w[r.label || "none"])}</i></div>${gap ? `<p class="re-d">${esc(gap)}</p>` : ""}<dl>${line(w.you, words(r.played))}${r.label === "same" ? "" : line(w.best, words(r.best))}${line(w.old, oldWord(by, r.i, r.k, complete))}</dl></li>`;
}
const loss = (r) => (r.label === "small" || r.label === "clear" ? -r.diff.m : -1);
function draw(g) {
  const el = g._engRevEl; if (!el) return; const s = store(g, g._rvPid), U = g._engRevU, w = W(), rows = Object.values(s.rows).sort((a, b) => a.i - b.i), all = s.todo?.length || 0, run = !!g._engRevW, n = (l) => rows.filter((r) => r.label === l).length;
  const rv = g._rv?.revs?.[g._rvPid]; let ds = [], complete = false; try { ds = rv ? g._rvDecisions(rv.results) : []; complete = !!g._rvReviewComplete(g._rvPid); } catch (_) { /* the old review is not there yet */ } const by = new Map(ds.map((d) => [d.i, d]));
  const perRow = rows.length ? rows.reduce((a, r) => a + (r.ms || 0), 0) / rows.length / 1000 : 1, old = !isNow(s) && rows.length;
  const status = U.fail ? w.fail : run ? (all ? `${w.prog(rows.length, all)}, ${w.left((all - rows.length) * perRow)}` : w.load) : s.done ? `${w.done(rows.length)}${old ? `. ${w.oldV(s.v)}` : ""}` : all ? `${w.stopped}: ${w.prog(rows.filter((r) => !r.failed).length, all)}` : "";
  const btn = run ? `<button type="button" class="px-btn" data-re="stop">${w.stop}</button>` : s.done && !old ? "" : `<button type="button" class="px-btn pri" data-re="start">${esc(old ? w.again(CURRENT) : rows.length ? w.go : w.start)}</button>`;
  const sum = rows.length ? `<ul class="re-sum">${["same", "even", "small", "clear"].map((l) => `<li class="l-${l}"><b>${n(l)}</b><span>${esc(w[l])}</span></li>`).join("")}</ul>` : "", tr = (s.none.incoming || 0) + (s.none.ownDeal || 0);
  el.querySelector(".gm-when").textContent = `${s.v} · ${s.model}`;
  el.querySelector("[data-re-top]").innerHTML = `<p class="px-l">${esc(w.intro)}</p>${status ? `<p class="re-st" role="status">${esc(status)}</p>` : ""}${run ? `<progress max="${all || 1}" value="${rows.length}"></progress>` : ""}${btn}${sum}`;
  const tog = (k, on, t) => `<button type="button" class="re-tg" data-re-v="${k}" aria-pressed="${on}">${esc(t)}</button>`;
  el.querySelector("[data-re-view]").innerHTML = `<p class="px-fn">${esc(w.pm)}</p><div class="re-tgs" role="group" aria-label="${esc(w.view)}">${tog("turn", !U.big, w.byTurn)}${tog("big", U.big, w.byLoss)}${tog("diff", U.diff, w.diffs)}</div>`;
  const shown = rows.filter((r) => !(U.diff && r.label === "same")); if (U.big) shown.sort((a, b) => loss(b) - loss(a) || a.i - b.i);
  el.querySelector("[data-re-rows]").innerHTML = shown.map((r) => rowHtml(by, r, complete)).join("") || `<li class="re-row">${esc(w.empty)}</li>`; el.querySelector("[data-re-list]").hidden = !rows.length;
  el.querySelector("[data-re-lim]").innerHTML = [...w.L, ...(tr ? [w.miss(tr)] : []), w.miss0].map((x) => `<li>${esc(x)}</li>`).join("");
  el.querySelectorAll("[data-re]").forEach((b) => b.addEventListener("click", () => (b.dataset.re === "start" ? start(g) : stop(g))));
  el.querySelectorAll("[data-re-v]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.reV; if (k === "diff") U.diff = !U.diff; else U.big = k === "big"; draw(g); el.querySelector(`[data-re-v="${k}"]`)?.focus({ preventScroll: true }); }));
}
function end(g) { try { g._engRevW?.terminate(); } catch (_) { /* gone */ } g._engRevW = null; }
function stop(g) { if (!g._engRevW) return; end(g); keep(g); draw(g); }
function start(g) {
  const R = g._rv, pid = g._rvPid, U = g._engRevU; if (g._engRevW || !R) return; if (!isNow(store(g, pid))) R.engv[pid] = now(); U.fail = false;
  const s = store(g, pid); let w; const fail = () => { if (g._engRevW !== w) return; end(g); U.fail = true; keep(g); draw(g); };
  try { w = g._engRevW = new Worker(new URL("./engine/review-worker.js?v=2235", import.meta.url), { type: "module" }); } catch (_) { U.fail = true; draw(g); return; }
  draw(g); w.onerror = fail;
  w.onmessage = ({ data: m }) => {
    if (g._engRevW !== w) return;
    if (m.type === "ready") w.postMessage({ type: "review", id: R.id, pid, base: R.base, recs: R.recs, have: Object.values(s.rows).filter((r) => !r.failed).map((r) => r.i) });
    else if (m.type === "plan") { s.todo = m.todo; s.none = m.none; }
    else if (m.type === "row") { const { type, ...row } = m; s.rows[m.i] = row; }
    else if (m.type === "done") { s.done = !Object.values(s.rows).some((r) => r.failed); /* a choice the engine failed on is not judged: Go on asks it again */ end(g); keep(g); }
    draw(g);
  };
}

export function installEngineReview(Cls) {
  const P = Cls.prototype;
  P._engRevOpen = function () {
    if (!own(this) || !engineCovers(this) || !this._rvEl) return; this._engRevClose(); const w = W(), d = document.createElement("div");
    d.className = "rv tm px gm-stats gm-engrev"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", w.title); d.dataset.i18nSkip = "";
    d.innerHTML = `<div class="rv-bar"><button type="button" class="rv-btn" data-re-x aria-label="${esc(w.back)}">${IC.back}</button><div><h3 class="ht">${esc(w.title)}</h3><small class="gm-when"></small></div></div>
      <div class="rv-scroll gm-stsc"><section class="rv-card px-card" data-re-top></section><section class="rv-card px-card" data-re-list hidden><div data-re-view></div><ol class="re-rows" data-re-rows></ol></section><details class="rv-card px-card re-lim"><summary>${esc(w.lim)}</summary><ul data-re-lim></ul></details></div>`;
    this._stHost().appendChild(d); this._engRevEl = d; this._engRevU = { big: false, diff: false, fail: false }; d.querySelector("[data-re-x]").addEventListener("click", () => this._engRevClose()); draw(this);
  };
  P._engRevClose = function () { if (!this._engRevEl) return; stop(this); this._engRevEl.remove(); this._engRevEl = null; };
  const close = P._rvCloseReview; P._rvCloseReview = function (...a) { this._engRevClose?.(); return close.apply(this, a); };
}
