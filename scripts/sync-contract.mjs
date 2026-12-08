// The recap Function's contract (single-version plan, S5): the names of the engine's outputs that the AI prompts may cite, generated from the app so
// the Function (CommonJS, deployed on its own, never loads the ESM package) cannot drift from it.
//   node scripts/sync-contract.mjs          write azure/recap-fn/src/functions/contract.json
//   node scripts/sync-contract.mjs --check  exit 1 when contract.json is stale, when recap.js cites a fact id the contract does not have, or when a
//                                           prompt of recap.js (loaded with @azure/functions stubbed, every mode run against a fake model) misses a
//                                           contract name it builds from the contract (run in CI / before a deploy of azure/recap-fn)
// Sources (nothing here is typed twice):
//   verdicts          src/review/score.js VERDICTS + VC_WORDS (the verdict classes of a reviewed decision and what may be said of each)
//   grades            src/review/score.js GRADES + GRADE_WORDS + STAR_Z / STAR_MIN (w42: the move classes the app shows, the facts' rating, and the clearlyBest star)
//   lessonCategories  src/review/ai-tools.js lessonsKind (the get_lessons tool's categories and the decision kinds each one covers)
//   facts             docs/design/glossary-v199.md (one definition per number: NL label, EN label, unit, the first sentence of the definition)
//                     for the fact ids in FACT_IDS (the ones a prompt may cite)
//   tools             the tool definitions recap.js gives the model (names, descriptions, argument schemas, as sent), its loop caps, and per tool
//                     the arguments the client's runners read (src/review/ai-tools.js aiToolRun / aiSimPlan, TOOL_NAMES, TIER2, CAPS, REFINE_TOOL);
//                     --check fails when the two sides drift (names, tier 2, caps, an argument the client reads that the schema lacks, categories)
//   variant           the variant descriptor fields (board kind incl. random boards, victory target, ships, pirate, gold, fog, harbors); package L fills them
//   posts             the decided win-chance waterfall (plan section 5): prior, setup picks, moves, model gap, luck (today's luck-mc method),
//                     others' decisions, rest. EN names are the app's own words where it has them, NL from the app's i18n tables (src/i18n*.js);
//                     names the app does not show yet are provisional (W7 settles their wording). `today` = the fact id that holds the post today.
// The output has no date or version stamp, so a rerun on an unchanged tree writes the same bytes.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "azure/recap-fn/src/functions/contract.json"), RECAP = path.join(ROOT, "azure/recap-fn/src/functions/recap.js");
const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const die = (msg) => { console.error("sync-contract: " + msg); process.exit(1); };

// the fact ids a prompt may cite (each must have a row in the glossary)
const FACT_IDS = ["fair", "startCost", "moveCost", "movesTotal", "luck", "others", "vd.after", "vd.peak"];

// the decided waterfall posts, in order (plan section 5). en: the app's word (NL looked up in i18n) unless nl is given (provisional).
const POSTS = [
  { id: "prior", en: "Start: board and seat order", today: "su.prior", def: "The measured win chance before any pick: the board and the seat order, read against the fair share." },
  { id: "setupPicks", en: "Start picks", today: "startCost", def: "What the seat's set-up picks gave up against the best spots found for each pick." },
  { id: "moves", en: "Moves", today: "moveCost", def: "What the seat's scored moves after the set-up gave up against best play." },
  { id: "modelGap", en: "Model gap", nl: "Modelverschil", provisional: true, today: null, def: "What best play is worth above the seat's own bot policy that plays the futures." },
  { id: "luck", en: "Luck", today: "luck", method: "luck-mc", def: "Dice, steals and drawn cards as win chance, per roll against all outcomes of the same moment (the review's luck run)." },
  { id: "others", en: "What the others did", today: "others", def: "The other players' decisions (today's others row also holds their luck and what the estimates cannot tell apart)." },
  { id: "rest", en: "Rest", nl: "Rest", provisional: true, today: null, def: "The estimator's chance steps minus the luck row: shown as its own small row with its margin, never folded into the others." },
];

