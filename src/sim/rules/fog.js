// w81 Fog: the rules of the fog (board id "fog"; the board itself: ./fog-board.js). Its state is `game.fog`; the hooks of ./modules.js FOG_RULES call
// the functions here.
//
// What is hidden. makeBoard deals the true board face up; fogDealt copies it to fog.truth and covers every hex outside the clear band: the hex keeps
// resource "fog" and no number (the lake loses its `lake` mark), and a harbour on a fogged coast leaves game.ports and its corners. So everything
// the screen, the hints, the spot chart and the bots read (game.geometry, game.ports, the engine's views) knows only what is in sight; the truth
// is read in ONE place, when the fog over a hex lifts (reveal below), and by the save (toJSON: a reloaded game needs it). Bots that look ahead
// (the search's rollouts) see a SAMPLED world, never the truth: fogDeterminize deals the unrevealed tiles, numbers and harbour types afresh from
// what is still unseen (the public pool minus what is revealed), and the snapshot puts the truth back afterwards.
//
// The set-up. Its settlements stand on a corner of the clear band (FOG_SETUP_IN_BAND), so everyone starts in sight; one on the band's edge lifts the
// fog from the hexes it touches like any other piece.
// When it lifts. A road or a settlement that touches a corner of a fogged hex reveals it (any piece: set-up ones too). The first player to reveal a
// land hex takes FOG_BONUS card of its resource from the bank, if the bank has one (not in the set-up: FOG_BONUS_IN_SETUP); a desert or a lake gives
// nothing. A harbour shows once every hex on its coast side is revealed. The robber only goes to revealed land (never a lake, never the fog).
//
// What the bots think a fogged hex is worth (fogHexScore): the average pips of the numbers still unseen over the hexes still fogged, plus the
// chance it is land times the discovery card. Public information only (the pools are fixed and known; the revealed hexes are on the board).
import { RESOURCES } from "../core/constants.js";
import { FOG_BONUS, FOG_BONUS_IN_SETUP, FOG_NUMBERS, fogBandIds } from "./fog-board.js";

export const FOG = "fog"; // the resource of a hex under the fog
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);
/** Bot weights: an unseen hex's production is worth this fraction of its expected pips (the unknown resource), and a likely discovery card this much. */
export const FOG_EV_DISCOUNT = 0.9;
export const FOG_REVEAL_W = 0.25;

const tileOf = (h) => ({ r: h.resource, n: h.number ?? null, l: !!h.lake });

