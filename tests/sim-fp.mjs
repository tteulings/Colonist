// Fixed-seed fingerprint of the simulation paths (single-version plan, S0): the same seeds must give the same games, ledger values and
// search results before and after the sim package refactor (S*). The expected values live in tests/sim-fp.json (captured on v2.0.39).
//   node tests/sim-fp.mjs                 run every part, compare with tests/sim-fp.json (exit 1 on any difference)
//   node tests/sim-fp.mjs --print         run and print the values only (no compare); tests/sim-fp.json is edited BY HAND, never written by this script
//   options: --only worker,engine,page    PORT=8911 (the page part's static server; not 8741/8901)
// Parts (each in its own Node process, so no state leaks between them):
//   worker  src/master/worker.js in-process: lab games seeds 11/12/13 (bots, seed 13 with a Master n 40 depth 6), ledger positions 0/40/120 of calib s1
//           ("luck" pos task, F 25), one evaluate of calib s1 (first build after record 30). Same messages as the plan's fp.mjs; the game stats'
//           "ms" timings are left out of the hash (wall-clock, the only non-deterministic field of the reply).
//   engine  a bot-vs-bot game through src/api/engine.js newGame (seed 7, 4 Expert bots, host loop runSync): winner, turns, vp, hash of the
//           omniscient view at the end and of the action log.
//   page    Playwright: the AI Lab sim (index.html?lab=sim), lab197's quickest run (heuristic loop, no host, recorder off), 2 strategy sets x seeds 11/12:
//           winner, turns, vp per game.
//   variants  (S2b) seeded bot games on every board kind and seat count through the golden harness (tests/golden/lib.mjs: one counted Math.random
//           stream, Rush on its virtual clock): Seafarers scenario (4 seats; 3 seats Rush, where a 7 must move the robber or the pirate), Random
//           Seafarers (lab loop and bot host), Lake, Isthmus, Random shape, classic 3 / 5 / 6 seats. Each: winner|turns|vp|moves hash|state hash|random calls
//           (the Rush game adds the count of 7s and of robber / pirate placements).
//   boards  (S2b) the board a game's reset deals, per board kind x seeds 101/202/303 (Math.random = mulberry32(seed), as newGame / the Lab do): tiles,
//           numbers, harbours, robber, pirate, the shape seed, the topology, and the dev deck that is shuffled right after the board (so the board's
//           number of random draws is pinned too). makeBoard (src/sim/rules/boards.js) with the same seed must deal the same board (topology, pixels,
//           shape) and leave its stream where the game's was (the same dev deck next): "makeBoard" = "same as the game's reset".
// The ledger entries (pos*) are the only ones the W packages may change, explicitly, in their own commit.
import fs from "node:fs"; import zlib from "node:zlib"; import crypto from "node:crypto"; import path from "node:path"; import http from "node:http";
import { spawnSync } from "node:child_process"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const H = (x) => crypto.createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 12);
const noMs = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (k === "ms" ? undefined : v)));
const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const PARTS = ["worker", "engine", "page", "variants", "boards"];

