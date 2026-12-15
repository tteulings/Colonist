// Azure Functions (Node 20, programming model v4): /api/answer, /api/board, /api/nick, /api/me, and (w48) /api/games/*. The logic is in src/lib/core.js.
// App settings: TABLES_CONNECTION (storage connection string), PEPPER (a long random string), ALLOWED_ORIGIN (comma list of origins),
// CHAMP_FROM (optional, YYYY-MM-DD: the week of that date is the first with a weekly champion; default Monday 14 Dec 2026).
"use strict";
const { app } = require("@azure/functions");
const { handle, ROUTES, maxBody } = require("../lib/http.js");
const { azureStore } = require("../lib/store.js");

let store = null;
const getStore = () => store || (store = azureStore(process.env.TABLES_CONNECTION));

// w48 one function per route with all its methods (games/me has GET and DELETE); a function name may not hold "/".
const byRoute = new Map(); for (const [method, route] of ROUTES) byRoute.set(route, [...(byRoute.get(route) || []), method]);
for (const [route, methods] of byRoute) {
  app.http("lb-" + route.replace(/\//g, "-"), {
    route, methods: [...methods, "OPTIONS"], authLevel: "anonymous",
    handler: async (req) => {
      let body = null;
      if (req.method !== "GET" && req.method !== "OPTIONS") { const t = await req.text(); if (t.length > maxBody(route)) return { status: 413 }; try { body = t ? JSON.parse(t) : null; } catch (_) { body = undefined; } }
      if (!process.env.TABLES_CONNECTION || !process.env.PEPPER) return { status: 503, jsonBody: { error: "not_configured" } };
      const res = await handle(getStore(), { PEPPER: process.env.PEPPER, ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN, CHAMP_FROM: process.env.CHAMP_FROM }, {
        method: req.method, route, origin: req.headers.get("origin"), query: Object.fromEntries(req.query.entries()), body,
        deviceId: req.headers.get("x-device-id"), ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim(),
      });
      return { status: res.status, headers: res.headers, ...(res.body == null ? {} : { body: JSON.stringify(res.body) }) };
    },
  });
}
