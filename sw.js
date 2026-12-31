// Network-first service worker: always try fresh files (the app updates often),
// fall back to the cache so the game still starts offline.
const CACHE = "colonist-v2240";
const SHELL = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest", "./assets/favicon.svg",
  "./themes/base.css", "./themes/theme-sunny.css", "./themes/theme-wood.css", "./themes/theme-silhouette.css", "./themes/theme-classic.css", "./themes/six.css", "./themes/seafarers.css", "./themes/hotseat.css", "./themes/stats.css", "./themes/avatar.css", "./themes/avatar-detail.css", "./src/avatar-anim.js", "./themes/review.css", "./themes/review-ai.css", "./themes/sunny-night.css", "./themes/sunny-dusk.css", "./themes/profiles.css", "./themes/history.css", "./src/history.js", "./themes/lessons.css", "./src/lessons.js", "./src/lessons-data.js", "./src/lessons-row.js", "./src/lessons-eval.js", "./src/lessons-view.js", "./src/lessons-geo.js", "./src/lessons-worker.js", "./themes/bots.css", "./themes/coherence.css", "./themes/i18n.css", "./themes/post.css", "./src/post-model.js", "./src/post-facts.js", "./src/review/verdict.js", "./src/review/verdict-data.js", "./src/post-text.js", "./src/post-ui.js", "./src/post-snippet.js", "./src/post-map.js", "./src/post-board.js", "./src/post-tabs.js", "./src/post-hist.js", "./src/bots-mountain.js", "./src/post-install.js", "./src/post-home.js", "./src/post-game.js", "./src/review-engine.js", "./src/review/home-items.js", "./src/i18n-nl-199p.js", "./src/i18n-nl-199r.js", "./src/i18n-nl-199l.js", "./src/i18n-nl-201.js", "./src/i18n-nl-w51.js", "./src/i18n-nl-w81.js", "./src/i18n-nl-w67.js", "./src/i18n-nl-w43s.js", "./src/i18n-nl-w49.js", "./src/review/coach-rules.js", "./src/review/analysis-facts.js", "./src/review/analysis-text.js", "./src/ui-icons.js", "./src/resources.js", "./src/core/constants.js", "./src/sim/core/constants.js", "./src/sim/index.js", "./src/core/events.js", "./src/sim/core/events.js", "./src/api/engine.js", "./src/sim/core/engine.js", "./src/api/actions.js", "./src/sim/core/actions.js", "./src/ui/intent.js", "./src/bots/registry.js", "./src/sim/bots/registry.js", "./src/bots/index.js", "./src/sim/bots/play.js", "./src/bots/host.js", "./src/sim/bots/host.js", "./src/bots/legacy.js", "./src/sim/bots/legacy.js", "./src/bots/search.js", "./src/sim/bots/search-bot.js", "./src/bots/probe.js", "./src/sim/bots/probe.js", "./src/bots/inapp.js", "./src/bots-page.js", "./src/nav.js", "./src/bot-stats.js",
  "./lab.html", "./themes/lab.css", "./src/lab.js", "./src/lab-stats.js", "./src/lab-custom.js", "./src/lab-runs.js", "./src/lab-pos.js", "./src/i18n-nl-lab.js", "./src/lab-games.js", "./src/lab-watch.js", "./src/ai-analysis.js", "./src/sim/bots/analysis.js", "./src/ai-tree.js", "./src/sim/bots/ai-tree.js", "./src/ai-rules.js", "./src/sim/bots/ai-rules.js", "./src/bot-profiles.js", "./src/bot-profile-ui.js", "./src/master.js", "./src/master/sim.js", "./src/sim/core/state.js", "./src/sim/core/player-view.js", "./src/mc/futures.js", "./src/sim/mc/futures.js", "./src/mc/determinize.js", "./src/sim/mc/determinize.js", "./src/mc/simulate.js", "./src/sim/mc/simulate.js", "./src/sim/mc/w.js", "./src/sim/mc/cv.js", "./src/mc/collectors.js", "./src/sim/mc/collectors.js", "./src/sim/bots/trace.js", "./src/mc/index.js", "./src/mc/node-worker.mjs", "./src/mc/runners.js", "./src/sim/mc/runners.js", "./src/mc/tasks.js", "./src/sim/mc/tasks.js", "./src/master/leaf-fit.js", "./src/sim/odds/leaf-fit.js", "./src/master/leaf-gbm.js", "./src/sim/odds/leaf-gbm.js", "./src/master/leaf-gbm-model.js", "./src/sim/odds/leaf-gbm-model.js", "./src/master/leaf-gbm-sea-model.js", "./src/sim/odds/leaf-gbm-sea-model.js", "./src/sim/odds/cv-luck-model.js", "./src/master/parallel.js", "./src/master/search.js", "./src/master/worker.js",
  "./src/game.js", "./src/engine-seat.js", "./src/substitute.js", "./src/engine/versions.js", "./src/sim/rules/game-core.js", "./src/sim/rules/variants.js", "./src/sim/rules/modules.js", "./src/sim/node.js", "./src/sim/bots/budgets.js", "./src/sound.js", "./src/six.js", "./src/sim/rules/six-board.js", "./src/sim/rules/double-board.js", "./src/sim/rules/fog-board.js", "./src/sim/rules/fog.js", "./src/sim/rules/six-sbp.js", "./src/six-ui.js", "./src/hotseat.js", "./src/sim/rules/hotseat.js", "./src/hotseat-ui.js", "./src/names.js", "./src/stats.js", "./src/sim/review/stats.js", "./src/stats-ui.js", "./src/live-stats.js", "./src/live-bar.js", "./src/review.js", "./src/review-ui.js", "./src/review/detect.js", "./src/review/engine.js", "./src/sim/core/load.js", "./src/review/evaluate.js", "./src/review/eta.js", "./src/sim/review/evaluate.js", "./src/review/aims.js", "./src/review/score.js", "./src/sim/review/score.js", "./src/review/bands.js", "./src/sim/review/bands.js", "./src/review/luck.js", "./src/sim/review/luck.js", "./src/review/luck-mc.js", "./src/sim/mc/luck-mc.js", "./src/review-luck.js", "./src/review-turn.js", "./src/review-again.js", "./src/review-refine.js", "./src/review-depth.js", "./src/review/depth.js", "./src/review-reasons.js", "./src/review/why-mc.js", "./src/sim/review/why-mc.js", "./src/review/pack.js", "./src/review-recap.js", "./src/review-vd-ai.js", "./src/review/verdict-ai.js", "./src/review/setup-line.js", "./src/review-ai.js", "./src/review/ai-facts.js", "./src/review/ai-tools.js", "./src/review/ai-blocks.js", "./src/review/ai-spots.js", "./src/review/ai-cause.js", "./src/review/ai-strat.js", "./src/review/ai-lang.js", "./src/review/ai-surprise.js", "./src/review/ai-shape.js", "./src/review/ai-mech.js", "./src/review/ledger.js", "./src/review/line-smooth.js", "./src/review/step-mc.js", "./src/review/ai-ledger.js", "./src/review/spot-names.js", "./src/review-ledger.js", "./src/review/ai-index.js", "./src/review/ai-page.js", "./src/review/ai-compose.js", "./src/review/ai-limits.js", "./src/review/ai-board.js", "./src/review-ai-page.js", "./src/review/recap-facts.js", "./src/review-explain.js", "./src/review/moment-facts.js", "./src/review/why.js", "./src/sim/review/why.js", "./src/review-game.js", "./src/replay-odds.js", "./src/replay-odds-worker.js", "./src/i18n.js", "./src/i18n-nl.js", "./src/i18n-nl-ui.js", "./src/i18n-nl-set.js", "./src/i18n-nl-game.js", "./src/i18n-nl-review.js", "./src/i18n-nl-misc.js", "./src/i18n-nl-botslong.js", "./src/i18n-nl-more.js", "./src/i18n-nl-reason.js", "./src/i18n-nl-modes.js", "./src/i18n-nl-fix.js", "./src/i18n-nl-html.js", "./src/i18n-nl-step.js", "./src/i18n-nl-198.js", "./src/i18n-nl-r2.js", "./src/themes/seats.js", "./src/themes/portraits.js",
  "./src/themes/manager.js", "./src/themes/art-util.js", "./src/themes/board-renderer.js",
  "./src/themes/fx.js", "./src/themes/season.js", "./src/themes/board-life.js", "./src/themes/board-life-sim.js", "./src/themes/train.js", "./src/themes/daylight.js", "./src/themes/settings-ui.js", "./src/shake-roll.js", "./src/motion-gestures.js", "./src/motion-settings.js", "./src/board3d-view.js", "./src/look3d.js", "./src/i18n-nl-w81b.js", "./src/haptics.js", "./src/i18n-nl-w71.js", "./src/i18n-nl-w72.js", "./src/i18n-nl-w74.js", "./src/themes/onboarding.js", "./src/shell.js", "./src/daily.js", "./src/sim/rules/daily.js", "./src/daily-game.js", "./src/sim/rules/daily-game.js", "./src/daily-ui.js", "./src/daily-bot.js", "./src/sim/bots/daily-bot.js", "./src/puzzle.js", "./src/puzzles/levels.js", "./src/rule-tiers.js", "./src/puzzle-ui.js", "./src/puzzle-board.js", "./src/option-link.js", "./src/quality-icons.js", "./src/leaderboard.js", "./src/leaderboard-text.js", "./src/leaderboard-config.js", "./src/games-board.js", "./src/feedback.js", "./src/feedback-shot.js", "./themes/feedback.css", "./src/i18n-nl-w70.js", "./src/past-stats.js", "./src/puzzles/bank.json", "./src/puzzles/setup-bank.json", "./themes/daily.css", "./src/map-thumbs.js", "./src/map-spots.js", "./src/map-pics.js", "./src/maps.js", "./src/sim/rules/maps.js", "./src/sim/rules/boards.js", "./src/maps-art.js", "./src/toast.js", "./src/i18n-nl-199.js", "./themes/shell.css",
  "./src/themes/sunny/art.js", "./src/themes/sunny/ui-icons.js", "./src/themes/classic/art.js", "./src/themes/paper/art.js", "./themes/theme-paper.css",
  "./src/themes/spec-util.js", "./src/themes/wood/art.js", "./src/themes/silhouette/art.js",
  "./src/seafarers/index.js", "./src/seafarers/rules.js", "./src/sim/rules/seafarers/rules.js", "./src/seafarers/ai.js", "./src/sim/bots/seafarers-ai.js", "./src/seafarers/ui.js", "./src/sim/rules/seafarers/game.js", "./src/seafarers/render.js", "./src/seafarers/art.js", "./src/seafarers/scenario.js", "./src/sim/rules/seafarers/scenario.js", "./src/seafarers/randsea.js", "./src/sim/rules/seafarers/randsea.js",
  "./assets/fonts/Outfit.woff2", "./assets/fonts/Figtree.woff2", "./assets/fonts/PlayfairDisplay.woff2", "./assets/fonts/SourceSans3.woff2", "./assets/fonts/WoodNumerals.woff2",
  "./assets/fonts/Kalam-700.woff2", "./assets/fonts/AlegreyaSans-500.woff2", "./assets/fonts/AlegreyaSans-700.woff2", "./assets/fonts/AlegreyaSans-800.woff2",
  "./assets/icons/resource-wood-v3.svg", "./assets/icons/resource-brick-v2.svg", "./assets/icons/resource-sheep-v2.svg",
  "./assets/icons/resource-wheat-v2.svg", "./assets/icons/resource-ore-v2.svg",
  "./assets/icons/dev-knight.svg", "./assets/icons/dev-monopoly.svg", "./assets/icons/dev-road-building.svg",
  "./assets/icons/dev-year-of-plenty.svg",
  "./assets/icons/ui-bot-turns.svg", "./assets/icons/ui-build.svg", "./assets/icons/ui-dice.svg",
  "./assets/icons/ui-end-turn.svg", "./assets/icons/ui-logo.svg", "./assets/icons/ui-trade.svg",
  "./assets/avatars/avatar-human.svg", "./assets/avatars/avatar-pioneer.svg", "./assets/avatars/avatar-sage.svg",
  "./assets/avatars/avatar-vector.svg", "./assets/pwa/apple-touch-icon.png", "./assets/pwa/icon-192.png",
  "./assets/favicon-xmas.svg", "./assets/pwa/apple-touch-icon-xmas.png", "./assets/pwa/icon-192-xmas.png", // w92 the seasonal look
  "./assets/favicon-carnival.svg", "./assets/pwa/apple-touch-icon-carnival.png", "./assets/pwa/icon-192-carnival.png", // w104 Carnival
  "./src/sim/review/grade.js",
  "./src/review/setup-spots.js", "./src/board-link.js", "./src/sim/bots/basis.js", "./src/sim/bots/search.js", "./src/sim/bots/parallel.js", "./src/sim/bots/aims.js",
];

