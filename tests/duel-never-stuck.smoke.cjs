// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/duel-never-stuck.smoke.cjs
// 単語バトル (10.266): the battle always goes on to the next question. With every side effect of an answer broken on
// purpose (sounds, the progress and points saved, the read-aloud of a miss), five and more right answers in a row (the
// combo call-out, which froze the battle before 10.265), a miss with its 3 seconds and 次の問題, and a 「わからない」 all
// still move on.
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
    await page.waitForFunction(() => window.TermQuestions && window.TermProgress && window.BattleLobby);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    await page.locator("#nav-vocab").click();
    await page.getByRole("button", { name: "＋ 単語帳を作る", exact: true }).click();
    await page.locator("#libraryBookName").fill("日本史バトル");
    await page.locator("#libraryBookTermMode").check();
    const lines = Array.from({ length: 12 }, (_, i) => i + 1 + ":人物" + i + ":" + (1500 + (i % 4)) + " 「出来事" + i + "」で「相手" + i + "」を破った:");
    await page.locator("#libraryBookWords").fill(lines.join("\n"));
    await page.getByRole("button", { name: "単語帳を作る", exact: true }).click();
    await page.locator("#vocabLibraryBooks .textbook-list-item").filter({ hasText: "日本史バトル" }).click();
    await page.locator("#vocabAddWord").waitFor({ state: "visible" });
    const book = await page.evaluate(() => currentTextbook);
    // Every year question was answered ○ before; a wrong battle answer drops it to ×.
    const answers = await page.evaluate((b) => {
      const map = {};
      for (const w of vocabList)
        for (const q of TermQuestions.questions(w)) {
          map[q.prompt] = { answer: q.answer, kind: q.kind, key: q.key, num: String(w.num) };
          if (q.kind === "year") TermProgress.save(b, w.num, q.key, "ok");
        }
      return map;
    }, book);
    await page.locator("#nav-community").click(); await page.locator("#communitySegments button", { hasText: "単語バトル" }).click();
    await page.locator(".mode-casual").click();
    await page.locator("[data-battle-route=solo]").click();
    await page.locator(`.battle-book-picker input[value="${book}"]`).check();
    const others = page.locator(`.battle-book-picker input:checked:not([value="${book}"])`);
    for (let i = await others.count(); i > 0; i--) await others.first().uncheck();
    // (the lobby's pool, as the battle will use it: 48 questions of the three kinds)
    assert.equal((await page.evaluate(() => BattleLobby.words(document.querySelector("#wordDuelScreen"), 9))).pool.length, 48);
    await page.locator("[data-duel-solo]").click();
    await page.locator(".duel-prompt").waitFor();
    // (once the battle is open) Everything an answer only shows or keeps on the side throws.
    await page.evaluate(() => {
      const boom = () => {
        throw Error("broken on purpose");
      };
      window.AppSounds = { play: boom };
      window.Pronounce = { auto: boom, say: boom };
      window.WordDuelProgress.apply = boom;
      window.WordDuelProgress.schedule = boom;
      if (window.StudyPoints) window.StudyPoints.reward = boom;
      if (window.TermProgress) window.TermProgress.battle = boom;
      if (window.GroupStudy) window.GroupStudy.miss = boom;
    });
    const label = () => page.locator(".duel-question-label").textContent();
    const ready = () => page.waitForFunction(() => document.querySelector(".duel-options button:not(:disabled), .duel-typed input:not(:disabled)"), null, { timeout: 8000 });
    const reply = async (how) => {
      await ready();
      const prompt = await page.locator(".duel-prompt").textContent(),
        item = answers[prompt],
        before = await label();
      assert.ok(item, prompt);
      if (how === "pass") await page.locator(".duel-pass").click();
      else if (item.kind === "year") {
        await page.locator(".duel-typed input").fill(how === "right" ? item.answer : "1");
        await page.locator(".duel-typed button").click();
      } else {
        const texts = (await page.locator(".duel-options button").allTextContents()).slice(0, 10),
          at = texts.indexOf(item.answer),
          right = at < 0 ? 9 : at;
        await page.locator(".duel-options button").nth(how === "right" ? right : (right + 1) % 9).click();
      }
      if (how !== "right") {
        // The miss (or わからない): the answer, then 次の問題 after 3 seconds.
        const next = page.locator("[data-duel-next]");
        await next.waitFor({ state: "visible", timeout: 3000 });
        await page.waitForFunction(() => !document.querySelector("[data-duel-next]").disabled, null, { timeout: 5000 });
        await next.click();
      }
      await page.waitForFunction((b) => document.querySelector(".duel-question-label").textContent !== b, before, { timeout: 5000 });
    };
    // Seven right in a row (the 5-combo call-out on the way), a miss, a わからない, then two right again.
    for (let i = 0; i < 7; i++) await reply("right");
    assert.equal(await label(), "第8問");
    assert.match(await page.locator(".duel-combo").textContent(), /^7連続正解/);
    await reply("wrong");
    // 10.268: once 次の問題 can be pressed, its text is left alone (it was written again every 0.1 s, and a phone could
    // lose the tap), and a tap with a finger moves on.
    {
      await ready();
      const prompt = await page.locator(".duel-prompt").textContent(),
        item = answers[prompt],
        before = await label();
      if (item.kind === "year") {
        await page.locator(".duel-typed input").fill("1");
        await page.locator(".duel-typed button").click();
      } else {
        const texts = (await page.locator(".duel-options button").allTextContents()).slice(0, 10),
          at = texts.indexOf(item.answer);
        await page.locator(".duel-options button").nth(((at < 0 ? 9 : at) + 1) % 9).click();
      }
      await page.waitForFunction(() => !document.querySelector("[data-duel-next]").disabled, null, { timeout: 5000 });
      await page.evaluate(() => (window.__nextText = document.querySelector("[data-duel-next]").firstChild));
      await page.waitForTimeout(500);
      assert.equal(await page.evaluate(() => document.querySelector("[data-duel-next]").firstChild === window.__nextText), true, "the button's text is not written again");
      // A finger: pointer down and up on the button (the click may not come on a phone).
      await page.locator("[data-duel-next]").dispatchEvent("pointerup", { pointerType: "touch" });
      await page.waitForFunction((b) => document.querySelector(".duel-question-label").textContent !== b, before, { timeout: 3000 });
    }
    await reply("pass");
    await reply("right");
    await reply("right");
    assert.equal(await label(), "第13問", "one question per answer: none skipped, none shown twice");
    assert.deepEqual(errors, [], "no error reached the page");
    console.log("PASS: 単語バトル goes on with every answer effect broken: 7 in a row (combo call-out), a miss and 次の問題, わからない, and on");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
