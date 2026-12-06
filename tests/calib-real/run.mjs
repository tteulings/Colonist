// calib-real: how well do the win-chance estimates match REAL outcomes? Reads the stored data set (pack.mjs; collected by collect.mjs from
// seeded bot-vs-bot games through the package) and prints, per method and variant:
//   Brier (multi-class: sum over seats of (p - won)^2, mean over positions) and log loss (-ln p of the real winner, every p clipped at --eps
//   and renormalised), each with a skill score against the fair-share baseline (1/n per seat), 95% CIs by a bootstrap over GAMES (positions of
//   one game are not independent); the paired difference W - today with its CI; the reliability curve (10 bins over all seat x position
//   pairs: mean predicted, observed with a Wilson 95% CI); calibration intercept / slope (logistic fit of won ~ a + b logit(p), bootstrap CI);
//   per seat class (S = Expert/Builder, M = Intermediate/Trader/Shark, W = Simple/Beginner, X = Master valued as a person) the mean predicted
//   vs the observed win rate; the policy-mismatch checks (m4: a Master seat valued with the reference player in the futures, the human-seat
//   path; mmB: the strongest rule bot of a classic-4 game told to the estimators as a Beginner).
//   node tests/calib-real/run.mjs [--data <file.json.gz>] [--eps 0.01] [--boot 1000] [--detail] [--json <out>] [--gate]
// --gate: exit 1 unless, for every variant, W's Brier AND log loss are at most today's (point estimates; the CIs are printed with them).
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib"; import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const flag = (k) => process.argv.includes(k);
const DATA = arg("--data", path.join(HERE, "data/calib-real.json.gz")), EPS = +arg("--eps", 0.01), BOOT = +arg("--boot", 1000), detail = flag("--detail");
const D = JSON.parse(zlib.gunzipSync(fs.readFileSync(DATA)));
const TAGS = D.meta.tags, VORDER = ["c4", "c3", "c56", "lake", "shape", "sea", "rsea", "m4"];
const VNAME = { c4: "classic 4", c3: "classic 3", c56: "classic 5-6", lake: "map: Lake", shape: "random shape", sea: "Seafarers scenario", rsea: "Random Seafarers", m4: "classic 4 + Master as person" };

// ── helpers ──
const rng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const norm = (v) => { const s = v.reduce((a, b) => a + b, 0); return s > 0 ? v.map((x) => x / s) : v.map(() => 1 / v.length); };
const vec = (iv) => (iv ? norm(iv.map((x) => x / 1e4)) : null);
const brier = (p, y) => p.reduce((a, x, q) => a + (x - (q === y ? 1 : 0)) ** 2, 0);
const logl = (p, y) => { const c = p.map((x) => Math.max(EPS, x)), s = c.reduce((a, b) => a + b, 0); return -Math.log(c[y] / s); };
const q = (a, f) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(f * s.length)))]; };
const f3 = (x) => (x == null || Number.isNaN(x) ? "  -  " : x.toFixed(3)), f1 = (x) => (x == null ? "-" : (x * 100).toFixed(1));
const ci = (a) => [q(a, 0.025), q(a, 0.975)];
const pad = (s, n) => String(s).padEnd(n), lpad = (s, n) => String(s).padStart(n);

