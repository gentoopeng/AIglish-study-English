// カバン (10.290): what the player has from the gacha, and what they wear. Opened from the menu.
// - Tabs for title words, card backgrounds and effects; tap one to wear it (tap again to take it off). A title
//   is a front word and a back word; the same rarity and number together are a set (セット完成, with that
//   rarity's set effect). No hints about which words go together.
// - Title words grow while worn and the study timer runs: Lv1 10 minutes, Lv2 1 hour, Lv3 3 hours, Lv4 5
//   hours, Lv5 10 hours (gacha-model.js). Time is counted here every 15 seconds, only while the timer runs
//   and the app is in front, and sent every 3 minutes (or when the app goes to the back) as an increment, so
//   two devices add up instead of overwriting each other.
// - Wearing is written in one transaction that checks the item is owned, together with the public card
//   (users/{uid}.profileCardV1: the title words with their levels, background, effect, set, how many owned),
//   which other players' screens read.
(function (root) {
  "use strict";
  const M = root.GachaModel,
    A = root.GachaArt,
    G = root.Gacha;
  if (!M || !A || !G) return;
  const SLOT = { front: "front", back: "back", bg: "bg", fx: "fx" };
  const ORDER = ["front", "back", "bg", "fx"];
  const uid = () => {
    try {
      return typeof myId !== "undefined" && myId && myId !== "GUEST-000" ? myId : "";
    } catch {
      return "";
    }
  };
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const R = { C: "c", UC: "uc", R: "r", SR: "sr" };
  const colRef = (id) => root.fbDoc(root.db, "users", id, "collection", "main");

  // ---- time worn → levels ----
  // `pending`: time worn on this device not sent yet, for the account in `owner` (another account starts at 0).
  let pending = 0,
    owner = "",
    inflight = null,
    lastTick = Date.now();
  const worn = (col) => [col.equipped.front, col.equipped.back].filter(Boolean);
  const mineNow = (id) => {
    if (owner !== id) {
      owner = id;
      pending = 0;
    }
    return pending;
  };
  // A title word's time, with what this device has not sent yet (`extra` false: without it).
  const msOf = (col, id, extra = true) => (col.items[id]?.ms || 0) + (extra && worn(col).includes(id) ? mineNow(uid()) : 0);
  const levelOf = (col, id, extra = true) => M.level(msOf(col, id, extra));
  // Sends the time worn so far. While one send is going, a second call waits for it (and then sends what is left).
  function sendTime() {
    if (inflight) return inflight.then(() => (pending >= 1000 ? sendTime() : undefined));
    const id = uid();
    mineNow(id);
    if (!id || pending < 1000 || !root.db || !root.fbSetDoc || !root.fbIncrement) return Promise.resolve();
    // (10.309) Nothing is added before this device has read (and, if needed, repaired) the collection: an increment on
    // a time the old bug wrote as a map would replace it with only what is added.
    if (G.loaded?.() !== id) return Promise.resolve();
    const col = G.mine(id),
      ids = worn(col);
    if (!ids.length) {
      pending = 0;
      return Promise.resolve();
    }
    const ms = Math.round(pending),
      was = Object.fromEntries(ids.map((x) => [x, col.items[x]?.ms || 0])),
      before = ids.map((x) => M.level(was[x])).join();
    pending = 0;
    inflight = (async () => {
      try {
        await root.fbSetDoc(colRef(id), { items: Object.fromEntries(ids.map((x) => [x, { ms: root.fbIncrement(ms) }])) }, { merge: true });
        if (uid() !== id) return;
        const next = G.mine(id);
        // Added here only when this device's copy has not been read again from the cloud meanwhile (a pull
        // or the bag's first read already brings the new time).
        let changed = false;
        for (const x of ids)
          if (next.items[x] && next.items[x].ms === was[x]) {
            next.items[x].ms += ms;
            changed = true;
          }
        if (changed) G.keep(next, id);
        // A new level shows on the public card too (what is worn now, without time not sent yet). If only this
        // fails, the time is not sent again (it is already counted).
        if (ids.map((x) => M.level(next.items[x]?.ms || 0)).join() !== before) await publish(next, id).catch(() => {});
      } catch {
        if (uid() === id && owner === id) pending += ms;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }
  function tick() {
    const now = Date.now(),
      dt = Math.min(Math.max(0, now - lastTick), 30000);
    lastTick = now;
    const id = uid();
    mineNow(id);
    try {
      if (!id || !root.StudyTime?.active?.()) return;
    } catch {
      return;
    }
    // (10.308) The first time the study timer runs in a session, this device reads its collection from the cloud once:
    // what is worn and each word's time may have changed on another device (worn there, nothing was counted here; the
    // levels shown here were older — players saw levels not growing, or going back).
    if (fresh !== id && Date.now() - freshTried > 300000) {
      freshTried = Date.now();
      Promise.resolve(G.load?.())
        .then(() => {
          if (uid() === id && G.loaded?.() === id) fresh = id;
        })
        .catch(() => {});
    }
    if (!worn(G.mine(id)).length) return;
    pending += dt;
  }
  let fresh = "",
    freshTried = 0;
  setInterval(() => {
    if (document.visibilityState !== "visible") {
      lastTick = Date.now();
      return;
    }
    tick();
    if (pending >= 180000) sendTime();
  }, 15000);
  // Going to the back: the time since the last check counts, then what there is is sent.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return void (lastTick = Date.now());
    tick();
    if (pending >= 10000) sendTime();
  });

  // ---- the public card ----
  // `extra` false: levels from the cloud's time only (for what is written).
  function card(col, eq = col.equipped, extra = true) {
    const wearing = { ...col, equipped: eq };
    const title = [eq.front, eq.back].filter(Boolean).map((x) => ({ id: x, lv: levelOf(wearing, x, extra) }));
    let badges = [];
    try {
      badges = root.Badges?.shown?.() || [];
    } catch {}
    return { v: 1, title, bg: eq.bg || null, fx: eq.fx || null, set: M.setOf(eq.front, eq.back), n: Object.keys(col.items).length, badges, at: Date.now() };
  }
  async function publish(col, id) {
    if (!root.db || !root.fbSetDoc) return;
    const value = card(col, col.equipped, false);
    await root.fbSetDoc(root.fbDoc(root.db, "users", id), { profileCardV1: value }, { merge: true });
    root.Badges?.sent?.(value.badges, id);
  }
  // After a pull: the public card's count (and nothing else) may have changed.
  // Resolves when written (rejects when it could not be).
  function refreshCard() {
    const id = uid();
    return id ? publish(G.mine(id), id) : Promise.resolve();
  }
  // What a card shows for a public card (another player's, read from the cloud: anything in it is checked) or
  // this player's collection: { title: [{ word, rarity, level }], bg, fx, set, collection }.
  const TOTAL = () => Object.values(G.catalog()).reduce((sum, r) => sum + r.all.length, 0);
  function look(pc) {
    if (!pc || typeof pc !== "object") return null;
    const raw = (Array.isArray(pc.title) ? pc.title : []).slice(0, 2);
    const words = raw
      .map((t) => {
        const it = G.describe(t?.id);
        return it && it.name && (it.kind === "front" || it.kind === "back") ? { id: it.id, kind: it.kind, word: it.name, rarity: it.rarity, level: Math.max(0, Math.min(5, Math.floor(Number(t.lv) || 0))) } : null;
      })
      .filter(Boolean);
    const front = words.find((w) => w.kind === "front"),
      back = words.find((w) => w.kind === "back");
    const title = [front, back].filter(Boolean).map(({ word, rarity, level }) => ({ word, rarity, level }));
    const ok = (x, kind) => (M.parse(x)?.kind === kind && A.item(x) ? x : null);
    const n = Math.floor(Number(pc.n));
    return {
      badges: Array.isArray(pc.badges) ? pc.badges.slice(0, 3) : [],
      title: title.length ? title : null,
      bg: ok(pc.bg, "bg"),
      fx: ok(pc.fx, "fx"),
      // The set is worked out from the words themselves, not taken from the card.
      set: front && back ? M.setOf(front.id, back.id) : null,
      collection: Number.isFinite(n) && n >= 0 ? Math.min(n, TOTAL()) : null,
    };
  }
  const mineLook = () => (uid() ? look(card(G.mine())) : null);

  // ---- wearing ----
  async function wear(slot, item) {
    const id = uid();
    if (!id) throw Error("ゲストでは使えません。ログインしてください。");
    if (root.navigator && root.navigator.onLine === false) throw Error("通信できないときは変えられません。");
    if (!root.db || !root.fbRunTransaction) throw Error("いまは変えられません。アプリを開き直してください。");
    // Time worn so far belongs to what was worn (a send already going is waited for).
    if (slot === "front" || slot === "back") {
      tick();
      await G.load?.();
      await sendTime();
      // Could not be sent: the change waits, so that time is not lost (or given to the new word).
      if (uid() === id && pending >= 1000) throw Error("通信できませんでした。少し待って、もう一度お試しください。");
      if (uid() === id) pending = 0;
    } else if (inflight) await inflight;
    let written = null;
    const next = await root.fbRunTransaction(root.db, async (tx) => {
      const ref = colRef(id),
        snap = await tx.get(ref),
        col = M.clean(snap.exists() ? snap.data() : null);
      if (item && (!col.items[item] || M.parse(item)?.kind !== slot)) throw Error("まだ持っていないものです。");
      const eq = { ...col.equipped, [slot]: item || null };
      // (10.311) A set worn for the first time is recorded (the 図鑑 shows the sets ever made).
      const key = M.setKey(eq.front, eq.back),
        fresh = key && !col.sets[key] ? { [key]: Date.now() } : null;
      tx.set(ref, { equipped: eq, ...(fresh ? { sets: fresh } : {}) }, { merge: true });
      const out = { ...col, equipped: eq, sets: { ...col.sets, ...(fresh || {}) } };
      written = card(out, eq, false);
      tx.set(root.fbDoc(root.db, "users", id), { profileCardV1: written }, { merge: true });
      return out;
    });
    if (written) root.Badges?.sent?.(written.badges, id);
    if (uid() === id) G.keep(next, id);
    return next;
  }

  // ---- the screen ----
  let dlg = null,
    tab = "title",
    // (10.324) The title tab: one side at a time, a sort and a search (the owner found the mixed grid hard to use).
    side = "front",
    sortBy = "rar",
    query = "";
  function preview() {
    const box = dlg.querySelector(".bag-preview");
    box.replaceChildren();
    const data = root.StatusBoard?.memberData?.();
    const c = data && root.ProfileCard?.render(data);
    if (c) box.append(c);
  }
  function tile(item, on, label) {
    const b = node("button", "bag-item bag-r-" + R[item.rarity]);
    b.type = "button";
    b.dataset.id = item.id;
    b.setAttribute("aria-pressed", String(on));
    b.setAttribute("aria-label", label);
    return b;
  }
  // (10.311) 図鑑: every title word, owned in its colour, the rest as ？？？; front and back words in two lists, each in
  // kana order (so their places do not tell which go together); the sets ever made, and ✦ on their words.
  let bookRarity = "SR";
  const kana = (a, b) => a.name.localeCompare(b.name, "ja");
  function book(col, host) {
    const cat = G.catalog(),
      words = M.RARITIES.flatMap((r) => cat[r].titles),
      owned = words.filter((x) => col.items[x]).length,
      setsTotal = M.RARITIES.reduce((n, r) => n + cat[r].titles.length / 2, 0),
      made = Object.keys(col.sets || {}).filter((k) => G.describe("tf" + k) && G.describe("tb" + k));
    const inSet = new Set();
    for (const k of made) inSet.add("tf" + k).add("tb" + k);
    dlg.querySelector(".bag-count").textContent = "称号 " + owned + " / " + words.length + "　セット " + made.length + " / " + setsTotal;
    const wrap = node("div", "bag-book");
    // The sets made
    const sets = node("section", "book-sets");
    sets.append(node("h3", "", "達成したセット"));
    const order = made.slice().sort((a, b) => (col.sets[b] || 0) - (col.sets[a] || 0));
    if (!order.length) sets.append(node("p", "bag-empty", "まだありません。前と後ろの組み合わせを探してみてください。"));
    for (const k of order) {
      const f = G.describe("tf" + k),
        b = G.describe("tb" + k);
      if (!f || !b) continue;
      const row = node("div", "book-set-row book-r-" + R[f.rarity]);
      row.append(node("span", "book-rar", f.rarity), node("span", "bag-word gt-" + R[f.rarity], f.name + b.name), node("span", "book-fx", A.SET_NAME[f.rarity]));
      sets.append(row);
    }
    // The words, by rarity
    const chips = node("div", "book-chips");
    for (const r of M.RARITIES.slice().reverse()) {
      const b = node("button", "book-chip");
      b.type = "button";
      b.textContent = r;
      b.setAttribute("aria-pressed", String(r === bookRarity));
      b.onclick = () => {
        bookRarity = r;
        list();
      };
      chips.append(b);
    }
    const lists = node("div", "book-lists");
    for (const kind of ["front", "back"]) {
      const ids = cat[bookRarity].titles.filter((x) => M.parse(x).kind === kind),
        have = ids.filter((x) => col.items[x]).map(G.describe).sort(kana),
        missing = ids.length - have.length;
      const colEl = node("section", "book-col");
      colEl.append(node("h3", "", (kind === "front" ? "前の言葉" : "後ろの言葉") + "　" + have.length + " / " + ids.length));
      const grid = node("div", "book-grid");
      for (const it of have) {
        const cell = node("span", "book-word gt-" + R[it.rarity] + (inSet.has(it.id) ? " is-set" : ""), it.name);
        if (inSet.has(it.id)) cell.title = "セット達成";
        cell.append(node("small", "", "Lv" + levelOf(col, it.id)));
        grid.append(cell);
      }
      for (let i = 0; i < missing; i++) grid.append(node("span", "book-word is-missing", "？？？"));
      colEl.append(grid);
      lists.append(colEl);
    }
    wrap.append(sets, chips, lists);
    host.append(wrap);
  }
  function list() {
    const col = G.mine(),
      host = dlg.querySelector(".bag-list");
    host.replaceChildren();
    if (tab === "book") return book(col, host);
    const owned = Object.keys(col.items)
      .map(G.describe)
      .filter(Boolean)
      .sort((a, b) => M.rank(b.rarity) - M.rank(a.rarity) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || M.parse(a.id).index - M.parse(b.id).index);
    const total = Object.values(G.catalog()).reduce((s, r) => s + r.all.length, 0);
    dlg.querySelector(".bag-count").textContent = "集めた数 " + owned.length + " / " + total;
    if (tab === "title") return titles(col, owned, host);
    const items = owned.filter((x) => x.kind === tab);
    if (!items.length) {
      host.append(node("p", "bag-empty", "まだありません。カジノのガチャで手に入ります。"));
      return;
    }
    const grid = node("div", "bag-grid is-" + tab);
    for (const it of items) {
      const on = col.equipped[SLOT[it.kind]] === it.id;
      if (tab === "title") {
        const lv = levelOf(col, it.id),
          ms = msOf(col, it.id),
          need = M.LEVELS[lv],
          was = lv ? M.LEVELS[lv - 1] : 0;
        const b = tile(it, on, it.name + "（" + (it.kind === "front" ? "前" : "後") + "・" + it.rarity + "・Lv" + lv + "）" + (on ? "を外す" : "をつける"));
        const word = node("span", "bag-word gt-" + R[it.rarity], it.name);
        const meta = node("span", "bag-meta", (it.kind === "front" ? "前" : "後") + "　Lv" + lv);
        const bar = node("span", "bag-bar");
        const fill = node("i");
        fill.style.width = (need ? Math.min(100, ((ms - was) / (need - was)) * 100) : 100).toFixed(0) + "%";
        bar.append(fill);
        b.append(word, meta, bar);
        b.onclick = () => choose(it.kind, on ? null : it.id);
        grid.append(b);
      } else {
        const b = tile(it, on, it.name + "（" + it.rarity + "）" + (on ? "を外す" : "をつける"));
        const pic = node("span", "bag-pic");
        if (it.kind === "bg") A.paint(pic, { bg: it.id, shade: false });
        else {
          pic.classList.add("is-plain");
          A.paint(pic, { fx: it.id });
        }
        b.append(pic, node("span", "bag-name", it.name), node("span", "bag-rar", it.rarity));
        b.onclick = () => choose(it.kind, on ? null : it.id);
        grid.append(b);
      }
    }
    host.append(grid);
  }
  // (10.324) The title tab: 前の言葉 / 後ろの言葉, what is worn first, a sort (rarity, level, kana) and a search; slim rows.
  function titles(col, owned, host) {
    const ctl = node("div", "bag-tctl"),
      seg = node("div", "bag-side");
    seg.setAttribute("role", "tablist");
    for (const [k, label] of [["front", "前の言葉"], ["back", "後ろの言葉"]]) {
      const n = owned.filter((x) => x.kind === k).length;
      const b = node("button", "", label + " " + n);
      b.type = "button";
      b.dataset.bagSide = k;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(side === k));
      b.onclick = () => {
        side = k;
        list();
      };
      seg.append(b);
    }
    const tools = node("div", "bag-ttools"),
      search = node("input", "bag-search"),
      sort = node("select", "bag-sort");
    search.type = "search";
    search.placeholder = "言葉で探す";
    search.setAttribute("aria-label", "称号の言葉で探す");
    search.value = query;
    for (const [v, label] of [["rar", "レア度順"], ["lv", "レベル順"], ["kana", "あいうえお順"]]) {
      const o = node("option", "", label);
      o.value = v;
      sort.append(o);
    }
    sort.value = sortBy;
    sort.setAttribute("aria-label", "並べ方");
    tools.append(search, sort);
    ctl.append(seg, tools);
    const rowsEl = node("div", "bag-tlist");
    const rows = () => {
      rowsEl.replaceChildren();
      const worn = col.equipped[SLOT[side]];
      const q = query.trim().toLowerCase();
      const items = owned
        .filter((x) => x.kind === side && (!q || String(x.name).toLowerCase().includes(q)))
        .sort((a, b) => (b.id === worn) - (a.id === worn) || (sortBy === "lv" ? levelOf(col, b.id) - levelOf(col, a.id) || msOf(col, b.id) - msOf(col, a.id) : 0) || (sortBy === "kana" ? kana(a, b) : 0) || M.rank(b.rarity) - M.rank(a.rarity) || kana(a, b));
      if (!items.length) {
        rowsEl.append(node("p", "bag-empty", q ? "見つかりません。" : "まだありません。カジノのガチャで手に入ります。"));
        return;
      }
      for (const it of items) {
        const on = worn === it.id,
          lv = levelOf(col, it.id),
          ms = msOf(col, it.id),
          need = M.LEVELS[lv],
          was = lv ? M.LEVELS[lv - 1] : 0;
        const b = tile(it, on, it.name + "（" + (it.kind === "front" ? "前" : "後") + "・" + it.rarity + "・Lv" + lv + "）" + (on ? "を外す" : "をつける"));
        b.classList.add("bag-trow");
        const word = node("span", "bag-word gt-" + R[it.rarity], it.name);
        const rar = node("span", "bag-trar", it.rarity);
        const lvEl = node("span", "bag-tlv", "Lv" + lv);
        const bar = node("span", "bag-bar");
        const fill = node("i");
        fill.style.width = (need ? Math.min(100, ((ms - was) / (need - was)) * 100) : 100).toFixed(0) + "%";
        bar.append(fill);
        b.append(rar, word, lvEl, bar);
        if (on) b.append(node("span", "bag-tworn", "つけている"));
        b.onclick = () => choose(it.kind, on ? null : it.id);
        rowsEl.append(b);
      }
    };
    search.oninput = () => {
      query = search.value;
      rows();
    };
    sort.onchange = () => {
      sortBy = sort.value;
      rows();
    };
    rows();
    host.append(ctl, rowsEl);
  }
  function setLine() {
    const col = G.mine(),
      s = M.setOf(col.equipped.front, col.equipped.back),
      el = dlg.querySelector(".bag-set");
    el.textContent = s ? "セット完成　" + A.SET_NAME[s] : "";
    el.hidden = !s;
  }
  function draw() {
    if (!dlg?.open) return;
    for (const t of dlg.querySelectorAll("[data-bag-tab]")) t.setAttribute("aria-selected", String(t.dataset.bagTab === tab));
    preview();
    setLine();
    list();
  }
  // (10.310) The moment a set is made: a flash, 「セット完成」 and the effect's name, and a burst of sparkles.
  const SET_COL = { C: "rgba(235,240,248,.9)", UC: "rgba(150,200,228,.95)", R: "rgba(243,214,143,.95)", SR: "rgba(220,200,255,.95)" };
  const SET_SPARK = { C: ["#ffffff"], UC: ["#cfe7f5", "#ffffff"], R: ["#ffe7a8", "#f3d68f", "#ffffff"], SR: ["#ffb3c1", "#ffe3a3", "#bff2d0", "#b9dcff", "#dcc6ff"] };
  function celebrate(set) {
    // (Codex, PR #671) Not with 画面の動き：なし (the card still shows the set).
    if (document.documentElement.getAttribute("data-motion") === "off") return;
    const box = node("div", "set-burst");
    box.setAttribute("role", "status");
    box.style.setProperty("--set", SET_COL[set] || SET_COL.C);
    const words = node("b", "", "セット完成");
    words.append(node("small", "", (A.SET_NAME?.[set] || "") + "（" + set + "）"));
    box.append(words);
    const cols = SET_SPARK[set] || SET_SPARK.C,
      n = { C: 16, UC: 24, R: 32, SR: 44 }[set] || 16;
    for (let i = 0; i < n; i++) {
      const s = node("i", "", "✦"),
        a = (i / n) * Math.PI * 2,
        r = 90 + Math.random() * 160;
      s.style.cssText = "--c:" + cols[i % cols.length] + ";--s:" + (10 + Math.random() * 16) + "px;--x:" + Math.cos(a) * r + "px;--y:" + Math.sin(a) * r + "px;--d:" + Math.random() * 0.25 + "s";
      box.append(s);
    }
    (dlg?.open ? dlg : document.body).append(box);
    setTimeout(() => box.remove(), 2800);
  }
  async function choose(slot, item) {
    const msg = dlg.querySelector(".bag-msg");
    msg.hidden = true;
    dlg.classList.add("is-busy");
    const pairOf = (e) => (e && M.setOf(e.front, e.back) ? e.front + "|" + e.back : "");
    const had = pairOf(G.mine().equipped);
    try {
      const next = await wear(slot, item);
      const now = next ? M.setOf(next.equipped.front, next.equipped.back) : null;
      if (now && pairOf(next.equipped) !== had) celebrate(now);
    } catch (error) {
      msg.textContent = error?.message && /[぀-ヿ一-鿿]/.test(error.message) ? error.message : "変えられませんでした。もう一度お試しください。";
      msg.hidden = false;
    } finally {
      dlg?.classList.remove("is-busy");
      draw();
    }
  }
  function open() {
    if (dlg?.open) return;
    if (!dlg) {
      dlg = node("dialog", "bag-screen");
      dlg.setAttribute("aria-label", "カバン");
      dlg.innerHTML =
        '<header class="bag-top"><h2>カバン</h2><span class="bag-count"></span><button type="button" class="bag-close" aria-label="とじる">×</button></header><div class="bag-preview"></div><p class="bag-set" hidden></p><div class="bag-tabs" role="tablist"><button type="button" role="tab" data-bag-tab="title">称号</button><button type="button" role="tab" data-bag-tab="bg">背景</button><button type="button" role="tab" data-bag-tab="fx">エフェクト</button><button type="button" role="tab" data-bag-tab="book">図鑑</button></div><p class="bag-msg" role="status" hidden></p><div class="bag-list"></div>';
      dlg.querySelector(".bag-close").onclick = () => dlg.close();
      for (const t of dlg.querySelectorAll("[data-bag-tab]"))
        t.onclick = () => {
          tab = t.dataset.bagTab;
          draw();
        };
      document.body.append(dlg);
    }
    try {
      root.toggleSidebar?.(false);
    } catch {}
    dlg.showModal();
    draw();
    if (!uid()) {
      const msg = dlg.querySelector(".bag-msg");
      msg.textContent = "ゲストでは使えません。ログインすると、ガチャで手に入れたものがここに入ります。";
      msg.hidden = false;
    }
    G.load().then(() => {
      // (10.311) A set already worn before sets were recorded: recorded once now.
      const id = uid(),
        col = G.mine(id),
        key = id && M.setKey(col.equipped.front, col.equipped.back);
      if (key && !col.sets[key] && G.loaded?.() === id && root.fbSetDoc) {
        const at = Date.now();
        root
          .fbSetDoc(colRef(id), { sets: { [key]: at } }, { merge: true })
          .then(() => {
            if (uid() !== id) return;
            const next = G.mine(id);
            next.sets = { ...next.sets, [key]: at };
            G.keep(next, id);
          })
          .catch(() => {});
      }
      draw();
    });
  }
  root.addEventListener("aiglish-collection", () => dlg?.open && !dlg.classList.contains("is-busy") && draw());
  root.Bag = Object.freeze({ open, wear, look, mine: mineLook, card, sendTime, refreshCard, _pending: () => pending });
})(window);
