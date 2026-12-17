// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-tries.smoke.cjs
// (10.325) The study sheet list shows how many times each sheet was worked on, at a glance: finished tests (also those
// from before, counted from the record) and openings in which ○△✕ were given (once per opening), and the last date.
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
    const root = page.locator("#studySheetRoot");
    await page.evaluate(() => {
      const text = "「田沼意次」は「株仲間」を認めた。";
      localStorage.setItem("aiglish_study_sheets_GUEST-000", JSON.stringify([
        { id: "sheet_a", title: "江戸", text, createdAt: 1 },
        { id: "sheet_b", title: "明治", text: "「大久保利通」が政治を進めた。", createdAt: 2 },
      ]));
      // Two tests finished before this version (only the history).
      localStorage.setItem("aiglish_sheet_tests_GUEST-000", JSON.stringify({ sheet_a: { run: null, history: [{ at: Date.parse("2026-12-10T03:00:00Z"), ok: 1, total: 2, pct: 50 }, { at: Date.parse("2026-12-12T03:00:00Z"), ok: 2, total: 2, pct: 100 }] } }));
      window.switchTab("reader");
      window.switchReaderSubTab("sheet");
      window.renderStudySheets();
    });
    const tries = async (title) => (await root.locator(".sheet-row", { hasText: title }).locator(".sheet-row-tries").innerText()).replace(/\s+/g, " ").trim();
    assert.equal(await tries("江戸"), "2 回 前回 12/12");
    assert.equal(await tries("明治"), "0 回");
    // Opening 江戸 and giving ○ then △: one practice for this opening.
    await root.locator(".sheet-row", { hasText: "江戸" }).click();
    await root.locator(".sheet-mask").first().click();
    await root.locator(".sheet-rate-btn.rate-ok").click();
    await root.locator(".sheet-rate-btn.rate-so").click();
    await root.getByRole("button", { name: "一覧" }).click();
    assert.match(await tries("江戸"), /^3 回 前回 /);
    // Opening it again counts again; opening without marking does not.
    await root.locator(".sheet-row", { hasText: "江戸" }).click();
    await root.locator(".sheet-mask").first().click();
    await root.locator(".sheet-rate-btn.rate-bad").click();
    await root.getByRole("button", { name: "一覧" }).click();
    await root.locator(".sheet-row", { hasText: "明治" }).click();
    await root.getByRole("button", { name: "一覧" }).click();
    assert.match(await tries("江戸"), /^4 回/);
    assert.equal(await tries("明治"), "0 回");
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_tests_GUEST-000")).sheet_a);
    assert.equal(kept.done, 2, "the finished tests from before are kept as a count");
    assert.equal(kept.practice, 2);
    assert.deepEqual(errors, []);
    console.log("PASS: the sheet list shows the times worked on (tests and marking openings) and the last date");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
