// w103 The 3D board on the Mist map gives nothing away: node tests/board3d-mist-w103.mjs   (STYLE=world for the realistic look, LEVEL=light)
// Two games with the same tiles in sight and something else under every fogged tile (other shape of the island, other terrain, numbers, lakes and harbours) are put through the whole
// 3D board, from the live game to the graphics chip. Every single command to the chip is written down, with all its data (shapes, colours, textures, draw calls), and has to be the same.
// The same again while tiles are found that are equal in both games and everything else still differs. And reading the hidden part of the game at all is a failure.
import { readFileSync } from "node:fs"; import { createHash } from "node:crypto";
const src = readFileSync(new URL("./board3d-draws-w81.mjs", import.meta.url), "utf8"), head = src.slice(src.indexOf("const set ="), src.indexOf("function toPosition")).replaceAll('import("../', `import("${new URL("..", import.meta.url).href}`);
const { createBoard3D, gl, canvas, set } = await (new (Object.getPrototypeOf(async () => {}).constructor)(`${head}; return { createBoard3D, gl, canvas, set };`))();
const { makeBoard } = await import("../src/sim/rules/boards.js"), { fogDealt, fogTouch } = await import("../src/sim/rules/fog.js"), { position, boardSig } = await import("../src/board3d/adapter.js"), { look } = await import("../src/themes/season.js"), { placed } = await import("../src/board3d/tree-spot.js");
let season = "none"; set("localStorage", { getItem: (k) => (k === "colonist.seasonForce" ? season : null), setItem() {}, removeItem() {} });
let fails = 0, n = 0; const ok = (c, m, x = "") => { n += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}  ${JSON.stringify(x)?.slice(0, 400)}`); if (!c) fails += 1; };

/** A dealt Mist game: the tiles in `same` (the clear middle and the ones to be found) come from seed 1, everything else from `seed`. peeks: how often the hidden part was read. */
function game(seed, same = []) {
  const A = makeBoard({ kind: "fog", seed: 11, players: 4 }), B = seed === 11 ? A : makeBoard({ kind: "fog", seed, players: 4 }), G = B.geometry, open = new Set([...A.band, ...same]);
  if (B !== A) { open.forEach((id) => { const a = A.hexes[id], b = B.hexes[id]; b.resource = a.resource; b.number = a.number; if (a.lake) b.lake = true; else delete b.lake; }); B.robber = A.robber; const seen = (P) => (p) => P.geometry.edges[p.edgeId].hexIds.every((i) => open.has(i)); B.ports.filter(seen(B)).forEach((p) => p.nodes.forEach((x) => { const l = G.nodes[x].ports; l.splice(l.indexOf(p.type), 1); })); B.ports = [...B.ports.filter((p) => !seen(B)(p)), ...A.ports.filter(seen(A)).map((p) => { p.nodes.forEach((x) => G.nodes[x].ports.push(p.type)); return p; })]; }
  const g = { geometry: G, gameGen: 1, settings: {}, theme: {}, robberHexId: B.robber, bank: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }, players: [0, 1, 2, 3].map((id) => ({ id })), emit() {}, turn: 1 }; fogDealt(g, B); G.hexes.forEach((h) => { h.q ??= 0; });
  const inner = g.fog; let watch = false, peeks = 0; Object.defineProperty(g, "fog", { get: () => new Proxy(inner, { get: (t, k) => { if (watch && k !== "rev") peeks += 1; return t[k]; } }) });
  return { g, truth: inner.truth.map((t) => `${t.r}${t.n}${t.l}`), look: (f) => { watch = true; try { return f(g); } finally { watch = false; } }, get peeks() { return peeks; } };
}
/** A canvas whose graphics chip writes down everything it is told. */
function taped() {
  const ids = new Map(), h = { all: createHash("sha1"), n: 0, draws: 0, tail: [] }, id = (o) => { if (!ids.has(o)) ids.set(o, ids.size + 1); return `#${ids.get(o)}`; };
  const put = (v) => { if (ArrayBuffer.isView(v)) h.all.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); else if (v instanceof ArrayBuffer) h.all.update(new Uint8Array(v)); else h.all.update(v && (typeof v === "object" || typeof v === "function") ? (Array.isArray(v) ? JSON.stringify(v) : id(v)) : String(v)); };
  const tape = new Proxy({}, { get: (_, k) => { const v = gl[k]; return typeof v !== "function" ? v : (...a) => { h.n += 1; if (/^draw/.test(k)) h.draws += 1; h.all.update(k); a.forEach(put); return v(...a); }; } }), c = canvas(), get = c.getContext;
  c.getContext = (k) => (/webgl/.test(k) ? tape : get(k)); return { c, read: () => ({ hash: h.all.copy().digest("hex").slice(0, 12), commands: h.n, draws: h.draws }) };
}
/** Plays the whole thing: opens the board, by day and at night, close by, then finds tiles one after the other, with every step of the animation. */
function play(seed, finds) {
  const same = finds.flatMap((i) => makeBoard({ kind: "fog", seed: 11, players: 4 }).geometry.nodes[i].adjacentHexes), G = game(seed, same), out = [], put = (k, v) => out.push([k, typeof v === "string" ? v : JSON.stringify(v)]); let a = 7; Math.random = () => (a = (a * 16807) % 2147483647) / 2147483647; let now = 1000; set("performance", { now: () => (now += 0.01) });
  const T = taped(), b = createBoard3D(T.c, { style: process.env.STYLE, level: process.env.LEVEL, manual: true, calm: () => false, pad: () => ({ x: 4, top: 96, bottom: 150 }) }); let t = 3; const shoot = (k) => { b.frame(t += 0.04, 0.04); put(k, T.read()); }, show = (k) => { const p = G.look((g) => { put(`${k}: what the board is told of a change`, boardSig(g).replace(/^\d+:\d+:\d+/, "")); return position(g); }); put(`${k}: the position`, { ...p, key: 0 }); b.set({ ...p, key: "one" }); put(`${k}: the Christmas trees`, [...placed]); shoot(`${k}: the picture`); };
  show("dealt"); b.setNight(true); shoot("at night"); b.setNight(false); const v = { ...b.view }; const fog = b.state.hexes.filter((h) => h.resource === "fog"); fog.slice(0, 6).forEach((h, i) => { Object.assign(b.view, { x: h.x, z: h.z, d: v.d / 2.6, yaw: i }); b.zoomed(); shoot(`close to a hidden tile ${i}`); }); Object.assign(b.view, v); b.zoomed();
  finds.forEach((node, i) => { fogTouch(G.g, G.g.players[0], [node]); show(`find ${i + 1}`); for (let k = 0; k < 30; k += 1) shoot(`find ${i + 1}, step ${k}`); }); put("the scene knows", b.state.hexes.map((h) => [h.resource, h.number, !!h.lake])); put("signs", b.life.signs?.map((s) => [s.x, s.z, s.type]) ?? 0); b.dispose(); return { out, peeks: G.peeks, truth: G.truth, left: G.g.geometry.hexes.filter((h) => h.resource === "fog").map((h) => h.id) };
}
// corners at the edge of the clear middle whose fogged tiles hold land, water and a harbour in turn
const A0 = game(11), G0 = A0.g.geometry, finds = G0.nodes.filter((q) => q.adjacentHexes.some((i) => G0.hexes[i].resource !== "fog") && q.adjacentHexes.some((i) => G0.hexes[i].resource === "fog")).map((q) => q.id), sea = finds.find((i) => G0.nodes[i].adjacentHexes.some((h) => G0.hexes[h].resource === "fog" && /^sea/.test(A0.truth[h]))), pick = [...new Set([finds[0], sea, finds.at(-1)])].filter((i) => i != null);
const real = globalThis.performance; let one, trees = 0; const deserts = [];
for (season of ["none", "xmas"]) { ok((look()?.id || "none") === season, `the season: ${season}`); one = play(11, pick); trees = placed.size;
for (const seed of [12, 13, 14]) {
  const two = play(seed, pick), other = one.left.filter((i) => one.truth[i] !== two.truth[i]).length; ok(one.left.length === two.left.length && other > one.left.length * 0.4, `layout ${seed}: something else under most of the hidden tiles`, [other, one.left.length]);
  const i = one.out.findIndex(([, v], k) => v !== two.out[k]?.[1]); ok(i < 0 && one.out.length === two.out.length, `layout ${seed}: every command to the graphics chip is the same (${one.out.length} moments)`, i < 0 ? "" : [one.out[i][0], one.out[i][1].slice(0, 120), two.out[i][1].slice(0, 120)]); ok(!two.peeks, `layout ${seed}: the hidden part of the game is never read`, two.peeks);
  if (season === "xmas") { const d = (q) => q.left.filter((i) => /^desert/.test(q.truth[i])).length; ok(true, `(deserts still hidden: ${d(one)} against ${d(two)})`); deserts.push(d(one), d(two)); }
}
}
ok(trees > 0, "(there are Christmas trees in the season)", trees); ok(new Set(deserts).size > 1, "(in some layouts more deserts are hidden than in others)", deserts); season = "none"; one = play(11, pick);
{ const a = one.out.filter(([k]) => /picture$/.test(k)).map(([, v]) => JSON.parse(v)); ok(a.every((q, i) => !i || q.commands > a[i - 1].commands) && a[0].draws > 5, "(the tape runs)", a); const G = play(11, pick.slice(1)); ok(G.out.some(([, v], k) => one.out[k] && v !== one.out[k][1]), "(and it notices when other tiles are found)"); }
if (process.env.STYLE === "world") { // the mist itself
  const { depthIn, around } = await import("../src/board3d/world-mist.js"), H = position(game(11).g).hexes, fog = H.filter((h) => h.resource === "fog"), clear = H.filter((h) => h.resource !== "fog"), out = around(H); ok(clear.every((h) => depthIn(fog, clear, h.x, h.z) <= 0) && clear.every((h) => h.nodes.length === 6), "no mist on a tile in sight"); ok(fog.every((h) => depthIn(fog, clear, h.x, h.z) > 0.62), "and in the middle of every hidden tile it lets nothing through", fog.map((h) => +depthIn(fog, clear, h.x, h.z).toFixed(2)).sort()[0]); ok(out.length >= 20 && out.every((h) => depthIn(fog, clear, h.x, h.z) < 0.62), "beyond the map it ends");
}
set("performance", real); console.log(fails ? `${fails} of ${n} FAILED` : `board3d-mist-w103 ok (${n} checks)`); process.exit(fails ? 1 : 0);
