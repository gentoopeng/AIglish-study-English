// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/shelf-no-rollback.smoke.cjs
// 本棚が消したはずの古いデータに戻らない (10.261): the account document still holds an old copy of the shelf (written by an
// old version, before the backups took over), and the old "box" keys too. Signing in (an account change) no longer
// replaces the shelf with it: a text deleted since does not come back, a text saved since stays.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.install();
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto("http://127.0.0.1:8000");
    await page.clock.runFor(3000);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.clock.runFor(3000);
    await page.waitForFunction(() => window.__learningBootReady === true);
    const now = Date.now();
    await page.evaluate((now) => {
      const old = [{ id: 1, title: "消した長文", text: "deleted text", folder: "未分類" }, { id: 2, title: "残す", text: "kept text", folder: "未分類" }];
      window.db = {};
      window.fbDoc = (_, ...parts) => ({ path: parts.join("/") });
      window.fbGetDoc = async (ref) => ({ exists: () => true, data: () => (ref.path === "users/shelf-x" ? { playerName: "本棚の人", myBookshelf: JSON.stringify(old), myFolders: JSON.stringify(["未分類"]), textHistory: JSON.stringify([{ text: "old history" }]) } : {}) });
      // The old box keys hold the old shelf too.
      for (const k of Object.keys(localStorage)) if (/myBookshelf|myFolders|textHistory/.test(k) && k !== "myBookshelf" && k !== "myFolders" && k !== "textHistory") localStorage.removeItem(k);
      // What the player has now: "残す" and a text saved since; "消した長文" was deleted.
      myBookshelf = [{ id: 2, title: "残す", text: "kept text", folder: "未分類" }, { id: now, title: "新しく保存", text: "new text", folder: "未分類" }];
      textHistory = [{ text: "new history" }];
      myId = "shelf-x";
    }, now);
    // The account change is noticed (every 30 seconds) and the account's data is read.
    await page.clock.runFor(32000);
    await page.clock.runFor(2000);
    const shelf = await page.evaluate(() => [myBookshelf.map((i) => i.title), textHistory.map((h) => h.text)]);
    assert.deepEqual(shelf, [["残す", "新しく保存"], ["new history"]]);
    assert.deepEqual(errors, []);
    console.log("shelf-no-rollback smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
