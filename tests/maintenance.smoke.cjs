// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/maintenance.smoke.cjs
// メンテナンス中 (10.283): with the notice on, the app cannot be used (the login is covered and keys do not reach
// it); a wrong admin password is refused; a device let in (by the right password) is not stopped again. Local test
// servers skip the notice unless ?maintenance=1 (so every other smoke test still runs).
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const base = process.env.APP_URL || "http://127.0.0.1:8000";
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    // A local test server: no notice.
    await page.goto(base);
    await page.getByRole("button", { name: "ゲストで試す" }).waitFor();
    assert.equal(await page.locator("#maintenanceScreen").count(), 0);
    assert.equal(await page.evaluate(() => window.Maintenance.on), false);
    // With the notice on: it covers the login.
    await page.goto(base + "/?maintenance=1");
    const notice = page.locator("#maintenanceScreen");
    await notice.waitFor();
    assert.match(await notice.innerText(), /メンテナンス中/);
    const covered = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("ゲストで試す"));
      const r = b.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("#maintenanceScreen") !== null;
    });
    assert.equal(covered, true, "the login button cannot be reached");
    // (10.287) Tab stays on the notice, and a key on a covered button does nothing.
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => !!document.activeElement?.closest("#maintenanceScreen")), true, "focus stays on the notice");
    }
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("ゲストで試す"))?.focus());
    assert.equal(await page.evaluate(() => !!document.activeElement?.closest("#maintenanceScreen")), true, "focus comes back to the notice");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => typeof myId === "undefined" || !myId), true, "no login behind the notice");
    await page.goto(base + "/?maintenance=1");
    await notice.waitFor();
    // A wrong password is refused.
    await page.getByRole("button", { name: "管理者の方はこちら" }).click();
    await page.locator("#maintenancePass").fill("wrong-password");
    await page.getByRole("button", { name: "入る" }).click();
    await page.getByText("パスワードが違います。").waitFor();
    assert.equal(await notice.count(), 1);
    // A device let in before is not stopped again.
    await page.evaluate(() => localStorage.setItem("aiglish_maintenance_pass", "1"));
    await page.goto(base + "/?maintenance=1");
    await page.getByRole("button", { name: "ゲストで試す" }).waitFor();
    assert.equal(await page.locator("#maintenanceScreen").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS: メンテナンス中 covers the app, refuses a wrong admin password, lets a passed device in; local servers skip it");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
