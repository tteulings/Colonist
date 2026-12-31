// End-of-game statistics, part 2: what the player sees when the game is over.
//
//   1. the winning-move count — the winner's points counted ON the board (+1 per settlement, +2 per city,
//      the road network for Longest road, +2 at the chip for Largest army, +1 per VP card), ≤ 1.2 s
//   2. a short transition — you won: your portrait bounces in over a sunburst and a fast timelapse of the
//      game, confetti in the house colours; you lost: the winner's portrait slides in with a friendly nod
//   3. the recap (always on top): final scores, three one-line highlights, turns / time / your rank, and
//      below it "More stats": tabs Race · Dice · Cards · Maps · Moments, one chart per card, each card
//      titled with its takeaway; heat maps drawn on the real themed board (with a ▶ to watch them build up)
//   4. Replay (the whole game on the real board, calm beats, play/pause, prev/next turn, ½×–4×, a timeline with the
//      running win chance; v1.28) and Timelapse (2.5 s, the fast-forward)
// Sticky footer: Replay + Rematch (one tap). Reduced motion: no count, no timelapse, a plain fade.
// Colours: player colours only where a player is meant (house colours, --pN); everything else the theme ink
// at low contrast with ONE accent (the theme's primary teal); heat = one warm gold ramp (--gs-heat).
// Styles: themes/stats.css.
import { substituteHtml } from "./substitute.js";
import { landNow } from "./resources.js";
import { icon, dieSvg, motionReduced, avatarAnimOn } from "./themes/manager.js";
import { oicon } from "./ui-icons.js";
import * as MGR from "./themes/manager.js"; // namespace import: a stale cached manager.js without the v1.99.3 look helpers must not break this module
import { SEAT_PERSONAS } from "./themes/portraits.js";
const charOf = (seat) => MGR.charOf?.(seat) ?? seat, personaOf = (seat) => SEAT_PERSONAS[charOf(seat)];
import { TERRAIN_NAME } from "./themes/art-util.js";
import { RES, computeStats } from "./sim/index.js";
import { gameOdds } from "./replay-odds.js";
import { placesOf } from "./post-facts.js";

const NUMW = { 2: "twos", 3: "threes", 4: "fours", 5: "fives", 6: "sixes", 7: "sevens", 8: "eights", 9: "nines", 10: "tens", 11: "elevens", 12: "twelves" };
const NUM1 = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten", 11: "eleven", 12: "twelve" };
import { DICE_WAYS as PIPS } from "./sim/index.js";
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ord = (n) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
// v1.11 plain names (the keys stay): Points race · Dice · Cards · Where it paid (the heat maps) · Key moments
const TABS = [["race", "Points race"], ["dice", "Dice"], ["cards", "Cards"], ["maps", "Where it paid"], ["moments", "Key moments"]];
const HIST_IC = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4.5V8h3.5M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const FF_IC = `<svg class="ic" viewBox="0 0 20 16" aria-hidden="true"><path fill="currentColor" d="M1 2v12l8-6zM10 2v12l8-6z"/></svg>`;
const W = 300; // chart viewBox width
// v1.28 Replay pace: ms per beat at 1x (a roll; a build or robber move; a set-up settlement + road), the speeds, the remembered one
const RP_BEAT = { roll: 1100, move: 800, setup: 650 };
const RP_SPEEDS = [0.5, 1, 2, 4];
const RP_SPEED_KEY = "colonist.replaySpeed";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmtDur = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? "<1 min" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const nf = (x) => (Math.round(x * 10) / 10).toString();

/** Split the brooch (the persona's emblem disc, always at translate(-21 36)) off a portrait, so it can pop on its own. */
function splitBrooch(svg) {
  const at = svg.indexOf('<g transform="translate(-21 36)"');
  if (at < 0) return { body: svg, brooch: "" };
  let i = at, depth = 0;
  const re = /<\/?g\b[^>]*>/g;
  re.lastIndex = at;
  let m;
  while ((m = re.exec(svg))) {
    if (m[0].startsWith("</")) depth -= 1; else if (!m[0].endsWith("/>")) depth += 1;
    if (depth === 0) { i = re.lastIndex; break; }
  }
  const whole = svg.slice(at, i);
  const open = whole.indexOf(">") + 1;
  return { body: svg.slice(0, at) + svg.slice(i), brooch: `<g${whole.slice(2, open - 1).replace(/transform="translate\(-21 36\)"/, "")}>${whole.slice(open, -4)}</g>` };
}

