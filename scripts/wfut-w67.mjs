// w67 measurement only: how precise is W (src/sim/mc/w.js) at the review's depths, and how much does the rollout policy matter?
//   node scripts/wfut-w67.mjs probe                 timing per playout on a few decisions
//   node scripts/wfut-w67.mjs run  --out <jsonl>    part 1: per decision, W after the played move (A) and after the review's best move (B)
//                                                   at seed 131 (F up to --F, default 1024: the app's adaptive run, 256 and 1024 are prefixes)
//                                                   and an independent reference (another seed, --R futures, on every --refEvery-th decision)
//   node scripts/wfut-w67.mjs pol  --out <jsonl>    part 2: the same A/B at 256 futures under other rollout policies
//   node scripts/wfut-w67.mjs report --in <jsonl> [--pol <jsonl>]
// Data: the repo's recorded bot games tests/evals/calib199 (their stored reviews give the best move). Nothing in src/ is changed.
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
process.removeAllListeners("warning");
const { bootCore } = await import(U("src/sim/node.js"));
const S = await import(U("src/sim/index.js"));
const { unpackRecs } = await import(U("src/review/pack.js"));
const SM = await import(U("src/review/step-mc.js"));
const REG = await import(U("src/sim/bots/registry.js"));
const { W_MC, W_PAIR, wHere, loadForW, wStats, pairSettled, neymanTarget } = S;
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const MODE = process.argv[2] || "probe";
const g = bootCore();

const GAMES_ALL = ["s128-master+expert+intermediate-solid-p10", "s114-trader+simple+expert-solid-p10", "s103-beginner+simple+intermediate-solid-p10",
  "s105-intermediate+beginner+intermediate-learner-p10", "s100-beginner+beginner+simple-solid-p10", "s127-trader+trader+shark-solid-p10",
  "s134-beginner+simple+simple-learner-p6", "s122-expert+expert+expert-solid-p10"]; // the games with the most reviewed decisions of seat 0 (the person) that have a better move
const GAMES = GAMES_ALL.slice(0, +arg("--games", 8));
const PER = +arg("--per", 8);
const load = (f) => { const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "tests/evals/calib199", f + ".json.gz")))); return { E, recs: unpackRecs(E.rv.recs), base: E.rv.base }; };
const recOf = (r) => ({ st: r.st, trk: r.trk, ts: r.ts, pid: r.pid, k: r.k, a: r.a, t: r.t, s: r.s, e: r.e });

/** decisions: every reviewed decision with a best move other than the played one and a next position; a spread over the game (kinds, phase) */
function decisions(name) {
  const { E, recs, base } = load(name), out = [];
  for (const rv of Object.values(E.rv.reviews)) for (const x of rv.results || []) {
    if (rv.pid !== 0) continue; // the person's seat (seat 0, a simulated human: W's rollout policy for it is the reference player)
    if (!x.best || x.best.label === x.label || x.skip) continue;
    const r = recs[x.i], nx = recs[x.i + 1]; if (!r || !nx || typeof r.st !== "string" || typeof nx.st !== "string") continue;
    out.push({ game: name, i: x.i, pid: r.pid, k: x.k, t: x.t, label: x.label, best: x.best.label, loss: x.loss, lossRaw: x.lossRaw, spread: x.spread, acc: x.acc, mark: x.mark, rec: r, next: nx, base });
  }
  out.sort((a, b) => a.i - b.i);
  if (out.length <= PER) return out;
  // stratified: set-up picks first (up to 2), then evenly over the game
  const setup = out.filter((d) => d.k === "setup").slice(0, 2), rest = out.filter((d) => d.k !== "setup"), m = PER - setup.length, pick = [];
  for (let j = 0; j < m; j++) pick.push(rest[Math.floor((j + 0.5) * rest.length / m)]);
  return [...setup, ...pick];
}
/** put the engine on A (after the played move: the next record's position) or B (after the review's best move), policy pol */
function onA(d) { loadForW(g, d.base, recOf(d.next)); }
function onB(d) { const s = SM.applyBest(g, d.base, { rec: recOf(d.rec), label: d.best }); return s; }
function setPol(pol) {
  if (!pol) return;
  const strat = (id) => ({ ...REG.getBot(id).strategy });
  g.players.forEach((p, q) => {
    if (pol.me && q === pol.meSeat) p.strategy = strat(pol.me);
    if (pol.opp && q !== pol.meSeat) p.strategy = strat(pol.opp);
  });
}
function W(d, which, opts, pol) {
  const s = which === "A" ? (onA(d), null) : onB(d);
  if (s) return { skip: s };
  setPol(pol ? { ...pol, meSeat: d.pid } : null);
  const r = wHere(g, { me: d.pid, ...opts });
  return { F: r.F, W: r.W.map((w) => w.map((x) => Math.round(x * 1e4) / 1e4)), te: r.te, ms: r.ms, capped: r.capped };
}

