// v1.99 Post-game UI, part 2: the Moves, Strategy and Luck tabs and the player page (see src/post-ui.js for the shared pieces and the Overview).
// Every number is a fact of the store (m.F, src/post-facts.js): this file asks for facts by id and never computes a displayed number.
import { esc, IC } from "./review-ui.js";
import { isNL } from "./i18n.js";
import { tr as atr } from "./review/analysis-text.js";
import { moveTerse, spotText } from "./post-text.js";
import { stdGeo } from "./lessons-geo.js";
import { boardMap, bindMap } from "./post-map.js";
import { qiIcon, qiOf, qLabel, deepCards } from "./post-ui.js";
import { pickGradeOf, seatGradeOf, starOf } from "./review/coach-rules.js";
import { qualityOf, normQuality } from "./review/coach-rules.js";
import { resIcon, cropSvg } from "./lessons-view.js";
import { RES_COLOR } from "./resources.js";
import { seatNm, rowWord, rowCls, humanNm, pl, nErr, spotTiles, scoredNote, pm, startAdvice, DOT_KEY, f, CLS_NAME, PHASE_NAME, PLAN_NAME, RES_KEY, rname, infoBtn, fold, ready, progressCard, bindPost, who, whose, takeText, numbersSheet, chipText, waterSubs, hooks, isThin, cards, card } from "./post-ui.js";
import { SRC_PARTS, FAMILY } from "./post-model.js";
import { luckRows, tableStore, startIsReason } from "./post-facts.js";
import { tableOf } from "./post-model.js";
import { inScope } from "./review/coach-rules.js";
import { movesBoard, bindMovesBoard, startBoard, startBoardPlain, bindStartBoard, RANK } from "./post-board.js";

const accWord = "Accuracy";
const SRC_NL = { road: "Langste weg", army: "Grootste riddermacht" }; // the glossary names of the two bonus score sources
const reconTable = (m) => { const X = m.F, row = (l, ref) => `<span>${l}</span><b>${X.n(ref)}</b>`; return `<div class="px-rc">${row("Decisions", "decisions")}${X.v("oneOption") > 0 ? row("Only one sensible option", "oneOption") : ""}${row("Scored", "scored")}${row("of which start picks", "startN")}${X.v("fam.out") > 0 ? `${row("of which outside this analysis", "fam.out")}` : ""}</div>`; };
const stepText = (m) => (m.you ? "Step through your moves" : f("Step through {y}’s moves", { y: esc(m.me.name) }));
function lkLabel(g, X, lab, q) {
  const nm = (z) => (z === g._rvPid && g._rvIsYou?.(z) ? "You" : g.players[z]?.isHuman ? humanNm(g.players[z].name, z, false) : esc(g.players[z]?.name || "Someone"));
  if (!lab) return "";
  if (lab.k === "dice" && lab.lost) return lab.rush ? X.ph("Rolled {n}, cards lost", { n: [lab.n] }) : X.ph("{x} rolled {n}, cards lost", { x: nm(lab.who), n: [lab.n] }); // a 7 this seat discarded on
  if (lab.k === "dice") return lab.rush ? X.ph("Rolled {n}", { n: [lab.n] }) : X.ph("{x} rolled {n}", { x: nm(lab.who), n: [lab.n] });
  if (lab.k === "steal") { const y = nm(lab.victim); return y === "You" ? f("{x} stole a card from you", { x: nm(lab.thief) }) : f("{x} stole a card from {y}", { x: nm(lab.thief), y }); }
  if (lab.k === "dev") return lab.vp ? f("{x} drew a point card", { x: nm(lab.who) }) : f("{x} drew a development card", { x: nm(lab.who) });
  void q; return "";
}
const when = (g, d) => (d.k === "setup" ? "Set-up" : f("Turn {n}", { n: d.t }));
export const mvText = (g, d) => {
  const nl = isNL(), lg = nl ? "nl" : "en", one = (l) => moveTerse(l, lg) || (nl ? "Zet" : "Move");
  const played = d.cls === "missed" ? (d.k === "end" ? (nl ? "Beurt beëindigd" : "Ended turn") : (nl ? "Geruild" : "Traded")) : one(d.x?.label);
  const parts = [played]; if (d.x?.best && !d.same) parts.push(...one(d.x.best.label).split(" → ").map((x, i) => (i === 0 ? low1(x) : x)));
  return parts.map((x) => (nl ? `<span data-i18n-skip>${esc(x)}</span>` : `<span>${esc(x)}</span>`)).join(" → ");
};
const low1 = (x) => x.charAt(0).toLowerCase() + x.slice(1);
/** w42 the family of a row (data-fam): its kind, with strong moves and close calls in one, Good (the Moves tiles: Good / Weaker / Real errors) */
const famOf = (m, d) => { const k = m.F.data.kind?.[d.i] || ""; return !k || k === "err" ? k : qualityOf(d) === "weak" ? "could" : "good"; };
const mvRow = (g, m, d, q = "all", word = "") => `<button type="button" class="px-mv" data-rvj="${d.i}" data-rvq="${q}" data-fam="${famOf(m, d)}"><span class="t">${qiOf(d, 18)}${when(g, d)}</span><span class="x"><span class="mt">${mvText(g, d)}</span><small><i class="px-cls c-${rowCls(m.F, d)}">${word || rowWord(m.F, d)}</i></small></span><span class="px-dp">${m.F.d(`mv.${d.i}.cost`)}${pm(m.F, d.i)}</span>${IC.chev}</button>`;

/** the rows of "All moves in order": forced moves of one turn in a row are one line; an out-of-scope move (robber, harbour, longest road) is scored, so it is never called forced */
const walkRows = (ds) => { const out = []; [...ds].sort((a, b) => a.i - b.i).forEach((d) => { const thin = d.cls === "triv" ? "triv" : d.k !== "setup" && !inScope(d) ? "out" : "", p = out[out.length - 1]; if (thin === "triv" && p?.thin === "triv" && p.d.t === d.t && p.d.k !== "setup" && d.k !== "setup") p.n += 1; else out.push({ d, n: 1, thin }); }); return out; };

