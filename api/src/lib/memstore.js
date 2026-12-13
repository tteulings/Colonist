// The same store in memory: for the unit tests and the local mock API of the browser test.
"use strict";
function memStore() {
  const T = new Map(), tab = (t) => (T.has(t) || T.set(t, new Map()), T.get(t)), key = (pk, rk) => pk + "\u0000" + rk;
  const copy = (e) => (e ? JSON.parse(JSON.stringify(e)) : null);
  return {
    tables: T,
    async get(t, pk, rk) { return copy(tab(t).get(key(pk, rk))) || null; },
    async create(t, e) { const k = key(e.partitionKey, e.rowKey); if (tab(t).has(k)) { const x = new Error("exists"); x.code = "exists"; throw x; } tab(t).set(k, copy(e)); },
    async upsert(t, e) { tab(t).set(key(e.partitionKey, e.rowKey), copy(e)); },
    async del(t, pk, rk) { tab(t).delete(key(pk, rk)); },
    async list(t, q) {
      const w = Object.entries(q.where || {}); // w48 an optional property filter (equality), e.g. { pk: "d", where: { aid } }
      return [...tab(t).values()].filter((e) => (q.pk != null ? e.partitionKey === q.pk : q.rk != null ? e.rowKey === q.rk : e.partitionKey >= q.pkFrom && e.partitionKey <= q.pkTo) && w.every(([k, v]) => e[k] === v)).map(copy);
    },
  };
}
module.exports = { memStore };
