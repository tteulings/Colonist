// AI Lab (lab.html), v0.87: two modes. (v0.88: the heatmap opens on what fits the board: Next build once set-up is over.)
// v0.89: Next build shows reach as a quiet extra layer (rings = roads needed, × = out of reach, a flag where a
// rival is as close) with a "Spots in reach" list (+roads · ~turns); a tap on a row or spot shows its road route.
//  Analysis   — pick a board, drop pieces or load your game, tune "Your bot" (preset, five dimensions and the
//               Calculation weights) and see how it scores the board (heatmap) and how it decides (decision
//               tree: options → candidates → each score split into terms, the chosen path marked).
//  Tournament — Your bot vs a field of presets, or head-to-head A vs B (two seats each), 10-100 games with
//               seats rotated and common random boards (game i uses the same seed in every run), watched on
//               the board or instant; live standings with 95% bands, a results summary and a session history
//               that compares runs.
// The game runs in two iframes in lab mode (index.html?lab=view draws the board, ?lab=sim plays the
// headless games in short chunks so the page stays responsive). Lab mode never writes the saved game.

import { stepStripHtml, stepCardHtml, stackHtml, TERM_COLOR, masterSteps, masterLineHtml, masterVerdict } from "./sim/index.js";
import { masterRequest, masterAvailable, MASTER_BUDGET, budgetFor, labGameRequest, labGameCancel, reviewRequest } from "./master.js?v=2063";
import { BOT_PROFILES, profileMini, levelFrame } from "./bot-profiles.js?v=2063";
import { drawSeats, seatKeys, aggregate, verdict, compareRuns, diffSig, winnerYet, winCurve, standOut } from "./lab-stats.js?v=2063";
import { loadRuns, saveRuns, addRun, sameLineup, fromOld, lineupSig } from "./lab-runs.js?v=2063"; // v2.0.22 the history of finished runs
import { mapThumb } from "./map-thumbs.js?v=2063";
import { myGames, gamePositions, samplePositions, modeOf, stateOf } from "./lab-pos.js?v=2063"; // v2.0.22 positions for Ask a bot and the builder
import { KNOBS, CB_BASES, CB_ICONS, CB_COLORS, strategyOf, knobPos, knobSay, loadBots, saveBots, newId, isCb, cbId, cbVer, sameStrat } from "./lab-custom.js?v=2063";
import { lang, startLocalizer, dateLocale } from "./i18n.js"; // v2.0.18 the lab in Dutch too (the app's localizer + tx() for the Tournament's own lines)
import { byStrength } from "./bot-stats.js?v=2063";
import { botIds, byLevel, isSearchBot } from "./bots/registry.js"; // step 4: the one list of bots
/** Step 4: games of the sim frame played by the bot host (the package's labSession, src/sim/bots/play.js) instead of the old loop. Opt-in: localStorage colonist.labHost = "1". Same games, same records (tests/lab197.js). */
const labHost = async () => { try { return localStorage.getItem("colonist.labHost") === "1" ? await import("./sim/index.js") : null; } catch (_) { return null; } };
import { labStore, recordOn, replayScript, entryOf, clearStore, reviewGame } from "./lab-games.js?v=2063";
import { createWatch } from "./lab-watch.js?v=2063"; // v2.0.23 Watch bots play: the spectator theatre

const $ = (s) => document.querySelector(s);
const isNl = () => lang() === "nl";
/** v2.0.18 a line in the app language (English, Dutch). */
const tx = (en, nl) => (isNl() ? nl : en);
const numNl = (s) => (isNl() ? String(s).replace(".", ",") : String(s));
const KEY = "colonist.lab";
const WKEY = "colonist.lab.w";      // Calculation weights: this browser session only
const DIMS = [["placement", "Placement"], ["expansion", "Expansion"], ["trading", "Trading"], ["devCards", "Dev Cards"], ["awareness", "Awareness"]];
const PRESETS = ["beginner", "simple", "intermediate", "expert", "builder", "trader", "shark", "master"]; // v0.87: + Simple (rulebook bot); v0.90: + Master (search)
const MODES = [["setup", "Start spots"], ["build", "Next build"], ["robber", "Robber"]];
const TOOLS = [["pan", "Move"], ["settlement", "Town"], ["city", "City"], ["road", "Road"], ["robber", "Robber"], ["erase", "Erase"]];
const MAPS = [["random", "Random"], ["balanced", "Balanced"], ["beginner", "Beginner"], ["seed", "Seed"], ["game", "My game"]]; // the board layout (+ a seed, or your running game)
// v1.99.8 every game mode of the app: Type, Map (the shape), Players, Board layout, Dice. The app's rules: Seafarers and the map shapes are 3-4 player maps.
const TYPES = [["classic", "Classic"], ["rush", "Rush"]];
const SHAPES = [["island", "Island"], ["seafarers", "Seafarers"], ["lake", "Lake"], ["isthmus", "Isthmus"], ["shape", "Random shape"], ["randsea", "Random Seafarers"]];
const SHAPE_NAME = Object.fromEntries(SHAPES);
const LAYOUTS = [["random", "Random"], ["balanced", "Balanced"], ["beginner", "Beginner"]];
const DICES = [["random", "Random"], ["balanced", "Balanced"], ["deck", "Event deck"]];
const PLAYERS = [["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"]];
const fewMap = (shape) => shape !== "island"; // Seafarers, Lake, Isthmus, Random shape: 3-4 players
const fewWhy = (shape) => `${SHAPE_NAME[shape]} is a 3–4 player map.`;
const beginnerWhy = (shape, n) => (n >= 5 ? "There is no official 5–6 player starter layout, so you get a balanced island." : shape === "lake" || shape === "isthmus" || shape === "shape" || shape === "randsea" ? "There is no official starter layout for this map, so you get a balanced board." : "");
const RUSH_AN = "Rush has no turns, so there is no position to step through here. Play it in Tournament.";
/** One line for a run's game mode: "Rush · Lake · Balanced · Event deck · 4 players". Runs from before v1.99.8 have only the layout. */
const cfgText = (c) => [c.mode === "rush" ? "Rush" : "", SHAPE_NAME[c.shape || "island"], (LAYOUTS.find((x) => x[0] === c.tboard) || LAYOUTS[0])[1], c.dice && c.dice !== "random" ? (DICES.find((x) => x[0] === c.dice) || [])[1] : "", c.nSeats ? `${c.nSeats} players` : ""].filter(Boolean).join(" · ");
const PIECES = [["start", "Bots' start"], ["none", "Empty"]];
const HANDS = [["keep", "As is"], ["0", "Empty"], ["1", "1 each"], ["3", "3 each"]];
const SPEEDS = [["watch", "Watch"], ["instant", "Instant"]];
// The Calculation weights (multipliers on the bot's own score terms, see AI_WEIGHT_KEYS in game.js)
const WEIGHTS = [
  ["Placement", [["num", "Number strength", "value of 6 / 8 over 2 / 12"], ["variety", "Resource variety", "bonus per different resource"], ["scarcity", "Scarcity", "resources it lacks or the board lacks count more"]]],
  ["Trading", [["port", "Port value", "3:1 and matching 2:1 harbours"], ["margin", "Deal margin", "gain needed to accept a deal (8%, Eager 3%)", true]]],
  ["Expansion", [["road", "Road distance", "penalty per road to reach a spot"], ["prod", "Production vs points", "long-term income against a point now"], ["patience", "Patience", "wait for a bigger build vs build now"]]],
  ["Dev cards", [["card", "Card value", "what one card is worth (0.85 points)"]]],
  ["Awareness", [["leader", "Leader targeting", "robber and steals lean on the leader"]]],
];
const WNAME = Object.fromEntries(WEIGHTS.flatMap(([, ws]) => ws.map(([k, l]) => [k, l])));
const WSHORT = { num: "Numbers", variety: "Variety", scarcity: "Scarcity", port: "Port", margin: "Margin", road: "Road", prod: "Production", patience: "Patience", card: "Card value", leader: "Leader" };
const TURN_MS = 120; // Watch: one bot turn every ~0.12 s on the board
const SEED0 = 87087; // tournament game i uses seed SEED0 + i * 7919: the same boards in every run
const UNIT = "AI score: higher is better";
const fmt = (v) => (v == null || !Number.isFinite(v) ? "–" : (Math.round(v * 10) / 10).toFixed(1));
const f2 = (v) => (v == null || !Number.isFinite(v) ? "–" : v.toFixed(2).replace("-0.00", "0.00"));
const xfmt = (m) => `×${Number.isInteger(Math.round(m * 100) / 10) ? m.toFixed(1) : m.toFixed(2)}`;
const pct = (x) => `${Math.round(x * 100)}%`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const store = (k, area = localStorage) => { try { return JSON.parse(area.getItem(k) || "null"); } catch (_) { return null; } };
const put = (k, v, area = localStorage) => { try { area.setItem(k, JSON.stringify(v)); } catch (_) { /* private mode */ } };
const CHEV = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const st = {
  pane: "analysis", mode: "setup", seat: 1, tool: "pan", preset: "intermediate", strat: null, map: "random", seed: 42, players: "4", hand: "keep", pieces: "start", speed: "watch",
  tseatN: 4, seats: ["expert", "intermediate", "intermediate", "intermediate", "intermediate", "intermediate"], distinct: false, mix: null, games: 100, tboard: "random", tseats: "rotate", revN: 0,
  shape: "island", tmode: "classic", tshape: "island", tdice: "random",
  ...(store(KEY) || {}),
};
if (st.speed === "fast") st.speed = "watch"; // v0.83-0.86 name
let W = store(WKEY, sessionStorage) || {}; // changed weights only ({} = defaults)
const save = () => { const { strat, ...rest } = st; put(KEY, { ...rest, strat: strat && { ...Object.fromEntries(DIMS.map(([k]) => [k, strat[k]])), ...(strat.policy ? { policy: strat.policy } : {}) }, tool: "pan" }); };
const saveW = () => put(WKEY, W, sessionStorage);

let view = null; // the board game instance (iframe)
let H = null;    // its bot tables (presets, level names)
const tree = { open: new Set(), closed: new Set(), sel: null, data: null, mode: null, view: "tree" };
// v0.88: the heatmap's default follows the board. Set-up is over when every seat has its 2 start pieces
// (settlements or cities). The default is re-chosen when the board changes (new board, or set-up turns
// over / back by placing or erasing); a mode the user picked stays while the board stays in that state.
let boardGen = 0, modeSig = null, modePicked = null;
const setupOver = () => !!view?.players?.length && view.players.every((p) => p.settlements.size + p.cities.size >= 2);
function autoMode() {
  if (!view || sim.watching) return;
  const sig = `${boardGen}:${setupOver()}`;
  if (sig === modeSig) return;
  modeSig = sig;
  if (modePicked !== sig) st.mode = setupOver() ? "build" : "setup";
}

function waitEngine(frame) {
  return new Promise((resolve) => {
    const tick = () => {
      const w = frame.contentWindow;
      if (w && w.__colonistGame && w.document.body?.dataset.gameReady) resolve(w.__colonistGame);
      else setTimeout(tick, 60);
    };
    tick();
  });
}

function seg(el, items, on, attr, fn, disabled = []) {
  el.innerHTML = items.map(([v, l]) => `<button type="button" role="radio" data-${attr}="${v}" aria-checked="${String(v) === String(on)}" class="${String(v) === String(on) ? "on" : ""}"${disabled.includes(v) ? " disabled" : ""}>${esc(l)}</button>`).join("");
  el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => fn(b.dataset[attr])));
}

const levelLabel = (lvl) => H.AI_LEVEL_LABEL[lvl] || lvl.charAt(0).toUpperCase() + lvl.slice(1);
const presetLabel = (p) => (p === "custom" ? "Custom" : H.AI_PRESET_INFO[p]?.label || p);
function presetOf(strat) {
  const m = PRESETS.find((p) => DIMS.every(([k]) => H.AI_PRESETS[p][k] === strat[k]) && (H.AI_PRESETS[p].policy || "score") === (strat.policy || "score"));
  return m || "custom";
}
const changedW = () => Object.keys(W).filter((k) => W[k] != null && W[k] !== 1);
/** Your bot: the five dimensions plus the changed Calculation weights (none: no `w`, the exact default). */
const isRules = () => st.strat?.policy === "rules";
function myBot() { return { ...st.strat }; } // v2.0.22: the Free board's bot (a preset or one of your bots, st.fbBot); the dials live in Build your bot

// ── Analysis ─────────────────────────────────────────────────────────────
function renderControls() {
  seg($("#labMode"), MODES, st.mode, "mode", (v) => { st.mode = v; modePicked = modeSig; tree.sel = null; update(); });
  renderBotPick();
  const mine = st.map === "game", few = fewMap(st.shape);
  seg($("#labType"), TYPES, "classic", "ty", () => {}, ["rush"]); // Rush: nothing to analyse (no turns); its games run in Tournament
  $("#labType").querySelector('[data-ty="rush"]').title = RUSH_AN;
  seg($("#labShape"), SHAPES, st.shape, "sh", (v) => { st.shape = v; if (fewMap(v) && Number(st.players) > 4) st.players = "4"; renderControls(); newBoard(); }, mine ? SHAPES.map((x) => x[0]) : []);
  seg($("#labMap"), MAPS, st.map, "map", (v) => { st.map = v; renderControls(); newBoard(); });
  $("#labSeedRow").hidden = st.map !== "seed";
  seg($("#labPlayers"), PLAYERS, st.players, "pl", (v) => { st.players = v; renderControls(); newBoard(); }, mine ? PLAYERS.map((x) => x[0]) : few ? ["5", "6"] : []);
  $("#labBoardNote").innerHTML = [`Type: ${RUSH_AN} Dice only matter in games, so they are set in Tournament.`, few ? fewWhy(st.shape) : "", st.map === "beginner" ? beginnerWhy(st.shape, Number(st.players)) : "", mine ? "My game: the map and players come from your game." : ""].filter(Boolean).map(esc).join(" ");
  seg($("#labPieces"), PIECES, st.pieces, "pc", (v) => { st.pieces = v; newBoard(); }, st.map === "game" ? PIECES.map((x) => x[0]) : []);
  seg($("#labHand"), HANDS, st.hand, "hand", (v) => { st.hand = v; applyHand(); update(); });
  seg($("#labTools"), TOOLS, st.tool, "tool", (v) => { st.tool = v; renderControls(); });
  const players = view?.players || [];
  $("#labSeats").innerHTML = players.map((p) => `<button type="button" role="radio" aria-checked="${p.id === st.seat}" class="${p.id === st.seat ? "on" : ""}" data-seat="${p.id}" title="${esc(p.name)}" style="--seat:${p.color}"><i></i>${esc(p.name)}</button>`).join("");
  $("#labSeats").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { st.seat = Number(b.dataset.seat); tree.sel = null; applyHand(); update(); }));
  renderTournamentSetup();
}

// v2.0.22 the Free board's bot: any preset, or one of your own bots (Build your bot); the old "Your bot" dials and weights are folded into the builder
const fbKeys = () => [...PRESETS.filter((k) => H.AI_PRESETS[k]), ...CB.map((b) => `cb:${b.id}`)];
function setFbBot(k) {
  st.fbBot = fbKeys().includes(k) ? k : "intermediate";
  st.strat = stratOf(st.fbBot);
  st.preset = isCb(st.fbBot) ? "custom" : st.fbBot;
}
function renderBotPick() {
  const el = $("#labPreset");
  if (!el || !H) return;
  el.innerHTML = fbKeys().map((k) => `<button type="button" role="radio" class="lb-bchip${k === st.fbBot ? " on" : ""}" aria-checked="${k === st.fbBot}" data-fb="${esc(k)}">${emblem(k, 22)}<span${isCb(k) ? " data-nm" : ""}>${esc(nmOf(k))}</span></button>`).join("");
  el.querySelectorAll("[data-fb]").forEach((b) => b.addEventListener("click", () => { setFbBot(b.dataset.fb); ms.sig = null; update(); }));
}
let upTimer = 0;
const scheduleUpdate = () => { clearTimeout(upTimer); upTimer = setTimeout(update, 60); };

function applyHand() {
  if (!view || st.hand === "keep" || sim.watching) return;
  const n = Number(st.hand);
  view._labSetHand(st.seat, { wood: n, brick: n, sheep: n, wheat: n, ore: n });
}

function update() {
  autoMode();
  save();
  renderControls();
  renderLegend();
  if (!view || sim.watching) return; // the board shows a tournament game: your board (and its scores) come back afterwards
  if (!view.players[st.seat]) st.seat = view.players.length > 1 ? 1 : 0;
  if (st.pane !== "analysis") { if (st.pane !== "ask" && st.pane !== "build") { view.analysis.lab = null; view.requestBoardDraw(); } return; } // Tournament: a clean board (Ask and the builder draw their own)
  const r = view._labExplain(st.mode, st.seat, myBot());
  const p = view.players[st.seat];
  const out = $("#labResult");
  $(".lb-treecard").style.setProperty("--seat", p.color);
  out.style.setProperty("--seat", p.color);
  renderTree(r?.tree || null, p);
  reach.spots = null;
  if (!r) { out.innerHTML = `<p class="lb-note">Nothing to score here.</p>`; renderLegend(); return; }
  // v0.88: Start spots on a board past set-up stays available, but says what it is
  const late = st.mode === "setup" && setupOver() ? `<p class="lb-note lb-late">Set-up is over on this board. These are scores as if you could still place a start settlement.</p>` : "";
  if (r.rules) { // Simple: its checklist, the rule that fired lit
    out.innerHTML = `${late}<div class="lb-rhead"><i class="lb-dot" style="background:${p.color}"></i><b>${esc(p.name)} · ${esc(r.title)}</b></div>
      <p class="lb-note">${esc(r.note || "")} · the checklist below shows every rule it checked.</p>`;
    renderLegend();
    return;
  }
  // v0.88: only the dimensions that add to this score (set-up: placement + ports; robber: awareness)
  const used = DIMS.map(([k, l]) => [l, r.dims?.[k] || 0]).filter(([, v]) => Math.abs(v) >= 0.005); // two decimals, like the score they add up to
  const unused = DIMS.map(([, l]) => l).filter((l) => !used.some(([u]) => u === l));
  const max = Math.max(0.5, ...used.map(([, v]) => Math.abs(v)));
  out.innerHTML = `${late}<div class="lb-rhead"><i class="lb-dot" style="background:${p.color}"></i><b>${esc(p.name)} · ${esc(r.title)}</b><span class="lb-sc" title="${UNIT}">${r.fmt === "int" ? `${Math.round(r.score)} dice dots` : `score ${f2(r.score)}`}</span></div>
    <p class="lb-fine lb-scnote">${r.fmt === "int" ? "Dice dots: how often the spot's numbers are rolled (more is better)." : "Score: the bot's own rating of this move (about what it expects to gain per turn; higher is better). Not a win chance: Ask a bot shows win chances."}</p>
    ${used.length ? `<div class="lb-bars" title="${UNIT}${unused.length ? ` · not part of this score: ${unused.join(", ")}` : ""}">${used.map(([l, v]) => `<span class="lb-d"><span class="l">${l}</span><span class="bar${v < 0 ? " neg" : ""}"><i style="width:${Math.round((Math.abs(v) / max) * 100)}%;background:${v < 0 ? "" : p.color}"></i></span><span class="v">${f2(v)}</span></span>`).join("")}</div>` : ""}
    ${r.note ? `<p class="lb-note">${esc(r.note)}</p>` : ""}
    ${r.alts?.length ? `<div class="lb-alts" title="Next best (${UNIT})">${r.alts.map((a, i, all) => { const dup = all.filter((x) => x.label === a.label).length > 1 ? ` (${all.slice(0, i + 1).filter((x) => x.label === a.label).length})` : "";
      return `<span><b>${r.fmt === "int" ? Math.round(a.score) : f2(a.score)}</b> ${esc(a.label.replace(/ \(\+(\d) roads?\)/, " +$1r"))}${dup}</span>`; }).join("")}</div>` : ""}
    ${spotListHtml(r)}`;
  reach.spots = r.spots || null;
  if (reach.sel != null && !(r.spots || []).some((x) => x.id === reach.sel)) reach.sel = null;
  if (reach.sel != null) view._labRoute(reach.sel, st.seat);
  renderLegend();
  masterUpdate(p);
}

// ── v0.90 Master: the Expert's decision above, then the worker's search on the same position: a one-line
// verdict here, and the Race + Verdict steps appended to Step by step ──
const isMaster = () => st.strat?.policy === "master";
const ms = { token: 0, sig: null, rec: null, none: false, timer: 0, looking: false };
function masterSig() {
  const s = view.serializeState();
  return JSON.stringify([st.mode, st.seat, s.nodes, s.edges, s.robberHexId, s.players.map((q) => [q.resources, q.devCards]), myBot()]);
}
function masterBlock() {
  const el = $("#labResult");
  el.querySelector(".lb-master")?.remove();
  if (!isMaster()) return;
  const html = ms.rec ? `${masterLineHtml(ms.rec)}<small>Step by step shows the race and the verdict.</small>`
    : ms.none ? `<span class="mv-line"><b>Master</b>: only one sensible move here, so it plays the Expert's step (no search).</span><button type="button" class="lb-btn lb-contest" data-contest>${ms.looking ? "Looking for one…" : "Find a contested move"}</button>`
      : masterAvailable() ? `<span class="mv-line"><b>Master</b> is searching (about ${MASTER_BUDGET.capMs / 1000} s)…</span>` : `<span class="mv-line"><b>Master</b> needs Web Workers: here it plays as the Expert.</span>`;
  el.insertAdjacentHTML("beforeend", `<div class="lb-master" aria-live="polite">${html}</div>`);
}
/** v0.91: look for a position where the race really runs: every seat of this board, then new boards (with
 *  "1 each" in hand after a few, so there is more to choose between). */
