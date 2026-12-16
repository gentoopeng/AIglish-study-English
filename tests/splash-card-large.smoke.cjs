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
    const size = await page.evaluate(() => window.GachaArt.item("bgr0").css.length);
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
    console.log("PASS: a large card background reaches the startup splash");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
