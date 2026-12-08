// v2.0.43 THE KEY POINTS PAGE ("Kern" / "Key points"): the review's home tab, first and opened by default (on your own review of a finished game).
// A headline card that always shows (result with its score, Accuracy, the why-verdict), then 0 to 6 ranked item cards chosen by the measurable rules of
// src/review/home-items.js, then the links to the other tabs, then the chat (collapsed). No AI needed: the AI themes (src/review-vd-ai.js) may only add ONE validated
// line to an item that passed, never an item. Every number is a fact of the post-game store (m.F); the words are here in English and Dutch (data-i18n-skip).
// While the review runs: the result and the start show at once, the other slots read "measuring"; the order is fixed ONCE, when everything is measured (g._hmLock),
// so the cards never jump around. The redraw goes through _rvDrawReview (an open View board holds it).
import { esc, IC } from "./review-ui.js";
import { isNL } from "./i18n.js";
import { modelOf, tableOf, soloPid } from "./post-model.js";
import { tableStore } from "./post-facts.js";
import { ready, vdBlock, vdTheme, resultLine, standings, estChip, isThin, f, qLabel, progressCard, fitPhaseCaps, seatNm } from "./post-ui.js";
import { qualityOf } from "./review/coach-rules.js";
import { moveFull } from "./post-text.js";
import { homeItems, HM, LINE, startSplit } from "./review/home-items.js";
import { movesMarks } from "./post-board.js";
import { aiPartsHtml } from "./review/verdict-ai.js";
import { VD_WORDS } from "./review/verdict.js";

const tryv = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
const r0 = Math.round;
const fin = (v) => typeof v === "number" && Number.isFinite(v);