async function findContested() {
  if (ms.looking) return;
  ms.looking = true; masterBlock();
  const kind = st.mode === "build" ? "main" : st.mode;
  const startHand = st.hand;
  try {
    for (let b = 0; b < 10; b++) {
      if (b) { if (b === 3 && st.hand === "keep") st.hand = "1"; await newBoard(); }
      const seats = view.players.map((p) => p.id);
      for (const seat of seats) {
        st.seat = seat; applyHand();
        view.players[seat].strategy = myBot();
        const m = await masterRequest({ type: "decide", kind, state: view.serializeState(), trk: null, turnSerial: view.turnSerial || 0, seat, opts: { ...MASTER_BUDGET }, lab: true });
        if (m?.record && m.record.K >= (b < 6 ? 3 : 2)) { ms.looking = false; ms.sig = null; tree.sel = null; update(); return true; }
      }
    }
  } finally { ms.looking = false; }
  if (st.hand !== startHand) { st.hand = startHand; applyHand(); }
  update();
  return false;
}
function masterApply(p) {
  if (!ms.rec || !tree.data?.steps || tree.data.masterDone) return;
  tree.data.steps = masterSteps(tree.data.steps, ms.rec, p.name);
  tree.data.masterDone = true;
  if (tree.view === "steps") renderSteps(tree.data);
}
function masterUpdate(p) {
  if (!isMaster() || st.pane !== "analysis" || !view || sim.watching) { ms.sig = null; return; }
  const sig = masterSig();
  if (sig === ms.sig) { masterBlock(); masterApply(p); return; }
  ms.sig = sig; ms.rec = null; ms.none = false;
  masterBlock();
  clearTimeout(ms.timer);
  const token = ++ms.token;
  ms.timer = setTimeout(() => {
    masterRequest({ type: "decide", kind: st.mode === "build" ? "main" : st.mode, state: view.serializeState(), trk: null, turnSerial: view.turnSerial || 0, seat: st.seat, opts: { ...MASTER_BUDGET }, lab: true })
      .then((m) => {
        if (token !== ms.token) return;
        if (m && m.record) ms.rec = m.record; else ms.none = true;
        masterBlock();
        masterApply(view.players[st.seat]);
      });
  }, 150);
}

// ── v0.89 reach: the spots in reach as a list (same scores as the board's pills, + roads and turns); a tap on
// a row or on the spot on the board shows its whole road route, numbered in build order ──
const reach = { spots: null, sel: null };
const FLAG = (c) => `<svg class="lb-flag" viewBox="0 0 11 14" aria-hidden="true"><path d="M2 13V2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.6 2 10.5 5 2.6 8Z" fill="${c}"/></svg>`;
function spotListHtml(r) {
  const all = r.spots || [];
  if (!all.length) return "";
  const dec = r.dec || 1;
  // the best four by rank, plus a flagged spot among the top six (a race the bot doesn't see)
  const rows = [...all.slice(0, 4), ...all.slice(4, 6).filter((x) => x.rival)].slice(0, 5);
  return `<div class="lb-reach"><div class="lb-reachh"><b>Spots in reach</b><small>${all.length} spot${all.length > 1 ? "s" : ""} · tap one for its roads</small></div>
    <p class="lb-fine lb-rscale">Pill = spot rank: how good the corner is (numbers, resources, harbour) minus a cost per road. It picks which spots get planned; the plan score above (${r.score != null ? f2(r.score) : "–"}) is a build's value per turn, a different scale.</p>
    ${rows.map((x) => `<button type="button" class="lb-rrow${reach.sel === x.id ? " sel" : ""}" data-spot="${x.id}" aria-pressed="${reach.sel === x.id}"><span class="lb-rsc">${x.h.toFixed(dec)}</span><span class="lb-rw"><span class="lb-r1"><b>Spot ${esc(x.label)}</b>${x.id === r.planNode ? `<span class="lt-tag plan">plan</span>` : ""}<span class="lb-rm">${esc(x.text)}</span></span>${x.rival ? `<small class="lb-riv" style="--rc:${x.rivalColor}">${FLAG(x.rivalColor)}${esc(x.rivalText)}</small>` : ""}</span></button>`).join("")}
    ${rows.some((x) => x.rival) ? `<p class="lb-fine lb-rfoot">Flag: a rival needs fewer roads to this spot (on a tie this bot builds first, as it is the one deciding now). Expert doesn't account for this.</p>` : ""}
  </div>`;
}
function selectSpot(id) {
  reach.sel = reach.sel === id ? null : id;
  view._labRoute(reach.sel, st.seat);
  document.querySelectorAll("#labResult .lb-rrow").forEach((b) => { const on = Number(b.dataset.spot) === reach.sel; b.classList.toggle("sel", on); b.setAttribute("aria-pressed", String(on)); });
}
/** One line under the board: what the rings, × and flags mean (only while they are on the board). */
function renderLegend() {
  const el = $("#labLegend");
  // (Step by step: the pinned board keeps one height; the "spots in reach" step card says what the marks mean)
  const stepping = tree.view === "steps" && document.body.classList.contains("lb-stepping");
  const on = st.pane === "analysis" && st.mode === "build" && !sim.watching && !stepping && !!reach.spots?.length;
  el.hidden = !on;
  if (!on) return;
  const ring = (dash, w = 1.6) => `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}" stroke-linecap="round"` : ""}/></svg>`;
  el.innerHTML = `<span>Ring:</span><span>${ring("")}0</span><span>${ring("3 2")}1</span><span>${ring("0.01 3.2", 2)}2+ roads</span><span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>out of reach</span><span>${FLAG("var(--lb-flag, #E8873A)")}rival closer</span>`;
}

// ── decision tree ──
function treeOpen(n, depth) {
  if (tree.open.has(n.id)) return true;
  if (tree.closed.has(n.id)) return false;
  return depth === 0 || (!!n.chosen && !n.term && depth < 3);
}
function treeRows(n, depth, rows, siblingsMax) {
  const kids = n.children || [];
  const isOpen = kids.length > 0 && treeOpen(n, depth);
  const v = n.v, vt = n.vt;
  let val = "–";
  if (vt === "score") val = f2(v);
  else if (vt === "signed") val = Math.abs(v) < 0.005 ? "0" : `${v > 0 ? "+" : "−"}${f2(Math.abs(v))}`;
  else if (vt === "div") val = `÷${f2(v)}`;
  else if (vt === "pips") val = `${Math.round(v)} dice dots`;
  else if (vt === "none") val = "";
  const col = n.term && TERM_COLOR[n.tk] ? `;background:${TERM_COLOR[n.tk]};opacity:.9` : "";
  const bar = n.stack?.length && siblingsMax > 0 ? stackHtml(n.stack, siblingsMax).replace("sx-bar stk", "lt-bar stk")
    : Number.isFinite(n.bar) && siblingsMax > 0 ? `<span class="lt-bar${n.bar < 0 ? " neg" : ""}"><i style="width:${Math.max(3, Math.round((Math.abs(n.bar) / siblingsMax) * 100))}%${n.bar < 0 ? "" : col}"></i></span>` : `<span class="lt-bar"></span>`;
  const wv = n.w ? (st.strat?.w?.[n.w] ?? 1) : null;
  const chip = n.w ? `<span class="lt-w${wv !== 1 ? " chg" : ""}" title="${esc(WNAME[n.w])} slider">${esc(WSHORT[n.w])} ${xfmt(wv)}</span>` : "";
  const tagTxt = { chosen: "chosen", plan: "plan", now: "does now", first: "first" }[n.tag];
  const tag = tagTxt ? `<span class="lt-tag ${n.tag}">${tagTxt}</span>` : "";
  const cls = ["lt-row", n.chosen ? "pick" : "", n.off ? "off" : "", n.term ? "lt-term" : "", tree.sel === n.id ? "sel" : "", !kids.length && !n.focus ? "static" : ""].filter(Boolean).join(" ");
  const label = `${n.label}${n.sub ? `, ${n.sub}` : ""}${val ? `, ${val}` : ""}${tagTxt ? `, ${tagTxt}` : ""}`;
  const chev = n.rule ? `<span class="lt-ok ${n.ok ? "y" : n.ok === false ? "n" : "q"}" aria-hidden="true">${n.ok ? "✓" : n.ok === false ? "✗" : "·"}</span>` : `<span class="lt-chev">${CHEV}</span>`;
  rows.push(`<div class="${cls}${n.rule ? " lt-rule" : ""}" role="treeitem" aria-level="${depth + 1}"${kids.length ? ` aria-expanded="${isOpen}"` : ""} style="--ind:${depth * 13}px"><span></span>${chev}<span class="lt-l"><span class="lt-n">${esc(n.label)}</span>${tag}${chip}${n.sub ? `<small>${esc(n.sub)}</small>` : ""}</span>${bar}<span class="lt-v">${esc(val)}</span><button type="button" class="lt-hit" data-tid="${esc(n.id)}" aria-label="${esc(label)}"></button></div>`);
  if (isOpen) {
    const mx = Math.max(0, ...kids.map((c) => (Number.isFinite(c.bar) ? Math.abs(c.bar) : 0)));
    kids.forEach((c) => treeRows(c, depth + 1, rows, mx));
  }
}
function findNode(n, id) { if (!n) return null; if (n.id === id) return n; for (const c of n.children || []) { const x = findNode(c, id); if (x) return x; } return null; }
function renderTree(t, p) {
  if (tree.mode !== st.mode) { tree.open.clear(); tree.closed.clear(); tree.sel = null; tree.mode = st.mode; steps.cur = 0; steps.sel = null; stopPlay(); }
  tree.data = t;
  $(".lb-treecard h2").textContent = t?.rules ? (st.mode === "build" ? "Rulebook" : "Why this move (rule)") : "Why this move";
  seg($("#labTreeView"), [["tree", t?.rules && st.mode === "build" ? "Checklist" : "Tree"], ["steps", "Step by step"]], tree.view, "tv", (v) => { tree.view = v; steps.cur = 0; steps.sel = null; stopPlay(); renderTree(tree.data, view.players[st.seat]);
    if (v === "steps") requestAnimationFrame(keepCardInView); });
  if (tree.view === "steps") { renderSteps(t); return; }
  $("#labSteps").hidden = true; $("#labTree").hidden = false; $("#labTreeSum").hidden = false; $("#labTreeEq").hidden = false;
  setStepping(false);
  renderLegend();
  if (view?.analysis.lab?.kind === "step") view._labOverlay(null);
  $("#labTreeWho").textContent = p ? `${p.name} · tap a row` : "";
  if (!t) { $("#labTree").innerHTML = `<p class="lb-note">Nothing to decide here.</p>`; $("#labTreeSum").textContent = ""; $("#labTreeEq").textContent = ""; return; }
  const sc = t.score == null || t.noScore ? "" : t.rules ? ` · <b>${Math.round(t.score)} dice dots</b>` : ` · score <b>${f2(t.score)}</b>${st.mode === "build" ? " per turn" : ""}`;
  const plan = st.mode === "build" && t.target && !t.action.includes(t.target) ? ` · plan <b>${esc(t.target)}</b>` : "";
  $("#labTreeSum").innerHTML = `${t.rules && st.mode === "build" ? "Fires" : st.mode === "build" ? "Now:" : "Chooses"} <b>${esc(t.action)}</b>${plan}${sc}`;
  $("#labTreeEq").textContent = t.eq || "";
  const rows = [];
  treeRows(t.root, 0, rows, 0);
  $("#labTree").innerHTML = rows.join("");
  view?._labFocus(tree.sel ? findNode(t.root, tree.sel)?.focus || null : null);
}
// ── step through: the same decision as an ordered sequence. The board shrinks and stays on screen (sticky),
// a numbered strip under it shows where you are, ONE step card below; the board shows that step (letters on the
// candidates match the rows; tapping a row rings its candidate). ──
const steps = { cur: 0, timer: 0, sel: null };
function stopPlay() { clearInterval(steps.timer); steps.timer = 0; }
function stepOverlay(t) {
  const s = t?.steps?.[steps.cur];
  if (!s || !view) return;
  const row = steps.sel != null ? s.rows?.[steps.sel] : null;
  view._labOverlay({ ...(s.overlay || {}), ...(row?.focus ? { focus: row.focus } : {}) }, st.seat);
}
function setStepping(on) {
  document.body.classList.toggle("lb-stepping", on);
  $("#labStepStrip").hidden = !on;
}
function renderSteps(t) {
  $("#labTree").hidden = true; $("#labTreeSum").hidden = true;
  const el = $("#labSteps");
  el.hidden = false;
  const S = t?.steps || [];
  setStepping(S.length > 0 && st.pane === "analysis");
  if (!S.length) { el.innerHTML = `<p class="lb-note">No steps for this position.</p>`; $("#labStepStrip").innerHTML = ""; return; }
  steps.cur = Math.min(steps.cur, S.length - 1);
  $("#labTreeEq").hidden = ["race", "verdict"].includes(S[steps.cur].key); // v0.91: the score formula isn't what the search used
  $("#labStepStrip").innerHTML = stepStripHtml(S, steps.cur, "data-sg");
  alignStrip($("#labStepStrip .sx-strip"));
  renderLegend();
  el.innerHTML = `${stepCardHtml(S, steps.cur, steps.sel)}<div class="lb-snav"><button type="button" class="lb-btn" data-sn="prev"${steps.cur ? "" : " disabled"}>‹ Prev</button><button type="button" class="lb-btn" data-sn="play" aria-pressed="${!!steps.timer}">${steps.timer ? "Pause" : "Play"}</button><button type="button" class="lb-btn" data-sn="next"${steps.cur < S.length - 1 ? "" : " disabled"}>Next ›</button></div>`;
  stepOverlay(t);
}
/** v0.92: a strip wider than the screen scrolls by whole steps: the left edge always starts at a full step
 *  (no half-cut "1"), and the current one is fully visible. */
function alignStrip(strip) {
  const bs = strip ? [...strip.querySelectorAll("button")] : [];
  const c = bs.findIndex((b) => b.classList.contains("cur"));
  if (c < 0 || strip.scrollWidth <= strip.clientWidth + 1) { if (strip) strip.scrollLeft = 0; return; }
  const left = (b) => b.offsetLeft - bs[0].offsetLeft;
  let k = 0;
  while (k < c && left(bs[c]) + bs[c].offsetWidth - left(bs[k]) > strip.clientWidth) k++;
  strip.scrollLeft = left(bs[k]);
}
function goStep(i) {
  const t = tree.data;
  if (!t?.steps) return;
  steps.cur = Math.max(0, Math.min(t.steps.length - 1, i));
  steps.sel = null;
  renderSteps(t);
  keepCardInView();
}
/** The step card starts right under the pinned board (its height changes from step to step). */
function keepCardInView() {
  if (!document.body.classList.contains("lb-stepping") || matchMedia("(min-width: 900px)").matches) return;
  const under = $(".lb-boardcol").getBoundingClientRect().bottom;
  const top = $("#labSteps").getBoundingClientRect().top;
  if (Math.abs(top - under - 8) > 4) scrollBy({ top: top - under - 8, behavior: "auto" });
}
function onStepsTap(e) {
  const t = tree.data;
  if (!t?.steps) return;
  const g = e.target.closest("[data-sg]");
  if (g) { stopPlay(); goStep(Number(g.dataset.sg)); return; }
  const r = e.target.closest("[data-row]");
  if (r) { const i = Number(r.dataset.row); steps.sel = steps.sel === i ? null : i; renderSteps(t); $(`#labSteps [data-row="${i}"]`)?.focus({ preventScroll: true }); return; }
  const b = e.target.closest("[data-sn]");
  if (!b) return;
  if (b.dataset.sn === "prev") { stopPlay(); goStep(steps.cur - 1); }
  else if (b.dataset.sn === "next") { stopPlay(); goStep(steps.cur + 1); }
  else if (steps.timer) { stopPlay(); renderSteps(t); }
  else {
    if (steps.cur >= t.steps.length - 1) steps.cur = 0;
    steps.timer = setInterval(() => { if (steps.cur >= t.steps.length - 1) { stopPlay(); renderSteps(t); return; } goStep(steps.cur + 1); }, 2400);
    renderSteps(t);
  }
  $(`#labSteps [data-sn="${b.dataset.sn}"]`)?.focus({ preventScroll: true });
}

function onTreeTap(e) {
  const b = e.target.closest(".lt-hit");
  if (!b || !tree.data) return;
  const n = findNode(tree.data.root, b.dataset.tid);
  if (!n) return;
  const depth = Number(b.parentElement.getAttribute("aria-level")) - 1;
  if (n.children?.length) {
    const was = treeOpen(n, depth);
    tree.open.delete(n.id); tree.closed.delete(n.id);
    (was ? tree.closed : tree.open).add(n.id);
  }
  if (n.focus) tree.sel = tree.sel === n.id && !n.children?.length ? null : n.id;
  const p = view.players[st.seat];
  renderTree(tree.data, p);
  $(`#labTree [data-tid="${CSS.escape(n.id)}"]`)?.focus({ preventScroll: true });
}

async function newBoard() {
  if (!view) return;
  if (sim.watching) { sim.restore = false; sim.running = false; } // a new board ends the watched run
  $("#labBusy").hidden = false;
  await new Promise((r) => setTimeout(r, 20));
  if (st.map === "game") {
    if (!view._labLoadGame()) { $("#labBusy").textContent = "No game in progress — showing a random board"; st.map = "random"; view._labNewBoard({ map: "random", players: 4 }); setTimeout(() => { $("#labBusy").hidden = true; $("#labBusy").textContent = "Loading board…"; }, 1600); }
    else $("#labBusy").hidden = true;
  } else {
    view._labNewBoard({ map: st.map === "seed" ? "random" : st.map, seed: st.map === "seed" ? Number($("#labSeed").value) || 0 : null,
      players: Number(st.players) || 4, board: st.shape });
    if (st.pieces === "start") view._labAutoSetup();
    $("#labBusy").hidden = true;
  }
  if (!view.players[st.seat]) st.seat = 1;
  boardGen += 1; // v0.88: a new board picks its own heatmap default
  tree.sel = null;
  applyHand();
  update();
}

// Lab tools act on the board: a tap places / removes a piece (the game's own pan & zoom when "Move")
function bindBoardTools(frame) {
  const w = frame.contentWindow;
  const canvas = w.document.getElementById("board");
  // Window capture runs before the game's own canvas listeners, so a lab tool tap never pans or builds
  const block = (e) => {
    if (st.tool === "pan" || st.pane !== "analysis" || e.target !== canvas) return;
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
  };
  ["pointerdown", "mousedown", "mouseup", "touchstart", "touchmove", "touchend", "click", "dblclick", "wheel"].forEach((t) => w.addEventListener(t, block, { capture: true, passive: false }));
  // v0.89: with "Move", a tap (not a drag) on a spot in reach shows its road route (the game still pans)
  let down = null;
  w.addEventListener("pointerdown", (e) => { down = e.target === canvas ? { x: e.clientX, y: e.clientY } : null; }, { capture: true });
  w.addEventListener("pointerup", (e) => {
    if (st.tool !== "pan" || !down || st.pane !== "analysis" || st.mode !== "build" || sim.watching || e.target !== canvas) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || document.body.classList.contains("lb-stepping")) return;
    const id = view._labHitSpot(e.clientX, e.clientY);
    if (id != null) selectSpot(id);
  });
  w.addEventListener("pointerup", (e) => {
    if (st.tool === "pan" || st.pane !== "analysis" || e.target !== canvas) return;
    e.stopImmediatePropagation();
    if (sim.watching) return;
    if (view._labTap(e.clientX, e.clientY, st.tool, st.seat)) { tree.sel = null; update(); }
  }, { capture: true });
}

