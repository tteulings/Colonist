// Azure Functions (Node 20, programming model v4): /api/answer, /api/board, /api/nick, /api/me. The logic is in src/lib/core.js.
// App settings: TABLES_CONNECTION (storage connection string), PEPPER (a long random string), ALLOWED_ORIGIN (comma list of origins).
"use strict";
const { app } = require("@azure/functions");
const { handle, ROUTES } = require("../lib/http.js");
const { azureStore } = require("../lib/store.js");

let store = null;
const getStore = () => store || (store = azureStore(process.env.TABLES_CONNECTION));

for (const [method, route] of ROUTES) {
  app.http("lb-" + route, {
    route, methods: [method, "OPTIONS"], authLevel: "anonymous",
    handler: async (req) => {
      let body = null;
      if (method !== "GET" && req.method !== "OPTIONS") { const t = await req.text(); if (t.length > 4000) return { status: 413 }; try { body = t ? JSON.parse(t) : null; } catch (_) { body = undefined; } }
      if (!process.env.TABLES_CONNECTION || !process.env.PEPPER) return { status: 503, jsonBody: { error: "not_configured" } };
      const res = await handle(getStore(), { PEPPER: process.env.PEPPER, ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN }, {
        method: req.method, route, origin: req.headers.get("origin"), query: Object.fromEntries(req.query.entries()), body,
        deviceId: req.headers.get("x-device-id"), ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim(),
      });
      return { status: res.status, headers: res.headers, ...(res.body == null ? {} : { body: JSON.stringify(res.body) }) };
    },
  });
}
