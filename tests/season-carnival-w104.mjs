// w104 Carnival, beside tests/season-w92.js: its dates (Friday to Tuesday before Ash Wednesday) in 2027 and 2028 and on no other day,
// the same in the three places that decide it (src/themes/season.js, the first paint in index.html, the app icon in sw.js), and off with
// the setting.   node tests/season-carnival-w104.mjs
import { readFileSync } from "node:fs";
let fails = 0, n = 0; const ok = (c, m, x = "") => { n += 1; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); if (!c) fails += 1; };
const store = {}; Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } });
const S = await import("../src/themes/season.js");
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const days = (y) => { const l = []; for (let d = new Date(y, 0, 1); d.getFullYear() === y; d = new Date(y, d.getMonth(), d.getDate() + 1)) l.push(d); return l; };

// 1. season.js: exactly these days
const want = { 2027: ["2027-02-05", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09"], 2028: ["2028-02-25", "2028-02-26", "2028-02-27", "2028-02-28", "2028-02-29"] };
for (const y of [2027, 2028]) { const got = days(y).filter((d) => S.seasonFor(d)?.id === "carnival").map(key); ok(got.join() === want[y].join(), `season.js: Carnival in ${y} on ${want[y][0]} to ${want[y][4]} and on no other day`, got); }
ok(S.seasonFor(new Date(2027, 1, 7, 23, 59))?.id === "carnival" && S.seasonFor(new Date(2027, 1, 10, 0, 1)) === null, "season.js: late on a carnival day still Carnival, Ash Wednesday not");
ok(days(2027).every((d) => { const id = S.seasonFor(d)?.id; return id !== "carnival" || !["xmas", "newyear"].includes(id); }) && S.seasonFor(new Date(2027, 0, 6))?.id === "xmas", "Christmas keeps its own days");

// 2. the first paint (index.html) and the app icon (sw.js) decide the same days
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8"), line = html.split("\n").find((l) => l.includes("var cv = false;"));
const paint = new Function("ls", "f", "d", "m", "navigator", `${line.trim()}; return cv;`);
const ls = { getItem: () => null }, sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8"), fn = sw.split("\n").find((l) => l.startsWith("function carnivalDay(")), carnivalDay = new Function(`${fn}; return carnivalDay;`)();
for (const y of [2026, 2027, 2028, 2029, 2030]) {
  const bad = days(y).filter((d) => { const a = S.seasonFor(d)?.id === "carnival"; return paint(ls, null, d, d.getMonth() + 1, { webdriver: false }) !== a || carnivalDay(d) !== a; }).map(key);
  ok(!bad.length, `${y}: index.html (first paint) and sw.js (app icon) give Carnival on the same days as season.js`, bad.slice(0, 4));
}
ok(paint(ls, null, new Date(2027, 1, 6), 2, { webdriver: true }) === false, "first paint: a test-driven browser shows no Carnival unless forced");
ok(paint({ getItem: (k) => (k === "colonist.season" ? "off" : null) }, "carnival", new Date(2027, 1, 6), 2, { webdriver: false }) === false && paint(ls, "none", new Date(2027, 1, 6), 2, { webdriver: false }) === false, "first paint: off with the setting, and with the test switch none");
ok(paint(ls, "carnival", new Date(2027, 6, 1), 7, { webdriver: true }) === true, "first paint: the test switch shows Carnival on any day");

// 3. look(): the setting switches it off (node has no page: only the test switch reaches it)
store["colonist.seasonForce"] = "carnival"; const on = S.look()?.id; store["colonist.season"] = "off"; const off = S.look();
ok(on === "carnival" && off === null, "look(): Carnival with the setting on, nothing with it off", { on, off });
const L = S.seasonFor(new Date(2027, 1, 6)); ok(!L.snow && !L.lights && !L.tree && !L.fireworks && !L.flakes, "Carnival adds nothing to the board (no snow, lights, tree, fireworks or flakes)", L);

console.log(fails ? `${fails} of ${n} FAILED` : `season-carnival-w104 ok (${n} checks)`); process.exit(fails ? 1 : 0);
