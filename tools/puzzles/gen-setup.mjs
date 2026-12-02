// v2.0.21 START TRAINER bank, step 1: like tools/puzzles/gen.mjs, but only the set-up (start spot) decisions, on every board the puzzle board draws
// (Island random / balanced, Lake, Isthmus, Random shape), with 3 or 4 players. The game stops after the set-up (playGame stopTurn: 1), so a game costs
// only its set-up evaluations. Every set-up decision is screened with the review's Quick model, checked with the Standard engine (src/review/evaluate.js)
// and kept when the best spot clearly beats the next one (the same filter as the daily bank: a 6-point gap and 2x the noise).
// The board goes out as its compact layout (src/puzzle.js packGeo / expandGeo: the axial hexes, the hex size and the first centre), checked here to rebuild
// the game's own node and edge ids exactly.
//   node tools/puzzles/gen-setup.mjs SEED OUT.jsonl        (ONE game per process; tools/puzzles/build-setup.mjs merges and selects)
import fs from "node:fs";
const seed = +process.argv[2] || 1, out = process.argv[3] || "setup.jsonl";
const lib = await import("../../tests/golden/lib.mjs");
const { loadRecord } = await import("../../src/review/engine.js");
const { evaluateRecord } = await import("../../src/review/evaluate.js");
const { explain } = await import("../../src/review/why.js");
const { packGeo, expandGeo } = await import("../../src/puzzle.js");
const { g } = lib;
let gid = 0;
g._rvOff = false; g._stSync = () => {};
g._rvOn = function () { return !!this.stats && !this.winner; };
g._stReset = function () { this.stats = { id: "pz" + (++gid), steps: [], ev: [] }; this._rvReset(this.stats.id); };

const PRESETS = ["expert", "expert", "intermediate", "builder", "trader", "shark"];
const MAPS = [["island", "random"], ["island", "balanced"], ["lake", "random"], ["isthmus", "random"], ["shape", "random"]];
const MIN_GAP = 0.06;
const r1 = (x) => Math.round(x * 1000) / 10;