// ── Tournament ───────────────────────────────────────────────────────────
// v1.13: a free sandbox. 2-4 seats, each any preset (or Random: a different bot every game, drawn from a seeded
// stream so game i is the same line-up in every run), or the Custom mix you saved in Analysis (only then).
// Results are counted per bot PROFILE over every seat it played (src/lab-stats.js). Same boards and dice in every run.
const SEAT_COL = (i) => view?.players?.[i]?.color || ["#E0312B", "#2F6FE6", "#F7931E", "#1E9E8E", "#8E5BD0", "#7C8A96"][i];
const P = BOT_PROFILES;
const DICE = `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="9" cy="15" r="1.3" fill="currentColor"/></svg>`;
const PEN = `<svg viewBox="0 0 16 16" width="100%" height="100%" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M2 11l7-7 3 3-7 7H2zM8 5l3 3"/></svg>`;
/** Presets a seat can pick, strongest first by the measured win chance (bot-stats.js; a preset without a figure, e.g. a new one, comes first). */
const poolKeys = () => byStrength(botIds());
/** The pool Random draws from, in its v1.13 order (by level), so a Random seat draws the same bots as in earlier runs. */
function drawPool() { return byLevel(botIds()); }
const isSlow = (s) => isSearchBot(s.policy); // Master / Super Expert: they search, so the games run in the worker
// v2.0.18 custom bots: "cb:<id>" in a seat, "cb:<id>@<v>" in a game's result (the version that played it)
let CB = (() => { try { return loadBots(localStorage); } catch (_) { return []; } })();
const cbOf = (k) => CB.find((b) => b.id === cbId(k)) || null;
const cbStrat = (b, v = b.v) => ({ ...(b.vers[v] || strategyOf(b, H.AI_PRESETS)) });
const cbLabel = (k) => { const b = cbOf(k), v = cbVer(k), name = b ? b.name : tx("Deleted bot", "Verwijderde bot"); return v && v > 1 ? `${name} v${v}` : name; };
const stratOf = (k) => (isCb(k) ? (cbOf(k) ? cbStrat(cbOf(k), cbVer(k) || cbOf(k).v) : { ...H.AI_PRESETS.intermediate }) : k === "mix" ? { ...st.mix } : { ...H.AI_PRESETS[k] });
const labelOf = (k) => (isCb(k) ? cbLabel(k) : k === "mix" ? "Custom mix" : k === "random" ? "Random" : presetLabel(k));
const slowKey = (k) => (isCb(k) ? false : k === "mix" ? !!st.mix && isSlow(st.mix) : k !== "random" && !!H.AI_PRESETS[k] && isSlow(H.AI_PRESETS[k]));
const seatKey = (i) => { const k = st.seats[i]; return k === "random" || (k === "mix" && st.mix) || (isCb(k) && cbOf(k)) || H.AI_PRESETS[k] ? k : "intermediate"; };
const seatSpec = () => Array.from({ length: st.tseatN }, (_, i) => seatKey(i));
/** v2.0.18 a custom bot's avatar: its emblem in its colour, in a plain ring of that colour. */
function cbAvatar(b, d = 40) {
  const c = b?.color || "#888";
  return `<span class="lb-av lb-cbav" style="--d:${d}px;--pc:${c}">${levelFrame("beginner", d)}<span class="lb-em" style="background:color-mix(in srgb, ${c} 24%, var(--chip));color:color-mix(in srgb, ${c} 75%, var(--ink))">${profileMini(b?.icon || "expert", Math.round(d * 0.55))}</span></span>`;
}
function emblem(k, d = 40) {
  if (isCb(k)) return cbAvatar(cbOf(k), d);
  const key = k === "random" || k === "mix" ? "beginner" : P[k] ? k : "intermediate";
  const inner = k === "random" ? DICE : k === "mix" ? PEN : profileMini(key, Math.round(d * 0.55));
  return `<span class="lb-av" style="--d:${d}px">${levelFrame(key, d)}<span class="lb-em">${inner}</span></span>`;
}
const dotsHtml = (k) => `<span class="lb-dots" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= P[k].level ? "on" : ""}"></i>`).join("")}${P[k].beyond ? `<i class="star"></i>` : ""}</span>`; // lab-131: + the Supers' star
const subOf = (k) => (isCb(k) ? (cbOf(k) ? `${tx("your bot", "je eigen bot")} · v${cbOf(k).v} · ${tx("from", "vanaf")} ${esc(presetLabel(cbOf(k).base))}` : "") : k === "random" ? "draws a different bot every game" : k === "mix" ? "your mix from Analysis" : P[k] ? `${dotsHtml(k)} ${esc(P[k].tagline)}` : "");
const TPLS = [
  ["1v3", (n) => `1 vs ${n - 1}`, (n) => ["expert", ...Array(n - 1).fill("intermediate")], false],
  ["rr", () => "Round robin", (n) => Array.from({ length: n }, (_, i) => ["expert", "builder", "trader", "shark"][i % 4]), false],
  ["mirror", () => "Mirror", (n) => Array.from({ length: n }, (_, i) => (i % 2 ? "intermediate" : "expert")), false],
  ["rand", (n) => `${n} random bots`, (n) => Array(n).fill("random"), false],
  ["randd", () => "Random, all different", (n) => Array(n).fill("random"), true],
];
const tplOn = (t) => { const want = t[2](st.tseatN); return want.every((k, i) => k === seatKey(i)) && (want.includes("random") ? !!st.distinct === t[3] : true); };
const GAMES_ALLOWED = [20, 50, 100, 200];

function specTitle(spec, distinct) {
  if (spec.every((k) => k === "random")) return `${spec.length} random bots${distinct ? ", all different" : ""}`;
  const g = [];
  spec.forEach((k) => { const x = g.find((y) => y.k === k); if (x) x.c += 1; else g.push({ k, c: 1 }); });
  return g.map((x) => `${x.c > 1 ? `${x.c}× ` : ""}${labelOf(x.k)}`).join(" vs ");
}
const MKEY = "colonist.lab.masterMs";
// lab-131 Review (Off / 5 / 10 / All games): what it costs. MEASURED per bot seat on this device after a reviewed game (RVKEY); before that an
// ESTIMATE for a phone: about 1.5 min per bot seat (others129 budget measurement: ~34 real choices per seat, quick 0.34 s and
// deep 2.8 s each on a laptop core, so ~66 s a seat; a phone ~1.4x slower).
const RVKEY = "colonist.lab.revSeatMs", RV_SEAT_PHONE_MS = 90000;
const REVNS = [["0", "Off"], ["5", "5"], ["10", "10"], ["all", "All"]];
/** How many games of a run are reviewed (the first ones). */
const revCount = (revN, games) => (revN === "all" ? games : Math.min(Number(revN) || 0, games));
function revCostText(seats, games) {
  const ms = store(RVKEY), per = (ms || RV_SEAT_PHONE_MS) * seats, tot = (per * games) / 1000;
  const t = (x) => (x < 5400 ? `${Math.max(1, Math.round(x / 60))} min` : `${Math.round(x / 360) / 10} h`);
  return `Reviewing ${games} game${games > 1 ? "s" : ""}: about ${t(tot)} (${t(per / 1000)} a game, ${ms ? "measured on this device" : "estimate for a phone"}), beside the games.`;
}
function renderTournamentSetup() {
  if (!H) return;
  const n = st.tseatN, spec = seatSpec();
  if (sim.running) { // during a run only the button, the progress and Speed change (redrawing could swallow a tap)
    renderRunCard();
    $("#labRun").textContent = `Stop (${sim.done}/${sim.n})`; $("#labRun").classList.add("stop");
    document.querySelectorAll("#paneTournament .lb-tsetup button:not(#labRun):not([data-speed]):not(.lb-ii)").forEach((b) => { b.disabled = true; });
    document.querySelectorAll("#labSpeed button").forEach((b) => { const on = b.dataset.speed === st.speed; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
    return;
  }
  if (fewMap(st.tshape)) st.tseatN = Math.min(4, Math.max(3, st.tseatN)); // Seafarers and the map shapes: 3-4 players
  const rush = st.tmode === "rush";
  seg($("#labNSeats"), [["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"]], st.tseatN, "ns", (v) => { st.tseatN = Number(v); save(); renderTournamentSetup(); }, fewMap(st.tshape) ? ["2", "5", "6"] : []);
  if (fewMap(st.tshape)) $("#labNSeats").querySelectorAll("[disabled]").forEach((b) => { b.title = fewWhy(st.tshape); });
  $("#labTpl").innerHTML = TPLS.map((t) => `<button type="button" class="lb-chip${tplOn(t) ? " on" : ""}" data-tpl="${t[0]}">${esc(t[1](n))}</button>`).join("");
  $("#labTpl").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const t = TPLS.find((x) => x[0] === b.dataset.tpl);
    const seats = t[2](n); st.seats = [...seats, ...st.seats.slice(seats.length)]; st.distinct = t[3]; save(); renderTournamentSetup();
  }));
  $("#labSeatsT").innerHTML = spec.map((k, i) => `<button type="button" class="lb-tseat" data-seat="${i}" style="--seat:${SEAT_COL(i)}" aria-label="Seat ${i + 1}: ${esc(labelOf(k))}. Change"><i></i>${emblem(k, 40)}<b>${esc(labelOf(k))}<small>${subOf(k)}</small></b>${CHEV}</button>`).join("");
  $("#labSeatsT").querySelectorAll("[data-seat]").forEach((b) => b.addEventListener("click", () => openPick(Number(b.dataset.seat))));
  const rands = spec.filter((k) => k === "random").length;
  $("#labDistinctRow").hidden = rands < 2;
  $("#labDistinct").setAttribute("aria-checked", String(!!st.distinct));
  $("#labDistinct").classList.toggle("on", !!st.distinct);
  seg($("#labGames"), GAMES_ALLOWED.map((g) => [g, String(g)]), String(st.games), "g", (v) => { st.games = Number(v); save(); renderTournamentSetup(); });
  seg($("#labTType"), TYPES, st.tmode, "tt", (v) => { st.tmode = v; save(); renderTournamentSetup(); });
  seg($("#labTShape"), SHAPES, st.tshape, "ts", (v) => { st.tshape = v; save(); renderTournamentSetup(); });
  seg($("#labTBoard"), LAYOUTS, st.tboard, "tb", (v) => { st.tboard = v; save(); renderTournamentSetup(); });
  seg($("#labTDice"), DICES, st.tdice, "td", (v) => { st.tdice = v; save(); renderTournamentSetup(); });
  const slowSeat = rush ? spec.findIndex(slowKey) : -1;
  const reviewOk = !rush && st.tshape === "island";
  $("#labTNote").textContent = [fewMap(st.tshape) ? `${fewWhy(st.tshape)} (Players: 3 or 4.)` : "", st.tboard === "beginner" ? beginnerWhy(st.tshape, n) : "",
    rush ? "Rush: every bot builds and trades at once, the dice roll on a clock. A game counts rolls, not turns. Not kept for Replay or the review." : "",
    !reviewOk && !rush ? "The review covers the Island map." : "",
    slowSeat >= 0 ? `Seat ${slowSeat + 1} is a ${labelOf(spec[slowSeat])}: Master and Super Expert search turn by turn, so they cannot play Rush. Pick another bot.` : ""].filter(Boolean).join(" ");
  $("#labTNote").hidden = !$("#labTNote").textContent;
  const rot = st.tseats === "rotate";
  $("#labTSeats").setAttribute("aria-checked", String(rot)); $("#labTSeats").classList.toggle("on", rot);
  seg($("#labSpeed"), SPEEDS, st.speed, "speed", (v) => { st.speed = v; save(); renderTournamentSetup(); });
  seg($("#labRevN"), REVNS, reviewOk ? String(st.revN) : "0", "rn", (v) => { st.revN = v === "all" ? "all" : Number(v); save(); renderTournamentSetup(); }, reviewOk ? [] : REVNS.slice(1).map((x) => x[0]));
  $("#labRevCost").hidden = !st.revN || !reviewOk;
  if (st.revN && reviewOk) $("#labRevCost").textContent = revCostText(n, revCount(st.revN, st.games));
  $("#labRun").disabled = slowSeat >= 0;
  const mayBeSlow = !rush && spec.some((k) => k === "random" ? poolKeys().some(slowKey) : slowKey(k));
  $("#labWatchNote").hidden = !mayBeSlow;
  $("#labRun").textContent = `Start ${st.games} games`; $("#labRun").classList.remove("stop");
  const ms = store(MKEY, sessionStorage);
  const tot = ms ? (ms * st.games) / 1000 : 0;
  $("#labRunNote").textContent = [mayBeSlow ? (masterAvailable() ? "Master and Super Expert seats are slower (Super about 3 s per move), so such games add minutes." : "Master and Super Expert need Web Workers: here they play as the Expert.") : "",
    ms ? `About ${tot < 90 ? `${Math.max(1, Math.round(tot))} s` : `${Math.round(tot / 60)} min`} (from your last run).` : ""].filter(Boolean).join(" ");
  const sum = [st.tmode === "rush" ? "Rush" : tx("Classic", "Klassiek"), (LAYOUTS.find((x) => x[0] === st.tboard) || LAYOUTS[0])[1], diceWord(st.tdice), st.speed === "watch" ? tx("watch", "kijken") : tx("instant", "direct"), st.revN ? tx(`review ${st.revN}`, `terugblik ${st.revN}`) : ""].filter(Boolean).join(" · ");
  $("#labMoreSum").textContent = sum;
  renderRunCard();
}

// the bot picker (a sheet): Random on top, then every preset, strongest first; the Custom mix only when one was saved
let pickSeat = 0;
/** i >= 0: a Tournament seat; -1: the builder's Test opponent; -2 - j: seat j of Watch bots play. */
function openPick(i) {
  pickSeat = i;
  const cur = i >= 0 ? seatKey(i) : i === -1 ? st.testVs || "intermediate" : st.wseats[-2 - i];
  const opt = (k, name, sub, right) => `<button type="button" class="lb-opt${k === cur ? " on" : ""}" data-k="${k}" role="radio" aria-checked="${k === cur}">${emblem(k, 34)}<span><b>${esc(name)}</b><small>${sub}</small></span>${right || ""}</button>`;
  $("#labPickT").textContent = i === -1 ? tx("Test against", "Testen tegen") : i >= 0 ? `Seat ${i + 1}: pick a bot` : tx(`Seat ${-1 - i}: pick a bot`, `Stoel ${-1 - i}: kies een bot`);
  $("#labPickList").innerHTML = (i === -1 ? "" : opt("random", "Random", "draws a different bot every game"))
    + poolKeys().map((k) => opt(k, presetLabel(k), esc(P[k]?.tagline || ""), P[k] ? dotsHtml(k) : "")).join("")
    + CB.filter((b) => !(i === -1 && cb.draft?.id === b.id)).map((b) => opt(`cb:${b.id}`, b.name, subOf(`cb:${b.id}`))).join("")
    + (st.mix && i >= 0 ? opt("mix", "Custom mix", "saved in Analysis") : "");
  $("#labPickList").querySelectorAll(".lb-opt").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.k;
    if (pickSeat === -1) { st.testVs = k; save(); closePick(); renderCBFoot(); return; }
    if (pickSeat < -1) { st.wseats[-2 - pickSeat] = k; save(); closePick(); renderWatchPage(); return; }
    st.seats[pickSeat] = k; save(); closePick(); renderTournamentSetup(); renderRunCard();
  }));
  const d = $("#labPick");
  if (d.showModal) d.showModal(); else d.setAttribute("open", "");
}
function closePick() { const d = $("#labPick"); if (d.close) d.close(); else d.removeAttribute("open"); }

const sim = { n: 20, done: 0, running: false, game: 0, errors: 0, watching: false, restore: true, results: [], cfg: null, curKeys: null, saved: false };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const band = (lo, hi, p, fair) => `<div class="lb-band bar" aria-hidden="true"><span style="left:${lo * 100}%;width:${(hi - lo) * 100}%"></span><u style="left:${fair * 100}%"></u><em style="left:calc(${p * 100}% - 1.5px)"></em></div>`;
const aggRows = () => aggregate(sim.results, labelOf);
const half = (r) => Math.round(((r.hi - r.lo) / 2) * 100);
const CI_MIN = 5; // v2.0.18: below 5 games a bot's win rate is shown as a count, grey, "too few games" (a ±40 band says nothing)
const ciText = (r) => `${Math.round(r.lo * 100)}–${Math.round(r.hi * 100)}`;
/** Per bot: its games in order, W (won) or L, for the result dots. */
function gameDots(key) {
  const out = [];
  sim.results.forEach((g) => g.keys.forEach((k, s2) => { if (k === key) out.push(g.winner === s2 ? 1 : 0); }));
  return out;
}
const dotsRow = (key, c = "var(--accent)") => { const d = gameDots(key), cut = d.slice(-48); return `<span class="lb-wl lx-dots" style="--c:${c}" aria-label="${tx("Wins and losses", "Gewonnen en verloren")}: ${d.filter(Boolean).length}/${d.length}">${d.length > cut.length ? `<small>+${d.length - cut.length}</small>` : ""}${cut.map((w) => `<i class="${w ? "w" : ""}"></i>`).join("")}</span>`; };
/** Win rate by seat (seat 1 plays first): bot × seat, wins/games. */
function seatTable(rows) {
  const ns = Math.max(0, ...sim.results.map((g) => g.keys.length));
  if (!ns || sim.results.length < 2) return "";
  const cell = (key, s2) => { let n = 0, w = 0; sim.results.forEach((g) => { if (g.keys[s2] === key) { n += 1; if (g.winner === s2) w += 1; } }); return n ? `<span class="num${n < CI_MIN ? " few" : ""}">${n < CI_MIN ? `${w}/${n}` : pct(w / n)}</span>` : `<span class="num few">–</span>`; };
  return `<details class="lb-seatbd"><summary>${tx("Per seat", "Per stoel")}</summary><div class="lb-seatt" style="--ns:${ns}"><span></span>${Array.from({ length: ns }, (_, i) => `<span class="hd num">${tx("Seat", "Stoel")} ${i + 1}</span>`).join("")}
    ${rows.map((r) => `<span class="nm">${emblem(r.key, 20)}<span${isCb(r.key) ? " data-nm" : ""}>${esc(r.label)}</span></span>${Array.from({ length: ns }, (_, i) => cell(r.key, i)).join("")}`).join("")}</div>
    <p class="lb-fine">${tx(`Wins per seat, as a share once a bot has played a seat ${CI_MIN} times.`, `Winst per stoel, als percentage zodra een bot ${CI_MIN} keer op die stoel zat.`)}</p></details>`;
}
function tableHtml(rows) {
  // v2.0.18 standings: rank, bot, win rate with its 95% range as a bar (grey "too few games" under 5 games), points, turns, result dots
  const acc = rows.some((r) => r.accN), fair = rows[0]?.fair ?? 0.25, lead = rows.find((r) => r.n >= 1 && r.wins > 0);
  const body = rows.map((r, i) => {
    const few = r.n < CI_MIN;
    const win = few ? `<b class="wp few">${r.wins}/${r.n}</b><small class="few">${tx("too few games", "te weinig potjes")}</small>` : `<b class="wp">${pct(r.p)}</b><small>(${ciText(r)})</small>`;
    const bar = few ? `<div class="lb-cib few" aria-hidden="true"><u style="left:${fair * 100}%"></u></div>`
      : `<div class="lb-cib" aria-hidden="true"><span style="left:${r.lo * 100}%;width:${Math.max(1, (r.hi - r.lo) * 100)}%"></span><u style="left:${fair * 100}%"></u><em style="left:calc(${r.p * 100}% - 1.5px)"></em></div>`;
    const stats = [`${numNl(r.avgVp.toFixed(1))} ${tx("pts", "ptn")}`, `${Math.round(r.avgTurns)} ${sim.cfg?.mode === "rush" ? tx("rolls", "worpen") : tx("turns", "beurten")}`, r.accN ? `${tx("acc.", "nauwk.")} ${numNl(r.acc.toFixed(1))}` : ""].filter(Boolean).join(" · ");
    return `<div class="lb-sr${r === lead && i === 0 ? " lead" : ""}${isCb(r.key) ? " cb" : ""}" data-key="${esc(r.key)}"${isCb(r.key) && cbOf(r.key) ? ` style="--pc:${cbOf(r.key).color}"` : ""}><b class="rk">${i + 1}</b>${emblem(r.key, 30)}<span class="nm"><span${isCb(r.key) ? " data-nm" : ""}>${esc(r.label)}</span><small>${r.n} ${r.n === 1 ? tx("game", "potje") : tx("games", "potjes")} · ${stats}</small></span><span class="wcol">${win}</span>${bar}${dotsRow(r.key)}</div>`;
  }).join("");
  return `<div class="lb-stand2" role="list">${body}</div>
    <p class="lb-fine lb-cileg"><span class="lb-cikey"><i></i></span> ${tx(`likely range of the true win rate (95%), shown from ${CI_MIN} games · the thin line is an even share (${pct(fair)}) · dots: each game, filled = won.`, `waarschijnlijk bereik van de echte winkans (95%), vanaf ${CI_MIN} potjes · de dunne lijn is een gelijk deel (${pct(fair)}) · bolletjes: elk potje, vol = gewonnen.`)}${acc ? ` ${tx("acc. = the Game review's accuracy (deep round).", "nauwk. = de nauwkeurigheid uit de terugblik (diepe ronde).")}` : ""}</p>
    ${seatTable(rows)}`;
}
// ── v2.0.22 (Lab A) the Tournament in three pages: set-up (a short form), running (a plain "is there a winner yet?", the win % over
// the games, standings with ranges, the last games as dots; the board only with Watch live) and finished (podium, verdict,
// what stood out, earlier runs with the same line-up; the games folded away). ──
const LINE_COL = ["#E0453A", "#3F7FE0", "#F08C1E", "#1E9E8E", "#8E5BD0", "#7C8A96", "#C2A01B", "#D0508C"];
/** The bots of the run in a fixed order (first seen), so each keeps its colour while the standings reorder. */
const keyOrder = () => winCurve(sim.results, 1).keys;
const colOf = (key, order = keyOrder()) => (isCb(key) && cbOf(key) ? cbOf(key).color : LINE_COL[Math.max(0, order.indexOf(key)) % LINE_COL.length]);
/** A bot's name in the app language (rows of a stored run carry their label: a deleted custom bot keeps its name). */
const nmOf = (k, l = null) => { const lab = l || labelOf(k); return isCb(k) ? lab : isNl() ? NAME_NL[lab] || lab : lab; };
function standHtml(rows, { order, final = false } = {}) {
  const fair = rows[0]?.fair ?? 0.25;
  const body = rows.map((r, i) => {
    const few = r.n < CI_MIN, c = colOf(r.key, order);
    const win = few ? `<b class="wp few">${r.wins}/${r.n}</b><small class="few">${tx("too few games", "te weinig potjes")}</small>` : `<b class="wp">${pct(r.p)}</b><small>${ciText(r)}</small>`;
    const bar = `<span class="lx-wb" style="--c:${c}" aria-hidden="true">${few ? "" : `<i style="left:${r.lo * 100}%;width:${Math.max(1, (r.hi - r.lo) * 100)}%"></i><u style="left:${r.p * 100}%"></u>`}<s style="left:${fair * 100}%"></s></span>`;
    return `<div class="lb-sr" role="listitem" data-key="${esc(r.key)}"><b class="rk${final && i === 0 && !few ? " gold" : ""}">${i + 1}</b>${emblem(r.key, 34)}<span class="nm"><span${isCb(r.key) ? " data-nm" : ""}>${esc(nmOf(r.key, r.label))}</span>${bar}</span><span class="wcol">${win}</span></div>`;
  }).join("");
  return `<div class="lb-stand2" role="list">${body}</div><p class="lb-fine lb-cileg">${tx(`Bar = likely range (95%). Dashed line = an even share (${pct(fair)}).`, `Balk = waarschijnlijk bereik (95%). Stippellijn = een gelijk deel (${pct(fair)}).`)}</p>`;
}
const timeText = (s) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`);
const etaSec = () => (sim.doneRun ? ((sim.msTotal / sim.doneRun) * (sim.n - sim.done)) / 1000 : null);
/** "Is there a winner yet?" in one or two plain sentences. */
function winnerSay(rows) {
  const w = winnerYet(rows, CI_MIN), L = w.lead ? nmOf(w.lead.key, w.lead.label) : "", N = w.next ? nmOf(w.next.key, w.next.label) : "";
  if (w.kind === "none") return { w, title: tx("One kind of bot only", "Maar één soort bot"), text: tx("Nothing to compare: put different bots at the table.", "Niets te vergelijken: zet verschillende bots aan tafel.") };
  if (w.kind === "few") return { w, title: tx("Too early to tell", "Nog te vroeg"), text: tx(`After ${CI_MIN} games each the ranges start to mean something.`, `Na ${CI_MIN} potjes per bot zeggen de bereiken iets.`) };
  if (w.kind === "clear") {
    const rest = rows.length >= 3 && !diffSig(rows[1], rows[2]).sig ? tx(` ${nmOf(rows[1].key, rows[1].label)} and ${nmOf(rows[2].key, rows[2].label)} are too close to call.`, ` ${nmOf(rows[1].key, rows[1].label)} en ${nmOf(rows[2].key, rows[2].label)} liggen te dicht bij elkaar.`) : "";
    return { w, title: tx(`${L} is clearly the strongest`, `${L} is duidelijk de sterkste`), yes: tx(`Yes. ${L} wins ${w.lead.wins} of ${w.lead.n}; its range stays above everyone else's.`, `Ja. ${L} wint ${w.lead.wins} van ${w.lead.n}; het bereik blijft boven dat van de rest.`) + rest,
      text: tx(`${w.lead.wins} wins of ${w.lead.n}, its range stays above everyone else's.`, `${w.lead.wins} keer gewonnen van ${w.lead.n}, het bereik blijft boven dat van de rest.`) + rest };
  }
  const need = w.need ? (w.need > 2000 ? tx(` ${L} and ${N} are so close that it would take thousands of games.`, ` ${L} en ${N} liggen zo dicht bij elkaar dat het duizenden potjes kost.`) : tx(` After ~${w.need} games we can tell ${L} from ${N}.`, ` Na ~${w.need} potjes weten we of ${L} beter is dan ${N}.`)) : "";
  return { w, title: tx(`${L} leads, no clear winner yet`, `${L} leidt, nog geen duidelijke winnaar`), yes: tx(`Not yet. ${L} leads, but the ranges still overlap.`, `Nog niet. ${L} leidt, maar de bereiken overlappen nog.`) + need,
    text: tx(`${L} leads, but the ranges still overlap.`, `${L} leidt, maar de bereiken overlappen nog.`) + need };
}
/** The win % of every bot over the games (cumulative), as a small line chart. */
function curveSvg(order) {
  const cv = winCurve(sim.results, 30);
  if (cv.pts.length < 2) return "";
  const W2 = 320, H2 = 120, L0 = 30, T0 = 8, B0 = 18, N = cv.pts[cv.pts.length - 1][0];
  const fair = 1 / Math.max(2, Math.max(...sim.results.map((g) => g.keys.length)));
  const top = Math.min(1, Math.max(0.5, Math.ceil((Math.max(...cv.pts.flatMap(([, o]) => Object.values(o).filter((v) => v != null))) + 0.05) * 10) / 10));
  const x = (g) => L0 + ((g / N) * (W2 - L0 - 8)), y = (p) => T0 + (1 - p / top) * (H2 - T0 - B0);
  const grid = [0, fair, top].map((p) => `<line x1="${L0}" x2="${W2 - 4}" y1="${y(p)}" y2="${y(p)}" class="${p === fair ? "fair" : "gl"}"/><text x="${L0 - 4}" y="${y(p) + 3.5}" text-anchor="end">${Math.round(p * 100)}%</text>`).join("");
  const lines = cv.keys.map((k) => { const ps = [[0, fair], ...cv.pts.filter(([g, o]) => o[k] != null && (g >= CI_MIN || N < 2 * CI_MIN)).map(([g, o]) => [g, o[k]])]; const c = colOf(k, order), last = ps[ps.length - 1];
    return `<polyline points="${ps.map(([g, p]) => `${x(g).toFixed(1)},${y(p).toFixed(1)}`).join(" ")}" style="stroke:${c}"/><circle cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="3.5" style="fill:${c}"/>`; }).join("");
  return `<svg class="lb-curve" viewBox="0 0 ${W2} ${H2}" role="img" aria-label="${tx("Win share of each bot over the games", "Winstaandeel van elke bot over de potjes")}">${grid}${lines}<text x="${L0}" y="${H2 - 3}">0</text><text x="${W2 - 6}" y="${H2 - 3}" text-anchor="end">${N}</text></svg>`;
}
function renderStand(final = false) {
  const el = $("#labStand");
  renderRunCard();
  if (!sim.results.length && !sim.running) { el.hidden = true; $("#labWinner").hidden = true; $("#labLastG").hidden = true; return; }
  el.hidden = final;
  if (final) return;
  const rows = aggRows(), order = keyOrder();
  el.innerHTML = `<div class="lt-head"><h2>${tx("Standings so far", "Stand tot nu toe")}</h2><small>${tx("win %", "winst %")}</small></div>
    ${rows.length ? standHtml(rows, { order }) : `<p class="lb-fine">${tx("The first game is on: the standings appear after it.", "Het eerste potje loopt: de stand verschijnt daarna.")}</p>`}`;
  const wy = $("#labWinner"), lg = $("#labLastG");
  wy.hidden = rows.length < 2; lg.hidden = !rows.length;
  if (rows.length >= 2) { const s = winnerSay(rows); wy.innerHTML = `<div class="lt-head"><h2>${tx("Is there a winner yet?", "Is er al een winnaar?")}</h2></div><p class="lb-yes" id="labYet">${esc(s.yes || s.text)}</p>${curveSvg(order)}`; }
  if (rows.length) lg.innerHTML = `<div class="lt-head"><h2>${tx("Last games", "Laatste potjes")}</h2><small>${tx("filled = won", "vol = gewonnen")}</small></div><div class="lb-lastg">${rows.map((r) => `<span class="nm"${isCb(r.key) ? " data-nm" : ""}>${esc(nmOf(r.key, r.label))}</span>${dotsRow(r.key, colOf(r.key, order))}`).join("")}</div>`;
  setHead();
}
function runText(rows, v, title, n) {
  return [`AI Lab · ${title} · ${n} games · ${cfgText(sim.cfg)}`, v.line, ...rows.map((r, i) => `${i + 1}. ${r.label}: ${pct(r.p)} (95% ${ciText(r)}, n=${r.n}), ${r.avgVp.toFixed(1)} points, ${Math.round(r.avgTurns)} turns`)].join("\n");
}
/** v2.0.18 the headline of a finished run: the leader's wins, and whom it beats for sure (95%), else "no clear winner yet". */
function headline(rows) {
  if (rows.length < 2) return { text: tx("One bot type only: nothing to compare.", "Maar één soort bot: niets te vergelijken."), clear: false };
  const L = rows[0];
  const beats = L.n >= CI_MIN ? rows.slice(1).filter((r) => r.n >= CI_MIN && diffSig(L, r).sig && L.p > r.p) : [];
  if (!beats.length) return { text: tx("No clear winner yet: play more games.", "Nog geen duidelijke winnaar: speel meer potjes."), clear: false, L };
  const nm = (r) => (isNl() && !isCb(r.key) ? NAME_NL[r.label] || r.label : r.label);
  const names = beats.length === rows.length - 1 && beats.length > 2 ? tx("all the others", "alle anderen") : beats.slice(0, 3).map(nm).join(", ") + (beats.length > 3 ? ` +${beats.length - 3}` : "");
  return { text: tx(`${L.label} wins ${L.wins} of ${L.n} · significantly better than ${names}`, `${nm(L)} wint ${L.wins} van ${L.n} · duidelijk beter dan ${names}`), clear: true, L };
}
const turnsWord = (mode) => (mode === "rush" ? tx("rolls", "worpen") : tx("turns", "beurten"));
/** "What stood out": 2-3 plain facts from the games. */
function factsHtml(rows, cfg) {
  const F = standOut(sim.results, rows), n1 = (x) => numNl(x.toFixed(1));
  const say = (f) => {
    const nm = f.key ? nmOf(f.key) : "";
    if (f.id === "fast") return tx(`${nm} wins fastest: ${n1(f.a)} ${turnsWord(cfg.mode)} on average when it wins, the next ${n1(f.b)}.`, `${nm} wint het snelst: gemiddeld ${n1(f.a)} ${turnsWord(cfg.mode)} als het wint, de volgende ${n1(f.b)}.`);
    if (f.id === "points") return tx(`${nm} scores the most points (${n1(f.a)} a game) but wins only ${pct(f.b)}.`, `${nm} haalt de meeste punten (${n1(f.a)} per potje) maar wint maar ${pct(f.b)}.`);
    if (f.id === "close") return tx(`${f.a} of ${f.b} games were won by a single point.`, `${f.a} van ${f.b} potjes werden met één punt verschil gewonnen.`);
    if (f.id === "last") return tx(`${nm} came last: ${f.a} wins in ${f.b} games, ${n1(f.c)} points a game.`, `${nm} werd laatste: ${f.a} keer gewonnen in ${f.b} potjes, ${n1(f.c)} punten per potje.`);
    if (f.id === "seat") return tx(`Seat 1 won ${pct(f.a)} of the games (an even share is ${pct(f.b)}).`, `Stoel 1 won ${pct(f.a)} van de potjes (een gelijk deel is ${pct(f.b)}).`);
    return tx(`${nm} averages ${n1(f.a)} points in ${Math.round(f.b)} ${turnsWord(cfg.mode)}.`, `${nm} haalt gemiddeld ${n1(f.a)} punten in ${Math.round(f.b)} ${turnsWord(cfg.mode)}.`);
  };
  const TGT = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>`;
  return F.length ? `<div class="lb-card"><div class="lt-head"><h2>${tx("What stood out", "Wat opviel")}</h2></div><ul class="lx-ul lb-facts">${F.map((f) => `<li>${TGT}<span>${esc(say(f))}</span></li>`).join("")}</ul></div>` : "";
}
const dayOf = (id) => { const d = new Date(id), t = new Date(), y = new Date(t - 864e5); if (d.toDateString() === t.toDateString()) return tx("Today", "Vandaag"); if (d.toDateString() === y.toDateString()) return tx("Yesterday", "Gisteren"); return d.toLocaleDateString(isNl() ? "nl-NL" : undefined, { weekday: "short", day: "numeric", month: "short" }); };
const clock = (id) => new Date(id).toLocaleTimeString(isNl() ? "nl-NL" : undefined, { hour: "2-digit", minute: "2-digit" });
/** Earlier runs with the same line-up (the history), the leader's win share as a bar. */
function earlierHtml(run) {
  const prev = sameLineup(runs, run).slice(0, 4);
  if (!prev.length) return "";
  const list = [run, ...prev];
  return `<div class="lb-card"><div class="lt-head"><h2>${tx("Earlier runs, same line-up", "Eerdere rondes, zelfde opstelling")}</h2></div><div class="lb-earlier">${list.map((r, i) => { const L = r.rows[0]; if (!L) return ""; const c = colOf(L.key, [L.key]);
    return `<span class="d">${esc(i === 0 ? tx("This run", "Deze ronde") : dayOf(r.id))}</span><span class="lx-fill" style="--c:${c}"><i style="width:${Math.round(L.p * 100)}%"></i></span><b${isCb(L.key) ? " data-nm" : ""}>${esc(nmOf(L.key, L.label))} ${pct(L.p)}</b>`; }).join("")}</div><p class="lb-fine">${tx("The leader of each run and its win share. Same boards and dice in every run.", "De leider van elke ronde en zijn winstaandeel. Elke ronde dezelfde borden en worpen.")}</p></div>`;
}
function podiumHtml(rows) {
  const pod = rows.slice(0, 3), order = pod.length === 3 ? [pod[1], pod[0], pod[2]] : pod.length === 2 ? [pod[1], pod[0]] : pod;
  return `<div class="lx-podium lb-podium" style="grid-template-columns:${order.map((r) => (rows.indexOf(r) === 0 ? "1.15fr" : "1fr")).join(" ")}" aria-label="${tx("Podium", "Podium")}">${order.map((r) => { const place = rows.indexOf(r) + 1;
    return `<div class="pc p${place} lb-pod">${emblem(r.key, place === 1 ? 56 : 44)}<b${isCb(r.key) ? " data-nm" : ""}>${esc(nmOf(r.key, r.label))}</b><small>${r.n < CI_MIN ? `${r.wins}/${r.n}` : pct(r.p)}</small><span class="blk" style="height:${place === 1 ? 74 : place === 2 ? 52 : 38}px">${place}</span></div>`; }).join("")}</div>`;
}
/** The finished page: the current run (sim) or a run from the history (`past`). */
function renderSummary(past = null) {
  const el = $("#labSummary");
  const cur = !past;
  if (cur && (!sim.results.length || sim.running)) { el.hidden = true; return; }
  const rows = cur ? aggRows() : past.rows, cfg = cur ? sim.cfg : past.cfg || {};
  const run = cur ? { id: sim.run, spec: cfg.spec, rows, sig: lineupSig(cfg.spec) } : past;
  const s = winnerSay(rows);
  const watchG = cur ? sim.results.find((r) => r.id && s.w.lead && r.keys[r.winner] === s.w.lead.key) || sim.results.find((r) => r.id) : null;
  const more = cur ? Math.min(Math.max(20, cfg.n0 || cfg.n || 100), 100) : 0;
  el.hidden = false;
  el.innerHTML = `<div class="lb-card lb-podcard" data-i18n-skip>${podiumHtml(rows)}<h2 class="lb-vtitle">${esc(s.title)}</h2><p class="lb-verdict v-${s.w.kind === "clear" ? "clear" : "unclear"}" id="labHeadline">${esc(s.text)}</p></div>
    <div class="lb-card" data-i18n-skip><div class="lt-head"><h2>${tx("Final standings", "Eindstand")}</h2><small>${tx("win %", "winst %")}</small></div>${standHtml(rows, { order: rows.map((r) => r.key).sort((a, b) => keyOrder().indexOf(a) - keyOrder().indexOf(b)), final: true })}${cur ? seatTable(rows) : ""}</div>
    ${cur ? factsHtml(rows, cfg) : ""}
    ${cur ? `<div class="lx-btns lb-btnrow">${watchG ? `<button type="button" class="lb-btn" id="labWatchG" data-open="${esc(watchG.id)}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>${tx("Watch a game", "Bekijk een potje")}</button>` : ""}<button type="button" class="lb-btn" id="labMore">+ ${tx(`${more} more`, `${more} meer`)}</button></div>` : ""}
    <div class="lx-btns lb-btnrow"><button type="button" class="lb-btn" id="labNewT">${tx("New tournament", "Nieuw toernooi")}</button><button type="button" class="lb-btn" id="labAgain">${tx("Run again", "Opnieuw")}</button></div>
    <div data-i18n-skip>${earlierHtml(run)}</div>
    ${cur && cfg.revN ? `<p class="lb-fine">${tx(`Review: ${sim.results.filter((r) => r.acc).length} of ${Math.min(cfg.revN, sim.results.length)} games checked${rev.busy ? ", going on" : ""}. Accuracy counts finished reviews only (deep round).`, `Terugblik: ${sim.results.filter((r) => r.acc).length} van ${Math.min(cfg.revN, sim.results.length)} potjes bekeken${rev.busy ? ", loopt nog" : ""}.`)}</p>` : ""}`;
  $("#labNewT").addEventListener("click", () => { ui.setupOpen = true; ui.past = null; if (!cur) go("tournament"); else renderTourney(); scrollTo(0, 0); });
  $("#labAgain").addEventListener("click", () => { if (!cur) applyCfg(past); ui.past = null; runTournament(cur ? {} : { spec: past.spec }); if (!cur) go("tournament"); });
  $("#labMore")?.addEventListener("click", () => { runTournament({ more }); scrollTo(0, 0); });
  $("#labWatchG")?.addEventListener("click", (e) => openGame(e.currentTarget.dataset.open, "replay"));
}
/** Put a stored run's settings back into the set-up (Run again on a past run). */
function applyCfg(r) {
  const c = r.cfg || {};
  st.seats = [...r.spec, ...st.seats.slice(r.spec.length)].map((k) => (isCb(k) ? k.split("@")[0] : k)); st.tseatN = r.spec.length;
  if (c.mode) st.tmode = c.mode; if (c.shape) st.tshape = c.shape; if (c.tboard) st.tboard = c.tboard; if (c.dice) st.tdice = c.dice;
  st.distinct = !!c.distinct; st.tseats = c.rotate === false ? "fixed" : "rotate"; if (GAMES_ALLOWED.includes(r.n)) st.games = r.n; save();
}
async function copyResult() {
  const rows = aggRows(); if (!rows.length) return;
  const t = runText(rows, verdict(rows), specTitle(sim.cfg.spec, sim.cfg.distinct), sim.results.length);
  try { await navigator.clipboard.writeText(t); flash(tx("Result copied", "Uitslag gekopieerd")); } catch (_) { flash(tx("Copy failed", "Kopiëren mislukt")); }
}
function flash(msg) { const el = $("#labFlash"); el.textContent = msg; el.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => { el.hidden = true; }, 1800); }

// the run card: progress, one line of what runs, and Watch live (the board only then, compact)
const ui = { setupOpen: true, past: null };
const diceWord = (d) => ({ random: tx("random dice", "willekeurige worpen"), balanced: tx("balanced dice", "gebalanceerde worpen"), deck: tx("event deck", "gebeurtenissenstapel") }[d || "random"]);
function runLine(c) {
  const nb = new Set(c.spec || []).size;
  return [c.spec?.every((k) => k === "random") ? tx(`${c.spec.length} random bots`, `${c.spec.length} willekeurige bots`) : tx(`${nb} bot${nb > 1 ? "s" : ""}`, `${nb} bot${nb > 1 ? "s" : ""}`), c.rotate === false ? "" : tx("every seat", "elke stoel"), c.mode === "rush" ? "Rush" : "", nmShape(c.shape), diceWord(c.dice)].filter(Boolean).join(" · ");
}
const nmShape = (k) => { const l = SHAPE_NAME[k || "island"] || "Island"; return isNl() ? ({ Island: "Eiland", Seafarers: "Zeevaarders", Lake: "Meer", Isthmus: "Landengte", "Random shape": "Willekeurige vorm", "Random Seafarers": "Willekeurige Zeevaarders" })[l] || l : l; };
function renderRunCard() {
  const el = $("#labRunCard");
  if (!el || !H) return;
  const run = sim.running && !sim.watchOnly;
  document.body.classList.toggle("lb-twatch", run && st.speed === "watch");
  el.hidden = !run;
  if (!run) return;
  const doneNow = sim.done;
  if (el.dataset.mode === "run" && el.querySelector("#labWatchLive")) { // only the numbers change (a redraw could swallow a tap)
    el.querySelector(".lb-progbig i").style.width = `${(doneNow / Math.max(1, sim.n)) * 100}%`;
    el.querySelector(".lb-progbig").setAttribute("aria-valuenow", String(doneNow));
    el.querySelector(".lb-runbig").textContent = tx(`${doneNow} of ${sim.n} games done`, `${doneNow} van ${sim.n} potjes klaar`);
    const wl = el.querySelector("#labWatchLive"), on = !!wt?.tOn(); wl.setAttribute("aria-pressed", String(on)); wl.textContent = on ? tx("Hide", "Verbergen") : tx("Watch live", "Live kijken");
    setHead();
    return;
  }
  el.dataset.mode = "run";
  el.innerHTML = `<div class="lb-prog lb-progbig" role="progressbar" aria-valuemin="0" aria-valuemax="${sim.n}" aria-valuenow="${doneNow}"><i style="width:${(doneNow / Math.max(1, sim.n)) * 100}%"></i></div>
    <div class="lb-runline"><span class="lb-rl" data-i18n-skip>${esc(runLine(sim.cfg || {}))}</span><button type="button" class="lb-link" id="labWatchLive" aria-pressed="${!!wt?.tOn()}">${wt?.tOn() ? tx("Hide", "Verbergen") : tx("Watch live", "Live kijken")}</button></div>
    <span class="lb-runbig lb-fine">${tx(`${doneNow} of ${sim.n} games done`, `${doneNow} van ${sim.n} potjes klaar`)}</span>`;
  // v2.0.23 Watch live: the run's games in the theatre (play / pause / speed, commentary, standings); closing it = Instant for the rest of the run
  $("#labWatchLive").addEventListener("click", () => { if (wt?.tOn()) { wt.tHide(); st.speed = "instant"; save(); } else watchTourney(); el.dataset.mode = ""; renderRunCard(); renderTourney(); });
  setHead();
}

// ── v2.0.22 Build your bot (its own page): a character card, the 11 knobs in 3 groups with plain lines (a line marks where the base
// bot stands), "how it would play here" on a real position (its pick next to the base bot's, again when a knob moves), Save makes a
// new version, Test plays a short tournament against a bot you choose. Bots are saved on this phone (src/lab-custom.js). ──
const KGROUPS = [["Building", "Bouwen", ["expansion", "patience", "prod", "road", "port"]], ["Trading", "Handel", ["trading", "margin", "devCards", "card"]], ["Opponents", "Tegenstanders", ["awareness", "leader"]]];
const KENDS = { expansion: [["low", "high"], ["laag", "hoog"]], trading: [["never", "eager"], ["nooit", "gretig"]], margin: [["easy", "picky"], ["makkelijk", "kieskeurig"]],
  devCards: [["never", "plans them"], ["nooit", "plant ze"]], card: [["low", "high"], ["laag", "hoog"]], awareness: [["plays alone", "reads all"], ["speelt alleen", "leest alles"]],
  leader: [["ignores", "hunts"], ["negeert", "jaagt"]], patience: [["builds now", "saves up"], ["bouwt nu", "spaart"]], road: [["close", "far"], ["dichtbij", "ver"]],
  prod: [["points", "income"], ["punten", "inkomen"]], port: [["ignores", "loves"], ["negeert", "dol op"]] };
const cb = { edit: null, draft: null, msg: "", tab: 0, vers: false, prev: null, prevT: 0 };
const cbSave = () => saveBots(localStorage, CB);
const usedInRun = (id) => sim.running && (sim.cfg?.spec || []).includes(`cb:${id}`);
/** Open the builder on a bot ("new": a fresh one). */
function cbStartEdit(id) {
  if (id === "new" || (!id && !CB.length)) {
    const n = CB.length + 1;
    cb.draft = { id: newId(), name: n > 1 ? `${tx("My bot", "Mijn bot")} ${n}` : tx("My bot", "Mijn bot"), base: "expert", icon: CB_ICONS[(n - 1) % CB_ICONS.length], color: CB_COLORS[(n - 1) % CB_COLORS.length], knobs: {}, v: 0, vers: {} };
  } else { const b = CB.find((x) => x.id === id) || CB.find((x) => x.id === st.cbLast) || CB[0]; if (!b) return cbStartEdit("new"); cb.draft = JSON.parse(JSON.stringify(b)); }
  cb.edit = cb.draft.id; cb.msg = ""; cb.vers = false;
  if (cb.draft.v) { st.cbLast = cb.draft.id; save(); }
  if (route0.page === "build" && (route0.arg || "") !== (cb.draft.v ? cb.draft.id : "")) history.replaceState(history.state, "", `#build${cb.draft.v ? `/${cb.draft.id}` : ""}`);
  renderCB();
}
const LEVEL_NL = { simple: "Laag", medium: "Midden", complex: "Hoog", none: "Nooit", conservative: "Voorzichtig", balanced: "Eerlijk", expert: "Scherp", aggressive: "Gretig", reactive: "Als handig", strategic: "Strategisch", basic: "Midden", advanced: "Hoog" };
const NAME_NL = { Basic: "Basis", Advanced: "Gevorderd", Expert: "Expert", Builder: "Bouwer", Trader: "Handelaar", Shark: "Haai", Master: "Meester", "Super Expert": "Superexpert", "Super Expert+": "Superexpert+", Grandmaster: "Grootmeester", Simple: "Simpel", Random: "Willekeurig", "Custom mix": "Eigen mix", "Deleted bot": "Verwijderde bot" };
/** A preset's name in the app language (inside the custom bot editor, which the page localizer leaves alone). */
const pName = (k) => { const l = presetLabel(k); return isNl() ? NAME_NL[l] || l : l; };
function knobLevelWord(x, s) {
  if (x.kind === "dial") return isNl() ? LEVEL_NL[s[x.k]] || s[x.k] : levelLabel(s[x.k]);
  const m = s.w?.[x.k] ?? 1;
  return m === 1 ? tx("as base", "als de startbot") : `×${numNl(m)}`;
}
const signed = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "");
function knobParts(x, d) {
  const s = strategyOf(d, H.AI_PRESETS), pos = knobPos(x, d, H.AI_PRESETS), bpos = knobPos(x, { ...d, knobs: {} }, H.AI_PRESETS), n = x.kind === "dial" ? x.levels.length : x.steps.length;
  return { s, pos, bpos, n, say: knobSay(x, s, isNl()) };
}
function knobHtml(x, d) {
  const { pos, bpos, n, say, s } = knobParts(x, d), at = (i) => `${(i / (n - 1)) * 100}%`, ends = KENDS[x.k]?.[isNl() ? 1 : 0] || ["", ""];
  return `<div class="lx-sl lb-knob${say.off ? " off" : ""}" data-knob="${x.k}">
    <div class="tp"><label for="cbk-${x.k}">${esc(isNl() ? x.nl : x.en)}</label><output id="cbo-${x.k}" class="${pos !== bpos ? "chg" : ""}" title="${esc(knobLevelWord(x, s))}">${signed(pos - bpos)}</output></div>
    <div class="lb-trk"><span class="lb-rail">${Array.from({ length: n }, (_, i) => `<i style="left:${at(i)}"></i>`).join("")}<span class="fill" style="left:${at(Math.min(pos, bpos))};width:${(Math.abs(pos - bpos) / (n - 1)) * 100}%"></span><span class="base" style="left:${at(bpos)}"></span></span>
      <input type="range" id="cbk-${x.k}" data-k="${x.k}" min="0" max="${n - 1}" step="1" value="${pos}" aria-describedby="cbs-${x.k}" aria-valuetext="${esc(knobLevelWord(x, s))}" /></div>
    <div class="ends"><span>${esc(ends[0])}</span><span>${esc(ends[1])}</span></div>
    <small class="lb-say say" id="cbs-${x.k}">${esc(say.text)}${say.off ? ` <em>(${esc(say.off)})</em>` : ""}</small></div>`;
}
/** Up to 3 plain tags for the card ("patient", "hunts the leader", "no trades"), from what differs from a plain bot. */
function traits(s) {
  const w = s.w || {}, T = [];
  const add = (en, nl) => { if (T.length < 3) T.push(tx(en, nl)); };
  if (s.trading === "none") add("no trades", "ruilt niet"); else if (s.trading === "aggressive") add("eager trader", "gretige handelaar");
  if ((w.leader ?? 1) > 1 && s.awareness !== "none") add("hunts the leader", "jaagt op de leider"); else if (s.awareness === "none") add("ignores the score", "let niet op de stand");
  if ((w.patience ?? 1) > 1) add("patient", "geduldig"); else if ((w.patience ?? 1) < 1) add("impatient", "ongeduldig");
  if ((w.prod ?? 1) > 1) add("income first", "eerst inkomen"); else if ((w.prod ?? 1) < 1) add("points first", "eerst punten");
  if ((w.road ?? 1) < 1) add("long roads", "lange wegen"); else if ((w.road ?? 1) > 1) add("stays close", "blijft dichtbij");
  if ((w.port ?? 1) > 1) add("loves harbours", "dol op havens"); else if (w.port === 0) add("ignores harbours", "negeert havens");
  if (s.devCards === "none") add("no cards", "geen kaarten"); else if (s.devCards === "strategic" && (w.card ?? 1) > 1) add("card player", "kaartspeler");
  if (s.expansion === "simple") add("builds at once", "bouwt meteen");
  return T;
}
/** The newest run in the history where this bot (any version, or version v) played: { p, run }. */
function cbResult(id, v = null) {
  for (const r of runs) { const row = r.rows.find((x) => isCb(x.key) && cbId(x.key) === id && (v == null || (cbVer(x.key) || 1) === v)); if (row) return { p: row.p, n: row.n, run: r, row }; }
  return null;
}
const vsText = (k, n = 3) => tx(`${n}× ${nmOf(k)}`, `${n}× ${nmOf(k)}`);
function oppOf(run, id) { const o = run.spec.filter((k) => !(isCb(k) && cbId(k) === id)); const u = [...new Set(o)]; return u.length === 1 ? vsText(u[0], o.length) : u.map((k) => nmOf(k)).join(", "); }
function cbEditorHtml(d) {
  const live = usedInRun(d.id) && d.v > 0, s = strategyOf(d, H.AI_PRESETS), res = d.v ? cbResult(d.id) : null;
  const sub = [tx(`based on ${pName(d.base)}`, `vanaf ${pName(d.base)}`), res ? `${pct(res.p)} ${tx("vs", "tegen")} ${oppOf(res.run, d.id)}` : ""].filter(Boolean).join(" · ");
  const g = KGROUPS[cb.tab] || KGROUPS[0], others = KGROUPS.filter((x) => x !== g).reduce((a, x) => a + x[2].length, 0);
  const nextG = Math.min(sim.n, sim.game + 1);
  return `<div class="lb-cbed" data-i18n-skip>
    ${CB.length ? `<div class="lb-cbtabs" role="list">${CB.map((b) => `<button type="button" class="lb-bchip${cb.edit === b.id ? " on" : ""}" data-cbedit="${b.id}">${cbAvatar(b, 22)}<span data-nm>${esc(b.name)}</span></button>`).join("")}<button type="button" class="lb-bchip ghost${d.v ? "" : " on"}" id="cbNew">+ ${tx("New bot", "Nieuwe bot")}</button></div>` : ""}
    ${cb.vers ? versHtml(d) : ""}
    <div class="lx-charcard" style="--cc:${d.color}">${cbAvatar(d, 72)}<div class="cc"><h2 data-nm>${esc(d.name)}</h2><small>${esc(sub)}</small><span class="lx-chips">${traits(s).map((t) => `<span class="lx-pill">${esc(t)}</span>`).join("")}</span></div></div>
    <details class="lb-look"${d.v ? "" : " open"}><summary>${tx("Name, look and starting bot", "Naam, uiterlijk en startbot")}</summary>
      <label class="lb-cbname"><span>${tx("Name", "Naam")}</span><input id="cbName" type="text" maxlength="24" value="${esc(d.name)}" autocomplete="off" /></label>
      <div class="lb-row"><span>${tx("Start from", "Start vanaf")}</span><div class="lb-seg lb-wrap" id="cbBase" role="radiogroup" aria-label="${tx("Start from", "Start vanaf")}"></div></div>
      <div class="lb-row"><span>${tx("Look", "Uiterlijk")}</span><div class="lb-looks"><div class="lb-icons" role="radiogroup" aria-label="${tx("Avatar", "Avatar")}">${CB_ICONS.map((ic) => `<button type="button" role="radio" aria-checked="${ic === d.icon}" class="lb-icon${ic === d.icon ? " on" : ""}" data-icon="${ic}" aria-label="${esc(P[ic]?.label || ic)}">${profileMini(ic, 20)}</button>`).join("")}</div>
        <div class="lb-cols" role="radiogroup" aria-label="${tx("Colour", "Kleur")}">${CB_COLORS.map((c) => `<button type="button" role="radio" aria-checked="${c === d.color}" class="lb-colr${c === d.color ? " on" : ""}" data-col="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("")}</div></div></div>
      ${d.v > 0 ? `<button type="button" class="lb-link lb-danger" id="cbDel"${usedInRun(d.id) ? " disabled" : ""}>${tx("Delete this bot", "Deze bot verwijderen")}</button>` : ""}
    </details>
    <div class="lx-seg lb-ktabs" role="tablist">${KGROUPS.map(([en, nl], i) => `<button type="button" role="tab" aria-selected="${i === cb.tab}" class="${i === cb.tab ? "on" : ""}" data-ktab="${i}">${tx(en, nl)}</button>`).join("")}</div>
    <div class="lb-card lb-knobs">${KGROUPS.map(([, , ks], i) => `<div class="lb-kgrp"${i === cb.tab ? "" : " hidden"}>${ks.map((k) => knobHtml(KNOBS.find((x) => x.k === k), d)).join("")}</div>`).join("")}
      <p class="lb-fine">${tx(`Line = where ${pName(d.base)} stands. ${others} more knobs under the other tabs.`, `Streep = waar ${pName(d.base)} staat. Nog ${others} knoppen onder de andere tabs.`)}</p></div>
    ${live ? `<p class="lb-livenote" role="status">${tx(`Live: this bot is in the running tournament. Save makes v${d.v + 1}; it plays from game ${nextG} (the next game). Games before stay counted as v${d.v}.`, `Live: deze bot speelt in het lopende toernooi. Bewaren maakt v${d.v + 1}; die speelt vanaf potje ${nextG} (het volgende). Eerdere potjes blijven bij v${d.v}.`)}</p>` : ""}
  </div>`;
}
function versHtml(d) {
  const vs = Object.keys(d.vers || {}).map(Number).sort((a, b) => b - a);
  if (!vs.length) return `<div class="lb-card lb-vers"><p class="lb-fine">${tx("No versions yet: Save makes version 1.", "Nog geen versies: Bewaren maakt versie 1.")}</p></div>`;
  return `<div class="lb-card lb-vers"><div class="lt-head"><h2>${tx("Versions", "Versies")}</h2><small>${tx("every saved change", "elke bewaarde wijziging")}</small></div>${vs.map((v) => { const r = cbResult(d.id, v);
    return `<div class="lx-row"><span class="grow"><b>v${v}${v === d.v ? ` · ${tx("now", "nu")}` : ""}</b><span>${r ? `${pct(r.p)} ${tx("vs", "tegen")} ${esc(oppOf(r.run, d.id))} · ${esc(dayOf(r.run.id))}` : tx("not tested yet", "nog niet getest")}</span></span>${v === d.v ? "" : `<button type="button" class="lb-btn lx-btn sm" data-usev="${v}">${tx("Use", "Gebruik")}</button>`}</div>`; }).join("")}</div>`;
}
const cbDirty = (d) => { const old = CB.find((b) => b.id === d.id); return !old || !sameStrat(strategyOf(d, H.AI_PRESETS), old.vers[old.v] || strategyOf(old, H.AI_PRESETS)) || old.name !== d.name || old.icon !== d.icon || old.color !== d.color; };
function renderCBFoot() {
  const el = $("#labCBFoot"), d = cb.draft;
  if (!el || !d) return;
  const dirty = cbDirty(d), live = usedInRun(d.id) && d.v > 0;
  const vs = st.testVs && (H.AI_PRESETS[st.testVs] || (isCb(st.testVs) && cbOf(st.testVs))) ? st.testVs : "intermediate";
  el.innerHTML = `<div data-i18n-skip class="lb-cbfoot">${cb.msg ? `<p class="lb-fine lb-cbmsg" role="status">${esc(cb.msg)}</p>` : ""}
    <button type="button" class="lb-btn${dirty ? " primary" : ""}" id="cbSave"${dirty ? "" : " disabled"}>${live ? tx("Apply from next game", "Toepassen vanaf volgend potje") : dirty ? (d.v ? tx(`Save as version ${d.v + 1}`, `Bewaren als versie ${d.v + 1}`) : tx("Save bot", "Bot bewaren")) : tx(`Saved · version ${d.v}`, `Bewaard · versie ${d.v}`)}</button>
    <div class="lb-testrow"><button type="button" class="lb-btn${dirty ? "" : " primary"}" id="cbTest"${sim.running ? " disabled" : ""}><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>${tx(`Test: 50 games vs 3× ${nmOf(vs)}`, `Test: 50 potjes tegen 3× ${nmOf(vs)}`)}</button><button type="button" class="lb-btn" id="cbVs" aria-label="${tx("Choose the opponent", "Kies de tegenstander")}">${emblem(vs, 26)}</button></div></div>`;
  $("#cbSave").addEventListener("click", cbDoSave);
  $("#cbTest").addEventListener("click", cbTest);
  $("#cbVs").addEventListener("click", () => openPick(-1));
}
function cbDoSave() {
  const d = cb.draft, strat = strategyOf(d, H.AI_PRESETS), old = CB.find((b) => b.id === d.id);
  d.name = (d.name || "").trim() || tx("My bot", "Mijn bot");
  if (!old) { d.v = 1; d.vers = { 1: strat }; CB.push(d); cb.msg = tx(`${d.name} saved. Test it, or pick it for a seat in a Tournament.`, `${d.name} bewaard. Test hem, of kies hem voor een stoel in een toernooi.`); }
  else {
    const was = old.v;
    if (!sameStrat(strat, old.vers[old.v] || strategyOf(old, H.AI_PRESETS))) { d.v = old.v + 1; d.vers = { ...old.vers, [d.v]: strat }; }
    Object.assign(old, JSON.parse(JSON.stringify(d)));
    cb.msg = old.v === was ? tx("Saved (name and look; the play is unchanged).", "Bewaard (naam en uiterlijk; het spel is hetzelfde).")
      : usedInRun(old.id) ? tx(`v${old.v} saved: it plays from game ${Math.min(sim.n, sim.game + 1)}. The standings show v${was} and v${old.v} apart.`, `v${old.v} bewaard: speelt vanaf potje ${Math.min(sim.n, sim.game + 1)}. De stand toont v${was} en v${old.v} apart.`)
        : tx(`v${old.v} saved.`, `v${old.v} bewaard.`);
  }
  cbSave();
  st.cbLast = d.id; save();
  cb.draft = JSON.parse(JSON.stringify(CB.find((b) => b.id === d.id)));
  if (route0.page === "build") history.replaceState(history.state, "", `#build/${d.id}`);
  renderCB(); if (sim.running) renderStand();
  return true;
}
/** Test it: save, then 50 games against 3 of the chosen bot. */
function cbTest() {
  if (sim.running) return;
  if (cbDirty(cb.draft)) cbDoSave();
  const vs = st.testVs && (H.AI_PRESETS[st.testVs] || (isCb(st.testVs) && cbOf(st.testVs))) ? st.testVs : "intermediate";
  st.tseatN = 4; st.seats = [`cb:${cb.draft.id}`, vs, vs, vs, ...st.seats.slice(4)]; st.games = 50; st.distinct = false; save();
  go("tournament");
  runTournament();
}
function renderCB() {
  const el = $("#labCBCard");
  if (!el || !H) return;
  if (!cb.draft) { cbStartEdit(st.cbLast || null); return; }
  const d = cb.draft;
  el.innerHTML = cbEditorHtml(d);
  el.querySelector("#cbNew")?.addEventListener("click", () => cbStartEdit("new"));
  el.querySelectorAll("[data-cbedit]").forEach((b) => b.addEventListener("click", () => cbStartEdit(b.dataset.cbedit)));
  el.querySelectorAll("[data-ktab]").forEach((b) => b.addEventListener("click", () => { cb.tab = Number(b.dataset.ktab); renderCB(); }));
  el.querySelectorAll("[data-usev]").forEach((b) => b.addEventListener("click", () => { const s = d.vers[Number(b.dataset.usev)]; if (!s) return; d.knobs = knobsFrom(s); cb.msg = tx(`Knobs set to v${b.dataset.usev}. Save makes it the newest version.`, `Knoppen op v${b.dataset.usev}. Bewaren maakt er de nieuwste versie van.`); cb.vers = false; renderCB(); }));
  seg($("#cbBase"), CB_BASES.map((k) => [k, pName(k)]), d.base, "cbb", (v) => { d.base = v; d.knobs = {}; cb.msg = tx(`Knobs set back to ${pName(v)}.`, `Knoppen terug naar ${pName(v)}.`); renderCB(); });
  $("#cbName").addEventListener("input", (e) => { d.name = e.target.value.slice(0, 24); el.querySelector(".lx-charcard h2").textContent = d.name; renderCBFoot(); });
  el.querySelectorAll("[data-icon]").forEach((b) => b.addEventListener("click", () => { d.icon = b.dataset.icon; renderCB(); }));
  el.querySelectorAll("[data-col]").forEach((b) => b.addEventListener("click", () => { d.color = b.dataset.col; renderCB(); }));
  el.querySelectorAll(".lb-knob input").forEach((inp) => inp.addEventListener("input", () => {
    const x = KNOBS.find((k) => k.k === inp.dataset.k), i = Number(inp.value);
    d.knobs = { ...d.knobs, [x.k]: x.kind === "dial" ? x.levels[i] : x.steps[i] };
    // only the words and marks change (the slider keeps the finger); a dial can switch other knobs on or off, so all rows are refreshed
    KNOBS.forEach((y) => { const row = el.querySelector(`[data-knob="${y.k}"]`); if (!row) return; const k2 = knobParts(y, d), at = (j) => `${(j / (k2.n - 1)) * 100}%`;
      row.classList.toggle("off", !!k2.say.off); row.querySelector(".lb-say").innerHTML = `${esc(k2.say.text)}${k2.say.off ? ` <em>(${esc(k2.say.off)})</em>` : ""}`;
      const o = row.querySelector("output"); o.textContent = signed(k2.pos - k2.bpos); o.classList.toggle("chg", k2.pos !== k2.bpos); o.title = knobLevelWord(y, k2.s);
      const f = row.querySelector(".fill"); f.style.left = at(Math.min(k2.pos, k2.bpos)); f.style.width = `${(Math.abs(k2.pos - k2.bpos) / (k2.n - 1)) * 100}%`; row.querySelector("input").setAttribute("aria-valuetext", knobLevelWord(y, k2.s)); });
    const s2 = strategyOf(d, H.AI_PRESETS); el.querySelector(".lx-charcard .lx-chips").innerHTML = traits(s2).map((t) => `<span class="lx-pill">${esc(t)}</span>`).join("");
    renderCBFoot(); cbPreviewSoon();
  }));
  $("#cbDel")?.addEventListener("click", () => {
    if (!confirm(tx(`Delete ${d.name}?`, `${d.name} verwijderen?`))) return;
    CB = CB.filter((b) => b.id !== d.id); cbSave();
    st.seats = st.seats.map((k) => (k === `cb:${d.id}` ? "intermediate" : k)); if (st.fbBot === `cb:${d.id}`) setFbBot("intermediate"); st.cbLast = null; save();
    cb.edit = null; cb.draft = null; renderCB(); renderTournamentSetup();
  });
  renderCBFoot();
  cbPreviewSoon();
  setHead();
}
/** A version's strategy as knob settings (dials as they are, weights as multipliers). */
function knobsFrom(s) { const k = {}; KNOBS.forEach((x) => { k[x.k] = x.kind === "dial" ? s[x.k] : s.w?.[x.k] ?? 1; }); return k; }
// how it would play here: the bot's pick on a real position (your last game, else a sample), next to the base bot's
function cbPreviewSoon() { clearTimeout(cb.prevT); cb.prevT = setTimeout(cbPreview, 180); }
async function cbPreview() {
  const el = $("#labCBPrev"), d = cb.draft;
  if (!el || !d || route0.page !== "build") return;
  const pos = await firstPos();
  if (route0.page !== "build" || cb.draft !== d) return;
  if (!pos || sim.watching) { el.innerHTML = `<div class="lb-card"><div class="lt-head"><h2>${tx("How it would play here", "Hoe hij hier zou spelen")}</h2></div><p class="lb-fine">${tx("No position to show yet.", "Nog geen stelling om te tonen.")}</p></div>`; return; }
  showPos(pos, "build");
  const pid = pos.rec.pid, mode = modeOf(pos.rec), s1 = strategyOf(d, H.AI_PRESETS), s0 = strategyOf({ ...d, knobs: {} }, H.AI_PRESETS);
  const r0 = view._labExplain(mode, pid, s0), r1 = view._labExplain(mode, pid, s1); // (the board keeps the last: your bot's)
  const a1 = pickText(r1), a0 = pickText(r0), same = a1 === a0;
  const changed = KNOBS.filter((x) => { const k = knobParts(x, d); return k.pos !== k.bpos; });
  el.innerHTML = `<div class="lb-card lb-prev" data-i18n-skip><div class="lt-head"><h2>${tx("How it would play here", "Hoe hij hier zou spelen")}</h2><small>${esc(pos.title)}</small></div>
    <ul class="lx-ul"><li><span class="lx-n gold">1</span><span><b>${esc(d.name)}:</b> ${esc(a1)}</span></li>${same ? "" : `<li><span class="lx-n">2</span><span><b>${esc(pName(d.base))}:</b> ${esc(a0)}</span></li>`}</ul>
    <p class="lb-fine">${same ? tx(`Same pick as ${pName(d.base)} here.`, `Hier dezelfde keuze als ${pName(d.base)}.`) : changed.length === 1 ? tx(`${changed[0].en} ${signed(knobParts(changed[0], d).pos - knobParts(changed[0], d).bpos)} changed its pick.`, `${changed[0].nl} ${signed(knobParts(changed[0], d).pos - knobParts(changed[0], d).bpos)} veranderde de keuze.`) : tx("Your changes changed its pick.", "Je wijzigingen veranderden de keuze.")} ${tx("The board shows its scores.", "Het bord toont de scores.")}</p></div>`;
}
const pickText = (r) => { const t = r?.tree; if (!t) return r?.title || tx("nothing to do", "niets te doen"); const plan = t.target && !String(t.action).includes(t.target) ? ` (${tx("plan", "plan")}: ${t.target})` : ""; return `${t.action}${plan}`; };

