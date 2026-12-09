// v2.0.27 DYNAMIC THEMES: the why-verdict's catalogue stays the offline base; the recap Function (mode "themes") may add up to two themes of its own for the game.
// src/review/verdict-ai.js validates every one against the post-game facts store; src/review-vd-ai.js asks in the background, keeps the answer (R.vdAi) and draws the lines.
//   node tests/vdai2027.js PORT        (server: node tests/serve.mjs ROOT PORT)   PORT omitted: only the unit tests.   SHOTS=dir: screenshots (360x780 NL, dsf 2)
// 1. unit: the validator (a good theme kept, a wrong number, an uncited number, a too long title, an em dash, the wrong language, a cause word, a number word, an unknown or
//    not-given ref ... dropped; at most two), the facts the model gets, the composed luck-event theme (detector + threshold), the Function's "themes" mode and schema.
// 2. UI with the Function MOCKED (Playwright route, never the live model): the lines appear in the Overview and the AI tab under the unchanged headline, every number is a fact
//    equal to the store (w44: on Spel as key points, merged where they repeat the header's verdict; the full block on the AI tab), the bad theme is dropped, the answer is kept (a redraw and a reopen ask nothing), and an older Function (no "themes" field) draws nothing and breaks nothing.
const path = require("path"), fs = require("fs");
const ROOT = path.join(__dirname, ".."), port = +process.argv[2] || 0, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); } };

