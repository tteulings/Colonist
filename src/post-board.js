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
import { qiIcon, qLabel, QGLYPH, f } from "./post-ui.js";
import { QUALITY, qualityOf, starOf, pickGradeOf } from "./review/coach-rules.js";
import { startHard, startGood, VD_WORDS } from "./review/verdict.js";
import { isNL } from "./i18n.js";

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
    const ext = [...(sp?.raced || []).slice(all.length).filter((c) => !c.played).map((c, j) => ({ ...c, k: all.length + j, key: `b${p.n}${RANK[all.length + j]}`, label: rankLabel(p.n, all.length + j) })),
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
    (p.ext || []).forEach((c) => { if (c.node != null) xtra.push(tok(c.key, c.node, c.label, true, false, true)); });
  });
  // w47 a ring per draft pick (key d<g>, shown only while its chip of the turn order is lit: a spot no column shows, e.g. taken before your pick)
  const dft = D.map((d) => { const [cx, cy] = ctx.nodeP(d.node); return `<g class="sbk xtra dft" data-sbk="d${d.g}" data-node="${d.node}" transform="translate(${f1(cx)},${f1(cy)})" style="--c:var(--p${d.pid}, #888)"><circle class="rg" r="${f1(17 / k)}" fill="none"/></g>`; }).join("");
  return dft + xtra.join("") + best.join("") + mine.join(""); // (your picks on top; ranks 4 to 6 only while their row or bar is lit)
}
// ───────────────────────── w45 the spots chart: every checked spot of the player's picks, ranked by win chance, linked to the board ─────────────────────────
/** the set-up picks of ALL seats in draft (snake) order: [{ g (1..2n, the pick number of the draft), pid, node }] */
export function draftOrder(g) {
  const out = []; (g._rv?.recs || []).forEach((r) => { if (r?.k === "setup" && r.a?.n != null) out.push({ g: out.length + 1, pid: r.pid, node: r.a.n, i: out.length }); });
  return out;
}
/** the free legal settlement spots right before draft pick gi (0-based): a land node, not taken, no taken neighbour (the distance rule). null for a rule set with its own set-up
 *  filter (Seafarers: the main island only), where this count would not be the engine's */
export function freeSpots(g, D, gi) {
  const geo = g.geometry; if (!geo?.nodes || g.rules?.setupFilter) return null;
  const H = new Map(geo.hexes.map((h) => [h.id, h])), taken = new Set(D.slice(0, gi).map((d) => d.node));
  return geo.nodes.filter((n) => n.adjacentHexes.some((h) => { const x = H.get(h); return x && x.resource && x.resource !== "sea"; }) && !taken.has(n.id) && !n.neighbors.some((b) => taken.has(b))).length;
}
/** the chart's model: per own pick (that has a check) its checked spots ranked by win chance, each with its board key (the token's data-sbk), its rank label, the fact of its
 *  win chance and who took the spot in the draft (seat + draft pick number); the strip: the best free spot of every draft pick (the picker's own best option, su.p.<j>.b) */
