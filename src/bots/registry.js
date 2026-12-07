// The bot registry lives in the sim package (src/sim/bots/registry.js). This page-side shim keeps the old export list and the Grandmaster kill
// switch (it reads location / localStorage, which the package may not): importing it installs gmFlag as the registry's visibility hook.
import { setBotVisibility } from "../sim/index.js";
export { registerBot, setBotFactory, getBot, listBots, botIds, presetStrategies, presetInfo, REFERENCE_BOT, referenceStrategy, isSearchBot, byLevel, attachProfiles, profileFor, createBot } from "../sim/index.js";
/** v1.39 Grandmaster is released; the kill switch for support: ?gm=0 or localStorage colonist.gm = "0" hides it again. */
export function gmFlag() {
  try { return !((typeof location !== "undefined" && /[?&]gm=0\b/.test(location.search || "")) || (typeof localStorage !== "undefined" && localStorage.getItem("colonist.gm") === "0")); } catch (_) { return true; }
}
setBotVisibility(gmFlag);
