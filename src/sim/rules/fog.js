// w81 Fog: the rules of the fog (board id "fog"; the board itself: ./fog-board.js). Its state is `game.fog`; the hooks of ./modules.js FOG_RULES call
// the functions here.
//
// What is hidden. makeBoard deals the true board face up (a fixed frame of 55 hexes: the island, its lakes and the sea round it); fogDealt keeps it in
// fog.truth and covers every hex outside the clear band: the hex gets resource "fog" and no number (sea and land alike, so the island's shape is
// hidden too), and every harbour leaves the board until its coast is in sight. So everything the screen, the hints, the spot chart and the bots read
// (game.geometry, game.ports, the engine's views) knows only what is in sight; the truth is read in ONE place, when the fog over a hex lifts (fogTouch),
// and by the save (toJSON: a reloaded game needs it). Bots that look ahead (the search's rollouts) play on a SAMPLED world, never the truth:
// fogDeterminize grows a fresh island shape round what is in sight and deals the unseen tiles, numbers and harbours (positions and types) over it
// from what is still unseen; the snapshot puts the truth back afterwards.
//
// The set-up. Its settlements stand on a corner of the clear band (FOG_SETUP_IN_BAND), so everyone starts in sight; one on the band's edge lifts the
// fog from the hexes it touches like any other piece.
// When it lifts. A road or a settlement lifts the fog from every hex at its corners, land or sea (any piece: set-up ones too). The first player to
// reveal a land hex takes FOG_BONUS card of its resource from the bank, if the bank has one (not in the set-up: FOG_BONUS_IN_SETUP); a desert, a
// lake or the sea gives nothing. A harbour shows once every hex beside its coast side is revealed. The robber only goes to revealed land.
// Building. A road needs land (or fog) on at least one side; a settlement needs revealed land at its corner (so nothing is ever built out at sea).
//
// What the bots think a fogged hex is worth (fogHexScore): the pips still unseen spread over the hexes still fogged (sea counts as nothing), plus the
// chance it is land times the discovery card. Public information only (the pools and counts are fixed and known; the revealed hexes are on the board).
import { RESOURCES } from "../core/constants.js";
import { FOG_BONUS, FOG_BONUS_IN_SETUP, FOG_NUMBERS, FOG_LAND, fogBandIds, fogGrow, fogCoastEdges, fogSpreadPorts } from "./fog-board.js";

export const FOG = "fog"; // the resource of a hex under the fog
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);
/** Bot weights: an unseen hex's production is worth this fraction of its expected pips (the unknown resource), and a likely discovery card this much. */
export const FOG_EV_DISCOUNT = 0.9;
export const FOG_REVEAL_W = 0.25;

const tileOf = (h) => ({ r: h.resource, n: h.number ?? null, l: !!h.lake });
const portOf = (p) => ({ edgeId: p.edgeId, type: p.type, nodes: p.nodes.slice() });

/** The board was dealt (makeBoard's true board B, B.band the clear hexes): keep the truth, cover the rest. */
export function fogDealt(g, B) {
  const H = g.geometry.hexes, band = new Set(B.band || []);
  const truth = H.map(tileOf);
  const ports = (B.ports || []).map(portOf);
  // every harbour leaves its corners (fog.shown puts back the ones in sight: node.ports holds only those)
  ports.forEach((p) => p.nodes.forEach((x) => dropPort(g, x, p.type)));
  g.fog = { truth, world: truth, ports, wports: ports, shown: [], rev: new Uint8Array(H.length), found: new Int8Array(H.length).fill(-1), n: 0, ver: 1 };
  H.forEach((h) => { if (band.has(h.id)) g.fog.rev[h.id] = 1; });
  H.forEach((h) => applyHex(g, h.id));
  showOpenPorts(g);
  syncPorts(g);
}

