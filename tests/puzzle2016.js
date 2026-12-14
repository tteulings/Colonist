// v2.0.16 Daily puzzle as a SHORT puzzle: node tests/puzzle2016.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// v2.0.19 on the REAL board: the game's canvas art (non-blank pixels once the board layer is baked), the numbered markers on it are tappable, a tap on the spot
// itself picks too (the game's own picking), the reveal shows Best / You on the board; every map in the bank fits the card at 360 and 412.
// the bank (src/puzzles/bank.json) and the day -> puzzle walk (same date -> same puzzle in two fresh browsers), every type renders (board, options, hand), a tap on the best
// option grades Best, a worse one a lower grade with its win-chance cost, the first answer of a day counts once and the streak follows the days, Dutch has no English left,
// no sideways overflow at 360x780 and 412x923, no page errors. SHOTS: the question and the reveal after a wrong answer (412x923 EN night, 360x780 NL light).
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8916, SHOTS = process.env.SHOTS || process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const URL = `http://localhost:${port}/index.html`;
const DAY1 = "2026-12-01T10:00:00+01:00", DAY2 = "2026-12-02T10:00:00+01:00";

async function open(browser, { vw = 412, vh = 923, lang = "en", pal = "night", time = DAY1, keep = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light", ...(keep ? { storageState: keep } : {}) });
  if (time) await ctx.clock.install({ time: new Date(time) });
  await ctx.addInitScript(([l, p, k]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; if (!k) localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); } } catch (_) {} }, [lang, pal === "night" ? "night" : "light", !!keep]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(URL); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(400);
  return { ctx, page, errs, G: (f, a) => page.evaluate(f, a) };
}
const toTab = async (page) => { await page.click('[data-tab="daily"]'); await sleep(300); };
const baked = (page) => page.waitForSelector(".pz-board[data-baked=\"1\"]", { timeout: 15000 }).then(() => sleep(120));
const openToday = async (page) => { await page.click("[data-pz=open]"); await page.waitForSelector(".pz-task", { timeout: 15000 }); await baked(page); };
const state = (G) => G(() => { const s = window.__colonistGame.dailyUi.pz.screen, el = document.querySelector(".pz-screen"); return { index: s?.index, task: el?.querySelector(".pz-task")?.textContent, opts: [...el.querySelectorAll("[data-pz-o]")].map((b) => b.textContent), marks: el.querySelectorAll(".pz-board .mk.cand").length, svg: !!pixels(el.querySelector(".pz-board canvas")), px: pixels(el.querySelector(".pz-board canvas")), fit: fit(el) }; function pixels(cv) { if (!cv || !cv.width) return 0; const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data, cols = new Set(); let n = 0; for (let i = 0; i < d.length; i += 4 * 37) { if (d[i + 3] > 200) { n++; cols.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4)); } } return n > 500 && cols.size > 40 ? cols.size : 0; } function fit(el) { const b = el.querySelector(".pz-board"), c = el.querySelector(".pz-card"); if (!b) return null; const r = b.getBoundingClientRect(), rc = c.getBoundingClientRect(); return { in: r.left >= rc.left - 0.5 && r.right <= rc.right + 0.5, w: Math.round(r.width), h: Math.round(r.height), marks: [...el.querySelectorAll(".pz-board .mk")].every((m) => { const q = m.getBoundingClientRect(); return q.left >= r.left - 2 && q.right <= r.right + 2 && q.top >= r.top - 2 && q.bottom <= r.bottom + 2; }) }; } });
const pick = async (page, ci) => { await page.click(`[data-pz-o="${ci}"]`); await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await sleep(150); };
const overflow = (G) => G(() => { const el = document.querySelector(".pz-screen") || document.querySelector(".sh-home"); return { page: document.documentElement.scrollWidth - innerWidth, el: el ? el.scrollWidth - el.clientWidth : 0, wide: [...(el || document.body).querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest(".px-mapw"); }).slice(0, 4).map((e) => e.className?.baseVal ?? e.className) }; });
const shot = async (page, f) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); };

