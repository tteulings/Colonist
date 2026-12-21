// Rule modules (V2): what differs between the variants' rules, behind fixed hooks GameCore calls (game.rules.<hook>(game, ...)).
//
// GameCore._seaNew picks the module from the variant descriptor (./variants.js): CLASSIC_RULES for the classic island, the map boards and the
// 5-6 player table, SEA_RULES where caps.ships (Seafarers, Random Seafarers; its state lives in game.sea, the Seafarers class of
// ./seafarers/rules.js). Modules are stateless objects (the game is passed in), so a game copy or a restored snapshot needs nothing extra.
// A hook returns the classic answer in CLASSIC_RULES; a module that changes a rule overrides that hook. Hooks keep the exact call order of the
// inline branches they replace (golden counts Math.random calls).
//
// Hooks:
//   bonusVP(g, p)        extra victory points (Seafarers: +2 per new island)
//   routeLength(g, p)    the length for Longest road; null = the classic road network (Seafarers: the trade route, roads + ships)
//   shipsLeft(g, p)      ships still in the box (0 without ships)
//   onTurnStart(g)       a new turn (Seafarers: one ship move again, "built this turn" reset)
//   onRushInterval(g)    a new Rush roll interval (Seafarers: ship move reset, an unpicked gold choice is made for the player)
//   roadRule(g, p, e, o) can p build a road on edge e (options o)? null = the classic rule (Seafarers: land and coast edges, set-up on the main island)
//   roadBlocked(g, edge, id)  a road may never go here (the bots' road paths; Seafarers: ships and open sea)
//   nodeAllowed(g, n, setup)  may a settlement stand on node n at all (Seafarers: land only; set-up on the main island)
//   setupFilter          the bots' set-up candidates are checked with canBuildSettlement(setup) first (Seafarers: true)
//   afterProduce(g, goldOwed, gain)  after the normal cards of a roll (Seafarers: gold fields, cards of free choice)
//   thiefHexes(g, mover) the hexes the thief may move to; null = the classic robber rule (Seafarers: robber on land, pirate at sea)
//   thiefAllowed(g, hex, mover)  may the mover's thief go to this hex; null = the classic check
//   victims(g, hex, mover)  who can be robbed there; null = the classic owners of the corners (Seafarers' pirate: ship owners)
//   placeThief(g, hex)   put the robber (or pirate) on the hex; true when it was the pirate
//   onThiefPlaced(g)     after a confirmed move (Seafarers: the robber/pirate choice resets)
//   onThiefPrompt(g)     a person is asked to move the thief (Seafarers: robber or pirate is chosen again)
//   thiefNote            the note key of that prompt
//   ownsThiefPick(g) / chooseThief(g, p)  the bots' thief move comes from the module (Seafarers, except inside its own evaluation)
//   freePieces           free pieces (Road Building, set-up) are the module's choice of road or ship (Seafarers: true); then
//     aiFreePiece(g, p) / aiSetupPiece(g, p, node)  the bot's free piece { type, id } (null: none)
//   placeShip(g, p, edge, opts)  place a ship (undefined without ships)
//   aiShip(g, p)         the simple bots' ship step (false without ships); aiBuildShip(g, p, edge) a planned ship; aiMoveStep(g, p, plan) a free ship move
//   addGoals(g, p, ctx)  extra plan goals (ctx() gives { add, inc, strat, profile, roadReach }; Seafarers: coastal spots by ship)
//   seaStatic(g)         the static sea classes for the bots' road reach (null without sea)
//   planKey(g)           extra state in the plan memo key (Seafarers: the pirate)
//   onSettlement(g, p, node)  a settlement was built (Seafarers: the island bonus; returns it, else null)
//   onSetupRoad(g)       the set-up asks for the road after a settlement (Seafarers: road or ship, "road" first)
//   dealt(g, board, seeded)  the board was dealt (Seafarers: the pirate's hex)
//   toJSON(g) / shipEdges(g) / playerJSON(g, p)  the module's part of the saved game (null / undefined / {} without ships)
//   snapState(g) / restoreState(g, x)  the module's part of a search snapshot (core/state.js snapshot / restore; null / nothing without ships)
//   onPlaced(g, p, nodes, setup)  a road / settlement of p went on these corners (w81 Fog: the fog over the hexes they touch lifts)
//   determinizeHidden(g, rng)    the search samples what nobody can see on the board (w81 Fog: the unrevealed tiles; mc/determinize.js)
//   searchMoves(g, p)    sv-search: the module's own main-turn moves for the search's candidate list, as action data (Seafarers: every
//                        affordable ship, every free ship move); [] without. playSearchMove(g, p, a) plays one of them (true / false;
//                        undefined: not a move of this module). The search's own moves (builds, a card, bank trades) are the same for all.

