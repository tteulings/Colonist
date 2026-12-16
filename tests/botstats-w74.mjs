// w74 the Bots page figures equal the honest runs: node tests/botstats-w74.mjs [RAW_DIR]
// The honest runs (2.0.74, Dec 2026; the search bots see only public information) are kept per game in tests/fixtures/honest-2074.json.
// When the raw tournament files are there (RAW_DIR, default ~/colonist-stats-out/honest) the fixture must equal them game for game.
// Then every figure in src/bot-stats.js that comes from them is recomputed (scripts/bot-stats-honest.mjs) and compared: VS_EXPERTS
// (wins, %, ±, Wilson range), DUELS and the bots' h2h entries, RATING (the joint Plackett-Luce refit), the provenance marks, the
// "statistically level" rule (Grandmaster and Super Expert+ level; the others apart), and the page's mountain order.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FIXTURE, loadRaw, toFixture, fromFixture, honestFigures, E_BOTS } from "../scripts/bot-stats-honest.mjs";
import { VS_EXPERTS, DUELS, RATING, BOT_STATS, HONEST, SETUPS, level, byStrength } from "../src/bot-stats.js";

let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const fx = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const RAW = process.argv[2] || path.join(os.homedir(), "colonist-stats-out/honest");
if (fs.existsSync(path.join(RAW, "E-superplus.jsonl"))) {
  const a = toFixture(loadRaw(RAW));
  ok(JSON.stringify(a.E) === JSON.stringify(fx.E) && JSON.stringify(a.H) === JSON.stringify(fx.H), "fixture = the raw honest files, game for game", RAW);
} else console.log(`skip raw check (no ${RAW})`);
const D = fromFixture(fx);
ok(E_BOTS.every((b) => D.E[b].length === 200) && Object.values(D.H).every((h) => h.a.length === 100 && h.b.length === 100), "200 games per bot against 3 Hard bots, 2 x 100 per duel");
ok(Object.values(D.H).every((h) => h.a.every((g, i) => { const b = h.b[i]; return b && b.i === g.i && g.bots.join() !== b.bots.join(); })), "duel halves pair up: the same deal, the two bots swapped");

const F = await honestFigures(D);
for (const b of E_BOTS) {
  const e = VS_EXPERTS[b], c = F.vsE[b];
  ok(e.honest && ["v", "ci", "lo", "hi", "n", "k"].every((f) => e[f] === c[f]), `VS_EXPERTS.${b} = the honest run`, { file: [e.v, e.ci, e.lo, e.hi, e.n, e.k], runs: [c.v, c.ci, c.lo, c.hi, c.n, c.k] });
  ok(e.code === "2.0.74" && e.date === "2026-12-16" && e.label === "measured" && e.setup === "vsExperts", `VS_EXPERTS.${b}: code, date, set-up`);
  ok(BOT_STATS[b].win.leak === true && /before 2\.0\.73/.test(BOT_STATS[b].win.src), `BOT_STATS.${b}.win (vs 3 Medium) is marked as measured before 2.0.73`);
}
ok(VS_EXPERTS.superplus.v === 61.0 && VS_EXPERTS.grandmaster.v === 60.5 && VS_EXPERTS.super.v === 49.0 && VS_EXPERTS.master.v === 35.5, "the summary figures: Super+ 61.0, GM 60.5, Super 49.0, Master 35.5");
for (const [id, c] of Object.entries(F.duels)) {
  const d = DUELS[id];
  ok(d && Object.keys(c).every((f) => d[f] === c[f]) && d.honest, `DUELS.${id} = the honest duel`, { file: d, runs: c });
}
const gs = DUELS["grandmaster-superplus"], ss = DUELS["super-superplus"];
ok(gs.kx === 75 && gs.ky === 73 && ss.kx === 73 && ss.ky === 84, "duels pooled: GM 75 / Super+ 73, Super 73 / Super+ 84 of 200");
const hg = BOT_STATS.grandmaster.h2h, hs = BOT_STATS.superplus.h2h;
ok(hg.n === gs.n && hg.gm === gs.xv && hg.sp === gs.yv && hg.diff === gs.diff && hg.diffci === gs.diffci && hg.higher === gs.higher && hg.honest, "BOT_STATS.grandmaster.h2h = DUELS (GM / Super+)");
ok(hs.n === ss.n && hs.sg === ss.yv && hs.se === ss.xv && hs.diff === -ss.diff && hs.diffci === ss.diffci && hs.higher === 100 - ss.higher && hs.honest, "BOT_STATS.superplus.h2h = DUELS (Super+ / Super)");
ok(JSON.stringify(Object.keys(F.rating).sort()) === JSON.stringify(Object.keys(RATING).sort()) && Object.entries(F.rating).every(([k, r]) => RATING[k].v === r.v && RATING[k].ci === r.ci && RATING[k].games === r.games), "RATING = the joint refit (scoring bots vs 3 Medium + every honest game)", Object.fromEntries(Object.entries(F.rating).filter(([k, r]) => RATING[k]?.v !== r.v || RATING[k]?.ci !== r.ci).map(([k, r]) => [k, [RATING[k], r]])));
ok(RATING.intermediate.v === 1000, "Medium = 1000");
ok(HONEST.nl === "eerlijk gemeten, 2.0.74, dec 2026" && /2\.0\.74/.test(SETUPS.vsExperts) && /2\.0\.74/.test(SETUPS.duel) && /2\.0\.74/.test(SETUPS.rating), "provenance: eerlijk gemeten, 2.0.74, dec 2026 (and in the set-up texts)");
ok(level("grandmaster", "superplus") && !level("super", "superplus") && !level("super", "grandmaster") && !level("master", "super"), "statistically level: GM and Super+ only");
const { mountain } = await import("../src/bots-mountain.js");
const M = mountain(["grandmaster", "superplus", "super", "master", "expert", "builder", "trader", "shark", "intermediate", "beginner", "simple"]);
ok(JSON.stringify(M.groups) === JSON.stringify([["grandmaster", "superplus"], ["super"], ["master"]]) && M.base === "expert" && M.foot.join() === "builder,trader,shark,intermediate,beginner,simple", "mountain: shared summit GM / Super+ (GM won their duel), then Super, Master, base camp Hard, foothills by rating", M);
ok(byStrength(["simple", "grandmaster", "superplus", "expert"]).join() === "grandmaster,superplus,expert,simple", "picker order unchanged (byStrength)");
console.log(fails ? `\n${fails} FAILED` : "\nALL OK");
process.exit(fails ? 1 : 0);
