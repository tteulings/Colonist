// w73 the Move quality table adds up around Accuracy (user: "0 mistakes but Accuracy 53; the winner 5 mistakes and 78?").  node tests/acc-w73.js   (VERBOSE=1 lists every check)
// Real data: the fully reviewed game of tests/fixtures/analysis199-games.json.gz and the two reviewed games of tests/fixtures/post199 (every seat reviewed).
//  1 a start pick gets its own row by its own limits (score.js SETUP_LIMITS): a clear gap of 10+ is a Mistake, 18+ a Blunder; the Start tab (pickGradeOf) says the same
//  2 Great / Good only when Accuracy saw it that way: a move in Accuracy (x.acc) with a raw gap at or over its Good limit (3, set-up 5) is never Good
//  3 the rows still add up to the scored moves; the teaching errors (kinds, isClearError) do not move
//  4 a seat with fewer than FEW scored moves still has an Accuracy number (shown rough, "~NN"); 5 "Outplayed" is neutral when the winner made more real errors
const fs = require("fs"), zlib = require("zlib"), path = require("path");
let total = 0, fails = 0;
const ok = (c, m, x = "") => { total++; if (!c) { fails++; console.log(`FAIL ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); } else if (process.env.VERBOSE) console.log(`ok   ${m}`); };
const R = (p) => import(path.join(__dirname, "..", p));
(async () => {
  const [F, C, S, V, EV] = await Promise.all([R("src/review/analysis-facts.js"), R("src/review/coach-rules.js"), R("src/review/score.js"), R("src/review/verdict.js"), R("src/review/evaluate.js")]);
  const games = [];
  const D = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "fixtures", "analysis199-games.json.gz"))).toString());
  D.games.filter((g) => g.kind === "reviewed").forEach((g) => games.push({ id: g.id, n: g.n, input: { state: g.state, rv: g.rv, meta: g.meta, me: g.me } }));
  // (no real seat here has fewer than FEW scored moves: "r1few" is r1 with seat 2's scored moves after its first 6 turned into "no real choice", as for a player far behind)
  const fewOf = (j, q = 2, keep = 6) => { const c = JSON.parse(JSON.stringify(j)); let k = 0; c.rv.reviews[q].results = c.rv.reviews[q].results.map((x) => (x.skip || ++k <= keep ? x : { ...x, skip: "trivial", trivial: true, acc: null })); c.rv.reviews[q].fmt = S.FMT; return c; };
  { const j = fewOf(JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "post199", "r1.json"), "utf8"))); games.push({ id: "r1few", n: j.meta.n, input: { state: j.state, rv: { reviews: j.rv.reviews, luck: j.rv.luck }, meta: j.meta, me: 0 } }); }
  for (const f of ["r1", "r2"]) { const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "post199", `${f}.json`), "utf8")); games.push({ id: f, n: j.meta.n, input: { state: j.state, rv: { reviews: j.rv.reviews, luck: j.rv.luck }, meta: j.meta, me: 0 } }); }
  let picksErr = 0, lowGood = 0, fewSeen = 0;
  for (const G of games) {
    const a = F.analyseGame(G.input); ok(!!a, `${G.id}: analysed`);
    a.bySeat.forEach((bs, q) => {
      if (!bs) return; const tag = `${G.id} seat ${q}`;
      const { ds } = F.decisionsOf(G.input.rv.reviews[q], G.n, q);
      const sumQ = Object.values(bs.quality).reduce((x, y) => x + y, 0), scored = ds.filter((d) => d.cls !== "triv").length;
      ok(sumQ === scored, `${tag}: the five rows add up to the scored moves (${sumQ})`, { sumQ, scored });
      const K = bs.kinds; ok(K.strong + K.close + K.could + K.err + K.out + K.start === scored, `${tag}: the kinds (teaching errors) still cover every scored move`);
      ds.forEach((d) => {
        const qv = C.qualityOf(d), at = `${tag} t${d.t} ${d.k} "${d.x.label}"`;
        const lim = S.limitsFor(d.k)[1][0];
        if (qv === "good" || qv === "great") ok(d.x.acc == null || d.x.lossRaw * 100 < lim, `${at}: Good only when Accuracy saw it under the Weaker line`, { acc: d.x.acc, lossRaw: d.x.lossRaw });
        if (d.x.acc != null && d.x.lossRaw * 100 >= lim && d.cls !== "triv") { lowGood++; ok(qv !== "good" && qv !== "great", `${at}: Accuracy ${d.x.acc} (raw gap ${Math.round(d.x.lossRaw * 1000) / 10}) is not Good`, qv); ok(d.x.acc < EV.accuracyOf(lim / 100) + 0.05, `${at}: the rule is the same as "its accuracy under accuracyOf(the Good limit)"`); }
        if (d.k === "setup" && d.cls !== "triv") {
          ok(qv === C.pickGradeOf(d), `${at}: the table and the Start tab give a pick the same class`, { qv, pick: C.pickGradeOf(d) });
          const clear = d.vc === "clear" && !!d.x.best;
          if (clear && d.gp >= 18) { picksErr++; ok(qv === "blunder", `${at}: a clear pick 18+ behind is a Blunder`, { gp: d.gp, qv }); }
          else if (clear && d.gp >= 10) { picksErr++; ok(qv === "mistake", `${at}: a clear pick 10+ behind is a Mistake`, { gp: d.gp, qv }); }
          else ok(qv !== "mistake" && qv !== "blunder", `${at}: a pick under 10 (or not clear) is no error row`, { gp: d.gp, qv });
          ok(C.kindOfDecision(d) === "start", `${at}: a pick is still counted as a start pick, never in the Moves tiles or the rules`);
        }
        if (qv === "mistake" || qv === "blunder") ok(d.k === "setup" || C.isClearError(d), `${at}: Mistake / Blunder after the start = a clear error, as before`);
      });
      if (bs.quality && sumQ > 0 && sumQ < 8) { fewSeen++; ok(bs.acc != null, `${tag}: few moves scored (${sumQ}) but an Accuracy number to show rough`, bs.acc); }
    });
  }
  ok(picksErr >= 4, `start picks of 10+ shown as errors in these games (${picksErr})`);
  ok(lowGood >= 3, `moves with a low accuracy that used to read Good are seen (${lowGood})`);
  ok(fewSeen >= 1, `a seat with few scored moves is in the data (${fewSeen})`);
  // the case of the report: the analysis199 winner (seat 1) had 0 Mistakes and a 14-point first pick that read Weaker; now 1 Mistake, 0 Weaker
  { const g = games[0], a = F.analyseGame(g.input), w = a.bySeat[1].quality;
    ok(w.mistake === 1 && w.weak === 0 && w.good === 21, "analysis199 seat 1: the 14-point start pick is the one Mistake (Accuracy 77)", w);
    const s2 = a.bySeat[2].quality; ok(s2.mistake === 5 && s2.weak === 2, "analysis199 seat 2: a 17-point pick is a Mistake; two noisy robber gaps (accuracy 48, 63) Weaker", s2); }
  // 5 the verdict: Outplayed stays Accuracy-based; its words depend on who made more real errors
  { const base = { won: false, n: 4, fair: 25, after: 22, peak: 30, luck: -2, moves: -8, pts: 6, target: 10, acc: 53, wacc: 78 };
    const vA = V.whyVerdict({ ...base, err: 0, werr: 5 }), vB = V.whyVerdict({ ...base, err: 2, werr: 1 }), vC = V.whyVerdict({ ...base });
    ok(vA?.kind === "outplayed" && vA.soft === true, "outplayed with a winner of more errors: soft", vA && { kind: vA.kind, soft: vA.soft });
    ok(V.vdHead(vA, "en") === "Outplayed on Accuracy" && V.vdHead(vA, "nl") === "Afgetroefd op precisie", "the neutral headline (EN / NL)", [V.vdHead(vA, "en"), V.vdHead(vA, "nl")]);
    ok(V.vdHead(vB, "en") === "Outplayed: the winner played well" && V.vdHead(vB, "nl") === "Afgetroefd: de winnaar speelde sterk", "the winner made no more errors: \"played well\"");
    ok(!vC.soft && V.vdHead(vC, "en") === "Outplayed: the winner played well", "no error counts: the headline as before");
    ok(V.vdHead({ ...vA, kind: "badluck" }, "en") === "Bad luck", "soft does not touch other headlines");
    const ai = V.themesForAI({ ...vA, sec: [] }, () => null); ok(ai?.[0]?.title === "Outplayed on Accuracy", "the AI's headline theme says the same", ai?.[0]);
    const ai2 = V.themesForAI({ kind: "close", show: "close", themes: [], sec: [{ id: "outplayed", score: 25 }], softOut: true, refs: {} }, () => null); ok(ai2?.[1]?.title === "Outplayed on Accuracy", "an \"Also\" Outplayed for the AI is neutral too", ai2?.[1]); }
  console.log(`${fails ? "FAILED" : "PASS"}: ${total - fails}/${total} checks`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
