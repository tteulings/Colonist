// v2.0.25 THE WHY-VERDICT, v2.0.26 as THEMES: why the game went the way it did, as a fixed catalogue of themes. Several can be true at once: the strongest is the headline
// (same tones as before), up to TH.sec others are short lines under it. Pure: it reads numbers only, all of them facts of the post-game store (src/post-facts.js verdictFacts,
// measured by src/review/verdict-data.js), and returns which themes fire. The words live here too (EN + NL), the numbers never do: the UI fills them from the store (data-fact).
// A theme fires only on measured numbers past a threshold of TH; when a number is missing the theme is silent (never guessed).
//
// The base parts (every one a fact; F = the fair share, 100 / players):
//   after  (vd.after)  the MEASURED win chance right after the set-up (the board, the seat and both start picks together)
//   peak   (vd.peak)   the highest win chance this player held after the set-up (end of each round)
//   luck   (luck)      the Luck tab's own total: dice, steals, drawn cards and the seat order
//   seat   (lkSeat)    the seat-order part of that luck (it is already inside `after`, so the start part leaves it out: no double count)
//   moves  (moveCost)  what the moves AFTER the start gave up against best play (<= 0): a counterfactual (regret), not a drop. It is a SUM: every scored move's gap to the
//                      best move found at that point, added up (capped at the best win chance held), so it grows with the number of moves; w44 shown as "all your moves together ... vs
//                      best play" (AI tab only; the Spel header leaves it out: beside one cost "−50% vs best play" read as "you played at half strength")
//   prior  (su.anchor) w43 the MEASURED win chance right before this seat's FIRST set-up pick, by that pick's own check (its best option; the picks before it are inside it:
//                      src/review/setup-line.js). Before w43 the first set-up decision's best pick (another seat's world for a later picker: "before picks 15%", best option 49%)
//   start  = after - prior (v2.0.39, when the set-up line exists; w43 prior = the anchor): your picks and the others' picks after your first; else after - F - seat as before
//
// THE CATALOGUE (id · EN / NL title · fires when · data source). "score" only orders the themes (the headline, then the lines); win-chance themes score their own % cost.
//  Outcome themes (the v2.0.25 buckets; the HEADLINE keeps their first-match order, see whyVerdict):
//   hopeless     No chance from the start / Kansloos vanaf het begin   lost; (after <= F/2 and peak <= F) or (after and peak <= 0.6 F), and F - after >= the moves' cost   (round line)
//   badluck      Bad luck / Pech gehad (Dikke pech)                    lost; luck <= -10 (headline: and luck is the biggest cost; blunt at <= -20 and >= twice the moves)   (luck run)
//   moves        Your moves cost the most / Je zetten kostten het meest  lost; moves <= -10 and the biggest cost, and NO concrete move theme below explains them     (review)
//   close        Close game, decided at the end / Nipt: beslist aan het eind  lost: your points >= target - 2; won: the runner-up >= target - 1                  (points)
//   outplayed    Outplayed: the winner played well / Afgetroefd           lost; the winner's Accuracy >= yours + 5                                                 (review)
//                (w73 the winner has more Mistakes + Blunders than you: "Outplayed on Accuracy" / "Afgetroefd op precisie", soft)
//   start        A hard start / Een lastige start                       lost; start <= -F/3                                                                       (round line, luck run)
//   even         No single clear cause / Geen één duidelijke oorzaak     lost; headline only, when nothing else fires
//   lucky        Luck helped / Geluk hielp mee (Dikke mazzel)           won; luck >= 10 (headline: and >= the start advantage)
//   despiteLuck  Won despite bad luck / Gewonnen ondanks pech           won; luck <= -10
//   despiteStart Won despite a weak start / Gewonnen ondanks zwakke start  won; start <= -F/3
//   strong       Won from a strong start / Gewonnen vanuit een sterke start  won; start >= F
//   play / loose Won by your play / Won, though your moves cost a lot   won; headline only (moves > -15 / otherwise)
//  Concrete themes (v2.0.26; each needs its own measured numbers; a move theme needs at least 5 scored moves):
//   city      You missed cities / Je miste steden           the review found a city the better move: >= mvN moves (or one >= mvOne%) costing >= mvCost% together      (review: best move a city, yours not)
//   settle    You missed settlements / Je miste dorpen      the same for a settlement                                                                                  (review)
//   card      Cards left unused / Kaarten bleven liggen      the same for playing or buying a development card                                                         (review)
//   spend     Ended turns too early / Te vroeg je beurt beëindigd  the same for ending the turn when a trade or a build was better (not counted above)                 (review)
//   road      Roads in the wrong place / Wegen op de verkeerde plek  the same for a road where a different road was better                                         (review)
//   boxed     Built in: no room to grow / Ingebouwd: geen ruimte meer  >= boxTurns turns and >= boxShare of the game with NO free settlement spot within boxRoads roads
//                                                            of your network (distance rule, others' pieces block), while you still had a settlement to place    (board replay, ai-mech reachSpots)
//   ceiling   Never enough points in reach / Nooit genoeg punten binnen bereik  lost; on EVERY turn of the end phase, your buildings + the free spots within ceilRoads
//                                                            roads (5 settlements, 4 cities) + awards and point cards held stay below the target                  (board replay)
//   stuck     Stuck waiting for <res> / Vast: wachten op <res>  >= stuckTurns turns and >= stuckShare of the game ending with stuckHand+ cards and no new point, and
//                                                            >= stuckGap turns more than any other player (<res>: the resource missing most often then)         (hand log, ai-strat stratOf)
//   discard   Many cards discarded / Veel kaarten afgelegd     >= discard cards discarded on sevens, and >= discardGap more than any other player                   (stats)
//   robbed    Stolen and blocked a lot / Veel bestolen en geblokkeerd  >= robbed cards stolen from you or blocked on your tiles, and >= robbedGap more than anyone else  (board replay, ai-mech robberLosses)
//   scarce    Hardly any <res> / Bijna geen <res>             <= resLow cards of one resource in a game of >= resTurns turns, another player collected >= resOther of it,
//                                                            and it is the resource the stuck turns waited for most (so it held you back)                        (stats + hand log)
//  Composed themes (v2.0.26: the catalogue is a set of examples; these are built for the game from its own numbers, deterministically):
//   turn      Turn <t> cost the most / Beurt <t> kostte het meest  one weaker move cost >= turnCost% and >= turnShare of the moves' cost; the line says what was played and what
//                                                            was better ("ended the turn where a city was better")                                                (review)
//   cold      Your <6 and 8> hardly rolled / Je <6 en 8> vielen bijna nooit  a number your buildings stood on at the end of the opening, >= coldExp rolls expected over
//                                                            the game, came up at most coldShare of that (at most two numbers, the most expected first), and your luck <= -coldLuck (it cost you)  (stats dice, board replay, luck run)
//   event     Turn <t>: <a roll of 5 | a 7 | a steal | a drawn card> hurt / helped the most  v2.0.27: the luck run's single biggest event of this player (the Luck tab's own list,
//                                                            any kind), on the side of the luck total, >= evCost% and >= evShare of that total; its kind picks the words   (luck run)
// v2.0.27 the composed themes take what the detectors measured (the kind of the costliest move, the kind of the biggest luck event) and word it generically, so a new kind needs
// only a word, never a new theme. The AI recap may add up to two themes of its own on top (src/review/verdict-ai.js validates every one against these facts).
// Not in the catalogue (the data cannot carry it): bank-trade efficiency (the trade ratio of every trade is not recorded), "too few development cards" as a cause
// (the review already measures the card moves: theme card), and the Longest road / Largest army race (out of the analysis' scope, v1.99).
export const TH = {
  hopelessAfter: 0.5, hopelessPeak: 1, lowAfter: 0.6, lowPeak: 0.6, luck: 10, luckBig: 20, luckWon: 10, luckWonBig: 20, moves: 10, closeLost: 2, closeWon: 1, outAcc: 5, startWeak: 1 / 3, startStrong: 1, playMoves: 15,
  mvCost: 5, mvN: 2, mvOne: 8, // a move theme: its moves cost >= mvCost% together, and there are >= mvN of them or one of >= mvOne%
  boxTurns: 5, boxShare: 0.3, boxRoads: 2, ceilRoads: 3, stuckHand: 4, stuckTurns: 6, stuckShare: 0.5, stuckGap: 2, discard: 10, discardGap: 3, robbed: 10, robbedGap: 4, resLow: 2, resTurns: 12, resOther: 8,
  turnCost: 8, turnShare: 0.4, // composed "Turn N cost the most": one weaker move costing >= turnCost% and >= turnShare of the moves cost
  evCost: 10, evShare: 0.5, // composed "Turn N: a 7 hurt the most": the biggest single luck event, >= evCost% and >= evShare of the luck total, on its side
  coldExp: 5, coldShare: 0.4, coldLuck: 5, // composed "Your 6 hardly rolled": a number you were on with >= coldExp rolls expected came up at most coldShare of that, and your luck was <= -coldLuck
  headMin: 6, // a concrete theme replaces "No single clear cause" as the headline only at this score
  sec: 3,     // at most this many theme lines under the headline
};
export const MOVE_THEMES = ["city", "settle", "card", "spend", "road"];
export const BOARD_THEMES = ["boxed", "ceiling", "stuck", "discard", "robbed", "scarce"];
// COMPOSED themes: not a fixed sentence but one built for THIS game from its measured data (the turn, the moves, the dice numbers are the game's own); same rules: facts only, silent when unsure.
export const COMPOSED = ["turn", "cold", "event"];
const LUCKISH = ["cold", "robbed", "event"];
export const CONCRETE = [...MOVE_THEMES, ...BOARD_THEMES, ...COMPOSED];

