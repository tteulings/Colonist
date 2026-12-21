// w81 Dutch for Fog (board "fog", NL "Mist": an island explored under the fog, 3-4 players, 12 points). [English, Dutch] pairs, loaded last by i18n-nl.js.
const RES = [["Lumber", "Hout", "hout"], ["Brick", "Baksteen", "baksteen"], ["Wool", "Wol", "wol"], ["Grain", "Graan", "graan"], ["Ore", "Erts", "erts"]];
export const NL_W81 = [
  ["Fog", "Mist"], ["Classic · Fog", "Klassiek · Mist"], ["Fog · {n} pt", "Mist · {n} pnt"],
  ["Explore the island: part of it lies under the fog", "Ontdek het eiland: een deel ligt onder de mist"],
  ["Explore the island: part of it lies under the fog.", "Ontdek het eiland: een deel ligt onder de mist."],
  ["Explore the island: part of it lies under the fog. 3–4 players, 12 points.", "Ontdek het eiland: een deel ligt onder de mist. 3–4 spelers, 12 punten."],
  ["Unexplored: build a road or settlement next to it to look", "Onontdekt: bouw er een weg of dorp naast om te kijken"],
  ["{x} discovered a lake.", "{x} ontdekte een meer."], ["{x} discovered the desert.", "{x} ontdekte de woestijn."],
  // the log line of a reveal: the resource keeps its capital here ("Blauw ontdekte Graan (8)"), the card it pays is lower case as elsewhere
  ...RES.flatMap(([en, nl, low]) => [[`{x} discovered ${en} ({n}).`, `{x} ontdekte ${nl} ({n}).`], [`{x} discovered ${en} ({n}): +{n2} ${en}.`, `{x} ontdekte ${nl} ({n}): +{n2} ${low}.`]]),
];
