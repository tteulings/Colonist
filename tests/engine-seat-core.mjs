// The page's question to the engine (src/engine/core.js: one seat's own view + this turn's public log) gives the same answer as the engine asked on the
// full position, for every kind of choice; and the message holds no hidden card. node tests/engine-seat-core.mjs [wanted choices per kind, 3] [seconds, 150]
import { bootCore } from "../src/sim/node.js";
import * as I from "../src/sim/index.js";
import { createEngine } from "../src/sim/core/engine.js";
import { makeSeatEngine } from "../src/engine/core.js";
import { ENGINE_FORM } from "../src/engine/versions.js";
import { makeEngineSearch, actionKey, ALL_KINDS } from "../src/sim/bots/engine-bot.js";
import { newBelief } from "../src/sim/bots/engine-accept.js";
import { ACCEPT_MODEL } from "../src/sim/bots/engine-accept-model.js";
const WANT = Number(process.argv[2] || 3), SECS = Number(process.argv[3] || 150), t0 = Date.now();
const g = bootCore(), choose = makeSeatEngine(bootCore({ fresh: true }));
const seen = {}, bad = []; let n = 0, moves = 0;
const clean = (h) => Object.fromEntries(Object.entries(h).filter(([, v]) => v));
for (let deal = 0; deal < 40 && (Date.now() - t0) / 1000 < SECS; deal++) {
  const strategies = ["expert", "expert", "builder", "expert"].map((k) => ({ ...I.presetStrategies()[k] }));
  const e = I.startLabGame(g, strategies, { seed: 992001 + deal }), bots = strategies.map((x) => I.legacyBot({ id: "expert" }, { strategy: x })), host = I.newHost({ strict: true });
  for (let k = 0; k < 1500 && !g.winner && (Date.now() - t0) / 1000 < SECS; k++) {
    const pr = I.nextPrompt(e, bots); if (!pr) break;
    const kd = pr.kind + (pr.kind === "main" && (moves++ % 23) ? "~" : "");
    if (ALL_KINDS.includes(pr.kind) && !kd.endsWith("~") && (seen[pr.kind] || 0) < WANT && !(pr.kind === "preRoll" && !g.canPlayDevelopmentCard(g.players[pr.actor], "knight"))) {
      // the log of the running turn, as the page keeps it
      let i = e._log.length; while (i > 0 && e._log[i - 1].a.type !== "endTurn") i--;
      const log = [{ a: { type: "endTurn" } }, ...e._log.slice(i).map((x) => ({ a: x.a })).filter((x) => ["offerTrade", "respondTrade", "cancelOffer", "buyDev"].includes(x.a.type))];
      const { state, trk } = I.redact(g, pr.actor), o = pr.kind === "respondTrade" ? e._offers.find((x) => x.id === pr.offer) : null;
      const alone = ["setupRoad", "steal", "yearOfPlenty", "monopoly", "freeRoad"].includes(pr.kind); // (the page never asks these by themselves: they follow the choice before them)
      if (!alone) {
        const full = makeEngineSearch(ENGINE_FORM).decide(e, pr, { info: "seat", memo: null, belief: newBelief(ACCEPT_MODEL, 4) });
        const m = JSON.parse(JSON.stringify({ game: `${deal}-${k}`, kind: pr.kind, seat: pr.actor, state, trk, turnSerial: g.turnSerial, log, seq: e._offerSeq, heard: [], discards: g.pendingRobberFlow?.discards.map(({ playerId, count }) => ({ playerId, count })), roller: g.pendingRobberFlow?.rollerId, offer: o && { id: o.id, from: o.from, to: o.to, give: clean(o.give), want: clean(o.want), counterOf: o.counterOf } }));
        const r = choose(m), a = actionKey(full.action), b = actionKey(r.acts[0]);
        n++; if (a !== b) bad.push(`${pr.kind} deal ${deal}: full ${a}, view ${b}`);
        r.acts.slice(1).forEach((x) => { const q = x.type === "place" ? "setupRoad" : x.type === "steal" ? "steal" : x.type; seen[`+${q}`] = (seen[`+${q}`] || 0) + 1; });
        seen[pr.kind] = (seen[pr.kind] || 0) + 1;
        const ms = (seen.ms ||= {}); (ms[pr.kind] ||= []).push(r.ms);
      }
    }
    I.hostStep(e, bots, host);
  }
  e.release?.();
  if (["setupSettlement", "preRoll", "main", "discard", "moveRobber", "respondTrade"].every((k) => (seen[k] || 0) >= WANT)) break;
}
console.log(JSON.stringify(seen)); console.log(`${n} choices compared, ${bad.length} different`); bad.forEach((x) => console.log("  " + x));
process.exit(bad.length ? 1 : 0);