// v1.34: the page asks a new worker which version it brings (index.html), so a cold launch that already runs
// the new files offers no update; colonist-v184 → "1.34" (CACHE is bumped with APP_VERSION every release)
// v2.0: from 2.0 on the version is written out (the old "colonist-vABBC" pattern cannot say 2.0 or 2.0.1); it must equal APP_VERSION
const VERSION = "2.2.40";
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "version" && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
});

// w92 the seasonal look, the installed app's icon: one manifest address. In the season (the same dates as hatFor() and SEASONS in
// src/themes/season.js; tests/season-w92.js checks every day of the year against it) and with the setting on, the worker answers
// manifest.webmanifest with the Christmas icons; only the icon paths differ. The page leaves the setting in SEASON_CACHE
// ({ on, force, wd }); with no entry, a broken one or any error: the normal manifest.
const SEASON_CACHE = "colonist-season", SEASON_ENTRY = "./__season.json";
const XMAS_ICONS = { "assets/pwa/icon-192.png": "assets/pwa/icon-192-xmas.png", "assets/pwa/icon-512.png": "assets/pwa/icon-512-xmas.png", "assets/pwa/icon-maskable-512.png": "assets/pwa/icon-maskable-512-xmas.png" };
function xmasDay(d) { return d.getMonth() === 11 && d.getDate() <= 26; } // the Christmas hat: 1 to 26 December (the snow and the lights stay to 6 January)
// w104 Carnival: Friday to Tuesday before Ash Wednesday (Easter - 51 .. - 47 days; the same rule as src/themes/season.js)
function carnivalDay(d) { const y = d.getFullYear(), a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), em = Math.floor((h + l - 7 * m + 114) / 31), ed = (h + l - 7 * m + 114) % 31 + 1, k = Math.round((new Date(y, d.getMonth(), d.getDate()) - new Date(y, em - 1, ed)) / 864e5); return k >= -51 && k <= -47; }
const CARNIVAL_ICONS = Object.fromEntries(Object.keys(XMAS_ICONS).map((k) => [k, k.replace(".png", "-carnival.png")]));
async function seasonManifest(response) {
  try {
    if (!response || response.status !== 200) return response;
    const hit = await (await caches.open(SEASON_CACHE)).match(SEASON_ENTRY); if (!hit) return response;
    const s = await hit.json(); if (!s || typeof s !== "object" || s.on !== true || s.force === "none") return response;
    const now = new Date(), xmas = s.force === "xmas" || (!s.force && !s.wd && xmasDay(now)), carnival = s.force === "carnival" || (!s.force && !s.wd && carnivalDay(now));
    const ICONS = xmas ? XMAS_ICONS : carnival ? CARNIVAL_ICONS : null; if (!ICONS) return response;
    const m = await response.clone().json(); if (!Array.isArray(m.icons) || !m.icons.every((i) => ICONS[i.src])) return response;
    m.icons = m.icons.map((i) => ({ ...i, src: ICONS[i.src] }));
    return new Response(JSON.stringify(m, null, 2), { status: 200, headers: { "content-type": "application/manifest+json" } });
  } catch (e) { return response; }
}

