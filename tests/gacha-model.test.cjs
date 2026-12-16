// ガチャのしくみ (10.288): rates, the 10-pull guarantee, duplicates → カケラ → tickets, tickets draw only
// unowned items, levels and sets.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  M = require("../gacha-model.js"),
  WORDS = require("../gacha-words.js");
const ART = { bg: { UC: 120, R: 34, SR: 10 }, fx: { R: 10, SR: 3 } };
const cat = M.catalog(WORDS, ART);
function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

test("the catalog: title halves for every rarity, backgrounds from UC, effects from R", () => {
  assert.equal(cat.C.all.length, 600);
  assert.equal(cat.C.other.length, 0);
  assert.equal(cat.UC.all.length, 300 + 120);
  assert.equal(cat.R.all.length, 86 + 34 + 10);
  assert.equal(cat.SR.all.length, 10 + 10 + 3);
  assert.deepEqual(M.parse("tfc12"), { id: "tfc12", rarity: "C", kind: "front", index: 12 });
  assert.deepEqual(M.parse("fxs2"), { id: "fxs2", rarity: "SR", kind: "fx", index: 2 });
  assert.equal(M.parse("bg.x"), null);
  assert.equal(M.known(cat, "fxs2"), true);
  assert.equal(M.known(cat, "fxs3"), false);
  assert.equal(M.known(cat, "fxc0"), false);
});

test("rates are 60/30/9/1 and every 10-pull has UC or higher", () => {
  const rng = seeded(7),
    seen = { C: 0, UC: 0, R: 0, SR: 0 };
  for (let i = 0; i < 200000; i++) seen[M.rarityOf(rng)]++;
  assert.ok(Math.abs(seen.C / 2000 - 60) < 0.6, JSON.stringify(seen));
  assert.ok(Math.abs(seen.UC / 2000 - 30) < 0.6);
  assert.ok(Math.abs(seen.R / 2000 - 9) < 0.3);
  assert.ok(Math.abs(seen.SR / 2000 - 1) < 0.15);
  for (let i = 0; i < 3000; i++) {
    const ids = M.roll(rng, cat, 10);
    assert.equal(ids.length, 10);
    assert.ok(ids.some((id) => M.rank(M.parse(id).rarity) >= 1));
    assert.ok(ids.every((id) => M.known(cat, id)));
  }
  // An all-C draw is fixed on the 10th only.
  let calls = 0;
  const lowFirst = () => (++calls <= 20 ? 0 : 0.5);
  const ids = M.roll(lowFirst, cat, 10);
  assert.ok(ids.slice(0, 9).every((id) => M.parse(id).rarity === "C"));
  assert.notEqual(M.parse(ids[9]).rarity, "C");
  assert.deepEqual(M.roll(seeded(3), cat, 1).length, 1);
});

test("duplicates become カケラ, 10 カケラ a ticket; a ticket draws only what is not owned", () => {
  let col = M.clean(null);
  let r = M.apply(col, ["tfc1", "tfc1", "bgu0"], 5);
  assert.deepEqual(r.dup, [false, true, false]);
  assert.equal(r.col.shards.C, 1);
  assert.deepEqual(Object.keys(r.col.items).sort(), ["bgu0", "tfc1"]);
  assert.equal(col.shards.C, 0, "the input is not changed");
  col = r.col;
  r = M.apply(col, Array(9).fill("tfc1"), 6);
  assert.equal(r.col.shards.C, 0);
  assert.equal(r.col.tickets.C, 1);
  assert.deepEqual(r.tickets, [null, null, null, null, null, null, null, null, "C"]);
  // Owning every SR but one: an SR ticket can only give that one.
  const owned = Object.fromEntries(cat.SR.all.slice(1).map((id) => [id, { at: 1, ms: 0 }]));
  for (let i = 0; i < 50; i++) assert.equal(M.ticketDraw(seeded(i + 1), cat, owned, "SR"), cat.SR.all[0]);
  owned[cat.SR.all[0]] = { at: 1, ms: 0 };
  assert.equal(M.ticketDraw(seeded(1), cat, owned, "SR"), null, "nothing left: the ticket is kept");
  // An R ticket can give R or SR, never lower, and never something owned.
  const rng = seeded(9),
    mine = { [cat.R.all[0]]: { at: 1, ms: 0 } };
  for (let i = 0; i < 500; i++) {
    const id = M.ticketDraw(rng, cat, mine, "R");
    assert.ok(M.rank(M.parse(id).rarity) >= 2);
    assert.ok(!mine[id]);
  }
});

test("clean keeps only known fields, the pull records are trimmed, levels and sets", () => {
  const c = M.clean({ items: { tfc1: { at: 1, ms: 99 }, nope: {}, "a.b": {} }, shards: { C: "3", X: 4 }, equipped: { front: "tfc1", back: "tbc9", bg: "tfc1" }, pulls: { k: { at: 1, ids: ["tfc1", "bad"] } }, revision: 2, extra: 1 });
  assert.deepEqual(Object.keys(c.items), ["tfc1"]);
  assert.deepEqual(c.shards, { C: 3, UC: 0, R: 0, SR: 0 });
  assert.deepEqual(c.equipped, { front: "tfc1", back: null, bg: null, fx: null }, "only owned items of the right kind");
  assert.deepEqual(c.pulls.k.ids, ["tfc1"]);
  assert.equal(c.extra, undefined);
  const pulls = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["k" + i, { at: i, ids: [] }]));
  const kept = M.trimPulls(pulls, 30);
  assert.equal(Object.keys(kept).length, 30);
  assert.ok(kept.k39 && !kept.k0);
  assert.equal(M.KEEP_PULLS, 300);
  assert.equal(Object.keys(M.trimPulls(pulls)).length, 40);
  // The pull being written stays, even when other devices' clocks put 30 records after it.
  const skewed = { ...pulls, now: { at: -5, ids: [] } };
  const mine = M.trimPulls(skewed, 30, "now");
  assert.equal(Object.keys(mine).length, 30);
  assert.ok(mine.now);
  assert.deepEqual([0, 599999, 600000, 3600000, 10800000, 18000000, 36000000].map(M.level), [0, 0, 1, 2, 3, 4, 5]);
  assert.equal(M.setOf("tfu4", "tbu4"), "UC");
  assert.equal(M.setOf("tfu4", "tbu5"), null);
  assert.equal(M.setOf("tfu4", "tbc4"), null);
  assert.equal(M.COST[1], 100);
  assert.equal(M.COST[10], 1000);
});

test("a word's time written as a map by the old bug is read as the number inside it (10.309)", () => {
  const c = M.clean({ items: { tfc0: { at: 1, ms: { _methodName: "FieldValue.increment", Pa: 180000 } }, tfc1: { at: 1, ms: 5000 }, tfc2: { at: 1, ms: null } } });
  assert.equal(c.items.tfc0.ms, 180000);
  assert.equal(c.items.tfc1.ms, 5000);
  assert.equal(c.items.tfc2.ms, 0);
});

test("sets ever worn are kept by key (10.311)", () => {
  assert.equal(M.setKey("tfu4", "tbu4"), "u4");
  assert.equal(M.setKey("tfs2", "tbs2"), "s2");
  assert.equal(M.setKey("tfu4", "tbu5"), null);
  const c = M.clean({ sets: { u4: 123, s2: "456", "bad.key": 1, c9: 0 } });
  assert.deepEqual(c.sets, { u4: 123, s2: 456 });
  assert.deepEqual(M.clean(null).sets, {});
});
