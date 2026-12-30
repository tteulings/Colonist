// One own offer a turn, also when the partner answers with a counter-offer. node tests/engine-offer-limit.mjs [positions, 40] [seconds, 100]
// Asked of the engine's real counter (sim/bots/engine-trade.js, which reads the turn's public log the page keeps): in a position where offers are open,
// none is left after the seat's own offer was refused, countered (the counter refused or taken) or taken. Another seat's offer and a counter-offer this seat
// made itself take nothing away. Then the whole question of the page (src/engine/core.js): where the engine chose to offer, it does not offer again.
import { bootCore } from "../src/sim/node.js";
import * as I from "../src/sim/index.js";
import { tradeOffers } from "../src/sim/bots/engine-trade.js";
import { makeSeatEngine } from "../src/engine/core.js";
import { ENGINE_FORM } from "../src/engine/options.js";
const WANT = Number(process.argv[2] || 40), SECS = Number(process.argv[3] || 100), t0 = Date.now(), left = () => SECS - (Date.now() - t0) / 1000;
const g = bootCore(), choose = makeSeatEngine(bootCore({ fresh: true })), bad = [], did = { positions: 0, asked: 0, offered: 0, again: 0 };
const END = { a: { type: "endTurn" } }, lim = { info: "seat", max: 40, maxDeals: ENGINE_FORM.maxDeals, maxOffersPerTurn: ENGINE_FORM.maxOffersPerTurn };
const R = ["wood", "brick", "sheep", "wheat", "ore"], swap1 = (h) => { const k = Object.keys(h).find((r) => h[r]); return { [R[(R.indexOf(k) + 1) % 5]]: 1 }; };
/** The turn after this offer: id is the offer's number; [name, log, number of the last offer, offers left?] */
function turns(seat, a, id) {
  const q = a.to === "all" ? (seat + 1) % 4 : a.to[0], to = a.to === "all" ? [0, 1, 2, 3].filter((x) => x !== seat) : a.to, o = { a: { actor: seat, type: "offerTrade", to, give: a.give, want: a.want } };
  const c = { a: { actor: q, type: "respondTrade", offer: id, answer: "counter", give: a.want, want: swap1(a.give) } }, ans = (actor, offer, answer) => ({ a: { actor, type: "respondTrade", offer, answer } });
  const theirs = { a: { actor: q, type: "offerTrade", to: [seat], give: a.want, want: a.give } }, mine = { a: { actor: seat, type: "respondTrade", offer: id, answer: "counter", give: swap1(a.want), want: a.want } };
  return [["refused", [END, o, ...to.map((x) => ans(x, id, "reject"))], id, false], ["countered, the counter refused", [END, o, c, ans(seat, id + 1, "reject")], id + 1, false], ["countered, the counter taken", [END, o, c, ans(seat, id + 1, "accept")], id + 1, false],
    ["taken", [END, o, ans(q, id, "accept")], id, false], ["another seat's offer refused", [END, theirs, ans(seat, id, "reject")], id, true], ["its own counter to another's offer refused", [END, theirs, mine, ans(q, id + 1, "reject")], id + 1, true]];
}
for (let deal = 0; deal < 40 && did.positions < WANT && left() > 0; deal++) {
  const st = ["expert", "expert", "builder", "expert"].map((k) => ({ ...I.presetStrategies()[k] })), e = I.startLabGame(g, st, { seed: 993001 + deal }), bots = st.map((x) => I.legacyBot({ id: "expert" }, { strategy: x })), host = I.newHost({ strict: true });
  for (let k = 0, m = 0; k < 1500 && !g.winner && did.positions < WANT && left() > 0; k++) {
    const pr = I.nextPrompt(e, bots); if (!pr) break;
    if (pr.kind === "main" && m++ % 7 === 0) {
      const keep = [e._log, e._offerSeq], seat = pr.actor, ask = (log, seq) => { e._log = log; e._offerSeq = seq; try { return tradeOffers(e, seat, lim).list; } finally { [e._log, e._offerSeq] = keep; } };
      const open = ask([END], 5);
      if (open.length) {
        did.positions++;
        for (const [name, log, seq, some] of turns(seat, open[0].action, 6)) if ((ask(log, seq).length > 0) !== some) bad.push(`deal ${deal} step ${k}: ${name}: ${some ? "no offers left" : "still offers"}`);
        if (did.again < 3 && left() > 20) {
          const { state, trk } = I.redact(g, seat), q = (log, seq, id) => choose(JSON.parse(JSON.stringify({ game: id, kind: "main", seat, state, trk, turnSerial: g.turnSerial, log, seq, heard: [] }))).acts[0];
          const a = q([END], 5, `${deal}-${k}`); did.asked++;
          if (a.type === "offerTrade") { did.offered++; for (const [name, log, seq] of turns(seat, a, 6).slice(0, 2)) { did.again++; const b = q(log, seq, `${deal}-${k}-${name}`); if (b.type === "offerTrade") bad.push(`deal ${deal} step ${k}: offers again after: ${name}`); } }
        }
      }
    }
    I.hostStep(e, bots, host);
  }
  e.release?.();
}
console.log(JSON.stringify(did)); bad.slice(0, 12).forEach((x) => console.log("  " + x));
const ok = !bad.length && did.positions >= Math.min(WANT, 10) && did.again > 0; console.log(ok ? "PASS: one own offer a turn" : `FAIL: ${bad.length} wrong${did.again ? "" : ", the engine never chose an offer (nothing was tested end to end)"}`); process.exit(ok ? 0 : 1);