function verdicts() {
  const f = path.join(ROOT, "src/sim/review/score.js"), s = fs.readFileSync(f, "utf8"); // the package file (src/review/score.js only re-exports it)
  // score.js has no imports; read it as data without loading the page's module graph
  const vs = /export const VERDICTS = (\[[^\]]*\])/.exec(s), vw = /export const VC_WORDS = (\{.*\});\s*$/m.exec(s);
  if (!vs || !vw) die(`VERDICTS / VC_WORDS not found in ${rel(f)}`);
  const ids = JSON.parse(vs[1]), words = Function(`"use strict"; return (${vw[1]});`)();
  return ids.map((id) => { if (typeof words[id] !== "string") die(`VC_WORDS has no ${id}`); return { id, say: words[id] }; });
}
/** w42 the move classes the app shows (score.js GRADES + GRADE_WORDS) and the star rule (STAR_Z, STAR_MIN): the recap prompt's RATING line */
function grades() {
  const f = path.join(ROOT, "src/sim/review/score.js"), s = fs.readFileSync(f, "utf8");
  const gs = /export const GRADES = (\[[^\]]*\])/.exec(s), gw = /export const GRADE_WORDS = (\{.*\});\s*$/m.exec(s), st = /export const STAR_Z = ([\d.]+), STAR_MIN = ([\d.]+);/.exec(s);
  if (!gs || !gw || !st) die(`GRADES / GRADE_WORDS / STAR_Z, STAR_MIN not found in ${rel(f)}`);
  const ids = JSON.parse(gs[1]), words = Function(`"use strict"; return (${gw[1]});`)();
  return { list: ids.map((id) => { if (typeof words[id] !== "string") die(`GRADE_WORDS has no ${id}`); return { id, say: words[id] }; }), star: { field: "clearlyBest", z: +st[1], minPct: Math.round(+st[2] * 100) } };
}
function lessonCategories() {
  const f = path.join(ROOT, "src/review/ai-tools.js"), m = /const lessonsKind = (\{[^\n]*\});/.exec(fs.readFileSync(f, "utf8"));
  if (!m) die(`lessonsKind not found in ${rel(f)}`);
  const o = Function(`"use strict"; return (${m[1]});`)();
  return Object.entries(o).map(([id, kinds]) => ({ id, kinds }));
}
const firstSentence = (t) => { const m = /^(.+?[.!?])(\s|$)/.exec(t.replace(/`/g, "").trim()); return (m ? m[1] : t.replace(/`/g, "").trim()); };
function facts() {
  const f = path.join(ROOT, "docs/design/glossary-v199.md"), rows = new Map();
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    if (!line.startsWith("| `")) continue;
    const c = line.split(" | ").map((x) => x.replace(/^\|\s*|\s*\|$/g, "").trim()), id = /^`([^`]+)`$/.exec(c[0]);
    if (!id || c.length < 5 || rows.has(id[1])) continue;
    // concept rows: id | NL | EN | unit | sign | definition | source; verdict rows: id | NL | EN | unit | definition
    rows.set(id[1], { id: id[1], en: c[2], nl: c[1], unit: c[3], def: firstSentence(c.length >= 7 ? c[5] : c[4]) });
  }
  return FACT_IDS.map((id) => rows.get(id) || die(`fact ${id} has no row in ${rel(f)}`));
}
function nlTable() {
  const m = new Map(), dir = path.join(ROOT, "src");
  for (const n of fs.readdirSync(dir).filter((x) => /^i18n.*\.js$/.test(x)).sort()) {
    const s = fs.readFileSync(path.join(dir, n), "utf8"), re = /\["((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"\]/g; let r;
    while ((r = re.exec(s))) if (!m.has(r[1])) m.set(r[1], r[2]);
  }
  return m;
}
function posts() {
  const nl = nlTable();
  return POSTS.map((p) => {
    const n = p.nl ?? nl.get(p.en); if (!n) die(`post ${p.id}: no Dutch for "${p.en}" in src/i18n*.js`);
    return { id: p.id, en: p.en, nl: n, def: p.def, today: p.today, ...(p.method ? { method: p.method } : {}), ...(p.provisional ? { provisional: true } : {}) };
  });
}

// the variant descriptor: the fields that say which game is being played, so a prompt can talk about Seafarers and random boards without
// special prompts (package L fills them from the package's rules API; S2b's makeBoard kinds). Names are provisional until L.
const VARIANT = [
  { id: "board", type: "string", en: "Board", nl: "Bord", def: "The board kind: classic, map:<id>, random-shape, sea:<scenario> or sea-random (random boards included)." },
  { id: "target", type: "integer", en: "Victory target", nl: "Puntendoel", def: "The points a player needs to win (settings winPoints)." },
  { id: "ships", type: "boolean", en: "Ships", nl: "Schepen", def: "Ships can be built and moved (Seafarers)." },
  { id: "pirate", type: "boolean", en: "Pirate", nl: "Piraat", def: "A pirate on the sea can be moved instead of the robber and blocks ships next to it." },
  { id: "gold", type: "boolean", en: "Gold fields", nl: "Goudvelden", def: "Gold hexes pay a resource of the owner's choice." },
  { id: "fog", type: "boolean", en: "Fog", nl: "Mist", def: "Some hexes stay hidden until a ship or road reaches them." },
  { id: "harbors", type: "string", en: "Harbors", nl: "Havens", def: "Where the harbors are and which trade rates they give (fixed, random or none)." },
];

/** run recap.js (CommonJS) in a child with @azure/functions stubbed, contract.json served from memory (so a missing or stale file on disk does
 *  not matter) and a fake model; returns every request body it sends, one per mode */
function recapRun(contract) {
  const stub = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "contract-")), fnDir = path.join(stub, "node_modules/@azure/functions");
  fs.mkdirSync(fnDir, { recursive: true });
  fs.writeFileSync(path.join(fnDir, "index.js"), "const h = {}; module.exports = { app: { http: (n, o) => { h[n] = o; } }, __h: h };\n");
  fs.writeFileSync(path.join(stub, "contract.json"), JSON.stringify(contract));
  const run = `
    const Module = require("module"), C = ${JSON.stringify(path.join(path.dirname(RECAP), "contract.json"))}, real = Module._resolveFilename;
    Module._resolveFilename = function (req, parent, ...r) { const f = real.call(this, req === "./contract.json" ? ${JSON.stringify(path.join(stub, "contract.json"))} : req, parent, ...r); return f; };
    const sent = []; process.env.IDENTITY_ENDPOINT = "http://id"; process.env.OAI_ENDPOINT = "http://oai";
    global.fetch = async (u, o) => String(u).startsWith("http://id") ? { ok: true, json: async () => ({ access_token: "t" }) } : (sent.push(o.body), { ok: true, json: async () => ({ choices: [{ message: { content: "{}" } }] }) });
    require(${JSON.stringify(RECAP)}); const h = require("@azure/functions").__h.recap.handler; let i = 0;
    const modes = [{}, { mode: "explain" }, { mode: "lesson" }, { mode: "themes" }, { mode: "compose", index: {} }, { mode: "insights", index: {} }, { mode: "game", index: {} }];
    (async () => { for (const b of modes) await h({ headers: { get: () => "10.0.0." + i++ }, json: async () => ({ facts: { a: 1 }, ...b }) }, { error() {} }); process.stdout.write(JSON.stringify(sent)); })();`;
  try { return JSON.parse(execFileSync(process.execPath, ["-e", run], { env: { ...process.env, NODE_PATH: path.join(stub, "node_modules") }, encoding: "utf8" })); }
  finally { fs.rmSync(stub, { recursive: true, force: true }); }
}
/** the tool definitions recap.js gives the model (as sent: the insights request carries every tool) and its loop caps (from its source) */
function recapTools(sent) {
  const body = sent.map((b) => JSON.parse(b)).find((b) => Array.isArray(b.tools) && b.response_format?.json_schema?.name === "insights");
  if (!body) die(`${rel(RECAP)} sent no insights request with tools`);
  const src = fs.readFileSync(RECAP, "utf8"), m = /const MAX_ROUNDS = (\d+), MAX_CALLS = (\d+), SIM_CAP = (\{[^}]*\}), SIM = new Set\((\[[^\]]*\])\)/.exec(src);
  if (!m) die(`MAX_ROUNDS / MAX_CALLS / SIM_CAP / SIM not found in ${rel(RECAP)}`);
  const caps = { rounds: +m[1], calls: +m[2], sims: Function(`"use strict"; return (${m[3]});`)() }, tier2 = JSON.parse(m[4]);
  return { caps, tier2, list: body.tools.map((t) => ({ name: t.function.name, description: t.function.description, parameters: t.function.parameters })) };
}
/** the arguments the client's tool runners (src/review/ai-tools.js aiToolRun / aiSimPlan) read per tool, by a scan of their source */
function clientArgs() {
  const s = fs.readFileSync(path.join(ROOT, "src/review/ai-tools.js"), "utf8");
  const block = (from) => { const o = s.indexOf("{", from); let d = 0; for (let i = o; i < s.length; i++) { if (s[i] === "{") d++; else if (s[i] === "}" && --d === 0) return s.slice(o, i + 1); } return die("unbalanced braces in ai-tools.js"); };
  // callbacks that rebind `a` ((a, b) => b.score - a.score, (a, h) => a + h) are cut out first: their `a` is not the tool's arguments
  const unshadow = (t) => { let out = "", i = 0; const re = /\(a(?:, \w+)?\) =>/g; let m;
    while ((m = re.exec(t))) { out += t.slice(i, m.index); let j = m.index + m[0].length, d = 0;
      for (; j < t.length; j++) { const ch = t[j]; if ("([{".includes(ch)) d++; else if (")]}".includes(ch)) { if (--d < 0) break; } else if (ch === "," && d === 0) break; }
      i = j; re.lastIndex = j; }
    return out + t.slice(i); };
  const reads = (t) => [...new Set([...unshadow(t).matchAll(/\ba\.(\w+)/g)].map((m) => m[1]))];
  const fn = (name) => { const i = s.indexOf(`function ${name}(`); if (i < 0) die(`ai-tools.js has no ${name}`); return block(s.indexOf(")", i)); };
  const pickReads = reads(block(s.indexOf("=>", s.indexOf("const pick = ("))));
  const out = {}, add = (tool, t) => { out[tool] = [...new Set([...(out[tool] || []), ...reads(t), ...(/\bpick\(g, a\b/.test(t) ? pickReads : [])])]; };
  for (const name of ["aiToolRun", "aiSimPlan"]) {
    const body = fn(name), at = s.indexOf(body); let rest = body;
    for (const m of [...body.matchAll(/if \(name === "(\w+)"\) \{/g)]) { const b = block(at + m.index + m[0].length - 1); add(m[1], b); rest = rest.replace(b, ""); }
    const g = /if \(name !== "(\w+)"\)/.exec(rest); if (g) add(g[1], rest.slice(g.index)); // aiSimPlan: everything after the guard is that tool
  }
  return out;
}
async function client() {
  const m = await import(path.join(ROOT, "src/review/ai-tools.js"));
  return { names: m.TOOL_NAMES, tier2: [...m.TIER2], caps: m.CAPS, refine: m.REFINE_TOOL, args: clientArgs() };
}

/** v2.0.43 how much text the model may write on the AI tab (src/review/ai-limits.js AI_LIMITS): recap.js puts these numbers in its prompts, the client trims to them */
async function limits() { const m = await import(path.join(ROOT, "src/review/ai-limits.js")); return { ...m.AI_LIMITS }; }

export async function buildContract() {
  const base = {
    note: "GENERATED by scripts/sync-contract.mjs from the app (src/review/score.js, src/review/ai-tools.js, src/review/ai-limits.js, docs/design/glossary-v199.md, src/i18n*.js) and the tool definitions of recap.js; do not edit, rerun the script",
    v: 1,
    verdicts: verdicts(),
    grades: grades(),
    lessonCategories: lessonCategories(),
    facts: facts(),
    posts: posts(),
    limits: await limits(),
  };
  const R = recapTools(recapRun(base)), C = await client();
  const tools = { caps: { ...R.caps, moves: C.caps.moves }, tier2: R.tier2, refine: C.refine,
    list: R.list.map((t) => ({ ...t, clientReads: C.args[t.name] || [], runner: t.name === C.refine ? "src/review-refine.js" : C.tier2.includes(t.name) ? "src/review/ai-tools.js aiSimPlan" : "src/review/ai-tools.js aiToolRun" })) };
  return { ...base, tools, variant: { provisional: true, fields: VARIANT } };
}
export const text = (c) => JSON.stringify(c, null, 1) + "\n";

/** recap.js's tool definitions against the client's tools: the same names, tier 2 set, caps, lesson categories; every argument a runner reads is in the schema */
async function toolDrift(c) {
  const fails = [], C = await client(), R = recapTools(recapRun(c)), same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const rn = R.list.map((t) => t.name);
  if (!same([...rn].sort(), [...C.names].sort())) fails.push(`tool names differ: recap.js [${rn}] vs ai-tools.js TOOL_NAMES [${C.names}]`);
  if (!same([...R.tier2].sort(), [...C.tier2].sort())) fails.push(`tier 2 tools differ: recap.js SIM [${R.tier2}] vs ai-tools.js TIER2 [${C.tier2}]`);
  for (const k of ["rounds", "calls", "sims"]) if (!same(R.caps[k], C.caps[k])) fails.push(`cap ${k} differs: recap.js ${JSON.stringify(R.caps[k])} vs ai-tools.js CAPS ${JSON.stringify(C.caps[k])}`);
  if (!rn.includes(C.refine)) fails.push(`recap.js has no tool ${C.refine} (ai-tools.js REFINE_TOOL)`);
  for (const t of R.list) {
    const props = Object.keys(t.parameters?.properties || {});
    for (const a of C.args[t.name] || []) if (!props.includes(a)) fails.push(`tool ${t.name}: the client reads argument ${a}, which recap.js's schema does not have [${props}]`);
    if (t.name !== C.refine && !C.args[t.name]) fails.push(`tool ${t.name}: no runner for it in ai-tools.js aiToolRun / aiSimPlan`);
  }
  const lk = R.list.find((t) => t.name === "get_lessons")?.parameters?.properties?.category?.enum;
  if (lk && !same(lk, c.lessonCategories.map((x) => x.id))) fails.push(`get_lessons categories differ: recap.js [${lk}] vs ai-tools.js lessonsKind [${c.lessonCategories.map((x) => x.id)}]`);
  return fails;
}

