// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/shared-book-repair.smoke.cjs
// (10.332) A distributed book whose words on this device are another book's (システム英単語 holding システム英熟語's words):
// most of its ○✕ records no longer fit the words, so after it is shown its words are read again from the distribution and
// put back; from its … menu (配信元の内容に戻す) whenever. Words that fit read nothing. The ratings are kept apart and stay.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto("http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    const words = (list) => list.map((w, i) => ({ num: i + 1, word: w, meaning: w + "の意味" }));
    const own = words(["abandon", "absorb", "accept", "achieve", "acquire", "adapt", "adopt", "affect", "afford", "allow", "announce", "apply"]),
      other = words(["take off", "put on", "look after", "give up", "carry out", "set up", "turn down", "bring about", "come across", "deal with", "get over", "hand in"]);
    await page.evaluate(([own, other]) => {
      window.__reads = 0;
      window.db = {};
      window.fbDoc = (_, ...p) => p.join("/");
      window.fbGetDoc = async (ref) => { window.__reads++; return { exists: () => ref === "shared/vocab_sysW", data: () => ({ custom_words: own }) }; };
      textbooksPool.push({ id: "sysW", name: "システム英単語", cover: "📔", coverType: "text" });
      // The device copy holds the phrase book's words.
      window.__corrupt = () => {
        localStorage.setItem("core_v4_cache_sysW", JSON.stringify(other));
        localStorage.setItem("core_v4_custom_words_GUEST-000_sysW", JSON.stringify(other));
        localStorage.setItem(window.__manualVocabLocalKey("sysW"), JSON.stringify({ master: other, progress: {}, savedAt: new Date().toISOString() }));
        delete window.__manualVocabDrafts?.sysW;
        textbooksCacheMap.sysW = other;
      };
      // ○✕ given to the real words (kept with each word's signature): they do not fit the phrase book's words.
      const real = window.migrateVocabData(JSON.parse(JSON.stringify(own))), progress = {};
      real.forEach((w) => { const meanings = {}; w.meanings.forEach((m) => { meanings[m.id] = { status: "ok", history: ["ok"] }; }); progress[String(w.num)] = { sig: window.buildWordSignature(w), status: "ok", history: ["ok"], meanings }; });
      window.__progress = progress;
      window.__setProgress = () => localStorage.setItem(window.getVocabProgressStorageKey("sysW"), JSON.stringify(progress));
      window.__setProgress();
      window.__corrupt();
    }, [own, other]);
    await page.locator("#nav-vocab").click();
    await page.evaluate(() => window.selectVocabLibraryBook("sysW"));
    // Shown at once (no wait for the network), then put right in the background.
    await page.waitForFunction(() => currentTextbook === "sysW" && vocabList[0]?.word === "abandon", null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => vocabList.length), 12, "its own words came back");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("core_v4_custom_words_GUEST-000_sysW")).length), 12);
    assert.equal(await page.evaluate(() => vocabList[0].meanings[0].status), "ok", "its ○ fit again");
    // Words that fit their ○✕ are never checked: opening again reads nothing.
    const reads = await page.evaluate(() => window.__reads);
    await page.evaluate(() => window.showVocabLibrarySelection());
    await page.evaluate(() => window.selectVocabLibraryBook("sysW"));
    await page.waitForFunction(() => currentTextbook === "sysW" && vocabList.length > 0);
    assert.equal(await page.evaluate(() => window.__reads), reads);
    // On request from the … menu, whenever.
    await page.evaluate(() => { window.__corrupt(); window.showVocabLibrarySelection(); });
    await page.getByRole("button", { name: "システム英単語の管理" }).click();
    await page.getByRole("button", { name: "配信元の内容に戻す" }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("core_v4_custom_words_GUEST-000_sysW"))[0].word === "abandon");
    await page.waitForFunction(() => currentTextbook === "sysW" && vocabList[0]?.word === "abandon");
    // Not by itself for an admin (edits may not be published yet); the menu button still works for them.
    await page.evaluate(() => { window.isAdmin = true; window.__corrupt(); Object.keys(localStorage).filter((k) => k.startsWith("aiglish_shared_checked_")).forEach((k) => localStorage.removeItem(k)); window.showVocabLibrarySelection(); window.selectVocabLibraryBook("sysW"); });
    await page.waitForFunction(() => currentTextbook === "sysW" && vocabList.length > 0);
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(() => vocabList[0].word), "take off", "an admin's copy is not replaced by itself");
    await page.evaluate(() => { window.isAdmin = false; });
    // A personal book is never touched.
    assert.equal(await page.evaluate(() => window.__repairSharedBook("personal_x", true)), false);
    assert.deepEqual(errors, []);
    console.log("PASS: a distributed book holding another book's words gets its own back (when its ○✕ do not fit, and from the menu)");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
