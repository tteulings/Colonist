// w83 mockup: puts the new map pictures and the Flat / 3D choice into the real start screen (test browser only). mock("a" | "b", night)
import { thumbA } from "./thumbs-a.js";
import { IDS } from "./positions.js";
export async function pictures(v, night, T) {
  const o = {}; for (const id of IDS) o[id] = v === "a" ? thumbA(id, T, { night }) : `<img alt="" src="exp/start83/img/${id}${night ? "-night" : ""}.webp">${id === "shape" || id === "randsea" ? '<span class="m83-q">?</span>' : ""}`; return o;
}
export async function mock(v, night) {
  const g = window.__colonistGame, pics = await pictures(v, night, g.theme);
  if (!document.getElementById("m83")) { const l = document.createElement("link"); l.id = "m83"; l.rel = "stylesheet"; l.href = "exp/start83/mock.css"; document.head.append(l); await new Promise((r) => { l.onload = r; }); }
  document.querySelectorAll(".hm-qmap .hm-map").forEach((c) => {
    const id = c.dataset.q.split(":")[1], th = c.querySelector(".hm-map-th"), ok = c.querySelector(".hm-map-ok"), nw = c.querySelector(".hm-map-new"); th.innerHTML = pics[id];
    if (ok) { ok.className = "m83-ok"; th.append(ok); } if (nw) { nw.className = "m83-new"; th.append(nw); }
  });
  [...document.querySelectorAll("button")].filter((b) => /^\s*(Oplossen|Solve)/.test(b.innerText)).forEach((b) => b.classList.add("m83-solve"));
  const seg = document.createElement("div"); seg.className = "hm-qrow"; const on3 = v === "b";
  seg.innerHTML = `<span class="hm-ql" aria-hidden="true">Bord</span><div class="sh-seg" role="radiogroup" aria-label="Bord"><button type="button" role="radio" aria-checked="${!on3}" class="${on3 ? "" : "on"}">Plat</button><button type="button" role="radio" aria-checked="${on3}" class="${on3 ? "on" : ""}">3D</button></div>`;
  document.querySelector(".hm-qmap").after(seg);
  await Promise.all([...document.querySelectorAll(".hm-map-th img")].map((i) => i.decode()));
}
