// v2.0.41 The two OVERVIEW BOARDS of the post-game review, both on the whole-board renderer of src/post-map.js (boardMap with o.fit: the whole island fits the phone width,
// any map: Island, 5-6 players, Seafarers with ships, Lake, Random shapes):
//   movesBoard  (Moves tab, top card): the reviewed player's set-up picks and later builds on the board at the end of the game, each with its move verdict (the Move quality icons and
//               colours, coach-rules qualityOf); a Weaker / Mistake / Blunder move with a better spot elsewhere shows that spot faintly (gold, dashed). A start row on the same card:
//               the start picks' verdict, the win chance after the set-up against the fair share, the picks' cost against best play and every pick's own verdict: the Start tab's own
//               facts, nothing new is computed. Badges that would overlap are nudged apart (a thin leader line back to their spot), so every badge keeps a tap target of its own.
//   startBoard  (Start tab, top card, w49 ONE frame): the board right after the set-up with the 15 best spots of the EMPTY board (before anyone placed, ranked by the
//               engine's win chance: the opening race, else the first picker's own check) as gold letters A to O; the chart under it shows the same 15 spots with the same
//               letters, and "Where everyone started" names every pick in that frame ("B · 29%", or "outside top 15"). Letters that would overlap are pushed apart (spread).
//               The pick rows below are the turn-time view, labelled so: "on your turn: 54%" against the best spot still free at that pick.
// Presentation only: every number is a fact of the store (m.F). Taps: a mark <-> its row (and the Moves list below); the selection lives on the game object, so a redraw while the
// review is still computing (the whole tab is drawn again) keeps it. The board is laid out for its MEASURED width (g._fitW, measured after the first draw; a different width redraws the card once).
import { esc, IC } from "./review-ui.js";
import { boardMap, startRoad, GOLD } from "./post-map.js";
import { qiIcon, qLabel, QGLYPH, f, humanNm } from "./post-ui.js";
import { QUALITY, qualityOf, starOf, pickGradeOf } from "./review/coach-rules.js";
import { startHard, startGood, VD_WORDS } from "./review/verdict.js";
import { isNL, tr } from "./i18n.js";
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
export function spread(bs, fixed, D, max, its = 120) {
  const pull = (w) => bs.forEach((a) => { a.x += (a.ax - a.x) * w; a.y += (a.ay - a.y) * w; const dx = a.x - a.ax, dy = a.y - a.ay, d = Math.hypot(dx, dy); if (d > max) { a.x = a.ax + (dx / d) * max; a.y = a.ay + (dy / d) * max; } });
  const pairs = () => { let n = 0; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], b = bs[j], DD = Math.max(D, (a.rr || 0) + (b.rr || 0)); let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d >= DD - 0.01) continue;
    if (d < 0.01) { const t = (j * 2.399) % (2 * Math.PI); dx = Math.cos(t); dy = Math.sin(t); d = 1; } // (two badges on one spot: a fixed angle per index)
    const p = (DD - d) / 2 + 0.05; a.x -= (dx / d) * p; a.y -= (dy / d) * p; b.x += (dx / d) * p; b.y += (dy / d) * p; n++;
  } return n; };
  // (w49 R4 the fixed marks: a disc { x, y, r }, a box { box: [x0, y0, x1, y1] } (a harbour badge) or a stroke { seg: [ax, ay, bx, by], r } (a road); a badge with rr keeps rr clear)
  const near = (a, o) => { if (o.box) { const [x0, y0, x1, y1] = o.box; return [Math.max(x0, Math.min(x1, a.x)), Math.max(y0, Math.min(y1, a.y)), 0, o]; }
    if (o.seg) { const [ax, ay, bx, by] = o.seg, vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((a.x - ax) * vx + (a.y - ay) * vy) / (vx * vx + vy * vy || 1))); return [ax + vx * t, ay + vy * t, o.r, o]; }
    return [o.x, o.y, o.r, o]; };
  const clear = () => { let n = 0; bs.forEach((a) => fixed.forEach((o) => { if (o.skip && o.skip(a)) return; const [cx, cy, r] = near(a, o), R = r + (a.rr || 0); let dx = a.x - cx, dy = a.y - cy, d = Math.hypot(dx, dy);
    if (d >= R) return; if (d < 0.01) { if (o.box) { const [x0, y0, x1, y1] = o.box, m = [[a.x - x0, -1, 0], [x1 - a.x, 1, 0], [a.y - y0, 0, -1], [y1 - a.y, 0, 1]].sort((p, q) => p[0] - q[0])[0]; dx = m[1]; dy = m[2]; } else if (o.seg) { const [ax, ay, bx, by] = o.seg, l = Math.hypot(bx - ax, by - ay) || 1; dx = -(by - ay) / l; dy = (bx - ax) / l; } else { dx = 0; dy = -1; } d = 1; }
    a.x = cx + (dx / d) * R; a.y = cy + (dy / d) * R; n++; })); return n; };
  for (let it = 0; it < its; it++) { if (it < its * 2 / 3) pull(0.04); const n = clear() + pairs(); if (!n) break; } // (the badges' own distance last: two badges never overlap, a token or a pill may be grazed in a crowd)
  return bs;
}
/** w49 R4 the Start board's badges, placed one by one (in the order given): each takes the nearest free place around its own spot, from its spot outwards (rings of
 *  angles), where it keeps clear of the fixed marks (spread's discs, boxes and strokes, each with the badge's rr) and of the badges already placed (D apart, or their rr's).
 *  Deterministic; a badge with no free place within `max` stays where it was least in the way. */
