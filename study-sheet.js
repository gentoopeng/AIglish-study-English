// 暗記シート: 教材の本文を貼ると、重要語（「」で囲まれた語）が黒マーカーで隠れて表示される。
// タップで表示⇔隠す。単語帳に登録済みの語はリンクし、表示した語には⚪︎△✕を付けると
// 単語帳の全ての意味に反映される。シートは解析の本棚とは別の場所（この端末の保存領域）に置く。
(function () {
"use strict";

var SHEET_PROMPT = [
"添付した教材（写真またはテキスト）を、学習アプリの「暗記シート」用に変換してください。",
"",
"次の形だけを返してください。説明文やコードブロックは付けないでください。",
"1行目：タイトル：〈内容を表す短いタイトル〉",
"2行目以降：教材の本文を書き写し、テストに出そうな重要語を「」で囲む",
"",
"",
"・本文は要約せず、教材の文をそのまま、順番も変えずに書く。",
"・「」で囲むのは、太字や赤字の語に限らず、そのページ全体から見てテストで問われそうな用語・人物・出来事・制度などの語。1つの語に1つの「」。年号そのものは「」に入れない。",
"・本文にもともとある引用のかぎ括弧は『』に変える（「」は重要語専用）。",
"・写真で読めない所は推測せず、その文ごと省く。",
"・複数ページある場合はページ順につなげ、タイトルは全体で1つにする。"
].join("\n");

var uid = function () { return (typeof myId === "string" && myId)? myId: "GUEST-000";};
var storeKey = function () { return "aiglish_study_sheets_" + uid();};
var sheetsCache = null;
var openSheetId = null;
var selected = null; // { word, entry}
var indexCache = null; // { byWord: Map, books: [...]}

function loadSheets() {
if (sheetsCache) return sheetsCache;
try { sheetsCache = JSON.parse(localStorage.getItem(storeKey()) || "[]");} catch (e) { sheetsCache = [];}
if (!Array.isArray(sheetsCache)) sheetsCache = [];
return sheetsCache;
}
function saveSheets() {
try { localStorage.setItem(storeKey(), JSON.stringify(loadSheets()));}
catch (e) { if (window.showToast) window.showToast("保存できませんでした（容量不足の可能性があります）", "error");}
}
function sheetById(id) { return loadSheets().find(function (s) { return s.id === id;}) || null;}
function masksOf(text) {
var out = [], re = /「([^」]+)」/g, m;
while ((m = re.exec(String(text || "")))) { var w = m[1].trim(); if (w) out.push(w);}
return out;
}
function parseInput(raw) {
var text = String(raw || "").replace(/```[a-zA-Z]*\r?\n?/g, "").replace(/```/g, "").trim();
var title = "";
var lines = text.split(/\r?\n/);
if (lines.length && /^タイトル\s*[：:]/.test(lines[0].trim())) {
title = lines[0].replace(/^\s*タイトル\s*[：:]\s*/, "").trim();
text = lines.slice(1).join("\n").trim();
}
return { title: title, text: text, masks: masksOf(text)};
}

// ---- 単語帳との照合（全ての単語帳・今開いている単語帳を優先） -------------------------
function usableBooks() {
var pool = (typeof textbooksPool!== "undefined" && Array.isArray(textbooksPool))? textbooksPool: [];
return pool.filter(function (b) {
return b && b.id &&!(window.LibraryState && window.LibraryState.isDeleted && window.LibraryState.isDeleted("book", b.id));
});
}
function withProgress(bookId, words) {
var progress = {};
try { progress = (window.LearningData && window.LearningData.read(bookId)) || {};} catch (e) {}
var signature = window.buildWordSignature;
return words.map(function (w) {
var p = progress[String(w.num)];
var fits = p && (!p.sig ||!signature || (window.sameWordSignature || Object.is)(p.sig, signature(w)));
return Object.assign({}, w, {
status: fits? p.status || "none": "none",
history: fits && Array.isArray(p.history)? p.history: [],
note: fits && typeof p.note === "string"? p.note: (w.note || ""),
sticky: fits?!!p.sticky:!!w.sticky,
meanings: (w.meanings || []).map(function (m) {
var mp = fits && p.meanings? p.meanings[String(m.id)]: null;
return Object.assign({}, m, {
status: (mp && mp.status) || "none",
history: mp && Array.isArray(mp.history)? mp.history: []
});
})
});
});
}
async function wordsOf(bookId) {
if (typeof currentTextbook === "string" && bookId === currentTextbook && Array.isArray(vocabList) && vocabList.length) return vocabList;
var source = null;
try { source = window.__getBookMasterWords? await window.__getBookMasterWords(bookId): null;} catch (e) {}
if (!Array.isArray(source) ||!source.length) return [];
var plain = window.stripVocabProgressFromWords? window.stripVocabProgressFromWords(source): source;
var words = window.migrateVocabData? window.migrateVocabData(plain.map(function (w) { return Object.assign({}, w);})): plain;
return withProgress(bookId, words);
}
async function buildIndex() {
var books = usableBooks().slice().sort(function (a, b) {
return (b.id === (typeof currentTextbook === "string"? currentTextbook: "")) - (a.id === (typeof currentTextbook === "string"? currentTextbook: ""));
});
var lists = await Promise.all(books.map(function (b) { return wordsOf(b.id);}));
var byWord = new Map();
books.forEach(function (b, i) {
lists[i].forEach(function (w) {
var key = String(w.word || "").trim();
if (key &&!byWord.has(key)) byWord.set(key, { book: b.id, bookName: b.name || b.id, num: String(w.num), word: w});
});
});
indexCache = { byWord: byWord};
return indexCache;
}

// ---- 評価を単語帳へ反映（その単語の全ての意味に付ける） --------------------------------
function rateWord(entry, status) {
var w = entry.word;
if (!w) return;
var meanings = (w.meanings || []).map(function (m) {
var history = status === "none"? []: (Array.isArray(m.history)? m.history.slice(): []).concat([status]);
return Object.assign({}, m, { status: status, history: history.slice(-20)});
});
var combined = [];
meanings.forEach(function (m) { combined = combined.concat(m.history || []);});
var updated = Object.assign({}, w, { meanings: meanings, history: combined.slice(-20)});
updated.status = window.wordOverallStatus? window.wordOverallStatus(updated): status;
var wp = {
sig: window.buildWordSignature? window.buildWordSignature(w): String(w.num),
status: updated.status || "none",
history: updated.history,
note: String(w.note || ""),
sticky:!!w.sticky,
meanings: {}
};
meanings.forEach(function (m) { wp.meanings[m.id] = { status: m.status || "none", history: Array.isArray(m.history)? m.history.slice(-20): []};});
var bookKey = entry.book;
var progress = {};
try { progress = JSON.parse(localStorage.getItem(window.getVocabProgressStorageKey(bookKey)) || "{}") || {};} catch (e) {}
var partial = {};
partial[String(w.num)] = wp;
progress[String(w.num)] = wp;
var changedAt = Date.now();
if (window.LearningData) {
progress = window.LearningData.commit(bookKey, partial, w.num);
changedAt = Number(progress[String(w.num)] && progress[String(w.num)].editedAt) || changedAt;
}
try {
localStorage.setItem(window.getVocabProgressStorageKey(bookKey), JSON.stringify(progress));
localStorage.setItem(window.getVocabProgressStorageKey(bookKey) + "__ts", String(changedAt));
} catch (e) {}
window.__vocabProgressRevisionByBook = window.__vocabProgressRevisionByBook || {};
window.__vocabProgressRevisionByBook[bookKey] = (window.__vocabProgressRevisionByBook[bookKey] || 0) + 1;
if (window.markVocabProgressDirty) window.markVocabProgressDirty(bookKey, w.num);
if (status!== "none") {
if (window.recordRankedWord) { try { window.recordRankedWord(bookKey, w.num);} catch (e) {}}
if (window.StudyPoints) meanings.forEach(function (m) {
try { window.StudyPoints.reward("vocab", bookKey, String(w.num) + ":" + String(m.id), uid(), { word: w.word, bookName: entry.bookName});} catch (e) {}
});
}
entry.word = updated;
try {
if (bookKey === currentTextbook && Array.isArray(vocabList)) {
var live = vocabList.find(function (x) { return String(x.num) === String(w.num);});
if (live) {
live.meanings = updated.meanings; live.history = updated.history; live.status = updated.status;
if (typeof currentUserVocabProgress!== "undefined") currentUserVocabProgress = progress;
if (window.updateVocabCardUi) window.updateVocabCardUi(w.num);
}
}
} catch (e) {}
}

// ---- 画面 -----------------------------------------------------------------------------
function root() { return document.getElementById("studySheetRoot");}
function el(tag, cls, text) {
var e = document.createElement(tag);
if (cls) e.className = cls;
if (text!== undefined) e.textContent = text;
return e;
}
function icon(name, size) {
var i = document.createElement("i");
i.setAttribute("data-lucide", name);
i.setAttribute("size", String(size || 14));
return i;
}
function refreshIcons() { if (window.initLucide) window.initLucide();}
async function copyText(text, button) {
try { await navigator.clipboard.writeText(text); if (button) button.textContent = "コピーしました"; return true;}
catch (e) {
var fallback = document.createElement("textarea");
fallback.className = "library-prompt-fallback";
fallback.readOnly = true;
fallback.value = text;
if (button) { button.after(fallback); fallback.select(); button.textContent = "下の文を選択してコピーしてください";}
return false;
}
}

window.renderStudySheets = async function () {
var r = root();
if (!r) return;
var sheet = openSheetId? sheetById(openSheetId): null;
if (openSheetId &&!sheet) openSheetId = null;
var index = await buildIndex();
if (sheet) renderDetail(r, sheet, index);
else renderList(r, index);
refreshIcons();
};

function renderList(r, index) {
r.innerHTML = "";
var head = el("div", "sheet-head");
var btnPrompt = el("button", "sheet-btn");
btnPrompt.type = "button";
btnPrompt.append(icon("clipboard-copy"), document.createTextNode(" プロンプトをコピー"));
btnPrompt.onclick = function () { copyText(SHEET_PROMPT, btnPrompt);};
var btnNew = el("button", "sheet-btn sheet-btn-primary");
btnNew.type = "button";
btnNew.append(icon("clipboard-paste"), document.createTextNode(" 貼り付けて作成"));
btnNew.onclick = openCreateDialog;
head.append(btnPrompt, btnNew);
r.appendChild(head);
var list = loadSheets().slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0);});
if (!list.length) {
var empty = el("div", "sheet-empty");
empty.append(
el("p", "sheet-empty-title", "まだシートがありません"),
el("p", "sheet-empty-text", "プロンプトをコピーして、いつものAIに教材の写真を渡してください。返ってきた文を「貼り付けて作成」に貼ると、重要語が隠れたシートになります。")
);
r.appendChild(empty);
return;
}
list.forEach(function (s) {
var masks = masksOf(s.text);
var matched = 0, seen = {};
masks.forEach(function (w) { if (!seen[w]) { seen[w] = 1; if (index.byWord.has(w)) matched++;}});
var wrap = el("div", "sheet-row-wrap");
var row = el("button", "sheet-row");
row.type = "button";
var main = el("span", "sheet-row-main");
main.append(el("span", "sheet-row-title", s.title || "無題のシート"));
var meta = [];
if (s.createdAt) meta.push(new Date(s.createdAt).toLocaleDateString("ja-JP"));
meta.push("重要語 " + masks.length);
meta.push("単語帳に " + matched);
main.append(el("span", "sheet-row-meta", meta.join(" ・ ")));
row.append(main);
row.onclick = function () { openSheetId = s.id; selected = null; window.renderStudySheets();};
var del = el("button", "sheet-row-del");
del.type = "button";
del.append(icon("trash-2", 16));
del.title = "削除";
del.setAttribute("aria-label", "削除");
del.onclick = function () { confirmDelete(s);};
wrap.append(row, del);
r.appendChild(wrap);
});
}

