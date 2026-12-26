// w70 SCREENSHOT for a report (src/feedback.js): the screen as it is now, drawn to a JPEG in the app itself. No library, no network.
// How: the visible DOM is cloned with every element's COMPUTED style written inline (only what differs from the default and the parent), canvases
// become images of themselves (the board is a <canvas>), <img> and url(...) backgrounds become data URLs, the loaded web fonts are embedded, and
// the whole clone is put in an SVG <foreignObject>, loaded as an image and drawn on a canvas (Chrome, Android Chrome, Safari draw a data: SVG
// with foreignObject without tainting the canvas). Scrolled boxes keep their scroll (the children are shifted). Elements matching `skip`
// (the open sheets: the report form itself, the Pause menu, Settings) are left out, so the picture shows the screen under them.
//   captureScreen({ skip, maxH = 1080, maxBytes = 300 KB }) -> { url (data:image/jpeg;base64,...), w, h, bytes } | null (any failure: null, never a throw)
const XHTML = "http://www.w3.org/1999/xhtml";
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "TEMPLATE", "NOSCRIPT", "IFRAME", "OBJECT", "EMBED", "AUDIO", "VIDEO", "SOURCE", "TITLE", "HEAD"]);
const SVG_KEEP = ["fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "color", "visibility", "font-family", "font-size", "font-weight", "paint-order", "stop-color", "stop-opacity", "text-anchor", "dominant-baseline"];
const NO_COPY = new Set(["animation", "animation-name", "animation-duration", "animation-delay", "animation-play-state", "transition", "transition-property", "transition-duration", "transition-delay", "will-change", "cursor", "pointer-events", "user-select", "-webkit-user-select", "caret-color", "touch-action", "content-visibility"]);

// inherited properties: a child with the parent's value inherits it (nothing to write)
const INH = /^(color|font|letter-spacing|line-height|text-(align|indent|transform|shadow|rendering|anchor|size-adjust|underline|emphasis|decoration-skip|wrap|orientation|combine)|white-space|word-|visibility|direction|list-style|quotes|tab-size|overflow-wrap|hyphen|caption-side|border-collapse|border-spacing|empty-cells|orphans|widows|writing-mode|paint-order|fill|stroke|-webkit-text|-webkit-font|-webkit-locale|-webkit-rtl|-webkit-hyphenate|-webkit-line-break|-webkit-user-modify|-webkit-tap|-webkit-print|-webkit-highlight|accent-color|color-scheme|dominant-baseline|image-rendering|line-break|ruby|speak|text-spacing|print-color|marker|clip-rule|shape-rendering|color-interpolation|color-rendering|pointer-events|cursor|user-select|interpolate-size|math)/;
const inh = new Map(); const inherited = (p) => { let v = inh.get(p); if (v === undefined) { v = INH.test(p); inh.set(p, v); } return v; };
let defaults = null; // tag -> { prop: value } in a blank frame (the UA defaults), computed once
function defaultsFor(tag) {
  if (!defaults) defaults = { frame: null, map: new Map() };
  if (defaults.map.has(tag)) return defaults.map.get(tag);
  let f = defaults.frame;
  if (!f) {
    f = document.createElement("iframe"); f.setAttribute("aria-hidden", "true"); f.tabIndex = -1;
    f.style.cssText = "position:fixed;left:-9999px;top:0;width:10px;height:10px;border:0;visibility:hidden";
    document.body.appendChild(f); defaults.frame = f;
    const d = f.contentDocument; d.open(); d.write("<!DOCTYPE html><html><body></body></html>"); d.close();
  }
  const d = f.contentDocument, el = d.createElement(tag); d.body.appendChild(el);
  const cs = f.contentWindow.getComputedStyle(el), o = {};
  for (let i = 0; i < cs.length; i++) o[cs[i]] = cs.getPropertyValue(cs[i]);
  el.remove(); defaults.map.set(tag, o);
  return o;
}
function dropFrame() { try { defaults?.frame?.remove(); } catch (_) {} if (defaults) defaults.frame = null; }

const URL_RE = /url\((['"]?)(?!#)(?!data:)([^'")]+)\1\)/g;
const toDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
const cache = new Map(); // absolute url -> data URL (kept between captures: icons, fonts)
async function inline(url) {
  if (cache.has(url)) return cache.get(url);
  let v = null;
  try { const u = new URL(url, location.href); if (u.origin === location.origin) { const r = await fetch(u.href, { cache: "force-cache" }); if (r.ok) v = await toDataURL(await r.blob()); } } catch (_) { v = null; }
  cache.set(url, v); return v;
}

/** One element's style as inline text: the computed values that differ from the default of its tag or from its parent.
 *  `pm` is the parent's map (prop -> value), the element's own map is filled into `mine` (read once per element). */
// the properties worth copying (read once): not custom properties, nothing that cannot change a still picture
const JUNK = /^(--|animation|transition|scroll-|overscroll|contain-intrinsic|anchor|position-try|position-anchor|view-transition|speak|orphans|widows|page|break-|caret|cursor|pointer-events|user-select|-webkit-user|touch-action|will-change|timeline|view-timeline|scroll-timeline|animation-|offset|counter-|app-region|interactivity|reading-|field-sizing|-webkit-tap|-webkit-locale|-webkit-rtl|-webkit-highlight|-webkit-print|print-color|math-|ruby-|interpolate-size|dynamic-range|hyphenate|text-size-adjust|-webkit-text-size|content-visibility|shape-|buffered|color-interpolation|color-rendering|text-rendering|image-rendering|forced-color|zoom$)/;
let PROPS = null;
const propsOf = (cs) => (PROPS ||= [...cs].filter((p) => !JUNK.test(p) && !NO_COPY.has(p)));
function styleText(cs, def, pm, svgChild, mine) {
  let s = "";
  if (svgChild) { for (const p of SVG_KEEP) { const v = cs.getPropertyValue(p); if (mine) mine[p] = v; if (v && (!pm || v !== pm[p])) s += `${p}:${v};`; } return s; }
  for (const p of propsOf(cs)) { // (custom properties are left out: every value is already resolved)
    const v = cs.getPropertyValue(p); if (mine) mine[p] = v;
    if ((pm && v === pm[p] && (v === def[p] || inherited(p))) || (!pm && v === def[p])) continue;
    s += `${p}:${v};`;
  }
  return s;
}

/** The clone of `root` (sync: the screen as it is at this moment). Returns { node, urls, ids, pseudo } */
function cloneTree(root, skip) {
  const urls = new Set(), ids = new Set(), pseudo = []; let pn = 0;
  const vw = innerWidth, vh = innerHeight;
  const walk = (el, pm, inSvg) => {
    if (el.nodeType === 3) return document.createTextNode(el.nodeValue);
    if (el.nodeType !== 1 || SKIP_TAGS.has(el.tagName.toUpperCase())) return null;
    if (skip && el.matches(skip)) return null;
    const cs = getComputedStyle(el), look = el instanceof SVGElement && /display:\s*var\(--i[23][^)]*\)|transform:\s*var\(--l3c[^)]*\)/.exec(el.getAttribute("style") || "")?.[0]; // w84 drawn or 3D inside a symbol: decided where it is used
    if (cs.display === "none" && !look) return null;
    const tag = el.tagName, isSvg = el instanceof SVGElement, svgChild = isSvg && inSvg;
    // a box wholly off the screen (and not fixed content that could be on it): skipped, which keeps big off-screen lists cheap
    if (!isSvg && el !== root && cs.position !== "fixed") { const r = el.getBoundingClientRect(); if (r.width && r.height && (r.bottom < -vh || r.top > 2 * vh || r.right < -vw || r.left > 2 * vw)) { const ph = document.createElementNS(XHTML, "div"); ph.setAttribute("style", `display:${cs.display};width:${r.width}px;height:${r.height}px;margin:${cs.margin};position:${cs.position};flex:${cs.flex}`); return ph; } }
    let c;
    if (tag === "CANVAS") {
      c = document.createElementNS(XHTML, "img");
      // (WebP keeps the transparency; where it cannot be encoded the browser gives PNG)
      try { if (cs.visibility !== "hidden" && !(el.paintNow && !el.classList.contains("on"))) { el.paintNow?.(); /* w81 the 3D board keeps no picture between frames; without "on" the flat board is the one you see */ c.setAttribute("src", el.toDataURL("image/webp", 0.9)); } } catch (_) { /* tainted: an empty box */ }
    } else if (tag === "IMG") {
      c = document.createElementNS(XHTML, "img");
      const src = el.currentSrc || el.src; if (src && !src.startsWith("data:")) urls.add(src);
      if (src) c.setAttribute("src", src);
      if (el.alt) c.setAttribute("alt", el.alt);
    } else {
      c = isSvg ? el.cloneNode(false) : document.createElementNS(XHTML, tag.toLowerCase() === "body" ? "div" : tag.toLowerCase());
      if (!isSvg) for (const a of el.attributes) if (/^(colspan|rowspan|type|value|placeholder|dir|lang|open|disabled|checked|selected|role)$/.test(a.name)) c.setAttribute(a.name, a.value);
    }
    if (isSvg) {
      c.removeAttribute("class"); c.removeAttribute("id") ; // ids stay unique: referenced ones are added again below
      for (const at of ["href", "xlink:href"]) { const h = el.getAttribute(at); if (h && h[0] === "#") ids.add(h.slice(1)); else if (h && !h.startsWith("data:") && tag.toLowerCase() === "image") urls.add(new URL(h, location.href).href); }
      for (const p of ["fill", "stroke", "clip-path", "mask", "filter", "marker-start", "marker-end"]) { const v = el.getAttribute(p) || ""; const m = /url\(['"]?#([^'")]+)/.exec(v); if (m) ids.add(m[1]); }
      if (el.id && el.querySelector) { /* an <svg> defining its own gradients: keep its id so its children's url(#..) resolve */ }
      if (el.id) c.setAttribute("id", el.id);
    }
    const def = svgChild ? null : defaultsFor(isSvg ? "span" : tag.toLowerCase() === "body" ? "div" : tag.toLowerCase());
    const mine = {}; let st = styleText(cs, def, pm, svgChild, mine);
    if (!svgChild) {
      st += "animation:none;transition:none;";
      for (const m of st.matchAll(URL_RE)) urls.add(new URL(m[2], location.href).href);
      for (const m of st.matchAll(/url\(['"]?#([^'")]+)/g)) ids.add(m[1]);
      if (tag === "CANVAS") st += `width:${el.getBoundingClientRect().width}px;height:${el.getBoundingClientRect().height}px;`; if (el.paintNow) st += `opacity:${el.classList.contains("on") ? 1 : 0};`; // (also while it still fades in or out)
    }
    if (!isSvg && cs.webkitLineClamp > 1 && el.clientHeight < 1.7 * (parseFloat(cs.lineHeight) || 1.2 * parseFloat(cs.fontSize))) st += "white-space:nowrap;overflow:visible;"; // w115 one line on the screen is one line here too: a hair wider and its last word went to a second line that nobody sees
    if (isSvg && document.documentElement.dataset.look3d) { const a = cs.getPropertyValue("--i2"), b = cs.getPropertyValue("--i3"), l = cs.getPropertyValue("--l3c"); if (a || b) st += `--i2:${a || "inline"};--i3:${b || "none"};${l ? `--l3c:${l};` : ""}`; } // w84 drawn or 3D: per place (themes/avatar.css)
    if (look) st += `${look};`;
    if (st) c.setAttribute("style", st);
    // pseudo-elements with content: a class and a rule of their own
    if (!isSvg) for (const ps of ["::before", "::after"]) {
      const pcs = getComputedStyle(el, ps), ct = pcs.content;
      if (!ct || ct === "none" || ct === "normal" || pcs.display === "none") continue;
      const cls = `fbp${pn++}`; c.setAttribute("class", ((c.getAttribute("class") || "") + " " + cls).trim());
      const t = styleText(pcs, defaultsFor("span"), mine, false, null);
      for (const m of t.matchAll(URL_RE)) urls.add(new URL(m[2], location.href).href);
      pseudo.push(`.${cls}${ps}{${t}content:${ct};animation:none;transition:none}`);
    }
    // form state
    if (tag === "INPUT") { if (el.type === "checkbox" || el.type === "radio") { if (el.checked) c.setAttribute("checked", ""); } else c.setAttribute("value", el.value); }
    if (tag === "TEXTAREA") c.textContent = el.value;
    if (tag === "SELECT") { const o = el.selectedOptions?.[0]; if (o) { const r = document.createElementNS(XHTML, "span"); r.textContent = o.textContent; c = document.createElementNS(XHTML, "div"); c.setAttribute("style", st); c.appendChild(r); return c; } }
    if (tag !== "TEXTAREA" && tag !== "CANVAS" && tag !== "IMG") {
      const shiftX = el.scrollLeft || 0, shiftY = el.scrollTop || 0;
      for (const ch of el.childNodes) {
        const k = walk(ch, mine, isSvg);
        if (!k) continue;
        if ((shiftX || shiftY) && k.nodeType === 1 && !isSvg) { const kc = ch.nodeType === 1 ? getComputedStyle(ch) : null, tf = kc && kc.transform !== "none" ? " " + kc.transform : "", pos = kc?.position; if (pos !== "fixed" && pos !== "sticky") k.setAttribute("style", (k.getAttribute("style") || "") + `transform:translate(${-shiftX}px,${-shiftY}px)${tf};`); }
        else if ((shiftX || shiftY) && k.nodeType === 3) { const w = document.createElementNS(XHTML, "span"); w.setAttribute("style", `display:inline-block;transform:translate(${-shiftX}px,${-shiftY}px)`); w.appendChild(k); c.appendChild(w); continue; }
        c.appendChild(k);
      }
    }
    return c;
  };
  return { node: walk(root, null, false), urls, ids, pseudo };
}

/** The @font-face rules of the fonts in use, with their files as data URLs (fetched once). */
async function fontCss() {
  const used = new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/["']/g, "")));
  const rules = [];
  for (const sh of document.styleSheets) {
    let list; try { list = sh.cssRules; } catch (_) { continue; }
    for (const r of list) {
      if (r.type !== CSSRule.FONT_FACE_RULE) continue;
      const fam = r.style.getPropertyValue("font-family").replace(/["']/g, "").trim(); if (!used.has(fam)) continue;
      let css = r.cssText; const base = sh.href || location.href;
      for (const m of [...css.matchAll(URL_RE)]) { const abs = new URL(m[2], base).href, d = await inline(abs); css = css.split(m[0]).join(d ? `url("${d}")` : "none"); }
      rules.push(css);
    }
  }
  return rules.join("\n");
}

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.decoding = "sync"; i.onload = () => res(i); i.onerror = () => rej(new Error("svg image")); i.src = src; });
const blobOf = (c, type, q) => new Promise((res) => { try { c.toBlob((b) => res(b), type, q); } catch (_) { res(null); } });

/** The screen now as a compressed picture: { url, w, h, bytes } or null (also after 20 s: the first picture took 7 to 10 s on a slow computer, on Flat and in 3D). The DOM is read at once (synchronously, before this returns), so a
 *  sheet opened right after the call is not in the picture; the drawing finishes later. */
export function captureScreen({ skip = "", maxH = 1080, maxBytes = 300 * 1024, timeout = 20000 } = {}) {
  let timer = 0, snap = null;
  const W = innerWidth, H = innerHeight, t0 = performance.now();
  try { snap = cloneTree(document.body, skip || null); } catch (_) { snap = null; }
  dropFrame();
  captureScreen.ms = Math.round(performance.now() - t0); // (how long the screen was read: for a look in the console)
  const work = (async () => {
    if (!snap?.node) return null;
    const { node, urls, ids, pseudo } = snap;
    // the page under everything: the html element's own background and the root's custom properties (theme colours)
    const hcs = getComputedStyle(document.documentElement);
    let rootVars = ""; for (let i = 0; i < hcs.length; i++) if (hcs[i].startsWith("--")) rootVars += `${hcs[i]}:${hcs.getPropertyValue(hcs[i])};`;
    // svg <use> / url(#id) targets that are not in the clone (the icon sprite is display:none): copied into a hidden <svg>
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    defs.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden"); defs.setAttribute("aria-hidden", "true");
    const seen = new Set();
    const addId = (id) => {
      if (seen.has(id)) return; seen.add(id);
      const src = document.getElementById(id); if (!src || !(src instanceof SVGElement)) return;
      const k = src.cloneNode(true); defs.appendChild(k);
      for (const e of [k, ...k.querySelectorAll("*")]) for (const at of ["href", "xlink:href", "fill", "stroke", "clip-path", "mask"]) { const v = e.getAttribute(at) || ""; const m = v[0] === "#" ? [0, v.slice(1)] : /url\(['"]?#([^'")]+)/.exec(v); if (m) addId(m[1]); }
    };
    // ids that the clone already holds need no copy
    const inClone = new Set([...node.querySelectorAll("[id]")].map((e) => e.getAttribute("id")));
    for (const id of ids) if (!inClone.has(id)) addId(id);
    // images and url(...) as data URLs
    const map = new Map(); await Promise.all([...urls].map(async (u) => map.set(u, await inline(u))));
    const fix = (s) => s.replace(URL_RE, (all, q, u) => { const d = map.get(new URL(u, location.href).href); return d ? `url("${d}")` : "none"; });
    for (const e of [node, ...node.querySelectorAll("*")]) {
      const st = e.getAttribute("style"); if (st && st.includes("url(")) e.setAttribute("style", fix(st));
      if (e.localName === "img") { const s = e.getAttribute("src"); if (s && !s.startsWith("data:")) { const d = map.get(new URL(s, location.href).href); if (d) e.setAttribute("src", d); else e.removeAttribute("src"); } }
      if (e.localName === "image") { const h = e.getAttribute("href"); if (h && !h.startsWith("data:")) { const d = map.get(new URL(h, location.href).href); if (d) e.setAttribute("href", d); } }
    }
    const fonts = await fontCss();
    const style = document.createElementNS(XHTML, "style"); style.textContent = fonts + "\n" + pseudo.map(fix).join("\n");
    const wrap = document.createElementNS(XHTML, "div");
    wrap.setAttribute("style", `${rootVars}position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${hcs.backgroundColor};`);
    const bodyBox = node; bodyBox.setAttribute("style", (bodyBox.getAttribute("style") || "") + `margin:0;transform:translate(${-scrollX}px,${-scrollY}px);`);
    wrap.append(style, defs, bodyBox);
    const xml = new XMLSerializer().serializeToString(wrap);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="100%" height="100%">${xml}</foreignObject></svg>`;
    const img = await loadImg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
    // draw: at most maxH tall (device pixels when the phone has them), JPEG (WebP is not smaller enough to matter and JPEG decodes everywhere)
    let scale = Math.min(Math.max(1, Math.min(devicePixelRatio || 1, 2)), maxH / H);
    for (let round = 0; round < 4; round++) {
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(W * scale)); c.height = Math.max(1, Math.round(H * scale));
      const x = c.getContext("2d"); x.fillStyle = hcs.backgroundColor && hcs.backgroundColor !== "rgba(0, 0, 0, 0)" ? hcs.backgroundColor : "#fff"; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.68, 0.55]) {
        const b = await blobOf(c, "image/jpeg", q); if (!b) return null;
        if (b.size <= maxBytes) return { url: await toDataURL(b), w: c.width, h: c.height, bytes: b.size };
      }
      scale *= 0.75;
    }
    return null;
  })();
  return Promise.race([work, new Promise((res) => { timer = setTimeout(() => res(null), timeout); })]).catch(() => null).finally(() => clearTimeout(timer));
}

/** A picture the player chose (file input): scaled to at most maxH tall and compressed the same way. */
export async function compressFile(file, { maxH = 1080, maxBytes = 300 * 1024 } = {}) {
  try {
    const url = await toDataURL(file), img = await loadImg(url);
    let scale = Math.min(1, maxH / img.naturalHeight, 1600 / img.naturalWidth);
    for (let round = 0; round < 4; round++) {
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.68, 0.55]) { const b = await blobOf(c, "image/jpeg", q); if (b && b.size <= maxBytes) return { url: await toDataURL(b), w: c.width, h: c.height, bytes: b.size }; }
      scale *= 0.75;
    }
  } catch (_) { /* not a picture */ }
  return null;
}
