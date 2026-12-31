// v1.03 Game review (an option under the missed chances): every real decision of yours checked by the Master
// bot's Monte Carlo search in the Web Worker (src/review/evaluate.js), ~0.5 s each, with progress and Stop.
//   · v1.03 layout B: the counts and your win chance first; accuracy (0–100, chess.com-style on the win
//     chance each move gave away) as one line below, next to the luck you had
//     (cards from your numbers vs expected, the robber on your tiles vs the table), and where it sits among
//     the bots (bands measured on their own decisions, see BANDS)
//   · your win chance after each decision, marked strong / could be sharper / missed chance
//   · a tappable turn strip and a list of your turns; Show on board for a marked decision
//   · the missed-chance lines on the end screen then come from the Master's check (verified)
import { pmText, isCloseCall } from "./review/depth.js"; // w67 the +- of a gap
import { decisionMap } from "./post-map.js";
import { qualityOf, starOf, normQuality } from "./review/coach-rules.js";
import { qiIcon, qLabel } from "./post-ui.js";
import { esc, IC, cmpHtml, whyHtml, aimHtml, morph, morphKids } from "./review-ui.js";
import { oicon } from "./ui-icons.js";
import { harbourBadges, harbourScale } from "./themes/art-util.js";
import { isNL } from "./i18n.js";
import { REVIEW_MODELS, modelOfId, STAR_Z, STAR_MIN } from "./sim/index.js";
import { reviewModel } from "./review/evaluate.js"; // the page's device preference
import { summarize, REVIEW, REVIEW_ENGINE, ACC, clsOf, LIMITS, SETUP_LIMITS, CLASSES, GREAT, gpOf, decide, totals, tradeShow, needsFull } from "./sim/index.js";
import { reviewAvailable, GM_WORKERS, reviewRevive } from "./master.js";
import { etaWork, etaUnit, etaText, etaPer, etaPerText, kindOf, SETUP_UNITS } from "./review/eta.js"; // w47 every time estimate (this device's measured rate)
import { setupWork } from "./review/setup-spots.js"; // w48 Start spots in review: All / Fast
import { cardsText, topText, tileOf, sentence } from "./sim/index.js";
import { segsText } from "./review/ai-ledger.js";
import { BOT_PROFILES } from "./bot-profiles.js";
import { profileOf } from "./bot-profile-ui.js";
import { botBand } from "./sim/index.js";
import { gameOdds } from "./replay-odds.js";
import { wpText, luckKey } from "./review-luck.js";
import { currentEngineId } from "./review-again.js";
import { APP_VERSION } from "./themes/settings-ui.js";
import { resName } from "./resources.js";
import { recapLang } from "./review-recap.js";
import { RESOURCES as RKEYS } from "./sim/index.js";
/** v1.87 a resource in review prose: the shared table's name (Lumber / Brick / Wool / Grain / Ore, NL Hout / Baksteen / Wol / Graan / Erts), also for logs saved before v1.86 that say sheep / wheat. */
const rname = (k) => (RKEYS.includes(k) ? resName(k, recapLang()) : k);
import { niceWhy, niceWords } from "./sim/index.js";
import { LUCK_MC } from "./sim/index.js";

