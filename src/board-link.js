// w48 BOARD LINK: keep a chart (or a list) and an SVG board in step. A reusable helper (the review's Start tab uses it; a puzzle can too).
//
//   const L = createBoardLink(svg, { pos, avoid });   // pos(id) -> [x, y] in the svg's own units, or null; default: the svg's data-blpos map (posMap below)
//                                                  // avoid: a selector of marks a label pill must not cover (default: the number tokens, circle.px-nt, and lit tokens)
//   L.highlight(id, { label, value, color })   // a ghost settlement on that spot with a small label ("4 · 23%"); null hides it
//   L.alt(id, { label })                       // a second, dashed ghost (e.g. the best alternative); null hides it
//   L.onBoardTap((id, ev) => ...)              // a tap on the board: the nearest spot with a position within ~22 px (null: none near)
//   L.peek(on, avoidRect)                      // while scrubbing with the board out of view: a small floating copy of the board shows the same ghosts
//   L.clear(); L.destroy();
//
// The ghosts move with a 150 ms transition (none with prefers-reduced-motion). Text inside the svg is sized in screen pixels (>= 11.5 px however the
// board is scaled). The helper adds its own few CSS rules once (class names bl-*), so a page needs no stylesheet for it.
const NS = "http://www.w3.org/2000/svg";
const CSS = `.bl-g{pointer-events:none;opacity:0;transition:transform .15s ease,opacity .15s ease}.bl-g.on{opacity:1}
.bl-g .bl-hl{fill:none;stroke:#fff;stroke-opacity:.9;stroke-width:var(--bl-hw,6)}.bl-g .bl-h{fill:var(--bl-c,#E0A040);fill-opacity:.55;stroke:#fff;stroke-width:var(--bl-sw,2)}.bl-g.alt .bl-h{fill:var(--bl-c,#E0A040);fill-opacity:.25;stroke:var(--bl-c,#E0A040);stroke-dasharray:4 3}
.bl-g .bl-p{fill:#1F2937;fill-opacity:.92}.bl-g .bl-ln{stroke:#1F2937;stroke-opacity:.8;fill:none}.bl-g .bl-t{fill:#fff;font-weight:800;font-family:Inter,system-ui,sans-serif}
@media (prefers-reduced-motion: reduce){.bl-g{transition:none}}`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById("bl-style")) return;
  const s = doc.createElement("style"); s.id = "bl-style"; s.textContent = CSS; (doc.head || doc.documentElement).appendChild(s);
}
/** the positions an svg carries: <g data-blpos="id:x,y;id:x,y"> (written by the board's own renderer) */
export function posMap(svg) {
  const m = new Map(), el = svg?.querySelector?.("[data-blpos]");
  (el?.getAttribute("data-blpos") || "").split(";").forEach((t) => { const [id, xy] = t.split(":"); if (!xy) return; const [x, y] = xy.split(",").map(Number); if (Number.isFinite(x) && Number.isFinite(y)) m.set(id, [x, y]); });
  return m;
}
/** the part of the screen where el can be seen: the window cut by every scrolling ancestor (a fixed header above a scroller hides what is under it) */
export function visRect(el) {
  const w = el.ownerDocument.defaultView; let top = 0, bottom = w?.innerHeight || 0;
  for (let a = el.parentElement; a && a !== el.ownerDocument.body; a = a.parentElement) { const o = w.getComputedStyle(a).overflowY; if (o === "auto" || o === "scroll" || o === "hidden") { const r = a.getBoundingClientRect(); top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); } }
  return { top, bottom };
}
export const AVOID = "circle.px-nt, g.hb > rect, g.sbk:not(.xtra) > text, g.sbk.xtra.on > text, g.sbo > circle.out"; // (number tokens, port labels, the pick tokens on show)
/** w48 R1 where a label pill goes: of a few places around its ghost (above, below, beside), the one that covers the least of the marks to avoid (number tokens, labels,
 *  the other pill) and stays inside the board; ties keep the preferred order (the main label above, the alternative's below) */