(async () => {
  const A = await import(path.join(ROOT, "src/review/verdict-ai.js")), { Facts } = await import(path.join(ROOT, "src/post-facts.js")), V = await import(path.join(ROOT, "src/review/verdict.js")), D = await import(path.join(ROOT, "src/review/verdict-data.js"));
  // ── 1. the validator ──
  const S = new Facts(0); S.put("luck", 0, "wcDelta", -14.2); S.put("moveCost", 0, "wcDelta", -6); S.put("vd.turn.t", 0, "turn", 14); S.put("vd.turn.cost", 0, "wcDelta", -9); S.put("pts", 0, "pts", 7); S.put("target", "-", "pts", 10); S.put("acc", 0, "acc", 81);
  const T = (o) => ({ about: "new", title: "Luck outweighed your moves", line: "luck {luck:0} against your moves {moveCost:0}", refs: ["luck:0", "moveCost:0"], tone: "bad", ...o });
  const keep = (t, o = {}) => A.validAiThemes([t], S, { lang: "en", ...o }).length === 1;
  ok(keep(T()), "a good theme with placeholders is kept");
  ok(keep(T({ line: "luck -14% against your moves -6%" })), "a good theme with written numbers equal to its cited facts is kept");
  ok(keep(T({ title: "Turn 14 cost the game", line: "one move, {vd.turn.cost:0}", refs: ["vd.turn.t:0", "vd.turn.cost:0"] })), "a turn number that is a cited turn fact is kept");
  ok(!keep(T({ line: "luck -15% against your moves -6%" })), "a wrong number is dropped");
  ok(!keep(T({ line: "luck -14% against your moves -6%", refs: ["luck:0"] })), "an uncited number is dropped (it is a fact, but not cited)");
  ok(!keep(T({ line: "luck -14% in 3 turns", refs: ["luck:0"] })), "a number that is no fact at all is dropped");
  ok(!keep(T({ line: "luck {moveCost:0}", refs: ["luck:0"] })), "a placeholder of an uncited ref is dropped");
  ok(!keep(T({ refs: ["luck:0", "moveCost:0", "nope:0"] })), "an unknown ref is dropped");
  ok(!keep(T(), { allowed: new Set(["luck:0"]) }), "a ref the model was not given is dropped");
  ok(!keep(T({ title: "Luck outweighed your moves in this game!!" })), "a title over 40 characters is dropped");
  ok(!keep(T({ line: "luck {luck:0} against your moves {moveCost:0}, and that is a lot more than it looks like here" })), "a line over 90 characters is dropped");
  ok(!keep(T({ title: "Luck — not your moves" })) && !keep(T({ line: "luck {luck:0} – your moves {moveCost:0}" })), "an em dash or en dash is dropped");
  ok(!keep(T({ title: "Je geluk woog het zwaarst", line: "geluk {luck:0} tegen je zetten {moveCost:0}" })), "Dutch text in an English app is dropped");
  ok(A.validAiThemes([T({ title: "Je geluk woog het zwaarst", line: "geluk {luck:0} tegen je zetten {moveCost:0}" })], S, { lang: "nl" }).length === 1 && A.validAiThemes([T()], S, { lang: "nl" }).length === 0, "the same theme passes in a Dutch app, the English one does not");
  ok(!keep(T({ line: "you lost because luck was {luck:0}", refs: ["luck:0"] })), "a cause word is dropped");
  { const nl = (t) => A.validAiThemes([T(t)], S, { lang: "nl" }).length === 1;
    ok(!nl({ title: "Je geluk trok je omlaag", line: "luck {luck:0}, after the start bijna geen extra winstkans" }) && !nl({ title: "Win met goed spel", line: "je zetten {moveCost:0} met een fair share" }) && nl({ title: "Je geluk trok je omlaag", line: "geluk {luck:0}, je zetten {moveCost:0}" }), "an English glossary word in a Dutch line is dropped, even a single one (live run)"); }
  ok(!keep(T({ line: "two bad rolls, luck {luck:0}", refs: ["luck:0"] })), "a number word is dropped");
  ok(!keep(T({ title: "Luck **mattered**" })) && !keep(T({ title: "<b>Luck</b> mattered" })), "markup is dropped");
  ok(!keep(T(), { shownTitles: ["luck outweighed your moves"] }), "the title of a theme already shown is dropped");
  ok(A.validAiThemes([T(), T({ title: "Second theme here" }), T({ title: "Third theme here" })], S, { lang: "en" }).length === A.AI_MAX && A.AI_MAX === 2, "at most two themes");
  ok(A.validAiThemes([T({ tone: "angry" })], S, { lang: "en" })[0]?.tone === "mid" && A.validAiThemes([T({ about: "city" })], S, { lang: "en" })[0]?.about === "city", "tone falls back to mid, about is kept");
  // v2.0.41 live v2.0.40 (en, a won game): the model wrote its refs without braces; the seat digits were read as written numbers equal to the one fact shown as 0 (startCost)
  // and drawn as "vd.after:±0% was above fair:±0%, and startCost:±0% was ±0%". A ref or fact id written as a word drops the theme; the placeholders are filled.
  { const S2 = new Facts(0); S2.put("vd.after", 0, "wc", 42); S2.put("fair", 0, "wc", 25); S2.put("startCost", 0, "wcDelta", -0.3); S2.put("luck", 0, "wcDelta", -15); S2.put("su.prior", 0, "wc", 39);
    const L = (line, refs = ["vd.after:0", "fair:0", "startCost:0"]) => A.validAiThemes([{ about: "new", title: "A strong start right away", line, refs, tone: "good" }], S2, { lang: "en" });
    const live = L("vd.after:0 was above fair:0, and startCost:0 was 0");
    ok(live.length === 0 && !/±0%/.test(A.aiThemeHtml(live, S2)), "live v2.0.40: refs written without braces drop the theme (no raw id, no fake ±0%)", live);
    ok(!L("vd.after: {vd.after:0} was above fair: {fair:0}").length && !L("startCost was {startCost:0}").length && !L("your vd.after {vd.after:0}").length && !L("{vd.after:0} above fair:0").length && !L("{vd.after:0} above fair:-").length && !L("{vd.after:0} above {fair:0}, su.prior:0", ["vd.after:0", "fair:0", "su.prior:0"]).length, "a bare ref, a bare dotted id with its colon, or a camelCase / dotted fact id as a word drops the theme");
    ok(A.rawRef("vd.after:0 was above fair:0", S2) && !A.rawRef("your win chance {vd.after:0}, fair: {fair:0}", S2) && !A.rawRef("Your start: right away", S2), "rawRef: raw ids found, prose and placeholders not");
    const good = L("your win chance {vd.after:0}, above the fair share {fair:0}", ["vd.after:0", "fair:0"]), h = A.aiThemeHtml(good, S2);
    ok(good.length === 1 && /data-fact="vd.after:0">42%</.test(h) && /data-fact="fair:0">25%</.test(h) && !/vd\.after:|±0/.test(h.replace(/data-fact="[^"]*"/g, "")), "the documented placeholders are filled with the app's own values", h);
    ok(!L("your win chance {vd.after:0} against {fair:1}", ["vd.after:0", "fair:1"]).length && !L("your win chance {vd.peak:0}", ["vd.peak:0"]).length, "a placeholder of a ref the store does not have (a value missing) drops the theme"); }
  ok(A.validAiThemes(null, S).length === 0 && A.validAiThemes([null, 3, "x"], S).length === 0, "garbage gives nothing");
  { const th = A.validAiThemes([T({ line: "luck +14% against your moves {moveCost:0}" })], S, { lang: "en" }), h = A.aiThemeHtml(th, S);
    ok(/data-fact="luck:0">−14%</.test(h) && /data-fact="moveCost:0">−6%</.test(h) && !/\+14/.test(h) && /class="px-aim"/.test(h), "drawn: every number is the store's own fact (its sign wins), with the AI marker", h); }
  { const vd = { winner: 1, refs: { turn: { t: "vd.turn.t:0", cost: "vd.turn.cost:0" } } }, F = A.themeFactsFor(S, vd, ["You", "Blue"]);
    ok(F["luck:0"]?.v === -14 && F["vd.turn.t:0"]?.unit === "turn" && F["target:-"]?.v === 10 && /theme turn/.test(F["vd.turn.cost:0"]?.about || "") && !F["acc:1"], "the facts the model gets: the store's refs, values as shown, what they are", F); }
  // the composed luck event (v2.0.27): the biggest own luck event, any kind, words by kind
  { const ev = (kind, w, roll, s = 1) => ({ own: true, w, ev: { kind, roll, s } }), tOf = () => 12;
    ok(JSON.stringify(D.luckEvent([ev("dice", -0.05, 8), ev("dice", -0.11, 7, 3), ev("steal", 0.02)], tOf)) === JSON.stringify({ t: 12, w: -11, kind: "seven", roll: 7 }), "luck event: the biggest one, a 7 is a seven");
    ok(D.luckEvent([ev("dev", 0.09)], tOf)?.kind === "dev" && D.luckEvent([{ own: false, w: -0.3, ev: { kind: "dice", roll: 6 } }], tOf) === null && D.luckEvent([ev("dice", -0.1, 6)], () => null) === null, "luck event: any kind, own events only, a turn needed");
    const base = { won: false, n: 4, fair: 25, after: 25, peak: 30, luck: -14, seat: 0, moves: -3, pts: 6, target: 10, second: 8, acc: 80, wacc: 80 }, fires = (o) => V.whyVerdict({ ...base, ...o }).themes.find((t) => t.id === "event");
    ok(fires({ ev: { t: 9, w: -V.TH.evCost, kind: "seven" } }) && !fires({ ev: { t: 9, w: -(V.TH.evCost - 1), kind: "seven" } }) && !fires({ ev: { t: 9, w: 12, kind: "dice" } }) && !fires({ luck: -30, ev: { t: 9, w: -(V.TH.evShare * 30 - 1), kind: "dice" } }), "event theme: at the threshold, on the side of the luck, a large enough share of it");
    ok(!/^event/.test(V.whyVerdict({ ...base, luck: -V.TH.evCost, ev: { t: 9, w: -V.TH.evCost, kind: "steal" } }).kind), "event theme: a line, never the headline");
    ok(V.themeTitle("event", "nl", { up: true }) === "Beurt {t}: {ev} hielp het meest" && V.themeTitle("event", "en") === "Turn {t}: {ev} hurt the most" && V.VD_WORDS.nl.ev.seven && V.themeTone("event", false, { up: false }) === "bad" && V.themeTone("event", false, { up: true }) === "good", "event theme: words by direction and kind, tone by direction");
    const vd = V.whyVerdict({ ...base, ev: { t: 9, w: -V.TH.evCost, kind: "dice" } }); vd.ev = { kind: "dice", up: false }; vd.refs = { event: { t: "a", cost: "b", roll: "c" } };
    ok(V.themesForAI(vd, (r) => ({ a: 9, b: -V.TH.evCost, c: 5 })[r]).find((t) => t.id === "event")?.title === "Turn 9: a roll of 5 hurt the most", "event theme: the AI facts get the filled title"); }
  // the Function
  { const fn = fs.readFileSync(path.join(ROOT, "azure/recap-fn/src/functions/recap.js"), "utf8");
    ok(/body\?\.mode === "themes"/.test(fn) && /THEMES_SCHEMA/.test(fn) && /required: \["about", "title", "line", "refs", "tone"\]/.test(fn) && /jsonBody: \{ themes:/.test(fn) && /PER_IP_THEMES/.test(fn) && /themeFacts/.test(fn), "Function: a themes mode with its own strict schema, rate bucket and facts");
    ok((fn.match(/VERDICT \+ THEMES \+ NO_NUMBERS/g) || []).length === 3 && /jsonBody: \{ recap, text: toText/.test(fn), "Function: the other modes are unchanged (an older app gets the same answers)"); }
  console.log(`unit: ${checks} checks, ${fails} failed`);
  if (!port) { console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0); }

  // ── 2. the UI, the Function mocked ──
  const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/post199/r1.json"), "utf8")), { meta, format, v, calib, ...rec } = j;
  const b = await chromium.launch();
  const run = async (label, mode, vw) => {
    const ctx = await b.newContext({ viewport: { width: vw.w, height: vw.h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: vw.lang === "nl" ? "nl-NL" : "en-US" });
    const page = await ctx.newPage(), errs = [], reqs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(({ l }) => { try { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("katan_vd_ai", "1"); } catch (_) {} }, { l: vw.lang });
    await page.route("**/api/recap", async (route) => {
      const body = JSON.parse(route.request().postData() || "{}"); reqs.push(body);
      body._drawn = await page.evaluate(() => !!document.querySelector(".px-vd .px-vdh")).catch(() => null); // (the verdict is on screen before the model answers)
      const F = body.themeFacts || {}, ref = (re) => Object.keys(F).find((k) => re.test(k)), L = ref(/^luck:/), M = ref(/^moveCost:/), P = ref(/^pts:/);
      await new Promise((r) => setTimeout(r, 600)); // (the model takes a while: the page is drawn and usable meanwhile)
      if (mode === "old") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ recap: { headline: "x", turningPoints: [] }, text: "## Turning points" }) });
      const nl = body.lang === "nl", good = [
        { about: "play", title: nl ? "Gewonnen met weinig geluk" : "Won with little luck", line: nl ? `geluk {${L}}, je zetten {${M}}: het spel was van jou` : `luck {${L}}, your moves {${M}}: the game was yours`, refs: [L, M], tone: "good" },
        { about: "new", title: nl ? "Precies genoeg punten" : "Exactly enough points", line: nl ? `je eindigde op ${F[P]?.v} punten` : `you ended on ${F[P]?.v} points`, refs: [P], tone: "mid" },
        { about: "new", title: nl ? "Een foute derde" : "A wrong third", line: nl ? `geluk ${(F[L]?.v ?? 0) - 7}%` : `luck ${(F[L]?.v ?? 0) - 7}%`, refs: [L], tone: "bad" },
      ];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ themes: [good[2], good[0], good[1]] }) });
    });
    const k = `${label} ${vw.lang} ${vw.w}`;
    try {
      await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(400); await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 45000 });
      let rd = false; for (let i = 0; i < 200 && !rd; i++) { rd = await page.evaluate(() => !!window.__colonistGame._ldReady?.() && !window.__colonistGame._ldSettling?.()); if (!rd) await sleep(300); }
      await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "game"; g._rvDrawReview(); }); await page.waitForSelector(".gm-head .px-vd", { timeout: 60000 });
      // w44 the Spel header is ONE verdict sentence (no theme list, no AI list): the AI themes join the key points under the win chance chart, merged where they repeat the
      // header or an item (src/post-home.js aiKeyLines); the full block with its AI lines is the AI tab's (vdBlock, ai)
      const SPEL = () => { const g = window.__colonistGame, PF = window.__postFacts, el = document.querySelector(".gm-head .px-vd"), kp = document.querySelector("[data-kp-page]");
        const fx = (e) => [...e.querySelectorAll("[data-fact]")].map((x) => ({ k: x.dataset.fact, txt: x.textContent, want: PF.text(x.dataset.fact) }));
        const ai = [...(kp?.querySelectorAll(".kp-lnai") || [])].map((e) => ({ id: e.dataset.hm, about: e.dataset.hmai, txt: e.innerText.replace(/\s+/g, " "), marker: !!e.querySelector(".px-aim"), facts: fx(e), over: e.getBoundingClientRect().right > kp.getBoundingClientRect().right + 0.5 }));
        const lines = [...(kp?.querySelectorAll(".kp-ln") || [])].map((e) => e.innerText.replace(/\s+/g, " ").trim());
        return { head: el?.innerText.replace(/\s+/g, " ") || "", nvd: document.querySelectorAll(".gm-head .px-vd").length, list: !!el?.querySelector("[data-vda], .px-vdt, ul"), ai, lines, twice: lines.length - new Set(lines).size, merged: g._hmLast?.merged || [], over: document.documentElement.scrollWidth > innerWidth + 1 }; };
      const nThemes = () => reqs.filter((x) => x.mode === "themes").length;
      const before = await page.evaluate(SPEL);
      if (mode === "old") {
        await sleep(1800);
        const r = await page.evaluate(() => { const g = window.__colonistGame; return { ai: !!document.querySelector(".px-vd [data-vda], .kp-ai, .kp-lnai"), rec: g._rv.vdAi }; });
        ok(nThemes() === 1 && reqs[0].mode === "themes" && !r.ai && r.rec?.ok === 0 && Array.isArray(r.rec.themes) && !r.rec.themes.length, `${k}: an older Function (no themes field): nothing drawn, the answer kept as "none"`, { n: reqs.length, r });
        await page.evaluate(() => { const g = window.__colonistGame; g._rvDrawReview(); }); await sleep(600);
        ok(nThemes() === 1, `${k}: and not asked again on a redraw`, reqs.length);
      } else {
        await page.waitForFunction(() => window.__colonistGame._rv?.vdAi?.ok === 1 && document.querySelector("[data-kp-page]"), null, { timeout: 20000 }).catch(() => {});
        await sleep(800);
        const r = await page.evaluate(SPEL), q = reqs[0] || {};
        ok(q._drawn === true, `${k}: the verdict is drawn at once, without waiting for the model`, q._drawn);
        ok(nThemes() === 1 && q.mode === "themes" && q.lang === vw.lang && Object.keys(q.themeFacts || {}).length >= 3 && typeof q.facts === "string" && /whyThemes/.test(q.facts), `${k}: one background call (mode themes, the language, the facts and the citable facts)`, { n: reqs.length, mode: q.mode, nf: Object.keys(q.themeFacts || {}).length });
        ok(r.head === before.head && r.nvd === 1 && !r.list, `${k}: the header's one verdict sentence is unchanged, with no list under it`, { before: before.head, after: r.head, list: r.list });
        ok(r.merged.some((x) => x.about === "play" && x.into === "head"), `${k}: the AI theme that repeats the header's verdict (about "play") is merged into it`, r.merged);
        ok(r.ai.length === 1 && r.ai.every((x) => x.marker && x.about === "new") && r.lines.length <= 3 && !r.twice, `${k}: one AI key point (the wrong one dropped, the repeat merged), at most 3 lines, none twice`, { ai: r.ai, lines: r.lines });
        ok(r.ai.every((x) => x.facts.length >= 1 && x.facts.every((f) => f.want != null && f.txt === f.want)), `${k}: every number of the AI key point is a fact equal to the store`, r.ai);
        ok(!r.over && !r.ai.some((x) => x.over), `${k}: no overflow`);
        ok(!r.ai.some((x) => /\b(for|to|than|and) You\b|\bvoor Jij\b/.test(x.txt)), `${k}: "you" mid-sentence is lower-case`, r.ai.map((x) => x.txt));
        { const rec = await page.evaluate(() => window.__colonistGame._rv.vdAi); ok(rec?.ok === 1 && rec.themes.length === 3 && rec.lang === vw.lang, `${k}: the answer is kept in the review (validated again at every draw)`, rec); }
        if (vw.lang === "nl") ok(!r.ai.some((x) => /\b(the|your|luck|moves|points)\b/i.test(x.txt)), `${k}: NL lines have no English`, r.ai.map((x) => x.txt));
        if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.locator("[data-kp-page]").first().screenshot({ path: path.join(process.env.SHOTS, `vdai-game-${vw.lang}-${vw.w}.png`) }); }
        // a redraw: drawn at once from the kept answer, no new call
        await page.evaluate(() => { const g = window.__colonistGame; g._rvDrawReview(); }); await sleep(300);
        const r2 = await page.evaluate(SPEL);
        ok(JSON.stringify(r2.lines) === JSON.stringify(r.lines) && nThemes() === 1, `${k}: a redraw draws the kept lines at once and asks nothing`, { r2: r2.lines, n: reqs.length });
        // the AI tab: the full verdict block with both AI lines (every number a fact)
        await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "ai"; g._rvDrawReview(); }); await page.waitForSelector(".rv .px-vd.ai", { timeout: 60000 }).catch(() => {}); await sleep(600);
        const A2 = await page.evaluate(() => { const PF = window.__postFacts, el = document.querySelector(".rv .px-vd.ai"), ul = el?.querySelector("[data-vda]"); const untagged = []; if (ul) { const w = document.createTreeWalker(ul, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement.closest("[data-fact]")) continue; if (/\d/.test(n.nodeValue)) untagged.push(n.nodeValue); } }
          return { n: ul?.querySelectorAll(".px-vdai").length || 0, facts: [...(ul?.querySelectorAll("[data-fact]") || [])].every((x) => PF.text(x.dataset.fact) === x.textContent), untagged, last: !!ul && el.lastElementChild === ul }; });
        ok(A2.n === 2 && A2.facts && !A2.untagged.length && A2.last, `${k}: the AI tab's verdict block lists both AI lines after its own (every number a fact)`, A2);
        // an old link ("home") lands on Spel with the same lines; nothing new is asked
        await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "home"; g._rvDrawReview(); }); await page.waitForSelector(".rv [data-kp-page]", { timeout: 60000 }).catch(() => {}); await sleep(400);
        const r4 = await page.evaluate(SPEL); ok(JSON.stringify(r4.lines) === JSON.stringify(r.lines) && nThemes() === 1, `${k}: Spel via an old link: the same key points, no new call`, r4.lines);
        // reopen the game from the history: the kept answer is drawn, nothing is asked
        await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(500); await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 45000 });
        await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "overview"; g._rvDrawReview(); }); await page.waitForSelector(".gm-head .px-vd", { timeout: 60000 }); await sleep(1200);
        const r3 = await page.evaluate(SPEL);
        ok(r3.ai.length === 1 && nThemes() === 1, `${k}: reopened from the history: the kept lines, no new call`, { r3: r3.ai, n: reqs.length });
        console.log(`${k}: ${r.head} · ${r.lines.join(" | ")}`);
      }
      ok(!errs.length, `${k}: no page errors`, errs.slice(0, 2));
    } catch (e) { ok(false, `${k}: ran`, String(e).slice(0, 300)); }
    await ctx.close();
  };
  await run("mock", "new", { w: 360, h: 780, lang: "nl" });
  await run("mock", "new", { w: 412, h: 923, lang: "en" });
  await run("old fn", "old", { w: 412, h: 923, lang: "en" });
  await b.close();
  console.log(`${checks} checks, ${fails} failed`); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
