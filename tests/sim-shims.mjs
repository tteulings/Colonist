// The old import paths of the modules that move into src/sim (single-version plan, S1) keep their exact export lists as thin shims.
//   node tests/sim-shims.mjs                    check every row of MOVES (exit 1 on any failure)
//   node tests/sim-shims.mjs --activate <group> turn on one group's block of src/sim/index.js (S1-move, after that group's git mv; groups below)
//   node tests/sim-shims.mjs --verbose          also list the names per path
// Per old path (the export names of `git show ac22e6e:<path>` are the reference):
//   not moved yet  the file at the old path is still the module itself: its export names must be the reference (plus the names listed in `adds`);
//   moved          the new path exists and the old path is a shim: the shim imports only from src/sim/index.js (the registry shim also keeps its page-only
//                  gmFlag), its export names equal the reference, and every name is the SAME binding as the index's (determinize = determinizeLegacy).
// Index check (always): every export line of src/sim/index.js, active or not yet active ("//~ " prefix), names a module that exists at its future
// path or, before the move, at its old path (MOVES maps one to the other), and that module exports each listed name; no name is exported twice;
// every shim name maps to an index name. Active lines must point at files that exist.
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BASE = "ac22e6e"; // v2.0.39, the tree before the package

// Groups in the order S1-move executes them: every module imports only modules of its own or an earlier group (the generator checks this).
// kind: "move" = git mv old new + shim at old; "shim" = no move, the old file becomes a shim (a barrel whose modules all moved);
//       "new" = a file added by S1-api (not in BASE): git mv only, no shim (its one importer is edited instead).
// rename: index name -> the old name the shim exports it as. drop: old names the index takes from another module (same binding). adds: names
// the module gained in S1-api (exported by the index, not by the shim). keep: names the shim defines itself (page-only code). pageImports:
// the page modules that kept code imports (besides the index).
export const GROUPS = ["core+odds", "rules", "bots", "mc", "boards"]; // "boards": S2b (boards API, the 5-6 board half of six.js, the Seafarers bot mixin)
export const MOVES = [
  { group: "core+odds", old: "src/core/constants.js", new: "src/sim/core/constants.js" },
  { group: "core+odds", old: "src/master/leaf-fit.js", new: "src/sim/odds/leaf-fit.js" },
  { group: "core+odds", old: "src/master/leaf-gbm-model.js", new: "src/sim/odds/leaf-gbm-model.js" },
  { group: "core+odds", old: "src/master/leaf-gbm-sea-model.js", new: "src/sim/odds/leaf-gbm-sea-model.js" },
  { group: "core+odds", old: "src/master/leaf-gbm.js", new: "src/sim/odds/leaf-gbm.js" },
  { group: "core+odds", old: "src/master/sim.js", new: "src/sim/core/state.js", drop: ["RESOURCES", "DEV_CARD_TYPES"], rename: { determinizeLegacy: "determinize" } },
  { group: "core+odds", old: "src/api/actions.js", new: "src/sim/core/actions.js" },
  { group: "rules", old: "src/maps.js", new: "src/sim/rules/maps.js", drop: ["mulberry32"] },
  { group: "rules", old: "src/seafarers/scenario.js", new: "src/sim/rules/seafarers/scenario.js", drop: ["SHIP_COST", "SHIP_LIMIT"] },
  { group: "rules", old: "src/seafarers/randsea.js", new: "src/sim/rules/seafarers/randsea.js" },
  { group: "rules", old: "src/seafarers/rules.js", new: "src/sim/rules/seafarers/rules.js" },
  { group: "rules", old: "src/api/engine.js", new: "src/sim/core/engine.js" },
  { group: "bots", old: "src/bots/registry.js", new: "src/sim/bots/registry.js", keep: ["gmFlag"], adds: ["setBotVisibility"] },
  { group: "bots", old: "src/review/engine.js", new: "src/sim/core/load.js" },
  { group: "bots", old: "src/bots/probe.js", new: "src/sim/bots/probe.js" },
  { group: "bots", old: "src/bots/host.js", new: "src/sim/bots/host.js" },
  { group: "bots", old: "src/ai-rules.js", new: "src/sim/bots/ai-rules.js" },
  { group: "bots", old: "src/ai-tree.js", new: "src/sim/bots/ai-tree.js" },
  { group: "mc", old: "src/mc/trace.js", new: "src/sim/bots/trace.js", kind: "new" },
  { group: "mc", old: "src/mc/futures.js", new: "src/sim/mc/futures.js", drop: ["mulberry32"] },
  { group: "mc", old: "src/mc/determinize.js", new: "src/sim/mc/determinize.js" },
  { group: "mc", old: "src/mc/simulate.js", new: "src/sim/mc/simulate.js" },
  { group: "mc", old: "src/mc/collectors.js", new: "src/sim/mc/collectors.js" },
  { group: "mc", old: "src/mc/tasks.js", new: "src/sim/mc/tasks.js" },
  { group: "mc", old: "src/mc/runners.js", new: "src/sim/mc/runners.js" },
  { group: "mc", old: "src/mc/index.js", new: null, kind: "shim" },
  // S2b: six.js keeps the Special Building Phase (keep) and re-exports its board half; seafarers/ai.js moves whole and gains installSeaAI
  { group: "boards", old: "src/six.js", new: "src/sim/rules/six-board.js" }, // R1: the Special Building Phase moved too (src/sim/rules/six-sbp.js, group "sbp")
  { group: "hotseat", old: "src/hotseat.js", new: "src/sim/rules/hotseat.js" }, // R1: the page's cover and hand-off stay in src/hotseat-ui.js
  { group: "boards", old: "src/seafarers/ai.js", new: "src/sim/bots/seafarers-ai.js", adds: ["installSeaAI"] },
  // S2 (after S1): the search bots; their index block "bots-search" is appended active (no staging)
  { group: "bots-search", old: "src/master/search.js", new: "src/sim/bots/search.js", adds: ["candidatesFor"] },
  { group: "bots-search", old: "src/master/parallel.js", new: "src/sim/bots/parallel.js" },
  { group: "bots-search", old: "src/review/aims.js", new: "src/sim/bots/aims.js", rename: { AIM_SRC: "SRC", AIM_SRC_NAME: "SRC_NAME" } },
  { group: "review-stats", old: "src/review/luck.js", new: "src/sim/review/luck.js", rename: {"LUCK_PIPS":"PIPS"} },
  { group: "review-stats", old: "src/review/score.js", new: "src/sim/review/score.js", rename: {"scoreLimitsFor":"limitsFor","SCORE_TRIVIAL":"TRIVIAL","SCORE_SE_SHRINK":"SE_SHRINK"} },
  { group: "review-stats", old: "src/stats.js", new: "src/sim/review/stats.js", drop: ["RES"] },
  { group: "review-eval", old: "src/review/bands.js", new: "src/sim/review/bands.js" },
  { group: "review-eval", old: "src/review/why.js", new: "src/sim/review/why.js" },
  { group: "review-eval", old: "src/review/why-mc.js", new: "src/sim/review/why-mc.js", drop: ["checkpoints","traceStart","featuresOf"] },
  { group: "review-eval", old: "src/review/evaluate.js", new: "src/sim/review/evaluate.js", keep: ["reviewModel"], drop: ["vcOf","seOf","VERDICTS","SEVERE","WORSE","FMT","LIMITS","SETUP_LIMITS","GREAT","BEST_LEAD","CLASSES","clsOf","markOfCls","gpOf","tradeShow","decide","totals"] },
  { group: "daily", old: "src/daily.js", new: "src/sim/rules/daily.js", keep: ["dayLink", "loadDays", "saveDay", "patchDay", "loadRunMeta", "clearRun", "introSeen", "markIntroSeen", "loadBot", "saveBot", "stateOf"], rename: { DAILY_TURN_LIMIT: "TURN_LIMIT", DAILY_WIN_POINTS: "WIN_POINTS", DAILY_TZ: "TZ", dailyNowMs: "nowMs", dailyMulberry32: "mulberry32", compareDays: "compare", encodeDay: "encode", decodeDay: "decode", DAILY_KEYS: "KEYS" } }, // R1: the page keeps the storage and the share link
  { group: "daily", old: "src/daily-bot.js", new: "src/sim/bots/daily-bot.js" },
  { group: "bots-play", old: "src/bots/legacy.js", new: "src/sim/bots/legacy.js" },
  { group: "bots-play", old: "src/bots/search.js", new: "src/sim/bots/search-bot.js" },
  { group: "events", old: "src/core/events.js", new: "src/sim/core/events.js", keep: ["eventToText"], pageImports: ["../i18n.js"], adds: ["eventText"] }, // R1: the page keeps the translation
  { group: "luck-mc", old: "src/review/luck-mc.js", new: "src/sim/mc/luck-mc.js", drop: ["shuffle"], rename: {"luckSnap":"snap","luckBack":"back","luckPlay":"play","luckHash":"hash","luckLoadEvent":"loadEvent","luckLeafOf":"leafOf"} },
];

