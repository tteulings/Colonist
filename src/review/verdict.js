// v2.0.25 THE WHY-VERDICT: one honest headline about why the game went the way it did ("No chance from the start", "Bad luck", "Lost it with your moves" ...).
// Pure: it reads numbers only (whole percent of win chance, game points, Accuracy), all of them facts of the post-game store (src/post-facts.js verdictFacts),
// and returns which bucket the game is in. The words live here too (EN + NL), the numbers never do: the UI fills them from the store (data-fact).
//
// The parts (every one a fact; F = the fair share, 100 / players):
//   after  (vd.after)  the MEASURED win chance right after the set-up (the board, the seat and both start picks together)
//   peak   (vd.peak)   the highest win chance this player held after the set-up (end of each round)
//   luck   (luck)      the Luck tab's own total: dice, steals, drawn cards and the seat order
//   seat   (lkSeat)    the seat-order part of that luck (it is already inside `after`, so the start part leaves it out: no double count)
//   moves  (moveCost)  what the moves AFTER the start gave up against best play (<= 0)
//   start  = after - F - seat: what the set-up itself (board + picks) did to the win chance
// The rule, first match wins (TH holds every threshold; the headline is only blunt when the numbers clearly carry it):
//   LOST  hopeless   (after <= F/2 and peak <= F: never back to a fair share) or (after and peak both <= 0.6 F: low all game), and the start lost more than the moves:
//                    "No chance from the start" (blunt)
//         badluck    luck <= -10 and luck is the biggest cost (>= moves, >= start):     "Bad luck"; "Really bad luck" (blunt) when luck <= -20 and at least twice the moves
//         moves      moves <= -10 and the moves are the biggest cost (>= luck, >= start): "Lost it with your moves"
//         close      your points >= target - 2:                                         "Close game, decided at the end"
//         outplayed  the winner's Accuracy >= yours + 5:                                 "Outplayed: the winner played well"
//         start      start <= -F/3:                                                     "A hard start"
//         even       otherwise:                                                         "No single clear cause"
//   WON   lucky      luck >= 10 and luck >= the start advantage:                        "Luck helped"; "Lucky win" (blunt) when luck >= 20 and at least twice the moves
//         despite    luck <= -10 or start <= -F/3 (the bigger one):                     "Won despite bad luck" / "Won despite a weak start"
//         strong     start >= F (twice the fair share after the set-up):                "Won from a strong start"
//         close      the runner-up has >= target - 1 points:                            "Close game, decided at the end"
//         play       moves > -15:                                                       "Won by your play"
//         loose      otherwise:                                                         "Won, though your moves cost a lot"
export const TH = { hopelessAfter: 0.5, hopelessPeak: 1, lowAfter: 0.6, lowPeak: 0.6, luck: 10, luckBig: 20, luckWon: 10, luckWonBig: 20, moves: 10, closeLost: 2, closeWon: 1, outAcc: 5, startWeak: 1 / 3, startStrong: 1, playMoves: 15 };

const fin = (v) => typeof v === "number" && Number.isFinite(v);
/** v: { won, n, thin (too few scored moves: the moves are not judged, moves counts as 0 and is not shown), fair, after, peak, luck (null = no luck run), seat, moves, pts, target, second (best other points), acc, wacc (the winner's Accuracy) }
 *  -> { kind, strong, tone ("bad" | "good" | "mid"), won, start, show: which supporting parts to show } or null when the base numbers are missing. */
