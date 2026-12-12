// ランキング as pages (10.286): the overall score, the casino total, your overall place.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../ranking-pages.js");
test("総合: place-based scores weighted 50/25/15/10; ties share the better place", () => {
  const rows = [
    { id: "a", time: 100, words: 10, points: 5, collection: 0 },
    { id: "b", time: 50, words: 30, points: 100, collection: 0 },
    { id: "c", time: 0, words: 0, points: 0, collection: 0 },
  ];
  // a: time 1st (50) + words 2nd (12.5) + points 2nd (7.5) + collection tied (10) = 80
  assert.deepEqual(R.overall(rows), [80, 75, 10]);
  assert.equal(R.place(rows, "a"), 1);
  assert.equal(R.place(rows, "b"), 2);
  assert.equal(R.place(rows, "nobody"), null);
  assert.equal(R.place([], "a"), null);
  assert.deepEqual(R.overall([{ id: "solo", time: 5 }]), [100]);
  assert.equal(R.WEIGHTS.time + R.WEIGHTS.words + R.WEIGHTS.points + R.WEIGHTS.collection, 1);
});
test("カジノ: every game's net added up; nobody who never played is ranked", () => {
  assert.equal(R.casinoNet({ "poker:n": -50, "poker:p": 2, "sugoroku:n": 200, "sugoroku:p": 0 }), 150);
  assert.equal(R.casinoNet({ "poker:b": 100 }), null);
  assert.equal(R.casinoNet({ "dice:n": 0, "dice:p": 0 }), null);
});
