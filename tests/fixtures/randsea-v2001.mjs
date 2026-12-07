// v2.0.1 Random Seafarers: a seeded archipelago in the Seafarers ruleset. Pure data (no DOM): the engine, bots and rules are the fixed scenario's; only the map differs.
//
// The seed picks one of four STYLES (our own designs), then every hex of the 6-column sea frame (9 or 10 rows, the same odd-r frame the fixed scenario uses):
//   home    one large home island with a few small islands round it
//   sister  two or three medium islands make up the home land (the game starts on all of them, so players spread out), plus a few small islands
//   many    a home island and a scattered archipelago of many little islands
//   far     a home island and, across a wide stretch of open sea, a cluster of islands
// Rules kept from the scenario: 19 home hexes (4 forest, 3 hills, 4 pasture, 4 fields, 3 mountains, 1 desert) with the 18 number tokens, small islands of
// gold / fields / hills / mountains / pasture / forest (9 hexes with the red numbers 2-11; 12 on the "many" style), 6 and 8 never side by side, gold fields on
// different islands, every island is separated from the others by sea (no two lands touch), the sea is one piece (every island can be reached by ship),
// the pirate starts on open sea. Home island = island id 0 (set-up and no island bonus there); the other islands are 1, 2, ... (+2 points for the first settlement).
// A cell is { q, r, i, res, n, p }: i = island id (0 home, -1 sea), res/n = tile, p = the pirate's start hex.
import { mulberry32, isSeaBoard, isMapBoard, mapName } from "../../src/sim/index.js";

export const SEA_STYLES = ["home", "sister", "many", "far"];
export const SEA_STYLE_NAME = { home: "Home island", sister: "Sister isles", many: "Many isles", far: "Far shores" };
export const SEA_STYLE_NL = { home: "Thuiseiland", sister: "Zusje-eilanden", many: "Veel eilandjes", far: "Verre kusten" };
const ISLE_NAMES = ["Gull Isle", "Reed Isle", "Cove Isle", "Tern Isle", "Salt Isle", "Kelp Isle", "Dune Isle", "Fog Isle", "Lark Isle", "Moss Isle", "Pearl Isle", "Drift Isle", "Heron Isle"];

