// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-notes.smoke.cjs
// ノート (10.259): a note is made, titled and kept (also after a reload); a Markdown table from an AI pasted in becomes a
// table (bold kept, typing goes after it); bold, colour and a table's rows/columns from the toolbar; a word linked to
// its word book; a note turned into a 暗記シート (bold words hidden, table rows joined with ｜); anything unsafe in a
// stored body is cleaned; each note is its own key and the cloud save takes this account's notes only.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto("http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudyNotes);
    const root = page.locator("#studyNoteRoot"),
      dialog = page.locator("dialog[open]");
    const open = () => page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("note"); });
    await open();
    await root.getByText("まだノートがありません").waitFor();
    await root.getByRole("button", { name: /新しいノート/ }).click();
    const editor = root.locator(".note-editor");
    await editor.waitFor();
    await page.waitForTimeout(120);
    await root.locator(".note-title-input").fill("北条氏まとめ");
    await editor.click();
    // A Markdown table pasted in: a table; what is typed next goes after it.
    await page.evaluate(() => {
      const md = "| 人物 | 役職 | 出来事 |\n|---|---|---|\n| **北条時政** | 初代執権 | 比企能員の変 |\n| **北条義時** | 2代執権 | **承久の乱** |";
      const dt = new DataTransfer();
      dt.setData("text/plain", md);
      document.querySelector(".note-editor").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.keyboard.type("執権は北条氏");
    assert.equal(await editor.locator("table tr").count(), 3);
    assert.deepEqual(await editor.locator("th").allInnerTexts(), ["人物", "役職", "出来事"]);
    assert.equal(await editor.locator("td b").count(), 3);
    assert.match(await editor.locator("p").last().innerText(), /執権は北条氏/);
    // Bold from the toolbar on a selection.
    await page.evaluate(() => {
      const p = [...document.querySelectorAll(".note-editor p")].pop(), r = document.createRange();
      r.setStart(p.firstChild, 3); r.setEnd(p.firstChild, 6);
      getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await root.getByRole("button", { name: "太字" }).click();
    assert.match(await editor.innerHTML(), /北条氏<\/(b|span)>|font-weight/);
    // A row and a column added from a cell.
    await editor.locator("td").first().click();
    await root.getByRole("button", { name: "表を入れる" }).click();
    await root.getByRole("button", { name: "下に行を足す" }).click();
    await root.getByRole("button", { name: "表を入れる" }).click();
    await root.getByRole("button", { name: "右に列を足す" }).click();
    assert.equal(await editor.locator("table tr").count(), 4);
    assert.equal(await editor.locator("table tr").first().locator("th").count(), 4);
    await root.getByText("保存しました").waitFor();
    // Kept after a reload (the title and the table).
    await page.reload();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudyNotes);
    await open();
    await root.locator(".sheet-row", { hasText: "北条氏まとめ" }).click();
    assert.equal(await root.locator(".note-editor table tr").count(), 4);
    // Turned into a 暗記シート: bold words hidden, rows joined with ｜.
    await root.getByRole("button", { name: "ノートのメニュー" }).click();
    await dialog.getByRole("button", { name: "暗記シートにする", exact: true }).click();
    // (10.335) A note with a table asks how to hide: here, the bold words as before.
    await dialog.getByLabel("太字・マーカーの語だけ隠す").check();
    await dialog.getByRole("button", { name: "作る", exact: true }).click();
    await page.locator("#studySheetRoot .sheet-body").waitFor();
    const sheet = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000")).pop());
    assert.equal(sheet.title, "北条氏まとめ");
    assert.match(sheet.text, /「北条時政」｜初代執権｜比企能員の変/);
    assert.match(sheet.text, /「北条義時」｜2代執権｜「承久の乱」/);
    // A word linked to its word book, and opened from the note.
    await page.locator("#nav-vocab").click();
    await page.getByRole("button", { name: "＋ 単語帳を作る", exact: true }).click();
    await page.locator("#libraryBookName").fill("日本史の語");
    await page.locator("#libraryBookWords").fill("1:執権:鎌倉幕府の役職:\n2:承久の乱:1221年:");
    await page.getByRole("button", { name: "単語帳を作る", exact: true }).click();
    await page.locator("#vocabLibraryBooks .textbook-list-item").filter({ hasText: "日本史の語" }).waitFor();
    await open();
    // (the note last open is open again)
    await root.locator(".note-editor").waitFor();
    await page.evaluate(() => {
      const p = [...document.querySelectorAll(".note-editor p")].pop(), t = p.firstChild, r = document.createRange();
      r.setStart(t, 0); r.setEnd(t, 2);
      document.querySelector(".note-editor").focus();
      getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await root.getByRole("button", { name: "単語帳にリンク" }).click();
    const link = root.locator(".note-editor a.note-word");
    await link.waitFor();
    assert.equal(await link.innerText(), "執権");
    assert.equal(await link.getAttribute("data-num"), "1");
    await link.click();
    await root.getByRole("button", { name: /「執権」を単語帳で開く/ }).click();
    await page.waitForFunction(() => currentActiveTabId === "vocab");
    // A stored body with unsafe parts is cleaned when read.
    const cleaned = await page.evaluate(() => window.StudyNotes.clean('<p onclick="x()">a<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">b</a><span style="color:red;position:fixed">c</span><a class="note-word" data-book="bk" data-num="12">d</a></p>'));
    assert.equal(cleaned, '<p>ab<span style="color:red">c</span><a class="note-word" data-book="bk" data-num="12">d</a></p>');
    // Cleaning (10.260 review): a white/transparent background is not a marker; Docs' <b style="font-weight:normal"> is
    // not bold; a table of only |---| lines does not break; such text is not hidden in a 暗記シート.
    const more = await page.evaluate(() => {
      const S = window.StudyNotes;
      return {
        bg: S.clean('<p><span style="background-color: transparent">a</span><span style="background-color: rgb(255, 255, 255)">b</span><span style="background-color: #fde68a">c</span></p>'),
        docs: S.clean('<b style="font-weight:normal" id="docs-internal-guid-1"><span>本文</span></b>'),
        sep: S.fromMarkdown("|---|---|\n|---|---|"),
        sheet: S.toSheetText('<p><span style="background-color: transparent">北条</span>の<span style="background-color:#fde68a">執権</span></p>'),
      };
    });
    assert.deepEqual(more, { bg: '<p><span>a</span><span>b</span><span style="background-color:rgb(253, 230, 138)">c</span></p>', docs: "<span>本文</span>", sep: "", sheet: "北条の「執権」" });
    // Typing then the editor drawn again at once (the tab tapped again): what was typed is kept.
    await page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("note"); });
    await root.locator(".note-editor").waitFor();
    await root.locator(".note-editor").click();
    await page.keyboard.press("End");
    await page.keyboard.type("すぐ描き直し");
    await page.evaluate(() => window.renderStudyNotes());
    assert.match(await root.locator(".note-editor").innerText(), /すぐ描き直し/);
    // Storage: the list and one key per note, under this account; another account's note is not in the cloud save.
    const keys = await page.evaluate(() => {
      localStorage.setItem("aiglish_note_nzzzzzzz_someone", "<p>x</p>");
      localStorage.setItem("aiglish_notes_someone", "[]");
      const saved = Object.keys(window.__collectGameSaveData().localStorage).filter((k) => k.startsWith("aiglish_note"));
      return { saved, list: JSON.parse(localStorage.getItem("aiglish_notes_GUEST-000")).map((n) => n.title) };
    });
    assert.deepEqual(keys.list, ["北条氏まとめ"]);
    assert.ok(keys.saved.includes("aiglish_notes_GUEST-000") && keys.saved.some((k) => /^aiglish_note_n[a-z0-9]+_GUEST-000$/.test(k)), JSON.stringify(keys.saved));
    assert.ok(!keys.saved.some((k) => k.endsWith("_someone")), JSON.stringify(keys.saved));
    assert.deepEqual(errors, []);
    console.log("study-notes smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
