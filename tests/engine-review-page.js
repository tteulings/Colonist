// The review by the new engine in the real page (src/review-engine.js): the card on the Game tab, nothing loaded before Start, progress, Stop, Continue, the rows
// next to the old review, no failed choice, taps of 44 px, no sideways scroll.   node tests/engine-review-page.js [PORT=8961] [DIR for pictures]     env LG=nl W=390
const http = require("http"), fs = require("fs"), path = require("path"), { open, games, importGames, sleep } = require("./lessons194-lib.js");
const PORT = +(process.argv[2] || 8961), DIR = process.argv[3], LG = process.env.LG || "nl", WI = +(process.env.W || 390), ROOT = path.join(__dirname, "..");
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
let bad = 0; const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x === "" ? "" : `  (${x})`}`); if (!ok) bad++; };
(async () => {
  const asked = [], srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]); if (/review-worker|engine-model/.test(u)) asked.push(u); const f = path.join(ROOT, u === "/" ? "index.html" : u); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(e ? "" : d); }); }).listen(PORT);
  const { b, page, errors } = await open(PORT, { w: WI, h: 844, lang: LG }), shot = async (n) => { if (DIR) await page.screenshot({ path: path.join(DIR, `${n}-${LG}-${WI}.png`) }); };
  const g = games().find((x) => x.meta.id === "mwbvik30avfn"); await importGames(page, [g], { rows: true });
  await page.evaluate((id) => window.__colonistGame.histView(id, "review", 0), g.meta.id); await page.waitForSelector("[data-gmeng]", { timeout: 30000 }); await sleep(500);
  await page.locator("[data-gmeng]").scrollIntoViewIfNeeded(); await sleep(200); await shot("card"); await page.click("[data-gmeng]"); await page.waitForSelector(".gm-engrev"); await sleep(300); await shot("before");
  check(!asked.length, "nothing of the engine is loaded before Start", asked.join(","));
  const st = () => page.evaluate(() => { const s = window.__colonistGame._engRevS; return { state: s.state, n: Object.keys(s.rows).length, all: s.todo?.length }; });
  const t0 = Date.now(); await page.click('[data-re="start"]'); await page.waitForFunction(() => Object.keys(window.__colonistGame._engRevS.rows).length >= 3, null, { timeout: 90000 }); await shot("busy");
  await page.click('[data-re="stop"]'); const a = await st(); await sleep(1500); const c = await st(); check(a.state === "idle" && c.n === a.n && c.n >= 3, "Stop ends it at once and keeps what is done", `${c.n} of ${c.all}`);
  await page.click('[data-re="start"]'); await page.waitForFunction(() => ["done", "fail"].includes(window.__colonistGame._engRevS.state), null, { timeout: 170000 });
  const e = await st(), rows = await page.evaluate(() => Object.values(window.__colonistGame._engRevS.rows)); check(e.state === "done" && e.n === e.all && !rows.some((r) => r.failed), "every choice weighed, none failed", `${e.n} in ${Math.round((Date.now() - t0) / 1000)} s with the stop, longest ${Math.max(...rows.map((r) => r.ms))} ms`);
  const ui = await page.evaluate(() => { const d = document.querySelector(".gm-engrev"), s = d.querySelector(".rv-scroll"); return { rows: d.querySelectorAll(".re-row").length, wide: s.scrollWidth > s.clientWidth + 1, small: [...d.querySelectorAll("button,summary")].filter((b) => b.getBoundingClientRect().width && b.getBoundingClientRect().height < 43.5).length, txt: d.innerText, un: /undefined|NaN|null|\[object/.test(d.innerText) }; });
  check(ui.rows === e.n && !ui.wide && !ui.small && !ui.un, "a row each, no sideways scroll, taps of 44 px, no broken text", `rows ${ui.rows}, small ${ui.small}`); if (process.env.TEXT) console.log(ui.txt);
  await page.evaluate(() => { document.querySelector(".gm-engrev .rv-scroll").scrollTop = 0; }); await sleep(200); await shot("done"); await page.evaluate(() => { document.querySelector("[data-re-list]").scrollIntoView(); }); await sleep(200); await shot("rows");
  await page.click("[data-re-x]"); check(await page.evaluate(() => !document.querySelector(".gm-engrev") && !!window.__colonistGame._rvEl), "back to the normal review"); check(!errors.length, "no page errors", errors.join(" | ").slice(0, 300));
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
