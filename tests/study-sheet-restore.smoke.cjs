// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-restore.smoke.cjs
// 暗記シート (10.273): the sheets kept in memory are read again after a cloud backup is restored, so a list from before
// is never saved back over the restored one (10.271 lost players' sheets that way: the list was saved on every render).
// A deleted shared sheet stops being shared.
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
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets && window.StudySheetsApi && window.__restoreSaveStorage);
    const root = page.locator("#studySheetRoot");
    const KEY = "aiglish_study_sheets_rs-a";
    const sheet = (id, title) => ({ id, title, text: "「" + title + "」を覚える。", choices: {}, createdAt: 1, open: [] });
    // A's device: no sheets yet (as on a device that has not restored the backup), the list is shown (read into memory).
    await page.evaluate(() => {
      myId = "rs-a";
      myName = "エー";
      window.switchTab("reader");
      window.switchReaderSubTab("sheet");
      window.renderStudySheets();
    });
    await root.getByRole("button", { name: /貼り付けて作成/ }).waitFor();
    // The cloud backup comes in with two sheets made on another device.
    await page.evaluate(([key, list]) => window.__restoreSaveStorage({ savedAt: new Date().toISOString(), data: { localStorage: { [key]: JSON.stringify(list) } } }, "rs-a"), [KEY, [sheet("sheet_x1", "源頼朝"), sheet("sheet_x2", "北条時政")]]);
    // The list is shown again (10.271 saved it here) and a new sheet is made: nothing restored is lost.
    await page.evaluate(() => window.renderStudySheets());
    await root.getByText("源頼朝").waitFor();
    await page.evaluate(() => window.StudySheetsApi.create("新しいシート", "「足利尊氏」が幕府を開いた。"));
    const ids = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).map((s) => s.id), KEY);
    assert.deepEqual(ids.slice(0, 2), ["sheet_x1", "sheet_x2"], "the restored sheets are kept: " + JSON.stringify(ids));
    assert.equal(ids.length, 3);
    // Another tab writes the list: this one reads it again too.
    await page.evaluate(([key, list]) => {
      const before = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify(before.concat(list)));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, [KEY, [sheet("sheet_x3", "北条義時")]]);
    assert.equal(await page.evaluate(() => window.StudySheetsApi.list().length), 4);
    // A deleted sheet that was shared with everyone is no longer shared, and is remembered as deleted.
    await page.evaluate(() => {
      window.__docs = new Map([["sharedStudySheets/rs-a__sheet_x1", { v: 1, by: "rs-a", title: "源頼朝", text: "「源頼朝」", at: 1 }]]);
      window.db = {};
      window.fbDoc = (_, ...parts) => ({ path: parts.join("/") });
      window.fbCollection = (_, ...parts) => ({ coll: parts.join("/") });
      window.fbSetDoc = async (ref, value) => void window.__docs.set(ref.path, value);
      window.fbDeleteDoc = async (ref) => void window.__docs.delete(ref.path);
      window.fbGetDocs = async () => ({ docs: [] });
      localStorage.setItem("aiglish_sheet_shared_rs-a", JSON.stringify({ sheet_x1: { key: "rs-a__sheet_x1", at: 1 } }));
      window.renderStudySheets();
    });
    // (the new sheet was opened when it was made: back to the list; the 削除 button of 源頼朝's row)
    await root.getByRole("button", { name: /一覧/ }).click();
    await root.getByText("源頼朝").waitFor();
    await page.evaluate(() => [...document.querySelectorAll('#studySheetRoot button[aria-label="削除"]')].find((b) => b.parentElement.textContent.includes("源頼朝")).click());
    const dialog = page.locator("dialog[open]");
    assert.match(await dialog.innerText(), /みんなの暗記シートへの共有もやめます/);
    await dialog.getByRole("button", { name: "削除する" }).click();
    await page.waitForFunction(() => !window.__docs.has("sharedStudySheets/rs-a__sheet_x1"));
    assert.deepEqual(Object.keys(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_deleted_rs-a")))), ["sheet_x1"]);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_shared_rs-a")).sheet_x1), undefined);
    assert.deepEqual(errors, []);
    console.log("PASS: study sheets are read again after a restore (nothing restored lost), another tab's change is seen, a deleted shared sheet stops being shared");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
