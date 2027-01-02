// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/wallet-trim.smoke.cjs
// (10.347) The settled casino keys on the wallet (learningPoints/main .poker) are kept to the newest 1000. They were
// written with merge, which never deleted the keys meant to go, so the map grew with every game until Firestore refused
// every write to the wallet (ケイト's login bonus: invalid-argument). Now a casino settle replaces the map whole
// (mergeFields ["poker"], first), and a login bonus / gacha / loan that finds it grown trims it first the same way; the
// other fields are merged as before.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto("http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.Poker && window.Poker.trimSettled);
    const out = await page.evaluate(async () => {
      const P = window.Poker, big = {};
      for (let i = 0; i < 5000; i++) big["slot:" + i] = 1000 + i;
      const trimmed = P.trimSettled(big);
      const withNew = P.trimSettled(big, "new:1", 99999);
      const record = () => { const list = []; return { list, tx: { set: (ref, data, options) => list.push({ keys: Object.keys(data), poker: data.poker ? Object.keys(data.poker).length : null, options }) } }; };
      const small = record(); P.walletWrite(small.tx, { path: "w" }, { poker: { a: 1 } }, { balance: 5 });
      const grown = record(); P.walletWrite(grown.tx, { path: "w" }, { poker: big }, { balance: 5, daily: {} });
      // A casino settle through a fake transaction: what it writes.
      const writes = [];
      const realRun = window.fbRunTransaction, realDoc = window.fbDoc, realDb = window.db;
      window.db = {};
      window.fbDoc = (...p) => ({ path: p.slice(1).join("/") });
      window.fbRunTransaction = async (db, fn) => fn({
        get: async (ref) => ({ exists: () => ref.path.endsWith("learningPoints/main"), data: () => ({ balance: 1000, revision: 3, poker: big, casinoLog: [] }) }),
        set: (ref, data, options) => writes.push({ path: ref.path, keys: Object.keys(data), poker: data.poker ? Object.keys(data.poker).length : null, hasNew: !!(data.poker && data.poker["roulette:test"]), options }),
      });
      let settled;
      try { settled = await P.settle("roulette:test", 50); } catch (e) { settled = "error " + e.message; }
      // (10.348) publishStats (すごろくビンゴ's totals) on a grown wallet: trimmed first too
      const statWrites = [];
      window.fbRunTransaction = async (db, fn) => fn({
        get: async (ref) => ({ exists: () => ref.path.endsWith("learningPoints/main"), data: () => ({ balance: 1000, poker: big, casinoStats: {} }) }),
        set: (ref, data, options) => statWrites.push({ path: ref.path, keys: Object.keys(data), poker: data.poker ? Object.keys(data.poker).length : null, options }),
      });
      const keepId = myId;
      myId = "trim-user";
      let published;
      try { published = await P.publishStats({ plays: 3, bingos: 1, best: 2 }); } catch (e) { published = "error " + e.message; }
      myId = keepId;
      window.fbRunTransaction = realRun; window.fbDoc = realDoc; window.db = realDb;
      return {
        trimmed: Object.keys(trimmed).length, newest: Object.keys(trimmed).includes("slot:4999"), oldest: Object.keys(trimmed).includes("slot:0"),
        withNew: [Object.keys(withNew).length, withNew["new:1"]],
        small: small.list, grown: grown.list,
        writes, settled, statWrites: statWrites.filter((w) => w.path.endsWith("learningPoints/main")), published,
      };
    });
    assert.equal(out.trimmed, 1000);
    assert.equal(out.newest, true);
    assert.equal(out.oldest, false);
    assert.deepEqual(out.withNew, [1000, 99999]);
    assert.deepEqual(out.small, [{ keys: ["balance"], poker: null, options: { merge: true } }], "a small map: one merge, as before");
    assert.deepEqual(out.grown, [{ keys: ["poker"], poker: 1000, options: { mergeFields: ["poker"] } }, { keys: ["balance", "daily"], poker: null, options: { merge: true } }], "a grown map: trimmed first (replaced whole), then the fields merged");
    const wallet = out.writes.filter((w) => w.path.endsWith("learningPoints/main"));
    assert.equal(wallet.length, 2, JSON.stringify(out));
    assert.deepEqual(wallet[0].options, { mergeFields: ["poker"] });
    assert.equal(wallet[0].poker, 1000, "the settle writes the newest 1000 keys, the new one among them");
    assert.equal(wallet[0].hasNew, true);
    assert.deepEqual(wallet[1].options, { merge: true });
    assert.ok(!wallet[1].keys.includes("poker") && wallet[1].keys.includes("balance"));
    // (10.348) publishStats: the settled keys trimmed first, then the totals merged
    if (out.statWrites.length) {
      assert.deepEqual(out.statWrites[0].options, { mergeFields: ["poker"] }, JSON.stringify(out.statWrites));
      assert.equal(out.statWrites[0].poker, 1000);
      assert.deepEqual(out.statWrites[1].options, { merge: true });
    } else assert.fail("publishStats wrote nothing: " + JSON.stringify(out.published));
    assert.deepEqual(errors, []);
    console.log("wallet-trim: ok");
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
