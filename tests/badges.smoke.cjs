// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/badges.smoke.cjs
// バッジ・設定・ほかの人のカード (10.291): medals from the player's records in the menu (reached steps lit, the
// rest dark); in Settings, which Tangon others see (saved with the profile) and up to three medals for the card;
// the medals on the status card; another player's profile opens with their card (what they wear, their medals
// and Tangon), with anything odd on their public card left out.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const base = process.env.APP_URL || "http://127.0.0.1:8000";
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      localStorage.setItem("aiglish_sound_settings", JSON.stringify({ enabled: false }));
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(base);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.Badges && window.Bag);
    await page.evaluate(() => {
      myId = "bd-a";
      window.StudyTime.mergeCloud({ version: 1, epoch: "study-reset-2.62", days: {}, offset: 60 * 3600000, updatedAt: Date.now() });
      window.LearningRankingModel.wordCount = () => 120;
      const docs = (window.__docs = new Map());
      docs.set("users/bd-b", {
        playerName: "ほかの人",
        studyPoints: 4321,
        lastActiveAt: new Date().toISOString(),
        profileCustomizationJson: JSON.stringify({ tangon: "coffee", nameColor: "#e8d6a8" }),
        profileCardV1: { title: [{ id: "tfu4", lv: 3 }, { id: "tbu4", lv: 9 }], bg: "bgr0", fx: "nope", set: "SR", badges: [{ k: "time", t: 3 }, { k: "__proto__", t: 1 }, { k: "tap", t: 99 }], n: 12 },
      });
      window.__writes = [];
      window.db = {};
      window.fbDoc = (_, ...parts) => parts.join("/");
      window.fbGetDoc = async (ref) => ({ exists: () => docs.has(ref), data: () => JSON.parse(JSON.stringify(docs.get(ref))) });
      window.fbSetDoc = async (ref, value) => void window.__writes.push([ref, JSON.parse(JSON.stringify(value))]);
    });

    // The list from the menu: 60 hours → 10 and 50 hours lit, 120 words → 100 words lit.
    await page.locator(".menu-trigger").click();
    await page.locator("#badgesMenuButton").click();
    const list = page.locator("dialog.badge-screen[open]");
    await list.waitFor();
    const time = list.locator(".bdg-sec").filter({ hasText: "勉強時間" });
    assert.equal(await time.locator("h3 small").innerText(), "2 / 5");
    assert.equal(await time.locator(".bdg-item").count(), 2, "only earned badges are shown (10.295)");
    assert.equal(await list.locator(".bdg-sec").filter({ hasText: "わかる単語" }).locator(".bdg-item").count(), 1);
    assert.equal(await list.locator(".bdg-sec").count(), 2, "kinds with no badge yet are left out");
    await list.screenshot({ path: "/tmp/badges.png" });
    await list.locator(".bag-close").click();
    assert.deepEqual(await page.evaluate(() => window.Badges.shown()), [{ k: "time", t: 2 }, { k: "words", t: 1 }], "the highest first");

    // Settings: Tangon for others, and the card's medals.
    await page.locator(".menu-trigger").click();
    await page.locator("#settingsMenuButton").click();
    const box = page.locator("#settingsCardBox");
    await box.locator(".tg-pk").nth(7).waitFor();
    assert.equal(await box.locator(".tg-pk").count(), 8);
    assert.equal(await box.locator('.tg-pk[aria-pressed="true"]').innerText(), "自動");
    await box.locator('.tg-pk[data-tangon="coffee"]').click();
    assert.equal(await page.evaluate(() => window.UserProfile.read().tangon), "coffee", "saved with the profile");
    assert.equal(await box.locator('.tg-pk[aria-pressed="true"]').innerText(), "コーヒー");
    assert.equal(await box.locator(".bdg-chip").count(), 2, "only earned medals can be chosen");
    await box.getByRole("button", { name: "わかる単語をカードから外す" }).click();
    assert.deepEqual(await page.evaluate(() => window.Badges.shown()), [{ k: "time", t: 2 }]);
    await page.waitForFunction(() => window.__writes.some(([ref, v]) => ref === "users/bd-a" && JSON.stringify(v.profileCardV1?.badges) === JSON.stringify([{ k: "time", t: 2 }])));
    assert.equal(await page.evaluate(() => localStorage.getItem("aiglish_badges_sent_bd-a")), JSON.stringify([{ k: "time", t: 2 }]));
    // (10.293) Only the medals are written: what is worn stays as it is (this device has not read its collection).
    assert.deepEqual(await page.evaluate(() => Object.keys(window.__writes.filter(([ref]) => ref === "users/bd-a").pop()[1].profileCardV1)), ["badges"]);
    // Nothing more is written while nothing changes; drawing the card writes nothing.
    const writes = await page.evaluate(() => window.__writes.length);
    await page.evaluate(() => window.Badges.sync());
    assert.equal(await page.evaluate(() => window.__writes.length), writes);
    await page.keyboard.press("Escape");

    // The status card shows the chosen medal and the Tangon.
    await page.evaluate(() => window.switchTab("status"));
    await page.locator("#statusBoard .pc-badges .bdg-medal").first().waitFor();
    assert.equal(await page.locator("#statusBoard .pc-badges .bdg-medal").count(), 1);

    // Another player's profile: their card.
    await page.evaluate(() => window.People.open("bd-b", { profile: true }));
    const card = page.locator("dialog[open] .people-card");
    await card.waitFor();
    await page.waitForFunction(() => document.querySelector("dialog[open] .people-card .pc-title"));
    const front = await page.evaluate(() => window.Gacha.describe("tfu4").name + window.Gacha.describe("tbu4").name);
    const seen = await page.evaluate(() => {
      const c = document.querySelector("dialog[open] .people-card");
      return {
        name: c.querySelector(".pc-name").textContent,
        title: c.querySelector(".pc-title").textContent,
        lv: c.querySelector(".pc-title").className,
        set: !!c.querySelector(".pc-setmark"),
        bg: c.classList.contains("has-bg"),
        medals: c.querySelectorAll(".pc-badges .bdg-medal").length,
        points: [...c.querySelectorAll(".pc-stat")].find((s) => s.textContent.includes("ポイント"))?.textContent,
        collection: [...c.querySelectorAll(".pc-stat")].some((s) => /収集\\s*12/.test(s.textContent)),
        tangon: c.querySelector(".pc-tangon.is-front")?.dataset.pose || c.querySelector(".pc-tangon").dataset.pose,
        online: !!c.querySelector(".pc-online"),
      };
    });
    assert.equal(seen.name, "ほかの人");
    assert.equal(seen.title, front);
    assert.match(seen.lv, /pc-lv3/, "the frame follows the lower level (the other is kept to 5)");
    assert.equal(seen.set, true, "a real set, worked out from the words");
    assert.equal(seen.bg, true);
    assert.equal(seen.medals, 1, "unknown or impossible medals are left out");
    assert.match(seen.points, /4,321/);
    assert.ok(["coffee", "talk"].includes(seen.tangon), seen.tangon);
    assert.equal(seen.online, true);
    // (10.296) The list below the card does not repeat what the card shows (ポイント・合計);
    // the rest of the record stays.
    const detail = await page.locator("dialog[open] .people-detail-data").innerText();
    assert.doesNotMatch(detail, /合計勉強時間/);
    assert.doesNotMatch(detail, /ポイント/);
    assert.match(detail, /最終アクティブ/);
    await page.screenshot({ path: "/tmp/people-card.png" });
    assert.deepEqual(errors, []);
    console.log("PASS: バッジ — medals by record in the menu, Tangon for others and the card's medals in Settings (saved, published), medals on the status card, another player's card with what they wear and odd entries dropped");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
