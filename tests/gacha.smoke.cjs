// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/gacha.smoke.cjs
// ガチャ (10.288): the casino tab (gacha on top, すごろくビンゴ in the middle, the other games in a row), and the
// gacha against a stand-in cloud: a 10-pull takes 1000pt and adds 10 results in one transaction (with the
// points history), a short balance is refused without a charge, a lost reply is never charged twice (the next
// tap shows that same pull), a ticket gives the one item not owned yet (no points) and its picture can be seen,
// and no pull while a poker hand is open or as a guest.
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
      localStorage.setItem("aiglish_motion", "full"); // an automated browser otherwise gets data-motion="test" (no staging)
    });
    await page.emulateMedia({ reducedMotion: "no-preference" }); // full motion: the staged reveal (10.295) is skipped by hand below
    await page.goto(base);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.Gacha && window.Casino);

    // The casino tab.
    await page.locator("#nav-casino").click();
    const tab = page.locator("#view-casino.active");
    await tab.locator(".gacha-banner").waitFor();
    const order = await tab.locator(".casino > *").evaluateAll((n) => n.map((x) => x.className.split(" ")[0]));
    assert.equal(order[0], "gacha-banner", "the gacha is at the top");
    assert.equal(await tab.locator(".casino-feature .casino-game b").innerText(), "すごろくビンゴ");
    assert.deepEqual(await tab.locator(".casino-games.is-row .casino-game b").allInnerTexts(), ["ポーカー", "大富豪", "ブラックジャック", "ルーレット", "ダイスポーカー", "チンチロ"]);
    const row = await tab.locator(".casino-games.is-row").evaluate((r) => ({ scroll: r.scrollWidth > r.clientWidth, page: document.documentElement.scrollWidth <= innerWidth }));
    assert.deepEqual(row, { scroll: true, page: true }, "the games scroll sideways inside their row only");
    const bannerText = await tab.locator(".gacha-banner").innerText();
    assert.doesNotMatch(bannerText, /%|天井|チケット/, "no rates or tickets on the banner");

    // A guest cannot pull.
    await tab.locator(".gacha-banner").click();
    const screen = page.locator("dialog.gacha-screen[open]");
    await screen.waitFor();
    assert.match(await screen.locator(".gs-msg").innerText(), /ゲストでは引けません/);
    assert.equal(await screen.locator('.gs-ctl [data-n="1"]').isDisabled(), true);
    await screen.locator(".gs-close").click();

    // A signed-in player and a stand-in cloud.
    await page.evaluate(() => {
      myId = "gacha-a";
      localStorage.setItem("core_v4_study_points_gacha-a", JSON.stringify({ balance: 1500, revision: 1, publishedRevision: 1 }));
      const docs = (window.__docs = new Map());
      docs.set("users/gacha-a/learningPoints/main", { balance: 1500, revision: 1 });
      window.__lose = 0;
      window.__commits = 0;
      const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
      window.db = {};
      window.fbDoc = (_, ...parts) => parts.join("/");
      window.fbGetDoc = async (ref) => ({ exists: () => docs.has(ref), data: () => copy(docs.get(ref)) });
      window.fbRunTransaction = async (_, fn) => {
        const writes = [];
        const tx = {
          get: async (ref) => ({ exists: () => docs.has(ref), data: () => copy(docs.get(ref)) }),
          set: (ref, value, opts) => writes.push([ref, copy(value), !!opts?.merge]),
        };
        const out = await fn(tx);
        for (const [ref, value, merge] of writes) docs.set(ref, merge ? { ...(docs.get(ref) || {}), ...value } : value);
        window.__commits++;
        if (window.__lose > 0) {
          window.__lose--;
          throw Object.assign(new Error("network lost"), { code: "unavailable" });
        }
        return out;
      };
      window.StudyPoints = { ...window.StudyPoints, refresh: async () => {}, flush: async () => {} };
    });
    const wallet = () => page.evaluate(() => window.__docs.get("users/gacha-a/learningPoints/main"));
    const col = () => page.evaluate(() => window.__docs.get("users/gacha-a/collection/main"));

    // A 10-pull: 1000pt, ten results in a 2-wide grid, at least one UC or higher.
    const allowanceBefore = await page.evaluate(() => window.Casino.allowance());
    await tab.locator(".gacha-banner").click();
    await screen.waitFor();
    assert.match(await screen.locator(".gs-bal").innerText(), /1,500 pt/);
    await screen.locator('.gs-ctl [data-n="10"]').click();
    // (10.297) The cards turn over one by one first. (10.298) They no longer move on by
    // themselves: the card opens, then waits for a tap; a tap during the build-up opens it
    // at once. スキップ jumps to the grid.
    await screen.locator(".gs-progress").waitFor();
    assert.equal(await screen.locator(".gs-progress").innerText(), "1 / 10");
    await screen.locator(".gs-seq").waitFor();
    await page.waitForTimeout(1800); // longer than the old auto-advance ever took
    assert.equal(await screen.locator(".gs-progress").innerText(), "1 / 10", "no auto-advance");
    assert.equal(await screen.locator(".gs-seq.is-open").count(), 1, "the card opened and waits");
    await screen.locator(".gs-tap").click();
    assert.equal(await screen.locator(".gs-progress").innerText(), "2 / 10", "a tap moves to the next card");
    await screen.locator(".gs-tap").click(); // during the build-up: opens this card, stays on it
    assert.equal(await screen.locator(".gs-progress").innerText(), "2 / 10");
    assert.equal(await screen.locator(".gs-seq.is-open").count(), 1, "the tap opened the card");
    await screen.locator(".gs-tap").click();
    assert.equal(await screen.locator(".gs-progress").innerText(), "3 / 10");
    await screen.locator(".gs-skip").click();
    await screen.locator(".gs-grid .gs-flip").nth(9).waitFor();
    await screen.locator(".gs-after").waitFor();
    assert.equal(await screen.locator(".gs-grid .gs-flip.is-open").count(), 10);
    const rar = await screen.locator(".gs-grid .gs-flip").evaluateAll((n) => n.map((x) => x.dataset.rarity));
    assert.ok(rar.some((r) => r !== "C"), rar.join());
    const cols = await screen.locator(".gs-grid").evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length);
    assert.equal(cols, 2);
    const fits = await screen.locator(".gs-grid .gs-flip").nth(9).evaluate((c) => c.getBoundingClientRect().bottom <= document.querySelector(".gs-after").getBoundingClientRect().top + 1);
    assert.equal(fits, true, "the ten cards stay above the buttons");
    let w = await wallet();
    assert.equal(w.balance, 500);
    assert.equal(w.revision, 2);
    const day = Object.values(w.daily)[0];
    assert.deepEqual(day.gacha, { n: 10, p: -1000 }, "the points history has the gacha");
    let c = await col();
    assert.equal(Object.values(c.pulls).length, 1);
    assert.equal(Object.values(c.pulls)[0].ids.length, 10);
    const owned = Object.keys(c.items).length,
      dups = Object.values(c.pulls)[0].dup.filter(Boolean).length;
    assert.equal(owned + dups, 10, "new ones are owned, the rest are カケラ");
    assert.equal(Object.values(c.shards).reduce((a, b) => a + b, 0), dups);
    assert.equal(await page.evaluate(() => window.StudyPoints.balance()), 500, "this device has the new balance");
    // (10.301) The header balance follows at once, but a pull does not use up today's
    // betting allowance: 「賭け あと○pt」 stays as it was (only bets count against it).
    assert.equal(await page.locator("#headerStudyPoints").innerText(), "500pt", "the header balance fell with the pull");
    const staked = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_casino_staked_gacha-a") || "{}").days || {});
    assert.equal(Object.values(staked).reduce((a, b) => a + b, 0), 0, "the pull does not count against today's allowance");
    assert.equal(await page.evaluate(() => window.Casino.allowance()), allowanceBefore, "the betting allowance is unchanged by the pull");
    assert.equal(await page.locator("#headerBettable").innerText(), "賭け あと" + allowanceBefore.toLocaleString("ja-JP") + "pt", "the header's 賭け あと○pt is unchanged by the pull");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_collection_gacha-a")).revision), 1);

    // Too few points in the cloud (this device thinks there are more): refused, nothing taken.
    await page.evaluate(() => (window.__docs.get("users/gacha-a/learningPoints/main").balance = 50));
    await screen.getByRole("button", { name: "もう一度" }).click();
    await screen.locator('.gs-ctl [data-n="1"]').click();
    await screen.locator(".gs-msg", { hasText: "ポイントが足りません" }).waitFor();
    assert.equal((await wallet()).balance, 50);
    assert.equal(await page.evaluate(() => localStorage.getItem("aiglish_gacha_inflight_gacha-a")), null, "the next tap is a new pull");

    // The reply is lost after the pull went through: no second charge, the next tap shows that same pull.
    await page.evaluate(() => {
      window.__docs.get("users/gacha-a/learningPoints/main").balance = 400;
      window.__lose = 1;
    });
    await screen.locator('.gs-ctl [data-n="1"]').click();
    await screen.locator(".gs-msg", { hasText: "通信できませんでした" }).waitFor();
    assert.equal((await wallet()).balance, 300);
    const job = await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_gacha_inflight_gacha-a")));
    assert.equal(job.n, 1);
    await screen.locator('.gs-ctl [data-n="1"]').click();
    await screen.locator(".gs-skip").click();
    await screen.locator(".gs-after").waitFor();
    assert.equal((await wallet()).balance, 300, "charged once");
    c = await col();
    assert.equal(c.pulls[job.key].ids[0], await screen.locator(".gs-reveal .gs-flip").getAttribute("data-id"));
    assert.equal(await page.evaluate(() => localStorage.getItem("aiglish_gacha_inflight_gacha-a")), null);

    // A saved 10-pull that never reached the cloud, then the 1-pull button: only the 1-pull is charged.
    await page.evaluate(() => {
      localStorage.setItem("aiglish_gacha_inflight_gacha-a", JSON.stringify({ key: "gacha:lost", kind: "pull", n: 10, t: null, at: 1 }));
      window.__refreshed = 0;
      window.StudyPoints = { ...window.StudyPoints, refresh: async () => void window.__refreshed++ };
    });
    await screen.getByRole("button", { name: "もう一度" }).click();
    await screen.locator('.gs-ctl [data-n="1"]').click();
    await screen.locator(".gs-skip").click();
    await screen.locator(".gs-after").waitFor();
    assert.equal((await wallet()).balance, 200, "the old 10-pull is not charged");
    // A saved 10-pull that did go through (its reply was lost): the 1-pull button shows it and draws nothing.
    const went = await page.evaluate(() => {
      const d = window.__docs.get("users/gacha-a/collection/main"),
        key = Object.keys(d.pulls)[0];
      localStorage.setItem("aiglish_gacha_inflight_gacha-a", JSON.stringify({ key, kind: "pull", n: 10, t: null, at: 1 }));
      return d.pulls[key].ids;
    });
    const refreshedBefore = await page.evaluate(() => window.__refreshed);
    await screen.getByRole("button", { name: "もう一度" }).click();
    await screen.locator('.gs-ctl [data-n="1"]').click();
    await screen.locator(".gs-skip").click();
    await screen.locator(".gs-after").waitFor();
    assert.equal((await wallet()).balance, 200, "nothing new is drawn");
    assert.match(await screen.locator(".gs-msg").innerText(), /前に引いた回の結果です/);
    assert.deepEqual(await screen.locator(".gs-reveal .gs-flip").evaluateAll((n) => n.map((x) => x.dataset.id)), went);
    assert.ok((await page.evaluate(() => window.__refreshed)) > refreshedBefore, "this device reads its balance again");
    assert.equal(await page.evaluate(() => localStorage.getItem("aiglish_gacha_inflight_gacha-a")), null);
    await screen.locator(".gs-close").click();

    // A ticket: SR or higher, everything owned but one background → that background, no points. Its picture.
    await page.evaluate(() => {
      const cat = window.Gacha.catalog(),
        items = { ...window.__docs.get("users/gacha-a/collection/main").items };
      for (const id of cat.SR.all) if (id !== "bgs4") items[id] = { at: 1, ms: 0 };
      const d = window.__docs.get("users/gacha-a/collection/main");
      window.__docs.set("users/gacha-a/collection/main", { ...d, items, tickets: { C: 0, UC: 0, R: 0, SR: 1 } });
      localStorage.setItem("aiglish_collection_gacha-a", JSON.stringify({ ...d, items, tickets: { C: 0, UC: 0, R: 0, SR: 1 } }));
    });
    await tab.locator(".gacha-banner").click();
    await screen.getByRole("button", { name: "カケラとチケット" }).click();
    await screen.getByRole("button", { name: /SR以上のチケットを使う（1枚）/ }).click();
    await screen.locator(".gs-rays.is-sr").waitFor(); // an SR builds up with rays behind the card (10.295)
    await screen.locator(".gs-skip").click();
    await screen.locator(".gs-after").waitFor();
    assert.equal(await screen.locator(".gs-reveal .gs-flip").getAttribute("data-id"), "bgs4");
    assert.equal((await wallet()).balance, 200, "a ticket costs no points");
    c = await col();
    assert.equal(c.tickets.SR, 0);
    assert.ok(c.items.bgs4);
    await screen.locator(".gs-reveal .gs-flip").click();
    await screen.locator(".gs-pv .ga-bg").waitFor();
    assert.match(await screen.locator(".gs-pv .ga-bg").evaluate((b) => b.style.background), /svg/);
    await screen.locator(".gs-pv").getByRole("button", { name: "とじる" }).click();
    // No ticket left: nothing more to use.
    await screen.getByRole("button", { name: "もう一度" }).click();
    await screen.getByRole("button", { name: "カケラとチケット" }).click();
    assert.match(await screen.locator(".gs-box").innerText(), /まだありません/);
    await screen.locator(".gs-close").click();

    // Not while a poker hand is open.
    await page.evaluate(() => (window.Poker = { ...window.Poker, _session: () => ({ room: "x" }) }));
    await tab.locator(".gacha-banner").click();
    await screen.locator('.gs-ctl [data-n="1"]').click();
    await screen.locator(".gs-msg", { hasText: "ポーカーの勝負が終わってから" }).waitFor();
    assert.equal((await wallet()).balance, 200);
    await page.screenshot({ path: "/tmp/gacha-screen.png" });
    await screen.locator(".gs-close").click();
    await page.evaluate(() => (window.Poker = { ...window.Poker, _session: () => null }));

    // A short screen (a phone on its side): the ten results scroll above the buttons.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => {
      window.__docs.get("users/gacha-a/learningPoints/main").balance = 1000;
      localStorage.setItem("core_v4_study_points_gacha-a", JSON.stringify({ balance: 1000, revision: 9, publishedRevision: 9 }));
    });
    await tab.locator(".gacha-banner").click();
    await screen.locator('.gs-ctl [data-n="10"]').click();
    await screen.locator(".gs-skip").click();
    await screen.locator(".gs-after").waitFor();
    const short = await screen.locator(".gs-grid").evaluate((g) => ({ scrolls: g.scrollHeight > g.clientHeight + 1, above: g.getBoundingClientRect().bottom <= document.querySelector(".gs-after").getBoundingClientRect().top + 1 }));
    assert.deepEqual(short, { scrolls: true, above: true });
    await screen.locator(".gs-grid .gs-flip").nth(9).scrollIntoViewIfNeeded();
    assert.equal(await screen.locator(".gs-grid .gs-flip").nth(9).isVisible(), true);
    await screen.locator(".gs-close").click();
    assert.deepEqual(errors, []);
    console.log("PASS: ガチャ — casino layout, 10-pull in one transaction with history, short balance refused, a lost reply charged once, an old unsent pull never charged in place of the button pressed, a ticket for the one unowned item with its picture, not during poker or as a guest");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
