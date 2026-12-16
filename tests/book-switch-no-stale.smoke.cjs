// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/book-switch-no-stale.smoke.cjs
// (10.323) Opening another book: until its words are in, a redraw of the list (from anything else that redraws it) shows
// 単語を読み込んでいます…, not the previous book's words under the new book's name.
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
      const A = [{ num: 1, word: "apple", meaning: "りんご" }],
        B = [{ num: 1, word: "bear", meaning: "くま" }];
      textbooksPool.push({ id: "shA", name: "配信A", cover: "📔", coverType: "text" }, { id: "shB", name: "配信B", cover: "📔", coverType: "text" });
      localStorage.setItem("core_v4_cache_shA", JSON.stringify(A));
      localStorage.setItem("core_v4_cache_shB", JSON.stringify(B));
      textbooksCacheMap.shA = A;
      textbooksCacheMap.shB = B;
    });
    await page.locator("#nav-vocab").click();
    await page.evaluate(() => window.selectVocabLibraryBook("shA"));
    await page.waitForFunction(() => /apple/.test(document.getElementById("vocabListContainer").textContent));
    // B's words take a while; something redraws the list meanwhile.
    await page.evaluate(() => {
      const real = window.loadUserVocabProgress;
      window.loadUserVocabProgress = async (...a) => {
        await new Promise((r) => (window.__releaseB = r));
        return real(...a);
      };
      window.selectVocabLibraryBook("shB");
    });
    await page.waitForFunction(() => typeof window.__releaseB === "function");
    await page.evaluate(() => window.renderVocabList());
    const during = await page.locator("#vocabListContainer").textContent();
    assert.doesNotMatch(during, /apple/, "not the previous book's words");
    assert.match(during, /単語を読み込んでいます/);
    await page.evaluate(() => window.__releaseB());
    await page.waitForFunction(() => /bear/.test(document.getElementById("vocabListContainer").textContent));
    assert.deepEqual(errors, []);
    console.log("PASS: while another book opens, the list shows loading, not the previous book's words");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