// ───────────────────────── words ─────────────────────────
export const HW = {
  en: {
    tab: "Key points", lead: "What mattered in this game, biggest first", lead1: "One thing stood out in this game",
    kind: { luck: "Luck", wluck: "The winner’s dice", err: "Costliest move", start: "Start", moment: "Key moment", slideDn: "Where it slipped away", slideUp: "Where you pulled ahead", outplayed: "The winner", pattern: "Pattern", close: "Close finish" },
    luckUp: "Luck helped", luckDn: "Bad luck with the dice", luckB: "Dice, steals, drawn cards and seat order together.", luckEv: "Biggest roll: turn {t}, a {n}, {d}.", turnAll: "Turn {t} as a whole: {d}.",
    wluckT: "{w} rolled well", wluckB: "{w}’s luck {wl}, yours {l}.", wluckB0: "{w}’s luck {wl}.",
    errT: "Turn {t}: the costliest move", errB: "You did: {p}. Better: {b}.", errM: "{q}, margin {m}.", errN: "Real errors in this game: {n}.", lesson: "Take with you:",
    start: { hard: VD_WORDS.en.th.start.t, strong: VD_WORDS.en.th.strong.t, behind: "Behind after the set-up", ahead: "Ahead after the set-up", pick: "Pick {n} gave up the most" },
    startB: "{a} win chance after the set-up (fair share {f}).", startP: "Before any pick: {p}.", split: { aheadCost: "Ahead of the fair share, but your picks cost {c}.", behindGain: "Behind the fair share, though your picks gained {c}.", aheadGain: "Ahead of the fair share, and your picks added {c}.", behindCost: "Behind the fair share, and your picks cost {c}." }, startK: "Pick {n}: {c} against the best spot.",
    momT: { moveUp: "Turn {t}: your move paid off", moveDn: "Turn {t}: your move cost the most", diceUp: "Turn {t}: the dice went your way", diceDn: "Turn {t}: the dice went against you", two: "Turns {t} and {t2}: the two biggest swings" },
    momB: "Your move {mv} · dice {dc} · rest {rs}.", momTwo: "Turn {t} {d} · turn {t2} {d2}.",
    slideDn: "Turns {a}–{b}: it slipped away", slideUp: "Turns {a}–{b}: you pulled ahead", slideB: "From {x} to {y} win chance.", nested: "Inside it, turn {t}: {c}, a real error.",
    outT: "Outplayed by {w}", outB: "Accuracy {w} {wa}, you {a} (both with enough scored moves).",
    closeT: "A close finish", closeL: "You {p}, {w} {wp} of {tg} points.", closeW: "You {p}, the runner-up {sp} of {tg} points.",
    go: { luck: "Luck tab", err: "See turn {t} on the Moves board", errStep: "Step through turn {t}", start: "Start board · Start tab", moment: "Turn {t} on the board", momentStep: "Step through turn {t}", slide: "Turns {a}–{b} in the win chance chart", outplayed: "Move quality of all players", strategy: "Strategy tab", moves: "Moves tab" },
    fbTag: "Measured · nothing stood out", fbLuck: "Luck", fbStart: "After the set-up", fbErr: "Biggest error", fbNoise: "within noise", fbSmall: "below the bar", fbFair: "fair share {f}", fbWhy: "No error, start pick or swing passed its threshold. The headline above is what counted.", fbGo: "See turn {t}: the turn behind the verdict",
    pend: "Still measuring", vdWait: "The verdict follows when the win chance line is measured", pendMoves: "Moves: being checked", pendLuck: "Luck: being measured", pendDone: "Moves: checked", pendLuckDone: "Luck: measured", pendNote: "Only what passes its threshold appears here. The order is set once, when everything is measured.", measuring: "measuring…",
    nav: { overview: "Overview", moves: "Moves", luck: "Luck", strategy: "Strategy", start: "Start" },
    chat: "Ask about this game", foot: "Only what the measurements carry. No AI needed.", ai: "AI",
  },
  nl: {
    tab: "Kern", lead: "Wat er in dit spel toe deed, belangrijkste eerst", lead1: "Eén ding sprong eruit in dit spel",
    kind: { luck: "Geluk", wluck: "De stenen van de winnaar", err: "Duurste zet", start: "Start", moment: "Sleutelmoment", slideDn: "Waar het wegliep", slideUp: "Waar je uitliep", outplayed: "De winnaar", pattern: "Patroon", close: "Nipte finish" },
    luckUp: "Het geluk zat mee", luckDn: "Pech met de stenen", luckB: "Stenen, diefstallen, getrokken kaarten en zetvolgorde samen.", luckEv: "Grootste worp: beurt {t}, een {n}, {d}.", turnAll: "Beurt {t} in totaal: {d}.",
    wluckT: "{w} gooide goed", wluckB: "Geluk van {w} {wl}, jij {l}.", wluckB0: "Geluk van {w} {wl}.",
    errT: "Beurt {t}: de duurste zet", errB: "Jij deed: {p}. Beter: {b}.", errM: "{q}, marge {m}.", errN: "Echte fouten in dit spel: {n}.", lesson: "Neem mee:",
    start: { hard: VD_WORDS.nl.th.start.t, strong: VD_WORDS.nl.th.strong.t, behind: "Achter na de beginopstelling", ahead: "Voor na de beginopstelling", pick: "Keuze {n} kostte het meest" },
    startB: "{a} winkans na de beginopstelling (eerlijk deel {f}).", startP: "Vóór de eerste keuze: {p}.", split: { aheadCost: "Voor op het eerlijke deel, maar je keuzes kostten {c}.", behindGain: "Achter op het eerlijke deel, al wonnen je keuzes {c}.", aheadGain: "Voor op het eerlijke deel, en je keuzes wonnen {c}.", behindCost: "Achter op het eerlijke deel, en je keuzes kostten {c}." }, startK: "Keuze {n}: {c} t.o.v. de beste plek.",
    momT: { moveUp: "Beurt {t}: je zet betaalde zich uit", moveDn: "Beurt {t}: je zet kostte het meest", diceUp: "Beurt {t}: de stenen vielen goed", diceDn: "Beurt {t}: de stenen vielen slecht", two: "Beurten {t} en {t2}: de twee grootste wissels" },
    momB: "Je zet {mv} · stenen {dc} · rest {rs}.", momTwo: "Beurt {t} {d} · beurt {t2} {d2}.",
    slideDn: "Beurt {a}–{b}: het liep weg", slideUp: "Beurt {a}–{b}: je liep uit", slideB: "Van {x} naar {y} winkans.", nested: "Daarin beurt {t}: {c}, een echte fout.",
    outT: "Afgetroefd door {w}", outB: "Precisie {w} {wa}, jij {a} (beide met genoeg beoordeelde zetten).",
    closeT: "Een nipte finish", closeL: "Jij {p}, {w} {wp} van {tg} punten.", closeW: "Jij {p}, de nummer twee {sp} van {tg} punten.",
    go: { luck: "Tabblad Geluk", err: "Bekijk beurt {t} op het Zetten-bord", errStep: "Bekijk beurt {t} stap voor stap", start: "Startbord · tabblad Start", moment: "Beurt {t} op het bord", momentStep: "Bekijk beurt {t} stap voor stap", slide: "Beurt {a}–{b} in de winkansgrafiek", outplayed: "Zetkwaliteit van alle spelers", strategy: "Tabblad Strategie", moves: "Tabblad Zetten" },
    fbTag: "Gemeten · niets sprong eruit", fbLuck: "Geluk", fbStart: "Na de beginopstelling", fbErr: "Grootste fout", fbNoise: "binnen ruis", fbSmall: "onder de lat", fbFair: "eerlijk deel {f}", fbWhy: "Geen fout, startkeuze of wissel haalde de drempel. Wat telde staat in de kop hierboven.", fbGo: "Zie beurt {t}: de beurt achter het oordeel",
    pend: "Nog aan het meten", vdWait: "Het oordeel volgt als de winkanslijn gemeten is", pendMoves: "Zetten: worden beoordeeld", pendLuck: "Geluk: wordt gemeten", pendDone: "Zetten: beoordeeld", pendLuckDone: "Geluk: gemeten", pendNote: "Alleen wat de drempel haalt verschijnt hier. De volgorde wordt één keer gezet, als alles gemeten is.", measuring: "meten…",
    nav: { overview: "Overzicht", moves: "Zetten", luck: "Geluk", strategy: "Strategie", start: "Start" },
    chat: "Vraag iets over dit spel", foot: "Alleen wat de metingen dragen. Geen AI nodig.", ai: "AI",
  },
};
const W = () => HW[isNL() ? "nl" : "en"];

