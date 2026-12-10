// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-quiz-extras.smoke.cjs
// 暗記シート (10.277): 「わからない」 in a test (a ✕); the words of a question that are in a word book underlined, a tap
// opening the word book (the test kept); a safety copy on this device when sheets or many ○✕ would be lost, offered
// back without removing anything now; the file backup has the sheets and notes.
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
    const root = page.locator("#studySheetRoot");
    const KEY = "aiglish_study_sheets_GUEST-000";
    await page.evaluate((key) => {
      // A word book with 株仲間, 寛政の改革 and "reform"; a sheet whose sentences have them outside the blanks.
      textbooksPool = [{ id: "bk_x", name: "日本史の語" }];
      currentTextbook = "bk_x";
      vocabList = [{ num: 1, word: "株仲間", meaning: "商工業者の同業組合" }, { num: 2, word: "寛政の改革", meaning: "松平定信の改革" }, { num: 3, word: "reform", meaning: "改革" }];
      localStorage.setItem("aiglish_sheet_quiz_count", "2");
      localStorage.setItem(key, JSON.stringify([{ id: "sheet_q1", title: "江戸", text: "「田沼意次」は株仲間を認めた。\n「松平定信」が寛政の改革（reform）を行った。", choices: { 田沼意次: ["水野忠邦"], 松平定信: ["新井白石"] }, createdAt: Date.now(), open: [] }]));
      window.__tabs = [];
      const sw = window.switchTab;
      window.switchTab = (t) => { window.__tabs.push(t); return sw(t); };
      window.switchTab("reader");
      window.switchReaderSubTab("sheet");
      window.renderStudySheets();
    }, KEY);
    await root.getByText("江戸").first().click();
    await root.getByRole("button", { name: "テスト開始" }).click();
    // The words in a word book are underlined in the question (not the blank).
    await root.locator(".sheet-quiz-link").first().waitFor();
    const links = await root.locator(".sheet-quiz-link").allTextContents();
    assert.ok(links.length >= 1 && links.every((t) => ["株仲間", "寛政の改革", "reform"].includes(t)), JSON.stringify(links));
    // 「わからない」: a ✕ (the sheet's mark is ✕).
    const asked = await page.evaluate(() => {
      const ctx = document.querySelector(".sheet-quiz-context").textContent;
      return ctx.includes("株仲間") ? "田沼意次" : "松平定信";
    });
    await root.getByRole("button", { name: "わからない" }).click();
    await root.locator(".sheet-quiz-mark", { hasText: "× わからない" }).waitFor();
    assert.equal(await page.evaluate(([key, w]) => JSON.parse(localStorage.getItem(key))[0].marks[w].s, [KEY, asked]), "bad");
    // A tap on an underlined word opens the word book; the test is kept (続きから).
    await root.locator(".sheet-quiz-link").first().click();
    await page.waitForFunction(() => window.__tabs.includes("vocab"));
    await page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("sheet"); window.renderStudySheets(); });
    await root.getByRole("button", { name: /中断|一覧/ }).first().click().catch(() => {});
    // ---- the safety copy ----
    await page.evaluate((key) => {
      const list = JSON.parse(localStorage.getItem(key));
      list[0].marks = { 田沼意次: { s: "ok", at: 1 }, 松平定信: { s: "bad", at: 1 } };
      list.push({ id: "sheet_q2", title: "鎌倉", text: "「源頼朝」", choices: {}, createdAt: 1, open: [], marks: { 源頼朝: { s: "ok", at: 1 } } });
      localStorage.setItem(key, JSON.stringify(list));
      window.StudySheetsApi.reload();
      // Something saves an empty list (as 10.271 could): a safety copy is kept first.
      const now = window.StudySheetsApi.list();
      now.length = 0;
      window.StudySheetsApi.create("新しい", "「北条泰時」が御成敗式目を定めた。");
    }, KEY);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_safety_sheets_GUEST-000")).length), 1);
    await page.evaluate(() => { window.renderStudySheets(); });
    await root.getByRole("button", { name: /一覧/ }).click().catch(() => {});
    const safety = root.getByRole("button", { name: /前の状態から戻す（シート 2 枚・○✕ 0 個）/ });
    await safety.waitFor();
    await safety.click();
    const dialog = page.locator("dialog[open]");
    assert.match(await dialog.innerText(), /いまのシートや○✕は消えません/);
    await dialog.getByRole("button", { name: "戻す" }).click();
    await root.getByText("鎌倉").waitFor();
    const back = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).map((s) => [s.title, Object.keys(s.marks || {}).length]), KEY);
    assert.deepEqual(back.map((x) => x[0]).sort(), ["新しい", "江戸", "鎌倉"]);
    assert.deepEqual(back.find((x) => x[0] === "鎌倉")[1], 1, "the ○✕ come back with the sheet");
    assert.equal(await root.getByRole("button", { name: /前の状態から戻す/ }).count(), 0, "nothing more to bring back");
    // The safety copy stays on this device (not in the cloud save); a deleted sheet makes none.
    assert.equal(await page.evaluate(() => /aiglish_safety_/.test(JSON.stringify(window.collectAllData ? window.collectAllData() : {}))), false);
    // ---- the file backup has the sheets and notes ----
    assert.deepEqual(await page.evaluate(() => [
      window.FileBackups.allowed("aiglish_study_sheets_GUEST-000", "GUEST-000"),
      window.FileBackups.allowed("aiglish_notes_GUEST-000", "GUEST-000"),
      window.FileBackups.allowed("aiglish_note_n123_GUEST-000", "GUEST-000"),
      window.FileBackups.allowed("aiglish_sheet_tests_GUEST-000", "GUEST-000"),
      window.FileBackups.allowed("aiglish_safety_sheets_GUEST-000", "GUEST-000"),
      window.FileBackups.allowed("aiglish_study_sheets_someone", "GUEST-000"),
    ]), [true, true, true, true, false, false]);
    // A note that starts with "[" or "{" is kept as text and does not stop the backup (10.278).
    assert.deepEqual(await page.evaluate(() => window.FileBackups.clean({ localStorage: {
      "aiglish_note_n1_GUEST-000": "[メモ] 鎌倉 {1192}",
      "aiglish_note_n2_GUEST-000": "{\"a\":1",
    }, memory: {} }, "GUEST-000").localStorage), {
      "aiglish_note_n1_GUEST-000": "[メモ] 鎌倉 {1192}",
      "aiglish_note_n2_GUEST-000": "{\"a\":1",
    });
    assert.deepEqual(errors, []);
    console.log("PASS: わからない is a ✕; the words of a question in a word book are underlined and open it; a safety copy is kept and offered back (nothing now removed); the file backup has the sheets and notes");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
