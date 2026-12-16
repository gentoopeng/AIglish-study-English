// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/splash-card-large.smoke.cjs
// (10.316) A large card background (星空, about 66KB) on the startup splash too. Values of 64KB and more went only to
// IndexedDB (app-storage.js). The splash reads before that storage has opened (on a phone it has not yet), so it
// showed the app background.
// A copy written before (only in IndexedDB) is written again once.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      document.addEventListener("DOMContentLoaded", () => {
        window.__splashBg = document.querySelector("#appSplash .splash-bg")?.style.background || "";
      });
    });
    await page.goto("http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.Gacha && window.GachaArt);
    const bigCss = await page.evaluate(() => window.GachaArt.item("bgr0").css),
      size = bigCss.length;
    assert.ok(size >= 65536, "a background over the 64KB line");
    // An old copy (before 10.316: no v) is written again, even with the same background.
    await page.evaluate(async () => {
      myId = "big-u";
      localStorage.setItem("aiglish_splash_card", JSON.stringify({ uid: "big-u", bg: "bgr0", css: window.GachaArt.item("bgr0").css, anim: "" }));
      window.Gacha.keep({ ...window.Gacha.mine("big-u"), equipped: { front: null, back: null, bg: "bgr0", fx: null } }, "big-u");
      localStorage.setItem("core_v4_userId", "big-u");
      await window.AppStorage.flush();
    });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_splash_card")).v), 2);
    // In the browser's own storage (what the splash reads before the app's storage has opened; on a phone it is not open
    // yet then). A same-origin blank frame sees that storage without app-storage.js.
    const native = await page.evaluate(async () => {
      const f = document.createElement("iframe");
      document.body.append(f);
      await new Promise((r) => setTimeout(r, 100));
      const v = f.contentWindow.localStorage.getItem("aiglish_splash_card");
      f.remove();
      return v && JSON.parse(v).bg;
    });
    assert.equal(native, "bgr0");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => typeof window.__splashBg === "string");
    assert.match(await page.evaluate(() => window.__splashBg), /svg/, "the 星空 background is on the splash");
    // (Codex, PR #677) Upgrading: an old copy only in IndexedDB (as before 10.316), nothing opened. The start moves it to
    // the browser's storage by itself, so the next splash has it.
    const nativeBg = () =>
      page.evaluate(async () => {
        const f = document.createElement("iframe");
        document.body.append(f);
        await new Promise((r) => setTimeout(r, 100));
        const v = f.contentWindow.localStorage.getItem("aiglish_splash_card");
        f.remove();
        return v && JSON.parse(v);
      });
    await page.evaluate(async (css) => {
      const value = JSON.stringify({ uid: "big-u", bg: "bgr0", css, anim: "" });
      const db = await new Promise((r, j) => { const q = indexedDB.open("aiglish-local-values", 1); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
      await new Promise((r, j) => { const tx = db.transaction("values", "readwrite"); tx.objectStore("values").put(value, "aiglish_splash_card"); tx.oncomplete = r; tx.onerror = () => j(tx.error); });
      db.close();
      const f = document.createElement("iframe");
      document.body.append(f);
      await new Promise((r) => setTimeout(r, 100));
      f.contentWindow.localStorage.removeItem("aiglish_splash_card");
      f.remove();
    }, bigCss);
    assert.equal(await nativeBg(), null);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !!window.Gacha);
    assert.deepEqual(await nativeBg().then((v) => v && [v.v, v.bg]), [2, "bgr0"]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => typeof window.__splashBg === "string");
    assert.match(await page.evaluate(() => window.__splashBg), /svg/, "after the upgrade start, the splash has it");
    // (10.320) The id is kept too; with only the id (the CSS did not fit in a nearly full storage), the splash loads
    // gacha-art.js and paints the background from it.
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("aiglish_splash_card_id"))), { uid: "big-u", bg: "bgr0" });
    await page.evaluate(() => localStorage.removeItem("aiglish_splash_card"));
    await page.evaluate(() => window.AppStorage.flush());
    assert.equal(await nativeBg(), null);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelector("#appSplash .splash-bg.splash-card-bg"), null, { timeout: 10000 });
    assert.match(await page.evaluate(() => document.querySelector("#appSplash .splash-bg").style.background), /svg/);
    // (Codex, PR #681) Old CSS left behind with a newer id (the new CSS did not fit): the id wins.
    await page.evaluate((css) => {
      localStorage.setItem("aiglish_splash_card", JSON.stringify({ v: 2, uid: "big-u", bg: "bgu0", css: "linear-gradient(rgb(1, 2, 3), rgb(4, 5, 6))" }));
      localStorage.setItem("aiglish_splash_card_id", JSON.stringify({ uid: "big-u", bg: "bgr0" }));
    }, bigCss);
    await page.evaluate(() => window.AppStorage.flush());
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => /svg/.test(document.querySelector("#appSplash .splash-bg.splash-card-bg")?.style.background || ""), null, { timeout: 10000 });
    assert.doesNotMatch(await page.evaluate(() => document.querySelector("#appSplash .splash-bg").style.background), /rgb\(1, 2, 3\)/);
    console.log("PASS: a large card background reaches the startup splash (an old copy is moved at the next start; from the id alone too)");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
