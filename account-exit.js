// Leaving the account (10.249). The menu's ログアウト was taken out in 10.168, which left a guest no way back to the
// login screen. Now: a guest sees 「ログイン・新規登録」 at the top of the menu, and 設定 ends with 「アカウント」:
// 「ログイン画面に戻る」 for a guest, 「ログアウト」 for an account. Both ask first, then use window.logoutToGate.
(function () {
  "use strict";
  const guest = () => typeof myId !== "string" || !myId || myId === "GUEST-000";
  const ask = (text) => Promise.resolve(window.confirm(text));
  async function leave() {
    const text = guest()
      ? "ログイン画面に戻ります。ゲストで使った記録（理解度など）はアカウントに引き継げません。よろしいですか？"
      : "ログアウトします。記録はアカウントに保存されていて、もう一度ログインすれば続きから使えます。よろしいですか？";
    if (!(await ask(text))) return false;
    await window.logoutToGate?.();
    return true;
  }
  function draw() {
    const menu = document.getElementById("guestLoginMenuButton");
    if (menu) menu.hidden = !guest();
    const button = document.getElementById("settingsLogoutButton"),
      note = document.getElementById("settingsAccountNote");
    if (button) button.textContent = guest() ? "ログイン画面に戻る" : "ログアウト";
    if (note) note.textContent = guest() ? "今はゲストで使っています。アカウントを作ると、記録がクラウドに保存されます。" : "";
  }
  document.getElementById("guestLoginMenuButton")?.addEventListener("click", leave);
  document.getElementById("settingsLogoutButton")?.addEventListener("click", leave);
  // Drawn when the menu or the settings open (the account is known by then), and once now.
  const wrap = (name) => {
    const original = window[name];
    if (typeof original !== "function" || original.__accountExit) return;
    const wrapped = function () {
      const result = original.apply(this, arguments);
      draw();
      return result;
    };
    wrapped.__accountExit = true;
    window[name] = wrapped;
  };
  wrap("toggleSidebar");
  wrap("openSettingsDialog");
  window.addEventListener("learning-data-ready", draw);
  draw();
  window.AccountExit = Object.freeze({ leave, draw });
})();
