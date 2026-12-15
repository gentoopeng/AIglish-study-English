// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-edit.smoke.cjs
// 暗記シートの並び替えと編集 (10.258): 並び替え moves sheets up and down (kept after a reload; a new sheet comes first);
// 編集 changes the title, the text and the choices: ⚪︎△✕ of words still there stay, others go, the words shown are
// hidden again, a stopped test does not resume; a sheet without 「」 is refused. Followed sheets have no 編集.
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
    await page.goto("http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets);
    const root = page.locator("#studySheetRoot"),
      dialog = page.locator("dialog[open]");
    const now = Date.now();
    await page.evaluate((now) => {
      localStorage.setItem("aiglish_study_sheets_GUEST-000", JSON.stringify([
        { id: "sheet_a", title: "A", text: "「甲」と「乙」。", createdAt: now - 3000, open: [0, 1], marks: { 甲: { s: "ok", at: 1 }, 乙: { s: "bad", at: 1 } }, choices: { 甲: ["丙"] }, kinds: { 甲: "person" } },
        { id: "sheet_b", title: "B", text: "「子」。", createdAt: now - 2000, open: [] },
        { id: "sheet_c", title: "C", text: "「丑」。", createdAt: now - 1000, open: [] },
      ]));
    }, now);
    const open = () => page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("sheet"); window.renderStudySheets(); });
    const titles = () => root.locator(".sheet-row-wrap .sheet-row-title").allInnerTexts();
    await open();
    assert.deepEqual(await titles(), ["C", "B", "A"]);
    // 並び替え: A up twice → A, C, B; kept after a reload.
    await root.getByRole("button", { name: /並び替え/ }).click();
    await root.getByRole("button", { name: "Aを上へ" }).click();
    await root.getByRole("button", { name: "Aを上へ" }).click();
    assert.deepEqual(await titles(), ["A", "C", "B"]);
    assert.equal(await root.getByRole("button", { name: "Aを上へ" }).isDisabled(), true);
    await root.getByRole("button", { name: /並び替えを終わる/ }).click();
    await page.reload();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets);
    await open();
    assert.deepEqual(await titles(), ["A", "C", "B"]);
    // 編集: the editor shows the text with its 【選択肢】 (and the kind).
    await root.locator(".sheet-row", { hasText: "A" }).first().click();
    await root.getByRole("button", { name: /編集/ }).click();
    assert.equal(await dialog.locator("textarea").inputValue(), "「甲」と「乙」。\n\n【選択肢】\n甲 [人物] :: 丙");
    // A text without 「」 is refused.
    await dialog.locator("textarea").fill("なにもない");
    await dialog.getByRole("button", { name: "保存" }).click();
    await dialog.getByText("「」で囲まれた重要語がありません").waitFor();
    // Saved: a new title, 乙 out and 丁 in, new choices.
    await dialog.locator('[data-sheet-field="title"]').fill("江戸のまとめ");
    await dialog.locator("textarea").fill("「甲」と「丁」。\n\n【選択肢】\n甲 [人物] :: 丙 / 戊\n丁 :: 己");
    await dialog.getByRole("button", { name: "保存" }).click();
    await root.getByText("江戸のまとめ").waitFor();
    const a = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000")).find((x) => x.id === "sheet_a"));
    assert.deepEqual([a.title, a.text, a.open, Object.keys(a.marks).filter((w) => a.marks[w].s !== "none"), a.choices.甲, a.choices.丁, a.kinds.甲], ["江戸のまとめ", "「甲」と「丁」。", [], ["甲"], ["丙", "戊"], ["己"], "person"]);
    assert.ok(a.updatedAt > 0);
    // A new sheet comes first.
    await root.getByRole("button", { name: /一覧/ }).click();
    await page.evaluate((now) => {
      const list = JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000"));
      list.push({ id: "sheet_d", title: "D", text: "「寅」。", createdAt: now + 1000, open: [] });
      localStorage.setItem("aiglish_study_sheets_GUEST-000", JSON.stringify(list));
    }, now);
    await page.reload();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets);
    await open();
    assert.deepEqual(await titles(), ["D", "江戸のまとめ", "C", "B"]);
    assert.deepEqual(errors, []);
    console.log("study-sheet-edit smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
