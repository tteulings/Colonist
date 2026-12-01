// v2.0.16 Daily puzzle bank, step 1: play seeded all-bot games headless (tests/golden/lib.mjs, the real src/game.js), record every decision the review records
// (src/review.js, bots included), screen each position with the review's Quick model, check the promising ones with the review's Standard engine (src/review/evaluate.js
// evaluateRecord: the same Monte Carlo the post-game review uses) and write the positions where the best move clearly beats the next one as JSON lines.
//   node tools/puzzles/gen.mjs SEED_FROM SEED_TO OUT.jsonl        (one process per core; tools/puzzles/build.mjs merges and selects)
import fs from "node:fs";
const [from, to, out] = [+process.argv[2] || 1, +process.argv[3] || 2, process.argv[4] || "puzzles.jsonl"];
const lib = await import("../../tests/golden/lib.mjs");
const { loadRecord } = await import("../../src/review/engine.js");
const { evaluateRecord } = await import("../../src/review/evaluate.js");
const { explain } = await import("../../src/review/why.js");
const { g } = lib;
let gid = 0;
g._rvOff = false; g._stSync = () => {};
g._rvOn = function () { return !!this.stats && !this.winner; };
g._stReset = function () { this.stats = { id: "pz" + (++gid), steps: [], ev: [] }; this._rvReset(this.stats.id); };

const PRESETS = ["expert", "expert", "intermediate", "builder", "trader", "shark"];
const KINDS = process.env.PZ_KINDS ? process.env.PZ_KINDS.split(",") : ["setup", "robber", "build", "bank", "buy", "end"];
const MIN_GAP = { setup: 0.06, main: +(process.env.PZ_GAP || 0.05) };
const r1 = (x) => Math.round(x * 1000) / 10;
const typeOf = (rec, label) => rec.k === "setup" ? "setup" : rec.k === "robber" ? "robber" : /^(Bank trade|Trade )/.test(label) ? "trade" : /^End turn/.test(label) ? "end" : /^(Dev card|Development card|Play )/.test(label) ? "dev" : "build";
const focusKey = (f) => (f ? JSON.stringify(f) : "");

function geoOnce() {
  const G = g.geometry, r = (v) => Math.round(v * 10) / 10;
  return { hexSize: G.hexSize, hexes: G.hexes.map((h) => ({ id: h.id, sea: h.resource === "sea" ? 1 : 0, center: { x: r(h.center.x), y: r(h.center.y) }, corners: h.corners.map((c) => ({ x: r(c.x), y: r(c.y) })) })),
    nodes: G.nodes.map((n) => ({ x: r(n.x), y: r(n.y) })), edges: G.edges.map((e) => ({ nodes: e.nodes, hexIds: e.hexIds })) };
}

