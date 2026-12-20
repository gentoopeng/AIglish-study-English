// ノートの表の計算 (10.339): the formula engine (note-calc.js) on its own.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  C = require("../note-calc.js");
const run = (grid, opts) => C.evalGrid(grid, Object.assign({ head: 1, today: new Date(2026, 11, 20), seed: "s" }, opts));
const at = (grid, r, c, opts) => run(grid, opts)[r][c];

test("totals of a column: Japanese words, Excel names, full-width input and units", () => {
  const g = [["科目", "点数"], ["英語", "80点"], ["数学", "72点"], ["国語", "91点"], ["合計", "=合計(上)"], ["平均", "＝ＡＶＥＲＡＧＥ（上）"], ["最大", "=最大"]];
  const r = run(g);
  assert.equal(r[4][1].text, "243点");
  assert.equal(r[5][1].text, "81点"); // (the 合計 row above is not counted)
  assert.equal(r[6][1].text, "91点");
  assert.equal(r[1][1], null);
});

test("row arithmetic by headings, then a column total that keeps the row results", () => {
  const g = [["品", "単価", "個数", "小計"], ["ノート", "120円", "3", "=[単価]*[個数]"], ["ペン", "1,050円", "2", "=[単価]×[個数]"], ["", "", "", "=合計(上)"]];
  const r = run(g);
  assert.equal(r[1][3].text, "360円");
  assert.equal(r[2][3].text, "2100円");
  assert.equal(r[3][3].text, "2460円");
});

test("totals across a row still count in a column total", () => {
  const g = [["名前", "1回", "2回", "計"], ["A", "3", "4", "=合計(左)"], ["B", "5", "6", "=合計(左)"], ["計", "=合計(上)", "=合計(上)", "=合計(上)"]];
  const r = run(g);
  assert.deepEqual([r[1][3].text, r[2][3].text, r[3][1].text, r[3][2].text, r[3][3].text], ["7", "11", "8", "10", "18"]);
});

test("A1 cells and ranges, operators and precedence", () => {
  const g = [["a", "b"], ["2", "3"], ["4", "5"], ["=A2+B2*2", "=合計(A2:B3)"], ["=(A2+B2)^2/5", "=A2&\"個\""]];
  const r = run(g);
  assert.equal(r[3][0].text, "8");
  assert.equal(r[3][1].text, "14");
  assert.equal(r[4][0].text, "5");
  assert.equal(r[4][1].text, "2個");
});

test("conditions: もし, comparisons shown as ○✕, 数える with a condition", () => {
  const g = [["名前", "点数", "判定"], ["A", "85", "=もし([点数]>=80,\"合格\",\"もう少し\")"], ["B", "60", "=もし(B3>=80,「合格」,「もう少し」)"], ["C", "90", "=B4>B2"], ["", "=数える(上,\">=80\")", "=数える(上,\"合格\")"]];
  const r = run(g);
  assert.equal(r[1][2].text, "合格");
  assert.equal(r[2][2].text, "もう少し");
  assert.equal(r[3][2].text, "○");
  assert.equal(r[4][1].text, "2");
  assert.equal(r[4][2].text, "1");
});

test("grades: 順位, 偏差値, 中央値, 正答率, 割合, 達成, 棒 and 星", () => {
  const g = [["名前", "点数", "順位", "偏差値"], ["A", "70", "=順位([点数],[点数])", "=偏差値([点数],[点数])"], ["B", "90", "=順位([点数],[点数])", "=偏差値([点数],[点数])"], ["C", "80", "=順位([点数],[点数])", "=偏差値([点数],[点数])"], ["", "=中央値(上)", "", ""]];
  const r = run(g);
  assert.deepEqual([r[1][2].text, r[2][2].text, r[3][2].text], ["3位", "1位", "2位"]);
  assert.equal(r[3][3].text, "50");
  assert.ok(Number(r[2][3].text) > 60);
  assert.equal(r[4][1].text, "80");
  const m = run([["語", "1", "2", "3", "4", "率"], ["apple", "○", "✕", "○", "△", "=正答率(左)"]]);
  assert.equal(m[1][5].text, "50%");
  const k = run([["x"], ["=割合(3,8)"], ["=達成(70,100)"], ["=達成(120,100)"], ["=棒(30,100)"], ["=星(4,5)"]]);
  assert.deepEqual(k.slice(1).map((x) => x[0].text), ["37.5%", "あと30", "達成！🎉", "■■■□□□□□□□", "★★★★☆"]);
});

