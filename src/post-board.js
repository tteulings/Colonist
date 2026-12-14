// v2.0.41 The two OVERVIEW BOARDS of the post-game review, both on the whole-board renderer of src/post-map.js (boardMap with o.fit: the whole island fits the phone width,
// any map: Island, 5-6 players, Seafarers with ships, Lake, Random shapes):
//   movesBoard  (Moves tab, top card): the reviewed player's set-up picks and later builds on the board at the end of the game, each with its move verdict (the Move quality icons and
//               colours, coach-rules qualityOf); a Weaker / Mistake / Blunder move with a better spot elsewhere shows that spot faintly (gold, dashed). A start row on the same card:
//               the start picks' verdict, the win chance after the set-up against the fair share, the picks' cost against best play and every pick's own verdict: the Start tab's own
//               facts, nothing new is computed. Badges that would overlap are nudged apart (a thin leader line back to their spot), so every badge keeps a tap target of its own.
//   startBoard  (Start tab, top card): the board right after the set-up with every set-up pick of the player (in the seat colour, with its road or ship) and the best spots the
//               review found for each pick (gold), always visible; the picks show at once, the best spots as the check reaches them. Every spot is labelled by its RANK in the
//               review's shortlist: "1a" = the best spot for pick 1, "1b" the next; the player's own pick carries its rank too ("1b" in the seat colour), so no rank looks missing.
//               The pick cards' "Top 5 spots" rows below use the same labels and light their spot on this board.
// Presentation only: every number is a fact of the store (m.F). Taps: a mark <-> its row (and the Moves list below); the selection lives on the game object, so a redraw while the
// review is still computing (the whole tab is drawn again) keeps it. The board is laid out for its MEASURED width (g._fitW, measured after the first draw; a different width redraws the card once).
import { esc, IC } from "./review-ui.js";
import { boardMap, startRoad, GOLD } from "./post-map.js";
import { qiIcon, qLabel, QGLYPH, f, humanNm } from "./post-ui.js";
import { QUALITY, qualityOf, starOf, pickGradeOf } from "./review/coach-rules.js";
import { startHard, startGood, VD_WORDS } from "./review/verdict.js";
import { isNL } from "./i18n.js";
import { estSpots } from "./review/analysis-facts.js";
import { createBoardLink, visRect } from "./board-link.js"; // w48 the chart <-> board link (scrub, board tap, chip tap)

const f1 = (v) => (+v).toFixed(1);
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const LOC = (x) => !!x && (x.node != null || x.city != null || x.edge != null);
const atKey = (x) => (x.edge != null ? `e${x.edge}` : `n${x.city ?? x.node}`);
const GHOST = new Set(["weak", "mistake", "blunder"]);
const TAP = 24; // px: the smallest distance between two badge centres on screen (each badge keeps a 24 px tap circle of its own)

// ───────────────────────── the board's width ─────────────────────────
/** the px width the board is drawn at: the measured width of an earlier draw at this viewport width (g._fitW), else an estimate from the scroller (the card's margins and padding, the -6px bleed) */
export function fitPx(g) {
  const vw = typeof innerWidth === "number" ? innerWidth : 360, c = g._fitW;
  if (c && c.vw === vw && c.w > 0) return c.w;
  let w = 0; try { w = g._rvEl?.querySelector(".rv-scroll")?.clientWidth || g._rvEl?.clientWidth || 0; } catch (_) { w = 0; }
  if (!w) w = vw;
  return Math.max(240, Math.min(w - 20, 460) - 20 - 24 + 12);
}
/** after a draw: measure the board as drawn; true when it was laid out for another width (the caller draws the card again, once: the next draw uses the measured width) */
function measured(g, card) {
  const sv = card.querySelector(".px-map.fit svg"); if (!sv) return false;
  const w = Math.round(sv.getBoundingClientRect().width); if (!(w > 0)) return false; // (not on screen)
  const vw = typeof innerWidth === "number" ? innerWidth : 360, used = +card.dataset.fit || 0;
  g._fitW = { vw, w };
  return Math.abs(w - used) > 2;
}
const at = (ctx, x) => { if (x.edge != null) { const e = ctx.edgeEnds(x.edge); return [(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2, e]; } const p = ctx.nodeP(x.city ?? x.node); return [p[0], p[1], null]; };

// ───────────────────────── Moves: the moves on the board ─────────────────────────
/** the decisions the board marks: { marks: [d] (a verdict and a spot), ghosts: [d] (a better spot elsewhere) } */
export function movesMarks(m) {
  const ds = [...(m?.ds || [])].sort((a, b) => a.i - b.i);
  const marks = ds.filter((d) => d.k !== "robber" && qualityOf(d) && LOC(d.x?.focus));
  const ghosts = ds.filter((d) => d.k !== "robber" && GHOST.has(qualityOf(d)) && !d.same && LOC(d.x?.best?.focus) && (!LOC(d.x?.focus) || atKey(d.x.best.focus) !== atKey(d.x.focus)));
  return { marks, ghosts };
}
/** collision avoidance: the badges (b: { ax, ay, x, y }) are pushed apart until their centres are at least D apart and clear of the fixed discs (the number tokens, the better spots:
 *  { x, y, r }), each staying as near its own spot as it can (a weak pull back, at most `max` away). Deterministic (the same board gives the same layout). */
export function spread(bs, fixed, D, max) {
  const pull = (w) => bs.forEach((a) => { a.x += (a.ax - a.x) * w; a.y += (a.ay - a.y) * w; const dx = a.x - a.ax, dy = a.y - a.ay, d = Math.hypot(dx, dy); if (d > max) { a.x = a.ax + (dx / d) * max; a.y = a.ay + (dy / d) * max; } });
  const pairs = () => { let n = 0; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], b = bs[j]; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d >= D - 0.01) continue;
    if (d < 0.01) { const t = (j * 2.399) % (2 * Math.PI); dx = Math.cos(t); dy = Math.sin(t); d = 1; } // (two badges on one spot: a fixed angle per index)
    const p = (D - d) / 2 + 0.05; a.x -= (dx / d) * p; a.y -= (dy / d) * p; b.x += (dx / d) * p; b.y += (dy / d) * p; n++;
  } return n; };
  const clear = () => { let n = 0; bs.forEach((a) => fixed.forEach((o) => { const dx = a.x - o.x, dy = a.y - o.y, d = Math.hypot(dx, dy) || 0.01; if (d < o.r) { a.x = o.x + (dx / d) * o.r; a.y = o.y + (dy / d) * o.r; n++; } })); return n; };
  for (let it = 0; it < 120; it++) { if (it < 80) pull(0.04); const n = clear() + pairs(); if (!n) break; } // (the badges' own distance last: two badges never overlap, a token or a pill may be grazed in a crowd)
  return bs;
}
function movesOverlay(ctx, marks, ghosts, sel, g) {
  const k = ctx.k || 1, rN = 9.5 / k, rE = 7.6 / k, sw = 1.6 / k, D = TAP / k, out = [], lines = [];
  const gpos = ghosts.map((d) => { const x = d.x.best.focus, [cx, cy, e] = at(ctx, x); return { d, x, cx, cy, e }; });
  gpos.forEach(({ d, x, cx, cy, e }) => {
    const on = sel === d.i ? " on" : "";
    ctx.grow(cx, cy, 14 / k);
    const body = e ? `<line x1="${f1(e[0][0] - cx)}" y1="${f1(e[0][1] - cy)}" x2="${f1(e[1][0] - cx)}" y2="${f1(e[1][1] - cy)}" stroke="${GOLD}" stroke-width="${f1(6 / k)}" stroke-linecap="round" stroke-dasharray="${f1(4 / k)} ${f1(3 / k)}"/>`
      : `<circle r="${f1(rN * 1.05)}" fill="${GOLD}" fill-opacity=".3" stroke="${GOLD}" stroke-width="${f1(2.2 / k)}" stroke-dasharray="${f1(4 / k)} ${f1(3 / k)}"/>`;
    out.push(`<g class="mbg${on}" data-mbk="${d.i}" data-mbghost="${d.i}" data-at="${atKey(x)}" transform="translate(${f1(cx)},${f1(cy)})"><circle class="hit" r="${f1(12 / k)}" fill="transparent"/><circle class="rg" r="${f1(rN + 4 / k)}" fill="none"/>${body}</g>`);
  });
  // the badges: start on their spot (several on one spot side by side), then spread apart; the number tokens and the better spots stay clear
  const bs = marks.map((d) => { const [x0, y0] = at(ctx, d.x.focus), r = d.x.focus.edge != null ? rE : rN; return { d, r, ax: x0, ay: y0, x: x0, y: y0 }; });
  const same = new Map(); bs.forEach((b) => { const key = atKey(b.d.x.focus); same.set(key, [...(same.get(key) || []), b]); });
  same.forEach((list) => list.forEach((b, j) => { b.x += (j - (list.length - 1) / 2) * D; }));
  const z = ctx.z || 1, tokR = 11.5 * z;
  const fixed = [...(ctx.geo?.hexes || []).filter((h) => h.number).map((h) => { const p = ctx.hexP(h.id); return p ? { x: p[0], y: p[1] + (z - 1) * 4, r: tokR + rN * 0.8 } : null; }).filter(Boolean),
    ...(ctx.pills || []).map((o) => ({ x: o.x, y: o.y, r: o.r + rN })), ...gpos.filter((p) => !p.e).map((p) => ({ x: p.cx, y: p.cy, r: D }))];
  spread(bs, fixed, D, 2.6 * D);
  bs.forEach(({ d, r, ax, ay, x: cx, y: cy }) => {
    const q = qualityOf(d), st = starOf(d), on = sel === d.i ? " on" : "", far = Math.hypot(cx - ax, cy - ay) > r * 0.9;
    ctx.grow(cx, cy, D / 2 + 2 / k);
    if (far) lines.push(`<g class="mbl" aria-hidden="true"><line x1="${f1(ax)}" y1="${f1(ay)}" x2="${f1(cx)}" y2="${f1(cy)}" stroke="var(--q-${q})" stroke-width="${f1(2 / k)}" stroke-linecap="round"/><circle cx="${f1(ax)}" cy="${f1(ay)}" r="${f1(2.6 / k)}" fill="var(--q-${q})" stroke="#fff" stroke-width="${f1(1 / k)}"/></g>`);
    const when = d.k === "setup" ? "Set-up" : f("Turn {n}", { n: d.t });
    out.push(`<g class="mbk q-${q}${on}" data-mbk="${d.i}" data-q="${q}"${st ? ' data-star="1"' : ""} data-at="${atKey(d.x.focus)}" transform="translate(${f1(cx)},${f1(cy)})" tabindex="0" role="button" aria-label="${esc(`${when}: ${qLabel(st ? "star" : q)}`)}"><circle class="hit" r="${f1(D / 2)}" fill="transparent"/><circle class="rg" r="${f1(r + 3.4 / k)}" fill="none"/><circle r="${f1(r)}" fill="var(--q-${q})" stroke="#fff" stroke-width="${f1(sw)}"/><g transform="translate(${f1(-r)},${f1(-r)}) scale(${(2 * r / 24).toFixed(3)})" style="color:var(--q-ink)">${QGLYPH[st ? "star" : q]}</g></g>`);
  });
  void g; return lines.join("") + out.join("");
}
/** the start row: the start picks' verdict (the worst Move quality of the picks: the same icons as the list), the win chance after the set-up against the fair share, before any pick,
 *  the picks' cost against best play (startCost), every pick (the Start tab's own facts and its "Good pick" rule), and the why-verdict's own start theme when it fires: the same rule as
 *  the Overview (src/review/verdict.js startHard / startGood: the start part AND the win chance after the set-up against the fair share, START_MARGIN), so the tag and the verdict agree. */
