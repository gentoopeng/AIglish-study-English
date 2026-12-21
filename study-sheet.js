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
"本文のあとに空行を1つ入れて、最後に【選択肢】の欄を付ける（形は下のとおり）。",
"",
"【本文のルール】",
"・本文は要約せず、教材の文をそのまま、順番も変えずに書く。",
"・「」で囲むのは、太字や赤字の語に限らず、そのページ全体から見てテストで問われそうな用語・人物・出来事・制度などの語。1つの語に1つの「」。年号そのものは「」に入れない。",
"・教材が英語の場合は、助動詞、完了形、仮定法、関係詞、比較、熟語のキーになる語など、テストで問われそうな語を「」で囲む（the や is のような一般語は除く）。",
"・本文にもともとある引用のかぎ括弧は『』に変える（「」は重要語専用）。",
"・写真で読めない所は推測せず、その文ごと省く。",
"・複数ページある場合はページ順につなげ、タイトルは全体で1つにする。",
"",
"【選択肢】の形",
"【選択肢】",
"語 [種類] :: 似た語1 / 似た語2 / 似た語3 / 似た語4 / 似た語5",
"（種類は 人物・地名・出来事・法令・制度・作品・役職・団体・時代・用語・英語 のどれか1つ）",
"",
"【選択肢のルール】（テストの選択肢になります。質が大事です）",
"・「」で囲んだ語のすべてに、まちがいの選択肢を5つ付ける。語は「」を付けずに書く。",
"・まず正解の種類を決めて [ ] に書き、5つとも、その種類の語だけにする。人物なら人物、地名なら地名、出来事なら出来事、法令・制度なら法令・制度、作品なら作品、数や単位なら数や単位。種類のちがう語（人物の問題に作品名など）は入れない。",
"・できるだけ同じ時代・同じ分野・同じ単元のものにする（例：田沼意次 → 松平定信 / 水野忠邦 / 徳川吉宗 / 新井白石 / 柳沢吉保）。時代や分野がまったくちがう語は、見ただけで消せるので使わない。",
"・形もそろえる。字数・書き方（漢字・カタカナ・ひらがな・英語）・終わり方（〜の乱、〜の改革、〜条約、〜令、〜天皇 など）を正解に近づける。",
"・本文のその文の（　　）に入れたとき、まちがいになる語だけにする。別名・言いかえ・正解を含む語（正解が「鉄砲」なら「火縄銃」「鉄砲伝来」）は入れない。",
"・その語が本文で出てくる文の中に、すでに書かれている語は入れない（問題文にそのまま印刷されてしまい、答えにならなくなる）。",
"・そのページのほかの重要語は、同じ種類で紛らわしいときだけ使ってよい。5つ全部をページの語にしない。",
"・英語の場合は、同じ品詞・同じ文法の役割で、その文に形として入りうる語にする（助動詞なら can / could / must / should / would、前置詞なら in / on / at / for / with、時制なら has done / had done / did / was doing）。意味が反対なだけの語や、つづりが似ているだけの語は使わない。",
"・人物の問題には、必ず実在の人物名だけを並べる（出来事・制度・地名・作品・役職名は入れない）。",
"・書く前に5つを見直し、正解と種類がちがう語があれば、同じ種類の語に入れかえる。",
"・同じ語を2回書かない。5つそろわないときは、作らずに少なくてよい（でたらめな語で数を合わせない）。",
"",
"【選択肢の例】",
"【選択肢】",
"田沼意次 [人物] :: 松平定信 / 水野忠邦 / 徳川吉宗 / 新井白石 / 柳沢吉保",
"寛政の改革 [出来事] :: 享保の改革 / 天保の改革 / 正徳の治 / 安政の改革 / 文久の改革",
"could [英語] :: can / must / should / would / might"
].join("\n");

var uid = function () { return (typeof myId === "string" && myId)? myId: "GUEST-000";};
var storeKey = function () { return "aiglish_study_sheets_" + uid();};
var sheetsCache = null;
var openSheetId = null;
var browsing = false; // showing みんなの暗記シート
var folderView = null; // the folder open in the list (null: the top)
var followView = null; // a followed folder open in the list (10.251): its id
var followRead = {}; // followed folder id -> when it was last read again in this session
var browseNote = "";
var selected = null; // { word, entry}
var indexCache = null; // { byWord: Map, books: [...]}

