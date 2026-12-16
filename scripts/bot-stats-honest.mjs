// w74 The honest Classic figures of the search bots (since v2.0.73 they see only public information; measured on the 2.0.74 code, Dec 2026):
// one bot against 3 Hard bots (E-*), the duels with 2 Hard bots at the table (H-*, two halves with the two bots swapped), and the
// Plackett-Luce rating refitted from every Classic table that is still valid. Same model and anchor as before (scripts/tournament.mjs
// ratings(): P(seat wins) = softmax of the ratings, Elo scale, Hunter's MM, half a virtual win per bot, Medium = 1000, 95% from a
// 200-resample bootstrap over games with the fixed seed 12345).
//
//   node scripts/bot-stats-honest.mjs                    print the figures (from tests/fixtures/honest-2074.json)
//   node scripts/bot-stats-honest.mjs --raw DIR          the same from the raw tournament jsonl files in DIR
//   node scripts/bot-stats-honest.mjs --raw DIR --fixture   (re)write tests/fixtures/honest-2074.json from DIR (every game: seats, winner, points)
//
// Rating tables: the scoring bots against 3 Medium bots (2000 games each, v1.03 code: no search, so no hidden cards to peek at; rebuilt from
// their counts in src/bot-stats.js, which is exact for this model: a game's likelihood depends only on who sat and who won) + the honest E
// and H tables. Left out on purpose: the search bots' older tables (against 3 Medium bots, against 3 Hard bots, the duels), played while
// they could see hidden hands.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const FIXTURE = path.join(ROOT, "tests/fixtures/honest-2074.json");
export const E_BOTS = ["superplus", "grandmaster", "super", "master"];
export const DUELS = [["grandmaster", "superplus"], ["super", "superplus"]];
const CODE = { superplus: "P", grandmaster: "G", super: "S", master: "M", expert: "E", intermediate: "I" }, BOT = Object.fromEntries(Object.entries(CODE).map(([k, v]) => [v, k]));

/** raw dir -> { E: { bot: games }, H: { "a-b": { a: games, b: games } } }; a game = { i, bots: [..], w, p: [..] } */
export function loadRaw(dir) {
  const read = (f) => fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((x) => !x.header).sort((a, b) => a.game - b.game).map((g) => ({ i: g.game, bots: g.bots, w: g.winner, p: g.points }));
  const E = Object.fromEntries(E_BOTS.map((b) => [b, read(`E-${b}.jsonl`)]));
  const H = Object.fromEntries(DUELS.map(([x, y]) => [`${x}-${y}`, { a: read(`H-${x}-${y}-a.jsonl`), b: read(`H-${x}-${y}-b.jsonl`) }]));
  return { E, H };
}
const pack = (g) => [g.i, g.bots.map((b) => CODE[b]).join(""), g.w, g.p];
const unpack = ([i, b, w, p]) => ({ i, bots: [...b].map((c) => BOT[c]), w, p });
export function toFixture(raw) {
  return { what: "Honest Classic runs of the search bots (public information only), code 2.0.74, Dec 2026: E-<bot> = the bot against 3 Hard bots, H-<x>-<y> = x and y with 2 Hard bots, half a then half b with the two swapped. A game: [index, seats (P superplus, G grandmaster, S super, M master, E expert), winner seat, points].",
    E: Object.fromEntries(Object.entries(raw.E).map(([k, v]) => [k, v.map(pack)])), H: Object.fromEntries(Object.entries(raw.H).map(([k, v]) => [k, { a: v.a.map(pack), b: v.b.map(pack) }])) };
}
export function fromFixture(fx) {
  return { E: Object.fromEntries(Object.entries(fx.E).map(([k, v]) => [k, v.map(unpack)])), H: Object.fromEntries(Object.entries(fx.H).map(([k, v]) => [k, { a: v.a.map(unpack), b: v.b.map(unpack) }])) };
}

const r1 = (x) => Math.round(x * 10) / 10;
const halfCi = (k, n) => 196 * Math.sqrt((k / n) * (1 - k / n) / n); // ± 95% in points, as the file's other figures
export function wilson(k, n, z = 1.96) { const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [r1((100 * (c - m)) / d), r1((100 * (c + m)) / d)]; }