// ───────────────────────── availability, state ─────────────────────────
/** the Key points page is there for your own review of a finished game (never in a mid-game check, never on another player's review) */
export function homeAvail(g) {
  return tryv(() => !!g.winner && !g._rvMid && !!g._rv && !g.hotseat && g._rvPid === soloPid(g) && !!g.players[g._rvPid]?.isHuman, false);
}
/** everything the items read is measured: your review complete, the luck run settled, the winner's review settled */
export function homeFinal(g, m) {
  return tryv(() => {
    const pid = m.pid; if (!g._rvReviewComplete(pid)) return false;
    const LK = g._lkState(); if (!(LK.na || LK.done || LK.stopped || LK.paused || (!LK.run && !g._lkWant?.()))) return false;
    const w = g.winner?.id; if (w != null && w !== pid) { const st = g._rvSeat(w)?.st; if (["run", "queued", "quick", "prov"].includes(st)) return false; }
    return true;
  }, false);
}
/** the luck run is settled (the pending card's status) */
const luckSettled = (g) => tryv(() => { const LK = g._lkState(); return !!(LK.na || LK.done || LK.stopped || LK.paused || (!LK.run && !g._lkWant?.())); }, true);

/** The rules' input (src/review/home-items.js homeItems) from the model and its facts store. Also puts the slide's facts (hm.slide.*) into the store. */
export function homeInput(g, m, final = true) {
  const X = m.F, me = m.pid, vd = X.data.vd, w = g.winner?.id ?? null, tl = m.timeline;
  const pair = X.has("su.after") && X.has("su.fair") ? ["su.after", "su.fair"] : X.has("vd.after") && X.has("fair") ? ["vd.after", "fair"] : null;
  const others = g.players.map((p) => p.id).filter((q) => q !== me);
  const ev = X.data.head?.luck?.k === "own" ? X.data.head.luck.ev : null;
  const rounds = new Map(); [...(tl?.pins || []), ...(tl?.all || [])].forEach((p) => { if (p.round && !rounds.has(p.T)) rounds.set(p.T, p); });
  return {
    won: !!m.won, n: m.n, final,
    fair: pair ? X.v(pair[1]) : null, after: pair ? X.v(pair[0]) : null, prior: X.v("su.prior"), part: X.has("su.start") ? X.v("su.start") : null, pair,
    picks: (m.start?.picks || []).filter((p) => X.has(`pick${p.n}.cost`)).map((p) => ({ n: p.n, cost: -X.v(`pick${p.n}.cost`), i: p.i })),
    luck: X.has(`luck:${me}`) ? X.v(`luck:${me}`) : null,
    luckEv: ev && X.has("hl.ev.d") ? { T: ev.T, S: ev.S } : null,
    winner: w != null && w !== me ? { id: w, luck: X.v(`luck:${w}`), acc: X.v(`acc:${w}`), scored: X.v(`q.n:${w}`) } : null,
    acc: X.v(`acc:${me}`), scored: X.v(`q.n:${me}`),
    errs: (m.ds || []).filter((d) => X.data.kind?.[d.i] === "err" && X.has(`mv.${d.i}.cost`)).map((d) => ({ i: d.i, t: d.t, cost: -X.v(`mv.${d.i}.cost`), margin: X.v(`mv.${d.i}.margin`), clear: true })),
    rules: (m.lesson3 || []).map((r) => ({ phase: r.phase, cost: X.v(`rule.${r.phase}.cost`), ids: r.ids || r.chips.map((c) => c.i), text: r.text })),
    moments: [...rounds.values()].map((p) => ({ T: p.T, k: p.k, d: X.v(`${p.k}.d`), dice: X.v(`${p.k}.dice`), move: X.v(`${p.k}.move`) })),
    line: tl?.lines?.[me] ? tl.lines[me].map((q) => [q[0], r0(q[1] * 100)]) : null,
    vd: vd ? { kind: vd.kind, sec: (vd.sec || []).map((t) => ({ id: t.id, score: t.score })) } : null,
    pts: X.v(`pts:${me}`), winnerPts: w != null ? X.v(`pts:${w}`) : null, second: others.length ? Math.max(...others.map((q) => X.v(`pts:${q}`) ?? 0)) : null,
  };
}
/** the items of the page, in the locked order once final (g._hmLock: per review, seat and review object) */
export function homeState(g, m) {
  const final = homeFinal(g, m), I = homeInput(g, m, final), out = homeItems(I);
  if (final) {
    const rv = g._rv?.revs?.[m.pid], L = g._hmLock;
    if (!L || L.R !== g._rv || L.pid !== m.pid || L.rv !== rv) g._hmLock = { R: g._rv, pid: m.pid, rv, order: out.items.map((x) => x.id) };
    const ord = g._hmLock.order, at = (x) => { const k = ord.indexOf(x.id); return k < 0 ? 99 : k; };
    out.items = out.items.slice().sort((a, b) => at(a) - at(b));
  }
  return { I, ...out, final };
}

