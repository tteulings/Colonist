// Binds the adapters to the registry, so createBot("expert") plays (moved from src/bots/index.js in lane R; the package index loads it, so
// every user of the package can play a bot). The old path src/bots/index.js re-exports the registry, the engine, the host loop and this.
// (src/bots/index.js also loaded the page's in-app host, src/bots/inapp.js; a probe's mute without a page is now the package's own default,
// src/sim/bots/probe.js, and the page loads inapp.js itself, from game.js.)
import { listBots, setBotFactory } from "./registry.js";
import { legacyBot } from "./legacy.js";
import { searchBot } from "./search-bot.js";

listBots().forEach((e) => {
  const meta = { id: e.id, name: e.name, level: e.level, needs: e.needs };
  if (e.needs.sim) setBotFactory(e.id, (opts = {}) => searchBot(meta, { strategy: e.strategy, ...opts }));
  else setBotFactory(e.id, (opts = {}) => legacyBot(meta, { strategy: e.strategy, ...opts }));
});
// a hand-tuned mix of dials (the AI Lab's "custom mix"): the strategy decides which legacy planner runs
export function botForStrategy(strategy, opts = {}) {
  const e = listBots().find((x) => x.strategy.policy === strategy.policy && x.needs.sim) || null;
  const meta = { id: "custom", name: "Custom", level: 3, needs: {} };
  return e && opts.agent ? searchBot({ ...meta, id: e.id, needs: e.needs }, { strategy, ...opts }) : legacyBot(meta, { strategy });
}

import { startLabGame, runSync, newHost } from "./host.js";
/**
 * A lab game played by the host loop (ai-analysis.js `_labSimStart(strategies, { host: <this module>, ... })`): same seed, board, set-up and dials as the
 * legacy lab loop, and the same game to the move (tests/golden/run.mjs --host), but every decision is a Bot's `decide` judged by the engine.
 * `o.agents`: search agents per seat (Worker / golden harness). Returns { engine, bots, host, step(turns) -> { done, winner, turns } }.
 */
export function labSession(g, strategies, o = {}) {
  const engine = startLabGame(g, strategies, o);
  const list = Array.isArray(strategies) ? strategies : g.players.map((p) => p.strategy);
  const bots = list.map((st, i) => botForStrategy(st, o.agents?.[i] ? { agent: o.agents[i] } : {}));
  const host = newHost({ seed: o.seed });
  return { engine, bots, host, step: (turns) => { const r = runSync(engine, bots, { host, maxTurns: turns }); if (r.done) engine.release(); return { done: r.done, winner: r.winner, turns: r.turns }; } };
}
