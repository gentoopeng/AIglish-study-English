// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/sheet-battle.smoke.cjs
// (10.341) 単語バトル from a 暗記シート (10.343: chosen by folder, any number, remembered): the sheet is in the battle's list; each hidden word is asked in its line with a blank;
// the wrong choices are words of the same sort (人物 for a 人物, 出来事 for a 出来事), not any word of the sheet. Such a room is
// version 13 (10.344: asked as in the sheet's テスト, 4 choices and no 「選択肢の中にはない」) and only an app that knows it accepts it. An answer records on one's own sheet only: a ⚪︎ word answered
// wrong drops to ✕ (as on a word book), a right answer leaves it; no word book record, no error.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 } }),
      errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      localStorage.setItem("aiglish_sound_settings", JSON.stringify({ enabled: false }));
    });
    await page.goto("http://127.0.0.1:8000");
    await page.waitForFunction(() => window.BattleLobby && window.StudySheetsApi);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    const people = ["源頼朝", "北条政子", "足利尊氏", "織田信長", "豊臣秀吉", "徳川家康", "平清盛", "藤原道長", "後醍醐天皇", "聖徳太子"],
      events = ["承久の乱", "応仁の乱", "壬申の乱", "保元の乱", "平治の乱", "島原の乱", "本能寺の変", "桶狭間の戦い", "関ヶ原の戦い", "長篠の戦い"];
    const id = await page.evaluate(([people, events]) => {
      // (10.345) with 【選択肢】 for 源頼朝: the battle asks with these, as the sheet's テスト does
      const text = people.map((p, i) => "「" + p + "」が「" + events[i] + "」にかかわった。").join("\n") + "\n【選択肢】\n源頼朝: 源義家 / 源義朝 / 源実朝";
      const id = window.StudySheetsApi.create("日本史の人と出来事", text);
      // (10.343) Twelve small sheets in the folder 小テスト (more than the 10 a battle takes of word books).
      const small = Array.from({ length: 12 }, (_, i) => window.StudySheetsApi.create("小テスト" + (i + 1), "「単語" + i + "」は" + (i + 1) + "番目に覚える語。"));
      // (源頼朝 and 承久の乱 were ⚪︎)
      const all = JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000"));
      const sheet = all.find((s) => s.id === id);
      sheet.marks = { 源頼朝: { s: "ok", at: 1 }, 承久の乱: { s: "ok", at: 1 } };
      sheet.folder = "日本史";
      all.filter((s) => small.includes(s.id)).forEach((s) => (s.folder = "小テスト"));
      localStorage.setItem("aiglish_study_sheets_GUEST-000", JSON.stringify(all));
      window.StudySheetsApi.reload && window.StudySheetsApi.reload();
      return id;
    }, [people, events]);
    const qs = await page.evaluate((id) => window.StudySheetsApi.battleQuestions(id), id);
    assert.equal(qs.length, 20);
    assert.deepEqual([...new Set(qs.map((q) => q.group))].sort(), ["event", "person"]);
    assert.ok(qs.every((q) => q.prompt.includes("（　　）") && !q.prompt.includes(q.answer)), JSON.stringify(qs[0]));

    await page.locator("#nav-community").click();
    await page.locator("#communitySegments button", { hasText: "単語バトル" }).click();
    await page.locator(".mode-casual").click();
    await page.locator("[data-battle-route=solo]").click();
    const sheetBox = page.locator(`.battle-book-picker input[value="sheet:${id}"]`);
    // (10.342) 暗記シート under their own tab; (10.343) by folder: a folder's button chooses all its sheets.
    assert.equal(await sheetBox.isVisible(), false);
    await page.locator("[data-source-tab=sheet]").click();
    await page.evaluate(() => document.querySelectorAll('.battle-book-picker [data-source="book"] input').forEach((i) => { i.checked = false; i.dispatchEvent(new Event("change", { bubbles: true })); }));
    const folder = (name) => page.locator(".battle-sheet-folder", { hasText: name });
    assert.match(await folder("小テスト").locator(".battle-folder-choose").innerText(), /12枚・12語/);
    assert.match(await folder("日本史").locator(".battle-folder-choose").innerText(), /1枚・20語/);
    await folder("小テスト").locator(".battle-folder-choose").click();
    assert.equal(await page.locator('[data-source-count="sheet"]').textContent(), "12");
    assert.equal(await folder("小テスト").locator(".battle-folder-choose").getAttribute("data-state"), "all");
    // ▾ shows its sheets, to take one out: the folder is then partly chosen.
    await folder("小テスト").locator(".battle-folder-open").click();
    await folder("小テスト").locator("label", { hasText: "小テスト12" }).locator("input").uncheck();
    assert.equal(await folder("小テスト").locator(".battle-folder-choose").getAttribute("data-state"), "some");
    await folder("小テスト").locator(".battle-folder-choose").click();
    assert.equal(await page.locator('[data-source-count="sheet"]').textContent(), "12");
    // More than 10 sheets make one source ("sheets"); a room of them is valid.
    const many = await page.evaluate(() => BattleLobby.words(document.querySelector("#wordDuelScreen"), 4));
    assert.deepEqual(many.books, ["sheets"]);
    assert.equal(new Set(many.pool.map((w) => w.ref.num.split("|")[0])).size, 12);
    await page.locator(".battle-sheet-all button", { hasText: "選択を外す" }).click();
    assert.equal(await page.locator('[data-source-count="sheet"]').textContent(), "");
    await folder("日本史").locator(".battle-folder-choose").click();
    assert.equal(await sheetBox.isChecked(), true);
    assert.equal(await page.locator(".battle-range").isHidden(), true, "no number range for a sheet");
    const pool = await page.evaluate(() => BattleLobby.words(document.querySelector("#wordDuelScreen"), 9));
    assert.equal(pool.pool.length, 20);
    assert.ok(pool.pool.every((w) => w.kind === "blank" && (w.group === "person" || w.group === "event") && w.ref.book === "sheets" && w.ref.num.startsWith(id + "|")));
    // (10.344) Asked as in the sheet's テスト: 4 choices by default (the setting in the sheet tab), version 13.
    assert.ok(pool.pool.every((w) => w.choices === 4));
    // (10.345) each question carries the wrong choices of the sheet's テスト: 源頼朝 its 【選択肢】
    assert.ok(pool.pool.every((w) => Array.isArray(w.alts) && w.alts.length === 3 && !w.alts.includes(w.meaning)));
    assert.deepEqual(new Set(pool.pool.find((w) => w.meaning === "源頼朝").alts), new Set(["源実朝", "源義朝", "源義家"]));
    assert.equal(await page.evaluate((p) => WordDuelModel.versionFor(p), pool.pool), 14);
    // A room with groups and choices: valid at version 13, refused at 12 (an older app's checks).
    const room = await page.evaluate((r) => {
      const base = { version: 14, matchType: "casual", rules: WordDuelModel.defaultRules, books: r.books, book: r.book, missPenalty: 0, duration: 60000, capacity: 2, seed: 9, pool: r.pool, players: { a: { name: "a", score: 0, answers: [] } }, host: "a", status: "waiting" };
      return [WordDuelModel.validRoom(base), WordDuelModel.validRoom({ ...base, version: 13 })];
    }, pool);
    assert.deepEqual(room, [true, false]);

    // The sheets chosen come back next time, alone and on their tab.
    await page.getByRole("button", { name: "戻る", exact: true }).click();
    await page.locator("[data-battle-route=solo]").click();
    assert.equal(await page.locator("[data-source-tab=sheet]").getAttribute("aria-pressed"), "true");
    assert.equal(await sheetBox.isChecked(), true);
    assert.equal(await page.locator('.battle-book-picker [data-source="book"] input:checked').count(), 0);
    await page.locator("[data-duel-solo]").click();
    await page.locator(".duel-prompt").waitFor();
    const byPrompt = new Map(qs.map((q) => [q.prompt, q]));
    let checked = 0, droppedOk = false, passed = false;
    for (let n = 0; n < 40 && (checked < 6 || !droppedOk || !passed); n++) {
      await page.waitForFunction(() => document.querySelector(".duel-options button:not(:disabled)"));
      const prompt = (await page.locator(".duel-prompt").textContent()).trim(),
        q = byPrompt.get(prompt);
      assert.ok(q, prompt);
      const choices = (await page.locator(".duel-options button:not(.duel-pass)").allTextContents()).map((t) => t.trim());
      // 4 choices, the answer always among them, no 「選択肢の中にはない」
      assert.equal(choices.length, 4, choices.join(","));
      assert.ok(choices.includes(q.answer));
      assert.equal(await page.locator(".duel-options.is-few").count(), 1);
      const same = q.answer === "源頼朝" ? ["源頼朝", "源義家", "源義朝", "源実朝"] : q.group === "person" ? people : events;
      assert.ok(choices.every((c) => same.includes(c)), q.answer + ": " + choices.join(","));
      checked++;
      const at = choices.indexOf(q.answer);
      // (10.344) わからない on a 4-choice question: recorded ✕ on the sheet (it used to stop half way).
      if (q.answer === "北条政子" && !passed) {
        passed = true;
        await page.locator(".duel-options .duel-pass").click();
        await page.locator("[data-duel-next]").waitFor({ state: "visible" }).catch(() => {});
        if (await page.locator("[data-duel-next]").isVisible()) { await page.waitForTimeout(3100); await page.locator("[data-duel-next]").click(); }
        await page.waitForFunction((p) => document.querySelector(".duel-prompt").textContent.trim() !== p, prompt);
        continue;
      }
      // 源頼朝 (⚪︎) is answered wrong once; the rest right.
      const wrong = q.answer === "源頼朝" && !droppedOk;
      const pick = wrong ? (at === 0 ? 1 : 0) : at < 0 ? 9 : at;
      await page.locator(".duel-options button").nth(pick).click();
      if (wrong) {
        droppedOk = true;
        await page.locator("[data-duel-next]").waitFor({ state: "visible" }).catch(() => {});
        if (await page.locator("[data-duel-next]").isVisible()) { await page.waitForTimeout(3100); await page.locator("[data-duel-next]").click(); }
      }
      await page.waitForFunction((p) => document.querySelector(".duel-prompt").textContent.trim() !== p, prompt);
    }
    assert.ok(checked >= 6);
    const marks = await page.evaluate((id) => JSON.parse(localStorage.getItem("aiglish_study_sheets_GUEST-000")).find((s) => s.id === id).marks, id);
    assert.ok(droppedOk, "源頼朝 was asked");
    assert.ok(passed, "北条政子 was asked");
    assert.equal(marks["北条政子"].s, "bad", "わからない is ✕ on the sheet");
    assert.equal(marks["源頼朝"].s, "bad", "a ⚪︎ answered wrong drops to ✕");
    assert.equal(marks["承久の乱"].s, "ok", "a right answer (or none) leaves ⚪︎");
    assert.doesNotMatch(await page.locator(".duel-status").textContent().catch(() => ""), /保存を確認できません/);
    assert.deepEqual(errors, []);
    console.log("PASS: a 暗記シート in 単語バトル: blanks in its lines, same-sort choices (4, as in its テスト), its 【選択肢】, version 14, the sheet's own marks");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