// The bots' accuracy with the review engine in use (src/review/evaluate.js REVIEW_ENGINES), if measured.
export const BANDS = REVIEW.bands || [];
const mk = (m, cls = "") => `<i class="rv-mk mk-${m} ${cls}" aria-hidden="true"></i>`;
const pct = (x) => `${Math.round(x * 100)}%`;
// longer row labels (win chance wording) wrap instead of running into the numbers; the review theme keeps them on one line
try { if (typeof document !== "undefined" && !document.getElementById("rv-wording-css")) { const st = document.createElement("style"); st.id = "rv-wording-css"; st.textContent = ".sbs > .sbs-l{white-space:normal;max-width:90px}.rs-ab > div > small{white-space:normal}"; document.head.appendChild(st); } } catch {}
const sgn = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))}`; // whole percent with a real minus sign
export const MC = "deep Monte Carlo (100 futures a move)"; // what runs the check, named once
// v1.29 the bots' lighter deep check against checking all their moves with the full engine (scratchpad others129 budget-an.mjs)
const OTHERS_NOTE = "1.1 points of accuracy apart on average, 5 at most, in about 60% of the time";
// v1.05 chess-style classes: name, glyph (own icons, one hue each in review.css)
export const CLS = { best: ["Best", "★"], great: ["Great", "⇈"], good: ["Good", "●"], lean: ["Close call", "↗"], close: ["Close call", "≈"], could: ["Could be better", "!"], mistake: ["Mistake", "▲"], blunder: ["Blunder", "✕"], missed: ["Missed chance", "◎"], triv: ["No real choice", "·"] };
const IMP = ["lean", "could", "mistake", "blunder", "missed"]; // v1.81 lean counts as a (possible) mistake, close does not
export const aLabel = (d) => (d.cls === "close" || d.vc === "close" ? "Other option" : d.cls === "lean" || d.vc === "lean" ? "Slightly better" : "Better");
/** "−19 cards" → "19 fewer cards" (the Luck table's side note: a label, not a second headline number) */
const cardsWord = (n) => { const m = /^([+−-])\s*(\d+)\s*(cards?)$/.exec(String(n).trim()); return m ? `${m[2]} ${m[1] === "+" ? "more" : "fewer"} ${m[3]}` : String(n); };
/** w42 the step card's class: the Move quality grade (Great / Good / Good ★ / Weaker / Mistake / Blunder, coach-rules qualityOf), the icon of the Moves list; a missed chance keeps its own word */
const closeHead = () => `<i class="qi dp-cci" style="--s:26px" aria-hidden="true">≈</i><b data-i18n-skip class="dp-cc">${isNL() ? "Twijfelgeval" : "Close call"}</b>`;
/** w67 a close call says so: both moves about as good, with the gap and its margin (never "the best move" next to a cost) */
const closeLine = (d) => `<span data-i18n-skip>${isNL() ? `Beide zetten zijn vrijwel even goed (verschil ${d.gp}%, marge ±${pmText(d.se)}%).` : `Both moves are about equally good (difference ${d.gp}%, margin ±${pmText(d.se)}%).`}</span>`;
const gradeHead = (d) => { const q = qualityOf(d); if (!q) return `${badge(d.cls, "lg")}<b>${CLS[d.cls][0]}</b>`; const st = starOf(d); return `${qiIcon(q, 26, st)}<b data-i18n-skip>${q === "mistake" && d.cls === "missed" ? (isNL() ? "Gemiste kans" : "Missed chance") : qLabel(st ? "star" : q)}</b>`; };
const badge = (c, sz = "") => `<i class="rs-b c-${c} ${sz}" aria-hidden="true">${CLS[c][1]}</i>`;
export const rvPos = (g, f) => {
  if (f.hex != null) return { ...g.hexes[f.hex].center, hex: true };
  if (f.city != null || f.node != null) { const n = g.nodes[f.city ?? f.node]; return { x: n.x, y: n.y }; }
  const [a, b] = g.edges[f.edge].nodes.map((i) => g.nodes[i]);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, edge: true };
};
/** w111 A corner or road marked on the 3D board: the ring keeps off the numbers round it. On small tiles (Seafarers) a slim one, on a road along the road. Null: not in 3D, or a tile. */
const discR = (game, hs) => Math.max(10, hs * (game._b3d?.style === "table" ? 0.45 /* larger numbers there */ : 0.34)); // px, half a number with its rim
export const slim = (game, f) => {
  const g = game.geometry, hs = g.hexSize * game._rpU(); if (!game._b3d?.lent?.up || !f || f.hex != null) return null;
  const q = rvPos(g, f), [x, y] = game._rpXY(q), room = Math.min(hs * (q.edge ? 0.866 : 1), ...g.hexes.filter((h) => h.number).map((h) => { const c = game._rpXY(h.center); return Math.hypot(c[0] - x, c[1] - y); })) - discR(game, hs);
  if (hs >= 24 && room >= 11.5) return { r: Math.max(8, Math.min(q.edge ? 15 : 17, room - 4)) };
  if (!q.edge) return { r: Math.max(4, room - 2.4), sw: [4.6, 2.4] };
  const [a, b] = g.edges[f.edge].nodes.map((i) => game._rpXY(g.nodes[i])); return { r: hs / 2, sw: [4.6, 2.4], cap: [Math.hypot(b[0] - a[0], b[1] - a[1]) * (hs < 24 ? 0.96 : 0.78) /* as long as the road looks from here; on large tiles its ends stay off the numbers */, Math.max(3, room - 2.4), (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI] };
};
/** One line of such a mark (m: c, r, and cap for a road). */
export const outline = (m, attrs) => { const [x, y] = m.c; if (m.tile) return `<path d="M${m.tile}Z" fill="none" stroke-linejoin="round" ${attrs}/>`; if (!m.cap) return `<circle cx="${x}" cy="${y}" r="${m.r}" fill="none" ${attrs}/>`; const [w, h, deg] = m.cap; return `<rect x="${x - w / 2}" y="${y - h}" width="${w}" height="${h * 2}" rx="${h}" transform="rotate(${deg.toFixed(1)} ${x} ${y})" fill="none" ${attrs}/>`; };
/** The strip shows its chosen turn; sideways only, or the page would scroll the board out of sight. */
const stripTo = (el) => { const b = el.querySelector(".rs-strip .on"), s = b?.closest(".rs-strip"); if (s) s.scrollLeft += b.getBoundingClientRect().left + b.offsetWidth / 2 - s.getBoundingClientRect().left - s.clientWidth / 2; };
/** w111 The harbour signs in this frame, in its own px: middle and half size. On the drawn board the pill, on the 3D board the sign as it stands there now. */
export const signsAt = (game) => {
  if (game._b3d?.lent?.up) return game._b3d.signBoxes(); if (!game.ports?.length || !game.view) return [];
  const g = game.geometry, u = g.hexSize / 100; try { return harbourBadges(game, harbourScale(game)).map((q) => { const [x, y] = game._rpXY({ x: g.centerX + q.x * u, y: g.centerY + q.y * u }), k = u * game.view.scale / 2; return { x, y, w: q.w * k, h: q.h * k }; }); } catch (_) { return []; }
};
const signGap = (s, x, y) => Math.hypot(Math.max(0, Math.abs(x - s.x) - s.w), Math.max(0, Math.abs(y - s.y) - s.h));
/** A (better: accent ring, letter) and B (what was done: white dashed ring + class badge) on the zoomed board, with an arrow B to A. */
export function rvMarks(game, d, Af, Bf, opt = {}) {
  const g = game.geometry, xy = (p) => game._rpXY(p), in3d = !opt.tight && !!game._b3d?.lent?.up;
  /** Show: the road itself, from corner to corner, a little short of both. */
  const road = (f) => { const [a, b] = g.edges[f.edge].nodes.map((i) => xy(g.nodes[i])), k = 0.1, p = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return { road: [p(k), p(1 - k)], r: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 }; };
  const at = (f) => { if (!f) return null; const p = rvPos(g, f); const hs = g.hexSize * game._rpU(); return { c: xy(p), r: p.hex ? hs * (in3d ? 0.84 : 0.6) /* w111 on the 3D board round the number, not over it */ : opt.tight ? Math.max(8, Math.min(p.edge ? 11 : 13, hs * 0.34)) : p.edge ? 15 : 17, sw: [7, 3.6], hex: !!p.hex, p, ...(opt.tight ? null : slim(game, f)), ...(opt.away && p.edge ? road(f) : opt.away && p.hex ? { ...(hs < 40 ? { sw: [4.6, 2.4] } : null), tile: g.hexes[f.hex].corners.map((c) => xy({ x: p.x + (c.x - p.x) * 0.95, y: p.y + (c.y - p.y) * 0.95 }).map((v) => v.toFixed(1)).join()).join("L") } /* the tile itself: a circle would lie over the numbers of its neighbours when the board is tilted */ : null) }; };
  const A = at(Af), B = at(Bf);
  const small = in3d && g.hexSize * game._rpU() < 24, seek = small || !!opt.away /* Show: a letter looks for a free place on larger tiles too */, bR = small ? 8 : seek ? 9 : 11, DISC = discR(game, g.hexSize * game._rpU()), signs = opt.tight ? [] : signsAt(game), offSign = (x, y) => Math.min(99, ...signs.map((s) => signGap(s, x, y))) - bR - 1.5; // the size of a letter; the room between a letter there and the nearest harbour sign
  // tight (the AI tab): the badge sits in the direction with no number token of a neighbouring hex, so the ring and its label never cover a token
  const free = (m, avoid = []) => {
    if (seek) { // the nearest place clear of every number, the other marks, the row above and the switch below; its thin line to the mark crosses no number either
      const box = (game._b3d?.lent?.box || document.querySelector(".gs-rp-board")).getBoundingClientRect(), toks = g.hexes.filter((h) => h.number).map((h) => xy(h.center)); let best = null, bd = -1e9;
      for (let rr = m.road ? 0 : m.r + bR + 1 /* on the road itself, else the nearest place beside it */; rr < m.r + 110; rr += 3) for (let a = 0; a < 36; a++) {
        const ux = Math.cos((a * Math.PI) / 18), uy = Math.sin((a * Math.PI) / 18), P = [m.c[0] + ux * rr, m.c[1] + uy * rr], far = rr > m.r + bR + 6;
        const room = Math.min(...toks.map(([x, y]) => { const t = Math.max(far ? 0 : rr, Math.min(rr, (x - m.c[0]) * ux + (y - m.c[1]) * uy)); return Math.min(Math.hypot(x - P[0], y - P[1]) - DISC - bR, Math.hypot(x - m.c[0] - ux * t, y - m.c[1] - uy * t) - DISC); }), ...avoid.map((q) => Math.hypot(q[0] - P[0], q[1] - P[1]) - bR * 2 - 1), P[0] - bR - 2, P[1] - bR - (opt.away ? 3 : 48), box.width - bR - 2 - P[0], box.height - bR - (opt.away ? 3 : 62) - P[1]), sc = Math.min(0, room) * (opt.away ? 200 : 20) + Math.min(0, offSign(...P)) * 200 - rr;
        if (sc > bd) { bd = sc; best = P; }
      }
      return best;
    }
    const rr = m.r + bR, toks = g.hexes.filter((h) => Math.hypot(h.center.x - m.p.x, h.center.y - m.p.y) < g.hexSize * (in3d && m.hex ? 2.3 : 1.6)).map((h) => xy(h.center)); let best = [m.c[0], m.c[1] - rr], bd = -1e9;
    const by = offSign(...m.c) < m.r + bR; // a harbour sign beside it: a little further out is allowed, and never over a sign or another letter, rather not over a number
    for (const more of by ? [0, 6, 12, 18] : [0]) for (let a = 0; a < 24; a++) { const ang = (a * Math.PI) / 12, P = [m.c[0] + Math.cos(ang) * (rr + more), m.c[1] + Math.sin(ang) * (rr + more)], tok = Math.min(99, ...toks.map((t) => Math.hypot(t[0] - P[0], t[1] - P[1]))), let_ = Math.min(99, ...avoid.map((q) => Math.hypot(q[0] - P[0], q[1] - P[1]))), dm = Math.min(tok, let_ * 1.4) + (by ? Math.min(0, offSign(...P)) * 200 + Math.min(0, let_ - bR * 2 - 1) * 30 + Math.min(0, tok - DISC - bR) * 10 - more * 3 : 0); if (dm > bd) { bd = dm; best = P; } }
    return best;
  };
  /** The drawn board: a letter has its own corner of the ring; when a harbour sign is there, the nearest place on the ring clear of signs, the other letters and, if it can be, the numbers. */
  const corner = (m, side, others) => {
    const k = Math.hypot(0.78, 0.78) * m.r, a0 = side > 0 ? -Math.PI / 4 : (-3 * Math.PI) / 4, P0 = [m.c[0] + m.r * 0.78 * side, m.c[1] - m.r * 0.78]; if (offSign(...P0) >= 0) return P0;
    const toks = g.hexes.filter((h) => h.number).map((h) => xy(h.center)); let best = P0, bc = 1e9;
    for (let i = 0; i < 36; i++) for (const rr of [k, k + 7, k + 14]) { const a = a0 + (i * Math.PI) / 18, P = [m.c[0] + Math.cos(a) * rr, m.c[1] + Math.sin(a) * rr], turn = Math.min(i, 36 - i), c = turn + (rr - k) - Math.min(0, offSign(...P)) * 200 + others.reduce((s, q) => s + Math.max(0, bR * 2 + 1 - Math.hypot(q[0] - P[0], q[1] - P[1])) * 60, 0) + toks.reduce((s, q) => s + Math.max(0, DISC + bR - Math.hypot(q[0] - P[0], q[1] - P[1])) * 4, 0); if (c < bc) { bc = c; best = P; } }
    return best;
  };
  const away = opt.tight || opt.away || in3d, bpB = !B ? null : away ? free(B, A ? [A.c] : []) : corner(B, 1, [...(d.cls ? [[B.c[0] - B.r * 0.78, B.c[1] - B.r * 0.78]] : []), ...(A ? [[A.c[0] + A.r * 0.78, A.c[1] - A.r * 0.78]] : [])]), bpA = !A ? null : away ? free(A, [...(B ? [B.c, bpB] : [])]) : corner(A, 1, B ? [bpB, ...(d.cls ? [corner(B, -1, [bpB])] : [])] : []);
  /** The thin line from a mark to its letter, when that had to go further off. */
  const lead = (m, P) => { if (!seek || !P) return ""; const dx = P[0] - m.c[0], dy = P[1] - m.c[1], L = Math.hypot(dx, dy), t = m.cap || m.road ? 4 : m.r + 2; if (L <= m.r + bR + 6) return ""; const l = `x1="${(m.c[0] + (dx * t) / L).toFixed(1)}" y1="${(m.c[1] + (dy * t) / L).toFixed(1)}" x2="${P[0].toFixed(1)}" y2="${P[1].toFixed(1)}" stroke-linecap="round"`; return `<line ${l} stroke="rgba(8,24,32,.62)" stroke-width="3.6"/><line ${l} stroke="#fff" stroke-width="1.8"/>`; };
  const ring = (m, alt) => {
    if (!m) return "";
    const line = m.road && ((c, w, more = "") => `<line x1="${m.road[0][0].toFixed(1)}" y1="${m.road[0][1].toFixed(1)}" x2="${m.road[1][0].toFixed(1)}" y2="${m.road[1][1].toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${more}/>`);
    const [x, y] = m.c, r = m.r, [bx, by] = alt ? bpB : bpA, fill = m.hex && !in3d && !m.tile ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${alt ? "#fff" : "var(--primary)"}" opacity=".22"/>` : "";
    const o = line ? (alt ? line("rgba(8,24,32,.7)", 8) + line("#fff", 5, 'stroke-dasharray="4 8"') : line("#fff", 8) + line("var(--primary)", 5, 'stroke-dasharray="4 8"')) : alt ? `${in3d ? outline(m, `stroke="rgba(8,24,32,.62)" stroke-width="${m.sw[0]}"`) : ""}${outline(m, `stroke="#fff" stroke-width="${small && !m.hex ? 2.6 : 3.5}" stroke-dasharray="${small && !m.hex ? "4 3" : "6 4"}"`)}` : `${outline(m, `stroke="#fff" stroke-width="${m.sw[0]}"`)}${outline(m, `stroke="var(--primary)" stroke-width="${m.sw[1]}"`)}`;
    return `${fill}${o}${lead(m, [bx, by])}<g transform="translate(${bx.toFixed(1)} ${by.toFixed(1)})"><circle r="${opt.tight ? 8 : bR}" fill="${alt ? "#fff" : "var(--primary)"}" stroke="${alt ? "var(--primary)" : "#fff"}" stroke-width="2"/><text y="${small ? 3.9 : 4.6}" text-anchor="middle" font-size="${small ? 11 : 13}" font-weight="800" fill="${alt ? "var(--primary)" : "#fff"}">${alt ? "B" : "A"}</text></g>`;
  };
  let arrow = "";
  if (A && B && !A.hex && !opt.tight && !(A.road && opt.away)) {
    const [x1, y1] = B.c, [x2, y2] = A.c, L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L, e1 = [x1 + ux * (B.r + 4), y1 + uy * (B.r + 4)], e2 = [x2 - ux * (A.r + 6), y2 - uy * (A.r + 6)];
    const over = opt.away && g.hexes.some((h) => { if (!h.number) return false; const [x, y] = xy(h.center), t = Math.max(0, Math.min(L, (x - x1) * ux + (y - y1) * uy)); return Math.hypot(x - x1 - ux * t, y - y1 - uy * t) < DISC + 4; }); // Show: no arrow across a number, A and B say it too
    if (L > A.r + B.r + 14 && !over) arrow = `<g class="mk-arrow"><line x1="${e1[0]}" y1="${e1[1]}" x2="${e2[0]}" y2="${e2[1]}" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".9"/><line x1="${e1[0]}" y1="${e1[1]}" x2="${e2[0]}" y2="${e2[1]}" stroke="var(--primary)" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round"/><path d="M${e2[0]},${e2[1]} l${-ux * 11 - uy * 7},${-uy * 11 + ux * 7} M${e2[0]},${e2[1]} l${-ux * 11 + uy * 7},${-uy * 11 - ux * 7}" stroke="var(--primary)" stroke-width="3.4" stroke-linecap="round" fill="none"/></g>`;
  }
  const cp = !B || opt.tight || !d.cls ? null : in3d ? free(B, [bpB, ...(A ? [A.c, bpA] : [])]) : corner(B, -1, [bpB, ...(A ? [bpA] : [])]), cls = cp ? `${lead(B, cp)}<g transform="translate(${cp[0].toFixed(1)} ${cp[1].toFixed(1)})"><circle r="${bR - 1}" class="rs-cb c-${d.cls}"/><text y="${small ? 3.8 : 4.5}" text-anchor="middle" font-size="${small ? 10.5 : 12}" font-weight="800" fill="#fff">${CLS[d.cls][1]}</text></g>` : "";
  // v1.11 the plan behind A: the road route to the target, and the rival spots it takes away
  const W = d.x.why?.mark, wp = (f) => { const p = rvPos(g, f); return xy(p); };
  let why = "";
  if (W && !d.same) {
    (W.edges || []).forEach((e) => { const [a, b] = g.edges[e].nodes.map((n) => xy(g.nodes[n])); why += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".85"/><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="var(--primary)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${e === W.edges[0] ? "0" : "1 9"}"/>`; });
    (W.rivals || []).forEach((n) => { const [x, y] = wp({ node: n }); const q = small ? slim(game, { node: n }).r : 11; why += `<circle cx="${x}" cy="${y}" r="${q}" fill="none" stroke="#fff" stroke-width="5"/><circle cx="${x}" cy="${y}" r="${q}" fill="none" stroke="#D9714E" stroke-width="2.6" stroke-dasharray="3 3"/><path d="M${x - 4},${y - 4} l8,8 M${x + 4},${y - 4} l-8,8" stroke="#D9714E" stroke-width="2.6" stroke-linecap="round"/>`; });
  }
  return `<g class="mk-b">${ring(B, true)}${cls}</g>${arrow}<g class="mk-why">${why}</g><g class="mk-a">${ring(A, false)}</g>`;
}

export const ReviewGameMixin = {
  /** The review is offered for every island game with a person at the table (v1.17: Rush and 5–6 players too; Seafarers not yet). */
  _rvReviewable() { return !!this._rv?.recs?.length && this._rvCovered(); },

  /** The one person a review can start for by itself: Classic, one human, not Rush, not pass & play. */
  _rvSoloPid() {
    if (this.hotseat || this._replay || !this._rvReviewable()) return null;
    const hs = this.players.filter((p) => p.isHuman);
    return hs.length === 1 && this._rvTodo(hs[0].id).length ? hs[0].id : null;
  },
  /** v1.04 after a game the review starts by itself (Settings › Game › Review automatically after a game). */
  _rvAutoPid() {
    let on = true;
    try { on = localStorage.getItem("colonist_review_auto") !== "off"; } catch (_) { on = true; }
    return on && this.winner && reviewAvailable() ? this._rvSoloPid() : null;
  },
  /** v1.04 Menu › Check my moves so far: one person, Classic, not Rush, not pass & play, something to check. */
  _rvMidPid() { return this.winner || this.home?.open || this.isRush?.() ? null : this._rvSoloPid(); }, // not in Rush: the clock keeps running
  _rvMidSub() {
    const pid = this._rvMidPid();
    if (pid == null) return "";
    const rv = this._rvOf(pid), left = this._rvTodo(pid).filter(([, i]) => !rv?.results.some((x) => x.i === i)).length;
    const when = left ? etaText(left * etaUnit("full")) : "already checked"; // w47 one lane, the Standard engine (review.js: a check during the game)
    return `Up to turn ${this.turn} · ${when}`;
  },
  _rvOpenMid() { const pid = this._rvMidPid(); if (pid != null) this._rvOpenReview(pid, { mid: true }); },

  /** v1.11 A saved full result judged by an older score function (the leaf tag): its number is not comparable. */
  _rvStale(pid) {
    const rv = this._rvOf(pid);
    return !!rv && rv.pid === pid && rv.results.some((r) => r.eng === REVIEW_ENGINE && (r.leaf || "v1") !== (REVIEW.budget.leaf || "v1"));
  },
  /** v1.17 How many of this person's moves the finished review marks could be better / mistake / blunder / missed (what the review screen counts). */
  _rvBadCount(pid) {
    const rv = this._rvOf(pid);
    if (!rv || rv.pid !== pid || !rv.results.length) return 0;
    const c = summarize(rv.results).cls;
    return (c.lean || 0) + (c.could || 0) + (c.mistake || 0) + (c.blunder || 0) + (c.missed || 0);
  },
  /** The inside of the end screen's review button, one line: "Game review" + a status chip (checking 12/24 ·
   *  provisional · accuracy 92 · Re-check for an old formula); never started: "Review this game" + the time. */
  _rvRowInner(p) {
    const rv = this._rvOf(p.id), mine = !!rv, run = this._rv.run;
    const sum = mine && rv.results.length && this._rvCovered1(p.id) ? summarize(rv.results) : null;
    const done = mine && this._rvReviewComplete(p.id);
    const n = this._rv.recs.filter((r) => r.pid === p.id && ["setup", "build", "bank", "buy", "play", "robber", "end", "shipmove"].includes(r.k)).length;
    let x = "Game review", g = "";
    if (run?.pid === p.id && run.round) g = run.paused ? "paused" : "checking"; // v1.52 the numbers are in the progress card above
    else if (done) g = this._rvStale(p.id) ? "Re-check" : `accuracy ${sum?.acc ?? "–"}`;
    else if (sum) g = this._rvStale(p.id) ? "Re-check" : "provisional";
    else { x = "Review this game"; g = this._rvSoonText(n); }
    const mc = done && rv.midCheck ? `<small class="mc">checked during the game</small>` : ""; // v1.04: such a game stays out of the bot average
    return `<span class="t">${IC.review}</span><span class="x">${x}${mc}</span><span class="g">${g}</span>${IC.chev}`;
  },
  _rvReviewRowHtml(p) {
    if (!this._rvReviewable()) return "";
    return `<button type="button" class="rvb" data-rvreview="${p.id}">${this._rvRowInner(p)}</button>`;
  },
  // ── v1.52 one progress for the whole review on the end screen: Quick look → Luck → Your moves → Bots ──
  _rvEtaText(sec) { return etaText(sec); },
  /** w47 "≈2 min": the person's review (their decisions with the chosen model, and the luck) on this device (src/review/eta.js). */
  _rvSoonText(n) {
    const ev = this._lkNa?.() ? 0 : this._lkEvents?.().length || 0, W = etaWork({ model: reviewModel(), mine: n, luck: ev, lanes: GM_WORKERS(), setup: setupWork(this._rv?.recs, this.players) }); // w48 Start spots: All
    return `≈${etaText(W.mine + W.luck).replace(/^about /, "")}`;
  },
  /** Where the whole check stands: { steps: [{ k, label, st: done|run|wait|stop, j, n }], cur, etaMine, etaLuck, etaBots, running, stopped } or null when everything is done. */
  _rvFlow() {
    const R = this._rv;
    if (!R?.recs?.length || this._rvMid || !this.winner) return null;
    const hum = this.players.filter((p) => p.isHuman && this._rvTodo(p.id).length), bots = this._rvOthers();
    if (!hum.length && !bots.length) return null;
    if (R.again) return this._raFlow(R.again);
    const LK = this._lkState(), run = R.run, lrun = R.lrun, U = this._raUnit(reviewModel()); // w47 src/review/eta.js
    const quickModel = reviewModel() === "quick", hrun = run?.round && this.players[run.pid]?.isHuman ? run : null, brun = run?.round && !this.players[run.pid]?.isHuman ? run : null;
    const per = (r, d) => (r?.times?.length >= 2 ? r.times.reduce((a, b) => a + b, 0) / r.times.length / 1000 : d);
    const left = (p, quick) => this._rvTodo(p.id).filter(([, i]) => { const x = R.revs[p.id]?.results.find((y) => y.i === i); return quick ? !x : !x || this._rvNeedsFull(x); }).length;
    const qDone = hum.every((p) => this._rvCovered1(p.id)), dDone = hum.every((p) => this._rvReviewComplete(p.id)), hStop = hum.some((p) => R.revs[p.id]?.stopped && !this._rvReviewComplete(p.id));
    const steps = [];
    const qLeft = hum.reduce((a, p) => a + left(p, true), 0), dLeft = hum.reduce((a, p) => a + left(p, false), 0);
    if (hum.length) {
      const q = hrun && (quickModel || hrun.round.eng === "m100");
      steps.push({ k: "quick", label: quickModel ? "Your moves" : "Quick look", st: qDone ? "done" : q ? "run" : hStop && !qDone ? "stop" : "wait", j: q ? Math.min(hrun.round.j, hrun.round.n) : null, n: q ? hrun.round.n : null });
    }
    let luckSec = 0;
    if (!LK.na) {
      const lj = LK.j, ln = LK.n, perL = per(lrun, U.luck);
      luckSec = LK.done ? 0 : Math.max(0, ln - lj) * perL;
      steps.push({ k: "luck", label: "Luck", st: LK.done ? "done" : LK.run ? "run" : LK.stopped ? "stop" : "wait", j: LK.run ? lj : null, n: LK.run ? ln : null, paused: !!LK.paused });
    }
    if (hum.length && !quickModel) {
      const d = hrun && hrun.round.eng !== "m100";
      steps.push({ k: "deep", label: "Your moves", st: dDone ? "done" : d ? "run" : hStop && qDone ? "stop" : "wait", j: d ? Math.min(hrun.round.j, hrun.round.n) : null, n: d ? hrun.round.n : null });
    }
    const botsLeft = bots.filter((p) => !this._rvReviewComplete(p.id) && !(R.revs[p.id]?.top && this._rvCovered1(p.id)));
    if (bots.length) {
      steps.push({ k: "bots", label: `Bots (${bots.length})`, st: !botsLeft.length ? "done" : brun ? "run" : R.othersOff ? "stop" : "wait", j: brun ? Math.min(brun.round.j, brun.round.n) : null, n: brun ? brun.round.n : null, name: brun ? this.players[brun.pid].name : "", eng: brun?.round.eng, left: botsLeft.length, tot: bots.length });
    }
    if (steps.every((x) => x.st === "done")) return null;
    // time left: the person's part (quick look, luck, deep), the bots apart
    const uq = quickModel ? U.direct : U.quick;
    const qSec = hrun && (quickModel || hrun.round.eng === "m100") ? Math.max(0, hrun.round.n - hrun.round.j) * per(hrun, uq) : qLeft * uq;
    const dRun = hrun && hrun.round.eng !== "m100" && !quickModel;
    const dSec = quickModel ? 0 : dRun ? Math.max(0, hrun.round.n - hrun.round.j) * per(hrun, U.deep) + Math.max(0, dLeft - hrun.round.n) * U.deep : dLeft * U.deep;
    // w48 Start spots "All": the own set-up picks not yet raced over every spot, and the opening while it is missing (src/review/eta.js SETUP_UNITS)
    const suW = quickModel ? null : setupWork(R.recs, this.players), suOwn = suW ? hum.reduce((a, p) => a + this._rvTodo(p.id).filter(([rec, i]) => rec.k === "setup" && !R.revs[p.id]?.results.find((y) => y.i === i)?.all).length, 0) : 0;
    const suOpen = suW?.opening && hum.some((p) => !R.revs[p.id]?.open) ? 1 : 0, suSec = (suOwn * (SETUP_UNITS.all - SETUP_UNITS.fast) + suOpen * SETUP_UNITS.open) * U.deep;
    const bSec = botsLeft.reduce((a, p) => a + left(p, true) * (quickModel ? U.bdirect : U.bq) + (quickModel ? 0 : U.bfrac * this._rvTodo(p.id).length * U.bdeep), 0);
    const cur = steps.find((x) => x.st !== "done") || null;
    return { steps, cur, etaLuck: luckSec + (qDone ? 0 : qSec), etaMine: qSec + luckSec + dSec + suSec, etaBots: bSec, running: steps.some((x) => x.st === "run"), stopped: steps.some((x) => x.st === "stop"), started: steps.some((x) => x.st === "done" || x.st === "run" || (x.j || 0) > 0) };
  },
  _rvFlowHtml() {
    const F_moves = (j, n) => `${j}/${n} ${n === 1 ? "move" : "moves"}`; // v2.0.36 Review again counts moves (first look and deep check in one)
    const F = this._rvFlow();
    if (!F) return "";
    const by = (k) => F.steps.find((x) => x.k === k), q = by("quick"), d = by("deep"), lk = by("luck"), bt = by("bots");
    const rows = [];
    if (q) { // your moves: the quick look (first), then the deep check (after the luck and the bots' quick look)
      const cur = d && q.st === "done" ? d : q, st = d ? (d.st === "done" ? "done" : q.st === "done" ? d.st : q.st) : q.st;
      const phase = d && q.st === "done" ? "deep check" : d ? "quick look" : "";
      rows.push({ label: "Your moves", st, j: cur.j, n: cur.n, txt: st === "done" ? "done" : st === "run" ? (q.moves ? F_moves(cur.j, cur.n) : `${phase ? phase + " " : ""}${cur.j}/${cur.n}`) : st === "stop" ? "stopped" : phase ? `${phase} waiting` : "waiting" });
    }
    if (lk) rows.push({ label: "Luck", st: lk.st, j: lk.j, n: lk.n, txt: lk.st === "done" ? "done" : lk.st === "run" ? `${lk.paused ? "paused " : ""}${lk.j}/${lk.n}` : lk.st === "stop" ? "stopped" : "waiting" });
    if (bt && bt.moves) rows.push({ label: "Bots", st: bt.st, j: bt.j, n: bt.n, txt: bt.st === "done" ? "done" : bt.st === "run" ? `${F_moves(bt.j, bt.n)}${bt.name ? ` <small class="rsp-who">${esc(bt.name)}</small>` : ""}` : bt.st === "stop" ? "stopped" : "waiting" }); // v2.0.36 Review again: one count over all bots
    else if (bt) rows.push({ label: `Bots (${bt.left || 0} to check)`.replace(/ \(0 to check\)/, ""), st: bt.st, j: bt.j, n: bt.n, txt: bt.st === "done" ? "done" : bt.st === "run" ? `${esc(bt.name)} ${bt.eng === "m100" ? "first look" : "deep"} ${bt.j}/${bt.n}` : bt.st === "stop" ? "stopped" : "waiting" });
    const ico = { done: `<i class="ok" aria-hidden="true">✓</i>`, run: `<i class="rv-ring" aria-hidden="true"></i>`, stop: `<i class="pz" aria-hidden="true">II</i>`, wait: `<i class="wt" aria-hidden="true"></i>` };
    const eta = (F.etaMine + F.etaBots) > 3 ? `${this._rvEtaText(F.etaMine + F.etaBots)} left` : "";
    const head = !F.running ? (F.stopped ? (this._rv.down ? "The check didn’t load" : "Stopped") : F.started ? "Waiting" : "Not started") : F.again ? "Checking this game again" : "Checking this game";
    const btn = F.running ? `<button type="button" class="rv-btn" data-rvfs="stop">Stop</button>` : `<button type="button" class="rv-btn pri" data-rvfs="go">${F.started ? "Continue" : "Start"}</button>`;
    return `<section class="rv-card rsp" data-rvflow role="status" aria-label="Review progress"><div class="rsp-rows">${rows.map((r) => `<div class="rsp-r ${r.st}"><span class="ic">${ico[r.st]}</span><b>${r.label}</b><span class="tx">${r.txt}</span><i class="bar"><i style="width:${r.st === "done" ? 100 : r.n ? Math.round((100 * r.j) / Math.max(1, r.n)) : 0}%"></i></i></div>`).join("")}</div>
      <div class="rsp-f"><span><b>${head}</b>${eta ? `<small>${eta}</small>` : ""}</span>${btn}</div></section>`;
  },
  _rvFlowStop() { const R = this._rv; if (R?.again) { this._raStop(); return; } if (R?.run) this._rvStop(); if (R?.lrun) this._lkStop(); this._rvTick?.(); },
  _rvFlowGo() {
    const R = this._rv;
    if (!R) return;
    reviewRevive(); R.down = false;
    const hum = this.players.filter((p) => p.isHuman && this._rvTodo(p.id).length && !this._rvReviewComplete(p.id));
    hum.forEach((p) => { if (R.revs[p.id]) R.revs[p.id].stopped = false; });
    this._lkStore().stopped = false;
    R.othersOff = false; R.othersPlanned = false;
    this._rvOthers().forEach((p) => { if (R.revs[p.id]) R.revs[p.id].stopped = false; });
    R.queue = !this.hotseat && hum.length === 1 ? this._rvSoloQueue(hum[0].id) : hum.map((p) => ({ pid: p.id, stage: "deep" }));
    R.othersPlanned = !this.hotseat && hum.length === 1;
    const need = hum.find((p) => !this._rvCovered1(p.id));
    if (need && !R.run) { this._rvReviewRun(need.id, null, { stage: "quick" }).then((rv) => { if (rv?.done && this._rv === R) this._rvRender?.(); }); this._rvTick?.(); return; }
    this._rvQueueNext();
    this._rvTick?.();
  },
  // ── v1.53 the progress as a small chip next to the back button (end screen and review bar); a tap opens the card (Your moves · Luck · Bots, Stop / Continue) ──
  /** The chip's words: what runs now, in the order of priority, and the time left. null: everything is done. */
  _rvChipInfo() {
    const F = this._rvFlow();
    if (!F) return null;
    const run = F.steps.find((x) => x.st === "run"), stop = F.steps.find((x) => x.st === "stop");
    const ag = F.again ? "Again · " : "", lab0 = (x) => (x.k === "quick" ? `${F.again ? "Moves" : "Quick"} ${x.j}/${x.n}` : x.k === "deep" ? `Moves ${x.j}/${x.n}` : x.k === "luck" ? `Luck ${x.j}/${x.n}` : x.moves ? `Bots ${x.j}/${x.n}` : `Bots ${Math.max(1, (x.tot || 1) - (x.left || 1) + 1)}/${x.tot || 1}`);
    const lab = (x) => ag + lab0(x);
    const eta = F.etaMine + F.etaBots > 3 ? ` · ${(e0 => (e0.startsWith("about ") ? `~${e0.slice(6)}` : e0))(this._rvEtaText(F.etaMine + F.etaBots))}` : "";
    const cur = run || F.steps.find((x) => x.st !== "done");
    const pct = run && run.n ? Math.round((100 * run.j) / Math.max(1, run.n)) : 0;
    return { F, st: run ? "run" : stop ? "stop" : "wait", txt: run ? `${lab(run)}${eta}` : stop ? "Stopped" : F.started ? "Waiting" : "Review not started", short: run ? lab(run) : stop ? "Stopped" : "Waiting", pct, cur };
  },
  _rvChipHtml(info, compact) {
    const ring = info.st === "run" ? `<i class="rv-ring" style="--p:${info.pct}%" aria-hidden="true"></i>` : info.st === "stop" ? `<i class="pz" aria-hidden="true">II</i>` : `<i class="wt" aria-hidden="true"></i>`;
    return `<button type="button" class="rv-chip ${info.st}${compact ? " sm" : ""}" data-rvchip aria-haspopup="dialog" aria-expanded="false" aria-label="Review progress: ${esc(info.txt)}. Show details" title="${esc(info.txt)}">${ring}${compact ? "" : `<span>${esc(info.txt)}</span>`}</button>`;
  },
  /** Make the chip in each open screen (the end screen, the review's bar) match the check; its card follows when open. */
  _rvChipSync() {
    const R = this._rv;
    if (!R) return;
    const ov = this._stOverlay?.isConnected ? this._stOverlay : null, rv = this._rvEl?.isConnected ? this._rvEl : null;
    const spots = [];
    if (ov && !ov.hidden && !rv) spots.push([ov, ov.querySelector(".gs-top"), false]);
    if (rv && !this._rvMid) spots.push([rv, rv.querySelector(".rv-bar:not(.rs-bar)"), true]);
    const info = this._rvChipInfo();
    spots.forEach(([root, host, compact]) => {
      if (!host) return;
      let chip = host.querySelector("[data-rvchip]"), pop = root.querySelector(".rv-pop");
      if (!info) { // done: a short "checked", then gone
        if (pop) pop.remove();
        if (chip && !chip.dataset.done) { chip.dataset.done = "1"; chip.className = "rv-chip ok" + (compact ? " sm" : ""); chip.innerHTML = `<i class="okk" aria-hidden="true">✓</i>${compact ? "" : "<span>Checked</span>"}`; chip.setAttribute("aria-label", "Review finished"); setTimeout(() => chip.remove(), 3500); }
        return;
      }
      const h = this._rvChipHtml(info, compact);
      if (!chip || chip.dataset.done) { chip?.remove(); const t = document.createElement("div"); t.innerHTML = h; chip = t.firstElementChild; (compact ? host.querySelector(".rv-i") : null) ? host.insertBefore(chip, host.querySelector(".rv-i")) : host.appendChild(chip); chip.addEventListener("click", (e) => { e.stopPropagation(); this._rvChipToggle(root, host); }); chip.__h = h; }
      else if (chip.__h !== h) { const t = document.createElement("div"); t.innerHTML = h; const n = t.firstElementChild; morph(chip, n); chip.__h = h; } // in place: the ring keeps turning
      if (pop) { chip.setAttribute("aria-expanded", "true"); this._rvChipPop(root, pop); }
    });
  },
  _rvChipPop(root, pop) {
    const h = this._rvFlowHtml();
    if (!h) { pop.remove(); return; }
    if (pop.__h === h) return;
    const had = pop.__h != null; pop.__h = h;
    const tmp = document.createElement("div"); tmp.innerHTML = h;
    if (had && morphKids(pop, tmp)) return; // patched in place (the numbers move, the Stop button stays)
    pop.innerHTML = h;
    this._rvBindTable(pop);
  },
  _rvChipToggle(root, host) {
    const had = root.querySelector(".rv-pop");
    if (had) { had.remove(); host.querySelector("[data-rvchip]")?.setAttribute("aria-expanded", "false"); return; }
    const pop = document.createElement("div");
    pop.className = "rv-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Review progress");
    root.appendChild(pop);
    const tabs = root.querySelector(".rv-tabs"); if (tabs?.offsetParent) pop.style.top = `${Math.round(tabs.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 6)}px`; // under the tabs: they stay in reach while a check runs
    this._rvChipPop(root, pop);
    host.querySelector("[data-rvchip]")?.setAttribute("aria-expanded", "true");
    const off = (e) => { if (!pop.isConnected) { document.removeEventListener("click", off, true); return; } if (pop.contains(e.target) || e.target.closest?.("[data-rvchip]")) return; pop.remove(); host.querySelector("[data-rvchip]")?.setAttribute("aria-expanded", "false"); document.removeEventListener("click", off, true); };
    setTimeout(() => document.addEventListener("click", off, true), 0);
  },
  _rvPatchFlow() { this._rvChipSync(); },
  _rvPatchRows() {
    document.querySelectorAll("[data-rvreview]").forEach((b) => { const p = this.players[+b.dataset.rvreview]; if (p) b.innerHTML = this._rvRowInner(p); });
    // v1.29 the table on the end screen follows the others' checks (the review screen redraws itself)
    this._rvPatchTable(this._stOverlay?.isConnected ? this._stOverlay.querySelector("[data-rvbox] [data-rvtable]") : null);
    this._rvPatchFlow();
  },
  /** Replace one table in place (only when it changed): the screen around it is not redrawn. */
  _rvPatchTable(t, cur = null, luckFor = null) {
    if (!t || !this._rv) return;
    const h = t.classList.contains("rsc") ? this._rvScoreHtml() : this._rvTableHtml(cur, luckFor); // v1.48 the end screen's scorecard or the review's table
    if (t.__h === h) return;
    const tmp = document.createElement("div"); tmp.innerHTML = h; const n = tmp.firstElementChild;
    if (!n) return;
    // v2.0.x a progress tick patches the live card in place (numbers, pill text, ring): nothing is rebuilt, no animation restarts, no flicker. A headline that really changes
    // (quick estimate -> refined) fades in once, its height held so nothing jumps. Only a change that adds or drops a button/link (a row folding open) swaps the card.
    if (t.classList.contains("rsc") && t.tagName === n.tagName) {
      const v0 = t.querySelector(".px-vl"), tx = v0?.textContent, hh = v0?.offsetHeight, fresh = [];
      if (morph(t, n, (y) => fresh.push(y))) {
        fresh.forEach((y) => { const par = y.parentNode, nx = y.nextSibling, w = document.createElement("div"); w.appendChild(y); this._rvBindTable(w); par.insertBefore(y, nx); });
        t.__h = h;
        const v1 = t.querySelector(".px-vl");
        if (v1 && v0 === v1 && tx !== v1.textContent) { v1.style.minHeight = `${hh}px`; v1.classList.remove("px-swap"); void v1.offsetWidth; v1.classList.add("px-swap"); setTimeout(() => { v1.classList.remove("px-swap"); v1.style.minHeight = ""; }, 400); }
        return;
      }
    }
    n.__h = h; t.replaceWith(n); this._rvBindTable(n);
  },
  _rvBindReview(box) {
    box.querySelectorAll("[data-rvreview]").forEach((b) => b.addEventListener("click", () => this._rvOpenReview(+b.dataset.rvreview)));
  },

  /** The biggest mistakes once the deep check is done, by the class the review shows (mistake / blunder / missed chance), biggest gap first (a detector line
   *  stays when the check agrees with it). The gap is the one on the review screen. */
  _rvVerified(pid) {
    const rv = this._rvOf(pid);
    if (!rv || !this._rvReviewComplete(pid)) return null;
    const recs = this._rv.recs;
    return rv.results.filter((x) => ["mistake", "blunder", "missed"].includes(clsOf(x)) && x.best).sort((a, b) => gpOf(b) - gpOf(a) || a.i - b.i).slice(0, 3).map((x) => {
      const det = this._rv.res?.findings?.find((f) => f.pid === pid && f.i === x.i);
      return this._rvEvalFinding(x, recs[x.i], det);
    });
  },
  _rvEvalFinding(x, rec, det = null) {
    let hand = null;
    try { hand = JSON.parse(rec.st).players[rec.pid].resources; } catch (_) { hand = null; }
    const gp = gpOf(x), B = Math.round(x.win * 100), A = B + gp, cls = clsOf(x), gain = `+${gp}%`;
    const did = tradeShow(x.label), better = tradeShow(x.best.label);
    return { kind: det?.kind || "eval", seats: x.seats || null, pid: rec.pid, i: x.i, t: x.t, s: x.s, e: x.e, size: gp, verified: true, markLabel: CLS[cls][0],
      line: det?.line || `${better} was stronger`, gain, gainLong: `${gain} win chance was possible`,
      did, better, hand: det?.hand || hand,
      why: `${det?.kind === "seven" ? `A 7 then took ${det.n} of your ${det.T7} cards. ` : ""}Checked by ${MC}: A gives ${gp}% more win chance.`.replace(/  +/g, " "),
      cmp: { a: better, b: did, total: "Win chance %", int: true, sa: A, sb: B,
        rows: [{ k: "win", label: "Win chance", a: A, b: B }, { k: "eta", label: "Games simulated", a: x.futures || 0, b: x.futures || 0 }] },
      focus: { a: x.best.focus || det?.focus?.a || null, b: x.focus || det?.focus?.b || null } };
  },

  // ── v1.29 everyone at the table ──
  /** "You" is the one person in a solo game; anyone else (a bot, each person in pass & play) goes by name. */
  _rvIsYou(pid) { return !this.hotseat && !!this.players[pid]?.isHuman; },
  _rvNm(pid) { return this._rvIsYou(pid) ? "You" : esc(this.players[pid]?.short || this.players[pid]?.name || "Someone"); },
  _rvWhose(pid) { return this._rvIsYou(pid) ? "Your" : `${esc(this.players[pid]?.name || "Their")}’s`; },
  /** A bot's level and its accuracy band (src/review/bands.js): { label, band: [acc, SE] | null }. */
  _rvLevel(p) {
    const pr = profileOf(this, p);
    if (!pr) return null;
    const P = BOT_PROFILES[pr.key], label = P?.label || pr.key;
    return { label: pr.custom ? `custom, like ${label}` : label, band: P?.acc || botBand(label) || null };
  },
  /** Where one seat's review stands, for the table: st = run | done | prov | queued | stopped | idle | norec | none. */
  _rvSeat(pid) {
    const R = this._rv, p = this.players[pid], rv = this._dpRvOr?.(pid) || R.revs[pid], run = R.run; // w67 the depth's view
    if (!p.isHuman && !R.bots) return { st: "norec" };
    const todo = this._rvTodo(pid).length;
    if (!todo) return { st: "none" };
    const cov = !!rv?.results?.length && this._rvCovered1(pid);
    const done = this._rvReviewComplete(pid);
    // a bot's accuracy only from the deep round (the quick round's numbers are on another scale than its band); yours as on your review
    // v1.44 (user: "no first estimate for the bots"): a bot's quick look gives a provisional "~NN" too, replaced by the deep check
    const sum = cov ? summarize(rv.results) : null;
    // the biggest mistake: from deep results (a bot's: once its biggest moments are checked deeply)
    const deep = (rv?.results || []).filter((x) => !this._rvNeedsFull(x) && (!x.skip || x.skip === "trivial"));
    const deepTodo = (rv?.results || []).filter((x) => !["forced", "n/a"].includes(x.skip) && !(this._rvBotSeat(pid) && this._rvQuickDone(x))).length;
    let worst = null;
    if (cov && (p.isHuman || done || deep.length >= Math.min(6, deepTodo))) worst = this._rvImp(decide(p.isHuman ? rv.results.filter((x) => !x.skip || x.skip === "trivial") : deep, this.players.length, pid)).filter((d) => d.cls !== "lean")[0] || null;
    const running = run?.pid === pid && run.round ? { j: run.round.j, n: run.round.n, quick: run.round.eng === "m100", paused: run.paused } : null;
    const st = running ? "run" : done ? "done" : cov && p.isHuman ? "prov" : rv?.stopped || (!p.isHuman && R.othersOff) ? "stopped" : cov ? "quick" : this._rvQueued(pid) || (!p.isHuman && !R.othersPlanned) ? "queued" : "idle";
    return { st, sum, running, worst, todo, done, cov, deepN: deep.length };
  },
  /** The progress line above the table / scorecard: the bots' check, the luck run, or stopped with Continue (empty when nothing runs). */
  _rvTableProg(R, LK) {
    const run = R.run, runBot = run && !this.players[run.pid]?.isHuman && run.round;
    const left = this._rvOthers().filter((p) => !this._rvReviewComplete(p.id) && !(R.revs[p.id]?.top && this._rvCovered1(p.id)));
    let prog = "";
    if (runBot) prog = `<div class="rt-prog" role="status"><i class="rv-ring" style="--p:${Math.round((100 * run.round.j) / Math.max(1, run.round.n))}%" aria-hidden="true"></i><span>${run.paused ? "Paused" : `Checking the bots: ${esc(this.players[run.pid].name)}`}<small>${run.round.eng === "m100" ? "first look" : "deep check"} ${run.round.j}/${run.round.n}${left.length > 1 ? ` · ${left.length} to go` : ""}</small></span><button type="button" class="rv-btn" data-rvostop>Stop</button></div>`;
    else if (!LK.na && (LK.run || (LK.stopped && !LK.done && !(R.othersOff && left.length)))) prog = LK.run ? `<div class="rt-prog" role="status"><i class="rv-ring" style="--p:${Math.round((100 * LK.j) / Math.max(1, LK.n))}%" aria-hidden="true"></i><span>${LK.paused ? "Paused" : `Luck: replaying every roll ${LK.j}/${LK.n}`}<small>with every other outcome</small></span><button type="button" class="rv-btn" data-rvlkstop>Stop</button></div>`
      : `<div class="rt-prog" role="status"><span>Luck stopped<small>${LK.j} of ${LK.n} chance events</small></span><button type="button" class="rv-btn pri" data-rvlkgo>Continue</button></div>`;
    else if (R.othersOff && left.length) prog = `<div class="rt-prog" role="status"><span>Stopped<small>${left.length} ${left.length === 1 ? "player" : "players"} not checked</small></span><button type="button" class="rv-btn pri" data-rvogo>Continue</button></div>`;
    return prog;
  },
  /** v1.29 "At this table": one row per player: name and level, accuracy (or checking…), dice luck and the biggest mistake.
   *  Tap a row: that player's moves in step mode (at the biggest mistake). On the end screen right under the result; in the
   *  review overview it is the dice-luck card too (`luckFor`: whose luck the notes under it explain). */
  _rvTableHtml(cur = null, luckFor = null) {
    const R = this._rv;
    if (!R?.recs?.length || this._rvMid || !this.players.some((p) => !p.isHuman)) return "";
    const L = this._rvLuck(this._rvPid ?? this.players.find((p) => p.isHuman)?.id ?? 0);
    const LK = this._lkState(); // v1.31 luck in win chance (src/review-luck.js)
    const rows = this.players.map((p) => ({ p, s: this._rvSeat(p.id), lv: p.isHuman ? null : this._rvLevel(p) }));
    rows.sort((a, b) => (b.s.sum?.acc ?? -1) - (a.s.sum?.acc ?? -1) || a.p.id - b.p.id); // a ranking: checked players by accuracy, the rest after them
    const prog = this._rvTableProg(R, LK);
    // v1.29 design A (user's choice): fixed columns Player | Accuracy | Luck | Biggest slip; the numbers and names bold, what explains them light
    const pct = (v) => Math.max(0, Math.min(100, v));
    const accCell = ({ p, s, lv }) => {
      const meter = s.sum?.acc != null ? `<i class="rt-meter" aria-hidden="true">${lv?.band ? `<i class="bd" style="left:${pct(lv.band[0] - lv.band[1])}%;width:${2 * lv.band[1]}%"></i>` : ""}<i class="dot" style="left:${pct(s.sum.acc)}%"></i></i>` : "";
      if (s.sum?.acc != null) return `<span class="rt-c rt-ac"><b class="rt-acc${s.done ? "" : " prov"}">${s.done ? "" : "~"}${s.sum.acc}</b>${meter}</span>`;
      if (s.st === "run") return `<span class="rt-c rt-ac"><span class="rt-st rt-now"><i class="rv-ring" style="--p:${Math.round((100 * s.running.j) / Math.max(1, s.running.n))}%" aria-hidden="true"></i>${s.running.j}/${s.running.n}</span></span>`;
      return `<span class="rt-c rt-ac"><span class="rt-st">${{ queued: p.isHuman ? "queued" : "waiting", stopped: "stopped", idle: p.isHuman ? "not checked" : "waiting", norec: "n/a", none: "no choices", prov: "–", done: "–", quick: "waiting" }[s.st]}</span></span>`;
    };
    const slipWord = (d) => (d.cls === "missed" ? (d.k === "end" ? "ended" : "traded") : { setup: "set-up", build: "build", bank: "trade", buy: "card", play: "card", robber: "robber", end: "ended" }[d.k] || "move");
    const items = rows.map(({ p, s, lv }) => {
      const nm = this._rvNm(p.id), w = s.worst;
      const d = !L || L.na ? null : L.all?.[p.id], t = d ? tileOf({ me: d }) : null, top = d ? topText(d.top) : "";
      const n = t ? t.n.replace(/ cards?$/, "") : "–";
      // v1.31 design B (user's choice): luck in win chance as the number, the cards from the dice small under it
      const cardsSm = t ? `${esc(n)} ${Math.abs(parseInt(n.replace(/[^\d]/g, ""), 10)) === 1 ? "card" : "cards"}` : "";
      const wv = LK.na ? null : LK.done && LK.cover >= 0.9 ? LK.tot[p.id] : null, wc0 = wv == null ? "" : Math.round(wv * 100) > 0 ? "pos" : Math.round(wv * 100) < 0 ? "neg" : "", wc = wc0 && !this._rvIsYou(p.id) ? `${wc0} pc-${p.id} opp` : wc0; // v1.91 green / red is for the user: the others keep their own colour
      const luck = LK.na ? `<span class="rt-c rt-l"${top ? ` title="${esc(top)}"` : ""}><b class="${t?.cls || ""}">${esc(n)}</b><small>${t ? (Math.abs(parseInt(n.replace(/[^\d]/g, ""), 10)) === 1 ? "card" : "cards") : "n/a"}</small></span>`
        : `<span class="rt-c rt-l rt-lw"${top ? ` title="${esc(top)}"` : ""}>${wv != null ? `<b class="${wc}">${wpText(wv)}</b>` : `<span class="rt-st">${LK.run && !LK.paused ? `<i class="rv-ring" style="--p:${Math.round((100 * LK.j) / Math.max(1, LK.n))}%" aria-hidden="true"></i>` : ""}${LK.done ? "n/a" : "…"}</span>`}<small>${cardsSm || "–"}</small></span>`;
      const when = w ? this._rvWhen(w).replace(/^(Turn|Roll) /, this.isRush?.() ? "R" : "T").replace("Setup", "set-up") : "";
      const slip = w ? `<span class="rt-c rt-sl"><b>−${w.gp}%</b><small>${when === "set-up" ? "set-up" : `${when} · ${slipWord(w)}`}</small></span>`
        : `<span class="rt-c rt-sl"><small>${s.cov && (p.isHuman || s.done || s.deepN) ? "none" : "–"}</small></span>`;
      const at = w ? w.i : this._rvNearI(p.id, 0);
      const band = lv?.band ? `, usual for ${esc(lv.label)} ${Math.round(lv.band[0] - lv.band[1])} to ${Math.round(lv.band[0] + lv.band[1])}` : "";
      const lab = `${nm}${lv ? `, ${esc(lv.label)}` : ""}: ${s.sum?.acc != null ? `accuracy ${s.sum.acc}${s.done ? "" : ", provisional"}${band}` : esc(s.st === "norec" ? "accuracy not available" : "accuracy: checking")}${!LK.na && LK.done && LK.cover >= 0.9 ? `, luck ${wpText(LK.tot[p.id])} win chance` : ""}${t ? `, dice luck ${esc(t.n)}${top ? `, ${esc(top)}` : ""}` : ""}${w ? `, biggest slip ${esc(this._rvTerse(w))} minus ${w.gp}%` : ""}. ${at != null ? "Step through the moves" : "Open the review"}`;
      return `<button type="button" class="rt-row pc-${p.id}${p.id === cur ? " cur" : ""}" data-rvtab="${p.id}"${at != null ? ` data-rvat="${at}"` : ""} aria-label="${lab}"><span class="rt-who">${this._av(p, "rt-av")}<span><b class="rt-nm">${nm}</b>${lv ? `<small>${esc(lv.label)}</small>` : ""}</span></span>${accCell({ p, s, lv })}${luck}${slip}</button>`;
    }).join("");
    const head = `<div class="rt-hd" aria-hidden="true"><span>Player</span><span data-i18n-skip>${isNL() ? "Precisie" : "Accuracy"}</span><span>Luck</span><span>Biggest slip</span></div>`;
    const foot = !R.bots ? `<p class="rt-foot">Played before the bots’ moves were recorded: their accuracy is not available.</p>` : "";
    let note = "";
    if (luckFor != null && L && !L.na && L.all?.[luckFor]) {
      const me = L.all[luckFor], you = this._rvIsYou(luckFor), nm = this.players[luckFor]?.name || "";
      note = `<p class="rs-lost">Dice: ${you ? "you" : esc(nm)} got ${me.got + (me.short || 0)} cards, ${Math.round(me.exp)} expected${me.blockedCards ? `; the robber took ${me.blockedCards}` : ""}.</p>`; // v1.34 one line (the rest is behind the (i))
    }
    const lkd = this._lkDetailsHtml(LK);
    return `<section class="rv-card rt${luckFor != null ? " rs-dice" : ""}" data-rvtable${luckFor != null ? ' id="rvdice"' : ""} aria-label="At this table"><div class="rv-gt"><b>At this table</b><small>tap a player for their moves</small></div>${prog}${head}${items}${lkd}${note}${foot}</section>`;
  },
  // ── v1.48 the end screen's scorecard: points and where they came from, accuracy and luck per player, each row folds open to "Why won / lost?" ──
  /** The four numbers of "Why": Start (seat order + set-up), Dice luck (own rolls, steals, draws), Own moves, The others (their luck and moves, and what the estimates cannot tell apart) -> from the start (everyone had the same chance) to the result. null: not there yet. */
  _rvWhyBars(pid) {
    const LK = this._lkState?.();
    if (!LK || LK.na || !LK.done || LK.cover < 0.9 || !this.winner) return null;
    const B = this._lkBook(pid);
    if (!B) return null;
    const n = this.players.length, seat = this._lkSeat(pid), moves = B.moves;
    // v1.67 ONE luck number: dice, steals, cards AND seat order (= the table's Luck, LK.tot). Start is then only the set-up.
    const start = B.start - 1 / n - seat, luck = B.luck + seat;
    const others = B.end - B.start - B.luck - (moves || 0); // with the moves not checked yet this holds them too (the row says so)
    return { n, even: 1 / n, end: B.end, start, luck, moves, others, seat, tot: LK.tot[pid] };
  },
  /** One short sentence: the biggest reason, from the bars (a winner: what carried it; a loser: what cost most, and whether it was the dice). */
  _rvWhyVerdict(pid, W, worst) {
    const you = this._rvIsYou(pid), nm = you ? "You" : esc(this.players[pid].name), won = W.end === 1;
    const pc = (v) => `${Math.abs(Math.round(v * 100))}%`, sg = (v) => wpText(v);
    if (won) {
      const best = [["a strong set-up", W.start], ["luck", W.luck]].sort((a, b) => b[1] - a[1])[0];
      const mv = W.moves != null && W.moves > -0.05 ? ` and clean play (moves cost only ${pc(W.moves)})` : "";
      if (best[1] >= 0.05) return `${nm} won on ${best[0]} (${sg(best[1])})${mv}.`;
      return `${nm} won without a big edge${mv}: the others fell away.`;
    }
    const c = [["a weak set-up", W.start], ["luck", W.luck]];
    if (W.moves != null) c.push([you ? "your moves" : "their moves", W.moves]);
    const bad = c.sort((a, b) => a[1] - b[1])[0];
    if (W.moves == null) return `Set-up ${sg(W.start)}, luck ${sg(W.luck)}. ${you ? "Your" : "Their"} moves are still being checked.`;
    if (bad[1] > -0.04) return `No big weakness of ${you ? "your" : "their"} own: the others pulled ahead.`;
    const dice = bad[0] !== "luck" ? ` Not luck (${sg(W.luck)}).` : "";
    const wh = worst ? this._rvWhen(worst) : "", slip = worst && bad[0].includes("moves") ? ` Biggest slip: ${/^Setup/.test(wh) ? "your set-up choice" : esc(wh)} (${sgn(-worst.gp)}% vs the best option).` : ""; // a slip is a decision with a cost; the "Set-up position" bar is where the start left you, a different number
    return `${bad[0].charAt(0).toUpperCase() + bad[0].slice(1)} cost ${pc(bad[1])}.${dice}${slip}`;
  },
  /** "Why won / lost": four bars from the start (everyone had the same chance) to the result, one sentence and a note (or a line saying why not yet). */
  _rvWhyHtml(pid, s = this._rvSeat(pid)) {
    const LK = this._lkState(), W = this._rvWhyBars(pid), wd = s.worst, you = this._rvIsYou(pid);
    const oc = you ? "" : ` pc-${pid} opp`, track = (v) => { const wd2 = Math.min(50, (Math.abs(v) / 0.5) * 50); return `<i class="tr"><i class="z"></i><i class="${v < 0 ? "neg" : "pos"}${oc}" style="${v < 0 ? "right" : "left"}:50%;width:${wd2.toFixed(1)}%"></i></i>`; };
    const row = (l, v) => (v == null ? `<span>${l}</span><i class="tr"></i><b class="mut">…</b>` : `<span>${l}</span>${track(v)}<b class="${Math.round(v * 100) > 0 ? "pos" : Math.round(v * 100) < 0 ? "neg" : ""}${oc}">${wpText(v)}</b>`);
    if (W) {
      const big = W.moves != null && Math.abs(W.others) >= 0.2;
      return `<div class="rsc-wy"><b>${W.end === 1 ? "Why won" : "Why lost"}</b><small>win chance ${Math.round(W.even * 100)}% → ${Math.round(W.end * 100)}%</small></div>
        <div class="rsc-wf">${row("Set-up position", W.start)}${row("Luck", W.luck)}${row(you ? "Your moves" : "Own moves", W.moves)}${row(W.moves == null ? "Moves + others" : "The others", W.others)}</div>
        <p class="rsc-v">${this._rvWhyVerdict(pid, W, wd)}</p>
        <p class="rsc-n">Luck = dice, steals, card draws and seat order${Math.round(W.seat * 100) ? ` (seat order ${wpText(W.seat)})` : ""}: the same number as in the table. Set-up position = how your starting spots stood (not the choice you made there). ${W.moves == null ? "" : `The others = what their luck and moves did${big ? ", and what the estimates cannot tell apart. It is large here, so read it as a rough share" : ""}.`}</p>`;
    }
    if (LK.na) return "";
    if (LK.done) return `<p class="rsc-n">No reasons available for this game.</p>`;
    const F = this._rvFlow?.(), t = F?.etaLuck != null ? ` in ${this._rvEtaText(F.etaLuck)}` : "";
    return `<p class="rsc-n">Luck in win chance ${LK.run ? `is being worked out (${LK.j}/${LK.n})` : "follows your review"}${t}; the reasons come with it.</p>`;
  },
  _rvScoreHtml() {
    const R = this._rv, st = this._st;
    if (!R?.recs?.length || this._rvMid || !this.players.some((p) => !p.isHuman)) return "";
    const LK = this._lkState();
    const L = this._rvLuck(this._rvPid ?? this.players.find((p) => p.isHuman)?.id ?? 0);
    try { const hm = this._histView && this.hist?.metas.find((x) => x.id === this._histView.id); if (hm && hm.me != null && hm.lk == null && this._histLk(hm.me) != null) this._histSoon(); } catch (_) { /* best effort */ } // an old game gets its luck when its review is opened
    const w = this.winner;
    const ranked = w ? [w, ...this.players.filter((p) => p !== w).sort((a, b) => b.victoryPoints - a.victoryPoints)] : [...this.players];
    const src = st?.sources;
    const maxV = Math.max(this.winPoints || 10, ...this.players.map((p) => p.victoryPoints));
    const parts = [["settlements", "Settlements"], ["cities", "Cities"], ["road", this.sea ? "Longest trade route" : "Longest road"], ["army", "Largest army"], ["cards", "Point card"], ["islands", "Islands"]];
    const used = src ? parts.filter(([k]) => src.some((s) => s?.[k] > 0)) : [];
    const si = (q) => parts.findIndex(([k]) => k === q); // v1.89 a source keeps its colour whichever sources are used
    const open = this._rsOpen != null && this.players[this._rsOpen] ? this._rsOpen : null;
    const rows = ranked.map((p, k) => {
      const s = this._rvSeat(p.id), lv = p.isHuman ? null : this._rvLevel(p), nm = this._rvNm(p.id);
      const ac0 = s.sum?.acc == null || !s.done ? "" : s.sum.acc >= 80 ? "pos" : s.sum.acc < 60 ? "neg" : "", acx = !ac0 ? "" : this._rvIsYou(p.id) ? ` ${ac0}` : ` ${ac0} pc-${p.id} opp`; // v2.0.13 accuracy gets a colour like luck: green / red for you, the player's own colour for the others
      const acc = s.sum?.acc != null ? `<b class="rt-acc${s.done ? "" : " prov"}${acx}">${s.done ? "" : "~"}${s.sum.acc}</b>`
        : s.st === "run" ? `<span class="rt-st rt-now"><i class="rv-ring" style="--p:${Math.round((100 * s.running.j) / Math.max(1, s.running.n))}%" aria-hidden="true"></i>${s.running.j}/${s.running.n}</span>`
        : `<span class="rt-st">${{ queued: p.isHuman ? "queued" : "–", stopped: "stopped", idle: p.isHuman ? "not checked" : "–", norec: "n/a", none: "–", prov: "–", done: "–", quick: "–" }[s.st] || "–"}</span>`;
      const d = !L || L.na ? null : L.all?.[p.id], t = d ? tileOf({ me: d }) : null, top = d ? topText(d.top) : "";
      const wv = LK.na ? null : LK.done && LK.cover >= 0.9 ? LK.tot[p.id] : null, wc0 = wv == null ? "" : Math.round(wv * 100) > 0 ? "pos" : Math.round(wv * 100) < 0 ? "neg" : "", wc = wc0 && !this._rvIsYou(p.id) ? `${wc0} pc-${p.id} opp` : wc0; // v1.91 green / red is for the user: the others keep their own colour
      const pend = wv == null && !LK.na && !LK.done && t; // v1.52 the win chance impact is coming: say so, cards underneath
      const pendRing = pend && LK.run && !LK.paused; // v1.86 r7: a dash only while a ring says it is coming; otherwise the cards are the figure
      const luck = wv != null ? `<b class="${wc}">${wpText(wv)}</b>` : pendRing ? `<b class="pend" title="Luck in win chance follows">${LK.run && !LK.paused ? `<i class="rv-ring" style="--p:${Math.round((100 * LK.j) / Math.max(1, LK.n))}%" aria-hidden="true"></i>` : ""}–</b><small>${esc(t.n)}</small>` : t ? `<b class="${t.cls || ""}">${esc(t.n.replace(/ cards?$/, ""))}</b><small>cards</small>` : `<span class="rt-st">${LK.run && !LK.paused ? `<i class="rv-ring" style="--p:${Math.round((100 * LK.j) / Math.max(1, LK.n))}%" aria-hidden="true"></i>` : ""}${LK.na || LK.done ? "–" : "…"}</span>`;
      const sc = src?.[p.id];
      const bar = sc ? `<div class="rsc-src" role="img" aria-label="${esc(nm)}: ${used.filter(([q]) => sc[q] > 0).map(([q, l]) => `${l} ${sc[q]}`).join(", ")}"><div class="trk" style="--w:${Math.max(8, Math.min(100, Math.round((p.victoryPoints / maxV) * 100)))}">${used.map(([q]) => (sc[q] > 0 ? `<i class="s${si(q)}" style="flex:${sc[q]} 1 0">${sc[q]}</i>` : "")).join("")}</div></div>` : "";
      const isOpen = open === p.id;
      let det = "";
      if (isOpen) {
        const W = this._rvWhyBars(p.id), wd = s.worst, at = wd ? wd.i : this._rvNearI(p.id, 0), you = this._rvIsYou(p.id);
        const why = this._rvWhyHtml(p.id, s);
        const bandTxt = s.sum?.acc != null && lv?.band ? `<p class="rsc-slip">Accuracy ${s.done ? "" : "~"}${s.sum.acc}, usual for ${esc(lv.label)} bots: ${Math.round(lv.band[0] - lv.band[1])} to ${Math.round(lv.band[0] + lv.band[1])}</p>` : "";
        const slip = bandTxt + (wd ? `<p class="rsc-slip">Biggest slip <b>−${wd.gp}%</b> · ${esc(this._rvWhen(wd).replace("Setup", "Set-up"))} · ${esc(this._rvTerse(wd))}</p>` : "");
        det = `<div class="rsc-d">${why}${slip}${at != null || s.todo ? `<button type="button" class="rv-btn rsc-open" data-rvtab="${p.id}"${at != null ? ` data-rvat="${at}"` : ""}>${you ? "Your moves" : `${nm}’s moves`}${IC.chev}</button>` : ""}</div>`;
      }
      return `<div class="rsc-p pc-${p.id}${p === w ? " win" : ""}${isOpen ? " open" : ""}" data-pid="${p.id}"><button type="button" class="rsc-h" data-rsx="${p.id}" aria-expanded="${isOpen}" aria-label="${esc(nm)}, ${p.victoryPoints} points${wv != null ? `, luck ${wpText(wv)}` : ""}${s.sum?.acc != null ? `, accuracy ${s.sum.acc}${s.done ? "" : ", provisional"}${lv?.band ? `, usual for ${esc(lv.label)} ${Math.round(lv.band[0] - lv.band[1])} to ${Math.round(lv.band[0] + lv.band[1])}` : ""}` : ""}. ${isOpen ? "Hide" : "Show"} why">
        <span class="rk">${k + 1}</span>${this._av(p, "rt-av")}<span class="nm"><b class="rt-nm">${nm}</b>${lv ? `<small>${esc(lv.label)}</small>` : ""}</span><span class="rt-c rt-ac">${acc}</span><span class="rt-c rt-l"${top ? ` title="${esc(top)}"` : ""}>${luck}</span><span class="pts">${p.victoryPoints}</span>${IC.chev}</button>${bar}${det}</div>`;
    }).join("");
    const accAny = ranked.some((p) => { const q = this._rvSeat(p.id); return q.sum?.acc != null || q.st === "run"; }); // no accuracy for anyone yet: the column waits
    const leg = used.length ? `<div class="rsc-leg">${used.map(([q, l]) => `<span><i class="s${si(q)}"></i>${l}</span>`).join("")}</div>` : "";
    return `<section class="rv-card rt rsc${accAny ? "" : " no-acc"}" data-rvtable aria-label="Result"><div class="rv-gt"><b>Result</b><small>tap a player: why they won or lost</small></div><div class="rsc-hd" aria-hidden="true"><span data-i18n-skip>${isNL() ? "Precisie" : "Accuracy"}</span><span>Luck</span><span>Points</span></div>${rows}${leg}${!R.bots ? `<p class="rt-foot">Played before the bots’ moves were recorded: their accuracy is not available.</p>` : ""}</section>`;
  },
  /** The win chance of every player through the game (set-up first), under the scorecard; tap: the review's Win chance. "" when there is none (Seafarers, no move log). */
  _rvWinCardHtml() {
    const R = this._rv;
    if (!R?.recs?.length || this._rvMid || !this.players.some((p) => !p.isHuman) || !this._st) return "";
    let O; try { O = this._rvOdds(); } catch (_) { return ""; }
    if (O.na) return "";
    const pid = this._rvSoloPid?.();
    return `<section class="rv-card rsw" data-rvwin${pid != null ? ` role="button" tabindex="0" data-rvwpid="${pid}"` : ""} aria-label="Win chance through the game${pid != null ? ", open in the review" : ""}"><div class="rv-gt"><b>Win chance through the game</b><small>${pid != null ? "tap to open" : "set-up and every turn"}</small></div><div class="rsw-c"></div><div class="rsw-leg">${this.players.map((p) => `<span class="pc-${p.id}"><i></i>${this._rvNm(p.id)}</span>`).join("")}</div></section>`;
  },
  /** v1.52 the win chance line from the luck check's own numbers: for every roll the table's win chance before it (the expectation over its outcomes, looking ahead
   *  with the Monte Carlo), right after it (the roll that came), and at the end of the turn (= the next roll's "before": the moves are in). A predictable build
   *  is already in "after the roll", so it no longer jumps. null until the luck check has covered the rolls (then the line is the model's ≈ estimate). */
  _rvLook() {
    const LL = this._rvLedgerLook?.(); if (LL) return LL; // v1.90.1 the ledger's own numbers (the card reads them too)
    const LK = this._lkState?.();
    if (!LK || LK.na || !LK.done || LK.cover < 0.9 || !this._st || !this.winner) return null;
    const L = this._lkStore(), by = new Map();
    // v1.86.2 the estimates of the seats are independent runs (their sum drifts 84-111%): every moment is shown normalised to 100%, as on the AI tab
    const norm = (v) => { const t = v.reduce((a, c) => a + (c || 0), 0); return t > 0 && Math.abs(t - 1) > 1e-9 ? v.map((c) => (c || 0) / t) : v; };
    this._lkEvents().forEach((e) => { if (e.kind !== "dice") return; const r = L.res[luckKey(e)]; if (r?.b && r.l) by.set(e.s + 1, { b: norm(r.b), a: norm(r.b.map((v, q) => v + (r.l[q] || 0))), roll: e.roll }); });
    if (by.size < 3) return null;
    const keys = [...by.keys()].sort((x, y) => x - y), res = this.players.map((p) => (p.id === this.winner.id ? 1 : 0));
    return { steps: keys.map((S, i) => { const nx = by.get(keys[i + 1]); return { S, b: by.get(S).b, a: by.get(S).a, e: nx ? nx.b : res, roll: by.get(S).roll }; }) };
  },
  /** One player's line as [[step (fractional), value]]: from the look (before the first roll, then after each roll and at each turn's end) or the model's estimate. */
  _rvLinePts(O, pid, look, coarse = false) {
    const pts = [];
    // v2.0.24 coarse (the end screen's "Win chance through the game"): one point per turn, the value at the end of the round, from the same source (the look, else the estimate).
    // Before/after-the-roll points of every player-turn, 4-6 a round in a 304 px chart, read as spikes (tests/wcsmooth2025.js); the moment views keep the fine line.
    if (coarse) {
      const st = this._st, tOf = st.turnOf || [], N = st.N;
      if (look) { pts.push([0, look.steps[0].b[pid]]); look.steps.forEach((x, k) => { const nx = look.steps[k + 1]; if (!nx || tOf[nx.S] !== tOf[x.S]) pts.push([x.S, x.e[pid]]); }); return { pts, look: true }; }
      for (let s = 0; s <= N; s += 1) { if (s > 0 && s < N && tOf[s + 1] === tOf[s]) continue; const v = O.get(s); if (v) pts.push([s, v[pid]]); }
      return { pts, look: false };
    }
    if (look) { pts.push([0, look.steps[0].b[pid]]); look.steps.forEach((x) => { pts.push([x.S - 0.45, x.a[pid]]); pts.push([x.S, x.e[pid]]); }); return { pts, look: true }; }
    for (let s = 0; s <= this._st.N; s += 1) { const v = O.get(s); if (v) pts.push([s, v[pid]]); }
    return { pts, look: false };
  },
  _rvWinDraw(card, who = null) {
    const st = this._st, c = card.querySelector(".rsw-c");
    if (!st || !c) return;
    let O; try { O = this._rvOdds(); } catch (_) { return; }
    if (O.na) return;
    const W = 304, H = 112, x0 = 30, x1 = W - 12, top = 6, bot = H - 14, N = Math.max(1, st.N);
    const su = O.setup(), M = su.length - 1, f = M >= 1 ? 0.14 : 0, gap = M >= 1 ? 6 : 0, w = x1 - x0 - gap;
    const Xs = (i) => x0 + (i / Math.max(1, M)) * f * w, Xt = (s) => x0 + f * w + gap + (s / N) * (1 - f) * w, Y = (p) => top + (1 - p) * (bot - top);
    const me = who ?? this._rvSoloPid?.();
    const look = this._rvLook();
    const lines = this.players.map((p) => {
      const pts = [];
      if (M >= 1) su.forEach((q, i) => { const v = (q.x ? q.x.p : q.p)?.[p.id]; if (v != null) pts.push([Xs(i), Y(v)]); });
      this._rvLinePts(O, p.id, look, true).pts.forEach(([s, v]) => pts.push([Xt(s), Y(v)]));
      return pts.length > 1 ? `<path class="pc-${p.id}${p.id === me ? " me" : ""}" d="${pts.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("")}"/>` : "";
    });
    const have = lines.some(Boolean);
    const grid = [0, 0.5, 1].map((p) => `<line x1="${x0}" x2="${x1}" y1="${Y(p).toFixed(1)}" y2="${Y(p).toFixed(1)}" class="g"/><text x="${x0 - 4}" y="${(Y(p) + 3).toFixed(1)}" text-anchor="end">${p * 100}%</text>`).join("");
    const sep = M >= 1 ? `<line x1="${(x0 + f * w + gap / 2).toFixed(1)}" x2="${(x0 + f * w + gap / 2).toFixed(1)}" y1="${top}" y2="${bot}" class="sep"/><text x="${x0}" y="${H - 2}">set-up</text>` : `<text x="${x0}" y="${H - 2}">start</text>`;
    const html = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Win chance of every player, set-up and every ${this._stTurnWord?.() || "turn"}">${grid}${have ? lines.filter((l, i) => this.players[i].id !== me).join("") + lines.filter((l, i) => this.players[i].id === me).join("") : ""}${sep}<text x="${x1}" y="${H - 2}" text-anchor="end">${this.isRush?.() ? "roll" : "turn"} ${this.isRush?.() ? (this.rush?.rollNo ?? st.N) : this.turn}</text></svg>${have ? "" : `<p class="rsw-wait" role="status">Working out the win chance…</p>`}${have && look?.partial ? `<p class="rsw-part" role="status">Calculating the rest of the line…</p>` : ""}`;
    // v2.0.x a new set of numbers moves the lines in place (no svg rebuilt, so nothing blinks while the estimate comes in)
    if (c.__h === html) return; c.__h = html;
    const tmp = document.createElement("div"); tmp.innerHTML = html;
    if (c.firstElementChild?.tagName === "svg" && tmp.firstElementChild?.tagName === "svg" && morph(c.firstElementChild, tmp.firstElementChild)) { const w = c.querySelector(":scope > .rsw-wait"); if (have) w?.remove(); else if (!w) c.insertAdjacentHTML("beforeend", `<p class="rsw-wait" role="status">Working out the win chance…</p>`); const pa = c.querySelector(":scope > .rsw-part"); if (!(have && look?.partial)) pa?.remove(); else if (!pa) c.insertAdjacentHTML("beforeend", `<p class="rsw-part" role="status">Calculating the rest of the line…</p>`); return; } // v2.0.13 the "working out" note leaves once the lines are in (the svg morph kept it)
    c.innerHTML = html;
  },
  /** Draw the win chance card and keep it current while the numbers come in (a worker, a few seconds). */
  _rvWinBind(root) {
    const card = root.querySelector("[data-rvwin]");
    this._rvWinOff?.(); this._rvWinOff = null;
    if (!card) return;
    this._rvWinDraw(card, card.dataset.rvwho != null ? +card.dataset.rvwho : null);
    let O; try { O = this._rvOdds(); } catch (_) { return; }
    let t = 0;
    const off = O.on?.(() => { if (!card.isConnected) { off?.(); return; } if (!t) t = setTimeout(() => { t = 0; if (card.isConnected) this._rvWinDraw(card, card.dataset.rvwho != null ? +card.dataset.rvwho : null); }, 150); });
    this._rvWinOff = () => { off?.(); clearTimeout(t); };
    const go = () => { const pid = +card.dataset.rvwpid; if (card.dataset.rvwpid == null || Number.isNaN(pid)) return; this._rvOpenReview(pid, { tab: "win" }); };
    card.addEventListener("click", go);
    card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  },
  _rvBindTable(root) {
    // a row: that player's moves in step mode, at the biggest mistake (no checked move yet: the review with its progress)
    root.querySelectorAll("[data-rvfs]").forEach((b) => b.addEventListener("click", () => { if (b.dataset.rvfs === "stop") this._rvFlowStop(); else this._rvFlowGo(); this._rvLive?.(true); this._rvPatchRows(); }));
    // v1.48 the scorecard's rows fold open (Why won / lost) in place
    root.querySelectorAll("[data-rsx]").forEach((b) => b.addEventListener("click", () => { const pid = +b.dataset.rsx; this._rsOpen = this._rsOpen === pid ? null : pid; this._rvPatchTable(b.closest("[data-rvtable]")); }));
    root.querySelectorAll("[data-rvtab]").forEach((b) => b.addEventListener("click", () => { const pid = +b.dataset.rvtab, at = b.dataset.rvat != null ? +b.dataset.rvat : null; this._rvOpenReview(pid, at != null ? { at } : {}); }));
    root.querySelector("[data-rvostop]")?.addEventListener("click", () => { this._rvStop(); this._rvLive(true); this._rvPatchRows(); });
    root.querySelector("[data-rvogo]")?.addEventListener("click", () => { this._rvOthersGo(); this._rvLive(true); this._rvPatchRows(); });
    root.querySelector("[data-rvlkstop]")?.addEventListener("click", () => { this._lkStop(); this._rvPatchRows(); });
    root.querySelector("[data-rvlkgo]")?.addEventListener("click", () => { this._lkGo(); this._rvPatchRows(); });
    this._lkBindDetails(root);
  },
  /** The decision of this seat at or after record i (the last one before it when none follows). */
  _rvNearI(pid, i) {
    const res = (this._rvOf(pid)?.results || []).filter((x) => x.win != null && (!x.skip || x.skip === "trivial")).map((x) => x.i).sort((a, b) => a - b);
    if (!res.length) return null;
    return res.find((k) => k >= i) ?? res[res.length - 1];
  },
  /** Step mode: whose moves (everyone with a review or recorded choices). */
  _rvWhoPop() {
    const el = this._rvEl;
    if (!el) return;
    const had = el.querySelector(".rs-whopop");
    if (had) { had.remove(); return; }
    const d = document.createElement("div");
    d.className = "rs-whopop";
    d.setAttribute("role", "menu");
    d.setAttribute("aria-label", "Whose moves");
    d.innerHTML = `<small class="h">Whose moves</small>${this.players.filter((p) => this._rvTodo(p.id).length && (p.isHuman || this._rv.bots)).map((p) => { const s = this._rvSeat(p.id), lv = p.isHuman ? null : this._rvLevel(p); return `<button type="button" role="menuitemradio" aria-checked="${p.id === this._rvPid}" class="pc-${p.id}${p.id === this._rvPid ? " on" : ""}" data-rvwhopick="${p.id}">${this._av(p, "rt-av")}<span><b>${this._rvNm(p.id)}</b><small>${[lv?.label, s.sum?.acc != null ? `accuracy ${s.done ? "" : "~"}${s.sum.acc}` : s.st === "run" ? "checking…" : "not checked yet"].filter(Boolean).join(" · ")}</small></span></button>`; }).join("")}`;
    el.appendChild(d);
    d.querySelectorAll("[data-rvwhopick]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); const pid = +b.dataset.rvwhopick; d.remove(); if (pid !== this._rvPid) this._rvOpenReview(pid, { near: this._rvStep ?? 0 }); }));
    setTimeout(() => { const off = (e) => { if (!d.contains(e.target)) { d.remove(); document.removeEventListener("click", off, true); } }; document.addEventListener("click", off, true); }, 0);
  },

  /** Dice luck (src/review/luck.js, from the game's event log): cards collected against cards expected, for every player. { na } when it cannot be told. */
  _rvLuck(pid) {
    const st = this._st;
    if (!st || st.partial || !st.dl) return { na: "not available" };
    return { me: st.dl[pid], all: st.dl, mode: st.diceMode };
  },
  /** v1.03 rolling record of your game accuracies (this device): one entry per reviewed game. */
  _rvHistory(add = null) {
    const KEY = "colonist_review_hist_v1";
    let h = [];
    try { h = JSON.parse(localStorage.getItem(KEY) || "[]"); if (!Array.isArray(h)) h = []; } catch (_) { h = []; }
    if (add && add.acc != null) { // v1.41 a game reviewed again replaces its entry (the average counts the new accuracy)
      const k = h.findIndex((x) => x.id === add.id);
      if (k >= 0) { if (JSON.stringify(h[k]) === JSON.stringify({ ...add, at: h[k].at })) return h; h[k] = { ...add, at: h[k].at }; } else h.push(add);
      h = h.slice(-30);
      try { localStorage.setItem(KEY, JSON.stringify(h)); } catch (_) { /* private mode: this game only */ }
    }
    return h;
  },
  /** The finished review goes into the history once (also when it ran in the background). */
  _rvLogGame(pid) {
    const rv = this._rvOf(pid);
    if (!rv || !this.winner || !this.players[pid]?.isHuman || !this._rvReviewComplete(pid)) return this._rvHistory(); // (a bot's review never goes into your record)
    const sum = summarize((this._dpRvOr?.(pid) || rv).results); // w75 the Accuracy the review shows (at the chosen depth), as the games list
    const w = this.hotseat ? this.players[pid]?.name : undefined; // pass & play: one entry per person
    return this._rvHistory(sum.acc != null ? { id: w ? `${this._rv.id}:${pid}` : this._rv.id, ...(w ? { w } : {}), acc: sum.acc, n: sum.n, at: Date.now(), eng: REVIEW_ENGINE, midCheck: !!rv.midCheck, k: ACC.id, eid: rv.engId || null } : null);
  },
  /** The comparison with the bots: only over 5+ games (one game spreads about ±8, the bands only 4). */
  _rvCompare(hist) {
    // accuracies of one engine only, and only games nobody checked during play (v1.04: a check mid-game helps)
    // v1.41 only reviews of today's engine (its id includes the look-ahead): an older one counts again once it is reviewed again
    // v1.42 within one review model: the one of the review on screen (else the chosen one), named in the line
    const model = modelOfId(this._rvOf?.(this._rvPid)?.engId) || reviewModel(), mlab = REVIEW_MODELS[model].label;
    const mine = hist.filter((x) => (!this.hotseat ? !x.w : x.w === this.players[this._rvPid]?.name) && !x.midCheck), eid = currentEngineId(model);
    const last = mine.filter((x) => (x.eng || "m100") === REVIEW_ENGINE && (x.k ?? "k0.08v1") === ACC.id && x.eid === eid).slice(-10).map((x) => x.acc);
    const older = mine.filter((x) => x.eid !== eid).length, olderTxt = older ? ` ${older} ${older === 1 ? "review" : "reviews"} of another engine or model not counted · Review again.` : "";
    if (!BANDS.length) return { n: last.length, text: "" };
    if (last.length < 5) return { n: last.length, text: `Your average vs the bots appears after 5 reviewed games (${last.length} so far), ${mlab} model.${olderTxt}` };
    const m = last.reduce((a, b) => a + b, 0) / last.length;
    const sd = Math.sqrt(last.reduce((a, b) => a + (b - m) ** 2, 0) / (last.length - 1));
    const se = sd / Math.sqrt(last.length);
    // "around X" only when the average overlaps one level's band alone; two or more: "between A and B" (bands are ± one SE)
    const sorted = BANDS.slice().sort((x, y) => x[1] - y[1]);
    const hit = sorted.filter(([, v, bs = 3]) => m + se >= v - bs && m - se <= v + bs);
    const where = hit.length === 1 ? `around ${hit[0][0]}` : hit.length > 1 ? `between ${hit[0][0]} and ${hit[hit.length - 1][0]}`
      : m < sorted[0][1] ? `below the bots’ range` : m > sorted[sorted.length - 1][1] ? `above the ${sorted[sorted.length - 1][0]} bot` : `between ${sorted.filter((b) => b[1] < m).pop()[0]} and ${sorted.find((b) => b[1] > m)[0]}`;
    return { n: last.length, m, se, text: `Your last ${last.length} games (${mlab} model): ${Math.round(m)} ± ${Math.max(1, Math.round(se))}, ${where}.${olderTxt}` };
  },
  /** v1.04 the accuracy strip at the top: the number, a 70–100 bar with the bots' narrow band (a score
   *  outside is pinned to the end and says so), your 5+ game average on it, and "one game is a rough
   *  measure" once, small. */
  _rvStrip(acc, cmp, mid, prov = false, n = null) {
    // no firm number while the check still runs (or mid-game) and fewer than 5 choices were checked
    const few = (mid || prov) && (acc == null ? prov || mid : n != null && n < 5);
    const shown = few ? null : acc, fewTxt = acc == null && !mid && prov ? "checking…" : "too few moves to score yet";
    const lo = 50, hi = 100, pc = (v) => Math.max(0, Math.min(100, (100 * (v - lo)) / (hi - lo)));
    // the bands are measured with the full engine: a provisional (quick) accuracy has none
    const bv = BANDS.map((b) => b[1]), B = BANDS.length && !(prov && !mid) ? [["", Math.min(...bv)], ["", Math.max(...bv)]] : null;
    const out = shown != null && (shown < lo || shown > hi); acc = shown;
    const when = mid ? "so far" : prov ? "" : "this game";
    const bar = `<div class="rv-abar" aria-hidden="true">${B ? `<i class="b" style="left:${pc(B[0][1])}%;width:${pc(B[1][1]) - pc(B[0][1])}%"></i>` : ""}${cmp?.m != null ? `<i class="avg" style="left:${pc(cmp.m - cmp.se)}%;width:${Math.max(1, pc(cmp.m + cmp.se) - pc(cmp.m - cmp.se))}%"></i><i class="avgd" style="left:${pc(cmp.m)}%"></i>` : ""}${acc != null ? `<i class="me" style="left:${pc(acc)}%"></i>` : ""}</div>`;
    return `<div class="rv-astrip${prov ? " prov" : ""}" role="group" aria-label="Accuracy ${acc ?? (few ? fewTxt : "not available")} ${when || "provisional"}${B ? `, bots usually score ${Math.round(B[0][1])} to ${Math.round(B[1][1])}` : ""}">
      <b class="n">${acc ?? "–"}</b><div class="l"><span><b>accuracy</b> ${when}${prov && !mid ? `<em class="pv">provisional</em>` : ""}</span>${B ? `<span>bots usually score <span class="nw">${Math.round(B[0][1])}–${Math.round(B[1][1])}</span></span>` : ""}${few ? `<span class="pv">${fewTxt}</span>` : ""}</div>
      <div class="rv-arow"><small>${lo}</small>${bar}<small>${hi}</small>${out ? `<span class="o ${acc < lo ? "lo" : "hi"}">${acc < lo ? `&lt;${lo}` : `&gt;${hi}`}: ${acc}</span>` : ""}</div></div>`;
  },

  /** The running (or stopped) check as a card above the review: what is done, the time left from the pace so far, Stop. */
  _rvProgHtml(pid) {
    const R = this._rv, run = R.run, rv = R.revs[pid], mid = !!this._rvMid;
    if (run && run.pid === pid && run.round) {
      const r = run.round, n = Math.max(1, r.n), j = Math.min(r.j, n);
      const per = run.times.length >= 2 ? run.times.reduce((a, b) => a + b, 0) / run.times.length : (etaUnit(kindOf(r.eng, !this.players[pid]?.isHuman)) / Math.max(1, run.lanes || 1)) * 1000; // w47 src/review/eta.js
      const left = Math.round((per * (r.n - j)) / 1000);
      const t = left < 10 ? `${Math.max(1, left)} s` : etaText(left).replace(/^about /, "");
      const title = mid ? "Checking your moves" : r.eng === "m100" ? "Quick look" : "Deepening";
      return `<section class="rv-card rv-prog" role="status"><div class="pr"><b>${title}</b><small>${run.paused ? "paused" : `${j} of ${r.n}${j < r.n && (run.times.length >= 2 || j === 0) ? ` · ~${t}` : ""}`}</small><button type="button" class="rv-btn" data-rvstop>Stop</button></div>
        <div class="rv-pbar"><i style="width:${Math.round((100 * j) / n)}%"></i></div></section>`;
    }
    if (run && run.pid !== pid && !this._rvReviewComplete(pid) && (this.hotseat || !this.players[pid]?.isHuman)) {
      return `<section class="rv-card rv-prog" role="status"><div class="pr"><b>Waiting</b><small>${esc(this.players[run.pid]?.name || "the other check")} is being checked first</small></div></section>`;
    }
    if (rv?.pid === pid && rv.stopped && !this._rvReviewComplete(pid)) {
      const todo = this._rvTodo(pid), left = todo.filter(([, i]) => { const x = rv.results.find((y) => y.i === i); return !x || this._rvNeedsFull(x); }).length;
      return `<section class="rv-card rv-prog" role="status"><div class="pr"><b>${this._rv.down ? "The check didn’t load" : "Stopped"}</b><small>${todo.length - left} of ${todo.length}</small><button type="button" class="rv-btn pri" data-rvgo>Continue</button></div></section>`;
    }
    return "";
  },
  /** Redraw while a check runs (at most about once a second). */
  _rvLive(force = false) {
    const el = this._rvEl;
    if (!el) return;
    // v1.29 someone else is being checked (the others after your review): only the table follows, the screen you read stays still
    const run = this._rv?.run;
    if (!force && run && run.pid !== this._rvPid && this._rvOf(this._rvPid)?.results?.length) { if (this._rvStep == null) { if (el.querySelector("[data-rvsbs-card]")) this._rvPatchSbs(el); else this._rvPatchTable(el.querySelector(".rv-scroll [data-rvtable]"), this._rvPid, this._rvPid); } return; }
    const t = Date.now();
    if (!force && this._rvLastDraw && t - this._rvLastDraw < 1000) { if (!this._rvDrawT) this._rvDrawT = setTimeout(() => { this._rvDrawT = 0; this._rvLive(true); }, 1000); return; }
    clearTimeout(this._rvDrawT); this._rvDrawT = 0;
    this._rvLastDraw = t;
    this._rvLiveFlag = true;
    try { this._rvDrawReview(); } finally { this._rvLiveFlag = false; }
  },

  // ── the screen ──
  /** Step mode from a review screen: remember which player and tab it came from, so Back returns exactly there. */
  _rvEnterStep(i) { if (this._rvStep == null && !this._rvMid) this._rvStepFrom = { pid: this._rvPid, tab: this._rvTab }; this._rvDrawReview(i); },
  /** Back from step mode: one level up, to where you came from (a review tab or a player's page, or the end screen when you came from there). */
  _rvStepBack() {
    this._rvStep = null; this._rvPbp = null;
    const f = this._rvStepFrom;
    if (this._rvMid) { this._rvDrawReview(); return; }
    if (f) { this._rvStepFrom = null; if (f.pid !== this._rvPid) this._rvOpenReview(f.pid, { tab: f.tab }); else { this._rvTab = f.tab; this._rvDrawReview(); } return; }
    if (this._rvOrigin === "end") { this._rvCloseReview(true); return; }
    this._rvDrawReview();
  },
  /** w45 opening a review never leaves a blank screen: an error between hiding the results and the first draw shows the error card (Back). */
  _rvOpenReview(pid, opts = {}) {
    try { return this._rvOpenReviewRaw(pid, opts); } catch (e) {
      errLog(e, "review open");
      try { if (this._rvEl) this._rvDrawFail(e); else if (this._stOverlay?.hidden) this._stOverlay.hidden = false; } catch (e2) { errLog(e2, "review open fallback"); this._rvBlankGuard(); }
      return undefined;
    }
  },
  _rvOpenReviewRaw(pid, { mid = false, at = null, near = null, tab = null } = {}) {
    if (!this._aiKeep) this._aiBack = null; // (v1.73 only a link from the AI tab makes Back return there)
    if (!this._rvReviewable()) return;
    if (!this._rvGateOk(pid)) { this._hsGate?.(pid, "Your game review", () => this._rvOpenReview(pid, { mid, at, near })); return; } // pass & play: hand the phone over first
    const inReview = !!this._rvEl; // v1.52 opened from inside the review (a column, Whose moves): the way back stays where you came from
    if (!inReview) { this._rvOrigin = mid ? "game" : "end"; this._rvStepFrom = null; }
    this._rvMid = mid;
    this._rvTab = tab || "game"; this._rvKm = null; this._rvWc = null; this._rvWhyP = null; if (this._lkUi) this._lkUi.pid = null; // v1.49 a review opened anew starts on its Overview (or the tab asked for)
    this._rvPbp = null; // v1.36 a review opened anew starts at the decision, never inside an old play-by-play
    if (mid) this._st = this._stCompute(); // the stats so far (luck, the board for Show)
    this._rvCloseReview();
    const host = this._stHost();
    const el = document.createElement("div");
    el.className = "rv tm";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Game review");
    host.appendChild(el);
    this._rvEl = el;
    this._rvPid = pid;
    if (this._stOverlay) this._stOverlay.hidden = true;
    this._rvStep = null;
    const live = () => { if (this._rvEl === el) this._rvLive(); };
    this._rvListener = live;
    // v1.29 straight to a move (the table's biggest mistake), or the same moment for another player (step mode's Whose moves)
    const step = at != null ? at : near != null ? this._rvNearI(pid, near) : null;
    if (step != null) this._rvQ = "all";
    if (this._rvReviewComplete(pid)) { this._rvDrawReview(step); if (!mid) setTimeout(() => this._rvQueueNext?.(), 0); return; } // (your review done: the others follow)
    this._rvDrawReview(step);
    this._rvReviewRun(pid, live, { mid }).then((rv) => { if (this._rvEl !== el) return; this._rvLive(true); if (rv?.done) this._rvRender(); });
  },
  _rvCloseReview(back = false) {
    // a check during the game stops here (what is checked is kept); after the game it goes on in the background
    if (this._rvMid && this._rv?.run) this._rvStop();
    clearTimeout(this._rvDrawT); this._rvDrawT = 0;
    this._rvListener = null;
    this._rvCloseBoard?.();
    this._rvWinOff2?.(); this._rvWinOff2 = null;
    this._rvStep = null; this._rvAB = null; this._rvQ = null;
    this._rvEl?.remove();
    this._rvEl = null;
    if (back && this._stOverlay) { this._stOverlay.hidden = false; this._rvRender(); }
  },
  /** v2.0.43 Back from the review goes to where it was opened from, never to a separate Past game screen: a past game to the Past games list (or Home when it was opened
   *  from elsewhere, e.g. a link with no list behind it), the game just played to its end screen, a check during the game to the game. */
  _rvBack() {
    if (!this._rvMid && this._histView) { const from = this._histView.from ?? history.state?.rvFrom ?? "home"; this.histExit?.({ list: from === "list" }); return; }
    this._rvCloseReview(true);
  },
  _rvBindTop(el) {
    el.querySelector("[data-rvclose]")?.addEventListener("click", () => this._rvBack());
    el.querySelector("[data-rvback-game]")?.addEventListener("click", () => this._rvCloseReview(true));
    el.querySelector("[data-rvinfo]")?.addEventListener("click", () => { this._rvInfoOpen = true; this._rvShowInfo(); });
    el.querySelectorAll("[data-rvfor]").forEach((b) => b.addEventListener("click", () => { const pid = +b.dataset.rvfor; if (pid !== this._rvPid) this._rvOpenReview(pid); }));
    if (this._rvInfoOpen) this._rvShowInfo();
    this._rvBindProg(el);
  },
  _rvBindProg(el) {
    el.querySelector("[data-rvstop]")?.addEventListener("click", () => { this._rvStop(); this._rvLive(true); });
    el.querySelector("[data-rvgo]")?.addEventListener("click", () => { const pid = this._rvPid, live = this._rvListener; this._rvReviewRun(pid, live, { mid: this._rvMid }).then((rv) => { if (this._rvEl !== el) return; this._rvLive(true); if (rv?.done) this._rvRender(); }); this._rvLive(true); });
  },
  /** All the caveats live here, behind the (i) in the header. */
  _rvShowInfo() {
    const el = this._rvEl;
    if (!el) return;
    el.querySelector(".rv-info")?.remove();
    const lim = (L) => `${L.map(([m, c], k) => `${CLS[c][0]} ${k ? (Number.isFinite(m) ? `${L[k - 1][0]}–${m - 1}` : `${L[k - 1][0]}+`) : `under ${m}`}`).join(", ")} %`, ds0 = Math.round(100 / (this.players.length || 4));
    const bands = BANDS.length ? ` (${BANDS.map(([n, v]) => `${n} ${Math.round(v)}`).join(", ")}, each ± ${BANDS[0][2] ?? 3})` : "";
    const d = document.createElement("div");
    d.className = "rv-info";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-label", "About this review");
    d.innerHTML = `<div class="rv-card"><div class="rv-ih"><b>About this review</b><button type="button" class="rv-btn" data-rvinfo-x aria-label="Close">${oicon("close")}</button></div>
      <p><b>Win chance</b>: your chance to win, in %. It comes from ${MC}: the position is played on for 20 turns, 100 times for every move (Standard model).</p>
      <p><b>A and B</b>: A is the best move, B is what you played. A − B is what that move cost. Classes: <b>Good</b> under ${LIMITS[1][0]} %, or any gap inside the move's own margin (<b>★</b> = clearly the best: every other option at least ${Math.round(STAR_MIN * 100)} % and ${STAR_Z} times its margin behind); <b>Mistake</b> a clear gap of ${LIMITS[1][0]} % or more; <b>Blunder</b> a clear gap of ${LIMITS[3][0]} % or more; <b>Weaker</b> a weaker set-up spot or a move outside the analysis. Set-up spots use wider limits (Good under ${SETUP_LIMITS[1][0]} %).</p>
      <p><b>How sure</b>: every gap comes with its own margin (the noise of the futures is about 2 to 3 points). Only a <b>clear</b> gap (at least twice the margin) is called a mistake or blunder. A smaller one counts as <b>Good</b> (probably slightly better, or about equal; not a mistake). Where a gap sits near the limit of its class, the check plays more futures (up to 300) on the two moves that matter; "Check with more futures" plays 800.</p>
      <p><b>Play</b>: shows every move since your last decision: rolls, builds, trades, the robber. Win chances exist at your decisions only.</p>
      <p><b>Plan</b>: the likely reason A is better, read from the position. No clear reason, no Plan.</p>
      <p><b>Missed chance</b>: you ended the turn or traded while a build was worth 3+ %. <b>Great</b>: the best move, the next one ${GREAT}+ % behind. <b>No real choice</b>: every option within 2 %.</p>
      <p><b>Dice luck</b>: the cards your tiles paid, against the cards they were expected to pay: every roll, with the board as it stood then (cities count double, the robber where it sat). "Top 12%" means 12 in 100 games pay that much or more. Rolls are independent, so this is sound (tested against simulated dice). Balanced and deck dice even rolls out: no percentile. Year of Plenty, Monopoly and steals do not count. It says how good the rolls were, not how much win chance they cost.</p>
      <p><b>Luck</b> (in win chance): every roll, steal and card draw is replayed with every outcome it could have had. A player's luck is what their own cards, steals and draws did to their win chance, against what was to be expected. Tap Luck details for every event; its (i) buttons say more.</p>
      <p><b>Your moves</b> adds up what your moves cost in win chance. Win chance bookkeeping: ${this._rvT ? `${this._rvT.from}% at the start, ${this._rvT.to}% after your last move: Your moves ${sgn(this._rvT.moves)}%, dice and the others ${sgn(this._rvT.luck)}%. Your moves never count more than your best win chance.` : "your win chance at the start plus Your moves plus what dice and the others did equals your win chance after your last move."}</p>
      <p><b>Accuracy</b> runs 0–100; 100 is always the best move. It averages your real choices, so a few slips in a long game still score high. Big mistakes weigh more. One game spreads about ± 8. The line under it gives the plain number: % given away per choice.</p>
      <p><b>The bots</b>: scored on their own moves with this same check${bands}. Compare over 5+ games.</p>
      <p><b>The others at the table</b>: after your review each bot is checked too, one at a time, in the background (Stop holds it; it goes on when you come back). First the quick look, then the deep check of the moves the quick look found to be a real choice (the others have no accuracy anyway). Measured on 16 bots against checking every move deeply: ${OTHERS_NOTE}. A bot's accuracy appears when its check is done; dice luck is there at once.</p>
      <p><b>A check during the game</b> keeps its moves for the review at the end, but that game stays out of your average. The board is shown after the game.</p>
      <p><b>Provisional</b> is the quick look (about ${etaPerText(etaPer("q", GM_WORKERS()))} a move). The deep check (about ${etaPerText(etaPer(reviewModel() === "deep" ? "deep" : "full", GM_WORKERS()))} a move) follows, biggest differences first, and the numbers shift as it goes.</p>${this.isRush?.() ? `
      <p><b>Approximate in Rush</b>: Rush has no turns, so each move you made is checked as if it were your turn in a Classic game: the same position, then the table plays on turn by turn with one dice roll per turn. A roll in the list is the roll interval you moved in. “Wait” means building nothing right then. Not modelled: the clock, several players moving within one interval, and a spot lost to a faster bot. In a test of 17 positions the Rush-shaped and the turn-by-turn futures ranked the moves no differently than two runs of the same method do, but treat the numbers as a guide, not a verdict. Turn starts and End turn do not exist here, so they are not checked.</p>` : ""}${this.players.length >= 5 ? `
      <p><b>5–6 players</b>: moves in the build window between turns are not checked (it is nobody's turn there). The check looks 20 turns ahead, which is ${(20 / this.players.length).toFixed(1)} rounds at this table (3.5 with four players); with more players the check takes longer (the budget is the same).</p>` : ""}</div>`;
    const close = () => { this._rvInfoOpen = false; d.remove(); };
    d.addEventListener("click", (e) => { if (e.target === d) close(); });
    d.querySelector("[data-rvinfo-x]").addEventListener("click", close);
    el.appendChild(d);
  },
  _rvBar(sub, tab = "") {
    return `<div class="rv-bar"><button type="button" class="rv-btn" data-rvclose aria-label="${this._rvMid ? "Back to the game" : "Back to results"}">${IC.back}</button><div><h3${tab ? ' class="ht"' : ""}>Game review${tab ? ` · ${tab}` : this._rvPid != null && !this._rvIsYou(this._rvPid) ? ` · <span class="pc-${this._rvPid} rv-who">${esc(this.players[this._rvPid].name)}</span>` : ""}</h3><small>${tab && this._rvPid != null && !this._rvIsYou(this._rvPid) ? `${esc(this.players[this._rvPid].name)}’s review · ` : ""}${sub}</small></div><button type="button" class="rv-btn rv-i" data-rvinfo aria-label="About this review"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.01" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>${this._rvForSeg()}`;
  },

  /** Pass & play: "Review for [Rosa] [You]": one person's moves at a time, with where each check stands. */
  _rvStatusWord(pid) {
    const R = this._rv, run = R.run, rv = R.revs[pid];
    if (this._rvReviewComplete(pid)) { const a = summarize(rv.results).acc; return a != null ? `accuracy ${a}` : "checked"; }
    if (run?.pid === pid && run.round) return run.paused ? "paused" : `checking ${run.round.j} of ${run.round.n}`;
    if (rv?.stopped) return "stopped";
    if (run || R.queue?.includes(pid)) return "queued";
    return this._rvTodo(pid).length ? "tap to start" : "no moves";
  },
  _rvForSeg(sel = this._rvPid) {
    if (!this.hotseat || this._rvMid) return "";
    const hs = this.players.filter((p) => p.isHuman && this._rvTodo(p.id).length);
    if (hs.length < 2) return "";
    return `<div class="rv-for" role="radiogroup" aria-label="Review for"><span class="rv-for-l">Review for</span><div class="rv-seg">${hs.map((p) => `<button type="button" role="radio" aria-checked="${p.id === sel}" class="pc-${p.id}${p.id === sel ? " on" : ""}" data-rvfor="${p.id}">${this._av(p, "rv-for-av")}<span><b>${esc(p.name)}</b><small>${this._rvStatusWord(p.id)}</small></span></button>`).join("")}</div></div>`;
  },
  /** Who gets a review without asking: the person holding the phone. Anyone else's goes through a hand-over cover. */
  _rvGateOk(pid) { return !this.hotseat || pid === this.viewerId || !this.players[pid]?.isHuman; }, // (a bot's moves need no hand-over)

  /** After a game: the people whose checks start by themselves, in seat order (one person: just them). */
  _rvAutoQueue() {
    let on = true;
    try { on = localStorage.getItem("colonist_review_auto") !== "off"; } catch (_) { on = true; }
    if (!on || !this.winner || !reviewAvailable() || !this._rvReviewable() || this._replay) return [];
    if (!this.hotseat) { const p = this._rvSoloPid(); return p == null ? [] : [p]; }
    return this.players.filter((p) => p.isHuman && this._rvTodo(p.id).length).map((p) => p.id);
  },
  // ── v1.05 the review: overview + step mode (board first) ──
  /** The decisions with a win chance, in play order, in whole percent (src/review/score.js): class, gap, A and B, and the luck term between two of them. */
  _rvDecisions(res) { res.forEach((r) => { try { if (r.why) niceWhy(r.why); else if (r.x?.why) niceWhy(r.x.why); } catch (_) { /* text only */ } }); return decide(res, this.players.length, this._rvPid); },
  _rvTotals(ds) { return totals(ds); },
  _rvWhen(d) { return d.k === "setup" ? "Setup" : `${this._rvTW()} ${d.t}`; },
  _rvLine(d) {
    const x = d.x, who = this._rvNm(this._rvPid), lc = (t) => t.charAt(0).toLowerCase() + t.slice(1), gain = `${d.gp}%`; // w67 one sign everywhere: the header says "B costs 5%", the line "was worth 5% more"
    if (d.cls === "triv") return "No real choice: every option was about as good.";
    if (d.cls === "missed") return `${who} ${x.k === "end" ? "ended the turn" : "traded"}; ${esc(lc(x.best.label))} was worth ${gain} more.`;
    if (d.cls === "best") return `${esc(x.label)}: the best move.`;
    if (d.cls === "great") return `${esc(x.label)}: far ahead of the rest.`;
    if (d.cls === "good") return d.gp >= 1 ? `${esc(x.label)} kept ${d.B}%; ${esc(lc(tradeShow(x.best.label)))} kept ${d.A}%.` : `${esc(x.label)}: a good move.`;
    const pm = d.se != null ? ` ±${Math.max(1, Math.round(d.se * 100))}%` : "";
    if (d.cls === "close") return `${who} played ${esc(lc(x.label))}; ${esc(lc(x.best.label))} looks about equal (${gain}${pm}): a close call.`;
    if (d.cls === "lean") return `${who} played ${esc(lc(x.label))}; ${esc(lc(x.best.label))} is probably slightly better (${gain}${pm}).`;
    return `${who} played ${esc(lc(x.label))}; ${esc(lc(x.best.label))} was worth ${gain} more.`;
  },
  /** One short line for the key moments: "Ended turn · road 2·11·10". */
  _rvTerse(d) {
    const tail = (l) => String(l).replace(/ \+\d+ roads?/, "");
    const t = (l) => {
      l = String(l || "");
      if (/^Trade .*, then /.test(l)) { const n = (l.match(/Trade /g) || []).length; return `${n > 1 ? `${n}× ` : ""}trade → ${t(tail(l.replace(/^.*, then /, "")))}`; }
      return tail(l).replace(/^Road toward /, "road ").replace(/^City on /, "city ").replace(/^Settlement on /, "settlement ").replace(/^Robber on /, "robber ").replace(/^Bank trade /, "trade ").replace(/ \(.*\)$/, "").replace(/^Settlement /, "settlement ");
    };
    const w = d.cls === "missed" ? (d.k === "end" ? "Ended turn" : "Traded") : t(d.x.label), up = (q) => q.charAt(0).toUpperCase() + q.slice(1);
    return d.x.best && !d.same ? `${up(w)} → ${t(d.x.best.label)}` : up(w);
  },
  /** Why the chance term moved between two decisions: the rolls that paid you, the robber, a steal. From the game's log. */
  _rvCause(ds, k) {
    const st = this._st, me = this._rvPid, d = ds[k], p = ds[k - 1];
    if (!st || !p || !d) return "Dice and the table";
    let cards = 0, best = null, robbed = 0, shift = false, paid = 0;
    for (let s = (p.x.s ?? 0) + 1; s <= (d.x.s ?? 0) && s <= st.N; s++) {
      let c = 0;
      (st.stepEvents[s] || []).forEach((e) => { if (e[1] === "P" && e[2] === me) c += e[5] || 1; else if (e[1] === "t" && e[3] === me) robbed += 1; });
      cards += c; if (c) paid++;
      const step = st.steps[s - 1];
      if (step && c && (!best || c > best.c)) best = { c, roll: step[2] + step[3] };
      if (step && step[2] + step[3] === 7) shift = true;
    }
    if ((p.x.s ?? 0) === (d.x.s ?? 0)) return "Same turn · re-estimate, no dice"; // proef: nothing rolled and nobody else moved in between
    if (d.chance >= 0) return best ? `${best.roll} rolled · +${best.c} ${best.c === 1 ? "card" : "cards"}` : "The others' moves";
    if (robbed) return `Robbed · ${robbed} stolen`;
    return cards ? `Others pulled ahead · +${cards} for ${this._rvIsYou(me) ? "you" : "them"}${paid > 1 ? ` over ${paid} rolls` : ""}` : shift ? "A 7 and no cards" : "No cards from your numbers";
  },
  /** The seat that rolled the best-paying dice in the stretch before ds[k] (null when unknown). */
  _rvRollActor(ds, k) {
    const st = this._st, d = ds[k], p = ds[k - 1], me = this._rvPid; if (!st || !p || !d) return null;
    let best = null;
    for (let s = (p.x.s ?? 0) + 1; s <= (d.x.s ?? 0) && s <= st.N; s++) {
      let c = 0; (st.stepEvents[s] || []).forEach((e) => { if (e[1] === "P" && e[2] === me) c += e[5] || 1; });
      const step = st.steps[s - 1]; if (step && c && (!best || c > best.c)) best = { c, a: step[1] };
    }
    return best && best.a >= 0 ? best.a : null;
  },
  _rvKind(d) { return { setup: "Setup", build: "Build", bank: "Bank", buy: "Dev card", play: "Dev card", robber: "Robber", end: "Turn end" }[d.k] || ""; },
  _rvShort(d) { const l = d.x.label || ""; return d.k === "end" ? "End turn" : l.replace(/ toward .*/, "").replace(/ on .*/, "").replace(/^Bank trade.*/, "Bank trade"); },
  /** Win-chance chart: a thin line per player, yours thick; below it bars for the chance term (grey) and your moves (red). */
  _rvChart(ds, { w = 318, h = 150, cur = -1, axis = true, bars = true } = {}) {
    const n = ds.length, me = this._rvPid, X0 = axis ? 30 : 6, X1 = w - 6, bh = bars ? Math.round(h * 0.27) : 0, top = 6, bot = h - bh - (axis ? 14 : 4);
    const X = (k) => X0 + (k / Math.max(1, n - 1)) * (X1 - X0), Y = (p) => top + (1 - p) * (bot - top);
    const line = (f) => ds.map((d, k) => `${k ? "L" : "M"}${X(k).toFixed(1)},${Y(f(d)).toFixed(1)}`).join("");
    const others = this.players.filter((p) => p.id !== me).map((p) => `<g class="pc-${p.id}"><path d="${line((d) => d.seats[p.id])}" class="g-oth"/></g>`).join("");
    const mid = h - bh / 2 - (axis ? 12 : 2), sc = (bh / 2) / 0.2, bw = Math.max(3, Math.min(9, (X1 - X0) / n - 2));
    const bar = (v, cls, dx, x) => `<rect x="${(x + dx).toFixed(1)}" y="${(v > 0 ? mid - Math.min(bh / 2, v * sc) : mid).toFixed(1)}" width="${(bw / 2).toFixed(1)}" height="${Math.max(1, Math.min(bh / 2, Math.abs(v) * sc)).toFixed(1)}" rx="1" class="${cls}"/>`;
    const barSvg = bars ? `<line x1="${X0}" x2="${X1}" y1="${mid}" y2="${mid}" class="g-grid"/>${ds.map((d, k) => bar(d.chance, "b-luck", -bw / 2, X(k)) + bar(-d.gap, "b-skill", 0, X(k))).join("")}` : "";
    const grid = axis ? [0, 0.5, 1].map((p) => `<line x1="${X0}" x2="${X1}" y1="${Y(p)}" y2="${Y(p)}" class="g-grid"/><text x="${X0 - 4}" y="${Y(p) + 4}" text-anchor="end" class="g-ax">${p * 100}%</text>`).join("") : `<line x1="${X0}" x2="${X1}" y1="${Y(0.5)}" y2="${Y(0.5)}" class="g-grid"/>`;
    const dots = ds.map((d, k) => `<circle cx="${X(k).toFixed(1)}" cy="${Y(d.win).toFixed(1)}" r="${["best", "great", "good", "triv"].includes(d.cls) ? 2.4 : 4}" class="gd c-${d.cls}"/>`).join("");
    const curL = cur >= 0 && ds[cur] ? `<line x1="${X(cur)}" x2="${X(cur)}" y1="${top - 2}" y2="${h - (axis ? 12 : 2)}" class="g-sel"/><circle cx="${X(cur)}" cy="${Y(ds[cur].win)}" r="6" class="g-cur"/>` : "";
    const hit = ds.map((d, k) => `<rect data-rvj="${d.i}" x="${(X(k) - (X1 - X0) / Math.max(1, n) / 2).toFixed(1)}" y="0" width="${((X1 - X0) / Math.max(1, n)).toFixed(1)}" height="${h}" fill="transparent"/>`).join("");
    const lab = (d) => (d.k === "setup" ? "setup" : `${this._rvTW().toLowerCase()} ${d.t}`);
    return `<svg class="rs-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Win chance of every player after each of your decisions; bars: dice and others, and your moves">${grid}${others}<g class="pc-${me} g-me"><path d="${line((d) => d.win)} L${X(n - 1)},${Y(0)} L${X(0)},${Y(0)}Z" class="g-area"/><path d="${line((d) => d.win)}" class="g-halo"/><path d="${line((d) => d.win)}" class="g-line"/></g>${barSvg}${dots}${curL}${hit}${axis ? `<text x="${X0}" y="${h - 1}" class="g-ax">${lab(ds[0])}</text><text x="${X1}" y="${h - 1}" text-anchor="end" class="g-ax">${lab(ds[n - 1])}</text>` : ""}</svg>`;
  },
  /** The stacked bar: one segment per player in their colour (sum 100 %), yours at the bottom, outlined, with your % beside it. */
  _rvStack(seats) {
    const me = this._rvPid, order = [me, ...this.players.map((p) => p.id).filter((q) => q !== me)];
    const sum = seats.reduce((a, b) => a + b, 0) || 1;
    return `<div class="rs-stack" role="img" aria-label="Win chance: ${this.players.map((p) => `${p.id === me ? "you" : esc(p.name)} ${Math.round((seats[p.id] / sum) * 100)}%`).join(", ")}">${order.slice().reverse().map((q) => `<i class="pc-${q}${q === me ? " me" : ""}" data-pid="${q}" data-pct="${Math.round((seats[q] / sum) * 100)}" style="flex:${(seats[q] / sum).toFixed(4)} 1 0">${seats[q] / sum >= 0.06 ? `<b>${Math.round((seats[q] / sum) * 100)}</b>` : ""}</i>`).join("")}</div>`;
  },
  /** v2.0.36 the review frame never blanks the app (live v2.0.35: a render error left an empty overlay over a hidden end screen: only the sea).
   *  A failed draw shows a small card with Back (to the results) and, when it was a tab, the tabs and Overview, so the person can go on. */
  _rvDrawReview(selI = null) {
    // v2.0.40 View board (src/post-hist.js) lies inside the review frame: a redraw under it (the luck / W run's tick, a refine, a recap) replaced the
    // frame's content and took the board away within a second (longer W runs since v2.0.40). Under an open board the draw waits; it runs when the board closes.
    const bd = this._pxBoardEl;
    if ((bd && this._rvEl && bd.parentNode === this._rvEl) || this._scScrub) { this._rvDrawHeld = { selI: selI ?? this._rvDrawHeld?.selI ?? null }; return; } // (w48 also while a finger scrubs the Start chart: the draw runs when it lifts)
    this._rvDrawHeld = null;
    this._histAccSync?.(); // w75 an older entry (or a depth result from a run in the background) takes the review's Accuracy when the review opens
    try { return this._rvDrawReviewRaw(selI); } catch (e) {
      errLog(e, "review draw");
      try { this._rvDrawFail(e); } catch (e2) { errLog(e2, "review fallback"); this._rvBlankGuard(); }
    }
  },
  _rvDrawFail(e) {
    const el = this._rvEl; if (!el) return;
    const tab = this._rvStep == null && !this._rvMid ? this._rvTab : null;
    this._rvStep = null; this._rvAB = null;
    let bar = "", tabs = "";
    try { bar = this._rvBar(this._rvMid ? "" : "Something went wrong"); } catch (_) { bar = ""; }
    try { tabs = tab ? this._rvTabsBar(tab) : ""; } catch (_) { tabs = ""; }
    el.className = "rv rs tm px rv-fail";
    el.innerHTML = `${bar}${tabs}<div class="rv-scroll"><section class="rv-card rv-err" role="alert"><b>This part of the review could not be shown.</b><p>Your game and its review are saved. Try another tab, or go back.</p><small class="rv-errtx" data-i18n-skip>${esc(errText(e, tab ? `tab ${tab}` : "review"))}</small><div class="ra-go">${tab && tab !== "overview" ? `<button type="button" class="rv-btn" data-rvt="overview">Overview</button>` : ""}<button type="button" class="rv-btn pri" data-rvfailback>Back</button></div></section></div>`;
    try { this._rvBindTop(el); } catch (_) { /* the Back below still works */ }
    el.querySelectorAll("[data-rvfailback]").forEach((b) => b.addEventListener("click", () => this._rvFailBack()));
    el.querySelectorAll("[data-rvt]").forEach((b) => b.addEventListener("click", () => { this._rvTab = b.dataset.rvt; this._rvDrawReview(); }));
    if (!bar) this._rvBlankGuard();
  },
  /** Back from a failed draw: close the review and show the results (or the home screen when even that fails). */
  _rvFailBack() {
    try { this._rvCloseReview(true); } catch (e) { console.error("review close", e); try { this._rvEl?.remove(); this._rvEl = null; if (this._stOverlay) this._stOverlay.hidden = false; } catch (_) { /* last resort below */ } }
    if (this._stOverlay?.hidden && !this._rvEl) this._stOverlay.hidden = false;
  },
  /** Last resort: a fixed Back button so the screen is never empty. */
  _rvBlankGuard() {
    const el = this._rvEl; if (!el) return;
    if (!el.querySelector("[data-rvfailback]")) { const b = document.createElement("button"); b.type = "button"; b.className = "rv-btn pri rv-failbtn"; b.dataset.rvfailback = "1"; b.textContent = "Back"; b.addEventListener("click", () => this._rvFailBack()); el.appendChild(b); }
  },
  _rvDrawReviewRaw(selI = null) {
    const el = this._rvEl, R = this._rv, pid = this._rvPid, rv = this._dpRvOr?.(pid) || R.revs[pid]; // w67 the depth's view of the review (src/review-depth.js)
    if (!el) return;
    if (!rv || !rv.results.length) { // nothing checked yet: the progress card alone
      el.className = "rv rs tm";
      el.innerHTML = `${this._rvBar(`${this._rvWhose(pid)} moves${this._rvMid ? " so far" : ""}`)}
        <div class="rv-scroll">${this._rvProgHtml(pid) || `<section class="rv-card rv-prog" role="status"><b>Starting the check…</b></section>`}${this._rvTableHtml(pid)}</div>`;
      this._rvBindTable(el);
      this._rvBindTop(el);
      return;
    }
    const res = rv.results.filter((x) => !x.skip || x.skip === "trivial").sort((a, b) => a.i - b.i);
    const ds = this._rvDecisions(res);
    if (selI != null) { this._rvStep = selI; if (!this._tvKeep) this._tv = null; }
    if (this._rvStep != null && !ds.some((d) => d.i === this._rvStep)) this._rvStep = null;
    if (!ds.length) { this._rvStep = null; }
    if (this._rvStep != null) return this._rvStepDraw(ds);
    this._rvCloseBoard();
    this._rvOverview(ds, res, rv);
  },
  // (v2.0.43 the tab bar and the tabbed review are src/post-install.js _rvTabsBar / _rvOverview: the v1.49-1.98 versions with the AI tab were removed here)

  // ── v1.50 a player's page: why, points, accuracy with its band, key moments with a line each, the win chance line ──
  _rvTabPlayer(ds, rv, prov) {
    const pid = this._rvPid, p = this.players[pid], you = this._rvIsYou(pid), nm = esc(p.name), s = this._rvSeat(pid), lv = p.isHuman ? null : this._rvLevel(p);
    const w = this.winner, ranked = w ? [w, ...this.players.filter((q) => q !== w).sort((a, b) => b.victoryPoints - a.victoryPoints)] : [...this.players];
    const rank = ranked.indexOf(p) + 1, n = this.players.length, ordN = (k) => `${k}${["th", "st", "nd", "rd"][k % 100 > 10 && k % 100 < 14 ? 0 : Math.min(k % 10, 4) % 4] || "th"}`;
    const hist = !prov ? this._rvLogGame(pid) : this._rvHistory();
    const cmp = prov || lv ? { text: "" } : this._rvCompare(hist);
    const cmpText = lv ? (lv.band ? `${lv.label} bots usually score ${Math.round(lv.band[0])} ± ${Math.round(lv.band[1])} on their own moves${prov ? " (the deep check)" : ""}.` : "") : prov ? "" : cmp.text;
    const sum = summarize(rv.results), T = this._rvT || this._rvTotals(ds);
    const bar = `<div class="rv-bar pp-bar"><button type="button" class="rv-btn" data-rvt="game" data-rvpp="1" aria-label="Back to the game">${IC.back}</button>${this._av(p, "rt-av")}<div><h3>${you ? "You" : nm}</h3><small>${[lv?.label, w === p ? "winner" : `${ordN(rank)} of ${n}`, `${p.victoryPoints} points`].filter(Boolean).join(" · ")}</small></div><button type="button" class="rv-btn rv-i" data-rvinfo aria-label="About this review">${IC.info}</button></div>`;
    // why
    const W = this._rvWhyBars(pid), wd = s.worst;
    const head = !W ? "Why" : W.end === 1 ? "Why won" : rank === n ? "Why last" : "Why lost";
    const why = `<section class="rv-card rvx pp-why"><div class="rv-gt"><b>${head}</b>${W ? `<small>win chance ${Math.round(W.even * 100)}% → ${Math.round(W.end * 100)}%</small>` : ""}</div>${W ? `<p class="rsc-v">${this._rvWhyVerdict(pid, W, wd)}</p><p class="rsc-n">The four bars are on the Overview.</p>` : `<p class="rsc-n">${this._lkState().na ? "Not available for this game." : "The luck check has not finished, so the reasons are not there yet."}</p>`}</section>`;
    // points
    const st = this._st, src = st?.sources?.[pid];
    const parts = [["settlements", "Settlements", 1], ["cities", "Cities", 2], ["road", this.sea ? "Longest trade route" : "Longest road", 0], ["army", "Largest army", 0], ["cards", "Point cards", 0], ["islands", "Islands", 0]];
    const usedAll = st?.sources ? parts.filter(([k]) => st.sources.some((x) => x?.[k] > 0)) : [];
    const rows = src ? usedAll.map(([k, l, per]) => (src[k] > 0 ? `<div class="pp-pr"><i class="s${parts.findIndex(([q]) => q === k)}"></i><span>${l}${per ? ` × ${src[k] / per}` : ""}</span><b>${src[k]}</b></div>` : "")).join("") : "";
    const bar2 = src ? `<div class="rsc-src"><div class="trk" style="--w:100">${usedAll.map(([k]) => (src[k] > 0 ? `<i class="s${parts.findIndex(([q]) => q === k)}" style="flex:${src[k]} 1 0">${src[k]}</i>` : "")).join("")}</div></div>` : "";
    const pts = src ? `<section class="rv-card rsc pp-pts"><div class="rv-gt"><b>Points</b><small>${p.victoryPoints} points · ${this.winPoints || 10} to win</small></div>${bar2}<div class="pp-prs">${rows}</div></section>` : "";
    // accuracy
    const acc = `<section class="rv-card rs-sum">${this._rvStrip(sum.acc, cmp, false, prov)}${cmpText ? `<p class="rv-cmpline rvt-cmp">${esc(cmpText)}</p>` : ""}${sum.lost != null ? `<p class="rs-lost">${sum.n} ${sum.n === 1 ? "move" : "moves"} that mattered · about ${sum.lost}% win chance lost per move${T.capped ? ` · ${you ? "your" : "their"} moves are capped at the ${T.cap}% ${you ? "you" : "they"} could have had` : ""}</p>` : ""}</section>`;
    // key moments: each move with a line of why
    const ico = IC.next.replace("<svg", '<svg class="chev"'), sg = (v) => sgn(v * 100);
    const imp = this._rvImp(ds).slice(0, 5);
    const km = imp.map((d) => `<button type="button" class="rs-key rs-imp pp-km" data-rvj="${d.i}" data-rvq="imp">${badge(d.cls)}<span class="t">${this._rvWhen(d)}</span><span class="x">${esc(this._rvTerse(d))}<small class="w">${esc(d.x.why?.head || this._rvLine(d).replace(/<[^>]+>/g, ""))}</small>${this._rcSub(d)}</span><b class="neg">${sg(-d.gap)}%</b>${ico}</button>`).join("");
    const kmc = `<section class="rv-card rs-keys rs-better"><div class="rv-gt"><b>Key moments</b><small>${imp.length ? "tap one to see it on the board" : ""}</small></div>${km || `<p class="rs-lost">No clear mistake in ${you ? "your" : "their"} moves.</p>`}</section>`;
    // the line
    let win = "";
    try { const O = this._rvOdds(); if (!O.na && st) win = `<section class="rv-card rsw pp-win" data-rvwin data-rvwho="${pid}" role="button" tabindex="0" aria-label="Win chance, open the Win chance tab"><div class="rv-gt"><b>Win chance</b><small>${you ? "you" : nm} thick · tap for the details</small></div><div class="rsw-c"></div></section>`; } catch (_) { win = ""; }
    const first = imp.length ? imp[0].i : ds[0]?.i;
    const go = ds.length ? `<button type="button" class="rv-btn pri rs-go" data-rvj="${first}" data-rvq="${imp.length ? "imp" : "all"}" data-rvfirst>${IC.step}Step through ${you ? "your" : `${nm}’s`} moves</button>` : "";
    return { bar, html: `${why}${pts}${acc}${kmc}${win}${go}`, bind: (el) => {
      const c = el.querySelector("[data-rvwin]");
      if (!c) return;
      this._rvWinDraw(c, pid);
      let O; try { O = this._rvOdds(); } catch (_) { return; }
      let t = 0;
      const off = O.on?.(() => { if (!c.isConnected) { off?.(); return; } if (!t) t = setTimeout(() => { t = 0; if (c.isConnected) this._rvWinDraw(c, pid); }, 150); });
      this._rvWinOff2 = () => { off?.(); clearTimeout(t); };
      const open = () => { this._rvTab = "win"; this._rvDrawReview(); };
      c.addEventListener("click", open); c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    } };
  },
  // Overview
  /** Everyone at the table in columns: points, accuracy, what the moves cost, luck, the class counts. */
  _rvSbsHtml() {
    const R = this._rv, n = this.players.length, LK = this._lkState(), L = this._rvLuck(this._rvPid);
    const cols = this.players.map((p) => {
      const s = this._rvSeat(p.id), rvp = this._rvOf(p.id);
      let moves = null;
      if (s.sum && rvp?.results?.length) { try { moves = totals(decide(rvp.results.filter((x) => !x.skip || x.skip === "trivial"), n, p.id)).moves; } catch (_) { moves = null; } }
      const d = !L || L.na ? null : L.all?.[p.id], t = d ? tileOf({ me: d }) : null;
      const wv = LK.na ? null : LK.done && LK.cover >= 0.9 ? LK.tot[p.id] : null;
      return { p, s, moves, t, wv };
    });
    const cell = (c, inner, cls = "") => `<span class="sbs-c pc-${c.p.id}${c.p.id === this._rvPid ? " cur" : ""} ${cls}">${inner}</span>`;
    const accOf = (c) => c.s.sum?.acc != null ? `<b class="big${c.s.done ? "" : " prov"}">${c.s.sum.acc}${c.s.done ? "" : "*"}</b>` : c.s.st === "run" ? `<span class="rt-st">${c.s.running.j}/${c.s.running.n}</span>` : `<span class="rt-st">–</span>`;
    const lkOf = (c) => c.wv != null ? `<b class="${Math.round(c.wv * 100) > 0 ? "pos" : Math.round(c.wv * 100) < 0 ? "neg" : ""}${this._rvIsYou(c.p.id) ? "" : ` pc-${c.p.id} opp`}">${wpText(c.wv)}</b>${c.t ? `<small>${esc(c.t.n)}</small>` : ""}` : c.t ? `<b class="${c.t.cls || ""}">${esc(c.t.n.replace(/ cards?$/, ""))}</b><small>cards</small>` : `<span class="rt-st">…</span>`;
    const cls = CLASSES.filter((k) => cols.some((c) => c.s.sum?.cls?.[k]) || !["great", "blunder"].includes(k));
    const prov = cols.some((c) => c.s.sum?.acc != null && !c.s.done);
    const row = (label, f) => `<span class="sbs-l">${label}</span>${cols.map((c) => cell(c, f(c))).join("")}`;
    const head = `<span class="sbs-l"></span>${cols.map((c) => `<button type="button" class="sbs-c sbs-h pc-${c.p.id}${c.p.id === this._rvPid ? " cur" : ""}" data-rvcol="${c.p.id}" aria-label="${esc(this._rvNm(c.p.id))}: ${this._rvTodo(c.p.id).length ? "show" : "no"} review" aria-pressed="${c.p.id === this._rvPid}">${this._av(c.p, "rt-av")}<small>${this._rvIsYou(c.p.id) ? "You" : esc(c.p.short || c.p.name)}</small></button>`).join("")}`;
    const all = !!this._rvSbsAll;
    const core = [row("Points", (c) => `<b class="big">${c.p.victoryPoints}</b>`), row("Accuracy", accOf), row("Luck (dice, steals, cards)", lkOf),
      row("Win chance lost by moves", (c) => (c.moves != null ? `<b class="${c.moves < 0 ? "neg" : ""}${this._rvIsYou(c.p.id) ? "" : ` pc-${c.p.id} opp`}">${sgn(c.moves)}%</b>` : `<span class="rt-st">–</span>`))];
    const more = cls.map((k) => row(`${badge(k, "sm")}${k === "missed" ? "Missed" : CLS[k][0]}`, (c) => { const v = c.s.sum?.cls?.[k]; return v == null ? `<span class="rt-st">–</span>` : `<b class="${v ? "" : "zero"}">${v}</b>`; }));
    const body = (all ? [...core, ...more] : core).join("");
    return `<section class="rv-card sbs-card" data-rvsbs-card><div class="rv-gt"><b>Players side by side</b><small>${n > 4 ? "swipe, " : ""}tap a player for their page</small></div><div class="sbs-w"><div class="sbs" data-rvsbs style="--n:${n}">${head}${body}</div></div><button type="button" class="sbs-more" data-rvsbsall aria-expanded="${all}">${all ? "Show fewer rows" : "Show all rows (move classes)"}</button>${prov ? `<p class="rt-foot">* first look: the deep check is still running.</p>` : ""}</section>`;
  },
  /** Overview: "Why won / lost" for a chosen player (chips), under the side-by-side table. */
  _rvWhyCard() {
    const LK = this._lkState();
    if (LK.na) return "";
    const pid = this._rvWhyP != null && this.players[this._rvWhyP] ? this._rvWhyP : this._rvPid;
    const chips = this.players.map((p) => `<button type="button" class="pc-${p.id}${p.id === pid ? " on" : ""}" data-rvwhy2="${p.id}" aria-pressed="${p.id === pid}">${this._av(p, "rt-av")}<span>${this._rvNm(p.id)}</span></button>`).join("");
    const info = `<button type="button" class="lk-ib" data-rvwhy-i aria-expanded="false" aria-label="What do these bars mean?">${IC.info}</button>`;
    const txt = `<p class="lk-it" data-rvwhy-t hidden><b>Set-up</b>: the starting position. <b>Luck</b>: rolls, steals, card draws and seat order against what was expected (the table's Luck). <b>Own moves</b>: what their choices cost against the best move each time (the Win chance lost by moves row in the table). <b>The others</b>: what the other players' luck and moves did to them, plus what the estimates cannot tell apart.</p>`;
    return `<section class="rv-card rvx why-card" data-rvwhy><div class="rv-gt"><b>Why ${this._rvWhyBars(pid)?.end === 1 ? "won" : "lost"}</b><span>${info}</span></div>${txt}<div class="lkd-seg" role="group" aria-label="Whose">${chips}</div>${this._rvWhyHtml(pid)}</section>`;
  },
  _rvBindSbs(root) {
    root.querySelector("[data-rvsbsall]")?.addEventListener("click", () => { this._rvSbsAll = !this._rvSbsAll; this._rvDrawReview(); });
    root.querySelector("[data-vdall]")?.addEventListener("click", (e) => { this._rvKmOpen = !this._rvKmOpen; const r = root.querySelector("[data-vdrest]"); if (r) r.hidden = !this._rvKmOpen; e.currentTarget.setAttribute("aria-expanded", String(!!this._rvKmOpen)); });
    root.querySelectorAll("[data-rvwhy2]").forEach((b) => b.addEventListener("click", () => { this._rvWhyP = +b.dataset.rvwhy2; this._rvDrawReview(); }));
    root.querySelector("[data-rvwhy-i]")?.addEventListener("click", (e) => { const t = root.querySelector("[data-rvwhy-t]"); t.hidden = !t.hidden; e.currentTarget.setAttribute("aria-expanded", String(!t.hidden)); });
    root.querySelectorAll("[data-rvcol]").forEach((b) => b.addEventListener("click", () => { const pid = +b.dataset.rvcol; this._rvOpenReview(pid, { tab: "player" }); }));
  },
  /** The others' background check moved: only the table follows. */
  _rvPatchSbs(el) {
    const c = el.querySelector("[data-rvsbs-card]");
    if (!c) return;
    const h = this._rvSbsHtml();
    if (c.__h === h) return;
    const tmp = document.createElement("div"); tmp.innerHTML = h; const n = tmp.firstElementChild; n.__h = h;
    const sc = c.querySelector(".sbs-w")?.scrollLeft || 0;
    c.replaceWith(n); n.querySelector(".sbs-w").scrollLeft = sc;
    this._rvBindTable(n); this._rvBindSbs(n);
  },
  /** v1.68 every step of the game with what it did to this player's win chance (any player's turn, any kind), biggest first. */
  _rvSwings() {
    const st = this._st, me = this._rvPid; if (!st) return [];
    let O = null; try { O = this._rvOdds(); } catch (_) { O = null; }
    const look = this._rvLook(), out = [];
    if (look) look.steps.forEach((x) => out.push({ S: x.S, b: x.b[me], a: x.a[me], e: x.e[me] }));
    else if (O && !O.na) for (let s = 1; s <= (st.N || 0); s++) { const p = O.get(s - 1), q = O.get(s); if (p && q) out.push({ S: s, b: p[me], a: q[me], e: q[me] }); }
    const evs = (() => { try { return this._lkEvents?.() || []; } catch (_) { return []; } })();
    const you = (q) => this._rvIsYou(q), nm = (q) => this._rvNm(q);
    return out.map((x) => {
      const stp = st.steps[x.S - 1], actor = stp && stp[1] >= 0 ? stp[1] : null, W = this._rvStepWhat(x.S), roll = stp ? stp[2] + stp[3] : null;
      const who = actor != null ? nm(actor) : "The table", d = x.e - x.b;
      let say = "";
      const dev = evs.find((q) => q.kind === "dev" && q.pid === actor && (q.s === x.S || q.s === x.S - 1));
      const mono = W.acts.find((q) => q.k === "mono"), steal = W.acts.find((q) => q.k === "steal"), bld = W.builds.find((q) => q.pid === actor) || W.builds[0];
      const rollPart = () => { const n = W.cards?.[this._rvPid] || 0; return `${who} rolled ${roll}${W.robber != null && roll === 7 ? ` and moved the robber` : ""} · ${you(this._rvPid) ? "you" : nm(this._rvPid)} ${n ? `+${n} ${n === 1 ? "card" : "cards"}` : "got no cards"}`; };
      if (dev) say = `${who} drew ${dev.card === "victoryPoint" ? "a point card" : "a development card"}`;
      else if (Math.abs(x.a - x.b) >= Math.abs(x.e - x.a) && roll) say = rollPart();
      else if (mono) say = `${nm(mono.p)} played Monopoly and took ${mono.n} ${mono.res}`;
      else if (bld) say = `${nm(bld.pid)} built a ${bld.kind === "c" ? "city" : "settlement"}`;
      else if (steal) say = `${nm(steal.p)} stole a card from ${nm(steal.q)}`;
      else if ((st.awards || []).some((q) => q.s === x.S)) say = `${who} took ${(st.awards.find((q) => q.s === x.S).kind === "L") ? "Longest road" : "Largest army"}`;
      else if (W.acts.length || Object.keys(W.roads).length) say = `${who} ${Object.keys(W.roads).length && !W.acts.length ? "built a road" : "traded and built"}`;
      else say = roll ? rollPart() : `${who} played the turn`;
      return { S: x.S, T: st.turnOf[x.S], actor, d, b: x.b, e: x.e, say };
    }).sort((p, q) => Math.abs(q.d) - Math.abs(p.d));
  },
  /** v1.68 the verdict first: one sentence (the AI headline, else the single biggest swing in this player's win chance), the 3 biggest swings, then "All key moments". */
  _rvVerdictHtml(ds, rv) {
    const pid = this._rvPid, you = this._rvIsYou(pid), me = this.players[pid], nm = you ? "You" : esc(me?.name || ""), w = this.winner;
    const ico = IC.next.replace("<svg", '<svg class="chev"'), sg = (v) => sgn(v * 100);
    const sw = this._rvSwings().filter((x) => Math.abs(x.d) >= 0.01);
    const row = (x) => ({ i: x.S, T: x.T, P: null, own: x.actor === pid, m: Math.abs(x.d) * 100, h: `<button type="button" class="rs-key" data-rctp="${x.T}" data-rcq="${x.actor ?? ""}">${x.actor != null ? `<i class="pc-${x.actor} rvw-dot" aria-hidden="true"></i>` : `<i class="rs-b c-luck sm" aria-hidden="true">⚄</i>`}<span class="t">${this._rvTW()} ${x.T}</span><span class="x">${x.say}${this._rcSubT?.(x.T, x.actor) || ""}</span><b class="${x.d >= 0 ? "pos" : "neg"}">${sg(x.d)}%</b>${ico}</button>` });
    let all = sw.map(row);
    let line = "";
    const W = this._rvWhyBars(pid);
    {
      const won = w === me, t = [...sw].sort((p, q) => (won ? q.d - p.d : p.d - q.d))[0];
      line = t ? `${won ? "Turning point" : "Decided"} on ${this._rvTW().toLowerCase()} ${t.T}: ${t.say} (${you ? "your" : "their"} win chance ${Math.round(t.b * 100)}% → ${Math.round(t.e * 100)}%)` : "";
      // v1.91 one set of facts: with the step ledger the line names the round, the cause and the numbers of the round view (AI tab); while those are not final, no line (a second, different story)
      let lgl = null;
      try {
        if (this._ldSettling?.()) { line = ""; this._ldWake?.(); }
        else { const fx = this._pgState().fx, M = fx.lg; if (M) { const pick = won ? M.rowTurns().map((q) => M.row(q, pid)).filter(Boolean).sort((a, b) => b.d - a.d)[0] : (() => { const b = M.behind(pid); return b ? M.row(b.t, pid) : null; })(); if (pick && Math.abs(pick.d) >= 3) lgl = { T: pick.t, say: segsText(pick.text, fx).replace(/\s*\([^()]*\)\s*\.?\s*$/, "").replace(/[.\s]+$/, ""), b: pick.v0, e: pick.v1 }; } }
      } catch (_) { lgl = null; }
      if (lgl) line = `${won ? "Turning point" : "Decided"} on ${this._rvTW().toLowerCase()} ${lgl.T}: ${lgl.say} (${you ? "your" : "their"} win chance ${Math.round(lgl.b * 100)}% → ${Math.round(lgl.e * 100)}%)`;
    }
    let sub = "";
    if (W) sub = `Luck ${wpText(W.luck)}${W.moves != null ? ` · ${you ? "your" : "their"} moves ${wpText(W.moves)}` : ""} (win chance)`;
    else { const T = this._rvT; if (T && T.moves != null) sub = `${you ? "Your" : "Their"} moves cost ${Math.abs(Math.round(T.moves))}% win chance`; }
    const top = all.slice(0, 3), topIds = new Set(top.map((x) => x.i));
    const topH = top.map((x) => x.h).join("");
    const f = ["you", "oth"].includes(this._rvKm) ? this._rvKm : "all";
    const restAll = all.filter((x) => !topIds.has(x.i)).slice(0, 12), rest = restAll.filter((x) => f === "all" || (f === "you") === x.own);
    const restH = rest.map((x) => x.h).join("");
    const seg = [["all", "All"], ["you", you ? "Your turns" : esc(me?.name || "")], ["oth", "Others"]].map(([k, l]) => `<button type="button" class="${k === f ? "on" : ""}" aria-pressed="${k === f}" data-rvkm="${k}">${l}</button>`).join("");
    const open = !!this._rvKmOpen && !!(restH || restAll.length);
    return `<section class="rv-card vd-card" data-rvverdict><div class="rv-gt vd-gt"><b>Key moments</b><small>biggest swings in ${you ? "your" : "their"} win chance</small></div>${line ? `<p class="vd-line">${line}</p>` : ""}${sub ? `<p class="vd-sub">${sub}</p>` : ""}<div class="vd-rows">${topH || `<p class="rs-lost">No big swing.</p>`}</div>${restH || restAll.length ? `<button type="button" class="rc-link vd-all" data-vdall aria-expanded="${open}">All key moments (${top.length + restAll.length})</button><div data-vdrest${open ? "" : " hidden"}><div class="km-seg" role="group" aria-label="Whose turns">${seg}</div>${restH || `<p class="rs-lost">None more here.</p>`}</div>` : ""}</section>`;
  },
  _rvTabOverview(ds, rv, prov) {
    const pid = this._rvPid, you = this._rvIsYou(pid), nm = esc(this.players[pid]?.name || "");
    const hist = !prov ? this._rvLogGame(pid) : this._rvHistory();
    const lv = this.players[pid]?.isHuman ? null : this._rvLevel(this.players[pid]);
    const cmp = prov || lv ? { text: "" } : this._rvCompare(hist);
    const cmpText = lv ? (lv.band ? `${lv.label} bots usually score ${Math.round(lv.band[0])} ± ${Math.round(lv.band[1])} on their own moves${prov ? " (the deep check)" : ""}.` : "") : prov ? "" : rv.midCheck ? `Checked during the game · not in your average. ${cmp.text}` : cmp.text;
    const sum = summarize(rv.results);
    const w = this.winner, me = this.players[pid], ord = [...this.players].sort((a, b) => (b === w) - (a === w) || b.victoryPoints - a.victoryPoints), rk = ord.indexOf(me) + 1;
    const oth = this.players.filter((q) => q !== w).map((q) => q.victoryPoints), ordn = (n) => n + (["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]);
    const res = w ? (w === me ? `${you ? "You" : esc(me.name)} won ${me.victoryPoints}–${Math.max(0, ...oth)}` : `${esc(w.name)} won ${w.victoryPoints}–${me.victoryPoints}${w.victoryPoints > me.victoryPoints ? "" : " on a tiebreak"} · ${you ? "you" : esc(me.name)} ${ordn(rk)}`) : `${you ? "You" : esc(me?.name || "")} finished with ${me?.victoryPoints ?? 0} points`;
    const strip = `<section class="rv-card rs-sum"><p class="rv-res">${res}</p>${this._rvStrip(sum.acc, cmp, false, prov)}${cmpText ? `<p class="rv-cmpline rvt-cmp">${esc(cmpText)}${cmp.m != null ? ` <span class="rv-keyme">▮ this game</span> <span class="rv-keyavg">● your average</span>` : ""}</p>` : ""}</section>`;
    const html = `${strip}${this._rvSbsHtml()}${this._rvVerdictHtml(ds, rv)}${this._rvWhyCard() || ""}`;
    return { html, bind: (el) => el.querySelectorAll("[data-rvkm]").forEach((b) => b.addEventListener("click", () => { this._rvKm = b.dataset.rvkm; this._rvKmOpen = true; this._rvDrawReview(); })) };
  },

  // Win chance
  _rvWinGeom(O, W = 304, H = 112) {
    const st = this._st, x0 = 30, x1 = W - 12, top = 6, bot = H - 14, N = Math.max(1, st.N), su = O.setup(), M = su.length - 1;
    const f = M >= 1 ? 0.14 : 0, gap = M >= 1 ? 6 : 0, w = x1 - x0 - gap;
    return { W, H, x0, x1, top, bot, N, su, M, f, gap, w, Xs: (i) => x0 + (i / Math.max(1, M)) * f * w, Xt: (s) => x0 + f * w + gap + (s / N) * (1 - f) * w, Y: (p) => top + (1 - p) * (bot - top),
      inv: (x) => (x < x0 + f * w + gap / 2 ? 0 : Math.max(0, Math.min(N, Math.round(((x - (x0 + f * w + gap)) / ((1 - f) * w)) * N)))) };
  },
  /** What happened in one roll or turn: { head, lines, top } (who rolled what, the cards, the robber, the builds; Seafarers: an island bonus is named). */
  _rvStepWhat(s, dl = null) {
    const st = this._st;
    if (!st || s <= 0) return { head: "Set-up", lines: ["Everyone's first two settlements and roads."], builds: [], acts: [], roads: {}, lostTxt: () => "" };
    const stp = st.steps[s - 1], nmOf = (q) => this._rvNm(q);
    const roll = stp ? stp[2] + stp[3] : null, who = stp && stp[1] >= 0 ? nmOf(stp[1]) : null;
    const evs = st.stepEvents?.[s] || [], cards = {}, builds = [];
    let robber = null;
    const acts = [], roads = {}, RESN = RKEYS;
    evs.forEach((e) => {
      if (e[1] === "P") cards[e[2]] = (cards[e[2]] || 0) + (e[5] || 1);
      else if (e[1] === "b" && e[3] !== "r" && e[3] !== "h") {
        let bonus = false;
        try { if (this.sea && e[3] === "s") { const isl = this.sea.islandOfNode(e[4]); bonus = !!isl && this.sea.bonusNode?.[`${e[2]}:${isl}`] === e[4]; } } catch (_) { bonus = false; }
        builds.push({ pid: e[2], kind: e[3], bonus, vp: e[3] === "c" ? 1 : bonus ? 3 : 1 });
      } else if (e[1] === "R") robber = e[2];
      else if (e[1] === "b" && e[3] === "r") roads[e[2]] = (roads[e[2]] || 0) + 1;
      else if (e[1] === "y") acts.push({ k: "dev", p: e[2], type: e[3] });
      else if (e[1] === "m") acts.push({ k: "mono", p: e[2], res: RESN[e[3]] || "cards", n: e[4] || 0, lost: e.slice(5) });
      else if (e[1] === "o") acts.push({ k: "plenty", p: e[2], n: e[3] || 0 });
      else if (e[1] === "k") acts.push({ k: "bank", p: e[2], give: RESN[e[3]], rate: e[4], get: RESN[e[5]] });
      else if (e[1] === "x") acts.push({ k: "trade", p: e[2], q: e[3], a: e[4], b: e[5] });
      else if (e[1] === "t") acts.push({ k: "steal", p: e[2], q: e[3], res: RESN[e[4]] });
    });
    const lines = [];
    const pay = Object.entries(cards).map(([q, c]) => `${nmOf(+q)} +${c}`);
    lines.push(pay.length ? `Cards from the roll: ${pay.join(", ")}.` : roll ? "Nobody collected a card." : "");
    if (roll === 7 || robber != null) lines.push(robber != null ? `${nmOf(robber)} moved the robber.` : "The robber moved.");
    builds.forEach((b) => lines.push(`${nmOf(b.pid)} built ${b.kind === "c" ? "a city (+1 point)" : b.bonus ? "a settlement on a new island (+1 point and +2 points island bonus)" : "a settlement (+1 point)"}.`));
    const DEV = { knight: "a Knight", monopoly: "Monopoly", yearOfPlenty: "Year of Plenty", roadBuilding: "Road Building", victoryPoint: "a Victory Point" };
    const lostTxt = (m) => { const l = (m.lost || []).map((n, q) => [q, n]).filter(([q, n]) => n > 0 && q !== m.p).sort((a, b) => b[1] - a[1]); return l.length ? (l.length === 1 ? ` from ${nmOf(l[0][0])}` : `, mostly from ${nmOf(l[0][0])}`) : ""; };
    acts.forEach((a) => {
      if (a.k === "mono") lines.push(`${nmOf(a.p)} played Monopoly: took ${a.n} ${rname(a.res)}${lostTxt(a)}.`);
      else if (a.k === "dev" && a.type !== "monopoly") lines.push(`${nmOf(a.p)} played ${DEV[a.type] || "a development card"}.`);
      else if (a.k === "plenty") lines.push(`${nmOf(a.p)} took ${a.n} ${a.n === 1 ? "card" : "cards"} from the bank (Year of Plenty).`);
      else if (a.k === "bank") lines.push(`${nmOf(a.p)} traded ${a.rate} ${rname(a.give)} for 1 ${rname(a.get)} with the bank.`);
      else if (a.k === "trade") lines.push(`${nmOf(a.p)} traded ${a.a} for ${a.b} ${a.b === 1 ? "card" : "cards"} with ${nmOf(a.q)}.`);
      else if (a.k === "steal") lines.push(`${nmOf(a.p)} stole a card from ${nmOf(a.q)}.`);
    });
    Object.entries(roads).forEach(([q, n]) => lines.push(`${nmOf(+q)} built ${n === 1 ? "a road" : n + " roads"}.`));
    // v1.66 the winning step: say what carried the winner over the line (point card, city, settlement, Longest road, Largest army)
    let winBy = null;
    try {
      const w = this.winner, last = Math.min(st.N ?? s, st.steps.length);
      if (w && stp && s === last && stp[1] === w.id) {
        const how = [];
        (this._lkEvents?.() || []).filter((e) => e.kind === "dev" && e.pid === w.id && (e.s === s || e.s === s - 1)).forEach((e) => how.push(e.card === "victoryPoint" ? "bought a development card: a point card" : "bought a development card"));
        builds.filter((b) => b.pid === w.id).forEach((b) => how.push(b.kind === "c" ? "built a city" : "built a settlement"));
        (st.awards || []).filter((a) => a.s === s && a.pid === w.id).forEach((a) => how.push(a.kind === "L" ? "took Longest road" : "took Largest army"));
        if (how.length) { winBy = `${how.join(", ")} → ${w.victoryPoints} points`; lines.push(`${nmOf(w.id)} won: ${winBy}.`); }
      }
    } catch (_) { /* the line is a bonus */ }
    return { winBy, acts, roads, lostTxt, actor: stp && stp[1] >= 0 ? stp[1] : null, head: `${this._rvTW()} ${st.turnOf[s]}${roll ? ` · ${who ? `${who} rolled` : "rolled"} ${roll}` : ""}`, lines: lines.filter(Boolean), builds, roll, robber, cards };
  },
  _rvTabWin(ds) {
    let O = null; try { O = this._rvOdds(); } catch (_) { O = null; }
    const pid = this._rvPid, you = this._rvIsYou(pid);
    const info = `<button type="button" class="lk-ib" data-rvwi-b aria-expanded="false" aria-label="About this chart">${IC.info}</button>`;
    const infoTxt = `<p class="lk-it" data-rvwi-t hidden>Each line is a player's chance to win, estimated after every roll and move (often about 9 points off; good for the trend). The first part is the set-up, one point per placement. The two bars show the table just before and just after the step you pick.</p>`;
    if (!O || O.na || !this._st) {
      return { html: `<section class="rv-card"><div class="rv-gt"><b>Win chance</b><small>${you ? "you" : esc(this.players[pid].name)} thick</small></div>${this._rvChart(ds)}<p class="rs-lost">No running win chance for this game${O?.na === "sea" ? " (not trained on this board)" : ""}: the line shows ${you ? "your" : "their"} decisions only.</p></section>` };
    }
    const html = `<section class="rv-card rvw"><div class="rv-gt"><b>Win chance</b><span>${info}</span></div>${infoTxt}<div class="rvw-c" data-rvwc></div><div class="rsw-leg">${this.players.map((p) => `<span class="pc-${p.id}"><i></i>${this._rvNm(p.id)}</span>`).join("")}</div></section>
      <section class="rv-card rvw-i" data-rvwi></section>
      <section class="rv-card rs-keys rvw-s"><div class="rv-gt"><b>Biggest swings</b><small>anyone at the table</small></div><div data-rvws></div></section>`;
    const bind = (el) => {
      const paint = () => this._rvWinTabPaint(el, O, ds);
      if (this._rvWc == null || this._rvWcP !== pid) {
        this._rvWcP = pid;
        this._rvWc = 1; this._rvWcAuto = true; // until you pick one: the step that moved this player's win chance most
      }
      this._rvWinRepaint = paint; paint();
      el.querySelector("[data-rvwi-b]")?.addEventListener("click", (e) => { const t = el.querySelector("[data-rvwi-t]"); t.hidden = !t.hidden; e.currentTarget.setAttribute("aria-expanded", String(!t.hidden)); });
      let t = 0;
      const off = O.on?.(() => { if (!el.isConnected || this._rvEl !== el) { off?.(); return; } if (!t) t = setTimeout(() => { t = 0; if (el.isConnected && this._rvTab === "win" && this._rvStep == null) paint(); }, 200); });
      this._rvWinOff2 = () => { off?.(); clearTimeout(t); };
    };
    return { html, bind };
  },
  /** v1.87 the cursor markers: one per player at its win chance, nudged apart (at least 7.5 px) so no two sit on each other; yours never moves. */
  _rvPtYs(g, here, me) {
    const ys = this.players.map((p) => g.Y(here[p.id])), idx = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b] || (this.players[a].id === me ? -1 : 1)), out = ys.slice(), GAP = 7.5;
    for (let i = 1; i < idx.length; i += 1) out[idx[i]] = Math.max(out[idx[i]], out[idx[i - 1]] + GAP); // push down
    const last = idx[idx.length - 1];
    if (out[last] > g.bot) { out[last] = g.bot; for (let i = idx.length - 2; i >= 0; i -= 1) out[idx[i]] = Math.min(out[idx[i]], out[idx[i + 1]] - GAP); } // never below the axis: push the others up
    return out;
  },
  _rvWinTabPaint(el, O, ds, keep = false) {
    const c = el.querySelector("[data-rvwc]"), wi = el.querySelector("[data-rvwi]"), ws = el.querySelector("[data-rvws]");
    if (!c || !wi) return;
    const st = this._st, g = this._rvWinGeom(O, 304, 190), me = this._rvPid, look = this._rvLook();
    if (this._rvWcAuto) { let best = null; for (let s = 1; s <= g.N; s++) { const a = O.get(s - 1), b = O.get(s); if (a && b && (!best || Math.abs(b[me] - a[me]) > best.d)) best = { s, d: Math.abs(b[me] - a[me]) }; } if (best) this._rvWc = best.s; }
    const cur = Math.max(0, Math.min(g.N, this._rvWc ?? 1));
    if (keep === "cursor" && c.querySelector("svg")) { // v1.55 dragging: only the cursor line and the dots move, nothing else is worked out
      const sv = c.querySelector("svg"), cx0 = g.Xt(cur), ent0 = look?.steps.find((x) => x.S === cur), h0 = ent0 ? ent0.e : O.get(cur), cl = sv.querySelector(".cur");
      cl?.setAttribute("x1", cx0.toFixed(1)); cl?.setAttribute("x2", cx0.toFixed(1));
      const pts = sv.querySelectorAll(".pt"); if (h0) { const py = this._rvPtYs(g, h0, me); this.players.forEach((p, k) => { const e = pts[k]; if (e) { e.setAttribute("cx", cx0.toFixed(1)); e.setAttribute("cy", py[k].toFixed(1)); } }); }
      return;
    }
    const lines = this.players.map((p) => {
      const pts = [];
      if (g.M >= 1) g.su.forEach((q, i) => { const v = (q.x ? q.x.p : q.p)?.[p.id]; if (v != null) pts.push([g.Xs(i), g.Y(v)]); });
      this._rvLinePts(O, p.id, look).pts.forEach(([s, v]) => pts.push([g.Xt(s), g.Y(v)]));
      const kk = Math.max(1, Math.ceil(pts.length / 64)); // fewer vertices: the trend reads, not every step
      if (kk > 1) { const last = pts[pts.length - 1]; const th = pts.filter((_, i) => i % kk === 0); if (th[th.length - 1] !== last) th.push(last); pts.length = 0; pts.push(...th); }
      return { id: p.id, d: pts.length > 1 ? pts.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join("") : "" };
    });
    const grid = [0, 0.5, 1].map((p) => `<line x1="${g.x0}" x2="${g.x1}" y1="${g.Y(p).toFixed(1)}" y2="${g.Y(p).toFixed(1)}" class="g"/><text x="${g.x0 - 4}" y="${(g.Y(p) + 3).toFixed(1)}" text-anchor="end">${p * 100}%</text>`).join("");
    const sx = g.M >= 1 ? (g.x0 + g.f * g.w + g.gap / 2).toFixed(1) : null;
    const cx = g.Xt(cur), ent = look?.steps.find((x) => x.S === cur), here = ent ? ent.e : O.get(cur);
    const decTop = new Set(ds.filter((d) => !["best", "great", "good", "triv", "close", "lean"].includes(d.cls)).sort((x, y) => (y.gap || 0) - (x.gap || 0)).slice(0, 4)); // only the few biggest
    const dec = ds.map((d) => { if (!decTop.has(d)) return ""; const s = Math.min(g.N, d.x.s ?? 0), v = d.seats ? d.seats[me] / (d.seats.reduce((a, b) => a + b, 0) || 1) : null; return v == null ? "" : `<circle cx="${g.Xt(s).toFixed(1)}" cy="${g.Y(v).toFixed(1)}" r="4.2" class="dec c-${d.cls}"/>`; }).join("");
    const old = keep ? c.querySelector("svg") : null;
    if (old) { // v1.55 dragging: only the cursor line and the dots move; the chart is not drawn again
      const cl = old.querySelector(".cur"); cl?.setAttribute("x1", cx.toFixed(1)); cl?.setAttribute("x2", cx.toFixed(1));
      const pts = old.querySelectorAll(".pt"); if (here) { const py = this._rvPtYs(g, here, me); this.players.forEach((p, k) => { const e = pts[k]; if (e) { e.setAttribute("cx", cx.toFixed(1)); e.setAttribute("cy", py[k].toFixed(1)); } }); }
    } else {
    c.innerHTML = `<svg viewBox="0 0 304 190" role="img" aria-label="Win chance of every player, set-up and every ${this._stTurnWord?.() || "turn"}. Tap or drag to pick a moment">${grid}${lines.filter((l) => l.id !== me).map((l) => (l.d ? `<path class="pc-${l.id}" d="${l.d}"/>` : "")).join("")}${lines.filter((l) => l.id === me).map((l) => (l.d ? `<path class="pc-${l.id} me" d="${l.d}"/>` : "")).join("")}${dec}${sx ? `<line x1="${sx}" x2="${sx}" y1="${g.top}" y2="${g.bot}" class="sep"/>` : ""}<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${g.top - 2}" y2="${g.bot}" class="cur"/>${here ? (() => { const py = this._rvPtYs(g, here, me); return this.players.map((p, k) => `<circle cx="${cx.toFixed(1)}" cy="${py[k].toFixed(1)}" r="${p.id === me ? 5 : 3.4}" class="pc-${p.id} pt${p.id === me ? " me" : ""}"/>`).join(""); })() : ""}<text x="${g.x0}" y="186">${g.M >= 1 ? "set-up" : "start"}</text><text x="${g.x1}" y="186" text-anchor="end">${this.isRush?.() ? "roll" : "turn"} ${this.isRush?.() ? g.N : this.turn}</text></svg>${lines.some((l) => l.d) ? (look?.partial ? `<p class="rsw-part" role="status">Calculating the rest of the line…</p>` : "") : `<p class="rsw-wait" role="status">Working out the win chance…</p>`}`;
    }
    if (!c.__pd) { // one set of handlers on the container, so the drag survives a redraw of the svg
      c.__pd = true;
      let raf = 0;
      const pick = (ev) => {
        const sv = c.querySelector("svg"); if (!sv) return;
        const r = sv.getBoundingClientRect(), w = c.__geo.inv(((ev.clientX - r.left) / r.width) * 304);
        if (w === this._rvWc && !this._rvWcAuto) return;
        this._rvWc = w; this._rvWcAuto = false;
        this._rvWinTabPaint(c.__el, c.__O, c.__ds, "cursor"); // the cursor now, the moment card at most once a frame
        clearTimeout(raf); raf = setTimeout(() => { raf = 0; this._rvWinTabPaint(c.__el, c.__O, c.__ds, true); }, 90); // the card follows when the finger rests
      };
      c.addEventListener("pointerdown", (ev) => { try { c.setPointerCapture(ev.pointerId); } catch (_) { /* none */ } c._drag = true; pick(ev); });
      c.addEventListener("pointermove", (ev) => { if (c._drag) pick(ev); });
      ["pointerup", "pointercancel"].forEach((n) => c.addEventListener(n, () => { c._drag = false; if (raf) { clearTimeout(raf); raf = 0; this._rvWinTabPaint(c.__el, c.__O, c.__ds, true); } }));
    }
    c.__geo = g; c.__el = el; c.__O = O; c.__ds = ds;
    if (keep === "cursor") return;
    // before and after the picked step: with the luck check's numbers (looking ahead): before the roll, after the roll, end of the turn; else the model's estimate
    const su = g.su;
    const bar = (v) => { if (!v) return `<div class="rvw-bar na">…</div>`; const sum = v.reduce((a, b) => a + b, 0) || 1; return `<div class="rvw-bar" role="img" aria-label="${this.players.map((p) => `${this._rvNm(p.id)} ${Math.round((v[p.id] / sum) * 100)}%`).join(", ")}">${this.players.filter((p) => v[p.id] / sum > 0.002).map((p) => `<i class="pc-${p.id}" style="flex:${(v[p.id] / sum).toFixed(4)} 1 0">${v[p.id] / sum >= 0.08 ? Math.round((v[p.id] / sum) * 100) : ""}</i>`).join("")}</div>`; };
    const what = this._rvStepWhat(cur);
    const near = ds.filter((q) => (q.x.s ?? 0) <= cur).pop() || ds[0];
    const chk = cur > 0 ? ds.filter((q) => (q.x.s ?? 0) === cur && q.seats).pop() : null, cs = chk ? chk.seats.reduce((a, b2) => a + b2, 0) || 1 : 1, exact = chk ? chk.seats.map((v) => v / cs) : null;
    const pc = (v) => `${Math.round(v * 100)}%`, sgp = (v) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v * 100))}%`;
    let rows = "", topTxt = "";
    if (ent) {
      // the roll's effect (luck) and the turn's effect (the moves) per player; the largest one is named
      let top = null;
      this.players.forEach((p) => { [["roll", ent.a[p.id] - ent.b[p.id]], ["moves", ent.e[p.id] - ent.a[p.id]]].forEach(([k, x]) => { if (!top || Math.abs(x) > Math.abs(top.x)) top = { p: p.id, k, x }; }); });
      if (top && Math.abs(top.x) >= 0.01) {
        const b2 = what.builds.filter((q) => q.pid === top.p).sort((a1, a2) => a2.vp - a1.vp)[0], got = what.cards?.[top.p] || 0;
        const parts = [...(what.builds.some((q) => q.kind === "c") ? ["city"] : []), ...(what.builds.some((q) => q.kind === "s") ? ["settlement"] : []), ...what.acts.filter((q) => q.k === "mono").map((q) => `Monopoly +${q.n} ${q.res}`), ...(Object.values(what.roads).some((n) => n) ? ["road"] : []), ...(what.acts.some((q) => q.k === "bank" || q.k === "trade") ? [(n1 => `${n1} trade${n1 === 1 ? "" : "s"}`)(what.acts.filter((q) => q.k === "bank" || q.k === "trade").length)] : []), ...what.acts.filter((q) => q.k === "dev" && q.type !== "monopoly").map(() => "dev card")];
        const mo = what.acts.find((a) => a.k === "mono" && a.p === top.p), ml = what.acts.find((a) => a.k === "mono" && a.p !== top.p && (a.lost[top.p] || 0) > 0), st2 = what.acts.find((a) => a.k === "steal" && (a.p === top.p || a.q === top.p));
        const cause = top.k !== "roll" && parts.length > 1 && what.actor != null ? `${what.actor === top.p ? "" : this._rvIsYou(what.actor) ? "Your " : `${this._rvNm(what.actor)}’s `}${what.actor === top.p ? "turn" : "turn"}: ${parts.join(", ")}` : top.k !== "roll" && mo ? `Monopoly: took ${mo.n} ${mo.res}${what.lostTxt(mo)}` : top.k !== "roll" && ml ? `${this._rvNm(ml.p)} played Monopoly and took ${ml.lost[top.p]} ${ml.res} from ${this._rvNm(top.p)}` : top.k !== "roll" && st2 && !b2 ? "a card stolen" : top.k === "roll" ? (got ? `the roll paid ${got} ${got === 1 ? "card" : "cards"}` : what.robber != null && top.x < 0 ? "the roll moved the robber" : "the roll (luck)") : b2 ? (b2.bonus ? "built a settlement on a new island (+3 points with the island bonus)" : b2.kind === "c" ? "built a city" : "built a settlement") : what.robber === top.p ? "moved the robber" : "the moves of this turn";
        topTxt = `<b>Biggest effect:</b> ${this._rvNm(top.p)} <span class="${top.x > 0 ? "pos" : "neg"}">${sgp(top.x)}</span>, ${esc(cause)}.`;
      }
      rows = `<div class="rvw-l">Before the roll</div>${bar(ent.b)}<div class="rvw-l">After the roll <em>luck: ${this._rvNm(me)} ${sgp(ent.a[me] - ent.b[me])}</em></div>${bar(ent.a)}<div class="rvw-l">End of the turn <em>moves: ${this._rvNm(me)} ${sgp(ent.e[me] - ent.a[me])}</em></div>${bar(ent.e)}${exact ? `<div class="rvw-l">Your checked move <em>deeper, step mode</em></div>${bar(exact)}` : ""}`;
    } else {
      const bef = cur === 0 ? (su.length ? su[0].p : null) : O.get(cur - 1), aft = cur === 0 && su.length ? (su[su.length - 1].x ? su[su.length - 1].x.p : su[su.length - 1].p) : O.get(cur);
      let top = null;
      if (bef && aft) this.players.forEach((p) => { const x = aft[p.id] - bef[p.id]; if (!top || Math.abs(x) > Math.abs(top.x)) top = { p: p.id, x }; });
      if (top && Math.abs(top.x) >= 0.01) topTxt = `<b>Biggest effect:</b> ${this._rvNm(top.p)} <span class="${top.x > 0 ? "pos" : "neg"}">${sgp(top.x)}</span> (≈ estimate).`;
      rows = `<div class="rvw-l">Before <em>≈ estimate</em></div>${bar(bef)}<div class="rvw-l">After <em>≈ estimate</em></div>${bar(aft)}${exact ? `<div class="rvw-l">Your checked move <em>exact</em></div>${bar(exact)}` : ""}`;
    }
    wi.innerHTML = `<div class="rv-gt"><b>Selected moment</b><span class="rvw-tip">tap the chart to pick another</span><button type="button" class="lk-ib" data-rvwm-b aria-expanded="false" aria-label="Where do these numbers come from?">${IC.info}</button></div>
      <p class="lk-it" data-rvwm-t hidden>${look ? "The line and these bars come from the luck check: the win chance looking ahead (Monte Carlo), before the roll, right after it and at the end of the turn, so a build you could see coming is already in. " : "The luck check has not finished: the line is the model's quick ≈ estimate for now, without looking ahead. "}<b>Your checked move</b> is the deeper review of your own decision in that turn (step mode); it can differ a little.</p>
      <p class="rvw-h"><b>${esc(what.head)}</b></p>
      ${what.lines.length ? `<ul class="rvw-ev">${what.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
      ${topTxt ? `<p class="rvw-top">${topTxt}</p>` : ""}${rows}${near ? `<button type="button" class="rv-btn rvw-go" data-rvj="${near.i}" data-rvq="all">Step mode: ${esc(this._rvWhen(near))}${IC.chev}</button>` : ""}`;
    wi.querySelector("[data-rvwm-b]")?.addEventListener("click", (e) => { const t = wi.querySelector("[data-rvwm-t]"); t.hidden = !t.hidden; e.currentTarget.setAttribute("aria-expanded", String(!t.hidden)); });
    wi.querySelector("[data-rvj]")?.addEventListener("click", (e) => { this._rvQ = "all"; this._rvEnterStep(+e.currentTarget.dataset.rvj); });
    // the biggest swings of anyone, step by step
    if (ws) {
      const sw = [];
      if (look) look.steps.forEach((x) => { let best = null; this.players.forEach((p) => { [["roll", x.a[p.id] - x.b[p.id]], ["moves", x.e[p.id] - x.a[p.id]]].forEach(([k, v]) => { if (!best || Math.abs(v) > Math.abs(best.x)) best = { p: p.id, k, x: v }; }); }); if (best) sw.push({ s: x.S, ...best }); });
      else for (let s = 1; s <= g.N; s++) { const a = O.get(s - 1), b = O.get(s); if (!a || !b) continue; let best = null; this.players.forEach((p) => { const v = b[p.id] - a[p.id]; if (!best || Math.abs(v) > Math.abs(best.x)) best = { p: p.id, k: "est", x: v }; }); if (best) sw.push({ s, ...best }); }
      sw.sort((a, b) => Math.abs(b.x) - Math.abs(a.x));
      const tag = { roll: "from the roll (luck)", moves: "from the turn’s moves", est: "≈ estimate" };
      ws.innerHTML = sw.slice(0, 4).map((x) => { const w = this._rvStepWhat(x.s), v = Math.round(x.x * 100); return `<button type="button" class="rs-key" data-rvws="${x.s}"><i class="pc-${x.p} rvw-dot ${v >= 0 ? "up" : "dn"}" aria-hidden="true">${v >= 0 ? "▲" : "▼"}</i><span class="t">${esc(w.head.split(" · ")[0])}</span><span class="x">${esc(w.head.split(" · ")[1] || "")}<small class="w">${esc(this._rvNm(x.p))}: ${tag[x.k]}</small></span><b class="${v >= 0 ? "pos" : "neg"}">${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v)}%</b></button>`; }).join("") || `<p class="rs-lost">The numbers are still coming in.</p>`;
      ws.querySelectorAll("[data-rvws]").forEach((b) => b.addEventListener("click", () => { this._rvWc = +b.dataset.rvws; this._rvWcAuto = false; this._rvWinTabPaint(el, O, ds); el.querySelector(".rv-scroll").scrollTop = 0; }));
    }
  },

  // Luck
  _rvTabLuck(ds) {
    const R = this._rv, LK = this._lkState(), pid = this._rvPid;
    if (LK.na) return { html: `<section class="rv-card"><div class="rv-gt"><b>Luck</b></div><p class="rs-lost">Luck in win chance is not available for this game: ${esc(LK.na)}.</p></section>` };
    if (!LK.done || LK.cover < 0.9) return { html: `<section class="rv-card rt"><div class="rv-gt"><b>Luck</b></div>${this._rvTableProg(R, LK) || `<p class="rs-lost">${LK.done ? "Luck could not be measured for enough of this game's rolls." : "The luck check has not run for this game yet."}</p>`}</section>` };
    const U = (this._lkUi ||= { open: false, pid: null, sort: "size", all: false });
    if (U.pid == null || !this.players[U.pid]) U.pid = pid;
    const L = this._rvLuck(pid);
    const bars = this.players.map((p) => { const wv = LK.tot[p.id], d = !L || L.na ? null : L.all?.[p.id], t = d ? tileOf({ me: d }) : null, wd = Math.min(50, (Math.abs(wv) / 0.5) * 50), c = Math.round(wv * 100) > 0 ? "pos" : Math.round(wv * 100) < 0 ? "neg" : ""; return `<span class="pc-${p.id} lkx-n">${this._av(p, "rt-av")}${this._rvIsYou(p.id) ? "You" : esc(p.name)}</span><i class="tr"><i class="z"></i><i class="${wv < 0 ? "neg" : "pos"}${this._rvIsYou(p.id) ? "" : ` pc-${p.id} opp`}" style="${wv < 0 ? "right" : "left"}:50%;width:${wd.toFixed(1)}%"></i></i><b class="${c}${this._rvIsYou(p.id) ? "" : ` pc-${p.id} opp`}">${wpText(wv)}${t ? `<small title="Cards above or below what the dice were expected to give">${esc(cardsWord(t.n))}</small>` : ""}</b>`; }).join("");
    const html = `<section class="rv-card rvx lkx"><div class="rv-gt"><b>Luck, in win chance</b><small>dice, steals, card draws, seat order</small></div><div class="lkx-g">${bars}<span></span><span class="lkx-sc" aria-hidden="true"><i style="left:0">−50%</i><i style="left:50%">0</i><i style="left:100%">+50%</i></span><span></span></div></section>
      <section class="rv-card rt rvx">${this._lkDetailsHtml(LK, true)}</section>`;
    return { html }; // (its buttons are bound with the rest: _rvBindTable)
  },

  // Moves
  /** v1.68 the move list as compact rows (44px touch targets): turn in words, the verdict word with its icon and colour, the move, the cost.
   *  "Mistakes" (could be better and worse) is the default; the choice is remembered. */
  _rvMovesCard(ds, you, nm) {
    let f = "mistakes"; try { f = localStorage.getItem("colonist_review_moves") === "all" ? "all" : "mistakes"; } catch (_) { /* private mode */ }
    const bad = new Set(IMP), list = f === "all" ? ds : ds.filter((d) => bad.has(d.cls));
    const sg = (v) => sgn(v * 100), tw = this._rvTW(), maxGap = Math.max(0.01, ...list.map((d) => d.gap || 0)); // v1.87: a bar per move, its length the win chance given up
    const rows = list.map((d) => `<button type="button" class="mv-r c-${d.cls}" data-rvj="${d.i}" data-rvq="all"><span class="mv-t"${d.k === "setup" ? ' data-nl="Start" title="Set-up"' : ""}>${d.k === "setup" ? "Set-up" : `${tw} ${d.t}`}</span><span class="mv-m"><b class="mv-v">${badge(d.cls, "sm")}${d.cls === "missed" ? "Missed" : CLS[d.cls][0]}</b><span class="mv-w">${esc(this._rvShort(d))}</span></span><em class="mv-c${d.cls === "close" ? " neu" : ""}">${d.gap >= 0.01 ? `${sg(-d.gap)}%<i class="mv-bar2" style="--w:${Math.max(8, Math.round((d.gap / maxGap) * 100))}%" aria-hidden="true"></i>` : ""}</em></button>`).join("");
    const seg = [["mistakes", "Mistakes"], ["all", "All"]].map(([k, l]) => `<button type="button" class="${k === f ? "on" : ""}" aria-pressed="${k === f}" data-rvmf="${k}">${l}</button>`).join("");
    return `<section class="rv-card mv-card"><div class="rv-gt"><b>${you ? "Your" : `${nm}’s`} moves</b><div class="km-seg mv-seg" role="group" aria-label="Which moves">${seg}</div></div>${rows || `<p class="rs-lost">No mistakes in ${you ? "your" : "their"} moves. Switch to All to see every move.</p>`}</section>`;
  },
  _rvBindMoves(root) {
    root.querySelectorAll("[data-rvmf]").forEach((b) => b.addEventListener("click", () => { try { localStorage.setItem("colonist_review_moves", b.dataset.rvmf); } catch (_) { /* private mode */ } this._rvDrawReview(); }));
  },
  _rvTabMoves(ds, res, rv) {
    const pid = this._rvPid, you = this._rvIsYou(pid), nm = esc(this.players[pid]?.name || ""), sum = summarize(rv.results), T = this._rvT || this._rvTotals(ds), imp = this._rvImp(ds), first = imp.length ? imp[0].i : ds[0]?.i;
    const sg = (v) => sgn(v * 100);
    const html = `${ds.length ? `<button type="button" class="rv-btn pri rs-go" data-rvj="${first}" data-rvq="${imp.length ? "imp" : "all"}" data-rvfirst>${IC.step}Step through ${you ? "your" : `${nm}’s`} moves${imp.length ? ` · ${imp.length} to look at` : ""}</button>` : ""}
      ${sum.lost != null ? `<section class="rv-card"><p class="rs-lost">${sum.n} ${sum.n === 1 ? "move" : "moves"} that mattered · about ${sum.lost}% win chance lost per move${T.capped ? ` · ${you ? "your" : "the"} moves are capped at the ${T.cap}% ${you ? "you" : "they"} could have had` : ""}</p></section>` : ""}${this._rvMovesCard(ds, you, nm)}`;
    return { html };
  },
  _rvOverviewMid(ds, res, rv) {
    const el = this._rvEl, pid = this._rvPid, sum = summarize(rv.results);
    const mid = !!this._rvMid, prov = !this._rvReviewComplete(pid);
    const hist = !mid && !prov ? this._rvLogGame(pid) : this._rvHistory();
    const lv = this.players[pid]?.isHuman ? null : this._rvLevel(this.players[pid]), you = this._rvIsYou(pid), nm = esc(this.players[pid]?.name || "");
    const cmp = mid || prov || lv ? { text: "" } : this._rvCompare(hist);
    // v1.29 a bot is compared with its own level's band (bands.js), not with your games
    const cmpText = lv ? (lv.band ? `${lv.label} bots usually score ${Math.round(lv.band[0])} ± ${Math.round(lv.band[1])} on their own moves${prov ? " (the deep check)" : ""}.` : "") : mid ? "" : prov ? "" : rv.midCheck ? `Checked during the game · not in your average. ${cmp.text}` : cmp.text;
    const T = this._rvTotals(ds), luck = this._rvLuck(pid);
    const sg = (v) => sgn(v * 100); // v: a fraction of win chance (gp / 100): whole percent, real minus sign
    const chips = CLASSES.map((c) => `<span class="rs-cnt${sum.cls[c] ? "" : " zero"}">${badge(c, "sm")}<b>${sum.cls[c]}</b><small>${c === "missed" ? "Missed" : CLS[c][0]}</small></span>`).join("");
    const ico = IC.next.replace("<svg", '<svg class="chev"');
    const imp = this._rvImp(ds);
    const better = imp.slice(0, 5).map((d) => `<button type="button" class="rs-key rs-imp" data-rvj="${d.i}" data-rvq="imp">${badge(d.cls)}<span class="t">${this._rvWhen(d)}</span><span class="x">${esc(this._rvTerse(d))}${d.x.why?.head ? `<small class="w">${esc(d.x.why.head)}</small>` : ""}</span><b class="neg">${sg(-d.gap)}%</b>${ico}</button>`).join("");
    this._rvT = T; // the win chance bookkeeping for the (i)
    const swings = ds.filter((d, k) => Math.abs(d.cp) >= 3 && !(k && (ds[k - 1].x.s ?? 0) === (d.x.s ?? 0))).sort((a, b) => Math.abs(b.cp) - Math.abs(a.cp)).slice(0, 3);
    const key = swings.map((lk) => `<button type="button" class="rs-key" data-rvj="${lk.i}"><i class="rs-b c-luck sm" aria-hidden="true">⚄</i><span class="t">${this._rvWhen(lk)}</span><span class="x">${esc(this._rvCause(ds, ds.indexOf(lk)))}</span><b class="${lk.cp >= 0 ? "pos" : "neg"}">${sg(lk.chance)}%</b>${ico}</button>`).join("");
    const tile = tileOf(luck);
    const first = imp.length ? imp[0].i : ds[0]?.i;
    const scroll = el.querySelector(".rv-scroll")?.scrollTop || 0;
    el.className = "rv rs tm";
    el.innerHTML = `${this._rvBar(mid ? "Your moves so far" : `${ds.length} decisions · ${prov ? "provisional" : ({ quick: "Quick model, rough", standard: "Standard model", deep: "Deep model" })[modelOfId(rv.engId)] || "Standard model"}`)}
      <div class="rv-scroll">
        ${this._rvProgHtml(pid)}
        ${mid ? `<section class="rv-card rv-midnote"><p><b>Up to turn ${rv.upto ?? this.turn}</b></p><button type="button" class="rv-btn pri" data-rvback-game>Back to the game</button></section>` : ""}
        <section class="rv-card rs-sum">
          ${this._rvStrip(sum.acc, cmp, mid, prov, sum.n)}
          <div class="rs-sl"><div><small>${you ? "Win chance lost by your moves" : "Win chance lost by moves"}</small><b class="${T.moves < 0 ? "neg" : ""}">${sgn(T.moves)}%</b></div>${(() => { const LK = this._lkState(), w = !LK.na && LK.done && LK.cover >= 0.9 ? LK.tot[pid] : null; // v1.31 design B: luck in win chance first, the cards under it
            if (w == null) return `<button type="button" class="rs-lt" data-rvluckgo aria-label="Dice luck: ${tile.n}, ${esc(tile.sub)}. Show the table"><small>Dice luck</small><b class="${tile.cls}">${tile.n}</b><em>${esc(tile.sub)}</em></button>`;
            const c = (Math.round(w * 100) > 0 ? "pos" : Math.round(w * 100) < 0 ? "neg" : "") + (you ? "" : ` pc-${pid} opp`);
            return `<button type="button" class="rs-lt" data-rvluckgo aria-label="Luck: ${wpText(w)} win chance; dice ${tile.n}, ${esc(tile.side || tile.sub)}. Show the table"><small>Luck</small><b class="${c}">${wpText(w)}</b><em>${esc(tile.n)} from the dice · ${esc(tile.side || "")}</em></button>`; })()}</div>
          ${sum.lost != null ? `<p class="rs-lost">${sum.n} ${sum.n === 1 ? "move" : "moves"} that mattered · about ${sum.lost}% win chance lost per move${T.capped ? ` · ${you ? "your" : "the"} moves are capped at the ${T.cap}% you could have had` : ""}</p>` : ""}
          <div class="rs-cnts">${chips}</div>
          ${cmpText ? `<p class="rv-cmpline">${esc(cmpText)}${cmp.m != null ? ` <span class="rv-keyme">▮ this game</span> <span class="rv-keyavg">● your average</span>` : ""}</p>` : ""}
        </section>
        ${better ? `<section class="rv-card rs-keys rs-better"><div class="rv-gt"><b>Weaker and errors</b><small>${imp.length} to look at</small></div>${better}</section>` : ""}
        ${ds.length ? `<button type="button" class="rv-btn pri rs-go" data-rvj="${first}" data-rvq="${imp.length ? "imp" : "all"}" data-rvfirst>${IC.step}Step through ${you ? "your" : `${nm}’s`} moves</button>` : ""}
        ${this._rvTableHtml(pid, pid) || this._rvLuckCard(luck, pid)}
        ${key ? `<section class="rv-card rs-keys rs-swings"><div class="rv-gt"><b>${swings.length} biggest swings</b><small>win chance, from dice and the others</small></div>${key}</section>` : ""}
        ${ds.length ? `<section class="rv-card rs-wcard"><div class="rv-gt"><b>Win chance</b><small>${you ? "you" : nm} thick · bars: dice and others <i class="kl"></i> ${you ? "your" : "their"} moves <i class="ks"></i></small></div>${this._rvChart(ds)}</section>` : ""}
        ${this._rvMovesCard(ds, you, nm)}
        ${mid ? "" : this._raBox?.() || ""}

      </div>`;
    el.querySelector(".rv-scroll").scrollTop = scroll;
    el.querySelector("[data-rvluckgo]")?.addEventListener("click", () => el.querySelector(".rs-dice")?.scrollIntoView({ block: "start", behavior: "smooth" }));
    this._rvBindTop(el);
    this._raBind?.(el);
    this._rvBindTable(el);
    this._rvBindMoves(el);
    el.querySelectorAll("[data-rvj]").forEach((b) => b.addEventListener("click", () => { this._rvQ = b.dataset.rvq || "all"; this._rvDrawReview(+b.dataset.rvj); }));
  },
  /** The dice luck of everyone at the table, yours first with the numbers behind it, and the one honest sentence. */
  _rvLuckCard(L, pid) {
    if (!L || L.na) return `<section class="rv-card rs-dice"><div class="rv-gt"><b>Dice luck</b></div><p class="rs-lost">${esc(L?.na || "not available")}. It needs the game's event log.</p></section>`;
    const me = L.me, order = [pid, ...this.players.map((p) => p.id).filter((q) => q !== pid)];
    const LKt = this._lkState(), rows = order.map((q) => { const d = L.all[q], t = tileOf({ me: d }), mine = q === pid; return `<div class="rs-lrow pc-${q}${mine ? " me" : ""}"><i></i><span class="n">${this._rvNm(q)}</span><span class="c">${d.got} of ${Math.round(d.exp)}</span><b class="${t.cls}">${t.n}${LKt && !LKt.na && LKt.done && LKt.cover >= 0.9 && LKt.tot[q] != null ? ` (${wpText(LKt.tot[q])} win chance)` : ""}</b><small>${esc(topText(d.top))}</small></div>`; }).join("");
    const you = this._rvIsYou(pid), nm = this.players[pid]?.name || "";
    return `<section class="rv-card rs-dice" id="rvdice"><div class="rv-gt"><b>Dice luck</b><small>cards collected · expected</small></div>${rows}
      <p class="rs-lost">${you ? "You" : esc(nm)}: ${me.got + (me.short || 0)} cards, ${Math.round(me.exp)} expected${me.blockedCards ? `; the robber took ${me.blockedCards}` : ""}.</p></section>`;
  },
  /** What could be better, largest gap first: could be better, mistakes, blunders and missed chances. */
  _rvImp(ds) { return ds.filter((d) => IMP.includes(d.cls)).sort((a, b) => b.gap - a.gap || a.i - b.i); },
  _rvStepDraw(ds) {
    const el = this._rvEl, d = ds.find((q) => q.i === this._rvStep), x = d.x, mid = !!this._rvMid;
    if (this._rvPbp && this._rvPbp.i !== d.i) this._rvPbp = null;
    if (this._rvPbp && this._rvLiveFlag) return; // the play-by-play stays as it is while a check runs
    const imp = this._rvImp(ds);
    if (this._rvQ === "imp" && !imp.some((q) => q.i === d.i)) this._rvQ = "all";
    if (/^q:/.test(this._rvQ || "")) this._rvQ = normQuality(this._rvQ.slice(2)) ? `q:${normQuality(this._rvQ.slice(2))}` : "all"; // w42 an older filter (q:best, q:close) is the Good filter now
    if (/^q:/.test(this._rvQ || "") && qualityOf(d) !== this._rvQ.slice(2)) this._rvQ = "all"; // (a move outside the filter: the whole list)
    const qf = /^q:/.test(this._rvQ || ""), list = this._rvQ === "imp" ? imp : qf ? ds.filter((q) => qualityOf(q) === this._rvQ.slice(2)) : ds, k = list.findIndex((q) => q.i === d.i);
    const show = this._rvAB = this._rvAB || "both", me = this._rvPid;
    const noA = d.same;
    const shown = show === "A" && !noA ? d.bseats : d.seats, sg = (v) => `${sgn(v * 100)}%`;
    const who = this._rvNm(me);
    const groups = [];
    ds.forEach((q) => { const key = q.k === "setup" ? "Setup" : `${this._rvTW()} ${q.t}`; let g = groups[groups.length - 1]; if (!g || g.key !== key) groups.push((g = { key, items: [] })); g.items.push(q); });
    const strip = groups.map((g) => `<div class="rs-g"><small>${g.key}</small><div>${g.items.map((q) => `<button type="button" data-rvj="${q.i}" class="rs-chip${q.i === d.i ? " on" : ""}" aria-label="${g.key}: ${CLS[q.cls][0]}">${q.cls === "triv" ? '<i class="rs-dot" title="No real choice"></i>' : badge(q.cls, "sm")}</button>`).join("")}</div></div>`).join("");
    const sameBoard = el.classList.contains("step") && this._rvBoardKey === `${d.i}|${show}` && el.querySelector(".rs-board canvas");
    const scrub = el.querySelector(".rs-strip")?.scrollLeft || 0;
    const prov = !this._rvReviewComplete(this._rvPid);
    const A = noA ? "" : `<div class="a${show === "B" ? " dim" : ""}" data-rvab="A"><s>A</s><small>${aLabel(d)} · win chance</small><b>${esc(tradeShow(x.best.label))}</b><i>${d.A}%</i></div>`;
    const B = `<div class="b${show === "A" && !noA ? " dim" : ""}" data-rvab="B"><s class="alt">B</s><small>${who} did · win chance</small><b>${esc(tradeShow(x.label))}</b><i>${d.B}%</i></div>`;
    const tvs = this._tvEnsure(d, ds, this._tvKeep), ov = tvs.ov;
    const cc = isCloseCall(d.gp, d.gap, d.se) && d.cls !== "triv"; // w67 a gap inside twice its own margin: a close call, whatever the class says (never "Good" next to a cost, never "Mistake" on noise)
    const cardHtml = `${this._rcLine(d)}${ov ? "" : `<div class="rs-h${cc ? " dp-cch" : ""}">${cc ? closeHead() : gradeHead(d)}<span>${this._rvKind(d)}</span><em class="${cc || d.cls === "close" || (["good", "great"].includes(qualityOf(d)) && d.gp) ? "neu" : d.gp ? "neg" : "pos"}">${cc ? `<span data-i18n-skip>≈ ${d.gp}%</span>` : d.gp ? `B costs ${d.gp}%` : "±0"}${d.gp && d.se ? `<small class="dp-gpm"> (±${pmText(d.se)}%)</small>` : ""}</em></div>${this._dpNote?.(d) || ""}
        <p class="rs-s">${cc ? closeLine(d) : this._rvLine(d)}</p>
        ${this._rfHtml?.(d) || ""}
        ${noA || d.cls === "close" ? "" : whyHtml(x.why)}
        ${this._exBox(d)}
        <div class="rs-ab${noA ? " one" : ""}">${A}${B}</div>
        ${this._dpStepHtml?.(d) || ""}
        ${decisionMap(this, d, { did: this._rvIsYou(me) ? "You did" : "Played", better: cc ? "Other option" : "Better", live: false, you: me })}
        ${noA ? "" : aimHtml(x, who, (v) => `${Math.round(v * 100)}%`)}
        ${this._lkSplitHtml(d, ds, sg)}`}
        ${d.k === "setup" ? "" : this._tvHtml(d, ds, this._tvKeep)}
        ${d.k === "setup" ? `<div class="rs-strip" role="tablist" aria-label="Your decisions">${strip}</div><div class="rs-nav"><button type="button" class="rv-btn" data-rvnav="-1" ${k ? "" : "disabled"} aria-label="Previous decision">${IC.prev}Previous</button><button type="button" class="rv-btn rs-ov" data-rvallmoves>${mid ? "Overview" : "All moves"}</button><button type="button" class="rv-btn pri" data-rvnav="1" ${k < list.length - 1 ? "" : "disabled"} aria-label="Next decision">Next${IC.next}</button></div>` : `${this._rvQ === "walk" || qf ? `<div class="rs-nav"><button type="button" class="rv-btn" data-rvnav="-1" ${k ? "" : "disabled"} aria-label="Previous decision">${IC.prev}Previous</button><button type="button" class="rv-btn pri" data-rvnav="1" ${k < list.length - 1 ? "" : "disabled"} aria-label="Next decision">Next${IC.next}</button></div>` : ""}${this._tvCardsHtml(d, ds)}<button type="button" class="rv-btn tv-all" data-rvallmoves>${mid ? "Overview" : "All moves"}</button>`}`;
    const evalHtml = `<b>${pct(shown[me] / (shown.reduce((a, c) => a + c, 0) || 1))}</b>${this._rvStack(shown)}`;
    const wcHtml = this._rvLegend(shown);
    const bindCard = (root) => {
      root.querySelectorAll("[data-rvallmoves]").forEach((b) => b.addEventListener("click", () => { this._rvStep = null; this._rvPbp = null; this._rvStepFrom = null; if (!this._rvMid) this._rvTab = "moves"; this._rvDrawReview(); })); // (the card is redrawn while a check runs: bound here too)
      this._tvBind(root, d, ds); this._exBind?.(root, d);
      root.querySelectorAll("[data-rvj]").forEach((b) => b.addEventListener("click", () => { this._rvQ = "all"; this._rvDrawReview(+b.dataset.rvj); }));
      root.querySelectorAll("[data-rvrf]").forEach((b) => b.addEventListener("click", () => { const i = +b.dataset.rvrf; b.disabled = true; this._rv?.rfFail?.delete(i); this._rfRunNow?.(i); }));
      root.querySelectorAll("[data-rvwhy]").forEach((b) => b.addEventListener("click", () => { this._rvInfoOpen = true; this._rvShowInfo(); }));
      root.querySelectorAll("[data-rvnav]").forEach((b) => b.addEventListener("click", () => { const n = list[k + +b.dataset.rvnav]; if (n) this._rvDrawReview(n.i); }));
      root.querySelectorAll("[data-rvab]").forEach((b) => b.addEventListener("click", () => { const v = b.dataset.rvab; this._rvAB = v === this._rvAB && v !== "both" ? "both" : v; this._rvDrawReview(); }));
      root.querySelectorAll("[data-rvlx]").forEach((b) => b.addEventListener("click", () => { const v = b.dataset.rvlx; this._lkOpen = this._lkOpen === v ? null : v; const c = el.querySelector(".rs-card .rs-lkw"); if (c) { const n = document.createElement("div"); n.innerHTML = this._lkSplitHtml(d, ds, sg); c.replaceWith(n.firstElementChild); bindCard(el.querySelector(".rs-card .rs-lkw")); } }));
    };
    if (this._rvLiveFlag && sameBoard) { // a running check refreshed a number: the board stays as it is
      el.querySelector(".rs-card").innerHTML = cardHtml; el.querySelector(".rs-eval").innerHTML = evalHtml; const wcEl = el.querySelector(".rs-wc"); if (wcEl) wcEl.innerHTML = wcHtml;
      const pr = el.querySelector(".rv-prog"), nh = this._rvProgHtml(this._rvPid);
      if (pr || nh) { const tmp = document.createElement("div"); tmp.innerHTML = nh; if (pr && tmp.firstElementChild) pr.replaceWith(tmp.firstElementChild); else if (pr) pr.remove(); else if (tmp.firstElementChild) el.querySelector(".rs-stage").before(tmp.firstElementChild); this._rvBindProg(el); }
      bindCard(el.querySelector(".rs-card")); stripTo(el);
      return;
    }
    // v1.29 whose moves: everyone at the table with recorded choices (you, the bots, each person in pass & play)
    const many = !mid && this.players.filter((p) => this._rvTodo(p.id).length && (p.isHuman || this._rv.bots)).length > 1;
    const whoBtn = many ? `<button type="button" class="rv-btn rs-who" data-rvwho aria-haspopup="menu" aria-label="Whose moves: ${who}. Change">${this._av(this.players[me], "rt-av")}<i class="cv" aria-hidden="true"></i></button>` : "";
    el.className = `rv rs step tm${mid ? " noboard" : ""}${x.why && !noA ? " hw" : ""}`; el.dataset.show = show;
    el.innerHTML = `<div class="rv-bar rs-bar${whoBtn ? " w" : ""}"><button type="button" class="rv-btn" data-rvclose-step aria-label="${mid ? "Back to the overview" : this._rvStepFrom ? "Back to the review" : "Back to the results"}">${IC.back}</button><div><h3>${this._rvIsYou(me) ? "You" : esc(this.players[me].name)} · moves</h3><small>${this._rvWhen(d)} · ${d.k === "setup" ? `${k + 1} of ${list.length}` : (() => { const tt = this._tvTurns(ds); return `${tt.findIndex((x) => x.T === this._tv?.T) + 1} of ${tt.length}`; })()}${this._rvQ === "imp" ? " · could be better" : ""}${prov ? " · provisional" : ""}</small></div>${whoBtn}<button type="button" class="rv-btn rv-i" data-rvinfo aria-label="About this review">${IC.info}</button></div>
      ${this._rvProgHtml(this._rvPid)}
      <div class="rs-stage"><div class="rs-eval">${evalHtml}</div>
        ${mid ? "" : `<div class="rs-board"><canvas></canvas><svg class="rs-marks" aria-hidden="true"></svg><div class="rs-wc" title="Tap for names">${wcHtml}</div><button type="button" class="rs-pbp" data-rvpbp aria-label="Play by play: every move since your last decision">${IC.step}<span>Play</span></button>${noA ? "" : `<div class="rs-tog" role="group" aria-label="Show on the board"><button type="button" data-rvab="A" class="${show === "A" ? "on" : ""}" aria-label="Better move"><s>A</s></button><button type="button" data-rvab="both" class="${show === "both" ? "on" : ""}">A + B</button><button type="button" data-rvab="B" class="${show === "B" ? "on" : ""}" aria-label="What you did"><s class="alt">B</s></button></div>`}</div>`}</div>
      <div class="rs-card">${cardHtml}</div>`;
    const sc = el.querySelector(".rs-strip"); if (sc) { sc.scrollLeft = scrub; { const c = el.querySelector(".rs-chip.on"); if (c) sc.scrollLeft = c.offsetLeft - sc.clientWidth / 2 + c.offsetWidth / 2; } }
    this._rvBindTop(el);
    el.querySelectorAll("[data-rvclose-step]").forEach((b) => b.addEventListener("click", () => this._rvStepBack()));
    el.querySelector("[data-rvwho]")?.addEventListener("click", (e) => { e.stopPropagation(); this._rvWhoPop(); });
    bindCard(el);
    el.querySelector(".rs-wc")?.addEventListener("click", (e) => e.currentTarget.classList.toggle("open")); // v1.67 the legend is small chips; a tap shows the names
    el.querySelector("[data-rvpbp]")?.addEventListener("click", () => this._rvPbpOpen(d, ds));
    let x0 = null;
    [el.querySelector(".rs-stage"), el.querySelector(".rs-card")].forEach((n) => { if (!n) return; n.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true }); n.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (!this._rvPbp && Math.abs(dx) > 50) { if (d.k === "setup" || this._rvQ === "walk") { const nx = list[k + (dx < 0 ? 1 : -1)]; if (nx) this._rvDrawReview(nx.i); } else this._tvStep(dx < 0 ? 1 : -1, d, ds); } }, { passive: true }); });
    if (!mid) { this._rvBoard(d, show); try { gameOdds(this); } catch (_) { /* the play-by-play's win chance warms up (worker, cached per game) */ } }
    if (this._rvPbp && !mid) this._rvPbpGo(d, ds, this._rvPbp.j); // back from A/B toggle etc. while playing by play
    this._rfKick?.(d);
  },
  /** v1.31 design B: "Since your last move: Luck +2% · Others +1% · Your move ±0". Luck = the chance events in between (src/review-luck.js),
   *  Others = the rest of "Dice & others" (the others' moves, and the estimate moving between two moments). Each folds open: Luck to every
   *  roll / steal / card draw with its effect, Others to the others' checked moves in between. Without luck numbers: "Dice & others" as before. */
  _lkSplitHtml(d, ds, sg) {
    const me = this._rvPid, k = ds.indexOf(d), from = k > 0 ? ds[k - 1].x.e ?? 0 : 0, to = d.x.e ?? 0;
    const lead = `<span>${d === ds[0] ? `At the start everyone had ${Math.round(100 / Math.max(1, this.players.length))}%` : `Since ${this._rvIsYou(me) ? "your" : "their"} last move`}</span>`, lead2 = `<span>${d === ds[0] ? "From the start" : "Since last move"}</span>`;
    const mv = `<b class="${d.cls === "close" ? "neu" : d.gp ? "neg" : "pos"}">${this._rvIsYou(me) ? "Your move" : "Move"} ${d.gp ? sg(-d.gap) : "±0"}</b>`;
    const LK = this._lkState(), lk = !LK.na && LK.cover >= 0.9 ? this._lkBetween(me, from, to) : null;
    if (!lk || lk.missing) return `<div class="rs-lkw"><div class="rs-lk">${lead}<b class="${d.cp >= 0 ? "pos" : "neg"}">Luck (dice, steals, cards) ${sg(d.chance)}</b>${mv}</div></div>`;
    const oth = d.chance - lk.sum, c = (v) => (Math.round(v * 100) > 0 ? "pos" : Math.round(v * 100) < 0 ? "neg" : "");
    const open = this._lkOpen;
    const btn = (key, label, v) => `<button type="button" class="lk" data-rvlx="${key}" aria-expanded="${open === key}"><b class="${c(v)}">${label} ${wpText(v)}</b><i aria-hidden="true">${open === key ? "▲" : "▼"}</i></button>`;
    let panel = "";
    if (open === "luck") {
      const chip = (x) => { const w = x.w, t = Math.abs(w) < 0.01 ? wpText(w, 1) : wpText(w), lab = x.ev.kind === "dice" ? String(x.ev.roll) : x.ev.kind === "steal" ? "steal" : "card"; return `<i class="${c(w * 10)}" title="${esc(this._lkWhat(x.ev, me))}"><b>${lab}</b>${t}</i>`; };
      panel = `<div class="rs-lx" role="region" aria-label="Luck since the last move">${lk.list.length ? `<div class="chips">${lk.list.map(chip).join("")}</div>` : "<p>No roll in between.</p>"}</div>`;
    } else if (open === "oth") {
      const R = this._rv, moves = [];
      Object.values(R?.revs || {}).forEach((rv) => (rv?.results || []).forEach((x) => { if (rv.pid !== me && x.e != null && x.e >= from && x.e < to && (!x.skip || x.skip === "trivial") && x.win != null) moves.push({ x, pid: rv.pid }); }));
      moves.sort((a, b) => a.x.e - b.x.e);
      const li = moves.slice(0, 12).map(({ x, pid }) => { const gp = gpOf(x); return `<li><span>${this._rvNm(pid)}: ${esc(this._rvTerse({ x, cls: clsOf(x), k: x.k, same: !x.best }).replace(/ → .*/, ""))}</span><b class="${gp >= 1 ? "neg" : ""}">${gp >= 1 ? `their slip −${gp}%` : "fine"}</b></li>`; }).join("");
      const gam = lk.theirs.map((x) => `<li><span>${esc(this._lkWhat(x.ev, me))}</span><b class="${c(x.w * 10)}">${Math.abs(x.w) < 0.01 ? wpText(x.w, 1) : wpText(x.w)}</b></li>`).join("");
      panel = `<div class="rs-lx" role="region" aria-label="The others since the last move">${moves.length ? `<ol>${li}</ol>` : ""}${gam ? `<ol>${gam}</ol>` : ""}${moves.length || gam ? "" : "<p>Not checked yet.</p>"}</div>`;
    }
    return `<div class="rs-lkw"><div class="rs-lk lk2">${lead2}${btn("luck", "Luck", lk.sum)}${btn("oth", "Others", oth)}${mv}</div>${panel}</div>`;
  },
  /** Named win chances for the board corner: you first, then the others by chance, one short line each. */
  _rvLegend(seats, est = false) {
    const me = this._rvPid, sum = seats.reduce((a, b) => a + b, 0) || 1;
    const order = [me, ...this.players.map((p) => p.id).filter((q) => q !== me).sort((a, b) => seats[b] - seats[a])];
    return order.map((q) => `<span class="pc-${q}${q === me ? " me" : ""}"><i></i><em>${this._rvNm(q)}</em><b>${est ? "≈" : ""}${Math.round((seats[q] / sum) * 100)}%</b></span>`).join("");
  },
  _rvPName(pid) { const p = this.players[pid]; return !p ? "Someone" : p.isHuman && !this.hotseat ? "You" : esc(p.name); },
  /** Every move between your previous decision and this one, as beats: a roll (with who got what), a build, a trade, the robber, a steal, a card. */
  _rvBeats(d, ds) {
    const st = this._st, ev = this.stats.ev, k = ds.indexOf(d), from = k ? ds[k - 1].x.e : 0, to = d.x.e;
    const s0 = k ? ds[k - 1].x.s : 0, RN = RKEYS.map(rname), me = this._rvPid;
    const beats = [], nm = (q) => this._rvPName(q);
    // v1.31 the luck of each roll / steal / card draw for this seat (src/review-luck.js), when computed
    const LKm = new Map(); try { if (!this._lkNa()) this._lkList(me).filter((x) => x.own).forEach((x) => LKm.set(x.ev.kind === "dice" ? `d${x.ev.s}` : `e${x.ev.e}`, x.w)); } catch (_) { /* no luck numbers */ }
    const lkTxt = (w, first) => { if (w == null) return ""; const nl = isNL(), you = this._rvIsYou(me), who = esc(this.players[me]?.name || ""), t = you ? (nl ? "jouw geluk" : "your luck") : nl ? `geluk van ${who}` : `luck of ${who}`; return `<span data-i18n-skip>${first ? t[0].toUpperCase() + t.slice(1) : ` · ${t}`} ${Math.abs(w) < 0.01 ? wpText(w, 1) : wpText(w)}</span>`; };
    const roll = (s, cursor) => {
      const step = st.steps[s - 1]; if (!step) return;
      const got = new Map();
      (st.stepEvents[s] || []).forEach((e) => { const g = st.evIx.get(e); if (e[1] === "P" && g >= from && g < to) { const o = got.get(e[2]) || { n: 0, r: {} }; o.n += e[5] || 1; o.r[e[4]] = (o.r[e[4]] || 0) + (e[5] || 1); got.set(e[2], o); } });
      const sum = step[2] + step[3];
      const parts = [...got].sort((a, b) => (a[0] === me ? -1 : b[0] === me ? 1 : 0)).map(([q, o]) => (q === me ? `${nm(q)} +${Object.entries(o.r).map(([r, n]) => `${n} ${RN[r]}`).join(" +")}` : `${nm(q)} +${o.n} ${o.n === 1 ? "card" : "cards"}`));
      beats.push({ s, upto: cursor, who: step[1], chip: String(sum), head: `${nm(step[1])} rolled ${sum}`, sub: (sum === 7 ? "The robber moves and big hands are halved." : parts.length ? parts.join(" · ") : "Nobody got cards.") + lkTxt(LKm.get(`d${s - 1}`)), sev: sum === 7 });
    };
    let last = s0;
    for (let g = from; g < to; g += 1) {
      const e = ev[g]; if (!e) continue;
      while (last < e[0]) { last += 1; roll(last, g); }
      const [, c, a, b, x, y] = e;
      if (c === "P") continue;
      const nmA = nm(a), obj = { s: e[0], upto: g + 1, who: a };
      if (c === "b" && b === "r") beats.push({ ...obj, chip: "road", head: `${nmA} built a road`, focus: { edge: x } });
      else if (c === "b" && b === "h") beats.push({ ...obj, chip: "ship", head: `${nmA} built a ship` });
      else if (c === "b" && b === "s") beats.push({ ...obj, chip: "settl.", head: `${nmA} built a settlement`, focus: { node: x } });
      else if (c === "b" && b === "c") beats.push({ ...obj, chip: "city", head: `${nmA} built a city`, focus: { city: x } });
      else if (c === "R") beats.push({ ...obj, chip: "robber", head: `${nmA} moved the robber`, sub: `To ${this._hexName?.(b) ?? "another tile"}.`, focus: { hex: b } });
      else if (c === "t") beats.push({ ...obj, chip: "steal", head: `${nmA} stole a card`, sub: `From ${nm(b)}.${lkTxt(LKm.get(`e${g}`))}` });
      else if (c === "x") beats.push({ ...obj, chip: "trade", head: `${nmA} traded with ${nm(b)}`, sub: `${x} for ${y} card${y === 1 ? "" : "s"}.` });
      else if (c === "k") beats.push({ ...obj, chip: "bank", head: `${nmA} traded with the bank`, sub: `Gave ${x} ${RN[b]} for 1 ${RN[y]}.` });
      else if (c === "d") beats.push({ ...obj, chip: "7", head: `${nmA} handed back ${b} cards` });
      else if (c === "v") beats.push({ ...obj, chip: "card", head: `${nmA} bought a development card`, ...(LKm.has(`e${g}`) ? { sub: lkTxt(LKm.get(`e${g}`), true) } : {}) });
      else if (c === "y") beats.push({ ...obj, chip: "card", head: `${nmA} played a development card` });
    }
    while (last < d.x.s && last < st.N) { last += 1; roll(last, to); }
    // eng-147 from the first decision of the game, the play-by-play starts at the empty board (the seat order)
    if (!from && this.players.length > 1) beats.unshift({ s: 0, upto: 0, who: -1, start: true, chip: "start", head: "Empty board", sub: "Before the first placement: the seat order on this board, equal players." });
    return beats;
  },
  /** Open the play-by-play of the moves leading to this decision: the board steps through them, the card says what happened. */
  _rvPbpOpen(d, ds) {
    if (!this._st) return;
    if (!this._st.evIx) this._st.evIx = new Map(this.stats.ev.map((e, i) => [e, i]));
    this._rvPbp = { i: d.i, j: 0, beats: this._rvBeats(d, ds) };
    this._rvPbpGo(d, ds, 0);
  },
  _rvPbpGo(d, ds, j) {
    const el = this._rvEl, P = this._rvPbp;
    if (!el || !P || P.i !== d.i) return;
    const B = P.beats, n = B.length;
    if (!n) { this._rvPbp = null; return; }
    j = Math.max(0, Math.min(n - 1, j)); P.j = j;
    const b = B[j], me = this._rvPid;
    const strip = B.map((q, i) => `<button type="button" data-rvbeat="${i}" class="rs-chip pb${i === j ? " on" : ""}${q.who === me ? " mine" : ""}" aria-label="${esc(q.head)}"><span class="pc-${q.who >= 0 ? q.who : me}"><i></i></span><small>${q.chip}</small></button>`).join("");
    const card = el.querySelector(".rs-card");
    card.innerHTML = `<div class="rs-h pb-h"><span class="pc-${b.who >= 0 ? b.who : me} pb-dot"><i></i></span><b>${b.head}</b><em>${j + 1} of ${n}</em></div>
      <p class="rs-s">${b.sub || "&nbsp;"}</p>
      <div class="rs-strip" role="tablist" aria-label="Moves">${strip}</div>
      <div class="rs-nav pb-nav"><button type="button" class="rv-btn" data-rvbeatnav="-1" ${j ? "" : "disabled"} aria-label="Previous move">${IC.prev}</button><button type="button" class="rv-btn pri" data-rvbeatnav="1" ${j < n - 1 ? "" : "disabled"} aria-label="Next move">Next${IC.next}</button><button type="button" class="rv-btn" data-rvpbpx>${this._rvIsYou(me) ? "Your" : "Their"} decision</button></div>`;
    card.querySelectorAll("[data-rvbeat]").forEach((x) => x.addEventListener("click", () => this._rvPbpGo(d, ds, +x.dataset.rvbeat)));
    card.querySelectorAll("[data-rvbeatnav]").forEach((x) => x.addEventListener("click", () => this._rvPbpGo(d, ds, j + +x.dataset.rvbeatnav)));
    card.querySelector("[data-rvpbpx]").addEventListener("click", () => { this._rvPbp = null; this._rvDrawReview(); });
    stripTo(card);
    el.classList.add("pbp");
    // the board at the moment after this move; a ring on what was just built or moved
    this._rpSeek(b.s, b.upto);
    // v1.28 the running win chance at this move: the Replay's estimate (≈, src/replay-odds.js); the decision itself keeps the review's numbers
    const wc = el.querySelector(".rs-wc");
    if (wc) {
      const O = this._rvOdds(), key = (this._rvPbpSeq = (this._rvPbpSeq || 0) + 1);
      if (!wc.classList.contains("est")) wc.innerHTML = "<span>Win chance ≈ …</span>"; // (not the decision's numbers while it computes)
      wc.classList.add("est");
      if (!O.na && b.start && O.seat) { wc.classList.remove("est"); wc.innerHTML = this._rvLegend(O.seat); }
      else if (!O.na) O.at(b.s, b.upto).then((p) => { if (p && this._rvPbpSeq === key && this._rvPbp?.i === d.i && wc.isConnected) wc.innerHTML = this._rvLegend(p, true); });
      else wc.innerHTML = `<span>Win chance n/a</span>`;
    }
    this.boardRenderer?.requestDraw?.();
    const svg = el.querySelector(".rs-marks"), box = el.querySelector(".rs-board");
    if (svg && box) {
      const w = Math.round(box.getBoundingClientRect().width), h = Math.round(box.getBoundingClientRect().height);
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      const g = this.geometry;
      (this._rpMarks = () => { let ring = "";
      if (b.focus) { const p = rvPos(g, b.focus), [x, y] = this._rpXY(p), r = p.hex ? g.hexSize * this._rpU() * (this._b3d?.lent?.up ? 0.84 : 0.6) : p.edge ? 15 : 18; const m = { c: [x, y], r, sw: [7, 3.6], ...slim(this, b.focus) }; ring = outline(m, `stroke="#fff" stroke-width="${m.sw[0]}"`) + outline(m, `stroke="var(--accent, #F0B45C)" stroke-width="${m.sw[1]}"`); }
      svg.innerHTML = ring; })();
    }
    el.querySelector(".rs-tog")?.setAttribute("hidden", "");
  },
  _rvBindProg(el) {
    el.querySelector("[data-rvstop]")?.addEventListener("click", () => { this._rvStop(); this._rvLive(true); });
    el.querySelector("[data-rvj]")?.addEventListener("click", () => {});
  },
  _rvCloseBoard() { if (this._rpSaved && this._rvBoardKey) { try { this._rpClose(); } catch (_) { /* none open */ } } this._rvBoardKey = null; },
  /** The Replay's renderer into our canvas: the position just before the decision, zoomed to A and B. */
  _rvBoard(d, show) {
    const el = this._rvEl, box = el.querySelector(".rs-board"), cv = box?.querySelector("canvas");
    if (!cv || !this._st) return;
    this._b3d?.room4?.(box); this._rvReboard = () => { if (this._rvEl?.contains(box)) this._rvBoard(d, show); };
    const br = box.getBoundingClientRect(), w = Math.round(br.width), h = Math.round(br.height);
    if (w < 20 || h < 20) return;
    const st = this._st, rec = this._rv.recs[d.i];
    this._rpOpen(cv, w, h);
    if (!st.evIx) st.evIx = new Map(this.stats.ev.map((e, i) => [e, i]));
    this._rpSeek(rec.s, rec.e);
    const A = d.same ? null : d.x.best?.focus, B = d.x.focus;
    const g = this.geometry, W = !d.same && d.x.why?.mark, pts = [A, B, ...(W ? [...(W.nodes || []).map((node) => ({ node })), ...(W.edges || []).map((edge) => ({ edge }))] : [])].filter(Boolean).map((f) => rvPos(g, f));
    const fit = this._rpFitView(w, h, 8);
    if (pts.length) {
      const m = g.hexSize * 1.7, xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      const minX = Math.min(...xs) - m, maxX = Math.max(...xs) + m, minY = Math.min(...ys) - m, maxY = Math.max(...ys) + m;
      const sc = Math.min(Math.max(Math.min(w / (maxX - minX), h / (maxY - minY)), fit.scale * 1.15), fit.scale * 2.8);
      this.view = { scale: sc, offsetX: w / 2 - ((minX + maxX) / 2) * sc, offsetY: h / 2 - ((minY + maxY) / 2) * sc };
    }
    this.boardRenderer?.resync?.(); this.boardRenderer?.invalidateStatic?.(); this.boardRenderer?.requestDraw?.();
    const svg = box.querySelector(".rs-marks");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    (this._rpMarks = () => { svg.innerHTML = rvMarks(this, d, A, B); })();
    this._rvBoardKey = `${d.i}|${show}`;
  },
};

