// 暗記シートのテスト (10.245): a question is the sentence of its word only, cut around the blank when long, and no
// other question's answer shows in it (written in 「」 or plainly).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const src = fs.readFileSync("study-sheet.js", "utf8");
const ctx = { window: {} };
vm.runInNewContext(src.slice(src.indexOf("var QUIZ_MAX"), src.indexOf("window.StudySheetQuiz")) + "\nwindow.q = quizContext;", ctx);
const q = ctx.window.q;
const line = "1543年、「ポルトガル人」が種子島に漂着し「鉄砲」を伝えた。その後、「織田信長」は長篠の戦いで大量の鉄砲を用い、甲斐の武田勝頼の騎馬隊を打ち破ったと言われているが、実際の戦い方については様々な説がある。";
const words = ["ポルトガル人", "鉄砲", "織田信長"];

test("only the word's sentence, the other answers hidden", () => {
  assert.equal(q(line, "ポルトガル人", words), "1543年、（　　）が種子島に漂着し■■を伝えた。");
  assert.equal(q(line, "鉄砲", words), "1543年、■■が種子島に漂着し（　　）を伝えた。");
  for (const w of words) for (const other of words) if (other !== w) assert.ok(!q(line, w, words).includes(other), w + " shows " + other);
});

test("a long sentence is cut around the blank", () => {
  const out = q(line, "織田信長", words);
  assert.ok(out.startsWith("その後、（　　）は"), out);
  assert.ok(out.endsWith("…") && out.length <= 60, out);
  assert.ok(!out.includes("鉄砲"), "the plain 鉄砲 is another answer");
  const mid = q("あ".repeat(80) + "「答え」" + "い".repeat(80), "答え", ["答え"]);
  assert.match(mid, /^…あ+（　　）い+…$/);
});

test("English: the sentence split at the period, whole words only", () => {
  const en = "I 「would」 go if I 「had」 time. Then I had a shadow.";
  assert.equal(q(en, "had", ["would", "had"]), "I ■■ go if I （　　） time.");
  assert.equal(q("A 「cat」 sat on the catalog.", "cat", ["cat"]), "A （　　） sat on the catalog.");
});
