// Request plumbing shared by the Azure functions and the local mock server: CORS, JSON in/out, the routes.
"use strict";
const core = require("./core.js");
const games = require("./games.js"); // w48 the games leaderboard
const feedback = require("./feedback.js"); // w70 reports from the app (docs/feedback.md)

const ROUTES = [
  ["POST", "answer", core.postAnswer],
  ["GET", "board", core.getBoard],
  ["POST", "nick", core.postNick],
  ["DELETE", "me", core.deleteMe],
  // w48 the games leaderboard (src/lib/games.js)
  ["GET", "games/me", games.getMe],
  ["POST", "games/join", games.postJoin],
  ["POST", "games/result", games.postResult],
  ["POST", "games/backfill", games.postBackfill],
  ["POST", "games/claim", games.postClaim],
  ["POST", "games/code", games.postCode],
  ["POST", "games/nick", games.postGamesNick],
  ["DELETE", "games/me", games.deleteGamesMe],
  ["GET", "games/board", games.getGamesBoard],
  // w70 feedback: a report (text, screenshot, game state) and this device's own list. No admin route: api/scripts/feedback-admin.mjs
  ["POST", "feedback", feedback.postFeedback],
  ["GET", "feedback/mine", feedback.getMine],
];
/** The largest request body a route takes (characters): the backfill sends up to 100 game summaries at once; w70 a report carries a picture and game states. */
const maxBody = (route) => (route === "feedback" ? feedback.BODY_MAX : route === "games/backfill" ? 40000 : 4000);
/** Handle one request. r: { method, route, origin, query, body (parsed or null), deviceId, ip }. Returns { status, headers, body }. */
async function handle(store, env, r) {
  const allow = core.corsOrigin(env.ALLOWED_ORIGIN, r.origin);
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin" };
  if (allow) Object.assign(headers, { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-Device-Id", "Access-Control-Max-Age": "86400" });
  if (r.origin && !allow) return { status: 403, headers, body: { error: "origin" } };
  if (r.method === "OPTIONS") return { status: 204, headers, body: null };
  const hit = ROUTES.find(([m, p]) => m === r.method && p === r.route);
  if (!hit) return { status: 404, headers, body: { error: "not_found" } };
  if (r.body === undefined) return { status: 400, headers, body: { error: "bad_json" } };
  try {
    const res = await hit[2](store, env, r);
    return { status: res.status, headers, body: res.body };
  } catch (e) {
    return { status: 500, headers, body: { error: "server" } };
  }
}
module.exports = { handle, ROUTES, maxBody };