const portOpen = (g, p) => g.geometry.edges[p.edgeId].hexIds.every((id) => g.fog.rev[id]);
function dropPort(g, nodeId, type) { const a = g.geometry.nodes[nodeId].ports, i = a.indexOf(type); if (i >= 0) a.splice(i, 1); }
/** Put the hex's face on the geometry: the world's tile when revealed, the fog when not. */
function applyHex(g, id) {
  const h = g.geometry.hexes[id], F = g.fog;
  if (F.rev[id]) { const t = F.world[id]; h.resource = t.r; h.number = t.n; if (t.l) h.lake = true; else delete h.lake; }
  else { h.resource = FOG; h.number = null; delete h.lake; }
}
/** The world's harbours whose coast is now in sight go on their corners. Returns the ones that just showed. */
function showOpenPorts(g) {
  const F = g.fog, out = [];
  for (const p of F.wports) {
    if (F.shown.includes(p) || !portOpen(g, p)) continue;
    F.shown.push(p); p.nodes.forEach((x) => g.geometry.nodes[x].ports.push(p.type)); out.push(p);
  }
  return out;
}
/** game.ports = the harbours in sight. */
function syncPorts(g) { g.ports = g.fog.shown.map((p) => ({ edgeId: p.edgeId, type: p.type, nodes: p.nodes })); }

/** A piece of `player` went on these corners (a road: its two ends; a settlement: its corner): the fog lifts from every hex they touch. setup: no card.
 *  One event for the whole look ({ seat, tiles: [{hex, res, number}], bonus: {res: n}, ports: [type] }). Returns the hexes revealed. */
export function fogTouch(g, player, nodeIds, setup = false) {
  const F = g.fog;
  if (!F) return [];
  const G = g.geometry, out = [];
  // a look-ahead (the search plays moves that are not made: withoutAgents counts g.__hypo) never lifts the fog off the truth: it plays on a
  // world sampled from what is in sight (the search's futures already are; a plain what-if gets one here, seeded from public state only)
  if (g.__hypo && F.world === F.truth && nodeIds.some((nid) => G.nodes[nid].adjacentHexes.some((id) => !F.rev[id]))) fogDeterminize(g, rng32((F.n * 7919 + (g.turnSerial || 0) * 31 + g.turn * 104729 + nodeIds[0]) | 0));
  for (const nid of nodeIds) for (const id of G.nodes[nid].adjacentHexes) {
    if (F.rev[id]) continue;
    F.rev[id] = 1; F.found[id] = player ? player.id : -1; F.n += 1;
    applyHex(g, id);
    out.push(id);
  }
  if (!out.length) return out;
  F.ver += 1; g._aiBoardW = null;
  const shown = showOpenPorts(g);
  if (shown.length) syncPorts(g);
  const bonus = {}, tiles = [];
  for (const id of out) {
    const h = G.hexes[id];
    tiles.push({ hex: id, res: h.lake ? "lake" : h.resource, number: h.number ?? null });
    if (player && (!setup || FOG_BONUS_IN_SETUP) && RESOURCES.includes(h.resource) && g.bank[h.resource] > 0) {
      const k = g.takeFromBank(player, h.resource, FOG_BONUS);
      if (k) bonus[h.resource] = (bonus[h.resource] || 0) + k;
    }
  }
  g.emit({ type: "fogRevealed", seat: player ? player.id : null, hexes: out, tiles, bonus, ports: shown.map((p) => p.type) });
  return out;
}

/** The game is over: the fog lifts everywhere (no cards, no finder, no event), so the review shows the whole island and every harbour. */
export function fogLiftAll(g) {
  const F = g.fog;
  if (!F || F.world !== F.truth) return;
  let k = 0;
  for (let i = 0; i < F.rev.length; i += 1) if (!F.rev[i]) { F.rev[i] = 1; applyHex(g, i); k += 1; }
  if (!k) return;
  F.ver += 1; g._aiBoardW = null;
  showOpenPorts(g); syncPorts(g);
}

/** May a set-up settlement stand on this corner? Only where it touches the clear band (FOG_SETUP_IN_BAND), so everyone starts in sight. */
export const FOG_SETUP_IN_BAND = true;
const BAND = new Set(fogBandIds());
export const fogSetupNode = (g, nodeId) => !FOG_SETUP_IN_BAND || g.geometry.nodes[nodeId].adjacentHexes.some((id) => BAND.has(id));
const isLandHex = (h) => h.resource !== FOG && h.resource !== "sea" && !h.lake;
/** A settlement needs revealed land at its corner (never out at sea, never on a corner that is all fog). */
export const fogNodeOk = (g, nodeId, setup) => g.geometry.nodes[nodeId].adjacentHexes.some((id) => isLandHex(g.geometry.hexes[id])) && (!setup || fogSetupNode(g, nodeId));
/** A road needs land or fog on at least one side (open water on every side: no). null = the classic rule decides the rest. */
export const fogRoadOk = (g, edgeId) => (g.geometry.edges[edgeId].hexIds.some((id) => { const h = g.geometry.hexes[id]; return h.resource === FOG || (h.resource !== "sea" && !h.lake); }) ? null : false);