if (MODE === "probe") {
  const ds = decisions(GAMES[0]).slice(0, 4).concat(decisions(GAMES[6]).slice(3, 5));
  for (const d of ds) {
    for (const pol of [null, { me: "builder" }, { me: "trader" }, { me: "shark" }, { me: "master", opp: null }]) {
      const r = W(d, "A", { F: 16 }, pol);
      console.log(d.game.slice(0, 5), d.i, d.k, "t" + d.t, pol ? JSON.stringify(pol) : "default", "F", r.F, "ms/playout", (r.ms / r.F).toFixed(1), "mean turn ends", (r.te.reduce((a, b) => a + b, 0) / r.F).toFixed(0));
    }
  }
  // the adaptive run is a prefix of the fixed run (same seeds, futures j own their streams)
  const d = ds[1], a = W(d, "A", {}), f = W(d, "A", { F: a.F });
  console.log("prefix check: adaptive F", a.F, "identical rows", JSON.stringify(a.W) === JSON.stringify(f.W));
}

// ── part 1 ──
const mover = (rows, q) => rows.map((w) => w[q]);
/** the app's adaptive stopping replayed on a fixed run's rows (the adaptive run IS a prefix of it: checked by probe). until: extra rule. */
function adaptive(rows, te, o = {}, until = null) {
  const p = { ...W_MC, ...o }, n = rows[0].length; let F = Math.min(p.min, rows.length);
  const se = (k) => Math.max(...wStats(rows.slice(0, k), n).se);
  while (F < Math.min(p.cap, neymanTarget(rows.slice(0, F), te.slice(0, F), p)) && se(F) > p.seMax && !(until && until(rows.slice(0, F)))) F = Math.min(p.cap, F + p.batch);
  return F;
}
const out = (f, o) => fs.appendFileSync(f, JSON.stringify(o) + "\n");
const doneKeys = (f) => new Set(fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => { const o = JSON.parse(l); return o.key; }) : []);
const r4 = (x) => Math.round(x * 1e4) / 1e4;

if (MODE === "run") {
  const OUT = arg("--out"), FMAX = +arg("--F", 1024), R = +arg("--R", 4096), REVERY = +arg("--refEvery", 3), have = doneKeys(OUT);
  let idx = 0;
  for (const name of GAMES) for (const d of decisions(name)) {
    const key = `${d.game}#${d.i}`, withRef = idx++ % REVERY === 0;
    if (have.has(key)) continue;
    const t0 = Date.now();
    const A = W(d, "A", { F: FMAX }), B = W(d, "B", { F: FMAX });
    if (B.skip) { out(OUT, { key, skip: B.skip }); continue; }
    const q = d.pid, n = A.W[0].length;
    // the app: A adaptive (W's own rule), B adaptive with the paired stopping against A's stored futures (W_PAIR, pri 0: the viewer's own decision)
    const FA = adaptive(A.W, A.te), PA = A.W.slice(0, FA);
    const FB = adaptive(B.W, B.te, { min: W_PAIR.min }, (Wb) => pairSettled(Wb, PA, q, W_PAIR));
    const FBu = adaptive(B.W, B.te); // B unpaired (W's own rule)
    const rec = { key, game: d.game, i: d.i, pid: q, n, k: d.k, t: d.t, label: d.label, best: d.best, loss: d.loss, lossRaw: d.lossRaw, spread: d.spread, acc: d.acc, mark: d.mark,
      FA, FB, FBu, a: mover(A.W, q), b: mover(B.W, q), teA: A.te, teB: B.te, msA: Math.round(A.ms), msB: Math.round(B.ms), capA: A.capped, capB: B.capped };
    if (withRef) {
      const RA = W(d, "A", { F: R, seed: 7919 }), RB = W(d, "B", { F: R, seed: 7919 });
      rec.ra = mover(RA.W, q); rec.rb = mover(RB.W, q); rec.msR = Math.round(RA.ms + RB.ms);
    }
    out(OUT, rec);
    console.log(key, d.k, "t" + d.t, "FA", FA, "FB", FB, withRef ? "ref" : "", ((Date.now() - t0) / 1000).toFixed(0) + "s");
  }
}