function startRow(g, m) {
  const X = m.F, S = m.start, F = X.v("su.fair") ?? X.v("fair"), part = X.has("su.start") ? X.v("su.start") : null, lg = isNL() ? "nl" : "en";
  const pd = (S?.picks || []).map((p) => ({ p, d: m.ds.find((x) => x.i === p.i) })), qs = pd.map(({ d }) => (d ? qualityOf(d) : null)).filter(Boolean);
  const worst = qs.length && qs.length === pd.length ? QUALITY[Math.max(...qs.map((q) => QUALITY.indexOf(q)))] : null;
  const after = X.has("su.after") ? ["su.after", "su.fair"] : X.has("vd.after") && X.has("fair") ? ["vd.after", "fair"] : null;
  const A = after ? X.v(after[0]) : null, Fs = after ? X.v(after[1]) : null;
  const theme = startTheme(part, F, A, Fs);
  const tag = theme ? ` <span class="mb-vt ${theme === "strong" ? "up" : "dn"}" data-i18n-skip>${esc(VD_WORDS[lg].th[theme].t)}</span>` : "";
  const head = worst ? `<p class="mb-sth"><span class="mb-sv">${qiIcon(worst, 18)}<b>Start picks:</b> <span data-i18n-skip>${esc(qLabel(worst))}</span></span>${tag}</p>` : `<p class="mb-sth"><span class="mb-sv"><b>Start picks:</b> <span>still computing</span></span></p>`;
  const line = after ? `<p class="mb-sl">${X.ph("{a} after the set-up (fair share {b})", { a: [after[0]], b: [after[1]] })}</p>` : X.has("su.fair") ? `<p class="mb-sl">${X.ph("fair share {b} for now", { b: ["su.fair"] })}</p>` : "";
  const fn = X.has("startCost") ? `<p class="px-fn">${X.has("su.anchor") && after ? X.ph(m.you ? "{a} before your first pick · picks {c} vs best" : "{a} before the first pick · picks {c} vs best", { a: ["su.anchor"], c: ["startCost"] }) : X.ph("picks {c} vs best", { c: ["startCost"] })}</p>` : "";
  const picks = pd.map(({ p, d }) => { const q = d ? qualityOf(d) : null, good = p.followed || p.shortlist?.[0]?.played; return `<button type="button" class="mb-pc" data-mbsel="${p.i}" aria-pressed="false">${q ? qiIcon(q, 18, starOf(d)) : ""}<b>${f("Pick {n}", { n: p.n })}</b>${good ? "" : X.d(`pick${p.n}.cost`)}</button>`; }).join("");
  void g; return `<div class="mb-st" data-mbstart${theme ? ` data-mbtheme="${theme}"` : ""}>${head}${line}${fn}${picks ? `<div class="mb-pcs">${picks}</div>` : ""}</div>`;
}
/** the start theme shown in the start row: the verdict's own rule, and only when the box's own line (after vs the fair share) says the same */
export function startTheme(part, F, after, fair) {
  if (part == null || !fin(F)) return null;
  const shown = fin(after) && fin(fair);
  if (!shown) return null;
  return startGood(part, fair, after) ? "strong" : startHard(part, fair, after) ? "start" : null;
}
/** the Moves tab's top card. rowOf(d): the html of the move's row (post-tabs mvRow), shown under the board for the selected mark */
export function movesBoard(g, m, rowOf) {
  const pid = m.pid, { marks, ghosts } = movesMarks(m), S = (g._mbSel ||= {}), sel = S.pid === pid ? S.i : null;
  const ev = g.stats?.ev || [], fit = fitPx(g);
  const map = boardMap(g, { upto: ev.length, fit, dim: pid, always: true, id: "mb", label: f("{x} moves on the board, each marked with its verdict", { x: m.you ? "Your" : esc(m.me.name) + "’s" }), overlay: (ctx) => movesOverlay(ctx, marks, ghosts, sel, g) });
  // w42 a starred Good mark (clearly the best) is counted in its own legend entry "Good ★", the other Good marks under "Good": every mark in one entry
  const cnt = {}; marks.forEach((d) => { const q = starOf(d) ? "star" : qualityOf(d); cnt[q] = (cnt[q] || 0) + 1; });
  const LEG = ["great", "star", ...QUALITY.filter((q) => q !== "great")];
  LEG.forEach((q) => { if (cnt[q]) m.F.put(`mb.${q}`, pid, "count", cnt[q], "fact.mbMarks", "board marks"); }); // the legend's counts: the marks on the board per quality (facts, like every number on screen)
  const lg = `<div class="mb-lg" data-mblg>${LEG.filter((q) => cnt[q]).map((q) => `<span data-mbq="${q}">${q === "star" ? qiIcon("good", 16, true) : qiIcon(q, 16)}${m.F.n(`mb.${q}`)}<span data-i18n-skip>${esc(qLabel(q))}</span></span>`).join("")}${ghosts.length ? `<span class="gh"><i class="mb-gh" aria-hidden="true"></i>Better spot</span>` : ""}</div>`;
  const all = [...new Map([...marks, ...ghosts].map((d) => [d.i, d])).values()].sort((a, b) => a.i - b.i);
  const rows = all.map((d) => `<div class="mb-row" data-mbrow="${d.i}"${d.i === sel ? "" : " hidden"}>${rowOf(d).replace(/ data-rvj="/g, ' data-mbgo="').replace(/ data-rvq="[^"]*"/g, "").replace(/ data-fam="[^"]*"/g, "")}<button type="button" class="px-link mb-find" data-mbfind="${d.i}">Find it in the list${IC.chev}</button></div>`).join("");
  const live = (() => { try { return g._rvReviewComplete(pid) ? "" : `<p class="px-fn mb-live">Still checking: more marks appear as moves are checked.</p>`; } catch (_) { return ""; } })();
  return `<section class="rv-card px-card px-mb bd-card" data-mbcard="${pid}" data-fit="${fit}"><div class="rv-gt"><b>${m.you ? "Your moves on the board" : f("{x}’s moves on the board", { x: esc(m.me.name) })}</b><small>tap a mark</small></div>${startRow(g, m)}${map || ""}${lg}${live}<div class="mb-rows">${rows}</div></section>`;
}
export function bindMovesBoard(g, el, m, rowOf) {
  const card = el.querySelector("[data-mbcard]"); if (!card) return;
  if (rowOf && measured(g, card)) { const t = document.createElement("div"); t.innerHTML = movesBoard(g, m, rowOf); const nc = t.firstElementChild; if (nc) { card.replaceWith(nc); bindMovesBoard(g, el, m, null); return; } }
  const pid = m.pid;
  const set = (i) => {
    const cur = (g._mbSel ||= {}), off = cur.pid === pid && cur.i === i; g._mbSel = off ? {} : { pid, i };
    card.querySelectorAll("[data-mbk].on, [data-mbsel].on").forEach((e) => { e.classList.remove("on"); if (e.hasAttribute("data-mbsel")) e.setAttribute("aria-pressed", "false"); });
    card.querySelectorAll("[data-mbrow]").forEach((r) => { r.hidden = off || +r.dataset.mbrow !== i; });
    if (off) return;
    card.querySelectorAll(`[data-mbk="${i}"], [data-mbsel="${i}"]`).forEach((e) => { e.classList.add("on"); if (e.hasAttribute("data-mbsel")) e.setAttribute("aria-pressed", "true"); });
  };
  card.querySelectorAll("[data-mbk]").forEach((k) => { k.addEventListener("click", (e) => { e.stopPropagation(); set(+k.dataset.mbk); }); k.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set(+k.dataset.mbk); } }); });
  card.querySelectorAll("[data-mbsel]").forEach((b) => b.addEventListener("click", () => set(+b.dataset.mbsel)));
  const S = g._mbSel; if (S?.pid === pid && S.i != null) card.querySelectorAll(`[data-mbsel="${S.i}"]`).forEach((e) => { e.classList.add("on"); e.setAttribute("aria-pressed", "true"); });
  card.querySelectorAll("[data-mbgo]").forEach((b) => b.addEventListener("click", () => { const i = +b.dataset.mbgo; g._mbSel = { pid, i }; g._rvQ = "walk"; g._rvEnterStep?.(i); })); // (the row under the board opens the step-through, as the list does)
  card.querySelectorAll("[data-mbfind]").forEach((b) => b.addEventListener("click", () => {
    const i = b.dataset.mbfind, row = el.querySelector(`.px-walk [data-rvj="${i}"]`) || el.querySelector(`[data-rvj="${i}"]`); if (!row) return;
    row.scrollIntoView({ block: "center", behavior: "smooth" }); row.classList.remove("mb-hl"); void row.offsetWidth; row.classList.add("mb-hl"); setTimeout(() => row.classList.remove("mb-hl"), 2400);
  }));
  // the other way round: a move opened from the list (the step-through) is the board's selection when the tab comes back
  if (!el._mbList) { el._mbList = true; el.addEventListener("click", (e) => { const b = e.target.closest?.("[data-rvj]"); if (!b || b.closest("[data-mbcard]")) return; const c = el.querySelector("[data-mbcard]"); if (c?.querySelector(`[data-mbk="${b.dataset.rvj}"]`)) g._mbSel = { pid: +c.dataset.mbcard, i: +b.dataset.rvj }; }, true); }
}

