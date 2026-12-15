// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-restore.smoke.cjs
// 暗記シート (10.273): the sheets kept in memory are read again after a cloud backup is restored, so a list from before
// is never saved back over the restored one (10.271 lost players' sheets that way: the list was saved on every render).
// A deleted shared sheet stops being shared. 10.274: a restore merges the sheets with the backup (an empty backup does
// not wipe them, a deleted sheet does not come back, a tie goes to the side saved later), and the sheets lost on this
// device that are still in the cloud (shared with everyone or in a shared folder) are offered back, the player choosing.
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
    // The sheet objects already held stay the same objects, now with the stored contents (a rating made on the open sheet
    // right after is not lost — Codex, PR #634).
    assert.equal(await page.evaluate(([key]) => {
      const held = window.StudySheetsApi.list().find((s) => s.id === "sheet_x2");
      const list = JSON.parse(localStorage.getItem(key));
      list.find((s) => s.id === "sheet_x2").title = "北条時政（改）";
      localStorage.setItem(key, JSON.stringify(list));
      window.dispatchEvent(new StorageEvent("storage", { key }));
      return window.StudySheetsApi.list().find((s) => s.id === "sheet_x2") === held && held.title === "北条時政（改）";
    }, [KEY]), true);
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
    // Offline: the sheet is deleted, the player is told sharing stops later, and it does when the list is shown online.
    await page.evaluate(() => {
      window.__docs.set("sharedStudySheets/rs-a__sheet_x3", { v: 1, by: "rs-a", title: "北条義時", text: "「北条義時」", at: 1 });
      localStorage.setItem("aiglish_sheet_shared_rs-a", JSON.stringify({ ...JSON.parse(localStorage.getItem("aiglish_sheet_shared_rs-a") || "{}"), sheet_x3: { key: "rs-a__sheet_x3", at: 1 } }));
      window.__del = window.fbDeleteDoc;
      window.fbDeleteDoc = async () => { throw Error("offline"); };
      window.renderStudySheets();
    });
    await root.getByText("北条義時").waitFor();
    await page.evaluate(() => [...document.querySelectorAll('#studySheetRoot button[aria-label="削除"]')].find((b) => b.parentElement.textContent.includes("北条義時")).click());
    await dialog.getByRole("button", { name: "削除する" }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("aiglish_sheet_unshare_pending_rs-a") || "[]").includes("sheet_x3"));
    assert.ok(await page.evaluate(() => window.__docs.has("sharedStudySheets/rs-a__sheet_x3")), "still shared while offline");
    // A backup with an empty list of these (another device's) does not take it away (Codex, PR #636).
    await page.evaluate(() => window.__restoreSaveStorage({ savedAt: new Date().toISOString(), data: { localStorage: { "aiglish_sheet_unshare_pending_rs-a": "[]" } } }, "rs-a"));
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_unshare_pending_rs-a")).includes("sheet_x3")), "kept through a restore");
    await page.evaluate(() => { window.fbDeleteDoc = window.__del; window.renderStudySheets(); });
    await page.waitForFunction(() => !window.__docs.has("sharedStudySheets/rs-a__sheet_x3") && !JSON.parse(localStorage.getItem("aiglish_sheet_unshare_pending_rs-a") || "[]").length);
    assert.deepEqual(Object.keys(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_deleted_rs-a")))), ["sheet_x1", "sheet_x3"]);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_shared_rs-a")).sheet_x1), undefined);
    // ---- 10.274: a restore merges ----
    const restore = (list, extra = {}, savedAt = new Date().toISOString()) => page.evaluate(([key, list, extra, savedAt]) => window.__restoreSaveStorage({ savedAt, data: { localStorage: { [key]: JSON.stringify(list), ...extra } } }, "rs-a"), [KEY, list, extra, savedAt]);
    const now = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).map((s) => s.id).sort(), KEY);
    const before = await now();
    // An empty backup (as 10.271 could send) does not wipe this device's sheets.
    await restore([]);
    assert.deepEqual(await now(), before, "an empty backup wipes nothing");
    // The deleted 源頼朝 (marked) does not come back from a backup that still has it; a new sheet there is added.
    await restore([sheet("sheet_x1", "源頼朝"), sheet("sheet_y9", "平清盛")]);
    assert.deepEqual(await now(), [...before, "sheet_y9"].sort());
    // A tie (same time on both sides): the side saved later wins — an old backup does not undo this device's change.
    await page.evaluate((key) => {
      const list = JSON.parse(localStorage.getItem(key));
      list.find((s) => s.id === "sheet_x2").folder = "鎌倉";
      localStorage.setItem(key, JSON.stringify(list));
      localStorage.setItem("aiglish_sheet_saved_at_rs-a", String(Date.now()));
      window.StudySheetsApi.reload();
    }, KEY);
    await restore([sheet("sheet_x2", "北条時政")], {}, new Date(Date.now() - 60000).toISOString());
    assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).find((s) => s.id === "sheet_x2").folder, KEY), "鎌倉", "an older backup does not undo the move");
    await restore([{ ...sheet("sheet_x2", "北条時政"), folder: "執権" }], {}, new Date(Date.now() + 60000).toISOString());
    assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).find((s) => s.id === "sheet_x2").folder, KEY), "執権", "a later backup wins the tie");
    // ---- 10.274: sheets lost here that are still in the cloud are offered, the player choosing ----
    await page.evaluate((key) => {
      // This device lost everything (as 10.271 could do); the cloud has two sheets shared with everyone (one deleted
      // here on purpose since 10.273: marked) and one in a shared folder.
      localStorage.setItem(key, "[]");
      window.StudySheetsApi.reload();
      window.fbWhere = (field, op, value) => ({ where: [field, op, value] });
      window.fbQuery = (c, ...parts) => ({ ...c, parts });
      window.fbGetDoc = async (ref) => ({ exists: () => window.__docs.has(ref.path), data: () => window.__docs.get(ref.path) });
      window.fbGetDocs = async (q) => {
        const where = (q.parts || []).find((p) => p.where)?.where;
        const rows = [...window.__docs.entries()].filter(([p, v]) => p.startsWith(q.coll + "/") && p.split("/").length === 2 && (!where || v[where[0]] === where[2]));
        return { docs: rows.map(([p, v]) => ({ id: p.slice(q.coll.length + 1), data: () => structuredClone(v) })) };
      };
      window.fbRunTransaction = async () => {};
      window.__docs.set("sharedStudySheets/rs-a__sheet_x2", { v: 1, by: "rs-a", name: "エー", title: "北条時政", text: "「北条時政」が初代執権。", choices: {}, at: 5 });
      window.__docs.set("sharedStudySheets/rs-a__sheet_x1", { v: 1, by: "rs-a", name: "エー", title: "源頼朝", text: "「源頼朝」", choices: {}, at: 5 });
      window.__docs.set("sharedStudySheets/zz__sheet_q", { v: 1, by: "zz", name: "ズー", title: "他人", text: "「他人」", choices: {}, at: 5 });
      window.__docs.set("sharedSheetFolders/rs-a__abc123def", { v: 1, by: "rs-a", name: "エー", title: "室町", at: 5, sheets: [{ id: "sheet_m1", title: "足利義満", at: 7, count: 1 }, { id: "sheet_m2", title: "足利義政", at: 7, count: 1 }] });
      window.__docs.set("sharedSheetFolders/rs-a__abc123def/sheets/sheet_m1", { v: 1, by: "rs-a", title: "足利義満", text: "「足利義満」が金閣を建てた。", choices: {}, at: 7 });
      window.__docs.set("sharedSheetFolders/rs-a__abc123def/sheets/sheet_m2", { v: 1, by: "rs-a", title: "足利義政", text: "「足利義政」が銀閣を建てた。", choices: {}, at: 7 });
      window.renderStudySheets();
    }, KEY);
    const banner = root.locator(".sheet-recover-banner");
    await banner.waitFor();
    assert.match(await banner.innerText(), /共有していたシートが 3 枚見つかりました/, "the deleted 源頼朝 and someone else's are not offered");
    await banner.getByRole("button", { name: "確認する" }).click();
    const rows = dialog.locator(".sheet-recover-row");
    assert.equal(await rows.count(), 3);
    // 足利義政 is left out (the player deleted it once, say): the other two come back, 足利義満 in its folder 室町.
    await rows.filter({ hasText: "足利義政" }).locator("input").uncheck();
    await dialog.getByRole("button", { name: "選んだシートを戻す" }).click();
    await root.getByText("北条時政").waitFor();
    const back = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).map((s) => [s.id, s.title, s.folder]).sort(), KEY);
    assert.deepEqual(back, [["sheet_m1", "足利義満", "室町"], ["sheet_x2", "北条時政", ""]]);
    assert.equal(await banner.count(), 0, "the offer is gone");
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_recover_skip_rs-a")).sheet_m2), "what was left out is not offered again");
    // A backup without the sheets keeps this device's and queues a save, so the cloud gets them (Codex, PR #635).
    const keptBefore = await now();
    await page.evaluate(() => {
      window.__queued = 0;
      window.__queue0 = window.queueBackgroundSave;
      window.queueBackgroundSave = () => { window.__queued++; };
      window.__restoreSaveStorage({ savedAt: new Date().toISOString(), data: { localStorage: { other_key: "1" } } }, "rs-a");
    });
    await page.waitForFunction(() => window.__queued > 0);
    await page.evaluate(() => { window.queueBackgroundSave = window.__queue0; });
    assert.deepEqual(await now(), keptBefore);
    // A broken copy in a backup leaves this device's list as it is, and a backup does not take away what was left out of
    // the offer or a 削除 mark (both sides' are kept).
    const kept = await now();
    await page.evaluate(([key]) => window.__restoreSaveStorage({ savedAt: new Date(Date.now() + 120000).toISOString(), data: { localStorage: { [key]: "null", "aiglish_sheet_recover_skip_rs-a": "{}", "aiglish_sheet_deleted_rs-a": "{}" } } }, "rs-a"), [KEY]);
    assert.deepEqual(await now(), kept, "a broken backup copy changes nothing");
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_recover_skip_rs-a")).sheet_m2));
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_deleted_rs-a")).sheet_x1));
    // (10.304) A backup saved later elsewhere without this device's ○△✕ marks (the sheet itself unchanged): the marks
    // stay (merged word by word, the later mark wins); a mark removed here is not brought back; followed folders too.
    const marked = await page.evaluate(() => {
      const KEY2 = "aiglish_study_sheets_rs-a",
        t = Date.now();
      const base = { id: "sheet_k21", title: "鎌倉仏教", text: "{法然} と {親鸞} と {日蓮}", createdAt: 1000, updatedAt: 2000, open: [] };
      const mine = { ...base, marks: { 法然: { s: "ok", at: t }, 親鸞: { s: "none", at: t } } };
      const list = JSON.parse(localStorage.getItem(KEY2) || "[]").filter((x) => x.id !== base.id).concat(mine);
      localStorage.setItem(KEY2, JSON.stringify(list));
      localStorage.setItem("aiglish_sheet_saved_at_rs-a", String(t));
      localStorage.setItem("aiglish_sheet_follow_state_rs-a", JSON.stringify({ "f1|s1": { open: ["a"], h: "H", marks: { apple: { s: "ok", at: t } } } }));
      const theirs = { ...base, marks: { 親鸞: { s: "bad", at: t - 5000 }, 日蓮: { s: "so", at: t - 5000 } } };
      window.__restoreSaveStorage(
        {
          savedAt: new Date(t + 60000).toISOString(),
          data: { localStorage: { [KEY2]: JSON.stringify([theirs]), "aiglish_sheet_follow_state_rs-a": JSON.stringify({ "f1|s1": { open: ["b"], h: "H", marks: { pear: { s: "bad", at: t - 1 } } }, "f2|s9": { open: [], h: "Z", marks: {} } }) } },
        },
        "rs-a",
      );
      const got = JSON.parse(localStorage.getItem(KEY2)).find((x) => x.id === base.id);
      const follow = JSON.parse(localStorage.getItem("aiglish_sheet_follow_state_rs-a"));
      return { marks: Object.fromEntries(Object.entries(got.marks).map(([w, v]) => [w, v.s])), follow: { open: follow["f1|s1"].open.sort(), marks: Object.keys(follow["f1|s1"].marks).sort(), other: !!follow["f2|s9"] } };
    });
    assert.deepEqual(marked.marks, { 法然: "ok", 親鸞: "none", 日蓮: "so" }, "this device's ○ stays, a removed mark stays removed, the backup's newer word is added");
    assert.deepEqual(marked.follow, { open: ["a", "b"], marks: ["apple", "pear"], other: true });
    // (Codex, PR #665) The merged follow state differs from the backup: a cloud save is queued; the same backup again queues none.
    const queued = await page.evaluate(async () => {
      let n = 0;
      const real = window.queueBackgroundSave;
      window.queueBackgroundSave = () => void n++;
      const KEY3 = "aiglish_sheet_follow_state_rs-a";
      const same = localStorage.getItem(KEY3),
        sheets = { "aiglish_study_sheets_rs-a": localStorage.getItem("aiglish_study_sheets_rs-a") };
      window.__restoreSaveStorage({ savedAt: new Date(Date.now() + 90000).toISOString(), data: { localStorage: { ...sheets, [KEY3]: same } } }, "rs-a");
      await new Promise((r) => setTimeout(r, 50));
      const again = n;
      window.__restoreSaveStorage({ savedAt: new Date(Date.now() + 90000).toISOString(), data: { localStorage: { ...sheets, [KEY3]: JSON.stringify({ "f9|s9": { open: [], h: "Q", marks: {} } }) } } }, "rs-a");
      await new Promise((r) => setTimeout(r, 50));
      window.queueBackgroundSave = real;
      return [again, n];
    });
    // (other sheet data earlier in this test queues the same save each time; the follow state adds one only when it differs)
    assert.equal(queued[1] - queued[0], queued[0] + 1, JSON.stringify(queued));
    assert.deepEqual(errors, []);
    console.log("PASS: study sheets are read again after a restore and merged with it (○△✕ marks word by word, followed folders too, empty backup wipes nothing, deleted ones stay deleted, ties to the later side), lost shared sheets offered back by choice, a deleted shared sheet stops being shared");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
