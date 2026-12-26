// v2.0.16 DAILY PUZZLE screens: the Home card, the Daily puzzle tab and the puzzle itself (one position from a real game, "find the best move":
// tap an option on the REAL board (v2.0.19, src/puzzle-board.js) or in the list, Check, then the reveal: your pick and the best on the board, the grade, the win chance of the top 3, why).
// The bank is made ahead of time (src/puzzle.js, tools/puzzles/). Text is written in the language directly (EN / NL) and the screen is data-i18n-skip:
// the localizer leaves it alone. Move labels and reasons go through the review's own localizer (src/post-text.js).
// w48 the options are LETTERS (A, B, C…, the same on the board, in the list, in the reveal): a row names the move ("City") with its tiles as the review's tile chips,
// not "City on Wool 8, Wool 9, Lumber 5". The list and the board are linked both ways (src/option-link.js, PuzzleBoard.link): a tap on a row or a drag along the letter strip under the board
// shows a see-through piece with its letter on the board (live, 150 ms glide), a tap on the board picks that option. The reveal is the review's look: the class chip
// (icon + word) per option, its difference with the best, your own answer marked; "Try again" replays the puzzle without counting.
import * as P from "./puzzle.js";
import * as D from "./daily.js";
import { PuzzleBoard } from "./puzzle-board.js"; // v2.0.19 the real game board (the game's own renderer), not the review's flat map
import { moveFull, moveTerse, whyLine, parseLabel } from "./post-text.js";
import { RES_COLOR, RES_ICON_URL } from "./resources.js";
import { OptionLink } from "./option-link.js"; // w48 the list half of the list <-> board link (the board half: PuzzleBoard.link)
import { qiIcon, diffIcon } from "./quality-icons.js"; // w48 the review's class icons; w50 the difficulty badge
import { NEAR, ENGINE_ONLY, moveScore, labDots } from "./rule-tiers.js"; // w55 critic 1-2: the rule of thumb in a few words, the tier scores for the comparison
import { isNL } from "./i18n.js";
import { oicon } from "./ui-icons.js";
import { Leaderboard } from "./leaderboard.js";
import { LIMITS, SETUP_LIMITS } from "./sim/index.js"; // w53 read only: where the review's class limits fall (a Δ that rounds across one is shown with one decimal) // v2.0.17 the online leaderboard (off while src/leaderboard-config.js has no address)

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const SUN = `<svg class="dl-sun" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/></svg>`;
const BACK = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5 7.5 12l7 7"/></svg>`;
const CHEV = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>`;
const RES = { w: "wood", b: "brick", s: "sheep", g: "wheat", o: "ore", d: "desert" };
const R5 = ["wood", "brick", "sheep", "wheat", "ore"];
/** w55 r3 the cards a move spends from your hand (a trade before it: at least one more) */
const cardCost = (l) => { l = String(l || ""); const t = tailOf(l), tr = t !== l ? 1 : 0, bank = t.match(/^Bank trade (\d+)/);
  const c = bank ? +bank[1] - (t.match(/→ (.*)$/)?.[1].split(" + ").length || 1) : /^City on/.test(t) ? 5 : /^Settlement on/.test(t) ? 4 + 2 * (+(t.match(/\+(\d) roads?/) || [])[1] || 0) : /^(Road|Longest road)/.test(t) ? 2 : /^(Dev card|Development card)/.test(t) ? 3 : 0;
  return c + tr; };
/** a number and its unit never split: "8\u00a0stippen" */
const nbsp = (x) => String(x || "").replace(/(\d) (dots?|stip(?:pen)?|points?|pts|punt(?:en)?|pnt|cards?|kaart(?:en)?)\b/g, "$1\u00a0$2");
const tailOf = (l) => { l = String(l || ""); return l.includes(", then ") ? l.slice(l.indexOf(", then ") + 7) : l; }; // (a move after a trade: the move)
const RES_W = { wood: ["Lumber", "hout"], brick: ["Brick", "baksteen"], sheep: ["Wool", "wol"], wheat: ["Grain", "graan"], ore: ["Ore", "erts"] };
const DEV_W = { knight: ["Knight", "Ridder"], roadBuilding: ["Road Building", "Wegenbouw"], yearOfPlenty: ["Year of Plenty", "Uitvinding"], monopoly: ["Monopoly", "Monopolie"] };
const GRADE = { best: ["Best move ★", "Beste zet ★"], good: ["Good", "Goed"], could: ["Weaker", "Zwakker"], // w42 the review's classes: best = Good ★ (clearly the best)
  mistake: ["Mistake", "Fout"], blunder: ["Blunder", "Blunder"] };
const GRADE_S = { best: ["Best", "Beste"], good: ["Good", "Goed"], could: ["Weaker", "Zwakker"], mistake: ["Mistake", "Fout"], blunder: ["Blunder", "Blunder"] }; // w53 the class chip in a table row (the star icon says "clearly the best")
const GRADE_Q = { best: "best", good: "good", could: "weak", mistake: "mistake", blunder: "blunder" };
const DIFF = [null, ["Easy", "Makkelijk"], ["Medium", "Gemiddeld"], ["Hard", "Moeilijk"]];
const MAP_W = { island: ["Island", "Eiland"], balanced: ["Balanced island", "Evenwichtig eiland"], lake: ["Lake", "Meer"], isthmus: ["Isthmus", "Landengte"], shape: ["Random shape", "Willekeurige vorm"] }; // v2.0.21 the Start trainer's boards
const TYPE_W = { setup: ["Start", "Start"], build: ["Build", "Bouwen"], trade: ["Trade", "Ruilen"], dev: ["Cards", "Kaarten"], robber: ["Robber", "Rover"] }; // w53 the practice filter's types
const LEVEL_ADJ = [null, ["easy", "makkelijke"], ["medium", "gemiddelde"], ["hard", "moeilijke"]];
const LET = "ABCDEFGHIJ"; // w48 the option letters
const RKEY = { Lumber: "wood", Brick: "brick", Wool: "sheep", Grain: "wheat", Ore: "ore" };
const CARD_W = { Knight: ["Knight", "ridder"], "Road Building": ["Road Building", "wegenbouw"], "Year of Plenty": ["Year of Plenty", "uitvinding"], Monopoly: ["Monopoly", "monopolie"] };
const QOF = { best: ["good", true], good: ["good", false], could: ["weak", false], mistake: ["mistake", false], blunder: ["blunder", false] }; // the puzzle's grade -> the review's class icon (Good ★ = best)
const AGAIN = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4.5 4.5v4h4"/></svg>`;
const PIECE = { settle: `<path d="M-6,5 V-1 L0,-6 L6,-1 V5 Z"/>`, city: `<path d="M-7.5,5.5 V-1.5 H-2 V-5.5 L2,-8.5 L6,-5.5 V-1.5 H7.5 V5.5 Z"/>`, road: `<path d="M-7,5 L7,-5" stroke-width="4" stroke-linecap="round"/>`,
  robber: `<circle cy="-5" r="3.4"/><path d="M-5,6 Q-5.5,-1.5 0,-2.6 Q5.5,-1.5 5,6 Z"/>`, card: `<path fill-rule="evenodd" d="M-4.6,-7.5 H4.6 A1.8,1.8 0 0 1 6.4,-5.7 V5.7 A1.8,1.8 0 0 1 4.6,7.5 H-4.6 A1.8,1.8 0 0 1 -6.4,5.7 V-5.7 A1.8,1.8 0 0 1 -4.6,-7.5 Z M0,-4.2 L1.25,-1.5 4.1,-1.2 2,.75 2.6,3.6 0,2.15 -2.6,3.6 -2,.75 -4.1,-1.2 -1.25,-1.5 Z"/>`,
  end: `<path d="M-5.8,-7.4 H5.8 M-5.8,7.4 H5.8" fill="none" stroke-width="2" stroke-linecap="round"/><path d="M-4.4,-6.4 Q-4.4,-1.6 0,0 Q-4.4,1.6 -4.4,6.4 H4.4 Q4.4,1.6 0,0 Q4.4,-1.6 4.4,-6.4 Z" fill="none" stroke-width="1.7" stroke-linejoin="round"/><path d="M-3,5.6 Q0,1.8 3,5.6 Z"/>`, trade: `<path d="M-6,-3 H5 M2,-6 L5,-3 L2,0 M6,3 H-5 M-2,0 L-5,3 L-2,6" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` };
