// The お知らせボックス (the bell at the top right): today's login bonus, notices for this player
// (points that came in from something elsewhere: a share of another player's line in
// すごろくビンゴ, a day's study time counted; see personal-notices.js) and the notices from the
// team, newest first. The badge counts what has not been seen on this device.
//
// Cloud: shared/notices holds { items: [...] }, the latest 30 notices, read once when the app
// opens and again when the box is opened. users/{id}/learningPoints/bonus records the day of the
// last bonus; the prize is drawn inside the same transaction that writes it and adds the points
// to the wallet, so a second device or a second tap gets nothing more that day.
(function () {
  "use strict";
  const M = window.NoticesModel;
  const fmt = (n) => Number(n || 0).toLocaleString("ja-JP");
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const uid = () => (typeof myId === "string" && myId ? myId : "GUEST-000");
  const guest = () => uid() === "GUEST-000";
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const noticesRef = () => window.fbDoc(window.db, "shared", "notices");
  const bonusRef = (id) => window.fbDoc(window.db, "users", id, "learningPoints", "bonus");
  const walletRef = (id) => window.fbDoc(window.db, "users", id, "learningPoints", "main");
  const online = () => !!(window.db && window.fbGetDoc && window.fbRunTransaction) && !window.FirestoreReadGuard?.paused?.();
  let notices = [],
    dialog = null,
    spinning = false;
  const expanded = { ops: false, own: false };

  // ---- What this device has seen ---------------------------------------------------------
  const store = {
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch {}
    },
  };
  const seenKey = "aiglish_notices_seen",
    lookedKey = "aiglish_notices_looked";
  const keep = (items) => {
    notices = items;
    store.set(lookedKey, JSON.stringify({ at: Date.now(), items }));
    return items;
  };
  // The team's notices with the short update notes (release-notes.js, 10.161), newest first.
  const shown = () => [...notices, ...(window.ReleaseNotes?.items() || [])].sort((a, b) => (b.at || 0) - (a.at || 0));
  // Unread: update notes count for a week, and on a new device (nothing seen yet here) only those after its first
  // day: it is not told about every old update.
  const sinceKey = "aiglish_notices_since";
  if (!store.get(seenKey) && !store.get(sinceKey)) store.set(sinceKey, String(Date.now()));
  const unreadCount = () => {
    const seen = Number(store.get(seenKey)) || 0;
    return M.unread(notices, seen) + M.unread(window.ReleaseNotes?.items() || [], Math.max(seen, Number(store.get(sinceKey)) || 0, Date.now() - 7 * 864e5));
  };
  const bonusKey = () => "aiglish_login_bonus_" + uid();
  // { day, prize } of the last bonus taken on this account, as far as this device knows.
  function taken() {
    try {
      const value = JSON.parse(store.get(bonusKey()) || "null");
      return value && value.day === M.dayKey() ? value : null;
    } catch {
      return null;
    }
  }
  const bonusWaiting = () => !guest() && !taken();
  function badge() {
    const button = document.getElementById("headerNotices");
    if (!button) return;
    const count = unreadCount() + (bonusWaiting() ? 1 : 0) + (window.PersonalNotices?.unread(uid()) || 0),
      mark = button.querySelector(".notice-badge");
    mark.hidden = !count;
    mark.textContent = count > 9 ? "9+" : String(count);
    button.setAttribute("aria-label", count ? "お知らせ（未読 " + count + "件）" : "お知らせ");
  }

  // ---- Cloud -----------------------------------------------------------------------------
  async function load() {
    if (!online()) return notices;
    try {
      const snap = await window.fbGetDoc(noticesRef());
      keep(snap.exists() && Array.isArray(snap.data().items) ? snap.data().items : []);
    } catch (error) {
      console.warn("[notices]", error);
    }
    badge();
    return notices;
  }
  async function claim() {
    if (guest()) throw Error("ログインボーナスはログインしたアカウントで受け取れます。");
    if (!online()) throw Error("クラウドにつながっていません。");
    const me = uid(),
      day = M.dayKey();
    const result = await window.fbRunTransaction(window.db, async (tx) => {
      const [bonusSnap, walletSnap] = [await tx.get(bonusRef(me)), await tx.get(walletRef(me))];
      const last = bonusSnap.exists() ? bonusSnap.data() : {};
      if (last.day === day) return { already: true, prize: Number(last.prize) || 0 };
      const segment = M.drawSegment(),
        prize = M.SEGMENTS[segment],
        wallet = walletSnap.exists() ? walletSnap.data() : {},
        value = {
          balance: (Number(wallet.balance) || 0) + prize,
          revision: (Number(wallet.revision) || 0) + 1,
          // The bonus counts toward the total earned once that total exists.
          ...(Number.isSafeInteger(wallet.earned) ? { earned: wallet.earned + prize } : {}),
          // A line in the points history for the day.
          ...(window.StudyPointPolicy?.addDaily ? { daily: window.StudyPointPolicy.addDaily(wallet.daily, day, "bonus", prize) } : {}),
        };
      tx.set(bonusRef(me), { day, prize, segment, at: Date.now() });
      // (10.347: trims the settled casino keys when they have grown, so a wallet grown too large takes this write)
      if (window.Poker?.walletWrite) window.Poker.walletWrite(tx, walletRef(me), wallet, value);
      else tx.set(walletRef(me), value, { merge: true });
      tx.set(window.fbDoc(window.db, "users", me), { studyPoints: value.balance, ...(value.earned !== undefined ? { earnedPoints: value.earned } : {}), ...window.PointTrend?.entry(value.balance) }, { merge: true });
      return { prize, segment, value };
    });
    if (uid() !== me) return result;
    store.set(bonusKey(), JSON.stringify({ day, prize: result.prize }));
    if (result.value) window.StudyPoints?.restore?.({ ...result.value, publishedRevision: result.value.revision });
    badge();
    return result;
  }
  // The admin tools post and delete; the list stays at the latest 30.
  async function post({ title, body }) {
    if (!window.isAdmin) throw Error("管理者ツールから配信してください。");
    if (!online()) throw Error("クラウドにつながっていません。");
    const id = Date.now().toString(36) + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
    keep(await window.fbRunTransaction(window.db, async (tx) => {
      const snap = await tx.get(noticesRef());
      const items = M.addNotice(snap.exists() ? snap.data().items : [], { id, title, body, at: Date.now(), by: "運営" });
      tx.set(noticesRef(), { items });
      return items;
    }));
    badge();
    return notices;
  }
  async function remove(id) {
    if (!window.isAdmin) throw Error("管理者ツールから操作してください。");
    if (!online()) throw Error("クラウドにつながっていません。");
    keep(await window.fbRunTransaction(window.db, async (tx) => {
      const snap = await tx.get(noticesRef());
      const items = M.removeNotice(snap.exists() ? snap.data().items : [], id);
      tx.set(noticesRef(), { items });
      return items;
    }));
    badge();
    return notices;
  }

  // ---- The box ---------------------------------------------------------------------------
  const when = (at) => {
    const d = new Date(at);
    return d.getMonth() + 1 + "月" + d.getDate() + "日 " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  };
  function close() {
    if (spinning) return;
    dialog?.close();
    dialog?.remove();
    dialog = null;
  }
  function frame(title) {
    if (!dialog) {
      dialog = node("dialog", "study-points-dialog notices-dialog");
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        close();
      });
      dialog.addEventListener("click", (event) => event.target === dialog && close());
      document.body.append(dialog);
      dialog.showModal();
    }
    dialog.setAttribute("aria-label", title);
    const header = node("header");
    const shut = node("button", "", "×");
    shut.type = "button";
    shut.setAttribute("aria-label", "閉じる");
    shut.onclick = close;
    header.append(node("h2", "", title), shut);
    const body = node("div", "notices-body");
    dialog.replaceChildren(header, body);
    return body;
  }
  function bonusCard() {
    const card = node("section", "notice-bonus");
    const text = node("div");
    text.append(node("strong", "", "今日のログインボーナス"));
    const got = taken();
    if (guest()) text.append(node("small", "", "ログインすると毎日1回ルーレットでポイントがもらえます。"));
    else if (got) text.append(node("small", "", "受け取りました（+" + fmt(got.prize) + "pt）。また明日。"));
    else text.append(node("small", "", "1日1回、ルーレットで最大1,000ptもらえます。"));
    card.append(node("span", "notice-bonus-mark"), text);
    if (!guest() && !got) {
      const go = node("button", "notice-primary", "回す");
      go.type = "button";
      go.onclick = wheel;
      card.append(go);
      card.classList.add("is-ready");
    }
    return card;
  }
  async function open() {
    spinning = false;
    const body = frame("お知らせ");
    // A notice is shown once (10.194): what was already seen before this look stays
    // hidden, and the seen marks taken at the end of this open make today's items
    // disappear from the next look. Both marks are captured now so a redraw during
    // this look (after the end-of-open marking) cannot empty the box mid-read.
    const ownSeen = window.PersonalNotices?.seen(uid()) || 0;
    const seenAt0 = Number(store.get(seenKey)) || 0;
    const releaseFloor = Math.max(seenAt0, Number(store.get(sinceKey)) || 0, Date.now() - 7 * 864e5);
    const draw = () => {
      // The bonus first so it is always in reach; each section shows only its newest
      // unseen notice, the rest unfold on demand (10.178).
      body.replaceChildren(bonusCard());
      const item = (n, isNew, extra) => {
        const li = node("li", (isNew ? "is-new" : "") + (extra || ""));
        const head = node("p", "notice-head");
        head.append(node("strong", "", n.title), node("time", "", when(n.at)));
        li.append(head);
        if (n.body) li.append(node("p", "notice-text", n.body));
        return li;
      };
      const section = (title, label, items, key, render) => {
        body.append(node("h3", "", title));
        const list = node("ol", "notice-list");
        list.setAttribute("aria-label", label);
        if (!items.length) {
          list.append(node("li", "notice-empty", "新しいお知らせはありません。"));
          body.append(list);
          return;
        }
        list.append(render(items[0]));
        body.append(list);
        if (items.length < 2) return;
        const rest = node("ol", "notice-list notice-more");
        rest.setAttribute("aria-label", label);
        for (const n of items.slice(1)) rest.append(render(n));
        rest.hidden = !expanded[key];
        const toggle = node("button", "notice-more-btn", expanded[key] ? "閉じる" : "ほかのお知らせ（" + (items.length - 1) + "件）を見る");
        toggle.type = "button";
        toggle.setAttribute("aria-expanded", String(!!expanded[key]));
        toggle.onclick = () => {
          expanded[key] = !expanded[key];
          draw();
        };
        body.append(toggle, rest);
      };
      section("運営から", "運営からのお知らせ", shown().filter((n) => (n.release ? n.at > releaseFloor : n.at > seenAt0)), "ops", (n) => item(n, true, n.release ? " is-release" : ""));
      // For this player: points that came in, newest first; new ones are marked until the box is
      // closed (they count as read once it has been opened).
      const mine = (window.PersonalNotices?.list(uid()) || []).filter((n) => n.at > ownSeen);
      if (mine.length) section("あなたへ", "あなた宛てのお知らせ", mine, "own", (n) => item(n, true, ""));
    };
    draw();
    await load();
    if (!dialog || dialog.getAttribute("aria-label") !== "お知らせ") return;
    draw();
    // Seen once opened; the "new" marks stay for this look.
    const newest = shown().reduce((a, n) => Math.max(a, n.at || 0), 0);
    if (newest) store.set(seenKey, String(Math.max(newest, Number(store.get(seenKey)) || 0)));
    window.PersonalNotices?.markSeen(uid());
    badge();
  }

  // ---- The wheel -------------------------------------------------------------------------
  // One colour per prize, brighter the rarer: the few gold and red slices stand out.
  const COLORS = { 10: "#1b2a40", 50: "#2c4466", 100: "#3d6378", 200: "#b98a4a", 500: "#e6d29a", 1000: "#c9483f" };
  function wheelFace() {
    const ns = "http://www.w3.org/2000/svg",
      svg = document.createElementNS(ns, "svg"),
      n = M.SEGMENTS.length,
      r = 100;
    svg.setAttribute("viewBox", "-110 -110 220 220");
    svg.setAttribute("aria-hidden", "true");
    const ring = document.createElementNS(ns, "circle");
    ring.setAttribute("r", "108");
    ring.setAttribute("class", "notice-wheel-rim");
    svg.append(ring);
    M.SEGMENTS.forEach((prize, i) => {
      const a0 = ((i * 360) / n - 90) * (Math.PI / 180),
        a1 = (((i + 1) * 360) / n - 90) * (Math.PI / 180);
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", `M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 0 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`);
      path.setAttribute("fill", COLORS[prize]);
      path.setAttribute("class", "notice-wheel-slice");
      svg.append(path);
      const mid = (i + 0.5) * (360 / n);
      const label = document.createElementNS(ns, "text");
      // Read outward along the radius, so 50 labels fit.
      label.setAttribute("transform", `rotate(${mid - 90}) translate(62 0)`);
      label.setAttribute("class", prize >= 500 ? "is-light" : "is-dark");
      label.textContent = String(prize);
      svg.append(label);
    });
    const hub = document.createElementNS(ns, "circle");
    hub.setAttribute("r", "22");
    hub.setAttribute("class", "notice-wheel-hub");
    svg.append(hub);
    return svg;
  }
  function wheel() {
    const body = frame("ログインボーナス");
    const stage = node("div", "notice-wheel");
    const disc = node("div", "notice-wheel-disc");
    disc.append(wheelFace());
    stage.append(node("span", "notice-wheel-pointer"), disc);
    const status = node("p", "notice-wheel-status", "止まったところのポイントがもらえます。");
    status.setAttribute("role", "status");
    const spin = node("button", "notice-primary notice-spin", "回す");
    spin.type = "button";
    const back = node("button", "notice-back", "‹ お知らせへ");
    back.type = "button";
    back.onclick = open;
    const odds = node("details", "notice-odds");
    odds.append(node("summary", "", "出る確率"), node("p", "", M.TIERS.map((p) => fmt(p) + "pt " + M.percent(p) + "（" + M.COUNTS[p] + "マス）").join("・")));
    body.append(stage, status, spin, odds, back);
    spin.onclick = async () => {
      if (spinning) return;
      spinning = true;
      spin.disabled = back.disabled = true;
      status.textContent = "回しています…";
      // The wheel starts turning at the tap and keeps going while the prize is drawn.
      const motion = calm() ? null : turning(disc, stage.querySelector(".notice-wheel-pointer"));
      let result;
      try {
        result = await claim();
      } catch (error) {
        spinning = false;
        motion?.halt();
        spin.disabled = back.disabled = false;
        status.textContent = window.Poker?.message?.(error) || error.message;
        return;
      }
      if (result.already) {
        spinning = false;
        motion?.halt();
        back.disabled = false;
        spin.hidden = true;
        status.textContent = "今日はもう受け取りました（+" + fmt(result.prize) + "pt）。また明日。";
        return;
      }
      const angle = M.stopAngle(result.segment, 0, Math.random() * 0.7 - 0.35);
      if (motion) await motion.stopAt(angle);
      else disc.style.transform = `rotate(${angle}deg)`;
      spinning = false;
      back.disabled = false;
      spin.hidden = true;
      status.replaceChildren(node("strong", "notice-won", "+" + fmt(result.prize) + "pt"), document.createTextNode(" 受け取りました。また明日。"));
      stage.classList.add("is-won");
      if (result.prize >= 500 && window.Ceremony)
        window.Ceremony.play({ style: "chips", result: true, count: result.prize, from: 0, suffix: "pt", word: "BONUS", sub: "ログインボーナス", tone: "gold" });
    };
  }
  // A wheel with weight: it speeds up from rest, runs at full speed until told where to stop,
  // then slows the way a real wheel does (its speed falling smoothly to nothing, at least three
  // more turns) and settles on that angle. The pointer flicks back as each segment's edge passes.
  function turning(disc, pointer) {
    const TOP = 900, // degrees per second at full speed
      size = 360 / M.SEGMENTS.length;
    let angle = 0,
      speed = 0,
      last = performance.now(),
      plan = null,
      wanted = null,
      done = null,
      frame = 0;
    const draw = () => {
      disc.style.transform = `rotate(${angle}deg)`;
      if (pointer) {
        // How far into the current segment the pointer is; it is pushed back at each edge and
        // springs forward. At speed the flicks blur into a small tremble.
        const into = (((angle % size) + size) % size) / size,
          kick = Math.min(1, speed / 240) * 4 + Math.max(0, 1 - speed / 240) * 22;
        pointer.style.transform = `rotate(${-kick * Math.max(0, 1 - into * 3)}deg)`;
      }
    };
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (plan) {
        const t = Math.min(1, (now - plan.at) / plan.time),
          left = 1 - t;
        angle = plan.from + plan.distance * (1 - left * left * left);
        speed = (3 * plan.distance * left * left) / (plan.time / 1000);
        draw();
        if (t >= 1) {
          if (pointer) pointer.style.transform = "";
          return done();
        }
      } else {
        speed = Math.min(TOP, speed + TOP * 2.5 * dt);
        angle += speed * dt;
        draw();
        // Once at full speed, slow down onto the target: an ease-out (1 - (1 - t)^3) begins at
        // the current speed when its time is 3 × distance / speed.
        if (wanted !== null && speed >= TOP) {
          const distance = ((((wanted - angle) % 360) + 360) % 360) + 3 * 360;
          plan = { at: now, from: angle, distance, time: (3 * distance * 1000) / speed };
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return {
      // Ease out (1 - (1 - t)^3) starts at the current speed when time = 3 × distance / speed.
      stopAt(target) {
        return new Promise((resolve) => {
          done = resolve;
          wanted = target;
        });
      },
      halt() {
        cancelAnimationFrame(frame);
        angle = 0;
        speed = 0;
        draw();
        if (pointer) pointer.style.transform = "";
      },
    };
  }

  // On start, for a signed-in account, unless this device looked in the last half hour; the
  // box itself always reads the latest.
  function startup() {
    try {
      const cached = JSON.parse(store.get(lookedKey) || "null");
      if (Array.isArray(cached?.items)) notices = cached.items;
      badge();
      if (guest() || Date.now() - (Number(cached?.at) || 0) < 30 * 60 * 1000) return;
    } catch {}
    load().catch(() => {});
  }
  window.onAppLoaded?.(() => setTimeout(startup, 1500));
  window.addEventListener("focus", badge);
  window.addEventListener("personal-notices-changed", badge);
  badge();
  window.Notices = Object.freeze({ open, close, load, claim, post, remove, badge, list: () => notices.slice() });
})();
