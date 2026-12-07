// v2.0.16 DAILY PUZZLE screens: the Home card, the Daily puzzle tab and the puzzle itself (one position from a real game, "find the best move":
// tap an option on the REAL board (v2.0.19, src/puzzle-board.js) or in the list, Check, then the reveal: your pick and the best on the board, the grade, the win chance of the top 3, why).
// The bank is made ahead of time (src/puzzle.js, tools/puzzles/). Text is written in the language directly (EN / NL) and the screen is data-i18n-skip:
// the localizer leaves it alone. Move labels and reasons go through the review's own localizer (src/post-text.js).
import * as P from "./puzzle.js";
import * as D from "./daily.js";
import { PuzzleBoard } from "./puzzle-board.js"; // v2.0.19 the real game board (the game's own renderer), not the review's flat map
import { moveFull, moveTerse, whyLine } from "./post-text.js";
import { RES_COLOR } from "./resources.js";
import { isNL } from "./i18n.js";
import { oicon } from "./ui-icons.js";
import { Leaderboard } from "./leaderboard.js"; // v2.0.17 the online leaderboard (off while src/leaderboard-config.js has no address)

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const SUN = `<svg class="dl-sun" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/></svg>`;
const BACK = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5 7.5 12l7 7"/></svg>`;
const CHEV = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>`;
const RES = { w: "wood", b: "brick", s: "sheep", g: "wheat", o: "ore", d: "desert" };
const R5 = ["wood", "brick", "sheep", "wheat", "ore"];
const RES_W = { wood: ["Lumber", "hout"], brick: ["Brick", "baksteen"], sheep: ["Wool", "wol"], wheat: ["Grain", "graan"], ore: ["Ore", "erts"] };
const DEV_W = { knight: ["Knight", "Ridder"], roadBuilding: ["Road Building", "Wegenbouw"], yearOfPlenty: ["Year of Plenty", "Uitvinding"], monopoly: ["Monopoly", "Monopolie"] };
const GRADE = { best: ["Best move ★", "Beste zet ★"], good: ["Good", "Goed"], could: ["Weaker", "Zwakker"], // w42 the review's classes: best = Good ★ (clearly the best)
  mistake: ["Mistake", "Fout"], blunder: ["Blunder", "Blunder"] };
const GRADE_Q = { best: "best", good: "good", could: "weak", mistake: "mistake", blunder: "blunder" };
const DIFF = [null, ["Easy", "Makkelijk"], ["Medium", "Gemiddeld"], ["Hard", "Moeilijk"]];
const MAP_W = { island: ["Island", "Eiland"], balanced: ["Balanced island", "Evenwichtig eiland"], lake: ["Lake", "Meer"], isthmus: ["Isthmus", "Landengte"], shape: ["Random shape", "Willekeurige vorm"] }; // v2.0.21 the Start trainer's boards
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
    const today = this.today(), all = P.loadAll().days, s = P.streak(today);
    const rows = [];
    for (let d = today; d > today - 7; d--) {
      const a = all[d];
      rows.push(`<div class="pz-hrow${d === today ? " now" : ""}"><b>${this.label(d)}</b>${a ? this.gradeChip(a) : `<span class="pz-miss">${d === today ? this.L("Not solved yet", "Nog niet opgelost") : "–"}</span>`}</div>`);
    }
    return `<div class="hm-col sh-col" data-i18n-skip>
      <header class="sh-title"><h1>${this.L("Daily puzzle", "Dagpuzzel")}</h1></header>
      ${this.game.home.updateHtml(false)}
      ${this.cardHtml("tab")}
      <section class="sh-card pz-hist" aria-labelledby="pzMD"><div class="sh-card-head"><h2 id="pzMD">${this.L("My days", "Mijn dagen")}</h2><span class="dl-best">${SUN}${this.L("Best streak", "Beste reeks")} ${s.best} ${this.L(s.best === 1 ? "day" : "days", s.best === 1 ? "dag" : "dagen")}</span></div>
        <div class="pz-hrows">${rows.join("")}</div></section>
      ${this.lb.cardHtml()}
      <button type="button" class="sh-card dl-link" data-pz="practice"><span class="dl-link-ic">${oicon("target")}</span><span class="dl-link-t"><b>${this.L("Practice puzzle", "Oefenpuzzel")}</b><small>${this.L("A random puzzle. Doesn't count for your streak.", "Een willekeurige puzzel. Telt niet voor je reeks.")}</small></span>${CHEV}</button>
      <button type="button" class="sh-card dl-link" data-pz="trainer"><span class="dl-link-ic">${FLAG}</span><span class="dl-link-t"><b>${this.L("Start trainer", "Starttrainer")}</b><small>${esc(this.trainerLine())}</small></span>${CHEV}</button>
      <button type="button" class="sh-card dl-link" data-dl="challenge"><span class="dl-link-ic">${oicon("dice")}</span><span class="dl-link-t"><b>${this.L("Daily challenge game", "Dagspel")}</b><small>${esc(this.challengeLine())}</small></span>${CHEV}</button>
    </div>`;
  }
  /** the line under the Daily challenge link: the whole-game run of v1.99.5 (src/daily-ui.js), in its state */
  challengeLine() {
    const st = this.daily.state(), run = D.loadRunMeta(), nl = this.nl();
    if (st === "busy" && run) return this.L(`In progress · turn ${run.turn} of ${D.TURN_LIMIT}`, `Bezig · beurt ${run.turn} van ${D.TURN_LIMIT}`);
    if (st === "late" && run) return this.L(`Unfinished run of ${this.label(run.day)}`, `Onafgemaakte run van ${this.label(run.day)}`);
    if (st === "done") { const r = D.loadDays()[this.today()]; if (r) return `${this.L("Today", "Vandaag")}: ${D.resultLine(r, nl)}`; }
    return this.L("A whole game: the same board and rolls for everyone", "Een heel spel: voor iedereen hetzelfde bord en dezelfde worpen");
  }
  bind(root) { root.querySelectorAll("[data-pz]").forEach((b) => b.addEventListener("click", () => { this.game.sfx?.click?.(); if (b.dataset.pz === "practice") this.open({ practice: true }); else if (b.dataset.pz === "trainer") this.open({ trainer: true }); else this.open({}); })); this.lb.bind(root); }
  /** v2.0.21 a start spot's facts read from the board: "Best spot: 11 dots (Lumber 3, Wool 11, Ore 5). Yours: 9 dots (...)" (a set-up puzzle without a stored reason) */
  spotWhy(p, ci) {
    let G; try { G = this.board(p).g.geometry; } catch (_) { return ""; }
    const nl = this.nl(), other = ci !== 0 ? ci : 1;
    const facts = (k) => {
      const n = p.c[k]?.f?.node; if (n == null || !G.nodes[n]) return null;
      const hs = G.nodes[n].adjacentHexes.map((h) => G.hexes[h]).filter((h) => h && h.number && RES_W[h.resource]);
      return { dots: hs.reduce((a, h) => a + 6 - Math.abs(7 - h.number), 0), list: hs.map((h) => `${RES_W[h.resource][nl ? 1 : 0]} ${h.number}`).join(", ") };
    };
    const a = facts(0), b = facts(other); if (!a || !b) return "";
    const d = (x) => this.L(`${x.dots} ${x.dots === 1 ? "dot" : "dots"}`, `${x.dots} ${x.dots === 1 ? "stip" : "stippen"}`) + (x.list ? ` (${x.list})` : "");
    const who = ci !== 0 ? this.L("Yours", "Die van jou") : this.L("The next option", "De volgende optie");
    const mix = b.dots >= a.dots ? " " + this.L("Win chance also counts the resource mix and room to expand, not only dots", "Winkans telt ook de grondstoffenmix en ruimte om uit te breiden, niet alleen stippen") : "";
    return `${this.L("Best spot", "Beste plek")}: ${d(a)}. ${who}: ${d(b)}${mix ? "." + mix : ""}`;
  }
  /** v2.0.21 the practice filter: All / Start / Build / Trade / Cards / Robber (a new practice puzzle of that type) */
  filterHtml() {
    const f = this.pfilter || "all", W = [["all", "All", "Alles"], ["setup", "Start", "Start"], ["build", "Build", "Bouwen"], ["trade", "Trade", "Ruilen"], ["dev", "Cards", "Kaarten"], ["robber", "Robber", "Rover"]];
    return `<div class="pz-filter" role="group" aria-label="${this.L("Puzzle type", "Soort puzzel")}">${W.map(([k, en, nl]) => `<button type="button" data-pz-f="${k}" aria-pressed="${f === k}">${this.L(en, nl)}</button>`).join("")}</div>`;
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
    const row = (k, en, nl) => { const x = t[k]; return `<div class="pz-trow"><b>${this.L(en, nl)}</b><span>${x.n ? this.L(`${x.n} played · ${Math.round((100 * x.best) / x.n)}% best · ${Math.round((100 * x.good) / x.n)}% best or good`, `${x.n} gespeeld · ${Math.round((100 * x.best) / x.n)}% beste · ${Math.round((100 * x.good) / x.n)}% beste of goed`) : "–"}</span></div>`; };
    const tail = last.length >= 5 ? `<div class="pz-trow"><b>${this.L(`Last ${last.length}`, `Laatste ${last.length}`)}</b><span>${this.L(`${last.filter(Boolean).length} best or good`, `${last.filter(Boolean).length} beste of goed`)}</span></div>` : "";
    return `<div class="pz-tstats" data-pz-tstats>${row("p1", "First spot", "Eerste plek")}${row("p2", "Second spot", "Tweede plek")}${tail}</div>`;
  }
  sessionLine() { const z = this.session || { n: 0, best: 0 }; if (!z.n) return this.L("First and second start spot", "Eerste en tweede startplek"); return this.L(`This session: ${z.best} of ${z.n} best`, `Deze sessie: ${z.best} van ${z.n} beste`); }

  // ── the screen ──
  async open({ practice = false, index = null, day = null, trainer = false } = {}) {
    const d = day ?? this.today();
    this.close(true);
    if (trainer) return this.openTrainer(index);
    const el = document.createElement("div");
    el.className = "home sh-home dl-screen pz-screen"; el.dataset.dlScreen = "puzzle"; el.setAttribute("role", "region"); el.setAttribute("data-i18n-skip", "");
    el.innerHTML = `<div class="hm-col sh-col dl-col">${this.headHtml(practice, d)}<p class="pz-load">${this.L("Loading the puzzle…", "De puzzel laden…")}</p></div>`;
    el.addEventListener("click", (e) => this.onClick(e));
    el.addEventListener("keydown", (e) => { const m = e.target.closest?.(".pz-board .mk[data-pmk]"); if (m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); this.onClick({ target: m }); } });
    document.body.appendChild(el);
    this.screen = { el, practice, day: d, index: null };
    try { this.bank = await P.loadBank(); } catch (_) { el.querySelector(".pz-load").textContent = this.L("The puzzle could not be loaded. Check your connection.", "De puzzel kon niet laden. Controleer je verbinding."); return el; }
    if (this.screen?.el !== el) return el;
    const n = this.bank.list.length, ans = practice ? null : P.answerOf(d);
    let i = index;
    if (i == null) {
      if (practice) {
        const t = P.indexOf(this.today(), n), f = this.pfilter && this.pfilter !== "all" ? this.pfilter : null; // v2.0.21 the practice filter (a type)
        const pool = this.bank.list.map((x, k) => k).filter((k) => k !== t && (!f || this.bank.list[k].k === f));
        i = pool.length ? pool[Math.floor(Math.random() * pool.length)] : (n > 1 ? (t + 1) % n : 0);
      }
      else { i = ans?.i ?? P.indexOf(d, n); if (ans?.src && this.bank.list[i]?.src !== ans.src) { const j = this.bank.list.findIndex((x) => x.src === ans.src); if (j >= 0) i = j; } } // (a newer bank: the answered puzzle by its source)
    }
    this.screen.index = i; this.sel = null;
    if (ans && !practice) this.reveal(ans.c, ans); else this.render();
    return el;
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
    el.addEventListener("keydown", (e) => { const m = e.target.closest?.(".pz-board .mk[data-pmk]"); if (m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); this.onClick({ target: m }); } });
    document.body.appendChild(el);
    try { this.bank = await P.loadSetupBank(); } catch (_) { el.querySelector(".pz-load").textContent = this.L("The puzzle could not be loaded. Check your connection.", "De puzzel kon niet laden. Controleer je verbinding."); return el; }
    if (this.screen?.el !== el) return el;
    const n = this.bank.list.length, seq = this.bank.list.map((_, k) => k);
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
  close(quiet = false) { const s = this.screen; if (!s) return; this.screen = null; this.pb?.b.stop(); this.pb = null; s.el.remove(); if (!quiet) { this.game.home?.render?.(); this.game.home?.chrome?.sync?.(); } }
  headHtml(practice, day) {
    const tr = !!this.screen?.trainer;
    const sub = tr ? this.sessionLine() : practice ? this.L("Practice", "Oefening") : this.label(day);
    return `<header class="dl-head"><button type="button" class="sh-x dl-back" data-pz-a="back" aria-label="${this.L("Back", "Terug")}">${BACK}</button><div class="dl-head-t"><h1>${tr ? this.L("Start trainer", "Starttrainer") : this.L("Daily puzzle", "Dagpuzzel")}</h1><small${tr ? " data-pz-session" : ""}>${esc(sub)}</small></div>${practice ? "" : this.streakChip()}</header>`;
  }
  puzzle() { return this.bank.list[this.screen.index]; }
  /** the options in the order they are shown: a fixed shuffle per puzzle (the bank keeps them best first) */
  order(p) {
    const ids = p.c.map((_, k) => k), r = D.mulberry32(D.xmur3(`pz-order|${this.screen.index}|${p.src || ""}`)());
    for (let k = ids.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [ids[k], ids[j]] = [ids[j], ids[k]]; }
    return ids;
  }
  task(p) {
    if (p.k === "setup") return p.sn === 2 ? this.L("Place your second settlement. Which spot?", "Zet je tweede dorp. Welke plek?") : this.L("Place your first settlement. Which spot?", "Zet je eerste dorp. Welke plek?");
    if (p.k === "robber") return p.kn ? this.L("You played a Knight. Where does the robber go?", "Je speelde een ridder. Waar gaat de rover heen?") : this.L("You rolled 7. Where does the robber go?", "Je gooide 7. Waar gaat de rover heen?");
    return p.roll ? this.L(`You rolled ${p.roll}. What is your best move?`, `Je gooide ${p.roll}. Wat is je beste zet?`) : this.L("Your turn. What is your best move?", "Jouw beurt. Wat is je beste zet?");
  }
  metaHtml(p) {
    const extra = p.m ? `<span class="sh-chip pz-map">${esc(this.L(...(MAP_W[p.m] || MAP_W.island)))}</span>` : "";
    return `<div class="pz-meta"><span class="sh-chip">${this.kindWord(p)}</span>${extra}<span class="sh-chip pz-diff d${p.d}">${this.L(...DIFF[p.d] || DIFF[2])}</span></div>`;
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
    return `<div class="pz-board${live ? "" : " still"}" data-pz-board role="group" aria-label="${this.L("The board", "Het bord")}"><canvas class="pz-cv" aria-hidden="true"></canvas><svg class="pz-mk" aria-hidden="false"></svg></div>`;
  }
  /** after the card is in the page: draw the board and its markers */
  mountBoard(p, markers, live) {
    const el = this.screen?.el?.querySelector("[data-pz-board]"); if (!el) return;
    const b = this.board(p);
    const draw = () => { const svg = el.querySelector("svg.pz-mk"); if (svg) svg.innerHTML = b.marks(markers, { live }); this.syncSel(); };
    b.onResize = draw;
    b.mount(el); draw();
  }
  playersHtml(p) {
    const names = [this.L("You", "Jij"), ...(this.bank.names || ["Blaauw", "Geelen", "Groen"])];
    return `<div class="pz-players">${p.vp.map((v, q) => `<div class="pz-pl pc-${q}${q === 0 ? " me" : ""}"><i class="pz-dot" aria-hidden="true"></i><b>${esc(names[q])}</b><small>${v} ${this.L(v === 1 ? "point" : "points", v === 1 ? "punt" : "punten")} · ${p.cards[q]} ${this.L(p.cards[q] === 1 ? "card" : "cards", p.cards[q] === 1 ? "kaart" : "kaarten")}${p.lr === q ? ` · ${this.L("Longest road", "Langste route")}` : ""}${p.la === q ? ` · ${this.L("Largest army", "Grootste riddermacht")}` : ""}</small></div>`).join("")}</div>`;
  }
  handHtml(p) {
    const nl = this.nl(), r = p.r || [0, 0, 0, 0, 0];
    const res = R5.map((k, j) => `<span class="pz-res${r[j] ? "" : " zero"}"><i style="background:${RES_COLOR[k]}" aria-hidden="true"></i><b>${r[j]}</b> ${RES_W[k][nl ? 1 : 0]}</span>`).join("");
    const dv = Object.entries(p.dv || {}).map(([k, n]) => { const nu = k.endsWith("*"), b = nu ? k.slice(0, -1) : k; return `<span class="pz-dev">${n}× ${DEV_W[b] ? DEV_W[b][nl ? 1 : 0] : esc(b)}${nu ? ` <small>(${this.L("new", "nieuw")})</small>` : ""}</span>`; }).join("");
    if (!r.some(Boolean) && !dv && !p.dvp) return ""; // (a start spot: nothing in hand yet)
    const vpc = p.dvp ? `<span class="pz-dev">${p.dvp}× ${this.L("point card", "puntenkaart")}</span>` : "";
    return `<div class="pz-hand"><span class="pz-hl">${this.L("Your hand", "Jouw hand")}</span><div class="pz-res-row">${res}</div>${dv || vpc ? `<div class="pz-res-row">${dv}${vpc}</div>` : ""}</div>`;
  }

  render() {
    const s = this.screen, p = this.puzzle(), ord = this.order(p);
    const markers = ord.map((ci, n) => (p.c[ci].f ? { key: `o${ci}`, role: "cand", f: p.c[ci].f, n: n + 1, aria: `${n + 1}. ${this.optText(p, ci)}` } : null)).filter(Boolean);
    const rows = ord.map((ci, n) => `<button type="button" class="pz-opt${this.sel === ci ? " on" : ""}" data-pz-o="${ci}" aria-pressed="${this.sel === ci}"><span class="pz-n">${n + 1}</span><span class="pz-ol">${esc(this.optText(p, ci))}</span></button>`).join("");
    s.el.querySelector(".dl-col").innerHTML = `${this.headHtml(s.practice, s.day)}${s.practice && !s.trainer ? this.filterHtml() : ""}
      <section class="sh-card pz-card">${this.metaHtml(p)}
        <h2 class="pz-task">${esc(this.task(p))}</h2>${p.pos ? `<p class="pz-order">${esc(this.orderLine(p))}</p>` : ""}
        ${this.boardHtml(true)}
        ${this.playersHtml(p)}${this.handHtml(p)}</section>
      <section class="sh-card pz-opts"><h3>${markers.length ? this.L("Tap a number on the board or an option", "Tik op een nummer op het bord of op een optie") : this.L("Pick an option", "Kies een optie")}</h3>${rows}
