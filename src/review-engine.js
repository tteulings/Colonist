// The review by the new engine (a test), NEXT TO the old review and never in its place: a card on the review's Game tab opens a page with, per own choice, the move
// played, the engine's best move, the difference in win chance with its error, and what the old review said. Nothing loads or computes before "Start"; Stop and
// leaving the page end the worker, what is done stays with the game while it is open. The rules of the labels: src/engine/review.js.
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
    you: "You", best: "New engine", old: "Normal review", same: "Same move", even: "About equal", small: "Small difference", clear: "Clear difference", none: "No number", later: "not checked yet", noChoice: "no real choice",
    costs: (d, e) => `${d}% ± ${e} less win chance`, about: (d, e) => `${d}% ± ${e}: too close to call`, ahead: "your move is not behind", setup: "Set-up", turn: (n) => `Turn ${n}`, roll: "Roll the dice", discard: "Discard", gone: "This choice failed",
    lim: "What this does not do", L: ["It plays a sample of possible futures, never all of them.", "The win chance has not been checked against real results (not calibrated).", "The loss shown is on average a little too high, because the best move is picked from noisy numbers.",
      "± is one standard error. About equal: the error is larger than the difference, or your move is not behind.", "It knows only what you could see: hidden cards are guessed.", "Its view of ending a turn leaves out offers you could have made."],
    miss: (n) => `Not weighed in this game: ${n} trades with players. The game does not record the full offer.`, miss0: "Refused offers, counter-offers and who you robbed are not recorded, so they are not weighed." },
  nl: { card: "Blik van de nieuwe engine (test)", cardSub: "Naast deze review, per eigen keuze", only: "Alleen voor Klassiek met 3 of 4 spelers", back: "Terug naar de review", title: "Nieuwe engine (test)",
    intro: "De nieuwe engine bekijkt elke eigen keuze: de zet die je speelde tegen zijn beste zet. Dit is een test, naast de gewone review.", start: "Start", stop: "Stop", go: "Verder", load: "Engine laden…",
    prog: (a, b) => `${a} van ${b} keuzes`, left: (s) => (s < 60 ? "nog minder dan een minuut" : `nog ongeveer ${Math.ceil(s / 60)} min`), stopped: "Gestopt", done: (n) => `Klaar: ${n} keuzes`, fail: "De engine start hier niet.",
    you: "Jij", best: "Nieuwe engine", old: "Gewone review", same: "Zelfde zet", even: "Ongeveer gelijk", small: "Klein verschil", clear: "Duidelijk verschil", none: "Geen getal", later: "nog niet bekeken", noChoice: "geen echte keuze",
    costs: (d, e) => `${d}% ± ${e} minder winkans`, about: (d, e) => `${d}% ± ${e}: te dicht bij elkaar`, ahead: "jouw zet ligt niet achter", setup: "Start", turn: (n) => `Beurt ${n}`, roll: "Dobbelen", discard: "Afleggen", gone: "Deze keuze mislukte",
    lim: "Wat dit niet doet", L: ["Het speelt een steekproef van mogelijke vervolgen, nooit allemaal.", "De winkans is niet getoetst aan echte uitslagen (niet gekalibreerd).", "Het getoonde verlies is gemiddeld iets te hoog, omdat de beste zet uit ruizige getallen wordt gekozen.",
      "± is één standaardfout. Ongeveer gelijk: de fout is groter dan het verschil, of jouw zet ligt niet achter.", "Het weet alleen wat jij kon zien: verborgen kaarten worden geschat.", "Bij beurt beëindigen tellen aanbiedingen die je had kunnen doen niet mee."],
    miss: (n) => `Niet gewogen in deze partij: ${n} keer ruilen met spelers. De partij bewaart niet het hele aanbod.`, miss0: "Geweigerde aanbiedingen, tegenboden en wie je beroofde worden niet bewaard, dus ook niet gewogen." },
};
const W = () => T[isNL() ? "nl" : "en"], num = (x) => { const s = (Math.abs(x) * 100).toFixed(1); return isNL() ? s.replace(".", ",") : s; };
const RESN = { en: { wood: "Lumber", brick: "Brick", sheep: "Wool", wheat: "Grain", ore: "Ore" }, nl: { wood: "Hout", brick: "Baksteen", sheep: "Wol", wheat: "Graan", ore: "Erts" } };
const FORMAT = 1, idNow = () => `${CURRENT}.${FORMAT}`; // a kept result of another engine version or layout is not mixed in