import { COSTS_SEA } from "../core/constants.js";
import { hasResources } from "../core/state.js";
import { fogDealt, fogTouch, fogThiefHexes, fogToJSON, fogSnap, fogRestore, fogDeterminize, fogNodeOk, fogRoadOk, fogLiftAll } from "./fog.js"; // w81 Fog

export const CLASSIC_RULES = Object.freeze({
  id: "classic",
  bonusVP: () => 0,
  routeLength: () => null,
  shipsLeft: () => 0,
  onTurnStart: () => {},
  onRushInterval: () => {},
  roadRule: () => null,
  roadBlocked: () => false,
  nodeAllowed: () => true,
  setupFilter: false,
  afterProduce: () => {},
  thiefHexes: () => null,
  thiefAllowed: () => null,
  victims: () => null,
  placeThief: (g, hexId) => { g.robberHexId = hexId; return false; },
  onThiefPlaced: () => {},
  onThiefPrompt: () => {},
  thiefNote: "moveRobber",
  ownsThiefPick: () => false,
  chooseThief: () => null,
  freePieces: false,
  aiFreePiece: () => null,
  aiSetupPiece: () => null,
  placeShip: () => undefined,
  aiShip: () => false,
  aiBuildShip: () => false,
  aiMoveStep: () => false,
  addGoals: () => {},
  seaStatic: () => null,
  planKey: () => "",
  onSettlement: () => null,
  onSetupRoad: () => {},
  dealt: () => {},
  toJSON: () => null,
  shipEdges: () => undefined,
  playerJSON: () => ({}),
  snapState: () => null,
  restoreState: () => {},
  searchMoves: () => [],
  playSearchMove: () => undefined,
  onPlaced: () => {},
  determinizeHidden: () => {},
});
const hexKind = (g, hexId) => (g.geometry.hexes[hexId]?.resource === "sea" ? "pirate" : "robber"); // = the page's _seaHexKind

