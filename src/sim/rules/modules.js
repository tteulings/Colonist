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

export const CLASSIC_RULES = Object.freeze({
  id: "classic",
  bonusVP: () => 0,
  routeLength: () => null,
  shipsLeft: () => 0,
  onTurnStart: () => {},
  onRushInterval: () => {},
});

export const SEA_RULES = Object.freeze({
  ...CLASSIC_RULES,
  id: "seafarers",
  bonusVP: (g, p) => g.sea.bonusVP(p),
  routeLength: (g, p) => g.sea.tradeRouteLength(p),
  shipsLeft: (g, p) => g.sea.shipsLeft(p),
  onTurnStart: (g) => g.sea.onNewTurn(),
  onRushInterval: (g) => {
    if (g.pendingAction === "moveShip") { g.pendingAction = null; g.sea.moveSel = null; }
    g.sea.onNewTurn();
    g.players.forEach((p) => { if (g.sea.goldFor(p.id)) g._goldAuto(p); });
  },
});

/** The rule module of a variant descriptor. */
export const rulesFor = (V) => (V?.caps?.ships ? SEA_RULES : CLASSIC_RULES);