// the history of finished runs (src/lab-runs.js); the hand-saved runs of before v2.0.22 come along once
const RKEY = "colonist.lab.runs";
let runs = (() => { try { const r = loadRuns(localStorage); if (r.length) return r; const old = fromOld(store(RKEY)); if (old.length) saveRuns(localStorage, old); return old.slice(0, 20); } catch (_) { return []; } })();
function recordRun() {
  if (!sim.results.length || !sim.cfg || sim.watchOnly) return;
  const c = sim.cfg;
  runs = addRun(runs, { id: sim.run, end: Date.now(), n: sim.results.length, spec: c.spec, cfg: { mode: c.mode, shape: c.shape, tboard: c.tboard, dice: c.dice, rotate: c.rotate, distinct: c.distinct, nSeats: c.nSeats }, rows: aggRows() });
  saveRuns(localStorage, runs);
}

// lab-137 The run's progress is a compact bar ABOVE the board (game k/N, done, turn, who is thinking, time, Full screen,
// Stop); under the board each seat's bot and points in its colour (the leader outlined) and the last move. Before a run,
// on the Tournament pane, the bar says what the board is (your Analysis board). Watch full screen shows the same game on
// the normal game screen (index.html?lab=watch, a spectator) under a thin lab bar.
const mmss = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const shortOf = (k) => ({ superplus: "Super+", super: "Super", grandmaster: "Grandm.", mix: "Mix", intermediate: "Interm." }[k] || labelOf(k));
/** The bots' names for a seat list (the same bot twice: "Expert", "Expert 2"). */
function seatNames(keys, short = false) {
  const seen = {};
  return keys.map((k) => { const l = short ? shortOf(k) : labelOf(k); seen[l] = (seen[l] || 0) + 1; return seen[l] > 1 ? `${l} ${seen[l]}` : l; });
}
const LOG_NOISE = /^(Session restored|Initial placement complete|Game (saved|loaded))/; // (the lab's own loads, not moves)
/** A log line with the sim seats' names replaced by the bots' names. */
const renameText = (t, old, names) => old.reduce((x, o, i) => (o && o !== names[i] ? x.split(o).join(names[i]) : x), String(t || ""));
/** The watched game's position for the full-screen page: bots' names (panels and ticker), every seat a bot, no end screen. */
function watchState(state, keys) {
  const names = seatNames(keys), old = (state.players || []).map((p) => p.name);
  (state.players || []).forEach((p, i) => { p.name = names[i] || p.name; p.isHuman = false; });
  state.logEntries = (state.logEntries || []).filter((e) => !LOG_NOISE.test(e?.text || "")).map((e) => ({ ...e, text: renameText(e.text, old, names) }));
  state.winnerId = null;
  return state;
}
const full = { open: false, g: null, pending: null };
const FULL_MS = { 1: 900, 2: 400, 4: 150 };
const FULL_SPEEDS = [["1", "1×"], ["2", "2×"], ["4", "4×"]];
/** Hand the full-screen page the game's position (stateOf: a function, called only when it is open). */
function feedFull(stateOf) {
  if (!full.open) return;
  full.pending = stateOf;
  if (!full.g) return;
  try { full.g._watchShow(watchState(stateOf(), sim.curKeys || [])); } catch (e) { console.warn("lab full", e); }
}
async function openFull() {
  const el = $("#labFull"), f = $("#labFullFrame");
  if (!f.src) f.src = "./index.html?lab=watch";
  if (st.speed !== "watch") { st.speed = "watch"; save(); renderTournamentSetup(); } // full screen is for watching: the games are paced
  full.open = true; el.hidden = false;
  document.body.classList.add("lb-fullon");
  renderFullBar();
  if (!full.g) { full.g = await waitEngine(f); if (full.pending) feedFull(full.pending); }
}
function closeFull() { full.open = false; $("#labFull").hidden = true; document.body.classList.remove("lb-fullon"); }
function renderFullBar(head = "") {
  if (!full.open) return;
  seg($("#labFullSpeed"), FULL_SPEEDS, String(st.fullSpeed || 1), "fs", (v) => { st.fullSpeed = Number(v); save(); renderFullBar(head); });
  $("#labFullInfo").innerHTML = sim.running || head ? `<b>Game ${sim.game}/${sim.n}</b> · ${sim.done} done<span>${esc(head)}</span>` : `<b>Run over</b><span>${sim.done} games played</span>`;
  $("#labFull .lb-wbar i").style.width = `${(sim.done / Math.max(1, sim.n)) * 100}%`;
}
function renderWatch(g, final = null) {
  const el = $("#labWatch"), board = $(".lb-board"), score = $("#labScore"), lastEl = $("#labLast");
  renderLegend();
  const fade = (on) => document.querySelectorAll(".lb-read, .lb-tools").forEach((x) => x.classList.toggle("lb-faded", on));
  if (!sim.running && final === null) {
    board.classList.remove("lb-blind");
    fade(false);
    const idle = false; // v2.0.22 the board shows on the Tournament page only with Watch live
    el.hidden = !idle; score.hidden = true; lastEl.hidden = true;
    el.classList.toggle("lb-widle", idle);
    if (idle) el.innerHTML = `<span class="lb-winfo"><b>${tx("Your Analysis board", "Je analysebord")}</b><span class="lb-wt">${tx("Start a run: with Watch, the games play here.", "Start een ronde: met Kijken spelen de potjes hier.")}</span></span>`;
    renderFullBar();
    return;
  }
  el.classList.remove("lb-widle");
  const live = sim.live || {};
  const keys = sim.curKeys || [];
  const vps = g ? g._labSimInfo().players.map((p) => p.vp) : live.vp || [];
  const turn = g ? g.turn : live.turn;
  const setup = g ? !!g.setupPhase : !!live.setup;
  const think = live.think != null && sim.slow ? `${labelOf(keys[live.think] || "")} ${tx("thinking", "denkt na")}` : "";
  const head = final !== null ? (final < 0 ? tx("No winner", "Geen winnaar") : `${labelOf(keys[final] || "?")} ${tx("wins", "wint")}`)
    : turn == null ? tx("starting…", "begint…") : setup ? tx("set-up", "opbouw") : `${tx("turn", "beurt")} ${turn}`;
  const time = sim.gameT0 && final === null ? mmss(performance.now() - sim.gameT0) : "";
  const line = [head, think, time].filter(Boolean).join(" · ");
  if (!el.querySelector(".lb-wbar")) el.innerHTML = `<span class="lb-winfo"></span><button type="button" class="lb-wstop" data-full aria-label="Watch the game full screen">${tx("Full screen", "Volledig scherm")}</button><button type="button" class="lb-wstop" data-stop aria-label="Stop the tournament">Stop</button><span class="lb-wbar" aria-hidden="true"><i></i></span>`;
  el.querySelector(".lb-winfo").innerHTML = `<b>${tx("Game", "Potje")} ${sim.game}/${sim.n} <small class="lb-wt">· ${sim.done} ${tx("done", "klaar")}</small></b><span class="lb-wt">${esc(line)}</span>`;
  el.querySelector(".lb-wbar i").style.width = `${(sim.done / sim.n) * 100}%`;
  el.hidden = false;
  // the score row: bot, points, the leader (or the winner) outlined
  const names = seatNames(keys, true), top = Math.max(0, ...vps);
  score.style.setProperty("--n", String(vps.length || 4));
  score.innerHTML = vps.map((vp, id) => `<span class="lb-ss${final != null && id === final ? " won" : final == null && vp === top && vps.filter((x) => x === top).length === 1 ? " lead" : ""}" style="--seat:${view.players[id]?.color || SEAT_COL(id)}" title="${esc(labelOf(keys[id] || ""))}"><i></i><span class="lb-scn">${esc(names[id] || "")}</span><b>${vp}</b></span>`).join("");
  score.hidden = !vps.length;
  // the last move, in the bots' names
  const logs = g ? g.logEntries : live.state?.logEntries;
  const oldNames = g ? g.players.map((p) => p.name) : (live.state?.players || []).map((p) => p.name);
  const lastLog = (logs || []).slice().reverse().find((x) => x && x.text && !LOG_NOISE.test(x.text));
  const lastText = lastLog ? renameText(lastLog.text, oldNames, seatNames(keys)) : "";
  lastEl.textContent = final !== null ? head : lastText;
  lastEl.hidden = !lastEl.textContent;
  board.classList.toggle("lb-blind", !sim.watching);
  fade(true);
  renderFullBar([final !== null ? head : turn == null ? "starting…" : setup ? "set-up" : `turn ${turn}`, think, time].filter(Boolean).join(" · "));
}