/** One bot against 3 Hard bots: { v, ci, lo, hi, n, k } (v and ci in %, lo/hi = Wilson 95%). */
export function vsExpert(games, bot) {
  const n = games.length, k = games.filter((g) => g.bots[g.w] === bot).length;
  const [lo, hi] = wilson(k, n);
  return { v: r1((100 * k) / n), ci: r1(halfCi(k, n)), lo, hi, n, k };
}

/** A duel, both halves pooled: each bot's wins, the Hard bots' share a seat, the difference per swapped pair (game i of half a with game i
 *  of half b: the same deal, the two bots swapped) and how often x finished above y (more points, or the winner; a tie in points = half). */
export function duel(H, x, y) {
  const all = [...H.a, ...H.b], n = all.length, kx = all.filter((g) => g.bots[g.w] === x).length, ky = all.filter((g) => g.bots[g.w] === y).length;
  const above = (g) => { const sx = g.bots.indexOf(x), sy = g.bots.indexOf(y); return g.w === sx ? 1 : g.w === sy ? 0 : g.p[sx] > g.p[sy] ? 1 : g.p[sx] < g.p[sy] ? 0 : 0.5; };
  const B = new Map(H.b.map((g) => [g.i, g]));
  const pairs = H.a.filter((g) => B.has(g.i)).map((g) => [g, B.get(g.i)]);
  const d = pairs.map(([a, b]) => ((a.bots[a.w] === x) - (a.bots[a.w] === y) + (b.bots[b.w] === x) - (b.bots[b.w] === y)) / 2);
  const hi = pairs.map(([a, b]) => (above(a) + above(b)) / 2);
  const mean = (v) => v.reduce((s, z) => s + z, 0) / v.length, ci = (v) => { const m = mean(v); return 196 * Math.sqrt(v.reduce((s, z) => s + (z - m) ** 2, 0) / (v.length - 1) / v.length); };
  const [xlo, xhi] = wilson(kx, n), [ylo, yhi] = wilson(ky, n);
  return { n, pairs: pairs.length, x, y, kx, ky, xv: r1((100 * kx) / n), xci: r1(halfCi(kx, n)), xlo, xhi, yv: r1((100 * ky) / n), yci: r1(halfCi(ky, n)), ylo, yhi,
    hard: r1((100 * (n - kx - ky)) / n / 2), diff: r1(100 * mean(d)), diffci: r1(ci(d)), higher: r1(100 * mean(hi)), higherci: r1(ci(hi)) };
}

/** Plackett-Luce ratings, exactly scripts/tournament.mjs ratings() (same MM, same half win, same bootstrap draws), on games aggregated by
 *  (seats, winner) so the 200 resamples stay fast. games: [{ c: { bot: seats }, w: bot }]. */
