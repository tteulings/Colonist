// w55 RULE TIERS: one shared ladder of human rules for the base mechanics, Basis -> Gevorderd -> Expert, built from the bot levels (src/sim/bots/registry.js):
//   Basis      = what the Easy bot ("beginner") weighs: placement simple, expansion simple, trading conservative, dev cards reactive, awareness none
//   Gevorderd  = what the Medium bot ("intermediate") weighs: placement medium, expansion medium, trading balanced, dev cards reactive, awareness basic
//   Expert     = what the Hard bot ("expert", the review's reference player) weighs: placement complex, expansion complex, dev cards strategic, awareness advanced
// Basis is also the Simple rules bot ("simple"): both basic bots share one rule set (src/sim/bots/basis.js BASIS: a spot tie to more kinds of resource,
// a city before a settlement, the robber on the leader's tile with the most dots). The scores are the bots' own (game-core getNodeProductionScore and its terms, _aiRobberCandidates); where a bot level has no option-level score the
// puzzles can read (the build plan needs the whole hand and the plan's turns), the tier is a label rule that says what that level considers (MOVES below,
// listed as a difference in docs/design/rule-tiers.md). Nothing here changes a bot. Read by the puzzle difficulty and its reveal (src/puzzle.js findOf,
// src/puzzle-ui.js) and the lessons (src/lessons-data.js: each category's tier rules). Pure: no DOM.
import { presetStrategies } from "./sim/bots/registry.js";
import { GameCore } from "./sim/rules/game-core.js";
import { PIPS } from "./sim/core/constants.js";
import { BASIS } from "./sim/bots/basis.js";

/** the tiers, lowest first: id, names [en, nl], the bot level whose dials define it */
export const TIERS = [
  { id: "basis", n: 1, name: ["Basic", "Basis"], bot: "beginner" },
  { id: "gevorderd", n: 2, name: ["Advanced", "Gevorderd"], bot: "intermediate" },
  { id: "expert", n: 3, name: ["Expert", "Expert"], bot: "expert" },
];
/** the dials of a tier (a fresh copy of its bot's strategy) */
export const dialsOf = (tier) => ({ ...(presetStrategies()[TIERS[tier - 1]?.bot] || {}) });

/** the rules per mechanic and tier, [en, nl]: what each tier adds (the lessons show these; the puzzle reveal names the one that decides) */
export const RULES = {
  setup: {
    basis: { dots: ["Basic rule: the most dots", "Basisregel: de meeste stippen"], kinds: ["Basic rule: as many dots, more kinds of resource", "Basisregel: evenveel stippen, meer soorten grondstof"] },
    gevorderd: { variety: ["Advanced: more kinds of resource", "Gevorderd: meer soorten grondstof"], scarcity: ["Advanced: a resource you don't make yet", "Gevorderd: een grondstof die je nog niet maakt"],
      port: ["Advanced: a harbour that fits", "Gevorderd: een haven die past"], contest: ["Advanced: a spot a rival is heading for", "Gevorderd: een plek waar een tegenstander heen bouwt"] },
    expert: { sets: ["Expert: a resource set (ore + grain, lumber + brick)", "Expert: een set (erts + graan, hout + steen)"], magnet: ["Expert: fewer robber magnets (6 and 8)", "Expert: minder rovermagneten (6 en 8)"],
      scarcity: ["Expert: a resource you lack that is rare on this board", "Expert: een grondstof die je mist en die schaars is op dit bord"], port: ["Expert: a 2:1 harbour for what you make", "Expert: een 2:1-haven voor wat je maakt"],
      plan: ["Expert: the whole plan (sets, scarcity, harbours, magnets)", "Expert: het hele plan (sets, schaarste, havens, magneten)"] },
  },
  robber: {
    basis: { block: ["Basic rule: the leader's tile with the most dots, never your own", "Basisregel: het vak van de leider met de meeste stippen, nooit je eigen"] },
    gevorderd: { rich: ["Advanced: block the player ahead and steal from a big hand", "Gevorderd: blokkeer wie voorstaat en steel uit een grote hand"] },
    expert: { leader: ["Expert: hunt the leader, most of all near the end", "Expert: jaag op de leider, vooral aan het eind"] },
  },
  build: {
    basis: { order: ["Basic rule: build what you can, a city first, then a settlement, a road, a dev card", "Basisregel: bouw wat kan, eerst een stad, dan een dorp, een weg, een ontwikkelkaart"] },
    gevorderd: { gain: ["Advanced: the most points and production for your cards", "Gevorderd: de meeste punten en productie voor je kaarten"] },
    expert: { race: ["Expert: race for Longest road and the harbours you can reach", "Expert: race om de langste weg en de havens die je haalt"] },
  },
  trade: {
    basis: { finish: ["Basic rule: trade only to finish a build", "Basisregel: ruil alleen om een bouw af te maken"] },
    gevorderd: { gain: ["Advanced: a trade that buys the most points and production", "Gevorderd: een ruil die de meeste punten en productie oplevert"] },
    expert: { race: ["Expert: a trade that wins a race", "Expert: een ruil die een race wint"] },
  },
  dev: {
    basis: { spare: ["Basic rule: a dev card with spare cards", "Basisregel: een ontwikkelkaart met kaarten over"] },
    gevorderd: { gain: ["Advanced: a dev card when no build pays more", "Gevorderd: een ontwikkelkaart als geen bouw meer oplevert"] },
    expert: { army: ["Expert: chase Largest army", "Expert: jaag op de grootste riddermacht"] },
  },
};
export const ENGINE_ONLY = ["No simple rule finds this one: the simulation sees something extra", "Geen vaste regel vindt deze: de simulatie ziet iets extra's"];

