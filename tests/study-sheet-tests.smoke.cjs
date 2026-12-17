// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-tests.smoke.cjs
// 暗記シートのテストの記録 (10.253): a test stopped half way is resumed where it was (also after a reload), and not after
// the text changed; the results show the rate, the questions answered wrong first, the change from the last test and
// a graph from the second one; "間違えた問題だけ" asks only those; 記録 shows the graph, recent results and the words
// missed most. The records are kept per account (in the cloud save) and nothing is stored under an odd key.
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
    const text = "「田沼意次」は「株仲間」を認めた。\n「松平定信」が「寛政の改革」を行った。";
    await page.evaluate((text) => {
      localStorage.setItem("aiglish_sheet_quiz_count", "2");
      localStorage.setItem("aiglish_study_sheets_GUEST-000", JSON.stringify([{ id: "sheet_t1", title: "江戸", text, choices: { 田沼意次: ["水野忠邦"], 株仲間: ["座"], 松平定信: ["新井白石"], 寛政の改革: ["享保の改革"] }, createdAt: Date.now(), open: [] }]));
    }, text);
    const open = async () => {
      await page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("sheet"); window.renderStudySheets(); });
      await root.getByText("江戸").first().click();
    };
    // Answers the question on screen: right or wrong (2 choices: the answer and one other).
    const answer = async (right) => {
      const word = await page.evaluate(() => {
        const ctx = document.querySelector(".sheet-quiz-context").textContent;
        const opts = [...document.querySelectorAll(".sheet-quiz-opt")].map((b) => b.textContent);
        const sheet = JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000"))[0];
        const words = (sheet.text.match(/「[^」]+」/g) || []).map((m) => m.slice(1, -1));
        // The answer is the sheet word among the choices whose sentence matches the question.
        return opts.find((o) => words.includes(o) && sheet.text.split("\n").some((l) => l.includes("「" + o + "」") && ctx.replace(/（　　）/, "").split("").filter((c) => l.includes(c)).length > ctx.length * 0.6 - 3)) || opts[0];
      });
      const opts = await page.locator(".sheet-quiz-opt").allTextContents();
      await page.locator(".sheet-quiz-opt", { hasText: right ? word : opts.find((o) => o !== word) }).first().click();
      await page.locator(".sheet-quiz-grade").click();
    };
    await open();
    await root.getByRole("button", { name: "テスト開始" }).click();
    await answer(true);
    await answer(false);
    // Stopped half way: 「続きから（3/4問目）」, also after a reload.
    await root.getByRole("button", { name: /中断/ }).click();
    await root.getByRole("button", { name: "続きから（3/4問目）" }).waitFor();
    await page.reload();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets);
    await open();
    await root.getByRole("button", { name: "続きから（3/4問目）" }).click();
    await root.getByText("3 / 4 問目").waitFor();
    await answer(true);
    await answer(true);
    // The results: 75%, one wrong question shown first, no comparison yet.
    await root.locator(".sheet-quiz-pct", { hasText: "75%" }).waitFor();
    // (10.325) A finished test counts once (its own ○✕ marks are not another practice).
    assert.deepEqual(await page.evaluate(() => { const t = JSON.parse(localStorage.getItem("aiglish_sheet_tests_GUEST-000")).sheet_t1; return [t.done, t.practice]; }), [1, 0]);
    assert.match(await root.locator(".sheet-section-label").first().innerText(), /間違えた問題（1）/);
    assert.equal(await root.locator(".sheet-quiz-q").count(), 1);
    assert.equal(await root.locator(".sheet-quiz-diff").count(), 0);
    await root.getByRole("button", { name: "全問を見る" }).click();
    assert.equal(await root.locator(".sheet-quiz-q").count(), 4);
    // Only the wrong one again: one question; it is not compared with whole tests.
    await root.getByRole("button", { name: "間違えた問題だけ" }).click();
    await root.getByText("1 / 1 問目").waitFor();
    await answer(true);
    await root.locator(".sheet-quiz-pct", { hasText: "100%" }).waitFor();
    assert.equal(await root.locator(".sheet-quiz-diff").count(), 0);
    // A second whole test: all right. Compared with the first, best updated, with a graph.
    await root.getByRole("button", { name: "もう一度" }).click();
    for (let i = 0; i < 4; i++) await answer(true);
    await root.locator(".sheet-quiz-diff", { hasText: "前回 75% → 今回 100%（+25）" }).waitFor();
    await root.getByText("自己ベスト更新！").waitFor();
    assert.equal(await root.locator(".sheet-chart polyline").count(), 1);
    assert.equal(await root.locator(".sheet-chart circle").count(), 2);
    // 記録 on the sheet: the last result, the graph, the word missed, recent results.
    await root.getByRole("button", { name: "シートに戻る" }).click();
    await root.getByRole("button", { name: /記録（前回 100%）/ }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.getByText("2回 ・ 最高 100% ・ 平均 88% ・ 前回 100%").waitFor();
    assert.equal(await dialog.locator(".sheet-history-chip").count(), 1);
    assert.equal(await dialog.locator(".sheet-history-list li").count(), 3);
    await dialog.getByRole("button", { name: "閉じる" }).click();
    // A test stopped, then the sheet's text changed: it is not resumed.
    await root.getByRole("button", { name: "最初から" }).or(root.getByRole("button", { name: "テスト開始" })).first().click();
    await answer(true);
    await root.getByRole("button", { name: /中断/ }).click();
    await root.getByRole("button", { name: /続きから/ }).waitFor();
    await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000"));
      list[0].text += "\n「水野忠邦」が「天保の改革」を行った。";
      localStorage.setItem("aiglish_study_sheets_GUEST-000", JSON.stringify(list));
    });
    await page.reload();
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets);
    await open();
    await root.getByRole("button", { name: "テスト開始" }).waitFor();
    assert.equal(await root.getByRole("button", { name: /続きから/ }).count(), 0);
    // Stored per account, under the sheet's id.
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_tests_GUEST-000")));
    assert.deepEqual(Object.keys(stored), ["sheet_t1"]);
    assert.deepEqual(stored.sheet_t1.history.map((x) => [x.pct, x.mode]), [[75, "all"], [100, "wrong"], [100, "all"]]);
    assert.deepEqual(errors, []);
    console.log("study-sheet-tests smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
