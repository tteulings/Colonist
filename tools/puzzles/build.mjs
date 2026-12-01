// v2.0.16 Daily puzzle bank, step 2: merge the JSON lines of tools/puzzles/gen.mjs, keep a mix of types, shuffle once (seeded, no type twice in a row)
// and write src/puzzles/bank.json (the board geometry once, then every puzzle: tiles, harbours, pieces, your hand, the options with their win chance).
//   node tools/puzzles/build.mjs OUT_DIR_WITH_JSONL [MAX]
import fs from "node:fs";
import path from "node:path";
const dir = process.argv[2], MAX = +process.argv[3] || 400;
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")).sort();
const geoFile = fs.readdirSync(dir).find((f) => f.endsWith(".geo.json"));
const geo = JSON.parse(fs.readFileSync(path.join(dir, geoFile), "utf8"));
let all = [];
for (const f of files) for (const l of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) if (l.trim()) all.push(JSON.parse(l));
const seen = new Set(); all = all.filter((p) => !seen.has(p.src) && seen.add(p.src));
const NAMES = ["Blaauw", "Geelen", "Groen"]; // the review's names of seats 1-3: you are always seat 0 (your colour) in a puzzle
const RES = { wood: "w", brick: "b", sheep: "s", wheat: "g", ore: "o", desert: "d" };
const R5 = ["wood", "brick", "sheep", "wheat", "ore"];
const mul = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

function rename(s, names) { // the game's seat names -> the puzzle's (placeholders first, so "You" -> "Geelen" and "Geelen" -> "You" do not chase each other)
  if (typeof s !== "string") return s;
  let o = s; names.forEach(([nm], k) => { o = o.split(nm).join(`\u0001${k}\u0002`); });
  return o.replace(/\u0001(\d)\u0002/g, (m, k) => (+k === 0 ? "You" : NAMES[+k - 1]));
}
function compact(p) {
  const d0 = p.gap >= 12 ? 1 : p.gap >= 7 ? 2 : 3, d = Math.min(3, d0 + (p.bot > 0 ? 1 : 0));
  const why = p.why ? { h: rename(p.why.head, p.names), v: rename(p.why.vs, p.names), ch: (p.why.chips || []).map((c) => rename(c, p.names)) } : null;
  const dv = {}; for (const [k, n] of Object.entries(p.me.d || {})) if (n) dv[k] = n; for (const [k, n] of Object.entries(p.me.nd || {})) if (n) dv[k + "*"] = n; // * = bought this turn
  return { src: p.src, k: p.k, t: p.t, sn: p.sn || undefined, kn: p.kn || undefined, roll: p.roll ?? undefined,
    h: p.hx.map(([r, n]) => (RES[r] || "d") + (n || "")).join(" "), pt: p.pt.map(([e, t]) => `${e}${RES[t] || "a"}`).join(" "),
    pc: p.pc, rb: p.rb, r: R5.map((x) => p.me.r[x] || 0), dv: Object.keys(dv).length ? dv : undefined, dvp: p.me.dvp || undefined,
    vp: p.vp, cards: p.cards, dev: p.dev, kp: p.kp, lr: p.lr ?? undefined, la: p.la ?? undefined,
    c: p.c.map((c) => ({ l: c.l, f: c.f || undefined, w: Math.round(c.w * 10) / 10 })), d, why };
}
// a mix: at most 30 % set-up, the rest as they come
const by = {}; all.forEach((p) => { (by[p.k] ||= []).push(p); });
console.error("found", Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.length])));
const rnd = mul(2016);
for (const k of Object.keys(by)) by[k].sort(() => rnd() - 0.5);
const capSetup = Math.max(10, Math.round(0.3 * Math.min(MAX, all.length)));
if (by.setup) by.setup = by.setup.slice(0, capSetup);
let pool = Object.values(by).flat().slice(0, MAX);
// shuffle, then no type twice in a row where it can be helped
pool.sort(() => rnd() - 0.5);
const list = [];
while (pool.length) { const last = list[list.length - 1]?.k; let j = pool.findIndex((p) => p.k !== last); if (j < 0) j = 0; list.push(pool.splice(j, 1)[0]); }
const bank = { v: 1, made: "tools/puzzles/gen.mjs + build.mjs (bot games, the review's Standard engine: 100 futures a move, 20 turns ahead, 24 in set-up)", names: NAMES, geo, list: list.map(compact) };
const out = path.resolve("src/puzzles/bank.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(bank));
const kinds = {}; bank.list.forEach((p) => { kinds[p.k] = (kinds[p.k] || 0) + 1; });
const diff = {}; bank.list.forEach((p) => { diff[p.d] = (diff[p.d] || 0) + 1; });
console.log(`${bank.list.length} puzzles, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`, kinds, "difficulty", diff, "with why", bank.list.filter((p) => p.why).length);
