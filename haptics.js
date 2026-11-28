// Haptics: a small tick under the finger when a button is tapped.
// iPhone: WebKit has no Vibration API and never shipped one, so a transparent <label> wired to a native
// <input type="checkbox" switch> is laid inside the button; the user's own tap toggles the switch and iOS
// plays its system tick. (The technique the ios-haptics library uses; a scripted click no longer works
// since iOS 26.5, only the real tap on the label does, which is exactly what a button press is.)
// Android Chrome: navigator.vibrate(8) from a plain click listener; no overlay is needed there.
// The switch itself is a 1px hidden point, never under the finger, so scrolls starting on a button
// still scroll. Buttons that hold their own input/label/link are skipped, as is the word list
// (hundreds of rows; the tick matters on controls, not on list scrolling). Buttons inside a <form>
// are skipped too: a tap on a label runs the label's own activation instead of the button's, so a
// submit button wearing the overlay would never submit (verified in the harness).
// Setting: localStorage aiglish_haptics = "on" | "off" (default on), flipped by the settings dialog's
// 触感 row. window.AppHaptics = { on, set } tells and changes it.
(function () {
  "use strict";
  const KEY = "aiglish_haptics";
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const canVibrate = typeof navigator.vibrate === "function";
  function saved() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  }
  function on() {
    return saved() !== "off";
  }

  // ---- iPhone: the switch overlay ------------------------------------------------------------------
  function attach(el) {
    if (!el || el.tagName !== "BUTTON" || !on()) return;
    if (el.querySelector(":scope > [data-haptic-trigger]")) return;
    if (el.disabled) return;
    if (el.closest("#vocabListContainer, label, form")) return;
    if (el.querySelector("input, select, textarea, label, a")) return;
    const label = document.createElement("label");
    label.setAttribute("data-haptic-trigger", "");
    label.setAttribute("aria-hidden", "true");
    label.style.cssText =
      "position:absolute;inset:0;touch-action:manipulation;-webkit-tap-highlight-color:transparent;";
    const sw = document.createElement("input");
    sw.type = "checkbox";
    sw.setAttribute("switch", "");
    // The switch must never sit under the finger: WebKit marks a touchstart on it as handled, which cancels scrolling.
    sw.style.cssText = "position:absolute;width:1px;height:1px;margin:0;visibility:hidden;";
    // The label forwards its click to the switch; keep that copy from reaching the button's handlers a second time.
    sw.addEventListener("click", (event) => event.stopPropagation());
    label.appendChild(sw);
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    el.appendChild(label);
  }
  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.tagName === "BUTTON") attach(root);
    for (const el of root.querySelectorAll("button")) attach(el);
  }
  function clearAll() {
    for (const node of document.querySelectorAll("[data-haptic-trigger]")) node.remove();
  }
  if (isIOS) {
    scan(document.body);
    // Buttons are created and re-rendered all over the app; watch for them (and for re-renders that
    // wipe a label that was already laid, which the scan of the changed element heals).
    new MutationObserver((records) => {
      if (!on()) return;
      for (const record of records) {
        scan(record.target);
        for (const node of record.addedNodes) scan(node);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  // ---- Android: the real Vibration API --------------------------------------------------------------
  if (!isIOS && canVibrate) {
    document.addEventListener(
      "click",
      (event) => {
        if (!on()) return;
        const el = event.target;
        const button = el && el.closest ? el.closest("button") : null;
        if (button && !button.closest("#vocabListContainer")) {
          try {
            navigator.vibrate(8);
          } catch {}
        }
      },
      true
    );
  }

  // ---- The setting: one row in the settings dialog ---------------------------------------------------
  function sync() {
    const value = document.getElementById("hapticsMenuValue");
    if (value) value.textContent = on() ? "オン" : "オフ";
    const button = document.getElementById("hapticsMenuButton");
    if (button)
      button.setAttribute("aria-label", "触感：" + (on() ? "オン" : "オフ") + "。押すと切り替わります");
  }
  function set(next) {
    try {
      localStorage.setItem(KEY, next ? "on" : "off");
    } catch {}
    if (isIOS) {
      if (next) scan(document.body);
      else clearAll();
    }
    sync();
  }
  document
    .getElementById("hapticsMenuButton")
    ?.addEventListener("click", () => set(!on()));
  sync();
  window.AppHaptics = { on, set: (value) => set(!!value) };
})();
