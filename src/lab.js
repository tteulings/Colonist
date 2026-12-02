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

import { stepStripHtml, stepCardHtml, stackHtml, TERM_COLOR, masterSteps, masterLineHtml } from "./ai-tree.js?v=2021";
import { masterRequest, masterAvailable, MASTER_BUDGET, budgetFor, labGameRequest, labGameCancel } from "./master.js?v=2021";
import { BOT_PROFILES, profileMini, levelFrame } from "./bot-profiles.js?v=2021";
import { drawSeats, seatKeys, aggregate, verdict, compareRuns, diffSig } from "./lab-stats.js?v=2021";
import { KNOBS, CB_BASES, CB_ICONS, CB_COLORS, strategyOf, knobPos, knobSay, loadBots, saveBots, newId, isCb, cbId, cbVer, sameStrat } from "./lab-custom.js?v=2021";
import { lang, startLocalizer } from "./i18n.js"; // v2.0.18 the lab in Dutch too (the app's localizer + tx() for the Tournament's own lines)
import { byStrength } from "./bot-stats.js?v=2021";
import { botIds, byLevel, isSearchBot } from "./bots/registry.js"; // step 4: the one list of bots
/** Step 4: games of the sim frame played by the bot host (src/bots/index.js) instead of the old loop. Opt-in: localStorage colonist.labHost = "1". Same games, same records (tests/lab197.js). */
const labHost = async () => { try { return localStorage.getItem("colonist.labHost") === "1" ? await import("./bots/index.js") : null; } catch (_) { return null; } };
import { labStore, recordOn, replayScript, entryOf, clearStore, reviewGame } from "./lab-games.js?v=2021";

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
function myBot() {
  const s = Object.fromEntries(DIMS.map(([k]) => [k, st.strat[k]]));
  if (isRules()) return { ...s, policy: "rules" }; // Simple: a rulebook, no weights
  if (st.strat.policy) s.policy = st.strat.policy; // v0.91: keep "master" (Your bot as Master used to play as the Expert)
  const ch = changedW();
  if (ch.length) s.w = Object.fromEntries(ch.map((k) => [k, W[k]]));
  return s;
}
const mixable = () => st.preset === "custom" || (changedW().length > 0 && !isRules());
const myBotDesc = () => `${presetLabel(st.preset)}${changedW().length && !isRules() ? ` · ${changedW().length} weight${changedW().length > 1 ? "s" : ""}` : ""}`;

