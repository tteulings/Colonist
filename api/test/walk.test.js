// w55 the balanced day walk: the server (core.dayIndex, api/levels.json) and the app (src/puzzle.js dayIndex, src/puzzles/levels.js) agree day by day,
// the balance holds (at most a third Hard in any 30 days, never two Hard days in a row), and every day before the cut keeps its w48 puzzle.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process"), path = require("node:path"), fs = require("node:fs");
const core = require("../src/lib/core.js");
const ROOT = path.resolve(__dirname, "../..");
const BANK = JSON.parse(fs.readFileSync(path.join(ROOT, "src/puzzles/bank.json"), "utf8"));
const CUT = core.dayIdOfDate(2026, 12, 17), TODAY = core.dayIdOfDate(2026, 12, 14);
const W48 = core.GRADES.list.map((p, i) => (p.g[1] === "x" ? -1 : i)).filter((i) => i >= 0), w48 = (d) => W48[core.indexOf(d, W48.length)];
const hard = (i) => core.LEVELS.lv[i] === "h" || core.LEVELS.lv[i] === "z";

test("levels.json: the two copies agree and fit the bank", () => {
  execFileSync(process.execPath, [path.join(__dirname, "../scripts/build-levels.mjs"), "--check"], { stdio: "pipe" });
  assert.equal(core.LEVELS.cut, CUT); assert.equal(core.LEVELS.n, core.GRADES.n); assert.equal(core.LEVELS.lv.length, core.GRADES.n);
  assert.ok(core.BALANCED.length > 0, "the levels fit grades.json (else the server silently keeps the w48 walk)");
});

test("server and app map every day to the same puzzle (900 days from today, and the year before)", async () => {
  const P = await import(path.join(ROOT, "src/puzzle.js"));
  for (let d = TODAY - 365; d < TODAY + 900; d++) assert.equal(core.dayIndex(d), P.dayIndex(d, BANK.list), "day " + d);
});

test("every day before the cut keeps its w48 puzzle (today and all past days)", () => {
  for (let d = 1; d < CUT; d++) assert.equal(core.dayIndex(d), w48(d), "day " + d);
  assert.ok(TODAY < CUT);
});

test("from the cut: never two Hard days in a row, at most 10 Hard in any 30 days, no obvious puzzle, every Easy/Medium puzzle each cycle", () => {
  const days = []; for (let d = CUT; d < CUT + 900; d++) days.push(core.dayIndex(d));
  days.forEach((i, k) => { assert.ok(core.GRADES.list[i].g[1] !== "x"); if (k) assert.ok(!(hard(i) && hard(days[k - 1])), "two Hard in a row at day " + (CUT + k)); });
  for (let k = 0; k + 30 <= days.length; k++) assert.ok(days.slice(k, k + 30).filter(hard).length <= 10, "window at day " + (CUT + k));
  const em = W48.filter((i) => !hard(i)), cyc = new Set(days.slice(0, core.BALANCED.length));
  em.forEach((i) => assert.ok(cyc.has(i), "Easy/Medium puzzle " + i + " missing from a cycle"));
  // the switch-over itself: the day before the cut (w48) and the cut day are not both Hard
  assert.ok(!(hard(w48(CUT - 1)) && hard(core.dayIndex(CUT))));
});