export function spotChartModel(g, m, P) {
  const X = m?.F; if (!X) return null;
  const D = draftOrder(g), byNode = new Map(D.map((d) => [d.node, d])), groups = [];
  P.forEach((p) => {
    if (!p.sp?.shortlist?.length) return;
    const nn = p.sp.n ?? p.n, gi = D.findIndex((d) => d.node === p.node && d.pid === m.pid);
    const bars = p.sp.shortlist.map((c, k) => { const ref = X.slRef(nn, k, p.sp).win, f = X.get(ref); return f && Number.isFinite(f.value) ? { k, key: c.played ? `p${p.n}` : `b${p.n}${RANK[k]}`, label: rankLabel(p.n, k), ref, v: f.value, own: !!c.played, node: c.node, took: c.node != null ? byNode.get(c.node) || null : null } : null; }).filter(Boolean);
    // w47 the raced spots past the shortlist (exact) and the free spots the review did not race (the model's estimate, est: shown with ~, lighter)
    (p.ext || []).forEach((c) => { const ref = c.est ? `sc${nn}.e.${c.node}` : `sc${nn}.x.${c.k}`; if (!X.put(ref, m.pid, "wc", c.win, c.est ? "fact.scEst" : "fact.slWin", c.est ? "review.spots" : "review.cands")) return;
      bars.push({ k: c.est ? 99 : c.k, key: c.key, label: c.label, ref: `${ref}:${m.pid}`, v: c.win, own: false, est: !!c.est, node: c.node, took: c.node != null ? byNode.get(c.node) || null : null }); });
    bars.sort((a, b) => b.v - a.v || a.k - b.k || (a.node ?? 0) - (b.node ?? 0));
    const legal = gi >= 0 ? freeSpots(g, D, gi) : null, nEx = bars.filter((b) => !b.est).length, nEst = bars.length - nEx;
    X.put(`sc${nn}.n`, m.pid, "count", nEx, "fact.scChecked", "review.cands"); if (legal != null) X.put(`sc${nn}.free`, m.pid, "count", legal, "fact.scFree", "board");
    groups.push({ n: p.n, nn, gpick: gi >= 0 ? gi + 1 : null, bars, est: nEst > 0, nRef: `sc${nn}.n`, freeRef: legal != null ? `sc${nn}.free` : null });
  });
  if (!groups.length) return null;
  // w47 the turn order: what the draft order cost before each own pick. Pick 1: the spots already taken (the draft picks before it); a later pick: how many of the
  // SC_GONE best other spots of the pick before it were taken by another seat by then
  groups.forEach((q, j) => {
    if (q.gpick == null) return;
    if (!j) { X.put(`sc${q.nn}.gone`, m.pid, "count", q.gpick - 1, "fact.scGone", "review.setup"); q.gone = { ref: `sc${q.nn}.gone`, first: q.gpick === 1 }; return; }
    const pv = groups[j - 1], top = pv.bars.filter((b) => !b.own).slice(0, SC_GONE), n = top.filter((b) => b.took && b.took.pid !== m.pid && b.took.g < q.gpick).length;
    X.put(`sc${q.nn}.gone`, m.pid, "count", n, "fact.scGoneTop", "review.setup"); X.put(`sc${q.nn}.top`, m.pid, "count", top.length, "fact.scTop", "review.setup"); q.gone = { ref: `sc${q.nn}.gone`, top: `sc${q.nn}.top`, prev: pv.n };
  });
  const strip = [], all = m.suAll;
  if (all) D.forEach((d) => { const v = all[d.pid]?.picks?.[d.i]?.b; if (Number.isFinite(v)) { X.put(`su.bf.${d.g}`, d.pid, "wc", v, "fact.suBestFree", "review.setup"); strip.push({ ...d, ref: `su.bf.${d.g}:${d.pid}` }); } });
  return { groups, order: D, strip, est: groups.some((q) => q.est), max: Math.max(...groups.flatMap((q) => q.bars.map((b) => b.v)), 1) };
}
/** w47 the chart under the board: a COLUMN chart per own pick (x = spots, best on the left; y = win chance, 0 / 20 / 40 %), one pick at a time (a small
 *  selector). By default the top SC_TOP spots plus every spot taken at any pick of the draft and the own pick ("⋯" where ranks are skipped); "Show all n"
 *  shows every free spot (thin columns: the number on tap). Raced spots exact (gold, the own pick in the seat colour), the rest the model's estimate (light,
 *  hatched, ~). Under a column its board label (1a ...) or its rank; above it its win chance and the draft-pick dot of the seat that took it. The best free
 *  spot at every draft pick sits in the (i). */