export function whyVerdict(v) {
  if (!v || !fin(v.fair) || !fin(v.after) || !fin(v.moves)) return null;
  const F = v.fair, A = v.after, P = fin(v.peak) ? v.peak : A, hasL = fin(v.luck), L = hasL ? v.luck : 0, seat = fin(v.seat) ? v.seat : 0;
  const M = v.thin ? 0 : Math.max(0, -v.moves), start = A - F - (hasL ? seat : 0), out = (kind, tone, o = {}) => ({ kind, tone, strong: !!o.strong, won: !!v.won, thin: !!v.thin, start, show: o.show || "base" });
  if (!v.won) {
    if (((A <= F * TH.hopelessAfter && P <= F * TH.hopelessPeak) || (A <= F * TH.lowAfter && P <= F * TH.lowPeak)) && F - A >= M) return out("hopeless", "bad", { strong: true });
    if (hasL && L <= -TH.luck && -L >= M && -L >= -start) return out("badluck", "bad", { strong: L <= -TH.luckBig && -L >= 2 * M });
    if (M >= TH.moves && M >= -L && M >= -start) return out("moves", "bad");
    if (fin(v.pts) && fin(v.target) && v.pts >= v.target - TH.closeLost) return out("close", "mid", { show: "close" });
    if (fin(v.acc) && fin(v.wacc) && v.wacc >= v.acc + TH.outAcc) return out("outplayed", "mid", { show: "acc" });
    if (start <= -F * TH.startWeak) return out("start", "bad");
    return out("even", "mid");
  }
  if (hasL && L >= TH.luckWon && L >= start) return out("lucky", "good", { strong: L >= TH.luckWonBig && L >= 2 * M });
  { const dl = hasL && L <= -TH.luck ? -L : 0, ds = start <= -F * TH.startWeak ? -start : 0;
    if (dl || ds) return out(dl >= ds ? "despiteLuck" : "despiteStart", "good"); }
  if (start >= F * TH.startStrong) return out("strong", "good");
  if (fin(v.second) && fin(v.target) && v.second >= v.target - TH.closeWon) return out("close", "good");
  if (M < TH.playMoves) return out("play", "good");
  return out("loose", "mid");
}

/** The words. head: the headline (short, fits one line at 360 px); the supporting parts are filled by the UI with facts: {after} {fair} {luck} {moves} {acc} {wacc} {w} {pts} {target}. */
export const VD_WORDS = {
  en: {
    head: {
      hopeless: "No chance from the start", badluck: "Bad luck", "badluck!": "Really bad luck", moves: "Lost it with your moves", close: "Close game, decided at the end",
      outplayed: "Outplayed: the winner played well", start: "A hard start", even: "No single clear cause",
      lucky: "Luck helped", "lucky!": "Lucky win", despiteLuck: "Won despite bad luck", despiteStart: "Won despite a weak start", strong: "Won from a strong start",
      play: "Won by your play", loose: "Won, though your moves cost a lot",
    },
    after: "after the start {after} win chance (fair share {fair})", luck: "luck {luck}", moves: "your moves {moves}", acc: "Accuracy {w} {wacc}, you {acc}", pts: "{pts} of {target} points",
    label: "Why it went this way",
  },
  nl: {
    head: {
      hopeless: "Kansloos vanaf het begin", badluck: "Pech gehad", "badluck!": "Dikke pech", moves: "Verloren door je eigen zetten", close: "Nipt: beslist aan het eind",
      outplayed: "Afgetroefd: de winnaar speelde sterk", start: "Een lastige start", even: "Geen één duidelijke oorzaak",
      lucky: "Geluk hielp mee", "lucky!": "Dikke mazzel", despiteLuck: "Gewonnen ondanks pech", despiteStart: "Gewonnen ondanks een zwakke start", strong: "Gewonnen vanuit een sterke start",
      play: "Gewonnen door je spel", loose: "Gewonnen, al kostten je zetten veel",
    },
    after: "na de start {after} winkans (eerlijk deel {fair})", luck: "geluk {luck}", moves: "je zetten {moves}", acc: "Precisie {w} {wacc}, jij {acc}", pts: "{pts} van {target} punten",
    label: "Waarom het zo liep",
  },
};
/** the headline of a verdict in a language */
export const vdHead = (vd, lang = "en") => (vd ? VD_WORDS[lang === "nl" ? "nl" : "en"].head[`${vd.kind}${vd.strong && VD_WORDS.en.head[`${vd.kind}!`] ? "!" : ""}`] : "");
/** the supporting parts, in order: [key, ...] (the UI words each with VD_WORDS[lang][key] and fills the facts). hasLuck: the luck run is there. */
export const vdParts = (vd, hasLuck) => (!vd ? [] : [vd.show === "close" ? "pts" : vd.show === "acc" ? "acc" : "after", ...(hasLuck ? ["luck"] : []), ...(vd.thin ? [] : ["moves"])]);
