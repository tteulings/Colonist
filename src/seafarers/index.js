// Seafarers, page side: the package's Seafarers names (rules, scenario data) plus the game-side UI mixin and the board art. A barrel only:
// the bot mixin (src/sim/bots/seafarers-ai.js) is installed by installSeaAI() where a Seafarers game is dealt, not by importing this file.
export { Seafarers, layoutHexes, mainCenter, ISLAND_TILES, PIRATE_START, WIN_POINTS, SHIP_LIMIT, SHIP_COST } from "../sim/index.js";
export { SeaGame } from "./ui.js";
export { drawClassicSea } from "./render.js";
