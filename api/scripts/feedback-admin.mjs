// w70 FEEDBACK ADMIN (local only: there is no admin HTTP route). Reads and answers the reports players send from the app (docs/feedback.md).
//   cd api && export TABLES_CONNECTION="<connection string>"     (never in the repo; az storage account show-connection-string ...)
//   node scripts/feedback-admin.mjs list [--all | --status new|seen|fixed|wont]   reports, newest first (default: the new ones)
//   node scripts/feedback-admin.mjs get <id> [--out DIR] [--keep]                 report.json + screenshot + state.json + history.json to DIR/<id>/
//                                                                                (default DIR ./feedback-out; a new report becomes "seen" unless --keep)
//   node scripts/feedback-admin.mjs answer <id> [--status fixed|wont|seen|new] [--text "how it was solved"] [--suggest "AI suggestion" | --suggest ""]
// The player sees the status, the answer and (labelled "Suggestion (AI)") the suggestion in "My reports"; a new answer or suggestion gets a badge.
// No AI is called here: --suggest only stores a text you give it (later a server-side AI may write the same field).
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const FB = require("../src/lib/feedback.js");

const EXT = { "image/jpeg": "jpg", "image/webp": "webp", "image/png": "png" };
const when = (ms) => (ms ? new Date(ms).toISOString().replace("T", " ").slice(0, 16) : "-");
function opts(args) {
  const o = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--all" || a === "--keep") o[a.slice(2)] = true;
    else if (a.startsWith("--")) { o[a.slice(2)] = args[i + 1] ?? ""; i++; }
    else o._.push(a);
  }
  return o;
}

/** Run one command against `store`; `log` prints a line. Returns an exit code. Exported for the unit tests (memstore). */
export async function main(argv, { store, log = console.log, now = Date.now() } = {}) {
  const [cmd, ...rest] = argv, o = opts(rest);
  if (cmd === "list") {
    const rows = await FB.adminList(store, { st: o.all ? null : o.status || "new" });
    for (const r of rows) {
      const c = r.ctx || {};
      log(`${r.id}  ${when(r.at)}  ${r.st.padEnd(5)} ${r.cat.padEnd(5)} v${c.v || "?"} ${c.route || ""}${c.board ? " " + c.board : ""}${r.shot ? " [shot]" : ""}${r.state ? " [state]" : ""}${r.hist ? " [history]" : ""}`);
      log(`    ${r.text.split("\n")[0].slice(0, 110)}`);
      if (r.ans) log(`    answer: ${r.ans.split("\n")[0].slice(0, 100)}`);
      if (r.aiSug) log(`    suggestion (AI): ${r.aiSug.split("\n")[0].slice(0, 90)}`);
    }
    log(`${rows.length} report(s)`);
    return 0;
  }
  if (cmd === "get") {
    const id = o._[0], r = await FB.adminGet(store, id);
    if (!r) { log(`not found: ${id}`); return 1; }
    const dir = path.resolve(o.out || "feedback-out", id); await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "report.json"), JSON.stringify(r.report, null, 2));
    const files = ["report.json"];
    if (r.shot) { const f = "screenshot." + (EXT[r.shot.t] || "jpg"); await writeFile(path.join(dir, f), r.shot.buf); files.push(f); }
    if (r.state) { await writeFile(path.join(dir, "state.json"), r.state); files.push("state.json"); }
    if (r.hist) { await writeFile(path.join(dir, "history.json"), r.hist); files.push("history.json"); }
    if (r.report.st === "new" && !o.keep) await FB.adminSet(store, id, { st: "seen" }, now);
    log(`${dir}: ${files.join(", ")}`);
    log(r.report.text);
    return 0;
  }
  if (cmd === "answer") {
    const id = o._[0], set = {};
    if (o.status != null) set.st = o.status;
    if (o.text != null) set.ans = o.text;
    if (o.suggest != null) set.sug = o.suggest;
    if (!Object.keys(set).length) { log("nothing to set: --status, --text and / or --suggest"); return 2; }
    const r = await FB.adminSet(store, id, set, now);
    if (r.why) { log(`refused: ${r.why}`); return 1; }
    log(`${id}: ${r.report.st}${r.report.ans ? " · answer set" : ""}${r.report.aiSug ? " · suggestion set" : ""}`);
    return 0;
  }
  log("usage: feedback-admin.mjs list [--all|--status S] | get <id> [--out DIR] [--keep] | answer <id> [--status S] [--text T] [--suggest T]");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.TABLES_CONNECTION) { console.error("TABLES_CONNECTION is not set (the storage connection string; never commit it)"); process.exit(1); }
  const { azureStore } = require("../src/lib/store.js");
  main(process.argv.slice(2), { store: azureStore(process.env.TABLES_CONNECTION) }).then((c) => process.exit(c), (e) => { console.error(e.message); process.exit(1); });
}
