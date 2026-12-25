// w97 the key of a 3D board (src/board3d/adapter.js): the same board keeps its land, whatever the game's own number does.   node tests/boardkey-w97.mjs
import assert from "node:assert/strict";
import { position, boardKey, boardSig } from "../src/board3d/adapter.js";
const G = (n = 8) => ({ hexSize: 10, hexes: [["wood", n], ["fog", 5], ["ore", 6]].map(([resource, number], i) => ({ id: i, q: i, r: 0, resource, number, center: { x: i * 17, y: 0 }, nodes: [], edges: [] })), nodes: [], edges: [] }), g = { gameGen: 1, theme: {}, players: [{ id: 0 }], ports: [{ edgeId: 1, type: "ore" }], geometry: G() };
const k = position(g).key; assert.equal(boardKey(g), k); const s = boardSig(g);
g.geometry.hexes[1].resource = "sheep"; assert.equal(position(g).key, k, "land found in the fog"); g.gameGen = 2; g.geometry = JSON.parse(JSON.stringify(g.geometry)); assert.equal(boardKey(g), k, "the same game loaded again"); assert.notEqual(boardSig(g), s, "is still looked at again"); assert.equal(position(g).key, k);
g.geometry = G(9); const k2 = boardKey(g); assert.notEqual(k2, k, "another number"); assert.equal(boardKey(g), k2, "the key does not change by asking"); assert.equal(position(g).key, k2);
g.gameGen = 3; g.ports = [{ edgeId: 1, type: "wood" }]; assert.notEqual(boardKey(g), k2, "another harbour"); g.ports = [{ edgeId: 1, type: "ore" }]; assert.equal(boardKey(g), k2); g.players = [{ id: 0 }, { id: 1 }]; assert.notEqual(boardKey(g), k2, "another number of players");
console.log("boardkey-w97 ok (10 checks)");
