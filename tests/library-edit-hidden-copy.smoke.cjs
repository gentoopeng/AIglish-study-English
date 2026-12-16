// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/library-edit-hidden-copy.smoke.cjs
// (10.322) 編集 on a distributed book whose own copy was taken off the list: the copy was opened out of sight (the header
// said 共通単語帳, the list did not show it, the player thought the words had moved). Now it is put back in the list first.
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
      const A = [{ num: 1, word: "apple", meaning: "りんご" }, { num: 2, word: "ant", meaning: "あり" }];
      textbooksPool.push({ id: "shA", name: "配信A", cover: "📔", coverType: "text" });
      localStorage.setItem("core_v4_cache_shA", JSON.stringify(A));
      textbooksCacheMap.shA = A;
    });
    await page.locator("#nav-vocab").click();
    // The copy, made once, then taken off the list.
    await page.evaluate(() => window.editLibraryBook("shA"));
    await page.locator("#libraryCopyConfirm").click();
    await page.waitForFunction(() => /^personal_/.test(currentTextbook) && vocabList.length === 2);
    const copyId = await page.evaluate(() => currentTextbook);
    await page.evaluate((id) => {
      const key = "core_v4_personal_library_GUEST-000",
        data = JSON.parse(localStorage.getItem(key));
      data.hidden.push(id);
      localStorage.setItem(key, JSON.stringify(data));
      window.setBookOrder([]);
      window.selectVocabLibraryBook("shA");
    }, copyId);
    await page.waitForFunction(() => currentTextbook === "shA");
    assert.equal(await page.evaluate((id) => textbooksPool.some((b) => b.id === id), copyId), false, "taken off the list");
    // 編集 again: the copy comes back to the list and opens under its own name.
    await page.evaluate(() => window.editLibraryBook("shA"));
    await page.waitForFunction((id) => currentTextbook === id && vocabList.length === 2, copyId);
    assert.equal(await page.evaluate((id) => textbooksPool.some((b) => b.id === id), copyId), true, "back in the list");
    assert.equal(await page.evaluate((id) => JSON.parse(localStorage.getItem("core_v4_personal_library_GUEST-000")).hidden.includes(id), copyId), false);
    await page.waitForFunction(() => /配信A（自分用）/.test(document.body.innerText));
    assert.doesNotMatch(await page.locator("#view-vocab").innerText(), /共通単語帳/);
    assert.deepEqual(errors, []);
    console.log("PASS: 編集 on a distributed book whose copy was taken off the list brings the copy back and opens it by name");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
