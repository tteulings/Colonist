// v2.0.40 W-eff: the review's W store does not compute what is already known, and stops a paired difference once it is settled.
//   node tests/weff2040.mjs            (exit 1 on any failure)
// (1) the reuse rule: a reviewed decision whose review found no loss (loss === 0) is a reuse event; its stored entry is a reference and the
//     ledger reads W after its best move as the next position's own W (nothing computed); a decision with a loss is computed.
// (2) paired-difference stopping (w.js pairSettled / diffSettled, step-mc wBest with ev.pair): the rule on constructed futures (identical,
//     clearly large, negligible, noisy), and on real positions: the paired W after the best move plays a PREFIX of the same futures as the
//     unpaired one (same seeds, values = the plain W of the futures played), never more futures, and the entry carries pv = WB_ID.
// (3) the progressive order of the run (ledgerOrder): reused first, the viewer's own positions and best moves, the game in play order with
//     the luck events interleaved, the other seats' best moves (marked first, larger loss first); led.ready / led.prefix on a half-valued store.
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
process.removeAllListeners("warning");
const { bootHeadless } = await import(U("src/api/headless.js"));
const S = await import(U("src/sim/index.js"));
const { unpackRecs } = await import(U("src/review/pack.js"));
const SM = await import(U("src/review/step-mc.js"));
const L = await import(U("src/review/ledger.js"));
const { W_ID, WB_ID, W_PAIR, pairSettled, diffSettled, wUnpack, wStats, wPack } = S;

