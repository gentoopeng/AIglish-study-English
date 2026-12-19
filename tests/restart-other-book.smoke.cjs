// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/restart-other-book.smoke.cjs
// (10.331) The last full save was made with book A open; book B was opened afterwards; the app restarts. Since 10.314 the
// open book came from the device (B) but the word list from the save (A): B showed A's words, and a save could write A's
// words into B. Now B opens with its own words and nothing of A is written under B.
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
    const ID = "book-user";
    const A = [{ num: 1, word: "apple", meaning: "りんご" }, { num: 2, word: "ant", meaning: "あり" }];
    const B = [{ num: 1, word: "bear", meaning: "くま" }, { num: 2, word: "bird", meaning: "とり" }, { num: 3, word: "bee", meaning: "はち" }];
    await page.evaluate(([id, A, B]) => {
      const books = [{ id: "personal_a", name: "本A", cover: "📔", coverType: "text", personal: true, visibility: "private" }, { id: "personal_b", name: "本B", cover: "📔", coverType: "text", personal: true, visibility: "private" }];
      localStorage.setItem("core_v4_personal_library_" + id, JSON.stringify({ books, hidden: [] }));
      for (const [k, w] of [["personal_a", A], ["personal_b", B]]) {
        localStorage.setItem("core_v4_custom_words_" + id + "_" + k, JSON.stringify(w));
        localStorage.setItem("core_v4_cache_" + k, JSON.stringify(w));
      }
      localStorage.setItem("core_v4_userId", id);
      localStorage.setItem("core_v4_current_textbook_id", "personal_a");
      // The full save, made with A open.
      const save = { slot: "main", savedAt: "2026-01-01T00:00:00.000Z", data: { localStorage: {}, memory: { currentTextbook: "personal_a", vocabBookKey: "personal_a", vocabList: A, vocabMaster: A, vocabProgress: {}, totalExp: 0 } } };
      localStorage.setItem("save_studio_" + id + "_main", JSON.stringify(save));
      localStorage.setItem("game_save_meta_" + id, JSON.stringify({ savedAt: save.savedAt, source: "local" }));
    }, [ID, A, B]);
    const start = async () => {
      await page.reload();
      await page.waitForFunction((id) => window.__gameSaveLoadedFor === id && window.__learningBootReady === true, ID, { timeout: 30000 });
      await page.waitForTimeout(1500);
    };
    await start();
    // B opened after the save and a word rated ○ there, then the app restarts.
    await page.evaluate(() => window.selectVocabLibraryBook("personal_b"));
    await page.waitForFunction(() => currentTextbook === "personal_b" && vocabList.length === 3);
    await page.evaluate(() => { const m = vocabList[0].meanings[0]; m.status = "ok"; m.history = ["ok"]; window.saveVocabProgressLocally(1); });
    await start();
    const state = await page.evaluate((id) => ({
      open: currentTextbook,
      words: vocabList.map((w) => w.word).join(","),
      stored: JSON.parse(localStorage.getItem("core_v4_custom_words_" + id + "_personal_b")).map((w) => w.word).join(","),
      draft: (JSON.parse(localStorage.getItem(window.__manualVocabLocalKey("personal_b")) || "null")?.master || []).map((w) => w.word).join(","),
    }), ID);
    assert.equal(state.open, "personal_b");
    await page.waitForFunction(() => vocabList.length === 3);
    state.words = await page.evaluate(() => vocabList.map((w) => w.word).join(","));
    assert.equal(state.words, "bear,bird,bee", "B shows its own words");
    assert.equal(await page.evaluate(() => vocabList[0].meanings[0].status), "ok", "B's ○ survives (A's progress is not put on B)");
    assert.equal(state.stored, "bear,bird,bee", "B's words are not overwritten");
    assert.doesNotMatch(state.draft, /apple|ant/, "nothing of A saved as B's draft");
    // A word added to B now is saved for B (the marker is B's: nothing is refused by mistake).
    const added = await page.evaluate(() => {
      vocabList.push({ num: 4, word: "bat", meaning: "こうもり", meanings: [{ id: "4-0", text: "こうもり", status: "none", history: [] }] });
      window.__captureManualVocabDraft();
      return (JSON.parse(localStorage.getItem(window.__manualVocabLocalKey("personal_b")) || "null")?.master || []).map((w) => w.word).join(",");
    });
    assert.equal(added, "bear,bird,bee,bat");
    // A save attempted while the words in memory are A's is refused for B.
    const refused = await page.evaluate(() => {
      window.markVocabListBook(vocabList, "personal_a");
      window.__captureManualVocabDraft();
      const d = JSON.parse(localStorage.getItem(window.__manualVocabLocalKey("personal_b")) || "null");
      return (d?.master || []).map((w) => w.word).join(",");
    });
    assert.doesNotMatch(refused, /apple|ant/);
    assert.deepEqual(errors, []);
    console.log("PASS: after a restart with another book open than at the last save, that book keeps its own words");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