const rnd = lib.mulberry32(seed * 104729 + 17);
const [board, map] = process.env.PZ_MAP ? process.env.PZ_MAP.split(":") : MAPS[seed % MAPS.length];
const np = rnd() < 0.4 ? 3 : 4;
const seats = Array.from({ length: np }, () => PRESETS[Math.floor(rnd() * PRESETS.length)]);
const t0 = Date.now();
lib.playGame({ id: "su" + seed, seed, seats, map, board, stopTurn: 1 });
const G = g.geometry;
const geo = packGeo(G);
{ // the compact board must rebuild the game's own ids
  const x = expandGeo(geo);
  const okN = x.nodes.length === G.nodes.length && x.nodes.every((n, i) => Math.abs(n.x - G.nodes[i].x) < 0.2 && Math.abs(n.y - G.nodes[i].y) < 0.2);
  const okE = x.edges.length === G.edges.length && x.edges.every((e, i) => e.nodes[0] === G.edges[i].nodes[0] && e.nodes[1] === G.edges[i].nodes[1] && e.hexIds.join() === G.edges[i].hexIds.join());
  if (!okN || !okE) { console.error("seed", seed, "geometry does not rebuild", okN, okE); process.exit(1); }
}
const recs = g._rv.recs.slice(), base = JSON.parse(JSON.stringify(g._rv.base));
const names = JSON.parse(recs[recs.length - 1].st).players.map((p) => p.name);
const load = (rc) => loadRecord(g, base, rc);
const lines = [];
const idx = recs.map((_, k) => k).filter((k) => recs[k].k === "setup");
for (const i of idx) {
  const rec = recs[i];
  let q;
  try { q = evaluateRecord(g, rec, load, { engine: "direct" }); } catch (e) { continue; }
  if (!q.cands || q.cands.length < 3) continue;
  const cs = q.cands.slice().sort((a, b) => b.win - a.win);
  if (cs[0].win - cs[1].win < 0.02) continue;
  let x;
  try { x = evaluateRecord(g, rec, load, {}); } catch (e) { console.error("eval", seed, i, e.message); continue; }
  if (!x.cands || x.cands.length < 3) continue;
  const labels = new Set(x.cands.map((c) => c.label));
  if (labels.size !== x.cands.length) continue;
  let sorted = x.cands.map((c, k) => ({ ...c, k })).sort((a, b) => b.win - a.win);
  let [b, s] = sorted, gap = b.win - s.win, noise = Math.hypot(b.se || 0.015, s.se || 0.015);
  if (gap >= MIN_GAP && gap < 2 * noise && process.env.PZ_REFINE) {
    try { x = evaluateRecord(g, rec, load, { budget: { nPer: +process.env.PZ_REFINE, noHalve: true } }); } catch (e) { continue; }
    sorted = x.cands.map((c, k) => ({ ...c, k })).sort((a2, b2) => b2.win - a2.win); [b, s] = sorted; gap = b.win - s.win; noise = Math.hypot(b.se || 0.015, s.se || 0.015);
  }
  if (process.env.PZ_DEBUG) console.error("dbg", i, sorted.map((c) => `${(c.win * 100).toFixed(1)}±${((c.se || 0) * 100).toFixed(1)}`).join(" "));
  if (gap < MIN_GAP || gap < 2 * noise) continue;
  if (b.win < 0.03) continue;
  let why = null;
  try { const P = load(rec); why = explain(g, P, rec, { label: b.label, focus: b.focus }, { label: s.label, focus: s.focus }); } catch (_) { why = null; }
  const st = JSON.parse(rec.st), pid = rec.pid, n = st.players.length;
  const rot = (q2) => (q2 == null || q2 < 0 ? q2 : (q2 - pid + n) % n);
  const pcs = [];
  st.players.forEach((p, q2) => { (p.settlements || []).forEach((id) => pcs.push([rot(q2), "s", id])); (p.cities || []).forEach((id) => pcs.push([rot(q2), "c", id])); (p.roads || []).forEach((id) => pcs.push([rot(q2), "r", id])); });
  const me = st.players[pid];
  const sum = (o) => Object.values(o || {}).reduce((a, v) => a + v, 0);
  const order = st.players.map((_, k) => (pid + k) % n);
  const setupN = 1 + recs.slice(0, i).filter((r) => r.k === "setup" && r.pid === pid).length;
  const top = sorted.slice(0, 5);
  lines.push(JSON.stringify({
    src: `s${seed}:${i}`, k: "setup", dk: rec.k, t: rec.t, sn: setupN, pos: 1 + recs.slice(0, i).filter((r) => r.k === "setup").length, m: board === "island" ? (map === "balanced" ? "balanced" : "island") : board,
    geo, roll: null, hx: base.hexes.map((h) => [h.resource, h.number || 0]), pt: base.ports.map((p) => [p.edgeId, p.type]), pc: pcs, rb: st.robberHexId,
    me: { r: me.resources, d: me.devCards, nd: me.newDevCards, dvp: 0 },
    vp: order.map((q2) => st.players[q2].victoryPoints), cards: order.map((q2) => sum(st.players[q2].resources)), dev: order.map(() => 0), kp: order.map(() => 0), lr: null, la: null,
    c: top.map((c) => ({ l: c.label, f: c.focus || null, w: r1(c.win), se: Math.round((c.se || 0) * 1000) / 10 })), bot: top.findIndex((c) => c.k === 0),
    gap: r1(gap), why, names: order.map((q2, k) => [names[q2], k]),
  }));
}
fs.writeFileSync(out, lines.length ? lines.join("\n") + "\n" : "");
console.error(`seed ${seed} ${board}/${map} ${np}p: ${idx.length} set-up decisions, ${lines.length} kept, ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(0);