const fin = (v) => typeof v === "number" && Number.isFinite(v);
/** v2.0.32 THE START PART, shared by the verdict and the result headline (src/post-facts.js headPlan): what the set-up itself did to the win chance, after - F - seat
 *  (the seat order only when there is a luck run: it is part of the luck). null when after or the fair share is missing.
 *  v2.0.39: with the set-up line's prior (v.prior: the win chance before any pick, board and seat order measured) it is after - prior: the picks only. NOT the start picks' cost (startCost): that is
 *  what the picks gave up against the best picks found, a counterfactual, and it says nothing about being behind. */
export const startPart = (v) => (fin(v?.after) && fin(v?.prior) ? v.after - v.prior : fin(v?.after) && fin(v?.fair) ? v.after - v.fair - (fin(v.luck) && fin(v.seat) ? v.seat : 0) : null);
/** the start was really behind: the start part is at most -F * TH.startWeak (the rule of despiteStart and of the lost bucket "start") */
export const startWeak = (start, F) => fin(start) && fin(F) && start <= -F * TH.startWeak;
/** v2.0.41 a start within this many points of the fair share is neither behind nor ahead (one rule for the verdict, the start tag of the Moves board and the AI themes' check) */
export const START_MARGIN = 2;
/** v2.0.41 "A hard start": the start part is weak AND the win chance after the set-up is below the fair share by more than START_MARGIN (so the app never calls a start at the fair share hard,
 *  e.g. 26% after the set-up with a fair share of 25%, even when the picks of the others lowered the line from a higher prior) */
