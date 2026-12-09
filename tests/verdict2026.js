// v2.0.25 THE WHY-VERDICT ("Kansloos vanaf het begin", "Dikke pech", ...), v2.0.26 as THEMES ("Je miste steden", "Ingebouwd: geen ruimte meer", ...): src/review/verdict.js (the catalogue,
// whyVerdict, detectThemes), its measurements (src/review/verdict-data.js), its facts (src/post-facts.js verdictFacts) and its block on the Overview verdict card and at the top of the AI tab (src/post-ui.js vdBlock).
//   node tests/verdict2026.js PORT        (server: node tests/serve.mjs ROOT PORT)   PORT omitted: only the unit tests
//   env FILES=a.json,b.json.gz  extra saved games to check · SHOTS=dir  screenshots of the verdict card (dsf 2) · CALIB=n  only the first n calibration games (0: none)
// 1. unit tests of the rule on synthetic fact sets (every bucket, every threshold edge, no luck run, 5 players), of every theme (at and just below its threshold), several themes at once,
//    and of the measurements (the move a decision missed, the move themes' scaled cost, free spots / built in / the points ceiling on a tiny board)
// 2. UI on tests/fixtures/post199 + tests/fixtures/board2010 at 360x780 NL light and 412x923 EN night: the headline, its line and the theme lines render, every number is a fact (data-fact) equal
//    to the store, the line names the same facts the rule read, NL has no English and EN no Dutch, no horizontal overflow, the headline is one line and every other line at most 2 lines;
//    the AI tab opens with the same block. Then the calibration games (tests/evals/calib199, every seat through the post-game model): the distribution of the headline and the theme lines.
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
  // ── 1b. the themes ──
  const T = V.TH, D = await import(path.join(ROOT, "src/review/verdict-data.js")), AS = await import(path.join(ROOT, "src/review/ai-strat.js"));
  const TV = (o) => W({ ...base, ...o }), ids = (r) => (r ? r.themes.map((t) => t.id) : []), fires = (o, id) => ids(TV(o)).includes(id);
  const mvAt = (k, n, cost, top = 0) => ({ mv: { [k]: { n, cost, top } } });
  for (const k of V.MOVE_THEMES) {
    ok(fires(mvAt(k, T.mvN, T.mvCost), k), `theme ${k}: ${T.mvN} moves costing ${T.mvCost}% fire`);
    ok(!fires(mvAt(k, T.mvN, T.mvCost - 1), k), `theme ${k}: ${T.mvCost - 1}% is below the threshold`);
    ok(!fires(mvAt(k, 1, T.mvCost + 2, T.mvOne - 1), k) && fires(mvAt(k, 1, T.mvOne, T.mvOne), k), `theme ${k}: one move fires only at ${T.mvOne}% or more`);
    ok(!fires({ ...mvAt(k, 4, 30, 10), thin: true }, k), `theme ${k}: silent with too few scored moves`);
  }
  ok(fires({ box: { n: T.boxTurns, T: 16 } }, "boxed") && !fires({ box: { n: T.boxTurns - 1, T: 10 } }, "boxed") && !fires({ box: { n: T.boxTurns, T: 20 } }, "boxed"), "theme boxed: enough turns and a large enough share of the game");
  ok(fires({ ceil: { max: 9 } }, "ceiling") && !fires({ ceil: { max: 10 } }, "ceiling") && !fires({ won: true, ceil: { max: 9 } }, "ceiling"), "theme ceiling: below the target, never in a won game");
  const stk = (n, T2, next, res = "ore") => ({ stuck: { n, T: T2, next, res } });
  ok(fires(stk(T.stuckTurns, 12, T.stuckTurns - T.stuckGap), "stuck") && !fires(stk(T.stuckTurns, 12, T.stuckTurns - T.stuckGap + 1), "stuck") && !fires(stk(T.stuckTurns - 1, 10, 0), "stuck") && !fires(stk(T.stuckTurns, 13, 0), "stuck"), "theme stuck: turns, share and more than any other player");
  ok(T.stuckHand === AS.STALL_HAND, "theme stuck: the hand size shown is the one ai-strat counts with");
  ok(fires({ disc: { n: T.discard, next: T.discard - T.discardGap } }, "discard") && !fires({ disc: { n: T.discard - 1, next: 0 } }, "discard") && !fires({ disc: { n: 14, next: 12 } }, "discard"), "theme discard: enough cards and more than anyone else");
  ok(fires({ rob: { n: T.robbed, next: T.robbed - T.robbedGap } }, "robbed") && !fires({ rob: { n: T.robbed - 1, next: 0 } }, "robbed") && !fires({ rob: { n: 14, next: 11 } }, "robbed"), "theme robbed: enough cards and more than anyone else");
  { const sc = (n, other, wait) => ({ scarce: { res: "ore", n, other, T: 15 }, stuck: { n: 1, T: 14, next: 0, res: wait } });
    ok(fires(sc(T.resLow, T.resOther, "ore"), "scarce") && !fires(sc(T.resLow + 1, 20, "ore"), "scarce") && !fires(sc(0, T.resOther - 1, "ore"), "scarce") && !fires(sc(0, 20, "wheat"), "scarce") && !fires({ ...sc(0, 20, "ore"), scarce: { res: "ore", n: 0, other: 20, T: T.resTurns - 1 } }, "scarce"), "theme scarce: few cards, another player many, and it is what you waited for"); }
  const lab = (pl, bl, o = {}) => ({ k: "build", cls: "mistake", vc: "clear", gp: 4, x: { label: pl, best: { label: bl } }, ...o });
  // composed themes (built for the game from its own numbers)
  { const tp = (cost, moves, kind = "city") => ({ moves, top: { t: 14, cost, pk: "end", bk: "city", kind } });
    ok(fires(tp(T.turnCost, -T.turnCost / T.turnShare), "turn") && !fires(tp(T.turnCost - 1, -10), "turn") && !fires(tp(T.turnCost, -30), "turn") && !fires({ ...tp(12, -15), thin: true }, "turn"), "composed turn: one move >= turnCost% and >= turnShare of the moves");
    ok(!fires({ ...tp(12, -15), ...mvAt("city", 1, 12, 12) }, "turn") && fires({ ...tp(12, -15), ...mvAt("city", 2, 14, 12) }, "turn"), "composed turn: silent when a move theme already names that one move");
    const r = TV(tp(12, -15)); ok(r.kind === "turn" && r.base === "moves" && TV({ ...tp(12, -15), ...mvAt("settle", 2, 6) }).kind === "settle", "composed turn: names the moves' cost when no catalogue move theme does", r.kind);
    const cd = (luck, nums = [{ num: 6, obs: 2, exp: 9 }]) => ({ luck, cold: { nums, obs: nums.reduce((x, y) => x + y.obs, 0), exp: nums.reduce((x, y) => x + y.exp, 0) } });
    ok(fires(cd(-T.coldLuck), "cold") && !fires(cd(-T.coldLuck + 1), "cold") && !fires({ ...cd(-12), luck: null }, "cold"), "composed cold: only when your luck cost you (luck run measured)");
    const rc = TV({ ...cd(-12, [{ num: 6, obs: 1, exp: 9 }, { num: 8, obs: 2, exp: 9 }]), moves: -3 }); ok(rc.themes.some((t) => t.id === "cold" && t.nums.join() === "6,8") && rc.kind === "badluck" && rc.sec[0].id === "cold", "composed cold: two numbers, a line under 'Bad luck'", rc); }
  { const AM = await import(path.join(ROOT, "src/review/ai-mech.js")); void AM;
    const raw = { n: 2, r0: null, hexes: [{ id: 0, res: "wood", num: 6 }, { id: 1, res: "ore", num: 8 }, { id: 2, res: "wheat", num: 2 }], nodes: [{ nb: [1], hx: [0, 1, 2], ports: [] }, { nb: [0], hx: [1], ports: [] }], edges: [{ a: 0, b: 1 }], ev: [[0, "b", 0, "s", 0], [9, "b", 1, "s", 1]] };
    const c = D.coldDice(raw, { 6: 2, 8: 6, 2: 0 }, 72, 0); ok(c && c.nums.length === 1 && c.nums[0].num === 6 && c.nums[0].exp === 10 && c.obs === 2, "measure: cold dice: the 6 came 2 of 10 expected, the 8 came often enough, the 2 is too rare to judge", c);
    const tm = D.topMiss([lab("End turn", "City on X", { gp: 6, t: 9 }), lab("Road a", "Road b", { gp: 11, t: 14 }), lab("Road a", "City on Y", { gp: 20, cls: "close", t: 3 })], 0.5); ok(tm && tm.t === 14 && tm.cost === 6 && tm.pk === "road" && tm.bk === "road" && tm.kind === "road", "measure: the one move that cost the most (weaker moves only, scaled)", tm); }
  // several at once: the headline and the lines
  { const r = TV({ moves: -20, luck: -12, ...mvAt("city", 3, 9, 4), box: { n: 8, T: 20 }, disc: { n: 12, next: 4 } });
    ok(r.base === "moves" && r.kind === "city" && r.show === "theme" && r.tone === "bad", "multi: the moves are the biggest cost, a missed city names them", r);
    ok(r.sec.map((t) => t.id).join() === "badluck,boxed,discard", "multi: luck, built in and discards are the lines under it (strongest first)", r.sec.map((t) => t.id));
    ok(!r.sec.some((t) => t.id === "moves") && !r.themes.some((t) => t.id === "moves"), "multi: no vague 'moves' theme when a concrete move theme explains them"); }
  { const r = TV({ moves: -20, box: { n: 10, T: 20 } }); ok(r.kind === "boxed" && r.base === "moves", "multi: no move theme, a board theme that is clear enough takes the headline from 'moves'", r.kind); }
  { const r = TV({ moves: -20 }); ok(r.kind === "moves" && !r.sec.length, "fallback: nothing concrete: 'Your moves cost the most', no lines", r); }
  { const r = TV({ moves: -3, scarce: { res: "ore", n: 0, other: 20, T: 15 }, stuck: { n: 1, T: 14, next: 0, res: "ore" } }); ok(r.kind === "even" && r.sec.map((t) => t.id).join() === "scarce", "multi: a weak theme stays a line under 'No single clear cause'", r); }
  { const r = TV({ moves: -3, ceil: { max: 8 } }); ok(r.kind === "ceiling" && r.base === "even", "multi: a clear board theme replaces 'No single clear cause'", r.kind); }
  { const r = TV({ after: 9, peak: 20, luck: -14, ceil: { max: 8 }, rob: { n: 12, next: 3 }, ...mvAt("settle", 2, 6) });
    ok(r.kind === "hopeless" && !r.sec.some((t) => t.id === "start") && r.sec.length === 3 && r.sec[0].id === "badluck", "multi: kansloos keeps the headline, the lines skip the hard start (same thing) and are capped", r.sec.map((t) => t.id)); }
  { const r = TV({ won: true, luck: 22, ...mvAt("card", 2, 8), ceil: { max: 5 } }); ok(r.kind === "lucky" && r.sec.map((t) => t.id).join() === "card" && V.themeTone("card", true) === "mid" && V.themeTone("card", false) === "bad" && V.themeTone("lucky", true) === "good", "multi: a won game keeps its headline, a fault is a neutral line, no ceiling", r.sec); }
  { const r = TV({ thin: true, moves: -30, box: { n: 9, T: 18 } }); ok(r.kind === "boxed" && V.vdParts(r, true).join() === "theme,luck" && V.vdParts(TV({ moves: -20, ...mvAt("road", 2, 9) }), true).join() === "theme,moves", "parts: a concrete headline: its line, then the moves (the luck when the moves are not judged)", r.kind); }
  ok(TV({ moves: -12, ...mvAt("city", 1, 9, 9) }).kind === "city" && V.vdHead(TV({ moves: -12, ...mvAt("city", 1, 9, 9) }), "nl", { one: true }) === "Je miste een stad" && V.themeTitle("stuck", "nl", { res: "ore" }) === "Vast: wachten op erts" && V.themeTitle("stuck", "en") === "Stuck with cards in hand" && V.themeTitle("scarce", "en", { res: "wheat" }) === "Hardly any Grain", "words: the user's own words and the resource in a title");
  // every theme has its words in both languages: a title, a line (not for the outcome themes: their line is the base parts), a short line; no digits, no em-dash, the title fits one line
  for (const lg of ["en", "nl"]) {
    for (const id of V.CATALOGUE) {
      const tt = V.themeTitle(id, lg, { res: "ore" }), w = V.VD_WORDS[lg].th[id] || {};
      ok(tt && tt.length <= 36, `words: ${lg} ${id} has a short title`, tt);
      if (V.CONCRETE.includes(id)) ok(w.l && w.s && (!V.MOVE_THEMES.includes(id) || (w.l1 && w.s1)), `words: ${lg} ${id} has a line and a short line (and one-move forms)`, w);
      else if (!["hopeless", "even", "play", "loose"].includes(id)) ok(!!w.s, `words: ${lg} ${id} has a short line`, w);
      ok(!/\d|—/.test(Object.values(w).join(" ") + tt), `words: ${lg} ${id} has no digit and no em-dash`, w);
    }
  }
  // the measurements
  ok(D.missOf(lab("Road from A to B", "City on Grain 8")) === "city" && D.missOf(lab("End turn", "Bank trade 4 Ore → Brick, then Settlement on X")) === "settle" && D.missOf(lab("End turn", "Play Knight")) === "card"
    && D.missOf(lab("End turn", "Bank trade 4 Ore → Brick")) === "spend" && D.missOf(lab("Road from A to B", "Road from C to D")) === "road" && D.missOf(lab("City on X", "City on Y")) === null, "measure: the move a decision missed, from what the review found better");
  { const ds = [lab("End turn", "City on Grain 8", { gp: 6 }), lab("Road a", "City on Y", { gp: 4, cls: "could", vc: "slight" }), lab("Road a", "City on Y", { gp: 9, cls: "close" }), lab("Road a", "City on Y", { gp: 9, k: "setup" })];
    const mt = D.moveThemes(ds, 0.5); ok(mt.city && mt.city.n === 2 && mt.city.cost === 5 && mt.city.top === 3, "measure: move themes count weaker moves only (no close call, no set-up pick) and scale the cost like the moves total", mt); }
  { // a line of 8 nodes, every node on one numbered tile: seat 0 at node 0; seat 1 at node 2 boxes it in, a seat-0 road past it does not help (nodes beyond an opponent's piece are not reached)
    const raw = { n: 2, r0: null, hexes: [{ id: 0, res: "wood", num: 8 }], nodes: Array.from({ length: 8 }, (_, i) => ({ nb: [i - 1, i + 1].filter((x) => x >= 0 && x < 8), hx: [0], ports: [] })), edges: Array.from({ length: 7 }, (_, i) => ({ a: i, b: i + 1 })), ev: [[0, "b", 0, "s", 0], [1, "b", 0, "r", 0], [3, "b", 1, "s", 2], [8, "b", 0, "r", 0]] };
    ok(D.freeSpots(raw, (await import(path.join(ROOT, "src/review/ai-mech.js"))).stateAt(raw, 1), 0, 2) === 2, "measure: two free spots within two roads before the other player builds");
    const bx = D.boxedIn(raw, 0); ok(bx.T === 8 && bx.n === 6, "measure: built in from turn 3 on (6 of 8 turns)", bx);
    const ce = D.ceilingOf(raw, 0, Array(9).fill(1)); ok(ce && ce.max === 2, "measure: the points ceiling: one settlement that can become a city, no free spot", ce); }
  // the themes for the AI recap and chat: the same themes, titles filled with the game's numbers; the Function's prompt may add at most one theme of its own
  { const vd = W({ ...base, luck: -12, moves: -20, top: { t: 14, cost: 12, pk: "end", bk: "city", kind: "city" }, cold: { nums: [{ num: 6, obs: 1, exp: 9 }, { num: 8, obs: 2, exp: 9 }], obs: 3, exp: 18 } });
    vd.refs = { turn: { t: "a", cost: "b" }, cold: { num1: "c", num2: "f", obs: "d", exp: "e" } };
    const ai = V.themesForAI(vd, (r) => ({ a: 14, b: -12, c: 6, f: 8, d: 3, e: 18 })[r], { luckPct: -12 });
    ok(ai[0].id === "turn" && ai[0].role === "headline" && ai[0].title === "Turn 14 cost the most" && ai[0].composed && ai.find((t) => t.id === "cold")?.title === "Your 6 and 8 hardly rolled" && ai.find((t) => t.id === "badluck")?.numbers.luckPct === -12, "AI facts: the shown themes with their numbers, composed ones marked", ai);
    const fn = fs.readFileSync(path.join(ROOT, "azure/recap-fn/src/functions/recap.js"), "utf8"), rf = fs.readFileSync(path.join(ROOT, "src/review/recap-facts.js"), "utf8");
    ok(/const THEMES = .*at most ONE extra theme/.test(fn) && (fn.match(/VERDICT \+ THEMES \+ NO_NUMBERS/g) || []).length === 3 && /whyThemes/.test(rf) && /whyThemes/.test(fs.readFileSync(path.join(ROOT, "src/review-ai.js"), "utf8")), "AI facts: recap and chat carry whyThemes, every prompt has the THEMES rule (one extra theme at most, given facts only)"); }
  // v2.0.32 a fair-share start is no "despite your start" (live game v2.0.31: after 25% = fair 25%, the picks gave up 41% against the best picks found, luck +32%)
  { const PF = await import(path.join(ROOT, "src/post-facts.js")), VA = await import(path.join(ROOT, "src/review/verdict-ai.js"));
    const gOf = (after) => ({ players: [0, 1, 2, 3].map((id) => ({ id })), _rvLook: () => ({ steps: [{ S: 1, b: [after / 100, 0.25, 0.25, 0.25] }] }) });
    const AOf = () => ({ bySeat: { 0: { raw: { start: 41, errors: 10, other: 18 } } }, you: { ds: [], ledger: { from: 25 }, startReview: { picks: [{ n: 1, gp: 41 }] } }, luck: { 0: { total: 32, seat: 0 } } });
    const own = (after, won) => PF.headPlan(gOf(after), 0, won, AOf())?.own?.k;
    ok(own(25, true) !== "start" && own(25, true) === "clean", "headline: won with after = fair and a large startCost: no 'despite your start'", own(25, true));
    ok(own(10, true) === "start", "headline: won with after 10 of fair 25 (start part -15 <= -F/3): 'despite your start'", own(10, true));
    ok(!PF.startIsReason(gOf(25), 0, AOf(), -41) && PF.startIsReason(gOf(10), 0, AOf(), -41) && PF.startIsReason(gOf(25), 0, AOf(), 0), "Why card: start picks -41% with after = fair are a neutral 'vs best play' row, not 'Despite: start pick' (a reason only when behind or free)");
    ok(own(25, false) !== "start" && own(10, false) === "start", "headline: lost: the start is only blamed when it was behind", [own(25, false), own(10, false)]);
    ok(W({ ...base, won: true, after: 25, luck: 32, moves: -28 }).kind === "lucky" && !W({ ...base, won: true, after: 25, luck: 32, moves: -28 }).themes.some((t) => t.id === "despiteStart"), "verdict: after = fair: no despiteStart theme");
    ok(V.VD_WORDS.en.moves.includes("vs best play") && V.VD_WORDS.nl.moves.includes("t.o.v. beste zet") && /all your moves together/.test(V.VD_WORDS.en.moves) && /al je zetten samen/.test(V.VD_WORDS.nl.moves), "words: the moves cost is labelled as a comparison with best play, summed over ALL moves (w44: not 'your moves −50% vs best play')");
    const S = new PF.Facts(0); S.put("startCost", 0, "wcDelta", -41); S.put("moveCost", 0, "wcDelta", -28); S.put("luck", 0, "wcDelta", 32); S.put("vd.after", 0, "wc", 25); S.put("fair", 0, "wc", 25);
    const th = { about: "new", title: "Setup left you behind", line: "Your set-up picks cost {startCost:0}", refs: ["startCost:0"], tone: "bad" };
    ok(VA.validAiThemes([th], S, { lang: "en" }).length === 0, "AI theme: 'Setup left you behind' citing startCost is rejected when after = fair");
    ok(VA.validAiThemes([{ ...th, tone: "mid", title: "Set-up picks were weak" }], S, { lang: "en" }).length === 0, "AI theme: a weak-start claim with tone mid is rejected too");
    ok(VA.validAiThemes([{ about: "new", title: "Luck carried you", line: "luck {luck:0} after the start", refs: ["luck:0"], tone: "good" }], S, { lang: "en" }).length === 1, "AI theme: a luck theme that mentions the start still passes");
    const S2 = new PF.Facts(0); S2.put("startCost", 0, "wcDelta", -41); S2.put("vd.after", 0, "wc", 10); S2.put("fair", 0, "wc", 25);
    ok(VA.validAiThemes([th], S2, { lang: "en" }).length === 1, "AI theme: the same theme passes when the start really was behind (after 10, fair 25)"); }
  // v2.0.39 THE SET-UP LINE (src/review/setup-line.js): the chained set-up decisions; the prior is the best pick of the first one; a pick's step is played - best of its own check
  { const SL = await import(path.join(ROOT, "src/review/setup-line.js"));
    const vec = (me, w, n = 4) => Array.from({ length: n }, (_, q) => (q === me ? w : (1 - w) / (n - 1)));
    const res = (q, i, win, gain, se = 0.02) => ({ k: "setup", i, t: 1, win, seats: vec(q, win), best: gain > 0 ? { gain, se, seats: vec(q, win + gain), label: "b" } : { gain: 0, se, seats: vec(q, win), label: "b" }, loss: gain, lossRaw: gain, cands: [], acc: 90 });
    const order = [0, 1, 2, 3, 3, 2, 1, 0], recs = order.map((pid) => ({ k: "setup", pid })).concat([{ k: "roll", pid: 0 }]);
    const wins = [0.30, 0.27, 0.22, 0.24, 0.20, 0.23, 0.25, 0.31], gains = [0, 0.08, 0, 0.05, 0, 0.12, 0, 0.03];
    const revs = {}; order.forEach((q, i) => { (revs[q] ||= { results: [] }).results.push(res(q, i, wins[i], gains[i])); });
    const ch = SL.setupChain(revs, recs, 4), L0 = SL.setupLineOf(ch, 0, 29);
    ok(ch && ch.picks.length === 8 && ch.prior.every((v, q) => Math.abs(v - ch.picks[0].before[q]) < 1e-9), "set-up line: the prior is the best pick of the first set-up decision", ch?.prior);
    ok(ch.picks.every((p) => Math.abs(p.before.reduce((a, b) => a + b, 0) - 1) < 1e-9 && Math.abs(p.after.reduce((a, b) => a + b, 0) - 1) < 1e-9), "set-up line: every point sums to 100% over the seats");
    for (let q = 0; q < 4; q++) { const L = SL.setupLineOf(ch, q); L.picks.filter((p) => p.pid === q).forEach((p) => { ok(p.d === -p.gp, `set-up line: seat ${q} pick ${p.k}: the step is minus its regret (${p.d} = -${p.gp})`); if (p.best) ok(Math.abs(p.d) <= Math.max(0.5, (p.se ?? 0) * 100), `set-up line: seat ${q} pick ${p.k} is the best pick: the line moves by at most its margin`, p.d); }); }
    ok(L0.mine === -(L0.picks.filter((p) => p.pid === 0).reduce((a, p) => a + p.gp, 0)) && L0.after - L0.anchor === L0.mine + L0.rest && L0.rest === L0.oth + L0.jn, "set-up line: after - anchor = own picks + the rest (others' later picks + re-measuring), exactly", L0);
    { const L3 = SL.setupLineOf(ch, 3, 29); ok(L3.j1 === 3 && L3.early === 3 && L3.anchor === L3.picks[3].b && L3.after - L3.anchor === L3.mine + L3.rest && L3.rest === L3.oth + L3.jn, "w43 set-up line: a later picker's anchor is its first pick's own check, the picks before it inside", L3); }
    ok(L0.picks.reduce((a, p) => a + p.d + p.jn, 0) + L0.close === L0.after - L0.prior, "set-up line: the steps and the junctions telescope from the prior to after the set-up");
    const r2 = JSON.parse(JSON.stringify(revs)); r2[2].results[0].seats = null; ok(SL.setupChain(r2, recs, 4) === null, "set-up line: a pick without all seats' chances: no line (the screens keep the fair share)");
    const r3 = JSON.parse(JSON.stringify(revs)); r3[3].results.pop(); ok(SL.setupChain(r3, recs, 4) === null, "set-up line: a set-up pick not reviewed yet: no line (still computing)");
    ok(V.startPart({ after: 20, fair: 25, prior: 30, luck: 5, seat: 4 }) === -10 && V.startPart({ after: 20, fair: 25, luck: 5, seat: 4 }) === -9, "verdict: the start part is after - prior when the prior is measured, else after - fair - seat");
    // the saved games: every set-up decision of every seat is reviewed with all seats' chances; a best pick never moves the line by more than its margin
    let games = 0, picks = 0, bestN = 0, bad = []; const cd = path.join(__dirname, "evals/calib199");
    for (const f of fs.readdirSync(cd).filter((x) => x.endsWith(".json.gz")).sort()) {
      const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(cd, f)))), rv = j.rv, n = j.meta.n || j.meta.seats.length, c = SL.setupChain(rv.reviews, rv.recs, n); if (!c) { bad.push(`${f}: no chain`); continue; } games += 1;
      for (let q = 0; q < n; q++) SL.setupLineOf(c, q).picks.filter((p) => p.pid === q).forEach((p) => { picks += 1; if (p.d !== -p.gp) bad.push(`${f} s${q}: step ${p.d} gp ${p.gp}`); if (p.best) { bestN += 1; if (Math.abs(p.d) > Math.max(0.5, (p.se ?? 0) * 100)) bad.push(`${f} s${q}: best pick moved ${p.d}`); } });
    }
    ok(games >= 37 && !bad.length, `set-up line on the saved games: ${games} games, ${picks} picks (${bestN} best picks): every step = minus its regret, every best pick within its margin`, bad.slice(0, 4)); }
  console.log(`unit: ${checks} checks, ${fails} failed`);
  if (!port) { console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0); }

  // ── 2. the UI ──
  const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
  const cdir = path.join(__dirname, "evals/calib199"), nCal = process.env.CALIB != null ? +process.env.CALIB : 1e9;
  const files = [...["r1", "r2"].map((f) => path.join(__dirname, "fixtures/post199", `${f}.json`)), ...fs.readdirSync(path.join(__dirname, "fixtures/board2010")).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(__dirname, "fixtures/board2010", f)), ...(process.env.FILES ? process.env.FILES.split(",").filter(Boolean) : [])].map((f) => ({ f, full: true }))
    .concat(fs.readdirSync(cdir).filter((f) => f.endsWith(".json.gz")).sort().slice(0, nCal).map((f) => ({ f: path.join(cdir, f), full: false })));
  const VIEWS = [{ w: 360, h: 780, lang: "nl", pal: "light" }, { w: 412, h: 923, lang: "en", pal: "night" }], dist = { head: {}, sec: {}, base: {}, nSec: {}, seats: 0, own: {} };
  const tally = (o, k) => { o[k] = (o[k] || 0) + 1; };
  const b = await chromium.launch();
  for (const { f, full } of files) {
    const tag = path.basename(f).replace(/\.json(\.gz)?$/, "");
    const j = f.endsWith(".gz") ? JSON.parse(zlib.gunzipSync(fs.readFileSync(f))) : JSON.parse(fs.readFileSync(f, "utf8")); const { meta, format, v, calib, ...rec } = j;
    for (const vw of full ? VIEWS : VIEWS.slice(1)) {
      const k = `${tag.slice(0, 30)} ${vw.lang} ${vw.w}`;
      const ctx = await b.newContext({ viewport: { width: vw.w, height: vw.h }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: vw.lang === "nl" ? "nl-NL" : "en-US" });
      const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
      await page.addInitScript(({ l, p }) => { try { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.intro", "done"); } catch (_) {} }, { l: vw.lang, p: vw.pal });
      try {
        await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
        await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
        await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(400); await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 45000 });
        let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await page.evaluate(() => !!window.__colonistGame._ldReady?.()); if (!ready) await sleep(300); }
        await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "game"; g._rvDrawReview(); }); await page.waitForSelector(".gm-head .px-vd", { timeout: 60000 }).catch(() => {}); await sleep(500);
        // w44 the Spel header: ONE verdict sentence (the headline and at most one number of its own, a fact), no theme list, no "your moves ... vs best play"
        const hd = await page.evaluate(async () => {
          const g = window.__colonistGame, PF = window.__postFacts, V = await import("/src/review/verdict.js"), el = document.querySelector(".gm-head .px-vd"); if (!el) return { none: true };
          const vd = (await import("/src/post-model.js")).modelOf(g, g._rvPid)?.F?.data?.vd, lg = (localStorage.getItem("colonist_lang") || "en") === "nl" ? "nl" : "en";
          const rg = document.createRange(); rg.selectNodeContents(el); const t = []; for (const q of rg.getClientRects()) { const y = Math.round(q.top); if (q.width > 1 && !t.some((x) => Math.abs(x - y) < 5)) t.push(y); }
          const untagged = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement.closest("[data-fact]")) continue; if (/\d/.test(n.nodeValue)) untagged.push(n.nodeValue.trim()); }
          const head = el.querySelector(".px-vdh")?.innerText || "", want = V.CONCRETE.includes(vd?.kind) ? null : V.vdHead(vd, lg);
          return { n: document.querySelectorAll(".gm-head .px-vd").length, kind: el.dataset.vd, head, want, txt: el.innerText.replace(/\s+/g, " "), lines: t.length, list: !!el.querySelector("ul, .px-vdt, [data-vda]"), facts: [...el.querySelectorAll("[data-fact]")].map((e) => ({ k: e.dataset.fact, txt: e.textContent.trim(), want: PF.text(e.dataset.fact) })), untagged,
            over: el.getBoundingClientRect().right > document.querySelector(".gm-head").getBoundingClientRect().right + 0.5 };
        });
        if (!hd.none) {
          ok(hd.n === 1 && !hd.list && hd.head && (hd.want == null || hd.head === hd.want), `${k}: Spel header: ONE verdict sentence, the headline, no list`, hd);
          ok(!/vs best play|t\.o\.v\. beste|moveCost/.test(hd.txt) && !hd.facts.some((x) => /^moveCost:/.test(x.k)) && hd.facts.length <= 2 && hd.facts.every((x) => x.want != null && x.txt === x.want) && !hd.untagged.length, `${k}: Spel header: one short figure (a cost, a turn and its cost, or points of target), only facts, never the summed moves vs best play`, hd);
          ok(hd.lines <= 2 && !hd.over, `${k}: Spel header: the sentence fits in two lines`, hd);
        }
        // the full block (headline, its line, the theme lines): the AI tab's (src/review-ai-page.js _pgVerdict)
        await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "ai"; g._rvDrawReview(); }); await page.waitForSelector(".rv .px-vd.ai", { timeout: 60000 }).catch(() => {}); await sleep(500);
        const r = await page.evaluate(() => {
          const g = window.__colonistGame, PF = window.__postFacts, me = g._rvPid, el = document.querySelector(".rv .px-vd.ai"); if (!el) return { none: true };
          const lines = (e) => { const rg = document.createRange(); rg.selectNodeContents(e); const t = []; for (const q of rg.getClientRects()) { const y = Math.round(q.top); if (q.width > 1 && !t.some((x) => Math.abs(x - y) < 5)) t.push(y); } return t.length; };
          const facts = [...el.querySelectorAll("[data-fact]")].map((e) => ({ k: e.dataset.fact, txt: e.textContent.trim(), want: PF.text(e.dataset.fact) }));
          const untagged = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement.closest("[data-fact]")) continue; if (/\d/.test(n.nodeValue)) untagged.push(n.nodeValue.trim()); }
          const card = document.querySelector(".rv-scroll") || el.parentElement, cr = card.getBoundingClientRect(), er = el.getBoundingClientRect(), lineEl = el.querySelector(".px-vdl");
          const sec = [...el.querySelectorAll(".px-vdt")].map((e) => ({ id: e.dataset.vdt, txt: e.innerText.replace(/\s+/g, " "), n: lines(e), fs: parseFloat(getComputedStyle(e).fontSize), over: e.getBoundingClientRect().right > er.right + 0.5 }));
          return { kind: el.dataset.vd, base: el.dataset.vdb, head: el.querySelector(".px-vdh").innerText, line: lineEl.innerText, lineFacts: [...lineEl.querySelectorAll("[data-fact]")].map((e) => e.dataset.fact), hl: lines(el.querySelector(".px-vdh")), ll: lines(lineEl), sec, facts, untagged,
            thin: (PF.fact(`scored:${me}`)?.value ?? 99) < 5, over: document.documentElement.scrollWidth > innerWidth + 1 || er.right > cr.right + 0.5 || el.scrollWidth > el.clientWidth + 1, me, won: g.winner?.id === me, onItems: [], // (the AI tab's block skips no theme)
            v: Object.fromEntries(["fair", "vd.after", "vd.peak", "luck", "lkSeat", "moveCost", "acc", "su.anchor"].map((x) => [x, PF.fact(`${x}:${me}`)?.value ?? null])) };
        });
        if (r.none || hd.none) { ok(false, `${k}: the Spel header has the verdict sentence and the AI tab the why-verdict block`, { hd: !hd.none, ai: !r.none }); await ctx.close(); continue; }
        ok(hd.kind === r.kind, `${k}: the Spel sentence and the AI tab's block have the same verdict`, [hd.kind, r.kind]);
        if (vw.lang === "en") tally(dist.own, r.kind);
        ok(r.head && r.line, `${k}: headline and line render`, r);
        ok(r.facts.length >= 2 && r.facts.every((x) => x.want != null && x.txt === x.want), `${k}: every number of the block is a fact equal to the store`, r.facts.filter((x) => x.txt !== x.want));
        ok(!r.untagged.length, `${k}: no number outside a fact`, r.untagged);
        { const L = r.lineFacts, conc = r.kind && !/^(hopeless|badluck|moves|close|outplayed|start|even|lucky|despiteLuck|despiteStart|strong|play|loose)!?$/.test(r.kind);
          ok(conc ? (r.thin ? r.v.luck == null || L.some((x) => /^luck:/.test(x)) : L.some((x) => /^moveCost:/.test(x))) && L.some((x) => /^vd\./.test(x)) : (r.thin || L.some((x) => /^moveCost:/.test(x))) && (r.v.luck == null || L.some((x) => /^luck:/.test(x))), `${k}: the line names the rule's facts (a theme: its own numbers and the moves)`, L); }
        { const V2 = W({ won: r.won, n: 0, fair: r.v.fair, after: r.v["vd.after"], peak: r.v["vd.peak"], luck: r.v.luck, seat: r.v.lkSeat, prior: r.v["su.anchor"], moves: r.v.moveCost, acc: r.v.acc });
          if (!["close", "outplayed"].includes(r.base) && V2 && !["close", "outplayed"].includes(V2.base)) ok(V2.base === r.base, `${k}: the shown bucket is the rule's bucket on the store's numbers`, { shown: r.base, rule: V2.base }); }
        const all = `${r.head} ${r.line} ${r.sec.map((x) => x.txt).join(" ")}`;
        if (vw.lang === "nl") ok(!/\b(the|your|you|luck|moves|win chance|fair share|won|lost|bad|despite|played|game|from|with|by|after|times|turns|cards|missed|stuck|roads?|once)\b/i.test(all) && !/—/.test(all), `${k}: NL has no English and no em-dash`, all);
        else ok(!/\b(je|jij|winkans|geluk|zetten|eerlijk|deel|gewonnen|verloren|pech|mazzel|na de|kansloos|keer|beurten|kaarten|wegen|steden|dorpen)\b/i.test(all), `${k}: EN has no Dutch`, all);
        ok(!r.over && !r.sec.some((x) => x.over), `${k}: no overflow`);
        ok(r.hl === 1 && r.ll <= 2 && r.sec.every((x) => x.n <= 2 && x.fs >= 11.5), `${k}: headline one line, every other line at most two (text >= 11.5px)`, { hl: r.hl, ll: r.ll, head: r.head, line: r.line, sec: r.sec.filter((x) => x.n > 2 || x.fs < 11.5) });
        ok(r.sec.length <= V.TH.sec && !r.sec.some((x) => x.id === r.kind.replace("!", "")) && new Set(r.sec.map((x) => x.id)).size === r.sec.length, `${k}: at most ${V.TH.sec} theme lines, none repeats the headline`, r.sec.map((x) => x.id));
        if (process.env.SHOTS && full) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.locator(".gm-head").first().screenshot({ path: path.join(process.env.SHOTS, `${tag}-${r.kind.replace("!", "-blunt")}-${vw.lang}-${vw.w}-${vw.pal}.png`) }); }
        console.log(`${k}: ${r.kind}  "${r.head}" · ${r.line}${r.sec.length ? `  + ${r.sec.map((x) => x.txt).join(" | ")}` : ""}`);
        // the distribution over every seat of the game (the post-game model of each seat: the same verdict its own page would show)
        if (vw.lang === "en") {
          const seats = await page.evaluate(async () => { const g = window.__colonistGame, PM = await import("/src/post-model.js"), out = []; for (let q = 0; q < g.players.length; q++) { try { const vd = PM.modelOf(g, q)?.F?.data?.vd; if (vd) out.push({ q, kind: vd.kind, base: vd.base, sec: vd.sec.map((t) => t.id) }); } catch (_) {} } return out; });
          seats.forEach((x) => { dist.seats += 1; tally(dist.head, x.kind); tally(dist.base, x.base); tally(dist.nSec, x.sec.length); x.sec.forEach((id) => tally(dist.sec, id)); ok(V.CATALOGUE.includes(x.kind) && x.sec.every((id) => V.CATALOGUE.includes(id)), `${k}: seat ${x.q}: every theme is in the catalogue`, x); });
        }
        { const th = await page.evaluate(async () => (await import("/src/post-model.js")).vdThemesFor(window.__colonistGame)); ok(Array.isArray(th) && th[0]?.role === "headline" && th[0].id === r.kind.replace("!", "") && th.slice(1).map((t) => t.id).filter((id) => !r.onItems.includes(id) && (id !== "outplayed" || r.sec.some((x) => x.id === "outplayed"))).join() === r.sec.map((x) => x.id).join() && th.every((t) => t.title && !/\{/.test(t.title)), `${k}: the AI recap and chat get the same themes as the AI tab's block (w44: the AI tab shows "outplayed" too)`, { th, onItems: r.onItems }); }
        if (full) { // v2.0.43 an old link ("home", the Key points page) lands on the Spel tab with the same verdict
          await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "home"; g._rvDrawReview(); });
          await page.waitForSelector(".rv .gm-head .px-vd", { timeout: 120000 }).catch(() => {}); await sleep(500);
          const ai = await page.evaluate(() => { const el = document.querySelector(".rv .gm-head .px-vd"); /* (the header sentence) */ return { tab: window.__colonistGame._rvTab, has: !!el, kind: el?.dataset.vd, txt: el?.innerText.replace(/\s+/g, " "), facts: [...(el?.querySelectorAll("[data-fact]") || [])].every((e) => window.__postFacts.text(e.dataset.fact) != null) }; });
          ok(ai.tab === "game" && ai.has && ai.kind === r.kind && ai.facts, `${k}: the old Key points link lands on Spel with the same verdict`, ai);
        }
        ok(!errs.length, `${k}: no page errors`, errs.slice(0, 2));
      } catch (e) { ok(false, `${k}: ran`, String(e).slice(0, 200)); }
      await ctx.close();
    }
  }
  await b.close();
  const row = (o) => Object.entries(o).sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1)).map(([kk, n]) => `${kk} ${n}`).join(", ");
  console.log(`distribution, your own seat (EN, ${files.length} games): ${row(dist.own)}`);
  console.log(`distribution, every seat (${dist.seats} seat views): headline: ${row(dist.head)}`);
  console.log(`  base bucket (v2.0.25): ${row(dist.base)}`);
  console.log(`  theme lines: ${row(dist.sec)}`);
  console.log(`  lines per verdict: ${row(dist.nSec)}`);
  { const comp = (o) => Object.entries(o).filter(([kk]) => V.COMPOSED.includes(kk)).reduce((x, [, n]) => x + n, 0), all = (o) => Object.values(o).reduce((x, n) => x + n, 0);
    console.log(`  composed themes (${V.COMPOSED.join(", ")}): headline ${comp(dist.head)} of ${all(dist.head)}, lines ${comp(dist.sec)} of ${all(dist.sec)}; catalogue themes: headline ${all(dist.head) - comp(dist.head)}, lines ${all(dist.sec) - comp(dist.sec)}`);
    ok(comp(dist.head) + comp(dist.sec) > 0 || process.env.CALIB != null, "distribution: the calibration games produce at least one composed theme"); }
  console.log(`${checks} checks`); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
