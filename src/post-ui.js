// v1.99 Post-game UI, part 1: shared pieces, the end screen's scorecard, the Overview tab, the Numbers and (i) sheets, and the install that swaps
// the v1.98 review screens for the v1.99 ones. Moves / Strategy / Luck / player page: src/post-tabs.js. Terugblik door, Bots, Bekijk bord: src/post-hist.js.
// Every number comes from src/post-model.js (ONE model per review and player, cached); every text is English here and Dutch through the
// localizer (src/i18n-nl-199p.js). Blocks whose data is missing (old saved reviews, Rush, Seafarers, 5-6 players) are simply not drawn.
import { esc, IC } from "./review-ui.js";
import { oicon, cicon } from "./ui-icons.js";
import { CLASSES } from "./sim/index.js";
import { moveFull, whyLine, whyChips } from "./post-text.js";
import { isNL } from "./i18n.js";
import { QGLYPH, qiIcon } from "./quality-icons.js";
import * as MGR from "./themes/manager.js"; // namespace: charOf may be missing in a stale cached manager.js
import { tr as atr } from "./review/analysis-text.js";
import { seOf } from "./sim/index.js";
import { decisionMap } from "./post-map.js";
import { QUALITY, qualityOf, starOf } from "./review/coach-rules.js";
import { stdGeo } from "./lessons-geo.js";
import { RES_COLOR } from "./resources.js";
import { modelOf, tableOf, hideCache, soloPid, SRC_PARTS, FAMILIES, FAMILY, kindOf, bestKindOf, buildKindAt, PHASES, boardFor } from "./post-model.js";
import { tableStore, numRef } from "./post-facts.js";
import { VD_WORDS, vdHead, vdParts, themeTitle, themeTone, MOVE_THEMES } from "./review/verdict.js";
import { START_TONE, startToneOf } from "./review/home-items.js";

// ── tiny helpers ──
/** Too few scored decisions for a verdict (below 5): no accuracy, no error verdict and never praise; the Overview shows the start picks and the Strategy numbers instead. */
export const THIN = 5;
export const isThin = (m) => (m?.F?.v("scored") ?? 99) < THIN;
/** v2.0.35 another player's Accuracy from fewer than FEW scored moves is a rough number: "~37" with a note, never shown as solid. A player far behind (win chance near 0)
 *  has few real choices: every option is within 2% win chance of the played one (score.js TRIVIAL), so most of their decisions are not scored at all. */
export const FEW = 8;
export const fewOf = (X, id) => X.has(`q.n:${id}`) && X.v(`q.n:${id}`) < FEW;
/** Other modules (post-tabs) hang the Strategy cards for a thin Overview here; no import cycle. */
export const hooks = {};
export const f = (tpl, v = {}) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m));
export const CLS_NAME = { best: "Good", great: "Great", good: "Good", lean: "Good", close: "Good", could: "Weaker", mistake: "Mistake", blunder: "Blunder", missed: "Missed chance", triv: "No real choice" };
/** the word of a move row: its v1.99 KIND (the same kind the tiles count, coach-rules kindOfDecision), in the w42 classes: a strong move or a close call reads "Good" ("Good ★" when it
 *  was clearly the best), every other weaker non-error move "Weaker", a real error keeps its class word (Mistake / Blunder / Missed chance; a clear "could" reads "Real error"). Never a green word next to a cost. */
/** Weaker by the class of its icon (qualityOf): a close call whose raw gap Accuracy counts as weaker never reads "Good" next to a Weaker icon */
const rowWeak = (X, d) => d.k !== "setup" && X.data.kind?.[d.i] !== "err" && qualityOf(d) === "weak";
export const rowWord = (X, d) => { if (rowWeak(X, d)) return CLS_NAME.could; const k = X.data.kind?.[d.i]; return k === "close" || (k === "strong" && d.cls !== "great") ? (starOf(d) ? "Good ★" : "Good") : k === "could" ? CLS_NAME.could : k === "err" && d.cls === "could" ? "Real error" : CLS_NAME[d.cls]; };
/** the css class of that word */
export const rowCls = (X, d) => { if (rowWeak(X, d)) return "could"; const k = X.data.kind?.[d.i]; return k === "close" || (k === "strong" && d.cls !== "great") ? "good" : k === "could" ? "could" : d.cls; };
export const FAM_NAME = { good: "Good moves", costly: "Weaker moves" };
export const PHASE_NAME = { opening: "Opening", mid: "Midgame", end: "End game" };
export const RES_KEY = ["wood", "brick", "sheep", "wheat", "ore"];
export const RES_NAME = { wood: "lumber", brick: "brick", sheep: "wool", wheat: "grain", ore: "ore" };
export const rname = (r) => RES_NAME[r] || r;
export const infoBtn = (what) => `<button type="button" class="px-i" data-pxinfo="${what}" aria-label="About this">${IC.info}</button>`;
/** a block whose body unfolds in place: header button + body */
export const fold = (key, head, body, { open = false, cls = "" } = {}) => `<div class="px-fold ${cls}${open ? " open" : ""}" data-pxf="${key}"><button type="button" class="px-fh" data-pxtog="${key}" aria-expanded="${open}">${head}<svg class="px-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="px-fb" ${open ? "" : "hidden"}>${body}</div></div>`;
const accWord = "Accuracy";

/** the page the screens render into must exist and its model be ready: { m } or { wait } (progress card) */
export function ready(g, pid) {
  try { hideCache(g._rv); const m = modelOf(g, pid); return m ? { m } : { wait: true }; } catch (e) { console.warn("post model", e); return { wait: true, err: e }; }
}

// ── the player's name in a sentence ──
export const who = (m) => (m.you ? "You" : esc(m.me.name));
/** a seat named in a sentence: "you" on your own page; on any other page the human is "the human player" (never "you": that page is somebody else's); bots by name. lgText: already in the app language (atr texts) */
const COLOUR = { en: ["Red", "Blaauw", "Geelen", "Groen", "Ivory", "Purple"], nl: ["Rood", "Blaauw", "Geelen", "Groen", "Ivoor", "Paars"] };
/** the human player on somebody else's page: their own display name, else their seat colour (Red / Rood). lgText false: English, for a template the localizer turns Dutch (the colours are in the Dutch table) */
export const humanNm = (name, seat, lgText = true) => (name && name !== "You" && name !== "Jij" ? esc(name) : COLOUR[lgText && isNL() ? "nl" : "en"][MGR.charOf?.(seat) ?? seat] || COLOUR.en[0]);
export const seatNm = (m, q, lgText = true) => { const s = m.tab?.seats?.[q]; if (q === m.pid && m.you) return lgText ? atr(isNL() ? "nl" : "en", "wf.you") : "you"; if (s?.you) return humanNm(s.name, q, lgText); return esc(s?.name || "?"); };
export const whose = (m) => (m.you ? "Your" : `${esc(m.me.name)}’s`);

// ───────────────────────── end screen: the scorecard ─────────────────────────
/** v2.0.32 the glyph of each points source (SRC_PARTS) in the result bars and their legend: the one flat icon set (src/ui-icons.js). */
const SRC_GLYPH = { settlements: "settlement", cities: "city", road: "road", army: "knight", cards: "devcard", islands: "island" };
export function scoreHtml(g) {
  const R = g._rv;
  if (!R?.recs?.length || g._rvMid || !g.players.some((p) => !p.isHuman)) return "";
  const tab = tableOf(g), st = g._st; // v2.0.32 a row opens that player's review tab straight away (no expand step)
  const maxV = Math.max(g.winPoints || 10, ...g.players.map((p) => p.victoryPoints));
  const used = st?.sources ? SRC_PARTS.filter(([k]) => st.sources.some((s) => s?.[k] > 0)) : [];
  const si = (q) => SRC_PARTS.findIndex(([k]) => k === q);
  const m = (() => { try { return ready(g, tab.me).m || null; } catch (_) { return null; } })();
  const X = m ? m.F : tableStore(g, tab);
  const rows = tab.order.map((id, k) => {
    const s = tab.seats[id], p = s.p, nm = s.you ? "You" : esc(s.name);
    const rough = !s.accDone || fewOf(X, id); // v2.0.35 still running, or from only a few scored moves: "~NN"
    const acc = s.acc != null ? `<span class="px-chip"><small>${accWord}</small><b${rough ? ' class="prov"' : ""}>${rough ? "~" : ""}${X.n(`acc:${id}`)}</b></span>`
      : s.accSt === "run" && s.running ? `<span class="px-chip wait"><small>${accWord}</small><b><i class="rv-ring" style="--p:${Math.round((100 * s.running.j) / Math.max(1, s.running.n))}%" aria-hidden="true"></i>${X.ph("{j}/{n}", { j: [`runJ:${id}`], n: [`runN:${id}`] })}</b></span>`
      : `<span class="px-chip wait"><small>${accWord}</small><b>–</b></span>`;
    const luck = s.luck != null ? `<span class="px-chip"><small>Luck</small>${X.d(`luck:${id}`)}</span>` : s.cards != null && tab.LK.na ? `<span class="px-chip"><small>Luck</small>${X.d(`cards:${id}`)}<em>cards</em></span>` : `<span class="px-chip wait"><small>Luck</small><b>–</b></span>`;
    // v2.0.32 the move classes of this seat (the Move quality table's rows and icons, the same q.<row>:<seat> facts), once its review is final
    const qs = s.accDone && X.has(`q.n:${id}`) ? QUALITY.filter((k) => X.v(`q.${k}:${id}`) > 0) : [];
    const ql = qs.length ? `<span class="px-ql" data-i18n-skip>${qs.map((k) => `<span class="q" title="${esc(qLabel(k))}">${qiIcon(k, 20)}<b>${X.n(`q.${k}:${id}`)}</b></span>`).join("")}</span>` : "";
    const sc = s.src, bar = sc ? `<div class="px-src" role="img" aria-label="${esc(nm)}: ${used.filter(([q]) => sc[q] > 0).map(([q, l]) => `${l} ${sc[q]}`).join(", ")}"><div class="trk" style="--w:${Math.max(8, Math.min(100, Math.round((s.pts / maxV) * 100)))}">${used.map(([q, l]) => (sc[q] > 0 ? `<i class="s${si(q)}" style="flex:${sc[q]} 1 0" title="${l}: ${sc[q]}">${cicon(SRC_GLYPH[q])}<b>${X.n(`src.${q}:${id}`)}</b></i>` : "")).join("")}</div></div>` : "";
    return `<div class="px-row pc-${id}${s.won ? " win" : ""}${s.you ? " me" : ""}" data-pid="${id}"><button type="button" class="px-rh" data-rvtab="${id}" aria-label="${f(`${s.you ? "Open your review, {n} points" : "Open review for {x}, {n} points"}${qs.length ? " · {y}" : ""}`, { x: esc(s.name), n: s.pts, y: qs.map((k) => `${esc(qLabel(k))} ${X.v(`q.${k}:${id}`)}`).join(", ") })}">
      <span class="rk">${X.has(`place:${id}`) ? X.n(`place:${id}`) : k + 1}</span>${g._av(p, "rt-av")}<span class="nm"><b>${nm}</b>${X.v(`tie:${id}`) > 1 ? `<small class="px-tie"><span>tied</span> ${X.n(`place:${id}`, { ord: true })}</small>` : ""}${s.level ? `<small>${esc(s.level.label)}</small>` : ""}</span><span class="pts">${X.n(`pts:${id}`)}</span>${IC.chev}
      ${bar}<span class="px-chips">${acc}${luck}${ql}</span></button></div>`;
  }).join("");
  const leg = used.length ? `<div class="px-leg">${used.map(([q, l]) => `<span><i class="s${si(q)}">${cicon(SRC_GLYPH[q])}</i>${l}</span>`).join("")}</div>` : "";
  const prog = (() => { try { return g._rvTableProg(R, tab.LK) || ""; } catch (_) { return ""; } })();
  const vl = m ? verdictLine(g, { ...m, compact: true }) : ""; // w51 r5 the end screen uses the short form of a lost-by-a-move line
  return `<section class="rv-card rt rsc px-end" data-rvtable aria-label="Result"><div class="rv-gt"><b>Result</b><small>tap a player for the details</small></div>${vl ? `<p class="px-vl">${vl}</p>${estChip(g, m)}` : ""}${prog}<div class="px-rows">${rows}</div>${leg}</section>`;
}

