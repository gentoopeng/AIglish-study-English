// (10.341) 単語バトル from a 暗記シート: answer groups in the duel model.
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  m = require("../word-duel-model.js");
const ref = (book, i) => ({ book, num: String(i), mid: "0", sig: "s", count: 1 });
const people = ["源頼朝", "北条政子", "足利尊氏", "織田信長", "豊臣秀吉", "徳川家康", "平清盛", "藤原道長", "後醍醐天皇", "聖徳太子"],
  events = ["承久の乱", "応仁の乱", "壬申の乱", "保元の乱", "平治の乱", "島原の乱", "本能寺の変", "桶狭間の戦い", "関ヶ原の戦い", "長篠の戦い"];
const sheet = people.concat(events).map((w, i) => ({ word: "文" + i + "（　　）", meaning: w, kind: "blank", group: i < 10 ? "person" : "event", duelRef: ref("sheet:x", i) }));
const english = Array.from({ length: 12 }, (_, i) => ({ word: "word" + i, meaning: "意味" + i, duelRef: ref("book", i) }));

test("a sheet's questions take wrong choices of the same group", () => {
  const pool = m.pool(sheet, 5);
  assert.ok(pool.every((w) => w.group));
  for (let i = 0; i < 60; i++) {
    const q = m.question(pool, 5, i),
      group = people.includes(q.meaning) ? people : events;
    assert.ok(q.options.slice(0, 9).every((o) => group.includes(o)), q.meaning + ": " + q.options.join(","));
  }
});

test("mixed with a word book: each source keeps to its own choices", () => {
  const pool = m.pool(sheet.concat(english), 7);
  for (let i = 0; i < 80; i++) {
    const q = m.question(pool, 7, i),
      own = english.some((e) => e.meaning === q.meaning) ? english.map((e) => e.meaning) : people.includes(q.meaning) ? people : events;
    assert.ok(q.options.slice(0, 9).every((o) => own.includes(o)), q.meaning + ": " + q.options.join(","));
  }
});

test("rooms with groups are version 12; pools without groups choose exactly as before", () => {
  assert.equal(m.versionFor(m.pool(sheet, 1)), 12);
  assert.equal(m.versionFor(m.pool(english, 1)), 10);
  const plain = m.pool(english, 3), copy = JSON.parse(JSON.stringify(plain));
  assert.deepEqual(Array.from({ length: 30 }, (_, i) => m.question(plain, 3, i).options), Array.from({ length: 30 }, (_, i) => m.question(copy, 3, i).options));
  const base = { version: 12, matchType: "casual", rules: { ...m.defaultRules }, books: ["sheet:x"], book: "sheet:x", missPenalty: 0, duration: 60000, capacity: 2, seed: 1, pool: m.pool(sheet, 1), players: { a: { name: "a", score: 0, answers: [] } }, host: "a", status: "waiting" };
  assert.equal(m.validRoom(base), true);
  assert.equal(m.validRoom({ ...base, version: 11 }), false);
  assert.equal(m.validRoom({ ...base, pool: base.pool.map((w, i) => (i ? w : { ...w, group: "x".repeat(41) })) }), false);
});

test("(10.344) a sheet's questions as in its テスト: a few choices, the answer always among them, version 13", () => {
  for (const n of [2, 4, 6]) {
    const pool = m.pool(sheet.map((w) => ({ ...w, choices: n })), 9);
    assert.ok(pool.every((w) => w.choices === n));
    assert.equal(m.versionFor(pool), 13);
    const positions = new Set();
    for (let i = 0; i < 40; i++) {
      const q = m.question(pool, 9, i);
      assert.equal(q.options.length, n);
      assert.ok(!q.options.includes("選択肢の中にはない"));
      assert.equal(q.options[q.correct], q.meaning);
      positions.add(q.correct);
      const group = people.includes(q.meaning) ? people : events;
      assert.ok(q.options.every((o) => group.includes(o)));
      assert.equal(m.isRight(pool, 9, i, { choice: q.correct }), true);
      assert.equal(m.isRight(pool, 9, i, { choice: (q.correct + 1) % n }), false);
    }
    assert.equal(positions.size, n, "the answer is in every place now and then");
  }
  const pool = m.pool(sheet.map((w) => ({ ...w, choices: 4 })), 1);
  const base = { version: 13, matchType: "casual", rules: { ...m.defaultRules }, books: ["sheets"], book: "sheets", missPenalty: 0, duration: 60000, capacity: 2, seed: 1, pool: pool.map((w) => ({ ...w, ref: { ...w.ref, book: "sheets" } })), players: { a: { name: "a", score: 0, answers: [] } }, host: "a", status: "waiting" };
  assert.equal(m.validRoom(base), true);
  assert.equal(m.validRoom({ ...base, version: 12 }), false);
  assert.equal(m.validRoom({ ...base, pool: base.pool.map((w, i) => (i ? w : { ...w, choices: 9 })) }), false);
  // (a pool without choices is asked exactly as before: 9 + 「選択肢の中にはない」)
  assert.equal(m.question(m.pool(sheet, 1), 1, 0).options.length, 10);
});

test("(10.345) a question's own wrong choices come first; version 14", () => {
  const withAlts = sheet.map((w, i) => ({ ...w, choices: 4, ...(i === 0 ? { alts: ["源義経", "源義朝", "源実朝", "源頼朝"] } : {}) }));
  const pool = m.pool(withAlts, 2);
  const first = pool.find((w) => w.meaning === "源頼朝");
  assert.deepEqual(first.alts, ["源義経", "源義朝", "源実朝"], "its own answer is never one of them");
  assert.equal(m.versionFor(pool), 14);
  for (let i = 0; i < 60; i++) {
    const q = m.question(pool, 2, i);
    if (q.meaning === "源頼朝") assert.deepEqual(new Set(q.options), new Set(["源実朝", "源頼朝", "源義朝", "源義経"]));
    else assert.equal(q.options.length, 4);
  }
  const base = { version: 14, matchType: "casual", rules: { ...m.defaultRules }, books: ["sheets"], book: "sheets", missPenalty: 0, duration: 60000, capacity: 2, seed: 1, pool: pool.map((w) => ({ ...w, ref: { ...w.ref, book: "sheets" } })), players: { a: { name: "a", score: 0, answers: [] } }, host: "a", status: "waiting" };
  assert.equal(m.validRoom(base), true);
  assert.equal(m.validRoom({ ...base, version: 13 }), false);
  assert.equal(m.validRoom({ ...base, pool: base.pool.map((w) => (w.alts ? { ...w, alts: ["x".repeat(241)] } : w)) }), false);
  // (alts only with a few choices: a 9-choice question takes none)
  assert.equal(m.pool(sheet.map((w) => ({ ...w, alts: ["a"] })), 1).some((w) => w.alts), false);
});
