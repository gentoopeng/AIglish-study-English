// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/note-table-sheet.smoke.cjs
// (10.335) A note's table made into a 暗記シート keeps its table shape: the cells are hidden in place. How to hide is
// chosen: chosen columns (the first one shown by default), or row by row (the first column shown and the rest of a row
// opened together, 行ごとにめくる, which can also be switched in the sheet). Hiding every column is refused. A test
// from a table shows each row with its headings. The column kept in view while scrolling sideways is chosen (10.338).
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
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudyNotes && window.StudyNotes);
    await page.evaluate(() => {
      const md = "| 単語 | 意味 | 例文 |\n|---|---|---|\n| apple | **りんご** | I eat an apple. |\n| river | 川 | The river is long. |\n| | | |\n| book | 本 | |";
      window.StudyNotes.create("英単語の表", window.StudyNotes.fromMarkdown(md));
    });
    const root = page.locator("#studyNoteRoot"),
      sheetRoot = page.locator("#studySheetRoot"),
      dialog = page.locator("dialog[open]");
    const openNote = async () => {
      await page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("note"); });
      // (the note stays open when the tab is shown again)
      await root.locator(".sheet-row", { hasText: "英単語の表" }).or(root.locator(".note-editor")).first().waitFor();
      if (!(await root.locator(".note-editor").count())) await root.locator(".sheet-row", { hasText: "英単語の表" }).click();
      await root.getByRole("button", { name: "ノートのメニュー" }).click();
      await dialog.getByRole("button", { name: "暗記シートにする", exact: true }).click();
    };
    const last = () => page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000")).pop());

    // Columns: 単語 shown, 意味 and 例文 hidden by default; 例文 unticked here. Every column ticked is refused.
    await openNote();
    assert.equal(await dialog.getByLabel("単語").isChecked(), false);
    assert.equal(await dialog.getByLabel("意味").isChecked(), true);
    assert.equal(await dialog.getByLabel("例文").isChecked(), true);
    await dialog.getByLabel("単語").check();
    await dialog.getByRole("button", { name: "作る", exact: true }).click();
    await dialog.getByText("見せる列を1つ残してください").waitFor();
    await dialog.getByLabel("単語").uncheck();
    await dialog.getByLabel("例文").uncheck();
    await dialog.getByRole("button", { name: "作る", exact: true }).click();
    await sheetRoot.locator(".sheet-table").waitFor();
    let sheet = await last();
    assert.equal(sheet.text, "単語｜意味｜例文\napple｜「りんご」｜I eat an apple.\nriver｜「川」｜The river is long.\nbook｜「本」｜");
    assert.equal(sheet.reveal, undefined);
    assert.deepEqual(await sheetRoot.locator(".sheet-table th").allInnerTexts(), ["単語", "意味", "例文"]);
    assert.equal(await sheetRoot.locator(".sheet-table tr").count(), 4);
    assert.equal(await sheetRoot.locator(".sheet-table td:nth-child(2) .sheet-mask").count(), 3);
    assert.equal(await sheetRoot.locator(".sheet-table td:nth-child(1) .sheet-mask").count(), 0);
    // (10.336) Short cells stay on one line on a phone (a year was squeezed to one digit per line, masks tall and empty).
    const rowHeights = await sheetRoot.locator(".sheet-table tr").evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().height));
    assert.ok(rowHeights.every((h) => h < 48), rowHeights.join(","));
    // One tap opens that cell only.
    await sheetRoot.locator(".sheet-mask").first().click();
    assert.equal(await sheetRoot.locator(".sheet-mask.open").count(), 1);
    // (10.337) A table scrolled sideways stays where it was when a mask is tapped (the sheet is drawn again).
    await page.setViewportSize({ width: 300, height: 844 });
    await page.evaluate(() => window.renderStudySheets());
    await page.waitForTimeout(150);
    const wrap = sheetRoot.locator(".sheet-table-wrap");
    const left = await wrap.evaluate((w) => { w.scrollLeft = 60; return w.scrollLeft; });
    assert.ok(left > 0, "the table scrolls sideways at this width");
    // (tapped where it is: Playwright's click would first scroll the table to bring the mask out from under the first column)
    await sheetRoot.locator(".sheet-table tr").nth(2).locator(".sheet-mask").first().evaluate((m) => m.click());
    await page.waitForTimeout(150);
    assert.equal(await sheetRoot.locator(".sheet-mask.open").count(), 2);
    assert.equal(await sheetRoot.locator(".sheet-table-wrap").evaluate((w) => w.scrollLeft), left);
    await page.setViewportSize({ width: 390, height: 844 });
    // (10.338) The pinned column is chosen (the first one at first; another one, or none).
    const pin = sheetRoot.getByLabel("固定する列");
    assert.deepEqual(await pin.locator("option").allInnerTexts(), ["なし", "単語", "意味", "例文"]);
    assert.equal(await pin.inputValue(), "0");
    const pinned = () => sheetRoot.locator(".sheet-table tr").nth(1).locator("td").evaluateAll((tds) => tds.map((td) => getComputedStyle(td).position));
    assert.deepEqual(await pinned(), ["sticky", "static", "static"]);
    await pin.selectOption({ label: "意味" });
    await page.waitForFunction(() => document.querySelector(".sheet-table tr:nth-child(2) td:nth-child(2)").classList.contains("sheet-pin"));
    assert.deepEqual(await pinned(), ["static", "sticky", "static"]);
    assert.equal(await sheetRoot.getByLabel("固定する列").inputValue(), "1");
    assert.equal((await last()).pin, 1);
    await sheetRoot.getByLabel("固定する列").selectOption({ label: "なし" });
    await page.waitForFunction(() => !document.querySelector(".sheet-table .sheet-pin"));
    assert.equal((await last()).pin, -1);

    // Rows: the first column shown, the rest of a row opened together.
    await openNote();
    await dialog.getByLabel(/行ごとに隠す/).check();
    assert.equal(await dialog.getByLabel("意味").isDisabled(), true);
    await dialog.getByRole("button", { name: "作る", exact: true }).click();
    await sheetRoot.locator(".sheet-table").waitFor();
    sheet = await last();
    assert.match(sheet.text, /^単語｜意味｜例文\napple｜「りんご」｜「I eat an apple\.」\n/);
    assert.equal(sheet.reveal, "row");
    const rowBtn = sheetRoot.getByRole("button", { name: "行ごとにめくる" });
    assert.equal(await rowBtn.getAttribute("aria-pressed"), "true");
    const row1 = sheetRoot.locator(".sheet-table tr").nth(1);
    await row1.locator(".sheet-mask").first().click();
    assert.equal(await row1.locator(".sheet-mask.open").count(), 2);
    assert.equal(await sheetRoot.locator(".sheet-mask.open").count(), 2);
    // Tapped again (the selected word): the row closes.
    await sheetRoot.locator(".sheet-table tr").nth(1).locator(".sheet-mask").first().click();
    assert.equal(await sheetRoot.locator(".sheet-mask.open").count(), 0);
    // Switched off in the sheet: one cell at a time.
    await rowBtn.click();
    assert.equal(await sheetRoot.getByRole("button", { name: "行ごとにめくる" }).getAttribute("aria-pressed"), "false");
    await sheetRoot.locator(".sheet-table tr").nth(2).locator(".sheet-mask").first().click();
    assert.equal(await sheetRoot.locator(".sheet-mask.open").count(), 1);
    assert.equal((await last()).reveal, undefined);
    // A test from the table: each question shows the row with its headings.
    await sheetRoot.getByRole("button", { name: "テスト開始" }).click();
    const ctx = await sheetRoot.locator(".sheet-quiz-context").innerText();
    assert.match(ctx, /^単語：(apple|river|book) ／ 意味：/, ctx);
    // The choices come from the same column first: a 例文 question gets the other 例文 (the column has two more).
    const choices = await sheetRoot.locator(".sheet-quiz-opt:not(.sheet-quiz-dk)").allInnerTexts();
    const sentences = choices.filter((c) => /\.$/.test(c.trim())).length;
    if (/例文：（/.test(ctx)) assert.ok(sentences >= 2, choices.join(","));
    else assert.equal(choices.filter((c) => ["りんご", "川", "本"].includes(c.trim())).length, 3, choices.join(","));
    await page.screenshot({ path: process.env.SHOT || "/tmp/note-table-sheet.png" });
    assert.deepEqual(errors, []);
    console.log("note-table-sheet: ok");
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
