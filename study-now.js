// 勉強時間 › いま勉強中 (10.284): who is studying now, each with Tangon at his desk (the pencil one). The list is
// the one the studying bar under the header already reads (friends.js, at most every 3 minutes), so this screen
// reads nothing of its own. You are shown first while your own time is counting.
(function (root) {
  "use strict";
  const IMG = "assets/tangon/study.webp";
  let last = [];
  const clock = (seconds) => {
    const m = Math.floor((Number(seconds) || 0) / 60);
    return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
  };
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  function me() {
    try {
      const id = typeof myId !== "undefined" ? myId : "";
      if (!id || id === "GUEST-000") return null;
      const seconds = typeof todayStudySeconds !== "undefined" ? todayStudySeconds : 0;
      return root.StudyTime?.active?.() ? { id, name: "あなた", today: seconds, self: true } : null;
    } catch {
      return null;
    }
  }
  function figure(p) {
    const item = node("div", "study-now-item" + (p.self ? " is-self" : ""));
    const fig = node("div", "study-now-figure");
    const img = node("img");
    img.src = IMG;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    fig.append(img);
    const name = node("span", "study-now-name");
    if (!p.self && root.RankingVisuals?.name) root.RankingVisuals.name(name, p.name, p.custom);
    else name.textContent = p.name;
    item.append(fig, name, node("span", "study-now-time", clock(p.today)));
    return item;
  }
  function render() {
    const list = document.getElementById("studyNowList");
    if (!list) return;
    const self = me();
    const people = (self ? [self] : []).concat(last.filter((p) => !self || p.id !== self.id));
    const count = document.getElementById("studyNowCount");
    if (count) count.textContent = last.length ? last.length + "人" : "";
    list.replaceChildren();
    if (!people.length) {
      list.append(node("p", "study-now-empty", "いま勉強中の人はいません。勉強を始めると、ここに出ます。"));
      return;
    }
    for (const p of people.slice(0, 30)) list.append(figure(p));
    if (!last.length) list.append(node("p", "study-now-empty is-side", "ほかに勉強中の人はいません。"));
  }
  root.addEventListener("aiglish-studying-now", (event) => {
    last = Array.isArray(event.detail) ? event.detail : [];
    render();
  });
  // Opening the tab draws what is known (no reading: the bar looks again every 3 minutes by itself).
  root.onTabChange?.((tab) => {
    if (tab !== "study") return;
    last = root.StudyingNow?.list?.() || last;
    render();
  });
  // (10.287) Your own row keeps counting while the tab is open (only the text changes, every 30 seconds).
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    const cell = document.querySelector("#studyNowList .is-self .study-now-time"),
      self = me();
    // (10.289) Started counting while the list was open: draw it again so your row appears.
    if (!cell) return self ? render() : undefined;
    if (!self) return render();
    cell.textContent = clock(self.today);
  }, 30000);
  root.StudyNow = Object.freeze({ render });
})(window);
