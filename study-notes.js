// ノート (10.259): free notes like a small word processor, in テキスト → ノート.
//   Bold, underline, text colour, marker, headings, lists and tables; words linked to the word books (tap → that word);
//   a note turned into a 暗記シート (its bold and marked words hidden); a table pasted from an AI (Markdown) becomes a
//   table.
// Storage (this device, and in the cloud backup):
//   aiglish_notes_<uid>            [{ id, title, createdAt, updatedAt, pos }]     the list
//   aiglish_note_<noteId>_<uid>    "<html>"                                        one note's body (cleaned, ≤ 100,000)
//   (all bodies together at most 1,000,000 characters: they go into the cloud backup with the rest)
// Every body is cleaned when it is read and when it is saved: only the tags and styles below are kept, so a note
// restored from anywhere cannot run code.
(function () {
  "use strict";
  const MAX_HTML = 100000,
    MAX_TOTAL = 1000000,
    MAX_NOTES = 200;
  const uid = () => (typeof myId === "string" && myId ? myId : "GUEST-000");
  const listKey = () => "aiglish_notes_" + uid();
  const bodyKey = (id) => "aiglish_note_" + id + "_" + uid();
  const okId = (v) => typeof v === "string" && /^n[a-z0-9]{6,24}$/.test(v);
  const jget = (key, fallback) => {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      return v == null ? fallback : v;
    } catch {
      return fallback;
    }
  };
  const save = (key, value) => {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  };

  // ---- Cleaning: an allowlist of tags, attributes and colours ----
  const TAGS = new Set(["P", "DIV", "BR", "B", "STRONG", "I", "EM", "U", "S", "SPAN", "FONT", "MARK", "H2", "H3", "UL", "OL", "LI", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "A", "BLOCKQUOTE", "HR"]);
  const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "TEMPLATE", "LINK", "META", "IMG", "VIDEO", "AUDIO", "FORM", "INPUT", "TEXTAREA", "BUTTON", "SELECT"]);
  const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i; // (a colour name: letters only)
  function cleanStyle(el) {
    const out = [];
    const color = el.style && el.style.color,
      bg = el.style && el.style.backgroundColor;
    if (color && COLOR.test(color.trim())) out.push("color:" + color.trim());
    // (no background that is not a marker: white or transparent, as text pasted from a page carries)
    if (bg && COLOR.test(bg.trim()) && !/^(transparent|white|#fff(fff)?|rgba?\(\s*255\s*,\s*255\s*,\s*255\s*(,\s*[\d.]+\s*)?\)|rgba\([^)]*,\s*0(\.0+)?\s*\))$/i.test(bg.trim())) out.push("background-color:" + bg.trim());
    if (el.tagName === "FONT" && el.getAttribute("color") && COLOR.test(el.getAttribute("color"))) out.push("color:" + el.getAttribute("color"));
    if (el.style && el.style.fontWeight && /^(bold|[6-9]00)$/.test(el.style.fontWeight)) out.push("font-weight:700");
    if (el.style && el.style.textDecorationLine && /underline/.test(el.style.textDecorationLine)) out.push("text-decoration:underline");
    return out.join(";");
  }
  function cleanNode(src, doc) {
    if (src.nodeType === 3) return doc.createTextNode(src.nodeValue);
    if (src.nodeType !== 1) return null;
    const tag = src.tagName.toUpperCase();
    if (DROP.has(tag)) return null;
    const kids = () => [...src.childNodes].map((c) => cleanNode(c, doc)).filter(Boolean);
    // Bold that says it is not bold (a Google Docs copy wraps everything in <b style="font-weight:normal">): not bold.
    const notBold = (tag === "B" || tag === "STRONG") && src.style && /^(normal|[1-4]00)$/.test(src.style.fontWeight || "");
    if (!TAGS.has(tag) || notBold) {
      const frag = doc.createDocumentFragment();
      kids().forEach((k) => frag.appendChild(k));
      return frag;
    }
    const el = doc.createElement(tag === "FONT" || tag === "MARK" ? "SPAN" : tag);
    const style = cleanStyle(src) || (tag === "MARK" ? "background-color:#fde68a" : "");
    if (style && tag !== "TABLE" && tag !== "TR") el.setAttribute("style", style);
    if (tag === "A") {
      // Only a word link: book and number, nothing else (no href, so it can never open a page).
      const book = src.getAttribute("data-book") || "",
        num = src.getAttribute("data-num") || "";
      if (book && book.length <= 120 && /^[\w.-]{1,40}$/.test(num)) {
        el.className = "note-word";
        el.setAttribute("data-book", book);
        el.setAttribute("data-num", num);
      } else {
        const frag = doc.createDocumentFragment();
        kids().forEach((k) => frag.appendChild(k));
        return frag;
      }
    }
    if ((tag === "TD" || tag === "TH") && /^[1-9]$/.test(src.getAttribute("colspan") || "")) el.setAttribute("colspan", src.getAttribute("colspan"));
    kids().forEach((k) => el.appendChild(k));
    return el;
  }
  function clean(html) {
    const doc = document.implementation.createHTMLDocument("");
    const box = doc.createElement("div");
    box.innerHTML = String(html || "").slice(0, MAX_HTML * 2);
    const out = doc.createElement("div");
    [...box.childNodes].forEach((c) => {
      const n = cleanNode(c, doc);
      if (n) out.appendChild(n);
    });
    return out.innerHTML; // (too long a note is refused when it is saved, never cut mid-tag)
  }

  // ---- The list and the bodies ----
  let cacheOwner = "",
    cache = null;
  function notes() {
    if (cacheOwner !== uid() || !cache) {
      const v = jget(listKey(), []);
      cache = (Array.isArray(v) ? v : []).filter((n) => n && okId(n.id)).slice(0, MAX_NOTES);
      cacheOwner = uid();
    }
    return cache;
  }
  function saveList() {
    save(listKey(), JSON.stringify(notes()));
    window.queueBackgroundSave?.();
  }
  const bodyOf = (id) => clean(localStorage.getItem(bodyKey(id)) || "");
  function totalWithout(id) {
    let n = 0;
    for (const note of notes()) if (note.id !== id) n += (localStorage.getItem(bodyKey(note.id)) || "").length;
    return n;
  }
  function saveBody(id, html) {
    const value = clean(html);
    if (value.length > MAX_HTML || totalWithout(id) + value.length > MAX_TOTAL) return false;
    if (!save(bodyKey(id), value)) return false;
    window.queueBackgroundSave?.();
    return true;
  }
  function sorted() {
    return notes()
      .slice()
      .sort((a, b) => {
        const pa = typeof a.pos === "number",
          pb = typeof b.pos === "number";
        if (pa !== pb) return pa ? 1 : -1;
        if (pa) return a.pos - b.pos;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
  }
  function create(title, html) {
    if (notes().length >= MAX_NOTES) throw Error("ノートは" + MAX_NOTES + "冊までです。");
    const id = "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const now = Date.now();
    notes().push({ id, title: String(title || "無題のノート").slice(0, 80), createdAt: now, updatedAt: now });
    saveBody(id, html || "<p><br></p>");
    saveList();
    return id;
  }
  function remove(id) {
    cache = notes().filter((n) => n.id !== id);
    try {
      localStorage.removeItem(bodyKey(id));
    } catch {}
    saveList();
  }

  // ---- Text helpers ----
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // A Markdown table (| a | b |) → an HTML table; other lines → paragraphs (## → heading, - → list).
  function fromMarkdown(text) {
    const lines = String(text || "").replace(/\r/g, "").split("\n");
    const out = [];
    let i = 0;
    const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*\|.*\|\s*$/.test(l)) {
        const rows = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
        const body = rows.filter((r) => !/^[\s|:-]+$/.test(r)); // (the |---|---| line under the heading is dropped)
        const head = body.shift();
        if (!head) continue;
        let html = "<table><thead><tr>" + cells(head).map((c) => "<th>" + inline(c) + "</th>").join("") + "</tr></thead><tbody>";
        body.forEach((r) => (html += "<tr>" + cells(r).map((c) => "<td>" + inline(c) + "</td>").join("") + "</tr>"));
        out.push(html + "</tbody></table>");
        continue;
      }
      if (/^\s*#{1,2}\s+/.test(l)) out.push("<h2>" + inline(l.replace(/^\s*#{1,2}\s+/, "")) + "</h2>");
      else if (/^\s*#{3,}\s+/.test(l)) out.push("<h3>" + inline(l.replace(/^\s*#{3,}\s+/, "")) + "</h3>");
      else if (/^\s*[-・*]\s+/.test(l)) {
        let html = "<ul>";
        while (i < lines.length && /^\s*[-・*]\s+/.test(lines[i])) html += "<li>" + inline(lines[i++].replace(/^\s*[-・*]\s+/, "")) + "</li>";
        out.push(html + "</ul>");
        continue;
      } else if (l.trim()) out.push("<p>" + inline(l) + "</p>");
      i++;
    }
    return out.join("");
  }
  // **bold** stays bold; everything else is text.
  const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  const looksLikeTable = (text) => (String(text).match(/^\s*\|.*\|\s*$/gm) || []).length >= 2;

  // A note as a 暗記シート: bold and marked words become 「…」; each block is a line; a table row is "a｜b｜c".
  // (10.335) opts.hide — a table kept as a table, its cells hidden for memorizing: { mode: "cols", cols: [column numbers] }
  // hides whole columns, { mode: "rows" } every cell but the first of each row. The heading row (th) is never hidden;
  // bold and marked words in a table are then shown as plain text.
  function toSheetText(html, opts) {
    const hide = opts && opts.hide && (opts.hide.mode === "rows" || (opts.hide.mode === "cols" && Array.isArray(opts.hide.cols))) ? opts.hide : null;
    const box = document.createElement("div");
    box.innerHTML = clean(html);
    const marked = (el) => {
      if (el.nodeType !== 1) return false;
      const t = el.tagName;
      const st = el.getAttribute("style") || "";
      return t === "B" || t === "STRONG" || /background-color/.test(st) || /font-weight:700/.test(st);
    };
    const textOf = (node) => {
      if (node.nodeType === 3) return node.nodeValue.replace(/[「」]/g, "");
      if (node.nodeType !== 1) return "";
      if (node.tagName === "BR") return "\n";
      if (marked(node)) {
        const t = node.textContent.replace(/[「」\n]/g, "").trim();
        return t ? "「" + t + "」" : "";
      }
      return [...node.childNodes].map(textOf).join("");
    };
    const lines = [];
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (c.nodeType === 1 && c.tagName === "TABLE") {
          // (empty rows and columns, as left by 行・列を足す, are skipped; an empty cell inside keeps its place, so the
          // columns stay in line)
          tableRows(c, (td) => textOf(td)).forEach((row) => {
            const cells = row.cells.map((t, ci) => {
              if (!hide) return t;
              const plain = t.replace(/[「」]/g, "").trim();
              if (!plain || row.head) return plain;
              return (hide.mode === "rows" ? ci > 0 : hide.cols.includes(ci)) ? "「" + plain + "」" : plain;
            });
            lines.push(cells.join("｜"));
          });
        } else if (c.nodeType === 1 && ["UL", "OL"].includes(c.tagName)) {
          c.querySelectorAll(":scope > li").forEach((li) => lines.push("・" + textOf(li).trim()));
        } else if (c.nodeType === 1 && ["P", "DIV", "H2", "H3", "BLOCKQUOTE", "LI"].includes(c.tagName) && !c.querySelector("table,ul,ol,p,div")) {
          lines.push(textOf(c).trim());
        } else if (c.nodeType === 1 && ["DIV", "BLOCKQUOTE"].includes(c.tagName)) walk(c);
        else lines.push(textOf(c).trim());
      }
    };
    walk(box);
    return lines.filter((l) => l).join("\n");
  }

  // The rows of a table as cell texts ("|" and line breaks in a cell made plain), without empty rows and columns.
  // head: a heading row (th cells).
  // (10.339) A formula cell (=合計…) gives its result.
  function tableRows(table, cellText) {
    const trs = [...table.querySelectorAll("tr")];
    const calc = window.NoteCalc;
    let results = null;
    if (calc) {
      const grid = trs.map((tr) => [...tr.children].map((td) => td.textContent.replace(/\u200b/g, "").trim()));
      if (grid.some((row) => row.some(calc.isFormula))) {
        try {
          results = calc.evalGrid(grid, { head: trs.filter((tr) => tr.parentNode.tagName === "THEAD").length });
        } catch (e) {
          results = null;
        }
      }
    }
    const rows = trs.map((tr, ri) => ({
      head: tr.parentNode.tagName === "THEAD" || [...tr.children].every((td) => td.tagName === "TH"),
      cells: [...tr.children].map((td, ci) => {
        const x = results && results[ri] && results[ri][ci];
        return (x && !x.error ? x.text : cellText(td)).replace(/\s*\n\s*/g, " ").replace(/｜/g, "/").trim();
      }),
    })).filter((r) => r.cells.some(Boolean));
    const width = Math.max(0, ...rows.map((r) => r.cells.length));
    const cols = [...Array(width).keys()].filter((i) => rows.some((r) => r.cells[i]));
    return rows.map((r) => ({ head: r.head, cells: cols.map((i) => r.cells[i] || "") }));
  }
  // (10.335) The columns of a note's first table, for choosing which to hide: their headings (or the first row's text).
  function tableColumns(html) {
    const box = document.createElement("div");
    box.innerHTML = clean(html);
    const table = box.querySelector("table");
    if (!table) return [];
    const rows = tableRows(table, (td) => td.textContent);
    if (!rows.length || rows[0].cells.length < 2) return [];
    return rows[0].cells.map((t, i) => t.replace(/[「」]/g, "") || i + 1 + "列目");
  }

  // (10.333) The words of a word book found in a note's text, hidden as 「…」 (a sheet made from the note). Phrases and
  // Japanese headwords by their text (the longest first), English words also in their inflected forms (plays, played,
  // playing, studies, stopped…). Words already in 「」 stay as they are; no word is hidden twice inside another.
  function markBookWords(text, words) {
    const src = String(text || "");
    const used = new Array(src.length).fill(false);
    // The parts already hidden are taken.
    src.replace(/「[^」]*」/g, (m, at) => { for (let i = at; i < at + m.length; i++) used[i] = true; return m; });
    const heads = [...new Set((words || []).map((w) => String((w && w.word) || "").trim()).filter((h) => h && !/[~〜]/.test(h)))];
    const ranges = [];
    const take = (from, to) => {
      for (let i = from; i < to; i++) if (used[i]) return false;
      for (let i = from; i < to; i++) used[i] = true;
      ranges.push([from, to]);
      return true;
    };
    const isLetter = (c) => !!c && /[A-Za-z]/.test(c);
    const lower = src.toLowerCase();
    // Phrases (with a space) and Japanese headwords: by their text, the longest first.
    heads.filter((h) => /\s/.test(h) || !/[A-Za-z]/.test(h)).filter((h) => /[A-Za-z]/.test(h) || h.length >= 2).sort((a, b) => b.length - a.length).forEach((h) => {
      const english = /[A-Za-z]/.test(h), needle = english ? h.toLowerCase() : h, hay = english ? lower : src;
      for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + 1)) {
        if (english && (isLetter(src[at - 1]) || isLetter(src[at + needle.length]))) continue;
        take(at, at + needle.length);
      }
    });
    // Single English words, in their forms.
    const single = new Set(heads.filter((h) => /^[A-Za-z][A-Za-z'-]*$/.test(h)).map((h) => h.toLowerCase()));
    const baseOf = (t) => {
      if (single.has(t)) return true;
      const forms = [];
      if (/ies$/.test(t)) forms.push(t.slice(0, -3) + "y");
      if (/ied$/.test(t)) forms.push(t.slice(0, -3) + "y");
      if (/es$/.test(t)) forms.push(t.slice(0, -2));
      if (/s$/.test(t)) forms.push(t.slice(0, -1));
      if (/ed$/.test(t)) forms.push(t.slice(0, -1), t.slice(0, -2));
      if (/ing$/.test(t)) forms.push(t.slice(0, -3), t.slice(0, -3) + "e");
      if (/([bcdfgklmnprstvz])\1(ed|ing)$/.test(t)) forms.push(t.replace(/([bcdfgklmnprstvz])\1(ed|ing)$/, "$1"));
      return forms.some((f) => f.length >= 2 && single.has(f));
    };
    if (single.size) src.replace(/[A-Za-z][A-Za-z'-]*/g, (m, at) => { if (baseOf(m.toLowerCase())) take(at, at + m.length); return m; });
    if (!ranges.length) return { text: src, count: 0 };
    ranges.sort((a, b) => a[0] - b[0]);
    let out = "", last = 0;
    for (const [from, to] of ranges) { out += src.slice(last, from) + "「" + src.slice(from, to) + "」"; last = to; }
    return { text: out + src.slice(last), count: ranges.length };
  }

  const AI_PROMPT = [
    "次の内容を、学習用の一覧表にまとめてください。",
    "",
    "・Markdown の表（| で区切る形）だけを返してください。説明文やコードブロックは付けないでください。",
    "・1行目は見出し（例：| 人物 | 時代 | 主な出来事 | 関係 |）。",
    "・テストに出そうな重要語は **太字** にしてください（アプリで暗記シートにしたとき、そこが隠れます）。",
    "・1マスは短く（20字くらいまで）。同じ一族・同じ時代のものは続けて並べてください。",
    "",
    "内容：（ここにまとめたいこと。例：鎌倉時代の北条氏の執権を順番に）",
  ].join("\n");

  // Another tab of the app changed the list: read it again (so a save here does not drop a note made there).
  window.addEventListener("storage", (e) => {
    if (e.key === listKey()) cache = null;
  });
  // A short plain preview of a note for the list (no cleaning needed: only its text is shown).
  const preview = (id) => (localStorage.getItem(bodyKey(id)) || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().slice(0, 60);
  window.StudyNotes = Object.freeze({ preview, MAX_TOTAL, notes: sorted, create, remove, bodyOf, saveBody, clean, fromMarkdown, looksLikeTable, toSheetText, tableColumns, markBookWords, AI_PROMPT, MAX_HTML, saveList, raw: notes });
})();
