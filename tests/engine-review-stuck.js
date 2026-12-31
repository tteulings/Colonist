// A choice the new engine fails on in its review (src/review-engine.js): it is not judged and the review is not done; Go on, also after a reload, asks only that one again.
//   node tests/engine-review-stuck.js [PORT=8963] [DIR for pictures]     env LG=nl.  The server gives the real worker, cut to 4 choices; the first time its 2nd choice throws.
const http = require("http"), fs = require("fs"), path = require("path"), { open, games, importGames, sleep } = require("./lessons194-lib.js");
const PORT = +(process.argv[2] || 8963), DIR = process.argv[3], LG = process.env.LG || "nl", ROOT = path.join(__dirname, "..");
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
let bad = 0; const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x === "" ? "" : `  (${typeof x === "string" ? x : JSON.stringify(x)})`}`); if (!ok) bad++; };
const cut = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`the worker changed, adapt this test: ${a}`); return s.replace(a, b); };
(async () => {
  let stuck = true; const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]), f = path.join(ROOT, u === "/" ? "index.html" : u); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" });
    if (/review-worker\.js$/.test(u)) { d = cut(String(d), "else todo.push(i);", "else if (todo.length < 4) todo.push(i);"); if (stuck) d = cut(d, "...one(m.base", '...(i === todo[1] ? () => { throw new Error("stuck, by the test"); } : one)(m.base'); } r.end(e ? "" : d); }); }).listen(PORT);
  const { b, page, errors } = await open(PORT, { w: 390, h: 844, lang: LG }), S = (f, ...a) => page.evaluate(f, ...a), g0 = games().find((x) => x.meta.id === "mwbvik30avfn"), id = g0.meta.id; await importGames(page, [g0], { rows: true });
  const openIt = async () => { await page.waitForFunction((i) => window.__colonistGame.hist.metas.some((m) => m.id === i), id, { timeout: 30000 }); await S((i) => window.__colonistGame.histView(i, "review", 0), id); await page.waitForSelector("[data-engp]", { timeout: 30000 }); await sleep(800); };
  const st = () => S(() => { const g = window.__colonistGame, s = g._rv.engv[g._rvPid], r = Object.values(s.rows); return { done: s.done, n: r.length, all: s.todo?.length, failed: r.filter((x) => x.failed).map((x) => x.i), judged: r.filter((x) => !x.failed && x.label).length, txt: document.querySelector("[data-engp] .ep-st p")?.textContent || "", btn: document.querySelector("[data-engp] [data-re]")?.textContent || "" }; });
  const ended = () => page.waitForFunction(() => { const g = window.__colonistGame; return !g._engRevW && Object.keys(g._rv.engv[g._rvPid].rows).length > 0; }, null, { timeout: 120000 }), NL = LG === "nl";
  await openIt(); await page.click('[data-re="start"]'); await ended(); const a = await st();
  check(!a.done && a.n === 4 && a.failed.length === 1 && a.judged === 3, "one choice fails: it is not judged and the review is not done", a);
  check(a.txt === (NL ? "Gestopt bij 3 van 4." : "Stopped at 3 of 4.") && a.btn === (NL ? "Verder" : "Continue"), "the panel says so, with a button to go on", `${a.txt} | ${a.btn}`); if (DIR) await page.screenshot({ path: path.join(DIR, `stuck-${LG}.png`) });
  await sleep(2500); const k = await S(async (i) => Object.values((await window.__colonistGame.hist.get(i))?.rv?.engv || {})[0], id); check(k && !k.done && Object.values(k.rows).filter((r) => r.failed).length === 1, "kept with the game as not done", { done: k?.done });
  stuck = false; await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await openIt(); const z = await st(); check(!z.done && z.btn === a.btn, "after a reload it can still go on", `${z.txt} | ${z.btn}`);
  await S(() => { const g = window.__colonistGame, r = g._rv.engv[g._rvPid].rows; Object.values(r).forEach((x) => { x.was = 1; }); }); await page.click('[data-re="start"]'); await ended(); await sleep(200);
  const e = await st(), fresh = await S(() => { const g = window.__colonistGame; return Object.values(g._rv.engv[g._rvPid].rows).filter((x) => !x.was).map((x) => x.i); });
  check(e.done && !e.failed.length && e.judged === 4 && fresh.length === 1 && fresh[0] === a.failed[0], "Go on asks only that choice again, and then it is done", { ...e, fresh });
  check(!errors.length, "no page errors", errors.join(" | ").slice(0, 300)); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