// ── lab-131 the games of the last run: kept (src/lab-games.js), opened on the real Replay / review, and reviewed one by one ──
const LKEY = "colonist.lab.last"; // the last run's results (small), so the Result and its games are back after a Replay
function saveLast() {
  if (!sim.cfg) return;
  put(LKEY, { run: sim.run, cfg: sim.cfg, n: sim.n, results: sim.results.map(({ game, keys, winner, turns, vp, id, acc }) => ({ game, keys, winner, turns, vp, id, acc })) });
}
/** Keep the sim frame's finished game (result index idx); a recorded one (among the first revN) is queued for the review. */
async function keep(idx) {
  const g = $("#labSim").contentWindow.__colonistGame, r = sim.results[idx];
  const { meta, payload } = entryOf(g, { keys: r.keys, labels: r.keys.map(labelOf), i: r.game, run: sim.run, game: { mode: sim.cfg?.mode, board: sim.cfg?.shape } });
  if (!(await labStore.put(meta, payload, { quiet: true }))) { sim.unkept += 1; return; }
  r.id = meta.id;
  const ids = new Set(labStore.metas.map((m) => m.id));
  sim.results.forEach((x) => { if (x.id && !ids.has(x.id)) { x.id = null; sim.unkept += 1; } }); // over the limit: the oldest went
  saveLast();
  if (payload.rv && r.id) enqueueReview(idx);
  renderGames();
}
const rev = { q: [], busy: false, ctl: null, cur: null, done: 0 };
function enqueueReview(idx) { if (!rev.q.includes(idx)) rev.q.push(idx); if (!rev.busy) reviewLoop(); }
function stopReviews() { rev.q = []; if (rev.ctl) rev.ctl.stopped = true; }
async function reviewLoop() {
  rev.busy = true;
  renderGames();
  const f = $("#labRevFrame");
  if (!f.src) f.src = "./index.html?lab=sim";
  const rg = await waitEngine(f);
  while (rev.q.length) {
    const idx = rev.q.shift(), r = sim.results[idx];
    if (!r?.id || r.acc) continue;
    const ctl = { stopped: false, onTick: (t) => { rev.cur.tick = t; renderGames(); } };
    rev.ctl = ctl; rev.cur = { idx, tick: null };
    renderGames();
    const t0 = performance.now();
    const out = await reviewGame(rg, r.id, ctl);
    if (ctl.stopped) continue; // (Stop reviewing / a new run emptied the queue; a new run's games may be queued already)
    if (out) {
      r.acc = r.keys.map((k, s2) => out[s2] || null); rev.done += 1;
      put(RVKEY, Math.round((performance.now() - t0) / r.keys.length)); // MEASURED here: ms per bot seat (the cost line reads it)
    } else r.revFail = true;
    saveLast(); renderSummary(); renderGames();
  }
  rev.busy = false; rev.cur = null; rev.ctl = null;
  renderSummary(); renderGames(); renderTournamentSetup();
}
const kbText = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const accText = (a) => (a && a.acc != null && a.done !== false ? String(Math.round(a.acc)) : "–");
function openGame(id, what, pid = null) {
  if ((sim.running || rev.busy) && !confirm("Leaving the lab stops the run and the reviewing. Open the game?")) return;
  location.href = `./index.html?labgame=${encodeURIComponent(id)}&what=${what}${pid != null ? `&pid=${pid}` : ""}`;
}
function renderGames() {
  const el = $("#labGamesCard");
  const list = sim.results.filter((r) => r.id || r.game);
  if (!list.length) { el.hidden = true; return; }
  el.hidden = false;
  const kept = list.filter((r) => r.id).length;
  const status = (r, idx) => {
    if (!r.id) return sim.cfg?.mode === "rush" ? "" : "not kept";
    if (r.acc) return "reviewed";
    if (rev.cur?.idx === idx) { const t = rev.cur.tick; return t ? `reviewing: ${labelOf(r.keys[t.pid])}, ${t.stage} round ${t.j} of ${t.n} moves` : "reviewing…"; }
    if (r.revFail) return "review failed";
    if (rev.q.includes(idx)) return "waiting for the review";
    return "";
  };
  const rows = sim.results.map((r, idx) => {
    const win = r.winner == null || r.winner < 0 ? "No winner" : `${labelOf(r.keys[r.winner])} wins`;
    const st2 = status(r, idx);
    const seats = r.acc ? `<span class="lb-gseats">${r.keys.map((k, s2) => `<button type="button" class="lb-gseat" data-open="${esc(r.id)}" data-what="review" data-pid="${s2}" aria-label="Review of ${esc(labelOf(k))} in game ${r.game}: accuracy ${accText(r.acc[s2])}">${emblem(k, 22)}<b>${accText(r.acc[s2])}</b></button>`).join("")}</span>` : "";
    return `<div class="lb-grow"><div><span class="tt">Game ${r.game} · ${esc(win)}</span><small>${r.turns} ${sim.cfg?.mode === "rush" ? "rolls" : "turns"}${st2 ? ` · ${esc(st2)}` : ""}</small>${seats}</div>${r.id ? `<button type="button" class="lb-btn" data-open="${esc(r.id)}" data-what="replay">Replay</button>` : ""}</div>`;
  }).join("");
  el.innerHTML = `<details class="lb-gdet"${ui.gamesOpen ? " open" : ""}><summary><span class="lt-head"><h2>Games of this run</h2><small>${list.length} · ${kept} kept on this phone</small></span></summary>
    <div class="lb-glist">${rows}</div>
    ${sim.unkept ? `<p class="lb-fine">${sim.unkept} game${sim.unkept > 1 ? "s" : ""} not kept.</p>` : ""}
    <div class="lb-btnrow">${rev.busy ? `<button type="button" class="lb-btn" id="labRevStop">Stop reviewing</button>` : ""}</div>
    <p class="lb-fine">Replay plays the game again with the running win chance; a bot's accuracy opens its review. Only the last run is kept (at most ${labStore.lim.games} games); a new run replaces it.</p></details>`;
  el.querySelector("details").addEventListener("toggle", (e) => { ui.gamesOpen = e.target.open; });
}

