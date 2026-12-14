// w55 the BALANCED DAY WALK's data: one letter per bank puzzle, frozen at build time, so the walk never drifts when the rule tiers change later.
//   e easy, m medium, h hard (a rule finds it, but late or by a small lead), z hard and engine-only (no rule tier finds it)
// Two identical copies: api/levels.json (the server, api/src/lib/core.js) and src/puzzles/levels.js (the app, src/puzzle.js). The walk itself is
// walkOf() below, copied verbatim into core.js (CommonJS); the tests check that both sides map every day to the same puzzle.
//   node api/scripts/build-levels.mjs           write both copies from the bank and the app's difficultyOf (only when the bank changes: the walk moves)
//   node api/scripts/build-levels.mjs --check   exit 1 when the two copies differ (the tests run it)
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../..");
const BANK = path.join(root, "src/puzzles/bank.json"), OUT = path.join(root, "api/levels.json"), APP = path.join(root, "src/puzzles/levels.js");
/** the first day of the balanced walk: 17 Dec 2026 (day 351). Days before it keep the w48 walk (every non-obvious puzzle in bank order). */
export const CUT = 351;

export async function buildLevels(bank) {
  const P = await import("../../src/puzzle.js");
  return { v: bank.v, n: bank.list.length, h: P.srcHash(bank.list), cut: CUT, lv: bank.list.map((p) => (P.findOf(p, bank).tier === 0 ? "z" : "_emh"[P.difficultyOf(p, bank)])).join("") };
}
const json = (o) => JSON.stringify(o) + "\n";
const js = (o) => `// w55 the balanced day walk's frozen puzzle letters (written by api/scripts/build-levels.mjs; the same as api/levels.json). Do not edit by hand.\nexport const LEVELS = ${JSON.stringify(o)};\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--check")) {
    const a = JSON.parse(fs.readFileSync(OUT, "utf8")), b = (await import(APP)).LEVELS;
    if (JSON.stringify(a) !== JSON.stringify(b)) { console.error("api/levels.json and src/puzzles/levels.js differ"); process.exit(1); }
    console.log("api/levels.json matches src/puzzles/levels.js");
  } else {
    const o = await buildLevels(JSON.parse(fs.readFileSync(BANK, "utf8")));
    fs.writeFileSync(OUT, json(o)); fs.writeFileSync(APP, js(o)); console.log("wrote", OUT, APP, o.lv);
  }
}