export function installReviewGame(Cls) {
  const P = Cls.prototype;
  // Back from a Show opened in the review: return to the review, not to the results
  const exit = P._rpExit;
  P._rpExit = function (silent = false) {
    if (this._rvBackToReview && this._rvEl && !silent) {
      this._rvBackToReview = false;
      const r = exit.call(this, true);
      this._rvEl.hidden = false;
      return r;
    }
    this._rvBackToReview = false;
    return exit.call(this, silent);
  };
  const remove = P.removeGameOverOverlay;
  P.removeGameOverOverlay = function (...a) { this._rvCloseReview?.(); return remove.apply(this, a); };
}

// ── w45 the screen is never left blank ──
// Live v2.0.35-2.0.44 (Android PWA, "Deep review gives a blank screen"): the Review again sheet's model radios were hidden inputs placed far below
// the sheet (themes/review.css .ra-m); tapping Deep focused one and the browser scrolled the app frame (#app, overflow hidden, never meant to scroll)
// by up to a screen and a half: only the sea was left, and the sheet's Review again button with it. The CSS puts the input on its card now; below,
// (1) the app frame is held at 0 whatever scrolls it, (2) an uncaught error is logged (the last few, in this device's storage) and, when it leaves
// no screen, a card with the error text (for a screenshot), Back and Reload takes its place.
const ERR_KEY = "colonist_errlog", ERR_MAX = 6;
/** One line about an error for the screen: version, where, the message and the first frame of the stack. */
export function errText(e, where = "") {
  const msg = String(e?.message || e || "unknown error").replace(/\s+/g, " ").slice(0, 160);
  const at = String(e?.stack || "").split("\n").map((l) => l.trim()).find((l) => /^at |@/.test(l)) || "";
  const loc = at.replace(/^at /, "").replace(/https?:\/\/[^/]+\//g, "").replace(/\?v=\d+/g, "").slice(0, 90);
  return `v${APP_VERSION}${where ? ` · ${where}` : ""} · ${msg}${loc ? ` · ${loc}` : ""}`;
}
/** Log an error: the console, and the last ERR_MAX in this device's storage (key colonist_errlog), for a report. */
export function errLog(e, where = "") {
  try { console.error(`[katan] ${where}`, e); } catch (_) { /* no console */ }
  try {
    const L = JSON.parse(localStorage.getItem(ERR_KEY) || "[]"), list = Array.isArray(L) ? L : [];
    list.push({ at: Date.now(), v: APP_VERSION, where, msg: String(e?.message || e).slice(0, 300), stack: String(e?.stack || "").slice(0, 600) });
    localStorage.setItem(ERR_KEY, JSON.stringify(list.slice(-ERR_MAX)));
  } catch (_) { /* private mode, full */ }
}
const IGNORE = /ResizeObserver loop|Script error\.?$/;
/** Nothing of the app is visible: the review frame is empty, the app frame is scrolled away, or every probe point hits only the background. */
export function screenBlank(g) {
  if (typeof document === "undefined") return null;
  const app = document.querySelector("#app");
  if (app && (app.scrollTop > 0 || app.scrollLeft > 0)) return "scrolled";
  const rv = g?._rvEl;
  if (rv && rv.isConnected && !rv.hidden && rv.getClientRects().length && rv.innerText.trim().length < 3) return "empty review";
  const bg = (e) => !e || e === document.body || e === document.documentElement || e === app;
  const pts = [[0.5, 0.2], [0.5, 0.5], [0.5, 0.8], [0.2, 0.5], [0.8, 0.5]];
  return pts.every(([x, y]) => bg(document.elementFromPoint(innerWidth * x, innerHeight * y))) ? "nothing on screen" : null;
}
export function installScreenGuard(g) {
  if (typeof document === "undefined" || typeof window === "undefined" || g.__scrGuard) return;
  g.__scrGuard = true;
  // (1) the app frame (and the desktop board panel that hosts the results) never scrolls: a focused element out of view must not move it
  let warned = false;
  document.addEventListener("scroll", (ev) => {
    const t = ev.target;
    if (!(t instanceof Element) || !(t.id === "app" || t.classList.contains("board-panel")) || (!t.scrollTop && !t.scrollLeft)) return;
    const s = getComputedStyle(t); if (s.overflowY !== "hidden" && s.overflowY !== "clip") return;
    t.scrollTop = 0; t.scrollLeft = 0;
    if (!warned) { warned = true; console.warn("[katan] the app frame was scrolled (a focused element out of view); held at 0"); }
  }, { capture: true, passive: true });
  // (2) an uncaught error: log it; if it left no screen, the error card
  const onErr = (e, where) => {
    if (IGNORE.test(String(e?.message || e || ""))) return;
    errLog(e, where);
    clearTimeout(g.__scrT); g.__scrT = setTimeout(() => g._scrCheck(e, where), 250);
  };
  window.addEventListener("error", (ev) => onErr(ev.error || ev.message, "uncaught"));
  window.addEventListener("unhandledrejection", (ev) => onErr(ev.reason, "promise"));
}
export const ScreenGuardMixin = {
  /** After an error: is the screen blank? Then show the error card. Returns the reason or null. */
  _scrCheck(e = null, where = "") {
    const why = screenBlank(this);
    if (!why) return null;
    if (why === "scrolled") { const app = document.querySelector("#app"); if (app) { app.scrollTop = 0; app.scrollLeft = 0; } if (!screenBlank(this)) return null; }
    this._scrShow(e, where ? `${where}, ${why}` : why);
    return why;
  },
  /** The error card: what went wrong (text to screenshot), Back (to the results / the list / Home) and Reload. */
  _scrShow(e, where = "") {
    document.querySelector(".scr-err")?.remove();
    const nl = isNL(), d = document.createElement("div");
    d.className = "scr-err"; d.setAttribute("role", "alert"); d.dataset.i18nSkip = "";
    d.innerHTML = `<div class="scr-card"><b>${nl ? "Er ging iets mis" : "Something went wrong"}</b><p>${nl ? "Dit scherm kon niet worden getoond. Je spellen zijn bewaard. Maak een schermafbeelding van de regel hieronder voor een melding." : "This screen could not be shown. Your games are saved. A screenshot of the line below helps to fix it."}</p><code class="scr-tx">${esc(errText(e, where))}</code><div class="scr-go"><button type="button" class="rv-btn" data-scrreload>${nl ? "Herladen" : "Reload"}</button><button type="button" class="rv-btn pri" data-scrback>${nl ? "Terug" : "Back"}</button></div></div>`;
    d.querySelector("[data-scrreload]").addEventListener("click", () => { try { location.reload(); } catch (_) { /* nothing */ } });
    d.querySelector("[data-scrback]").addEventListener("click", () => this._scrBack());
    document.body.appendChild(d);
  },
  /** Back from the error card: close the review (the results show), else the past game (the list), else Home. */
  _scrBack() {
    document.querySelector(".scr-err")?.remove();
    const app = document.querySelector("#app"); if (app) { app.scrollTop = 0; app.scrollLeft = 0; }
    try {
      if (this._rvEl) this._rvFailBack();
      else if (this._stOverlay?.hidden) this._stOverlay.hidden = false;
      else if (this._histView) this.histExit?.();
    } catch (e) { errLog(e, "error card back"); }
    if (screenBlank(this)) { try { this._rvEl?.remove(); this._rvEl = null; this.goHome?.(); } catch (e) { errLog(e, "error card home"); } }
  },
};
