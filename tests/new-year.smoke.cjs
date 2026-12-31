// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/new-year.smoke.cjs
// 新年イベント (10.346): from 1/1 to 1/7 (Japan time) the status tab has the 「あけましておめでとう」 banner; its button writes
// the 書き初め (one line, kept with the profile), shown under the name on the member card through January; the banner can
// be closed for the day; 消す takes the 書き初め away. Before 1/1 and after 1/7 no banner; after January no 書き初め.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const open = async (iso, profile) => {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("https://**/*", (r) => r.abort());
      await page.addInitScript(([iso, profile]) => {
        localStorage.setItem("b3_tutorial_done", "1");
        if (profile) localStorage.setItem("core_v4_profile_customization_GUEST-000", JSON.stringify(profile));
        const real = Date.now, off = new Date(iso).getTime() - real();
        Date.now = () => real() + off;
      }, [iso, profile || null]);
      await page.goto("http://127.0.0.1:8000");
      await page.getByRole("button", { name: "ゲストで試す" }).click();
      await page.waitForFunction(() => window.__learningBootReady === true && window.NewYear && window.StatusBoard);
      await page.evaluate(() => { window.switchTab("status"); window.StatusBoard.render(); });
      await page.locator("#statusBoard .pc-card").waitFor();
      return { page, errors };
    };
    // 1/1, 9:00 Japan time
    let { page, errors } = await open("2027-01-01T00:00:00Z");
    const banner = page.locator("#statusBoard .ny-banner");
    await banner.waitFor();
    assert.match(await banner.innerText(), /あけましておめでとう/);
    assert.equal(await page.locator(".pc-kakizome").count(), 0);
    await banner.getByRole("button", { name: "書き初めを書く" }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.getByRole("button", { name: "書く", exact: true }).click();
    await dialog.getByText("目標を書いてください。").waitFor();
    await page.locator("#nyGoalInput").fill("英検2級に合格する");
    await dialog.getByRole("button", { name: "書く", exact: true }).click();
    await page.locator("#statusBoard .pc-kakizome").waitFor();
    assert.match(await page.locator(".pc-kakizome").innerText(), /英検2級に合格する/);
    assert.match(await banner.innerText(), /「英検2級に合格する」/);
    const saved = await page.evaluate(() => window.UserProfile.read().kakizome);
    assert.equal(saved.text, "英検2級に合格する");
    assert.equal(saved.year, 2027);
    // The card of others reads it from their profile (people.js passes goalOf(profile)).
    assert.equal(await page.evaluate(() => window.NewYear.goalOf(localStorage.getItem("core_v4_profile_customization_GUEST-000"))), "英検2級に合格する");
    // 消す
    await page.locator("#statusBoard .ny-write").click();
    await page.locator("dialog[open] [data-ny-clear]").click();
    await page.waitForFunction(() => !document.querySelector("#statusBoard .pc-kakizome"));
    assert.equal(await page.evaluate(() => window.UserProfile.read().kakizome), undefined);
    // Closed for today
    await page.locator("#statusBoard .ny-close").click();
    await page.evaluate(() => window.StatusBoard.render());
    assert.equal(await page.locator("#statusBoard .ny-banner").count(), 0);
    assert.deepEqual(errors, []);
    await page.close();

    const goal = { kakizome: { text: "毎日単語", year: 2027, at: 1 }, updatedAt: 1 };
    // 12/31 (Japan): no banner. 1/8: no banner, the 書き初め still shown. 2/1: neither.
    for (const [iso, hasBanner, hasGoal] of [["2026-12-31T10:00:00Z", false, false], ["2027-01-08T03:00:00Z", false, true], ["2027-02-01T03:00:00Z", false, false]]) {
      ({ page, errors } = await open(iso, goal));
      await page.waitForTimeout(200);
      assert.equal(await page.locator("#statusBoard .ny-banner").count(), hasBanner ? 1 : 0, iso);
      assert.equal(await page.locator("#statusBoard .pc-kakizome").count(), hasGoal ? 1 : 0, iso);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log("new-year: ok");
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
