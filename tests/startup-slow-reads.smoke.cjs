// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/startup-slow-reads.smoke.cjs
// (10.326) A signed-in start whose cloud reads never answer (as happens on a phone): the deleted-books list and the
// reset check. The start waited for them and stayed at 88% for good; now each waits at most 5 / 4 seconds and the app opens.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem("b3_tutorial_done", "1");
      localStorage.setItem("core_v4_userId", "slow-u");
      localStorage.setItem("core_v4_userName", "slow");
      window.__asked = [];
      const never = () => new Promise(() => {});
      // A stand-in cloud: the account is there; the two reads the start waits for never answer.
      const fixed = {
        db: {},
        fbDoc: (_, ...p) => p.join("/"),
        fbCollection: (_, ...p) => p.join("/"),
        fbSetDoc: async () => {},
        fbGetDocs: (ref) => (window.__asked.push("docs:" + ref), never()),
        fbGetDoc: (ref) => (window.__asked.push("doc:" + ref), ref === "shared/app_settings" ? never() : Promise.resolve({ exists: () => ref === "users/slow-u", data: () => ({ playerName: "slow" }) })),
      };
      fixed.fbGetDocFromServer = fixed.fbGetDoc;
      for (const [k, v] of Object.entries(fixed)) Object.defineProperty(window, k, { get: () => v, set() {}, configurable: true });
    });
    const started = Date.now();
    await page.goto("http://127.0.0.1:8000");
    await page.waitForFunction(() => document.getElementById("auth-gate-screen")?.style.display === "none", null, { timeout: 25000 });
    const took = Date.now() - started;
    const asked = await page.evaluate(() => window.__asked);
    assert.ok(asked.includes("docs:users/slow-u/libraryDeletions") && asked.includes("doc:shared/app_settings"), "both reads were asked");
    assert.ok(took < 20000, "the app opened (" + took + " ms)");
    console.log("PASS: a signed-in start opens although two cloud reads never answer (" + Math.round(took / 1000) + " s)");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
