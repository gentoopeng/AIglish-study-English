// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/restart-keeps-device.smoke.cjs
// (10.314) The app swiped away (killed) after some study, before the next full save: on the next start, what this device
// changed since its last full save is kept. Before, every start put that full save back over the device's newer data.
// A start after another account (or after logout) still uses the account's own save.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto("http://127.0.0.1:8000");
    const ID = "kill-user";
    const backup = {
      slot: "main",
      savedAt: "2026-01-01T00:00:00.000Z",
      data: {
        localStorage: { "aiglish_kill_test_cursor": "3", "aiglish_kill_test_history": '["old"]', aiglish_kill_test_missing: "from-backup" },
        memory: { totalExp: 10, wordMemory: { apple: 1 }, myFriendList: [], userStats: { test_count: 40, seasonTitles: ["s1"] } },
      },
    };
    const start = async () => {
      await page.reload();
      await page.waitForFunction((id) => window.__gameSaveLoadedFor === id && window.__liveOwner?.() === id, ID, { timeout: 30000 });
      return page.evaluate(() => ({
        cursor: localStorage.getItem("aiglish_kill_test_cursor"),
        history: localStorage.getItem("aiglish_kill_test_history"),
        missing: localStorage.getItem("aiglish_kill_test_missing"),
        words: Object.keys(wordMemory).sort(),
        exp: totalExp,
        liveFirst: window.__restoreLiveFirst,
        flash: JSON.parse(localStorage.getItem("core_v4_user_stats_kill-user") || "{}").test_count,
        seasons: JSON.parse(localStorage.getItem("core_v4_user_stats_kill-user") || "{}").seasonTitles || [],
      }));
    };
    await page.evaluate(
      ([id, save]) => {
        localStorage.setItem("core_v4_userId", id);
        localStorage.setItem("save_studio_" + id + "_main", JSON.stringify(save));
        localStorage.setItem("game_save_meta_" + id, JSON.stringify({ savedAt: save.savedAt, source: "local" }));
      },
      [ID, backup],
    );
    // The first start here: the full save is put back, as before.
    assert.deepEqual(await start(), { cursor: "3", history: '["old"]', missing: "from-backup", words: ["apple"], exp: 10, liveFirst: false, flash: 40, seasons: ["s1"] });
    // Studying after it, then the app is killed (no full save): the device's newer data.
    await page.evaluate(() => {
      localStorage.setItem("aiglish_kill_test_cursor", "9");
      localStorage.setItem("aiglish_kill_test_history", '["old","new"]');
      localStorage.setItem("wordMemory", JSON.stringify({ apple: 1, banana: 2 }));
      localStorage.setItem("core_v4_totalExp", "50");
      // (Codex, PR #675) The device's stats key is behind the full save's counter (counted in memory, caught by that save; a counter kept the larger). A
      // season list cleared by a season reset stays cleared (Codex, PR #678)..
      localStorage.setItem("core_v4_user_stats_kill-user", JSON.stringify({ test_count: 12, seasonTitles: [] }));
      localStorage.removeItem("aiglish_kill_test_missing");
    });
    // The next start keeps it; what the device lacks still comes back from the save.
    assert.deepEqual(await start(), { cursor: "9", history: '["old","new"]', missing: "from-backup", words: ["apple", "banana"], exp: 50, liveFirst: true, flash: 40, seasons: [] });
    // Another account held this device (or it logged out): the account's own save, not the device's data.
    await page.evaluate(() => {
      localStorage.setItem("aiglish_live_owner", "someone-else");
      localStorage.setItem("aiglish_kill_test_cursor", "99");
    });
    assert.deepEqual(await start(), { cursor: "3", history: '["old"]', missing: "from-backup", words: ["apple"], exp: 10, liveFirst: false, flash: 40, seasons: ["s1"] });
    assert.deepEqual(errors, []);
    console.log("PASS: a start after the app was killed keeps this device's newer data; another account's device data is not kept");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