// ───────────────────────── Moves ─────────────────────────
export function movesTab(g, ds, res, rv) {
  const r = ready(g, g._rvPid); if (!r.m) return { html: progressCard(g, g._rvPid) };
  const m = r.m, X = m.F;
  // ONE vocabulary: Real errors (the count every page shows) and Could be better (every other weaker move) are separate; strong and close calls as before
  // w42 three tiles in the classes of the Move quality table: Good (strong moves and close calls in one), Weaker, Real errors (Mistake + Blunder)
  const tiles = [["good", "row.good", "Good"], ["costly", "row.weak", "Weaker"], ["err", "fam.err", "Real errors"]].map(([k, ref, l]) => `<div class="px-fam f-${k}${k === "err" && !X.v("fam.err") ? " z" : ""}" data-famtile="${k === "costly" ? "could" : k}"><b>${X.n(ref)}</b><span>${l}</span></div>`).join("");
  const cap = X.cost?.capped ? `<p class="px-fn">${X.ph("Together the moves cannot cost more than the best win chance held ({w}).", { w: ["capNote"] })}</p>` : "";
  const head = `<section class="rv-card px-card"><div class="rv-gt"><b>${whose(m)} moves</b>${infoBtn("error")}</div><p class="px-l"><b>Moves in total</b> ${X.d("movesTotal")} ${(X.v("scored") ?? 99) < 5 ? "" : `· <b>${accWord} ${X.has(`acc:${m.pid}`) ? X.n(`acc:${m.pid}`) : "–"}</b>`}</p><p class="px-fn px-ms">${X.ph("Start picks {a} + moves {b}", { a: ["startCost"], b: ["moveCost"] })}</p>${cap}<div class="px-fams">${tiles}</div>${reconTable(m)}</section>`;
  const first = m.errs[0]?.i ?? m.ds[0]?.i;
  const go = m.ds.length ? `<button type="button" class="px-btn pri go" data-rvj="${first}" data-rvq="${m.errs.length ? "imp" : "all"}">${IC.step}<span class="gx"><span>${stepText(m)}</span>${m.errs.length ? `<small>${X.ph("{n} to look at", { n: ["errors"] })}</small>` : ""}</span></button>` : "";
  const { miss, rest, restLt1 } = X.data;
  const restHead = `<span class="px-fl">${restLt1 ? X.ph("{n} more moves costing under {l} each", { n: ["restN"], l: ["lim.small:-"] }) : X.ph("{n} more moves", { n: ["restN"] })}</span>`;
  const missCard = `<section class="rv-card px-card"><div class="rv-gt"><b>${m.errs.length ? "Real errors" : "Smallest losses"}</b><small>${m.errs.length ? "biggest first" : "no clear error"}</small></div><p class="px-fn">± = the move’s own margin: a gap under twice that is not an error.</p>${miss.length ? miss.map((d) => mvRow(g, m, d, "imp")).join("") : `<p class="px-l">No move cost win chance.</p>`}${rest.length ? fold("rest", restHead, rest.map((d) => mvRow(g, m, d)).join("")) : ""}</section>`;
  // "Best moves": the lead over the NEXT option (a lead, never a win chance); a move that wins the game is marked instead of given a lead
  const lead = (o) => (o.d.B >= 99 ? `<span class="px-lead win"><b>Winning move</b></span>` : X.lead(`lead.${o.d.i}`));
  const best = m.bestRows.length ? `<section class="rv-card px-card"><div class="rv-gt"><b>Best moves</b><small>lead = how much win chance the best move had over the next-best option</small></div>${m.bestRows.map((o) => `<button type="button" class="px-mv" data-rvj="${o.d.i}" data-rvq="all"><span class="t">${qiOf(o.d, 18)}${when(g, o.d)}</span><span class="x"><span class="mt">${mvText(g, o.d)}</span><small><i class="px-cls c-${rowCls(X, o.d)}">${rowWord(X, o.d)}</i></small></span><span class="px-dp">${lead(o)}</span>${IC.chev}</button>`).join("")}</section>` : "";
  // every decision in turn order, one row each; a forced move is a thin muted line, so the timeline is complete. A tap opens the step-through (Previous / Next / swipe) over ALL of them.
  const walk = m.ds.length ? `<section class="rv-card px-card px-walk"><div class="rv-gt"><b>All moves in order</b><small>tap one to step through</small></div>${walkRows(m.ds).map(({ d, n, thin }) => (thin ? `<button type="button" class="px-mv thin" data-rvj="${d.i}" data-rvq="walk"><span class="t">${when(g, d)}</span><span class="x"><small>${thin === "out" ? "only in the totals" : n > 1 ? "forced moves, not counted" : "forced, not counted"}</small></span>${IC.chev}</button>` : mvRow(g, m, d, "walk", d.k === "setup" ? (d.gp <= 2 ? "Good pick" : "Not the best spot") : ""))).join("")}</section>` : "";
  const Q = g._pxQual ? normQuality(g._pxQual) : null, qd = Q ? [...m.ds].filter((d) => qualityOf(d) === Q).sort((a, b) => a.i - b.i) : [];
  const qf = Q && qd.length ? `<section class="rv-card px-card px-qfc"><div class="px-qf">${qiIcon(Q, 24)}<b data-i18n-skip>${esc(qLabel(Q))}</b><span class="px-fn">${f("Showing {n} moves", { n: qd.length })}</span><button type="button" class="px-link" data-pxqclear>Show all moves</button></div>${qd.map((d) => mvRow(g, m, d, `q:${Q}`)).join("")}</section>` : "";
  // v2.0.41 the moves on the board (src/post-board.js), at the top (under the quality filter when one is on)
  const rowOf = (d) => mvRow(g, m, d, "walk", d.k === "setup" ? (d.gp <= 2 ? "Good pick" : "Not the best spot") : ""), board = card("movesboard", () => movesBoard(g, m, rowOf));
  return { html: `${qf}${board}${head}${go}${missCard}${best}${walk}`, bind: (el) => { bindPost(g, el, m); try { bindMovesBoard(g, el, m, rowOf); } catch (e) { console.error("moves board", e); } } };
}

// ───────────────────────── Strategy ─────────────────────────
const spotMix = (X, pre, s) => (s ? RES_KEY.filter((r) => s.dots?.[r] > 0).map((r) => `<span class="px-rs">${resIcon(r, rname(r))}<b>${X.n(`${pre}.dots.${r}`)}</b></span>`).join("") : "");
/** the tiles of a spot WITH the resource on each (icon + the name for screen readers): "Lumber 8" */
const tilesIc = (board, node) => { try { if (!board || node == null) return ""; const geo = stdGeo(); return geo.nodes[node].hx.map((h) => board[h]).filter((b) => b && b.num).map((b) => `<i class="px-tile ic" role="img" aria-label="${esc(rname(b.res))} ${b.num}" style="background:${RES_COLOR[b.res] || "#999"}">${resIcon(b.res)}<span>${b.num}</span></i>`).join(""); } catch (_) { return ""; } };
const spotView = (m, pre, node, spot, label) => tilesIc(m.board, node) || spotMix(m.F, pre, spot) || (label ? `<span data-i18n-skip>${esc(spotText(label) || "")}</span>` : "");
/** the key a start candidate has on the map and in its list row: "you" (the pick), "best" (the top spot when it is not the pick), else c<k> */
const mapKey = (c, k) => (c.played ? "you" : k === 0 ? "best" : `c${k}`);
/** v2.0.36 the pick's word: "Your pick" on your page, "Geelen’s pick" on another player's */
const pickWord = (m) => (m.you ? "Your pick" : f("{x}’s pick", { x: esc(m.me.name) }));
/** the two zoom insets of "Compare": your spot and the best spot, each with its win chance, dots and resources (all numbers are facts) */
function compareHtml(g, m, p, sl, top0, onTop) {
  const X = m.F, nn = p.n, nl = isNL(); if (!top0 || onTop || p.node == null || top0.node == null) return "";
  const num = (key) => { const k = sl.findIndex((c, j) => mapKey(c, j) === key); return k < 0 ? null : k + 1; };
  const inset = (role, node, label, key, ref, dref, spotLabel, col) => {
    const mp = boardMap(g, { i: p.i, markers: [{ key, role, f: { node }, label: null, rank: null }], you: m.pid, id: `z${nn}${key}`, zoom: true, live: false, label }); // (w49 no rank labels: the Start tab's only letters are the empty board's A..O)
    return `<div style="--c:${col}"><div class="bd-zoom">${mp}</div><b><span>${label}</span></b><span class="big">${X.n(ref)}</span>${dref ? ` <small>${X.ph("{n} pips", { n: [dref] })}</small>` : ""}<small class="px-spl" data-i18n-skip>${esc(spotText(spotLabel) || "")}</small></div>`;
  };
  const rb = X.slRef(nn, 0, p);
  const body = `<div class="bd-cmp">${inset("you", p.node, pickWord(m), "you", `pick${nn}.win`, p.spot ? `pick${nn}.dots` : null, p.label, "var(--p" + m.pid + ")")}${inset("best", top0.node, "Best free spot", "best", rb.win, top0.spot ? rb.dots : null, top0.label, "#F0B45C")}</div>`;
  return fold(`cmp${nn}`, `<span>${m.you ? "Compare your spot and the best spot" : f("Compare {x}’s spot and the best spot", { x: esc(m.me.name) })}</span>`, body, { cls: "px-cmp" });
}
/** one start pick's details (w45: folded under the pick's row on the Start board, opened by its "Top 5" button): the sentence, the top 5 spots (a tap lights the spot on the
 *  board), "Compare", what to take (every number a fact) */
