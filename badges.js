// バッジ (10.291): medals from the player's own records, in 銅・銀・金・白金・黒金. The list is in the menu;
// up to three chosen in Settings are shown on the card (and on the public card others see). Also in Settings:
// which Tangon others see (自動 or one pose), saved with the profile (profileCustomizationJson.tangon).
// Records are this device's (no cloud reads): total study time, days in a row, words understood, word battle
// wins, casino total (net), bingos, jackpots and the best 連打. (暗記シートの○ comes later: there is no
// running count of it yet.)
(function (root) {
  "use strict";
  const DEFS = [
    ["time", "勉強時間", [[10, "10時間", "bronze"], [50, "50時間", "silver"], [100, "100時間", "gold"], [300, "300時間", "platinum"], [1000, "1000時間", "black"]]],
    ["streak", "連続日数", [[7, "7日", "bronze"], [30, "30日", "silver"], [100, "100日", "gold"], [200, "200日", "platinum"], [365, "365日", "black"]]],
    ["words", "わかる単語", [[100, "100語", "bronze"], [500, "500語", "silver"], [1000, "1000語", "gold"], [3000, "3000語", "platinum"], [10000, "10000語", "black"]]],
    ["duel", "単語バトルの勝ち", [[10, "10勝", "bronze"], [50, "50勝", "silver"], [100, "100勝", "gold"], [300, "300勝", "platinum"], [1000, "1000勝", "black"]]],
    ["casino", "カジノの累計", [[10000, "+1万pt", "bronze"], [50000, "+5万pt", "silver"], [100000, "+10万pt", "gold"], [500000, "+50万pt", "platinum"], [1000000, "+100万pt", "black"]]],
    ["bingo", "ビンゴ", [[10, "10回", "bronze"], [50, "50回", "silver"], [100, "100回", "gold"], [300, "300回", "platinum"], [1000, "1000回", "black"]]],
    ["jackpot", "ジャックポット", [[1, "1回", "silver"], [3, "3回", "gold"], [10, "10回", "platinum"], [30, "30回", "black"]]],
    ["tap", "連打の最高", [[100, "100回", "bronze"], [130, "130回", "silver"], [160, "160回", "gold"], [200, "200回", "platinum"]]],
  ];
  const BY = Object.assign(Object.create(null), Object.fromEntries(DEFS.map((d) => [d[0], d])));
  const isKind = (k) => typeof k === "string" && Object.hasOwn(BY, k);
  const METAL = { bronze: ["#7a4a2a", "#e3a578", "#b0734a"], silver: ["#7d8794", "#f4f7fa", "#aeb7c2"], gold: ["#8a6420", "#f7e3a0", "#c9a24a"], platinum: ["#9aa6b8", "#ffffff", "#d6dde8"], black: ["#0d0d10", "#3a3a44", "#1c1c22"] };
  const METAL_NAME = { bronze: "銅", silver: "銀", gold: "金", platinum: "白金", black: "黒金" };
  const GEM = { platinum: "#8fd3ff", black: "#e0115f" };
  const ICON = {
    time: "<circle cx='12' cy='12' r='7.5' fill='none' stroke-width='2'/><path d='M12 7.5V12l3 2' fill='none' stroke-width='2' stroke-linecap='round'/>",
    streak: "<path d='M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3-1-3 0-6 1-9z' stroke='none'/>",
    words: "<path d='M4 6c3-1.5 5.5-1.5 8 0v13c-2.5-1.5-5-1.5-8 0zM20 6c-3-1.5-5.5-1.5-8 0v13c2.5-1.5 5-1.5 8 0z' fill='none' stroke-width='1.8' stroke-linejoin='round'/>",
    casino: "<circle cx='12' cy='12' r='8' fill='none' stroke-width='2'/><circle cx='12' cy='12' r='3.5' fill='none' stroke-width='1.6'/><path d='M12 4v3M12 17v3M4 12h3M17 12h3' stroke-width='2'/>",
    bingo: "<rect x='4' y='4' width='16' height='16' rx='2' fill='none' stroke-width='1.8'/><path d='M4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16' stroke-width='1.2'/><path d='M5.5 5.5l13 13' stroke-width='2.2' stroke-linecap='round'/>",
    duel: "<path d='M5 19L15 9M15 9l1-4 3-1-1 3-4 1zM19 19L9 9M9 9L8 5 5 4l1 3 4 1z' fill='none' stroke-width='1.8' stroke-linejoin='round'/>",
    jackpot: "<path d='M4 17l2-9 4 4 2-6 2 6 4-4 2 9z' stroke='none'/><rect x='4' y='18' width='16' height='2' stroke='none'/>",
    tap: "<path d='M10 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V12m0-1a1.5 1.5 0 0 1 3 0v3.5c0 3-2 5.5-5 5.5h-1.5c-2 0-3-1-4.2-2.6L6 14.5a1.5 1.5 0 0 1 2.4-1.8L10 14' fill='none' stroke-width='1.6' stroke-linecap='round'/>",
  };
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
  let seq = 0;
  // The medal picture (an SVG element): kind, metal.
  function medal(kind, metal, label) {
    const [d, l, m] = METAL[metal],
      id = "bdg" + ++seq,
      dark = metal === "black",
      edge = dark ? "#c9a961" : l,
      gem = GEM[metal];
    const pts = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2,
        r = i % 2 ? 27.5 : 30;
      return (32 + Math.cos(a) * r).toFixed(2) + "," + (30 + Math.sin(a) * r).toFixed(2);
    }).join(" ");
    const leaves = [-1, 1]
      .map((s) =>
        Array.from({ length: 6 }, (_, i) => {
          const a = ((110 + i * 13) * Math.PI) / 180,
            x = 32 + s * Math.cos(a) * -21,
            y = 30 + Math.sin(a) * 21;
          return "<ellipse cx='" + x.toFixed(1) + "' cy='" + y.toFixed(1) + "' rx='3.2' ry='1.5' transform='rotate(" + (s * (i * 13 + 20)).toFixed(0) + " " + x.toFixed(1) + " " + y.toFixed(1) + ")' fill='url(#" + id + "l)'/>";
        }).join(""),
      )
      .join("");
    const ribbon = dark || metal === "gold" ? "#7a1e2a" : metal === "platinum" ? "#2a4a7a" : "#24324f";
    const svg =
      "<svg viewBox='0 0 64 70' xmlns='http://www.w3.org/2000/svg' role='img' aria-label='" + (label || "") + "'><defs><linearGradient id='" + id + "' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='" + l + "'/><stop offset='.45' stop-color='" + m + "'/><stop offset='.55' stop-color='" + d + "'/><stop offset='1' stop-color='" + l + "'/></linearGradient><linearGradient id='" + id + "l' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='" + (dark ? "#f0d690" : l) + "'/><stop offset='1' stop-color='" + (dark ? "#9a7630" : m) + "'/></linearGradient><radialGradient id='" + id + "c' cx='.4' cy='.35' r='.8'><stop offset='0' stop-color='" + (dark ? "#2a2a34" : "#24324f") + "'/><stop offset='1' stop-color='" + (dark ? "#08080b" : "#0c1426") + "'/></radialGradient></defs>" +
      "<path d='M22 52 L18 68 L26 63 L30 68 L32 54Z M42 52 L46 68 L38 63 L34 68 L32 54Z' fill='" + ribbon + "' stroke='" + edge + "' stroke-width='.6'/>" +
      "<polygon points='" + pts + "' fill='url(#" + id + ")' stroke='" + (dark ? "#c9a961" : d) + "' stroke-width='.6'/>" +
      "<circle cx='32' cy='30' r='22' fill='url(#" + id + "c)' stroke='" + edge + "' stroke-width='1.2'/><circle cx='32' cy='30' r='19.5' fill='none' stroke='" + edge + "' stroke-width='.4' stroke-opacity='.6'/>" +
      leaves +
      "<g transform='translate(22 20) scale(.84)' fill='url(#" + id + "l)' stroke='url(#" + id + "l)'>" + ICON[kind] + "</g>" +
      (gem ? "<path d='M32 3 L36 7 L32 11 L28 7Z' fill='" + gem + "' stroke='" + edge + "' stroke-width='.6'/><path d='M32 3 L34 7 L32 7Z' fill='#fff' opacity='.5'/>" : "") +
      "<path d='M14 18 A20 20 0 0 1 30 9' fill='none' stroke='#fff' stroke-opacity='" + (dark ? 0.15 : 0.35) + "' stroke-width='1.2' stroke-linecap='round'/></svg>";
    const wrap = node("span", "bdg-medal");
    wrap.innerHTML = svg;
    return wrap;
  }

  // ---- this player's records ----
  const safe = (fn, fallback) => {
    try {
      const v = fn();
      return v == null ? fallback : v;
    } catch {
      return fallback;
    }
  };
  function values() {
    const stats = safe(() => (typeof userStats === "object" && userStats ? userStats : {}), {});
    const flat = safe(() => root.CasinoStats.flat(root.Poker.casinoStats()), {});
    const duels = safe(() => root.DuelRecords.all(), {});
    const wins = (Array.isArray(duels) ? duels : Object.values(duels || {})).reduce((sum, r) => sum + (Number(r?.w) || 0), 0);
    const study = safe(() => root.StatusBoard.collect().study, null);
    return {
      time: (study ? Number(study.total) / 1000 : Number(stats.study_total_secs) || 0) / 3600,
      streak: study ? Number(study.streak) || 0 : 0,
      words: safe(() => root.LearningRankingModel.wordCount(root.LearningRanking.snapshot()), Number(stats.vocab_rated_count) || 0) || 0,
      duel: wins,
      casino: safe(() => root.RankingPages.casinoNet(flat), 0) || 0,
      bingo: Number(flat["sugoroku:g"]) || 0,
      jackpot: Number(flat["sugoroku:j"]) || 0,
      tap: Number(flat["sugoroku:t"]) || 0,
    };
  }
  // How many steps of each are reached: { time: 2, ... }.
  function tiers(v = values()) {
    return Object.fromEntries(DEFS.map(([k, , steps]) => [k, steps.filter(([need]) => Number(v[k]) >= need).length]));
  }
  // ---- which are shown on the card (up to 3) ----
  const shownKey = (id) => "aiglish_badges_shown_" + id;
  function chosen(id = uid()) {
    try {
      const list = JSON.parse(localStorage.getItem(shownKey(id)) || "null");
      return Array.isArray(list) ? list.filter(isKind).slice(0, 3) : null;
    } catch {
      return null;
    }
  }
  // [{ k, t }] for the card: the chosen ones that are earned, or else the three highest.
  function shown(t = tiers()) {
    const pick = chosen();
    const keys = pick ? pick.filter((k) => t[k] > 0) : DEFS.map((d) => d[0]).filter((k) => t[k] > 0).sort((a, b) => t[b] - t[a]).slice(0, 3);
    return keys.map((k) => ({ k, t: t[k] }));
  }
  // The current record in words, for the detail a tap opens.
  function recordText(kind, v) {
    const n = Number(v) || 0,
      comma = (x) => Math.round(x).toLocaleString("ja-JP");
    if (kind === "time") return (Math.floor(n * 10) / 10).toLocaleString("ja-JP") + "時間";
    if (kind === "streak") return comma(n) + "日";
    if (kind === "words") return comma(n) + "語";
    if (kind === "duel") return comma(n) + "勝";
    if (kind === "casino") return (n > 0 ? "+" : n < 0 ? "−" : "") + comma(Math.abs(n)) + "pt";
    return comma(n) + "回";
  }
  // What a badge is, and (for your own) the record behind it. Opened by tapping a medal (10.295).
  let detailDlg = null;
  function detail(kind, tier, own) {
    const def = BY[kind],
      step = def?.[2][tier - 1];
    if (!def || !step) return;
    if (!detailDlg) {
      detailDlg = node("dialog", "bdg-detail");
      detailDlg.setAttribute("aria-label", "バッジの詳細");
      document.body.append(detailDlg);
      detailDlg.addEventListener("click", (e) => {
        if (e.target === detailDlg) detailDlg.close();
      });
    }
    detailDlg.replaceChildren();
    const box = node("div", "bdg-detail-box");
    box.append(medal(kind, step[2], def[1] + " " + step[1]));
    box.append(node("h3", "", def[1] + " " + step[1] + "（" + METAL_NAME[step[2]] + "）"));
    if (own) {
      const v = values()[kind];
      box.append(node("p", "bdg-detail-record", "今の記録　" + recordText(kind, v)));
      const next = def[2][tier];
      if (next) box.append(node("p", "bdg-detail-next", "次は「" + next[1] + "」（" + METAL_NAME[next[2]] + "）"));
    }
    const close = node("button", "bdg-detail-close", "とじる");
    close.type = "button";
    close.onclick = () => detailDlg.close();
    box.append(close);
    detailDlg.append(box);
    detailDlg.showModal();
  }
  // Medal elements for a card, from [{ k, t }] (another player's public card is checked here).
  // Tapping one says what it is; opts.own adds the record (your own card only).
  function icons(list, opts) {
    return (Array.isArray(list) ? list : [])
      .slice(0, 3)
      .map((b) => {
        const def = isKind(b?.k) ? BY[b.k] : null,
          t = Math.floor(Number(b?.t));
        if (!def || !(t >= 1 && t <= def[2].length)) return null;
        const step = def[2][t - 1],
          label = def[1] + " " + step[1] + "（" + METAL_NAME[step[2]] + "）",
          btn = node("button", "bdg-tap");
        btn.type = "button";
        btn.setAttribute("aria-label", label + "の詳細");
        btn.append(medal(def[0], step[2], label));
        btn.onclick = () => detail(def[0], t, !!opts?.own);
        return btn;
      })
      .filter(Boolean);
  }
  // When what the card would show changes, the public card is written again. Not on drawing the card (the
  // records may not be loaded yet): two minutes after start, then every two minutes, and at once after a choice
  // in Settings. What was last written is kept on this device (after a successful write, here or by Bag), so nothing
  // is written when nothing changed, and nothing at all for a player without medals. A failed write is tried
  // again on the next round.
  const sentKey = (id) => "aiglish_badges_sent_" + id;
  function sent(list, id = uid()) {
    try {
      if (id) localStorage.setItem(sentKey(id), JSON.stringify(Array.isArray(list) ? list : []));
    } catch {}
  }
  let busy = false;
  async function sync() {
    const id = uid();
    if (!id || busy || !root.db || !root.fbSetDoc || !root.fbDoc) return;
    const list = shown(),
      now = JSON.stringify(list);
    let last = "[]";
    try {
      last = localStorage.getItem(sentKey(id)) ?? "[]";
    } catch {}
    if (now === last) return;
    busy = true;
    try {
      // (10.293) Only the medals are written (a merge into the public card): the rest of the card is left as it
      // is, even on a device that has not read its gacha collection yet.
      await root.fbSetDoc(root.fbDoc(root.db, "users", id), { profileCardV1: { badges: list } }, { merge: true });
      sent(list, id);
    } catch {
    } finally {
      busy = false;
    }
  }
  setTimeout(function round() {
    if (document.visibilityState === "visible") sync();
    setTimeout(round, 120000);
  }, 120000);

  // ---- the list (menu) ----
  let dlg = null;
  function open() {
    if (!dlg) {
      dlg = node("dialog", "badge-screen bag-screen");
      dlg.setAttribute("aria-label", "バッジ");
      document.body.append(dlg);
    }
    try {
      root.toggleSidebar?.(false);
    } catch {}
    const t = tiers();
    dlg.innerHTML = '<header class="bag-top"><h2>バッジ</h2><button type="button" class="bag-close" aria-label="とじる">×</button></header><p class="bdg-rule">手に入れたバッジだけが出ます（銅・銀・金・白金・黒金の順）。押すと今の記録が見られます。カードに出す3つは「設定」で選べます。</p><div class="bdg-list"></div>';
    dlg.querySelector(".bag-close").onclick = () => dlg.close();
    const list = dlg.querySelector(".bdg-list");
    // (10.295) Only the badges already earned are shown; kinds with none are left out entirely.
    let any = false;
    for (const [k, name, steps] of DEFS) {
      if (!t[k]) continue;
      any = true;
      const sec = node("section", "bdg-sec");
      const h = node("h3", "", name);
      h.append(node("small", "", t[k] + " / " + steps.length));
      const grid = node("div", "bdg-grid");
      steps.slice(0, t[k]).forEach(([, label, metal], i) => {
        const item = node("button", "bdg-item");
        item.type = "button";
        item.setAttribute("aria-label", name + " " + label + "の詳細");
        item.append(medal(k, metal, name + " " + label), node("span", "", label));
        item.onclick = () => detail(k, i + 1, true);
        grid.append(item);
      });
      sec.append(h, grid);
      list.append(sec);
    }
    if (!any) list.append(node("p", "bdg-rule", "まだバッジがありません。勉強やゲームの記録で手に入ります。"));
    dlg.showModal();
  }

  // ---- Settings: Tangon and the card's badges ----
  function readProfile() {
    return safe(() => root.UserProfile.read(), {}) || {};
  }
  function saveTangon(choice) {
    if (!root.Tangon?.valid?.(choice) || !root.UserProfile?.store) return;
    const profile = { ...readProfile(), tangon: choice };
    profile.updatedAt = Math.max(Date.now(), Number(profile.updatedAt || 0) + 1);
    root.UserProfile.store(profile);
    // Sent now (not only when the app is closed), so others see it soon.
    Promise.resolve()
      .then(() => root.AppStorage?.flush?.())
      .then(() => root.UserProfile.sync?.())
      .catch(() => {});
  }
  function settings() {
    const host = document.getElementById("settingsCardBox");
    if (!host) return;
    host.replaceChildren();
    // Tangon
    const tg = node("section", "settings-part bdg-set");
    tg.append(node("p", "bdg-set-title", "ほかの人に見えるタンゴン"));
    const picks = node("div", "tg-pick");
    const now = root.Tangon?.valid?.(readProfile().tangon) ? readProfile().tangon : "auto";
    for (const k of root.Tangon?.CHOICES || []) {
      const b = node("button", "tg-pk");
      b.type = "button";
      b.dataset.tangon = k;
      b.setAttribute("aria-pressed", String(k === now));
      const img = node("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = root.Tangon.src(k === "auto" ? "read" : k);
      const frame = node("span", "tg-pf");
      frame.append(img);
      b.append(frame, node("span", "", k === "auto" ? "自動" : root.Tangon.POSES[k]));
      b.onclick = () => {
        saveTangon(k);
        settings();
      };
      picks.append(b);
    }
    tg.append(picks, node("p", "bdg-note", "自動にすると、時間で切り替わります（0〜6時は寝ている、8:00〜8:40と16:30〜18:00は登校、20時からは眠たそう、ほかはランダム）。"));
    // Badges on the card
    const bd = node("section", "settings-part bdg-set");
    const t = tiers(),
      earned = DEFS.filter(([k]) => t[k] > 0),
      pick = chosen() || shown(t).map((b) => b.k);
    const head = node("p", "bdg-set-title", "カードに出すバッジ");
    head.append(node("small", "", pick.filter((k) => t[k] > 0).length + " / 3"));
    bd.append(head);
    if (!earned.length) bd.append(node("p", "bdg-note", "まだバッジがありません。勉強やゲームの記録で手に入ります。"));
    const row = node("div", "bdg-choose");
    for (const [k, name, steps] of earned) {
      const step = steps[t[k] - 1],
        on = pick.includes(k);
      const b = node("button", "bdg-chip");
      b.type = "button";
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", name + "を" + (on ? "カードから外す" : "カードに出す"));
      b.append(medal(k, step[2], name), node("span", "", name));
      b.onclick = () => {
        let next = pick.filter((x) => x !== k);
        if (!on) next = next.concat(k).slice(-3);
        try {
          localStorage.setItem(shownKey(uid()), JSON.stringify(next));
        } catch {}
        sync();
        settings();
      };
      row.append(b);
    }
    bd.append(row);
    host.append(tg, bd);
  }
  // Settings is drawn each time it opens.
  document.addEventListener(
    "click",
    (e) => {
      if (e.target?.closest?.("#settingsMenuButton")) setTimeout(settings, 0);
    },
    true,
  );
  root.Badges = Object.freeze({ DEFS, values, tiers, shown, icons, medal, open, settings, sync, sent, chosen });
})(window);
