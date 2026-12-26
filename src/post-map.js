// v2.1 The WHOLE-BOARD MINI MAP of the post-game review (Start tab, move walk-through, error cards): the real board of the game (any map: Island, 5-6 players, Seafarers, Lake, Isthmus,
// Random shape, Random Seafarers) as one inline SVG, with every piece AS IT WAS before the decision, and the markers of the decision on it: what you did (your colour), the best / better
// move (gold) and the other listed candidates (small numbered dots that match the list rows). Presentation only: no number on a screen comes from here (facts: src/post-facts.js).
// Geometry: the live game (g.geometry, g.ports; a saved game is loaded into it before its review opens). Pieces: the recorded event list (g.stats.ev), the first rec.e events = the position
// just before the decision (the same cut the Replay's _rpSeek(rec.s, rec.e) makes). Called by post-tabs.js (Start), post-ui.js (error cards) and review-game.js (walk-through card).
//   boardMap(g, { i, markers: [{ key, role: "you" | "best" | "cand", f: focus, n, label, road }], id, label, live }) -> html ("" when there is nothing to draw)
//   bindMap(root, { onPick }) wires marker <-> row highlight inside root.
import { hexCorners } from "./lessons-geo.js";
import { RES_COLOR, landFill } from "./resources.js";
import { PIPS as PIP } from "./sim/index.js";
import { ICON } from "./lessons-view.js";

const R = 30, KMIN = 0.97, PAD = 7;
const LAND_FILL = { desert: "#D9C79A", gold: "#E5BC52" };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const f1 = (v) => (+v).toFixed(1);
export const GOLD = "#F0B45C";

/** the pieces of the position just before decision i: { own: Map node -> [seat, 1|2], edges: [[seat, edge, ship]], robber, pirate } */
export function piecesAt(g, i, cut = null) {
  const rec = g._rv?.recs?.[i], st = g._st, ev = g.stats?.ev || [];
  const upto = Number.isFinite(cut) ? cut : Number.isFinite(rec?.e) ? rec.e : null; // (cut: the first `cut` events, v2.0.41 the overview boards: the end of the set-up, the end of the game)
  const own = new Map(), edges = new Map(); let robber = st?.r0 ?? g.robberHexId, pirate = st?.p0 ?? null;
  const list = upto == null ? [] : ev.slice(0, upto);
  list.forEach((e) => {
    const [, c, a, b, x] = e;
    if (c === "b" || c === "u") {
      const add = c === "b";
      if (b === "r" || b === "h") { if (add) edges.set(x, [a, x, b === "h"]); else edges.delete(x); }
      else if (b === "s") { if (add) own.set(x, [a, 1]); else own.delete(x); }
      else if (b === "c") { if (add) own.set(x, [a, 2]); else if (own.has(x)) own.set(x, [a, 1]); }
    } else if (c === "R") robber = b; else if (c === "Q") pirate = b;
  });
  return { own, edges: [...edges.values()], robber, pirate };
}
/** the road that followed a start settlement (the next recorded event of the same seat): its edge id, or null */
export function startRoad(g, i) {
  const rec = g._rv?.recs?.[i], ev = g.stats?.ev || []; if (!rec || rec.k !== "setup" || !Number.isFinite(rec.e)) return null;
  const nx = ev[rec.e + 1]; return nx && nx[1] === "b" && nx[2] === rec.pid && (nx[3] === "r" || nx[3] === "h") ? nx[4] : null;
}

const house = (col, line = "#fff", s = 1) => `<g transform="scale(${s})"><path d="M-9,7 V-1 L0,-9 L9,-1 V7 Z" fill="${col}" stroke="${line}" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke"/></g>`;
const city = (col, line = "#fff") => `<path d="M-11,8 V-2 H-3 V-8 L3,-13 L9,-8 V-2 H11 V8 Z" fill="${col}" stroke="${line}" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke"/>`;
const seatCol = (q) => `var(--p${q}, #888)`, seatLine = (q) => `var(--p${q}-line, #fff)`;

