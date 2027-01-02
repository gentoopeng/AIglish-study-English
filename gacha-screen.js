// ガチャ (10.288): the banner at the top of the casino and the gacha screen. A pull spends points and adds to
// the player's collection in one cloud transaction (users/{uid}/learningPoints/main and
// users/{uid}/collection/main together), so points never go without the items, or the other way round.
//
// - The balance is checked inside the transaction (no pull on credit). Points earned on this device and not
//   yet sent are sent first (so they can be used).
// - Each pull has a key, kept on this device until its result comes back: tapping again after a lost reply
//   gives that same pull (with its result), never a second charge.
// - No pull while at a poker table or with 大富豪 open (their points are settled at the end).
// - Needs the cloud: no pulls offline or as a guest.
// The rules (rates, カケラ, tickets) are in gacha-model.js; the pictures in gacha-art.js.
(function (root) {
  "use strict";
  const M = root.GachaModel,
    A = root.GachaArt,
    W = root.GachaWords;
  if (!M || !A || !W) return;
  const RC = { C: "#b3b8c2", UC: "#a9c2d3", R: "#e8d6a8", SR: "#f4f1ff" };
  const KIND = { front: "称号（前）", back: "称号（後）", bg: "カード背景", fx: "エフェクト" };
  let cat = null;
  const catalog = () => cat || (cat = M.catalog(W, A.counts()));
  const uid = () => {
    try {
      return typeof myId !== "undefined" && myId && myId !== "GUEST-000" ? myId : "";
    } catch {
      return "";
    }
  };
  const cacheKey = (id) => "aiglish_collection_" + id,
    jobKey = (id) => "aiglish_gacha_inflight_" + id;
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const comma = (n) => Math.round(Number(n) || 0).toLocaleString("ja-JP");
  const rng = () => {
    const a = new Uint32Array(1);
    root.crypto.getRandomValues(a);
    return a[0] / 4294967296;
  };
  const newKey = (kind) => kind + ":" + (root.crypto.randomUUID ? root.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  // ---- what an item is ----
  function describe(id) {
    const p = M.parse(id);
    if (!p) return null;
    const name = p.kind === "front" || p.kind === "back" ? W[p.rarity]?.[p.kind === "front" ? 0 : 1]?.[p.index] || "" : A.name(id);
    return { id, rarity: p.rarity, kind: p.kind, kindName: KIND[p.kind], name };
  }

  // ---- this device's copy of the collection (not in the generic cloud save) ----
  function mine(id = uid()) {
    if (!id) return M.clean(null);
    try {
      return M.clean(JSON.parse(localStorage.getItem(cacheKey(id)) || "null"));
    } catch {
      return M.clean(null);
    }
  }
  // (10.313) The startup splash shows the card background this player wears (the owner asked). The splash runs
  // before any script, so it gets the finished CSS (under 100KB; the biggest background is about 90KB).
  const SPLASH_KEY = "aiglish_splash_card",
    SPLASH_ID_KEY = "aiglish_splash_card_id";
  // (Codex, PR #677) A copy kept before 10.316 (only in IndexedDB when large) is moved to the browser's storage as soon as
  // this script runs (after the app's storage has opened), not only when the collection is next read.
  try {
    const kept = JSON.parse(localStorage.getItem(SPLASH_KEY) || "null");
    if (kept && kept.v !== 2 && typeof kept.css === "string") localStorage.setItem(SPLASH_KEY, JSON.stringify({ ...kept, v: 2 }));
  } catch {}
  function splashCard(col, id) {
    try {
      const bg = col?.equipped?.bg || "",
        art = bg ? A.item(bg) : null;
      const old = JSON.parse(localStorage.getItem(SPLASH_KEY) || "null");
      // (10.320) Also just the id, a few bytes: when the CSS cannot stay in the browser's storage (it is nearly full on a
      // phone with a lot saved), the splash loads gacha-art.js itself and paints the background from the id.
      const idOld = JSON.parse(localStorage.getItem(SPLASH_ID_KEY) || "null");
      if (art && !(idOld && idOld.uid === id && idOld.bg === bg)) localStorage.setItem(SPLASH_ID_KEY, JSON.stringify({ uid: id, bg }));
      if (!art && idOld && idOld.uid === id) localStorage.removeItem(SPLASH_ID_KEY);
      if (!art) {
        if (old && old.uid === id) localStorage.removeItem(SPLASH_KEY);
        return;
      }
      // (10.316) v:2 — written again once, so a large background kept only in IndexedDB before reaches the browser's storage.
      if (old && old.v === 2 && old.uid === id && old.css === art.css) return;
      if (art.css.length > 120000) {
        if (old && old.uid === id) localStorage.removeItem(SPLASH_KEY);
        return;
      }
      try {
        localStorage.setItem(SPLASH_KEY, JSON.stringify({ v: 2, uid: id, bg, css: art.css, anim: art.anim || "" }));
      } catch {
        // (Codex, PR #681) Did not fit: the old background's CSS does not stay to be shown instead (the id draws it).
        localStorage.removeItem(SPLASH_KEY);
      }
    } catch {}
  }
  function keep(col, id) {
    try {
      localStorage.setItem(cacheKey(id), JSON.stringify({ ...col, pulls: {} }));
    } catch {}
    splashCard(col, id);
    try {
      root.dispatchEvent(new CustomEvent("aiglish-collection", { detail: { id } }));
    } catch {}
  }
  let loaded = "";
  // Reads the collection from the cloud once per account per session (when the gacha screen first opens).
  async function load() {
    const id = uid();
    if (!id || loaded === id || !root.db || !root.fbGetDoc) return mine(id);
    try {
      const snap = await root.fbGetDoc(root.fbDoc(root.db, "users", id, "collection", "main"));
      if (uid() !== id) return mine();
      const raw = snap.exists() ? snap.data() : null;
      let col = M.clean(raw);
      // (10.309) A word's time written as a map by the old bug: written back once as the number read from it, before
      // anything is added to it (an increment on a map would replace it with only what is added). Read counts as done
      // (and times are sent) only after this.
      const broken = Object.entries(raw?.items && typeof raw.items === "object" ? raw.items : {}).filter(([x, v]) => col.items[x] && v && typeof v.ms === "object" && v.ms !== null);
      // (Codex, PR #670) Written in a transaction that reads the document again and writes only the times that are still
      // maps: another device may have repaired one and added to it meanwhile (that newer time is kept).
      if (broken.length && root.fbRunTransaction)
        col = await root.fbRunTransaction(root.db, async (tx) => {
          const ref = root.fbDoc(root.db, "users", id, "collection", "main"),
            again = await tx.get(ref),
            data = again.exists() ? again.data() : null,
            now = M.clean(data);
          const still = Object.entries(data?.items && typeof data.items === "object" ? data.items : {}).filter(([x, v]) => now.items[x] && v && typeof v.ms === "object" && v.ms !== null);
          if (still.length) tx.set(ref, { items: Object.fromEntries(still.map(([x]) => [x, { ms: now.items[x].ms }])) }, { merge: true });
          return now;
        });
      if (uid() !== id) return mine();
      loaded = id;
      keep(col, id);
    } catch {}
    return mine(id);
  }

  // ---- the pull ----
  const fail = (message, code) => Object.assign(Error(message), { code: "gacha/" + code });
  function busy(id) {
    try {
      if (root.Poker?._session?.()) return "ポーカーの勝負が終わってから引いてください。";
    } catch {}
    try {
      if (root.Daifugo?._ui?.()) return "大富豪を閉じてから引いてください。";
    } catch {}
    return "";
  }
  // Points earned here and not yet sent go to the cloud first (at most 6 seconds; the transaction checks the
  // real balance whatever happens here).
  async function sendPoints() {
    const SP = root.StudyPoints;
    if (!SP) return;
    await Promise.race([
      (async () => {
        try {
          await SP.refresh?.();
        } catch {}
        try {
          await SP.flush?.();
        } catch {}
      })(),
      new Promise((resolve) => setTimeout(resolve, 6000)),
    ]);
  }
  function readJob(id) {
    try {
      const job = JSON.parse(localStorage.getItem(jobKey(id)) || "null");
      return job && typeof job.key === "string" && (job.kind === "pull" || job.kind === "ticket") ? job : null;
    } catch {
      return null;
    }
  }
  function saveJob(id, job) {
    try {
      if (job) localStorage.setItem(jobKey(id), JSON.stringify(job));
      else localStorage.removeItem(jobKey(id));
    } catch {}
  }
  // kind "pull" with n = 1 or 10, or kind "ticket" with t = a rarity. Resolves to
  // { job, ids, dup, tickets, col, again } (again: a pull that had already gone through).
  let running = null;
  function draw(kind, n, t) {
    if (running) return running;
    running = (async () => {
      const id = uid();
      if (!id) throw fail("ゲストでは引けません。ログインしてください。", "guest");
      if (root.navigator && root.navigator.onLine === false) throw fail("通信できないときは引けません。電波を確認してください。", "offline");
      if (!root.db || !root.fbRunTransaction || !root.fbDoc) throw fail("いまは引けません。アプリを開き直してください。", "unready");
      const why = busy(id);
      if (why) throw fail(why, "busy");
      // An unfinished pull from before: the same button again is a retry with the same key (never a second
      // charge). Another button is a new pull, but the one before is looked up first in the same transaction
      // (if it went through, its result is shown and nothing new is drawn).
      const want = { kind, n: kind === "pull" ? (n === 10 ? 10 : 1) : 1, t: kind === "ticket" ? t : null };
      const saved = readJob(id);
      const same = saved && saved.kind === want.kind && saved.n === want.n && saved.t === want.t;
      const job = same ? saved : { key: newKey(kind === "ticket" ? "ticket" : "gacha"), ...want, at: Date.now(), prev: saved ? { key: saved.key, kind: saved.kind, n: saved.n, t: saved.t } : null };
      saveJob(id, job);
      if (job.kind === "pull") await sendPoints();
      if (uid() !== id) throw fail("アカウントが変わりました。", "account");
      const P = root.StudyPointPolicy;
      let result;
      try {
        result = await root.fbRunTransaction(root.db, async (tx) => {
          const colRef = root.fbDoc(root.db, "users", id, "collection", "main"),
            walletRef = root.fbDoc(root.db, "users", id, "learningPoints", "main");
          const colSnap = await tx.get(colRef),
            walletSnap = job.kind === "pull" ? await tx.get(walletRef) : null;
          const col = M.clean(colSnap.exists() ? colSnap.data() : null);
          const done = col.pulls[job.key];
          if (done) return { col, ids: done.ids, dup: done.dup, tickets: done.tickets, wallet: null, again: true };
          const before = job.prev && col.pulls[job.prev.key];
          if (before) return { col, ids: before.ids, dup: before.dup, tickets: before.tickets, wallet: null, again: true, earlier: true };
          let ids,
            wallet = null;
          if (job.kind === "pull") {
            const w = walletSnap.exists() ? walletSnap.data() : {},
              have = Number(w.balance) || 0,
              cost = M.COST[job.n];
            if (have < cost) throw fail("ポイントが足りません（" + comma(cost) + "pt 必要です）。", "short");
            ids = M.roll(rng, catalog(), job.n);
            wallet = { balance: have - cost, revision: (Number(w.revision) || 0) + 1 };
            if (P?.addDaily && P?.day) wallet.daily = P.addDaily(w.daily, P.day(), "gacha", -cost, job.n);
          } else {
            if (!(col.tickets[job.t] > 0)) throw fail("このチケットはもうありません。", "noticket");
            const one = M.ticketDraw(rng, catalog(), col.items, job.t);
            if (!one) throw fail("このチケットで出るものは、もう全部持っています。チケットはそのまま残ります。", "allowned");
            col.tickets[job.t] -= 1;
            ids = [one];
          }
          const at = Date.now(),
            out = M.apply(col, ids, at);
          out.col.pulls = M.trimPulls({ ...out.col.pulls, [job.key]: { at, ids, dup: out.dup, tickets: out.tickets } }, M.KEEP_PULLS, job.key);
          out.col.revision += 1;
          // The whole document is written (it was read above), so the kept pull records really are trimmed.
          tx.set(colRef, out.col);
          if (wallet) {
            // (10.347: trims the settled casino keys when they have grown)
            if (root.Poker?.walletWrite) root.Poker.walletWrite(tx, walletRef, walletSnap.exists() ? walletSnap.data() : {}, wallet);
            else tx.set(walletRef, wallet, { merge: true });
            tx.set(root.fbDoc(root.db, "users", id), { studyPoints: wallet.balance, ...(root.PointTrend?.entry?.(wallet.balance) || {}) }, { merge: true });
          }
          return { col: out.col, ids, dup: out.dup, tickets: out.tickets, wallet, again: false };
        });
      } catch (error) {
        // Refused before anything was written: the next tap is a new pull.
        if (String(error?.code || "").startsWith("gacha/")) saveJob(id, null);
        throw error;
      }
      saveJob(id, null);
      if (uid() === id) {
        keep(result.col, id);
        loaded = id;
        // (10.290) The public card's count of owned items.
        if (!result.again) root.Bag?.refreshCard?.()?.catch?.(() => {});
        if (result.wallet) {
          try {
            root.StudyPoints?.restore?.({ balance: result.wallet.balance, revision: result.wallet.revision, publishedRevision: result.wallet.revision });
          } catch {}
          // (10.301) A pull does not use up today's betting allowance: only the balance
          // falls (the header's 「賭け あと○pt」 is for bets, and stays as it was).
        } else if (result.again) {
          // A pull that had gone through before: this device learns the balance from the cloud.
          try {
            await root.StudyPoints?.refresh?.();
          } catch {}
        }
      }
      return { ...result, job };
    })().finally(() => {
      running = null;
    });
    return running;
  }
  function friendly(error) {
    if (String(error?.code || "").startsWith("gacha/")) return error.message;
    const code = String(error?.code || "");
    if (code === "unavailable" || code === "deadline-exceeded" || /network|offline/i.test(String(error?.message))) return "通信できませんでした。もう一度押すと、同じ回の続きになります（二重には引かれません）。";
    if (code === "aborted") return "いま混み合っています。少し待って、もう一度お試しください。";
    return "引けませんでした。もう一度押すと、同じ回の続きになります（二重には引かれません）。" + (code ? "（コード: " + code + "）" : "");
  }

  // ---- the screen ----
  let dlg = null,
    timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  function balance() {
    try {
      const b = root.StudyPoints?.balance?.();
      return Number.isFinite(b) ? b : null;
    } catch {
      return null;
    }
  }
  function face(item, dup, ticket) {
    const ff = node("div", "gs-ff" + (item.rarity === "SR" ? " is-sr" : ""));
    const tx = node("div", "gs-tx");
    tx.append(node("span", "gs-nm", item.name), node("span", "gs-kd", item.kindName));
    if (dup) tx.append(node("span", "gs-dup", ticket ? "カケラ +1 ・ チケットになりました" : "カケラ +1"));
    else tx.append(node("span", "gs-new", "NEW"));
    ff.append(node("span", "gs-rk", item.rarity), node("span", "gs-ln"), tx);
    return ff;
  }
  function flip(item, dup, ticket, cls) {
    const f = node("div", "gs-flip" + (cls ? " " + cls : ""));
    f.style.setProperty("--rc", RC[item.rarity]);
    const back = node("div", "gs-fb");
    back.append(node("i", "gs-seal"));
    f.append(node("div", "gs-glow"), back, face(item, dup, ticket));
    f.dataset.rarity = item.rarity;
    f.dataset.id = item.id;
    if (item.kind === "bg" || item.kind === "fx") {
      f.setAttribute("role", "button");
      f.tabIndex = 0;
      f.setAttribute("aria-label", item.name + "（" + item.kindName + "）を見る");
      const show = () => f.classList.contains("is-open") && preview(item);
      f.addEventListener("click", show);
      f.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), show()));
    }
    return f;
  }
  function sparks(host, color, n, big) {
    for (let i = 0; i < n; i++) {
      const s = node("span", "gs-sp" + (big ? " is-big" : ""), "✦");
      s.style.cssText = "--rc:" + color + ";left:" + (15 + Math.random() * 70) + "%;top:" + (18 + Math.random() * 50) + "%;animation-delay:" + -Math.random() * 1.6 + "s";
      host.append(s);
    }
  }
  // (10.295) The reveal, staged by rarity. Motion setting: "off" (or the device's reduce-motion)
  // opens at once; "calm" keeps a short, quiet version; "full" gets the whole staging.
  const motionMode = () => {
    if (root.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "off";
    const m = document.documentElement.dataset.motion;
    return m === "off" || m === "test" ? "off" : m === "calm" ? "calm" : "full";
  };
  // A ring of light bursting from a card as it opens, and rays behind a rare one.
  function burst(card, rarity) {
    const ring = node("span", "gs-ring");
    ring.style.setProperty("--rc", RC[rarity]);
    card.append(ring);
    later(() => ring.remove(), 950);
  }
  function rays(host, rarity) {
    const r = node("div", "gs-rays" + (rarity === "SR" ? " is-sr" : ""));
    r.style.setProperty("--rc", RC[rarity]);
    host.prepend(r);
    return r;
  }
  // A wash of light over the stage when an SR opens.
  function flash(rv) {
    const f = node("div", "gs-flash");
    rv.append(f);
    later(() => f.remove(), 700);
  }
  function preview(item) {
    const box = node("div", "gs-pv"),
      inner = node("div", "gs-pv-in"),
      card = node("div", "gs-pv-card");
    A.paint(card, item.kind === "bg" ? { bg: item.id } : { fx: item.id });
    const close = node("button", "gs-btn", "とじる");
    close.type = "button";
    close.onclick = () => box.remove();
    box.onclick = (e) => e.target === box && box.remove();
    inner.append(card, node("p", "", item.name + "（" + item.kindName + "・" + item.rarity + "）"), close);
    box.append(inner);
    dlg.append(box);
    close.focus();
  }
  function showBalance() {
    if (!dlg) return;
    const b = balance();
    dlg.querySelector(".gs-bal").textContent = b == null ? "" : "所持 " + comma(b) + " pt";
    for (const btn of dlg.querySelectorAll(".gs-ctl [data-n]")) btn.disabled = !uid() || (b != null && b < M.COST[btn.dataset.n]);
  }
  function message(text) {
    const m = dlg?.querySelector(".gs-msg");
    if (!m) return;
    m.textContent = text || "";
    m.hidden = !text;
  }
  function box(which) {
    const el = dlg.querySelector(".gs-box");
    if (!el.hidden && el.dataset.which === which) {
      el.hidden = true;
      return;
    }
    el.dataset.which = which;
    el.replaceChildren();
    if (which === "odds") {
      el.append("SR 1%　R 9%　UC 30%　C 60%", node("br"), "10回引くと、UC以上が1つは出ます。", node("br"), "同じものが出たらカケラになり、10個で", node("br"), "まだ持っていないものが出るチケットになります。");
    } else {
      const col = mine();
      const line = M.RARITIES.map((r) => r + " " + col.shards[r] + "/" + M.SHARDS_PER_TICKET).join("　");
      el.append(node("b", "", "カケラ"), node("br"), line);
      const have = M.RARITIES.filter((r) => col.tickets[r] > 0);
      el.append(node("br"), node("b", "", "チケット"), node("br"));
      if (!have.length) el.append("まだありません。");
      for (const r of have) {
        const b = node("button", "gs-btn", r + "以上のチケットを使う（" + col.tickets[r] + "枚）");
        b.type = "button";
        b.onclick = () => {
          el.hidden = true;
          go("ticket", 1, r);
        };
        el.append(b, node("br"));
      }
    }
    el.hidden = false;
  }
  function reset() {
    if (!dlg) return;
    stop();
    dlg.classList.remove("is-revealing", "is-drawing");
    dlg.querySelector(".gs-reveal").replaceChildren();
    dlg.querySelector(".gs-deck").style.opacity = 1;
    dlg.querySelector(".gs-ctl").classList.remove("is-hidden");
    dlg.querySelector(".gs-foot").hidden = false;
    dlg.querySelectorAll(".gs-after,.gs-skip").forEach((x) => x.remove());
    showBalance();
  }
  function finish() {
    if (!dlg || dlg.querySelector(".gs-after")) return;
    dlg.querySelector(".gs-skip")?.remove();
    const after = node("div", "gs-after"),
      again = node("button", "gs-btn", "もう一度"),
      close = node("button", "gs-btn", root.Bag ? "カバンを見る" : "とじる");
    again.type = close.type = "button";
    again.onclick = reset;
    close.onclick = () => {
      dlg.close();
      root.Bag?.open();
    };
    after.append(again, close);
    dlg.append(after);
    showBalance();
    again.focus();
  }
  function skip(fin) {
    const b = node("button", "gs-skip", "スキップ ›");
    b.type = "button";
    b.onclick = () => {
      stop();
      fin();
    };
    dlg.append(b);
  }
  // (10.297) Staging plans by rarity rank (C, UC, R, SR): when the hint glow, rays and trembling
  // start, when the seal cracks and when the card turns over. Much quicker than 10.295, with the
  // rarer cards building up longer and louder; an SR is in a class of its own.
  const PLAN_ONE = [
    { hint: 0, rays: 0, shake: 0, crack: 400, open: 600 },
    { hint: 240, rays: 0, shake: 0, crack: 540, open: 760 },
    { hint: 220, rays: 320, shake: 460, crack: 800, open: 1040 },
    { hint: 220, rays: 300, shake: 440, crack: 1020, open: 1320 },
  ];
  // One card of a 10-pull: snappier, then it leaves and the next comes.
  const PLAN_TEN = [
    { hint: 0, rays: 0, shake: 0, crack: 180, open: 280, hold: 240 },
    { hint: 140, rays: 0, shake: 0, crack: 260, open: 380, hold: 300 },
    { hint: 140, rays: 220, shake: 300, crack: 520, open: 660, hold: 380 },
    { hint: 140, rays: 200, shake: 280, crack: 720, open: 900, hold: 460 },
  ];
  // The card turns over: ring of light, sparks, and for an SR a flash over the whole stage.
  function openCard(rv, f, item, mode) {
    const rank = M.rank(item.rarity);
    f.classList.remove("is-lift", "is-shake");
    f.classList.add("is-open", "is-hint");
    f.querySelector(".gs-seal")?.classList.add("gs-crack");
    if (mode === "off") return;
    if (rank >= 1) burst(f, item.rarity);
    if (rank === 3) {
      burst(f, item.rarity);
      flash(rv);
      sparks(rv, RC.SR, 26, true);
    } else if (rank === 2) sparks(rv, RC.R, 14);
  }
  // The build-up before a card opens (hint glow, rays, trembling, the seal cracking).
  function buildUp(rv, f, item, plan, mode, t) {
    const rank = M.rank(item.rarity);
    f.classList.add("gs-enter");
    later(() => f.classList.add("is-lift"), 40 * t);
    if (plan.hint) later(() => f.classList.add("is-hint"), plan.hint * t);
    if (mode === "full" && plan.rays) later(() => rays(rv, item.rarity), plan.rays * t);
    if (mode === "full" && plan.shake) later(() => f.classList.add("is-shake"), plan.shake * t);
    later(() => f.querySelector(".gs-seal")?.classList.add("gs-crack"), plan.crack * t);
    if (mode === "full" && rank === 3) later(() => flash(rv), plan.crack * t);
  }
  // The ten results as a grid (the end of a 10-pull, or at once with motion off / on skip).
  function showGrid(result, items, mode) {
    stop();
    const rv = dlg.querySelector(".gs-reveal");
    rv.replaceChildren();
    const grid = node("div", "gs-grid");
    items.forEach((it, i) => {
      const f = flip(it, result.dup[i], result.tickets[i], "gs-deal");
      f.style.setProperty("--fx", (i % 2 ? -60 : 60) + "px");
      f.style.setProperty("--fy", 200 - Math.floor(i / 2) * 60 + "px");
      f.style.animationDelay = i * 45 + "ms";
      f.classList.add("is-open", "is-hint");
      grid.append(f);
    });
    rv.append(grid);
    const best = Math.max(...items.map((it) => M.rank(it.rarity)));
    if (mode !== "off" && best >= 2) {
      if (best === 3) rays(rv, "SR");
      sparks(rv, best === 3 ? RC.SR : RC.R, best === 3 ? 22 : 12, best === 3);
    }
    finish();
  }
  function reveal(result) {
    const items = result.ids.map(describe);
    const rv = dlg.querySelector(".gs-reveal");
    const mode = motionMode();
    dlg.classList.remove("is-drawing");
    dlg.querySelector(".gs-deck").style.opacity = 0.3;
    rv.replaceChildren();
    if (items.length === 1) {
      const it = items[0],
        f = flip(it, result.dup[0], result.tickets[0]);
      rv.append(f);
      const fin = () => {
        stop();
        openCard(rv, f, it, mode);
        finish();
      };
      if (mode === "off") return fin();
      skip(fin);
      dlg.classList.add("is-revealing");
      const t = mode === "calm" ? 0.55 : 1,
        plan = PLAN_ONE[M.rank(it.rarity)];
      buildUp(rv, f, it, plan, mode, t);
      later(fin, plan.open * t);
      return;
    }
    // (10.297) A 10-pull turns the cards over one by one, big, each with its own staging, and
    // ends with the ten in a grid. (10.298) It no longer moves on by itself: a tap during the
    // build-up opens the card at once, the next tap moves to the next card (the tenth to the
    // grid). スキップ still jumps straight to the grid.
    if (mode === "off") return showGrid(result, items, mode);
    skip(() => showGrid(result, items, mode));
    dlg.classList.add("is-revealing");
    const t = mode === "calm" ? 0.55 : 1;
    const prog = node("div", "gs-progress");
    const hint = node("div", "gs-taphint", "タップで次へ");
    const tap = node("div", "gs-tap");
    tap.setAttribute("aria-hidden", "true");
    rv.append(prog, hint, tap);
    let i = 0,
      advance = null;
    tap.onclick = () => advance?.();
    const step = () => {
      if (i >= items.length) return showGrid(result, items, mode);
      const it = items[i],
        plan = PLAN_TEN[M.rank(it.rarity)];
      prog.textContent = i + 1 + " / " + items.length;
      rv.querySelectorAll(".gs-flip,.gs-rays,.gs-sp,.gs-flash").forEach((x) => x.remove());
      const f = flip(it, result.dup[i], result.tickets[i], "gs-seq");
      rv.insertBefore(f, tap);
      buildUp(rv, f, it, plan, mode, t);
      let opened = false;
      const open = () => {
        if (opened) return;
        opened = true;
        stop();
        openCard(rv, f, it, mode);
      };
      later(open, plan.open * t);
      advance = () => {
        if (!opened) return open();
        i++;
        step();
      };
    };
    step();
  }
  // (10.297) While the pull is on its way to the cloud, a card already rises and glows, so the
  // tap answers at once instead of the screen sitting still until the result comes back.
  function waiting() {
    const rv = dlg.querySelector(".gs-reveal");
    rv.replaceChildren();
    dlg.querySelector(".gs-deck").style.opacity = 0.3;
    if (motionMode() === "off") return;
    dlg.classList.add("is-drawing");
    const w = node("div", "gs-flip gs-wait");
    const back = node("div", "gs-fb");
    back.append(node("i", "gs-seal"));
    w.append(node("div", "gs-glow"), back);
    rv.append(w);
    sparks(rv, "#e8d6a8", 8);
  }
  async function go(kind, n, t) {
    if (!dlg) return;
    message("");
    dlg.querySelector(".gs-box").hidden = true;
    const ctl = dlg.querySelector(".gs-ctl");
    ctl.classList.add("is-hidden");
    dlg.querySelector(".gs-foot").hidden = true;
    waiting();
    try {
      const result = await draw(kind, n, t);
      if (!dlg?.open) return;
      if (result.earlier) message("前に引いた回の結果です（今回はまだ引いていません）。");
      reveal(result);
    } catch (error) {
      if (!dlg?.open) return;
      stop();
      dlg.classList.remove("is-drawing");
      dlg.querySelector(".gs-reveal").replaceChildren();
      dlg.querySelector(".gs-deck").style.opacity = 1;
      ctl.classList.remove("is-hidden");
      dlg.querySelector(".gs-foot").hidden = false;
      message(friendly(error));
      showBalance();
    }
  }
  function open() {
    if (dlg?.open) return;
    if (!dlg) {
      dlg = node("dialog", "gacha-screen");
      dlg.setAttribute("aria-label", "ガチャ");
      dlg.innerHTML =
        '<div class="gs-stage"><div class="gs-spot"></div><div class="gs-deck">' +
        [0, 1, 2, 3].map((i) => '<div class="gs-card is-back" style="transform:translate(' + i * 2 + "px," + -i * 2 + 'px)"><i class="gs-seal"></i></div>').join("") +
        '</div><div class="gs-reveal"></div></div><header class="gs-top"><h2>ガチャ</h2><span class="gs-bal"></span><button type="button" class="gs-close" aria-label="とじる">×</button></header><div class="gs-ctl"><button type="button" class="gs-btn" data-n="1">1回<small>100 pt</small></button><button type="button" class="gs-btn is-main" data-n="10">10回<small>1,000 pt</small></button></div><p class="gs-msg" role="status" hidden></p><div class="gs-box" hidden></div><div class="gs-foot"><button type="button" class="gs-link" data-box="odds">提供割合</button><button type="button" class="gs-link" data-box="mine">カケラとチケット</button></div>';
      dlg.querySelector(".gs-close").onclick = () => dlg.close();
      for (const b of dlg.querySelectorAll(".gs-ctl [data-n]")) b.onclick = () => go("pull", Number(b.dataset.n));
      for (const b of dlg.querySelectorAll("[data-box]")) b.onclick = () => box(b.dataset.box);
      dlg.addEventListener("close", () => {
        stop();
        document.documentElement.classList.remove("casino-open");
      });
      document.body.append(dlg);
    }
    reset();
    message(uid() ? "" : "ゲストでは引けません。ログインしてください。");
    dlg.showModal();
    document.documentElement.classList.add("casino-open");
    load().then(showBalance);
  }

  // ---- the banner (casino.js puts it at the top of the tab) ----
  function banner() {
    const b = node("button", "gacha-banner");
    b.type = "button";
    b.setAttribute("aria-label", "ガチャをひらく");
    b.innerHTML = '<span class="gb-in"><span class="gb-title">ガチャ</span><span class="gb-sub">称号・背景・エフェクトが手に入ります</span><span class="gb-go">ひく</span></span><span class="gb-deck" aria-hidden="true"><span></span><span></span><span></span></span>';
    b.onclick = open;
    return b;
  }

  root.Gacha = Object.freeze({ open, banner, draw, mine, keep, describe, catalog, load, loaded: () => loaded });
})(window);
