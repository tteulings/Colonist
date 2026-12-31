// The review by the new engine: per own choice the move played, the engine's best move and the difference in win chance. It is what the review shows FIRST about your own
// moves: a panel on the Game tab with two sides, New engine (default) and Classic review (Standard / Deep / Super deep: src/review-depth.js), and a page with every choice.
// The accuracy, the table and the history stay with the classic review: the two are never mixed (this one has no scale and gives no accuracy).
// It starts by itself where the review does (Settings: "Review automatically after a game"), after your own classic check, in one worker, a choice at a time; it waits while
// the app is hidden and ends when another game comes on screen. What is done is kept with the game. The rules of the labels: src/engine/review.js.
import { esc, IC } from "./review-ui.js";
import { isNL } from "./i18n.js";
import { moveTerse } from "./post-text.js";
import { qLabel, luckSettled } from "./post-ui.js";
import { qualityOf } from "./review/coach-rules.js";
import { engineCovers, profileOf } from "./bot-profile-ui.js";
import { getBot } from "./sim/bots/registry.js";
import { ENGINE_VERSIONS, CURRENT, REVIEW_STARTS, REVIEW_LEVEL, MEASURED_LEVEL } from "./engine/versions.js";

const T = {
  en: { back: "Back to the review", title: "New engine", sides: "Which review", eng: "New engine", cls: "Classic review", clsRun: (p) => `Classic · ${p}%`, below: "Classic review", start: "Start", stop: "Stop", go: "Continue", load: "Loading the engine…", opts: "Options",
    idle: "Compare your moves.", wait: "Starts after the classic review.", found: (k) => (k ? `The engine saw ${k} better move${k > 1 ? "s" : ""}.` : "No move was clearly behind."), all: (n) => (n ? `All ${n} choices` : "All choices"), wc: "win chance",
    prog: (a, b) => `${a} of ${b}`, left: (s) => (s < 60 ? "under 1 min" : `${Math.ceil(s / 60)} min left`), paused: "Paused", stopped: (a, b) => `Stopped at ${a} of ${b}.`, done: (n) => `Done: ${n} choices`, fail: "The engine did not start here.",
    you: "You", best: "Engine", old: "Classic", same: "Same move", even: "About equal", small: "Small difference", clear: "Clear difference", none: "No number", later: "not checked yet", notIn: "not counted there", pm: "Differences in win chance. ± is the 95% margin.", view: "Order", byTurn: "In turn order", byLoss: "Biggest first", diffs: "Hide same moves", empty: "No choices to show", again: (v) => `Check again with ${v}`, noChoice: "no real choice",
    costs: (d, e) => `${d} less win chance (±${e})`, about: (d, e) => `${d} (±${e}): too close to call`, ahead: "your move is not behind", setup: "Set-up", turn: (n) => `Turn ${n}`, roll: "Roll the dice", discard: "Discard", gone: "This choice failed",
    oMargin: "Margin (95%)", oMarginV: (x) => `usually ±${x}`, oFut: "Futures", oFutV: (n) => `about ${n} per choice`, oWho: "Players", oWhoV: "you as Hard, bots as themselves", oWhoE: "you and the engine as Hard, other bots as themselves", oVer: "Version",
    weak: "Tested against strong bots.", weakWhy: "Against Easy and Medium bots, 16 of its differences were played out to the end: 8 agreed, 3 were clearly the other way round, 5 stayed undecided.",
    startBy: "The start is judged by the classic review.", honest: "The margin covers only the noise of the sampled futures, not errors of the value model. A difference inside its margin counts as about equal.",
    lim: "What this does not do", L: ["It plays a sample of possible futures.", "The win chance has not been checked against real results (not calibrated).", "The loss shown is on average a little too high, because the best move is picked from noisy numbers.",
      "About equal: the difference is not above its margin, is 0.1% or less, or your move is not behind.", "It knows only what you could see: hidden cards are guessed.", "Its view of ending a turn leaves out offers you could have made."],
    miss: (n) => `Not weighed in this game: ${n} trades with players. The game does not record the full offer.`, miss0: "Refused offers, counter-offers and who you robbed are not recorded, so they are not weighed." },
  nl: { back: "Terug naar de review", title: "Nieuwe engine", sides: "Welke review", eng: "Nieuwe engine", cls: "Klassieke review", clsRun: (p) => `Klassiek · ${p}%`, below: "Klassieke review", start: "Start", stop: "Stop", go: "Verder", load: "Engine laden…", opts: "Opties",
    idle: "Vergelijk je zetten.", wait: "Begint na de klassieke review.", found: (k) => (k ? `De engine zag ${k} betere zet${k > 1 ? "ten" : ""}.` : "Geen zet lag duidelijk achter."), all: (n) => (n ? `Alle ${n} keuzes` : "Alle keuzes"), wc: "winstkans",
    prog: (a, b) => `${a} van ${b}`, left: (s) => (s < 60 ? "nog geen minuut" : `nog ${Math.ceil(s / 60)} min`), paused: "Gepauzeerd", stopped: (a, b) => `Gestopt bij ${a} van ${b}.`, done: (n) => `Klaar: ${n} keuzes`, fail: "De engine start hier niet.",
    you: "Jij", best: "Engine", old: "Klassiek", same: "Zelfde zet", even: "Ongeveer gelijk", small: "Klein verschil", clear: "Duidelijk verschil", none: "Geen getal", later: "nog niet bekeken", notIn: "telt daar niet mee", pm: "Verschillen in winstkans. ± is de marge van 95%.", view: "Volgorde", byTurn: "Op beurt", byLoss: "Grootste eerst", diffs: "Zelfde zet verbergen", empty: "Geen keuzes om te tonen", again: (v) => `Opnieuw met ${v}`, noChoice: "geen echte keuze",
    costs: (d, e) => `${d} minder winstkans (±${e})`, about: (d, e) => `${d} (±${e}): te dicht bij elkaar`, ahead: "jouw zet ligt niet achter", setup: "Start", turn: (n) => `Beurt ${n}`, roll: "Dobbelen", discard: "Afleggen", gone: "Deze keuze mislukte",
    oMargin: "Marge (95%)", oMarginV: (x) => `meestal ±${x}`, oFut: "Toekomsten", oFutV: (n) => `ongeveer ${n} per keuze`, oWho: "Spelers", oWhoV: "jij als Moeilijk, bots als zichzelf", oWhoE: "jij en de engine als Moeilijk, andere bots als zichzelf", oVer: "Versie",
    weak: "Getest tegen sterke bots.", weakWhy: "Tegen de bots Makkelijk en Gemiddeld zijn 16 van haar verschillen uitgespeeld tot het einde: 8 klopten, 3 waren duidelijk andersom, 5 bleven onbeslist.",
    startBy: "De start wordt beoordeeld door de klassieke review.", honest: "De marge dekt alleen het toeval van de getrokken toekomsten, niet fouten van het waardemodel. Een verschil binnen de marge telt als ongeveer gelijk.",
    lim: "Wat dit niet doet", L: ["Het speelt een steekproef van mogelijke toekomsten.", "De winstkans is niet getoetst aan echte uitslagen (niet gekalibreerd).", "Het getoonde verlies is gemiddeld iets te hoog, omdat de beste zet uit ruizige getallen wordt gekozen.",
      "Ongeveer gelijk: het verschil komt niet boven zijn marge uit, is hoogstens 0,1%, of jouw zet ligt niet achter.", "Het weet alleen wat jij kon zien: verborgen kaarten worden geschat.", "Bij beurt beëindigen tellen aanbiedingen die je had kunnen doen niet mee."],
    miss: (n) => `Niet gewogen in dit potje: ${n} keer ruilen met spelers. Het potje bewaart niet het hele aanbod.`, miss0: "Geweigerde aanbiedingen, tegenboden en wie je beroofde worden niet bewaard, dus ook niet gewogen." },
};
const W = () => T[isNL() ? "nl" : "en"], num = (x) => { const v = Math.abs(x) * 100, s = v < 0.95 ? v.toFixed(1) : String(Math.round(v)); return `${isNL() ? s.replace(".", ",") : s}%`; }; // percent of win chance, whole as everywhere in the review; one decimal under 1%
const RESN = { en: { wood: "Lumber", brick: "Brick", sheep: "Wool", wheat: "Grain", ore: "Ore" }, nl: { wood: "Hout", brick: "Baksteen", sheep: "Wol", wheat: "Graan", ore: "Erts" } };
const FORMAT = 2; // the layout and the label rule of a kept result
const now = () => ({ v: CURRENT, model: ENGINE_VERSIONS[CURRENT].modelId, f: FORMAT, rows: {}, todo: null, none: {}, done: false });
const isNow = (s) => s.v === CURRENT && s.model === ENGINE_VERSIONS[CURRENT].modelId && s.f === FORMAT;
const tryv = (f, d = null) => { try { return f(); } catch (_) { return d; } };
/** What is kept with the game for this seat (R.engv, saved with the review in the history): { v, model, f, rows: { i: row }, todo, none, done, stopped }. A result of
 *  another version stays, under its own version, until the person asks for a new one. */
