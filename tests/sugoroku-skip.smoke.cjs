// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/sugoroku-skip.smoke.cjs
// すごろくビンゴ (10.263): スキップ pressed while the ＋ reel is turning ends it at once (before, only the later parts of
// the roll went quickly), and the roll pays what it would have.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const base = process.env.APP_URL || "http://127.0.0.1:8000";
const SAVE = "aiglish_sugoroku_GUEST-000_practice";
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 740 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      localStorage.setItem("aiglish_sound_settings", JSON.stringify({ enabled: false }));
    });
    // (full motion: the button is not offered with reduced motion, where nothing is slow)
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(base);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true);
    await page.locator("#nav-casino").click();
    const tab = page.locator("#view-casino.active"),
      screen = page.locator("dialog.casino-screen.is-sugoroku[open]");
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    await page.getByRole("button", { name: "すごろくビンゴを閉じる" }).click();
    // Just before the first ＋ square of the first layout.
    await page.evaluate((name) => {
      const S = window.SugorokuModel,
        s = JSON.parse(localStorage.getItem(name) || "null") || S.newState();
      Object.assign(s, { pos: S.RULES.board.indexOf("B") - 1, layout: undefined, pending: null, bonus: [], items: [] });
      localStorage.setItem(name, JSON.stringify(s));
    }, SAVE);
    await tab.locator(".casino-game.mode-sugoroku").click();
    await screen.locator(".sg-card").first().waitFor();
    assert.equal(await screen.locator(".sg-skip").isVisible(), false, "no スキップ before a roll");
    // The die 1, the reel's draw 660,970 (+331; 10.270: blue from +200).
    await page.evaluate(() => {
      const real = crypto.getRandomValues.bind(crypto),
        queue = [0, 660970];
      crypto.getRandomValues = (a) => (queue.length && new Error().stack.includes("sugoroku-model.js") ? ((a[0] = queue.shift()), a) : real(a));
    });
    const before = JSON.parse(await page.evaluate((name) => localStorage.getItem(name), SAVE));
    await screen.locator("[data-sg-roll]").click();
    await page.locator(".sg-layer.is-reel:not([hidden])").waitFor({ timeout: 8000 });
    const t0 = Date.now();
    await screen.locator(".sg-skip").click();
    await page.waitForFunction(() => document.querySelector(".sg-layer").hidden && !document.querySelector(".cs-body.is-spinning"), null, { timeout: 8000 });
    const took = Date.now() - t0;
    assert.ok(took < 1200, "the reel ended at once: " + took + "ms (about 3,500 in full)");
    const after = JSON.parse(await page.evaluate((name) => localStorage.getItem(name), SAVE));
    assert.equal(after.won - before.won, 331, "paid as without the skip");
    assert.equal(await screen.locator(".sg-skip").isVisible(), false, "gone after the roll");
    // The next roll is in full again.
    assert.equal(await screen.locator(".sg-body").evaluate((b) => b.classList.contains("is-skip")), true);
    await page.evaluate(() => {
      const real = crypto.getRandomValues.bind(crypto),
        queue = [0, 0];
      crypto.getRandomValues = (a) => (queue.length && new Error().stack.includes("sugoroku-model.js") ? ((a[0] = queue.shift()), a) : real(a));
    });
    await screen.locator("[data-sg-roll]").click();
    await page.waitForFunction(() => !document.querySelector(".sg-body").classList.contains("is-skip"), null, { timeout: 3000 });
    assert.deepEqual(errors, []);
    console.log("PASS: スキップ ends the reel that is turning at once, pays the same, and the next roll plays in full");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