var sheetsOwner = "";
function loadSheets() {
// (The list in memory belongs to one account: another account reads its own.)
if (sheetsCache && sheetsOwner === uid()) return sheetsCache;
sheetsOwner = uid();
try { sheetsCache = JSON.parse(localStorage.getItem(storeKey()) || "[]");} catch (e) { sheetsCache = [];}
if (!Array.isArray(sheetsCache)) sheetsCache = [];
return sheetsCache;
}
// 10.273: the list in memory is dropped when the device's copy is changed under it — a cloud backup restored
// (save-system.js calls StudySheetsApi.reload) or another tab. Before, a list read before a restore stayed in memory and
// the next save wrote it back over the restored sheets; with the list saved on every render in 10.271, players lost
// their sheets (and the empty list then went to the cloud backup).
// (the lost sheets are looked for again too: the list changed)
// (after a restore the lost sheets are looked for again too; not after another tab's save — that would read the cloud
// at every save there)
// (Read again in place: the sheet objects already held — the open sheet, a quiz's — are the same objects, now with the
// stored contents, so a rating or an edit made on them right after is not lost — Codex, PR #634.)
function reloadSheets(again) {
if (sheetsCache && sheetsOwner === uid()) {
var fresh = [];
try { fresh = JSON.parse(localStorage.getItem(storeKey()) || "[]"); } catch (e) { fresh = null; }
if (Array.isArray(fresh)) {
var old = {};
sheetsCache.forEach(function (x) { if (x && x.id) old[x.id] = x; });
var next = fresh.filter(function (x) { return x && typeof x === "object"; }).map(function (x) {
var held = old[x.id];
if (!held) return x;
Object.keys(held).forEach(function (k) { delete held[k]; });
return Object.assign(held, x);
});
sheetsCache.length = 0;
Array.prototype.push.apply(sheetsCache, next);
} else sheetsCache = null;
} else sheetsCache = null;
if (again !== false && typeof recover === "object" && recover && !recover.running) { recover.owner = ""; recover.items = null; recover.triedAt = 0; recover.closed = false; }
}
window.addEventListener("storage", function (e) { if (!e.key || e.key === storeKey()) { reloadSheets(false); if (root() && !quiz && window.renderStudySheets) window.renderStudySheets(); } });
// 10.277: a safety copy on this device. When a save would leave fewer sheets, or many fewer ○✕ marks, than what is stored,
// the stored list is kept first (aiglish_safety_sheets_<uid>, this device only, the last 3), and the sheet list offers
// to put it back (10.271 lost sheets and marks that could not be brought back).
function safetyKey() { return "aiglish_safety_sheets_" + uid(); }
function markCount(list) { var n = 0; (list || []).forEach(function (x) { if (x && x.marks && typeof x.marks === "object") n += Object.keys(x.marks).filter(function (w) { return markOf(x, w) !== "none"; }).length; }); return n; }
var deliberate = false; // (a sheet the player deletes: no safety copy for that)
function keepSafety(next) {
if (deliberate) return;
try {
var raw = localStorage.getItem(storeKey());
if (!raw) return;
var before = JSON.parse(raw);
if (!Array.isArray(before) || !before.length) return;
var marksBefore = markCount(before), marksAfter = markCount(next);
var fewerSheets = next.length < before.length,
fewerMarks = marksBefore - marksAfter >= 5 && marksAfter < marksBefore * 0.7;
if (!fewerSheets && !fewerMarks) return;
var copies = [];
try { copies = JSON.parse(localStorage.getItem(safetyKey()) || "[]"); } catch (e) {}
if (!Array.isArray(copies)) copies = [];
copies.unshift({ at: Date.now(), sheets: before.length, marks: marksBefore, raw: raw });
localStorage.setItem(safetyKey(), JSON.stringify(copies.slice(0, 3)));
} catch (e) {}
}
function safetyCopies() {
try { var c = JSON.parse(localStorage.getItem(safetyKey()) || "[]"); return Array.isArray(c) ? c.filter(function (x) { return x && typeof x.raw === "string" && Date.now() - (Number(x.at) || 0) < 14 * 86400000; }) : []; } catch (e) { return []; }
}
// What a safety copy would bring back: its sheets missing now, and its ○✕ on words that have none now (nothing now is
// replaced or removed).
function safetyGain(copy) {
var list = [];
try { list = JSON.parse(copy.raw); } catch (e) {}
if (!Array.isArray(list)) return { sheets: [], marks: 0, list: [] };
var cur = {}, sheets = [], marks = 0;
loadSheets().forEach(function (x) { cur[x.id] = x; });
list.forEach(function (c) {
if (!c || !c.id) return;
var now = cur[c.id];
if (!now) { sheets.push(c); return; }
Object.keys(c.marks || {}).forEach(function (w) { if (!oddKey(w) && markOf(c, w) !== "none" && markOf(now, w) === "none") marks++; });
});
return { sheets: sheets, marks: marks, list: list };
}
function safetyDialog(copy) {
var gain = safetyGain(copy), d = new Date(copy.at);
var when = (d.getMonth() + 1) + "/" + d.getDate() + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
var modal = window.openLibraryDialog(
"前の状態から戻す",
'<p class="library-editor-hint">' + when + ' の状態（シート ' + copy.sheets + ' 枚・○✕ ' + copy.marks + ' 個）から、いま無いシート ' + gain.sheets.length + ' 枚と、いま付いていない○✕ ' + gain.marks + ' 個を戻します。いまのシートや○✕は消えません。</p>' +
(gain.sheets.length ? '<p class="library-editor-hint">' + gain.sheets.slice(0, 8).map(function (x) { return escapeHtml(x.title || "無題のシート"); }).join("・") + (gain.sheets.length > 8 ? " ほか" : "") + '</p>' : "") +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-safety="ok"' + (gain.sheets.length || gain.marks ? "" : " disabled") + '>戻す</button></div>'
);
modal.querySelector('[data-sheet-safety="ok"]').onclick = function () {
var cur = loadSheets(), byId = {}, dead = deletedMap();
cur.forEach(function (x) { byId[x.id] = x; });
gain.list.forEach(function (c) {
if (!c || !c.id) return;
var now = byId[c.id];
if (!now) { cur.push(c); delete dead[c.id]; if (c.folder) addFolder(c.folder); return; }
Object.keys(c.marks || {}).forEach(function (w) {
if (oddKey(w) || markOf(c, w) === "none" || markOf(now, w) !== "none") return;
now.marks = now.marks || {};
now.marks[w] = c.marks[w];
});
});
try { localStorage.setItem(deletedKey(), JSON.stringify(dead)); } catch (e) {}
saveSheets();
if (window.queueBackgroundSave) window.queueBackgroundSave();
window.closeLibraryDialog();
if (window.showToast) window.showToast("前の状態から戻しました。", "success");
window.renderStudySheets();
};
}
function saveSheets(quiet) {
try { var next = loadSheets(); keepSafety(next); localStorage.setItem(storeKey(), JSON.stringify(next)); localStorage.setItem("aiglish_sheet_saved_at_" + uid(), String(Date.now())); if (!quiet && window.queueBackgroundSave) window.queueBackgroundSave(); }
catch (e) { if (window.showToast) window.showToast("保存できませんでした（容量不足の可能性があります）", "error");}
}
// 10.274: giving back sheets lost on this device. 10.271 could save an old list over the player's sheets (and the
// cloud backup took the empty list). What they shared with everyone, or in a shared folder, is still in the cloud: it is
// looked for once (per account, per session) and offered — never put back by itself, as a sheet the player deleted on
// purpose before 10.273 (no 削除 mark then) may be there too. What the player leaves out is not offered again.
var recover = { owner: "", items: null, running: false, closed: false, triedAt: 0 };
function deletedMap() { try { var m = JSON.parse(localStorage.getItem(deletedKey()) || "{}"); return m && typeof m === "object" && !Array.isArray(m) ? m : {}; } catch (e) { return {}; } }
function skipKey() { return "aiglish_sheet_recover_skip_" + uid(); }
function skipMap() { try { var m = JSON.parse(localStorage.getItem(skipKey()) || "{}"); return m && typeof m === "object" && !Array.isArray(m) ? m : {}; } catch (e) { return {}; } }
async function findLost() {
var S = window.StudySheetShare, F = window.StudySheetFollow;
if (recover.running || recover.owner === uid() || !S || !S.mineInCloud || !S.usable()) return false;
// (a lookup that could not be made is tried again at most once a minute, not at every render)
if (Date.now() - recover.triedAt < 60000) return false;
recover.triedAt = Date.now();
var owner = uid();
recover.running = true;
try {
var have = {}, dead = deletedMap(), skip = skipMap(), found = {};
loadSheets().forEach(function (x) { have[x.id] = true; });
var want = function (id) { return !have[id] && !dead[id] && !skip[id]; };
(await S.mineInCloud()).forEach(function (x) { if (want(x.sheetId)) found[x.sheetId] = { id: x.sheetId, title: x.title, text: x.text, choices: x.choices || {}, at: x.at || 0, folder: "" }; });
if (F && F.ownSheetsInCloud)
(await F.ownSheetsInCloud(want)).forEach(function (x) {
var prev = found[x.sheetId];
if (!prev || (x.at || 0) > prev.at) found[x.sheetId] = { id: x.sheetId, title: x.title, text: x.text, choices: x.choices || {}, at: x.at || 0, folder: x.folder || "" };
else prev.folder = x.folder || "";
});
if (uid() !== owner) return false;
recover.owner = owner;
recover.closed = false;
// (a sheet that came back meanwhile — a restore merged it — is not offered)
var now = {};
loadSheets().forEach(function (x) { now[x.id] = true; });
recover.items = Object.keys(found).filter(function (k) { return !now[k]; }).map(function (k) { return found[k]; });
return recover.items.length > 0;
} catch (e) {
return false; // (offline or a read failure: looked for again next time)
} finally {
recover.running = false;
}
}
function recoverDialog() {
var items = recover.items || [];
var rows = items.map(function (x, i) {
return '<label class="sheet-recover-row"><input type="checkbox" data-recover="' + i + '" checked> <span>' + escapeHtml(x.title || "無題のシート") + (x.folder ? '<small>（' + escapeHtml(x.folder) + '）</small>' : "") + '</span></label>';
}).join("");
var modal = window.openLibraryDialog(
"消えたシートを戻す",
'<p class="library-editor-hint">共有していたシートが ' + items.length + ' 枚、クラウドに残っていました。戻すシートを選んでください（自分で消したシートは、チェックを外してください）。○✕の記録は戻りません。</p>' +
'<div class="sheet-recover-list">' + rows + '</div>' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>あとで</button>' +
'<button type="button" class="library-editor-primary" data-sheet-recover="ok">選んだシートを戻す</button></div>'
);
modal.querySelector('[data-sheet-recover="ok"]').onclick = function () {
var owner = recover.owner;
if (uid() !== owner) { window.closeLibraryDialog(); return; }
var picked = [], skip = skipMap();
modal.querySelectorAll("[data-recover]").forEach(function (box) {
var x = items[Number(box.dataset.recover)];
if (!x) return;
if (box.checked) picked.push(x);
else skip[x.id] = Date.now();
});
try { localStorage.setItem(skipKey(), JSON.stringify(skip)); } catch (e) {}
var list = loadSheets(), back = 0;
picked.forEach(function (x) {
if (list.some(function (s) { return s.id === x.id; }) || deletedMap()[x.id]) return;
list.push({ id: x.id, title: x.title || "無題のシート", text: x.text, choices: x.choices || {}, createdAt: x.at || Date.now(), updatedAt: x.at || Date.now(), open: [], folder: x.folder || "" });
if (x.folder) addFolder(x.folder);
back++;
});
saveSheets();
var stored = 0;
try { stored = JSON.parse(localStorage.getItem(storeKey()) || "[]").length; } catch (e) {}
recover.items = [];
window.closeLibraryDialog();
if (window.queueBackgroundSave) window.queueBackgroundSave();
if (window.showToast) window.showToast(stored >= list.length ? back + "枚のシートを戻しました。" : "保存できませんでした（容量不足の可能性があります）。", stored >= list.length ? "success" : "error");
window.renderStudySheets();
};
modal.querySelector("[data-library-close]").addEventListener("click", function () { recover.closed = true; window.renderStudySheets(); });
}
// (10.273) Deleted sheets whose sharing could not be stopped yet: tried again when the list is shown.
function unshareKey() { return "aiglish_sheet_unshare_pending_" + uid(); }
function pendingUnshare(id, add) {
var list = [];
try { list = JSON.parse(localStorage.getItem(unshareKey()) || "[]"); } catch (e) {}
if (!Array.isArray(list)) list = [];
// (only read when there is nothing to change: nothing is written for nothing — Codex, PR #636)
if (id == null) return list;
list = list.filter(function (x) { return x !== id; });
if (add) list.push(id);
try { localStorage.setItem(unshareKey(), JSON.stringify(list)); } catch (e) {}
return list;
}
var unsharing = false;
function retryUnshares() {
var S = window.StudySheetShare;
if (unsharing || !S || !S.usable()) return;
var list = pendingUnshare(null, false);
if (!list.length) return;
unsharing = true;
Promise.all(list.map(function (id) {
if (!S.isShared(id)) { pendingUnshare(id, false); return null; }
return S.unshare(id).then(function () { pendingUnshare(id, false); }, function () {});
})).then(function () { unsharing = false; });
}
// 10.273: the sheets this account deleted ({ id: when }), so that a copy of the list from before (a backup, another
// device) does not bring them back when the two are merged (save-system.js, StudySheetMerge).
function deletedKey() { return "aiglish_sheet_deleted_" + uid(); }
function markDeleted(id) {
try {
var map = JSON.parse(localStorage.getItem(deletedKey()) || "{}");
if (!map || typeof map !== "object" || Array.isArray(map)) map = {};
map[id] = Date.now();
localStorage.setItem(deletedKey(), JSON.stringify(map));
} catch (e) {}
}
// Writes a changed sheet back (one of this account's own; a followed folder's sheet keeps its state elsewhere).
function persist(sheet) { if (sheet && sheet.remote && window.StudySheetFollow) window.StudySheetFollow.saveState(sheet); else saveSheets(); }
function sheetById(id) {
// A followed folder's sheet (10.251): "f:<folder>:<sheet>", from the copy on this device.
if (/^f:/.test(String(id || ""))) return window.StudySheetFollow ? window.StudySheetFollow.byId(id) : null;
return loadSheets().find(function (s) { return s.id === id;}) || null;
}
// (10.261) The name shown with something shared: one's own is one's name now, not the one when it was shared.
function ownerName(item) { return (window.SelfIdentity && window.SelfIdentity.name(item.by, item.name)) || item.name || "名前なし"; }
window.StudySheetsApi = { list: function () { return loadSheets(); }, reload: reloadSheets,
battleQuestions: function (id) { return battleQuestions(sheetById(id)); },
// (10.345) The wrong choices of the sheet's テスト for one asked word (made only for the questions a battle uses). index:
// battleIndex()'s, loaded once per battle; null when it could not be.
battleIndex: function () {
var timer;
return Promise.race([buildIndex(), new Promise(function (resolve) { timer = setTimeout(function () { resolve(null); }, 3000); })])
.then(function (index) { clearTimeout(timer); return index || null; }, function () { clearTimeout(timer); return null; });
},
battleAlts: function (id, word, count, index) {
var sheet = sheetById(id);
if (!sheet || masksOf(sheet.text).indexOf(word) < 0) return [];
var allWords = [], seen = {};
masksOf(sheet.text).forEach(function (w) { if (!seen[w]) { seen[w] = 1; allWords.push(w); } });
var keep = preferBook, out = [];
preferBook = sheet.book || "";
try {
var entry = index ? lookupWord(index, word) : null;
out = buildOptions(sheet, index || { byWord: new Map() }, word, entry, count, allWords).filter(function (o) { return o !== word; }).map(String).slice(0, 5);
} catch (e) { out = []; }
preferBook = keep;
return out;
},
// (10.343) The sheets to choose from for a 単語バトル, by folder: one's own folders (未分類 last) and the folders one follows.
// Each sheet: its id, title and number of hidden words; only sheets with a hidden word.
battleSources: function () {
var count = function (x) { var seen = {}; masksOf(x.text).forEach(function (w) { seen[w] = 1; }); return Object.keys(seen).length; };
var item = function (x) { return { id: x.id, title: x.title || "無題のシート", count: count(x) }; };
var own = loadSheets().filter(function (x) { return x && x.id && count(x); });
var out = [];
sheetFolders().forEach(function (name) {
var list = own.filter(function (x) { return folderOf(x) === name; }).map(item);
if (list.length) out.push({ key: "own:" + name, name: name, sheets: list });
});
var loose = own.filter(function (x) { return !folderOf(x) || sheetFolders().indexOf(folderOf(x)) < 0; }).map(item);
if (loose.length) out.push({ key: "own:", name: "未分類", sheets: loose });
var FF = window.StudySheetFollow;
(FF ? FF.follows() : []).forEach(function (f) {
var c = FF.cached(f.fid) || { sheets: [] };
var list = (c.sheets || []).filter(function (x) { return x && x.id && count(x); }).map(item);
if (list.length) out.push({ key: "follow:" + f.fid, name: c.title || "フォロー中のフォルダ", follow: true, sheets: list });
});
return out;
},
// (10.341) An answer in a 単語バトル on one's own sheet: like a battle on a word book, it only lowers a ⚪︎ (a wrong answer)
// and 「わからない」 is ✕. Not one's sheet, or the word no longer in it: nothing.
battleMark: function (id, word, right, skipped) {
var sheet = sheetById(id);
if (!sheet || masksOf(sheet.text).indexOf(word) < 0) return false;
if (skipped) setMark(sheet, word, "bad", true);
else if (!right && markOf(sheet, word) === "ok") setMark(sheet, word, "bad", true);
else return false;
persist(sheet);
return true;
},
// A new sheet from text (10.259: a note turned into a sheet); it is opened. Returns its id, or null.
create: function (title, text, opts) {
var parsed = parseInput(String(text || ""));
if (!parsed.text || !parsed.masks.length) return null;
var fromBook = opts && typeof opts.book === "string" ? opts.book : "";
// (10.343: never the id of another sheet, even when two are made in the same millisecond)
var newId = "sheet_" + Date.now().toString(36), n = 0;
while (loadSheets().some(function (x) { return x.id === newId + (n ? "_" + n : ""); })) n++;
var sheet = { id: newId + (n ? "_" + n : ""), title: String(title || parsed.title || "無題のシート").slice(0, 80), text: parsed.text, choices: parsed.choices || {}, kinds: parsed.kinds || {}, createdAt: Date.now(), open: [], folder: "" };
if (fromBook) sheet.book = fromBook;
if (opts && opts.reveal === "row") sheet.reveal = "row";
loadSheets().push(sheet);
saveSheets();
openSheetId = sheet.id; selected = null; quiz = null; browsing = false; folderView = null; followView = null;
return sheet.id;
} };
// Tells a shared folder (10.251) about a change the player made in it.
function folderChanged(folder, change) { if (folder && window.StudySheetFollow) window.StudySheetFollow.changed(folder, change); }
function putChange(sheet) { var c = { put: {} }; c.put[sheet.id] = Number(sheet.updatedAt) || Number(sheet.createdAt) || 0; return c; }
// (10.335) Which lines are rows of a table: lines with "｜", two or more in a row.
function tableLines(lines) {
var row = lines.map(function (l) { return String(l).indexOf("｜") >= 0; });
return row.map(function (r, i) { return r && (row[i - 1] || row[i + 1]); });
}
// (10.335) The column of each hidden word in a table ("first line of the table:column"), by its first place.
function maskColumns(text) {
var lines = String(text || "").split(/\r?\n/), tbl = tableLines(lines), out = {}, start = 0;
lines.forEach(function (line, li) {
if (!tbl[li]) return;
if (!tbl[li - 1]) start = li;
line.split("｜").forEach(function (cell, ci) {
var re = /「([^」]+)」/g, m;
while ((m = re.exec(cell))) { var w = m[1].trim(); if (w && !Object.prototype.hasOwnProperty.call(out, w)) out[w] = start + ":" + ci; }
});
});
return out;
}
// (10.338) The column kept in view in a sheet's tables: sheet.pin (-1: none), the first one when not chosen.
function pinColumnOf(sheet) { var n = Number(sheet && sheet.pin); return sheet && sheet.pin !== undefined && isFinite(n) ? n : 0; }
// The names of the columns of a sheet's first table: its heading row, or 1列目, 2列目… when it has none.
function tableHeads(text) {
var lines = String(text || "").split(/\r?\n/), tbl = tableLines(lines);
var li = tbl.indexOf(true);
if (li < 0) return [];
var cells = lines[li].split("｜");
var head = !/「[^」]+」/.test(lines[li]);
return cells.map(function (c, i) { c = c.trim(); return head && c ? c : (i + 1) + "列目"; });
}
function rowTextOf(lines, tbl, li) {
var s0 = li; while (s0 > 0 && tbl[s0 - 1]) s0--;
var head = s0 < li && !/「[^」]+」/.test(lines[s0]) ? lines[s0].split("｜") : null;
return lines[li].split("｜").map(function (c, i) { c = c.trim(); return c && head && head[i] && head[i].trim() ? head[i].trim() + "：" + c : c; }).filter(Boolean).join(" ／ ");
}
// (10.341) A sheet's hidden words as 単語バトル questions: the line with the word blanked (as in its テスト), the word as
// the answer, and a group so the wrong choices are words of the same sort (the same column of a table; else 人物 with
// 人物, 出来事 with 出来事…; else English with English, numbers with numbers). status: the sheet's own ⚪︎△✕.
function battleQuestions(sheet) {
if (!sheet) return [];
var lines = String(sheet.text).split(/\r?\n/), tbl = tableLines(lines), cols = maskColumns(sheet.text);
var tags = sheet.kinds && typeof sheet.kinds === "object" ? sheet.kinds : {};
var seen = {}, out = [];
masksOf(sheet.text).forEach(function (w) {
if (seen[w] || oddKey(w)) return;
seen[w] = 1;
var li = lines.findIndex(function (l) { return l.indexOf("「" + w + "」") >= 0; });
if (li < 0) return;
var line = tbl[li] ? rowTextOf(lines, tbl, li) : lines[li];
var context = quizContext(line, w, li > 0 && !tbl[li] ? lines[li - 1] : "");
if (!context || context.indexOf("（") < 0) return;
var tag = Object.prototype.hasOwnProperty.call(tags, w) && typeof tags[w] === "string" ? tags[w] : "";
var kind = cols[w] ? "col" + cols[w] : kindOf(w, line, tag) || (/^[A-Za-z]/.test(w) ? "en" : /^[0-9０-９]/.test(w) ? "num" : "ja");
out.push({ prompt: context, answer: w, group: String(kind).slice(0, 40), status: markOf(sheet, w) });
});
return out;
}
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
// 【選択肢】セクションを分離する（本文には残さない）
var choices = {}, kinds = {};
var bodyLines = [], inChoices = false;
text.split(/\r?\n/).forEach(function (line) {
var t = line.trim();
if (!inChoices && /^【?選択肢】?$/.test(t)) { inChoices = true; return;}
if (inChoices) {
var m = t.match(/^(.+?)\s*(?:::|：：|::|：|:)\s*(.+)$/);
if (m) {
var left = m[1].replace(/^[・\-*\s]+/, "").replace(/「|」/g, "").trim();
// "語 [種類]" (10.251): the kind the AI gave the word, used to keep the app's own choices of the same kind.
var tag = left.match(/^(.+?)\s*[\[［【(（]\s*([^\]］】)）]{1,8})\s*[\]］】)）]$/);
var word = tag ? tag[1].trim() : left;
if (tag && KIND_TAGS[tag[2].trim()] && word) kinds[word] = KIND_TAGS[tag[2].trim()];
var list = m[2].split(/\s*[/／]\s*/).map(function (s) { return s.trim();}).filter(function (s) { return s && s!== word;});
if (word && list.length) choices[word] = Array.from(new Set(list)).slice(0, 8);
}
return;
}
bodyLines.push(line);
});
text = bodyLines.join("\n").trim();
return { title: title, text: text, masks: masksOf(text), choices: choices, kinds: kinds};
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
var byLower = new Map();
var byStem = new Map();
var perBook = {};
books.forEach(function (b, i) {
// (10.333) Each book's own words too: a sheet made from one book (ノート → 単語帳の単語で暗記シート) links to that book first.
var own = perBook[b.id] = { byWord: new Map(), byLower: new Map(), byStem: new Map() };
lists[i].forEach(function (w) {
var key = String(w.word || "").trim();
if (!key) return;
var entry = { book: b.id, bookName: b.name || b.id, num: String(w.num), word: w};
if (!own.byWord.has(key)) own.byWord.set(key, entry);
if (/[A-Za-z]/.test(key)) { var ownLower = key.toLowerCase(); if (!own.byLower.has(ownLower)) own.byLower.set(ownLower, entry); var ownStem = window.stemWord ? window.stemWord(ownLower) : ""; if (ownStem && ownStem.length >= 3 && !own.byStem.has(ownStem)) own.byStem.set(ownStem, entry); }
if (!byWord.has(key)) byWord.set(key, entry);
if (/[A-Za-z]/.test(key)) {
var lower = key.toLowerCase();
if (!byLower.has(lower)) byLower.set(lower, entry);
var stem = window.stemWord? window.stemWord(lower): "";
if (stem && stem.length >= 3 &&!byStem.has(stem)) byStem.set(stem, entry);
}
});
});
indexCache = { byWord: byWord, byLower: byLower, byStem: byStem, books: perBook};
return indexCache;
}
// テキスト中の語 → 単語帳の項目。英語は小文字化・語幹・活用形の順に原形を探す。
var preferBook = ""; // (10.333) the book of the sheet on screen, looked in first
function lookupWord(index, word) {
if (preferBook && index && index.books && index.books[preferBook]) { var first = lookupWord(index.books[preferBook], word); if (first) return first; }
if (!index ||!word) return null;
if (index.byWord.has(word)) return index.byWord.get(word);
if (!/[A-Za-z]/.test(word)) return null;
var w = word.toLowerCase();
if (index.byLower.has(w)) return index.byLower.get(w);
var stem = window.stemWord? window.stemWord(w): "";
if (stem && index.byStem.has(stem)) return index.byStem.get(stem);
var forms = [];
if (/ies$/.test(w)) forms.push(w.slice(0, -3) + "y");
if (/ied$/.test(w)) forms.push(w.slice(0, -3) + "y");
if (/es$/.test(w)) forms.push(w.slice(0, -2));
if (/s$/.test(w)) forms.push(w.slice(0, -1));
if (/ed$/.test(w)) forms.push(w.slice(0, -1), w.slice(0, -2));
if (/ing$/.test(w)) forms.push(w.slice(0, -3), w.slice(0, -3) + "e");
if (/([bcdfgklmnprstvz])\1(ed|ing)$/.test(w)) forms.push(w.replace(/([bcdfgklmnprstvz])\1(ed|ing)$/, "$1"));
for (var i = 0; i < forms.length; i++) if (forms[i].length >= 2 && index.byLower.has(forms[i])) return index.byLower.get(forms[i]);
return null;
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
if (quiz && (!sheet || quiz.sheetId!== sheet.id)) quiz = null;
if (sheet && quiz) renderQuiz(r, sheet, index);
else if (sheet) renderDetail(r, sheet, index);
else if (browsing) renderShared(r);
else if (followView) renderFollowed(r, index);
else renderList(r, index);
refreshIcons();
// (10.271) Copies of shared sheets follow their originals: the one open now, or a few from the list.
retryUnshares();
// (10.274) Looked for once per account and session, from the list: sheets lost on this device that are in the cloud.
if (!sheet && !browsing && !followView && recover.owner !== uid()) findLost().then(function (any) { if (any && root() && !openSheetId && !browsing && !followView) window.renderStudySheets(); });
if (!quiz) {
var follow = sheet ? (sheet.from ? syncCopies([sheet], 2 * 60000, 1) : null) : !browsing && !followView ? syncCopies(loadSheets().slice(), 60 * 60000, 5) : null;
if (follow) follow.then(function (changed) { if (changed && !quiz && root()) window.renderStudySheets(); });
}
};

