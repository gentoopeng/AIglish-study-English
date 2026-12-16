// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/loader-retry.smoke.cjs
// (10.319) An app script that fails for a moment (as while a new version is being published) is loaded again by itself:
// two fresh loads, 3 and 8 seconds apart, before the error and its 再読み込み button. Before, one retry came at once and
// could fail inside the same publish.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const run = async (failures) => {
      const page = await browser.newPage();
      let asked = 0;
      const times = [];
      await page.route("https://**/*", (r) => r.abort());
      await page.route("**/copy-follow.js*", (r) => {
        asked++;
        times.push(Date.now());
        return asked <= failures ? r.abort() : r.continue();
      });
      await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
      await page.goto("http://127.0.0.1:8000");
      return { page, asked: () => asked, times };
    };
    // Fails on the first load and the first retry: the second retry starts the app.
    const ok = await run(2);
    await ok.page.waitForFunction(() => window.CopyFollow && !document.getElementById("appStartupStatus")?.classList.contains("is-error"), null, { timeout: 30000 });
    assert.equal(ok.asked(), 3);
    assert.ok(ok.times[1] - ok.times[0] >= 2500, "the first retry waits about 3 seconds");
    assert.ok(ok.times[2] - ok.times[1] >= 7000, "the second about 8 seconds");
    await ok.page.close();
    // Still failing after both: the error with its button.
    const bad = await run(99);
    await bad.page.waitForFunction(() => document.getElementById("appStartupStatus")?.classList.contains("is-error") && /copy-follow\.js/.test(document.getElementById("appStartupStatus").textContent) && !/読み込み直しています/.test(document.getElementById("appStartupStatus").textContent), null, { timeout: 30000 });
    assert.equal(bad.asked(), 3);
    assert.equal(await bad.page.locator("#appStartupStatus button").textContent(), "再読み込み");
    console.log("PASS: a script failing for a moment is loaded again after 3 and 8 seconds; then the error and 再読み込み");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
