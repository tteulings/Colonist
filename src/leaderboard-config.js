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