export const startHard = (start, F, after) => startWeak(start, F) && fin(after) && after < F - START_MARGIN;
/** v2.0.41 "A strong start": the start part is at least F * TH.startStrong AND the win chance after the set-up is above the fair share by more than START_MARGIN */
export const startGood = (start, F, after) => fin(start) && fin(F) && start >= F * TH.startStrong && fin(after) && after > F + START_MARGIN;
/** The base bucket (the v2.0.25 rule, first match). */
function bucket(v) {
  const F = v.fair, A = v.after, P = fin(v.peak) ? v.peak : A, hasL = fin(v.luck), L = hasL ? v.luck : 0;
  const M = v.thin ? 0 : Math.max(0, -v.moves), start = startPart(v), out = (kind, tone, o = {}) => ({ kind, tone, strong: !!o.strong, show: o.show || "base" });
  const base = { F, A, P, hasL, L, M, start };
  if (!v.won) {
    if (((A <= F * TH.hopelessAfter && P <= F * TH.hopelessPeak) || (A <= F * TH.lowAfter && P <= F * TH.lowPeak)) && F - A >= M) return [out("hopeless", "bad", { strong: true }), base];
    if (hasL && L <= -TH.luck && -L >= M && -L >= -start) return [out("badluck", "bad", { strong: L <= -TH.luckBig && -L >= 2 * M }), base];
    if (M >= TH.moves && M >= -L && M >= -start) return [out("moves", "bad"), base];
    if (fin(v.pts) && fin(v.target) && v.pts >= v.target - TH.closeLost) return [out("close", "mid", { show: "close" }), base];
    if (fin(v.acc) && fin(v.wacc) && v.wacc >= v.acc + TH.outAcc) return [out("outplayed", "mid", { show: "acc" }), base];
    if (startHard(start, F, A)) return [out("start", "bad"), base];
    return [out("even", "mid"), base];
  }
  if (hasL && L >= TH.luckWon && L >= start) return [out("lucky", "good", { strong: L >= TH.luckWonBig && L >= 2 * M }), base];
  { const dl = hasL && L <= -TH.luck ? -L : 0, ds = startHard(start, F, A) ? -start : 0;
    if (dl || ds) return [out(dl >= ds ? "despiteLuck" : "despiteStart", "good"), base]; }
  if (startGood(start, F, A)) return [out("strong", "good"), base];
  if (fin(v.second) && fin(v.target) && v.second >= v.target - TH.closeWon) return [out("close", "good", { show: "close" }), base];
  if (M < TH.playMoves) return [out("play", "good"), base];
  return [out("loose", "mid"), base];
}

