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
  function keep(col, id) {
    try {
      localStorage.setItem(cacheKey(id), JSON.stringify({ ...col, pulls: {} }));
    } catch {}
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
      loaded = id;
      keep(M.clean(snap.exists() ? snap.data() : null), id);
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
            tx.set(walletRef, wallet, { merge: true });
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
  function sparks(host, color, n) {
    for (let i = 0; i < n; i++) {
      const s = node("span", "gs-sp", "✦");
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
    dlg.classList.remove("is-revealing");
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
  function reveal(result) {
    const items = result.ids.map(describe);
    const rv = dlg.querySelector(".gs-reveal");
    const mode = motionMode();
    dlg.querySelector(".gs-deck").style.opacity = 0.3;
    rv.replaceChildren();
    if (items.length === 1) {
      const it = items[0],
        rank = M.rank(it.rarity),
        f = flip(it, result.dup[0], result.tickets[0]);
      rv.append(f);
      const fin = () => {
        f.classList.remove("is-lift", "is-shake");
        f.classList.add("is-open", "is-hint");
        f.querySelector(".gs-seal")?.classList.add("gs-crack");
        if (mode !== "off" && rank >= 1) burst(f, it.rarity);
        if (mode !== "off" && rank >= 2 && !rv.querySelector(".gs-sp")) sparks(rv, RC[it.rarity], it.rarity === "SR" ? 18 : 10);
        finish();
      };
      if (mode === "off") return fin();
      skip(fin);
      dlg.classList.add("is-revealing");
      const t = mode === "calm" ? 0.55 : 1;
      // The card rises from the deck, glows in its rarity's colour, trembles, the seal cracks,
      // then it turns over. Rarer = longer build-up, rays behind it for R and up.
      f.classList.add("gs-enter");
      later(() => f.classList.add("is-lift"), 60 * t);
      later(() => rank >= 1 && f.classList.add("is-hint"), 650 * t);
      if (mode === "full" && rank >= 2) later(() => rays(rv, it.rarity), 800);
      later(() => mode === "full" && rank >= 1 && f.classList.add("is-shake"), 1050 * t);
      later(() => f.querySelector(".gs-seal")?.classList.add("gs-crack"), (rank >= 2 ? 1650 : 1300) * t);
      later(fin, (rank >= 2 ? 2050 : 1700) * t);
      return;
    }
    const grid = node("div", "gs-grid");
    const cards = items.map((it, i) => {
      const f = flip(it, result.dup[i], result.tickets[i], "gs-deal");
      f.style.setProperty("--fx", (i % 2 ? -60 : 60) + "px");
      f.style.setProperty("--fy", 200 - Math.floor(i / 2) * 60 + "px");
      f.style.animationDelay = i * 60 + "ms";
      grid.append(f);
      return f;
    });
    rv.append(grid);
    const open = (i) => {
      const c = cards[i];
      if (!c || c.classList.contains("is-open")) return;
      c.style.animation = "none";
      c.classList.remove("is-shake");
      c.classList.add("is-open", "is-hint");
      c.querySelector(".gs-seal")?.classList.add("gs-crack");
      if (mode !== "off" && M.rank(items[i].rarity) >= 2) {
        burst(c, items[i].rarity);
        sparks(c, RC[items[i].rarity], items[i].rarity === "SR" ? 8 : 5);
      }
    };
    const fin = () => {
      cards.forEach((_, i) => open(i));
      finish();
    };
    if (mode === "off") return fin();
    skip(fin);
    dlg.classList.add("is-revealing");
    const t = mode === "calm" ? 0.55 : 1,
      step = 210 * t,
      start = 850 * t;
    cards.forEach((c, i) => {
      // A rare card glows (and trembles, in full motion) just before its turn.
      if (M.rank(items[i].rarity) >= 1) later(() => c.classList.add("is-hint"), start + i * step - 180 * t);
      if (mode === "full" && M.rank(items[i].rarity) >= 2) later(() => c.classList.add("is-shake"), start + i * step - 180 * t);
      later(() => open(i), start + i * step);
    });
    later(fin, start + items.length * step + 350 * t);
  }
  async function go(kind, n, t) {
    if (!dlg) return;
    message("");
    dlg.querySelector(".gs-box").hidden = true;
    const ctl = dlg.querySelector(".gs-ctl");
    ctl.classList.add("is-hidden");
    dlg.querySelector(".gs-foot").hidden = true;
    try {
      const result = await draw(kind, n, t);
      if (!dlg?.open) return;
      if (result.earlier) message("前に引いた回の結果です（今回はまだ引いていません）。");
      reveal(result);
    } catch (error) {
      if (!dlg?.open) return;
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

  root.Gacha = Object.freeze({ open, banner, draw, mine, keep, describe, catalog, load });
})(window);