function store(R, pid) {
  const s = ((R.engv ||= {})[pid] ||= now());
  if (REVIEW_STARTS) { if (s.none?.start) { delete s.none.start; s.done = false; } } // (made without the start picks: they are still to be weighed)
  else for (const [i, r] of Object.entries(s.rows)) if (r.k === "setup") { delete s.rows[i]; if (s.todo) s.todo = s.todo.filter((x) => x !== +i); (s.none ||= {}).start = (s.none.start || 0) + 1; }
  return s;
}
const keep = (g) => { try { g._rvSave?.(); } catch (e) { console.warn("engine review not saved", e); } };
const good = (s) => Object.values(s.rows).filter((r) => !r.failed), behind = (r) => r.label === "small" || r.label === "clear", loss = (r) => (behind(r) && r.diff ? -r.diff.m : behind(r) ? 1 : -1);

const own = (g, pid = g._rvPid) => !!g.players?.[pid]?.isHuman && !!g._rv?.recs?.length && !!g.winner && !g._rvMid && typeof Worker !== "undefined";
/** is the new engine's side there: a person's own finished game of a kind the engine plays */
export const engineHere = (g, pid) => own(g, pid) && engineCovers(g);
/** are all bots of this game at least this strong? (a mix of one's own counts as weaker) */
const botsFrom = (g, level) => g.players.every((p) => { if (p.isHuman) return true; const f = tryv(() => profileOf(g, p)); return (p.strategy?.policy === "engine" ? 5 : f && !f.custom ? getBot(f.key)?.level ?? 0 : 0) >= level; });
const first = (g) => Number.isFinite(REVIEW_LEVEL) && botsFrom(g, REVIEW_LEVEL), measured = (g) => botsFrom(g, MEASURED_LEVEL); // the engine's side first (and by itself) | the bots it was measured against
const autoOn = () => tryv(() => localStorage.getItem("colonist_review_auto") !== "off", true);
const jobOf = (g, pid = g._rvPid) => { const j = g._engJob; return j && g._rv && j.id === g._rv.id && j.pid === pid ? j : null; };
/** the seat it starts for by itself: the one person of the game; pass & play: the person whose review is open */
const autoPid = (g) => tryv(() => g._rvSoloPid?.()) ?? (g._rvEl && g.players?.[g._rvPid]?.isHuman ? g._rvPid : null);
/** would it still start by itself for this game? (not after Stop, a failure, or for a result there is) */
function wants(g) {
  const pid = autoPid(g); if (pid == null || !autoOn() || g.labMode || g._replay || !engineHere(g, pid) || !first(g) || g._engFail === g._rv.id) return false;
  const s = g._rv.engv?.[pid] && store(g._rv, pid); return !s || (!s.done && !s.stopped && !Object.values(s.rows).some((r) => r.failed));
}
/** your own classic check comes first (or was stopped); the check of the bots may go on beside it */
const mayGo = (g, pid) => !g._rv.again && (tryv(() => g._rvReviewComplete(pid), false) || !!g._rv.revs?.[pid]?.stopped) && (luckSettled(g) || !!tryv(() => g._ldReady()));

