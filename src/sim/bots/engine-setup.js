// THE REST OF THE SET-UP, worked out from what every seat wants (engine-bot.js option `setupBack`). A start spot is worth what the FINISHED board is worth in
// round 1, by the same value model as every other position. A half-finished set-up is never valued: the model does not know such boards.
//   level 0   the rest placed by the cheap order (spotScore, roadScore): only a way to reach a finished board
//   level 1   a seat looks at its first `look` spots of the cheap order, finishes each by level 0, and values the finished boards for ITSELF; then the same
//             for the roads at the spot it takes
// (replies are chosen on the first `trees` trees of the model; what a future is worth: on all of them)
//   level 2   the same, finished by level 1 (`deep`: for the last so many placements, where that is cheap)
// Nobody is sure to take the best one: a reply is drawn, likelier the better it is for the seat that places (`soft`: a loss of this much win chance makes it e
// times less likely; 0: always the best). So one future is one likely way the set-up ends, and an option's value is its mean over futures. The very last
// placement has nobody after it: every road is listed there. Everything in the set-up is public: no hidden cards come into it. Classic boards only.
import { RESOURCES as RES } from "../core/constants.js";
import { mulberry32 } from "../core/state.js";
import { boardTables } from "./engine-value.js";
import { spotScore, roadScore } from "./engine-options.js";

/** For the position on g in the set-up. -> { future(seed): win chance per seat on a finished board, stat } ; g is left with pieces on it (the caller loads). */
export function setupPlanner(g, { leaf, look = 6, lookRoad = 3, trees = 120, soft = 0.02, deep = 0, order = 0 }) {
  const G = g.geometry, N = G.nodes, E = G.edges, B = boardTables(g), P = g.players, queue = g.setupQueue, half = P.length, Q0 = new Map(), Q1 = new Map(), END = new Map(), stat = { boards: 0, choices: 0 };
  const hexes = N.map((n) => n.adjacentHexes.map((h) => G.hexes[h].resource).filter((r) => RES.includes(r)));
  const free = (n) => { if (N[n].owner != null) return false; for (const m of B.nb[n]) if (N[m].owner != null) return false; return true; };
  const edges = (n) => B.out[n].map((x) => x[0]).filter((e) => E[e].owner == null);
  const spots = (p, k) => { const v = []; for (let n = 0; n < N.length; n++) if (N[n].edgeIds.length && free(n)) v.push([spotScore(g, p, n), n]); return v.sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, k).map((x) => x[1]); };
  const roads = (p, n) => edges(n).map((e) => [roadScore(g, p, e), e]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[1]);
  // pieces go on and come off by hand: thousands of boards per choice (tests/engine-setup.mjs holds the finished board equal to the rules' own)
  const putS = (st, n) => { const p = P[queue[st]]; N[n].owner = p.id; N[n].structure = "settlement"; p.settlements.add(n); if (st >= half) for (const r of hexes[n]) p.resources[r]++; };
  const offS = (st, n) => { const p = P[queue[st]]; N[n].owner = null; N[n].structure = null; p.settlements.delete(n); if (st >= half) for (const r of hexes[n]) p.resources[r]--; };
  const putR = (st, e) => { const p = P[queue[st]]; E[e].owner = p.id; p.roads.add(e); }, offR = (st, e) => { const p = P[queue[st]]; E[e].owner = null; p.roads.delete(e); };
    function value(few) { // the finished board as round 1 begins
    const cur = g.currentPlayerIndex, ph = g.setupPhase; g.currentPlayerIndex = queue[0]; g.setupPhase = false;
    const was = P.map((p) => [p.longestRoadLength, p.victoryPoints]);
    P.forEach((p) => { p.victoryPoints = p.settlements.size; p.longestRoadLength = 1; const r = [...p.roads]; if (r.length === 2) { const [a, b] = r.map((e) => B.ends[e]); const m = a.find((x) => b.includes(x)); if (m != null && (N[m].owner == null || N[m].owner === p.id)) p.longestRoadLength = 2; } });
    const v = leaf(g, few); stat.boards++; P.forEach((p, i) => { [p.longestRoadLength, p.victoryPoints] = was[i]; }); g.currentPlayerIndex = cur; g.setupPhase = ph; return v;
  }
  // a state: step st, node (its settlement stands, the road is to come) or -1; key: every piece so far
  const key = (st, node) => { let k = `${st}/${node}`; for (const p of P) { k += "|"; for (const n of p.settlements) k += n + "."; k += "-"; for (const e of p.roads) k += e + "."; } return k; };
  /** The board finished from here by `pick(st, node)` -> what to place; its value. */
  function finish(st, node, pick, few) {
    if (st >= queue.length) { if (few) return value(few); const k = key(st, -1); let v = END.get(k); if (!v) END.set(k, (v = value())); return v; }
    const x = pick(st, node); let v;
    if (node < 0) { putS(st, x); v = finish(st, x, pick, few); offS(st, x); } else { putR(st, x); v = finish(st + 1, -1, pick, few); offR(st, x); }
    return v;
  }
  const cheap = (st, node) => (node < 0 ? spots(P[queue[st]], 1)[0] : roads(P[queue[st]], node)[0]);
  const q0 = (st, node) => { const k = key(st, node); let v = Q0.get(k); if (!v) Q0.set(k, (v = finish(st, node, cheap, trees))); return v; };
  /** What the seat that places here can take: [[place, its own win chance], ...]. */
  function options(st, node) {
    const k = key(st, node); let L = Q1.get(k); if (L) return L;
    stat.choices++; const p = P[queue[st]], next = st >= queue.length - deep ? q1 : q0;
    L = (node < 0 ? spots(p, look) : roads(p, node).slice(0, lookRoad)).map((x, i) => {
      let v; if (node < 0) { putS(st, x); v = st === queue.length - 1 ? best(st, x) : next(st, x); offS(st, x); } else { putR(st, x); v = next(st + 1, -1); offR(st, x); }
      return [x, v[p.id] - order * i, v];
    });
    Q1.set(k, L); return L;
  }
  const top = (L) => L.reduce((a, b) => (b[1] > a[1] + 1e-12 ? b : a));
  const best = (st, node) => top(options(st, node))[2];
  const q1 = (st, node) => (st >= queue.length ? value(trees) : finish(st, node, (s, n) => top(options(s, n))[0], trees));
  return {
    stat, options: (st) => options(st, -1), spots: (st) => spots(P[queue[st]], look),
    future(seed, node = -1, line = null) { // line: filled with the places taken, in order
      const r = mulberry32(seed), st0 = g.setupPhase ? g.setupStep : queue.length;
      if (node >= 0 && st0 >= half) for (const x of hexes[node]) P[queue[st0]].resources[x]++; // (the rules hand these out with the road)
      const take = (x) => { line?.push(x); return x; };
      return finish(st0, node, (st, nd) => {
        const L = options(st, nd), t = top(L); if (!(soft > 0)) return take(t[0]);
        const w = L.map((x) => Math.exp((x[1] - t[1]) / soft)); let u = r() * w.reduce((a, b) => a + b, 0);
        for (let i = 0; i < L.length; i++) if ((u -= w[i]) <= 0) return take(L[i][0]);
        return take(t[0]);
      });
    },
  };
}