async function worker() {
  globalThis.self = globalThis; const msgs = []; self.postMessage = (m) => msgs.push(m);
  await import(U("src/master/worker.js"));
  const { presetStrategies } = await import(U("src/sim/index.js"));
  const { unpackRecs } = await import(U("src/review/pack.js"));
  const P = presetStrategies();
  const send = (m) => { msgs.length = 0; self.onmessage({ data: m }); return msgs.filter((x) => x.type !== "progress"); };
  const out = {};
  for (const [seed, keys] of [[11, ["expert", "intermediate", "simple", "beginner"]], [12, ["trader", "shark", "builder", "expert"]], [13, ["master", "expert", "intermediate", "simple"]]]) {
    const strategies = keys.map((k) => ({ ...P[k], policy: k === "master" ? "master" : P[k].policy }));
    const r = send({ type: "game", id: seed, seed, strategies, opts: { n: 40, timeMs: 0, depth: 6 } })[0];
    out[`game${seed}`] = r ? `${r.winner}|${r.turns}|${JSON.stringify(r.vp)}|${H(r.script || null)}|${H(noMs(r.stats || null))}` : "none";
  }
  const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "tests/evals/calib199/s1-beginner+simple+intermediate-learner-p10.json.gz"))));
  const recs = unpackRecs(E.rv.recs), base = E.rv.base;
  for (const i of [0, 40, 120]) {
    const r = recs[i];
    const x = send({ type: "luck", id: 1, base, ev: { kind: "pos", s: 0, i, rec: { st: r.st, trk: r.trk, ts: r.ts, pid: r.pid }, F: 25 } })[0];
    out[`pos${i}`] = H([x.result.v, x.result.w]);
  }
  const ev = recs.findIndex((r, i) => i > 30 && r.k === "build");
  const y = send({ type: "evaluate", id: 2, base, rec: recs[ev], opts: { budget: { nPer: 10, depth: 6 } } })[0];
  out.evaluate = H(y.result.cands.map((c) => [c.label, c.m]));
  return out;
}

async function engine() {
  const { bootCore } = await import(U("src/sim/node.js"));
  const { newGame, createBot, runSync, newHost } = await import(U("src/sim/index.js"));
  const g = bootCore();
  const e = newGame(g, { seats: 4, seed: 7 });
  const bots = [0, 1, 2, 3].map(() => createBot("expert"));
  const r = runSync(e, bots, { host: newHost({ seed: 7 }) });
  const vp = e.g.players.map((p) => p.victoryPoints);
  return { engine7: `${r.winner}|${r.turns}|${JSON.stringify(vp)}|${H(e.view("omniscient"))}|${H(e.log())}|${r.errors.length}` };
}

