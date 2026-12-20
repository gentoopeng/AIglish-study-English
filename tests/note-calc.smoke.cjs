// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/note-calc.smoke.cjs
// ノートの表の計算 (10.339): 計算 in a table cell opens the guide (the cell's address, the columns, quick commands); a
// command tapped goes into the cell and its answer is shown (the formula again when the cell is tapped). Typing a name
// offers the commands that start with it (ひらがな too); inside the brackets the command's help and the places (上, 左,
// [見出し]) are offered. A mistake shows a plain message. Only the formula is saved, the answer comes back after a reload,
// a 暗記シート made from the note has the answers (text that only starts with ＝ stays text), and 計算 outside a table opens the guide with a sample table.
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
    await page.waitForFunction(() => window.__learningBootReady === true && window.StudyNotes && window.NoteCalc);
    const id = await page.evaluate(() => window.StudyNotes.create("成績", window.StudyNotes.fromMarkdown("| 科目 | 点数 |\n|---|---|\n| 英語 | 80点 |\n| 数学 | 70点 |\n| 合計 | |\n| 平均 | |\n| 備考 | ＝ big |")));
    const root = page.locator("#studyNoteRoot"),
      dialog = page.locator("dialog[open]"),
      panel = root.locator(".note-calc-panel");
    const openNote = async () => {
      await page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("note"); });
      // (the note stays open when the tab is shown again)
      await root.locator(".sheet-row", { hasText: "成績" }).or(root.locator(".note-editor")).first().waitFor();
      if (!(await root.locator(".note-editor").count())) await root.locator(".sheet-row", { hasText: "成績" }).click();
      await root.locator(".note-editor table").first().waitFor();
    };
    const cell = (r, c) => root.locator(".note-editor tr").nth(r).locator("td,th").nth(c);
    // The caret into a cell with its text selected (what is typed next replaces it).
    const selectCell = (r, c) =>
      page.evaluate(([r, c]) => {
        const td = document.querySelectorAll(".note-editor tr")[r].children[c];
        document.querySelector(".note-editor").focus();
        const range = document.createRange();
        range.selectNodeContents(td);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }, [r, c]);
    await openNote();

    // 計算 in the empty 合計 cell: the guide, then 合計 tapped.
    await selectCell(3, 1);
    await root.getByRole("button", { name: "表の計算" }).click();
    await panel.waitFor();
    await panel.getByText("このマス B4").waitFor();
    assert.match(await panel.locator(".note-calc-cols").innerText(), /A=科目\s+B=点数/);
    await panel.getByRole("button", { name: "合計の式を入れる" }).click();
    assert.equal((await cell(3, 1).innerText()).trim(), "=合計(上)");
    await panel.getByText("答え 150点").waitFor();
    // Another cell: the answer is shown in place of the formula.
    await selectCell(1, 0);
    await page.waitForTimeout(100);
    assert.equal(await cell(3, 1).getAttribute("data-result"), "150点");
    assert.equal(await cell(3, 1).evaluate((td) => getComputedStyle(td, "::after").content), '"150点"');
    assert.equal(await panel.isHidden(), true);

    // Typed: a name in ひらがな offers 平均; inside the brackets its help and the places; 上 and ")" added.
    await selectCell(4, 1);
    await page.keyboard.type("=へい");
    await panel.getByRole("button", { name: "平均を入れる" }).click();
    assert.equal((await cell(4, 1).innerText()).trim(), "=平均(");
    await panel.locator(".note-calc-help", { hasText: "平均(範囲)" }).waitFor();
    await panel.getByRole("button", { name: "上", exact: true }).click();
    await panel.getByRole("button", { name: ")", exact: true }).click();
    assert.equal((await cell(4, 1).innerText()).trim(), "=平均(上)");
    await panel.getByText("答え 75点").waitFor(); // (the 合計 row above is not counted)

    // A mistake: a plain message, and ⚠ in the cell.
    await selectCell(4, 0);
    await page.keyboard.type("=1/0");
    await panel.getByText("⚠ 0 では割れません").waitFor();
    await selectCell(4, 0);
    await page.keyboard.type("平均");
    await root.getByText("保存しました").waitFor();

    // Saved: the formulas only (no answers or marks); after a reload the answers come back.
    const body = await page.evaluate((id) => window.StudyNotes.bodyOf(id), id);
    assert.match(body, /=合計\(上\)/);
    assert.match(body, /=平均\(上\)/);
    assert.doesNotMatch(body, /data-result|note-calc|data-error/);
    await page.reload();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudyNotes && window.NoteCalc);
    await openNote();
    assert.equal(await cell(3, 1).getAttribute("data-result"), "150点");
    assert.equal(await cell(4, 1).getAttribute("data-result"), "75点");
    // (text that only starts with ＝ — 「＝ big」 in a word list — stays text)
    assert.equal(await cell(5, 1).getAttribute("data-result"), null);
    assert.equal((await cell(5, 1).innerText()).trim(), "＝ big");

    // A 暗記シート from the note: the answers, not the formulas.
    await root.getByRole("button", { name: "ノートのメニュー" }).click();
    await dialog.getByRole("button", { name: "暗記シートにする", exact: true }).click();
    await dialog.getByRole("button", { name: "作る", exact: true }).click();
    await page.locator("#studySheetRoot .sheet-table").waitFor();
    const sheet = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000")).pop());
    assert.match(sheet.text, /合計｜「150点」/);
    assert.match(sheet.text, /平均｜「75点」/);
    assert.doesNotMatch(sheet.text, /=[^ ]/);
    assert.match(sheet.text, /備考｜「＝ big」/);

    // 計算 outside a table: the guide; its sample table is put into the note, with its answers.
    await openNote();
    await page.evaluate(() => {
      const p = document.querySelector(".note-editor").lastElementChild, range = document.createRange();
      document.querySelector(".note-editor").focus();
      range.selectNodeContents(p);
      range.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await root.getByRole("button", { name: "表の計算" }).click();
    await dialog.getByText("どこの数を使うか").waitFor();
    assert.ok((await dialog.locator(".note-calc-item").count()) >= 25);
    await dialog.getByRole("button", { name: "見本の表を入れる" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".note-editor table").length === 2);
    const sample = await root.locator(".note-editor table").nth(1).locator("td").evaluateAll((tds) => tds.map((td) => td.getAttribute("data-result") || td.textContent.trim()));
    assert.ok(sample.includes("237") && sample.includes("あと11") && sample.includes("2科目 達成"), sample.join("|"));
    // The page never scrolls sideways (a wide table scrolls inside the note).
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.screenshot({ path: process.env.SHOT || "/tmp/note-calc.png" });
    assert.deepEqual(errors, []);
    console.log("note-calc: ok");
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