// ───────────────────────── the page ─────────────────────────
const GLY = {
  luck: '<rect x="5" y="5" width="14" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9.5" cy="9.5" r="1.5" fill="currentColor"/><circle cx="14.5" cy="14.5" r="1.5" fill="currentColor"/>',
  err: '<path d="M12 6.5v7M12 17.2v.1" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>',
  start: '<circle cx="12" cy="12" r="3.4" fill="currentColor"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  up: '<path d="M6 16l5-5 3 3 5-6M14 8h5v5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  dn: '<path d="M6 8l5 5 3-3 5 6M14 16h5v-5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  out: '<path d="M5 9h14M5 15h14M15 5L9 19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  pat: '<path d="M5 7h14M5 12h14M5 17h9" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>',
  close: '<path d="M7 20V4M7 5h10l-2.5 3.5L17 12H7" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
};
const ic = (k, tone) => `<span class="kp-ic t-${tone}" aria-hidden="true"><svg viewBox="0 0 24 24">${GLY[k]}</svg></span>`;

/** a recording renderer: every fact a card shows goes through it, so an AI line can be checked against the card's own facts */
function rec(X) {
  const used = new Set();
  return { used, n: (r, o) => { if (X.has(r)) used.add(X.keyOf(r)); return X.n(r, o); }, d: (r, o) => { if (X.has(r)) used.add(X.keyOf(r)); return X.d(r, o); } };
}
const nm = (g, m, q) => `<b class="kp-pl pc-${q}">${seatNm(m, q)}</b>`;

