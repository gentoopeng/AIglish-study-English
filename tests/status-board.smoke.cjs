// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/status-board.smoke.cjs
// ステータス (10.156): the first tab and the screen the app opens on. It shows the player's icon, frame, rank,
// points (with the 14-day line), study time, streak, and word-book mastery, from what is on this device.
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
    // Drawn at once with what the device has, so the first screen is never blank while the data loads.
    await page.locator("#statusBoard .sb-hero").waitFor({ state: "attached" });
    // Only local data: no cloud reads.
    await page.evaluate(() => {
      window.__cloudReads = 0;
      for (const name of ["fbGetDoc", "fbGetDocs"]) {
        const real = window[name];
        if (typeof real === "function") window[name] = (...a) => (window.__cloudReads++, real(...a));
      }
    });
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    // The first tab, open on start.
    assert.equal(await page.locator("#appMainBottomNavBar .nav-item").first().getAttribute("id"), "nav-status");
    assert.ok(await page.locator("#view-status").evaluate((v) => v.classList.contains("active")));
    await page.locator("#statusBoard .sb-hero").waitFor();
    assert.match(await page.locator("#statusBoard .sb-hero").innerText(), /ゲストプレイヤー[\s\S]*今日[\s\S]*連続[\s\S]*合計[\s\S]*ポイント[\s\S]*タンゴン/);
    assert.doesNotMatch(await page.locator("#statusBoard .sb-hero").innerText(), /RANK|あと/, "the rank is the frame colour only (10.295)");
    // (10.285) The member card: the stats row, Tangon (a picture of the moment) and his word.
    // (10.313) No frame round the card, and a bigger card.
    assert.deepEqual(await page.evaluate(() => { const w = document.querySelector("#statusBoard .sb-hero-member"), c = w.querySelector(".pc-card"); return [getComputedStyle(w).paddingTop, getComputedStyle(w, "::before").display, getComputedStyle(c).boxShadow, getComputedStyle(c, "::after").content, c.getBoundingClientRect().height]; }), ["0px", "none", "none", "none", 350]);
    assert.equal(await page.locator("#statusBoard .pc-card .pc-stat").count(), 4, "today, streak, total, points (no collection yet)");
    await page.waitForFunction(() => document.querySelector("#statusBoard .pc-tangon.is-front")?.getAttribute("src"));
    // (10.296) Mostly the still picture; the animated one only while he speaks.
    assert.match(await page.locator("#statusBoard .pc-tangon.is-front").getAttribute("src"), /^assets\/tangon\/(still\/)?[a-z]+\.webp$/);
    assert.ok((await page.locator("#statusBoard .pc-say").textContent()).length > 0);
    // With data: two hours today, a streak of three days, points with a trend, three books.
    await page.evaluate(() => {
      const key = (t) => {
        const d = new Date(t);
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      };
      const now = Date.now(),
        days = {};
      [120, 30, 45].forEach((min, i) => (days[key(now - i * 864e5)] = { sources: { a: min * 60000 } }));
      days[key(now - 5 * 864e5)] = { sources: { a: 10 * 60000 } };
      // Six hours in all: three of them before these days.
      window.StudyTime.mergeCloud({ version: 1, epoch: window.StudyTimeModel.resetLedger(null).epoch, days, offset: (6 * 60 - 205) * 60000, updatedAt: now });
      window.UserProfile.store({ ...window.UserProfile.read(), frame: "copper" });
      window.StudyPoints.balance = () => 1500;
      window.StudyPoints.earned = () => 4200;
      const trend = {};
      for (let i = 1; i < 10; i++) trend[window.PointTrend.shift(window.PointTrend.day(), -i)] = 1000 + i * 10;
      localStorage.setItem("aiglish_point_trend_" + myId, JSON.stringify(trend));
      textbooksPool.splice(0, textbooksPool.length, { id: "s-a", name: "テスト英単語<img src=x onerror=\"window.__xss=1\">", cover: "📗" }, { id: "s-b", name: "まだの本", cover: "📕" });
      selectedTitle = "<b>称号</b>";
      window.__opened = [];
      window.selectVocabLibraryBook = (id) => window.__opened.push(id);
      const counts = { "s-a": { ok: 30, so: 10, bad: 10, none: 50 }, "s-b": { ok: 0, so: 0, bad: 0, none: 40 } };
      window.getTextbookMasteryStats = (id) => counts[id];
      userStats.vocab_rated_count = 50;
      userStats.flash_count = 321;
      window.StatusBoard.render();
    });
    const d = await page.evaluate(() => window.StatusBoard.collect());
    assert.equal(d.study.today, 120 * 60000);
    assert.equal(d.study.streak, 3);
    assert.equal(d.study.days, 4);
    assert.equal(d.study.best, 120 * 60000);
    assert.deepEqual([d.rank.name, d.rank.next.name], ["銅", "銀"]);
    assert.equal(d.rank.left, (20 - 6) * 3600000);
    assert.deepEqual([d.points.balance, d.points.earned], [1500, 4200]);
    assert.equal(d.points.series.at(-1).value, 1500, "today is the balance read now");
    assert.deepEqual(d.mastery, { ok: 30, so: 10, bad: 10, none: 90, sum: 140 });
    const board = page.locator("#statusBoard");
    await page.waitForFunction(() => document.querySelector("#statusBoard .sb-points-value span")?.textContent === "1,500");
    assert.ok(await board.locator(".sb-hero.sb-rank-copper").count());
    assert.equal(await board.locator(".sb-rank-note, .sb-rank-badge").count(), 0, "no rank text, the frame says it");
    assert.equal(await board.locator(".sb-spark").count(), 1, "the points line");
    assert.match(await board.locator(".sb-points-foot").innerText(), /累計 4,200 pt/);
    // (10.327) 今日・連続 are on the card at the top (the tiles that repeated them are gone); here 今週 and the 14 days.
    assert.equal(await board.locator(".sb-tile").count(), 0);
    assert.match(await board.locator(".sb-study-week").innerText(), /^今週 \d/);
    assert.equal(await board.locator(".sb-bar").count(), 14);
    await page.waitForFunction(() => document.querySelector("#statusBoard .sb-donut-center strong span")?.textContent === "21");
    assert.match(await board.locator(".sb-mini").innerText(), /2\s*冊[\s\S]*140[\s\S]*50[\s\S]*321/);
    // Only books with progress are listed (まだの本 has none rated); names and titles are text, never markup.
    assert.equal(await board.locator(".sb-book").count(), 1);
    assert.match(await board.locator(".sb-book").first().innerText(), /テスト英単語<img src=x onerror="window.__xss=1">[\s\S]*30%/);
    assert.match(await board.locator(".sb-chip-title").innerText(), /<b>称号<\/b>/);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    // A row opens its book in 単語帳.
    await board.locator(".sb-book-head").first().click();
    assert.deepEqual(await page.evaluate(() => window.__opened), ["s-a"]);
    assert.ok(await page.locator("#view-vocab").evaluate((v) => v.classList.contains("active")));
    await page.locator("#nav-status").click();
    // On a phone, nothing sticks out sideways.
    assert.ok(await page.evaluate(() => document.getElementById("statusBoard").scrollWidth <= document.getElementById("statusBoard").clientWidth + 1));
    assert.ok(await page.evaluate(() => document.getElementById("view-status").scrollWidth <= document.getElementById("view-status").clientWidth + 1));
    // Leaving and coming back draws it again; the 単語帳 tab still opens its book list.
    await page.locator("#nav-vocab").click();
    assert.ok(await page.locator("#vocabLibrarySelection").isVisible());
    await page.evaluate(() => (window.StudyPoints.balance = () => 1600));
    await page.locator("#nav-status").click();
    await page.waitForFunction(() => document.querySelector("#statusBoard .sb-points-value span")?.textContent === "1,600");
    // A rating coming in (the warm-up opens over this card) draws it again by itself.
    await page.evaluate(() => {
      window.getTextbookMasteryStats = () => ({ ok: 70, so: 0, bad: 0, none: 30 });
      userStats.vocab_rated_count = 51;
    });
    await page.waitForFunction(() => document.querySelector("#statusBoard .sb-donut-center strong span")?.textContent === "70");
    // The card scrolls in its own view between the header and the tab bar; the page itself never scrolls here
    // (on iPhone the fixed tab bar drifted with the page). New data while scrolled down: the place is kept and the
    // card is redrawn quietly (no entrance again).
    const view = page.locator("#view-status");
    await view.evaluate((v) => v.scrollTo(0, v.scrollHeight));
    const before = await page.evaluate(() => ({ y: document.getElementById("view-status").scrollTop, page: document.documentElement.scrollHeight - innerHeight }));
    assert.ok(before.y > 200, "the card is taller than its view");
    assert.ok(before.page <= 1, "the page does not scroll: " + before.page);
    await page.evaluate(() => {
      window.__redrawn = 0;
      new MutationObserver(() => window.__redrawn++).observe(document.getElementById("statusBoard"), { childList: true });
      document.getElementById("statusBoard").classList.remove("sb-enter");
      userStats.vocab_rated_count = 52;
    });
    await page.waitForFunction(() => window.__redrawn > 0);
    const after = await page.evaluate(() => {
      const v = document.getElementById("view-status"), r = v.getBoundingClientRect();
      return { y: v.scrollTop, enter: document.getElementById("statusBoard").classList.contains("sb-enter"), nav: document.getElementById("appMainBottomNavBar").getBoundingClientRect().top, view: [r.top, r.bottom] };
    });
    assert.equal(after.y, before.y);
    assert.equal(after.enter, false);
    assert.ok(after.view[0] === 56 && Math.abs(after.view[1] - after.nav) <= 1.5, "between the header and the tab bar: " + JSON.stringify(after));
    // iPhone stable rendering: the card is all there at rest, and nothing loops.
    await page.evaluate(() => document.documentElement.classList.add("ios-stable-rendering"));
    await page.locator("#nav-vocab").click();
    await page.locator("#nav-status").click();
    await page.waitForTimeout(1500);
    const rest = await page.evaluate(() => {
      const css = (s) => getComputedStyle(document.querySelector(s));
      return { hero: css("#statusBoard .sb-hero").opacity, card: css("#statusBoard .sb-mastery").opacity, orbit: document.querySelector("#statusBoard .sb-avatar-orbit") ? css("#statusBoard .sb-avatar-orbit").animationName : "none", bar: css("#statusBoard .sb-bar i").transform };
    });
    assert.deepEqual([rest.hero, rest.card, rest.orbit], ["1", "1", "none"]);
    assert.notEqual(rest.bar, "matrix(1, 0, 0, 0, 0, 0)", "bars are grown");
    assert.equal(await page.evaluate(() => window.__cloudReads), 0);
    assert.deepEqual(errors, []);
    console.log("status-board smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