export function boardMap(g, o = {}) {
  const geo = g?.geometry; if (!geo?.hexes?.length || !geo.nodes?.length) return "";
  const markers = (o.markers || []).filter((m) => m && m.f && (m.f.node != null || m.f.city != null || m.f.edge != null || m.f.hex != null));
  if (!markers.length && !o.always && !o.overlay) return ""; // (o.always: the board on its own, v2.0.16 Daily puzzle)
  let P; try { P = piecesAt(g, o.i, o.upto); } catch (_) { P = { own: new Map(), edges: [], robber: null, pirate: null }; }
  const land = geo.hexes.filter((h) => h.resource !== "sea" && !h.lake);
  if (!land.length) return "";
  // world -> map units: the land's box, the hex size 30
  // v2.0.41 o.fit = the width in px the board is drawn at (the whole island fits, no sideways scroll): the number tokens and harbour pills grow by z so their text stays >= 11.5 px on screen
  const lw0 = (Math.max(...land.flatMap((h) => h.corners.map((c) => c.x))) - Math.min(...land.flatMap((h) => h.corners.map((c) => c.x)))) * (R / geo.hexSize) + 2 * (31 + PAD);
  const z = o.fit ? Math.max(1, 12.2 / (11.5 * (o.fit / lw0))) : 1;
  const s = R / geo.hexSize, x0w = Math.min(...land.flatMap((h) => h.corners.map((c) => c.x))), y0w = Math.min(...land.flatMap((h) => h.corners.map((c) => c.y)));
  const X = (x) => (x - x0w) * s, Y = (y) => (y - y0w) * s, pt = (p) => [X(p.x), Y(p.y)];
  const nodeP = (id) => pt(geo.nodes[id]), edgeEnds = (id) => geo.edges[id].nodes.map(nodeP);
  let bx0 = 0, by0 = 0, bx1 = Math.max(...land.flatMap((h) => h.corners.map((c) => X(c.x)))), by1 = Math.max(...land.flatMap((h) => h.corners.map((c) => Y(c.y))));
  const grow = (x, y, r = 0) => { bx0 = Math.min(bx0, x - r); by0 = Math.min(by0, y - r); bx1 = Math.max(bx1, x + r); by1 = Math.max(by1, y + r); };

  // sea behind the land (the sea hexes of the layout that touch the box), the land
  const seaHex = geo.hexes.filter((h) => h.resource === "sea" || h.lake).map((h) => `<polygon class="sea" points="${h.corners.map((c) => `${f1(X(c.x))},${f1(Y(c.y))}`).join(" ")}"/>`).join("");
  const hexSvg = land.map((h) => {
    const [cx, cy] = pt(h.center), des = !h.number, red = h.number === 6 || h.number === 8, fill = landFill(h.resource, RES_COLOR[h.resource] || LAND_FILL[h.resource] || "#D9C79A");
    return `<g data-hex="${h.id}"><polygon points="${h.corners.map((c) => `${f1(X(c.x))},${f1(Y(c.y))}`).join(" ")}" fill="${fill}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`
      + (ICON[h.resource] ? `<g transform="translate(${f1(cx - 6)},${f1(cy - 25)}) scale(1.2)" fill="#fff" fill-opacity=".92">${ICON[h.resource]}</g>` : "")
      + (des ? "" : `<circle class="px-nt" cx="${f1(cx)}" cy="${f1(cy + (z - 1) * 4)}" r="${z === 1 ? 11.5 : f1(11.5 * z)}" fill="#faf3e0" stroke="rgba(0,0,0,.25)" stroke-width=".8"/><text x="${f1(cx)}" y="${f1(cy + 1 + (z - 1) * 4)}" text-anchor="middle" font-size="${z === 1 ? 13 : f1(13 * z)}" font-weight="800" fill="${red ? "#B8312A" : "#2c1810"}" font-family="Inter,sans-serif">${h.number}</text>`
        + Array.from({ length: PIP[h.number] || 0 }, (_, j) => `<circle cx="${f1(cx + (j - ((PIP[h.number] || 1) - 1) / 2) * 3.1 * Math.min(z, 1.3))}" cy="${f1(cy + 7.4 * z + (z - 1) * 4)}" r="${z === 1 ? 1.15 : f1(1.15 * Math.min(z, 1.3))}" fill="${red ? "#B8312A" : "#2c1810"}"/>`).join("")) + `</g>`;
  }).join("");

  // harbours: a small pill outside the coast edge, with a thread to its two nodes
  const landIds = new Set(land.map((h) => h.id));
  const pills = []; // v2.0.41 where the harbour pills sit ({ x, y, r }), for the overlay's collision avoidance
  const ports = (g.ports || []).map((p) => {
    const ed = geo.edges[p.edgeId]; if (!ed) return "";
    const [a, b] = edgeEnds(p.edgeId), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, lh = (ed.hexIds || []).map((id) => geo.hexes[id]).find((h) => landIds.has(h.id));
    if (!lh) return "";
    const [cx, cy] = pt(lh.center), dx = mx - cx, dy = my - cy, dl = Math.hypot(dx, dy) || 1, px = mx + (dx / dl) * 17, py = my + (dy / dl) * 17;
    const any = p.type === "any", col = any ? "#3B4A5A" : RES_COLOR[p.type] || "#3B4A5A", t = any ? "3:1" : "2:1";
    const pw = 14 * z, ph = 8.5 * z;
    grow(px, py, pw); pills.push({ x: px, y: py, r: pw, hw: pw, hh: ph }); // (w49 R4 hw / hh: the pill's half size, for the Start letters' collision boxes)
    if (o.fit) return `<g class="hb"><line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(px)}" y2="${f1(py)}" stroke="#fff" stroke-opacity=".75" stroke-width="1.4"/><line x1="${f1(b[0])}" y1="${f1(b[1])}" x2="${f1(px)}" y2="${f1(py)}" stroke="#fff" stroke-opacity=".75" stroke-width="1.4"/><rect x="${f1(px - pw)}" y="${f1(py - ph)}" width="${f1(2 * pw)}" height="${f1(2 * ph)}" rx="${f1(ph)}" fill="${col}" stroke="#fff" stroke-width="1.6"/><text x="${f1(px)}" y="${f1(py + 4.2 * z)}" text-anchor="middle" font-size="${f1(11.5 * z)}" font-weight="800" fill="#fff" font-family="Inter,sans-serif">${t}</text></g>`;
    return `<g class="hb"><line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(px)}" y2="${f1(py)}" stroke="#fff" stroke-opacity=".75" stroke-width="1.4"/><line x1="${f1(b[0])}" y1="${f1(b[1])}" x2="${f1(px)}" y2="${f1(py)}" stroke="#fff" stroke-opacity=".75" stroke-width="1.4"/><rect x="${f1(px - 14)}" y="${f1(py - 8.5)}" width="28" height="17" rx="8.5" fill="${col}" stroke="#fff" stroke-width="1.6"/><text x="${f1(px)}" y="${f1(py + 4.2)}" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fff" font-family="Inter,sans-serif">${t}</text></g>`;
  }).join("");

  // pieces before the decision
  const dim = (q) => (o.dim != null && q !== o.dim ? ' opacity=".42"' : ""); // v2.0.41 o.dim = the seat whose pieces stay bright (the others' are faded)
  const roads = P.edges.map(([q, id, ship]) => { const ed = geo.edges[id]; if (!ed) return ""; const [a, b] = edgeEnds(id);
    return `<g data-piece="${ship ? "ship" : "road"}" data-seat="${q}" data-edge="${id}"${dim(q)}><line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" stroke="${seatLine(q)}" stroke-width="8.4" stroke-linecap="round"/><line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" stroke="${seatCol(q)}" stroke-width="5" stroke-linecap="round"${ship ? ' stroke-dasharray="7 4"' : ""}/></g>`; }).join("");
  const pcs = [...P.own.entries()].map(([nid, [q, k]]) => { const n = geo.nodes[nid]; if (!n) return ""; const [x, y] = nodeP(nid); return `<g data-piece="${k === 2 ? "city" : "settlement"}" data-seat="${q}" data-node="${nid}"${dim(q)} transform="translate(${f1(x)},${f1(y)})">${k === 2 ? city(seatCol(q), seatLine(q)) : house(seatCol(q), seatLine(q))}</g>`; }).join("");
  const robberAt = (hid, name) => { const h = geo.hexes[hid]; if (!h) return ""; const [x, y] = pt(h.center); return `<g data-piece="${name}" transform="translate(${f1(x - 15)},${f1(y - 9)})"><circle cx="0" cy="-5" r="4.2" fill="#2d2d33" stroke="#fff" stroke-width="1.6"/><path d="M-6.5,8 Q-6.5,-1 0,-1 Q6.5,-1 6.5,8 Z" fill="#2d2d33" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></g>`; };
  const rob = (P.robber != null ? robberAt(P.robber, "robber") : "") + (g.sea && P.pirate != null ? robberAt(P.pirate, "pirate") : "");

  // markers
  const col = (m) => (m.role === "best" ? GOLD : m.role === "you" ? seatCol(o.you ?? 0) : "#1F2937");
  const placed = []; // label rects already used
  const rects = (x, y, w, h) => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });
  const hit = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const toks = land.filter((h) => h.number).map((h) => { const [x, y] = pt(h.center); return rects(x, y, 24, 24); });
  const mk = markers.map((m, idx) => {
    const f = m.f, isNode = f.node != null || f.city != null, isEdge = f.edge != null, key = esc(m.key || `m${idx}`);
    let cx, cy, ghost = "", rr = 15; const c = col(m), halo = m.role === "cand" ? "#fff" : "#fff";
    if (isNode) { const id = f.city ?? f.node, [x, y] = nodeP(id); cx = x; cy = y;
      if (m.role === "cand") ghost = `<circle r="7.5" fill="${c}" stroke="#fff" stroke-width="2"/>`;
      else ghost = `<g transform="translate(0,0)" opacity=".96">${f.city != null ? city(c) : house(c)}</g>`;
      rr = m.role === "cand" ? 11 : 17;
    } else if (isEdge) { const [a, b] = edgeEnds(f.edge); cx = (a[0] + b[0]) / 2; cy = (a[1] + b[1]) / 2; rr = 15;
      ghost = `<line x1="${f1(a[0] - cx)}" y1="${f1(a[1] - cy)}" x2="${f1(b[0] - cx)}" y2="${f1(b[1] - cy)}" stroke="#fff" stroke-width="${m.role === "cand" ? 8 : 11}" stroke-linecap="round"/><line x1="${f1(a[0] - cx)}" y1="${f1(a[1] - cy)}" x2="${f1(b[0] - cx)}" y2="${f1(b[1] - cy)}" stroke="${c}" stroke-width="${m.role === "cand" ? 4.6 : 7}" stroke-linecap="round"${m.ship ? ' stroke-dasharray="8 5"' : ""}/>`;
    } else { const h = geo.hexes[f.hex]; if (!h) return null; [cx, cy] = pt(h.center); rr = 22; ghost = `<g transform="translate(-15,-9)"><circle cx="0" cy="-5" r="4.6" fill="${c}" stroke="#fff" stroke-width="1.6"/><path d="M-7,8 Q-7,-1 0,-1 Q7,-1 7,8 Z" fill="${c}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></g>`; }
    grow(cx, cy, Math.max(rr + 8, 22)); // the tap area (r 20) and the highlight ring stay inside the picture
    // the start pick's road (settlement markers with a road): drawn under the house
    let road = "";
    if (m.road != null && geo.edges[m.road]) { const [a, b] = edgeEnds(m.road); const L = `x1="${f1(a[0] - cx)}" y1="${f1(a[1] - cy)}" x2="${f1(b[0] - cx)}" y2="${f1(b[1] - cy)}"`; road = `<line ${L} stroke="#fff" stroke-width="10" stroke-linecap="round"/><line ${L} stroke="${c}" stroke-width="6.2" stroke-linecap="round"/>`; }
    const ring = m.role === "cand" ? "" : `<circle class="rg" r="${rr}" fill="none" stroke="#fff" stroke-width="7"/><circle class="rg" r="${rr}" fill="none" stroke="${c}" stroke-width="3.6"${m.role === "you" ? "" : ' stroke-dasharray="none"'}/>`;
    // the label pill (You / Best / Better) or the number dot: where nothing else is
    let lab = "", num = "";
    if (m.label && m.role !== "cand") {
      const w = 7.1 * String(m.label).length + 12, h = 17; let best = { sc: -1e9, x: 0, y: -rr - 12 };
      const others = markers.filter((q) => q !== m).map((q) => { const id = q.f.city ?? q.f.node; if (id != null) { const [x, y] = nodeP(id); return rects(x, y, 34, 34); } if (q.f.edge != null) { const [a1, b1] = edgeEnds(q.f.edge); return rects((a1[0] + b1[0]) / 2, (a1[1] + b1[1]) / 2, 34, 34); } return null; }).filter(Boolean);
      for (const extra of [0, 9, 18]) for (let a = 0; a < 24; a++) { const ang = (a * Math.PI) / 12 - Math.PI / 2, ux = Math.cos(ang), uy = Math.sin(ang), lx = cx + ux * (rr + 3 + extra) + ux * (w / 2), ly = cy + uy * (rr + 3 + extra) + uy * (h / 2);
        const rc = rects(lx, ly, w, h); let sc = -extra * 0.8 - a * 0.05; toks.forEach((t) => { sc -= hit(rc, t) * 3; }); others.forEach((t) => { sc -= hit(rc, t) * 3; }); placed.forEach((p2) => { sc -= hit(rc, p2) * 6; }); if (rc.x0 < bx0 - 40 || rc.x1 > bx1 + 40) sc -= 60; if (rc.y0 < by0 - 14) sc -= 80;
        if (sc > best.sc) best = { sc, x: lx - cx, y: ly - cy, rc }; }
      placed.push(best.rc || rects(cx + best.x, cy + best.y, w, h)); grow(cx + best.x, cy + best.y, Math.max(w / 2, 10));
      lab = `<g class="lb" pointer-events="none" data-for="${key}" transform="translate(${f1(cx + best.x)},${f1(cy + best.y)})"><rect x="${f1(-w / 2)}" y="-8.5" width="${f1(w)}" height="17" rx="8.5" fill="${m.role === "best" ? GOLD : "var(--px-ink, #1F2937)"}" stroke="#fff" stroke-width="1.6"/><text y="4.3" text-anchor="middle" font-size="11.5" font-weight="800" fill="${m.role === "best" ? "#3a2a08" : "#fff"}" font-family="Inter,sans-serif">${esc(m.label)}</text></g>`;
    }
    if (m.n != null) { const nx = m.role === "cand" ? 0 : rr * 0.72, ny = m.role === "cand" ? 0 : -rr * 0.72; num = m.role === "cand"
      ? `<g class="nm" transform="translate(${!isNode && !isEdge ? "15,-13" : "0,0"})"><circle r="9" fill="#1F2937" stroke="#fff" stroke-width="1.8"/><text y="4.2" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fff" font-family="Inter,sans-serif">${m.n}</text></g>`
      : `<g class="nm" transform="translate(${f1(nx + 9)},${f1(ny - 6)})"><circle r="8.2" fill="#1F2937" stroke="#fff" stroke-width="1.6"/><text y="4.1" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fff" font-family="Inter,sans-serif">${m.n}</text></g>`; }
    // v2.0.41 m.rank: a rank label ("1b") instead of the number dot, as a pill in the marker's colour (gold for the best spot): the labels of the Start board (src/post-board.js)
    if (m.rank != null && m.role !== "cand") { const t = String(m.rank), w = 7.6 * t.length + 10, nx = rr * 0.72, ny = -rr * 0.72, bst = m.role === "best";
      num = `<g class="nm rk" transform="translate(${f1(nx + w / 2 - 2)},${f1(ny - 6)})"><rect x="${f1(-w / 2)}" y="-9" width="${f1(w)}" height="18" rx="9" fill="${bst ? GOLD : c}" stroke="#fff" stroke-width="1.6"/><text y="4.1" text-anchor="middle" font-size="11.5" font-weight="800" fill="${bst ? "#3a2a08" : "#fff"}" font-family="Inter,sans-serif">${esc(t)}</text></g>`; }
    const live = o.live !== false, aria = esc(m.aria || [m.label, m.rank != null ? m.rank : m.n != null ? `#${m.n}` : ""].filter(Boolean).join(" "));
    const body = m.role === "cand" ? `${ghost}${num}` : `${road}${ghost}${ring}${num}`;
    return { svg: `<g class="mk ${m.role}" data-pmk="${key}" data-role="${m.role}" data-at="${f.edge != null ? "e" + f.edge : f.hex != null ? "h" + f.hex : "n" + (f.city ?? f.node)}"${m.road != null && geo.edges[m.road] ? ` data-road="e${m.road}"` : ""}${m.n != null ? ` data-n="${m.n}"` : ""}${m.rank != null ? ` data-rank="${esc(String(m.rank))}"` : ""} transform="translate(${f1(cx)},${f1(cy)})"${live ? ` tabindex="0" role="button" aria-label="${aria}"` : ""}><circle class="sel" r="${rr + 7}" fill="none"/><circle class="hit" r="20" fill="transparent"/>${body}</g>`, lab, role: m.role, cx, cy };
  }).filter(Boolean);
  // v2.0.41 o.overlay({ nodeP, edgeEnds, hexP, grow, z }) -> svg: marks of the caller (the Moves and Start overview boards, src/post-board.js), drawn over the pieces
  let ovl = ""; if (o.overlay) { try { ovl = o.overlay({ nodeP, edgeEnds, hexP: (id) => (geo.hexes[id] ? pt(geo.hexes[id].center) : null), grow, z, k: o.fit ? o.fit / lw0 : 1, geo, pills, roads: P.edges.map(([q, id]) => (geo.edges[id] ? { q, id, ends: edgeEnds(id) } : null)).filter(Boolean) }) || ""; } catch (e) { console.error("board overlay", e); ovl = ""; } }
  if (!mk.length && !o.always && !ovl) return "";
  mk.sort((a, b) => (a.role === "cand" ? 0 : a.role === "best" ? 1 : 2) - (b.role === "cand" ? 0 : b.role === "best" ? 1 : 2)); // candidates under, you on top

  let vx = bx0 - PAD, vy = by0 - PAD, vw = bx1 - bx0 + 2 * PAD, vh = by1 - by0 + 2 * PAD;
  if (o.zoom) { const z = mk.find((q) => q.role !== "cand") || mk[0], zw = R * 4.6, zh = R * 4.2; vx = z.cx - zw / 2; vy = z.cy - zh / 2; vw = zw; vh = zh; }
  const minPx = o.zoom || o.fit ? 0 : Math.round(vw * KMIN), cxs = mk.filter((m) => m.role !== "cand").map((m) => m.cx);
  const focusX = cxs.length ? cxs.reduce((a, b) => a + b, 0) / cxs.length : vw / 2;
  return `<div class="px-map${o.live === false ? " still" : ""}${o.zoom ? " zoom" : ""}${o.fit ? " fit" : ""}" data-pmap="${esc(o.id || "")}"><div class="px-mapw" style="--mw:${minPx}px" data-fx="${f1((focusX - vx) / vw)}"><svg viewBox="${f1(vx)} ${f1(vy)} ${f1(vw)} ${f1(vh)}" role="img" aria-label="${esc(o.label || "Board")}" class="px-mapsvg">${seaHex}${hexSvg}${ports}${roads}${rob}${pcs}${ovl}${mk.map((m) => m.svg).join("")}${mk.map((m) => m.lab || "").join("")}</svg></div></div>`;
}

