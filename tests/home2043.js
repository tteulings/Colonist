// v2.0.43 the Key points (a block of the review's Spel tab under the Move quality table: src/post-home.js homeBlock, rules src/review/home-items.js).
//   node tests/home2043.js            the rules only (no browser)
//   node tests/home2043.js PORT       + the page in the app (server: node tests/serve.mjs ROOT PORT)
//   QUICK=1: 360x780 light only.  CALIB=1: also every calibration game (tests/evals/calib199) for the item-count histogram (slow).  VERBOSE=1: every check.
// Rules (node): each rule at its threshold edges (just under: no item; at it: an item), the fallback (nothing passed), the folding (a moment on the error's / named roll's turn,
//   an error inside a slide window), the ranking (effect, then z), at most 6 items, a headline that already says it (outplayed / close) is not repeated, the start rule = the
//   summed cost of the start picks (startCost) with START_TONE's colours, the AI theme check drops a theme against the verdict's direction (a "strong start" under "won despite a weak start").
//   v2.0.43 no outplayed item on the Spel tab (it only restated the table's Precisie row); the costliest move names its class, no margin.
// Page (browser), per game (r1 sparse, s117 fallback, sea rich, six 5-6 players), size (360x780, 412x923), language (en, nl), theme (light, dark):
//   - the first tab is Spel / Game, it opens by default, no tab is named "AI"; the header shows the result at once and one verdict box
//   - 0..6 item cards, or exactly one fallback card; never both, never empty; the item order does not change after it was set
//   - a verdict theme that is also an item shows once, as the item (not in the verdict box)
//   - the start item agrees with the table's Start row (startCost: the same number and colour; an item exactly when the cost reaches HM.startCost)
//   - every number on the page is a fact (data-fact) or an allowed turn / pick number / rank
//   - every item has a link; each link lands where it says (tab, selected mark, step, board)
//   - offline: the same items (the chat may differ); AI lines: at most one per item, no new items, an against-the-verdict theme is not shown
//   - no sideways scroll, nothing out of view; no console errors
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const port = +process.argv[2] || 0, ROOT = path.join(__dirname, ".."), FX = path.join(__dirname, "fixtures");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };

