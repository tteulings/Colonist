// 5–6 players: moved into the package (single-version plan): the board half is src/sim/rules/six-board.js, the Special Building Phase
// src/sim/rules/six-sbp.js. This old path re-exports them from the package index; the window's ticker and Skip button are src/six-ui.js.
export { BIG_RUSH_INTERVAL, SBP_WINDOW_MS, SbpMixin, BIG_MIN_PLAYERS, BIG_HEX_COUNT, isBigTable, bigAxialHexes, BIG_CENTER_SHIFT, assignBigTiles, assignBigPorts, createBigDevDeck, BIG_BANK_SIZE } from "./sim/index.js";
