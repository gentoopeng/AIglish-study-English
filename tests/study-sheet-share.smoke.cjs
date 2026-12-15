// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-sheet-share.smoke.cjs
// みんなの暗記シート (10.247): A shares a sheet; B sees it in the list, previews it and adds a copy (once); A shares
// it again with new text, then stops; B's copy stays. A guest is told to sign in. Names and titles stay text.
// 10.271: A's edit is shared again by itself, and B's copy takes it the next time it is opened (the marks of words still
// there kept); a copy B edited is left alone, with a button to take the original's text.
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
    await page.waitForFunction(() => window.__learningBootReady === true && window.renderStudySheets && window.StudySheetShare);
    const root = page.locator("#studySheetRoot");
    const dialog = page.locator("dialog[open]");
    const open = () => page.evaluate(() => { window.switchTab("reader"); window.switchReaderSubTab("sheet"); window.renderStudySheets(); });
    // A guest: the list says it needs an account.
    await open();
    await root.getByRole("button", { name: /みんなの暗記シート/ }).click();
    await root.getByText("ログインしたアカウント").waitFor();
    await root.getByRole("button", { name: /自分のシート/ }).click();
    // A cloud on the page, and account A with a sheet.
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
      window.fbGetDoc = async (ref) => ({ exists: () => window.__docs.has(ref.path), data: () => window.__docs.get(ref.path) });
      window.fbGetDocs = async (q) => {
        let rows = [...window.__docs.entries()].filter(([p]) => p.startsWith(q.coll + "/")).map(([p, v]) => ({ id: p.slice(q.coll.length + 1), data: () => structuredClone(v), at: v.at }));
        rows.sort((a, b) => b.at - a.at);
        const after = (q.parts || []).find((p) => p.after)?.after;
        if (after) rows = rows.slice(rows.findIndex((r) => r.id === after.id) + 1);
        const limit = (q.parts || []).find((p) => p.limit)?.limit;
        if (limit) rows = rows.slice(0, limit);
        return { docs: rows, forEach: (fn) => rows.forEach(fn) };
      };
      myId = "sh-a";
      myName = "エー<b>";
      localStorage.setItem("aiglish_study_sheets_sh-a", JSON.stringify([{ id: "sheet_a1", title: "江戸の改革<i>", text: "「田沼意次」は「工藤平助」の意見を聞いた。", choices: { 田沼意次: ["松平定信"] }, createdAt: Date.now(), open: [] }]));
    });
    await open();
    await root.getByText("江戸の改革<i>").click();
    await root.getByRole("button", { name: /みんなに共有/ }).click();
    await dialog.getByRole("button", { name: "共有する" }).click();
    await root.getByRole("button", { name: /共有中/ }).waitFor();
    const saved = await page.evaluate(() => [...window.__docs.entries()].filter(([k]) => k.startsWith("sharedStudySheets/")));
    assert.equal(saved.length, 1);
    assert.equal(saved[0][0], "sharedStudySheets/sh-a__sheet_a1");
    assert.deepEqual([saved[0][1].by, saved[0][1].name, saved[0][1].title, saved[0][1].choices.田沼意次[0]], ["sh-a", "エー<b>", "江戸の改革<i>", "松平定信"]);
    // B sees it, previews it (the words to remember marked, names as text), and adds a copy.
    await page.evaluate(() => { myId = "sh-b"; myName = "ビー"; });
    await open();
    await root.getByRole("button", { name: /みんなの暗記シート/ }).click();
    const row = root.locator(".sheet-row", { hasText: "江戸の改革<i>" });
    await row.waitFor();
    assert.match(await row.innerText(), /エー<b>[\s\S]*重要語 2/);
    await row.click();
    assert.equal(await dialog.locator(".sheet-share-mask").count(), 2);
    await dialog.getByRole("button", { name: "自分のシートに追加" }).click();
    await root.getByRole("button", { name: "テスト開始" }).waitFor();
    let mine = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b")));
    assert.equal(mine.length, 1);
    assert.deepEqual([mine[0].title, mine[0].from.by, mine[0].choices.田沼意次[0]], ["江戸の改革<i>", "sh-a", "松平定信"]);
    // Adding it again opens the same copy.
    await root.getByRole("button", { name: /一覧/ }).click();
    await root.getByRole("button", { name: /みんなの暗記シート/ }).click();
    await root.locator(".sheet-row", { hasText: "江戸の改革<i>" }).click();
    await dialog.getByRole("button", { name: "自分のシートで開く" }).click();
    mine = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b")));
    assert.equal(mine.length, 1);
    assert.match(await root.locator(".sheet-from-note").innerText(), /エー<b>さんの共有シート（元のシートが変わると、自動で変わります）/);
    // B marks 田沼意次 (kept when the original changes, as the word is still there).
    await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b"));
      list[0].marks = { 田沼意次: "ok", 工藤平助: "bad" };
      localStorage.setItem("aiglish_study_sheets_sh-b", JSON.stringify(list));
    });
    // A edits the sheet (編集 → 保存): it is shared again by itself (10.271; before, A had to press 出し直す).
    await page.evaluate(() => { myId = "sh-a"; myName = "エー<b>"; });
    await open();
    await root.getByRole("button", { name: /一覧/ }).click().catch(() => {});
    await root.getByText("江戸の改革<i>").click();
    await root.getByRole("button", { name: /編集/ }).click();
    await dialog.locator('[data-sheet-field="body"]').fill("「田沼意次」は「株仲間」を認めた。");
    await dialog.getByRole("button", { name: "保存" }).click();
    await page.waitForFunction(() => /株仲間/.test(window.__docs.get("sharedStudySheets/sh-a__sheet_a1")?.text || ""));
    // Without the cloud the edit is still saved here, and A is told that the shared copy was not changed (Codex, PR #633).
    await page.evaluate(() => {
      window.__setDoc = window.fbSetDoc;
      window.fbSetDoc = undefined;
      window.__toasts = [];
      const show = window.showToast;
      window.showToast = (text, kind) => (window.__toasts.push([text, kind]), show && show(text, kind));
    });
    await root.getByRole("button", { name: /編集/ }).click();
    await dialog.locator('[data-sheet-field="body"]').fill("「田沼意次」は「株仲間」を認めた。（メモ）");
    await dialog.getByRole("button", { name: "保存" }).click();
    await page.waitForFunction(() => window.__toasts.some(([t, k]) => k === "error" && /反映できませんでした/.test(t)));
    assert.doesNotMatch(await page.evaluate(() => window.__docs.get("sharedStudySheets/sh-a__sheet_a1").text), /メモ/);
    // (back online: the text without the note, shared again)
    await page.evaluate(() => (window.fbSetDoc = window.__setDoc));
    await root.getByRole("button", { name: /編集/ }).click();
    await dialog.locator('[data-sheet-field="body"]').fill("「田沼意次」は「株仲間」を認めた。");
    await dialog.getByRole("button", { name: "保存" }).click();
    await page.waitForFunction(() => !/メモ/.test(window.__docs.get("sharedStudySheets/sh-a__sheet_a1").text) && window.__docs.get("sharedStudySheets/sh-a__sheet_a1").at > 0);
    // B opens the copy: it follows the original (text and choices), and keeps the mark of 田沼意次.
    await page.evaluate(() => {
      // (the last check was just now: let the copy be read again; written before B's list is read into memory)
      const list = JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b"));
      list[0].from.checkedAt = Date.now() - 3 * 60000;
      localStorage.setItem("aiglish_study_sheets_sh-b", JSON.stringify(list));
      myId = "sh-b";
      myName = "ビー";
    });
    await open();
    await root.getByRole("button", { name: /一覧/ }).click().catch(() => {});
    await root.getByText("江戸の改革<i>").click();
    await page.waitForFunction(() => /株仲間/.test(JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b"))[0].text));
    await root.getByText("を認めた").waitFor();
    mine = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b")));
    // (10.304) the gone one is kept as "none" (so a backup's older mark of it is not merged back)
    assert.deepEqual(Object.fromEntries(Object.entries(mine[0].marks).filter(([, v]) => v?.s !== "none")), { 田沼意次: "ok" }, "the mark of a word still there is kept, the gone one dropped");
    assert.equal(mine[0].marks.工藤平助?.s, "none");
    // B edits the copy: it is B's own now and is not changed by the original; a newer original offers a button.
    await root.getByRole("button", { name: /編集/ }).click();
    await dialog.locator('[data-sheet-field="body"]').fill("「田沼意次」は老中になった。");
    await dialog.getByRole("button", { name: "保存" }).click();
    await page.evaluate(async () => {
      window.__docs.get("sharedStudySheets/sh-a__sheet_a1").text = "「田沼意次」は「印旛沼」を干拓しようとした。";
      window.__docs.get("sharedStudySheets/sh-a__sheet_a1").at = Date.now() + 1000;
      // (another account for a moment, so that B's list is read again with the older check time)
      myId = "sh-tmp";
      window.renderStudySheets();
      const list = JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b"));
      list[0].from.checkedAt = Date.now() - 3 * 60000;
      localStorage.setItem("aiglish_study_sheets_sh-b", JSON.stringify(list));
      myId = "sh-b";
    });
    await open();
    await root.getByText("江戸の改革<i>").click();
    const take = root.getByRole("button", { name: "元のシートの新しい内容にする" });
    await take.waitFor();
    assert.match(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b"))[0].text), /老中/, "B's own text is kept");
    await take.click();
    await page.waitForFunction(() => /印旛沼/.test(JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b"))[0].text));
    assert.match(await root.locator(".sheet-from-note").innerText(), /元のシートが変わると、自動で変わります/);
    // A shares again with new text, then stops sharing; B's copy stays.
    await page.evaluate(() => {
      myId = "sh-a";
      myName = "エー<b>";
      const list = JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-a"));
      list[0].text += "\n「松平定信」が寛政の改革を行った。";
      localStorage.setItem("aiglish_study_sheets_sh-a", JSON.stringify(list));
    });
    await open();
    await root.getByRole("button", { name: /一覧/ }).click().catch(() => {});
    await root.getByText("江戸の改革<i>").click();
    await root.getByRole("button", { name: /共有中/ }).click();
    await dialog.getByRole("button", { name: "今の内容で出し直す" }).click();
    await root.getByRole("button", { name: /共有中/ }).waitFor();
    assert.match(await page.evaluate(() => window.__docs.get("sharedStudySheets/sh-a__sheet_a1").text), /松平定信/);
    await root.getByRole("button", { name: /共有中/ }).click();
    await dialog.getByRole("button", { name: "共有をやめる" }).click();
    await root.getByRole("button", { name: /みんなに共有/ }).waitFor();
    assert.equal(await page.evaluate(() => [...window.__docs.keys()].filter((k) => k.startsWith("sharedStudySheets/")).length), 0);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_study_sheets_sh-b")).length), 1, "B's copy stays");
    assert.deepEqual(errors, []);
    console.log("study-sheet-share smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