async function rules() {
  const H = await import(path.join(ROOT, "src/review/home-items.js"));
  const V = await import(path.join(ROOT, "src/review/verdict.js"));
  const VA = await import(path.join(ROOT, "src/review/verdict-ai.js"));
  const { HM } = H;
  const base = () => ({ won: false, n: 4, fair: 25, after: 25, prior: 25, picks: [], luck: 0, luckEv: null, winner: { id: 1, luck: 0, acc: 60, scored: 20 }, acc: 60, scored: 20, errs: [], rules: [], moments: [], line: [[0, 25], [5, 25], [10, 25], [15, 25]], vd: { kind: "even", sec: [] }, pts: 6, winnerPts: 10, second: 6, final: true });
  const ids = (I) => H.homeItems(I).items.map((x) => x.id);
  // constants: one source with the app
  ok(HM.luck === V.TH.luck, "luck threshold = verdict TH.luck", [HM.luck, V.TH.luck]);
  ok(HM.closeLost === V.TH.closeLost && HM.closeWon === V.TH.closeWon, "close thresholds = verdict TH");
  ok(HM.err === V.TH.mvCost, "error threshold = verdict TH.mvCost", [HM.err, V.TH.mvCost]);
  ok(HM.startCost === 10 && H.START_TONE.warn === -5 && H.START_TONE.bad === -15, "start: an item from a cost of 10; colours amber from -5, red from -15", [HM.startCost, H.START_TONE]);
  // nothing: the fallback
  { const r = H.homeItems(base()); ok(r.items.length === 0 && r.fallback && !r.pending, "a flat game: no item, the fallback"); }
  // luck
  { const I = base(); I.luck = -(HM.luck - 0.5); ok(!ids(I).includes("luck"), "luck just under the bar: no item"); I.luck = -HM.luck; ok(ids(I).includes("luck"), "luck at the bar: an item"); I.luck = HM.luck; ok(H.homeItems(I).items[0].up === true, "good luck: up"); }
  // winner's dice
  { const I = base(); I.winner.luck = HM.wluck - 1; ok(!ids(I).includes("wluck"), "winner luck under 30: none"); I.winner.luck = HM.wluck; I.luck = -16; ok(!ids(I).includes("wluck"), "winner 30 but < 2x own |16|: none"); I.luck = -15; ok(ids(I).includes("wluck"), "winner 30 and = 2x own 15: an item"); I.won = true; ok(!ids(I).includes("wluck"), "won: no winner's dice"); }
  // error
  { const I = base(); I.errs = [{ i: 7, t: 9, cost: HM.err - 0.1, margin: 1, clear: true }]; ok(!ids(I).includes("err"), "error 4.9: none"); I.errs[0].cost = HM.err; ok(ids(I).includes("err"), "error 5: an item");
    I.errs[0].clear = false; ok(!ids(I).includes("err"), "not a clear error (isClearError false): none");
    I.errs = [{ i: 7, t: 9, cost: 6, margin: 1, clear: true }, { i: 9, t: 11, cost: 8, margin: 2, clear: true }]; I.rules = [{ phase: "build", cost: -6, ids: [9] }, { phase: "trade", cost: -9, ids: [3] }];
    const e = H.errItem(I); ok(e.i === 9 && e.n === 2 && e.lesson === "build", "the costliest clear error, its count, the lesson of ITS phase only", e);
    I.rules = [{ phase: "build", cost: -4, ids: [9] }]; ok(H.errItem(I).lesson === null, "a lesson under the bar is not attached (never generic)"); }
  // start: the summed cost of the start picks (startCost <= 0), the choice, not the outcome against the fair share
  { const I = base(); I.startCost = -(HM.startCost - 0.6); ok(!ids(I).includes("start"), "start cost 9.4: none"); I.startCost = -(HM.startCost - 0.5); ok(ids(I).includes("start"), "start cost 9.5 (rounds to 10): an item");
    I.startCost = -12; I.picks = [{ n: 1, cost: 4 }, { n: 2, cost: 8 }]; const st = H.startItem(I); ok(st.pick === 2 && st.cost === 12 && st.eff === 12, "the costliest pick is named; effect = the cost", st);
    ok(st.tone === "warn" && H.startItem({ ...I, startCost: -15 }).tone === "bad", "tone: amber under 15, red from 15");
    ok(H.startToneOf(0) === "ok" && H.startToneOf(-4.4) === "ok" && H.startToneOf(-4.5) === "warn" && H.startToneOf(-14.4) === "warn" && H.startToneOf(-14.5) === "bad", "START_TONE: grey 0..-4, amber from -5, red from -15");
    I.startCost = null; I.after = 5; I.fair = 25; ok(!ids(I).includes("start"), "no start cost: no start item (the outcome vs the fair share is not a start item)"); }
  // moment
  { const I = base(); I.moments = [{ T: 8, d: -(HM.moment - 1), dice: -14, move: 0 }]; ok(!ids(I).includes("moment"), "moment 14: none");
    I.moments = [{ T: 8, d: -15, dice: -5, move: -5 }]; ok(!ids(I).includes("moment"), "moment 15 but own roll / move < 40%: none");
    I.moments = [{ T: 8, d: -15, dice: -6, move: -1 }]; ok(ids(I).includes("moment"), "moment 15 with own roll 40%: an item");
    I.moments = [{ T: 8, d: -20, dice: -12, move: 0 }, { T: 12, d: 15, dice: 0, move: 10 }]; ok(H.momentItem(I).two === true && H.momentItem(I).turns.join() === "8,12", "next within 6: the two together");
    I.moments[1].d = 14; I.moments.push({ T: 14, d: 13.9, dice: 9, move: 0 }); ok(H.momentItem(I).two === false, "next under the bar: alone");
    I.moments = [{ T: 8, d: -21, dice: -12, move: 0 }, { T: 12, d: 15, dice: 0, move: 10 }]; ok(H.momentItem(I).two === false, "beats the next by 6: alone"); }
  // slide
  { const I = base(); I.line = [[0, 40], [2, 40], [3, 30], [4, 20], [5, 15.5], [12, 15]]; ok(!ids(I).includes("slide"), "slide 24.5: none");
    I.line = [[0, 40], [2, 40], [3, 30], [4, 20], [5, 15], [12, 15]]; const s = H.slideItem(I, null); ok(s && s.d === -25 && s.a === 3 && s.b === 5, "slide 25 within 3 turns: an item", s);
    I.line = [[0, 40], [2, 38], [4, 36], [6, 34], [8, 15], [12, 15]]; ok(H.slideOf(I.line).b - H.slideOf(I.line).a + 1 <= HM.slideTurns, "the window is never longer than 6 turns");
    I.line = [[0, 40], [2, 40], [3, 30], [4, 20], [5, 15], [12, 15]]; ok(H.slideItem(I, { turns: [4] }) === null, "a moment inside the window: no slide"); ok(H.slideItem(I, { turns: [9] }) !== null, "a moment outside: the slide stays"); }
  // outplayed
  { const I = base(); I.winner.acc = 69.9; I.acc = 60; ok(!ids(I).includes("outplayed"), "gap 9.9: none"); I.winner.acc = 70; ok(ids(I).includes("outplayed"), "gap 10: an item");
    I.scored = HM.few - 1; ok(!ids(I).includes("outplayed"), "you under 8 scored moves: none"); I.scored = 20; I.winner.scored = 7; ok(!ids(I).includes("outplayed"), "winner under 8 scored: none");
    I.winner.scored = 20; I.vd = { kind: "outplayed", sec: [] }; ok(!ids(I).includes("outplayed"), "the headline says it already: not repeated");
    I.vd = null; ok(ids(I).includes("outplayed"), "gap 10 again: an item"); I.accShown = true; ok(!ids(I).includes("outplayed"), "the Accuracies on screen (the Spel table): the item would restate the Precisie row, none"); }
  // pattern
  { const I = base(); I.vd = { kind: "even", sec: [{ id: "card", score: 3 }] }; ok(ids(I).includes("pattern"), "a concrete theme under the headline: an item");
    I.vd = { kind: "card", sec: [{ id: "card", score: 3 }] }; ok(!ids(I).includes("pattern"), "the headline's own theme: none"); I.vd = { kind: "even", sec: [{ id: "turn" }, { id: "event" }] }; ok(!ids(I).includes("pattern"), "turn / event (the error and luck items): none");
    I.vd = { kind: "even", sec: [{ id: "strong" }] }; ok(!ids(I).includes("pattern"), "a grade / class theme is never an item"); }
  // close
  { const I = base(); I.pts = 7; I.winnerPts = 10; ok(!ids(I).includes("close"), "lost by 3: none"); I.pts = 8; ok(ids(I).includes("close"), "lost by 2: an item");
    I.won = true; I.pts = 10; I.second = 8; ok(!ids(I).includes("close"), "won by 2: none"); I.second = 9; ok(ids(I).includes("close"), "won by 1: an item"); I.vd = { kind: "close", sec: [] }; ok(!ids(I).includes("close"), "the headline is 'close': not repeated"); }
  // folding
  { const I = base(); I.errs = [{ i: 7, t: 9, cost: 8, margin: 1, clear: true }]; I.moments = [{ T: 9, d: -18, dice: 0, move: -12 }];
    let r = H.homeItems(I); ok(!r.items.some((x) => x.id === "moment") && r.items.find((x) => x.id === "err")?.moment?.T === 9 && r.items[0].eff === 18, "a moment on the error's turn joins the error (its effect taken)", r.items);
    I.errs = []; I.luck = -14; I.luckEv = { T: 9, d: -9 }; I.moments = [{ T: 9, d: -18, dice: -12, move: 0 }]; r = H.homeItems(I); ok(r.items.length === 1 && r.items[0].id === "luck" && r.items[0].moment, "a moment on the named roll joins the luck item");
    const J = base(); J.line = [[0, 40], [2, 40], [3, 30], [4, 20], [5, 15], [12, 15]]; J.errs = [{ i: 7, t: 2, cost: 6, margin: 1, clear: true }]; r = H.homeItems(J); ok(r.items.length === 1 && r.items[0].id === "slide" && r.items[0].nested?.i === 7, "an error in (or just before) the slide window is nested in it");
    J.errs[0].t = 9; r = H.homeItems(J); ok(r.items.length === 2, "an error outside the window stays its own item"); }
  // ranking and the cap
  { const I = base(); I.luck = -20; I.winner = { id: 1, luck: 45, acc: 80, scored: 20 }; I.errs = [{ i: 7, t: 9, cost: 12, margin: 1, clear: true }]; I.startCost = -11; I.picks = [{ n: 2, cost: 11 }]; I.moments = [{ T: 14, d: -16, dice: -10, move: 0 }];
    I.line = [[0, 40], [20, 40], [21, 30], [22, 20], [23, 10]]; I.vd = { kind: "even", sec: [{ id: "card", score: 4 }] }; I.pts = 9; I.winnerPts = 10;
    const r = H.homeItems(I); ok(r.all.length > HM.max && r.items.length === HM.max, "more than 6 fire: 6 shown", r.all.map((x) => x.id));
    ok(r.items.every((x, k) => k === 0 || r.items[k - 1].eff > x.eff || (r.items[k - 1].eff === x.eff && r.items[k - 1].z >= x.z)), "ranked by effect, ties by z", r.items.map((x) => [x.id, x.eff]));
    const a = H.homeItems(JSON.parse(JSON.stringify(I))).items.map((x) => x.id).join(); ok(a === r.items.map((x) => x.id).join(), "deterministic"); }
  // pending: only the start
  { const I = base(); I.final = false; I.luck = -30; I.startCost = -20; const r = H.homeItems(I); ok(r.pending && r.items.length === 1 && r.items[0].id === "start", "while measuring: only the start shows"); }
  // the AI check: against the verdict's direction
  { const S = { seat: 0, data: { vd: { kind: "despiteStart", base: "despiteStart", sec: [] } }, has: () => false, keyOf: (r) => r, v: () => null };
    ok(VA.contradictsVerdict({ title: "Sterke start", line: "", tone: "good" }, S), "'Sterke start' under 'Gewonnen ondanks zwakke start' is dropped");
    ok(!VA.contradictsVerdict({ title: "Zwakke start, sterk herstel", line: "", tone: "mid" }, S), "'weak start, strong recovery' stays");
    S.data.vd = { kind: "badluck", base: "badluck", sec: [] }; ok(VA.contradictsVerdict({ title: "The dice helped you", line: "", tone: "good" }, S), "'the dice helped' under bad luck is dropped");
    S.data.vd = { kind: "lucky", base: "lucky", sec: [] }; ok(VA.contradictsVerdict({ title: "Unlucky rolls", line: "", tone: "bad" }, S), "'unlucky' under lucky is dropped");
    ok(!VA.contradictsVerdict({ title: "Roads in the wrong place", line: "", tone: "bad" }, S), "an unrelated theme stays"); }
}