async function check(c) {
  const fails = [], have = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
  if (have !== text(c)) fails.push(`${rel(OUT)} is stale: run node scripts/sync-contract.mjs`);
  const src = fs.readFileSync(RECAP, "utf8"), ids = new Set(c.facts.map((f) => f.id));
  if (!/require\("\.\/contract\.json"\)/.test(src)) fails.push(`${rel(RECAP)} does not require ./contract.json`);
  const cited = [...src.matchAll(/\bF\("([^"]+)"\)/g)].map((m) => m[1]);
  for (const id of cited) if (!ids.has(id)) fails.push(`${rel(RECAP)} cites fact ${id}, which the contract does not have`);
  const all = recapRun(c).join("\n");
  const want = [c.verdicts.map((v) => v.id).join(" | "), c.grades.list.map((g) => g.id).join(" | "), c.grades.star.field, JSON.stringify(c.lessonCategories.map((x) => x.id)), ...cited, `at most ${c.limits.cards} widgets on the page`, `title at most ${c.limits.titleWords} words`, `at most ${c.limits.bodyWords} words in total`, `at most ${c.limits.expandWords} words per widget`, `at most ${c.limits.chatWords} words unless`];
  for (const w of want) if (!all.includes(w) && !all.includes(w.replace(/"/g, "\\\""))) fails.push(`no prompt of ${rel(RECAP)} contains ${w}`);
  fails.push(...(await toolDrift(c)));
  if (fails.length) { fails.forEach((f) => console.error("FAIL " + f)); process.exit(1); }
  console.log(`contract.json is up to date; recap.js loads, its prompts carry the ${c.verdicts.length} verdicts, the ${c.grades.list.length} move classes, ${c.lessonCategories.length} lesson categories and ${new Set(cited).size} cited fact ids; its ${c.tools.list.length} tools match the client's (names, tier 2, caps, arguments read)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const c = await buildContract();
  if (process.argv.includes("--check")) await check(c);
  else { fs.writeFileSync(OUT, text(c)); console.log("wrote", rel(OUT)); }
}
