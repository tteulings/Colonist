// w83 mockup: the avatar sheet (test page only): the present portraits and variants A and B, large and at 32, 48 and 96 px, on light and dark.
import { avatarChar } from "../../src/themes/manager.js";
const IDS = ["rosa", "blaauw", "geelen", "groenewoud", "dewit", "pimpel"], NAME = ["Roodhart", "Blaauw", "Geelen", "Groen", "De Wit", "Pimpel"], COL = { a: "A", b: "B" };
const DAY = ["#B81E2E", "#1F55B8", "#FF8C1A", "#0A6B63", "#FFFFFF", "#D077E8"], NIGHT = ["#FF4F5E", "#6AB0FF", "#FF8A10", "#3FD9C2", "#FFFFFF", "#6A3AA8"];
export const bust = (st, i, px, night) => { const c = (night ? NIGHT : DAY)[i], bg = `color-mix(in srgb, ${i === 4 ? "#B8A57E" : c} ${night ? 34 : 26}%, ${night ? "#22323B" : "#FFF8EC"})`; return `<span style="display:block;flex:none;width:${px}px;height:${px}px;border-radius:50%;overflow:hidden;background:${bg};box-shadow:0 0 0 ${Math.max(2, px / 26)}px ${i === 4 ? (night ? "#fff" : "#4A4234") : c}"><img style="width:100%;height:100%;display:block" src="exp/icons3d/img/${st}-${IDS[i]}${night ? "-night" : ""}.webp"></span>`; };
const now = (i, px) => avatarChar(i).replace('style="', `style="--av:${px}px;--av-ring:${Math.max(2, px / 26)}px;--avatar-radius:50%;box-shadow:0 0 0 ${Math.max(2, px / 26)}px var(--c${i});`);
export async function sheet(night) {
  const pic = (k, i, px) => (k === "now" ? now(i, px) : bust(k, i, px, night)), T = [["now", "Nu", "de huidige tekeningen"], ["a", "A", "facetten, zoals het 3D-bord"], ["b", "B", "ronder en zachter"]];
  const d = document.createElement("div"); d.id = "avs"; d.style.cssText = `position:fixed;left:0;top:0;z-index:99999;width:900px;box-sizing:border-box;padding:18px 22px;background:${night ? "#17242C" : "#FDFBF5"};color:${night ? "#EDE6D8" : "#22313A"};font:600 14px Figtree,sans-serif`;
  d.innerHTML = T.map(([k, l, s]) => `<div style="display:grid;grid-template-columns:120px repeat(4,1fr);gap:10px;align-items:center;padding:8px 0;border-top:1px solid ${night ? "#33444D" : "#E6DDCB"}"><div><b style="font:750 30px Outfit">${l}</b><br>${s}</div>${[0, 1, 2, 3].map((i) => `<div style="display:flex;align-items:center;gap:11px;justify-content:center">${pic(k, i, 96)}<div style="display:grid;gap:11px;justify-items:center">${pic(k, i, 48)}${pic(k, i, 32)}</div></div>`).join("")}</div>`).join("")
    + (night ? "" : `<div style="display:flex;gap:26px;align-items:center;padding:14px 0 4px;border-top:1px solid #E6DDCB"><div style="width:120px">Ook De Wit en Pimpel</div>${[4, 5].map((i) => ["now", "a", "b"].map((k) => pic(k, i, 80)).join("")).join('<span style="width:20px"></span>')}</div>`);
  document.getElementById("avs")?.remove(); document.body.append(d); await Promise.all([...d.querySelectorAll("img")].map((m) => m.decode()));
}
/** Puts variant a or b in the sprite and in the live avatars of a running game. */
export async function wear(st, night) {
  const art = (i) => `<circle r="50" style="fill:color-mix(in srgb, var(--c${i}) ${night ? 34 : 26}%, ${night ? "#22323B" : "#FFF8EC"})"/><image href="exp/icons3d/img/${st}-${IDS[i]}${night ? "-night" : ""}.webp" x="-50" y="-50" width="100" height="100"/>`;
  IDS.forEach((_, i) => { const s = document.getElementById(`av-${i}`); if (s) s.innerHTML = art(i); });
  document.querySelectorAll(".avatar[data-ch] svg").forEach((s) => { if (!s.querySelector("use")) s.innerHTML = art(+s.parentElement.dataset.ch); });
  await Promise.all(IDS.map((k) => { const m = new Image(); m.src = `exp/icons3d/img/${st}-${k}${night ? "-night" : ""}.webp`; return m.decode(); }));
}
