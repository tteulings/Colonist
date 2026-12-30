// The engine's value model at the leaves: every seat's win chance. The default is the review's gbm (odds/leaf-gbm.js), the same features and trees computed
// faster (static board tables, typed arrays, the trees in one packed array): tests/engine-value.mjs holds it equal to gbmProbs. Classic boards only.
// Replaceable: the search takes any function (g) -> [win chance per seat] as its `leaf`.
import { GBM_MODEL } from "../odds/leaf-gbm-model.js";
import { PIPS, RESOURCES as RES } from "../core/constants.js";
import { REL_BASE, BASE_NAMES } from "../odds/leaf-gbm.js";

const boards = new WeakMap();
/** Static tables of a board: per node its producing hexes [resource index, chance, hex id], neighbours, roads out. */
export function boardTables(g) {
  const G = g.geometry; let B = boards.get(G);
  if (B) return B;
  B = {
    prod: G.nodes.map((n) => n.adjacentHexes.map((h) => G.hexes[h]).filter((h) => h.number && h.resource !== "desert" && RES.includes(h.resource)).map((h) => [RES.indexOf(h.resource), (PIPS[h.number] || 0) / 36, h.id])),
    nb: G.nodes.map((n) => [...n.neighbors]),
    out: G.nodes.map((n) => n.edgeIds.map((e) => [e, G.edges[e].nodes[0] === n.id ? G.edges[e].nodes[1] : G.edges[e].nodes[0]])),
    ends: G.edges.map((e) => [e.nodes[0], e.nodes[1]]),
    ports: G.nodes.map((n) => [...(n.ports || [])]),
    mark: new Int32Array(G.nodes.length), tick: 0,
  };
  boards.set(G, B);
  return B;
}
const NB = BASE_NAMES.length, NF = NB + 7 + 2 * REL_BASE.length, REL = REL_BASE.map((n) => BASE_NAMES.indexOf(n));
// The trees laid out for speed: a leaf points at itself, so every walk of a tree takes its full depth without a test for the end.
const pack = (M) => ({ M, lin: M.lin ? Float64Array.from(M.lin) : null, b: M.b || 0, sets: new Map(), runs: new Map() });
// The first Q trees, small enough to stay in the processor's cache. Per feature the splits in order (th) and whose they are (tr); a node holds the place of its split in
// that order, a position the number of splits below its value (at): value > split exactly when at > place. So walks compare whole numbers, with the same outcome.
const makeSet = ({ M }, Q) => {
  const end = Q < M.root.length ? M.root[Q] : M.f.length, by = Array.from({ length: NF }, () => []), code = new Int32Array(end), kid = new Uint16Array(2 * end), depth = new Int32Array(Q);
  if (M.f.length > 65535) throw new Error("engine-value: too many nodes");
  for (let q = 0; q < Q; q++) for (let i = M.root[q], e = q + 1 < M.root.length ? M.root[q + 1] : M.f.length; i < e; i++) if (M.f[i] >= 0) by[M.f[i]].push([M.t[i], q, i]);
  for (let f = 0; f < NF; f++) { const l = by[f].sort((a, b) => a[0] - b[0]); let at = 0; l.forEach((x, k) => { if (k && x[0] !== l[k - 1][0]) at = k; code[x[2]] = (at << 7) | f; }); }
  for (let i = 0; i < end; i++) if (M.f[i] >= 0) { kid[2 * i] = i + 1; kid[2 * i + 1] = M.r[i]; } else kid[2 * i] = kid[2 * i + 1] = i;
  const deep = (i) => (M.f[i] < 0 ? 0 : 1 + Math.max(deep(i + 1), deep(M.r[i])));
  for (let q = 0; q < Q; q++) depth[q] = deep(M.root[q]);
  return { th: by.map((l) => Float64Array.from(l, (x) => x[0])), tr: by.map((l) => Int32Array.from(l, (x) => x[1])), code, kid, depth, out: Float64Array.from(M.t.slice(0, end)), root: Int32Array.from(M.root.slice(0, Q)) };
};
// Positions valued one after the other differ in a few features. Per seat the last row of features and what every tree gave on it are kept; only trees with a
// split BETWEEN the old and the new number of a feature are walked again. The trees are added up in the same order as ever, so the sum is the same to the last bit.
const makeRun = (M, Q) => { let S = M.sets.get(Q); if (!S) M.sets.set(Q, (S = makeSet(M, Q)));
  return { ...S, x: new Float64Array(6 * NF), at: new Int32Array(6 * NF), o: new Float64Array(6 * Q), has: new Uint8Array(6), mark: new Int32Array(Q), tick: 0, list: new Int32Array(Q) }; };