function words(x) {
  const w = W(), a = x.a, l = x.label && moveTerse(x.label, isNL() ? "nl" : "en"); if (l) return l.replace(/ (?=\d)/g, "\u00a0"); // (a tile and its number stay together)
  if (a.type === "roll") return w.roll;
  if (a.type === "discard") return `${w.discard}: ${Object.entries(a.cards).filter(([, n]) => n).map(([r, n]) => `${n} ${RESN[isNL() ? "nl" : "en"][r]}`).join(", ")}`;
  return x.label || a.type;
}
/** what the old review says of record i */
function oldWord(by, i, k, complete) { const d = by.get(i), w = W(); if (!d) return k === "discard" || complete ? w.notIn : w.later; const q = qualityOf(d); if (!q) return w.noChoice; return `${qLabel(q)}${d.gp > 0 ? ` · ${Math.round(d.gp)}%` : ""}`; }
function rowHtml(by, r, complete) {
  const w = W(), when = r.k === "setup" ? w.setup : w.turn(r.t); if (r.failed) return `<li class="re-row" data-ri="${r.i}"><div class="re-h"><b>${when}</b><i class="re-l">${w.gone}</i></div></li>`;
  const d = r.diff, gap = behind(r) ? (d ? w.costs(num(d.m), num(d.pm)) : "") : r.label === "even" && d ? (d.m >= 0 ? w.ahead : w.about(num(d.m), num(d.pm))) : "";
  const line = (k, v, c = "") => `<dt${c}>${esc(k)}</dt><dd${c}>${esc(v)}</dd>`;
  return `<li class="re-row l-${r.label || "none"}" data-ri="${r.i}"><div class="re-h"><b>${when}</b><i class="re-l">${esc(w[r.label || "none"])}</i></div>${gap ? `<p class="re-d">${esc(gap)}</p>` : ""}<dl>${line(w.you, words(r.played))}${r.label === "same" ? "" : line(w.best, words(r.best))}${line(w.old, oldWord(by, r.i, r.k, complete), ' class="re-o"')}</dl></li>`;
}
const set = (el, h) => { if (el && el.__h !== h) { el.__h = h; el.innerHTML = h; } };
/** THE STATUS of both screens: one short line, a bar while it runs, and one button. A running one only moves its bar and words (Stop stays put under a finger). */
function status(g, pid = g._rvPid) {
  const w = W(), s = store(g._rv, pid), j = jobOf(g, pid), rows = Object.values(s.rows), n = good(s).length, all = s.todo?.length || 0;
  const btn = (k, l, pri = true) => `<button type="button" class="px-btn${pri ? " pri" : ""}" data-re="${k}">${esc(l)}</button>`;
  if (j) { const per = rows.length ? rows.reduce((a, r) => a + (r.ms || 0), 0) / rows.length / 1000 : 1; return { run: true, p: all ? Math.round((100 * rows.length) / all) : 0, txt: j.paused ? w.paused : all ? `${w.prog(rows.length, all)} · ${w.left((all - rows.length) * per)}` : w.load, btn: btn("stop", w.stop, false) }; }
  if (g._engFail === g._rv.id) return { txt: w.fail, btn: btn("start", w.start) };
  if (s.done) return { txt: !measured(g) ? w.weak : w.found(rows.filter(behind).length), btn: "" };
  if (rows.length) return { txt: w.stopped(n, all), btn: btn("start", w.go) };
  return wants(g) ? { txt: w.wait, btn: btn("start", w.start, false) } : { txt: measured(g) ? w.idle : w.weak, btn: btn("start", w.start) };
}
function putStatus(el, t) {
  if (!el) return; const run = t.run && el.querySelector(".ep-run");
  if (run) { run.querySelector("progress").value = t.p; const q = run.querySelector("span"); if (q.textContent !== t.txt) q.textContent = t.txt; return; }
  set(el, t.run ? `<div class="ep-run"><progress max="100" value="${t.p}" aria-label="${esc(W().title)}"></progress><span>${esc(t.txt)}</span></div>${t.btn}` : `<p role="status">${esc(t.txt)}</p>${t.btn}`); if (t.run) el.__h = null;
}

