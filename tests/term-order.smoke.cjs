// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/term-order.smoke.cjs
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 } }),
      errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      localStorage.setItem("aiglish_sound_settings", JSON.stringify({ enabled: false }));
    });
    await page.goto("http://127.0.0.1:8000");
    await page.waitForFunction(() => window.TermOrder && window.openTermOrder);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    await page.locator("#nav-vocab").click();
    await page.getByRole("button", { name: "＋ 単語帳を作る", exact: true }).click();
    await page.locator("#libraryBookName").fill("年代テスト");
    await page.locator("#libraryBookTermMode").check();
    await page.locator("#libraryBookWords").fill(
      ["1:織田信長:①1582 「本能寺の変」で死亡②1575「長篠の戦い」:", "2:源頼朝:1192 「鎌倉幕府」を開いた:", "3:徳川家康:①1603 江戸幕府を開いた②1600 関ヶ原の戦い:"].join("\n"),
    );
    await page.getByRole("button", { name: "単語帳を作る", exact: true }).click();
    await page.locator("#vocabLibraryBooks .textbook-list-item").filter({ hasText: "年代テスト" }).waitFor();
    // The study menu offers it only for books in 用語・年号モード.
    await page.getByRole("button", { name: "年代テストの学習方法を選ぶ" }).click();
    await page.getByRole("button", { name: "年代並べ替え", exact: true }).click();
    // The range screen first: the whole book to begin with; a range with too few events cannot start.
    const screen = page.locator(".term-order-screen");
    await screen.locator("[data-term-order-start]").waitFor();
    assert.equal(await screen.getByLabel("開始番号").inputValue(), "1");
    assert.equal(await screen.getByLabel("終了番号").inputValue(), "3");
    assert.match(await screen.locator(".review-description").last().innerText(), /この範囲：5件（年 5・世紀 0・時代 0）/);
    await screen.getByLabel("開始番号").fill("2");
    await screen.getByLabel("終了番号").fill("2");
    assert.equal(await screen.locator("[data-term-order-start]").isDisabled(), true);
    assert.match(await screen.locator(".review-description").last().innerText(), /並べ替えができません/);
    await screen.getByLabel("開始番号").fill("1");
    await screen.getByLabel("終了番号").fill("3");
    assert.equal(await screen.locator("[data-term-order-start]").isDisabled(), false);
    // A range of years too (the year; for a century or an era, the year it began): both ranges together.
    assert.equal(await screen.getByLabel("開始年").inputValue(), "1192");
    assert.equal(await screen.getByLabel("終了年").inputValue(), "1603");
    await screen.getByLabel("開始年").fill("1500");
    await screen.getByLabel("終了年").fill("1700");
    assert.match(await screen.locator(".review-description").last().innerText(), /この範囲：4件/);
    await screen.getByLabel("終了年").fill("1580");
    assert.equal(await screen.locator("[data-term-order-start]").isDisabled(), true, "only the year 1575 is left");
    await screen.getByLabel("開始年").fill("1192");
    await screen.getByLabel("終了年").fill("1603");
    assert.equal(await screen.locator("[data-term-order-start]").isDisabled(), false);
    await screen.locator("[data-term-order-start]").click();
    await page.locator(".term-order-screen .term-order-item").first().waitFor();
    for (let round = 0; round < 10; round++) {
      const items = page.locator(".term-order-screen .term-order-list button");
      assert.equal(await items.count(), 4);
      const years = await page.evaluate(() => {
        const heads = [...document.querySelectorAll(".term-order-list button")].map((b) => b.querySelector("span").textContent);
        const yearOf = { 本能寺の変で死亡: 1582, 長篠の戦い: 1575, 鎌倉幕府を開いた: 1192, 江戸幕府を開いた: 1603, 関ヶ原の戦い: 1600 };
        return heads.map((h) => yearOf[h]);
      });
      const order = years.map((y, i) => [y, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
      // Round one: tap one wrong, take it back, then answer correctly. Round two: answer wrong.
      if (round === 0) {
        await items.nth(order[3]).click();
        assert.equal(await items.nth(order[3]).getAttribute("data-place"), "1");
        await items.nth(order[3]).click();
        assert.equal(await items.nth(order[3]).getAttribute("data-place"), "");
      }
      const taps = round === 1 ? order.slice().reverse() : order;
      assert.equal(await page.getByRole("button", { name: "判定する" }).isDisabled(), true);
      for (const i of taps) await items.nth(i).click();
      if (round === 0 && process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
      await page.getByRole("button", { name: "判定する" }).click();
      assert.equal(await page.locator(".term-order-verdict").textContent(), round === 1 ? "正しい順番" : "正解！");
      const shown = await page.locator(".is-judged .term-order-item em").allTextContents();
      assert.deepEqual(shown, years.slice().sort((a, b) => a - b).map((y) => y + "年"));
      if (round === 1) {
        assert.equal(await page.locator(".is-judged .is-wrong").count() > 0, true);
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace(".png", "-judged.png") });
      }
      await page.getByRole("button", { name: round === 9 ? "結果を見る" : "次へ" }).click();
    }
    assert.equal(await page.locator(".term-order-score").textContent(), "9 / 10 問正解");
    // 範囲を変える: back to the range screen (the last range is kept), here 2〜3 (three different years).
    await page.getByRole("button", { name: "範囲を変える" }).click();
    await screen.locator("[data-term-order-start]").waitFor();
    assert.equal(await screen.getByLabel("開始番号").inputValue(), "1");
    await screen.getByLabel("開始番号").fill("2");
    assert.match(await screen.locator(".review-description").last().innerText(), /この範囲：3件/);
    await screen.locator("[data-term-order-start]").click();
    await page.locator(".term-order-screen .term-order-item").first().waitFor();
    assert.equal(await page.locator(".term-order-screen .term-order-list button").count(), 3, "three different years in 2〜3");
    await page.locator(".term-order-screen").getByRole("button", { name: "終了" }).click();
    await page.evaluate((id) => window.openTermOrder(id), await page.evaluate(() => textbooksPool.find((b) => b.name === "年代テスト").id));
    await screen.locator("[data-term-order-start]").waitFor();
    assert.equal(await screen.getByLabel("開始番号").inputValue(), "2", "the range is remembered for next time");
    await page.locator(".term-order-screen").getByRole("button", { name: "終了" }).click();
    assert.equal(await page.locator(".term-order-screen").count(), 0);
    // A load that finishes after its screen was closed does not touch the screen opened since.
    const book = await page.evaluate(() => textbooksPool.find((b) => b.name === "年代テスト").id);
    await page.evaluate((id) => {
      const files = window.TextbookFiles,
        original = files.getWords.bind(files);
      window.__releaseStale = null;
      files.getWords = (b) => {
        if (window.__releaseStale === null)
          return new Promise((resolve) => (window.__releaseStale = () => resolve(original(b))));
        return original(b);
      };
      window.openTermOrder(id);
    }, book);
    await page.locator(".term-order-screen").getByRole("button", { name: "終了" }).click();
    await page.evaluate((id) => window.openTermOrder(id), book);
    await page.locator(".term-order-screen [data-term-order-start]").click();
    await page.locator(".term-order-screen .term-order-item").first().waitFor();
    await page.locator(".term-order-screen .term-order-list button").first().click();
    await page.evaluate(() => window.__releaseStale());
    await page.waitForTimeout(300);
    assert.equal(await page.locator(".term-order-screen").count(), 1);
    assert.equal(await page.locator('.term-order-screen .term-order-list button[data-place="1"]').count(), 1);
    await page.locator(".term-order-screen").getByRole("button", { name: "終了" }).click();
    // Other books do not show it.
    await page.getByRole("button", { name: "＋ 単語帳を作る", exact: true }).click();
    await page.locator("#libraryBookName").fill("英単語");
    await page.locator("#libraryBookWords").fill("1:apple:りんご:");
    await page.getByRole("button", { name: "単語帳を作る", exact: true }).click();
    await page.getByRole("button", { name: "英単語の学習方法を選ぶ" }).click();
    assert.equal(await page.getByRole("button", { name: "年代並べ替え", exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS: 年代並べ替え in the study menu of term-mode books only, tap order with take-back, judged with years, ten rounds and a score");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