const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const K = (q, r) => `${q},${r}`;
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);
const shuffled = (list, rand) => { const a = [...list]; for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (list, rand) => list[Math.floor(rand() * list.length)];

const HOME_POOL = [...Array(4).fill("wood"), ...Array(3).fill("brick"), ...Array(4).fill("sheep"), ...Array(4).fill("wheat"), ...Array(3).fill("ore")];
const HOME_NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
const OUT = {
  9: { pool: ["gold", "gold", "wheat", "brick", "brick", "ore", "ore", "sheep", "wood"], numbers: [2, 3, 4, 5, 6, 8, 9, 10, 11] },
  12: { pool: ["gold", "gold", "gold", "wheat", "wheat", "brick", "brick", "ore", "ore", "sheep", "sheep", "wood"], numbers: [2, 3, 3, 4, 5, 6, 8, 9, 9, 10, 10, 11] },
};

/** The blobs of a style: n hexes each, `home` = part of the home land, rows = allowed rows (before a flip). */
const SPECS = {
  home: (rand) => ({ rows: 9, blobs: [{ n: 19, home: 1, rows: [0, 5] }, ...pick([[3, 3, 3], [4, 3, 2], [5, 2, 2], [3, 3, 2, 1], [4, 3, 1, 1]], rand).map((n) => ({ n }))] }),
  sister: (rand) => ({ rows: 10, blobs: [...pick([[10, 9], [7, 6, 6], [8, 6, 5]], rand).map((n) => ({ n, home: 1 })), ...pick([[5, 4], [3, 3, 3], [4, 3, 2], [3, 3, 2, 1]], rand).map((n) => ({ n }))] }),
  many: (rand) => ({ rows: 10, blobs: [{ n: 19, home: 1, rows: [0, 6] }, ...pick([[2, 2, 2, 2, 2, 2], [3, 2, 2, 2, 1, 1, 1], [2, 2, 2, 2, 2, 1, 1], [2, 2, 2, 2, 1, 1, 1, 1]], rand).map((n) => ({ n }))] }),
  far: (rand) => ({ rows: 10, blobs: [{ n: 19, home: 1, rows: [0, 4] }, ...pick([[5, 4], [3, 3, 3], [4, 3, 2], [6, 3]], rand).map((n) => ({ n, rows: [7, 9] }))] }),
};

function frameCells(rows) {
  const out = [];
  for (let ri = 0; ri < rows; ri += 1) { const r = ri - 3; for (let col = 0; col < 6; col += 1) out.push({ q: col - 3 - (r - (r & 1)) / 2, r, ri }); }
  return out;
}

/** Place the blobs; returns { cells, island } or null. */
function place(spec, rand, flip) {
  const frame = frameCells(spec.rows), by = new Map(frame.map((c) => [K(c.q, c.r), c]));
  const nb = (c) => DIRS.map(([a, b]) => by.get(K(c.q + a, c.r + b))).filter(Boolean);
  const owner = new Map(); // cell key -> blob index
  const inRows = (c, b) => { if (!b.rows) return true; const [lo, hi] = flip ? [spec.rows - 1 - b.rows[1], spec.rows - 1 - b.rows[0]] : b.rows; return c.ri >= lo && c.ri <= hi; };
  const ok = (c, bi) => { const k = K(c.q, c.r); return !owner.has(k) && inRows(c, spec.blobs[bi]) && nb(c).every((n) => !owner.has(K(n.q, n.r)) || owner.get(K(n.q, n.r)) === bi); };
  for (let bi = 0; bi < spec.blobs.length; bi += 1) {
    const b = spec.blobs[bi], seeds = frame.filter((c) => ok(c, bi));
    if (!seeds.length) return null;
    const s = pick(seeds, rand), cells = [s]; owner.set(K(s.q, s.r), bi);
    while (cells.length < b.n) {
      const cand = new Map();
      cells.forEach((c) => nb(c).forEach((n) => { const k = K(n.q, n.r); if (ok(n, bi)) cand.set(k, [n, (cand.get(k)?.[1] || 0) + 1]); }));
      const list = [...cand.values()]; if (!list.length) return null;
      const w = list.map((x) => (x[1] === 1 ? 1 : x[1] === 2 ? 4 : 7));
      let x = rand() * w.reduce((a, c) => a + c, 0), pk = list[list.length - 1][0];
      for (let i = 0; i < list.length; i += 1) { x -= w[i]; if (x <= 0) { pk = list[i][0]; break; } }
      cells.push(pk); owner.set(K(pk.q, pk.r), bi);
    }
  }
  // island ids: all home blobs are 0, the others 1.. in blob order
  let next = 1; const id = spec.blobs.map((b) => (b.home ? 0 : next++));
  return { frame, by, nb, island: new Map([...owner].map(([k, bi]) => [k, id[bi]])), blob: owner, islands: next - 1 };
}

/** Is the sea (every frame cell without land) one piece? */
function seaConnected(P) {
  const sea = P.frame.filter((c) => !P.island.has(K(c.q, c.r)));
  if (!sea.length) return false;
  const seen = new Set([K(sea[0].q, sea[0].r)]), st = [sea[0]];
  while (st.length) { const c = st.pop(); P.nb(c).forEach((n) => { const k = K(n.q, n.r); if (!P.island.has(k) && !seen.has(k)) { seen.add(k); st.push(n); } }); }
  return seen.size === sea.length;
}

/** How many settlements of the home land can stand side by side under the distance rule (greedy, on corners that touch a hex that pays). */
export function startSpots(cells, isHome = (c) => c.i === 0 && c.res !== "desert") {
  const land = new Set(cells.filter((c) => c.i >= 0).map((c) => K(c.q, c.r)));
  const corners = new Map(); // corner key -> { hexes }
  cells.filter(isHome).forEach((c) => DIRS.forEach((d, i) => {
    const e = DIRS[(i + 1) % 6], ks = [K(c.q, c.r), K(c.q + d[0], c.r + d[1]), K(c.q + e[0], c.r + e[1])].sort();
    const ck = ks.join("|"); if (!corners.has(ck)) corners.set(ck, { ks, n: 0 }); corners.get(ck).n += 1;
  }));
  const pair = new Map(); // two corners are neighbours when they share two hexes (one edge)
  corners.forEach((v, ck) => { [[0, 1], [0, 2], [1, 2]].forEach(([a, b]) => { const pk = v.ks[a] + "~" + v.ks[b]; if (!pair.has(pk)) pair.set(pk, []); pair.get(pk).push(ck); }); });
  const adj = new Map([...corners.keys()].map((k) => [k, new Set()]));
  pair.forEach((list) => list.forEach((a) => list.forEach((b) => { if (a !== b) adj.get(a).add(b); })));
  const order = [...corners.entries()].filter(([, v]) => v.ks.some((k) => land.has(k))).sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)).map(([k]) => k);
  const taken = new Set(); let n = 0;
  order.forEach((k) => { if ([...adj.get(k)].some((o) => taken.has(o))) return; taken.add(k); n += 1; });
  return n;
}

