// 用語・年号モード: several questions from one entry.
//
// An entry is a headword (織田信長) and description lines. A line may start with a "when" (a year,
// a century or an era: "1582 「本能寺の変」で死亡したとされる人物", "12世紀 …", "平安時代 …") and may
// mark terms with 「」. From each entry:
//   whole  — one line shown, answer the headword (one question per line, like one card per
//            meaning in the normal mode)
//   year   — a line without its year, answer the year (typed, digits only); with a century
//            ("12世紀", "紀元前3世紀") the same, answering the number of the century
//   era    — a line without its era ("平安時代"), answer the era (a card, rated by the player)
//   blank  — a line with one 「」 term blanked, answer that term (one question per term)
// The text is stored as is (the year is just the start of the line), so no save path can drop it.
// Per-question results live in their own store, so a word's normal understanding record (which
// whole-word saves replace) is never asked to hold extra keys.
(function (root) {
  "use strict";
  // Eras of Japanese history with the year each began (for putting them in order).
  const ERAS = [["縄文", -14000], ["弥生", -1000], ["古墳", 250], ["飛鳥", 592], ["奈良", 710], ["平安", 794], ["鎌倉", 1185], ["室町", 1336], ["安土桃山", 1573], ["江戸", 1603], ["明治", 1868], ["大正", 1912], ["昭和", 1926], ["平成", 1989], ["令和", 2019]];
  const ERA_START = new Map(ERAS);
  // A line starts with a "when": a century (12世紀, 紀元前3世紀), an era (平安時代: the 時代 is
  // needed, so a line that only starts with 明治維新 is not taken for one) or a year (1582, 1582年).
  // A year can also be a span of years: 1467〜1477 (also ~ ～ - － – —, with or without 年 after either).
  const SPAN = "[〜~～\\-－–—]";
  const whenLead = (year) => new RegExp("^(\\s*)(?:((?:紀元前|前)?\\s*[0-9０-９]{1,2}\\s*世紀|(?:" + ERAS.map((e) => e[0]).join("|") + ")時代)(\\s*)|(" + year + ")(\\s*年?\\s*))");
  const WHEN_LEAD = whenLead("[0-9０-９]{1,4}(?:\\s*年?\\s*" + SPAN + "\\s*[0-9０-９]{1,4})?"),
    WHEN_SINGLE = whenLead("[0-9０-９]{1,4}");
  // The two years of a span ("1467〜1477", "１４６７年-1477") as numbers, or null (also when the second is not after the first).
  function yearSpan(text) {
    const m = new RegExp("^([0-9]{1,4})年?" + SPAN + "([0-9]{1,4})年?$").exec(halfWidth(text).replace(/\s+/g, ""));
    if (!m) return null;
    const a = Number(m[1]),
      b = Number(m[2]);
    return b > a ? [a, b] : null;
  }
  const TERM = /「([^「」]+)」/g,
    BLANK = "（＿＿）",
    HISTORY = 20;
  function halfWidth(text) {
    return String(text || "").replace(/[０-９]/g, (d) =>
      String.fromCharCode(d.charCodeAt(0) - 0xfee0),
    );
  }
  // Only digits are kept; "１５８２年" and "1582" are the same answer.
  function normalizeYear(text) {
    const digits = halfWidth(text).replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
    return digits.slice(0, 4);
  }
  function plain(text) {
    return String(text || "").replace(TERM, "$1");
  }
  // What a "when" in the text is: { kind: "year" | "century" | "era", label, value, answer, ... }.
  // `value` puts events of the same kind in order (the start year of a century or an era).
  function describe(raw) {
    const text = halfWidth(raw).replace(/\s+/g, "");
    if (/世紀$/.test(text)) {
      const bc = /^(紀元前|前)/.test(text),
        n = Number(text.replace(/[^0-9]/g, ""));
      if (!(n >= 1)) return null;
      return { kind: "century", label: (bc ? "紀元前" : "") + n + "世紀", value: bc ? 1 - n * 100 : (n - 1) * 100 + 1, answer: String(n), unit: "世紀", prefix: bc ? "紀元前" : "", ask: bc ? "紀元前何世紀" : "何世紀" };
    }
    if (/時代$/.test(text)) {
      const name = text.slice(0, -2);
      return ERA_START.has(name) ? { kind: "era", label: name + "時代", value: ERA_START.get(name), answer: name + "時代", unit: "", prefix: "", ask: "何時代" } : null;
    }
    const span = yearSpan(text);
    if (span) return { kind: "year", range: true, label: span[0] + "〜" + span[1] + "年", value: span[0], end: span[1], answer: span[0] + "〜" + span[1], unit: "年", prefix: "", ask: "何年から何年" };
    if (new RegExp(SPAN).test(text.replace(/^[0-9]+年?/, "").slice(0, 1))) return null;
    const year = normalizeYear(text);
    return year === "" ? null : { kind: "year", label: year + "年", value: Number(year), answer: year, unit: "年", prefix: "", ask: "何年" };
  }
  // Counters and units a number at the start of a line can belong to without being a
  // year: "2枚の薄い膜", "10代将軍", "100種類", "12月". A bare number followed by one of
  // these is a quantity in the sentence, not a year the line was given.
  const NOT_YEAR_NEXT = "枚代歳戸冊次つ個本人回種倍割円字行名匹台条項頁月日時分秒";
  // Whether a matched year lead really is a year set for the line, as opposed to a
  // number that merely starts the sentence. A year counts as set when it carries 年
  // (but not 年間, a duration), is a span, is followed by a separator (a space, 、 or
  // the end of the line — the forms a set year is written in, "57、…" included), or is
  // a 3–4 digit number followed by something that is not a counter ("1947公布").
  // Short numbers glued to a counter ("2枚", "6歳", "5戸") and bare 1–2 digit numbers
  // glued to other text are quantities, not years.
  function yearLeadOk(source, m, when) {
    if (!when || when.kind !== "year" || when.range) return true;
    const trail = m[5] || "";
    if (trail.includes("年")) return source.charAt(m[0].length) !== "間";
    const next = source.charAt(m[0].length - trail.length);
    if (next === "" || next === "、" || /\s/.test(next)) return true;
    const digits = (m[4] || "").replace(/[^0-9０-９]/g, "");
    return digits.length >= 3 && !NOT_YEAR_NEXT.includes(next);
  }
  // The "when" at the start of a line: the text around it and what it is, or null.
  function splitWhen(text) {
    const source = String(text || "");
    let m = WHEN_LEAD.exec(source);
    if (!m) return null;
    // What looked like a span but is not one ("1582-3"): the year alone, the rest stays in the line.
    if (m[4] && !describe(m[4])) m = WHEN_SINGLE.exec(source);
    if (!m) return null;
    const raw = m[2] || m[4],
      when = describe(raw);
    if (!when || !yearLeadOk(source, m, when)) return null;
    return { lead: m[1], raw, rest: m[2] ? m[3] : m[5], length: m[0].length, when };
  }
  // What a box for the "when" accepts: "1582", "１５８２年", "12世紀", "紀元前3世紀", "平安", "平安時代".
  // Returns the text as a line starts with it ("1582", "12世紀", "平安時代"), "" for nothing, or null
  // when it is none of these.
  function whenText(input) {
    const text = halfWidth(input).replace(/\s+/g, "");
    if (!text) return "";
    const bare = ERA_START.has(text) ? text + "時代" : text,
      found = splitWhen(bare);
    if (!found || found.length !== bare.length) return null;
    return found.when.kind === "year" ? found.when.answer : found.when.label;
  }
  function parseLine(text) {
    const source = String(text || ""),
      found = splitWhen(source),
      when = found ? found.when : null,
      year = when?.kind === "year" ? when.answer : "",
      body = (found ? source.slice(found.length) : source).trim(),
      terms = [];
    for (const term of body.matchAll(TERM)) terms.push(term[1].trim());
    // Every 「」 keeps its position so question keys, blanks and list markers count the same way.
    return { year, when, body, terms };
  }
  function blankOut(body, index) {
    let seen = -1;
    return body.replace(TERM, (all, term) => (++seen === index ? BLANK : term));
  }
  const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;
  // A phrase line in an English book: the English with its 「」 and then the Japanese, either on
  // the next line ("+ A + 「as」 B" / "AをBとみなす") or straight after a leading 「」 (「following」次の).
  // Lines like 「本能寺の変」で死亡した (the 「」 is Japanese) are not phrase lines.
  function phrase(body) {
    const nl = body.indexOf("\n");
    if (nl > 0) {
      const english = body.slice(0, nl).trim(),
        japanese = body.slice(nl + 1).trim();
      // Without 「」 the whole English line is what is asked (considering / Vしようかと思う).
      if (english && japanese && /[A-Za-z]/.test(english) && !JAPANESE.test(english) && JAPANESE.test(japanese))
        return /「[^「」]+」/.test(english) ? { english, japanese } : { english: "「" + english + "」", japanese, bare: true };
    }
    const lead = /^「([^「」]+)」\s*([\s\S]+)$/.exec(body);
    if (lead && !JAPANESE.test(lead[1]) && JAPANESE.test(lead[2]))
      return { english: "「" + lead[1] + "」", japanese: lead[2].trim() };
    return null;
  }
  function lines(word) {
    const meanings =
      Array.isArray(word?.meanings) && word.meanings.length
        ? word.meanings
        : [{ id: String(word?.num) + "-0", text: word?.meaning || "" }];
    return meanings
      .map((m, index) => ({ mid: String(m.id ?? String(word.num) + "-" + index), index, only: m.blankOnly === true, ...parseLine(m.text) }))
      .filter((line) => line.body || line.when);
  }
  function questions(word) {
    const head = String(word?.word || "").trim(),
      parts = lines(word),
      list = [];
    if (!head || !parts.length) return list;
    for (const p of parts) {
      // A line set to 「」の問題だけ (its 「」 is a different phrase, so "which headword?" would not
      // be one-to-one) gives no whole question, as long as it has a term to ask.
      // An entry with one line keeps the key "w" it always had, so its record stays. A phrase line
      // is asked through its own card below (a "which headword?" card would not be one-to-one).
      const ph = (p.terms[0] || !p.terms.length) ? phrase(p.body) : null;
      // A bare English line stands for its own 「」.
      if (ph?.bare) p.terms = [plain(ph.english)];
      if (!(p.only && p.terms.some(Boolean)) && !ph)
        list.push({
          key: parts.length === 1 ? "w" : "w:" + p.mid,
          kind: "whole",
          mid: p.mid,
          index: p.index,
          prompt: (p.when ? p.when.label + " " : "") + plain(p.body),
          answer: head,
          input: false,
        });
      if (p.when && p.body && p.when.kind !== "era")
        list.push({
          key: (p.when.kind === "year" ? "y:" : "c:") + p.mid,
          kind: "year",
          mid: p.mid,
          index: p.index,
          prompt: head + "：" + plain(p.body) + "（" + p.when.ask + "？）",
          answer: p.when.answer,
          unit: p.when.unit,
          prefix: p.when.prefix,
          range: !!p.when.range,
          input: true,
        });
      // An era is a card: the line without it → the era (rated by the player, not typed).
      if (p.when?.kind === "era" && p.body)
        list.push({
          key: "e:" + p.mid,
          kind: "era",
          mid: p.mid,
          index: p.index,
          prompt: head + "：" + plain(p.body) + "（何時代？）",
          answer: p.when.label,
          input: false,
        });
      if (ph) {
        // One card for the line. 英単語を先に: the English in full → the Japanese. 意味を先に: the
        // headword, the English with its 「」 blanked (unless the 「」 is the whole English) and the
        // Japanese → the 「」 and the full English.
        // A pattern written with "+" (+ to V, + A + as B) joins onto the headword without the
        // plus signs, on one line: expect to V, consider A as B.
        const pattern = /^\s*[+＋]/.test(plain(ph.english)),
          join = (text) => (pattern ? head + " " + text.replace(/\s*[+＋]\s*/g, " ").replace(/[ 　]+/g, " ").trim() : text),
          english = join(plain(ph.english).replace(/[ 　]+/g, " ").trim()),
          // The English line as it is (increasingly, as follows); a "+" pattern already starts
          // with the headword.
          shown = english,
          whole = ph.english.trim() === "「" + p.terms[0] + "」",
          blanked = join(ph.english.replace(TERM, BLANK).replace(/[ 　]+/g, " ").trim());
        list.push({
          key: "t:" + p.mid + ":0",
          kind: "blank",
          mid: p.mid,
          index: p.index,
          prompt: head + "　" + blankOut(p.body, 0),
          answer: p.terms[0],
          front: shown,
          back: ph.japanese,
          reverse: {
            front: (pattern ? blanked : head + (whole ? "" : "\n" + blanked)) + "\n" + ph.japanese,
            back: whole ? (pattern ? english : p.terms.filter(Boolean).join("、")) : p.terms.filter(Boolean).join("、") + "\n" + english,
          },
          input: false,
        });
        continue;
      }
      p.terms.forEach((term, t) =>
        term &&
        list.push({
          key: "t:" + p.mid + ":" + t,
          kind: "blank",
          mid: p.mid,
          index: p.index,
          prompt: head + (p.when ? "　" + p.when.label : "") + "　" + blankOut(p.body, t),
          answer: term,
          // As a card too: the line with the term blanked on the front, the term behind (showing
          // the term alone first asked "大連 → ?" with nothing to answer).
          input: false,
        }),
      );
    }
    return list;
  }
  function correctYear(typed, answer) {
    // A span of years: both years, in order (whatever is typed between them).
    const span = yearSpan(answer);
    if (span) {
      const got = (halfWidth(typed).match(/[0-9]+/g) || []).map(Number);
      return got.length === 2 && got[0] === span[0] && got[1] === span[1];
    }
    const value = normalizeYear(typed);
    return value !== "" && value === normalizeYear(answer);
  }
  // The same scale as the card backgrounds: the history average runs green → yellow → red.
  function shade(history) {
    const scores = (history || [])
      .map((h) => (h === "ok" ? 1 : h === "so" ? 4 : h === "bad" ? 9 : 0))
      .filter(Boolean);
    if (!scores.length) return null;
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length,
      green = [16, 185, 129],
      yellow = [245, 158, 11],
      red = [239, 68, 68],
      [from, to, ratio] = avg <= 5 ? [green, yellow, (avg - 1) / 4] : [yellow, red, (avg - 5) / 4];
    return from.map((c, i) => Math.round(c + (to[i] - c) * ratio));
  }
  function record(store, num, key, status, at = Date.now()) {
    if (!["ok", "so", "bad"].includes(status)) throw Error("理解度の指定を確認してください。");
    const next = { ...(store || {}) },
      word = { ...(next[num] || {}) },
      previous = word[key] || {};
    word[key] = { status, history: [...(previous.history || []), status].slice(-HISTORY), at };
    next[num] = word;
    return next;
  }
  // A question's text split into pieces that must not break across lines: the headword, a year
  // ("1582年"), the blank and "（何年？）" (parts joined by a full-width space or "："), and
  // line breaks between description lines. The rest breaks normally.
  const KEEP = new RegExp("((?:紀元前)?[0-9０-９]{1,4}(?:年|世紀)|(?:" + ERAS.map((e) => e[0]).join("|") + ")時代|（＿＿）|（(?:紀元前)?何(?:年|世紀|時代)？）)");
  function pieces(text) {
    const out = [];
    String(text || "")
      .split("\n")
      .forEach((line, i) => {
        if (i) out.push({ br: true });
        line.split(/(　|：)/).forEach((part, j, all) => {
          if (!part) return;
          // The headword (the first part, before "　" or "：") stays whole when it is short.
          if (j === 0 && all.length > 1 && part.length <= 12) return out.push({ text: part, keep: true });
          part.split(KEEP).forEach((bit) => bit && out.push({ text: bit, keep: KEEP.test(bit) }));
        });
      });
    return out;
  }
  const model = { parseLine, questions, normalizeYear, correctYear, shade, record, plain, pieces, splitWhen, whenText, ERAS, BLANK };
  root.TermQuestions = model;
  if (typeof module !== "undefined") module.exports = model;
  if (!root.document) return;

  // Per-question results on this device, carried by the full backup with the rest of the book.
  const owner = () => (typeof myId === "string" && myId ? myId : "GUEST-000"),
    key = (book, id = owner()) =>
      "core_v4_term_progress_" + id + "_" + encodeURIComponent(book || "default");
  // The word list asks once per row; keep the parsed value until the stored text changes.
  let cache = { name: null, raw: null, value: {} };
  function read(book) {
    const name = key(book),
      raw = localStorage.getItem(name) || "{}";
    if (cache.name === name && cache.raw === raw) return cache.value;
    let value = {};
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) value = parsed;
    } catch {}
    cache = { name, raw, value };
    return value;
  }
  function save(book, num, questionKey, status) {
    if (root.LibraryState?.isDeleted?.("book", book, owner())) return read(book);
    const next = record(read(book), String(num), questionKey, status);
    localStorage.setItem(key(book), JSON.stringify(next));
    return next;
  }
  // A meaning's rating from before it was first answered in this mode, kept as "m:<meaning id>"
  // ({ base }). A question not answered yet goes by it (not by the meaning's rating now, which an
  // answer to a sibling question changes: a ○ on the year question would hide the line's other
  // questions from every filter without ○, and they would never be asked).
  const BASE = "m:";
  const ownRecord = (words, mid) =>
    Object.keys(words || {}).some((k) => k === "w" || k === "w:" + mid || k === "y:" + mid || k === "c:" + mid || k === "e:" + mid || k.startsWith("t:" + mid + ":"));
  // The rating a question without a record of its own goes by: the kept one, else the meaning's.
  function fallback(store, num, mid, meaningStatus) {
    const base = store?.[String(num)]?.[BASE + mid]?.base;
    return ["ok", "so", "bad", "none"].includes(base) ? base : meaningStatus;
  }
  // Keeps the meaning's rating before its first answer in this mode (not once it has answers).
  function noteBase(book, num, mid, meaningStatus) {
    if (mid === undefined || mid === null || root.LibraryState?.isDeleted?.("book", book, owner())) return;
    const store = read(book),
      words = store[String(num)];
    if (words?.[BASE + String(mid)] || ownRecord(words, String(mid))) return;
    const next = { ...store, [String(num)]: { ...(words || {}), [BASE + String(mid)]: { base: ["ok", "so", "bad"].includes(meaningStatus) ? meaningStatus : "none" } } };
    localStorage.setItem(key(book), JSON.stringify(next));
  }
  // The same from a battle's reference ({ num, mid, count }): the meaning's rating in the learning
  // data, taken before the battle's answer lowers it.
  // Returns the rating a question without a record of its own goes by.
  function noteBaseFor(book, ref) {
    const before = root.LearningData?.read?.(book)?.[ref.num] || {},
      rated = before.meanings?.[ref.mid]?.status || (ref.count === 1 ? before.status : undefined);
    noteBase(book, ref.num, ref.mid, rated);
    return fallback(read(book), ref.num, ref.mid, ["ok", "so", "bad"].includes(rated) ? rated : "none");
  }
  // Shows a question's text in an element with pieces() kept whole (no innerHTML of the text).
  // head (optional): the headword, shown in bold wherever it stands as a word.
  function show(node, text, head) {
    node.replaceChildren();
    node.classList.add("term-text");
    const word = String(head || "").trim(),
      find = word ? new RegExp("(^|[^A-Za-z])(" + word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")(?![A-Za-z])", "gi") : null;
    // Plain text with the headword picked out.
    const add = (parent, value) => {
      if (!find) return parent.append(document.createTextNode(value));
      let at = 0;
      for (const m of value.matchAll(find)) {
        const start = m.index + m[1].length;
        if (start > at) parent.append(document.createTextNode(value.slice(at, start)));
        const b = document.createElement("b");
        b.className = "term-head";
        b.textContent = m[2];
        parent.append(b);
        at = start + m[2].length;
      }
      if (at < value.length) parent.append(document.createTextNode(value.slice(at)));
    };
    for (const p of pieces(text)) {
      if (p.br) node.append(document.createElement("br"));
      else if (p.keep) {
        const span = document.createElement("span");
        span.className = "term-keep";
        add(span, p.text);
        node.append(span);
      } else add(node, p.text);
    }
  }
  model.show = show;
  function enabled(book) {
    const pool = typeof textbooksPool !== "undefined" ? textbooksPool : [];
    return (pool || []).some((b) => b && b.id === book && b.termMode === true);
  }
  // Battles only record a drop, as for whole words: a question rated ○ answered wrong becomes ×.
  // 「わからない」 is the player's own "I don't know" and records ×.
  // `inherited`: the rating of a question with no record of its own (its meaning's, from before).
  function battle(book, num, questionKey, right, skipped, inherited) {
    const previous = read(book)[String(num)]?.[questionKey]?.status || inherited;
    if (skipped || (!right && previous === "ok")) return save(book, num, questionKey, "bad");
    return read(book);
  }
  // The ○△×ー of a book counted by question (the gauges of the book list and the history chart): every
  // question of every word (whole, year, era, each 「」), rated by its own record or, without one, by the
  // rating it goes by (fallback). A word with no question counts its lines as before.
  // `meaningStatus(word, mid)`: the meaning's rating; `wordStatus(word)` for a word without lines.
  function tally(book, words, meaningStatus, wordStatus) {
    const counts = { ok: 0, so: 0, bad: 0, none: 0 },
      store = read(book),
      add = (status) => counts[Object.hasOwn(counts, status) ? status : "none"]++;
    for (const word of words || []) {
      const list = word && model.questions(word),
        meanings = Array.isArray(word?.meanings) ? word.meanings : [];
      if (!list?.length) {
        if (meanings.length) for (const m of meanings) add(meaningStatus(word, String(m.id)));
        else add(wordStatus(word));
        continue;
      }
      const mine = store[String(word.num)] || {};
      for (const q of list) add(mine[q.key]?.status || fallback(store, word.num, q.mid, meaningStatus(word, q.mid) || "none"));
    }
    return counts;
  }
  root.TermProgress = Object.freeze({ read, save, key, enabled, battle, fallback, noteBase, noteBaseFor, tally });

  // Flashcards: record each generated question's own result, and type the year for year questions.
  function current() {
    try {
      return typeof flashcardOriginQueue !== "undefined"
        ? flashcardOriginQueue[flashcardCurrentIndex] || null
        : null;
    } catch {
      return null;
    }
  }
  let panel = null,
    pending = null;
  function answerPanel() {
    if (panel?.isConnected) return panel;
    const screen = document.getElementById("flashcard-play-screen");
    if (!screen) return null;
    panel = document.createElement("form");
    panel.className = "term-answer-panel";
    panel.hidden = true;
    panel.innerHTML =
      '<section class="term-answer-question" hidden></section><label for="termYearInput">年号を入力</label><div><input id="termYearInput" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="例：1582"><button type="submit" data-sound="none">答える</button></div><p role="status"></p>';
    const input = panel.querySelector("input");
    input.addEventListener("input", () => (input.value = normalizeYear(input.value)));
    // A span of years (1467〜1477) is typed in two boxes: the second one is shown only for such a question.
    const until = input.cloneNode(),
      tilde = document.createElement("span");
    until.id = "termYearInputEnd";
    until.setAttribute("aria-label", "終わりの年");
    until.hidden = true;
    tilde.className = "term-answer-tilde";
    tilde.textContent = "〜";
    tilde.hidden = true;
    input.after(tilde, until);
    until.addEventListener("input", () => (until.value = normalizeYear(until.value)));
    // Four digits in the first box move on to the second.
    input.addEventListener("input", () => {
      if (!until.hidden && input.value.length >= 4) until.focus();
    });
    // While typing, the keyboard covers the lower half of the screen and the phone moves the whole
    // page up to keep the box in view, which pushes the question off the top. So the panel moves
    // to the top (where no moving is needed) and carries the question with it.
    const question = panel.querySelector(".term-answer-question");
    let leaving = 0;
    input.addEventListener("focus", () => {
      clearTimeout(leaving);
      const item = current();
      if (item) {
        show(question, item.en, item.head);
        question.hidden = false;
      }
      panel.classList.add("is-typing");
    });
    // Left a moment after, so a tap on 答える (the box loses focus just before it) is not lost to
    // the panel moving away under the finger.
    input.addEventListener("blur", () => {
      clearTimeout(leaving);
      leaving = setTimeout(() => {
        // Still in the panel, or an answer is on show (a tap on 答える does not always focus it):
        // the question stays until the next card.
        if (panel.contains(document.activeElement) || panel.dataset.result) return;
        panel.classList.remove("is-typing");
        question.hidden = true;
      }, 400);
    });
    panel.addEventListener("submit", (event) => {
      event.preventDefault();
      const item = current();
      if (!item?.termInput || pending) return;
      const until = panel.querySelector("#termYearInputEnd"),
        span = !until.hidden;
      if (!normalizeYear(input.value) || (span && !normalizeYear(until.value))) {
        panel.querySelector("p").textContent = span ? "始まりと終わりの年を、数字で入力してください。" : "数字で入力してください。";
        return;
      }
      until.disabled = true;
      const right = correctYear(span ? input.value + "〜" + until.value : input.value, item.ja),
        card = document.getElementById("activeFlashcard");
      card?.classList.add("flipped");
      input.disabled = true;
      panel.dataset.result = right ? "right" : "wrong";
      panel.querySelector("p").textContent = right ? "正解！" : "正解は " + (item.termPrefix || "") + item.ja + " " + (item.termUnit || "年");
      root.AppSounds?.play(right ? "swipe-right" : "swipe-left");
      pending = setTimeout(
        () => {
          pending = null;
          if (current() === item) root.swipeFlashcard?.(right ? "right" : "left", 0, 0);
        },
        right ? 700 : 1600,
      );
    });
    screen.append(panel);
    return panel;
  }
  function showPanel() {
    clearTimeout(pending);
    pending = null;
    const item = current(),
      box = answerPanel();
    if (!box) return;
    const visible = !!(item?.termInput && document.getElementById("activeFlashcard"));
    box.hidden = !visible;
    box.classList.remove("is-typing");
    box.querySelector(".term-answer-question").hidden = true;
    if (!visible) return;
    const input = box.querySelector("input"),
      century = item.termUnit === "世紀";
    // A century is typed as its number (one or two digits), a year as up to four.
    const span = !!yearSpan(item.ja),
      until = box.querySelector("#termYearInputEnd");
    box.querySelector("label").textContent = (item.termPrefix || "") + (century ? "世紀を入力" : span ? "年号を入力（何年から何年）" : "年号を入力");
    input.maxLength = century ? 2 : 4;
    input.placeholder = century ? "例：12" : span ? "例：1467" : "例：1582";
    input.value = "";
    input.disabled = false;
    until.hidden = !span;
    box.querySelector(".term-answer-tilde").hidden = !span;
    until.placeholder = "例：1477";
    until.value = "";
    until.disabled = false;
    box.classList.toggle("is-span", span);
    delete box.dataset.result;
    box.querySelector("p").textContent = "";
  }
  document.addEventListener("click", (event) => {
    const markEl = event.target instanceof Element ? event.target.closest(".term-mark") : null;
    if (!markEl) return;
    const history = markEl.dataset.termHistory;
    root.showToast?.(
      "「" + markEl.textContent + "」 " + (history ? "これまで：" + history : "まだ出題されていません"),
      "info",
    );
  });
  root.onAppLoaded?.(() => {
    const swipe = root.swipeFlashcard;
    if (typeof swipe === "function" && !swipe.__terms) {
      const wrapped = function (direction) {
        const item = current(),
          status = { right: "ok", left: "bad", up: "so" }[direction];
        if (item?.termKey && status && typeof currentTextbook === "string")
          try {
            const word = typeof vocabList !== "undefined" ? vocabList.find((v) => String(v.num) === String(item.num)) : null,
              meaning = (word?.meanings || []).find((m) => String(m.id) === String(item.meaningId));
            noteBase(currentTextbook, item.num, item.meaningId, meaning?.status || (word && !(word.meanings || []).length ? word.status : "none"));
            save(currentTextbook, item.num, item.termKey, status);
          } catch (error) {
            console.warn("問題ごとの記録を保存できませんでした", error);
          }
        return swipe.apply(this, arguments);
      };
      wrapped.__terms = true;
      root.swipeFlashcard = wrapped;
    }
    const render = root.renderFlashcardDeck;
    if (typeof render === "function" && !render.__terms) {
      const wrapped = function () {
        const result = render.apply(this, arguments);
        showPanel();
        return result;
      };
      wrapped.__terms = true;
      root.renderFlashcardDeck = wrapped;
    }
  });
})(typeof window === "undefined" ? globalThis : window);
