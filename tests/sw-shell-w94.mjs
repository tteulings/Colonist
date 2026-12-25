// w94 every module the game loads at start is in the service worker's SHELL list (else it may not start offline): node tests/sw-shell-w94.mjs
// Follows the static imports (import ... from "./x.js", import "./x.js") from the module scripts in index.html; import() comes later and is not counted.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const shell = new Set([...sw.slice(sw.indexOf("const SHELL"), sw.indexOf("];", sw.indexOf("const SHELL"))).matchAll(/"(\.\/[^"]*)"/g)].map((m) => path.normalize(path.join(ROOT, m[1]))));
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), start = [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"?]+)/g)].map((m) => path.join(ROOT, m[1]));
const seen = new Set(), todo = [...start], miss = [];
while (todo.length) { const f = path.normalize(todo.pop()); if (seen.has(f)) continue; seen.add(f); if (!shell.has(f)) miss.push(path.relative(ROOT, f));
  let src; try { src = fs.readFileSync(f, "utf8"); } catch (_) { miss.push(path.relative(ROOT, f) + " (no file)"); continue; }
  src = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  for (const m of src.matchAll(/(?:^|[;\s])(?:import|export)\s+(?:[^"'();]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gm)) todo.push(path.join(path.dirname(f), m[1])); }
console.log(`${seen.size} modules at start, ${miss.length} not in SHELL`); miss.forEach((m) => console.log("FAIL not in SHELL: " + m));
process.exit(miss.length ? 1 : 0);