export const StatsUiMixin = {
  // ── small helpers ────────────────────────────────────────────────────────────────────────────
  // "You" is the one person playing against bots; in pass & play (2+ people on one phone) everyone is named
  _stName(p) { return this._you(p) ? "You" : p.name; },
  /** The person whose view the recap takes ("you finished 2nd", "your luck"): none in pass & play. */
  _stMe() { return this.hotseat ? null : this._me(); },
  _stWinsText(w) { return this._you(w) ? "You win!" : `${w.name} wins${w.isHuman ? "!" : ""}`; },
  _stTurnWord() { return this.isRush() ? "roll" : "turn"; },

  /** Inline portrait (themed) with the head and the brooch as separate groups for the animations. */
  _stPortrait(pid, cls = "", size = 44) {
    let inner = "";
    const live = size >= 40 && avatarAnimOn(); // v1.91: the big portraits carry the animation rig (blink, breathing, win shine)
    try { inner = this.theme?.avatar ? this.theme.avatar(personaOf(pid), live) : ""; } catch (_) { inner = ""; }
    if (!inner) return `<span class="avatar pc-${pid} gs-por ${cls}" data-ch="${charOf(pid)}" style="--av:${size}px"><svg viewBox="-50 -50 100 100" aria-hidden="true"><use href="#av-${charOf(pid)}" x="-50" y="-50" width="100" height="100"/></svg></span>`;
    const { body, brooch } = splitBrooch(inner);
    return `<span class="avatar pc-${pid} gs-por${live ? " av-live" : ""} ${cls}" data-ch="${charOf(pid)}" style="--av:${size}px"><svg viewBox="-50 -50 100 100" aria-hidden="true"><g class="gs-head">${MGR.av3?.(charOf(pid)) || ""}${body}</g>${brooch ? `<g transform="translate(-21 36)"><g class="gs-brooch">${brooch}</g></g>` : ""}</svg></span>`;
  },

  _stTile(hexId) {
    const h = this.geometry.hexes[hexId];
    if (!h) return "a tile";
    if (h.resource === "sea") return "the sea";
    return `${(TERRAIN_NAME[h.resource] || h.resource).toLowerCase()}${h.number ? " " + h.number : ""}`;
  },

  _stCompute() {
    try { this._stSync(); return computeStats(this); } catch (e) { console.warn("stats failed", e); return null; }
  },

  // ── the flow ─────────────────────────────────────────────────────────────────────────────────
  /** opts.quiet (v1.28): a finished game that is opened again (Past games, a reload): the end screen at once, no count,
   *  no intro and no timelapse (it raced through the whole game, ~30 rolls a second, before the recap appeared). */
  showGameOverOverlay(opts = {}) {
    if (document.querySelector(".game-over-overlay")) return;
    this._dismissChipHint?.(); // v1.87: the first-game hint never sits on the end screen
    this.hideTradePanel();
    this.toggleBuildSheet?.(false);
    const st = this._stCompute();
    this._st = st;
    const reduced = motionReduced();
    // a tap during the count means "get on with it": straight to the recap, no transition
    const go = (skip = false) => { if (this.winner && !document.querySelector(".game-over-overlay")) this._stShowOverlay(st, reduced, skip); };
    // without the count the overlay comes straight away: a beat later (a microtask), so the caller can put the
    // review recording in place first (a past game sets _rv right after loading; the review card reads it)
    if (opts?.quiet || this._histView) { Promise.resolve().then(() => go(true)); return; }
    if (reduced || !st) { Promise.resolve().then(() => go()); return; }
    this._stCountOnBoard(go);
  },

  removeGameOverOverlay() {
    this._stCountDone?.();
    this._rpExit?.(true);
    document.querySelectorAll(".game-over-overlay, .gs-count, .gs-replay, .gs-seeback").forEach((el) => el.remove());
  },

  _stHost() { return (this.isMobileLayout ? this.app : document.querySelector(".board-panel")) || document.body; },

  /** 1. The winner's points counted on the board, ≤ 1.2 s; any tap skips. */
  _stCountOnBoard(done) {
    const p = this.winner, g = this.geometry;
    const cr = this.canvas.getBoundingClientRect();
    const at = (x, y) => { const s = this.worldToScreen(x, y); return { x: cr.left + s.x, y: cr.top + s.y }; };
    const chipEl = document.querySelector(`#playerStrip [data-seat="${p.id}"], #scoreboard [data-seat="${p.id}"]`);
    const chip = chipEl && chipEl.getBoundingClientRect().width ? chipEl.getBoundingClientRect() : { left: innerWidth / 2 - 30, top: 12, width: 60, height: 40 };
    const items = [];
    p.settlements.forEach((id) => items.push({ n: 1, ...at(g.nodes[id].x, g.nodes[id].y) }));
    p.cities.forEach((id) => items.push({ n: 2, ...at(g.nodes[id].x, g.nodes[id].y), city: true }));
    if (this.sea) Object.entries(this.sea.bonusNode || {}).forEach(([k, nid]) => { if (k.split(":")[0] === String(p.id) && g.nodes[nid]) items.push({ n: 2, ...at(g.nodes[nid].x, g.nodes[nid].y - g.hexSize * 0.35) }); });
    if (this.longestRoadHolder === p.id) {
      const edges = [...p.roads, ...(p.ships || [])].map((id) => g.edges[id]);
      const mid = edges[Math.floor(edges.length / 2)];
      if (mid) { const [a, b] = mid.nodes.map((n) => g.nodes[n]); items.push({ n: 2, ...at((a.x + b.x) / 2, (a.y + b.y) / 2), road: edges }); }
    }
    if (this.largestArmyHolder === p.id) items.push({ n: 2, x: chip.left + chip.width / 2, y: chip.top + chip.height + 14, ic: "largestArmy" });
    for (let k = 0; k < p.devVictoryPoints; k += 1) items.push({ n: 1, x: innerWidth / 2 + (k - (p.devVictoryPoints - 1) / 2) * 34, y: innerHeight - 120, ic: "vp" });
    const layer = document.createElement("div");
    layer.className = "gs-count tm";
    layer.setAttribute("aria-hidden", "true");
    let svg = "";
    const road = items.find((i) => i.road);
    if (road) {
      svg = `<svg class="gs-count-road" width="${innerWidth}" height="${innerHeight}">${road.road.map((e) => { const [a, b] = e.nodes.map((n) => at(g.nodes[n].x, g.nodes[n].y)); return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`; }).join("")}</svg>`;
    }
    const total = items.reduce((a, i) => a + i.n, 0);
    const base = Math.max(0, p.victoryPoints - total);
    layer.innerHTML = `${svg}<div class="gs-count-vp pc-${p.id}" style="left:${chip.left + chip.width - 6}px;top:${Math.max(4, chip.top - 6)}px"><b>${base}</b></div>`
      + items.map((it, i) => `<span class="gs-plus pc-${p.id}${it.city ? " big" : ""}" style="left:${it.x}px;top:${it.y}px;--d:${i * 70}ms">${it.ic ? icon(it.ic) : ""}+${it.n}</span>`).join("");
    document.body.appendChild(layer);
    if (road) layer.querySelector(".gs-count-road").style.setProperty("--d", `${items.indexOf(road) * 70}ms`);
    const vpEl = layer.querySelector(".gs-count-vp b");
    const timers = [];
    let run = base;
    items.forEach((it, i) => timers.push(window.setTimeout(() => { run += it.n; vpEl.textContent = run; vpEl.parentElement.classList.remove("tick"); void vpEl.offsetWidth; vpEl.parentElement.classList.add("tick"); }, i * 70 + 160)));
    let finished = false;
    const finish = (skip = false) => {
      if (finished) return;
      finished = true;
      this._stCountDone = null;
      timers.forEach((t) => window.clearTimeout(t));
      layer.classList.add("out");
      window.setTimeout(() => layer.remove(), 220);
      done(skip);
    };
    this._stCountDone = () => { finished = true; timers.forEach((t) => window.clearTimeout(t)); layer.remove(); this._stCountDone = null; };
    layer.addEventListener("pointerdown", () => finish(true));
    timers.push(window.setTimeout(() => finish(false), Math.min(1050, items.length * 70 + 520)));
    if (p.isHuman) this.sfx.victory();
  },

  /** 2 + 3: the overlay with its transition, then the recap. */
  /** v2.0.43 the recap's header (winner portrait, who won, points and turn) and its three boxes (turns, minutes, your place): the end screen and the review's Spel tab share them */
  _stRecapParts(st) {
    const winner = this.winner;
    const human = this._stMe();
    // the game's winner is always 1st (it won by the game's rule: reaching the target on its own turn / the turn limit); then by points
    const ranked = [winner, ...this.players.filter((p) => p !== winner).sort((a, b) => b.victoryPoints - a.victoryPoints)];
    const PL = placesOf(ranked.map((p) => p.id), (q) => this.players[q].victoryPoints); // equal points share a place (tied 3rd), the same rule as the post-game screens
    const rank = human ? PL[human.id].place : 0, rankTied = human && PL[human.id].tie > 1;
    const turns = this.isRush() ? `${this.rush?.rollNo ?? st?.N ?? 0}` : `${this.turn}`;
    const rhead = `<div class="gs-rhead">${this._stPortrait(winner.id, "gs-win-por av-win", 52)}<div><h3>${this._stWinsText(winner)}</h3>
            <p class="lead">${winner.isHuman || !human ? `${winner.victoryPoints} points${this.isRush() ? "" : ` on turn ${this.turn}`}` : `You finished ${ord(rank)}`}${rankTied && !winner.isHuman ? `<small class="gs-tie">, tied</small>` : ""}</p>${this.settings?.board === "double" ? `<p class="gs-modeln">${this.isRush() ? "Rush · " : ""}Roar Special · ${this.winPoints} pt</p>` : this.settings?.board === "fog" ? `<p class="gs-modeln">Fog · ${this.winPoints} pt</p>` : ""}</div></div>`; // w51 the mode under the place line (w81 Fog)
    const ov = `<div class="gs-ov"><span><b>${turns}</b>${this.isRush() ? "rolls" : "turns"}</span><span><b>${fmtDur(st?.ms || 0)}</b>played</span>${human ? `<span><b>${rank ? ord(rank) : "—"}${rankTied ? `<small class="gs-tie">tied</small>` : ""}</b>your rank</span>` : `<span><b>${this.players.length}</b>players</span>`}</div>`;
    return { winner, human, ranked, PL, rank, rankTied, turns, rhead, ov };
  },
  _stShowOverlay(st, reduced, skipIntro = false) {
    const { winner, human, ranked, PL, rank, rankTied, rhead, ov } = this._stRecapParts(st);
    const overlay = document.createElement("div");
    overlay.className = "game-over-overlay tm gs-over";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Game over");
    const hl = st ? this._stHighlights(st) : [];
    overlay.innerHTML = `
      <div class="gs-top"><button type="button" class="gs-homebtn" data-gsback aria-label="Home"><svg class="ic" viewBox="0 0 100 100" aria-hidden="true"><use href="#kt-logo-s" width="100" height="100"/></svg><span>Home</span></button></div>
      <div class="gs-scroll">
        <section class="gs-recap over-panel" aria-label="Recap">
          ${rhead}
          <div class="podium gs-rank">${ranked.map((p, k) => `<div class="r${p === winner ? " win" : ""}" data-pid="${p.id}"><span class="pl">${PL[p.id].place}</span>${this._stPortrait(p.id, p === winner ? "gs-emb" : "", 30)}<span class="nmc"><span class="pname">${this._stName(p)}</span></span><span class="s">${p.victoryPoints}</span></div>`).join("")}</div>
          ${ov}
        ${substituteHtml(this)}</section>
        <section class="gs-look gs-card" aria-label="Look back">
          <div class="gs-lh">Look back</div>
          <div class="gs-rbtns gs-tiles">${st && st.N > 2 && !reduced ? `<button type="button" class="gs-tile" data-timelapse>${FF_IC}<b>Timelapse</b><small>a fast-forward</small></button>` : ""}<button type="button" class="gs-tile" data-see>${icon("fit")}<b>Final board</b><small>see the map</small></button><button type="button" class="gs-tile" data-pastgames>${HIST_IC}<b>Past games</b><small>all saved games</small></button></div>
          <button type="button" class="gs-link" data-change>${icon("settings")}Change settings for a new game</button>
        </section>
        ${hl.length ? `<details class="gs-card gs-hlc" aria-label="Highlights"><summary><h2>Highlights</h2><small>${hl.length}</small></summary><ul class="gs-hl">${hl.map((h) => `<li>${icon(h.ic)}<span>${h.text}</span></li>`).join("")}</ul></details>` : ""}
        ${st ? `<h4 class="gs-more"><span>Game stats</span></h4>
        <div class="gs-tabs" role="tablist">${TABS.map(([k, l], i) => `<button type="button" role="tab" class="gs-tab${i ? "" : " on"}" data-tab="${k}" aria-selected="${i ? "false" : "true"}">${l}</button>`).join("")}</div>
        <div class="gs-pane" role="tabpanel"></div>` : ""}
      </div>
      <div class="gs-foot">
        ${st && st.N > 0 ? `<button type="button" class="btn gs-replay-btn" data-replay><svg class="gs-tri" viewBox="0 0 14 16" aria-hidden="true"><path d="M1 1.2v13.6c0 .8.9 1.3 1.6.8l10.2-6.8c.6-.4.6-1.2 0-1.6L2.6.4C1.9-.1 1 .4 1 1.2z"/></svg>Replay</button>` : ""}
        <button type="button" class="btn primary game-over-btn rematch-btn" id="newGameBtn" data-rematch>Rematch<small>same settings</small></button>
      </div>`;
    this._stHost().appendChild(overlay);
    this._stOverlay = overlay;
    overlay.querySelector("[data-rematch]").addEventListener("click", () => { this.removeGameOverOverlay(); this.stopAutoplay(); this.startNewGame({ ...this.settings }); });
    overlay.querySelector("[data-change]").addEventListener("click", () => { this.removeGameOverOverlay(); this.stopAutoplay(); this._showDifficultyModal(); });
    overlay.querySelector("[data-gsback]").addEventListener("click", () => this._stLeave()); // v1.26 the way out, top left
    overlay.querySelector("[data-see]").addEventListener("click", () => this._stSeeBoard(overlay));
    overlay.querySelector("[data-pastgames]").addEventListener("click", () => { if (this._histView) this.histExit?.(); else { this._histEndOpen = true; this.histOpen?.(); } });
    overlay.querySelector("[data-replay]")?.addEventListener("click", () => this._rpStart("replay"));
    overlay.querySelector("[data-timelapse]")?.addEventListener("click", () => this._rpStart("timelapse"));
    overlay.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => this._stTab(b.dataset.tab)));
    if (st) this._stTab("race", true);
    if (skipIntro) this._stAnimateIn(overlay.querySelector(".gs-pane"));
    else this._stIntro(overlay, st, reduced, rank);
  },

  /** v1.26 Leave the end screen (top-left button, Back): a past game goes back to the list, a game just played to Home. */
  _stLeave() {
    if (this._histView) { this.histExit?.(); return; }
    this.removeGameOverOverlay();
    this.stopAutoplay?.();
    this.goHome();
  },

  /** v1.11 Final board: the results hide (they are not thrown away) and a "Results" pill brings them back. */
  _stSeeBoard(overlay) {
    overlay.hidden = true;
    this.render();
    document.querySelector(".gs-seeback")?.remove();
    const b = document.createElement("button");
    b.type = "button"; b.className = "gs-seeback"; b.setAttribute("aria-label", "Back to the results");
    b.innerHTML = `<svg class="ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Results`;
    b.addEventListener("click", () => { b.remove(); if (overlay.isConnected) { overlay.hidden = false; this.render(); } });
    this._stHost().appendChild(b);
  },

  _stHighlights(st) {
    const out = [];
    const w = this.players[st.winner], human = this._stMe();
    out.push({ ic: "vp", text: this._stLeadText(st) });
    if (human) {
      const ph = st.pHex[human.id];
      const best = ph.indexOf(Math.max(...ph));
      if (ph[best] > 0) out.push({ ic: "settlement", text: `Your best tile: ${this._stTile(best)} · ${ph[best]} card${ph[best] === 1 ? "" : "s"}` });
    } else if (w) out.push({ ic: "cards", text: `${w.name} collected ${st.prodTot[w.id]} card${st.prodTot[w.id] === 1 ? "" : "s"}` });
    if (st.N) out.push({ ic: "dice", text: this._stDiceText(st) });
    return out.slice(0, 3);
  },

  _stLeadText(st) {
    const w = this.players[st.winner];
    const nm = this._stName(w);
    if (st.N <= 1 || st.leadFrom <= 1) return `${nm} led from start to finish`;
    if (st.leadFrom >= st.N) return `${nm} took the lead at the very end`;
    return `${nm} led from ${this._stTurnWord()} ${st.turnOf[st.leadFrom]}`;
  },

  _stDiceText(st) {
    const d = st.diceDev, c = st.dice[d.k];
    return d.d >= 0 ? `${cap(NUMW[d.k])} came ${c}×, expected ${Math.round(d.e)}` : (c === 0 ? `No ${NUM1[d.k]} at all, expected ${Math.round(d.e)}` : `Only ${c} ${c === 1 ? NUM1[d.k] : NUMW[d.k]}, expected ${Math.round(d.e)}`);
  },

  /** The transition: you won → bounce + sunburst + confetti over the timelapse; you lost → kind slide-in. */
  _stIntro(overlay, st, reduced, rank) {
    const winner = this.winner, human = this._stMe();
    const won = !!winner.isHuman; // a person won (pass & play: celebrated under their name)
    const intro = document.createElement("div");
    intro.className = `gs-intro ${won ? "win" : "lose"}${reduced ? " reduced" : ""}`;
    const rays = Array.from({ length: 16 }, (_, k) => { const a0 = k * Math.PI / 8 - 0.09, a1 = k * Math.PI / 8 + 0.09; return `<path d="M0,0 L${210 * Math.cos(a0)},${210 * Math.sin(a0)} A210,210 0 0 1 ${210 * Math.cos(a1)},${210 * Math.sin(a1)}Z"/>`; }).join("");
    intro.innerHTML = `${st && !reduced ? `<canvas class="gs-tl-bg"></canvas>` : ""}<div class="gs-intro-dim"></div>
      ${won ? `<svg class="gs-rays" viewBox="-210 -210 420 420" aria-hidden="true"><defs><radialGradient id="stRayG"><stop offset=".15" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="stRayM"><circle r="210" fill="url(#stRayG)"/></mask></defs><g mask="url(#stRayM)">${rays}</g></svg><div class="gs-confetti"></div>
        <div class="gs-hero">${this._stPortrait(winner.id, "gs-hero-por av-win", 150)}</div><h2>${this._stWinsText(winner)}</h2><div class="gs-vpn"><b>0</b> <span class="gs-vpn-u">points</span></div>`
        : `<div class="gs-lose-card">${this._stPortrait(winner.id, "gs-nod", 96)}<h2>${winner.name} wins</h2><p>${human ? `Well played · you finished ${ord(rank)}` : `${winner.victoryPoints} points`}</p>${human ? this._stPortrait(human.id, "gs-shrug", 40) : ""}</div>`}
      <div class="gs-skip">tap to continue</div>`;
    overlay.appendChild(intro);
    overlay.classList.add("intro");
    const dur = reduced ? 1100 : won ? 2600 : 1600; // v1.86 r7: the winner's confetti needs its time
    let tl = null;
    if (st && !reduced) {
      const cv = intro.querySelector(".gs-tl-bg");
      tl = this._rpTimelapse(cv, Math.min(dur, 2400), null);
    }
    if (won && !reduced) {
      const b = intro.querySelector(".gs-vpn b"), u = intro.querySelector(".gs-vpn-u");
      const t0 = performance.now(), target = winner.victoryPoints;
      const tick = () => { const k = Math.min(1, (performance.now() - t0 - 350) / 900); const n = Math.max(0, Math.round(target * Math.max(0, k))); b.textContent = n; if (u) u.textContent = n === 1 ? "point" : "points"; if (k < 1 && intro.isConnected) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      this._stConfetti(intro.querySelector(".gs-confetti"));
    } else if (won) { intro.querySelector(".gs-vpn b").textContent = winner.victoryPoints; if (winner.victoryPoints === 1) intro.querySelector(".gs-vpn-u").textContent = "point"; }
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      tl?.stop();
      intro.classList.add("out");
      overlay.classList.remove("intro");
      // v0.96: the intro layer (the "X wins" card) is removed as soon as it has faded, never left half-faded behind the recap
      intro.addEventListener("transitionend", () => intro.remove(), { once: true });
      window.setTimeout(() => intro.remove(), reduced ? 250 : 380);
      this._stAnimateIn(overlay.querySelector(".gs-pane"));
    };
    intro.addEventListener("pointerdown", end);
    window.setTimeout(end, dur);
  },

  _stConfetti(box) {
    if (!box) return;
    const cs = getComputedStyle(document.documentElement);
    const cols = this.players.map((p) => cs.getPropertyValue(`--p${p.id}`).trim() || "#D9714E");
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // v1.86 r7: three origins, 120 pieces: a rain from the top and a cannon from each lower corner that throws up and across, then falls
    const W = innerWidth, H = innerHeight;
    for (let i = 0; i < 120; i += 1) {
      const el = document.createElement("i");
      const kind = i % 3; // 0 rain, 1 left cannon, 2 right cannon
      const x0 = kind === 0 ? rnd() * W : kind === 1 ? -6 : W + 6, y0 = kind === 0 ? -20 : H * (0.62 + rnd() * 0.12);
      el.style.left = "0px"; el.style.top = "0px";
      el.style.background = cols[i % cols.length];
      if (i % 4 === 0) el.style.borderRadius = "50%";
      box.appendChild(el);
      const rot = 240 + rnd() * 600, dir = kind === 1 ? 1 : -1;
      const fall = kind === 0 ? H * (0.8 + rnd() * 0.25) : H * (0.95 + rnd() * 0.15);
      const frames = kind === 0
        ? [{ transform: `translate(${x0}px,${y0}px) rotate(0)`, opacity: 1 }, { transform: `translate(${x0 + (rnd() - 0.5) * 140}px,${fall}px) rotate(${rot}deg)`, opacity: 0.15 }]
        : (() => { const up = H * (0.22 + rnd() * 0.3), reach = W * (0.25 + rnd() * 0.5); return [
            { transform: `translate(${x0}px,${y0}px) rotate(0)`, opacity: 1 },
            { transform: `translate(${x0 + dir * reach * 0.55}px,${y0 - up}px) rotate(${rot * 0.45}deg)`, opacity: 1, offset: 0.38 },
            { transform: `translate(${x0 + dir * reach}px,${fall}px) rotate(${rot}deg)`, opacity: 0.15 }]; })();
      el.animate(frames, { duration: (kind === 0 ? 1700 : 2100) + rnd() * 700, delay: (kind === 0 ? 120 : 60) + rnd() * 520, easing: "cubic-bezier(.3,.1,.6,1)", fill: "both" });
    }
  },

  // ── tabs and cards ───────────────────────────────────────────────────────────────────────────
  /** v2.0.43 the review's Spel tab: "More about this game" (Timelapse, Final board, Game stats; the Past games tile is gone: Back goes to the list) */
  _stGameMoreHtml() {
    const st = this._st, reduced = motionReduced();
    return `<section class="rv-card gs-look gs-card gm-more" aria-label="More about this game"><div class="gs-lh">More about this game</div>
      <div class="gs-rbtns gs-tiles">${st && st.N > 2 && !reduced ? `<button type="button" class="gs-tile" data-gmtl>${FF_IC}<b>Timelapse</b><small>a fast-forward</small></button>` : ""}<button type="button" class="gs-tile" data-gmsee>${icon("fit")}<b>Final board</b><small>see the map</small></button>${st ? `<button type="button" class="gs-tile" data-gmstats>${HIST_IC}<b>Game stats</b><small>points race, dice, cards</small></button>` : ""}</div>
      <button type="button" class="gs-link" data-gmchange>${icon("settings")}Change settings for a new game</button></section>`;
  },
  /** v2.0.43 the Spel tab's sticky bar: Replay and Rematch (the end screen's own buttons) */
  _stGameFootHtml() {
    const st = this._st;
    return `<div class="gs-foot gm-foot">${st && st.N > 0 ? `<button type="button" class="btn gs-replay-btn" data-gmreplay><svg class="gs-tri" viewBox="0 0 14 16" aria-hidden="true"><path d="M1 1.2v13.6c0 .8.9 1.3 1.6.8l10.2-6.8c.6-.4.6-1.2 0-1.6L2.6.4C1.9-.1 1 .4 1 1.2z"/></svg>Replay</button>` : ""}<button type="button" class="btn primary game-over-btn rematch-btn" data-gmrematch>Rematch<small>${this._histView ? "same settings as this game" : "same settings"}</small></button></div>`;
  },
  /** v2.0.43 the Game stats page (over the review): the end screen's stats tabs */
  _stStatsTabsHtml() {
    return `<div class="gs-tabs" role="tablist">${TABS.map(([k, l], i) => `<button type="button" role="tab" class="gs-tab${i ? "" : " on"}" data-tab="${k}" aria-selected="${i ? "false" : "true"}">${l}</button>`).join("")}</div><div class="gs-pane" role="tabpanel"></div>`;
  },

  _stTab(key, silent = false, root = null) {
    const ov = root || this._stOverlay, st = this._st;
    if (!ov || !st) return;
    ov.querySelectorAll("[data-tab]").forEach((b) => { const on = b.dataset.tab === key; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    const pane = ov.querySelector(".gs-pane");
    this._stMapStop?.();
    const cards = {
      race: () => [this._stCardRace(st), this._stCardSources(st)],
      dice: () => [this._stCardDice(st), this._stCardStrip(st)],
      cards: () => [this._stCardRes(st), this._stCardRobbed(st), this._stCardTrades(st)],
      maps: () => [this._stCardMap(st, "prod"), this._stCardMap(st, "income"), this._stCardMap(st, "robber")],
      moments: () => [this._stCardMoments(st)],
    }[key]();
    pane.dataset.tab = key;
    pane.innerHTML = cards.join("");
    if (key === "maps") this._stMapsInit(pane, st);
    if (!silent) this._stAnimateIn(pane);
  },

  _stAnimateIn(pane) {
    if (!pane) return;
    pane.classList.remove("gs-in");
    void pane.offsetWidth;
    pane.classList.add("gs-in");
  },

  _stCard(id, title, sub, body, extra = "") {
    return `<article class="gs-card" data-card="${id}"${extra}><h2>${title}</h2>${sub ? `<div class="gs-sub">${sub}</div>` : ""}${body}</article>`;
  },

  /** VP over time: one line per player in the house colours, award moments marked. */
  _stCardRace(st) {
    const H = 150, N = Math.max(1, st.N);
    const maxV = Math.max(this.winPoints, ...st.vp[st.N]);
    const x = (s) => 6 + (s * (W - 30)) / N, y = (v) => H - 18 - (v * (H - 30)) / maxV;
    const path = (pid) => { let d = `M${x(0)},${y(st.vp[0][pid])}`; for (let s = 1; s <= st.N; s += 1) d += `H${x(s).toFixed(1)}V${y(st.vp[s][pid]).toFixed(1)}`; return d; };
    const order = this.players.map((p) => p.id).filter((i) => i !== st.winner).concat([st.winner]);
    const grid = [0, Math.round(this.winPoints / 2), this.winPoints].map((v) => `<line class="gs-grid${v === this.winPoints ? " goal" : ""}" x1="6" x2="${W - 24}" y1="${y(v)}" y2="${y(v)}"/><text class="gs-ax" x="${W - 2}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`).join("");
    const marks = st.awards.filter((a) => a.pid >= 0).map((a) => `<g class="gs-award pc-${a.pid}" transform="translate(${x(a.s).toFixed(1)} ${y(st.vp[a.s][a.pid]).toFixed(1)})"><circle r="8"/><svg x="-6" y="-6" width="12" height="12" viewBox="-50 -50 100 100"><use href="#ic-${a.kind === "A" ? "largestArmy" : "longestRoad"}" x="-50" y="-50" width="100" height="100"/></svg></g>`).join("");
    const lines = order.map((pid) => `<path class="gs-line pc-${pid}${pid === st.winner ? " win" : ""}" pathLength="1" d="${path(pid)}"/>`).join("");
    const end = this.isRush() ? `roll ${st.N}` : `turn ${st.turnOf[st.N]}`;
    const body = `<svg class="gs-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Points over time">${grid}${lines}${marks}<text class="gs-ax" x="6" y="${H - 3}">${this.isRush() ? "roll 1" : "turn 1"}</text><text class="gs-ax" x="${W - 24}" y="${H - 3}" text-anchor="end">${end}</text></svg>
      <div class="gs-legend">${this.players.map((p) => `<span class="pc-${p.id}"><i></i>${this._stName(p)}</span>`).join("")}</div>`;
    return this._stCard("race", this._stLeadText(st), "Points over time", body);
  },

  /** Where the points came from (final): adds up to every player's score. */
  _stCardSources(st) {
    const parts = [["settlements", "settlement", "Settlements"], ["cities", "city", "Cities"], ["road", "longestRoad", this.sea ? "Longest trade route" : "Longest road"], ["army", "largestArmy", "Largest army"], ["cards", "vp", "Point cards"], ["islands", "settlement", "Islands"]];
    const used = parts.filter(([k]) => st.sources.some((s) => s[k] > 0));
    const maxV = Math.max(...st.sources.map((s) => s.total), 1);
    const ranked = [...this.players].sort((a, b) => b.victoryPoints - a.victoryPoints);
    const rows = ranked.map((p) => {
      const s = st.sources[p.id];
      let acc = 0;
      const segs = used.map(([k], i) => { const v = s[k]; if (!v) return ""; const seg = `<rect class="gs-seg s${i} k-${k}" x="${(acc / maxV) * 100}%" width="calc(${(v / maxV) * 100}% - 2px)" height="16" rx="4"/>`; acc += v; return seg; }).join("");
      return `<div class="gs-row" data-pid="${p.id}" data-sum="${s.total}" data-vp="${p.victoryPoints}">${this._stPortrait(p.id, "", 26)}<svg class="gs-bar" height="16">${segs}</svg><b>${s.total}</b></div>`;
    }).join("");
    const w = st.sources[st.winner], wn = this._stName(this.players[st.winner]);
    const top = used.reduce((b, [k, , l]) => (w[k] > (b?.v || 0) ? { k, l, v: w[k] } : b), null);
    const title = top ? `${top.l} gave ${wn === "You" ? "you" : wn} ${top.v} of ${w.total} points` : "Where the points came from";
    const legend = `<div class="gs-legend neutral">${used.map(([k, , l], i) => `<span><i class="s${i} k-${k}"></i>${l}</span>`).join("")}</div>`;
    return this._stCard("sources", title, "Points by source", `<div class="gs-rows">${rows}</div>${legend}`);
  },

  /** Dice histogram with the expected curve; the bar the title talks about carries the accent. */
  _stCardDice(st) {
    const H = 132, n = st.N, bw = (W - 8) / 11;
    const exp = (k) => (n * PIPS[k]) / 36;
    const maxC = Math.max(1, ...Object.values(st.dice), exp(7));
    const ys = (v) => (v * (H - 32)) / maxC;
    let bars = "";
    for (let k = 2; k <= 12; k += 1) {
      const xx = 4 + (k - 2) * bw, c = st.dice[k] || 0;
      bars += `<g class="gs-dbar${k === st.diceDev.k ? " hi" : ""}" style="--i:${k - 2}"><rect x="${(xx + 3).toFixed(1)}" y="${(H - 18 - ys(c)).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${Math.max(0.5, ys(c)).toFixed(1)}" rx="4"/><text class="gs-ax n" x="${(xx + bw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${k}</text>${c ? `<text class="gs-ax c" x="${(xx + bw / 2).toFixed(1)}" y="${(H - 22 - ys(c)).toFixed(1)}" text-anchor="middle">${c}</text>` : ""}</g>`;
    }
    const pts = [];
    // v0.82 "stepped, not a pyramid": a flat step at each number's expected count across its bar's slot,
    // joined by vertical risers at the slot edges (no sloped segments)
    for (let k = 2; k <= 12; k += 1) { const yk = (H - 18 - ys(exp(k))).toFixed(1); pts.push(`${(4 + (k - 2) * bw).toFixed(1)},${yk}`, `${(4 + (k - 1) * bw).toFixed(1)},${yk}`); }
    const human = this._stMe();
    const luck = human && st.expected[human.id] > 0.5 ? Math.round(st.luck[human.id] * 100) : null;
    const sub = `Rolls vs expected (dashed line)${luck != null ? ` <span class="gs-tag">Your luck ${luck >= 0 ? "+" : "−"}${Math.abs(luck)}%</span>` : ""}`;
    const body = `<svg class="gs-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dice rolls">${bars}<polyline class="gs-exp" points="${pts.join(" ")}"/></svg>`;
    return this._stCard("dice", this._stDiceText(st), sub, body, ` data-rolls="${n}"`);
  },

  /** Every roll, turn by turn: streaks and droughts. */
  _stCardStrip(st) {
    const cols = st.strip, C = Math.max(1, cols.length), lw = 16, cw = (W - lw) / C, ch = 10, H = 11 * ch + 14;
    let cells = "";
    const maxC = Math.max(1, ...cols.flatMap((c) => Object.values(c.n)));
    for (let k = 2; k <= 12; k += 1) {
      cells += `<text class="gs-ax" x="${lw - 4}" y="${(k - 2) * ch + 8}" text-anchor="end">${k}</text>`;
      cols.forEach((c, i) => { const v = c.n[k] || 0; cells += `<rect class="gs-cell${v ? " on" : ""}" x="${(lw + i * cw).toFixed(1)}" y="${(k - 2) * ch}" width="${Math.max(1, cw - 1.2).toFixed(1)}" height="${ch - 1.2}" rx="2"${v ? ` style="opacity:${(0.28 + (0.72 * v) / maxC).toFixed(2)}"` : ""}/>`; });
    }
    const unit = this.isRush() ? "rolls" : "turns";
    const d = st.drought;
    let title;
    if (d && d.len >= 4) {
      cells += `<rect class="gs-mark" x="${(lw + d.start * cw - 1).toFixed(1)}" y="${(d.k - 2) * ch - 1}" width="${((d.end - d.start + 1) * cw + 0.8).toFixed(1)}" height="${ch + 0.8}" rx="3"/>`;
      title = `No ${d.k} for ${d.len * (st.stripUnit || 1)} ${unit}`;
    } else {
      let hot = { k: 8, v: 0, c: 0 };
      cols.forEach((c) => Object.entries(c.n).forEach(([k, v]) => { if (v > hot.v) hot = { k: +k, v, c: c.c }; }));
      title = hot.v > 1 ? `${cap(NUMW[hot.k])} came ${hot.v}× in ${this.isRush() ? "a row of rolls" : `turn ${hot.c}`}` : "The dice spread out evenly";
    }
    cells += `<text class="gs-ax" x="${lw}" y="${H - 1}">${this.isRush() ? "first roll" : "turn 1"}</text><text class="gs-ax" x="${W}" y="${H - 1}" text-anchor="end">${this.isRush() ? "last roll" : `turn ${cols[cols.length - 1]?.c ?? ""}`}</text>`;
    return this._stCard("strip", title, `Every roll, ${this.isRush() ? "roll" : "turn"} by ${this.isRush() ? "roll" : "turn"}`, `<svg class="gs-chart gs-strip" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rolls over time">${cells}</svg>`);
  },

  _stResCol() {
    const P = this.theme?.palette || {};
    const pick = (a, fb) => (Array.isArray(a) ? a[0] : a) || fb;
    return { wood: pick(P.forest, "#4F8A3A"), brick: pick(P.terra, "#C8643B"), sheep: pick(P.pasture, "#9CC95B"), wheat: pick(P.wheat, "#E8B33A"), ore: pick(P.slate, "#8C9AAE") };
  },

  /** Resources from the dice, stacked by resource. */
  _stCardRes(st) {
    const col = this._stResCol();
    const maxV = Math.max(1, ...st.prodTot);
    const ranked = [...this.players].sort((a, b) => st.prodTot[b.id] - st.prodTot[a.id]);
    const rows = ranked.map((p) => {
      let acc = 0;
      const segs = RES.map((r, ri) => { const v = st.prod[p.id][ri]; if (!v) return ""; const s = `<rect class="gs-seg" x="${(acc / maxV) * 100}%" width="calc(${(v / maxV) * 100}% - 1.5px)" height="16" rx="3" style="fill:${col[r]}"/>`; acc += v; return s; }).join("");
      return `<div class="gs-row" data-pid="${p.id}" data-total="${st.prodTot[p.id]}">${this._stPortrait(p.id, "", 26)}<svg class="gs-bar" height="16">${segs}</svg><b>${st.prodTot[p.id]}</b></div>`;
    }).join("");
    const top = ranked[0];
    const legend = `<div class="gs-legend res">${RES.map((r) => `<span>${icon(r)}</span>`).join("")}</div>`;
    const title = st.prodTot[top.id] ? `${this._stName(top)} earned the most: ${st.prodTot[top.id]} card${st.prodTot[top.id] === 1 ? "" : "s"}` : "Nobody earned cards from the dice";
    return this._stCard("res", title, "Cards from the dice", `<div class="gs-rows">${rows}</div>${legend}`);
  },

  /** Robber, discards, Monopoly: what each player lost (left) and took (right). */
  _stCardRobbed(st) {
    const lost = this.players.map((p) => st.stolenFrom[p.id] + st.discarded[p.id] + st.monoLost[p.id]);
    const took = this.players.map((p) => st.stole[p.id] + st.monoGot[p.id]);
    const maxV = Math.max(1, ...lost, ...took);
    const rows = this.players.map((p) => `<div class="gs-row dv" data-pid="${p.id}">${this._stPortrait(p.id, "", 26)}<span class="gs-num l">${lost[p.id] || ""}</span><svg class="gs-bar" height="16"><rect class="gs-seg lost" x="${50 - (lost[p.id] / maxV) * 50}%" width="${(lost[p.id] / maxV) * 50}%" height="16" rx="3"/><rect class="gs-seg took" x="50%" width="${(took[p.id] / maxV) * 50}%" height="16" rx="3"/><line class="gs-axis" x1="50%" x2="50%" y1="0" y2="16"/></svg><span class="gs-num r">${took[p.id] || ""}</span></div>`).join("");
    const worst = lost.indexOf(Math.max(...lost));
    const title = lost[worst] ? `${this._stName(this.players[worst])} lost the most: ${lost[worst]} card${lost[worst] === 1 ? "" : "s"}` : "Nobody lost a card";
    return this._stCard("robbed", title, `<span class="gs-key lost"></span>stolen, discarded <span class="gs-key took"></span>taken`, `<div class="gs-rows">${rows}</div>`);
  },

  _stCardTrades(st) {
    const tot = this.players.map((p) => st.bankTrades[p.id] + st.playerTrades[p.id]);
    const maxV = Math.max(1, ...tot);
    const rows = this.players.map((p) => `<div class="gs-row" data-pid="${p.id}">${this._stPortrait(p.id, "", 26)}<svg class="gs-bar" height="16">${st.bankTrades[p.id] ? `<rect class="gs-seg bank" width="calc(${(st.bankTrades[p.id] / maxV) * 100}% - 1.5px)" height="16" rx="3"/>` : ""}${st.playerTrades[p.id] ? `<rect class="gs-seg ply" x="${(st.bankTrades[p.id] / maxV) * 100}%" width="${(st.playerTrades[p.id] / maxV) * 100}%" height="16" rx="3"/>` : ""}</svg><b>${tot[p.id]}</b></div>`).join("");
    const top = tot.indexOf(Math.max(...tot));
    const title = tot[top] ? `${this._stName(this.players[top])} traded most: ${tot[top]} trades` : "No trades this game";
    return this._stCard("trades", title, `<span class="gs-key bank"></span>bank &amp; harbours <span class="gs-key ply"></span>players`, `<div class="gs-rows">${rows}</div>`);
  },

  _stCardMoments(st) {
    const tw = this._stTurnWord();
    const P = (i) => this.players[i];
    const rows = [];
    const sw = st.swing;
    if (sw.d > 0) rows.push({ ic: "vp", text: `${this._stName(P(sw.pid))} +${sw.d} point${sw.d > 1 ? "s" : ""} in ${tw} ${st.turnOf[sw.s]}` });
    if (sw.d >= 2 || !st.leadChanges) rows.push({ ic: "dice", text: st.leadChanges ? `The lead changed hands ${st.leadChanges}×` : "One leader all game" }); // (otherwise it is the card title)
    const lr = st.awards.filter((a) => a.kind === "L");
    if (lr.length) { const last = lr[lr.length - 1]; rows.push({ ic: "longestRoad", text: `${this.sea ? "Longest trade route" : "Longest road"}: ${lr.length > 1 ? `${lr.length} changes, ` : ""}${last.pid >= 0 ? `${this._stName(P(last.pid))} from ${tw} ${st.turnOf[last.s]}` : "nobody at the end"}` }); }
    const la = st.awards.filter((a) => a.kind === "A");
    if (la.length) { const last = la[la.length - 1]; rows.push({ ic: "largestArmy", text: `Largest army: ${last.pid >= 0 ? `${this._stName(P(last.pid))} from ${tw} ${st.turnOf[last.s]}` : "nobody at the end"}` }); }
    const rt = st.robberTurns, rb = rt.indexOf(Math.max(...rt));
    if (rt[rb] > 0) rows.push({ ic: "robber", text: `The robber sat on ${this._stTile(rb)} for ${rt[rb]} ${tw}${rt[rb] === 1 ? "" : "s"}${st.hexBlocked[rb] ? `, blocking ${st.hexBlocked[rb]} card${st.hexBlocked[rb] === 1 ? "" : "s"}` : ""}` });
    const builds = this.players.map((p) => { const b = st.built[p.id]; return b.road + b.settlement + b.city + b.ship; });
    const bb = builds.indexOf(Math.max(...builds));
    if (builds[bb]) rows.push({ ic: "build", text: `${this._stName(P(bb))} built the most: ${builds[bb]} pieces` });
    const dv = this.players.map((p) => st.devBought[p.id]); const db = dv.indexOf(Math.max(...dv));
    if (dv[db]) rows.push({ ic: "devcard", text: `${this._stName(P(db))} bought ${dv[db]} development card${dv[db] > 1 ? "s" : ""}` });
    const title = sw.d >= 2 ? `Biggest jump: ${this._stName(P(sw.pid))} +${sw.d} in one ${tw}` : st.leadChanges ? `The lead changed hands ${st.leadChanges}×` : `${this._stName(P(st.winner))} led all game`;
    return this._stCard("moments", title, "", `<ul class="gs-moments">${rows.map((r, i) => `<li style="--i:${i}">${icon(r.ic)}<span>${r.text}</span></li>`).join("")}</ul>`);
  },

  // ── heat maps on the real board ─────────────────────────────────────────────────────────────
  _stCardMap(st, kind) {
    const human = this._stMe() || this.winner || this.players[0];
    const chips = kind === "income" ? `<div class="gs-pchips">${this.players.map((p) => `<button type="button" class="gs-pchip pc-${p.id}${p === human ? " on" : ""}" data-pid="${p.id}">${this._stName(p)}</button>`).join("")}</div>` : "";
    const sub = { prod: "Cards each tile paid out · tap a tile", income: "Which tiles paid whom", robber: `${this.sea ? "Robber and pirate" : "Robber"}: ${this._stTurnWord()}s per tile` }[kind];
    return this._stCard(`map-${kind}`, "", sub, `${chips}<div class="gs-map" data-map="${kind}"${kind === "income" ? ` data-pid="${human.id}"` : ""}><canvas></canvas><div class="gs-best" hidden></div><div class="gs-tip" hidden></div>${st.N > 1 && !motionReduced() ? `<button type="button" class="gs-play" aria-label="Watch it build up">${icon("dice")}<span>▶</span></button>` : ""}</div>`);
  },

  /** Per-hex values up to step t (null = the whole game). */
  _stHeat(st, kind, pid, t = null) {
    const n = this.geometry.hexes.length;
    const v = new Array(n).fill(0);
    const T = t == null ? st.N : t;
    if (kind === "robber") {
      for (let s = 1; s <= T; s += 1) { const r = st.robberAt[s], q = st.pirateAt[s]; if (r != null) v[r] += 1; if (q != null) v[q] += 1; }
      return v;
    }
    for (let s = 0; s <= T; s += 1) st.stepEvents[s].forEach((e) => { if (e[1] === "P" && e[3] >= 0 && (kind === "prod" || e[2] === pid)) v[e[3]] += e[5]; });
    return v;
  },

  /** The number on a tile of a map, in words: "3 cards", "1 turn". */
  _stMapN(kind, n) { return `${n} ${kind === "robber" ? this._stTurnWord() : "card"}${n === 1 ? "" : "s"}`; },

  _stMapTitle(st, kind, pid, v) {
    // the robber card is titled by land (the pirate's sea tiles show on the map too)
    const land = kind === "robber" && st.sea ? v.map((x, i) => (this.geometry.hexes[i].resource === "sea" ? 0 : x)) : v;
    const best = land.indexOf(Math.max(...land));
    v = land;
    if (!v[best]) return kind === "robber" ? "The robber stayed home" : kind === "income" ? `${this._stName(this.players[pid])} got nothing from the dice` : "No tile paid out";
    const tile = this._stTile(best);
    if (kind === "prod") return `${cap(tile)} paid out most: ${v[best]} card${v[best] === 1 ? "" : "s"}`;
    if (kind === "robber") return !this.winner && !st.robberMoves && best === st.r0 ? `The robber hasn't moved yet` : `The robber liked ${tile}: ${v[best]} ${this._stTurnWord()}${v[best] === 1 ? "" : "s"}`;
    const p = this.players[pid];
    return `${this._you(p) ? "Your" : `${p.name}'s`} best tile: ${tile} · ${this._stMapN("", v[best])}`;
  },

  /** A still of the real board (themed renderer, with the pieces) at w×h CSS px, fitted. */
  _stBoardImage(w, h) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = document.createElement("canvas");
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const view = this._rpFitView(w, h, 4);
    const save = { ctx: this.ctx, bw: this.boardWidth, bh: this.boardHeight, pr: this.pixelRatio, view: this.view, hl: this.highlightRoll };
    this.ctx = c.getContext("2d"); this.boardWidth = w; this.boardHeight = h; this.pixelRatio = dpr; this.view = view; this.highlightRoll = null;
    const anims = this.boardRenderer?.anims;
    try {
      if (this.boardRenderer) { this.boardRenderer.anims = []; this.boardRenderer.land = landNow(); this.boardRenderer.draw(performance.now()); } else this.drawCanvasScene();
    } catch (e) { console.warn("board still failed", e); } finally {
      this.ctx = save.ctx; this.boardWidth = save.bw; this.boardHeight = save.bh; this.pixelRatio = save.pr; this.view = save.view; this.highlightRoll = save.hl;
      if (this.boardRenderer) { this.boardRenderer.land = null; this.boardRenderer.anims = anims || []; this.boardRenderer.requestDraw(); }
    }
    return { canvas: c, view, dpr };
  },

  _rpFitView(w, h, pad = 6) {
    const g = this.geometry, hs = g.hexSize;
    const xs = g.hexes.map((x) => x.center.x), ys = g.hexes.map((x) => x.center.y);
    const mx = hs * (this.sea ? 0.92 : 1.48), my = hs * (this.sea ? 1.0 : 1.62); // harbour pills included
    const minX = Math.min(...xs) - mx, maxX = Math.max(...xs) + mx, minY = Math.min(...ys) - my, maxY = Math.max(...ys) + my;
    const scale = Math.min((w - 2 * pad) / (maxX - minX), (h - 2 * pad) / (maxY - minY));
    return { scale, offsetX: w / 2 - ((minX + maxX) / 2) * scale, offsetY: h / 2 - ((minY + maxY) / 2) * scale };
  },

  _stMapsInit(pane, st) {
    const maps = [...pane.querySelectorAll(".gs-map")];
    if (!maps.length) return;
    const w = Math.round(maps[0].getBoundingClientRect().width) || 300;
    const h = Math.round(w * (this.sea ? 0.8 : 0.96));
    const img = this._stBoardImage(w, h);
    const heat = getComputedStyle(pane).getPropertyValue("--gs-heat").trim() || "#F5C24A";
    const shade = getComputedStyle(pane).getPropertyValue("--gs-shade").trim() || "#1A2428";
    const g = this.geometry;
    const hexPts = (hex) => (hex.corners || []).map((c) => ({ x: c.x * img.view.scale + img.view.offsetX, y: c.y * img.view.scale + img.view.offsetY }));
    const draw = (el, t = null) => {
      const kind = el.dataset.map, pid = +(el.dataset.pid ?? -1);
      const cv = el.querySelector("canvas");
      if (cv.width !== img.canvas.width) { cv.width = img.canvas.width; cv.height = img.canvas.height; cv.style.aspectRatio = `${w} / ${h}`; }
      const ctx = cv.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img.canvas, 0, 0);
      ctx.setTransform(img.dpr, 0, 0, img.dpr, 0, 0);
      // a calm base: the board slightly desaturated and dimmed, so one warm ramp reads on every terrain
      ctx.globalCompositeOperation = "saturation"; ctx.fillStyle = "rgba(128,128,128,.62)"; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      const v = this._stHeat(st, kind, pid, t), vAll = t == null ? v : this._stHeat(st, kind, pid, null);
      const max = Math.max(1, ...vAll);
      if (kind !== "robber") { ctx.fillStyle = "rgba(20,28,32,.22)"; ctx.fillRect(0, 0, w, h); }
      g.hexes.forEach((hex, i) => {
        if (!v[i]) return;
        const pts = hexPts(hex);
        if (!pts.length) return;
        const k = v[i] / max;
        const c = { x: hex.center.x * img.view.scale + img.view.offsetX, y: hex.center.y * img.view.scale + img.view.offsetY };
        const r = g.hexSize * img.view.scale;
        ctx.beginPath(); pts.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
        if (kind === "robber") {
          ctx.globalAlpha = 0.12 + 0.5 * k; ctx.fillStyle = shade; ctx.fill(); ctx.globalAlpha = 1;
        } else {
          const gr = ctx.createRadialGradient(c.x, c.y, r * 0.1, c.x, c.y, r);
          gr.addColorStop(0, heat); gr.addColorStop(0.75, heat); gr.addColorStop(1, heat + "99");
          // the tile gets its own colours back, warmed by the gold, in proportion to its value
          ctx.save(); ctx.clip(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.35 + 0.65 * k; ctx.drawImage(img.canvas, 0, 0); ctx.restore();
          ctx.globalAlpha = 0.12 + 0.48 * k; ctx.fillStyle = gr; ctx.fill(); ctx.globalAlpha = 1;
        }
      });
      // the best tile: outlined, labelled on the tile
      const best = vAll.indexOf(Math.max(...vAll));
      const bestEl = el.querySelector(".gs-best");
      if (vAll[best] > 0) {
        const pts = hexPts(g.hexes[best]);
        ctx.beginPath(); pts.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
        ctx.lineWidth = 2.5; ctx.strokeStyle = kind === "robber" ? "rgba(255,255,255,.9)" : "#FFF6D8"; ctx.stroke();
        const c = g.hexes[best].center;
        bestEl.hidden = false;
        bestEl.textContent = this._stMapN(kind, v[best]);
        bestEl.style.left = `${((c.x * img.view.scale + img.view.offsetX) / w) * 100}%`;
        bestEl.style.top = `${((c.y * img.view.scale + img.view.offsetY) / h) * 100}%`;
      } else bestEl.hidden = true;
      const card = el.closest(".gs-card");
      if (t == null) { card.querySelector("h2").textContent = this._stMapTitle(st, kind, pid, vAll); el.dataset.best = String(vAll[best] > 0 ? best : -1); el.dataset.max = String(vAll[best]); }
    };
    maps.forEach((el) => {
      draw(el);
      // tap a tile: its number
      el.querySelector("canvas").addEventListener("click", (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const sx = ((e.clientX - r.left) / r.width) * w, sy = ((e.clientY - r.top) / r.height) * h;
        const wx = (sx - img.view.offsetX) / img.view.scale, wy = (sy - img.view.offsetY) / img.view.scale;
        let hit = null, bd = Infinity;
        g.hexes.forEach((hx) => { const d = Math.hypot(hx.center.x - wx, hx.center.y - wy); if (d < bd) { bd = d; hit = hx; } });
        const tip = el.querySelector(".gs-tip");
        if (!hit || bd > g.hexSize) { tip.hidden = true; return; }
        const v = this._stHeat(st, el.dataset.map, +(el.dataset.pid ?? -1));
        tip.hidden = false;
        tip.textContent = `${cap(this._stTile(hit.id))}: ${this._stMapN(el.dataset.map, v[hit.id])}`;
        tip.style.left = `${(sx / w) * 100}%`; tip.style.top = `${(sy / h) * 100}%`;
      });
      // ▶: watch the heat build up over the game
      el.querySelector(".gs-play")?.addEventListener("click", () => {
        this._stMapStop?.();
        const t0 = performance.now(), dur = 2600;
        el.classList.add("playing");
        let raf = 0;
        const stepF = () => {
          const k = Math.min(1, (performance.now() - t0) / dur);
          draw(el, Math.round(k * st.N));
          if (k < 1) raf = requestAnimationFrame(stepF); else { el.classList.remove("playing"); draw(el); this._stMapStop = null; }
        };
        raf = requestAnimationFrame(stepF);
        this._stMapStop = () => { cancelAnimationFrame(raf); el.classList.remove("playing"); draw(el); this._stMapStop = null; };
      });
    });
    pane.querySelectorAll(".gs-pchip").forEach((b) => b.addEventListener("click", () => {
      pane.querySelectorAll(".gs-pchip").forEach((x) => x.classList.toggle("on", x === b));
      const el = pane.querySelector('.gs-map[data-map="income"]');
      this._stMapStop?.();
      el.dataset.pid = b.dataset.pid;
      draw(el);
    }));
  },

  // ── replay engine: the real renderer drawing into our own canvas ─────────────────────────────
  _rpOpen(canvas, w, h) {
    if (this._rpSaved) this._rpClose();
    const g = this.geometry;
    this._rpSaved = {
      ctx: this.ctx, bw: this.boardWidth, bh: this.boardHeight, pr: this.pixelRatio, view: this.view, hl: this.highlightRoll,
      robber: this.robberHexId, pirate: this.sea?.pirateHexId ?? null, bonusNode: this.sea ? this.sea.bonusNode : null,
      nodes: g.nodes.map((n) => [n.owner, n.structure]), edges: g.edges.map((e) => [e.owner, !!e.ship]),
      sets: this.players.map((p) => ({ roads: p.roads, ships: p.ships, settlements: p.settlements, cities: p.cities })),
    };
    this._replay = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    this.ctx = canvas.getContext("2d");
    this.boardWidth = w; this.boardHeight = h; this.pixelRatio = dpr;
    this.view = this._rpFitView(w, h, 8);
    this.highlightRoll = null;
    if (this.sea) this.sea.bonusNode = {};
    this.players.forEach((p) => { p.roads = new Set(); p.ships = new Set(); p.settlements = new Set(); p.cities = new Set(); });
    this._rpCur = -1; this._rpMarks = null;
    this.boardRenderer?.resync();
    this._rpSeek(0);
    this._b3d?.lend?.(canvas, w, h); // w111 in the chosen style: the 3D board comes into this box
  },

  /** Board state after the events of step s (v1.02: `upto`: only the events logged before that count, i.e.
   *  the board at a moment inside step s; the review shows the board just before a move). */
  _rpSeek(s, upto = null) {
    const st = this._st, g = this.geometry;
    if (!st || !this._rpSaved) return;
    s = Math.max(0, Math.min(st.N, s));
    if (upto != null && !st.evIx) st.evIx = new Map(this.stats.ev.map((e, i) => [e, i]));
    if (s < this._rpCur || this._rpCur < 0 || upto != null || this._rpPart) {
      g.nodes.forEach((n) => { n.owner = null; n.structure = null; });
      g.edges.forEach((e) => { e.owner = null; if (e.ship) e.ship = false; });
      this.players.forEach((p) => { p.roads.clear(); p.ships.clear(); p.settlements.clear(); p.cities.clear(); });
      this.robberHexId = st.r0; if (this.sea) this.sea.pirateHexId = st.p0;
      this._rpCur = -1;
      if (s === 0 || this._rpCur < 0) this.boardRenderer?.resync();
    }
    for (let k = this._rpCur + 1; k <= s; k += 1) {
      st.stepEvents[k].forEach((e) => {
        if (upto != null && k === s && !((st.evIx.get(e) ?? Infinity) < upto)) return;
        const [, c, a, b, x] = e;
        const p = this.players[a];
        if (c === "b" || c === "u") {
          const add = c === "b";
          if (b === "r" || b === "h") {
            const ed = g.edges[x]; if (!ed) return;
            ed.owner = add ? a : null; if (b === "h") ed.ship = add;
            (b === "h" ? p.ships : p.roads)[add ? "add" : "delete"](x);
          } else {
            const nd = g.nodes[x]; if (!nd) return;
            if (b === "s") { nd.owner = add ? a : null; nd.structure = add ? "settlement" : null; p.settlements[add ? "add" : "delete"](x); if (!add) p.cities.delete(x); }
            else { nd.owner = a; nd.structure = add ? "city" : "settlement"; p.cities[add ? "add" : "delete"](x); p.settlements[add ? "delete" : "add"](x); }
          }
        } else if (c === "R") this.robberHexId = b;
        else if (c === "Q" && this.sea) this.sea.pirateHexId = b;
      });
    }
    this._rpCur = s;
    this._rpPart = upto != null; // a partial step: the next seek starts over
    if (this._b3d?.lent && !this._rpSoon) { this._rpSoon = true; queueMicrotask(() => { this._rpSoon = false; this._b3d.lentLook(); }); } // (after the last seek of this moment)
    this.boardRenderer?.requestDraw();
    this._classicDirty = true;
  },

  /** A point of the board (world units) in px of the box the replay or the review draws in, and px per world unit: on the 3D board or on the drawn one. */
  _rpXY(p) { const q = this._b3d?.lentAt?.(p), V = this.view; return q || [p.x * V.scale + V.offsetX, p.y * V.scale + V.offsetY]; },
  _rpU() { return this._b3d?.lentScale ?? this.view.scale; },

  _rpClose() {
    const S = this._rpSaved;
    if (!S) return;
    const g = this.geometry;
    g.nodes.forEach((n, i) => { [n.owner, n.structure] = S.nodes[i]; });
    g.edges.forEach((e, i) => { e.owner = S.edges[i][0]; if (S.edges[i][1]) e.ship = true; else if (e.ship) e.ship = false; });
    this.players.forEach((p, i) => Object.assign(p, S.sets[i]));
    this.robberHexId = S.robber;
    if (this.sea) { this.sea.pirateHexId = S.pirate; this.sea.bonusNode = S.bonusNode; }
    this.ctx = S.ctx; this.boardWidth = S.bw; this.boardHeight = S.bh; this.pixelRatio = S.pr; this.view = S.view; this.highlightRoll = S.hl;
    this._rpSaved = null;
    this._replay = false; this._rpMarks = null; this._b3d?.lentOver?.();
    this._rpCur = -1;
    this.boardRenderer?.resync();
    this.boardRenderer?.invalidateStatic();
    this._classicDirty = true;
    try { this.drawCanvasScene(); } catch (_) {}
  },

  /** A fast timelapse of the builds into a canvas; returns { stop }. */
  _rpTimelapse(canvas, dur = 2500, onEnd = null) {
    const st = this._st;
    if (!st || !canvas) return null;
    const r = canvas.getBoundingClientRect();
    this._rpOpen(canvas, Math.round(r.width) || innerWidth, Math.round(r.height) || innerHeight);
    const t0 = performance.now();
    let raf = 0, stopped = false, at = 0;
    const stop = () => { if (stopped) return; stopped = true; cancelAnimationFrame(raf); this._rpClose(); };
    const stepF = () => {
      if (stopped) return;
      const k = Math.min(1, (performance.now() - t0) / dur);
      if (k === 1 || !this._b3d?.lent || performance.now() - at > 110) { at = performance.now(); this._rpSeek(Math.round(k * st.N)); } // (w111 the 3D board: some nine pictures a second is enough)
      if (k < 1) raf = requestAnimationFrame(stepF); else { raf = 0; onEnd?.(); }
    };
    raf = requestAnimationFrame(stepF);
    return { stop };
  },

  /** Replay (calm, controllable: v1.28) or Timelapse (2.5 s, full screen, the fast-forward).
   *  Replay: a turn plays as beats, the roll (dice, producing tiles) and then each build or robber move on its own
   *  (set-up: one beat per settlement + road); at 1x a roll beat is 1.1 s and a move 0.8 s (the old replay showed a
   *  whole turn every 0.7 s). Prev / next and the timeline go per turn; 0.5x-4x is remembered; a tap on the board
   *  pauses (and plays again). The running win chance (src/replay-odds.js) is in the top rows and on the timeline. */
  _rpStart(mode = "replay") {
    const st = this._st;
    if (!st || this._rpUi) return;
    const ov = this._stOverlay;
    if (ov) ov.hidden = true;
    const ui = document.createElement("div");
    ui.className = `gs-replay tm ${mode}`;
    const maxV = Math.max(this.winPoints, ...st.vp[st.N]);
    const odds = mode === "replay" ? (this._rvOdds ? this._rvOdds() : gameOdds(this)) : null; // v1.90.2 the review's ledger numbers when it has them
    const seaNa = odds?.na === "sea";
    const IC = (d) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
    ui.innerHTML = mode === "replay" ? `
      <div class="gs-rp-top">${this.players.map((p) => `<div class="gs-vpr pc-${p.id}" data-pid="${p.id}">${this._stPortrait(p.id, "", 24)}<span class="gs-vpn">${esc(this._stName(p))}</span><span class="gs-vpt"><b style="width:0%"></b></span><span class="gs-vpv">0</span><span class="gs-vpw${odds.na ? " na" : ""}">${odds.na ? "n/a" : "…"}</span></div>`).join("")}</div>
      <div class="gs-rp-board"><canvas></canvas><svg class="gs-rp-glow" aria-hidden="true"></svg><div class="gs-rp-dice"></div><div class="gs-rp-tapfx" aria-hidden="true"></div></div>
      <div class="gs-rp-ctl">
        <div class="gs-rp-row">
          <button type="button" class="gs-rp-step" data-rpstep="-1" aria-label="Previous turn">${IC("M4 3h2.6v14H4zM16.4 3.6v12.8c0 .8-.9 1.3-1.6.8L7.5 11.2c-.7-.5-.7-1.6 0-2.1l7.3-6.3c.7-.5 1.6 0 1.6.8z")}</button>
          <button type="button" class="gs-rp-play" aria-label="Pause"><svg viewBox="0 0 20 20" aria-hidden="true"><path class="pz" d="M5 3h3.4v14H5zM11.6 3H15v14h-3.4z"/><path class="pl" d="M6 3.2v13.6c0 .8.9 1.3 1.6.8l9.4-6.8c.6-.4.6-1.2 0-1.6L7.6 2.4C6.9 1.9 6 2.4 6 3.2z"/></svg></button>
          <button type="button" class="gs-rp-step" data-rpstep="1" aria-label="Next turn">${IC("M16 3h-2.6v14H16zM3.6 3.6v12.8c0 .8.9 1.3 1.6.8l7.3-6c.7-.5.7-1.6 0-2.1L5.2 2.8c-.7-.5-1.6 0-1.6.8z")}</button>
          <div class="gs-rp-cap" aria-live="polite"><b></b><span></span></div>
          <button type="button" class="gs-rp-x" aria-label="Close replay">${oicon("close")}</button></div>
        <div class="gs-rp-tlw"><div class="gs-rp-su" hidden role="img" aria-label="Win chance through the set-up, tap or drag to place the board"><svg class="gs-rp-suc" viewBox="0 0 1 100" preserveAspectRatio="none" aria-hidden="true"></svg><div class="gs-rp-sud" aria-hidden="true"></div><i class="gs-rp-suk" aria-hidden="true"></i></div>
        <div class="gs-rp-tl"><svg class="gs-rp-chart" viewBox="0 0 ${Math.max(1, st.N)} 100" preserveAspectRatio="none" aria-hidden="true"></svg><div class="gs-rp-dots" aria-hidden="true"></div><i class="gs-rp-cur" aria-hidden="true"></i>
          <input type="range" class="gs-rp-scrub" min="0" max="${st.N}" value="0" step="1" aria-label="${this.isRush() ? "Roll" : "Turn"}"></div></div>
        <div class="gs-rp-tcap" hidden><span>Set-up</span><span>From ${this.isRush() ? "roll" : "turn"} 1</span></div>
        <div class="gs-rp-row2"><div class="gs-rp-speed" role="group" aria-label="Speed">${RP_SPEEDS.map((x) => `<button type="button" data-speed="${x}" aria-pressed="false">${x === 0.5 ? "½" : x}×</button>`).join("")}</div>
          <button type="button" class="gs-rp-wi" data-rpinfo aria-expanded="false" aria-label="About the win chance"><span>${seaNa ? "Win % n/a" : "≈ Win %"}</span><i>i</i></button></div>
        <p class="gs-rp-note" hidden>${seaNa ? "No win chance on Seafarers: the model behind it was not trained on Seafarers boards."
          : odds.na ? "No win chance for this game: it was saved without its full move log."
          : `<b>≈</b> is a quick estimate of each player's win chance after every ${this._stTurnWord()}: good for the trend, often about 9 points off${this.sea ? " (on Seafarers rougher still: the estimate does not see the ships' reach or the gold fields)" : ""}. The line starts at the empty board (the seat order) and moves with every set-up placement, left of the divider. <b class="dot"></b> Dots are your decisions checked by the Game review with deep Monte Carlo: those numbers are exact.`}</p>
      </div>`
      : `<div class="gs-rp-board"><canvas></canvas></div><div class="gs-skip">tap to close</div>`;
    this._stHost().appendChild(ui);
    this._rpUi = ui;
    const cv = ui.querySelector("canvas");
    const exit = () => this._rpExit();
    if (mode === "timelapse") {
      const tl = this._rpTimelapse(cv, 2500, () => window.setTimeout(exit, 700));
      this._rpStopTl = () => tl?.stop();
      ui.addEventListener("pointerdown", exit);
      return;
    }
    const br = cv.parentElement.getBoundingClientRect();
    this._rpOpen(cv, Math.round(br.width), Math.round(br.height));
    const glow = ui.querySelector(".gs-rp-glow");
    glow.setAttribute("viewBox", `0 0 ${Math.round(br.width)} ${Math.round(br.height)}`);
    const reduced = motionReduced();
    if (!st.evIx) st.evIx = new Map(this.stats.ev.map((e, i) => [e, i]));
    let speed = 1;
    try { const v = +localStorage.getItem(RP_SPEED_KEY); if (RP_SPEEDS.includes(v)) speed = v; } catch (_) { /* private mode */ }
    const R = { s: 0, b: 0, pt: null, playing: true, speed, timer: 0, beats: null, odds };
    this._rp = R;
    const playBtn = ui.querySelector(".gs-rp-play"), scrub = ui.querySelector(".gs-rp-scrub");
    const cap1 = ui.querySelector(".gs-rp-cap b"), cap2 = ui.querySelector(".gs-rp-cap span"), dice = ui.querySelector(".gs-rp-dice");
    const rows = [...ui.querySelectorAll(".gs-vpr")];
    const KN = { r: "a road", s: "a settlement", c: "a city", h: "a ship" };
    /** The beats of step s: [{ upto (global event index; null = the whole step), e (the event shown) }]. */
    const beatsOf = (s) => {
      const evs = st.stepEvents[s] || [];
      const vis = evs.filter((e) => (s === 0 ? e[1] === "b" && e[3] === "s" : (e[1] === "b" || e[1] === "R")));
      const cut = vis.map((e) => st.evIx.get(e));
      if (s === 0) return vis.map((e, j) => ({ upto: j + 1 < cut.length ? cut[j + 1] : null, e }));
      return [{ upto: cut.length ? cut[0] : null, e: null }, ...vis.map((e, j) => ({ upto: j + 1 < cut.length ? cut[j + 1] : null, e }))];
    };
    /** The caption's second line: who (own line, cut short if long) and what, short enough for a phone. */
    const capTxt = (pid, what) => { const p = this.players[pid]; return `<i>${p ? esc(this._stName(p)) : "Someone"}</i><em>${what}</em>`; };
    const beatText = (e) => capTxt(e[2], e[1] === "R" ? "moved the robber" : `built ${KN[e[3]] || "a piece"}`);
    const fmt = (v) => `${Math.round(v * 100)}%`;
    const SU = () => (odds && !odds.na ? odds.setup() : []);
    const paintOdds = (s, pt = null) => {
      if (!odds || odds.na || ui.classList.contains("rv-show")) return;
      const q0 = pt != null && s === 0 ? SU()[pt] : null; // inside the set-up: the position after that placement
      const ex = q0 ? q0.x : odds.exact(s), est = q0 ? q0.est || q0.p : odds.get(s);
      rows.forEach((row) => {
        const el = row.querySelector(".gs-vpw"), q = +row.dataset.pid;
        const v = ex ? ex.p[q] : est ? est[q] : null;
        el.className = `gs-vpw${ex ? " exact" : est ? " est" : " wait"}`;
        el.textContent = v == null ? "…" : `${ex ? "" : "≈"}${fmt(v)}`;
        el.title = ex ? (q0 && pt === 0 ? "Seat order on this board, equal players" : "From the Game review (deep Monte Carlo)") : "Estimate";
      });
    };
    const chartEl = ui.querySelector(".gs-rp-chart"), dotsEl = ui.querySelector(".gs-rp-dots"), curEl = ui.querySelector(".gs-rp-cur");
    const drawChart = () => {
      if (!odds || odds.na) return;
      const N = Math.max(1, st.N);
      chartEl.innerHTML = this.players.map((p) => {
        const pts = []; for (let s = 0; s <= st.N; s += 1) { const v = odds.get(s); if (v) pts.push(`${s},${(100 - v[p.id] * 96 - 2).toFixed(1)}`); }
        return pts.length > 1 ? `<polyline class="pc-${p.id}" points="${pts.join(" ")}" vector-effect="non-scaling-stroke"/>` : "";
      }).join("");
      let dots = "";
      odds.marks?.forEach((m, s) => { const v = m.p[m.pid]; if (v == null || s > st.N) return; dots += `<i class="pc-${m.pid}" style="left:${(s / N) * 100}%;top:${100 - v * 96 - 2}%"></i>`; });
      dotsEl.innerHTML = dots;
      drawSetup();
    };
    // eng-147 the set-up: the empty board, then every placement, in its own pane left of the turns
    const suEl = ui.querySelector(".gs-rp-su"), sucEl = ui.querySelector(".gs-rp-suc"), sudEl = ui.querySelector(".gs-rp-sud"), sukEl = ui.querySelector(".gs-rp-suk"), tcapEl = ui.querySelector(".gs-rp-tcap");
    const drawSetup = () => {
      if (!suEl) return;
      const A = SU(), M = A.length - 1;
      suEl.hidden = tcapEl.hidden = M < 1;
      if (M < 1) return;
      sucEl.setAttribute("viewBox", `0 0 ${M} 100`);
      sucEl.innerHTML = this.players.map((p) => `<polyline class="pc-${p.id}" points="${A.map((q, i) => `${i},${(100 - (q.x ? q.x.p : q.p)[p.id] * 96 - 2).toFixed(1)}`).join(" ")}" vector-effect="non-scaling-stroke"/>`).join("");
      sudEl.innerHTML = A.map((q, i) => { if (!q.x) return ""; const pid = q.x.pid ?? q.a ?? 0, v = q.x.p[pid]; return v == null ? "" : `<i class="pc-${pid}" style="left:${(i / M) * 100}%;top:${100 - v * 96 - 2}%"></i>`; }).join("");
      moveSuCur();
    };
    const moveSuCur = () => {
      const A = SU(), M = A.length - 1; if (M < 1) return;
      const pt = R.pt != null ? R.pt : M;
      sukEl.style.left = `calc(10px + (100% - 20px) * ${(pt / M).toFixed(4)})`;
      suEl.classList.toggle("on", R.s === 0 && R.pt != null);
    };
    const suGo = (ev) => {
      const A = SU(), M = A.length - 1; if (M < 1) return;
      const r = suEl.getBoundingClientRect(), f = Math.max(0, Math.min(1, (ev.clientX - r.left - 10) / Math.max(1, r.width - 20)));
      const i = Math.round(f * M);
      if (R.s === 0 && R.pt === i) return;
      show(0, null, false, A[i].g); loop();
    };
    if (suEl) {
      suEl.addEventListener("pointerdown", (ev) => { try { suEl.setPointerCapture(ev.pointerId); } catch (_) { /* none */ } suEl._drag = true; suGo(ev); });
      suEl.addEventListener("pointermove", (ev) => { if (suEl._drag) suGo(ev); });
      ["pointerup", "pointercancel"].forEach((n) => suEl.addEventListener(n, () => { suEl._drag = false; }));
    }
    let chartT = 0;
    const offOdds = odds && !odds.na ? odds.on((s) => {
      if (s === R.s || s < 0 || s === 0) paintOdds(R.s, R.pt);
      if (!chartT) chartT = window.setTimeout(() => { chartT = 0; if (this._rpUi === ui) drawChart(); }, s < 0 ? 0 : 120);
    }) : null;
    R.off = () => { offOdds?.(); window.clearTimeout(chartT); };
    /** Put the board on step s, beat b (b null: the whole step). */
    const show = (s, b = null, animate = false, g = null) => {
      s = Math.max(0, Math.min(st.N, s));
      const beats = beatsOf(s), A = s === 0 ? SU() : [];
      if (g != null && s === 0 && A.length > 1) b = g <= 0 ? -1 : Math.max(0, beats.findIndex((q) => (q.upto ?? Infinity) >= g)); else g = null; // g: a set-up placement picked on the set-up pane
      const last = g == null && (b == null || b >= beats.length - 1);
      const bt = last ? null : g != null ? { upto: g } : beats[b];
      if (last) this._rpSeek(s); else this._rpSeek(s, bt.upto ?? undefined);
      // the set-up point on show: the position after the placement (not for a whole step: that is the step's own point)
      let pt = null;
      if (A.length > 1 && !last) { const gg = bt.upto ?? A[A.length - 1].g; A.forEach((q, i) => { if (q.g <= gg) pt = i; }); }
      R.pt = pt;
      R.s = s; R.b = last ? beats.length - 1 : b; R.beats = beats;
      scrub.value = String(s);
      scrub.setAttribute("aria-valuetext", s === 0 ? "Set-up" : `${this.isRush() ? "Roll" : "Turn"} ${st.turnOf[s]}`);
      curEl.style.left = `calc(10px + (100% - 20px) * ${(s / Math.max(1, st.N)).toFixed(4)})`; // over the thumb (it travels 10 px in from each end)
      const step = st.steps?.[s - 1] || this.stats.steps[s - 1];
      cap1.textContent = s === 0 ? "Set-up" : this.isRush() ? `Roll ${s}` : `Turn ${step[0]}`;
      const roller = step && step[1] >= 0 ? this.players[step[1]] : null;
      const be = b == null ? null : beats[R.b]?.e; // a whole turn (prev / next / timeline): its roll
      cap2.innerHTML = s === 0 ? (pt === 0 ? "<em>empty board</em>" : be ? capTxt(be[2], "placed a settlement") : "<em>first settlements</em>")
        : be ? beatText(be) : roller ? capTxt(roller.id, `rolled ${step[2] + step[3]}`) : `<em>rolled ${step[2] + step[3]}</em>`;
      dice.innerHTML = step ? dieSvg(step[2]) + dieSvg(step[3]) : "";
      // VP bars: the points after the step (before its moves while they are still coming)
      const vrow = st.vp[last ? s : Math.max(0, s - 1)];
      rows.forEach((row) => { const v = vrow[+row.dataset.pid]; row.querySelector("b").style.width = `${(v / maxV) * 100}%`; row.querySelector(".gs-vpv").textContent = v; });
      // producing tiles glow on the roll beat (a calm warm outline), the robber's tile excluded
      glow.innerHTML = ""; this._rpMarks = null;
      if (step && R.b === 0 && step[2] + step[3] !== 7) {
        const roll = step[2] + step[3], robber = st.robberAt[s];
        (this._rpMarks = () => { glow.innerHTML = this.geometry.hexes.filter((h) => h.number === roll && h.id !== robber).map((h) => `<polygon class="${animate && !reduced ? "fade" : ""}" points="${(h.corners || []).map((c) => this._rpXY(c).map((q) => q.toFixed(1)).join()).join(" ")}"/>`).join(""); animate = false; })(); // (again when the 3D board moves or comes in)
      }
      // awards fly to their new holder (at the end of the step)
      if (last && animate && !reduced) st.stepEvents[s].filter((e) => e[1] === "a" && e[3] >= 0).forEach((e) => this._rpFlyAward(ui, e[2], e[3]));
      paintOdds(last ? s : Math.max(0, s - 1), pt);
      moveSuCur();
    };
    const beatMs = () => { const be = R.beats?.[R.b]; return (R.s === 0 ? RP_BEAT.setup : be?.e ? RP_BEAT.move : RP_BEAT.roll) / R.speed; };
    const setPlaying = (on) => {
      R.playing = on;
      playBtn.classList.toggle("paused", !on);
      playBtn.setAttribute("aria-label", on ? "Pause" : "Play");
      ui.classList.toggle("is-paused", !on);
    };
    const loop = () => {
      window.clearTimeout(R.timer);
      if (!R.playing) return;
      R.timer = window.setTimeout(() => {
        if (!this._rpUi || !R.playing) return;
        if (R.b < R.beats.length - 1) show(R.s, R.b + 1, true);
        else if (R.s >= st.N) { setPlaying(false); return; }
        else show(R.s + 1, 0, true);
        loop();
      }, beatMs());
    };
    const toggle = () => {
      setPlaying(!R.playing);
      if (R.playing && R.s >= st.N && R.b >= R.beats.length - 1) show(0, 0, false);
      loop();
    };
    const stepBy = (d) => {
      const mid = R.b < R.beats.length - 1;
      show(d < 0 && mid ? R.s - 1 : R.s + d, null, false);
      loop();
    };
    const setSpeed = (x) => {
      R.speed = x;
      ui.querySelectorAll("[data-speed]").forEach((b) => { const on = +b.dataset.speed === x; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      try { localStorage.setItem(RP_SPEED_KEY, String(x)); } catch (_) { /* private mode */ }
    };
    setSpeed(R.speed);
    playBtn.addEventListener("click", toggle);
    ui.querySelectorAll("[data-rpstep]").forEach((b) => b.addEventListener("click", () => stepBy(+b.dataset.rpstep)));
    ui.querySelectorAll("[data-speed]").forEach((b) => b.addEventListener("click", () => { setSpeed(+b.dataset.speed); loop(); }));
    scrub.addEventListener("input", () => { show(+scrub.value, null, false); loop(); });
    ui.querySelector(".gs-rp-x").addEventListener("click", exit);
    const note = ui.querySelector(".gs-rp-note"), wi = ui.querySelector("[data-rpinfo]");
    wi.addEventListener("click", () => { note.hidden = !note.hidden; wi.setAttribute("aria-expanded", String(!note.hidden)); });
    const fx = ui.querySelector(".gs-rp-tapfx");
    ui.querySelector(".gs-rp-board").addEventListener("click", () => {
      if (ui.classList.contains("rv-show")) return; // the review's Show: the card has the controls
      toggle();
      if (!reduced) { fx.className = `gs-rp-tapfx ${R.playing ? "pl" : "pz"}`; void fx.offsetWidth; fx.classList.add("go"); }
    });
    ui.addEventListener("keydown", (e) => {
      if (e.target === scrub) return;
      if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
      else if (e.key === "ArrowLeft") stepBy(-1);
      else if (e.key === "ArrowRight") stepBy(1);
    });
    show(0, 0, true);
    drawChart();
    loop();
  },

  _rpFlyAward(ui, kind, pid) {
    const row = ui.querySelector(`.gs-vpr[data-pid="${pid}"]`), board = ui.querySelector(".gs-rp-board");
    if (!row || !board) return;
    const a = board.getBoundingClientRect(), b = row.getBoundingClientRect(), u = ui.getBoundingClientRect();
    const el = document.createElement("span");
    el.className = `gs-fly pc-${pid}`;
    el.innerHTML = icon(kind === "A" ? "largestArmy" : "longestRoad") + "+2";
    el.style.left = `${a.left - u.left + a.width / 2}px`; el.style.top = `${a.top - u.top + a.height / 2}px`;
    ui.appendChild(el);
    const dx = b.right - 40 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    el.animate([{ transform: "translate(-50%,-50%) scale(.4)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.15)", opacity: 1, offset: 0.25 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.7)`, opacity: 0.9 }],
      { duration: 900, easing: "cubic-bezier(.3,.1,.3,1)", fill: "forwards" }).onfinish = () => el.remove();
  },

  _rpExit(silent = false) {
    const ui = this._rpUi;
    if (this._rp) { window.clearTimeout(this._rp.timer); this._rp.off?.(); this._rp = null; }
    this._rpStopTl?.(); this._rpStopTl = null;
    if (this._rpSaved) this._rpClose();
    if (!ui) return;
    this._rpUi = null;
    ui.remove();
    if (!silent && this._stOverlay) { this._stOverlay.hidden = false; this.render(); }
  },
};
