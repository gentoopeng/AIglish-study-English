const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../sugoroku-model.js");
const C = require("../casino-model.js");

const seq = (values) => {
  let i = 0;
  return (n) => values[i++ % values.length] % n;
};
// mulberry32: small and evenly spread.
const rng = (seed) => (n) => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
};
const at = (kind, from = 1) => {
  for (let i = from; i < S.SIZE; i++) if (S.kindAt(i) === kind) return i;
};
// A ball draws random(99) + 1, so drawing number n takes the value n − 1.
const draw = (n) => n - 1;
const closedOn = (card) => card.cells.find((n, i) => !card.owners[i]);
// The same card with cell `i` already opened by ben (a ball on its number pays missPay).
const withOpen = (card, i = 0) => ({ ...card, owners: card.owners.map((o, k) => (k === i ? "ben" : o)) });

test("the board, card and wheels have the agreed shape", () => {
  assert.equal(S.SIZE, 100);
  assert.equal(S.kindAt(0), "start");
  // One super accident square; ヘルモード turns normal / accident / event round (START and the super square stay).
  assert.equal(Array.from({ length: S.SIZE }, (_, i) => S.kindAt(i)).filter((k) => k === "super").length, 1);
  // 10.262: START, roulette 30, ★ 5, accident 14, !! 1, blue 28, red 20, back to START 1; ヘルモード is gone.
  const count = (k) => Array.from({ length: S.SIZE }, (_, i) => S.kindAt(i)).filter((x) => x === k).length;
  assert.deepEqual(["start", "normal", "event", "accident", "super", "blue", "red", "home"].map(count), [1, 30, 5, 14, 1, 28, 20, 1]);
  assert.equal(S.kindNow(S.SIZE - 1, 5), S.kindAt(S.SIZE - 1));
  const card = S.newCard(rng(1));
  assert.ok(S.validCard(card));
  // Two 7×7 cards (98 numbers), no free cell; the 99th number is the special one, on neither card.
  assert.equal(card.cells.length, 98);
  assert.equal(card.owners.length, 98);
  assert.equal(new Set(card.cells).size, 98);
  assert.ok(card.cells.every((n) => n >= 1 && n <= 99));
  assert.ok(card.special >= 1 && card.special <= 99 && !card.cells.includes(card.special));
  assert.equal(S.LINES.length, 32);
  assert.ok(S.LINES.every((line) => line.length === 7));
  // A card from before the second card is not valid.
  assert.equal(S.validCard({ cells: Array.from({ length: 49 }, (_, i) => i + 1), owners: Array(49).fill("") }), false);
  for (const cost of S.RULES.costs) {
    const values = new Set(S.RULES.normal[cost].map((x) => x.x));
    assert.equal(S.RULES.accident.filter((x) => x.take === 0).length, 1, "one SAFE on the accident wheel");
    // No plain slot takes or gives more than 2 times the bet (200); the 確変 wheel holds the biggest multiples and the ball runs.
    // 10.270: no minus, ×0 or ×1 slots of their own (×1 only with an item); each item twice, with ×1 and with ×2; 連打 twice.
    assert.ok(S.RULES.normal[cost].every((slot) => slot.x >= 0.5 && slot.x <= 2 || (slot.x === 0 && (slot.ball || slot.game || slot.event))), "no minus or ×0 slot");
    assert.ok(!S.RULES.normal[cost].some((slot) => slot.x === 1 && !slot.give), "×1 only with an item");
    for (const x of [2, 1.5, 0.5]) assert.ok(values.has(x), cost + " has ×" + x);
    assert.equal(S.RULES.normal[cost].filter((slot) => slot.item).length, 0, "no item wheel");
    assert.deepEqual(S.RULES.normal[cost].filter((slot) => slot.give).map((slot) => slot.give + slot.x).sort(), ["dice21", "dice22", "dice31", "dice32", "exact1", "exact2", "guard1", "guard2", "x21", "x22"]);
    assert.equal(S.RULES.normal[cost].filter((slot) => slot.game === "rush").length, 2);
    // Some of what is on the wheel really pays the bet back or more (not only the hidden bonus slot).
    assert.ok(S.RULES.normal[cost].filter((slot) => !slot.kakuhen && slot.x >= 1).length >= 3, "a few slots pay ×1 or more");
    assert.equal(S.RULES.normal[cost].filter((slot) => slot.kakuhen).length, 1);
    for (const x of [4, 10, 20]) assert.ok(S.RULES.kakuhen.some((slot) => slot.x === x), "確変 has ×" + x);
    assert.ok(S.RULES.kakuhen.some((slot) => slot.balls === 4), "確変 has a ball run");
    // (10.262: no blackjack on the normal wheel)
    assert.deepEqual(S.RULES.normal[cost].filter((x) => x.event).map((x) => x.event).sort(), ["chinchiro", "chinchiro", "dice", "dice"]);
    const w = S.RULES.normal[cost];
    assert.ok(w.every((slot, i) => JSON.stringify(slot) !== JSON.stringify(w[(i + 1) % w.length])), cost + " is spread");
  }
  // One bet: 100.
  assert.deepEqual(S.RULES.costs, [100]);
  // After a line, two roulettes. The prize roulette (shared): 10 slots, 1 to 10 times the bingo prize (5 of them ×1).
  const prizeWheel = S.RULES.wheels.prize;
  assert.equal(prizeWheel.length, 10);
  assert.deepEqual(prizeWheel.map((x) => x.x).sort((a, b) => a - b), [1, 1, 1, 1, 1, 2, 2, 3, 5, 10]);
  assert.ok(prizeWheel.filter((x) => x.x === 1).length > prizeWheel.filter((x) => x.x === 10).length, "the small multiples come up more");
  // The bonus roulette (the finisher's alone): 10 slots – the JACKPOT, the super chance, and multiples of the bet
  // (10.270: no ハズレ and no mini games; still 10 slots, so the JACKPOT stays 1 in 10).
  const bingo = S.RULES.wheels.bingo;
  assert.equal(bingo.length, 10);
  assert.deepEqual(bingo.filter((x) => x.x).map((x) => x.x).sort((a, b) => a - b), [10, 10, 15, 15, 20, 20, 30, 50]);
  assert.equal(bingo.filter((x) => x.game || x.miss).length, 0);
  assert.equal(bingo.filter((x) => x.jackpot === "jp").length, 1, "one JACKPOT slot");
  assert.equal(bingo.filter((x) => x.next === "sjp").length, 1);
  assert.equal(S.RULES.wheelShare, 0, "the bonus roulette is not shared");
  // The super chance: the super jackpot twice, the jackpot, the bigger tapping game, back.
  const sjp = S.RULES.wheels.sjp;
  assert.equal(sjp.length, 5);
  assert.equal(sjp.filter((x) => x.jackpot === "sjp").length, 1);
  assert.equal(sjp.filter((x) => x.miss || x.game).length, 0);
  assert.equal(sjp.filter((x) => x.jackpot === "jp").length, 1);
  assert.deepEqual(sjp.filter((x) => x.x).map((x) => x.x), [20, 30]);
  assert.equal(sjp.filter((x) => x.back).length, 1);
  // The special number has its own wheel: multiples of the bet, or three more balls; no jackpot.
  const special = S.RULES.wheels.special;
  assert.ok(special.length >= 8 && special.every((x) => x.x > 0 || x.balls === 6));
  assert.ok(!special.some((x) => x.jackpot));
  // The whole prize goes to the balls on the line; half of the wheel's multiple does.
  assert.deepEqual([S.RULES.bingoPrize, S.RULES.prizeShare, S.RULES.wheelShare], [7, 1, 0], "the prize is 7 × the bet, 100 for each of the 7 balls (times the prize roulette); the bonus roulette is not shared");
  // An old save (with its own card) keeps its place and counts.
  const old = { v: 2, pos: 7, card: [], marks: [], lines: [], stake: 30, laps: 1, rolls: 5, bet: 50, won: 20, balls: 1, cards: 0, bingos: 0, pending: null };
  assert.ok(S.valid(old));
  assert.deepEqual(S.upgrade(old), { ...S.newState(), pos: 7, stake: 30, laps: 1, rolls: 5, bet: 50, won: 20, balls: 1, rev: 5 });
});

test("a ball on the shared card opens it in the player's name; every ball pays the bet (10.262), and the gauge", () => {
  const card = S.newCard(seq([0])),
    s = { ...S.newState(), pos: at("normal") - 1 };
  const ballAt = S.RULES.normal[100].findIndex((x) => x.ball),
    hitNo = closedOn(card);
  const hit = S.roll(s, card, 100, seq([0, ballAt, draw(hitNo)]), "amy");
  assert.deepEqual(hit.events.find((e) => e.t === "ball"), { t: "ball", number: hitNo, cell: card.cells.indexOf(hitNo), owner: "amy", amount: 100, gauge: 0 });
  assert.equal(hit.card.owners[card.cells.indexOf(hitNo)], "amy");
  assert.equal(hit.gain, 100);
  // The card passed in is left as it was.
  assert.equal(card.owners[card.cells.indexOf(hitNo)], "");
  // Every number but the special one is on a card: each of 98 balls finds its cell.
  for (let n = 1; n <= 99; n++) if (n !== card.special) assert.ok(card.cells.includes(n), "number " + n);
  // Someone else's ball already there: the number pays the bet too, and fills the gauge by 1.
  const taken = S.roll(s, hit.card, 100, seq([0, ballAt, draw(hitNo)]), "ben");
  assert.equal(taken.events.find((e) => e.t === "ball").miss, true);
  assert.equal(taken.gain, 100);
  assert.equal(taken.state.gauge, 1);
  assert.deepEqual(taken.card, hit.card);
  // A full gauge: the next ball is drawn from the closed numbers (here the first closed one), and the gauge empties.
  const full = S.roll({ ...s, gauge: S.RULES.gaugeMax }, hit.card, 100, seq([0, ballAt, 0]), "ben");
  const sure = full.events.find((e) => e.t === "ball");
  assert.equal(sure.sure, true);
  assert.equal(sure.number, hit.card.cells.find((n, i) => !hit.card.owners[i]));
  assert.equal(full.state.gauge, 0);
  assert.throws(() => S.roll(s, card, 75, seq([0])));
});