/** What is kept with the open game for this seat: { id, rows: { i: row }, todo, none, state } */
function store(g, pid) { const R = g._rv; if (!R) return null; const E = (R.eng ||= {}), s = E[pid]; return s?.id === idNow() ? s : (E[pid] = { id: idNow(), rows: {}, todo: null, none: {}, state: "idle" }); }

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
function oldWord(g, by, i) { const d = by.get(i), w = W(); if (!d) return w.later; const q = qualityOf(d); if (!q) return w.noChoice; return `${qLabel(q)}${d.gp > 0 ? ` · ${Math.round(d.gp)}%` : ""}`; }
function rowHtml(g, by, r) {
  const w = W(), when = r.k === "setup" ? w.setup : w.turn(r.t); if (r.failed) return `<li class="re-row"><div class="re-h"><b>${when}</b><i class="re-l">${w.gone}</i></div></li>`;
  const d = r.diff, gap = r.label === "small" || r.label === "clear" ? (d ? w.costs(num(d.m), num(d.se)) : "") : r.label === "even" && d ? (d.m >= 0 ? w.ahead : w.about(num(d.m), num(d.se))) : "";
  const line = (k, v) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`;
  return `<li class="re-row l-${r.label || "none"}"><div class="re-h"><b>${when}</b><i class="re-l">${esc(w[r.label || "none"])}</i></div>${gap ? `<p class="re-d">${esc(gap)}</p>` : ""}<dl>${line(w.you, words(r.played))}${r.label === "same" ? "" : line(w.best, words(r.best))}${line(w.old, oldWord(g, by, r.i))}</dl></li>`;
}
function draw(g) {
  const el = g._engRevEl, s = g._engRevS; if (!el || !s) return; const w = W(), rows = Object.values(s.rows).sort((a, b) => a.i - b.i), all = s.todo?.length || 0, run = s.state === "run" || s.state === "load", n = (l) => rows.filter((r) => r.label === l).length;
  const rv = g._rv?.revs?.[g._rvPid]; let ds = []; try { ds = rv ? g._rvDecisions(rv.results) : []; } catch (_) { /* the old review is not there yet */ } const by = new Map(ds.map((d) => [d.i, d]));
  const perRow = rows.length ? rows.reduce((a, r) => a + (r.ms || 0), 0) / rows.length / 1000 : 1, status = s.state === "load" ? w.load : s.state === "run" ? `${w.prog(rows.length, all)}, ${w.left((all - rows.length) * perRow)}` : s.state === "fail" ? w.fail : s.state === "done" ? w.done(rows.length) : s.todo ? `${w.stopped}: ${w.prog(rows.length, all)}` : "";
  const btn = s.state === "done" ? "" : run ? `<button type="button" class="px-btn" data-re="stop">${w.stop}</button>` : `<button type="button" class="px-btn pri" data-re="start">${rows.length ? w.go : w.start}</button>`;
  const sum = rows.length ? `<ul class="re-sum">${["same", "even", "small", "clear"].map((l) => `<li class="l-${l}"><b>${n(l)}</b><span>${esc(w[l])}</span></li>`).join("")}</ul>` : "", tr = (s.none.incoming || 0) + (s.none.ownDeal || 0);
  el.querySelector("[data-re-top]").innerHTML = `<p class="px-l">${esc(w.intro)}</p>${status ? `<p class="re-st" role="status">${esc(status)}</p>` : ""}${run ? `<progress max="${all || 1}" value="${rows.length}"></progress>` : ""}${btn}${sum}`;
  el.querySelector("[data-re-rows]").innerHTML = rows.map((r) => rowHtml(g, by, r)).join(""); el.querySelector("[data-re-list]").hidden = !rows.length;
  el.querySelector("[data-re-lim]").innerHTML = [...w.L, ...(tr ? [w.miss(tr)] : []), w.miss0].map((x) => `<li>${esc(x)}</li>`).join("");
  el.querySelectorAll("[data-re]").forEach((b) => b.addEventListener("click", () => (b.dataset.re === "start" ? start(g) : stop(g))));
}
function stop(g) { try { g._engRevW?.terminate(); } catch (_) { /* gone */ } g._engRevW = null; const s = g._engRevS; if (s && (s.state === "run" || s.state === "load")) s.state = "idle"; draw(g); }
function start(g) {
  const s = g._engRevS, R = g._rv; if (g._engRevW || !s || !R) return; s.state = "load"; draw(g); let w; const fail = () => { if (g._engRevW !== w) return; stop(g); s.state = "fail"; draw(g); };
  try { w = g._engRevW = new Worker(new URL("./engine/review-worker.js?v=2234", import.meta.url), { type: "module" }); } catch (_) { s.state = "fail"; draw(g); return; }
  w.onerror = fail;
  w.onmessage = ({ data: m }) => {
    if (g._engRevW !== w) return;
    if (m.type === "ready") w.postMessage({ type: "review", id: R.id, pid: g._rvPid, base: R.base, recs: R.recs, have: Object.keys(s.rows).map(Number) });
    else if (m.type === "plan") { s.todo = m.todo; s.none = m.none; s.state = "run"; }
    else if (m.type === "row") s.rows[m.i] = m;
    else if (m.type === "done") { s.state = "done"; w.terminate(); g._engRevW = null; }
    draw(g);
  };
}

export function installEngineReview(Cls) {
  const P = Cls.prototype;
  P._engRevOpen = function () {
    if (!own(this) || !engineCovers(this) || !this._rvEl) return; this._engRevClose(); const w = W(), d = document.createElement("div");
    d.className = "rv tm px gm-stats gm-engrev"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", w.title); d.dataset.i18nSkip = "";
    d.innerHTML = `<div class="rv-bar"><button type="button" class="rv-btn" data-re-x aria-label="${esc(w.back)}">${IC.back}</button><div><h3 class="ht">${esc(w.title)}</h3><small class="gm-when">${esc(CURRENT)} · ${esc(ENGINE_VERSIONS[CURRENT].modelId)}</small></div></div>
      <div class="rv-scroll gm-stsc"><section class="rv-card px-card" data-re-top></section><section class="rv-card px-card" data-re-list hidden><ol class="re-rows" data-re-rows></ol></section><details class="rv-card px-card re-lim"><summary>${esc(w.lim)}</summary><ul data-re-lim></ul></details></div>`;
    this._stHost().appendChild(d); this._engRevEl = d; this._engRevS = store(this, this._rvPid); d.querySelector("[data-re-x]").addEventListener("click", () => this._engRevClose()); draw(this);
  };
  P._engRevClose = function () { if (!this._engRevEl) return; stop(this); this._engRevEl.remove(); this._engRevEl = this._engRevS = null; };
  const close = P._rvCloseReview; P._rvCloseReview = function (...a) { this._engRevClose?.(); return close.apply(this, a); };
}