function confirmDelete(sheet) {
var modal = window.openLibraryDialog(
"シートを削除",
'<p class="library-editor-hint">「' + escapeHtml(sheet.title || "無題のシート") + '」を削除します。元に戻せません。</p>' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-delete="ok">削除する</button></div>'
);
modal.querySelector('[data-sheet-delete="ok"]').onclick = function () {
sheetsCache = loadSheets().filter(function (s) { return s.id!== sheet.id;});
saveSheets();
if (openSheetId === sheet.id) openSheetId = null;
window.closeLibraryDialog();
window.renderStudySheets();
};
}

function openCreateDialog() {
var modal = window.openLibraryDialog(
"暗記シートを作成",
'<p class="library-editor-hint">AIの出力をそのまま貼り付けてください。タイトルは自動で入りますが、ここで変えられます。</p>' +
'<input type="text" class="sheet-input" data-sheet-field="title" placeholder="タイトル">' +
'<textarea class="sheet-textarea" data-sheet-field="body" rows="10" placeholder="タイトル：○○&#10;本文（重要語は「」で囲まれています）"></textarea>' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-create="ok">作成</button></div>'
);
var titleInput = modal.querySelector('[data-sheet-field="title"]');
var bodyInput = modal.querySelector('[data-sheet-field="body"]');
var error = modal.querySelector(".library-editor-error");
bodyInput.addEventListener("input", function () {
var parsed = parseInput(bodyInput.value);
if (parsed.title &&!titleInput.dataset.touched) titleInput.value = parsed.title;
});
titleInput.addEventListener("input", function () { titleInput.dataset.touched = "1";});
modal.querySelector('[data-sheet-create="ok"]').onclick = function () {
var parsed = parseInput(bodyInput.value);
if (!parsed.text) { error.textContent = "本文が空です。"; return;}
if (!parsed.masks.length) { error.textContent = "「」で囲まれた重要語が見つかりません。プロンプトの出力形式を確認してください。"; return;}
var now = new Date();
var sheet = {
id: "sheet_" + now.getTime().toString(36),
title: titleInput.value.trim() || parsed.title || now.toLocaleDateString("ja-JP") + "のシート",
text: parsed.text,
createdAt: now.getTime(),
open: []
};
loadSheets().push(sheet);
saveSheets();
openSheetId = sheet.id;
selected = null;
window.closeLibraryDialog();
window.renderStudySheets();
};
}

