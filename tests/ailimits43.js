// v2.0.43 AI_LIMITS (src/review/ai-limits.js): how much text the model may write on the AI tab, held by the client.  node tests/ailimits43.js
// The composed page of every eval fixture (its recipe page returned as a model answer, EN and NL) goes through limitPage: at most 4 cards; a longer title or lead is
// TRIMMED (the rest behind the card's "Meer"), never rejected; chat answers at most 80 words unless the question asks for more; contract.json carries the same numbers.
const path = require("path"), fs = require("fs"), ROOT = path.join(__dirname, "..");
const { rehydrate } = require("./evals/fx.js");
let pass = 0, fail = 0; const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d).slice(0, 300) : "")); } };
(async () => {
  const L = await import(path.join(ROOT, "src/review/ai-limits.js")), { AI_LIMITS: A } = L;
  const { recipePage, validatePage } = await import(path.join(ROOT, "src/review/ai-page.js")), { toSpec, answerOf } = await import(path.join(ROOT, "src/review/ai-compose.js"));
  ok(A.cards === 4 && A.titleWords === 8 && A.bodyWords === 35 && A.bodySentences === 2 && A.chatWords === 80, "AI_LIMITS: 4 cards, 8-word titles, 2 sentences / 35 words, 80-word chat", A);
  const C = JSON.parse(fs.readFileSync(path.join(ROOT, "azure/recap-fn/src/functions/contract.json"), "utf8"));
  ok(JSON.stringify(C.limits) === JSON.stringify(A), "contract.json carries AI_LIMITS (the Function's prompts read them)", C.limits);
  const src = fs.readFileSync(path.join(ROOT, "azure/recap-fn/src/functions/recap.js"), "utf8");
  ok(/PAGE_LIMITS/.test(src) && /CHAT_LIMITS/.test(src) && /CONTRACT\.limits/.test(src), "recap.js builds its length rules from contract.json");
  const dir = path.join(__dirname, "evals/fixtures"); let n = 0, cut = 0, rej = 0, before = 0, after = 0, moved = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) for (const lang of ["en", "nl"]) {
    const fx = rehydrate({ ...JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), lang }), ex = recipePage(fx);
    const page = validatePage(toSpec({ headline: ex.headline, widgets: ex.widgets, follow: ex.follow }, fx), fx), r = L.limitPage(page), tag = `${f.slice(0, 6)} ${lang}`;
    n++; cut += r.trimmed.length; rej += r.rejected.length; before += r.before; after += r.after; moved += r.moved;
    ok(page.widgets.length <= A.cards, `${tag}: at most ${A.cards} cards`, page.widgets.length);
    for (const w of page.widgets) { const s = L.cardSize(w); ok(s.title <= A.titleWords && s.words <= A.bodyWords && s.sentences <= A.bodySentences && w.blocks.length > 0, `${tag} ${w.id}: title and lead within the limits, something to show`, s); }
    ok(r.rejected.every((x) => x.why === "cards"), `${tag}: no card rejected for its text`, r.rejected);
    ok(r.after <= r.before, `${tag}: never more words after`, [r.before, r.after]);
  }
  console.log(`limitPage on ${n} pages: ${before} -> ${after} words shown at once, ${moved} moved behind Meer, ${cut} cards trimmed, ${rej} dropped (over ${A.cards} cards)`);
  // a card over the limits: trimmed, never rejected for its text; what goes is moved behind "Meer" (expand), word for word
  { const w = { id: "x", level: "Game", short: "the fall", who: null, title: ["one two three four five six seven eight nine ten"], titleFallback: false, blocks: [{ p: "line" }, { p: "text", parts: ["First one. Second one. Third one here.", { ref: "r" }, " ends."] }, { p: "text", parts: ["Later block."] }], expand: [{ p: "bars" }], notes: [["a note."]] };
    const cp = () => JSON.parse(JSON.stringify(w)), p = { widgets: [cp(), cp(), cp(), cp(), cp()] }, r = L.limitPage(p, A, { lv: { Game: "Spel" } }), x = p.widgets[0];
    ok(p.widgets.length === 4 && r.rejected.length === 1 && r.rejected[0].why === "cards", "a 5th card is dropped (the only rejection)", r.rejected);
    ok(x.title.join("") === "The fall" && x.more && x.expand[0].parts.join("") === w.title[0], "an overlong title: the card's short label, the full title first behind Meer", [x.title, x.expand[0]]);
    ok(L.cardSize(x).sentences <= A.bodySentences && x.blocks[0].p === "line" && x.blocks[1].parts.join("") === "First one. Second one.", "the lead keeps whole sentences up to the limit; the visual stays", x.blocks);
    ok(x.expand.map((b) => b.p).join() === "text,text,text,bars" && x.expand[2].parts[0] === "Later block." && x.notes.length === 1, "the rest of the text, then later text blocks, then the card's own expand; notes kept", x.expand);
    const all = (ws) => ws.reduce((n, y) => n + L.partsWords(y.title) + [...y.blocks, ...y.expand].filter((b) => b.parts).reduce((k, b) => k + L.partsWords(b.parts), 0), 0);
    ok(all([x]) === all([w]) + L.partsWords(x.title), "no words lost: lead + Meer hold the whole text (plus the short label)", [all([w]), all([x])]);
    const longS = { ...cp(), title: ["Short."], blocks: [{ p: "text", parts: [Array.from({ length: 50 }, () => "w").join(" ") + "."] }] }, q = { widgets: [longS] }; L.limitPage(q);
    ok(q.widgets.length === 1 && L.partsWords(q.widgets[0].blocks[0].parts) <= A.bodyWords && q.widgets[0].more, "one endless sentence: cut at the word limit, the rest behind Meer, the card kept", q.widgets[0].blocks); }
  { const long = Array.from({ length: 12 }, (_, i) => `Sentence ${i + 1} adds one more plain fact about this game.`).join(" "), wc = (s) => s.split(/\s+/).length;
    const a = L.limitAnswer(long, "Why did I lose?"); ok(wc(a) <= A.chatWords && /\.$/.test(a), "a chat answer over 80 words is cut at a sentence", wc(a));
    ok(L.limitAnswer(long, "Explain in detail why I lost") === long && L.limitAnswer(long, "Leg het uitgebreid uit") === long, "unless the question asks for more (en, nl)");
    ok(L.limitAnswer("Short answer.", "x") === "Short answer.", "a short answer is untouched");
    const one = Array.from({ length: 100 }, () => "word").join(" "); ok(wc(L.limitAnswer(one, "x")) === A.chatWords, "one endless sentence: cut at 80 words", wc(L.limitAnswer(one, "x"))); }
  console.log(fail ? `FAILED ailimits43: ${pass}/${pass + fail}` : `OK ailimits43: ${pass}/${pass}`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