/** The hexes the robber may go to: revealed land (no fog, no sea, no lake), not where it stands; the friendly-robber rule as in the base game. */
export function fogThiefHexes(g, mover) {
  const others = g.geometry.hexes.filter((h) => h.id !== g.robberHexId && isLandHex(h));
  if (!g.settings.friendlyRobber) return others;
  const strict = others.filter((h) => !g._hexTouchesProtected(h, mover));
  return strict.length ? strict : others;
}

// ── the bots' value of a fogged hex (public information only) ──
const TOTAL_PIPS = FOG_NUMBERS.reduce((a, n) => a + pips(n), 0), TOTAL_LAND = FOG_NUMBERS.length;
/** { pips, land, fogged }: the average pips and the chance of land of ONE fogged hex, from the pools minus what is in sight. */
export function fogExpect(g) {
  const F = g.fog;
  if (F._ex && F._ex.ver === F.ver && F._ex.geo === g.geometry) return F._ex;
  let fogged = 0, seenPips = 0, seenLand = 0;
  g.geometry.hexes.forEach((h) => { if (h.resource === FOG) fogged += 1; else if (h.number) { seenPips += pips(h.number); seenLand += 1; } });
  const ex = { ver: F.ver, geo: g.geometry, fogged, pips: fogged ? (TOTAL_PIPS - seenPips) / fogged : 0, land: fogged ? Math.min(1, (TOTAL_LAND - seenLand) / fogged) : 0 };
  F._ex = ex;
  return ex;
}
/** The score one fogged hex adds to a corner (the units of getNodeProductionScore: pips / 6 x the seat's number weight). */
export function fogHexScore(g, kNum = 1) {
  const ex = fogExpect(g);
  return (ex.pips / 6) * kNum * FOG_EV_DISCOUNT + FOG_REVEAL_W * ex.land * (g.setupPhase && !FOG_BONUS_IN_SETUP ? 0 : 1);
}

// ── the search's sampled world ──
/** Deal everything unseen afresh from what is still unseen, given only what is in sight: the island's shape (fogGrow round the land in sight, the
 *  sea in sight stays sea, FOG_LAND hexes in all), the unseen tiles (lakes among them) over the new land, the unseen numbers over its resource hexes,
 *  and the hidden harbours (as many as are hidden, their types) on the new coast where it is not yet in sight. Sorted before shuffling: the sample
 *  depends on WHAT is unseen, never on where it lies. Mutates g.fog.world / wports (the snapshot puts the truth back). */
export function fogDeterminize(g, rng) {
  const F = g.fog;
  if (!F) return;
  const U = [], landIn = [], seaIn = [];
  for (let i = 0; i < F.rev.length; i += 1) {
    if (!F.rev[i]) U.push(i);
    else if (F.world[i].r === "sea") seaIn.push(i); else landIn.push(i);
  }
  if (U.length) {
    const grown = fogGrow(landIn, seaIn, FOG_LAND, rng);
    const newLand = U.filter((id) => grown.has(id));
    // the pool: every tile and number of the deal minus what is in sight in THIS world (never which unseen hex holds what: inside a sampled
    // world the hexes in sight are the sample's, so "the truth under the unseen hexes" would leak where the true tiles lie)
    const left = new Map(), nLeft = new Map(), bump = (m, k, d) => m.set(k, (m.get(k) || 0) + d);
    F.truth.forEach((t) => { if (t.r !== "sea") bump(left, `${t.r}|${t.l ? 1 : 0}`, 1); if (t.n != null) bump(nLeft, t.n, 1); });
    landIn.forEach((id) => { const t = F.world[id]; bump(left, `${t.r}|${t.l ? 1 : 0}`, -1); if (t.n != null) bump(nLeft, t.n, -1); });
    const tiles = [], nums = [];
    [...left.keys()].sort().forEach((k) => { const [r, l] = k.split("|"); for (let c = left.get(k); c > 0; c -= 1) tiles.push({ r, l: l === "1" }); });
    [...nLeft.keys()].sort((a, b) => a - b).forEach((n) => { for (let c = nLeft.get(n); c > 0; c -= 1) nums.push(n); });
    shuffleIn(tiles, rng); shuffleIn(nums, rng);
    const world = F.world.slice();
    let k = 0;
    U.forEach((id) => { world[id] = { r: "sea", n: null, l: false }; });
    newLand.forEach((id, i) => { const t = tiles[i] || { r: "desert", l: true }; world[id] = { r: t.r, l: t.l, n: t.l || t.r === "desert" ? null : nums[k++] ?? null }; });
    F.world = world;
  }
  const hidden = F.ports.filter((p) => !F.shown.includes(p));
  if (hidden.length) {
    const kindOf = (id) => (F.world[id].r === "sea" ? "sea" : F.world[id].l ? "lake" : "land");
    const coast = fogCoastEdges(g.geometry, kindOf).filter((e) => !e.hexIds.every((id) => F.rev[id])).sort((a, b) => a.id - b.id);
    const taken = new Set(F.shown.flatMap((p) => p.nodes));
    const picks = fogSpreadPorts(g.geometry, coast, hidden.length, rng, taken);
    const types = hidden.map((p) => p.type).sort(); shuffleIn(types, rng);
    F.wports = [...F.shown, ...picks.map((e, i) => ({ edgeId: e.id, type: types[i], nodes: e.nodes.slice() }))];
  }
}
function rng32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffleIn(a, rng) { for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }

