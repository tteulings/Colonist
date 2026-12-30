// The bot registry lives in the sim package (src/sim/bots/registry.js). This page-side shim keeps the old export list and the Grandmaster kill
// switch (it reads location / localStorage, which the package may not): importing it installs gmFlag as the registry's visibility hook.
import { setBotVisibility, registerBot } from "../sim/index.js";
export { registerBot, setBotFactory, getBot, listBots, botIds, presetStrategies, presetInfo, REFERENCE_BOT, referenceStrategy, isSearchBot, byLevel, attachProfiles, profileFor, createBot } from "../sim/index.js";
/** v1.39 Grandmaster is released; the kill switch for support: ?gm=0 or localStorage colonist.gm = "0" hides it again. */
export function gmFlag() {
  try { return !((typeof location !== "undefined" && /[?&]gm=0\b/.test(location.search || "")) || (typeof localStorage !== "undefined" && localStorage.getItem("colonist.gm") === "0")); } catch (_) { return true; }
}
setBotVisibility(gmFlag);
/** The new engine as an extra bot (a test, never a default). In the list on the game's own page only: not in the AI Lab, a worker or Node. The kill switch
 *  for support, as for the Grandmaster: ?engine=0 (remembered on this device; ?engine=1 brings it back) or localStorage colonist.engine = "0". */
export function engineFlag() {
  try {
    if (typeof document === "undefined" || typeof localStorage === "undefined" || /\/lab(\.html)?$/.test(location.pathname)) return false;
    const m = /[?&]engine=([01])\b/.exec(location.search || "");
    if (m) { if (m[1] === "0") localStorage.setItem("colonist.engine", "0"); else localStorage.removeItem("colonist.engine"); }
    return localStorage.getItem("colonist.engine") !== "0";
  } catch (_) { return false; }
}
// (its dials are Hard's: that is what plays when the engine cannot. No `page`: it is not on the Bots page, which shows measured strength)
if (engineFlag()) registerBot({ id: "engine", name: "New engine (test)", tagline: "Still being tested, can think for some seconds", level: 5, beyond: true, glyph: "◆", isNew: true, family: "search", needs: { sim: true, worker: true }, strategy: { placement: "complex", expansion: "complex", trading: "balanced", devCards: "strategic", awareness: "advanced", policy: "engine" } });
