// v2.0.43 the Spel tab (src/post-game.js): one first tab for a game's review in place of Past game, the Overview and the Key points page.
//   node tests/game43.js PORT        (server: node tests/serve.mjs ROOT PORT)    QUICK=1: 360x780 only.  VERBOSE=1: every check.
// Per game (r1: 4 players; six: 5-6 players), language (en, nl), size (360x780, 412x923):
//   - the tabs are Spel · Start · Zetten · Strategie · Geluk; opening from the Past games list lands on Spel
//   - the header is the end screen's (who won, points and turn; turns / minutes / place) with ONE verdict box; no separate points list, no Accuracy ring
//   - w44 (option A) the header is compact: ONE line "Groen wins · you 2nd" / "Groen wint · jij 2e", ONE verdict sentence (no theme list, no "your moves ... vs best play"),
//     then the 3 boxes; the whole Move quality table on the first screen (360x780 and 412x923); the top bar's date in the app's language
//   - w44 the key points: at most 3, the rule items first; an AI theme that repeats the header's verdict or a rule item (same theme or same number) is merged into it;
//     "you" mid-sentence lower-case
//   - the Move quality table: points under the names; rows Great .. Blunder, then Start, Luck, Accuracy, Moves scored; Start = startCost (each seat's),
//     coloured by START_TONE; Luck = luck:<seat>; Start and Luck have chevrons that open their tabs; no fair-share footnote; 5+ players fit with no sideways scroll
//   - Precisie: "–" below FEW scored moves (post-ui.js FEW = 8), never a rough "~NN"; no outplayed key point (it only restated the Precisie row), no "margin" jargon
//   - startCost = the start picks' badges of the Start tab added up (pick<n>.cost)
//   - the win chance chart (every player, the key moments as pins: a tap opens the board at that turn) right under the table; Key points under it; the chat before "More about this game" (Timelapse, Final board, Game stats); Replay and Rematch in the sticky bar
//   - the tabs Spel · Start · Zetten · Strategie · Geluk · AI fit; old links ("overview", "home", "win", "pastgames") land on Spel, "ai" on the AI tab; the "Ask" button of the
//     top bar (every tab) opens the AI tab at its question box; offline the AI tab says so and Spel is complete
//   - the key points: at most 3 short lines, each a link; then a link to the AI tab
//   - Back: to the Past games list when opened from it; to Home when opened from elsewhere (no list behind it); the game just played: to its end screen
//   - the running state: the chip "still running · n of m" with a ring, your own numbers provisional, the others "…", the legend, the verdict and the key points
//     "still measuring"; the table's height does not change when the final numbers arrive
//   - no page errors
//   - the AI tab (nl 360, model mocked): compose is on by default (the model's page swapped in, at most 5 cards), katan_ai_compose=0 and a failing Function keep the
//     rule-based page; a card opened with "Meer" stays open through the redraws (the luck run's progress redraw, a full redraw, a chat refresh, a compose swap), closed
//     stays closed; a question no widget answers goes to the text chat
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const port = +process.argv[2] || 8792, FX = path.join(__dirname, "fixtures");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const GAMES = [["r1", path.join(FX, "post199/r1.json")], ["six", path.join(FX, "board2010/six.json")]];
const load = (file) => { const j = JSON.parse(fs.readFileSync(file, "utf8")); const { meta, format, v, calib, ...rec } = j; return { meta, rec }; };
const LBL = { en: { tabs: "Game,Start,Moves,Strategy,Luck,AI", rows: "Great,Good,Weaker,Mistake,Blunder", foot: "Start choice,Luck,Accuracy,Moves scored" }, nl: { tabs: "Spel,Start,Zetten,Strategie,Geluk,AI", rows: "Geweldig,Goed,Zwakker,Fout,Blunder", foot: "Startkeuze,Geluk,Precisie,Beoordeelde zetten" } };
const READY = () => { const g = window.__colonistGame; try { const L = g._lkState?.(); return !!g._rvReviewComplete?.(g._rvPid) && (!L || L.na || L.done || L.stopped || L.paused || !L.run); } catch (_) { return false; } };

