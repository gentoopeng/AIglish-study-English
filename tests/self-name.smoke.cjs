// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/self-name.smoke.cjs
// 自分の名前はどこでも最新 (10.257): the cloud and the lists can still have an old name; this player's own row shows the
// name this device has now — the menu, the status card, the user list (scan), the rankings' rows, the profile cache,
// a group chat message and a group's member list. Other players keep their own names.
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
    await page.goto("http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.SelfIdentity);
    const r = await page.evaluate(async () => {
      myId = "self-a";
      myName = "古い名前";
      localStorage.setItem("core_v4_profile_customization_self-a", JSON.stringify({ nickname: "新しい名前", nameColor: "#ff8800", updatedAt: Date.now() }));
      window.applyProfileToUi();
      const old = { playerName: "古い名前", name: "古い名前", avatar: "", profileCustomizationJson: JSON.stringify({ nickname: "古い名前", updatedAt: 1 }), lastActiveAt: new Date().toISOString() };
      // The user list read from the cloud (scan).
      window.db = {};
      window.fbCollection = () => "users";
      window.fbGetDocs = async () => ({ docs: [{ id: "self-a", data: () => old }, { id: "other", data: () => ({ playerName: "ほかの人" }) }] });
      const seen = {};
      await window.UserDirectory.scan((id, data) => (seen[id] = data.playerName));
      const patched = window.SelfIdentity.patch("self-a", old);
      const cache = await window.ProfileIdentityCache.get("self-a");
      return {
        myName,
        menu: document.getElementById("sideOptPlayerName").textContent,
        seen,
        patchedName: patched.playerName,
        patchedColor: JSON.parse(patched.profileCustomizationJson).nameColor,
        other: window.SelfIdentity.patch("other", { playerName: "ほかの人" }).playerName,
        cache: cache.name,
        member: window.SelfIdentity.name("self-a", "古い名前"),
        memberOther: window.SelfIdentity.name("other", "ほかの人"),
      };
    });
    assert.deepEqual(r, { myName: "新しい名前", menu: "新しい名前", seen: { "self-a": "新しい名前", other: "ほかの人" }, patchedName: "新しい名前", patchedColor: "#ff8800", other: "ほかの人", cache: "新しい名前", member: "新しい名前", memberOther: "ほかの人" });
    // The status card follows.
    await page.evaluate(() => window.switchTab("status"));
    await page.waitForFunction(() => document.querySelector("#statusBoard .sb-name")?.textContent === "新しい名前", null, { timeout: 8000 });
    assert.deepEqual(errors, []);
    console.log("self-name smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
