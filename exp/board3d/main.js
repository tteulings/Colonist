// w81 3D board, the mockup page: the renderer of src/board3d on a fixed position (data.js or late.js), with buttons to throw the dice and move the robber. The game uses the same renderer.
import { createBoardGeometry } from "../../src/sim/rules/boards.js";
import { createBoard3D } from "../../src/board3d/scene.js";
import { SEAT_COLORS_3D as SEATS } from "./palette.js";
import { BOARD, applyBoard } from "./data.js";
import { late } from "./late.js";
const $ = (id) => document.getElementById(id), mq = matchMedia("(prefers-reduced-motion: reduce)"), params = new URLSearchParams(location.search);
export function toPosition(pos, key = 1) {
  const G = pos.geometry, x = (p) => (p.x - G.centerX) / G.hexSize, z = (p) => (p.y - G.centerY) / G.hexSize;
  return { key, hexes: G.hexes.map((h) => ({ id: h.id, x: x(h.center), z: z(h.center), resource: h.resource, number: h.number, lake: h.lake, nodes: h.nodes, edges: h.edges })), nodes: G.nodes.map((n) => ({ id: n.id, x: x(n), z: z(n), owner: n.owner, structure: n.structure, neighbors: n.neighbors, adjacentHexes: n.adjacentHexes })), edges: G.edges.map((e) => ({ id: e.id, nodes: e.nodes, hexIds: e.hexIds, owner: e.owner, ship: e.ship })), ports: pos.ports, robber: pos.robberHexId, pirate: null, seats: pos.players.map((p) => SEATS[p.color]) };
}
function fail(text) { $("msg").textContent = text; $("msg").classList.add("on"); $("hint").remove(); document.querySelector(".bar").style.display = "none"; }
let sayT = 0; const gone = () => $("hint").classList.add("off"), say = (t) => { const h = $("hint"); h.textContent = t; h.classList.remove("off"); clearTimeout(sayT); sayT = setTimeout(gone, 4500); };
function start() {
  let b; try { b = createBoard3D($("c"), { yaw: Math.PI / 6, calm: () => mq.matches, onMove: gone, pad: { x: 12, top: 70, bottom: 84, under: 138 /* the hint above the buttons */ }, manual: params.has("test") }); } catch (e) { console.warn(e); fail("Deze telefoon of browser kan het 3D-bord niet tonen (WebGL ontbreekt). Het gewone bord werkt wel."); return; }
  const make = (l) => (l ? late(createBoardGeometry) : applyBoard(createBoardGeometry(1000, 1000), BOARD)); let isLate = !params.has("early"), key = 1, pos = make(isLate), night = params.has("night"); b.set(toPosition(pos));
  const setNight = (on) => { night = on; b.setNight(on); document.body.classList.toggle("night", on); const n = $("night"); n.querySelector("path").setAttribute("d", on ? "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19" : "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"); n.setAttribute("aria-pressed", String(on)); n.querySelector("span").textContent = on ? "Dag" : "Nacht"; };
  // Gooi: a pasture's number first and a 7 every fourth throw, so that you soon see every reaction; Rover: a pasture, a forest, a road with a wagon, and round again
  let turn = 0, visit = 0, fled = false; const land = () => pos.geometry.hexes.filter((h) => h.number && h.id !== pos.robberHexId), any = (l) => l[Math.floor(Math.random() * l.length)];
  $("roll").onclick = () => { const k = turn % 4, sheep = land().filter((h) => h.resource === "sheep"), n = k === 3 ? 7 : k === 0 && sheep.length ? any(sheep).number : any(land()).number; turn += 1; if (n === 7) { b.light([]); b.seven(); say("Gegooid: 7. De schapen en vogels schrikken"); return; } const ids = land().filter((h) => h.number === n).map((h) => h.id); b.light(ids); say(`Gegooid: ${n}${ids.some((i) => pos.geometry.hexes[i].resource === "sheep") ? ". De schapen springen" : ""}`); };
  $("rob").onclick = () => {
    const near = (h) => b.life.carts.some((c) => c.s > 0.1 && Math.hypot(c.x - b.state.hexes[h.id].x, c.z - b.state.hexes[h.id].z) < 0.99), kind = [["sheep", "wei. De schapen rennen weg"], ["wood", "bos. De vogels vliegen op"], ["", "weg. De wagen gaat ervandoor"]], l = land();
    if (visit % 3 !== 2 && !fled && b.life.carts.some((q) => q.s > 0.3)) visit = 2; /* wagons drive now and then: take one while it is there */
    for (let i = 0; i < 3; i += 1) { const [res, text] = kind[visit++ % 3], c = l.filter((h) => (res ? h.resource === res : near(h) && h.resource !== "sheep" && h.resource !== "wood")); if (!c.length) continue; const room = res ? c : c.filter((h) => b.life.carts.some((k) => { const q = b.state.hexes[h.id], w = k.way; return Math.hypot(k.x - q.x, k.z - q.z) < 0.99 && w.pts.some((p, j) => j && Math.hypot((p[0] + w.pts[j - 1][0]) / 2 - q.x, (p[1] + w.pts[j - 1][1]) / 2 - q.z) > 0.95); })); /* a wagon with somewhere to go, if there is one */ pos.robberHexId = any(room.length ? room : c).id; fled = !res; b.set(toPosition(pos, key)); say(`Rover op ${res ? "een " : "de "}${text}`); return; }
  };
  $("stage").onclick = () => { isLate = !isLate; pos = make(isLate); b.set(toPosition(pos, ++key)); $("stage").textContent = isLate ? "Begin" : "Later"; turn = visit = 0; }; $("reset").onclick = () => b.home(); $("night").onclick = () => setNight(!night); setNight(night); addEventListener("resize", b.resize);
  const run = () => (document.hidden ? b.stop() : b.start()); document.addEventListener("visibilitychange", run); mq.addEventListener("change", () => b.touch()); b.frame(3); run(); setTimeout(gone, 7000);
  window.board3d = Object.assign(b, { setNight2: setNight, show: () => b.set(toPosition(pos, key)) }); Object.defineProperty(b, "pos", { get: () => pos });
}
Promise.race([document.fonts ? document.fonts.load("700 100px Outfit", "0123456789:") : 0, new Promise((r) => setTimeout(r, 1500))]).catch(() => 0).then(start);