// ── part 2: rollout policies at 256 futures ──
const POLS = { builder: { me: "builder" }, trader: { me: "trader" }, shark: { me: "shark" }, oppExpert: { opp: "expert" }, allExpertMe: { me: "expert", opp: "expert" } };
if (MODE === "pol") {
  const OUT = arg("--out"), F = +arg("--F", 256), have = doneKeys(OUT), only = arg("--pols") ? arg("--pols").split(",") : Object.keys(POLS);
  for (const name of GAMES) for (const d of decisions(name)) {
    const key = `${d.game}#${d.i}`; if (have.has(key)) continue;
    const t0 = Date.now(), rec = { key, pid: d.pid, k: d.k, t: d.t, pol: {} };
    for (const id of only) {
      const pol = POLS[id], A = W(d, "A", { F }, pol), B = W(d, "B", { F }, pol);
      if (B.skip) { rec.skip = B.skip; break; }
      rec.pol[id] = { a: mover(A.W, d.pid), b: mover(B.W, d.pid), ms: Math.round((A.ms + B.ms) / (2 * F) * 100) / 100 };
    }
    out(OUT, rec); console.log(key, ((Date.now() - t0) / 1000).toFixed(0) + "s");
  }
}
// ── the Master as a rollout policy: the cost of one of its decisions (its search, MASTER_BUDGET) ──
if (MODE === "master") {
  const ds = GAMES.flatMap((nm) => decisions(nm).filter((d) => d.k !== "setup" && d.k !== "robber").slice(0, 2)).slice(0, 8);
  const ms = [];
  for (const d of ds) {
    loadForW(g, d.base, recOf(d.rec)); const p = g.players[d.pid];
    const ag = S.makeMaster({ ...S.MASTER_BUDGET });
    const t0 = performance.now(); const keepR = Math.random; Math.random = S.mulberry32(5);
    try { S.withoutAgents(g, () => ag.decideMain(g, p)); } finally { Math.random = keepR; }
    ms.push(performance.now() - t0); console.log(d.key || d.game + "#" + d.i, d.k, "master decideMain ms", ms.at(-1).toFixed(0));
  }
  console.log("mean ms per Master decision", (ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(0));
}

// ── report ──
if (MODE === "report") {
  const { LIMITS, SETUP_LIMITS, accuracyOf, gameAccuracy } = S;
  const rows = fs.readFileSync(arg("--in"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((r) => !r.skip);
  const pol = arg("--pol") && fs.existsSync(arg("--pol")) ? new Map(fs.readFileSync(arg("--pol"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((r) => !r.skip).map((r) => [r.key, r])) : new Map();
  const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)); };
  const qtl = (a, f) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
  const pp = (x) => (x * 100).toFixed(2);
  const m = (a, F) => mean(a.slice(0, F)), se = (a, F) => sd(a.slice(0, F)) / Math.sqrt(F);
  const dif = (a, b, F) => { const x = b.slice(0, F).map((y, j) => y - a[j]); return { d: mean(x), se: sd(x) / Math.sqrt(F) }; };
  // grades as the person sees them (score.js GRADES: Good = best/good, Weaker, Mistake, Blunder) on the raw gap B - A of the mover, in whole %
  const grade = (k, d) => { const gp = Math.max(0, Math.round(d * 100)), c = (k === "setup" ? SETUP_LIMITS : LIMITS).find(([L]) => gp < L)[1]; return c === "best" || c === "good" ? "good" : c === "could" ? "weak" : c; };
  const LV = { std: (r) => ({ Fa: r.FA, Fb: r.FB }), deep: () => ({ Fa: 256, Fb: 256 }), sdeep: () => ({ Fa: 1024, Fb: 1024 }) };
  const NAME = { std: "Standard (adaptive, cap 64)", deep: "Deep (256)", sdeep: "Super deep (1024)" };
  const R = rows.filter((r) => r.ra), RF = R[0]?.ra.length || 0;
  console.log(`decisions ${rows.length} (${new Set(rows.map((r) => r.game)).size} games), with the ${RF}-future reference (seed 7919, independent futures): ${R.length}`);
  console.log("kinds", JSON.stringify(rows.reduce((o, r) => ((o[r.k] = (o[r.k] || 0) + 1), o), {})), " turns", Math.min(...rows.map((r) => r.t)), "-", Math.max(...rows.map((r) => r.t)));
  // reference's own noise
  const refSe = R.flatMap((r) => [se(r.ra, RF), se(r.rb, RF)]), refDse = R.map((r) => dif(r.ra, r.rb, RF).se);
  console.log(`reference: own se of a position ${pp(mean(refSe))} pp (mean), of the paired difference ${pp(mean(refDse))} pp`);
  console.log("\n(a/b/e) one POSITION's win chance (the mover's seat; A = after the played move, B = after the best move; both counted)");
  console.log("level                         futures(mean)  MAE vs ref  p90 |err|  RMSE  RMSE-corr(true err)  W's own se (mean, p90)  ms/position desktop  phone~3x");
  for (const lv of Object.keys(LV)) {
    const e = [], s = [], ms = [], Fs = [];
    for (const r of R) { const { Fa, Fb } = LV[lv](r); for (const [x, ref, F, te, msAll] of [[r.a, r.ra, Fa, r.teA, r.msA], [r.b, r.rb, lv === "std" ? r.FBu : Fb, r.teB, r.msB]]) { e.push(m(x, F) - m(ref, RF)); } }
    for (const r of rows) { const { Fa, Fb } = LV[lv](r); for (const [x, F, msAll, FM] of [[r.a, Fa, r.msA, r.a.length], [r.b, lv === "std" ? r.FBu : Fb, r.msB, r.b.length]]) { s.push(se(x, F)); ms.push(msAll * F / FM); Fs.push(F); } }
    const rmse = Math.sqrt(mean(e.map((x) => x * x))), corr = Math.sqrt(Math.max(0, rmse ** 2 - mean(refSe.map((x) => x * x))));
    console.log(`${NAME[lv].padEnd(30)}${mean(Fs).toFixed(0).padStart(8)}  ${pp(mean(e.map(Math.abs))).padStart(10)}  ${pp(qtl(e.map(Math.abs), 0.9)).padStart(9)}  ${pp(rmse).padStart(5)}  ${pp(corr).padStart(10)}            ${pp(mean(s))} / ${pp(qtl(s, 0.9))}          ${mean(ms).toFixed(0).padStart(6)}            ${(3 * mean(ms) / 1000).toFixed(1)} s`);
  }
  // se calibration: |err| / se
  console.log("\n(c) the PAIRED comparison best - played of the mover (wDiff, common random numbers): the number that would label the move");
  console.log("level                         futures A/B   MAE vs ref  p90  RMSE-corr  paired se (mean)  grade flips vs ref  sign flips (ref |d|>=1pp)  any sign flip");
  const refD = (r) => dif(r.ra, r.rb, RF).d;
  const corr = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; x.forEach((v, j) => { a += (v - mx) * (y[j] - my); b += (v - mx) ** 2; c += (y[j] - my) ** 2; }); return b && c ? a / Math.sqrt(b * c) : 0; };
  const rhos = rows.map((r) => corr(r.a, r.b)); console.log(`common random numbers: correlation of a future's score after the played vs the best move (1024 futures, mover): mean ${mean(rhos).toFixed(2)}, p10 ${qtl(rhos, 0.1).toFixed(2)}, p90 ${qtl(rhos, 0.9).toFixed(2)} (paired se = sqrt(2(1-rho)) x a position's se)`);
  for (const lv of Object.keys(LV)) {
    const e = [], s = [], Fa = [], Fb = []; let gf = 0, sf = 0, sfN = 0, sfa = 0;
    for (const r of R) {
      const L = LV[lv](r), x = lv === "std" ? { d: m(r.b, L.Fb) - m(r.a, L.Fa), se: Math.sqrt(se(r.a, L.Fa) ** 2 + se(r.b, L.Fb) ** 2) } : null;
      const F = Math.min(L.Fa, L.Fb), D = lv === "std" ? dif(r.a, r.b, F) : dif(r.a, r.b, F); // (the app pairs over the futures they share)
      const d = D.d, rd = refD(r); e.push(d - rd); s.push(D.se); Fa.push(L.Fa); Fb.push(L.Fb);
      if (grade(r.k, d) !== grade(r.k, rd)) gf++;
      if (Math.abs(rd) >= 0.01) { sfN++; if (Math.sign(d) !== Math.sign(rd)) sf++; }
      if (Math.sign(d) !== Math.sign(rd)) sfa++;
    }
    const rmse = Math.sqrt(mean(e.map((x) => x * x))), corr = Math.sqrt(Math.max(0, rmse ** 2 - mean(refDse.map((x) => x * x))));
    console.log(`${NAME[lv].padEnd(30)}${(mean(Fa).toFixed(0) + "/" + mean(Fb).toFixed(0)).padStart(10)}  ${pp(mean(e.map(Math.abs))).padStart(10)}  ${pp(qtl(e.map(Math.abs), 0.9)).padStart(5)}  ${pp(corr).padStart(8)}   ${pp(mean(s)).padStart(8)}           ${gf}/${R.length} (${(100 * gf / R.length).toFixed(0)}%)          ${sf}/${sfN}                     ${sfa}/${R.length}`);
  }
  // grades distribution at the reference, and how often the search's (the review's actual) grade agrees with W's reference grade
  const gref = R.map((r) => grade(r.k, refD(r))); console.log("reference grades:", JSON.stringify(gref.reduce((o, x) => ((o[x] = (o[x] || 0) + 1), o), {})));
  const gs = R.filter((r) => grade(r.k, r.lossRaw) === grade(r.k, refD(r))).length, sgn = R.filter((r) => refD(r) > 0).length;
  console.log(`the review's own search (60-300 futures x 20 turns + gbm leaf): its grade on the raw gap = W reference grade in ${gs}/${R.length}; W reference says the search's best move is better than the played one in ${sgn}/${R.length}; MAE search gap vs W ref gap ${pp(mean(R.map((r) => Math.abs(r.lossRaw - refD(r)))))} pp`);
  // all decisions (no reference needed): grade flips between the levels themselves
  console.log("\nall decisions: grade of Standard / Deep vs Super deep (1024; not a truth, ~3x less noise than Deep):");
  for (const lv of ["std", "deep"]) { let f = 0; for (const r of rows) { const L = LV[lv](r), F = Math.min(L.Fa, L.Fb); if (grade(r.k, dif(r.a, r.b, F).d) !== grade(r.k, dif(r.a, r.b, 1024).d)) f++; } console.log(`  ${NAME[lv]}: ${f}/${rows.length}`); }
  // expected grade flips (normal model): the truth taken as the 1024 value, each level's own paired se on that decision; and for 1024 itself its own se
  { const Phi = (z) => 0.5 * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z ** 3)));
    const pFlip = (k, d, s) => { const lim = (k === "setup" ? SETUP_LIMITS : LIMITS).map(([x]) => (x - 0.5) / 100); const dd = Math.max(0, d); let i = lim.findIndex((x) => dd < x); const lo = i === 0 ? -Infinity : lim[i - 1], hi = lim[i]; return 1 - (Phi((hi - d) / s) - (lo === -Infinity ? 0 : Phi((lo - d) / s))); };
    console.log("\nexpected grade flip rate (all decisions; truth ~ the 1024 value, normal noise with each level's paired se):");
    for (const lv of Object.keys(LV)) { const P = rows.map((r) => { const L = LV[lv](r), F = Math.min(L.Fa, L.Fb), s1 = Math.max(dif(r.a, r.b, F).se, 1e-4); return pFlip(r.k, dif(r.a, r.b, 1024).d, s1); }); console.log(`  ${NAME[lv]}: ${(100 * mean(P)).toFixed(0)}%`); }
    const P4 = rows.map((r) => pFlip(r.k, dif(r.a, r.b, 1024).d, dif(r.a, r.b, 1024).se / 2)); console.log(`  (4096 futures: ${(100 * mean(P4)).toFixed(0)}%)`);
    console.log("accuracy per game over ALL sampled decisions, |level - Super deep| (Super deep's own noise is in it):");
    for (const lv of ["std", "deep"]) { const D = [...new Set(rows.map((r) => r.game))].map((gm) => { const rs = rows.filter((r) => r.game === gm), f = (F) => (r) => { const L = LV[lv](r); return dif(r.a, r.b, F ?? Math.min(L.Fa, L.Fb)).d; }; const a1 = gameAccuracy(rs.map((r) => ({ acc: 1, lossRaw: Math.max(0, f()(r)), spread: Math.max(r.spread ?? 0.1, Math.abs(f()(r))) }))), a2 = gameAccuracy(rs.map((r) => ({ acc: 1, lossRaw: Math.max(0, f(1024)(r)), spread: Math.max(r.spread ?? 0.1, Math.abs(f(1024)(r))) }))); return [gm, rs.length, a1, a2]; });
      console.log(`  ${NAME[lv]}: ` + D.map(([gm, n, a1, a2]) => `${gm.slice(0, 4)}(n${n}) ${a1.toFixed(0)} vs ${a2.toFixed(0)}`).join(", ") + `  mean |diff| ${mean(D.map(([, , a, b]) => Math.abs(a - b))).toFixed(1)}`); }
  }
  // (d) accuracy per game over the sampled decisions (gameAccuracy with lossRaw = max(0, d), the stored spread)
  console.log("\n(d) accuracy per game (gameAccuracy on the sampled decisions with the loss from W's paired gap; only decisions with the reference)");
  const games = [...new Set(R.map((r) => r.game))];
  const accAt = (rs, f) => gameAccuracy(rs.map((r) => ({ acc: 1, lossRaw: Math.max(0, f(r)), spread: Math.max(r.spread ?? 0.1, Math.abs(f(r))) })));
  const dAcc = { std: [], deep: [], sdeep: [] };
  console.log("game          n   ref    Standard  Deep   Super deep");
  for (const gm of games) {
    const rs = R.filter((r) => r.game === gm), ref = accAt(rs, refD), v = {};
    for (const lv of Object.keys(LV)) { v[lv] = accAt(rs, (r) => { const L = LV[lv](r); return dif(r.a, r.b, Math.min(L.Fa, L.Fb)).d; }); dAcc[lv].push(v[lv] - ref); }
    console.log(`${gm.slice(0, 12).padEnd(12)} ${String(rs.length).padStart(2)}  ${ref.toFixed(1).padStart(5)}  ${v.std.toFixed(1).padStart(6)}  ${v.deep.toFixed(1).padStart(6)}  ${v.sdeep.toFixed(1).padStart(6)}`);
  }
  for (const lv of Object.keys(LV)) console.log(`  ${NAME[lv]}: mean |acc - ref| ${mean(dAcc[lv].map(Math.abs)).toFixed(2)}, max ${Math.max(...dAcc[lv].map(Math.abs)).toFixed(2)}`);
  // smarter allocation: Deep only where Standard's grade is within 2 se of a class limit
  console.log("\nsmart allocation: Standard first; go to 256 only when the paired gap is within z se of a grade limit (or of 0)");
  for (const z of [1, 1.5, 2]) {
    let gf = 0, cost = 0, base = 0;
    for (const r of R) {
      const L = LV.std(r), F = Math.min(L.Fa, L.Fb), D = dif(r.a, r.b, F), lim = (r.k === "setup" ? SETUP_LIMITS : LIMITS).map(([x]) => (x - 0.5) / 100).filter(Number.isFinite);
      const near = [0, ...lim].some((x) => Math.abs(D.d - x) < z * Math.max(D.se, 1 / F));
      const d = near ? dif(r.a, r.b, 256).d : D.d; cost += near ? 512 : L.Fa + L.Fb; base += L.Fa + L.Fb;
      if (grade(r.k, d) !== grade(r.k, refD(r))) gf++;
    }
    console.log(`  z ${z}: grade flips vs ref ${gf}/${R.length}, futures ${(cost / base).toFixed(2)}x Standard (Deep everywhere: ${(R.reduce((a, r) => a + 512, 0) / base).toFixed(2)}x)`);
  }
  // part 2
  if (pol.size) {
    console.log("\n(part 2) rollout policy of the mover's seat (the person), 256 futures, vs today's (mover = Expert reference, opponents as themselves), same seeds");
    console.log("policy        n   ms/playout  |dW position| mean/p90   |d gap| mean/p90   grade flips vs today256   vs ref(expert)  sign flips vs today   acc |diff| per game");
    const ids = Object.keys([...pol.values()][0].pol);
    const today = (r) => ({ a: r.a.slice(0, 256), b: r.b.slice(0, 256) });
    for (const id of ["today", ...ids]) {
      const ew = [], eg = [], ms = []; let gf = 0, gfr = 0, nr = 0, sf = 0, n = 0; const accD = [];
      for (const gm of games.length ? [...new Set(rows.map((r) => r.game))] : []) {
        const rs = rows.filter((r) => r.game === gm && pol.has(r.key) && pol.get(r.key).pol[ids[0]]); if (!rs.length) continue;
        const P = (r) => (id === "today" ? today(r) : pol.get(r.key).pol[id]);
        const at = accAt(rs, (r) => dif(P(r).a, P(r).b, 256).d), a0 = accAt(rs, (r) => dif(r.a, r.b, 256).d); accD.push(Math.abs(at - a0));
        for (const r of rs) {
          const p = P(r), T = today(r); n++; if (id !== "today") ms.push(p.ms);
          ew.push(Math.abs(m(p.a, 256) - m(T.a, 256)), Math.abs(m(p.b, 256) - m(T.b, 256)));
          const d = dif(p.a, p.b, 256).d, d0 = dif(T.a, T.b, 256).d; eg.push(Math.abs(d - d0));
          if (grade(r.k, d) !== grade(r.k, d0)) gf++; if (Math.sign(d) !== Math.sign(d0)) sf++;
          if (r.ra) { nr++; if (grade(r.k, d) !== grade(r.k, refD(r))) gfr++; }
        }
      }
      console.log(`${id.padEnd(12)} ${String(n).padStart(3)}  ${(ms.length ? mean(ms).toFixed(1) : "(=Deep)").padStart(9)}   ${pp(mean(ew))} / ${pp(qtl(ew, 0.9))}       ${pp(mean(eg))} / ${pp(qtl(eg, 0.9))}       ${gf}/${n}                    ${gfr}/${nr}           ${sf}/${n}            ${mean(accD).toFixed(2)}`);
    }
    // noise floor: the same policy on independent futures (today's 256 vs 256-future slices of the reference)
    { const ep = [], eg = []; let gf = 0, sf = 0;
      for (const r of R) for (const off of [0, 256, 512, 768]) { const a = mean(r.ra.slice(off, off + 256)), b = mean(r.rb.slice(off, off + 256)), d0 = m(r.b, 256) - m(r.a, 256), d1 = b - a;
        ep.push(Math.abs(m(r.a, 256) - a), Math.abs(m(r.b, 256) - b)); eg.push(Math.abs(d1 - d0)); if (grade(r.k, d1) !== grade(r.k, d0)) gf++; if (Math.sign(d1) !== Math.sign(d0)) sf++; }
      console.log(`noise floor (same policy, independent futures, 256 each): |dW position| ${pp(mean(ep))}, |d gap| ${pp(mean(eg))}, grade flips ${gf}/${eg.length}, sign flips ${sf}/${eg.length}`); }
    for (const id of ids) { const sh = rows.filter((r) => pol.get(r.key)?.pol[id]).map((r) => m(pol.get(r.key).pol[id].a, 256) - m(r.a, 256)); console.log(`  ${id}: signed mean shift of the mover's W ${pp(mean(sh))} pp`); }
  }
}