function renderList(r, index) {
r.innerHTML = "";
practicedOpen = ""; // (10.325) the next opening of a sheet counts again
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
// みんなの暗記シート (10.247): sheets other players shared, to add to one's own.
if (window.StudySheetShare) {
var btnShared = el("button", "sheet-btn sheet-btn-shared");
btnShared.type = "button";
btnShared.append(icon("users"), document.createTextNode(" みんなの暗記シート"));
btnShared.onclick = function () { browsing = true; window.renderStudySheets(); };
r.appendChild(btnShared);
}
// (10.277) A safety copy that would bring something back: a small way to it.
var copy = safetyCopies()[0];
if (copy) {
var gainNow = safetyGain(copy);
if (gainNow.sheets.length || gainNow.marks) {
var safe = el("button", "sheet-btn sheet-safety-btn", "前の状態から戻す（シート " + gainNow.sheets.length + " 枚・○✕ " + gainNow.marks + " 個）");
safe.type = "button";
safe.onclick = function () { safetyDialog(copy); };
r.appendChild(safe);
}
}
// (10.274) Sheets lost on this device that are still in the cloud: offered.
if (recover.owner === uid() && recover.items && recover.items.length && !recover.closed) {
var lost = el("div", "sheet-recover-banner");
lost.append(el("span", "", "共有していたシートが " + recover.items.length + " 枚見つかりました。消えてしまったシートを戻せます。"));
var see = el("button", "sheet-btn sheet-btn-primary", "確認する");
see.type = "button";
see.onclick = recoverDialog;
lost.append(see);
r.appendChild(lost);
}
var all = sortSheets(loadSheets());
var FF = window.StudySheetFollow;
var followed = FF ? FF.follows() : [];
if (!all.length && !followed.length) {
var empty = el("div", "sheet-empty");
empty.append(
el("p", "sheet-empty-title", "まだシートがありません"),
el("p", "sheet-empty-text", "プロンプトをコピーして、いつものAIに教材の写真を渡してください。返ってきた文を「貼り付けて作成」に貼ると、重要語が隠れたシートになります。")
);
r.appendChild(empty);
return;
}
// Folders (10.250), like the bookshelf's: the top shows the folders, then the sheets in none (未分類).
if (folderView !== null && sheetFolders().indexOf(folderView) < 0) folderView = null;
if (folderView === null) {
var bar = el("div", "sheet-folder-bar");
var add = el("button", "sheet-btn");
add.type = "button";
add.append(icon("folder-plus"), document.createTextNode(" フォルダを作る"));
add.onclick = function () { folderNameDialog("新しいフォルダ", "", function (name) { addFolder(name); folderView = name; window.renderStudySheets(); }); };
bar.append(add);
r.appendChild(bar);
sheetFolders().forEach(function (name) {
var inside = all.filter(function (x) { return folderOf(x) === name; }), n = inside.length;
var fg = sumGauges(inside.map(gaugeOf));
var row = el("button", "sheet-row sheet-folder-row");
row.type = "button";
row.dataset.folder = name;
var main = el("span", "sheet-row-main");
main.append(el("span", "sheet-row-title", "📁 " + name), el("span", "sheet-row-meta", [n + "枚", gaugeText(fg), FF && FF.fidOf(name) ? "共有中" : ""].filter(Boolean).join(" ・ ")));
if (fg.total) main.append(gaugeBar(fg));
row.append(main);
row.onclick = function () { folderView = name; window.renderStudySheets(); };
r.appendChild(row);
});
// Folders followed from みんなの暗記シート (10.251): someone else's, kept up to date.
followed.forEach(function (f) {
var c = FF.cached(f.fid);
var fg = sumGauges(c.sheets.map(gaugeOf));
var row = el("button", "sheet-row sheet-folder-row sheet-follow-row");
row.type = "button";
row.dataset.follow = f.fid;
var main = el("span", "sheet-row-main");
main.append(el("span", "sheet-row-title", "📂 " + c.title), el("span", "sheet-row-meta", [(c.name || "名前なし") + " さん", c.sheets.length + "枚", gaugeText(fg), c.ended ? "共有終了" : "フォロー中"].filter(Boolean).join(" ・ ")));
if (fg.total) main.append(gaugeBar(fg));
row.append(main);
row.onclick = function () { followView = f.fid; window.renderStudySheets(); };
r.appendChild(row);
});
} else {
var fhead = el("div", "sheet-detail-head");
var up = el("button", "sheet-btn");
up.type = "button";
up.append(icon("chevron-left"), document.createTextNode(" すべて"));
up.onclick = function () { folderView = null; window.renderStudySheets(); };
var manage = el("button", "sheet-btn");
manage.type = "button";
manage.append(icon("more-horizontal"));
manage.setAttribute("aria-label", "フォルダの管理");
manage.onclick = function () { folderActions(folderView); };
fhead.append(up, el("span", "sheet-title", "📁 " + folderView));
// Share the whole folder (10.251): the sheets put in it later reach the followers too.
if (FF) {
var on = !!FF.fidOf(folderView);
var fshare = el("button", "sheet-btn sheet-folder-share" + (on ? " is-shared" : ""));
fshare.type = "button";
fshare.append(icon(on ? "check" : "share-2"), document.createTextNode(on ? " 共有中" : " 共有"));
fshare.onclick = function () { folderShareDialog(folderView); };
fhead.append(fshare);
}
fhead.append(manage);
r.appendChild(fhead);
}
var list = all.filter(function (x) { return folderOf(x) === (folderView || ""); });
if (!list.length) r.appendChild(el("p", "sheet-hint", folderView === null ? "フォルダに入っていないシートはありません。" : "このフォルダは空です。シートの「フォルダ」ボタンから入れられます。"));
// 並び替え (10.258): the sheets of this list move up and down; their order is kept.
if (list.length >= 2) {
var sortBar = el("div", "sheet-sort-bar");
var sortBtn = el("button", "sheet-btn sheet-sort-toggle" + (reordering ? " is-on" : ""));
sortBtn.type = "button";
sortBtn.append(icon(reordering ? "check" : "arrow-up-down"), document.createTextNode(reordering ? " 並び替えを終わる" : " 並び替え"));
sortBtn.setAttribute("aria-pressed", String(reordering));
sortBtn.onclick = function () { reordering = !reordering; window.renderStudySheets(); };
sortBar.append(sortBtn);
r.appendChild(sortBar);
}
list.forEach(function (s, i) {
var wrap = el("div", "sheet-row-wrap");
var row = sheetRow(s, index);
if (reordering) {
row.onclick = null;
row.disabled = true;
var up = el("button", "sheet-row-del sheet-row-up");
up.type = "button";
up.append(icon("arrow-up", 16));
up.setAttribute("aria-label", (s.title || "無題のシート") + "を上へ");
up.disabled = i === 0;
up.onclick = function () { moveInList(list, i, -1); };
var down = el("button", "sheet-row-del sheet-row-down");
down.type = "button";
down.append(icon("arrow-down", 16));
down.setAttribute("aria-label", (s.title || "無題のシート") + "を下へ");
down.disabled = i === list.length - 1;
down.onclick = function () { moveInList(list, i, 1); };
wrap.classList.add("is-sorting");
wrap.append(row, up, down);
r.appendChild(wrap);
return;
}
var move = el("button", "sheet-row-del sheet-row-move");
move.type = "button";
move.append(icon("folder-input", 16));
move.title = "フォルダに入れる";
move.setAttribute("aria-label", (s.title || "無題のシート") + "をフォルダに入れる");
move.onclick = function () { moveDialog(s); };
var del = el("button", "sheet-row-del");
del.type = "button";
del.append(icon("trash-2", 16));
del.title = "削除";
del.setAttribute("aria-label", "削除");
del.onclick = function () { confirmDelete(s);};
wrap.append(row, move, del);
r.appendChild(wrap);
});
}
// The order of the sheets (10.258): the ones moved by 並び替え keep their place (`pos`, small first); a sheet never
// moved (a new one) comes first, newest first.
var reordering = false;
function sortSheets(list) {
return list.slice().sort(function (a, b) {
var pa = typeof a.pos === "number", pb = typeof b.pos === "number";
if (pa !== pb) return pa ? 1 : -1;
if (pa) return a.pos - b.pos;
return (b.createdAt || 0) - (a.createdAt || 0);
});
}
function moveInList(list, i, step) {
var j = i + step;
if (j < 0 || j >= list.length) return;
var order = list.slice();
var t = order[i]; order[i] = order[j]; order[j] = t;
order.forEach(function (x, k) { x.pos = k; });
saveSheets();
window.renderStudySheets();
}
// A sheet as text again, for editing: the body, then its choices as 【選択肢】 lines (with the kind when known).
var KIND_NAMES = { person: "人物", place: "地名", event: "出来事", law: "法令・制度", work: "作品", office: "役職", org: "団体", period: "時代", term: "用語", en: "英語" };
function sheetAsText(sheet) {
var out = String(sheet.text || "");
var choices = sheet.choices && typeof sheet.choices === "object" ? sheet.choices : {}, kinds = sheet.kinds && typeof sheet.kinds === "object" ? sheet.kinds : {};
var words = Object.keys(choices).filter(function (w) { return !oddKey(w) && Array.isArray(choices[w]) && choices[w].length; });
if (words.length) out += "\n\n【選択肢】\n" + words.map(function (w) { var k = Object.prototype.hasOwnProperty.call(kinds, w) && KIND_NAMES[kinds[w]]; return w + (k ? " [" + k + "]" : "") + " :: " + choices[w].join(" / "); }).join("\n");
return out;
}
// 編集 (10.258): the title, the text and the choices of one's own sheet. The ⚪︎△✕ of words still in it stay; the words
// shown are hidden again (their places may have moved); a test stopped half way starts over (the text changed).
function editDialog(sheet) {
var modal = window.openLibraryDialog(
"シートを編集",
'<input type="text" class="sheet-input" data-sheet-field="title" maxlength="80" placeholder="タイトル" value="' + escapeHtml(sheet.title || "") + '">' +
'<textarea class="sheet-textarea" data-sheet-field="body" rows="12"></textarea>' +
'<p class="library-editor-hint">重要語は「」で囲みます。最後の【選択肢】の行（語 :: まちがい1 / まちがい2）はテストの選択肢です。</p>' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-edit="ok">保存</button></div>'
);
var titleInput = modal.querySelector('[data-sheet-field="title"]'), bodyInput = modal.querySelector('[data-sheet-field="body"]'), error = modal.querySelector(".library-editor-error");
bodyInput.value = sheetAsText(sheet);
modal.querySelector('[data-sheet-edit="ok"]').onclick = function () {
var parsed = parseInput(bodyInput.value);
if (!parsed.text) { error.textContent = "本文が空です。"; return; }
if (!parsed.masks.length) { error.textContent = "「」で囲まれた重要語がありません。"; return; }
var changed = parsed.text !== sheet.text;
sheet.title = titleInput.value.trim() || parsed.title || sheet.title || "無題のシート";
sheet.text = parsed.text;
sheet.choices = parsed.choices || {};
sheet.kinds = parsed.kinds || {};
if (changed) {
sheet.open = [];
var keep = {}, words = masksOf(parsed.text);
// (10.304) A word no longer in the text keeps a "none" mark, so a cloud backup's older mark of it is not merged back.
Object.keys(sheet.marks || {}).forEach(function (w) { if (!oddKey(w)) keep[w] = words.indexOf(w) >= 0 ? sheet.marks[w] : { s: "none", at: Date.now() }; });
sheet.marks = keep;
}
sheet.updatedAt = Date.now();
// (10.271) A copy of someone's shared sheet that is edited here is the player's own now: it no longer follows the original.
if (sheet.from) sheet.from.local = true;
saveSheets();
folderChanged(folderOf(sheet), putChange(sheet));
selected = null;
window.closeLibraryDialog();
var republish = republishShared(sheet);
if (window.showToast) window.showToast(republish ? "保存しました。みんなの暗記シートにも反映します。" : "保存しました。", "success");
window.renderStudySheets();
};
}
// A sheet in a list: its title, date, hidden words, words in the word books, and its gauge.
function sheetRow(s, index) {
var masks = masksOf(s.text);
var matched = 0, seen = {};
masks.forEach(function (w) { if (!seen[w]) { seen[w] = 1; if (lookupWord(index, w)) matched++;}});
var row = el("button", "sheet-row");
row.type = "button";
var main = el("span", "sheet-row-main");
main.append(el("span", "sheet-row-title", s.title || "無題のシート"));
var meta = [];
if (s.createdAt) meta.push(new Date(s.createdAt).toLocaleDateString("ja-JP"));
meta.push("重要語 " + masks.length);
meta.push("単語帳に " + matched);
var g = gaugeOf(s);
if (g.total) meta.push(gaugeText(g));
main.append(el("span", "sheet-row-meta", meta.join(" ・ ")));
if (g.total) main.append(gaugeBar(g));
row.append(main);
// (10.325) The times worked on, at a glance on the right; the last time under it.
var tries = triesOf(s.id), side = el("span", "sheet-row-tries" + (tries.n ? "" : " is-zero"));
side.append(el("b", "", String(tries.n)), el("small", "", "回"));
if (tries.last) side.append(el("span", "sheet-row-last", "前回 " + new Date(tries.last).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })));
side.setAttribute("aria-label", "取り組み " + tries.n + " 回" + (tries.last ? "、前回 " + new Date(tries.last).toLocaleDateString("ja-JP") : ""));
row.append(side);
row.onclick = function () { openSheetId = s.id; selected = null; window.renderStudySheets();};
return row;
}

