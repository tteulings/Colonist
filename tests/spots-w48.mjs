// w48 SETTINGS "Start spots in review: All / Top picks" (stored "fast") (src/review/evaluate.js setupSpotsPref, src/review/setup-spots.js, src/review/eta.js SETUP_UNITS).
//   node tests/spots-w48.mjs [PORT]      (with PORT: also the Settings row in the app; server: node tests/serve.mjs ROOT PORT)
// Checked:
//   1. the preference: All by default, Fast when stored, All when storage is missing or throws;
//   2. which requests race every spot: an own set-up pick of a person under All (not the quick first look, not a bot's pick, not a normal move); Fast: none;
//   3. the opening: needed under All when the first picker is not the person, not again for the same engine; the work for the time estimate; Fast: none;
//   4. the engine: a set-up record with setupAll returns every legal spot (marked all), without it the model-first shortlist;
//   5. the time estimate: All adds the own picks' and the opening's extra lane time (not for Quick), Fast adds nothing;
//   6. (PORT) the Settings row: All / Fast, All selected by default, a tap stores the choice and it is selected after reopening.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), U = (p) => pathToFileURL(path.join(ROOT, p)).href, require = createRequire(import.meta.url);
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 400) : ""}`); } else console.log(`ok   ${m}`); };
const store = {}; let mode = "ok";
globalThis.localStorage = { getItem: (k) => { if (mode === "throw") throw new Error("denied"); return k in store ? store[k] : null; }, setItem: (k, v) => { if (mode === "throw") throw new Error("denied"); store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const EV = await import(U("src/review/evaluate.js")), SS = await import(U("src/review/setup-spots.js")), E = await import(U("src/review/eta.js"));

// 1. the preference
ok(EV.setupSpotsPref() === "all", "default: All");
store[EV.SETUP_SPOTS_KEY] = "fast"; ok(EV.setupSpotsPref() === "fast", "stored Fast: Fast");
store[EV.SETUP_SPOTS_KEY] = "x"; ok(EV.setupSpotsPref() === "all", "anything else: All");
mode = "throw"; ok(EV.setupSpotsPref() === "all", "storage throws: All"); mode = "ok"; delete store[EV.SETUP_SPOTS_KEY];

// 2. which requests race every spot
const players = [{ isHuman: true }, { isHuman: false }, { isHuman: false }];
const su0 = { k: "setup", pid: 0 }, su1 = { k: "setup", pid: 1 }, mv0 = { k: "build", pid: 0 }, base = { engine: "deep" };
ok(SS.itemOpts(base, su0, players, "deep", "all").setupAll === true, "All: an own set-up pick races every spot");
ok(!SS.itemOpts(base, su0, players, "m100", "all").setupAll, "All: not in the quick first look");
ok(!SS.itemOpts(base, su1, players, "deep", "all").setupAll, "All: a bot's set-up pick stays model-first");
ok(!SS.itemOpts(base, mv0, players, "deep", "all").setupAll, "All: a normal move is unchanged");
ok(!SS.itemOpts(base, su0, players, "deep", "fast").setupAll && SS.itemOpts(base, su0, players, "deep", "fast") === base, "Fast: nothing races every spot");

// 3. the opening and the work
const recs = [su1, { k: "setup", pid: 2 }, su0, su0, { k: "setup", pid: 2 }, su1, mv0];
ok(SS.openingIndex(recs) === 0, "the opening = the first set-up record");
ok(SS.needsOpening({ recs }, { pid: 0 }, "deep", "all") === true, "All: an opening when the first picker is not the person");
ok(SS.needsOpening({ recs }, { pid: 0, open: { eng: "deep", i: 0 } }, "deep", "all") === false, "not again for the same engine");
ok(SS.needsOpening({ recs }, { pid: 0, open: { eng: "full", i: 0 } }, "deep", "all") === true, "again for another engine");
ok(SS.needsOpening({ recs }, { pid: 1 }, "deep", "all") === false, "none when the person picks first (their pick 1 is the opening)");
ok(SS.needsOpening({ recs }, { pid: 0 }, "deep", "fast") === false, "Fast: no opening");
const w = SS.setupWork(recs, players, "all");
ok(w && w.own === 2 && w.opening === 1, "All: the work = the person's 2 picks + the opening", w);
ok(SS.setupWork(recs, players, "fast") === null, "Fast: no extra work");

// 4. the engine
{
  process.chdir(ROOT);
  const { bootCore } = await import(U("src/sim/node.js")), SI = await import(U("src/sim/index.js")), { unpackRecs } = await import(U("src/review/pack.js"));
  const g = bootCore(), j = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/post199/r1.json"), "utf8")), rv = j.rv, rr = unpackRecs(rv.recs);
  const i = rr.findIndex((r) => r?.k === "setup"), load = (rec) => SI.loadRecord(g, rv.base, rec);
  const a = SI.evaluateRecord(g, rr[i], load, { engine: "direct", setupAll: true }), m = SI.evaluateRecord(g, rr[i], load, { engine: "direct" });
  ok(a.all === 1 && a.cands.length >= 40, "setupAll: every legal spot of the empty board raced, marked all", { K: a.cands.length, all: a.all });
  ok(!m.all && m.cands.length <= 12, "without: the model-first shortlist", { K: m.cands.length });
  const pl = a.cands.findIndex((c, k) => k === 0); ok(pl === 0 && a.cands.every((c) => Number.isFinite(c.win)), "the pick played stays candidate 0; every spot has a win chance");
}

// 5. the time estimate
{
  const G = { ...E.ETA_GAME, lanes: 3 };
  for (const model of ["deep", "standard"]) {
    const f = E.etaWork({ ...G, model }), a = E.etaWork({ ...G, model, setup: { own: 2, opening: 1 } }), a0 = E.etaWork({ ...G, model, setup: { own: 2, opening: 0 } });
    const u = E.etaUnit(model === "deep" ? "deep" : "full"), want = ((2 * (E.SETUP_UNITS.all - E.SETUP_UNITS.fast) + E.SETUP_UNITS.open) * u) / 3;
    ok(Math.abs(a.mine - f.mine - want) < 0.01 && a.total > a0.total && a0.total > f.total, `${model}: All adds the own picks and the opening to your moves (+${(a.total - f.total).toFixed(0)} s on 3 lanes)`, { f: f.mine, a: a.mine, want });
  }
  const q = E.etaWork({ ...G, model: "quick" }), qa = E.etaWork({ ...G, model: "quick", setup: { own: 2, opening: 1 } });
  ok(q.total === qa.total, "Quick: nothing added");
  ok(E.SETUP_UNITS.open > E.SETUP_UNITS.all && E.SETUP_UNITS.all > E.SETUP_UNITS.fast, "the opening costs more than an own pick, an own pick more than model-first");
}

// 6. the Settings row
const port = +process.argv[2];
if (port) {
  const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
  const b = await chromium.launch();
  for (const lang of ["en", "nl"]) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block" }), page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); }, lang);
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
    const open = () => page.evaluate(async () => { const g = window.__colonistGame; (g.settingsUI || g.settings || g._settings)?.open?.("review"); await new Promise((r) => setTimeout(r, 400)); const d = [...document.querySelectorAll("details")].find((x) => x.querySelector("[data-rvspots]")); if (d) d.open = true; const segs = [...document.querySelectorAll("[data-rvspots]")]; const row = segs[0]?.closest(".sh-set-row, .sh-row, [class*=row]"); return { n: segs.length, on: segs.filter((x) => x.getAttribute("aria-checked") === "true" || x.classList.contains("on") || x.getAttribute("aria-pressed") === "true").map((x) => x.dataset.rvspots), text: row?.textContent.replace(/\s+/g, " ").trim().slice(0, 200) || "" }; });
    const s0 = await open();
    if (!s0.n) { ok(false, `${lang}: the Settings row is there`, s0); await ctx.close(); continue; }
    ok(s0.n === 2 && s0.on.join() === "all", `${lang}: the row All / Fast, All selected by default`, s0);
    ok(lang === "nl" ? /Startplekken in review/.test(s0.text) && /Alle/.test(s0.text) && /Top-keuzes/.test(s0.text) && !/Snel:/.test(s0.text) && /\+30 s/.test(s0.text) : /Start spots in review/.test(s0.text) && /Top picks/.test(s0.text) && /\+30 s/.test(s0.text), `${lang}: its words (w48 R1: "Top picks", not "Fast" beside the review model's Quick; the cost of All)`, s0.text);
    await page.evaluate(() => document.querySelector('[data-rvspots="fast"]').click()); await page.waitForTimeout(200);
    const st = await page.evaluate(() => localStorage.getItem("colonist_review_spots"));
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
    const s1 = await open();
    ok(st === "fast" && s1.on.join() === "fast", `${lang}: a tap on Fast is stored and stays selected`, { st, on: s1.on });
    ok(!errs.length, `${lang}: no page errors`, errs);
    await ctx.close();
  }
  await b.close();
}
console.log(`spots-w48: ${checks - fails}/${checks}${fails ? ` — ${fails} FAILED` : " OK"}`); process.exit(fails ? 1 : 0);