/** one item card: { id, html, used } */
function card(g, m, it, k, I) {
  const X = m.F, T = W(), R = rec(X), me = m.pid, F = (t, v) => f(t, v);
  let kind = T.kind[it.id] || "", title = "", val = "", body = [], lesson = "", go = null, tone = "mid", glyph = "pat";
  const ruleText = (phase) => { const r = (m.lesson3 || []).find((x) => x.phase === phase); return r ? esc(r.text) : ""; };
  const moveLine = (i) => { const d = m.ds.find((x) => x.i === i); if (!d) return ""; const lg = isNL() ? "nl" : "en", p = moveFull(d.x?.label || "", lg), b = moveFull(d.x?.best?.label || "", lg); return p && b ? F(T.errB, { p: esc(p), b: esc(b) }) : ""; };
  const errBody = (e, nested = false) => {
    const out = [];
    if (nested) out.push(F(T.nested, { t: e.T, c: R.d(`mv.${e.i}.cost`) }));
    const ml = moveLine(e.i); if (ml) out.push(ml);
    const d = m.ds.find((x) => x.i === e.i), q = d ? qualityOf(d) : null;
    if (!nested && q && X.has(`mv.${e.i}.margin`)) out.push(F(T.errM, { q: esc(qLabel(q)), m: R.n(`mv.${e.i}.margin`) }));
    if (!nested && e.n > 1 && X.has("errors")) out.push(F(T.errN, { n: R.n("errors") }));
    return out;
  };
  const momLine = (mo) => { const k0 = `rnd.${mo.T}`; return X.has(`${k0}.d`) ? F(T.turnAll, { t: mo.T, d: R.d(`${k0}.d`) }) : ""; };
  switch (it.id) {
    case "luck": {
      tone = it.up ? "good" : "bad"; glyph = "luck"; title = it.up ? T.luckUp : T.luckDn; val = R.d(`luck:${me}`); body.push(T.luckB);
      if (it.ev && X.has("hl.ev.n")) body.push(F(T.luckEv, { t: it.ev.T, n: R.n("hl.ev.n"), d: R.d("hl.ev.d") }));
      if (it.moment) body.push(momLine(it.moment));
      go = { luck: 1 }; break;
    }
    case "wluck": {
      tone = "mid"; glyph = "luck"; const w = it.w; title = F(T.wluckT, { w: seatNm(m, w) }); val = R.d(`luck:${w}`);
      body.push(X.has(`luck:${me}`) ? F(T.wluckB, { w: seatNm(m, w), wl: R.d(`luck:${w}`), l: R.d(`luck:${me}`) }) : F(T.wluckB0, { w: seatNm(m, w), wl: R.d(`luck:${w}`) }));
      go = { luck: 1 }; break;
    }
    case "err": {
      tone = "bad"; glyph = "err"; title = F(T.errT, { t: it.T }); val = R.d(`mv.${it.i}.cost`); body.push(...errBody(it));
      if (it.moment) body.push(momLine(it.moment));
      if (it.lesson) lesson = ruleText(it.lesson);
      go = { err: it.i, t: it.T }; break;
    }
    case "start": {
      const [a, fr] = I.pair || ["vd.after", "fair"];
      tone = it.tone === "strong" || it.tone === "ahead" ? "good" : it.tone === "pick" ? "mid" : "bad"; glyph = "start";
      title = F(T.start[it.tone], { n: it.pick }); val = it.tone === "pick" ? R.d(`pick${it.pick}.cost`) : R.n(a);
      body.push(F(T.startB, { a: R.n(a), f: R.n(fr) }));
      if (X.has("su.prior")) body.push(F(T.startP, { p: R.n("su.prior") }));
      { const sp = X.has("su.start") ? startSplit(X.v(a) - X.v(fr), X.v("su.start")) : null; if (sp) body.push(F(T.split[sp], { c: R.d("su.start") })); } // the outcome and the picks' effect, both named (by their signs)
      if (it.pick != null) body.push(F(T.startK, { n: it.pick, c: R.d(`pick${it.pick}.cost`) }));
      go = { start: 1 }; break;
    }
    case "moment": {
      tone = it.up ? "good" : "bad"; glyph = it.up ? "up" : "dn"; const k0 = `rnd.${it.T}`;
      val = R.d(`${k0}.d`);
      if (it.two) { const t2 = it.turns.find((t) => t !== it.T); title = F(T.momT.two, { t: it.turns[0], t2: it.turns[1] }); body.push(F(T.momTwo, { t: it.T, d: R.d(`${k0}.d`), t2, d2: R.d(`rnd.${t2}.d`) })); }
      else title = F(T.momT[`${it.own}${it.up ? "Up" : "Dn"}`], { t: it.T });
      body.push(F(T.momB, { mv: R.d(`${k0}.move`), dc: R.d(`${k0}.dice`), rs: R.d(`${k0}.rest`) }));
      go = { moment: it.T }; break;
    }
    case "slide": {
      tone = it.up ? "good" : "bad"; glyph = it.up ? "up" : "dn"; kind = it.up ? T.kind.slideUp : T.kind.slideDn;
      title = F(it.up ? T.slideUp : T.slideDn, { a: it.a, b: it.b }); val = R.d("hm.slide.d");
      body.push(F(T.slideB, { x: R.n("hm.slide.from"), y: R.n("hm.slide.to") }));
      if (it.nested) { body.push(...errBody(it.nested, true)); if (it.nested.moment) body.push(momLine(it.nested.moment)); }
      // the lesson: a phase rule (>= HM.err) that one of the window's moves broke
      { const ids = new Set(m.ds.filter((d) => d.t >= it.a - 1 && d.t <= it.b).map((d) => d.i)); const r = (I.rules || []).find((x) => fin(x.cost) && Math.abs(x.cost) >= HM.err && x.ids.some((i) => ids.has(i))); if (r) lesson = ruleText(r.phase); }
      go = { slide: [it.a, it.b] }; break;
    }
    case "outplayed": {
      tone = "mid"; glyph = "out"; const w = it.w; title = F(T.outT, { w: seatNm(m, w) }); val = `${R.n(`acc:${w}`)}<small> · </small>${R.n(`acc:${me}`)}`;
      body.push(F(T.outB, { w: seatNm(m, w), wa: R.n(`acc:${w}`), a: R.n(`acc:${me}`) }));
      go = { outplayed: 1 }; break;
    }
    case "pattern": {
      const th = vdTheme(m, it.theme); if (!th) return null;
      tone = th.tone; glyph = "pat"; title = th.title; body.push(th.line);
      (X.data.vd?.refs?.[it.theme] ? Object.values(X.data.vd.refs[it.theme]) : []).forEach((r) => r && X.has(r) && R.used.add(X.keyOf(r)));
      if (X.has(`vd.${it.theme}.cost`)) val = R.d(`vd.${it.theme}.cost`);
      go = ["city", "settle", "card", "spend", "road"].includes(it.theme) ? { tab: "moves" } : { tab: "strategy" }; break;
    }
    case "close": {
      tone = "mid"; glyph = "close"; title = T.closeT; val = R.n(`pts:${me}`);
      const w = g.winner?.id, sec = g.players.map((p) => p.id).filter((q) => q !== me).sort((a, b) => (X.v(`pts:${b}`) ?? 0) - (X.v(`pts:${a}`) ?? 0))[0];
      body.push(m.won ? F(T.closeW, { p: R.n(`pts:${me}`), sp: R.n(`pts:${sec}`), tg: R.n("target:-") }) : F(T.closeL, { p: R.n(`pts:${me}`), w: seatNm(m, w), wp: R.n(`pts:${w}`), tg: R.n("target:-") }));
      go = { tab: "strategy" }; break;
    }
    default: return null;
  }
  const link = goText(g, m, go, T);
  const ai = g._hmAiLines?.get(it.id) || "";
  const html = `<section class="rv-card px-card kp-c t-${tone}" data-hm="${it.id}" data-i18n-skip><div class="kp-kp">${ic(glyph, tone)}<div class="kp-hd"><small class="kp-k">${k != null ? `<i class="rk">${k}</i> · ` : ""}${esc(kind)}</small><b class="kp-ti">${title}</b></div>${val ? `<span class="kp-v">${val}</span>` : ""}</div>${body.filter(Boolean).map((x) => `<p class="kp-b">${x}</p>`).join("")}${lesson ? `<p class="kp-ls"><b>${esc(T.lesson)}</b> ${lesson}</p>` : ""}${ai}${link ? `<button type="button" class="px-link kp-go" data-hmgo='${esc(JSON.stringify(go))}'><span>${link}</span>${IC.chev}</button>` : ""}</section>`;
  return { id: it.id, html, used: R.used };
}
/** does the error's decision have a mark on the Moves board */
const hasMark = (m, i) => tryv(() => movesMarks(m).marks.some((d) => d.i === i), false);
const pinned = (m, T) => (m.timeline?.pins || []).some((p) => p.T === T);
function goText(g, m, go, T) {
  if (!go) return "";
  if (go.luck) return esc(T.go.luck);
  if (go.err != null) return f(esc(hasMark(m, go.err) ? T.go.err : T.go.errStep), { t: go.t });
  if (go.start) return esc(T.go.start);
  if (go.moment != null) return f(esc(pinned(m, go.moment) ? T.go.moment : T.go.momentStep), { t: go.moment });
  if (go.slide) return f(esc(T.go.slide), { a: go.slide[0], b: go.slide[1] });
  if (go.outplayed) return esc(T.go.outplayed);
  if (go.tab === "strategy") return esc(T.go.strategy);
  if (go.tab === "moves") return esc(T.go.moves);
  if (go.step != null) return f(esc(T.fbGo), { t: go.t });
  if (go.stop != null) return f(esc(T.fbGo), { t: go.stop });
  return "";
}