// ── snapshot (search) and save ──
export function fogSnap(g) {
  const F = g.fog;
  return { rev: F.rev.slice(), found: F.found.slice(), n: F.n, world: F.world, wports: F.wports, shown: F.shown.slice() };
}
export function fogRestore(g, x) {
  const F = g.fog;
  if (!F || !x) return;
  let changed = false;
  for (let i = 0; i < F.rev.length; i += 1) if (F.rev[i] !== x.rev[i]) { F.rev[i] = x.rev[i]; changed = true; }
  F.world = x.world; F.wports = x.wports; F.found.set(x.found); F.n = x.n;
  if (changed) { for (let i = 0; i < F.rev.length; i += 1) applyHex(g, i); F.ver += 1; g._aiBoardW = null; }
  if (F.shown.length !== x.shown.length || F.shown.some((p, i) => p !== x.shown[i])) {
    F.shown.forEach((p) => p.nodes.forEach((nd) => dropPort(g, nd, p.type)));
    F.shown = x.shown.slice();
    F.shown.forEach((p) => p.nodes.forEach((nd) => g.geometry.nodes[nd].ports.push(p.type)));
    syncPorts(g);
  }
}
/** The fog's part of the saved game: the truth (a reloaded game reveals from it), every harbour, which are in sight, what is revealed and by whom. */
export function fogToJSON(g) {
  const F = g.fog;
  if (!F) return null;
  return { fog: 2, t: F.truth.map((t) => [t.r, t.n, t.l ? 1 : 0]), p: F.ports.map(portOf), s: F.shown.map((p) => F.ports.indexOf(p)), rev: [...F.rev], f: [...F.found] };
}
/** A saved game comes back (the hexes and the harbours in sight are already on the board): rebuild game.fog from its saved part. */
export function fogFromJSON(g, x) {
  const H = g.geometry.hexes;
  if (!x || x.fog !== 2 || !Array.isArray(x.t) || x.t.length !== H.length) return null;
  const truth = x.t.map(([r, n, l]) => ({ r, n: n ?? null, l: !!l }));
  const ports = (x.p || []).map(portOf);
  const F = { truth, world: truth, ports, wports: ports, shown: (x.s || []).map((i) => ports[i]).filter(Boolean), rev: Uint8Array.from(x.rev || H.map(() => 0)), found: Int8Array.from(x.f || H.map(() => -1)), n: 0, ver: 1 };
  F.n = F.found.reduce((a, s, i) => a + (F.rev[i] && s >= 0 ? 1 : 0), 0);
  g.fog = F;
  H.forEach((h) => applyHex(g, h.id)); // (the geometry was rebuilt from the layout: a revealed lake gets its mark back)
  return F;
}
/** Revealed land hexes found by each seat (the end screen / stats). */
export const fogFinds = (g) => (g.fog ? g.players.map((p) => [...g.fog.found].filter((s, i) => s === p.id && g.fog.rev[i] && RESOURCES.includes(g.fog.truth[i].r)).length) : null);