/** the option a score list picks: the one strictly on top, or null on a tie at the top (a tie is not a find); sc: [[main, tie-break]] */
export function topOf(sc) {
  let b = 0; for (let k = 1; k < sc.length; k++) { const d = sc[k][0] - sc[b][0] || (sc[k][1] || 0) - (sc[b][1] || 0); if (d > 1e-9) b = k; }
  return sc.some((x, k) => k !== b && Math.abs(x[0] - sc[b][0]) <= 1e-9 && Math.abs((x[1] || 0) - (sc[b][1] || 0)) <= 1e-9) ? null : b;
}
/** the term that carries option 0 past its strongest rival (ranked by sc), among keys [[term, rule]] */
function carrier(sc, terms, keys) {
  const k2 = sc.map((x, k) => [x[0], k]).slice(1).sort((a, b) => b[0] - a[0])[0][1]; let best = null;
  keys.forEach(([k, rule]) => { const d = (terms[0][k] || 0) - (terms[k2][k] || 0); if (d > 1e-6 && (!best || d > best.d)) best = { d, rule }; });
  return best?.rule || null;
}
const C = GameCore.prototype;
/** a game-shaped position (src/puzzle.js puzzleGame) made scoreable: the bots' scoring methods, each node's harbours */
export function scoreable(g) {
  const G = g.geometry;
  G.nodes.forEach((n) => { n.ports = []; });
  (g.ports || []).forEach((q) => (G.edges[q.edgeId]?.nodes || []).forEach((n) => { if (!G.nodes[n].ports.includes(q.type)) G.nodes[n].ports.push(q.type); }));
  ["getNodeProductionScore", "_nodeScoreFast", "getResourceIncomeProfile", "_aiBoardScarcity", "_aiRobberCandidates", "_aiStrat", "_isRobberProtected"].forEach((k) => { g[k] = C[k]; });
  g.winPoints ||= 10; g.settings ||= {};
  return g;
}

/** START SPOT: the lowest tier whose placement score picks nodes[0] -> { tier (0 = none), rule }. g: scoreable(), me: the player ({ id, settlements, cities }) */
export function spotTier(g, me, nodes) {
  const at = (tier) => nodes.map((n) => { const parts = { terms: {} }; const P = { ...me, strategy: dialsOf(tier) }; return { v: C.getNodeProductionScore.call(g, n, P, null, parts), t: parts.terms }; });
  const s1 = at(1), kinds = (n) => new Set(g.geometry.nodes[n].adjacentHexes.map((h) => g.geometry.hexes[h]).filter((h) => h.number && h.resource !== "desert").map((h) => h.resource)).size;
  const k1 = s1.map((x, i) => [Math.round(x.v * 1e6) / 1e6, BASIS.spotTie === "kinds" ? kinds(nodes[i]) : 0]);
  if (topOf(k1) === 0) return { tier: 1, rule: k1.slice(1).every((x) => x[0] < k1[0][0]) ? RULES.setup.basis.dots : RULES.setup.basis.kinds };
  const s2 = at(2), R2 = RULES.setup.gevorderd;
  if (topOf(s2.map((x) => [x.v])) === 0) return { tier: 2, rule: carrier(s2.map((x) => [x.v]), s2.map((x) => x.t), [["scarcity", R2.scarcity], ["variety", R2.variety], ["port", R2.port], ["contest", R2.contest]]) || R2.variety };
  const s3 = at(3), R3 = RULES.setup.expert;
  s3.forEach((x, k) => { x.t.bscar = (x.t.scarcity || 0) - (s2[k].t.scarcity || 0); x.t.bport = (x.t.port || 0) - (s2[k].t.port || 0); }); // (what the complex level adds to the medium terms)
  if (topOf(s3.map((x) => [x.v])) === 0) return { tier: 3, rule: carrier(s3.map((x) => [x.v]), s3.map((x) => x.t), [["sets", R3.sets], ["magnet", R3.magnet], ["bscar", R3.scarcity], ["bport", R3.port]]) || R3.plan };
  return { tier: 0, rule: ENGINE_ONLY };
}
/** ROBBER: the lowest tier whose robber score (_aiRobberCandidates at its awareness) picks hexes[0]. players: [{ id, publicVictoryPoints, resources }] */
export function robberTier(g, me, hexes) {
  const R = RULES.robber, rules = [R.basis.block, R.gevorderd.rich, R.expert.leader];
  if (BASIS.robber === "leader") { // the basic rule (src/sim/bots/ai-rules.js _rulesRobber): the leader's tile with the most dots (cities twice), never your own; then all opponents' dots
    const G = g.geometry, opp = g.players.filter((q) => q.id !== me.id), lead = opp.reduce((b, q) => (!b || q.publicVictoryPoints > b.publicVictoryPoints ? q : b), null);
    const sc = hexes.map((h) => { const hx = G.hexes[h], pips = hx.number && hx.resource !== "desert" ? PIPS[hx.number] || 0 : 0; let own = false, ld = 0, any = 0;
      hx.nodes.forEach((id) => { const n = G.nodes[id]; if (n.owner == null || n.structure == null) return; const k = n.structure === "city" ? 2 : 1; if (n.owner === me.id) own = true; else { any += pips * k; if (lead && n.owner === lead.id) ld += pips * k; } });
      return own ? [-1, 0] : [ld, any]; });
    if (topOf(sc) === 0) return { tier: 1, rule: RULES.robber.basis.block };
  }
  for (let tier = BASIS.robber === "leader" ? 2 : 1; tier <= 3; tier++) {
    const P = { ...me, strategy: dialsOf(tier) }, sc = C._aiRobberCandidates.call(g, P, hexes.map((h) => g.geometry.hexes[h]));
    if (topOf(sc.map((x) => [x.score])) === 0) return { tier, rule: rules[tier - 1] };
  }
  return { tier: 0, rule: ENGINE_ONLY };
}