// ── the panel on the Game tab ──
const side = (g) => (g._engSide?.id === g._rv?.id ? g._engSide.v : first(g) ? "engine" : "classic"); // first the side that was measured for these opponents
function showSide(g, v) { g._engSide = { id: g._rv?.id, v }; }
/** The panel: New engine | Classic review. Where the engine is not there (a bot's page, other modes): the classic control alone. */
export function reviewPanel(g, notes = "") {
  const w = W(), eng = engineHere(g), cls = !eng || side(g) === "classic", dj = tryv(() => g._dpJobFor?.()), run = dj?.kind === "game" ? w.clsRun(Math.round((100 * dj.done) / Math.max(1, dj.n))) : "";
  const tab = (k, on, l) => `<button type="button" role="radio" aria-checked="${on}" class="${on ? "on" : ""}" data-epside="${k}">${esc(l)}</button>`;
  const seg = eng ? `<div class="dp-seg ep-seg" role="radiogroup" aria-label="${esc(w.sides)}" data-i18n-skip>${[tab("engine", !cls, w.eng), tab("classic", cls, (!cls && run) || w.cls)][first(g) ? "slice" : "reverse"]().join("")}</div>` : `<div class="rv-gt" data-i18n-skip><b>${esc(w.cls)}</b></div>`;
  tryv(() => g._dpBind?.()); tryv(() => g._dpResumeSoon?.()); if (eng) kick(g);
  const body = cls ? tryv(() => g._dpCtl?.(notes), "") || "" : `<div data-i18n-skip><div class="ep-st" data-ep="st"></div><small class="ep-wc" data-ep="wc" hidden>${esc(w.wc)}</small><ul class="ep-rows" data-ep="rows"></ul><div class="ep-foot" data-ep="foot"></div><div data-ep="opts"></div></div>`;
  return `<section class="rv-card px-card ep" data-engp>${seg}${body}</section>`;
}
/** what stands under the panel comes from the classic review: said once, on every tab with its numbers */
export const classicMark = (g) => (engineHere(g) && side(g) === "engine" ? `<p class="px-eb ep-eb" data-i18n-skip>${esc(W().below)}</p>` : "");
const med = (a) => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : null);
function optsHtml(g, s) {
  const w = W(), rows = good(s), pm = med(rows.filter((r) => r.diff).map((r) => r.diff.pm)), f = med(rows.map((r) => r.futures).filter(Boolean)), e = g.players.some((p) => !p.isHuman && p.strategy?.policy === "engine");
  const li = (k, v) => (v ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : "");
  return `<div class="ep-opts" id="ep-opts"><dl>${li(w.oMargin, pm != null && w.oMarginV(num(pm)))}${li(w.oFut, f && w.oFutV(f))}${li(w.oWho, e ? w.oWhoE : w.oWhoV)}${li(w.oVer, s.v)}</dl>${REVIEW_STARTS ? "" : `<p>${esc(w.startBy)}</p>`}${measured(g) ? "" : `<p>${esc(w.weakWhy)}</p>`}<p>${esc(w.honest)}</p>${s.done && !isNow(s) ? `<button type="button" class="px-btn" data-re="start">${esc(w.again(CURRENT))}</button>` : ""}</div>`;
}
function paintPanel(g) {
  const el = g._rvEl?.querySelector("[data-engp]"), q = (k) => el?.querySelector(`[data-ep="${k}"]`); if (!q("st") || !engineHere(g)) return;
  const w = W(), s = store(g._rv, g._rvPid), rows = good(s), top = rows.filter(behind).sort((a, b) => loss(b) - loss(a) || a.i - b.i).slice(0, 3), open = !!g._engOpts;
  const t = status(g); putStatus(q("st"), top.length && !t.btn ? { ...t, btn: `<small class="ep-wc">${esc(w.wc)}</small>` } : t); q("wc").hidden = !top.length || !t.btn; // "win chance" once, over the differences
  set(q("rows"), top.map((r) => { const n = r.diff && num(r.diff.m); return `<li><button type="button" class="ep-row" data-eprow="${r.i}"><span class="ep-m"><small>${esc(r.k === "setup" ? w.setup : w.turn(r.t))}</small><span><i>${esc(w.you)}</i>${esc(words(r.played))}</span><span class="ep-b"><i>${esc(w.best)}</i>${esc(words(r.best))}</span></span>${n ? `<b class="ep-d">−${n}</b>` : ""}</button></li>`; }).join(""));
  set(q("foot"), !rows.length ? "" : `<button type="button" class="px-link" data-gmeng>${esc(w.all(s.done ? rows.length : 0))}${IC.chev}</button><button type="button" class="ep-ob" data-epopts aria-expanded="${open}" aria-controls="ep-opts">${esc(w.opts)}</button>`);
  set(q("opts"), open && rows.length ? optsHtml(g, s) : "");
}
export function bindPanel(g, root) {
  const el = root.querySelector("[data-engp]"); if (!el) return; paintPanel(g);
  el.addEventListener("click", (e) => {
    const t = e.target.closest?.("[data-epside],[data-re],[data-eprow],[data-gmeng],[data-epopts]"); if (!t || !el.contains(t)) return;
    if (t.dataset.epside) { showSide(g, t.dataset.epside); g._rvDrawReview(); g._rvEl?.querySelector(`[data-epside="${t.dataset.epside}"]`)?.focus({ preventScroll: true }); }
    else if (t.dataset.re) (t.dataset.re === "start" ? start : stop)(g);
    else if (t.hasAttribute("data-epopts")) { g._engOpts = !g._engOpts; paintPanel(g); el.querySelector("[data-epopts]")?.focus({ preventScroll: true }); }
    else g._engRevOpen(t.dataset.eprow);
  });
}