export const SEA_RULES = Object.freeze({
  ...CLASSIC_RULES,
  id: "seafarers",
  searchMoves: (g, p) => {
    const out = [];
    g.geometry.edges.forEach((e) => { if (g.canBuildShip(p, e.id, { free: false })) out.push({ type: "build", piece: "ship", edge: e.id }); });
    g.sea.movableShips(p).forEach((from) => g.sea.moveTargets(p, from).forEach((to) => out.push({ type: "moveShip", from, to })));
    return out;
  },
  playSearchMove: (g, p, a) => (a.type === "moveShip" ? !!g.sea.moveShip(p, a.from, a.to) : undefined),
  bonusVP: (g, p) => g.sea.bonusVP(p),
  routeLength: (g, p) => g.sea.tradeRouteLength(p),
  shipsLeft: (g, p) => g.sea.shipsLeft(p),
  onTurnStart: (g) => g.sea.onNewTurn(),
  onRushInterval: (g) => {
    if (g.pendingAction === "moveShip") { g.pendingAction = null; g.sea.moveSel = null; }
    g.sea.onNewTurn();
    g.players.forEach((p) => { if (g.sea.goldFor(p.id)) g._goldAuto(p); });
  },
  roadRule: (g, p, e, o) => g.sea.canBuildRoad(p, e, o, hasResources(p.resources, COSTS_SEA.road)),
  roadBlocked: (g, edge, id) => !!(edge.ship || g.sea.edgeKind(id) === "sea"),
  nodeAllowed: (g, n, setup) => !(!g.sea.nodeIsLand(n) || (setup && g.sea.islandOfNode(n) !== 0)),
  setupFilter: true,
  afterProduce: (g, goldOwed, gain) => { if (goldOwed.some((n) => n > 0)) g.sea.payGold(goldOwed, gain, g.isRush() ? null : g.currentPlayer); },
  thiefHexes: (g, mover) => g.sea.legalThiefHexes(mover, g.sea.thief, g.settings.friendlyRobber
    ? (h) => (h.resource === "sea" ? g.sea.hexTouchesShipOf(h, (o) => g._isRobberProtected(o, mover)) : g._hexTouchesProtected(h, mover)) : null),
  thiefAllowed: (g, hexId, mover) => { // judged for the piece that goes there (land: robber, sea: pirate)
    const prev = g.sea.thief;
    g.sea.thief = hexKind(g, hexId);
    try { return g._legalRobberHexes(mover).some((h) => h.id === hexId); } finally { g.sea.thief = prev; }
  },
  victims: (g, hexId, mover) => (g.geometry.hexes[hexId].resource === "sea" ? g.sea.shipVictims(hexId, mover, (o) => g._isRobberProtected(o, mover)) : null),
  placeThief: (g, hexId) => {
    const pirate = g.geometry.hexes[hexId].resource === "sea";
    if (pirate) g.sea.pirateHexId = hexId; else g.robberHexId = hexId;
    return pirate;
  },
  onThiefPlaced: (g) => { g.sea.thief = null; },
  onThiefPrompt: (g) => { g.sea.thief = null; g.sea.moveSel = null; },
  thiefNote: "moveRobberSea",
  ownsThiefPick: (g) => !g.sea._evalRobber,
  chooseThief: (g, p) => g.sea.chooseThiefHex(p),
  freePieces: true,
  aiFreePiece: (g, p) => g.sea.aiFreePiece(p),
  aiSetupPiece: (g, p, node) => g.sea.aiSetupPiece(p, node),
  placeShip: (g, p, edge, opts) => g.sea.placeShip(p, edge, opts),
  aiShip: (g, p) => g.sea.aiSimpleShip(p),
  aiBuildShip: (g, p, edge) => g.sea.aiBuildShip(p, edge),
  aiMoveStep: (g, p, plan) => g.sea.aiMoveStep(p, plan),
  addGoals: (g, p, ctx) => g.sea.addSeaGoals(p, ctx()),
  seaStatic: (g) => g.sea._seaStatic(),
  planKey: (g) => `|${g.sea.pirateHexId}`,
  onSettlement: (g, p, node) => g._seaOnSettlement(p, node), // src/seafarers/ui.js: the bonus + its note
  onSetupRoad: (g) => { g.sea.setupPiece = "road"; },
  dealt: (g, B, seeded) => { if (B.pirate != null || !seeded) g.sea.pirateHexId = B.pirate; },
  toJSON: (g) => g.sea.toJSON(),
  shipEdges: (g) => g.geometry.edges.filter((e) => e.ship).map((e) => e.id),
  playerJSON: (g, p) => ({ ships: [...p.ships] }),
  snapState: (g) => {
    const edges = g.geometry.edges;
    return { es: Uint8Array.from(edges, (e) => (e.ship ? 1 : 0)), pirate: g.sea.pirateHexId, built: [...g.sea.builtThisTurn], moved: [...g.sea.moved], bonus: JSON.parse(JSON.stringify(g.sea.bonus)), bonusNode: { ...g.sea.bonusNode }, gold: JSON.parse(JSON.stringify(g.sea.gold)), thief: g.sea.thief };
  },
  restoreState: (g, x) => {
    const edges = g.geometry.edges;
    for (let i = 0; i < edges.length; i++) edges[i].ship = !!x.es[i];
    const q = g.sea; q.pirateHexId = x.pirate; q.builtThisTurn = new Set(x.built); q.moved = new Set(x.moved);
    q.bonus = JSON.parse(JSON.stringify(x.bonus)); q.bonusNode = { ...x.bonusNode }; q.gold = JSON.parse(JSON.stringify(x.gold)); q.thief = x.thief;
  },
});

// w81 Fog: the classic rules plus the fog (./fog.js; its state is game.fog)
export const FOG_RULES = Object.freeze({
  ...CLASSIC_RULES,
  id: "fog",
  dealt: (g, B) => fogDealt(g, B),
  roadRule: (g, p, e) => fogRoadOk(g, e), // not across open water (land or fog on a side); the classic rule decides the rest
  nodeAllowed: (g, n, setup) => fogNodeOk(g, n, setup), // revealed land at the corner; the set-up's settlements stand at the clear band
  setupFilter: true,
  onPlaced: (g, p, nodes, setup) => { fogTouch(g, p, nodes, setup); },
  thiefHexes: (g, mover) => fogThiefHexes(g, mover),
  toJSON: (g) => fogToJSON(g),
  snapState: (g) => (g.fog ? fogSnap(g) : null),
  restoreState: (g, x) => fogRestore(g, x),
  determinizeHidden: (g, rng) => fogDeterminize(g, rng),
  planKey: (g) => `|f${g.fog?.ver ?? 0}`,
  liftAll: (g) => fogLiftAll(g), // the screen's game at its end (src/game.js): the review shows the whole island
});

/** The rule module of a variant descriptor. */
export const rulesFor = (V) => (V?.caps?.ships ? SEA_RULES : V?.caps?.fog ? FOG_RULES : CLASSIC_RULES);
