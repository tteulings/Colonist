// Builds api/grades.json (the server's copy of the Daily puzzle grading) from src/puzzles/bank.json, with the app's own grade() (the package src/sim, review/grade.js).
//   node api/scripts/build-grades.mjs          write api/grades.json
//   node api/scripts/build-grades.mjs --check  exit 1 when api/grades.json does not match the bank (run in CI / tests)
// Per puzzle: src (its id in the bank) and g, one letter per option in bank order: b best (w42: Good ★, the top option when clearly the best), g good, c could be better (w42: Weaker), m mistake, x blunder.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { grade } from "../../src/sim/index.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../..");
const BANK = path.join(root, "src/puzzles/bank.json"), OUT = path.join(root, "api/grades.json");
const LETTER = { best: "b", good: "g", could: "c", mistake: "m", blunder: "x" };

export function buildGrades(bank) {
  return { v: bank.v, n: bank.list.length, list: bank.list.map((p) => ({ src: p.src, g: p.c.map((_, ci) => LETTER[grade(p, ci).cls]).join("") })) };
}
const text = (o) => "{\"v\":" + JSON.stringify(o.v) + ",\"n\":" + o.n + ",\"list\":[\n" + o.list.map((x) => JSON.stringify(x)).join(",\n") + "\n]}\n";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const want = text(buildGrades(JSON.parse(fs.readFileSync(BANK, "utf8"))));
  if (process.argv.includes("--check")) {
    const have = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
    if (have !== want) { console.error("api/grades.json does not match src/puzzles/bank.json: run node api/scripts/build-grades.mjs"); process.exit(1); }
    console.log("api/grades.json matches the bank");
  } else { fs.writeFileSync(OUT, want); console.log("wrote", OUT); }
}
