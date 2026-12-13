// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/ranking-pages.smoke.cjs
// ランキング as pages (10.286): one read (the projected "all" query) fills 総合・総勉強時間・ポイント・カジノ・連打の最高;
// 今日の表彰台 (moved from the study tab) is the first page; pages are swiped sideways (one at a time) and fit the
// screen; casino totals that cannot be true and taps no person can make are not shown; your own place; a tap shows the
// details; the member card on the status tab gets its 総合 place.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 } }),
      errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    const encoded = (v) => (typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoded(x)])) } });
    const recent = new Date(Date.now() - 1000).toISOString();
    const summary = (time, words) => ({ epoch: "learning-reset-3.52", studyEpoch: "study-reset-2.62", time, words, flash: 0 });
    const user = (id, name, extra) => ({ id, data: { playerName: name, lastActiveAt: recent, lastLoginAt: recent, ...extra } });
    const rows = [
      user("a", "エー", { rankingLearningSummaryV1: summary(36000, 50), studyPoints: 900, casinoStatsV1: { poker: { b: 1000, n: 400, p: 5 }, sugoroku: { b: 2000, n: -100, p: 20, t: 152 } } }),
      user("b", "ビー", { rankingLearningSummaryV1: summary(7200, 300), studyPoints: 5000, casinoStatsV1: { roulette: { b: 500, n: -200, p: 3 }, sugoroku: { b: 100, n: 0, p: 1, t: 999 } } }),
      // A made-up casino total (won far more than could be) is left out.
      user("c", "シー", { rankingLearningSummaryV1: summary(60, 1), studyPoints: 10, casinoStatsV1: { blackjack: { b: 100, n: 99999999, p: 2 } }, profileCardV1: { n: 40 } }),
      // (10.294) You, as the cloud has you: this device has not read its collection, so the count comes from here.
      user("me", "わたし", { rankingLearningSummaryV1: summary(1, 0), profileCardV1: { n: 5 } }),
    ];
    await page.route("https://firestore.googleapis.com/v1/projects/ranking-test/**", async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      const q = body.structuredQuery;
      const data = rows.map((row) => ({ document: { name: "projects/ranking-test/databases/(default)/documents/users/" + row.id, fields: Object.fromEntries(q.select.fields.map(({ fieldPath }) => fieldPath.split(".")).filter(([top, sub]) => row.data[top] !== undefined && (!sub || row.data[top][sub] !== undefined)).map(([top, sub]) => [top, encoded(sub ? { [sub]: row.data[top][sub] } : row.data[top])])) } }));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
    });
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto(process.env.APP_URL || "http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.RankingPages);
    await page.evaluate((docs) => {
      myId = "me";
      myName = "わたし";
      localStorage.setItem("core_v4_study_points_me", JSON.stringify({ balance: 1200, revision: 1, publishedRevision: 1 }));
      userStats = {};
      window.db = { app: { options: { projectId: "ranking-test" } } };
      window.fbDoc = (_, ...p) => p.join("/");
      window.fbRunTransaction = () => new Promise(() => {});
      // (10.303) A tap opens the profile card, which reads the latest document.
      window.fbGetDoc = async (ref) => {
        const doc = docs[String(ref).split("/").pop()];
        return { exists: () => !!doc, data: () => doc };
      };
    }, Object.fromEntries(rows.map((r) => [r.id, { ...r.data, earnedPoints: 12345 }])));
    await page.locator("#nav-titles").click();
    // The pages, the podium first.
    assert.deepEqual(await page.locator(".rk-page").evaluateAll((s) => s.map((x) => x.dataset.rkPage)), ["today", "overall", "time", "points", "casino", "collection", "tap"]);
    assert.equal(await page.locator('[data-rk-page="today"] #studyFriendRanking').count(), 1, "the podium moved here");
    assert.equal(await page.locator("#view-study #studyFriendRanking").count(), 0);
    // Opening fetches by itself (10.295): one read fills every page, today's podium reads its own.
    await page.evaluate(() => window.RankingPages.show("time"));
    await page.locator('[data-rk-page="time"] .rk-p1 .rk-name').waitFor();
    await page.waitForTimeout(100);
    assert.equal(await page.locator("#rankingRefresh, #studyRefreshRanking").count(), 0, "no manual refresh buttons");
    const allRequests = requests.filter((b) => b.structuredQuery.where);
    assert.equal(allRequests.length, 1);
    assert.equal(requests.filter((b) => !b.structuredQuery.where).length, 1, "today's podium read");
    const fields = allRequests[0].structuredQuery.select.fields.map((f) => f.fieldPath);
    for (const f of ["rankingLearningSummaryV1", "studyPoints", "casinoStatsV1"]) assert.ok(fields.includes(f), f);
    const names = (key) => page.locator('[data-rk-page="' + key + '"] .rk-row').evaluateAll((b) => b.map((x) => x.querySelector(".rk-name").textContent + " " + x.querySelector(".rk-v").textContent));
    assert.deepEqual(await names("time"), ["エー 10時間", "ビー 2時間", "シー 1分"]);
    assert.deepEqual(await names("points"), ["ビー 5,000pt", "わたし 1,200pt", "エー 900pt", "シー 10pt"]);
    // Casino: every game added up; シー's made-up total is out.
    assert.deepEqual(await names("casino"), ["エー +300pt", "ビー −200pt"]);
    // Taps: ビー's 999 in 10 seconds is no person's.
    assert.deepEqual(await names("tap"), ["エー 152回"]);
    // (10.292) Collection: how many gacha items, from the public card.
    assert.deepEqual(await names("collection"), ["シー 40個", "わたし 5個"]);
    // 総合: ビー (time 2nd, words 1st, points 1st: 76.7) before エー (time 1st, words 2nd, points 3rd: 75.0);
    // collection (シー 1st, you 2nd) is 10% of it.
    assert.deepEqual(await names("overall"), ["ビー 76.7点", "エー 75.0点", "シー 35.0点", "わたし 16.7点"]);
    assert.match(await page.locator('[data-rk-page="points"] .rk-own').textContent(), /あなた　2位　1,200pt/);
    // One page at a time, no sideways scroll of the screen, nothing cut off.
    for (const viewport of [{ width: 393, height: 852 }, { width: 320, height: 668 }]) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(250);
      const fit = await page.evaluate(() => {
        const pager = document.querySelector(".rk-pages"),
          first = document.querySelector(".rk-page");
        const stage = document.querySelector(".ranking-stage");
        return { one: Math.abs(first.getBoundingClientRect().width - pager.clientWidth) < 2, page: document.documentElement.scrollWidth <= innerWidth, stage: stage.scrollHeight <= stage.clientHeight + 2 };
      });
      assert.deepEqual(fit, { one: true, page: true, stage: true }, JSON.stringify(viewport));
    }
    // (10.303) A tap shows the profile card (the old 学習記録 dialog is gone), with the
    // place line and the lifetime points the card does not show.
    await page.getByRole("button", { name: "合計勉強時間 1位 エーの詳細" }).click();
    await page.locator("dialog[open] .pc-card").waitFor();
    const studyDetail = await page.locator("dialog[open]").innerText();
    assert.match(studyDetail, /合計勉強時間 · 1位/);
    assert.match(studyDetail, /総獲得ポイント/);
    assert.match(studyDetail, /12,345pt/);
    assert.doesNotMatch(studyDetail, /学習記録/);
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    // カジノ and 連打の最高 show the card too, with the casino records under it.
    await page.evaluate(() => window.RankingPages.show("casino"));
    await page.locator('[data-rk-page="casino"] .rk-row').first().click();
    await page.locator("dialog[open] .pc-card").waitFor();
    const casinoDetail = await page.locator("dialog[open]").innerText();
    assert.match(casinoDetail, /カジノ · 1位/);
    assert.match(casinoDetail, /カジノ全体の増減/);
    assert.doesNotMatch(casinoDetail, /合計勉強時間/);
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    await page.evaluate(() => window.RankingPages.show("tap"));
    await page.locator('[data-rk-page="tap"] .rk-row').first().click();
    await page.locator("dialog[open] .pc-card").waitFor();
    const tapDetail = await page.locator("dialog[open]").innerText();
    assert.match(tapDetail, /連打の最高 · 1位/);
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    // The member card gets its 総合 place.
    assert.equal(await page.evaluate(() => window.LearningRanking.overallPlace()), 4);
    await page.locator("#nav-status").click();
    await page.locator("#statusBoard .pc-place b").waitFor();
    assert.match(await page.locator("#statusBoard .pc-place").textContent(), /総合4位/);
    assert.deepEqual(errors, []);
    console.log("PASS: ranking pages from one read (総合・総勉強時間・ポイント・カジノ・連打), the podium moved in, made-up totals out, own place, one page a screen, details, the card's 総合 place");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