async function page() {
  const req = createRequire(import.meta.url);
  const pw = [() => req("playwright"), () => req("/opt/node22/lib/node_modules/playwright"), () => req("/opt/node-tools/node_modules/playwright")];
  let chromium = null; for (const f of pw) { try { chromium = f().chromium; break; } catch (_) {} }
  if (!chromium) throw new Error("playwright not found (NODE_PATH=/opt/node22/lib/node_modules)");
  const port = +(process.env.PORT || 8911);
  const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".gz": "application/gzip", ".webmanifest": "application/manifest+json" };
  const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; const f = path.join(ROOT, u); if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
    fs.readFile(f, (err, d) => { if (err) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": mime[path.extname(u)] || "application/octet-stream", "Cache-Control": "no-store" }); r.end(d); }); });
  await new Promise((ok, bad) => { srv.once("error", bad); srv.listen(port, ok); });
  const b = await chromium.launch();
  try {
    const pg = await (await b.newContext({ serviceWorkers: "block" })).newPage(); const errors = [];
    pg.on("pageerror", (x) => errors.push(x.message));
    await pg.goto(`http://localhost:${port}/index.html?lab=sim`);
    await pg.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    const res = await pg.evaluate(() => {
      const g = window.__colonistGame, P = g.constructor.labHelpers.AI_PRESETS, o = {};
      for (const [si, strategies] of [[P.expert, P.intermediate, P.beginner, P.shark], [P.trader, P.builder, P.expert, P.intermediate]].entries()) for (const seed of [11, 12]) {
        g._labSimStart(strategies, { players: 4, seed }); let r = { done: false }; while (!r.done) r = g._labSimStep(40);
        o[`lab${si}s${seed}`] = `${r.winner}|${r.turns}|${JSON.stringify(g.players.map((p) => p.victoryPoints))}`;
      }
      return o;
    });
    if (errors.length) res.pageErrors = errors.join(" | ");
    return res;
  } finally { await b.close(); await new Promise((ok) => srv.close(ok)); }
}

// S2b: every board kind and seat count, played by the golden harness (one seeded, counted Math.random; Rush on virtual timers)
const VARIANT_GAMES = [
  ["seaClassic", { seed: 61, seats: ["expert", "intermediate", "simple", "beginner"], sea: true }],
  ["seaRush", { seed: 62, seats: ["expert", "intermediate", "expert"], sea: true, mode: "rush" }],
  ["randsea", { seed: 63, seats: ["expert", "intermediate", "expert", "simple"], board: "randsea" }],
  ["randseaHost", { seed: 64, seats: ["expert", "expert", "intermediate"], board: "randsea", host: true }],
  ["lake", { seed: 65, seats: ["expert", "intermediate", "simple", "beginner"], board: "lake" }],
  ["isthmus", { seed: 66, seats: ["expert", "intermediate", "expert"], board: "isthmus", map: "balanced" }],
  ["shape", { seed: 67, seats: ["expert", "intermediate", "simple", "expert"], board: "shape" }],
  ["classic3", { seed: 68, seats: ["expert", "intermediate", "simple"] }],
  ["classic5", { seed: 69, seats: ["expert", "intermediate", "simple", "beginner", "expert"] }],
  ["classic6", { seed: 70, seats: ["expert", "intermediate", "simple", "beginner", "trader", "shark"], map: "balanced" }],
];
async function variants() {
  const L = await import(U("tests/golden/lib.mjs"));
  const out = {};
  for (const [id, spec] of VARIANT_GAMES) {
    L.hostMode.on = !!spec.host;
    const r = L.playGame({ id, ...spec });
    let tail = "";
    if (spec.mode === "rush") { // the 7s of a Rush game and where the thief went (robber on land, pirate on the sea)
      const sevens = r.log.filter((t) => typeof t === "string" && /\brolled 7\b/.test(t)).length;
      const moves = r.log.map((t) => /^\d+ robber (\d+)$/.exec(t)).filter(Boolean).map((m) => L.g.geometry.hexes[+m[1]].resource === "sea" ? "P" : "R");
      tail = `|7x${sevens}|R${moves.filter((x) => x === "R").length}P${moves.filter((x) => x === "P").length}`;
    }
    out[`v_${id}`] = `${r.winner}|${r.turns}|${JSON.stringify(r.vp)}|${r.movesHash}|${r.stateHash}|${r.randomCalls}${tail}`;
  }
  L.hostMode.on = false;
  return out;
}

// S2b: the board a reset deals, per kind x seed (the same reset newGame and the Lab run after Math.random = mulberry32(seed))
const BOARD_KINDS = [
  ["classic", { board: "island", seats: 4 }], ["classicBalanced", { board: "island", seats: 4, map: "balanced" }], ["six", { board: "island", seats: 6 }],
  ["lake", { board: "lake", seats: 4 }], ["isthmus", { board: "isthmus", seats: 3 }], ["shape", { board: "shape", seats: 4 }],
  ["seafarers", { board: "seafarers", seats: 4 }], ["randsea", { board: "randsea", seats: 4 }],
];
const BOARD_SEEDS = [101, 202, 303];
const boardPrint = (b) => H([b.hexes.map((h) => [h.q, h.r, h.resource, h.number ?? null, h.kind ?? null, h.key ?? null, h.island ?? null, !!h.lake, !!h.neck, h.nodes, h.edges]),
  b.ports.map((p) => [p.edgeId, p.type, p.nodes]), b.robber, b.pirate ?? null, b.mapSeed ?? null, b.nodes.length, b.edges.length, b.deck ?? null]);
async function boards() {
  const L = await import(U("tests/golden/lib.mjs"));
  const { g, H: LH } = L;
  const { makeBoard, createBigDevDeck, deckList, DEV_DECK } = await import(U("src/sim/index.js"));
  const shuffleWith = (list, rand) => { const a = [...list]; for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }; // game.js shuffle
  const out = {}, diff = [];
  for (const [kind, o] of BOARD_KINDS) for (const seed of BOARD_SEEDS) {
    Math.random = L.mulberry32(seed >>> 0);
    g.settings = LH.normalizeSettings({ ...LH.DEFAULT_SETTINGS, mode: "classic", map: o.map || "random", dice: "random", board: o.board, numBots: o.seats - 1, botStyleMode: "all", allPreset: "intermediate", allStrategy: { ...LH.AI_PRESETS.intermediate } });
    g.onboardingHold = true; g.resetGame(); g.onboardingHold = false;
    const G = g.geometry;
    out[`b_${kind}_${seed}`] = boardPrint({ hexes: G.hexes, ports: g.ports, robber: g.robberHexId, pirate: g.sea?.pirateHexId, mapSeed: g.mapSeed, nodes: G.nodes, edges: G.edges, deck: g.devDeck });
    // the package's makeBoard, same seed: the same board to the pixel, and its stream's next draws shuffle the same dev deck as the game's did
    const b = makeBoard({ kind: o.board, seed, players: o.seats, map: o.map || "random", width: g.boardWidth, height: g.boardHeight });
    const deck = b.big ? createBigDevDeck(b.rng) : shuffleWith(deckList(DEV_DECK), b.rng);
    const px = (G) => H([G.hexSize, G.centerX, G.centerY, G.hexes.map((h) => [h.center, h.corners]), G.nodes.map((n) => [n.x, n.y, n.adjacentHexes, n.edgeIds, n.neighbors, n.ports]), G.edges.map((e) => [e.nodes, e.hexIds])]);
    const same = boardPrint({ hexes: b.hexes, ports: b.ports, robber: b.robber, pirate: b.pirate ?? undefined, mapSeed: b.mapSeed, nodes: b.geometry.nodes, edges: b.geometry.edges, deck }) === out[`b_${kind}_${seed}`]
      && px(b.geometry) === px(G) && JSON.stringify(b.shape ?? null) === JSON.stringify(g.mapShape ?? null);
    if (!same) diff.push(`${kind}/${seed}`);
  }
  out.makeBoard = diff.length ? "differs: " + diff.join(" ") : "same as the game's reset";
  const refused = [["seafarers", 5], ["lake", 6], ["island", 7], ["island", 1], ["nowhere", 4], ["fog", 5]] /* w81: "fog" is a board now (3-4 players); "nowhere" is the unknown kind */.filter(([kind, players]) => { try { makeBoard({ kind, seed: 1, players }); return false; } catch (_) { return true; } });
  out.makeBoardRefuses = refused.map((x) => x.join(":")).join(" ");
  return out;
}

const part = arg("--part");
if (part) {
  const out = await ({ worker, engine, page, variants, boards }[part])();
  process.stdout.write(JSON.stringify(out) + "\n", () => process.exit(0)); // (a game can leave a timer behind: exit once the line is out)
} else {
  const only = arg("--only") ? arg("--only").split(",") : PARTS, print = process.argv.includes("--print");
  const got = {}, time = {};
  for (const p of only) {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--part", p], { encoding: "utf8", maxBuffer: 1 << 26, env: process.env });
    time[p] = Date.now() - t0;
    const line = (r.stdout || "").trim().split("\n").pop();
    try { Object.assign(got, JSON.parse(line)); } catch (_) { console.log(`FAIL part ${p}: exit ${r.status}\n${(r.stderr || "").slice(-2000)}`); process.exit(1); }
  }
  console.log(JSON.stringify(got, null, 1));
  console.error("ms per part " + JSON.stringify(time));
  if (print) process.exit(0);
  const want = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/sim-fp.json"), "utf8"));
  let fails = 0;
  for (const p of only) for (const k of Object.keys(want[p] || {})) { const ok = got[k] === want[p][k]; if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${p}.${k}${ok ? "" : `  got ${got[k]} want ${want[p][k]}`}`); }
  for (const k of Object.keys(got)) if (!only.some((p) => k in (want[p] || {}))) { fails++; console.log(`FAIL ${k}: not in tests/sim-fp.json (${got[k]})`); }
  console.log(fails ? `\n${fails} FAILED` : "\nALL MATCH"); process.exit(fails ? 1 : 0);
}
