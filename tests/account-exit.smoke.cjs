// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/account-exit.smoke.cjs
// Leaving the account (10.249): a guest finds 「ログイン・新規登録」 in the menu and gets back to the login screen
// (and stays there after a reload); 設定 ends with 「アカウント」 (ログイン画面に戻る / ログアウト), asking first.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [],
      asked = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let answer = false;
    page.on("dialog", (d) => { asked.push(d.message()); answer ? d.accept() : d.dismiss(); });
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto(process.env.APP_URL || "http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.AccountExit);
    // The menu shows the way out for a guest.
    await page.locator(".menu-trigger").first().click();
    const item = page.locator("#guestLoginMenuButton");
    await item.waitFor();
    assert.ok(await item.isVisible());
    // 設定 says the same, for a guest.
    await page.locator("#settingsMenuButton").click();
    assert.equal(await page.locator("#settingsLogoutButton").innerText(), "ログイン画面に戻る");
    assert.match(await page.locator("#settingsAccountNote").innerText(), /ゲスト/);
    // Cancelled: nothing happens.
    await page.locator("#settingsLogoutButton").click();
    assert.match(asked[0], /ゲストで使った記録/);
    assert.equal(await page.evaluate(() => myId), "GUEST-000");
    await page.locator("#settingsDialog [data-menu-dialog-close]").click();
    // Accepted from the menu: back to the login screen, and still there after a reload.
    answer = true;
    await page.locator(".menu-trigger").first().click();
    await item.click();
    await page.waitForLoadState("load");
    await page.getByRole("button", { name: "ゲストで試す" }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("core_v4_userId")), null);
    await page.reload();
    await page.getByRole("button", { name: "ゲストで試す" }).waitFor();
    // An account sees no menu item, and 「ログアウト」 in 設定.
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.AccountExit);
    await page.evaluate(() => { myId = "acct-1"; window.AccountExit.draw(); });
    assert.equal(await page.locator("#guestLoginMenuButton").isVisible(), false);
    assert.equal(await page.locator("#settingsLogoutButton").innerText(), "ログアウト");
    assert.deepEqual(errors, []);
    console.log("account-exit smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