test("rounding, time, dates and text", () => {
  const g = [["x"], ["=四捨五入(2/3,2)"], ["=切り捨て(2.9)"], ["=切り上げ(2.1)"], ["=合計(\"1:30\",\"0:45\")"], ["=あと何日(\"2027/1/16\")"], ["=日数(\"2026/12/1\",\"2026/12/25\")"], ["=今日"], ["=文字数(\"りんご\")"]];
  assert.deepEqual(run(g).slice(1).map((x) => x[0].text), ["0.67", "2", "3", "0", "27日", "24日", "2026/12/20", "3"]);
  // (a time column adds up as time)
  const t = run([["日", "時間"], ["月", "1:30"], ["火", "0:45"], ["計", "=合計"]]);
  assert.equal(t[3][1].text, "2:15");
});

test("random picks are steady for a seed and change with it", () => {
  const g = [["単語"], ["apple"], ["river"], ["book"], ["=選ぶ(上)"]];
  const a = at(g, 4, 0), b = at(g, 4, 0);
  assert.equal(a.text, b.text);
  assert.ok(["apple", "river", "book"].includes(a.text));
  const seen = new Set(["1", "2", "3", "4", "5"].map((s) => at(g, 4, 0, { seed: s }).text));
  assert.ok(seen.size > 1);
  const d = at([["x"], ["=ランダム(1,6)"]], 1, 0);
  assert.ok(d.value.n >= 1 && d.value.n <= 6);
});

test("mistakes come back as plain messages, never a crash", () => {
  const r = run([["a", "b"], ["=合計(", "=1+ほげ(1)"], ["=1/0", "=A4"], ["=B4", "=A4"], ["=[ない列]", "=上"]]);
  assert.match(r[1][0].error, /途中|\)/);
  assert.match(r[1][1].error, /ほげ/);
  assert.match(r[2][0].error, /0 では/);
  assert.match(r[3][0].error, /ぐるぐる|まちがって/);
  assert.match(r[4][0].error, /ない列/);
  assert.match(r[4][1].error, /範囲/);
  r.flat().filter(Boolean).forEach((x) => assert.ok(x.error ? x.text === "⚠" : true));
});

test("addresses and number reading", () => {
  assert.equal(C.address(0, 0), "A1");
  assert.equal(C.address(2, 27), "AB3");
  assert.deepEqual(C.readNumber("1,200円"), { n: 1200, unit: "円" });
  assert.deepEqual(C.readNumber("１：０５"), { n: 65, unit: "time" });
  assert.equal(C.readNumber("りんご"), null);
  assert.ok(C.FUNCS.length >= 25 && C.FUNCS.every((f) => f.ex.startsWith("=")));
});

test("every example in the guide works in a typical table", () => {
  const g = [["単語", "点数", "日付", "x"], ["apple", "80", "2026/12/1", "○"], ["river", "60", "2026/12/9", "✕"], ["book", "70", "2026/12/5", "○"]];
  // (each at the bottom of the 点数 column, or at the end of a row: 正答率(左) and つなぐ(左) read a row)
  C.FUNCS.forEach((f) => {
    const tries = [[4, 1], [1, 4]].map(([r, c]) => {
      const grid = g.map((row) => row.concat([""])).concat([["", "", "", "", ""]]);
      grid[r][c] = f.ex;
      return run(grid)[r][c];
    });
    assert.ok(tries.some((res) => !res.error), f.name + ": " + tries.map((t) => t.error).join(" / "));
  });
});

test("review fixes: text that starts with ＝, totals by the formula's tree, long formulas, real dates", () => {
  // (a word list's 「＝ big」 is text, not a formula)
  assert.equal(C.isFormula("＝ big"), false);
  assert.equal(C.isFormula("＝同義"), false);
  assert.equal(C.isFormula("=合計"), true);
  assert.equal(C.isFormula("＝Ｂ２＋１"), true);
  assert.equal(run([["語", "意味"], ["large", "＝ big"]])[1][1], null);
  // (切り上げ has 上 in its name: it is no total, so a column total counts it)
  assert.equal(run([["a"], ["10"], ["=切り上げ(2.5)"], ["=合計"]])[3][0].text, "13");
  assert.equal(run([["a", "b"], ["10", "=[a]+1"], ["5", "=[a]*2"], ["", "=合計([b])"]])[3][1].text, "21");
  // (too deep a formula is a message, never a crash of the whole table)
  const deep = run([["a"], ["=" + "(".repeat(5000) + "1" + ")".repeat(5000)], ["=1+1"]]);
  assert.ok(deep[1][0].error);
  assert.equal(deep[2][0].text, "2");
  assert.ok(run([["x"], ["=日数(\"2027/2/30\",\"2027/3/1\")"]])[1][0].error);
});
