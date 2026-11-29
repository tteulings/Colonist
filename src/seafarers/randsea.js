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
import { mulberry32, isSeaBoard, isMapBoard, mapName } from "../maps.js";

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

/** v2.0.6 the sea frames [columns, rows, weight] of the odd-r frame: tall (the v2.0.1 frame, plus a wider one), square-ish and wide; a style takes the frames with at least `min` hexes. */
const FRAMES = [[6, 10, 2], [6, 9, 1.5], [7, 10, 2], [7, 9, 3], [7, 8, 2.5], [8, 8, 2.5], [8, 7, 2.5]];
const MIN_FRAME = { home: 54, sister: 56, many: 60, far: 56 };
/** Frame shape by the frame's width / height in hex units. */
export const frameShape = (cols, rows) => { const a = ((cols + 0.5) * Math.sqrt(3)) / (1.5 * (rows - 1) + 2); return a < 0.86 ? "tall" : a < 1.15 ? "square" : "wide"; };
/** Where the home land sits in the frame: 3 x 3 places (column, row of thirds). */
const AT = { tl: [0, 0], t: [1, 0], tr: [2, 0], l: [0, 1], c: [1, 1], r: [2, 1], bl: [0, 2], b: [1, 2], br: [2, 2] };
const AT_W = {
  home: { tl: 1, t: 1, tr: 1, l: 1, c: 1, r: 1, bl: 1, b: 1, br: 1 },
  sister: { tl: 1, t: 1, tr: 1, l: 1, c: 0.8, r: 1, bl: 1, b: 1, br: 1 },
  many: { tl: 1, t: 1, tr: 1, l: 1, c: 1, r: 1, bl: 1, b: 1, br: 1 },
  far: { tl: 1.2, t: 1, tr: 1.2, l: 1, c: 0, r: 1, bl: 1.2, b: 1, br: 1.2 },
};
const wpick = (obj, rand) => { const ks = Object.keys(obj).filter((k) => obj[k] > 0); let x = rand() * ks.reduce((a, k) => a + obj[k], 0); for (const k of ks) { x -= obj[k]; if (x <= 0) return k; } return ks[ks.length - 1]; };
/** Which third of the frame (column, row, 0-2) the home land's middle is in: the 9-cell grid of the variety measure. */
export function randSeaHomeCell(cells) {
  const P = cells.map((c) => ({ x: c.q + c.r / 2, y: c.r * 0.866, i: c.i })), xs = P.map((p) => p.x), ys = P.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const h = P.filter((p) => p.i === 0), cx = h.reduce((a, p) => a + p.x, 0) / h.length, cy = h.reduce((a, p) => a + p.y, 0) / h.length, th = (v) => (v < 1 / 3 ? 0 : v < 2 / 3 ? 1 : 2);
  return [th((cx - x0) / (x1 - x0)), th((cy - y0) / (y1 - y0))];
}

/** The blobs of a style: n hexes each, `home` = part of the home land. Where they go is decided in build(). */
const SPECS = {
  home: (rand) => ({ blobs: [{ n: 19, home: 1 }, ...pick([[3, 3, 3], [4, 3, 2], [5, 2, 2], [3, 3, 2, 1], [4, 3, 1, 1]], rand).map((n) => ({ n }))] }),
  sister: (rand) => ({ blobs: [...pick([[10, 9], [7, 6, 6], [8, 6, 5]], rand).map((n) => ({ n, home: 1 })), ...pick([[5, 4], [3, 3, 3], [4, 3, 2], [3, 3, 2, 1]], rand).map((n) => ({ n }))] }),
  many: (rand) => ({ blobs: [{ n: 19, home: 1 }, ...pick([[2, 2, 2, 2, 2, 2], [3, 2, 2, 2, 1, 1, 1], [2, 2, 2, 2, 2, 1, 1], [2, 2, 2, 2, 1, 1, 1, 1]], rand).map((n) => ({ n }))] }),
  far: (rand) => ({ blobs: [{ n: 19, home: 1 }, ...pick([[5, 4], [3, 3, 3], [4, 3, 2], [6, 3]], rand).map((n) => ({ n, far: 1 }))] }),
};
// sister isles: where the medium islands sit round the cluster's middle, in hex widths (side by side, stacked, diagonal, triangle, line)
const SISTER_SHAPES = {
  2: [[[-2.2, 0], [2.2, 0]], [[0, -2], [0, 2]], [[-1.9, -1.7], [1.9, 1.7]], [[-2.4, -1], [2.4, 1]]],
  3: [[[0, -1.9], [-2.3, 1.4], [2.3, 1.4]], [[-3.9, 0], [0, 0], [3.9, 0]], [[0, -3.3], [0, 0], [0, 3.3]], [[-3.4, -2.6], [0, 0], [3.4, 2.6]], [[-2.2, -1.5], [2.2, -1.5], [0, 2.4]]],
};
const rot90 = (v, k) => { let [x, y] = v; for (let i = 0; i < k; i += 1) [x, y] = [-y * 1.1, x / 1.1]; return [x, y]; };

