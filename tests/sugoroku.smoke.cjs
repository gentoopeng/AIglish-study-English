// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/sugoroku.smoke.cjs
// すごろくビンゴ on practice chips: the card, the track and the casino's jackpots; rolls pay
// and save; the game carries on after closing; an event game is played and settled; a line
// spins the bingo wheel.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const base = process.env.APP_URL || "http://127.0.0.1:8000";
const SAVE = "aiglish_sugoroku_GUEST-000_practice",
  CARD = "aiglish_sugoroku_card_GUEST-000";
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 740 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      localStorage.setItem("aiglish_sound_settings", JSON.stringify({ enabled: false }));
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(base);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    await page.locator("#nav-casino").click();
    const tab = page.locator("#view-casino.active");
    // The casino's jackpots are always on the tab.
    assert.equal(await tab.locator("[data-casino-jackpots] .is-jp b").innerText(), "5,000pt");
    assert.equal(await tab.locator("[data-casino-jackpots] .is-sjp b").innerText(), "30,000pt"); // 10.188: seed 30,000
    await tab.locator(".casino-game.mode-sugoroku").click();
    const screen = page.locator("dialog.casino-screen.is-sugoroku[open]");
    await screen.locator(".sg-card").first().waitFor();
    // Two cards of 49 cells, side by side (swipe), with a tab for each and the special number.
    assert.equal(await screen.locator(".sg-cell").count(), 98);
    assert.equal(await screen.locator(".sg-card").count(), 2);
    assert.equal(await screen.locator(".sg-card-tabs button").count(), 2);
    assert.match(await screen.locator(".sg-special").innerText(), /^★ \d+$/);
    assert.equal(await screen.locator(".sg-sq").count(), 100);
    // The whole game fits the screen: the roll button is in view without scrolling.
    const fits = await page.evaluate(() => {
      const go = document.querySelector(".sg-go").getBoundingClientRect(),
        card = document.querySelector(".sg-card").getBoundingClientRect();
      return go.bottom <= innerHeight && card.top >= 0 && card.width > 230;
    });
    assert.ok(fits, "fits one screen");
    assert.equal(await screen.locator('[data-pot="jp"] b').innerText(), "5,000pt");
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll(".sg-cell,.sg-cost,.sg-go")].some((el) => el.scrollWidth > el.clientWidth + 1));
    assert.equal(wide, false);
    await page.screenshot({ path: "/tmp/sugoroku.png", fullPage: true });
    // The long notice of an item won (the name and the points, on one line) stays inside the board at phone width.
    const notice = await page.evaluate(() => {
      const el = document.querySelector(".sg-say");
      el.className = "sg-say is-hot";
      el.textContent = "トリプルダイス　+100pt";
      el.style.opacity = "1";
      el.style.animation = "none";
      const r = el.getBoundingClientRect(),
        box = el.parentElement.getBoundingClientRect();
      return { left: r.left - box.left, right: box.right - r.right, lines: el.getClientRects().length, overflow: el.scrollWidth > el.clientWidth };
    });
    assert.ok(notice.left >= 0 && notice.right >= 0 && !notice.overflow, "the item notice fits the board: " + JSON.stringify(notice));
    await page.evaluate(() => {
      const el = document.querySelector(".sg-say");
      el.className = "sg-say";
      el.textContent = "";
      el.style.opacity = el.style.animation = "";
    });

    const saved = () => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), SAVE);
    const card = () => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), CARD);
    // (The pop-up that follows a bingo with other players' balls is closed on the way.)
    const settled = () => page.waitForFunction(() => (document.querySelector('[data-sg-split="close"]')?.click(), !document.querySelector(".cs-body.is-spinning") && (!document.querySelector(".sg-go").disabled || document.querySelector(".sg-layer.is-game:not([hidden])"))));
    // Play an event game or a normal square's quick game through to the end whatever it is.
    const playGame = async () => {
      const layer = screen.locator(".sg-layer.is-game:not([hidden])");
      for (let i = 0; i < 60 && (await layer.count()); i++) {
        for (const name of ["next", "stand", "roll", "start", "stop", "flip", "high"]) {
          const b = layer.locator('[data-sg-game="' + name + '"]');
          if ((await b.count()) && (await b.isEnabled())) {
            await b.click();
            break;
          }
        }
        await page.waitForTimeout(50);
      }
      await settled();
    };

    // The map scrolls by hand, and a tapped square says how far it is from the piece.
    assert.equal(await screen.locator(".sg-track").evaluate((el) => getComputedStyle(el).overflowX), "auto");
    const here = (await saved())?.pos ?? 0;
    await screen.locator(".sg-sq").nth((here + 7) % 100).click();
    assert.match(await screen.locator(".sg-tip").innerText(), /あと7マス/);
    await screen.locator(".sg-sq").nth(here).click();
    assert.match(await screen.locator(".sg-tip").innerText(), /いまここ/);
    assert.equal(await screen.locator(".sg-tip").count(), 1, "one note at a time");
    // Rolls at 100 chips: chips always = 1000 − bets + what came back.
    assert.equal(await screen.locator(".sg-costs").count(), 0, "no bet box: one fixed bet, nothing to choose");
    // (Plenty of practice chips, so that a −20 times slot in a random roll cannot empty them.)
    await page.evaluate(() => localStorage.setItem("aiglish_casino_chips_GUEST-000", "50000"));
    const start = await page.evaluate(() => window.Casino.balance());
    for (let i = 0; i < 4; i++) {
      await screen.locator("[data-sg-roll]").click();
      await settled();
      await playGame();
    }
    const after = await saved();
    assert.equal(after.rolls, 4);
    assert.equal(after.bet, 400);
    assert.equal(after.pending, null);
    // (Practice chips stop at 0: the bigger accident slots can take more than is left.)
    assert.equal(await page.evaluate(() => window.Casino.balance()), Math.max(0, start - 400 + after.won));
    const afterCard = await card();
    assert.equal(await screen.locator(".sg-cell.is-on").count(), afterCard.owners.filter((o) => o && o !== "*").length);
    assert.equal(await screen.locator(".sg-cell.is-mine").count(), afterCard.owners.filter((o) => o === "GUEST-000").length);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll(".sg-sq")].findIndex((s) => s.classList.contains("is-here"))), after.pos);

    // Out of practice chips, the button fills them up again.
    await page.evaluate(() => localStorage.setItem("aiglish_casino_chips_GUEST-000", "40"));
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.getByRole("button", { name: "練習チップを1,000枚に戻す" }).click();
    assert.equal(await page.evaluate(() => window.Casino.balance()), 1000);
    await screen.getByRole("button", { name: "サイコロを振る" }).waitFor();

    // Closed and opened again: the same card and place.
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    const guestName = await page.evaluate(() => myName);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".sg-cell")].map((c) => c.title || c.textContent)), afterCard.cells.map((n, i) => (afterCard.owners[i] === "GUEST-000" ? guestName + "のボール（" + n + "）" : String(n))));

    // An event game left half way comes back where it was.
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.pending = { game: "dice", bet: 50 };
      s.bonus = [];
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    const game = screen.locator(".sg-layer.is-game:not([hidden])");
    await game.locator(".cs-die-btn").first().waitFor();
    assert.equal(await game.locator(".cs-die-btn").count(), 5);
    await game.locator(".cs-die-btn").first().click();
    assert.equal(await game.locator(".cs-die-btn").first().getAttribute("aria-pressed"), "true");
    const round = (await saved()).pending.round;
    assert.equal(round.held[0], true);
    const chips = await page.evaluate(() => window.Casino.balance());
    const wonBefore = (await saved()).won;
    // In すごろくビンゴ the player throws as often as the dealer: three throws in all (two re-rolls).
    assert.equal(round.most, 3);
    assert.match(await game.locator("button[data-sg-game=reroll]").innerText(), /あと2回/);
    assert.ok((await game.locator(".cs-felt.cs-dice-table").count()) === 1, "the casino's own dice table");
    await game.locator('[data-sg-game="stand"]').click();
    const outcome = (await saved()).pending.round.outcome;
    // The dealer's throws land one by one, then the result shows and the board goes on by
    // itself: there is no つづける to press.
    await game.locator(".cs-hand.is-dealer .cs-die:not(.is-empty)").first().waitFor();
    assert.equal(await game.locator('[data-sg-game="next"]').count(), 0);
    await page.waitForFunction((name) => JSON.parse(localStorage.getItem(name)).pending === null, SAVE);
    await settled();
    const ended = await saved();
    assert.equal(ended.pending, null);
    assert.equal((await page.evaluate(() => window.Casino.balance())) - chips, ended.won - wonBefore, "paid once");
    const paid = { win: 100, push: 50, lose: 0 }[outcome];
    assert.ok((await page.evaluate(() => window.Casino.balance())) >= chips + paid, outcome);

    // No おまかせ: a blackjack round is played by hand (the casino's table and buttons), and goes on by itself at the end.
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.pending = { game: "blackjack", bet: 100 };
      s.bonus = [];
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await game.locator(".cs-felt.cs-bj").waitFor();
    assert.equal(await game.locator('[data-sg-game="auto"]').count(), 0, "no おまかせ button");
    // (A deal that is already over, a blackjack, just goes on.)
    for (let i = 0; i < 12 && (await game.locator('[data-sg-game="stand"]').count()); i++) await game.locator('[data-sg-game="stand"]').click();
    await page.waitForFunction((name) => JSON.parse(localStorage.getItem(name)).pending === null, SAVE);
    await settled();
    const auto = await saved();
    assert.equal(auto.pending, null);

    // チンチロ: the parent's throws are shown one at a time (with the throw number), then the
    // player throws (at most three times, as the parent), and the board goes on by itself.
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.pending = { game: "chinchiro", bet: 100 };
      s.bonus = [];
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await game.locator(".cs-felt.cs-chin .cs-chin-side").first().waitFor();
    const parentThrows = (await saved()).pending.round.parent.rolls.length;
    assert.ok(parentThrows >= 1 && parentThrows <= 3);
    for (let i = 0; i < 3; i++) {
      const throwBtn = game.locator('[data-sg-game="roll"]');
      if (!(await throwBtn.isVisible().catch(() => false))) {
        await page.waitForTimeout(800);
        if (!(await throwBtn.isVisible().catch(() => false))) break;
      }
      await throwBtn.click();
    }
    await page.waitForFunction((name) => JSON.parse(localStorage.getItem(name)).pending === null, SAVE);
    await settled();

    // チンチロ as at the casino: the parent's シゴロ does not end it, the child throws too (and a ゾロ目 wins ×3);
    // a ヒフミ loses ×2: the bet and as much again.
    const chinGame = async (parentDice, childDraws) => {
      await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
      await page.evaluate(([name, parentDice]) => {
        const s = JSON.parse(localStorage.getItem(name)),
          C = window.CasinoModel;
        s.pending = { game: "chinchiro", bet: 100, round: { parent: { rolls: [parentDice], hand: C.chinHand(parentDice), done: true }, child: C.chinStart() } };
        s.bonus = [];
        localStorage.setItem(name, JSON.stringify(s));
      }, [SAVE, parentDice]);
      const before = (await saved()).won;
      await tab.locator(".casino-game.mode-sugoroku").click();
      await game.locator('[data-sg-game="roll"]').waitFor();
      assert.match(await game.locator(".cs-hint").first().innerText(), /あなたの番です（3回まで）/);
      await page.evaluate((draws) => {
        const real = window.__realRandom || (window.__realRandom = crypto.getRandomValues.bind(crypto)),
          queue = draws.slice();
        crypto.getRandomValues = (array) => (queue.length ? ((array[0] = queue.shift()), array) : real(array));
      }, childDraws);
      await game.locator('[data-sg-game="roll"]').click();
      await page.waitForFunction((name) => JSON.parse(localStorage.getItem(name)).pending === null, SAVE);
      await settled();
      return (await saved()).won - before;
    };
    assert.equal(await chinGame([4, 5, 6], [2, 2, 2]), 500, "a child's 3-3-3 against シゴロ: ×3, 400 back and a ball (100 since 10.262)");
    assert.equal(await chinGame([3, 3, 4], [0, 1, 2]), -100, "a child's ヒフミ: ×2 lost, the bet (already paid) and 100 more");
    assert.equal(await chinGame([4, 5, 6], [3, 3, 4]), -100, "a point against シゴロ loses ×2 as well (the parent's シゴロ)");

    // ブラックジャック as at the casino: ダブル on the first two cards, スプリット on a pair (two hands, each played).
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.pending = { game: "blackjack", bet: 100, round: { deck: ["2c", "9d", "4h", "3c", "Td", "9s"], dealer: ["6h"], order: ["me"], turn: "me", done: false, seats: { me: { active: 0, hands: [{ cards: ["8h", "8d"], bet: 100, doubled: false, split: false, done: false }] } } } };
      s.bonus = [];
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await game.locator('[data-sg-game="hit"]').waitFor();
    assert.equal(await game.locator('[data-sg-game="double"]').count(), 1, "ダブル on the first two cards");
    await game.locator('[data-sg-game="split"]').click();
    assert.equal(await game.locator(".cs-seat-hand").count(), 2, "the two hands");
    assert.equal(await game.locator('[data-sg-game="split"]').count(), 0, "no split of 8+9");
    await game.locator('[data-sg-game="stand"]').click();
    await game.locator('[data-sg-game="stand"]').click();
    await page.waitForFunction((name) => JSON.parse(localStorage.getItem(name)).pending === null, SAVE);
    await settled();

    // The draws are fixed from here: the next values crypto gives go to the die, then the ball.
    const fix = (values) =>
      page.evaluate((values) => {
        const real = window.__realRandom || (window.__realRandom = crypto.getRandomValues.bind(crypto));
        window.__queue = values.slice();
        crypto.getRandomValues = (array) => (window.__queue.length ? ((array[0] = window.__queue.shift()), array) : real(array));
      }, values);
    // A ball on a number that is already open: it rolls in, greys out and gives twice the bet back (200).
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    const missNo = await page.evaluate(([name, cardName]) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.pos = 99;
      localStorage.setItem(name, JSON.stringify(s));
      const c = JSON.parse(localStorage.getItem(cardName));
      c.owners[0] = "amy";
      c.people = { amy: { n: "Amy", i: "" } };
      localStorage.setItem(cardName, JSON.stringify(c));
      return c.cells[0];
    }, [SAVE, CARD]);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    await settled();
    const before = await saved(),
      beforeCard = await card();
    // Die 1 onto START (10.262: the squares laid out again from one draw, the START wheel on 1 ball), START's wheel on its
    // ×0.5 slot (10.270: there is no ×0 any more). A ball on an open number pays 100 (as every ball) and fills the gauge by one.
    const zeroAt = await page.evaluate(() => window.SugorokuModel.RULES.normal[100].findIndex((x) => x.x === 0.5));
    await page.evaluate(() => {
      window.__lapSegs = [];
      const layer = document.querySelector(".sg-layer");
      new MutationObserver(() => layer.classList.contains("is-lapballs") && window.__lapSegs.push([...layer.querySelectorAll(".sg-seg-text")].map((t) => t.textContent).join())).observe(layer, { childList: true, subtree: true });
    });
    await fix([0, 0, 0, missNo - 1, zeroAt]);
    await screen.locator("[data-sg-roll]").click();
    await settled();
    // 10.270: the START BALL wheel shows one slice for each number of balls (not twenty thin ones).
    assert.ok((await page.evaluate(() => window.__lapSegs)).includes("1個,2個,3個,4個,5個"), JSON.stringify(await page.evaluate(() => window.__lapSegs)));
    const missed = await saved();
    assert.equal(missed.won - before.won, 100 + 50);
    assert.equal(missed.gauge, (before.gauge || 0) + 1);
    assert.notEqual(missed.layout, before.layout, "laid out again");
    assert.deepEqual((await card()).owners, beforeCard.owners);
    // The special number: the ball is gold, the SPECIAL BALL wheel spins and pays its multiple (×10 here).
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    const specialNo = await page.evaluate(([name, cardName]) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.pos = 99;
      localStorage.setItem(name, JSON.stringify(s));
      return JSON.parse(localStorage.getItem(cardName)).special;
    }, [SAVE, CARD]);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    const tenSpecial = await page.evaluate(() => window.SugorokuModel.RULES.wheels.special.findIndex((x) => x.x === 10));
    const specialBefore = await saved();
    await fix([0, 0, 0, specialNo - 1, tenSpecial, zeroAt]);
    await page.evaluate(() => {
      window.__layers2 = [];
      const layer = document.querySelector(".sg-layer");
      new MutationObserver(() => window.__layers2.push(layer.className)).observe(layer, { attributes: true, attributeFilter: ["class"] });
    });
    await screen.locator("[data-sg-roll]").click();
    await settled();
    assert.ok((await page.evaluate(() => window.__layers2)).some((c) => c.includes("is-special")), "the special wheel spun");
    assert.equal((await saved()).won - specialBefore.won, 100 + 1000 + 50, "the ball's 100, the wheel's ×10, the ×0.5 slot (10.270)");
    assert.deepEqual((await card()).owners, beforeCard.owners, "the special number opens no cell");
    // Items: kept as a count and not sold. ダブルダイス is used on the next roll
    // (two dice, the sum moves the piece) and gone afterwards; ぴったり needs a face before the roll.
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      // (back to the first layout: the rolls above passed START and laid the squares out again)
      Object.assign(s, { pos: 21, items: [], layout: undefined });
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    assert.equal(await screen.locator(".sg-items").isVisible(), false, "no items yet: no row for the bag");
    assert.equal(await screen.getByRole("button", { name: "ショップ" }).count(), 0, "items are not sold");
    // One ダブルダイス in the bag (as if the item wheel had given it).
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      Object.assign(s, { items: ["dice2", "guard"] });
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    assert.equal(await screen.locator('.sg-item[data-item="dice2"]').count(), 1);
    // The bag shows the picture and the count only (no name), on one line; the name is the label.
    assert.equal((await screen.locator('.sg-item[data-item="dice2"]').innerText()).trim(), "×1");
    assert.equal(await screen.locator('.sg-item[data-item="dice2"]').getAttribute("aria-label"), "ダブルダイス ×1");
    // A ガード in the bag is only shown (it is spent on a minus, when asked), and no longer pressed before a roll.
    assert.equal(await screen.locator('.sg-item[data-item="guard"]').getAttribute("aria-pressed"), null);
    assert.equal(await screen.locator(".sg-guard").count(), 0);
    // The bag's pictures stay small (a style lost once left them as big as the board).
    for (const img of await screen.locator(".sg-item .sg-ico img").all()) {
      const box = await img.boundingBox();
      assert.ok(box.width <= 40 && box.height <= 40, "item picture " + box.width + "x" + box.height);
    }
    assert.ok((await screen.locator(".sg-item").first().boundingBox()).height <= 60, "item chip stays small");
    await screen.locator('.sg-item[data-item="dice2"]').click();
    assert.equal(await screen.locator('.sg-item[data-item="dice2"]').getAttribute("aria-pressed"), "true");
    const posBefore = (await saved()).pos;
    await fix([2, 3, zeroAt]);
    await screen.locator("[data-sg-roll]").click();
    await settled();
    const doubled = await saved();
    assert.equal(doubled.pos, posBefore + 7, "dice 3 + 4");
    assert.deepEqual(doubled.items, ["guard"], "the ダブルダイス is used; the ガード stays");
    // ぴったり: the roll waits for a face.
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      Object.assign(s, { pos: 21, items: ["exact"] });
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator('.sg-item[data-item="exact"]').click();
    assert.equal(await screen.locator("[data-sg-roll]").isDisabled(), true);
    await screen.getByRole("button", { name: "出目 5" }).click();
    assert.equal(await screen.locator("[data-sg-roll]").isDisabled(), false);
    await fix([0, zeroAt]);
    await screen.locator("[data-sg-roll]").click();
    await settled();
    assert.equal((await saved()).pos, 26, "exactly 5");
    // The three ways of moving do not go together: choosing one lets go of the others. 倍がけ goes alone (10.262):
    // choosing it lets go of the others, choosing another lets go of it. A ガード in the bag does not get stuck.
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      Object.assign(s, { pos: 25, items: ["dice2", "dice3", "exact", "guard", "x2"] });
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await tab.locator(".casino-game.mode-sugoroku").click();
    const pressed = () => screen.locator('.sg-item[aria-pressed="true"]').evaluateAll((els) => els.map((e) => e.dataset.item).sort());
    for (const id of ["dice2", "dice3", "exact"]) await screen.locator('.sg-item[data-item="' + id + '"]').click();
    assert.deepEqual(await pressed(), ["exact"], "only the last way of moving stays");
    await screen.locator('.sg-item[data-item="dice3"]').click();
    await screen.locator('.sg-item[data-item="guard"]').click();
    assert.deepEqual(await pressed(), ["dice3"], "ガード cannot be pressed before a roll");
    await screen.locator('.sg-item[data-item="x2"]').click();
    assert.deepEqual(await pressed(), ["x2"], "倍がけ alone");
    await screen.locator('.sg-item[data-item="dice3"]').click();
    assert.deepEqual(await pressed(), ["dice3"], "another lets go of 倍がけ");
    await fix([0, 1, 2, zeroAt]);
    await screen.locator("[data-sg-roll]").click();
    await settled();
    const mixed = await saved();
    assert.equal(mixed.pos, 25 + 6, "dice 1 + 2 + 3 (onto a normal square)");
    assert.deepEqual(mixed.items, ["dice2", "exact", "guard", "x2"], "only the one used is gone; the ガード is kept");
    // 10.270: the items are on the normal wheel itself (each twice, with ×1 and ×2): the bag gets the item and the ×.
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      Object.assign(s, { pos: 20, items: [], layout: undefined });
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await tab.locator(".casino-game.mode-sugoroku").click();
    await settled();
    const guardAt = await page.evaluate(() => window.SugorokuModel.RULES.normal[100].findIndex((x) => x.give === "guard" && x.x === 2));
    const itemBefore = await saved();
    await fix([0, guardAt]);
    await screen.locator("[data-sg-roll]").click();
    await screen.locator(".sg-layer.is-normal .sg-wheel svg").waitFor({ state: "attached", timeout: 15000 });
    assert.equal(await screen.locator(".sg-wheel svg text:has-text('ガード×2')").count(), 1, "the item's slot on the normal wheel");
    assert.equal(await screen.locator(".sg-wheel svg text:has-text('−×')").count(), 0, "no minus slot");
    await settled();
    // (10.309) ×2 gives the item twice.
    assert.deepEqual((await saved()).items, ["guard", "guard"]);
    assert.equal((await saved()).won - itemBefore.won, 200);
    assert.equal(await screen.locator('.sg-item[data-item="guard"]').count(), 1);
    // (Back to a square before a normal one, with an empty bag, for what follows.)
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      Object.assign(s, { pos: 20, items: [] });
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    // The rules sheet explains the 確変 wheel (and no longer says the normal wheel pays ×10).
    await page.getByRole("button", { name: "すごろくビンゴの遊び方" }).click();
    const sheet = await page.locator(".sg-sheet").innerText();
    assert.match(sheet, /BONUS/);
    assert.doesNotMatch(sheet, /確変|激アツ/);
    assert.doesNotMatch(sheet, /×10〜×0/);
    await page.locator(".sg-sheet .sg-game-btn", { hasText: "閉じる" }).click();
    // Die 1 onto a normal square, the hidden ×0 slot, and the bonus wheel's ×20 (the hidden slot starts it on a draw of 0): two wheels, 2,000 back.
    const [kakuAt, tenAt] = await page.evaluate(() => [window.SugorokuModel.RULES.normal[100].findIndex((x) => x.kakuhen), window.SugorokuModel.RULES.kakuhen.findIndex((x) => x.x === 20)]);
    await fix([0, kakuAt, 0, tenAt]);
    const kakuBefore = await saved();
    await screen.locator("[data-sg-roll]").click();
    await page.locator(".sg-layer.is-kakuhen .sg-wheel-title").waitFor({ state: "attached", timeout: 15000 });
    assert.equal(await page.locator(".sg-layer.is-kakuhen .sg-wheel-title").textContent(), "BONUS");
    await settled();
    assert.equal((await saved()).won - kakuBefore.won, 150 + 2000, "(10.270: the hidden slot reads and pays ×1.5)");
    // (The layer is closed by now; shown again only for a picture of the 確変 wheel.)
    await page.evaluate(() => { document.querySelector(".sg-layer").hidden = false; });
    await page.screenshot({ path: "/tmp/sugoroku-kakuhen.png" });
    await page.evaluate(() => { document.querySelector(".sg-layer").hidden = true; });

    // Another player's ball shows their initial and name; the top row is the guest's own but its
    // last cell, so the next ball on that number makes a line of only the guest's balls.
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    const lastNo = await page.evaluate(([name, cardName]) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.stake = 400;
      s.pos = 99;
      localStorage.setItem(name, JSON.stringify(s));
      const c = JSON.parse(localStorage.getItem(cardName));
      c.owners = c.owners.map((o, i) => (i < 6 ? "GUEST-000" : i === 10 ? "amy" : ""));
      c.people = { amy: { n: "Amy", i: "" } };
      localStorage.setItem(cardName, JSON.stringify(c));
      return c.cells[6];
    }, [SAVE, CARD]);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    assert.equal(await screen.locator(".sg-cell").nth(10).getAttribute("data-initial"), "A");
    assert.match(await screen.locator(".sg-cell").nth(10).getAttribute("title"), /^Amyのボール/);
    assert.equal(await screen.locator(".sg-cell.is-mine").count(), 6);
    assert.ok((await screen.locator(".sg-cell.is-reach").count()) >= 1);
    // Die 1 onto START: the lap ball completes the row; the prize roulette stops on × 3, the bonus roulette on × 10.
    const wheelAt = (test, wheel = "bingo") => page.evaluate(([src, name]) => window.SugorokuModel.RULES.wheels[name].findIndex(Function("x", "return " + src)), [test, wheel]);
    const before20 = await saved();
    await fix([0, 0, 0, lastNo - 1, await wheelAt("x.x === 3", "prize"), await wheelAt("x.x === 10")]);
    // Every look the wheel layer takes is noted (with reduced motion the bingo wheel is gone again
    // within a few milliseconds, before START's own wheel).
    await page.evaluate(() => {
      window.__layers = [];
      const layer = document.querySelector(".sg-layer");
      new MutationObserver(() => window.__layers.push(layer.className)).observe(layer, { attributes: true, attributeFilter: ["class"] });
    });
    await screen.locator("[data-sg-roll]").click();
    await settled();
    assert.ok((await page.evaluate(() => window.__layers)).some((c) => c.includes("is-bingo")), "the bingo wheel spun");
    await playGame();
    const done = await saved(),
      doneCard = await card();
    assert.equal(done.bingos, before20.bingos + 1);
    // A line of only the guest's balls: the prize 700 × 3 × 1.1 = 2,310 and the bonus roulette's × 10 (1,000),
    // plus START's wheel (which can take up to five bets more).
    assert.ok(done.won - before20.won >= 3310 - 500, String(done.won - before20.won));
    // The finished row starts again: no balls, the same numbers; amy's ball stays.
    assert.deepEqual(doneCard.owners.slice(0, 7), ["", "", "", "", "", "", ""]);
    assert.ok(doneCard.cells.slice(0, 7).includes(lastNo));
    assert.equal(doneCard.owners[10], "amy");
    await page.screenshot({ path: "/tmp/sugoroku-after.png", fullPage: true });

    // The bonus roulette after a line (10.270: no ハズレ, no mini games): it stops on ×15, the finisher's alone.
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    const nextNo = await page.evaluate(([name, cardName]) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.pos = 99;
      localStorage.setItem(name, JSON.stringify(s));
      const c = JSON.parse(localStorage.getItem(cardName));
      c.owners = c.owners.map((o, i) => (i >= 7 && i < 13 ? "amy" : ""));
      localStorage.setItem(cardName, JSON.stringify(c));
      return c.cells[13];
    }, [SAVE, CARD]);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    await settled();
    // Then START's own wheel on its ×0.5.
    await fix([0, 0, 0, nextNo - 1, await wheelAt("x.x === 1", "prize"), await wheelAt("x.x === 15"), zeroAt]);
    const beforeLine = await saved();
    await screen.locator("[data-sg-roll]").click();
    // amy's balls share the line: the split pop-up comes first (amy's six balls, 100 each, and the guest's one).
    await screen.locator('[data-sg-split="close"]').click({ timeout: 20000 });
    await settled();
    const afterLine = await saved();
    assert.deepEqual(afterLine.bonus, [], "no mini game from the bingo wheel");
    // amy's row: no solo bonus, and the prize of 700 is shared by the balls on it, 100 each: amy's six parts (600) wait
    // on the card for her, the guest keeps 100; the ball's 100, the bonus roulette's ×15 (1,500), the ×0.5 (50).
    assert.equal(afterLine.won - beforeLine.won, 100 + 100 + 1500 + 50);
    assert.deepEqual((await card()).owed, { amy: 600 });

    // A mini game kept in a save from before 10.270 (10秒ぴったり of the bingo wheel) is still played: start → stop → on.
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.bonus = [{ game: "timer", mult: 2, bet: 100 }];
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    const beforeMini = await saved();
    await tab.locator(".casino-game.mode-sugoroku").click();
    const mini = screen.locator(".sg-layer.is-mini:not([hidden])");
    await mini.locator('[data-sg-game="start"]').waitFor();
    assert.match(await mini.locator(".sg-wheel-title").innerText(), /10秒ぴったり/);
    // A script's press does not start it; a real one does.
    await mini.locator('[data-sg-game="start"]').evaluate((b) => b.click());
    assert.equal((await saved()).bonus[0].started, undefined);
    await mini.locator('[data-sg-game="start"]').click();
    assert.equal((await saved()).bonus[0].started, true);
    await page.waitForTimeout(300);
    await mini.locator('[data-sg-game="stop"]').click();
    assert.match(await mini.locator(".sg-game-line").innerText(), /ずれ \d+\.\d\d秒　→　[\d,]+点/);
    // The score shows for a moment and the board goes on by itself.
    assert.equal(await mini.locator('[data-sg-game="next"]').count(), 0);
    await settled();
    await page.waitForFunction((name) => !JSON.parse(localStorage.getItem(name)).bonus.length, SAVE);
    const afterMini = await saved();
    assert.deepEqual(afterMini.bonus, []);
    assert.ok(afterMini.won - beforeMini.won >= 1000, "at least the floor of 10 times the bet");

    // The normal squares' quick games. ストップ (10.262: once, the gold part in the middle): stopped at once, a miss
    // (0) or, by luck, a clear (125). ハイ＆ロー (gone from the wheel in 10.262, kept for a save that has one waiting):
    // 5 then 9 and HIGH: a win, 1.25× the bet.
    const quickGame = async (game, play, extra = {}) => {
      await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
      await page.evaluate(([name, game, extra]) => {
        const s = JSON.parse(localStorage.getItem(name));
        s.bonus = [{ game, mult: 1, ...extra }];
        localStorage.setItem(name, JSON.stringify(s));
      }, [SAVE, game, extra]);
      const before = await saved();
      await tab.locator(".casino-game.mode-sugoroku").click();
      await play();
      await page.waitForFunction((name) => !JSON.parse(localStorage.getItem(name)).bonus.length, SAVE);
      return (await saved()).won - before.won;
    };
    const stopWon = await quickGame("stop", async () => {
      await mini.locator('[data-sg-game="start"]').click();
      await mini.locator('[data-sg-game="stop"]').click();
      await mini.locator(".sg-mini.is-over").waitFor();
      assert.match(await mini.locator(".sg-game-line").innerText(), /→　(125|0)枚/);
    });
    assert.ok([0, 125].includes(stopWon), String(stopWon));
    // STOP five times in a row: the rounds are counted; a miss on the first ends it at 0.
    const stop5 = await quickGame("stop", async () => {
      await mini.locator('[data-sg-game="start"]').waitFor();
      assert.match(await mini.locator(".sg-game-line").innerText(), /5回連続成功で 1,000枚/);
      assert.match(await mini.locator(".sg-stop-count").innerText(), /○ ○ ○ ○ ○　1\/5回目/);
      await mini.locator('[data-sg-game="start"]').click();
      // Left alone for 5 seconds: a miss (the result shows only a moment with reduced motion: caught as it comes).
      const over = await page.waitForFunction(() => document.querySelector(".sg-mini.is-over .sg-game-line")?.textContent, null, { timeout: 9000, polling: "raf" });
      assert.match(await over.jsonValue(), /時間切れ　→　0枚/);
    }, { bet: 100, level: 5 });
    assert.equal(stop5, 0);
    // 連打 (10.270): its rate wheel (×1–5, drawn on landing) spins first, then 10 seconds of tapping: the taps × the rate.
    const rushWon = await quickGame("rush", async () => {
      await page.evaluate(() => {
        window.__rushLayers = [];
        const layer = document.querySelector(".sg-layer");
        new MutationObserver(() => window.__rushLayers.push(layer.className)).observe(layer, { attributes: true, attributeFilter: ["class"] });
      });
      await mini.locator('[data-sg-game="start"]').waitFor({ timeout: 10000 });
      assert.match(await mini.locator(".sg-wheel-title").innerText(), /連打　×3/);
      await mini.locator('[data-sg-game="start"]').click();
      const pad = mini.locator('[data-sg-game="tap"]');
      await pad.waitFor({ timeout: 5000 });
      for (let i = 0; i < 5; i++) await pad.click();
      const over = await page.waitForFunction(() => document.querySelector(".sg-mini.is-over .sg-game-line")?.textContent, null, { timeout: 15000, polling: "raf" });
      assert.match(await over.jsonValue(), /5回 × 3　→　15枚/);
    }, { bet: 100, rate: 3 });
    assert.equal(rushWon, 15);
    const hiloWon = await quickGame("hilo", async () => {
      await fix([4, 8]);
      await mini.locator('[data-sg-game="flip"]').click();
      assert.equal(await mini.locator(".sg-hilo-card").first().innerText(), "5");
      await mini.locator('[data-sg-game="high"]').click();
      assert.match(await mini.locator(".sg-game-line").innerText(), /当たり　→　125枚/);
    });
    assert.equal(hiloWon, 125);
    // 同じ数は「ぴったり」と予想した人だけの当たり。HIGHを選んでいて同じ数なら、はずれ。
    const hiloSameHigh = await quickGame("hilo", async () => {
      await fix([4, 4]);
      await mini.locator('[data-sg-game="flip"]').click();
      await mini.locator('[data-sg-game="high"]').click();
      assert.match(await mini.locator(".sg-game-line").innerText(), /はずれ　→　0枚/);
    });
    assert.equal(hiloSameHigh, 0);
    const hiloSame = await quickGame("hilo", async () => {
      await fix([4, 4]);
      await mini.locator('[data-sg-game="flip"]').click();
      await mini.locator('[data-sg-game="same"]').click();
      assert.match(await mini.locator(".sg-game-line").innerText(), /ぴったり！×10　→　1,000枚/);
    });
    assert.equal(hiloSame, 1000);
    const hiloSameMiss = await quickGame("hilo", async () => {
      await fix([4, 8]);
      await mini.locator('[data-sg-game="flip"]').click();
      await mini.locator('[data-sg-game="same"]').click();
      assert.match(await mini.locator(".sg-game-line").innerText(), /はずれ　→　0枚/);
    });
    assert.equal(hiloSameMiss, 0);
    // サイコロ: three dice; the sum × 50 is the score.
    const diceWon = await quickGame("dice", async () => {
      assert.equal(await mini.locator(".sg-mini-dice .sg-mini-die").count(), 3);
      await mini.locator('[data-sg-game="roll"]').click();
      await mini.locator(".sg-mini.is-over").waitFor();
      assert.match(await mini.locator(".sg-game-line").innerText(), /\d \+ \d \+ \d = \d+/);
    });
    // (Played here at ×1: the sum × 50 is at most 900, under the floor of 10 times the bet, so it pays 1,000.)
    assert.equal(diceWon, 1000);
    // 暗算: the level is chosen first; the easy one pays 300 for a right answer.
    const mathWon = await quickGame("math", async () => {
      assert.deepEqual(await mini.locator('[data-sg-game^="level-"]').allInnerTexts(), ["かんたん　1,000点", "ふつう　1,000点", "むずかしい　3,000点"]);
      await mini.locator('[data-sg-game="level-easy"]').click();
      const text = (await mini.locator(".sg-mini-big").innerText()).replace(" =", "");
      const [a, op, b] = text.split(" ");
      const answer = op === "+" ? +a + +b : op === "−" ? a - b : a * b;
      for (const ch of String(answer)) await mini.locator('[data-key="' + ch + '"]').click();
      await mini.locator('[data-sg-game="answer"]').click();
      assert.match(await mini.locator(".sg-game-line").innerText(), /正解/);
    });
    assert.equal(mathWon, 1000, "300 at ×1, raised to the floor");
    // A quick game is played by hand (no automatic half-pay, no 早送り button).
    assert.equal(await screen.getByRole("button", { name: "早送り" }).count(), 0);
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.bonus = [{ game: "hilo", mult: 1 }];
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await mini.locator('[data-sg-game="flip"]').waitFor();
    assert.equal((await saved()).bonus.length, 1, "waits for the player");
    assert.equal(await mini.locator('[data-sg-game="auto"]').count(), 0);
    // ハイ＆ロー pays 10 times on the same number (ぴったり).
    assert.equal(await page.evaluate(() => window.SugorokuModel.gameScore("hilo", "tie", 100)), 1000);
    // Leave it: it scores 0 when opened again.
    await page.locator("dialog.casino-screen.is-sugoroku .cs-close").evaluate((b) => b.click());
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.bonus = [];
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);

    // A mini game left half way scores 0 when the game is opened again.
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      s.bonus = [{ game: "tap", mult: 1, started: true }];
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await mini.locator(".sg-mini.is-over").waitFor();
    assert.match(await mini.innerText(), /途中でやめたので0点/);
    await page.waitForFunction((name) => !JSON.parse(localStorage.getItem(name)).bonus.length, SAVE);
    assert.deepEqual((await saved()).bonus, []);
    // ガード: when a minus comes and one is held, the wheel's result is shown and the player is asked (once).
    const guardGame = async (choice) => {
      await page.locator("dialog.casino-screen.is-sugoroku .cs-close").evaluate((b) => b.click());
      await page.evaluate((name) => {
        const s = JSON.parse(localStorage.getItem(name)),
          M = window.SugorokuModel,
          at = M.RULES.board.indexOf("R", 1);
        Object.assign(s, { pos: at - 1, items: ["guard", "guard"], pending: null, bonus: [], hell: 0, layout: undefined });
        localStorage.setItem(name, JSON.stringify(s));
      }, SAVE);
      await tab.locator(".casino-game.mode-sugoroku").click();
      await screen.locator(".sg-card").first().waitFor();
      // (10.270: no minus on the roulette squares — a − square, its reel on 181)
      await fix([0, 81]);
      const before = await saved();
      await screen.locator("[data-sg-roll]").click();
      await screen.locator('[data-sg-game="guard-' + choice + '"]').waitFor({ timeout: 15000 });
      assert.match(await screen.locator(".sg-ask-what").innerText(), /−181/);
      assert.match(await screen.locator(".sg-layer.is-ask").innerText(), /必ず効くとは限りません/);
      // The ガード's own draw (10.262: 75 in 100 it works): a 0, it works.
      await fix([0]);
      await screen.locator('[data-sg-game="guard-' + choice + '"]').click();
      await settled();
      const after = await saved();
      return { won: after.won - before.won, items: after.items };
    };
    assert.deepEqual(await guardGame("yes"), { won: 0, items: ["guard"] }, "ガード spent: no minus, one left");
    assert.deepEqual(await guardGame("no"), { won: -181, items: ["guard", "guard"] }, "not spent: the minus is paid");
    // The board (10.262): 30 roulette squares, 5 ★, 14 !, one !!, 28 ＋, 20 −, one ↩; no ヘルモード (an old save's is let go).
    await page.locator("dialog.casino-screen.is-sugoroku .cs-close").evaluate((b) => b.click());
    const counts = () => page.evaluate(() => Object.fromEntries(["start", "normal", "accident", "event", "super", "blue", "red", "home"].map((k) => [k, document.querySelectorAll(".sg-sq.is-" + k).length])));
    await page.evaluate((name) => {
      const s = JSON.parse(localStorage.getItem(name));
      Object.assign(s, { hell: 60, pending: null, bonus: [], items: [] });
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    assert.deepEqual(await counts(), { start: 1, normal: 30, accident: 14, event: 5, super: 1, blue: 28, red: 20, home: 1 });
    assert.equal(await screen.locator(".sg-sq.is-super b").innerText(), "!!");
    assert.equal(await screen.locator(".sg-hell").count(), 0);
    assert.match(await screen.locator(".sg-gauge").textContent(), /自分のボール \d+個　ゲージ\d+\/10/);
    // One screen exactly, at small phone sizes too, with the bag full, ガード on and ぴったり's faces open.
    for (const [w, h] of [[320, 568], [360, 640], [375, 667], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.locator("dialog.casino-screen.is-sugoroku .cs-close").evaluate((b) => b.click());
      await page.evaluate((name) => {
        const s = JSON.parse(localStorage.getItem(name));
        Object.assign(s, { items: ["dice2", "dice3", "exact", "guard", "x2"], bonus: [], pending: null });
        localStorage.setItem(name, JSON.stringify(s));
      }, SAVE);
      await tab.locator(".casino-game.mode-sugoroku").click();
      await screen.locator(".sg-card").first().waitFor();
      await screen.locator('.sg-item[data-item="exact"]').click();
      await page.waitForFunction(() => { const d = document.querySelector("dialog.casino-screen.is-sugoroku"); return d.scrollHeight <= d.clientHeight; }, null, { timeout: 5000 }).catch(() => {});
      const fit = await page.evaluate(() => {
        const d = document.querySelector("dialog.casino-screen.is-sugoroku");
        const card = document.querySelector(".sg-card");
        return { scroll: d.scrollHeight, client: d.clientHeight, go: document.querySelector(".sg-go").getBoundingClientRect().bottom, wrap: document.querySelector(".sg-card-wrap").offsetWidth, cardScroll: card.scrollWidth, cardW: card.clientWidth };
      });
      assert.ok(fit.scroll <= fit.client && fit.go <= h && fit.wrap >= 150, "fits " + w + "x" + h + ": " + JSON.stringify(fit));
      assert.ok(fit.cardScroll <= fit.cardW + 2, "the 7 columns fit the card, not cut off: " + JSON.stringify(fit));
    }
    assert.deepEqual(errors, []);
    console.log("PASS: すごろくビンゴ card/track/jackpots, rolls pay and save, resume, an event game kept and settled (the dealer's and the parent's throws shown, no つづける), a ball off the card pays 2×, other players' balls by name, a line of own balls spins BINGO and starts the row again, a mini game played and paid, a left one scores 0");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
