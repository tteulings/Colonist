// v2.0.41 The two OVERVIEW BOARDS of the post-game review, both on the whole-board renderer of src/post-map.js (boardMap with o.fit: the whole island fits the phone width,
// any map: Island, 5-6 players, Seafarers with ships, Lake, Random shapes):
//   movesBoard  (Moves tab, top card): the reviewed player's set-up picks and later builds on the board at the end of the game, each with its move verdict (the Move quality icons and
//               colours, coach-rules qualityOf); a Weaker / Mistake / Blunder move with a better spot elsewhere shows that spot faintly (gold, dashed). A start row on the same card:
//               the start verdict (src/review/verdict.js: the start part su.start against the fair share, the same thresholds as the why-verdict), the win chance after the set-up,
//               the picks' cost against best play and every pick's own verdict: the Start tab's own facts, nothing new is computed.
//   startBoard  (Start tab, top card): the board right after the set-up with every set-up pick of the player (numbered in the seat colour, with its road or ship) and the best spots the
//               review found for each pick (gold, "1a" = the best spot for pick 1), always visible; the picks show at once, the best spots as the check reaches them.
// Presentation only: every number is a fact of the store (m.F). Taps: a mark <-> its row (and the Moves list below); the selection lives on the game object, so a redraw while the
// review is still computing (the whole tab is drawn again) keeps it.
import { esc, IC } from "./review-ui.js";
import { boardMap, startRoad, GOLD } from "./post-map.js";
import { qiIcon, qLabel, QGLYPH, f } from "./post-ui.js";
import { QUALITY, qualityOf } from "./review/coach-rules.js";
import { TH, startWeak, VD_WORDS } from "./review/verdict.js";
import { isNL } from "./i18n.js";