// ───────────────────────── Start: the picks and the best spots ─────────────────────────
export const RANK = "abcdefghijkl"; // (w47 a model-first check races up to 12 spots: ranks 7 to 12 are g to l)
/** the set-up picks of a seat from the recorded decisions (known before any check): [{ n, i, node, road }] */
export function setupPicks(g, pid) {
  const recs = g._rv?.recs || [], out = [];
  recs.forEach((r, i) => { if (r?.k === "setup" && r.pid === pid && r.a?.n != null) out.push({ n: out.length + 1, i, node: r.a.n, road: startRoad(g, i) }); });
  return out;
}
/** per pick: its reviewed start pick (m.start.picks, matched by the decision), the top 3 spots of its shortlist (sl), the rest of the shortlist (more: ranks 4 to 6, drawn only when
 *  their row is tapped) and the rank of the player's own pick in the shortlist (rk: 0 = the best; null when it is not on the shortlist or there is no check yet) */
export function startSpots(g, m, pid) {
  return setupPicks(g, pid).map((p) => {
    const sp = m?.start?.picks?.find((q) => q.i === p.i) || null, all = (sp?.shortlist || []).map((c, k) => ({ ...c, k }));
    const own = all.findIndex((c) => c.played);
    // w47 ext: the other free spots of the chart, drawn on the board only while lit: the raced spots past the shortlist (exact, ranks 7 to 12) and the spots the
    // review did not race (the model's estimate, key e<pick>-<node>, label ~)
    // (w48 under All the pick itself can rank past the shortlist: it stays on the chart, key p<n>, with its own token on the board)
    // (past rank 12 there is no letter: key x<pick>-<node>, label its rank)
    const ext = [...(sp?.raced || []).slice(all.length).map((c, j) => { const k = all.length + j, ok = k < RANK.length; return { ...c, k, key: c.played ? `p${p.n}` : ok ? `b${p.n}${RANK[k]}` : `x${p.n}-${c.node}`, label: ok ? rankLabel(p.n, k) : String(k + 1) }; }),
      ...(sp?.est || []).map((c) => ({ ...c, key: `e${p.n}-${c.node}`, label: String(rankAll(sp, c)) }))];
    return { ...p, sp, sl: all.slice(0, 3), more: all.slice(3).filter((c) => !c.played), ext, rk: own < 0 ? null : own };
  });
}
/** w47 the rank (1 = the best) of a spot among ALL spots of a pick: the raced ones (exact) and the estimates, by win chance (a tie: exact first, then by node) */
export function rankAll(sp, c) {
  const all = [...(sp?.raced || []).map((q) => ({ ...q, est: false })), ...(sp?.est || [])].sort((a, b) => (b.win ?? -1) - (a.win ?? -1) || (a.est ? 1 : 0) - (b.est ? 1 : 0) || (a.node ?? 0) - (b.node ?? 0));
  return all.findIndex((q) => q.node === c.node && !!q.est === !!c.est) + 1;
}
/** the label of a spot of pick n at rank k: "1a" (the best), "1b", ... */
export const rankLabel = (n, k) => `${n}${RANK[k] || ""}`;
function startOverlay(ctx, P, pid, D = []) {
  const k = ctx.k || 1, used = new Map(), out = [], seat = `var(--p${pid}, #888)`;
  const place = (node) => { const n = used.get(node) || 0; used.set(node, n + 1); const [x, y] = ctx.nodeP(node); return [x + n * 17 / k, y - n * 13 / k]; };
  const tok = (key, node, label, best, ring, extra = false) => {
    const [cx, cy] = place(node), h = 21 / k, w = (label.length > 1 ? 31 : 22) / k, fs = 13 / k; ctx.grow(cx, cy, w / 2 + 6 / k);
    const shape = best ? `<rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" fill="${GOLD}" stroke="#fff" stroke-width="${f1(1.8 / k)}"/>`
      : label.length > 1 ? `<rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" fill="${seat}" stroke="var(--p${pid}-line, #fff)" stroke-width="${f1(2 / k)}"/>`
      : `<circle r="${f1(h / 2)}" fill="${seat}" stroke="var(--p${pid}-line, #fff)" stroke-width="${f1(2 / k)}"/>`;
    const rg = ring ? `<rect x="${f1(-w / 2 - 3.2 / k)}" y="${f1(-h / 2 - 3.2 / k)}" width="${f1(w + 6.4 / k)}" height="${f1(h + 6.4 / k)}" rx="${f1(h / 2 + 3.2 / k)}" fill="none" stroke="${GOLD}" stroke-width="${f1(3.2 / k)}"/>` : "";
    return `<g class="sbk ${best ? "best" : "me"}${ring ? " isbest" : ""}${extra ? " xtra" : ""}" data-sbk="${key}" data-node="${node}" transform="translate(${f1(cx)},${f1(cy)})"${extra ? "" : ` tabindex="0" role="button"`} aria-label="${esc(label)}"><circle class="hit" r="${f1(14 / k)}" fill="transparent"/><circle class="rg" r="${f1(w / 2 + 5 / k)}" fill="none"/>${rg}${shape}<text y="${f1(fs * 0.36)}" text-anchor="middle" font-size="${f1(fs)}" font-weight="800" fill="${best ? "#3a2a08" : "#fff"}" font-family="Inter,sans-serif">${esc(label)}</text></g>`;
  };
  const best = [], mine = [], xtra = [];
  P.forEach((p) => {
    mine.push(tok(`p${p.n}`, p.node, p.rk != null ? rankLabel(p.n, p.rk) : String(p.n), false, p.rk === 0));
    p.sl.forEach((c) => { if (!c.played && c.node != null) best.push(tok(`b${p.n}${RANK[c.k]}`, c.node, rankLabel(p.n, c.k), true, false)); });
    p.more.forEach((c) => { if (c.node != null) xtra.push(tok(`b${p.n}${RANK[c.k]}`, c.node, rankLabel(p.n, c.k), true, false, true)); });
    (p.ext || []).forEach((c) => { if (c.node != null && !c.played) xtra.push(tok(c.key, c.node, c.label, true, false, true)); });
  });
  // w47 a ring per draft pick (key d<g>, shown only while its chip of the turn order is lit: a spot no column shows, e.g. taken before your pick)
  const dft = D.map((d) => { const [cx, cy] = ctx.nodeP(d.node); return `<g class="sbk xtra dft" data-sbk="d${d.g}" data-node="${d.node}" transform="translate(${f1(cx)},${f1(cy)})" style="--c:var(--p${d.pid}, #888)"><circle class="rg" r="${f1(17 / k)}" fill="none"/></g>`; }).join("");
  // w48 R4 the other seats' picks: a small token in their colour with which of their picks it was (1 / 2), as the dots of the chart (not a tap: their spot lights from the chart)
  const kn = new Map(), oth = D.map((d) => { const n = (kn.get(d.pid) || 0) + 1; kn.set(d.pid, n); if (d.pid === pid) return ""; const [cx, cy] = place(d.node), r = 9 / k;
    return `<g class="sbo" aria-hidden="true" transform="translate(${f1(cx)},${f1(cy)})"><circle r="${f1(r)}" fill="var(--p${d.pid}, #888)" stroke="var(--p${d.pid}-line, #fff)" stroke-width="${f1(1.8 / k)}"/><text y="${f1(4.4 / k)}" text-anchor="middle" font-size="${f1(12.5 / k)}" font-weight="800" fill="#fff">${n}</text></g>`; }).join("");
  // w48 every land node's position, for the chart <-> board link (src/board-link.js posMap): any spot can be lit, not only the ones with a token
  const pos = landNodes(ctx.geo).map((n) => { const [x, y] = ctx.nodeP(n.id); return `${n.id}:${f1(x)},${f1(y)}`; }).join(";");
  return `<g data-blpos="${pos}"></g>` + dft + oth + xtra.join("") + best.join("") + mine.join(""); // (your picks on top; ranks 4 to 6 only while their row or bar is lit)
}
// ───────────────────────── w45 the spots chart: every checked spot of the player's picks, ranked by win chance, linked to the board ─────────────────────────
/** the set-up picks of ALL seats in draft (snake) order: [{ g (1..2n, the pick number of the draft), pid, node, i (0-based draft index), ri (the record index) }] */
export function draftOrder(g) {
  const out = []; (g._rv?.recs || []).forEach((r, ri) => { if (r?.k === "setup" && r.a?.n != null) out.push({ g: out.length + 1, pid: r.pid, node: r.a.n, i: out.length, ri }); });
  return out;
}
/** w48 the land nodes of the board (a settlement can stand there: a land hex next to it) */
export function landNodes(geo) {
  if (!geo?.nodes) return [];
  const H = new Map(geo.hexes.map((h) => [h.id, h]));
  return geo.nodes.filter((n) => n.adjacentHexes.some((h) => { const x = H.get(h); return x && x.resource && x.resource !== "sea"; }));
}
/** the free legal settlement spots right before draft pick gi (0-based), as a Set of node ids: a land node, not taken, no taken neighbour (the distance rule). null for a rule
 *  set with its own set-up filter (Seafarers: the main island only), where this set would not be the engine's */
