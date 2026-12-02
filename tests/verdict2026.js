// v2.0.25 THE WHY-VERDICT ("Kansloos vanaf het begin", "Dikke pech", ...): src/review/verdict.js whyVerdict, its facts (src/post-facts.js verdictFacts) and its block
// on the Overview verdict card and at the top of the AI tab (src/post-ui.js vdBlock).
//   node tests/verdict2026.js PORT        (server: node tests/serve.mjs ROOT PORT)   PORT omitted: only the unit tests
//   env FILES=a.json,b.json.gz  extra saved games to check (the fixtures are always checked) · SHOTS=dir  screenshots of the verdict card (dsf 2)
// 1. unit tests of the rule on synthetic fact sets (every bucket, every threshold edge, no luck run, 5 players)
// 2. UI on tests/fixtures/post199 + tests/fixtures/board2010 at 360x780 NL light and 412x923 EN night: the headline and its line render, every number of the line is a
//    fact (data-fact) equal to the store, the line names the same facts the rule read, NL has no English and EN no Dutch, no horizontal overflow, the headline is one line
//    and the line at most 2 lines; the AI tab opens with the same block.
const path = require("path"), fs = require("fs"), zlib = require("zlib");
const ROOT = path.join(__dirname, ".."), port = +process.argv[2] || 0, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); } };

