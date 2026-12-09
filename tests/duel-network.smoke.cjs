// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/duel-network.smoke.cjs
// 単語バトル (10.267): an unsteady connection. Answers go to the room at most every 1.2 seconds (one document for
// everyone: four players writing after every answer collided), a send that fails is tried again by itself, and the
// room's live updates start again by themselves after an error (before, the other players' scores froze).
const { chromium, webkit } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const type = process.env.BROWSER === "webkit" ? webkit : chromium,
    browser = await type.launch(
      type === chromium
        ? { executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] }
        : { executablePath: process.env.WEBKIT_EXECUTABLE_PATH },
    );
  try {
    const docs = new Map(),
      versions = new Map(),
      listeners = new Map(),
      pages = [],
      errors = [];
    for (const id of ["duel-a", "duel-b", "duel-c", "duel-d"])
      docs.set("users/" + id, {
        playerName: id,
        avatar: "http://127.0.0.1:8000/icon-192.png",
        wordDuelRating: 1500,
        studyPoints: 100,
        lastActiveAt: Date.now(),
        protected: "learning-preserved",
        wordDuelSoloBest: 777,
      });
    for (const id of ["duel-a", "duel-b", "duel-c", "duel-d"])
      docs.set("users/" + id + "/learningPoints/main", {
        balance: 100,
        revision: 1,
        history: {},
      });
    async function notify(path) {
      for (const { page, key } of listeners.values())
        if (key === path)
          await page.evaluate(
            ({ path, value }) => {
              window.__duelListeners[path]?.({
                exists: () => !!value,
                data: () => structuredClone(value),
              });
            },
            { path, value: docs.get(path) },
          );
    }
    async function pageFor(id) {
      const page = await browser.newPage({
        viewport: { width: 393, height: 852 },
      });
      pages.push(page);
      page.on("pageerror", (error) => errors.push(error.message));
      await page.clock.install();
      await page.route("https://**/*", (r) => r.abort());
      await page.addInitScript(() =>
        localStorage.setItem(
          "aiglish_sound_settings",
          JSON.stringify({ enabled: false }),
        ),
      );
      await page.exposeFunction("__duelRead", (path) => ({
        value: docs.get(path) || null,
        version: versions.get(path) || 0,
      }));
      await page.exposeFunction("__duelCommit", async ({ reads, writes }) => {
        for (const [path, version] of Object.entries(reads))
          if ((versions.get(path) || 0) !== version) return false;
        for (const write of writes) {
          docs.set(
            write.path,
            write.merge
              ? { ...docs.get(write.path), ...write.value }
              : write.value,
          );
          versions.set(write.path, (versions.get(write.path) || 0) + 1);
        }
        for (const write of writes) await notify(write.path);
        return true;
      });
      await page.exposeFunction("__duelSubscribe", async (path) => {
        listeners.set(id, { page, key: path });
        return docs.get(path) || null;
      });
      await page.exposeFunction("__duelUnsubscribe", () =>
        listeners.delete(id),
      );
      await page.exposeFunction("__duelList", () =>
        Array.from(docs.entries())
          .filter(([path]) => /^users\/[^/]+$/.test(path))
          .map(([path, value]) => ({ id: path.split("/")[1], value })),
      );
      await page.goto("http://127.0.0.1:8000");
      await page.waitForFunction(() => window.WordDuel);
      await page
        .getByRole("button", { name: "ゲストで試す" })
        .click();
      await page.waitForFunction(() => window.__learningBootReady === true);
      await page.evaluate((id) => {
        myId = id;
        myName = id;
        localStorage.setItem(
          "core_v4_study_points_" + id,
          JSON.stringify({ balance: 100, revision: 1, publishedRevision: 1 }),
        );
        textbooksPool = [{ id: "duel-book", name: "対戦テスト" }];
        currentTextbook = "duel-book";
        localStorage.setItem(
          "core_v4_cache_duel-book",
          JSON.stringify(
            Array.from({ length: 20 }, (_, i) => ({
              num: i,
              word: "word" + i,
              meaning: "意味" + i,
            })),
          ),
        );
        window.db = {};
        const pathOf = (ref) => (typeof ref === "string" ? ref : ref.path);
        window.fbDoc = (_, ...parts) => ({ path: parts.join("/") });
        window.fbCollection = (_, ...parts) => parts.join("/");
        window.fbServerTimestamp = () => Date.now();
        window.fbGetDoc = async (reference) => {
          const path = pathOf(reference),
            { value } = await __duelRead(path);
          return { exists: () => !!value, data: () => structuredClone(value) };
        };
        window.RankingQuery.fetch = async () =>
          (await __duelList()).map((doc) => ({ id: doc.id, data: doc.value }));
        window.fbGetDocs = async () => ({
          docs: (await __duelList()).map((doc) => ({
            id: doc.id,
            data: () => doc.value,
          })),
        });
        window.__tx = 0;
        window.__failTx = 0;
        window.__active = 0;
        window.__maxActive = 0;
        window.__slow = 0;
        window.fbRunTransaction = async (_, fn) => {
          window.__tx++;
          if (window.__failTx > 0) {
            window.__failTx--;
            throw Error("unavailable (test)");
          }
          window.__active++;
          window.__maxActive = Math.max(window.__maxActive, window.__active);
          try {
            if (window.__slow) await new Promise((r) => setTimeout(r, window.__slow));
            return await runTx(fn);
          } finally {
            window.__active--;
          }
        };
        const runTx = async (fn) => {
          for (let attempt = 0; attempt < 20; attempt++) {
            const reads = {},
              writes = [];
            const result = await fn({
              get: async (reference) => {
                const path = pathOf(reference),
                  { value, version } = await __duelRead(path);
                reads[path] = version;
                return {
                  exists: () => !!value,
                  data: () => structuredClone(value),
                };
              },
              set: (reference, value, options) =>
                writes.push({
                  path: pathOf(reference),
                  value,
                  merge: options?.merge === true || !!options?.mergeFields,
                }),
            });
            if (await __duelCommit({ reads, writes })) return result;
          }
          throw Error("transaction conflict");
        };
        window.__duelListeners = {};
        window.fbSetDoc = (reference, value, options) =>
          __duelCommit({
            reads: {},
            writes: [
              {
                path: pathOf(reference),
                value,
                merge: options?.merge === true,
              },
            ],
          });
        AccountWriteGuard.install();
        window.__duelErrors = {};
        window.__subs = 0;
        window.fbOnSnapshot = (reference, callback, error) => {
          const path = pathOf(reference);
          window.__subs++;
          __duelErrors[path] = error;
          __duelListeners[path] = callback;
          __duelSubscribe(path).then((value) =>
            callback({ exists: () => !!value, data: () => value }),
          );
          return () => {
            delete __duelListeners[path];
            __duelUnsubscribe();
          };
        };
      }, id);
      return page;
    }
    const clients = [];
    for (const id of ["duel-a", "duel-b"]) clients.push(await pageFor(id));
    const [a, b] = clients;
    for (const [i, page] of clients.entries())
      await page.evaluate((i) => {
        StudyTime.mergeCloud({
          version: 1,
          epoch: "study-reset-2.62",
          days: {},
          offset: 3600000,
        });
        localStorage.setItem(
          "core_v4_user_avatar_" + myId,
          "http://127.0.0.1:8000/icon-192.png",
        );
        localStorage.setItem(
          "core_v4_profile_customization_" + myId,
          JSON.stringify({ frame: i ? "stone" : "wood" }),
        );
      }, i);
    // Each page's answers in the current room. Seeds are random, so whether a
    // none-of-the-above question (worth double) comes up varies between runs.
    const records = new Map();
    function absentBonus(page, points = 100, combo = 1.1) {
      let streak = 0,
        extra = 0;
      for (const entry of records.get(page) || []) {
        if (!entry.right) {
          streak = 0;
          continue;
        }
        const gain = points * (1 + streak * (combo - 1));
        if (entry.absent) extra += Math.round(gain * 2) - Math.round(gain);
        streak++;
      }
      return extra;
    }
    async function lobby(page, intent = "create") {
      records.set(page, []);
      await page.locator("#nav-community").click(); await page.locator("#communitySegments button", { hasText: "単語バトル" }).click();
      await page.locator(".mode-casual").click();
      assert.equal(await page.locator("[data-config-tab]").count(), 0);
      await page.locator("[data-battle-route=" + intent + "]").click();
      if (intent !== "join") {
        await page.locator("[data-config-tab=events]").click();
        await page.locator("[data-events]").uncheck();
        await page.locator("[data-config-tab=books]").click();
      }
    }
    async function answer(page, correct = true) {
      const prompt = await page.locator(".duel-prompt").textContent(),
        meaning = "意味" + prompt.slice(4),
        texts = await page.locator(".duel-options button").allTextContents(),
        right = texts.includes(meaning) ? texts.indexOf(meaning) : 9;
      records.get(page)?.push({ right: correct, absent: correct && right === 9 });
      await page
        .locator(".duel-options button")
        .nth(correct ? right : (right + 1) % 10)
        .click();
      if (correct) {
        assert.equal(
          await page.locator(".duel-options button.is-selected").count(),
          1,
        );
        assert.equal(
          await page.locator(".duel-options button:disabled").count(),
          11,
        );
        await page.clock.fastForward(200);
      }
    }
    async function join(page, code) {
      await lobby(page, "join");
      assert.equal(await page.locator(".battle-book-picker").count(), 0);
      assert.match(code, /^\d{4}$/);
      await page.getByRole("textbox", { name: "部屋番号" }).fill(code);
      await page.getByRole("button", { name: "参加", exact: true }).click();
    }
    const correct = (page, id) => page.evaluate((id) => document.querySelector('[data-player-id="' + id + '"] .duel-player-correct')?.textContent, id);
    const status = (page) => page.evaluate(() => document.querySelector(".duel-status")?.textContent || "");
    await lobby(a);
    await a.getByRole("button", { name: "部屋を作る", exact: true }).click();
    await a.locator(".duel-wait strong").waitFor();
    const code = await a.locator(".duel-wait strong").textContent();
    await join(b, code);
    for (const page of [a, b]) {
      await page.locator(".duel-options").waitFor();
      await page.clock.fastForward(3100);
    }
    // a's next two sends fail. Five quick right answers make few sends, and the failed ones are tried again by themselves.
    await a.evaluate(() => {
      window.__tx = 0;
      window.__failTx = 2;
    });
    for (let i = 0; i < 5; i++) await answer(a);
    await a.clock.fastForward(1300);
    await a.waitForFunction(() => /通信が不安定です/.test(document.querySelector(".duel-status").textContent), null, { timeout: 5000 });
    for (let i = 0; i < 4; i++) await a.clock.fastForward(1100);
    await a.clock.fastForward(2100);
    await b.waitForFunction(() => document.querySelector('[data-player-id="duel-a"] .duel-player-correct')?.textContent === "✓5", null, { timeout: 8000 });
    const tries = await a.evaluate(() => window.__tx);
    assert.ok(tries >= 3 && tries <= 5, "few sends for five answers, the failed ones tried again: " + tries);
    await a.waitForFunction(() => !/通信が不安定です/.test(document.querySelector(".duel-status").textContent), null, { timeout: 5000 });
    // b's live updates stop with an error: b is told, and they start again by themselves.
    const subs = await b.evaluate(() => window.__subs);
    await b.evaluate((code) => window.__duelErrors["wordDuelRooms/" + code](Error("network (test)")), code);
    assert.match(await status(b), /通信が切れました/);
    await b.clock.fastForward(1100);
    await b.waitForFunction((n) => window.__subs > n, subs, { timeout: 5000 });
    await b.waitForFunction(() => !/通信が切れました/.test(document.querySelector(".duel-status").textContent), null, { timeout: 5000 });
    // ... and a's next answer reaches b again.
    await answer(a);
    await a.clock.fastForward(1300);
    await b.waitForFunction(() => document.querySelector('[data-player-id="duel-a"] .duel-player-correct')?.textContent === "✓6", null, { timeout: 8000 });
    assert.equal(await correct(b, "duel-a"), "✓6");
    // A slow send (3 seconds) while a keeps answering: one send at a time, and everything arrives (10.268, Codex).
    await a.evaluate(() => {
      window.__slow = 3000;
      window.__maxActive = 0;
    });
    for (let i = 0; i < 4; i++) {
      await answer(a);
      await a.clock.fastForward(1500);
    }
    for (let i = 0; i < 8; i++) await a.clock.fastForward(1500);
    await b.waitForFunction(() => document.querySelector('[data-player-id="duel-a"] .duel-player-correct')?.textContent === "✓10", null, { timeout: 8000 });
    assert.equal(await a.evaluate(() => window.__maxActive), 1, "never two sends at once");
    assert.deepEqual(errors, []);
    console.log("PASS: 単語バトル on an unsteady connection: few sends, failed sends tried again, room updates started again after an error");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