const FRAME_CACHE = new Map();
/** The cells of a frame (cached, read-only): { q, r, x, y (in hex widths), id, k, nbs }. */
function frameCells(cols, rows) {
  const key = cols + "x" + rows; if (FRAME_CACHE.has(key)) return FRAME_CACHE.get(key);
  const out = [], r0 = -(rows >> 1);
  for (let ri = 0; ri < rows; ri += 1) { const r = ri + r0; for (let col = 0; col < cols; col += 1) { const q = col - (cols >> 1) - (r - (r & 1)) / 2; out.push({ q, r, id: out.length, k: K(q, r), x: q + r / 2, y: r * 0.866, nbs: [] }); } }
  const by = new Map(out.map((c) => [c.k, c]));
  out.forEach((c) => { c.nbs = DIRS.map(([a, b]) => by.get(K(c.q + a, c.r + b))).filter(Boolean); });
  FRAME_CACHE.set(key, out); return out;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** The frame of a map (chosen once per map, so each size comes up as often as its weight says). */
const pickFrame = (style, rand) => { const fr = FRAMES.filter((f) => f[0] * f[1] >= MIN_FRAME[style]); return fr[+wpick(Object.fromEntries(fr.map((f, i) => [i, f[2]])), rand)]; };

/** One try at a map of a style: frame, home place, islands. Returns { frame, nb, island, islands, ... } or null. */
function build(style, rand, strict, [cols, rows]) {
  const spec = SPECS[style](rand), frame = frameCells(cols, rows), owner = new Int8Array(frame.length).fill(-1); // owner: cell id -> blob index
  const xs = frame.map((c) => c.x), ys = frame.map((c) => c.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const at = wpick(AT_W[style], rand), [ac, ar] = AT[at];
  const A = { x: ac === 0 ? x0 + 1.9 : ac === 2 ? x1 - 1.9 : (x0 + x1) / 2, y: ar === 0 ? y0 + 1.6 : ar === 2 ? y1 - 1.6 : (y0 + y1) / 2 };
  const clampIn = (p, m = 1.1) => ({ x: Math.min(x1 - m, Math.max(x0 + m, p.x)), y: Math.min(y1 - m * 0.9, Math.max(y0 + m * 0.9, p.y)) });
  const ok = (c, bi) => owner[c.id] < 0 && c.nbs.every((n) => owner[n.id] < 0 || owner[n.id] === bi);
  const grow = (bi, target) => { // a blob of n hexes round the target: the hexes nearest the target are favoured
    const b = spec.blobs[bi]; let s = null, sd = Infinity;
    for (const c of frame) if (ok(c, bi)) { const d = dist(c, target) + rand() * 0.6; if (d < sd) { sd = d; s = c; } }
    if (!s) return false;
    const cells = [s]; owner[s.id] = bi;
    const R0 = Math.sqrt((b.n * 0.866) / Math.PI);
    while (cells.length < b.n) {
      const cand = new Map();
      cells.forEach((c) => c.nbs.forEach((n) => { if (ok(n, bi)) cand.set(n.id, [n, (cand.get(n.id)?.[1] || 0) + 1]); }));
      const list = [...cand.values()]; if (!list.length) return false;
      const w = list.map((x) => (x[1] === 1 ? 1 : x[1] === 2 ? 4 : 7) * Math.exp(-Math.max(0, dist(x[0], target) - R0) / 0.9));
      let x = rand() * w.reduce((a, c) => a + c, 0), pk = list[list.length - 1][0];
      for (let i = 0; i < list.length; i += 1) { x -= w[i]; if (x <= 0) { pk = list[i][0]; break; } }
      cells.push(pk); owner[pk.id] = bi;
    }
    return true;
  };
  const cellsOf = (pred) => frame.filter((c) => owner[c.id] >= 0 && pred(owner[c.id]));
  const mid = (L) => ({ x: L.reduce((a, c) => a + c.x, 0) / L.length, y: L.reduce((a, c) => a + c.y, 0) / L.length });
  const homeIdx = spec.blobs.map((b, i) => (b.home ? i : -1)).filter((i) => i >= 0);
  // the home land
  if (style === "sister") {
    const shape = pick(SISTER_SHAPES[homeIdx.length], rand), k = Math.floor(rand() * 4), mir = rand() < 0.5 ? -1 : 1, order = shuffled(homeIdx, rand).sort((a, b) => spec.blobs[b].n - spec.blobs[a].n);
    // (the biggest island takes a random place of the pattern)
    const spots = shuffled(shape, rand);
    for (let j = 0; j < homeIdx.length; j += 1) { const v = rot90(spots[j], k), t = clampIn({ x: A.x + v[0] * mir, y: A.y + v[1] }, 1.5); if (!grow(order[j], t)) return null; }
  } else if (!grow(homeIdx[0], A)) return null;
  const hexes = cellsOf((bi) => spec.blobs[bi].home), homeC = mid(hexes);
  const dHome = (c) => { let m = 9; for (const h of hexes) { const d = dist(c, h); if (d < m) m = d; } return m; };
  const outerIdx = spec.blobs.map((b, i) => (b.home ? -1 : i)).filter((i) => i >= 0), placed = []; // placed: the cells of the outer islands so far
  const dOther = (c, bi) => { let m = 9; for (const o of placed) if (owner[o.id] !== bi) { const d = dist(c, o); if (d < m) m = d; } return m; };
  let C = null; // far shores: the middle of the far cluster
  if (style === "far") {
    const cand = frame.filter((c) => ok(c, -1) && dHome(c) >= 4.4).sort((a, c) => dist(c, homeC) - dist(a, homeC));
    if (!cand.length) return null;
    C = cand[Math.floor(rand() * Math.min(cand.length, Math.max(3, cand.length * 0.15)))];
  }
  const mode = style === "home" ? pick(["ring", "ring", "chain"], rand) : style;
  let prev = null;
  for (const bi of outerIdx) {
    const free = frame.filter((c) => ok(c, bi)); if (!free.length) return null;
    let sc;
    if (style === "far") sc = (c) => (dHome(c) < 3.1 || dist(c, C) > 3.6 ? -9 : Math.min(dOther(c, bi), 3.2) * 0.9 - dist(c, C) * 0.35 + rand() * 1.3);
    else if (mode === "chain" && prev) { const d = Math.atan2(prev.y - homeC.y, prev.x - homeC.x) + (rand() - 0.5) * 1.3, t = clampIn({ x: prev.x + Math.cos(d) * 3.5, y: prev.y + Math.sin(d) * 3.5 }, 1); sc = (c) => -dist(c, t) + rand() * 0.5; }
    else if (style === "many") sc = (c) => Math.min(dOther(c, bi), 3) * 1.1 + rand() * 1.3 - (dHome(c) > 6.5 ? 1 : 0);
    else sc = (c) => -Math.abs(dHome(c) - 3.2) * 1.0 + Math.min(dOther(c, bi), 3.4) * 0.9 + rand() * 1.4 - (dHome(c) > 5.2 ? 2 : 0);
    let best = free[0], bs = -Infinity; free.forEach((c) => { const s = sc(c); if (s > bs) { bs = s; best = c; } });
    if (bs <= -9) return null;
    if (!grow(bi, best)) return null;
    const mine = cellsOf((o) => o === bi); placed.push(...mine); prev = mid(mine);
  }
  let nx = 1; const id = spec.blobs.map((b) => (b.home ? 0 : nx++));
  const P = { frame, nb: (c) => c.nbs, island: new Map(frame.filter((c) => owner[c.id] >= 0).map((c) => [c.k, id[owner[c.id]]])), islands: nx - 1, cols, rows, at };
  if (!seaConnected(P)) return null;
  if (strict) { const cc = randSeaHomeCell(frame.map((c) => ({ q: c.q, r: c.r, i: P.island.has(c.k) ? P.island.get(c.k) : -1 }))); if (cc[0] !== ac || cc[1] !== ar) return null; }
  if (style === "far" && Math.min(...placed.map(dHome)) < 3.1) return null; // the far cluster is a real stretch of open sea from home
  return P;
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
/** The whole map of a seed: { style, cells, rows, cols, shape, at } (the same seed always gives the same map). The style is the seed's first draw (as in v2.0.1: a saved game keeps its label). */
export function randSeaMap(seed) {
  seed = seed >>> 0;
  if (memo.has(seed)) return memo.get(seed);
  const rand = mulberry32(seed), want = SEA_STYLES[Math.floor(rand() * SEA_STYLES.length)];
  let out = null;
  for (const style of [want, "home"]) {
    let fr = pickFrame(style, rand);
    for (let a = 0; a < 3000 && !out; a += 1) {
      if (a && a % 400 === 0) fr = pickFrame(style, rand); // (a frame that will not take the style: another one)
      const P = build(style, rand, a % 400 < 300, fr);
      if (!P) continue;
      const cells = P.frame.map((c) => ({ q: c.q, r: c.r, i: P.island.has(K(c.q, c.r)) ? P.island.get(K(c.q, c.r)) : -1 }));
      const home = cells.filter((c) => c.i === 0), outer = cells.filter((c) => c.i > 0), ht = homeTiles(home, rand), ot = outerTiles(outer, P.island, rand);
      cells.forEach((c) => { const t = ht.get(K(c.q, c.r)) || ot.get(K(c.q, c.r)); if (t) { c.res = t.res; c.n = t.n; } });
      if (startSpots(cells) < 12) continue;
      // the pirate: open sea (no land next to it), else any sea hex away from the home land
      const open = P.frame.filter((f) => !P.island.has(f.k) && f.nbs.every((n) => !P.island.has(n.k))).map((f) => cells[f.id]);
      const far = P.frame.filter((f) => !P.island.has(f.k) && f.nbs.every((n) => P.island.get(n.k) !== 0)).map((f) => cells[f.id]);
      const pc = pick(open.length ? open : far.length ? far : cells.filter((c) => c.i < 0), rand); pc.p = 1;
      out = { style, cells, rows: P.rows, cols: P.cols, shape: frameShape(P.cols, P.rows), at: P.at, islands: P.islands };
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
