// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-follow.smoke.cjs
// 暗記シートのフォルダ共有 (10.251): A shares a folder; B follows it from みんなの暗記シート, studies a sheet (B's marks
// stay in B's follow state, never in B's own sheets or A's cloud copy), and sees a sheet A adds later. A renames the
// folder (same id), a stale device cannot overwrite a newer sheet, and when A stops, B keeps what was read
// ("共有が終わりました"). Bad cloud data is refused. Marks give no StudyPoints. Remote sheets cannot be renamed or shared.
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
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets && window.StudySheetFollow);
    const root = page.locator("#studySheetRoot");
    const dialog = page.locator("dialog[open]");
    const open = () => page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("sheet"); window.renderStudySheets(); });
    const docs = () => page.evaluate(() => Object.fromEntries([...window.__docs.entries()].filter(([k]) => k.startsWith("sharedSheetFolders/"))));
    await page.evaluate(() => {
      window.__docs = new Map();
      window.db = {};
      window.fbDoc = (_, ...parts) => ({ path: parts.join("/") });
      window.fbCollection = (_, ...parts) => ({ coll: parts.join("/") });
      window.fbOrderBy = (field, dir) => ({ orderBy: [field, dir] });
      window.fbLimit = (n) => ({ limit: n });
      window.fbStartAfter = (d) => ({ after: d });
      window.fbQuery = (c, ...parts) => ({ ...c, parts });
      window.fbSetDoc = async (ref, value) => void window.__docs.set(ref.path, JSON.parse(JSON.stringify(value)));
      window.fbDeleteDoc = async (ref) => void window.__docs.delete(ref.path);
      const snap = (path) => ({ exists: () => window.__docs.has(path), data: () => structuredClone(window.__docs.get(path)) });
      window.fbGetDoc = async (ref) => { window.__reads = (window.__reads || 0) + 1; return snap(ref.path); };
      window.fbRunTransaction = async (_, fn) => {
        const writes = [];
        await fn({ get: async (ref) => snap(ref.path), set: (ref, v) => writes.push(["set", ref.path, JSON.parse(JSON.stringify(v))]), delete: (ref) => writes.push(["del", ref.path]) });
        for (const [op, path, v] of writes) op === "set" ? window.__docs.set(path, v) : window.__docs.delete(path);
      };
      window.fbGetDocs = async (q) => {
        // A collection query: its own documents only (not the sheets under each folder).
        let rows = [...window.__docs.entries()].filter(([p]) => p.startsWith(q.coll + "/") && !p.slice(q.coll.length + 1).includes("/")).map(([p, v]) => ({ id: p.slice(q.coll.length + 1), data: () => structuredClone(v), at: v.at }));
        rows.sort((a, b) => b.at - a.at);
        const limit = (q.parts || []).find((p) => p.limit)?.limit;
        if (limit) rows = rows.slice(0, limit);
        return { docs: rows };
      };
      myId = "fa";
      myName = "エー<b>";
      const now = Date.now();
      localStorage.setItem("aiglish_study_sheets_fa", JSON.stringify([
        { id: "sheet_a1", title: "江戸<i>", text: "「田沼意次」は「工藤平助」の意見を聞いた。", choices: { 田沼意次: ["松平定信"] }, createdAt: now - 3000, open: [], folder: "日本史" },
        { id: "sheet_a2", title: "明治", text: "「大久保利通」が「地租改正」を進めた。", choices: {}, createdAt: now - 2000, open: [], folder: "日本史" },
        { id: "sheet_a3", title: "ひみつ", text: "「秘密」の語。", createdAt: now - 1000, open: [], folder: "" },
      ]));
    });
    // A shares the folder 日本史.
    await open();
    await root.locator(".sheet-folder-row", { hasText: "日本史" }).click();
    await root.getByRole("button", { name: /^ ?共有$/ }).click();
    await dialog.getByRole("button", { name: "共有する" }).click();
    await root.getByRole("button", { name: /共有中/ }).waitFor();
    let d = await docs();
    const fid = Object.keys(d).find((k) => !k.slice("sharedSheetFolders/".length).includes("/")).slice("sharedSheetFolders/".length);
    assert.match(fid, /^fa__[a-z0-9]+$/);
    assert.deepEqual(d["sharedSheetFolders/" + fid].sheets.map((x) => x.id).sort(), ["sheet_a1", "sheet_a2"]);
    assert.equal(d["sharedSheetFolders/" + fid].title, "日本史");
    assert.equal(d[`sharedSheetFolders/${fid}/sheets/sheet_a1`].choices.田沼意次[0], "松平定信");
    assert.ok(!Object.keys(d).some((k) => k.includes("sheet_a3")), "a sheet outside the folder is not shared");

    // B follows it.
    await page.evaluate(() => { myId = "fb"; myName = "ビー"; });
    await open();
    await root.getByRole("button", { name: /みんなの暗記シート/ }).click();
    const frow = root.locator(".sheet-share-folders .sheet-row", { hasText: "日本史" });
    await frow.waitFor();
    assert.match(await frow.innerText(), /エー<b>[\s\S]*2枚/);
    await frow.click();
    await dialog.getByRole("button", { name: "フォローする" }).click();
    await root.locator(".sheet-row", { hasText: "明治" }).waitFor();
    assert.match(await root.innerText(), /エー<b> さんのフォルダ/);
    // B studies a sheet: no rename, no share, a copy button; a mark goes to B's follow state.
    await root.locator(".sheet-row", { hasText: "江戸<i>" }).click();
    await root.getByRole("button", { name: /自分のシートにコピー/ }).waitFor();
    assert.equal(await root.getByRole("button", { name: /みんなに共有/ }).count(), 0);
    assert.equal(await root.locator("button.sheet-title").count(), 0, "the title is not renamable");
    const pointsBefore = await page.evaluate(() => JSON.stringify(window.StudyPoints.read()));
    await root.locator(".sheet-mask").first().click();
    await root.getByRole("button", { name: "⚪︎" }).click();
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_sheet_follow_state_fb")));
    const key = Object.keys(state)[0];
    assert.equal(key, fid + "|sheet_a1");
    assert.equal(state[key].marks.田沼意次.s, "ok");
    assert.equal(await page.evaluate(() => localStorage.getItem("aiglish_study_sheets_fb")), null, "B's own sheets are untouched");
    assert.equal(await page.evaluate(() => JSON.stringify(window.StudyPoints.read())), pointsBefore, "a mark gives no points");
    assert.ok(!JSON.stringify(await docs()).includes('"ok"'), "B's marks never reach the cloud copy");
    await root.locator(".sheet-gauge-box").waitFor();
    // Back in B's list: the followed folder with its gauge.
    await root.getByRole("button", { name: /一覧/ }).click();
    await root.getByRole("button", { name: /すべて/ }).click();
    const follow = root.locator(".sheet-follow-row");
    assert.match(await follow.innerText(), /📂 日本史[\s\S]*エー<b> さん[\s\S]*2枚[\s\S]*⚪︎25%[\s\S]*フォロー中/);

    // A adds a sheet to the folder (created inside it) and renames the folder: same id.
    await page.evaluate(() => { myId = "fa"; myName = "エー<b>"; });
    await open();
    await root.locator(".sheet-folder-row", { hasText: "日本史" }).click();
    await root.getByRole("button", { name: /貼り付けて作成/ }).click();
    await dialog.locator("textarea").fill("「坂本龍馬」が「薩長同盟」を仲立ちした。");
    await dialog.locator('[data-sheet-create="ok"]').click();
    await root.getByRole("button", { name: /一覧/ }).click();
    await page.evaluate(() => window.StudySheetFollow.flush());
    await root.getByRole("button", { name: "フォルダの管理" }).click();
    await dialog.getByRole("button", { name: /名前を変える/ }).click();
    await dialog.locator("input").fill("日本の歴史");
    await dialog.getByRole("button", { name: /^(変更|OK|決定|保存)$/ }).click();
    await page.evaluate(() => window.StudySheetFollow.flush());
    d = await docs();
    assert.equal(d["sharedSheetFolders/" + fid].title, "日本の歴史");
    assert.equal(d["sharedSheetFolders/" + fid].sheets.length, 3);
    assert.equal(await page.evaluate(() => window.StudySheetFollow.fidOf("日本の歴史")), fid);
    // A stale device (an older copy of sheet_a1) cannot overwrite the newer cloud sheet, nor drop the others.
    await page.evaluate((fid) => {
      const doc = window.__docs.get(`sharedSheetFolders/${fid}/sheets/sheet_a1`);
      doc.at += 100000; doc.text = "「新しい」本文"; window.__docs.get("sharedSheetFolders/" + fid).sheets.find((x) => x.id === "sheet_a1").at = doc.at;
      window.StudySheetFollow.changed("日本の歴史", { put: { sheet_a1: 1 } });
    }, fid);
    await page.evaluate(() => window.StudySheetFollow.flush());
    d = await docs();
    assert.equal(d[`sharedSheetFolders/${fid}/sheets/sheet_a1`].text, "「新しい」本文");
    assert.equal(d["sharedSheetFolders/" + fid].sheets.length, 3);

    // B sees the new sheet and the new title; only the changed sheets are read again.
    // The first try fails at the second sheet: the first one read is kept, so the next try reads the summary and one.
    const failed = await page.evaluate(async (fid) => {
      myId = "fb"; myName = "ビー";
      const get = window.fbGetDoc;
      let bodies = 0;
      window.fbGetDoc = async (ref) => { if (ref.path.includes("/sheets/") && ++bodies === 2) throw Error("通信が切れました"); return get(ref); };
      const result = await window.StudySheetFollow.refresh(fid).then(() => "ok", (e) => e.message);
      window.fbGetDoc = get;
      window.__reads = 0;
      return result;
    }, fid);
    assert.equal(failed, "通信が切れました");
    await open();
    await root.locator(".sheet-follow-row").click();
    await root.getByRole("button", { name: /更新/ }).click();
    await page.waitForFunction(() => document.querySelectorAll("#studySheetRoot .sheet-row").length === 3);
    assert.match(await root.innerText(), /📂 日本の歴史/);
    assert.equal(await page.evaluate(() => window.__reads), 2, "the summary and the sheet not read before");
    // Bad cloud data is refused: a summary whose writer is not the folder's owner, a body by someone else.
    assert.equal(await page.evaluate((fid) => window.StudySheetFollow.cleanSummary({ v: 1, by: "evil", sheets: [] }, fid), fid), null);
    assert.equal(await page.evaluate(() => window.StudySheetFollow.cleanBody({ v: 1, by: "evil", text: "「x」" }, "fa__abc123")), null);
    assert.ok(await page.evaluate(() => window.StudySheetFollow.cleanBody({ v: 1, by: "fa", text: "「x」" }, "fa__abc123")));
    assert.deepEqual(await page.evaluate((fid) => window.StudySheetFollow.cleanSummary({ v: 1, by: "fa", sheets: [{ id: "__proto__" }, { id: "ok_1", title: "t" }] }, fid).sheets.map((x) => x.id), fid), ["ok_1"]);

    // A stops sharing; B keeps what was read.
    await page.evaluate(() => { myId = "fa"; myName = "エー<b>"; });
    await open();
    await root.locator(".sheet-folder-row", { hasText: "日本の歴史" }).click();
    await root.getByRole("button", { name: /共有中/ }).click();
    await dialog.getByRole("button", { name: "共有をやめる" }).click();
    await root.getByRole("button", { name: /^ ?共有$/ }).waitFor();
    assert.deepEqual(Object.keys(await docs()), []);
    // An old link to the stopped share (another device, or a restore) does not bring it back: nothing is written and the
    // link is dropped.
    await page.evaluate((fid) => {
      localStorage.setItem("aiglish_sheet_folder_shared_fa", JSON.stringify({ [fid]: { folder: "日本の歴史", at: 1 } }));
      window.StudySheetFollow.changed("日本の歴史", { put: { sheet_a2: Date.now() } });
      return window.StudySheetFollow.flush();
    }, fid);
    assert.deepEqual(Object.keys(await docs()), []);
    assert.equal(await page.evaluate(() => window.StudySheetFollow.fidOf("日本の歴史")), null);
    await page.evaluate(() => { myId = "fb"; myName = "ビー"; });
    await open();
    await page.evaluate(() => { window.renderStudySheets(); });
    await root.locator(".sheet-follow-row").click();
    await root.getByRole("button", { name: /更新/ }).click();
    await root.getByText("共有が終わりました").waitFor();
    assert.equal(await root.locator(".sheet-row").count(), 3);
    // B copies a sheet to their own sheets (with the marks), then unfollows: the copy stays.
    await root.locator(".sheet-row", { hasText: "江戸<i>" }).click();
    await root.getByRole("button", { name: /自分のシートにコピー/ }).click();
    await root.locator("button.sheet-title").waitFor();
    let mine = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_fb")));
    assert.equal(mine.length, 1);
    assert.equal(mine[0].marks.田沼意次.s, "ok");
    await root.getByRole("button", { name: /一覧/ }).click();
    await root.locator(".sheet-follow-row").click();
    await root.getByRole("button", { name: "フォローの管理" }).click();
    await dialog.getByRole("button", { name: "やめる" }).click();
    assert.equal(await root.locator(".sheet-follow-row").count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("aiglish_sheet_follow_state_fb")), "{}");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_fb")).length), 1);
    // (10.261) The owner changes their name: a shared folder's name is sent again (and only then).
    const renamed = await page.evaluate(async () => {
      myId = "fa"; myName = "エー<b>";
      const fid = "fa__rename123";
      window.__docs.set("sharedSheetFolders/" + fid, { v: 1, by: "fa", name: "エー<b>", title: "名前の確認", at: 1, sheets: [] });
      localStorage.setItem("aiglish_sheet_folder_shared_fa", JSON.stringify({ [fid]: { folder: "名前の確認", at: 1, name: "エー<b>" } }));
      localStorage.setItem("core_v4_profile_customization_fa", JSON.stringify({ nickname: "ここぺん", updatedAt: Date.now() }));
      window.dispatchEvent(new Event("aiglish-profile-changed"));
      await window.StudySheetFollow.flush();
      return [window.__docs.get("sharedSheetFolders/" + fid).name, JSON.parse(localStorage.getItem("aiglish_sheet_folder_shared_fa"))[fid].name];
    });
    assert.deepEqual(renamed, ["ここぺん", "ここぺん"]);
    // The cloud save carries B's own sheet keys only: not the copies of followed folders, nor another account's.
    await page.evaluate(() => { myId = "fb"; myName = "ビー"; });
    const saved = await page.evaluate(() => {
      localStorage.setItem("aiglish_sheetcache_fb", "{}");
      const data = window.__collectGameSaveData();
      return Object.keys(data.localStorage).filter((k) => /^aiglish_(study_sheet|sheet)/.test(k));
    });
    assert.ok(saved.includes("aiglish_study_sheets_fb"), JSON.stringify(saved));
    assert.ok(!saved.some((k) => k.startsWith("aiglish_sheetcache_")), JSON.stringify(saved));
    assert.ok(!saved.some((k) => /_fa$/.test(k)), JSON.stringify(saved));
    assert.deepEqual(errors, []);
    console.log("study-sheet-follow smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
