// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/casino.smoke.cjs
// The casino tab: a chip for the balance, poker moved here, and blackjack, roulette and dice poker
// against the house, on practice chips for a guest and on points (bet out, winnings back once
// per round) for a signed-in player.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const base = process.env.APP_URL || "http://127.0.0.1:8000";
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 740 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      localStorage.setItem("aiglish_poker_tutorial_seen", "1");
      localStorage.setItem("aiglish_sound_settings", JSON.stringify({ enabled: false }));
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(base);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);

    // Seven tabs (ステータス first, 10.156) fit on a small phone, with the chip icon for the casino.
    const nav = await page.locator(".nav-bar .nav-item").evaluateAll((items) => items.map((b) => ({ id: b.id, right: b.getBoundingClientRect().right, wide: b.scrollWidth <= b.clientWidth + 1 })));
    assert.equal(nav.length, 7);
    assert.ok(nav.every((n) => n.right <= 375.5 && n.wide), JSON.stringify(nav));
    await page.locator("#nav-casino").click();
    const tab = page.locator("#view-casino.active");
    await tab.locator(".casino-game").nth(3).waitFor();
    assert.deepEqual(await tab.locator(".casino-game b").allInnerTexts(), ["すごろくビンゴ", "ポーカー", "大富豪", "ブラックジャック", "ルーレット", "ダイスポーカー", "チンチロ"]);
    assert.equal(await tab.locator("[data-casino-unit]").innerText(), "練習チップ");
    assert.equal(await tab.locator("[data-casino-balance]").innerText(), "1,000枚");
    await page.screenshot({ path: "/tmp/casino-tab.png" });

    // Poker opens from here.
    await tab.locator(".mode-poker").click();
    await page.locator("dialog.poker-screen[open]").waitFor();
    await page.getByRole("button", { name: "ポーカーを閉じる" }).click();

    // Blackjack with a fixed deck: 10+9 against the dealer's 10+7 wins the bet.
    const stacked = (cards) =>
      page.evaluate((cards) => {
        // shuffle() runs Fisher–Yates from the end; feeding j = i keeps the deck in order, so the
        // cards come off in reverse order of the list (pop takes the last).
        const deck = window.PokerModel.deck().filter((c) => !cards.includes(c)).concat(cards.slice().reverse());
        const original = window.PokerModel.shuffle;
        window.__restoreShuffle = () => (window.PokerModel.shuffle = original);
        window.PokerModel.shuffle = () => deck.slice();
      }, cards);
    // Deal order: player, dealer, player; then the player's draws; the dealer's second card last.
    await stacked(["Th", "Td", "9h", "7c"]);
    await tab.locator(".mode-blackjack").click();
    const bj = page.locator("dialog.casino-screen.is-blackjack[open]");
    await bj.waitFor();
    assert.equal(await bj.locator(".cs-bet").innerText(), "10枚");
    await bj.getByRole("button", { name: "+50" }).click();
    assert.equal(await bj.locator(".cs-bet").innerText(), "60枚");
    await bj.getByRole("button", { name: "配る" }).click();
    assert.match(await bj.locator(".cs-seat .cs-hand-label b").innerText(), /^19/);
    // The dealer has one card until the player is done.
    assert.match(await bj.locator(".is-dealer .cs-hand-label b").innerText(), /^10（2枚目はみんなのあと）/);
    assert.equal(await bj.locator(".is-dealer .pk-card:not(.is-back)").count(), 1);
    // A beginner sees what to do and why: 19 stands. No pair, so no split; 19 can still double.
    assert.deepEqual(await bj.locator(".cs-moves button b").allInnerTexts(), ["ヒット", "スタンド", "ダブル"]);
    assert.equal(await bj.locator(".cs-moves .is-suggested b").innerText(), "スタンド");
    assert.match(await bj.locator(".cs-advice").innerText(), /^迷ったら「スタンド」：17以上は/);
    assert.equal(await bj.locator("[data-cs-balance]").innerText(), "940枚");
    await bj.locator("[data-move=stand]").click();
    assert.match(await bj.locator(".cs-result").innerText(), /あなたの勝ち\s*\+60枚/);
    assert.deepEqual(await bj.locator(".is-dealer .pk-card b").allInnerTexts(), ["10", "7"]);
    assert.equal(await bj.locator("[data-cs-balance]").innerText(), "1,060枚");
    // A bust: 10+6 takes a king; the dealer then only turns one card.
    await stacked(["Ts", "9d", "6h", "Kc", "8c"]);
    await bj.getByRole("button", { name: "もう一度配る" }).click();
    await bj.locator("[data-move=hit]").click();
    assert.match(await bj.locator(".cs-result").innerText(), /21を超えました\s*−60枚/);
    assert.equal(await bj.locator("[data-cs-balance]").innerText(), "1,000枚");
    // Doubling on 11 takes one card for twice the bet.
    await stacked(["5h", "Tc", "6d", "Ts", "7s"]);
    await bj.getByRole("button", { name: "もう一度配る" }).click();
    await bj.locator("[data-move=double]").click();
    assert.match(await bj.locator(".cs-result").innerText(), /あなたの勝ち\s*\+120枚/);
    assert.equal(await bj.locator("[data-cs-balance]").innerText(), "1,120枚");
    // Splitting two 8s: two hands of 60 each, both beat the dealer's 17.
    await stacked(["8h", "Tc", "8d", "3s", "Kc", "Ts", "7s"]);
    await bj.getByRole("button", { name: "もう一度配る" }).click();
    assert.equal(await bj.locator(".cs-moves .is-suggested b").innerText(), "スプリット");
    await bj.locator("[data-move=split]").click();
    assert.equal(await bj.locator(".cs-seat-hand").count(), 2);
    assert.equal(await bj.locator("[data-cs-balance]").innerText(), "1,000枚");
    await bj.locator("[data-move=double]").click(); // 8+3 = 11, doubled with a 10
    await bj.locator("[data-move=stand]").click(); // 8+K = 18
    assert.match(await bj.locator(".cs-result").innerText(), /手1 勝ち・手2 勝ち\s*\+180枚/);
    assert.equal(await bj.locator("[data-cs-balance]").innerText(), "1,300枚");
    await page.screenshot({ path: "/tmp/casino-blackjack-split.png" });
    // Back to 1,000 for the checks below: five busts of 60.
    await stacked(["Ts", "9d", "6h", "Kc", "8c"]);
    for (let i = 0; i < 5; i++) {
      await bj.getByRole("button", { name: "もう一度配る" }).click();
      await bj.locator("[data-move=hit]").click();
    }
    assert.equal(await bj.locator("[data-cs-balance]").innerText(), "1,000枚");
    await page.evaluate(() => window.__restoreShuffle());
    await page.screenshot({ path: "/tmp/casino-blackjack.png" });
    await bj.getByRole("button", { name: "ブラックジャックを閉じる" }).click();

    // Roulette: chips on red and on 7, the wheel stops on 7.
    await tab.locator(".mode-roulette").click();
    const rl = page.locator("dialog.casino-screen.is-roulette[open]");
    await rl.waitFor();
    assert.equal(await rl.locator(".cs-board .is-num").count(), 36);
    // The whole game fits on the phone screen: no scrolling to reach the table or the spin.
    assert.ok(await rl.evaluate((d) => d.scrollHeight <= d.clientHeight + 1), "roulette scrolls");
    // Laid out like the felt: 3 on top of the first column, 1 at the bottom, the row bets on the right.
    const at = (on) => rl.locator('.cs-spot[data-on="' + on + '"]').evaluate((b) => [b.style.gridColumn, b.style.gridRow]);
    assert.deepEqual(await at("3"), ["2", "1"]);
    assert.deepEqual(await at("1"), ["2", "3"]);
    assert.deepEqual(await at("c3"), ["14", "1"]);
    await rl.locator('.cs-spot[data-on="red"]').click();
    await rl.locator('.cs-chip-pick button', { hasText: /^5$/ }).click();
    await rl.locator('.cs-spot[data-on="7"]').click();
    assert.match(await rl.locator(".cs-hint").innerText(), /賭けた合計 15枚/);
    await page.evaluate(() => {
      const values = new Uint32Array(1);
      const original = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (array) => (array.length === 1 && array instanceof Uint32Array ? ((array[0] = 7), array) : original(array));
      window.__restoreRandom = () => (crypto.getRandomValues = original);
      void values;
    });
    await rl.getByRole("button", { name: "回す" }).click();
    await rl.locator(".cs-landed:not(:empty)").waitFor();
    await page.evaluate(() => window.__restoreRandom());
    assert.equal(await rl.locator(".cs-landed").innerText(), "7");
    // red +10, 7 pays 35 × 5.
    assert.match(await rl.locator(".cs-result").innerText(), /7（赤） 当たり\s*\+185枚/);
    assert.equal(await rl.locator('.cs-spot.is-hit[data-on="7"]').count(), 1);
    // A single number hit gets the chip moment, inside the game screen.
    await rl.locator(".ceremony.is-chips").waitFor({ state: "attached" });
    assert.equal(await rl.locator(".ceremony .cer-word").textContent(), "HIT");
    assert.equal(await rl.locator("[data-cs-balance]").innerText(), "1,185枚");
    await page.screenshot({ path: "/tmp/casino-roulette.png" });
    await rl.getByRole("button", { name: "ルーレットを閉じる" }).click();

    // Dice poker: hold, re-roll, stand; the dealer rolls and the round settles.
    await tab.locator(".mode-dice").click();
    const dp = page.locator("dialog.casino-screen.is-dice[open]");
    await dp.waitFor();
    await dp.getByRole("button", { name: "ダイスを振る" }).click();
    assert.equal(await dp.locator(".cs-die-btn").count(), 5);
    await dp.locator(".cs-die-btn").first().click();
    assert.equal(await dp.locator(".cs-die-btn").first().getAttribute("aria-pressed"), "true");
    await dp.getByRole("button", { name: /振り直す（あと2回）/ }).click();
    await dp.getByRole("button", { name: /あと1回/ }).waitFor();
    await dp.getByRole("button", { name: "これで勝負" }).click();
    let chips = 1185;
    const settle = async () => {
      const outcome = await dp.locator(".cs-result").innerText();
      assert.match(outcome, /(あなたの勝ち\s*\+10枚|ディーラーの勝ち\s*−10枚|引き分け（賭けは戻ります）\s*±0枚)/);
      chips += outcome.includes("+10") ? 10 : outcome.includes("−10") ? -10 : 0;
      assert.equal(await dp.locator("[data-cs-balance]").innerText(), chips.toLocaleString("ja-JP") + "枚");
      assert.equal(await dp.locator(".is-dealer .cs-die:not(.is-empty)").count(), 5);
      return !outcome.includes("−10");
    };
    // Rounds with a held die until one is won or drawn, so the payout after holding is exercised.
    let paid = await settle();
    for (let i = 0; i < 40 && !paid; i++) {
      await dp.getByRole("button", { name: "もう一度振る" }).click();
      await dp.locator(".cs-die-btn").nth(2).click();
      await dp.getByRole("button", { name: "これで勝負" }).click();
      paid = await settle();
    }
    assert.ok(paid, "no round was won or drawn");
    await page.screenshot({ path: "/tmp/casino-dice.png" });
    await dp.getByRole("button", { name: "ダイスポーカーを閉じる" }).click();
    // The tab keeps today's running total of practice chips.
    assert.equal(await tab.locator("[data-casino-today]").innerText(), "今日 " + (chips - 1000 > 0 ? "+" : chips < 1000 ? "−" : "±") + Math.abs(chips - 1000).toLocaleString("ja-JP") + "枚");

    // Chinchiro alone: the parent rolls 3-3-4 (a point of 4), I roll 5-5-6 (6) and win.
    await page.evaluate(() => {
      const seq = [0, 2, 2, 3, 4, 4, 5];
      const original = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (array) => (array.length === 1 && array instanceof Uint32Array && seq.length ? ((array[0] = seq.shift()), array) : original(array));
      window.__restoreChin = () => (crypto.getRandomValues = original);
    });
    const before = await page.evaluate(() => window.Casino.balance());
    await tab.locator(".mode-chinchiro").click();
    const cc = page.locator("dialog.casino-screen.is-chinchiro[open]");
    await cc.waitFor();
    assert.deepEqual(await cc.locator(".cs-mode button").allInnerTexts(), ["ひとりで", "一緒に", "タイマン"]);
    // The rules text says the even rules (three throws each, both throw, a tie is a draw), not the old parent-wins ones.
    const rulesText = await cc.textContent();
    assert.match(rulesText, /親（ディーラー）も子（あなた）も3回まで/);
    assert.match(rulesText, /親が先に振り、そのあと子も振ります/);
    assert.match(rulesText, /同じ役（目なし同士も）は引き分け/);
    assert.doesNotMatch(rulesText, /子（あなた）は2回|同じ目（目なし同士も）は親の勝ち/);
    await cc.getByRole("button", { name: "勝負する" }).click();
    assert.match(await cc.locator(".cs-chin-side").first().innerText(), /4の目/);
    await cc.locator("[data-chin-roll]").click();
    await page.evaluate(() => window.__restoreChin());
    assert.match(await cc.locator(".cs-chin-side").nth(1).innerText(), /6の目/);
    assert.match(await cc.locator(".cs-result").innerText(), /あなたの勝ち\s*\+10枚/);
    assert.equal(await page.evaluate(() => window.Casino.balance()), before + 10);
    await page.screenshot({ path: "/tmp/casino-chinchiro.png" });
    await cc.getByRole("button", { name: "チンチロを閉じる" }).click();

    // Signed in: bets move points once per round through the wallet transaction.
    await page.evaluate(() => {
      myId = "casino-a";
      localStorage.setItem("core_v4_study_points_casino-a", JSON.stringify({ balance: 300, revision: 1, publishedRevision: 1 }));
      const store = { "users/casino-a/learningPoints/main": { balance: 300, revision: 1 } };
      window.__wallet = store;
      window.db = {};
      window.fbDoc = (_, ...parts) => parts.join("/");
      window.fbRunTransaction = async (_, fn) =>
        fn({
          get: async (path) => ({ exists: () => !!store[path], data: () => structuredClone(store[path]) }),
          set: (path, value) => (store[path] = { ...(store[path] || {}), ...value }),
        });
      window.switchTab("vocab");
      window.switchTab("casino");
    });
    // (10.295) The points balance lives in the app header; the casino tab does not repeat it.
    assert.equal(await tab.locator("[data-casino-balance-box]").isHidden(), true);
    assert.equal(await tab.locator("[data-casino-chip]").isHidden(), true);
    // Points are bet only after studying: 1pt for each second (60pt a minute) measured today. With no study
    // yet nothing can be bet, and the table says how long to study.
    const studied = (minutes) =>
      page.evaluate((m) => {
        window.StudyTime.mergeCloud({ version: 1, epoch: "study-reset-2.62", days: { [window.StudyTimeModel.dateKey(Date.now())]: { sources: { "test-study": m * 60000 } } }, offset: 0, updatedAt: Date.now() });
        window.switchTab("vocab");
        window.switchTab("casino");
      }, minutes);
    assert.equal(await tab.locator("[data-casino-allow]").innerText(), "今日あと 0pt 賭けられます（今日の勉強 0分）");
    // The line stays inside the balance card, even on a narrow phone.
    await page.setViewportSize({ width: 320, height: 740 });
    const fits = await page.evaluate(() => {
      const card = document.querySelector(".casino-head").getBoundingClientRect(),
        line = document.querySelector("[data-casino-allow]");
      const box = line.getBoundingClientRect();
      return box.right <= card.right + 0.5 && box.left >= card.left - 0.5 && line.scrollWidth <= line.clientWidth + 1;
    });
    assert.equal(fits, true);
    await page.setViewportSize({ width: 375, height: 740 });
    await tab.locator(".mode-blackjack").click();
    await bj.waitFor();
    assert.match(await bj.locator(".cs-study").innerText(), /勉強1秒につき1pt（1分で60pt）まで.*あと1分勉強すると賭けられます/);
    assert.equal(await bj.getByRole("button", { name: "配る" }).isDisabled(), true);
    await bj.getByRole("button", { name: "ブラックジャックを閉じる" }).click();
    // One minute: up to 60pt today.
    await studied(1);
    assert.equal(await tab.locator("[data-casino-allow]").innerText(), "今日あと 60pt 賭けられます（今日の勉強 1分）");
    assert.equal(await page.evaluate(() => window.Casino.stakeRoom()), 60);
    // Ten hours, for the rest of this test.
    await studied(600);
    await stacked(["Ts", "Td", "7h", "9c"]);
    await tab.locator(".mode-blackjack").click();
    await bj.waitFor();
    await bj.getByRole("button", { name: "配る" }).click();
    await bj.locator("[data-move=stand]").click();
    assert.match(await bj.locator(".cs-result").innerText(), /ディーラーの勝ち\s*−60pt/);
    await page.waitForFunction(() => window.__wallet["users/casino-a/learningPoints/main"].balance === 240 && window.StudyPoints.balance() === 240);
    await page.evaluate(() => window.__restoreShuffle());
    const keys = await page.evaluate(() => Object.keys(window.__wallet["users/casino-a/learningPoints/main"].poker));
    assert.equal(keys.length, 1);
    // The 60 bet came off today's allowance.
    assert.equal(await page.evaluate(() => window.Casino.allowance()), 600 * 60 - 60);
    assert.match(keys[0], /^casino:blackjack:.+:bet$/);
    // Points bet in the casino feed the shared jackpots (1.5% and 1% of what was bet).
    await page.waitForFunction(() => window.__wallet["shared/casino_jackpot"]?.bet === 60);
    assert.deepEqual(await page.evaluate(() => window.CasinoJackpot.amounts()), { jp: 5000, sjp: 30001 } /* 10.188: SUPER JACKPOT seed 30,000, 2% */);
    // A poker hand lost to another player (no house share) does not feed them.
    const pendingBefore = await page.evaluate(() => localStorage.getItem("aiglish_casino_jackpot_pending"));
    await page.evaluate(() => window.Poker.settle("ROOM1:0:1", -10));
    assert.equal(await page.evaluate(() => localStorage.getItem("aiglish_casino_jackpot_pending")), pendingBefore);
    assert.equal(await page.evaluate(() => window.__wallet["users/casino-a/learningPoints/main"].balance), 230);
    await page.evaluate(() => window.Poker.settle("ROOM1:0:2", 10));
    // Over the balance, the bet stops at what there is.
    await bj.getByRole("button", { name: "+100" }).click();
    await bj.getByRole("button", { name: "+100" }).click();
    assert.equal(await bj.locator(".cs-bet").innerText(), "240pt");
    assert.equal(await bj.getByRole("button", { name: "+100" }).isDisabled(), true);
    await bj.getByRole("button", { name: "ブラックジャックを閉じる" }).click();
    // すごろくビンゴ signed in stakes points: a roll is one wallet write (the bet less what came
    // back), and its bet feeds the jackpots. Die 1 onto a normal square, its wheel on ×0.
    await page.evaluate(() => {
      window.fbSetDoc = async (path, value) => (window.__wallet[path] = structuredClone(value));
      window.fbGetDoc = async (path) => ({ exists: () => !!window.__wallet[path], data: () => structuredClone(window.__wallet[path]) });
      // The shared card is already there (a new one would take draws of its own).
      window.__wallet["shared/sugoroku_live2"] = { ...window.SugorokuModel.newCard((n) => n - 1), people: {}, log: [] };
    });
    // On points the game is a test version until the operator opens it (shared/sugoroku_status): practice chips,
    // a banner, a card of its own. Nothing is read from or written to the shared card.
    await tab.locator(".mode-sugoroku").click();
    const testGame = page.locator("dialog.casino-screen.is-sugoroku[open]");
    await testGame.locator("[data-sg-roll]").waitFor();
    assert.match(await testGame.locator(".sg-testbanner").innerText(), /テスト版[\s\S]*練習チップ/);
    assert.match(await testGame.locator("[data-cs-balance]").innerText(), /枚$/);
    const walletBefore = await page.evaluate(() => JSON.stringify(window.__wallet["users/casino-a/learningPoints/main"]));
    // (A roll that lands on a plain ×0.5 slot (10.270: no ×0), so no game or wheel stays on the screen.)
    await page.evaluate(() => {
      const S = window.SugorokuModel,
        q = [0, S.RULES.normal[100].findIndex((x) => x.x === 0.5)],
        real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => (q.length ? ((a[0] = q.shift()), a) : real(a));
      document.querySelector("[data-sg-roll]").click();
    });
    await page.waitForFunction(() => !document.querySelector(".cs-body.is-spinning"));
    assert.equal(await page.evaluate(() => JSON.stringify(window.__wallet["users/casino-a/learningPoints/main"])), walletBefore, "no points move in the test version");
    assert.equal(await page.evaluate(() => JSON.stringify(window.__wallet["shared/sugoroku_live2"]).includes("casino-a")), false);
    await page.locator("dialog.casino-screen.is-sugoroku[open] .cs-close").click();
    await page.locator("dialog.casino-screen.is-sugoroku[open]").waitFor({ state: "detached" });
    await page.evaluate(() => (window.__wallet["shared/sugoroku_status"] = { open: true }));
    await tab.locator(".mode-sugoroku").click();
    assert.equal(await page.locator("dialog.casino-screen.is-sugoroku[open] .sg-testbanner").count(), 0, "open: no banner");
    assert.match(await page.locator("dialog.casino-screen.is-sugoroku[open] [data-cs-balance]").innerText(), /pt$/);
    await page.locator("dialog.casino-screen.is-sugoroku[open] .cs-close").click();
    await page.locator("dialog.casino-screen.is-sugoroku[open]").waitFor({ state: "detached" });
    // The operator can put today's bets back to 0 (shared/casino_reset): the allowance comes back once, on every device.
    const today = await page.evaluate(() => window.StudyTimeModel.dateKey(Date.now()));
    await page.evaluate((d) => {
      localStorage.setItem("aiglish_casino_staked_casino-a", JSON.stringify({ days: { [d]: 700 } }));
      window.__wallet["shared/casino_reset"] = { all: { at: Date.now(), day: d } };
    }, today);
    const roomBefore = await page.evaluate(() => window.Casino.allowance());
    await page.evaluate(() => window.Casino._applyReset());
    assert.equal((await page.evaluate(() => window.Casino.allowance())) - roomBefore, 700, "today's 700 bet is given back");
    await page.evaluate((d) => localStorage.setItem("aiglish_casino_staked_casino-a", JSON.stringify({ days: { [d]: 300 } })), today);
    const roomUsed = await page.evaluate(() => window.Casino.allowance());
    await page.evaluate(() => window.Casino._applyReset());
    assert.equal(await page.evaluate(() => window.Casino.allowance()), roomUsed, "the same reset is not taken twice");
    await page.evaluate((d) => (window.__wallet["shared/casino_reset"] = { all: { at: Date.now() - 5000, day: d }, players: { "casino-a": { at: Date.now() + 1000, day: d } } }), today);
    await page.evaluate(() => window.Casino._applyReset());
    assert.equal((await page.evaluate(() => window.Casino.allowance())) - roomUsed, 300, "a reset for this player alone also counts");
    await page.evaluate((d) => localStorage.removeItem("aiglish_casino_staked_casino-a"), today);
    const keysBefore = await page.evaluate(() => Object.keys(window.__wallet["users/casino-a/learningPoints/main"].poker).length);
    await tab.locator(".mode-sugoroku").click();
    const sg = page.locator("dialog.casino-screen.is-sugoroku[open]");
    await sg.locator("[data-sg-roll]").waitFor();
    await page.evaluate(() => {
      const S = window.SugorokuModel,
        q = [0, S.RULES.normal[100].findIndex((x) => x.x === 0.5)],
        real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => (q.length ? ((a[0] = q.shift()), a) : real(a));
      // Pressed in the same step, so nothing running in the background takes the fixed draws.
      document.querySelector("[data-sg-roll]").click();
    });
    assert.match(await sg.locator("[data-cs-balance]").innerText(), /pt$/);
    await page.waitForFunction(() => !document.querySelector(".cs-body.is-spinning"));
    // The roll shows in the balance at once, but its wallet move waits with the others (one
    // write every 20 seconds at most), here until the game closes.
    assert.equal(await page.evaluate(() => window.Casino.balance()), 190, "(10.270: the ×0.5 slot gives 50 back)");
    assert.equal(await page.evaluate(() => window.__wallet["users/casino-a/learningPoints/main"].balance), 240);
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("aiglish_sugoroku_casino-a"))).rolls, 1);
    await sg.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.waitForFunction(() => window.__wallet["users/casino-a/learningPoints/main"].balance === 190);
    assert.equal(await page.evaluate(() => window.StudyPoints.balance()), 190);
    const sgKeys = await page.evaluate(() => Object.keys(window.__wallet["users/casino-a/learningPoints/main"].poker));
    assert.equal(sgKeys.length, keysBefore + 1);
    assert.ok(sgKeys.some((k) => /^casino:sugoroku:batch:/.test(k)));
    assert.equal(await page.evaluate(() => localStorage.getItem("aiglish_casino_batch_casino-a")), null);
    await page.waitForFunction(() => Number(localStorage.getItem("aiglish_casino_jackpot_pending")) + (window.__wallet["shared/casino_jackpot"]?.bet || 0) === 160);
    assert.equal(await tab.locator("[data-casino-balance-box]").isHidden(), true, "still no balance on the tab");
    // The casino's wins and losses are kept with the wallet, one line per game in a row (the
    // two poker hands, −10 and +10, make one line of ±0), and show in the points history.
    const log = await page.evaluate(() => window.__wallet["users/casino-a/learningPoints/main"].casinoLog.map((e) => [e.g, e.d, e.n]));
    assert.deepEqual(log, [["blackjack", -60, 1], ["poker", 0, 2], ["sugoroku", -50, 1]]);
    assert.deepEqual(await page.evaluate(() => window.Poker.casinoLog().map((e) => e.g)), ["blackjack", "poker", "sugoroku"]);
    // Lifetime totals per game (for the ranking): the blackjack round was one 60pt bet and no payout
    // (net -60, one play); the poker lines settled here carried no bet; すごろくビンゴ's totals come
    // from its own save (100 bet, nothing back, one roll). They are in the wallet document, copied
    // to the player's own document for the ranking, and kept on this device.
    const stats = await page.evaluate(() => window.__wallet["users/casino-a/learningPoints/main"].casinoStats);
    assert.deepEqual(stats.blackjack, { b: 60, n: -60, p: 1 });
    assert.deepEqual(stats.poker, { b: 0, n: 0, p: 0 });
    assert.deepEqual([stats.sugoroku.b, stats.sugoroku.n, stats.sugoroku.p], [100, -50, 1]);
    assert.equal(stats.roulette, undefined);
    assert.deepEqual(await page.evaluate(() => window.__wallet["users/casino-a"].casinoStatsV1), stats);
    assert.deepEqual(await page.evaluate(() => window.Poker.casinoStats()), stats);
    await page.evaluate(() => window.openStudyPoints());
    const casinoRows = page.locator(".study-points-dialog .points-history li.is-casino");
    assert.equal(await casinoRows.count(), 3);
    assert.match(await casinoRows.first().innerText(), /すごろくビンゴ[\s\S]*カジノ[\s\S]*−50pt/);
    assert.match(await casinoRows.nth(1).innerText(), /ポーカー[\s\S]*2回分[\s\S]*±0pt/);
    await page.getByRole("button", { name: "ポイントを閉じる" }).click();
    // The same game on the same day is one line, however the lines were split in the record
    // (here more すごろくビンゴ lines with a ルーレット line between): 7 plays, −50 − 300 + 120 (10.270: the first roll lost 50).
    await page.evaluate(() => {
      const key = "aiglish_casino_log_casino-a",
        log = JSON.parse(localStorage.getItem(key) || "[]"),
        now = Date.now();
      window.__logBefore = JSON.stringify(log);
      log.push({ g: "sugoroku", d: -300, n: 4, at: now - 3000 }, { g: "roulette", d: 50, n: 1, at: now - 2000 }, { g: "sugoroku", d: 120, n: 2, at: now - 1000 });
      localStorage.setItem(key, JSON.stringify(log));
      window.openStudyPoints();
    });
    assert.equal(await casinoRows.count(), 4);
    assert.match(await casinoRows.filter({ hasText: "すごろくビンゴ" }).first().innerText(), /7回分[\s\S]*−230pt/);
    assert.equal(await casinoRows.filter({ hasText: "すごろくビンゴ" }).count(), 1);
    await page.getByRole("button", { name: "ポイントを閉じる" }).click();
    await page.evaluate(() => localStorage.setItem("aiglish_casino_log_casino-a", window.__logBefore));
    // Signed in, the bingo card is the shared one: a ball goes on it under this player's name,
    // and another player opening the game sees it there.
    await page.evaluate(() => {
      window.fbGetDoc = async (path) => ({ exists: () => !!window.__wallet[path], data: () => structuredClone(window.__wallet[path]) });
      localStorage.setItem("aiglish_sugoroku_casino-a", JSON.stringify({ ...window.SugorokuModel.newState(), rolls: 5, rev: 5, pos: 0 }));
    });
    await tab.locator(".mode-sugoroku").click();
    await sg.locator("[data-sg-roll]").waitFor();
    const hitNo = await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem("aiglish_sugoroku_card_live")) || null;
      return c ? c.cells.find((n, i) => n && !c.owners[i]) : null;
    });
    const firstNo = hitNo || (await page.evaluate(() => [...document.querySelectorAll(".sg-cell span")].map((x) => Number(x.textContent)).find(Boolean)));
    await page.evaluate(([n]) => {
      const S = window.SugorokuModel,
        q = [0, S.RULES.normal[100].findIndex((x) => x.ball), n - 1],
        real = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (a) => (q.length ? ((a[0] = q.shift()), a) : real(a));
    }, [firstNo]);
    await sg.locator("[data-sg-roll]").click();
    await page.waitForFunction(() => !document.querySelector(".cs-body.is-spinning") && window.__wallet["shared/sugoroku_live2"]);
    const sharedCard = await page.evaluate(() => window.__wallet["shared/sugoroku_live2"]);
    const cellAt = sharedCard.owners.indexOf("casino-a");
    assert.ok(cellAt >= 0, "the ball is on the shared card");
    assert.ok(sharedCard.people["casino-a"]);
    await sg.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    // A batch of すごろくビンゴ rolls that nets to zero pays nothing but stays until its totals are
    // published (here the write fails once), then goes; its jackpot share is added once, after.
    await page.evaluate(() => {
      localStorage.setItem("aiglish_casino_batch_casino-a", JSON.stringify([{ id: "zero1", delta: 0, feed: 10 }]));
      window.__realTx = window.fbRunTransaction;
      window.fbRunTransaction = async () => {
        throw Error("offline");
      };
    });
    await page.evaluate(() => window.Casino.flush());
    assert.match(await page.evaluate(() => localStorage.getItem("aiglish_casino_batch_casino-a") || ""), /zero1/);
    await page.evaluate(() => {
      window.fbRunTransaction = window.__realTx;
    });
    await page.evaluate(() => window.Casino.flush());
    await page.waitForFunction(() => localStorage.getItem("aiglish_casino_batch_casino-a") === null);
    // A poker hand with its bet counts once, even if it is settled twice (retries).
    await page.evaluate(async () => {
      window.Poker.settle("ROOM9:0:1", -40, undefined, { bet: 40, play: true });
      await window.Poker.settle("ROOM9:0:1", -40, undefined, { bet: 40, play: true });
    });
    assert.deepEqual(await page.evaluate(() => window.__wallet["users/casino-a/learningPoints/main"].casinoStats.poker), { b: 40, n: -40, p: 1 });
    // A group dice table is dice; the タイマン (duel) is not counted at all.
    await page.evaluate(async () => {
      await window.Poker.settle("casino:dice-together:ROOM:1:bet", -20, undefined, { bet: 20, play: true });
      await window.Poker.settle("casino:duel:ROOM:1:bet", -15, undefined, { bet: 15, play: true });
    });
    const after = await page.evaluate(() => window.__wallet["users/casino-a/learningPoints/main"].casinoStats);
    assert.deepEqual(after.dice, { b: 20, n: -20, p: 1 });
    assert.equal(after.duel, undefined);
    // A jackpot paid on its own (key of its own) goes to すごろくビンゴ's jackpot winnings, not to its
    // plays; the roll totals from its save stay.
    await page.evaluate(() => window.Poker.settle("casino:sugoroku-jackpot:T1:pay", 500));
    const withJackpot = await page.evaluate(() => window.__wallet["users/casino-a/learningPoints/main"].casinoStats.sugoroku);
    // (The save then had its five rolls from above and one more: six plays, 100 bet.)
    assert.deepEqual([withJackpot.jw, withJackpot.p, withJackpot.b], [500, 6, 100]);
    await page.evaluate(() => {
      myId = "casino-b";
      // Ten hours studied today, so points can be bet (Casino.allowance).
      window.StudyTime?.mergeCloud?.({ version: 1, epoch: "study-reset-2.62", days: { [window.StudyTimeModel.dateKey(Date.now())]: { sources: { "test-study": 600 * 60000 } } }, offset: 0, updatedAt: Date.now() });
      localStorage.removeItem("aiglish_sugoroku_card_live");
    });
    await tab.locator(".mode-sugoroku").click();
    await sg.locator("[data-sg-roll]").waitFor();
    const other = sg.locator(".sg-cell").nth(cellAt);
    assert.match(await other.getAttribute("title"), /のボール/);
    assert.equal(await other.evaluate((c) => c.classList.contains("is-on") && !c.classList.contains("is-mine")), true);
    await sg.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    assert.deepEqual(errors, []);
    console.log("PASS: casino tab (6 tabs fit, chip balance), poker from the casino, blackjack win/bust, roulette red+7, dice hold/re-roll/stand, points bet out once per round, bet capped at the balance, すごろくビンゴ on points with its wallet moves added up and written together, bets feed the shared jackpot, casino results in the points history, points bet only after studying (100pt a minute), the すごろくビンゴ card shared between players");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