(async () => {
  const b = await chromium.launch();
  const SIZES = process.env.QUICK ? [[360, 780]] : [[360, 780], [412, 923]];
  for (const [w, h] of SIZES) for (const lang of ["en", "nl"]) for (const [short, file] of GAMES) {
    const tag = `${w} ${lang} ${short}`, { meta, rec } = load(file), L = LBL[lang];
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    await ctx.route("**/katan-recap-fn.azurewebsites.net/**", (r) => r.abort());
    const pg = await ctx.newPage(), errors = []; pg.on("pageerror", (e) => errors.push(e.message)); pg.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
    await pg.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); }, lang);
    const G = (fn, a) => pg.evaluate(fn, a);
    try {
      await pg.goto(`http://localhost:${port}/`); await pg.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      await G(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      // ── from the Past games list ──
      await G(() => window.__colonistGame.histOpen()); await sleep(400);
      await G((id) => window.__colonistGame.histView(id, "review"), meta.id); await pg.waitForSelector(".rv .rv-tabs", { timeout: 120000 });
      const t0 = await G(() => ({ fit: (() => { const b = document.querySelector(".rv-tabs"); return b.scrollWidth <= b.clientWidth + 1 && [...b.querySelectorAll("button")].every((x) => x.scrollWidth <= x.clientWidth + 1); })(), tab: window.__colonistGame._rvTab, tabs: [...document.querySelectorAll(".rv-tabs [data-rvt]")].map((x) => ({ k: x.dataset.rvt, t: x.innerText.trim() })) }));
      ok(t0.tab === "game" && t0.tabs.map((x) => x.k).join() === "game,start,moves,strategy,luck,ai" && t0.fit && t0.tabs.map((x) => x.t).join() === L.tabs, `${tag}: the tabs are ${L.tabs} and fit; the list opens on Spel`, t0);
      let rd = false; for (let i = 0; i < 900 && !rd; i++) { rd = await G(READY); if (!rd) await sleep(300); }
      ok(rd, `${tag}: the review and the luck run finish`); await sleep(1200);
      await G(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(400);
      const T = await G(async () => {
        const g = window.__colonistGame, PF = window.__postFacts, H = await import("/src/review/home-items.js"), me = g._rvPid, t = document.querySelector(".px-qt table.qt"), sc = document.querySelector(".px-qt .qt-sc"), scroll = document.querySelector(".rv-scroll");
        const tone = (b) => (b ? (b.classList.contains("dn") ? "bad" : b.classList.contains("wn") ? "warn" : "ok") : null);
        const cells = (sel, key) => [...t.querySelectorAll(`${sel} td`)].map((td) => { const q = td.dataset.st ?? td.dataset.lk, b = td.querySelector("b.px-d"), v = q != null ? PF.fact(`${key}:${q}`)?.value : null; return { q, t: td.innerText.replace(/[▲▼]/g, "").replace(/\s+/g, " ").trim(), want: q != null ? PF.text(`${key}:${q}`) : null, tone: tone(b), wantTone: v == null ? null : ({ bad: "bad", warn: "warn" })[H.startToneOf(v)] || "ok" }; });
        const kids = [...document.querySelectorAll("[data-gm-page] > *, [data-gm-page] > * > *")];
        const ix = (sel) => { const e = document.querySelector(sel); return e ? kids.indexOf(e.closest("[data-gm-page] > section, [data-gm-page] > div") || e) : -1; };
        return {
          me, n: g.players.length,
          head: { who: document.querySelector(".gm-head .gs-rhead h3")?.innerText || "", ov: document.querySelectorAll(".gm-head .gs-ov > span").length, nvd: scroll.querySelectorAll(".px-vd, .px-hl2").length },
          ring: scroll.querySelectorAll(".mk-ring").length, standings: scroll.querySelectorAll(".px-sb, .px-stand").length,
          pts: [...t.querySelectorAll("thead th.hd")].map((th) => !!th.querySelector(".gm-pt [data-fact], .gm-pt")),
          rows: [...t.querySelectorAll("tbody th.lab")].map((e) => e.innerText.trim()).join(),
          foot: [...t.querySelectorAll("tfoot tr")].map((r) => r.className.split(" ")[0]).join(), footL: [...t.querySelectorAll("tfoot th.lab")].map((e) => e.innerText.trim()).join(), stNote: document.querySelector("[data-gmtable] .qt-st")?.textContent || "",
          chev: { start: !!t.querySelector("tfoot tr.st button[data-pxtab=start] svg"), luck: !!t.querySelector("tfoot tr.lk button[data-pxtab=luck] svg") },
          acc: (() => { const ids = [...t.querySelectorAll("thead th.hd")].map((th) => +[...th.classList].find((c) => /^pc-\d+$/.test(c)).slice(3)); return [...t.querySelectorAll("tfoot tr.ac td")].map((td, i) => ({ q: ids[i], n: PF.fact(`q.n:${ids[i]}`)?.value ?? null, t: td.innerText.trim() })); })(),
          st: cells("tfoot tr.st", "startCost"), lk: cells("tfoot tr.lk", "luck"),
          fair: /fair share|eerlijk deel|eerlijke deel/i.test(document.querySelector(".px-qt").innerText),
          fit: { sc: sc.scrollWidth <= sc.clientWidth + 1, scw: [sc.scrollWidth, sc.clientWidth, t.scrollWidth, t.getBoundingClientRect().width, [...t.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > sc.getBoundingClientRect().right + 1).slice(0, 4).map((e) => `${e.tagName}.${e.className}`)], page: document.documentElement.scrollWidth <= innerWidth + 1, right: t.getBoundingClientRect().right <= innerWidth + 1 },
          order: { head: ix(".gm-head"), table: ix(".px-qt"), kern: ix("[data-kp-page]"), chat: ix(".gm-ailink"), time: ix(".px-time"), more: ix(".gm-more") }, kpN: document.querySelectorAll("[data-kp-page] .kp-ln").length, kpCards: document.querySelectorAll("[data-kp-page] .kp-c").length,
          more: { tl: !!document.querySelector(".gm-more [data-gmtl]"), see: !!document.querySelector(".gm-more [data-gmsee]"), stats: !!document.querySelector(".gm-more [data-gmstats]") },
          foot2: { replay: !!document.querySelector(".rv .gm-foot [data-gmreplay]"), rematch: !!document.querySelector(".rv .gm-foot [data-gmrematch]"), outside: !document.querySelector(".rv-scroll .gm-foot") },
          ask: !!document.querySelector(".rv-bar [data-gmask]"),
        };
      });
      ok(T.head.who && T.head.ov >= 2 && T.head.nvd === 1, `${tag}: header: who won, the boxes, ONE verdict box`, T.head);
      // w44 (the user's option A) the header: ONE line "Groen wins · you 2nd", ONE verdict sentence (no list, no "your moves ... vs best play"), then the 3 boxes; the table fits the first screen
      { const H = await G(() => { const h = document.querySelector(".gm-head"), h3 = h.querySelector(".gs-rhead h3"), vd = h.querySelector(".px-vd"), ov = h.querySelector(".gs-ov"), foot = document.querySelector(".rv .gm-foot"), sc = document.querySelector(".rv-scroll"), t = document.querySelector(".px-qt table.qt");
          const lines = (e) => { if (!e) return 0; const rg = document.createRange(); rg.selectNodeContents(e); const y = []; for (const q of rg.getClientRects()) { const v = Math.round(q.top); if (q.width > 1 && !y.some((x) => Math.abs(x - v) < 5)) y.push(v); } return y.length; };
          const kids = [...h.children], g = window.__colonistGame;
          return { line: h3?.innerText.trim() || "", l1: lines(h3), vd: vd?.innerText.replace(/\s+/g, " ").trim() || "", vdl: lines(vd), list: !!h.querySelector("ul, li, .px-vdt, [data-vda], .lead"), order: [kids.findIndex((e) => e.classList.contains("gs-rhead")), kids.indexOf(vd), kids.indexOf(ov)],
            fold: { tableBottom: Math.round(t.getBoundingClientRect().bottom + sc.scrollTop), screen: Math.round((foot ? foot.getBoundingClientRect().top : innerHeight) + sc.scrollTop), scrollTop: sc.scrollTop }, when: document.querySelector(".rv-bar .gm-when")?.innerText || "", me: g._rvPid, won: g.winner?.id === g._rvPid }; });
        const re = lang === "nl" ? (H.won ? /^Jij wint · \d+ punten$/ : /^\S.* wint · jij \d+e( \(gedeeld\))?$/) : (H.won ? /^You win · \d+ points$/ : /^\S.* wins · you \d+(st|nd|rd|th)( \(tied\))?$/);
        ok(re.test(H.line) && H.l1 === 1, `${tag}: header line "${lang === "nl" ? "Groen wint · jij 2e" : "Groen wins · you 2nd"}" on one line`, H);
        ok(H.vd && H.vdl <= 2 && !H.list && !/vs best play|t\.o\.v\. beste/.test(H.vd) && H.order[0] < H.order[1] && H.order[1] < H.order[2], `${tag}: then ONE verdict sentence (no list, no summed moves), then the boxes`, H);
        ok(H.fold.scrollTop === 0 && H.fold.tableBottom <= H.fold.screen, `${tag}: the whole Move quality table is on the first screen (above the sticky bar)`, H.fold);
        ok(!H.when || (lang === "nl" ? !/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Dec)\b/.test(H.when) : !/\b(ma|di|wo|do|vr|za|zo|mrt|mei|okt)\b/.test(H.when)), `${tag}: the date in the top bar follows the app's language`, H.when); }
      // w44 the key points under the chart: at most 3, the AI themes merged where they repeat the header's verdict or a rule item, the rule items first
      { const D = await G(async ({ nl }) => {
          const g = window.__colonistGame, PM = await import("/src/post-model.js"), m = PM.modelOf(g, g._rvPid), X = m.F, me = g._rvPid, vd = X.data.vd, lang = nl ? "nl" : "en", w8 = (ms) => new Promise((r) => setTimeout(r, ms));
          const set = async (themes) => { g._rv.vdAi = { pid: me, lang, at: Date.now(), ok: 1, themes }; g._vdAiMemo = null; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); await w8(350);
            const kp = document.querySelector("[data-kp-page]"), lines = [...kp.querySelectorAll(".kp-ln")]; return { ids: lines.map((e) => e.dataset.hm), txt: lines.map((e) => e.innerText.replace(/\s+/g, " ").trim()), ai: lines.filter((e) => e.classList.contains("kp-lnai")).map((e) => e.innerText.replace(/\s+/g, " ")), rule: (g._hmLast.lines || []).filter((x) => !/^(ai|th)\./.test(x)), merged: g._hmLast.merged || [], valid: (g._vdAiThemes(m) || []).length }; };
          const headRef = Object.values(vd?.refs?.[vd.kind] || {}).find((r) => r && X.has(r) && !/\.t:/.test(r)) || (["badluck", "lucky", "despiteLuck"].includes(vd?.kind) && X.has(`luck:${me}`) ? `luck:${me}` : null);
          const pts = { about: "new", tone: "mid", title: nl ? "Precies genoeg punten" : "Exactly enough points", line: `{pts:${me}}`, refs: [`pts:${me}`] };
          const A = await set([{ about: vd.kind, tone: "mid", title: nl ? "Zelfde als de kop" : "Same as the header", line: headRef ? `{${headRef}}` : "", refs: headRef ? [headRef] : [] }, pts]);
          const B = X.has(`luck:${me}`) ? await set([{ about: "new", tone: X.v(`luck:${me}`) < 0 ? "bad" : "good", title: nl ? "Stenen telden mee" : "The dice counted", line: `{luck:${me}}`, refs: [`luck:${me}`] }]) : null;
          const C = await set([{ about: "new", tone: "mid", title: nl ? "Een lang spel voor Jij" : "A long game for You", line: "", refs: [] }]);
          g._rv.vdAi = null; g._vdAiMemo = null; g._rvDrawReview(); await w8(200);
          return { A, B, C, kind: vd?.kind, luckShown: !!document.querySelector('[data-hm="luck"]') || !!document.querySelector(`.gm-head .px-vd [data-fact="luck:${me}"]`) };
        }, { nl: lang === "nl" });
        const dup = (x) => x.txt.length - new Set(x.txt).size;
        ok(D.A.valid === 2 && D.A.merged.some((x) => x.about === D.kind && x.into === "head") && !D.A.ai.some((t) => /Same as the header|Zelfde als de kop/.test(t)), `${tag}: dedup: an AI theme that repeats the header's verdict is merged into it`, D.A);
        ok(D.A.ids.length <= 3 && !dup(D.A) && D.A.ids.slice(0, D.A.rule.length).join() === D.A.rule.slice(0, 3).join() && D.A.ai.length === Math.min(1, 3 - Math.min(3, D.A.rule.length)), `${tag}: at most 3 key points, the rule items first, then the AI's (only as many as fit), none twice`, D.A);
        if (D.B) ok(D.B.valid === 1 && (D.luckShown ? D.B.ai.length === 0 && D.B.merged.length === 1 && ["head", "luck"].includes(D.B.merged[0].into) : D.B.ai.length === Math.min(1, 3 - Math.min(3, D.B.rule.length)) && !D.B.merged.length), `${tag}: dedup: an AI theme citing the luck number the header or the luck item already shows is merged (the rule's words stay); otherwise it is its own key point`, { ...D.B, luckShown: D.luckShown });
        if (D.C.ai.length) ok(D.C.ai.every((t) => /for you|voor jij/.test(t) && !/for You|voor Jij/.test(t)), `${tag}: "you" mid-sentence is lower-case`, D.C.ai); }
      ok(!T.ring && !T.standings, `${tag}: no Accuracy ring and no separate points list`, [T.ring, T.standings]);
      ok(T.pts.length >= 2 && T.pts.every(Boolean), `${tag}: points under every name`, T.pts);
      ok(T.rows === L.rows, `${tag}: rows ${L.rows}`, T.rows);
      ok(T.foot === "st,lk,ac,mv" && T.footL === L.foot, `${tag}: then ${L.foot}`, [T.foot, T.footL]);
      ok(!T.stNote || (/^(Start choice|Startkeuze):/.test(T.stNote) && /not the seat|niet de plek/.test(T.stNote)), `${tag}: w44 the Start choice note says it is only the choice, not the seat`, T.stNote);
      ok(T.chev.start && T.chev.luck, `${tag}: Start and Luck have chevrons`, T.chev);
      ok(T.st.length === T.pts.length && T.st.every((c) => c.want != null && c.t === c.want && c.tone === c.wantTone), `${tag}: Start = startCost of each seat, coloured by START_TONE`, T.st);
      ok(T.lk.length === T.pts.length && T.lk.every((c) => c.want != null && c.t === c.want), `${tag}: Luck = luck of each seat`, T.lk);
      ok(!T.fair, `${tag}: no fair-share footnote`);
      { const tl = await G(async () => { const c = document.querySelector(".px-qt")?.nextElementSibling, pins = [...(c?.querySelectorAll(".px-tl .pin[data-pxstop]") || [])]; const n = pins.length; pins[pins.length - 1]?.dispatchEvent(new MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 700)); const g = window.__colonistGame, board = !!g._pxBoardEl?.isConnected, step = g._rvStep; g._pxBoardEl?.querySelector("[data-pxbx]")?.click(); if (step != null) { g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); } await new Promise((r) => setTimeout(r, 300)); return { time: !!c?.classList.contains("px-time"), n, board, step }; });
        ok(tl.time && tl.n > 0 && (tl.board || tl.step != null), `${tag}: the win chance chart is right under the table, its key moments marked; a moment opens the board at that turn (another island: its step)`, tl); }
      { const FEW = (await G(async () => (await import("/src/post-ui.js")).FEW)); ok(T.acc.every((c) => c.n == null || (c.n < FEW ? c.t === "–" : /^\d+$/.test(c.t))), `${tag}: Precisie: a number from FEW (${FEW}) scored moves, "–" below it (no rough "~")`, T.acc); }
      { const kp = await G(() => ({ out: !!document.querySelector('[data-hm="outplayed"]'), margin: /\bmargin\b|\bmarge\b/i.test(document.querySelector("[data-kp-page]")?.innerText || "") })); ok(!kp.out && !kp.margin, `${tag}: key points: no outplayed item (the Precisie row says it), no margin jargon`, kp); }
      ok(T.fit.sc && T.fit.page && T.fit.right, `${tag}: the table fits (${T.pts.length} players), no sideways scroll`, T.fit);
      ok(T.order.head < T.order.table && T.order.table < T.order.time && T.order.time < T.order.kern && T.order.kern < T.order.chat && T.order.chat < T.order.more, `${tag}: header, table, win chance chart, key points, the AI link, More about this game`, T.order);
      ok(T.kpN >= 1 && T.kpN <= 3 && !T.kpCards, `${tag}: the key points are at most 3 short lines (no full cards)`, [T.kpN, T.kpCards]);
      ok(T.more.see && T.more.stats && T.more.tl === (T.n > 2), `${tag}: More: Timelapse, Final board, Game stats`, T.more);
      ok(T.foot2.replay && T.foot2.rematch && T.foot2.outside, `${tag}: Replay and Rematch in the sticky bar`, T.foot2);
      // startCost = the Start tab's pick badges added up
      await G(() => document.querySelector(".px-qt tfoot tr.st button[data-pxtab=start]")?.click()); await sleep(600);
      const S = await G(() => { const g = window.__colonistGame, PF = window.__postFacts, me = g._rvPid; const picks = [...document.querySelectorAll("[data-svd] .svd-c[data-svk^=pick]")].map((x) => +x.dataset.svk.slice(4)); /* w45 the verdict strip's pick chips */ const costs = picks.map((n) => PF.fact(`pick${n}.cost:${me}`)?.value ?? null); return { tab: g._rvTab, picks, costs, shown: [...document.querySelectorAll("[data-svd] .svd-c[data-svk^=pick]")].map((x) => x.innerText.replace(/\s+/g, " ")), sum: costs.reduce((a, c) => a + (c ?? 0), 0), want: PF.fact(`startCost:${me}`)?.value ?? null }; });
      ok(S.tab === "start", `${tag}: the Start chevron opens the Start tab`, S.tab);
      ok(S.picks.length > 0 && S.want != null && Math.abs(S.sum - S.want) < 0.05, `${tag}: startCost = the Start tab's pick badges added up`, S);
      await G(() => { const g = window.__colonistGame; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(300);
      await G(() => document.querySelector(".px-qt tfoot tr.lk button[data-pxtab=luck]")?.click()); await sleep(500);
      ok((await G(() => window.__colonistGame._rvTab)) === "luck", `${tag}: the Luck chevron opens the Luck tab`);
      // the Ask button: on every tab, opens the AI tab at its chat
      const ask = await G(async () => { const g = window.__colonistGame, out = {}; for (const t of ["start", "moves", "strategy", "luck", "game"]) { g._rvStep = null; g._rvTab = t; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 150)); out[t] = !!document.querySelector(".rv-bar [data-gmask]"); } g._hmChat = false; g._rvTab = "moves"; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 150)); document.querySelector(".rv-bar [data-gmask]")?.click(); await new Promise((r) => setTimeout(r, 500)); const c = document.querySelector("[data-hmchat]"), sr = document.querySelector(".rv-scroll").getBoundingClientRect(), cr = c?.getBoundingClientRect(); const q = document.querySelector("[data-aiask] [data-aiin]"), qr = q?.getBoundingClientRect(); return { on: out, tab: g._rvTab, box: !!q, inView: !!qr && qr.top < innerHeight && qr.bottom > 0 }; });
      ok(Object.values(ask.on).every(Boolean) && ask.tab === "ai" && ask.box && ask.inView, `${tag}: the Ask button is on every tab and opens the AI tab at its question box`, ask);
      // old links
      const red = await G(async () => { const g = window.__colonistGame, out = {}; for (const t of ["ai", "overview", "home", "win", "pastgames"]) { g._hmChat = false; g._rvStep = null; g._rvTab = t; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 250)); out[t] = { tab: g._rvTab, page: !!document.querySelector("[data-gm-page]"), chat: !!document.querySelector("[data-hmchat].open") }; } g._hmChat = false; return out; });
      ok(Object.entries(red).every(([k, x]) => (k === "ai" ? x.tab === "ai" && !x.page : x.tab === "game" && x.page)), `${tag}: old links land on Spel; "ai" is the AI tab`, red);
      // offline: the AI tab says so plainly; Spel stays complete
      if (w === 360) {
        await ctx.setOffline(true);
        const off = await G(async () => { window.dispatchEvent(new Event("offline")); const g = window.__colonistGame, w8 = (ms) => new Promise((r) => setTimeout(r, ms)); g._rvStep = null; g._rvTab = "ai"; g._rvDrawReview(); await w8(300); const ai = { tab: g._rvTab, msg: document.querySelector(".ai-off")?.innerText || "" }; g._rvTab = "game"; g._rvDrawReview(); await w8(300); return { ai, spel: ["gm-head", "px-qt", "px-time", "gm-more"].every((c) => !!document.querySelector(`[data-gm-page] .${c}`)), kp: !!document.querySelector("[data-kp-page]") }; });
        await ctx.setOffline(false); await G(() => window.dispatchEvent(new Event("online")));
        ok((off.ai.tab !== "ai" || /offline/i.test(off.ai.msg)) && off.spel && off.kp, `${tag}: offline: the AI tab says so, Spel is complete`, off);
      }
      // Game stats page and back
      const gs = await G(async () => { const g = window.__colonistGame; g._rvTab = "game"; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 200)); document.querySelector("[data-gmstats]")?.click(); await new Promise((r) => setTimeout(r, 500)); const open = !!document.querySelector(".gm-stats"); document.querySelector("[data-gmstatsx]")?.click(); await new Promise((r) => setTimeout(r, 200)); return { open, closed: !document.querySelector(".gm-stats"), rv: !!g._rvEl && !g._rvEl.hidden }; });
      ok(gs.open && gs.closed && gs.rv, `${tag}: Game stats opens over the review and comes back to it`, gs);
      // Back: the list
      await G(() => document.querySelector(".rv [data-rvclose]")?.click()); await sleep(900);
      const bk = await G(() => { const g = window.__colonistGame; return { list: !!g._histEl?.isConnected, rv: !!document.querySelector(".rv"), over: !!document.querySelector(".game-over-overlay"), hv: !!g._histView }; });
      ok(bk.list && !bk.rv && !bk.over && !bk.hv, `${tag}: Back from a game opened in the list: the list (no Past game screen)`, bk);
      // Back: opened from elsewhere (no list behind it): Home
      await G(() => { const g = window.__colonistGame; g.histClose(); g.goHome?.(); }); await sleep(400);
      await G((id) => window.__colonistGame.histView(id, "review"), meta.id); await pg.waitForSelector(".rv .rv-tabs", { timeout: 120000 }); await sleep(800);
      ok((await G(() => window.__colonistGame._rvTab)) === "game", `${tag}: a link from elsewhere lands on Spel`);
      await G(() => document.querySelector(".rv [data-rvclose]")?.click()); await sleep(900);
      const bh = await G(() => { const g = window.__colonistGame; return { list: !!g._histEl?.isConnected, rv: !!document.querySelector(".rv"), over: !!document.querySelector(".game-over-overlay"), home: !!g.home?.open }; });
      ok(!bh.list && !bh.rv && !bh.over && bh.home, `${tag}: Back from a game opened elsewhere: Home`, bh);
      // Back: the game just played (its end screen, no Past games entry behind it): the end screen
      if (w === 360) {
        await G(() => window.__colonistGame.histOpen()); await sleep(300);
        await G((id) => window.__colonistGame.histView(id, "stats"), meta.id); await pg.waitForSelector(".game-over-overlay", { timeout: 60000 }); await sleep(600);
        const be = await G(async () => { const g = window.__colonistGame; g._histView = null; g._rvOpenReview(g._rvSoloPid?.() ?? 0); await new Promise((r) => setTimeout(r, 600)); const tab = g._rvTab; document.querySelector(".rv [data-rvclose]")?.click(); await new Promise((r) => setTimeout(r, 600)); const ov = document.querySelector(".game-over-overlay"); return { tab, rv: !!document.querySelector(".rv"), end: !!ov && !ov.hidden && getComputedStyle(ov).display !== "none" }; });
        ok(be.tab === "game" && !be.rv && be.end, `${tag}: from the end screen: lands on Spel, Back returns to the end screen`, be);
      }
      ok(!errors.length, `${tag}: no page errors`, errors.slice(0, 3));
    } catch (e) { ok(false, `${tag}: ran`, String(e).slice(0, 300)); }
    await ctx.close();
  }
  // ── the running state (a game whose review is not there yet) ──
  for (const lang of ["nl", "en"]) {
    const tag = `running ${lang}`, { meta, rec } = load(GAMES[0][1]); if (rec.rv) { delete rec.rv.reviews; delete rec.rv.luck; }
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block" }); await ctx.route("**/katan-recap-fn.azurewebsites.net/**", (r) => r.abort());
    const pg = await ctx.newPage(), errors = []; pg.on("pageerror", (e) => errors.push(e.message));
    await pg.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); }, lang);
    const G = (fn, a) => pg.evaluate(fn, a);
    try {
      await pg.goto(`http://localhost:${port}/`); await pg.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      await G(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); await window.__colonistGame.histOpen(); }, { meta, rec }); await sleep(300);
      await G((id) => window.__colonistGame.histView(id, "review"), meta.id); await pg.waitForSelector(".rv [data-gmtable]", { timeout: 120000 });
      let R = null; for (let i = 0; i < 100 && !R; i++) { R = await G(() => { const t = document.querySelector("[data-gmtable]"); if (!t || !t.hasAttribute("data-running") || !document.querySelector(".px-qt td.gm-prov")) return null; const you = [...document.querySelectorAll(".px-qt td.you")], oth = [...document.querySelectorAll(".px-qt tbody td:not(.you)")]; return { chip: document.querySelector(".px-qt .gm-run")?.innerText.trim() || "", ring: !!document.querySelector(".px-qt .gm-run .rv-ring"), prov: you.some((td) => td.classList.contains("gm-prov")), wait: oth.length > 0 && oth.every((td) => td.classList.contains("gm-wait") && td.innerText.trim() === "…"), key: !!document.querySelector(".px-qt .gm-key"), vdw: !!document.querySelector(".gm-head .gm-vdw"), vd: document.querySelectorAll(".gm-head .px-vd").length, kp: document.querySelector("[data-kp-page]")?.dataset.hmn, h: t.querySelector("table.qt").getBoundingClientRect().height, rows: [...t.querySelectorAll("tfoot tr")].map((r) => r.className.split(" ")[0]).join() }; }); if (!R) await sleep(150); }
      ok(!!R, `${tag}: the running state shows`);
      if (R) {
        ok(new RegExp(lang === "nl" ? "^nog bezig · \\d+ van \\d+$" : "^still running · \\d+ of \\d+$").test(R.chip) && R.ring, `${tag}: the chip "${lang === "nl" ? "nog bezig · X van Y" : "still running · X of Y"}" with a ring`, R);
        ok(R.prov && R.wait && R.key, `${tag}: your numbers provisional, the others "…", the legend`, R);
        ok(R.vdw && !R.vd && R.kp === "pending", `${tag}: the verdict and the key points follow later`, R);
        let rd = false; for (let i = 0; i < 900 && !rd; i++) { rd = await G(READY); if (!rd) await sleep(300); } await sleep(1500);
        const F = await G(() => { const t = document.querySelector("[data-gmtable]"); return { running: t.hasAttribute("data-running"), h: t.querySelector("table.qt").getBoundingClientRect().height, rows: [...t.querySelectorAll("tfoot tr")].map((r) => r.className.split(" ")[0]).join(), wait: document.querySelectorAll(".px-qt .gm-wait, .px-qt .gm-prov").length, vd: document.querySelectorAll(".gm-head .px-vd").length }; });
        ok(!F.running && !F.wait && F.vd === 1, `${tag}: final: no chip, no provisional cells, the verdict`, F);
        ok(Math.abs(F.h - R.h) <= 1 && F.rows === R.rows, `${tag}: the table keeps its rows and height when the final numbers arrive`, { running: [R.h, R.rows], final: [F.h, F.rows] });
      }
      ok(!errors.length, `${tag}: no page errors`, errors.slice(0, 3));
    } catch (e) { ok(false, `${tag}: ran`, String(e).slice(0, 300)); }
    await ctx.close();
  }
  // ── v2.0.43 the AI tab with the model (mocked): composed by default, the rule-based page as the fallback; a card opened with "Meer" stays open through redraws ──
  for (const mode of ["model", "optout", "error"]) {
    const tag = `ai ${mode}`, lang = "nl", { meta, rec } = load(GAMES[0][1]), reqs = [];
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "nl-NL" });
    await ctx.route("**/katan-recap-fn.azurewebsites.net/**", async (r) => {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      const body = JSON.parse(r.request().postData() || "{}"); reqs.push(body.mode || "recap");
      if (mode === "error") return r.fulfill({ status: 503, headers: cors, body: "" });
      let out = {};
      if (body.mode === "compose" && !body.question) out = { compose: { headline: ["Model (gemockt): het spel draaide om de start"], widgets: (body.examples?.widgets || []).slice(0, 5), follow: ["Waar verloor ik winkans?"] } };
      else if (body.mode === "compose") out = { compose: { answer: "", widgets: [] } }; // no widget answers it: the text chat does
      else if (body.mode === "game") out = { explain: { answer: "Je startplekken gaven weinig erts. Daarna rolden je getallen zelden.", followUps: [] } };
      return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(out) });
    });
    const pg = await ctx.newPage(), errors = []; pg.on("pageerror", (e) => errors.push(e.message));
    await pg.addInitScript(({ l, m }) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); if (m === "optout") localStorage.setItem("katan_ai_compose", "0"); }, { l: lang, m: mode });
    const G = (fn, a) => pg.evaluate(fn, a);
    try {
      await pg.goto(`http://localhost:${port}/`); await pg.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      await G(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); await window.__colonistGame.histOpen(); }, { meta, rec }); await sleep(300);
      await G((id) => window.__colonistGame.histView(id, "review"), meta.id); await pg.waitForSelector(".rv .rv-tabs", { timeout: 120000 });
      let rd = false; for (let i = 0; i < 900 && !rd; i++) { rd = await G(READY); if (!rd) await sleep(300); }
      await G(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "ai"; g._rvDrawReview(); });
      await pg.waitForFunction(() => document.querySelector(".rv .ap[data-pg]") && !document.querySelector(".rv .ap-sk"), null, { timeout: 120000 }).catch(() => {});
      if (mode === "model") await pg.waitForFunction(() => /gemockt/.test(document.querySelector(".rv .ap[data-pg]")?.innerText || ""), null, { timeout: 30000 }).catch(() => {}); else await sleep(2500);
      const P = await G(() => { const g = window.__colonistGame, st = g._pgState(); return { src: st.src, cards: st.page.widgets.length, mock: /gemockt/.test(document.querySelector(".rv .ap[data-pg]")?.innerText || ""), foot: document.querySelector("[data-pgft]")?.innerText || "", footAi: st.fx.t.footAi, foot0: st.fx.t.foot }; });
      if (mode === "model") ok(reqs.includes("compose") && P.src === "ai" && P.mock && P.cards <= 5 && P.foot.includes(P.footAi), `${tag}: compose is on by default: the model's page is swapped in (at most 5 cards)`, { reqs, P });
      else ok(!reqs.includes("compose") === (mode === "optout") && P.src === "recipes" && !P.mock && P.cards >= 2 && P.foot.includes(P.foot0), `${tag}: ${mode === "optout" ? "katan_ai_compose=0: no compose call" : "the Function fails"}: the rule-based page`, { reqs, P });
      // a card opened with its "Meer" (or chevron) stays open while the review is drawn again (the luck run's progress redraw, a chat answer, a compose swap); closed stays closed
      const M = await G(async () => { const g = window.__colonistGame, w8 = (ms) => new Promise((r) => setTimeout(r, ms)), Q = (id) => document.querySelector(`.rv .ap-c[data-pgc="${CSS.escape(id)}"]`);
        const b = document.querySelector(".rv [data-pgcardmore]") || document.querySelector(".rv .ap-c.exp [data-pgtoggle]"); if (!b) return null; const id = b.closest(".ap-c").dataset.pgc, meer = b.hasAttribute("data-pgcardmore"); b.click(); await w8(100);
        const st = () => { const c = Q(id), x = c?.querySelector("[data-pgex]"); return { open: !!c?.classList.contains("open"), ex: !!x && !x.hidden && x.innerText.trim().length > 0, meer: c?.querySelector("[data-pgcardmore]")?.hidden ?? true, aria: c?.querySelector("[data-pgtoggle]")?.getAttribute("aria-expanded") }; };
        const a0 = st(); g._rvLive(true); await w8(150); const a1 = st(); g._rvDrawReview(); await w8(150); const a2 = st(); g._aiRefresh(); await w8(150); const a3 = st(); g._pgSwap(); await w8(150); const a4 = st();
        Q(id)?.querySelector("[data-pgtoggle]")?.click(); await w8(100); g._rvLive(true); await w8(150); const c1 = st();
        return { id, meer, a: [a0, a1, a2, a3, a4], c1 }; });
      ok(!!M && M.a.every((x) => x.open && x.ex && x.meer && x.aria === "true"), `${tag}: a card opened with Meer stays open through redraws (luck progress, full redraw, chat refresh, swap)`, M);
      ok(!!M && !M.c1.open && !M.c1.ex, `${tag}: closed again by the reader, it stays closed after a redraw`, M && M.c1);
      if (mode === "model") { // the chat: no widget answers this one, so the text chat does (the answer held to AI_LIMITS.chatWords)
        await G(() => { const i = document.querySelector("[data-aiin]"); i.value = "Waarom verloor ik?"; i.closest("form").requestSubmit(); });
        await pg.waitForFunction(() => /weinig erts/.test(document.querySelector(".rv [data-aibody]")?.innerText || ""), null, { timeout: 30000 }).catch(() => {});
        const C = await G(() => ({ ans: /weinig erts/.test(document.querySelector(".rv [data-aibody]")?.innerText || "") }));
        ok(C.ans && reqs.filter((x) => x === "compose").length >= 2 && reqs.includes("game"), `${tag}: a question: the model's widget first, the text chat when none answers it`, { reqs, C });
      }
      ok(!errors.length, `${tag}: no page errors`, errors.slice(0, 3));
    } catch (e) { ok(false, `${tag}: ran`, String(e).slice(0, 300)); }
    await ctx.close();
  }
  await b.close();
  console.log(`${fails ? "FAILED" : "OK"} game43: ${total - fails}/${total}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