/** the headline card: the result (score never wraps), Accuracy, the why-verdict (headline and its line; the other themes are items below) */
function headCard(g, m, final, lead) {
  const X = m.F, pid = m.pid, nl = isNL(), accRef = `acc:${pid}`;
  const ring = !isThin(m) && X.has(accRef) ? `<div class="px-cn mk-ringc"><div class="mk-ring" style="--p:${Math.max(0, Math.min(100, X.v(accRef)))}" role="img" aria-label="${nl ? "Precisie" : "Accuracy"} ${X.t(accRef)}"><div><b>${X.n(accRef)}</b><small data-i18n-skip>${nl ? "Precisie" : "Accuracy"}</small></div></div></div>` : "";
  const vd = vdBlock(m, { sec: false, cls: "kp-vd" }) || `<p class="kp-vdw" role="status" data-i18n-skip><i class="kp-sk" aria-hidden="true"></i><span>${esc(W().vdWait)}</span></p>`; // (no verdict yet: the line is still measured; the place is kept)
  return `<section class="rv-card px-card px-verdict kp-head" data-hmhead><div class="mk-v"><div><div class="px-vh kp-res"><b>${resultLine(g, m)}</b></div>${estChip(g, m)}</div>${ring}</div>${vd}${standings(g, m)}${lead ? `<p class="kp-lead" data-i18n-skip>${esc(lead)}</p>` : ""}</section>`;
}
/** a result line before the model exists (no review results yet): who won and the score, from the table's facts */
function headEarly(g) {
  const tab = tableOf(g), X = tableStore(g, tab), w = g.winner?.id; if (w == null) return "";
  const me = tab.me, sec = tab.order.find((q) => q !== w), right = w === me ? sec : me;
  const who = w === me ? (isNL() ? "Jij" : "You") : esc(g.players[w].name);
  return `<section class="rv-card px-card px-verdict kp-head" data-hmhead><div class="px-vh kp-res"><b><span data-i18n-skip>${who} ${isNL() ? (w === me ? "won" : "won") : "won"}</span> ${X.ph("{n}–{n2}", { n: [`pts:${w}`], n2: [`pts:${right}`] })}</b></div></section>`;
}
/** nothing passed: ONE card with luck, start vs fair share and the biggest error, each within noise, and the turn behind the verdict */
function fallbackCard(g, m, I) {
  const X = m.F, T = W(), me = m.pid, rows = [], R = rec(X);
  const row = (lab, v, note) => `<div class="kp-fr"><span>${esc(lab)}</span><b>${v}${note ? ` <small>(${note})</small>` : ""}</b></div>`;
  // (luck or a start under 2 x the noise line reads "within noise"; above it, but under its rule's bar, "below the bar")
  const nz = (v, k = 1) => esc(Math.abs(v) <= 2 * LINE * k ? T.fbNoise : T.fbSmall);
  if (X.has(`luck:${me}`)) rows.push(row(T.fbLuck, R.d(`luck:${me}`), nz(X.v(`luck:${me}`))));
  if (I.pair) rows.push(row(T.fbStart, R.n(I.pair[0]), `${f(esc(T.fbFair), { f: R.n(I.pair[1]) })} · ${nz(X.v(I.pair[0]) - X.v(I.pair[1]))}`));
  const miss = X.data.wf?.miss || null;
  if (miss && X.has(`mv.${miss.i}.cost`)) rows.push(row(T.fbErr, R.d(`mv.${miss.i}.cost`), `${X.has(`mv.${miss.i}.margin`) ? `${R.n(`mv.${miss.i}.margin`)} · ` : ""}${Math.abs(X.v(`mv.${miss.i}.cost`)) <= (X.has(`mv.${miss.i}.margin`) ? Math.abs(X.v(`mv.${miss.i}.margin`)) : LINE) ? esc(T.fbNoise) : esc(T.fbSmall)}`));
  // the turn behind the verdict: the verdict's own turn (a costly turn, a luck event), else the costliest move
  const vd = X.data.vd, vt = vd?.refs?.turn?.t && X.has(vd.refs.turn.t) ? X.v(vd.refs.turn.t) : vd?.refs?.event?.t && X.has(vd.refs.event.t) ? X.v(vd.refs.event.t) : null;
  let go = null;
  if (vt != null) { const d = (m.ds || []).filter((x) => x.t === vt && x.k !== "setup").sort((a, b) => b.gp - a.gp)[0]; go = d ? { step: d.i, t: vt } : pinned(m, vt) ? { stop: vt } : null; }
  if (!go && miss) go = { step: miss.i, t: miss.t };
  const link = go ? `<button type="button" class="px-link kp-go" data-hmgo='${esc(JSON.stringify(go))}'><span>${f(esc(T.fbGo), { t: go.t ?? go.stop })}</span>${IC.chev}</button>` : "";
  return `<section class="rv-card px-card kp-c kp-fb" data-hm="fallback" data-i18n-skip><span class="kp-tag">${esc(T.fbTag)}</span>${rows.join("")}<p class="kp-b">${esc(T.fbWhy)}</p>${link}</section>`;
}
function pendCard(g, m) {
  const T = W(), mv = tryv(() => g._rvReviewComplete(m.pid), false), lk = luckSettled(g);
  return `<section class="kp-pend" role="status" aria-busy="true" data-hmpend data-i18n-skip><b>${esc(T.pend)}</b><p>${esc(mv ? T.pendDone : T.pendMoves)} · ${esc(lk ? T.pendLuckDone : T.pendLuck)}</p><p class="kp-pn">${esc(T.pendNote)}</p><i class="kp-sk"></i><i class="kp-sk s"></i></section>`;
}
function navRow() {
  const T = W(), N = T.nav;
  return `<nav class="kp-nav" data-i18n-skip>${["overview", "moves", "luck", "strategy", "start"].map((k) => `<button type="button" class="kp-nb" data-hmtab="${k}"><span>${esc(N[k])}</span>${IC.chev}</button>`).join("")}</nav>`;
}
function chatBox(g) {
  if (!tryv(() => g._aiAvail?.(), false)) return "";
  const T = W(), open = !!g._hmChat;
  let inner = "";
  if (open) { tryv(() => g._hmChatInit?.()); inner = `<div class="kp-chb"><div class="ai" data-aibody>${tryv(() => g._aiBodyHtml(), "")}</div><div data-aiask>${tryv(() => g._aiAskHtml(), "")}</div></div>`; }
  return `<section class="rv-card px-card kp-chat${open ? " open" : ""}" data-hmchat><button type="button" class="kp-cht" data-hmchattog aria-expanded="${open}"><i class="px-aim">AI</i><span data-i18n-skip>${esc(T.chat)}</span><svg class="px-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>${inner}</section>`;
}