export function freeSet(g, D, gi) {
  const geo = g.geometry; if (!geo?.nodes || g.rules?.setupFilter) return null;
  const taken = new Set(D.slice(0, gi).map((d) => d.node));
  return new Set(landNodes(geo).filter((n) => !taken.has(n.id) && !n.neighbors.some((b) => taken.has(b))).map((n) => n.id));
}
export function freeSpots(g, D, gi) { const s = freeSet(g, D, gi); return s ? s.size : null; }
const pc = (w) => Math.round(w * 1000) / 10; // (a fraction: percent, one decimal kept; the facts show whole percent)
/** The chart's model: its VIEWS, one per step of the set-up (w48):
 *   "s"   Start: the opening race (rv.open, Start spots: All), every spot of the empty board raced for the first picker (exact). When the person picks first, their pick 1 is the start.
 *   "<n>" the person's own pick n (m.start.picks): the spots checked at that pick (exact: under All every free spot) and, under Fast, the model's estimate of the rest (light).
 *   "d<g>" a bot's draft pick g: NOT raced over every spot. Its free spots by the OPENING ranking (an estimate for this pick, light; the bot's spot in its colour), plus the
 *         bot's own model-first check (chosen / best). Without an opening: the bot's model-first check itself (raced exact, the rest the model's estimate).
 *  Per column: its board key, its label, the fact of its win chance and who took the spot in the draft (seat + draft pick). */