(async () => {
  const browser = await chromium.launch();
  let bank;
  // ── 1. the bank and the day -> puzzle walk (pure) ──
  { const { page, G, errs, ctx } = await open(browser);
    bank = await G(async () => { const P = await import("/src/puzzle.js"); const b = await P.loadBank(); window.__P = P; return { n: b.list.length, kinds: b.list.map((p) => p.k), cs: b.list.map((p) => p.c.map((c) => c.w)), foc: b.list.map((p) => p.c.map((c) => !!c.f)), size: JSON.stringify(b).length }; });
    const kinds = [...new Set(bank.kinds)];
    ok(bank.n >= 120, "the bank holds 120+ puzzles", bank.n);
    ok(["setup", "robber", "build", "trade"].every((k) => kinds.includes(k)), "mixed types (set-up spot, robber, build, trade, ...)", kinds);
    ok(bank.cs.every((w) => w.length >= 3 && w.every((x, i) => i === 0 || x <= w[i - 1]) && w[0] - w[1] >= 4), "every puzzle: 3+ options, best first, a clear gap (4+ win-chance points, 5+ outside the robber) to the next", bank.cs.find((w) => !(w.length >= 3 && w[0] - w[1] >= 4)) || "");
    ok(bank.size < 400000, "the bank stays small", `${Math.round(bank.size / 1024)} KB`);
    const r = await G(() => { const P = window.__P; return { a: P.indexOf(335, 150), b: P.indexOf(335, 150), c: P.indexOf(336, 150), w: P.indexOf(485, 150) }; });
    ok(r.a === r.b && r.c === (r.a + 1) % 150 && r.w === r.a, "a day maps to one bank index, the next day to the next, wrapping round", r);
    const dw = await G(async () => { const P = window.__P, L = (await P.loadBank()).list, ok = L.map((p, i) => i).filter((i) => !P.obvious(L[i])), seq = []; for (let d = P.LEVELS.cut - 1 - 2 * ok.length; d < P.LEVELS.cut; d++) seq.push(P.dayIndex(d, L)); return { n: ok.length, obv: seq.filter((i) => P.obvious(L[i])).length, walk: seq.every((i, k) => k === 0 || ok.indexOf(i) === (ok.indexOf(seq[k - 1]) + 1) % ok.length), all: new Set(seq).size }; });
    ok(dw.obv === 0 && dw.walk && dw.all === dw.n && dw.n >= 60, "w48 the day walk (until the w55 cut): never an obvious puzzle (the runner-up a Blunder), every other puzzle in turn", dw);
    const bw = await G(async () => { const P = window.__P, L = (await P.loadBank()).list, V = P.LEVELS.lv, hard = (i) => V[i] === "h" || V[i] === "z", seq = []; for (let d = P.LEVELS.cut; d < P.LEVELS.cut + 400; d++) seq.push(P.dayIndex(d, L));
      let win = 0; for (let k = 0; k + 30 <= seq.length; k++) win = Math.max(win, seq.slice(k, k + 30).filter(hard).length);
      return { obv: seq.filter((i) => P.obvious(L[i])).length, two: seq.filter((i, k) => k && hard(i) && hard(seq[k - 1])).length, win, kinds: new Set(seq).size }; });
    ok(bw.obv === 0 && bw.two === 0 && bw.win <= 10 && bw.kinds >= 60, "w55 the balanced walk from the cut: no obvious puzzle, never two Hard days in a row, at most 10 Hard in any 30 days", bw);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 2. Home: no gate, the card; the same puzzle for the same date in two fresh browsers ──
  const seen = [];
  for (let k = 0; k < 2; k++) { const { page, G, errs, ctx } = await open(browser);
    const home = await G(() => ({ card: document.querySelector("[data-pz-card]")?.dataset.pzCard, txt: document.querySelector(".sh-home")?.textContent || "" }));
    if (k === 0) ok(home.card === "open" && !/practice game first/i.test(home.txt) && /Daily puzzle/.test(home.txt), "Home: the gold card is open on a fresh profile, no 'play one practice game first' gate", home.card);
    await openToday(page); seen.push(await state(G));
    if (k === 0) await shot(page, "en-night-412-question.png");
    ok(errs.length === 0, `no page errors (${k + 1})`, errs); await ctx.close(); }
  ok(seen[0].index === seen[1].index && seen[0].task === seen[1].task && seen[0].opts.join("|") === seen[1].opts.join("|"), "same date: the same puzzle, task and options in two fresh browsers", { i: seen[0].index, task: seen[0].task });
  ok(seen[0].svg && seen[0].opts.length >= 3, "the puzzle shows the whole board and 3+ options", seen[0].opts.length);
  { const { page, G, errs, ctx } = await open(browser, { time: DAY2 }); await openToday(page); const s = await state(G);
    const want = await G(async () => { const P = await import("/src/puzzle.js"); return P.dayIndex(P.today(), (await P.loadBank()).list); }); // w48 the day walks through the puzzles that are not obvious
    ok(s.index === want && s.index !== seen[0].index, "the next day: the next puzzle of the walk", [seen[0].index, s.index]); ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 3. every type renders; best -> Best, worse -> a lower grade with its cost (practice: the streak is not touched) ──
  { const { page, G, errs, ctx } = await open(browser);
    const kinds = [...new Set(bank.kinds)];
    for (const k of kinds) {
      const idx = bank.kinds.indexOf(k);
      await G((i) => window.__colonistGame.dailyUi.pz.open({ practice: true, index: i }), idx); await page.waitForSelector(".pz-task"); await baked(page);
      const s = await state(G), nf = bank.foc[idx].filter(Boolean).length;
      ok(s.svg && s.opts.length === bank.cs[idx].length && s.marks === nf && s.task.length > 10, `type ${k}: the real board (canvas, ${s.px} colours), ${s.opts.length} options, ${s.marks} numbered spots on the board, task`, s.task);
      ok(s.fit?.in && s.fit.marks && s.fit.h > 150, `type ${k}: the whole board fits the card, every marker on it`, s.fit);
      const o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, `type ${k}: no sideways overflow at 412`, o);
    }
    // best
    const iB = bank.kinds.indexOf("setup"); await G((i) => window.__colonistGame.dailyUi.pz.open({ practice: true, index: i }), iB); await page.waitForSelector(".pz-task");
    const dis = await G(() => document.querySelector("[data-pz-a=check]").disabled); ok(dis, "Check is off until an option is picked");
    // a tap on the board selects too
    const mks = await G(() => [...document.querySelectorAll(".pz-board .mk.cand")].map((m) => m.dataset.pmk));
    ok(mks.length >= 3, "numbered markers on the board", mks);
    for (const mk of mks.slice(0, 3)) { const r = await page.locator(`.pz-board .mk[data-pmk="${mk}"] .nm`).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await sleep(60); const sel = await G(() => ({ o: document.querySelector(".pz-opt.on")?.dataset.pzO, on: document.querySelector(".pz-board .mk.on")?.dataset.pmk, ck: document.querySelector("[data-pz-a=check]").disabled })); ok(`o${sel.o}` === mk && sel.on === mk && !sel.ck, `a tap on marker ${mk} selects that option, lit on the board, Check on`, sel); }
    // a tap on the spot itself (the canvas, beside the marker dot): the game's own picking
    const spot = await G(() => { const ui = window.__colonistGame.dailyUi.pz, p = ui.puzzle(), b = ui.pb.b, cv = document.querySelector(".pz-board canvas"), rc = cv.getBoundingClientRect(); const ci = p.c.findIndex((c, k) => k > 0 && c.f); const s = b.screenOf(p.c[ci].f); const x = rc.left + s.x + 6, y = rc.top + s.y + 4; cv.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y })); return { ci, sel: ui.sel }; });
    ok(spot.sel === spot.ci, "a tap on the spot itself (the canvas) selects its option", spot);
    // the best by its marker on the board, then Check
    { const mk = "o0"; const r = await page.locator(`.pz-board .mk[data-pmk="${mk}"] .nm`).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await sleep(60); await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await baked(page); }
    let v = await G(() => ({ cls: document.querySelector(".pz-verdict").className, t: document.querySelector(".pz-verdict").textContent, tops: document.querySelectorAll(".pz-top").length, best: !!document.querySelector(".pz-board .mk.best"), you: !!document.querySelector(".pz-board .mk.you"), lab: [...document.querySelectorAll(".pz-board .lb text")].map((t) => t.textContent), why: [...document.querySelectorAll(".pz-rule, .pz-why")].map((e) => e.textContent).join(" ") /* w55 critic 3: the rule box and the Why together (a Basis start spot or trade says it in one line) */, pct: [...document.querySelectorAll(".pz-w")].map((e) => e.textContent) }));
    ok(/q-best/.test(v.cls) && /^Best move/.test(v.t) && /lead/.test(v.t), "the best option: Best move, with its lead", v.t);
    ok(v.tops >= 3 && v.pct.every((x) => /^\d+([.,]\d)?%$/.test(x)) && v.best && !v.you && !v.lab.includes("Best") && v.why.length > 20, "the reveal: top 3 with win chances (w53 one decimal only where whole % would read the same), Best on the real board (its ring; w53 no Best pill), a why", [v.pct, v.lab]);
    { const ru = await G(() => { const e = document.querySelector(".pz-rule"), ui = window.__colonistGame.dailyUi.pz, P = ui.puzzle(); const q = e?.querySelector("p"), ic = e?.querySelector(".qi.pz-dq"); return { t: e?.textContent || "", tier: e?.dataset.pzRule, fs: q ? parseFloat(getComputedStyle(q).fontSize) : 0, icon: !!ic && e.firstElementChild === ic, col: e ? getComputedStyle(e).borderLeftColor === getComputedStyle(ic).backgroundColor : false, next: !e?.nextElementSibling || e.nextElementSibling.classList.contains("pz-why"), wide: e ? e.scrollWidth <= e.clientWidth + 1 : false }; });
      ok(/^(Basic rule|Advanced rule|Expert rule|Only the simulation|The rule of thumb)/.test(ru.t) && ["0", "1", "2", "3"].includes(ru.tier) && ru.fs >= 11.5 && ru.icon && ru.col && ru.next && ru.wide, "w55 the reveal names the rule tier that finds the best (critic 4: Basic / Advanced / Expert rule, the difficulty icon and colour first; or the rule of thumb and what the simulation sees), the Why after it", ru); }
    // worse
    const worst = bank.cs[iB].length - 1; await G((i) => window.__colonistGame.dailyUi.pz.open({ practice: true, index: i }), iB); await page.waitForSelector(".pz-task"); await baked(page);
    { const r = await page.locator(`.pz-board .mk[data-pmk="o${worst}"] .nm`).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await sleep(60); await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await baked(page); }
    v = await G(() => ({ cls: document.querySelector(".pz-verdict").className, t: document.querySelector(".pz-verdict").textContent, you: !!document.querySelector(".pz-board .mk.you"), best: !!document.querySelector(".pz-board .mk.best"), lab: [...document.querySelectorAll(".pz-board .lb text")].map((t) => t.textContent), px: (() => { const cv = document.querySelector(".pz-board canvas"); const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4 * 41) if (d[i] > 200) n++; return n; })(), youRow: document.querySelector(".pz-top.you")?.textContent }));
    const loss = Math.round(bank.cs[iB][0] - bank.cs[iB][worst]), loss1 = (Math.round((bank.cs[iB][0] - bank.cs[iB][worst]) * 10) / 10).toFixed(1);
    ok(!/q-best/.test(v.cls) && (v.t.includes(`−${loss}%`) || v.t.includes(`−${loss1}%`)) && /win chance|vs the best move/.test(v.t) && v.you && v.best && v.lab.includes("You") && v.px > 500 && !!v.youRow, "a worse option (tapped on the board): a lower grade and its cost in win chance, You and Best on the real board", [v.t, v.lab]);
    // every puzzle in the bank: the real board draws its position, every option with a spot has a marker inside the board
    const all = await G(async () => { const ui = window.__colonistGame.dailyUi.pz, bad = []; for (let i = 0; i < ui.bank.list.length; i++) { await ui.open({ practice: true, index: i }); const el = document.querySelector(".pz-board"), r = el.getBoundingClientRect(), p = ui.bank.list[i]; const mk = [...el.querySelectorAll(".mk.cand")]; const inside = mk.every((m) => { const q = m.querySelector(".nm").getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1 && q.top >= r.top - 1 && q.bottom <= r.bottom + 1; }); if (mk.length !== p.c.filter((c) => c.f).length || !inside || r.width < 200) bad.push(i); } return { n: ui.bank.list.length, bad }; });
    ok(!all.bad.length, `all ${all.n} bank puzzles: the board and their markers fit`, all.bad.slice(0, 6));
    const st = await G(() => import("/src/puzzle.js").then((P) => P.streak())); ok(st.cur === 0 && st.played === 0, "practice puzzles never count for the streak", st);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 4. the day's answer counts once; the streak follows the days ──
  let keep;
  { const { page, G, errs, ctx } = await open(browser); await toTab(page); await openToday(page);
    const s = await state(G); const sorted = bank.cs[s.index]; await pick(page, sorted.length - 1);
    let a = await G(() => ({ ans: window.__colonistGame.dailyUi.pz.screen && JSON.parse(localStorage.getItem("colonist.puzzle.v1")), badge: window.__colonistGame.dailyUi.badge() }));
    const day = Object.keys(a.ans.days)[0];
    ok(Object.keys(a.ans.days).length === 1 && a.ans.days[day].c === sorted.length - 1 && !a.badge, "the answer is saved for the day, the tab dot goes off", a.ans.days[day]);
    await page.click("[data-pz-a=done]"); await sleep(200);
    const card = await G(() => ({ c: document.querySelector("[data-pz-card]")?.dataset.pzCard, g: document.querySelector("[data-pz-card] .pz-grade")?.textContent, cnt: document.querySelector("[data-pz-count]")?.textContent, hist: document.querySelector(".pz-dc.now")?.getAttribute("aria-label") }));
    ok(card.c === "done" && !!card.g && /^New puzzle in \d/.test(card.cnt) && /−\d+%|Good|Best/.test(card.hist || ""), "the card: today's grade and the countdown; the history row", card);
    await openToday(page); const again = await G(() => !!document.querySelector(".pz-verdict") && !document.querySelector("[data-pz-a=check]"));
    ok(again, "today again: the reveal of the first answer, no second try");
    a = await G(() => import("/src/puzzle.js").then((P) => P.streak()));
    ok(a.cur === 1 && a.played === 1, "streak 1 after the first day", a);
    keep = await ctx.storageState(); ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  { const { page, G, errs, ctx } = await open(browser, { time: DAY2, keep }); await openToday(page);
    await pick(page, 0); const a = await G(() => import("/src/puzzle.js").then((P) => P.streak()));
    ok(a.cur === 2 && a.played === 2 && a.won >= 1, "the next day: streak 2", a);
    await G(() => window.__colonistGame.dailyUi.pz.check()); const b = await G(() => import("/src/puzzle.js").then((P) => P.streak()));
    ok(b.cur === 2 && b.played === 2, "a second answer the same day changes nothing", b);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 5. Dutch, 360x780 light: no English left, no overflow; the screenshots ──
  for (const [vw, vh, lang, pal] of [[360, 780, "nl", "light"], [412, 923, "en", "night"], [412, 923, "nl", "night"], [360, 780, "en", "light"]]) {
    const { page, G, errs, ctx } = await open(browser, { vw, vh, lang, pal }); await toTab(page);
    let o = await overflow(G); ok(o.page <= 0 && !o.wide.length, `${vw}x${vh} ${lang}: the tab has no sideways overflow`, o);
    const EN = /\b(the|The|Your|You|rolled|move|Best|Check|option|Option|Win chance|Practice|Done|Lumber|Brick|Wool|Grain|Settlement|Road|City|Robber|turn|Turn|points|cards|Today|Daily|Find|Solve|lead|Why|hand|Tap|Pick|New puzzle|days)\b/;
    const txt = async () => G(() => [...document.querySelectorAll(".pz-screen, .sh-home")].map((e) => e.innerText).join("\n").replace(/Blaauw|Geelen|Groen/g, ""));
    if (lang === "nl") { const t = await txt(); const m = t.split("\n").filter((l) => EN.test(l)); ok(!m.length, `${lang}: the tab and card have no English`, m.slice(0, 4)); }
    await openToday(page);
    o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, `${vw}x${vh} ${lang}: the question has no sideways overflow`, o);
    if (lang === "nl") { const t = await txt(); const m = t.split("\n").filter((l) => EN.test(l)); ok(!m.length, "nl: the question has no English", m.slice(0, 4)); }
    if ((vw === 360 && lang === "nl") || (vw === 412 && lang === "en")) await shot(page, `${lang}-${pal}-${vw}-question.png`);
    const s = await state(G); ok(s.svg && s.fit?.in && s.fit.marks, `${vw} ${lang} ${pal}: the real board fits the card (${s.fit?.w}x${s.fit?.h}), markers on it`, s.fit); await pick(page, bank.cs[s.index].length - 1); await baked(page);
    o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, `${vw}x${vh} ${lang}: the reveal has no sideways overflow`, o);
    if (lang === "nl") { const t = await txt(); const m = t.split("\n").filter((l) => EN.test(l)); ok(!m.length, "nl: the reveal has no English", m.slice(0, 4)); }
    if ((vw === 360 && lang === "nl") || (vw === 412 && lang === "en")) { await shot(page, `${lang}-${pal}-${vw}-reveal-wrong.png`); await G(() => { document.querySelector(".pz-screen").scrollTop = 99999; }); await sleep(100); await shot(page, `${lang}-${pal}-${vw}-reveal-wrong-2.png`); }
    ok(errs.length === 0, `${vw} ${lang}: no page errors`, errs); await ctx.close();
  }
  // ── 6. w55 r3 every bank puzzle's reveal words (the rule box and the Why), EN and NL, for every answer: nothing broken, empty or repeated; no formula
  // numbers (critic 1); no Why that only repeats the table (critic 3); never the bare "only the simulation" (critic 4-5); a number and its unit never split ──
  for (const lang of ["en", "nl"]) {
    const { page, G, errs, ctx } = await open(browser, { lang }); await toTab(page);
    const r = await G(async () => { const ui = window.__colonistGame.dailyUi.pz, out = { n: 0, bad: [], ex: {} }; await ui.open({ practice: true, index: 0 });
      for (let i = 0; i < ui.bank.list.length; i++) { await ui.open({ practice: true, index: i }); const p = ui.bank.list[i];
        for (let ci = 0; ci < p.c.length; ci++) { const e = ui.revealText(p, ci), t = `${e.lead ? e.lead + ": " : ""}${e.text}. ${e.whyText}. ${e.pick}`; out.n++;
          // w55 r4-r5 critic: a pick 8% or more behind that the box and the Why don't describe, or one they don't name at all, gets its own line, and that
          // line says its weak side (never praise only); never "no fixed rule"; never the generic road Why; no colon chains; an engine fact ends with
          // its conclusion ("…, so E"); robber: no "leader" when the others are level, no facts repeated identically, a reason
          const Lp = ui.letter(p, ci), re = new RegExp(`(^|[^A-Za-z])${Lp}([^A-Za-z]|$)`), strip = (x) => x.replace(/\b(win chance than|winkans dan) (your |jouw )?[A-E]\b|\bA (?=(trade|city|settlement|road|dev|point|Knight)\b)/g, "");
          const named = re.test(strip(e.text)) || re.test(strip(e.whyText)), said = re.test(strip(e.tier === 0 ? e.text.slice(e.text.indexOf(";") + 1) : e.text)) || re.test(strip(e.whyText));
          const tie = (() => { const o = p.vp.slice(1), top = Math.max(...o); return o.filter((v) => v === top).length > 1; })();
          const stats = (e.text + " " + e.whyText + " " + e.pick).match(/\((\d+\u00a0(pnt|pts?)(, )?)?(\d+\u00a0(kaart|kaarten|cards?))?\)/g) || [];
          const r4 = [ci > 0 && !e.pick && (!named || (p.c[0].w - p.c[ci].w >= 8 && !said)),
            !!e.pick && p.k !== "setup" && !/\b(maar|but|niets|nothing)\b|geen punt|no point/.test(e.pick),
            /no fixed rule|geen vaste regel|hold Largest army/.test(t), /room for your next settlement|ruimte voor je volgende dorp|^(Road toward|Weg richting)/.test(e.whyText),
            e.tier === 0 && !/(the simulation picks|de simulatie kiest|Only the simulation|Alleen de simulatie)/.test(e.text) && !/, (so|dus) [A-E]\b/.test(e.text),
            p.k === "robber" && ((tie && /\b(leader|leider)\b/.test(e.text)) || (stats.length > 1 && stats.every((x) => x === stats[0])) || !/(pnt|pts?|kaart|card|stippen|dots|niet|doesn't|allebei|both|geen kaarten|no cards|blijft vrij|stays free|alone)/.test(t)),
            /: /.test(e.text) || (e.whyText.match(/: /g) || []).length > 1 || /: /.test(e.pick) || [e.text, e.whyText, e.pick].some((x) => /\b([A-E])\. \1\b/.test(x)) || /\+ \d+[ \u00a0](wegen|weg|roads?) [A-E]\b/.test(t)].findIndex(Boolean);
          if (r4 >= 0) { out.bad.push([i, ci, `r4-${r4 + 1}`, t]); continue; }
          if (p.k !== "setup" && /^Road toward/.test(String(p.c[0].l)) && e.whyText && !/(the spot on|de plek op|^Reaches |^Bereikt )/.test(e.whyText)) { out.bad.push([i, ci, "r4-3 road", t]); continue; }
          const why = [/undefined|NaN|null|Infinity|\(\)|\.\.|  |—/, /\d \+ \d|= \d|\d\/4|− \d/, /\d (dots?|stippen|stip|points?|punten|punt|cards|kaarten)\b/, /From here the best|Vanaf hier wint/, /^(Only the simulation|Alleen de simulatie)/].findIndex((re) => re.test(/^\^/.test(re.source) ? e.text : t));
          if (why >= 0 || e.text.length < 12) out.bad.push([i, ci, why, t]); }
        if ([1, 2, 9, 23, 63, 77, 125].includes(i)) out.ex[i] = { rule: ui.revealText(p, p.c.length - 1).text, why: ui.revealText(p, p.c.length - 1).whyText, L: p.c.map((_, k) => ui.letter(p, k)), but: p.c.map((_, k) => ui.spotBut(p, k)) }; }
      return out; });
    ok(r.n > 500 && !r.bad.length, `${lang}: w55 r3-r5 all ${r.n} reveal texts (every bank puzzle, every answer): nothing broken, no formula numbers, no repeated win chances, no bare 'only the simulation', units unsplit; your pick named and its weak side said, no 'no fixed rule', no generic road Why, engine facts with their conclusion, robber facts that differ and no 'leader' in a tie, no colon chains or 'A. A'`, r.bad.slice(0, 4));
    const x = r.ex, nl = lang === "nl";
    ok(/^(The rule of thumb|De vuistregel)/.test(x[1].rule) && (nl ? /leunt op een 3 en een 12/ : /leans on a 3 and a 12/).test(x[1].rule), `${lang} p1: a tie on dots says what each road reaches (critic 5)`, x[1].rule);
    ok(!x[2].but.some((b) => /^(and|en) /.test(b)), `${lang} p2: no dangling 'and' under the dots`, x[2].but);
    // (2.0.60, the one Basis set: city first, so p9's settlement after a trade is an Advanced find and p23's city a Basic one)
    ok((nl ? /^punten en productie nu\. D \(\+1\u00a0punt en 8\u00a0stippen, na een ruil\) weegt zwaarder dan B \(\+1\u00a0punt en 7\u00a0stippen\)/ : /^points and production now\. D \(\+1\u00a0point and 8\u00a0dots, after a trade\) beats B \(\+1\u00a0point and 7\u00a0dots\)/).test(x[9].rule) && x[9].L[1] === "B", `${lang} p9: the Advanced rule in words, against the city the player likely picked (critic 1)`, x[9].rule);
    ok((nl ? /^stad, dorp, weg, kaart\. C \(stad\) gaat voor A \(dorp \+ 2[ \u00a0]wegen\)/ : /^city, settlement, road, card\. C \(city\) comes before A \(settlement \+ 2[ \u00a0]roads\)/).test(x[23].rule), `${lang} p23: the Basic order, a city first (the one Basis set)`, x[23].rule);
    ok((nl ? /^De vuistregel \(het vak met de meeste stippen\) kiest C of D .*; de simulatie kiest A, want C en D raken allebei Blaauw, A niet$/ : /^The rule of thumb \(the tile with the most dots\) picks C or D .*; the simulation picks A, because C and D both hit Blaauw, A doesn't$/).test(x[63].rule), `${lang} p63: robber engine-only says the rule of thumb's pick and whom A hits (critic 4)`, x[63].rule);
    ok(!x[77].why && x[77].rule.includes(`${x[77].L[1]} (`) && !x[77].rule.includes(`${x[77].L[2]} (`) && !/\d\/4/.test(x[77].rule), `${lang} p77: no hand-safety Why (the roads leave 7 too), the simulation's runner-up named first (critic 2, 6)`, x[77]);
    ok(!x[125].why, `${lang} p125: no Why that repeats the table (critic 3)`, x[125]);
    ok(errs.length === 0, `${lang}: no page errors`, errs); await ctx.close();
  }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
