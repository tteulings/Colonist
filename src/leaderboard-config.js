// v2.0.17 Daily puzzle leaderboard: the address of the leaderboard API (the Azure Function App, docs/leaderboard-azure.md), e.g.
// "https://katan-lb.azurewebsites.net". Empty = the leaderboard is switched off and nothing of it shows in the app.
export const LB_API = "https://katan-lb-5f0ddc0f.azurewebsites.net";

/** The API base in use. Tests on localhost may point it elsewhere with ?lbapi=http://localhost:PORT (kept for the tab in sessionStorage);
 *  without it a local run has no leaderboard; on any other host only LB_API counts. */
export function lbApi() {
  try {
    const h = location.hostname;
    if (h === "localhost" || h === "127.0.0.1") {
      const q = new URLSearchParams(location.search).get("lbapi");
      if (q != null) sessionStorage.setItem("colonist.lbapi", q);
      const s = sessionStorage.getItem("colonist.lbapi");
      if (s != null) return s.replace(/\/+$/, "");
      return ""; // v2.0.18 local runs and tests never reach the live leaderboard unless ?lbapi= points them somewhere
    }
  } catch (_) { /* no storage */ }
  return LB_API.replace(/\/+$/, "");
}

// w48 the games leaderboard (src/games-board.js) on the same API. false = hidden and nothing sent, while the Daily puzzle board stays on (a kill switch
// for the games board alone; the server routes may stay deployed).
export const GAMES_ON = true;

// w51 Roar Special games (board "double") (mode "big"). false until the API that knows the mode is deployed (api/src/lib/games.js MODES has "big" from w51):
// an older server answers "bad_mode", so until then Roar Special games are not sent and the board shows no "Roar Special" chip. Turn on after the deploy.
export const GAMES_BIG = true;

// w81 Fog games (board "fog") (mode "fog"). false: the server does not know the mode yet (it would answer "bad_mode"), so Fog games are not sent and the
// board shows no "Fog" chip. Turn on once api/src/lib/games.js MODES has "fog" and is deployed.
export const GAMES_FOG = false;