// export names of a module's source, statically (comments stripped; strings kept)
function stripComments(s) {
  let o = "", i = 0, q = null;
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (q) { o += c; if (c === "\\") { o += n ?? ""; i += 2; continue; } if (c === q) q = null; i++; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; o += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { const e = s.indexOf("*/", i + 2); i = e < 0 ? s.length : e + 2; o += " "; continue; }
    o += c; i++;
  }
  return o;
}
export function exportNames(src) {
  const s = stripComments(src), out = [];
  if (/\bexport\s*\*/.test(s)) throw new Error("export * is not supported by the static reader");
  for (const m of s.matchAll(/\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\s*\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) out.push(m[1]);
  // more declarators in one `export const a = ..., b = ...;` statement (commas at bracket depth 0, strings skipped)
  for (const m of s.matchAll(/\bexport\s+(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=/g)) {
    let i = m.index + m[0].length, d = 0, q = null;
    for (; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === "`") q = c;
      else if ("([{".includes(c)) d++;
      else if (")]}".includes(c)) d--;
      else if (d === 0 && (c === ";" || (c === "\n" && !/^\s*[.,?:+\-*/|&]/.test(s.slice(i + 1, i + 40))))) break;
      else if (d === 0 && c === ",") { const n = s.slice(i + 1).match(/^\s*([A-Za-z_$][\w$]*)\s*=(?!=)/); if (n) out.push(n[1]); }
    }
  }
  for (const m of s.matchAll(/\bexport\s+(?:const|let|var)\s*[{[]/g)) throw new Error("destructuring export is not supported by the static reader");
  for (const m of s.matchAll(/\bexport\s*\{([^}]*)\}/g)) m[1].split(",").map((x) => x.trim()).filter(Boolean).forEach((x) => out.push(x.split(/\s+as\s+/).pop().trim()));
  if (/\bexport\s+default\b/.test(s)) out.push("default");
  return out;
}
export const baseSource = (p) => execFileSync("git", ["show", `${BASE}:${p}`], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const relSpec = (fromFile, toFile) => { let r = path.relative(path.dirname(fromFile), toFile).split(path.sep).join("/"); return r.startsWith(".") ? r : "./" + r; };
export const shimSpec = (old) => relSpec(old, "src/sim/index.js");

// the index's view of a row: [[indexName, shimName]] (what the shim exports and from which index name)
export function shimPairs(row, oldNames) {
  const inv = Object.fromEntries(Object.entries(row.rename || {}).map(([k, v]) => [v, k]));
  return oldNames.filter((n) => !(row.keep || []).includes(n)).map((n) => [inv[n] || n, n]);
}

const INDEX = "src/sim/index.js";
// parse src/sim/index.js: groups with their export lines (active or "//~ ")
export function readIndex() {
  const lines = fs.readFileSync(path.join(ROOT, INDEX), "utf8").split("\n"); let g = null; const out = [];
  lines.forEach((l, i) => {
    const o = l.match(/^\/\/ <group ([\w+-]+)>$/), c = l.match(/^\/\/ <\/group ([\w+-]+)>$/);
    if (o) { g = o[1]; return; } if (c) { g = null; return; }
    const m = l.match(/^(\/\/~ )?export \{([^}]*)\} from "([^"]+)";$/);
    if (m) out.push({ line: i + 1, group: g, active: !m[1], names: m[2].split(",").map((x) => x.trim()).filter(Boolean).map((x) => { const [src, as] = x.split(/\s+as\s+/); return { src, exp: as || src }; }), spec: m[3], file: path.posix.join("src/sim", m[3]) });
    else if (/\bexport\b/.test(l) && !l.startsWith("//") && !/^export \{\};/.test(l)) out.push({ line: i + 1, bad: l }); // `export {};` keeps the file an ES module
  });
  return out;
}

function activate(group) {
  if (!GROUPS.includes(group)) { console.error(`unknown group ${group}; groups: ${GROUPS.join(", ")}`); process.exit(2); }
  const f = path.join(ROOT, INDEX), lines = fs.readFileSync(f, "utf8").split("\n"); let inG = false, n = 0;
  const out = lines.map((l) => {
    if (l === `// <group ${group}>`) inG = true; else if (l === `// </group ${group}>`) inG = false;
    else if (inG && l.startsWith("//~ ")) { n++; return l.slice(4); }
    return l;
  });
  fs.writeFileSync(f, out.join("\n")); console.log(`activated ${n} export line(s) of group ${group} in ${INDEX}`);
}

async function main() {
  const flag = (k) => process.argv.includes(k), arg = (k) => (flag(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
  if (flag("--activate")) return activate(arg("--activate"));
  let fails = 0; const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x ? "  (" + x + ")" : ""}`); if (!ok) fails++; };
  const fwd = Object.fromEntries(MOVES.filter((r) => r.new).map((r) => [r.new, r.old]));

  // index
  const idx = exists(INDEX) ? readIndex() : null; const idxNames = new Map();
  if (!idx) console.log(`INFO ${INDEX} does not exist`);
  else {
    for (const e of idx.filter((x) => x.bad)) check(false, `${INDEX}:${e.line} is an export line of the expected form`, e.bad);
    const lines = idx.filter((x) => !x.bad);
    for (const e of lines) {
      const at = exists(e.file) ? e.file : fwd[e.file] && exists(fwd[e.file]) ? fwd[e.file] : null;
      if (e.active && !exists(e.file)) { check(false, `${INDEX}:${e.line} active line points at an existing file`, e.file); continue; }
      if (!at) { check(false, `${INDEX}:${e.line} ${e.file} exists at its future or old path`); continue; }
      const m = await imp(at), miss = e.names.filter((n) => !(n.src in m)).map((n) => n.src);
      check(!miss.length, `${INDEX}:${e.line} [${e.group}${e.active ? "" : ", not active"}] ${e.names.length} names from ${e.file}${at !== e.file ? " (now " + at + ")" : ""}`, miss.length ? "missing: " + miss.join(" ") : "");
      e.names.forEach(({ src, exp }) => { if (idxNames.has(exp)) check(false, `name ${exp} exported once by the index`, `${idxNames.get(exp).file} and ${e.file}`); else idxNames.set(exp, { ...e, at, mod: m, src }); });
    }
    console.log(`INFO index: ${idxNames.size} names, ${lines.filter((x) => x.active).length}/${lines.length} export lines active`);
  }

  // shims
  let moved = 0, waiting = 0;
  for (const row of MOVES) {
    if (row.kind === "new") {
      const st = exists(row.new) ? "moved" : exists(row.old) ? "not moved yet" : "MISSING";
      check(st !== "MISSING", `${row.old} -> ${row.new} (new in S1, no shim): ${st}`); continue;
    }
    let ref; try { ref = exportNames(baseSource(row.old)); } catch (e) { check(false, `${row.old}: read ${BASE}:${row.old}`, e.message.split("\n")[0]); continue; }
    const refSet = new Set(ref), src = fs.readFileSync(path.join(ROOT, row.old), "utf8");
    const specs = [...stripComments(src).matchAll(/\bfrom\s*["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1] || m[2]);
    const isShim = specs.length > 0 && specs.every((s) => s === shimSpec(row.old) || (row.pageImports || []).includes(s)); // pageImports: what the kept page-only code needs
    const isMoved = row.kind === "shim" ? isShim : exists(row.new);
    const m = await imp(row.old), names = Object.keys(m);
    if (!isMoved) {
      waiting++;
      const extra = names.filter((n) => !refSet.has(n) && !(row.adds || []).includes(n)), miss = ref.filter((n) => !names.includes(n));
      check(!extra.length && !miss.length, `${row.old}: not moved yet, ${names.length} exports = ${BASE} (${ref.length})${row.adds ? " + " + row.adds.join(" ") : ""}`, [extra.length ? "extra: " + extra.join(" ") : "", miss.length ? "missing: " + miss.join(" ") : ""].filter(Boolean).join("; "));
      if (flag("--verbose")) console.log("     " + ref.join(" "));
      continue;
    }
    moved++;
    check(isShim, `${row.old}: is a shim that imports only from ${shimSpec(row.old)}`, specs.join(" "));
    const extra = names.filter((n) => !refSet.has(n)), miss = ref.filter((n) => !names.includes(n));
    check(!extra.length && !miss.length, `${row.old}: shim exports = ${BASE} (${ref.length} names)${row.new ? " -> " + row.new : ""}`, [extra.length ? "extra: " + extra.join(" ") : "", miss.length ? "missing: " + miss.join(" ") : ""].filter(Boolean).join("; "));
    if (idx) {
      const bad = shimPairs(row, ref).filter(([iN, sN]) => !idxNames.has(iN) || !idxNames.get(iN).active || idxNames.get(iN).mod[idxNames.get(iN).src] !== m[sN]).map(([iN, sN]) => (iN === sN ? sN : `${sN}=${iN}`));
      check(!bad.length, `${row.old}: every shim name is the index's binding`, bad.join(" "));
    }
    const lost = (row.keep || []).filter((n) => typeof m[n] === "undefined");
    if (row.keep) check(!lost.length, `${row.old}: keeps ${row.keep.join(" ")}`, lost.join(" "));
  }
  // every shim name has an index name (before the move too: the index is the contract S1-move fills in)
  if (idx) for (const row of MOVES.filter((r) => r.kind !== "new")) {
    const pairs = shimPairs(row, exportNames(baseSource(row.old))), miss = pairs.filter(([iN]) => !idxNames.has(iN)).map(([iN]) => iN);
    const adds = (row.adds || []).filter((n) => !idxNames.has(n));
    if (miss.length || adds.length) check(false, `${row.old}: every name is in the index`, [...miss, ...adds].join(" "));
  }
  // S2: the bots' English resource names (src/sim/core/constants.js RES_NAME_EN) are the page's table (src/resources.js RES_EN), same keys in the same order
  { const a = (await imp("src/sim/core/constants.js")).RES_NAME_EN, b = (await imp("src/resources.js")).RES_EN;
    check(JSON.stringify(a) === JSON.stringify(b), "RES_NAME_EN (src/sim/core/constants.js) = RES_EN (src/resources.js)", JSON.stringify(a)); }
  console.log(`\n${moved} moved, ${waiting} not moved yet, ${MOVES.filter((r) => r.kind === "new").length} new file(s)`);
  console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
