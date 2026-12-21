// Local configuration only. Opening this screen never scans rooms or fetches rankings.
(function () {
  "use strict";
  const m = window.WordDuelModel,
    labels = Object.fromEntries(
      m.eventCatalog.map((event) => [event.id, event.name]),
    );
  function entryHtml() {
    // (10.342) Three ways in, all alike (一人で練習 was a small text link under the two cards).
    return '<div class="battle-entry"><p>遊び方を選ぶ</p><button type="button" data-battle-route="create"><span class="battle-route-symbol">＋</span><span>部屋を作る<small>教材とルールを決めて、友だちと対戦</small></span><span>›</span></button><button type="button" data-battle-route="join"><span class="battle-route-symbol">＃</span><span>部屋に入る<small>4桁の部屋番号で参加</small></span><span>›</span></button><button type="button" data-battle-route="solo"><span class="battle-route-symbol">１</span><span>一人で練習<small>制限時間内に何問とれるか</small></span><span>›</span></button></div>';
  }
  function joinHtml() {
    return '<div class="battle-join-card"><p>部屋に入る</p><div class="duel-join"><label>部屋番号<input aria-label="部屋番号" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="0000"></label><button type="button" data-duel-join>参加</button></div><small>教材・ルールは部屋の設定が適用されます。</small></div>';
  }
  function eventHtml() {
    const groups = ["得点", "順位", "コンボ", "チャレンジ", "特殊"];
    return `<section data-config-panel="events" class="battle-config-panel" hidden><label class="battle-event-toggle">イベントを発生させる<input type="checkbox" data-events checked></label><div class="battle-event-presets"><button type="button" data-event-preset="recommended">おすすめ</button><button type="button" data-event-preset="all">全部</button><button type="button" data-event-preset="none">選択解除</button><span data-event-count></span></div><nav class="battle-event-categories" aria-label="イベントの種類">${groups.map((group, i) => `<button type="button" data-event-category="${group}" aria-pressed="${i === 0}">${group}</button>`).join("")}</nav><div class="battle-event-list">${groups
      .map(
        (group, i) =>
          `<div class="battle-event-group" data-event-group="${group}" ${i ? "hidden" : ""}>${m.eventCatalog
            .filter((event) => event.group === group)
            .map(
              (event) =>
                `<label><input type="checkbox" data-event-type value="${event.id}" ${event.recommended ? "checked" : ""}><span><strong>${event.name}</strong><small>${event.description}</small></span></label>`,
            )
            .join("")}</div>`,
      )
      .join(
        "",
      )}</div><div class="battle-rule-grid"><label>イベントの間隔<select data-event-every aria-label="イベントの間隔">${m.eventIntervals.map((n) => `<option value="${n}"${n === 30 ? " selected" : ""}>${n}秒ごと</option>`).join("")}</select></label><label>継続する秒数<input type="number" data-event-seconds aria-label="イベント継続秒数" min="3" max="15" value="8"></label><label>イベント点<input type="number" data-event-points aria-label="イベント加減点" min="0" max="10000" value="100"></label></div><p class="battle-config-hint">決めた間隔ごとに1種類。3秒前に予告。順位は開始時に固定。</p></section>`;
  }
  function mount() {
    const host = document.getElementById("view-battle");
    if (!host || host.childElementCount) return;
    host.innerHTML =
      '<div class="battle-mode-grid"><button type="button" class="battle-mode-card mode-casual"><span>単語バトル<small>単語の意味をすばやく当てる対戦です。2〜4人でも、一人でも遊べます。</small></span><span class="battle-mode-tags"><i>単語帳</i><i>暗記シート</i><i>イベント</i></span><span class="battle-mode-go">遊ぶ ›</span></button></div>';
    host.querySelector(".mode-casual").onclick = () => window.openWordDuel();
  }
  function html() {
    return `<nav class="battle-config-tabs" aria-label="バトル設定"><button type="button" data-config-tab="books" aria-pressed="true">教材</button><button type="button" data-config-tab="rules" aria-pressed="false">ルール</button><button type="button" data-config-tab="events" aria-pressed="false">イベント</button></nav>
<section data-config-panel="books" class="battle-config-panel"><nav class="battle-source-tabs" aria-label="出題するもの"><button type="button" data-source-tab="book" aria-pressed="true">単語帳<b data-source-count="book"></b></button><button type="button" data-source-tab="sheet" aria-pressed="false">暗記シート<b data-source-count="sheet"></b></button></nav><div class="battle-book-heading"><span data-source-hint>出題する単語帳を選ぶ</span><span data-book-count></span></div><div class="battle-book-picker"></div><div class="battle-range"><label>単語番号<input type="number" aria-label="最初の単語番号" data-range-start min="1" placeholder="最初"></label><span>—</span><label>まで<input type="number" aria-label="最後の単語番号" data-range-end min="1" placeholder="最後"></label><label class="battle-unit" hidden>単元<select aria-label="出題する単元" data-range-unit><option value="">すべて</option></select></label></div><label class="battle-field">出題内容<select data-question-mode aria-label="出題内容"><option value="random">全範囲ランダム</option><option value="status">理解度を選ぶ</option><option value="weak">苦手な傾向のある単語</option></select></label><div class="battle-status-picker" hidden>${[
      ["ok", "○"],
      ["so", "△"],
      ["bad", "×"],
      ["none", "未履修"],
    ]
      .map(
        ([value, label]) =>
          `<label><input type="checkbox" value="${value}" checked><span>${label}</span></label>`,
      )
      .join(
        "",
      )}</div><p class="battle-config-hint" data-selection-hint>複数の単語帳をまとめて選べます。</p></section>
<section data-config-panel="rules" class="battle-config-panel" hidden><div class="battle-time"><span>制限時間</span><div class="battle-time-wheels"><label><select aria-label="制限時間の分" data-time-minutes>${Array.from({ length: 11 }, (_, i) => `<option value="${i}" ${i === 1 ? "selected" : ""}>${String(i).padStart(2, "0")}</option>`).join("")}</select>分</label><b>:</b><label><select aria-label="制限時間の秒" data-time-seconds>${Array.from({ length: 12 }, (_, i) => `<option value="${i * 5}">${String(i * 5).padStart(2, "0")}</option>`).join("")}</select>秒</label></div></div><div class="battle-rule-grid"><label>正解の得点<input type="number" data-points aria-label="正解の得点" min="1" max="10000" step="1" value="100"></label><label>ミスの失点<input type="number" data-duel-penalty aria-label="ミス時の減点" min="0" max="1000" step="1" value="100"></label><label>コンボ倍率<input type="number" data-combo aria-label="コンボ倍率" min="1" max="3" step=".01" value="1.1"></label><label>回答数 × 点<input type="number" data-answer-bonus aria-label="問題数ボーナス" min="0" max="1000" step="1" value="10"></label></div><label class="battle-field battle-capacity">対戦人数<select data-duel-capacity aria-label="対戦人数"><option value="2">2人</option><option value="3">3人</option><option value="4">4人</option></select></label><p class="battle-config-hint">1.1倍：100 → 110 → 120点…<br>終了時に回答数×設定点を加算。ミス後は3秒休み。</p></section>
${eventHtml()}
<footer class="battle-config-footer"><p class="duel-status" role="status"></p><div class="duel-lobby-actions"><button type="button" data-duel-solo>スタート</button><button type="button" data-duel-create>部屋を作る</button></div></footer>`;
  }
  function timeWheel(select) {
    const wheel = document.createElement("div");
    wheel.className = "battle-time-wheel";
    wheel.tabIndex = 0;
    wheel.setAttribute("role", "listbox");
    wheel.setAttribute(
      "aria-label",
      select.hasAttribute("data-time-minutes")
        ? "分を回して選ぶ"
        : "秒を回して選ぶ",
    );
    const options = [...select.options];
    select.classList.add("battle-native-time");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    const step = () =>
      parseFloat(getComputedStyle(wheel).getPropertyValue("--wheel-step")) ||
      26;
    function mark(index) {
      select.selectedIndex = index;
      [...wheel.children].forEach((node, i) => {
        node.setAttribute("aria-selected", String(i === index));
        node.tabIndex = -1;
      });
      wheel.setAttribute("aria-activedescendant", wheel.children[index].id);
    }
    options.forEach((option, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.id =
        "battle-time-" +
        (select.hasAttribute("data-time-minutes") ? "min" : "sec") +
        "-" +
        index;
      button.setAttribute("role", "option");
      button.textContent = option.textContent;
      button.onclick = () => {
        mark(index);
        wheel.scrollTo({
          top: index * step(),
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
      };
      wheel.append(button);
    });
    select.after(wheel);
    let syncing = false,
      ready = false;
    const sync = () => {
      mark(select.selectedIndex);
      if (!wheel.offsetHeight) {
        ready = false;
        return;
      }
      syncing = true;
      wheel.scrollTop = select.selectedIndex * step();
      requestAnimationFrame(() => {
        syncing = false;
        ready = true;
      });
    };
    select.onchange = sync;
    wheel.addEventListener(
      "scroll",
      () => {
        if (syncing || !ready || !wheel.offsetHeight) return;
        mark(
          Math.max(
            0,
            Math.min(options.length - 1, Math.round(wheel.scrollTop / step())),
          ),
        );
      },
      { passive: true },
    );
    wheel.onkeydown = (event) => {
      const delta =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (!delta) return;
      event.preventDefault();
      mark(
        Math.max(0, Math.min(options.length - 1, select.selectedIndex + delta)),
      );
      wheel.scrollTop = select.selectedIndex * step();
    };
    sync();
    return sync;
  }
  function init(screen) {
    screen.classList.add("is-configuring");
    screen.querySelector(".duel-screen-badge").textContent = "カジュアル";
    const wheelSync = [
      ...screen.querySelectorAll("[data-time-minutes],[data-time-seconds]"),
    ].map(timeWheel);
    const picker = screen.querySelector(".battle-book-picker"),
      books = typeof textbooksPool === "undefined" ? [] : textbooksPool;
    for (const book of books) {
      if (window.LibraryState?.isDeleted("book", book.id)) continue;
      const label = document.createElement("label"),
        input = document.createElement("input"),
        text = document.createElement("span");
      input.type = "checkbox";
      input.value = book.id;
      input.checked = book.id === currentTextbook;
      text.textContent = book.name || book.title || book.id;
      label.append(input, text);
      picker.append(label);
    }
    // (10.341) 暗記シート too: their hidden words are asked in the line they are in, and the wrong choices are of the same
    // sort (人物 with 人物, a table's column with that column).
    // (10.342) Shown under their own tab (単語帳 / 暗記シート), with how many hidden words each has.
    picker.querySelectorAll("label").forEach((label) => (label.dataset.source = "book"));
    // (10.343) By folder: a folder's button chooses all its sheets at once (and its ▾ shows them, to choose one by one);
    // the folders one follows too. Sheets do not count in the 10 単語帳: they all go in as one source. The sheets chosen
    // last time are chosen again.
    const folders = window.StudySheetsApi?.battleSources?.() || [];
    const note = document.createElement("p");
    note.className = "battle-sheet-note";
    note.dataset.source = "sheet";
    note.textContent = folders.length ? "隠した語が、その文の（　　）を埋める問題になります。選択肢は同じ種類の語から出ます。シートの文は部屋の全員に見えます。" : "暗記シートがありません。テキスト →「暗記シート」で作れます（隠した語が10個以上あれば遊べます）。";
    picker.append(note);
    if (folders.length) {
      // (10.344) Asked as in the sheet's テスト: this many choices (the テスト's own setting at first), no 「選択肢の中にはない」.
      const few = document.createElement("label");
      few.className = "battle-sheet-choices";
      few.dataset.source = "sheet";
      few.textContent = "選択肢の数";
      const select = document.createElement("select");
      select.setAttribute("aria-label", "暗記シートの選択肢の数");
      select.dataset.sheetChoices = "";
      let saved = 4;
      try { saved = parseInt(localStorage.getItem("aiglish_sheet_quiz_count") || "4", 10); } catch {}
      for (let n = 2; n <= 6; n++) select.append(new Option(n + "択", String(n), false, n === (saved >= 2 && saved <= 6 ? saved : 4)));
      // (the number chosen is the sheet テスト's too, next time)
      select.onchange = (event) => {
        event.stopPropagation();
        try { localStorage.setItem("aiglish_sheet_quiz_count", select.value); } catch {}
      };
      few.append(select);
      picker.append(few);
      const all = document.createElement("div");
      all.className = "battle-sheet-all";
      all.dataset.source = "sheet";
      const pickAll = document.createElement("button"),
        clearAll = document.createElement("button");
      pickAll.type = clearAll.type = "button";
      pickAll.textContent = "すべて選ぶ";
      clearAll.textContent = "選択を外す";
      pickAll.onclick = () => { picker.querySelectorAll('.battle-folder-sheets input').forEach((i) => (i.checked = true)); picker.onchange?.(); };
      clearAll.onclick = () => { picker.querySelectorAll('.battle-folder-sheets input').forEach((i) => (i.checked = false)); picker.onchange?.(); };
      all.append(pickAll, clearAll);
      picker.append(all);
    }
    for (const folder of folders) {
      const box = document.createElement("div"),
        head = document.createElement("div"),
        choose = document.createElement("button"),
        open = document.createElement("button"),
        list = document.createElement("div");
      box.className = "battle-sheet-folder";
      box.dataset.source = "sheet";
      head.className = "battle-folder-head";
      choose.type = open.type = "button";
      choose.className = "battle-folder-choose";
      choose.dataset.folder = folder.key;
      const words = folder.sheets.reduce((n, x) => n + x.count, 0);
      choose.innerHTML = '<i aria-hidden="true"></i><span></span>';
      choose.querySelector("span").textContent = (folder.follow ? "📂 " : "📁 ") + folder.name;
      const meta = document.createElement("small");
      meta.textContent = folder.sheets.length + "枚・" + words + "語" + (folder.follow ? "・フォロー中" : "");
      choose.querySelector("span").append(meta);
      open.className = "battle-folder-open";
      open.setAttribute("aria-expanded", "false");
      open.setAttribute("aria-label", folder.name + "のシートを見る");
      open.textContent = "▾";
      list.className = "battle-folder-sheets";
      list.hidden = true;
      for (const sheet of folder.sheets) {
        const label = document.createElement("label"),
          input = document.createElement("input"),
          text = document.createElement("span"),
          small = document.createElement("small");
        input.type = "checkbox";
        input.value = "sheet:" + sheet.id;
        text.textContent = sheet.title;
        small.textContent = sheet.count + "語";
        text.append(small);
        label.append(input, text);
        list.append(label);
      }
      const inputs = () => [...list.querySelectorAll("input")];
      choose.onclick = () => {
        const on = !inputs().every((i) => i.checked);
        inputs().forEach((i) => (i.checked = on));
        picker.onchange?.();
      };
      open.onclick = () => {
        list.hidden = !list.hidden;
        open.setAttribute("aria-expanded", String(!list.hidden));
      };
      head.append(choose, open);
      box.append(head, list);
      picker.append(box);
    }
    const lastKey = "aiglish_battle_sheets_" + ((typeof myId !== "undefined" && myId) || "GUEST-000");
    try {
      const last = JSON.parse(localStorage.getItem(lastKey) || "[]");
      if (Array.isArray(last)) picker.querySelectorAll(".battle-folder-sheets input").forEach((i) => (i.checked = last.includes(i.value.slice(6))));
    } catch {}
    let source = "book";
    const showSource = (next) => {
      source = next;
      screen.querySelectorAll("[data-source-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sourceTab === next)));
      picker.querySelectorAll("[data-source]").forEach((el) => (el.hidden = el.dataset.source !== next));
      screen.querySelector("[data-source-hint]").textContent = next === "sheet" ? "出題する暗記シートを選ぶ" : "出題する単語帳を選ぶ";
      picker.onchange?.();
    };
    screen.querySelectorAll("[data-source-tab]").forEach((b) => (b.onclick = () => showSource(b.dataset.sourceTab)));
    // (last time 暗記シート only: they come back alone, on their tab)
    const restored = picker.querySelectorAll(".battle-folder-sheets input:checked").length;
    if (restored) picker.querySelectorAll('[data-source="book"] input').forEach((input) => (input.checked = false));
    showSource(restored ? "sheet" : "book");
    screen.__showSource = showSource;
    function update() {
      const bookCount = picker.querySelectorAll('[data-source="book"] input:checked').length,
        sheetCount = picker.querySelectorAll(".battle-folder-sheets input:checked").length,
        count = bookCount + sheetCount;
      screen.querySelector("[data-book-count]").textContent = source === "sheet"
        ? sheetCount ? "選択中 " + sheetCount + "枚" : "何枚でも選べます"
        : bookCount ? "選択中 " + bookCount + "冊（10冊まで）" : "10冊まで選べます";
      screen.querySelector('[data-source-count="book"]').textContent = bookCount ? String(bookCount) : "";
      screen.querySelector('[data-source-count="sheet"]').textContent = sheetCount ? String(sheetCount) : "";
      // A folder's button: all chosen ☑, some ◩, none ☐.
      picker.querySelectorAll(".battle-sheet-folder").forEach((box) => {
        const all = [...box.querySelectorAll(".battle-folder-sheets input")], on = all.filter((i) => i.checked).length;
        const state = on === 0 ? "none" : on === all.length ? "all" : "some";
        const button = box.querySelector(".battle-folder-choose");
        button.dataset.state = state;
        button.setAttribute("aria-pressed", state === "all" ? "true" : state === "some" ? "mixed" : "false");
      });
      try {
        localStorage.setItem(lastKey, JSON.stringify([...picker.querySelectorAll(".battle-folder-sheets input:checked")].map((i) => i.value.slice(6))));
      } catch {}
      // (the number range and units are a word book's: one word book alone, no 暗記シート)
      const onlySheet = bookCount !== 1 || sheetCount > 0;
      screen.querySelector(".battle-range").hidden = onlySheet;
      // One book: its units (from the local copy, no cloud read) can narrow the questions.
      const unitSelect = screen.querySelector("[data-range-unit]"),
        chosen = !onlySheet ? picker.querySelector('[data-source="book"] input:checked')?.value : null;
      if (unitSelect && unitSelect.dataset.book !== String(chosen)) {
        unitSelect.dataset.book = String(chosen);
        let words = [];
        if (chosen)
          try {
            words =
              (typeof textbooksCacheMap !== "undefined" && textbooksCacheMap[chosen]) ||
              JSON.parse(localStorage.getItem("core_v4_cache_" + chosen) || "[]");
          } catch {}
        const units = window.VocabOrder ? window.VocabOrder.units(words) : [];
        unitSelect.replaceChildren(new Option("すべて", ""));
        for (const unit of units)
          unitSelect.append(new Option(unit.name + "（#" + unit.from + "–" + unit.to + "・" + unit.count + "語）", unit.key));
        unitSelect.closest(".battle-unit").hidden = !units.length;
      }
      const mode = screen.querySelector("[data-question-mode]").value;
      screen.querySelector(".battle-status-picker").hidden = mode !== "status";
      screen.querySelector("[data-selection-hint]").textContent =
        mode === "weak"
          ? "過去の×・△を優先し、○の単語も混ぜます。"
          : count > 1
            ? "複数選んだときは単語番号の指定はありません。"
            : "異なる意味を持つ10語以上が必要です。";
    }
    picker.onchange = update;
    screen.querySelector("[data-question-mode]").onchange = update;
    screen.querySelectorAll("[data-config-tab]").forEach(
      (button) =>
        (button.onclick = () => {
          screen
            .querySelectorAll("[data-config-tab]")
            .forEach((b) =>
              b.setAttribute("aria-pressed", String(b === button)),
            );
          screen
            .querySelectorAll("[data-config-panel]")
            .forEach(
              (panel) =>
                (panel.hidden =
                  panel.dataset.configPanel !== button.dataset.configTab),
            );
          if (button.dataset.configTab === "rules")
            wheelSync.forEach((sync) => sync());
        }),
    );
    const toggle = screen.querySelector("[data-events]");
    toggle.onchange = () => {
      screen
        .querySelector(".battle-event-list")
        .classList.toggle("is-disabled", !toggle.checked);
      screen
        .querySelectorAll(
          "[data-event-type],[data-event-every],[data-event-seconds],[data-event-points]",
        )
        .forEach((input) => (input.disabled = !toggle.checked));
    };
    toggle.onchange();
    const count = () => {
      screen.querySelector("[data-event-count]").textContent =
        screen.querySelectorAll("[data-event-type]:checked").length + "/30";
    };
    screen
      .querySelector(".battle-event-list")
      .addEventListener("change", count);
    screen.querySelectorAll("[data-event-preset]").forEach(
      (button) =>
        (button.onclick = () => {
          const preset = button.dataset.eventPreset;
          screen
            .querySelectorAll("[data-event-type]")
            .forEach(
              (input) =>
                (input.checked =
                  preset === "all" ||
                  (preset === "recommended" &&
                    m.recommendedEvents.includes(input.value))),
            );
          toggle.checked = true;
          toggle.onchange();
          count();
        }),
    );
    screen.querySelectorAll("[data-event-category]").forEach(
      (button) =>
        (button.onclick = () => {
          screen
            .querySelectorAll("[data-event-category]")
            .forEach((other) =>
              other.setAttribute("aria-pressed", String(other === button)),
            );
          screen
            .querySelectorAll("[data-event-group]")
            .forEach(
              (group) =>
                (group.hidden =
                  group.dataset.eventGroup !== button.dataset.eventCategory),
            );
          screen.querySelector(".battle-event-list").scrollTop = 0;
        }),
    );
    count();
    update();
  }
  function read(screen) {
    const val = (key) => Number(screen.querySelector(key).value),
      rules = {
        points: val("[data-points]"),
        combo: val("[data-combo]"),
        answerBonus: val("[data-answer-bonus]"),
        events: screen.querySelector("[data-events]").checked,
        eventTypes: m.eventTypes.filter(
          (type) =>
            screen.querySelector('[data-event-type][value="' + type + '"]')
              .checked,
        ),
        eventEvery: val("[data-event-every]"),
        eventSeconds: val("[data-event-seconds]"),
        eventPoints: val("[data-event-points]"),
      },
      duration =
        val("[data-time-minutes]") * 60000 + val("[data-time-seconds]") * 1000,
      missPenalty = val("[data-duel-penalty]");
    for (const input of screen.querySelectorAll("input[type=number]"))
      if (
        !input.disabled &&
        !(
          input.closest(".battle-range") &&
          (input.closest(".battle-range").hidden || input.value === "")
        ) &&
        (!input.checkValidity() || input.value === "")
      )
        throw Error("数値の範囲を確認してください。");
    if (!m.validDuration(duration))
      throw Error("制限時間は15秒〜10分で設定してください。");
    if (
      !m.validRules(rules) ||
      !Number.isInteger(missPenalty) ||
      missPenalty < 0 ||
      missPenalty > 1000
    )
      throw Error("ルールの設定を確認してください。");
    return {
      matchType: "casual",
      duration,
      capacity: val("[data-duel-capacity]"),
      missPenalty,
      rules,
    };
  }
  // Fill the form from a finished room so a rematch can start from its rules.
  function apply(screen, room) {
    const set = (key, value) => {
      const node = screen.querySelector(key);
      if (!node || value === undefined || value === null) return;
      node.value = String(value);
      node.dispatchEvent(new Event("change"));
    };
    const rules = room.rules || m.defaultRules;
    set("[data-time-minutes]", Math.floor(room.duration / 60000));
    set("[data-time-seconds]", (room.duration % 60000) / 1000);
    set("[data-duel-capacity]", room.capacity);
    set("[data-duel-penalty]", room.missPenalty);
    set("[data-points]", rules.points);
    set("[data-combo]", rules.combo);
    set("[data-answer-bonus]", rules.answerBonus);
    set("[data-event-every]", rules.eventEvery ?? 15);
    set("[data-event-seconds]", rules.eventSeconds);
    set("[data-event-points]", rules.eventPoints);
    const toggle = screen.querySelector("[data-events]");
    toggle.checked = !!rules.events;
    screen
      .querySelectorAll("[data-event-type]")
      .forEach((input) => (input.checked = rules.eventTypes.includes(input.value)));
    toggle.onchange?.();
    screen.querySelector(".battle-event-list").dispatchEvent(new Event("change"));
    const books = room.books || [room.book],
      picker = screen.querySelector(".battle-book-picker");
    // (a rematch of a 暗記シート battle opens on the sheets, chosen as last time)
    if (books.every((id) => id === "sheets" || String(id).startsWith("sheet:"))) {
      picker.querySelectorAll('[data-source="book"] input').forEach((input) => (input.checked = false));
      screen.__showSource?.("sheet");
    }
    if (books.some((id) => picker.querySelector('input[value="' + CSS.escape(id) + '"]'))) {
      picker
        .querySelectorAll("input")
        .forEach((input) => (input.checked = books.includes(input.value)));
      picker.onchange?.();

    }
  }
  async function words(screen, seed) {
    // A fixed word list (みんなの苦手) replaces the book choice.
    if (typeof screen.__presetWords === "function") return screen.__presetWords(seed);
    const picked = [
      ...screen.querySelectorAll(".battle-book-picker input:checked"),
    ].map((el) => el.value);
    // (10.343) The 暗記シート chosen go in as one source, "sheets" (any number of them); the 単語帳 stay 10 at most.
    const sheetIds = picked.filter((id) => id.startsWith("sheet:")).map((id) => id.slice(6)).filter((id) => id.length <= 70),
      bookIds = picked.filter((id) => !id.startsWith("sheet:")),
      ids = bookIds.concat(sheetIds.length ? ["sheets"] : []),
      one = bookIds.length === 1 && !sheetIds.length;
    if (!ids.length) throw Error("単語帳か暗記シートを選んでください。");
    if (bookIds.length > 10) throw Error("一度に選べる単語帳は10冊までです。");
    const mode = screen.querySelector("[data-question-mode]").value,
      statuses = [
        ...screen.querySelectorAll(".battle-status-picker input:checked"),
      ].map((el) => el.value),
      from = Number(screen.querySelector("[data-range-start]").value) || 0,
      to = Number(screen.querySelector("[data-range-end]").value) || Infinity,
      unitField = screen.querySelector(".battle-unit"),
      unit =
        one && unitField && !unitField.hidden
          ? screen.querySelector("[data-range-unit]").value
          : "";
    if (one && from > to)
      throw Error("単語番号の範囲を確認してください。");
    const sampler = m.poolSampler(seed, mode === "weak");
    for (const book of ids) {
      // (10.341) A 暗記シート: each hidden word is a 「」 question (kind blank) with its group; its record is the sheet's own.
      // Its ref: book "sheets", num "<sheet id>|<index>" (the sheet whose ⚪︎△✕ an answer records).
      // (10.344) choices: asked as in the sheet's テスト.
      if (book === "sheets") {
        const few = Number(screen.querySelector("[data-sheet-choices]")?.value) || 4;
        for (const id of sheetIds) {
          const questions = window.StudySheetsApi?.battleQuestions?.(id) || [];
          const sig = "sheet:" + questions.length + ":" + questions.map((q) => q.answer).join("|").length;
          questions.forEach((q, index) => {
            if (mode === "status" && !statuses.includes(q.status)) return;
            sampler.add({
              word: q.prompt,
              meaning: q.answer,
              kind: "blank",
              group: q.group,
              choices: few >= 2 && few <= 6 ? few : 4,
              duelStatus: q.status,
              duelHistory: q.status === "bad" ? ["bad"] : q.status === "so" ? ["so"] : [],
              duelRef: { book, num: id + "|" + index, mid: "0", sig, count: 1 },
            });
          });
        }
        continue;
      }
      let source = window.TextbookFiles
        ? await window.TextbookFiles.getWords(book)
        : window.VocabMaster.resolve(book)?.master;
      if (!source && window.__getBookMasterWords)
        source = await window.__getBookMasterWords(book);
      if (!source?.length) throw Error("単語帳の読み込みを確認してください。");
      const progress = window.LearningData.read(book),
        terms =
          window.TermProgress?.enabled(book) && window.TermQuestions
            ? window.TermProgress.read(book)
            : null,
        normalized = window.migrateVocabData(
          window.stripVocabProgressFromWords(source),
        );
      // The chosen unit is one run of numbers (units with the same name elsewhere are separate).
      const unitNums = unit && window.VocabOrder ? new Set((window.VocabOrder.findUnit(normalized, unit) || { nums: [] }).nums) : null;
      for (const word of normalized) {
        if (
          one &&
          ((window.VocabOrder ? window.VocabOrder.no(word) : Number(word.num)) < from ||
            (window.VocabOrder ? window.VocabOrder.no(word) : Number(word.num)) > to ||
            (unitNums && !unitNums.has(String(word.num))))
        )
          continue;
        const saved = progress[String(word.num)],
          sig = window.buildWordSignature(word),
          compatible = !saved?.sig || (window.sameWordSignature||Object.is)(saved.sig, sig);
        // 用語・年号モード: each generated question is its own battle question with its own record.
        if (terms) {
          for (const q of window.TermQuestions.questions(word)) {
            const record = compatible ? terms[String(word.num)]?.[q.key] : null,
              // Not yet answered in this mode: its meaning's rating, as in 単語カード.
              status =
                record?.status ||
                (compatible
                  ? window.TermProgress.fallback(
                      terms,
                      word.num,
                      q.mid,
                      saved?.meanings?.[String(q.mid)]?.status ||
                        (word.meanings.length === 1 ? saved?.status : null) ||
                        "none",
                    )
                  : null) ||
                "none";
            if (mode === "status" && !statuses.includes(status)) continue;
            sampler.add({
              // (a span of years is answered by its first year in a battle: one box, as for any year)
              word: q.range ? q.prompt.replace("何年から何年？", "何年から？") : q.prompt,
              meaning: q.answer,
              kind: q.kind,
              duelStatus: status,
              duelHistory: record?.history || [],
              duelRef: {
                book,
                num: String(word.num),
                mid: String(q.mid),
                sig,
                count: word.meanings.length,
                term: q.key,
              },
            });
          }
          continue;
        }
        for (const meaning of word.meanings || []) {
          const prior = compatible
              ? saved?.meanings?.[String(meaning.id)]
              : null,
            status =
              prior?.status ||
              (compatible && word.meanings.length === 1
                ? saved?.status
                : null) ||
              "none";
          if (mode === "status" && !statuses.includes(status)) continue;
          sampler.add({
            word: word.word || word.en,
            meaning: meaning.text,
            duelStatus: status,
            duelHistory:
              prior?.history ||
              (compatible && word.meanings.length === 1
                ? saved?.history
                : []) ||
              [],
            duelRef: {
              book,
              num: String(word.num),
              mid: String(meaning.id),
              sig,
              count: word.meanings.length,
            },
          });
        }
      }
    }
    const pool = sampler.result();
    // (10.345) The questions from 暗記シート that are used get the wrong choices of the sheet's テスト (the word's 【選択肢】,
    // then the words most like it), made here once, so every player is shown the same. The word book index is loaded
    // once, and not waited for more than 3 seconds.
    if (pool.some((w) => w.choices && w.ref?.book === "sheets") && window.StudySheetsApi?.battleAlts) {
      const index = await window.StudySheetsApi.battleIndex?.().catch(() => null);
      for (const w of pool) {
        if (!w.choices || w.ref?.book !== "sheets") continue;
        const id = String(w.ref.num).slice(0, String(w.ref.num).lastIndexOf("|"));
        const alts = [];
        for (const alt of window.StudySheetsApi.battleAlts(id, w.meaning, w.choices, index || null) || []) {
          const text = String(alt).trim().slice(0, 240);
          if (text && text !== w.meaning && !alts.includes(text)) alts.push(text);
        }
        if (alts.length) w.alts = alts.slice(0, 5);
      }
    }
    if (pool.length < 10 || new Set(pool.map((word) => word.meaning)).size < 10)
      throw Error("条件に合う異なる意味の単語を10個以上選んでください。");
    return { pool, book: ids[0], books: ids };
  }
  window.BattleLobby = {
    html,
    init,
    read,
    apply,
    words,
    labels,
    entryHtml,
    joinHtml,
  };
  window.onAppLoaded(mount);
})();