// ── the page ──
const GAMES = [["r1", path.join(FX, "post199/r1.json")], ["sea", path.join(FX, "board2010/sea.json")], ["six", path.join(FX, "board2010/six.json")]];
const CAL = path.join(__dirname, "evals/calib199"); const calOf = (s) => { try { const f = fs.readdirSync(CAL).find((x) => x.startsWith(s + "-")); return f ? path.join(CAL, f) : null; } catch (_) { return null; } };
if (calOf("s117")) GAMES.splice(1, 0, ["s117", calOf("s117")]);
const load = (file) => { const j = file.endsWith(".gz") ? JSON.parse(zlib.gunzipSync(fs.readFileSync(file))) : JSON.parse(fs.readFileSync(file, "utf8")); const { meta, format, v, calib, ...rec } = j; return { meta, rec }; };

const SCAN = () => {
  const root = document.querySelector("[data-kp-page]"); if (!root) return null;
  const vis = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.hidden) return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const iss = [], W = innerWidth;
  if (document.documentElement.scrollWidth > W + 1) iss.push(`page scrolls sideways ${document.documentElement.scrollWidth}>${W}`);
  document.querySelectorAll(".rv-scroll").forEach((s) => { if (s.scrollWidth > s.clientWidth + 1) iss.push(`scroller overflows ${s.scrollWidth}>${s.clientWidth}`); });
  root.querySelectorAll("*").forEach((el) => { if (!vis(el)) return; const r = el.getBoundingClientRect(); if (r.right > W + 1 || r.left < -1) iss.push(`out of view: ${el.tagName}.${String(el.className?.baseVal ?? el.className).slice(0, 24)}`); });
  // numbers: every digit is inside a fact, a rank, or an allowed "turn N" / "pick N" phrase
  const ALLOW = /(turns?|beurt(en)?|pick|keuze|nr\.?)\s*\d+(\s*[–-]\s*\d+)?((\s*(and|en)\s*\d+))?/gi, bad = [];
  const tw = document.createTreeWalker(root, 4);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { const el = n.parentElement; if (!el || el.closest("[data-fact], .rk, svg, [data-hmchat], .mk-ring, .px-sb, .pc-av, .kp-head .px-sd") || !vis(el)) continue; const t = n.nodeValue; if (/\d/.test(t)) bad.push(t.trim()); }
  const own = root.cloneNode(true); own.querySelectorAll("[data-fact], .rk, svg, [data-hmchat]").forEach((e) => e.replaceWith(" N ")); const RES = /\b(?:Lumber|Brick|Wool|Grain|Ore|Hout|Baksteen|Wol|Graan|Erts)\s+\d+(?:\s*\+\s*\d+)*/gi; // (a spot by its tiles: "Brick 3", as facts199-ui allows)
  const txt = own.textContent.replace(ALLOW, " ").replace(RES, " ").replace(/\s+/g, " ");
  const loose = (txt.match(/[^\s]*\d[^\s]*/g) || []).slice(0, 6);
  const head = document.querySelector(".gm-head"); // v2.0.43 the Spel tab's header (the end screen's) and its verdict
  return { iss: [...new Set(iss)], loose, n: root.dataset.hmn, cards: [...root.querySelectorAll("[data-hm]")].map((c) => ({ id: c.dataset.hm, go: c.dataset.hmgo || c.querySelector("[data-hmgo]")?.dataset.hmgo || null, ai: c.querySelectorAll(".kp-ai").length, txt: c.innerText.replace(/\s+/g, " ") })),
    head: { res: head?.querySelector(".gs-rhead h3")?.innerText || "", score: (() => { const s = head?.querySelector(".gs-rhead h3"); /* w44 the header is ONE line: "Groen wins · you 2nd" */ if (!s) return 0; const rg = document.createRange(); rg.selectNodeContents(s); const t = []; for (const q of rg.getClientRects()) { const y = Math.round(q.top); if (q.width > 1 && !t.some((x) => Math.abs(x - y) < 5)) t.push(y); } return t.length; })(), acc: !!document.querySelector(".px-qt tfoot tr.ac td.you b"), nvd: document.querySelectorAll(".rv-scroll .px-vd").length, vdh: head?.querySelector(".px-vdh, .px-vd b")?.innerText || "", vdl: head?.querySelector(".px-vdl")?.innerText || "" },
    fb: root.querySelectorAll("[data-hm=fallback]").length, pend: root.querySelectorAll("[data-hmpend]").length };
};