/** Every theme that fires: [{ id, score, ... }], strongest first. v: the inputs of whyVerdict; b: the base parts. Pure. */
export function detectThemes(v, b) {
  const out = [], add = (id, score, o = {}) => out.push({ id, score: Math.round(score * 10) / 10, ...o });
  const { F, A, L, hasL, M, start } = b, won = !!v.won;
  // outcome themes
  if (!won) {
    if (hasL && L <= -TH.luck) add("badluck", -L);
    if (startHard(start, F, A)) add("start", -start);
    if (fin(v.pts) && fin(v.target) && v.pts >= v.target - TH.closeLost) add("close", 6);
    if (fin(v.acc) && fin(v.wacc) && v.wacc >= v.acc + TH.outAcc) add("outplayed", v.wacc - v.acc);
  } else {
    if (hasL && L >= TH.luckWon) add("lucky", L);
    if (hasL && L <= -TH.luck) add("despiteLuck", -L);
    if (startHard(start, F, A)) add("despiteStart", -start);
    if (startGood(start, F, A)) add("strong", start);
    if (fin(v.second) && fin(v.target) && v.second >= v.target - TH.closeWon) add("close", 6);
  }
  // the moves, by what the review said was better (not judged with too few scored moves)
  const mv = !v.thin && v.mv ? v.mv : {};
  MOVE_THEMES.forEach((k) => { const x = mv[k]; if (x && fin(x.n) && fin(x.cost) && x.cost >= TH.mvCost && (x.n >= TH.mvN || (fin(x.top) && x.top >= TH.mvOne))) add(k, x.cost, { n: x.n }); });
  if (!won && !v.thin && M >= TH.moves && !out.some((t) => MOVE_THEMES.includes(t.id))) add("moves", M);
  // the board and the hand
  const bx = v.box; if (bx && fin(bx.n) && fin(bx.T) && bx.T > 0 && bx.n >= TH.boxTurns && bx.n / bx.T >= TH.boxShare) add("boxed", 2 + (20 * bx.n) / bx.T);
  const ce = v.ceil; if (!won && ce && fin(ce.max) && fin(v.target) && ce.max < v.target) add("ceiling", 10 + 2 * (v.target - ce.max));
  const sk = v.stuck; if (sk && fin(sk.n) && fin(sk.T) && fin(sk.next) && sk.T > 0 && sk.n >= TH.stuckTurns && sk.n / sk.T >= TH.stuckShare && sk.n >= sk.next + TH.stuckGap) add("stuck", (20 * sk.n) / sk.T, { res: sk.res || null });
  const dc = v.disc; if (dc && fin(dc.n) && fin(dc.next) && dc.n >= TH.discard && dc.n >= dc.next + TH.discardGap) add("discard", dc.n / 2);
  const rb = v.rob; if (rb && fin(rb.n) && fin(rb.next) && rb.n >= TH.robbed && rb.n - rb.next >= TH.robbedGap) add("robbed", 2 + (rb.n - rb.next) / 2);
  // composed: the one move that cost the most (unless a move theme already names it alone), and the dice numbers of your start that hardly came
  const tp = !v.thin && v.top; if (tp && fin(tp.t) && fin(tp.cost) && tp.cost >= TH.turnCost && M > 0 && tp.cost >= TH.turnShare * M && !out.some((t) => t.id === tp.kind && t.n === 1)) add("turn", tp.cost, { t: tp.t });
  const cd = v.cold; if (hasL && L <= -TH.coldLuck && cd?.nums?.length && fin(cd.obs) && fin(cd.exp)) add("cold", 4 + (cd.exp - cd.obs) / 2, { nums: cd.nums.map((x) => x.num) });
  const ev = v.ev; if (hasL && ev && fin(ev.t) && fin(ev.w) && ev.kind && Math.sign(ev.w) === Math.sign(L) && Math.abs(ev.w) >= TH.evCost && Math.abs(ev.w) >= TH.evShare * Math.abs(L)) add("event", Math.abs(ev.w), { t: ev.t, up: ev.w > 0, ev: ev.kind });
  const sc = v.scarce; if (sc && sc.res && fin(sc.n) && fin(sc.T) && fin(sc.other) && sc.T >= TH.resTurns && sc.n <= TH.resLow && sc.other >= TH.resOther && sk?.res === sc.res) add("scarce", 5, { res: sc.res });
  return out.sort((a, b2) => b2.score - a.score || CATALOGUE.indexOf(a.id) - CATALOGUE.indexOf(b2.id));
}
/** the headline that each base bucket hides from the lines (they say the same) */
const SAME = { hopeless: ["start"], badluck: ["badluck"], start: ["start"], close: ["close"], outplayed: ["outplayed"], lucky: ["lucky"], despiteLuck: ["despiteLuck"], despiteStart: ["despiteStart"], strong: ["strong"], moves: ["moves"] };

