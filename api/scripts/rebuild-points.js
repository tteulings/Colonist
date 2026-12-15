// w62 one-off (safe to repeat): rebuild every games identity's GStats rows from its Games rows, so rows from before the points get `p`.
// Not needed for correctness (board reads, games/me and every new game heal old rows by themselves), only to make the first board reads cheap.
//   cd api && TABLES_CONNECTION="<connection string>" node scripts/rebuild-points.js
// Touches only the GStats table (upserts / deletes of derived rows). Never reads or changes PEPPER, Answers, Players, GIds or Games.
"use strict";
const { azureStore } = require("../src/lib/store.js");
const { rebuildAll } = require("../src/lib/games.js");
if (!process.env.TABLES_CONNECTION) { console.error("TABLES_CONNECTION is not set"); process.exit(1); }
rebuildAll(azureStore(process.env.TABLES_CONNECTION)).then((r) => console.log(`rebuilt ${r.ids} identities, ${r.games} games`), (e) => { console.error(e.message); process.exit(1); });
