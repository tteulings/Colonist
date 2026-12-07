// v2.0.40 W2: the review's store on THE win-chance estimator W (src/review/step-mc.js wValue / wBest / applyBest, src/review/ledger.js wEvents /
// wbEvents / ledgerMode / makeLedger in W mode, src/review-luck.js luckRecord, the worker's "luck" message for kinds "w" and "wb"). Node, headless.
//   node tests/w2-store2040.mjs            (exit 1 on any failure)
// Small fixed numbers of futures (ev.F) keep it quick; the entries carry the real W_ID (F fixed is the refinement's own path). Variants: calib199
// (classic 4 seats, real records and reviews), tests/fixtures/board2010 sea (Seafarers), shape (Random shape), six (5-6 player island), and fresh
// games from newGame for classic 3/5/6 seats, maps Lake / Isthmus, Seafarers 3 and Random Seafarers 3/4 (a set-up decision and a main-phase
// decision each, as records).
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
process.removeAllListeners("warning");
const { bootCore } = await import(U("src/sim/node.js"));
const S = await import(U("src/sim/index.js"));
const { unpackRecs } = await import(U("src/review/pack.js"));
const SM = await import(U("src/review/step-mc.js"));
const L = await import(U("src/review/ledger.js"));
const { REVIEW_BUDGET } = await import(U("src/sim/index.js"));
const { W_ID, wAt, wHere, wPack, wUnpack, wStats, wCount, wParse, loadForW, newGame, loadPosition, setPolicy, mulberry32, candidatesFor, withoutAgents, referenceStrategy } = S;