/** marker <-> row: a tap on a row (data-pmr="key") or a marker (data-pmk="key") sets .on on both, inside the same card (data-pmcard) */
export function bindMap(root) {
  root.querySelectorAll(".px-mapw").forEach((w) => { const fx = parseFloat(w.dataset.fx); if (w.scrollWidth > w.clientWidth + 1 && Number.isFinite(fx)) w.scrollLeft = Math.max(0, w.scrollWidth * fx - w.clientWidth / 2); });
  root.querySelectorAll("[data-pmcard]").forEach((card) => {
    const set = (key, on) => {
      card.querySelectorAll("[data-pmk].on, [data-pmr].on").forEach((e) => { e.classList.remove("on"); if (e.hasAttribute("data-pmr")) e.setAttribute("aria-pressed", "false"); });
      if (!on) return;
      card.querySelectorAll(`[data-pmk="${key}"], [data-pmr="${key}"]`).forEach((e) => { e.classList.add("on"); if (e.hasAttribute("data-pmr")) e.setAttribute("aria-pressed", "true"); });
      const mk = card.querySelector(`[data-pmk="${key}"]`), w = card.querySelector(".px-mapw");
      if (mk && w && w.scrollWidth > w.clientWidth + 1) { const sv = w.querySelector("svg"), vb = sv.viewBox.baseVal, k = sv.getBoundingClientRect().width / vb.width, mx = (mk.transform.baseVal[0]?.matrix.e - vb.x) * k; w.scrollLeft = Math.max(0, mx - w.clientWidth / 2); }
    };
    const toggle = (key) => set(key, !card.querySelector(`[data-pmk="${key}"].on, [data-pmr="${key}"].on`));
    card.querySelectorAll("[data-pmr]").forEach((r) => r.addEventListener("click", () => toggle(r.dataset.pmr)));
    card.querySelectorAll("[data-pmk]").forEach((m) => { m.addEventListener("click", (e) => { e.stopPropagation(); toggle(m.dataset.pmk); }); m.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(m.dataset.pmk); } }); });
  });
}

const focusOk = (f) => !!f && (f.node != null || f.city != null || f.edge != null || f.hex != null);
const same = (a, b) => !!a && !!b && ["node", "city", "edge", "hex"].every((k) => a[k] === b[k]);
/** the whole board before decision d (a recorded move of the viewing seat): what was done (your colour) and the better move (gold). opts: { did: label, better: label, live, you: seat } */
export function decisionMap(g, d, o = {}) {
  try {
    const x = d?.x; if (!x) return "";
    const a = focusOk(x.focus) ? x.focus : null, b = !d.same && focusOk(x.best?.focus) ? x.best.focus : null;
    if (!a && !b) return "";
    const mk = [];
    if (b && !same(a, b)) mk.push({ key: "best", role: "best", f: b, label: o.better || "Better", ship: /^ship/i.test(x.best?.label || "") });
    if (a) mk.push({ key: "you", role: "you", f: a, label: o.did || "You did", ship: /^ship/i.test(x.label || "") });
    return boardMap(g, { i: d.i, markers: mk, you: o.you ?? d.pid ?? g._rvPid, live: o.live, id: `mv${d.i}`, label: o.aria || "The board before this move" });
  } catch (_) { return ""; }
}
