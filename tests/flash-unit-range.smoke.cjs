// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/flash-unit-range.smoke.cjs
// (10.340) 単語カード: the number range follows the ticked units, and a range kept from the last start never hides words.
// Kate's case: a book of 650 words kept the range 1〜650; it grew to 675, and the unit 青年期 (#659-675) gave
// 「指定した番号と理解度に該当する単語がありません」 while 情報倫理 (#644-658) gave 7 of its 15 words.
// - A save from before 10.340 (no "full") does not bring its range back: the whole book is shown.
// - A ticked unit sets the range to it (and back to the whole book when none is ticked); all its words are asked.
// - A whole-book range is the whole book next time, words added since included; ticked units come back with their range.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [],
      alerts = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => { alerts.push(d.message()); d.accept(); });
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto("http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    const setBook = (count) =>
      page.evaluate((count) => {
        const unit = (n) => (n <= 3 ? "環境倫理" : n <= 7 ? "情報倫理" : "青年期");
        const W = Array.from({ length: count }, (_, i) => ({ num: i + 1, word: "w" + (i + 1), meaning: "意味" + (i + 1), unit: unit(i + 1) }));
        if (!textbooksPool.some((b) => b.id === "unitBook")) textbooksPool.push({ id: "unitBook", name: "単元の本", cover: "📔", coverType: "text" });
        localStorage.setItem("core_v4_cache_unitBook", JSON.stringify(W));
        textbooksCacheMap.unitBook = W;
      }, count);
    await setBook(10);
    // A save from 10.330: the range 1〜6 of when the book had 6 words.
    await page.evaluate(() => localStorage.setItem("aiglish_flash_setup_GUEST-000_unitBook", JSON.stringify({ dir: "en2ja", statuses: { ok: true, so: true, bad: true, none: true }, units: [], start: 1, end: 6, at: 1 })));
    await page.locator("#nav-vocab").click();
    const open = async () => {
      await page.evaluate(() => { window.switchTab("vocab"); window.openBookFlashcardSettings("unitBook"); });
      await page.locator("dialog.book-flashcard-dialog[open]").waitFor();
    };
    const range = async () => [await page.locator("#flashcardRangeStart").inputValue(), await page.locator("#flashcardRangeEnd").inputValue()];
    const start = async () => {
      await page.evaluate(() => window.startFlashcardFromSettings());
      await page.waitForFunction(() => !document.querySelector("dialog.book-flashcard-dialog[open]"));
      await page.waitForTimeout(300);
    };
    await open();
    assert.deepEqual(await range(), ["1", "10"], "an old save's range is not brought back");

    // A unit ticked: the range is that unit's; unticked, the whole book again.
    const unitBox = (name) => page.locator("#flashcardUnitList label", { hasText: name }).locator("input");
    await unitBox("青年期").check();
    assert.deepEqual(await range(), ["8", "10"]);
    await unitBox("情報倫理").check();
    assert.deepEqual(await range(), ["4", "10"]);
    await unitBox("青年期").uncheck();
    assert.deepEqual(await range(), ["4", "7"]);
    await unitBox("情報倫理").uncheck();
    assert.deepEqual(await range(), ["1", "10"]);

    // Kate's case: a range left short (1〜6) and a unit beyond it ticked: every word of the unit is asked.
    await page.locator("#flashcardRangeEnd").fill("6");
    await unitBox("青年期").check();
    await start();
    assert.deepEqual(alerts, []);
    assert.deepEqual((await page.evaluate(() => flashcardOriginQueue.map((c) => c.num))).sort((a, b) => a - b), [8, 9, 10]);
    // The unit comes back with its range.
    await open();
    assert.equal(await unitBox("青年期").isChecked(), true);
    assert.deepEqual(await range(), ["8", "10"]);

    // The whole book: saved as such, and the whole book next time after it grew to 12 words.
    await unitBox("青年期").uncheck();
    await start();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_flash_setup_GUEST-000_unitBook")).full), true);
    await setBook(12);
    await open();
    assert.deepEqual(await range(), ["1", "12"]);
    // A range set by hand still comes back.
    await page.locator("#flashcardRangeStart").fill("2");
    await page.locator("#flashcardRangeEnd").fill("5");
    await start();
    await open();
    assert.deepEqual(await range(), ["2", "5"]);
    assert.deepEqual(errors, []);
    console.log("PASS: the flashcard range follows the ticked units; a kept range never hides words");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
