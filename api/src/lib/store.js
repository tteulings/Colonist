// Azure Table Storage behind the small store interface of core.js. The connection string comes from the app setting TABLES_CONNECTION (never in the repo).
"use strict";
const { TableClient, odata } = require("@azure/data-tables");

function azureStore(conn) {
  const clients = new Map();
  const client = async (name) => {
    if (!clients.has(name)) {
      const c = TableClient.fromConnectionString(conn, name);
      clients.set(name, c.createTable().catch((e) => { if (e.statusCode !== 409) { clients.delete(name); throw e; } }).then(() => c));
    }
    return clients.get(name);
  };
  const clean = (e) => { if (!e) return e; const o = {}; for (const k of Object.keys(e)) if (k !== "etag" && k !== "odata.metadata" && k !== "timestamp") o[k] = e[k]; return o; };
  return {
    async get(t, pk, rk) { const c = await client(t); try { return clean(await c.getEntity(pk, rk)); } catch (e) { if (e.statusCode === 404) return null; throw e; } },
    async create(t, ent) { const c = await client(t); try { await c.createEntity(ent); } catch (e) { if (e.statusCode === 409) { const x = new Error("exists"); x.code = "exists"; throw x; } throw e; } },
    async upsert(t, ent) { const c = await client(t); await c.upsertEntity(ent, "Replace"); },
    async del(t, pk, rk) { const c = await client(t); try { await c.deleteEntity(pk, rk); } catch (e) { if (e.statusCode !== 404) throw e; } },
    /** q: { pk } | { pkFrom, pkTo } | { rk }, each optionally with where: { prop: string value } (w48, equality, e.g. the device links of one identity) */
    async list(t, q) {
      const c = await client(t);
      let filter = q.pk != null ? odata`PartitionKey eq ${q.pk}` : q.rk != null ? odata`RowKey eq ${q.rk}` : odata`PartitionKey ge ${q.pkFrom} and PartitionKey le ${q.pkTo}`;
      for (const [k, v] of Object.entries(q.where || {})) { if (!/^[a-z]{1,16}$/i.test(k) || typeof v !== "string") throw new Error("bad where"); filter += " and " + k + odata` eq ${v}`; }
      const out = []; for await (const e of c.listEntities({ queryOptions: { filter } })) out.push(clean(e));
      return out;
    },
  };
}
module.exports = { azureStore };
