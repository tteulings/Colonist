// w81 Dutch for Fog (board "fog", NL "Mist": an island explored under the fog, 3-4 players, 12 points). [English, Dutch] pairs, loaded last by i18n-nl.js.
const RES = [["Lumber", "Hout", "hout"], ["Brick", "Baksteen", "baksteen"], ["Wool", "Wol", "wol"], ["Grain", "Graan", "graan"], ["Ore", "Erts", "erts"]];
export const NL_W81 = [
  ["Fog", "Mist"], ["Classic · Fog", "Klassiek · Mist"], ["Fog · {n} pt", "Mist · {n} pnt"],
  ["Explore the island: part of it lies under the fog", "Ontdek het eiland: een deel ligt onder de mist"],
  ["Explore the island: part of it lies under the fog.", "Ontdek het eiland: een deel ligt onder de mist."],
  ["Explore the island: part of it lies under the fog. 3–4 players, 12 points.", "Ontdek het eiland: een deel ligt onder de mist. 3–4 spelers, 12 punten."],
  ["Unexplored: build a road or settlement next to it to look", "Onontdekt: bouw er een weg of dorp naast om te kijken"],
  // r2 the log line of a look under the fog: "Blauw vond +1 erts in de mist: Erts 5, zee, een meer." / "Blauw verkende de mist: zee." (r4: the cards first; the items: one sentence piece each)
  ["{x} explored the fog: {y}.", "{x} verkende de mist: {y}."], ["{x} found {z} in the fog: {y}.", "{x} vond {z} in de mist: {y}."],
  ["sea", "zee"], ["a lake", "een meer"], ["the desert", "de woestijn"], ["a 3:1 harbour", "een 3:1-haven"],
  ...RES.flatMap(([en, nl, low]) => [[`${en} {n}`, `${nl} {n}`], [`+{n} ${en}`, `+{n} ${low}`], [`a ${en} harbour`, `een ${low}haven`]]),
  ["Build toward the fog to discover land", "Bouw richting de mist om land te ontdekken"],
];
