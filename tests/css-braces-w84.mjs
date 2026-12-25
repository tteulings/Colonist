// node tests/css-braces-w84.mjs     Every stylesheet's braces are in balance: one stray "}" makes the browser drop the next rule without a word
// (the bank panel lost its style that way in v1.01, the win chance chart in v1.87).
import fs from "node:fs";
const root = new URL("../", import.meta.url).pathname, skip = new Set(["node_modules", ".git", "tests"]), files = [];
const walk = (d) => { for (const e of fs.readdirSync(root + d, { withFileTypes: true })) { if (e.isDirectory()) { if (!skip.has(e.name)) walk(d + e.name + "/"); } else if (/\.(css|html)$/.test(e.name)) files.push(d + e.name); } };
walk("");
/** Comments and strings become spaces (the lines stay), then the braces are counted: the lines of a "}" too many, and of a "{" that never closes. */
export function braces(css) {
  const s = css.replace(/\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'/g, (m) => m.replace(/[^\n]/g, " ")), open = [], bad = []; let line = 1;
  for (const c of s) { if (c === "\n") line++; else if (c === "{") open.push(line); else if (c === "}" && open.pop() === undefined) bad.push(`"}" too many on line ${line}`); }
  return [...bad, ...open.map((l) => `"{" on line ${l} never closes`)];
}
let n = 0, wrong = 0; const ok = (v, t) => { n++; if (!v) { wrong++; console.log("FAIL", t); } };
ok(!braces('a { b: "}" } /* } */ @media x { c { d: url(\'{\') } }').length, "braces in strings and comments do not count"); ok(braces("a {}\n}\nb {}")[0]?.endsWith("line 2") && braces("a {}\n@media x {\nb {}")[0]?.includes("line 2"), "a stray and an open brace are found");
for (const f of files) {
  const src = fs.readFileSync(root + f, "utf8");
  if (f.endsWith(".css")) { const b = braces(src); ok(!b.length, `${f}: ${b.join(", ")}`); }
  else for (const m of src.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) { const b = braces(m[1]); ok(!b.length, `${f} (style from line ${src.slice(0, m.index).split("\n").length}): ${b.join(", ")}`); }
}
ok(files.filter((f) => f.endsWith(".css")).length > 5, "the stylesheets were found");
console.log(wrong ? `${wrong} of ${n} failed` : `css-braces-w84 ok (${n} checks)`); process.exit(wrong ? 1 : 0);
