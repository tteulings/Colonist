// A headless game for Node (old door, kept for its callers): lane R's bootCore() of src/sim/node.js, the rules engine with the headless host and
// the game-side mixins, prepared the way the Master search prepares it. Booted once per process (a second call returns the same game).
//   const game = await bootHeadless();  const engine = newGame(game, { seats: 4, seed: 7 });
import { bootCore } from "../sim/node.js";
export async function bootHeadless() { return bootCore(); }