/** rows of one variant: per game, per position, the vectors of every method */
function rowsOf(v) {
  const games = D.games.filter((g) => g.v === v && g.win != null);
  return games.map((g, gi) => g.p.map(([tag, pid, t, w, tB, wB, mm, F, nt = -1, nw = -1, wO = null, wP = null]) => ({ gi, tag: TAGS[tag], n: g.n, y: g.win, cls: g.c, P: { today: vec(t), w: vec(w), tB: vec(tB), wB: vec(wB), wO: vec(wO), wP: vec(wP) }, N: { today: nt / 1e6, w: nw / 1e6 }, mm, F })));
}
/** bootstrap over games of a statistic built from per-game sums: sums(gameRows) -> number[]; stat(totals) -> number */
function boot(G, sums, stat, B = BOOT, seed = 7) {
  const per = G.map(sums), k = per[0]?.length || 0, tot = (idx) => { const t = Array(k).fill(0); for (const i of idx) for (let j = 0; j < k; j++) t[j] += per[i][j]; return t; };
  const est = stat(tot(G.map((_, i) => i))), r = rng(seed), bs = [];
  for (let b = 0; b < B; b++) { const idx = Array.from({ length: G.length }, () => Math.floor(r() * G.length)); bs.push(stat(tot(idx))); }
  return { est, ci: ci(bs) };
}
const scoreSums = (m) => (rows) => { let b = 0, l = 0, bb = 0, lb = 0, c = 0, nz = 0, z = 0; for (const r of rows) { const p = r.P[m]; if (!p) continue; b += brier(p, r.y); l += logl(p, r.y); bb += 1 - 1 / r.n; lb += Math.log(r.n); c++; nz += Math.max(0, r.N?.[m] ?? 0); if (p[r.y] < EPS) z++; } return [b, l, bb, lb, c, nz, z]; };
function scores(G, m) {
  const s = scoreSums(m);
  return {
    brier: boot(G, s, (t) => t[0] / t[4]), ll: boot(G, s, (t) => t[1] / t[4]),
    bss: boot(G, s, (t) => 1 - t[0] / t[2]), llss: boot(G, s, (t) => 1 - t[1] / t[3]), n: G.reduce((a, rows) => a + rows.filter((r) => r.P[m]).length, 0),
    brierInf: boot(G, s, (t) => (t[0] - t[5]) / t[4]), noise: boot(G, s, (t) => t[5] / t[4]), zero: boot(G, s, (t) => t[6] / t[4]),
  };
}
function pairedDiff(G, a, b) { // b - a
  const s = (rows) => { let db = 0, dl = 0, c = 0; for (const r of rows) { if (!r.P[a] || !r.P[b]) continue; db += brier(r.P[b], r.y) - brier(r.P[a], r.y); dl += logl(r.P[b], r.y) - logl(r.P[a], r.y); c++; } return [db, dl, c]; };
  return { brier: boot(G, s, (t) => t[0] / t[2]), ll: boot(G, s, (t) => t[1] / t[2]) };
}
const pairs = (rows, m, filter = null) => { const o = []; for (const r of rows) { const p = r.P[m]; if (!p) continue; p.forEach((x, s) => { if (!filter || filter(r, s)) o.push([x, s === r.y ? 1 : 0, r.gi]); }); } return o; };
function reliability(rows, m) {
  const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, y: 0 }));
  for (const [p, y] of pairs(rows, m)) { const b = bins[Math.min(9, Math.floor(p * 10))]; b.n++; b.p += p; b.y += y; }
  return bins.map((b, i) => { const ph = b.n ? b.y / b.n : null, z = 1.96, n = b.n;
    const w = n ? [(ph + z * z / (2 * n) - z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n))) / (1 + z * z / n), (ph + z * z / (2 * n) + z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n))) / (1 + z * z / n)] : [null, null];
    return { bin: `${i / 10}-${(i + 1) / 10}`, n, pred: n ? b.p / n : null, obs: ph, lo: w[0], hi: w[1] }; });
}
const logit = (p) => { const c = Math.min(0.999, Math.max(0.001, p)); return Math.log(c / (1 - c)); };
function logfit(P) { // won ~ a + b logit(p): Newton
  let a = 0, b = 1;
  for (let it = 0; it < 25; it++) {
    let ga = 0, gb = 0, haa = 0, hab = 0, hbb = 0;
    for (const [p, y] of P) { const x = logit(p), e = 1 / (1 + Math.exp(-(a + b * x))), w = e * (1 - e); ga += y - e; gb += (y - e) * x; haa += w; hab += w * x; hbb += w * x * x; }
    const det = haa * hbb - hab * hab; if (!det) break;
    const da = (hbb * ga - hab * gb) / det, db = (haa * gb - hab * ga) / det; a += da; b += db; if (Math.abs(da) + Math.abs(db) < 1e-7) break;
  }
  return [a, b];
}
function calfit(rows, m, B = 200) {
  const P = pairs(rows, m), est = logfit(P), byG = new Map(); for (const x of P) { if (!byG.has(x[2])) byG.set(x[2], []); byG.get(x[2]).push(x); }
  const keys = [...byG.keys()], r = rng(11), A = [], S = [];
  for (let k = 0; k < B; k++) { const sample = []; for (let i = 0; i < keys.length; i++) sample.push(...byG.get(keys[Math.floor(r() * keys.length)])); const [a, b] = logfit(sample); A.push(a); S.push(b); }
  return { a: est[0], b: est[1], aCI: ci(A), bCI: ci(S) };
}
/** mean predicted vs observed win rate of the seats matching `filter(row, seat)`, bootstrap CI of (pred - obs) */
function bias(G, m, filter) {
  const s = (rows) => { let p = 0, y = 0, c = 0; for (const r of rows) { const v = r.P[m]; if (!v) continue; v.forEach((x, q) => { if (filter(r, q)) { p += x; y += q === r.y ? 1 : 0; c++; } }); } return [p, y, c]; };
  const b = boot(G, s, (t) => (t[0] - t[1]) / Math.max(1, t[2])), tot = G.map(s).reduce((a, x) => a.map((v, i) => v + x[i]), [0, 0, 0]);
  return { pred: tot[0] / Math.max(1, tot[2]), obs: tot[1] / Math.max(1, tot[2]), n: tot[2], d: b.est, ci: b.ci };
}