export function spotChartModel(g, m, P) {
  const X = m?.F; if (!X) return null;
  const D = draftOrder(g), byNode = new Map(D.map((d) => [d.node, d])), views = [], took = (n) => (n != null ? byNode.get(n) || null : null);
  const R = g._rv, rv = R?.revs?.[m.pid], op = rv?.open && D.length && rv.open.i === D[0].ri && rv.open.spots?.length ? rv.open : null;
  const name = (q) => { const n = g.players[q]?.name || ""; return g.players[q]?.isHuman && !(q === m.pid && m.you) && (!n || n === "You" || n === "Jij") ? humanNm(null, q) : n; }; // (w48 R1 the human on somebody else's page: their colour, never "you")
  const sorted = (bars) => bars.sort((a, b) => b.v - a.v || (a.est ? 1 : 0) - (b.est ? 1 : 0) || a.k - b.k || (a.node ?? 0) - (b.node ?? 0));
  // the opening (Start): exact, the first picker's view
  const opBars = op ? op.spots.map(([node, w]) => { const id = `so.${node}`; X.put(id, op.pid, "wc", pc(w), "fact.scOpen", "review.opening"); return { node, ref: `${id}:${op.pid}`, v: pc(w) }; }) : [];
  if (op) {
    const bars = sorted(opBars.map((b) => ({ ...b, k: 0, key: b.node === op.node ? `o${b.node}c` : `o${b.node}`, own: b.node === op.node, seat: op.pid, est: false, took: took(b.node) })));
    views.push({ id: "s", kind: "start", seat: op.pid, gpick: 1, chosen: op.node, bars, who: name(op.pid) });
  }
  // the person's own picks
  P.forEach((p) => {
    if (!p.sp?.shortlist?.length) return;
    const nn = p.sp.n ?? p.n, gi = D.findIndex((d) => d.node === p.node && d.pid === m.pid);
    const bars = p.sp.shortlist.map((c, k) => { const ref = X.slRef(nn, k, p.sp).win, f = X.get(ref); return f && Number.isFinite(f.value) ? { k, key: c.played ? `p${p.n}` : `b${p.n}${RANK[k]}`, label: RANK[k] ? rankLabel(p.n, k) : null, ref, v: f.value, own: !!c.played, seat: m.pid, node: c.node, took: took(c.node) } : null; }).filter(Boolean);
    (p.ext || []).forEach((c) => { const ref = c.est ? `sc${nn}.e.${c.node}` : `sc${nn}.x.${c.k}`; if (!X.put(ref, m.pid, "wc", c.win, c.est ? "fact.scEst" : "fact.slWin", c.est ? "review.spots" : "review.cands")) return;
      bars.push({ k: c.est ? 99 : c.k, key: c.key, label: !c.est && c.k < RANK.length ? c.label : null, ref: `${ref}:${m.pid}`, v: c.win, own: !!c.played, est: !!c.est, seat: m.pid, node: c.node, took: took(c.node) }); });
    sorted(bars);
    const nEx = bars.filter((b) => !b.est).length;
    X.put(`sc${nn}.n`, m.pid, "count", nEx, "fact.scChecked", "review.cands");
    views.push({ id: String(p.n), kind: "own", n: p.n, nn, seat: m.pid, gpick: gi >= 0 ? gi + 1 : null, chosen: p.node, bars, est: bars.length > nEx, nRef: `sc${nn}.n`, all: !!(R?.revs?.[m.pid]?.results || []).find((y) => y.i === p.i)?.all });
  });
  if (!views.some((v) => v.kind === "own")) return null;
  // the bots' picks (and any other seat's): the opening ranking of the spots still free, or the seat's own model-first check
  D.forEach((d, gi) => {
    if (d.pid === m.pid || (op && gi === 0)) return;
    const x = (R?.revs?.[d.pid]?.results || []).find((y) => y.i === d.ri && !y.skip), cs = (x?.cands || []).map((c, k) => ({ c, k })).filter(({ c, k }) => (k === 0 || c.n >= 2) && Number.isFinite(c.win));
    const nodeOf = (c, k) => c.focus?.node ?? (k === 0 ? x.focus?.node ?? null : null);
    const ck = cs.length ? (() => { const ch = cs.find(({ k }) => k === 0), best = cs.reduce((a, b) => (b.c.win > a.c.win ? b : a)); if (!ch) return null;
      X.put(`sb${d.g}.ch`, d.pid, "wc", pc(ch.c.win), "fact.scBotChosen", "review.cands"); X.put(`sb${d.g}.bs`, d.pid, "wc", pc(best.c.win), "fact.scBotBest", "review.cands");
      return { ch: `sb${d.g}.ch:${d.pid}`, bs: `sb${d.g}.bs:${d.pid}`, best: nodeOf(best.c, best.k), same: best.k === 0 }; })() : null;
    let bars = [], src = "open";
    if (op && !cs.length) { const fr = freeSet(g, D, gi); bars = opBars.filter((b) => !fr || fr.has(b.node)).map((b) => ({ ...b, k: 0, key: `o${b.node}d${d.g}`, own: b.node === d.node, seat: d.pid, est: true, took: took(b.node) })); }
    else if (cs.length) { // (w48 R1 the seat's own check first: its measured numbers are the columns, never a second set in the note)
      src = "check";
      const raced = cs.map(({ c, k }) => ({ node: nodeOf(c, k), win: pc(c.win) })).filter((c) => c.node != null);
      const est = estSpots(x.spots, raced.map((c) => ({ ...c, win: c.win })));
      bars = [...raced.map((c) => ({ ...c, est: false })), ...est].map((c) => { const id = `sb${d.g}.${c.est ? "e" : "x"}.${c.node}`; X.put(id, d.pid, "wc", c.win, c.est ? "fact.scEst" : "fact.slWin", "review.cands"); return { node: c.node, ref: `${id}:${d.pid}`, v: c.win, k: 0, key: `o${c.node}d${d.g}`, own: c.node === d.node, seat: d.pid, est: !!c.est, took: took(c.node) }; });
    }
    if (!bars.length) return;
    views.push({ id: `d${d.g}`, kind: "bot", g: d.g, seat: d.pid, gpick: d.g, chosen: d.node, bars: sorted(bars), src, ck, who: name(d.pid), est: bars.some((b) => b.est) });
  });
  // w47 the turn order: what the draft order cost before each own pick. Pick 1: the spots already taken (the draft picks before it); a later pick: how many of the
  // SC_GONE best other spots of the pick before it were taken by another seat by then
  const own = views.filter((q) => q.kind === "own");
  own.forEach((q, j) => {
    if (q.gpick == null) return;
    if (!j) { X.put(`sc${q.nn}.gone`, m.pid, "count", q.gpick - 1, "fact.scGone", "review.setup"); q.gone = { ref: `sc${q.nn}.gone`, first: q.gpick === 1 }; return; }
    const pv = own[j - 1], top = pv.bars.filter((b) => !b.own).slice(0, SC_GONE), n = top.filter((b) => b.took && b.took.pid !== m.pid && b.took.g < q.gpick).length;
    X.put(`sc${q.nn}.gone`, m.pid, "count", n, "fact.scGoneTop", "review.setup"); X.put(`sc${q.nn}.top`, m.pid, "count", top.length, "fact.scTop", "review.setup"); q.gone = { ref: `sc${q.nn}.gone`, top: `sc${q.nn}.top`, prev: pv.n };
  });
  // per view: how many columns by default (the top SC_TOP + every spot chosen in the draft) and in all
  views.forEach((q) => {
    q.keep = (b, i) => i < SC_TOP || b.own || !!b.took; q.shown = q.bars.filter(q.keep).length;
    X.put(`sc.${q.id}.shown`, q.seat, "count", q.shown, "fact.scShown", "review.spots"); X.put(`sc.${q.id}.all`, q.seat, "count", q.bars.length, "fact.scAll", "review.spots"); X.put(`sc.${q.id}.top`, q.seat, "count", SC_TOP, "fact.scTop", "review.spots");
    q.shownRef = `sc.${q.id}.shown:${q.seat}`; q.topRef = `sc.${q.id}.top:${q.seat}`; q.allRef = `sc.${q.id}.all:${q.seat}`;
  });
  const strip = [], all = m.suAll;
  if (all) D.forEach((d) => { const v = all[d.pid]?.picks?.[d.i]?.b; if (Number.isFinite(v)) { X.put(`su.bf.${d.g}`, d.pid, "wc", v, "fact.suBestFree", "review.setup"); strip.push({ ...d, ref: `su.bf.${d.g}:${d.pid}` }); } });
  const first = D[0] && D[0].pid === m.pid ? own.find((q) => q.gpick === 1) : null; // (the person picked first: their pick 1 is the start)
  return { views, groups: own, order: D, strip, start: op ? "s" : first ? first.id : null, est: views.some((q) => q.est), max: Math.max(...views.flatMap((q) => q.bars.map((b) => b.v)), 1) };
}
/** w47/w48 the chart under the board (mock48): a COLUMN chart (x = spots, best on the left; y = win chance, 0 / 20 / 40 %), one view at a time: the Start, a pick of the
 *  person, a pick of another seat (the turn order below the title selects it). By default the top SC_TOP spots plus every spot chosen in the draft ("⋯" where ranks are
 *  skipped); "Show all n" shows every spot (thin columns: the number on scrub or tap). Exact spots gold (the view's chosen spot in its seat colour), estimates light. Under a
 *  column its board label (1a, 1b, 1c: the gold tokens) or its rank; above it its win chance and the draft-pick dot of the seat that took it. */
