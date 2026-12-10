// みんなの暗記シート (10.247): a player shares a sheet with everyone, and others add a copy to their own sheets.
//  sharedStudySheets/{by}__{sheetId}: { v, by, name, title, text, choices, at }. Sharing again replaces it (the latest text);
//  stopping deletes it. Copies already made by others stay theirs.
//  - Costs: nothing is read until the list is opened (20 a page, newest first; kept 10 minutes in this session).
//  - Rules are open, so every guard here is a courtesy: what comes back is checked and cut to size before it is used.
(function () {
  "use strict";
  const COLLECTION = "sharedStudySheets",
    PAGE = 20,
    TEXT_MAX = 20000,
    TTL = 10 * 60 * 1000;
  const me = () => (typeof myId === "string" ? myId : "");
  const signedIn = () => !!me() && me() !== "GUEST-000";
  const nameNow = () => String((window.SelfIdentity && window.SelfIdentity.name(me(), typeof myName === "string" ? myName : "")) || (typeof myName === "string" ? myName : ""));
  const reachable = () => !!(window.db && window.fbDoc && window.fbGetDocs && window.fbCollection && window.fbSetDoc);
  const usable = () => signedIn() && reachable();
  const mineKey = () => "aiglish_sheet_shared_" + me();
  const jsonGet = (key, fallback) => {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      return v == null ? fallback : v;
    } catch {
      return fallback;
    }
  };
  const jsonSet = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  };
  const deadline = (task, ms = 10000) => Promise.race([task, new Promise((_, no) => setTimeout(() => no(Error("時間がかかりすぎています。通信を確かめてください。")), ms))]);
  const docId = (by, sheetId) => (String(by) + "__" + String(sheetId)).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 300);
  // The sheets this account shared: { sheetId: { key, at } }.
  const mine = () => {
    const v = jsonGet(mineKey(), {});
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  };
  const isShared = (sheetId) => !!mine()[sheetId];

  // A shared sheet as read back (anyone could have written it): cut to size, no markup, choices kept small.
  function clean(data, key) {
    if (!data || typeof data !== "object" || data.v !== 1) return null;
    const text = typeof data.text === "string" ? data.text.slice(0, TEXT_MAX) : "";
    if (!text.trim() || !/「[^」]+」/.test(text)) return null;
    const choices = Object.create(null);
    if (data.choices && typeof data.choices === "object" && !Array.isArray(data.choices))
      for (const [word, list] of Object.entries(data.choices).slice(0, 300)) {
        if (!Array.isArray(list) || !word || word.length > 60 || /^__.*__$/.test(word) || word === "constructor" || word === "prototype") continue;
        choices[word] = list.filter((v) => typeof v === "string" && v.trim()).map((v) => v.slice(0, 60)).slice(0, 8);
      }
    return {
      key: String(key),
      by: String(data.by || "").slice(0, 128),
      name: String(data.name || "名前なし").slice(0, 30),
      title: String(data.title || "無題のシート").slice(0, 80),
      text,
      choices,
      at: Number(data.at) || 0,
      count: (text.match(/「[^」]+」/g) || []).length,
    };
  }

  // Shares a sheet (or shares it again with its latest text). "ok", "big" (too long), "off" (not signed in / offline).
  async function share(sheet) {
    if (!usable()) return "off";
    const text = String(sheet?.text || "");
    if (text.length > TEXT_MAX) return "big";
    const key = docId(me(), sheet.id);
    await deadline(
      window.fbSetDoc(window.fbDoc(window.db, COLLECTION, key), {
        v: 1,
        by: me(),
        name: nameNow().slice(0, 30),
        title: String(sheet.title || "無題のシート").slice(0, 80),
        text,
        choices: sheet.choices && typeof sheet.choices === "object" ? sheet.choices : {},
        at: Date.now(),
      }),
    );
    jsonSet(mineKey(), { ...mine(), [sheet.id]: { key, at: Date.now(), name: nameNow() } });
    pages = { items: [], cursor: null, done: false, at: 0 };
    return "ok";
  }
  async function unshare(sheetId) {
    const entry = mine()[sheetId];
    if (!entry || !window.fbDeleteDoc) throw Error("この端末で共有したシートではありません。");
    await deadline(window.fbDeleteDoc(window.fbDoc(window.db, COLLECTION, entry.key)));
    const next = mine();
    delete next[sheetId];
    jsonSet(mineKey(), next);
    pages.items = pages.items.filter((s) => s.key !== entry.key);
  }

  // 10.271: one shared sheet as it is now (for the copies other players added: they follow the original). The sheet,
  // null when it is no longer shared, undefined when it could not be read (offline, not signed in).
  async function fetchOne(key) {
    if (!usable() || !window.fbGetDoc || !key) return undefined;
    const snap = await deadline(window.fbGetDoc(window.fbDoc(window.db, COLLECTION, String(key))));
    return snap && snap.exists() ? clean(snap.data(), key) : null;
  }

  // 10.274: the sheets this account shared with everyone, as the cloud has them (to give back sheets lost on this device:
  // 10.271 could save an old list over the sheets). [{ sheetId, ...sheet }]; rejects on a network failure.
  async function mineInCloud() {
    // (not ready yet: rejects, so the caller looks again later rather than taking "nothing" for an answer)
    if (!usable() || !window.fbQuery || !window.fbWhere || !window.fbGetDocs) throw Error("off");
    const snap = await deadline(window.fbGetDocs(window.fbQuery(window.fbCollection(window.db, COLLECTION), window.fbWhere("by", "==", me()))));
    const prefix = docId(me(), ""),
      out = [];
    for (const d of snap.docs || []) {
      const item = clean(d.data(), d.id);
      if (!item || item.by !== me() || String(d.id).indexOf(prefix) !== 0) continue;
      out.push({ ...item, sheetId: String(d.id).slice(prefix.length) });
    }
    return out;
  }

  let pages = { items: [], cursor: null, done: false, at: 0 };
  // The next page of shared sheets, newest first: { items, done }. Rejects on a network or quota failure.
  async function list(more) {
    if (!usable() || !window.fbQuery || !window.fbOrderBy || !window.fbLimit) return { items: [], done: true };
    if (!more && pages.at && Date.now() - pages.at < TTL && pages.items.length) return { items: pages.items.slice(), done: pages.done };
    if (!more) pages = { items: [], cursor: null, done: false, at: 0 };
    if (pages.done) return { items: pages.items.slice(), done: true };
    const clauses = [window.fbOrderBy("at", "desc")];
    if (pages.cursor && window.fbStartAfter) clauses.push(window.fbStartAfter(pages.cursor));
    clauses.push(window.fbLimit(PAGE));
    const snap = await deadline(window.fbGetDocs(window.fbQuery(window.fbCollection(window.db, COLLECTION), ...clauses)));
    const docs = snap.docs || [];
    for (const d of docs) {
      const item = clean(d.data(), d.id);
      if (item && !pages.items.some((x) => x.key === item.key)) pages.items.push(item);
    }
    pages.cursor = docs.length ? docs[docs.length - 1] : pages.cursor;
    pages.done = docs.length < PAGE;
    pages.at = Date.now();
    return { items: pages.items.slice(), done: pages.done };
  }

  // (10.261) After the player changes their name, the sheets they shared show the new one: only the name is written,
  // and only for sheets shared with another name.
  let renaming = false;
  async function syncNames() {
    if (renaming || !usable()) return;
    renaming = true;
    try {
      const now = nameNow().slice(0, 30);
      for (const [sheetId, entry] of Object.entries(mine())) {
        if (!entry || !entry.key || (entry.name || "").slice(0, 30) === now) continue;
        try {
          await deadline(window.fbSetDoc(window.fbDoc(window.db, COLLECTION, entry.key), { name: now }, { merge: true }));
          jsonSet(mineKey(), { ...mine(), [sheetId]: { ...entry, name: now } });
        } catch {
          break;
        }
      }
    } finally {
      renaming = false;
    }
  }
  window.addEventListener("aiglish-profile-changed", () => syncNames());
  window.addEventListener("learning-data-ready", () => setTimeout(() => syncNames(), 6000));

  window.StudySheetShare = Object.freeze({ usable, isShared, share, unshare, list, clean, fetchOne, mineInCloud, TEXT_MAX });
})();
