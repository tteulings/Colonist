// v2.0.21 START TRAINER bank, step 2: merge the JSON lines of tools/puzzles/gen-setup.mjs, keep a mix (every board, first and second spot, 3 and 4 players,
// every seat in the order) and write src/puzzles/setup-bank.json: the boards once each ({ key: compact layout }, src/puzzle.js expandGeo), then every puzzle
// in the daily bank's compact form plus m (the map), g (its board key), n (players) and pos (how many spots were placed before yours).
// This bank is practice only: the Daily puzzle, its streak and the leaderboard read src/puzzles/bank.json and never this file.
//   node tools/puzzles/build-setup.mjs DIR_WITH_JSONL [MAX]
import fs from "node:fs";
import path from "node:path";
const dir = process.argv[2], MAX = +process.argv[3] || 200;
let all = [];
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")).sort()) for (const l of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) if (l.trim()) all.push(JSON.parse(l));
const seen = new Set(); all = all.filter((p) => !seen.has(p.src) && seen.add(p.src));
const NAMES = ["Blaauw", "Geelen", "Groen"];
const RES = { wood: "w", brick: "b", sheep: "s", wheat: "g", ore: "o", desert: "d" };
const mul = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function rename(s, names) {
  if (typeof s !== "string") return s;
  let o = s; names.forEach(([nm], k) => { o = o.split(nm).join(`\u0001${k}\u0002`); });
  return o.replace(/\u0001(\d)\u0002/g, (m, k) => (+k === 0 ? "You" : NAMES[+k - 1]));
}
const geos = {}, geoKey = new Map();
function keyOf(p) {
  const js = JSON.stringify(p.geo);
  if (geoKey.has(js)) return geoKey.get(js);
  const base = p.m === "balanced" ? "island" : p.m; let k = base, j = 1;
  while (geos[k]) k = `${base}${++j}`;
  geos[k] = p.geo; geoKey.set(js, k); return k;
}
function compact(p) {
  const d0 = p.gap >= 12 ? 1 : p.gap >= 7 ? 2 : 3, d = Math.min(3, d0 + (p.bot > 0 ? 1 : 0));
  const why = p.why ? { h: rename(p.why.head, p.names), v: rename(p.why.vs, p.names), ch: (p.why.chips || []).map((c) => rename(c, p.names)) } : null;
  return { src: p.src, k: "setup", m: p.m, g: keyOf(p), t: p.t, sn: p.sn, pos: p.pos,
    h: p.hx.map(([r, n]) => (RES[r] || "d") + (n || "")).join(" "), pt: p.pt.map(([e, t]) => `${e}${RES[t] || "a"}`).join(" "),
    pc: p.pc, rb: p.rb, r: [0, 0, 0, 0, 0], vp: p.vp, cards: p.cards, dev: p.dev, kp: p.kp,
    c: p.c.map((c) => ({ l: c.l, f: c.f || undefined, w: Math.round(c.w * 10) / 10 })), d, why };
}
// the mix: round-robin over (map, first / second spot), so every board and both picks are there in about equal numbers
const rnd = mul(2021);
const groups = {}; all.forEach((p) => { (groups[`${p.m}|${p.sn}`] ||= []).push(p); });
Object.values(groups).forEach((v) => v.sort(() => rnd() - 0.5));
const keys = Object.keys(groups).sort(), pick = [];
while (pick.length < MAX && keys.some((k) => groups[k].length)) for (const k of keys) if (groups[k].length && pick.length < MAX) pick.push(groups[k].shift());
pick.sort(() => rnd() - 0.5);
const bank = { v: 1, made: "tools/puzzles/gen-setup.mjs + build-setup.mjs (bot games stopped after the set-up, the review's Standard engine: 100 futures a spot, 24 turns ahead)", names: NAMES, geos: {}, list: [] };
bank.list = pick.map(compact); bank.geos = geos;
const out = path.resolve("src/puzzles/setup-bank.json");
fs.writeFileSync(out, JSON.stringify(bank));
const cnt = (f) => { const o = {}; bank.list.forEach((p) => { const k = f(p); o[k] = (o[k] || 0) + 1; }); return o; };
console.log(`${bank.list.length} of ${all.length} set-up puzzles, ${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${Object.keys(geos).length} boards`);
console.log("map", cnt((p) => p.m), "pick", cnt((p) => p.sn), "players", cnt((p) => p.vp.length), "order", cnt((p) => p.pos), "difficulty", cnt((p) => p.d), "with why", bank.list.filter((p) => p.why).length);
