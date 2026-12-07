// Boundary of the simulation package src/sim (single-version plan, section 1). Exit 1 when a strict rule is broken.
//   node tests/sim-boundary.mjs [--strict-d] [--verbose] [--no-browser] [--entry src/sim/index.js]   PORT=8912 (the (c) smoke page; not 8741/8901)
// (a) strict: no file under src/sim references document, window, localStorage, sessionStorage, navigator, location, requestAnimationFrame, Audio,
//     Image, HTMLElement, getComputedStyle (word boundary, comments and the text of string literals stripped; a member access like `x.location` is not a reference, `self.location` /
//     `globalThis.window` are).
// (b) strict: no file outside src/sim imports a path under src/sim/ other than src/sim/index.js and src/sim/node.js.
// (c) strict: the entry loads in plain Node (no globals stubbed), and in a browser page both as a module script and inside a module Worker
//     (Playwright smoke page served from memory). While the entry does not exist yet and src/sim holds no file, (c) is skipped and passes.
// (d) strict: no import of the package's modules by their OLD paths (the modules that moved into src/sim: this list plus every MOVES row of
//     tests/sim-shims.mjs) from src/, scripts/, tools/, tests/, api/ outside src/sim. The files at those old paths (the shims) are not counted.
//     Exempt: src/bots/registry.js (the page's registry keeps gmFlag and the bot visibility); an old path whose shim keeps page-only code (a MOVES
//     row with keep) when the import takes only kept names, or is a namespace, side-effect or dynamic import. --verbose lists every hit and
//     every exempt import; --strict-d is accepted and changes nothing. (b) and (d) also read a Node test's `await import(U("src/..."))`.
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";
import { MOVES } from "./sim-shims.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SIM = path.join(ROOT, "src/sim");
const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const flag = (k) => process.argv.includes(k);
const ENTRY = arg("--entry") || "src/sim/index.js";
const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
let fails = 0; const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x ? "  (" + x + ")" : ""}`); if (!ok) fails++; };

const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name === "node_modules" || d.name.startsWith(".")) continue;
    const f = path.join(dir, d.name);
    if (d.isDirectory()) walk(f, out); else if (/\.(m|c)?js$/.test(d.name)) out.push(f);
  }
  return out;
};

// comments out, strings and code kept (a regex literal holding a quote or // is the known blind spot)
function stripComments(s) {
  let o = "", i = 0, q = null;
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (q) { o += c; if (c === "\\") { o += n ?? ""; i += 2; continue; } if (c === q) q = null; i++; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; o += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { const e = s.indexOf("*/", i + 2); const body = s.slice(i, e < 0 ? s.length : e + 2); o += body.replace(/[^\n]/g, " "); i = e < 0 ? s.length : e + 2; continue; }
    o += c; i++;
  }
  return o;
}

// (a) reads code, not text: the characters inside string and template literals (outside ${...}) become spaces, newlines kept
function blankStrings(s) {
  let o = "", i = 0; const st = []; // st: "'" / '"' (a string), "`" (template text), or a number (open braces of a ${...})
  while (i < s.length) {
    const c = s[i], top = st[st.length - 1];
    if (top === "'" || top === '"' || top === "`") {
      if (c === "\\") { o += "  "; i += 2; continue; }
      if (c === top) { st.pop(); o += c; i++; continue; }
      if (top === "`" && c === "$" && s[i + 1] === "{") { st.push(0); o += "${"; i += 2; continue; }
      o += c === "\n" ? "\n" : " "; i++; continue;
    }
    if (c === "'" || c === '"' || c === "`") { st.push(c); o += c; i++; continue; }
    if (typeof top === "number" && c === "{") st[st.length - 1]++;
    else if (typeof top === "number" && c === "}") { if (top === 0) st.pop(); else st[st.length - 1]--; }
    o += c; i++;
  }
  return o;
}