/** v: { won, n, thin (too few scored moves: the moves are not judged, moves counts as 0 and is not shown), fair, after, peak, luck (null = no luck run), seat, moves, pts, target, second (best other points), acc, wacc (the winner's Accuracy),
 *        and the concrete themes' numbers (verdict-data.js measureThemes): mv { city|settle|card|spend|road: { n, cost, top } }, box { n, T }, ceil { max }, stuck { n, T, res, next }, disc { n, next }, rob { n, next }, scarce { res, n, T, other } }
 *  -> { kind (the headline theme), base (the v2.0.25 bucket), strong, tone ("bad" | "good" | "mid"), won, start, show, themes (all that fired), sec (the line themes, max TH.sec) } or null when the base numbers are missing. */
export function whyVerdict(v) {
  if (!v || !fin(v.fair) || !fin(v.after) || !fin(v.moves)) return null;
  const [bk, b] = bucket(v), all = detectThemes(v, b);
  let kind = bk.kind, tone = bk.tone, strong = bk.strong, show = bk.show;
  // a concrete theme names WHAT went wrong: it takes the headline from "Your moves cost the most" (its moves are the biggest cost) and from "No single clear cause" (when it is clear enough)
  if (bk.kind === "moves" || bk.kind === "even") {
    // (under "moves" a catalogue move theme first, else the one costly turn (composed): they are part of the measured moves cost; then a board theme that is clear enough)
    // (luck-like themes, the dice and the robber, never explain a loss to the moves)
    const c = (bk.kind === "moves" ? (all.find((t) => MOVE_THEMES.includes(t.id)) || all.find((t) => t.id === "turn")) : null) || all.find((t) => CONCRETE.includes(t.id) && t.id !== "event" && t.score >= TH.headMin && !(bk.kind === "moves" && LUCKISH.includes(t.id))); // (the one luck event is a line, never the headline)
    if (c) { kind = c.id; tone = "bad"; strong = false; show = "theme"; }
  }
  const hide = new Set([kind, ...(SAME[bk.kind] || [])]);
  const sec = all.filter((t) => !hide.has(t.id)).slice(0, TH.sec);
  // w73 "Outplayed: the winner played well" only when the winner made no more real errors than you (Mistake + Blunder rows, start picks included); else the neutral "Outplayed on Accuracy"
  //  (softOut: the same for the theme when it is only an "Also" line: the AI's theme title)
  const softOut = fin(v.err) && fin(v.werr) && v.werr > v.err, soft = kind === "outplayed" && softOut;
  return { kind, base: bk.kind, tone, strong, ...(soft ? { soft: true } : {}), ...(softOut ? { softOut: true } : {}), won: !!v.won, thin: !!v.thin, start: b.start, show, themes: all, sec };
}

/** the tone of a theme line: what hurt is "bad" in a loss and "mid" in a win; what helped is "good" */
const GOOD = new Set(["lucky", "strong", "despiteLuck", "despiteStart"]);
export const themeTone = (id, won, t = null) => id === "event" ? (t?.up ? "good" : won ? "mid" : "bad") : id === "cold" ? (won ? "mid" : "bad") : (GOOD.has(id) ? "good" : id === "close" || id === "outplayed" ? "mid" : won ? "mid" : "bad");
export const CATALOGUE = ["hopeless", "badluck", "moves", "close", "outplayed", "start", "even", "lucky", "despiteLuck", "despiteStart", "strong", "play", "loose", ...CONCRETE];

/** The words. head: the headline (short, fits one line at 360 px); th: every theme's title (t, t1 = with one move), its full line (l, l1) under a headline and its short line (s, s1) as a secondary theme.
 *  Placeholders are filled by the UI with facts: {after} {fair} {luck} {moves} {acc} {wacc} {pts} {target} {second} {n} {cost} {T} {r} {max} {h} {next}; {w} the winner's name and {res} a resource name are words. */