const MODEL = pack(GBM_MODEL);
const X = new Float64Array(6 * NF), inc = new Float64Array(5), full = new Float64Array(5), hand = new Int32Array(5), rate = new Int32Array(5), miss = new Int32Array(4);
const COST = [[1, 1, 0, 0, 0], [0, 0, 1, 1, 1], [0, 0, 0, 2, 3], [1, 1, 1, 1, 0]]; // road, card, city, settlement (wood brick sheep wheat ore)

function base(g, B, p, at, tLeft, lim) {
  const N = g.geometry.nodes, E = g.geometry.edges, P = g.players, n = P.length, id = p.id, robber = g.robberHexId;
  inc.fill(0); full.fill(0); rate.fill(4);
  const add = (nd, amt) => {
    for (const h of B.prod[nd]) { const v = h[1] * amt; full[h[0]] += v; if (h[2] !== robber) inc[h[0]] += v; }
    for (const t of B.ports[nd]) if (t === "any") { for (let i = 0; i < 5; i++) if (rate[i] > 3) rate[i] = 3; } else { const i = RES.indexOf(t); if (i >= 0) rate[i] = 2; }
  };
  for (const nd of p.settlements) add(nd, 1);
  for (const nd of p.cities) add(nd, 2);
  let incTot = 0, fullTot = 0, h = 0;
  const R = p.resources; hand[0] = R.wood; hand[1] = R.brick; hand[2] = R.sheep; hand[3] = R.wheat; hand[4] = R.ore;
  for (let i = 0; i < 5; i++) { incTot += inc[i]; fullTot += full[i]; h += hand[i]; }
  let ports2 = 0, p2m = 0, p3 = 0; for (let i = 0; i < 5; i++) if (rate[i] === 2) { ports2++; p2m += inc[i]; } else if (rate[i] === 3) p3 = 1;
  // free building spots 0 / 1 / 2 roads away
  const mark = B.mark, t = ++B.tick; let front = [], c0 = 0, c1 = 0, c2 = 0;
  const seen = (nd) => { if (mark[nd] === t) return false; mark[nd] = t; front.push(nd); return true; };
  for (const nd of p.settlements) seen(nd); for (const nd of p.cities) seen(nd);
  for (const e of p.roads) { seen(B.ends[e][0]); seen(B.ends[e][1]); }
  const spot = (nd) => { if (N[nd].owner != null) return 0; for (const m of B.nb[nd]) if (N[m].owner != null) return 0; return 1; };
  for (const nd of front) c0 += spot(nd);
  for (let d = 1; d <= 2; d++) {
    const prev = front; front = [];
    for (const nd of prev) for (const [e, m] of B.out[nd]) { const o = E[e].owner; if (o != null && o !== id) continue; if (mark[m] === t || (N[m].owner != null && N[m].owner !== id)) continue; seen(m); if (d === 1) c1 += spot(m); else c2 += spot(m); }
  }
  let maxKn = 0, maxRd = 4; for (let i = 0; i < n; i++) if (i !== id) { if (P[i].knightsPlayed > maxKn) maxKn = P[i].knightsPlayed; if (P[i].longestRoadLength > maxRd) maxRd = P[i].longestRoadLength; }
  for (let k = 0; k < 4; k++) { let a = 0; for (let i = 0; i < 5; i++) if (COST[k][i] > hand[i]) a += COST[k][i] - hand[i]; miss[k] = a; }
  const target = [1, 1, p.settlements.size > 0, c0 + c1 > 0];
  const aRoad = miss[0] ? 0 : 1, aSett = !miss[3] && c0 > 0 ? 1 : 0, aCity = !miss[2] && target[2] ? 1 : 0, aDev = !miss[1] && g.devDeck.length > 0 ? 1 : 0, affN = aRoad + aSett + aCity + aDev;
  let useful = 0, conv = 0, near = 99;
  for (let i = 0; i < 5; i++) { let need = 0; for (let k = 0; k < 4; k++) if (target[k] && COST[k][i] > need) need = COST[k][i]; useful += Math.min(hand[i], need); conv += Math.floor(Math.max(0, hand[i] - need) / rate[i]); }
  for (let k = 0; k < 4; k++) if (target[k] && miss[k] < near) near = miss[k];
  conv = Math.min(4, conv);
  const D = p.devCards, W = p.newDevCards, kh = D.knight + W.knight, rb = D.roadBuilding + W.roadBuilding, yp = D.yearOfPlenty + W.yearOfPlenty, mo = D.monopoly + W.monopoly, vp = p.victoryPoints, kn = p.knightsPlayed, rl = p.longestRoadLength;
  let div = 0; for (let i = 0; i < 5; i++) if (inc[i] > 0.02) div++;
  const m4 = (x) => (x < 4 ? x : 4);
  let i = at; const put = (v) => { X[i++] = v; };
  put(vp); put((vp * vp) / 10); put(incTot); put((incTot * tLeft) / 4); for (let k = 0; k < 5; k++) put(inc[k]);
  put(Math.min(h, 9) / 4); put(h > lim ? 1 : 0); put(kh + rb + yp + mo); put(kh); put(rb + yp); put(mo); put(p.devVictoryPoints); put(kn); put(g.largestArmyHolder === id ? 1 : 0); put(Math.max(-3, Math.min(3, kn - maxKn)));
  put(rl / 2); put(g.longestRoadHolder === id ? 1 : 0); put(Math.max(-4, Math.min(4, rl - maxRd))); put(ports2); put(p2m); put(p3); put(m4(c0)); put(m4(c1)); put(m4(c2)); put(div); put(5 - div);
  put(fullTot - incTot); put(p.cities.size); put(p.settlements.size); put(p.roads.size);
  put(aRoad); put(aSett); put(aCity); put(aDev); put(affN); put(Math.min(6, near)); put(useful / 4); put(Math.min(8, h - useful) / 4); put(conv); put(Math.max(0, 5 - rl)); put((affN * tLeft) / 8); put(m4(c1) * aRoad);
}
/** Every seat's win chance (gbmProbs of odds/leaf-gbm.js). trees: only the first so many of the 500 trees (an approximation, for ordering options). */
export const gbmLeaf = (g, trees, slot) => value(g, trees, MODEL, slot);
/** The same with another model of the same 73 features (scripts/engine-learn-train.mjs): the engine's `leaf` option. */
export const makeLeaf = (model) => { const M = pack(model); return (g, trees, slot) => value(g, trees, M, slot); };
function value(g, trees = Infinity, M, slot = 0) { // slot: positions of one kind (the end of the own turn, the leaves) keep their own last row; never another value
  const P = g.players, n = P.length;
  if (g.winner) return P.map((p) => (p.id === g.winner.id ? 1 : 0));
  const B = boardTables(g);
  let lead = 0; for (let i = 0; i < n; i++) if (P[i].victoryPoints > lead) lead = P[i].victoryPoints;
  const tLeft = Math.max(2, Math.min(16, (g.winPoints - lead) * 2.2)), lim = (g.settings && g.settings.discardLimit) || 7, cur = g.currentPlayerIndex | 0;
  for (let i = 0; i < n; i++) base(g, B, P[i], i * NF, tLeft, lim);
  const sc = new Array(n), { lin, b } = M; let mx = -1e9;
  for (let i = 0; i < n; i++) {
    const o = i * NF; let k = o + NB;
    X[k++] = n; X[k++] = Math.min(40, g.turn || 0); X[k++] = lead; X[k++] = i === cur ? 1 : 0; X[k++] = (i - cur + n) % n; X[k++] = g.devDeck.length; X[k++] = Math.max(0, X[o + 19] * 2 - 4);
    for (const f of REL) { let s = 0, m = -1e9; for (let j = 0; j < n; j++) if (j !== i) { const x = X[j * NF + f]; s += x; if (x > m) m = x; } X[k++] = X[o + f] - s / (n - 1); X[k++] = X[o + f] - m; }
    let s = b; if (lin) for (let q = 0; q < lin.length; q++) s += lin[q] * X[o + q];
    sc[i] = s;
  }
  const Q = Math.min(M.M.root.length, trees); const rk = Q + slot * 65536; let run = M.runs.get(rk); if (!run) M.runs.set(rk, (run = makeRun(M, Q)));
  const { th, tr, code, kid, out, depth, root, x: was, at, o: O, has, mark, list } = run;
  for (let i = 0; i < n; i++) {
    const o = i * NF, oq = i * Q, all = !has[i]; let s = sc[i], c = 0, z = 0; const t = ++run.tick;
    for (let f = 0; f < NF; f++) {
      const x = X[o + f]; if (!all && x === was[o + f]) continue;
      const T = th[f], R = tr[f], a0 = all ? 0 : at[o + f]; let a = a0; // a: how many splits of this feature lie below x (x > split: to the right)
      while (a < T.length && x > T[a]) { const q = R[a++]; if (mark[q] !== t) { mark[q] = t; list[c++] = q; } }
      if (a === a0) while (a > 0 && !(x > T[a - 1])) { const q = R[--a]; if (mark[q] !== t) { mark[q] = t; list[c++] = q; } }
      was[o + f] = x; at[o + f] = a;
    }
    if (all) { has[i] = 1; for (c = 0; c < Q; c++) list[c] = c; }
    let j = 0; // four trees side by side: the processor waits for one while it reads the next (a walk that is at its leaf stays there)
    for (; j + 3 < c; j += 4) {
      const qa = list[j], qb = list[j + 1], qc = list[j + 2], qd = list[j + 3]; let na = root[qa], nb = root[qb], nc = root[qc], nd = root[qd];
      for (let d = Math.max(depth[qa], depth[qb], depth[qc], depth[qd]); d > 0; d--) {
        na = kid[2 * na + Number(at[o + ((z = code[na]) & 127)] > z >> 7)]; nb = kid[2 * nb + Number(at[o + ((z = code[nb]) & 127)] > z >> 7)]; nc = kid[2 * nc + Number(at[o + ((z = code[nc]) & 127)] > z >> 7)]; nd = kid[2 * nd + Number(at[o + ((z = code[nd]) & 127)] > z >> 7)];
      }
      O[oq + qa] = out[na]; O[oq + qb] = out[nb]; O[oq + qc] = out[nc]; O[oq + qd] = out[nd];
    }
    for (; j < c; j++) { const q = list[j]; let nd = root[q]; for (let d = depth[q]; d > 0; d--) nd = kid[2 * nd + Number(at[o + ((z = code[nd]) & 127)] > z >> 7)]; O[oq + q] = out[nd]; }
    for (let q = 0; q < Q; q++) s += O[oq + q];
    sc[i] = s; if (s > mx) mx = s;
  }
  let z = 0; for (let i = 0; i < n; i++) { sc[i] = Math.exp(sc[i] - mx); z += sc[i]; }
  for (let i = 0; i < n; i++) sc[i] /= z;
  return sc;
}