const ANYLV = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" opacity=".55"><rect x="2" y="9" width="3" height="5" rx="1"/><rect x="6.5" y="6" width="3" height="8" rx="1"/><rect x="11" y="3" width="3" height="11" rx="1"/></svg>`; // w53 "Any level": grey bars, no level's colour
const HAND = `<svg class="pz-hand-ic" width="22" height="18" viewBox="0 0 22 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3.5h6M2 3.5l1.8-1.6M2 3.5l1.8 1.6M14 3.5h6M20 3.5l-1.8-1.6M20 3.5l-1.8 1.6"/><path d="M9.6 10.2V6.6a1.3 1.3 0 0 1 2.6 0v4M12.2 9.4a1.3 1.3 0 0 1 2.6 0v1.4M9.6 10.2l-1-1a1.3 1.3 0 0 0-1.9 1.8l2.6 3.6a3.6 3.6 0 0 0 2.9 1.4h1.2a2.8 2.8 0 0 0 2.8-2.8v-2.2a1.3 1.3 0 0 0-2.6 0"/></svg>`; // w53 the swipe hint: a finger and two arrows
const LVM = `<svg viewBox="0 0 14 12" width="14" height="12"><rect x="0" y="7" width="3.5" height="5" rx="1"/><rect x="5.25" y="3.5" width="3.5" height="8.5" rx="1"/><rect x="10.5" y="0" width="3.5" height="12" rx="1"/></svg>`; // w55 the level mark in a day cell: the badge's bars, filled by level, in ink (r2: no result hue; r3 the level tiles and the sheet badge too)
const FLAG = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>`;

export class PuzzleUi {
  constructor(game, daily) { this.game = game; this.daily = daily; this.bank = null; this.screen = null; this.sel = null; this.lb = new Leaderboard(); }
  nl() { return isNL(); }
  L(en, nl) { return this.nl() ? nl : en; }
  today() { return P.today(); }
  label(day) { return D.dayLabel(day, this.nl()); }
  countdown() { const ms = D.msToNextDay(), m = Math.max(1, Math.ceil(ms / 60000)), h = Math.floor(m / 60); return this.nl() ? (h ? `Nieuwe puzzel over ${h} u ${m % 60} min` : `Nieuwe puzzel over ${m} min`) : (h ? `New puzzle in ${h} h ${m % 60} min` : `New puzzle in ${m} min`); }
  tick() { document.querySelectorAll("[data-pz-count]").forEach((e) => { e.textContent = this.countdown(); }); }
  badge() { return !P.answerOf(this.today()); }
  streakChip() {
    const s = P.streak(this.today());
    return s.cur > 0 ? `<span class="sh-chip dl-streak" role="img" aria-label="${s.cur} ${this.L(s.cur === 1 ? "day" : "days", s.cur === 1 ? "dag" : "dagen")}">${SUN}<span>${s.cur} ${this.L(s.cur === 1 ? "day" : "days", s.cur === 1 ? "dag" : "dagen")}</span></span>` : "";
  }
  gradeChip(a) { return a ? `<span class="sh-chip pz-grade q-${GRADE_Q[a.cls]}">${esc(this.L(...GRADE[a.cls]))}${a.cls !== "best" && a.loss > 0 ? ` <i>−${a.loss}%</i>` : ""}</span>` : ""; }

  // ── the gold card (Home and the tab) ──
  cardHtml(where = "play") {
    const day = this.today(), a = P.answerOf(day), id = `pzH-${where}`;
    const head = `<div class="dl-top"><span class="dl-eyebrow">${this.L("Today", "Vandaag")}</span><span class="sh-chip dl-date">${this.label(day)}</span>${this.streakChip()}</div><h2 id="${id}">${this.L("Daily puzzle", "Dagpuzzel")}</h2>`;
    if (a) return `<section class="sh-card gold sh-dcard compact done" data-dl-card="done" data-pz-card="done" aria-labelledby="${id}" data-i18n-skip>${head}
      <div class="dl-cmp-row"><div class="dl-cmp-tx">${this.gradeChip(a)}<p class="dl-count" data-pz-count aria-live="off">${this.countdown()}</p></div><button type="button" class="btn" data-pz="open">${this.L("See it", "Bekijk")}</button></div></section>`;
    if (where === "play") return `<section class="sh-card gold sh-dcard compact" data-dl-card="open" data-pz-card="open" aria-labelledby="${id}" data-i18n-skip><div class="dl-top"><span class="dl-eyebrow">${this.L("Today", "Vandaag")}</span><span class="sh-chip dl-date">${this.label(day)}</span>${this.streakChip()}</div>
      <div class="dl-cmp-row"><div class="dl-cmp-tx"><h2 id="${id}">${this.L("Daily puzzle", "Dagpuzzel")}</h2><p>${this.L("Find the best move", "Vind de beste zet")}</p></div><button type="button" class="btn primary" data-pz="open">${oicon("target")}${this.L("Solve", "Oplossen")}</button></div></section>`; // Home: one compact row, New game stays in view
    return `<section class="sh-card gold sh-dcard" data-dl-card="open" data-pz-card="open" aria-labelledby="${id}" data-i18n-skip>${head}
      <div class="pz-cardrow"><span class="pz-cardic" aria-hidden="true">${oicon("target")}</span><span class="pz-cardtx"><b>${this.L("Find the best move", "Vind de beste zet")}</b><small>${this.L("One position from a real game. The same for everyone today.", "Eén stelling uit een echt spel. Vandaag voor iedereen dezelfde.")}</small></span></div>
      <button type="button" class="btn primary block" data-pz="open">${oicon("target")}${this.L("Solve today's puzzle", "Los de puzzel op")}</button></section>`;
  }

  // ── the tab ──
  tabHtml() {
    return `<div class="hm-col sh-col" data-i18n-skip>
      <header class="sh-title"><h1>${this.L("Daily puzzle", "Dagpuzzel")}</h1></header>
      ${this.game.home.updateHtml(false)}
      ${this.cardHtml("tab")}
      ${this.histHtml()}
      ${this.lb.cardHtml()}
      <button type="button" class="sh-card dl-link" data-pz="practice"><span class="dl-link-ic">${oicon("target")}</span><span class="dl-link-t"><b>${this.L("Practice puzzle", "Oefenpuzzel")}</b><small>${this.L("A random puzzle. Doesn't count for your streak.", "Een willekeurige puzzel. Telt niet voor je reeks.")}</small></span>${CHEV}</button>
      <button type="button" class="sh-card dl-link" data-pz="trainer"><span class="dl-link-ic">${FLAG}</span><span class="dl-link-t"><b>${this.L("Start trainer", "Starttrainer")}</b><small>${esc(this.trainerLine())}</small></span>${CHEV}</button>
      <button type="button" class="sh-card dl-link" data-dl="challenge"><span class="dl-link-ic">${oicon("dice")}</span><span class="dl-link-t"><b>${this.L("Daily challenge game", "Dagspel")}</b><small>${esc(this.challengeLine())}</small></span>${CHEV}</button>
    </div>`;
  }
  /** w55 MY DAYS at a glance: a summary row (the streak with the sun, the best streak, % best moves, the average win-chance cost) and the class mix bar over a
   *  5-week grid (Monday first, ending this week): each day in its class colour with the review's icon, a missed day dashed, today ringed, the current streak a
   *  connected gold run with the sun on its head. A day is a tap: its sheet (daySheet); today unsolved opens the puzzle. The same data as before (colonist.puzzle.v1). */
  histHtml() {
    const today = this.today(), all = P.loadAll().days, s = P.streak(today), nl = this.nl(), keys = Object.keys(all).map(Number), n = keys.length, L = this.dlist;
    const lvOf = (d) => { const p = L && this.dayPuzzle(d, all[d], L); return p ? P.difficultyOf(p) : 0; }; // w55 the level through the puzzle module (no spoiler: never today unsolved or later)
    const first = n ? Math.min(...keys) : today, wk0 = (d) => d - ((D.dateOfDay(d).wd + 6) % 7), lead = today - wk0(today);
    const start = Math.max(today - lead - 28, Math.min(wk0(first), today - lead - 21)), nd = today - lead + 7 - start; // r1 5 weeks; before the first play only the weeks that matter (4 at least)
    const last = all[today] ? today : today - 1, run0 = s.cur > 0 ? last - s.cur + 1 : Infinity, inRun = (d) => d >= run0 && d <= last;
    const mon = (d) => D.monthName(D.dateOfDay(d).m, nl).slice(0, 3);
    const cells = [];
    for (let d = start; d < start + nd; d++) {
      const a = all[d], dd = D.dateOfDay(d).d, col = (d - start) % 7, r = inRun(d), now = d === today;
      const cls = `pz-dc${a ? ` played q-${GRADE_Q[a.cls]}` : d > today ? " fut" : now ? " open" : d >= first ? " miss" : " old"}${r ? " run" : ""}${r && inRun(d + 1) && col < 6 ? " rr" : ""}${r && d === last ? " rend" : ""}${now ? " now" : ""}`; // r2 a day before the first play: a plain faint cell (still a tap: practice)
      const what = a ? `${this.L(...GRADE_S[a.cls])}${a.loss > 0 ? `, −${a.loss}%` : ""}` : now ? this.L("not solved yet", "nog niet opgelost") : d >= first ? this.L("not solved", "niet opgelost") : this.L("before your first day, practice", "voor je eerste dag, oefenen");
      const [q, star] = a ? QOF[a.cls] || ["weak", false] : [], lv = a || (d < today && d >= first) ? lvOf(d) : 0; // (never today unsolved or later: no spoilers; none before the first play)
      const face = `<span class="pz-dn">${dd}</span>${lv ? `<i class="pz-lvm d${lv}" aria-hidden="true">${LVM}</i>` : ""}${a ? qiIcon(q, 22, star) : d > today || d < first ? "" : `<i class="pz-dnil" aria-hidden="true"></i>`}${r && d === last ? SUN : ""}`; // r1 the date on every day; the level a small mark in its colour
      const lvW = lv ? `, ${this.L(...DIFF[lv]).toLowerCase()}` : "";
      cells.push(d > today ? `<span class="${cls}" data-day="${d}" aria-hidden="true">${face}</span>` : `<button type="button" class="${cls}" data-day="${d}" data-pz-day="${d}"${lv ? ` data-diff="${lv}"` : ""} aria-label="${esc(`${this.label(d)}: ${what}${lvW}`)}">${face}</button>`);
    }
    const wd = nl ? ["M", "D", "W", "D", "V", "Z", "Z"] : ["M", "T", "W", "T", "F", "S", "S"];
    let top = `<p class="pz-hnone">${this.L("Solve today's to start. Practise earlier days.", "Los vandaag op. Eerdere dagen kun je oefenen.")}</p>`;
    if (n) {
      const cnt = { best: 0, good: 0, could: 0, mistake: 0, blunder: 0 }; keys.forEach((k) => { if (cnt[all[k].cls] != null) cnt[all[k].cls]++; });
      const pct = Math.round((100 * cnt.best) / n), avg = keys.reduce((t, k) => t + (+all[k].loss || 0), 0) / n;
      const av = avg > 0 ? `−${(Math.round(avg * 10) / 10).toLocaleString(nl ? "nl-NL" : "en-GB")}%` : "0%";
      const tile = (b, t, c = "") => `<div class="pz-st${c}"><b>${b}</b><small>${t}</small></div>`;
      const segs = Object.entries(cnt).filter(([, v]) => v), mix = segs.map(([k, v]) => `<i class="q-${GRADE_Q[k]}" style="flex-grow:${v}"></i>`).join(""), mixN = segs.map(([, v]) => `<span style="flex-grow:${v}">${v}</span>`).join(""); // r2 the counts under their segments, in ink (contrast)
      const mixL = Object.entries(cnt).filter(([, v]) => v).map(([k, v]) => `${v} ${this.L(...GRADE_S[k])}`).join(", ");
      let lvs = "";
      if (L) { const by = [null, [0, 0], [0, 0], [0, 0]]; keys.forEach((k) => { const v = lvOf(k); if (by[v]) { by[v][1]++; if (all[k].cls === "best") by[v][0]++; } });
        lvs = `<p class="pz-lvcap">${this.L("Best move by level", "Beste zet per niveau")}</p><div class="pz-lvs">${[1, 2, 3].filter((v) => by[v][1]).map((v) => `<div class="pz-lv" data-lv="${v}" role="img" aria-label="${esc(`${this.L(...DIFF[v])}: ${by[v][0]}/${by[v][1]} ${this.L("best move", "beste zet")}`)}"><span class="pz-lvt" aria-hidden="true"><i class="pz-lvm d${v}">${LVM}</i><b>${by[v][0]}/${by[v][1]}</b></span><span class="pz-lvb" aria-hidden="true"><i style="width:${Math.round((100 * by[v][0]) / by[v][1])}%"></i></span><small aria-hidden="true">${this.L(...DIFF[v])}</small></div>`).join("")}</div>`; }
      top = `<div class="pz-stats">${tile(`${SUN}${s.cur}`, this.L("Streak", "Reeks"), " sun")}${tile(s.best, this.L("Best streak", "Beste reeks"))}${tile(`${pct}%`, this.L("Best move", "Beste zet"))}${tile(av, this.L("Avg cost", "Gem. verlies"))}</div>
        <div class="pz-mix" role="img" aria-label="${esc(mixL)}">${mix}</div><div class="pz-mixn" aria-hidden="true">${mixN}</div>${lvs}`;
    }
    return `<section class="sh-card pz-hist" aria-labelledby="pzMD"><div class="sh-card-head"><h2 id="pzMD">${this.L("My days", "Mijn dagen")}</h2><span class="pz-mon">${mon(start)}${mon(start) !== mon(start + nd - 1) ? ` – ${mon(start + nd - 1)}` : ""}</span></div>
      ${top}
      <div class="pz-wd" aria-hidden="true">${wd.map((w) => `<small>${w}</small>`).join("")}</div>
      <div class="pz-cal">${cells.join("")}</div></section>`;
  }
  /** w55 the puzzle of a day: the answered one (by its source when the bank changed), else the day's own in the walk */
  dayPuzzle(d, a, list) { let i = a ? a.i : P.dayIndex(d, list); if (a?.src && list[i]?.src !== a.src) { const j = list.findIndex((x) => x.src === a.src); if (j >= 0) i = j; } return list[i] || null; }
  /** w55 the day taps; the levels need the bank: the first time the card is drawn without them and redrawn once it is in */
  bindDays(root) {
    root.querySelectorAll("[data-pz-day]").forEach((b) => b.addEventListener("click", () => { this.game.sfx?.click?.(); this.daySheet(+b.dataset.pzDay); }));
    if (this.dlist || this.dlistP) return;
    this.dlistP = P.loadBank().then((b) => { this.dlist = b.list; const h = document.querySelector(".pz-hist"); if (!h) return; const t = document.createElement("div"); t.innerHTML = this.histHtml(); const n = t.firstElementChild; h.replaceWith(n); this.bindDays(n); }).catch(() => {}).finally(() => { this.dlistP = null; });
  }
  /** w55 a day's sheet: the class (icon + word) and its win-chance cost, your letter and the best letter (the reveal's letters), "See the puzzle" (the day's reveal);
   *  a day not solved: its puzzle as practice (counts for nothing) */
  async daySheet(d) {
    const a = P.loadAll().days[d], ui = this.daily;
    if (!a && d === this.today()) return this.open({});
    const body = a ? (() => { const [q, star] = QOF[a.cls] || ["weak", false]; return `<div class="pz-dsh"><div class="pz-dsh-v q-${GRADE_Q[a.cls]}">${qiIcon(q, 34, star)}<span><b>${esc(this.L(...GRADE[a.cls]))}</b><small>${a.loss > 0 ? `−${a.loss}% ${this.L("win chance", "winkans")}` : this.L("No win chance lost", "Geen winkans verloren")}</small></span></div>
        <div class="pz-dsh-l"><span class="pz-lt"><span class="pz-let you">·</span><span class="pz-ltx"><small>${this.L("You", "Jij")}</small><b></b></span></span><span class="pz-lt"><span class="pz-let best">·</span><span class="pz-ltx"><small>${this.L("Best", "Beste")}</small><b></b></span></span></div></div>`; })()
      : `<div class="pz-dsh"><div class="pz-dsh-v miss"><i class="pz-dnil big" aria-hidden="true"></i><span><b>${this.L("Not solved", "Niet opgelost")}</b><small>${this.L("Doesn't count for your streak.", "Telt niet mee voor je reeks.")}</small></span></div></div>`;
    const foot = `<button type="button" class="btn primary block" data-s="see">${a ? this.L("See the puzzle", "Bekijk de puzzel") : this.L("Practise this puzzle", "Oefen deze puzzel")}</button>`;
    const el = ui.openSheet({ id: "pzday", title: esc(this.label(d)), body, foot });
    el.setAttribute("data-i18n-skip", "");
    let bank = null;
    el.querySelector("[data-s=see]").addEventListener("click", async () => {
      this.game.sfx?.click?.(); ui.closeSheet(true);
      if (a) return this.open({ day: d });
      try { bank = bank || (await P.loadBank()); } catch (_) { return this.open({ practice: true }); }
      this.open({ practice: true, replay: true, index: P.dayIndex(d, bank.list), day: d });
    });
    try { bank = await P.loadBank(); } catch (_) { return el; }
    if (ui.sheet?.el !== el) return el;
    const p = this.dayPuzzle(d, a, bank.list); if (!p) return el;
    el.querySelector("#dlSheetT").insertAdjacentHTML("afterend", (() => { const v = P.difficultyOf(p, bank), n = DIFF[v] ? v : 2; return `<div class="pz-dsh-lv"><span class="sh-chip pz-lvchip d${n}" role="img" aria-label="${esc(this.L(`Difficulty: ${DIFF[n][0]}`, `Moeilijkheid: ${DIFF[n][1]}`))}"><i class="pz-lvm d${n}" aria-hidden="true">${LVM}</i><span aria-hidden="true">${this.L(...DIFF[n])}</span></span></div>`; })()); // the level badge (Easy / Medium / Hard), r2 beside the date
    if (!a || !p.c[a.c]) return el;
    const i = bank.list.indexOf(p);
    const you = this.letter(p, a.c, i), best = this.letter(p, 0, i), lt = el.querySelectorAll(".pz-let");
    lt[0].textContent = you; lt[1].textContent = best;
    const head = (ci) => { try { return this.optParts(p, ci).head || ""; } catch (_) { return ""; } }, bs = el.querySelectorAll(".pz-ltx b");
    bs[0].textContent = head(a.c); bs[1].textContent = head(0);
    if (a.c === 0) { lt[0].classList.add("best"); lt[1].closest(".pz-lt").remove(); } // (your answer was the best: one tile, in green)
    return el;
  }
  /** the line under the Daily challenge link: the whole-game run of v1.99.5 (src/daily-ui.js), in its state */
  challengeLine() {
    const st = this.daily.state(), run = D.loadRunMeta(), nl = this.nl();
    if (st === "busy" && run) return this.L(`In progress · turn ${run.turn} of ${D.TURN_LIMIT}`, `Bezig · beurt ${run.turn} van ${D.TURN_LIMIT}`);
    if (st === "late" && run) return this.L(`Unfinished run of ${this.label(run.day)}`, `Onafgemaakte run van ${this.label(run.day)}`);
    if (st === "done") { const r = D.loadDays()[this.today()]; if (r) return `${this.L("Today", "Vandaag")}: ${D.resultLine(r, nl)}`; }
    return this.L("A whole game: the same board and rolls for everyone", "Een heel spel: voor iedereen hetzelfde bord en dezelfde worpen");
  }
  bind(root) { this.bindDays(root); // w55 a day in My days
    root.querySelectorAll("[data-pz]").forEach((b) => b.addEventListener("click", () => { this.game.sfx?.click?.(); if (b.dataset.pz === "practice") this.open({ practice: true }); else if (b.dataset.pz === "trainer") this.open({ trainer: true }); else this.open({}); })); this.lb.bind(root); }
  /** w53 the line under the practice filters: "New hard Trade puzzle"; none = "type" | "level": nothing matches, this is the nearest one */
  filterNote(none, p) {
    const f = this.pfilter && this.pfilter !== "all" ? this.pfilter : null, d = this.pdiff || 0, nl = this.nl();
    const ty = f ? TYPE_W[f][nl ? 1 : 0] : "", adj = d ? LEVEL_ADJ[d][nl ? 1 : 0] : "";
    const what = nl ? `${adj ? adj + " " : ""}${ty ? ty + "-" : ""}puzzel` : `${adj ? adj + " " : ""}${ty ? ty + " " : ""}puzzle`;
    if (none === "type") return this.L(`No ${ty} puzzles yet. Here is another one.`, `Nog geen ${ty}-puzzels. Hier is een andere.`);
    if (none === "level") { const got = LEVEL_ADJ[P.difficultyOf(p, this.bank)] || LEVEL_ADJ[2]; return this.L(`No ${what}s. Here is a ${got[0]} one.`, `Geen ${what}s. Dit is een ${got[1]}.`); }
    const tag = [d ? DIFF[d][nl ? 1 : 0].toLowerCase() : "", ty].filter(Boolean).join(" · "); void what; // w53 r5 short, one line at 360: "Nieuw: moeilijk · Ruilen"
    return tag ? this.L(`New: ${tag}`, `Nieuw: ${tag}`) : this.L("New puzzle", "Nieuwe puzzel");
  }
  /** w53 a start spot's facts from the board: dots, resources, 6/8 numbers, harbour, the robber on it */
  spotFacts(p, k) {
    let g; try { g = this.board(p).g; } catch (_) { return null; }
    const G = g.geometry, n = p.c[k]?.f?.node; if (n == null || !G.nodes[n]) return null;
    const hs = G.nodes[n].adjacentHexes.map((h) => G.hexes[h]).filter((h) => h && h.number && RES_W[h.resource]);
    const port = (g.ports || []).find((q) => G.edges[q.edgeId]?.nodes.includes(n)), rob = hs.find((h) => h.id === g.robberHexId);
    return { tiles: hs.map((h) => [h.resource, h.number, 6 - Math.abs(7 - h.number)]), dots: hs.reduce((a, h) => a + 6 - Math.abs(7 - h.number), 0), res: new Set(hs.map((h) => h.resource)), hot: hs.filter((h) => h.number === 6 || h.number === 8).map((h) => h.number), port: port ? port.type : null, rob: rob ? [rob.resource, rob.number] : null };
  }
  /** w53 why spot a beats spot b, the first real difference: [kind, words] (the robber on b, a resource b lacks, a 6 or 8, a harbour, more dots, else the mix) */
  spotDiff(p, a, b) {
    const W = (r) => (this.nl() ? RES_W[r][1] : RES_W[r][0].toLowerCase()), A = this.spotFacts(p, a), B = this.spotFacts(p, b); if (!A || !B) return null; // (mid-sentence: lower case)
    const miss = [...A.res].filter((r) => !B.res.has(r)).slice(0, 2).map(W); // (the caller joins them: "gives ore and grain", "but no ore or grain")
    if (B.rob && !A.rob) return { k: "rob", m: `${W(B.rob[0])} ${B.rob[1]}`, A, B };
    if (miss.length) return { k: "res", m: miss, A, B };
    if (A.hot.length && !B.hot.length) return { k: "hot", m: A.hot[0], A, B };
    if (A.port && !B.port) return { k: "port", m: A.port === "any" ? "3:1" : `2:1 ${W(A.port)}`, A, B };
    if (A.dots > B.dots) return { k: "dots", A, B };
    // w53 r6 the mix made concrete: a resource b only has on a poor number (2, 3, 11, 12) that a has on a better one; fewer 6s and 8s; b's poorest number
    const best = (F, r) => Math.max(0, ...F.tiles.filter((t) => t[0] === r).map((t) => t[2])), low = [...A.res].map((r) => [r, best(A, r), best(B, r)]).filter(([, x, y]) => y > 0 && y <= 2 && x >= y + 2).sort((u, v) => v[1] - v[2] - (u[1] - u[2]))[0];
    if (low) { const n = B.tiles.filter((t) => t[0] === low[0]).sort((u, v) => v[2] - u[2])[0][1]; return { k: "low", m: W(low[0]), n, A, B }; }
    if (A.hot.length > B.hot.length) return { k: "hot2", A, B };
    const poor = (F) => Math.min(...F.tiles.map((t) => t[2])), pb = B.tiles.length ? B.tiles.find((t) => t[2] === poor(B)) : null;
    if (pb && A.tiles.length && poor(B) < poor(A)) return { k: "poor", m: W(pb[0]), n: pb[1], A, B };
    return { k: "mix", A, B };
  }
  /** w53 Why (every start spot: never the best spot alone), one sentence comparing the best spot with yours: "A gives wool; your spot D doesn't, and A has 13 vs 11 dots" */
  spotWhy(p, ci, vs = null) {
    const other = vs ?? (ci !== 0 ? ci : 1), d = this.spotDiff(p, 0, other); if (!d) return "";
    if (vs != null && (d.k === "dots" || d.k === "mix")) return ""; // (critic 1: a factor beyond the dots, or none)
    const A = this.letter(p, 0), B = this.letter(p, other), yours = ci === other;
    const sp = yours ? this.L(`your spot ${B}`, `jouw plek ${B}`) : vs != null ? B : this.L(`the next spot ${B}`, `de volgende plek ${B}`), Sp = sp[0].toUpperCase() + sp.slice(1);
    const a = d.A.dots, b = d.B.dots, an = (n) => (n === 8 || n === 11 ? `an ${n}` : `a ${n}`); // (EN: an 8, an 11)
    const t = {
      rob: this.L(`The robber sits on ${sp} (${d.m}); ${A} is free`, `Op ${sp} staat de rover (${d.m}); ${A} is vrij`),
      res: this.L(`${A} gives ${d.k === "res" ? d.m.join(" and ") : ""}; ${sp} doesn't`, `${A} geeft ${d.k === "res" ? d.m.join(" en ") : ""}; ${sp} niet`),
      hot: this.L(`${A} touches ${an(d.m)}; ${sp} touches no 6 or 8`, `${A} ligt aan een ${d.m}; ${sp} aan geen 6 of 8`),
      port: this.L(`${A} is on a ${d.m} harbour; ${sp} isn't`, `${A} ligt aan een ${d.m}-haven; ${sp} niet`),
      dots: this.L(`${A} has more dots than ${sp}: ${a} vs ${b}`, `${A} heeft meer stippen dan ${sp}: ${a} tegen ${b}`),
      low: this.L(`${Sp} has ${d.m} only on ${an(d.n)}; ${A} on a better number`, `${Sp} heeft ${d.m} alleen op een ${d.n}; ${A} op een beter getal`),
      hot2: this.L(`${A} touches more 6s and 8s than ${sp}`, `${A} ligt aan meer zessen en achten dan ${sp}`),
      poor: this.L(`${Sp} leans on ${d.m} ${d.n}, a poor number; ${A} has none that low`, `${Sp} leunt op ${d.m} ${d.n}, een zwak getal; ${A} heeft er geen zo laag`),
      mix: this.L(`${A} and ${sp} are close on paper; the simulated games favour ${A}`, `${A} en ${sp} liggen op papier dicht bij elkaar; de gesimuleerde spellen kiezen ${A}`),
    }[d.k];
    if (d.k === "dots" || a === b) return t; // (equal dots: nothing to add)
    return a > b ? this.L(`${t}, and ${A} has ${a} vs ${b} dots`, `${t}, en ${A} heeft ${a} tegen ${b} stippen`) : this.L(`${t}, though ${B} has ${b} vs ${a} dots`, `${t}, al heeft ${B} ${b} tegen ${a} stippen`);
  }
  /** w53 a start-spot row whose dots say more than its grade: the short reason ("but no Ore"), against the better spot with fewer dots */
  spotBut(p, k) {
    const fk = this.spotFacts(p, k); if (!fk) return "";
    const j = p.c.map((_, x) => x).filter((x) => x !== k && p.c[x].w > p.c[k].w).find((x) => (this.spotFacts(p, x)?.dots ?? 99) < fk.dots); if (j == null) return "";
    const d = this.spotDiff(p, j, k); if (!d) return "";
    const w = { rob: this.L("the robber is on it", "de rover staat erop"), res: d.k === "res" ? this.L(`no ${d.m.join(" or ")}`, `geen ${d.m.join(" of ")}`) : "", hot: this.L("no 6 or 8", "geen 6 of 8"), port: this.L("no harbour", "geen haven"), dots: "", low: this.L(`${d.m} only on ${d.n === 8 || d.n === 11 ? "an" : "a"} ${d.n}`, `${d.m} alleen op een ${d.n}`), hot2: this.L("fewer 6s and 8s", "minder zessen en achten"), poor: this.L(`leans on ${d.n === 8 || d.n === 11 ? "an" : "a"} ${d.n}`, `leunt op een ${d.n}`), mix: "" }[d.k]; // w53 r6 concrete, or nothing
    const top = this.spotFacts(p, 0)?.dots ?? 0, but = fk.dots >= top; // w53 r7 "but" only against the best spot's dots (as many or more); fewer dots: "and"
    return w ? (but ? this.L(`but ${w}`, `maar ${w}`) : w) : ""; // (w55 r3: on its own line under the dots, no dangling "and")
  }
  /** v2.0.21 the practice filter: All / Start / Build / Trade / Cards / Robber (a new practice puzzle of that type) */
  /** w50 the difficulty badge: the signal-bars icon in the level's colour and the word */
  /** w55 the rule that finds the best (the lowest tier of human rules that picks it, src/puzzle.js findOf), or: the rules miss it, the simulation sees more */
  /** w55 critic 1-4: the rule box (the difficulty icon in the tier's colour, "Basic rule: …" with this puzzle's own numbers) and whether the Why below it
   *  still adds something (a Basis start spot or trade says it all in the box). Engine-only: the rule of thumb, where it goes wrong and the deciding factor,
   *  or "only the simulation finds this one". -> { tier, html, why: boolean } */
  explain(p, ci) {
    const f = P.findOf(p, this.bank), nl = this.nl(), t = f.tier, A = this.letter(p, 0);
    const body = (r) => { const x = this.L(...r); return x.slice(x.indexOf(": ") + 2); };
    const lead = [null, ["Basic rule", "Basisregel"], ["Advanced rule", "Gevorderde regel"], ["Expert rule", "Expertregel"]][t];
    const word = (k) => { const h = this.optParts(p, k).head; return `${this.letter(p, k)} (${h[0].toLowerCase()}${h.slice(1)})`; }; // (w55 r5 critic 4: never "settlement + 2 roads A")
    const dotsW = this.L("dots", "stippen"), or = this.L(" or ", " of ");
    // w55 r4 critic 2: no rule and no board fact: the gap the simulation sees, against the rule of thumb's pick (the player's own when it is theirs)
    const gapTo = (k) => { const g = this.fmt(p).raw(Math.max(0, p.c[0].w - p.c[k].w)), K = `${ci === k ? this.L("your ", "jouw ") : ""}${this.letter(p, k)}`;
      return this.L(`the simulation picks ${A}, with ${g} percentage points more win chance than ${K}`, `de simulatie kiest ${A}, met ${g} procentpunt meer winkans dan ${K}`); };
    let text = "", why = true;
    if (t === 0) {
      const near = f.near || {}, k = near.k ?? null, tieTop = p.k === "robber" && this.leaderTie(p); // (w55 r5 critic 3: no "leader" when the others are level)
      const rule = `${this.L("The rule of thumb", "De vuistregel")} (${tieTop ? this.L("the tile with the most dots", "het vak met de meeste stippen") : this.L(...(NEAR[p.k] || NEAR.build))})`;
      const because = this.L(", because ", ", want ");
      const sim = this.L(`the simulation picks ${A}`, `de simulatie kiest ${A}`);
      const tied = near.tied || [], others = tied.filter((x) => x !== 0);
      if (k != null && k !== 0) { // the rule of thumb picks another option: the deciding factor, or what tells the two apart
        // w55 r4-r5: the rule of thumb's pick is even the weakest option here: say so in the same clause (a road: what is wrong with it)
        const K = this.letter(p, k), worst = p.c.every((c, j) => j === k || c.w > p.c[k].w), rw = worst && this.optParts(p, k).piece === "road" ? this.roadWords(p, k, true) : "";
        const pk = worst ? this.L(`${rule} picks ${K}, here the weakest option${rw ? ` (${rw})` : ""}`, `${rule} kiest ${K}, hier de zwakste optie${rw ? ` (${rw})` : ""}`) : this.L(`${rule} picks ${K}`, `${rule} kiest ${K}`);
        const fac = this.factorOf(p, f, ci, k);
        if (fac) { text = `${pk}; ${this.L(...fac)}`; why = p.k === "setup" ? ci !== k : !/^(Dev card|Development card)$/.test(tailOf(p.c[0].l)); }
        else { const x = this.apart(p, f, [k]); text = x ? `${pk}; ${sim}${because}${this.L(...x)}` : worst ? `${pk}; ${sim}` : `${pk}; ${gapTo(k)}`; why = p.k !== "robber"; }
      } else if (others.length) { // a tie at the top of the rule of thumb (critic 5: one concrete fact per option, or what tells them apart)
        const ks = tied.includes(0) ? [0, ...others] : others, Ls = ks.map((j) => this.letter(p, j)), list = (w) => `${Ls.slice(0, -1).join(", ")}${w}${Ls[Ls.length - 1]}`;
        const d = p.k === "setup" ? f.dots?.[ks[0]] : p.k === "robber" ? (near.rdots ? near.rdots[ks[0]] : f.hexes ? f.hexes[ks[0]].reduce((a, x) => a + x.dots, 0) : null) : labDots(p.c[ks[0]].l), eq = d ? ` (${d} ${dotsW})` : "";
        const x = this.apart(p, f, others), how = x ? `${because}${this.L(...x)}` : ""; // (w55 r5 critic 4: never "A. A …")
        text = tied.includes(0)
          ? (x ? this.L(`${rule} sees ${list(" and ")} as equal${eq}; the simulation picks ${A}${how}`, `${rule} ziet ${list(" en ")} gelijk${eq}; de simulatie kiest ${A}${how}`)
            : this.L(`${rule} sees ${list(" and ")} as equal${eq}; `, `${rule} ziet ${list(" en ")} gelijk${eq}; `) + gapTo(others[0]))
          : x ? this.L(`${rule} picks ${list(" or ")}${eq}; ${sim}${how}`, `${rule} kiest ${list(" of ")}${eq}; ${sim}${how}`)
          : this.L(`${rule} picks ${list(" or ")}${eq}; `, `${rule} kiest ${list(" of ")}${eq}; `) + gapTo(others[0]);
        why = p.k === "setup" || (!x && p.k !== "robber");
      }
      else { text = this.L(...ENGINE_ONLY); why = p.k !== "robber"; }
      return { tier: 0, text, why };
    }
    let rb = body(f.rule);
    if (p.k === "robber" && this.leaderTie(p) && /leader|leider/.test(rb)) rb = this.L("the tile with the most dots of the others, never your own", "het vak met de meeste stippen van de anderen, nooit je eigen"); // (w55 r5 critic 3)
    if (p.k !== "setup" && p.k !== "robber" && p.k !== "trade" && t === 1) rb = this.L(...NEAR.build); // (the Basis order itself: "city, settlement, road, card")
    if (p.k !== "setup" && p.k !== "robber" && t === 2) rb = this.L("points and production now", "punten en productie nu");
    if (p.k === "setup" && t === 1 && f.dots) { const o = ci !== 0 ? ci : 1; rb += `: ${A} ${f.dots[0]}, ${ci !== 0 ? this.L("your", "jouw") : this.L("the next", "de volgende")} ${this.letter(p, o)} ${f.dots[o]}`; why = false; }
    else if (p.k === "robber" && f.hexes) {
      const sum = (k) => (f.rdots ? f.rdots[k] : f.hexes[k].reduce((a, x) => a + x.dots, 0)), o = ci !== 0 ? ci : 1; // (the Basis robber rule: the leader's dots on the tile)
      if (t === 1) rb += `: ${A} ${sum(0)} ${dotsW}, ${this.letter(p, o)} ${sum(o)}`; // (w55 r4 critic 4: the Why says whom each hits, with points and cards)
    } else if (p.k !== "setup" && p.k !== "robber") {
      const sc = (k, tier) => moveScore(String(p.c[k].l || ""), tier);
      const alts = p.c.map((_, k) => k).filter((k) => k !== 0).sort((a, b) => (sc(b, t)[0] - sc(a, t)[0]) || ((sc(b, t)[1] || 0) - (sc(a, t)[1] || 0)));
      const o = alts[0], build = (k) => /^(City|Settlement|Road|Longest road|Dev card|Development card|Play )/.test(tailOf(p.c[k].l));
      if (p.k === "trade" && t === 1) { // (critic 3: the rule and its Why in one line; w55 r3: the missing resource in words, and the option it goes before)
        const w = this.whyText(p, ci);
        const vs = o != null && build(o) && /^(Trade |Bank trade)/.test(p.c[0].l) ? this.L(`; ${word(0)} comes before ${word(o)}`, `; ${word(0)} gaat voor ${word(o)}`) : "";
        const ws = w.replace(/, (and the settlement adds|and the city doubles|en het dorp brengt|en de stad verdubbelt) .*$/, ""); // (w55 r5 critic 4: the box short; the dots are in the table)
        rb += ws ? `: ${ws[0].toLowerCase()}${ws.slice(1)}${vs}` : vs ? `: ${vs.slice(2)}` : ""; why = !w;
      }
      else if (t === 1) {
        const d0 = labDots(p.c[0].l), dO = labDots(p.c[o].l);
        rb += f.tie === "play" ? this.L(`: play the card you have (${A}) before buying one`, `: speel eerst de kaart die je hebt (${A}), dan pas kopen`)
          : f.tie === "spot" ? this.L(`: ${word(0)} and ${word(o)} tie on dots; the spot it heads to decides`, `: ${word(0)} en ${word(o)} hebben evenveel stippen; de plek waar hij heen gaat beslist`)
          : sc(0, 1)[0] === sc(o, 1)[0] ? this.L(`: ${word(0)} (${d0} ${dotsW}) before ${word(o)} (${dO})`, `: ${word(0)} (${d0} ${dotsW}) gaat voor ${word(o)} (${dO})`)
          : this.L(`: ${word(0)} comes before ${word(o)}`, `: ${word(0)} gaat voor ${word(o)}`);
      } else { // w55 r3 critic 1: the tier's weighing in words, never its numbers; critic 6: the others in the simulation's order (its runner-up first)
        const two = p.c.map((_, k) => k).filter((k) => k !== 0).slice(0, 1); // (w55 r5 critic 4: the runner-up only, the box stays short; your own pick gets its own line)
        rb += this.L(`: ${A} (${this.gainWords(p, 0, t)}) beats ${two.map((k) => `${this.letter(p, k)} (${this.gainWords(p, k, t)})`).join(or)}`,
          `: ${A} (${this.gainWords(p, 0, t)}) weegt zwaarder dan ${two.map((k) => `${this.letter(p, k)} (${this.gainWords(p, k, t)})`).join(or)}`);
        if (f.tie === "play") rb += this.L("; with a tie: play the card you have first", "; bij gelijke stand: eerst de kaart die je hebt");
        if (f.tie === "spot") rb += this.L("; with a tie: the better spot it heads to", "; bij gelijke stand: de betere plek waar hij heen gaat");
      }
    }
    return { tier: t, lead: this.L(...lead), text: rb, why };
  }
  /** w55 r3 what an option is worth to the Gevorderd / Expert rule, in words: "+1 point and 11 dots, but costs a trade", "a road toward 8 dots, a point only later" */
  gainWords(p, k, t) {
    const l = String(p.c[k].l || ""), tail = tailOf(l), tr = tail !== l, d = labDots(tail), dots = `${d}\u00a0${this.L(d === 1 ? "dot" : "dots", d === 1 ? "stip" : "stippen")}`;
    let w;
    if (/^(City|Settlement) on/.test(tail)) w = this.L(`+1\u00a0point and ${dots}`, `+1\u00a0punt en ${dots}`);
    else if (/Longest road/i.test(tail)) w = t === 3 ? this.L("Longest road, +2\u00a0points", "de langste weg, +2\u00a0punten") : this.L("a road, no point yet", "een weg, nog geen punt");
    else if (/^Play /.test(tail)) { const h = this.optParts(p, k).head; w = this.L(`${h[0].toLowerCase()}${h.slice(1)}: its effect now`, `${h[0].toLowerCase()}${h.slice(1)}: het effect nu`); }
    else if (/^(Dev card|Development card)/.test(tail)) w = t === 3 ? this.L("a dev card, a step toward Largest army", "een ontwikkelkaart, een stap naar de grootste riddermacht") : this.L("a dev card, a shot at a point", "een ontwikkelkaart, kans op een punt");
    else if (/^Road toward/.test(tail)) w = this.L(`a road toward ${dots}, no point yet`, `een weg naar ${dots}, nog geen punt`);
    else if (/^Bank trade/.test(tail)) w = this.L("only a trade, builds nothing", "alleen een ruil, bouwt niets");
    else if (/^End turn/.test(tail)) w = this.L("nothing now", "nu niets");
    else w = this.optParts(p, k).head;
    return tr ? `${w}${this.L(", after a trade", ", na een ruil")}` : w;
  }
  /** w55 r3 critic 4-5: what tells the best apart from options ks when no rule decides: who each robber tile hits, or a fact about what each move reaches -> [en, nl] | "" */
  apart(p, f, ks) {
    const names = [this.L("you", "jij"), ...(this.bank.names || ["Blaauw", "Geelen", "Groen"])], vp = p.vp || [];
    if (p.k === "robber" && f.hexes) { void names; void vp; return [this.robberApart(p, f, ks, false), this.robberApart(p, f, ks, true)]; } // (w55 r5 critic 3: the deciding difference)
    const facts = [0, ...ks].map((j) => this.reachOf(p, j)); if (facts.some((x) => !x)) return "";
    // the first difference that favours the best: a resource you don't make yet, poor numbers (2, 3, 11, 12), a 6 or 8
    const mine = this.myRes(p), A = this.letter(p, 0), W = (r) => RES_W[r][this.nl() ? 1 : 0].toLowerCase();
    const fresh = [...facts[0].res].filter((r) => !mine.has(r) && facts.slice(1).every((F) => !F.res.has(r)));
    if (fresh.length) return [`${A} brings ${W(fresh[0])}, which you don't make yet`, `${A} brengt ${W(fresh[0])}, dat je nog niet maakt`];
    const poor = (F) => F.nums.filter((n) => n === 2 || n === 3 || n === 11 || n === 12), nums = (F) => F.nums.join(this.L(" and ", " en "));
    if (!poor(facts[0]).length && facts.slice(1).every((F) => poor(F).length)) {
      const an = (n) => (n === 8 || n === 11 ? `an ${n}` : `a ${n}`), say = (F, nl) => poor(F).map((n) => (nl ? `een ${n}` : an(n))).join(nl ? " en " : " and ");
      return [`${A} heads to ${nums(facts[0])}; ${ks.map((j, i) => `${this.letter(p, j)} leans on ${say(facts[i + 1], false)}`).join(", ")}`,
        `${A} gaat naar ${nums(facts[0])}; ${ks.map((j, i) => `${this.letter(p, j)} leunt op ${say(facts[i + 1], true)}`).join(", ")}`];
    }
    const hot = (F) => F.nums.filter((n) => n === 6 || n === 8);
    if (hot(facts[0]).length && facts.slice(1).every((F) => !hot(F).length)) return [`${A} touches ${hot(facts[0])[0] === 8 ? "an 8" : "a 6"}; ${ks.map((j) => this.letter(p, j)).join(" and ")} no 6 or 8`, `${A} ligt aan een ${hot(facts[0])[0]}; ${ks.map((j) => this.letter(p, j)).join(" en ")} aan geen 6 of 8`];
    return "";
  }
  /** w55 r4 a road toward a spot, from the board: the spot it heads to (the option's node, else the nearest one with the label's tiles), how many roads are
   *  left after this one, whether the spot is still free, a rival road next to it, the resources you don't make yet -> { d, free, rivals, fresh, res, nums, dots } | null */
  roadFacts(p, k) {
    const o = this.optParts(p, k); if (o.piece !== "road" || !o.tiles.length) return null;
    let g; try { g = this.board(p).g; } catch (_) { return null; }
    const G = g.geometry, f = p.c[k].f || {}, e = G.edges[f.edge]; if (!e) return null;
    const tiles = (n) => G.nodes[n].adjacentHexes.map((h) => G.hexes[h]).filter((h) => h && h.number && RES_W[h.resource]);
    const want = o.tiles.map(([r, n]) => `${r}${n}`).sort().join(), key = (n) => tiles(n).map((h) => `${h.resource}${h.number}`).sort().join();
    const dist = new Map(e.nodes.map((n) => [n, 0])); let front = [...e.nodes];
    for (let d = 1; d <= 5 && front.length; d++) { const nx = []; front.forEach((a) => G.nodes[a].neighbors.forEach((b) => { if (!dist.has(b)) { dist.set(b, d); nx.push(b); } })); front = nx; }
    const n = f.node != null && G.nodes[f.node] ? f.node : [...dist.keys()].filter((x) => key(x) === want).sort((a, b) => dist.get(a) - dist.get(b))[0];
    if (n == null) return null;
    const N = G.nodes[n], near = [n, ...N.neighbors], mine = this.myRes(p);
    const rivals = [...new Set(near.flatMap((x) => G.nodes[x].edgeIds).map((id) => G.edges[id]?.owner).filter((q) => q != null && q > 0))];
    const free = !N.structure && N.neighbors.every((x) => !G.nodes[x].structure), hs = tiles(n);
    return { d: dist.get(n) ?? 0, free, rivals, fresh: [...new Set(hs.map((h) => h.resource))].filter((r) => !mine.has(r)), res: [...new Set(hs.map((h) => h.resource))], nums: hs.map((h) => h.number), dots: hs.reduce((a, h) => a + 6 - Math.abs(7 - h.number), 0) };
  }
  /** w55 r4 critic 3: what sets a road apart, in words: the spot it reaches, how far, free or not, a new resource, a rival next to it. short: the bracket for
   *  "the weakest option (…)"; otherwise one or two sentences ("" without board facts) */
  roadWords(p, k, short = false) {
    const F = this.roadFacts(p, k); if (!F) return "";
    const names = this.bank.names || ["Blaauw", "Geelen", "Groen"], and = this.L(" and ", " en "), W = (r) => RES_W[r][this.nl() ? 1 : 0].toLowerCase();
    const list = F.nums.length > 1 ? `${F.nums.slice(0, -1).join(", ")}${and}${F.nums[F.nums.length - 1]}` : String(F.nums[0]);
    const reach = !F.free ? this.L("no settlement is allowed there (too close to another)", "daar mag geen dorp (te dicht bij een ander)")
      : F.d === 0 ? this.L("ready for a settlement next", "daarna kun je er meteen een dorp bouwen")
      : this.L(`still ${F.d}\u00a0${F.d === 1 ? "road" : "roads"} away`, `nog ${F.d}\u00a0${F.d === 1 ? "weg" : "wegen"} verder`);
    if (short) return [!F.free || F.d > 0 ? reach : "", F.rivals.length ? this.L(`${names[F.rivals[0] - 1]} next to it`, `${names[F.rivals[0] - 1]} ernaast`) : "", F.res.length === 1 ? this.L(`only ${W(F.res[0])}`, `alleen ${W(F.res[0])}`) : ""].filter(Boolean).join(", "); // (only its weak sides)
    const head = this.L(`The road heads to the spot on ${list} (${F.dots}\u00a0dots)`, `De weg gaat naar de plek op ${list} (${F.dots}\u00a0stippen)`);
    const more = [F.fresh.length ? this.L(`it brings ${F.fresh.map(W).join(and)}, which you don't make yet`, `hij brengt ${F.fresh.map(W).join(and)}, dat je nog niet maakt`) : "",
      F.rivals.length ? this.L(`${names[F.rivals[0] - 1]} is right next to it`, `${names[F.rivals[0] - 1]} zit er vlak naast`) : this.L("no one else is next to it", "geen andere speler zit ernaast")].filter(Boolean).join("; ");
    return `${head}${F.free ? ", " : this.L(", but ", ", maar ")}${reach}. ${more[0].toUpperCase()}${more.slice(1)}`;
  }
  /** w55 r5 critic 3: two or more of the others share the most points (then there is no "leader") */
  leaderTie(p) { const o = (p.vp || []).slice(1), top = Math.max(...o); return o.filter((v) => v === top).length > 1; }
  /** the others a robber tile hits (player numbers 1-3) */
  hitOf(f, j) { return [...new Set((f.hexes[j] || []).map((x) => x.q).filter((q) => q > 0))]; }
  /** w55 r4-r5 critic 3-4: players with only the facts that differ: points when the others' points differ, cards when the named players' cards differ
   *  (or one has none): "Groen (3 pts, 0 cards)"; a player already described in this sentence (seen) gets only the name */
  victims(p, qs, nl = this.nl(), seen = null, all = qs) {
    const names = this.bank.names || ["Blaauw", "Geelen", "Groen"], vp = p.vp || [], cards = p.cards || [], and = nl ? " en " : " and ";
    if (!qs.length) return nl ? "niemand" : "no one";
    const pv = all.map((q) => vp[q] ?? 0), pts = pv.some((v) => v !== pv[0]), cs = all.map((q) => cards[q] ?? 0), crd = cs.some((c) => c !== cs[0]) || cs.includes(0);
    const n = qs.map((q) => { const v = vp[q] ?? 0, c = cards[q] ?? 0; if (seen?.has(q) || (!pts && !crd)) return names[q - 1]; seen?.add(q);
      const bits = [pts ? `${v}\u00a0${nl ? "pnt" : v === 1 ? "pt" : "pts"}` : "", crd ? `${c}\u00a0${nl ? (c === 1 ? "kaart" : "kaarten") : c === 1 ? "card" : "cards"}` : ""].filter(Boolean);
      return `${names[q - 1]} (${bits.join(", ")})`; });
    return n.length > 1 ? `${n.slice(0, -1).join(", ")}${and}${n[n.length - 1]}` : n[0];
  }
  /** w55 r5 critic 3: what tells the best robber tile apart from tiles ks, with only the facts that differ: "C and D both hit Blaauw, A doesn't",
   *  "D also hits Groen, but Groen has 0 cards", "A hits Groen (7 pts), C Geelen (4 pts)" */
  robberApart(p, f, ks, nl) {
    const L = (j) => this.letter(p, j), A = L(0), V0 = this.hitOf(f, 0), and = nl ? " en " : " and ", cards = p.cards || [], names = this.bank.names || ["Blaauw", "Geelen", "Groen"];
    const seen = new Set(); let rel = []; const who = (qs) => this.victims(p, qs, nl, seen, rel); // (rel: the players this clause compares; only their differing facts)
    const common = ks.length > 1 ? ks.map((k) => this.hitOf(f, k)).reduce((a, b) => a.filter((q) => b.includes(q))).filter((q) => !V0.includes(q)) : [];
    rel = common; if (common.length) { const Ks = `${ks.slice(0, -1).map(L).join(", ")}${and}${L(ks[ks.length - 1])}`; return nl ? `${Ks} raken ${ks.length === 2 ? "allebei" : "allemaal"} ${who(common)}, ${A} niet` : `${Ks} ${ks.length === 2 ? "both" : "all"} hit ${who(common)}, ${A} doesn't`; }
    const dots = (j) => f.hexes[j].reduce((a, x) => a + (x.q > 0 ? x.dots : 0), 0);
    return ks.map((k) => { const Vk = this.hitOf(f, k), onlyA = V0.filter((q) => !Vk.includes(q)), onlyK = Vk.filter((q) => !V0.includes(q)), K = L(k), a = dots(0), b = dots(k); rel = [...onlyA, ...onlyK];
      const more = a > b ? (nl ? `, maar ${A} blokkeert meer stippen (${a} tegen ${b})` : `, but ${A} blocks more dots (${a} vs ${b})`) : "";
      if (!onlyA.length && onlyK.length) { const zero = onlyK.every((q) => !(cards[q] > 0)), nm = onlyK.map((q) => names[q - 1]).join(and);
        if (zero) return nl ? `${K} raakt ook ${nm}, maar ${onlyK.length > 1 ? "die hebben" : "die heeft"} geen kaarten` : `${K} also hits ${nm}, but ${onlyK.length > 1 ? "they have" : "that player has"} no cards`;
        return nl ? `${K} raakt ook ${who(onlyK)}${more}` : `${K} also hits ${who(onlyK)}${more}`; }
      if (onlyA.length && !onlyK.length) return nl ? `${A} raakt ook ${who(onlyA)}, ${K} niet` : `${A} also hits ${who(onlyA)}, ${K} doesn't`;
      if (onlyA.length) return nl ? `${A} raakt ${who(onlyA)}, ${K} ${who(onlyK)}` : `${A} hits ${who(onlyA)}, ${K} ${who(onlyK)}`;
      const nm = V0.map((q) => names[q - 1]).join(and) || (nl ? "niemand" : "no one");
      return nl ? `${A} en ${K} raken allebei ${nm}${more}` : `${A} and ${K} both hit ${nm}${more}`; }).join("; ");
  }
  /** w55 r4-r5 critic 1: one concrete fact about the player's own pick, and its weak side against the best -> { t, down } (down: t already says the weak side) | null */
  pickFact(p, k) {
    const l = String(p.c[k].l || ""), tail = tailOf(l), tr = tail !== l, o = this.optParts(p, k), n = p.cards?.[0] ?? 0;
    const nums = o.tiles.map(([, x]) => x), list = nums.length > 1 ? `${nums.slice(0, -1).join(", ")} ${this.L("and", "en")} ${nums[nums.length - 1]}` : String(nums[0] ?? "");
    const safe = (c) => (!tr && n > 7 && c > 0 && n - c <= 7 ? this.L(`, and your hand goes from ${n} to ${n - c}\u00a0cards (safe when a 7 is rolled)`, `, en je hand gaat van ${n} naar ${n - c}\u00a0kaarten (veilig bij een 7)`) : "");
    const after = tr ? this.L(", after a trade", ", na een ruil") : "", T = (t, down = false) => ({ t, down });
    if (p.k === "setup") { const w = this.spotWhy(p, k); return w ? T(w, true) : null; } // (it compares the best with your spot: the weak side is in it)
    if (p.k === "robber") { const f = P.findOf(p, this.bank); return f.hexes ? this.robberPick(p, f, k) : null; }
    if (/^Play Monopoly/.test(tail)) { const t = (p.cards || []).slice(1).reduce((a, x) => a + (x || 0), 0), avg = Math.round(t / 5);
      return T(this.L(`Monopoly takes one resource from the others, but they hold only ${t}\u00a0cards together, ${avg ? `about ${avg}` : "less than 1"} per resource`, `Monopolie pakt één grondstof van de anderen, maar zij hebben samen maar ${t}\u00a0kaarten, ${avg ? `zo'n ${avg}` : "minder dan 1"} per grondstof`), true); }
    if (/^Play Knight/.test(tail)) return T(this.L("The Knight moves the robber, steals 1\u00a0card and counts toward the Largest army", "De ridder verzet de rover, steelt 1\u00a0kaart en telt mee voor de grootste riddermacht"));
    if (/^Play Road Building/.test(tail)) return T(this.L("Road Building gives two free roads", "Wegenbouw geeft twee gratis wegen"));
    if (/^Play Year of Plenty/.test(tail)) return T(this.L("Year of Plenty gives two resources of your choice", "Uitvinding geeft twee grondstoffen naar keuze"));
    if (/^End turn/.test(tail)) return T(n > 7 ? this.L(`You build nothing, so no point this turn; a 7 costs you ${Math.floor(n / 2)} of your ${n}\u00a0cards`, `Je bouwt niets, dus geen punt deze beurt; bij een 7 lever je ${Math.floor(n / 2)} van je ${n}\u00a0kaarten in`)
      : this.L("You build nothing, so no point this turn", "Je bouwt niets, dus geen punt deze beurt"), true);
    if (/^City on/.test(tail) && nums.length) return T(this.L(`A city gives +1\u00a0point and double income on ${list}${after}${safe(5)}`, `Een stad geeft +1\u00a0punt en dubbele opbrengst op ${list}${after}${safe(5)}`));
    if (/^Settlement on/.test(tail) && nums.length) return T(this.L(`A settlement gives +1\u00a0point and new income on ${list}${after}${safe(cardCost(l))}`, `Een dorp geeft +1\u00a0punt en nieuwe opbrengst op ${list}${after}${safe(cardCost(l))}`));
    if (/^Road toward/.test(tail)) { const F = this.roadFacts(p, k); if (F) { // one sentence: where it goes, and its weak side
      const names = this.bank.names || ["Blaauw", "Geelen", "Groen"], and = this.L(" and ", " en "), fl = F.nums.length > 1 ? `${F.nums.slice(0, -1).join(", ")}${and}${F.nums[F.nums.length - 1]}` : String(F.nums[0]);
      const down = !F.free ? this.L("no settlement is allowed there (too close to another)", "daar mag geen dorp (te dicht bij een ander)") : F.d > 0 ? this.L(`it is still ${F.d}\u00a0${F.d === 1 ? "road" : "roads"} away`, `die ligt nog ${F.d}\u00a0${F.d === 1 ? "weg" : "wegen"} verder`)
        : F.rivals.length ? this.L(`${names[F.rivals[0] - 1]} is right next to it`, `${names[F.rivals[0] - 1]} zit er vlak naast`) : this.L("no point this turn", "geen punt deze beurt");
      return T(this.L(`The road heads to the spot on ${fl} (${F.dots}\u00a0dots)${after}, but ${down}`, `De weg gaat naar de plek op ${fl} (${F.dots}\u00a0stippen)${after}, maar ${down}`), true); } }
    if (/Longest road/i.test(tail)) return T(this.L(`A road toward the Longest road${after}, but no point yet`, `Een weg richting de langste route${after}, maar nog geen punt`), true);
    if (/^Road/.test(tail)) return T(this.L(`A road${after}, but no point yet`, `Een weg${after}, maar nog geen punt`), true);
    if (/^(Dev card|Development card)/.test(tail)) return T(this.L(`A dev card, a shot at a point${after}${safe(3)}`, `Een ontwikkelkaart, kans op een punt${after}${safe(3)}`));
    if (/^Bank trade/.test(tail)) return T(this.L("Only a trade; you build nothing this turn", "Alleen een ruil; je bouwt niets deze beurt"), true);
    return null;
  }
  /** w55 r5 critic 1: the pick's weak side against the best A, in words ("it costs a trade that A doesn't need", "no point this turn, A scores one"), or the gap */
  pickDown(p, k) {
    const A = this.letter(p, 0), l0 = String(p.c[0].l || ""), lk = String(p.c[k].l || ""), t0 = tailOf(l0), tk = tailOf(lk), n = p.cards?.[0] ?? 0, wool = p.r?.[2] ?? 0;
    const pts = (t) => /^(City|Settlement) on/.test(t), left = (l) => n - cardCost(l), g = this.fmt(p).raw(Math.max(0, p.c[0].w - p.c[k].w));
    if (tk !== lk && t0 === l0) return this.L(`it costs a trade that ${A} doesn't need`, `het kost een ruil die ${A} niet nodig heeft`);
    if (pts(t0) && !pts(tk)) return this.L(`no point this turn, ${A} scores one`, `geen punt deze beurt, ${A} wel`);
    if (n > 7 && left(lk) > 7 && left(l0) <= 7) return this.L(`you go into a 7 with ${left(lk)}\u00a0cards, with ${A} only ${left(l0)}`, `je gaat met ${left(lk)}\u00a0kaarten een 7 in, met ${A} maar ${left(l0)}`);
    if (n > 7 && left(lk) > 7 && tk === lk) return this.L(`your hand stays above 7 (${left(lk)}\u00a0cards)`, `je hand blijft boven de 7 (${left(lk)}\u00a0kaarten)`);
    if (/^City on/.test(tk) && /^(Dev card|Development card)$/.test(t0) && wool >= 4) return this.L(`your ${wool} wool stay unused`, `je ${wool} wol blijven liggen`);
    if (!pts(tk)) return this.L("no point this turn", "geen punt deze beurt");
    return this.L(`${A} gives ${g} percentage points more win chance`, `${A} geeft ${g} procentpunt meer winkans`);
  }
  /** w55 r5 critic 3: a robber pick, whom it hits with only the facts that differ, and its weak side against the best tile */
  robberPick(p, f, k) {
    const nl = this.nl(), A = this.letter(p, 0), V0 = this.hitOf(f, 0), Vk = this.hitOf(f, k), names = this.bank.names || ["Blaauw", "Geelen", "Groen"], cards = p.cards || [], vp = p.vp || [];
    const all = [...new Set([...V0, ...Vk])], nm = (q) => names[q - 1];
    const zero = Vk.find((q) => !(cards[q] > 0)), who = zero != null ? Vk.map(nm).join(nl ? " en " : " and ") : this.victims(p, Vk, nl, null, all), top = Math.max(...vp.slice(1)), lead = vp.slice(1).filter((v) => v === top).length === 1 ? vp.indexOf(top, 1) : -1, missed = V0.filter((q) => !Vk.includes(q));
    const g = this.fmt(p).raw(Math.max(0, p.c[0].w - p.c[k].w));
    const down = zero != null ? this.L(`${nm(zero)} has no cards to steal`, `${nm(zero)} heeft geen kaarten om te stelen`)
      : lead > 0 && V0.includes(lead) && !Vk.includes(lead) ? this.L(`it leaves the leader, ${nm(lead)}, alone`, `de leider, ${nm(lead)}, blijft vrij`)
      : missed.length ? this.L(`${missed.map(nm).join(" and ")} stays free, whom ${A} hits`, `${missed.map(nm).join(" en ")} blijft vrij, die ${A} wel raakt`)
      : this.L(`${A} gives ${g} percentage points more win chance`, `${A} geeft ${g} procentpunt meer winkans`);
    return { t: this.L(`It hits ${who}, but ${down}`, `Hij raakt ${who}, maar ${down}`), down: true };
  }
  /** w55 r4-r5 critic 1, 5: the line about the player's pick: when it is 8% or more behind and the box and the Why don't describe it, or when they don't name it at all */
  pickLine(p, ci, e) {
    if (!ci) return "";
    const Lp = this.letter(p, ci), re = new RegExp(`(^|[^A-Za-z])${Lp}([^A-Za-z]|$)`), gap = /\b(win chance than|winkans dan) (your |jouw )?[A-E]\b|\bA (?=(trade|city|settlement|road|dev|point|Knight)\b)/g; // (and the English article "A trade …")
    const body = (e.tier === 0 ? e.text.slice(e.text.indexOf(";") + 1) : e.text).replace(gap, ""); // (tier 0: the part before ";" only says what the rule of thumb picks; the gap says nothing about it)
    const named = re.test(e.text.replace(gap, "")) || re.test((e.whyText || "").replace(gap, "")), said = re.test(body) || re.test((e.whyText || "").replace(gap, ""));
    if (named && (said || p.c[0].w - p.c[ci].w < 8)) return "";
    const f = this.pickFact(p, ci); if (!f) return "";
    const A = this.letter(p, 0), n = p.cards?.[0] ?? 0, left = (k) => n - cardCost(String(p.c[k].l || ""));
    const dn = f.down ? "" : this.pickDown(p, ci), base = /^(it costs a trade|het kost een ruil)/.test(dn) ? f.t.replace(this.L(", after a trade", ", na een ruil"), "") : f.t;
    let t = f.down ? f.t : `${base}${this.L(", but ", ", maar ")}${dn}`;
    // (w55 r5 critic 1, p81: when your pick has the safer hand, say so honestly, and that the best still wins more)
    if (n > 7 && left(ci) <= 7 && left(0) > 7 && p.k !== "robber" && p.k !== "setup" && tailOf(String(p.c[ci].l || "")) === String(p.c[ci].l || "") && !/(percentage points|procentpunt)/.test(t)) t += this.L(`; ${A} still gives ${this.fmt(p).raw(p.c[0].w - p.c[ci].w)} percentage points more win chance`, `; toch geeft ${A} ${this.fmt(p).raw(p.c[0].w - p.c[ci].w)} procentpunt meer winkans`);
    return t;
  }
  /** the tiles a move builds on or heads to (from its words): { res: Set, nums } | null */
  reachOf(p, k) { const o = this.optParts(p, k); if (!o.tiles.length || !/^(settle|city|road)$/.test(o.piece || "")) return null; return { res: new Set(o.tiles.map(([r]) => r)), nums: o.tiles.map(([, n]) => n) }; }
  /** the resources your buildings already make */
  myRes(p) {
    const out = new Set(); let g; try { g = this.board(p).g; } catch (_) { return out; }
    const G = g.geometry; (p.pc || []).forEach(([q, kind, id]) => { if (q !== 0 || (kind !== "s" && kind !== "c")) return; (G.nodes[id]?.adjacentHexes || []).forEach((h) => { const H = G.hexes[h]; if (H?.number && RES_W[H.resource]) out.add(H.resource); }); });
    return out;
  }
  /** critic 1 the deciding factor when the rule of thumb picks k instead of the best: a concrete fact the simulation weighs, or "" */
  factorOf(p, f, ci, k) {
    const names = [this.L("you", "jij"), ...(this.bank.names || ["Blaauw", "Geelen", "Groen"])], A = this.letter(p, 0), vp = p.vp || [];
    // (w55 r5 critic 2: every fact ends with its conclusion, "…, so A")
    if (p.k === "setup") { const w = this.spotWhy(p, ci, k); return w ? [`${w}, so ${A}`, `${w}, dus ${A}`] : ""; }
    if (p.k === "robber" && f.hexes) {
      const on = (j) => f.hexes[j].map((x) => x.q), opp = vp.map((v, q) => [v, q]).filter(([, q]) => q > 0), top = Math.max(...opp.map(([v]) => v));
      const near = on(0).find((q) => vp[q] >= 8 && !on(k).includes(q)); if (near != null) return [`${names[near]} on ${A} is close to winning (${vp[near]}\u00a0points), so ${A}`, `${names[near]} op ${A} wint bijna (${vp[near]}\u00a0punten), dus ${A}`];
      const lead = opp.filter(([v]) => v === top); if (lead.length === 1 && on(0).includes(lead[0][1]) && !on(k).includes(lead[0][1])) return [`only ${A} hits the leader, ${names[lead[0][1]]} (${top}\u00a0points), so ${A}`, `alleen ${A} raakt de leider, ${names[lead[0][1]]} (${top}\u00a0punten), dus ${A}`];
      return "";
    }
    if (/^(Dev card|Development card)$/.test(tailOf(p.c[0].l))) { const d = this.devFact(p, true); return d ? [`${d.fact[0]}, so ${A}${d.so ? `: ${d.so[0]}` : ""}`, `${d.fact[1]}, dus ${A}${d.so ? `: ${d.so[1]}` : ""}`] : ""; }
    return "";
  }
  /** a dev card's concrete reason in this position (critic 2): Largest army in reach, a point card near the end, a hand that gets safe for a 7, or what a build still misses */
  devFact(p, short = false) {
    const names = [this.L("you", "jij"), ...(this.bank.names || ["Blaauw", "Geelen", "Groen"])], kp = p.kp || [], me = kp[0] || 0, la = p.la, vp = p.vp?.[0] ?? 0, n = p.cards?.[0] ?? 0, r = p.r || [0, 0, 0, 0, 0];
    const army = (need, who) => { const k = [need === 1 ? "one Knight" : "two Knights", need === 1 ? "één ridder" : "twee ridders"];
      return { why: this.L(`${k[0]} more for the Largest army (${who[0]})`, `nog ${k[1]} tot de grootste riddermacht (${who[1]})`), fact: [`you are ${k[0]} from the Largest army (${who[0]})`, `je bent ${k[1]} van de grootste riddermacht af (${who[1]})`] }; };
    if (la != null && la !== 0 && kp[la] != null && Math.max(3, kp[la] + 1) - me <= 2) return army(Math.max(3, kp[la] + 1) - me, [`${names[la]} has ${kp[la]}, you ${me}`, `${names[la]} heeft ${kp[la]}, jij ${me}`]);
    if (la == null && me >= 1) return army(3 - me, [`you have ${me}`, `jij hebt ${me}`]);
    if (la === 0) { const q = kp.findIndex((x, j) => j > 0 && x > 0 && x >= me - 1); if (q > 0) { const eq = kp[q] === me; // w55 r4 critic 2: your Largest army under threat
      return { why: this.L(`you hold the Largest army with ${me} Knights; ${names[q]} has ${eq ? `${kp[q]} too` : kp[q]}, and a new Knight keeps it yours`, `je hebt de grootste riddermacht met ${me} ridders; ${names[q]} heeft er ${eq ? `ook ${kp[q]}` : kp[q]}, en een nieuwe ridder houdt hem bij jou`),
        fact: eq ? [`you and ${names[q]} have ${me} Knights each`, `jij en ${names[q]} hebben elk ${me} ridders`] : [`${names[q]} has ${kp[q]} Knights, you ${me}`, `${names[q]} heeft ${kp[q]} ridders, jij ${me}`],
        so: ["one more Knight keeps the army yours", "een ridder erbij houdt de riddermacht bij jou"] }; } }
    if (vp >= 8) return { why: this.L(`you are on ${vp} points; a point card can be the win`, `je staat op ${vp} punten; een puntkaart kan de winst zijn`), fact: [`you are on ${vp} points, where a point card can win`, `je staat op ${vp} punten, waar een puntkaart de winst kan zijn`] };
    if (r[2] >= 4 && p.c.some((o) => /^City on/.test(tailOf(o.l)))) // w55 r4 critic 2: a pile of wool that a city can't use
      return { why: this.L(`you hold ${r[2]} wool; a dev card uses it, a city doesn't`, `je hebt ${r[2]} wol; een ontwikkelkaart gebruikt die, een stad niet`), fact: [`you hold ${r[2]} wool, which a dev card uses and a city doesn't`, `je hebt ${r[2]} wol, die een ontwikkelkaart gebruikt en een stad niet`] };
    if (short) return null;
    // (w55 r3 critic 2: a safe hand only when it is what sets the card apart: it gets to 7 or fewer and every other option leaves more than 7)
    if (n >= 8 && n - 3 <= 7 && p.c.slice(1).every((o) => n - cardCost(o.l) > 7)) return { why: this.L(`your hand goes from ${n} to ${n - 3}\u00a0cards, safe when a 7 is rolled; the other options leave more than 7`, `je hand gaat van ${n} naar ${n - 3}\u00a0kaarten, veilig bij een 7; de andere opties laten er meer dan 7`) };
    const miss = (need) => need.map(([j, c]) => [j, c - r[j]]).filter(([, m]) => m > 0), W = (j) => RES_W[R5[j]][this.nl() ? 1 : 0].toLowerCase(), say = (m) => m.map(([j, c]) => `${c}\u00a0${W(j)}`).join(this.L(" and ", " en "));
    const city = miss([[3, 2], [4, 3]]), set = miss([[0, 1], [1, 1], [2, 1], [3, 1]]);
    const parts = []; if (city.length) parts.push(this.L(`a city misses ${say(city)}`, `een stad mist ${say(city)}`)); if (set.length) parts.push(this.L(`a settlement ${say(set)}`, `een dorp ${say(set)}`));
    // (w55 r3: only when it is true and it sets the card apart: neither a city nor a settlement fits, and the table has no plain build)
    if (!city.length || !set.length || p.c.some((o) => /^(City on|Settlement on|Road|Longest road)/.test(String(o.l || "")))) return null;
    const tr = p.c.some((o) => /^(Trade |Bank trade)/.test(String(o.l || ""))) ? this.L(" without a trade", " zonder ruil") : ""; // (w55 r3: never against a trade-then-build option in the table)
    return parts.length ? { why: this.L(`no build fits your hand${tr}: ${parts.join(", ")}`, `geen bouw past in je hand${tr}: ${parts.join(", ")}`) } : null;
  }
  /** the Why's own sentence (stored, or from the best option's words), "" when there is none */
  whyText(p, ci) {
    const nl = this.nl(), stored = (p.why && !/\bfewer\b/.test(p.why.h || "") && (whyLine(p.why.h, nl ? "nl" : "en") || "")) || "";
    if (p.k === "setup") return this.spotWhy(p, ci) || stored;
    const l0 = String(p.c[0].l || ""), tail = l0.includes(", then ") ? l0.slice(l0.indexOf(", then ") + 7) : l0;
    if (/^(Dev card|Development card)$/.test(tail)) { const d = this.devFact(p); return d ? `${d.why[0].toUpperCase()}${d.why.slice(1)}` : ""; } // (critic 2: this position's reason, never the boilerplate; w55 r4 critic 5: no "Dev card: …: …" chain)
    if (p.k === "robber") { const f = P.findOf(p, this.bank), x = f.hexes ? this.apart(p, f, [ci !== 0 ? ci : 1]) : ""; return x ? x[nl ? 1 : 0] : ""; } // (w55 r4 critic 4: whom each tile hits)
    return (stored || this.gainLine(p)).replace(/ · /g, ", ") // (w55 r3 critic 7: "a trade brings the missing brick", not "trade completes it (brick)")
      .replace(/^(ruil maakt het af|trade completes it) \(([^)]+)\)/i, (m, x, r) => { const rs = r.toLowerCase().split(", "), j = rs.length > 1 ? `${rs.slice(0, -1).join(", ")} ${this.L("and", "en")} ${rs[rs.length - 1]}` : rs[0]; return this.L(`A trade brings the missing ${j}`, `Een ruil levert ${rs.length === 1 && /^(hout|graan|erts)$/.test(j) ? "het" : "de"} ontbrekende ${j}`); }) // (het hout, het graan, het erts; de baksteen, de wol)
      // w55 r5 critic 4: not the terse "+8 dots (lumber, brick)": what the build then makes, in words
      .replace(/, (\+|verdubbelt |doubles )(\d+) (dots?|stippen|stip) \(([^)]+)\)/, (m, how, d, u, r) => { const rs = r.toLowerCase().split(", "), j = rs.length > 1 ? `${rs.slice(0, -1).join(", ")} ${this.L("and", "en")} ${rs[rs.length - 1]}` : rs[0], st = d === "1" ? this.L("dot", "stip") : this.L("dots", "stippen");
        return how === "+" ? this.L(`, and the settlement adds ${d}\u00a0${st} of ${j}`, `, en het dorp brengt ${d}\u00a0${st} op ${j}`) : this.L(`, and the city doubles ${d}\u00a0${st} of ${j}`, `, en de stad verdubbelt ${d}\u00a0${st} op ${j}`); })
      .replace(/^(Ruil maakt een ontwikkelkaart af|Trade completes a development card) \((?:mist|missing): ([^)]+)\)/i, (m, x, r) => { const j = r.toLowerCase(); return this.L(`A trade brings the missing ${j} for a dev card`, `Een ruil levert ${/^(hout|graan|erts)$/.test(j) ? "het" : "de"} ontbrekende ${j} voor een ontwikkelkaart`); });
  }
  /** w55 r3 the reveal's words: the rule box and the Why ("" = no Why: only a concrete reason is shown, never the win chances again) */
  revealText(p, ci) {
    const e = this.explain(p, ci), cap = (m, c) => `. ${c.toUpperCase()}`; // w55 r4 critic 5: no colon chains; the rule's own colon (after its lead) is the only one
    const text = nbsp(e.text).replace(/: (\S)/g, cap);
    let why = e.why ? nbsp(this.whyText(p, ci)) : ""; if ((why.match(/: /g) || []).length > 1 || (/: /.test(why) && /; /.test(why))) why = why.replace(/: (\S)/, cap);
    const r = { ...e, text, whyText: why }; r.pick = nbsp(this.pickLine(p, ci, r)); return r;
  }
  ruleHtml(p, ci = 0, scale = "", e = this.explain(p, ci)) {
    const d = e.tier || 3;
    return `<div class="pz-rule t${e.tier} d${d}" data-pz-rule="${e.tier}">${diffIcon(d, 16)}<p>${e.lead ? `<b>${esc(e.lead)}:</b> ` : ""}${esc(e.text)}.${scale ? `<small class="pz-scale">${esc(scale)}</small>` : ""}</p></div>`;
  }
  diffChip(d) { const n = DIFF[d] ? d : 2; return `<span class="sh-chip pz-diff d${n}" role="img" aria-label="${esc(this.L(`Difficulty: ${DIFF[n][0]}`, `Moeilijkheid: ${DIFF[n][1]}`))}">${diffIcon(n, 18)}<span aria-hidden="true">${this.L(...DIFF[n])}</span></span>`; }
  filterHtml() {
    const f = this.pfilter || "all", dv = this.pdiff || 0;
    const W = [["all", "All types", "Alle soorten"], ["setup", "Start", "Start"], ["build", "Build", "Bouwen"], ["trade", "Trade", "Ruilen"], ["dev", "Cards", "Kaarten"], ["robber", "Robber", "Rover"]];
    const lv = [0, 1, 2, 3].map((k) => `<option value="${k}"${dv === k ? " selected" : ""}>${esc(k ? this.L(...DIFF[k]) : this.L("Any level", "Elk niveau"))}</option>`).join("");
    const ty = W.map(([k, en, nl]) => `<option value="${k}"${f === k ? " selected" : ""}>${esc(this.L(en, nl))}</option>`).join("");
    // w53 two compact selects on one row (a choice applies at once and the list closes): the board stays above the fold
    return `<div class="pz-fbar"><label class="pz-fsel"><span class="pz-vh">${this.L("Level", "Niveau")}</span><i class="pz-fic" aria-hidden="true">${dv ? diffIcon(dv, 16) : ANYLV}</i><select data-pz-fs="d" aria-label="${this.L("Level", "Niveau")}">${lv}</select></label><label class="pz-fsel"><span class="pz-vh">${this.L("Type", "Soort")}</span><i class="pz-fic" aria-hidden="true">${oicon("sliders")}</i><select data-pz-fs="f" aria-label="${this.L("Puzzle type", "Soort puzzel")}">${ty}</select></label></div>`;
  }
  /** v2.0.21 the line under the Start trainer link: what it is, or how it went so far (this device) */
  trainerLine() {
    const t = P.trainerStats(), n = t.p1.n + t.p2.n;
    if (!n) return this.L("Set-up puzzles back to back: first and second start spot", "Opbouwpuzzels achter elkaar: eerste en tweede startplek");
    const pct = Math.round((100 * (t.p1.best + t.p2.best)) / n);
    return this.L(`${n} played · ${pct}% best`, `${n} gespeeld · ${pct}% beste`);
  }
  /** v2.0.21 the trainer's stats per spot: "First spot 12 · 58% best · 75% good or best" */
  trainerStatsHtml() {
    const t = P.trainerStats(), last = t.last || [];
    const row = (k, en, nl) => { const x = t[k]; if (!x.n) return ""; const pb = Math.round((100 * x.best) / x.n); return `<div class="pz-trow"><b>${this.L(en, nl)}</b><span>${this.L(`${x.n}× · ${pb}% best`, `${x.n}× · ${pb}% beste`)}</span></div>`; }; // w53 short, and only a spot you have tried
    const tail = last.length >= 5 ? `<div class="pz-trow"><b>${this.L(`Last ${last.length}`, `Laatste ${last.length}`)}</b><span>${this.L(`${last.filter(Boolean).length} best or good`, `${last.filter(Boolean).length} beste of goed`)}</span></div>` : "";
    return `<div class="pz-tstats" data-pz-tstats>${row("p1", "First spot", "Eerste plek")}${row("p2", "Second spot", "Tweede plek")}${tail}</div>`;
  }
  sessionLine() { const z = this.session || { n: 0, best: 0 }; if (!z.n) return this.L("First and second start spot", "Eerste en tweede startplek"); return this.L(`${z.best} of ${z.n} best this session`, `${z.best} van ${z.n} beste deze sessie`); }

  // ── the screen ──
  async open({ practice = false, index = null, day = null, trainer = false, replay = false, inPlace = false } = {}) {
    const d = day ?? this.today();
    if (inPlace && this.screen?.practice && !this.screen.trainer && this.bank) return this.swapPractice(); // w53 a filter change: a new puzzle in the same screen
    this.close(true);
    if (trainer) return this.openTrainer(index);
    const el = document.createElement("div");
    el.className = "home sh-home dl-screen pz-screen"; el.dataset.dlScreen = "puzzle"; el.setAttribute("role", "region"); el.setAttribute("data-i18n-skip", "");
    el.innerHTML = `<div class="hm-col sh-col dl-col">${this.headHtml(practice, d)}<p class="pz-load">${this.L("Loading the puzzle…", "De puzzel laden…")}</p></div>`;
    el.addEventListener("click", (e) => this.onClick(e));
    el.addEventListener("pointerdown", (e) => { this.downAt = e.timeStamp; }, { capture: true, passive: true }); // (see aimed())
    el.addEventListener("change", (e) => { const sl = e.target.closest?.("[data-pz-fs]"); if (!sl) return; this.game.sfx?.click?.(); if (sl.dataset.pzFs === "d") this.pdiff = +sl.value || 0; else this.pfilter = sl.value; if (this.keepFits(sl)) return; this.pchanged = true; this.open({ practice: true, inPlace: true }); });
    el.addEventListener("keydown", (e) => { const m = e.target.closest?.(".pz-board .mk[data-pmk]"); if (m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); this.onClick({ target: m }); } });
    document.body.appendChild(el);
    this.screen = { el, practice, replay: practice && replay, day: d, index: null };
    try { this.bank = await P.loadBank(); } catch (_) { el.querySelector(".pz-load").textContent = this.L("The puzzle could not be loaded. Check your connection.", "De puzzel kon niet laden. Controleer je verbinding."); return el; }
    if (this.screen?.el !== el) return el;
    const n = this.bank.list.length, ans = practice ? null : P.answerOf(d);
    let i = index;
    if (i == null) {
      if (practice) {
        const t = P.dayIndex(this.today(), this.bank.list), f = this.pfilter && this.pfilter !== "all" ? this.pfilter : null; // v2.0.21 the practice filter (a type)
        let pool = this.bank.list.map((x, k) => k).filter((k) => k !== t && (!f || this.bank.list[k].k === f)), none = null;
        if (f && !pool.length) { none = "type"; pool = this.bank.list.map((x, k) => k).filter((k) => k !== t); }
        if (this.pdiff) { const dp = pool.filter((k) => P.difficultyOf(this.bank.list[k], this.bank) === this.pdiff); if (dp.length) pool = dp; else none ||= "level"; } // w50 the practice level
        const real = pool.filter((k) => !P.obvious(this.bank.list[k])); if (real.length) pool = real; // w48 no obvious puzzles in practice either
        i = this.practicePick();
      }
      else { i = ans?.i ?? P.dayIndex(d, this.bank.list); if (ans?.src && this.bank.list[i]?.src !== ans.src) { const j = this.bank.list.findIndex((x) => x.src === ans.src); if (j >= 0) i = j; } } // (a newer bank: the answered puzzle by its source)
    }
    this.screen.index = i; this.sel = null;
    if (ans && !practice) this.reveal(ans.c, ans); else this.render();
    return el;
  }
  /** v2.0.21 a practice puzzle for the filters (a type, a level), not today's, not an obvious one; w53 a filter change (or an empty filter) says what came, in the bar */
  practicePick() {
    const n = this.bank.list.length, t = P.dayIndex(this.today(), this.bank.list), f = this.pfilter && this.pfilter !== "all" ? this.pfilter : null;
    let pool = this.bank.list.map((x, k) => k).filter((k) => k !== t && (!f || this.bank.list[k].k === f)), none = null;
    if (f && !pool.length) { none = "type"; pool = this.bank.list.map((x, k) => k).filter((k) => k !== t); }
    if (this.pdiff) { const dp = pool.filter((k) => P.difficultyOf(this.bank.list[k], this.bank) === this.pdiff); if (dp.length) pool = dp; else none ||= "level"; } // w50 the practice level
    const real = pool.filter((k) => !P.obvious(this.bank.list[k])); if (real.length) pool = real; // w48 no obvious puzzles in practice either
    const i = pool.length ? pool[Math.floor(Math.random() * pool.length)] : (n > 1 ? (t + 1) % n : 0);
    this.note = this.pchanged || none ? { t: this.filterNote(none, this.bank.list[i]), until: Date.now() + 2600 } : null;
    if (this.note) setTimeout(() => { const p = this.screen?.index != null && this.puzzle(); if (p && !this.screen.revealed && this.sel == null) this.barText(p); }, 2650);
    this.pchanged = false;
    return i;
  }
  /** w53 r5 a wider filter ("Any level", "All types") that the puzzle on screen already fits: it stays, and the bar says so for a moment */
  keepFits(sl) {
    const s = this.screen, p = s?.index != null && !s.trainer && s.practice && !s.revealed && this.puzzle(); if (!p || (sl.value !== "0" && sl.value !== "all")) return false;
    if ((this.pfilter && this.pfilter !== "all" && p.k !== this.pfilter) || (this.pdiff && P.difficultyOf(p, this.bank) !== this.pdiff)) return false;
    const fb = s.el.querySelector(".pz-fbar"); if (fb) fb.outerHTML = this.filterHtml(); // (the level icon follows the choice)
    this.note = { t: this.L("This puzzle fits", "Huidige puzzel past"), until: Date.now() + 2600 };
    if (this.sel == null) this.barText(p);
    setTimeout(() => { const q = this.screen?.index != null && this.puzzle(); if (q && !this.screen.revealed && this.sel == null) this.barText(q); }, 2650);
    return true;
  }
  /** w53 a filter change: the next practice puzzle drawn in the same screen (no new screen, no entry transition) */
  swapPractice() {
    const s = this.screen; s.replay = false; s.index = this.practicePick(); s.revealed = false; this.sel = null;
    this.render(); s.el.scrollTop = 0;
    return s.el;
  }
  /** v2.0.21 the Start trainer: set-up puzzles from src/puzzles/setup-bank.json, one after the other (Next), a session score and stats on this device.
   *  It never touches the days, the streak or the leaderboard. */
  async openTrainer(index = null) {
    const el = document.createElement("div");
    el.className = "home sh-home dl-screen pz-screen pz-trainer"; el.dataset.dlScreen = "puzzle"; el.setAttribute("role", "region"); el.setAttribute("data-i18n-skip", "");
    this.screen = { el, trainer: true, practice: true, day: this.today(), index: null };
    this.session = { n: 0, best: 0, good: 0, seq: [], at: 0 };
    el.innerHTML = `<div class="hm-col sh-col dl-col">${this.headHtml(true, this.today())}<p class="pz-load">${this.L("Loading the puzzle…", "De puzzel laden…")}</p></div>`;
    el.addEventListener("click", (e) => this.onClick(e));
    el.addEventListener("pointerdown", (e) => { this.downAt = e.timeStamp; }, { capture: true, passive: true }); // (see aimed())
    el.addEventListener("keydown", (e) => { const m = e.target.closest?.(".pz-board .mk[data-pmk]"); if (m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); this.onClick({ target: m }); } });
    document.body.appendChild(el);
    try { this.bank = await P.loadSetupBank(); } catch (_) { el.querySelector(".pz-load").textContent = this.L("The puzzle could not be loaded. Check your connection.", "De puzzel kon niet laden. Controleer je verbinding."); return el; }
    if (this.screen?.el !== el) return el;
    let seq = this.bank.list.map((_, k) => k); const real = seq.filter((k) => !P.obvious(this.bank.list[k])); if (real.length) seq = real; // w48 the trainer skips obvious spots too
    const n = seq.length;
    for (let k = n - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [seq[k], seq[j]] = [seq[j], seq[k]]; }
    if (index != null) seq.unshift(index);
    this.session.seq = seq;
    this.nextTrainer(true);
    return el;
  }
  nextTrainer(first = false) {
    const s = this.screen, z = this.session; if (!s?.trainer || !z) return;
    if (!first) z.at += 1;
    s.index = z.seq[z.at % z.seq.length]; s.revealed = false; this.sel = null;
    this.render();
    s.el.scrollTop = 0;
  }
  close(quiet = false) { const s = this.screen; if (!s) return; this.screen = null; this.pb?.b.stop(); this.pb = null; this.link?.destroy(); this.link = null; this.bl = null; s.el.remove(); if (!quiet) { this.game.home?.render?.(); this.game.home?.chrome?.sync?.(); } }
  headHtml(practice, day) {
    const tr = !!this.screen?.trainer;
    const rp = this.screen?.replay, sub = tr ? this.sessionLine() : rp ? this.L("Try again · doesn't count", "Opnieuw · telt niet mee") : practice ? this.L("Doesn't count for your streak", "Telt niet mee voor je reeks") : this.label(day);
    const h1 = tr ? this.L("Start trainer", "Starttrainer") : practice && !rp ? this.L("Practice puzzle", "Oefenpuzzel") : this.L("Daily puzzle", "Dagpuzzel"); // w53 a practice puzzle says so in the title
    return `<header class="dl-head"><button type="button" class="sh-x dl-back" data-pz-a="back" aria-label="${this.L("Back", "Terug")}">${BACK}</button><div class="dl-head-t"><h1>${h1}</h1><small${tr ? " data-pz-session data-pz-score" : ""}>${esc(sub)}</small></div>${practice ? "" : this.streakChip()}</header>`; // (the trainer: the session score lives here only)
  }
  puzzle() { return this.bank.list[this.screen.index]; }
  /** the options in the order they are shown: a fixed shuffle per puzzle (the bank keeps them best first) */
  order(p, idx = this.screen?.index) { // w55 idx: a day's sheet asks without a puzzle screen
    const ids = p.c.map((_, k) => k), r = D.mulberry32(D.xmur3(`pz-order|${idx}|${p.src || ""}`)());
    for (let k = ids.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [ids[k], ids[j]] = [ids[j], ids[k]]; }
    return ids;
  }
  task(p) {
    if (p.k === "setup") return p.sn === 2 ? this.L("Place your second settlement. Which spot?", "Zet je tweede dorp. Welke plek?") : this.L("Place your first settlement. Which spot?", "Zet je eerste dorp. Welke plek?");
    if (p.k === "robber") return p.kn ? this.L("You played a Knight. Where does the robber go?", "Je speelde een ridder. Waar gaat de rover heen?") : this.L("You rolled 7. Where does the robber go?", "Je gooide 7. Waar gaat de rover heen?");
    return p.roll ? this.L(`You rolled ${p.roll}. What is your best move?`, `Je gooide ${p.roll}. Wat is je beste zet?`) : this.L("Your turn. What is your best move?", "Jouw beurt. Wat is je beste zet?");
  }
  metaHtml(p) {
    const extra = p.m ? `<span class="sh-chip pz-map">${esc(this.L(`Map: ${MAP_W[p.m]?.[0] || MAP_W.island[0]}`, `Kaart: ${MAP_W[p.m]?.[1] || MAP_W.island[1]}`))}</span>` : "";
    const f = this.screen?.practice && !this.screen.trainer && this.pfilter && this.pfilter !== "all" && TYPE_W[this.pfilter] && p.k !== "setup" && p.k !== "robber" ? `<span class="sh-chip pz-type">${esc(this.L(...TYPE_W[this.pfilter]))}</span>` : ""; // w53 the practice filter's type on the card
    const kind = this.screen?.trainer ? "" : `<span class="sh-chip">${this.kindWord(p)}</span>`; // (the trainer: every puzzle is a start spot, its title says so)
    return `<div class="pz-meta">${kind}${f}${extra}${this.diffChip(P.difficultyOf(p, this.bank))}</div>`;
  }
  /** v2.0.21 who placed before you (the Start trainer: 3 or 4 players, any seat): "3 players · you place 2nd" */
  orderLine(p) {
    if (!p.pos) return "";
    const n = p.vp.length, nl = this.nl(), k = p.sn === 2 ? 2 * n - p.pos + 1 : p.pos; // the second round runs backwards
    const ord = nl ? `${k}e` : `${k}${k === 1 ? "st" : k === 2 ? "nd" : k === 3 ? "rd" : "th"}`;
    return p.sn === 2 ? this.L(`${n} players · you are ${ord} in the second round`, `${n} spelers · je bent ${ord} in de tweede ronde`) : this.L(`${n} players · you place ${ord}`, `${n} spelers · je zet als ${ord}`);
  }
  kindWord(p) { return p.k === "setup" ? this.L("Start spot", "Startplek") : p.k === "robber" ? this.L("Robber", "Rover") : this.L(`Turn ${p.t}`, `Beurt ${p.t}`); }
  optText(p, ci) { const l = p.c[ci].l, lg = this.nl() ? "nl" : "en"; return (/^Bank trade /.test(l) ? moveTerse(l, lg) : moveFull(l, lg)) || l; } // (a bank trade on its own: "Trade 3 ore for 1 lumber", not the review's past tense)
  /** w48 the letter of an option: its place in the shown order (A, B, C…), the same in the question, on the board and in the reveal */
  letter(p, ci, idx) { return LET[this.order(p, idx).indexOf(ci)] || "?"; }
  /** w48 an option in parts: { head: "City", tiles: [[res, n]], sub: "after trading 1 ore for 1 brick", piece } (the label grammar of src/post-text.js; an unknown label: its text) */
  optParts(p, ci) {
    const l = p.c[ci].l, P = parseLabel(l), nl = this.nl(), w = (a) => a[nl ? 1 : 0];
    if (!P) { const h = this.optText(p, ci); return { head: h, tiles: [], sub: "", piece: null, short: h }; }
    const R = (r) => RES_W[RKEY[r]][nl ? 1 : 0].toLowerCase(), side = (a) => a.map(([n, r]) => `${n ? n + "\u00a0" : ""}${R(r)}`).join(" + "); // (critic 6: "1 erts" never splits)
    const tl = (sp) => String(sp || "").split(", ").filter(Boolean).map((x) => { const [r, n] = x.split(" "); return [RKEY[r], +n]; }).filter(([k]) => k);
    let head = "", piece = null, tiles = [], short = ""; // (short: the bar and the board's corner chip)
    switch (P.k) {
      case "settle": head = this.L("Settlement", "Dorp") + (P.more ? ` + ${P.more} ${this.L(P.more === 1 ? "road" : "roads", P.more === 1 ? "weg" : "wegen")}` : ""); piece = "settle"; tiles = tl(P.spot); break;
      case "city": head = this.L("City", "Stad"); piece = "city"; tiles = tl(P.spot); break;
      case "road": head = P.lr ? this.L("Road for Longest road", "Weg voor de langste route") : P.coast ? this.L("Road toward the coast", "Weg naar de kust") : P.spot ? this.L("Road to a\u00a0spot", "Weg naar\u00a0plek") : this.L("Road", "Weg"); piece = "road"; tiles = tl(P.spot); break;
      case "robber": head = this.L("Robber", "Rover"); piece = "robber"; tiles = tl(P.spot); break; // (w55 r4 critic 7: no direction on one option and not the others; the board's letters say where)
      case "end": head = this.L("End turn", "Beurt klaar"); piece = "end"; break; // w53 one name everywhere (rows, bar, board chip, reveal)
      case "dev": head = this.L("Dev card", "Ontwikkelkaart"); piece = "card"; break;
      case "play": head = this.L(`Play ${w(CARD_W[P.card])}`, `Speel ${w(CARD_W[P.card])}`); piece = "card"; break;
      case "bank": head = moveTerse(l, nl ? "nl" : "en") || l; piece = "trade"; break;
      default: head = this.optText(p, ci);
    }
    const sub = P.trade ? this.L(`after trading ${side(P.trade.give)} for ${side(P.trade.get)}`, `na ruil ${side(P.trade.give)} voor ${side(P.trade.get)}`) : "";
    return { head, tiles, sub, piece, short: short || head };
  }
  /** the tiles of a spot as the review's tile chips (colour, icon, number) */
  tilesHtml(tiles) { return tiles.length ? `<span class="pz-tls">${tiles.map(([k, n]) => `<i class="px-tile ic" role="img" aria-label="${esc(RES_W[k][this.nl() ? 1 : 0])} ${n}" style="background:${RES_COLOR[k]}"><img src="${RES_ICON_URL[k]}" alt="" draggable="false"><span>${n}</span></i>`).join("")}</span>` : ""; }
  /** a small piece glyph (the strip under the board) */
  pieceIc(k) { return PIECE[k] ? `<svg class="pz-pi" viewBox="-9 -9 18 18" aria-hidden="true" fill="currentColor" stroke="currentColor" stroke-width="0">${PIECE[k]}</svg>` : ""; }
  /** the option's words in a row: head, tile chips, the trade before it */
  optBody(p, ci, extra = "", short = false, noPip = false) {
    const o = this.optParts(p, ci), dots = noPip ? null : p.k === "setup" && o.tiles.length ? o.tiles.reduce((a, [, n]) => a + 6 - Math.abs(7 - n), 0) : null; // w53 a start spot: its dots, so the rows differ at a glance
    const pip = dots != null ? `<small class="pz-pip">${dots}\u00a0${this.L(dots === 1 ? "dot" : "dots", dots === 1 ? "stip" : "stippen")}</small>` : "";
    return `<span class="pz-ol"><span class="pz-oh">${esc(short ? o.short : o.head)}</span>${this.tilesHtml(o.tiles)}${pip}${extra}${o.sub ? `<small class="pz-os">${esc(o.sub)}</small>` : ""}</span>`;
  }
  /** the short words of an option (the board pill, the bar, aria): "A · City" */
  optShort(p, ci) { return `${this.letter(p, ci)} · ${this.optParts(p, ci).short}`; }
  /** w53 the numbers of the reveal, one rule for the whole puzzle: whole % unless two options would read the same while they differ, or a rounded loss would land on the
   *  other side of one of the review's class limits (5.7 is Weaker, 6.1 a Mistake: both "6" whole). Then one decimal for every number of this puzzle. The grade itself is
   *  the review's (src/sim/review/grade.js), never changed here. d(ci): "−5.7%" (U+2212), w(ci): "12.2%"; NL with a decimal comma. */
  fmt(p) {
    const ws = p.c.map((c) => c.w), ds = ws.map((w) => Math.max(0, ws[0] - w)), lim = (p.k === "setup" ? SETUP_LIMITS : LIMITS).map(([at]) => at).filter(Number.isFinite);
    const clash = (xs) => xs.some((a, i) => xs.some((b, j) => j > i && Math.round(a) === Math.round(b) && Math.abs(a - b) >= 0.05));
    const across = ds.slice(1).some((d) => lim.some((L) => (d < L) !== (Math.round(d) < L)));
    const dec = true || clash(ds.slice(1)) || clash(ws) || across; // w53 the critic: one rule in the whole app, one decimal everywhere in puzzles
    const n = (v, side = false) => { let r = dec ? Math.round(v * 10) / 10 : Math.round(v); if (side && dec && lim.some((L) => v < L && r >= L)) r = Math.floor(v * 10) / 10; const s = dec ? r.toFixed(1) : String(r); return this.nl() ? s.replace(".", ",") : s; }; // (a loss just under a limit never reads as the limit: 9.96 is "9.9", not "10.0")
    return { dec, d: (ci) => `−${n(ds[ci], true)}%`, w: (ci) => `${n(ws[ci])}%`, raw: n };
  }
  /** w48 the situation in one line, from the position's own numbers: "You 3 points · Geelen leads with 5 · 6 cards in hand" (a start spot: who places when, how many spots) */
  sitLine(p) {
    if (p.k === "setup") return p.pos ? this.orderLine(p) : this.L(`${p.vp.length} players · ${p.c.length} spots to choose from`, `${p.vp.length} spelers · ${p.c.length} plekken om uit te kiezen`);
    const names = [this.L("You", "Jij"), ...(this.bank.names || ["Blaauw", "Geelen", "Groen"])], me = p.vp[0] ?? 0;
    let top = 1; for (let q = 2; q < p.vp.length; q++) if (p.vp[q] > p.vp[top]) top = q;
    const pts = (v) => this.L(`${v} ${v === 1 ? "point" : "points"}`, `${v} ${v === 1 ? "punt" : "punten"}`);
    const lead = p.vp[top] > me ? this.L(`${names[top]} leads with ${p.vp[top]}`, `${names[top]} staat voor met ${p.vp[top]}`) : p.vp[top] === me ? this.L(`level with ${names[top]}`, `gelijk met ${names[top]}`) : this.L("you lead", "jij staat voor");
    const n = p.cards?.[0] ?? 0;
    return `${this.L("You", "Jij")} ${pts(me)} · ${lead} · ${this.L(`${n} ${n === 1 ? "card" : "cards"} in hand`, `je hebt ${n} ${n === 1 ? "kaart" : "kaarten"}`)}`;
  }
  /** w53 the situation on one short line at 360 ("Jij 3 pnt · Groen 4 · 7 kaarten": you, the strongest other player, your cards); the full sentence for screen readers */
  sitHtml(p) {
    if (p.k === "setup") return `<p class="pz-sit${p.pos ? " pz-order" : ""}">${esc(this.sitLine(p))}</p>`;
    const names = [this.L("You", "Jij")], others = this.bank.names || ["Blaauw", "Geelen", "Groen"], me = p.vp[0] ?? 0, n = p.cards?.[0] ?? 0;
    let top = 1; for (let q = 2; q < p.vp.length; q++) if (p.vp[q] > p.vp[top]) top = q;
    const short = `${names[0]} ${me} ${this.L("pts", "pnt")} · ${others[top - 1] || ""} ${p.vp[top]} · ${n} ${this.L(n === 1 ? "card" : "cards", n === 1 ? "kaart" : "kaarten")}`;
    return `<p class="pz-sit pz-sit1"><span class="pz-vh">${esc(this.sitLine(p))}</span><span aria-hidden="true">${esc(short)}</span></p>`;
  }

  /** the real board of this puzzle (one per puzzle: the baked board layer is kept between the question and the reveal) */
  board(p) {
    const s = this.screen;
    if (!this.pb || this.pb.idx !== s.index || this.pb.bank !== this.bank) {
      this.pb?.b.stop();
      let bk = this.bank;
      if (p.g && this.bank.geos?.[p.g]) { const c = (this.geoX ||= {}); bk = { names: this.bank.names, geo: (c[p.g] ||= P.expandGeo(this.bank.geos[p.g])) }; } // v2.0.21 the Start trainer: a board per map
      this.pb = { idx: s.index, bank: this.bank, b: new PuzzleBoard(this.game, bk, p) };
    }
    return this.pb.b;
  }
  boardHtml(live) {
    return `<div class="pz-board${live ? "" : " still"}" data-pz-board role="group" aria-label="${this.L("The board", "Het bord")}"><canvas class="pz-cv" aria-hidden="true"></canvas><svg class="pz-gl" aria-hidden="true"></svg><svg class="pz-mk" aria-hidden="false"></svg><p class="pz-cap" data-pz-cap aria-hidden="true"></p></div>`;
  }
  /** w48 the letter strip under the board: drag a finger along it and the board shows each option live; lift to choose. After the answer: a small chart of the win chances. */
  stripHtml(p, revealed) {
    const ids = revealed ? p.c.map((_, k) => k) : this.order(p), best = p.c[0].w || 1;
    const kinds = new Set(ids.map((ci) => this.optParts(p, ci).piece)), icons = kinds.size > 1; // w53 the same piece for every option (start spots): letters only
    const F = revealed ? this.fmt(p) : null;
    const cells = ids.map((ci) => {
      const o = this.optParts(p, ci), L0 = this.letter(p, ci);
      if (!revealed) return `<span class="pz-sc" data-bl-id="${ci}"><b>${L0}</b>${icons ? this.pieceIc(o.piece) : ""}</span>`;
      const h = Math.max(8, Math.round((100 * p.c[ci].w) / best));
      return `<span class="pz-sc pz-r q-${GRADE_Q[P.grade(p, ci)?.cls] || "weak"}${ci === 0 ? " best" : ""}${ci === this.screen.you ? " you" : ""}" data-bl-id="${ci}"><i class="pz-sb" style="--h:${h}%"></i><b>${L0}</b><small>${ci === 0 ? this.L("best", "beste") : F.d(ci)}</small></span>`;
    }).join("");
    return `<div class="pz-strip${revealed ? " pz-rs" : ""}" data-pz-strip aria-hidden="true">${cells}</div>`;
  }
  /** after the card is in the page: draw the board and its markers, link the board, the rows and the strip */
  mountBoard(p, markers, live) {
    const el = this.screen?.el?.querySelector("[data-pz-board]"); if (!el) return;
    const b = this.board(p);
    const draw = () => { const svg = el.querySelector("svg.pz-mk"); if (svg) { svg.innerHTML = b.marks(markers, { live }); svg.dataset.pcs = (b.pcs || []).map((q) => [q.x, q.y, q.r].map((v) => Math.round(v * 10) / 10).join(",")).join(";"); svg.dataset.tok = b.tokens().map((q) => [q.x, q.y, q.r].map((v) => Math.round(v * 10) / 10).join(",")).join(";"); } this.link?.paint(); this.syncSel(); this.stickVar(); }; // (data-tok: the number tokens, for tests/puzzle-w48.js)
    b.onResize = draw;
    { // w53 the board's height leaves the first two rows above the bar (the question) or the table's first row above the fold (the reveal); never under 240 px
      const scr = this.screen.el, top = el.getBoundingClientRect().top - scr.getBoundingClientRect().top + scr.scrollTop, tip = scr.querySelector("[data-pz-tip]") ? 28 : 0;
      b.maxH = this.screen.revealed ? innerHeight - top - 150 : innerHeight - top - 100 - 166 - tip;
      const v = this.game._b3d; if (v?.on && !v.dead && !v.gaveUp && !v.lentFlat) b.maxH = (w) => this.frameH(w, el); // w111 in 3D (asked again when the width changes)
    }
    b.mount(el);
    this.link?.destroy(); this.bl?.destroy();
    const root = this.screen.el.querySelector(".dl-col");
    this.bl = b.link((id) => p.c[+id]?.f || null);
    this.link = new OptionLink({ root, show: (id) => this.showOn(p, id) });
    const strip = root.querySelector("[data-pz-strip]");
    this.link.bindScrub(strip);
    if (strip && root.querySelector("[data-pz-tip]")) strip.addEventListener("pointerdown", () => this.hintDone(), { once: true });
    root.querySelectorAll(".pz-opts, .pz-tops").forEach((e) => this.link.bindHover(e));
    this.bl.onBoardTap((id) => this.link.select(id));
    this.link.onSelect((id) => { if (!this.screen?.revealed && id != null) { this.sel = +id; this.syncSel(); if (!this.hintSeen()) this.hintDone(); this.clearBar(+id); } }); // w53 the picked row clear of the bar
    if (!this.screen.revealed && this.sel != null) this.link.select(this.sel, true);
    draw();
  }
  /** w111 how high the 3D frame of this puzzle is at most, at width w: high enough to fill the width with the island, but no higher than leaves the first option whole above the bar, and never lower than the drawn board.
   *  Decided once per puzzle and width, while the question stands there: the answer has the same frame, so nothing moves when you check. */
  frameH(w, el) {
    const s = this.screen, ih = innerHeight; if (s.trainer) return Math.max(240, ih * 0.42); // maps of every shape, some of them tall
    const key = `${s.index}|${w}`, tall = Math.min(Math.max(240, ih * 0.42), Math.max(220, w * 0.925)), had = (this.frames ||= new Map()).get(key); if (had) return had;
    const st = el.closest(".pz-stick"), opt = s.el.querySelector("[data-pz-o]"), bar = s.el.querySelector(".pz-bar"); if (s.revealed || !st || !opt || !bar) return tall; // (an answer whose question was not seen at this width)
    st.style.position = "static"; const box = s.el.getBoundingClientRect(), r = el.getBoundingClientRect(), o = opt.getBoundingClientRect(), top = r.top - box.top + s.el.scrollTop, below = o.top - r.bottom; st.style.position = ""; // (where they lie when nothing is scrolled)
    const barTop = ih - (parseFloat(getComputedStyle(s.el).paddingBottom) || 0) - (parseFloat(getComputedStyle(bar).bottom) || 0) - bar.offsetHeight, drawn = Math.max(240, Math.min(ih * 0.5, ih - top - 100 - 166 - (s.el.querySelector("[data-pz-tip]") ? 28 : 0)));
    const h = below < -4 ? Math.max(drawn, tall) /* the options stand beside the board */ : Math.max(drawn, Math.min(tall, Math.floor(barTop - top - below - o.height))); this.frames.set(key, h); return h;
  }
  /** the board's preview of option id (null: none): the see-through piece with its letter on its spot; an option without a spot (End turn, a dev card): a caption */
  showOn(p, id) {
    const b = this.pb?.b, el = this.screen?.el; if (!b || !el) return;
    const ci = id == null ? null : +id, c = ci != null ? p.c[ci] : null, o = c ? this.optParts(p, ci) : null;
    if (ci != null && this.bl?.has(ci)) this.bl.highlight(ci, { piece: o.piece, letter: this.letter(p, ci), label: p.k === "setup" ? this.letter(p, ci) : this.optShort(p, ci) }); else this.bl?.clear(); // w53 a start spot: its letter is enough
    el.querySelectorAll(".pz-board .mk[data-pmk]").forEach((m) => m.classList.toggle("hl", ci != null && m.dataset.pmk === `o${ci}`));
    const cap = el.querySelector("[data-pz-cap]"); // w53 an option without a spot: a small chip in the board's top-left corner (its piece, letter, short name), also while dragging
    if (cap) { const show = c && (!c.f || (this.bl?.has(ci) && b.gCap)); cap.classList.toggle("on", !!show); cap.classList.toggle("at", !!(show && c.f)); if (show) cap.innerHTML = `${this.pieceIc(o.piece)}<b>${this.letter(p, ci)}</b><span>${esc(o.short)}</span>`; }
    const pv = !this.screen.revealed && this.link?.hl != null && this.link.sel != null && this.link.hl !== this.link.sel;
    el.querySelector(".pz-q")?.classList.toggle("pz-pv", !!pv); // w53 a finger on another option: the old pick dims
    if (!this.screen.revealed) this.barText(p, this.link?.hl != null && this.link.hl !== this.link.sel ? +this.link.hl : null);
  }
  /** w53 the bar's words: the chosen option, or (lighter) the one a finger previews; an option without a spot says so here, not on the board */
  barText(p, pv = null) {
    const t = this.screen?.el?.querySelector(".pz-bar-t"); if (!t || !p) return;
    const ci = pv ?? this.sel, n = p.c.length;
    t.classList.toggle("pv", pv != null);
    if (ci == null) { const nt = this.note && Date.now() < this.note.until ? this.note.t : ""; t.innerHTML = nt ? `<span class="pz-toast pz-fnote" role="status">${esc(nt)}</span>` : esc(this.L(`Pick A–${LET[n - 1]}`, `Kies A–${LET[n - 1]}`)); return; } // w53 a filter change says what came here, for a moment
    const off = !p.c[ci].f ? `<small>${esc(this.L("not on the board", "niet op het bord"))}</small>` : "";
    t.innerHTML = `<span class="pz-n">${this.letter(p, ci)}</span><span class="pz-bt"><b>${esc(this.optParts(p, ci).short)}</b>${off}</span>`;
  }
  playersHtml(p) {
    const names = [this.L("You", "Jij"), ...(this.bank.names || ["Blaauw", "Geelen", "Groen"])];
    return `<div class="pz-players">${p.vp.map((v, q) => `<div class="pz-pl pc-${q}${q === 0 ? " me" : ""}"><i class="pz-dot" aria-hidden="true"></i><b>${esc(names[q])}</b><small>${v} ${this.L(v === 1 ? "point" : "points", v === 1 ? "punt" : "punten")} · ${p.cards[q]} ${this.L(p.cards[q] === 1 ? "card" : "cards", p.cards[q] === 1 ? "kaart" : "kaarten")}${p.lr === q ? ` · ${this.L("Longest road", "Langste route")}` : ""}${p.la === q ? ` · ${this.L("Largest army", "Grootste riddermacht")}` : ""}</small></div>`).join("")}</div>`;
  }
  handHtml(p) {
    const nl = this.nl(), r = p.r || [0, 0, 0, 0, 0];
    const res = R5.map((k, j) => `<span class="pz-res${r[j] ? "" : " zero"}" role="img" aria-label="${r[j]} ${RES_W[k][nl ? 1 : 0]}"><i class="pz-ri" style="background:${RES_COLOR[k]}" aria-hidden="true"><img src="${RES_ICON_URL[k]}" alt="" draggable="false"></i><b aria-hidden="true">${r[j]}</b></span>`).join(""); // w53 icon + number on one row (the word is the label)
    const dv = Object.entries(p.dv || {}).map(([k, n]) => { const nu = k.endsWith("*"), b = nu ? k.slice(0, -1) : k; return `<span class="pz-dev">${n}× ${DEV_W[b] ? DEV_W[b][nl ? 1 : 0] : esc(b)}${nu ? ` <small>(${this.L("new", "nieuw")})</small>` : ""}</span>`; }).join("");
    if (!r.some(Boolean) && !dv && !p.dvp) return ""; // (a start spot: nothing in hand yet)
    const vpc = p.dvp ? `<span class="pz-dev">${p.dvp}× ${this.L("point card", "puntenkaart")}</span>` : "";
    return `<div class="pz-hand" role="group" aria-label="${this.L("Your hand", "Jouw hand")}"><div class="pz-res-row pz-res1">${res}</div>${dv || vpc ? `<div class="pz-res-row">${dv}${vpc}</div>` : ""}</div>`;
  }

  render() {
    const s = this.screen, p = this.puzzle(), ord = this.order(p);
    s.revealed = false; s.you = null;
    const markers = ord.map((ci) => (p.c[ci].f ? { key: `o${ci}`, role: "cand", f: p.c[ci].f, n: this.letter(p, ci), aria: `${this.letter(p, ci)}. ${this.optText(p, ci)}` } : null)).filter(Boolean);
    const rows = ord.map((ci) => `<button type="button" class="pz-opt${this.sel === ci ? " on" : ""}" data-pz-o="${ci}" data-bl-id="${ci}" aria-pressed="${this.sel === ci}"><span class="pz-n">${this.letter(p, ci)}</span>${this.optBody(p, ci)}</button>`).join("");
    const tip = markers.length && !this.hintSeen() ? `<p class="pz-tip" data-pz-tip role="note"><span class="pz-tipt" aria-hidden="true">${HAND}</span>${esc(this.L(`Swipe across A–${LET[p.c.length - 1]}`, `Veeg over A–${LET[p.c.length - 1]}`))}</p>` : ""; // w53 a one-time swipe hint: one slim line under the strip, never on the board
    s.el.querySelector(".dl-col").innerHTML = `${this.headHtml(s.practice, s.day)}${s.practice && !s.trainer && !s.replay ? this.filterHtml() : ""}
      <section class="sh-card pz-card pz-q">${this.metaHtml(p)}
        <h2 class="pz-task">${esc(this.task(p))}</h2>${this.sitHtml(p)}
        ${this.handHtml(p)}
        <div class="pz-stick">${this.boardHtml(true)}${this.stripHtml(p, false)}${tip}</div>
        <div class="pz-opts" role="group" aria-label="${esc(this.L("Options", "Opties"))}">${rows}</div>
        ${this.playersHtml(p)}</section>
      <div class="pz-bar"><span class="pz-bar-t" aria-live="polite"></span><button type="button" class="btn primary" data-pz-a="check"${this.sel == null ? " disabled" : ""}>${this.L("Check", "Controleer")}</button></div>`;
    this.mountBoard(p, markers, true);
    this.stickVar();
  }
  /** w53 a picked row scrolls clear of the bar (a pick on the strip or the board: its row may sit under the bar) */
  clearBar(ci) {
    const el = this.screen?.el, row = el?.querySelector(`[data-pz-o="${ci}"]`), bar = el?.querySelector(".pz-bar"); if (!row || !bar) return;
    const r = row.getBoundingClientRect(), b = bar.getBoundingClientRect(), d = r.bottom - (b.top - 8);
    if (d > 0) el.scrollBy({ top: d, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  /** w53 the one-time hint: seen once on this device */
  hintSeen() { try { return localStorage.getItem("colonist.pz.swipeHint") === "1"; } catch (_) { return true; } }
  hintDone() { try { localStorage.setItem("colonist.pz.swipeHint", "1"); } catch (_) { /* private mode */ } const e = this.screen?.el?.querySelector("[data-pz-tip]"); if (e) { e.classList.add("off"); setTimeout(() => { e.remove(); this.stickVar(); }, 200); } }
  /** w53 the sticky board's height as a CSS variable: rows scrolled into view stop under it (scroll-padding), not behind it */
  stickVar() { const el = this.screen?.el, st = el?.querySelector(".pz-q .pz-stick"); if (!el) return; if (st) el.style.setProperty("--pz-stick", `${Math.round(st.getBoundingClientRect().height)}px`); else el.style.removeProperty("--pz-stick"); }
  syncSel() {
    const el = this.screen?.el; if (!el) return;
    if (this.screen.revealed) { const v = this.link?.sel; el.querySelectorAll(".pz-board .mk[data-pmk]").forEach((m) => m.classList.toggle("on", v != null && m.dataset.pmk === `o${v}`)); return; }
    el.querySelectorAll("[data-pz-o]").forEach((b) => { const on = +b.dataset.pzO === this.sel; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    el.querySelectorAll(".pz-board .mk[data-pmk]").forEach((m) => m.classList.toggle("on", m.dataset.pmk === `o${this.sel}`));
    const c = el.querySelector("[data-pz-a=check]"); if (c) c.disabled = this.sel == null;
    const t = el.querySelector(".pz-bar-t"), p = this.puzzle();
    if (t && p) this.barText(p, this.link?.hl != null && this.link.hl !== this.link.sel ? +this.link.hl : null);
  }
  /** the option a board tap hit: a marker (its letter), else the game's own picking on the spot itself (corner / road / tile, finger-sized reach) */
  boardHit(e) {
    const m = e.target.closest?.(".mk[data-pmk]");
    if (m && /^o\d+$/.test(m.dataset.pmk)) return +m.dataset.pmk.slice(1);
    if (e.target.closest?.("[data-pz-board]") && this.pb && e.clientX != null) { const p = this.puzzle(); return this.pb.b.optionAt(e.clientX, e.clientY, p.c.map((c, k) => ({ ci: k, f: c.f })).filter((o) => o.f)); }
    return null;
  }
  /** w111 a touch the page hears of after it has scrolled on: what lay under the finger when it came down, if that was the board */
  aimed(e) {
    const b = this.pb?.b, el = b?.wrap; if (!el?.isConnected || !e.detail /* a key */ || e.clientX == null || e.target.closest?.(".pz-bar")) return e;
    const [dx, dy] = b.slid(this.downAt || e.timeStamp); if (Math.hypot(dx, dy) < 3) return e;
    const x = e.clientX + dx, y = e.clientY + dy, r = el.getBoundingClientRect(); if (x < r.left || x > r.right || y < r.top || y > r.bottom) return e;
    const t = document.elementFromPoint(x, y); return { target: t && el.contains(t) ? t : el, clientX: x, clientY: y, timeStamp: e.timeStamp };
  }
  onClick(e) {
    e = this.aimed(e); const a = e.target.closest("[data-pz-a]"), o = e.target.closest("[data-pz-o]"), fl = e.target.closest("[data-pz-f]"), dl = e.target.closest("[data-pz-d]"), r = e.target.closest(".pz-top[data-bl-id]");
    if (fl) { this.game.sfx?.click?.(); this.pfilter = fl.dataset.pzF; this.pchanged = true; this.open({ practice: true }); return; }
    if (dl) { this.game.sfx?.click?.(); this.pdiff = +dl.dataset.pzD || 0; this.pchanged = true; this.open({ practice: true }); return; }
    if (a) {
      const k = a.dataset.pzA, s = this.screen; this.game.sfx?.click?.();
      if (k === "back" || k === "done") this.close();
      else if (k === "check" && this.sel != null) this.check();
      else if (k === "practice") this.open({ practice: true });
      else if (k === "next") this.nextTrainer();
      else if (k === "again") this.open({ practice: true, index: s.index, replay: !s.practice || s.replay, day: s.day }); // w48 the same puzzle again (never counts)
      else if (k === "mine") this.open({ day: s.day }); // w48 back to the day's own answer
      return;
    }
    if (e.target.closest("[data-pz-strip]")) return; // (the strip: its own drag and tap, src/option-link.js)
    if (this.screen?.revealed) { // the reveal: a row or a spot shows that option on the board (nothing is graded again)
      if (r) { this.link?.select(this.link.sel === r.dataset.blId ? null : r.dataset.blId); this.syncSel(); return; }
      const ci = this.boardHit(e); if (ci != null) { this.bl?.tap(ci, e); this.syncSel(); }
      return;
    }
    if (o) { this.link ? this.link.select(+o.dataset.pzO) : (this.sel = +o.dataset.pzO, this.syncSel()); return; }
    const ci = this.boardHit(e); if (ci != null) { if (this.bl) this.bl.tap(ci, e); else { this.sel = ci; this.syncSel(); } }
  }
  check() {
    const s = this.screen, p = this.puzzle(), g = P.grade(p, this.sel); if (!g) return;
    let rec = { i: s.index, c: this.sel, cls: g.cls, loss: g.loss, src: p.src };
    let first = false;
    if (s.trainer) { // v2.0.21 the Start trainer: its own score, never the days, the streak or the leaderboard
      const z = this.session; z.n += 1; if (g.cls === "best") z.best += 1; if (P.GOOD.has(g.cls)) z.good += 1;
      P.trainerCount(p.sn, g.cls);
      this.reveal(rec.c, rec); return;
    }
    if (s.practice) P.countPractice(); else { first = !P.answerOf(s.day); rec = P.answer(s.day, rec); }
    this.reveal(rec.c, rec);
    if (first && rec.i === P.dayIndex(s.day, this.bank.list)) this.lb.afterAnswer({ day: s.day, index: rec.i, choice: rec.c }); // the day's own puzzle, first answer only
    this.game.home?.chrome?.sync?.();
  }

  /** w48 the class chip of an option (the review's icon and word) */
  qChip(p, k) { const g = P.grade(p, k); if (!g) return ""; const [q, star] = QOF[g.cls] || ["weak", false]; return `<span class="pz-qc q-${q}">${qiIcon(q, 18, star)}<span>${esc(this.L(...GRADE_S[g.cls]))}</span></span>`; }
  /** w53 one concrete reason for the best move, from its own words: what it gains ("City: +1 point and double income on 9, 8 and 11"); "" when there is nothing sure to say */
  gainLine(p) {
    const o = this.optParts(p, 0), nums = o.tiles.map(([, n]) => n), nl = this.nl();
    const list = nums.length > 1 ? `${nums.slice(0, -1).join(", ")} ${this.L("and", "en")} ${nums[nums.length - 1]}` : String(nums[0] ?? "");
    const pre = o.sub ? `${o.head} (${o.sub})` : o.head;
    switch (o.piece) {
      case "city": return nums.length ? `${pre}: ${this.L(`+1 point and double income on ${list}`, `+1 punt en dubbele opbrengst op ${list}`)}` : "";
      case "settle": return nums.length && p.k !== "setup" ? `${pre}: ${this.L(`+1 point and new income on ${list}`, `+1 punt en nieuwe opbrengst op ${list}`)}` : "";
      case "road": return this.roadWords(p, 0); // (w55 r4 critic 3: what sets this road apart, never "room for your next settlement")
      case "robber": return nums.length ? `${pre}: ${this.L(`blocks the ${list} for the others`, `blokkeert de ${list} voor de anderen`)}` : "";
      case "end": return `${pre}: ${this.L("keep your cards for a better move next turn", "je houdt je kaarten voor een betere zet in je volgende beurt")}`;
      case "card": return ""; // (w55 critic 2: a dev card's reason is this position's own, whyText / devFact; no boilerplate)
      default: return nl ? "" : "";
    }
  }
  reveal(ci, rec) {
    const s = this.screen, p = this.puzzle(), g = P.grade(p, ci) || { cls: rec.cls, loss: rec.loss, best: 0 }, best = 0, nl = this.nl(), F = this.fmt(p);
    s.revealed = true; s.you = ci;
    this.bl?.clear(); this.link?.highlight(null); // w53 nothing previewed from before (a mouse left over a row): the reveal opens clean
    const all = p.c.map((_, k) => k); // best first (the bank's order)
    const markers = [];
    all.forEach((k) => { if (k !== best && k !== ci && p.c[k].f) markers.push({ key: `o${k}`, role: "cand", f: p.c[k].f, n: this.letter(p, k), aria: `${this.letter(p, k)}. ${this.optText(p, k)}` }); });
    if (p.c[best].f) markers.push({ key: `o${best}`, role: "best", f: p.c[best].f, n: this.letter(p, best), aria: `${this.letter(p, best)}. ${this.L("Best", "Beste")}` }); // w53 no Best pill on the board (the gold ring, the strip and the row say it)
    if (ci !== best && p.c[ci].f) markers.push({ key: `o${ci}`, role: "you", f: p.c[ci].f, n: this.letter(p, ci), label: this.L("You", "Jij"), aria: `${this.letter(p, ci)}. ${this.L("You", "Jij")}` });
    const lead = F.raw(Math.max(0, p.c[0].w - (p.c[1]?.w ?? p.c[0].w)));
    const sub = g.cls === "best" ? this.L(`+${lead}% lead over the next option`, `+${lead}% voorsprong op de volgende optie`) : this.L(`${F.d(ci)} win chance vs best`, `${F.d(ci)} winkans t.o.v. beste`);
    const [q0, st0] = QOF[g.cls] || ["weak", false];
    const rows = all.map((k) => {
      const o = this.optParts(p, k), dots = p.k === "setup" && o.tiles.length ? o.tiles.reduce((a, [, n]) => a + 6 - Math.abs(7 - n), 0) : null, but = dots != null && k !== best ? this.spotBut(p, k) : "";
      const l2 = `<span class="pz-l2">${dots != null ? `<small class="pz-pip">${dots}\u00a0${this.L(dots === 1 ? "dot" : "dots", dots === 1 ? "stip" : "stippen")}</small>` : ""}${this.qChip(p, k)}${k === ci ? `<em class="pz-tag you">${this.L("You", "Jij")}</em>` : ""}</span>${but ? `<small class="pz-but">${esc(but)}</small>` : ""}`; // w53 dots · class · You on one line; the reason when the dots disagree
      return `<button type="button" class="pz-top${k === ci ? " you" : ""}${k === best ? " best" : ""}" data-bl-id="${k}" aria-pressed="false"><span class="pz-n">${this.letter(p, k)}</span><span class="pz-tb">${this.optBody(p, k, "", true, true)}</span><span class="pz-dv${k === best ? " z" : ""}">${k === best ? "0" : F.d(k)}</span><b class="pz-w">${F.w(k)}</b>${l2}</button>`;
    }).join("");
    const ex = this.revealText(p, ci), why = ex.whyText; // (a stored line that counts against the best move, "9 dots (3 fewer)", is no reason: left out; a start spot: always the comparing sentence. w55 r3: no concrete reason, no Why)
    let seen = PuzzleUi.scaleSeen; try { seen ||= sessionStorage.getItem("colonist.pz.scale") === "1"; } catch (_) { /* private mode */ }
    const wide = p.k === "setup" && !seen ? this.L(`Start spots are graded on a wider scale: Good up to ${SETUP_LIMITS[1][0]}% behind, Weaker up to ${SETUP_LIMITS[2][0]}%.`, `Startplekken worden ruimer beoordeeld: Goed tot ${SETUP_LIMITS[1][0]}% achter, Zwakker tot ${SETUP_LIMITS[2][0]}%.`) : ""; // (critic 3: inside the rule box)
    if (p.k === "setup") { PuzzleUi.scaleSeen = true; try { sessionStorage.setItem("colonist.pz.scale", "1"); } catch (_) { /* private mode */ } } // w53 the scale note once per session
    const st = P.streak(this.today());
    const tail = s.trainer ? "" : s.replay ? `<p class="dl-note">${this.L("A replay doesn't change your answer of the day or your streak.", "Opnieuw spelen verandert je antwoord van de dag en je reeks niet.")}</p>` : s.practice ? `<p class="dl-note">${this.L("Practice puzzles don't count for your streak.", "Oefenpuzzels tellen niet voor je reeks.")}</p>`
      : `${this.lb.lineHtml(s.day)}<p class="dl-streak-line">${SUN}<span><b>${st.cur}</b> ${this.L(st.cur === 1 ? "day in a row" : "days in a row", st.cur === 1 ? "dag op rij" : "dagen op rij")}</span></p><p class="dl-count" data-pz-count aria-live="off">${this.countdown()}</p>`;
    const again = `<button type="button" class="btn block pz-again" data-pz-a="again">${AGAIN}${s.practice && !s.replay ? this.L("Try again", "Probeer opnieuw") : this.L("Try again (doesn't count)", "Opnieuw (telt niet mee)")}</button>`;
    const btns = s.trainer ? `<div class="dl-two"><button type="button" class="btn" data-pz-a="done">${this.L("Stop", "Stoppen")}</button><button type="button" class="btn primary" data-pz-a="next">${this.L("Next", "Volgende")}${CHEV}</button></div>`
      : s.replay ? `${again}<div class="dl-two"><button type="button" class="btn" data-pz-a="mine">${this.L("My answer", "Mijn antwoord")}</button><button type="button" class="btn primary" data-pz-a="done">${this.L("Done", "Klaar")}</button></div>`
      : `${again}<div class="dl-two"><button type="button" class="btn" data-pz-a="practice">${this.L("Practice puzzle", "Oefenpuzzel")}</button><button type="button" class="btn primary" data-pz-a="done">${this.L("Done", "Klaar")}</button></div>`;
    s.el.querySelector(".dl-col").innerHTML = `${this.headHtml(s.practice, s.day)}
      <section class="sh-card pz-card pz-rev">${this.metaHtml(p)}
        <h2 class="pz-task">${esc(this.task(p))}</h2>
        <div class="pz-verdict q-${GRADE_Q[g.cls]}" role="status">${qiIcon(q0, 34, st0)}<span class="pz-vt"><b>${esc(this.L(...GRADE[g.cls]))}</b><small><span class="pz-n">${this.letter(p, ci)}</span> ${esc(sub)}</small></span></div>
        <div class="pz-stick pz-still">${this.boardHtml(true)}${this.stripHtml(p, true)}</div>
        <div class="pz-tops"><div class="pz-th"><span>${this.L("Option", "Optie")}</span><span class="pz-thr"><span>${this.L("Δ best", "Δ beste")}</span><span>${this.L("Win %", "Winkans")}</span></span></div>${rows}</div>
        ${this.ruleHtml(p, ci, wide, ex)}${why ? `<p class="pz-why"><b>${this.L("Why", "Waarom")}:</b> ${esc(why)}.</p>` : ""}${ex.pick ? `<p class="pz-why pz-pick"><b>${this.L(`Your pick, ${this.letter(p, ci)}`, `Jouw keuze, ${this.letter(p, ci)}`)}:</b> ${esc(ex.pick)}.</p>` : ""}</section>
      <section class="sh-card pz-next">${tail}
        ${btns}</section>`;
    this.mountBoard(p, markers, true);
    s.el.scrollTop = 0;
  }
}
