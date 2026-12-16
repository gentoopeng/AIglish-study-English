// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/bag.smoke.cjs
// カバン (10.290): from the menu; a guest is told to log in. With a collection in a stand-in cloud: what is owned
// by tab, wearing a front and back word (written with the public card), a set (セット完成 and its effect on the
// card), a background (painted on the card) and taking it off; something not owned cannot be worn; title words
// grow only while the study timer runs (sent as an increment, the public card gets the new level); the status
// card shows what is worn.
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
    await page.clock.install();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(base);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.Bag);

    // From the menu; a guest cannot use it.
    await page.locator(".menu-trigger").click();
    await page.locator("#bagMenuButton").click();
    const bag = page.locator("dialog.bag-screen[open]");
    await bag.waitFor();
    assert.match(await bag.locator(".bag-msg").innerText(), /ゲストでは使えません/);
    await bag.locator(".bag-close").click();

    // A signed-in player with a few things, and a stand-in cloud.
    await page.evaluate(() => {
      myId = "bag-a";
      const docs = (window.__docs = new Map());
      const items = { tfu4: { at: 1, ms: 590000 }, tbu4: { at: 1, ms: 0 }, tfc0: { at: 1, ms: 0 }, bgr0: { at: 1, ms: 0 }, fxr1: { at: 1, ms: 0 } };
      docs.set("users/bag-a/collection/main", { v: 1, items, shards: {}, tickets: {}, equipped: {}, pulls: {}, revision: 1 });
      const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
      const merge = (a, b) => {
        const out = { ...(a || {}) };
        for (const [k, v] of Object.entries(b)) {
          if (v && typeof v === "object" && "__inc" in v) out[k] = (Number(out[k]) || 0) + v.__inc;
          else if (v && typeof v === "object" && !Array.isArray(v)) out[k] = merge(out[k], v);
          else out[k] = v;
        }
        return out;
      };
      window.__sets = 0;
      window.db = {};
      window.fbDoc = (_, ...parts) => parts.join("/");
      window.fbIncrement = (n) => ({ __inc: n });
      window.fbGetDoc = async (ref) => ({ exists: () => docs.has(ref), data: () => copy(docs.get(ref)) });
      window.__setRefs = [];
      window.fbSetDoc = async (ref, value, opts) => {
        if (ref === "users/bag-a/collection/main") window.__sets++;
        window.__setRefs.push(ref);
        docs.set(ref, opts?.merge ? merge(docs.get(ref), value) : value);
      };
      window.fbRunTransaction = async (_, fn) => {
        const writes = [];
        const out = await fn({ get: async (ref) => ({ exists: () => docs.has(ref), data: () => copy(docs.get(ref)) }), set: (ref, value, opts) => writes.push([ref, copy(value), !!opts?.merge]) });
        for (const [ref, value, m] of writes) docs.set(ref, m ? merge(docs.get(ref), value) : value);
        return out;
      };
    });
    const doc = (ref) => page.evaluate((r) => window.__docs.get(r), ref);
    await page.evaluate(() => window.Bag.open());
    await bag.waitFor();
    // (10.324) The title tab shows one side at a time (前の言葉 first), as slim rows, with a search and a sort.
    await bag.locator(".bag-tlist .bag-trow").nth(1).waitFor();
    const total = await page.evaluate(() => Object.values(window.Gacha.catalog()).reduce((s, r) => s + r.all.length, 0));
    assert.equal(await bag.locator(".bag-count").innerText(), "集めた数 5 / " + total);
    assert.deepEqual(await bag.locator(".bag-side button").allInnerTexts(), ["前の言葉 2", "後ろの言葉 1"]);
    const words = await bag.locator(".bag-tlist .bag-word").allInnerTexts();
    assert.equal(words.length, 2, "only the front words on 前の言葉");
    const front = await page.evaluate(() => window.Gacha.describe("tfu4").name),
      back = await page.evaluate(() => window.Gacha.describe("tbu4").name),
      plain = await page.evaluate(() => window.Gacha.describe("tfc0").name);
    assert.equal(words[0], front, "the higher rarity first");
    // The search keeps only the matching words; the level sort puts the grown word first.
    await bag.locator(".bag-search").fill(plain);
    assert.deepEqual(await bag.locator(".bag-tlist .bag-word").allInnerTexts(), [plain]);
    await bag.locator(".bag-search").fill("存在しない言葉");
    assert.match(await bag.locator(".bag-tlist").innerText(), /見つかりません/);
    await bag.locator(".bag-search").fill("");
    await bag.locator(".bag-sort").selectOption("lv");
    assert.equal((await bag.locator(".bag-tlist .bag-word").allInnerTexts())[0], front, "Lv first (590000 ms on tfu4)");
    await bag.locator(".bag-sort").selectOption("rar");

    // Wearing the front and back words of the same set. What is worn comes first, marked つけている.
    await bag.locator('.bag-item[data-id="tfc0"]').click();
    await page.waitForFunction(() => window.__docs.get("users/bag-a/collection/main").equipped.front === "tfc0");
    assert.equal((await bag.locator(".bag-tlist .bag-word").allInnerTexts())[0], plain, "the worn word first");
    assert.match(await bag.locator('.bag-item[data-id="tfc0"]').innerText(), /つけている/);
    await bag.locator('.bag-item[data-id="tfu4"]').click();
    await page.waitForFunction(() => window.__docs.get("users/bag-a/collection/main").equipped.front === "tfu4");
    await bag.locator('.bag-side button[data-bag-side="back"]').click();
    await bag.locator('.bag-item[data-id="tbu4"]').click();
    await bag.locator(".bag-set", { hasText: "セット完成　波紋" }).waitFor();
    // (10.310) The moment the set is made: 「セット完成」 with the effect's name, and the card glows.
    await page.locator(".set-burst", { hasText: "セット完成" }).waitFor({ state: "attached" });
    assert.match(await page.locator(".set-burst").innerText(), /波紋（UC）/);
    assert.equal(await bag.locator(".bag-preview .pc-card.is-set.is-set-uc").count(), 1);
    // (10.315) The preview is the full card: Tangon and his word sit below the numbers, not over them.
    assert.ok(await bag.locator(".bag-preview .pc-card").evaluate((c) => c.querySelector(".pc-foot").getBoundingClientRect().top >= c.querySelector(".pc-stats").getBoundingClientRect().bottom - 1 && c.getBoundingClientRect().height >= 300));
    assert.ok(await bag.locator(".bag-preview .ga-fx .ga-ring").count() >= 3, "rings spreading out");
    // (Codex, PR #671) With 画面の動き：なし the moment is not shown (the card still glows).
    await page.clock.runFor(3000);
    await page.evaluate(() => document.documentElement.setAttribute("data-motion", "off"));
    await bag.locator('.bag-item[data-id="tbu4"]').click();
    await page.waitForFunction(() => !window.__docs.get("users/bag-a/collection/main").equipped.back);
    await bag.locator('.bag-item[data-id="tbu4"]').click();
    await page.waitForFunction(() => window.__docs.get("users/bag-a/collection/main").equipped.back === "tbu4");
    await bag.locator(".bag-preview .pc-card.is-set").waitFor();
    assert.equal(await page.locator(".set-burst").count(), 0, "no burst with motion off");
    await page.evaluate(() => document.documentElement.setAttribute("data-motion", "full"));
    // (10.311) The set is recorded, and the 図鑑 shows it: every word (owned in colour, the rest ？？？), front and back
    // words in separate lists, the sets made, ✦ on their words.
    assert.ok((await doc("users/bag-a/collection/main")).sets.u4 > 0, "the set is recorded");
    await bag.getByRole("tab", { name: "図鑑" }).click();
    await bag.locator(".bag-book").waitFor();
    assert.equal(await bag.locator(".bag-count").innerText(), "称号 3 / 996　セット 1 / 498");
    assert.equal(await bag.locator(".book-set-row").count(), 1);
    assert.match(await bag.locator(".book-set-row").innerText(), new RegExp(front + back + "[\\s\\S]*波紋"));
    await bag.locator(".book-chip", { hasText: /^UC$/ }).click();
    const cols = await bag.locator(".book-col h3").allInnerTexts();
    assert.deepEqual(cols, ["前の言葉　1 / 150", "後ろの言葉　1 / 150"]);
    assert.equal(await bag.locator(".book-col .book-word.is-set").count(), 2, "✦ on both words of the set");
    assert.equal(await bag.locator(".book-col .book-word.is-missing").count(), 298);
    await bag.getByRole("tab", { name: "称号" }).click();
    let card = (await doc("users/bag-a")).profileCardV1;
    assert.deepEqual(card.title, [{ id: "tfu4", lv: 0 }, { id: "tbu4", lv: 0 }]);
    assert.equal(card.set, "UC");
    assert.equal(card.n, 5);
    assert.equal(await bag.locator('.bag-item[data-id="tbu4"]').getAttribute("aria-pressed"), "true", "the side chosen stays");
    await bag.locator('.bag-side button[data-bag-side="front"]').click();
    assert.equal(await bag.locator('.bag-item[data-id="tfu4"]').getAttribute("aria-pressed"), "true");
    assert.equal(await bag.locator(".bag-preview .pc-title").textContent(), front + back);
    await bag.locator(".bag-preview .pc-setmark").waitFor();
    assert.ok(await bag.locator(".bag-preview .ga-fx .ga-glow").count(), "the set effect on the card");

    // A background, then off again.
    await bag.getByRole("tab", { name: "背景" }).click();
    assert.equal(await bag.locator(".bag-grid.is-bg .bag-item").count(), 1);
    await bag.locator('.bag-item[data-id="bgr0"]').click();
    await page.waitForFunction(() => window.__docs.get("users/bag-a").profileCardV1.bg === "bgr0");
    await bag.locator(".bag-preview .pc-card.has-bg").waitFor();
    assert.match(await bag.locator(".bag-preview .ga-bg").evaluate((b) => b.style.background), /svg/);
    // (10.313) The startup splash keeps the worn background for this account; taking it off forgets it.
    assert.deepEqual(await page.evaluate(() => { const c = JSON.parse(localStorage.getItem("aiglish_splash_card")); return [c.uid, c.bg, c.css === window.GachaArt.item("bgr0").css]; }), ["bag-a", "bgr0", true]);
    await bag.locator('.bag-item[data-id="bgr0"]').click();
    await page.waitForFunction(() => window.__docs.get("users/bag-a").profileCardV1.bg === null);
    await page.waitForFunction(() => !localStorage.getItem("aiglish_splash_card"));
    await bag.getByRole("tab", { name: "エフェクト" }).click();
    assert.equal(await bag.locator(".bag-grid.is-fx .bag-item").count(), 1);
    // Not owned: refused.
    const refused = await page.evaluate(() => window.Bag.wear("front", "tfs0").then(() => "worn", (e) => e.message));
    assert.match(refused, /まだ持っていない/);
    await bag.screenshot({ path: "/tmp/bag.png" });
    await bag.locator(".bag-close").click();

    // Time worn grows the words only while the study timer runs: 3 minutes take the front word past 10 minutes.
    const setsBefore = await page.evaluate(() => window.__sets);
    await page.clock.runFor(200000);
    assert.equal(await page.evaluate(() => window.__sets), setsBefore, "nothing while the timer is not running");
    await page.evaluate(() => (window.StudyTime = { ...window.StudyTime, active: () => true }));
    await page.clock.runFor(200000);
    await page.waitForFunction(() => window.__docs.get("users/bag-a/collection/main").items.tfu4.ms >= 590000 + 180000);
    const after = (await doc("users/bag-a/collection/main")).items;
    assert.equal(after.tfu4.ms - 590000, after.tbu4.ms, "both worn words get the same time");
    assert.ok(after.tbu4.ms <= 200000, "no more than the time that passed");
    assert.equal(after.tfc0.ms, 0, "not the word that is not worn");
    await page.waitForFunction(() => window.__docs.get("users/bag-a").profileCardV1.title[0].lv === 1);

    // (Codex #651) A change of title while the time cannot be sent waits (the time is kept, not given to the new word).
    await page.evaluate(() => (window.StudyTime = { ...window.StudyTime, active: () => true }));
    await page.clock.runFor(60000);
    const keptBefore = await page.evaluate(() => window.Bag._pending());
    assert.ok(keptBefore >= 30000);
    const realSet = await page.evaluate(() => {
      window.__realSet = window.fbSetDoc;
      window.fbSetDoc = async () => {
        throw Object.assign(new Error("offline"), { code: "unavailable" });
      };
    });
    const msg = await page.evaluate(() => window.Bag.wear("front", "tfc0").then(() => "worn", (e) => e.message));
    assert.match(msg, /通信できませんでした/);
    assert.ok((await page.evaluate(() => window.Bag._pending())) >= keptBefore, "the time is kept");
    assert.equal((await doc("users/bag-a/collection/main")).equipped.front, "tfu4", "the title did not change");
    await page.evaluate(() => (window.fbSetDoc = window.__realSet));
    await page.evaluate(() => window.Bag.sendTime());

    // Time not sent yet stays with its account: after switching, the other account's words get none of it.
    await page.clock.runFor(150000);
    assert.ok((await page.evaluate(() => window.Bag._pending())) >= 100000);
    await page.evaluate(() => {
      window.__docs.set("users/bag-b/collection/main", { v: 1, items: { tfu4: { at: 1, ms: 0 }, tbu4: { at: 1, ms: 0 } }, shards: {}, tickets: {}, equipped: { front: "tfu4", back: "tbu4" }, pulls: {}, revision: 1 });
      localStorage.setItem("aiglish_collection_bag-b", JSON.stringify(window.__docs.get("users/bag-b/collection/main")));
      myId = "bag-b";
    });
    await page.evaluate(() => window.Bag.sendTime());
    assert.equal((await doc("users/bag-b/collection/main")).items.tfu4.ms, 0, "account A's time is not given to B");
    assert.equal(await page.evaluate(() => window.Bag._pending()), 0);
    await page.evaluate(() => (myId = "bag-a"));

    // Another player's card from the cloud is checked: the set comes from the words, unknown words and a bad
    // count are dropped, levels stay 0-5.
    const forged = await page.evaluate(() => window.Bag.look({ title: [{ id: "tbu5", lv: 99 }, { id: "tfu4", lv: 2 }], set: "SR", bg: "bgx1", fx: "fxs2", n: -5 }));
    assert.deepEqual(forged.title.map((t) => [t.rarity, t.level]), [["UC", 2], ["UC", 5]], "front first, levels kept in 0-5");
    assert.equal(forged.set, null, "not a set: these words do not belong together");
    assert.equal(forged.bg, null);
    assert.equal(forged.fx, "fxs2");
    assert.equal(forged.collection, null);
    const odd = await page.evaluate(() => window.Bag.look({ title: [{ id: "tfs9999" }, null], n: 1e9 }));
    assert.equal(odd.title, null);
    assert.equal(odd.collection, total);
    const real = await page.evaluate(() => window.Bag.look({ title: [{ id: "tfu4", lv: 1 }, { id: "tbu4", lv: 0 }], set: null, n: 3 }));
    assert.equal(real.set, "UC", "a real set is found even when the card does not say so");

    // (10.308) Another device: worn on the first device, this one's copy knows nothing. When the study timer runs, it
    // reads the collection once and the worn words grow here too (and show their levels from the cloud).
    await page.evaluate(() => {
      const cloud = window.__docs.get("users/bag-a/collection/main");
      window.__docs.set("users/bag-c/collection/main", { ...JSON.parse(JSON.stringify(cloud)), items: { tfu4: { at: 1, ms: 3600000 }, tbu4: { at: 1, ms: 3600000 } }, equipped: { front: "tfu4", back: "tbu4", bg: null, fx: null } });
      localStorage.removeItem("aiglish_collection_bag-c");
      myId = "bag-c";
      window.__reads = 0;
      const get = window.fbGetDoc;
      window.fbGetDoc = (ref) => (ref === "users/bag-c/collection/main" && window.__reads++, get(ref));
    });
    assert.equal(await page.evaluate(() => window.Bag.mine().title), null, "nothing worn known here yet");
    await page.clock.runFor(200000);
    await page.clock.runFor(200000);
    await page.waitForFunction(() => window.__docs.get("users/bag-c/collection/main").items.tfu4.ms > 3600000);
    assert.equal(await page.evaluate(() => window.__reads), 1, "read once");
    assert.deepEqual(await page.evaluate(() => window.Bag.mine().title.map((t) => t.level)), [2, 2], "the cloud's levels are shown here");
    await page.evaluate(() => (myId = "bag-a"));

    // (10.309) In the app every write to a player's own data is cleaned first (__sanitizeForFirestore): Firestore's own
    // values (an increment) must come through untouched, not rebuilt as a map (a word's time was then read as 0).
    const kept = await page.evaluate(() => {
      class NumericIncrementFieldValueImpl {
        constructor(n) {
          this._methodName = "FieldValue.increment";
          this.Pa = n;
        }
      }
      const inc = new NumericIncrementFieldValueImpl(180000);
      const out = window.__sanitizeForFirestore({ items: { tfc0: { ms: inc } }, at: 1 });
      return out.items.tfc0.ms === inc && out.at === 1;
    });
    assert.equal(kept, true, "an increment comes through the cleaning as it is");
    // A time already written as a map is written back as its number when the collection is read.
    await page.evaluate(() => {
      const d = window.__docs.get("users/bag-a/collection/main");
      d.items.tfc0 = { at: 1, ms: { _methodName: "FieldValue.increment", Pa: 180000 } };
      localStorage.removeItem("aiglish_collection_bag-d");
      window.__docs.set("users/bag-d/collection/main", JSON.parse(JSON.stringify(d)));
      myId = "bag-d";
    });
    await page.evaluate(() => window.Gacha.load());
    assert.equal((await doc("users/bag-d/collection/main")).items.tfc0.ms, 180000, "the cloud has the number again");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_collection_bag-d")).items.tfc0.ms), 180000);
    await page.evaluate(() => (myId = "bag-a"));

    // The status card shows what is worn.
    await page.evaluate(() => window.switchTab("status"));
    await page.locator("#statusBoard .pc-title").waitFor();
    await page.waitForFunction((t) => document.querySelector("#statusBoard .pc-title")?.textContent === t, front + back);
    assert.equal(await page.locator("#statusBoard .pc-title").getAttribute("class").then((c) => /pc-lv0/.test(c)), true, "the frame follows the lower word");
    assert.equal(await page.locator("#statusBoard .pc-setmark").count(), 1);
    assert.deepEqual(errors, []);
    console.log("PASS: カバン — from the menu, guests told to log in, owned items by tab, wearing a set (セット完成 on the card and the public card), a background and off, not-owned refused, levels only while studying (increments, public card updated), the status card shows it");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