export const VD_WORDS = {
  en: {
    head: {
      hopeless: "No chance from the start", badluck: "Bad luck", "badluck!": "Really bad luck", moves: "Your moves cost the most", close: "Close game, decided at the end",
      outplayed: "Outplayed: the winner played well", "outplayed~": "Outplayed on Accuracy", start: "A hard start", even: "No single clear cause",
      lucky: "Luck helped", "lucky!": "Lucky win", despiteLuck: "Won despite bad luck", despiteStart: "Won despite a weak start", strong: "Won from a strong start",
      play: "Won by your play", loose: "Won, though your moves cost a lot",
    },
    th: {
      badluck: { s: "luck {luck}" }, start: { t: "A hard start", s: "after the start {after} (fair share {fair})" }, close: { t: "Close game", s: "{pts} of {target} points", sw: "runner-up {second} of {target} points" }, outplayed: { t: "Outplayed", s: "Accuracy {w} {wacc}, you {acc}" }, moves: { s: "all your moves together {moves} vs best play" },
      lucky: { s: "luck {luck}" }, despiteLuck: { t: "Despite bad luck", s: "luck {luck}" }, despiteStart: { t: "Despite a weak start", s: "after the start {after} (fair share {fair})" }, strong: { t: "A strong start", s: "after the start {after} (fair share {fair})" },
      city: { t: "You missed cities", t1: "You missed a city", l: "{n} times a city was the better move ({cost})", l1: "A city was the better move ({cost})", s: "{n} times, {cost}", s1: "once, {cost}" },
      settle: { t: "You missed settlements", t1: "You missed a settlement", l: "{n} times a settlement was the better move ({cost})", l1: "A settlement was the better move ({cost})", s: "{n} times, {cost}", s1: "once, {cost}" },
      card: { t: "Development cards left unused", l: "{n} times playing or buying a card was better ({cost})", l1: "Playing or buying a card was better ({cost})", s: "{n} times, {cost}", s1: "once, {cost}" },
      spend: { t: "Ended turns too early", l: "{n} times a trade or build beat ending the turn ({cost})", l1: "A trade or build beat ending the turn ({cost})", s: "{n} times, {cost}", s1: "once, {cost}" },
      road: { t: "Roads in the wrong place", l: "{n} times a different road was better ({cost})", l1: "A different road was better ({cost})", s: "{n} times, {cost}", s1: "once, {cost}" },
      boxed: { t: "Built in: no room to grow", l: "No free spot within {r} roads in {n} of {T} turns", s: "no free spot in {n} of {T} turns" },
      ceiling: { t: "Never enough points in reach", l: "On the board at most {max} of {target} points in reach", s: "at most {max} of {target} points" },
      stuck: { t: "Stuck waiting for {res}", t0: "Stuck with cards in hand", l: "{n} turns with {h} or more cards and no new point", s: "{n} turns with {h}+ cards, no point" },
      discard: { t: "Many cards discarded", l: "{n} cards discarded on a seven", s: "{n} cards" },
      robbed: { t: "Stolen and blocked a lot", l: "{n} cards stolen or blocked, the next player {next}", s: "{n} cards, the next player {next}" },
      scarce: { t: "Hardly any {res}", l: "{n} {res} in {T} turns, another player {other}", s: "{n} in {T} turns" },
      turn: { t: "Turn {t} cost the most", l: "Turn {t}: {played} where {better} was better ({cost})", s: "{played} where {better} was better, {cost}" },
      cold: { t: "Your {num} hardly rolled", t2: "Your {num} hardly rolled", l: "{num} came {obs} times, {exp} expected", s: "{obs} times, {exp} expected" },
      event: { t: "Turn {t}: {ev} hurt the most", tu: "Turn {t}: {ev} helped the most", l: "The biggest single luck swing ({cost})", s: "one event, {cost}" },
    },
    ev: { dice: "a roll of {roll}", seven: "a {roll}", steal: "a steal", dev: "a drawn card" },
    kinds: { end: "you ended the turn", city: "a city", settlement: "a settlement", road: "a road", bank: "a bank trade", card: "a card", other: "another move", and: "and", another: { city: "another city", settlement: "another settlement", road: "another road", bank: "another trade", card: "another card" } },
    res: { wood: "lumber", brick: "brick", sheep: "wool", wheat: "grain", ore: "ore" }, resT: { wood: "Lumber", brick: "Brick", sheep: "Wool", wheat: "Grain", ore: "Ore" },
    after: "after the start {after} win chance (fair share {fair})", afterP: "after the start {after} win chance (before your picks: {prior})", luck: "luck {luck}", moves: "all your moves together {moves} vs best play", acc: "Accuracy {w} {wacc}, you {acc}", pts: "{pts} of {target} points",
    label: "Why it went this way", more: "Also",
  },
  nl: {
    head: {
      hopeless: "Kansloos vanaf het begin", badluck: "Pech gehad", "badluck!": "Dikke pech", moves: "Je zetten kostten het meest", close: "Nipt: beslist aan het eind",
      outplayed: "Afgetroefd: de winnaar speelde sterk", "outplayed~": "Afgetroefd op precisie", start: "Een lastige start", even: "Geen één duidelijke oorzaak",
      lucky: "Geluk hielp mee", "lucky!": "Dikke mazzel", despiteLuck: "Gewonnen ondanks pech", despiteStart: "Gewonnen ondanks zwakke start", strong: "Gewonnen vanuit een sterke start",
      play: "Gewonnen door je spel", loose: "Gewonnen, al kostten je zetten veel",
    },
    th: {
      badluck: { s: "geluk {luck}" }, start: { t: "Een lastige start", s: "na de start {after} (eerlijk deel {fair})" }, close: { t: "Nipte eindstand", s: "{pts} van {target} punten", sw: "nummer twee {second} van {target} punten" }, outplayed: { t: "Afgetroefd", s: "Precisie {w} {wacc}, jij {acc}" }, moves: { s: "al je zetten samen {moves} t.o.v. beste zet" },
      lucky: { s: "geluk {luck}" }, despiteLuck: { t: "Ondanks pech", s: "geluk {luck}" }, despiteStart: { t: "Ondanks een zwakke start", s: "na de start {after} (eerlijk deel {fair})" }, strong: { t: "Een sterke start", s: "na de start {after} (eerlijk deel {fair})" },
      city: { t: "Je miste steden", t1: "Je miste een stad", l: "{n} keer was een stad de betere zet ({cost})", l1: "Een stad was de betere zet ({cost})", s: "{n} keer, {cost}", s1: "één keer, {cost}" },
      settle: { t: "Je miste dorpen", t1: "Je miste een dorp", l: "{n} keer was een dorp de betere zet ({cost})", l1: "Een dorp was de betere zet ({cost})", s: "{n} keer, {cost}", s1: "één keer, {cost}" },
      card: { t: "Ontwikkelingskaarten bleven liggen", l: "{n} keer was een kaart spelen of kopen beter ({cost})", l1: "Een kaart spelen of kopen was beter ({cost})", s: "{n} keer, {cost}", s1: "één keer, {cost}" },
      spend: { t: "Te vroeg je beurt beëindigd", l: "{n} keer was ruilen of bouwen beter dan passen ({cost})", l1: "Ruilen of bouwen was beter dan passen ({cost})", s: "{n} keer, {cost}", s1: "één keer, {cost}" },
      road: { t: "Wegen op de verkeerde plek", l: "{n} keer was een andere weg beter ({cost})", l1: "Een andere weg was beter ({cost})", s: "{n} keer, {cost}", s1: "één keer, {cost}" },
      boxed: { t: "Ingebouwd: geen ruimte meer", l: "Geen vrije plek binnen {r} wegen in {n} van {T} beurten", s: "geen vrije plek in {n} van {T} beurten" },
      ceiling: { t: "Nooit genoeg punten binnen bereik", l: "Op het bord hoogstens {max} van {target} punten haalbaar", s: "hoogstens {max} van {target} punten" },
      stuck: { t: "Vast: wachten op {res}", t0: "Vast met kaarten in de hand", l: "{n} beurten met {h} of meer kaarten en geen nieuw punt", s: "{n} beurten met {h}+ kaarten, geen punt" },
      discard: { t: "Veel kaarten afgelegd", l: "{n} kaarten afgelegd bij een zeven", s: "{n} kaarten" },
      robbed: { t: "Veel bestolen en geblokkeerd", l: "{n} kaarten gestolen of geblokkeerd, de volgende speler {next}", s: "{n} kaarten, de volgende speler {next}" },
      scarce: { t: "Bijna geen {res}", l: "{n} {res} in {T} beurten, een ander {other}", s: "{n} in {T} beurten" },
      turn: { t: "Beurt {t} kostte het meest", l: "Beurt {t}: {played} waar {better} beter was ({cost})", s: "{played} waar {better} beter was, {cost}" },
      cold: { t: "Je {num} viel bijna nooit", t2: "Je {num} vielen bijna nooit", l: "{num} viel {obs} keer, verwacht {exp}", l2: "{num} vielen {obs} keer, verwacht {exp}", s: "{obs} keer, verwacht {exp}" },
      event: { t: "Beurt {t}: {ev} kostte het meest", tu: "Beurt {t}: {ev} hielp het meest", l: "De grootste losse gelukswissel ({cost})", s: "één gebeurtenis, {cost}" },
    },
    ev: { dice: "een worp van {roll}", seven: "een {roll}", steal: "een diefstal", dev: "een getrokken kaart" },
    kinds: { end: "je paste", city: "een stad", settlement: "een dorp", road: "een weg", bank: "een bankruil", card: "een kaart", other: "een andere zet", and: "en", another: { city: "een andere stad", settlement: "een ander dorp", road: "een andere weg", bank: "een andere ruil", card: "een andere kaart" } },
    res: { wood: "hout", brick: "baksteen", sheep: "wol", wheat: "graan", ore: "erts" }, resT: { wood: "Hout", brick: "Baksteen", sheep: "Wol", wheat: "Graan", ore: "Erts" },
    after: "na de start {after} winkans (eerlijk deel {fair})", afterP: "na de start {after} winkans (vooraf: {prior})", luck: "geluk {luck}", moves: "al je zetten samen {moves} t.o.v. beste zet", acc: "Precisie {w} {wacc}, jij {acc}", pts: "{pts} van {target} punten",
    label: "Waarom het zo liep", more: "Ook",
  },
};
const LG = (lang) => VD_WORDS[lang === "nl" ? "nl" : "en"];
/** the title of a theme in a language (o: { one: a move theme with one move, res: the resource of stuck / scarce }) */
export function themeTitle(id, lang = "en", o = {}) {
  const W = LG(lang), t = W.th[id];
  if (t?.t) { const tt = o.one && t.t1 ? t.t1 : o.two && t.t2 ? t.t2 : o.up && t.tu ? t.tu : id === "stuck" && !o.res ? t.t0 : t.t; return tt.replace("{res}", o.res ? W[id === "stuck" ? "res" : "resT"][o.res] || o.res : ""); }
  return W.head[id] || "";
}
/** the headline of a verdict in a language */
export const vdHead = (vd, lang = "en", o = {}) => {
  if (!vd) return "";
  if (CONCRETE.includes(vd.kind)) return themeTitle(vd.kind, lang, o);
  return LG(lang).head[`${vd.kind}${vd.soft && VD_WORDS.en.head[`${vd.kind}~`] ? "~" : vd.strong && VD_WORDS.en.head[`${vd.kind}!`] ? "!" : ""}`];
};
/** the supporting parts of a base headline, in order: [key, ...] (the UI words each with VD_WORDS[lang][key] and fills the facts). hasLuck: the luck run is there. A concrete headline: its own line, then the moves (or the luck when the moves are not judged). */
export const vdParts = (vd, hasLuck) => (!vd ? [] : vd.show === "theme" ? ["theme", ...(vd.thin ? (hasLuck ? ["luck"] : []) : ["moves"])] : [vd.show === "close" ? "pts" : vd.show === "acc" ? "acc" : "after", ...(hasLuck ? ["luck"] : []), ...(vd.thin ? [] : ["moves"])]);

