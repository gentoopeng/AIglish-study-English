// メンテナンス中の画面 (10.283). While ON is true, every visitor sees a full-screen notice and cannot use the
// app; whoever enters the admin password gets in on that device (kept until the notice is switched off).
// The app keeps starting underneath (so a saved login and its saves stay as they were); the notice only
// covers it. Like every guard in this app it lives in the browser (the database rules are open), so it
// stops ordinary use, not someone who edits the page.
// Local test servers (localhost, 127.0.0.1) skip it unless the address has ?maintenance=1, so the
// smoke tests keep working; ?maintenance=1 also lets a test see it.
(function () {
  "use strict";
  var ON = true;
  var MESSAGE = "ただいまアプリを改築中です。\n新しい機能の準備が終わるまで、ログインできません。しばらくお待ちください。";
  var KEY = "aiglish_maintenance_pass";
  var HASHES = [
    "3e43d648d8d03a05389ee2375d99d8026aba3d63178992cf2312ce8aa7525feb",
    "c1fe08f08e728acf949cf8eb6f073a557964c9d7580585642b013bc89a689c3c",
  ];
  var params = "";
  try { params = location.search || ""; } catch (e) {}
  var forced = /[?&]maintenance=1\b/.test(params);
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname || "");
  if (!ON || (local && !forced)) {
    window.Maintenance = Object.freeze({ on: false });
    return;
  }
  function passed() {
    try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; }
  }
  window.Maintenance = Object.freeze({ on: true, passed: passed });
  if (passed()) return;

  function hex(buffer) {
    return Array.prototype.map.call(new Uint8Array(buffer), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  }
  function check(value) {
    var text = "aiglish-admin:" + String(value || "");
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function (d) { return HASHES.indexOf(hex(d)) >= 0; });
    }
    // (no SubtleCrypto: the app's own check, once app.js has loaded)
    return Promise.resolve(typeof window.verifyAdminPassword === "function" && window.verifyAdminPassword(value));
  }

  var style = document.createElement("style");
  style.textContent =
    "#maintenanceScreen{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:#0b1120;color:#ece7dc;font:15px/1.7 -apple-system,BlinkMacSystemFont,'Hiragino Sans','Hiragino Kaku Gothic ProN',sans-serif;text-align:center}" +
    "#maintenanceScreen .m-box{max-width:340px;width:100%}" +
    "#maintenanceScreen h1{font:600 22px/1.4 'Hiragino Mincho ProN','Yu Mincho',serif;letter-spacing:.08em;margin:0 0 14px}" +
    "#maintenanceScreen p{margin:0 0 22px;color:#b9bfcc;white-space:pre-line}" +
    "#maintenanceScreen .m-line{width:40px;height:1px;background:#cbb27c;margin:0 auto 18px}" +
    "#maintenanceScreen button,#maintenanceScreen input{font:inherit}" +
    "#maintenanceScreen .m-admin{background:none;border:0;color:#8b94a7;font-size:12px;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:8px}" +
    "#maintenanceScreen form{display:flex;flex-direction:column;gap:10px;margin-top:6px}" +
    "#maintenanceScreen input{height:44px;border-radius:8px;border:1px solid rgba(236,231,220,.2);background:#111a2d;color:#ece7dc;text-align:center;font-size:16px}" +
    "#maintenanceScreen .m-go{height:44px;border-radius:8px;border:1px solid #cbb27c;background:rgba(203,178,124,.14);color:#e8d6a8;font-weight:700;cursor:pointer}" +
    "#maintenanceScreen .m-err{color:#e8746a;font-size:13px;min-height:1.5em;margin:0}";
  var screen = document.createElement("div");
  screen.id = "maintenanceScreen";
  screen.setAttribute("role", "dialog");
  screen.setAttribute("aria-modal", "true");
  screen.setAttribute("aria-labelledby", "maintenanceTitle");
  var box = document.createElement("div");
  box.className = "m-box";
  var title = document.createElement("h1");
  title.id = "maintenanceTitle";
  title.textContent = "メンテナンス中";
  var line = document.createElement("div");
  line.className = "m-line";
  var text = document.createElement("p");
  text.textContent = MESSAGE;
  var open = document.createElement("button");
  open.type = "button";
  open.className = "m-admin";
  open.textContent = "管理者の方はこちら";
  box.append(title, line, text, open);
  screen.append(box);
  open.addEventListener("click", function () {
    open.remove();
    var form = document.createElement("form");
    var input = document.createElement("input");
    input.type = "password";
    input.id = "maintenancePass";
    input.autocomplete = "current-password";
    input.placeholder = "管理パスワード";
    input.setAttribute("aria-label", "管理パスワード");
    var go = document.createElement("button");
    go.type = "submit";
    go.className = "m-go";
    go.textContent = "入る";
    var err = document.createElement("p");
    err.className = "m-err";
    err.setAttribute("role", "alert");
    form.append(input, go, err);
    box.append(form);
    input.focus();
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      go.disabled = true;
      check(input.value).then(function (ok) {
        go.disabled = false;
        if (!ok) {
          err.textContent = "パスワードが違います。";
          input.select();
          return;
        }
        try { localStorage.setItem(KEY, "1"); } catch (e) {}
        screen.remove();
        style.remove();
      }, function () {
        go.disabled = false;
        err.textContent = "確かめられませんでした。もう一度お試しください。";
      });
    });
  });
  // Keys and taps stay on the notice (nothing under it can be reached).
  ["keydown", "keyup", "keypress"].forEach(function (type) {
    document.addEventListener(type, function (event) {
      if (!document.getElementById("maintenanceScreen") || screen.contains(event.target)) return;
      // (10.287) A key outside the notice does nothing (Enter or Space cannot press a button under it).
      event.stopImmediatePropagation();
      event.preventDefault();
      if (type === "keydown") keepFocus();
    }, true);
  });
  // Tab stays on the notice's own buttons and field: focus that leaves it comes back.
  function keepFocus() {
    const first = screen.querySelector("input:not([hidden]),button:not([disabled])");
    if (first && first.offsetParent !== null) first.focus();
    else {
      if (!screen.hasAttribute("tabindex")) screen.setAttribute("tabindex", "-1");
      screen.focus();
    }
  }
  document.addEventListener("focusin", function (event) {
    if (document.getElementById("maintenanceScreen") && !screen.contains(event.target)) keepFocus();
  }, true);
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Tab" || !document.getElementById("maintenanceScreen") || !screen.contains(event.target)) return;
    const list = Array.from(screen.querySelectorAll("input,button")).filter(function (n) { return !n.disabled && n.offsetParent !== null; });
    if (!list.length) return;
    const at = list.indexOf(document.activeElement);
    const next = event.shiftKey ? (at <= 0 ? list.length - 1 : at - 1) : (at === list.length - 1 ? 0 : at + 1);
    event.preventDefault();
    list[next].focus();
  }, true);
  function mount() {
    (document.head || document.documentElement).appendChild(style);
    (document.body || document.documentElement).appendChild(screen);
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
