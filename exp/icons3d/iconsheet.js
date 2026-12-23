// w83 mockup: the icon sheet (test page only): every 3D icon large and at 16, 20, 24 and 32 px next to the present one, and the icons put into a running game.
import { icon, dieSvg } from "../../src/themes/manager.js";
import { oicon } from "../../src/ui-icons.js";
const src = (id, c) => `exp/icons3d/img/${id}${c ? "-" + c : ""}.webp`, SEATS = ["red", "blue", "orange", "green", "ivory", "purple"];
const L = [["wood", "Hout", "wood"], ["brick", "Baksteen", "brick"], ["sheep", "Wol", "sheep"], ["wheat", "Graan", "wheat"], ["ore", "Erts", "ore"], ["road", "Weg", "road", 1], ["settlement", "Dorp", "settlement", 1], ["city", "Stad", "city", 1], ["ship", "Schip", "ship", 1], ["devcard", "Ontwikkeling", "devcard"], ["knight", "Ridder", "knight"], ["robber", "Struikrover", "robber"], ["dice", "Dobbelsteen", "dice"], ["trade", "Ruilen", "trade"], ["build", "Bouwen", "build"], ["puzzle", "Dagpuzzel", ""], ["replay", "Terugblik", "history"], ["bars", "Bots", "bars"], ["trophy", "Ranglijst", "trophy"]];
const TAB = { puzzle: 1, replay: 1, bars: 1, trophy: 1 };
const now = (id, key, px) => { const h = TAB[id] ? (id === "puzzle" ? document.querySelector('.sh-tab[data-tab="daily"] svg')?.outerHTML || oicon("info") : oicon(key)) : icon(key); return `<span class="i83" style="width:${px}px;height:${px}px">${h}</span>`; };
const img = (id, px, c) => `<img style="width:${px}px;height:${px}px;display:block" src="${src(id, c)}">`;
export async function sheet(night) {
  const d = document.createElement("div"); d.id = "ics"; d.style.cssText = `position:fixed;left:0;top:0;z-index:99999;width:1200px;box-sizing:border-box;padding:16px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;background:${night ? "#17242C" : "#FDFBF5"};color:${night ? "#EDE6D8" : "#22313A"};font:650 13px Figtree,sans-serif`;
  const row = (l, f) => `<div style="display:flex;align-items:center;gap:7px;height:34px"><span style="width:20px;opacity:.75">${l}</span>${[16, 20, 24, 32].map(f).join("")}</div>`;
  d.innerHTML = `<style>.i83 svg{width:100%!important;height:100%!important;display:block}</style>` + L.map(([id, name, key, t]) => { const c = t ? "red" : ""; return `<div style="border:1px solid ${night ? "#33444D" : "#E6DDCB"};border-radius:14px;padding:9px 10px;display:grid;grid-template-columns:84px 1fr;gap:6px;align-items:center"><div>${img(id, 84, c)}<div style="text-align:center;margin-top:3px">${name}</div></div><div>${row("3D", (px) => img(id, px, c))}${row("Nu", (px) => now(id, key, px))}</div></div>`; }).join("")
    + `<div style="grid-column:span 1;border:1px dashed ${night ? "#4A5D67" : "#CFC3AA"};border-radius:14px;padding:8px 10px;display:grid;grid-template-columns:repeat(6,1fr);gap:4px;align-items:center">${["settlement", "city", "road", "ship"].map((k) => SEATS.map((c) => img(k, 28, c)).join("")).join("")}</div>`;
  document.body.append(d); await Promise.all([...d.querySelectorAll("img")].map((m) => m.decode()));
}
/** In a running game: the sprite's icons, the hand cards' pictures; the pieces in the player's own colour (red). */
export async function wear() {
  const put = (s, h) => { const e = document.getElementById(s); if (e) e.innerHTML = h; }, im = (id, c, x = -54, w = 108) => `<image href="${src(id, c)}" x="${x}" y="${x}" width="${w}" height="${w}"/>`;
  L.forEach(([id, , key, t]) => { if (key && !TAB[id]) put(`ic-${key}`, im(id, t ? "red" : "")); });
  ["wood", "brick", "sheep", "wheat", "ore"].forEach((r) => ["card-", "cardm-"].forEach((k) => { const g = document.querySelector(`#${k}${r} g[clip-path]`); if (!g) return; const hero = [...g.children].filter((e) => e.tagName === "g").pop(), m = k === "cardm-", w = m ? 196 : 160; hero.outerHTML = `<image href="${src(r)}" x="${125 - w / 2}" y="${(m ? 141 : 116) - w / 2}" width="${w}" height="${w}"/>`; }));
  [["devcard"], ["knight"], ["road", 1], ["settlement", 1], ["city", 1], ["robber"], ["trade"]].forEach(([k, t]) => document.querySelectorAll(`svg.ci-${k}`).forEach((s) => { s.innerHTML = im(k, t ? "red" : "", -1, 26); }));
  await Promise.all(L.map(([id, , , t]) => { const m = new Image(); m.src = src(id, t ? "red" : ""); return m.decode(); }));
}