function pickDetail(g, m, p) {
  const X = m.F, lg = isNL() ? "nl" : "en", nn = p.n, sl = p.shortlist || [], top0 = sl[0], onTop = !!top0?.played;
  const shown = sl.map((c, k) => [c, k]).filter(([c, k]) => k < 5 || c.played);
  // v2.0.41 the rows carry the Start board's rank labels ("1a" = the best spot for pick 1; your own pick in the seat colour) and its keys: a tap lights the spot on the board
  const rows = shown.map(([c, k]) => { const rf = X.slRef(nn, k, p), tag = c.played ? `<em class="px-you">${m.you ? "You" : "Pick"}</em>` : k === 0 ? `<em class="px-bst">Best</em>` : ""; const dv = c.played ? `<span class="px-sdv me">${m.you ? "you" : "pick"}</span>` : X.has(rf.dv) ? X.n(rf.dv, { cls: "px-sdv" }) : `<span class="px-sdv z">–</span>`; // w43 the difference with your pick on top, its win chance under it
    return `<button type="button" class="px-sl${c.played ? " me" : ""}${k === 0 && !c.played ? " bst" : ""}${c.node != null ? " sel" : ""}" data-sbk="${c.played ? `p${nn}` : `b${nn}${RANK[k] || ""}`}"${c.node != null ? ` data-node="${c.node}" data-sblab="${esc(c.played ? (m.you ? f("your pick {n}", { n: nn }) : f("pick {n}", { n: nn })) : f("free spot {n} on that turn", { n: k + 1 }))}"${X.has(rf.win) ? ` data-sbv="${Math.round(X.v(rf.win))}%"` : ""}` : ""} aria-pressed="false"><i class="px-rn ${c.played ? "me" : "gd"}"${c.played ? ` style="--c:var(--p${m.pid})"` : ""} aria-hidden="true">${k + 1}</i><span class="tg">${tag}</span><span class="mx">${spotView(m, `sl${nn}.${k}`, c.node, c.spot, c.label)}</span><span class="dt">${c.spot ? X.n(rf.dots) : ""}</span><b class="px-slv">${dv}${X.n(rf.win, { cls: "px-slw" })}</b></button>`; }).join("");
  const P = { n: nn, x: esc(m.me.name), y: `<span class="mx">${spotView(m, `pick${nn}`, p.node, p.spot, p.label)}</span>`, a: X.n(`pick${nn}.win`) };
  if (top0 && !onTop) { P.b = `<span class="mx">${spotView(m, `sl${nn}.0`, top0.node, top0.spot, top0.label)}</span>`; P.c = X.n(X.slRef(nn, 0, p).win); }
  const key = !top0 ? "s2.alone" : onTop ? "s2.top" : "s2.you", sent = atr(lg, m.you ? key : { "s2.you": "s2.3", "s2.top": "s2.top.3", "s2.alone": "s2.alone.3" }[key], P);
  const k2 = `su.p.${m.su?.picks?.find((q) => q.i === p.i)?.j}`, mg = X.has(`${k2}.margin`) ? `<p class="px-fn">${X.ph("Margin of this check: {s}", { s: [`${k2}.margin`] })}</p>` : "";
  return `<p class="px-vs" data-i18n-skip>${sent}</p>${mg}${rows ? `<div class="px-sls"><b class="px-slt">${m.you ? "Best 5 free spots on your turn" : "Best 5 free spots on that turn"}</b><p class="px-fn">tap a row: it lights up on the board</p><div class="px-slh"><span></span><span class="tg"></span><span class="mx"></span><span class="dt">Dots</span><b>Difference</b></div>${rows}</div>` : ""}${compareHtml(g, m, p, sl, top0, onTop)}${startAdvice(m, p)}`;
}
/** w45 a verdict chip of the Start tab: the Move quality icon and colour of its grade (null: grey, no class), a label and one number (a fact) */
const NEUTRAL = `<i class="qi q-none" style="--s:20px"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 12h9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></i>`;
const svChip = (key, grade, label, num, star = false) => `<span class="svd-c q-${grade || "none"}" data-svk="${key}" data-svq="${grade || "none"}">${grade ? qiIcon(grade, 20, star) : NEUTRAL}<span class="svd-q" data-i18n-skip>${esc(grade ? qLabel(star ? "star" : grade) : "")}</span><span class="svd-l">${label}</span>${num}</span>`;
/** the grades of the Start tab (one place: the verdict chips and the pick rows of the board read them) */
export function startGrades(m) {
  const X = m.F, fair = X.v("su.fair"), picks = (m.start?.picks || []).map((p) => { const d = m.ds.find((x) => x.i === p.i); return { p, d, q: d ? pickGradeOf(d) : null, star: d ? pickGradeOf(d) === "good" && starOf(d) : false }; });
  return { seat: X.has("su.seat") ? seatGradeOf(X.v("su.seat")) : null, after: X.has("su.after") && fin(fair) ? seatGradeOf(X.v("su.after") - fair) : null, picks };
}
const fin = (v) => typeof v === "number" && Number.isFinite(v);
/** w49 R6 the start verdict's sentence template: seat (strong | fair | weak), the picks good or costing {n} pp, the rest of the set-up (rk -1 cost {r} / +1 gave {r} back / 0 none).
 *  Every combination has its Dutch in src/i18n-nl-w49.js (built from the same parts). */
export function startSentence(seat, good, you, rk) {
  const S = { strong: ["Strong seat and good picks", "Strong seat, but "], fair: ["Ordinary seat and good picks", "Ordinary seat; "], weak: ["Weak seat, but good picks", "Weak seat, and "] }[seat];
  if (good) return `${S[0]}${rk < 0 ? "; the rest of the set-up cost {r}" : rk > 0 ? "; the rest of the set-up gave {r} back" : ""}.`;
  return `${S[1]}${you ? "your picks" : "the picks"} cost {n}${rk < 0 ? ", the rest of the set-up another {r}" : rk > 0 ? ", the rest of the set-up gave {r} back" : ""}.`;
}
/** w45 THE START VERDICT (top of the Start tab): graded chips with the Move quality icons and colours, then one short sentence.
 *    Seat & board: the win chance before the first pick (su.anchor) against the fair share (su.seat = anchor - fair), graded by coach-rules seatGradeOf (symmetric: +-3 neutral,
 *    +3..+10 Good, >= +10 Great, -3..-10 Weaker, <= -10 Mistake); every pick: its cost (pick<n>.cost) with its own Move quality class (coach-rules pickGradeOf); After set-up:
 *    su.after against the fair share, graded like the seat. Every number is a fact; the sum behind it is in "How does this add up" (setupSumCard). */