// ── MOVES (build, trade, dev, end): read off an option's words. The bots plan a build over turns (_aiPlan: value per expected turn), which a single
// position's option list does not carry, so each tier is the rule its level follows, said as a score on the option:
//   Basis (expansion simple, BASIS.build): the basic bots' order, a city, a settlement, a road, a dev card (more dots first within one); a trade counts as the build it
//     finishes, after that build without a trade (trading conservative); End turn last
//   Gevorderd (expansion medium): points and production now: a city or settlement 10 + its dots, a dev card 4, a road 1 + a quarter of the dots it heads to,
//     a bank trade alone 0.5, End turn 0, a trade first 0.5 less
//   Expert (expansion complex, dev cards strategic): as Gevorderd, plus the races: a road that takes Longest road counts 2 points (20), a dev card 5 ──
const DOTS_RE = /(Lumber|Brick|Wool|Grain|Ore|Gold) (\d+)/g;
export const labDots = (l) => { let n = 0; for (const m of String(l || "").matchAll(DOTS_RE)) n += PIPS[+m[2]] || 0; return n; };
const tailOf = (l) => (l.includes(", then ") ? l.slice(l.indexOf(", then ") + 7) : l);
const ORDER = (t) => (/^City on/.test(t) ? (BASIS.build === "city" ? 0 : 1) : /^Settlement on/.test(t) ? (BASIS.build === "city" ? 1 : 0) : /^Road|Longest road/.test(t) ? 2 : /^(Dev card|Development card|Play )/.test(t) ? 3 : /^Bank trade/.test(t) ? 4 : 5);
function moveScore(l, tier) {
  const tail = tailOf(l), pre = tail === l ? 0 : -0.5;
  if (tier === 1) return [-ORDER(tail) + pre * 0.1, labDots(tail)];
  if (/^(City|Settlement) on/.test(tail)) return [10 + labDots(tail) + pre];
  if (/Longest road/i.test(tail)) return [(tier === 3 ? 20 : 1) + pre];
  if (/^(Dev card|Development card|Play )/.test(tail)) return [(tier === 3 ? 5 : 4) + pre];
  if (/^Road toward/.test(tail)) return [1 + labDots(tail) / 4 + pre];
  if (/^Bank trade/.test(tail)) return [0.5];
  return [0];
}
/** the mechanic a move puzzle teaches (its best option's words): build | trade | dev */
export const mechOf = (l) => (/^(Trade |Bank trade)/.test(l) ? "trade" : /^(Dev card|Development card|Play )/.test(tailOf(l)) ? "dev" : "build");
/** MOVES: the lowest tier whose rule picks labels[0] */
export function moveTier(labels) {
  const m = RULES[mechOf(labels[0])] || RULES.build, rules = [Object.values(m.basis)[0], Object.values(m.gevorderd)[0], Object.values(m.expert)[0]];
  for (let tier = 1; tier <= 3; tier++) if (topOf(labels.map((l) => moveScore(l, tier))) === 0) return { tier, rule: rules[tier - 1] };
  return { tier: 0, rule: ENGINE_ONLY };
}
