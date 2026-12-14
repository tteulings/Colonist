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
    out.push({ q, n: g.players.length, picks, own, early: L?.early ?? null, anchor: v("su.anchor"), after: v("su.after"), mine: v("su.mine"), rest: v("su.rest"), oth: v("su.oth"), jn: v("su.jn"), btw: v("su.btw"), rst: v("su.rst"), nb: v("su.nb"), start: v("su.start"), startCost: v("startCost"), j2: v("su.j2"), rx: v("su.rx"), jn2: L?.picks.filter((p) => p.pid === q)[1]?.jn ?? null, wf1: v("wf.run.1"), old });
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
            ok(s.j2 === s.jn2 && s.j2 + s.rx === s.rest && s.anchor + s.mine + s.j2 + s.rx === s.after, `${kk}: w45 the rest = the re-check at your pick 2 (its junction) + the others and drift, exactly`, [s.j2, s.jn2, s.rx, s.rest]);
            ok(s.own.length === 2 && s.nb === s.own[1].j - s.own[0].j - 1 && (s.nb > 0 || s.btw === 0), `${kk}: w43b "between your picks" counts exactly the picks between your two picks (${s.nb})`, [s.own.map((p) => p.j), s.nb, s.btw]);
            ok(s.mine === s.startCost && s.picks.reduce((a, p) => a + p.cost, 0) === s.mine && s.own.reduce((a, p) => a + p.gp, 0) === s.mine, `${kk}: the pick badges add up to your picks = startCost`, [s.picks.map((p) => p.cost), s.mine, s.startCost]);
            ok(s.picks.length === s.own.length && s.picks.every((p, i) => p.win === s.own[i].a && p.best === s.own[i].b && p.cost === s.own[i].gp), `${kk}: each pick's "right after your pick" and best spot are the line's own points`, [s.picks, s.own]);
            ok(s.anchor === s.picks[0].best, `${kk}: the anchor is the first pick's best option (1a)`, [s.anchor, s.picks[0].best]);
            ok(s.wf1 == null || s.wf1 === s.anchor, `${kk}: the waterfall starts at the anchor`, [s.wf1, s.anchor]);
            ok(s.picks.every((p) => p.sl.every((c) => c.played ? c.dv == null : c.dv === c.win - p.win) && p.sl.filter((c) => c.best && !c.played).every((c) => c.dv === -p.cost)), `${kk}: every other spot = its win chance minus your pick's (the best spot: the pick's gap)`, s.picks.map((p) => p.sl));
          }
        }
        if (ui) { // the screens (w45: the verdict chips on top, the board with one row per pick, the sum folded behind "How does this add up")
          await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "start"; g._pxPick = null; g._pxOpen?.delete("susum"); g._rvDrawReview(); }); await sleep(1200);
          const LOOK = async () => {
            const PF = window.__postFacts, g = window.__colonistGame, me = g._rvPid, CR = await import("/src/review/coach-rules.js"), PU = await import("/src/post-ui.js"), PM = await import("/src/post-model.js"), m = PM.modelOf(g, me);
            const vis = (e) => !!e && !e.closest("[hidden]") && !e.closest("details:not([open]) > p") && e.getClientRects().length > 0;
            const facts = (el) => [...el.querySelectorAll("[data-fact]")].filter((e) => !e.parentElement.closest("[data-fact]")).map((e) => ({ k: e.dataset.fact, txt: e.textContent.replace(/[▲▼]/g, "").trim(), want: e.dataset.fact.split(" ").map((r) => PF.text(r)), wantAbs: e.dataset.fact.split(" ").map((r) => PF.text(r, { abs: true, bare: true })), ph: e.classList.contains("px-ph") }));
            const V = document.querySelector("[data-svd]"), sc = document.querySelector(".rv-scroll"), first = [...(sc?.children || [])].find((e) => e.matches("section, .rv-card"));
            const chips = V ? [...V.querySelectorAll(".svd-c")].map((c) => ({ k: c.dataset.svk, q: c.dataset.svq, icon: c.querySelector(".qi")?.className || "", path: c.querySelector(".qi svg")?.innerHTML || "", fact: c.querySelector("[data-fact]")?.dataset.fact, txt: c.innerText })) : [];
            const pk = (m.start?.picks || []).map((p) => { const d = m.ds.find((x) => x.i === p.i); const as = d ? { ...d, k: "build", x: { ...d.x, label: "Settlement on a spot", best: d.x.best ? { ...d.x.best, label: "Settlement on a spot" } : d.x.best } } : null; return { n: p.n, grade: d ? CR.pickGradeOf(d) : null, table: as ? CR.qualityOf(as) : null, star: d ? CR.pickGradeOf(d) === "good" && CR.starOf(d) : false }; });
            const v = (r) => PF.fact(`${r}:${me}`)?.value ?? null;
            const winVis = pk.map((p) => [...document.querySelectorAll(`[data-fact~="pick${p.n}.win:${me}"]`)].filter((e) => vis(e) && !e.closest("[data-sc]") && !e.closest(".sb-eb")).length); // (w49 R4 the grey empty-board line of the first picker repeats it: the same spot on the empty board) // (w45 the spots chart's bar of the own spot shows the same win chance as one of the ranked spots: a spot, not a pick row; tests/spotchart-w45.js)
            const winSc = pk.map((p) => [...document.querySelectorAll(`[data-sc] .sc-c.own [data-fact~="pick${p.n}.win:${me}"]`)].length);
            const rows = [...document.querySelectorAll("[data-sbcard] .sb-pk")].map((r) => ({ n: +r.dataset.sbp, q: r.querySelector(".sb-r")?.dataset.sbq, icon: r.querySelector(".sb-r .qi")?.className || "", win: r.querySelector(".sb-r [data-fact]")?.dataset.fact, cost: r.querySelector(".sb-cost")?.dataset.fact || null, best: r.querySelector(".sb-bst [data-fact]")?.dataset.fact || null, tog: !!r.querySelector("[data-pxpick]"), det: r.querySelector(".px-pickc")?.hidden }));
            const sum = document.querySelector("[data-su='1']"), tog = sum?.querySelector("[data-pxtog=susum]"), body = sum?.querySelector(".px-fb");
            const suVis = [...document.querySelectorAll("[data-fact^='su.p.'], [data-fact~='su.rx:" + me + "']")].filter(vis).length;
            return { me, n: g.players.length, first: first === V, fp: g._rv.recs.find((r) => r?.k === "setup")?.pid === me, chips, pk, rows, winVis, winSc, seat: v("su.seat"), anchor: v("su.anchor"), fair: v("su.fair"), after: v("su.after"), mine: v("su.mine"), sc: v("startCost"), j2: v("su.j2"), rx: v("su.rx"), rest: v("su.rest"),
              old: { seg: !!document.querySelector(".bd-seg"), split: !!document.querySelector("[data-susplit]"), l2: !!document.querySelector(".px-l2") }, sumClosed: !!tog && tog.getAttribute("aria-expanded") === "false" && !!body?.hidden, suVis,
              sent: V?.querySelector(".svd-s")?.innerText || "", sentFacts: [...(V?.querySelectorAll(".svd-s [data-fact]") || [])].map((e) => e.dataset.fact), vfacts: V ? facts(V) : [], bfacts: facts(document.querySelector("[data-sbcard]")),
              over: document.documentElement.scrollWidth > innerWidth + 1, glyph: Object.fromEntries(Object.keys(PU.QGLYPH).map((q) => { const t = document.createElement("div"); t.innerHTML = PU.qiIcon(q === "star" ? "good" : q, 20, q === "star"); return [q, t.querySelector("svg").innerHTML]; })), txt: V?.innerText || "" };
          };
          const U = await page.evaluate(LOOK);
          const good = (x) => (x.ph ? x.want.every((w, i) => w != null && (x.txt.includes(w.replace(/%$/, "")) || x.txt.includes(x.wantAbs[i]))) : x.want.length === 1 && (x.txt === x.want[0] || x.txt === x.want[0].replace(/%$/, "") || x.txt === x.wantAbs[0]));
          ok(U.first, `${k}: w45 the verdict strip is the first card of the Start tab`);
          ok(!U.old.seg && !U.old.split && !U.old.l2, `${k}: w45 no Start card with Pick tabs, no seat-or-choice split card`, U.old);
          // the chips: seat, each pick, after; the classes are the Move quality classes (icon + colour of the table)
          ok(U.chips.map((c) => c.k).join() === ["seat", ...U.pk.map((p) => `pick${p.n}`), "rest", "after"].join(), `${k}: w45 chips: seat & board, each pick, w49 R5 the rest of the set-up, after set-up`, U.chips.map((c) => c.k));
          const sg = (d) => { const r = Math.round(d); return r >= 10 ? "great" : r >= 3 ? "good" : r <= -10 ? "mistake" : r <= -3 ? "weak" : "none"; };
          const cs = Object.fromEntries(U.chips.map((c) => [c.k, c]));
          ok(cs.seat?.q === sg(U.seat) && cs.seat?.fact === `su.anchor:${U.me}` && U.seat === U.anchor - U.fair, `${k}: w45 the seat chip is the anchor, graded by its distance to the fair share (${U.anchor} - ${U.fair} = ${U.seat}: ${sg(U.seat)})`, [cs.seat, U.seat]);
          ok(cs.after?.q === sg(U.after - U.fair) && cs.after?.fact === `su.after:${U.me}`, `${k}: w45 the after chip is graded like the seat (${U.after} - ${U.fair})`, cs.after);
          ok(U.pk.every((p) => { const c = cs[`pick${p.n}`]; return c && c.q === (p.grade || "none") && c.fact === `pick${p.n}.cost:${U.me}`; }), `${k}: w45 each pick chip carries its pick's grade (pickGradeOf) and cost`, [U.pk, U.chips]);
          ok(U.pk.every((p) => p.grade === p.table), `${k}: w45 a pick's grade is the class the Move quality table gives the same decision as a move (qualityOf)`, U.pk);
          ok(U.chips.every((c) => c.q === "none" ? /\bq-none\b/.test(c.icon) : new RegExp(`\\bqi q-${c.q}\\b`).test(c.icon) && (c.path === U.glyph[c.q] || (c.q === "good" && c.path === U.glyph.star))), `${k}: w45 every chip shows the table's icon (glyph) and class colour of its grade`, U.chips.map((c) => [c.k, c.q, c.icon]));
          ok(U.rows.length === U.pk.length && U.rows.every((r, i) => { const p = U.pk[i]; return r.q === (p.grade || "none") && (r.q === "none" || r.icon.includes(`q-${r.q}`)) && r.win === `pick${p.n}.win:${U.me}`; }), `${k}: w45 one row per pick on the board, with the same class icon as its chip`, U.rows);
          ok(U.rows.every((r) => r.cost == null && (r.best == null || /^(sl\d\.0\.dv|pick\d\.best):/.test(r.best))), `${k}: w49 a row: pick · on your turn: win · best free spot +gap (or "best free spot"); the cost stays on its chip`, U.rows);
          ok(U.winVis.every((c) => c === 1), `${k}: w45 each pick appears once (its win chance shows once on the tab, outside the spots chart)`, U.winVis);
          ok(U.winSc.every((c, i) => c <= (i === 0 && U.fp ? 1 : 0)), `${k}: w49 the chart is the empty board: a pick's turn-time number is on it only for the first picker's pick 1 (the same moment)`, U.winSc);
          ok(U.rows.every((r) => r.tog && r.det === true), `${k}: w45 each pick's details are folded under its row`, U.rows);
          ok(U.sumClosed && U.suVis === 0, `${k}: w45 the sum is folded behind "How does this add up"`, [U.sumClosed, U.suVis]);
          ok([...U.vfacts, ...U.bfacts].length > 6 && [...U.vfacts, ...U.bfacts].every(good), `${k}: w45 every number of the verdict strip and the board rows is a fact equal to the store`, [...U.vfacts, ...U.bfacts].filter((x) => !good(x)));
          ok(!U.sent || U.sent.split(/\s+/).length <= 17, `${k}: w45 the verdict sentence is short (w49 R6: at most 17 words, it now covers the whole chain: the picks and the rest of the set-up)`, U.sent);
          ok(!U.sent || /good picks|goede keuzes/.test(U.sent) || U.sentFacts.join(" ").split(" ")[0] === `su.mine:${U.me}` && U.sentFacts.join(" ").split(" ").every((x) => x === `su.mine:${U.me}` || x === `su.chain:${U.me}`), `${k}: w45 the sentence's cost is the picks added up (su.mine), w49 R6 then the rest of the set-up (su.chain)`, [U.sent, U.sentFacts]);
          ok(!U.over, `${k}: no sideways scroll (folded)`);
          if (lang === "nl") ok(!/\b(Seat|board|After|Pick|picks|cost|points|Strong|Weak|Ordinary)\b/.test(U.txt), `${k}: w45 NL verdict strip has no English`, U.txt);
          // a pick row's Top 5 opens its details in place, only one at a time
          const T = await page.evaluate(async () => { const b = [...document.querySelectorAll("[data-pxpick]")]; if (!b.length) return null; b[0].click(); await new Promise((r) => setTimeout(r, 200)); const a = [...document.querySelectorAll(".px-pickc")].map((d) => !d.hidden); const rows = document.querySelectorAll(".px-pickc:not([hidden]) .px-sl").length; document.querySelector("[data-pxpick]").click(); await new Promise((r) => setTimeout(r, 200)); return { a, rows, closed: [...document.querySelectorAll(".px-pickc")].every((d) => d.hidden), over: document.documentElement.scrollWidth > innerWidth + 1 }; });
          ok(!!T && T.a[0] && T.a.filter(Boolean).length === 1 && T.rows >= 3 && T.closed && !T.over, `${k}: w45 Top 5 opens one pick's details (rows, fits) and closes again`, T);
          // the expander: opens; anchor + your picks + re-check at pick 2 + the others and drift = after, exactly; every number a fact
          const E = await page.evaluate(() => {
            const PF = window.__postFacts, me = window.__colonistGame._rvPid, c = document.querySelector("[data-su='1']"); c.querySelector("[data-pxtog=susum]").click();
            c.querySelectorAll("details.su-inf").forEach((d) => (d.open = true));
            const key = (s) => c.querySelector(`[data-sur=${s}] > [data-fact]`)?.dataset.fact || null, val = (r) => (r ? PF.fact(r)?.value : null);
            const rows = [...c.querySelectorAll(".px-sur")].map((r) => r.dataset.sur), keys = Object.fromEntries(["anchor", "mine", "j2", "rx", "after"].map((s) => [s, key(s)]));
            const eq = c.querySelector("[data-sur=eq]"), eqKeys = [...(eq?.querySelectorAll("[data-fact]") || [])].map((e) => e.dataset.fact), eqTxt = eq?.innerText || "";
            const facts = [...c.querySelectorAll("[data-fact]")].map((e) => ({ k: e.dataset.fact, txt: e.textContent.replace(/[▲▼]/g, "").trim(), want: PF.text(e.dataset.fact), abs: PF.text(e.dataset.fact, { abs: true, bare: true }) }));
            return { me, open: !c.querySelector(".px-fb").hidden, rows, keys, v: Object.fromEntries(Object.entries(keys).map(([s, r]) => [s, val(r)])), eqKeys, eqTxt, facts, info: [...c.querySelectorAll("details.su-inf > p")].map((p) => p.textContent.length), txt: c.innerText, over: document.documentElement.scrollWidth > innerWidth + 1 };
          });
          { const v = E.v, s = v.anchor + v.mine + (v.j2 ?? 0) + v.rx;
            ok(E.open && E.rows.join() === ["anchor", "mine", ...(E.keys.j2 ? ["j2"] : []), "rx", "after"].join(), `${k}: w45 the expander opens: before, your picks, [re-checked at pick 2], the others and drift, = after`, E.rows);
            ok(s === v.after && (v.j2 ?? 0) + v.rx === U.rest && v.mine === U.sc && v.mine === U.mine, `${k}: w45 the sum stays exact: ${v.anchor} + ${v.mine} + ${v.j2 ?? 0} + ${v.rx} = ${v.after}; re-check + others = the rest ${U.rest}; your picks = startCost`, E.v);
            ok(E.eqKeys.join() === Object.values(E.keys).filter(Boolean).join() && (() => { const nums = (E.eqTxt.match(/[−+]\s*\d+/g) || []).map((x) => (x[0] === "−" ? -1 : 1) * +x.replace(/\D/g, "")); return nums.reduce((a, b) => a + b, v.anchor) === v.after; })(), `${k}: w45 the equation line reads the same facts and adds up as written`, [E.eqTxt, E.eqKeys]);
            ok(E.facts.every((x) => x.txt === x.want || x.txt === x.abs), `${k}: w45 every number of the expander is a fact equal to the store`, E.facts.filter((x) => !(x.txt === x.want || x.txt === x.abs)));
            ok(E.info.length >= 1 && E.info.every((l) => l > 40), `${k}: w45 the rest lines explain themselves behind (i)`, E.info);
            ok(!E.over, `${k}: w45 fits with the expander and its (i) open (no sideways scroll)`);
            if (lang === "nl") ok(!/\b(Before|your|picks?|after the|Re-checked|others|drift|How does)\b/i.test(E.txt), `${k}: w45 NL expander has no English`, E.txt); }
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
  // w45 the rest as shown: w43b showed btw + rst (the others' picks between yours, the rest after them); now the re-check at pick 2 (j2) + the others and drift (rx)
  { const q = (a, p) => { a = a.map(Math.abs).sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; }, D = (nm, a) => `${nm} |.| median ${q(a, 0.5)} p90 ${q(a, 0.9)} max ${q(a, 1)}`;
    console.log(`w45 rest per seat view (${N}): ${D("rest", views.map((s) => s.rest))} · ${D("rst (w43b)", views.map((s) => s.rst))} · ${D("btw (w43b)", views.map((s) => s.btw))} · ${D("j2", views.map((s) => s.j2))} · ${D("rx", views.map((s) => s.rx))}`);
    const xs = views.map((s) => -s.picks[1].cost), ys = views.map((s) => s.j2), mx = xs.reduce((a, b) => a + b) / N, my = ys.reduce((a, b) => a + b) / N; let c = 0, vx = 0, vy = 0; xs.forEach((x, i) => { c += (x - mx) * (ys[i] - my); vx += (x - mx) ** 2; vy += (ys[i] - my) ** 2; });
    const r = c / Math.sqrt(vx * vy); console.log(`w45 corr(pick 2 cost, re-check at pick 2) = ${r.toFixed(2)}`); if (process.env.CALIB == null) ok(r > 0.5, "w45 metric: the re-check at pick 2 follows pick 2's cost (corr > 0.5): the earlier checks did not expect the best second spot", r.toFixed(2));
  }
  // w45 the seat thresholds (coach-rules seatGradeOf): symmetric around a fair share, +-3 neutral, 3..10 Good / Weaker, 10+ Great / Mistake
  { const CR = await import(path.join(__dirname, "../src/review/coach-rules.js")), W = { great: "mistake", good: "weak", null: null };
    const want = [[0, null], [2, null], [2.4, null], [2.5, "good"], [3, "good"], [9, "good"], [9.5, "great"], [10, "great"], [40, "great"]];
    ok(CR.SEAT_GRADE.great === 10 && CR.SEAT_GRADE.good === 3 && want.every(([d, g]) => CR.seatGradeOf(d) === g && CR.seatGradeOf(-d) === (d === 0 ? null : W[g])), "w45 seat thresholds: >= +10 Great, +3..+10 Good, within 3 neutral, -3..-10 Weaker, <= -10 Mistake (symmetric, rounded as shown)", want.map(([d]) => [d, CR.seatGradeOf(d), CR.seatGradeOf(-d)]));
    ok(CR.seatGradeOf(null) === null && CR.seatGradeOf(NaN) === null, "w45 no grade without a number"); }
  console.log(`seat views ${N}: best option > before + 15: ${pc(o.best15)} -> ${pc(n.best15)} · |badges - (after - before)| >= 10: ${pc(o.bad10)} -> ${pc(n.bad10)} · >= 20: ${pc(o.bad20)} -> ${pc(n.bad20)}`);
  if (process.env.CALIB == null) ok(N === 156, "all 156 seat views of the 39 games were measured", N);
  ok(n.best15 <= Math.ceil(0.02 * N) && n.best15 < o.best15, "metric: best option > before + 15 drops to about 1% (predicted 1/156)", [o.best15, n.best15]);
  ok(n.bad20 === 0 && n.bad20 < Math.max(1, o.bad20), "metric: |badges - (after - before)| >= 20 drops to 0 (predicted 0)", [o.bad20, n.bad20]);
  ok(n.bad10 <= Math.ceil(0.2 * N) && n.bad10 < o.bad10, "metric: |badges - (after - before)| >= 10 drops to under 20% (predicted 17%)", [o.bad10, n.bad10]);
  console.log(`${checks} checks, ${fails} failed`); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