/** v2.0.26 the themes for the AI recap and chat (src/review-recap.js, src/review-ai.js): the SAME themes the app shows (it never waits for the model), as facts the model may build on:
 *  [{ id, title (English), role: "headline" | "also", composed, numbers: { name: value } }]. val(ref) -> the store's value. The model may add at most one theme of its own (azure/recap-fn THEMES rule). */
export function themesForAI(vd, val, base = {}) {
  if (!vd) return null;
  const refs = vd.refs || {}, nums = (id) => ({ ...(CONCRETE.includes(id) ? {} : base), ...Object.fromEntries(Object.entries(refs[id] || {}).filter(([, r]) => r).map(([k, r]) => [k, val(r)]).filter(([, v]) => v != null)) });
  const evw = (n) => (VD_WORDS.en.ev[vd.ev?.kind] || "").replace("{roll}", n.roll ?? "");
  const fill = (t, n) => t.replace(/\{(\w+)\}/g, (m, k) => (k === "num" ? [n.num1, n.num2].filter((x) => x != null).join(" and ") : k === "ev" ? evw(n) : n[k] ?? "")).replace(/\s+/g, " ").trim();
  const one = (t, head) => { const n = nums(t.id), tt = head && vd.show !== "theme" ? vdHead(vd, "en") : CONCRETE.includes(t.id) ? themeTitle(t.id, "en", { res: vd.res?.[t.id], two: n.num2 != null, up: !!vd.ev?.up && t.id === "event" }) : VD_WORDS.en.head[t.id === "outplayed" && vd.softOut ? "outplayed~" : t.id] || themeTitle(t.id, "en"); return { id: t.id, title: fill(tt, n), role: head ? "headline" : "also", composed: COMPOSED.includes(t.id), numbers: n }; };
  return [one({ id: vd.kind }, true), ...(vd.sec || []).map((t) => one(t, false))];
}