// ── Analysis ─────────────────────────────────────────────────────────────
function renderControls() {
  seg($("#labMode"), MODES, st.mode, "mode", (v) => { st.mode = v; modePicked = modeSig; tree.sel = null; update(); });
  const presetItems = PRESETS.map((p) => [p, H.AI_PRESET_INFO[p].label]);
  if (st.preset === "custom") presetItems.push(["custom", "Custom"]);
  seg($("#labPreset"), presetItems, st.preset, "preset", (v) => { if (v === "custom") return; st.preset = v; st.strat = { ...H.AI_PRESETS[v] }; update(); });
  $("#labDims").hidden = isRules(); // Simple: a rulebook, the five dials don't apply
  $("#labDims").innerHTML = DIMS.map(([k, l]) => `<div class="lb-row lb-dim"><span title="${esc(H.AI_STRATEGY_CATEGORIES[k].descriptions[st.strat[k]])}">${l}</span><div class="lb-seg" data-dim="${k}" role="radiogroup" aria-label="${l}"></div></div>`).join("");
  DIMS.forEach(([k]) => seg($(`[data-dim="${k}"]`), H.AI_STRATEGY_CATEGORIES[k].levels.map((lv) => [lv, levelLabel(lv)]), st.strat[k], "lv", (v) => {
    st.strat = { ...st.strat, [k]: v };
    delete st.strat.policy; // a dial makes Simple a scoring bot again
    st.preset = presetOf(st.strat);
    update();
  }));
  renderCalcHead();
  $("#labMixRow").hidden = !(mixable() || st.mix);
  $("#labMixBtn").textContent = mixable() ? (st.mix ? "Update Custom mix" : "Save as Custom mix") : "Remove Custom mix";
  $("#labMixSt").textContent = st.mix ? "Custom mix saved" : "";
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

// Calculation: one slider per weight (×multiplier on the real term; Reset restores the exact defaults)
function wValue(k) {
  const m = W[k] ?? 1;
  return xfmt(m); // v0.87 review: every weight reads as a multiplier (the subtitle names the base value)
  // eslint-disable-next-line no-unreachable
  if (k === "margin") {
    const t = st.strat.trading;
    if (t === "none" || t === "conservative") return `${xfmt(m)}`;
    return `${Math.round((t === "aggressive" ? 3 : 8) * m * 10) / 10}%`;
  }
  if (k === "card") return (H.AI_PLAN_WEIGHTS.devCard * m).toFixed(2);
  return xfmt(m);
}
function renderCalcHead() {
  const n = changedW().length;
  const open = !$("#labCalc").hidden;
  $("#labCalcBtn").setAttribute("aria-expanded", String(open));
  document.querySelector(".lb-calc").hidden = isRules(); // Simple: no weights at all
  $("#labCalcSt").innerHTML = isRules() ? "not used by Simple (no scores)" : n ? `<button type="button" class="lb-link" id="labReset">Reset</button> · ${n} changed` : "default weights";
  $("#labReset")?.addEventListener("click", () => { W = {}; saveW(); renderCalc(); update(); });
}
function renderCalc() {
  const el = $("#labCalc");
  el.innerHTML = WEIGHTS.map(([g, ws]) => `<div class="lb-grp">${g}</div>${ws.map(([k, l, sub, play]) => {
    const m = W[k] ?? 1;
    return `<div class="lb-sl"><label for="w-${k}">${esc(l)}${play ? `<span class="lb-tagp" title="Only changes how it plays (deals with players), not the heatmap">play only</span>` : ""}<small>${esc(sub)}</small></label><output id="wo-${k}" class="${m !== 1 ? "chg" : ""}">${wValue(k)}</output><input type="range" id="w-${k}" data-w="${k}" min="0" max="2" step="0.05" value="${m}" aria-describedby="wo-${k}" /></div>`;
  }).join("")}`).join("");
  el.querySelectorAll("input[data-w]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const k = inp.dataset.w, v = Math.round(Number(inp.value) * 100) / 100;
      if (Math.abs(v - 1) < 1e-9) delete W[k]; else W[k] = v;
      saveW();
      const o = $(`#wo-${k}`); o.textContent = wValue(k); o.classList.toggle("chg", v !== 1);
      renderCalcHead();
      scheduleUpdate();
    });
  });
  renderCalcHead();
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
  if (st.pane !== "analysis") { view.analysis.lab = null; view.requestBoardDraw(); return; } // Tournament: a clean board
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
  out.innerHTML = `${late}<div class="lb-rhead"><i class="lb-dot" style="background:${p.color}"></i><b>${esc(p.name)} · ${esc(r.title)}</b><span class="lb-sc" title="${UNIT}">${r.fmt === "int" ? `${Math.round(r.score)} pips` : f2(r.score)}</span></div>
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
  const wv = n.w ? (W[n.w] ?? 1) : null;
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
  renderRunCard();
}

// the bot picker (a sheet): Random on top, then every preset, strongest first; the Custom mix only when one was saved
let pickSeat = 0;
function openPick(i) {
  pickSeat = i;
  const cur = seatKey(i);
  const opt = (k, name, sub, right) => `<button type="button" class="lb-opt${k === cur ? " on" : ""}" data-k="${k}" role="radio" aria-checked="${k === cur}">${emblem(k, 34)}<span><b>${esc(name)}</b><small>${sub}</small></span>${right || ""}</button>`;
  $("#labPickT").textContent = `Seat ${i + 1}: pick a bot`;
  $("#labPickList").innerHTML = opt("random", "Random", "draws a different bot every game")
    + poolKeys().map((k) => opt(k, presetLabel(k), esc(P[k]?.tagline || ""), P[k] ? dotsHtml(k) : "")).join("")
    + CB.map((b) => opt(`cb:${b.id}`, b.name, subOf(`cb:${b.id}`))).join("")
    + (st.mix ? opt("mix", "Custom mix", "saved in Analysis") : "");
  $("#labPickList").querySelectorAll(".lb-opt").forEach((b) => b.addEventListener("click", () => {
    st.seats[pickSeat] = b.dataset.k; save(); closePick(); renderTournamentSetup(); renderRunCard();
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
const dotsRow = (key) => { const d = gameDots(key), cut = d.slice(-24); return `<span class="lb-wl" aria-label="${tx("Wins and losses", "Gewonnen en verloren")}: ${d.filter(Boolean).length}/${d.length}">${d.length > cut.length ? `<small>+${d.length - cut.length}</small>` : ""}${cut.map((w) => `<i class="${w ? "w" : ""}"></i>`).join("")}</span>`; };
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
const timeText = (s) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`);
const etaSec = () => (sim.doneRun ? ((sim.msTotal / sim.doneRun) * (sim.n - sim.done)) / 1000 : null);
function renderStand(final = false) {
  const el = $("#labStand");
  if (!sim.results.length && !sim.running) { el.hidden = true; return; }
  el.hidden = final;
  renderRunCard();
  if (final) return;
  const rows = aggRows();
  el.innerHTML = `<div class="lt-head"><h2>${tx("Standings", "Stand")}</h2><small>${sim.done} ${tx("of", "van")} ${sim.n} ${tx("games", "potjes")}</small></div>
    ${rows.length ? tableHtml(rows) : `<p class="lb-fine">${tx("The first game is on: the standings appear after it.", "Het eerste potje loopt: de stand verschijnt daarna.")}</p>`}`;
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
function renderSummary() {
  const el = $("#labSummary");
  if (!sim.results.length || sim.running) { el.hidden = true; return; }
  const rows = aggRows(), v = verdict(rows), cfg = sim.cfg;
  const title = specTitle(cfg.spec, cfg.distinct);
  const h = headline(rows);
  const pod = rows.slice(0, 3), order = pod.length === 3 ? [pod[1], pod[0], pod[2]] : pod.length === 2 ? [pod[1], pod[0]] : pod;
  const watchG = sim.results.find((r) => r.id && h.L && r.keys[r.winner] === h.L.key) || sim.results.find((r) => r.id);
  const more = Math.min(GAMES_ALLOWED[0], 200);
  el.hidden = false;
  el.innerHTML = `<div class="lt-head"><h2>${tx("Result", "Uitslag")}</h2><small>${sim.results.length} ${tx("games", "potjes")} · ${esc(cfgText(cfg))}</small></div>
    <div class="lb-podium" aria-label="${tx("Podium", "Podium")}">${order.map((r) => { const place = rows.indexOf(r) + 1; return `<div class="lb-pod p${place}">${emblem(r.key, place === 1 ? 52 : 40)}<b${isCb(r.key) ? " data-nm" : ""}>${esc(r.label)}</b><span class="lb-podv">${r.n < CI_MIN ? `${r.wins}/${r.n}` : pct(r.p)}</span><i>${place}</i></div>`; }).join("")}</div>
    <p class="lb-verdict v-${h.clear ? "clear" : "unclear"}" id="labHeadline" data-i18n-skip>${esc(h.text)}</p>
    <div class="lb-btnrow"><button type="button" class="lb-btn primary" id="labMore">${tx(`Play ${more} more`, `Speel er ${more} meer`)}</button>${watchG ? `<button type="button" class="lb-btn" id="labWatchG" data-open="${esc(watchG.id)}">${tx("Watch a game", "Bekijk een potje")}</button>` : ""}</div>
    ${tableHtml(rows)}
    ${cfg.revN ? `<p class="lb-fine">${tx(`Review: ${sim.results.filter((r) => r.acc).length} of ${Math.min(cfg.revN, sim.results.length)} games checked${rev.busy ? ", going on (Games of this run)" : ""}. Accuracy counts finished reviews only (deep round).`, `Terugblik: ${sim.results.filter((r) => r.acc).length} van ${Math.min(cfg.revN, sim.results.length)} potjes bekeken${rev.busy ? ", loopt nog" : ""}.`)}</p>` : ""}
    <div class="lb-btnrow"><button type="button" class="lb-btn" id="labSave"${sim.saved ? " disabled" : ""}>${sim.saved ? tx("Saved", "Bewaard") : tx("Save run", "Ronde bewaren")}</button><button type="button" class="lb-btn" id="labAgain">${tx("Run again", "Opnieuw")}</button></div>
    <button type="button" class="lb-link" id="labCopy">${tx("Copy result as text", "Uitslag kopiëren als tekst")}</button>`;
  $("#labSave").addEventListener("click", () => { saveRun(); renderSummary(); renderHist(); });
  $("#labAgain").addEventListener("click", () => { runTournament(); });
  $("#labMore").addEventListener("click", () => { runTournament({ more }); });
  $("#labWatchG")?.addEventListener("click", (e) => openGame(e.currentTarget.dataset.open, "replay"));
  $("#labCopy").addEventListener("click", async () => {
    const t = runText(rows, v, title, sim.results.length);
    try { await navigator.clipboard.writeText(t); $("#labCopy").textContent = tx("Copied", "Gekopieerd"); } catch (_) { $("#labCopy").textContent = tx("Copy failed", "Kopiëren mislukt"); }
  });
}

// ── v2.0.18 the run card: while a run goes (and after it) the set-up folds into one line of chips; Edit opens it
// again (only when no run goes). Progress (game k of N, time left), Watch / Instant, and a Stop clear of everything. ──
const ui = { setupOpen: true };
function chipsHtml() {
  const c = sim.running && sim.cfg ? sim.cfg : { n: st.games, mode: st.tmode, shape: st.tshape, tboard: st.tboard, dice: st.tdice, spec: seatSpec(), distinct: !!st.distinct };
  const lay = (LAYOUTS.find((x) => x[0] === c.tboard) || LAYOUTS[0])[1], dice = (DICES.find((x) => x[0] === c.dice) || DICES[0])[1];
  // each value in its own span: the page localizer puts the map, layout and dice names into Dutch like everywhere else
  const chips = [esc(`${c.n} ${tx("games", "potjes")}`), c.mode === "rush" ? "Rush" : esc(tx("Classic", "Klassiek")), `<span>${esc(SHAPE_NAME[c.shape || "island"])}</span>`, `${tx("Layout", "Indeling")}: <span>${esc(lay)}</span>`, `${tx("Dice", "Dobbelstenen")}: <span>${esc(dice)}</span>`, esc(st.speed === "watch" ? tx("Watch", "Kijken") : tx("Instant", "Direct"))];
  const title = specTitle(c.spec || [], c.distinct), titleNl = isNl() ? title.replace(/\b(Hard|Medium|Easy|Builder|Trader|Shark)\b/g, (m) => NAME_NL[m]).replace(/ vs /g, " tegen ").replace(/random bots/, "willekeurige bots").replace(", all different", ", allemaal anders") : title;
  return `<div class="lb-chiprow"><span class="lb-sumchip lb-lineup">${(c.spec || []).map((k) => emblem(k, 20)).join("")}<span data-i18n-skip>${esc(titleNl)}</span></span>${chips.map((x) => `<span class="lb-sumchip">${x}</span>`).join("")}</div>`;
}
function renderRunCard() {
  const el = $("#labRunCard");
  if (!el || !H) return;
  const run = sim.running, collapsed = run || !ui.setupOpen;
  document.body.classList.toggle("lb-trun", run);
  document.body.classList.toggle("lb-twatch", run && st.speed === "watch"); // Watch: a smaller board (Instant leaves the board alone: no redraw while games run)
  document.body.classList.toggle("lb-tfold", collapsed);
  el.hidden = !collapsed;
  if (!collapsed) return;
  const eta = etaSec();
  const doneNow = sim.done, cur = Math.min(sim.n, sim.done + 1);
  const bigHtml = `<b>${doneNow}</b><span>${tx(`of ${sim.n} games done`, `van ${sim.n} potjes klaar`)}</span><em>${eta == null ? tx(`game ${cur} is on`, `potje ${cur} loopt`) : tx(`about ${timeText(eta)} left`, `nog ongeveer ${timeText(eta)}`)}</em>`;
  if (run && el.dataset.mode === "run" && el.querySelector("#labStop")) { // only the numbers change: the buttons stay put (a redraw could swallow a tap)
    el.querySelector(".lb-runbig").innerHTML = bigHtml;
    el.querySelector(".lb-progbig i").style.width = `${(doneNow / Math.max(1, sim.n)) * 100}%`;
    el.querySelector(".lb-progbig").setAttribute("aria-valuenow", String(doneNow));
    return;
  }
  el.dataset.mode = run ? "run" : "idle";
  el.innerHTML = `<div class="lt-head"><h2>${run ? tx("Tournament running", "Toernooi loopt") : tx("Tournament", "Toernooi")}</h2><button type="button" class="lb-btn lb-edit" id="labEdit"${run ? ` disabled title="${tx("Stop the run to edit", "Stop de ronde om te wijzigen")}"` : ""}>${tx("Edit", "Wijzigen")}</button></div>
    ${chipsHtml()}
    ${run ? `<div class="lb-runbig">${bigHtml}</div>
    <div class="lb-prog lb-progbig" role="progressbar" aria-valuemin="0" aria-valuemax="${sim.n}" aria-valuenow="${doneNow}"><i style="width:${(doneNow / Math.max(1, sim.n)) * 100}%"></i></div>
    <div class="lb-runctl"><div class="lb-seg" id="labRunSpeed" role="radiogroup" aria-label="${tx("Speed", "Snelheid")}"></div><button type="button" class="lb-btn lb-stopbtn" id="labStop">${tx("Stop", "Stop")}</button></div>`
    : `<button type="button" class="lb-btn primary" id="labRun2">${tx(`Start ${st.games} games`, `Start ${st.games} potjes`)}</button>`}`;
  $("#labEdit").addEventListener("click", () => { if (sim.running) return; ui.setupOpen = true; renderRunCard(); $("#labLineupCard").scrollIntoView({ block: "start", behavior: "smooth" }); });
  if (run) {
    seg($("#labRunSpeed"), SPEEDS.map(([k, l]) => [k, k === "watch" ? tx("Watch", "Kijken") : tx("Instant", "Direct")]), st.speed, "speed", (v) => { st.speed = v; save(); el.dataset.mode = ""; renderRunCard(); });
    $("#labStop").addEventListener("click", () => { sim.running = false; labGameCancel(); });
  } else $("#labRun2").addEventListener("click", () => runTournament());
}

// ── v2.0.18 Custom bots: start from a real bot, name it, pick a look, move a few knobs that the bot really reads
// (src/lab-custom.js). Saved on this phone. Usable in any seat of the Tournament. Live: a change saved while a run goes
// becomes a new version from the NEXT game; the standings keep each version on its own row ("My bot v2"). ──
const KGROUPS = [["Building", "Bouwen", ["expansion", "patience", "road", "prod", "port"]], ["Trading", "Handelen", ["trading", "margin"]], ["Cards", "Kaarten", ["devCards", "card"]], ["Robber and the table", "Rover en de tafel", ["awareness", "leader"]]];
const cb = { edit: null, draft: null, msg: "" };
const cbSave = () => saveBots(localStorage, CB);
const usedInRun = (id) => sim.running && (sim.cfg?.spec || []).includes(`cb:${id}`);
function cbStartEdit(id) {
  if (id === "new") {
    const n = CB.length + 1;
    cb.draft = { id: newId(), name: n > 1 ? `${tx("My bot", "Mijn bot")} ${n}` : tx("My bot", "Mijn bot"), base: "expert", icon: CB_ICONS[(n - 1) % CB_ICONS.length], color: CB_COLORS[(n - 1) % CB_COLORS.length], knobs: {}, v: 0, vers: {} };
  } else { const b = CB.find((x) => x.id === id); if (!b) return; cb.draft = JSON.parse(JSON.stringify(b)); }
  cb.edit = cb.draft.id; cb.msg = "";
  renderCB();
  $("#labCBCard").scrollIntoView({ block: "start", behavior: "smooth" });
}
const LEVEL_NL = { simple: "Basis", medium: "Gemiddeld", complex: "Complex", none: "Nooit", conservative: "Voorzichtig", balanced: "Eerlijk", aggressive: "Gretig", reactive: "Als handig", strategic: "Strategisch", basic: "Basis", advanced: "Gevorderd" };
const NAME_NL = { Easy: "Makkelijk", Medium: "Gemiddeld", Hard: "Moeilijk", Builder: "Bouwer", Trader: "Handelaar", Shark: "Haai" };
/** A preset's name in the app language (inside the custom bot editor, which the page localizer leaves alone). */
const pName = (k) => { const l = presetLabel(k); return isNl() ? NAME_NL[l] || l : l; };
function knobLevelWord(x, s) {
  if (x.kind === "dial") return isNl() ? LEVEL_NL[s[x.k]] || s[x.k] : levelLabel(s[x.k]);
  const m = s.w?.[x.k] ?? 1;
  return m === 1 ? tx("as base", "als basis") : `×${numNl(m)}`;
}
function knobHtml(x, d) {
  const s = strategyOf(d, H.AI_PRESETS), pos = knobPos(x, d, H.AI_PRESETS), n = x.kind === "dial" ? x.levels.length : x.steps.length;
  const say = knobSay(x, s, isNl()), base = strategyOf({ ...d, knobs: {} }, H.AI_PRESETS);
  const changed = x.kind === "dial" ? s[x.k] !== base[x.k] : (s.w?.[x.k] ?? 1) !== 1;
  return `<div class="lb-sl lb-knob${say.off ? " off" : ""}" data-knob="${x.k}"><label for="cbk-${x.k}">${esc(isNl() ? x.nl : x.en)}</label><output id="cbo-${x.k}" class="${changed ? "chg" : ""}">${esc(knobLevelWord(x, s))}</output>
    <input type="range" id="cbk-${x.k}" data-k="${x.k}" min="0" max="${n - 1}" step="1" value="${pos}" aria-describedby="cbs-${x.k}" />
    <small class="lb-say" id="cbs-${x.k}">${esc(say.text)}${say.off ? ` <em>(${esc(say.off)})</em>` : ""}</small></div>`;
}
function cbEditorHtml(d) {
  const live = usedInRun(d.id) && d.v > 0;
  const nextG = Math.min(sim.n, sim.game + 1);
  return `<div class="lb-cbed" data-i18n-skip>
    <div class="lb-cbtop">${cbAvatar(d, 48)}<label class="lb-cbname"><span>${tx("Name", "Naam")}</span><input id="cbName" type="text" maxlength="24" value="${esc(d.name)}" autocomplete="off" /></label></div>
    <div class="lb-row"><span>${tx("Start from", "Basis")}</span><div class="lb-seg lb-wrap" id="cbBase" role="radiogroup" aria-label="${tx("Start from", "Basis")}"></div></div>
    <div class="lb-row"><span>${tx("Look", "Uiterlijk")}</span><div class="lb-looks"><div class="lb-icons" role="radiogroup" aria-label="${tx("Avatar", "Avatar")}">${CB_ICONS.map((ic) => `<button type="button" role="radio" aria-checked="${ic === d.icon}" class="lb-icon${ic === d.icon ? " on" : ""}" data-icon="${ic}" aria-label="${esc(P[ic]?.label || ic)}">${profileMini(ic, 20)}</button>`).join("")}</div>
      <div class="lb-cols" role="radiogroup" aria-label="${tx("Colour", "Kleur")}">${CB_COLORS.map((c) => `<button type="button" role="radio" aria-checked="${c === d.color}" class="lb-colr${c === d.color ? " on" : ""}" data-col="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("")}</div></div></div>
    ${KGROUPS.map(([en, nl, ks]) => `<div class="lb-grp">${tx(en, nl)}</div>${ks.map((k) => knobHtml(KNOBS.find((x) => x.k === k), d)).join("")}`).join("")}
    ${live ? `<p class="lb-livenote" role="status">${tx(`Live: this bot is in the running tournament. Save makes v${d.v + 1}; it plays from game ${nextG} (the next game). Games before stay counted as v${d.v}.`, `Live: deze bot speelt in het lopende toernooi. Bewaren maakt v${d.v + 1}; die speelt vanaf potje ${nextG} (het volgende). Eerdere potjes blijven bij v${d.v}.`)}</p>` : ""}
    ${cb.msg ? `<p class="lb-fine lb-cbmsg" role="status">${esc(cb.msg)}</p>` : ""}
    <div class="lb-btnrow"><button type="button" class="lb-btn primary" id="cbSave">${live ? tx("Apply from next game", "Toepassen vanaf volgend potje") : tx("Save bot", "Bot bewaren")}</button><button type="button" class="lb-btn" id="cbCancel">${tx("Close", "Sluiten")}</button></div>
    ${d.v > 0 ? `<button type="button" class="lb-link lb-danger" id="cbDel"${usedInRun(d.id) ? " disabled" : ""}>${tx("Delete this bot", "Deze bot verwijderen")}</button>` : ""}
  </div>`;
}
function renderCB() {
  const el = $("#labCBCard");
  if (!el || !H) return;
  const d = cb.edit ? cb.draft : null;
  const list = CB.map((b) => `<div class="lb-cbrow${cb.edit === b.id ? " sel" : ""}">${emblem(`cb:${b.id}`, 36)}<span class="nm"><b data-nm>${esc(b.name)}</b><small>v${b.v} · ${tx("from", "vanaf")} ${esc(presetLabel(b.base))}</small></span>
    <button type="button" class="lb-btn lb-sm" data-cbedit="${b.id}">${usedInRun(b.id) ? tx("Tweak", "Bijstellen") : tx("Edit", "Wijzigen")}</button>${sim.running ? "" : `<button type="button" class="lb-btn lb-sm" data-cbseat="${b.id}" aria-label="${tx("Put in seat 1", "Op stoel 1 zetten")}">${tx("Seat 1", "Stoel 1")}</button>`}</div>`).join("");
  el.innerHTML = `<div class="lt-head"><h2>${tx("Custom bots", "Eigen bots")}</h2>${d ? "" : `<button type="button" class="lb-link" id="cbNew">${tx("+ New bot", "+ Nieuwe bot")}</button>`}</div>
    ${CB.length || d ? "" : `<p class="lb-fine">${tx("Build your own bot: start from a real one, give it a name and a look, and move the knobs that change how it plays. Saved on this phone; pick it for any seat.", "Bouw je eigen bot: begin bij een echte, geef hem een naam en een uiterlijk en verschuif de knoppen die bepalen hoe hij speelt. Bewaard op deze telefoon; kies hem voor elke stoel.")}</p>`}
    ${list ? `<div class="lb-cblist">${list}</div>` : ""}
    ${d ? cbEditorHtml(d) : ""}`;
  el.querySelector("#cbNew")?.addEventListener("click", () => cbStartEdit("new"));
  el.querySelectorAll("[data-cbedit]").forEach((b) => b.addEventListener("click", () => cbStartEdit(b.dataset.cbedit)));
  el.querySelectorAll("[data-cbseat]").forEach((b) => b.addEventListener("click", () => { st.seats[0] = `cb:${b.dataset.cbseat}`; save(); renderTournamentSetup(); }));
  if (!d) return;
  seg($("#cbBase"), CB_BASES.map((k) => [k, pName(k)]), d.base, "cbb", (v) => { d.base = v; d.knobs = {}; cb.msg = tx(`Knobs set back to ${pName(v)}.`, `Knoppen terug naar ${pName(v)}.`); renderCB(); });
  $("#cbName").addEventListener("input", (e) => { d.name = e.target.value.slice(0, 24); });
  el.querySelectorAll("[data-icon]").forEach((b) => b.addEventListener("click", () => { d.icon = b.dataset.icon; renderCB(); }));
  el.querySelectorAll("[data-col]").forEach((b) => b.addEventListener("click", () => { d.color = b.dataset.col; renderCB(); }));
  el.querySelectorAll(".lb-knob input").forEach((inp) => inp.addEventListener("input", () => {
    const x = KNOBS.find((k) => k.k === inp.dataset.k), i = Number(inp.value);
    d.knobs = { ...d.knobs, [x.k]: x.kind === "dial" ? x.levels[i] : x.steps[i] };
    // only the words change (the slider keeps the finger); a dial can switch other knobs on or off, so all words are refreshed
    KNOBS.forEach((y) => { const row = el.querySelector(`[data-knob="${y.k}"]`); if (!row) return; const s2 = strategyOf(d, H.AI_PRESETS), say = knobSay(y, s2, isNl());
      row.classList.toggle("off", !!say.off); row.querySelector(".lb-say").innerHTML = `${esc(say.text)}${say.off ? ` <em>(${esc(say.off)})</em>` : ""}`; row.querySelector("output").textContent = knobLevelWord(y, s2); });
  }));
  $("#cbCancel").addEventListener("click", () => { cb.edit = null; cb.draft = null; renderCB(); });
  $("#cbDel")?.addEventListener("click", () => {
    if (!confirm(tx(`Delete ${d.name}?`, `${d.name} verwijderen?`))) return;
    CB = CB.filter((b) => b.id !== d.id); cbSave();
    st.seats = st.seats.map((k) => (k === `cb:${d.id}` ? "intermediate" : k)); save();
    cb.edit = null; cb.draft = null; renderCB(); renderTournamentSetup();
  });
  $("#cbSave").addEventListener("click", () => {
    const strat = strategyOf(d, H.AI_PRESETS), old = CB.find((b) => b.id === d.id);
    d.name = (d.name || "").trim() || tx("My bot", "Mijn bot");
    if (!old) { d.v = 1; d.vers = { 1: strat }; CB.push(d); cb.msg = tx(`${d.name} saved. Pick it for a seat in the Line-up.`, `${d.name} bewaard. Kies hem voor een stoel in de opstelling.`); }
    else {
      const was = old.v;
      if (!sameStrat(strat, old.vers[old.v] || strategyOf(old, H.AI_PRESETS))) { d.v = old.v + 1; d.vers = { ...old.vers, [d.v]: strat }; }
      Object.assign(old, JSON.parse(JSON.stringify(d)));
      cb.msg = old.v === was ? tx("Saved (name and look; the play is unchanged).", "Bewaard (naam en uiterlijk; het spel is hetzelfde).")
        : usedInRun(old.id) ? tx(`v${old.v} saved: it plays from game ${Math.min(sim.n, sim.game + 1)}. The standings show v${was} and v${old.v} apart.`, `v${old.v} bewaard: speelt vanaf potje ${Math.min(sim.n, sim.game + 1)}. De stand toont v${was} en v${old.v} apart.`)
          : tx(`v${old.v} saved.`, `v${old.v} bewaard.`);
    }
    cbSave();
    cb.draft = JSON.parse(JSON.stringify(CB.find((b) => b.id === d.id)));
    renderCB(); if (!sim.running) renderTournamentSetup(); else { renderStand(); }
  });
}

// Saved runs: this phone only (localStorage)
const RKEY = "colonist.lab.runs";
let runs = store(RKEY) || [];
const picked = new Set();
function saveRun() {
  if (!sim.results.length || sim.saved) return;
  const rows = aggRows(), v = verdict(rows), cfg = sim.cfg;
  runs.unshift({ id: Date.now(), n: sim.results.length, title: specTitle(cfg.spec, cfg.distinct), board: cfg.tboard, mode: cfg.mode, shape: cfg.shape, dice: cfg.dice, nSeats: cfg.nSeats, line: v.line, who: cfg.spec,
    rows: rows.map(({ key, label, n, wins, p, lo, hi, fair, avgVp, avgTurns }) => ({ key, label, n, wins, p, lo, hi, fair, avgVp, avgTurns })) });
  runs = runs.slice(0, 30);
  put(RKEY, runs);
  sim.saved = true;
}
const when = (id) => { const d = new Date(id), t = new Date(), same = d.toDateString() === t.toDateString(); return `${same ? "Today" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`; };
function renderHist() {
  const el = $("#labHist");
  if (!runs.length) { el.hidden = true; return; }
  el.hidden = false;
  const sel = runs.filter((r) => picked.has(r.id));
  let cmp = "";
  if (sel.length === 2) {
    const c = compareRuns(sel[0], sel[1]);
    cmp = `<div class="lb-cmp"><b>${esc(sel[0].title)} vs ${esc(sel[1].title)}</b>${c.length ? c.map((x) => `<div>${esc(x.label)}: ${pct(x.a)} vs ${pct(x.b)} · ${x.sig ? `gap ${Math.abs(Math.round(x.diff * 100))} pts, 95% sure` : "no clear gap"}</div>`).join("") : "<div>No bot in common.</div>"}</div>`;
  }
  el.innerHTML = `<div class="lt-head"><h2>Saved runs</h2><small>on this phone · tick 2 to compare</small></div>
    <div class="lb-hist">${runs.map((r) => `<div class="lb-rr"><button type="button" class="lb-ck${picked.has(r.id) ? " on" : ""}" role="checkbox" aria-checked="${picked.has(r.id)}" data-pick="${r.id}" aria-label="Select ${esc(r.title)}"></button>
      <div><span class="tt">${esc(r.title)}</span><small>${esc(when(r.id))} · ${r.n} games · ${esc(cfgText({ mode: r.mode, shape: r.shape, tboard: r.board, dice: r.dice }))}</small><span class="lb-chips">${r.rows.map((x) => emblem(x.key, 20)).join("")}</span>
      <small class="lb-vl">${esc(r.line)}</small></div><b>${pct(r.rows[0]?.p ?? 0)}<small>${esc(r.rows[0]?.label || "")}</small></b></div>`).join("")}</div>
    ${cmp}
    <div class="lb-btnrow"><button type="button" class="lb-btn" id="labDelRuns"${picked.size ? "" : " disabled"}>Delete ticked</button></div>`;
  el.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => {
    const id = Number(b.dataset.pick);
    if (picked.has(id)) picked.delete(id); else { if (picked.size >= 2) picked.delete([...picked][0]); picked.add(id); }
    renderHist();
  }));
  $("#labDelRuns").addEventListener("click", () => { runs = runs.filter((r) => !picked.has(r.id)); picked.clear(); put(RKEY, runs); renderHist(); });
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
    const idle = st.pane === "tournament";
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
  el.innerHTML = `<div class="lt-head"><h2>Games of this run</h2><small>${kept} kept on this phone · ${kbText(labStore.bytes)} of ${kbText(labStore.budget)}</small></div>
    <div class="lb-glist">${rows}</div>
    ${sim.unkept ? `<p class="lb-fine">${sim.unkept} game${sim.unkept > 1 ? "s" : ""} not kept.</p>` : ""}
    <div class="lb-btnrow">${rev.busy ? `<button type="button" class="lb-btn" id="labRevStop">Stop reviewing</button>` : ""}</div>
    <p class="lb-fine">Replay plays the game again with the running win chance; a bot's accuracy opens its review. Only the last run is kept (at most ${labStore.lim.games} games); a new run replaces it.</p>`;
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
  if (more) Object.assign(sim, { running: true, n: cfg.n, done: start, errors: 0, game: start, restore: true, cfg, curKeys: null, msTotal: 0, doneRun: 0, saved: false });
  else Object.assign(sim, { running: true, n: cfg.n, done: 0, errors: 0, game: 0, restore: true, results: [], cfg, curKeys: null, msTotal: 0, doneRun: 0, saved: false, run: Date.now(), unkept: 0 });
  ui.setupOpen = false;
  // v2.0.18 a soft redraw of your Analysis board still pending (game.js _softRender, 60 ms) would draw the board once after Start: drop it
  if (view?._softRT) { try { $("#labView").contentWindow.clearTimeout(view._softRT); } catch (_) { /* gone */ } view._softRT = null; } // (its timer lives in the board frame)
  if (!more) { stopReviews(); rev.done = 0; }
  if (!more) await clearStore(); // the games of the last run make way (lab-131: kept for Replay / the review)
  saveLast();
  $("#labSummary").hidden = true;
  renderTournamentSetup();
  renderStand();
  const g = await waitEngine(frame);
  let saved = null; // your board while games are watched
  const watchOn = () => st.speed === "watch" && !!view;
  const hold = () => { if (!saved) { saved = view.serializeState(); sim.watching = true; } }; // keep your Analysis board to put back
  // lab-137: the progress bar, the board and the scores come into view at Start, whatever the speed
  renderWatch(null);
  const br = $("#labWatch").getBoundingClientRect();
  if (br.top < 100 || $("#labLast").getBoundingClientRect().bottom > innerHeight) $("#labWatch").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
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
      const seed = SEED0 + i * 7919;
      // a game with a Master / Super seat is played whole in the lab's Web Worker (same boards and dice). lab-131: it reports
      // its turn, points and the searching seat as it goes (and the position, so Watch follows it); Stop ends it at once
      if (strategies.some(isSlow) && masterAvailable()) {
        sim.slow = true;
        let first = true, lastDraw = 0;
        renderWatch(null); renderStand();
        const m = await labGameRequest({ type: "game", seed, strategies, map: cfg.tboard, ...game, opts: { ...MASTER_BUDGET }, watch: true, budgets: strategies.map((x) => (isSlow(x) ? budgetFor(x.policy) : null)) }, (p) => {
          if (!sim.running) return;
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
        slowGames += 1;
        sim.results.push({ game: i + 1, keys, winner: m.winner, turns: m.turns, vp: m.vp, ms: m.ms });
        sim.done += 1; sim.doneRun += 1; sim.msTotal += performance.now() - t0;
        // the same game again in the sim frame from the worker's decisions, recorded (Replay; the review with the switch on)
        try { if (await replayScript(g, { strategies, seed, map: cfg.tboard, game, script: m.script || [], result: m }, i < cfg.revN, await labHost())) await keep(sim.results.length - 1); else sim.unkept += 1; }
        catch (e) { sim.unkept += 1; console.warn("lab keep", e); }
        sim.live = { turn: m.turns, vp: m.vp };
        renderStand(); renderTournamentSetup();
        if (watchOn() && sim.running && !first) { renderWatch(null, m.winner ?? -1); await sleep(i + 1 < cfg.n ? 900 : 1400); }
        continue;
      }
      try {
        recordOn(g, i < cfg.revN); // lab-131: a game to review records every seat's real choices
        g._labSimStart(strategies, { players: keys.length, map: cfg.tboard, ...game, seed, host: await labHost() });
        let r = { done: false }, shown = false;
        do {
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
        if (!rush) await keep(sim.results.length - 1).catch((e) => { sim.unkept += 1; console.warn("lab keep", e); });
        renderStand(); renderTournamentSetup();
        if (watchOn() && sim.running) { view._labWatch(g); feedFull(() => g.serializeState()); renderWatch(g, r.winner ?? -1); await sleep(i + 1 < cfg.n ? 900 : 1400); }
      } catch (e) { sim.errors += 1; recordOn(g, false); console.error("tournament game failed", e); }
    }
  } finally {
    sim.running = false;
    sim.watching = false;
    sim.live = null; sim.gameT0 = 0;
    labGameCancel(); // a Stop in the middle of a Master / Super game: end it in the worker too
    renderWatch(null);
    if (saved && sim.restore) {
      view.loadFromStorage(saved);
      view._labAfterLoad(true);
      applyHand();
    }
    renderCB();
    if (sim.doneRun && !watchOn()) put(MKEY, Math.round(sim.msTotal / sim.doneRun), sessionStorage);
    saveLast();
    renderStand(true);
    renderSummary();
    renderGames();
    renderHist();
    renderTournamentSetup();
    update();
  }
  const rows = aggRows();
  return { ...sim, rows, slowGames, verdict: verdict(rows) };
}

const preloadSim = () => { const f = $("#labSim"); if (!f.src) f.src = "./index.html?lab=sim"; };
function setPane(p) {
  if (p === "tournament") preloadSim();
  st.pane = p;
  document.body.dataset.pane = p;
  if (p !== "analysis") setStepping(false);
  else if (tree.view === "steps" && tree.data?.steps?.length) setStepping(true);
  document.querySelectorAll("#labPanes button").forEach((b) => { const on = b.dataset.pane === p; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
  $("#paneAnalysis").hidden = p !== "analysis";
  $("#paneTournament").hidden = p !== "tournament";
  if (!sim.running) renderWatch(null); else renderLegend();
  if (view && !sim.watching) { view.analysis.lab = p === "analysis" ? view.analysis.lab : null; if (p === "analysis") update(); else view.requestBoardDraw(); }
  save();
}

startLocalizer(); // v2.0.18 Dutch when the app is Dutch (the lab's own words through the app's tables)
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
  $("#paneTournament").addEventListener("click", (e) => { const b = e.target.closest(".lb-ii"); if (b) { const t = document.getElementById(b.dataset.info); if (t) t.hidden = !t.hidden; } });
  $("#labMixBtn").addEventListener("click", () => { st.mix = mixable() ? myBot() : null; update(); });
  $("#labWatch").addEventListener("click", (e) => {
    if (e.target.closest("[data-full]")) { openFull(); return; }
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
  $("#labCalcBtn").addEventListener("click", () => { const el = $("#labCalc"); el.hidden = !el.hidden; if (!el.hidden) renderCalc(); renderCalcHead(); });
  document.querySelectorAll("#labPanes button").forEach((b) => b.addEventListener("click", () => setPane(b.dataset.pane)));
  $("#labPanes").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const p = st.pane === "analysis" ? "tournament" : "analysis";
    setPane(p); $(`#labPanes [data-pane="${p}"]`).focus();
  });
  setPane(st.pane === "tournament" ? "tournament" : "analysis");
  renderCB();
  $("#labCBCard").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "cbName") e.preventDefault(); });
  await newBoard();
  renderHist();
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
      renderSummary(); renderGames();
    }
  } catch (e) { console.warn("lab last run", e); }
  // load the tournament engine while idle, so pressing Start never waits for it (it froze the page ~1 s)
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(preloadSim, { timeout: 4000 });
  window.__lab = { ready: true, CB: () => CB, cb, ui, cbStartEdit, renderCB, renderRunCard, headline, stratOf, labelOf, full, openFull, closeFull, labStore, rev, steps, st, reach, selectSpot, findContested, ms, W: () => W, runTournament, runGames: (n, o = {}) => runTournament({ n, ...o }), newBoard, update, view: () => view, sim, runs: () => runs, tree, setPane, myBot, aggRows };
})();