test("the special number spins the special wheel: a multiple of the bet, or three more balls", () => {
  const card = S.newCard(seq([0])),
    s = { ...S.newState(), pos: at("normal") - 1 },
    ballAt = S.RULES.normal[100].findIndex((x) => x.ball),
    wheel = S.RULES.wheels.special;
  const ten = wheel.findIndex((x) => x.x === 10);
  const out = S.roll(s, card, 100, seq([0, ballAt, draw(card.special), ten]), "amy");
  assert.deepEqual(out.events.find((e) => e.t === "ball"), { t: "ball", number: card.special, cell: -1, special: true, amount: 100 });
  const spin = out.events.find((e) => e.t === "wheel" && e.wheel === "special");
  assert.equal(spin.amount, 1000);
  assert.equal(out.gain, 1100);
  assert.deepEqual(out.card, card, "the special number opens no cell");
  // Six more balls: each is an ordinary ball (here six numbers on the card, each opens its cell).
  const run = wheel.findIndex((x) => x.balls === 6),
    nums = card.cells.slice(0, 6);
  const three = S.roll(s, card, 100, seq([0, ballAt, draw(card.special), run, ...nums.map(draw)]), "amy");
  assert.equal(three.events.filter((e) => e.t === "ball").length, 7);
  assert.deepEqual(three.card.owners.slice(0, 6), Array(6).fill("amy"));
  assert.equal(three.state.balls, 7);
});

test("a line pays on the player's own stake, then its balls are cleared (the numbers stay)", () => {
  const base = S.newCard(seq([0])),
    last = S.LINES[0][6],
    // ben's balls on the top row and the last column, all but their shared corner.
    lineCells = new Set([...S.LINES[0], ...S.LINES[13]]),
    card = { ...base, owners: base.owners.map((o, i) => (lineCells.has(i) && i !== last ? "ben" : "")) },
    s = { ...S.newState(), pos: at("normal") - 1, stake: 400 };
  const ballAt = S.RULES.normal[100].findIndex((x) => x.ball),
    two = S.RULES.wheels.prize.findIndex((x) => x.x === 2),
    ten = S.RULES.wheels.bingo.findIndex((x) => x.x === 10);
  const out = S.roll(s, card, 100, seq([0, ballAt, draw(card.cells[last]), two, ten, 0]), "amy");
  const line = out.events.find((e) => e.t === "line");
  assert.deepEqual(line.lines, [0, 13]);
  assert.equal(line.count, 2);
  assert.equal(line.solo, false);
  // n lines at once: (n + 1)× – on the prize roulette only.
  assert.equal(line.mult, line.count + 1);
  // The prize roulette stopped on ×2: 2 × 700 × 3 = 4,200, all of it shared by the 13 balls on the two lines:
  // ben's 12 parts wait on the card for him, amy keeps the rest.
  const prizeBen = Math.floor((4200 * S.RULES.prizeShare * 12) / 13);
  const roulette = out.events.find((e) => e.t === "wheel" && e.wheel === "prize");
  assert.equal(roulette.slots[roulette.index].x, 2);
  const prize = out.events.find((e) => e.t === "prize");
  assert.equal(prize.total, 700 * 2 * line.mult);
  assert.deepEqual(prize.shares, { ben: prizeBen });
  assert.equal(prize.amount, 4200 - prizeBen);
  assert.equal(roulette.amount, prize.amount);
  // The bonus roulette on ×10: the bet × 10 for the finisher alone – no line bonus, nothing shared.
  const spin = out.events.find((e) => e.t === "wheel" && e.wheel === "bingo");
  assert.equal(spin.amount, 1000);
  assert.equal(spin.total, 1000);
  assert.deepEqual(spin.shares, {});
  assert.deepEqual(out.card.owed, { ben: prizeBen });
  assert.equal(out.gain, 4200 - prizeBen + 1000 + 100); // (+ the ball's own 100, 10.262)
  // ben takes his part when he next plays, once.
  const got = S.collect(out.card, "ben");
  assert.equal(got.amount, prizeBen);
  assert.deepEqual(got.card.owed, {});
  assert.equal(S.collect(got.card, "ben").amount, 0);
  assert.equal(out.state.stake, 0);
  assert.equal(out.state.bingos, line.count);
  // Every cell of the finished lines is closed again, with the same number.
  const reset = out.events.find((e) => e.t === "reset");
  assert.deepEqual(reset.cells.slice().sort((a, b) => a - b), line.cells.slice().sort((a, b) => a - b));
  for (const c of line.cells) {
    assert.equal(out.card.owners[c], "");
    assert.equal(out.card.cells[c], card.cells[c]);
  }
  assert.ok(S.validCard(out.card));
  // Two lines at once also opened nothing else.
  assert.ok(out.card.owners.every((o) => o === ""));
});

// "ボール1個につき100×倍": at ×2 each ball of a single line gets 200.
test("the prize roulette pays each ball of the line its bet times the number", () => {
  const base = S.newCard(seq([0])),
    row = S.LINES[4],
    card = { ...base, owners: base.owners.map((o, i) => (row.slice(0, 6).includes(i) ? "ben" : o)) },
    s = { ...S.newState(), pos: at("normal") - 1, stake: 900 };
  const ballAt = S.RULES.normal[100].findIndex((x) => x.ball);
  for (const x of [1, 2, 3, 5, 10]) {
    const at5 = S.RULES.wheels.prize.findIndex((w) => w.x === x),
      out = S.roll(s, card, 100, seq([0, ballAt, draw(card.cells[row[6]]), at5, 0, 0]), "amy");
    const prize = out.events.find((e) => e.t === "prize");
    assert.equal(prize.total, 700 * x, "x" + x);
    // ben's 6 balls get 100 × x each, amy's one ball too.
    assert.deepEqual(prize.shares, { ben: 600 * x });
    assert.equal(prize.amount, 100 * x);
  }
});

test("the prize roulette's number times the line bonuses is capped at prizeCap", () => {
  assert.equal(S.RULES.prizeCap, 30, "7 × 30 × 100 = 21,000 at most");
  const base = S.newCard(seq([0])),
    row = S.LINES[4],
    card = { ...base, owners: base.owners.map((o, i) => (row.slice(0, 6).includes(i) ? "ben" : o)) },
    s = { ...S.newState(), pos: at("normal") - 1, stake: 900 };
  const ballAt = S.RULES.normal[100].findIndex((x) => x.ball),
    at10 = S.RULES.wheels.prize.findIndex((w) => w.x === 10),
    keep = S.RULES.prizeCap;
  try {
    S.RULES.prizeCap = 4;
    const out = S.roll(s, card, 100, seq([0, ballAt, draw(card.cells[row[6]]), at10, 0, 0]), "amy");
    const prize = out.events.find((e) => e.t === "prize");
    assert.equal(prize.total, 700 * 4);
    assert.deepEqual(prize.shares, { ben: 600 * 4 });
    assert.equal(out.events.find((e) => e.t === "wheel" && e.wheel === "prize").mult, 0.4);
  } finally {
    S.RULES.prizeCap = keep;
  }
});

test("a line of only the player's own balls pays the solo bonus", () => {
  const base = S.newCard(seq([0])),
    row = S.LINES[4],
    card = { ...base, owners: base.owners.map((o, i) => (row.slice(0, 6).includes(i) ? "amy" : o)) },
    s = { ...S.newState(), pos: at("normal") - 1, stake: 900 };
  const ballAt = S.RULES.normal[100].findIndex((x) => x.ball),
    three = S.RULES.wheels.prize.findIndex((x) => x.x === 3),
    fifteen = S.RULES.wheels.bingo.findIndex((x) => x.x === 30);
  const out = S.roll(s, card, 100, seq([0, ballAt, draw(card.cells[row[6]]), three, fifteen, 0]), "amy");
  const line = out.events.find((e) => e.t === "line");
  assert.equal(line.count, 1);
  assert.equal(line.solo, true);
  assert.equal(line.mult, S.RULES.soloBonus);
  // The line bonus is on the prize roulette (×3 here: 2,100, then × 1.1), not on the bonus roulette (×30 stays 3,000).
  assert.equal(out.events.find((e) => e.t === "prize").amount, Math.round(2100 * S.RULES.soloBonus));
  assert.equal(out.events.find((e) => e.t === "wheel" && e.wheel === "bingo").amount, 3000);
});

test("passing START lays the squares out again and spins how many balls come (1–5) (10.262)", () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const card = S.newCard(rng(seed)),
      s = { ...S.newState(), pos: S.SIZE - 1 };
    const out = S.roll(s, card, 100, rng(seed));
    const lap = out.events.find((e) => e.t === "lap"),
      spin = out.events.find((e) => e.t === "wheel" && e.wheel === "lapballs");
    assert.ok(S.validLayout(lap.layout), "a full layout");
    assert.equal(out.state.layout, lap.layout);
    assert.equal(out.state.laps, 1);
    const n = spin.slots[spin.index];
    assert.ok(n >= 1 && n <= 5);
    // The balls of the lap come right after the wheel (before the square is landed on).
    const at = out.events.indexOf(spin),
      landAt = out.events.findIndex((e) => e.t === "land");
    assert.ok(out.events.slice(at + 1, landAt).filter((e) => e.t === "ball").length >= n);
    // The square is read on the new layout.
    assert.equal(out.events[landAt].kind, S.kindAt(out.state.pos, out.state));
  }
  // The ball wheel: 1 most often, 5 the least.
  const w = S.RULES.lapBalls, c = (k) => w.filter((x) => x === k).length;
  assert.ok(c(1) > c(2) && c(2) > c(3) && c(3) >= c(4) && c(4) >= c(5) && c(5) >= 1);
  // A layout always has the agreed counts; a bad one is not used.
  assert.equal(S.validLayout("S" + "n".repeat(99)), false);
  assert.equal(S.layoutOf({ layout: "bad" }), S.RULES.board);
  // Back to START is not a lap: no balls, the layout stays.
  const home = S.RULES.board.indexOf("H");
  const back = S.roll({ ...S.newState(), pos: home - 1 }, S.newCard(rng(1)), 100, seq([0]));
  assert.deepEqual([back.state.pos, back.state.laps, back.events.some((e) => e.t === "ball"), back.state.layout], [0, 0, false, undefined]);
  assert.ok(back.events.some((e) => e.t === "back" && e.home));
});

