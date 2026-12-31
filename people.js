(function () {
  const WEEK = 7 * 86400000;
  function timestamp(value) {
    if (value && typeof value.toMillis === "function") return value.toMillis();
    if (value && typeof value.seconds === "number") return value.seconds * 1000;
    return typeof value === "number" ? value : Date.parse(value || "") || 0;
  }
  function active(doc, now) {
    const stats = window.StudyTimeModel.readStats(doc),
      time = timestamp(
        doc.lastActiveAt ||
          stats.lastLoginAt ||
          doc.lastLoginAt ||
          doc.updatedAt,
      );
    return time > 0 && time <= now && now - time <= WEEK;
  }
  // Active within the last 15 minutes (the app checks in every 5 minutes while open).
  const ONLINE = 15 * 60000;
  function online(time, now = Date.now()) {
    return time > 0 && time <= now + 60000 && now - time <= ONLINE;
  }
  // A small green dot on an avatar for someone online.
  function onlineDot(avatar, time) {
    avatar.querySelector(".online-dot")?.remove();
    if (!online(time)) return avatar;
    const dot = document.createElement("span");
    dot.className = "online-dot";
    dot.setAttribute("role", "img");
    dot.setAttribute("aria-label", "オンライン");
    avatar.classList.add("has-online-dot");
    avatar.append(dot);
    return avatar;
  }
  window.PeopleModel = { timestamp, active, online, onlineDot };
  let owner = "",
    users = [],
    loadedAt = 0,
    shownFromCache = false,
    pending = null,
    cacheVersion = 0,
    deletedIds = new Set();
  const uid = () => myId || "GUEST-000";
  // The list as last loaded is kept on the device, so the tab shows it at once on the next
  // launch while a fresh copy loads behind it. Photos are dropped from the copy if it gets big.
  const listName = (id) => "aiglish_people_list_" + id;
  function keepList(id, list, removed) {
    try {
      let text = JSON.stringify({ at: Date.now(), users: list, deleted: [...removed] });
      if (text.length > 1500000) text = JSON.stringify({ at: Date.now(), users: list.map((p) => ({ ...p, avatar: "" })), deleted: [...removed] });
      localStorage.setItem(listName(id), text);
    } catch {}
  }
  function keptList(id) {
    try {
      const saved = JSON.parse(localStorage.getItem(listName(id)) || "null");
      if (!saved || !Array.isArray(saved.users)) return null;
      return { users: saved.users.filter((p) => p && typeof p.id === "string"), deleted: new Set(Array.isArray(saved.deleted) ? saved.deleted : []) };
    } catch {
      return null;
    }
  }
  const detailCache = new Map(),
    detailJobs = new Map();
  async function detailSnapshot(id, fresh = false) {
    const key = uid() + "\n" + id,
      account = uid(),
      version = cacheVersion,
      cached = detailCache.get(key);
    // (10.303) Opening a profile always reads the latest document: the copy kept for
    // five minutes only paints the first moment, it must not be the final answer
    // (another player's study time looked frozen for those five minutes).
    if (!fresh && id !== account && cached && Date.now() - cached.at < 300000)
      return cached.snap;
    if (detailJobs.has(key)) return detailJobs.get(key);
    const task = (async () => {
      const snap = await window.fbGetDoc(window.fbDoc(window.db, "users", id));
      if (account === uid() && version === cacheVersion && snap.exists())
        window.ProfileIdentityCache?.remember(id, snap.data());
      // A missing document is not kept: reopening the profile reads again instead of
      // showing 見つかりません for five minutes (10.300).
      if (account === uid() && version === cacheVersion && id !== account && snap.exists()) {
        detailCache.delete(key);
        detailCache.set(key, { at: Date.now(), snap });
        while (detailCache.size > 3)
          detailCache.delete(detailCache.keys().next().value);
      }
      return snap;
    })();
    detailJobs.set(key, task);
    try {
      return await task;
    } finally {
      if (detailJobs.get(key) === task) detailJobs.delete(key);
    }
  }
  // Only the newest profile opened may fill its dialog: a slow read for the person before
  // must never land on (or stay on) the person now shown (10.300).
  let detailGeneration = 0;
  // The user list keeps only the last-active time of each person, so a profile cannot be
  // drawn from it: drawn anyway, every person first showed the same card of zeroes until
  // their document arrived (and for good when the read failed). A document counts as a
  // profile only when it carries profile fields.
  const isProfileDoc = (doc) =>
    !!doc &&
    ["playerName", "userStats", "statistics", "user_stats", "stats", "userStatsJson", "studyPoints", "profileCardV1", "learningRankingV2Json"].some(
      (key) => doc[key] !== undefined,
    );
  // A profile comes up at once: from a copy read moments ago when there is one, otherwise
  // as that person's name with 読み込み中… (never a card of zeroes, never the person
  // before). The latest copy (and, for this player, the latest ranking) fills it when it
  // arrives; a failed or missing read leaves that person's own name and a note.
  // extra (10.303): { placeText, rows } from the ranking a tap came from — the place
  // line (合計勉強時間 · 3位) and records the card does not show (casino records).
  async function detail(person, extra = {}) {
    const account = uid(),
      version = cacheVersion,
      generation = ++detailGeneration;
    if (person.doc?.deleted) return deleted();
    const dialog = window.openLibraryDialog(
      "プロフィール",
      '<div class="people-detail-person"></div><dl class="people-detail-data"></dl><div class="library-editor-actions"><button type="button" data-library-close>閉じる</button></div>',
    );
    dialog.querySelector(".library-editor-eyebrow").textContent = "";
    const current = () =>
      generation === detailGeneration &&
      uid() === account &&
      version === cacheVersion &&
      dialog.isConnected;
    const cached =
      person.id !== account
        ? detailCache.get(account + "\n" + person.id)
        : null;
    let shownDoc =
      cached && Date.now() - cached.at < 300000 && cached.snap.exists()
        ? cached.snap.data()
        : isProfileDoc(person.doc)
          ? person.doc
          : null;
    if (shownDoc?.deleted) return deleted();
    fill(dialog, person, shownDoc || {}, shownDoc ? "ready" : "loading", extra);
    if (!window.db || !window.fbGetDoc) {
      if (!shownDoc && current()) fill(dialog, person, {}, "failed", extra);
      return;
    }
    let snap = null,
      failed = false;
    try {
      [snap] = await Promise.all([
        detailSnapshot(person.id, true),
        person.id === account ? window.LearningRanking.sync() : null,
      ]);
    } catch (error) {
      failed = true;
      console.warn("最新のプロフィールを取得できませんでした", error);
    }
    if (!current()) return;
    if (snap?.exists()) {
      const latest = snap.data();
      if (latest.deleted) {
        window.closeLibraryDialog?.();
        return deleted();
      }
      fill(dialog, person, latest, "ready", extra);
    } else if (!shownDoc) {
      // Nothing of this person's was ever shown: say so under their own name instead of
      // leaving a card of zeroes (or the person before) in place.
      fill(dialog, person, {}, failed ? "failed" : "missing", extra);
    }
  }
  function deleted() {
    window.openLibraryDialog(
      "削除済み",
      '<p>このアカウントは削除されています。</p><button type="button" data-library-close>閉じる</button>',
    );
  }
  // The days in a row with a minute or more of study, up to today (or yesterday), from the profile's calendar.
  function streakOf(stats, now = Date.now()) {
    const M = window.StudyTimeModel,
      days = stats?.study_calendar_v2?.days;
    if (!M || !days || typeof days !== "object") return 0;
    const day = (t) => M.dateKey(t),
      ms = (t) => M.dayMilliseconds(days[day(t)]);
    let at = now,
      n = 0;
    if (ms(at) < 60000) at -= 86400000;
    while (ms(at) >= 60000 && n < 3660) {
      n++;
      at -= 86400000;
    }
    return n;
  }
  function card(person, doc) {
    try {
      const stats = window.StudyTimeModel.readStats(doc),
        now = Date.now(),
        look = window.Bag?.look?.(doc.profileCardV1) || null;
      let custom = {};
      try {
        custom = JSON.parse(doc.profileCustomizationJson || "{}") || {};
      } catch {}
      const active = timestamp(doc.lastActiveAt || stats.lastLoginAt || doc.updatedAt || person.timestamp);
      const el = window.ProfileCard.render({
        name: doc.playerName || person.name,
        photo: doc.avatar || person.avatar || "",
        appearance: doc.profileCustomizationJson || null,
        kakizome: window.NewYear?.goalOf?.(custom) || "",
        title: look?.title || null,
        bg: look?.bg || null,
        fx: look?.fx || null,
        set: look?.set || null,
        place: null,
        today: window.StudyTimeModel.rankingSeconds(stats, "daily", now) * 1000,
        streak: streakOf(stats, now),
        total: window.StudyTimeModel.rankingSeconds(stats, "total", now) * 1000,
        points: person.id === uid() ? window.StudyPoints?.balance?.() ?? null : Number.isFinite(Number(doc.studyPoints)) ? Number(doc.studyPoints) : null,
        collection: look?.collection > 0 ? look.collection : null,
        badges: window.Badges?.icons?.(doc.profileCardV1?.badges) || [],
        tangon: window.Tangon?.valid?.(custom.tangon) ? custom.tangon : "auto",
        online: !!active && now - active < 15 * 60000,
      });
      el.classList.add("people-card");
      return el;
    } catch (error) {
      console.warn("カードを作れませんでした", error);
      return null;
    }
  }
  // state: "ready" (this person's document is in hand), "loading", "failed" or "missing".
  // Anything but ready shows this person's own name and a note, never a card of zeroes.
  function fill(dialog, person, doc, state, extra = {}) {
    const account = uid(),
      ready = state === "ready",
      stats = window.StudyTimeModel.readStats(doc),
      time = timestamp(
        doc.lastActiveAt ||
          stats.lastLoginAt ||
          doc.updatedAt ||
          person.timestamp,
      );
    const header = dialog.querySelector(".people-detail-person"),
      list = dialog.querySelector("dl"),
      name = document.createElement("h3");
    header.replaceChildren();
    list.replaceChildren();
    dialog.querySelector(".people-loans")?.remove();
    // (10.291) The player's card (the same card as on your own status tab: what they wear from the gacha, their
    // Tangon, their numbers) in place of the icon and name. Made from the profile already read (no other read).
    const shown = ready && window.ProfileCard && card(person, doc);
    if (shown) header.append(shown);
    else {
      window.RankingVisuals.name(name, doc.playerName || person.name);
      header.append(
        window.RankingVisuals.avatar(
          doc.avatar || person.avatar,
          doc.playerName || person.name,
        ),
        name,
      );
      if (!ready) {
        const note = document.createElement("p");
        note.className = "people-detail-note";
        note.textContent =
          state === "loading"
            ? "読み込み中…"
            : state === "missing"
              ? "このユーザーの記録が見つかりませんでした。"
              : "読み込めませんでした。開き直すと再取得します。";
        header.append(note);
      }
    }
    if (extra.placeText) {
      const place = document.createElement("p");
      place.className = "people-detail-place";
      place.textContent = extra.placeText;
      header.append(place);
    }
    const ranking = window.LearningRankingModel.merge(
      window.LearningRankingModel.fromProfile(doc),
      person.id === account ? window.LearningRanking.snapshot() : null,
    );
    const later = (value) =>
      state === "loading" ? "…" : ready ? value : "—";
    // (10.296) What the card already shows (ポイント・合計) is not repeated in the list below it;
    // without a card the list keeps them, so nothing is lost. Before the document arrives
    // they are unknown, so they are left out rather than shown as zeroes.
    [
      ...(shown || !ready
        ? []
        : [["ポイント", (person.id === account ? window.StudyPoints?.balance() || 0 : Number(doc.studyPoints) || 0).toLocaleString("ja-JP") + "pt"]]),
      ["ID", person.id],
      [
        "最終アクティブ",
        state === "loading"
          ? "…"
          : time
            ? new Date(time).toLocaleString("ja-JP")
            : "記録なし",
      ],
      ...(shown || !ready
        ? []
        : [
            [
              "合計勉強時間",
              later(Math.floor(
                window.StudyTimeModel.rankingSeconds(stats, "total", Date.now()) / 60,
              ) + "分"),
            ],
          ]),
      // (10.303) 総獲得ポイント was only in the ranking's old 学習記録 dialog; the card
      // shows the balance, not the lifetime total, so it belongs in this list.
      ...(ready && doc.earnedPoints != null && Number.isFinite(Number(doc.earnedPoints))
        ? [["総獲得ポイント", Number(doc.earnedPoints).toLocaleString("ja-JP") + "pt"]]
        : []),
      ["理解度の記録", later(window.LearningRankingModel.wordCount(ranking) + "語")],
      ["フラッシュ", later(window.LearningRankingModel.flashCount(ranking) + "回")],
      ...(Array.isArray(extra.rows) ? extra.rows : []),
      ...(person.id !== account && window.DuelRecords?.get(person.id)
        ? [["対戦成績", (() => { const r = window.DuelRecords.get(person.id); return r.w + "勝" + r.l + "敗" + (r.d ? r.d + "分" : ""); })()]]
        : []),
    ].forEach(([label, value]) => {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      list.append(dt, dd);
    });
    // Book progress lives in the book's own detail popup now (10.184), not on profiles.
    // The friend add/remove box left profiles in 10.241 with the friend feature; the
    // friend list data itself still syncs (syncFriends below) for compatibility.
  }
  // Friends (10.162): add or remove this person here, and see whether they have added you too (friends both ways
  // see each other's stamps in the store).
  const isFriend = (id) => (myFriendList || []).some((f) => f.code === id);
  const hasMe = (doc) => (Array.isArray(doc?.friendList) ? doc.friendList : []).some((f) => String(f?.code ?? f ?? "") === uid());
  async function saveFriends() {
    localStorage.setItem("core_v4_friend_list", JSON.stringify(myFriendList));
    window.queueBackgroundSave?.();
    userStats.friends_count = myFriendList.length;
    window.dispatchEvent(new Event("friends-changed"));
    await window.saveUserStats?.();
    window.checkAndRewardTitleBonusXP?.();
    window.sortAndRenderFriendList?.();
  }
  function friendBox(dialog, person, doc, loading) {
    dialog.querySelector(".people-friend-box")?.remove();
    const account = uid();
    if (person.id === account || account === "GUEST-000" || doc?.deleted) return;
    const box = document.createElement("div"),
      state = document.createElement("p"),
      button = document.createElement("button");
    box.className = "people-friend-box";
    state.className = "people-friend-state";
    button.type = "button";
    const draw = () => {
      const mine = isFriend(person.id),
        theirs = hasMe(doc);
      state.textContent = loading ? "…" : mine && theirs ? "お互いにフレンドです" : mine ? "フレンドです（相手はまだ追加していません）" : theirs ? "相手はあなたをフレンドに追加しています" : "";
      button.textContent = mine ? "フレンドを外す" : "フレンドに追加";
      button.className = mine ? "people-friend-remove" : "people-friend-add";
    };
    button.onclick = async () => {
      if (uid() !== account) return;
      button.disabled = true;
      try {
        if (isFriend(person.id)) {
          if (!confirm("このフレンドを外しますか？")) return;
          myFriendList = myFriendList.filter((f) => f.code !== person.id);
        } else {
          myFriendList.push({
            code: person.id,
            name: doc.playerName || person.name || person.id,
            title: doc.selectedTitle || "称号なし",
            avatar: "👤",
            customAvatar: doc.avatar || person.avatar || "",
            level: 1,
            studyTime: 0,
            lastLoginStr: "",
            timestamp: Date.now(),
          });
        }
        draw();
        await saveFriends();
      } catch (error) {
        console.warn("フレンドを保存できませんでした", error);
      } finally {
        button.disabled = false;
        draw();
      }
    };
    draw();
    box.append(state, button);
    dialog.querySelector(".library-editor-actions")?.before(box);
  }
  // "たった今", "12分前", "3時間前", "2日前".
  function ago(time, now = Date.now()) {
    if (!time) return "";
    const minutes = Math.max(0, Math.floor((now - time) / 60000));
    if (minutes < 1) return "たった今";
    if (minutes < 60) return minutes + "分前";
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + "時間前";
    return Math.floor(hours / 24) + "日前";
  }
  const studied = (seconds) => {
    const minutes = Math.floor((seconds || 0) / 60);
    return minutes >= 60 ? Math.floor(minutes / 60) + "時間" + (minutes % 60 ? (minutes % 60) + "分" : "") : minutes + "分";
  };
  function row(person) {
    const wrapper = document.createElement("div");
    wrapper.className = "people-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "people-profile-button";
    button.setAttribute("aria-label", person.name + "のプロフィール");
    const name = document.createElement("span");
    name.className = "people-name";
    window.RankingVisuals.name(
      name,
      person.name,
      person.doc && person.doc.profileCustomizationJson,
    );
    button.append(
      onlineDot(
        window.RankingVisuals.avatar(
          person.avatar,
          person.name,
          person.doc && person.doc.profileCustomizationJson,
        ),
        person.id === uid() ? 0 : person.timestamp,
      ),
      name,
    );
    // Under the name: online or how long ago, today's study time, and a friend mark.
    const isOnline = person.id !== uid() && online(person.timestamp);
    const meta = document.createElement("small");
    meta.className = "people-meta";
    const when = document.createElement("span");
    when.className = isOnline ? "is-online" : "";
    when.textContent = isOnline ? "オンライン" : ago(person.timestamp);
    meta.append(when);
    if (person.today >= 60) {
      const today = document.createElement("span");
      today.className = "people-today";
      today.textContent = "今日 " + studied(person.today);
      meta.append(today);
    }
    name.after(meta);
    const text = document.createElement("span");
    text.className = "people-text";
    name.before(text);
    text.append(name, meta);
    button.onclick = () => window.People.open(person.id);
    wrapper.append(button);
    return wrapper;
  }
  // One user document as a row of the list (null: not listed – nobody active this week).
  // Everyone follows the same rule since 10.241: the old "friends stay listed even when
  // quiet" exception went away with the friend feature.
  function makePerson(id, data) {
    data = window.SelfIdentity?.patch(id, data) ?? data; // (10.257) this player: the name and look of this device
    const stats = window.StudyTimeModel.readStats(data),
      time = timestamp(data.lastActiveAt || stats.lastLoginAt || data.lastLoginAt || data.updatedAt);
    if (!(time > 0 && time <= Date.now() && Date.now() - time <= WEEK)) return null;
    return {
      id,
      name: data.playerName || data.userName || data.name || id,
      avatar: typeof data.avatar === "string" && data.avatar.length <= 48000 ? data.avatar : "",
      timestamp: time,
      today: window.StudyTimeModel.rankingSeconds(stats, "daily", Date.now()),
      doc: { lastActiveAt: time },
    };
  }
  // A friend's name, picture and last seen time kept on the device with the friend list.
  function syncFriends(list) {
    let changed = false;
    for (const friend of myFriendList || []) {
      const person = list.find((item) => item.id === friend.code);
      if (person && (friend.name !== person.name || friend.customAvatar !== person.avatar || friend.timestamp !== person.timestamp)) {
        friend.name = person.name;
        friend.customAvatar = person.avatar;
        friend.timestamp = person.timestamp;
        changed = true;
      }
    }
    if (changed) localStorage.setItem("core_v4_friend_list", JSON.stringify(myFriendList));
  }
  // A different account (or the first look) starts from that account's list kept on the device.
  function ensureOwner() {
    if (owner === uid()) return;
    owner = uid();
    const kept = owner === "GUEST-000" ? null : keptList(owner);
    users = kept ? kept.users : [];
    loadedAt = 0;
    deletedIds = kept ? kept.deleted : new Set();
    shownFromCache = !!kept;
    detailCache.clear();
    detailJobs.clear();
  }
  function render() {
    const host = document.getElementById("friendListContainer");
    if (!host) return;
    ensureOwner();
    host.replaceChildren();
    const query = (document.getElementById("usersSearch")?.value || "").trim().toLowerCase();
    const all = users
      .filter((person) => !deletedIds.has(person.id))
      .sort((a, b) => b.timestamp - a.timestamp || a.id.localeCompare(b.id));
    const list = query ? all.filter((person) => String(person.name).toLowerCase().includes(query)) : all;
    const count = document.getElementById("usersCount");
    if (count) count.textContent = loadedAt || shownFromCache ? all.length + "人" : "";
    // Online first, then everyone active this week.
    const now = Date.now(),
      groups = [
        ["オンライン", list.filter((person) => person.id !== uid() && online(person.timestamp, now))],
        ["最近", list.filter((person) => !(person.id !== uid() && online(person.timestamp, now)))],
      ];
    let index = 0;
    for (const [title, people] of groups) {
      if (!people.length) continue;
      const heading = document.createElement("h3");
      heading.className = "people-section-heading";
      heading.textContent = title + "（" + people.length + "）";
      host.append(heading);
      for (const person of people) {
        const item = row(person, false);
        item.style.setProperty("--i", Math.min(index++, 12));
        host.append(item);
      }
    }
    // (10.329) A guest has no list: the search and the refresh button are not shown, only the note.
    document.querySelector(".users-toolbar")?.toggleAttribute("hidden", uid() === "GUEST-000");
    if (!list.length) {
      const hint = document.createElement("p");
      hint.className = "people-hint";
      // A guest, or a device off the cloud, never gets a list: say so instead of 読み込み中 forever.
      hint.textContent =
        query && all.length
          ? "「" + query + "」に一致するユーザーはいません。"
          : loadedAt || shownFromCache
            ? "ユーザーがいません。"
            : uid() === "GUEST-000"
              ? "ログインすると、ほかのユーザーが表示されます。"
              : !window.db
                ? "オフラインのため読み込めません。つながったら右上の更新で読み込めます。"
                : "読み込み中…";
      host.append(hint);
    }
  }
  async function refresh(force) {
    const status = document.getElementById("usersStatus");
    if (status) status.textContent = "";
    if (force) {
      detailCache.clear();
    }
    ensureOwner();
    if (!force && Date.now() - loadedAt < 900000) {
      render();
      return;
    }
    if (pending) return pending;
    const account = owner,
      version = cacheVersion;
    pending = (async () => {
      try {
        if (!window.db || !window.fbGetDocs) return;
        const list = [],
          removed = new Set();
        const status = document.getElementById("usersStatus");
        if (status && users.length) status.textContent = "更新しています…";
        const visit = (id, data) => {
          if (data.deleted) {
            removed.add(id);
            return;
          }
          if (id === "GUEST-000") return;
          const person = makePerson(id, data);
          if (person) list.push(person);
        };
        const current = () =>
          version === cacheVersion &&
          uid() === account &&
          currentActiveTabId === "community" &&
          document.visibilityState === "visible";
        // Only players active this week are listed, so only they are read, with
        // just the fields the list shows. Without the REST endpoint, every user is scanned.
        const controller = new AbortController(),
          timer = setTimeout(() => controller.abort(), 15000);
        let rows = null;
        try {
          rows = await window.UserDirectory.recent?.(
            Date.now() - WEEK,
            [],
            { signal: controller.signal },
          );
        } finally {
          clearTimeout(timer);
        }
        if (rows) {
          for (const row of rows) visit(row.id, row.data);
        } else await window.UserDirectory.scan(visit, current);
        if (status) status.textContent = "";
        if (uid() === account && version === cacheVersion) {
          users = list;
          deletedIds = removed;
          loadedAt = Date.now();
          shownFromCache = false;
          keepList(account, list, removed);
          syncFriends(list);
          render();
        }
      } catch (error) {
        console.warn("ユーザー一覧の取得は次回に再試行します", error);
        const status = document.getElementById("usersStatus");
        if (status)
          status.textContent = "読み込めませんでした。更新ボタンでもう一度読み込めます。";
      }
    })();
    // Cleared once the load has really finished. (Clearing it inside the load ran before this
    // assignment when the load ended without waiting, e.g. before the cloud was ready, and left
    // a finished load in place that blocked every later one, the 更新 button included.)
    const job = pending;
    job.finally(() => {
      if (pending === job) pending = null;
    });
    return job;
  }
  window.refreshUsersFromButton = async (button) => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      await refresh(true);
    } finally {
      button.disabled = false;
    }
  };
  window.sortAndRenderFriendList = render;
  window.People = {
    invalidate() {
      cacheVersion++;
      pending = null;
      users = [];
      loadedAt = 0;
      shownFromCache = false;
      try {
        localStorage.removeItem(listName(uid()));
      } catch {}
      detailCache.clear();
      detailJobs.clear();
    },
    list: () => (owner === uid() ? users.map((person) => ({ ...person })) : []),
    // Add by id (the friends screen's search): the same entry and saving as the profile's button.
    // Returns the friend's name; throws with the reason when it cannot be done.
    async addFriend(id) {
      id = String(id || "").trim().toUpperCase();
      if (!id || id === uid()) throw Error("そのIDは追加できません。");
      if (isFriend(id)) return (myFriendList.find((f) => f.code === id)?.name || id);
      if (!window.db || !window.fbGetDoc) throw Error("通信できませんでした。電波を確認してください。");
      const snap = await detailSnapshot(id);
      if (!snap.exists() || snap.data()?.deleted) throw Error("このIDのユーザーは見つかりません。");
      const doc = snap.data();
      myFriendList.push({
        code: id,
        name: doc.playerName || id,
        title: doc.selectedTitle || "称号なし",
        avatar: "👤",
        customAvatar: doc.avatar || "",
        level: 1,
        studyTime: 0,
        lastLoginStr: "",
        timestamp: Date.now(),
      });
      await saveFriends();
      return doc.playerName || id;
    },
    // Another signed-in player opens as a talk (point-loans.js), with the profile a tap away;
    // this player, a guest, or { profile: true } opens the profile.
    open(id, options) {
      const listed = users.find((p) => p.id === id);
      // (10.303) A tap in the rankings knows the name and icon even when the user list
      // has not loaded that person: the loading state shows them, not the raw id.
      const person = {
        id,
        name: listed?.name || options?.name || id,
        avatar: listed?.avatar || options?.avatar || "",
        timestamp: listed?.timestamp || 0,
        doc: listed?.doc,
      };
      if (!options?.profile && id !== uid() && uid() !== "GUEST-000" && window.PointLoans?.person)
        return window.PointLoans.person(id, person.doc?.playerName || person.name);
      return detail(person, { placeText: options?.placeText, rows: options?.rows });
    },
    render,
    refresh,
    preview: (id) =>
      owner === uid() && Date.now() - loadedAt < 900000
        ? users.find((person) => person.id === id)
        : undefined,
  };
  // ---- Live while the list is on screen ----------------------------------------------------
  // Who is online changes on the screen as it happens: while the people list is shown (and the app is in front)
  // one listener follows the users who checked in during the last 20 minutes (the app checks in every 5 minutes),
  // so a change costs one read for each person who checks in, and the first look reads those users once. Nothing
  // is listened to when the list is not on screen, in the background, or while the cloud quota is paused.
  const LIVE_WINDOW = 20 * 60000,
    LIVE_LIMIT = 40;
  let liveStop = null,
    liveOwner = "",
    liveDraw = 0,
    liveClock = 0;
  function stopLive() {
    try {
      if (liveStop) liveStop();
    } catch {}
    liveStop = null;
    liveOwner = "";
    clearTimeout(liveDraw);
    clearInterval(liveClock);
    liveClock = 0;
  }
  function startLive() {
    const account = uid();
    if (liveStop && liveOwner !== account) stopLive();
    if (
      liveStop ||
      account === "GUEST-000" ||
      !account ||
      document.visibilityState !== "visible" ||
      currentActiveTabId !== "community" ||
      document.getElementById("communityFriends")?.hidden ||
      !window.db ||
      !window.fbOnSnapshot ||
      !window.fbQuery ||
      !window.fbWhere ||
      !window.fbCollection ||
      window.FirestoreReadGuard?.paused?.()
    )
      return;
    ensureOwner();
    try {
      const since = new Date(Date.now() - LIVE_WINDOW).toISOString(),
        query = window.fbQuery(
          window.fbCollection(window.db, "users"),
          window.fbWhere("lastActiveAt", ">=", since),
          ...(window.fbLimit ? [window.fbLimit(LIVE_LIMIT)] : []),
        );
      liveOwner = account;
      liveStop = window.fbOnSnapshot(
        query,
        (snap) => {
          if (uid() !== account || owner !== account) return stopLive();
          let changed = false;
          (typeof snap.docChanges === "function" ? snap.docChanges() : []).forEach((change) => {
            const id = change.doc.id,
              data = change.doc.data() || {};
            if (id === "GUEST-000") return;
            if (data.deleted) {
              if (!deletedIds.has(id)) {
                deletedIds.add(id);
                users = users.filter((person) => person.id !== id);
                changed = true;
              }
              return;
            }
            // (Leaving the 20 minutes is not a change: the row just ages on its own.)
            if (change.type === "removed") return;
            const person = makePerson(id, data);
            if (!person) return;
            const at = users.findIndex((item) => item.id === id);
            if (at >= 0) users[at] = person;
            else users.push(person);
            changed = true;
          });
          if (!changed) return;
          syncFriends(users);
          keepList(account, users, deletedIds);
          clearTimeout(liveDraw);
          liveDraw = setTimeout(() => currentActiveTabId === "community" && render(), 250);
        },
        () => stopLive(),
      );
      // The online mark and "n分前" age with the clock: drawn again every 30 seconds while listening.
      liveClock = setInterval(() => currentActiveTabId === "community" && render(), 30000);
    } catch (error) {
      console.warn("オンライン状況の自動更新は使えません", error);
      stopLive();
    }
  }
  window.onTabChange((tab) => {
    if (tab === "community") {
      render();
      if (!document.getElementById("communityFriends")?.hidden) {
        refresh(false);
        startLive();
      }
    } else stopLive();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      startLive();
      heartbeat();
    } else stopLive();
  });
  window.addEventListener("cloud-quota-paused", stopLive);
  window.People.live = { start: startLive, stop: stopLive, active: () => !!liveStop };
  let heartbeatOwner = "",
    heartbeatAt = 0;
  async function heartbeat() {
    const account = uid(),
      gate = document.getElementById("auth-gate-screen");
    if (
      account === "GUEST-000" ||
      !account ||
      document.visibilityState !== "visible" ||
      (gate && getComputedStyle(gate).display !== "none") ||
      !window.db ||
      !window.fbSetDoc
    )
      return;
    if (heartbeatOwner === account && Date.now() - heartbeatAt < 300000) return;
    try {
      await window.fbSetDoc(
        window.fbDoc(window.db, "users", account),
        {
          lastActiveAt: new Date().toISOString(),
          ...(heartbeatOwner !== account
            ? { lastLoginAt: new Date().toISOString() }
            : {}),
        },
        { merge: true },
      );
      if (uid() === account) {
        heartbeatOwner = account;
        heartbeatAt = Date.now();
        // (10.303) The same five-minute check-in also publishes the ranking summary
        // (study time, words, flash) and mirrors the points balance. Until now those
        // were written only at save boundaries (leaving a study screen, closing the
        // app), so another player who kept studying looked frozen in the rankings
        // for as long as their session lasted. Both are guarded: nothing is written
        // when nothing changed since the last publish.
        if (!window.FirestoreReadGuard?.paused?.()) {
          window.LearningRanking?.sync?.().catch(() => {});
          window.StudyPoints?.publish?.().catch(() => {});
        }
      }
    } catch (error) {
      console.warn("アクティブ日時は次回に同期します", error);
    }
  }
  window.onAppLoaded(() => {
    render();
    heartbeat();
  });
  setInterval(heartbeat, 300000);

  // The same directory includes inactive friends; do not fetch every friend again.
  window.refreshFriendListFromFirebase = function (force) {
    return refresh(!!force);
  };
})();
