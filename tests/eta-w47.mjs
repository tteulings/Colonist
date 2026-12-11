// w47 THE REVIEW'S TIME ESTIMATES (src/review/eta.js): one device-calibrated source for every time the app quotes.
//   node tests/eta-w47.mjs
// Checked:
//   1. the defaults predict the anchor game (a recent phone, live v2.0.46, Review again with Deep, 4-player Classic: 49 own decisions,
//      36 to the deep round, ~30 s; luck ~15 s; the bots' 105 decisions ~90 s) a little on the safe side, and the models keep their order;
//   2. the estimator converges on simulated timings (a device 2.2x slower than the defaults, noisy blocks, one stray block), and a
//      kind the device never ran follows at the device's speed with the models' ratio kept;
//   3. without localStorage (none, or every access throws) nothing throws and the defaults are used; a stored record of another version
//      is ignored; what is stored is one versioned key;
//   4. the rounding of the shown times;
//   5. no stray time constants: every estimate site reads src/review/eta.js (a scan of the sources);
//   6. the Dutch strings of every estimate text.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), U = (p) => pathToFileURL(path.join(ROOT, p)).href;
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 400) : ""}`); } else console.log(`ok   ${m}`); };
const store = {}; let mode = "ok"; // "ok" | "throw"
globalThis.localStorage = {
  getItem: (k) => { if (mode === "throw") throw new Error("denied"); return k in store ? store[k] : null; },
  setItem: (k, v) => { if (mode === "throw") throw new Error("denied"); store[k] = String(v); },
  removeItem: (k) => { if (mode === "throw") throw new Error("denied"); delete store[k]; },
};
const E = await import(U("src/review/eta.js"));
const near = (a, b, tol) => Math.abs(a / b - 1) <= tol;

// ── 1. the anchor game with the defaults ──
E.etaReset();
const G = { ...E.ETA_GAME, lanes: 3 }; // luck: the events of a 4-player game of this length (the fixture post199/r1: 115 events for 191 decisions)
const D = E.etaWork({ ...G, model: "deep", deepMine: 36 }), S = E.etaWork({ ...G, model: "standard", deepMine: 36 }), Q = E.etaWork({ ...G, model: "quick" });
console.log(`     anchor game, defaults: Deep mine ${D.mine.toFixed(0)} s, luck ${D.luck.toFixed(0)} s, bots ${D.bots.toFixed(0)} s, total ${D.total.toFixed(0)} s (${E.etaText(D.total)}); Standard ${S.total.toFixed(0)} s (${E.etaText(S.total)}); Quick ${Q.total.toFixed(0)} s (${E.etaText(Q.total)})`);
ok(D.mine >= 30 && D.mine <= 30 * 1.5, "Deep, your moves: at or a little above the observed ~30 s", D.mine);
ok(D.luck >= 15 && D.luck <= 15 * 1.5, "Deep, luck: at or a little above the observed ~15 s", D.luck);
ok(D.bots >= 90 && D.bots <= 90 * 1.5, "Deep, the bots: at or a little above the observed ~90 s", D.bots);
ok(D.total <= 4 * 60 && D.total >= 135, "Deep total: about 2.5 to 4 min (it said about 28 min on live)", D.total);
ok(Q.total < S.total && S.total < D.total, "Quick < Standard < Deep", [Q.total, S.total, D.total]);
const dx = E.etaDeepX();
ok(dx >= 1.5 && dx <= 3 && dx * 2 === Math.round(dx * 2), "Deep's ratio to Standard comes from the same units, rounded to a half", dx);
ok(near(D.total / S.total, dx, 0.25), "Settings' ratio is the ratio of the two estimates", [D.total / S.total, dx]);

// ── 2. convergence on simulated timings ──
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
E.etaReset();
const slow = 2.2, sd = 0.25, d0 = { full: E.etaUnit("full"), deep: E.etaUnit("deep"), q: E.etaUnit("q"), luck: E.etaUnit("luck") };
for (let b = 0; b < 30; b++) {
  const items = 8 + Math.floor(rnd() * 32), noise = Math.exp(sd * gauss()), stray = b === 17 ? 12 : 1; // block 17: a stalled worker
  E.etaRecord("full", items, items * d0.full * slow * noise * stray, 3);
  E.etaRecord("q", items, items * d0.q * slow * Math.exp(sd * gauss()), 3);
}
ok(near(E.etaUnit("full"), d0.full * slow, 0.15), "full converges on the device's rate (30 noisy blocks, one stray)", [E.etaUnit("full"), d0.full * slow]);
ok(near(E.etaUnit("q"), d0.q * slow, 0.15), "q converges on the device's rate", [E.etaUnit("q"), d0.q * slow]);
ok(near(E.etaUnit("deep"), d0.deep * slow, 0.15), "deep (never run here) follows at the device's speed", [E.etaUnit("deep"), d0.deep * slow]);
ok(near(E.etaUnit("deep") / E.etaUnit("full"), d0.deep / d0.full, 0.15), "the models keep their ratio", [E.etaUnit("deep") / E.etaUnit("full"), d0.deep / d0.full]);
ok(near(E.etaUnit("luck"), d0.luck * slow, 0.15), "luck (never run here) follows too", [E.etaUnit("luck"), d0.luck * slow]);
{ // a faster device later: the estimate moves to it (the window is not frozen)
  for (let b = 0; b < 16; b++) E.etaRecord("full", 30, 30 * d0.full * 0.8, 3);
  ok(near(E.etaUnit("full"), d0.full * 0.8, 0.15), "the estimate follows a change of pace (a newer phone, a lighter load)", [E.etaUnit("full"), d0.full * 0.8]);
}
{ // the first block decides most (a device far from the defaults is right after one review), a block of one item is left out
  E.etaReset(); E.etaRecord("full", 1, 100, 3); ok(near(E.etaUnit("full"), d0.full, 1e-9), "a block of one request is not counted", E.etaUnit("full"));
  E.etaRecord("full", 36, 36 * d0.full * 3, 3); ok(near(E.etaUnit("full"), d0.full * 3, 0.15), "one block of 36 decisions moves the estimate most of the way", [E.etaUnit("full"), d0.full * 3]);
}
{ // the share of the deep round
  E.etaReset(); for (let b = 0; b < 10; b++) E.etaRecordFrac("bots", 20, 40);
  ok(near(E.etaFrac("bots"), 0.5, 0.05), "the deep-round share converges", E.etaFrac("bots"));
}
{ // countdown units: the progress uses the same units divided by the lanes (the stored lanes win)
  E.etaReset(); E.etaRecord("deep", 30, 30 * 2, 4);
  ok(E.etaLanes(3) === 4 && near(E.etaPer("deep", 3), E.etaUnit("deep") / 4, 1e-9), "the lanes of the last run are used, wall per item = unit / lanes", [E.etaLanes(3), E.etaPer("deep", 3)]);
}

// ── 3. no localStorage ──
E.etaReset();
ok(JSON.parse(store[E.ETA_KEY] ?? "null") === null, "reset removes the key");
E.etaRecord("full", 20, 20 * d0.full * 2, 3);
const rec = JSON.parse(store[E.ETA_KEY]);
ok(rec.v === E.ETA_VER && rec.u.full?.n === 20 && Object.keys(store).filter((k) => k.includes("eta")).length === 1, "one versioned key holds the device's numbers", rec);
store[E.ETA_KEY] = JSON.stringify({ v: 0, u: { full: { s: 99, n: 50 } } });
mode = "ok"; E.etaReset(); store[E.ETA_KEY] = JSON.stringify({ v: 0, u: { full: { s: 99, n: 50 } } });
ok(near(E.etaUnit("full"), d0.full, 1e-9), "a record of another version is ignored", E.etaUnit("full"));
store[E.ETA_KEY] = "{not json"; ok(near(E.etaUnit("full"), d0.full, 1e-9), "a broken record is ignored");
E.etaReset(); mode = "throw";
let threw = null;
try { E.etaRecord("full", 20, 20 * d0.full * 2, 3); E.etaRecordFrac("mine", 10, 20); E.etaUnit("deep"); E.etaWork({ ...G, model: "deep" }); E.etaDeepX(); E.etaReset(); } catch (e) { threw = e.message; }
ok(threw === null, "localStorage that throws: nothing throws", threw);
const saved = globalThis.localStorage; delete globalThis.localStorage; threw = null;
try { E.etaReset(); const w = E.etaWork({ ...G, model: "standard" }); ok(near(w.total, S.total, 0.3), "no localStorage at all: the defaults (the same estimate)", [w.total, S.total]); E.etaRecord("full", 20, 20 * d0.full * 2, 3); ok(near(E.etaUnit("full"), d0.full * 2, 0.15), "no localStorage: the run's rate is kept in memory for the session", E.etaUnit("full")); } catch (e) { threw = e.message; }
ok(threw === null, "no localStorage: nothing throws", threw);
globalThis.localStorage = saved; mode = "ok"; E.etaReset();

// ── 4. rounding ──
const T = [[3, "a few seconds"], [12, "about 10 s"], [27, "about 25 s"], [34, "about 30 s"], [86, "about 90 s"], [95, "about 2 min"], [149, "about 2 min"], [151, "about 3 min"], [1683, "about 28 min"], [6000, "about 1.7 h"]];
ok(T.every(([s, t]) => E.etaText(s) === t), "times read as about 30 s / about 2 min", T.map(([s]) => [s, E.etaText(s)]));
ok(E.etaPerText(0.23) === "0.2 s" && E.etaPerText(0.04) === "0.1 s" && E.etaPerText(1.26) === "1.5 s" && E.etaPerText(14.2) === "14 s", "the time a move reads 0.2 s / 1.5 s", [E.etaPerText(0.23), E.etaPerText(0.04), E.etaPerText(1.26), E.etaPerText(14.2)]);

// ── 5. no stray constants ──
const src = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/^\s*\/\/.*$/gm, "");
const SITES = { "src/review-again.js": ["etaWork", "etaUnit", "etaText", "etaDeepX", "etaTimer"], "src/review-game.js": ["etaWork", "etaUnit", "etaText", "etaPer"], "src/review.js": ["etaTimer", "etaRecordFrac"], "src/review-luck.js": ["etaTimer"], "src/themes/settings-ui.js": ["etaDeepX"] };
for (const [f, names] of Object.entries(SITES)) {
  const s = src(f);
  ok(/from "\.{1,2}\/review\/eta\.js"/.test(s) && names.every((n) => s.includes(n)), `${f} reads src/review/eta.js (${names.join(", ")})`);
}
const STRAY = [/REVIEW\.sec\b/, /REVIEW_ENGINES\[[^\]]*\]\??\.sec\b/, /\bSEC\.\w/, /deepX/, /almost 3x/, /half a second a move/, /\* 0\.4 \*.*deep/i, /sec >= 90 \?/, /2\.7x the time/];
for (const f of [...Object.keys(SITES), "src/review-ui.js", "src/end-screen.js", "src/post-ui.js"].filter((f) => fs.existsSync(path.join(ROOT, f)))) {
  const s = src(f), hit = STRAY.filter((re) => re.test(s)).map(String);
  ok(!hit.length, `${f}: no stray review time constant`, hit);
}
{ // every "about N min" / "≈N min" a review screen builds comes from etaText
  const s = src("src/review-game.js") + src("src/review-again.js");
  const own = (s.match(/`about \$\{[^`]*\} (min|s)`|`≈\$\{Math/g) || []);
  ok(!own.length, "no review screen formats its own minutes", own);
}

// ── 6. Dutch ──
globalThis.localStorage.setItem("colonist_lang", "nl");
const I = await import(U("src/i18n.js"));
const NLC = [
  ["about 30 s", "ongeveer 30 s"], ["about 2 min", "ongeveer 2 min"], ["about 10 s · rough", "ongeveer 10 s · ruw"], ["Review this game again with v2.0.46?", "Dit spel opnieuw beoordelen met v2.0.46?"], ["Up to turn 12 · about 40 s", "Tot beurt 12 · ongeveer 40 s"], ["about 1.7 h", "ongeveer 1,7 u"], ["a few seconds", "een paar seconden"],
  ["Quick is rough; Deep takes about 2x as long.", "Snel is ruw; Diep duurt ongeveer 2x zo lang."],
  ["Quick is rough; Deep takes about 2.5x as long.", "Snel is ruw; Diep duurt ongeveer 2,5x zo lang."],
  ["<b>Provisional</b> is the quick look (about 0.1 s a move). The deep check (about 0.7 s a move) follows, biggest differences first, and the numbers shift as it goes.", "<b>Voorlopig</b> is de snelle blik (ongeveer 0,1 s per zet). De diepe controle (ongeveer 0,7 s per zet) volgt, grootste verschillen eerst, en de getallen verschuiven allengs."],
  ["Measured on 75 decisions against games played out: the best move found in 46% (Quick, the model alone), 57% (Standard), 59% (Deep, about 2x the time). Each model keeps its own average.", "Gemeten op 75 beslissingen tegen uitgespeelde spellen: de beste zet gevonden in 46% (Snel, alleen het model), 57% (Standaard), 59% (Diep, ongeveer 2x de tijd). Elk model houdt een eigen gemiddelde bij."],
];
for (const [en, nl] of NLC) { const got = en.includes("<") ? null : I.tr(en); if (got != null) ok(got === nl, `nl: ${en.slice(0, 60)}`, got); }
{ // the html help text goes through the html table
  const [en, nl] = NLC.find(([k]) => k.startsWith("<b>Provisional"));
  ok(I.__lookupHtml(en) === nl, "nl: the help text with both times", I.__lookupHtml(en));
}
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
