// 暗記シートのテスト: a question is the sentence of its word only, cut around the blank when long (10.245). The other
// words stay readable, and the questions come one at a time, never two from one sentence in a row (10.246).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const src = fs.readFileSync("study-sheet.js", "utf8");
const ctx = { window: {} };
vm.runInNewContext(src.slice(src.indexOf("var QUIZ_MAX"), src.indexOf("window.StudySheetQuiz")) + "\nwindow.q = quizContext; window.spread = spread;", ctx);
const q = ctx.window.q,
  spread = ctx.window.spread;
const line = "1543年、「ポルトガル人」が種子島に漂着し「鉄砲」を伝えた。その後、「織田信長」は長篠の戦いで大量の鉄砲を用い、甲斐の武田勝頼の騎馬隊を打ち破ったと言われているが、実際の戦い方については様々な説がある。";

test("only the word's sentence; the other words stay readable", () => {
  assert.equal(q(line, "ポルトガル人"), "1543年、（　　）が種子島に漂着し鉄砲を伝えた。");
  assert.equal(q(line, "鉄砲"), "1543年、ポルトガル人が種子島に漂着し（　　）を伝えた。");
  // A sentence with many 「」 words is still a sentence, not a row of ■■.
  assert.equal(q("「田沼意次」は「工藤平助」の「赤蝦夷風説考」に影響を受けて、「最上徳内」に蝦夷地の調査を命じた。", "田沼意次"), "（　　）は工藤平助の赤蝦夷風説考に影響を受けて、最上徳内に蝦夷地の調査を命じた。");
});

test("a long sentence is cut around the blank; the word written again plainly is hidden", () => {
  const out = q(line, "織田信長");
  assert.ok(out.startsWith("その後、（　　）は"), out);
  assert.ok(out.endsWith("…") && out.length <= 60, out);
  assert.equal(q("「鉄砲」の伝来で、鉄砲の生産が広がった。", "鉄砲"), "（　　）の伝来で、■■の生産が広がった。");
  const mid = q("あ".repeat(80) + "「答え」" + "い".repeat(80), "答え");
  assert.match(mid, /^…あ+（　　）い+…$/);
});

test("English: the sentence split at the period, whole words only", () => {
  assert.equal(q("I 「would」 go if I 「had」 time. Then I had a shadow.", "had"), "I would go if I （　　） time.");
  assert.equal(q("A 「cat」 sat on the catalog.", "cat"), "A （　　） sat on the catalog.");
});

test("two questions from one sentence never come one after another while another sentence is left", () => {
  const qs = [{ group: "a" }, { group: "a" }, { group: "a" }, { group: "b" }, { group: "b" }, { group: "c" }];
  const out = spread(qs);
  assert.equal(out.length, 6);
  for (let i = 1; i < out.length; i++) if (out[i].group === out[i - 1].group) assert.ok(out.slice(i).every((x) => x.group === out[i].group), "only when nothing else is left");
  assert.deepEqual(spread([{ group: "a" }, { group: "a" }]).length, 2);
  // Four from one sentence and two from another: a b a b a a (the best there is), whatever the order given.
  assert.deepEqual(spread([{ group: "b" }, { group: "a" }, { group: "a" }, { group: "a" }, { group: "b" }, { group: "a" }]).map((x) => x.group).join(""), "ababaa");
});

test("choices the AI did not give: words that look like the answer come first (10.248)", () => {
  const c = { window: {} };
  vm.runInNewContext(src.slice(src.indexOf("function scriptOf"), src.indexOf("function buildOptions")) + "\nwindow.like = likeness;", c);
  const like = c.window.like;
  const rank = (answer, list) => list.slice().sort((a, b) => like(answer, b) - like(answer, a));
  assert.equal(rank("寛政の改革", ["新思潮", "享保の改革", "ポルトガル人", "鉄砲"])[0], "享保の改革");
  assert.deepEqual(rank("田沼意次", ["ポルトガル人", "松平定信", "manuscript"]).slice(0, 1), ["松平定信"]);
  assert.equal(rank("could", ["国学", "would", "Edo period"])[0], "would");
  assert.equal(like("鉄砲", "鉄砲伝来"), -Infinity, "a word inside the answer is never a choice");
  assert.equal(like("鉄砲", "鉄砲"), -Infinity);
});
