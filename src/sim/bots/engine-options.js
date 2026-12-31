// The engine's own option generators (no Hard bot): cheap, public-rules knowledge that ORDERS options. At the root every legal option is listed (rootOptions) and
// the value model orders them; at the inner nodes of the tree innerOptions returns only the first `keep` in the cheap order below (a named approximation).
// All functions read the position on g and the acting seat's own cards; in the tree g is a dealt world, so the acting seat's cards are its sampled cards.
import { RESOURCES as RES, COSTS } from "../core/constants.js";
import { cleanHand } from "../core/actions.js";
import { boardTables } from "./engine-value.js";

const has = (h, c) => { for (const r in c) if (h[r] < c[r]) return false; return true; };
const total = (h) => h.wood + h.brick + h.sheep + h.wheat + h.ore;
const BUILDS = [["city", COSTS.city, 1.2], ["settlement", COSTS.settlement, 1.2], ["dev", COSTS.development, 0.6], ["road", COSTS.road, 0.3]];

/** What a node is worth to build on: expected cards (x 36), more for a kind the seat lacks, a port a little. */
export function spotScore(g, p, nd) {
  const B = boardTables(g), have = [0, 0, 0, 0, 0];
  const own = (n, k) => B.prod[n].forEach((h) => { have[h[0]] += k * h[1]; });
  p.settlements.forEach((n) => own(n, 1)); p.cities.forEach((n) => own(n, 2));
  let v = 0; const seen = new Set();
  for (const h of B.prod[nd]) { v += h[1] * 36 * (have[h[0]] < 0.06 && !seen.has(h[0]) ? 1.35 : 1) * (h[0] >= 3 ? 1.1 : h[0] === 2 ? 0.9 : 1); seen.add(h[0]); }
  return v + (B.ports[nd].length ? 1 : 0);
}
const freeSpot = (g, B, nd) => { const N = g.geometry.nodes; if (N[nd].owner != null) return false; for (const m of B.nb[nd]) if (N[m].owner != null) return false; return true; };
/** What a road does: the best free spot it reaches (now, or one / two roads further), and longest road. */
export function roadScore(g, p, e) {
  const B = boardTables(g), N = g.geometry.nodes, E = g.geometry.edges; let best = 0;
  const mine = (n) => N[n].owner === p.id || B.out[n].some(([x]) => E[x].owner === p.id);
  for (const n of B.ends[e]) {
    if (mine(n)) continue;
    if (freeSpot(g, B, n)) best = Math.max(best, spotScore(g, p, n));
    if (N[n].owner != null) continue;
    for (const [x, m] of B.out[n]) if (x !== e && E[x].owner == null && freeSpot(g, B, m)) best = Math.max(best, 0.6 * spotScore(g, p, m));
  }
  const max = Math.max(4, ...g.players.filter((q) => q.id !== p.id).map((q) => q.longestRoadLength));
  return best + (g.longestRoadHolder !== p.id && p.longestRoadLength >= max - 1 ? 6 : 0);
}
function roads(g, p, free) {
  const B = boardTables(g), out = new Set();
  const look = (n) => B.out[n].forEach(([e]) => { if (g.geometry.edges[e].owner == null && g.canBuildRoad(p, e, { free })) out.add(e); });
  p.settlements.forEach(look); p.cities.forEach(look); p.roads.forEach((e) => B.ends[e].forEach(look));
  return [...out].map((e) => [roadScore(g, p, e), e]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[1]);
}
/** How close a hand is to the builds (0..): for ordering discards and picks. */
export function handScore(g, p, h) {
  let v = 0;
  for (const [k, c, w] of BUILDS) { if (k === "city" && !p.settlements.size) continue; let m = 0; for (const r in c) m += Math.max(0, c[r] - h[r]); v += w / (1 + m); }
  return v;
}
/** `count` cards to hand back: keep the cards of one build plan, drop the biggest piles of the rest. */
function dropFor(hand, count, keep) {
  const h = { ...hand }, out = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
  for (let i = 0; i < count; i++) {
    let best = null, bv = -1e9;
    for (const r of RES) { if (!h[r]) continue; const spare = h[r] - (keep[r] || 0), v = spare > 0 ? 10 + spare : h[r] * 0.1 - (keep[r] || 0) * 0.01; if (v > bv) { bv = v; best = r; } }
    h[best]--; out[best]++;
  }
  return out;
}
const uniq = (xs, key) => { const s = new Set(); return xs.filter((x) => { const k = key(x); if (s.has(k)) return false; s.add(k); return true; }); };