// ---- Folder sharing (10.251) ----
function folderShareDialog(name) {
var FF = window.StudySheetFollow;
if (!FF.usable()) { if (window.showToast) window.showToast("共有はログインしたアカウントで、通信できるときに使えます。", "error"); return; }
var on = !!FF.fidOf(name);
var n = loadSheets().filter(function (x) { return folderOf(x) === name; }).length;
var modal = window.openLibraryDialog(
on ? "共有中のフォルダ" : "フォルダを共有",
'<p class="library-editor-hint">' + (on
? "「" + escapeHtml(name) + "」は共有中です。このフォルダに入れたシートや直した内容は、フォローしている人にも届きます。やめると、もう見られなくなります（読み込み済みの分は相手に残ります）。"
: "「" + escapeHtml(name) + "」の中のシート（" + n + "枚）を、あなたの名前と一緒に、みんなの暗記シートに出します。あとから入れたシートも、フォローした人に届きます。⚪︎△✕はそれぞれの人のものです。") + '</p>' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>' + (on ? "閉じる" : "キャンセル") + '</button>' +
(on ? '<button type="button" data-sheet-fshare="stop">共有をやめる</button>' : '<button type="button" class="library-editor-primary" data-sheet-fshare="go">共有する</button>') + '</div>'
);
var error = modal.querySelector(".library-editor-error");
var busy = function (v) { modal.querySelectorAll("[data-sheet-fshare]").forEach(function (b) { b.disabled = v; }); };
var go = modal.querySelector('[data-sheet-fshare="go"]');
if (go) go.onclick = async function () {
busy(true);
try {
var result = await FF.shareFolder(name);
if (result === "big") { error.textContent = "シートが多すぎるか、長すぎるシートがあります（" + FF.MAX_SHEETS + "枚・1枚" + FF.TEXT_MAX + "文字まで）。"; busy(false); return; }
if (result !== "ok") { error.textContent = "共有できませんでした。ログインと通信を確かめてください。"; busy(false); return; }
window.closeLibraryDialog();
window.renderStudySheets();
} catch (e) { error.textContent = "共有の準備はできました。通信できるときに自動で送ります。"; busy(false); window.renderStudySheets(); }
};
var stop = modal.querySelector('[data-sheet-fshare="stop"]');
if (stop) stop.onclick = async function () {
busy(true);
try { await FF.stopFolder(name); } catch (e) {} // left to send at the next start
window.closeLibraryDialog();
window.renderStudySheets();
};
}
// A followed folder: its sheets as last read here, read again (only what changed) when opened.
function renderFollowed(r, index) {
var FF = window.StudySheetFollow;
if (!FF || !FF.isFollowing(followView)) { followView = null; renderList(r, index); return; }
var fid = followView, c = FF.cached(fid);
r.innerHTML = "";
var head = el("div", "sheet-detail-head");
var up = el("button", "sheet-btn");
up.type = "button";
up.append(icon("chevron-left"), document.createTextNode(" すべて"));
up.onclick = function () { followView = null; window.renderStudySheets(); };
var manage = el("button", "sheet-btn");
manage.type = "button";
manage.append(icon("more-horizontal"));
manage.setAttribute("aria-label", "フォローの管理");
manage.onclick = function () { unfollowDialog(fid, c.title); };
head.append(up, el("span", "sheet-title", "📂 " + c.title), manage);
r.appendChild(head);
var fg = sumGauges(c.sheets.map(gaugeOf));
if (fg.total) {
var gbox = el("div", "sheet-gauge-box");
gbox.append(gaugeBar(fg), el("span", "sheet-gauge-text", "⚪︎" + fg.ok + " △" + fg.so + " ✕" + fg.bad + " 未" + fg.none));
r.appendChild(gbox);
}
r.appendChild(el("p", "sheet-hint", c.ended
? "共有が終わりました。読み込んであるシートは、このまま勉強できます。"
: (c.name || "名前なし") + " さんのフォルダです。新しく入ったシートもここに出ます。"));
var status = el("p", "sheet-hint sheet-follow-status", "");
var reload = el("button", "sheet-btn sheet-follow-reload");
reload.type = "button";
reload.append(icon("refresh-cw"), document.createTextNode(" 更新"));
reload.onclick = function () { followRead[fid] = 0; window.renderStudySheets(); };
if (!c.ended) r.appendChild(reload);
r.appendChild(status);
if (!c.sheets.length) r.appendChild(el("p", "sheet-hint", c.readAt ? "このフォルダにはまだシートがありません。" : ""));
c.sheets.forEach(function (s) { r.appendChild(sheetRow(s, index)); });
if (!followRead[fid] || Date.now() - followRead[fid] > 30 * 1000) {
followRead[fid] = Date.now();
status.textContent = "新しいシートを確かめています…";
FF.refresh(fid).then(function () {
if (followView === fid && !openSheetId && !browsing) window.renderStudySheets();
}).catch(function () { status.textContent = "読み込めませんでした。前に読んだ分を表示しています。"; });
}
}
function unfollowDialog(fid, title) {
var modal = window.openLibraryDialog(
"フォローをやめる",
'<p class="library-editor-hint">「' + escapeHtml(title) + "」のフォローをやめますか？ このフォルダのシートと、付けた⚪︎△✕はこの端末から消えます（自分のシートにコピーしたものは残ります）。</p>" +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-unfollow="ok">やめる</button></div>'
);
modal.querySelector('[data-sheet-unfollow="ok"]').onclick = function () {
window.StudySheetFollow.unfollow(fid);
followView = null;
openSheetId = null;
window.closeLibraryDialog();
window.renderStudySheets();
};
}
function previewFolder(item) {
var FF = window.StudySheetFollow;
var mineToo = item.by === uid(), on = FF.isFollowing(item.fid);
var titles = item.sheets.slice(0, 8).map(function (x) { return "<li>" + escapeHtml(x.title) + "（" + x.count + "語）</li>"; }).join("");
var modal = window.openLibraryDialog(
"📂 " + item.title,
'<p class="library-editor-hint">' + escapeHtml(ownerName(item)) + " ・ " + item.sheets.length + "枚" + (item.at ? " ・ " + new Date(item.at).toLocaleDateString("ja-JP") : "") + "</p>" +
'<ul class="sheet-folder-preview">' + titles + (item.sheets.length > 8 ? "<li>…</li>" : "") + "</ul>" +
'<p class="library-editor-hint">フォローすると、自分の暗記シートの一覧に出て、あとから入ったシートも見られます。</p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>閉じる</button>' +
(mineToo ? "" : '<button type="button" class="library-editor-primary" data-sheet-follow="ok">' + (on ? "開く" : "フォローする") + "</button>") + "</div>"
);
var go = modal.querySelector('[data-sheet-follow="ok"]');
if (go) go.onclick = function () {
if (!FF.follow(item)) return;
window.closeLibraryDialog();
browsing = false;
folderView = null;
followView = item.fid;
followRead[item.fid] = 0;
window.renderStudySheets();
};
}
// A copy of a followed sheet in this account's own sheets (with the ⚪︎△✕ given so far).
function copyRemote(sheet) {
var copy = { id: "sheet_" + Date.now().toString(36), title: sheet.title, text: sheet.text, choices: sheet.choices || {}, createdAt: Date.now(), open: [], marks: JSON.parse(JSON.stringify(sheet.marks || {})), folder: "" };
loadSheets().push(copy);
saveSheets();
followView = null;
openSheetId = copy.id;
selected = null;
if (window.showToast) window.showToast("自分のシートにコピーしました。", "success");
window.renderStudySheets();
}