/** the AI lines of the items: a validated AI theme (src/review-vd-ai.js) is drawn under the FIRST item (by rank) whose own facts include every fact it cites; at most one per item, never an item of its own */
function aiLines(g, m, cards) {
  const out = new Map(), th = tryv(() => g._vdAiThemes?.(m), []) || []; if (!th.length) return out;
  th.forEach((t) => {
    const keys = (t.refs || []).map((r) => m.F.keyOf(r)); if (!keys.length) return;
    const c = cards.find((x) => !out.has(x.id) && keys.every((k) => x.used.has(k))); if (!c) return;
    out.set(c.id, `<p class="kp-ai" data-hmai="${esc(t.about)}"><i class="px-aim">${esc(W().ai)}</i><span><b>${aiPartsHtml(t.title, m.F, true)}</b>${t.line.length ? ` · ${aiPartsHtml(t.line, m.F)}` : ""}</span></p>`);
  });
  return out;
}

/** the tab: { html, bind } */
export function homeTab(g) {
  const pid = g._rvPid, r = ready(g, pid);
  if (!r.m) return { html: `${headEarly(g)}${progressCard(g, pid)}${navRow()}`, bind: (el) => bindHome(g, el, null) };
  const m = r.m, X = m.F, S = homeState(g, m);
  // the slide's own facts (the line's change over the window, from and to): the card shows them, so they are facts of the store
  const sl = S.items.find((x) => x.id === "slide"); if (sl) { X.put("hm.slide.d", pid, "wcDelta", sl.d, "fact.hmSlide", "win chance"); X.put("hm.slide.from", pid, "wc", sl.from, "fact.hmSlide", "win chance"); X.put("hm.slide.to", pid, "wc", sl.to, "fact.hmSlide", "win chance"); }
  g._hmAiLines = null;
  let cards = S.items.map((it, k) => card(g, m, it, S.items.length > 1 ? k + 1 : null, S.I)).filter(Boolean);
  if (!S.pending) { const ai = aiLines(g, m, cards); if (ai.size) { g._hmAiLines = ai; cards = S.items.map((it, k) => card(g, m, it, S.items.length > 1 ? k + 1 : null, S.I)).filter(Boolean); } g._hmAiLines = null; }
  const T = W(), lead = S.pending ? "" : cards.length > 1 ? T.lead : cards.length === 1 ? T.lead1 : "";
  const body = S.pending ? `${cards.map((c) => c.html).join("")}${pendCard(g, m)}` : cards.length ? cards.map((c) => c.html).join("") : fallbackCard(g, m, S.I);
  g._hmLast = { pid, ids: S.items.map((x) => x.id), pending: S.pending, fallback: !S.pending && !cards.length, all: S.all.map((x) => x.id) };
  const html = `<div class="kp" data-kp-page data-hmn="${S.pending ? "pending" : cards.length}">${headCard(g, m, S.final, lead)}${body}${navRow()}${chatBox(g)}<p class="kp-foot" data-i18n-skip>${esc(T.foot)}</p></div>`;
  return { html, bind: (el) => bindHome(g, el, m) };
}