let fails = 0;
const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x !== "" ? "  (" + x + ")" : ""}`); if (!ok) fails++; };
const g = await bootHeadless();
const calib = (f) => { const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "tests/evals/calib199", f)))); return { E, recs: unpackRecs(E.rv.recs), base: E.rv.base, winner: E.calib?.winner }; };
const fixture = (f) => { const E = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/board2010", f + ".json"))); return { E, recs: unpackRecs(E.rv.recs), base: E.rv.base, winner: E.meta?.winner }; };
const C1 = calib("s1-beginner+simple+intermediate-learner-p10.json.gz"), SEA = fixture("sea");
const recOf = (r) => ({ st: r.st, trk: r.trk, ts: r.ts, pid: r.pid });
const results = (E) => Object.values(E.rv.reviews).flatMap((r) => r.results || []);

// (1) the reuse rule
{
  const all = results(C1.E), wb = L.wbEvents(C1.recs, C1.E.rv.reviews, { viewers: [0] });
  const want0 = all.filter((x) => x.best && x.best.label !== x.label && C1.recs[x.i] && x.loss === 0).length, reuse = wb.filter((e) => e.reuse);
  check(reuse.length === want0 && reuse.length > 0 && wb.every((e) => !!e.reuse === (all.find((x) => x.i === e.i).loss === 0)), "(1) wbEvents: reuse exactly where the review found no loss (loss === 0)", `${reuse.length} of ${wb.length} best moves`);
  check(wb.every((e) => (C1.recs[e.i].pid === 0 ? e.pri === 0 : e.pri === (all.find((x) => x.i === e.i).mark !== "good" ? 1 : 2))), "    priorities: 0 the viewer's, 1 marked, 2 routine");
  // a store with W at the positions around one reused decision: led.best reads the next position's W, nothing is computed for it
  const e = reuse.find((x) => x.i + 1 < C1.recs.length), res = {};
  const al = L.aliasOf(C1.recs), nx = al[e.i + 1];
  const w1 = SM.wValue(g, C1.base, { kind: "w", rec: recOf(C1.recs[nx]), F: 8 }); res[`w:${nx}`] = { k: "w", id: w1.id, F: w1.F, v: w1.v, se: w1.se, o: w1.o };
  res[`wb:${e.i}`] = L.wbReuse(e);
  const led = L.makeLedger({ recs: C1.recs, n: 4, winner: C1.winner, res, mode: "w" }), b = led.best(e.i, e.label);
  check(b && b.same && b.o === w1.o && b.v.every((v, q) => v === w1.v[q]) && b.W.length === 8, "    led.best(i) of a reused decision = W of the next position (same futures)", `wb:${e.i} -> w:${nx}`);
  check(L.ldHave(res, e, `wb:${e.i}`) && !L.ldHave(res, { ...e, reuse: false }, `wb:${e.i}`) && !L.ldHave({ [`wb:${e.i}`]: { ...L.wbReuse(e), pv: "old" } }, e, `wb:${e.i}`), "    ldHave: a reuse stays a reuse; another paired rule (pv) is computed again");
  check(led.best(e.i, "another label") === null, "    another best label is not read");
}

// (2) paired-difference stopping
{
  const oh = (q, n = 4) => Array.from({ length: n }, (_, k) => (k === q ? 1 : 0));
  const A = Array.from({ length: 64 }, (_, j) => oh(j % 4));
  check(!pairSettled(A.slice(0, 15), A, 0) && !pairSettled(A.slice(0, 16), A, 0) && pairSettled(A.slice(0, 40), A, 0), "(2) identical futures: not before min, and an SE of 0 is floored at 1 / F (settled as precise at 40)", `min ${W_PAIR.min}`);
  const B = A.map((w, j) => (j % 4 === 0 ? w : oh(0))); // seat 0 wins every future of B: +0.75 for the mover
  check(pairSettled(B.slice(0, 16), A, 0), "    a clearly large gap (+0.75): settled at min");
  const C = A.map((w, j) => (j % 8 === 1 ? oh(0) : j % 8 === 5 ? oh(2) : w)); // a few futures swap winners between seats 0 / 1 / 2: small gap, noisy
  const dC = S.wDiff({ W: A.slice(0, 16), v: [0, 0, 0, 0], se: [0, 0, 0, 0] }, { W: C.slice(0, 16), v: [0, 0, 0, 0], se: [0, 0, 0, 0] });
  check(!pairSettled(C.slice(0, 16), A, 0) && !diffSettled(dC.d, dC.se, 0), "    a small noisy difference is not settled", `d ${dC.d.map((x) => x.toFixed(2))} se ${dC.se.map((x) => x.toFixed(2))}`);
  check(diffSettled([0.001, 0, 0, 0], [0.004, 0.004, 0.004, 0.004], 0, 1000, { ...W_PAIR, seD: 0 }) && !diffSettled([0.03, 0, 0, 0], [0.006, 0.006, 0.006, 0.006], 0, 1000, { ...W_PAIR, seD: 0, rel: 0.1 }), "    negligible: |d| + z se <= eps; large needs se <= rel |d|");
  check(!diffSettled([0, 0.5, 0, -0.5], [0, 0.1, 0, 0.1], 0, 16), "    a seat that never won in 16 futures is not settled as negligible (SE floor 1 / F)");
  // real positions (classic and Seafarers): the paired wb is a prefix of the unpaired futures, no more of them, values = their plain W
  for (const [name, G] of [["classic", C1], ["Seafarers", SEA]]) {
    const wb = L.wbEvents(G.recs, G.E.rv.reviews, { viewers: [0] }).filter((e) => !e.reuse && e.i + 1 < G.recs.length);
    let ok = 0, fewer = 0, tot = 0, Fs = [];
    for (const e of wb.filter((_, k) => k % Math.ceil(wb.length / 3) === 0).slice(0, 3)) {
      const n = G.recs[0] ? JSON.parse(G.recs[0].st).players.length : 4;
      const nx = S.wAt(g, G.base, G.recs[e.i + 1]), pair = wPack(nx);
      const plain = SM.wBest(g, G.base, { ...e }), paired = SM.wBest(g, G.base, { ...e, pair });
      tot++; Fs.push(`${plain.F}/${paired.F}`);
      const s = wStats(wUnpack(paired.o, n), n);
      if (paired.pv === WB_ID && paired.id === W_ID && paired.F <= Math.max(plain.F, W_PAIR.min) && plain.o.startsWith(paired.o.slice(0, Math.min(plain.F, paired.F))) && s.v.every((v, q) => Math.abs(v - paired.v[q]) < 2e-6)) ok++;
      if (paired.F < plain.F) fewer++;
      const fx = SM.wBest(g, G.base, { ...e, F: 64 }); if (!fx.o.startsWith(paired.o)) ok -= 100; // the same seeds as a fixed run
    }
    check(ok === tot && tot > 0, `    ${name}: paired wb = a prefix of the same futures, never more, plain W of them, pv = WB_ID`, `F plain/paired ${Fs.join(" ")}, fewer ${fewer}`);
  }
  // the paired wp (progress credit): a "w" entry with pv, its futures a prefix of the unpaired one
  { const r = C1.recs[120], to = S.wAt(g, C1.base, C1.recs[121]);
    const a = SM.wValue(g, C1.base, { kind: "w", rec: recOf(r), pass: true }), b = SM.wValue(g, C1.base, { kind: "w", rec: recOf(r), pass: true, pair: wPack(to), q: r.pid });
    check(b.pv === WB_ID && b.F <= Math.max(a.F, W_PAIR.min) && (a.o.startsWith(b.o) || b.o.startsWith(a.o)), "    paired wp: a prefix of the same futures, never more", `F ${a.F}/${b.F}`); }
}

// (3) the progressive order, and the half-valued ledger
{
  const recs = C1.recs, wb = L.wbEvents(recs, C1.E.rv.reviews, { viewers: [0] }), w = L.wEvents(recs), luck = [{ kind: "dice", s: 3, e: recs[40].e }, { kind: "dice", s: 9, e: recs[100].e }];
  const ord = L.ledgerOrder([...luck, ...w, ...wb], recs, [0]), pos = (f) => ord.findIndex(f);
  const firstPlain = pos((e) => e.kind === "w" && !(recs[e.i]?.pid === 0 && recs[e.i].k !== "roll" && recs[e.i].k !== "turn") && !(recs[e.i - 1]?.pid === 0 && recs[e.i - 1].k !== "roll" && recs[e.i - 1].k !== "turn"));
  const lastReuse = ord.map((e, k) => (e.kind === "wb" && e.reuse ? k : -1)).reduce((a, b) => Math.max(a, b), -1);
  const ownWb = ord.map((e, k) => (e.kind === "wb" && !e.reuse && e.pri === 0 ? k : -1)).filter((k) => k >= 0), othWb = ord.map((e, k) => (e.kind === "wb" && !e.reuse && e.pri > 0 ? k : -1)).filter((k) => k >= 0);
  check(ord.length === luck.length + w.length + wb.length && lastReuse < ord.findIndex((e) => !(e.kind === "wb" && e.reuse)), "(3) ledgerOrder: every event once, the reused ones first");
  check(ownWb.length > 0 && Math.max(...ownWb) < firstPlain, "    the viewer's positions and best moves before the rest of the game");
  const mid = ord.slice(firstPlain, othWb[0]);
  check(mid.every((e, k) => k === 0 || (e.kind === "w" ? recs[e.i].e : e.e) >= (mid[k - 1].kind === "w" ? recs[mid[k - 1].i].e : mid[k - 1].e)) && mid.filter((e) => e.kind === "dice").length === 2, "    then the game in play order, the luck events interleaved");
  const oth = othWb.map((k) => ord[k]);
  check(Math.min(...othWb) > firstPlain && oth.every((e, k) => k === 0 || e.pri > oth[k - 1].pri || (e.pri === oth[k - 1].pri && (e.loss || 0) <= (oth[k - 1].loss || 0))), "    the other seats' best moves last: marked first, larger loss first", `${oth.length}`);
  // a half-valued store: led.ready / led.prefix
  const res = {}; const al = L.aliasOf(recs); let k = 0;
  for (const e of w) { if (k++ >= 30) break; res[`w:${e.i}`] = { k: "w", id: W_ID, F: 2, v: [0.25, 0.25, 0.25, 0.25], se: [0, 0, 0, 0], o: "01" }; }
  const led = L.makeLedger({ recs, n: 4, winner: C1.winner, res, mode: "w" }), p = led.prefix();
  check(!led.complete() && p === w[30].i && led.ready(p - 1) && !led.ready(p) && led.ready(recs.length), "    led.prefix: the line is exact up to the first position without its own W", `prefix ${p} of ${recs.length}`);
}

// (4) the information model (view): one determinize; "decider" keeps the judged seat's cards true, "public" samples every seat, "omni" none;
//     w: entries carry the reader, wd: / wb: the decider, and the pair partner of a wb: is always of the decider's view
{
  const CS = await import(U("src/sim/core/state.js")), MD = await import(U("src/sim/mc/determinize.js"));
  check(CS.determinize === MD.determinize && S.determinize === S.determinizeLegacy, "(4) one determinize: core/state.js and mc/determinize.js are the same function (the search's and W's)");
  check(W_ID === S.wId("decider") && W_ID.endsWith("vdecider") && S.wId("public") !== W_ID && S.W_MC.view === "decider", "    the view is part of the id; the review's W is \"decider\"", W_ID);
  // a mid-game position with hidden cards in several hands
  const i = C1.recs.findIndex((r, k) => k > 60 && r.trk && JSON.parse(r.st).players.filter((p) => Object.values(p.resources).reduce((a, b) => a + b, 0) >= 2).length >= 3);
  S.loadForW(g, C1.base, C1.recs[i]); const world = S.capture(g), hands = () => g.players.map((p) => JSON.stringify(p.resources) + JSON.stringify(p.devCards));
  const truth = hands(), me = C1.recs[i].pid, K = 24, cnt = { decider: [0, 0], public: [0, 0], omni: [0, 0] };
  for (const view of Object.keys(cnt)) for (let j = 0; j < K; j++) { S.reinstate(g, world); S.sampleView(g, view, me, S.mulberry32(500 + j)); const h = hands(); if (h[me] === truth[me]) cnt[view][0]++; if (h.some((x, q) => q !== me && x !== truth[q])) cnt[view][1]++; }
  S.reinstate(g, world);
  check(cnt.decider[0] === K && cnt.decider[1] > 0 && cnt.public[0] < K && cnt.omni[0] === K && cnt.omni[1] === 0, "    sampleView: decider keeps its own cards and samples the others; public samples it too; omni samples none", JSON.stringify(cnt));
  const a = S.wAt(g, C1.base, C1.recs[i], { F: 8 }), b = S.wAt(g, C1.base, C1.recs[i], { F: 8, me }), c = S.wAt(g, C1.base, C1.recs[i], { F: 8, view: "public" });
  check(a.me === me && wPack(a) === wPack(b) && a.id === W_ID && c.id === S.wId("public"), "    wAt: the decider defaults to the record's seat; the entry names its id and view");
  // the store: w: of reader 0, wd: of another seat's decision, wb: paired with the partner of the decider's view
  const wb = L.wbEvents(C1.recs, C1.E.rv.reviews, { viewers: [0] }), wd = L.wdEvents(C1.recs, wb, 0);
  check(wd.length === wb.filter((e) => !e.reuse && e.rec.pid !== 0 && e.i + 1 < C1.recs.length).length && wd.every((e) => e.kind === "wd" && e.me === wb.find((x) => x.i === e.i).rec.pid && e.rec.st === C1.recs[e.i + 1].st), "    wdEvents: W after the played move in the decider's view, only for the other seats' computed best moves", `${wd.length}`);
  const own = wb.find((e) => !e.reuse && e.rec.pid === 0), oth = wb.find((e) => !e.reuse && e.rec.pid !== 0), al = L.aliasOf(C1.recs), res = {};
  const wOwn = SM.wValue(g, C1.base, { kind: "w", me: 0, rec: recOf(C1.recs[al[own.i + 1]]), F: 8 }); res[`w:${al[own.i + 1]}`] = { ...wOwn, k: "w" };
  const wOth = SM.wValue(g, C1.base, { kind: "w", me: 0, rec: recOf(C1.recs[al[oth.i + 1]]), F: 8 }); res[`w:${al[oth.i + 1]}`] = { ...wOth, k: "w" };
  check(L.wbPair(C1.recs, res, own, 0) === wOwn.o && L.wbPair(C1.recs, res, oth, 0) === null, "    wbPair: the reader's own decision pairs with the line's W; another seat's not with the reader's view");
  const d = SM.posValue(g, C1.base, wd.find((e) => e.i === oth.i)); res[`wd:${oth.i}`] = { ...d, k: "wd" };
  check(d.kind === "wd" && d.me === oth.rec.pid && L.wbPair(C1.recs, res, oth, 0) === d.o && L.ldHave(res, wd.find((e) => e.i === oth.i), `wd:${oth.i}`) && !L.ldHave({ [`w:${al[own.i + 1]}`]: { ...wOwn, me: 2 } }, { kind: "w", me: 0 }, `w:${al[own.i + 1]}`), "    wd: is the partner of another seat's wb:; a w: of another reader is computed again", `wd:${oth.i} me ${d.me}`);
  const led = L.makeLedger({ recs: C1.recs, n: 4, winner: C1.winner, res, mode: "w" });
  check(led.played(oth.i, 0)?.o === d.o && led.played(own.i, 0)?.o === wOwn.o, "    led.played(i): the decider's-view W after the played move");
}

console.log(fails ? `WEFF2040 ${fails} FAILED` : "WEFF2040 ALL PASS");
process.exit(fails ? 1 : 0);