/** "1 real error" / "3 real errors": the count is a fact; the word follows its value */
export const pl = (X, ref, one, many, o = {}) => X.ph(X.v(ref) === 1 ? one : many, { n: [ref] }, o);
export const nErr = (X, ref = "errors") => pl(X, ref, "{n} real error", "{n} real errors");
/** one moment's cause in plain words (already in the app language): "built a city", "good roll", "ended too early", "Groen’s roll" */
export function causeText(m, x) {
  const nl = isNL(), lg = nl ? "nl" : "en", nm = (q) => seatNm(m, q), kw = (k) => atr(lg, `kind.${k}`);
  if (x.k === "roll") return x.own ? atr(lg, x.good ? "mom.roll.good" : "mom.roll.bad") : atr(lg, "mom.roll.of", { x: nm(x.actor), n: m.F.n(`mom.${x.S}.roll`) });
  if (x.k === "by") return atr(lg, x.what === "turn" ? "mom.by.turn" : `mom.by.${x.what}`, { x: nm(x.actor) });
  if (x.k === "build") return atr(lg, `mom.${x.what}`);
  if (x.what === "end") return atr(lg, "mom.end");
  if (x.what === "instead") return atr(lg, "mom.instead", { a: kw(x.a), b: kw(x.b) });
  return atr(lg, `mom.${x.what}`);
}
/** what a missed move was, in words: "bank trade instead of development card" | "ended too early" | "weak settlement" (the decision d) */
export function missWhat(m, d) {
  const lg = isNL() ? "nl" : "en", pk = d.kind || kindOf(d.x?.label), bk = d.bestKind || bestKindOf(d.x?.best?.label), K = ["settlement", "city", "road", "bank", "card"], kw = (k) => atr(lg, `kind.${k}`);
  if (pk === "end") return { w: atr(lg, "mom.end") };
  if (pk === bk && K.includes(pk)) return { w: atr(lg, `mom.weak.${pk}`) };
  if (K.includes(pk) && K.includes(bk)) return { k1: kw(pk), k2: kw(bk) };
  return { w: atr(lg, "mom.weak") };
}
/** The headline, longest first: what the player controlled most (the start picks, the biggest miss, or the best move), then luck only when it is large and then whose rolls they were.
 *  Every number is a fact of the store; the same facts are in the waterfall and the key moments below. Shortened step by step until it fits two lines (HEAD_BUDGET characters at 360px). */
export const HEAD_BUDGET = 84;
export function headVariants(m) {
  const X = m.F, P = X.data.head, W = X.data.wf; if (!P || !W) return [];
  const nl = isNL(), lg = nl ? "nl" : "en", you = m.you, name = esc(m.me.name), S = you ? (nl ? "Je" : "You") : name, pos = atr(lg, you ? "hd.pos.you" : "hd.pos.3"), tg = (r) => X.n(r), yk = you ? "you" : "3";
  const seatName = (q) => seatNm(m, q);
  const o = P.own, won = P.won, T = (i) => m.ds.find((d) => d.i === i)?.t;
  const ownClause = (full) => {
    if (o.k === "start") return won ? atr(lg, you ? "hd.won.start" : "hd.won.start.3", { S, pos, d: tg("startCost") }) : full && o.pick ? atr(lg, o.single ? "hd.lost.start" : "hd.lost.start.p", { S, pos, n: o.pick, a: tg(`pick${o.pick}.win`), b: tg(`pick${o.pick}.best`), d: tg("startCost") }) : atr(lg, "hd.lost.start.t", { S, pos, d: tg("startCost") });
    if (o.k === "best") { const kind = o.kind || "move"; return atr(lg, "hd.won.best", { S, pos, k: atr(lg, `h.k.${kind}`), t: o.T, d: tg(`mom.${o.S}.move`) }); }
    if (o.k === "miss") { const d = m.ds.find((q) => q.i === o.i), w = missWhat(m, d), p = { S, pos, t: T(o.i), d: tg(`mv.${o.i}.cost`) };
      if (won) return atr(lg, "hd.won.miss", p);
      return full ? (w.w ? atr(lg, "hd.lost.miss.w", { ...p, w: w.w }) : atr(lg, "hd.lost.miss", { ...p, k1: w.k1, k2: w.k2 })) : atr(lg, "hd.lost.miss.t", p); }
    return atr(lg, won ? "hd.won.clean" : "hd.lost.clean", { S, d: X.n("movesTotal", { cls: "px-hchip" }) }); // w51 shorter, the total in a chip
  };
  const L = P.luck;
  const luckClause = (mode) => {
    if (!L || mode === 2) return "";
    if (L.k === "own" && L.ev) return atr(lg, "hd.lk.ev", { y: seatName(L.ev.actor), n: tg("hl.ev.n"), t: L.ev.T, d: tg("hl.ev.d") });
    if (L.k === "own" && mode === 1) return atr(lg, `hd.lk.own.short.${L.good ? "good" : "bad"}`, { d: tg("luck") }); // (the fallback when the full words do not fit two lines)
    if (L.k === "own") return atr(lg, `hd.lk.own.${L.good ? "good" : "bad"}.${yk}`, { d: tg("luck"), x: name });
    const y = seatName(L.actor), two = L.Ts.length > 1, g = won ? "good" : "bad";
    if (mode === 1) return atr(lg, `hd.lk.${g}.short`, { y, d: tg("hl.rolls") });
    return atr(lg, `hd.lk.${g}${two ? "" : "1"}.${yk}`, { y, t: L.Ts[0], t2: L.Ts[1], d: tg("hl.rolls"), x: name });
  };
  const join = (own, lk) => {
    if (!lk) return o.k === "clean" ? own : `${own}.`; // w51 r4: the clean line ends on its chip, no stray period after it
    if (won) return `${own}: ${lk}.`;
    if (L?.k === "own" && L.good) { const ev = L.ev && lk === luckClause(0), yy = L.ev && L.ev.actor === m.pid && you ? "" : seatName(L?.ev?.actor); return `${own}, ${atr(lg, "hd.despite")} ${ev ? atr(lg, yy ? "hd.lk.ev.g" : "hd.lk.ev.g.you", { y: yy, n: tg("hl.ev.n"), t: L.ev.T, d: tg("hl.ev.d") }) : lk}.`; }
    return o.k === "clean" ? `${own}: ${lk}.` : `${own} ${atr(lg, "and")} ${lk}.`;
  };
  // w51 r5 the end screen's short form: "Lost on turn 3: card instead of road · −4%" (no luck clause, ends on its chip)
  if (m.compact && !won && o.k === "miss") { const d = m.ds.find((q) => q.i === o.i), w = missWhat(m, d), sk = (k) => (k === atr(lg, "kind.card") ? atr(lg, "kind.card.s") : k), p = { S, t: T(o.i), d: tg(`mv.${o.i}.cost`) };
    return [w.w ? atr(lg, `hd.lost.miss.sw.${yk}`, { ...p, w: w.w }) : atr(lg, `hd.lost.miss.s.${yk}`, { ...p, k1: sk(w.k1), k2: sk(w.k2) })]; }
  const out = [join(ownClause(true), luckClause(0)), join(ownClause(true), luckClause(1)), join(ownClause(false), luckClause(0)), join(ownClause(false), luckClause(1)), join(ownClause(false), "")];
  if (!won && o.k === "clean" && !L) { const ot = X.v("others"); if (ot != null && ot <= -5) return [`${atr(lg, "hd.lost.others", { S, d: tg("others") })}.`, ...out.slice(0, 0)]; }
  return out.filter((t, i) => out.indexOf(t) === i);
}
export function verdictSpans(m, budget = HEAD_BUDGET) {
  const nl = isNL(), vs = headVariants(m), sp = (x) => `<span data-i18n-skip>${x}</span>`;
  if (!vs.length) return "";
  const len = (t) => t.replace(/<[^>]*>/g, "").length, room = budget - (m.you ? 0 : Math.max(0, String(m.me.name).length - 8)), pick = vs.find((t) => len(t) <= room - (/spread over many|verspreid over veel/.test(t) ? 1 : 0)) || vs[vs.length - 1]; // (the long luck words need room: they must still fit two lines)
  void nl; return `<span class="px-vsent">${sp(pick)}</span>`;
}
export function verdictLine(g, m, budget) { return verdictSpans(m, budget); }
/** finding 3: a verdict drawn from a review that is not complete is a quick estimate; the full review can still change which move is blamed (it wins). */
export const estChip = (g, m) => { try { return g._rvMid || g._rvReviewComplete(m.pid) ? "" : `<small class="px-est">quick estimate</small>`; } catch (_) { return ""; } };

// ───────────────────────── Overview ─────────────────────────
export function resultLine(g, m) {
  const X = m.F, r = X.data.res; if (!r) return `${who(m)}`;
  const A = `<span class="px-score">${X.ph("{n}–{n2}", { n: [r.left], n2: [r.right] })}</span>`; // v2.0.42 the score never breaks ("10–" / "5" at 360 px); the name and "won" still wrap
  // v2.0.36 on another player's page the line is about THAT player ("Geelen lost 10–4"), never "You won" (live v2.0.35: Blaauw's page read "You won 10–8")
  if (!m.you) return `<span data-i18n-skip>${esc(m.me?.name ?? r.winner)} ${r.won ? "won" : isNL() ? "verloor" : "lost"}</span> ${A}`;
  return `<span data-i18n-skip>${r.won ? (isNL() ? "Jij" : "You") : esc(r.winner)} won</span> ${A}`;
}
const lh = (n, title, right = "") => `<div class="px-lh">${n === "" ? "" : `<i class="px-nb">${n}</i>`}<b>${title}</b>${right ? `<span class="px-rt">${right}</span>` : ""}</div>`;
export const spotTiles = (board, node) => { try { if (!board || node == null) return ""; const geo = stdGeo(); return geo.nodes[node].hx.map((h) => board[h]).filter((b) => b && b.num).map((b) => `<i class="px-tile" style="background:${RES_COLOR[b.res] || "#999"}" title="${esc(rname(b.res))}">${b.num}</i>`).join(""); } catch (_) { return ""; } };