// ───────────────────────── taps ─────────────────────────
function flash(el) { if (!el) return; el.scrollIntoView?.({ block: "center" }); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
const after = (g, sel) => setTimeout(() => flash(g._rvEl?.querySelector(sel)), 60);
export function homeGo(g, go) {
  if (!go) return;
  const tab = (t) => { g._rvStep = null; g._rvTab = t; g._rvDrawReview(); };
  if (go.luck) return tab("luck");
  if (go.err != null) { const m = ready(g, g._rvPid).m; if (m && hasMark(m, go.err)) { g._mbSel = { pid: g._rvPid, i: go.err }; tab("moves"); after(g, `[data-mbcard] [data-mbk="${go.err}"]`); return; } g._rvQ = "imp"; return g._rvEnterStep?.(go.err); }
  if (go.start) { tab("start"); return after(g, "[data-sbcard]"); }
  if (go.moment != null) { const m = ready(g, g._rvPid).m; if (m && pinned(m, go.moment)) return g._pxBoard?.(go.moment); return g._rcGoTurn?.(go.moment, null, false); }
  if (go.slide) { tab("overview"); return after(g, ".px-time"); }
  if (go.outplayed) { tab("overview"); return after(g, ".px-qt"); }
  if (go.step != null) { g._rvQ = "imp"; return g._rvEnterStep?.(go.step); }
  if (go.stop != null) return g._pxBoard?.(go.stop);
  if (go.tab) return tab(go.tab);
}
function bindHome(g, el, m) {
  fitPhaseCaps(el);
  el.querySelectorAll("[data-hmgo]").forEach((b) => b.addEventListener("click", () => { let go = null; try { go = JSON.parse(b.dataset.hmgo); } catch (_) { go = null; } homeGo(g, go); }));
  el.querySelectorAll("[data-hmtab]").forEach((b) => b.addEventListener("click", () => { g._rvStep = null; g._rvTab = b.dataset.hmtab; g._rvDrawReview(); }));
  el.querySelectorAll("[data-hmchattog]").forEach((b) => b.addEventListener("click", () => { g._hmChat = !g._hmChat; g._rvDrawReview(); if (g._hmChat) setTimeout(() => g._rvEl?.querySelector("[data-hmchat]")?.scrollIntoView?.({ block: "start", behavior: "smooth" }), 40); }));
  if (g._hmChat && el.querySelector("[data-hmchat] [data-aibody]")) tryv(() => g._aiBind(el));
  if (m?.you) setTimeout(() => g._vdAiKick?.(), 0); // the AI themes: asked in the background; a validated one may add a line to an item
}
