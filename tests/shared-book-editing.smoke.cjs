// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/shared-book-editing.smoke.cjs
// Shared word books: an administrator edits the original in an editing mode that stays on after
// the admin tools close; anyone can copy one into their own books (with understanding) to edit.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const base = process.env.APP_URL || "http://127.0.0.1:8000";
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      localStorage.setItem("aiglish_sound_settings", JSON.stringify({ enabled: false }));
    });
    await page.goto(base);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    // A shared (distributed) book, and a cloud that records writes.
    await page.evaluate(() => {
      window.__writes = [];
      window.db = {};
      window.fbDoc = (_, ...parts) => ({ path: parts.join("/") });
      window.fbSetDoc = async (ref, data) => { __writes.push({ path: ref.path, data: JSON.parse(JSON.stringify(data)) }); };
      window.__docs = new Map([["shared/textbooks_index", { textbooks: [{ id: "shared-1", name: "配信単語" }, { id: "shared-2", name: "別の配信" }] }]]);
      window.fbGetDoc = async (ref) => ({ exists: () => __docs.has(ref.path), data: () => structuredClone(__docs.get(ref.path) || {}) });
      window.fbRunTransaction = async (_, fn) => {
        const writes = [];
        const result = await fn({ get: window.fbGetDoc, set: (ref, data, o) => writes.push([ref.path, JSON.parse(JSON.stringify(data)), o?.merge]) });
        for (const [path, data, merge] of writes) { __docs.set(path, merge ? { ...(__docs.get(path) || {}), ...data } : data); __writes.push({ path, data }); }
        return result;
      };
      localStorage.setItem("core_v4_cache_shared-1", JSON.stringify([{ num: 1, word: "study", meaning: "勉強する" }, { num: 2, word: "apple", meaning: "りんご" }]));
      textbooksPool.push({ id: "shared-1", name: "配信単語" });
      window.verifyAdminPassword = () => true;
    });
    await page.locator("#nav-vocab").click();
    await page.evaluate(() => window.renderVocabLibrarySelection());
    await page.locator("#vocabLibraryBooks .textbook-list-item", { hasText: "配信単語" }).click();
    await page.waitForFunction(() => currentTextbook === "shared-1" && vocabList.length === 2 && !window.__vocabSelectionRequest);
    // Not editable for a user.
    assert.equal(await page.locator("#vocabListContainer .card-edit-btn").count(), 0);
    await page.evaluate(() => window.updateMeaningStatus("1", vocabList[0].meanings[0].id, "ok"));

    // Administrator: the editing mode stays on after the admin tools close.
    await page.evaluate(() => window.AdminPlayers.open());
    await page.locator(".admin-players-dialog input[type=password]").fill("x");
    await page.locator(".admin-players-dialog [type=submit]").click();
    await page.getByRole("button", { name: "配信中の単語帳を編集する" }).click();
    await page.locator("#adminBookEditingBanner").waitFor();
    assert.equal(await page.evaluate(() => window.isAdmin), true);
    await page.locator("#nav-vocab").click();
    await page.locator("#vocabLibraryBooks .textbook-list-item", { hasText: "配信単語" }).click();
    await page.waitForFunction(() => currentTextbook === "shared-1" && !window.__vocabSelectionRequest);
    await page.locator("#vocabListContainer .card-edit-btn").first().waitFor();
    await page.locator('#vocabListContainer [data-word-num="2"] .card-edit-btn').click();
    await page.locator("#inlineEditWordInput-2").fill("apples");
    await page.locator("#wordCardForm-2").getByRole("button", { name: "保存する" }).click();
    await page.locator("dialog.app-alert button").click();
    await page.waitForFunction(() => __writes.some((w) => w.path === "shared/vocab_shared-1" && w.data.custom_words.some((x) => x.word === "apples")));
    // On the original itself: 用語・年号モード from its menu, and units, both reaching everyone.
    await page.evaluate(() => window.showVocabLibrarySelection());
    await page.getByRole("button", { name: "配信単語の管理", exact: true }).click();
    await page.getByRole("button", { name: "用語・年号モードにする" }).click();
    await page.waitForFunction(() => __docs.get("shared/textbooks_index").textbooks.find((b) => b.id === "shared-1").termMode === true);
    assert.equal(await page.evaluate(() => window.TermProgress.enabled("shared-1")), true);
    await page.locator("#vocabLibraryBooks .textbook-list-item", { hasText: "配信単語" }).click();
    await page.waitForFunction(() => currentTextbook === "shared-1" && !window.__vocabSelectionRequest);
    await page.getByText("番号の範囲に単元を付ける", { exact: true }).click();
    await page.getByLabel("単元にする最初の番号").fill("1");
    await page.getByLabel("単元にする最後の番号").fill("2");
    await page.getByLabel("単元の名前").fill("第1章");
    await page.getByRole("button", { name: "付ける", exact: true }).click();
    await page.waitForFunction(() => __writes.some((w) => w.path === "shared/vocab_shared-1" && w.data.custom_words.every((x) => x.unit === "第1章")));
    await page.waitForFunction(() => !!__docs.get("shared/textbooks_index").textbooks.find((b) => b.id === "shared-1").updatedAt);
    // And off again from the menu.
    await page.evaluate(() => window.showVocabLibrarySelection());
    await page.getByRole("button", { name: "配信単語の管理", exact: true }).click();
    await page.getByRole("button", { name: "用語・年号モードをオフにする" }).click();
    await page.waitForFunction(() => !__docs.get("shared/textbooks_index").textbooks.find((b) => b.id === "shared-1").termMode);
    await page.locator("#adminBookEditingBanner").getByRole("button", { name: "終了" }).click();
    assert.equal(await page.evaluate(() => window.isAdmin), false);
    assert.equal(await page.locator("#adminBookEditingBanner").count(), 0);
    assert.equal(await page.locator("#vocabListContainer .card-edit-btn").count(), 0);

    // A user opening the distributed book sees an 編集 button (the same pill as ＋ 追加 is for their own books) instead of nothing.
    await page.locator("#vocabLibraryBooks .textbook-list-item", { hasText: "配信単語" }).click();
    await page.waitForFunction(() => currentTextbook === "shared-1" && !window.__vocabSelectionRequest);
    assert.equal(await page.locator("#vocabEditBook").isVisible(), true);
    assert.equal(await page.locator("#vocabAddWord").isVisible(), false);
    // The menu has the same buttons for every book: 編集 first, then the list / delete ones.
    await page.evaluate(() => window.showVocabLibrarySelection());
    await page.getByRole("button", { name: "配信単語の管理", exact: true }).click();
    assert.deepEqual(await page.locator(".library-editor-actions-stack button").allInnerTexts(), ["ロード画面クイズの設定", "編集", "配信元の内容に戻す", "自分の一覧から外す", "単語帳を完全削除", "閉じる"]);
    await page.getByRole("button", { name: "閉じる", exact: true }).click();

    // A user: copy into their own books, with the understanding, the original leaving the list.
    await page.evaluate(() => window.showVocabLibrarySelection());
    await page.getByRole("button", { name: "配信単語の管理", exact: true }).click();
    await page.getByRole("button", { name: "編集", exact: true }).click();
    // The original stays listed unless asked to leave; here it leaves.
    assert.equal(await page.locator("#libraryCopyHide").isChecked(), false);
    await page.locator("#libraryCopyHide").check();
    await page.getByRole("button", { name: "編集する" }).click();
    await page.waitForFunction(() => /^personal_/.test(currentTextbook) && vocabList.length === 2 && !window.__vocabSelectionRequest);
    const copy = await page.evaluate(() => ({
      name: textbooksPool.find((b) => b.id === currentTextbook).name,
      own: window.isPersonalTextbook(currentTextbook),
      words: vocabList.map((w) => w.word),
      rated: vocabList[0].meanings[0].status,
      originalListed: textbooksPool.some((b) => b.id === "shared-1"),
    }));
    assert.deepEqual(copy, { name: "配信単語（自分用）", own: true, words: ["study", "apples"], rated: "ok", originalListed: false });
    await page.locator("#vocabListContainer .card-edit-btn").first().waitFor();
    // The original, taken off the list, comes back from 非表示の単語帳.
    await page.evaluate(() => window.syncTextbooksIndexFromFirestore());
    await page.evaluate(() => window.showVocabLibrarySelection());
    await page.getByRole("button", { name: "非表示の単語帳" }).click();
    const hiddenRow = page.locator("#libraryHiddenBooks .library-catalog-item", { hasText: "配信単語" }).filter({ hasText: "配信中" });
    await hiddenRow.getByRole("button", { name: "一覧に戻す" }).click();
    await page.waitForFunction(() => textbooksPool.some((b) => b.id === "shared-1"));
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.selectVocabLibraryBook(textbooksPool.find((b) => b.personal && b.name === "配信単語（自分用）").id));
    await page.waitForFunction(() => /^personal_/.test(currentTextbook) && !window.__vocabSelectionRequest);
    await page.locator("#vocabListContainer .card-edit-btn").first().waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("core_v4_personal_library_")))).books.find((b) => b.id === currentTextbook).copiedFrom), "shared-1");
    // The copy is changed (用語・年号モード, a word with 「」), and then sent back to the distributed book.
    await page.locator('#vocabListContainer [data-word-num="1"] .card-edit-btn').click();
    await page.locator("#inlineEditWordInput-1").fill("1600 「関ヶ原の戦い」");
    await page.locator("#wordCardForm-1").getByRole("button", { name: "保存する" }).click();
    await page.locator("dialog.app-alert button").click();
    const copyId = await page.evaluate(() => currentTextbook);
    // Only in the admin editing mode.
    await page.evaluate(() => window.showVocabLibrarySelection());
    await page.getByRole("button", { name: "配信単語（自分用）の管理", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "全員に配信・反映" }).count(), 0);
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.AdminPlayers.open());
    await page.locator(".admin-players-dialog input[type=password]").fill("x");
    await page.locator(".admin-players-dialog [type=submit]").click();
    await page.getByRole("button", { name: "配信中の単語帳を編集する" }).click();
    await page.evaluate(() => window.showVocabLibrarySelection());
    await page.getByRole("button", { name: "配信単語（自分用）の管理", exact: true }).click();
    await page.getByRole("button", { name: "全員に配信・反映" }).click();
    const push = page.locator("dialog[open]", { hasText: "反映先" });
    await push.locator("#libraryPushTarget option", { hasText: "別の配信" }).waitFor({ state: "attached" });
    assert.equal(await push.locator("#libraryPushTarget").inputValue(), "shared-1");
    await push.locator("#libraryPushTermMode").check();
    await push.getByRole("button", { name: "全員に反映" }).click();
    await page.locator("dialog[open]", { hasText: "反映先" }).waitFor({ state: "detached" });
    const shared = await page.evaluate(() => ({ words: __docs.get("shared/vocab_shared-1").custom_words.map((w) => w.word), index: __docs.get("shared/textbooks_index").textbooks, cached: JSON.parse(localStorage.getItem("core_v4_cache_shared-1")).map((w) => w.word) }));
    assert.deepEqual(shared.words, ["1600 「関ヶ原の戦い」", "apples"]);
    assert.deepEqual(shared.cached, shared.words);
    // The book is stamped as changed, so everyone's copies follow it.
    assert.ok(Date.parse(shared.index[0].updatedAt) > Date.now() - 60000);
    assert.deepEqual(shared.index.map(({ updatedAt, ...rest }) => rest), [{ id: "shared-1", name: "配信単語", termMode: true }, { id: "shared-2", name: "別の配信" }]);
    assert.ok(!(await page.evaluate((id) => __docs.has("shared/vocab_" + id), copyId)));
    // A book of the admin's own that is not a copy: distributed as a new book, then linked to it.
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("core_v4_personal_library_"));
      const data = JSON.parse(localStorage.getItem(key));
      data.books.push({ id: "personal_mine", name: "自作の用語集", cover: "📗", coverType: "text", personal: true, visibility: "private", termMode: true });
      localStorage.setItem(key, JSON.stringify(data));
      const words = [{ num: 1, word: "794 「平安京」に都を移す", meaning: "桓武天皇" }];
      localStorage.setItem("core_v4_cache_personal_mine", JSON.stringify(words));
      textbooksCacheMap["personal_mine"] = words;
      window.renderVocabLibrarySelection();
    });
    await page.getByRole("button", { name: "自作の用語集の管理", exact: true }).click();
    await page.getByRole("button", { name: "全員に配信・反映" }).click();
    const fresh = page.locator("dialog[open]", { hasText: "反映先" });
    await fresh.locator("#libraryPushTarget option", { hasText: "新しく配信する" }).waitFor({ state: "attached" });
    assert.equal(await fresh.locator("#libraryPushTarget").inputValue(), "__new__");
    assert.equal(await fresh.locator("#libraryPushTermMode").isChecked(), true);
    assert.match(await fresh.locator(".library-editor-hint").innerText(), /新しい単語帳として全員に配信/);
    await fresh.getByRole("button", { name: "全員に反映" }).click();
    await page.locator("dialog[open]", { hasText: "反映先" }).waitFor({ state: "detached" });
    const created = await page.evaluate(() => {
      const entry = __docs.get("shared/textbooks_index").textbooks.find((b) => b.name === "自作の用語集");
      const key = Object.keys(localStorage).find((k) => k.startsWith("core_v4_personal_library_"));
      const lib = JSON.parse(localStorage.getItem(key));
      return { entry, words: entry && __docs.get("shared/vocab_" + entry.id)?.custom_words.map((w) => w.word), linked: lib.books.find((b) => b.id === "personal_mine").copiedFrom, hidden: entry && lib.hidden.includes(entry.id) };
    });
    assert.ok(/^shared_/.test(created.entry.id));
    assert.equal(created.entry.termMode, true);
    assert.deepEqual(created.words, ["794 「平安京」に都を移す"]);
    assert.equal(created.linked, created.entry.id);
    assert.equal(created.hidden, true);
    assert.deepEqual(errors, []);
    console.log("PASS: admin editing mode keeps rights after the tools close and edits the original, sets 用語・年号モード and units on the original itself, ends on 終了; copy to own book keeps words and understanding and hides the original (which comes back from 非表示の単語帳), remembers it, and the admin sends the copy's words and 用語・年号モード back to the distributed book, and distributes a book of their own as a new one");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
