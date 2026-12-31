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
  // Tangon pictures this page has already loaded (10.296): a card drawn again shows him at once.
  const loadedTangon = new Set();
  let tangonWarmed = false;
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
    // (10.310) A set: the title and its mark glow in the rarity's colour.
    if (d.set) card.classList.add("is-set", "is-set-" + String(d.set).toLowerCase());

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
        const mark = el("span", "pc-setmark", "✦ セット完成");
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
    // Tangon and his word, badges. Two pictures stacked: the next pose is loaded first and only
    // then faded in over the old one, so a slow picture never shows as a broken image (10.295).
    // (10.297) He moves (the animated picture), but the pose changes very slowly. While the
    // animated picture loads, its still (first frame, a tenth of the size) is shown at once, so
    // opening the tab never starts from a blank Tangon (10.296).
    const foot = el("div", "pc-foot");
    const tangonBox = el("div", "pc-tangon-box");
    const tangonImgs = [0, 1].map(() => {
      const img = el("img", "pc-tangon");
      img.alt = "";
      img.decoding = "async";
      img.setAttribute("aria-hidden", "true");
      tangonBox.append(img);
      return img;
    });
    tangonBox.setAttribute("role", "img");
    tangonBox.setAttribute("aria-label", "タンゴン");
    const bubble = el("div", "pc-bubble");
    const say = el("span", "pc-say");
    bubble.append(el("small", "", "タンゴン"), say);
    const badges = el("div", "pc-badges");
    for (const b of (d.badges || []).slice(0, 3)) badges.append(b);
    foot.append(tangonBox, bubble, badges);
    // (10.346) the 書き初め, in January: one line under the name (the card keeps its height)
    const kakizome = d.kakizome && root.NewYear ? root.NewYear.strip(d.kakizome) : null;
    if (kakizome) who.append(kakizome);
    inner.append(head, stats, foot);
    card.append(inner);
    // He speaks for the first 5 seconds of each three-minute beat (the talking picture), except
    // while asleep; the pose and his line change on the same very slow beat (10.297: three
    // minutes). With motion calm/off or the device's reduce-motion he stays still all the time.
    const T = root.Tangon;
    const animated = () => {
      const m = document.documentElement.dataset.motion;
      return !(m === "calm" || m === "off" || m === "test" || matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    };
    let speaking = Math.floor(Date.now() / 1000) % 180 < 5,
      front = 0,
      shownSrc = "",
      wantedSrc = "";
    const swap = (pose, want, fade) => {
      shownSrc = want;
      const next = tangonImgs[1 - front],
        old = tangonImgs[front];
      next.dataset.pose = pose;
      next.src = want;
      if (fade) {
        // Fade the new picture in over the old; the old one is hidden once the fade is done.
        requestAnimationFrame(() => {
          next.classList.add("is-front");
          old.classList.remove("is-front");
        });
      } else {
        // The first picture on a card is simply there, no fade up from blank.
        next.classList.add("is-instant", "is-front");
        old.classList.remove("is-front");
        requestAnimationFrame(() => next.classList.remove("is-instant"));
      }
      front = 1 - front;
    };
    const loadTangon = (src, done) => {
      if (loadedTangon.has(src)) return done();
      const pre = new Image();
      pre.onload = () => {
        loadedTangon.add(src);
        done();
      };
      // On error keep the picture that is there; the next beat tries again.
      pre.src = src;
    };
    const showPose = (pose, moving) => {
      const want = moving ? T.src(pose) : T.still(pose);
      wantedSrc = want;
      if (want === shownSrc) return;
      if (loadedTangon.has(want)) return swap(pose, want, !!shownSrc);
      // The moving picture is heavy: its still goes up at once, then the moving one fades in.
      if (moving) {
        const st = T.still(pose);
        if (st !== shownSrc)
          loadTangon(st, () => {
            if (wantedSrc === want && shownSrc !== want && shownSrc !== st) swap(pose, st, !!shownSrc);
          });
      }
      loadTangon(want, () => {
        if (wantedSrc === want && shownSrc !== want) swap(pose, want, !!shownSrc);
      });
    };
    const update = () => {
      if (!T) return;
      const now = Date.now();
      const p = T.pose(d.tangon || "auto", now, String(d.name || "").length);
      const talk = speaking && p !== "asleep";
      showPose(talk ? "talk" : p, animated());
      say.textContent = T.line({ today: d.today / 1000, streak: d.streak, awake: p !== "asleep" }, now);
    };
    update();
    // Quietly fetch the other pictures in the background (stills first, then the heavy moving
    // ones well spread out) so later beats swap at once.
    if (T && !tangonWarmed) {
      tangonWarmed = true;
      const poses = [...Object.keys(T.POSES), "asleep", "drowsy", "school", "talk"];
      const rest = poses.map((p) => [T.still(p), 400]);
      if (animated()) rest.push(...poses.map((p) => [T.src(p), 2500]));
      let at = 1500;
      for (const [src, gap] of rest) {
        at += gap;
        if (loadedTangon.has(src)) continue;
        setTimeout(() => {
          const pre = new Image();
          pre.onload = () => loadedTangon.add(src);
          pre.src = src;
        }, at);
      }
    }
    const tick = setInterval(() => {
      if (!card.isConnected) return clearInterval(tick);
      const s = Math.floor(Date.now() / 1000) % 180;
      const next = s < 5;
      if (next !== speaking || s === 0) {
        speaking = next;
        update();
      }
    }, 1000);
    return card;
  }
  root.ProfileCard = Object.freeze({ clock, render });
})(window);
