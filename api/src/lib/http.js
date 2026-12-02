// Request plumbing shared by the Azure functions and the local mock server: CORS, JSON in/out, the routes.
"use strict";
const core = require("./core.js");

const ROUTES = [
  ["POST", "answer", core.postAnswer],
  ["GET", "board", core.getBoard],
  ["POST", "nick", core.postNick],
  ["DELETE", "me", core.deleteMe],
];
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
module.exports = { handle, ROUTES };