/** ONE sentence tying Accuracy, real errors and the moves cost together: "Accuracy 90, 0 real errors. Moves in total −14%: start −9% + moves −5%." (all numbers are facts of the waterfall below) */
export function connectLine(m) {
  const X = m.F, lg = isNL() ? "nl" : "en", pid = m.pid, c = X.v("errors"), x = esc(m.me.name);
  const acc = `<b>${atr(lg, "word.acc")} ${X.has(`acc:${pid}`) ? X.n(`acc:${pid}`) : "–"}</b>`;
  const errs = atr(lg, c === 0 ? "c.err0" : c === 1 ? "c.err1" : "c.errn", { n: X.n("errors") }), few = (X.v("scored") ?? 99) < 5;
  const P = { acc, errs, tot: X.n("movesTotal"), cap: X.has("capNote") ? X.n("capNote") : X.n("fair"), st: X.n("startCost"), mv: X.n("moveCost"), x };
  if (few) return `<p class="px-l" data-i18n-skip>${atr(lg, "c.few", { n: X.n("scored") })}</p>`;
  void P.tot; return `<p class="px-l" data-i18n-skip>${atr(lg, "c.a", P)}</p>`; // (no "moves in total" sum here: the per-move losses overlap, so their sum can pass what the win chance ever was; the Moves tab keeps its capped line)
}
/** the ± margin of a move (its own uncertainty) as a small muted tag, "" when the review has none */
export const pm = (X, i) => (X.has(`mv.${i}.margin`) ? `<small class="px-pm" title="margin">(${X.n(`mv.${i}.margin`)})</small>` : "");
// ── v2.1 the quality icons (round badge + glyph: the colour is never the only signal) and the per-player table ──
// w48 the quality glyphs and their round badge live in src/quality-icons.js (the Daily puzzle shows them too without loading the review)
export { QGLYPH, qiIcon };
/** the icon of a decision: its quality and its star */
export const qiOf = (d, s = 22) => qiIcon(qualityOf(d), s, starOf(d));
export const QLABEL = { great: ["Great", "Geweldig"], good: ["Good", "Goed"], weak: ["Weaker", "Zwakker"], mistake: ["Mistake", "Fout"], blunder: ["Blunder", "Blunder"], star: ["Good ★", "Goed ★"] };
export const QSTAR_LONG = ["clearly the best", "duidelijk de beste"];
export const qLabel = (k) => QLABEL[k]?.[isNL() ? 1 : 0] || k;
const CROWN = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 11.5L2 5l3.6 3L8 3.6 10.4 8 14 5l-.5 6.5z M3 13h10" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/></svg>`;
/** v2.0.43 the Start row's colour: the summed cost of the start picks (startCost, <= 0, whole %), grey / amber / red by START_TONE (src/review/home-items.js, the start item's rule too) */
export { START_TONE };
export const startTone = (v) => ({ bad: "dn", warn: "wn" })[startToneOf(v)] || "z";
/** a start cost chip (X.d with the START_TONE colour instead of up / down) */
export const startChip = (X, ref, cls = "") => X.d(ref).replace(/class="px-d (?:up|dn|z)"/, `class="px-d ${startTone(X.v(ref))}${cls ? ` ${cls}` : ""}"`);
/** the review of this seat is still running (its numbers can still move): your own while it is not complete; another seat while it is planned and not complete */
export const seatRunning = (g, id) => { try { return !g._rvReviewComplete(id); } catch (_) { return false; } };
/** the seats whose review is planned (the table keeps their column while it runs, so nothing jumps when the numbers arrive) */
const seatPlanned = (g, id) => { try { const st = g._rvSeat(id)?.st; return !!st && st !== "norec" && st !== "none"; } catch (_) { return false; } };
/** another seat's review is still on its way (queued, running, only the quick look): its column reads "…" */
const seatPending = (g, id) => { try { return ["run", "queued", "quick", "prov"].includes(g._rvSeat(id)?.st); } catch (_) { return false; } };
/** the luck run is settled (done, stopped, paused or not available) */
export const luckSettled = (g) => { try { const L = g._lkState(); return !!(L.na || L.done || L.stopped || L.paused || (!L.run && !g._lkWant?.())); } catch (_) { return true; } };
/** Move quality (v2.0.43 the Spel tab's table): one column per reviewed player (you first) with the points under the name, the five quality rows (Great .. Blunder),
 *  then Start (the summed cost of the start picks, startCost), Luck (luck), Accuracy and Moves scored. Every number is a fact (q.<row>:<seat>, startCost:<seat>, luck:<seat>,
 *  acc:<seat>, q.n:<seat>, q.all:<seat>, pts:<seat>). Five players fit at 360 px (a narrower label column, no sideways scroll).
 *  While your review runs: your own numbers are provisional (grey, dotted underline), the other columns read "…" until measured; the rows and columns stay the same, so
 *  nothing jumps when the final numbers arrive. Tapping a quality row filters the Moves list to that quality for you; Start and Luck open their tabs. */