// ── the page with every choice ──
function draw(g) {
  paintPanel(g); const el = g._engRevEl; if (!el || !g._rv) return; const s = store(g._rv, g._rvPid), U = g._engRevU, w = W(), rows = Object.values(s.rows).sort((a, b) => a.i - b.i), n = (l) => rows.filter((r) => r.label === l).length;
  const rv = g._rv?.revs?.[g._rvPid]; let ds = [], complete = false; try { ds = rv ? g._rvDecisions(rv.results) : []; complete = !!g._rvReviewComplete(g._rvPid); } catch (_) { /* the classic review is not there yet */ } const by = new Map(ds.map((d) => [d.i, d]));
  const tr = (s.none.incoming || 0) + (s.none.ownDeal || 0);
  el.querySelector(".gm-when").textContent = s.v;
  putStatus(el.querySelector("[data-re-st]"), status(g));
  set(el.querySelector("[data-re-sum]"), rows.length ? `<ul class="re-sum">${["same", "even", "small", "clear"].map((l) => `<li class="l-${l}"><b>${n(l)}</b><span>${esc(w[l])}</span></li>`).join("")}</ul>` : "");
  const tog = (k, on, t) => `<button type="button" class="re-tg" data-re-v="${k}" aria-pressed="${on}">${esc(t)}</button>`;
  set(el.querySelector("[data-re-view]"), `<p class="px-fn">${esc(w.pm)}</p><div class="re-tgs" role="group" aria-label="${esc(w.view)}">${tog("turn", !U.big, w.byTurn)}${tog("big", U.big, w.byLoss)}${tog("diff", U.diff, w.diffs)}</div>`);
  const shown = rows.filter((r) => !(U.diff && r.label === "same")); if (U.big) shown.sort((a, b) => loss(b) - loss(a) || a.i - b.i);
  set(el.querySelector("[data-re-rows]"), shown.map((r) => rowHtml(by, r, complete)).join("") || `<li class="re-row">${esc(w.empty)}</li>`); el.querySelector("[data-re-list]").hidden = !rows.length;
  set(el.querySelector("[data-re-lim]"), [...(REVIEW_STARTS ? [] : [w.startBy]), w.honest, ...w.L, ...(tr ? [w.miss(tr)] : []), w.miss0].map((x) => `<li>${esc(x)}</li>`).join(""));
}