export function ratings(games, anchor = "intermediate") {
  const names = [...new Set(games.flatMap((g) => Object.keys(g.c)))].sort(), K = names.length, idx = new Map(names.map((n, i) => [n, i]));
  const sig = (g) => names.map((n) => g.c[n] || 0).join(",") + "|" + g.w;
  const cells = new Map(), G = games.map((g) => { const s = sig(g); if (!cells.has(s)) cells.set(s, { c: names.map((n) => g.c[n] || 0), w: idx.get(g.w), id: cells.size }); return cells.get(s).id; });
  const C = [...cells.values()];
  const fit = (cnt) => {
    const W = new Array(K).fill(0.5); C.forEach((c, j) => { W[c.w] += cnt[j]; });
    let gam = new Array(K).fill(1);
    for (let it = 0; it < 300; it++) {
      const den = new Array(K).fill(1);
      C.forEach((c, j) => { if (!cnt[j]) return; let z = 0; for (let k = 0; k < K; k++) z += c.c[k] * gam[k]; for (let k = 0; k < K; k++) if (c.c[k]) den[k] += (cnt[j] * c.c[k]) / z; });
      const ng = gam.map((_, k) => W[k] / den[k]), m = Math.exp(ng.reduce((a, x) => a + Math.log(x), 0) / K); ng.forEach((x, k) => { ng[k] = x / m; });
      const dl = Math.max(...ng.map((x, k) => Math.abs(Math.log(x / gam[k])))); gam = ng; if (dl < 1e-7) break;
    }
    const e = gam.map((x) => 400 * Math.log10(x)), off = 1000 - e[idx.get(anchor)];
    return e.map((x) => x + off);
  };
  const base = fit(C.map((_, j) => G.filter((x) => x === j).length)), Bn = 200, boots = names.map(() => []);
  let s = 12345; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let b = 0; b < Bn; b++) { const cnt = new Array(C.length).fill(0); for (let i = 0; i < G.length; i++) cnt[G[Math.floor(rnd() * G.length)]]++; fit(cnt).forEach((x, k) => boots[k].push(x)); }
  const seats = Object.fromEntries(names.map((n) => [n, games.filter((g) => g.c[n]).length]));
  return Object.fromEntries(names.map((n, k) => { const a = boots[k].sort((x, y) => x - y); return [n, { v: Math.round(base[k]), ci: Math.round((a[Math.floor(0.975 * Bn)] - a[Math.floor(0.025 * Bn)]) / 2), games: seats[n] }]; }));
}

/** The rating tables: the scoring bots' 2000 games against 3 Medium bots (from their counts) + every honest game. */
export function ratingGames(D, scoring) {
  const out = [];
  for (const [bot, w] of Object.entries(scoring)) { const k = Math.round((w.v * w.n) / 100); for (let i = 0; i < w.n; i++) out.push({ c: { [bot]: 1, intermediate: 3 }, w: i < k ? bot : "intermediate" }); }
  const add = (g) => { const c = {}; g.bots.forEach((b) => (c[b] = (c[b] || 0) + 1)); out.push({ c, w: g.bots[g.w] }); };
  E_BOTS.forEach((b) => D.E[b].forEach(add));
  DUELS.forEach(([x, y]) => { const h = D.H[`${x}-${y}`]; h.a.forEach(add); h.b.forEach(add); });
  return out;
}
export const SCORING = ["simple", "beginner", "shark", "trader", "builder", "expert"];

/** Everything bot-stats.js carries from these runs. */
export async function honestFigures(D) {
  const { BOT_STATS } = await import("../src/bot-stats.js");
  const vsE = Object.fromEntries(E_BOTS.map((b) => [b, vsExpert(D.E[b], b)]));
  const duels = Object.fromEntries(DUELS.map(([x, y]) => [`${x}-${y}`, duel(D.H[`${x}-${y}`], x, y)]));
  const rating = ratings(ratingGames(D, Object.fromEntries(SCORING.map((k) => [k, BOT_STATS[k].win]))));
  return { vsE, duels, rating };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const a = process.argv.slice(2), ri = a.indexOf("--raw");
  const D = ri >= 0 ? loadRaw(a[ri + 1]) : fromFixture(JSON.parse(fs.readFileSync(FIXTURE, "utf8")));
  if (a.includes("--fixture")) {
    if (ri < 0) throw new Error("--fixture needs --raw DIR");
    const fx = toFixture(D);
    fs.writeFileSync(FIXTURE, `{"what":${JSON.stringify(fx.what)},\n"E":{\n${Object.entries(fx.E).map(([k, v]) => `${JSON.stringify(k)}:[\n${v.map((g) => JSON.stringify(g)).join(",\n")}]`).join(",\n")}},\n"H":{\n${Object.entries(fx.H).map(([k, v]) => `${JSON.stringify(k)}:{"a":[\n${v.a.map((g) => JSON.stringify(g)).join(",\n")}],\n"b":[\n${v.b.map((g) => JSON.stringify(g)).join(",\n")}]}`).join(",\n")}}}\n`);
    console.log("wrote", FIXTURE);
  }
  console.log(JSON.stringify(await honestFigures(D), null, 1));
}
