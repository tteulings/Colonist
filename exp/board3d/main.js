// w81 3D board, the mockup page: the renderer of src/board3d on one fixed position (data.js), with two buttons. The game uses the same renderer.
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
const gone = () => { const h = $("hint"); if (h) h.classList.add("off"); };
function start() {
  let b; try { b = createBoard3D($("c"), { yaw: Math.PI / 6, calm: () => mq.matches, onMove: gone, pad: { x: 4, top: 70, bottom: 70 }, manual: params.has("test") }); } catch (e) { console.warn(e); fail("Deze telefoon of browser kan het 3D-bord niet tonen (WebGL ontbreekt). Het gewone bord werkt wel."); return; }
  const make = (l) => (l ? late(createBoardGeometry) : applyBoard(createBoardGeometry(1000, 1000), BOARD)); let isLate = !params.has("early"), key = 1, pos = make(isLate),  night = params.has("night"); b.set(toPosition(pos));
  const setNight = (on) => { night = on; b.setNight(on); document.body.classList.toggle("night", on); const n = $("night"); n.querySelector("path").setAttribute("d", on ? "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19" : "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"); n.setAttribute("aria-pressed", String(on)); n.querySelector("span").textContent = on ? "Dag" : "Nacht"; };
  $("stage").onclick = () => { isLate = !isLate; pos = make(isLate); b.set(toPosition(pos, ++key)); $("stage").textContent = isLate ? "Begin" : "Later"; }; $("reset").onclick = () => b.home(); $("night").onclick = () => setNight(!night); setNight(night); addEventListener("resize", b.resize);
  const run = () => (document.hidden ? b.stop() : b.start()); document.addEventListener("visibilitychange", run); mq.addEventListener("change", () => b.touch()); b.frame(3); run(); setTimeout(gone, 7000);
  window.board3d = Object.assign(b, { setNight2: setNight, pos, show: () => b.set(toPosition(pos)) });
}
Promise.race([document.fonts ? document.fonts.load("700 100px Outfit", "0123456789:") : 0, new Promise((r) => setTimeout(r, 1500))]).catch(() => 0).then(start);