// import specifiers of a file: static import/export ... from, side-effect import, dynamic import(), require()
function specifiers(src) {
  const s = stripComments(src), out = [];
  const res = [/\b(?:import|export)\s[^"'`;]*?\bfrom\s*(["'])([^"']+)\1/g, /\bimport\s*(["'])([^"']+)\1/g, /\bimport\s*\(\s*(["'`])([^"'`$]+)\1\s*\)/g, /\brequire\s*\(\s*(["'])([^"']+)\1\s*\)/g];
  for (const re of res) for (const m of s.matchAll(re)) out.push({ spec: m[2], line: s.slice(0, m.index).split("\n").length, text: m[0] });
  // a Node test's root-relative helper, `const U = (p) => pathToFileURL(path.join(ROOT, p)).href` + `await import(U("src/..."))`: read as "/src/..."
  if (/\bconst U = \(p\) => pathToFileURL\(path\.join\(ROOT, p\)\)/.test(s))
    for (const m of s.matchAll(/\bimport\s*\(\s*U\(\s*(["'])([^"']+)\1\s*\)\s*\)/g)) out.push({ spec: "/" + m[2], line: s.slice(0, m.index).split("\n").length, text: m[0] });
  return out;
}
const resolve = (file, spec) => {
  const p = spec.split("?")[0].split("#")[0];
  if (p.startsWith("./") || p.startsWith("../")) return path.resolve(path.dirname(file), p);
  if (p.startsWith("/")) return path.join(ROOT, p); // a page's absolute URL (Playwright tests, browser modules)
  return null; // a package or node: builtin
};

const simFiles = walk(SIM);
console.log(`src/sim: ${fs.existsSync(SIM) ? simFiles.length + " script file(s)" : "does not exist yet"}`);

// (a)
const DOM = ["document", "window", "localStorage", "sessionStorage", "navigator", "location", "requestAnimationFrame", "Audio", "Image", "HTMLElement", "getComputedStyle"];
const domRe = new RegExp(`(^|[^\\w$.]|\\b(?:self|globalThis)\\.)(${DOM.join("|")})(?![\\w$])`, "g");
const aHits = [];
for (const f of simFiles) blankStrings(stripComments(fs.readFileSync(f, "utf8"))).split("\n").forEach((l, i) => { for (const m of l.matchAll(domRe)) aHits.push(`${rel(f)}:${i + 1} ${m[2]}`); });
check(!aHits.length, `(a) no DOM globals under src/sim (${simFiles.length} files)`, aHits.slice(0, 20).join(", "));

// (b) and (d) share one scan of every script outside src/sim
const SCAN = ["src", "scripts", "tools", "tests", "api"].map((d) => path.join(ROOT, d));
const outside = SCAN.flatMap((d) => walk(d)).filter((f) => !f.startsWith(SIM + path.sep));
const PUBLIC = new Set(["src/sim/index.js", "src/sim/node.js"]);
// the modules that move into the package (old paths): section 1, S1, S2 (rules, bots, odds, state, engine API, mc, review engine)
const MOVED = new Set([
  "src/core/constants.js", "src/master/sim.js", "src/review/engine.js", "src/api/engine.js", "src/api/actions.js", "src/api/headless.js", "src/stats.js",
  "src/maps.js", "src/six.js", "src/daily.js", "src/seafarers/rules.js", "src/seafarers/scenario.js", "src/seafarers/randsea.js", "src/seafarers/index.js",
  "src/bots/registry.js", "src/bots/probe.js", "src/bots/host.js", "src/bots/search.js", "src/bots/index.js", "src/ai-rules.js", "src/ai-tree.js",
  "src/master/search.js", "src/master/parallel.js", "src/review/aims.js", "src/seafarers/ai.js", "src/daily-bot.js",
  "src/master/leaf-gbm.js", "src/master/leaf-gbm-model.js", "src/master/leaf-gbm-sea-model.js", "src/master/leaf-fit.js",
  "src/mc/futures.js", "src/mc/determinize.js", "src/mc/simulate.js", "src/mc/collectors.js", "src/mc/runners.js", "src/mc/tasks.js", "src/mc/index.js",
  "src/review/evaluate.js",
  ...MOVES.map((r) => r.old),
]);
const D_EXEMPT = new Set(["src/bots/registry.js"]);
const KEEP = new Map(MOVES.filter((r) => r.keep).map((r) => [r.old, new Set(r.keep)]));
// the names a static `import { a, b as c } from` / `export { a } from` takes, or null for a namespace, default, side-effect or dynamic import
const namedOf = (text) => { const m = /^(?:import|export)\s*\{([^}]*)\}\s*from/.exec(text); return m ? m[1].split(",").map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean) : null; };
const keptOnly = (rt, text) => { const k = KEEP.get(rt); if (!k) return false; const n = namedOf(text); return n ? n.every((x) => k.has(x)) : !/^(?:import|export)\s*\{/.test(text) && !/^import\s+[\w$]+\s*(?:,|from)/.test(text); };
const me = rel(fileURLToPath(import.meta.url));
const bHits = [], dHits = [], dExempt = [];
for (const f of outside) {
  const rf = rel(f); if (rf === me) continue;
  const specs = specifiers(fs.readFileSync(f, "utf8"));
  for (const { spec, line, text } of specs) {
    const t = resolve(f, spec); if (!t) continue;
    const rt = rel(t);
    if (rt.startsWith("src/sim/") && !PUBLIC.has(rt)) bHits.push(`${rf}:${line} ${spec}`);
    if (MOVED.has(rt) && !MOVED.has(rf)) (D_EXEMPT.has(rt) || keptOnly(rt, text) ? dExempt : dHits).push({ dir: rf.split("/")[0], at: `${rf}:${line} -> ${rt}` });
  }
}
check(!bHits.length, `(b) no file outside src/sim imports a package internal (${outside.length} files scanned)`, bHits.slice(0, 20).join(", "));

// (c)
const entryFile = path.join(ROOT, ENTRY);
if (!fs.existsSync(entryFile) && !simFiles.length && ENTRY === "src/sim/index.js") {
  console.log("PASS (c) skipped: src/sim/index.js does not exist yet");
} else if (!fs.existsSync(entryFile)) {
  check(false, `(c) ${ENTRY} exists`, "src/sim holds files but no entry");
} else {
  const n = spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(pathToFileURL(entryFile).href)}); console.log(Object.keys(m).length);`], { cwd: ROOT, encoding: "utf8", env: { PATH: process.env.PATH } });
  const nodeCount = n.status === 0 ? +n.stdout.trim().split("\n").pop() : -1;
  check(n.status === 0, `(c) ${ENTRY} loads in plain Node (${nodeCount} exports)`, n.status === 0 ? "" : (n.stderr || "").trim().split("\n").slice(0, 4).join(" / "));
  if (flag("--no-browser")) console.log("     (c) browser smoke skipped (--no-browser)");
  else await browserSmoke(nodeCount);
}

async function browserSmoke(nodeCount) {
  const req = createRequire(import.meta.url);
  let chromium = null;
  for (const f of [() => req("playwright"), () => req("/opt/node22/lib/node_modules/playwright"), () => req("/opt/node-tools/node_modules/playwright")]) { try { chromium = f().chromium; break; } catch (_) {} }
  if (!chromium) return check(false, "(c) browser smoke", "playwright not found (NODE_PATH=/opt/node22/lib/node_modules)");
  const url = "/" + ENTRY.split(path.sep).join("/");
  const MEM = {
    "/__sim-smoke.html": ["text/html", `<!doctype html><meta charset="utf-8"><script type="module">
      const out = { page: -1, worker: -1, err: null };
      try { out.page = Object.keys(await import(${JSON.stringify(url)})).length; } catch (e) { out.err = "page: " + e.message; }
      try { out.worker = await new Promise((ok, bad) => { const w = new Worker("/__sim-smoke-worker.js", { type: "module" }); w.onmessage = (e) => (e.data.err ? bad(new Error(e.data.err)) : ok(e.data.n)); w.onerror = (e) => bad(new Error(e.message || "worker error")); setTimeout(() => bad(new Error("worker timeout")), 20000); }); } catch (e) { out.err = (out.err ? out.err + "; " : "") + "worker: " + e.message; }
      window.__smoke = out;</script>`],
    "/__sim-smoke-worker.js": ["text/javascript", `import(${JSON.stringify(url)}).then((m) => postMessage({ n: Object.keys(m).length }), (e) => postMessage({ err: e.message }));`],
  };
  const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".gz": "application/gzip", ".wasm": "application/wasm" };
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split("?")[0]);
    if (MEM[u]) { r.writeHead(200, { "Content-Type": MEM[u][0], "Cache-Control": "no-store" }); return r.end(MEM[u][1]); }
    const f = path.join(ROOT, u); if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": mime[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); r.end(d); });
  });
  const port = +(process.env.PORT || 8912);
  await new Promise((ok, bad) => { srv.once("error", bad); srv.listen(port, ok); });
  const b = await chromium.launch();
  try {
    const pg = await (await b.newContext({ serviceWorkers: "block" })).newPage(); const errors = [];
    pg.on("pageerror", (e) => errors.push(e.message));
    await pg.goto(`http://localhost:${port}/__sim-smoke.html`);
    await pg.waitForFunction(() => window.__smoke, null, { timeout: 30000 });
    const s = await pg.evaluate(() => window.__smoke);
    check(!s.err && !errors.length && s.page === nodeCount && s.worker === nodeCount, `(c) ${ENTRY} loads in a page and in a module Worker (${s.page} / ${s.worker} exports)`, s.err || errors[0] || "");
  } finally { await b.close(); await new Promise((ok) => srv.close(ok)); }
}

// (d)
const byDir = {}; dHits.forEach((h) => { byDir[h.dir] = (byDir[h.dir] || 0) + 1; });
const dMsg = `(d) imports of moved modules by their old paths: ${dHits.length} (${Object.entries(byDir).map(([k, v]) => k + " " + v).join(", ") || "none"}) from ${new Set(dHits.map((h) => h.at.split(":")[0])).size} files`;
check(!dHits.length, dMsg, dHits.slice(0, 20).map((h) => h.at).join(", "));
if (flag("--verbose")) { dHits.forEach((h) => console.log("     " + h.at)); console.log(`     exempt (registry, or only kept page-only names): ${dExempt.length}`); dExempt.forEach((h) => console.log("     " + h.at)); }

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS"); process.exit(fails ? 1 : 0);
