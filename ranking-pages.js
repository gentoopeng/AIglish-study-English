// ランキング as pages (10.286): one page a ranking, swiped sideways: 今日の表彰台 (the study tab's podium, moved
// here), 総合, 総勉強時間, ポイント, カジノ (all games' net), コレクション (10.292), 連打の最高. Each page: the top three in large
// numerals, the next ones, and your own place. One read fills them all (ranking.js, group "all").
// 総合: each record turned into a 0-100 score by place (top = 100), then 50% study time, 25% words rated,
// 15% points, 10% collection (how many gacha items, from the public card: 10.292).
(function (root) {
  "use strict";
  const WEIGHTS = { time: 0.5, words: 0.25, points: 0.15, collection: 0.1 };
  // Place-based 0-100 scores for one record: ties share the better place.
  function scores(rows, key) {
    const values = rows.map((r) => Math.max(0, Number(r[key]) || 0));
    const sorted = [...values].sort((a, b) => b - a);
    const n = rows.length;
    return values.map((v) => (n <= 1 ? 100 : (1 - sorted.indexOf(v) / (n - 1)) * 100));
  }
  // The overall score of every row (same order as rows).
  function overall(rows) {
    const parts = Object.keys(WEIGHTS).map((key) => [WEIGHTS[key], scores(rows, key)]);
    return rows.map((_, i) => Math.round(parts.reduce((sum, [w, s]) => sum + w * s[i], 0) * 10) / 10);
  }
  // Casino: every game's net (すごろくビンゴ with its jackpots), from CasinoStats' flat keys.
  function casinoNet(row) {
    let sum = 0,
      played = false;
    for (const [key, value] of Object.entries(row)) {
      if (/^[a-z]+:n$/.test(key) && Number.isFinite(value)) {
        sum += value;
        if (Number(row[key.split(":")[0] + ":p"]) > 0) played = true;
      }
    }
    return played ? sum : null;
  }
  const comma = (v) => Math.round(Number(v) || 0).toLocaleString("ja-JP");
  const hours = (s) => {
    s = Math.max(0, Number(s) || 0);
    const h = Math.floor(s / 3600),
      m = Math.floor((s % 3600) / 60);
    return h ? h + "時間" + (m ? m + "分" : "") : m + "分";
  };
  const PAGES = [
    { key: "today", title: "今日の表彰台", sub: "今日の勉強時間" },
    { key: "overall", title: "総合", sub: "勉強50%・単語25%・ポイント15%・コレクション10%", value: (r) => r.overall, show: (v) => v.toFixed(1) + "点", has: (r) => r.overall > 0 },
    { key: "time", title: "総勉強時間", label: "合計勉強時間", sub: "これまで", value: (r) => r.time, show: hours, has: (r) => r.time > 0 },
    { key: "points", title: "ポイント", label: "ポイント", sub: "いま持っている", value: (r) => r.points, show: (v) => comma(v) + "pt", has: (r) => r.points > 0 },
    { key: "casino", title: "カジノ", sub: "全ゲームの累計の増減", value: (r) => r.casino, show: (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + comma(Math.abs(v)) + "pt", has: (r) => r.casino !== null },
    { key: "collection", title: "コレクション", sub: "ガチャで集めた数", value: (r) => r.collection, show: (v) => comma(v) + "個", has: (r) => Number(r.collection) > 0 },
    { key: "tap", title: "連打の最高", sub: "10秒の連打", value: (r) => r["sugoroku:t"], show: (v) => comma(v) + "回", has: (r) => Number(r["sugoroku:t"]) > 0 },
  ];
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  let page = 0;
  // ctx: { rows (others and you), user, ready, detail(entry, place, label), avatar, name, podium (the today page's element) }
  function render(host, ctx) {
    const rows = ctx.rows.map((r) => ({ ...r }));
    const all = overall(rows);
    rows.forEach((r, i) => {
      r.overall = all[i];
      r.casino = casinoNet(r);
    });
    let pager = host.querySelector(".rk-pages");
    if (!pager) {
      host.replaceChildren();
      pager = el("div", "rk-pages");
      pager.setAttribute("aria-label", "ランキング（横にスワイプ）");
      const dots = el("div", "rk-dots");
      host.append(pager, dots);
      pager.addEventListener("scroll", () => {
        const i = Math.round(pager.scrollLeft / Math.max(1, pager.clientWidth));
        if (i !== page) {
          page = i;
          dots.querySelectorAll("i").forEach((d, j) => d.classList.toggle("on", j === i));
        }
      });
    }
    const dots = host.querySelector(".rk-dots");
    if (dots.children.length !== PAGES.length) {
      dots.replaceChildren(...PAGES.map((_, j) => el("i", j === page ? "on" : "")));
    }
    PAGES.forEach((p, index) => {
      let sec = pager.querySelector('[data-rk-page="' + p.key + '"]');
      if (!sec) {
        sec = el("section", "rk-page");
        sec.dataset.rkPage = p.key;
        const head = el("div", "rk-head");
        head.append(el("h2", "", p.title), el("span", "rk-sub", p.sub));
        sec.append(head, el("div", "rk-body"));
        pager.append(sec);
      }
      const body = sec.querySelector(".rk-body");
      if (p.key === "today") {
        if (ctx.podium && ctx.podium.parentElement !== body) body.append(ctx.podium);
        return;
      }
      const ranked = rows.filter(p.has).sort((a, b) => p.value(b) - p.value(a) || String(a.id).localeCompare(String(b.id)));
      const own = () => {
        const mine = ranked.findIndex((r) => r.id === ctx.user);
        return ctx.user === "GUEST-000" ? "あなた（ゲスト）は参加していません" : mine >= 0 ? "あなた　" + (mine + 1) + "位　" + p.show(p.value(ranked[mine])) : "あなた　記録なし";
      };
      const state = ctx.ready ? (ranked.length ? "list" : "none") : "wait";
      if (body.dataset.state !== state) {
        body.dataset.state = state;
        body.replaceChildren();
        if (state === "wait") body.append(el("p", "rk-empty", "更新ボタン（↻）でランキングを取得します。"));
        if (state === "none") body.append(el("p", "rk-empty", "まだ記録がありません。"));
        if (state === "list") body.append(el("ol", "rk-top"), el("ol", "rk-rest"), el("p", "rk-own"));
      }
      if (state !== "list") return;
      // Each list is rebuilt only when its people or their order change; otherwise only the numbers are updated
      // (so the top three do not jump when someone further down moves).
      const fill = (list, part, from) => {
        const order = JSON.stringify(part.map((r) => [r.id, r.name, r.appearance, r.avatar ? 1 : 0, r.id === ctx.user]));
        if (list.dataset.order === order) {
          list.querySelectorAll(".rk-v").forEach((v, i) => {
            const text = p.show(p.value(part[i]));
            if (v.textContent !== text) v.textContent = text;
          });
          return;
        }
        list.dataset.order = order;
        list.replaceChildren();
        part.forEach((r, k) => {
          const i = from + k;
          const li = el("li", (i < 3 ? "rk-t rk-p" + (i + 1) : "rk-r") + (r.id === ctx.user ? " is-self" : ""));
          const b = el("button", "rk-row");
          b.type = "button";
          const nm = el("span", "rk-name");
          ctx.name(nm, r.name, r.appearance);
          b.append(el("span", "rk-n", String(i + 1)), ctx.avatar(r.avatar, r.name, r.appearance), nm, el("span", "rk-v", p.show(p.value(r))));
          b.setAttribute("aria-label", (p.label || p.title) + " " + (i + 1) + "位 " + r.name + "の詳細");
          b.onclick = () => ctx.detail(r, i + 1, p.label || p.title);
          li.append(b);
          list.append(li);
        });
      };
      fill(body.querySelector(".rk-top"), ranked.slice(0, 3), 0);
      fill(body.querySelector(".rk-rest"), ranked.slice(3, 7), 3);
      const o = body.querySelector(".rk-own");
      if (o.textContent !== own()) o.textContent = own();
    });
  }
  // Your overall place among rows (null when unknown).
  function place(rows, user) {
    if (!rows.length || !rows.some((r) => r.id === user)) return null;
    const all = overall(rows);
    const mine = all[rows.findIndex((r) => r.id === user)];
    return 1 + all.filter((v) => v > mine).length;
  }
  const api = { WEIGHTS, scores, overall, casinoNet, place, PAGES };
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof window !== "undefined") root.RankingPages = Object.freeze({ ...api, render, current: () => PAGES[page]?.key || null, show: (key) => { const i = PAGES.findIndex((p) => p.key === key); const g = document.querySelector(".rk-pages"); if (i >= 0 && g) { g.scrollLeft = i * g.clientWidth; page = i; } } });
})(typeof window !== "undefined" ? window : globalThis);
