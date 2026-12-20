// ノートの画面 (10.259): the list of notes and the editor (study-notes.js keeps the data).
(function () {
  "use strict";
  const N = () => window.StudyNotes;
  let openId = null,
    savedRange = null,
    saveTimer = 0;
  const root = () => document.getElementById("studyNoteRoot");
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function icon(name, size) {
    const i = document.createElement("i");
    i.setAttribute("data-lucide", name);
    i.setAttribute("size", String(size || 15));
    return i;
  }
  const toast = (text, kind) => window.showToast && window.showToast(text, kind || "success");
  async function copy(text, button) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      try {
        document.execCommand("copy");
      } catch {}
      t.remove();
    }
    if (button) {
      const old = button.textContent;
      button.textContent = "コピーしました";
      setTimeout(() => (button.textContent = old), 1500);
    }
  }
  const dateText = (at) => (at ? new Date(at).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) + " " + new Date(at).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }) : "");

  window.renderStudyNotes = function () {
    const r = root();
    if (!r || !N()) return;
    // What was typed in the editor being replaced is saved first.
    if (editor.flush && r.querySelector(".note-editor")) editor.flush();
    const note = openId && N().raw().find((n) => n.id === openId);
    if (openId && !note) openId = null;
    if (note) editor(r, note);
    else list(r);
    window.initLucide && window.initLucide();
  };

  // ---- The list ----
  function list(r) {
    r.innerHTML = "";
    const head = el("div", "note-head");
    const add = el("button", "sheet-btn sheet-btn-primary");
    add.type = "button";
    add.append(icon("file-plus"), document.createTextNode(" 新しいノート"));
    add.onclick = () => {
      try {
        openId = N().create("無題のノート", "<p><br></p>");
        window.renderStudyNotes();
        setTimeout(() => r.querySelector(".note-title-input")?.select(), 50);
      } catch (e) {
        toast(e.message, "error");
      }
    };
    const ai = el("button", "sheet-btn");
    ai.type = "button";
    ai.append(icon("table-2"), document.createTextNode(" AIで表を作る"));
    ai.onclick = () => aiDialog();
    head.append(add, ai);
    r.appendChild(head);
    const items = N().notes();
    if (!items.length) {
      const empty = el("div", "sheet-empty");
      empty.append(
        el("p", "sheet-empty-title", "まだノートがありません"),
        el("p", "sheet-empty-text", "「新しいノート」で、表や色つきの文字でまとめられます。「AIで表を作る」のプロンプトをAIに渡して、返ってきた表を貼り付けることもできます。"),
      );
      r.appendChild(empty);
      return;
    }
    items.forEach((n) => {
      const wrap = el("div", "sheet-row-wrap");
      const row = el("button", "sheet-row");
      row.type = "button";
      const main = el("span", "sheet-row-main");
      main.append(el("span", "sheet-row-title", n.title || "無題のノート"), el("span", "sheet-row-meta", [dateText(n.updatedAt), N().preview(n.id).slice(0, 40)].filter(Boolean).join(" ・ ")));
      row.append(main);
      row.onclick = () => {
        openId = n.id;
        window.renderStudyNotes();
      };
      const del = el("button", "sheet-row-del");
      del.type = "button";
      del.append(icon("trash-2", 16));
      del.setAttribute("aria-label", (n.title || "無題のノート") + "を削除");
      del.onclick = () => confirmDelete(n);
      wrap.append(row, del);
      r.appendChild(wrap);
    });
  }
  function confirmDelete(n) {
    const modal = window.openLibraryDialog(
      "ノートを削除",
      '<p class="library-editor-hint"></p><div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button><button type="button" class="library-editor-danger" data-note-delete>削除</button></div>',
    );
    modal.querySelector(".library-editor-hint").textContent = "「" + (n.title || "無題のノート") + "」を削除します。元に戻せません。";
    modal.querySelector("[data-note-delete]").onclick = () => {
      N().remove(n.id);
      if (openId === n.id) openId = null;
      window.closeLibraryDialog();
      window.renderStudyNotes();
    };
  }
  function aiDialog() {
    const modal = window.openLibraryDialog(
      "AIで表を作る",
      '<p class="library-editor-hint">プロンプトをコピーして、いつものAIに「まとめたい内容」と一緒に渡してください。返ってきた表をノートに貼り付けると、そのまま表になります（**太字** の語は太字に）。</p><pre class="note-prompt"></pre><div class="library-editor-actions"><button type="button" data-library-close>閉じる</button><button type="button" class="library-editor-primary" data-note-copy>プロンプトをコピー</button></div>',
    );
    modal.querySelector(".note-prompt").textContent = N().AI_PROMPT;
    modal.querySelector("[data-note-copy]").onclick = (e) => copy(N().AI_PROMPT, e.currentTarget);
  }

  // ---- The editor ----
  const COLORS = [["#f1f5f9", "標準"], ["#f87171", "赤"], ["#60a5fa", "青"], ["#34d399", "緑"], ["#fbbf24", "黄"], ["#c084fc", "紫"]];
  const MARKS = [["#fde68a", "黄"], ["#fbcfe8", "ピンク"], ["#bbf7d0", "緑"], ["#bfdbfe", "水色"], ["", "なし"]];
  function editor(r, note) {
    r.innerHTML = "";
    const head = el("div", "sheet-detail-head note-editor-head");
    const back = el("button", "sheet-btn");
    back.type = "button";
    back.append(icon("chevron-left"), document.createTextNode(" 一覧"));
    back.onclick = () => {
      flush();
      openId = null;
      window.renderStudyNotes();
    };
    const title = el("input", "note-title-input");
    title.type = "text";
    title.maxLength = 80;
    title.value = note.title || "";
    title.placeholder = "タイトル";
    title.setAttribute("aria-label", "ノートのタイトル");
    title.oninput = () => {
      note.title = title.value.trim().slice(0, 80) || "無題のノート";
      note.updatedAt = Date.now();
      N().saveList();
    };
    const more = el("button", "sheet-btn");
    more.type = "button";
    more.append(icon("more-horizontal"));
    more.setAttribute("aria-label", "ノートのメニュー");
    more.onclick = () => menu(note);
    head.append(back, title, more);
    r.appendChild(head);

    const bar = el("div", "note-toolbar");
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "書式");
    const box = el("div", "note-editor");
    box.contentEditable = "true";
    box.setAttribute("role", "textbox");
    box.setAttribute("aria-multiline", "true");
    box.setAttribute("aria-label", "ノートの本文");
    box.spellcheck = false;
    box.innerHTML = N().bodyOf(note.id) || "<p><br></p>";
    const status = el("p", "note-status", "");
    const chip = el("div", "note-word-chip");
    chip.hidden = true;

    // Keeps the selection when a toolbar button is pressed (a tap would otherwise move the caret out).
    const keep = () => {
      const sel = getSelection();
      if (sel.rangeCount && box.contains(sel.anchorNode)) savedRange = sel.getRangeAt(0).cloneRange();
    };
    const restore = () => {
      box.focus({ preventScroll: true });
      if (savedRange) {
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(savedRange);
      }
    };
    const run = (cmd, value) => {
      restore();
      try {
        document.execCommand("styleWithCSS", false, true);
      } catch {}
      document.execCommand(cmd, false, value);
      keep();
      changed();
    };
    const tool = (label, aria, fn, cls) => {
      const b = el("button", "note-tool" + (cls ? " " + cls : ""));
      b.type = "button";
      if (typeof label === "string") b.textContent = label;
      else b.append(label);
      b.setAttribute("aria-label", aria);
      b.title = aria;
      b.addEventListener("pointerdown", (e) => e.preventDefault());
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.onclick = (e) => fn(e, b);
      bar.appendChild(b);
      return b;
    };
    tool(el("b", "", "B"), "太字", () => run("bold"));
    tool(el("u", "", "U"), "下線", () => run("underline"));
    tool(icon("palette"), "文字の色", (e, b) => palette(b, COLORS, (c) => run("foreColor", c)));
    tool(icon("highlighter"), "マーカー", (e, b) => palette(b, MARKS, (c) => run(document.queryCommandSupported?.("hiliteColor") ? "hiliteColor" : "backColor", c || "transparent")));
    tool("見出し", "見出し", () => {
      const block = currentBlock();
      run("formatBlock", block && /^H[23]$/.test(block.tagName) ? "p" : "h2");
    });
    tool(icon("list"), "箇条書き", () => run("insertUnorderedList"));
    tool(icon("table"), "表を入れる", (e, b) => tableMenu(b));
    tool(icon("book-open"), "単語帳にリンク", () => linkWord());
    tool("計算", "表の計算", () => calcButton());

    // ---- (10.339) 表の計算: a cell that starts with "=" shows its result (note-calc.js); tapped, it shows the formula
    // again with a guide (the cell's address, the columns, what is being typed, quick commands). Only the formula is
    // saved: the result and the marks on the cell are dropped by clean().
    const calc = el("div", "note-calc-panel");
    calc.hidden = true;
    bar.appendChild(calc);
    // (null: the day's seed, the same as a 暗記シート made from the note; 引き直す sets a new one)
    let calcSeed = null,
      calcOpen = false,
      calcCell = null;
    const NC = () => window.NoteCalc;
    const QUICK = ["合計", "平均", "最大", "最小", "個数", "数える", "もし", "正答率", "順位", "棒"];
    const findFunc = (name) => {
      const up = String(name || "").toUpperCase();
      return NC()?.FUNCS.find((f) => f.name === name || f.alias.some((a) => a.toUpperCase() === up)) || null;
    };
    const cellText = (td) => td.textContent.replace(/\u200b/g, "").trim();
    function tableGrid(table) {
      const trs = [...table.querySelectorAll("tr")];
      return { trs, head: trs.filter((tr) => tr.parentNode.tagName === "THEAD").length, grid: trs.map((tr) => [...tr.children].map(cellText)) };
    }
    function recalc() {
      if (!NC()) return;
      box.querySelectorAll("table").forEach((table) => {
        const { trs, head, grid } = tableGrid(table);
        let res = null;
        if (grid.some((row) => row.some(NC().isFormula))) {
          try {
            res = NC().evalGrid(grid, calcSeed == null ? { head } : { head, seed: calcSeed });
          } catch (e) {
            res = null;
          }
        }
        trs.forEach((tr, ri) =>
          [...tr.children].forEach((td, ci) => {
            const x = res && res[ri] && res[ri][ci];
            // (written only when changed: this runs on every keystroke)
            const put = (name, value) => td.getAttribute(name) !== value && td.setAttribute(name, value);
            if (x) {
              if (!td.classList.contains("note-calc")) td.classList.add("note-calc");
              if (td.classList.contains("note-calc-error") !== !!x.error) td.classList.toggle("note-calc-error", !!x.error);
              // (a short answer — a number, a bar, ○ 達成 — stays on one line)
              const short = [...x.text].length <= 12;
              if (td.classList.contains("note-calc-short") !== short) td.classList.toggle("note-calc-short", short);
              // (an empty answer keeps a space, so the cell can still be tapped)
              put("data-result", x.text || "\u00a0");
              put("data-error", x.error || "");
            } else if (td.classList.contains("note-calc")) {
              td.classList.remove("note-calc", "note-calc-error", "note-calc-edit", "note-calc-short");
              td.removeAttribute("data-result");
              td.removeAttribute("data-error");
              if (!td.className) td.removeAttribute("class");
            }
          })
        );
      });
      markEditing();
    }
    function caretCell() {
      const sel = getSelection();
      let n = sel.rangeCount && box.contains(sel.anchorNode) ? sel.anchorNode : null;
      while (n && n !== box) {
        if (n.nodeType === 1 && /^(TD|TH)$/.test(n.tagName)) return n;
        n = n.parentNode;
      }
      return null;
    }
    // The cell with the caret shows its formula; the guide is open while it has one (or 計算 was pressed in it).
    function markEditing() {
      const cell = caretCell();
      box.querySelectorAll(".note-calc-edit").forEach((td) => td !== cell && td.classList.remove("note-calc-edit"));
      if (cell && cell.classList.contains("note-calc")) cell.classList.add("note-calc-edit");
      if (!cell) return void (calc.hidden = true);
      if (cell !== calcCell) calcOpen = false;
      calcCell = cell;
      const show = calcOpen || !!NC()?.startsWithEqual(cellText(cell));
      calc.hidden = !show;
      if (show) drawCalc();
    }
    // The cell's text replaced through the editor (so 元に戻す works, and a word being typed with the keyboard is not
    // put in twice); the caret at its end.
    function setCell(cell, text) {
      if (!cell || !cell.isConnected) return toast("表のマスを選んでから押してください。", "error");
      box.focus({ preventScroll: true });
      const sel = getSelection();
      const range = document.createRange();
      range.selectNodeContents(cell);
      sel.removeAllRanges();
      sel.addRange(range);
      if (text) document.execCommand("insertText", false, text);
      else document.execCommand("delete");
      // (an editor that did not take it: set directly)
      if (cellText(cell) !== text) {
        cell.textContent = text;
        const end = document.createRange();
        end.selectNodeContents(cell);
        end.collapse(false);
        sel.removeAllRanges();
        sel.addRange(end);
      }
      keep();
      calcCell = cell;
      calcOpen = true;
      changed();
    }
    const calcBtn = (label, fn, cls, aria) => {
      const b = el("button", "note-calc-chip" + (cls ? " " + cls : ""), label);
      b.type = "button";
      if (aria) b.setAttribute("aria-label", aria);
      b.addEventListener("pointerdown", (e) => e.preventDefault());
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.onclick = fn;
      return b;
    };
    // What is being typed: a command's name (its matches are offered), or inside a command's brackets (its help).
    function typing(text) {
      const body = String(text).replace(/^\s*[=＝]/, "");
      const word = /([A-Za-z\u3040-\u30ff\u3400-\u9fff々]+)$/.exec(body);
      const stack = [];
      let m;
      const re = /([A-Za-z\u3040-\u30ff\u3400-\u9fff々]*)\s*([(（])|([)）])/g;
      while ((m = re.exec(body))) {
        if (m[3]) stack.pop();
        else stack.push(m[1]);
      }
      return { word: word ? word[1] : "", inside: stack.length ? findFunc(stack[stack.length - 1]) : null };
    }
    function drawCalc() {
      const cell = calcCell;
      if (!cell || !cell.isConnected || !NC()) return (calc.hidden = true);
      const { trs, grid } = tableGrid(cell.closest("table"));
      const r = trs.indexOf(cell.parentNode),
        c = [...cell.parentNode.children].indexOf(cell),
        text = cellText(cell),
        formula = NC().isFormula(text),
        typingFormula = NC().startsWithEqual(text);
      calc.replaceChildren();
      const top = el("div", "note-calc-top");
      top.append(el("b", "", "このマス " + NC().address(r, c)));
      if (formula) {
        const err = cell.getAttribute("data-error");
        top.append(el("span", err ? "note-calc-err" : "note-calc-res", err ? "⚠ " + err : "答え " + (cell.getAttribute("data-result") || "")));
      } else top.append(el("span", "note-calc-hint", typingFormula ? "命令の名前を書くと、下に候補が出ます" : "「=」から書くと計算になります（例 =合計）"));
      calc.append(top);
      calc.append(el("div", "note-calc-cols", "列 " + (grid[0] || []).map((h, i) => NC().colName(i) + "=" + (h.replace(/^[=＝].*/, "式") || "（空）")).join("　")));
      const t = typing(text);
      const row = el("div", "note-calc-chips");
      const matches = typingFormula && t.word ? NC().FUNCS.filter((f) => [f.name].concat(f.alias).some((n) => n.toUpperCase().startsWith(t.word.toUpperCase()) && n.toUpperCase() !== t.word.toUpperCase())).slice(0, 8) : [];
      if (matches.length) {
        // (a name being typed: tapped, it is completed with its bracket)
        matches.forEach((f) => row.append(calcBtn(f.name, () => setCell(cell, text.slice(0, text.length - t.word.length) + f.name + (f.args ? "(" : "")), "", f.name + "を入れる")));
      } else if (t.inside) {
        calc.append(el("div", "note-calc-help", t.inside.name + "(" + t.inside.args + ") … " + t.inside.desc + "　例 " + t.inside.ex));
        ["上", "左", "列"].forEach((w) => row.append(calcBtn(w, () => setCell(cell, text + w))));
        (grid[0] || []).forEach((h) => h && !NC().isFormula(h) && row.append(calcBtn("[" + h + "]", () => setCell(cell, text + "[" + h + "]"))));
        row.append(calcBtn(")", () => setCell(cell, text + ")"), "note-calc-chip-op"));
      } else {
        QUICK.map(findFunc).filter(Boolean).forEach((f) => row.append(calcBtn(f.name, () => setCell(cell, f.ex), "", f.name + "の式を入れる")));
      }
      calc.append(row);
      const foot = el("div", "note-calc-chips");
      foot.append(calcBtn("使い方とぜんぶの命令", () => guideDialog(), "note-calc-chip-more"));
      if (/選ぶ|ランダム|PICK|RAND/i.test(text)) foot.append(calcBtn("引き直す", () => { calcSeed = String(Math.random()); recalc(); }));
      if (typingFormula) foot.append(calcBtn("式を消す", () => setCell(cell, "")));
      calc.append(foot);
    }
    function calcButton() {
      keep();
      const cell = currentCell();
      if (!cell) return guideDialog();
      calcCell = cell;
      calcOpen = true;
      calc.hidden = false;
      drawCalc();
    }
    // A sample table with formulas, to see how it works.
    const SAMPLE =
      "<table><thead><tr><th>科目</th><th>点数</th><th>目標</th><th>グラフ</th><th>判定</th></tr></thead><tbody>" +
      "<tr><td>英語</td><td>82</td><td>80</td><td>=棒([点数],100)</td><td>=もし([点数]>=[目標],\"○ 達成\",\"あと\"&[目標]-[点数])</td></tr>" +
      "<tr><td>数学</td><td>64</td><td>75</td><td>=棒([点数],100)</td><td>=もし([点数]>=[目標],\"○ 達成\",\"あと\"&[目標]-[点数])</td></tr>" +
      "<tr><td>国語</td><td>91</td><td>85</td><td>=棒([点数],100)</td><td>=もし([点数]>=[目標],\"○ 達成\",\"あと\"&[目標]-[点数])</td></tr>" +
      "<tr><td>合計</td><td>=合計</td><td>=合計</td><td></td><td>=数える(上,\"○ 達成\")&\"科目 達成\"</td></tr>" +
      "<tr><td>平均</td><td>=四捨五入(平均([点数]),1)</td><td></td><td></td><td>=偏差値(B2,B2:B4)</td></tr>" +
      "</tbody></table><p><br></p>";
    function guideDialog() {
      const modal = window.openLibraryDialog(
        "表の計算",
        '<p class="library-editor-hint">表のマスに「=」から書くと、計算した答えが出ます。答えのマスをタップすると、式に戻って直せます。下の命令を押すと、選んでいたマスに入ります。</p><div class="note-calc-guide"></div><div class="library-editor-actions"><button type="button" data-library-close>閉じる</button><button type="button" class="library-editor-primary" data-note-calc-sample>見本の表を入れる</button></div>'
      );
      const g = modal.querySelector(".note-calc-guide");
      g.append(el("h4", "", "どこの数を使うか"));
      const places = el("dl", "note-calc-places");
      NC().PLACES.forEach((p) => places.append(el("dt", "", p.word), el("dd", "", p.desc)));
      g.append(places);
      g.append(el("p", "note-calc-tip", "命令だけ（=合計）なら、上の数を使います。+ - × ÷ や >= もそのまま使えます。全角でも大丈夫です。"));
      let group = "";
      NC().FUNCS.forEach((f) => {
        if (f.group !== group) g.append(el("h4", "", (group = f.group)));
        const b = el("button", "note-calc-item");
        b.type = "button";
        b.setAttribute("data-calc-ex", f.ex);
        b.append(el("b", "", f.name), el("span", "", f.desc), el("code", "", f.ex));
        b.onclick = () => {
          if (!calcCell || !calcCell.isConnected) return toast("先に表のマスを選んでから押してください。", "error");
          window.closeLibraryDialog();
          setCell(calcCell, f.ex);
        };
        g.append(b);
      });
      modal.querySelector("[data-note-calc-sample]").onclick = () => {
        window.closeLibraryDialog();
        if (savedRange && box.contains(savedRange.startContainer) && !currentCell()) restore();
        else {
          // (not inside a table: at the end of the note)
          box.focus({ preventScroll: true });
          const range = document.createRange();
          range.selectNodeContents(box);
          range.collapse(false);
          getSelection().removeAllRanges();
          getSelection().addRange(range);
        }
        document.execCommand("insertHTML", false, SAMPLE);
        keep();
        changed();
        toast("見本の表を入れました。答えのマスをタップすると式が見られます。");
      };
    }

    function currentBlock() {
      const sel = getSelection();
      let n = sel.anchorNode;
      while (n && n !== box) {
        if (n.nodeType === 1 && /^(P|DIV|H2|H3|LI)$/.test(n.tagName)) return n;
        n = n.parentNode;
      }
      return null;
    }
    function currentCell() {
      const sel = getSelection();
      let n = savedRange ? savedRange.startContainer : sel.anchorNode;
      while (n && n !== box) {
        if (n.nodeType === 1 && /^(TD|TH)$/.test(n.tagName)) return n;
        n = n.parentNode;
      }
      return null;
    }
    // A small row of choices under a toolbar button.
    function palette(button, choices, pick) {
      bar.querySelector(".note-pop")?.remove();
      const pop = el("div", "note-pop");
      choices.forEach(([c, name]) => {
        const b = el("button", "note-swatch");
        b.type = "button";
        b.setAttribute("aria-label", name);
        b.title = name;
        if (c) b.style.background = c;
        else b.textContent = name;
        b.addEventListener("pointerdown", (e) => e.preventDefault());
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.onclick = () => {
          pop.remove();
          pick(c);
        };
        pop.appendChild(b);
      });
      pop.style.left = Math.max(0, button.offsetLeft - 4) + "px";
      bar.appendChild(pop);
    }
    function tableMenu(button) {
      bar.querySelector(".note-pop")?.remove();
      const pop = el("div", "note-pop note-pop-table");
      const cell = currentCell();
      const item = (label, fn) => {
        const b = el("button", "note-pop-item", label);
        b.type = "button";
        b.addEventListener("pointerdown", (e) => e.preventDefault());
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.onclick = () => {
          pop.remove();
          fn();
          changed();
        };
        pop.appendChild(b);
      };
      item("表を入れる（3×3）", () => insertTable(3, 3));
      item("表を入れる（4列×5行）", () => insertTable(5, 4));
      if (cell) {
        item("下に行を足す", () => addRow(cell));
        item("右に列を足す", () => addCol(cell));
        item("この行を消す", () => delRow(cell));
        item("この列を消す", () => delCol(cell));
      }
      pop.style.left = Math.max(0, Math.min(button.offsetLeft - 60, bar.clientWidth - 190)) + "px";
      bar.appendChild(pop);
    }
    function insertTable(rows, cols) {
      let html = "<table><thead><tr>" + "<th><br></th>".repeat(cols) + "</tr></thead><tbody>";
      for (let i = 1; i < rows; i++) html += "<tr>" + "<td><br></td>".repeat(cols) + "</tr>";
      html += "</tbody></table><p><br></p>";
      restore();
      document.execCommand("insertHTML", false, html);
      keep();
    }
    const colIndex = (cell) => [...cell.parentNode.children].indexOf(cell);
    function addRow(cell) {
      const tr = cell.parentNode,
        next = document.createElement("tr");
      [...tr.children].forEach(() => {
        const td = document.createElement("td");
        td.innerHTML = "<br>";
        next.appendChild(td);
      });
      if (tr.parentNode.tagName === "THEAD") {
        const table = tr.closest("table");
        let body = table.querySelector("tbody");
        if (!body) table.appendChild((body = document.createElement("tbody")));
        body.insertBefore(next, body.firstChild);
      } else tr.after(next);
    }
    function addCol(cell) {
      const i = colIndex(cell);
      cell.closest("table").querySelectorAll("tr").forEach((tr) => {
        const c = document.createElement(tr.parentNode.tagName === "THEAD" ? "th" : "td");
        c.innerHTML = "<br>";
        const at = tr.children[i];
        if (at) at.after(c);
        else tr.appendChild(c);
      });
    }
    function delRow(cell) {
      const table = cell.closest("table");
      cell.parentNode.remove();
      if (!table.querySelector("tr")) table.remove();
    }
    function delCol(cell) {
      const i = colIndex(cell),
        table = cell.closest("table");
      table.querySelectorAll("tr").forEach((tr) => tr.children[i]?.remove());
      if (!table.querySelector("td,th")) table.remove();
    }
    // The selected word, linked to the word book that has it (exact headword first).
    async function linkWord() {
      restore();
      const text = String(getSelection().toString() || "").trim();
      if (!text) return toast("リンクしたい語を選んでください。", "error");
      if (text.length > 60) return toast("短い語を選んでください。", "error");
      const hits = (await window.SiteSearch?.collect?.(text)) || [];
      const hit = hits.find((h) => String(h.word).toLowerCase() === text.toLowerCase()) || hits.find((h) => String(h.word).toLowerCase().includes(text.toLowerCase()));
      if (!hit) return toast("「" + text + "」は単語帳に見つかりませんでした。", "error");
      restore();
      const a = '<a class="note-word" data-book="' + String(hit.book).replace(/"/g, "") + '" data-num="' + String(hit.num).replace(/"/g, "") + '">' + text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]) + "</a>";
      document.execCommand("insertHTML", false, a);
      keep();
      changed();
      toast("「" + hit.bookName + "」の " + hit.word + " にリンクしました。");
    }
    // A link under the caret: 単語帳で開く or remove the link.
    function showChip() {
      const sel = getSelection();
      let n = sel.anchorNode,
        link = null;
      while (n && n !== box) {
        if (n.nodeType === 1 && n.classList?.contains("note-word")) link = n;
        n = n.parentNode;
      }
      if (!link) return (chip.hidden = true);
      chip.replaceChildren();
      const go = el("button", "sheet-btn sheet-btn-primary");
      go.type = "button";
      go.append(icon("book-open"), document.createTextNode(" 「" + link.textContent.slice(0, 20) + "」を単語帳で開く"));
      go.onclick = () => {
        flush();
        window.SiteSearch?.jump?.({ book: link.dataset.book, num: link.dataset.num, word: link.textContent });
      };
      const off = el("button", "sheet-btn", "リンクを外す");
      off.type = "button";
      off.onclick = () => {
        link.replaceWith(document.createTextNode(link.textContent));
        chip.hidden = true;
        changed();
      };
      chip.append(go, off);
      chip.hidden = false;
      window.initLucide && window.initLucide();
    }
    box.addEventListener("click", (e) => {
      if (e.target.closest?.(".note-word")) showChip();
      bar.querySelector(".note-pop")?.remove();
    });
    document.addEventListener("selectionchange", function onSel() {
      if (!box.isConnected) return document.removeEventListener("selectionchange", onSel);
      keep();
      showChip();
      markEditing();
    });
    // A Markdown table (from an AI) or bold/heading lines become a table and formatting; other pasted HTML is cleaned.
    box.addEventListener("paste", (e) => {
      const text = e.clipboardData?.getData("text/plain") || "",
        html = e.clipboardData?.getData("text/html") || "";
      if (N().looksLikeTable(text) || /\*\*[^*]+\*\*|^\s*#{1,3}\s/m.test(text)) {
        e.preventDefault();
        // (a line after the table, so what is typed next is not put into its last cell)
        document.execCommand("insertHTML", false, N().fromMarkdown(text) + "<p><br></p>");
      } else if (html) {
        e.preventDefault();
        document.execCommand("insertHTML", false, N().clean(html));
      } else return;
      changed();
    });
    function changed() {
      recalc();
      clearTimeout(saveTimer);
      status.textContent = "";
      saveTimer = setTimeout(flush, 600);
    }
    function flush() {
      clearTimeout(saveTimer);
      saveTimer = 0;
      if (!box.isConnected && openId !== note.id) return;
      const html = box.innerHTML;
      // (measured as saved: the answers shown in 表の計算 are not saved, so they do not count)
      const cleanLen = N().clean(html).length;
      if (cleanLen > N().MAX_HTML) {
        status.textContent = "ノートが長すぎます（" + N().MAX_HTML.toLocaleString() + "文字まで）。分けて保存してください。";
        return;
      }
      if (N().saveBody(note.id, html)) {
        note.updatedAt = Date.now();
        N().saveList();
        status.textContent = "保存しました";
      } else status.textContent = "保存できませんでした（ノート全体で" + N().MAX_TOTAL.toLocaleString() + "文字までです。端末の空きが足りないこともあります）。";
    }
    box.addEventListener("input", changed);
    box.addEventListener("blur", () => saveTimer && flush());
    editor.flush = flush;
    r.append(bar, chip, box, status);
    recalc();
  }
  function bookSheetDialog(note) {
    const books = (typeof textbooksPool !== "undefined" && Array.isArray(textbooksPool) ? textbooksPool : []).filter((b) => b && b.id && !window.LibraryState?.isDeleted?.("book", b.id));
    if (!books.length) return toast("単語帳がありません。先に単語帳を追加してください。", "error");
    const modal = window.openLibraryDialog(
      "単語帳の単語で暗記シート",
      '<p class="library-editor-hint">ノートの中から、選んだ単語帳にある単語を探して隠します。シートの単語は、その単語帳で開いたり、テストにしたりできます。</p>' +
        '<label for="noteSheetBook">単語帳</label><select id="noteSheetBook"></select><p class="library-editor-error" role="alert"></p>' +
        '<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button><button type="button" class="library-editor-primary" data-note-booksheet-make>作る</button></div>'
    );
    const select = modal.querySelector("#noteSheetBook");
    books.forEach((b) => { const o = document.createElement("option"); o.value = b.id; o.textContent = b.name || b.id; select.append(o); });
    if (typeof currentTextbook === "string" && books.some((b) => b.id === currentTextbook)) select.value = currentTextbook;
    const make = modal.querySelector("[data-note-booksheet-make]"), error = modal.querySelector(".library-editor-error");
    make.onclick = async () => {
      make.disabled = true;
      error.textContent = "";
      try {
        const book = select.value, name = books.find((b) => b.id === book)?.name || "";
        const words = window.__getBookMasterWords ? await window.__getBookMasterWords(book) : [];
        if (!Array.isArray(words) || !words.length) throw new Error("この単語帳の単語を読み込めませんでした。つながってから、もう一度試してください。");
        const marked = N().markBookWords(N().toSheetText(N().bodyOf(note.id)), words);
        if (!marked.count) throw new Error("このノートには「" + name + "」の単語が見つかりませんでした。");
        const id = window.StudySheetsApi?.create?.((note.title || "ノート") + "（" + name + "）", marked.text, { book });
        if (!id) throw new Error("暗記シートを作れませんでした。");
        window.closeLibraryDialog();
        toast("暗記シートを作りました（" + marked.count + "語）。");
        window.switchReaderSubTab && window.switchReaderSubTab("sheet", "right");
      } catch (e) {
        error.textContent = e.message;
        make.disabled = false;
      }
    };
  }
  function makeSheet(note, opts, emptyMessage) {
    const text = N().toSheetText(N().bodyOf(note.id), opts);
    if (!/「[^」]+」/.test(text)) { toast(emptyMessage, "error"); return false; }
    const id = window.StudySheetsApi?.create?.(note.title || "ノート", text, opts.hide && opts.hide.mode === "rows" ? { reveal: "row" } : {});
    if (!id) { toast("暗記シートを作れませんでした。", "error"); return false; }
    toast("暗記シートを作りました。");
    window.switchReaderSubTab && window.switchReaderSubTab("sheet", "right");
    return true;
  }
  // (10.335) How a table is hidden: the bold and marked words (as before), chosen columns (a red sheet over the 意味 column),
  // or row by row (the first column shown, the rest of the row opened together).
  function sheetDialog(note, columns) {
    const modal = window.openLibraryDialog(
      "暗記シートにする",
      '<p class="library-editor-hint">表はそのままの形でシートになります。隠し方を選んでください。</p>' +
        '<fieldset class="note-hide-modes"><legend>隠し方</legend>' +
        '<label><input type="radio" name="noteHideMode" value="cols" checked> 列を選んで隠す</label>' +
        '<div class="note-hide-cols"></div>' +
        '<label><input type="radio" name="noteHideMode" value="rows"> 行ごとに隠す<small>1列目だけ見せて、タップでその行をまとめて出す</small></label>' +
        '<label><input type="radio" name="noteHideMode" value="bold"> 太字・マーカーの語だけ隠す</label></fieldset>' +
        '<p class="library-editor-error" role="alert"></p>' +
        '<div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button><button type="button" class="library-editor-primary" data-note-sheet-make>作る</button></div>'
    );
    const colsBox = modal.querySelector(".note-hide-cols");
    columns.forEach((name, i) => {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = String(i);
      box.checked = i > 0; // (the first column — usually the word or name — is shown; the rest hidden)
      label.append(box, " " + name);
      colsBox.append(label);
    });
    const mode = () => modal.querySelector('input[name="noteHideMode"]:checked').value;
    const sync = () => colsBox.querySelectorAll("input").forEach((b) => (b.disabled = mode() !== "cols"));
    modal.querySelectorAll('input[name="noteHideMode"]').forEach((r) => (r.onchange = sync));
    sync();
    const error = modal.querySelector(".library-editor-error");
    modal.querySelector("[data-note-sheet-make]").onclick = () => {
      const m = mode();
      const cols = [...colsBox.querySelectorAll("input:checked")].map((b) => Number(b.value));
      if (m === "cols" && !cols.length) { error.textContent = "隠す列を選んでください。"; return; }
      if (m === "cols" && cols.length === columns.length) { error.textContent = "全部の列を隠すと答えが分かりません。見せる列を1つ残してください。"; return; }
      const opts = m === "bold" ? {} : { hide: m === "rows" ? { mode: "rows" } : { mode: "cols", cols } };
      window.closeLibraryDialog();
      makeSheet(note, opts, m === "bold" ? "太字かマーカーの語がありません。隠したい語を太字かマーカーにしてください。" : "隠せる中身がありません。表に言葉を入れてください。");
    };
  }
  function menu(note) {
    const modal = window.openLibraryDialog(
      "ノート",
      '<div class="library-editor-actions library-editor-actions-stack note-menu"><button type="button" data-note-act="sheet" aria-label="暗記シートにする">暗記シートにする<small>太字・マーカーの語を隠す</small></button><button type="button" data-note-act="booksheet" aria-label="単語帳の単語で暗記シートにする">単語帳の単語で暗記シートにする<small>選んだ単語帳にある単語を隠す</small></button><button type="button" data-note-act="ai">AIで表を作る</button><button type="button" class="library-editor-danger" data-note-act="delete">削除</button><button type="button" data-library-close>閉じる</button></div>',
    );
    modal.querySelector('[data-note-act="sheet"]').onclick = () => {
      editor.flush && editor.flush();
      window.closeLibraryDialog();
      // (10.335) A note with a table: how to hide is chosen (bold words, columns, or rows); the sheet keeps the table.
      const columns = N().tableColumns ? N().tableColumns(N().bodyOf(note.id)) : [];
      if (columns.length) return sheetDialog(note, columns);
      makeSheet(note, {}, "太字かマーカーの語がありません。隠したい語を太字かマーカーにしてください。");
    };
    // (10.333) The words of a chosen word book found in the note are hidden: a sheet to learn them (each links to that book
    // — 単語帳で開く — and can be tested).
    modal.querySelector('[data-note-act="booksheet"]').onclick = () => {
      editor.flush && editor.flush();
      window.closeLibraryDialog();
      bookSheetDialog(note);
    };
    modal.querySelector('[data-note-act="ai"]').onclick = () => {
      window.closeLibraryDialog();
      aiDialog();
    };
    modal.querySelector('[data-note-act="delete"]').onclick = () => {
      window.closeLibraryDialog();
      confirmDelete(note);
    };
  }
  // Leaving the app or the tab keeps what was typed.
  document.addEventListener("visibilitychange", () => document.hidden && editor.flush && document.querySelector(".note-editor") && editor.flush());
  window.StudyNotesUi = Object.freeze({ open: (id) => ((openId = id), window.renderStudyNotes()), current: () => openId });
})();
