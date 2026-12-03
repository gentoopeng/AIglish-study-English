// Font choice: the settings dialog's フォント row cycles the app's UI font.
// Stored in localStorage aiglish_font ("standard" | "maru" | "mincho") and applied
// as <html data-font="...">; the pre-paint script in index.html sets the attribute
// before the first paint so there is no flash of the default font, and style.css
// carries the stacks (system fonts only, nothing to download). Elements that set
// their own font on purpose (the reader's English text, duel numerals) keep
// theirs. window.AppFont = { get, set, cycle }.
(function () {
  "use strict";
  const KEY = "aiglish_font";
  const ORDER = ["standard", "maru", "mincho"];
  const LABELS = { standard: "標準", maru: "まるみ", mincho: "明朝" };
  function saved() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  }
  function get() {
    const value = saved();
    return ORDER.includes(value) ? value : "standard";
  }
  function apply(value) {
    if (value === "standard") document.documentElement.removeAttribute("data-font");
    else document.documentElement.setAttribute("data-font", value);
  }
  function sync() {
    const value = document.getElementById("fontMenuValue");
    if (value) value.textContent = LABELS[get()];
    const button = document.getElementById("fontMenuButton");
    if (button)
      button.setAttribute("aria-label", "フォント：" + LABELS[get()] + "。押すと切り替わります");
  }
  function set(next) {
    if (!ORDER.includes(next)) next = "standard";
    try {
      localStorage.setItem(KEY, next);
    } catch {}
    apply(next);
    sync();
  }
  function cycle() {
    set(ORDER[(ORDER.indexOf(get()) + 1) % ORDER.length]);
  }
  apply(get());
  document.getElementById("fontMenuButton")?.addEventListener("click", cycle);
  sync();
  window.AppFont = { get, set, cycle };
})();
