// 新年イベント (10.346): from 1/1 to 1/7 (Japan time) a 「あけましておめでとう」 banner on the status tab, and the 書き初め:
// the player's goal for the year in one line, kept with the profile (profileCustomizationJson.kakizome) and shown on the
// member card through January, to the player and to others. After January nothing is shown; nothing needs removing.
(function (root) {
  "use strict";
  const YEAR = 2027,
    MAX = 30;
  const jst = (now) => new Date((now == null ? Date.now() : Number(now)) + 9 * 3600000);
  // The banner's week (1/1–1/7) and the 書き初め's month (January), both of YEAR, Japan time.
  function festive(now) {
    const d = jst(now);
    return d.getUTCFullYear() === YEAR && d.getUTCMonth() === 0 && d.getUTCDate() <= 7;
  }
  function january(now) {
    const d = jst(now);
    return d.getUTCFullYear() === YEAR && d.getUTCMonth() === 0;
  }
  // One line of plain text, at most 30 characters (no control characters).
  function clean(text) {
    return [...String(text == null ? "" : text).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim()].slice(0, MAX).join("");
  }
  // The 書き初め of a profile (an object or its JSON), when it is this year's and it is January; else "".
  function goalOf(profile, now) {
    let p = profile;
    if (typeof p === "string") {
      try {
        p = JSON.parse(p);
      } catch {
        p = null;
      }
    }
    const k = p && typeof p === "object" ? p.kakizome : null;
    if (!k || typeof k !== "object" || Number(k.year) !== YEAR || !january(now)) return "";
    return clean(k.text);
  }
  const readProfile = () => {
    try {
      return root.UserProfile?.read?.() || {};
    } catch {
      return {};
    }
  };
  const myGoal = (now) => goalOf(readProfile(), now);
  function save(text) {
    if (!root.UserProfile?.store) return false;
    const profile = { ...readProfile() },
      line = clean(text);
    if (line) profile.kakizome = { text: line, year: YEAR, at: Date.now() };
    else delete profile.kakizome;
    profile.updatedAt = Math.max(Date.now(), Number(profile.updatedAt || 0) + 1);
    root.UserProfile.store(profile);
    // Sent now, so others see it soon (as the Tangon choice).
    Promise.resolve()
      .then(() => root.AppStorage?.flush?.())
      .then(() => root.UserProfile.sync?.())
      .catch(() => {});
    try {
      root.StatusBoard?.render?.({ quiet: true });
    } catch {}
    return true;
  }
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const hiddenKey = () => "aiglish_newyear_banner_hidden_" + jst().toISOString().slice(0, 10);
  // The status tab's banner (none outside 1/1–1/7, or once closed for the day).
  function banner(now) {
    if (!festive(now)) return null;
    try {
      if (localStorage.getItem(hiddenKey())) return null;
    } catch {}
    const box = el("section", "ny-banner");
    box.setAttribute("aria-label", "新年のごあいさつ");
    const close = el("button", "ny-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "今日は閉じる");
    close.onclick = () => {
      try {
        localStorage.setItem(hiddenKey(), "1");
      } catch {}
      box.remove();
    };
    const text = el("div", "ny-text");
    text.append(el("small", "ny-kicker", "🎍 " + YEAR), el("strong", "ny-title", "あけましておめでとう"), el("span", "ny-sub", "今年もいっしょに勉強しよう。1月7日まで"));
    const goal = myGoal(now);
    const button = el("button", "ny-write", goal ? "書き初めを直す" : "書き初めを書く");
    button.type = "button";
    button.onclick = () => open();
    box.append(close, text);
    if (goal) box.append(el("p", "ny-goal", "「" + goal + "」"));
    box.append(button);
    return box;
  }
  // The 書き初め on a member card.
  function strip(goal) {
    const line = clean(goal);
    if (!line) return null;
    const box = el("div", "pc-kakizome");
    box.setAttribute("aria-label", "書き初め：" + line);
    box.append(el("small", "", "書き初め"), el("span", "pc-kakizome-text", line));
    return box;
  }
  function open() {
    if (!root.openLibraryDialog) return;
    const modal = root.openLibraryDialog(
      "書き初め",
      '<p class="library-editor-hint">' + YEAR + '年の目標を1行で書いてください（' + MAX + '文字まで）。1月の間、あなたのプロフィールカードに出ます。ほかの人にも見えます。</p>' +
        '<label for="nyGoalInput">今年の目標</label><input id="nyGoalInput" type="text" maxlength="' + MAX + '" autocomplete="off" placeholder="例：英検2級に合格する">' +
        '<p class="library-editor-error" role="alert"></p>' +
        '<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button><button type="button" class="library-editor-danger" data-ny-clear>消す</button><button type="button" class="library-editor-primary" data-ny-save>書く</button></div>'
    );
    const input = modal.querySelector("#nyGoalInput"),
      error = modal.querySelector(".library-editor-error");
    input.value = myGoal();
    modal.querySelector("[data-ny-clear]").hidden = !input.value;
    modal.querySelector("[data-ny-save]").onclick = () => {
      if (!clean(input.value)) {
        error.textContent = "目標を書いてください。";
        return;
      }
      save(input.value);
      root.closeLibraryDialog?.();
      root.showToast?.("書き初めを書きました。今年もがんばろう！", "success");
    };
    modal.querySelector("[data-ny-clear]").onclick = () => {
      save("");
      root.closeLibraryDialog?.();
    };
    setTimeout(() => input.focus(), 50);
  }
  root.NewYear = Object.freeze({ YEAR, festive, january, goalOf, myGoal, save, banner, strip, open, clean });
})(window);