export function placeBadges(bs, fixed, D, max) {
  const near = (x, y, o) => { if (o.box) { const [x0, y0, x1, y1] = o.box; return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)); }
    if (o.seg) { const [ax, ay, bx, by] = o.seg, vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(x - ax - vx * t, y - ay - vy * t) - o.r; }
    return Math.hypot(x - o.x, y - o.y) - o.r; };
  const done = [];
  bs.forEach((b) => {
    const cost = (x, y) => { let c = 0; fixed.forEach((o) => { if (o.skip && o.skip(b)) return; const d = near(x, y, o) - (b.rr || 0); if (d < 0) c += -d; }); done.forEach((q) => { const d = Math.hypot(x - q.x, y - q.y) - Math.max(D, (b.rr || 0) + (q.rr || 0)); if (d < 0) c += -d * 2; }); return c; };
    let best = null;
    for (let i = 0; i <= 16 && !(best && best.c === 0); i++) { const r = (max * i) / 16, n = i ? Math.max(8, Math.round(6 * i)) : 1;
      for (let j = 0; j < n; j++) { const t = -Math.PI / 2 + (2 * Math.PI * j) / n, x = b.ax + r * Math.cos(t), y = b.ay + r * Math.sin(t), c = cost(x, y); if (!best || c < best.c - 1e-6) best = { x, y, c }; if (c === 0) break; } }
    b.x = best.x; b.y = best.y; done.push(b);
  });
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
/** w49 the board's letters: the top 15 spots of the EMPTY board (emptyTop), A..O, gold; a spot somebody took has a ring in that seat's colour. Letters that would overlap are
 *  pushed apart (spread: no two letters closer than D, clear of the number tokens where the room allows), with a thin line back to their spot when moved */