export function qualityCard(g, m) {
  if (isThin(m) || !m.tab?.seats) return "";
  const X = m.F, nl = isNL(), run = m.you && seatRunning(g, m.pid);
  const seats = m.tab.seats.filter((s) => X.has(`q.n:${s.id}`) || X.has(`acc:${s.id}`) || (run && s.id !== m.pid && seatPlanned(g, s.id))).sort((a, b) => (b.id === m.pid) - (a.id === m.pid) || a.id - b.id);
  if (!seats.some((s) => s.id === m.pid) || !X.has(`q.n:${m.pid}`)) return "";
  const n = seats.length, p5 = n >= 5, you = (s) => s.id === m.pid;
  // a column's state: "prov" (your own, still running), "wait" (not measured yet: "…"), "" (final)
  const stOf = (s) => (you(s) ? (run ? "prov" : "") : run || seatPending(g, s.id) ? "wait" : "");
  const lkWait = !luckSettled(g);
  const nm = (s) => (you(s) ? (m.you ? (nl ? "Jij" : "You") : esc(s.name)) : esc(s.p.short || s.name));
  const head = seats.map((s) => `<th class="hd${you(s) ? " you" : ""} pc-${s.id}" scope="col">${g._av(s.p, "qt-av")}${s.won ? `<span class="wn" title="${nl ? "Winnaar" : "Winner"}">${CROWN}</span>` : ""}<span class="nm" data-i18n-skip>${nm(s)}</span>${X.has(`pts:${s.id}`) ? `<span class="gm-pt">${X.n(`pts:${s.id}`)}</span>` : ""}</th>`).join("");
  const yc = (s) => (you(s) ? `you pc-${s.id}` : "");
  const wait = (s, extra = "") => `<td class="${[yc(s), "gm-wait", extra].filter(Boolean).join(" ")}" data-st="${s.id}"><b aria-label="${nl ? "nog niet gemeten" : "not measured yet"}">…</b></td>`;
  const cell = (s, k) => { const st = stOf(s); if (st === "wait") return wait(s); const ref = `q.${k}:${s.id}`; if (!X.has(ref)) return `<td class="${yc(s)} z"><b>–</b></td>`; const v = X.v(ref); return `<td class="${yc(s)}${v === 0 ? " z" : ""}${(k === "mistake" || k === "blunder") && v ? " bad" : ""}${st === "prov" ? " gm-prov" : ""}">${v === 0 ? `<b aria-label="0">·</b>` : `<b>${X.n(ref)}</b>`}</td>`; };
  const mine = (k) => X.v(`q.${k}:${m.pid}`) || 0;
  const rows = QUALITY.map((k) => { const can = m.you && mine(k) > 0; return `<tr data-q="${k}"><th class="lab" scope="row">${can ? `<button type="button" class="qt-r" data-pxq="${k}" aria-label="${esc(qLabel(k))}: ${nl ? "toon mijn zetten" : "show my moves"}">` : `<span class="qt-r">`}${qiIcon(k, p5 ? 18 : 22)}<span data-i18n-skip>${qLabel(k)}</span>${can ? "</button>" : "</span>"}</th>${seats.map((s) => cell(s, k)).join("")}</tr>`; }).join("");
  const lab = (txt, tab, aria) => `<th class="lab" scope="row">${m.you ? `<button type="button" class="qt-r" data-pxtab="${tab}" aria-label="${esc(aria)}">` : `<span class="qt-r">`}<span data-i18n-skip>${txt}</span>${m.you ? `${IC.chev}</button>` : "</span>"}</th>`;
  // Start: the summed cost of the start picks (<= 0), the same picks as on the Start tab; coloured by START_TONE
  const anySt = seats.some((s) => X.has(`startCost:${s.id}`));
  const st = anySt ? `<tr class="st" data-qstart>${lab(nl ? "Startkeuze" : "Start choice", "start", nl ? "Startkeuze: open het tabblad Start" : "Start choice: open the Start tab")}${seats.map((s) => { const ref = `startCost:${s.id}`, c = stOf(s); if (c === "wait") return wait(s); return `<td class="${yc(s)}${X.has(ref) ? "" : " z"}" data-st="${s.id}">${X.has(ref) ? startChip(X, ref, c === "prov" ? "gm-prov" : "") : "<b>–</b>"}</td>`; }).join("")}</tr>` : "";
  // Luck: each player's own luck total (the Luck tab's number), once the luck run is done
  const anyLk = seats.some((s) => X.has(`luck:${s.id}`)) || lkWait;
  const lk = anyLk ? `<tr class="lk" data-qluck>${lab(nl ? "Geluk" : "Luck", "luck", nl ? "Geluk: open het tabblad Geluk" : "Luck: open the Luck tab")}${seats.map((s) => { const ref = `luck:${s.id}`; if (lkWait && !X.has(ref)) return wait(s); return `<td class="${yc(s)}${X.has(ref) ? "" : " z"}" data-lk="${s.id}">${X.has(ref) ? X.d(ref) : "<b>–</b>"}</td>`; }).join("")}</tr>` : "";
  // v2.0.43 an Accuracy from fewer than FEW scored moves shows "–" (too few to say; was a rough "~37"); a provisional one (your own review still running) reads "~37"; Moves scored shows how many of that player's decisions were scored ("4 / of 19")
  const few = (s) => fewOf(X, s.id), anyFew = seats.some((s) => few(s) && stOf(s) !== "wait");
  const acc = `<tr class="ac"><th class="lab" scope="row"><span data-i18n-skip>${nl ? "Precisie" : "Accuracy"}</span></th>${seats.map((s) => { const c = stOf(s); if (c === "wait") return wait(s); if (few(s)) { // v2.0.43 below FEW scored moves no bare number; w73 (user: "why no Accuracy for Groen?") a rough "~64" with the reason in the line under the table, "–" only when there is no number at all
      const ref = `acc:${s.id}`;
      return `<td class="${yc(s)} few${c === "prov" ? " gm-prov" : ""}">${X.has(ref) ? `<b class="prov" aria-label="${nl ? "ruwe schatting" : "rough estimate"}: ${X.v(ref)}">~${X.n(ref)}</b>` : `<b aria-label="${nl ? "te weinig beoordeelde zetten" : "too few moves scored"}">–</b>`}</td>`; }
    const rough = c === "prov"; return `<td class="${yc(s)}${c === "prov" ? " gm-prov" : ""}">${X.has(`acc:${s.id}`) ? `<b${rough ? ` class="prov" aria-label="${nl ? "ruwe schatting" : "rough estimate"}: ${X.v(`acc:${s.id}`)}"` : ""}>${rough ? "~" : ""}${X.n(`acc:${s.id}`)}</b>` : "<b>–</b>"}</td>`; }).join("")}</tr>`;
  const sc = `<tr class="mv"><th class="lab" scope="row"><span data-i18n-skip>${nl ? "Beoordeelde zetten" : "Moves scored"}</span></th>${seats.map((s) => { const c = stOf(s); if (c === "wait") return wait(s); return `<td class="${yc(s)}${few(s) ? " few" : ""}${c === "prov" ? " gm-prov" : ""}">${X.has(`q.n:${s.id}`) ? `${X.n(`q.n:${s.id}`)}${X.has(`q.all:${s.id}`) ? `<small data-i18n-skip>${nl ? "van" : "of"} ${X.n(`q.all:${s.id}`)}</small>` : ""}` : "–"}</td>`; }).join("")}</tr>`;
  const lw = p5 ? 78 : 104;
  const tb = `<table class="qt gm-qt${p5 ? " p5" : ""}" style="--lw:${lw}px"><colgroup><col style="width:${lw}px">${seats.map(() => "<col>").join("")}</colgroup><thead><tr><th class="lab"></th>${head}</tr></thead><tbody>${rows}</tbody><tfoot>${st}${lk}${acc}${sc}</tfoot></table>`;
  const reviewed = seats.some((s) => !you(s)) ? "" : `<p class="px-fn">Only your own moves were checked in this game.</p>`;
  // v2.0.35 the footnote says why a count is low (user: "Where are the moves?"): a decision with one option, or with every option within 2% win chance, is not scored; a player far behind has few real choices left
  const why = X.has("lim.triv:-") ? `<p class="px-fn"><span>${X.ph("Not scored: one option, or all within {n}.", { n: ["lim.triv:-"] })}</span></p>` : "";
  const legend = /gm-wait|gm-prov/.test(tb) ? `<p class="px-fn gm-key" data-i18n-skip><b class="gm-provs">12</b> ${nl ? "= voorlopig: kan nog verschuiven tot de review klaar is." : "= provisional: can still shift until the review is done."} <b>…</b> ${nl ? "= nog niet gemeten." : "= not measured yet."}</p>` : "";
  // w44 "Start choice": only the choice (the picks against the best free spot), never the seat; the Start tab's top card splits seat and choice
  const stNote = st ? `<p class="px-fn qt-st" data-i18n-skip><b>${nl ? "Startkeuze" : "Start choice"}</b>: ${nl ? "alleen de keuzes t.o.v. de beste vrije plek, opgeteld; niet de plek in de volgorde (zie Start)." : "only the picks vs the best free spot, added up; not the seat (see Start)."}</p>` : "";
  // w73 the class rows now count the start picks too (their own limits): one line says Accuracy does as well, so the numbers add up for a player (a bot's page: "the", third person)
  const accNote = `<p class="px-fn qt-acn" data-i18n-skip>${m.you ? (nl ? "Precisie telt ook je startkeuzes mee." : "Accuracy includes your start picks.") : nl ? "Precisie telt ook de startkeuzes mee." : "Accuracy includes the start picks."}</p>`;
  const lkNote = lk ? `<p class="px-fn qt-lk" data-i18n-skip><b>${nl ? "Geluk" : "Luck"}</b>: ${nl ? "stenen, diefstallen en getrokken kaarten samen (tabblad Geluk)." : "dice, steals and drawn cards together (the Luck tab)."}</p>` : "";
  const rough = anyFew ? `<p class="px-fn qt-few" data-i18n-skip><span>${seats.some((s) => few(s) && X.has(`acc:${s.id}`)) ? (nl ? "~ = ruwe precisie" : "~ = rough Accuracy") : (nl ? "– = geen precisie" : "– = no Accuracy")}: ${nl ? "weinig echte keuzes." : "few real choices."}</span></p>` : ""; // (before the other notes: it explains a number in the table)
  // one short line under the table; the rest behind its (i)
  const more = `<details class="su-inf qt-inf" data-inf="qt"${g._infOpen?.qt ? " open" : ""}><summary aria-label="${f("About the numbers")}">i</summary><div>${rough ? accNote : ""}${stNote}${lkNote}<p class="px-fn"><span>Trades are only counted, not judged.</span></p>${why}</div></details>`;
  const chip = run && X.has(`q.all:${m.pid}`) ? `<span class="gm-run" role="status"><i class="rv-ring" style="--p:${Math.round((100 * X.v(`q.n:${m.pid}`)) / Math.max(1, X.v(`q.all:${m.pid}`)))}%" aria-hidden="true"></i>${X.ph(nl ? "nog bezig · {n} van {n2}" : "still running · {n} of {n2}", { n: [`q.n:${m.pid}`], n2: [`q.all:${m.pid}`] }, { skip: true })}</span>` : `<small>all players, this game only</small>`;
  return `<section class="rv-card px-card px-qt" data-gmtable${run ? ' data-running=""' : ""}><div class="rv-gt"><b>Move quality</b>${chip}</div><div class="qt-w"><div class="qt-sc">${tb}</div></div>${legend}${reviewed}<div class="qt-ft">${rough || accNote}${more}</div></section>`;
}
/** v2.0.25 the why-verdict (src/review/verdict.js): a short headline ("No chance from the start", "Bad luck" ...) and ONE supporting line whose every number is a fact.
 *  v2.0.26 THEMES: the headline is the strongest theme (a concrete one, "You missed cities", "Built in: no room to grow" ..., names what went wrong with its own numbers), and up to three
 *  other themes that also fired are short lines under it (.px-vdt: title + its numbers, all facts). Only on your own page; o.ai: the copy at the top of the AI tab. */
export function vdBlock(m, o = {}) {
  const X = m?.F, vd = X?.data?.vd; if (!vd || !m.you) return "";
  const lg = isNL() ? "nl" : "en", W = VD_WORDS[lg], pid = m.pid, w = vd.winner, refs = vd.refs || {};
  const base = { after: X.n(`vd.after:${pid}`), fair: X.n(`fair:${pid}`), luck: X.n(`luck:${pid}`), moves: X.n(`moveCost:${pid}`), pts: X.n(`pts:${pid}`), target: X.n("target:-"), acc: X.n(`acc:${pid}`), wacc: X.n(`acc:${w}`), w: seatNm(m, w) };
  const vars = (id) => { const P = { ...base }; Object.entries(refs[id] || {}).forEach(([k, r]) => { if (r) P[k] = X.n(r); }); const rs = vd.res?.[id]; if (rs) P.res = esc(W.res[rs] || rs);
    if (id === "turn" && vd.kinds) { const K = W.kinds, { pk, bk } = vd.kinds; P.played = esc(K[pk] || K.other); P.better = esc(pk === bk ? K.another[bk] || K.other : K[bk] || K.other); }
    if (id === "cold") P.num = P.num2 ? `${P.num1} ${W.kinds.and} ${P.num2}` : P.num1;
    if (id === "event" && vd.ev) P.ev = f(esc(W.ev[vd.ev.kind] || ""), { roll: P.roll ?? "" });
    return P; };
  const one = (id) => MOVE_THEMES.includes(id) && X.v(refs[id]?.n) === 1, two = (id) => !!refs[id]?.num2;
  const title = (id) => f(esc(themeTitle(id, lg, { one: one(id), two: two(id), res: vd.res?.[id], up: id === "event" && !!vd.ev?.up })), vars(id));
  const words = (id, k) => { const t = W.th[id] || {}; if (id === "close" && vd.won && k === "s") return t.sw || t.s; return (one(id) && t[`${k}1`]) || (two(id) && t[`${k}2`]) || t[k] || ""; };
  const cap = (t) => t.replace(/^(\p{L})/u, (c) => c.toUpperCase());
  const hasP = X.has(`su.anchor:${pid}`); if (hasP) base.prior = X.n(`su.anchor:${pid}`); // v2.0.39 the start is read against the measured start, not the fair share; w43 that start is the anchor (right before your first pick)
  const parts = vdParts(vd, vd.hasLuck).map((k) => (k === "theme" ? f(words(vd.kind, "l"), vars(vd.kind)) : f(W[k === "after" && hasP ? "afterP" : k], base))), line = parts.join(" · ");
  if (o.theme) { const t = (vd.sec || []).find((x) => x.id === o.theme) || (vd.kind === o.theme ? { id: o.theme } : null); return t ? { title: title(t.id), line: cap(f(words(t.id, "l") || words(t.id, "s"), vars(t.id))), short: f(words(t.id, "s"), vars(t.id)), tone: themeTone(t.id, vd.won, t) } : null; } // v2.0.43 one theme's words for the Key points page
  const sec = o.sec === false ? "" : (vd.sec || []).filter((t) => !o.skip?.has?.(t.id)).map((t) => `<li class="px-vdt t-${themeTone(t.id, vd.won, t)}" data-vdt="${t.id}"><b>${title(t.id)}</b> · <span>${f(words(t.id, "s"), vars(t.id))}</span></li>`).join("");
  const head = vd.show === "theme" ? title(vd.kind) : esc(vdHead(vd, lg));
  return `<div class="px-vd t-${vd.tone}${o.ai ? " ai" : ""}${o.cls ? ` ${o.cls}` : ""}" data-vd="${vd.kind}${vd.strong ? "!" : ""}" data-vdb="${vd.base}"${o.ai ? ` aria-label="${esc(W.label)}"` : ""}><b class="px-vdh" data-i18n-skip>${head}</b><p class="px-vdl" data-i18n-skip>${cap(line)}</p>${sec ? `<ul class="px-vds" data-i18n-skip aria-label="${esc(W.more)}">${sec}</ul>` : ""}${o.llm || ""}</div>`;
}
/** w44 the Spel header's verdict: ONE short sentence, the headline and at most one number that belongs to it ("Development cards left unused (−15%)", "Bad luck (luck −22%)").
 *  No secondary themes and no "your moves −50% vs best play": moveCost is the SUM of every scored move's gap to the best move found (a counterfactual added up over
 *  dozens of decisions, capped at the best win chance held), so beside a single cost it read as "you played at half strength". The AI tab keeps the full block (vdBlock). */
