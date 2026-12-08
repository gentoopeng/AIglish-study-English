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

test("a sentence that only points back gets the sentence before it (10.259)", () => {
  assert.equal(q("自然と対峙する縄文人たちは、自然を崇拝した。これを「アニミズム」という。", "アニミズム"), "自然と対峙する縄文人たちは、自然を崇拝した。これを（　　）という。");
  assert.equal(q("後期になると、西日本各地で大規模な墳丘をもつ墓が出現し、首長の存在がうかがえる。岡山県の「楯築墳丘墓」はその代表例である。", "楯築墳丘墓"), "後期になると、西日本各地で大規模な墳丘をもつ墓が出現し、首長の存在がうかがえる。岡山県の（　　）はその代表例である。");
  // A sentence that stands on its own is left alone.
  assert.equal(q("1543年、「ポルトガル人」が種子島に漂着した。これにより鉄砲が伝わった。", "ポルトガル人"), "1543年、（　　）が種子島に漂着した。");
});

test("a word printed in the question's own sentence is never a choice (10.259)", () => {
  const c = { window: {} };
  vm.runInNewContext("function shuffle(a){return a;}\n" + src.slice(src.indexOf("function scriptOf"), src.indexOf("window.StudySheetOptions")) + "\nwindow.build = buildOptions;", c);
  const sheet = { text: "この時代の人々は、「ナイフ形石器」や「尖頭器」を棒の先端につけた石槍を用いた。", choices: { "尖頭器": ["ナイフ形石器", "石槍", "掻器", "彫器", "石錐"] }, kinds: {} };
  const out = c.window.build(sheet, { byWord: new Map() }, "尖頭器", null, 4, ["尖頭器", "ナイフ形石器", "石槍", "掻器", "彫器", "石錐"]);
  assert.ok(out.includes("尖頭器"), out.join("/"));
  assert.ok(!out.includes("ナイフ形石器") && !out.includes("石槍"), out.join("/"));
  assert.equal(out.slice().sort().join("/"), ["尖頭器", "掻器", "彫器", "石錐"].sort().join("/"));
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

test("choices keep the answer's kind: a person's name is not offered events or laws (10.251)", () => {
  const c = { window: {} };
  vm.runInNewContext(src.slice(src.indexOf("function scriptOf"), src.indexOf("function buildOptions")) + "\nwindow.like = likeness; window.kindOf = kindOf;", c);
  const { like, kindOf } = c.window;
  const text = "「田沼意次」は「株仲間」を認めた。「松平定信」が「寛政の改革」を行い、「棄捐令」を出した。「大塩平八郎」が「大塩平八郎の乱」を起こした。";
  const kind = (w) => kindOf(w, text);
  assert.deepEqual(["田沼意次", "株仲間", "松平定信", "寛政の改革", "棄捐令", "大塩平八郎の乱", "後醍醐天皇", "ペリー・マシュー", "『古事記』"].map(kind), ["person", "org", "person", "event", "law", "event", "person", "person", "work"]);
  assert.equal(kindOf("田沼意次", "", "event"), "event", "the AI's tag wins");
  const pick = (answer, list) => list.filter((w) => like(answer, w, { answer: kind(answer), other: kind(w) }) > -Infinity);
  assert.deepEqual(pick("田沼意次", ["寛政の改革", "棄捐令", "松平定信", "株仲間", "大塩平八郎の乱"]), ["松平定信"]);
  assert.deepEqual(pick("寛政の改革", ["田沼意次", "大塩平八郎の乱", "棄捐令"]), ["大塩平八郎の乱"]);
  // An unknown kind stays possible, after the same kind.
  assert.ok(like("田沼意次", "松平定信", { answer: "person", other: "person" }) > like("田沼意次", "新思潮", { answer: "person", other: "" }));
});

test("the 【選択肢】 lines may carry the kind: 語 [人物] :: … (10.251)", () => {
  const c = { window: {}, document: {}, localStorage: { getItem: () => null } };
  const start = src.indexOf("function parseInput"), end = src.indexOf("\n// ---- 単語帳との照合", start);
  vm.runInNewContext(src.slice(src.indexOf("var KIND_TAGS"), src.indexOf("var KIND_RULES")) + "function masksOf(t){return (String(t).match(/「[^」]+」/g)||[]).map(function(m){return m.slice(1,-1);});}\n" + src.slice(start, end) + "\nwindow.parse = parseInput;", c);
  const r = c.window.parse("タイトル：江戸\n「田沼意次」は改革を進めた。\n\n【選択肢】\n田沼意次 [人物] :: 松平定信 / 水野忠邦\n寛政の改革［出来事］ :: 享保の改革\ncould :: can");
  assert.deepEqual(JSON.parse(JSON.stringify(r.kinds)), { 田沼意次: "person", 寛政の改革: "event" });
  assert.deepEqual(Object.keys(r.choices).sort(), ["could", "寛政の改革", "田沼意次"].sort());
  assert.equal(r.choices.田沼意次[0], "松平定信");
});