async function runTournament(over = {}) {
  if (sim.running) { sim.running = false; labGameCancel(); return sim; }
  const frame = $("#labSim");
  if (!frame.src) frame.src = "./index.html?lab=sim";
  // v2.0.18 "Play 20 more": the same run goes on (same line-up and settings, the next boards), its games added to the standings
  const more = over.more && sim.cfg && sim.results.length && !sim.running ? Number(over.more) : 0;
  if (more) over = { ...sim.cfg, n: sim.results.length + more, review: false, more };
  const spec = over.spec || seatSpec();
  const cfg = { n: st.games, tboard: st.tboard, mode: st.tmode, shape: st.tshape, dice: st.tdice, rotate: st.tseats === "rotate", distinct: !!st.distinct, ...over, spec, nSeats: spec.length };
  const rush = cfg.mode === "rush";
  if (rush && spec.some(slowKey)) return sim;
  const pool = rush ? drawPool().filter((k) => !slowKey(k)) : drawPool(); // Rush: no searching bots
  const game = { mode: cfg.mode, board: cfg.shape, dice: cfg.dice }; // the app's own settings for the game (resetGame with them)
  cfg.revN = rush || cfg.shape !== "island" ? 0 : revCount(over.review === true ? "all" : over.review ?? st.revN, cfg.n); // lab-131: the first revN games are reviewed
  if (more) cfg.revN = 0;
  const start = more ? sim.results.length : 0;
  // v2.0.22 Watch bots play: a run of one game that leaves your tournament (its results, kept games, history) as it was
  const watchOnly = !!over.watchOnly;
  const keepSim = watchOnly ? { results: sim.results, cfg: sim.cfg, n: sim.n, run: sim.run, done: sim.done, saved: sim.saved, unkept: sim.unkept, game: sim.game } : null;
  sim.watchOnly = watchOnly;
  if (more) Object.assign(sim, { running: true, n: cfg.n, done: start, errors: 0, game: start, restore: true, cfg, curKeys: null, msTotal: 0, doneRun: 0, saved: false });
  else Object.assign(sim, { running: true, n: cfg.n, done: 0, errors: 0, game: 0, restore: true, results: [], cfg, curKeys: null, msTotal: 0, doneRun: 0, saved: false, run: Date.now(), unkept: 0 });
  if (!watchOnly) { ui.setupOpen = false; ui.past = null; }
  // v2.0.18 a soft redraw of your Analysis board still pending (game.js _softRender, 60 ms) would draw the board once after Start: drop it
  if (view?._softRT) { try { $("#labView").contentWindow.clearTimeout(view._softRT); } catch (_) { /* gone */ } view._softRT = null; } // (its timer lives in the board frame)
  if (!more && !watchOnly) { stopReviews(); rev.done = 0; }
  if (!more && !watchOnly) await clearStore(); // the games of the last run make way (lab-131: kept for Replay / the review)
  if (!watchOnly) { saveLast(); $("#labSummary").hidden = true; }
  if (route0.page === "tournament") renderTourney(); else renderTournamentSetup();
  renderStand();
  const g = await waitEngine(frame);
  let saved = null; // your board while games are watched
  const watchOn = () => (watchOnly || st.speed === "watch") && !!view;
  const hold = () => { if (!saved) { saved = view.serializeState(); sim.watching = true; } }; // keep your Analysis board to put back
  // lab-137: the progress bar, the board and the scores come into view at Start, whatever the speed
  renderWatch(null);
  const br = $("#labWatch").getBoundingClientRect();
  if (watchOn() && br.height && br.top < 100 || $("#labLast").getBoundingClientRect().bottom > innerHeight) $("#labWatch").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  let slowGames = 0;
  try {
    for (let i = start; i < cfg.n && sim.running; i += 1) {
      sim.game = i + 1;
      const t0 = performance.now();
      // v2.0.18 a custom bot plays as its version at the start of the game (a change while a game runs counts from the next one)
      const keys = seatKeys(drawSeats(cfg.spec, i, pool, cfg.distinct), i, cfg.rotate).map((k) => (isCb(k) ? `${k}@${cbOf(k)?.v || 1}` : k));
      const strategies = keys.map(stratOf);
      sim.curKeys = keys;
      sim.gameT0 = t0; sim.live = { turn: null }; sim.slow = false;
      const seed = (cfg.seed0 ?? SEED0) + i * 7919;
      // a game with a Master / Super seat is played whole in the lab's Web Worker (same boards and dice). lab-131: it reports
      // its turn, points and the searching seat as it goes (and the position, so Watch follows it); Stop ends it at once
      const tinfo = { keys, game: i + 1, n: cfg.n, shape: cfg.shape, standLine: liveStandLine, standRows: liveStand, alive: () => sim.running }; // v2.0.23 following the run in the theatre
      if (strategies.some(isSlow) && masterAvailable()) {
        sim.slow = true;
        let first = true, lastDraw = 0;
        renderWatch(null); renderStand();
        const tgen = wt?.tOn() ? await wt.tBegin(tinfo) : null, tstream = tgen != null ? wt.streamer(tgen, g) : null; // (the worker's position after every turn: only messages, the game is the same)
        const m = await labGameRequest({ type: "game", seed, strategies, map: cfg.tboard, ...game, opts: { ...MASTER_BUDGET }, watch: true, ...(tstream ? { everyTurn: true } : {}), budgets: strategies.map((x) => (isSlow(x) ? budgetFor(x.policy) : null)) }, (p) => {
          if (!sim.running) return;
          if (tstream) { tstream.progress(p); sim.live = p; renderStand(); return; }
          sim.live = p;
          if (watchOn() && p.state && performance.now() - lastDraw > 250) {
            lastDraw = performance.now();
            try { hold(); g.loadFromStorage(p.state); g.gameGen = 1e6 + i; view._labWatch(g, first); first = false; } catch (e) { console.warn("lab watch", e); }
            feedFull(() => p.state);
          } else if (!watchOn() && sim.watching) { sim.watching = false; }
          renderWatch(null); renderStand();
        });
        if (!sim.running) break;
        if (!m || m.type !== "game") { sim.errors += 1; continue; }
        if (tstream) tstream.finish(m);
        slowGames += 1;
        sim.results.push({ game: i + 1, keys, winner: m.winner, turns: m.turns, vp: m.vp, ms: m.ms });
        sim.done += 1; sim.doneRun += 1; sim.msTotal += performance.now() - t0;
        // the same game again in the sim frame from the worker's decisions, recorded (Replay; the review with the switch on)
        if (!watchOnly) try { if (await replayScript(g, { strategies, seed, map: cfg.tboard, game, script: m.script || [], result: m }, i < cfg.revN, await labHost())) await keep(sim.results.length - 1); else sim.unkept += 1; }
        catch (e) { sim.unkept += 1; console.warn("lab keep", e); }
        sim.live = { turn: m.turns, vp: m.vp };
        renderStand(); renderTournamentSetup();
        if (tstream && sim.running) await wt.tAfter(tgen, m.winner ?? null); // the game to its end in the theatre, then the result and the standings
        if (watchOn() && sim.running && !first && !tstream) { renderWatch(null, m.winner ?? -1); await sleep(i + 1 < cfg.n ? 900 : 1400); }
        continue;
      }
      try {
        recordOn(g, i < cfg.revN); // lab-131: a game to review records every seat's real choices
        g._labSimStart(strategies, { players: keys.length, map: cfg.tboard, ...game, seed, host: await labHost() });
        let r = { done: false }, shown = false;
        do {
          if (wt?.tOn()) { sim.watching = false; r = await wt.tGame(g, tinfo); break; } // v2.0.23 the theatre: the same calls, one turn at a time
          if (watchOn()) {
            hold();
            if (!shown) { view._labWatch(g, true); shown = true; }
            else { r = g._labSimStep(1); view._labWatch(g); }
            feedFull(() => g.serializeState());
            renderWatch(g);
            await sleep(full.open ? FULL_MS[st.fullSpeed || 1] || 900 : TURN_MS);
          } else {
            sim.watching = false;
            r = g._labSimStep(12);
            renderWatch(g);
            await sleep(0); // let the page breathe between chunks
          }
        } while (!r.done && sim.running);
        if (!r.done) break;
        recordOn(g, false);
        const info = g._labSimInfo();
        sim.results.push({ game: i + 1, keys, winner: r.winner, turns: r.turns, vp: info.players.map((p) => p.vp) });
        sim.done += 1; sim.doneRun += 1; sim.msTotal += performance.now() - t0;
        if (!rush && !watchOnly) await keep(sim.results.length - 1).catch((e) => { sim.unkept += 1; console.warn("lab keep", e); });
        renderStand(); renderTournamentSetup();
        if (r.tgen != null && sim.running) await wt.tAfter(r.tgen, r.winner ?? null); // v2.0.23 the game to its end in the theatre, then the result and the standings
        if (watchOn() && sim.running && !wt?.tOn()) { view._labWatch(g); feedFull(() => g.serializeState()); renderWatch(g, r.winner ?? -1); await sleep(i + 1 < cfg.n ? 900 : 1400); }
      } catch (e) { sim.errors += 1; recordOn(g, false); console.error("tournament game failed", e); }
    }
  } finally {
    sim.running = false;
    sim.watching = false;
    if (!watchOnly && wt?.tOn()) { wt.tHide(); const rc = $("#labRunCard"); if (rc) rc.dataset.mode = ""; } // v2.0.23 the run is over: the theatre closes on its result
    sim.live = null; sim.gameT0 = 0;
    labGameCancel(); // a Stop in the middle of a Master / Super game: end it in the worker too
    renderWatch(null);
    if (saved && sim.restore) {
      view.loadFromStorage(saved);
      view._labAfterLoad(true);
      applyHand();
    }
    if (watchOnly) {
      const out = { results: sim.results, done: sim.done, errors: sim.errors };
      Object.assign(sim, keepSim, { watchOnly: false });
      if (route0.page === "watch") renderWatchPage();
      update();
      const rows = aggregate(out.results, labelOf);
      return { ...sim, ...out, rows, slowGames, verdict: verdict(rows) };
    }
    if (sim.doneRun && st.speed !== "watch") put(MKEY, Math.round(sim.msTotal / sim.doneRun), sessionStorage);
    sim.tEnd = Date.now();
    saveLast();
    recordRun();
    renderStand(true);
    if (route0.page === "build") renderCB();
    if (route0.page === "tournament") renderTourney(); else { renderSummary(); renderGames(); renderTournamentSetup(); }
    if (route0.page === "home") renderHome();
    update();
  }
  const rows = aggRows();
  return { ...sim, rows, slowGames, verdict: verdict(rows) };
}