export function startVerdictCard(g, m) {
  const X = m.F, you = m.you, S = m.start; if (!X.has("su.anchor") || !X.has("su.fair")) return "";
  const G = startGrades(m);
  // w49 R3 each chip names its moment: the start position on your turn (its best free spot), the picks in win chance lost, after set-up
  const chips = [svChip("seat", G.seat, "Start position", `<small class="svd-fr">${you ? "on your turn" : "on their turn"}</small>${X.n("su.anchor")}`)];
  G.picks.forEach(({ p, q, star }) => { if (X.has(`pick${p.n}.cost`)) chips.push(svChip(`pick${p.n}`, q, f("Pick {n}", { n: p.n }), X.n(`pick${p.n}.cost`), star)); });
  // w49 R5 the chips add up: start position + the picks + the rest of the set-up (the others' picks, the re-check at your pick 2, the drift between estimates) = after set-up.
  // The rest is what the shown (whole) numbers leave, so the chain sums exactly; it differs from su.rest by at most the rounding of the picks.
  if (X.has("su.after")) {
    const shown = (ref) => Math.round(X.v(ref)), costs = G.picks.filter(({ p }) => X.has(`pick${p.n}.cost`)).map(({ p }) => shown(`pick${p.n}.cost`));
    X.put("su.chain", m.pid, "wcDelta", shown("su.after") - shown("su.anchor") - costs.reduce((a, b) => a + b, 0), "fact.setupRest", "review.setup");
    chips.push(svChip("rest", null, "Rest of set-up", X.n(`su.chain:${m.pid}`)));
    chips.push(svChip("after", G.after, "After set-up", X.n("su.after")));
  }
  // the sentence (<= 14 words): the seat in one word, then the picks: good, or what they cost (su.mine = startCost, the picks added up)
  const seatW = G.seat === "great" || G.seat === "good" ? "strong" : G.seat ? "weak" : "fair", allPicks = G.picks.length && G.picks.every((x) => x.q);
  const good = allPicks && G.picks.every((x) => x.q === "great" || x.q === "good") || (X.v("su.mine") ?? 0) > -2;
  // w49 R6 ONE sentence for the whole chain (<= 14 words): the seat, the picks, the rest of the set-up ("Strong seat, but your picks cost 8 pp, the rest of the set-up another 4.")
  const rv = X.has("su.chain") ? Math.round(X.v("su.chain")) : 0, rk = !rv ? 0 : rv < 0 ? -1 : 1;
  const tpl = allPicks ? startSentence(seatW, good, you, rk) : "", sv = {}; if (tpl.includes("{n}")) sv.n = ["su.mine", { abs: true }]; if (tpl.includes("{r}")) sv.r = ["su.chain", { abs: true }];
  const sent = !allPicks ? "" : X.ph(tpl, sv);
  // w49 R4 the card is the sentence and the chips; the plan and what each chip measures sit behind the (i)
  const defs = [S?.plan ? `<p class="px-fn svd-f">${f("Plan: {x}", { x: esc(PLAN_NAME[S.plan] || "") })}</p>` : "", `<p class="px-fn svd-f">${you ? "Start position: your win chance on your turn, just before your first pick." : "Start position: the win chance on their turn, just before the first pick."}</p>`, `<p class="px-fn svd-f">${you ? "Picks: win chance lost on your turn, against the best free spot." : "Picks: win chance lost on their turn, against the best free spot."}</p>`, `<p class="px-fn svd-f">${you ? "Rest of set-up: the others’ picks, a re-check of your pick 2, estimate drift." : "Rest of set-up: the other picks, a re-check of pick 2, estimate drift."}</p>`, `<p class="px-fn svd-f">${X.ph("After set-up: once everyone has placed. An equal chance is {b}.", { b: ["su.fair"] })}</p>`].join("");
  const inf = `<details class="su-inf svd-inf" data-inf="svd"${g._infOpen?.svd ? " open" : ""}><summary aria-label="${f("About the numbers")}">i</summary><div class="svd-fs">${defs}</div></details>`;
  return `<section class="rv-card px-card svd" data-svd><div class="rv-gt"><b>${you ? "Your start" : f("{x}’s start", { x: esc(m.me.name) })}</b></div><div class="svd-cs">${chips.join("")}</div><div class="svd-sw">${sent ? `<p class="svd-s" data-svs="${seatW}">${sent}</p>` : ""} ${inf}</div></section>`;
}
/** w45 "How does this add up" (folded, under the board): ONE sum that adds up exactly, in whole percent, every number a fact of the set-up line (src/post-facts.js setupFacts):
 *    before your first pick (su.anchor) + your picks (startCost = su.mine: the pick costs added up) + the re-check at your last pick (su.j2, with an (i)) + the others' picks and
 *    drift (su.rx, with an (i)) = after the set-up (su.after). su.j2 + su.rx = su.rest (the w43 rest; the w43b split at the others' picks between yours is gone: those steps
 *    telescope with the junctions after them, src/review/setup-line.js). */
