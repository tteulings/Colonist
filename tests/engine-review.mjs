// The review by the new engine on a kept game (a file from "Save this game"): every own choice becomes a question, none fails, the message holds no hidden
// card, and the played move has as many futures as the best. node tests/engine-review.mjs GAME.json [SEAT=the person] [SECS=100] [OUT.json]
import fs from "node:fs";
import { bootCore } from "../src/sim/node.js";
import { unpackRecs } from "../src/review/pack.js";
import { makeSeatEngine } from "../src/engine/core.js";
import { messageOf, labelOf, BIG } from "../src/engine/review.js";
const [file, seat0, secs = "100", out] = process.argv.slice(2), X = JSON.parse(fs.readFileSync(file)), t0 = Date.now();
let recs = X.rv.recs; if (recs.some((r) => typeof r.st !== "string")) recs = unpackRecs(recs) || recs;
const seat = seat0 ? +seat0 : JSON.parse(recs[0].st).players.findIndex((p) => p.isHuman), g = bootCore(), choose = makeSeatEngine(bootCore({ fresh: true }));
const rows = [], bad = [], none = {}, kinds = {}, labels = {}, hidden = { tried: 0 }; let i = -1;
for (const rec of recs) {
  i++; if (rec.pid !== seat) continue; if ((Date.now() - t0) / 1000 > +secs) { console.log("stopped by the clock"); break; }
  try {
    const m = messageOf(g, X.rv.base, rec, `r${i}`); if (m.none) { const k = `${rec.k}: ${m.none}`; none[k] = (none[k] || 0) + 1; continue; }
    { // two opponents swap a card nobody saw: the question must stay exactly the same
      const st = JSON.parse(rec.st), O = st.players.map((p, q) => q).filter((q) => q !== seat), R = ["wood", "brick", "sheep", "wheat", "ore"];
      const pick = O.flatMap((x) => O.filter((y) => y > x).flatMap((y) => R.flatMap((u) => R.filter((v) => v !== u && st.players[x].resources[u] > 0 && st.players[y].resources[v] > 0).map((v) => [x, y, u, v]))))[0];
      if (pick) { const [x, y, u, v] = pick, A = st.players[x].resources, B = st.players[y].resources; A[u]--; A[v]++; B[v]--; B[u]++; const m2 = messageOf(g, X.rv.base, { ...rec, st: JSON.stringify(st) }, `r${i}`); hidden.tried++; if (JSON.stringify(m2) !== JSON.stringify(m)) bad.push(`${i} ${rec.k}: the question depends on a hidden card`); }
    }
    const r = choose(JSON.parse(JSON.stringify(m))), w = r.review, l = labelOf(w), K = (kinds[m.kind] ||= { n: 0, ms: 0, max: 0, futures: 0 }); K.n++; K.ms += r.ms; K.max = Math.max(K.max, r.ms); K.futures += r.futures; labels[l] = (labels[l] || 0) + 1;
    if (!w.played) bad.push(`${i} ${rec.k} ${JSON.stringify(m.must)}: the played move is not in the list`);
    else if (!w.same && w.played.gap && w.played.n < (w.options.find((o) => JSON.stringify(o.act) === JSON.stringify(w.best))?.n ?? 0) && !w.played.why) bad.push(`${i} ${rec.k}: fewer futures than the best`);
    rows.push({ i, t: rec.t, k: rec.k, kind: m.kind, played: m.must, best: w.best, label: l, gap: w.played?.gap ?? null, win: w.win?.[seat], n: w.played?.n, futures: r.futures, ms: r.ms });
  } catch (e) { bad.push(`${i} ${rec.k}: ${String(e.stack || e).slice(0, 260)}`); }
}
if (out) fs.writeFileSync(out, JSON.stringify(rows));
for (const K of Object.values(kinds)) { K.ms = Math.round(K.ms / K.n); K.futures = Math.round(K.futures / K.n); }
console.log(JSON.stringify({ choices: rows.length, seconds: Math.round((Date.now() - t0) / 1000), labels, limit: BIG, hiddenSwaps: hidden.tried, none, kinds })); bad.forEach((x) => console.log("  BAD", x));
console.log(bad.length ? `FAIL ${bad.length}` : "PASS"); process.exit(bad.length ? 1 : 0);
