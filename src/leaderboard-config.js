// v2.0.17 Daily puzzle leaderboard: the address of the leaderboard API (the Azure Function App, docs/leaderboard-azure.md), e.g.
// "https://katan-lb.azurewebsites.net". Empty = the leaderboard is switched off and nothing of it shows in the app.
export const LB_API = "";

/** The API base in use. Tests on localhost may point it elsewhere with ?lbapi=http://localhost:PORT (kept for the tab in sessionStorage);
 *  on any other host only LB_API counts. */
export function lbApi() {
  try {
    const h = location.hostname;
    if (h === "localhost" || h === "127.0.0.1") {
      const q = new URLSearchParams(location.search).get("lbapi");
      if (q != null) sessionStorage.setItem("colonist.lbapi", q);
      const s = sessionStorage.getItem("colonist.lbapi");
      if (s != null) return s.replace(/\/+$/, "");
    }
  } catch (_) { /* no storage */ }
  return LB_API.replace(/\/+$/, "");
}