test("an event square waits for its game; win, push and loss pay as agreed", () => {
  const card = S.newCard(seq([0])),
    s = { ...S.newState(), pos: at("event") - 1 };
  // (10.265: the event wheel's first slot is STOP five times in a row, a mini game; the second is the dice game)
  const stop5 = S.roll(s, card, 100, seq([0, 0]));
  assert.deepEqual(S.RULES.events, ["stop5", "dice", "chinchiro", "ball"]);
  assert.equal(stop5.state.pending, null);
  assert.deepEqual(stop5.state.bonus, [{ game: "stop", mult: 1, bet: 100, level: 5 }]);
  assert.deepEqual(stop5.events.find((e) => e.t === "bonus"), { t: "bonus", game: "stop", mult: 1, level: 5 });
  assert.deepEqual([S.settleBonus(stop5.state, "clear").gain, S.settleBonus(stop5.state, "miss").gain], [1000, 0]);
  const out = S.roll(s, card, 100, seq([0, 1]));
  assert.deepEqual(out.state.pending, { game: "dice", bet: 100 });
  assert.equal(out.gain, 0);
  assert.throws(() => S.roll(out.state, card, 100, seq([0])));
  const win = S.settle(out.state, card, 1, seq([draw(closedOn(card))]), "amy");
  assert.equal(S.revOf(win.state), S.revOf(out.state) + 1, "a settled game is a newer save");
  assert.equal(win.gain, 200 + 100); // (+ the ball's 100, 10.262)
  assert.equal(win.state.pending, null);
  assert.equal(win.events.filter((e) => e.t === "ball").length, 1);
  assert.equal(S.settle(out.state, withOpen(card), 1, seq([draw(card.cells[0])])).gain, 200 + 100);
  assert.equal(S.settle(out.state, card, 1.5, seq([0])).events[0].amount, 250);
  assert.equal(S.settle(out.state, card, 0, seq([0])).gain, 100);
  // A loss costs what the game loses, as at the casino: ×1 takes the bet (nothing comes back), ×2 (a double, a
  // ヒフミ) takes the bet and as much again (−100 comes back), a parent's ゾロ目 ×3 takes three times the bet.
  const lose1 = S.settle(out.state, card, -1, seq([0])),
    lose = S.settle(out.state, card, -2, seq([0])),
    lose3 = S.settle(out.state, card, -3, seq([0]));
  assert.deepEqual([lose1.gain, lose.gain, lose3.gain], [0, -100, -200]);
  assert.deepEqual([lose1.events[0].net, lose.events[0].net, lose3.events[0].net], [-100, -200, -300], "the result says what was lost in all, the bet included");
  assert.equal(S.settle(out.state, card, 1, seq([draw(closedOn(card))]), "amy").events[0].net, 100);
  assert.ok(!lose.events.some((e) => e.t === "ball"));
  // A plain game (a normal square's) loses the same.
  assert.equal(S.settle({ ...out.state, pending: { ...out.state.pending, plain: true } }, card, -2, seq([0])).gain, -100);
  const sure = S.roll(s, card, 100, seq([0, 3, draw(closedOn(card))]));
  assert.equal(sure.state.pending, null);
  assert.equal(sure.events.find((e) => e.t === "sure").amount, 100);
  assert.ok(sure.events.some((e) => e.t === "ball"));
});

test("an accident takes up to twice the bet, or sends the piece back three squares or to START", () => {
  const card = S.newCard(seq([0])),
    square = at("accident", 5), // (far enough from START to go back three)
    s = { ...S.newState(), pos: square - 1 };
  const take = S.RULES.accident.findIndex((x) => x.take === 2),
    back = S.RULES.accident.findIndex((x) => x.start);
  assert.equal(S.roll(s, card, 100, seq([0, take])).gain, -200);
  const home = S.roll(s, card, 100, seq([0, back]));
  assert.equal(home.state.pos, 0);
  const three = S.roll(s, card, 100, seq([0, S.RULES.accident.findIndex((x) => x.back === 3)]));
  assert.equal(three.state.pos, square - 3);
});

// A card one ball short of a line of ben's, and the draws for a roll that completes it.
function lineReady(after) {
  const base = S.newCard(seq([0])),
    row = S.LINES[0],
    card = { ...base, owners: base.owners.map((o, i) => (row.slice(0, 6).includes(i) ? "ben" : o)) },
    s = { ...S.newState(), pos: at("normal") - 1 };
  return S.roll(s, card, 100, seq([0, S.RULES.normal[100].findIndex((x) => x.ball), draw(card.cells[row[6]]), S.RULES.wheels.prize.findIndex((x) => x.x === 1), ...after]), "amy");
}
const slot = (wheel, test) => S.RULES.wheels[wheel].findIndex(test);

test("the jackpot is a slot of the bingo wheel, the super chance leads to its own wheel and back", () => {
  const jp = lineReady([slot("bingo", (x) => x.jackpot === "jp")]);
  assert.deepEqual(jp.events.find((e) => e.t === "jackpot"), { t: "jackpot", kind: "jp" });
  // amy's part of the prize (700): all of it is shared by the 7 balls (100 each), ben's 6 parts wait on the card.
  const ben = Math.floor((700 * S.RULES.prizeShare * 6) / 7);
  assert.equal(jp.gain, 700 - ben + 100); // (+ the ball's 100, 10.262)
  // The jackpot waits in the state until the screen pays it.
  assert.deepEqual(jp.state.jpWait, ["jp"]);
  assert.equal(jp.state.jps, 1);
  const sjp = lineReady([slot("bingo", (x) => x.next), slot("sjp", (x) => x.jackpot === "sjp")]);
  assert.deepEqual(sjp.events.filter((e) => e.t === "wheel").map((e) => e.wheel), ["normal", "prize", "bingo", "sjp"]);
  assert.deepEqual(sjp.events.find((e) => e.t === "jackpot"), { t: "jackpot", kind: "sjp" });
  // Back: the bonus roulette again, here landing on × 10.
  const back = lineReady([slot("bingo", (x) => x.next), slot("sjp", (x) => x.back), slot("bingo", (x) => x.x === 10)]);
  assert.deepEqual(back.events.filter((e) => e.t === "wheel").map((e) => e.wheel), ["normal", "prize", "bingo", "sjp", "bingo"]);
  // × 10 = 1,000, all of it the finisher's.
  assert.equal(back.gain, 700 - ben + 1000 + 100);
  assert.deepEqual(sjp.state.jpWait, ["sjp"]);
});

