// w111 the small drawn maps in the colours of the chosen board: node tests/land-w111.js PORT   SHOTS=dir   VERBOSE=1
const { chromium } = require("playwright"), port = +process.argv[2] || 9482, SHOTS = process.env.SHOTS, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, n = 0; const ok = (c, m, x = "") => { n += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}  ${JSON.stringify(x)?.slice(0, 700)}`); if (!c) fails += 1; return c; };
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), day = {};
  try { for (const look of ["flat", "3d", "table"]) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" }); await ctx.addInitScript((look) => { Object.entries({ colonist_lang: "nl", "colonist.autoDarkToast": "1", colonist_board3d: look === "flat" ? "flat" : "3d", ...(look === "table" ? { colonist_board3d_look: "table" } : {}), "colonist.palette": "light" }).forEach(([k, v]) => localStorage.setItem(k, v)); }, look);
    const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message)); await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 60000 }); await sleep(600);
    const G = (f, a) => page.evaluate(f, a), shot = async (k) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/w111-land-${look}-${k}.png`, timeout: 60000 }).catch(() => console.log("no picture", k)); };
    await G(() => { const v = window.__colonistGame._b3d; if (v) { v.plainer = () => false; v.slow = () => {}; } }); await page.click('[data-tab="daily"]'); await sleep(900);
    ok(await G((k) => (document.documentElement.dataset.land || "flat") === k, { flat: "flat", "3d": "world", table: "table" }[look]), `${look}: the page knows the colours`, await G(() => document.documentElement.dataset.land || ""));
    day[look] = await G(() => [...new Set([...document.querySelectorAll('svg[aria-label] polygon')].map((p) => getComputedStyle(p).fill))].sort().join(" ")); ok(day[look].split(" rgb").length > 3, `${look}: the daily card has its map`, day[look]); await shot("daily");
    ok(!errs.length, `${look}: no page errors`, errs); await ctx.close();
  } ok(new Set(Object.values(day)).size === 3, "three styles, three sets of colours", day); } finally { await b.close(); }
  console.log(fails ? `${fails} of ${n} FAILED` : `all ${n} ok`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("CRASH", e.stack); process.exit(2); });
