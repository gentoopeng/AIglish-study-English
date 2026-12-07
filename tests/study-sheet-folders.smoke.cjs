// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-folders.smoke.cjs
// 暗記シート (10.250): folders like the bookshelf's (make, put a sheet in, open, rename, remove: the sheets go back to
// 未分類); the hidden words are a soft band, not black; study time counts while a sheet (or its test) is open.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto(process.env.APP_URL || "http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets);
    await page.evaluate(() => {
      localStorage.setItem("aiglish_study_sheets_" + myId, JSON.stringify([
        { id: "s1", title: "江戸の改革", text: "「田沼意次」は「工藤平助」の意見を聞いた。", choices: {}, createdAt: 2, open: [] },
        { id: "s2", title: "英文法", text: "I 「would」 go.", choices: {}, createdAt: 1, open: [] },
      ]));
      window.switchTab("reader");
      window.switchReaderSubTab("sheet");
    });
    const root = page.locator("#studySheetRoot"),
      dialog = page.locator("dialog[open]");
    await root.getByText("江戸の改革").waitFor();
    // Make a folder and put 江戸の改革 in it.
    await root.getByRole("button", { name: /フォルダを作る/ }).click();
    await dialog.locator('[data-sheet-field="folder"]').fill("日本史");
    await dialog.getByRole("button", { name: "OK" }).click();
    await root.getByText("📁 日本史").waitFor();
    assert.match(await root.innerText(), /このフォルダは空です/);
    await root.getByRole("button", { name: /すべて/ }).click();
    await root.getByRole("button", { name: "江戸の改革をフォルダに入れる" }).click();
    await dialog.locator('[data-sheet-field="move"]').selectOption("日本史");
    await dialog.getByRole("button", { name: "入れる" }).click();
    // The top: the folder (1枚) and only 英文法 outside it.
    await root.locator(".sheet-folder-row", { hasText: "日本史" }).waitFor();
    assert.match(await root.locator(".sheet-folder-row", { hasText: "日本史" }).innerText(), /1枚/);
    assert.equal(await root.locator(".sheet-row-wrap").count(), 1);
    assert.match(await root.locator(".sheet-row-wrap").innerText(), /英文法/);
    // A new folder made while moving.
    await root.getByRole("button", { name: "英文法をフォルダに入れる" }).click();
    await dialog.locator('[data-sheet-field="move"]').selectOption({ label: "＋ 新しいフォルダ…" });
    await dialog.locator('[data-sheet-field="newFolder"]').fill("英語");
    await dialog.getByRole("button", { name: "入れる" }).click();
    await root.locator(".sheet-folder-row", { hasText: "英語" }).waitFor();
    // Open 日本史, rename it, then remove it: its sheet goes back to 未分類, nothing is deleted.
    await root.locator(".sheet-folder-row", { hasText: "日本史" }).click();
    await root.getByText("江戸の改革").waitFor();
    await root.getByRole("button", { name: "フォルダの管理" }).click();
    await dialog.getByRole("button", { name: "名前を変える" }).click();
    await dialog.locator('[data-sheet-field="folder"]').fill("近世");
    await dialog.getByRole("button", { name: "OK" }).click();
    await root.getByText("📁 近世").waitFor();
    let saved = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_" + myId)).map((s) => [s.id, s.folder || ""]));
    assert.deepEqual(saved, [["s1", "近世"], ["s2", "英語"]]);
    // The hidden words: a soft band, not black. Study time counts while the sheet is open.
    await root.getByText("江戸の改革").click();
    const bg = await page.locator(".sheet-mask").first().evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.notEqual(bg, "rgb(5, 7, 12)");
    assert.match(bg, /rgba\(148, 163, 184/);
    await page.waitForTimeout(1500);
    const before = await page.evaluate(() => todayStudySeconds);
    await page.waitForTimeout(3500);
    assert.ok((await page.evaluate(() => todayStudySeconds)) - before >= 2, "an open sheet counts as studying");
    await root.getByRole("button", { name: /一覧/ }).click();
    await root.getByRole("button", { name: "フォルダの管理" }).click();
    await dialog.getByRole("button", { name: "フォルダを消す" }).click();
    await root.locator(".sheet-folder-row", { hasText: "英語" }).waitFor();
    saved = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_" + myId)).map((s) => [s.id, s.folder || ""]));
    assert.deepEqual(saved, [["s1", ""], ["s2", "英語"]]);
    assert.equal(await root.locator(".sheet-folder-row", { hasText: "近世" }).count(), 0);
    // The list alone does not count.
    const idle = await page.evaluate(() => todayStudySeconds);
    await page.waitForTimeout(2200);
    assert.ok((await page.evaluate(() => todayStudySeconds)) - idle <= 1, "the list alone is not studying");
    assert.deepEqual(errors, []);
    console.log("study-sheet-folders smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
