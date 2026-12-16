// Rules for すごろくビンゴ in the casino tab, without any screen. A long game kept per player.
//
// A roll costs a bet of 100 (every payout is a multiple of it). The piece goes round a ring of 100 squares and the square decides:
//   normal   – a wheel of multiples of the bet (×0.25 to −×1) and ball, game and 確変 slots;
//              a 確変 slot (1 in 10) spins the 確変 wheel: ×2 to ×10, or two balls in a row
//   event    – a four-way wheel: blackjack, dice poker or chinchiro is played once for the bet
//              (a win also gives a ball, a loss gives nothing back), or a sure ball (the bet back)
//   accident – a wheel: lose 0–2× the bet more, go back three squares, or go back to START
// Passing START gives a ball, nothing else.
// Items: a slot of the normal wheel spins the item wheel and a player holds up to itemMax of them
// One is used before a roll (roll()'s `use`):
// ダブルダイス / トリプルダイス throw two / three dice, ぴったり picks the face, ガード cancels accident squares
// for this and the next two rolls, 倍がけ doubles what the normal wheel pays or takes.
// The bingo cards: two 7×7 cards (98 numbers) shared by every player and kept apart from each
// player's own state: { v: 2, cells, owners, special }, cells[0..48] the first card and
// cells[49..97] the second, owners[i] the id of whoever's ball opened cell i ("" closed). A ball is
// drawn from 1–99: the 98 numbers on the cards cover all but one, the special number, so a ball
// opens a number unless that one is already open (then it pays 2× the bet); the special number
// spins the special wheel. A finished line pays the bingo prize (5× the bet) and spins a 10-slot wheel: the bet × 10 / 20 /
// 50, four mini games, the jackpot (twice), or the super-jackpot chance, a 5-slot wheel of the
// super jackpot, the jackpot twice, a bigger tapping game and "back" (the first wheel again).
// Two lines at once pay (n + 1)× and a line of only this player's balls soloBonus× more (not the
// jackpots, and not the mini games, which pay their points × bingoGameBoost). The bingo prize is shared by the balls on the finished lines, and wheelShare of the
// bingo wheel's multiples too: each other player's part waits in card.owed[id] until they next
// play (collect). The rest of the wheel, its mini game and any jackpot are the finisher's. The finished lines' balls are then cleared (the numbers stay).
// The jackpots are shared by the whole casino (see casino-jackpot.js); here they are only events.
//
// Every amount lives in RULES so it can be tuned. `random(n)` gives 0..n-1.
(function (root) {
  "use strict";
  // Lays a wheel out so the same slot is spread round it instead of sitting side by side: each
  // kind, most common first, takes the free places nearest to evenly spaced points.
  function spread(list) {
    const groups = new Map();
    for (const slot of list) {
      const key = JSON.stringify(slot);
      groups.set(key, (groups.get(key) || []).concat([slot]));
    }
    const out = Array(list.length).fill(null),
      n = list.length;
    let offset = 0;
    for (const items of [...groups.values()].sort((a, b) => b.length - a.length)) {
      items.forEach((slot, k) => {
        let at = Math.round(offset + (k * n) / items.length) % n;
        while (out[at]) at = (at + 1) % n;
        out[at] = slot;
      });
      offset += 1.7;
    }
    return out;
  }
  const N = (x, n = 1) => Array(n).fill({ x });
  const BALL = (x = 1, n = 1) => Array(n).fill({ x, ball: true });
  const GAME = (game, n = 1) => Array(n).fill({ x: 0, game });
  const EVENT = (event) => [{ x: 0, event }];
  // (A second kind of ×0 so the wheel can be laid out without equal slots side by side.)
  // (10.270: it reads and pays ×1.5, as there are no ×0 slots any more.)
  const KAKU = (n = 1) => Array(n).fill({ x: 1.5, kakuhen: true });
  // A normal-wheel slot that spins the item wheel.
  const ITEM = (n = 1) => Array(n).fill({ x: 0, item: true });
  // 10.270: an item on the normal wheel itself (no item wheel): the item, and the bet × x besides.
  const ITEMS = (x) => ["dice2", "dice3", "exact", "guard", "x2"].map((id) => ({ x, give: id }));
  const GET = (item, n = 1) => Array(n).fill({ item });
  const RULES = {
    // The bet of a roll: 50, 100 or 200. Every payout is a multiple of it, so nothing is better value at one
    // size than another; the bingo wheel's jackpot slots grow with it (bingoWheel) for the same reason.
    costs: [100],
    // The ring: 100 squares, about 29 rolls a lap. S start, n roulette (normal), E ★ event, A accident (red roulette),
    // X super (!!), B blue (plus), R red (minus), H back to START. 10.262: the squares are laid out at random again at
    // every lap (state.layout); this is the first layout, and the counts every layout has.
    boardCounts: { n: 30, E: 5, A: 14, X: 1, B: 28, R: 20, H: 1 },
    board: "",
    // Blue and red squares (10.262): a reel of points, any whole number in [min, max] (for a bet of 100; scaled by the bet).
    blue: { min: 200, max: 500, curve: 2 },
    red: { min: 100, max: 250 },
    // Every ball pays this many times the bet, on a closed number or an open one (10.262; before: 0 / missPay).
    ballPay: 1,
    // The ball gauge: each ball on an already open number adds 1; at gaugeMax the next ball is a closed number.
    gaugeMax: 10,
    // Passing START: a wheel of how many balls come (1–5; 1 most often).
    lapBalls: [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 4, 5],
    // 倍がけ: the multiplier of the roll, drawn when it is used (×2 80%, ×3 13%, ×5 5%, ×10 2%), and the most the
    // multiplier may add (times the bet) for each; a minus is made bigger by at most x2MinusCap times the bet.
    x2Odds: [[2, 80], [3, 13], [5, 5], [10, 2]],
    x2Caps: { 2: 5, 3: 8, 5: 12, 10: 20 },
    x2MinusCap: 5,
    // ガード (out of 100): blocks the minus 75, does not work 24 (the ガード is spent), スーパーガード 1 (blocks it and
    // spins the 確変 wheel).
    guardOdds: { block: 75, fail: 24, super: 1 },
    // The normal wheel: 40 slots from ×7 down to −×5 (one is a 確変 slot) (a minus takes that much more than the
    // bet). A ball slot gives a ball and nothing else (a ball that misses the card pays missPay);
    // a game slot starts a quick mini game paid in multiples of the bet; an event slot plays
    // blackjack, dice poker or chinchiro as an event square does.
    normal: {
      // (The same wheel for every bet: it pays multiples of the bet.)
      100: spread([
        // The top of the wheel is a 確変 slot: it starts the 確変 wheel below, which holds the
        // multiples these slots used to pay (×10, ×5, ×1.5, ×1) and more besides.
        ...KAKU(1),
        // Swings stay small: no plain slot takes or gives more than 2 times the bet (200 at a bet of 100; the 確変 wheel, the
        // games and the balls are the big ones). The plain slots are mostly plus, because the wheel as a whole (what the
        // ITEM, ball, STOP, ハイ＆ロー, card-game and 確変 slots are worth included) has to pay back about 0.90 of the bet
        // (see the test "pays back about 0.90"). It was 0.95 with five ×2 slots more: players won too much, so two ×2 became ×1.5. 10.115: the games are now valued at a 65% win rate (players do win about that often), which lifted the wheel to about 0.985, so one ×1.5 slot became −2.
        // 10.270 (owner's request): no minus, ×0 or ×1 slots; the item wheel is gone and each item is on this wheel
        // twice, once with ×1 and once with ×2; and 連打 (tap for 10 seconds, the taps × a 1–5 wheel).
        ...ITEMS(1), ...ITEMS(2),
        ...N(1.5, 7), ...N(2, 5),
        ...BALL(0, 2), ...GAME("stop", 2), ...GAME("rush", 2), ...N(0.5, 2), ...EVENT("dice"), ...EVENT("dice"), ...EVENT("chinchiro"), ...EVENT("chinchiro"),
      ]),
    },
    // Items: held as a count of each (itemMax in all). They are not sold. The item wheel decides
    // which one comes, and pays itemCash × the bet besides.
    itemMax: 99,
    // Every spin of the item wheel also pays this many times the bet.
    itemCash: 1.5,
    // 倍がけ doubles what a roll pays or takes, by at most this many times the bet.
    x2Cap: 5,
    items: {
      dice2: { name: "ダブルダイス" },
      dice3: { name: "トリプルダイス" },
      exact: { name: "ぴったり" },
      guard: { name: "ガード" },
      x2: { name: "倍がけ" },
    },
    // (10.262: three ハズレ slots: no item and no itemCash.)
    itemWheel: spread([...GET("dice2", 4), ...GET("dice3"), ...GET("exact"), ...GET("guard", 2), ...GET("x2", 2), { twice: true, items: ["guard", "x2"] }, { miss: true }, { miss: true }, { miss: true }]),
    // The 確変 wheel (after a 確変 slot of the normal wheel): x pays the bet × x; balls draws that
    // many balls one after another (each as any ball: it opens a number or pays missPay, and a
    // line made leads to the bingo wheels as usual). Tuned so the normal wheel as a whole pays
    // what it paid before the 確変 slots took its top slots.
    kakuhen: spread([
      ...N(4), ...N(5), ...N(6), ...N(8), ...N(10), ...N(12), ...N(14), ...N(16), ...N(20),
      { x: 0, balls: 4 }, { x: 0, balls: 4 }, { x: 0, balls: 4 },
    ]),
    // The hidden 確変 slot starts the 確変 wheel only 1 time in chanceOdds (otherwise it reads and pays its ×1.5 —
    // ×0 before 10.270 — like the other ×1.5 slots). Rare and big.
    chanceOdds: 4,
    // The event wheel's four choices, and what each result pays back as multiples of the bet.
    // 10.265: the blackjack slot became STOP five times in a row (owner's request), played as a mini game.
    events: ["stop5", "dice", "chinchiro", "ball"],
    eventPay: { lose: 0, push: 1, sure: 1 },
    // Balls are drawn from 1–NUMBERS; the two cards hold all but the special one. A ball on a
    // number that is already open pays this many times the bet instead.
    numbers: 99,
    missPay: 1.5,
    // A line made only of the player's own balls pays this many times more.
    soloBonus: 1.1,
    // A part of someone else's line not collected within owedDays is dropped, and the card keeps
    // at most owedMax people's parts (the oldest go first), so it cannot grow without end.
    owedDays: 30,
    owedMax: 200,
    // Accident wheel: take: multiples of the bet taken on top (0: safe), back: squares back, start: back to START.
    accident: [{ take: 5 }, { take: 4 }, { take: 3 }, { take: 2 }, { take: 3 }, { back: 3 }, { take: 2 }, { start: true }, { take: 3 }, { take: 0 }, { super: true }],
    // The super accident (the square on the board, and one slot of the accident wheel): −10 to −30 times the bet, the player's own balls off the card,
    // the bag emptied, nothing (SAFE), the 確変 wheel (LUCKY), or (10.262, in place of ヘルモード) −10 times the bet.
    superAccident: spread([{ take: 3 }, { take: 4 }, { take: 5 }, { take: 5 }, { take: 5 }, { resetBalls: true }, { resetItems: true }, { take: 0 }, { lucky: true }, { take: 10 }]),
    // Wheels after a line. x: multiples of what was bet since the last line.
    // A line pays this many times the bet whatever the wheel gives (the "bingo prize").
    bingoPrize: 7,
    // The prize roulette's number times the line bonuses (two lines at once, a line of one's own balls) is at most this:
    // at a bet of 100, 7 × 30 × 100 = 21,000, about the JACKPOT's cap.
    prizeCap: 30,
    // The bingo wheels' mini games score this many times their points, and pay at least bingoGameMin times
    // the bet (a miss, a slow tap or a wrong sum included) — 2 and 10 since 10.136 (1.5 and none before).
    bingoGameBoost: 2,
    bingoGameMin: 10,
    // Of the bingo prize, this part is shared by the balls on the line (the finisher's own balls
    // included); the rest is the finisher's.
    prizeShare: 1,
    // The bonus roulette (the second one) is the finisher's alone, nothing of it is shared.
    wheelShare: 0,
    // After a line: x pays the bet × x; game starts a mini game; miss is the bingo prize alone;
    // the super-jackpot chance leads to the second wheel, where back spins the first again.
    wheels: {
      // The special number: one wheel (the bet × x, or three more balls).
      special: spread([{ x: 10 }, { x: 10 }, { x: 15 }, { x: 20 }, { x: 20 }, { x: 30 }, { x: 30 }, { x: 0, balls: 6 }, { x: 0, balls: 6 }, { x: 30 }]),
      // After a line, two roulettes. The first one (prize) is shared: the bingo prize (bingoPrize × the bet, 100 for
      // each ball of the line at ×1) times the number it stops on, 1 to 10 (1 to 5 before 10.137), goes to the owners of the line's balls, and
      // only this one is multiplied by the line bonuses (two lines at once, a line of one's own balls). The second one
      // (bingo, the bonus roulette) is the finisher's alone.
      prize: spread([{ x: 1 }, { x: 1 }, { x: 1 }, { x: 1 }, { x: 1 }, { x: 2 }, { x: 2 }, { x: 3 }, { x: 5 }, { x: 10 }]),
      bingo: null, // (see bingoWheel)
      // (10.262: one SUPER JACKPOT slot, the other a ハズレ.)
      sjp: [{ jackpot: "sjp" }, { jackpot: "jp" }, { x: 20 }, { x: 30 }, { back: true }],
    },
    // Mini games, scored in points (multiplied like the line's other prizes):
    // timer – stop at 10 seconds: 1,000 less 5 for every 0.01 s off; tap / tapex – taps in 10
    // seconds × 10 / × 25; dice – three dice, the sum × 50; math – a sum of the chosen level (easy 600 / normal 1,000 / hard 3,000; 300 / 600 / 1,200 before 10.137).
    // Taps count up to `max` (12 a second is about as fast as a finger goes; a tapping tool
    // gains nothing past it).
    // stop / hilo are the normal squares' quick games, paid in multiples of the bet: stop the
    // light in the gold (perfect) or silver (good) part of the bar; say whether the next card is
    // higher or lower. In 早送り they are not played and pay `auto`.
    // The slots of the bingo wheel besides the jackpot and the super chance (10 slots in all).
    // (10.262: 暗算 is gone: its slot is a ハズレ.)
    // 10.270 (owner's request): no ハズレ and no mini games on the bingo wheels: ×points instead.
    // (Still 10 slots: the ハズレ became ×20, so the JACKPOT and the super chance stay 1 in 10.)
    wheelParts: { others: [{ x: 10 }, { x: 15 }, { x: 20 }, { x: 15 }, { x: 10 }, { x: 30 }, { x: 50 }, { x: 20 }] },
    // STOP (10.262): a level is drawn when it starts (70 / 25 / 5 in 100): stop once, twice in a row or five times in a
    // row; cleared it pays levels[n] times the bet, a miss pays nothing. (The old perfect / good / miss still settle.)
    games: { stop: { pay: { perfect: 2, good: 0.75, miss: 0, clear: 0 }, levels: { 1: 1.25, 2: 2, 5: 10 }, odds: [[1, 70], [2, 25], [5, 5]], auto: 0.5, seconds: 5 }, hilo: { pay: { win: 1.25, tie: 10, lose: 0 }, auto: 0.5 }, timer: { target: 10, max: 1000, per: 5 }, tap: { seconds: 10, per: 10, max: 400 }, tapex: { seconds: 10, per: 15, max: 400 }, rush: { seconds: 10, max: 400, rates: [1, 2, 3, 4, 5] }, dice: { count: 3, per: 50 }, math: { easy: { seconds: 15, prize: 600 }, normal: { seconds: 15, prize: 1000 }, hard: { seconds: 30, prize: 3000 } } },
  };
  RULES.normal[50] = RULES.normal[200] = RULES.normal[100];
  // The bonus roulette after the prize roulette: 10 slots, the finisher's alone (no line bonus on it).
  // Two JACKPOT slots; x pays the bet × x; the mini games score bingoGameBoost times their points.
  function bingoWheel(cost) {
    const others = RULES.wheelParts.others,
      // (10.262: one JACKPOT slot, the other a ハズレ.)
      list = [{ jackpot: "jp" }, { next: "sjp" }];
    for (const o of others) list.push(o.x ? { x: o.x } : o.miss ? { miss: true } : { ...o, boost: RULES.bingoGameBoost });
    return spread(list);
  }
  RULES.wheels.bingo = bingoWheel(100);
  // A layout: START at 0, then the counts of RULES.boardCounts in a random order (`random` given), or a fixed spread one.
  // mulberry32: a small, evenly spread generator from one seed (random(n) gives 0..n-1).
  const seeded = (seed) => (n) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
  function makeLayout(random) {
    const rest = [];
    for (const [k, n] of Object.entries(RULES.boardCounts)) for (let i = 0; i < n; i++) rest.push(k);
    if (random) {
      for (let i = rest.length - 1; i > 0; i--) {
        const j = random(i + 1);
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      return "S" + rest.join("");
    }
    return "S" + spread(rest.map((k) => ({ k }))).map((x) => x.k).join("");
  }
  RULES.board = makeLayout(null);
  const validLayout = (layout) => {
    if (typeof layout !== "string" || layout.length !== RULES.board.length || layout[0] !== "S") return false;
    const count = {};
    for (const ch of layout.slice(1)) count[ch] = (count[ch] || 0) + 1;
    return Object.entries(RULES.boardCounts).every(([k, n]) => count[k] === n) && Object.keys(count).every((k) => k in RULES.boardCounts);
  };
  const SIZE = RULES.board.length,
    CARD = 7,
    CARDS = 2,
    CELLS = CARD * CARD * CARDS;
  const KIND = { S: "start", n: "normal", E: "event", A: "accident", X: "super", B: "blue", R: "red", H: "home" };
  // The kind of square i: on a player's own layout (state.layout, 10.262), or the first one.
  const layoutOf = (state) => (state && validLayout(state.layout) ? state.layout : RULES.board);
  const kindAt = (i, state) => KIND[layoutOf(state)[i]];
  // (ヘルモード, which turned the squares round, is gone since 10.262: a state's `hell` is ignored.)
  const kindNow = (i, hell, state) => kindAt(i, state);
  // 16 lines on each card (7 rows, 7 columns, 2 diagonals): 32 in all, cells numbered card by card.
  const LINES = (() => {
    const lines = [],
      seq = [0, 1, 2, 3, 4, 5, 6];
    for (let card = 0; card < CARDS; card++) {
      const at = (r, c) => card * CARD * CARD + r * CARD + c;
      for (let i = 0; i < CARD; i++) {
        lines.push(seq.map((j) => at(i, j)));
        lines.push(seq.map((j) => at(j, i)));
      }
      lines.push(seq.map((j) => at(j, j)), seq.map((j) => at(j, CARD - 1 - j)));
    }
    return lines;
  })();
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const money = (n) => Math.round(n);

  // Fresh cards: the numbers 1–99 in random places, one of them (the special number) on neither card.
  function newCard(random) {
    const pool = Array.from({ length: RULES.numbers }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return { v: 2, cells: pool.slice(1, CELLS + 1), owners: Array(CELLS).fill(""), special: pool[0] };
  }
  // The card is shared, so anything read back is checked: the 98 numbers once each from 1–99 and a
  // special number that is not among them, ids of a sane length, and what is owed whole points.
  // (A card from before the second card, with 49 cells, is not valid: a new one takes its place.)
  const ID = (id) => typeof id === "string" && id.length > 0 && id.length <= 64;
  function validCard(card) {
    return (
      !!card &&
      card.v === 2 &&
      Array.isArray(card.cells) &&
      card.cells.length === CELLS &&
      card.cells.every((n) => Number.isInteger(n) && n >= 1 && n <= RULES.numbers) &&
      new Set(card.cells).size === CELLS &&
      (card.bets === undefined || (Array.isArray(card.bets) && card.bets.length === CELLS && card.bets.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000))) &&
      Number.isInteger(card.special) &&
      card.special >= 1 &&
      card.special <= RULES.numbers &&
      !card.cells.includes(card.special) &&
      Array.isArray(card.owners) &&
      card.owners.length === CELLS &&
      card.owners.every((o) => o === "" || ID(o)) &&
      (card.owed === undefined || validOwed(card.owed)) &&
      (card.owedAt === undefined || (!!card.owedAt && typeof card.owedAt === "object" && !Array.isArray(card.owedAt) && Object.entries(card.owedAt).every(([id, t]) => ID(id) && Number.isFinite(t))))
    );
  }
  const validOwed = (owed) =>
    !!owed && typeof owed === "object" && !Array.isArray(owed) && Object.entries(owed).every(([id, n]) => ID(id) && Number.isInteger(n) && n >= 0 && n <= 1e7);
  // After a change at time `at`: each part that grew is stamped, parts older than owedDays go,
  // and only the owedMax newest stay. `before` is the card the change was made on.
  function tidyOwed(card, before, at) {
    const owed = { ...(card.owed || {}) },
      stamp = { ...(card.owedAt || {}) };
    for (const id of Object.keys(stamp)) if (!(id in owed)) delete stamp[id];
    for (const [id, n] of Object.entries(owed)) if (n > (before?.owed?.[id] || 0) || !(id in stamp)) stamp[id] = at;
    const keep = Object.keys(owed)
      .filter((id) => at - stamp[id] <= RULES.owedDays * 864e5 && owed[id] > 0)
      .sort((a, b) => stamp[b] - stamp[a])
      .slice(0, RULES.owedMax);
    card.owed = Object.fromEntries(keep.map((id) => [id, owed[id]]));
    card.owedAt = Object.fromEntries(keep.map((id) => [id, stamp[id]]));
    return card;
  }
  // This player's part of other players' lines, taken off the card.
  function collect(sharedCard, me) {
    const card = clone(sharedCard),
      amount = card.owed?.[me] || 0;
    if (card.owed) delete card.owed[me];
    if (card.owedAt) delete card.owedAt[me];
    return { card, amount };
  }
  // The items a state holds: known ones only, at most itemMax.
  const isItem = (id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(RULES.items, id);
  const itemsOf = (state) => (Array.isArray(state?.items) ? state.items.filter(isItem).slice(0, RULES.itemMax) : []);
  // Which copy of a game is further on: counts a roll and a purchase (a save from before has only its rolls).
  const revOf = (state) => (Number.isFinite(state?.rev) && state.rev >= 0 ? state.rev : Number(state?.rolls) || 0);
  function newState() {
    return { v: 3, pos: 0, stake: 0, laps: 0, rolls: 0, bet: 0, won: 0, balls: 0, bingos: 0, best: 0, taps: 0, jps: 0, sjps: 0, shared: 0, pending: null, queue: [], bonus: [], jpWait: [], items: [], hell: 0, gauge: 0, rev: 0 };
  }
  // A player's own state; an older save (with its own card) keeps its place and counts.
  function valid(state) {
    return (
      !!state &&
      (state.v === 3 || state.v === 2) &&
      Number.isInteger(state.pos) &&
      state.pos >= 0 &&
      state.pos < SIZE &&
      ["stake", "laps", "rolls", "bet", "balls"].every((k) => Number.isFinite(state[k]) && state[k] >= 0) &&
      // What came back can be below 0: a minus slot or an accident takes more than the bet.
      Number.isFinite(state.won)
    );
  }
  const okXm = (m) => Number.isInteger(m) && Object.hasOwn(RULES.x2Caps, m);
  const okLevel = (l) => Number.isInteger(l) && Object.hasOwn(RULES.games.stop.levels, l);
  // The event games waiting in a batch: known games only, with a whole bet; anything else is dropped.
  const GAMES = ["blackjack", "dice", "chinchiro"];
  const cleanQueue = (queue) =>
    (Array.isArray(queue) ? queue : [])
      .filter((g) => g && GAMES.includes(g.game) && Number.isFinite(g.bet) && g.bet > 0 && g.bet <= 100000)
      .slice(0, 50)
      .map((g) => ({ game: g.game, bet: Math.floor(g.bet), ...(g.plain === true ? { plain: true } : {}), ...(g.x2 === true ? { x2: true, ...(okXm(g.xm) ? { xm: g.xm } : {}) } : {}) }));
  // A game kept in a save (pending, bonus): a multiplier or a STOP level that is not one of the rules' own is dropped
  // (a save is not trusted: an inherited name such as "constructor" would make the pay NaN).
  const tidyGame = (g) => {
    if (!g || typeof g !== "object" || Array.isArray(g)) return g;
    const out = { ...g };
    if ("xm" in out && !okXm(out.xm)) delete out.xm;
    if ("level" in out && !okLevel(out.level)) delete out.level;
    if ("rate" in out && !RULES.games.rush.rates.includes(out.rate)) delete out.rate;
    // (10.270: the bet and the multiple too — a save is not trusted: a mult of a million would pay a million times)
    if ("bet" in out && ![50, 100, 200].includes(out.bet)) out.bet = 100;
    if ("mult" in out && ![1, 1.5, 2].includes(out.mult)) out.mult = 1;
    return out;
  };
  function upgrade(state) {
    const { card, marks, lines, cards, layout, ...rest } = state;
    const count = (k) => (Number.isFinite(rest[k]) && rest[k] >= 0 ? rest[k] : 0);
    return { ...newState(), ...rest, v: 3, queue: cleanQueue(rest.queue), pending: rest.pending ? tidyGame(rest.pending) : rest.pending ?? null, bingos: count("bingos"), best: count("best"), taps: Math.min(RULES.games.rush.max, Math.floor(count("taps"))), jps: count("jps"), sjps: count("sjps"), shared: count("shared"), bonus: Array.isArray(rest.bonus) ? rest.bonus.map(tidyGame) : [], items: itemsOf({ items: [...itemsOf(rest), ...(count("guard") > 0 ? ["guard"] : [])] }), hell: 0, ...(validLayout(layout) ? { layout } : {}), gauge: Number.isInteger(rest.gauge) && rest.gauge >= 0 && rest.gauge <= RULES.gaugeMax ? rest.gauge : 0, rev: revOf(rest), jpWait: Array.isArray(rest.jpWait) ? rest.jpWait.filter((k) => k === "jp" || k === "sjp") : [] };
  }
  const isOpen = (card, i) => card.owners[i] !== "";
  const reach = (card) => LINES.map((_, i) => i).filter((i) => LINES[i].filter((c) => !isOpen(card, c)).length === 1);
  const pick = (list, random) => {
    const index = random(list.length);
    return { index, slot: list[index] };
  };

  // A ball is drawn from 1–99. The special number spins the special wheel; any other number is on
  // a card: closed, it opens in the player's name and any finished lines pay; already open, it
  // pays missPay × the bet.
  // 10.262: every ball pays ballPay × the bet (on a closed number, an open one or the special one), and the gauge:
  // a ball on an open number fills it by 1; when it is full, the ball is drawn from the closed numbers (then it empties).
  function ball(state, card, me, random, events, bet) {
    const pay = money(bet * RULES.ballPay);
    let number = random(RULES.numbers) + 1,
      sure = false;
    const gauge = Number.isInteger(state.gauge) ? state.gauge : 0;
    if (gauge >= RULES.gaugeMax) {
      const closed = card.cells.filter((n, c) => !isOpen(card, c));
      if (closed.length) {
        number = closed[random(closed.length)];
        sure = true;
      }
      state.gauge = 0;
    }
    state.balls++;
    if (number === card.special) {
      events.push({ t: "ball", number, cell: -1, special: true, amount: pay });
      return pay + spinSpecial(state, card, me, random, events, bet);
    }
    const cell = card.cells.indexOf(number);
    if (isOpen(card, cell)) {
      state.gauge = Math.min(RULES.gaugeMax, (Number.isInteger(state.gauge) ? state.gauge : 0) + 1);
      events.push({ t: "ball", number, cell: -1, miss: true, amount: pay, gauge: state.gauge });
      return pay;
    }
    card.owners[cell] = me;
    card.bets = Array.isArray(card.bets) && card.bets.length === CELLS ? card.bets : Array(CELLS).fill(0);
    card.bets[cell] = bet;
    events.push({ t: "ball", number, cell, owner: me, amount: pay, ...(sure ? { sure: true } : {}), gauge: state.gauge || 0 });
    const lines = LINES.map((_, i) => i).filter((i) => LINES[i].every((c) => isOpen(card, c)));
    if (!lines.length) return pay;
    const cleared = [...new Set(lines.flatMap((l) => LINES[l]))],
      solo = cleared.every((c) => card.owners[c] === me),
      mult = (lines.length > 1 ? lines.length + 1 : 1) * (solo ? RULES.soloBonus : 1);
    // What each player's balls on the finished lines were bet at (a ball with no bet recorded
    // counts as 100): the prize is shared by these, so a ball earns by its own bet.
    const weight = (c) => card.bets[c] || 100,
      balls = {};
    for (const c of cleared) balls[card.owners[c]] = (balls[card.owners[c]] || 0) + weight(c);
    state.stake = 0;
    state.bingos += lines.length;
    events.push({ t: "line", lines, cells: [...cleared], count: lines.length, solo, mult });
    // What the balls share is worth the average bet of the balls on the line; what the finisher
    // keeps is worth the finishing roll's own bet. So everyone is paid by their own bet.
    const total = cleared.reduce((a, c) => a + weight(c), 0),
      avg = total / cleared.length;
    const gain = spinLine(state, card, bet, avg, mult, random, events, me, balls, total);
    // The finished lines start again: their balls leave (the numbers stay).
    for (const c of cleared) {
      card.owners[c] = "";
      card.bets[c] = 0;
    }
    events.push({ t: "reset", cells: [...cleared] });
    return pay + gain;
  }
  // The special number: its own wheel. x pays the bet × x, balls draws that many more balls, a
  // jackpot waits for the screen to pay it (as after a line).
  function spinSpecial(state, card, me, random, events, bet) {
    const slots = RULES.wheels.special,
      { index, slot } = pick(slots, random);
    const event = { t: "wheel", wheel: "special", slots, index, base: bet };
    events.push(event);
    let gain = 0;
    if (slot.x) {
      gain += money(bet * slot.x);
      event.amount = gain;
    }
    if (slot.jackpot) {
      state[slot.jackpot === "jp" ? "jps" : "sjps"]++;
      state.jpWait = (state.jpWait || []).concat([slot.jackpot]);
      events.push({ t: "jackpot", kind: slot.jackpot });
    }
    for (let b = 0; b < (slot.balls || 0); b++) gain += ball(state, card, me, random, events, bet);
    return gain;
  }
  // A line: the bingo prize, shared by the balls on it (others' parts go to card.owed, the
  // rounding stays with the finisher), then the wheel. A mini game is queued in state.bonus and
  // played on the screen (settleBonus); a jackpot waits in state.jpWait for the screen to pay.
  function spinLine(state, card, bet, avg, mult, random, events, me, balls, count) {
    const grid = RULES.costs.reduce((best, c) => (Math.abs(c - bet) < Math.abs(best - bet) ? c : best));
    // `unit` is what one bet of 1 is worth for the balls (the average) and for the finisher (the roll's bet):
    // the shared `part` of the amount goes to the players by their balls' bets, the rest is the finisher's.
    // Returns what stays with the finisher and the others' shares.
    const share = (x, part) => {
      const pool = money(avg * x * part),
        shares = {},
        bonus = money(bet * x * (1 - part));
      let given = 0;
      for (const [id, n] of Object.entries(balls)) {
        if (id === me) continue;
        shares[id] = Math.floor((pool * n) / count);
        if (!shares[id]) continue;
        given += shares[id];
        card.owed = card.owed || {};
        card.owed[id] = Math.min(1e7, (card.owed[id] || 0) + shares[id]);
      }
      return { kept: pool - given + bonus, total: pool + bonus, shares };
    };
    // The prize roulette: the bingo prize times 1 to 5, shared by the balls of the line (and the line bonuses).
    // The number times the line bonuses is at most prizeCap (×10 on four lines at once would be 385 times the bet).
    const pick1 = pick(RULES.wheels.prize, random);
    mult = Math.min(mult, RULES.prizeCap / pick1.slot.x);
    const split = share(RULES.bingoPrize * pick1.slot.x * mult, RULES.prizeShare);
    let gain = split.kept;
    events.push({ t: "wheel", wheel: "prize", slots: RULES.wheels.prize, index: pick1.index, base: bet, mult, amount: split.kept, total: split.total, shares: split.shares });
    events.push({ t: "prize", amount: gain, total: split.total, shares: split.shares, mult, x: pick1.slot.x });
    // The bonus roulette: the finisher's alone.
    for (let wheel = "bingo"; wheel; ) {
      const slots = RULES.wheels[wheel],
        { index, slot } = pick(slots, random);
      const event = { t: "wheel", wheel, slots, index, base: bet };
      events.push(event);
      wheel = null;
      if (slot.next) wheel = slot.next;
      else if (slot.back) wheel = "bingo";
      else if (slot.jackpot) {
        state[slot.jackpot === "jp" ? "jps" : "sjps"]++;
        // Paid by the screen from the casino's pot (CasinoJackpot.win), which may have to wait
        // for the network; until then it stays here.
        state.jpWait = (state.jpWait || []).concat([slot.jackpot]);
        events.push({ t: "jackpot", kind: slot.jackpot });
      }
      else if (slot.game) {
        // A mini game is not multiplied by the lines (or the solo bonus): only by bingoGameBoost.
        state.bonus = (state.bonus || []).concat([{ game: slot.game, mult: slot.boost ?? RULES.bingoGameBoost, bet: grid }]);
        events.push({ t: "bonus", game: slot.game, mult: slot.boost ?? RULES.bingoGameBoost });
      } else if (slot.x) {
        const kept = money(bet * slot.x);
        Object.assign(event, { amount: kept, total: kept, shares: {} });
        gain += kept;
      }
    }
    return gain;
  }

  // Points for a mini game from what was done: seconds stopped at, taps, the face, right or not.
  // `bet`: the bet of the roll that started the game (every score is a multiple of the bet / 100).
  function gameScore(game, done, bet = 100, level = 1) {
    const g = RULES.games[game],
      scale = bet / 100;
    if (game === "timer") return Number.isFinite(Number(done)) ? money(Math.max(0, g.max - Math.round(Math.abs(Number(done) - g.target) * 100) * g.per) * scale) : 0;
    // 連打 of the normal wheel (10.270): the taps × the rate its wheel stopped on, in points (for a bet of 100).
    if (game === "rush") return money(Math.min(g.max, Math.max(0, Math.floor(Number(done) || 0))) * (RULES.games.rush.rates.includes(level) ? level : 1) * scale);
    if (game === "tap" || game === "tapex") return money(Math.min(g.max, Math.max(0, Math.floor(Number(done) || 0))) * g.per * scale);
    // dice: the sum of the three dice (3 to 18); math: the level that was answered right (true = the old 500).
    if (game === "dice") return money(Math.min(6 * g.count, Math.max(0, Math.floor(Number(done) || 0))) * g.per * scale);
    if (game === "math") return done === true ? money(500 * scale) : Object.prototype.hasOwnProperty.call(g, done) ? money(g[done].prize * scale) : 0;
    if (game === "stop" && done === "clear") return money(bet * g.levels[okLevel(level) ? level : 1]);
    if (game === "stop" || game === "hilo") return money(bet * (done === "auto" ? g.auto : g.pay[done] || 0));
    return 0;
  }
  // What a mini game pays for a score: × its multiple, and doubled when 倍がけ was used on the roll (by at most x2Cap × the bet).
  // The games of the bingo wheels (timer, tap, tapex, dice, math) pay at least bingoGameMin × the bet; the normal
  // squares' quick games (stop, hilo) have no floor.
  const BINGO_GAMES = new Set(["timer", "tap", "tapex", "dice", "math"]);
  // 10.262: × the multiplier drawn (xm: 2, 3, 5 or 10; an old save's is 2), the extra capped by x2Caps.
  const xmOf = (game) => (okXm(game.xm) ? game.xm : 2);
  const x2Extra = (net, m, bet) => Math.max(-RULES.x2MinusCap * bet, Math.min((RULES.x2Caps[m] || RULES.x2Cap) * bet, Math.round(net * (m - 1))));
  function bonusGain(game, score) {
    const floor = BINGO_GAMES.has(game.game) ? money(RULES.bingoGameMin * (game.bet || 100)) : 0,
      base = Math.max(floor, money(score * game.mult));
    return game.x2 ? base + x2Extra(base, xmOf(game), game.bet || 100) : base;
  }
  // The next event game of a batch: it moves from state.queue to state.pending (played and settled as any other).
  function nextQueued(before) {
    const queue = Array.isArray(before.queue) ? before.queue : [];
    if (before.pending || !queue.length) throw Error("nothing queued");
    const state = clone(before);
    state.queue = cleanQueue(state.queue);
    if (!state.queue.length) throw Error("nothing queued");
    state.pending = state.queue.shift();
    state.rev = revOf(before) + 1;
    return state;
  }
  // The first mini game waiting, finished with what was done; done === null when it was left.
  function settleBonus(before, done) {
    if (!before.bonus?.length) throw Error("no bonus");
    const state = clone(before),
      [game, ...rest] = state.bonus,
      score = done === null ? 0 : gameScore(game.game, done, game.bet || 100, game.game === "rush" ? game.rate : game.level || 1),
      gain = bonusGain(game, score);
    state.bonus = rest;
    state.won += gain;
    state.rev = revOf(before) + 1;
    state.best = Math.max(state.best || 0, gain);
    // The most taps in one 連打 (10.282), for the カジノ ranking.
    if (done !== null && (game.game === "tap" || game.game === "tapex" || game.game === "rush")) state.taps = Math.max(Number(state.taps) || 0, Math.min(RULES.games[game.game].max, Math.max(0, Math.floor(Number(done) || 0))));
    return { state, events: [{ t: "bonusResult", game: game.game, score, mult: game.mult, amount: gain }], gain };
  }
  // A sum for the mental-arithmetic game, by level. easy: one step with two-digit numbers; normal: middle-school
  // level, whole numbers, negatives allowed; hard: bigger numbers and two or three steps.
  function sum(random, level = "normal") {
    const n = (lo, hi) => lo + random(hi - lo + 1);
    if (level === "easy") {
      const kind = random(3);
      if (kind === 0) {
        const a = n(11, 69), b = n(11, 69);
        return { text: a + " + " + b, answer: a + b };
      }
      if (kind === 1) {
        const a = n(3, 12), b = n(3, 12);
        return { text: a + " × " + b, answer: a * b };
      }
      const a = n(40, 99), b = n(11, 39);
      return { text: a + " − " + b, answer: a - b };
    }
    if (level === "hard") {
      // Much harder since 10.137 (and it pays 3,000 for 30 seconds): two two-digit products, three-digit numbers, four steps.
      const kind = random(4);
      if (kind === 0) {
        const a = n(23, 89), b = n(13, 49), c = n(13, 69), d = n(12, 39);
        return { text: a + " × " + b + " − " + c + " × " + d, answer: a * b - c * d };
      }
      if (kind === 1) {
        const a = n(120, 480), b = n(120, 480), c = n(6, 19), d = n(11, 49), e = n(3, 9);
        return { text: "(" + a + " − " + b + ") × " + c + " + " + d + " × " + e, answer: (a - b) * c + d * e };
      }
      if (kind === 2) {
        const a = n(12, 35), b = n(6, 19), c = n(3, 9), d = n(101, 999);
        return { text: a + " × " + b + " × " + c + " − " + d, answer: a * b * c - d };
      }
      const b = n(6, 19), q = n(21, 89), c = n(11, 49), d = n(12, 39);
      return { text: b * q + " ÷ " + b + " + " + c + " × " + d, answer: q + c * d };
    }
    const kind = random(5);
    if (kind === 0) {
      const a = n(2, 30), b = n(2, 30), c = n(2, 9), plus = random(2);
      return { text: "(" + a + (plus ? " + " : " − ") + b + ") × " + c, answer: (plus ? a + b : a - b) * c };
    }
    if (kind === 1) {
      const a = n(2, 12), b = n(2, 12), d = n(2, 9), k = n(2, 12), plus = random(2);
      return { text: a + " × " + b + (plus ? " + " : " − ") + d * k + " ÷ " + d, answer: plus ? a * b + k : a * b - k };
    }
    if (kind === 2) {
      const a = n(2, 15), b = n(2, 9), c = n(2, 60);
      return { text: "−" + a + " × " + b + " + " + c, answer: -a * b + c };
    }
    if (kind === 3) {
      const a = n(10, 60), b = n(2, 9), c = n(2, 15), d = n(2, 15);
      return { text: a + " − " + b + " × (" + c + " − " + d + ")", answer: a - b * (c - d) };
    }
    const a = n(2, 9), b = n(2, 9), c = n(2, 9);
    return { text: "(−" + a + ") × (−" + b + ") − " + c + " × " + c, answer: a * b - c * c };
  }

  // One roll. Returns the new state, the events in order and what was paid out (gain, which
  // can be below 0 after an accident). On an event square the roll stops with state.pending set;
  // the game is played on the screen and finished with settle().
  // `card` is the shared card as it is now; the result carries the card as it is after the roll.
  // `use`: { items: [ids to use before this roll], face: 1-6 for ぴったり }.
  function roll(before, sharedCard, cost, random, me = "me", use = {}) {
    if (!RULES.costs.includes(cost)) throw Error("bad cost");
    // まとめて振る (use.batch): the mini games waiting in state.bonus do not stop the next roll, and an event game that
    // would start is put in state.queue instead of state.pending, to be played one by one afterwards. A game
    // waiting on the screen (state.pending) or a queue left from before still stops a roll that is not part of a batch.
    const batch = use?.batch === true;
    if (before.pending || (!batch && (before.bonus?.length || before.queue?.length))) throw Error("a game is waiting");
    const state = clone(before),
      card = clone(sharedCard),
      events = [];
    let gain = 0;
    // An event game to play: now (on the screen), or in a batch, later in turn.
    const wait = (game) => {
      if (batch) state.queue = [...(Array.isArray(state.queue) ? state.queue : []), game];
      else state.pending = game;
    };
    state.rev = revOf(before) + 1;
    state.rolls++;
    state.bet += cost;
    state.stake += cost;
    // The items used for this roll leave the bag (each of the five once, and not two kinds of dice).
    state.items = itemsOf(state);
    const picked = {};
    for (const id of Array.isArray(use?.items) ? use.items : []) {
      const at = state.items.indexOf(id);
      // (ガード is not used before a roll: it is spent on a minus with use.guard, below.)
      if (at < 0 || picked[id] || id === "guard") throw Error("no such item");
      picked[id] = true;
      state.items.splice(at, 1);
    }
    if ((picked.dice2 ? 1 : 0) + (picked.dice3 ? 1 : 0) + (picked.exact ? 1 : 0) > 1) throw Error("two kinds of dice");
    // 倍がけ is used alone (10.262): no other item, not even a ガード on a minus.
    if (picked.x2 && (Object.keys(picked).length > 1 || use?.guard === true)) throw Error("x2 alone");
    // Its multiplier, drawn now: ×2 / ×3 / ×5 / ×10.
    let mult = 1;
    if (picked.x2) {
      let r = random(100);
      for (const [m, w] of RULES.x2Odds) {
        if (r < w) {
          mult = m;
          break;
        }
        r -= w;
      }
      events.push({ t: "item", id: "x2" }, { t: "mult", m: mult });
    }
    // The balls this roll draws (and what they pay, lines included) are counted apart: 倍がけ doubles the balls, and
    // does not multiply their money as well.
    const dbl = picked.x2 ? 2 : 1;
    let ballGain = 0;
    // (returns what they paid; the caller adds it to gain — never `gain += f()` with an f that changes gain itself)
    const balls = (n) => {
      let got = 0;
      for (let b = 0; b < n; b++) {
        const g = ball(state, card, me, random, events, cost);
        ballGain += g;
        got += g;
      }
      return got;
    };
    // The balls of a 確変 wheel (its run, LUCKY, a スーパーガード) go the same way: doubled under 倍がけ, not multiplied.
    const runBalls = (n) => balls(n * dbl);
    if (picked.exact && !(Number.isInteger(use.face) && use.face >= 1 && use.face <= 6)) throw Error("bad face");
    let die;
    if (picked.exact) {
      die = use.face;
      events.push({ t: "item", id: "exact" });
      events.push({ t: "die", value: die, exact: true });
    } else if (picked.dice2 || picked.dice3) {
      // Two or three dice: the sum moves the piece.
      const count = picked.dice3 ? 3 : 2,
        values = Array.from({ length: count }, () => random(6) + 1);
      die = values.reduce((n, v) => n + v, 0);
      events.push({ t: "item", id: picked.dice3 ? "dice3" : "dice2" });
      events.push({ t: "die", value: die, values });
    } else {
      die = random(6) + 1;
      events.push({ t: "die", value: die });
    }
    // ガード: spent on the first minus of the roll (a minus slot, an accident, a super accident slot), once,
    // when the player says so (use.guard): the minus does nothing and one ガード leaves the bag. A roll with no
    // minus keeps it. Every minus is announced with a `minus` event, so the player can be asked.
    if (use?.guard === true && !state.items.includes("guard")) throw Error("no such item");
    // 10.262: a ガード works 75 times in 100, does not work 24 (it is spent all the same), and is a スーパーガード once
    // (the minus does nothing and the 確変 wheel spins). note() returns whether the minus is blocked.
    const gate = {
      seen: false,
      runBalls,
      open: () => !gate.seen && use?.guard === true && state.items.includes("guard"),
      note(kind, info, tried) {
        gate.seen = true;
        events.push({ t: "minus", kind, ...info });
        if (!tried) return false;
        state.items.splice(state.items.indexOf("guard"), 1);
        const r = random(100),
          odds = RULES.guardOdds;
        if (r < odds.block) {
          events.push({ t: "guarded" });
          return true;
        }
        if (r < odds.block + odds.fail) {
          events.push({ t: "guardFail" });
          return false;
        }
        events.push({ t: "guarded", super: true });
        gain += spinKakuhen(state, card, me, random, events, cost, runBalls);
        return true;
      },
    };
    state.hell = 0;
    for (let s = 0; s < die; s++) {
      state.pos = (state.pos + 1) % SIZE;
      events.push({ t: "step", to: state.pos });
      if (state.pos === 0) {
        // Passing START (10.262): the squares are laid out again, and a wheel says how many balls come (1–5).
        state.laps++;
        // (one draw seeds the shuffle, so a roll's draws stay few and a test can fix them)
        state.layout = makeLayout(seeded(random(2147483647)));
        events.push({ t: "lap", layout: state.layout });
        const k = pick(RULES.lapBalls, random);
        events.push({ t: "wheel", wheel: "lapballs", slots: RULES.lapBalls, index: k.index, base: cost });
        gain += balls(k.slot * dbl);
      }
    }
    const kind = kindAt(state.pos, state);
    events.push({ t: "land", square: state.pos, kind });
    if (kind === "normal" || kind === "start") {
      const slots = RULES.normal[cost],
        { index, slot } = pick(slots, random);
      // A minus slot: the player may spend a ガード on it (it then pays nothing).
      const minus = slot.x < 0,
        spin = { t: "wheel", wheel: "normal", slots, index, base: cost, amount: money(cost * slot.x) };
      events.push(spin);
      const blocked = minus && !gate.seen && gate.note("roulette", { amount: money(cost * -slot.x) }, gate.open());
      const amount = blocked ? 0 : money(cost * slot.x);
      spin.amount = amount;
      gain += amount;
      if (slot.item) gain += spinItem(state, random, events, cost, dbl);
      // 10.270: an item on the wheel itself (×2 under 倍がけ). (10.309) A slot's ×2 also gives the item twice (players
      // read 「ガード×2」 as two items): as many as the slot's ×, times 倍がけ. The bet × x is paid as before.
      if (slot.give)
        for (let k = 0, n = Math.max(1, Math.round(Number(slot.x) || 1)) * dbl; k < n; k++) {
          const entry = { t: "itemGet", id: slot.give, amount: 0, wheel: true, ...(k ? { twice: true } : {}) };
          if (state.items.length < RULES.itemMax) state.items.push(slot.give);
          else entry.full = true;
          events.push(entry);
        }
      if (slot.ball) gain += balls(dbl);
      if (slot.kakuhen) spin.chance = random(RULES.chanceOdds) === 0;
      if (slot.kakuhen && spin.chance) gain += spinKakuhen(state, card, me, random, events, cost, runBalls);
      if (slot.game) {
        // 倍がけ used on this roll doubles the game's result (settleBonus), not only this roll's pay.
        // STOP (10.262): its level is drawn now (once, twice or five times in a row).
        let level, rate;
        // 連打 (10.270): its rate (×1–5) is drawn now, and shown on its own wheel when the game starts.
        if (slot.game === "rush") rate = RULES.games.rush.rates[random(RULES.games.rush.rates.length)];
        if (slot.game === "stop") {
          let r = random(100);
          for (const [l, w] of RULES.games.stop.odds) {
            if (r < w) {
              level = l;
              break;
            }
            r -= w;
          }
        }
        state.bonus = (state.bonus || []).concat([{ game: slot.game, mult: 1, bet: cost, ...(level ? { level } : {}), ...(rate ? { rate } : {}), ...(picked.x2 ? { x2: true, xm: mult } : {}) }]);
        events.push({ t: "bonus", game: slot.game, mult: 1, ...(level ? { level } : {}), ...(rate ? { rate } : {}) });
      }
      if (slot.event) {
        // A plain game for the bet: a win pays as the game does, a loss takes the bet, no ball.
        wait({ game: slot.event, bet: cost, plain: true, ...(picked.x2 ? { x2: true, xm: mult } : {}) });
        events.push({ t: "game", game: slot.event, bet: cost, plain: true, ...(batch ? { queued: true } : {}) });
      }
    } else if (kind === "accident") {
      const { index, slot } = pick(RULES.accident, random);
      events.push({ t: "wheel", wheel: "accident", slots: RULES.accident, index, base: cost });
      const bad = slot.start || slot.back || slot.take;
      const blocked = !slot.super && bad ? gate.note("accident", slot.take ? { amount: money(cost * slot.take) } : slot.back ? { back: slot.back } : { start: true }, gate.open()) : false;
      if (slot.super) {
        // The accident wheel's own way to the super accident wheel.
        // (gate.note may add a スーパーガード's wheel to gain while spinSuper runs: its result is added after)
        const g = spinSuper(state, card, me, random, events, cost, gate);
        gain += g;
      } else if (blocked) {
        // (ガード spent: nothing happens.)
      } else if (slot.start) {
        state.pos = 0;
        events.push({ t: "back", to: 0 });
      } else if (slot.back) {
        state.pos = Math.max(0, state.pos - slot.back);
        events.push({ t: "back", to: state.pos, by: slot.back });
      } else if (slot.take) {
        const amount = money(cost * slot.take);
        gain -= amount;
        events.push({ t: "take", amount });
      }
    } else if (kind === "super") {
      const g = spinSuper(state, card, me, random, events, cost, gate);
      gain += g;
    } else if (kind === "blue" || kind === "red") {
      // 10.262: a reel of points (any whole number in the range, scaled by the bet).
      // 10.263: with a curve, the small amounts come most (blue: mostly near +100, seldom near +500): one draw u in
      // [0, 1), raised to the curve, picks the step.
      const r = RULES[kind],
        steps = r.max - r.min + 1,
        step = r.curve ? Math.min(steps - 1, Math.floor(steps * Math.pow(random(1000000) / 1000000, r.curve))) : random(steps),
        amount = money(((r.min + step) * cost) / 100);
      events.push({ t: "reel", kind, amount });
      if (kind === "blue") gain += amount;
      else if (!gate.note("red", { amount }, gate.open())) {
        gain -= amount;
        events.push({ t: "take", amount, red: true });
      }
    } else if (kind === "home") {
      // Back to START: no ガード, and it is not a lap (no balls, the layout stays).
      state.pos = 0;
      events.push({ t: "back", to: 0, home: true });
    } else {
      const { index, slot } = pick(RULES.events, random);
      events.push({ t: "wheel", wheel: "event", slots: RULES.events, index, base: cost });
      if (slot === "stop5") {
        state.bonus = (state.bonus || []).concat([{ game: "stop", mult: 1, bet: cost, level: 5, ...(picked.x2 ? { x2: true, xm: mult } : {}) }]);
        events.push({ t: "bonus", game: "stop", mult: 1, level: 5 });
      } else if (slot === "ball") {
        const amount = money(cost * RULES.eventPay.sure);
        gain += amount;
        events.push({ t: "sure", amount });
        gain += balls(dbl);
      } else {
        wait({ game: slot, bet: cost, ...(picked.x2 ? { x2: true, xm: mult } : {}) });
        events.push({ t: "game", game: slot, bet: cost, ...(batch ? { queued: true } : {}) });
      }
    }
    // 倍がけ: what this roll paid or took (the balls and wheels it ran; not a part of a line owed to
    // others, a jackpot, or an event game settled afterwards) counts twice, by at most x2Cap times the bet.
    // 10.262: × the multiplier drawn (balls apart: they were doubled instead); the most it adds grows with it, a minus
    // grows by at most x2MinusCap × the bet.
    if (picked.x2) {
      const rest = gain - ballGain,
        extra = x2Extra(rest, mult, cost);
      events.push({ t: "x2", m: mult, amount: extra, ...(state.pending?.x2 || state.bonus?.some((b) => b.x2) || (batch && state.queue?.some((g) => g.x2)) ? { later: true } : {}) });
      gain += extra;
    }
    state.won += gain;
    state.best = Math.max(state.best || 0, gain);
    return { state, card, events, gain, cost };
  }
  // The super accident wheel (10 slots). `gate`: a ガード may be spent on a bad slot. Returns what it paid (below 0: took).
  function spinSuper(state, card, me, random, events, cost, gate) {
    let gain = 0;
    const { index, slot } = pick(RULES.superAccident, random);
    events.push({ t: "wheel", wheel: "super", slots: RULES.superAccident, index, base: cost });
    const bad = slot.take || slot.resetBalls || slot.resetItems;
    if (bad && !gate.seen && gate.note("super", slot.take ? { amount: money(cost * slot.take) } : slot.resetBalls ? { balls: true } : { items: true }, gate.open())) return 0;
    if (slot.take) {
      const amount = money(cost * slot.take);
      gain -= amount;
      events.push({ t: "take", amount });
    } else if (slot.resetBalls) {
      const cells = [];
      card.owners.forEach((owner, c) => owner === me && cells.push(c));
      for (const c of cells) {
        card.owners[c] = "";
        if (Array.isArray(card.bets)) card.bets[c] = 0;
      }
      events.push({ t: "reset", cells, own: true });
    } else if (slot.resetItems) {
      events.push({ t: "itemsLost", count: itemsOf(state).length });
      state.items = [];
    } else if (slot.lucky) {
      gain += spinKakuhen(state, card, me, random, events, cost, gate.runBalls);
    }
    return gain;
  }
  // The 確変 wheel: the bet × x, or a run of balls. (Started by the hidden slot of the normal wheel, or by LUCKY.)
  function spinKakuhen(state, card, me, random, events, cost, runBalls = null) {
    const k = pick(RULES.kakuhen, random),
      pay = money(cost * k.slot.x);
    let gain = pay;
    events.push({ t: "wheel", wheel: "kakuhen", slots: RULES.kakuhen, index: k.index, base: cost, amount: pay });
    if (runBalls) gain += runBalls(k.slot.balls || 0);
    else for (let b = 0; b < (k.slot.balls || 0); b++) gain += ball(state, card, me, random, events, cost);
    return gain;
  }
  // The item wheel: the item goes into the bag (counted ×n; a full bag gets none) and itemCash × the bet is paid besides.
  // `times`: 2 under 倍がけ (the item comes twice; the cash once, the multiplier counts it).
  function spinItem(state, random, events, cost, times = 1) {
    const slots = RULES.itemWheel,
      { index, slot } = pick(slots, random),
      cash = money(cost * RULES.itemCash);
    events.push({ t: "wheel", wheel: "item", slots, index, base: 0 });
    // A ハズレ (10.262): nothing, no cash either.
    if (slot.miss) {
      events.push({ t: "itemMiss" });
      return 0;
    }
    // The 「2個」 slot gives the two items it shows (ガード and 倍がけ).
    const got = [].concat(...Array(times).fill(slot.twice ? slot.items : [slot.item]));
    got.forEach((id, k) => {
      const entry = { t: "itemGet", id, amount: k ? 0 : cash };
      if (state.items.length < RULES.itemMax) state.items.push(id);
      else entry.full = true;
      if (slot.twice) entry.twice = true;
      events.push(entry);
    });
    return cash;
  }
  // The end of an event game: m is the game's own result as multiples of the bet (1 even money,
  // 1.5 a blackjack, 0 a push, below 0 a loss). A win pays bet × (1 + m) and gives a ball, a
  // push gives the bet back and a loss gives back half. A game from a normal square (`plain`)
  // is a plain bet: no ball, and a loss gives nothing back.
  function settle(before, sharedCard, m, random, me = "me") {
    if (!before.pending) throw Error("no event");
    const state = clone(before),
      card = clone(sharedCard),
      events = [],
      bet = state.pending.bet,
      plain = state.pending.plain === true,
      x2 = state.pending.x2 === true,
      xm = xmOf(state.pending);
    state.pending = null;
    let gain, gameNet;
    if (m > 0) {
      gain = money(bet * (1 + m));
      gameNet = gain - bet;
      events.push({ t: "result", outcome: "win", amount: gain, net: gain - bet });
      // (a game started under 倍がけ gives two balls, as the roll's own balls come double)
      if (!plain) for (let b = 0; b < (x2 ? 2 : 1); b++) gain += ball(state, card, me, random, events, bet);
    } else if (m === 0) {
      gain = money(bet * RULES.eventPay.push);
      gameNet = gain - bet;
      events.push({ t: "result", outcome: "push", amount: gain, net: gain - bet });
    } else {
      // A loss costs the bet and, as in the casino, what the game loses beyond it (a double, a ヒフミ ×2, a
      // parent's ゾロ目 ×3): the bet is already paid, so a loss of ×2 pays back −1 × the bet.
      gain = money(bet * (1 + m));
      gameNet = gain - bet;
      events.push({ t: "result", outcome: "lose", amount: gain, net: gain - bet });
    }
    // 倍がけ used on the roll that started the game: the game's own result (what it paid or took besides the bet) counts twice.
    if (x2) {
      const extra = x2Extra(gameNet, xm, bet);
      gain += extra;
      events.push({ t: "x2", m: xm, amount: extra });
    }
    state.won += gain;
    state.best = Math.max(state.best || 0, gain);
    // A settled game counts as a change of the save (as a roll does), so a copy on another device from before it is
    // not taken for the newer one and the game played again (10.148).
    state.rev = revOf(before) + 1;
    return { state, card, events, gain };
  }

  // Who got what from the lines of one roll, for the pop-up that follows a bingo: the prize and the wheel's
  // multiples (what the finisher keeps is under `me`, the others' parts by id), and the things only the
  // finisher gets (mini games, jackpots). null when the roll made no line.
  function bingoSplit(events, me) {
    const lines = events.filter((e) => e.t === "line");
    if (!lines.length) return null;
    const rows = {},
      add = (id, key, n) => {
        if (!n) return;
        rows[id] = rows[id] || { id, prize: 0, wheel: 0, total: 0 };
        rows[id][key] += n;
        rows[id].total += n;
      };
    let prize = 0,
      wheel = 0;
    for (const e of events) {
      if (e.t === "prize") {
        prize += e.total;
        add(me, "prize", e.amount);
        for (const [id, n] of Object.entries(e.shares || {})) add(id, "prize", n);
      } else if (e.t === "wheel" && e.wheel === "bingo" && Number.isFinite(e.total)) {
        wheel += e.total;
        add(me, "wheel", e.amount);
        for (const [id, n] of Object.entries(e.shares || {})) add(id, "wheel", n);
      }
    }
    return {
      count: lines.reduce((n, e) => n + e.count, 0),
      mult: lines[0].mult,
      solo: lines.every((e) => e.solo),
      prize,
      wheel,
      rows: Object.values(rows).sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : b.total - a.total)),
      games: events.filter((e) => e.t === "bonus").map((e) => e.game),
      jackpots: events.filter((e) => e.t === "jackpot").map((e) => e.kind),
    };
  }
  // Whether a roll changed the shared card (a ball put on, the player's own balls taken off by the super accident,
  // a part collected): only such a roll is written to the cloud, so a change other than a ball must count too.
  function cardTouched(before, after) {
    if (!before || !after) return true;
    const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
    return !same(before.owners, after.owners) || !same(before.bets, after.bets) || !same(before.owed, after.owed);
  }
  const api = { RULES, cardTouched, bingoSplit, bingoWheel, LINES, CARD, CARDS, CELLS, SIZE, kindAt, kindNow, makeLayout, validLayout, layoutOf, itemsOf, revOf, newState, newCard, valid, validCard, collect, tidyOwed, upgrade, roll, settle, nextQueued, settleBonus, bonusGain, gameScore, sum, reach };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SugorokuModel = Object.freeze(api);
})(typeof window !== "undefined" ? window : globalThis);