export const SC_TOP = 15, SC_GONE = 5;
export function spotChart(g, m, P, pid) {
  let M = null; try { M = spotChartModel(g, m, P); } catch (e) { console.error("spot chart", e); M = null; } if (!M) return "";
  const X = m.F, all = !!g._scAll?.[pid], sel = M.groups.some((q) => q.n === g._scPick?.[pid]) ? g._scPick[pid] : M.groups[0].n;
  const top = Math.max(40, Math.ceil(M.max / 20) * 20), ticks = []; for (let t = 0; t <= top; t += 20) ticks.push(t);
  const dot = (t) => (t ? `<i class="px-rn sc-tk${t.pid === pid ? " me" : ""}" style="--c:var(--p${t.pid}, #888)" aria-label="${esc(f("Taken at pick {n} of the draft", { n: t.g }))}">${t.g}</i>` : `<i class="sc-tk free" aria-hidden="true"></i>`);
  const groups = M.groups.map((q) => {
    const keep = (b, i) => i < SC_TOP || b.own || !!b.took, shown = q.bars.filter(keep).length;
    let last = -1;
    const cols = q.bars.map((b, i) => {
      const k = keep(b, i), gap = k && i > last + 1 ? `<span class="sc-gap" aria-hidden="true">⋯</span>` : ""; if (k) last = i;
      const lab = b.est ? String(i + 1) : b.label;
      return `${gap}<button type="button" class="sc-c${b.own ? " own" : ""}${b.est ? " est" : ""}${k ? "" : " sc-hid"}"${b.own ? ` style="--c-own:var(--p${pid}, #888)"` : ""} data-sbk="${b.key}" data-scv="${b.v}" data-scnode="${b.node ?? ""}" data-sctook="${b.took ? `${b.took.pid}:${b.took.g}` : ""}" data-scrank="${i + 1}" aria-pressed="false" aria-label="${esc(b.est ? f("Rank {n}, model estimate", { n: i + 1 }) : f("Spot {x}", { x: b.label }))}"><span class="sc-bar" style="--h:${(100 * b.v / top).toFixed(1)}%"><i class="sc-f"></i><span class="sc-top">${dot(b.took)}<span class="sc-vw">${b.est ? `<i class="sc-ap" aria-hidden="true">~</i>` : ""}${X.n(b.ref, { cls: "sc-v", bare: true })}</span></span></span><i class="px-rn sc-l${b.own ? " me" : ""}">${lab}</i></button>`;
    }).join("");
    const cnt = q.est ? (q.freeRef ? X.ph("{a} of {b} free spots checked, the rest ~ model estimate", { a: [q.nRef], b: [q.freeRef] }) : X.ph("{a} spots checked, the rest ~ model estimate", { a: [q.nRef] })) : q.freeRef ? X.ph("{a} of {b} free spots checked", { a: [q.nRef], b: [q.freeRef] }) : X.ph("{a} spots checked", { a: [q.nRef] });
    X.put(`sc${q.nn}.all`, m.pid, "count", q.bars.length, "fact.scAll", "review.spots");
    const tog = shown < q.bars.length ? `<button type="button" class="sc-all" data-scall aria-expanded="${all}"><span class="sc-al0">${X.ph("Show all {a} ›", { a: [`sc${q.nn}.all`] })}</span><span class="sc-al1">Show fewer ‹</span></button>` : "";
    const gone = q.gone ? (q.gone.top ? X.ph("Before your pick {n}, {a} of your top {b} were gone", { n: q.n, a: [q.gone.ref], b: [q.gone.top] }) : q.gone.first ? f("You picked first in the draft") : X.ph("Before your pick {n}, {a} spots were gone", { n: q.n, a: [q.gone.ref] })) : "";
    return `<div class="sc-pg" data-scg="${q.n}"${q.n === sel ? "" : " hidden"}>${gone ? `<p class="sc-og" data-scog>${gone}</p>` : ""}<p class="sc-sub">${cnt}</p><div class="sc-plot"><div class="sc-ax px-scale" aria-hidden="true">${ticks.map((t) => `<span style="bottom:${(100 * t / top).toFixed(1)}%">${t ? `${t}%` : "0"}</span>`).join("")}</div><div class="sc-cols" data-sclist style="--top:${top}">${cols}</div></div><div class="sc-ft"><span class="sc-tip" data-sctip aria-live="polite"></span>${tog}</div></div>`;
  }).join("");
  // w47 the turn order: one seat-coloured chip per pick of the draft, in snake order (the recorded set-up order); the person's own picks outlined, the pick on view
  // marked (aria-selected). An own chip switches the chart to that pick; any chip lights the spot taken at that pick (its column and the board)
  const nSeats = new Set(M.order.map((d) => d.pid)).size;
  const chip = (d) => { const q = d.pid === pid ? M.groups.find((x) => x.gpick === d.g) : null, who = esc(g.players[d.pid]?.name || "");
    return `<button type="button" class="sc-oc${d.pid === pid ? " me" : ""}" data-scord="${d.g}" data-scnode="${d.node}" data-scseat="${d.pid}"${q ? ` data-scp="${q.n}" aria-selected="${q.n === sel}"` : ""} style="--c:var(--p${d.pid}, #888)" aria-pressed="false" aria-label="${esc(f("Pick {n} of the draft: {x}", { n: d.g, x: who }))}"><i class="px-rn">${d.g}</i>${q ? `<b class="sc-cur" aria-hidden="true"></b>` : ""}</button>`; };
  const pickSel = M.order.length ? `<div class="sc-ord" role="group" aria-label="${f("Draft order")}"><span class="sc-ol">Order</span>${M.order.map((d, i) => `${i && nSeats && i % nSeats === 0 ? `<i class="sc-osep" aria-hidden="true">↩</i>` : ""}${chip(d)}`).join("")}</div>`
    : M.groups.length > 1 ? `<span class="sc-ps" role="tablist">${M.groups.map((q) => `<button type="button" role="tab" data-scp="${q.n}" aria-selected="${q.n === sel}">${f("Pick {n}", { n: q.n })}</button>`).join("")}</span>` : `<span class="sc-ps1">${f("Pick {n}", { n: M.groups[0].n })}</span>`;
  const head = () => M.order.length ? `<div class="sc-h"><b>Spots by win chance</b>${info}</div>${pickSel}` : `<div class="sc-h"><b>Spots by win chance</b>${pickSel}${info}</div>`;
  // the best free spot at every draft pick (the picker's own best option): in the (i)
  const strip = M.strip.length ? `<span class="sc-bf" data-scbf><span class="sc-bfh">Best free spot at each pick:</span> <span class="sc-bfl">${M.strip.map((d, i) => `${i ? `<span class="sc-ar" aria-hidden="true">→</span>` : ""}<span class="sc-bfc${d.pid === pid ? " me" : ""}" data-scbfg="${d.g}"><i class="px-rn" style="--c:var(--p${d.pid}, #888)">${d.g}</i>${X.n(d.ref)}</span>`).join("")}</span></span>` : "";
  const what = M.est ? `${M.groups.filter((q) => q.est).map((q) => `<span>${f("Pick {n}: {n2} spots checked, the rest model estimate.", { n: q.n, n2: X.v(q.nRef) })}</span> `).join("")}<span>Checked (gold): the spot picked and the free spots the model rated best, each played out many times. The rest (light, ~) is the model’s quick estimate of that spot, without playing it out: rougher, about 4 points either way.</span>`
    : `<span>The review checks a short list at each pick: the spot picked and the free spots that looked best. Only those have a win chance; the other free spots were not measured.</span>`;
  const info = `<details class="su-inf sc-inf"><summary aria-label="${f("About the numbers")}">i</summary><p>${what} <span>Under a column: its label on the board, or its rank. The coloured dot: the seat that took that spot and at which pick of the draft. ⋯: spots left out (Show all shows them).</span>${M.order.length ? ` <span>Order: the picks of the set-up, round 1 and back (↩). Your picks are outlined; tap one to see that pick, tap any to see the spot taken there.</span>` : ""}</p>${strip ? `<p class="sc-bfp">${strip}</p>` : ""}</details>`;
  return `<div class="sc${all ? " all" : ""}" data-sc>${head()}${groups}</div>`;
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
  let map = ""; try { map = boardMap(g, { upto: cut, fit, dim: pid, always: true, id: "sb", label, overlay: (ctx) => startOverlay(ctx, P, pid, draftOrder(g)) }); } catch (e) { console.error("start board overlay", e); }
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
  const keyInfo = `<details class="su-inf sb-inf"><summary aria-label="${f("About the numbers")}">i</summary><p>Tile numbers are dice numbers. Dots = how often that number rolls (more dots, more income). Win chance also counts the resource mix and room to expand, not only dots. ${you ? "Other spots: points vs your pick." : "Other spots: points vs the pick."}</p></details>`;
  const key = `<p class="px-fn sb-key">${f("Player’s colour: the picks. Gold: the best spots ({a} = the best for pick 1, then {b}).", { a: "1a", b: "1b, 1c" })} ${keyInfo}</p>`;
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
  // w47 the column chart: one pick at a time (g._scPick), top spots or all (g._scAll); a lit key shows its pick, its column (all spots when it is left out) and its
  // number under the chart (the tip, the column's own fact); the selection survives a redraw (g._sbSel)
  const sc = card.querySelector("[data-sc]");
  const showPick = (n) => { if (!sc) return; (g._scPick ||= {})[pid] = n; sc.querySelectorAll("[data-scg]").forEach((x) => { x.hidden = +x.dataset.scg !== n; }); sc.querySelectorAll("[data-scp]").forEach((x) => x.setAttribute("aria-selected", String(+x.dataset.scp === n))); };
  const showAll = (on) => { if (!sc) return; (g._scAll ||= {})[pid] = on; sc.classList.toggle("all", on); sc.querySelectorAll("[data-scall]").forEach((x) => x.setAttribute("aria-expanded", String(on))); fit(); };
  const fit = () => { sc?.querySelectorAll("[data-scog]").forEach((p) => { p.hidden = false; if (p.offsetWidth && p.scrollWidth > p.clientWidth + 1) p.hidden = true; }); /* (the turn-order line only when it fits on one line) */ sc?.querySelectorAll("[data-sclist]").forEach((l) => { const c = [...l.querySelectorAll(".sc-c")].find((x) => x.offsetWidth > 0); if (c) { l.classList.toggle("thin", c.offsetWidth < 12); l.classList.toggle("narrow", c.offsetWidth < 16); } }); }; // (a column under 12 px: its number on tap only; under 16 px: no ~ over an estimate, the tip and the hatching say it)
  const tip = (key) => { sc?.querySelectorAll("[data-sctip]").forEach((t) => { t.innerHTML = ""; }); const c = key && sc?.querySelector(`.sc-c[data-sbk="${key}"]`);
    const ch = !c && /^d\d+$/.test(key || "") ? sc?.querySelector(`.sc-oc[data-scord="${key.slice(1)}"]`) : null; // (a draft pick with no column in this pick: who took it, not among this pick's spots)
    if (ch) { const t = sc.querySelector("[data-scg]:not([hidden]) [data-sctip]"); if (t) t.innerHTML = `<i class="px-rn sc-tk" style="--c:var(--p${ch.dataset.scseat}, #888)">${esc(ch.dataset.scord)}</i> ${esc(g.players[+ch.dataset.scseat]?.name || "")} · ${f("not among the spots of this pick")}`; return; }
    if (!c) return; const t = c.closest("[data-scg]").querySelector("[data-sctip]"), est = c.classList.contains("est"), v = c.querySelector(".sc-vw").innerHTML, tk = c.querySelector(".sc-tk:not(.free)"); t.innerHTML = `<i class="px-rn sc-l${c.classList.contains("own") ? " me" : ""}">${c.querySelector(".sc-l").textContent}</i> <b>${v}</b>${est ? ` <span>${f("model estimate")}</span>` : ""}${tk ? ` · ${tk.outerHTML} ${f("took this spot")}` : ""}`; };
  const toCol = (key) => { const c = sc?.querySelector(`.sc-c[data-sbk="${key}"]`); if (!c) return; const n = +c.closest("[data-scg]").dataset.scg; if (g._scPick?.[pid] !== n && sc.querySelector(`[data-scg="${n}"]`).hidden) showPick(n); if (c.classList.contains("sc-hid") && !sc.classList.contains("all")) showAll(true); };
  const set = (key, keep = false, from = null) => {
    const S = (g._sbSel ||= {}), off = !keep && S.pid === pid && S.key === key; g._sbSel = off ? {} : { pid, key };
    el.querySelectorAll("[data-sbk].on, .sc-oc.on").forEach((e) => { e.classList.remove("on"); if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", "false"); });
    if (off) { tip(null); return; }
    const node = el.querySelector(`[data-sbk="${key}"][data-node]`)?.dataset.node ?? sc?.querySelector(`.sc-c[data-sbk="${key}"]`)?.dataset.scnode; // (the turn-order chip of the same spot lights too)
    if (node != null && node !== "") sc?.querySelectorAll(`.sc-oc[data-scnode="${node}"]`).forEach((c) => { c.classList.add("on"); c.setAttribute("aria-pressed", "true"); });
    toCol(key);
    el.querySelectorAll(`[data-sbk="${key}"]`).forEach((e) => { e.classList.add("on"); if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", "true"); });
    tip(key);
    if (from === "bar") { const tk = card.querySelector(`g[data-sbk="${key}"]`), r = tk?.getBoundingClientRect?.(); if (r && (r.bottom < 0 || r.top > innerHeight)) tk.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); } // (the spot off screen: the board comes into view)
  };
  sc?.querySelectorAll(".sc-ps [data-scp]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); showPick(+b.dataset.scp); fit(); }));
  // w47 a chip of the turn order: an own pick shows that pick; every chip lights the spot taken at that pick (its column in the pick on view, else only its ring on the board: taken before this pick)
  sc?.querySelectorAll(".sc-oc").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation(); if (b.dataset.scp) { showPick(+b.dataset.scp); fit(); }
    const nd = b.dataset.scnode, col = sc.querySelector(`[data-scg]:not([hidden]) .sc-c[data-scnode="${nd}"]`), key = col ? col.dataset.sbk : `d${b.dataset.scord}`;
    set(key, false, "bar");
  }));
  sc?.querySelectorAll("[data-scall]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); showAll(!sc.classList.contains("all")); }));
  fit(); if (typeof requestAnimationFrame === "function") requestAnimationFrame(fit);
  el.querySelectorAll("[data-sbk]").forEach((b) => {
    if (b.classList.contains("xtra")) return;
    const outside = !card.contains(b) || !!b.closest(".px-pickc"); // (a row of a pick's details: the board scrolls into view)
    const src = b.classList.contains("sc-c") ? "bar" : b.tagName === "g" ? "board" : null;
    b.addEventListener("click", (e) => { e.stopPropagation(); set(b.dataset.sbk, false, src); if (outside && b.classList.contains("on")) { const tk = card.querySelector(`g[data-sbk="${b.dataset.sbk}"]`); (tk || card).scrollIntoView?.({ block: "center", behavior: "smooth" }); } });
    if (b.tagName !== "BUTTON") b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set(b.dataset.sbk, false, src); } });
  });
  const S = g._sbSel; if (S?.pid === pid && S.key && card.querySelector(`[data-sbk="${S.key}"]`)) set(S.key, true, g._scTop?.pid === pid ? "keep" : null); // (a redraw: the list stays where it was)
}