const VD1_NUM = { badluck: "luck", lucky: "luck", despiteLuck: "luck" };
export function vdSentence(m) {
  const X = m?.F, vd = X?.data?.vd; if (!vd || !m.you) return "";
  const lg = isNL() ? "nl" : "en", W = VD_WORDS[lg], pid = m.pid, refs = vd.refs || {};
  let head, num = "";
  if (vd.show === "theme") {
    const R = refs[vd.kind] || {}, P = {}; Object.entries(R).forEach(([k, r]) => { if (r) P[k] = X.n(r); });
    if (vd.kind === "event" && vd.ev) P.ev = f(esc(W.ev[vd.ev.kind] || ""), { roll: P.roll ?? "" });
    if (vd.kind === "cold") P.num = P.num2 ? `${P.num1} ${W.kinds.and} ${P.num2}` : P.num1;
    head = f(esc(themeTitle(vd.kind, lg, { one: MOVE_THEMES.includes(vd.kind) && X.v(R.n) === 1, two: !!R.num2, res: vd.res?.[vd.kind], up: vd.kind === "event" && !!vd.ev?.up })), P);
    if (R.cost && X.has(R.cost)) num = X.n(R.cost);
  } else {
    head = esc(vdHead(vd, lg));
    const k = VD1_NUM[vd.kind]; if (k && X.has(`luck:${pid}`)) num = f(W.luck, { luck: X.n(`luck:${pid}`) });
    else if (vd.kind === "close" && !vd.won && X.has(`pts:${pid}`) && X.has("target:-")) num = f(W.pts, { pts: X.n(`pts:${pid}`), target: X.n("target:-") });
  }
  return `<p class="px-vd gm-vd1 t-${vd.tone}" data-vd="${vd.kind}${vd.strong ? "!" : ""}" data-vdb="${vd.base}" data-i18n-skip><b class="px-vdh">${head}</b>${num ? ` <span class="px-vdl">(${num})</span>` : ""}</p>`;
}
/** v2.0.43 one verdict theme's words (title, its full line, its short line, tone) with every number a fact: the Key points page's pattern item. null when the theme did not fire. */
export const vdTheme = (m, id) => vdBlock(m, { theme: id }) || null;
/** v2.0.24 the final standings under the verdict (the game sheet of Past games is gone: its podium lives here): every seat in finishing order, bot level, points */
export function standings(g, m) {
  const X = m.F, tab = m.tab;
  if (!tab?.order?.length || !tab.order.every((id) => X.has(`pts:${id}`))) return "";
  const li = tab.order.map((id) => { const s = tab.seats[id], nm = s.you ? (m.you ? "You" : humanNm(s.name, id, false)) : esc(s.name); return `<li class="pc-${id}${s.won ? " win" : ""}${id === m.pid ? " me" : ""}">${g._av(s.p, "rt-av")}<span class="nm"><b>${nm}</b>${s.level ? `<small>${esc(s.level.label)}</small>` : ""}</span>${s.won ? `<span class="wn" title="Winner">${CROWN}</span>` : ""}<b class="pt">${X.n(`pts:${id}`)}</b></li>`; }).join("");
  return `<ol class="px-stand" aria-label="Final standings">${li}</ol>`;
}
/** Where the win chance went: three segments (real errors, start picks, other moves), tappable; no sum */
function costCard(g, m) {
  if (isThin(m)) { const picks = m.start?.picks || []; if (!picks.length) return ""; }
  const X = m.F, picks = m.start?.picks || [], thin = isThin(m);
  const tile = (k, cls, nref, one, many, vref, cap) => `<button type="button" class="px-t3 ${cls}" data-pxpil="${k}" aria-expanded="false"><small>${pl(X, nref, `{n} ${one}`, `{n} ${many}`)}</small>${X.d(vref)}<span>${cap}</span></button>`;
  const startTile = tile("start", "s", "startN", "Start pick", "Start picks", "startCost", "start spots checked");
  const seg = (ref, c) => `<i class="${c}" style="flex:${Math.max(0.0001, Math.abs(X.v(ref) ?? 0))} 1 0"></i>`;
  const bar = thin ? "" : `<div class="mk-bar" aria-hidden="true">${seg("errCost", "e")}${seg("startCost", "s")}${seg("otherCost", "o")}</div>`;
  const t3 = thin ? `<div class="px-t3s one">${startTile}</div>` : `<div class="px-t3s">${tile("errors", "e", "errors", "Real error", "Real errors", "errCost", "clear gaps only")}${startTile}${tile("other", "o", "otherN", "Other move", "Other moves", "otherCost", "small or close calls")}</div>`;
  const errChips = m.errs.slice(0, 4).map((d) => `<button type="button" class="px-cc" data-rvj="${d.i}" data-rvq="imp">${f("Turn {n}", { n: d.t })} ${X.d(`mv.${d.i}.cost`)}</button>`).join("");
  const startChips = picks.map((p) => `<button type="button" class="px-cc" data-pxtab="start">${f("Pick {n}", { n: p.n })} ${X.d(`pick${p.n}.cost`)}</button>`).join("");
  const bodies = `<div class="px-pb" data-pxpb="errors" hidden><p class="px-l">${X.v("errors") ? X.ph("{n} clear mistakes or missed chances, the same ones as in the list below.", { n: ["errors"] }) : "No clear mistake in this game."}</p><div class="px-ccs">${errChips}</div></div>
    <div class="px-pb" data-pxpb="start" hidden><p class="px-l">${startChips ? (m.you ? "What your two start spots cost against the best spots." : f("What {x}’s two start spots cost against the best spots.", { x: esc(m.me.name) })) : "No start picks were checked."}</p><div class="px-ccs">${startChips}</div></div>
    <div class="px-pb" data-pxpb="other" hidden><p class="px-l">${X.ph("{n} small differences, each too small to call an error.", { n: ["smallDiff"] })}</p><button type="button" class="px-link" data-pxtab="moves">Open the Moves tab${IC.chev}</button></div>`;
  return `<section class="rv-card px-card px-cost"><div class="rv-gt"><b>${m.you ? "Where your win chance went" : f("Where {x}’s win chance went", { x: esc(m.me.name) })}</b></div>${bar}${t3}${bodies}</section>`;
}
function swingLabel(g, m, x) {
  const X = m.F, st = g._st, k = x.k || `mom.${x.S}`, actor = x.actor, nm = (q) => (q === m.pid && m.you ? "You" : g.players[q]?.isHuman ? humanNm(g.players[q].name, q, false) : esc(g.players[q]?.name || "Someone"));
  // name the part that actually moved the chance: the roll, the actor's own turn, or what happened after it (never a roll whose effect is 0)
  const dv = Math.abs(X.v(`${k}.dice`) ?? 0), mv = Math.abs(X.v(`${k}.move`) ?? 0), rs = Math.abs(X.v(`${k}.rest`) ?? 0);
  // v2.0.24 a round moment: this player's own build when the own move carried it, else the biggest roll of the round, else the others (the actor of the biggest step)
  const bS = x.round ? (mv >= rs && mv >= dv ? (st?.steps || []).findIndex((s, i) => st.turnOf[i + 1] === x.T && s[1] === m.pid) + 1 : 0) : x.S, bA = x.round ? m.pid : actor, bk = bS > 0 ? buildKindAt(st, bS, bA) : null;
  if (bk === "city") return f("{x} built a city", { x: nm(bA) });
  if (bk === "settlement") return f("{x} built a settlement", { x: nm(bA) });
  const rS = x.round ? x.rollS : x.S, step = rS != null ? st?.steps?.[rS - 1] : null;
  if (step && step[2] != null && dv > 0 && dv >= mv && dv >= rs && X.has(`${k}.roll`)) return X.ph("{x} rolled {n}", { x: nm(step[1] >= 0 ? step[1] : m.pid), n: [`${k}.roll`] });
  if (rs > mv && rs > dv) return "What the others did";
  return f("{x} played the turn", { x: nm(x.round ? (mv > 0 ? m.pid : actor ?? m.pid) : actor ?? m.pid) });
}
/** the chart's notes on the set-up band: in the Options of the classic review (src/review-depth.js _dpCtl) */
export function timelineNote(m) {
  const tl = m.timeline; if (!tl) return ""; const X = m.F, su = tl.su, wait = !su && tl.suWait;
  return su ? `<p class="px-fn px-sun">${X.ph(m.you ? "Before your first pick: {a} (fair share {b}, dashed)." : "Before the first pick: {a} (fair share {b}, dashed).", { a: ["su.anchor"], b: ["su.fair"] })}</p><p class="px-fn px-sun">${X.ph(m.you ? "Set-up {c}: your picks {p} vs best play, rest {e}." : "Set-up {c}: own picks {p} vs best play, rest {e}.", { c: ["su.start"], p: ["su.mine"], e: ["su.rest"] })}</p>`
    : wait ? `<p class="px-fn px-sun">${X.ph("Start: fair share {b} for now (still computing: the set-up picks are being checked).", { b: ["fair"] })}</p>` : "";
}
export function timelineCard(g, m) {
  const tl = m.timeline; if (!tl) return "";
  const X = m.F, W = 336, H = 150, x0 = 40, x1 = W - 12, top = 10, bot = H - 8, T = Math.max(2, tl.T);
  // v2.0.39 the set-up band left of turn 0: the line starts at the measured prior (board and seat order), every set-up pick is a step (src/review/setup-line.js); the fair share is a dashed reference
  const su = tl.su, wait = !su && tl.suWait, nP = su ? su[m.pid].picks.length : 0, setW = su || wait ? Math.round((x1 - x0) * 0.12) : 0, xt0 = x0 + setW;
  const X0 = (t) => xt0 + (t / T) * (x1 - xt0), Y = (p) => top + (1 - p) * (bot - top), U = nP + 0.5, Xs = (u) => x0 + (u / U) * setW;
  const bands = tl.phases.map((p, i) => `<rect x="${X0(p.from - 1).toFixed(1)}" y="${top - 8}" width="${(X0(p.to) - X0(p.from - 1)).toFixed(1)}" height="${bot - top + 8}" class="b b${i}"/>`).join("");
  const grid = [0, 0.5, 1].map((p) => `<line x1="${x0}" x2="${x1}" y1="${Y(p).toFixed(1)}" y2="${Y(p).toFixed(1)}" class="g"/><text x="${x0 - 6}" y="${(Y(p) + 4.5).toFixed(1)}" text-anchor="end">${p * 100}%</text>`).join("");
  const fairY = Y(tl.fair ?? 0.25).toFixed(1), fairL = setW ? `<line x1="${x0}" x2="${x1}" y1="${fairY}" y2="${fairY}" class="fair"/>${wait ? `<text x="${(x0 + setW / 2).toFixed(1)}" y="${bot - 30}" text-anchor="middle" class="su">…</text>` : ""}` : "";
  const suPts = (q) => { const L = su[q]; const pts = [[Xs(0), L.prior / 100]]; L.picks.forEach((p) => { pts.push([Xs(p.j + 0.5), p.b / 100]); pts.push([Xs(p.j + 1), p.a / 100]); }); return pts; };
  const line = (q) => { const pre = su ? suPts(q) : wait ? [[x0, tl.fair ?? 0.25]] : []; return pre.concat(tl.lines[q].map((pt) => [X0(pt[0]), pt[1]])).map((pt, i) => `${i ? "L" : "M"}${pt[0].toFixed(1)},${Y(pt[1]).toFixed(1)}`).join(""); };
  const order = g.players.map((p) => p.id).filter((q) => q !== m.pid).concat(m.pid);
  const lines = order.map((q) => `<path class="pc-${q} ln${q === m.pid ? " me" : ""}"${su ? ' data-su="1"' : ""} d="${line(q)}"/>`).join("");
  const myDots = su ? su[m.pid].picks.filter((p) => p.pid === m.pid).map((p) => `<circle class="pc-${m.pid} sp" cx="${Xs(p.j + 1).toFixed(1)}" cy="${Y(p.a / 100).toFixed(1)}" r="3.6"/>`).join("") : "";
  const mine = tl.lines[m.pid], yAt = (t) => { let v = mine[0]?.[1] ?? 0.25; for (const pt of mine) if (pt[0] <= t) v = pt[1]; return v; };
  const pinY = (p) => { let y = Y(yAt(p.T)); if (y > bot - 12) y = bot - 14; if (y < top + 12) y = top + 14; return y; };
  const pend = (() => { try { return g._dpPendT?.() || null; } catch (_) { return null; } })(), pd = (p) => (pend?.has(p.T) ? " dp-pend" : ""); // w67 a pin whose turn is not judged at the chosen depth yet
  const pins = tl.pins.map((p) => { const cy = pinY(p); return `<g class="pin ${X.v(`${p.k}.d`) >= 0 ? "up" : "dn"}${pd(p)}" data-pxstop="${p.T}"><circle cx="${X0(p.T).toFixed(1)}" cy="${cy.toFixed(1)}" r="10"/><text x="${X0(p.T).toFixed(1)}" y="${(cy + 4.5).toFixed(1)}" text-anchor="middle">${p.n}</text></g>`; }).join("");
  const sx = setW ? x0 + setW / 2 : x0 + 12, sy = setW ? bot - 12 : Y(mine[0]?.[1] ?? 0.25);
  const sPin = m.start?.picks?.length ? `<g class="pin s" data-pxstop="0"><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="10"/><text x="${sx.toFixed(1)}" y="${(sy + 4.5).toFixed(1)}" text-anchor="middle">S</text></g>` : "";
  const aria = su ? f("Win chance of every player from before the set-up to the end, you from {a} before your first pick to {n2}", { a: X.t("su.anchor"), n2: X.t("tl.to") }) : f("Win chance of every player through the game, you from {n} to {n2}", { n: X.t("tl.from"), n2: X.t("tl.to") });
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="px-tl" role="img" aria-label="${esc(aria)}">${bands}${grid}${fairL}${lines}${myDots}${sPin}${pins}</svg>`;
  const caps = `<div class="px-bcap${setW ? " su" : ""}" style="margin-left:${((xt0 / W) * 100).toFixed(1)}%;margin-right:${(((W - x1) / W) * 100).toFixed(1)}%">${tl.phases.map((p) => `<span style="flex:${p.to - p.from + 1} 1 0"><b>${esc(PHASE_NAME[p.k])}</b><small>${f("turns {n}–{n2}", { n: p.from, n2: p.to })}</small></span>`).join("")}</div>`;
  const leg = `<div class="px-lgd">${g.players.map((p) => `<span class="pc-${p.id}"><i></i>${p.id === m.pid && m.you ? "You" : p.isHuman && !m.you ? humanNm(p.name, p.id, false) : esc(p.short || p.name)}</span>`).join("")}</div>`;
  const sp = (p) => `<small class="px-sp"><span>${X.ph(m.you ? "your moves {x}" : "own moves {x}", { x: [`${p.k}.move`] })}</span> · <span>${X.ph("dice {x}", { x: [`${p.k}.dice`] })}</span> · <span>${X.ph("rest {x}", { x: [`${p.k}.rest`] })}</span></small>`;
  const row = (p) => `<button type="button" class="px-km${pd(p)}" data-pxstop="${p.T}"><span class="t">${p.n ? `<i class="pn">${p.n}</i> ` : ""}${f("Turn {n}", { n: p.T })}${pd(p) ? `<small class="dp-tag">${isNL() ? "standaard" : "standard"}</small>` : ""}</span><span class="x"><span>${swingLabel(g, m, p)}</span>${sp(p)}</span>${X.d(`${p.k}.d`)}</button>`;
  const shownT = new Set(tl.pins.map((p) => p.T)), restAll = (tl.all || []).filter((p) => !shownT.has(p.T));
  const more = restAll.length ? fold("allk", `<span>${X.ph("All {n} moments", { n: ["momN"] })}</span>`, restAll.map(row).join(""), { cls: "px-allk" }) : "";
  return `<section class="rv-card px-card px-time"><div class="rv-gt"><b>${m.you ? "Your win chance" : f("{x}’s win chance", { x: esc(m.me.name) })}</b><small>pins = biggest swings</small></div>${svg}${caps}${leg}<div class="px-kms">${tl.pins.map(row).join("")}</div>${more}<button type="button" class="px-link" data-pxboard>View board${IC.chev}</button></section>`;
}
// ── lesson 1: real errors ──
const noiseLine = (X, e) => (X.has(`mv.${e.i}.margin`) ? `<p class="px-fn"><span>${X.ph("This choice cost {g} against the better move, margin {s}", { g: [`mv.${e.i}.cost`, { abs: true }], s: [`mv.${e.i}.margin`] })}</span></p>` : "");
function errorCard(g, m, e) {
  const X = m.F, DID = m.you ? "You did" : "Played", bd = m.board, N = (v) => `<span data-i18n-skip>${esc(moveFull(v || "", isNL() ? "nl" : "en") || (isNL() ? "Zet" : "Move"))}</span>`;
  const crops = decisionMap(g, e.d, { did: DID, better: "Better", live: false, you: m.pid }); // v2.1 the whole board before the move, what was played and the better move marked
  const bars = `<div class="px-wb"><small>Win chance after this move</small><div class="r"><span>${DID}</span><i class="px-bar me pc-${m.pid}" style="--w:${X.v(`mv.${e.i}.B`)}%"></i><b>${X.n(`mv.${e.i}.B`)}</b></div><div class="r"><span>Better (A)</span><i class="px-bar a pc-${m.pid}" style="--w:${X.v(`mv.${e.i}.A`)}%"></i><b>${X.n(`mv.${e.i}.A`)}</b></div></div>`;
  const lg = isNL() ? "nl" : "en", yw = m.you ? undefined : humanNm(m.tab.seats.find((s) => s.you)?.name, m.tab.seats.findIndex((s) => s.you), true), whyT = e.why ? whyLine(e.why, lg, yw, true) : null, chipT = whyChips(e.chips, lg, 3, yw).filter((c) => !whyT || !whyT.toLowerCase().includes(c.toLowerCase()));
  const why = whyT ? `<p class="px-l"><b>Why:</b> <span data-i18n-skip data-explain>${esc(whyT)}</span></p>` : "";
    const vis = X.has(`mv.${e.i}.vis`) ? `<span class="px-cc">${X.ph("{n} of {n2} visible points", { n: [`mv.${e.i}.vis`], n2: ["target:-"] })}</span>` : "";
  return `<button type="button" class="px-err" data-rvj="${e.i}" data-rvq="imp"><span class="h"><b>${f("Turn {n}", { n: e.t })}</b><i class="px-cls c-${e.cls}">${CLS_NAME[e.cls]}</i>${X.d(`mv.${e.i}.cost`)}${pm(X, e.i)}</span>${crops}<span class="mv"><s>${DID}</s> ${N(e.played)}</span><span class="mv"><s>Better (A)</s> ${N(e.better)}</span>${bars}${noiseLine(X, e)}${why}${chipT.length || vis ? `<div class="px-ccs">${chipT.map((c) => `<span class="px-cc" data-i18n-skip data-explain>${esc(c)}</span>`).join("")}${vis}</div>` : ""}</button>`;
}
export function scoredNote(m) { const X = m.F; return `<p class="px-fn"><span>${X.ph("{n} of {n2} decisions are scored", { n: ["scored"], n2: ["decisions"] })}</span>${X.v("oneOption") > 0 ? ` · <span>${X.ph("{n} had only one sensible option (not counted)", { n: ["oneOption"] })}</span>` : ""}</p>`; }
function lesson1(g, m) {
  if (isThin(m)) return thinCard(g, m);
  const X = m.F, list = m.lesson1.map((e) => errorCard(g, m, e)).join("");
  const head = lh("", "Real errors", X.d("errCost"));
  const body = m.lesson1.length ? list : `<p class="px-l">${m.you ? (m.won ? "No clear mistake in your moves. Good play." : "No clear mistake in your moves.") : "No clear mistake in these moves."}</p>`;
  const ne = (X.data.small || []).slice(0, 3).map((d) => `<span class="px-ne2"><i class="px-cls c-${rowCls(X, d)}">${rowWord(X, d)}</i> ${f("Turn {n}", { n: d.t })} ${X.d(`mv.${d.i}.cost`)}${pm(X, d.i)}</span>`).join("");
  const notErr = X.v("notErrors") && ne ? `<div class="px-nerow"><small>SMALL DIFFERENCES</small>${ne}</div><p class="px-fn">± = the move’s own margin: a gap under twice that is not an error.</p>` : "";
  // the cards list each error as the review measured it; the header is what counts after the cap (overlap counts once): when they differ, say so with both numbers
  const capped = X.has("errRaw") && m.lesson1.length && X.v("errRaw") !== X.v("errCost"), capNote = capped ? `<p class="px-fn px-capnote">${X.ph("These errors are {a} together. Overlap counts once, so {b} counts.", { a: ["errRaw"], b: ["errCost"] })}</p>` : "";
  return `<section class="rv-card px-card px-l1">${head}${capNote}${body}${notErr}${scoredNote(m)}<button type="button" class="px-btn wide" data-pxtab="moves">All errors and moves</button></section>`;
}
/** Too few scored moves: say so, never praise (it replaces Lesson 1 on the Overview; the start picks and the Strategy numbers follow it). */
function thinCard(g, m) {
  const X = m.F, none = !(m.start?.picks?.length);
  return `<section class="rv-card px-card px-thin"><div class="rv-gt"><b>Too few scored moves for a verdict</b></div><p class="px-l">${none ? "No start picks were scored either." : "Start picks were scored. The other moves were mostly forced."}</p>${scoredNote(m)}<button type="button" class="px-btn wide" data-pxtab="moves">All moves</button></section>`;
}
// ── lesson 2 compact: "This board" ──
export const PLAN_NAME = { city: "City plan (ore, grain)", expansion: "Expansion plan (lumber, brick)", mixed: "Cities and expansion mixed" };
/** the start advice in plain words: what to take, from-to with the measured gap, and WHY when the better spot has fewer dots */
export function startAdvice(m, p) {
  const X = m.F, top = p.shortlist?.[0]; if (!p.advice || !top) return "";
  const NLR = { wood: "hout", brick: "baksteen", sheep: "wol", wheat: "graan", ore: "erts" };
  const x = p.advice.adds.map((r) => (isNL() ? NLR[r] || rname(r) : rname(r))).join(", "), nn = p.n, fewer = p.spot && top.spot && top.spot.total < p.spot.total;
  return `<p class="px-adv"><span>${X.ph(m.you ? "Take {x}: {a} → {b} ({g})." : "Better pick: {x}, {a} → {b} ({g}).", { x, a: [`pick${nn}.win`], b: [`pick${nn}.best`], g: [`pick${nn}.gain`] })}</span></p>${fewer && m.you ? `<p class="px-fn px-adv2"><span>${X.ph("Fewer dots ({a} against {b}), but {x} added.", { a: [`pick${nn}.bestDots`], b: [`pick${nn}.dots`], x })}</span></p>` : ""}`;
}
export const DOT_KEY = "Tile numbers are dice numbers. Dots = how often that number rolls (more dots, more income).";
/** a rule chip: "No ore" | "8 of 10 points" (the numbers are facts) */
export function chipText(m, r, c, j) {
  const X = m.F, lg = isNL() ? "nl" : "en";
  return `<span data-i18n-skip>${atr(lg, c.ck, { ...(c.cp || {}), pts: X.has(`rule.${r.phase}.pts.${j}`) ? X.n(`rule.${r.phase}.pts.${j}`) : "", target: X.n("target:-") })}</span>`;
}
export function ruleRows(m) {
  const X = m.F, rules = m.lesson3 || [];
  return rules.map((r) => `<div class="px-rule"><div class="rl"><b>${esc(PHASE_NAME[r.phase])}</b><small>${f("turns {n}–{n2}", { n: r.from, n2: r.to })}</small></div><div class="rr">${m.you ? `<p class="px-l" data-i18n-skip>${esc(r.text)}</p>` : ""}<div class="px-ccs">${r.chips.map((c, j) => `<button type="button" class="px-cc" data-rvj="${c.i}" data-rvq="imp">${chipText(m, r, c, j)} · <span>${f("Turn {n}", { n: c.turn })}</span> ${X.d(`mv.${c.i}.cost`)}</button>`).join("")}${X.d(`rule.${r.phase}.cost`)}</div></div></div>`).join("");
}
export const takeText = (t) => ({
  spend: "Spend your cards before you end the turn.", trade: "Trade only toward a build you can make.", build: "Pick the build that brings points soonest.",
  start: f("Take {x} with your first picks.", { x: rname(t.res) }), "start-any": "Check the numbers and resources of your start spots.",
}[t.key] || t.text || "");
function takeCard(g, m) {
  const X = m.F, tk = m.takeaway; if (!tk.length) return "";
  const sub = (t) => (t.lesson === 1 ? X.ph("Turn {n} cost {c}", { n: t.t, c: [`mv.${t.i}.cost`, { abs: true }] }) : t.lesson === 2 ? X.ph("Start pick {n}: {a} instead of {b}", { n: t.k ?? 1, a: [`pick${t.k ?? 1}.win`], b: [`pick${t.k ?? 1}.best`] }) : X.ph("{x} cost {c}", { x: PHASE_NAME[t.phase], c: [`rule.${t.phase}.cost`, { abs: true }] }));
  const rawText = (t) => (t.key && /^[a-z]+(-[a-z]+)+$/.test(t.key) && t.text ? " data-i18n-skip" : "");
  return `<section class="rv-card px-card px-take">${lh("", "Take with you", pl(X, "takeN", "{n} rule for the next game", "{n} rules for the next game")).replace('<i class="px-nb"></i>', "")}<ol>${tk.map((t, i) => `<li><button type="button" class="px-tk" ${t.lesson === 1 ? `data-rvj="${t.i}" data-rvq="imp"` : 'data-pxtab="strategy"'}><i>${i + 1}</i><span><span${rawText(t)}>${esc(takeText(t))}</span><small>${sub(t)}</small></span>${IC.chev}</button></li>`).join("")}</ol><button type="button" class="px-btn wide" data-pxpractise>Practise these</button></section>`;
}
// ── the waterfall: what moved the win chance (fair share + start picks + moves + luck + others = end) ──
const GL = { setup: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', luck: '<rect x="5" y="5" width="14" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9.5" cy="9.5" r="1.4"/><circle cx="14.5" cy="14.5" r="1.4"/>', moves: '<path d="M6 19V11M12 19V5M18 19v-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>', rest: '<path d="M12 4v15M6 20h12M4 8h16M7 8l-3 6h6zM17 8l-3 6h6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' };
/** the one-line facts under each waterfall row (also used by "Why won / lost" on the player page): { start, moves, luck, oth } as html in the app language */
export function waterSubs(m) {
  const X = m.F, W = X.data.wf; if (!W) return {};
  const lg = isNL() ? "nl" : "en", at = (k, v) => atr(lg, k, v), sk = (x) => `<span data-i18n-skip>${x}</span>`, nmOf = (q) => seatNm(m, q);
  const start = W.picks.length ? sk(W.picks.map((n) => at("wf.start.sub", { p: at("wf.pick", { n }), a: X.n(`pick${n}.win`), b: X.n(`pick${n}.best`) })).join(" · ")) : sk(at("wf.start.ok"));
  const moves = W.miss ? (() => { const w = missWhat(m, W.miss), p = { t: W.miss.t, d: X.n(`mv.${W.miss.i}.cost`) }; return sk(w.w ? at("wf.moves.sub.w", { ...p, w: w.w }) : at("wf.moves.sub", { ...p, k1: w.k1, k2: w.k2 })); })() : W.missAny ? [] : sk(at("wf.moves.none", { n: X.n("lim.small:-") })); // (w42 missAny: only close calls cost; no miss label)
  const luck = W.roll ? sk(at("wf.luck.sub", { x: nmOf(W.roll.actor), n: X.n("roll1.n"), t: W.roll.T, d: X.n("roll1.d") })) : sk(at("wf.luck.none"));
  // the others row, said from the seat's side: its sign is the sign of the fact (helped / cost), never a new number
  const ov = X.v("others"), ok3 = m.you ? "" : ".3", oth = [sk(at(ov > 0 ? `wf.others.up${ok3}` : ov < 0 ? `wf.others.dn${ok3}` : "wf.others.l", { x: nmOf(m.pid) }))]; if (W.rolls) oth.push(sk(at(W.rolls.Ts.length > 1 ? "wf.others.o" : "wf.others.o1", { y: seatNm(m, W.rolls.actor), t: W.rolls.Ts[0], t2: W.rolls.Ts[1], h: X.n("hl.rolls") })));
  const aft = sk(m.won ? at(m.you ? "wf.after.sub" : "wf.after.sub.3", { w: X.n("wf.run.4") }) : at(m.you ? "wf.after.lost" : "wf.after.lost.3", { w: X.n("wf.run.4"), x: nmOf(m.pid) }));
  return { start, moves, luck, oth, aft };
}
function waterfallCard(g, m) {
  const X = m.F, W = X.data.wf; if (!W) return "";
  const subs = waterSubs(m), subStart = subs.start, subMoves = subs.moves, subLuck = subs.luck, subOth = subs.oth;
  const bar = (k, cls) => `<i class="bar ${cls}" aria-hidden="true"><i style="left:${W.geo[k].left}%;width:${W.geo[k].width}%"></i></i>`;
  const row = (k, key, label, id, sub, ic, cls) => `<div class="px-wfr ${key}"><i class="ic"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${GL[ic]}</svg></i><b class="lb">${label}</b>${bar(k, cls)}${X.d(id)}${[].concat(sub).map((x) => `<small class="sb">${x}</small>`).join("")}</div>`;
  const wc = (k, key, label, id) => `<div class="px-wfr ${key}"><b class="lb">${label}</b>${bar(k, "wc")}<b class="wcv">${X.n(id)}</b></div>`;
  const sk0 = (x) => x; // (the sub-lines are plain English phrases: the localizer turns them Dutch)
  const how = `<ul class="px-how"><li>${W.su ? X.ph(m.you ? "The rows add up: from {a} before your first pick to {b} at the end. The fair share {c} is only a reference." : "The rows add up: from {a} before the first pick to {b} at the end. The fair share {c} is only a reference.", { a: ["su.anchor"], b: ["end"], c: ["fair"] }) : X.ph("The rows add up: from {a} at the start to {b} at the end.", { a: ["fair"], b: ["end"] })}</li>${W.su ? (m.you ? "<li>Before your first pick is the win chance right before your first pick, measured by that pick’s own check: board, seat order and the picks before yours.</li>" : "<li>Before the first pick is the win chance right before the player’s first pick, measured by that pick’s own check: board, seat order and the picks before it.</li>") + "<li>Other set-up picks is what the others’ later picks did, plus the re-measuring between two picks.</li>" : ""}<li>Start picks is what the two start spots cost against the best spots checked.</li><li>Moves is what all other scored moves cost against best play.</li><li>Moves in total = start picks + moves.</li><li>${W.su ? "Luck is rolls, steals and card draws (the seat order is in the start)." : "Luck is rolls, steals, card draws and seat order together."}</li><li>After the last move is what the rest of the game added, up to the real result.</li><li>What the others did is what is left: their moves and luck, plus what the estimates cannot tell apart.</li></ul>`;
  const res = X.data.res, eb = res ? `<div class="px-eb">${X.ph("Why it ended {n}–{n2}", { n: [res.left], n2: [res.right] })}</div>` : "";
  const cap = X.v("moveRaw") != null && X.cost?.capped ? `<p class="px-fn">${X.ph("Together the moves cannot cost more than the best win chance held ({w}).", { w: ["capNote"] })}</p>` : "";
  return `${eb}<section class="rv-card px-card px-led px-wf"><div class="rv-gt"><b>${m.you ? "What moved your win chance" : f("What moved {x}’s win chance", { x: esc(m.me.name) })}</b><button type="button" class="px-link nm" data-pxnum>Numbers</button></div>${W.su ? `${wc("fair", "fair", "Fair share (reference)", "fair")}${wc("board", "brd", m.you ? "Before your first pick" : "Before the first pick", "su.anchor")}` : wc("fair", "fair", "Start (everyone equal)", "fair")}${row("start", "start", "Start picks", "startCost", subStart, "setup", "own")}${W.su ? row("rest", "srest", "Other set-up picks", "setupRest", sk0(X.ph("the others’ picks and re-measuring between picks; vs best play", {})), "setup", "oth") : ""}${row("moves", "moves", "Moves", "moveCost", subMoves, "moves", "own")}${W.hasLuck ? row("luck", "luck", W.su ? "Luck without the seat" : "Luck", W.su ? "wfLuck" : "luck", W.su ? [subLuck, sk0(X.ph("seat order is in the start; with it {x}", { x: ["luck"] }))] : subLuck, "luck", "own") : ""}${row("others", "oth", "What the others did", "others", subOth, "rest", "oth")}${W.after ? row("after", "aft", !m.won ? "Rest of the game" : m.you ? "After your last move" : "After the last move", "afterLast", subs.aft, "rest", "oth") : ""}${wc("end", "end", X.data.res ? (X.data.res.won ? "Result: won" : "Result: lost") : "End", "end")}<p class="px-fn px-eq">${X.ph("Moves in total {t} = start picks {a} + moves {b}: all scored moves.", { t: ["movesTotal"], a: ["startCost"], b: ["moveCost"] })}</p><p class="px-fn px-eq">${m.errs[0] ? X.ph("The biggest error alone cost {e}. Per move {c}.", { e: [`mv.${m.errs[0].i}.cost`], c: ["perMove"] }) : X.ph("Per move {c}.", { c: ["perMove"] })}</p>${cap}${fold("how", "<span>How to read this</span>", how)}</section>`;
}


/** v2.0.36 one card that fails to draw is replaced by a small note; the other cards of the tab still show (live v2.0.35: one error blanked the app). */
export function card(name, fn) {
  try { return fn() || ""; } catch (e) { console.error(`review card ${name}`, e); return `<section class="rv-card px-card px-cardfail" data-cardfail="${esc(name)}" role="note"><p class="px-l">This card could not be shown.</p></section>`; }
}
export const cards = (list) => list.map(([name, fn]) => card(name, fn)).join("");
/** v2.0.43 the old Overview's deeper cards (the Overview is gone: its verdict and table are on the Spel tab, its moves on Moves, its start picks on Start): what moved the
 *  win chance, the win chance over the game, the real errors and the take-aways, now at the end of the Strategy tab */
export const deepCards = (g, m) => [["cost", () => costCard(g, m)], ["waterfall", () => waterfallCard(g, m)], ["lesson1", () => lesson1(g, m)], ["take", () => (m.you ? takeCard(g, m) : "")]];

export function progressCard(g, pid) {
  let p = ""; try { p = g._rvProgHtml(pid) || ""; } catch (_) { p = ""; }
  return p || `<section class="rv-card rv-prog" role="status"><b>Starting the check…</b></section>`;
}

// ───────────────────────── sheets ─────────────────────────
export function sheet(g, title, body, key = "x") {
  const el = (g._gmStatsEl?.isConnected && g._gmStatsEl) /* w111 the statistics lie over the review */ || g._rvEl || document.body;
  el.querySelectorAll(".rv-info.px-sheet").forEach((n) => n.remove());
  const d = document.createElement("div");
  d.className = "rv-info px-sheet"; d.dataset.pxsheet = key; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", title);
  d.innerHTML = `<div class="rv-card"><span class="px-grab" aria-hidden="true"></span><div class="rv-ih"><b>${esc(title)}</b><button type="button" class="rv-btn" data-pxx aria-label="Close">${oicon("close")}</button></div>${body}</div>`;
  const close = () => { d.remove(); g._pxSheet = null; };
  d.addEventListener("click", (e) => { if (e.target === d) close(); });
  d.querySelector("[data-pxx]").addEventListener("click", close);
  el.appendChild(d); g._pxSheet = key;
  d.querySelector("[data-pxx]").focus({ preventScroll: true });
  return d;
}
export function infoSheet(g, what = "error") {
  const m = ready(g, g._rvPid).m, X = m?.F; void what;
  const li = (t, body) => `<li><b>${t}</b><span>${body}</span></li>`;
  const ph = (tpl, vars) => (X ? X.ph(tpl, vars) : tpl.replace(/\{\w+\}/g, "–"));
  const lim = (k) => [`${k}:-`];
  const rows = [
    li("Real error", ph("A move that gave up at least twice its own margin (the ±), about {a} when none is stored. A close call never counts.", { a: lim("lim.err") })),
    li("Great", "The best move, with the next option far behind."),
    li("Good", ph("The best move, or about as good as the best: the difference is within the move’s own margin. ★ = clearly the best: every other option at least {a} and twice its margin behind.", { a: lim("lim.star") })),
    li("Weaker", "Any other weaker move, too small to call an error."),
    li("Kinds of real error", "A mistake gave up a clear amount, a blunder a very large amount, a missed chance was a better move left unplayed."),
    li("Start picks", ph("Judged on their own: weaker from {a}, a mistake from {b}, a blunder from {c}.", { a: lim("lim.set1"), b: lim("lim.set2"), c: lim("lim.set3") })),
    li("Accuracy", "How often the moves were near the best move."),
    li("Moves in total", "Start picks plus all other scored moves: what they gave up against best play. The moves after the start cannot give up more than the best win chance held."),
    li("Luck", "Rolls, steals, drawn cards and seat order, as win chance. Every player has an own estimate."),
    li("Lead", "How far a best move was ahead of the next-best option, in win chance."),
    X?.has("ph.opening.from:-") ? li("Phases", ph("The game’s {n} turns in three equal parts: opening {a}–{b}, midgame {c}–{d}, end {e}–{f}.", { n: lim("lim.turns"), a: lim("ph.opening.from"), b: lim("ph.opening.to"), c: lim("ph.mid.from"), d: lim("ph.mid.to"), e: lim("ph.end.from"), f: lim("ph.end.to") })) : "",
    li("The headline", "Names what the player controlled most. Luck only when it is large, and then whose rolls."),
    li("How it was checked", "Every move was replayed on many simulated futures and compared with the best alternative."),
  ].join("");
  return sheet(g, "How to read this", `<div class="px-ib"><ul class="px-il">${rows}</ul></div>`, "info");
}
export function numbersSheet(g) {
  const pid = g._rvPid, r = ready(g, pid); if (!r.m) return null;
  const m = r.m, S = m.seats, N = m.numbers, X = m.F;
  if (!N?.rows?.length) return null;
  const head = `<div class="px-nr hd"><span></span>${S.map((s) => `<b class="pc-${s.id}">${s.you ? "You" : esc(s.p.short || s.name)}</b>`).join("")}</div>`;
  const cell = (row, s) => { const ref = `${numRef(row.id)}:${s.id}`; if (!X.has(ref)) return "–"; return X.get(ref).unit === "wcDelta" ? X.d(ref) : X.n(ref); };
  const body = `<div class="px-num" style="--n:${S.length}">${head}${N.rows.filter((row) => S.some((s) => X.has(`${numRef(row.id)}:${s.id}`))).map((row) => `<div class="px-nr"><span data-i18n-skip>${esc(row.label)}</span>${S.map((s) => `<b class="pc-${s.id}${s.id === pid ? " cur" : ""}">${cell(row, s)}</b>`).join("")}</div>`).join("")}</div>`;
  return sheet(g, "Numbers", body, "numbers");
}

/** v2.0.40 the phase names under the win chance line (.px-bcap): a phase of a few turns in a short game has too little room for its name at phone width
 *  (360 px, Dutch: "MIDDENSPELEINDSPEL" ran together). A name that does not fit is set in lower case without letter spacing ("tight", still 11.5 px: the legibility floor); still too wide, it is hidden ("no": the band and
 *  its turns still show). Measured after layout and again when the width or the text changes (the Dutch words are put in after the draw). */
export function fitPhaseCaps(root) {
  const cap = root?.querySelector?.(".px-bcap"); if (!cap) return;
  const over = (s, b) => b.scrollWidth > s.clientWidth + 0.5;
  const fit = () => {
    const sp = [...cap.querySelectorAll(":scope > span")].map((s) => [s, s.querySelector(":scope > b")]).filter(([s, b]) => b && s.clientWidth); if (!sp.length) return;
    sp.forEach(([, b]) => b.classList.remove("tight", "no")); if (!sp.some(([s, b]) => over(s, b))) return;
    sp.forEach(([, b]) => b.classList.add("tight")); // (all three alike: one style per line)
    sp.forEach(([s, b]) => { if (over(s, b)) { b.classList.remove("tight"); b.classList.add("no"); } });
  };
  fit();
  if (typeof ResizeObserver === "undefined") return;
  let last = "";
  const ro = new ResizeObserver(() => { if (!cap.isConnected) { ro.disconnect(); return; } const key = `${cap.clientWidth}|${cap.textContent}`; if (key === last) return; last = key; fit(); });
  ro.observe(cap); cap.querySelectorAll(":scope > span > b").forEach((b) => { new MutationObserver((_, mo) => { if (!cap.isConnected) { mo.disconnect(); return; } last = ""; fit(); }).observe(b, { childList: true, characterData: true, subtree: true }); });
}
// ───────────────────────── wiring ─────────────────────────
export function bindPost(g, el, m) {
  fitPhaseCaps(el);
  if (m?.you) setTimeout(() => g._vdAiKick?.(), 0); // v2.0.27 the AI themes: asked in the background, drawn when they arrive
  el.querySelectorAll("[data-pxtog]").forEach((b) => b.addEventListener("click", () => {
    const key = b.dataset.pxtog, box = b.closest(".px-fold"), body = box.querySelector(":scope > .px-fb"), open = body.hidden;
    body.hidden = !open; box.classList.toggle("open", open); b.setAttribute("aria-expanded", String(open));
    (g._pxOpen ||= new Set())[open ? "add" : "delete"](key);
  }));
  el.querySelectorAll("[data-pxpil]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.pxpil, on = b.getAttribute("aria-expanded") !== "true"; el.querySelectorAll("[data-pxpil]").forEach((x) => x.setAttribute("aria-expanded", "false")); el.querySelectorAll("[data-pxpb]").forEach((x) => { x.hidden = true; }); b.setAttribute("aria-expanded", String(on)); if (on) el.querySelector(`[data-pxpb="${k}"]`).hidden = false; }));
  el.querySelectorAll("[data-pxinfo]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); infoSheet(g, b.dataset.pxinfo); }));
  el.querySelectorAll(".qt-inf[data-inf]").forEach((d) => d.addEventListener("toggle", () => { (g._infOpen ||= {})[d.dataset.inf] = d.open; }));
  el.querySelectorAll("[data-pxnum]").forEach((b) => b.addEventListener("click", () => numbersSheet(g)));
  el.querySelectorAll("[data-pxq]").forEach((b) => b.addEventListener("click", () => { g._pxQual = b.dataset.pxq; g._rvTab = "moves"; g._rvDrawReview(); }));
  el.querySelectorAll("[data-pxqclear]").forEach((b) => b.addEventListener("click", () => { g._pxQual = null; g._rvDrawReview(); }));
  el.querySelectorAll("[data-pxtab]").forEach((b) => b.addEventListener("click", () => { g._rvTab = b.dataset.pxtab; g._rvDrawReview(); }));
  el.querySelectorAll("[data-pxstop]").forEach((b) => b.addEventListener("click", () => { const T = +b.dataset.pxstop; if (T > 0 && g._rcGoTurn && !(() => { try { return boardFor(g); } catch (_) { return null; } })()) return g._rcGoTurn(T, null, false); g._pxBoard?.(T); })); // v2.0.43 another island (no board view): a key moment opens that turn's step
  el.querySelectorAll("[data-pxboard]").forEach((b) => b.addEventListener("click", () => g._pxBoard?.(null)));
  el.querySelectorAll("[data-pxpractise]").forEach((b) => b.addEventListener("click", () => g._pxPractise?.()));
  el.querySelectorAll("[data-rvpl]").forEach((b) => b.addEventListener("click", () => g._rvOpenReview(+b.dataset.rvpl, { tab: "player" })));
  (g._pxOpen || new Set()).forEach((k) => { const box = el.querySelector(`[data-pxf="${k}"]`); if (box) { box.classList.add("open"); box.querySelector(":scope > .px-fb").hidden = false; box.querySelector(":scope > .px-fh").setAttribute("aria-expanded", "true"); } });
}
export { FAMILIES, FAMILY, PHASES, kindOf };
