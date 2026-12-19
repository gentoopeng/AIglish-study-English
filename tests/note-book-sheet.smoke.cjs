// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/note-book-sheet.smoke.cjs
// (10.333) ノート → 単語帳の単語で暗記シートにする: the words of the chosen word book found in the note are hidden (phrases,
// inflected forms; not inside a longer word); the sheet links each word to that book first (単語帳で開く) and can be tested.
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
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudyNotes);
    // The pure extraction first.
    const marked = await page.evaluate(() =>
      window.StudyNotes.markBookWords("I played tennis and studied. We take off soon. He stopped. Display it. 「play」 stays.", [
        { word: "play" }, { word: "study" }, { word: "take off" }, { word: "stop" }, { word: "take" },
      ]),
    );
    assert.equal(marked.text, "I 「played」 tennis and 「studied」. We 「take off」 soon. He 「stopped」. Display it. 「play」 stays.");
    assert.equal(marked.count, 4);
    assert.equal((await page.evaluate(() => window.StudyNotes.markBookWords("北条氏と鎌倉幕府", [{ word: "鎌倉幕府" }, { word: "鎌倉" }]))).text, "北条氏と「鎌倉幕府」", "the longest first");
    // Two books with the same word: the sheet links to the chosen one.
    await page.evaluate(() => {
      const A = [{ num: 1, word: "play", meaning: "遊ぶ" }, { num: 2, word: "study", meaning: "勉強する" }, { num: 3, word: "take off", meaning: "離陸する" }];
      const B = [{ num: 7, word: "play", meaning: "劇" }];
      textbooksPool.push({ id: "bookA", name: "英単語", cover: "📔", coverType: "text" }, { id: "bookB", name: "別の本", cover: "📔", coverType: "text" });
      localStorage.setItem("core_v4_cache_bookA", JSON.stringify(A));
      localStorage.setItem("core_v4_cache_bookB", JSON.stringify(B));
      textbooksCacheMap.bookA = A;
      textbooksCacheMap.bookB = B;
      window.StudyNotes.create("英語メモ", "<p>I played tennis and studied hard.</p><p>The plane will take off soon.</p>");
      window.switchTab("reader");
      window.switchReaderSubTab("note");
      window.renderStudyNotes();
    });
    const root = page.locator("#view-reader");
    await page.evaluate(() => [...document.querySelectorAll("#view-reader .sheet-row")].find((r) => r.textContent.includes("英語メモ"))?.click());
    await root.getByRole("button", { name: "ノートのメニュー" }).click();
    await page.getByRole("button", { name: "単語帳の単語で暗記シートにする" }).click();
    await page.locator("#noteSheetBook").selectOption("bookA");
    await page.locator("[data-note-booksheet-make]").click();
    await page.locator("#studySheetRoot .sheet-body").waitFor();
    const sheet = await page.evaluate(() => window.StudySheetsApi.list().slice(-1)[0]);
    assert.equal(sheet.book, "bookA");
    assert.equal(sheet.title, "英語メモ（英単語）");
    assert.match(sheet.text, /「played」[\s\S]*「studied」[\s\S]*「take off」/);
    // Tapping a hidden word: it is from 英単語 (not 別の本), with 単語帳で開く; the test can start.
    await page.locator("#studySheetRoot .sheet-mask", { hasText: "played" }).first().click();
    assert.equal(await page.locator("#studySheetRoot .sheet-rate-book").innerText(), "英単語");
    assert.equal(await page.locator("#studySheetRoot .sheet-rate-jump").count(), 1);
    assert.equal(await page.locator("#studySheetRoot").getByRole("button", { name: "テスト開始" }).count(), 1);
    // A book with none of the note's words: said so, no sheet.
    const before = await page.evaluate(() => window.StudySheetsApi.list().length);
    await page.evaluate(() => { window.switchReaderSubTab("note"); window.renderStudyNotes(); });
    await page.evaluate(() => [...document.querySelectorAll("#view-reader .sheet-row")].find((r) => r.textContent.includes("英語メモ"))?.click());
    await root.getByRole("button", { name: "ノートのメニュー" }).click();
    await page.getByRole("button", { name: "単語帳の単語で暗記シートにする" }).click();
    await page.evaluate(() => { textbooksCacheMap.bookB = [{ num: 7, word: "zebra", meaning: "しまうま" }]; localStorage.setItem("core_v4_cache_bookB", JSON.stringify(textbooksCacheMap.bookB)); });
    await page.locator("#noteSheetBook").selectOption("bookB");
    await page.locator("[data-note-booksheet-make]").click();
    await page.locator(".library-editor-error", { hasText: "見つかりませんでした" }).waitFor();
    assert.equal(await page.evaluate(() => window.StudySheetsApi.list().length), before);
    assert.deepEqual(errors, []);
    console.log("PASS: a note's words found in a chosen word book become a 暗記シート linked to that book");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