export const SC_TOP = 15, SC_GONE = 5;
export function spotChart(g, m, P, pid) {
  let M = null; try { M = spotChartModel(g, m, P); } catch (e) { console.error("spot chart", e); M = null; } if (!M) return "";
  // w48 R4 (the user: the global picture) ONE chart by default: the empty board (the opening, or the person's own pick 1 when they picked first), every chosen spot marked
  // with its seat's colour (and which of that seat's picks), a summary of where each seat started under it; a pick of the person's own (tap their spot in the summary)
  // opens what was still free at that pick, Start brings the chart back. No turn-order row, no other seat's per-pick views.
  const VW = M.views.filter((q) => q.kind !== "bot"), main = (M.start && VW.find((q) => q.id === M.start)) || M.groups[0];
  const X = m.F, all = !!g._scAll?.[pid], want = g._scPick?.[pid], sel = VW.some((q) => q.id === String(want)) ? String(want) : main.id;
  const kOf = new Map(); { const n = new Map(); M.order.forEach((d) => { const k = (n.get(d.pid) || 0) + 1; n.set(d.pid, k); kOf.set(d.g, k); }); } // (a draft pick -> that seat's 1st / 2nd pick)
  const seatNm = (q) => { const n = g.players[q]?.name || ""; return q === pid && m.you !== false ? f("You") : g.players[q]?.isHuman && (!n || n === "You" || n === "Jij") ? humanNm(null, q) : esc(n); };
  const top = Math.max(40, Math.ceil(M.max / 20) * 20), ticks = []; for (let t = 0; t <= top; t += 20) ticks.push(t);
  const dot = (t) => (t ? `<i class="px-rn sc-tk${t.pid === pid ? " me" : ""}" style="--c:var(--p${t.pid}, #888)" aria-label="${esc(f("{x}, pick {n}", { x: seatNm(t.pid), n: kOf.get(t.g) }))}">${kOf.get(t.g)}</i>` : `<i class="sc-tk free" aria-hidden="true"></i>`);
  // under the main chart: the best spot, then one row per seat (draft order): its colour, its name, its spots (rank on this chart and win chance); a spot taps to its column,
  // the person's own spot to what was free at that pick
  const summary = (q) => {
    const rk = new Map(q.bars.map((b, i) => [String(b.node), { b, i }])), b0 = q.bars[0]; if (!b0) return "";
    const seats = []; M.order.forEach((d) => { if (!seats.includes(d.pid)) seats.push(d.pid); });
    const spot = (d) => { const ov = d.pid === pid ? M.groups.find((o) => o.gpick === d.g) : null; let x = rk.get(String(d.node));
      if (!x && ov) { const i = ov.bars.findIndex((b) => String(b.node) === String(d.node)); if (i >= 0) x = { b: ov.bars[i], i }; } // (not on this chart: its rank and win chance at that pick)
      if (!x) return `<button type="button" class="sc-sp sc-nr" data-scto="d${d.g}" data-scnode="${d.node}" data-sclab="${esc(f("pick {n}", { n: kOf.get(d.g) }))}">${f("pick {n}", { n: kOf.get(d.g) })}</button>`; // (no number for it: its place on the board)
      return `<button type="button" class="sc-sp${d.pid === pid ? " me" : ""}"${ov && ov.id !== q.id ? ` data-scp="${ov.id}" data-sclab="${esc(f("pick {n}", { n: ov.n }))}"` : ` data-scto="${x.b.key}"`} aria-label="${esc(f("Spot {x}", { x: x.i + 1 }))}"><i class="px-rn sc-rk">${x.i + 1}</i> ${X.n(x.b.ref)}</button>`; };
    const rows = seats.map((s) => `<div class="sc-sr${s === pid ? " me" : ""}"><i class="sc-sd" style="--c:var(--p${s}, #888)" aria-hidden="true"></i><span class="sc-sn">${seatNm(s)}</span><span class="sc-ss">${M.order.filter((d) => d.pid === s).map(spot).join("")}</span></div>`).join("");
    return `<div class="sc-sum" data-scsum><p class="sc-sb">${f("Best spot")} <button type="button" class="sc-sp" data-scto="${b0.key}"><i class="px-rn sc-rk">1</i> ${X.n(b0.ref)}</button></p>${rows}</div>`;
  };
  const views = VW.map((q) => {
    let last = -1;
    const cols = q.bars.map((b, i) => {
      const k = q.keep(b, i), gap = k && i > last + 1 ? `<span class="sc-gap" aria-hidden="true">⋯</span>` : ""; if (k) last = i;
      const lab = b.label || String(i + 1), mine = b.own && q.seat === pid;
      return `${gap}<button type="button" class="sc-c${b.own ? " own" : ""}${b.est ? " est" : ""}${k ? "" : " sc-hid"}"${b.own ? ` style="--c-own:var(--p${q.seat}, #888)"` : ""} data-sbk="${b.key}" data-scv="${b.v}" data-scnode="${b.node ?? ""}" data-sctook="${b.took ? `${b.took.pid}:${b.took.g}` : ""}" data-scrank="${i + 1}" aria-pressed="false" aria-label="${esc(b.label ? f("Spot {x}", { x: b.label }) : b.est ? f("Rank {n}, estimate", { n: i + 1 }) : f("Rank {n}", { n: i + 1 }))}"><span class="sc-bar" style="--h:${(100 * b.v / top).toFixed(1)}%"><i class="sc-f"></i><span class="sc-top">${dot(b.took)}<span class="sc-vw">${X.n(b.ref, { cls: "sc-v", bare: true })}</span></span></span><i class="px-rn sc-l${mine ? " me" : ""}">${lab}</i></button>`;
    }).join("");
    const cnt = q.shown < q.bars.length ? `<span class="sc-cn0">${X.ph("top {t} + every spot chosen ({a} of {b})", { t: [q.topRef], a: [q.shownRef], b: [q.allRef] })}</span><span class="sc-cn1">${X.ph("every spot ({b})", { b: [q.allRef] })}</span>` : q.kind === "bot" && q.src === "open" ? X.ph("{b} free spots from the start ranking (estimate)", { b: [q.allRef] }) : q.kind === "bot" && !q.est ? (g.players[q.seat]?.isHuman ? X.ph("{b} spots played out", { b: [q.allRef] }) : X.ph("{b} spots played out by the bot", { b: [q.allRef] })) : X.ph("every spot ({b})", { b: [q.allRef] });
    const tog = q.shown < q.bars.length ? `<button type="button" class="sc-all" data-scall aria-expanded="${all}"><span class="sc-al0">${X.ph("Show all {a} ›", { a: [q.allRef] })}</span><span class="sc-al1">Show fewer ‹</span></button>` : "";
    const me = m.you !== false, nm = esc(g.players[pid]?.name || ""); // (w48 R1 somebody else's page: their name, never "your")
    const gone = q.gone ? (q.gone.top ? (me ? X.ph("Before your pick {n}, {a} of your top {b} were gone", { n: q.n, a: [q.gone.ref], b: [q.gone.top] }) : X.ph("Before {x}’s pick {n}, {a} of their top {b} were gone", { x: nm, n: q.n, a: [q.gone.ref], b: [q.gone.top] }))
      : q.gone.first ? (me ? f("You picked first in the draft") : f("{x} picked first in the draft", { x: nm })) : me ? X.ph("Before your pick {n}, {a} spots were gone", { n: q.n, a: [q.gone.ref] }) : X.ph("Before {x}’s pick {n}, {a} spots were gone", { x: nm, n: q.n, a: [q.gone.ref] })) : "";
    const who = esc(q.who || "");
    const note = q.kind === "start" ? `<p class="sc-nt">${f("The empty board before anyone places, every spot played out for {x} (who picks first).", { x: who })}</p>`
      : q.kind === "bot" ? `<p class="sc-nt">${q.src === "open" ? f("Not played out for this pick.") : q.est ? f("{x}’s own quick check: the best few spots played out, the rest the model’s estimate.", { x: who }) : f("{x}’s own quick check at this pick.", { x: who })}</p>` // (w48 R2 the count line says what the columns are; the note never repeats it)
      : gone ? `<p class="sc-og" data-scog>${gone}</p>` : "";
    const leg = [q.bars.some((b) => !b.est) ? "gold = exact" : "", q.est ? "striped = estimate" : "", "● who took it (their first or second pick)", q.shown < q.bars.length ? "⋯ = spots skipped" : "", "below: label or rank"].filter(Boolean).map((t) => `<span${t.startsWith("⋯") ? ` class="sc-lgap"` : ""}>${t}</span>`).join(""); // (the dots between items are drawn by CSS: a hidden item takes its own with it)
    const back = q.id !== main.id ? `<button type="button" class="sc-back" data-scp="${main.id}">${f("‹ Start: every spot")}</button>` : "";
    return `<div class="sc-pg" data-scg="${q.id}" data-sckind="${q.kind}"${q.src ? ` data-scsrc="${q.src}"` : ""}${q.id === sel ? "" : " hidden"}>${back}<p class="sc-sub">${cnt}</p>${note}<div class="sc-plot"><div class="sc-ax px-scale" aria-hidden="true">${ticks.map((t) => `<span style="bottom:${(100 * t / top).toFixed(1)}%">${t ? `${t}%` : "0"}</span>`).join("")}</div><div class="sc-cols" data-sclist style="--top:${top}">${cols}</div></div><div class="sc-ft"><span class="sc-tip" data-sctip aria-live="polite"></span></div><p class="sc-leg">${leg}</p>${tog}${q.id === main.id ? summary(q) : ""}</div>`;
  }).join("");
  const title = VW.map((q) => `<span class="sc-vt" data-scvt="${q.id}"${q.id === sel ? "" : " hidden"}>${q.kind === "start" ? f("Spots by win chance · {x}", { x: "Start" }) : q.kind === "own" ? f("Spots by win chance · pick {n}", { n: q.n }) : f("Spots by win chance · {x}, pick {n}", { x: esc(q.who || ""), n: q.g })}</span>`).join("");
  // the best free spot at every draft pick (the picker's own best option): in the (i)
  const strip = M.strip.length ? `<span class="sc-bf" data-scbf><span class="sc-bfh">Best free spot at each pick:</span> <span class="sc-bfl">${M.strip.map((d, i) => `${i ? `<span class="sc-ar" aria-hidden="true">→</span>` : ""}<span class="sc-bfc${d.pid === pid ? " me" : ""}" data-scbfg="${d.g}"><i class="px-rn" style="--c:var(--p${d.pid}, #888)">${d.g}</i>${X.n(d.ref)}</span>`).join("")}</span></span>` : "";
  const open = (k) => (g._infOpen?.[k] ? " open" : "");
  const info = `<details class="su-inf sc-inf" data-inf="sc"${open("sc")}><summary aria-label="${f("About the numbers")}">i</summary><ul class="sc-iul"><li>Gold: the spot played out many times (exact). Striped: an estimate (the model’s quick read, or the start ranking for another seat’s pick), a few points either way.</li><li>Under a column: its name on the board, or its rank. The coloured dot: the seat that took the spot, at which pick.</li><li>Slide along the columns to see each spot on the board; tap the board, or a spot in the list below, to find it. Your own spot there shows what was still free at that pick.</li></ul>${strip ? `<p class="sc-bfp">${strip}</p>` : ""}</details>`;
  return `<div class="sc${all ? " all" : ""}" data-sc><div class="sc-h"><b class="sc-ti">${title}</b>${info}</div>${views}</div>`;
}

/** the set-up position: the event index of the first event after the set-up (every seat's settlements and roads, in the seat colours) */
const setupCut = (g) => { const ev = g.stats?.ev || [], c = ev.findIndex((e) => e[0] > 0); return c < 0 ? ev.length : c; };
/** the Start tab's board card: ALWAYS drawn with the board in the set-up position (m may still be null while the check starts; a seat without recorded picks, a thin or old
 *  review, any map). The best spots are added as the check reaches them; while it runs one line says so (the tab is drawn again when it is done).
 *  w45 ONE row per pick: its Move quality icon (coach-rules pickGradeOf, the verdict chips' class), "Pick 1 · 22% · −27 · best 1a +27" (every number a fact; a tap on the row or
 *  on 1a lights the spot on the board) and a "Top 5" button that unfolds the pick's details (det(p): the shortlist, Compare, what to take) in place. The dots / win chance key
 *  of the old Start card sits behind the (i) of the key line. */
