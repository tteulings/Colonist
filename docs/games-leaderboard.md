# W48 — Games leaderboard (design)

Branch `claude/wip-w48-lb` (worktree `scratchpad/wt-w48-lb`). Extends the Daily-puzzle leaderboard API (`api/`, Azure Functions v4 on
Azure Table Storage, same storage account, same `PEPPER`, same `hashOf`). Nothing is deployed by this work.

User decisions: per-game SUMMARY only (no move log); PUBLIC with nicknames; identity = RECOVERY CODE (no account, no email).

---------------------------------------------------------------------------------------------------------------------------------

## 0. Identity model in one paragraph

A *device* is what exists today: a random UUID in `localStorage["colonist.lb.v1"].dev`, sent as `X-Device-Id`, stored only as
`h = hashOf(PEPPER, uuid)` (40 hex). A *games identity* (`aid`, 40 hex) is new: it owns the game rows and a nickname, and one or more
devices are linked to it. `aid` is the device hash of the device that joined first (so the nickname row it already owns on the puzzle
board, `Players p/<h>`, *is* the identity's nickname: one name on both boards, no second nickname system, `claim()` reused unchanged).
Only if that value is already taken by an older identity (a device that was signed out and joins again) is `aid` a fresh random value.
A second phone joins the identity by entering the *recovery code*.

## 1. Storage schema (Azure Table Storage, same account as `Answers` / `Players`; tables are created on first use by `store.js`)

| table | PartitionKey | RowKey | properties | size |
|---|---|---|---|---|
| `GIds` (identity) | `a` | `aid` | `rc` (hash of the current recovery code), `ts` created, `rcTs` code issued, `bf` backfill done (0/1), `own` (1 = nickname is games-only, removed with the identity) | ~0.2 KB |
| `GIds` (device link) | `d` | device hash `h` | `aid`, `ts` | ~0.15 KB |
| `GIds` (recovery code) | `r` | `hashOf(PEPPER, "rc:" + CODE)` | `aid`, `ts` | ~0.15 KB |
| `Games` (one finished game) | `aid` | game id (the app's `stats.id`, `[0-9a-z]{6,24}`) | `day` (Amsterdam day id of the end), `end` (ms), `mode` (`classic`/`rush`/`seafarers`), `n` players, `bots` ("expert,master,…", the other seats' levels), `pts` target, `vp` your points, `won` (bool), `acc` (0-100, 1 decimal, or absent), `ms` play time, `turns`, `src` (`live`/`backfill`), `rep` (server receive ms), `rday` (receive day) | ~0.35 KB (≤ 1 KB worst case) |
| `GStats` (derived board rows) | `<period>|<mode>`; period = `D<day>` / `W<monday day>` / `M<yyyymm>` / `A`; mode = `classic`/`rush`/`seafarers`/`all` | `aid` | `g` games, `w` wins, `an` games with accuracy, `as` sum of accuracy, `t` time played (sum of `ms`, w53; absent on rows written before = unknown), `ts` | ~0.15 KB |

The nickname is the existing `Players p/<aid>` row (+ `Players n/<lower nick>` ownership row with `dev = aid`). The raw device id and the
plain recovery code are never stored. No IP, no email, no user agent is stored. `GStats` is a cache: it can always be rebuilt from `Games`.

Storage at scale: 1 000 players × 500 games = 500k rows × 0.35 KB ≈ 175 MB of `Games` (≈ € 0.01 / month on LRS); `GStats` ≤ 8 rows per
game-day per player.

## 2. Endpoints (all under `/api/games/…`; auth = the device hash from the `X-Device-Id` header, as `GET /api/board` does today)

Every write first resolves `h → aid` through `GIds d/<h>`. No link = `403 {error:"not_joined"}` (except `join` and `claim`).

| method + route | request body | response 200 |
|---|---|---|
| `GET games/me` | – | `{joined, nick, games, wins, codeTs, devices}`; not joined: `{joined:false, nick}` (nick = this device's puzzle nickname, offered for reuse) |
| `POST games/join` | `{nick?}` | `{nick, code}` — creates the identity, links this device, issues the first recovery code. 409 `taken` + `suggest` when a new nickname is taken; 400 `need_nick` when the device has none and none is given; 409 `joined` when already linked |
| `POST games/result` | `{game:{id,end,mode,n,bots[],pts,vp,won,acc?,ms,turns}}` | `{ok:true, dup, accSet}` — dedupe by (aid, id): the first report wins; a later report of the same id may only *add* the accuracy (within 3 days), nothing else |
| `POST games/backfill` | `{games:[… ≤ 100]}` | `{added, dup, rejected:[{id,why}]}` — once per identity (opt-in, with consent in the app) |
| `POST games/claim` | `{code, replace?}` | `{nick, games}` — links this device to the identity of the code. 409 `linked` + `{games}` when this device already belongs to another identity with games (the app asks, then sends `replace:true`); 404 `bad_code`; 429 after too many tries |
| `POST games/code` | `{signOut?}` | `{code}` — rotates: a new code, the old one stops working at once. `signOut:true` also unlinks every *other* device |
| `POST games/nick` | `{nick}` | `{nick}` / 409 `taken`+`suggest` / 400 `bad_nick` — the identity's nickname (= the puzzle nickname of the first device) |
| `DELETE games/me` | – | `{removed}` — all `Games` rows, all `GStats` rows, all device links, the recovery code row and the identity row (+ the nickname if it is games-only) |
| `GET games/board?scope=today|week|month|all&mode=all|classic|rush|seafarers&sort=games|time|win|acc` | – | `{scope, mode, sort, min, from, to, count, selfReported:true, top:[{rank,nick,games,wins,win,acc,accN,time}], me?}` (`time` ms, `null` = unknown) |

The function entry keeps its 4 000-byte body limit, except `games/backfill` (40 000 bytes).

## 3. Recovery code

- **Generation**: server side, `crypto.randomBytes(10)` = **80 bits**, written as 16 Crockford base-32 characters in 4 groups
  (`7KQ2-M9XD-4HRT-B0WN`). No I, L, O, U; on entry the server folds `O→0`, `I/L→1`, case and dashes/spaces away. The client never
  chooses the code, so it cannot be weak.
- **Storage**: only `hashOf(PEPPER, "rc:" + code)` (the existing peppered SHA-256; `hashOf` itself is unchanged) as the RowKey of
  `GIds r/…` → `aid`, and the same hash in `GIds a/<aid>.rc` so a rotation can delete the old row. A fast hash is enough here because the
  secret has 80 bits of entropy (unlike a password) and the pepper is not in the table: a leaked table alone cannot be brute-forced.
- **Shown** once by the server (join / rotate). The app keeps a copy in its own `localStorage` (the device already *is* the identity, so
  this adds no exposure) to "Show my code" again; "New code" rotates.
- **Linked to the device hash** via `GIds d/<h> → aid`; the code row points to the same `aid`.
- **Rotate**: `POST games/code` deletes `r/<old>` and writes `r/<new>`; the old code fails immediately.
  **Revoke**: rotation + `signOut:true` removes all other `d/*` links of the identity (a lost/stolen phone, or someone who saw the code).
  "Remove me" removes everything.
- **Claim on another device**: enter the code → server hashes it → `r/<hash>` → `aid` → writes `d/<h_new> → aid`. The phone now reports
  into and reads as that identity; its own puzzle-board rows are untouched.
- **Brute force**: 2^80 codes. Per-instance limits: 5 wrong codes per device hash per hour and 20 per client IP per hour (the IP is used
  in memory only, never stored); `429 slow_down` after that. Even at a sustained 1 000 guesses/s across many IPs for a year (≈ 2^35
  guesses) against 2^14 live codes the chance of any hit is ≈ 2^-31. Wrong and right codes take the same path (one table read).

## 4. Rate limits and plausibility checks (results are CLIENT-REPORTED; every board says so: "Self-reported results")

- **Limits** (per instance, like today): 60 game writes per identity per hour; 40 games per identity per Amsterdam day (counted from the
  `Games` partition by receive day, so this one holds across instances); board reads 240 per 10 min per device/IP; claims as above;
  backfill once per identity, ≤ 100 games, only games that ended before the identity was created.
- **Checks on a game** (400 with a reason; backfill lists the reasons per game):
  `id` `[0-9a-z]{6,24}` · `mode` ∈ classic/rush/seafarers · `n` 3-6 (2-4 at sea) · `bots` = n-1 known levels (or `custom`) ·
  `pts` 5-20 · `vp` 0…pts+3 · `won` ⇒ `vp ≥ pts`; lost ⇒ `vp ≤ pts+1` · `acc` absent or 0-100 · `ms` 2 min … 24 h · `turns` 4 … 1 000 and
  `ms/turns ≥ 1.5 s` · `end` not in the future (+5 min skew); live: `end` within the last 3 days; backfill: within 400 days ·
  dedupe by (identity, game id).
- Not checkable: whether the game was really played or won (see the threat model).

## 5. One-time backfill (opt-in, with consent)

When joining, the sheet shows "Also add my N finished games from this device" — a checkbox, **off by default**, with the exact list
of what is sent (date, mode, players, bot levels, points, won/lost, accuracy). If ticked, the app reads its Past games (IndexedDB
`colonist_history`, store `games`, entries with you at the table and a won/lost result, not pass & play) and sends them in one
`POST games/backfill`. The server takes it once per identity (`GIds a.bf`), tags the rows `src:"backfill"`, and counts them on the
boards of the days they were played. Nothing else from the history (no move log, no replay, no review) leaves the phone.

## 6. "Remove me"

`DELETE games/me`: list `Games` (PK = aid) → delete each row; delete the `GStats` rows of every period × mode those games touched;
delete every `GIds d/*` row pointing to aid (one query: `PartitionKey eq 'd' and aid eq '<aid>'`, the new optional `where` of `store.list`), `GIds r/<rc>`, `GIds a/<aid>`; and the nickname rows when the nickname
is games-only. The app forgets the code and the link. The Daily-puzzle entries and its nickname have their own "Remove me" (unchanged).

## 7. Boards and how they are computed

- Boards: **Most games**, **Win %**, **Avg accuracy**, each for **All modes / Classic / Rush / Seafarers**, and **Today / This week /
  This month / All time** (Amsterdam days, week = Monday-today, month = 1st-today: the puzzle board's periods). Win % and accuracy need a
  minimum number of games in that period (Win %: 3 today, 5 week, 10 month, 10 all time; accuracy: the same minimum of *reviewed*
  games). Ties share a rank; the next tie-break is more games, then the nickname.
- **Efficiently**: each accepted game updates the `GStats` rows of its 4 periods × 2 modes (its own + `all`) = 8 rows, by re-summing
  that identity's games for those periods from its own `Games` partition (one partition query, ≤ 40 games/day, so it is idempotent and
  a lost concurrent update heals on the next game). A board read is **one partition query** (`PK = "W20346|all"`): one row per
  player active in that period, sorted in memory, top 50 + your own row. No scan of `Games` on read. The all-time partition grows with
  the number of players (≈ 1 000 rows → one 1 000-entity page), which is fine at this scale; beyond ~20k players it would want a
  periodic pre-sorted top list.

## 8. Threat model (in short)

A cheater **can**: report games that never happened or results they did not get (wins, points, accuracy), within the plausibility
bounds and the daily cap — so they can reach the top of Most games (≤ 40/day) and Win % / Accuracy. This is why boards are labelled
"self-reported" and the caps exist. They can also create many identities (one per device id).
A cheater **cannot**: write into another identity (needs that identity's device id or recovery code: 122 / 80 bits); guess a recovery
code (80 bits + rate limit); read anyone's code or device id from the server (only peppered hashes are stored); exceed 40 games/day or
report a game twice; change a reported game afterwards (first report wins, only a missing accuracy can be added); inject markup (nicknames
are whitelisted characters, escaped in the app). Someone who *sees* your code can join your identity until you press "New code + sign out
other devices". Nobody learns anything about you but your nickname and your self-reported game summaries.

## 9. Client (as built)

- `src/games-board.js` (new): opt-in sheet on the Past-games frame (`.hs`), opened from a link card on the Play tab and from Settings;
  listens to `colonist:gameSaved` (fired by `src/history.js` after a game's entry is saved, at game over and when its review moves on).
  Summary mapping `summaryOf(meta)`; offline queue in `localStorage["colonist.glb.v1"]`; same device id as the puzzle board
  (`lbDevice()` / `lbReq()` now exported by `src/leaderboard.js`). Kill switch `GAMES_ON` in `src/leaderboard-config.js`.
- Texts `GLB_TX` (EN + NL) in `src/leaderboard-text.js`; styles `.glb-*` in `themes/daily.css`; `sw.js` precaches `src/games-board.js`.
- Screens: board (sort Games / Win % / Accuracy, mode chips All / Classic / Rush / Seafarers, period Today / Week / Month / All time, your row lit,
  minimum note, "self-reported" line); opt-in card; join (nickname prefilled from the puzzle board, backfill checkbox OFF); recovery code
  (copy / I saved it; again later + New code + New code and sign out other phones); enter code (wrong code, too many tries, "this phone already
  has N games" → Switch anyway); Settings group (status, Open, Remove me with a second tap).

---------------------------------------------------------------------------------------------------------------------------------

## 10. Deploy checklist and rollback

Nothing here has been run. No push, no deploy, no Azure CLI call was made. Names only, no values.

### What a deploy creates or changes

| # | resource | action | detail |
|---|---|---|---|
| 1 | Function App (the existing one behind `LB_API`, `katan-lb-…`) | **code update** | new HTTP functions: `lb-games-me` (GET + DELETE `/api/games/me`), `lb-games-join`, `lb-games-result`, `lb-games-backfill`, `lb-games-claim`, `lb-games-code`, `lb-games-nick`, `lb-games-board`. Existing `lb-answer`, `lb-board`, `lb-nick`, `lb-me` keep their names, routes and behaviour (registration now groups methods per route). |
| 2 | Storage account (the one in `TABLES_CONNECTION`) | **3 new tables, created by the code on first use** | `GIds`, `Games`, `GStats`. Existing `Answers`, `Players` unchanged in schema; `Players` gets rows for games-only nicknames (rare case). |
| 3 | App settings | **no change** | still `TABLES_CONNECTION`, `PEPPER`, `ALLOWED_ORIGIN` (names only). `PEPPER` must NOT change. No new setting. |
| 4 | Platform CORS on the Function App | **no change** | the allowed origin already covers every route; GET/POST/DELETE + `X-Device-Id` are already used by the puzzle board. |
| 5 | GitHub Actions secrets / variables | **no change** | `AZURE_FUNCTIONAPP_PUBLISH_PROFILE`, `AZURE_FUNCTIONAPP_NAME` (names only) as today. |
| 6 | GitHub Pages (the app) | **code update** | `src/games-board.js` (new), `src/history.js`, `src/shell.js`, `src/themes/settings-ui.js`, `src/leaderboard*.js`, `themes/daily.css`, `sw.js` precache list. At release: bump `CACHE`/`VERSION` in `sw.js` as usual. |

Note: `.github/workflows/deploy-api.yml` deploys automatically on a push to `main` that touches `api/**`. Merging this branch therefore
deploys items 1–2. If the API should go live later than the app (or the other way round), merge with `GAMES_ON = false` first.

### Order

1. Review + approve this branch (BESLUIT NODIG items in the report).
2. Local: `cd api && node --test test/*.test.js` (23 pass), `node tests/golden/run.mjs` (ALL 37 MATCH), `node api/scripts/build-grades.mjs --check`,
   `node scripts/sync-contract.mjs --check`, browser: `node tests/serve.mjs . 8941` + `node tests/games-board-w48.js 8941` and `node tests/leaderboard2017.js 8941`.
3. Merge to `main` with `GAMES_ON = false` in `src/leaderboard-config.js` (API deploys, app shows nothing new).
4. Smoke the live API without the app (read-only first): `GET /api/games/board?scope=all` → `{"selfReported":true,"top":[],...}`;
   `GET /api/board?scope=today` (puzzle board) still answers as before.
5. Flip `GAMES_ON = true`, bump the app version, push: Pages ships the client.
6. Watch for a day: Function errors (5xx) in the portal / App Insights if enabled; table sizes.

### Rollback

- **App only (fast, no data loss)**: set `GAMES_ON = false` (+ version bump) → link card, sheet and Settings group disappear, nothing is sent; queued
  games stay on the phones. The puzzle board is untouched.
- **API**: re-run "Deploy leaderboard API" (workflow_dispatch) on the previous `main` commit. The games routes return 404; the client keeps its
  queue on 404 (it does not drop games). The puzzle routes are the same code as before.
- **Data**: the three tables can stay (harmless, cost ≈ 0). Only on an explicit decision to purge: delete tables `GIds`, `Games`, `GStats` in the
  storage account (portal → Storage browser → Tables). This removes all games-board entries and recovery codes; it does not touch `Answers` /
  `Players`. Games-only nickname rows in `Players` (identities with `own = 1`) would then be orphaned but invisible (no answers).
- Never roll back by changing `PEPPER` (that would orphan every puzzle and games identity).

---------------------------------------------------------------------------------------------------------------------------------

## 11. W53: time played, the one-time name prompt, less text

- **Time played** (server, `api/src/lib/games.js`): `GStats` rows also hold `t` = the sum of the games' `ms`; boards return `time` per row and take
  `sort=time` (no minimum; ties by games, then name). Rows written before this change have no `t`: they read as `time: null` (unknown, shown "–",
  never 0, not ranked on the Time board). They heal without a migration: every accepted game (live, accuracy update, backfill) now rebuilds,
  besides its own rows, all rows a board can show today (the 4 current periods × 4 modes), and `GET games/me` of a joined phone whose `A|all` row
  lacks `t` does the same (the app calls it whenever the board or the name prompt opens). Older period rows (past days/weeks/months) are never
  read, so they need nothing. Cost: ≤ 16 GStats writes per game instead of 8. Display: "12 h 40 m" / "12 u 40 m", under an hour "35 m". Columns:
  Games · Time · Win % (Accuracy in place of Win % when sorting by it); the rest on the subline.
- **Name prompt** (client, `GamesBoard.maybePrompt`, called by `Home.show()`): once per phone — also once for everyone who had the app before —
  a bottom sheet "Choose a name for the leaderboard" with one line (public name · self-reported boards; details behind an (i)), the name
  (prefilled from the puzzle board), the backfill box (OFF), Skip and Join. Answer kept in `localStorage["colonist.lbname.v1"]` (`skip` /
  `joined`); Skip (or Back / Escape) also stops the Daily puzzle from asking by itself. Never asked when joined (here or known to the server via
  `games/me`), opted out of the puzzle board, offline, in a game, in the review/another tab, over a sheet, a toast or a waiting update: it waits on
  Home (up to a minute) and otherwise asks the next time Home opens. Joining shows the recovery code right away (Copy, Done).
- **Less text**: the board, opt-in, join, code, enter-code and Settings screens keep one short line each; what is sent, what "self-reported"
  means and what the code does sit behind (i) taps. "Self-reported" stays as a small tag in the bar.
- **Round 2** (client only): Mode and Period are two compact pickers in one row; the sorted column's header is underlined; a sticky chip
  "You: #59 · 6 games" at the top jumps to your row (not when your row is in the first five); not ranked yet says what it takes ("From 10 games
  (4 to go)", "From 10 reviewed (…)", on a line of its own under your row); a joined phone with no games on a board gets a one-line empty state;
  the open board reloads when the app comes back to the front and every minute while in view (≤ 10 board reads per 10 min; the limit is 240).
  Linking with a code shows a toast and then reads the server's count (`games/me`). The Play card shows your week once joined ("This week: #5 ·
  6 games", one read at most every 2 minutes) and sits above the stats card. Settings: the groups are "Daily puzzle leaderboard" and "Games
  leaderboard"; Remove arms for 4 s (filled red, then back by itself), says whether the shared name stays on the puzzle board, and ends with a
  toast. The Daily puzzle name sheet uses the games prompt's pattern (title, one line, the field prefilled with the games name, no keyboard by
  itself); its points line is "Points: ★ 3 · good 2 · weaker 1" with the rule behind an (i). Errors use the theme's `--danger` colour and mark
  the field. Kept on purpose (the user's spec): time as "12 h 40 m" (not "16:23") and "self-reported" visible (a plain small label under the
  title, the prompt's line).
- **Round 3** (client only): the column-header row is a sticky band that also holds "You: #59" (a tap jumps to your row; it hides while your
  row is in view); sort tabs 40 px; the pickers say what they filter ("All modes", "This week"); names take a second line instead of being
  cut; the footer drops the minimum when your not-ranked row already says it; hours keep two-digit minutes ("5 h 09 m") so the "h"/"u"
  lines up; Settings counts "{n} games on the leaderboard"; a successful send refreshes the Play card's week line.
- **Round 4** (client only): not ranked yet, the chip says how many to go ("You: 3 to go"); sorted by Time the time is coloured, not
  enlarged; the (i) circle ends on the 16 px gutter; right after joining the Play card reads "This week: no games yet" until the server answers.
- **Leaderboard tab** (client only): with the API set the tab bar has a 5th tab, "Leaderboard" / "Ranglijst" (outline trophy). It opens the
  games board as a tab root (`GamesBoard.open(game, { tab: true })`, class `glb-tab`): under the tab bar, gear shown, no back arrow, one nav
  layer like Review/Bots (Back returns to Play; a form in it goes back to the board first). At the top "Games | Daily puzzle" switches to the
  Daily puzzle board (the same `Leaderboard.cardHtml()` as on the Daily puzzle tab, which keeps it too). Not joined: the opt-in card comes first.
  The Play card stays (status once joined: "This week: #5 · 6 games"; otherwise the way in) and, like Settings "Open", opens the tab; from a
  running game (Settings over the game, no Home) the board still opens as a sheet. Without an API address: four tabs as before.
- **Tab, critic round 4**: "Games  Daily puzzle" is now the title row itself (header-style: the current one underlined, no pill or ring; the
  bar's "Leaderboard" title is visually hidden, the tab bar says it). The sort's first option is "Played" / "Aantal" (it was "Games" /
  "Spellen" twice on screen). Not joined: the opt-in is one row: Join, "I have a code" as a text link, and the (i), which now says "Your
  name is public." before what is sent. First player at 360: about 245 px joined (was about 290), about 333 px not joined (was about 470).
  The tapped tab no longer keeps the global `button:hover` lift (real hover styles only under `@media (hover: hover)`). The Daily puzzle
  board's "Choose a name" / "Join" is the standard bold centred button (`nm-done`), and its wording is "name", not "nickname". The time
  column is 72 px. An open (i) no longer gets a shaded disc (with its -12px margin the disc reached 4 px from the screen edge); the icon turns teal instead.

### w54 (client only)

- **Empty period, no false "not on it yet":** a period with no rows says which period ("Nobody played today yet."; with a mode filter, "… Mode: Rush."). When you are joined but have no games in that period, the board shows your all-time place instead ("Today: no games yet. All time: #1 · 4 games"), plus one tap, "Show all time". The all-time board is fetched once and cached (`probe()`). "You are not on it yet" now shows only when you have no games at all. The "0 players" foot is gone.
- **Filters:** the period is a segmented row, All time · Month · Week · Today. All time is first and is the default. Only a period you choose is remembered (`colonist.glb.view` with `v: 2`; the "week" saved before w54 was not a choice). The mode picker sits on the same row as a compact icon picker (sliders), teal when filtering; the foot names a chosen mode. Up to the first player at 360, joined: no taller than in w53.
- **Self-reported** is no longer a visible label; the bar's (i) starts with it.
- **Automatic backfill:**
  - There is no checkbox. Joining (board or name prompt) also sends Past games: the newest 100 of the last 400 days, games of 2 minutes or more.
  - An account that joined before w54 and never backfilled (`games/me` → `backfill: true`) is sent them once, on the next app start (Play card) or board open. The server marks it done (`a.bf`) whatever it took, even with no games. This phone also keeps `bf` in `colonist.glb.v1`, so it never runs twice.
  - Server rule `not_before_join` (`end > join + 5 min`): games before the join are accepted. Games after the join were sent live, so they come back as duplicates, or are rejected only if they never went live.
  - The backfill is per account: a second phone linked by code does not add its history.
  - Afterwards the board's cache is cleared and the board and the Play card refresh.
  - The (i) says "Your finished games from Past games are included".
  - No API change.
- **R6:**
  - The mode picker's face is a word ("Alle ⌄" / "All ⌄"). A chosen mode becomes a removable chip under the period row ("Rush ✕"); the face then turns into a teal sliders icon. Your chip names it: "Rush: #3" / "Rush: nog 2".
  - Empty period: the dashed line no longer repeats the period ("Jij, altijd: #37 · 4 spellen", with no-break spaces).
  - Period row: one text weight whether selected or not, 44 px taps, and its own teal selection (the sort row keeps the accent ring). The first player stays at 239 px.

## 12. W62: points, rolling 7 days, a podium, the weekly champion, swipe pages, the You page

### Points (server, `api/src/lib/games.js` `pointsOf`; the same words behind the board's (i))

Every accepted game earns points; the boards rank by their sum.

| | points |
|---|---|
| **win** | 10 + the strength of every bot at the table |
| **loss** | 2 + 2 for every player you finished ahead of (`place`, when known) |
| **accuracy** (final review only) | + 1 per full 20 % (0 to 5) |

Bot strength (`LV_W`, in steps of the measured ratings of `src/bot-stats.js` RATING): Easy (`beginner`) and Simple 2 · Medium (`intermediate`),
Trader, Builder, Shark and custom 4 · Hard (`expert`) 6 · Master 8 · Super Expert 10 · Super Expert+ 12 · Grandmaster 14.
Examples: a win against 3 Hard bots 28; against 3 Grandmasters 52; against 2 Hard bots (3 players) 22; 2nd of 4 = 6, 4th of 4 = 2; a
reviewed win at 85 % against 3 Hard bots 32. More opponents and stronger opponents give more; a loss still gives a little.

- `place` is a new optional field of a reported game (1 = the winner; a win must be 1, a loss 2…n; else `400 bad_place`). The app sends it
  from 2.0.69 on (`summaryOf`: 1 + the seats with more points than you, the winner always ahead). A server from before w62 ignores it; games
  reported without it get no place bonus.
- Points are never stored per game: `GStats` rows hold their sum `p`, recomputed from the `Games` rows by `refresh()`. Changing the formula
  later = a rebuild, no data loss.
- `POST games/result` now also answers `gp` (this game's points) and, when a later report adds the accuracy, `gpAdd`.

### Rebuild of old rows (no migration needed)

Rows written before w62 have no `p`. They heal by themselves: a board read rebuilds every identity whose rows on that board lack `p` (all its
`GStats` rows, every period it ever played in, `healPts`, at most 25 identities per read); `GET games/me` and every accepted game or backfill
of an identity from before do the same for their own identity; so does the champion pass for the weeks it reads. To make the first reads
cheap, the owner can run once (idempotent, touches only `GStats`): `cd api && TABLES_CONNECTION=… node scripts/rebuild-points.js`.

### Board API (backward compatible: every field and query of 2.0.68 stays)

`GET games/board?scope=…&mode=…&sort=…`
- new scopes `7d` and `30d`: rolling, today and the 6 (29) days before (Amsterdam days), the sum of the day rows `D<day>|<mode>`
  (7 or 30 partition reads, in parallel). Minimum for Win %/accuracy: 5 (7d), 10 (30d). `today`/`week`/`month`/`all` unchanged.
- new sort `points`; it is the default when `sort` is missing (2.0.68 always sends one). Ties: more wins, more games, the name.
- every row (and `me`) also carries `pts` (points in the period), `cups` (weekly championships, when > 0), and on points boards of `7d`,
  `30d`, `all`: `mv` (places gained since yesterday, + up, − down) or `nw: true` (not on yesterday's board). Yesterday's board is computed
  from the same rows: rolling = the window one day earlier (one extra day partition), all time = `A` minus today's `D` row. No snapshot table.
- `me.next = { nick, gap, rank }`: the player just above you (the "17 points to pass Rosa" hint).
- `me.lead = { nick, gap, of }` when you are #1 and someone is below you: the next one and your lead (the "12 points ahead of Bram" hint).
- Movement on a moving board: every ranked row has `mv` (0 = same place as yesterday; the client marks only a change) or `nw`.
- `champ = { nick, pts, week, fin, me? }`: last week's champion.

### Weekly champion

Table `GChamp`, PK `w`, RK the Monday's day id (5 digits): `{ aid, p, fin }`. The champion of a Mon–Sun week (Amsterdam) is #1 of that week's
`W<monday>|all` points board (ties: wins, games, name). It is worked out on board reads: weeks since the deploy week of the points, Monday 14 Dec 2026 (`FIRST_MON` = day 348; no
trophies for weeks before the points existed), at most 6
per read; a week is shown from its Monday and fixed (`fin: 1`, never recomputed) 3 days after its Sunday, when no live report can reach it any
more. The first week can be moved with the app setting `CHAMP_FROM` (a date, `YYYY-MM-DD`: the week of that date is the first; set it to
the deploy date when the deploy is not in the week of 14 Dec 2026). The first trophy therefore appears on Monday 21 Dec (for the week of 14
Dec) at the earliest. "Remove me" blanks the weeks the removed identity had won (no trace left; a fixed week then has no champion).

### Client (`src/games-board.js`, texts `GLB_TX` w62 block, styles `themes/daily.css` w62 block)

- **Pages** you swipe through, a chip each with a short name (7 days · All time · Accuracy · Played · You; the current one a pill with its
  icon), in a row that scrolls sideways when it does not fit (a soft fade before the ⋯, and at the start once scrolled), the ⋯ pinned at its end, and page dots under it: **7 days** (points, the
  default; every open starts here) · **All time** (points) · **Accuracy** (all time) · **Most played** (all time) · **You**. Each board card
  starts with what it ranks and over which period ("Points · last 7 days", "Most played · all time"). Swipe: the page follows the finger after a
  10 px axis lock (vertical stays the browser's scroll), goes on past 25 % of the width or a flick (> 0.4 px/ms), rubber band at the ends,
  the screen edges left to the system (the pattern of `bindTabSwipe` in `src/post-install.js`). The pages beside the current one are fetched
  quietly. The sort buttons, the period row and the mode picker are gone; the mode and your entry (name, recovery code) sit in the ⋯ menu,
  and a chosen mode shows as a removable chip.
- **Podium** for the top 3 (2 · 1 · 3): initial discs (a colour per name), a crown on #1, gold / silver / bronze steps of different height, a
  free step when fewer than 3. Then the list from #4: rank, disc, name (+ trophy ×n, "you"), games · win %, movement (▲2 / ▼1 / NEW), points.
  Your row lit; when you are below the top 50 your row follows the list. A progress line: "17 points to pass Rosa · 47 to #1" with a bar
  ("12 points ahead of Bram" at #1, the bar split into #2's part and your lead). The bar's fill follows from the numbers only (no grow
  animation). On the 7 days page only: "Champion last week: Rosa 🏆". #1's disc is the biggest, with a soft gold glow. A podium with a free
  step gets an invitation card under it ("Play a game to take spot 3", or "Spot 3 is still free" when you are on it) with a Play button (not
  on Accuracy). Accuracy without you on it shows no placeholder row but an invitation: "3 more reviewed games until you join", a 7/10 bar
  and Play. A shared place shows as "=7" on every row (and podium step) that has it. Most played shows its unit ("13 games"). Only a
  change of place is marked (no mark when it stayed the same). In dark palettes the podium steps are toned down below #1's glow.
- **The moment**: when a reported game earns points (`gp`), the phone keeps `moment = { gp, snap }` (`snap` = your place and who was above
  you on the last 7-day board seen). The next time the 7-day board shows, a gold card says "+24 points · you passed Rosa!" (or "and 2 more",
  or "you are #3 now"), counting up, with confetti in the card's edges only (never over the text); your own row or podium place pulses 3 times with a gold
  ring, and the one you passed gets a soft red "passed" tag; once. The Play card says "+24 points! See where you are" until then, and otherwise
  "7 days: #5 · 84 points". `prefers-reduced-motion`: no count-up, no confetti, no crown or bar animation.
- **You** (this phone only, nothing sent): from Past games (finished games against bots with you at the table): win streak (current, best;
  from 3 games), win rate (a ring), games in the last 7 days vs the 7 before, time played, toughest bot beaten, fastest win (from 2 wins),
  best accuracy (final reviews), your rival (the bot level that beat you most, from 2 losses), and wins by the strongest bot at the table (a
  row per level: name, bar, %, won/played; the names stay whole on one line; from 3 games). The 7-day tile counts this phone's games and
  says so, with the leaderboard's count beside it ("on this phone · 4 on the leaderboard": the board only has what reached the server:
  not games from before you joined, refused ones or games from another phone). Both count the same period as the 7 days board: today and
  the 6 days before, Amsterdam days. The tiles of a row are equal height with their content in the middle; only a tile that opens a game
  has a chevron. The (i) leads with "How you earn points" (a list), then the self-reported note. The ⋯ entry's subline is your games
  count; the recovery code is one tap further. A tile of a game (toughest, fastest, best accuracy) opens it in Review. Opening, resources and builds are
  not in the Past-games entries, so there are no tiles for them.