// ── the work ──
function end(g) { const j = g._engJob; if (!j) return; clearInterval(j.t); try { j.w?.terminate(); } catch (_) { /* gone */ } g._engJob = g._engRevW = null; }
/** Stop (the person's): what is done stays, and it does not start by itself again for this game */
function stop(g) { const j = g._engJob; if (!j) return; j.s.stopped = true; end(g); keep(g); draw(g); g._dpResumeSoon?.(); }
function start(g, pid = g._rvPid) {
  const R = g._rv; if (!R || !engineHere(g, pid)) return; if (g._engJob) { if (jobOf(g, pid)) return; end(g); }
  if (R.engv?.[pid] && !isNow(R.engv[pid])) R.engv[pid] = now(); g._engFail = null;
  const s = store(R, pid); delete s.stopped; let w; const fail = () => { if (g._engJob?.w !== w) return; end(g); g._engFail = R.id; keep(g); draw(g); };
  try { w = new Worker(new URL("./engine/review-worker.js?v=2241", import.meta.url), { type: "module" }); } catch (_) { g._engFail = R.id; draw(g); return; }
  const j = (g._engJob = { w, id: R.id, pid, s, paused: false, n: 0 }); g._engRevW = w; w.onerror = fail;
  // twice a second: another game on screen ends it (it never runs beside a game being played), a hidden app makes it wait after the choice it is on
  const look = () => {
    if (g._engJob !== j) return false; if (g._rv?.id !== j.id || !g.winner) { end(g); return false; }
    if (g._rv.engv?.[pid] !== s) (g._rv.engv ||= {})[pid] = s; // (the same game opened again: one result)
    const h = !!document.hidden; if (h !== j.paused) { j.paused = h; w.postMessage({ type: h ? "pause" : "resume" }); if (h) keep(g); draw(g); } return true;
  };
  j.t = setInterval(look, 500); draw(g);
  w.onmessage = ({ data: m }) => {
    if (!look()) return;
    if (m.type === "ready") w.postMessage({ type: "review", id: R.id, pid, base: R.base, recs: R.recs, have: good(s).map((r) => r.i) });
    else if (m.type === "plan") { s.todo = m.todo; s.none = m.none; }
    else if (m.type === "row") { const { type, ...row } = m; s.rows[m.i] = row; if (++j.n % 3 === 0) keep(g); }
    else if (m.type === "done") { s.done = !Object.values(s.rows).some((r) => r.failed); /* a choice the engine failed on is not judged: Continue asks it again */ end(g); keep(g); g._dpResumeSoon?.(); }
    draw(g);
  };
}
/** wait for your own classic check, then start by itself (one small timer per game, only while there is something to wait for) */
function kick(g) {
  if (g._engKickT || g._engJob || !wants(g)) return; const id = g._rv.id;
  g._engKickT = setInterval(() => {
    const off = () => { clearInterval(g._engKickT); g._engKickT = 0; };
    if (g._rv?.id !== id || g._engJob || !wants(g)) return off();
    const pid = autoPid(g); if (document.hidden || !mayGo(g, pid)) return; off(); start(g, pid);
  }, 1000);
}