function homeTiles(home, rand) {
  const set = new Set(home.map((c) => K(c.q, c.r))), nbs = new Map(home.map((c) => [K(c.q, c.r), DIRS.map(([a, b]) => K(c.q + a, c.r + b)).filter((k) => set.has(k))]));
  const keys = home.map((c) => K(c.q, c.r)), des = pick(keys, rand), slots = keys.filter((k) => k !== des);
  let best = null;
  for (let a = 0; a < 600; a += 1) {
    const pool = shuffled(HOME_POOL, rand), res = new Map([[des, "desert"]]); slots.forEach((k, i) => res.set(k, pool[i])); best = res;
    if (slots.every((k) => nbs.get(k).filter((j) => res.get(j) === res.get(k)).length < 2)) break;
  }
  const num = placeNumbers(slots, nbs, HOME_NUMBERS, rand);
  return new Map(keys.map((k) => [k, { res: best.get(k), n: best.get(k) === "desert" ? null : num.get(k) }]));
}
/** Numbers by shuffle and swaps: no 6 or 8 next to another 6 or 8. */
function placeNumbers(keys, nbs, numbers, rand) {
  let assign = new Map(), bad = Infinity;
  for (let a = 0; a < 400 && bad > 0; a += 1) {
    const list = shuffled(numbers, rand), m = new Map(keys.map((k, i) => [k, list[i]]));
    const b = keys.filter((k) => pips(m.get(k)) === 5 && nbs.get(k).some((j) => pips(m.get(j)) === 5)).length;
    if (b < bad) { bad = b; assign = m; }
  }
  return assign;
}
function outerTiles(outer, island, rand) {
  const O = OUT[outer.length] || OUT[9], keys = outer.map((c) => K(c.q, c.r)), set = new Set(keys);
  const nbs = new Map(outer.map((c) => [K(c.q, c.r), DIRS.map(([a, b]) => K(c.q + a, c.r + b)).filter((k) => set.has(k))]));
  let best = null;
  for (let a = 0; a < 600; a += 1) {
    const pool = shuffled(O.pool, rand), res = new Map(keys.map((k, i) => [k, pool[i]]));
    const gold = keys.filter((k) => res.get(k) === "gold").map((k) => island.get(k));
    best = res; if (new Set(gold).size === gold.length) break;
  }
  const num = placeNumbers(keys, nbs, O.numbers, rand);
  return new Map(keys.map((k) => [k, { res: best.get(k), n: num.get(k) }]));
}

const memo = new Map();
/** The whole map of a seed: { style, cells, rows } (the same seed always gives the same map). */
export function randSeaMap(seed) {
  seed = seed >>> 0;
  if (memo.has(seed)) return memo.get(seed);
  const rand = mulberry32(seed), want = SEA_STYLES[Math.floor(rand() * SEA_STYLES.length)];
  let out = null;
  for (const style of [want, "home"]) {
    for (let a = 0; a < 4000 && !out; a += 1) {
      const spec = SPECS[style](rand), flip = rand() < 0.5, P = place(spec, rand, flip);
      if (!P || !seaConnected(P)) continue;
      const cells = P.frame.map((c) => ({ q: c.q, r: c.r, i: P.island.has(K(c.q, c.r)) ? P.island.get(K(c.q, c.r)) : -1 }));
      const home = cells.filter((c) => c.i === 0), outer = cells.filter((c) => c.i > 0), ht = homeTiles(home, rand), ot = outerTiles(outer, P.island, rand);
      cells.forEach((c) => { const t = ht.get(K(c.q, c.r)) || ot.get(K(c.q, c.r)); if (t) { c.res = t.res; c.n = t.n; } });
      if (startSpots(cells) < 12) continue;
      // the pirate: open sea (no land next to it), else any sea hex away from the home land
      const open = cells.filter((c) => c.i < 0 && P.nb(c).every((n) => !P.island.has(K(n.q, n.r))));
      const far = cells.filter((c) => c.i < 0 && P.nb(c).every((n) => P.island.get(K(n.q, n.r)) !== 0));
      const pc = pick(open.length ? open : far.length ? far : cells.filter((c) => c.i < 0), rand); pc.p = 1;
      out = { style, cells, rows: spec.rows, islands: P.islands };
    }
    if (out) break;
  }
  if (memo.size > 64) memo.clear();
  memo.set(seed, out);
  return out;
}
export const randSeaStyle = (seed) => randSeaMap(seed).style;
/** Island names ("Gull Isle", ...) of a seed: index = island id (0 = the home land). */
export function randSeaIslandName(seed, id) {
  if (!id) return "the home island";
  const order = shuffled(ISLE_NAMES, mulberry32((seed >>> 0) ^ 0x5ea15));
  return order[(id - 1) % order.length];
}

/** The list createBoardGeometry takes: one entry per hex of the frame. */
export function randSeaLayout(cells) {
  return cells.map((c) => ({ q: c.q, r: c.r, kind: c.i === 0 ? "L" : c.i > 0 ? "I" : "s", key: K(c.q, c.r), island: c.i >= 0 ? c.i : null }));
}
/** What a save keeps of the map (tiles are saved with the hexes). */
export const randSeaSave = (cells) => cells.map((c) => ({ q: c.q, r: c.r, i: c.i, ...(c.p ? { p: 1 } : {}) }));

/** The kind line of a past game ("Classic", "Rush · Lake", "Seafarers", "Seafarers · Random · Many isles") from its meta { mode, board, sty }. */
export const boardKind = (m) => (isSeaBoard(m.board) ? "Seafarers" : m.mode === "rush" ? "Rush" : "Classic") + (isMapBoard(m.board) ? " · " + mapName(m.board) : m.board === "randsea" ? " · Random" + (SEA_STYLE_NAME[m.sty] ? " · " + SEA_STYLE_NAME[m.sty] : "") : "");
