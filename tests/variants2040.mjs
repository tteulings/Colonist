// V0: the variant registry (src/sim/rules/variants.js) gives the same answers as the old predicates for every board id and saved-meta shape,
// and refuses unsupported combinations explicitly. Run: node tests/variants2040.mjs
import * as P from "../src/sim/index.js";

let fails = 0;
const ok = (c, msg) => { console.log(`${c ? "PASS" : "FAIL"} ${msg}`); if (!c) fails += 1; };
const ids = ["island", "lake", "isthmus", "shape", "seafarers", "randsea", "six", "", null, undefined, "Island", "sea:newShores"];
// the old predicates as they were written before they became views of the registry (src/maps.js, randsea.js boardKind, constants.js)
const OLD = {
  isSeaBoard: (b) => b === "seafarers" || b === "randsea",
  isMapBoard: (b) => ["lake", "isthmus", "shape"].includes(b),
  mapName: (b) => ({ lake: "Lake", isthmus: "Isthmus", shape: "Random shape", randsea: "Random" }[b] || ""),
  costsFor: (sea) => (sea ? P.COSTS_SEA : P.COSTS),
  limitsFor: (sea) => (sea ? P.PIECE_LIMITS_SEA : P.PIECE_LIMITS),
};
OLD.boardKind = (m) => (OLD.isSeaBoard(m.board) ? "Seafarers" : m.mode === "rush" ? "Rush" : "Classic") + (OLD.isMapBoard(m.board) ? " · " + OLD.mapName(m.board) : m.board === "randsea" ? " · Random" + (P.SEA_STYLE_NAME[m.sty] ? " · " + P.SEA_STYLE_NAME[m.sty] : "") : "");

ids.forEach((b) => {
  ok(P.variantHasShips(b) === OLD.isSeaBoard(b) && P.isSeaBoard(b) === OLD.isSeaBoard(b), `ships(${b}) = isSeaBoard`);
  ok(P.variantIsMap(b) === OLD.isMapBoard(b) && P.isMapBoard(b) === OLD.isMapBoard(b), `map(${b}) = isMapBoard`);
  ok(P.variantShortName(b) === OLD.mapName(b) && P.mapName(b) === OLD.mapName(b), `short name(${b}) = mapName`);
  ok(P.costsOf(b) === OLD.costsFor(OLD.isSeaBoard(b)), `costsOf(${b})`);
  ok(P.limitsOf(b) === OLD.limitsFor(OLD.isSeaBoard(b)), `limitsOf(${b})`);
  if (P.isVariant(b)) ok(P.costsFor(b) === P.costsOf(b) && P.limitsFor(b) === P.limitsOf(b) && P.costsFor(P.VARIANTS[b]) === P.costsOf(b), `costsFor / limitsFor take the variant ${b}`);
});
// the old flag form keeps its truthiness (a boolean, the game's sea object, no game)
[true, false, null, undefined, 0, 1, { pirateHexId: 3 }].forEach((x) => ok(P.costsFor(x) === OLD.costsFor(x) && P.limitsFor(x) === OLD.limitsFor(x), `costsFor / limitsFor(${JSON.stringify(x)}) as before`));
// non-string inputs to the old predicates stay false / ""
[{ board: "seafarers" }, { board: "lake" }, P.VARIANTS.lake].forEach((x) => ok(P.isSeaBoard(x) === false && P.isMapBoard(x) === false && P.mapName(x) === "", `old predicates on an object: as before`));
// normalizeSettings: the same board whitelist and the same bot cap as the registry
ids.forEach((b) => [0, 1, 3, 4, 5, 9].forEach((n) => {
  const s = P.normalizeSettings({ board: b, numBots: n });
  const V = P.variantOf(b);
  ok(s.board === V.id && s.numBots <= P.maxBotsOf(V) && s.numBots + 1 >= V.players[0], `normalize(${b}, ${n}) -> ${s.board}/${s.numBots}`);
  ok(P.checkVariant(s.board, s.numBots + 1).ok, `normalized (${b}, ${n}) is a supported combination`);
}));
P.VARIANT_IDS.forEach((b) => ok(P.boardPlayers(b).join() === P.variantOf(b).players.join(), `players(${b}) = boardPlayers`));
ok(P.maxBotsOf("lake") === P.MAP_MAX_BOTS, "map boards seat MAP_MAX_BOTS bots");
// labels: boardKind for every meta shape
const metas = [];
["island", "lake", "isthmus", "shape", "seafarers", "randsea", undefined].forEach((board) => ["classic", "rush", undefined].forEach((mode) =>
  [undefined, ...P.SEA_STYLES, "nope"].forEach((sty) => metas.push({ board, mode, sty }))));
ok(metas.every((m) => P.variantLabel(m) === OLD.boardKind(m) && P.boardKind(m) === OLD.boardKind(m)), `variantLabel = boardKind for ${metas.length} metas`);
// win target
ok(P.winPointsOf("seafarers", { winPoints: 8 }) === 14 && P.winPointsOf("randsea", {}) === 14, "Seafarers target is fixed at 14");
ok(P.winPointsOf("island", { winPoints: 8 }) === 8 && P.winPointsOf("lake", {}) === 10, "classic and map targets follow the settings");
// explicit refusals
[["seafarers", 5], ["randsea", 6], ["lake", 5], ["shape", 1], ["island", 7], ["nope", 4], ["island", 3.5]].forEach(([b, n]) => {
  ok(!P.checkVariant(b, n).ok, `refused: ${b} for ${n} (${P.checkVariant(b, n).error})`);
  let threw = false; try { P.assertVariant(b, n); } catch (e) { threw = e instanceof RangeError; }
  ok(threw, `assertVariant throws for ${b}/${n}`);
});
P.VARIANT_IDS.forEach((b) => ok(P.variantOf(P.VARIANTS[b]) === P.VARIANTS[b] && P.winPointsOf(P.VARIANTS[b], { winPoints: 8 }) === P.winPointsOf(b, { winPoints: 8 }), `a descriptor names itself (${b})`));
// layouts: layoutOf = the old chain (game._seaLayout || game._mapBoard) for every board, with and without a shape
[null, 7, 123456].forEach((seed) => ids.forEach((b) => {
  const shape = seed == null ? null : b === "randsea" ? P.randSeaMap(seed).cells : P.randomShapeHexes(seed);
  const sea = b === "seafarers" ? P.layoutHexes() : b === "randsea" && shape ? P.randSeaLayout(shape) : null;
  const map = sea ? null : P.mapLayout(b, shape);
  const L = P.layoutOf(b, shape);
  ok(JSON.stringify(L.hexes) === JSON.stringify(sea || map) && L.shaped === !!map, `layoutOf(${b}, seed ${seed})`);
}));
ok(P.layoutFor("island", 5) === "big" && P.layoutFor("island", 4) === "standard" && P.layoutFor("lake", 4) === "standard", "layoutFor");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