(async () => {
  const V = await import(path.join(ROOT, "src/review/verdict.js")), W = V.whyVerdict;
  // ── 1. the rule ──
  const base = { won: false, n: 4, fair: 25, after: 25, peak: 30, luck: 0, seat: 0, moves: -3, pts: 6, target: 10, second: 8, acc: 80, wacc: 80 };
  const K = (o) => { const r = W({ ...base, ...o }); return r ? `${r.kind}${r.strong ? "!" : ""}` : null; };
  const cases = [
    // lost
    [{ after: 9, peak: 20, luck: -14, moves: -3 }, "hopeless!", "kansloos: 9% after the start, never back to 25%"],
    [{ after: 12, peak: 25, moves: -5 }, "hopeless!", "kansloos at the edges: after = F/2, peak = F"],
    [{ after: 13, peak: 20, moves: -3 }, "start", "after 13% > F/2: not kansloos, a hard start"],
    [{ after: 13, peak: 15, moves: -3 }, "hopeless!", "kansloos, low all game: after and peak both ≤ 0.6 × 25 = 15"],
    [{ after: 13, peak: 16, moves: -3 }, "start", "peak 16 > 15 and after > F/2: not kansloos"],
    [{ thin: true, after: 8, peak: 8, moves: -30 }, "hopeless!", "too few scored moves: the moves are not judged (counted as 0)"],
    [{ thin: true, moves: -30, after: 25 }, "even", "too few scored moves: never 'lost with your moves'"],
    [{ after: 9, peak: 26, moves: -3 }, "start", "back above a fair share once: not kansloos (a hard start)"],
    [{ after: 10, peak: 20, moves: -20 }, "moves", "the moves cost more than the start lost: not kansloos"],
    [{ luck: -22, moves: -6, after: 33, peak: 50 }, "badluck!", "dikke pech: luck −22, more than twice the moves"],
    [{ luck: -20, moves: -10 }, "badluck!", "dikke pech at the edges: luck −20, exactly twice the moves"],
    [{ luck: -19, moves: -5 }, "badluck", "pech: luck −19 (not −20)"],
    [{ luck: -12, moves: -5 }, "badluck", "pech: luck −12"],
    [{ luck: -22, moves: -12 }, "badluck", "luck −22 but less than twice the moves: plain pech"],
    [{ luck: -9, moves: -3 }, "even", "luck −9: below the luck threshold"],
    [{ luck: -12, moves: -14 }, "moves", "moves cost more than luck: the moves"],
    [{ luck: -14, after: 2, seat: 0, peak: 30, moves: -3 }, "start", "start −23 beats luck −14 and the line got back above a fair share: a hard start, not pech"],
    [{ moves: -10 }, "moves", "moves −10: lost with your moves"],
    [{ moves: -9 }, "even", "moves −9: below the moves threshold"],
    [{ pts: 8 }, "close", "8 of 10 points: close"],
    [{ wacc: 85 }, "outplayed", "the winner's Accuracy 5 above yours"],
    [{ wacc: 84 }, "even", "4 above: not outplayed"],
    [{ after: 16, peak: 30 }, "start", "start −9 (≤ −F/3): a hard start"],
    [{ luck: null, moves: -3, after: 25 }, "even", "no luck run: no luck bucket, still a verdict"],
    [{ luck: -20, seat: -10, after: 16, peak: 20, moves: -2 }, "badluck!", "seat order is luck, not start: start = 16 − 25 + 10 = 1, luck −20 leads (after 16 > F/2)"],
    // won
    [{ won: true, luck: 22, moves: -5, after: 25 }, "lucky!", "dikke mazzel: +22, more than twice the moves"],
    [{ won: true, luck: 12, moves: -5 }, "lucky", "luck helped: +12"],
    [{ won: true, luck: 22, moves: -12 }, "lucky", "+22 but less than twice the moves: plain luck helped"],
    [{ won: true, luck: 12, after: 60, moves: -3 }, "strong", "start +35 beats luck +12: a strong start"],
    [{ won: true, luck: -38, moves: -38, after: 32 }, "despiteLuck", "won despite bad luck"],
    [{ won: true, luck: 0, after: 12, moves: -3 }, "despiteStart", "won despite a weak start"],
    [{ won: true, second: 9 }, "close", "runner-up 9 of 10: close"],
    [{ won: true, moves: -14 }, "play", "moves −14: still by your play"],
    [{ won: true, moves: -15 }, "loose", "moves −15: won, though the moves cost a lot"],
    [{ n: 5, fair: 20, after: 10, peak: 20, moves: -2 }, "hopeless!", "5 players: F = 20, kansloos at 10%"],
  ];
  cases.forEach(([o, want, why]) => { const got = K(o); ok(got === want, `rule: ${why}`, { got, want }); });
  ok(V.vdParts({ kind: "hopeless", thin: true, show: "base" }, true).join() === "after,luck" && V.vdParts({ kind: "badluck", show: "base" }, false).join() === "after,moves" && V.vdParts({ kind: "close", show: "close" }, true).join() === "pts,luck,moves", "parts: thin drops the moves, no luck run drops luck, close shows the points");
  ok(W(null) === null && W({ ...base, after: null }) === null && W({ ...base, moves: undefined }) === null, "rule: no verdict without fair, after and moves");
  // every bucket has words in both languages, the headline fits a 360 px line (32 characters), the words are the glossary's
  const kinds = ["hopeless", "badluck", "moves", "close", "outplayed", "start", "even", "lucky", "despiteLuck", "despiteStart", "strong", "play", "loose"];
  for (const lg of ["en", "nl"]) for (const k of kinds) for (const s of [false, true]) { const h = V.vdHead({ kind: k, strong: s }, lg); ok(h && h.length <= 36, `words: ${lg} ${k}${s ? "!" : ""} headline exists and is short`, h); }
  ok(V.vdHead({ kind: "hopeless", strong: true }, "nl") === "Kansloos vanaf het begin" && V.vdHead({ kind: "badluck", strong: true }, "nl") === "Dikke pech" && V.vdHead({ kind: "lucky", strong: true }, "nl") === "Dikke mazzel", "words: the user's own words (Kansloos vanaf het begin, Dikke pech, Dikke mazzel)");
  ok(/eerlijk deel/.test(V.VD_WORDS.nl.after) && /fair share/.test(V.VD_WORDS.en.after) && /Precisie/.test(V.VD_WORDS.nl.acc) && /Accuracy/.test(V.VD_WORDS.en.acc), "words: glossary terms (Eerlijk deel / Fair share, Precisie / Accuracy)");
  ok(!Object.values(V.VD_WORDS.en.head).concat(Object.values(V.VD_WORDS.nl.head)).some((t) => /\d/.test(t)), "words: no number in a headline (numbers are facts)");
  console.log(`unit: ${checks} checks, ${fails} failed`);
  if (!port) { console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0); }

  // ── 2. the UI ──
  const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
  const files = [...["r1", "r2"].map((f) => path.join(__dirname, "fixtures/post199", `${f}.json`)), ...fs.readdirSync(path.join(__dirname, "fixtures/board2010")).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(__dirname, "fixtures/board2010", f)), ...(process.env.FILES ? process.env.FILES.split(",").filter(Boolean) : [])];
  const VIEWS = [{ w: 360, h: 780, lang: "nl", pal: "light" }, { w: 412, h: 923, lang: "en", pal: "night" }], dist = {};
  const b = await chromium.launch();
  for (const f of files) {
    const tag = path.basename(f).replace(/\.json(\.gz)?$/, "");
    const j = f.endsWith(".gz") ? JSON.parse(zlib.gunzipSync(fs.readFileSync(f))) : JSON.parse(fs.readFileSync(f, "utf8")); const { meta, format, v, calib, ...rec } = j;
    for (const vw of VIEWS) {
      const k = `${tag} ${vw.lang} ${vw.w}`;
      const ctx = await b.newContext({ viewport: { width: vw.w, height: vw.h }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: vw.lang === "nl" ? "nl-NL" : "en-US" });
      const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
      await page.addInitScript(({ l, p }) => { try { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.intro", "done"); } catch (_) {} }, { l: vw.lang, p: vw.pal });
      try {
        await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
        await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
        await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(400); await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 45000 });
        let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await page.evaluate(() => !!window.__colonistGame._ldReady?.()); if (!ready) await sleep(300); }
        await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "overview"; g._rvDrawReview(); }); await page.waitForSelector(".px-verdict", { timeout: 30000 }); await sleep(500);
        const r = await page.evaluate(() => {
          const g = window.__colonistGame, PF = window.__postFacts, me = g._rvPid, el = document.querySelector(".px-verdict .px-vd"); if (!el) return { none: true };
          const lines = (e) => { const rg = document.createRange(); rg.selectNodeContents(e); const t = []; for (const q of rg.getClientRects()) { const y = Math.round(q.top); if (q.width > 1 && !t.some((x) => Math.abs(x - y) < 5)) t.push(y); } return t.length; };
          const facts = [...el.querySelectorAll("[data-fact]")].map((e) => ({ k: e.dataset.fact, txt: e.textContent.trim(), want: PF.text(e.dataset.fact) }));
          const untagged = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement.closest("[data-fact]")) continue; if (/\d/.test(n.nodeValue)) untagged.push(n.nodeValue.trim()); }
          const card = document.querySelector(".px-verdict"), cr = card.getBoundingClientRect(), er = el.getBoundingClientRect();
          return { kind: el.dataset.vd, head: el.querySelector(".px-vdh").innerText, line: el.querySelector(".px-vdl").innerText, hl: lines(el.querySelector(".px-vdh")), ll: lines(el.querySelector(".px-vdl")), facts, untagged,
            thin: (PF.fact(`scored:${me}`)?.value ?? 99) < 5, over: document.documentElement.scrollWidth > innerWidth + 1 || er.right > cr.right + 0.5 || el.scrollWidth > el.clientWidth + 1, me, won: g.winner?.id === me,
            v: Object.fromEntries(["fair", "vd.after", "vd.peak", "luck", "lkSeat", "moveCost", "acc"].map((x) => [x, PF.fact(`${x}:${me}`)?.value ?? null])) };
        });
        if (r.none) { ok(false, `${k}: the verdict card has the why-verdict block`); await ctx.close(); continue; }
        if (vw.lang === "en") (dist[r.kind] ||= []).push(tag);
        ok(r.head && r.line, `${k}: headline and line render`, r);
        ok(r.facts.length >= 3 && r.facts.every((x) => x.want != null && x.txt === x.want), `${k}: every number of the line is a fact equal to the store`, r.facts);
        ok(!r.untagged.length, `${k}: no number outside a fact`, r.untagged);
        ok((r.thin || r.facts.some((x) => /^moveCost:/.test(x.k))) && (r.v.luck == null || r.facts.some((x) => /^luck:/.test(x.k))), `${k}: the line names the rule's facts (moves, luck)`, r.facts.map((x) => x.k));
        { const kd = r.kind.replace("!", ""), V2 = W({ won: r.won, n: 0, fair: r.v.fair, after: r.v["vd.after"], peak: r.v["vd.peak"], luck: r.v.luck, seat: r.v.lkSeat, moves: r.v.moveCost, acc: r.v.acc });
          if (!["close", "outplayed"].includes(kd) && V2 && !["close", "outplayed"].includes(V2.kind)) ok(V2.kind === kd, `${k}: the shown bucket is the rule's bucket on the store's numbers`, { shown: r.kind, rule: V2.kind }); }
        if (vw.lang === "nl") ok(!/\b(the|your|you|luck|moves|win chance|fair share|won|lost|bad|despite|played|game|from|with|by|after)\b/i.test(`${r.head} ${r.line}`), `${k}: NL has no English`, `${r.head} | ${r.line}`);
        else ok(!/\b(je|jij|winkans|geluk|zetten|eerlijk|deel|gewonnen|verloren|pech|mazzel|na de|kansloos)\b/i.test(`${r.head} ${r.line}`), `${k}: EN has no Dutch`, `${r.head} | ${r.line}`);
        ok(!r.over, `${k}: no overflow`);
        ok(r.hl === 1 && r.ll <= 2, `${k}: headline one line, supporting line at most two`, { hl: r.hl, ll: r.ll, head: r.head, line: r.line });
        if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.locator(".px-verdict").first().screenshot({ path: path.join(process.env.SHOTS, `${tag}-${r.kind.replace("!", "-blunt")}-${vw.lang}-${vw.w}-${vw.pal}.png`) }); }
        // the AI tab opens with the same block
        await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "ai"; g._rvDrawReview(); });
        await page.waitForFunction(() => !document.querySelector(".rv .ap-sk") && document.querySelector(".rv .ap[data-pg]"), null, { timeout: 120000 }).catch(() => {}); await sleep(500);
        const ai = await page.evaluate(() => { const ap = document.querySelector(".rv .ap[data-pg]"), el = ap?.querySelector(".px-vd"); return { has: !!el, first: ap?.firstElementChild === el, kind: el?.dataset.vd, txt: el?.innerText.replace(/\s+/g, " "), facts: [...(el?.querySelectorAll("[data-fact]") || [])].every((e) => window.__postFacts.text(e.dataset.fact) === e.textContent.trim()) }; });
        ok(ai.has && ai.first && ai.kind === r.kind && ai.facts, `${k}: the AI tab opens with the same verdict`, ai);
        ok(!errs.length, `${k}: no page errors`, errs.slice(0, 2));
        console.log(`${k}: ${r.kind}  "${r.head}" — ${r.line}`);
      } catch (e) { ok(false, `${k}: ran`, String(e).slice(0, 200)); }
      await ctx.close();
    }
  }
  await b.close();
  console.log("distribution (EN):", Object.entries(dist).map(([kk, l]) => `${kk} ${l.length}`).join(", "));
  console.log(`${checks} checks`); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