function codeOverlay(ctx, E) {
  const k = ctx.k || 1, z = ctx.z || 1, h = 20 / k, D = 23 / k, fs = 12.5 / k, gap = 2 / k, out = [], lines = [];
  const top = E ? E.top : [];
  // w49 R4 the badges: the 15 letters, and on every house outside the top 15 a dashed "15+" badge (the same mark as in the pick rows and the chips), in its seat's ring
  const bs = top.map((c) => { const [x, y] = ctx.nodeP(c.node); return { c, ax: x, ay: y, x, y, rr: h / 2 + 1 / k }; });
  (E?.order || []).filter((d) => !E.at.get(d.node)?.code).forEach((d) => { const [x, y] = ctx.nodeP(d.node); bs.push({ o: d, ax: x, ay: y, x, y, rr: 11.5 / k + 1 / k }); });
  const tokR = 11.5 * z, own = (b) => (b.c ? (b.c.took ? b.c.node : null) : b.o.node);
  // the fixed marks, each kept 2 px clear: the number tokens, the harbour badges (their box), the roads (a road from the badge's own house does not count)
  const fixed = (ctx.geo?.hexes || []).filter((hx) => hx.number).map((hx) => { const p = ctx.hexP(hx.id); return p ? { x: p[0], y: p[1] + (z - 1) * 4, r: tokR + gap } : null; }).filter(Boolean);
  (ctx.pills || []).forEach((p) => { const hw = p.hw ?? p.r, hh = p.hh ?? p.r * 0.6; fixed.push({ box: [p.x - hw - gap, p.y - hh - gap, p.x + hw + gap, p.y + hh + gap] }); });
  (ctx.roads || []).forEach((r) => { const [[ax, ay], [bx, by]] = r.ends, ns = ctx.geo?.edges?.[r.id]?.nodes || []; fixed.push({ seg: [ax, ay, bx, by], r: 4.2 + gap, skip: (b) => ns.includes(own(b)) }); });
  placeBadges([...bs.filter((b) => b.o || b.c.took), ...bs.filter((b) => !b.o && !b.c.took)], fixed, D, 4 * D); // (the badges on a house first: they stay on it where they can)
  bs.forEach((b) => {
    const { c, o, ax, ay, x, y } = b;
    ctx.grow(x, y, (o ? 15 / k : h / 2) + 4 / k);
    if (Math.hypot(x - ax, y - ay) > h * 0.45) lines.push(`<g class="sbl" aria-hidden="true"><line x1="${f1(ax)}" y1="${f1(ay)}" x2="${f1(x)}" y2="${f1(y)}" stroke="#3a2a08" stroke-opacity=".7" stroke-width="${f1(1.6 / k)}" stroke-linecap="round"/><circle cx="${f1(ax)}" cy="${f1(ay)}" r="${f1(2.6 / k)}" fill="${o ? "#fff" : GOLD}" stroke="#3a2a08" stroke-width="${f1(1 / k)}"/></g>`);
    if (o) { const r = 11.5 / k; // (the "15+" badge: a round white coin with a dashed edge, the size of a letter, its seat's colour around it; tapped: a pulsing ring in that colour)
      out.push(`<g class="sbo" data-sbout="${o.node}" data-seat="${o.pid}" aria-hidden="true" transform="translate(${f1(x)},${f1(y)})" style="--sc:var(--p${o.pid}, #888)"><circle class="rg" r="${f1(r + 5 / k)}" fill="none"/><circle r="${f1(r + 1.2 / k)}" fill="none" stroke="var(--p${o.pid}, #888)" stroke-width="${f1(3.4 / k)}"/><circle class="out" r="${f1(r)}" fill="#fff" stroke="#3a2a08" stroke-width="${f1(1.3 / k)}" stroke-dasharray="${f1(2.6 / k)} ${f1(2 / k)}"/><text y="${f1(11.5 / k * 0.36)}" text-anchor="middle" font-size="${f1(11.5 / k)}" font-weight="800" letter-spacing="${f1(-0.7 / k)}" fill="#3a2a08" font-family="Inter,sans-serif">15+</text></g>`);
      return; }
    const ring = c.took ? `<circle r="${f1(h / 2 + 1.2 / k)}" fill="none" stroke="var(--p${c.took.pid}, #888)" stroke-width="${f1(3.4 / k)}"/>` : "";
    out.push(`<g class="sbk code${c.est ? " est" : ""}${c.took ? " tk" : ""}" data-sbk="${c.key}" data-node="${c.node}" data-code="${c.code}" transform="translate(${f1(x)},${f1(y)})" tabindex="0" role="button" aria-label="${esc(f("Spot {x}", { x: c.code }))}"><circle class="hit" r="${f1(13 / k)}" fill="transparent"/><circle class="rg" r="${f1(h / 2 + 5 / k)}" fill="none"/>${ring}<circle r="${f1(h / 2 + 0.9 / k)}" fill="#3a2a08"/><circle r="${f1(h / 2 - 0.3 / k)}" fill="${GOLD}" stroke="#fff" stroke-width="${f1(1.3 / k)}"/><text y="${f1(fs * 0.36)}" text-anchor="middle" font-size="${f1(fs)}" font-weight="800" fill="#3a2a08" font-family="Inter,sans-serif">${c.code}</text></g>`);
  });
  // w48 every land node's position, for the chart <-> board link (src/board-link.js posMap): any spot can be lit, not only the ones with a letter
  const pos = landNodes(ctx.geo).map((n) => { const [px, py] = ctx.nodeP(n.id); return `${n.id}:${f1(px)},${f1(py)}`; }).join(";");
  return `<g data-blpos="${pos}"></g>` + lines.join("") + out.join("");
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
// ───────────────────────── w49 ONE frame: the top 15 spots of the EMPTY board ─────────────────────────
// The design critic (w48: 3.5/10) found three calculation frames mixed on one card. Now the board letters, the chart and everyone's picks share ONE frame: every spot of the
// empty board (before anyone placed), ranked by the engine's win chance, the best 15 named A to O. The turn-time view (the best spot still free at a pick) stays only in the
// pick rows, labelled "on your turn".
export const CODES = "ABCDEFGHIJKLMNO", TOPN = 15;
/** the empty board ranked: [{ node, v (win chance %, the first picker's), est, rank, code (A..O or null), key, ref (a fact), took (the draft pick that took it, or null) }].
 *  Source: the opening race (rv.open of any seat: every spot played out), else the first picker's own check of the first set-up pick (raced spots exact, the rest the model's
 *  estimate, estSpots). null before either exists. */
export function emptyTop(g, m) {
  const X = m?.F, R = g._rv, D = draftOrder(g); if (!X || !D.length) return null;
  const i0 = D[0].ri, first = D[0].pid, byNode = new Map(D.map((d) => [d.node, d]));
  const op = [R?.revs?.[m.pid]?.open, ...Object.values(R?.revs || {}).map((r) => r?.open)].find((o) => o && o.i === i0 && o.spots?.length) || null;
  const x0 = (R?.revs?.[first]?.results || []).find((y) => y.i === i0 && !y.skip) || null;
  const nodeOf = (c, k) => c.focus?.node ?? (k === 0 ? x0?.focus?.node ?? null : null);
  // (w49 R3 a spot the race dropped after one future (op.spots [node, w, 1], or a candidate with n < 2) still has the engine's quick read: kept as an estimate, so every pick has a number)
  const raw = op ? op.spots.map(([node, w, q]) => ({ node, v: pc(w), q: !!q }))
    : (x0?.cands || []).map((c, k) => ({ c, k })).filter(({ c }) => Number.isFinite(c.win)).map(({ c, k }) => ({ node: nodeOf(c, k), v: pc(c.win), q: !(k === 0 || c.n >= 2) }));
  const seen = new Set(), ok = (c) => c.node != null && Number.isFinite(c.v) && !seen.has(c.node) && seen.add(c.node), raced = raw.filter((c) => !c.q && ok(c));
  if (!raced.length) return null;
  const quick = raw.filter((c) => c.q && ok(c)).map((c) => ({ node: c.node, v: c.v, est: true }));
  const est = [...quick, ...estSpots(x0?.spots, raced.map((c) => ({ node: c.node, win: c.v }))).filter((c) => !seen.has(c.node)).map((c) => ({ node: c.node, v: c.win, est: true }))];
  // (the person picked first: their pick 1 IS the empty board; its checked spots carry the pick row's own facts, so "on your turn" and the chart say the same number)
  const sp0 = first === m.pid ? (m.start?.picks || []).find((q) => q.i === i0) : null;
  (sp0?.shortlist || []).forEach((c, k) => { const ref = X.slRef(sp0.n, k, sp0).win, v = X.v(ref), r = raced.find((q) => q.node === c.node); if (r && Number.isFinite(v)) { r.v = v; r.fref = ref; } });
  const all = [...raced.map((c) => ({ ...c, est: false })), ...est].sort((a, b) => b.v - a.v || (a.est ? 1 : 0) - (b.est ? 1 : 0) || a.node - b.node);
  all.forEach((c, i) => {
    c.rank = i + 1; c.code = i < TOPN ? CODES[i] : null; c.key = `t${c.node}`; c.took = byNode.get(c.node) || null;
    if (c.fref) { c.ref = c.fref; return; } const id = `eb.${c.node}`; X.put(id, first, "wc", c.v, c.est ? "fact.scEst" : "fact.scOpen", "review.opening"); c.ref = `${id}:${first}`;
  });
  X.put("eb.n", first, "count", Math.min(TOPN, all.length), "fact.scTop", "review.opening");
  return { first, src: op ? "open" : "check", all, top: all.slice(0, TOPN), at: new Map(all.map((c) => [c.node, c])), order: D, est: all.slice(0, TOPN).some((c) => c.est) };
}
/** the chart under the board: the 15 columns A..O (best on the left; y = win chance), each column's number its fact; a column somebody took is in that seat's colour with
 *  which of their picks it was (1 / 2). Under it: where everyone started, one row per seat (draft order), each pick a chip "B · 29%" in the same frame, or "outside top 15". */
function topChart(g, m, E, pid) {
  const X = m.F, n = E.top.length;
  const kOf = new Map(); { const c = new Map(); E.order.forEach((d) => { const k = (c.get(d.pid) || 0) + 1; c.set(d.pid, k); kOf.set(d.g, k); }); } // (a draft pick -> that seat's 1st / 2nd pick)
  const seatNm = (q) => { const nm = g.players[q]?.name || ""; return q === pid && m.you !== false ? f("You") : g.players[q]?.isHuman && (!nm || nm === "You" || nm === "Jij") ? humanNm(null, q) : esc(nm); };
  const mx = Math.max(1, ...E.top.map((c) => c.v)), top = Math.max(20, Math.ceil(mx / 10) * 10), ticks = []; for (let t = 0; t <= top; t += 20) ticks.push(t); // (w49 R2 the axis ends just above the best column: no empty band over the chart)
  const dot = (t) => (t ? `<i class="px-rn sc-tk${t.pid === pid ? " me" : ""}" style="--c:var(--p${t.pid}, #888)" aria-label="${esc(f("{x}, pick {n}", { x: seatNm(t.pid), n: kOf.get(t.g) }))}">${kOf.get(t.g)}</i>` : `<i class="sc-tk free" aria-hidden="true"></i>`);
  const cols = E.top.map((c) => `<button type="button" class="sc-c${c.took ? " own" : ""}${c.est ? " est" : ""}"${c.took ? ` style="--c-own:var(--p${c.took.pid}, #888)"` : ""} data-sbk="${c.key}" data-scv="${c.v}" data-scnode="${c.node}" data-sctook="${c.took ? `${c.took.pid}:${c.took.g}` : ""}" data-sccode="${c.code}" aria-pressed="false" aria-label="${esc(f("Spot {x}", { x: c.code }))}"><span class="sc-bar" style="--h:${(100 * c.v / top).toFixed(1)}%"><i class="sc-f"></i><span class="sc-top">${dot(c.took)}<span class="sc-vw">${X.n(c.ref, { cls: "sc-v", bare: true })}</span></span></span><i class="px-rn sc-l sc-cd${c.took?.pid === pid ? " me" : ""}">${c.code}</i></button>`).join("");
  const who = seatNm(E.first);
  const note = (info) => `<div class="sc-nt">${f("Win chance of a first settlement per spot.")} ${info}</div>`; // (w49 R4 one line; who it was played out for and the stripes: behind the (i))
  const leg = `<span>${f("Gold: free · colour: taken (1st or 2nd pick)")}</span>`; // (w49 R5 one line; the stripes are explained behind the (i))
  // where everyone started: the same frame (code · win chance), or "outside top 15"
  const seats = []; E.order.forEach((d) => { if (!seats.includes(d.pid)) seats.push(d.pid); });
  const chip = (d) => { const c = E.at.get(d.node), me = d.pid === pid ? " me" : "", lab = esc(f("pick {n}", { n: kOf.get(d.g) }));
    return c?.code ? `<button type="button" class="sc-sp${me}" style="--c:var(--p${d.pid}, #888)" data-scto="${c.key}" data-sccode="${c.code}"><i class="sc-cd" aria-hidden="true">${c.code}</i>${X.n(c.ref, { cls: "sc-dv" })}</button>`
      : `<button type="button" class="sc-sp sc-out${me}" style="--c:var(--p${d.pid}, #888)" data-scnode="${d.node}" data-sclab="${lab}" data-scout="1" aria-pressed="false" aria-label="${esc(c ? f("outside top {n}, win chance {n2}%", { n: TOPN, n2: Math.round(X.v(c.ref)) }) : f("outside top {n}", { n: TOPN }))}"><i class="sc-cd out" aria-hidden="true">15+</i>${c ? X.n(c.ref, { cls: "sc-dv" }) : ""}</button>`; }; // (w49 R4 "15+ · 26%": the same dashed badge as on the board; the full words in its label)
  const rows = seats.map((s) => `<div class="sc-sr${s === pid ? " me" : ""}"><i class="sc-sd" style="--c:var(--p${s}, #888)" aria-hidden="true"></i><span class="sc-sn"${s === pid && m.you !== false ? "" : " data-nm"}>${seatNm(s)}</span><span class="sc-ss">${E.order.filter((d) => d.pid === s).map(chip).join("")}</span></div>`).join("");
  const sum = `<div class="sc-sum" data-scsum><p class="sc-sb">${f("Where everyone started, on the empty board")}</p>${rows}</div>`;
  const open = g._infOpen?.sc ? " open" : "";
  const info = `<details class="su-inf sc-inf" data-inf="sc"${open}><summary aria-label="${f("About the numbers")}">i</summary><ul class="sc-iul"><li>${E.first === pid && m.you !== false ? f("Before anyone placed: the win chance of a first settlement on each spot, played out for you (you picked first).") : f("Before anyone placed: the win chance of a first settlement on each spot, played out for {x} (who picked first).", { x: who })}${E.est ? ` ${f("Striped: the model’s estimate.")}` : ""}</li><li>${f("One frame for the whole card: the empty board before anyone placed. The letters A to O are the same on the board, on the columns and in the chips.")}</li><li>${f("Gold: played out many times. Striped: the model’s quick estimate, a few points either way.")}</li><li>${f("Slide along the columns to see each spot on the board; tap the board or a chip to find a spot.")}</li></ul></details>`;
  return `<div class="sc" data-sc data-scn="${n}" data-scall="${E.all.map((c) => `${c.node}:${Math.round(c.v)}`).join(";")}"><div class="sc-h"><b class="sc-ti">${f("Top {n} spots of the empty board", { n })}</b></div>${note(info)}<div class="sc-pg" data-scg="s"><p class="sc-leg">${leg}</p><div class="sc-plot"><div class="sc-ax px-scale" aria-hidden="true">${ticks.map((t) => `<span style="bottom:${(100 * t / top).toFixed(1)}%">${t ? `${t}%` : "0"}</span>`).join("")}</div><div class="sc-cols" data-sclist style="--top:${top}">${cols}</div></div><div class="sc-ft"><span class="sc-tip" data-sctip aria-live="polite"></span></div>${sum}</div></div>`;
}
/** the set-up position: the event index of the first event after the set-up (every seat's settlements and roads, in the seat colours) */
const setupCut = (g) => { const ev = g.stats?.ev || [], c = ev.findIndex((e) => e[0] > 0); return c < 0 ? ev.length : c; };
/** the Start tab's board card: ALWAYS drawn with the board in the set-up position (m may still be null while the check starts; a seat without recorded picks, a thin or old
 *  review, any map). w49 ONE frame: the letters A..O on the board and the chart are the top 15 spots of the empty board (emptyTop); everyone's picks under the chart in that
 *  frame. The pick rows below are the other view, named so: "on your turn" (the best spot still free at that pick), each with a "Top 5" fold (det(p)). */
export function startBoard(g, m, pid, det = null) {
  let P = []; try { P = startSpots(g, m, pid); } catch (e) { console.error("start spots", e); P = []; }
  let E = null; try { E = m ? emptyTop(g, m) : null; } catch (e) { console.error("empty top", e); E = null; }
  const cut = setupCut(g), X = m?.F, fit = fitPx(g);
  const you = m ? m.you : !!g._rvIsYou?.(pid), name = esc(g.players[pid]?.name || "");
  const label = f("The board after the set-up with the 15 best spots of the empty board, A to O");
  let map = ""; try { map = boardMap(g, { upto: cut, fit, always: true, id: "sb", label, overlay: (ctx) => codeOverlay(ctx, E) }); } catch (e) { console.error("start board overlay", e); }
  if (!map) try { map = boardMap(g, { upto: cut, fit, always: true, id: "sb", label }); } catch (e) { console.error("start board", e); } // (the plain set-up board when the marks fail)
  const done = (() => { try { return !!g._rvReviewComplete(pid); } catch (_) { return true; } })();
  const live = !E ? `<p class="px-fn sb-live">${done && m ? "The top 15 of the empty board: not checked for this game." : "The top 15 of the empty board follows when the check is done."}</p>` : "";
  const turnW = (x) => (you ? f("on your turn: {x}", { x }) : f("on {y}’s turn: {x}", { y: name, x }));
  const pct = (ref) => (X?.has(ref) ? `${Math.round(X.v(ref))}%` : "");
  const openN = g._pxPick ?? null;
  const coin = (node) => { if (!E) return ""; const c = E.at.get(node); return c?.code ? `<i class="sc-cd" role="img" aria-label="${esc(f("Spot {x}", { x: c.code }))}">${c.code}</i>` : `<i class="sc-cd out" role="img" aria-label="${esc(f("outside top {n}", { n: TOPN }))}">15+</i>`; };
  const DS = []; // (w49 R5 every pick's turn-minus-empty-board differences: the one reason line under the rows)
  const rows = P.map((p) => {
    const nn = p.sp?.n ?? p.n, d = p.sp && m ? m.ds.find((x) => x.i === p.i) : null, q = d ? pickGradeOf(d) : null, st = q === "good" && d && starOf(d);
    const mineT = `<i class="sb-t me" style="--c:var(--p${pid})">${p.n}</i>`, icon = q ? qiIcon(q, 20, st) : mineT, lab = `<b>${f("Pick {n}", { n: p.n })}</b>`;
    const pickLab = esc(you ? f("your pick {n}", { n: p.n }) : f("pick {n}", { n: p.n }));
    if (!(p.sp && X)) return `<div class="sb-pk" data-sbp="${p.n}"><div class="sb-rl"><button type="button" class="sb-r" data-sbk="p${p.n}" data-node="${p.node}" data-sblab="${pickLab}" aria-pressed="false">${mineT}${lab}</button></div><p class="px-fn sb-wait">${m && done ? "Best free spot: not checked for this pick" : "Best free spot: still being checked"}</p></div>`;
    const top0 = p.sp.shortlist?.[0], good = p.sp.followed || p.rk === 0, bestRef = top0 && !top0.played ? X.slRef(nn, 0, p.sp) : null; // (a pick within 2 points of the best: "Good pick", as on the Moves board)
    // w49 R5 ONE sign: the row's loss "−7 pp" in a verdict pill on every pick ("Mistake · −7 pp", "Close to best · −1 pp", "Best free spot"); R6 the pill on the pick line itself,
    // with the grade's icon (no second icon); every number of the row tagged "on your turn" (never a bare 38% next to the chart's 38s); "Best free" a plain line
    const NB = "\u202f"; // (a thin no-break space: "−7 pp")
    const cost = `pick${nn}.cost`, cv = X.has(cost) ? Math.round(X.v(cost)) : null, num = X.has(cost) ? `${X.n(cost, { bare: true })}<span class="sb-pp">${NB}pp</span>` : "";
    const word = p.rk === 0 ? f("Best free spot") : good ? (cv ? f("Close to best") : f("Good pick")) : (q ? `<span data-i18n-skip>${esc(qLabel(st ? "star" : q))}</span>` : f("Weaker pick"));
    const ok = `<span class="${good ? "px-ok" : "px-no"} sb-vp" data-sbvq="${good ? "ok" : q || "no"}">${q ? qiIcon(q, 16, st) : ""}${word}${p.rk !== 0 && cv ? ` <span class="sb-gc">${num}</span>` : ""}</span>`;
    const ot = `<small class="sb-ot">${you ? f("on your turn") : f("on their turn")}</small>`;
    const head = `<button type="button" class="sb-r" data-sbk="p${p.n}" data-node="${p.node}" data-sblab="${pickLab}" data-sbv="${esc(turnW(pct(`pick${nn}.win`)))}" aria-pressed="false" data-sbq="${q || "none"}">${q ? "" : mineT}<b class="sb-pn">${f("Pick {n}", { n: p.n })}</b>${coin(p.node).replace('class="sc-cd out"', `class="sc-cd out" style="--c:var(--p${pid}, #888)"`)}<span class="sb-wt">${ot}${X.n(`pick${nn}.win`, { cls: "sb-w" })}</span>${ok}</button>`;
    const best = bestRef && p.rk !== 0 ? `<button type="button" class="sb-c sb-bst" data-sbk="b${p.n}${RANK[0]}" data-node="${top0.node}" data-sblab="${esc(f("best free spot"))}" data-sbv="${esc(turnW(pct(bestRef.win)))}" aria-pressed="false"><span>${f("Best free:")}</span>${coin(top0.node)}<span class="sb-wt">${ot}${X.n(bestRef.win, { cls: "sb-bw" })}</span></button>` : "";
    // w49 R6 why the best free spot was not A: the top-15 letters above it that were taken (or next to a settlement) by this pick, and those still free but worth less on the turn
    let freeL = "";
    const dgi = E?.order.find((d) => d.node === p.node && d.pid === pid), fs = dgi ? freeSet(g, E.order, dgi.i) : null;
    if (E && fs) {
      const ref = E.at.get(p.rk === 0 ? p.node : top0?.node), lim = ref?.code ? ref.rank : TOPN + 1, above = E.top.filter((c) => c.rank < lim && c.node !== p.node);
      const gone = above.filter((c) => !fs.has(c.node)).map((c) => c.code), still = above.filter((c) => fs.has(c.node));
      const sl = p.sp.shortlist || [], stillT = still.map((c) => { const k = sl.findIndex((x) => x.node === c.node), r = k >= 0 ? X.slRef(nn, k, p.sp).win : null; return `<span class="sb-fc" data-i18n-skip>${c.code}</span>${r && X.has(r) ? ` ${X.n(r)}` : ""}`; });
      const parts = [gone.length ? `<span>${f("Already taken or next to a settlement: {x}.", { x: gone.join(", ") })}</span>` : "", still.length ? `<span>${you ? f("Still free, but worth less on your turn:") : f("Still free, but worth less on their turn:")}</span> ${stillT.join(", ")}.` : ""].filter(Boolean);
      if (parts.length) freeL = `<p class="px-fn sb-fr" data-sbfree="${gone.join("")}">${parts.join(" ")}</p>`;
    }
    // w49 R4 the empty-board numbers in ONE small grey line under the row ("Empty board: O 33%, G 37%."); R5 the reason once, under the last pick (startBoard: why)
    const eb = (node) => { const e = E?.at.get(node); return e?.ref && X.has(e.ref) ? { x: e.code || "15+", ref: e.ref } : null; };
    const e1 = eb(p.node), e2 = best ? eb(top0.node) : null;
    let why = "";
    if (e1) {
      const tpl = e2 ? "Empty board: {x} {a}, {y} {b}." : "Empty board: {x} {a}.", vars = e2 ? { x: e1.x, a: [e1.ref], y: e2.x, b: [e2.ref] } : { x: e1.x, a: [e1.ref] };
      [[e1.ref, `pick${nn}.win`], ...(e2 ? [[e2.ref, bestRef.win]] : [])].forEach(([u, t]) => DS.push(Math.round(X.v(t)) - Math.round(X.v(u))));
      why = `<p class="px-fn sb-eb">${X.ph(tpl, vars)}</p>`;
    }
    const body = det ? det(p.sp) : "", on = openN === nn && !!body;
    const tog = body ? `<button type="button" class="sb-tog" data-pxpick="${nn}" aria-expanded="${on}" aria-controls="sbd${nn}" aria-label="${f("Best 5 spots for pick {n}", { n: nn })}"><span class="sb-tl">${f("Best 5 spots")}</span><svg class="px-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : "";
    return `<div class="sb-pk${on ? " open" : ""}" data-sbp="${p.n}"><div class="sb-rl">${head}${best}</div>${freeL}${why}${tog ? `<div class="sb-tg">${tog}</div>` : ""}${body ? `<div class="px-pickc" id="sbd${nn}" data-pick="${nn}"${on ? "" : " hidden"}>${body}</div>` : ""}</div>`;
  }).join("");
  const turnS = you ? "your turn" : "their turn", fp = E && E.order[0]?.pid === pid;
  const reason = !DS.length ? "" : `<p class="px-fn sb-eb sb-ebr">${DS.every((d) => d === 0) ? (fp && P.length === 1 ? `The same on ${turnS}: nobody had built yet.` : `The same on ${turnS}.`) : DS.every((d) => d >= 0) ? `Higher on ${turnS} than on the empty board: others’ settlements changed the board.` : DS.every((d) => d <= 0) ? `Lower on ${turnS} than on the empty board: others’ settlements changed the board.` : `Different on ${turnS} than on the empty board: others’ settlements changed the board.`}</p>`;
  const rowsH = P.length ? `<div class="sb-th"><b>${you ? f("Your picks, on your turn") : f("{x}’s picks, on their turn", { x: name })}</b><p class="px-fn">${f("Win chance at the moment of each pick, against the best spot still free then.")}</p></div>` : "";
  const keyInfo = `<details class="su-inf sb-inf" data-inf="sb"${g._infOpen?.sb ? " open" : ""}><summary aria-label="${f("About the numbers")}">i</summary><p>Tile numbers are dice numbers. Dots = how often that number rolls (more dots, more income). Win chance also counts the resource mix and room to expand, not only dots.</p></details>`;
  const key = E ? `<div class="sb-key"><span class="px-fn">${f("A to O: the 15 best spots of the empty board (A = the best). Ring: who took it.")}</span> ${keyInfo}</div>` : "";
  const none = P.length ? "" : `<p class="px-fn sb-none">No set-up picks were recorded for this player.</p>`;
  return `<section class="rv-card px-card px-sb bd-card" data-sbcard="${pid}" data-fit="${fit}"><div class="rv-gt"><b>Start on the board</b><small>${f("the empty board, top 15")}</small></div>${map || ""}<p class="px-fn sb-cap" data-sbcap data-i18n-skip aria-live="polite"></p>${live}${key}${none}${E ? topChart(g, m, E, pid) : ""}${rowsH}<div class="sb-rows">${rows}</div>${reason}</section>`;
}
/** the last resort of the Start tab's top card (startBoard threw): the board in the set-up position on its own, never an empty tab */
export function startBoardPlain(g, pid) {
  let map = ""; try { map = boardMap(g, { upto: setupCut(g), always: true, id: "sb", label: "The board after the set-up" }); } catch (e) { console.error("start board plain", e); }
  return `<section class="rv-card px-card px-sb bd-card" data-sbplain="${pid}"><div class="rv-gt"><b>Start on the board</b></div>${map}</section>`;
}
/** taps: a letter on the board, a column, a chip, a pick row or a row of a pick's "Top 5" fold (data-sbk; outside the card: the board scrolls into view) lights every element
 *  with the same key and its spot on the board (src/board-link.js: a ghost settlement with its label); the selection survives a redraw (g._sbSel) */
export function bindStartBoard(g, el, m, det = null) {
  let card = el.querySelector("[data-sbcard]"); if (!card) return;
  const pid = +card.dataset.sbcard;
  if (m !== undefined && measured(g, card)) { const t = document.createElement("div"); t.innerHTML = startBoard(g, m, pid, det); const nc = t.firstElementChild; if (nc) { card.replaceWith(nc); card = nc; } }
  // the "Top 5" button of a pick row unfolds that pick's details in place (one open at a time; g._pxPick keeps it over a redraw)
  card.querySelectorAll("[data-pxpick]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation(); const n = +b.dataset.pxpick, open = g._pxPick !== n; g._pxPick = open ? n : null;
    card.querySelectorAll("[data-pxpick]").forEach((x) => { const on = open && +x.dataset.pxpick === n; x.setAttribute("aria-expanded", String(on)); x.closest(".sb-pk")?.classList.toggle("open", on); const d = card.querySelector(`.px-pickc[data-pick="${x.dataset.pxpick}"]`); if (d) d.hidden = !on; });
  }));
  const sc = card.querySelector("[data-sc]"), svg = card.querySelector("svg.px-mapsvg");
  if (card._bl) card._bl.destroy();
  const L0 = svg ? (card._bl = createBoardLink(svg)) : null;
  const L = L0 && Object.assign(Object.create(L0), { highlight: (id, o = {}) => L0.highlight(id, { ...o, label: tr(o.label || ""), value: tr(o.value || "") }) }); // (a ghost's label is svg text the localizer does not see: Dutch here)
  const fit = () => { sc?.querySelectorAll("[data-sclist]").forEach((l) => { const c = l.querySelector(".sc-c"); if (c) { l.classList.toggle("thin", c.offsetWidth < 12); l.classList.toggle("narrow", c.offsetWidth < 15); } }); };
  const colOf = (key) => sc?.querySelector(`.sc-c[data-sbk="${key}"]`) || null;
  // w49 R3 a spot outside the top 15: the ghost on its spot without a label (a pill there would cover the letters); its words under the board
  const allV = new Map((sc?.dataset.scall || "").split(";").filter(Boolean).map((t) => t.split(":"))), capEl = card.querySelector("[data-sbcap]");
  const cap = (txt) => { if (capEl) capEl.textContent = txt || ""; };
  const outTxt = (node, who) => `${who ? `${who}: ` : ""}${tr(f("outside top {n}", { n: TOPN }))}${allV.has(String(node)) ? ` · ${allV.get(String(node))}%` : ""}`;
  // w49 R4 a house outside the top 15: its own "15+" badge pulses in the seat's colour (no grey ghost over the house); an empty spot: the ghost
  const sboOff = () => card.querySelectorAll("g.sbo.on").forEach((e) => e.classList.remove("on"));
  const outLite = (node, who) => { sboOff(); const h = card.querySelector(`g.sbo[data-sbout="${node}"]`); if (h) { L?.clear(); h.classList.add("on"); } else L?.highlight(node, {}); cap(outTxt(node, who)); };
  const colTxt = (c) => ({ label: f("Spot {x}", { x: c.dataset.sccode }), value: `${c.querySelector(".sc-v")?.textContent || ""}%` });
  const tipCol = (c) => { const t = sc?.querySelector("[data-sctip]"); if (!t) return; const tk = c.querySelector(".sc-tk:not(.free)");
    t.innerHTML = `<span>${f("Spot")}</span> <i class="sc-cd">${esc(c.dataset.sccode)}</i> · <b>${c.querySelector(".sc-vw").innerHTML}%</b>${c.classList.contains("est") ? ` · <span>${f("estimate")}</span>` : ""}${tk ? ` · ${tk.outerHTML} ${f("took this spot")}` : ` · <span>${f("nobody took it")}</span>`}`; };
  const tip = (key) => { sc?.querySelectorAll("[data-sctip]").forEach((t) => { t.innerHTML = ""; }); const c = key && colOf(key); if (c) tipCol(c); };
  const ghost = (c) => { if (!L || !c) return; L.highlight(c.dataset.scnode, { ...colTxt(c), color: c.classList.contains("own") ? getComputedStyle(c).getPropertyValue("--c-own").trim() || undefined : undefined }); };
  const set = (key, keep = false, from = null) => {
    const S = (g._sbSel ||= {}), off = !keep && S.pid === pid && S.key === key; g._sbSel = off ? {} : { pid, key };
    el.querySelectorAll("[data-sbk].on").forEach((e) => { e.classList.remove("on"); if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", "false"); });
    cap(""); sboOff();
    if (off) { tip(null); L?.clear(); return; }
    el.querySelectorAll(`[data-sbk="${key}"]`).forEach((e) => { e.classList.add("on"); if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", "true"); });
    const col = colOf(key); tip(key);
    if (col) ghost(col);
    else { const src = el.querySelector(`[data-sbk="${key}"][data-node]`), node = src?.dataset.node; if (node != null && node !== "") L?.highlight(node, { label: src.dataset.sblab || "", value: src.dataset.sbv || "" }); else L?.clear(); }
    if (from === "bar" && L && col) { clearTimeout(card._peekT); if (L.peek(true, col.getBoundingClientRect(), { beside: col.closest("[data-sclist]")?.getBoundingClientRect(), vis: visRect(col) })) card._peekT = setTimeout(() => { if (!g._scScrub) L.peek(false); }, 2000); } // (the board off screen: its small copy floats ~2 s)
  };
  // a chip of "Where everyone started": its column and its spot; outside the top 15: its spot on the board with "outside top 15"
  sc?.querySelectorAll("[data-scto]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); set(b.dataset.scto, false, "bar"); }));
  sc?.querySelectorAll("[data-scout]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation(); const key = `n${b.dataset.scnode}`, S = g._sbSel, off = S?.pid === pid && S.key === key;
    el.querySelectorAll("[data-sbk].on, [data-scout].on").forEach((x) => { x.classList.remove("on"); x.setAttribute("aria-pressed", "false"); }); tip(null);
    if (off) { g._sbSel = {}; L?.clear(); cap(""); sboOff(); return; }
    const who = `${b.closest(".sc-sr")?.querySelector(".sc-sn")?.textContent || ""}, ${tr(b.dataset.sclab || "")}`;
    g._sbSel = { pid, key, out: b.dataset.scnode, who }; b.classList.add("on"); b.setAttribute("aria-pressed", "true"); outLite(b.dataset.scnode, who);
  }));
  // SCRUB: a finger slid along the columns lights each one in turn (the tip and the ghost on the board follow it); let go: that column is selected. The page still scrolls
  // up and down (touch-action: pan-y). With the board out of view a small copy of it floats beside the chart while scrubbing (board-link peek)
  sc?.querySelectorAll("[data-sclist]").forEach((l) => {
    let on = null, moved = false, x0 = 0;
    const at = (x) => { let best = null, bd = 1e9; l.querySelectorAll(".sc-c").forEach((c) => { const r = c.getBoundingClientRect(), d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0; if (d < bd) { bd = d; best = c; } }); return best; };
    const lite = (c) => { if (!c || c === on) return; on?.classList.remove("scrub"); on = c; c.classList.add("scrub"); tipCol(c); ghost(c); };
    l.addEventListener("pointerdown", (e) => { if (e.button > 0) return; on = null; moved = false; x0 = e.clientX; l._scrub = e.pointerId; g._scScrub = true; });
    l.addEventListener("pointermove", (e) => { if (l._scrub !== e.pointerId) return; if (!moved && Math.abs(e.clientX - x0) < 6) return; if (!moved) { moved = true; try { l.setPointerCapture(e.pointerId); } catch (_) {} L?.peek(true, l.getBoundingClientRect()); } lite(at(e.clientX)); });
    const release = () => { if (!g._scScrub) return; g._scScrub = false; const h = g._rvDrawHeld; if (h && g._rvEl && !g._pxBoardEl) setTimeout(() => { if (!g._scScrub && g._rvDrawHeld) g._rvDrawReview?.(g._rvDrawHeld.selI); }, 0); }; // (a redraw held while scrubbing runs now)
    const end = (e, ok) => { if (l._scrub !== e.pointerId) return; l._scrub = null; release(); on?.classList.remove("scrub"); L?.peek(false); if (moved && ok && on) { l._noClick = true; setTimeout(() => { l._noClick = false; }, 0); set(on.dataset.sbk, true, "scrub"); } else if (moved) { const S = g._sbSel; if (S?.pid === pid && S.key) set(S.key, true, "keep"); else { tip(null); L?.clear(); } } on = null; };
    l.addEventListener("pointerup", (e) => end(e, true)); l.addEventListener("pointercancel", (e) => end(e, false));
    l.addEventListener("click", (e) => { if (l._noClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  });
  // BOARD TAP: a spot of the board with no letter: in the top 15 its column, else "outside top 15" (a land spot)
  L?.onBoardTap((node, ev) => {
    if (node == null || ev?.target?.closest?.("g.sbk")) return; const c = sc?.querySelector(`.sc-c[data-scnode="${node}"]`);
    if (c) { set(c.dataset.sbk, true, "board"); return; }
    if (!sc) return; set(`n${node}`, true, null); g._sbSel = { pid, key: `n${node}`, out: String(node) }; outLite(node, ""); // (out: a redraw lights it again)
  });
  card.querySelectorAll("details[data-inf]").forEach((d) => d.addEventListener("toggle", () => { (g._infOpen ||= {})[d.dataset.inf] = d.open; })); // (an open (i) stays open while the review redraws the tab)
  fit(); if (typeof requestAnimationFrame === "function") requestAnimationFrame(fit);
  el.querySelectorAll("[data-sbk]").forEach((b) => {
    const outside = !card.contains(b) || !!b.closest(".px-pickc"); // (a row of a pick's details: the board scrolls into view)
    const src = b.classList.contains("sc-c") ? "bar" : b.tagName === "g" ? "board" : null;
    b.addEventListener("click", (e) => { e.stopPropagation(); set(b.dataset.sbk, false, src); if (outside && b.classList.contains("on")) card.querySelector(".px-map")?.scrollIntoView?.({ block: "center", behavior: "smooth" }); });
    if (b.tagName !== "BUTTON") b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set(b.dataset.sbk, false, src); } });
  });
  const S = g._sbSel;
  if (S?.pid === pid && S.out != null) { const b = S.who ? sc?.querySelector(`[data-scout][data-scnode="${S.out}"]`) : null; b?.classList.add("on"); b?.setAttribute("aria-pressed", "true"); outLite(S.out, S.who || ""); }
  else if (S?.pid === pid && S.key && el.querySelector(`[data-sbk="${S.key}"]`)) set(S.key, true, "keep"); // (a redraw: the selection stays)
}
