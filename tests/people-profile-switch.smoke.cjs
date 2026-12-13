const { chromium, webkit } = require("playwright"),
  assert = require("node:assert/strict");
// (10.300) Another player's profile: while their document loads it shows their own name
// with 読み込み中… (never a card of zeroes, never the person before); a failed or missing
// read leaves their name and a note; switching people always switches the card, and a
// slow read for the person before never lands on the person now shown.
(async () => {
  const browser = await (process.env.BROWSER === "webkit" ? webkit : chromium).launch(process.env.BROWSER === "webkit" ? {executablePath: process.env.WEBKIT_EXECUTABLE_PATH} : {executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"]});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (route) => route.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto("http://127.0.0.1:8000", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.People);
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.evaluate(() => {
      window.__gcLoginShown = true;
      myId = "switch-self";
      myFriendList = [];
      window.db = {};
      window.__mode = {}; // id -> "slow" | "fail" | "missing"
      const docs = {
        "switch-a": { playerName: "エーさん", lastActiveAt: Date.now() - 1000, studyPoints: 1111 },
        "switch-b": { playerName: "ビーさん", lastActiveAt: Date.now() - 2000, studyPoints: 2222 },
      };
      window.fbDoc = (_, ...path) => path.join("/");
      window.fbGetDoc = async (ref) => {
        const id = ref.replace("users/", ""),
          mode = window.__mode[id];
        if (mode === "slow") await new Promise((r) => setTimeout(r, 1500));
        if (mode === "fail") throw new Error("quota");
        if (mode === "missing") return { exists: () => false };
        const d = docs[id];
        return d ? { exists: () => true, data: () => ({ ...d }) } : { exists: () => false };
      };
      window.fbCollection = (_, ...path) => path.join("/");
      window.fbGetDocs = async () => ({
        forEach: (fn) =>
          Object.entries(docs).forEach(([id, data]) => fn({ id, data: () => ({ ...data }) })),
      });
    });
    await page.locator("#nav-community").click();
    await page.getByRole("button", { name: "エーさんのプロフィール" }).waitFor();
    const profile = page.locator("dialog.library-editor-dialog[open]");
    const openProfile = async (label) => {
      await page.getByRole("button", { name: label + "のプロフィール" }).click();
      const talk = page.locator("dialog.is-talk[open]");
      await talk.waitFor();
      await talk.getByRole("button", { name: "プロフィール", exact: true }).click();
      await profile.waitFor();
    };
    const closeAll = async () => {
      await profile.getByRole("button", { name: "閉じる", exact: true }).click();
      await page.locator("dialog.is-talk[open]").getByRole("button", { name: "トークを閉じる" }).click();
    };

    // Slow read: their own name and 読み込み中…, no card of zeroes.
    await page.evaluate(() => { window.__mode = { "switch-a": "slow" }; });
    await openProfile("エーさん");
    await page.waitForTimeout(300);
    let text = await profile.textContent();
    assert.match(text, /エーさん/);
    assert.match(text, /読み込み中…/);
    assert.equal(await profile.locator(".people-card").count(), 0, "no zero card while loading");
    // The card arrives with their numbers.
    await profile.locator(".people-card .pc-name").waitFor();
    assert.equal((await profile.locator(".pc-name").textContent()).trim(), "エーさん");
    assert.match(await profile.textContent(), /1,111/);
    await closeAll();

    // Switching people switches the card.
    await page.evaluate(() => { window.__mode = {}; });
    await openProfile("ビーさん");
    await profile.locator(".people-card .pc-name").waitFor();
    assert.equal((await profile.locator(".pc-name").textContent()).trim(), "ビーさん");
    assert.match(await profile.textContent(), /2,222/);
    await closeAll();

    // A failed read leaves that person's name and a note, not the person before.
    await page.evaluate(() => { window.__mode = { "switch-b": "fail" }; window.People.invalidate(); });
    await page.locator("#nav-community").click();
    await page.getByRole("button", { name: "ビーさんのプロフィール" }).waitFor();
    await openProfile("ビーさん");
    await page.waitForTimeout(500);
    text = await profile.textContent();
    assert.match(text, /ビーさん/);
    assert.match(text, /読み込めませんでした/);
    assert.doesNotMatch(text, /エーさん/);
    assert.equal(await profile.locator(".people-card").count(), 0);
    await closeAll();

    // A missing document says so, and reopening after it appears reads again
    // (the missing answer is not kept for five minutes).
    await page.evaluate(() => { window.__mode = { "switch-b": "missing" }; });
    await openProfile("ビーさん");
    await page.waitForTimeout(500);
    assert.match(await profile.textContent(), /見つかりませんでした/);
    await closeAll();
    await page.evaluate(() => { window.__mode = {}; });
    await openProfile("ビーさん");
    await profile.locator(".people-card .pc-name").waitFor();
    assert.equal((await profile.locator(".pc-name").textContent()).trim(), "ビーさん");
    await closeAll();

    // A slow read for the person before never lands on the person now shown.
    await page.evaluate(() => { window.__mode = { "switch-a": "slow" }; window.People.invalidate(); });
    await page.locator("#nav-community").click();
    await page.getByRole("button", { name: "エーさんのプロフィール" }).waitFor();
    await openProfile("エーさん");
    await page.waitForTimeout(300);
    await closeAll();
    await openProfile("ビーさん");
    await profile.locator(".people-card .pc-name").waitFor();
    await page.waitForTimeout(1800); // エーさん's read lands meanwhile
    assert.equal((await profile.locator(".pc-name").textContent()).trim(), "ビーさん");
    await closeAll();

    assert.deepEqual(errors, []);
    console.log("PASS: another player's profile — loading shows their own name, switching switches the card, failed/missing reads leave a note, a late read never overwrites");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
