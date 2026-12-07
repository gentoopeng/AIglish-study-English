// Requires Playwright, Chromium and a running local HTTP server.
// Run: node tests/media-catalog.smoke.cjs
// 曲と背景の追加・削除 (10.252): the 運営 adds a song (split into parts in the cloud), players see it in 設定 → 曲, and
// it is read once (part by part, checked) and kept on the device. A song with a wrong checksum is not played nor read
// again for a day. Hiding one of the app's songs takes it out of the list but keeps a player's choice; an added song
// chosen before the list is read stays chosen. Deleting removes its parts. A tampered list is cut down. The app's own
// backgrounds can be hidden from the picker and brought back without rewriting the shared photos.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: require("fs").existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://**/*", (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem("b3_tutorial_done", "1"));
    await page.goto(process.env.APP_URL || "http://127.0.0.1:8000");
    await page.getByRole("button", { name: "ゲストで試す" }).click();
    await page.waitForFunction(() => window.__learningBootReady === true && window.MediaCatalog && window.MusicTracks && window.BackgroundCatalog);
    await page.evaluate(() => {
      window.__docs = new Map();
      window.__reads = [];
      window.db = {};
      window.fbDoc = (_, ...parts) => ({ path: parts.join("/") });
      const snap = (path) => ({ exists: () => window.__docs.has(path), data: () => structuredClone(window.__docs.get(path)) });
      window.fbGetDoc = window.fbGetDocFromServer = async (ref) => (window.__reads.push(ref.path), snap(ref.path));
      window.fbSetDoc = async (ref, v) => void window.__docs.set(ref.path, JSON.parse(JSON.stringify(v)));
      window.fbDeleteDoc = async (ref) => void window.__docs.delete(ref.path);
      window.fbRunTransaction = async (_, fn) => {
        const writes = [];
        const result = await fn({ get: async (ref) => snap(ref.path), set: (ref, v) => writes.push([ref.path, JSON.parse(JSON.stringify(v))]), update: (ref, v) => writes.push([ref.path, { ...window.__docs.get(ref.path), ...v }]) });
        for (const [p, v] of writes) window.__docs.set(p, v);
        return result;
      };
    });
    const options = () => page.evaluate(() => [...document.querySelectorAll("#musicTrack option")].map((o) => o.value));
    assert.equal((await options()).length, 7);

    // The 運営 adds a song: 2.1 MB, so 4 parts (base64 is 4/3 larger).
    const added = await page.evaluate(async () => {
      const bytes = new Uint8Array(2.1 * 1024 * 1024);
      for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 7) & 255;
      window.__song = bytes;
      await window.MediaCatalog.addTrack(new File([bytes], "朝の歌<b>.mp3", { type: "audio/mpeg" }), "");
      return window.MediaCatalog.cached().tracks;
    });
    assert.equal(added.length, 1);
    assert.equal(added[0].title, "朝の歌<b>");
    assert.equal(added[0].parts, 4);
    const id = added[0].id;
    assert.deepEqual(await page.evaluate((id) => [...window.__docs.keys()].filter((k) => k.includes(id)).sort(), id), [0, 1, 2, 3].map((i) => `shared/media/tracks/${id}_p${i}`));
    assert.deepEqual((await options()).slice(-1), [id]);
    assert.equal(await page.locator("#musicTrack option").last().textContent(), "朝の歌<b>");
    // A player reads it once (3 parts), gets the same bytes, and the second time it comes from the device.
    const first = await page.evaluate(async (id) => {
      window.__reads.length = 0;
      const blob = await window.MediaCatalog.blobOf(id);
      const same = new Uint8Array(await blob.arrayBuffer()).every((v, i) => v === window.__song[i]);
      const reads = window.__reads.length;
      await window.MediaCatalog.blobOf(id);
      return { same, type: blob.type, size: blob.size, reads, again: window.__reads.length - reads };
    }, id);
    assert.deepEqual(first, { same: true, type: "audio/mpeg", size: 2.1 * 1024 * 1024 | 0, reads: 4, again: 0 });
    // BGM on with the added song: it plays from the device copy; the choice is saved as its id.
    await page.evaluate((id) => {
      localStorage.setItem("aiglish_music_settings", JSON.stringify({ enabled: false, volume: 0.2, track: id }));
    }, id);
    await page.evaluate(() => window.openSettingsDialog());
    await page.selectOption("#musicTrack", id);
    await page.locator("#musicEnabled").check();
    await page.waitForFunction(() => document.getElementById("musicTrackNote").hidden, null, { timeout: 10000 });
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("aiglish_music_settings"))).track, id);

    // A tap while an added song is still being read plays nothing (not the song loaded before it).
    await page.selectOption("#musicTrack", "hitohira");
    await page.evaluate(async () => {
      window.__plays = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { window.__plays.push(this.getAttribute("src") || ""); return play.call(this); };
      await caches.delete("aiglish-music");
      const get = window.fbGetDoc;
      window.__gate = new Promise((r) => (window.__open = r));
      window.fbGetDoc = async (ref) => { if (ref.path.includes("/tracks/")) await window.__gate; return get(ref); };
    });
    await page.selectOption("#musicTrack", id);
    await page.locator("#musicTrackNote", { hasText: "読み込んでいます" }).waitFor();
    await page.evaluate(() => { window.__plays.length = 0; document.body.click(); document.body.click(); });
    assert.deepEqual(await page.evaluate(() => window.__plays), [], "nothing plays while the song is read");
    await page.evaluate(() => window.__open());
    await page.waitForFunction(() => document.getElementById("musicTrackNote").hidden);
    assert.ok(await page.evaluate(() => window.__plays.length > 0 && window.__plays.every((src) => src.startsWith("blob:"))));
    // An add whose list could not be read again afterwards keeps its parts (the song is in the list).
    const kept = await page.evaluate(async () => {
      const server = window.fbGetDocFromServer, tx = window.fbRunTransaction;
      let committed = false;
      window.fbRunTransaction = async (...a) => { const r = await tx(...a); committed = true; return r; };
      window.fbGetDocFromServer = async (ref) => { if (committed) throw Error("通信が切れました"); return server(ref); };
      await window.MediaCatalog.addTrack(new File([new Uint8Array(1000)], "短い曲.mp3", { type: "audio/mpeg" }), "短い曲");
      window.fbRunTransaction = tx;
      window.fbGetDocFromServer = server;
      const list = window.__docs.get("shared/media").tracks.find((t) => t.title === "短い曲");
      return list && window.__docs.has("shared/media/tracks/" + list.id + "_p0") ? list.id : "";
    });
    assert.ok(kept);
    await page.evaluate((id) => window.MediaCatalog.removeTrack(id), kept);
    // A tampered list: too many parts, an HTML type, an odd id. Only sane entries are kept; the type is never HTML.
    const tampered = await page.evaluate(() => window.MediaCatalog.clean({ tracks: [{ id: "tbadparts1", title: "x", bytes: 10, parts: 99, checksum: "1" }, { id: "__proto__", bytes: 10, parts: 1, checksum: "1" }, { id: "thtml0001", title: "<img src=x onerror=alert(1)>", type: "text/html", bytes: 10, parts: 1, checksum: "ab" }], hiddenTracks: ["haru-fast", "nope"] }));
    assert.deepEqual(tampered.tracks.map((t) => [t.id, t.type]), [["thtml0001", "audio/mpeg"]]);
    assert.deepEqual(tampered.hiddenTracks, ["haru-fast"]);
    // A song whose parts do not match its checksum: not played, and not read again for a day.
    const bad = await page.evaluate(async () => {
      const list = window.__docs.get("shared/media");
      list.tracks.push({ id: "tbroken01", title: "壊れた曲", type: "audio/mpeg", bytes: 3, parts: 1, checksum: "abc", addedAt: 1 });
      window.__docs.set("shared/media/tracks/tbroken01_p0", { d: "AAAA" });
      await window.MediaCatalog.refresh(true);
      const errorA = await window.MediaCatalog.blobOf("tbroken01").then(() => "", (e) => e.message);
      window.__reads.length = 0;
      const errorB = await window.MediaCatalog.blobOf("tbroken01").then(() => "", (e) => e.message);
      return { errorA, errorB, reads: window.__reads.filter((p) => p.includes("/tracks/")).length };
    });
    assert.match(bad.errorA, /読み込めませんでした/);
    assert.match(bad.errorB, /しばらくしてから/);
    assert.equal(bad.reads, 0);

    // Hiding one of the app's songs: gone from the list; a player's choice of it is kept and comes back when restored.
    await page.evaluate(() => {
      localStorage.setItem("aiglish_music_settings", JSON.stringify({ enabled: false, volume: 0.2, track: "haru-slow" }));
      window.dispatchEvent(new StorageEvent("storage", { key: "aiglish_music_settings" }));
    });
    await page.evaluate(() => window.MediaCatalog.setHidden("haru-slow", true));
    assert.ok(!(await options()).includes("haru-slow"));
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("aiglish_music_settings"))).track, "haru-slow");
    await page.evaluate(() => window.MediaCatalog.setHidden("haru-slow", false));
    assert.ok((await options()).includes("haru-slow"));

    // Deleting the added song removes it from the list and its parts from the cloud.
    await page.evaluate((id) => window.MediaCatalog.removeTrack(id), id);
    assert.ok(!(await options()).includes(id));
    assert.equal(await page.evaluate((id) => [...window.__docs.keys()].filter((k) => k.includes(id)).length, id), 0);
    assert.deepEqual(await page.evaluate(() => window.MediaCatalog.cached().pendingDeletes), []);

    // Backgrounds: one of the app's own is hidden for everyone (the photo parts are not rewritten), then restored.
    const parts = () => page.evaluate(() => [...window.__docs.keys()].filter((k) => k.startsWith("shared/backgrounds/parts/")).length);
    await page.evaluate(() => window.BackgroundCatalog.setBundledHidden("bundled-classroom", true));
    const partsAfterHide = await parts();
    await page.evaluate(() => window.openBackgroundPicker());
    assert.equal(await page.locator('[data-background="bundled-classroom"]').count(), 0);
    assert.equal(await page.locator('[data-background="bundled-night-cafe"]').count(), 1);
    await page.locator("#backgroundPickerClose").click();
    await page.evaluate(() => window.BackgroundCatalog.setBundledHidden("bundled-classroom", false));
    assert.equal(await parts(), partsAfterHide, "hiding and restoring writes no photo parts");
    await page.evaluate(() => window.openBackgroundPicker());
    assert.equal(await page.locator('[data-background="bundled-classroom"]').count(), 1);
    await page.locator("#backgroundPickerClose").click();
    // A shared photo added later keeps the hidden list.
    await page.evaluate(() => window.BackgroundCatalog.setBundledHidden("bundled-night-cafe", true));
    await page.evaluate(() => window.BackgroundCatalog.publish({ remove: ["nothing"] }));
    assert.deepEqual(await page.evaluate(() => window.__docs.get("shared/backgrounds").hiddenBundled), ["bundled-night-cafe"]);
    assert.deepEqual(errors, []);
    console.log("media-catalog smoke ok");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