export function setupSumCard(g, m) {
  const X = m.F, L = m.su, you = m.you;
  if (!L) return m.suWait ? `<section class="rv-card px-card px-sucard" data-su="wait"><div class="rv-gt"><b>Win chance through the set-up</b></div><p class="px-l">${X.ph("Start: fair share {b} for now (still computing: the set-up picks are being checked).", { b: ["fair"] })}</p></section>` : "";
  const own = L.picks.filter((p) => p.pid === m.pid); if (!own.length || !X.has("su.anchor")) return "";
  const choice = X.has("startCost") && X.v("startCost") === X.v("su.mine") ? "startCost" : "su.mine";
  const inf = (k, lab, txt) => `<details class="su-inf" data-suinf="${k}"><summary aria-label="${lab}">i</summary><p>${txt}</p></details>`;
  const row = (k, lab, v, sub = "") => `<div class="px-sur${k === "mine" ? " me" : ""}" data-sur="${k}"><span>${lab}</span>${v}${sub ? `<small>${sub}</small>` : ""}</div>`;
  const rows = [row("anchor", you ? "Before your first pick" : "Before the first pick", X.n("su.anchor"), L.early ? (you ? "your seat, the board and the picks before yours" : "the seat, the board and the picks before it") : (you ? "your seat and the board" : "the seat and the board")),
    row("mine", you ? "Your picks" : "The picks", X.d(choice), "each pick against the best free spot")];
  if (L.after != null) {
    if (X.has("su.j2")) rows.push(row("j2", `${you ? "Re-checked at your pick 2" : "Re-checked at pick 2"} ${inf("j2", "Why a re-check?", you ? "Your pick 2 was checked against the best free spot. The checks before it expected a second spot about as good as the one you took, so most of pick 2’s cost comes back here." : "Pick 2 was checked against the best free spot. The checks before it expected a second spot about as good as the one taken, so most of pick 2’s cost comes back here.")}`, X.d("su.j2")));
    rows.push(row("rx", `${you ? "The others’ picks and drift" : "The others’ picks and drift"} ${inf("rx", "What is in this line?", "The others’ picks after the first pick, plus the difference between the checks and the game line (two estimates of the same board that do not match exactly).")}`, X.d("su.rx")));
    rows.push(row("after", "= after the set-up", X.n("su.after")));
    const term = (ref) => `<span class="su-op">${(X.v(ref) ?? 0) < 0 ? "−" : "+"}</span> ${X.n(ref, { abs: true, bare: true })}`; // (the sign is the operator: "38% − 27 + 16 − 3 = 24%")
    const eq = [X.n("su.anchor"), term(choice), X.has("su.j2") ? term("su.j2") : "", term("su.rx"), `= ${X.n("su.after")}`].filter(Boolean).join(" ");
    rows.push(`<p class="px-fn px-eq su-eq" data-sur="eq">${eq}</p>`);
  } else rows.push(`<p class="px-fn">${X.ph("After the set-up: still computing (the win chance line is not ready yet). Last measured right after the set-up picks: {a}.", { a: ["su.last"] })}</p>`);
  return `<section class="rv-card px-card px-sucard su-sum" data-su="1">${fold("susum", `<span>How is this worked out</span>`, `<p class="px-fn">in percentage points</p>${rows.join("")}`, { cls: "su-fold" })}</section>`;
}
export function startTab(g, ds, rv) {
  const r = ready(g, g._rvPid), det = (m) => (p) => { try { return pickDetail(g, m, p); } catch (e) { console.error("pick detail", e); return ""; } };
  const sb = (m) => { try { return startBoard(g, m, g._rvPid, m ? det(m) : null) || startBoardPlain(g, g._rvPid); } catch (e) { console.error("review card startboard", e); return startBoardPlain(g, g._rvPid); } }, sbind = (el, m) => { try { bindStartBoard(g, el, m, m ? det(m) : null); } catch (e) { console.error("start board", e); } };
  if (!r.m) return { html: `${sb(null)}${progressCard(g, g._rvPid)}`, bind: (el) => sbind(el, null) }; // v2.0.41 the picks show before the check has a model
  const m = r.m, safe = (fn, nm) => { try { return fn(g, m); } catch (e) { console.error(nm, e); return ""; } };
  const top = safe(startVerdictCard, "start verdict"), sum = safe(setupSumCard, "setup sum"); // w45 verdict on top, the board with one row per pick, the sum folded
  const none = m.start?.picks?.length ? "" : `<section class="rv-card px-card"><div class="rv-gt"><b>Start</b></div><p class="px-l">No start picks were checked.</p></section>`;
  return { html: `${top}${sb(m)}${sum}${none}`, bind: (el) => { sbind(el, m); bindPost(g, el, m); bindMap(el); } };
}
/** Strategy keeps one line that points to the Start tab (the start content lives there only) */
function startLink(g, m) { return m.start?.picks?.length ? `<button type="button" class="rv-card px-card px-tz" data-pxtab="start"><b>Start</b><span>${m.you ? "Your start picks, the best spots and the board are on the Start tab." : f("{x}’s start picks, the best spots and the board are on the Start tab.", { x: esc(m.me.name) })}</span>${IC.chev}</button>` : ""; }
/** the Overview card: the best and the worst moves (the same rows and facts as the Moves tab) and the four counts */
hooks.moves = (g, m) => {
  const X = m.F; if (isThin(m) || !m.ds.length) return "";
  const best = (m.bestRows || []).slice(0, 3), worst = (X.data.miss || []).slice(0, 3);
  const lead = (o) => (o.d.B >= 99 ? `<span class="px-lead win"><b>Winning move</b></span>` : X.lead(`lead.${o.d.i}`));
  const tiles = [["good", "fam.good", "Good moves"], ["costly", "fam.could", "Weaker moves"], ["err", "fam.err", "Real errors"]].map(([k, ref, l]) => `<div class="px-fam f-${k}${k === "err" && !X.v("fam.err") ? " z" : ""}"><b>${X.n(ref)}</b><span>${l}</span></div>`).join("");
  const bl = best.map((o) => `<button type="button" class="px-mv" data-rvj="${o.d.i}" data-rvq="all"><span class="t">${qiOf(o.d, 18)}${when(g, o.d)}</span><span class="x"><span class="mt">${mvText(g, o.d)}</span><small><i class="px-cls c-${rowCls(X, o.d)}">${rowWord(X, o.d)}</i></small></span><span class="px-dp">${lead(o)}</span>${IC.chev}</button>`).join("");
  const wl = worst.map((d) => mvRow(g, m, d, "imp")).join("");
  return `<section class="rv-card px-card px-ym"><div class="rv-gt"><b>${whose(m)} moves</b><small>${X.ph("{n} of {n2} decisions scored", { n: ["scored"], n2: ["decisions"] })}</small></div>${bl ? `<div class="px-ymh"><b>Best moves</b><small>lead = how much win chance the best move had over the next-best option</small></div>${bl}` : ""}${wl ? `<div class="px-ymh"><b>Worst moves</b><small>win chance given up, biggest first</small></div>${wl}` : ""}<button type="button" class="px-link" data-pxtab="moves">All moves in order${IC.chev}</button></section>`;
};
function lesson3(g, m) {
  const X = m.F, rules = m.lesson3 || [];
  const rows = rules.map((r) => `<div class="px-rule"><div class="rh"><b>${esc(PHASE_NAME[r.phase])}</b><small>${f("turns {n}–{n2}", { n: r.from, n2: r.to })}</small>${X.d(`rule.${r.phase}.cost`)}</div>${m.you ? `<p class="px-l" data-i18n-skip>${esc(r.text)}</p>` : ""}<div class="px-ccs">${r.chips.map((c, j) => `<button type="button" class="px-cc" data-rvj="${c.i}" data-rvq="imp">${chipText(m, r, c, j)} · <span>${f("Turn {n}", { n: c.turn })}</span>${c.ck !== "rule.pts.chip" && X.has(`rule.${r.phase}.pts.${j}`) ? ` · ${X.ph("{n} of {n2} visible points", { n: [`rule.${r.phase}.pts.${j}`], n2: ["target:-"] })}` : ""}</button>`).join("")}</div></div>`).join("");
  const recon = `<p class="px-fn">${X.v("errCost") === 0 ? X.ph("No phase error. The moves in total ({c}) are the start picks and small moves.", { c: ["movesTotal"] }) : X.ph("Real errors {a} + start picks {b} + other moves {o} = moves in total {c}", { a: ["errCost"], b: ["startCost"], o: ["otherCost"], c: ["movesTotal"] })}</p>`;
  return `<section class="rv-card px-card px-l3"><div class="rv-gt"><b>Phase rules</b></div>${rows || `<p class="px-l">No phase rule was broken.</p>`}${recon}</section>`;
}
function teaser(g, m) { const X = m.F; return `<button type="button" class="rv-card px-card px-tz" data-pxtab="moves"><b>Real errors</b><span>${m.errs.length ? pl(X, "errors", "{n} real error · see it on the Moves tab", "{n} real errors · see them on the Moves tab") : "No clear error in this game"}</span>${IC.chev}</button>`; }