function renameDialog(sheet) {
var modal = window.openLibraryDialog(
"タイトルを変更",
'<input type="text" class="sheet-input" data-sheet-field="title" value="' + escapeHtml(sheet.title || "") + '">' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-rename="ok">変更</button></div>'
);
var input = modal.querySelector('[data-sheet-field="title"]');
modal.querySelector('[data-sheet-rename="ok"]').onclick = function () {
sheet.title = input.value.trim() || sheet.title;
saveSheets();
window.closeLibraryDialog();
window.renderStudySheets();
};
}

function overallClass(w) {
if (!w ||!w.meanings ||!w.meanings.length) return "st-none";
if (!w.meanings.some(function (m) { return m.history && m.history.length;})) return "st-none";
if (w.meanings.some(function (m) { return m.status === "bad";})) return "st-bad";
if (w.meanings.some(function (m) { return m.status === "so";})) return "st-so";
if (w.meanings.some(function (m) { return m.status === "ok";})) return "st-ok";
return "st-none";
}

function renderDetail(r, sheet, index) {
r.innerHTML = "";
var masks = masksOf(sheet.text);
var openSet = new Set(sheet.open || []);
// ヘッダー
var head = el("div", "sheet-detail-head");
var back = el("button", "sheet-btn");
back.type = "button";
back.append(icon("chevron-left"), document.createTextNode(" 一覧"));
back.onclick = function () { openSheetId = null; selected = null; window.renderStudySheets();};
var titleBtn = el("button", "sheet-title", sheet.title || "無題のシート");
titleBtn.type = "button";
titleBtn.title = "タイトルを変更";
titleBtn.onclick = function () { renameDialog(sheet);};
head.append(back, titleBtn);
r.appendChild(head);
// ツールバー
var bar = el("div", "sheet-toolbar");
var btnHide = el("button", "sheet-btn", "全部隠す");
btnHide.type = "button";
btnHide.onclick = function () { sheet.open = []; saveSheets(); window.renderStudySheets();};
var btnShow = el("button", "sheet-btn", "全部出す");
btnShow.type = "button";
btnShow.onclick = function () { sheet.open = masks.map(function (_, i) { return i;}); saveSheets(); window.renderStudySheets();};
var count = el("span", "sheet-count", openSet.size + " / " + masks.length + " 語を表示中");
bar.append(btnHide, btnShow, count);
r.appendChild(bar);
// 本文
var body = el("div", "sheet-body");
var occ = 0;
String(sheet.text).split(/\r?\n/).forEach(function (line) {
var lineEl = el("div", "sheet-line");
var last = 0, re = /「([^」]+)」/g, m;
var addText = function (t) { if (t) lineEl.appendChild(document.createTextNode(t));};
while ((m = re.exec(line))) {
addText(line.slice(last, m.index));
last = m.index + m[0].length;
var word = m[1].trim();
var idx = occ++;
var entry = index.byWord.get(word) || null;
var mask = el("button", "sheet-mask" + (openSet.has(idx)? " open": "") + (entry? " matched": ""));
mask.type = "button";
if (openSet.has(idx) && entry) mask.classList.add(overallClass(entry.word));
var inner = el("span", "sheet-mask-word", word);
mask.appendChild(inner);
(function (maskEl, occIdx, w, ent) {
maskEl.onclick = function () {
var s = sheetById(sheet.id);
if (!s) return;
var set = new Set(s.open || []);
if (!set.has(occIdx)) { set.add(occIdx); if (ent) selected = { word: w, entry: ent};}
else if (ent && !(selected && selected.word === w)) { selected = { word: w, entry: ent};}
else { set.delete(occIdx); if (selected && selected.word === w) selected = null;}
s.open = Array.from(set);
saveSheets();
window.renderStudySheets();
};
})(mask, idx, word, entry);
lineEl.appendChild(mask);
}
addText(line.slice(last));
if (!lineEl.childNodes.length) lineEl.appendChild(document.createTextNode("　"));
body.appendChild(lineEl);
});
r.appendChild(body);
// 評価バー
if (selected && selected.entry) {
var w = selected.entry.word;
var barEl = el("div", "sheet-ratebar");
var topRow = el("div", "sheet-rate-top");
var info = el("div", "sheet-rate-info");
info.append(el("span", "sheet-rate-word", selected.word), el("span", "sheet-rate-book", selected.entry.bookName));
var btns = el("div", "sheet-rate-btns");
[["ok", "⚪︎"], ["so", "△"], ["bad", "✕"]].forEach(function (pair) {
var b = el("button", "sheet-rate-btn rate-" + pair[0], pair[1]);
b.type = "button";
if (w && window.wordOverallStatus && window.wordOverallStatus(w) === pair[0]) b.classList.add("active");
b.onclick = function () { rateWord(selected.entry, pair[0]); window.renderStudySheets();};
btns.appendChild(b);
});
var clear = el("button", "sheet-rate-btn rate-clear", "消");
clear.type = "button";
clear.title = "評価を消す";
clear.onclick = function () { rateWord(selected.entry, "none"); window.renderStudySheets();};
var jump = el("button", "sheet-btn sheet-rate-jump", "単語帳で開く");
jump.type = "button";
jump.onclick = function () { openInBook(selected.entry);};
var close = el("button", "sheet-rate-close", "×");
close.type = "button";
close.onclick = function () { selected = null; window.renderStudySheets();};
btns.append(clear);
topRow.append(info, close);
var btnRow = el("div", "sheet-rate-row");
btnRow.append(btns, jump);
barEl.append(topRow, btnRow);
r.appendChild(barEl);
}
// 単語リスト
var seen = {}, ordered = [];
masks.forEach(function (w) { if (!seen[w]) { seen[w] = 1; ordered.push(w);}});
var matchedWords = ordered.filter(function (w) { return index.byWord.has(w);});
var missingWords = ordered.filter(function (w) { return!index.byWord.has(w);});
if (matchedWords.length) {
r.appendChild(el("h3", "sheet-sec-title", "単語帳にある語（" + matchedWords.length + "）"));
var chips = el("div", "sheet-chips");
matchedWords.forEach(function (w) {
var entry = index.byWord.get(w);
var chip = el("button", "sheet-chip " + overallClass(entry.word));
chip.type = "button";
chip.append(el("span", "sheet-chip-word", w), el("span", "sheet-chip-book", entry.bookName));
chip.onclick = function () {
selected = { word: w, entry: entry};
var s = sheetById(sheet.id);
if (s) {
var set = new Set(s.open || []);
masks.forEach(function (mw, i) { if (mw === w) set.add(i);});
s.open = Array.from(set);
saveSheets();
}
window.renderStudySheets();
};
chips.appendChild(chip);
});
r.appendChild(chips);
}
if (missingWords.length) {
r.appendChild(el("h3", "sheet-sec-title", "単語帳にない語（" + missingWords.length + "）"));
var mchips = el("div", "sheet-chips");
missingWords.forEach(function (w) { mchips.appendChild(el("span", "sheet-chip sheet-chip-missing", w));});
r.appendChild(mchips);
var copyBtn = el("button", "sheet-btn", "未登録の語をコピー");
copyBtn.type = "button";
copyBtn.onclick = function () { copyText(missingWords.join("\n"), copyBtn);};
var hint = el("p", "sheet-hint", "この一覧をAIに渡すと、この語だけの単語帳が作れます。単語帳ができると、次に開いたとき自動でリンクします。");
r.append(copyBtn, hint);
}
}

function openInBook(entry) {
var fallback = function () {
if (window.openWordPopoverFromVocab && entry.word) {
try { window.openWordPopoverFromVocab(null, entry.word, entry.word.word);} catch (e) {}
}
};
try {
if (window.switchTab) window.switchTab("vocab");
setTimeout(function () {
var clicked = false;
document.querySelectorAll(".vocab-library-book-entry").forEach(function (elm) {
if (!clicked && elm.textContent && elm.textContent.indexOf(entry.bookName) >= 0) {
var b = elm.querySelector("button") || elm;
b.click();
clicked = true;
}
});
setTimeout(function () {
var card = document.querySelector('[data-word-num="' + entry.num + '"]');
if (card) card.scrollIntoView({ block: "center"});
else if (!clicked) fallback();
}, clicked? 400: 60);
}, 80);
} catch (e) { fallback();}
}

function escapeHtml(s) {
return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

window.StudySheet = Object.freeze({
prompt: SHEET_PROMPT,
parse: parseInput,
list: loadSheets,
rate: rateWord
});
})();