const preloadSim = () => { const f = $("#labSim"); if (!f.src) f.src = "./index.html?lab=sim"; };
// ── v2.0.22 (Lab A) positions on the board for Ask a bot and the builder's preview ──
const pos = { list: null, games: null, cur: null, by: "free", freeSnap: null, shown: null };
const whenGame = (t) => { const d = new Date(t), now = new Date(); const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  return days === 0 ? tx("Your game today", "Je potje van vandaag") : days === 1 ? tx("Your game yesterday", "Je potje van gisteren") : tx(`Your game of ${d.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" })}`, `Je potje van ${d.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}`); };
const posTitle = (p, meta) => (p.sample ? tx(`Sample game · turn ${p.turn}`, `Voorbeeldpotje · beurt ${p.turn}`) : `${whenGame(meta?.end || Date.now())} · ${tx("turn", "beurt")} ${p.turn}`);
/** The first position to show: your latest game's (most at stake), else a sample. */
async function firstPos() {
  if (pos.cur) return pos.cur;
  try {
    pos.games = pos.games || await myGames();
    for (const m of pos.games.slice(0, 3)) { const L = await gamePositions(m); if (L.length) { pos.cur = { ...L[0], title: posTitle(L[0], m) }; return pos.cur; } }
  } catch (e) { console.warn("lab first position", e); }
  if (sim.running) return null; // (the sample is played in the sim frame)
  const f = $("#labSim"); if (!f.src) f.src = "./index.html?lab=sim";
  const g = await waitEngine(f);
  if (sim.running) return null;
  const S = await samplePositions(g, recordOn);
  if (!S.length) return null;
  pos.cur = { ...S[0], title: posTitle(S[0]) };
  return pos.cur;
}
/** Put a position on the lab board (your Free board is kept and comes back on the Free board page). */
function showPos(p, by) {
  if (!view || sim.watching) return false;
  if (pos.by === "free" && by !== "free") { try { pos.freeSnap = view.serializeState(); } catch (_) { pos.freeSnap = null; } }
  pos.by = by;
  if (pos.shown === p.key) return true;
  view._cancelPendingWork?.();
  view.onboardingHold = true;
  view.loadFromStorage(stateOf(p));
  view._cancelPendingWork?.();
  view.onboardingHold = true; view.uiPaused = true;
  view._labAfterLoad(true);
  view.currentPlayerIndex = p.rec.pid;
  pos.shown = p.key;
  return true;
}
/** Back on the Free board: its own position again. */
function freeBoardBack() {
  if (pos.by === "free" || !view) return;
  pos.by = "free"; pos.shown = null;
  if (pos.freeSnap) { view.loadFromStorage(pos.freeSnap); view._labAfterLoad(true); boardGen += 1; tree.sel = null; applyHand(); update(); }
  else newBoard();
}