function tempoCard(g, m) {
  const tp = m.tempo; if (!tp) return "";
  const X = m.F, rng = (p) => (p.empty ? "–" : `${X.n(`ph.${p.k}.from:-`)}–${X.n(`ph.${p.k}.to:-`)}`);
  const hid = !!X.data.tempoHidden, head = `<div class="px-tg hd${hid ? " hid" : ""}"><span></span><b>Start</b>${tp.phases.map((p) => `<b>${esc(PHASE_NAME[p.k])}<small>${rng(p)}</small></b>`).join("")}${hid ? `<b class="hp" title="Hidden points">Hidden</b>` : ""}</div>`;
  const rows = tp.rows.map((r) => { const s = m.seats[r.id]; return `<div class="px-tg pc-${r.id}${hid ? " hid" : ""}"><span class="nm">${g._av(s.p, "rt-av")}</span><span class="c st"><b>${X.n(`tempo.start:${r.id}`)}</b></span>${tp.phases.map((p, k) => `<span class="c"><i style="--w:${Math.round((r.gains[k] / tp.max) * 100)}%"></i><b>${X.n(`tempo.${p.k}:${r.id}`, { plus: true })}</b></span>`).join("")}${hid ? `<span class="c hp"><b>${X.v(`tempo.hidden:${r.id}`) > 0 ? X.n(`tempo.hidden:${r.id}`, { plus: true }) : "–"}</b></span>` : ""}</div>`; }).join("");
  return `<section class="rv-card px-card"><div class="rv-gt"><b>Tempo</b><small>${hid ? "points per phase · start + phases + hidden points = final" : "points per phase · start + phases = final"}</small></div>${head}${rows}</section>`;
}
function glyphs(rowsB, T, id) {
  const W = 300, X = (t) => 6 + (t / Math.max(1, T)) * (W - 14);
  const g = (rowsB[id] || []).map(([t, k], i) => {
    const x = X(t).toFixed(1);
    if (k === "r") return `<rect x="${(+x - 3).toFixed(1)}" y="9" width="6" height="2.4" class="r"/>`;
    if (k === "s") return `<path d="M${(+x - 4).toFixed(1)} 13V7L${x} 3L${(+x + 4).toFixed(1)} 7V13Z" class="s"/>`;
    if (k === "c") return `<path d="M${(+x - 5).toFixed(1)} 16V6L${(+x - 1).toFixed(1)} 2L${(+x + 2).toFixed(1)} 6H${(+x + 6).toFixed(1)}V16Z" class="c"/>`;
    return `<rect x="${(+x - 2.5).toFixed(1)}" y="14" width="5" height="6" rx="1" class="d"/>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} 22" class="px-bt" role="img" aria-label="${esc(f("{n} builds", { n: (rowsB[id] || []).length }))}"><line x1="4" x2="${W - 4}" y1="11" y2="11" class="ax"/>${g}</svg>`;
}
function buildCard(g, m) {
  const B = m.builds; if (!B) return "";
  const rows = g.players.map((p) => `<div class="px-brow pc-${p.id}">${g._av(p, "rt-av")}${glyphs(B.rows, B.T, p.id)}</div>`).join("");
  const leg = `<div class="px-leg"><span><svg viewBox="0 0 10 10"><path d="M1 9V4L5 1L9 4V9Z" class="s"/></svg>Settlement</span><span><svg viewBox="0 0 10 10"><path d="M1 9V3L4 1L6 3H9V9Z" class="c"/></svg>City</span><span><svg viewBox="0 0 10 10"><rect x="1" y="4" width="8" height="2.4" class="r"/></svg>Road</span><span><svg viewBox="0 0 10 10"><rect x="2.5" y="1.5" width="5" height="7" rx="1" class="d"/></svg>Card</span></div>`;
  return `<section class="rv-card px-card px-bld"><div class="rv-gt"><b>Build timeline</b><small>${f("turns {n}–{n2}", { n: 1, n2: B.T })}</small></div>${rows}${leg}</section>`;
}
function incomeCard(g, m) {
  const X = m.F, I = m.income; if (!I || !I.some((r) => r.tot)) return "";
  const mx = Math.max(1, ...I.map((r) => r.tot));
  const rows = I.map((r) => `<div class="px-irow pc-${r.id}">${g._av(m.seats[r.id].p, "rt-av")}<span class="stk" style="--w:${Math.round((r.tot / mx) * 100)}%">${r.res.map((v, k) => (v ? `<i style="flex:${v} 1 0;background:${RES_COLOR[RES_KEY[k]] || "#999"}" title="${esc(rname(RES_KEY[k]))} ${v}"></i>` : "")).join("")}</span><b>${X.n(`inc.tot:${r.id}`)}</b></div>`).join("");
  const leg = `<div class="px-leg">${RES_KEY.map((k) => `<span>${resIcon(k, rname(k))}${esc(rname(k))}</span>`).join("")}</div>`;
  return `<section class="rv-card px-card"><div class="rv-gt"><b>Income per resource</b><small>cards the board paid</small></div>${rows}${leg}</section>`;
}
function measuresCard(g, m) {
  const X = m.F, M = m.measures; if (!M?.length) return "";
  const rows = M.map((r) => `<div class="px-mr"><span>${esc(r.label)}</span><b class="${!r.neutral && r.mine >= r.best ? "top" : ""}">${X.n(`meas.${r.k}:${m.pid}`)}</b><b>${X.n(`measBest.${r.k}`)}</b>${r.neutral ? "<b></b>" : X.d(`measDiff.${r.k}`, { signed: true })}</div>`).join("");
  return `<section class="rv-card px-card"><div class="rv-gt"><b>${f("{x} vs the best other player", { x: m.you ? "You" : esc(m.me.name) })}</b></div><p class="px-fn">Each row is compared with the other player who had the most, never with an average.</p><p class="px-fn">Trades are only counted, not judged.</p><div class="px-mr hd"><span></span><b>${m.you ? "You" : esc(m.me.name)}</b><b>Best other</b><b></b></div>${rows}</section>`;
}
function rivalCard(g, m) {
  const X = m.F, R = m.rival; if (!R) return "";
  return `<section class="rv-card px-card px-rival"><div class="rv-gt"><b>Rival</b><small>${esc(PHASE_NAME[R.k])} · ${f("turns {n}–{n2}", { n: R.from, n2: R.to })}</small></div><p class="px-l" data-i18n-skip>${(() => { const lg = isNL() ? "nl" : "en", cl = (nm, ref) => `${nm} ${atr(lg, X.v(ref) < 0 ? "wf.rv.lost" : "wf.rv.gained")} ${X.n(ref)} ${atr(lg, Math.abs(Math.round(X.v(ref))) === 1 ? "wf.pt.one" : "wf.pt.many")}`; return `${cl(seatNm(m, R.rid), "rival.theirs")} ${atr(lg, "wf.rv.here")}, ${cl(seatNm(m, m.pid), "rival.mine")}.`; })()}</p>
    <div class="px-rv"><span class="pc-${R.rid}">${g._av(m.seats[R.rid].p, "rt-av")}<b>${X.n("rival.theirs", { plus: true })}</b><small>${X.ph("{n} builds", { n: ["rival.theirBuilds"] })}</small></span><span class="pc-${m.pid}">${g._av(m.me, "rt-av")}<b>${X.n("rival.mine", { plus: true })}</b><small>${X.ph("{n} builds", { n: ["rival.myBuilds"] })}</small></span></div></section>`;
}
function planCard(g, m) {
  const X = m.F, M = m.measures || [];
  const chips = [];
  M.forEach((r) => { if (r.mark) chips.push({ up: r.mark === "up", label: r.label, k: r.k }); });
  if (!chips.length) return "";
  const ch = (c) => `<span class="px-wh ${c.up ? "up" : "dn"}"><i aria-hidden="true">${c.up ? "▲" : "▼"}</i><span>${esc(c.label)}</span> <b>${X.ph("{a}, best other {b}", { a: [`meas.${c.k}:${m.pid}`], b: [`measBest.${c.k}`] })}</b></span>`;
  const up = chips.filter((c) => c.up), dn = chips.filter((c) => !c.up);
  const name = { city: "Cities first", expansion: "Expansion first", mixed: "Mixed" }[m.start?.plan] || "Your plan";
  return `<section class="rv-card px-card px-plan2"><div class="rv-gt"><b>${f("Plan: {x}", { x: name })}</b><small>${X.ph("{n} best · {k} lowest", { n: ["planUp"], k: ["planDn"] })}</small></div>${up.length ? `<div class="px-whr"><small>WORKED</small>${up.map(ch).join("")}</div>` : ""}${dn.length ? `<div class="px-whr"><small>HURT</small>${dn.map(ch).join("")}</div>` : ""}</section>`;
}
function scoreCard(g, m) {
  const X = m.F, M = m.measures; if (!M?.length) return "";
  const heads = m.seats.map((s) => `<span class="pc-${s.id}${s.id === m.pid ? " me" : ""}">${g._av(s.p, "rt-av")}</span>`).join("");
  // ▲ on every best value of the row (ties too), ▼ on every lowest, written IN the cell; a row where everybody is equal has neither
  const rows = M.map((r) => `<div class="px-sr"><span>${esc(r.label)}</span>${r.vals.map((v, i) => { const hi = !r.neutral && r.best !== r.low && v === r.best, lo = !r.neutral && r.best !== r.low && v === r.low; return `<b class="pc-${i}${hi ? " top" : ""}${lo ? " low" : ""}"${hi ? ' data-mk="up"' : lo ? ' data-mk="dn"' : ""}>${hi ? `<i class="u" aria-hidden="true">▲</i>` : lo ? `<i class="d" aria-hidden="true">▼</i>` : ""}${X.n(`meas.${r.k}:${i}`)}<em class="rk">${X.n(`rank.${r.k}:${i}`, { ord: true })}</em></b>`; }).join("")}</div>`).join("");
  return `<section class="rv-card px-card px-sc2" style="--n:${m.seats.length}"><div class="rv-gt"><b>Scorecard</b><small>▲ highest, ▼ lowest · place in grey</small></div><div class="px-sr hd"><span></span>${heads}</div>${rows}<p class="px-fn">Only within this game. Trades are only counted, not judged.</p></section>`;
}
// a game with too few scored moves: the Overview carries the Strategy numbers (the same cards and facts): you against the best other player, and who gained points where
hooks.thin = (g, m) => `${measuresCard(g, m)}${tempoCard(g, m)}${rivalCard(g, m)}`;
export function strategyTab(g, ds, rv) {
  const r = ready(g, g._rvPid); if (!r.m) return { html: progressCard(g, g._rvPid) };
  const m = r.m;
  return { html: cards([["plan", () => planCard(g, m)], ["teaser", () => teaser(g, m)], ["startLink", () => startLink(g, m)], ["lesson3", () => lesson3(g, m)], ["tempo", () => tempoCard(g, m)], ["rival", () => rivalCard(g, m)], ["build", () => buildCard(g, m)], ["income", () => incomeCard(g, m)], ["score", () => scoreCard(g, m)], ...deepCards(g, m)]), bind: (el) => { try { bindPost(g, el, m); } catch (e) { console.error("review bind", e); } } };
}

// ───────────────────────── Luck ─────────────────────────
export function luckTab(g, ds) {
  const R = g._rv, LK = g._lkState(), pid = g._rvPid;
  if (LK.na) return { html: `<section class="rv-card px-card"><div class="rv-gt"><b>Luck</b></div><p class="px-l">Luck in win chance is not available for this game: not enough of its rolls were recorded (for example a game played before recording started).</p></section>` };
  if (!LK.done || LK.cover < 0.9) return { html: `<section class="rv-card px-card"><div class="rv-gt"><b>Luck</b></div>${(() => { try { return g._rvTableProg(R, LK) || ""; } catch (_) { return ""; } })() || `<p class="px-l">The luck check has not finished yet.</p>`}</section>` };
  const r = ready(g, pid), m = r.m;
  const U = (g._pxLuck ||= { unit: "win", pid: null });
  if (U.pid == null || !g.players[U.pid]) U.pid = pid;
  const seats = m ? m.seats : null; if (!seats) return { html: progressCard(g, pid) };
  const X = m.F, cardsOk = seats.every((s) => s.cards != null), unit = U.unit === "cards" && cardsOk ? "cards" : "win";
  const ref = (s) => (unit === "cards" ? `cards:${s.id}` : `luck:${s.id}`), val = (s) => X.v(ref(s)), sorted = [...seats].sort((a, b) => (val(b) ?? -1e9) - (val(a) ?? -1e9));
  const mx = Math.max(5, ...seats.map((s) => Math.abs(val(s) ?? 0)));
  const bar = (v) => `<i class="px-zb"><i class="${v >= 0 ? "up" : "dn"}" style="${v < 0 ? "right" : "left"}:50%;width:${Math.min(50, (Math.abs(v) / mx) * 50).toFixed(1)}%"></i></i>`;
  const rows = sorted.map((s) => `<button type="button" class="px-lk pc-${s.id}${s.id === U.pid ? " on" : ""}" data-pxlk="${s.id}" aria-pressed="${s.id === U.pid}">${g._av(s.p, "rt-av")}<span class="nm">${s.you ? "You" : esc(s.name)}</span>${bar(val(s) ?? 0)}${X.d(ref(s))}</button>`).join("");
  const seg = `<div class="px-seg" role="group" aria-label="Unit"><button type="button" class="${unit === "win" ? "on" : ""}" aria-pressed="${unit === "win"}" data-pxunit="win">Win chance</button>${cardsOk ? `<button type="button" class="${unit === "cards" ? "on" : ""}" aria-pressed="${unit === "cards"}" data-pxunit="cards">Cards</button>` : ""}</div>`;
  const head = `<section class="rv-card px-card"><div class="rv-gt"><b>Luck per player</b>${seg}</div>${rows}<p class="px-fn">Each player has an own estimate (seat order, rolls, steals, card draws).</p></section>`;
  // events of the chosen player
  const q = U.pid, cards = unit === "cards", showOthers = !!U.others, L = luckRows(X, g, m, q, unit, showOthers), SHOW = 8;
  const whenT = (t) => { const mm = /^[TB](\d+)$/.exec(String(t || "")); return mm ? f("Turn {n}", { n: mm[1] }) : esc(t || ""); };
  const evRow = (G, sub = false) => `<div class="px-ev${sub ? " sub" : ""}"><span class="t">${whenT(G.t)}</span><span class="x"><span class="ln">${lkLabel(g, X, G.lab, q)}</span></span>${X.d(G.id, { word: G.inCards })}</div>`;
  const seatRow = L.seatId ? `<div class="px-ev"><span class="t">start</span><span class="x">Seat order</span>${X.d(L.seatId)}</div>` : "";
  const othBtn = L.othN ? `<button type="button" class="px-ev px-eg" data-pxothers aria-expanded="${showOthers}"><span class="t"></span><span class="x"><b>${X.ph(showOthers ? "Hide {n} rolls" : "Show {n} rolls", { n: [L.nOthRef] })}</b>${L.bigO ? `<small><span>biggest</span> ${X.n(L.bigO.id, { word: cards })} · ${whenT(L.bigO.t)}</small>` : ""}</span>${X.d(L.othSum, { word: cards })}</button>` : "";
  const own = q === pid && m.you, sub = own ? "Your seat, rolls and cards" : f("{x}’s seat, rolls and cards", { x: esc(g.players[q].name) });
  const totalPill = L.total ? X.d(L.total, { word: cards }) : "";
  const evs = `<section class="rv-card px-card"><div class="rv-gt"><b>${own ? "Your luck" : f("{x}’s luck", { x: esc(g.players[q].name) })}</b><small>${cards ? "cards above or below expected" : "win chance, biggest first"}</small></div><p class="px-fn">${cards ? "Every roll, steal and card changes your win chance." : "What each event did to your win chance; a steal against an average card."}</p><div class="px-sh">${sub}</div>${seatRow}${L.big.slice(0, SHOW).map((G) => evRow(G)).join("")}${L.big.length > SHOW ? fold("lkmore", `<span>${pl(X, L.moreRef, "{n} more turn", "{n} more turns")}</span>`, L.big.slice(SHOW).map((G) => evRow(G)).join("")) : ""}${L.small.length ? fold("lksmall", `<span>${pl(X, L.smallRef, "{n} turn with almost no effect", "{n} turns with almost no effect")}</span>`, L.small.map((G) => evRow(G)).join("")) : ""}<div class="px-sh">Other players’ rolls</div><p class="px-fn">Every roll, steal and card changes your win chance.</p>${othBtn}${L.oth.map((G) => evRow(G, true)).join("")}<div class="px-ev tot"><span class="t"></span><span class="x"><b>Total</b>${cards ? "<small>dice only</small>" : ""}</span>${totalPill}</div></section>`;
  return { html: `${head}${evs}`, bind: (el) => {
    bindPost(g, el, m);
    el.querySelectorAll("[data-pxlk]").forEach((b) => b.addEventListener("click", () => { U.pid = +b.dataset.pxlk; g._rvDrawReview(); }));
    el.querySelector("[data-pxothers]")?.addEventListener("click", () => { U.others = !U.others; g._rvDrawReview(); });
    el.querySelectorAll("[data-pxunit]").forEach((b) => b.addEventListener("click", () => { U.unit = b.dataset.pxunit; g._rvDrawReview(); }));
  } };
}

/** "Why won / lost" on the player page: the parts the headline carries (best or costliest own move, the start picks, the luck), one row each, from the same facts as the waterfall */
function whyCard(g, m, p) {
  const X = m.F, P = X.data.head, lg = isNL() ? "nl" : "en", at = (k, v) => atr(lg, k, v), sk = (x) => `<span data-i18n-skip>${x}</span>`, subs = waterSubs(m);
  const won = g.winner === p, side = won ? 1 : -1;
  // rows: the parts that go with the result first, the ones that went against it after, worded "Despite: …"
  const rows = [];
  const add = (key, ref, text, tail = "") => { const v = X.v(ref) ?? 0, against = v !== 0 && Math.sign(v) !== side; rows.push({ against, html: `<div class="px-wr"><b>${sk(at(against ? `${key}.d` : key))}${tail}</b><span>${text || ""}</span>${X.d(ref)}</div>` }); };
  if (P?.own?.k === "best") add("w.own.won", `mom.${P.own.S}.move`, f("Turn {n}", { n: P.own.T }));
  else if (X.data.wf?.miss) { const d = X.data.wf.miss; add("w.own.lost", `mv.${d.i}.cost`, mvText(g, d), ` <small class="px-tn">${f("Turn {n}", { n: d.t })}</small>`); }
  const picks = m.start?.picks?.length;
  // v2.0.32 startCost is what the picks gave up against the best picks found (a counterfactual): it is a reason ("Start pick" / "Despite: start pick") only when the start really was behind
  // (post-facts.js startIsReason / startBehind: the verdict's own start part). With a start at the fair share it is a neutral row after the others, labelled as a comparison with best play.
  if (picks) { if (startIsReason(g, m.pid, m.A, X.v("startCost") ?? 0)) add("w.start", "startCost", subs.start); else rows.push({ against: false, neutral: true, html: `<div class="px-wr px-wn"><b>${sk(at("w.start.n"))}</b><span>${subs.start}</span>${X.d("startCost")}</div>` }); }
  else rows.push({ against: false, html: `<div class="px-wr"><b>${sk(at("w.start"))}</b><span>${sk(at("w.nostart"))}</span></div>` });
  if (X.has("luck")) add("w.luck", "luck", subs.luck);
  const rank = (r) => (r.neutral ? 2 : r.against ? 1 : 0); rows.sort((a, c) => rank(a) - rank(c));
  return `<section class="rv-card px-card"><div class="rv-gt"><b>${won ? "Why won" : "Why lost"}</b>${infoBtn("error")}</div>${rows.map((r) => r.html).join("")}</section>`;
}
// ───────────────────────── player page ─────────────────────────
export function playerTab(g, ds, rv, prov) {
  const pid = g._rvPid, p = g.players[pid], r = ready(g, pid), X0 = r.m ? r.m.F : tableStore(g, tableOf(g));
  const bar = `<div class="rv-bar pp-bar"><button type="button" class="rv-btn" data-rvt="game" data-rvpp="1" aria-label="Back to the game">${IC.back}</button>${g._av(p, "rt-av")}<div><h3>${g._rvIsYou(pid) ? "You" : esc(p.name)}</h3><small>${pl(X0, `pts:${pid}`, "{n} point", "{n} points")}${g.winner === p ? " · winner" : ""}</small></div><button type="button" class="rv-btn rv-i" data-rvinfo aria-label="About this review">${IC.info}</button></div>`;
  if (!r.m) return { bar, html: progressCard(g, pid) };
  const m = r.m, s = m.seat, X = m.F, src = s.src;
  const you = m.you;
  const pips = (() => { if (!src) return ""; const seq = []; SRC_PARTS.forEach(([k], q) => { for (let i = 0; i < (src[k] || 0); i += 1) seq.push(q); }); const total = Math.max(g.winPoints || 10, seq.length); return `<div class="px-pips" role="img" aria-label="${esc(f("{n} points", { n: s.pts }))}">${Array.from({ length: total }, (_, i) => `<i class="${i < seq.length ? `on s${seq[i]}` : ""}"></i>`).join("")}</div>`; })();
  const rows = src ? SRC_PARTS.filter(([k]) => src[k] > 0).map(([k, l]) => `<div class="px-pr"><i class="s${SRC_PARTS.findIndex(([z]) => z === k)}"></i><span${isNL() && SRC_NL[k] ? " data-i18n-skip" : ""}>${isNL() && SRC_NL[k] ? SRC_NL[k] : l}</span><b>${pl(X, `src.${k}:${pid}`, "{n} point", "{n} points")}</b></div>`).join("") : "";
  const why = whyCard(g, m, p);
  const pts = src ? `<section class="rv-card px-card rsc pp-pts pc-${pid}"><div class="rv-gt"><b>Points</b><small>${pl(X, `pts:${pid}`, "{n} point", "{n} points")}</small></div>${pips}<div class="px-prs">${rows}</div></section>` : "";
  const acc = `<section class="rv-card px-card"><div class="rv-gt"><b>${accWord}</b></div><div class="px-big">${isThin(m) ? `<small class="px-few">${atr(isNL() ? "nl" : "en", "c.few").replace(/\{n\}/, X.n("scored"))}</small>` : `<b>${X.has(`acc:${pid}`) ? X.n(`acc:${pid}`) : "–"}</b>`}<small>Moves in total</small>${X.d("movesTotal")}</div><i class="px-meter"><i class="dot" style="left:${Math.max(0, Math.min(100, m.sum.acc ?? 0))}%"></i></i><div class="px-scale"><span>0</span><span>50</span><span>100</span></div></section>`;
  const luck = `<section class="rv-card px-card"><div class="rv-gt"><b>Luck</b></div><div class="px-big">${X.has("luck") ? X.d("luck") : `<b>–</b>`}<small>win chance from luck</small></div>${X.has(`cards:${pid}`) ? `<p class="px-fn">${X.ph("Counted in cards instead: {x} from dice against expected", { x: [`cards:${pid}`, { signed: true, word: true }] })}</p>` : ""}</section>`;
  const errs = `<section class="rv-card px-card"><div class="rv-gt"><b>${you ? "Where it could be better" : "Their real errors"}</b><small>${nErr(X)}</small></div>${m.errs.length ? m.errs.slice(0, 5).map((d) => mvRow(g, m, d, "imp")).join("") : `<p class="px-l">No clear mistake.</p>`}</section>`;
  const go = m.ds.length ? `<button type="button" class="px-btn pri go" data-rvj="${m.errs[0]?.i ?? m.ds[0].i}" data-rvq="${m.errs.length ? "imp" : "all"}">${IC.step}${stepText(m)}</button>` : "";
  const num = `<button type="button" class="px-btn" data-pxnum>Numbers</button>`;
  return { bar, html: `${why}${pts}${acc}${luck}${errs}${go}${num}`, bind: (el) => bindPost(g, el, m) };
}
export { numbersSheet, who, takeText };
