// v2.0.42 AI tab / Overview fixes (review findings b, c, e):
//   b. the AI tab's luck card ("Jij had +1% winkans door toeval") shows only when YOUR luck is big, not when any player's is (src/review/ai-page.js)
//   c. the AI tab's "dec" card uses the Overview's kind of the move (coach-rules kindOfDecision): never "a better move" where the Overview row says "Close call" / "Nipte keuze"
//   e. the Overview result line ("Blaauw won 10–5") never breaks inside the score at 360 px (src/post-ui.js resultLine), and the card does not overflow (4 and 5 players)
//   node tests/aifix2042.js PORT        (server: node tests/serve.mjs ROOT PORT)   PORT omitted: only the unit tests.
const path = require("path"), fs = require("fs");
const ROOT = path.join(__dirname, ".."), port = +process.argv[2] || 0, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); } };

(async () => {
  const P = await import(path.join(ROOT, "src/review/ai-page.js")), C = await import(path.join(ROOT, "src/review/coach-rules.js")), { rehydrate } = require("./evals/fx.js");
  const F = JSON.parse(fs.readFileSync(path.join(__dirname, "evals/fixtures/mwb26snvis5o.json"), "utf8"));
  const page = (o = {}) => { const fx = rehydrate(JSON.parse(JSON.stringify(F))); Object.assign(fx, o); return P.recipePage(fx).widgets.map((w) => w.id); };
  const luck = (tot) => ({ tot, rows: tot.map(() => ({ dice: 0, steal: 0, draw: 0, seat: 0 })), dominant: false });
  const me = F.me, others = (v, mine) => F.keys.map((_, q) => (q === me ? mine : v));
  // ── b. the luck card follows the reviewed player's own luck ──
  ok(!page({ luck: luck(others(23, 1)) }).includes("luck"), "b: your luck +1% while a rival had +23%: no luck card (its title is about you)");
  ok(!page({ luck: luck(others(-30, P.LUCK_CARD - 1)) }).includes("luck"), `b: your luck just below ${P.LUCK_CARD}: no luck card`);
  ok(page({ luck: luck(others(0, P.LUCK_CARD)) }).includes("luck") && page({ luck: luck(others(0, -P.LUCK_CARD)) }).includes("luck"), `b: your luck at ±${P.LUCK_CARD}: the luck card, also when nobody else had luck`);
  // ── c. the decision card shows only a move the Overview calls weaker (could / err), never a close call ──
  const dec = (o) => ({ turn: 13, seat: me, gap: 4, vc: "lean", played: "End turn", best: "City", playedWin: 30, bestWin: 34, pos: false, ...o });
  ok(P.DEC_KINDS.join() === "could,err", "c: the card's kinds are the Overview's weaker kinds", P.DEC_KINDS);
  ok(!page({ decs: [dec({ kind: "close" })] }).includes("dec"), "c: fixture r1 turn 13 (lean, 4%; the Overview row says Nipte keuze): no decision card");
  ok(!page({ decs: [dec({ kind: "close", gap: 9, vc: "clear" })] }).includes("dec"), "c: a close call stays out whatever its gap");
  ok(page({ decs: [dec({ kind: "could", vc: "clear" })] }).includes("dec") && page({ decs: [dec({ kind: "err", gap: 8, vc: "clear" })] }).includes("dec"), "c: Could be better and a real error get the card");
  ok(!page({ decs: [dec({ kind: "out", gap: 12, vc: "clear" })] }).includes("dec") && !page({ decs: [dec({ kind: "start", gap: 12, vc: "clear" })] }).includes("dec"), "c: an out-of-scope move or a start pick gets no card (the Overview does not list them as weaker moves)");
  { const two = P.recipePage(Object.assign(rehydrate(JSON.parse(JSON.stringify(F))), { decs: [dec({ turn: 5, gap: 9, kind: "close" }), dec({ turn: 11, gap: 4, kind: "could", vc: "clear" })] })).widgets.find((w) => w.id === "dec");
    ok(two && JSON.stringify(two.title).includes('"turn.11"'), "c: the costliest WEAKER move is shown, not a costlier close call", two && two.title); }
  // the kind is the Overview's own: kindOfDecision on decide()-shaped decisions (the same function the rows' words read)
  const D = (o) => ({ k: "end", cls: "lean", gp: 4, vc: "lean", x: { label: "End turn", best: { label: "City" } }, ...o });
  ok(C.kindOfDecision(D()) === "close" && C.kindOfDecision(D({ cls: "could", vc: "clear" })) === "err" && C.kindOfDecision(D({ cls: "could", vc: "lean" })) === "could", "c: kindOfDecision: lean = close call, a clear could = real error, a slight could = could be better");
  { const src = fs.readFileSync(path.join(ROOT, "src/review/ai-index.js"), "utf8"); ok(/kind: kindOfDecision\(e\.d\)/.test(src), "c: fx.decs carry the Overview's kind (ai-index.js)"); }
  console.log(`unit: ${checks} checks, ${fails} failed`);
  if (!port) { console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0); }

  // ── UI: r1 / r2 (4 players) and board2010/six (5 players) at 360x780, NL light ──
  const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
  const b = await chromium.launch();
  for (const fix of ["post199/r1", "post199/r2", "board2010/six"]) {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", fix + ".json"), "utf8")), { meta, format, v, calib, ...rec } = j;
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "nl-NL", colorScheme: "light" });
    const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.route("**/api/**", (r) => r.fulfill({ status: 503, body: "" })); // the recipes page, never a model
    await page.addInitScript(() => { for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_review_auto: "off", colonist_lang: "nl", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": "light", "colonist.paletteAuto": "off", "colonist.chipHint": "1" })) localStorage.setItem(k, v); });
    try {
      await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 90000 });
      await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(400); await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 120000 });
      let rd = false; for (let i = 0; i < 200 && !rd; i++) { rd = await page.evaluate(() => !!window.__colonistGame._ldReady?.() && !window.__colonistGame._ldSettling?.()); if (!rd) await sleep(300); }
      await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "overview"; g._rvDrawReview(); }); await page.waitForSelector(".px-verdict .px-vh b", { timeout: 30000 }); await sleep(1500);
      // e. the score on one line, inside the card
      const ov = await page.evaluate(() => {
        const head = document.querySelector(".px-verdict .px-vh b"), sc = head.querySelector(".px-score"), card = document.querySelector(".px-verdict");
        const lines = (el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top))).size; };
        const cr = card.getBoundingClientRect(), sr = sc?.getBoundingClientRect();
        return { txt: head.innerText.replace(/\s+/g, " "), score: sc?.innerText, scoreLines: sc ? lines(sc) : null, nowrap: sc ? getComputedStyle(sc).whiteSpace : null, inside: !!sr && sr.right <= cr.right + 0.5 && sr.left >= cr.left - 0.5,
          cardOver: card.scrollWidth > card.clientWidth + 1, pageOver: document.documentElement.scrollWidth > innerWidth + 1, n: window.__colonistGame.players.length };
      });
      ok(ov.score && /^\d+\s?–\s?\d+$/.test(ov.score) && ov.nowrap === "nowrap" && ov.scoreLines === 1, `${fix}: e: the score "${ov.score}" sits on one line (${ov.txt})`, ov);
      ok(ov.inside && !ov.cardOver && !ov.pageOver, `${fix}: e: no overflow of the card or the page at 360 px (${ov.n} players)`, ov);
      // b + c on the AI tab, against the Overview's own row kinds
      for (let i = 0, up = false; i < 4 && !up; i++) { // (a loaded machine: draw the tab again until its cards are there)
        await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "ai"; g._rvDrawReview(); });
        up = await page.waitForFunction(() => !document.querySelector(".rv .ap-sk") && document.querySelectorAll(".rv .ap[data-pg] .ap-c[data-pgc]").length >= 2, null, { timeout: 45000 }).then(() => true, () => false);
      }
      await sleep(1200);
      const ai = await page.evaluate(async () => {
        const g = window.__colonistGame, fx = g._pgState().fx, C = await import("./src/review/coach-rules.js");
        const ids = [...document.querySelectorAll(".rv .ap-c")].map((c) => c.dataset.pgc), decTitle = document.querySelector('.rv .ap-c[data-pgc="dec"] .ap-ti')?.innerText || null;
        const t = decTitle ? +(/(?:beurt|turn)\s+(\d+)/i.exec(decTitle) || [])[1] : null, d = t != null ? fx.decs.find((x) => x.turn === t) : null;
        return { ids, decTitle, decKind: d ? C.kindOfDecision(d.e.d) : null, storedKind: d?.kind ?? null, all: fx.decs.map((x) => ({ t: x.turn, kind: x.kind, ovKind: C.kindOfDecision(x.e.d), gap: x.gap })), myLuck: fx.luck?.tot[fx.me] ?? null, luckTitle: document.querySelector('.rv .ap-c[data-pgc="luck"] .ap-ti')?.innerText || null };
      });
      ok(ai.all.every((x) => x.kind === x.ovKind), `${fix}: c: every decision of the AI tab carries the Overview's kind`, ai.all);
      ok(!ai.decTitle || ["could", "err"].includes(ai.decKind), `${fix}: c: the decision card is a move the Overview calls weaker (never a close call)`, ai);
      ok(ai.ids.includes("dec") === ai.all.some((x) => ["could", "err"].includes(x.ovKind)), `${fix}: c: a card exactly when the Overview has a weaker move`, ai);
      if (fix === "post199/r1") ok(!ai.ids.includes("dec") && ai.all.some((x) => x.t === 13 && x.ovKind === "close"), "r1: c: turn 13 is a close call on the Overview, so no decision card", ai);
      ok(ai.myLuck == null || ai.ids.includes("luck") === Math.abs(ai.myLuck) >= 5, `${fix}: b: the luck card follows your own luck (${ai.myLuck})`, ai);
      if (fix === "post199/r1") ok(!ai.ids.includes("luck"), "r1: b: your luck +1% (a rival +23%): no \"Jij had +1% winkans door toeval\" card", ai);
      ok(!errs.length, `${fix}: no page errors`, errs.slice(0, 2));
      console.log(`${fix}: score ${ov.score} · AI cards ${ai.ids.join(",")} · your luck ${ai.myLuck}`);
    } catch (e) { ok(false, `${fix}: ran`, String(e).slice(0, 300)); }
    await ctx.close();
  }
  await b.close();
  console.log(`${checks} checks, ${fails} failed`); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