// ── v2.0.22 (Lab A) the pages: a Lab home with four doors, hash routes (#tournament, #build[/id], #watch, #board, #ask, #runs), browser Back works ──
const PAGES = ["home", "tournament", "build", "watch", "board", "ask", "runs"];
const route0 = { page: "home", arg: null };
let homeHref = "./index.html";
const parseHash = () => { const h = decodeURIComponent(location.hash.replace(/^#\/?/, "")); const [p, ...rest] = h.split("/"); return { page: PAGES.includes(p) ? p : "home", arg: rest.join("/") || null }; };
/** Go to a page (a new history entry, so the browser's Back returns). */
function go(page, arg = null) {
  const url = page === "home" ? location.pathname + location.search : `#${page}${arg ? `/${arg}` : ""}`;
  const depth = (history.state?.lab || 0) + 1;
  if (page === route0.page && (arg || null) === (route0.arg || null)) { route(); return; }
  history.pushState({ lab: depth }, "", url);
  route();
}
function back() { if ((history.state?.lab || 0) > 0) history.back(); else { history.replaceState(null, "", location.pathname + location.search); route(); } }
const ICON = {
  hist: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6M4 4v4.6h4.6M12 8v4l3 2"/></svg>`,
  stop: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>`,
  share: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 13v6h14v-6"/></svg>`,
  board: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z"/><path d="M12 12l8-4.6M12 12v9.2M12 12L4 7.4"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9M17 7h3M4 12h4M12 12h8M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="17" cy="17" r="2"/></svg>`,
};
/** The bar on top: title, a plain subtitle, and the page's one action. */
function setHead() {
  const p = route0.page, a = $("#labAct");
  let t = "AI Lab", s = tx("See how the bots think", "Zie hoe de bots denken"), act = null;
  if (p === "home") act = ["hist", tx("Recent tournaments", "Recente toernooien"), () => go("runs")];
  else if (p === "runs") { t = tx("Recent tournaments", "Recente toernooien"); s = tx("on this phone, the last 20", "op deze telefoon, de laatste 20"); }
  else if (p === "tournament") {
    t = tx("Tournament", "Toernooi");
    if (sim.running && !sim.watchOnly) { const eta = etaSec(); s = tx(`Game ${Math.min(sim.n, sim.done + 1)} of ${sim.n}`, `Potje ${Math.min(sim.n, sim.done + 1)} van ${sim.n}`) + (eta == null ? "" : tx(` · about ${timeText(eta)} left`, ` · nog ongeveer ${timeText(eta)}`)); act = ["stop", tx("Stop the tournament", "Stop het toernooi"), () => { sim.running = false; labGameCancel(); }]; }
    else if (ui.past) { s = `${ui.past.n} ${tx("games", "potjes")} · ${dayOf(ui.past.id)} ${clock(ui.past.end || ui.past.id)}`; }
    else if (!ui.setupOpen && sim.results.length) { s = `${sim.results.length} ${tx("games", "potjes")} · ${tx("finished", "klaar")} ${clock(sim.tEnd || Date.now())}`; act = ["share", tx("Copy the result", "Uitslag kopiëren"), copyResult]; }
    else s = tx("Let bots play and see who is stronger", "Laat bots spelen en zie wie sterker is");
  } else if (p === "build") { t = tx("Build your bot", "Bouw je bot"); const d = cb.draft; s = d ? (d.v ? `${d.name} · ${tx("version", "versie")} ${d.v}` : tx("a new bot", "een nieuwe bot")) : ""; act = ["hist", tx("Versions", "Versies"), () => { cb.vers = !cb.vers; renderCB(); }]; }
  else if (p === "watch") { t = tx("Watch bots play", "Kijk bots spelen"); s = tx("One game, the bots' moves on the board", "Eén potje, de zetten van de bots op het bord"); }
  else if (p === "board") { t = tx("Free board", "Vrij bord"); s = tx("Set up any position, see a bot's choice", "Zet elke stelling neer, zie de keuze van een bot"); act = ["gear", tx("Board settings", "Bordinstellingen"), () => { const sh = $("#labBoardSheet"); if (sh.showModal) sh.showModal(); else sh.setAttribute("open", ""); }]; }
  else if (p === "ask") { t = tx("Ask a bot", "Vraag een bot"); s = ask.pos?.title || ""; act = ["board", tx("Open on the Free board", "Open op het vrije bord"), () => { pos.by = "free"; pos.shown = null; go("board"); }]; }
  $("#labTitle").textContent = t; $("#labSub").textContent = s;
  a.hidden = !act;
  if (act) { if (a.dataset.ic !== act[0]) { a.innerHTML = ICON[act[0]]; a.dataset.ic = act[0]; } a.setAttribute("aria-label", act[1]); a.title = act[1]; a.onclick = act[2]; a.id = "labAct"; a.dataset.act = act[0]; }
  const bk = $("#labBack");
  bk.setAttribute("href", p === "home" ? homeHref : "#");
  bk.setAttribute("aria-label", p === "home" ? (homeHref.includes("bots") ? tx("Back to the Bots page", "Terug naar de Bots-pagina") : tx("Back to the game", "Terug naar het spel")) : tx("Back to the Lab", "Terug naar het Lab"));
  document.title = p === "home" ? "AI Lab · Katan" : `${t} · AI Lab`;
}
function route() {
  const r = parseHash(), was = route0.page;
  Object.assign(route0, r);
  const p = r.page;
  if (was === "watch" && p !== "watch" && sim.running && sim.watchOnly) { sim.running = false; labGameCancel(); } // leaving Watch ends its game
  if (was === "watch" && p !== "watch") wt?.stop(); // v2.0.23 the theatre too
  if (was === "tournament" && p !== "tournament" && wt?.tOn()) wt.tHide(); // (the run goes on)
  document.body.dataset.page = p;
  st.pane = p === "board" ? "analysis" : p === "tournament" ? "tournament" : p;
  document.body.dataset.pane = st.pane;
  if (p !== "board") setStepping(false); else if (tree.view === "steps" && tree.data?.steps?.length) setStepping(true);
  if (p === "tournament" || p === "watch") preloadSim();
  if (!H) { setHead(); return; }
  if (p === "home") renderHome();
  else if (p === "runs") renderHist();
  else if (p === "tournament") { if (r.arg && Number(r.arg) !== sim.run) { ui.past = runs.find((x) => String(x.id) === r.arg) || null; } else { ui.past = null; if (r.arg) ui.setupOpen = false; } renderTourney(); }
  else if (p === "build") { if (!cb.draft || (r.arg && r.arg !== cb.draft.id)) cbStartEdit(r.arg || st.cbLast || null); else renderCB(); }
  else if (p === "watch") renderWatchPage();
  else if (p === "board") { freeBoardBack(); }
  else if (p === "ask") renderAsk();
  if (!sim.running) renderWatch(null); else renderLegend();
  if (view && !sim.watching && p !== "ask" && p !== "build") { if (p === "board") update(); else { view.analysis.lab = null; view.requestBoardDraw(); } }
  setHead();
  if (was !== p) scrollTo(0, 0);
}
/** Compat (tests, older calls): "analysis" is the Free board. */
function setPane(p) { go(p === "analysis" ? "board" : p === "tournament" ? "tournament" : p); }
/** The Tournament page in the state it is in: set-up, running or finished (or a run from the history). */
function renderTourney() {
  const state = sim.running && !sim.watchOnly ? "run" : ui.past ? "done" : ui.setupOpen || !sim.results.length ? "set" : "done";
  document.body.classList.toggle("lb-tset", state === "set");
  document.body.classList.toggle("lb-trun", state === "run");
  document.body.classList.toggle("lb-tdone", state === "done");
  if (state === "set") renderTournamentSetup();
  else if (state === "run") { renderRunCard(); renderStand(); }
  else if (ui.past) { renderSummary(ui.past); $("#labGamesCard").hidden = true; }
  else { renderSummary(); renderGames(); }
  setHead();
}

// ── the Lab home: Ask a bot about your last game, four doors, recent tournaments, your bots ──
async function renderHome() {
  const tiles = $("#labTiles");
  if (tiles && !tiles.dataset.bound) { tiles.dataset.bound = "1"; tiles.addEventListener("click", (e) => { const a = e.target.closest("[data-go]"); if (!a) return; e.preventDefault(); go(a.dataset.go); }); }
  // recent tournaments
  const rr = runs.slice(0, 3);
  $("#labRecent").innerHTML = rr.length ? `<p class="lx-sec">${tx("Recent tournaments", "Recente toernooien")}</p><div class="lx-card lb-recent" data-i18n-skip>${rr.map((r) => { const L = r.rows[0]; if (!L) return "";
    const w = winnerYet(r.rows, CI_MIN), lead = nmOf(L.key, L.label), others = [...new Set(r.spec.filter((k) => k.split("@")[0] !== L.key.split("@")[0]))];
    const head = w.kind === "clear" ? tx(`${lead} won · ${L.wins} of ${L.n}`, `${lead} won · ${L.wins} van ${L.n}`) : tx(`${lead} leads · ${pct(L.p)}`, `${lead} leidt · ${pct(L.p)}`);
    const vs = others.length ? `${tx("vs", "tegen")} ${others.slice(0, 3).map((k) => (k === "random" ? tx("random", "willekeurig") : nmOf(k, r.rows.find((x) => x.key.split("@")[0] === k)?.label))).join(", ")}` : `${r.n} ${tx("games", "potjes")}`;
    return `<a class="lx-row" href="#tournament/${r.id}" data-run="${r.id}">${emblem(L.key, 40)}<span class="grow"><b>${esc(head)}</b><span>${esc(vs)} · ${esc(dayOf(r.id).toLowerCase())} ${clock(r.end || r.id)}</span></span><span class="lx-chev">${CHEV}</span></a>`; }).join("")}</div>` : "";
  $("#labRecent").querySelectorAll("[data-run]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); go("tournament", a.dataset.run); }));
  // your bots
  $("#labMyBots").innerHTML = `<p class="lx-sec">${tx("Your bots", "Je bots")}</p><div class="lb-mybots" data-i18n-skip>${CB.map((b) => { const r = cbResult(b.id);
    return `<a class="lx-card lb-mybot" href="#build/${b.id}" data-bot="${b.id}">${cbAvatar(b, 44)}<span><b data-nm>${esc(b.name)}</b><small>v${b.v}${r ? ` · ${pct(r.p)}` : ""}</small></span></a>`; }).join("")}<a class="lx-card lb-mybot ghost" href="#build" data-bot="new"><span class="lb-plus">+</span><span><b>${tx("New bot", "Nieuwe bot")}</b><small>${tx("start from a real one", "begin bij een echte")}</small></span></a></div>`;
  $("#labMyBots").querySelectorAll("[data-bot]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); if (a.dataset.bot === "new") { cb.draft = null; cbStartEdit("new"); go("build"); } else go("build", a.dataset.bot); }));
  renderAskCard();
}

// ── recent tournaments (the history): tick 2 to compare ──
const picked = new Set();
function renderHist() {
  const el = $("#labHist");
  if (!runs.length) { el.innerHTML = `<p class="lb-fine">${tx("No tournaments yet. A finished run is kept here (the last 20).", "Nog geen toernooien. Een klaar toernooi wordt hier bewaard (de laatste 20).")}</p>`; return; }
  const sel = runs.filter((r) => picked.has(r.id));
  let cmp = "";
  if (sel.length === 2) {
    const c = compareRuns(sel[0], sel[1]);
    cmp = `<div class="lb-cmp"><b>${esc(dayOf(sel[0].id))} ${clock(sel[0].id)} ${tx("vs", "tegen")} ${esc(dayOf(sel[1].id))} ${clock(sel[1].id)}</b>${c.length ? c.map((x) => `<div>${esc(nmOf(x.key, x.label))}: ${pct(x.a)} ${tx("vs", "tegen")} ${pct(x.b)} · ${x.sig ? tx(`gap ${Math.abs(Math.round(x.diff * 100))} pts, 95% sure`, `verschil ${Math.abs(Math.round(x.diff * 100))} punten, 95% zeker`) : tx("no clear gap", "geen duidelijk verschil")}</div>`).join("") : `<div>${tx("No bot in common.", "Geen bot gemeen.")}</div>`}</div>`;
  }
  el.innerHTML = `<div class="lt-head"><h2>${tx("Recent tournaments", "Recente toernooien")}</h2><small>${tx("tick 2 to compare", "vink er 2 aan om te vergelijken")}</small></div>
    <div class="lb-hist" data-i18n-skip>${runs.map((r) => `<div class="lb-rr"><button type="button" class="lb-ck${picked.has(r.id) ? " on" : ""}" role="checkbox" aria-checked="${picked.has(r.id)}" data-pick="${r.id}" aria-label="${tx("Select", "Kies")} ${esc(dayOf(r.id))} ${clock(r.id)}"></button>
      <a href="#tournament/${r.id}" data-run="${r.id}"><span class="tt">${esc(specTitle(r.spec, r.cfg?.distinct).replace(/Custom mix|Deleted bot/g, (m) => nmOf("x", m)))}</span><small>${esc(dayOf(r.id))} ${clock(r.id)} · ${r.n} ${tx("games", "potjes")} · ${esc(runLine({ ...(r.cfg || {}), spec: r.spec }))}</small><span class="lb-chips">${r.rows.map((x) => emblem(x.key, 20)).join("")}</span></a><b>${pct(r.rows[0]?.p ?? 0)}<small${isCb(r.rows[0]?.key) ? " data-nm" : ""}>${esc(r.rows[0] ? nmOf(r.rows[0].key, r.rows[0].label) : "")}</small></b></div>`).join("")}</div>
    ${cmp}
    <div class="lb-btnrow"><button type="button" class="lb-btn" id="labDelRuns"${picked.size ? "" : " disabled"}>${tx("Delete ticked", "Aangevinkte verwijderen")}</button></div>`;
  el.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => {
    const id = Number(b.dataset.pick);
    if (picked.has(id)) picked.delete(id); else { if (picked.size >= 2) picked.delete([...picked][0]); picked.add(id); }
    renderHist();
  }));
  el.querySelectorAll("[data-run]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); go("tournament", a.dataset.run); }));
  $("#labDelRuns").addEventListener("click", () => { runs = runs.filter((r) => !picked.has(r.id)); picked.clear(); saveRuns(localStorage, runs); renderHist(); });
}

// ── Watch bots play (v2.0.23): a spectator theatre, src/lab-watch.js (line-up presets, play / pause / step / speed, commentary, follow a bot,
// the win chance, an end card). The tournament's own Watch live / Full screen stay as they were. ──
let wt = null;
/** The live standings of the run: wins per bot (its seats merged), most wins first. */
function liveStand() {
  const Wn = {}, G = {};
  sim.results.forEach((r) => r.keys.forEach((k, s) => { const l = nmOf(String(k).split("@")[0]); G[l] = (G[l] || 0) + 1; Wn[l] = (Wn[l] || 0) + (r.winner === s ? 1 : 0); }));
  return Object.keys(G).map((name) => ({ name, wins: Wn[name], games: G[name] })).sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name));
}
/** "Game 7 of 20 · Expert leads 4–2" */
function liveStandLine() {
  const rows = liveStand(), a = rows[0], b = rows[1];
  const head = tx(`Game ${Math.min(sim.n, Math.max(1, sim.game))} of ${sim.n}`, `Potje ${Math.min(sim.n, Math.max(1, sim.game))} van ${sim.n}`);
  if (!a || !a.wins) return head;
  return `${head} · ${a.wins === b?.wins ? tx(`${a.name} and ${b.name} level ${a.wins}–${b.wins}`, `${a.name} en ${b.name} gelijk ${a.wins}–${b.wins}`) : tx(`${a.name} leads ${a.wins}–${b?.wins ?? 0}`, `${a.name} leidt ${a.wins}–${b?.wins ?? 0}`)}`;
}
/** Follow the running tournament in the theatre (Watch live). */
function watchTourney() { if (!watchApi()) return; if (st.speed !== "watch") { st.speed = "watch"; save(); } wt.tOpen(); renderRunCard(); }
function watchApi() {
  if (wt || !H) return wt;
  wt = createWatch({ $, tx, esc, isNl, st, save, H: () => H, sim, waitEngine, labGameRequest, labGameCancel, masterAvailable, MASTER_BUDGET, budgetFor, isSlow, stratOf, labelOf, nmOf, emblem,
    seg, SHAPES, nmShape, openPick, poolKeys, slowKey, CB: () => CB, isCb, cbOf, labHost, LOG_NOISE, seatColor: (i) => ["#E0312B", "#2F6FE6", "#F7931E", "#1E9E8E", "#8E5BD0", "#7C8A96"][i] || "#888",
    onTourHide: (final) => { if (!final) { st.speed = "instant"; save(); } if (route0.page === "tournament") { const el = $("#labRunCard"); if (el) el.dataset.mode = ""; renderRunCard(); } },
    simFrame: () => { const f = $("#labSim"); if (!f.src) f.src = "./index.html?lab=sim"; return f; } });
  return wt;
}
function renderWatchPage() { watchApi()?.renderSetup(); }
async function watchOne() { return watchApi()?.start(); }

// ── v2.0.22 (Lab A) Ask a bot: a position from your own game (else a sample) on the board, a bot's pick in plain words, the win chance of
// its pick against what you did, the top 3 options with their win chance (the Game review's own numbers when the game was reviewed, else
// its quick check, run here: an estimate, labelled), what it is aiming for (the review's aims), and its decision tree folded away. ──
const ASK_BOTS = ["master", "expert", "shark", "builder"];
const ask = { pos: null, bot: "master", list: null, meta: null, res: new Map(), token: 0, more: false, out: null };
const CHAT = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M4 5h16v11H9l-5 4z"/><path d="M10 9a2 2 0 1 1 2.5 1.9c-.4.2-.5.5-.5.9M12 14h.01"/></svg>`;
const askBotOk = (k) => (isCb(k) ? !!cbOf(k) : !!H?.AI_PRESETS[k]);
async function renderAskCard() {
  const el = $("#labAskCard");
  if (!el || !H) return;
  const p = await firstPos();
  if (!p) { el.hidden = true; return; }
  if (!askBotOk(ask.bot)) ask.bot = "master";
  const bot = nmOf(ask.bot);
  el.hidden = false;
  el.innerHTML = `<div class="lb-askt" data-i18n-skip><span class="lx-pill acc" style="justify-self:start">${tx("Ask a bot", "Vraag een bot")}</span><p class="lx-big">${esc(p.sample ? tx(`What would ${bot} do here?`, `Wat zou ${bot} hier doen?`) : tx(`What would ${bot} do in your last game?`, `Wat zou ${bot} doen in je laatste potje?`))}</p><span class="lx-mut">${esc(p.title)}</span></div>
    <span class="lb-thumb" aria-hidden="true">${mapThumb("island")}</span>
    <button type="button" class="lb-btn primary" data-ask>${CHAT}<span data-i18n-skip>${tx("Ask about this position", "Vraag naar deze stelling")}</span></button>`;
  el.querySelector("[data-ask]").addEventListener("click", () => { ask.pos = p; go("ask"); });
}
/** The positions to pick from: your game's turns (most at stake first), or the sample's. */
async function askList() {
  const p = ask.pos;
  if (!p) return [];
  if (p.sample) return (await samplePositions(await waitEngine($("#labSim")), recordOn)).slice(0, 10).map((x) => ({ ...x, title: posTitle(x) }));
  ask.meta = (pos.games || await myGames()).find((m) => m.id === p.gameId) || null;
  return (await gamePositions(ask.meta || { id: p.gameId })).slice(0, 12).map((x) => ({ ...x, title: posTitle(x, ask.meta) }));
}
async function renderAsk() {
  const top = $("#labAskTop"), body = $("#labAskBody");
  if (!top || !H) return;
  if (!ask.pos) ask.pos = await firstPos();
  if (!ask.pos) { top.innerHTML = ""; body.innerHTML = `<div class="lb-card"><p class="lb-fine lb-askerr">${tx("No position to ask about yet: play a game first.", "Nog geen stelling om naar te vragen: speel eerst een potje.")}</p></div>`; setHead(); return; }
  if (!askBotOk(ask.bot)) ask.bot = "master";
  ask.list = await askList();
  const games = ask.pos.sample ? [] : (pos.games || []).slice(0, 6);
  const keys = ask.more ? [...PRESETS.filter((k) => H.AI_PRESETS[k]), ...CB.map((b) => `cb:${b.id}`)] : [...new Set([...ASK_BOTS, ask.bot])];
  top.innerHTML = `<div class="lb-botpick" role="radiogroup" aria-label="${tx("Bot", "Bot")}" data-i18n-skip>${keys.map((k) => `<button type="button" role="radio" class="lb-bchip${k === ask.bot ? " on" : ""}" aria-checked="${k === ask.bot}" data-askbot="${esc(k)}">${emblem(k, 26)}<span${isCb(k) ? " data-nm" : ""}>${esc(nmOf(k))}</span></button>`).join("")}${ask.more ? "" : `<button type="button" class="lb-bchip ghost" id="askMore">${tx("More…", "Meer…")}</button>`}</div>
    <details class="lb-look lb-askpick"><summary>${tx("Another turn or game", "Een andere beurt of potje")}</summary>
      ${games.length > 1 ? `<div class="lb-askgames">${games.map((m) => `<button type="button" class="lb-bchip${m.id === ask.pos.gameId ? " on" : ""}" data-askgame="${esc(m.id)}">${esc(whenGame(m.end))} · ${m.turns} ${tx("turns", "beurten")}</button>`).join("")}</div>` : ""}
      <div class="lb-askturns">${ask.list.map((x, i) => `<button type="button" class="lb-bchip${x.key === ask.pos.key ? " on" : ""}" data-askpos="${i}">${tx("Turn", "Beurt")} ${x.turn}${x.stake != null && i < 3 ? ` <small>· ${tx("a lot at stake", "veel op het spel")}</small>` : ""}</button>`).join("")}</div>
      <p class="lb-fine">${ask.pos.sample ? tx("A sample game of four Expert bots: play a game of your own to ask about it.", "Een voorbeeldpotje van vier Expert-bots: speel zelf een potje om ernaar te vragen.") : tx("Your turns, where the most was at stake first (once the game was reviewed).", "Je beurten, waar het meest op het spel stond eerst (als het potje is beoordeeld).")}</p>
    </details>`;
  top.querySelectorAll("[data-askbot]").forEach((b) => b.addEventListener("click", () => { ask.bot = b.dataset.askbot; ask.more = false; renderAsk(); }));
  top.querySelector("#askMore")?.addEventListener("click", () => { ask.more = true; renderAsk(); });
  top.querySelectorAll("[data-askpos]").forEach((b) => b.addEventListener("click", () => { ask.pos = ask.list[Number(b.dataset.askpos)]; renderAsk(); }));
  top.querySelectorAll("[data-askgame]").forEach((b) => b.addEventListener("click", async () => { const m = games.find((x) => x.id === b.dataset.askgame); const L = m ? await gamePositions(m) : []; if (L.length) { ask.pos = { ...L[0], title: posTitle(L[0], m) }; renderAsk(); } }));
  setHead();
  await askAnswer();
}
const sameFocus = (a, b) => !!a && !!b && ["node", "city", "edge", "hex"].some((k) => a[k] != null && a[k] === b[k]);
const normL = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
async function askAnswer() {
  const body = $("#labAskBody"), p = ask.pos, key = ask.bot, token = ++ask.token;
  if (!view || sim.watching) { body.innerHTML = `<div class="lb-card"><p class="lb-fine lb-askerr">${tx("The board is busy with a tournament game.", "Het bord is bezig met een toernooipotje.")}</p></div>`; return; }
  showPos(p, "ask");
  const pid = p.rec.pid, mode = modeOf(p.rec), strat = stratOf(key), Bot = nmOf(key);
  body.innerHTML = `<div class="lb-card"><p class="lb-fine">${tx(`${Bot} is thinking…`, `${Bot} denkt na…`)}</p></div>`;
  // 1. the bot's pick (a searching bot asks its worker; the others answer at once)
  const r = view._labExplain(mode, pid, strat), d0 = view.analysis.lab;
  let pick = { label: r?.tree?.action || r?.title || "", focus: d0?.pick && Object.values(d0.pick).some((v) => v != null) ? d0.pick : null, plan: r?.tree?.target && !String(r.tree.action).includes(r.tree.target) ? r.tree.target : null, note: r?.note || "" };
  if (isSlow(strat) && masterAvailable()) {
    const m = await masterRequest({ type: "decide", kind: mode === "build" ? "main" : mode, state: view.serializeState(), trk: p.rec.trk || null, turnSerial: p.rec.ts || 0, seat: pid, opts: { ...MASTER_BUDGET }, lab: true });
    if (token !== ask.token) return;
    if (m?.record) { try { const v = masterVerdict(m.record); pick = { label: v.master.label, focus: v.master.focus || m.record.cands?.[m.record.pick]?.focus || null, plan: null, note: v.same ? "" : v.why || "" }; } catch (_) { /* keep the Expert's step */ } }
  }
  // 2. the options and their win chance: the review's (your game was reviewed) or its quick check now (an estimate)
  let res = p.res || ask.res.get(p.key), est = p.res ? "review" : "quick";
  if (!res) {
    body.innerHTML = `<div class="lb-card"><p class="lb-fine">${tx(`${Bot}: ${pick.label}. Checking the win chances (a few seconds)…`, `${Bot}: ${pick.label}. Winkansen worden berekend (een paar seconden)…`)}</p></div>`;
    const m = await reviewRequest({ type: "evaluate", base: p.base, rec: p.rec, opts: { engine: "m100" } }, 90000);
    if (token !== ask.token) return;
    res = m?.result && m.result.cands?.length ? m.result : null;
    if (res) ask.res.set(p.key, res);
  }
  if (token !== ask.token) return;
  const cands = (res?.cands || []).filter((c) => c.win != null).map((c, k) => ({ ...c, k })).sort((a, b) => b.win - a.win);
  const mine = cands.find((c) => c.k === 0) || null;
  const hit = (c) => sameFocus(c.focus, pick.focus) || normL(c.label) === normL(pick.label) || (!pick.focus && !c.focus && normL(c.label).split(" ")[0] === normL(pick.label).split(" ")[0]);
  const botC = cands.find(hit) || null;
  const top3 = cands.slice(0, 3);
  if (botC && !top3.includes(botC)) top3.push(botC);
  // 3. the board: the options numbered, the bot's pick ringed
  const badges = top3.map((c, i) => (c.focus ? { ...c.focus, text: String(i + 1), tone: c === botC ? undefined : "alt" } : null)).filter(Boolean);
  if (badges.length || pick.focus) view._labOverlay({ badges, focus: pick.focus || botC?.focus || null }, pid);
  // 4. the answer, in plain words
  const W = (x) => `${Math.round(x * 100)}%`, dW = (a, b) => { const d = Math.round(b * 100) - Math.round(a * 100); return d > 0 ? `+${d}%` : d < 0 ? `−${-d}%` : "±0%"; };
  const youDid = !p.sample;
  const same = botC && mine && botC === mine;
  const line = !botC ? tx("Its pick was not among the options the check compared, so there is no win chance for it.", "Die keuze zat niet bij de vergeleken opties, dus er is geen winkans voor.")
    : same ? tx(`The same as ${youDid ? "you" : "the player"} did: win chance ${W(botC.win)}.`, `Hetzelfde als ${youDid ? "jij" : "de speler"} deed: winkans ${W(botC.win)}.`)
      : mine ? tx(`win chance ${W(mine.win)} → ${W(botC.win)} (${dW(mine.win, botC.win)} against what ${youDid ? "you" : "the player"} did)`, `winkans ${W(mine.win)} → ${W(botC.win)} (${dW(mine.win, botC.win)} tegenover wat ${youDid ? "jij" : "de speler"} deed)`)
        : tx(`win chance ${W(botC.win)}`, `winkans ${W(botC.win)}`);
  const best = cands[0], why = res?.why?.head && best && botC === best ? res.why.head : "";
  const say = !botC ? (pick.note || "") : Math.round(best.win * 100) === Math.round(botC.win * 100) && botC !== best ? tx("The other options score about the same here: a close call.", "De andere opties scoren hier ongeveer hetzelfde: een nipte keuze.") : botC === best ? tx("That is the strongest option the check found.", "Dat is de sterkste optie die de controle vond.")
    : tx(`The check rates ${best.label} higher (${W(best.win)}): bots follow their own rules, they are not perfect.`, `De controle vindt ${best.label} beter (${W(best.win)}): bots volgen hun eigen regels, ze zijn niet perfect.`);
  // 5. what it is aiming for: the review's aims (the futures after the move), else its own plan
  const aim = res?.aim ? (botC === best ? res.aim.A : same ? res.aim.B : null) : null;
  const SRCN = { s: tx("settlements", "dorpen"), c: tx("cities", "steden"), lr: tx("Longest road", "Langste handelsroute"), la: tx("Largest army", "Grootste riddermacht"), dv: tx("point cards", "puntenkaarten"), is: tx("new islands", "nieuwe eilanden") };
  const steps = [[tx("Now", "Nu"), pick.label]];
  if (pick.plan) steps.push([tx("Saving for", "Spaart voor"), pick.plan]);
  if (aim?.nx) steps.push([tx("Then, usually", "Daarna meestal"), aim.nx[0], tx(`in ${aim.nx[1]} of ${aim.n} futures`, `in ${aim.nx[1]} van ${aim.n} toekomsten`)]);
  if (aim?.src?.length) steps.push([tx("Points from", "Punten uit"), aim.src.map(([k, s2]) => `${SRCN[k] || k} ${s2}%`).join(" · ")]);
  const t = r?.tree, treeRowsH = [];
  if (t?.root) treeRows(t.root, 0, treeRowsH, 0);
  ask.out = { pick, botC, top3, mine, res };
  body.innerHTML = `<div class="lb-card lb-answer"><div class="lb-ahead">${emblem(key, 44)}<span><b>${esc(Bot)}: <span>${esc(pick.label || tx("nothing to do", "niets te doen"))}</span></b><small>${esc(line)}</small></span></div>${say ? `<p class="lx-quote"><span>${esc(say)}</span>${why && botC === best ? ` <span>${esc(why)}</span>` : ""}</p>` : ""}</div>
    ${top3.length ? `<div class="lb-card"><div class="lt-head"><h2>${tx("Options it weighed", "Opties die het afwoog")}</h2><small>${tx("win chance after the move", "winkans na de zet")}</small></div>
      ${top3.map((c, i) => `<div class="lb-opt3"><span class="lx-n${c === botC ? " gold" : ""}">${i + 1}</span><span class="grow"><b>${esc(c.label)}</b><small>${[c === botC ? tx(`${Bot}'s pick`, `keuze van ${Bot}`) : "", c === mine ? (youDid ? tx("what you did", "wat jij deed") : tx("what the player did", "wat de speler deed")) : ""].filter(Boolean).join(" · ")}</small><span class="lx-fill" style="--c:${c === botC ? "var(--gold)" : "color-mix(in srgb, var(--ink) 35%, transparent)"}"><i style="width:${Math.round(c.win * 100)}%"></i></span></span><b class="pc">${W(c.win)}</b></div>`).join("")}
      <p class="lb-fine lb-est">${est === "review" ? tx("Win chances from your Game review of this game.", "Winkansen uit je terugblik op dit potje.") : tx("Win chances: an estimate by the Game review's quick check (160 futures per option), run now.", "Winkansen: een schatting met de snelle controle van de terugblik (160 toekomsten per optie), nu berekend.")}</p></div>`
    : `<div class="lb-card"><p class="lb-fine lb-askerr">${tx("No win chances for this position (nothing to choose, or the check is not available here).", "Geen winkansen voor deze stelling (niets te kiezen, of de controle werkt hier niet).")}</p></div>`}
    <div class="lb-card"><div class="lt-head"><h2>${tx("What it is aiming for", "Waar het op mikt")}</h2></div><div class="lb-aims">${steps.map(([h, v, s2], i) => `<div class="lb-aim${i === 0 ? " now" : ""}"><small>${esc(h)}</small><b>${esc(v)}</b>${s2 ? `<small>${esc(s2)}</small>` : ""}</div>`).join("")}</div>
      ${treeRowsH.length ? `<details class="lb-asktree"><summary>${tx("How it calculated (tree)", "Hoe het rekende (boom)")}</summary><div class="lb-tree">${treeRowsH.join("")}</div></details>` : ""}</div>`;
  setHead();
}

startLocalizer(); // v2.0.18 Dutch when the app is Dutch (the lab's own words through the app's tables)
homeHref = $("#labBack").getAttribute("href") || "./index.html"; // (?from=bots: the Bots page)
document.body.dataset.page = parseHash().page;
$("#labBack").addEventListener("click", (e) => { if (route0.page === "home") return; e.preventDefault(); back(); });
addEventListener("popstate", () => route());
addEventListener("hashchange", () => { if (parseHash().page !== route0.page || parseHash().arg !== route0.arg) route(); });
route();
(async () => {
  const frame = $("#labView");
  view = await waitEngine(frame);
  H = view.constructor.labHelpers;
  if (!st.strat || !DIMS.every(([k]) => H.AI_STRATEGY_CATEGORIES[k].levels.includes(st.strat[k]))) st.strat = { ...H.AI_PRESETS[st.preset] || H.AI_PRESETS.intermediate };
  st.preset = presetOf(st.strat);
  if (!st.mix || !DIMS.every(([k]) => H.AI_STRATEGY_CATEGORIES[k].levels.includes(st.mix[k]))) st.mix = null;
  st.tseatN = [2, 3, 4, 5, 6].includes(Number(st.tseatN)) ? Number(st.tseatN) : 4;
  if (st.players === "sea") { st.shape = "seafarers"; st.players = "4"; } // before v1.99.8 Seafarers was a Players choice
  if (!SHAPE_NAME[st.shape]) st.shape = "island";
  if (!["3", "4", "5", "6"].includes(String(st.players))) st.players = "4";
  st.players = String(st.players);
  if (fewMap(st.shape) && Number(st.players) > 4) st.players = "4";
  if (!TYPES.some((x) => x[0] === st.tmode)) st.tmode = "classic";
  if (!SHAPE_NAME[st.tshape]) st.tshape = "island";
  if (!DICES.some((x) => x[0] === st.tdice)) st.tdice = "random";
  if (!LAYOUTS.some((x) => x[0] === st.tboard)) st.tboard = "random";
  if (!Array.isArray(st.seats)) st.seats = [];
  st.seats = st.seats.slice(0, 6); while (st.seats.length < 6) st.seats.push(st.seats.length ? "intermediate" : "expert");
  st.seats = st.seats.map((k, i) => (k === "random" || (k === "mix" && st.mix) || (isCb(k) && cbOf(k)) || H.AI_PRESETS[k] ? k : i ? "intermediate" : "expert"));
  if (!GAMES_ALLOWED.includes(Number(st.games))) st.games = 100;
  st.games = Number(st.games);
  W = Object.fromEntries(Object.entries(W).filter(([k, v]) => H.AI_WEIGHT_KEYS.includes(k) && Number.isFinite(v) && v >= 0 && v <= 2));
  bindBoardTools(frame);
  $("#labNew").addEventListener("click", () => { if (st.map === "game") st.map = "random"; newBoard(); });
  $("#labSeed").value = st.seed;
  $("#labSeed").addEventListener("change", () => { st.seed = Number($("#labSeed").value) || 0; newBoard(); });
  $("#labRun").addEventListener("click", () => runTournament());
  $("#labTSeats").addEventListener("click", () => { st.tseats = st.tseats === "rotate" ? "fixed" : "rotate"; save(); renderTournamentSetup(); });
  $("#labDistinct").addEventListener("click", () => { st.distinct = !st.distinct; save(); renderTournamentSetup(); });
  $("#labPickClose").addEventListener("click", closePick);
  $("#labPick").addEventListener("click", (e) => { if (e.target === $("#labPick")) closePick(); });
  $("#paneAnalysis").addEventListener("click", (e) => { const b = e.target.closest(".lb-ii"); if (b) { const t = document.getElementById(b.dataset.info); if (t) t.hidden = !t.hidden; } });
  $("#labShowW").addEventListener("click", () => { const on = !document.body.classList.contains("lb-showw"); document.body.classList.toggle("lb-showw", on); $("#labShowW").setAttribute("aria-checked", String(on)); $("#labShowW").classList.toggle("on", on); });
  $("#paneTournament").addEventListener("click", (e) => { const b = e.target.closest(".lb-ii"); if (b) { const t = document.getElementById(b.dataset.info); if (t) t.hidden = !t.hidden; } });
  $("#labWatch").addEventListener("click", (e) => {
    if (e.target.closest("[data-full]")) { watchTourney(); return; } // v2.0.23 the theatre (was the plain full-screen game)
    if (e.target.closest("[data-stop]")) { sim.running = false; labGameCancel(); }
  });
  $("#labFullBack").addEventListener("click", closeFull);
  $("#labFullStop").addEventListener("click", () => { if (sim.running) { sim.running = false; labGameCancel(); } else closeFull(); });
  $("#labTree").addEventListener("click", onTreeTap);
  $("#labResult").addEventListener("click", (e) => { if (e.target.closest("[data-contest]")) { findContested(); return; } const b = e.target.closest("[data-spot]"); if (b) selectSpot(Number(b.dataset.spot)); });
  $("#labStepStrip").addEventListener("click", onStepsTap);
  // Board settings live in a sheet next to the board (keeps Analysis short)
  const sheet = $("#labBoardSheet");
  $("#labBoardBtn").addEventListener("click", () => { if (sheet.showModal) sheet.showModal(); else sheet.setAttribute("open", ""); });
  $("#labBoardClose").addEventListener("click", () => sheet.close ? sheet.close() : sheet.removeAttribute("open"));
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  // the sticky top bar's height (the stepping board pins right under it)
  const topH = () => document.documentElement.style.setProperty("--lb-top", `${Math.round($(".lb-top").getBoundingClientRect().height)}px`);
  topH(); addEventListener("resize", topH);
  $("#labSteps").addEventListener("click", onStepsTap);
  setFbBot(st.fbBot || (H.AI_PRESETS[st.preset] ? st.preset : "intermediate"));
  $("#labCBCard").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "cbName") e.preventDefault(); });
  await newBoard();
  // lab-131: the last run (its Result and its kept games) is back, e.g. after a Replay
  $("#labGamesCard").addEventListener("click", (e) => {
    const b = e.target.closest("[data-open]");
    if (b) { openGame(b.dataset.open, b.dataset.what, b.dataset.pid != null ? Number(b.dataset.pid) : null); return; }
    if (e.target.closest("#labRevStop")) { stopReviews(); renderGames(); return; }
  });
  try {
    const last = store(LKEY);
    await labStore.open();
    if (last?.results?.length && !sim.running && labStore.metas.some((m) => m.lab?.run === last.run)) {
      const ids = new Set(labStore.metas.map((m) => m.id));
      Object.assign(sim, { run: last.run, cfg: last.cfg, n: last.n, results: last.results.map((r) => ({ ...r, id: ids.has(r.id) ? r.id : null })), done: last.results.length });
      ui.setupOpen = false;
      sim.tEnd = runs.find((r) => r.id === last.run)?.end || null;
    }
  } catch (e) { console.warn("lab last run", e); }
  // load the tournament engine while idle, so pressing Start never waits for it (it froze the page ~1 s)
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(preloadSim, { timeout: 4000 });
  route();
  window.__lab = { watch: () => watchApi(), ready: true, ask, renderAsk, go, route0, renderHome, renderTourney, runsOf: () => runs, cbPreview, firstPos, pos, CB: () => CB, cb, ui, cbStartEdit, renderCB, renderRunCard, headline, stratOf, labelOf, full, openFull, closeFull, labStore, rev, steps, st, reach, selectSpot, findContested, ms, W: () => W, runTournament, runGames: (n, o = {}) => runTournament({ n, ...o }), newBoard, update, view: () => view, sim, runs: () => runs, tree, setPane, myBot, aggRows };
})();
