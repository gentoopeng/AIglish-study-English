// Site search in the sidebar: type in the box under your icon and every book
// you have is searched (headwords first, then meaning text), reusing the same
// book/word resolution as the word relations UI (WordRelationsUi.booksHere /
// wordsOf, the pair behind 全単語帳で探す). A result tap closes the sidebar,
// opens that book through the single opening path (selectVocabLibraryBook)
// and lands on the word: the per-book resume key is pointed at the word
// first, so the existing resume restore pages and scrolls to it, and the
// card is outlined briefly so it is easy to spot.
(function () {
  "use strict";

  var LIMIT = 30;

  function els() {
    return {
      input: document.getElementById("siteSearchInput"),
      box: document.getElementById("siteSearchResults"),
    };
  }

  function meaningText(w) {
    var parts = (Array.isArray(w.meanings) ? w.meanings : [])
      .map(function (m) { return String((m && m.text) || ""); })
      .filter(Boolean);
    if (parts.length) return parts.join(" ");
    return String(w.meaning || "");
  }

  function excerpt(text, query, headHit) {
    var flat = String(text || "").replace(/\s+/g, " ").trim();
    if (!flat) return "";
    if (headHit) return flat.slice(0, 70);
    var at = flat.toLowerCase().indexOf(query);
    if (at < 0) return flat.slice(0, 70);
    var from = Math.max(0, at - 12);
    return (from > 0 ? "…" : "") + flat.slice(from, from + 70);
  }

  // Headword matches rank above meaning matches; inside a group the books
  // keep their library order and the words their book order.
  async function collect(query) {
    var ui = window.WordRelationsUi;
    if (!ui || typeof ui.booksHere !== "function" || typeof ui.wordsOf !== "function") return null;
    var q = String(query || "").toLowerCase();
    var books = ui.booksHere();
    var headHits = [], meaningHits = [];
    for (var i = 0; i < books.length; i++) {
      var words = [];
      try { words = (await ui.wordsOf(books[i].id)) || []; } catch (e) { words = []; }
      for (var j = 0; j < words.length; j++) {
        var w = words[j];
        if (!w) continue;
        var head = String(w.word || "");
        var headHit = head.toLowerCase().includes(q);
        var text = meaningText(w);
        var meaningHit = !headHit && text.toLowerCase().includes(q);
        if (!headHit && !meaningHit) continue;
        var hit = {
          book: books[i].id,
          bookName: books[i].name,
          num: w.num,
          no: window.VocabOrder ? window.VocabOrder.no(w) : w.num,
          word: head,
          snippet: excerpt(text, q, headHit),
        };
        (headHit ? headHits : meaningHits).push(hit);
      }
    }
    return headHits.concat(meaningHits).slice(0, LIMIT);
  }

  function resumeKey(bookId) {
    try {
      return "aiglish_vocab_resume_" + (typeof myId !== "undefined" && myId ? myId + "_" : "") + bookId;
    } catch (e) { return null; }
  }

  function flashCard(num) {
    var tries = 0;
    (function attempt() {
      var selector = '#vocabListContainer .word-row-container[data-word-num="' + String(num).replace(/"/g, "") + '"]';
      var card = document.querySelector(selector);
      if (card) {
        // In the middle of the screen: at the top, the header covered it (10.279).
        card.scrollIntoView({ block: "center" });
        card.classList.add("site-search-flash");
        setTimeout(function () { card.classList.remove("site-search-flash"); }, 2600);
        return;
      }
      if (++tries <= 12) setTimeout(attempt, 150);
    })();
  }

  async function jump(hit) {
    var { input, box } = els();
    if (box) { box.hidden = true; box.replaceChildren(); }
    if (input) input.value = "";
    if (typeof window.toggleSidebar === "function") window.toggleSidebar(false);
    // Point the book's resume position at this word: opening the book then
    // pages and scrolls to it through the normal resume restore.
    var key = resumeKey(hit.book);
    if (key) { try { localStorage.setItem(key, String(hit.num)); } catch (e) {} }
    // The resume position alone did not work when the book was the one open already (10.279): ask for the word itself.
    window.__vocabFocus = { book: hit.book, num: String(hit.num) };
    // The in-book filters would keep the word out of the rendered list.
    ["vocabSearchInput", "vocabRangeStart", "vocabRangeEnd"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = "";
    });
    if (window.switchTab) window.switchTab("vocab");
    if (typeof window.selectVocabLibraryBook === "function") {
      await window.selectVocabLibraryBook(hit.book);
    }
    // An understanding filter (○△✕, メモ…) could hide the word too: show every word.
    if (typeof window.setVocabFilter === "function") window.setVocabFilter("all");
    flashCard(hit.num);
  }

  function render(hits, query) {
    var { box } = els();
    if (!box) return;
    box.replaceChildren();
    if (hits === null) {
      var preparing = document.createElement("div");
      preparing.className = "site-search-note";
      preparing.textContent = "まだ準備中です。少し待ってから入れてください。";
      box.append(preparing);
      box.hidden = false;
      return;
    }
    if (!hits.length) {
      var none = document.createElement("div");
      none.className = "site-search-note";
      none.textContent = "「" + query + "」に合う単語は見つかりませんでした。";
      box.append(none);
      box.hidden = false;
      return;
    }
    hits.forEach(function (hit) {
      var row = document.createElement("button");
      row.type = "button";
      row.className = "site-search-hit";
      row.setAttribute("role", "option");
      var head = document.createElement("strong");
      head.textContent = hit.word.length > 80 ? hit.word.slice(0, 80) + "…" : hit.word;
      var snip = document.createElement("span");
      snip.textContent = hit.snippet;
      var where = document.createElement("small");
      where.textContent = hit.bookName + " #" + hit.no;
      row.append(head, snip, where);
      row.addEventListener("click", function () { jump(hit); });
      box.append(row);
    });
    box.hidden = false;
  }

  var timer = 0, runToken = 0, lastHits = [];
  function onInput() {
    var { input, box } = els();
    if (!input || !box) return;
    var query = input.value.trim();
    clearTimeout(timer);
    if (!query) {
      runToken++;
      lastHits = [];
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    timer = setTimeout(async function () {
      var token = ++runToken;
      box.replaceChildren();
      var searching = document.createElement("div");
      searching.className = "site-search-note";
      searching.textContent = "探しています…";
      box.append(searching);
      box.hidden = false;
      var hits = await collect(query);
      if (token !== runToken) return;
      lastHits = hits || [];
      render(hits, query);
    }, 180);
  }

  function wire() {
    var { input } = els();
    if (!input || input.__siteSearchWired) return;
    input.__siteSearchWired = true;
    input.addEventListener("input", onInput);
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        if (lastHits.length) jump(lastHits[0]);
      } else if (event.key === "Escape") {
        input.value = "";
        onInput();
      }
    });
  }

  if (typeof window.onAppLoaded === "function") window.onAppLoaded(wire);
  else wire();

  window.SiteSearch = { collect: collect, jump: jump };
})();