self.addEventListener("install", (event) => {
  // The shell is fetched past the HTTP cache too, or a fresh SW could precache stale files.
  // v1.91.1: cache.addAll() fails the whole install on one transient 5xx; fetch each file, retry the failures once
  // and only then give up (the old worker then stays and the next update check tries again). Only 200s are stored.
  const get = (cache, url) => fetch(new Request(url, { cache: "no-cache" })).then((r) => { if (!r.ok) throw new Error(r.status + " " + url); return cache.put(url, r); });
  event.waitUntil(caches.open(CACHE).then(async (cache) => {
    let bad = (await Promise.allSettled(SHELL.map((u) => get(cache, u)))).map((r, i) => (r.status === "rejected" ? SHELL[i] : null)).filter(Boolean);
    if (bad.length) bad = (await Promise.allSettled(bad.map((u) => get(cache, u)))).map((r, i) => (r.status === "rejected" ? bad[i] : null)).filter(Boolean);
    if (bad.length) throw new Error("shell incomplete: " + bad.join(" "));
  }).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== SEASON_CACHE /* w92: the season setting, not an old version */).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  // v2.0.17 never cache an API answer (the leaderboard API, /api/... next to the app; the app's own modules under src/api/ are cached as always)
  if (/^\/(?:[^/]+\/)?api\//.test(new URL(request.url).pathname) && !/\/src\/api\//.test(new URL(request.url).pathname)) return;
  // v1.91.1: only a 200 is answered from the network. A 5xx/404 (a transient GitHub Pages hiccup, a deploy that has not
  // reached every edge yet) or a network error falls back to the cached copy, so one failed module fetch no longer
  // stops the app from starting; nothing but 200s is ever stored (never a 503 under a good file's name).
  const cached = () => caches.match(request, { ignoreSearch: true })
    .then((hit) => hit || (request.mode === "navigate" ? caches.match("./index.html") : undefined));
  event.respondWith(
    // Always revalidate with the server, never answer from the HTTP cache: GitHub Pages serves
    // everything with max-age=600, so a plain fetch() hands out the old index.html (and old
    // unversioned modules such as src/themes/*.js) for up to 10 minutes after a deploy.
    // no-cache still lets the server answer 304, so an unchanged file costs almost nothing.
    fetch(request, { cache: "no-cache" })
      .then((response) => {
        if (response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        }
        if (response.ok || response.status === 304) return response;
        return cached().then((hit) => hit || response); // not OK: the cached copy if there is one, else the error as it is
      })
      .catch(() => cached())
      .then((r) => (/\/manifest\.webmanifest$/.test(new URL(request.url).pathname) ? seasonManifest(r) : r))
  );
});
