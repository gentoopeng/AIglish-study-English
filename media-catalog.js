// BGM added by the 運営 for everyone (10.252), and the app's own songs they took out of the list.
//   shared/media                    { v, tracks: [{ id, title, type, bytes, parts, checksum, addedAt }], hiddenTracks: [id],
//                                     pendingDeletes: [{ id, parts }], updatedAt }          (small: 1 read a session)
//   shared/media/tracks/{id}_p{i}   { d }  the song's bytes in base64, at most 900,000 characters a part
// Rules are open, so what is read back is checked and cut to size before anything is fetched: at most 10 songs of
// at most 4 MB (7 parts), mp3 / m4a only. A song is read only when a player has BGM on with it chosen, one part at a
// time, and kept on the device (Cache Storage, by id and checksum): a song never changes, a new one gets a new id.
// A song that failed to download is not tried again for a day (a used-up quota stops the whole app's cloud).
(function () {
  "use strict";
  const KEY = "aiglish_media_catalog",
    FAILED = "aiglish_music_failed",
    CACHE = "aiglish-music",
    PART = 900000, // a multiple of 4: every part decodes on its own
    MAX_TRACKS = 10,
    MAX_BYTES = 4 * 1024 * 1024,
    MAX_PARTS = Math.ceil(Math.ceil(MAX_BYTES / 3) * 4 / PART),
    TTL = 10 * 60 * 1000,
    DAY = 24 * 60 * 60 * 1000;
  const TYPES = { "audio/mpeg": "audio/mpeg", "audio/mp3": "audio/mpeg", "audio/mp4": "audio/mp4", "audio/x-m4a": "audio/mp4", "audio/m4a": "audio/mp4", "audio/aac": "audio/mp4" };
  const okId = (v) => typeof v === "string" && /^t[a-z0-9]{6,30}$/.test(v);
  const builtins = () => (window.MusicTracks ? window.MusicTracks.builtins.map((t) => t.id) : []);
  const jget = (key, fallback) => {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      return v == null ? fallback : v;
    } catch {
      return fallback;
    }
  };
  const jset = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  };
  const deadline = (task, ms = 20000) => {
    let timer;
    return Promise.race([task, new Promise((_, no) => (timer = setTimeout(() => no(Error("通信に時間がかかっています。つながってから、もう一度試してください。")), ms)))]).finally(() => clearTimeout(timer));
  };
  function checksum(text, seed = 2166136261) {
    let h = seed;
    for (let i = 0; i < text.length; i++) (h ^= text.charCodeAt(i)), (h = Math.imul(h, 16777619));
    return h >>> 0;
  }
  // The list as read back (anyone could have written it).
  function clean(data) {
    const value = data && typeof data === "object" ? data : {};
    const seen = new Set();
    const tracks = (Array.isArray(value.tracks) ? value.tracks : [])
      .filter((t) => t && okId(t.id) && !seen.has(t.id) && seen.add(t.id))
      .slice(0, MAX_TRACKS)
      .map((t) => ({ id: t.id, title: String(t.title || "曲").slice(0, 40), type: TYPES[t.type] || "audio/mpeg", bytes: Math.max(0, Number(t.bytes) || 0), parts: Math.floor(Number(t.parts) || 0), checksum: String(t.checksum || "").slice(0, 16), addedAt: Number(t.addedAt) || 0 }))
      .filter((t) => t.bytes > 0 && t.bytes <= MAX_BYTES && t.parts >= 1 && t.parts <= MAX_PARTS && /^[0-9a-f]{1,8}$/.test(t.checksum));
    const known = new Set(builtins());
    const hiddenTracks = (Array.isArray(value.hiddenTracks) ? value.hiddenTracks : []).filter((id) => typeof id === "string" && (known.size ? known.has(id) : /^[a-z0-9-]{1,40}$/.test(id))).slice(0, 40);
    const pendingDeletes = (Array.isArray(value.pendingDeletes) ? value.pendingDeletes : []).filter((p) => p && okId(p.id) && p.parts >= 1 && p.parts <= MAX_PARTS).slice(0, 20).map((p) => ({ id: p.id, parts: Math.floor(p.parts) }));
    return { tracks, hiddenTracks, pendingDeletes, updatedAt: Number(value.updatedAt) || 0 };
  }
  const cached = () => clean(jget(KEY, {}).data);
  const readAt = () => Number(jget(KEY, {}).at) || 0;
  const available = () => !!(window.db && window.fbDoc && window.fbGetDoc);
  const ref = (...path) => window.fbDoc(window.db, "shared", "media", ...path);
  const partRef = (id, i) => ref("tracks", id + "_p" + i);
  function install(data) {
    const before = JSON.stringify(cached());
    jset(KEY, { at: Date.now(), data });
    if (JSON.stringify(cached()) !== before) window.dispatchEvent(new Event("media-catalog-changed"));
  }
  let inFlight = null;
  // The list, read again at most every 10 minutes (force: now).
  function refresh(force = false) {
    if (inFlight) return inFlight;
    if (!available() || (!force && Date.now() - readAt() < TTL)) return Promise.resolve(cached());
    inFlight = (async () => {
      const snap = await deadline((window.fbGetDocFromServer || window.fbGetDoc)(ref()));
      install(snap.exists() ? snap.data() : {});
      return cached();
    })().finally(() => (inFlight = null));
    return inFlight;
  }

  // ---- Playing: the song's bytes, from this device or read once ----
  const failedAt = (id) => Number(jget(FAILED, {})[id]) || 0;
  const loading = new Map();
  async function cacheGet(track) {
    try {
      if (!window.caches) return null;
      const box = await caches.open(CACHE);
      const hit = await box.match("/aiglish-music/" + track.id + "-" + track.checksum);
      return hit ? new Blob([await hit.arrayBuffer()], { type: track.type }) : null;
    } catch {
      return null;
    }
  }
  async function cachePut(track, blob) {
    try {
      if (!window.caches) return;
      const box = await caches.open(CACHE);
      // Older copies of songs no longer in the list go.
      const keep = new Set(cached().tracks.map((t) => "/aiglish-music/" + t.id + "-" + t.checksum));
      for (const req of await box.keys()) if (!keep.has(new URL(req.url).pathname)) await box.delete(req);
      await box.put("/aiglish-music/" + track.id + "-" + track.checksum, new Response(blob, { headers: { "Content-Type": track.type } }));
    } catch {}
  }
  function decode(part) {
    const text = atob(part),
      bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes;
  }
  // The song as a Blob: from this device, else its parts one by one (checked against its size and checksum).
  function blobOf(id) {
    const track = cached().tracks.find((t) => t.id === id);
    if (!track) return Promise.reject(Error("この曲は一覧にありません。"));
    if (loading.has(id)) return loading.get(id);
    const task = (async () => {
      const kept = await cacheGet(track);
      if (kept) return kept;
      if (Date.now() - failedAt(id) < DAY) throw Error("この曲は今は読み込めません。しばらくしてからお試しください。");
      if (!available()) throw Error("通信できるときに読み込みます。");
      try {
        const chunks = [];
        let sum = 2166136261,
          size = 0;
        for (let i = 0; i < track.parts; i++) {
          const snap = await deadline(window.fbGetDoc(partRef(id, i)));
          const d = snap.exists() ? snap.data().d : null;
          if (typeof d !== "string" || !d.length || d.length > PART || !/^[A-Za-z0-9+/=]+$/.test(d)) throw Error("missing");
          sum = checksum(d, sum);
          const bytes = decode(d);
          size += bytes.length;
          if (size > MAX_BYTES) throw Error("too big");
          chunks.push(bytes);
        }
        if (size !== track.bytes || (sum >>> 0).toString(16) !== track.checksum) throw Error("mismatch");
        const blob = new Blob(chunks, { type: track.type }); // the type from the list above, never the cloud's
        await cachePut(track, blob);
        return blob;
      } catch (error) {
        // Wrong or missing data waits a day; a slow or dropped connection can be tried again at once.
        if (["missing", "too big", "mismatch"].includes(error && error.message)) jset(FAILED, { ...jget(FAILED, {}), [id]: Date.now() });
        // The list here may be old (the song was deleted): read it again once, so the player falls back.
        refresh(true).catch(() => {});
        throw Error("曲を読み込めませんでした。");
      }
    })().finally(() => loading.delete(id));
    loading.set(id, task);
    return task;
  }

  // ---- The 運営: adding, deleting, hiding the app's own songs ----
  function base64(buffer) {
    const bytes = new Uint8Array(buffer);
    let out = "";
    // 3 × 10922 bytes at a time: a multiple of 3 never pads in the middle, so the joined text is one base64 string.
    for (let i = 0; i < bytes.length; i += 32766) out += btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + 32766)));
    return out;
  }
  const write = () => {
    if (!available() || !window.fbSetDoc || !window.fbRunTransaction) throw Error("つながってから試してください。");
  };
  async function change(fn, reload = true) {
    write();
    await deadline(
      window.fbRunTransaction(window.db, async (tx) => {
        const snap = await tx.get(ref());
        const next = clean(snap.exists() ? snap.data() : {});
        fn(next);
        tx.set(ref(), { v: 1, tracks: next.tracks, hiddenTracks: next.hiddenTracks, pendingDeletes: next.pendingDeletes, updatedAt: Date.now() });
      }),
    );
    if (reload) await refresh(true);
    return cached();
  }
  async function addTrack(file, title) {
    write();
    const type = TYPES[file && file.type] || (/\.mp3$/i.test(file?.name || "") ? "audio/mpeg" : /\.m4a$/i.test(file?.name || "") ? "audio/mp4" : "");
    if (!type) throw Error("mp3 か m4a の曲を選んでください。");
    if (!file.size || file.size > MAX_BYTES) throw Error("曲が大きすぎます（4MBまで）。短い曲か、音質を下げた曲にしてください。");
    if ((await refresh(true)).tracks.length >= MAX_TRACKS) throw Error("追加できる曲は" + MAX_TRACKS + "曲までです。");
    const text = base64(await file.arrayBuffer());
    const id = "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const parts = Math.ceil(text.length / PART);
    let written = 0;
    try {
      for (; written < parts; written++) await deadline(window.fbSetDoc(partRef(id, written), { d: text.slice(written * PART, (written + 1) * PART) }));
      await change((next) => {
        if (next.tracks.length >= MAX_TRACKS) throw Error("追加できる曲は" + MAX_TRACKS + "曲までです。");
        next.tracks.push({ id, title: String(title || file.name.replace(/\.[^.]+$/, "") || "曲").trim().slice(0, 40), type, bytes: file.size, parts, checksum: checksum(text).toString(16), addedAt: Date.now() });
      }, false);
    } catch (error) {
      // Taken away again only when the list surely does not have the song (a timed-out write may still have gone in).
      const inList = await deadline((window.fbGetDocFromServer || window.fbGetDoc)(ref())).then((snap) => (snap.exists() ? clean(snap.data()).tracks.some((t) => t.id === id) : false), () => null);
      if (inList === false) for (let i = 0; i < written; i++) await window.fbDeleteDoc?.(partRef(id, i)).catch(() => {});
      if (inList !== true) throw error;
    }
    await refresh(true).catch(() => {});
  }
  // The parts of deleted songs; what could not be deleted is kept in the list and tried again next time.
  async function sweep() {
    const pending = cached().pendingDeletes;
    if (!pending.length || !window.fbDeleteDoc) return;
    const done = [];
    for (const p of pending) {
      try {
        for (let i = 0; i < p.parts; i++) await deadline(window.fbDeleteDoc(partRef(p.id, i)));
        done.push(p.id);
      } catch {
        break;
      }
    }
    if (done.length) await change((next) => (next.pendingDeletes = next.pendingDeletes.filter((p) => !done.includes(p.id))));
  }
  async function removeTrack(id) {
    await change((next) => {
      const t = next.tracks.find((x) => x.id === id);
      next.tracks = next.tracks.filter((x) => x.id !== id);
      if (t && !next.pendingDeletes.some((p) => p.id === id)) next.pendingDeletes.push({ id, parts: t.parts });
    });
    await sweep().catch(() => {});
  }
  function setHidden(id, hidden) {
    return change((next) => {
      next.hiddenTracks = next.hiddenTracks.filter((x) => x !== id);
      if (hidden) next.hiddenTracks.push(id);
    });
  }

  window.MediaCatalog = Object.freeze({ cached, refresh, blobOf, addTrack, removeTrack, setHidden, sweep, clean, MAX_TRACKS, MAX_BYTES });
  // Read the list once a session, a little after start (not on the way to the first screen).
  window.addEventListener("learning-data-ready", () => setTimeout(() => refresh().catch(() => {}), 4000), { once: true });
})();
