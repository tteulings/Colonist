// Builds the one-file page: node exp/board3d/build.mjs <dir with node_modules/three and esbuild> <out.html>
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), [dep, out] = process.argv.slice(2).map((p) => resolve(p));
const esbuild = createRequire(join(dep, "x.js"))("esbuild");
const r = await esbuild.build({ entryPoints: [join(here, "main.js")], bundle: true, minify: true, format: "iife", target: "es2020", write: false, legalComments: "none", nodePaths: [join(dep, "node_modules")], metafile: true });
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const font = readFileSync(join(here, "../../assets/fonts/Outfit.woff2")).toString("base64");
const lic = readFileSync(join(dep, "node_modules/three/LICENSE"), "utf8").trim();
const html = readFileSync(join(here, "page.html"), "utf8").replace("/*FONT*/", () => `@font-face{font-family:Outfit;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}`).replace("<!--LICENSE-->", () => `<!--\nthree.js (bundled below)\n${lic}\n-->`).replace("/*JS*/", () => js);
writeFileSync(out, html);
const big = Object.entries(Object.values(r.metafile.outputs)[0].inputs).map(([k, v]) => [v.bytesInOutput, k.replace(/.*node_modules\//, "")]).sort((a, b) => b[0] - a[0]).slice(0, 5);
console.log("js", js.length, "html", html.length, big);
