// Makes src/vendor/three-board3d.js: the part of three.js the 3D board uses, in one minified module with its licence.
// node exp/board3d/vendor.mjs <dir with node_modules/three and esbuild>
import { createRequire } from "node:module"; import { readFileSync, writeFileSync, readdirSync } from "node:fs"; import { dirname, join, resolve } from "node:path"; import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "../.."), dep = resolve(process.argv[2]), esbuild = createRequire(join(dep, "x.js"))("esbuild"), src = join(root, "src/board3d"), names = new Set();
readdirSync(src).forEach((f) => { for (const m of readFileSync(join(src, f), "utf8").matchAll(/import \{([^}]*)\} from "\.\.\/vendor\/three-board3d\.js"/g)) m[1].split(",").forEach((n) => n.trim() && names.add(n.trim())); });
const pkg = JSON.parse(readFileSync(join(dep, "node_modules/three/package.json"), "utf8")), lic = readFileSync(join(dep, "node_modules/three/LICENSE"), "utf8").trim();
const r = await esbuild.build({ stdin: { contents: `export { ${[...names].sort().join(", ")} } from "three";`, resolveDir: dep }, bundle: true, minify: true, format: "esm", target: "es2020", write: false, legalComments: "none" });
// three.js draws its ids from Math.random, which the game swaps for its own seeded stream: here it gets a stream of its own
const js = r.outputFiles[0].text.replace(/Math\.random/g, "b3dRandom");
writeFileSync(join(root, "src/vendor/three-board3d.js"), `/*! three.js ${pkg.version} (part of it, with its own random numbers; made by exp/board3d/vendor.mjs)\n${lic}\n*/\nlet b3dSeed=81;const b3dRandom=()=>(b3dSeed=(Math.imul(b3dSeed,1664525)+1013904223)>>>0)/4294967296;\n${js}`); console.log(names.size, "names", r.outputFiles[0].text.length, "bytes");