// ── report ──
const out = { meta: { data: path.relative(process.cwd(), DATA), eps: EPS, boot: BOOT, W_ID: D.meta.W_ID, cpu: D.meta.cpu }, variants: {}, gate: [] };
const lines = [], P = (s = "") => lines.push(s);
const fmtS = (s) => `${f3(s.est)} [${f3(s.ci[0])},${f3(s.ci[1])}]`;
P(`calib-real: ${D.games.length} games (${D.games.filter((g) => g.win == null).length} without a winner, left out), W = ${D.meta.W_ID}, today = ${D.meta.today}; log loss clip eps ${EPS}; CIs: bootstrap over games (${BOOT})`);
P("");
P(`${pad("variant", 30)} ${pad("method", 6)} ${lpad("games", 5)} ${lpad("pos", 6)}  ${pad("Brier [95% CI]", 22)} ${pad("BSS [95% CI]", 22)} ${pad("log loss [95% CI]", 22)} ${pad("LLSS [95% CI]", 22)} Br-inf  noise p(win)<eps%`);
for (const v of VORDER) {
  const G = rowsOf(v); if (!G.length) continue;
  const o = out.variants[v] = { name: VNAME[v], games: G.length, positions: G.reduce((a, r) => a + r.length, 0) };
  for (const m of ["today", "w"]) {
    const s = scores(G, m); o[m] = { brier: s.brier, bss: s.bss, ll: s.ll, llss: s.llss, brierInf: s.brierInf, noise: s.noise, zero: s.zero };
    P(`${pad(VNAME[v], 30)} ${pad(m, 6)} ${lpad(G.length, 5)} ${lpad(s.n, 6)}  ${pad(fmtS(s.brier), 22)} ${pad(fmtS(s.bss), 22)} ${pad(fmtS(s.ll), 22)} ${pad(fmtS(s.llss), 22)} ${f3(s.brierInf.est)} ${f3(s.noise.est)} ${f1(s.zero.est)}`);
  }
  const d = pairedDiff(G, "today", "w"); o.diff = d;
  P(`${pad("", 30)} ${pad("W-tod", 6)} ${lpad("", 5)} ${lpad("", 6)}  ${pad(fmtS(d.brier), 22)} ${pad("", 22)} ${pad(fmtS(d.ll), 22)}`);
  const ok = o.w.brier.est <= o.today.brier.est && o.w.ll.est <= o.today.ll.est;
  out.gate.push({ v, ok, dBrier: d.brier, dLL: d.ll });
}
P("");
P("Calibration intercept a / slope b (logistic fit won ~ a + b logit p over seat x position pairs; perfect: a 0, b 1; b < 1 = too confident), bootstrap CI (200):");
for (const v of VORDER) {
  const G = rowsOf(v); if (!G.length) continue; const rows = G.flat();
  const s = ["today", "w"].map((m) => { const c = calfit(rows, m); out.variants[v][m].cal = c; return `${m}: a ${c.a.toFixed(2)} [${c.aCI[0].toFixed(2)},${c.aCI[1].toFixed(2)}] b ${c.b.toFixed(2)} [${c.bCI[0].toFixed(2)},${c.bCI[1].toFixed(2)}]`; });
  P(`  ${pad(VNAME[v], 30)} ${s.join("   ")}`);
}
P("");
P("Per seat class: mean predicted vs observed win rate (pred - obs, 95% CI), percent. S = Expert/Builder, M = Intermediate/Trader/Shark, W = Simple/Beginner, X = Master valued as a person:");
for (const v of VORDER) {
  const G = rowsOf(v); if (!G.length) continue;
  for (const c of ["S", "M", "W", "X"]) {
    const filt = (r, s) => r.cls[s] === c; if (!G.some((rows) => rows.some((r) => r.cls.includes(c)))) continue;
    const s = ["today", "w"].map((m) => { const b = bias(G, m, filt); (out.variants[v][m].cls ||= {})[c] = b; return `${m} ${f1(b.pred)} vs ${f1(b.obs)} (${b.d >= 0 ? "+" : ""}${f1(b.d)} [${f1(b.ci[0])},${f1(b.ci[1])}])`; });
    P(`  ${pad(VNAME[v], 30)} ${c} n ${lpad(G.reduce((a, rows) => a + rows.reduce((x, r) => x + [...r.cls].filter((k) => k === c).length, 0), 0), 6)}  ${s.join("   ")}`);
  }
}
P("");
P("Per position (Brier today / W, positions):");
for (const v of VORDER) {
  const G = rowsOf(v); if (!G.length) continue; const rows = G.flat();
  const s = TAGS.map((t) => { const R = rows.filter((r) => r.tag === t); if (!R.length) return null; const m = (k) => R.reduce((a, r) => a + brier(r.P[k], r.y), 0) / R.length; (out.variants[v].byTag ||= {})[t] = { n: R.length, today: m("today"), w: m("w") }; return `${t} ${f3(m("today"))}/${f3(m("w"))} (${R.length})`; }).filter(Boolean);
  P(`  ${pad(VNAME[v], 30)} ${s.join("  ")}`);
}
// policy mismatch: mmB (classic 4: the strongest rule bot told to the estimators as a Beginner)
{
  const G = rowsOf("c4").map((rows) => rows.filter((r) => r.P.tB && r.P.wB)).filter((rows) => rows.length);
  if (G.length) {
    P("");
    P(`Policy mismatch mmB (classic 4, ${G.length} games): the table's Expert/Builder seat is told to the estimators as a Beginner (the futures play it as one).`);
    const filt = (r, s) => s === r.mm, mm = out.mismatchB = { games: G.length };
    for (const m of ["today", "w", "tB", "wB"]) {
      const s = scores(G, m), b = bias(G, m, filt); mm[m] = { brier: s.brier, ll: s.ll, seat: b };
      P(`  ${pad(m === "tB" ? "today, told Beginner" : m === "wB" ? "W, told Beginner" : m + ", true policy", 22)} Brier ${fmtS(s.brier)}  log loss ${fmtS(s.ll)}  that seat: pred ${f1(b.pred)} vs obs ${f1(b.obs)} (${b.d >= 0 ? "+" : ""}${f1(b.d)} [${f1(b.ci[0])},${f1(b.ci[1])}])`);
    }
    const d = pairedDiff(G, "tB", "wB"); mm.diff = d;
    P(`  ${pad("W - today, told Beginner", 22)} Brier ${fmtS(d.brier)}  log loss ${fmtS(d.ll)}`);
  }
}
// hidden information: today's valueAt plays its futures from the TRUE hands and development cards (only the deck is shuffled); W samples
// them from public information. wO = W from the true cards (collect.mjs --omni) separates the information from the estimator.
for (const v of VORDER) {
  const G = rowsOf(v).map((rows) => rows.filter((r) => r.P.wO)).filter((rows) => rows.length);
  if (!G.length) continue;
  const o = ((out.omni ||= {})[v] = { games: G.length });
  P("");
  P(`Hidden information (${VNAME[v]}, ${G.length} games): today sees the true hidden cards, W samples them; wO = W from the true cards.`);
  for (const m of ["today", "w", "wO"]) { const s = scores(G, m); o[m] = { brier: s.brier, ll: s.ll }; P(`  ${pad(m, 6)} Brier ${fmtS(s.brier)}  log loss ${fmtS(s.ll)}`); }
  for (const [a, b, what] of [["w", "wO", "wO - W (value of seeing the hidden cards)"], ["today", "wO", "wO - today (estimator, same information)"]]) { const d = pairedDiff(G, a, b); o[b + "-" + a] = d; P(`  ${pad(what, 44)} Brier ${fmtS(d.brier)}  log loss ${fmtS(d.ll)}`); }
  const rows = G.flat();
  P("  per position, Brier today / W / wO: " + TAGS.map((t) => { const R = rows.filter((r) => r.tag === t); if (!R.length) return null; const m = (k) => R.reduce((a, r) => a + brier(r.P[k], r.y), 0) / R.length; return `${t} ${f3(m("today"))}/${f3(m("w"))}/${f3(m("wO"))}`; }).filter(Boolean).join("  "));
}
// W's information model (view): wP = every hand sampled ("public"), w = the seat to move keeps its true cards ("decider", the review's W)
for (const v of VORDER) {
  const G = rowsOf(v).map((rows) => rows.filter((r) => r.P.wP)).filter((rows) => rows.length);
  if (!G.length) continue;
  const o = ((out.view ||= {})[v] = { games: G.length }), last = G.map((rows) => rows.filter((r) => r.tag === "last")).filter((rows) => rows.length);
  P("");
  P(`Information model (${VNAME[v]}, ${G.length} games): wP = W with every hand sampled (public), w = the seat to move keeps its own cards (decider)${G.some((rows) => rows.some((r) => r.P.wO)) ? ", wO = true cards (omni)" : ""}.`);
  for (const [k, GG] of [["all", G], ["last", last]]) {
    const ms = ["today", "wP", "w", ...(GG.some((rows) => rows.some((r) => r.P.wO)) && GG.every((rows) => rows.every((r) => r.P.wO)) ? ["wO"] : [])];
    for (const m of ms) { const s = scores(GG, m); (o[k] ||= {})[m] = { brier: s.brier, ll: s.ll, n: s.n }; P(`  ${pad(k, 5)} ${pad(m, 6)} ${lpad(s.n, 6)}  Brier ${fmtS(s.brier)}  log loss ${fmtS(s.ll)}`); }
    const d = pairedDiff(GG, "wP", "w"); o[k].diff = d; P(`  ${pad(k, 5)} ${pad("w - wP", 6)} ${lpad("", 6)}  Brier ${fmtS(d.brier)}  log loss ${fmtS(d.ll)}`);
  }
  const c = ["wP", "w"].map((m) => { const f = calfit(G.flat(), m); o[m + "Cal"] = f; return `${m}: a ${f.a.toFixed(2)} [${f.aCI[0].toFixed(2)},${f.aCI[1].toFixed(2)}] b ${f.b.toFixed(2)} [${f.bCI[0].toFixed(2)},${f.bCI[1].toFixed(2)}]`; });
  P(`  calibration ${c.join("   ")}`);
}
if (detail) {
  P(""); P("Reliability (10 bins; mean predicted / observed [Wilson 95%] (pairs)):");
  for (const v of VORDER) {
    const G = rowsOf(v); if (!G.length) continue; const rows = G.flat();
    for (const m of ["today", "w"]) { const R = reliability(rows, m); out.variants[v][m].rel = R; P(`  ${pad(VNAME[v], 30)} ${pad(m, 6)} ${R.map((b) => (b.n ? `${f1(b.pred)}/${f1(b.obs)}[${f1(b.lo)},${f1(b.hi)}](${b.n})` : "-")).join(" ")}`); }
  }
}
P("");
const bad = out.gate.filter((x) => !x.ok);
P(`Gate (W Brier and log loss <= today's, per variant): ${bad.length ? "FAIL " + bad.map((x) => `${x.v} (dBrier ${f3(x.dBrier.est)}, dLL ${f3(x.dLL.est)})`).join(", ") : "PASS"} ` + out.gate.map((x) => `${x.v}:${x.ok ? "ok" : "worse"}`).join(" "));
console.log(lines.join("\n"));
if (arg("--json")) fs.writeFileSync(arg("--json"), JSON.stringify(out, null, 1));
if (flag("--gate") && bad.length) process.exit(1);