</section>
      <div class="pz-bar"><span class="pz-bar-t" aria-live="polite"></span><button type="button" class="btn primary" data-pz-a="check"${this.sel == null ? " disabled" : ""}>${this.L("Check", "Controleer")}</button></div>`;
    this.mountBoard(p, markers, true);
  }
  syncSel() {
    const el = this.screen?.el; if (!el) return;
    el.querySelectorAll("[data-pz-o]").forEach((b) => { const on = +b.dataset.pzO === this.sel; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    el.querySelectorAll(".pz-board .mk[data-pmk]").forEach((m) => m.classList.toggle("on", m.dataset.pmk === `o${this.sel}`));
    const c = el.querySelector("[data-pz-a=check]"); if (c) c.disabled = this.sel == null;
    const t = el.querySelector(".pz-bar-t"), p = this.puzzle();
    if (t && p) { const n = this.order(p).indexOf(this.sel); t.innerHTML = this.sel == null ? esc(this.L("Pick a spot or an option", "Kies een plek of een optie")) : `<span class="pz-n">${n + 1}</span>${esc(this.optText(p, this.sel))}`; }
  }
  onClick(e) {
    const a = e.target.closest("[data-pz-a]"), o = e.target.closest("[data-pz-o]"), m = e.target.closest(".mk[data-pmk]"), fl = e.target.closest("[data-pz-f]");
    if (fl) { this.game.sfx?.click?.(); this.pfilter = fl.dataset.pzF; this.open({ practice: true }); return; }
    if (a) {
      const k = a.dataset.pzA; this.game.sfx?.click?.();
      if (k === "back" || k === "done") this.close();
      else if (k === "check" && this.sel != null) this.check();
      else if (k === "practice") this.open({ practice: true });
      else if (k === "next") this.nextTrainer();
      return;
    }
    if (this.screen?.revealed) return;
    if (o) { this.sel = +o.dataset.pzO; this.syncSel(); return; }
    if (m && /^o\d+$/.test(m.dataset.pmk)) { this.sel = +m.dataset.pmk.slice(1); this.syncSel(); return; }
    if (e.target.closest("[data-pz-board]") && this.pb) { // a tap on the spot itself: the game's own picking (corner / road / tile, finger-sized reach)
      const p = this.puzzle(), ci = this.pb.b.optionAt(e.clientX, e.clientY, p.c.map((c, k) => ({ ci: k, f: c.f })).filter((o) => o.f));
      if (ci != null) { this.sel = ci; this.syncSel(); }
    }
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
    if (first && rec.i === P.indexOf(s.day, this.bank.list.length)) this.lb.afterAnswer({ day: s.day, index: rec.i, choice: rec.c }); // the day's own puzzle, first answer only
    this.game.home?.chrome?.sync?.();
  }

  reveal(ci, rec) {
    const s = this.screen, p = this.puzzle(), g = P.grade(p, ci) || { cls: rec.cls, loss: rec.loss, best: 0 }, best = 0, nl = this.nl();
    s.revealed = true;
    const top = [0, 1, 2].filter((k) => p.c[k]); if (!top.includes(ci)) top.push(ci);
    const markers = [];
    top.forEach((k) => { if (k !== best && k !== ci && p.c[k].f) markers.push({ key: `o${k}`, role: "cand", f: p.c[k].f, n: top.indexOf(k) + 1 }); });
    if (p.c[best].f) markers.push({ key: "best", role: "best", f: p.c[best].f, label: this.L("Best", "Beste") });
    if (ci !== best && p.c[ci].f) markers.push({ key: "you", role: "you", f: p.c[ci].f, label: this.L("You", "Jij") });
    const lead = Math.round(p.c[0].w - (p.c[1]?.w ?? p.c[0].w));
    const sub = g.cls === "best" ? this.L(`+${lead}% lead over the next option`, `+${lead}% voorsprong op de volgende optie`) : this.L(`−${g.loss}% win chance against the best move`, `−${g.loss}% winkans tegenover de beste zet`);
    const rows = top.map((k, n) => `<div class="pz-top${k === ci ? " you" : ""}${k === best ? " best" : ""}"><span class="pz-n">${n + 1}</span><span class="pz-ol">${esc(this.optText(p, k))}${k === best ? ` <em class="pz-tag best">${this.L("Best", "Beste")}</em>` : ""}${k === ci ? ` <em class="pz-tag you">${this.L("You", "Jij")}</em>` : ""}</span><b class="pz-w">${Math.round(p.c[k].w)}%</b></div>`).join("");
    const why = (p.why && !/\bfewer\b/.test(p.why.h || "") && (whyLine(p.why.h, nl ? "nl" : "en") || "")) || (p.k === "setup" ? this.spotWhy(p, ci) : ""); // (a line that counts against the best move, "9 dots (3 fewer)", is no reason: left out)
    const fall = this.L(`From here the best move wins about ${Math.round(p.c[0].w)}% of the games, the next option ${Math.round(p.c[1]?.w ?? 0)}%.`, `Vanaf hier wint de beste zet ongeveer ${Math.round(p.c[0].w)}% van de spellen, de volgende optie ${Math.round(p.c[1]?.w ?? 0)}%.`);
    const st = P.streak(this.today());
    const tail = s.trainer ? `<p class="pz-session" data-pz-score><b>${esc(this.sessionLine())}</b></p>${this.trainerStatsHtml()}` : s.practice ? `<p class="dl-note">${this.L("Practice puzzles don't count for your streak.", "Oefenpuzzels tellen niet voor je reeks.")}</p>`
      : `${this.lb.lineHtml(s.day)}<p class="dl-streak-line">${SUN}<span><b>${st.cur}</b> ${this.L(st.cur === 1 ? "day in a row" : "days in a row", st.cur === 1 ? "dag op rij" : "dagen op rij")}</span></p><p class="dl-count" data-pz-count aria-live="off">${this.countdown()}</p>`;
    s.el.querySelector(".dl-col").innerHTML = `${this.headHtml(s.practice, s.day)}
      <section class="sh-card pz-card pz-rev">${this.metaHtml(p)}
        <h2 class="pz-task">${esc(this.task(p))}</h2>
        <div class="pz-verdict q-${GRADE_Q[g.cls]}" role="status"><b>${esc(this.L(...GRADE[g.cls]))}</b><small>${esc(sub)}</small></div>
        ${this.boardHtml(false)}
        <div class="pz-tops"><div class="pz-th"><span>${this.L("Option", "Optie")}</span><span>${this.L("Win chance", "Winkans")}</span></div>${rows}</div>
        <p class="pz-why"><b>${this.L("Why", "Waarom")}:</b> ${esc(why ? why + ". " : "")}${esc(fall)}</p></section>
      <section class="sh-card pz-next">${tail}
        ${s.trainer ? `<div class="dl-two"><button type="button" class="btn" data-pz-a="done">${this.L("Stop", "Stoppen")}</button><button type="button" class="btn primary" data-pz-a="next">${this.L("Next", "Volgende")}${CHEV}</button></div>` : `<div class="dl-two"><button type="button" class="btn" data-pz-a="practice">${this.L("Practice puzzle", "Oefenpuzzel")}</button><button type="button" class="btn primary" data-pz-a="done">${this.L("Done", "Klaar")}</button></div>`}</section>`;
    this.mountBoard(p, markers, false);
    s.el.scrollTop = 0;
  }
}