let fails = 0;
const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x !== "" ? "  (" + x + ")" : ""}`); if (!ok) fails++; };
const g = bootCore();
const calib = (f) => { const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "tests/evals/calib199", f)))); return { E, recs: unpackRecs(E.rv.recs), base: E.rv.base, winner: E.calib?.winner }; };
const fixture = (f) => { const E = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/board2010", f + ".json"))); return { E, recs: unpackRecs(E.rv.recs), base: E.rv.base, winner: E.meta?.winner }; };
const C1 = calib("s1-beginner+simple+intermediate-learner-p10.json.gz"), SEA = fixture("sea"), SHAPE = fixture("shape"), SIX = fixture("six");
const recOf = (r) => ({ st: r.st, trk: r.trk, ts: r.ts, pid: r.pid });
/** an entry is well formed: current id, F futures, v = the mean of its futures' rows, se = their SE, v sums to 1 (v2.0.41: a future is its
 *  winner digit and, with W's control variate, one character per seat but the last: wCount counts the futures, head(o, k) is the first k) */
const head = (o, k) => { let i = 0, c = 0; for (; i < o.length; i++) if (o[i] >= "0" && o[i] <= "9" && c++ === k) break; return o.slice(0, i); };
const rowsOk = (W) => W.every((w) => Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
const wellFormed = (x, n) => {
  if (!x || x.id !== W_ID || typeof x.o !== "string" || wCount(x.o) !== x.F || !wParse(x.o, n).y.every((c) => c >= 0 && c < n) || x.v.length !== n) return false;
  if (!x.F) return x.v.reduce((a, b) => a + b, 0) === 1;
  const s = wStats(wUnpack(x.o, n), n);
  return s.v.every((m, q) => Math.abs(m - x.v[q]) < 2e-6) && s.se.every((m, q) => Math.abs(m - x.se[q]) < 2e-4) && Math.abs(x.v.reduce((a, b) => a + b, 0) - 1) < 1e-5;
};

// (1) the events: one "w" per distinct position, keys w:<i>; "wb" only for decisions whose best move differs from the played one, any seat
{
  const ev = L.wEvents(C1.recs), al = L.aliasOf(C1.recs), heads = al.filter((c, i) => c === i).length;
  const wb = L.wbEvents(C1.recs, C1.E.rv.reviews), all = Object.values(C1.E.rv.reviews).flatMap((r) => r.results || []);
  const want = all.filter((x) => x.best && x.best.label !== x.label && C1.recs[x.i]).length, seats = new Set(wb.map((e) => e.rec.pid));
  check(ev.length === heads && ev.every((e) => e.kind === "w" && al[e.i] === e.i), "(1) wEvents: one W per distinct recorded position", `${ev.length} of ${C1.recs.length} records`);
  check(wb.length === want && wb.every((e) => e.kind === "wb" && e.label && e.rec.k) && seats.size >= 2, "    wbEvents: every reviewed decision with a better move, any seat", `${wb.length} decisions, seats ${[...seats]}`);
}

// (2) W at a position: the entry is the shipped W (wAt with the same options), well formed, deterministic; adaptive (no F) = wAt's default
{
  // (v2.0.40 view: the store's w: is seen by the line's reader, ev.me; wAt's decider defaults to the record's seat, so both name the reader, seat 0)
  const r = C1.recs[60], x = SM.wValue(g, C1.base, { kind: "w", me: 0, rec: recOf(r), F: 8 }), y = wAt(g, C1.base, r, { F: 8, me: 0 }), x2 = SM.wValue(g, C1.base, { kind: "w", me: 0, rec: recOf(r), F: 8 });
  check(wellFormed(x, 4) && x.o === wPack(y) && x2.o === x.o && x.kind === "w" && x.me === 0, "(2) wValue = wAt (same futures, same view), well formed, deterministic", `o ${x.o}, v ${x.v}`);
  const a = SM.wValue(g, C1.base, { kind: "w", me: 0, rec: recOf(C1.recs[200]) }), b = wAt(g, C1.base, C1.recs[200], { me: 0 });
  check(wellFormed(a, 4) && a.o === wPack(b) && a.F === b.F && a.F >= S.W_MC.min, "    adaptive (no F): the shipped W (W_MC)", `F ${a.F}`);
  const fin = SM.wValue(g, C1.base, { kind: "w", rec: { ...recOf(C1.recs[0]), st: JSON.stringify(C1.E.state) } });
  check(fin.F === 0 && fin.o === "" && fin.v[C1.winner] === 1, "    a finished position: no futures, the one-hot result");
}

// (3) the refinement extends a stored W: F futures with o0 (the first j0 already stored) = F futures from scratch
{
  const r = C1.recs[90], full = SM.wValue(g, C1.base, { kind: "w", rec: recOf(r), F: 16 }), first = SM.wValue(g, C1.base, { kind: "w", rec: recOf(r), F: 8 });
  const ext = SM.wValue(g, C1.base, { kind: "w", rec: recOf(r), F: 16, o0: first.o });
  check(first.o === head(full.o, 8) && ext.o === full.o && ext.F === 16 && wellFormed(ext, 4) && ext.v.every((v, q) => v === full.v[q]), "(3) refinement: W extended from 8 to 16 futures = 16 from scratch", `${first.o} + ${ext.o.slice(first.o.length)}`);
}

// (4) the pass credit: W of "end the turn instead"
{
  const i = C1.recs.findIndex((r, k) => k > 40 && r.k === "build"), x = SM.wValue(g, C1.base, { kind: "w", rec: recOf(C1.recs[i]), F: 8, pass: true });
  loadForW(g, C1.base, C1.recs[i]); withoutAgents(g, () => g.endTurn()); const y = wHere(g, { F: 8 });
  check(wellFormed(x, 4) && x.o === wPack(y), "(4) wValue pass: W after End turn at the position", `rec ${i}, ${x.o}`);
}

// (5) W after the best move: the review's label found among candidatesFor's moves, applied once, then W; every kind of the calib game
{
  const wb = L.wbEvents(C1.recs, C1.E.rv.reviews), cnt = {};
  for (const ev of wb) { const k = SM.applyBest(g, C1.base, ev) || "ok"; cnt[k] = (cnt[k] || 0) + 1; }
  check((cnt.ok || 0) >= 0.9 * wb.length, "(5) applyBest: the review's best label is among candidatesFor's moves and plays (>= 90%)", JSON.stringify(cnt));
  const kinds = {};
  for (const ev of wb) { if (kinds[ev.rec.k]) continue; const x = SM.wBest(g, C1.base, { ...ev, F: 6 }); if (x.skip) continue; kinds[ev.rec.k] = x; }
  // the entry = applyBest then wHere (same futures), well formed, carries the label; deterministic
  const ev0 = wb.find((e) => !SM.applyBest(g, C1.base, e)), x = SM.posValue(g, C1.base, { ...ev0, F: 6 }), x2 = SM.wBest(g, C1.base, { ...ev0, F: 6 });
  SM.applyBest(g, C1.base, ev0); const y = wHere(g, { F: 6 });
  check(x.kind === "wb" && x.label === ev0.label && wellFormed(x, 4) && x.o === wPack(y) && x2.o === x.o, "    wBest (through posValue's dispatch) = W after applyBest, label kept, deterministic", `rec ${ev0.i} ${ev0.rec.k} "${ev0.label}" ${x.o}`);
  check(Object.keys(kinds).length >= 3 && Object.values(kinds).every((e) => wellFormed(e, 4)), "    wBest per decision kind", Object.keys(kinds).join(" "));
  const bad = SM.wBest(g, C1.base, { ...ev0, label: "Settlement on the Moon" });
  check(bad.skip === "label" && bad.id === W_ID && !bad.o, "    an unknown label: { skip: \"label\" } (kept, not tried again)");
}

// (6) the store: luckRecord, ldHave (another W id or another best label is not valid), the run id of the luck is unchanged
{
  const LK = await import(U("src/review-luck.js"));
  const ev = { kind: "w", s: 0, i: 5, rec: recOf(C1.recs[5]) }, x = SM.wValue(g, C1.base, { ...ev, F: 4 }), r = LK.luckRecord(ev, x);
  const evb = L.wbEvents(C1.recs, C1.E.rv.reviews)[0], xb = SM.wBest(g, C1.base, { ...evb, F: 4 }), rb = LK.luckRecord(evb, xb);
  check(LK.luckKey(ev) === "w:5" && LK.luckKey(evb) === `wb:${evb.i}` && r.k === "w" && r.id === W_ID && r.o === x.o && r.F === 4 && !("ms" in r), "(6) luckRecord: w:<i> { k, id, F, v, se, o }", JSON.stringify(r));
  check(rb.k === "wb" && rb.label === evb.label && (rb.o === xb.o || rb.skip), "    luckRecord: wb:<i> { k, id, label, F, v, se, o }");
  const res = { "w:5": r, [`wb:${evb.i}`]: rb };
  check(L.ldHave(res, ev, "w:5") && !L.ldHave({ "w:5": { ...r, id: "w0-old" } }, ev, "w:5") && L.ldHave(res, evb, `wb:${evb.i}`) && !L.ldHave(res, { ...evb, label: "End turn?" }, `wb:${evb.i}`), "    ldHave: another W id or another best label is computed again");
  check(LK.LUCK_ID === "v2c-f25-75e0.015d7s131", "    the luck run's id is unchanged (v2.0.39's)", LK.LUCK_ID);
  const fail = LK.luckRecord(ev, undefined);
  check(fail.k === "w" && fail.id === W_ID && fail.skip === "error", "    a failed W keeps the id (not retried with the same W)");
}

// (7) the ledger in W mode: a full store of the calib game (4 futures a position), mode, telescoping, the final result, led.best, the legacy store
const fullStore = (G, F) => {
  const res = {}, n = G.E.state.players.length;
  for (const ev of L.wEvents(G.recs)) res[`w:${ev.i}`] = (({ kind, ms, capped, ...e }) => ({ k: "w", ...e }))(SM.wValue(g, G.base, { ...ev, F }));
  return { res, n };
};
{
  const t0 = process.cpuUsage(), { res, n } = fullStore(C1, 4), cpu = process.cpuUsage(t0);
  const wb = L.wbEvents(C1.recs, C1.E.rv.reviews).slice(0, 6); for (const ev of wb) { const x = SM.wBest(g, C1.base, { ...ev, F: 4 }); if (!x.skip) res[`wb:${ev.i}`] = { k: "wb", id: x.id, label: x.label, F: x.F, v: x.v, se: x.se, o: x.o }; }
  const led = L.makeLedger({ recs: C1.recs, n, winner: C1.winner, res });
  check(L.ledgerMode(C1.recs, res) === "w" && led.mode === "w" && led.K.pos === "w:" && led.complete() && led.valued() === L.wEvents(C1.recs).length, "(7) makeLedger reads W: mode w, complete", `${led.valued()} positions, ${((cpu.user + cpu.system) / 1e6).toFixed(1)} s CPU at 4 futures`);
  let tele = 0, sum = Array(n).fill(0); for (let i = 0; i < led.N; i++) { const s = led.step(i); if (!s) { tele++; continue; } s.d.forEach((x, q) => { sum[q] += x; }); }
  const v0 = led.v(0), vN = led.v(led.N);
  check(!tele && sum.every((x, q) => Math.abs(x - (vN[q] - v0[q])) < 1e-9) && vN[C1.winner] === 1 && led.vRaw(0).every((x, q) => x === res["w:0"].v[q]) && Math.abs(v0.reduce((a, b) => a + b, 0) - 1) < 1e-9, "    steps telescope from W at record 0 to the result (v2.0.41: the smoothed line; led.vRaw = W as stored)");
  const s = led.step(60), Wa = led.W(60), Wb = led.W(61);
  check(Wa.length === 4 && rowsOk(Wa) && s.F === 4, "    the futures unpack to rows (each sums to 1), steps paired over them", `step 60 d ${s.d.map((x) => x.toFixed(2))} se ${s.se.map((x) => x.toFixed(2))}`);
  const b0 = wb.find((e) => res[`wb:${e.i}`]), B = led.best(b0.i);
  check(B && B.label === b0.label && B.W.length === B.F && rowsOk(B.W) && led.best(b0.i, b0.label) && !led.best(b0.i, "another") && !led.best(1e9), "    led.best(i): the wb: entry (label, F, v, se, W rows)", `wb:${b0.i} "${B.label}" v ${B.v}`);
  // another W's entries are not read; the old store keeps its ledger; a half-done W does not replace a complete old ledger
  const other = Object.fromEntries(Object.entries(res).map(([k, e]) => [k, { ...e, id: "w0-other" }]));
  check(!L.makeLedger({ recs: C1.recs, n, winner: C1.winner, res: other }).complete(), "    entries of another W id are not read");
  const LGF = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/evals/ledger", fs.readdirSync(path.join(ROOT, "tests/evals/ledger"))[0])));
  const old = L.makeLedger({ recs: LGF.recs, n: LGF.n, winner: LGF.winner, res: LGF.res }), half = { ...LGF.res }; L.wEvents(LGF.recs).slice(0, 10).forEach((e) => { half[`w:${e.i}`] = { k: "w", id: W_ID, F: 1, v: [1, 0, 0, 0].slice(0, LGF.n), se: Array(LGF.n).fill(0), o: "0" }; });
  check(old.mode === "pos" && old.complete() && L.ledgerMode(LGF.recs, half) === "pos" && L.ledgerMode(C1.recs, {}) === "w", "    a store with only the old entries keeps its old ledger (also while W is half done); an empty store is W");
}

// (8) refinement and the pass credit in W mode: "wr:" extends "w:" (its first futures are those of "w:"), "wp:" for the credit
{
  const { res, n } = fullStore(C1, 4), led = L.makeLedger({ recs: C1.recs, n, winner: C1.winner, res });
  const keep = { WREF: L.LG.WREF, WPASS: L.LG.WPASS }; L.LG.WREF = [8]; L.LG.WPASS = 8;
  const value = async (c, F, o = {}) => { const cur = L.wOk(o.pass ? res[`wp:${c}`] : led.entry(c)), o0 = F && cur && wCount(cur.o) < F ? cur.o : undefined; return SM.wValue(g, C1.base, { kind: "w", rec: recOf(C1.recs[c]), F: F || 4, o0, pass: !!o.pass }); };
  const store = (k, e) => { res[k] = e; };
  const t = led.rounds().find((r) => r.t >= 3 && (L.roundSteps(led, r.t)?.steps || []).some((s) => Math.max(...s.d.map(Math.abs)) >= L.LG.REFINE_MIN)).t;
  const rr = await L.refineRound(led, t, [0, C1.winner], value, store);
  const wr = Object.entries(res).filter(([k]) => k.startsWith("wr:"));
  check(rr.positions > 0 && wr.length === rr.positions && wr.every(([k, e]) => e.F === 8 && head(e.o, 4) === res[`w:${k.slice(3)}`].o && L.wOk(e)) && !Object.keys(res).some((k) => /^(ref|pos|pas):/.test(k)), "(8) refineRound in W mode: wr:<i> at LG.WREF futures, extending w:<i>", `round ${t}: ${rr.positions} positions`);
  check(led.F(+wr[0][0].slice(3)) === 8, "    the ledger reads the refined W");
  const ctx = { recs: C1.recs, steps: C1.E.state.stats?.steps || [], ev: C1.E.state.stats?.ev || [], hexes: [] };
  const turns = L.actionTurns(led, t, ctx); const cr = await L.creditRound(led, t, [0, C1.winner], ctx, value, store);
  const wp = Object.keys(res).filter((k) => k.startsWith("wp:"));
  check(!turns.length || (wp.length >= 1 && wp.every((k) => L.wOk(res[k])) && cr.every((c) => c.F >= 4)), "    creditRound in W mode: wp:<i>, the credit paired over W's futures", `${turns.length} player-turns, ${wp.length} wp entries, ${cr.length} credits`);
  Object.assign(L.LG, keep);
}

// (9) the worker: { type: "luck", ev: { kind: "w" | "wb" } } gives the same entries as the direct calls (in a child process: the worker boots its own game)
{
  const r = C1.recs[120], ev = L.wbEvents(C1.recs, C1.E.rv.reviews).find((e) => !SM.applyBest(g, C1.base, e));
  const direct = [SM.wValue(g, C1.base, { kind: "w", rec: recOf(r), F: 6 }), SM.wBest(g, C1.base, { ...ev, F: 6 })].map((x) => x.o);
  const code = `globalThis.self = globalThis; const msgs = []; self.postMessage = (m) => msgs.push(m); await import(${JSON.stringify(U("src/master/worker.js"))});
    const send = (m) => { msgs.length = 0; self.onmessage({ data: m }); return msgs[0]; }; const a = JSON.parse(process.argv[1]);
    const x = send({ type: "luck", id: 1, base: a.base, ev: { kind: "w", s: 0, rec: a.rec, F: 6 } }), y = send({ type: "luck", id: 2, base: a.base, ev: { kind: "wb", s: 0, rec: a.ev.rec, label: a.ev.label, F: 6 } });
    const z = send({ type: "luck", id: 3, base: a.base, ev: { kind: "pos", s: 0, rec: a.rec, F: 5 } });
    console.log(JSON.stringify([x.result.o, y.result.o, x.result.id, y.result.label, !!z.result.w])); process.exit(0);`; // (the worker's game keeps timers: exit)
  const out = spawnSync(process.execPath, ["--input-type=module", "-e", code, JSON.stringify({ base: C1.base, rec: recOf(r), ev: { rec: ev.rec, label: ev.label } })], { encoding: "utf8", maxBuffer: 1 << 24 });
  let got = null; try { got = JSON.parse(out.stdout.trim().split("\n").pop()); } catch (_) { got = null; }
  check(got && got[0] === direct[0] && got[1] === direct[1] && got[2] === W_ID && got[3] === ev.label && got[4], "(9) worker luck message, kinds w / wb (and pos as before) = the direct calls", got ? JSON.stringify(got) : (out.stderr || "").split("\n").slice(-4).join(" | "));
}

// (10) every variant and seat count. Real records: Seafarers, Random shape, the 5-6 player island (w, wb of a decision of each kind found).
//      Fresh from newGame: classic 3/5/6 seats, maps Lake / Isthmus, Seafarers 3, Random Seafarers 3/4: a set-up decision (the bot's pick played,
//      the best = the review's second candidate) and a main-phase decision (End turn played, the best = another candidate), as records.
{
  for (const [name, G] of [["Seafarers (board2010 sea)", SEA], ["Random shape (board2010 shape)", SHAPE], ["5-6 player island (board2010 six)", SIX]]) {
    const n = JSON.parse(G.recs[0].st).players.length, i = Math.floor(G.recs.length / 2), x = SM.wValue(g, G.base, { kind: "w", rec: recOf(G.recs[i]), F: 4 });
    const wb = L.wbEvents(G.recs, G.E.rv.reviews), by = {}, cnt = {};
    for (const ev of wb) { const k = SM.applyBest(g, G.base, ev) || "ok"; cnt[k] = (cnt[k] || 0) + 1; if (k === "ok" && !by[ev.rec.k]) by[ev.rec.k] = SM.wBest(g, G.base, { ...ev, F: 4 }); }
    check(wellFormed(x, n) && (cnt.ok || 0) >= 0.85 * wb.length && Object.values(by).every((e) => wellFormed(e, n)) && Object.keys(by).length >= 2,
      `(10) ${name}: ${n} seats, w: and wb: entries (labels found, every kind)`, `${JSON.stringify(cnt)}, kinds ${Object.keys(by).join(" ")}`);
  }
  const variants = [["classic 3 seats", { seats: 3 }], ["classic 5 seats", { seats: 5 }], ["classic 6 seats", { seats: 6 }], ["map Lake 4 seats", { seats: 4, board: "lake" }],
    ["map Isthmus 3 seats", { seats: 3, board: "isthmus" }], ["Random shape 4 seats", { seats: 4, board: "shape" }], ["Seafarers 3 seats", { seats: 3, board: "seafarers" }],
    ["Random Seafarers 3 seats", { seats: 3, board: "randsea" }], ["Random Seafarers 4 seats", { seats: 4, board: "randsea" }]];
  for (const [name, spec] of variants) {
    try {
      const keepR = Math.random; let st0; try { const e = newGame(g, { ...spec, seed: 23 }); st0 = g.serializeState(); e.release(); } finally { Math.random = keepR; }
      loadPosition(g, { state: st0, seat: 0 }); setPolicy(g, null); const n = g.players.length, seat = g.setupQueue?.[g.setupStep || 0] ?? g.currentPlayerIndex;
      // a set-up record: the position before the seat's first pick, the pick its bot makes (played), the review's next candidate (best)
      const pick = g.players[seat] && g.getBestInitialSettlementNode(g.players[seat]);
      const recS = { st: JSON.stringify(st0), pid: seat, ts: 0, k: "setup", a: { n: pick } };
      loadForW(g, {}, recS); const pS = g.players[seat]; pS.strategy = referenceStrategy();
      const CS = candidatesFor(g, pS, "setup", { node: pick, label: `Settlement on ${g._spotLabel(pick)}`, apply: () => true }, REVIEW_BUDGET);
      const evS = { kind: "wb", i: 0, label: CS.named[1].label, rec: recS };
      // a main-phase record: the set-up finished and 3 rounds played, then the seat to move in its main phase (End turn played)
      loadPosition(g, { state: st0, seat: 0 }); setPolicy(g, null);
      S.rollFuture(g, { rng: mulberry32(31), dice: mulberry32(32), turns: 3 * n, start: (gg, r) => S.finishSetup(gg, r), determinize: false });
      const cur = g.currentPlayerIndex; loadPosition(g, { state: g.serializeState(), seat: cur, lab: true, kind: "main" }); const stM = g.serializeState();
      const recM = { st: JSON.stringify(stM), pid: cur, ts: 0, k: "end", a: {} };
      loadForW(g, {}, recM); const pM = g.players[cur]; pM.strategy = referenceStrategy();
      const CM = candidatesFor(g, pM, "main", { label: "End turn", apply(gg) { gg.endTurn(); return "ended"; } });
      const evM = CM && CM.named.length > 1 ? { kind: "wb", i: 1, label: CM.named[1].label, rec: recM } : null;
      const xs = [SM.wValue(g, {}, { kind: "w", rec: recS, F: 4 }), SM.wBest(g, {}, { ...evS, F: 4 }), SM.wValue(g, {}, { kind: "w", rec: recM, F: 4 }), evM ? SM.wBest(g, {}, { ...evM, F: 4 }) : null];
      const ok = xs.every((x, k) => (k === 3 && !evM) || wellFormed(x, n)) && xs[1].label === evS.label && n === spec.seats;
      check(ok, `(10) ${name}: ${n} seats, W at a set-up / main-phase position and after the best set-up pick / main move`,
        `best "${evS.label}"${evM ? `, "${evM.label}"` : ", main: one candidate"}, ${xs.map((x) => x && (x.o || x.skip)).join(" ")}`);
    } catch (e) { check(false, `(10) ${name}: threw`, String(e && e.stack || e).split("\n").slice(0, 4).join(" | ")); }
  }
}

console.log(fails ? `W2-STORE2040 FAIL (${fails})` : "W2-STORE2040 ALL PASS");
process.exit(fails ? 1 : 0);
