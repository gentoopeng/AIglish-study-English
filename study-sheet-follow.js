// 暗記シートのフォルダ共有 (10.251): a player shares a whole folder; others follow it and see the sheets added later,
// and study them (their marks and what they opened stay on their side).
//
// Cloud (rules are open: every guard is a courtesy, and what is read back is checked and cut to size):
//   sharedSheetFolders/{fid}             { v, by, name, title, at, sheets: [{ id, title, at, count }] }   (small)
//   sharedSheetFolders/{fid}/sheets/{id} { v, by, title, text, choices, at }                           (one sheet)
//   fid = "<owner id>__<random>", fixed for the folder's life (a rename keeps it; a folder made again gets a new one).
// The owner's device:
//   aiglish_sheet_folder_shared_<uid>  { fid: { folder, at } }   which folders it shares
//   aiglish_sheet_folder_pending_<uid> { fid: { put: { sheetId: at }, remove: { sheetId: 1 }, title, stop } }
//     The changes still to send, as changes (never the whole list rebuilt from this device, so a device that does not
//     know a sheet cannot drop it). Sent a few seconds after an edit and again at the next start if that failed; a
//     sheet is written only when it is newer than the cloud's copy.
// A follower's device:
//   aiglish_sheet_follows_<uid>        [{ fid, title, name, by, at }]
//   aiglish_sheet_follow_state_<uid>   { "fid|sheetId": { open, h, marks } }   (h: the text's hash, so the opened words
//                                                                             are reset when the owner changes the text)
//   aiglish_sheetcache_<uid>           { fid: { title, name, by, ended, sheets: { id: { title, text, choices, at } } } }
//     (a copy, fetched again when needed: not in the cloud save; only the sheets whose `at` changed are read again)
(function () {
  "use strict";
  const COLL = "sharedSheetFolders",
    TEXT_MAX = 20000,
    MAX_SHEETS = 200,
    PAGE = 20,
    TTL = 10 * 60 * 1000;
  const me = () => (typeof myId === "string" ? myId : "");
  const nameNow = () => String((window.SelfIdentity && window.SelfIdentity.name(me(), typeof myName === "string" ? myName : "")) || (typeof myName === "string" ? myName : ""));
  const signedIn = () => !!me() && me() !== "GUEST-000";
  const reachable = () => !!(window.db && window.fbDoc && window.fbGetDoc && window.fbRunTransaction);
  const usable = () => signedIn() && reachable();
  const odd = (k) => k === "__proto__" || k === "constructor" || k === "prototype" || /^__.*__$/.test(k);
  const okId = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) && !odd(v);
  const okFid = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}__[a-z0-9]{6,24}$/.test(v);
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
      return true;
    } catch {
      return false;
    }
  };
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const deadline = (task, ms = 15000) => Promise.race([task, new Promise((_, no) => setTimeout(() => no(Error("時間がかかりすぎています。通信を確かめてください。")), ms))]);
  const hash = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };
  const count = (text) => (String(text || "").match(/「[^」]+」/g) || []).length;
  const keys = {
    shared: () => "aiglish_sheet_folder_shared_" + me(),
    pending: () => "aiglish_sheet_folder_pending_" + me(),
    follows: () => "aiglish_sheet_follows_" + me(),
    state: () => "aiglish_sheet_follow_state_" + me(),
    cache: () => "aiglish_sheetcache_" + me(),
  };

  // ---- Reading back (anyone could have written it) ----
  function cleanChoices(v) {
    const out = {};
    for (const [word, list] of Object.entries(obj(v)).slice(0, 300)) {
      if (!word || word.length > 60 || odd(word) || !Array.isArray(list)) continue;
      out[word] = list.filter((x) => typeof x === "string" && x.trim()).map((x) => x.slice(0, 60)).slice(0, 8);
    }
    return out;
  }
  function cleanSummary(data, fid) {
    if (!data || typeof data !== "object" || data.v !== 1 || !okFid(fid)) return null;
    const by = String(data.by || "");
    if (!by || fid.indexOf(by + "__") !== 0) return null; // the folder must be its owner's
    const sheets = (Array.isArray(data.sheets) ? data.sheets : [])
      .filter((x) => x && okId(x.id))
      .slice(0, MAX_SHEETS)
      .map((x) => ({ id: x.id, title: String(x.title || "無題のシート").slice(0, 80), at: Number(x.at) || 0, count: Math.max(0, Math.min(9999, Number(x.count) || 0)) }));
    return { fid, by, name: String(data.name || "名前なし").slice(0, 30), title: String(data.title || "フォルダ").slice(0, 40), at: Number(data.at) || 0, sheets };
  }
  const ownerOf = (fid) => String(fid).replace(/__[a-z0-9]{6,24}$/, "");
  function cleanBody(data, fid) {
    if (!data || typeof data !== "object" || data.v !== 1) return null;
    if (fid && String(data.by || "") !== ownerOf(fid)) return null; // written by the folder's owner only
    const text = typeof data.text === "string" ? data.text.slice(0, TEXT_MAX) : "";
    if (!text.trim()) return null;
    return { title: String(data.title || "無題のシート").slice(0, 80), text, choices: cleanChoices(data.choices), at: Number(data.at) || 0 };
  }

  // ---- The owner: sharing a folder and sending its changes ----
  const shared = () => obj(jget(keys.shared(), {}));
  const fidOf = (folder) => Object.keys(shared()).find((fid) => shared()[fid].folder === folder) || null;
  const sheetsApi = () => window.StudySheetsApi; // study-sheet.js: { list() } this account's sheets
  function queue(fid, change) {
    const all = obj(jget(keys.pending(), {})),
      p = obj(all[fid]);
    p.put = obj(p.put);
    p.remove = obj(p.remove);
    for (const [id, at] of Object.entries(change.put || {})) if (okId(id)) (p.put[id] = at, delete p.remove[id]);
    for (const id of change.remove || []) if (okId(id)) (p.remove[id] = 1, delete p.put[id]);
    if (change.title) p.title = String(change.title).slice(0, 40);
    if (change.stop) p.stop = 1;
    if (change.create) p.create = 1;
    all[fid] = p;
    jset(keys.pending(), all);
    schedule();
  }
  let timer = 0,
    timerOwner = "";
  function schedule(ms = 3000) {
    clearTimeout(timer);
    timerOwner = me();
    timer = setTimeout(() => {
      if (me() === timerOwner) flush().catch(() => {});
    }, ms);
  }
  const at = (s) => Number(s.updatedAt) || Number(s.createdAt) || 0;
  async function shareFolder(folder) {
    if (!usable()) return "off";
    const list = (sheetsApi()?.list() || []).filter((s) => (s.folder || "") === folder);
    if (list.length > MAX_SHEETS) return "big";
    for (const s of list) if (String(s.text || "").length > TEXT_MAX) return "big";
    let fid = fidOf(folder);
    if (!fid) {
      fid = me() + "__" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      jset(keys.shared(), { ...shared(), [fid]: { folder, at: Date.now() } });
    }
    const put = {};
    for (const s of list) if (okId(s.id)) put[s.id] = at(s);
    queue(fid, { put, title: folder, create: true });
    await flush();
    return "ok";
  }
  async function stopFolder(folder) {
    const fid = fidOf(folder);
    if (!fid) return;
    queue(fid, { stop: true });
    const next = shared();
    delete next[fid];
    jset(keys.shared(), next);
    await flush();
  }
  // A change made by the player in one of their own folders (never called from loading a save).
  function changed(folder, change) {
    const fid = folder ? fidOf(folder) : null;
    if (fid && signedIn()) queue(fid, change);
  }
  function renamed(oldName, next) {
    const fid = fidOf(oldName);
    if (!fid) return;
    jset(keys.shared(), { ...shared(), [fid]: { ...shared()[fid], folder: next } });
    queue(fid, { title: next });
  }
  let flushing = null;
  async function flush() {
    if (flushing) return flushing;
    const owner = me();
    flushing = (async () => {
      if (!usable()) return;
      const all = obj(jget(keys.pending(), {}));
      for (const fid of Object.keys(all)) {
        if (me() !== owner || !okFid(fid) || fid.indexOf(owner + "__") !== 0) continue;
        const p = obj(all[fid]),
          mine = new Map((sheetsApi()?.list() || []).map((s) => [s.id, s]));
        let gone = false;
        const summaryRef = window.fbDoc(window.db, COLL, fid),
          bodyRef = (id) => window.fbDoc(window.db, COLL, fid, "sheets", id);
        await deadline(
          window.fbRunTransaction(window.db, async (tx) => {
            const snap = await tx.get(summaryRef);
            const old = snap.exists() ? cleanSummary(snap.data(), fid) : null;
            if (p.stop) {
              for (const x of old?.sheets || []) tx.delete(bodyRef(x.id));
              if (snap.exists()) tx.delete(summaryRef);
              return;
            }
            // No summary and not being shared now: the share was stopped (on another device). Nothing is written back.
            if (!snap.exists() && !p.create) {
              gone = true;
              return;
            }
            // (10.261: a new name of the owner also goes out)
            let dirty = !snap.exists() || (!!p.title && p.title !== old?.title) || (!!old && old.name !== nameNow().slice(0, 30));
            const entries = new Map((old?.sheets || []).map((x) => [x.id, x]));
            for (const id of Object.keys(obj(p.remove))) {
              if (entries.has(id)) (tx.delete(bodyRef(id)), (dirty = true));
              entries.delete(id);
            }
            for (const id of Object.keys(obj(p.put))) {
              const s = mine.get(id);
              if (!s) continue;
              const when = at(s),
                have = entries.get(id);
              if (have && have.at >= when) continue; // the cloud already has this or a newer copy
              tx.set(bodyRef(id), { v: 1, by: owner, title: String(s.title || "無題のシート").slice(0, 80), text: String(s.text || "").slice(0, TEXT_MAX), choices: cleanChoices(s.choices), at: when });
              entries.set(id, { id, title: String(s.title || "無題のシート").slice(0, 80), at: when, count: count(s.text) });
              dirty = true;
            }
            if (!dirty) return; // nothing new: the folder keeps its place in the list
            tx.set(summaryRef, { v: 1, by: owner, name: nameNow().slice(0, 30), title: p.title || old?.title || "フォルダ", at: Date.now(), sheets: [...entries.values()].slice(0, MAX_SHEETS) });
          }),
        );
        if (me() !== owner) return;
        if (gone) {
          const next = shared();
          delete next[fid];
          jset(keys.shared(), next);
        }
        if (!gone && shared()[fid]) jset(keys.shared(), { ...shared(), [fid]: { ...shared()[fid], name: nameNow() } });
        const left = obj(jget(keys.pending(), {}));
        if (JSON.stringify(left[fid]) === JSON.stringify(all[fid])) delete left[fid];
        jset(keys.pending(), left);
      }
    })().finally(() => (flushing = null));
    return flushing;
  }
  // What was left unsent (the app closed, or no network) goes at the next start.
  window.addEventListener("learning-data-ready", () => {
    if (Object.keys(obj(jget(keys.pending(), {}))).length) schedule(5000);
    syncNames();
  });
  // (10.261) The player's name changed since a folder was shared: the folder's name is sent again (nothing is read
  // or written while it is the same).
  function syncNames() {
    if (!signedIn()) return;
    for (const [fid, entry] of Object.entries(shared())) if (okFid(fid) && entry && entry.name !== nameNow()) queue(fid, {});
  }
  window.addEventListener("aiglish-profile-changed", syncNames);

  // ---- Others: the list of shared folders ----
  let pages = { owner: "", items: [], cursor: null, done: false, at: 0 };
  async function listFolders(more) {
    if (!usable() || !window.fbQuery || !window.fbOrderBy || !window.fbLimit || !window.fbGetDocs || !window.fbCollection) return { items: [], done: true };
    if (pages.owner !== me()) pages = { owner: me(), items: [], cursor: null, done: false, at: 0 };
    if (!more && pages.at && Date.now() - pages.at < TTL) return { items: pages.items.slice(), done: pages.done };
    if (!more) pages = { owner: me(), items: [], cursor: null, done: false, at: 0 };
    if (pages.done) return { items: pages.items.slice(), done: true };
    const clauses = [window.fbOrderBy("at", "desc")];
    if (pages.cursor && window.fbStartAfter) clauses.push(window.fbStartAfter(pages.cursor));
    clauses.push(window.fbLimit(PAGE));
    const snap = await deadline(window.fbGetDocs(window.fbQuery(window.fbCollection(window.db, COLL), ...clauses)));
    const docs = snap.docs || [];
    for (const d of docs) {
      const item = cleanSummary(d.data(), d.id);
      if (item && item.sheets.length && !pages.items.some((x) => x.fid === item.fid)) pages.items.push(item);
    }
    pages.cursor = docs.length ? docs[docs.length - 1] : pages.cursor;
    pages.done = docs.length < PAGE;
    pages.at = Date.now();
    return { items: pages.items.slice(), done: pages.done };
  }

  // ---- Following ----
  const follows = () => (Array.isArray(jget(keys.follows(), [])) ? jget(keys.follows(), []).filter((f) => f && okFid(f.fid)) : []);
  const isFollowing = (fid) => follows().some((f) => f.fid === fid);
  function follow(summary) {
    if (!signedIn() || !summary || !okFid(summary.fid) || summary.by === me()) return false;
    if (!isFollowing(summary.fid)) jset(keys.follows(), [...follows(), { fid: summary.fid, title: summary.title, name: summary.name, by: summary.by, at: Date.now() }]);
    return true;
  }
  function unfollow(fid) {
    jset(keys.follows(), follows().filter((f) => f.fid !== fid));
    const cache = obj(jget(keys.cache(), {}));
    delete cache[fid];
    jset(keys.cache(), cache);
    const state = obj(jget(keys.state(), {}));
    for (const k of Object.keys(state)) if (k.indexOf(fid + "|") === 0) delete state[k];
    jset(keys.state(), state);
  }
  const cacheOf = (fid) => obj(obj(jget(keys.cache(), {}))[fid]);
  // The followed folder's sheets as this device last read them (no network).
  // (The copy and the state are read once here, not once per sheet: a folder can hold 200 long sheets.)
  function cached(fid) {
    const c = cacheOf(fid),
      f = follows().find((x) => x.fid === fid) || {},
      state = obj(jget(keys.state(), {}));
    const order = Array.isArray(c.order) ? c.order : Object.keys(obj(c.sheets));
    return {
      fid,
      title: c.title || f.title || "フォルダ",
      name: c.name || f.name || "",
      ended: !!c.ended,
      readAt: Number(c.readAt) || 0,
      sheets: order.filter((id) => obj(c.sheets)[id]).map((id) => remote(fid, id, c, state)).filter(Boolean),
    };
  }
  // Reads the folder again: its summary (1 read), then only the sheets that changed since the copy here.
  async function refresh(fid) {
    if (!usable() || !okFid(fid)) return cached(fid);
    const owner = me();
    const snap = await deadline(window.fbGetDoc(window.fbDoc(window.db, COLL, fid)));
    const all = obj(jget(keys.cache(), {})),
      c = obj(all[fid]);
    c.sheets = obj(c.sheets);
    const summary = snap.exists() ? cleanSummary(snap.data(), fid) : null;
    if (!summary) {
      c.ended = true; // the owner stopped sharing: what was read before stays to study
    } else {
      c.ended = false;
      c.title = summary.title;
      c.name = summary.name;
      const keep = new Set(summary.sheets.map((x) => x.id));
      for (const id of Object.keys(c.sheets)) if (!keep.has(id)) delete c.sheets[id];
      // A sheet that could not be used (missing or bad) is not read again until it changes.
      c.bad = obj(c.bad);
      for (const id of Object.keys(c.bad)) if (!keep.has(id)) delete c.bad[id];
      try {
        for (const x of summary.sheets) {
          if (c.sheets[x.id] && c.sheets[x.id].at >= x.at) continue;
          if (c.bad[x.id] === x.at) continue;
          const body = await deadline(window.fbGetDoc(window.fbDoc(window.db, COLL, fid, "sheets", x.id)));
          const clean = body.exists() ? cleanBody(body.data(), fid) : null;
          if (clean) (c.sheets[x.id] = clean, delete c.bad[x.id]);
          else c.bad[x.id] = x.at;
        }
      } catch (error) {
        // Keep what was read before the failure, so the next try reads only the rest.
        c.order = summary.sheets.map((x) => x.id).filter((id) => c.sheets[id]);
        store();
        throw error;
      }
      c.order = summary.sheets.map((x) => x.id).filter((id) => c.sheets[id]);
    }
    c.readAt = Date.now();
    store();
    return cached(fid);
    function store() {
      if (me() !== owner) return;
      all[fid] = c;
      if (!jset(keys.cache(), all)) {
        // Too big for this device: keep only this folder's copy.
        jset(keys.cache(), { [fid]: c });
      }
    }
  }
  // A followed sheet as the screens use it: id "f:<fid>:<sheetId>", remote, with this player's opened words and marks.
  function remote(fid, sid, copy, stateAll) {
    const body = obj((copy || cacheOf(fid)).sheets)[sid];
    if (!body || !okId(sid)) return null;
    const st = obj(obj(stateAll || jget(keys.state(), {}))[fid + "|" + sid]);
    const h = hash(body.text);
    return { id: "f:" + fid + ":" + sid, remote: true, fid, sid, title: body.title, text: body.text, choices: body.choices || {}, createdAt: body.at, open: st.h === h && Array.isArray(st.open) ? st.open : [], marks: obj(st.marks) };
  }
  function byId(id) {
    const m = /^f:(.+):([A-Za-z0-9_-]{1,64})$/.exec(String(id || ""));
    return m && isFollowing(m[1]) ? remote(m[1], m[2]) : null;
  }
  function saveState(sheet) {
    if (!sheet || !sheet.remote) return;
    const state = obj(jget(keys.state(), {}));
    const marks = {};
    // (10.304) "none" is kept too (a removed mark, with its time), so an older copy does not bring the mark back.
    for (const [w, v] of Object.entries(obj(sheet.marks))) if (!odd(w) && v && ["ok", "so", "bad", "none"].includes(v.s)) marks[w] = { s: v.s, at: Number(v.at) || 0 };
    state[sheet.fid + "|" + sheet.sid] = { open: Array.isArray(sheet.open) ? sheet.open.slice(0, 2000) : [], h: hash(sheet.text), marks };
    jset(keys.state(), state);
    window.queueBackgroundSave?.();
  }

  // 10.274: the sheets in the folders this account shares, as the cloud has them, for the ids `want(id)` says are lost on
  // this device (10.271 could save an old list over the sheets). [{ sheetId, folder, title, text, choices, at }].
  // Reads the folder summaries (one query) and only the wanted bodies, at most `most`.
  async function ownSheetsInCloud(want, most = 60) {
    if (!usable() || !window.fbQuery || !window.fbWhere || !window.fbGetDocs || !window.fbCollection) throw Error("off");
    const owner = me();
    const snap = await deadline(window.fbGetDocs(window.fbQuery(window.fbCollection(window.db, COLL), window.fbWhere("by", "==", owner))));
    const out = [];
    for (const d of snap.docs || []) {
      const summary = cleanSummary(d.data(), d.id);
      if (!summary || summary.by !== owner) continue;
      for (const x of summary.sheets) {
        if (out.length >= most || !want(x.id)) continue;
        // (one that cannot be read is left out; the others are still offered)
        try {
          const body = await deadline(window.fbGetDoc(window.fbDoc(window.db, COLL, d.id, "sheets", x.id)));
          const clean = body.exists() ? cleanBody(body.data(), d.id) : null;
          if (clean) out.push({ sheetId: x.id, folder: summary.title, ...clean });
        } catch (error) {}
      }
    }
    return out;
  }
  window.StudySheetFollow = Object.freeze({
    ownSheetsInCloud,
    usable, fidOf, shareFolder, stopFolder, changed, renamed, flush,
    listFolders, follows, isFollowing, follow, unfollow, cached, refresh, byId, saveState,
    cleanSummary, cleanBody, MAX_SHEETS, TEXT_MAX,
  });
})();
