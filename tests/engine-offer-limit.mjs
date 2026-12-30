// The limit on own offers a turn (ENGINE_FORM.maxOffersPerTurn, four), also when the partner answers with a counter-offer. node tests/engine-offer-limit.mjs [positions, 40] [seconds, 100]
// Asked of the engine's real counter (sim/bots/engine-trade.js, which reads the turn's public log the page keeps): in a position where offers are open,
// none is left after so many own offers, the last one refused or countered
// (the counter refused or taken), nor after a closed deal; one offer fewer leaves some. Another seat's offer and a counter-offer this seat
// made itself take nothing away. Then the whole question of the page (src/engine/core.js): where the engine chose to offer, it does not offer again.
import { bootCore } from "../src/sim/node.js";
import * as I from "../src/sim/index.js";
import { tradeOffers } from "../src/sim/bots/engine-trade.js";
import { makeSeatEngine } from "../src/engine/core.js";
import { ENGINE_FORM } from "../src/engine/versions.js";
const WANT = Number(process.argv[2] || 40), SECS = Number(process.argv[3] || 100), t0 = Date.now(), left = () => SECS - (Date.now() - t0) / 1000;
const g = bootCore(), choose = makeSeatEngine(bootCore({ fresh: true })), bad = [], did = { positions: 0, asked: 0, offered: 0, again: 0 };
const END = { a: { type: "endTurn" } }, lim = { info: "seat", max: 40, maxDeals: ENGINE_FORM.maxDeals, maxOffersPerTurn: ENGINE_FORM.maxOffersPerTurn };
const N = ENGINE_FORM.maxOffersPerTurn, R = ["wood", "brick", "sheep", "wheat", "ore"], swap1 = (h) => { const k = Object.keys(h).find((r) => h[r]); return { [R[(R.indexOf(k) + 1) % 5]]: 1 }; };
/** A turn's log after these own offers (all refused but the last, which ends as `how`), or after another seat's offer. -> { log, seq } */
function turn(seat, offers, how) {
  const log = [END]; let id = 5; const say = (actor, offer, answer, more) => log.push({ a: { actor, type: "respondTrade", offer, answer, ...more } });
  offers.forEach((a, i) => {
    const to = a.to === "all" ? [0, 1, 2, 3].filter((x) => x !== seat) : a.to, q = to[0], o = ++id, last = i === offers.length - 1; log.push({ a: { actor: seat, type: "offerTrade", to, give: a.give, want: a.want } });
    if (!last || how === "refused") { to.forEach((x) => say(x, o, "reject")); return; }
    if (how === "taken") { say(q, o, "accept"); return; }
    say(q, o, "counter", { give: a.want, want: swap1(a.give) }); say(seat, ++id, how === "countered, the counter taken" ? "accept" : "reject");
  });
  if (how === "theirs") { const a = offers.theirs, q = (seat + 1) % 4; log.push({ a: { actor: q, type: "offerTrade", to: [seat], give: a.want, want: a.give } }); say(seat, ++id, "counter", { give: swap1(a.want), want: a.want }); say(q, ++id, "reject"); }
  return { log, seq: id };
}
const CUT = ["refused", "countered, the counter refused", "countered, the counter taken", "taken"];
for (let deal = 0; deal < 40 && did.positions < WANT && left() > 0; deal++) {
  const st = ["expert", "expert", "builder", "expert"].map((k) => ({ ...I.presetStrategies()[k] })), e = I.startLabGame(g, st, { seed: 993001 + deal }), bots = st.map((x) => I.legacyBot({ id: "expert" }, { strategy: x })), host = I.newHost({ strict: true });
  for (let k = 0, m = 0; k < 1500 && !g.winner && did.positions < WANT && left() > 0; k++) {
    const pr = I.nextPrompt(e, bots); if (!pr) break;
    if (pr.kind === "main" && m++ % 7 === 0) {
      const keep = [e._log, e._offerSeq], seat = pr.actor, ask = (log, seq) => { e._log = log; e._offerSeq = seq; try { return tradeOffers(e, seat, lim).list; } finally { [e._log, e._offerSeq] = keep; } };
      const open = ask([END], 5);
      if (open.length > N) {
        did.positions++; const o = open.map((x) => x.action), left_ = (T) => ask(T.log, T.seq).length;
        for (const how of CUT) if (left_(turn(seat, o.slice(0, N), how))) bad.push(`deal ${deal} step ${k}: still offers after ${N}, the last ${how}`);
        for (const how of CUT.slice(2)) if (left_(turn(seat, o.slice(0, 1), how))) bad.push(`deal ${deal} step ${k}: still offers after a closed deal (${how})`);
        if (left_(turn(seat, o.slice(0, N - 1), CUT[1]))) did.fewer = (did.fewer || 0) + 1; // (what is left may also be no better than what was refused)
        if (!left_(turn(seat, Object.assign([], { theirs: o[0] }), "theirs"))) bad.push(`deal ${deal} step ${k}: another seat's offer, and its own counter to it, took its offers away`);
        if (did.again < 3 && left() > 20) {
          const { state, trk } = I.redact(g, seat), q = (T, id) => choose(JSON.parse(JSON.stringify({ game: id, kind: "main", seat, state, trk, turnSerial: g.turnSerial, log: T.log, seq: T.seq, heard: [] }))).acts[0];
          const a = q({ log: [END], seq: 5 }, `${deal}-${k}`); did.asked++;
          if (a.type === "offerTrade") { did.offered++; for (const how of CUT.slice(0, 2)) { did.again++; if (q(turn(seat, [...o.slice(0, N - 1), a], how), `${deal}-${k}-${how}`).type === "offerTrade") bad.push(`deal ${deal} step ${k}: the engine offers a fifth time, the last ${how}`); } }
        }
      }
    }
    I.hostStep(e, bots, host);
  }
  e.release?.();
}
console.log(JSON.stringify(did)); bad.slice(0, 12).forEach((x) => console.log("  " + x));
const ok = !bad.length && did.positions >= Math.min(WANT, 10) && did.again > 0 && did.fewer > 0; console.log(ok ? `PASS: at most ${N} own offers a turn, none after a closed deal` : `FAIL: ${bad.length} wrong${did.again ? "" : ", the engine never chose an offer (nothing was tested end to end)"}`); process.exit(ok ? 0 : 1);