const f1 = (v) => (+v).toFixed(1);
const LOC = (x) => !!x && (x.node != null || x.city != null || x.edge != null);
const atKey = (x) => (x.edge != null ? `e${x.edge}` : `n${x.city ?? x.node}`);
const GHOST = new Set(["weak", "mistake", "blunder"]);
/** the px width the board is drawn at inside a review card (the scroller, the card's margins and padding, the map's -6px bleed) */
export function fitPx(g) {
  let w = 0; try { w = g._rvEl?.querySelector(".rv-scroll")?.clientWidth || g._rvEl?.clientWidth || 0; } catch (_) { w = 0; }
  if (!w) w = typeof innerWidth === "number" ? innerWidth : 360;
  return Math.max(240, Math.min(w - 20, 460) - 20 - 24 + 12);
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
function movesOverlay(ctx, marks, ghosts, sel, g) {
  const k = ctx.k || 1, rN = 9.5 / k, rE = 7.6 / k, sw = 1.6 / k, out = [];
  ghosts.forEach((d) => {
    const x = d.x.best.focus, [cx, cy, e] = at(ctx, x), on = sel === d.i ? " on" : "";
    ctx.grow(cx, cy, 14 / k);
    const body = e ? `<line x1="${f1(e[0][0] - cx)}" y1="${f1(e[0][1] - cy)}" x2="${f1(e[1][0] - cx)}" y2="${f1(e[1][1] - cy)}" stroke="${GOLD}" stroke-width="${f1(6 / k)}" stroke-linecap="round" stroke-dasharray="${f1(4 / k)} ${f1(3 / k)}"/>`
      : `<circle r="${f1(rN * 1.05)}" fill="${GOLD}" fill-opacity=".3" stroke="${GOLD}" stroke-width="${f1(2.2 / k)}" stroke-dasharray="${f1(4 / k)} ${f1(3 / k)}"/>`;
    out.push(`<g class="mbg${on}" data-mbk="${d.i}" data-mbghost="${d.i}" data-at="${atKey(x)}" transform="translate(${f1(cx)},${f1(cy)})"><circle class="hit" r="${f1(13 / k)}" fill="transparent"/><circle class="rg" r="${f1(rN + 4 / k)}" fill="none"/>${body}</g>`);
  });
  const seen = new Map(); marks.forEach((d) => { const key = atKey(d.x.focus); seen.set(key, [...(seen.get(key) || []), d]); });
  seen.forEach((list) => list.forEach((d, j) => {
    const q = qualityOf(d), edge = d.x.focus.edge != null, r = edge ? rE : rN, [x0, y0] = at(ctx, d.x.focus), cx = x0 + (j - (list.length - 1) / 2) * r * 1.9, cy = y0, on = sel === d.i ? " on" : "";
    ctx.grow(cx, cy, r + 6 / k);
    const when = d.k === "setup" ? "Set-up" : f("Turn {n}", { n: d.t });
    out.push(`<g class="mbk q-${q}${on}" data-mbk="${d.i}" data-q="${q}" data-at="${atKey(d.x.focus)}" transform="translate(${f1(cx)},${f1(cy)})" tabindex="0" role="button" aria-label="${esc(`${when}: ${qLabel(q)}`)}"><circle class="hit" r="${f1(Math.max(r + 4 / k, 12 / k))}" fill="transparent"/><circle class="rg" r="${f1(r + 3.4 / k)}" fill="none"/><circle r="${f1(r)}" fill="var(--q-${q})" stroke="#fff" stroke-width="${f1(sw)}"/><g transform="translate(${f1(-r)},${f1(-r)}) scale(${(2 * r / 24).toFixed(3)})" style="color:var(--q-ink)">${QGLYPH[q]}</g></g>`);
  }));
  void g; return out.join("");
}
/** the start row: the start picks' verdict (the worst Move quality of the picks: the same icons as the list), the win chance after the set-up against the fair share, before any pick,
 *  the picks' cost against best play (startCost), every pick (the Start tab's own facts and its "Good pick" rule), and the why-verdict's own start theme when it fires
 *  (src/review/verdict.js: the start part su.start = after - prior; weak at -F/3, strong at F: "A hard start" / "A strong start", the Overview's words). Nothing new is computed. */
function startRow(g, m) {
  const X = m.F, S = m.start, F = X.v("su.fair") ?? X.v("fair"), part = X.has("su.start") ? X.v("su.start") : null, lg = isNL() ? "nl" : "en";
  const pd = (S?.picks || []).map((p) => ({ p, d: m.ds.find((x) => x.i === p.i) })), qs = pd.map(({ d }) => (d ? qualityOf(d) : null)).filter(Boolean);
  const worst = qs.length && qs.length === pd.length ? QUALITY[Math.max(...qs.map((q) => QUALITY.indexOf(q)))] : null;
  const theme = part == null || F == null ? null : part >= F * TH.startStrong ? "strong" : startWeak(part, F) ? "start" : null;
  const tag = theme ? ` <span class="mb-vt ${theme === "strong" ? "up" : "dn"}" data-i18n-skip>${esc(VD_WORDS[lg].th[theme].t)}</span>` : "";
  const head = worst ? `<p class="mb-sth"><span class="mb-sv">${qiIcon(worst, 18)}<b>Start picks:</b> <span data-i18n-skip>${esc(qLabel(worst))}</span></span>${tag}</p>` : `<p class="mb-sth"><span class="mb-sv"><b>Start picks:</b> <span>still computing</span></span></p>`;
  const after = X.has("su.after") ? ["su.after", "su.fair"] : X.has("vd.after") && X.has("fair") ? ["vd.after", "fair"] : null;
  const line = after ? `<p class="mb-sl">${X.ph("{a} after the set-up (fair share {b})", { a: [after[0]], b: [after[1]] })}</p>` : X.has("su.fair") ? `<p class="mb-sl">${X.ph("fair share {b} for now", { b: ["su.fair"] })}</p>` : "";
  const fn = X.has("startCost") ? `<p class="px-fn">${X.has("su.prior") && after ? X.ph("{a} before any pick · picks {c} vs best", { a: ["su.prior"], c: ["startCost"] }) : X.ph("picks {c} vs best", { c: ["startCost"] })}</p>` : "";
  const picks = pd.map(({ p, d }) => { const q = d ? qualityOf(d) : null, good = p.followed || p.shortlist?.[0]?.played; return `<button type="button" class="mb-pc" data-mbsel="${p.i}" aria-pressed="false">${q ? qiIcon(q, 18) : ""}<b>${f("Pick {n}", { n: p.n })}</b>${good ? "" : X.d(`pick${p.n}.cost`)}</button>`; }).join("");
  void g; return `<div class="mb-st" data-mbstart>${head}${line}${fn}${picks ? `<div class="mb-pcs">${picks}</div>` : ""}</div>`;
}
/** the Moves tab's top card. rowOf(d): the html of the move's row (post-tabs mvRow), shown under the board for the selected mark */
export function movesBoard(g, m, rowOf) {
  const pid = m.pid, { marks, ghosts } = movesMarks(m), S = (g._mbSel ||= {}), sel = S.pid === pid ? S.i : null;
  const ev = g.stats?.ev || [];
  const map = boardMap(g, { upto: ev.length, fit: fitPx(g), dim: pid, always: true, id: "mb", label: f("{x} moves on the board, each marked with its verdict", { x: m.you ? "Your" : esc(m.me.name) + "’s" }), overlay: (ctx) => movesOverlay(ctx, marks, ghosts, sel, g) });
  const cnt = {}; marks.forEach((d) => { const q = qualityOf(d); cnt[q] = (cnt[q] || 0) + 1; });
  QUALITY.forEach((q) => { if (cnt[q]) m.F.put(`mb.${q}`, pid, "count", cnt[q], "fact.mbMarks", "board marks"); }); // the legend's counts: the marks on the board per quality (facts, like every number on screen)
  const lg = `<div class="mb-lg" data-mblg>${QUALITY.filter((q) => cnt[q]).map((q) => `<span data-mbq="${q}">${qiIcon(q, 16)}${m.F.n(`mb.${q}`)}<span data-i18n-skip>${esc(qLabel(q))}</span></span>`).join("")}${ghosts.length ? `<span class="gh"><i class="mb-gh" aria-hidden="true"></i>Better spot</span>` : ""}</div>`;
  const all = [...new Map([...marks, ...ghosts].map((d) => [d.i, d])).values()].sort((a, b) => a.i - b.i);
  const rows = all.map((d) => `<div class="mb-row" data-mbrow="${d.i}"${d.i === sel ? "" : " hidden"}>${rowOf(d).replace(/ data-rvj="/g, ' data-mbgo="').replace(/ data-rvq="[^"]*"/g, "").replace(/ data-fam="[^"]*"/g, "")}<button type="button" class="px-link mb-find" data-mbfind="${d.i}">Find it in the list${IC.chev}</button></div>`).join("");
  const live = (() => { try { return g._rvReviewComplete(pid) ? "" : `<p class="px-fn mb-live">Still checking: more marks appear as moves are checked.</p>`; } catch (_) { return ""; } })();
  return `<section class="rv-card px-card px-mb bd-card" data-mbcard="${pid}"><div class="rv-gt"><b>${m.you ? "Your moves on the board" : f("{x}’s moves on the board", { x: esc(m.me.name) })}</b><small>tap a mark</small></div>${startRow(g, m)}${map || ""}${lg}${live}<div class="mb-rows">${rows}</div></section>`;
}
export function bindMovesBoard(g, el, m) {
  const card = el.querySelector("[data-mbcard]"); if (!card) return;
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
  const marked = new Set([...card.querySelectorAll("[data-mbk]")].map((e) => e.dataset.mbk));
  el.querySelectorAll("[data-rvj]").forEach((b) => { if (!marked.has(b.dataset.rvj)) return; b.addEventListener("click", () => { g._mbSel = { pid, i: +b.dataset.rvj }; }); });
}

// ───────────────────────── Start: the picks and the best spots ─────────────────────────
const RANK = "abcde";
/** the set-up picks of a seat from the recorded decisions (known before any check): [{ n, i, node, road }] */
export function setupPicks(g, pid) {
  const recs = g._rv?.recs || [], out = [];
  recs.forEach((r, i) => { if (r?.k === "setup" && r.pid === pid && r.a?.n != null) out.push({ n: out.length + 1, i, node: r.a.n, road: startRoad(g, i) }); });
  return out;
}
/** per pick: its reviewed start pick (m.start.picks, matched by the decision) and the top 3 spots of its shortlist */
export function startSpots(g, m, pid) {
  return setupPicks(g, pid).map((p) => { const sp = m?.start?.picks?.find((q) => q.i === p.i) || null, sl = (sp?.shortlist || []).slice(0, 3).map((c, k) => ({ ...c, k })); return { ...p, sp, sl }; });
}
function startOverlay(ctx, P, pid) {
  const k = ctx.k || 1, used = new Map(), out = [], seat = `var(--p${pid}, #888)`;
  const place = (node) => { const n = used.get(node) || 0; used.set(node, n + 1); const [x, y] = ctx.nodeP(node); return [x + n * 17 / k, y - n * 13 / k]; };
  const tok = (key, node, label, best, ring) => {
    const [cx, cy] = place(node), h = 21 / k, w = (label.length > 1 ? 31 : 22) / k, fs = 13 / k; ctx.grow(cx, cy, w / 2 + 6 / k);
    const shape = best ? `<rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" fill="${GOLD}" stroke="#fff" stroke-width="${f1(1.8 / k)}"/>` : `<circle r="${f1(h / 2)}" fill="${seat}" stroke="var(--p${pid}-line, #fff)" stroke-width="${f1(2 / k)}"/>`;
    const rg = ring ? `<circle r="${f1(h / 2 + 3.2 / k)}" fill="none" stroke="${GOLD}" stroke-width="${f1(3.2 / k)}"/>` : "";
    return `<g class="sbk ${best ? "best" : "me"}${ring ? " isbest" : ""}" data-sbk="${key}" data-node="${node}" transform="translate(${f1(cx)},${f1(cy)})" tabindex="0" role="button" aria-label="${esc(label)}"><circle class="hit" r="${f1(14 / k)}" fill="transparent"/><circle class="rg" r="${f1(h / 2 + 6 / k)}" fill="none"/>${rg}${shape}<text y="${f1(fs * 0.36)}" text-anchor="middle" font-size="${f1(fs)}" font-weight="800" fill="${best ? "#3a2a08" : "#fff"}" font-family="Inter,sans-serif">${esc(label)}</text></g>`;
  };
  const best = [], mine = [];
  P.forEach((p) => {
    mine.push(tok(`p${p.n}`, p.node, String(p.n), false, !!p.sl[0]?.played));
    p.sl.forEach((c) => { if (!c.played && c.node != null) best.push(tok(`b${p.n}${RANK[c.k]}`, c.node, `${p.n}${RANK[c.k]}`, true, false)); });
  });
  return best.join("") + mine.join(""); // (your picks on top)
}
/** the Start tab's top card: always drawn (m may still be null while the check starts) */
export function startBoard(g, m, pid) {
  const P = startSpots(g, m, pid); if (!P.length) return "";
  const ev = g.stats?.ev || [], cut0 = ev.findIndex((e) => e[0] > 0), cut = cut0 < 0 ? ev.length : cut0, X = m?.F;
  const you = m ? m.you : !!g._rvIsYou?.(pid), name = esc(g.players[pid]?.name || "");
  const map = boardMap(g, { upto: cut, fit: fitPx(g), dim: pid, always: true, id: "sb", label: you ? "The board after the set-up with your picks and the best spots" : f("The board after the set-up with {x}’s picks and the best spots", { x: name }), overlay: (ctx) => startOverlay(ctx, P, pid) });
  const rows = P.map((p) => {
    const nn = p.sp?.n ?? p.n, good = p.sp && (p.sp.followed || p.sl[0]?.played);
    const head = `<button type="button" class="sb-r" data-sbk="p${p.n}" aria-pressed="false"><i class="sb-t me" style="--c:var(--p${pid})">${p.n}</i><b>${you ? f("Your pick {n}", { n: p.n }) : f("Pick {n}", { n: p.n })}</b>${p.sp && X ? `<span class="sb-w">${X.n(`pick${nn}.win`)}</span>${good ? `<span class="px-ok">${p.sl[0]?.played ? "Best spot" : "Good pick"}</span>` : X.d(`pick${nn}.cost`)}` : ""}</button>`;
    const chips = p.sp && X ? p.sl.map((c) => (c.played ? `<button type="button" class="sb-c me" data-sbk="p${p.n}" aria-pressed="false"><i class="sb-t me" style="--c:var(--p${pid})">${p.n}</i><span>${you ? "your pick" : "the pick"}</span><b>${X.n(X.slRef(nn, c.k, p.sp).win)}</b></button>`
      : `<button type="button" class="sb-c" data-sbk="b${p.n}${RANK[c.k]}" aria-pressed="false"><i class="sb-t best">${p.n}${RANK[c.k]}</i><b>${X.n(X.slRef(nn, c.k, p.sp).win)}</b></button>`)).join("") : `<p class="px-fn sb-wait">Best spots: still being checked</p>`;
    return `<div class="sb-pk" data-sbp="${p.n}">${head}${p.sp ? `<div class="sb-cs">${chips}</div>` : chips}</div>`;
  }).join("");
  const key = `<p class="px-fn sb-key">${P.length > 1 ? f("{a}: the picks, in the player’s colour. Gold {b}: the best spots for pick 1, best first.", { a: P.map((p) => p.n).join(", "), b: "1a, 1b, 1c" }) : "1: the pick. Gold 1a, 1b, 1c: the best spots, best first."}</p>`;
  return `<section class="rv-card px-card px-sb bd-card" data-sbcard="${pid}"><div class="rv-gt"><b>Start on the board</b><small>win chance per spot</small></div>${map || ""}${key}<div class="sb-rows">${rows}</div></section>`;
}
export function bindStartBoard(g, el) {
  const card = el.querySelector("[data-sbcard]"); if (!card) return;
  const pid = +card.dataset.sbcard;
  const set = (key, keep = false) => {
    const S = (g._sbSel ||= {}), off = !keep && S.pid === pid && S.key === key; g._sbSel = off ? {} : { pid, key };
    card.querySelectorAll("[data-sbk].on").forEach((e) => { e.classList.remove("on"); if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", "false"); });
    if (off) return;
    card.querySelectorAll(`[data-sbk="${key}"]`).forEach((e) => { e.classList.add("on"); if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", "true"); });
  };
  card.querySelectorAll("[data-sbk]").forEach((b) => { b.addEventListener("click", (e) => { e.stopPropagation(); set(b.dataset.sbk); }); if (b.tagName !== "BUTTON") b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set(b.dataset.sbk); } }); });
  const S = g._sbSel; if (S?.pid === pid && S.key && card.querySelector(`[data-sbk="${S.key}"]`)) set(S.key, true);
}