/** The board was dealt (makeBoard's true board B, B.band the clear hexes): keep the truth, cover the rest. */
export function fogDealt(g, B) {
  const H = g.geometry.hexes, band = new Set(B.band || []);
  const truth = H.map(tileOf);
  const ports = (B.ports || []).map((p) => ({ edgeId: p.edgeId, type: p.type, nodes: p.nodes.slice() }));
  g.fog = { truth, world: truth, ports, wtypes: ports.map((p) => p.type), stype: ports.map((p) => p.type), rev: new Uint8Array(H.length), found: new Int8Array(H.length).fill(-1), n: 0, ver: 1 };
  H.forEach((h) => { if (band.has(h.id)) g.fog.rev[h.id] = 1; });
  // take the hidden harbours off their corners first (makeBoard put every harbour on its corners)
  ports.forEach((p, i) => { if (!portOpen(g, p)) { p.nodes.forEach((x) => dropPort(g, x, p.type)); g.fog.stype[i] = null; } });
  H.forEach((h) => applyHex(g, h.id));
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
/** game.ports = the harbours in sight, in the dealt order. */
function syncPorts(g) {
  const F = g.fog;
  g.ports = F.ports.map((p, i) => (F.stype[i] ? { edgeId: p.edgeId, type: F.stype[i], nodes: p.nodes } : null)).filter(Boolean);
}

/** A piece of `player` went on these corners (a road: its two ends; a settlement: its corner): the fog lifts from every hex they touch. setup: no card.
 *  Returns the hexes revealed. */
export function fogTouch(g, player, nodeIds, setup = false) {
  const F = g.fog;
  if (!F) return [];
  const G = g.geometry, out = [];
  for (const nid of nodeIds) for (const id of G.nodes[nid].adjacentHexes) {
    if (F.rev[id]) continue;
    F.rev[id] = 1; F.found[id] = player ? player.id : -1; F.n += 1;
    applyHex(g, id);
    out.push(id);
  }
  if (!out.length) return out;
  F.ver += 1; g._aiBoardW = null;
  let moved = false;
  F.ports.forEach((p, i) => {
    if (F.stype[i] || !portOpen(g, p)) return;
    F.stype[i] = F.wtypes[i]; p.nodes.forEach((x) => G.nodes[x].ports.push(F.stype[i])); moved = true;
  });
  if (moved) syncPorts(g);
  for (const id of out) {
    const h = G.hexes[id];
    let bonus = 0;
    if (player && (!setup || FOG_BONUS_IN_SETUP) && RESOURCES.includes(h.resource) && g.bank[h.resource] > 0) bonus = g.takeFromBank(player, h.resource, FOG_BONUS);
    g.emit({ type: "fogRevealed", seat: player ? player.id : null, hex: id, res: h.lake ? "lake" : h.resource, number: h.number ?? null, bonus });
  }
  return out;
}

/** May a set-up settlement stand on this corner? Only where it touches the clear band (FOG_SETUP_IN_BAND), so everyone starts in sight. */
export const FOG_SETUP_IN_BAND = true;
const BAND = new Set(fogBandIds());
export const fogSetupNode = (g, nodeId) => !FOG_SETUP_IN_BAND || g.geometry.nodes[nodeId].adjacentHexes.some((id) => BAND.has(id));

/** The hexes the robber may go to: revealed land (no fog, no lake), not where it stands; the friendly-robber rule as in the base game. */
export function fogThiefHexes(g, mover) {
  const others = g.geometry.hexes.filter((h) => h.id !== g.robberHexId && h.resource !== FOG && !h.lake);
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
/** Deal the unrevealed hexes afresh from what is still unseen: the tiles (lakes and the desert among them) over the unrevealed hexes, the unseen numbers
 *  over the land among them, the hidden harbours' types among the hidden harbours. Mutates g.fog.world / wtypes (the snapshot puts the truth back). */
export function fogDeterminize(g, rng) {
  const F = g.fog;
  if (!F) return;
  const U = [];
  for (let i = 0; i < F.rev.length; i += 1) if (!F.rev[i]) U.push(i);
  if (U.length > 1) {
    // sorted first: the sample depends on WHAT is unseen, never on where it lies
    const tiles = U.map((id) => ({ r: F.truth[id].r, l: F.truth[id].l })).sort((a, b) => (a.r + a.l < b.r + b.l ? -1 : a.r + a.l > b.r + b.l ? 1 : 0));
    const nums = U.map((id) => F.truth[id].n).filter((n) => n != null).sort((a, b) => a - b);
    shuffleIn(tiles, rng); shuffleIn(nums, rng);
    const world = F.truth.slice();
    let k = 0;
    U.forEach((id, i) => { const t = tiles[i]; world[id] = { r: t.r, l: t.l, n: t.r === "desert" ? null : nums[k++] }; });
    F.world = world;
  }
  const hid = F.ports.map((_, i) => i).filter((i) => !F.stype[i]);
  if (hid.length > 1) { const types = hid.map((i) => F.ports[i].type).sort(); shuffleIn(types, rng); const w = F.wtypes.slice(); hid.forEach((i, j) => { w[i] = types[j]; }); F.wtypes = w; }
}
function shuffleIn(a, rng) { for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }

// ── snapshot (search) and save ──
export function fogSnap(g) {
  const F = g.fog;
  return { rev: F.rev.slice(), found: F.found.slice(), stype: F.stype.slice(), n: F.n, world: F.world, wtypes: F.wtypes };
}
export function fogRestore(g, x) {
  const F = g.fog;
  if (!F || !x) return;
  let changed = false;
  for (let i = 0; i < F.rev.length; i += 1) if (F.rev[i] !== x.rev[i]) { F.rev[i] = x.rev[i]; changed = true; }
  F.world = x.world; F.wtypes = x.wtypes; F.found.set(x.found); F.n = x.n;
  if (changed) { for (let i = 0; i < F.rev.length; i += 1) applyHex(g, i); F.ver += 1; g._aiBoardW = null; }
  let moved = false;
  F.stype.forEach((t, i) => {
    const want = x.stype[i];
    if (t === want) return;
    if (t) F.ports[i].nodes.forEach((nd) => dropPort(g, nd, t));
    if (want) F.ports[i].nodes.forEach((nd) => g.geometry.nodes[nd].ports.push(want));
    F.stype[i] = want; moved = true;
  });
  if (moved) syncPorts(g);
}
/** The fog's part of the saved game: the truth (a reloaded game reveals from it), every harbour, what is revealed and by whom. */
export function fogToJSON(g) {
  const F = g.fog;
  if (!F) return null;
  return { fog: 1, t: F.truth.map((t) => [t.r, t.n, t.l ? 1 : 0]), p: F.ports.map((p) => ({ edgeId: p.edgeId, type: p.type, nodes: p.nodes })), s: F.stype, rev: [...F.rev], f: [...F.found] };
}
/** A saved game comes back (the hexes and the harbours in sight are already on the board): rebuild game.fog from its saved part. */
export function fogFromJSON(g, x) {
  const H = g.geometry.hexes;
  if (!x || !Array.isArray(x.t) || x.t.length !== H.length) return null;
  const truth = x.t.map(([r, n, l]) => ({ r, n: n ?? null, l: !!l }));
  const ports = (x.p || []).map((p) => ({ edgeId: p.edgeId, type: p.type, nodes: p.nodes.slice() }));
  const F = { truth, world: truth, ports, wtypes: ports.map((p) => p.type), stype: ports.map((_, i) => x.s?.[i] ?? null), rev: Uint8Array.from(x.rev || H.map(() => 0)), found: Int8Array.from(x.f || H.map(() => -1)), n: 0, ver: 1 };
  F.n = F.found.reduce((a, s, i) => a + (F.rev[i] && s >= 0 ? 1 : 0), 0);
  g.fog = F;
  H.forEach((h) => applyHex(g, h.id)); // (the geometry was rebuilt from the layout: a revealed lake gets its mark back)
  return F;
}
/** Revealed land hexes found by each seat (the end screen / stats). */
export const fogFinds = (g) => (g.fog ? g.players.map((p) => [...g.fog.found].filter((s, i) => s === p.id && g.fog.rev[i]).length) : null);
