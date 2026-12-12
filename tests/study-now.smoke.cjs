// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/study-now.smoke.cjs
// 勉強時間 › いま勉強中 (10.284): today's big clock is gone (the header keeps it); in its place, the people studying
// now, each with Tangon at his desk, from the studying bar's own list (no read of its own); you first while your
// time counts; an empty list says so. The week stats moved under the calendar.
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
    await page.waitForFunction(() => window.__learningBootReady === true && window.StudyNow && window.StudyingNow);
    await page.evaluate(() => {
      window.__refreshes = 0;
      const real = window.StudyingNow;
      window.StudyingNow = { list: real.list, at: real.at, refresh: () => window.__refreshes++ };
      window.switchTab("study");
    });
    assert.equal(await page.locator("#studyLiveTime").count(), 0);
    assert.equal(await page.locator("#view-study .study-now-card").count(), 1);
    assert.equal(await page.locator("#view-study .card:has(#studyCalendar) #studyStatWeek").count(), 1, "the week stats are under the calendar");
    assert.equal(await page.evaluate(() => window.__refreshes), 0, "opening the tab reads nothing (the bar looks every 3 minutes)");
    // A guest is not in the list; nobody studying: it says so.
    assert.match(await page.locator("#studyNowList").innerText(), /いま勉強中の人はいません/);
    // The studying bar's list arrives: each person with the pencil Tangon and today's time.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("aiglish-studying-now", { detail: [{ id: "a", name: "ゆうと", today: 8640, custom: null }, { id: "b", name: "さくら", today: 300, custom: null }] })));
    const items = page.locator("#studyNowList .study-now-item");
    assert.equal(await items.count(), 2);
    assert.deepEqual(await items.evaluateAll((els) => els.map((e) => [e.querySelector(".study-now-name").textContent, e.querySelector(".study-now-time").textContent, e.querySelector("img").getAttribute("src")])), [
      ["ゆうと", "2:24", "assets/tangon/study.webp"],
      ["さくら", "0:05", "assets/tangon/study.webp"],
    ]);
    assert.equal(await page.locator("#studyNowCount").textContent(), "2人");
    await page.waitForFunction(() => [...document.querySelectorAll("#studyNowList img")].every((img) => img.complete && img.naturalWidth > 0));
    // A signed-in player whose time is counting comes first, as あなた.
    await page.evaluate(() => {
      myId = "ME-1";
      window.StudyTime.active = () => true;
      window.StudyNow.render();
    });
    assert.equal(await items.first().locator(".study-now-name").textContent(), "あなた");
    assert.equal(await page.locator("#studyNowList .study-now-item.is-self").count(), 1);
    // No sideways scroll of the page on a phone.
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log("PASS: いま勉強中 replaces today's clock: the studying bar's list with Tangon and today's time, you first while counting, an empty state, no read on opening; week stats under the calendar");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