export function installEngineReview(Cls) {
  const P = Cls.prototype;
  /** the engine is at work or about to be: a Deep run that starts by itself waits for it (src/review-depth.js) */
  P._engBusy = function () { return !!this._engJob || !!tryv(() => wants(this), false); };
  P._engShowSide = function (v) { showSide(this, v); }; // (the Review again sheet: "who plays the futures" is on the classic side)
  P._engRevOpen = function (at = null) {
    if (!this._rvEl || !engineHere(this)) return; this._engRevClose(); const w = W(), d = document.createElement("div");
    d.className = "rv tm px gm-stats gm-engrev"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", w.title); d.dataset.i18nSkip = "";
    d.innerHTML = `<div class="rv-bar"><button type="button" class="rv-btn" data-re-x aria-label="${esc(w.back)}">${IC.back}</button><div><h3 class="ht">${esc(w.title)}</h3><small class="gm-when"></small></div></div>
      <div class="rv-scroll gm-stsc"><section class="rv-card px-card"><div class="ep-st" data-re-st></div><div data-re-sum></div></section><section class="rv-card px-card" data-re-list hidden><div data-re-view></div><ol class="re-rows" data-re-rows></ol></section><details class="rv-card px-card re-lim"><summary>${esc(w.lim)}</summary><ul data-re-lim></ul></details></div>`;
    this._stHost().appendChild(d); this._engRevEl = d; const U = (this._engRevU = { big: false, diff: false }); d.querySelector("[data-re-x]").addEventListener("click", () => this._engRevClose());
    d.addEventListener("click", (e) => {
      const t = e.target.closest?.("[data-re],[data-re-v]"); if (!t) return; if (t.dataset.re) { (t.dataset.re === "start" ? start : stop)(this); return; }
      const k = t.dataset.reV; if (k === "diff") U.diff = !U.diff; else U.big = k === "big"; draw(this); d.querySelector(`[data-re-v="${k}"]`)?.focus({ preventScroll: true });
    });
    draw(this); if (at != null) d.querySelector(`[data-ri="${at}"]`)?.scrollIntoView({ block: "center" });
  };
  P._engRevClose = function () { if (!this._engRevEl) return; this._engRevEl.remove(); this._engRevEl = null; };
  const close = P._rvCloseReview; P._rvCloseReview = function (...a) { this._engRevClose?.(); return close.apply(this, a); };
  const over = P.showGameOverOverlay; if (over) P.showGameOverOverlay = function (...a) { const r = over.apply(this, a); if (!this._histView) tryv(() => kick(this)); return r; };
}