/** The first `keep` options of a seat under a prompt, in the cheap order. Every kind of classic turn play. */
export function innerOptions(engine, pr, keep) {
  const g = engine.g, seat = pr.actor, p = g.players[seat], A = (o) => ({ actor: seat, ...o }), R = p.resources;
  switch (pr.kind) {
    case "preRoll": return g.canPlayDevelopmentCard(p, "knight") ? [A({ type: "roll" }), A({ type: "playDev", card: "knight" })] : [A({ type: "roll" })];
    case "main": {
      const out = [], put = (v, a) => out.push([v, A(a)]);
      if (has(R, COSTS.city)) for (const n of p.settlements) if (g.canBuildCity(p, n, false)) put(20 + spotScore(g, p, n), { type: "build", piece: "city", node: n });
      if (has(R, COSTS.settlement)) { const B = boardTables(g), s = new Set(); p.roads.forEach((e) => B.ends[e].forEach((n) => s.add(n))); s.forEach((n) => { if (g.canBuildSettlement(p, n, false)) put(20 + spotScore(g, p, n), { type: "build", piece: "settlement", node: n }); }); }
      if (!g.currentTurnPlayedDevCard) for (const [c, v] of [["knight", 14], ["monopoly", 13], ["yearOfPlenty", 13], ["roadBuilding", 12]]) if (p.devCards[c] > 0 && g.canPlayDevelopmentCard(p, c)) put(v, { type: "playDev", card: c });
      if (g.devDeck.length && has(R, COSTS.development)) put(11, { type: "buyDev" });
      if (has(R, COSTS.road)) roads(g, p, false).slice(0, 3).forEach((e, i) => put(10 - 2 * i, { type: "build", piece: "road", edge: e }));
      const t = [], now = handScore(g, p, R);
      for (const give of RES) { if (R[give] < 2) continue; const rate = g.getPlayerTradeRate(p, give); if (R[give] < rate) continue; for (const get of RES) if (get !== give && g.bank[get] > 0) t.push([handScore(g, p, { ...R, [give]: R[give] - rate, [get]: R[get] + 1 }) - now, give, get]); }
      t.sort((a, b) => b[0] - a[0]).slice(0, 3).forEach(([v, give, get], i) => put((v > 0 ? 9.5 : 1) - 2 * i, { type: "tradeBank", give, get }));
      out.sort((a, b) => b[0] - a[0]);
      return [...out.slice(0, keep - 1).map((x) => x[1]), A({ type: "endTurn" })];
    }
    case "discard": return uniq([...BUILDS.slice(0, 3).map((b) => dropFor(R, pr.count, b[1])), dropFor(R, pr.count, {})].map((c) => ({ c, v: handScore(g, p, Object.fromEntries(RES.map((r) => [r, R[r] - c[r]]))) })), (x) => RES.map((r) => x.c[r]).join()).sort((a, b) => b.v - a.v).slice(0, keep).map((x) => A({ type: "discard", cards: cleanHand(x.c) }));
    case "moveRobber": {
      const B = boardTables(g), N = g.geometry.nodes, top = Math.max(...g.players.filter((q) => q.id !== seat).map((q) => q.publicVictoryPoints)), v = new Map();
      N.forEach((n) => { if (n.owner == null) return; const q = g.players[n.owner], k = (n.structure === "city" ? 2 : 1) * (q.id === seat ? -1.5 : (q.publicVictoryPoints === top ? 1.6 : 1) * (q.publicVictoryPoints >= g.winPoints - 3 ? 1.5 : 1)); B.prod[n.id].forEach((h) => v.set(h[2], (v.get(h[2]) || 0) + k * h[1] * 36 + (q.id !== seat && total(q.resources) ? 1 : 0))); });
      return g._legalRobberHexes(p).map((h) => [v.get(h.id) || 0, h.id]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, keep).map((x) => A({ type: "moveRobber", hex: x[1] }));
    }
    case "steal": return pr.victims.map((x) => { const q = g.players[x]; return [q.publicVictoryPoints + 0.2 * total(q.resources), x]; }).sort((a, b) => b[0] - a[0]).slice(0, keep).map((x) => A({ type: "steal", victim: x[1] }));
    case "monopoly": { // the opponents' cards together are public (what the bank and the own hand leave)
      const v = RES.map((r) => { const n = g.players.reduce((a, q) => a + (q.id === seat ? 0 : q.resources[r]), 0); return [handScore(g, p, { ...R, [r]: R[r] + n }) + 0.1 * n, r]; });
      return v.sort((a, b) => b[0] - a[0]).slice(0, keep).map((x) => A({ type: "pick", resource: x[1] }));
    }
    case "yearOfPlenty": return engine._combos(pr.count ?? 2).map((c) => { const h = { ...R }; c.forEach((r) => { h[r]++; }); return [handScore(g, p, h), c]; }).sort((a, b) => b[0] - a[0]).slice(0, keep).map((x) => A({ type: "pick", resources: x[1] }));
    case "freeRoad": { const xs = roads(g, p, true).slice(0, keep); return xs.length ? xs.map((e) => A({ type: "build", piece: "road", edge: e })) : [A({ type: "skipFree" })]; }
    case "respondTrade": {
      const o = engine._offers.find((x) => x.id === pr.offer), no = A({ type: "respondTrade", offer: pr.offer, answer: "reject" });
      return o && has(R, o.want) && has(g.players[o.from].resources, o.give) ? [no, A({ type: "respondTrade", offer: o.id, answer: "accept" })] : [no];
    }
    case "setupSettlement": return g.geometry.nodes.filter((n) => g.canBuildSettlement(p, n.id, true)).map((n) => [spotScore(g, p, n.id), n.id]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, keep).map((x) => A({ type: "place", piece: "settlement", node: x[1] }));
    case "setupRoad": return g.geometry.nodes[pr.node].edgeIds.filter((e) => g.canBuildRoad(p, e, { free: true, setupNode: pr.node })).map((e) => [roadScore(g, p, e), e]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, keep).map((x) => A({ type: "place", piece: "road", edge: x[1] }));
    default: return [];
  }
}
/** EVERY legal option of a prompt, except player offers (engine-trade.js). */
export function rootOptions(engine, pr) {
  const g = engine.g, seat = pr.actor;
  if (pr.kind !== "discard") return engine.legalActions(seat, pr).filter((a) => !a.choose);
  const hand = g.players[seat].resources, out = [];
  const rec = (i, left, c) => { if (i === 4) { if (left <= hand.ore) out.push({ actor: seat, type: "discard", cards: cleanHand({ ...c, ore: left }) }); return; } for (let k = Math.min(left, hand[RES[i]]); k >= 0; k--) rec(i + 1, left - k, { ...c, [RES[i]]: k }); };
  rec(0, pr.count, {});
  return out;
}