async function page() {
  const { chromium } = require("playwright");
  const b = await chromium.launch();
  const SIZES = process.env.QUICK ? [[360, 780]] : [[360, 780], [412, 923]], THEMES = process.env.QUICK ? ["light"] : ["light", "dark"];
  const order = {}; // game -> the item order seen (the same in every view)
  for (const [w, h] of SIZES) for (const lang of ["en", "nl"]) for (const th of THEMES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    await ctx.route("**/katan-recap-fn.azurewebsites.net/**", (r) => r.abort()); // never the live function
    for (const [short, file] of GAMES) {
      const tag = `${w}x${h} ${lang} ${th} ${short}`, { meta, rec } = load(file);
      const pg = await ctx.newPage(); const errors = []; pg.on("pageerror", (e) => errors.push(e.message)); pg.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
      await pg.addInitScript(({ l, th }) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.palette", th === "dark" ? "night" : "light"); }, { l: lang, th });
      await pg.goto(`http://localhost:${port}/`); await pg.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      await pg.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await pg.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id);
      const opened = await pg.waitForSelector(".rv .rv-tabs", { timeout: 120000 }).then(() => true, () => false); ok(opened, `${tag}: the review opens`); if (!opened) { await pg.close(); continue; }
      await sleep(300);
      const G = (fn, a) => pg.evaluate(fn, a);
      // at once: the first tab, the headline card
      const t0 = await G(() => ({ tab: window.__colonistGame._rvTab, tabs: [...document.querySelectorAll(".rv-tabs [data-rvt]")].map((b) => ({ k: b.dataset.rvt, t: b.innerText.trim() })), head: !!document.querySelector(".gm-head .gs-rhead"), kp: !!document.querySelector("[data-kp-page]") }));
      ok(t0.tab === "game" && t0.tabs[0]?.k === "game" && t0.tabs[0].t === (lang === "nl" ? "Spel" : "Game") && t0.tabs.map((x) => x.k).join() === "game,start,moves,strategy,luck,ai", `${tag}: Spel is the first tab (Spel · Start · Zetten · Strategie · Geluk · AI) and opens by default, with the key points`, t0);
      ok(t0.tabs.at(-1)?.k === "ai" && t0.tabs.at(-1).t === "AI" && t0.tabs.filter((x) => /\bAI\b/.test(x.t)).length === 1, `${tag}: the AI tab is back, as the last tab (v2.0.43)`, t0.tabs.at(-1));
      ok(t0.head, `${tag}: the result shows at once`);
      // order: fixed once, never changes
      const seen = []; let ready = false;
      for (let i = 0; i < 700 && !ready; i++) {
        const s = await G(() => { const g = window.__colonistGame, L = g._hmLast; let r = false; try { const LK = g._lkState?.(); r = !!g._rvReviewComplete?.(g._rvPid) && (!LK || LK.na || LK.done || LK.stopped || !LK.run); } catch (_) {} return { r, ids: L && !L.pending ? L.ids.join() : null, pend: !!L?.pending, start: L?.ids?.join() }; });
        if (s.pend) ok(!s.start || s.start === "start", `${tag}: while measuring only the start shows`, s.start);
        if (s.ids != null && seen[seen.length - 1] !== s.ids) seen.push(s.ids);
        ready = s.r; if (!ready) await sleep(300);
      }
      await sleep(1200); await G(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(300);
      const S = await G(SCAN);
      if (!S) { ok(false, `${tag}: the page draws`); await pg.close(); continue; }
      const fin = await G(() => window.__colonistGame._hmLast?.ids.join());
      ok(seen.length <= 1 || seen.every((x) => x === fin), `${tag}: the item order never changed once set`, seen);
      ok(S.head.res && S.head.vdh && S.head.acc && S.head.nvd === 1, `${tag}: Spel: the result, ONE verdict box, the Accuracy in the table`, S.head);
      ok(S.head.score === 1, `${tag}: the header line (who won · your place) stays on one line`, S.head);
      const items = S.cards.filter((c) => c.id !== "fallback");
      ok(items.length <= 3 && ((items.length === 0) === (S.fb === 1)) && S.fb <= 1 && S.pend === 0, `${tag}: 0..3 short lines (KP_MAX) or exactly one fallback card`, { n: items.length, fb: S.fb });
      ok(!S.cards.some((c) => c.id === "outplayed") && !S.cards.some((c) => /\bmargin\b|\bmarge\b/i.test(c.txt)), `${tag}: no outplayed item (the table above shows the Accuracies), no margin jargon`, S.cards.map((c) => c.id));
      ok(S.cards.every((c) => c.go), `${tag}: every card has a link`, S.cards.filter((c) => !c.go).map((c) => c.id));
      ok(!S.loose.length, `${tag}: every number is a fact`, S.loose);
      ok(!S.iss.length, `${tag}: layout: nothing out of view, no sideways scroll`, S.iss.slice(0, 4));
      const key = `${short}`; if (order[key] == null) order[key] = fin; ok(order[key] === fin, `${tag}: the same items in every size, language and theme`, [order[key], fin]);
      // v2.0.43 the start item = the table's Start row: the same number (startCost, the choice cost) and the same START_TONE colour
      { const q = await G(async () => { const g = window.__colonistGame, me = g._rvPid; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 400)); const td = document.querySelector(`[data-qstart] td[data-st="${me}"] b.px-d`), c = document.querySelector('[data-hm="start"]'), cb = c?.querySelector("b.px-d"); const tone = (b) => (b ? (b.classList.contains("dn") ? "dn" : b.classList.contains("wn") ? "wn" : "z") : null); const tx = (e) => (e ? e.textContent.replace(/[▲▼]/g, "").trim() : null); return { cell: tx(td), ct: tone(td), item: tx(cb), it: tone(cb), want: window.__postFacts.text(`startCost:${me}`), txt: c ? c.innerText.replace(/\s+/g, " ") : null }; });
        ok(q.cell == null || q.cell === q.want, `${tag}: the table's Start cell = startCost`, q);
        if (q.txt) { ok(q.item === q.want && q.it === q.ct, `${tag}: the start item = the table's Start row (number and colour)`, q); ok(!/fair share|eerlijk deel/i.test(q.txt), `${tag}: the start item has no fair-share wording`, q.txt); } }
      // links: each lands where it says
      for (const c of S.cards) {
        const go = JSON.parse(c.go || "null"); if (!go) continue;
        await G(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(250);
        await pg.click(`[data-hm="${c.id}"][data-hmgo], [data-hm="${c.id}"] [data-hmgo]`).catch(() => {}); await sleep(700);
        const at = await G(() => { const g = window.__colonistGame; return { tab: g._rvTab, step: g._rvStep, board: !!g._pxBoardEl?.isConnected, sel: g._mbSel?.i ?? null }; });
        const want = { luck: (a) => a.tab === "luck", wluck: (a) => a.tab === "luck", err: (a) => (a.tab === "moves" && a.sel === go.err) || a.step != null, start: (a) => a.tab === "start", moment: (a) => a.board || a.step != null, slide: (a) => a.tab === "game", outplayed: (a) => a.tab === "game", pattern: (a) => a.tab === "strategy", close: (a) => a.tab === "strategy", fallback: (a) => a.step != null || a.board }[c.id];
        ok(!want || want(at), `${tag}: the ${c.id} link lands`, { go, at });
        if (at.board) await G(() => { const g = window.__colonistGame; g._pxBoardEl?.querySelector("[data-pxbx], .px-bx, button[aria-label]")?.click(); }); if (at.step != null) await G(() => { const g = window.__colonistGame; g._rvStep = null; });
      }
      // AI lines: a recorded answer with one theme against the verdict and one that fits an item: at most one line per item, no new item
      if (w === 360 && th === "light") {
        const ai = await G(async () => {
          const g = window.__colonistGame, PM = await import("/src/post-model.js"), m = PM.modelOf(g, g._rvPid), X = m.F, me = g._rvPid, vd = X.data.vd;
          const luck = X.has(`luck:${me}`) ? `luck:${me}` : null; const th = [];
          th.push({ about: "strong", tone: "good", title: g._rvLang?.() === "nl" ? "Sterke start" : "A strong start", line: "", refs: [] });
          if (luck) th.push({ about: "new", tone: X.v(luck) < 0 ? "bad" : "good", title: (document.documentElement.lang || "en").startsWith("nl") ? "Geluk telde mee" : "Luck counted", line: `${(document.documentElement.lang || "en").startsWith("nl") ? "geluk" : "luck"} {${luck}}`, refs: [luck] });
          g._rv.vdAi = { pid: me, lang: (await import("/src/review/ai-lang.js").catch(() => ({}))).recapLang?.() || ((document.documentElement.lang || "en").startsWith("nl") ? "nl" : "en"), at: Date.now(), ok: 1, themes: th }; g._vdAiMemo = null;
          g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 400));
          return { n: document.querySelector("[data-kp-page]").dataset.hmn, lines: document.querySelectorAll("[data-kp-page] .kp-ln").length, per: [...document.querySelectorAll("[data-hm]")].map((c) => c.querySelectorAll(".kp-ai").length), strong: [...document.querySelectorAll(".kp-ai, .kp-lnai")].some((e) => /strong start|sterke start/i.test(e.innerText)), hard: ["start", "hopeless", "despiteStart"].includes(vd?.kind) || ["start", "hopeless", "despiteStart"].includes(vd?.base) };
        });
        ok(String(ai.n) === String(S.n) && ai.lines <= 3, `${tag}: AI lines add no rule item; at most 3 key points in all (w44: an AI theme may fill a free line)`, [ai.n, S.n, ai.lines]); ok(ai.per.every((k) => k <= 1), `${tag}: at most one AI line per item`, ai.per);
        if (ai.hard) ok(!ai.strong, `${tag}: 'strong start' not shown under a hard-start verdict`);
        await G(() => { const g = window.__colonistGame; g._rv.vdAi = null; g._vdAiMemo = null; });
      }
      // offline: the same items
      if (w === 360 && th === "light") {
        await ctx.setOffline(true); await G(() => { window.dispatchEvent(new Event("offline")); const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(500);
        const off = await G(SCAN); await ctx.setOffline(false);
        ok(off && JSON.stringify(off.cards.map((c) => c.txt)) === JSON.stringify(S.cards.map((c) => c.txt)), `${tag}: offline: the same page`, off?.cards.map((c) => c.id));
        // the chat opens (collapsed by default)
        const ch = await G(async () => { const b = document.querySelector("[data-hmchattog]"); if (!b) return { none: true }; const was = b.getAttribute("aria-expanded"); b.click(); await new Promise((r) => setTimeout(r, 500)); return { was, open: !!document.querySelector("[data-hmchat].open [data-aiask]") }; });
        ok(ch.none || (ch.was === "false" && ch.open), `${tag}: the chat is collapsed and opens`, ch);
        await G(() => { const g = window.__colonistGame; g._hmChat = false; });
      }
      ok(!errors.length, `${tag}: no console errors`, errors.slice(0, 3));
      await pg.close();
    }
    await ctx.close();
  }
  console.log("items per game:", JSON.stringify(order));
  // the item count over the calibration games (it must vary)
  if (process.env.CALIB) {
    const files = fs.readdirSync(CAL).filter((f) => f.endsWith(".json.gz")).sort().map((f) => path.join(CAL, f)).concat([path.join(FX, "post199/r1.json"), path.join(FX, "post199/r2.json")]);
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: "block" }); await ctx.route("**/katan-recap-fn.azurewebsites.net/**", (r) => r.abort());
    const hist = {}, fires = {}, rows = [];
    for (const file of files) {
      const { meta, rec } = load(file), pg = await ctx.newPage();
      await pg.addInitScript(() => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", "en"); localStorage.setItem("colonist.intro", "done"); });
      await pg.goto(`http://localhost:${port}/`); await pg.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      await pg.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await pg.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await pg.waitForSelector(".rv .rv-tabs", { timeout: 300000 }).catch(() => {});
      let r = null; for (let i = 0; i < 900 && !r; i++) { r = await pg.evaluate(() => { const g = window.__colonistGame; try { const LK = g._lkState?.(); if (!(g._rvReviewComplete?.(g._rvPid) && (!LK || LK.na || LK.done || LK.stopped || !LK.run))) return null; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); return g._hmLast; } catch (_) { return null; } }); if (!r) await sleep(300); }
      const k = r ? r.ids.length : -1; hist[k] = (hist[k] || 0) + 1; (r?.all || []).forEach((id) => { fires[id] = (fires[id] || 0) + 1; }); rows.push(`${path.basename(file).split("-")[0]} ${k} ${r ? r.ids.join(",") : "?"}${r?.fallback ? " (fallback)" : ""}`);
      await pg.close();
    }
    console.log(rows.join("\n")); console.log("histogram (items per game):", JSON.stringify(hist)); console.log("fires (before folding and the cap):", JSON.stringify(fires));
    ok(Object.keys(hist).filter((k) => k !== "-1").length >= 3, "the item count varies over the calibration games", hist);
    ok(!hist[-1], "every calibration game reaches its final page", hist);
    await ctx.close();
  }
  await b.close();
}

(async () => {
  await rules();
  if (port) await page();
  console.log(`${fails ? "FAILED" : "OK"} home2043: ${total - fails}/${total}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
