// w43 THE START TAB ON ONE SCALE (src/review/setup-line.js anchor, src/post-facts.js setupFacts, src/post-tabs.js setupLineCard / pickCard, src/post-board.js startBoard).
//   node tests/start2043.js PORT        (server: node tests/serve.mjs ROOT PORT)     env CALIB=n: only the first n calibration games · VERBOSE=1
// Live v2.0.42: "after the start 23% (before picks 15%)" next to a best first option of 49%, pick 2 at 19%, pick badges -25 and -16. The "before" was the first set-up decision's
// best-play world (another seat's), so it could not be matched with anything on the Start tab. Now every "before" is the ANCHOR: the win chance right before the seat's FIRST pick,
// by that pick's own check (= its best option, 1a), and
//     anchor + your picks (the badges) + the rest (the others' later picks + the re-measuring) = after the set-up        EXACTLY, in every seat view.
// Games: tests/fixtures/post199 r1, r2 and the 37 calibration games (tests/evals/calib199): every seat through the post-game model (modelOf) = 156 seat views.
//   1. the equation and its parts are facts that add up exactly; the anchor = the first pick's best option; each pick's "right after your pick" = its win; the badges = startCost
//      = su.mine; each other spot's difference = its win chance - your pick's (the best spot's = the pick's gap)
//   2. the mismatch metrics of the w43 report drop as predicted: best option > before + 15 (was 34% of the views with the old prior; predicted ~1%), |badges - (after - before)|
//      >= 20 (was 26%; predicted 0) and >= 10 (was 58%; predicted ~17%)
//   3. the screens of r1 (first picker) and r2 (not the first picker), EN and NL: the Start box chips are the differences, the summary card shows the anchor, each pick, the rest, the
//      equation and the after row (a separate moment), every number a fact equal to the store; the verdict line says "before your picks: X" with the anchor
//   4. w44 the split card on top of the Start tab: the seat line (anchor vs fair share, seat = anchor - fair) is context; anchor + your choices (= startCost = the Start
//      choice row) + the others between + the rest = after the set-up EXACTLY; every number a fact; fits; NL translated
const path = require("path"), fs = require("fs"), zlib = require("zlib");
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
const port = +process.argv[2] || 8795, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) fails += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const cdir = path.join(__dirname, "evals/calib199"), nCal = process.env.CALIB != null ? +process.env.CALIB : 1e9;
const files = [...["r1", "r2"].map((f) => ({ f: path.join(__dirname, "fixtures/post199", `${f}.json`), ui: true })), ...fs.readdirSync(cdir).filter((f) => f.endsWith(".json.gz")).sort().slice(0, nCal).map((f) => ({ f: path.join(cdir, f), ui: false }))];

// in the page: every seat's numbers, from the store of that seat's model
const SEATS = async () => {
  const g = window.__colonistGame, PM = await import("/src/post-model.js"), SL = await import("/src/review/setup-line.js"), out = [];
  const chain = SL.setupChain(g._rv.revs, g._rv.recs, g.players.length);
  for (let q = 0; q < g.players.length; q++) {
    const m = PM.modelOf(g, q); if (!m) { out.push({ q, none: true }); continue; }
    const X = m.F, v = (r) => (X.has(r) ? X.v(r) : null), L = m.su;
    const picks = (m.start?.picks || []).map((p) => ({ n: p.n, win: v(`pick${p.n}.win`), best: v(`pick${p.n}.best`), cost: v(`pick${p.n}.cost`), gp: p.gp, sl: (p.shortlist || []).map((c, k) => ({ played: !!c.played, best: !!c.best, win: c.win, dv: v(`sl${p.n}.${k}.dv`) })) }));
    const own = L ? L.picks.filter((p) => p.pid === q).map((p) => ({ j: p.j, a: v(`su.p.${p.j}.a`), b: v(`su.p.${p.j}.b`), gp: v(`su.p.${p.j}.gp`) })) : [];
    const old = chain ? SL.setupLineOf(chain, q).prior : null; // the pre-w43 "before picks" (the first decision's world), for the metrics only
    out.push({ q, n: g.players.length, picks, own, early: L?.early ?? null, anchor: v("su.anchor"), after: v("su.after"), mine: v("su.mine"), rest: v("su.rest"), oth: v("su.oth"), jn: v("su.jn"), btw: v("su.btw"), rst: v("su.rst"), nb: v("su.nb"), start: v("su.start"), startCost: v("startCost"), wf1: v("wf.run.1"), old });
  }
  return out;
};

