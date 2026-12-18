// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/vocab-rate-and-flash-setup.smoke.cjs
// (10.330) 1) The word list narrowed by the past correct rate (the ○ share of every ○△✕ kept for the word's meanings),
// e.g. 70%以上 / 50%未満; words never answered are left out while it narrows; each card says its rate.
// 2) 単語カード: the settings of the last start of a book (direction, ○△✕, range) come back when its settings open again.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto("http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    await page.evaluate(() => {
      const W = [1, 2, 3, 4, 5].map((n) => ({ num: n, word: "w" + n, meaning: "意味" + n }));
      textbooksPool.push({ id: "rateBook", name: "正答率の本", cover: "📔", coverType: "text" });
      localStorage.setItem("core_v4_cache_rateBook", JSON.stringify(W));
      textbooksCacheMap.rateBook = W;
    });
    await page.locator("#nav-vocab").click();
    await page.evaluate(() => window.selectVocabLibraryBook("rateBook"));
    await page.waitForFunction(() => vocabList.length === 5);
    await page.evaluate(() => {
      const h = { 1: ["ok", "ok", "ok", "bad"], 2: ["bad", "bad", "ok"], 3: ["ok", "so"] };
      for (const w of vocabList) if (h[w.num]) w.meanings[0].history = h[w.num];
      window.renderVocabList();
    });
    const shown = () => page.evaluate(() => [...document.querySelectorAll("#vocabListContainer .word-row-container")].map((c) => c.dataset.wordNum));
    assert.deepEqual(await shown(), ["1", "2", "3", "4", "5"]);
    await page.locator("#vocabRateFilter").selectOption("ge70");
    assert.deepEqual(await shown(), ["1"], "75% only");
    assert.match(await page.locator('#vocabListContainer .word-row-container[data-word-num="1"]').innerText(), /正答率 75%/);
    await page.locator("#vocabRateFilter").selectOption("ge50");
    assert.deepEqual(await shown(), ["1", "3"], "75% and 50% (△ is not correct)");
    await page.locator("#vocabRateFilter").selectOption("lt50");
    assert.deepEqual(await shown(), ["2"], "33%; never answered left out");
    await page.locator("#vocabRateFilter").selectOption("");
    assert.deepEqual(await shown(), ["1", "2", "3", "4", "5"]);
    assert.equal(await page.locator('#vocabListContainer .vocab-rate-tag').count(), 0, "no rate shown when not narrowing");

    // The flashcard settings: set once, started, then opened again.
    await page.evaluate(() => window.openBookFlashcardSettings("rateBook"));
    await page.locator("dialog.book-flashcard-dialog[open]").waitFor();
    await page.locator("#btnCardJa2en").click();
    await page.locator('.flashcard-status-filter[data-status="ok"]').click();
    await page.locator("#flashcardRangeStart").fill("2");
    await page.locator("#flashcardRangeEnd").fill("4");
    await page.evaluate(() => window.startFlashcardFromSettings());
    await page.waitForFunction(() => !document.querySelector("dialog.book-flashcard-dialog[open]"));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_flash_setup_GUEST-000_rateBook")));
    assert.deepEqual([saved.dir, saved.statuses.ok, saved.statuses.bad, saved.start, saved.end], ["ja2en", false, true, 2, 4]);
    await page.evaluate(() => { window.switchTab("vocab"); window.openBookFlashcardSettings("rateBook"); });
    await page.locator("dialog.book-flashcard-dialog[open]").waitFor();
    assert.equal(await page.locator("#btnCardJa2en").evaluate((b) => b.classList.contains("active")), true, "direction kept");
    assert.equal(await page.locator('.flashcard-status-filter[data-status="ok"]').getAttribute("aria-pressed"), "false", "○ still off");
    assert.equal(await page.locator('.flashcard-status-filter[data-status="bad"]').getAttribute("aria-pressed"), "true");
    assert.deepEqual([await page.locator("#flashcardRangeStart").inputValue(), await page.locator("#flashcardRangeEnd").inputValue()], ["2", "4"]);
    assert.deepEqual(errors, []);
    console.log("PASS: the word list narrows by the past correct rate; the flashcard settings of the last start come back");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