export function startBoard(g, m, pid, det = null) {
  let P = []; try { P = startSpots(g, m, pid); } catch (e) { console.error("start spots", e); P = []; }
  const cut = setupCut(g), X = m?.F, fit = fitPx(g);
  const you = m ? m.you : !!g._rvIsYou?.(pid), name = esc(g.players[pid]?.name || "");
  const label = you ? "The board after the set-up with your picks and the best spots" : f("The board after the set-up with {x}’s picks and the best spots", { x: name });
  let map = ""; try { map = boardMap(g, { upto: cut, fit, always: true, id: "sb", label, overlay: (ctx) => startOverlay(ctx, P, pid, draftOrder(g)) }); } catch (e) { console.error("start board overlay", e); }
  if (!map) try { map = boardMap(g, { upto: cut, fit, always: true, id: "sb", label }); } catch (e) { console.error("start board", e); } // (the plain set-up board when the marks fail)
  const done = (() => { try { return !!g._rvReviewComplete(pid); } catch (_) { return true; } })();
  const live = !done && (!m || P.some((p) => !p.sp)) ? `<p class="px-fn sb-live">Best spots follow when the check is done.</p>` : "";
  const mineT = (p) => `<i class="sb-t me" style="--c:var(--p${pid})">${p.rk != null ? rankLabel(p.n, p.rk) : p.n}</i>`;
  const openN = g._pxPick ?? null;
  const rows = P.map((p) => {
    const nn = p.sp?.n ?? p.n, d = p.sp && m ? m.ds.find((x) => x.i === p.i) : null, q = d ? pickGradeOf(d) : null, st = q === "good" && d && starOf(d);
    const icon = q ? qiIcon(q, 20, st) : mineT(p), lab = `<b>${f("Pick {n}", { n: p.n })}</b>`;
    if (!(p.sp && X)) return `<div class="sb-pk" data-sbp="${p.n}"><div class="sb-rl"><button type="button" class="sb-r" data-sbk="p${p.n}" aria-pressed="false">${mineT(p)}${lab}</button></div><p class="px-fn sb-wait">${m && done ? "Best spots: not checked for this pick" : "Best spots: still being checked"}</p></div>`;
    const top0 = p.sp.shortlist?.[0], good = p.sp.followed || p.rk === 0, bestRef = top0 && !top0.played && !good ? X.slRef(nn, 0, p.sp) : null; // (a pick within 2 points of the best: "Good pick", as on the Moves board)
    const head = `<button type="button" class="sb-r" data-sbk="p${p.n}" aria-pressed="false" data-sbq="${q || "none"}">${icon}${lab} · ${X.n(`pick${nn}.win`, { cls: "sb-w" })}${bestRef ? ` · ${X.n(`pick${nn}.cost`, { bare: true, cls: `sb-cost q-${q || "none"}` })}` : ""}</button>`;
    const best = bestRef ? `<button type="button" class="sb-c sb-bst" data-sbk="b${p.n}${RANK[0]}" aria-pressed="false"><span>best</span><i class="sb-t best">${rankLabel(p.n, 0)}</i><b class="sb-dv">${X.has(bestRef.dv) ? X.n(bestRef.dv, { bare: true }) : X.n(bestRef.win)}</b></button>` : `<span class="px-ok">${p.rk === 0 ? "Best spot" : "Good pick"}</span>`;
    const body = det ? det(p.sp) : "", on = openN === nn && !!body;
    const tog = body ? `<button type="button" class="sb-tog" data-pxpick="${nn}" aria-expanded="${on}" aria-controls="sbd${nn}" aria-label="${f("Top 5 spots for pick {n}", { n: nn })}"><span class="sb-tl">Top 5</span><svg class="px-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : "";
    return `<div class="sb-pk${on ? " open" : ""}" data-sbp="${p.n}"><div class="sb-rl">${head}${best}${tog}</div>${body ? `<div class="px-pickc" id="sbd${nn}" data-pick="${nn}"${on ? "" : " hidden"}>${body}</div>` : ""}</div>`;
  }).join("");
  const keyInfo = `<details class="su-inf sb-inf" data-inf="sb"${g._infOpen?.sb ? " open" : ""}><summary aria-label="${f("About the numbers")}">i</summary><p>Tile numbers are dice numbers. Dots = how often that number rolls (more dots, more income). Win chance also counts the resource mix and room to expand, not only dots. ${you ? "Other spots: points vs your pick." : "Other spots: points vs the pick."}</p></details>`;
  const key = `<p class="px-fn sb-key">${(you ? f("Each player’s colour: their picks (which one in the circle). Gold: the best spots for your picks ({a} = the best for pick 1, then {b}).", { a: "1a", b: "1b, 1c" }) : f("Each player’s colour: their picks (which one in the circle). Gold: the best spots for {x}’s picks ({a} = the best for pick 1, then {b}).", { x: name, a: "1a", b: "1b, 1c" }))} ${keyInfo}</p>`;
  const none = P.length ? "" : `<p class="px-fn sb-none">No set-up picks were recorded for this player.</p>`;
  return `<section class="rv-card px-card px-sb bd-card" data-sbcard="${pid}" data-fit="${fit}"><div class="rv-gt"><b>Start on the board</b><small>win chance per spot</small></div>${map || ""}${live}${P.length ? key : none}${m ? spotChart(g, m, P, pid) : ""}<div class="sb-rows">${rows}</div></section>`;
}
/** the last resort of the Start tab's top card (startBoard threw): the board in the set-up position on its own, never an empty tab */
export function startBoardPlain(g, pid) {
  let map = ""; try { map = boardMap(g, { upto: setupCut(g), always: true, id: "sb", label: "The board after the set-up" }); } catch (e) { console.error("start board plain", e); }
  return `<section class="rv-card px-card px-sb bd-card" data-sbplain="${pid}"><div class="rv-gt"><b>Start on the board</b></div>${map}</section>`;
}
/** taps: a token, a row or a chip of the card, or a row of a pick card's "Top 5 spots" (data-sbk outside the card: the board scrolls into view) lights every element with the same key */
export function bindStartBoard(g, el, m, det = null) {
  let card = el.querySelector("[data-sbcard]"); if (!card) return;
  const pid = +card.dataset.sbcard;
  if (m !== undefined && measured(g, card)) { const t = document.createElement("div"); t.innerHTML = startBoard(g, m, pid, det); const nc = t.firstElementChild; if (nc) { card.replaceWith(nc); card = nc; } }
  // w45 the "Top 5" button of a pick row unfolds that pick's details in place (one open at a time; g._pxPick keeps it over a redraw)
  card.querySelectorAll("[data-pxpick]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation(); const n = +b.dataset.pxpick, open = g._pxPick !== n; g._pxPick = open ? n : null;
    card.querySelectorAll("[data-pxpick]").forEach((x) => { const on = open && +x.dataset.pxpick === n; x.setAttribute("aria-expanded", String(on)); x.closest(".sb-pk")?.classList.toggle("open", on); const d = card.querySelector(`.px-pickc[data-pick="${x.dataset.pxpick}"]`); if (d) d.hidden = !on; });
  }));
  // w47/w48 the column chart: one view at a time (g._scPick: "s" the start, "<n>" an own pick, "d<g>" another seat's pick), top spots or all (g._scAll); a lit key shows its
  // view, its column (all spots when it is left out), its number under the chart (the tip) and its spot on the board (src/board-link.js: a ghost settlement with the label and
  // win chance, for every spot, token or not); the selection survives a redraw (g._sbSel)
  const sc = card.querySelector("[data-sc]"), svg = card.querySelector("svg.px-mapsvg");
  if (card._bl) card._bl.destroy();
  const L = sc && svg ? (card._bl = createBoardLink(svg)) : null;
  const cur = () => sc?.querySelector("[data-scg]:not([hidden])");
  const showPick = (id) => { if (!sc) return; id = String(id); (g._scPick ||= {})[pid] = id; sc.querySelectorAll("[data-scg]").forEach((x) => { x.hidden = x.dataset.scg !== id; }); sc.querySelectorAll("[data-scvt]").forEach((x) => { x.hidden = x.dataset.scvt !== id; }); };
  const showAll = (on) => { if (!sc) return; (g._scAll ||= {})[pid] = on; sc.classList.toggle("all", on); sc.querySelectorAll("[data-scall]").forEach((x) => x.setAttribute("aria-expanded", String(on))); fit(); };
  const fit = () => {
    sc?.querySelectorAll("[data-scog]").forEach((p) => { p.hidden = false; if (p.offsetWidth && p.scrollWidth > p.clientWidth + 1) p.hidden = true; }); // (the turn-order line only when it fits on one line)
    sc?.querySelectorAll("[data-sclist]").forEach((l) => { const c = [...l.querySelectorAll(".sc-c")].find((x) => x.offsetWidth > 0); if (c) { l.classList.toggle("thin", c.offsetWidth < 12); l.classList.toggle("narrow", c.offsetWidth < 15); } }); // (a column under 12 px: its number on scrub or tap only)
  };
  const colTxt = (c) => ({ label: c.querySelector(".sc-l")?.textContent || "", value: `${c.querySelector(".sc-v")?.textContent || ""}%` });
  // w48 R1 the tip is a sentence: "Spot 4 · 26% · rank 4" (an estimate says so; the seat that took it after a dot)
  const tipCol = (c) => { const t = c.closest("[data-scg]").querySelector("[data-sctip]"), est = c.classList.contains("est"), v = c.querySelector(".sc-vw").innerHTML, tk = c.querySelector(".sc-tk:not(.free)"), lab = c.querySelector(".sc-l").textContent, rk = c.dataset.scrank;
    t.innerHTML = `<span>${f("Spot")}</span> <i class="px-rn sc-l${c.querySelector(".sc-l.me") ? " me" : ""}">${esc(lab)}</i> · <b>${v}%</b>${lab !== rk ? ` · <span>${f("rank")}</span> <i class="px-rn">${esc(rk)}</i>` : ""}${est ? ` · <span>${f("estimate")}</span>` : ""}${tk ? ` · ${tk.outerHTML} ${f("took this spot")}` : ""}`; };
  const tip = (key) => { sc?.querySelectorAll("[data-sctip]").forEach((t) => { t.innerHTML = ""; }); const c = key && cur()?.querySelector(`.sc-c[data-sbk="${key}"]`);
    if (c) tipCol(c); };
  const viewOf = (key) => { const c = sc?.querySelector(`.sc-c[data-sbk="${key}"]`); return c ? c.closest("[data-scg]").dataset.scg : null; };
  const toCol = (key) => { let c = cur()?.querySelector(`.sc-c[data-sbk="${key}"]`); if (!c) { const v = viewOf(key); if (v == null) return null; showPick(v); fit(); c = cur().querySelector(`.sc-c[data-sbk="${key}"]`); } if (c.classList.contains("sc-hid") && !sc.classList.contains("all")) showAll(true); return c; };
  const ghost = (c, lab = null) => { if (!L) return; const n = c?.dataset.scnode; if (n == null || n === "") { L.highlight(null); return; } const t = colTxt(c); if (lab) t.label = lab; L.highlight(n, { ...t, color: c.classList.contains("own") ? getComputedStyle(c).getPropertyValue("--c-own").trim() || undefined : undefined }); };
  const set = (key, keep = false, from = null) => {
    const S = (g._sbSel ||= {}), off = !keep && S.pid === pid && S.key === key; g._sbSel = off ? {} : { pid, key };
    el.querySelectorAll("[data-sbk].on").forEach((e) => { e.classList.remove("on"); if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", "false"); });
    if (off) { tip(null); L?.clear(); return; }
    const col = toCol(key);
    const node = el.querySelector(`[data-sbk="${key}"][data-node]`)?.dataset.node ?? col?.dataset.scnode;
    el.querySelectorAll(`[data-sbk="${key}"]`).forEach((e) => { e.classList.add("on"); if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", "true"); });
    tip(key); if (from !== "chip") { L?.alt(null); if (col) ghost(col); else if (node != null && node !== "") L?.highlight(node, {}); }
    if (from === "bar" && L && col) { clearTimeout(card._peekT); if (L.peek(true, col.getBoundingClientRect(), { beside: col.closest("[data-sclist]")?.getBoundingClientRect(), vis: visRect(col) })) card._peekT = setTimeout(() => { if (!g._scScrub) L.peek(false); }, 2000); } // (w48 R1 the board off screen: its small copy floats ~2 s, as while scrubbing; the page stays where it is)
  };
  sc?.querySelectorAll("[data-scp]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); showPick(b.dataset.scp); fit(); const q = cur(), own = q?.querySelector(".sc-c.own"); if (own && !b.classList.contains("sc-back")) chipShow(q, own, b.dataset.sclab || "Start"); else { g._sbSel = {}; el.querySelectorAll("[data-sbk].on").forEach((x) => { x.classList.remove("on"); x.setAttribute("aria-pressed", "false"); }); tip(null); L?.alt(null); L?.clear(); } })); // (w48 R4 the person's own spot in the summary: what was still free at that pick; "‹ Start" back)
  sc?.querySelectorAll("[data-scto]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); set(b.dataset.scto, false, "bar"); if (b.dataset.scnode && g._sbSel?.key) L?.highlight(b.dataset.scnode, { label: b.dataset.sclab || "" }); })); // (w48 R4 a spot of the summary: its column and its place on the board)
  // w48 a pick of the person's own (from the summary): its view on the chart, and on the board the spot chosen there and the best other spot (dashed), each with its win chance
  const chipShow = (q, c, lab = null) => { const best = [...q.querySelectorAll(".sc-c")].find((x) => x !== c && x.dataset.scnode !== c.dataset.scnode); set(c.dataset.sbk, true, "chip"); ghost(c, lab); const a = best ? [best.dataset.scnode, { label: f("best spot"), value: colTxt(best).value }] : null; g._sbSel.alt = a; g._sbSel.lab = lab; if (L) L.alt(...(a || [null])); };
  sc?.querySelectorAll("[data-scall]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); showAll(!sc.classList.contains("all")); }));
  // w48 SCRUB: a finger slid along the columns lights each one in turn (the tip and the ghost on the board follow it, live); let go: that column is selected. The page
  // still scrolls up and down (touch-action: pan-y). With the board out of view a small copy of it floats beside the chart while scrubbing (board-link peek)
  sc?.querySelectorAll("[data-sclist]").forEach((l) => {
    let on = null, moved = false, x0 = 0;
    const at = (x) => { const cs = [...l.querySelectorAll(".sc-c")].filter((c) => c.offsetWidth > 0); let best = null, bd = 1e9; cs.forEach((c) => { const r = c.getBoundingClientRect(), d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0; if (d < bd) { bd = d; best = c; } }); return best; };
    const lite = (c) => { if (!c || c === on) return; on?.classList.remove("scrub"); on = c; c.classList.add("scrub"); tipCol(c); ghost(c); };
    l.addEventListener("pointerdown", (e) => { if (e.button > 0) return; on = null; moved = false; x0 = e.clientX; l._scrub = e.pointerId; g._scScrub = true; });
    l.addEventListener("pointermove", (e) => { if (l._scrub !== e.pointerId) return; if (!moved && Math.abs(e.clientX - x0) < 6) return; if (!moved) { moved = true; try { l.setPointerCapture(e.pointerId); } catch (_) {} L?.alt(null); L?.peek(true, l.getBoundingClientRect()); } lite(at(e.clientX)); });
    const release = () => { if (!g._scScrub) return; g._scScrub = false; const h = g._rvDrawHeld; if (h && g._rvEl && !g._pxBoardEl) setTimeout(() => { if (!g._scScrub && g._rvDrawHeld) g._rvDrawReview?.(g._rvDrawHeld.selI); }, 0); }; // (a redraw held while scrubbing runs now)
    const end = (e, ok) => { if (l._scrub !== e.pointerId) return; l._scrub = null; release(); on?.classList.remove("scrub"); L?.peek(false); if (moved && ok && on) { l._noClick = true; setTimeout(() => { l._noClick = false; }, 0); set(on.dataset.sbk, true, "scrub"); } else if (moved) { const S = g._sbSel; if (S?.pid === pid && S.key) set(S.key, true, "keep"); else { tip(null); L?.clear(); } } on = null; };
    l.addEventListener("pointerup", (e) => end(e, true)); l.addEventListener("pointercancel", (e) => end(e, false));
    l.addEventListener("click", (e) => { if (l._noClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  });
  // w48 BOARD TAP: a spot of the board (no token there) selects its column in the view on show (Show all when it is left out) and scrolls the chart to it
  L?.onBoardTap((node) => {
    if (node == null) return; const q = cur(), c = q?.querySelector(`.sc-c[data-scnode="${node}"]`);
    if (!c) { set(`n${node}`, false, null); L.highlight(node, { label: f("not free at this pick") }); return; }
    set(c.dataset.sbk, true, "board"); g._sbSel.go = Date.now(); c.scrollIntoView?.({ block: "nearest", behavior: matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); // (go: a redraw during the scroll scrolls the new column in, below)
  });
  card.querySelectorAll("details[data-inf]").forEach((d) => d.addEventListener("toggle", () => { (g._infOpen ||= {})[d.dataset.inf] = d.open; })); // (w48 R1 an open (i) stays open while the review redraws the tab)
  fit(); if (typeof requestAnimationFrame === "function") requestAnimationFrame(fit);
  el.querySelectorAll("[data-sbk]").forEach((b) => {
    if (b.classList.contains("xtra")) return;
    const outside = !card.contains(b) || !!b.closest(".px-pickc"); // (a row of a pick's details: the board scrolls into view)
    const src = b.classList.contains("sc-c") ? "bar" : b.tagName === "g" ? "board" : null;
    b.addEventListener("click", (e) => { e.stopPropagation(); set(b.dataset.sbk, false, src); if (outside && b.classList.contains("on")) { const tk = card.querySelector(`g[data-sbk="${b.dataset.sbk}"]`); (tk || card).scrollIntoView?.({ block: "center", behavior: "smooth" }); } });
    if (b.tagName !== "BUTTON") b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set(b.dataset.sbk, false, src); } });
  });
  const S = g._sbSel; if (S?.pid === pid && S.key && card.querySelector(`[data-sbk="${S.key}"]`)) { const a = S.alt, lab = S.lab, go = S.go; set(S.key, true, g._scTop?.pid === pid ? "keep" : null); if (go && Date.now() - go < 2000) { g._sbSel.go = go; cur()?.querySelector(`.sc-c[data-sbk="${S.key}"]`)?.scrollIntoView?.({ block: "nearest" }); } if (lab) { g._sbSel.lab = lab; ghost(cur()?.querySelector(`.sc-c[data-sbk="${S.key}"]`), lab); } if (a && L) { g._sbSel.alt = a; L.alt(...a); } } // (a redraw: the list, the ghosts and the best other spot of a chip stay)
}
