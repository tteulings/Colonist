// w71 Vibration (Settings > Vibration, on by default where the phone can vibrate). navigator.vibrate is guarded: iPhones (Safari, every
// iOS browser) have no Vibration API, so there the setting is not shown and every buzz is a no-op; so is a page in the background.
// colonist_haptics "off" turns every buzz of the app off (also the hex long-press tick and the Option link's cell tick).
// What buzzes (installHaptics, from the game's events and a light 250 ms watch of two fields, no change to the rules):
//   your turn starts (Classic) · cards for you from a roll · the robber on your tile / a card stolen from you · a trade offer to you ·
//   you win / someone else wins · the end-turn gesture (src/shake-roll.js) and its Cancel · a shake that rolls.
export const PATTERNS = {
  turn: [40],
  roll: [30],
  dice: [18],
  robbed: [70, 80, 70],
  offer: [25, 60, 25, 60, 25],
  win: [60, 50, 60, 50, 220],
  lose: [250],
  gesture: [30, 60, 30],
  cancel: [12],
  tick: [12],
  test: [25],
};
const KEY = "colonist_haptics";
const read = () => { try { return localStorage.getItem(KEY); } catch (_) { return null; } };

/** The phone can vibrate (the Vibration API exists: Android browsers; not iOS). */
export function hapticsSupported() { try { return typeof navigator !== "undefined" && typeof navigator.vibrate === "function"; } catch (_) { return false; } }
export function hapticsOn() { return hapticsSupported() && read() !== "off"; }
export function setHapticsOn(v) { try { localStorage.setItem(KEY, v ? "on" : "off"); } catch (_) { /* storage blocked */ } if (v) buzz("test"); }

let last = { kind: "", t: 0 };
/** Vibrate a named pattern (or a number / array). No-op when off, unsupported or the page is not in front. Returns whether it buzzed. */
export function buzz(kind) {
  if (!hapticsOn()) return false;
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return false;
  const p = typeof kind === "string" ? PATTERNS[kind] : kind;
  if (!p) return false;
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (kind === last.kind && now - last.t < 400) return false; // one moment, one buzz (the robber move and its steal come together)
  last = { kind, t: now };
  try { return navigator.vibrate(p) !== false; } catch (_) { return false; }
}

/** Hooked in once from game.js: the game's events (a named subscriber of the event bus) and a 250 ms watch for a new turn / offer. */
export function installHaptics(g) {
  if (!g || typeof window === "undefined" || !g.events?.on) return;
  const d = document.documentElement.dataset;
  if (d.lab || d.labwatch) return;
  const me = () => g._me?.() || g.players?.find((p) => p.isHuman);
  const live = () => !g._replay && !g.autoplayInterval && hapticsOn();
  let robbedAt = 0;
  g.events.on("haptics", (ev) => {
    if (!live()) return;
    const m = me();
    if (!m) return;
    switch (ev.type) {
      case "produced": if (ev.seat === m.id && Object.values(ev.gain || {}).some((n) => n > 0)) buzz("dice"); break;
      case "robberMoved": {
        if (ev.seat === m.id) break;
        const hex = g.geometry?.hexes?.[ev.hex];
        if (hex?.nodes?.some((nid) => g.geometry.nodes[nid]?.owner === m.id)) { robbedAt = performance.now(); buzz("robbed"); }
        break;
      }
      case "stole": if (ev.victim === m.id && performance.now() - robbedAt > 1500) buzz("robbed"); break;
      case "won": buzz(ev.seat === m.id ? "win" : "lose"); break;
      default: break;
    }
  });
  let turnKey = "", offerKey = "";
  setInterval(() => {
    if (!live() || g.winner) return;
    const cp = g.currentPlayer;
    // a new turn of yours (Classic): once per turn, when it reaches the roll
    const tk = cp?.isHuman && !g.setupPhase && !g.isRush?.() && g.phase === "pre_roll" ? `${g.gameGen}:${g.turnSerial}` : "";
    if (tk && tk !== turnKey) { turnKey = tk; buzz("turn"); }
    // a bot's offer to you: Classic (one at a time) or Rush (the newest card)
    const pit = g.pendingIncomingTrade, ro = g.rush?.offers;
    const ok = pit ? `c:${pit.id}` : ro?.length ? `r:${ro[ro.length - 1].id ?? ro.length}` : "";
    if (ok && ok !== offerKey) buzz("offer");
    offerKey = ok;
  }, 250);
}
