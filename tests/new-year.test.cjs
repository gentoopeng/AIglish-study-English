// 新年イベント (10.346): the dates (Japan time) and the 書き初め read from a profile.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("fs"),
  vm = require("vm");
const ctx = { window: {}, Date, JSON, Math, Number, String, Promise, setTimeout };
vm.runInNewContext(fs.readFileSync(__dirname + "/../new-year.js", "utf8"), ctx);
const NY = ctx.window.NewYear;
const at = (iso) => new Date(iso).getTime();

test("the banner's week and the 書き初め's month are Japan time", () => {
  assert.equal(NY.festive(at("2026-12-31T14:59:00Z")), false); // 12/31 23:59 JST
  assert.equal(NY.festive(at("2026-12-31T15:00:00Z")), true); // 1/1 0:00 JST
  assert.equal(NY.festive(at("2027-01-07T14:59:00Z")), true); // 1/7 23:59
  assert.equal(NY.festive(at("2027-01-07T15:00:00Z")), false); // 1/8
  assert.equal(NY.january(at("2027-01-31T14:59:00Z")), true);
  assert.equal(NY.january(at("2027-01-31T15:00:00Z")), false); // 2/1
  assert.equal(NY.festive(at("2028-01-02T00:00:00Z")), false, "only this year's");
});

test("the 書き初め of a profile: this year's, in January, one clean line of 30 characters at most", () => {
  const jan = at("2027-01-05T00:00:00Z"), feb = at("2027-02-01T00:00:00Z");
  const p = { kakizome: { text: "  英検2級に\n合格する  ", year: 2027, at: 1 } };
  assert.equal(NY.goalOf(p, jan), "英検2級に 合格する");
  assert.equal(NY.goalOf(JSON.stringify(p), jan), "英検2級に 合格する", "from the profile's JSON (others' cards)");
  assert.equal(NY.goalOf(p, feb), "", "gone after January");
  assert.equal(NY.goalOf({ kakizome: { text: "去年", year: 2026 } }, jan), "");
  assert.equal(NY.goalOf({}, jan), "");
  assert.equal(NY.goalOf("{broken", jan), "");
  assert.equal(NY.goalOf({ kakizome: { text: "あ".repeat(50), year: 2027 } }, jan).length, 30);
  assert.equal(NY.clean("a\u0000b\u2028c"), "a b c");
});