(async () => {
  const b = await chromium.launch(); const views = [];
  for (const { f, ui } of files) {
    const tag = path.basename(f).replace(/\.json(\.gz)?$/, "");
    const j = f.endsWith(".gz") ? JSON.parse(zlib.gunzipSync(fs.readFileSync(f))) : JSON.parse(fs.readFileSync(f, "utf8")); const { meta, format, v, calib, ...rec } = j;
    for (const lang of ui ? ["en", "nl"] : ["en"]) {
      const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
      const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
      await page.addInitScript((l) => { try { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); } catch (_) {} }, lang);
      const k = `${tag.slice(0, 32)} ${lang}`;
      try {
        await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
        await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
        await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 90000 });
        for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!window.__colonistGame._ldReady?.())) break; await sleep(300); }
        if (lang === "en") {
          const S = await page.evaluate(SEATS);
          for (const s of S) {
            if (s.none || s.anchor == null) { ok(false, `${k} seat ${s.q}: the set-up line exists`, s); continue; }
            const kk = `${k} seat ${s.q}`; views.push({ ...s, tag });
            ok(s.after != null && s.anchor + s.mine + s.rest === s.after, `${kk}: anchor + picks + rest = after, exactly`, [s.anchor, s.mine, s.rest, s.after]);
            ok(s.rest === s.oth + s.jn && s.start === s.after - s.anchor, `${kk}: rest = the others' later picks + re-measuring; start part = after - anchor`, [s.rest, s.oth, s.jn, s.start]);
            ok(s.rst === s.rest - s.btw && s.anchor + s.mine + s.btw + s.rst === s.after, `${kk}: w43b the card's sum: anchor + picks + the others between your picks + the rest = after, exactly`, [s.anchor, s.mine, s.btw, s.rst, s.after]);
            ok(s.own.length === 2 && s.nb === s.own[1].j - s.own[0].j - 1 && (s.nb > 0 || s.btw === 0), `${kk}: w43b "between your picks" counts exactly the picks between your two picks (${s.nb})`, [s.own.map((p) => p.j), s.nb, s.btw]);
            ok(s.mine === s.startCost && s.picks.reduce((a, p) => a + p.cost, 0) === s.mine && s.own.reduce((a, p) => a + p.gp, 0) === s.mine, `${kk}: the pick badges add up to your picks = startCost`, [s.picks.map((p) => p.cost), s.mine, s.startCost]);
            ok(s.picks.length === s.own.length && s.picks.every((p, i) => p.win === s.own[i].a && p.best === s.own[i].b && p.cost === s.own[i].gp), `${kk}: each pick's "right after your pick" and best spot are the line's own points`, [s.picks, s.own]);
            ok(s.anchor === s.picks[0].best, `${kk}: the anchor is the first pick's best option (1a)`, [s.anchor, s.picks[0].best]);
            ok(s.wf1 == null || s.wf1 === s.anchor, `${kk}: the waterfall starts at the anchor`, [s.wf1, s.anchor]);
            ok(s.picks.every((p) => p.sl.every((c) => c.played ? c.dv == null : c.dv === c.win - p.win) && p.sl.filter((c) => c.best && !c.played).every((c) => c.dv === -p.cost)), `${kk}: every other spot = its win chance minus your pick's (the best spot: the pick's gap)`, s.picks.map((p) => p.sl));
          }
        }
        if (ui) { // the screens
          await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "start"; g._rvDrawReview(); }); await sleep(1200);
          const U = await page.evaluate(() => {
            const PF = window.__postFacts, me = window.__colonistGame._rvPid, c = document.querySelector(".px-sucard[data-su='1']"), sb = document.querySelector("[data-sbcard]"); if (!c || !sb) return null;
            const facts = (el) => [...el.querySelectorAll("[data-fact]")].filter((e) => !e.parentElement.closest("[data-fact]")).map((e) => ({ k: e.dataset.fact, txt: e.textContent.replace(/[▲▼]/g, "").trim(), want: e.dataset.fact.split(" ").map((r) => PF.text(r)), ph: e.classList.contains("px-ph") }));
            const chips = [...sb.querySelectorAll(".sb-c:not(.me) .sb-dv [data-fact]")].map((e) => e.dataset.fact), own = [...sb.querySelectorAll(".sb-c.me [data-fact]")].map((e) => e.dataset.fact);
            const btw = c.querySelector("[data-sur=btw]"), rst = c.querySelector("[data-sur=rest]"), eq = c.querySelector("[data-sur=eq]"), aft = c.querySelector("[data-sur=after]"), anc = c.querySelector("[data-sur=anchor]");
            const vd = document.querySelector(".px-verdict .px-vdl");
            return { facts: [...facts(c), ...facts(sb)], chips, own, eqKeys: eq?.querySelector("[data-fact]")?.dataset.fact || "", eqTxt: eq?.innerText || "", after: !!aft && aft.querySelector(".px-n")?.dataset.fact === `su.after:${me}`, anchor: anc?.querySelector(".px-n")?.dataset.fact === `su.anchor:${me}`, anchorSub: anc?.querySelector("small")?.innerText || "",
              picks: c.querySelectorAll("[data-sur=pick]").length, early: PF.fact(`su.early:${me}`)?.value, rows: [...document.querySelectorAll(".px-pickc .px-sl")].map((r) => ({ me: r.classList.contains("me"), dv: r.querySelector(".px-sdv")?.dataset.fact || null, w: r.querySelector(".px-slw")?.dataset.fact || null })), over: document.documentElement.scrollWidth > innerWidth + 1, me,
              btw: btw ? btw.querySelector(":scope > .px-d, :scope > [data-fact]")?.dataset.fact || "?" : null, nb: PF.fact(`su.nb:${me}`)?.value, rst: rst ? [...rst.querySelectorAll(":scope > [data-fact]")].map((e) => e.dataset.fact) : null, info: !!rst?.querySelector("details.su-inf > summary") && (rst.querySelector("details.su-inf > p")?.textContent || "").length > 40, cardTxt: c.innerText + " " + (rst?.querySelector("details.su-inf > p")?.textContent || "") };
          });
          ok(!!U, `${k}: the Start tab has the Start box and the summary card`);
          // a single number shows exactly its fact; a phrase (px-ph) contains each of its facts' numbers (bare: the same digits without the % sign)
          const good = (x) => (x.ph ? x.want.every((w) => w != null && x.txt.includes(w.replace(/%$/, ""))) : x.want.length === 1 && x.txt === x.want[0]);
          if (U) {
            ok(U.facts.length > 8 && U.facts.every(good), `${k}: every number on the Start box and the summary card is a fact equal to the store`, U.facts.filter((x) => !good(x)));
            ok(U.chips.length >= 2 && U.chips.every((x) => /^sl\d\.\d\.dv:/.test(x)) && U.own.every((x) => /^pick\d\.win:/.test(x)), `${k}: the Start box chips are the differences with your pick, your own chip its win chance`, [U.chips, U.own]);
            ok(["su.anchor", "su.mine", "su.rst", "su.after"].every((id) => U.eqKeys.includes(`${id}:${U.me}`)) && U.eqKeys.includes(`su.btw:${U.me}`) === U.nb > 0 && U.anchor && U.after && U.picks === 2, `${k}: the summary: anchor, each pick, [the others between your picks], the rest, the equation, then after the set-up as its own row`, U);
            ok((U.nb > 0) === (U.btw != null) && (U.btw == null || U.btw === `su.btw:${U.me}`), `${k}: w43b the others' picks get their own line only when they fell between your picks (${U.nb})`, [U.nb, U.btw]);
            ok(U.rst && U.rst.length === 1 && U.rst[0] === `su.rst:${U.me}` && U.info, `${k}: w43b one "rest" line (su.rst) with an (i) that explains it`, [U.rst, U.info]);
            ok(!/re-measur|opnieuw meten|re-meten/i.test(U.cardTxt.replace(/\(i\)/, "")) , `${k}: w43b no "re-measuring" line in the summary card`, U.cardTxt.match(/.{0,40}(re-measur|opnieuw meten).{0,40}/i)?.[0]);
            ok(U.early > 0 ? /already in it|zitten er al in/.test(U.anchorSub) : !/already in it|zitten er al in/.test(U.anchorSub), `${k}: the anchor says the earlier picks are in it exactly when there were picks before yours (${U.early})`, U.anchorSub);
            ok(U.rows.length >= 3 && U.rows.every((r) => (r.me ? !r.dv : /^sl\d\.\d\.dv:/.test(r.dv)) && /^(pick|sl)\d/.test(r.w || "")), `${k}: the Top 5 rows: the difference on top, the win chance under it`, U.rows);
            ok(!U.over, `${k}: no sideways scroll`);
            if (lang === "nl") ok(!/\b(before|your|picks?|rest of|after the|right after|game line)\b/i.test(U.eqTxt + " " + U.anchorSub), `${k}: NL has no English in the summary`, [U.eqTxt, U.anchorSub]);
          }
          // w44: the split card at the top of the Start tab: seat (context) vs choices; anchor + choices + between + rest = after, exactly
          const SP = await page.evaluate(() => {
            const PF = window.__postFacts, me = window.__colonistGame._rvPid, c = document.querySelector("[data-susplit]"); if (!c) return null;
            const first = [...(c.parentElement?.children || [])].find((e) => e.matches("section, .rv-card"));
            const key = (s) => c.querySelector(`[data-sus=${s}] [data-fact]`)?.dataset.fact || null, val = (r) => (r ? PF.fact(r.includes(":") ? r : `${r}:${me}`)?.value : null);
            const rows = [...c.querySelectorAll(".px-sur")].map((r) => r.dataset.sus), keys = Object.fromEntries(["anchor", "choice", "btw", "rest", "after"].map((s) => [s, key(s)]));
            const ctx = c.querySelector("[data-sus=seat]"), ctxKeys = (ctx?.querySelector("[data-fact]")?.dataset.fact || "").split(" ");
            const nums = [...c.querySelectorAll(".px-sur, [data-sus=seat]")].map((r) => { const t = r.cloneNode(true); t.querySelectorAll("[data-fact], details").forEach((e) => e.remove()); return t.textContent; }).join(" ");
            return { me, first: first === c, rows, keys, v: Object.fromEntries(Object.entries(keys).map(([s, r]) => [s, val(r)])), sc: val("startCost"), mine: val("su.mine"), anchor: val("su.anchor"), fair: val("su.fair"), seat: val("su.seat"),
              ctxKeys, ctxInSum: !!ctx?.closest(".px-sur"), loose: (nums.match(/[+−-]?\d+%?/g) || []), txt: c.innerText, over: c.scrollWidth > c.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1 };
          });
          ok(!!SP && SP.first, `${k}: w44 the split card is the first card of the Start tab`, SP && SP.first);
          if (SP) {
            const v = SP.v, sum = v.anchor + v.choice + (v.btw || 0) + v.rest;
            ok(SP.rows.join() === ["anchor", "choice", ...(SP.keys.btw ? ["btw"] : []), "rest", "after"].join() && Object.entries(SP.keys).every(([s, r]) => s === "btw" ? (r == null) === (v.btw == null) : !!r), `${k}: w44 rows: before your first pick, your choices, [the others between], the rest, = after`, SP.rows);
            ok(sum === v.after, `${k}: w44 the split adds up exactly: ${v.anchor} + ${v.choice} + ${v.btw || 0} + ${v.rest} = ${v.after}`, SP.v);
            ok(v.choice === SP.sc && v.choice === SP.mine, `${k}: w44 "your choices" is the Start choice number (startCost = su.mine)`, [v.choice, SP.sc, SP.mine]);
            ok(!SP.ctxInSum && ["su.anchor", "su.fair", "su.seat"].every((id) => SP.ctxKeys.includes(`${id}:${SP.me}`)) && SP.seat === SP.anchor - SP.fair, `${k}: w44 the seat line is context (not a row of the sum): seat effect = anchor − fair share (${SP.anchor} − ${SP.fair} = ${SP.seat})`, SP);
            ok(!SP.loose.length, `${k}: w44 every number on the split card is a fact`, SP.loose);
            ok(!SP.over, `${k}: w44 the split card fits (no sideways scroll)`);
            if (lang === "nl") ok(!/\b(Seat|board|before|your|choices|picks?|after|fair share)\b/i.test(SP.txt.replace(/\(i\)/, "")), `${k}: w44 NL split card has no English`, SP.txt);
          }
          await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "overview"; g._rvDrawReview(); }); await sleep(900);
          const V = await page.evaluate(() => { const me = window.__colonistGame._rvPid, l = document.querySelector(".px-verdict .px-vdl"); return l ? { txt: l.innerText, keys: [...l.querySelectorAll("[data-fact]")].map((e) => e.dataset.fact), me } : null; });
          if (V && V.keys.some((x) => x.startsWith("vd.after:"))) ok(V.keys.includes(`su.anchor:${V.me}`) && /before your picks: |vooraf: /.test(V.txt), `${k}: the verdict line reads the start against the anchor ("before your picks: X")`, V);
        }
        ok(!errs.length, `${k}: no console errors`, errs.slice(0, 3));
      } catch (e) { ok(false, `${k}: ${e.message}`); }
      await ctx.close();
    }
  }
  await b.close();
  // ── the mismatch metrics (w43 report): before = the old prior vs the anchor ──
  const N = views.length, pc = (n) => `${n}/${N} (${Math.round((100 * n) / Math.max(1, N))}%)`;
  const M = (before) => ({ best15: views.filter((s) => Math.max(...s.picks.map((p) => Math.max(...p.sl.map((c) => c.win ?? -1)))) > before(s) + 15).length, bad10: views.filter((s) => Math.abs(s.mine - (s.after - before(s))) >= 10).length, bad20: views.filter((s) => Math.abs(s.mine - (s.after - before(s))) >= 20).length });
  const o = M((s) => s.old), n = M((s) => s.anchor);
  console.log(`seat views ${N}: best option > before + 15: ${pc(o.best15)} -> ${pc(n.best15)} · |badges - (after - before)| >= 10: ${pc(o.bad10)} -> ${pc(n.bad10)} · >= 20: ${pc(o.bad20)} -> ${pc(n.bad20)}`);
  if (process.env.CALIB == null) ok(N === 156, "all 156 seat views of the 39 games were measured", N);
  ok(n.best15 <= Math.ceil(0.02 * N) && n.best15 < o.best15, "metric: best option > before + 15 drops to about 1% (predicted 1/156)", [o.best15, n.best15]);
  ok(n.bad20 === 0 && n.bad20 < Math.max(1, o.bad20), "metric: |badges - (after - before)| >= 20 drops to 0 (predicted 0)", [o.bad20, n.bad20]);
  ok(n.bad10 <= Math.ceil(0.2 * N) && n.bad10 < o.bad10, "metric: |badges - (after - before)| >= 10 drops to under 20% (predicted 17%)", [o.bad10, n.bad10]);
  console.log(`${checks} checks, ${fails} failed`); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
