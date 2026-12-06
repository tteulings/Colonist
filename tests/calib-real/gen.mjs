// Runs collect.mjs shards in parallel Node processes (lanes) and resumes: a shard whose output file exists is skipped (a shard writes
// <name>.part and renames it when complete). CPU seconds per shard are appended to <dir>/cpu.jsonl.
//   node tests/calib-real/gen.mjs --dir <raw dir> [--lanes 4] [--plan default] [--only c4,sea]
// The default plan (seeds per variant; the first 600 classic-4 games also get the --mmB policy-mismatch values):
//   c4 1..2000, c3 / c56 / lake / shape 1..300, sea / rsea 1..250, m4 1..300; shards of 25 games.
import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const dir = arg("--dir"); if (!dir) throw new Error("--dir <raw dir> required");
fs.mkdirSync(dir, { recursive: true });
const lanes = +arg("--lanes", 4), only = arg("--only") ? arg("--only").split(",") : null, SH = 25;
const PLAN = [["c4", 2000, 600], ["sea", 250], ["rsea", 250], ["m4", 300], ["c3", 300], ["c56", 300], ["lake", 300], ["shape", 300]];
const jobs = [];
for (const [v, N, mmB = 0] of PLAN) {
  if (only && !only.includes(v)) continue;
  for (let from = 1; from <= N; from += SH) jobs.push({ v, from, n: Math.min(SH, N - from + 1), mmB: from <= mmB });
}
// interleave the variants so a partial run already covers every one
jobs.sort((a, b) => a.from - b.from || PLAN.findIndex((x) => x[0] === a.v) - PLAN.findIndex((x) => x[0] === b.v));
const todo = jobs.filter((j) => !fs.existsSync(path.join(dir, `${j.v}-${j.from}.jsonl`)));
console.log(`${jobs.length} shards, ${todo.length} to do, ${lanes} lanes`);
let next = 0, done = 0; const t0 = Date.now();
function lane() {
  if (next >= todo.length) return Promise.resolve();
  const j = todo[next++], out = path.join(dir, `${j.v}-${j.from}.jsonl`), part = out + ".part";
  if (fs.existsSync(part)) fs.unlinkSync(part);
  return new Promise((ok) => {
    const a = [path.join(HERE, "collect.mjs"), "--variant", j.v, "--from", String(j.from), "--n", String(j.n), "--out", part, "--quiet", "--cpu", path.join(dir, "cpu.jsonl"), ...(j.mmB ? ["--mmB"] : [])];
    const c = spawn(process.execPath, ["--no-warnings", ...a], { stdio: ["ignore", "inherit", "inherit"] });
    c.on("exit", (code) => {
      if (code === 0) fs.renameSync(part, out); else console.log(`shard ${j.v}-${j.from} failed (exit ${code})`);
      done++; console.log(`${new Date().toISOString().slice(11, 19)} ${done}/${todo.length} ${j.v}-${j.from} ${code === 0 ? "ok" : "FAIL"} (${((Date.now() - t0) / 60000).toFixed(1)} min)`);
      ok();
    });
  }).then(lane);
}
await Promise.all(Array.from({ length: lanes }, lane));
