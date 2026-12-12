// The member card (10.285): the player's card on the status tab (and, later, what others see). Name, icon with its
// frame, title, overall place, today / streak / total / points / collection, badges, and Tangon (tangon.js) with a
// word from him. Parts not yet in the app (title, badges, collection, place) are left out when unknown.
(function (root) {
  "use strict";
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const clock = (ms) => {
    const m = Math.floor((Number(ms) || 0) / 60000);
    return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
  };
  const comma = (v) => Math.round(Number(v) || 0).toLocaleString("ja-JP");
  const RARITY = { C: "c", UC: "uc", R: "r", SR: "sr" };
  function stat(label, value, unit, key) {
    const cell = el("div", "pc-stat");
    if (key) cell.dataset.pcStat = key;
    const b = el("b", "", value);
    if (unit) b.append(el("small", "", unit));
    cell.append(el("small", "pc-stat-label", label), b);
    return cell;
  }
  // d: { name, photo, appearance (JSON: nameColor, frame), title: [{ word, rarity, level }...] | null, place: number |
  // null, today, streak, total (ms), points, collection | null, badges: [Element] | [], tangon: "auto" | pose, online,
  // bg, fx: gacha item ids | null, set: a rarity | null (10.290) }
  function render(d) {
    const card = el("section", "pc-card");
    card.setAttribute("aria-label", (d.name || "プレイヤー") + "のカード");
    card.append(el("div", "pc-bg"), el("div", "pc-shade"));
    // (10.290) The background, effect and set effect from the gacha (gacha-art.js), when worn.
    if ((d.bg || d.fx || d.set) && root.GachaArt) {
      root.GachaArt.paint(card, { bg: d.bg, fx: d.fx, set: d.set });
      if (d.bg) card.classList.add("has-bg");
    }

    const inner = el("div", "pc-inner");
    // head: icon, name and title, place
    const head = el("div", "pc-head");
    const avatar = root.RankingVisuals ? root.RankingVisuals.avatar(d.photo || "", d.name, d.appearance || null) : el("span", "podium-avatar", String(d.name || "?").slice(0, 1));
    avatar.classList.add("pc-avatar");
    const icon = el("div", "pc-icon");
    icon.append(avatar);
    if (d.online) icon.append(el("i", "pc-online"));
    const who = el("div", "pc-who");
    const name = el("div", "pc-name", d.name || "プレイヤー");
    if (root.RankingVisuals && d.appearance) {
      try {
        root.RankingVisuals.name(name, d.name, d.appearance);
      } catch {}
      name.classList.add("pc-name");
    }
    who.append(name);
    if (Array.isArray(d.title) && d.title.length) {
      const level = Math.min(...d.title.map((t) => Number(t.level) || 0));
      const title = el("div", "pc-title pc-lv" + level);
      for (const t of d.title) title.append(el("span", "pc-t-" + (RARITY[t.rarity] || "c"), t.word));
      who.append(title);
      // (10.290) A front and back word that belong together.
      if (d.set) {
        const mark = el("span", "pc-setmark", "セット完成");
        mark.title = root.GachaArt?.SET_NAME?.[d.set] || "";
        who.append(mark);
      }
    }
    head.append(icon, who);
    if (Number.isFinite(d.place) && d.place > 0) {
      const place = el("div", "pc-place", "総合");
      const b = el("b", "", String(d.place));
      b.append(el("small", "", "位"));
      place.append(b);
      head.append(place);
    }
    // numbers
    const stats = el("div", "pc-stats");
    stats.append(stat("今日", clock(d.today), "", "today"), stat("連続", String(d.streak || 0), "日"), stat("合計", String(Math.floor((Number(d.total) || 0) / 3600000)), "時間"), stat("ポイント", d.points == null ? "—" : comma(d.points)));
    if (Number.isFinite(d.collection)) stats.append(stat("収集", comma(d.collection)));
    stats.style.setProperty("--pc-cols", String(stats.children.length));
    // Tangon and his word, badges
    const foot = el("div", "pc-foot");
    const tangon = el("img", "pc-tangon");
    tangon.alt = "タンゴン";
    tangon.decoding = "async";
    const bubble = el("div", "pc-bubble");
    const say = el("span", "pc-say");
    bubble.append(el("small", "", "タンゴン"), say);
    const badges = el("div", "pc-badges");
    for (const b of (d.badges || []).slice(0, 3)) badges.append(b);
    foot.append(tangon, bubble, badges);
    inner.append(head, stats, foot);
    card.append(inner);
    // He speaks every 11 seconds for 4 (the talking picture), except while asleep.
    const T = root.Tangon;
    let speaking = false;
    const update = () => {
      if (!T) return;
      const now = Date.now();
      const p = T.pose(d.tangon || "auto", now, String(d.name || "").length);
      const shown = speaking && p !== "asleep" ? "talk" : p;
      const want = T.src(shown);
      if (tangon.getAttribute("src") !== want) tangon.setAttribute("src", want);
      tangon.dataset.pose = shown;
      say.textContent = T.line({ today: d.today / 1000, streak: d.streak, awake: p !== "asleep" }, now);
    };
    update();
    const tick = setInterval(() => {
      if (!card.isConnected) return clearInterval(tick);
      const s = Math.floor(Date.now() / 1000) % 11;
      const next = s < 4;
      if (next !== speaking || s === 0) {
        speaking = next;
        update();
      }
    }, 1000);
    return card;
  }
  root.ProfileCard = Object.freeze({ clock, render });
})(window);