test("a mini game waits in state.bonus, blocks rolling and pays its score, at least 10 times the bet even when left", () => {
  // (10.270: the bingo wheels have no mini games; one kept in a save from before is still played and paid.)
  const out = { state: { ...S.newState(), bonus: [{ game: "timer", mult: 2, bet: 100 }] }, card: S.newCard(seq([0])) };
  // The bonus roulette's mini game scores bingoGameBoost (2) times its points, and pays at least bingoGameMin (10) × the bet.
  assert.equal(S.RULES.bingoGameBoost, 2);
  assert.equal(S.RULES.bingoGameMin, 10);
  assert.deepEqual(out.state.bonus, [{ game: "timer", mult: 2, bet: 100 }]);
  assert.throws(() => S.roll(out.state, out.card, 100, seq([0])));
  assert.equal(S.settleBonus(out.state, 10).gain, 2000);
  assert.equal(S.settleBonus(out.state, 10.03).gain, 985 * 2);
  assert.equal(S.settleBonus(out.state, 10.6).gain, 1400);
  assert.equal(S.settleBonus(out.state, 11.1).gain, 1000, "1.1 s off: 450 × 2 = 900 is raised to the floor");
  assert.equal(S.settleBonus(out.state, 12.5).gain, 1000, "a miss pays the floor");
  assert.equal(S.settleBonus(out.state, null).gain, 1000, "a game left pays the floor");
  assert.deepEqual(S.settleBonus(out.state, 10).state.bonus, []);
  // A settled mini game is a newer save than the one before it (so another device's older copy does not win).
  assert.equal(S.revOf(S.settleBonus(out.state, 10).state), S.revOf(out.state) + 1);
  // The floor follows the bet; 倍がけ doubles it like any score.
  assert.equal(S.bonusGain({ game: "math", mult: 2, bet: 200 }, 0), 2000);
  assert.equal(S.bonusGain({ game: "dice", mult: 2, bet: 100, x2: true }, 0), 1000 + Math.min(1000, S.RULES.x2Cap * 100));
  // The normal squares' quick games have no floor.
  assert.equal(S.bonusGain({ game: "stop", mult: 1, bet: 100 }, 0), 0);
  assert.equal(S.bonusGain({ game: "hilo", mult: 1, bet: 100 }, 0), 0);
  assert.equal(S.gameScore("tap", 70), 700);
  assert.equal(S.gameScore("tapex", 70), 1050);
  assert.equal(S.gameScore("dice", 14), 700);
  assert.equal(S.gameScore("math", true), 500, "a game saved before the levels");
  assert.deepEqual(["easy", "normal", "hard"].map((l) => S.gameScore("math", l)), [600, 1000, 3000]);
  assert.equal(S.gameScore("math", false), 0);
  assert.equal(S.gameScore("math", false), 0);
  // 連打 of the normal wheel (10.270): the taps × its rate (no cap a person reaches, 400 against tools; 10.282).
  assert.deepEqual([S.gameScore("rush", 60, 100, 3), S.gameScore("rush", 150, 100, 5), S.gameScore("rush", 60, 200, 2), S.gameScore("rush", 60, 100, "constructor"), S.gameScore("rush", 5000, 100, 1)], [180, 750, 240, 60, 400]);
  // The sums come out whole.
  const random = rng(5);
  for (let i = 0; i < 600; i++) {
    const q = S.sum(random, ["easy", "normal", "hard"][i % 3]);
    const value = Function("return " + q.text.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-"))();
    assert.equal(value, q.answer, q.text);
    assert.ok(Number.isInteger(q.answer));
  }
  // The hard level is much harder: every sum has a product of two two-digit numbers, a three-digit number or four steps.
  for (let i = 0; i < 200; i++) {
    const q = S.sum(random, "hard");
    const nums = q.text.match(/\d+/g).map(Number);
    assert.ok(nums.length >= 4 && (nums.some((v) => v >= 100) || nums.filter((v) => v >= 10).length >= 4), q.text);
  }
});

test("played the plain way by several players on one card, every bet returns a little under what goes in (with the ガード spent on big minuses)", () => {
  const random = rng(11);
  const play = (game) => {
    if (game === "blackjack") {
      let t = C.tableDeal(["me"], { me: 1 }, random);
      while (!t.done) t = C.tableAct(t, "me", C.bjTotal(t.seats.me.hands[0].cards).total < 17 ? "hit" : "stand");
      return C.tableOutcome(t, "me").net;
    }
    if (game === "dice") return C.diceStand(C.diceStart(1, random), random).net;
    const parent = C.chinTurn(random);
    let child = C.chinStart();
    while (!child.done) child = C.chinNext(child, random, C.CHILD_THROWS);
    return C.chinSettle(parent.hand, child.hand);
  };
  for (const cost of S.RULES.costs) {
    const players = [S.newState(), S.newState(), S.newState()];
    let card = S.newCard(random),
      bet = 0,
      won = 0;
    for (let i = 0; i < 80000; i++)
      players.forEach((s, p) => {
        // A player's part of the others' lines comes in as they play.
        const part = S.collect(card, "p" + p);
        // The way the screen plays it: a ガード in the bag is spent on a big minus (4 times the bet or more, or a
        // lost bag / lost balls / ヘルモード), asked after the wheel; the same draws are used again with the choice.
        const tape = [];
        let out = S.roll(s, part.card, cost, (n) => (tape.push(random(n)), tape[tape.length - 1]), "p" + p);
        const minus = S.itemsOf(s).includes("guard") && out.events.find((e) => e.t === "minus");
        if (minus && ((minus.amount || 0) >= 4 * cost || minus.balls || minus.items || minus.hell)) {
          let at = 0;
          // (as the screen does: the same draws, then new ones once they run out — the ガード's own draw comes in between, 10.262)
          out = S.roll(s, part.card, cost, (n) => (at < tape.length ? tape[at++] : random(n)) % n, "p" + p, { guard: true });
        }
        card = out.card;
        let gain = out.gain + part.amount;
        if (out.state.pending) {
          const end = S.settle(out.state, card, play(out.state.pending.game), random, "p" + p);
          card = end.card;
          gain += end.gain;
          out = end;
        }
        // Mini games played fairly well: 0.05 s off, 70 taps, a 3, the sum right, the light in the
        // silver, the card guessed.
        let state = out.state;
        while (state.bonus.length) {
          const game = state.bonus[0].game;
          const end = S.settleBonus(state, { timer: 10.05, tap: 70, tapex: 70, dice: 10, math: true, stop: "good", hilo: "win", rush: 60 }[game]);
          state = end.state;
          gain += end.gain;
        }
        players[p] = state;
        bet += cost;
        won += gain;
      });
    assert.ok(S.validCard(card));
    const rate = won / bet;
    // Without the jackpots (paid from the casino's shared pots on top) and with the ハイ＆ロー always "win" (the card is
    // really guessed right about 7 times in 10, plus the 10× on the same number): under what goes in. 10.270: about 0.83
    // (no minus on the roulette squares, blue from +200, red −100〜250, 連打 at 60 taps; 0.58 in 10.263; the jackpots come
    // on top).
    if (process.env.SG_RATE) console.log("rate", cost, rate.toFixed(3));
    assert.ok(rate > 0.72 && rate < 0.94, cost + ": " + rate);
  }
});

// The ふつうのマス roulette on its own (10.270, owner's request): no minus, ×0 or ×1 slots, an item on ten slots (with ×1
// or ×2), 連打: about 1.8 times the bet. The whole game is kept under 1 by the − squares (−100〜250), the ! squares and
// the accidents (see "played the plain way by several players"). The slots that start something are counted at what they
// are worth: a ball 1.6, STOP (its level drawn, cleared 80 / 55 / 15 in 100) about 1.1, 連打 1.8 (60 taps × 3), the card
// games 1.3 (a 65% win rate), a 確変 slot 2.5, an item about 1 besides its ×.
test("the ふつうのマス roulette pays back about 1.8 on its own (10.270)", () => {
  const g = S.RULES.games.stop,
    stop = g.levels[1] * 0.7 * 0.8 + g.levels[2] * 0.25 * 0.55 + g.levels[5] * 0.05 * 0.15;
  const worth = { ball: 1.6, stop, rush: 1.8, dice: 1.3, chinchiro: 1.3, kakuhen: 2.5, item: 1 };
  const wheel = S.RULES.normal[100];
  const ev = wheel.reduce((n, slot) => n + (slot.kakuhen ? worth.kakuhen : slot.give ? slot.x + worth.item : slot.ball ? worth.ball : slot.game ? worth[slot.game] : slot.event ? worth[slot.event] : slot.x), 0) / wheel.length;
  assert.ok(ev > 1.6 && ev < 2.0, "wheel pays back " + ev.toFixed(3));
});

// まとめて振る: a batch roll goes on while mini games wait, and an event game it meets is queued, not started.
test("a batch roll: mini games waiting do not stop it, the event game goes to the queue", () => {
  const card = S.newCard(seq([0]));
  const onEvent = { ...S.newState(), pos: at("event") - 1 };
  // The ★ square, the event wheel on the dice game (index 1).
  const queued = S.roll(onEvent, card, 100, seq([0, 1]), "amy", { batch: true });
  assert.equal(queued.state.pending, null, "nothing on the screen");
  assert.deepEqual(queued.state.queue, [{ game: "dice", bet: 100 }]);
  assert.equal(queued.events.find((e) => e.t === "game").queued, true);
  // A second one joins the first (in turn).
  const again = S.roll({ ...queued.state, pos: at("event") - 1 }, card, 100, seq([0, 2]), "amy", { batch: true });
  assert.deepEqual(again.state.queue.map((g) => g.game), ["dice", "chinchiro"]);
  // A mini game waiting does not stop a batch roll, but it stops a roll that is not part of one.
  // (10.270: no ×0 slot; the ×0.5 one is the quiet one)
  const zero = S.RULES.normal[100].findIndex((x) => x.x === 0.5);
  const withBonus = { ...S.newState(), pos: at("normal") - 1, bonus: [{ game: "timer", mult: 1, bet: 100 }] };
  assert.equal(S.roll(withBonus, card, 100, seq([0, zero]), "amy", { batch: true }).state.bonus.length, 1);
  assert.throws(() => S.roll(withBonus, card, 100, seq([0, zero]), "amy"), /a game is waiting/);
  // The queue stops a roll that is not part of a batch (the games are played first), and a game on the screen stops both.
  assert.throws(() => S.roll(queued.state, card, 100, seq([0, zero]), "amy"), /a game is waiting/);
  assert.throws(() => S.roll({ ...S.newState(), pending: { game: "dice", bet: 100 } }, card, 100, seq([0, zero]), "amy", { batch: true }), /a game is waiting/);
  // Normal rolls still start the game at once.
  const plain = S.roll(onEvent, card, 100, seq([0, 1]), "amy");
  assert.deepEqual(plain.state.pending, { game: "dice", bet: 100 });
  assert.deepEqual(plain.state.queue, []);
});

test("the queued games come out in order, one at a time, and settle on their own bet", () => {
  const card = S.newCard(seq([0]));
  const state = { ...S.newState(), queue: [{ game: "dice", bet: 100 }, { game: "chinchiro", bet: 100, plain: true }] };
  const first = S.nextQueued(state);
  assert.deepEqual(first.pending, { game: "dice", bet: 100 });
  assert.deepEqual(first.queue, [{ game: "chinchiro", bet: 100, plain: true }]);
  assert.ok(S.revOf(first) > S.revOf(state), "a move, so it is saved to the cloud");
  assert.throws(() => S.nextQueued(first), /nothing queued/, "not while one is on the screen");
  assert.throws(() => S.nextQueued(S.newState()), /nothing queued/);
  // Settled as any other: the bet is kept (a loss of ×2 pays back −1 × the bet).
  const lost = S.settle(first, card, -2, seq([0]), "amy");
  assert.equal(lost.gain, -100);
  assert.equal(lost.state.pending, null);
  assert.equal(lost.state.queue.length, 1, "the next one waits");
});

test("a queue read back is cleaned: known games with a whole bet, nothing else", () => {
  const dirty = { ...S.newState(), queue: [{ game: "dice", bet: 100.7, plain: true }, { game: "poker", bet: 100 }, { game: "dice", bet: -5 }, null, { game: "chinchiro", bet: 1e9 }, { game: "blackjack", bet: 50, x2: true, extra: 1 }] };
  assert.deepEqual(S.upgrade(dirty).queue, [{ game: "dice", bet: 100, plain: true }, { game: "blackjack", bet: 50, x2: true }]);
  assert.deepEqual(S.upgrade({ ...S.newState(), queue: "bad" }).queue, []);
  assert.deepEqual(S.upgrade({ ...S.newState() }).queue, []);
});

test("the most taps in one 連打 is kept for the ranking: real taps only, never past the rules' own bound (10.282)", () => {
  const at = (game, done, taps = 0) => S.settleBonus({ ...S.newState(), taps, bonus: [{ game, mult: 1, bet: 100, ...(game === "rush" ? { rate: 2 } : {}) }] }, done).state.taps;
  assert.equal(S.newState().taps, 0);
  assert.equal(at("rush", 130), 130);
  assert.equal(at("tap", 90, 120), 120, "a lower count keeps the best");
  assert.equal(at("tapex", 150, 120), 150);
  assert.equal(at("rush", 99999), 400);
  assert.equal(at("rush", null, 50), 50, "a game left changes nothing");
  assert.equal(at("timer", 10, 50), 50, "not a 連打");
  assert.equal(S.upgrade({ ...S.newState(), taps: 1e9 }).taps, 400);
  assert.equal(S.upgrade({ ...S.newState(), taps: -3 }).taps, 0);
  assert.equal(S.upgrade({ v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0 }).taps, 0, "a save from before");
});

test("tapping counts up to the cap, and odd mini-game results score nothing", () => {
  assert.equal(S.gameScore("tap", 80), 800);
  assert.equal(S.gameScore("tap", 5000), S.RULES.games.tap.max * 10);
  assert.equal(S.gameScore("tapex", 1e9), S.RULES.games.tapex.max * 15);
  assert.equal(S.gameScore("dice", 99), 900);
  assert.equal(S.gameScore("timer", "x"), 0);
  assert.equal(S.gameScore("timer", Infinity), 0);
});

test("a shared card read back is checked before it is used", () => {
  const card = S.newCard(seq([0]));
  assert.equal(S.validCard(card), true);
  assert.equal(S.validCard({ ...card, owed: { ben: 30 } }), true);
  const bad = [
    { ...card, cells: card.cells.map((n, i) => (i === 3 ? 100 : n)) },
    { ...card, cells: card.cells.map((n, i) => (i === 3 ? 2.5 : n)) },
    { ...card, cells: card.cells.map((n, i) => (i === 3 ? card.cells[4] : n)) },
    { ...card, cells: card.cells.slice(0, 49), owners: card.owners.slice(0, 49) },
    { ...card, v: undefined },
    { ...card, special: card.cells[0] },
    { ...card, special: 100 },
    { ...card, owners: card.owners.map((o, i) => (i === 3 ? "x".repeat(65) : o)) },
    { ...card, owners: card.owners.slice(1) },
    { ...card, owed: { ben: -5 } },
    { ...card, owed: { ben: 1.5 } },
    { ...card, owed: [] },
  ];
  for (const c of bad) assert.equal(S.validCard(c), false);
});

test("an older save gets the new counters, and a roll records its best payout", () => {
  const old = { v: 3, pos: 4, stake: 0, laps: 0, rolls: 9, bet: 900, won: 700, balls: 2, pending: null, bonus: [] };
  const up = S.upgrade(old);
  assert.deepEqual([up.rolls, up.best, up.jps, up.sjps, up.shared, up.jpWait], [9, 0, 0, 0, 0, []]);
  assert.deepEqual(S.upgrade({ ...old, jpWait: ["jp", "nope"] }).jpWait, ["jp"]);
  const kakuhen = S.RULES.normal[100].findIndex((x) => x.kakuhen),
    ten = S.RULES.kakuhen.findIndex((x) => x.x === 20);
  const out = S.roll({ ...S.newState(), pos: at("normal") - 1 }, S.newCard(seq([0])), 100, seq([0, kakuhen, 0, ten]));
  assert.equal(out.state.best, 150 + 2000, "(10.270: the 確変 slot reads and pays ×1.5)");
});

test("a 確変 slot spins the 確変 wheel, which pays a multiple or draws a run of balls", () => {
  const kakuhen = S.RULES.normal[100].findIndex((x) => x.kakuhen),
    from = { ...S.newState(), pos: at("normal") - 1 };
  const wheels = (out) => out.events.filter((e) => e.t === "wheel").map((e) => e.wheel);
  // A multiple: ×40 pays 4,000 and draws nothing (the hidden slot starts it on a draw of 0 out of 4).
  const ten = S.RULES.kakuhen.findIndex((x) => x.x === 20);
  let out = S.roll(from, S.newCard(seq([0])), 100, seq([0, kakuhen, 0, ten]));
  assert.deepEqual(wheels(out), ["normal", "kakuhen"]);
  assert.equal(out.events.find((e) => e.wheel === "kakuhen").amount, 2000);
  assert.equal(out.gain, 150 + 2000, "(10.270: the slot's own ×1.5 and the 確変 wheel)");
  assert.equal(out.events.filter((e) => e.t === "ball").length, 0);
  // A run of four balls: four balls are drawn one after another (each pays ballPay, 10.262).
  const run = S.RULES.kakuhen.findIndex((x) => x.balls === 4),
    card = [0, 1, 2, 3].reduce((c, i) => withOpen(c, i), S.newCard(seq([0])));
  out = S.roll(from, card, 100, seq([0, kakuhen, 0, run, ...card.cells.slice(0, 4).map(draw)]));
  assert.deepEqual(wheels(out), ["normal", "kakuhen"]);
  assert.equal(out.events.filter((e) => e.t === "ball").length, 4);
  assert.equal(out.state.balls, 4);
  assert.equal(out.gain, 150 + 4 * 100 * S.RULES.ballPay, "(10.270: the slot's own ×1.5 and the four balls)");
  // The hidden slot starts the bonus only when the second draw is 0 (1 in chanceOdds); otherwise it pays its ×1.5 (10.270) and nothing else.
  out = S.roll(from, S.newCard(seq([0])), 100, seq([0, kakuhen, 1]));
  assert.deepEqual(wheels(out), ["normal"]);
  assert.equal(out.events.find((e) => e.wheel === "normal").chance, false);
  assert.equal(out.gain, 150);
  assert.equal(S.RULES.chanceOdds, 4);
});

test("the 確変 wheel keeps the normal wheel's pay: the top slots moved into it", () => {
  // Before the 確変 slots the top of the normal wheel paid ×10, ×5, ×1.5 and ×1 once in 40 each.
  const pay = S.RULES.kakuhen.reduce((n, slot) => n + (slot.x || 0), 0) / S.RULES.kakuhen.length;
  assert.ok(pay > 6 && pay < 14, "multiples on the 確変 wheel average " + pay);
  assert.equal(S.RULES.kakuhen.length, 12);
  assert.ok(S.RULES.kakuhen.every((slot, i, w) => JSON.stringify(slot) !== JSON.stringify(w[(i + 1) % w.length])), "確変 is spread");
});

test("parts of others' lines are stamped, dropped after owedDays and kept to owedMax", () => {
  const day = 864e5,
    card = { ...S.newCard(seq([0])), owed: { old: 50, kept: 20 }, owedAt: { old: 0, kept: 0 } };
  // At day 10: ann's part grows (stamped now), old and kept stay.
  const now = S.tidyOwed({ ...card, owed: { ...card.owed, ann: 30 } }, card, 10 * day);
  assert.deepEqual(now.owedAt, { ann: 10 * day, old: 0, kept: 0 });
  // At day 31 the untouched parts are past 30 days and go; ann's stays.
  const later = S.tidyOwed(structuredClone(now), now, 31 * day);
  assert.deepEqual(later.owed, { ann: 30 });
  // A part without a stamp (an older card) starts counting now.
  assert.deepEqual(S.tidyOwed({ ...card, owedAt: undefined }, card, 5).owedAt, { old: 5, kept: 5 });
  // Only the newest owedMax stay.
  const many = { ...card, owed: {}, owedAt: {} };
  for (let i = 0; i < S.RULES.owedMax + 5; i++) (many.owed["p" + i] = 1), (many.owedAt["p" + i] = i);
  const capped = S.tidyOwed(structuredClone(many), many, 1000);
  assert.equal(Object.keys(capped.owed).length, S.RULES.owedMax);
  assert.equal("p0" in capped.owed, false);
  // Collecting takes the stamp too.
  assert.deepEqual(S.collect(now, "ann").card.owedAt, { old: 0, kept: 0 });
  assert.equal(S.validCard(now), true);
  assert.equal(S.validCard({ ...now, owedAt: { ann: "x" } }), false);
});

test("the normal wheel has STOP twice (its level drawn: once, twice or five times in a row), paid in multiples of the bet (10.262)", () => {
  const w = S.RULES.normal[100];
  assert.deepEqual(w.filter((x) => x.game).map((x) => x.game).sort(), ["rush", "rush", "stop", "stop"]);
  const atGame = w.findIndex((x) => x.game === "stop");
  // The level: 0–69 once, 70–94 twice, 95–99 five times in a row.
  for (const [draw100, level] of [[0, 1], [69, 1], [70, 2], [94, 2], [95, 5], [99, 5]]) {
    const out = S.roll({ ...S.newState(), pos: 0 }, S.newCard(seq([0])), 100, seq([0, atGame, draw100]));
    assert.equal(out.gain, 0);
    assert.deepEqual(out.state.bonus, [{ game: "stop", mult: 1, bet: 100, level }]);
    assert.deepEqual(out.events.filter((e) => e.t === "bonus"), [{ t: "bonus", game: "stop", mult: 1, level }]);
    // Cleared: 125 / 200 / 1,000; a miss: nothing.
    assert.equal(S.settleBonus(out.state, "clear").gain, { 1: 125, 2: 200, 5: 1000 }[level]);
    assert.equal(S.settleBonus(out.state, "miss").gain, 0);
  }
  // A STOP left from before (perfect / good / miss) still settles as it did; 早送り pays 50.
  assert.deepEqual(["perfect", "good", "miss", "auto", "x"].map((d) => S.gameScore("stop", d)), [200, 75, 0, 50, 0]);
  assert.deepEqual(["win", "tie", "lose", "auto"].map((d) => S.gameScore("hilo", d)), [125, 1000, 0, 50]);
});

test("a normal square never takes (10.270), or starts an event game (no blackjack since 10.262)", () => {
  const w = S.RULES.normal[100],
    pos = { ...S.newState(), pos: at("normal") - 1 },
    card = S.newCard(seq([0]));
  for (let i = 0; i < w.length; i++) assert.ok(S.roll(pos, card, 100, seq([0, i, 0, 0, 0])).gain >= 0, "slot " + i);
  assert.ok(!w.some((x) => x.event === "blackjack"));
  const dice = S.roll(pos, card, 100, seq([0, w.findIndex((x) => x.event === "dice")]));
  assert.deepEqual(dice.state.pending, { game: "dice", bet: 100, plain: true });
  assert.equal(dice.gain, 0);
  // A plain bet: a win pays the bet back and the win, with no ball; a loss pays nothing.
  const won = S.settle(dice.state, card, 1, seq([99]));
  assert.equal(won.events.find((e) => e.t === "result").amount, 200);
  assert.ok(!won.events.some((e) => e.t === "ball"));
  assert.equal(won.state.pending, null);
  assert.equal(S.settle(dice.state, card, -1, seq([0])).gain, 0);
});

test("blue and red squares: a reel of points (blue +200–500, red −100–250), red can be guarded (10.262, 10.270)", () => {
  const blue = S.RULES.board.indexOf("B"),
    red = S.RULES.board.indexOf("R"),
    card = S.newCard(rng(1));
  // (10.263: blue's step is the steps × u², u the draw out of 1,000,000; 10.270: 301 steps from +200, 660,970 gives step 131)
  const b = S.roll({ ...S.newState(), pos: blue - 1 }, card, 100, seq([0, 660970]));
  assert.deepEqual(b.events.find((e) => e.t === "reel"), { t: "reel", kind: "blue", amount: 331 });
  assert.equal(b.gain, 331);
  const r = S.roll({ ...S.newState(), pos: red - 1 }, card, 100, seq([0, 81]));
  assert.deepEqual(r.events.find((e) => e.t === "reel"), { t: "reel", kind: "red", amount: 181 });
  assert.equal(r.gain, -181);
  // Every amount comes out over many rolls, within the range.
  const seen = new Set();
  for (let i = 0; i < 3000; i++) seen.add(S.roll({ ...S.newState(), pos: blue - 1 }, card, 100, rng(i)).events.find((e) => e.t === "reel" && e.kind === "blue")?.amount);
  seen.delete(undefined);
  assert.ok([...seen].every((n) => n >= 200 && n <= 500) && seen.size > 220);
  // 10.263: blue leans to +100 — about half under +200, about 1 in 7 at +400 or more, +500 at the top (owner's request:
  // +400 coming often broke the balance).
  const blues = [];
  for (let i = 0; i < 20000; i++) {
    const e = S.roll({ ...S.newState(), pos: blue - 1 }, card, 100, rng(i)).events.find((x) => x.t === "reel" && x.kind === "blue");
    if (e) blues.push(e.amount);
  }
  const share = (f) => blues.filter(f).length / blues.length;
  // (10.270: from +200 — over half under +300, about 1 in 5 at +400 or more)
  assert.ok(Math.abs(share((n) => n < 300) - 0.576) < 0.03, "under 300: " + share((n) => n < 300));
  assert.ok(Math.abs(share((n) => n >= 400) - 0.185) < 0.02, "400 or more: " + share((n) => n >= 400));
  assert.equal(S.roll({ ...S.newState(), pos: blue - 1 }, card, 100, seq([0, 999999])).events.find((e) => e.t === "reel").amount, 500);
  assert.equal(S.roll({ ...S.newState(), pos: blue - 1 }, card, 100, seq([0, 0])).events.find((e) => e.t === "reel").amount, 200);
  // A ガード on red: 75 in 100 it blocks, 24 it does not work (and is spent), 1 a スーパーガード (blocked, the 確変 wheel spins).
  const held = { ...S.newState(), pos: red - 1, items: ["guard"] };
  const g = (draw100) => S.roll(held, card, 100, seq([0, 81, draw100, 0]), "me", { guard: true });
  assert.deepEqual([g(0).gain, g(0).state.items, g(0).events.some((e) => e.t === "guarded")], [0, [], true]);
  assert.deepEqual([g(80).gain, g(80).state.items, g(80).events.some((e) => e.t === "guardFail")], [-181, [], true]);
  const sup = g(99);
  assert.ok(sup.events.some((e) => e.t === "guarded" && e.super));
  assert.ok(sup.events.some((e) => e.t === "wheel" && e.wheel === "kakuhen"));
  assert.ok(sup.gain >= 0);
});

test("a save whose returns went below 0 is still a good save", () => {
  assert.equal(S.valid({ ...S.newState(), rolls: 2, bet: 200, won: -150 }), true);
  assert.equal(S.valid({ ...S.newState(), won: NaN }), false);
});

test("items: each item is on the normal wheel twice (with ×1 and ×2: one item, or two — 10.309), kept ×n; ダブルダイス, ぴったり, ガード, 倍がけ (10.270)", () => {
  const w = S.RULES.normal[100],
    zeroAt = w.findIndex((x) => x.x === 0.5),
    card = S.newCard(seq([0])),
    from = { ...S.newState(), pos: at("normal") - 1 };
  const giveAt = (id, x) => w.findIndex((slot) => slot.give === id && slot.x === x);
  assert.deepEqual(Object.keys(S.RULES.items).sort(), ["dice2", "dice3", "exact", "guard", "x2"]);
  assert.ok(S.RULES.accident.every((x) => !x.give), "the accident wheel pays nothing");
  // An item slot: the item goes in the bag and the bet × its x is paid (no item wheel any more).
  // (10.309) ×2 gives the item twice; ×1 once.
  const got = S.roll(from, card, 100, seq([0, giveAt("guard", 2)]));
  assert.deepEqual(got.state.items, ["guard", "guard"]);
  assert.deepEqual(got.events.filter((e) => e.t === "wheel").map((e) => e.wheel), ["normal"]);
  assert.deepEqual(got.events.filter((e) => e.t === "itemGet"), [{ t: "itemGet", id: "guard", amount: 0, wheel: true }, { t: "itemGet", id: "guard", amount: 0, wheel: true, twice: true }]);
  assert.equal(got.gain, 200);
  const one = S.roll(from, card, 100, seq([0, giveAt("dice3", 1)]));
  assert.equal(one.gain, 100);
  assert.deepEqual(one.state.items, ["dice3"]);
  // Items are kept as a count: a fourth one still goes in.
  const many = S.roll({ ...from, items: ["dice2", "dice2", "exact"] }, card, 100, seq([0, giveAt("dice3", 1)]));
  assert.deepEqual(many.state.items, ["dice2", "dice2", "exact", "dice3"]);
  // Only the very top of the count (itemMax) is refused, and the × is still paid.
  const top = S.roll({ ...from, items: Array(S.RULES.itemMax).fill("guard") }, card, 100, seq([0, giveAt("dice3", 2)]));
  assert.equal(top.state.items.length, S.RULES.itemMax);
  assert.equal(top.gain, 200);
  assert.equal(top.events.find((e) => e.t === "itemGet").full, true);
  // One below the top: the first of the two goes in, the second is refused.
  const edge = S.roll({ ...from, items: Array(S.RULES.itemMax - 1).fill("guard") }, card, 100, seq([0, giveAt("dice3", 2)]));
  assert.equal(edge.state.items.length, S.RULES.itemMax);
  assert.deepEqual(edge.events.filter((e) => e.t === "itemGet").map((e) => !!e.full), [false, true]);
  // ダブルダイス: two dice, the sum moves the piece.
  const two = S.roll({ ...from, pos: 0, items: ["dice2"] }, card, 100, seq([3, 4, zeroAt]), "amy", { items: ["dice2"] });
  assert.equal(two.state.pos, 9);
  assert.deepEqual(two.events.find((e) => e.t === "die"), { t: "die", value: 9, values: [4, 5] });
  assert.deepEqual(two.state.items, []);
  // トリプルダイス: three dice.
  const three = S.roll({ ...from, pos: 0, items: ["dice3"] }, card, 100, seq([0, 1, 2, zeroAt]), "amy", { items: ["dice3"] });
  assert.equal(three.state.pos, 6);
  assert.deepEqual(three.events.find((e) => e.t === "die"), { t: "die", value: 6, values: [1, 2, 3] });
  assert.throws(() => S.roll({ ...from, items: ["dice2", "dice3"] }, card, 100, seq([0]), "amy", { items: ["dice2", "dice3"] }), /two kinds/);
  // ぴったり: the face is chosen.
  const exact = S.roll({ ...from, pos: 0, items: ["exact"] }, card, 100, seq([0, zeroAt]), "amy", { items: ["exact"], face: 5 });
  assert.equal(exact.state.pos, 5);
  assert.throws(() => S.roll({ ...from, items: ["exact"] }, card, 100, seq([0]), "amy", { items: ["exact"], face: 7 }));
  assert.throws(() => S.roll({ ...from, items: ["exact", "dice2"] }, card, 100, seq([0]), "amy", { items: ["exact", "dice2"], face: 2 }), /two kinds/);
  // An item that is not in the bag cannot be used; neither can one twice. ガード is not used before a roll.
  assert.throws(() => S.roll(from, card, 100, seq([0]), "amy", { items: ["x2"] }));
  assert.throws(() => S.roll({ ...from, items: ["x2", "x2"] }, card, 100, seq([0]), "amy", { items: ["x2", "x2"] }));
  assert.throws(() => S.roll({ ...from, items: ["guard"] }, card, 100, seq([0]), "amy", { items: ["guard"] }), /no such item/);
  assert.throws(() => S.roll(from, card, 100, seq([0]), "amy", { guard: true }), /no such item/, "no ガード in the bag");
  // ガード: spent on the first minus of a roll, when the player says so (use.guard). Every minus is announced.
  const accident = at("accident"),
    normal = at("normal"),
    nw = S.RULES.normal[100],
    plusAt = nw.findIndex((x) => x.x === 2 && !x.give),
    held = { ...from, items: ["guard", "x2"] };
  // 1. An accident square's −: asked (minus event), then spent: nothing happens and the ガード leaves the bag.
  const asked = S.roll({ ...held, pos: accident - 1 }, card, 100, seq([0, 0]));
  assert.deepEqual(asked.events.find((e) => e.t === "minus"), { t: "minus", kind: "accident", amount: 500 });
  assert.equal(asked.gain, -500, "not spent: the minus happens");
  assert.deepEqual(asked.state.items, ["guard", "x2"]);
  const spent = S.roll({ ...held, pos: accident - 1 }, card, 100, seq([0, 0]), "amy", { guard: true });
  assert.equal(spent.gain, 0);
  assert.deepEqual(spent.state.items, ["x2"], "one ガード used");
  assert.equal(spent.events.filter((e) => e.t === "guarded").length, 1);
  assert.ok(spent.events.some((e) => e.t === "wheel" && e.wheel === "accident"), "the wheel still spins");
  // The same draws give the same roll up to the minus (so the player can be asked after the wheel).
  assert.deepEqual(asked.events.slice(0, asked.events.findIndex((e) => e.t === "minus")), spent.events.slice(0, spent.events.findIndex((e) => e.t === "minus")));
  // 2. Going back and START are minuses too (ガード keeps the piece where it is).
  const backAt = S.RULES.accident.findIndex((x) => x.back),
    startAt = S.RULES.accident.findIndex((x) => x.start);
  assert.deepEqual(S.roll({ ...held, pos: accident - 1 }, card, 100, seq([0, backAt])).events.find((e) => e.t === "minus"), { t: "minus", kind: "accident", back: 3 });
  assert.equal(S.roll({ ...held, pos: accident - 1 }, card, 100, seq([0, startAt]), "amy", { guard: true }).state.pos, accident);
  // 3. SAFE is not a minus: nothing asked, the ガード is kept even when use.guard is set.
  const safeAt = S.RULES.accident.findIndex((x) => x.take === 0);
  const calm = S.roll({ ...held, pos: accident - 1 }, card, 100, seq([0, safeAt]), "amy", { guard: true });
  assert.equal(calm.events.filter((e) => e.t === "minus" || e.t === "guarded").length, 0);
  assert.deepEqual(calm.state.items, ["guard", "x2"], "kept: no minus");
  // 4. The normal wheel has no minus (10.270): the ガード is never touched there.
  const keptPlus = S.roll({ ...held, pos: normal - 1 }, card, 100, seq([0, plusAt]), "amy", { guard: true });
  assert.equal(keptPlus.gain, 200);
  assert.deepEqual(keptPlus.state.items, ["guard", "x2"]);
  // 5. Only the first minus of a roll can be blocked, and one ガード is spent (the second one stays).
  const pair = S.roll({ ...S.newState(), pos: accident - 1, items: ["guard", "guard"] }, card, 100, seq([0, 0]), "amy", { guard: true });
  assert.deepEqual(pair.state.items, ["guard"]);
  // 倍がけ (10.262): drawn ×2 / ×3 / ×5 / ×10 (80 / 13 / 5 / 2 in 100); what the roll pays or takes counts that many
  // times, the extra capped by x2Caps (a minus by x2MinusCap); it is used up, and goes with no other item or ガード.
  const plus = w.findIndex((x) => x.x === 2 && !x.give),
    red = S.RULES.board.indexOf("R");
  const x2roll = (draw100, rest, extra = {}) => S.roll({ ...from, items: ["x2"], ...extra }, card, 100, seq([draw100, ...rest]), "amy", { items: ["x2"] });
  for (const [draw100, m] of [[0, 2], [79, 2], [80, 3], [92, 3], [93, 5], [97, 5], [98, 10], [99, 10]]) {
    const out = x2roll(draw100, [0, plus]);
    assert.deepEqual(out.events.find((e) => e.t === "mult"), { t: "mult", m });
    assert.equal(out.gain, 200 * m, `×${m}`);
    assert.deepEqual(out.state.items, []);
    assert.deepEqual(out.events.find((e) => e.t === "x2"), { t: "x2", m, amount: 200 * (m - 1) });
  }
  // (10.270: a minus from a − square, 181 here)
  assert.equal(x2roll(0, [0, 81], { pos: red - 1 }).gain, -362);
  assert.equal(x2roll(99, [0, 81], { pos: red - 1 }).gain, -181 - 500, "a minus grows by at most x2MinusCap × the bet");
  const onEvent = x2roll(0, [0, 0], { pos: at("event") - 1 });
  assert.deepEqual(onEvent.state.items, [], "used up even when nothing was paid yet");
  assert.throws(() => S.roll({ ...from, items: ["x2", "dice2"] }, card, 100, seq([0]), "amy", { items: ["x2", "dice2"] }), /x2 alone/);
  assert.throws(() => S.roll({ ...from, items: ["x2", "guard"] }, card, 100, seq([0]), "amy", { items: ["x2"], guard: true }), /x2 alone/);
  // The extra is capped: a kakuhen run that pays 2,000 gains 500 more at ×2, not 2,000.
  const run = S.RULES.normal[100].findIndex((x) => x.kakuhen),
    sixty = S.RULES.kakuhen.findIndex((x) => x.x === 20);
  assert.equal(x2roll(0, [0, run, 0, sixty]).gain, 150 + 2000 + 500, "(the slot's ×1.5, the 確変 wheel, and 500 more)");
  // Balls are doubled instead (two balls, each paying ballPay; not multiplied again).
  const ballAt = w.findIndex((x) => x.ball);
  const twoBalls = x2roll(99, [0, ballAt, 5, 6]);
  assert.equal(twoBalls.events.filter((e) => e.t === "ball").length, 2);
  assert.equal(twoBalls.gain, 200);
  // An item slot gives the item twice (and its × of the bet, × the multiplier).
  const twoItems = x2roll(0, [0, w.findIndex((x) => x.give === "guard" && x.x === 1)]);
  assert.deepEqual(twoItems.state.items, ["guard", "guard"]);
  assert.equal(twoItems.gain, 200);
  // 倍がけ also multiplies the result of the game the roll starts: a mini game's pay (settleBonus) and an event game's net (settle).
  const gameAt = w.findIndex((x) => x.game === "stop"),
    eventAt = w.findIndex((x) => x.event === "dice");
  const withGame = x2roll(80, [0, gameAt, 0]);
  assert.deepEqual([withGame.state.bonus[0].x2, withGame.state.bonus[0].xm], [true, 3]);
  assert.equal(withGame.events.find((e) => e.t === "x2").later, true);
  assert.equal(S.settleBonus(withGame.state, "clear").gain, 125 * 3, "STOP cleared once pays 125, ×3");
  assert.equal(S.settleBonus(S.roll(from, card, 100, seq([0, gameAt, 0])).state, "clear").gain, 125, "without 倍がけ");
  assert.equal(S.bonusGain({ mult: 1, bet: 100, x2: true }, 5000), 5000 + 500, "an old save's 倍がけ: ×2, capped at 5 × the bet");
  assert.equal(S.bonusGain({ mult: 1, bet: 100, x2: true, xm: 10 }, 5000), 5000 + 2000, "×10: capped at 20 × the bet");
  const withEvent = x2roll(0, [0, eventAt]);
  assert.deepEqual([withEvent.state.pending.x2, withEvent.state.pending.xm], [true, 2]);
  const won2 = S.settle(withEvent.state, card, 1, seq([0]));
  assert.equal(won2.gain, 200 + 100, "a win pays 200 and the doubled net adds 100 more");
  assert.equal(won2.events.find((e) => e.t === "x2").amount, 100);
  const lost2 = S.settle(withEvent.state, card, -1, seq([0]));
  assert.equal(lost2.gain, -100, "a loss of ×1 pays 0 back (net −100), doubled: −100 more");
  // The multiplier is kept in a queued game of an old-style save too.
  assert.equal(S.upgrade({ v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0, queue: [{ game: "dice", bet: 100, x2: true, xm: 5 }, { game: "dice", bet: 100, x2: true, xm: 7 }] }).queue.map((g) => g.xm).join(), "5,");
  // Names every object has are not items; a roll counts for which copy of a game is further on.
  assert.deepEqual(S.itemsOf({ items: ["constructor", "__proto__", "toString", "guard"] }), ["guard"]);
  assert.equal(S.revOf({ rolls: 7 }), 7);
  assert.equal(S.roll({ ...S.newState(), rolls: 7, rev: undefined, pos: at("normal") - 1 }, card, 100, seq([0, zeroAt])).state.rev, 8);
  // An old save has no items; a bad one is cleaned.
  assert.deepEqual(S.upgrade({ v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0 }).items, []);
  assert.deepEqual(S.upgrade({ v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0, items: ["nope", "dice2", "x2", "x2"], guard: 9 }).items, ["dice2", "x2", "x2", "guard"], "a running ガード of an old save becomes one in the bag");
});

test("a line of balls laid at 100 pays the bingo prize on 100; a game saved with no bet scores for 100", () => {
  const w = S.RULES.normal[100],
    base = S.newCard(seq([0])),
    row = S.LINES[0],
    card = { ...base, owners: base.owners.map((o, i) => (row.slice(0, 6).includes(i) ? "amy" : o)) },
    ballAt = w.findIndex((x) => x.ball);
  const line = S.roll({ ...S.newState(), pos: at("normal") - 1 }, card, 100, seq([0, ballAt, draw(card.cells[row[6]]), 0]), "amy");
  assert.equal(line.events.find((e) => e.t === "prize").total, Math.round(100 * S.RULES.bingoPrize * S.RULES.soloBonus));
  assert.equal(S.settleBonus({ ...S.newState(), bonus: [{ game: "timer", mult: 1 }] }, 10).gain, 1000);
  assert.equal(S.gameScore("stop", "perfect", 100), 200);
});

test("the split after a bingo: the prize and the wheel by player, what only the finisher gets", () => {
  const out = lineReady([slot("bingo", (x) => x.x === 10)]);
  const split = S.bingoSplit(out.events, "amy");
  assert.equal(split.count, 1);
  assert.equal(split.prize, 700);
  assert.equal(split.wheel, 1000);
  // amy first, then the others; ben's 6 balls of 7 take 600 of the prize (×1); the bonus roulette is amy's alone.
  assert.deepEqual(split.rows.map((r) => [r.id, r.prize, r.wheel, r.total]), [["amy", 100, 1000, 1100], ["ben", 600, 0, 600]]);
  assert.equal(split.rows.reduce((n, r) => n + r.total, 0), split.prize + split.wheel, "everything on the wheel goes to someone");
  assert.deepEqual([split.games, split.jackpots], [[], []]);
  // A jackpot or a mini game is the finisher's alone, and listed.
  const jp = S.bingoSplit(lineReady([slot("bingo", (x) => x.jackpot === "jp")]).events, "amy");
  assert.deepEqual(jp.jackpots, ["jp"]);
  assert.equal(jp.wheel, 0);
  // (10.270: no mini games on the bingo wheels.)
  // No line, nothing to show.
  assert.equal(S.bingoSplit(S.roll({ ...S.newState(), pos: at("normal") - 1 }, S.newCard(seq([0])), 100, seq([0, 0])).events, "amy"), null);
});

test("two ways of moving at once are refused by the rules (the screen offers only one of ダブル, トリプル, ぴったり)", () => {
  const card = S.newCard(seq([0])), from = { ...S.newState(), items: ["dice2", "dice3", "exact"] },
    zero = S.RULES.normal[100].findIndex((x) => x.x === 0 && !x.ball && !x.game && !x.event && !x.item && !x.kakuhen);
  for (const items of [["dice2", "dice3"], ["dice2", "exact"], ["dice3", "exact"]])
    assert.throws(() => S.roll(from, card, 100, seq([0]), "amy", { items, face: 3 }), /two kinds/, items.join("+"));
  // 倍がけ goes with none of them (10.262).
  assert.throws(() => S.roll({ ...from, items: ["dice3", "guard", "x2"] }, card, 100, seq([0, 1, 2, zero]), "amy", { items: ["dice3", "x2"] }), /x2 alone/);
  const ok = S.roll({ ...from, items: ["dice3", "guard"] }, card, 100, seq([0, 1, 2, zero]), "amy", { items: ["dice3"] });
  assert.deepEqual(ok.state.items, ["guard"]);
});

test("the super accident square: −3 to −5 times, balls off, bag emptied, safe, lucky, −10 times (no ヘルモード since 10.262)", () => {
  const wheel = S.RULES.superAccident,
    sq = at("super"),
    slotAt = (test) => wheel.findIndex(test);
  assert.equal(wheel.length, 10);
  assert.deepEqual(wheel.filter((x) => x.take).map((x) => x.take).sort((a, b) => a - b), [3, 4, 5, 5, 5, 10]);
  assert.ok(!wheel.some((x) => x.hell));
  const base = S.newCard(seq([0])),
    from = { ...S.newState(), pos: sq - 1 };
  const roll = (state, card, index, extra = [], me = "amy", use) => S.roll(state, card, 100, seq([0, index, ...extra]), me, use);
  // −×30: 3,000 taken.
  const big = roll(from, base, slotAt((x) => x.take === 5));
  assert.equal(big.gain, -500);
  assert.equal(big.events.find((e) => e.t === "wheel").wheel, "super");
  // SAFE: nothing.
  assert.equal(roll(from, base, slotAt((x) => x.take === 0 && !x.lucky)).gain, 0);
  // Balls off the card: the player's own only (ben's stay), with their bets.
  const owned = { ...base, owners: base.owners.map((o, k) => (k === 0 ? "amy" : k === 1 ? "ben" : k === 2 ? "amy" : o)), bets: base.owners.map((_, k) => (k < 3 ? 100 : 0)) };
  const cleared = roll(from, owned, slotAt((x) => x.resetBalls));
  assert.deepEqual(cleared.card.owners.slice(0, 3), ["", "ben", ""]);
  assert.deepEqual(cleared.card.bets.slice(0, 3), [0, 100, 0]);
  assert.deepEqual(cleared.events.find((e) => e.t === "reset"), { t: "reset", cells: [0, 2], own: true });
  // That roll changes the shared card (so it is written to the cloud for everybody); a SAFE one does not.
  assert.equal(S.cardTouched(owned, cleared.card), true);
  assert.equal(S.cardTouched(owned, roll(from, owned, slotAt((x) => x.take === 0 && !x.lucky)).card), false);
  // Bag emptied (ガード is not in the bag and stays).
  const lost = roll({ ...from, items: ["dice2", "x2", "x2"] }, base, slotAt((x) => x.resetItems));
  assert.deepEqual(lost.state.items, []);
  assert.equal(lost.events.find((e) => e.t === "itemsLost").count, 3);
  // LUCKY: the 確変 wheel spins (here ×41).
  const ten = S.RULES.kakuhen.findIndex((x) => x.x === 20);
  const lucky = roll(from, base, slotAt((x) => x.lucky), [ten]);
  assert.deepEqual(lucky.events.filter((e) => e.t === "wheel").map((e) => e.wheel), ["super", "kakuhen"]);
  assert.equal(lucky.gain, 2000);
  // The old ヘルモード slot takes 10 × the bet now; a save still in ヘルモード plays the squares as they are.
  assert.equal(roll(from, base, slotAt((x) => x.take === 10)).gain, -1000);
  const normal = at("normal"),
    wasHell = S.roll({ ...S.newState(), pos: normal - 1, hell: 50 }, base, 100, seq([0, 0]), "amy");
  assert.equal(wasHell.events.find((e) => e.t === "land").kind, "normal");
  assert.equal(wasHell.state.hell, 0);
  // ガード (spent) stops every bad slot; the bad slots are announced as a minus (not SAFE or LUCKY).
  for (const test of [(x) => x.take === 4, (x) => x.resetBalls, (x) => x.resetItems, (x) => x.take === 10]) {
    const g = roll({ ...from, items: ["x2", "guard"] }, owned, slotAt(test), [0], "amy", { guard: true });
    assert.equal(g.gain, 0);
    assert.equal(g.state.hell, 0);
    assert.deepEqual(g.state.items, ["x2"], "only the ガード left");
    assert.deepEqual(g.card.owners.slice(0, 3), ["amy", "ben", "amy"]);
    assert.equal(g.events.filter((e) => e.t === "guarded").length, 1);
    assert.equal(roll({ ...from, items: ["x2", "guard"] }, owned, slotAt(test)).events.filter((e) => e.t === "minus").length, 1);
  }
  assert.equal(roll({ ...from, items: ["guard"] }, owned, slotAt((x) => x.lucky), [0], "amy", { guard: true }).state.items.length, 1, "LUCKY is no minus");
  // The accident wheel has one slot of its own that leads to the super accident wheel (two wheels in a row).
  assert.equal(S.RULES.accident.filter((x) => x.super).length, 1);
  const viaWheel = S.roll({ ...S.newState(), pos: at("accident") - 1 }, base, 100, seq([0, S.RULES.accident.findIndex((x) => x.super), slotAt((x) => x.take === 3)]), "amy");
  assert.deepEqual(viaWheel.events.filter((e) => e.t === "wheel").map((e) => e.wheel), ["accident", "super"]);
  assert.equal(viaWheel.gain, -300);
  const guardedVia = S.roll({ ...S.newState(), pos: at("accident") - 1, items: ["guard"] }, base, 100, seq([0, S.RULES.accident.findIndex((x) => x.super), slotAt((x) => x.take === 3)]), "amy", { guard: true });
  assert.equal(guardedVia.gain, 0, "ガード works on the super wheel reached from the accident wheel too");
  assert.deepEqual(guardedVia.state.items, []);
  // An old save has no hell.
  assert.equal(S.upgrade({ v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0 }).hell, 0);
  assert.equal(S.upgrade({ v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0, hell: 99999 }).hell, 0);
});

// 10.262: the whole game (4 players, 200,000 rolls, fixed seed; a JACKPOT valued 8,000 and a SUPER 60,000; event games won
// 48 in 100, STOP cleared 80 / 55 / 15 in 100 by its level, 連打 60 taps) pays back about 0.92 (10.270: no minus on the
// roulette squares, blue from +200, red −100〜250 — the owner chose this from 1.07 / 0.92 / 0.87; 0.67 in 10.263, 0.87 in 10.262 before blue leaned to +100
// in 10.263; 0.895 before 10.262). A wide band: the
// jackpots swing it; a change of the rules that moves it far should be made on purpose.
test("the whole game pays back about 0.92 for 4 players (10.270)", () => {
  const R = rng(99),
    P = 4,
    N = 200000;
  let card = S.newCard(R), bet = 0, won = 0;
  const players = Array.from({ length: P }, (_, i) => ({ id: "p" + i, st: S.newState() }));
  const jp = (events) => (events || []).reduce((g, e) => g + (e.t === "jackpot" ? (e.kind === "jp" ? 8000 : 60000) : 0), 0);
  for (let i = 0; i < N; i++) {
    const p = players[i % P];
    const got = S.collect(card, p.id);
    card = got.card;
    won += got.amount;
    const r = S.roll(p.st, card, 100, R, p.id, {});
    p.st = r.state;
    card = r.card;
    bet += 100;
    won += r.gain + jp(r.events);
    p.st.jpWait = [];
    while (p.st.pending) {
      const x = R(100);
      const s2 = S.settle(p.st, card, x < 48 ? 1 : x < 58 ? 0 : -1, R, p.id);
      p.st = s2.state;
      card = s2.card || card;
      won += s2.gain + jp(s2.events);
      p.st.jpWait = [];
    }
    while (p.st.bonus && p.st.bonus.length) {
      const b = p.st.bonus[0];
      const done = { stop: R(100) < { 1: 80, 2: 55, 5: 15 }[b.level || 1] ? "clear" : "miss", timer: 10 + (R(60) - 30) / 100, tap: 70, tapex: 80, dice: 10 + R(3), math: "normal", rush: 60 }[b.game];
      const s3 = S.settleBonus(p.st, done);
      p.st = s3.state;
      won += s3.gain;
    }
  }
  for (const p of players) won += card.owed?.[p.id] || 0;
  const back = won / bet;
  assert.ok(back > 0.82 && back < 1, "the game pays back " + back.toFixed(3));
});

// 10.262 final check: a スーパーガード's bonus wheel is paid on the !! square too; 確変 balls are doubled (not
// multiplied) under 倍がけ; a save's multiplier or STOP level that is not the rules' own is dropped.
test("a スーパーガード on the !! square pays its bonus wheel (10.262)", () => {
  const sq = S.RULES.board.indexOf("X"),
    takeAt = S.RULES.superAccident.findIndex((x) => x.take === 4),
    runAt = S.RULES.kakuhen.findIndex((x) => x.balls),
    tenAt = S.RULES.kakuhen.findIndex((x) => x.x === 20),
    card = S.newCard(seq([0]));
  const held = { ...S.newState(), pos: sq - 1, items: ["guard"] };
  const paid = S.roll(held, card, 100, seq([0, takeAt, 99, tenAt]), "amy", { guard: true });
  assert.ok(paid.events.some((e) => e.t === "guarded" && e.super));
  assert.equal(paid.gain, 2000, "the bonus wheel's ×20");
  const run = S.roll(held, card, 100, seq([0, takeAt, 99, runAt, 5, 6, 7, 8, 9, 10, 11, 12]), "amy", { guard: true });
  const n = run.events.filter((e) => e.t === "ball").length;
  assert.equal(n, S.RULES.kakuhen[runAt].balls);
  assert.equal(run.gain, run.events.filter((e) => e.t === "ball").reduce((a, e) => a + e.amount, 0), "each ball's 100 is paid");
});

test("under 倍がけ a 確変 run's balls come double and are not multiplied (10.262)", () => {
  const w = S.RULES.normal[100],
    kakuAt = w.findIndex((x) => x.kakuhen),
    runAt = S.RULES.kakuhen.findIndex((x) => x.balls),
    card = S.newCard(seq([0])),
    from = { ...S.newState(), pos: S.RULES.board.indexOf("n") - 1, items: ["x2"] };
  const draws = [99, 0, kakuAt, 0, runAt, ...Array.from({ length: 40 }, (_, k) => k + 5)];
  const out = S.roll(from, card, 100, seq(draws), "amy", { items: ["x2"] });
  assert.deepEqual(out.events.find((e) => e.t === "mult"), { t: "mult", m: 10 });
  const balls = out.events.filter((e) => e.t === "ball");
  assert.equal(balls.length, 2 * S.RULES.kakuhen[runAt].balls);
  // (10.270: the slot's own ×1.5 is multiplied; the balls are not)
  assert.equal(out.events.find((e) => e.t === "x2").amount, 150 * 9, "only the slot's ×1.5 is multiplied, not the balls");
  assert.equal(out.gain, 150 + 150 * 9 + balls.reduce((a, e) => a + e.amount, 0));
});

test("a save's 倍がけ multiplier or STOP level that is not the rules' own is dropped (10.262)", () => {
  const bad = { v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0, pending: { game: "dice", bet: 100, x2: true, xm: "constructor" }, bonus: [{ game: "stop", mult: 1, bet: 100, level: "constructor", x2: true, xm: "__proto__" }], queue: [{ game: "dice", bet: 100, x2: true, xm: "toString" }] };
  const up = S.upgrade(bad);
  assert.equal("xm" in up.pending, false);
  assert.equal("xm" in up.bonus[0] || "level" in up.bonus[0], false);
  assert.equal("xm" in up.queue[0], false);
  assert.equal(S.settleBonus(up, "clear").gain, 125 + 125, "a plain level 1 at ×2");
  assert.ok(Number.isFinite(S.bonusGain({ mult: 1, bet: 100, x2: true, xm: "constructor" }, 100)));
  assert.equal(S.gameScore("stop", "clear", 100, "constructor"), 125);
  // A win of a game started under 倍がけ gives two balls.
  const won = S.settle({ ...S.newState(), pending: { game: "dice", bet: 100, x2: true, xm: 2 } }, S.newCard(seq([0])), 1, seq([5, 6]));
  assert.equal(won.events.filter((e) => e.t === "ball").length, 2);
});

// 10.270 (owner's request): 連打 on the normal wheel — tap for 10 seconds, the taps × a rate of 1–5 drawn on landing
// (shown on its own wheel), paid in points of the bet's size.
test("連打 on the normal wheel: its rate (×1–5) is drawn on landing and the taps are paid × it (10.270)", () => {
  const w = S.RULES.normal[100],
    rushAt = w.findIndex((x) => x.game === "rush"),
    from = { ...S.newState(), pos: S.RULES.board.indexOf("n") - 1 },
    card = S.newCard(seq([0]));
  for (const rate of [1, 2, 3, 4, 5]) {
    const out = S.roll(from, card, 100, seq([0, rushAt, rate - 1]));
    assert.equal(out.gain, 0);
    assert.deepEqual(out.state.bonus, [{ game: "rush", mult: 1, bet: 100, rate }]);
    assert.deepEqual(out.events.find((e) => e.t === "bonus"), { t: "bonus", game: "rush", mult: 1, rate });
    assert.equal(S.settleBonus(out.state, 60).gain, 60 * rate);
    assert.equal(S.settleBonus(out.state, 150).gain, 150 * rate, "past 100 taps (10.282)");
    assert.equal(S.settleBonus(out.state, 5000).gain, 400 * rate, "at most 400 taps (no person's)");
    assert.equal(S.settleBonus(out.state, null).gain, 0, "left: nothing");
  }
  // A save's bet and multiple that are not the rules' own are set back (a save is not trusted, 10.270).
  const forged = S.upgrade({ v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0, bonus: [{ game: "rush", mult: 1e6, bet: 1e6, rate: 5 }], pending: { game: "dice", bet: 100, mult: 7 } });
  assert.deepEqual([forged.bonus[0].mult, forged.bonus[0].bet], [1, 100]);
  assert.equal(S.settleBonus(forged, 100).gain, 500);
  // A rate that is not one of the rules' own is dropped from a save (then ×1).
  const up = S.upgrade({ v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0, bonus: [{ game: "rush", mult: 1, bet: 100, rate: 9 }] });
  assert.equal("rate" in up.bonus[0], false);
  assert.equal(S.settleBonus(up, 60).gain, 60);
});