// ---- Folders (10.250) ----
// The folder names, kept per account ("aiglish_study_sheet_folders_<id>"), plus any a sheet names (so none is lost).
var foldersKey = function () { return "aiglish_study_sheet_folders_" + uid(); };
function folderOf(sheet) { return sheet && typeof sheet.folder === "string" ? sheet.folder : ""; }
function storedFolders() {
try { var v = JSON.parse(localStorage.getItem(foldersKey()) || "[]"); return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string" && x; }) : []; } catch (e) { return []; }
}
function writeFolders(list) {
try { localStorage.setItem(foldersKey(), JSON.stringify(list)); } catch (e) {}
if (window.queueBackgroundSave) window.queueBackgroundSave();
}
function sheetFolders() {
var out = storedFolders().slice();
loadSheets().forEach(function (x) { var f = folderOf(x); if (f && out.indexOf(f) < 0) out.push(f); });
return out;
}
function addFolder(name) { var list = storedFolders(); if (list.indexOf(name) < 0) { list.push(name); writeFolders(list); } }
function folderNameDialog(title, value, done) {
var modal = window.openLibraryDialog(title,
'<input type="text" class="sheet-input" data-sheet-field="folder" maxlength="40" placeholder="例：日本史・英文法" value="' + escapeHtml(value) + '">' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-folder="ok">OK</button></div>');
var input = modal.querySelector('[data-sheet-field="folder"]'), error = modal.querySelector(".library-editor-error");
modal.querySelector('[data-sheet-folder="ok"]').onclick = function () {
var name = input.value.replace(/\s+/g, " ").trim().slice(0, 40);
if (!name) { error.textContent = "名前を入れてください。"; return; }
if (name === "未分類") { error.textContent = "「未分類」は使えません。"; return; }
if (name !== value && sheetFolders().indexOf(name) >= 0) { error.textContent = "同じ名前のフォルダがあります。"; return; }
window.closeLibraryDialog();
done(name);
};
}
function moveDialog(sheet) {
var current = folderOf(sheet);
var options = ['<option value="">未分類</option>'].concat(sheetFolders().map(function (f) { return '<option value="' + escapeHtml(f) + '"' + (f === current ? " selected" : "") + ">" + escapeHtml(f) + "</option>"; }));
options.push('<option value="__new_folder__">＋ 新しいフォルダ…</option>');
var modal = window.openLibraryDialog("フォルダに入れる",
'<p class="library-editor-hint">「' + escapeHtml(sheet.title || "無題のシート") + '」</p>' +
'<select class="sheet-input" data-sheet-field="move">' + options.join("") + '</select>' +
'<input type="text" class="sheet-input" data-sheet-field="newFolder" maxlength="40" placeholder="新しいフォルダの名前" hidden>' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-move="ok">入れる</button></div>');
var select = modal.querySelector('[data-sheet-field="move"]'), fresh = modal.querySelector('[data-sheet-field="newFolder"]'), error = modal.querySelector(".library-editor-error");
select.onchange = function () { fresh.hidden = select.value !== "__new_folder__"; if (!fresh.hidden) fresh.focus(); };
modal.querySelector('[data-sheet-move="ok"]').onclick = function () {
var target = select.value;
if (target === "__new_folder__") {
target = fresh.value.replace(/\s+/g, " ").trim().slice(0, 40);
if (!target || target === "未分類") { error.textContent = "フォルダの名前を入れてください。"; return; }
addFolder(target);
}
var from = folderOf(sheet);
sheet.folder = target;
saveSheets();
if (from !== target) { folderChanged(from, { remove: [sheet.id] }); folderChanged(target, putChange(sheet)); }
window.closeLibraryDialog();
window.renderStudySheets();
};
}
function folderActions(name) {
var count = loadSheets().filter(function (x) { return folderOf(x) === name; }).length;
var modal = window.openLibraryDialog("📁 " + name,
'<div class="library-editor-actions library-editor-actions-stack note-menu sheet-folder-actions"><button type="button" data-sheet-fa="rename">名前を変える</button>' +
'<button type="button" data-sheet-fa="remove" class="library-editor-danger">フォルダを消す</button><button type="button" data-library-close>閉じる</button></div>' +
'<p class="library-editor-hint">' + (count ? "消すと、中のシート" + count + "枚は「未分類」に移ります（シートは消えません）。" : "空のフォルダです。") + '</p>');
modal.querySelector('[data-sheet-fa="rename"]').onclick = function () {
window.closeLibraryDialog();
folderNameDialog("フォルダの名前を変える", name, function (next) {
// Two folders merged into one name would leave a shared folder's sheets unsent (10.251): not while one is shared.
var FF = window.StudySheetFollow;
if (next !== name && sheetFolders().indexOf(next) >= 0 && FF && (FF.fidOf(name) || FF.fidOf(next))) {
if (window.showToast) window.showToast("共有中のフォルダは、ほかのフォルダと同じ名前にできません。", "error");
return;
}
var names = storedFolders(), at = names.indexOf(name);
if (at >= 0) names[at] = next; else names.push(next);
writeFolders(names.filter(function (f, i) { return names.indexOf(f) === i; }));
loadSheets().forEach(function (x) { if (folderOf(x) === name) x.folder = next; });
saveSheets();
if (window.StudySheetFollow) window.StudySheetFollow.renamed(name, next);
folderView = next;
window.renderStudySheets();
});
};
modal.querySelector('[data-sheet-fa="remove"]').onclick = function () {
writeFolders(storedFolders().filter(function (f) { return f !== name; }));
loadSheets().forEach(function (x) { if (folderOf(x) === name) x.folder = ""; });
saveSheets();
// A shared folder that is removed stops being shared (its followers keep what they read).
if (window.StudySheetFollow && window.StudySheetFollow.fidOf(name)) window.StudySheetFollow.stopFolder(name).catch(function () {});
folderView = null;
window.closeLibraryDialog();
window.renderStudySheets();
};
}

function confirmDelete(sheet) {
var modal = window.openLibraryDialog(
"シートを削除",
'<p class="library-editor-hint">「' + escapeHtml(sheet.title || "無題のシート") + '」を削除します。元に戻せません。' + (window.StudySheetShare && window.StudySheetShare.isShared(sheet.id) ? "みんなの暗記シートへの共有もやめます。" : "") + '</p>' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
'<button type="button" class="library-editor-primary" data-sheet-delete="ok">削除する</button></div>'
);
modal.querySelector('[data-sheet-delete="ok"]').onclick = function () {
var kept = loadSheets().filter(function (s) { return s.id!== sheet.id;});
loadSheets().length = 0;
Array.prototype.push.apply(loadSheets(), kept);
markDeleted(sheet.id);
deliberate = true;
try { saveSheets(); } finally { deliberate = false; }
// (10.273) A deleted sheet is no longer shared with everyone either (before, its public copy stayed).
if (window.StudySheetShare && window.StudySheetShare.isShared(sheet.id)) window.StudySheetShare.unshare(sheet.id).catch(function () {
// (offline: tried again later, and the player is told — Codex, PR #634)
pendingUnshare(sheet.id, true);
if (window.showToast) window.showToast("みんなの暗記シートの共有を、まだやめられていません。通信できるようになったら自動でやめます。", "error");
});
folderChanged(folderOf(sheet), { remove: [sheet.id] });
if (openSheetId === sheet.id) openSheetId = null;
window.closeLibraryDialog();
window.renderStudySheets();
};
}

function openCreateDialog() {
var modal = window.openLibraryDialog(
"暗記シートを作成",
'<p class="library-editor-hint">AIの出力をそのまま貼り付けてください。タイトルは自動で入りますが、ここで変えられます。【選択肢】が含まれていれば、テスト形式で使われます。</p>' +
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
choices: parsed.choices || {},
kinds: parsed.kinds || {},
createdAt: now.getTime(),
open: [],
folder: folderView || ""
};
loadSheets().push(sheet);
saveSheets();
folderChanged(sheet.folder, putChange(sheet));
openSheetId = sheet.id;
selected = null;
window.closeLibraryDialog();
window.renderStudySheets();
};
}

// ---- みんなの暗記シート (10.247) ----
function shareDialog(sheet) {
var S = window.StudySheetShare;
if (!S.usable()) { if (window.showToast) window.showToast("共有はログインしたアカウントで、通信できるときに使えます。", "error"); return; }
var shared = S.isShared(sheet.id);
var modal = window.openLibraryDialog(
shared ? "共有中のシート" : "みんなに共有",
'<p class="library-editor-hint">' + (shared
? "「" + escapeHtml(sheet.title || "無題のシート") + "」は、みんなの暗記シートに出ています。直した内容を出し直すか、共有をやめられます（もう追加した人のシートはそのまま残ります）。"
: "「" + escapeHtml(sheet.title || "無題のシート") + "」を、あなたの名前と一緒に、みんなの暗記シートに出します。ほかの人はコピーして自分のシートにできます。") + '</p>' +
'<p class="library-editor-error" role="alert"></p>' +
'<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button>' +
(shared ? '<button type="button" data-sheet-share="stop">共有をやめる</button><button type="button" class="library-editor-primary" data-sheet-share="go">今の内容で出し直す</button>'
: '<button type="button" class="library-editor-primary" data-sheet-share="go">共有する</button>') + '</div>'
);
var error = modal.querySelector(".library-editor-error");
var busy = function (on) { modal.querySelectorAll("[data-sheet-share]").forEach(function (b) { b.disabled = on; }); };
modal.querySelector('[data-sheet-share="go"]').onclick = async function () {
busy(true);
try {
var result = await S.share(sheet);
if (result === "big") { error.textContent = "本文が長すぎます（" + S.TEXT_MAX + "文字まで）。"; busy(false); return; }
if (result !== "ok") { error.textContent = "共有できませんでした。ログインと通信を確かめてください。"; busy(false); return; }
window.closeLibraryDialog();
window.renderStudySheets();
} catch (e) { error.textContent = (e && e.message) || "共有できませんでした。"; busy(false); }
};
var stop = modal.querySelector('[data-sheet-share="stop"]');
if (stop) stop.onclick = async function () {
busy(true);
try { await S.unshare(sheet.id); window.closeLibraryDialog(); window.renderStudySheets(); }
catch (e) { error.textContent = (e && e.message) || "やめられませんでした。"; busy(false); }
};
}
// 10.271: the owner's sheet shared with everyone is shared again by itself when it is edited or renamed (before, the
// owner had to press 「出し直す」). True when a share was started.
function republishShared(sheet) {
var S = window.StudySheetShare;
if (!S || !S.isShared(sheet.id)) return false;
S.share(sheet).then(function (result) {
if (result === "big" && window.showToast) window.showToast("本文が長すぎて、みんなの暗記シートには反映できませんでした（" + S.TEXT_MAX + "文字まで）。", "error");
// (not signed in or no cloud: told, as the shared copy stays as it was — Codex, PR #633)
else if (result !== "ok" && window.showToast) window.showToast("みんなの暗記シートには反映できませんでした。通信を確かめて、「共有中」から出し直してください。", "error");
}).catch(function () {
if (window.showToast) window.showToast("みんなの暗記シートへの反映に失敗しました。あとで「共有中」から出し直してください。", "error");
});
return true;
}
// 10.271: a copy of someone's shared sheet follows the original. When the original is newer, the copy takes its text,
// choices and title (the marks of words still there are kept); a copy the player edited is left alone (they are told,
// and can take the original's text). Read when the copy is opened (at most every 2 minutes) and, from the list, at most
// every hour for each copy (a few at a time).
var syncing = {};
function takeSource(sheet, item) {
var changed = item.text !== sheet.text;
if (!sheet.from.ownTitle) sheet.title = item.title || sheet.title;
sheet.text = item.text;
sheet.choices = item.choices || {};
if (changed) {
sheet.open = [];
var keep = {}, words = masksOf(item.text);
// (10.304) A word no longer in the text keeps a "none" mark, so a cloud backup's older mark of it is not merged back.
Object.keys(sheet.marks || {}).forEach(function (w) { if (!oddKey(w)) keep[w] = words.indexOf(w) >= 0 ? sheet.marks[w] : { s: "none", at: Date.now() }; });
sheet.marks = keep;
}
sheet.from.at = item.at || Date.now();
sheet.from.local = false;
delete sheet.from.newer;
sheet.updatedAt = Date.now();
}
async function syncCopies(list, every, most) {
var S = window.StudySheetShare;
if (!S || !S.fetchOne || !S.usable()) return false;
var now = Date.now(), changed = false, done = 0;
for (var i = 0; i < list.length && done < most; i++) {
var sheet = list[i];
if (!sheet || !sheet.from || !sheet.from.key || sheet.from.by === uid() || syncing[sheet.id]) continue;
if (now - (sheet.from.checkedAt || 0) < every) continue;
done++;
syncing[sheet.id] = true;
try {
var item = await S.fetchOne(sheet.from.key);
if (item === undefined) continue;
// (deleted while it was being read: left deleted — a late change must not bring it back in a shared folder; Codex, PR #633)
if (loadSheets().indexOf(sheet) < 0) continue;
sheet.from.checkedAt = Date.now();
if (item === null) { if (!sheet.from.gone) { sheet.from.gone = true; changed = true; } continue; }
if (sheet.from.gone) { delete sheet.from.gone; changed = true; }
if ((item.at || 0) <= (sheet.from.at || 0)) continue;
if (sheet.from.local) { if (sheet.from.newer !== item.at) { sheet.from.newer = item.at; changed = true; } continue; }
takeSource(sheet, item);
folderChanged(folderOf(sheet), putChange(sheet));
changed = true;
} catch (e) {
// (offline or a read failure: tried again next time)
} finally {
delete syncing[sheet.id];
}
}
// (saved only when a copy was read: nothing to do writes nothing; a cloud save only when a copy changed)
if (done) saveSheets(!changed);
return changed;
}
// A copy of a shared sheet in this account's sheets (once: adding the same one again opens the copy).
function addShared(item) {
var have = loadSheets().find(function (s) { return s.from && s.from.key === item.key; });
if (!have) {
have = { id: "sheet_" + Date.now().toString(36), title: item.title, text: item.text, choices: item.choices || {}, createdAt: Date.now(), open: [], from: { key: item.key, by: item.by, name: item.name, at: item.at || 0, checkedAt: Date.now() } };
loadSheets().push(have);
saveSheets();
}
browsing = false;
openSheetId = have.id;
selected = null;
window.renderStudySheets();
}
function previewShared(item) {
var mineToo = item.by === uid();
var have = loadSheets().some(function (s) { return s.from && s.from.key === item.key; });
var lines = String(item.text).split(/\r?\n/).slice(0, 6).join("\n");
var preview = escapeHtml(lines.length > 400 ? lines.slice(0, 400) + "…" : lines).replace(/「([^」]+)」/g, '<span class="sheet-share-mask">$1</span>');
var modal = window.openLibraryDialog(
item.title,
'<p class="library-editor-hint">' + escapeHtml(ownerName(item)) + " ・ 重要語 " + item.count + (item.at ? " ・ " + new Date(item.at).toLocaleDateString("ja-JP") : "") + '</p>' +
'<div class="sheet-share-preview">' + preview + '</div>' +
'<div class="library-editor-actions"><button type="button" data-library-close>閉じる</button>' +
(mineToo ? "" : '<button type="button" class="library-editor-primary" data-sheet-add="ok">' + (have ? "自分のシートで開く" : "自分のシートに追加") + '</button>') + '</div>'
);
var add = modal.querySelector('[data-sheet-add="ok"]');
if (add) add.onclick = function () { window.closeLibraryDialog(); addShared(item); };
}
async function renderShared(r) {
var S = window.StudySheetShare;
r.innerHTML = "";
var head = el("div", "sheet-detail-head");
var back = el("button", "sheet-btn");
back.type = "button";
back.append(icon("chevron-left"), document.createTextNode(" 自分のシート"));
back.onclick = function () { browsing = false; window.renderStudySheets(); };
head.append(back, el("span", "sheet-title", "みんなの暗記シート"));
r.appendChild(head);
if (window.StudySheetFollow && S.usable()) renderSharedFolders(r);
r.appendChild(el("p", "sheet-section-label", "シート"));
var listBox = el("div", "sheet-share-list");
var status = el("p", "sheet-hint", "読み込んでいます…");
r.append(listBox, status);
if (!S.usable()) { status.textContent = "みんなの暗記シートは、ログインしたアカウントで、通信できるときに見られます。"; return; }
var more = el("button", "sheet-btn sheet-share-more", "もっと見る");
more.type = "button";
more.hidden = true;
r.appendChild(more);
var draw = function (page) {
listBox.innerHTML = "";
page.items.forEach(function (item) {
var row = el("button", "sheet-row");
row.type = "button";
var main = el("span", "sheet-row-main");
main.append(el("span", "sheet-row-title", item.title));
main.append(el("span", "sheet-row-meta", [ownerName(item) + (item.by === uid() ? "（自分）" : ""), "重要語 " + item.count, item.at ? new Date(item.at).toLocaleDateString("ja-JP") : ""].filter(Boolean).join(" ・ ")));
row.append(main);
row.onclick = function () { previewShared(item); };
listBox.appendChild(row);
});
status.textContent = page.items.length ? "" : "まだ共有されたシートはありません。自分のシートを開いて「みんなに共有」で出せます。";
more.hidden = page.done;
};
var load = async function (next) {
more.disabled = true;
try { draw(await S.list(next)); }
catch (e) { status.textContent = (e && e.message) || "読み込めませんでした。"; }
finally { more.disabled = false; }
};
more.onclick = function () { load(true); };
load(false);
}

// Shared folders (10.251), above the single sheets: following one keeps it in one's list.
function renderSharedFolders(r) {
var FF = window.StudySheetFollow;
r.appendChild(el("p", "sheet-section-label", "フォルダ"));
var box = el("div", "sheet-share-list sheet-share-folders");
var status = el("p", "sheet-hint", "読み込んでいます…");
var more = el("button", "sheet-btn sheet-share-more", "フォルダをもっと見る");
more.type = "button";
more.hidden = true;
r.append(box, status, more);
var draw = function (page) {
box.innerHTML = "";
page.items.forEach(function (item) {
var row = el("button", "sheet-row sheet-folder-row");
row.type = "button";
var main = el("span", "sheet-row-main");
main.append(el("span", "sheet-row-title", "📂 " + item.title));
main.append(el("span", "sheet-row-meta", [ownerName(item) + (item.by === uid() ? "（自分）" : ""), item.sheets.length + "枚", FF.isFollowing(item.fid) ? "フォロー中" : ""].filter(Boolean).join(" ・ ")));
row.append(main);
row.onclick = function () { previewFolder(item); };
box.appendChild(row);
});
status.textContent = page.items.length ? "" : "まだ共有されたフォルダはありません。自分のフォルダを開いて「共有」で出せます。";
more.hidden = page.done;
};
var load = async function (next) {
more.disabled = true;
try { draw(await FF.listFolders(next)); }
catch (e) { status.textContent = (e && e.message) || "読み込めませんでした。"; }
finally { more.disabled = false; }
};
more.onclick = function () { load(true); };
load(false);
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
sheet.updatedAt = Date.now();
// (10.271) A copy renamed here keeps its own title; its text still follows the original.
if (sheet.from) sheet.from.ownTitle = true;
saveSheets();
folderChanged(folderOf(sheet), putChange(sheet));
republishShared(sheet);
window.closeLibraryDialog();
window.renderStudySheets();
};
}

// ---- Per-sheet understanding (10.251) ----
// A sheet keeps its own ○△✕ per hidden word: marks = { word: { s: "ok"|"so"|"bad", at } }. Every hidden word can be
// rated (a word also in a word book still rates the book too); a test answer marks ok or bad.
// (A word such as __proto__ is never used as a key: it would change the object instead of adding a mark.)
var oddKey = function (w) { return w === "__proto__" || w === "constructor" || w === "prototype" || /^__.*__$/.test(w); };
function markOf(sheet, word) {
var m = sheet && sheet.marks && !oddKey(word) && Object.prototype.hasOwnProperty.call(sheet.marks, word) && sheet.marks[word];
return m && (m.s === "ok" || m.s === "so" || m.s === "bad") ? m.s : "none";
}
function setMark(sheet, word, status, fromTest) {
if (!sheet || oddKey(word)) return;
var marks = sheet.marks && typeof sheet.marks === "object" ? sheet.marks : {};
// (10.304) A removed mark stays as { s: "none", at } (markOf reads it as none): a cloud backup's older mark of the word is
// then not brought back when the two copies are merged (save-system.js mergeSheetMarks).
marks[word] = { s: status, at: Date.now() };
sheet.marks = marks;
if (status !== "none" && !fromTest) notePractice(sheet.id); // (a test counts once, when it ends)
}
// The gauge: how many of the sheet's different hidden words are ○, △, ✕ or not rated yet.
function gaugeOf(sheet) {
var seen = {}, g = { ok: 0, so: 0, bad: 0, none: 0, total: 0 };
masksOf(sheet && sheet.text).forEach(function (w) { if (!seen[w]) { seen[w] = 1; g[markOf(sheet, w)]++; g.total++; } });
return g;
}
function sumGauges(list) {
return list.reduce(function (a, g) { return { ok: a.ok + g.ok, so: a.so + g.so, bad: a.bad + g.bad, none: a.none + g.none, total: a.total + g.total }; }, { ok: 0, so: 0, bad: 0, none: 0, total: 0 });
}
function gaugeBar(g) {
var bar = el("span", "sheet-gauge");
bar.setAttribute("role", "img");
bar.setAttribute("aria-label", "理解度 ⚪︎" + g.ok + " △" + g.so + " ✕" + g.bad + " 未" + g.none);
["ok", "so", "bad", "none"].forEach(function (k) { if (g[k]) { var i = el("i", "sheet-gauge-" + k); i.style.flexGrow = String(g[k]); bar.appendChild(i); } });
return bar;
}
function gaugeText(g) { return g.total ? "⚪︎" + Math.round(g.ok / g.total * 100) + "%" : ""; }
window.StudySheetMarks = { markOf: markOf, setMark: setMark, gaugeOf: gaugeOf };

function overallClass(w) {
if (!w ||!w.meanings ||!w.meanings.length) return "st-none";
if (!w.meanings.some(function (m) { return m.history && m.history.length;})) return "st-none";
if (w.meanings.some(function (m) { return m.status === "bad";})) return "st-bad";
if (w.meanings.some(function (m) { return m.status === "so";})) return "st-so";
if (w.meanings.some(function (m) { return m.status === "ok";})) return "st-ok";
return "st-none";
}

function renderDetail(r, sheet, index) {
preferBook = sheet && sheet.book || "";
// (10.337) A table's sideways scroll is kept when the sheet is drawn again (a mask tapped, a mark given).
var keepScroll = r.dataset.sheetId === String(sheet.id) ? Array.prototype.map.call(r.querySelectorAll(".sheet-table-wrap"), function (w) { return w.scrollLeft; }) : [];
r.dataset.sheetId = String(sheet.id);
r.innerHTML = "";
var masks = masksOf(sheet.text);
var openSet = new Set(sheet.open || []);
// ヘッダー
var head = el("div", "sheet-detail-head");
var back = el("button", "sheet-btn");
back.type = "button";
back.append(icon("chevron-left"), document.createTextNode(" 一覧"));
back.onclick = function () { openSheetId = null; selected = null; window.renderStudySheets();};
var titleBtn;
if (sheet.remote) titleBtn = el("span", "sheet-title", sheet.title || "無題のシート"); // someone else's: not renamed here
else {
titleBtn = el("button", "sheet-title", sheet.title || "無題のシート");
titleBtn.type = "button";
titleBtn.title = "タイトルを変更";
titleBtn.onclick = function () { renameDialog(sheet);};
}
head.append(back, titleBtn);
r.appendChild(head);
// (10.271) A copy of someone's shared sheet: where it comes from, and the original's newer text when the copy was edited here.
if (sheet.from && sheet.from.by !== uid()) {
var note = el("p", "sheet-from-note", (sheet.from.name || "だれか") + "さんの共有シート" + (sheet.from.gone ? "（共有は終わりました）" : sheet.from.local ? "（自分で編集したので、元のシートが変わっても自動では変わりません）" : "（元のシートが変わると、自動で変わります）"));
if (sheet.from.newer && !sheet.from.gone) {
var take = el("button", "sheet-btn", "元のシートの新しい内容にする");
take.type = "button";
take.onclick = async function () {
take.disabled = true;
try {
var item = await window.StudySheetShare.fetchOne(sheet.from.key);
if (item && loadSheets().indexOf(sheet) >= 0) { takeSource(sheet, item); sheet.from.checkedAt = Date.now(); saveSheets(); folderChanged(folderOf(sheet), putChange(sheet)); }
else if (window.showToast) window.showToast("元のシートを読めませんでした。", "error");
} catch (e) { if (window.showToast) window.showToast("元のシートを読めませんでした。通信を確かめてください。", "error"); }
window.renderStudySheets();
};
note.append(document.createTextNode(" "), take);
}
r.appendChild(note);
}
// The sheet's understanding (10.251), like a word book's gauge.
var gauge = gaugeOf(sheet);
if (gauge.total) {
var gbox = el("div", "sheet-gauge-box");
gbox.append(gaugeBar(gauge), el("span", "sheet-gauge-text", "⚪︎" + gauge.ok + " △" + gauge.so + " ✕" + gauge.bad + " 未" + gauge.none));
r.appendChild(gbox);
}
// ツールバー
var bar = el("div", "sheet-toolbar");
var btnHide = el("button", "sheet-btn", "全部隠す");
btnHide.type = "button";
btnHide.onclick = function () { sheet.open = []; persist(sheet); window.renderStudySheets();};
var btnShow = el("button", "sheet-btn", "全部出す");
btnShow.type = "button";
btnShow.onclick = function () { sheet.open = masks.map(function (_, i) { return i;}); persist(sheet); window.renderStudySheets();};
var count = el("span", "sheet-count", openSet.size + " / " + masks.length + " 語を表示中");
var btnQuiz = el("button", "sheet-btn sheet-btn-primary", "テスト開始");
btnQuiz.type = "button";
btnQuiz.onclick = function () { startQuiz(sheet, index); window.renderStudySheets();};
bar.append(btnHide, btnShow);
// (10.335) A sheet with a table: its masks opened one at a time, or a row's together (行ごと).
if (tableLines(String(sheet.text).split(/\r?\n/)).some(Boolean)) {
var btnRow = el("button", "sheet-btn" + (sheet.reveal === "row" ? " active" : ""), "行ごとにめくる");
btnRow.type = "button";
btnRow.setAttribute("aria-pressed", sheet.reveal === "row" ? "true" : "false");
btnRow.onclick = function () { if (sheet.reveal === "row") delete sheet.reveal; else sheet.reveal = "row"; persist(sheet); window.renderStudySheets(); };
bar.append(btnRow);
// (10.338) Which column stays in view when the table is scrolled sideways (or none).
var heads = tableHeads(sheet.text), pinLabel = null;
if (heads.length > 1) {
pinLabel = el("label", "sheet-pin-pick");
pinLabel.appendChild(document.createTextNode("固定する列 "));
var pinSel = el("select");
pinSel.setAttribute("aria-label", "固定する列");
[["-1", "なし"]].concat(heads.map(function (h, i) { return [String(i), h]; })).forEach(function (pair) {
var o = el("option", "", pair[1]); o.value = pair[0]; pinSel.appendChild(o);
});
pinSel.value = String(pinColumnOf(sheet));
pinSel.onchange = function () { sheet.pin = Number(pinSel.value); persist(sheet); window.renderStudySheets(); };
pinLabel.appendChild(pinSel);
}
}
// A test stopped half way (10.253): 「続きから」 next to a new one.
var saved = savedRun(sheet);
if (saved) {
var btnResume = el("button", "sheet-btn sheet-btn-primary sheet-btn-resume", saved.answered >= saved.run.questions.length ? "続きから（結果を見る）" : "続きから（" + (saved.answered + 1) + "/" + saved.run.questions.length + "問目）");
btnResume.type = "button";
btnResume.onclick = function () { resumeQuiz(sheet, index); window.renderStudySheets(); };
bar.append(btnResume);
btnQuiz.className = "sheet-btn";
btnQuiz.textContent = "最初から";
}
bar.append(btnQuiz);
var past = testsOf(sheet.id).history;
var btnRecord = el("button", "sheet-btn sheet-btn-record");
btnRecord.type = "button";
var lastWhole = past.filter(function (x) { return x.mode !== "wrong"; }).pop();
btnRecord.append(icon("line-chart"), document.createTextNode(" 記録" + (lastWhole ? "（前回 " + lastWhole.pct + "%）" : "")));
btnRecord.onclick = function () { historyDialog(sheet); };
bar.append(btnRecord, count);
// 編集 (10.258): one's own sheet only.
if (!sheet.remote) {
var btnEdit = el("button", "sheet-btn sheet-btn-edit");
btnEdit.type = "button";
btnEdit.append(icon("pencil"), document.createTextNode(" 編集"));
btnEdit.onclick = function () { editDialog(sheet); };
bar.insertBefore(btnEdit, count);
}
// A followed folder's sheet (10.251): it can be copied to one's own sheets, not shared or changed.
if (sheet.remote) {
var btnCopy = el("button", "sheet-btn sheet-btn-copy");
btnCopy.type = "button";
btnCopy.append(icon("copy"), document.createTextNode(" 自分のシートにコピー"));
btnCopy.onclick = function () { copyRemote(sheet); };
bar.insertBefore(btnCopy, count);
}
// Share with everyone (10.247), or see that it is shared.
else if (window.StudySheetShare) {
var shared = window.StudySheetShare.isShared(sheet.id);
var btnShare = el("button", "sheet-btn" + (shared ? " is-shared" : ""));
btnShare.type = "button";
btnShare.append(icon(shared ? "check" : "share-2"), document.createTextNode(shared ? " 共有中" : " みんなに共有"));
btnShare.onclick = function () { shareDialog(sheet); };
bar.insertBefore(btnShare, count);
}
r.appendChild(bar);
// 本文
var body = el("div", "sheet-body");
var occ = 0;
// (10.335) Lines with "｜" (two or more together: a note's table) are shown as a table, each cell holding its masks.
var allLines = String(sheet.text).split(/\r?\n/);
var inTable = tableLines(allLines);
var rowMode = sheet.reveal === "row";
var pinCol = pinColumnOf(sheet);
var table = null, rowOcc = null;
allLines.forEach(function (line, li) {
var lineEl;
if (inTable[li]) {
if (!table || !inTable[li - 1]) { table = el("table", "sheet-table"); var wrap = el("div", "sheet-table-wrap"); wrap.appendChild(table); body.appendChild(wrap); }
var tr = el("tr");
// (the first row is a heading when nothing in it is hidden)
var isHead = !table.rows.length && !/「[^」]+」/.test(line) && inTable[li + 1];
if (isHead) tr.className = "sheet-table-head";
table.appendChild(tr);
rowOcc = [];
line.split("｜").forEach(function (cell, ci) {
lineEl = el(isHead ? "th" : "td");
// (10.336) A short cell (a year, a name, a heading) stays on one line; long ones wrap in a column of a readable width.
lineEl.className = cell.replace(/[「」]/g, "").trim().length <= 8 ? "sheet-cell-short" : "sheet-cell-long";
// (10.338) The pinned column (the player's choice; the first one unless chosen) stays in view when scrolled sideways.
if (ci === pinCol) lineEl.classList.add("sheet-pin");
fillLine(lineEl, cell);
tr.appendChild(lineEl);
});
rowOcc = null;
return;
}
table = null;
lineEl = el("div", "sheet-line");
fillLine(lineEl, line);
if (!lineEl.childNodes.length) lineEl.appendChild(document.createTextNode("　"));
body.appendChild(lineEl);
});
function fillLine(lineEl, line) {
var last = 0, re = /「([^」]+)」/g, m;
var addText = function (t) { if (t) lineEl.appendChild(document.createTextNode(t));};
while ((m = re.exec(line))) {
addText(line.slice(last, m.index));
last = m.index + m[0].length;
var word = m[1].trim();
var idx = occ++;
if (rowOcc) rowOcc.push(idx);
var entry = lookupWord(index, word);
var mask = el("button", "sheet-mask" + (openSet.has(idx)? " open": "") + (entry? " matched": ""));
mask.type = "button";
if (openSet.has(idx)) { var mk = markOf(sheet, word); if (mk !== "none") mask.classList.add("st-" + mk); else if (entry) mask.classList.add(overallClass(entry.word)); }
var inner = el("span", "sheet-mask-word", word);
mask.appendChild(inner);
(function (maskEl, occIdx, w, ent, group) {
maskEl.onclick = function () {
var s = sheet;
var set = new Set(s.open || []);
// 行ごと (10.335): the whole row of a table opens and closes together.
var all = rowMode && group && group.length ? group : [occIdx];
// Every word can be rated now (10.251), not only one in a word book.
if (!set.has(occIdx)) { all.forEach(function (i) { set.add(i); }); selected = { word: w, entry: ent};}
else if (!(selected && selected.word === w)) { selected = { word: w, entry: ent};}
else { all.forEach(function (i) { set.delete(i); }); selected = null;}
s.open = Array.from(set);
persist(s);
window.renderStudySheets();
};
})(mask, idx, word, entry, rowOcc);
lineEl.appendChild(mask);
}
addText(line.slice(last));
}
if (pinLabel) r.appendChild(pinLabel); // (above the table)
r.appendChild(body);
Array.prototype.forEach.call(body.querySelectorAll(".sheet-table-wrap"), function (w, i) { if (keepScroll[i]) w.scrollLeft = keepScroll[i]; });
// 評価バー
if (selected) {
var barEl = el("div", "sheet-ratebar");
var topRow = el("div", "sheet-rate-top");
var info = el("div", "sheet-rate-info");
info.append(el("span", "sheet-rate-word", selected.word), el("span", "sheet-rate-book", selected.entry ? selected.entry.bookName : "このシート"));
var btns = el("div", "sheet-rate-btns");
// The sheet's own mark (and the word book's too, for a word in one).
var rate = function (status) { setMark(sheet, selected.word, status); persist(sheet); if (selected.entry) rateWord(selected.entry, status); window.renderStudySheets(); };
[["ok", "⚪︎"], ["so", "△"], ["bad", "✕"]].forEach(function (pair) {
var b = el("button", "sheet-rate-btn rate-" + pair[0], pair[1]);
b.type = "button";
if (markOf(sheet, selected.word) === pair[0]) b.classList.add("active");
b.onclick = function () { rate(pair[0]); };
btns.appendChild(b);
});
var clear = el("button", "sheet-rate-btn rate-clear", "消");
clear.type = "button";
clear.title = "評価を消す";
clear.onclick = function () { rate("none"); };
var close = el("button", "sheet-rate-close", "×");
close.type = "button";
close.onclick = function () { selected = null; window.renderStudySheets();};
btns.append(clear);
topRow.append(info, close);
var btnRow = el("div", "sheet-rate-row");
btnRow.append(btns);
if (selected.entry) {
var jump = el("button", "sheet-btn sheet-rate-jump", "単語帳で開く");
jump.type = "button";
jump.onclick = function () { openInBook(selected.entry);};
btnRow.append(jump);
}
barEl.append(topRow, btnRow);
r.appendChild(barEl);
}
// 単語リスト
var seen = {}, ordered = [];
masks.forEach(function (w) { if (!seen[w]) { seen[w] = 1; ordered.push(w);}});
var matchedWords = ordered.filter(function (w) { return!!lookupWord(index, w);});
var missingWords = ordered.filter(function (w) { return!lookupWord(index, w);});
if (matchedWords.length) {
r.appendChild(el("h3", "sheet-sec-title", "単語帳にある語（" + matchedWords.length + "）"));
var chips = el("div", "sheet-chips");
matchedWords.forEach(function (w) {
var entry = lookupWord(index, w);
var chip = el("button", "sheet-chip " + overallClass(entry.word));
chip.type = "button";
chip.append(el("span", "sheet-chip-word", w), el("span", "sheet-chip-book", entry.bookName));
chip.onclick = function () {
selected = { word: w, entry: entry};
var set = new Set(sheet.open || []);
masks.forEach(function (mw, i) { if (mw === w) set.add(i);});
sheet.open = Array.from(set);
persist(sheet);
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

// ---- テスト形式（選択肢はAIの【選択肢】を優先、足りなければシート内・同じ単語帳から補う） ----
var quiz = null;
function quizCount() {
var n = parseInt(localStorage.getItem("aiglish_sheet_quiz_count") || "4", 10);
return (n >= 2 && n <= 6)? n: 4;
}
function shuffle(arr) {
var a = arr.slice();
for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t;}
return a;
}
// How much a word looks like the answer, for choices the AI did not give (10.248): the same way of writing (kanji,
// katakana, hiragana, English), a close length and the same ending (〜の乱, 〜天皇, 〜条約…) make a choice that
// cannot be ruled out at a glance. A word inside the other (鉄砲 / 鉄砲伝来) is never a choice.
function scriptOf(s) {
if (/^[A-Za-z][A-Za-z' .-]*$/.test(s)) return "en";
if (/^[゠-ヿー・]+$/.test(s)) return "kata";
if (/^[぀-ゟー]+$/.test(s)) return "hira";
if (/^[一-鿿々〆ヶ]+$/.test(s)) return "kanji";
return "mixed";
}
// What kind of word it is (10.251), so that a person's name is never offered events or laws as choices: from the
// kind the AI wrote ([人物] …), else from how the word ends (〜の乱, 〜令, 〜天皇 …), else, for a name with no such
// ending, from its sentence (written as the one who did something: 「…」は / が / らが).
var KIND_TAGS = { "人物": "person", "人": "person", "地名": "place", "場所": "place", "出来事": "event", "事件": "event", "法令": "law", "制度": "law", "法令・制度": "law", "政策": "law", "作品": "work", "書物": "work", "役職": "office", "団体": "org", "組織": "org", "時代": "period", "用語": "term", "英語": "en" };
var KIND_RULES = [
["person", /(天皇|上皇|法皇|太子|皇后|女王)$/],
["event", /(の乱|の変|の役|戦争|の戦い|合戦|事件|一揆|騒動|打ちこわし|条約|協定|協約|同盟|改革|改正|維新|運動|革命|会議|宣言|新政|の治|遷都|出兵|征伐|遠征)$/],
["law", /(令|法|律|制|制度|政策|憲法|式目|法度|格式|御触書)$/],
["office", /(将軍|大臣|奉行|執権|老中|関白|摂政|守護|地頭|大老|管領|探題|所司代|太政官|代官|大名)$/],
["period", /(時代|文化|世紀|年間)$|^[0-9０-９]+年?$/],
["place", /(国|県|藩|港|島|山|川|寺|神社|大社|宮|城|京|府|州|湾|半島|海峡|平野|盆地|遺跡|貝塚|古墳|街道)$/],
["work", /^『.*』$|(記|集|書|論|紀|抄|物語|日記|草子|絵巻|経)$/],
["org", /(党|組合|銀行|商会|会社|座|株仲間|省|庁|軍|幕府)$/]
];
function kindOf(word, sentence, tagged) {
var w = String(word || "");
if (tagged) return tagged;
if (/^[A-Za-z]/.test(w)) return "";
for (var i = 0; i < KIND_RULES.length; i++) if (KIND_RULES[i][1].test(w)) return KIND_RULES[i][0];
if (/^[゠-ヿ]+・[゠-ヿ・]+$/.test(w)) return "person"; // a foreign name: ペリー・マシュー …
if (sentence && /^[一-鿿々]{2,6}$/.test(w) && new RegExp("「" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "」(?:は|が|らは|らが|と|も)").test(sentence)) return "person";
return "";
}
function likeness(answer, other, kinds) {
var a = String(answer), b = String(other);
if (!b || a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return -Infinity;
var score = 0;
// The same kind first; a different known kind is never a choice.
var ka = kinds && kinds.answer, kb = kinds && kinds.other;
if (ka && kb) { if (ka !== kb) return -Infinity; score += 6; }
else if (ka === "person" && !kb) score -= 2;
if (scriptOf(a) === scriptOf(b)) score += 3;
score -= Math.min(4, Math.abs(a.length - b.length));
for (var n = Math.min(3, a.length - 1, b.length - 1); n >= 1; n--) if (a.slice(-n) === b.slice(-n)) { score += n * 2; break; }
if (scriptOf(a) === "en" && a.split(" ").length === b.split(" ").length) score += 2;
return score;
}
function buildOptions(sheet, index, word, entry, count, allWords) {
var seen = {};
// Each word of the sheet with its kind (the AI's tag, its ending, or its sentence); other words by their ending.
var text = String(sheet.text || ""), tags = sheet.kinds && typeof sheet.kinds === "object" ? sheet.kinds : {};
var sentenceOf = function (w) { return text.split(/(?<=[。．！？!?\n])/).find(function (t) { return t.indexOf("「" + w + "」") >= 0; }) || ""; };
var tagOf = function (w) { return Object.prototype.hasOwnProperty.call(tags, w) && typeof tags[w] === "string" ? tags[w] : ""; };
var kindCache = {};
var kindFor = function (w) { if (!Object.prototype.hasOwnProperty.call(kindCache, w)) kindCache[w] = kindOf(w, sentenceOf(w), tagOf(w)); return kindCache[w]; };
var mine = kindFor(word);
// A word printed in the question's own sentence is never a choice: it is already on the card, as another word of
// the same sentence (「ナイフ形石器」や「尖頭器」を…), so it can only read as a broken question (10.259).
var stem = sentenceOf(word).replace(/「([^」]+)」/g, "$1");
function like(v) { return likeness(word, v, { answer: mine, other: kindFor(v) }); }
function usable(v) { v = String(v || "").trim(); return v && v!== word &&!seen[v] && !(stem && stem.indexOf(v) >= 0) && like(v) > -Infinity? (seen[v] = 1, v): null; }
var ai = shuffle(((sheet.choices || {})[word] || []).map(usable).filter(Boolean));
var need = Math.max(0, count - 1) - ai.length;
var fill = [];
if (need > 0) {
// The sheet's other words first, then the word book's; each list sorted by likeness (ties in random order).
var pool = [];
// (10.335) In a table, the words of the same column come first (a meaning is asked with other meanings).
var cols = maskColumns(text), myCol = cols[word];
shuffle(allWords).forEach(function (v) { pool.push({ v: v, s: like(v) + 1 + (myCol && cols[v] === myCol ? 3 : 0) }); });
if (entry) shuffle(Array.from(index.byWord.values())).forEach(function (e) { if (e.book === entry.book) pool.push({ v: e.word.word, s: like(e.word.word) }); });
pool.sort(function (x, y) { return y.s - x.s; });
for (var i = 0; i < pool.length && fill.length < need; i++) { var u = usable(pool[i].v); if (u) fill.push(u); }
}
return shuffle([word].concat(ai.slice(0, Math.max(0, count - 1)), fill));
}
window.StudySheetOptions = { likeness: likeness, kindOf: kindOf };
// The question for one word: only the sentence it is in, cut around the blank when still long (10.245). The other
// words of the sentence are shown as they are (10.246: hiding them all as ■■ left a sentence with many answers
// unreadable); questions come one at a time, so no other question is on screen to give an answer away. The word
// itself, written again plainly in the sentence, is hidden.
var QUIZ_MAX = 60, QUIZ_SIDE = 26;
function quizContext(line, word, prevLine) {
var mark = "\u0000";
var splitS = function (s) { return String(s || "").split(/(?<=[。．！？!?])|(?<=\.)\s+/); };
var sentences = splitS(line);
var si = sentences.findIndex(function (t) { return t.indexOf("「" + word + "」") >= 0; });
if (si < 0) { sentences = [String(line || "")]; si = 0; }
else if (si === 0 && prevLine) { var ps = splitS(prevLine).filter(function (t) { return t.trim(); }); if (ps.length) { sentences = ps.concat(sentences); si += ps.length; } }
var plain = function (s) { return String(s).replace(/「([^」]+)」/g, "$1"); };
// A sentence that only points back (「これを…という」「…はその代表例である」) cannot be answered on its own:
// take the sentence before it too, until the card can stand alone (10.259). A short sentence that names its
// subject and says what it did (「松平定信が寛政の改革を行った」) stands alone and is left as it is.
var pointsBack = function (s) { s = plain(s).trim(); return /^(これ|それ|あれ)(は|が|を|に|も)/.test(s) || /その(代表|結果|ため|もの|こと|一つ|ひとつ|際|ころ|時代|よう)/.test(s) || s.length < 12; };
var start = si;
for (var guard = 0; guard < 2 && start > 0 && pointsBack(sentences[start]); guard++) start--;
var sentence = sentences.slice(start, si + 1).join("");
var at = sentence.indexOf("「" + word + "」");
var text = at >= 0 ? sentence.slice(0, at) + mark + sentence.slice(at + word.length + 2) : sentence;
text = text.replace(/「([^」]+)」/g, "$1");
var w = String(word || "");
if (w.length >= 2) {
var re = /^[A-Za-z][A-Za-z' -]*$/.test(w) ? new RegExp("\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi") : new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
text = text.replace(re, "■■");
}
text = text.replace(/\s+/g, " ").trim();
var pos = text.indexOf(mark);
if (pos >= 0 && text.length > QUIZ_MAX) {
var from = Math.max(0, pos - QUIZ_SIDE), to = Math.min(text.length, pos + 1 + QUIZ_SIDE);
text = (from > 0 ? "…" : "") + text.slice(from, to).trim() + (to < text.length ? "…" : "");
}
return text.replace(mark, "（　　）");
}
// ---- Test records (10.253): a test stopped half way, and the results so far, per sheet ----
// aiglish_sheet_tests_<id>: { sheetId: { run: { h, count, at, score, ms, mode, questions: [{ word, context, group, options,
//   picked }] }, history: [{ at, ok, total, pct, ms, mode, wrong: [word] }] } }   (in the cloud save; 30 results a sheet)
// `h` is the sheet's text hash: a test saved before the text changed is not resumed.
var testsKey = function () { return "aiglish_sheet_tests_" + uid(); };
function textHash(t) { var h = 5381; t = String(t || ""); for (var i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function readTests() {
try { var v = JSON.parse(localStorage.getItem(testsKey()) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (e) { return {}; }
}
function testsOf(sheetId) {
var all = readTests();
var t = Object.prototype.hasOwnProperty.call(all, sheetId) && all[sheetId] && typeof all[sheetId] === "object" ? all[sheetId] : {};
var history = Array.isArray(t.history) ? t.history.filter(function (x) { return x && Number.isFinite(x.pct); }) : [];
// (10.325) How many times the sheet was worked on, shown in the list: finished tests (`done`, not cut at 30 like the
// history; a record from before counts its history) and openings in which ○△✕ were given (`practice`); `last` when.
var lastTest = history.length ? Number(history[history.length - 1].at) || 0 : 0;
return { run: t.run && Array.isArray(t.run.questions) ? t.run : null, history: history, done: Math.max(Number(t.done) || 0, history.length), practice: Math.max(0, Number(t.practice) || 0), last: Math.max(Number(t.last) || 0, lastTest) };
}
// The times worked on, for the list.
function triesOf(sheetId) { var t = testsOf(sheetId); return { n: t.done + t.practice, last: t.last }; }
// One more practice for this sheet: once per opening, when the first ○△✕ is given.
var practicedOpen = "";
function notePractice(sheetId) {
if (!sheetId || practicedOpen === sheetId) return;
practicedOpen = sheetId;
var t = testsOf(sheetId);
t.practice = (t.practice || 0) + 1;
t.last = Date.now();
writeTests(sheetId, t);
}
function writeTests(sheetId, value) {
if (oddKey(String(sheetId))) return;
var all = readTests();
all[sheetId] = { run: value.run || null, history: (value.history || []).slice(-30), done: Number(value.done) || 0, practice: Number(value.practice) || 0, last: Number(value.last) || 0, at: Date.now() };
// At most 200 sheets' records: the ones touched longest ago go first.
var ids = Object.keys(all);
if (ids.length > 200) ids.sort(function (a, b) { return (all[a].at || 0) - (all[b].at || 0); }).slice(0, ids.length - 200).forEach(function (id) { delete all[id]; });
try { localStorage.setItem(testsKey(), JSON.stringify(all)); } catch (e) {}
if (window.queueBackgroundSave) window.queueBackgroundSave();
}
// The test in progress, saved after every answer (stopping or closing the app keeps it).
function saveRun() {
if (!quiz) return;
var sheet = sheetById(quiz.sheetId);
if (!sheet) return;
tick();
var t = testsOf(quiz.sheetId);
t.run = quiz.graded ? null : { h: textHash(sheet.text), count: quiz.count, at: quiz.at, score: quiz.score, ms: quiz.ms, mode: quiz.mode, questions: quiz.questions.map(function (q) { return { word: q.word, context: q.context, group: q.group, options: q.options, picked: q.picked }; }) };
writeTests(quiz.sheetId, t);
}
// Time spent: counted while answering, a long pause (over 3 minutes) counts as 3 minutes.
function tick() { if (!quiz) return; var now = Date.now(); quiz.ms = (quiz.ms || 0) + Math.min(180000, Math.max(0, now - (quiz.tick || now))); quiz.tick = now; }
function savedRun(sheet) {
var run = testsOf(sheet.id).run;
if (!run || run.h !== textHash(sheet.text) || !run.questions.length) return null;
var answered = run.questions.filter(function (q) { return q && q.picked; }).length;
return { run: run, answered: answered }; // all answered: stopped before 結果を見る, the results come next
}
function resumeQuiz(sheet, index) {
var saved = savedRun(sheet);
if (!saved) return startQuiz(sheet, index);
var r = saved.run;
quiz = { sheetId: sheet.id, count: r.count, mode: r.mode === "wrong" ? "wrong" : "all", at: Math.min(Math.max(0, r.at | 0), r.questions.length - 1), score: r.score | 0, ms: Number(r.ms) || 0, tick: Date.now(), graded: false,
questions: r.questions.map(function (q) { return { word: String(q.word), context: String(q.context || ""), group: String(q.group || ""), options: Array.isArray(q.options) ? q.options.map(String) : [String(q.word)], picked: q.picked ? String(q.picked) : null, entry: lookupWord(index, String(q.word)) }; }) };
// Stopped on an answered question: go on to the next one.
if (quiz.questions[quiz.at].picked) nextQuiz();
// (A run saved with an unanswered question before its place: go back to the first one left.)
var left = quiz.questions.findIndex(function (q) { return !q.picked; });
if (!quiz.graded && left >= 0 && left < quiz.at) quiz.at = left;
}
// The results: the score kept with the ones before (for the graph and the comparison).
function finishQuiz() {
tick();
var total = quiz.questions.length;
var wrong = quiz.questions.filter(function (q) { return q.picked !== q.word; }).map(function (q) { return q.word; });
var t = testsOf(quiz.sheetId);
var before = t.history.filter(function (x) { return x.mode !== "wrong"; });
quiz.previous = before.length ? before[before.length - 1] : null;
quiz.best = before.reduce(function (m, x) { return Math.max(m, x.pct); }, -1);
quiz.result = { at: Date.now(), ok: quiz.score, total: total, pct: total ? Math.round(quiz.score / total * 100) : 0, ms: Math.round(quiz.ms || 0), mode: quiz.mode, wrong: wrong.slice(0, 100) };
t.history.push(quiz.result);
t.done = (t.done || 0) + 1;
t.last = quiz.result.at;
t.run = null;
writeTests(quiz.sheetId, t);
}
function startQuiz(sheet, index, only) {
var count = quizCount();
var seen = {}, words = [];
masksOf(sheet.text).forEach(function (w) { if (!seen[w]) { seen[w] = 1; words.push(w);} });
// "間違えた問題だけ": only these words are asked (the choices still come from the whole sheet).
var asked = only && only.length ? words.filter(function (w) { return only.indexOf(w) >= 0; }) : words;
var lines = String(sheet.text).split(/\r?\n/);
// (10.335) A table row is asked with its headings (「単語：apple ／ 意味：＿＿」), and without the row above.
var tbl = tableLines(lines);
var rowText = function (li) { return rowTextOf(lines, tbl, li); };
var questions = asked.map(function (w) {
var li = lines.findIndex(function (l) { return l.indexOf("「" + w + "」") >= 0;});
var line = li >= 0 ? (tbl[li] ? rowText(li) : lines[li]) : "";
var context = quizContext(line, w, li > 0 && !tbl[li] ? lines[li - 1] : "");
var entry = lookupWord(index, w);
var sentence = String(line).split(/(?<=[。．！？!?])|(?<=\.)\s+/).find(function (t) { return t.indexOf("「" + w + "」") >= 0;}) || "";
return { word: w, entry: entry, context: context, group: li + ":" + sentence, options: buildOptions(sheet, index, w, entry, count, words), picked: null };
});
quiz = { sheetId: sheet.id, count: count, mode: only && only.length ? "wrong" : "all", questions: spread(shuffle(questions)), at: 0, graded: false, score: 0, ms: 0, tick: Date.now() };
saveRun();
}
// Questions from the same sentence do not come one after another (the one just answered would show the next one's
// answer): each next question is taken from another sentence while there is one.
// (The next one comes from the sentence with the most questions left, other than the last one's: that keeps a sentence
// with many questions from piling up at the end.)
function spread(list) {
var rest = list.slice(), out = [];
var left = function (g) { return rest.filter(function (q) { return q.group === g;}).length;};
while (rest.length) {
var last = out.length ? out[out.length - 1].group : null, best = -1;
rest.forEach(function (q, i) { if (q.group !== last && (best < 0 || left(q.group) > left(rest[best].group))) best = i;});
out.push(rest.splice(best >= 0 ? best : 0, 1)[0]);
}
return out;
}
// 10.277: 「わからない」 — counted as wrong (✕), never one of the choices.
var DONT_KNOW = "\u2063わからない";
// 10.277: the words of the question that are in a word book, underlined; a tap opens the word in its word book (the test
// is kept: 「続きから」 goes on where it was). Japanese headwords are found as they are, the longer first; English words
// by lookupWord (forms included).
function linkWords(text, index, skip) {
var frag = document.createDocumentFragment();
if (!index) { frag.appendChild(document.createTextNode(text)); return frag; }
if (!index.jaKeys) index.jaKeys = Array.from(index.byWord.keys()).filter(function (k) { return k.length >= 2 && /[^\x00-\x7F]/.test(k); }).sort(function (a, b) { return b.length - a.length; });
var hits = [];
index.jaKeys.forEach(function (k) {
if (k === skip) return;
var at = text.indexOf(k);
while (at >= 0) { hits.push({ s: at, e: at + k.length, entry: index.byWord.get(k) }); at = text.indexOf(k, at + k.length); }
});
var re = /[A-Za-z][A-Za-z'-]{1,}/g, m;
while ((m = re.exec(text))) {
if (m[0] === skip) continue;
var entry = lookupWord(index, m[0]);
if (entry) hits.push({ s: m.index, e: m.index + m[0].length, entry: entry });
}
hits.sort(function (a, b) { return a.s - b.s || (b.e - b.s) - (a.e - a.s); });
var last = 0;
hits.forEach(function (h) {
if (h.s < last) return; // (overlapping: the earlier, longer one is kept)
if (h.s > last) frag.appendChild(document.createTextNode(text.slice(last, h.s)));
var link = el("button", "sheet-quiz-link", text.slice(h.s, h.e));
link.type = "button";
link.title = "単語帳で開く（" + h.entry.bookName + "）";
link.onclick = function () { if (quiz) saveRun(); openInBook(h.entry); };
frag.appendChild(link);
last = h.e;
});
if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
return frag;
}
// One question answered: marked at once (and rated in its word book), then the next one.
function answerQuiz(q, opt) {
if (q.picked) return;
q.picked = opt;
var correct = opt === q.word;
if (correct) quiz.score++;
if (q.entry) rateWord(q.entry, correct ? "ok" : "bad");
var qs = sheetById(quiz.sheetId);
if (qs) { setMark(qs, q.word, correct ? "ok" : "bad", true); persist(qs); }
saveRun();
}
function nextQuiz() {
if (quiz.at < quiz.questions.length - 1) { quiz.at++; saveRun(); }
else if (!quiz.graded) { quiz.graded = true; finishQuiz(); }
}
window.StudySheetQuiz = { context: quizContext, spread: spread };
function renderQuiz(r, sheet, index) {
preferBook = sheet && sheet.book || "";
r.innerHTML = "";
var head = el("div", "sheet-detail-head");
var back = el("button", "sheet-btn");
back.type = "button";
back.append(icon("chevron-left"), document.createTextNode(quiz.graded ? " 戻る" : " 中断"));
// Stopping keeps the test: 「続きから」 on the sheet starts it again where it was.
back.onclick = function () { if (!quiz.graded) saveRun(); quiz = null; window.renderStudySheets(); };
var title = el("span", "sheet-title", "テスト：" + (sheet.title || "無題のシート"));
head.append(back, title);
r.appendChild(head);
var bar = el("div", "sheet-toolbar");
var label = el("span", "sheet-count", "選択肢の数");
var sel = document.createElement("select");
sel.className = "sheet-select";
[2, 3, 4, 5, 6].forEach(function (n) {
var o = document.createElement("option");
o.value = String(n);
o.textContent = n + "択";
if (n === quiz.count) o.selected = true;
sel.appendChild(o);
});
sel.onchange = function () {
localStorage.setItem("aiglish_sheet_quiz_count", sel.value);
startQuiz(sheet, index);
window.renderStudySheets();
};
var prog = el("span", "sheet-count", quiz.graded ? "おわり" : (quiz.at + 1) + " / " + quiz.questions.length + " 問目");
bar.append(label, sel, prog);
r.appendChild(bar);
// One question card. `done`: answered (the right choice and a wrong pick are shown).
function card(q, qi, done) {
var box = el("div", "sheet-quiz-q");
var qh = el("div", "sheet-quiz-qh");
qh.append(el("span", "sheet-quiz-no", "Q" + (qi + 1)));
if (done) qh.append(el("span", "sheet-quiz-mark " + (q.picked === q.word? "is-ok": "is-bad"), q.picked === q.word? "○ 正解": q.picked === DONT_KNOW ? "× わからない" : (q.picked? "× 不正解": "× 未回答")));
if (q.entry) qh.append(el("span", "sheet-chip-book", q.entry.bookName));
box.appendChild(qh);
var ctx = el("p", "sheet-quiz-context");
ctx.appendChild(linkWords(done ? q.context.replace("（　　）", "（" + q.word + "）") : q.context, index, done ? null : q.word));
box.appendChild(ctx);
var opts = el("div", "sheet-quiz-opts");
q.options.forEach(function (opt) {
var b = el("button", "sheet-quiz-opt", opt);
b.type = "button";
if (q.picked === opt) b.classList.add("picked");
if (done && opt === q.word) b.classList.add("correct");
if (done && q.picked === opt && opt!== q.word) b.classList.add("wrong");
b.disabled = !!done;
b.onclick = function () { if (!q.picked) { answerQuiz(q, opt); window.renderStudySheets(); } };
opts.appendChild(b);
});
// 「わからない」 (10.277): a ✕, as a wrong answer is.
if (!done) {
var dk = el("button", "sheet-quiz-opt sheet-quiz-dk", "わからない");
dk.type = "button";
dk.onclick = function () { if (!q.picked) { answerQuiz(q, DONT_KNOW); window.renderStudySheets(); } };
opts.appendChild(dk);
}
box.appendChild(opts);
return box;
}
var foot = el("div", "sheet-quiz-foot");
if (!quiz.graded) {
var q = quiz.questions[quiz.at];
r.appendChild(card(q, quiz.at, !!q.picked));
if (q.picked) {
var next = el("button", "sheet-btn sheet-btn-primary sheet-quiz-grade", quiz.at < quiz.questions.length - 1 ? "次へ" : "結果を見る");
next.type = "button";
next.onclick = function () { nextQuiz(); window.renderStudySheets(); };
foot.appendChild(next);
}
} else {
var res = quiz.result || { ok: quiz.score, total: quiz.questions.length, pct: 0, ms: 0, wrong: [] };
var banner = el("div", "sheet-quiz-score sheet-quiz-result");
banner.append(el("span", "sheet-quiz-pct", res.pct + "%"), el("span", "sheet-quiz-of", "正解 " + res.ok + " / " + res.total + (res.ms ? " ・ " + duration(res.ms) : "") + (quiz.mode === "wrong" ? " ・ 間違えた問題だけ" : "")));
// Compared with the test before (whole tests only) and the best so far.
if (quiz.mode !== "wrong" && quiz.previous) {
var diff = res.pct - quiz.previous.pct;
banner.append(el("span", "sheet-quiz-diff " + (diff > 0 ? "is-up" : diff < 0 ? "is-down" : ""), "前回 " + quiz.previous.pct + "% → 今回 " + res.pct + "%（" + (diff > 0 ? "+" : "") + diff + "）"));
}
if (quiz.mode !== "wrong" && quiz.best >= 0) banner.append(el("span", "sheet-quiz-best", res.pct > quiz.best ? "自己ベスト更新！" : "自己ベスト " + quiz.best + "%"));
r.append(banner);
var hist = testsOf(quiz.sheetId).history.filter(function (x) { return x.mode !== "wrong"; });
if (hist.length >= 2) r.appendChild(scoreChart(hist));
r.appendChild(el("p", "sheet-hint", "単語帳にある語は、正解=⚪︎・不正解=✕として単語帳に反映しました。"));
// The questions answered wrong first; all of them on request.
var wrongQs = quiz.questions.filter(function (q) { return q.picked !== q.word; });
r.appendChild(el("p", "sheet-section-label", wrongQs.length ? "間違えた問題（" + wrongQs.length + "）" : "全問正解です"));
wrongQs.forEach(function (q) { r.appendChild(card(q, quiz.questions.indexOf(q), true)); });
if (wrongQs.length < quiz.questions.length) {
var showAll = el("button", "sheet-btn sheet-quiz-all", "全問を見る");
showAll.type = "button";
showAll.onclick = function () {
showAll.remove();
quiz.questions.forEach(function (q, qi) { if (q.picked === q.word) foot.before(card(q, qi, true)); });
};
r.appendChild(showAll);
}
var again = el("button", "sheet-btn", "もう一度");
again.type = "button";
again.onclick = function () { startQuiz(sheet, index); window.renderStudySheets(); };
if (wrongQs.length) {
var retry = el("button", "sheet-btn sheet-quiz-retry", "間違えた問題だけ");
retry.type = "button";
retry.onclick = function () { startQuiz(sheet, index, wrongQs.map(function (q) { return q.word; })); window.renderStudySheets(); };
foot.append(retry);
}
var done = el("button", "sheet-btn sheet-btn-primary", "シートに戻る");
done.type = "button";
done.onclick = function () { quiz = null; window.renderStudySheets(); };
foot.append(again, done);
}
r.appendChild(foot);
}

function duration(ms) { var s = Math.round(ms / 1000); return s < 60 ? s + "秒" : Math.floor(s / 60) + "分" + (s % 60 ? (s % 60) + "秒" : ""); }
// The scores of the whole tests, oldest to newest (the last 20), as a line on a 0–100% grid. Numbers only go into it.
function scoreChart(list) {
var pts = list.slice(-20), W = 300, H = 120, L = 28, R = 8, T = 10, B = 18;
var x = function (i) { return L + (pts.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (pts.length - 1)); };
var y = function (p) { return T + (100 - Math.max(0, Math.min(100, p))) * (H - T - B) / 100; };
var NS = "http://www.w3.org/2000/svg";
var svg = document.createElementNS(NS, "svg");
svg.setAttribute("viewBox", "0 0 " + W + " " + H);
svg.setAttribute("class", "sheet-chart");
svg.setAttribute("role", "img");
svg.setAttribute("aria-label", "正答率の記録：" + pts.map(function (p) { return p.pct + "%"; }).join("、"));
var add = function (tag, attrs, text) { var n = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { n.setAttribute(k, String(attrs[k])); }); if (text != null) n.textContent = text; svg.appendChild(n); return n; };
[0, 50, 100].forEach(function (g) { add("line", { x1: L, x2: W - R, y1: y(g), y2: y(g), class: "sheet-chart-grid" }); add("text", { x: L - 4, y: y(g) + 3, "text-anchor": "end", class: "sheet-chart-axis" }, g + "%"); });
add("polyline", { points: pts.map(function (p, i) { return x(i) + "," + y(p.pct); }).join(" "), class: "sheet-chart-line" });
pts.forEach(function (p, i) {
add("circle", { cx: x(i), cy: y(p.pct), r: i === pts.length - 1 ? 4 : 3, class: "sheet-chart-dot" + (i === pts.length - 1 ? " is-last" : "") });
if (i === pts.length - 1 || pts.length <= 8) add("text", { x: x(i), y: y(p.pct) - 7, "text-anchor": "middle", class: "sheet-chart-label" }, p.pct + "%");
});
add("text", { x: L, y: H - 4, class: "sheet-chart-axis" }, "1回目");
if (pts.length > 1) add("text", { x: W - R, y: H - 4, "text-anchor": "end", class: "sheet-chart-axis" }, (list.length) + "回目");
var box = el("div", "sheet-chart-box");
box.appendChild(svg);
return box;
}
// 記録: the graph, the recent results and the words missed most often.
function historyDialog(sheet) {
var hist = testsOf(sheet.id).history;
var modal = window.openLibraryDialog("記録：" + (sheet.title || "無題のシート"), '<div data-sheet-history></div><div class="library-editor-actions"><button type="button" data-library-close>閉じる</button></div>');
var box = modal.querySelector("[data-sheet-history]");
var whole = hist.filter(function (x) { return x.mode !== "wrong"; });
if (!hist.length) { box.appendChild(el("p", "sheet-hint", "まだ記録がありません。テストを最後まで解くと、ここに残ります。")); return; }
if (whole.length) {
var best = whole.reduce(function (m, x) { return Math.max(m, x.pct); }, 0), avg = Math.round(whole.reduce(function (a, x) { return a + x.pct; }, 0) / whole.length);
box.appendChild(el("p", "sheet-history-sum", whole.length + "回 ・ 最高 " + best + "% ・ 平均 " + avg + "% ・ 前回 " + whole[whole.length - 1].pct + "%"));
box.appendChild(scoreChart(whole));
}
// The words missed most (in the last 10 results).
var miss = {};
hist.slice(-10).forEach(function (x) { (x.wrong || []).forEach(function (w) { if (typeof w === "string" && !oddKey(w)) miss[w] = (miss[w] || 0) + 1; }); });
var top = Object.keys(miss).sort(function (a, b) { return miss[b] - miss[a]; }).slice(0, 8);
if (top.length) {
box.appendChild(el("p", "sheet-section-label", "よく間違える語"));
var chips = el("div", "sheet-history-miss");
top.forEach(function (w) { chips.appendChild(el("span", "sheet-history-chip", w + " ×" + miss[w])); });
box.appendChild(chips);
}
box.appendChild(el("p", "sheet-section-label", "最近の結果"));
var list = el("ol", "sheet-history-list");
hist.slice(-10).reverse().forEach(function (x) {
var d = new Date(x.at);
list.appendChild(el("li", "", (d.getMonth() + 1) + "/" + d.getDate() + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") + "　" + x.pct + "%（" + x.ok + "/" + x.total + "）" + (x.ms ? "　" + duration(x.ms) : "") + (x.mode === "wrong" ? "　間違えた問題だけ" : "")));
});
box.appendChild(list);
}

// Opening a word in its book (10.279): the same way as the site search (the book opens at the word, the word is
// shown in the middle and flashes), and a 「暗記シートに戻る」 button brings back the sheet or test where it was.
// (10.281) The late fallback is for this jump only, while the word book is still on screen: going back or to another
// tab first cancels it (it would open the word's card over an unrelated screen).
var jumpSeq = 0;
function jumpLive(seq) {
return seq === jumpSeq && (typeof currentActiveTabId === "undefined" || currentActiveTabId === "vocab");
}
function openInBook(entry) {
var back = { y: window.scrollY || 0 };
var seq = ++jumpSeq;
var fallback = function () {
if (window.openWordPopoverFromVocab && entry.word) {
try { window.openWordPopoverFromVocab(null, entry.word, entry.word.word);} catch (e) {}
}
};
try {
if (window.SiteSearch && window.SiteSearch.jump && entry.book) {
Promise.resolve(window.SiteSearch.jump({ book: entry.book, num: entry.num })).then(function () {
centerCard(entry.num, fallback, seq);
}, function () { if (jumpLive(seq)) fallback(); });
} else {
if (window.switchTab) window.switchTab("vocab");
setTimeout(function () { centerCard(entry.num, fallback, seq); }, 400);
}
showReturn(back);
} catch (e) { fallback();}
}
// The word is not there after all (the book did not load, 10.279): its card is shown over the page instead.
function centerCard(num, missing, seq) {
var tries = 0;
(function attempt() {
if (!jumpLive(seq)) return;
var card = document.querySelector('#vocabListContainer .word-row-container[data-word-num="' + String(num).replace(/"/g, "") + '"]') || document.querySelector('[data-word-num="' + String(num).replace(/"/g, "") + '"]');
if (card) { card.scrollIntoView({ block: "center" }); return; }
if (++tries <= 14) setTimeout(attempt, 150);
else if (missing) missing();
})();
}
var returnBtn = null, returnWatch = false;
function hideReturn() { if (returnBtn) { returnBtn.remove(); returnBtn = null; } }
function showReturn(back) {
hideReturn();
returnBtn = el("button", "sheet-return-btn");
returnBtn.type = "button";
returnBtn.append(icon("chevron-left"), document.createTextNode(quiz && !quiz.graded ? " テストに戻る" : " 暗記シートに戻る"));
returnBtn.onclick = function () {
jumpSeq++;
hideReturn();
if (window.switchTab) window.switchTab("reader");
if (window.switchReaderSubTab) window.switchReaderSubTab("sheet");
else window.renderStudySheets();
var n = 0;
(function restore() {
window.scrollTo(0, back.y);
if (++n < 4) setTimeout(restore, 120);
})();
};
document.body.appendChild(returnBtn);
refreshIcons();
if (!returnWatch && window.onTabChange) {
returnWatch = true;
// Going anywhere but the word book (by the menu) puts the button away.
window.onTabChange(function (tab) { if (tab !== "vocab") { jumpSeq++; hideReturn(); } });
}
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
