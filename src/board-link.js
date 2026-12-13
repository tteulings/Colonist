// w48 BOARD LINK: keep a chart (or a list) and an SVG board in step. A reusable helper (the review's Start tab uses it; a puzzle can too).
//
//   const L = createBoardLink(svg, { pos });   // pos(id) -> [x, y] in the svg's own units, or null; default: the svg's data-blpos map (posMap below)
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
.bl-g .bl-h{fill:var(--bl-c,#E0A040);fill-opacity:.55;stroke:#fff;stroke-width:var(--bl-sw,2)}.bl-g.alt .bl-h{fill:none;stroke:var(--bl-c,#E0A040);stroke-dasharray:4 3}
.bl-g .bl-p{fill:#1F2937;fill-opacity:.92}.bl-g .bl-t{fill:#fff;font-weight:800;font-family:Inter,system-ui,sans-serif}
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
export function createBoardLink(svg, { pos = null } = {}) {
  if (!svg) return null;
  const doc = svg.ownerDocument; ensureStyle(doc);
  const P = pos ? null : posMap(svg), at = (id) => (id == null ? null : pos ? pos(id) : P.get(String(id)) || null);
  // one target per svg drawn on: the board itself, and while peeking its floating copy
  const target = (sv) => ({ sv, G: null, A: null });
  const main = target(svg); let mini = null, wrap = null, last = { h: null, a: null }, taps = [];
  const scale = (sv) => { const vb = sv.viewBox?.baseVal, w = sv.getBoundingClientRect().width; return vb && vb.width && w ? w / vb.width : 1; }; // screen px per svg unit
  const mk = (t, alt) => {
    const g = doc.createElementNS(NS, "g"); g.setAttribute("class", `bl-g${alt ? " alt" : ""}`); g.setAttribute("aria-hidden", "true");
    g.innerHTML = `<path class="bl-h"/><rect class="bl-p"/><text class="bl-t" text-anchor="middle"></text>`; t.sv.appendChild(g); return g;
  };
  const draw = (t, alt, id, o = {}) => {
    const g = alt ? (t.A ||= mk(t, true)) : (t.G ||= mk(t, false));
    const p = at(id); if (!p) { g.classList.remove("on"); g.removeAttribute("data-blid"); return false; }
    const k = 1 / scale(t.sv), s = 11 * k, fs = 12 * k, label = [o.label, o.value].filter((x) => x != null && x !== "").join(" · ");
    g.querySelector(".bl-h").setAttribute("d", `M${-s} ${s * 0.55}V${-s * 0.2}L0 ${-s * 1.05}L${s} ${-s * 0.2}V${s * 0.55}Z`);
    if (o.color) g.style.setProperty("--bl-c", o.color); else g.style.removeProperty("--bl-c");
    g.style.setProperty("--bl-sw", String(2 * k));
    const tx = g.querySelector(".bl-t"), r = g.querySelector(".bl-p");
    tx.textContent = label; tx.setAttribute("font-size", String(fs));
    const w = Math.max(fs * 1.6, label.length * fs * 0.6 + 10 * k), h = fs * 1.6, y = alt ? s * 0.55 + 5 * k : -s * 1.05 - 6 * k - h; // (the main label above its ghost, the alternative's below)
    r.setAttribute("x", String(-w / 2)); r.setAttribute("y", String(y)); r.setAttribute("width", String(w)); r.setAttribute("height", String(h)); r.setAttribute("rx", String(h / 2));
    r.style.display = tx.style.display = label ? "" : "none"; tx.setAttribute("y", String(y + h * 0.7));
    g.setAttribute("transform", `translate(${p[0]},${p[1]})`); g.setAttribute("data-blid", String(id)); g.classList.add("on");
    t.sv.appendChild(g); // (on top of the board's own marks)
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
    peek(on, avoid = null) {
      if (!on) { wrap?.remove(); wrap = null; mini = null; return false; }
      if (wrap) return true;
      const r = svg.getBoundingClientRect(), vis = visRect(svg); if (!r.width || (r.top >= vis.top - 1 && r.bottom <= vis.bottom + 1)) return false;
      wrap = doc.createElement("div"); wrap.className = "bl-mini"; wrap.setAttribute("aria-hidden", "true");
      const vh = doc.defaultView?.innerHeight || 0, low = avoid ? avoid.top + avoid.height / 2 < (vis.top + vis.bottom) / 2 : r.bottom < vis.top;
      wrap.style.cssText = `position:fixed;z-index:60;right:16px;${low ? `bottom:${Math.max(16, vh - vis.bottom + 8)}px` : `top:${Math.max(16, vis.top + 8)}px`};width:min(220px,58vw);padding:4px;border-radius:12px;background:var(--sheet,#fff);box-shadow:0 4px 18px rgba(0,0,0,.25);pointer-events:none`;
      const c = svg.cloneNode(true); c.removeAttribute("id"); c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); c.querySelectorAll(".bl-g, .xtra:not(.on)").forEach((x) => x.remove()); // (marks the board's own stylesheet hides, e.g. tokens shown only while lit, would show outside it)
      c.style.cssText = "display:block;width:100%;height:auto"; wrap.appendChild(c); doc.body.appendChild(wrap); mini = target(c);
      if (last.h) draw(mini, false, ...last.h); if (last.a) draw(mini, true, ...last.a);
      return true;
    },
    destroy() { svg.removeEventListener("click", onTap); L.peek(false); main.G?.remove(); main.A?.remove(); taps = []; },
  };
  return L;
}
