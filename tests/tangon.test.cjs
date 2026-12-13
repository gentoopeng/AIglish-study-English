// タンゴン (10.285): the picture by Japan time, a fixed choice, and his words.
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../tangon.js");
// A moment at hh:mm in Japan (UTC+9).
const at = (hh, mm = 0) => Date.UTC(2026, 11, 13, hh - 9, mm);
test("the clock decides: asleep 0-6, school 8:00-8:40 and 16:30-18:00, drowsy from 20:00", () => {
  const cases = [[0, 0, "asleep"], [5, 59, "asleep"], [6, 0, null], [7, 59, null], [8, 0, "school"], [8, 39, "school"], [8, 40, null], [16, 29, null], [16, 30, "school"], [17, 59, "school"], [18, 0, null], [19, 59, null], [20, 0, "drowsy"], [23, 59, "drowsy"]];
  for (const [h, m, want] of cases) assert.equal(T.timePose(at(h, m)), want, h + ":" + m);
});
test("auto: the clock's pose, else a random everyday one that holds a while; a fixed choice wins", () => {
  assert.equal(T.pose("auto", at(3)), "asleep");
  const p = T.pose("auto", at(12));
  assert.ok(Object.keys(T.POSES).includes(p));
  assert.equal(T.pose("auto", at(12)), p, "the same moment, the same pose");
  assert.notEqual(T.pose("auto", at(12)), "school", "school only at its times");
  assert.equal(T.pose("coffee", at(3)), "coffee", "a fixed pose holds even at night");
  assert.equal(T.pose("nonsense", at(12)) in T.POSES, true, "an unknown choice is auto");
  assert.equal(T.src("asleep"), "assets/tangon/bed.webp");
  assert.equal(T.src("drowsy"), "assets/tangon/sleepy.webp");
  assert.equal(T.src("talk"), "assets/tangon/talk.webp");
  // (10.296) The still picture (first frame), shown while the moving one loads or with motion calm/off.
  assert.equal(T.still("asleep"), "assets/tangon/still/bed.webp");
  assert.equal(T.still("coffee"), "assets/tangon/still/coffee.webp");
  // (10.297) He moves, but the pose and his line change only every three minutes.
  assert.equal(T.pose("auto", at(12)), T.pose("auto", at(12) + 179000), "the pose holds for three minutes");
  assert.equal(T.line({ today: 0 }, at(12)), T.line({ today: 0 }, at(12) + 179000), "his line holds for three minutes");
});
test("the random pose is always a real pose, in every slot (10.297)", () => {
  for (let i = 0; i < 2000; i++) {
    const p = T.pose("auto", at(12) + i * 180000, i % 13);
    assert.ok(Object.keys(T.POSES).includes(p) || ["asleep", "drowsy", "school"].includes(p), p);
  }
});
test("his words fit the moment: asleep he only sleeps; a streak is mentioned", () => {
  for (let i = 0; i < 30; i++) assert.match(T.line({ today: 0, streak: 9 }, at(3) + i * 11000), /すやすや|寝ている/);
  const words = new Set(Array.from({ length: 60 }, (_, i) => T.line({ today: 4000, streak: 5 }, at(14) + i * 181000))); // one per three-minute beat
  assert.ok([...words].some((w) => /5日/.test(w)), "the streak comes up");
  assert.ok(![...words].some((w) => /まだ勉強していない/.test(w)), "not 'not yet' after an hour");
});

test("a pose fixed in Settings stays awake at night (10.291)", () => {
  const T = require("../tangon.js");
  const night = Date.UTC(2026, 11, 12, 18, 30); // 3:30 in Japan
  assert.ok(["…すやすや。", "（寝ている）"].includes(T.line({}, night)));
  for (let i = 0; i < 20; i++) assert.ok(!["…すやすや。", "（寝ている）"].includes(T.line({ awake: true }, night + i * 11000)));
  assert.equal(T.valid("coffee"), true);
  assert.equal(T.valid("asleep"), false);
  assert.equal(T.valid("auto"), true);
});
