// v2.0.43 AI_LIMITS (src/review/ai-limits.js): how much text the model may write on the AI tab, held by the client.  node tests/ailimits43.js
// Option B: the composed page of every eval fixture (its recipe page returned as a model answer, EN and NL) goes through limitPage: at most 5 cards; a title of at most
// 8 words and a lead of one sentence of at most 25 words; a longer title or lead is TRIMMED (the rest behind the card's "Meer"), never rejected; behind "Meer" at most
// 80 words per card (cut at a sentence); chat answers about 150 words (cut at a sentence) unless the question asks for more; contract.json carries the same numbers.
const path = require("path"), fs = require("fs"), ROOT = path.join(__dirname, "..");
const { rehydrate } = require("./evals/fx.js");
let pass = 0, fail = 0; const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d).slice(0, 300) : "")); } };
(async () => {
  const L = await import(path.join(ROOT, "src/review/ai-limits.js")), { AI_LIMITS: A } = L;
  const { recipePage, validatePage } = await import(path.join(ROOT, "src/review/ai-page.js")), { toSpec, answerOf } = await import(path.join(ROOT, "src/review/ai-compose.js"));
  ok(A.cards === 5 && A.titleWords === 8 && A.bodyWords === 25 && A.bodySentences === 1 && A.expandWords === 80 && A.chatWords === 150, "AI_LIMITS (option B): 5 cards, 8-word titles, a 1-sentence / 25-word lead, 80 words behind Meer, 150-word chat", A);
  ok(!/PENDING|pending/.test(fs.readFileSync(path.join(ROOT, "src/review/ai-limits.js"), "utf8")), "ai-limits.js: the numbers are final (no pending marker)");
  const C = JSON.parse(fs.readFileSync(path.join(ROOT, "azure/recap-fn/src/functions/contract.json"), "utf8"));
  ok(JSON.stringify(C.limits) === JSON.stringify(A), "contract.json carries AI_LIMITS (the Function's prompts read them)", C.limits);
  const src = fs.readFileSync(path.join(ROOT, "azure/recap-fn/src/functions/recap.js"), "utf8");
  ok(/PAGE_LIMITS/.test(src) && /CHAT_LIMITS/.test(src) && /CONTRACT\.limits/.test(src) && /LIM\.expandWords/.test(src) && !/text block has at most 18 words/.test(src), "recap.js builds its length rules from contract.json (lead, Meer, chat)");
  const dir = path.join(__dirname, "evals/fixtures"); let n = 0, cut = 0, rej = 0, before = 0, after = 0, moved = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) for (const lang of ["en", "nl"]) {
    const fx = rehydrate({ ...JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), lang }), ex = recipePage(fx);
    const page = validatePage(toSpec({ headline: ex.headline, widgets: ex.widgets, follow: ex.follow }, fx), fx), r = L.limitPage(page), tag = `${f.slice(0, 6)} ${lang}`;
    n++; cut += r.trimmed.length; rej += r.rejected.length; before += r.before; after += r.after; moved += r.moved;
    ok(page.widgets.length <= A.cards, `${tag}: at most ${A.cards} cards`, page.widgets.length);
    for (const w of page.widgets) { const s = L.cardSize(w), m = L.moreWords(w); ok(s.title <= A.titleWords && s.words <= A.bodyWords && s.sentences <= A.bodySentences && w.blocks.length > 0, `${tag} ${w.id}: title and lead within the limits, something to show`, s); ok(m <= A.expandWords, `${tag} ${w.id}: at most ${A.expandWords} words behind Meer`, m); }
    ok(r.rejected.every((x) => x.why === "cards"), `${tag}: no card rejected for its text`, r.rejected);
    ok(r.after <= r.before, `${tag}: never more words after`, [r.before, r.after]);
  }
  console.log(`limitPage on ${n} pages: ${before} -> ${after} words shown at once, ${moved} moved behind Meer, ${cut} cards trimmed, ${rej} dropped (over ${A.cards} cards)`);
  // a card over the limits: trimmed, never rejected for its text; what goes is moved behind "Meer" (expand), word for word
  { const w = { id: "x", level: "Game", short: "the fall", who: null, title: ["one two three four five six seven eight nine ten"], titleFallback: false, blocks: [{ p: "line" }, { p: "text", parts: ["First one. Second one. Third one here.", { ref: "r" }, " ends."] }, { p: "text", parts: ["Later block."] }], expand: [{ p: "bars" }], notes: [["a note."]] };
    const cp = () => JSON.parse(JSON.stringify(w)), p = { widgets: [cp(), cp(), cp(), cp(), cp()] }, r = L.limitPage(p, A, { lv: { Game: "Spel" } }), x = p.widgets[0];
    const p6 = { widgets: [cp(), cp(), cp(), cp(), cp(), cp()] }, r6 = L.limitPage(p6, A);
    ok(p.widgets.length === 5 && r.rejected.length === 0 && p6.widgets.length === 5 && r6.rejected.length === 1 && r6.rejected[0].why === "cards", "5 cards stay; a 6th card is dropped (the only rejection)", [p.widgets.length, r6.rejected]);
    ok(x.title.join("") === "The fall" && x.more && x.expand[0].parts.join("") === w.title[0], "an overlong title: the card's short label, the full title first behind Meer", [x.title, x.expand[0]]);
    ok(L.cardSize(x).sentences <= A.bodySentences && x.blocks[0].p === "line" && x.blocks[1].parts.join("") === "First one.", "the lead keeps one whole sentence; the visual stays", x.blocks);
    ok(x.expand.map((b) => b.p).join() === "text,text,text,bars" && x.expand[2].parts[0] === "Later block." && x.notes.length === 1, "the rest of the text, then later text blocks, then the card's own expand; notes kept", x.expand);
    const all = (ws) => ws.reduce((n, y) => n + L.partsWords(y.title) + [...y.blocks, ...y.expand].filter((b) => b.parts).reduce((k, b) => k + L.partsWords(b.parts), 0), 0);
    ok(all([x]) + L.partsWords(x.notes.flat()) === all([w]) + L.partsWords(w.notes.flat()) + L.partsWords(x.title), "no words lost under the Meer limit: lead + Meer hold the whole text (plus the short label)", [all([w]), all([x])]);
    // behind "Meer": at most 80 words, whole sentences, visuals stay; a lead never longer than 25 words or one sentence
    const sent = (i) => `Sentence ${i} tells one more plain fact about this game here.`, many = Array.from({ length: 14 }, (_, i) => sent(i + 1)).join(" ");
    const big = { ...cp(), title: ["Short title."], blocks: [{ p: "text", parts: [many] }], expand: [{ p: "bars" }, { p: "text", parts: [many] }], notes: [[sent(99)]] }, pb = { widgets: [big] }, rb = L.limitPage(pb), y = pb.widgets[0];
    ok(L.cardSize(y).sentences === 1 && L.cardSize(y).words <= A.bodyWords && y.more, "a long lead: one sentence shown, the rest behind Meer", y.blocks);
    ok(L.moreWords(y) <= A.expandWords && L.moreWords(y) > A.expandWords - 12 && rb.cut > 0, "Meer holds at most 80 words (the rest cut)", [L.moreWords(y), rb.cut]);
    ok(y.expand.filter((b) => b.p === "text").every((b) => /[.!?]$/.test(String(b.parts[b.parts.length - 1]).trim())) && y.expand.some((b) => b.p === "bars"), "Meer is cut at a sentence; the visual block stays", y.expand.map((b) => b.p));
    ok(rb.rejected.length === 0 && pb.widgets.length === 1, "trimmed, never rejected", rb.rejected);
    const short = { ...cp(), title: ["Short."], blocks: [{ p: "text", parts: ["One line."] }], expand: [{ p: "text", parts: ["Two lines here."] }], notes: [] }, ps = { widgets: [short] }, rs = L.limitPage(ps);
    ok(rs.cut === 0 && rs.trimmed.length === 0 && JSON.stringify(ps.widgets[0].expand) === JSON.stringify(short.expand), "a card within the limits is untouched", ps.widgets[0]);
    const longS = { ...cp(), title: ["Short."], blocks: [{ p: "text", parts: [Array.from({ length: 50 }, () => "w").join(" ") + "."] }] }, q = { widgets: [longS] }; L.limitPage(q);
    ok(q.widgets.length === 1 && L.partsWords(q.widgets[0].blocks[0].parts) <= A.bodyWords && q.widgets[0].more, "one endless sentence: cut at the word limit, the rest behind Meer, the card kept", q.widgets[0].blocks); }
  { const long = Array.from({ length: 20 }, (_, i) => `Sentence ${i + 1} adds one more plain fact about this game.`).join(" "), wc = (s) => s.split(/\s+/).length;
    const a = L.limitAnswer(long, "Why did I lose?"); ok(wc(a) <= A.chatWords && /\.$/.test(a), "a chat answer over 150 words is cut at a sentence", wc(a));
    ok(L.limitAnswer(long, "Explain in detail why I lost") === long && L.limitAnswer(long, "Leg het uitgebreid uit") === long, "unless the question asks for more (en, nl)");
    ok(L.limitAnswer("Short answer.", "x") === "Short answer.", "a short answer is untouched");
    ok(wc(L.limitAnswer(long, "Why did I lose?")) > 120, "a 150-word answer keeps most of it", wc(L.limitAnswer(long, "Why did I lose?")));
    const one = Array.from({ length: 200 }, () => "word").join(" "); ok(wc(L.limitAnswer(one, "x")) === A.chatWords, "one endless sentence: cut at 150 words", wc(L.limitAnswer(one, "x"))); }
  // v2.0.43 the model-composed page is ON by default (opt-out: localStorage katan_ai_compose=0); the recipes page stays the fallback offline, on an error and when
  // validation leaves too little (src/review/ai-compose.js composePage)
  { const CP = await import(path.join(ROOT, "src/review/ai-compose.js")), had = Object.getOwnPropertyDescriptor(globalThis, "localStorage"), st = {};
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => (k in st ? st[k] : null), setItem: (k, v) => { st[k] = String(v); } } });
    const on = [CP.composeEnabled()]; st.katan_ai_compose = "0"; on.push(CP.composeEnabled()); st.katan_ai_compose = "1"; on.push(CP.composeEnabled());
    if (had) Object.defineProperty(globalThis, "localStorage", had); else delete globalThis.localStorage;
    ok(CP.COMPOSE_ENABLED === true && on.join() === "true,false,true", "compose on by default; katan_ai_compose=0 opts out (=1 forces it on)", on);
    const f0 = fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()[0], fx = rehydrate({ ...JSON.parse(fs.readFileSync(path.join(dir, f0), "utf8")), lang: "en" }), ex = recipePage(fx);
    const reply = (compose, okk = true) => async () => ({ ok: okk, json: async () => ({ compose }) });
    const good = await CP.composePage(null, "en", { fx, fetchFn: reply({ headline: ["Model page"], widgets: ex.widgets, follow: ["Why?"] }) });
    ok(good.source === "ai" && good.page.widgets.length >= CP.MIN_WIDGETS && good.page.widgets.length <= A.cards && good.page.headline.join("") === "Model page", "compose path: the model's page, held to AI_LIMITS", [good.source, good.page.widgets.length]);
    const err = await CP.composePage(null, "en", { fx, fetchFn: async () => { throw new Error("offline"); } }), e503 = await CP.composePage(null, "en", { fx, fetchFn: reply(null, false) });
    const none = await CP.composePage(null, "en", { fx, fetchFn: reply({ headline: ["x"], widgets: [{ id: "bad", level: "Game", short: "x", title: ["Turn 12 was it"], blocks: [{ p: "nope" }] }], follow: [] }) });
    ok([err, e503, none].every((r) => r.source === "recipes" && r.page.widgets.length >= 1), "fallback path: offline / an error / nothing valid left -> the rule-based page", [err.source, e503.source, none.source, none.dropped.slice(-1)]);
    const fu = CP.answerOf({ answer: Array.from({ length: 40 }, () => "One plain sentence about the game here.").join(" "), widgets: [ex.widgets.find((w) => w.blocks?.length) || ex.widgets[0]] }, fx);
    ok(!!fu && (fu.answer.split(/\s+/).length <= A.chatWords && /\.$/.test(fu.answer)), "a long answer under a widget is trimmed at a sentence, never dropped for its length", fu && fu.answer.split(/\s+/).length); }
  console.log(fail ? `FAILED ailimits43: ${pass}/${pass + fail}` : `OK ailimits43: ${pass}/${pass}`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