const lines = [];
let geo = null, evals = 0;
const t0 = Date.now();
for (let seed = from; seed < to; seed++) {
  const rnd = lib.mulberry32(seed * 7919);
  const seats = [0, 1, 2, 3].map(() => PRESETS[Math.floor(rnd() * PRESETS.length)]);
  let res;
  try { res = lib.playGame({ id: "pz" + seed, seed, seats, map: rnd() < 0.5 ? "random" : "balanced" }); } catch (e) { console.error("game", seed, e.message); continue; }
  if (!geo) geo = geoOnce();
  const recs = g._rv.recs.slice(), base = JSON.parse(JSON.stringify(g._rv.base));
  const names = JSON.parse(recs[recs.length - 1].st).players.map((p) => p.name);
  const load = (rc) => loadRecord(g, base, rc);
  let kept = 0, full = 0;
  const idx = recs.map((_, k) => k); for (let k = idx.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [idx[k], idx[j]] = [idx[j], idx[k]]; }
  const per = {};
  for (const i of idx) {
    const rec = recs[i];
    if ((per[rec.k] || 0) >= +(process.env.PZ_PER || 2)) continue;
    if (!KINDS.includes(rec.k) || (rec.k === "build" && rec.a?.free)) continue;
    if (rec.k === "end" && rnd() < 0.6) continue;
    if (rec.t > 40) continue;
    let q;
    try { q = evaluateRecord(g, rec, load, { engine: "direct" }); } catch (e) { continue; }
    if (!q.cands || q.cands.length < 3) continue;
    const cs = q.cands.slice().sort((a, b) => b.win - a.win);
    if (cs[0].win - cs[rec.k === "robber" ? 2 : 1].win < 0.025) continue; // (the robber: near-equal tiles are left out later, so the screen looks at the third)
    if (full >= 14) break;
    full++; evals++;
    let x;
    try { x = evaluateRecord(g, rec, load, {}); } catch (e) { console.error("eval", seed, i, e.message); continue; }
    if (!x.cands || x.cands.length < 3) continue;
    const labels = new Set(x.cands.map((c) => c.label));
    if (labels.size !== x.cands.length) continue; // two options that read the same: not a fair question
    let sorted = x.cands.map((c, k) => ({ ...c, k })).sort((a, b) => b.win - a.win);
    let [b, s] = sorted, gap = b.win - s.win;
    if (process.env.PZ_DEBUG) console.error("dbg", rec.k, rec.t, sorted.map((c) => `${(c.win * 100).toFixed(1)}±${((c.se || 0) * 100).toFixed(1)}`).join(" "));
    const kind = rec.k === "setup" ? "setup" : "main";
    let noise = Math.hypot(b.se || 0.015, s.se || 0.015);
    if (process.env.PZ_REFINE && gap >= MIN_GAP[kind] && gap < 2 * noise) { // close to the noise: look again with 3x the futures (the review's Re-check budget)
      try { x = evaluateRecord(g, rec, load, { budget: { nPer: +process.env.PZ_REFINE, noHalve: true } }); } catch (e) { continue; }
      sorted = x.cands.map((c, k) => ({ ...c, k })).sort((a2, b2) => b2.win - a2.win); [b, s] = sorted; gap = b.win - s.win; noise = Math.hypot(b.se || 0.015, s.se || 0.015);
    }
    if (rec.k === "robber" && gap < MIN_GAP[kind]) { // the robber: tiles that are about as good as the best one are left out of the question (the puzzle asks among the tiles it shows)
      sorted = [b, ...sorted.slice(1).filter((c) => b.win - c.win >= MIN_GAP[kind])];
      if (sorted.length < 3) continue;
      s = sorted[1]; gap = b.win - s.win; noise = Math.hypot(b.se || 0.015, s.se || 0.015);
    }
    if (gap < MIN_GAP[kind] || gap < 2 * noise) continue;
    if (b.win < 0.03) continue; // a lost position: no lesson in it
    // the reason, best vs next best, read from the position (src/review/why.js, the review's "why")
    let why = null;
    try { const P = load(rec); if (rec.k === "robber") { g.pendingAction = null; g.robberContext = null; } why = explain(g, P, rec, { label: b.label, focus: b.focus }, { label: s.label, focus: s.focus }); } catch (_) { why = null; }
    const st = JSON.parse(rec.st), pid = rec.pid, n = st.players.length;
    const rot = (q2) => (q2 == null || q2 < 0 ? q2 : (q2 - pid + n) % n);
    const pcs = [];
    st.players.forEach((p, q2) => { (p.settlements || []).forEach((id) => pcs.push([rot(q2), "s", id])); (p.cities || []).forEach((id) => pcs.push([rot(q2), "c", id])); (p.roads || []).forEach((id) => pcs.push([rot(q2), "r", id])); });
    const me = st.players[pid];
    const sum = (o) => Object.values(o || {}).reduce((a, v) => a + v, 0);
    const order = st.players.map((_, k) => (pid + k) % n);
    const prev = recs[i - 1], knight = rec.k === "robber" && prev && prev.pid === pid && prev.k === "play" && prev.a?.t === "knight";
    const setupN = rec.k === "setup" ? 1 + recs.slice(0, i).filter((r) => r.k === "setup" && r.pid === pid).length : 0;
    const top = sorted.slice(0, 5);
    const nameMap = order.map((q2, k) => [names[q2], k]); // the names in the why text follow the seats (you are seat 0)
    lines.push(JSON.stringify({
      src: `${seed}:${i}`, k: typeOf(rec, b.label), dk: rec.k, t: rec.t, sn: setupN, kn: knight ? 1 : 0, roll: st.lastDiceTotal ?? null,
      hx: base.hexes.map((h) => [h.resource, h.number || 0]), pt: base.ports.map((p) => [p.edgeId, p.type]), pc: pcs, rb: st.robberHexId,
      me: { r: me.resources, d: me.devCards, nd: me.newDevCards, dvp: me.devVictoryPoints || 0 },
      vp: order.map((q2) => st.players[q2].victoryPoints - (q2 === pid ? 0 : st.players[q2].devVictoryPoints || 0)), cards: order.map((q2) => sum(st.players[q2].resources)), dev: order.map((q2) => sum(st.players[q2].devCards) + sum(st.players[q2].newDevCards)),
      kp: order.map((q2) => st.players[q2].knightsPlayed || 0), lr: rot(st.longestRoadHolder), la: rot(st.largestArmyHolder),
      c: top.map((c) => ({ l: c.label, f: c.focus || null, w: r1(c.win), se: Math.round((c.se || 0) * 1000) / 10 })), bot: top.findIndex((c) => c.k === 0),
      gap: r1(gap), why, names: nameMap,
    }));
    kept++; per[rec.k] = (per[rec.k] || 0) + 1;
    if (kept >= 4) break;
  }
  console.error(`seed ${seed}: ${res.turns} turns, ${full} checked, ${kept} kept, ${lines.length} total, ${Math.round((Date.now() - t0) / 1000)} s`);
  fs.writeFileSync(out, lines.join("\n") + "\n");
  if (geo) fs.writeFileSync(out.replace(/\.jsonl$/, "") + ".geo.json", JSON.stringify(geo));
}
process.exit(0);
