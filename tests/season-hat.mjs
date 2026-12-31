// The Christmas hat (logo, tab icon, app icon): 1 to 26 December, the same in season.js, the first paint (index.html) and sw.js. node tests/season-hat.mjs
import fs from "node:fs";
const S = await import("../src/themes/season.js"), html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8"), sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const body = html.match(/<script>\s*\/\/ w92 the seasonal look([\s\S]*?)<\/script>/)[1].replace(/^[^\n]*\n/, "\n"), worker = new Function(`${sw.match(/function xmasDay\(d\) \{[^\n]*\}/)[0]}; return xmasDay;`)();
const paint = (day, store = {}) => { const cls = new Set(), l = { href: "./assets/favicon.svg" }, at = { href: "" }; class D extends Date { constructor(...a) { if (a.length) super(...a); else super(day); } }
  new Function("localStorage", "window", "document", "navigator", "Date", body)({ getItem: (k) => store[k] ?? null }, {}, { documentElement: { classList: { add: (c) => cls.add(c) } }, querySelector: (q) => (/apple/.test(q) ? at : l) }, { webdriver: false }, D); return { hat: cls.has("kt-hat"), snow: cls.has("season-xmas"), icon: l.href }; };
const bad = []; let hats = 0;
for (let t = new Date(2026, 0, 1, 12); t < new Date(2028, 0, 1); t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 12)) {
  const want = t.getMonth() === 11 && t.getDate() <= 26, p = paint(t), snow = S.seasonBase(S.seasonFor(t)) === "xmas"; hats += want;
  if (S.hatFor(t) !== want || worker(t) !== want || p.hat !== want || p.snow !== snow || /-xmas/.test(p.icon) !== want) bad.push(t.toDateString());
}
const off = paint(new Date(2026, 11, 10), { "colonist.season": "off" }), eve = paint(new Date(2026, 5, 1), { "colonist.seasonForce": "newyear" });
const ok = !bad.length && hats === 52 && !off.hat && !eve.hat && eve.snow;
console.log(ok ? "season-hat ok (730 days, 52 with the hat)" : `FAIL ${JSON.stringify({ bad: bad.slice(0, 5), hats, off, eve })}`); process.exit(ok ? 0 : 1);
