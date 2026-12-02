// AI Lab Tournament: the pure parts (no DOM, no game), so they can be tested in node.
//  - drawSeats   a line-up with "random" seats: each game draws its bots from its own seeded stream, so game i
//                is the same line-up in every run (reproducible, paired)
//  - seatKeys    which bot sits in which seat in game i (rotation: every bot plays every seat)
//  - aggregate   results per bot PROFILE over all games it played (n = seats it played)
//  - verdict     the one-line result ("Expert beats Intermediate: 41% vs 20%, 95% sure")
//  - compareRuns two saved runs, profile by profile

export const mulberry32 = (a) => () => {
  a = (a + 0x6D2B79F5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const DRAW_SEED = 20110;
export const MIN_N = 20; // seats a bot must have played before a verdict names it

export function wilson(w, n) {
  if (!n) return [0, 1];
  const z = 1.96, p = w / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

/** Resolve the "random" seats of a line-up for game `i`. `pool`: the presets a Random seat may draw. `distinct`: no bot twice in a game. */
export function drawSeats(spec, i, pool, distinct = false) {
  const rnd = mulberry32((DRAW_SEED + Math.imul(i + 1, 2654435761)) >>> 0);
  rnd(); rnd();
  const used = new Set(spec.filter((k) => k !== "random"));
  return spec.map((k) => {
    if (k !== "random") return k;
    let from = pool;
    if (distinct) { const free = pool.filter((p) => !used.has(p)); if (free.length) from = free; }
    const pick = from[Math.floor(rnd() * from.length)];
    used.add(pick);
    return pick;
  });
}

/** Bot per seat in game i. Rotate: the line-up shifts one seat every game. */
export function seatKeys(drawn, i, rotate) {
  const n = drawn.length;
  return drawn.map((_, seat) => drawn[rotate ? (seat - (i % n) + n) % n : seat]);
}

/** results: [{ keys: [bot per seat], winner: seat|null, turns, vp: [per seat] }] → one row per bot, best first. */
export function aggregate(results, labelOf = (k) => k) {
  const rows = new Map();
  let seats = 0;
  results.forEach((r) => {
    seats = r.keys.length;
    r.keys.forEach((k, s) => {
      const row = rows.get(k) || { key: k, label: labelOf(k), n: 0, wins: 0, vp: 0, turns: 0, accs: [], moves: 0 };
      row.n += 1; row.vp += r.vp[s] || 0; row.turns += r.turns;
      const a = r.acc?.[s]; // lab-131: the review's accuracy of this seat in this game (when the game was checked)
      if (a && a.acc != null && a.done !== false) { row.accs.push(a.acc); row.moves += a.rn || 0; } // only a finished review (deep round on every real choice)
      if (r.winner === s) row.wins += 1;
      rows.set(k, row);
    });
  });
  return [...rows.values()].map((r) => {
    const [lo, hi] = wilson(r.wins, r.n);
    const m = r.accs.length ? r.accs.reduce((x, y) => x + y, 0) / r.accs.length : null;
    const sd = r.accs.length > 1 ? Math.sqrt(r.accs.reduce((x, y) => x + (y - m) ** 2, 0) / (r.accs.length - 1)) : null;
    return { ...r, p: r.n ? r.wins / r.n : 0, lo, hi, fair: seats ? 1 / seats : 0.25, avgVp: r.n ? r.vp / r.n : 0, avgTurns: r.n ? r.turns / r.n : 0, acc: m, accSd: sd, accN: r.accs.length };
  }).sort((a, b) => b.p - a.p || b.n - a.n);
}

/** Two win rates apart? Normal approximation, 95%. */
export function diffSig(a, b) {
  const diff = a.p - b.p;
  const se = Math.sqrt((a.p * (1 - a.p)) / Math.max(1, a.n) + (b.p * (1 - b.p)) / Math.max(1, b.n));
  const z = se > 0 ? diff / se : diff === 0 ? 0 : Math.sign(diff) * 9;
  return { diff, z, sig: Math.abs(z) >= 1.96 };
}

const pc = (x) => `${Math.round(x * 100)}%`;
/** { line, pairs: [{ a, b, sig }] } from aggregate() rows (best first). */
export function verdict(rows) {
  const ok = rows.filter((r) => r.n >= MIN_N);
  if (rows.length < 2) return { line: "One bot type only: nothing to compare.", pairs: [], kind: "none" };
  if (ok.length < 2) return { line: "Too few games yet.", pairs: [], kind: "wait" };
  const pairs = [];
  for (let i = 0; i < ok.length; i += 1) for (let j = i + 1; j < ok.length; j += 1) pairs.push({ a: ok[i].key, b: ok[j].key, ...diffSig(ok[i], ok[j]) });
  const best = ok[0], worst = ok[ok.length - 1];
  if (!diffSig(best, worst).sig) return { line: "No clear difference yet. Run more games.", pairs, kind: "unclear" };
  const line = ok.length === 2
    ? `${best.label} beats ${worst.label}: ${pc(best.p)} vs ${pc(worst.p)}, 95% sure.`
    : `${best.label} wins most: ${pc(best.p)}. ${worst.label} is last: ${pc(worst.p)}. 95% sure.`;
  return { line, pairs, kind: "clear" };
}

/** Saved runs a and b (their `rows`): the bots they share, with the gap and whether it is clear. */
export function compareRuns(a, b) {
  return a.rows.filter((x) => b.rows.some((y) => y.key === x.key)).map((x) => {
    const y = b.rows.find((r) => r.key === x.key);
    return { key: x.key, label: x.label, a: x.p, b: y.p, na: x.n, nb: y.n, ...diffSig(x, y) };
  });
}

// ── v2.0.22 AI Lab A: the Tournament's plain-language parts ──
/** Games (seats per bot) needed before the gap between a and b (aggregate rows) is clear at 95%, assuming today's rates hold. null: no gap. */
export function gamesToTell(a, b) {
  const d = Math.abs(a.p - b.p);
  if (d < 0.01) return null;
  const v = a.p * (1 - a.p) + b.p * (1 - b.p);
  return Math.ceil((1.96 * 1.96 * v) / (d * d));
}
/** "Is there a winner yet?": { kind: "none" | "few" | "clear" | "close", lead, next, need } from aggregate rows (best first).
 *  clear: the leader's range is clear of every other bot's (95%); close: not yet, `need` = about how many games per bot it takes to tell the leader from the runner-up. */
export function winnerYet(rows, minN = 5) {
  if (rows.length < 2) return { kind: "none" };
  const [lead, next] = rows;
  if (lead.n < minN) return { kind: "few", lead, next };
  const beaten = rows.slice(1).filter((r) => r.n >= minN && diffSig(lead, r).sig && lead.p > r.p);
  if (beaten.length === rows.length - 1) return { kind: "clear", lead, next, beaten };
  const g = gamesToTell(lead, next);
  return { kind: "close", lead, next, beaten, need: g == null ? null : Math.max(lead.n + 10, Math.ceil(g / 10) * 10) };
}
/** Win share per bot after each game (cumulative): { keys, pts: [[game, {key: p}]] }, at most `max` points (evenly spread, the last game always). */
export function winCurve(results, max = 24) {
  const keys = [], won = {}, n = {}, pts = [];
  results.forEach((r) => r.keys.forEach((k) => { if (!keys.includes(k)) keys.push(k); }));
  const N = results.length, every = Math.max(1, Math.ceil(N / max));
  results.forEach((r, i) => {
    r.keys.forEach((k, s) => { n[k] = (n[k] || 0) + 1; if (r.winner === s) won[k] = (won[k] || 0) + 1; });
    if ((i + 1) % every === 0 || i === N - 1) pts.push([i + 1, Object.fromEntries(keys.map((k) => [k, n[k] ? (won[k] || 0) / n[k] : null]))]);
  });
  return { keys, pts };
}
/** "What stood out": up to 3 facts from the games ({ id, key?, a, b, ... }), most telling first. Text is written by the page. */
export function standOut(results, rows) {
  const out = [];
  if (results.length < 3 || rows.length < 2) return out;
  // 1. who wins fastest (mean turns of the games it won)
  const wt = rows.map((r) => { const t = results.filter((g) => g.winner != null && g.winner >= 0 && g.keys[g.winner] === r.key).map((g) => g.turns); return { key: r.key, n: t.length, m: t.length ? t.reduce((a, b) => a + b, 0) / t.length : null }; }).filter((x) => x.n >= 2);
  if (wt.length >= 2) { wt.sort((a, b) => a.m - b.m); if (wt[1].m - wt[0].m >= 0.5) out.push({ id: "fast", key: wt[0].key, a: wt[0].m, b: wt[1].m }); }
  // 2. most points on average, but not the most wins
  const vp = rows.slice().sort((a, b) => b.avgVp - a.avgVp);
  if (vp[0].key !== rows[0].key && vp[0].avgVp - rows[0].avgVp >= 0.2) out.push({ id: "points", key: vp[0].key, a: vp[0].avgVp, b: vp[0].p });
  // 3. close games: won by 1 point
  const close = results.filter((g) => g.winner != null && g.winner >= 0 && g.vp?.length > 1 && g.vp[g.winner] - Math.max(...g.vp.filter((_, s) => s !== g.winner)) <= 1).length;
  if (close / results.length >= 0.25) out.push({ id: "close", a: close, b: results.length });
  // 4. the first seat
  const ns = Math.max(...results.map((g) => g.keys.length));
  const s1 = results.filter((g) => g.winner === 0).length / results.length;
  if (results.length >= 20 && Math.abs(s1 - 1 / ns) >= 0.08) out.push({ id: "seat", a: s1, b: 1 / ns });
  // 5. the last bot; 6. the leader's points per game
  const L = rows[rows.length - 1];
  if (out.length < 3 && rows.length >= 3 && L.n >= 5) out.push({ id: "last", key: L.key, a: L.wins, b: L.n, c: L.avgVp });
  if (out.length < 2) out.push({ id: "avg", key: rows[0].key, a: rows[0].avgVp, b: rows[0].avgTurns });
  return out.slice(0, 3);
}