function placePill(t, g, p, w, h, s, k, alt, avoid) {
  const m = t.sv.getScreenCTM?.(); if (!m) return null;
  const sc = Math.hypot(m.a, m.b) || 1, o = { x: m.a * p[0] + m.c * p[1] + m.e, y: m.b * p[0] + m.d * p[1] + m.f }; // (the ghost's spot on screen, svg units -> px; not the ghost's own matrix: it may be mid-transition)
  const box = t.sv.getBoundingClientRect(), obs = [];
  t.sv.querySelectorAll(avoid).forEach((e) => { if (e.closest(".bl-g")) return; const r = e.getBoundingClientRect(); if (r.width && r.height) obs.push({ r, w: e.matches("circle.px-nt, g.hb > rect") ? 3 : 1 }); }); // (w49 a number or a port counts 3x: the board's 15 letters must not push a pill onto a number)
  t.sv.querySelectorAll(".bl-g.on .bl-p").forEach((e) => { if (e.closest(".bl-g") === g) return; const r = e.getBoundingClientRect(); if (r.width) obs.push({ r, w: 1 }); });
  const up = -s * 1.05 - 6 * k - h, dn = s * 0.55 + 5 * k, side = s + 4 * k;
  // the preferred places first (above / below, beside), then a grid around the ghost: the nearest place that covers no number wins
  const cand = [[-w / 2, up], [-w / 2, dn], [side, -h / 2], [-w - side, -h / 2]];
  if (alt) { const a = cand[0]; cand[0] = cand[1]; cand[1] = a; }
  for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) { const x = -w / 2 + dx * w * 0.3, y = (dy < 0 ? up : dn) + (dy < 0 ? dy + 1 : dy) * h * 0.75; if (x + w > -s && x < s && y + h > -s * 1.05 && y < s * 0.55) continue; cand.push([x, y]); } // (never over the ghost itself)
  let best = null, bs = Infinity;
  cand.forEach(([x, y], i) => {
    const L = o.x + x * sc, T = o.y + y * sc, R = L + w * sc, B = T + h * sc; let a = 0;
    obs.forEach(({ r, w }) => { const ix = Math.min(R, r.right) - Math.max(L, r.left), iy = Math.min(B, r.bottom) - Math.max(T, r.top); if (ix > 0 && iy > 0) a += ix * iy * w; });
    const out = Math.max(0, box.left - L) + Math.max(0, R - box.right) + Math.max(0, box.top - T) + Math.max(0, B - box.bottom); a += out * h * sc * 4;
    const d = Math.hypot((L + R) / 2 - o.x, (T + B) / 2 - o.y); // (px from the ghost: a far label reads as another spot's)
    const v = a + d * 2.5 + (i < 4 ? -20 : 0); if (v < bs) { bs = v; best = [x, y]; }
  });
  return best;
}
export function createBoardLink(svg, { pos = null, avoid = AVOID } = {}) {
  if (!svg) return null;
  const doc = svg.ownerDocument; ensureStyle(doc);
  const P = pos ? null : posMap(svg), at = (id) => (id == null ? null : pos ? pos(id) : P.get(String(id)) || null);
  // one target per svg drawn on: the board itself, and while peeking its floating copy
  const target = (sv) => ({ sv, G: null, A: null });
  const main = target(svg); let mini = null, wrap = null, last = { h: null, a: null }, taps = [];
  const scale = (sv) => { const vb = sv.viewBox?.baseVal, w = sv.getBoundingClientRect().width; return vb && vb.width && w ? w / vb.width : 1; }; // screen px per svg unit
  const mk = (t, alt) => {
    const g = doc.createElementNS(NS, "g"); g.setAttribute("class", `bl-g${alt ? " alt" : ""}`); g.setAttribute("aria-hidden", "true"); g.setAttribute("data-i18n-skip", ""); // (w49 the caller gives its label in the app language)
    g.innerHTML = `<path class="bl-hl"/><path class="bl-h"/><line class="bl-ln"/><rect class="bl-p"/><text class="bl-t" text-anchor="middle"></text>`; t.sv.appendChild(g); return g;
  };
  const draw = (t, alt, id, o = {}) => {
    const g = alt ? (t.A ||= mk(t, true)) : (t.G ||= mk(t, false));
    const p = at(id); if (!p) { g.classList.remove("on"); g.removeAttribute("data-blid"); return false; }
    const k = 1 / scale(t.sv), s = 11 * k, fs = 12 * k, label = [o.label, o.value].filter((x) => x != null && x !== "").join(" · ");
    const hd = `M${-s} ${s * 0.55}V${-s * 0.2}L0 ${-s * 1.05}L${s} ${-s * 0.2}V${s * 0.55}Z`; g.querySelector(".bl-h").setAttribute("d", hd); g.querySelector(".bl-hl").setAttribute("d", hd); // (a white halo under it: the spot shows even under stacked pick tokens; the ghost is drawn above every mark)
    g.style.setProperty("--bl-hw", String(6 * k));
    if (o.color) g.style.setProperty("--bl-c", o.color); else g.style.removeProperty("--bl-c");
    g.style.setProperty("--bl-sw", String(2 * k));
    const tx = g.querySelector(".bl-t"), r = g.querySelector(".bl-p");
    tx.textContent = label; tx.setAttribute("font-size", String(fs));
    const w = Math.max(fs * 1.6, label.length * fs * 0.6 + 10 * k), h = fs * 1.6;
    g.setAttribute("transform", `translate(${p[0]},${p[1]})`); g.setAttribute("data-blid", String(id)); g.classList.add("on");
    t.sv.appendChild(g); // (on top of the board's own marks)
    const pl = (label && placePill(t, g, p, w, h, s, k, alt, avoid)) || [-w / 2, alt ? s * 0.55 + 5 * k : -s * 1.05 - 6 * k - h]; // (the main label above its ghost, the alternative's below, unless that covers a number)
    r.setAttribute("x", String(pl[0])); r.setAttribute("y", String(pl[1])); r.setAttribute("width", String(w)); r.setAttribute("height", String(h)); r.setAttribute("rx", String(h / 2));
    r.style.display = tx.style.display = label ? "" : "none"; tx.setAttribute("x", String(pl[0] + w / 2)); tx.setAttribute("y", String(pl[1] + h * 0.7));
    // a label moved away from its ghost (to keep off the numbers) keeps a thin line back to it
    const ln = g.querySelector(".bl-ln"), nx = Math.max(pl[0], Math.min(0, pl[0] + w)), ny = Math.max(pl[1], Math.min(0, pl[1] + h)), far = label && Math.hypot(nx, ny) > s * 1.6;
    ln.style.display = far ? "" : "none"; if (far) { ln.setAttribute("x1", "0"); ln.setAttribute("y1", "0"); ln.setAttribute("x2", String(nx)); ln.setAttribute("y2", String(ny)); ln.setAttribute("stroke-width", String(1.5 * k)); }
    return true;
  };
  const both = (alt, id, o) => { last[alt ? "a" : "h"] = id == null ? null : [id, o]; const r = draw(main, alt, id, o); if (mini) draw(mini, alt, id, o); return r; };
  const onTap = (ev) => {
    if (!taps.length) return;
    const ctm = svg.getScreenCTM?.(); if (!ctm) return;
    const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; const q = pt.matrixTransform(ctm.inverse());
    const lim = 22 / scale(svg); let best = null, bd = lim;
    for (const [id, p] of P || []) { const d = Math.hypot(p[0] - q.x, p[1] - q.y); if (d < bd) { bd = d; best = id; } }
    taps.forEach((cb) => cb(best, ev));
  };
  svg.addEventListener("click", onTap);
  const L = {
    /** light a spot: a ghost settlement and a label pill ("label · value"); null hides it */
    highlight(id, o = {}) { return both(false, id, o); },
    /** a second, dashed ghost (e.g. the best alternative); null hides it */
    alt(id, o = {}) { return both(true, id, o); },
    /** cb(id | null, event) on a tap of the board (the nearest spot within ~22 px); returns an unsubscribe function */
    onBoardTap(cb) { taps.push(cb); return () => { taps = taps.filter((x) => x !== cb); }; },
    clear() { last = { h: null, a: null }; [main, mini].forEach((t) => { t?.G?.classList.remove("on"); t?.A?.classList.remove("on"); }); },
    has: (id) => !!at(id),
    /** peek(true, avoid): while the board is out of view, a small copy of it floats at the top or bottom of the screen (away from the rect `avoid`, e.g. the chart under the
     *  finger) and shows the same ghosts; peek(false) removes it */
    peek(on, avoid = null, o = {}) {
      if (!on) { wrap?.remove(); wrap = null; mini = null; return false; }
      if (wrap) return true;
      const r = svg.getBoundingClientRect(), vis = visRect(svg); if (!r.width || (r.top >= vis.top - 1 && r.bottom <= vis.bottom + 1)) return false;
      wrap = doc.createElement("div"); wrap.className = "bl-mini"; wrap.setAttribute("aria-hidden", "true");
      const vh = doc.defaultView?.innerHeight || 0, low = avoid ? avoid.top + avoid.height / 2 < (vis.top + vis.bottom) / 2 : r.bottom < vis.top;
      wrap.style.cssText = `position:fixed;z-index:60;right:16px;${low ? `bottom:${Math.max(16, vh - vis.bottom + 8)}px` : `top:${Math.max(16, vis.top + 8)}px`};width:min(220px,58vw);padding:4px;border-radius:12px;background:var(--sheet,#fff);box-shadow:0 4px 18px rgba(0,0,0,.25);pointer-events:none`;
      const c = svg.cloneNode(true); c.removeAttribute("id"); c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); c.querySelectorAll(".bl-g, .xtra:not(.on)").forEach((x) => x.remove()); // (marks the board's own stylesheet hides, e.g. tokens shown only while lit, would show outside it)
      c.style.cssText = "display:block;width:100%;height:auto"; wrap.appendChild(c); doc.body.appendChild(wrap); mini = target(c);
      if (o.beside && avoid) { // (w48 R1 beside a chart: on the side away from the tapped column, its foot at the chart's foot, so the title and the chips above stay clear)
        const vw = doc.defaultView?.innerWidth || 0, left = avoid.left + avoid.width / 2 > vw / 2, vb = svg.viewBox?.baseVal, mw = wrap.getBoundingClientRect().width, mh = vb && vb.width ? (mw - 8) * vb.height / vb.width + 8 : wrap.getBoundingClientRect().height; // (the height from the board's own shape: the copy may not be laid out yet)
        const V = o.vis || vis, top = Math.max(V.top + 8, Math.min(V.bottom - mh - 8, o.beside.bottom - mh)); // (o.vis: the chart's own visible band; the board's is off screen)
        wrap.style.top = `${top}px`; wrap.style.bottom = "auto"; wrap.style.right = left ? "auto" : "16px"; wrap.style.left = left ? "16px" : "auto";
      }
      if (last.h) draw(mini, false, ...last.h); if (last.a) draw(mini, true, ...last.a);
      return true;
    },
    destroy() { svg.removeEventListener("click", onTap); L.peek(false); main.G?.remove(); main.A?.remove(); taps = []; },
  };
  return L;
}
