// ノートの表の計算 (10.339): a cell that starts with "=" (or "＝") is a formula, shown as its result. The words are
// plain Japanese (=合計, =平均(上), =[点数]*2, =もし(B2>=80,"合格","もう少し")); Excel's names (SUM, AVERAGE, IF…) and
// A1-style cells (B2, B2:B9) work too. Only text is stored: the formula itself, so a note stays a plain note.
//
// evalGrid(grid, opts) — grid: rows of cell texts (the heading rows first, opts.head of them). Returns rows of null (not
// a formula) or { text, value, error }. Pure: no page, no storage; random functions use opts.seed.
(function (root) {
  "use strict";

  // ---- Commands (shown in the guide, in this order) ----
  // group: the guide's sections. ex: an example to put in a cell. args: what goes in the brackets.
  const FUNCS = [
    { name: "合計", alias: ["SUM", "ごうけい"], group: "よく使う", args: "範囲", desc: "数を全部たす", ex: "=合計(上)" },
    { name: "平均", alias: ["AVERAGE", "AVG", "へいきん"], group: "よく使う", args: "範囲", desc: "平均を出す", ex: "=平均(上)" },
    { name: "最大", alias: ["MAX", "さいだい"], group: "よく使う", args: "範囲", desc: "いちばん大きい数", ex: "=最大(上)" },
    { name: "最小", alias: ["MIN", "さいしょう"], group: "よく使う", args: "範囲", desc: "いちばん小さい数", ex: "=最小(上)" },
    { name: "個数", alias: ["COUNT", "こすう"], group: "よく使う", args: "範囲", desc: "数が入ったマスの数", ex: "=個数(上)" },
    { name: "数える", alias: ["COUNTIF", "かぞえる"], group: "よく使う", args: "範囲, 条件", desc: "条件に合うマスの数（\"○\" や \">=80\"）", ex: "=数える(上,\"○\")" },
    { name: "割合", alias: ["PERCENT", "わりあい"], group: "よく使う", args: "数, 全体", desc: "何%か", ex: "=割合(B2,100)" },
    { name: "四捨五入", alias: ["ROUND", "ししゃごにゅう"], group: "数を整える", args: "数, 桁", desc: "四捨五入（桁は小数点以下の数）", ex: "=四捨五入(平均(上),1)" },
    { name: "切り捨て", alias: ["ROUNDDOWN", "FLOOR", "きりすて"], group: "数を整える", args: "数, 桁", desc: "切り捨て", ex: "=切り捨て(B2)" },
    { name: "切り上げ", alias: ["ROUNDUP", "CEILING", "きりあげ"], group: "数を整える", args: "数, 桁", desc: "切り上げ", ex: "=切り上げ(B2)" },
    { name: "絶対値", alias: ["ABS"], group: "数を整える", args: "数", desc: "マイナスを取る", ex: "=絶対値(B2-B3)" },
    { name: "平方根", alias: ["SQRT", "ルート"], group: "数を整える", args: "数", desc: "√（ルート）", ex: "=平方根(2)" },
    { name: "もし", alias: ["IF"], group: "条件", args: "条件, 合うとき, 合わないとき", desc: "条件で出し分ける", ex: "=もし(B2>=80,\"合格\",\"もう少し\")" },
    { name: "中央値", alias: ["MEDIAN", "ちゅうおうち"], group: "成績", args: "範囲", desc: "真ん中の数", ex: "=中央値(上)" },
    { name: "順位", alias: ["RANK", "じゅんい"], group: "成績", args: "数, 範囲", desc: "大きい順で何位か", ex: "=順位([点数],[点数])" },
    { name: "偏差値", alias: ["DEVIATION", "へんさち"], group: "成績", args: "数, 範囲", desc: "その表の中での偏差値", ex: "=偏差値([点数],[点数])" },
    { name: "標準偏差", alias: ["STDEV"], group: "成績", args: "範囲", desc: "ばらつき", ex: "=標準偏差(上)" },
    { name: "正答率", alias: ["せいとうりつ"], group: "成績", args: "範囲", desc: "○△✕のうち○の割合", ex: "=正答率(左)" },
    { name: "達成", alias: ["GOAL", "たっせい"], group: "成績", args: "数, 目標", desc: "目標まであといくつか", ex: "=達成(合計(上),100)" },
    { name: "棒", alias: ["BAR", "ぼう"], group: "見た目", args: "数, 最大", desc: "■■■□□ の棒グラフ", ex: "=棒(B2,100)" },
    { name: "星", alias: ["STARS", "ほし"], group: "見た目", args: "数, 最大", desc: "★★★☆☆ の5段階", ex: "=星(B2,100)" },
    { name: "つなぐ", alias: ["JOIN", "TEXTJOIN"], group: "文字", args: "範囲, 区切り", desc: "文字をつなげる", ex: "=つなぐ(左,\"・\")" },
    { name: "文字数", alias: ["LEN", "もじすう"], group: "文字", args: "文字", desc: "文字の数", ex: "=文字数(A2)" },
    { name: "選ぶ", alias: ["PICK", "えらぶ"], group: "ランダム", args: "範囲", desc: "ランダムに1つ（今日の1語に）", ex: "=選ぶ([単語])" },
    { name: "ランダム", alias: ["RANDBETWEEN", "RAND"], group: "ランダム", args: "最小, 最大", desc: "ランダムな整数", ex: "=ランダム(1,6)" },
    { name: "今日", alias: ["TODAY", "きょう"], group: "日付", args: "", desc: "今日の日付", ex: "=今日" },
    { name: "あと何日", alias: ["DAYSLEFT", "あとなんにち"], group: "日付", args: "日付", desc: "その日まであと何日（テストの日など）", ex: "=あと何日(\"2027/1/16\")" },
    { name: "日数", alias: ["DAYS"], group: "日付", args: "始まり, 終わり", desc: "2つの日付の間の日数", ex: "=日数(\"2027/1/1\",\"2027/3/31\")" },
  ];
  // Where the numbers come from.
  const PLACES = [
    { word: "上", desc: "このマスより上（見出しの下から）" },
    { word: "下", desc: "このマスより下" },
    { word: "左", desc: "このマスより左" },
    { word: "右", desc: "このマスより右" },
    { word: "列", desc: "この列ぜんぶ（自分以外）" },
    { word: "行", desc: "この行ぜんぶ（自分以外）" },
    { word: "[見出し]", desc: "その見出しの列。計算に使うと同じ行のマス" },
    { word: "B2", desc: "B列の2行目（見出しが1行目）" },
    { word: "B2:B9", desc: "B2からB9まで" },
  ];
  const BY_NAME = new Map();
  FUNCS.forEach((f) => [f.name].concat(f.alias).forEach((n) => BY_NAME.set(n.toUpperCase(), f.name)));
  const DIRS = new Set(["上", "下", "左", "右", "列", "行"]);
  const DIR_ALIAS = { ABOVE: "上", BELOW: "下", LEFT: "左", RIGHT: "右", うえ: "上", した: "下", ひだり: "左", みぎ: "右" };

  class CalcError extends Error {}
  const fail = (m) => { throw new CalcError(m); };

  // ---- Text to tokens ----
  const WIDE = { "＝": "=", "（": "(", "）": ")", "，": ",", "、": ",", "＋": "+", "－": "-", "−": "-", "×": "*", "＊": "*", "÷": "/", "／": "/", "＾": "^", "＞": ">", "＜": "<", "≧": ">=", "≦": "<=", "≠": "<>", "＆": "&", "：": ":", "［": "[", "］": "]", "【": "[", "】": "]", "”": "\"", "“": "\"", "．": ".", "％": "%", "　": " " };
  function normalize(s) {
    return String(s).replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[＝（），、＋－−×＊÷／＾＞＜≧≦≠＆：［］【】”“．％　]/g, (c) => WIDE[c]);
  }
  // A formula: "=" then a command, a place, a cell (B2), a number, a bracket or a quote. A cell that only starts with
  // "＝" as text (「＝ big」「＝同義」 in a word list) is left as text. startsWithEqual: the guide is offered while typing.
  const startsWithEqual = (text) => /^\s*[=＝]/.test(String(text || ""));
  function isFormula(text) {
    if (!startsWithEqual(text)) return false;
    const s = normalize(String(text)).replace(/^\s*=\s*/, "");
    if (/^[\d(\[\-+"「]/.test(s)) return true;
    if (/^[A-Za-z]{1,2}\d{1,4}(?![A-Za-z\d])/.test(s)) return true;
    const word = /^[A-Za-z\u3040-\u30ff\u3400-\u9fff々〆ヶ_]+/.exec(s);
    return !!word && (BY_NAME.has(word[0].toUpperCase()) || DIRS.has(word[0]) || !!DIR_ALIAS[word[0].toUpperCase()] || !!DIR_ALIAS[word[0]]);
  }
  function tokenize(src) {
    const s = normalize(src).replace(/^\s*=/, "");
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      let m;
      if ((m = /^\d+(\.\d+)?/.exec(s.slice(i)))) { out.push({ t: "num", v: Number(m[0]) }); i += m[0].length; if (s[i] === "%") { out[out.length - 1].v /= 100; i++; } continue; }
      if (c === "\"" || c === "「") {
        const end = s.indexOf(c === "\"" ? "\"" : "」", i + 1);
        if (end < 0) fail("文字は \" \" か「」で閉じてください");
        out.push({ t: "str", v: s.slice(i + 1, end) }); i = end + 1; continue;
      }
      if (c === "[") {
        const end = s.indexOf("]", i + 1);
        if (end < 0) fail("見出しは [ ] で閉じてください");
        out.push({ t: "head", v: s.slice(i + 1, end).trim() }); i = end + 1; continue;
      }
      if ((m = /^(>=|<=|<>|==|!=)/.exec(s.slice(i)))) { out.push({ t: "op", v: m[0] === "==" ? "=" : m[0] === "!=" ? "<>" : m[0] }); i += 2; continue; }
      if ("+-*/^&<>=(),:".includes(c)) { out.push({ t: c === "(" || c === ")" || c === "," || c === ":" ? c : "op", v: c }); i++; continue; }
      if ((m = /^[A-Za-z\u3040-\u30ff\u3400-\u9fff々〆ヶ_]+[0-9]*/.exec(s.slice(i)))) { out.push({ t: "id", v: m[0] }); i += m[0].length; continue; }
      fail("「" + c + "」は使えません");
    }
    return out;
  }

  // ---- Tokens to a tree ----
  function parse(tokens) {
    let p = 0, depth = 0;
    const peek = () => tokens[p];
    const take = (t, v) => { const k = tokens[p]; if (k && k.t === t && (v === undefined || k.v === v)) { p++; return k; } return null; };
    const need = (t, what) => take(t) || fail(what);
    function expr() { return compare(); }
    function compare() {
      let a = concat(), k;
      while ((k = peek()) && k.t === "op" && ["=", "<>", "<", ">", "<=", ">="].includes(k.v)) { p++; a = { k: "bin", op: k.v, a, b: concat() }; }
      return a;
    }
    function concat() { let a = add(); while (take("op", "&")) a = { k: "bin", op: "&", a, b: add() }; return a; }
    function add() {
      let a = mul(), k;
      while ((k = peek()) && k.t === "op" && (k.v === "+" || k.v === "-")) { p++; a = { k: "bin", op: k.v, a, b: mul() }; }
      return a;
    }
    function mul() {
      let a = pow(), k;
      while ((k = peek()) && k.t === "op" && (k.v === "*" || k.v === "/")) { p++; a = { k: "bin", op: k.v, a, b: pow() }; }
      return a;
    }
    function pow() { const a = unary(); return take("op", "^") ? { k: "bin", op: "^", a, b: pow() } : a; }
    function unary() { if (take("op", "-")) return { k: "neg", a: unary() }; if (take("op", "+")) return unary(); return primary(); }
    function primary() {
      const k = peek();
      if (!k) fail("式が途中で終わっています");
      if (++depth > 200) fail("式が長すぎます");
      p++;
      if (k.t === "num") return { k: "num", v: k.v };
      if (k.t === "str") return { k: "str", v: k.v };
      if (k.t === "head") return { k: "head", v: k.v };
      if (k.t === "(") { const e = expr(); need(")", "「)」が足りません"); return e; }
      if (k.t === "id") {
        const up = k.v.toUpperCase();
        const cell = /^([A-Z]{1,2})(\d{1,4})$/.exec(up);
        if (cell && !BY_NAME.has(up)) {
          const from = { k: "cell", c: colNum(cell[1]), r: Number(cell[2]) - 1 };
          if (take(":")) {
            const t = need("id", "「B2:B9」のように書いてください");
            const to = /^([A-Z]{1,2})(\d{1,4})$/.exec(t.v.toUpperCase()) || fail("「B2:B9」のように書いてください");
            return { k: "range", from, to: { c: colNum(to[1]), r: Number(to[2]) - 1 } };
          }
          return from;
        }
        const dir = DIRS.has(k.v) ? k.v : DIR_ALIAS[up] || DIR_ALIAS[k.v];
        if (dir) return { k: "dir", v: dir };
        const name = BY_NAME.get(up);
        if (!name) fail("「" + k.v + "」という命令はありません");
        const args = [];
        if (take("(")) {
          if (!take(")")) {
            do args.push(expr()); while (take(","));
            need(")", "「)」が足りません");
          }
        }
        return { k: "call", name, args };
      }
      fail("「" + (k.v || k.t) + "」の位置がおかしいです");
    }
    const tree = expr();
    if (p < tokens.length) fail("「" + (tokens[p].v || tokens[p].t) + "」の前で式が終わっています（「,」や「)」を確かめてください）");
    return tree;
  }
  const colNum = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const colName = (c) => { let s = ""; c += 1; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
  const address = (r, c) => colName(c) + (r + 1);

  // ---- Values ----
  // A cell's text read as a number: "1,200円", "80点", "75%", "-3.5", "1:30" (time, in minutes). The unit is kept.
  const UNITS = "点|円|%|分|秒|時間|個|回|人|問|語|ページ|頁|日|週|冊|枚|本|kg|g|km|m|cm|mm";
  const NUM_RE = new RegExp("^([+-]?)[¥$]?(\\d[\\d,]*(?:\\.\\d+)?)\\s*(" + UNITS + ")?$");
  function readNumber(text) {
    const s = normalize(String(text == null ? "" : text)).trim();
    if (!s) return null;
    let m = /^(\d{1,3}):([0-5]\d)$/.exec(s);
    if (m) return { n: Number(m[1]) * 60 + Number(m[2]), unit: "time" };
    m = NUM_RE.exec(s);
    if (!m) return null;
    const n = Number(m[2].replace(/,/g, "")) * (m[1] === "-" ? -1 : 1);
    return isFinite(n) ? { n, unit: m[3] || "" } : null;
  }
  function readDate(v) {
    if (v instanceof Date) return v;
    const s = normalize(String(v == null ? "" : v)).trim();
    let m = /^(\d{4})[\/.\-年](\d{1,2})[\/.\-月](\d{1,2})日?$/.exec(s);
    // (a day that does not exist, 2/30, is not a date)
    const real = (d, mo, da) => (d.getMonth() === mo - 1 && d.getDate() === da ? d : null);
    if (m) return real(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), Number(m[2]), Number(m[3]));
    m = /^(\d{1,2})[\/月](\d{1,2})日?$/.exec(s);
    if (m) {
      const now = new Date(), d = real(new Date(now.getFullYear(), Number(m[1]) - 1, Number(m[2])), Number(m[1]), Number(m[2]));
      if (!d) return null;
      // (a month and day already past this year: next year's)
      if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setFullYear(d.getFullYear() + 1);
      return d;
    }
    return null;
  }
  const dayNum = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

  function evalGrid(grid, opts) {
    opts = opts || {};
    const rows = grid.map((r) => (Array.isArray(r) ? r.map((c) => String(c == null ? "" : c)) : []));
    const head = Math.max(0, Math.min(Number(opts.head) || 0, rows.length));
    const width = Math.max(0, ...rows.map((r) => r.length));
    const today = opts.today instanceof Date ? opts.today : new Date();
    const seed = String(opts.seed == null ? dayNum(today) : opts.seed);
    const done = new Map(), busy = new Set();
    const text = (r, c) => (rows[r] && rows[r][c]) || "";
    // A formula that totals a place is left out of other totals the same way: under a 合計 row, =平均(上) does not count
    // it. A total across a row (=合計(左)) still counts in a column's total, and the other way round.
    // Read from the formula's tree: a place (上 下 列 / 左 右 行), a command alone (=合計 totals what is above), or a
    // total of a [見出し] column.
    const AGG = new Set(["合計", "平均", "最大", "最小", "個数", "中央値", "標準偏差", "数える"]);
    const kinds = new Map();
    const totalKind = (r, c) => {
      const key = r + ":" + c;
      if (kinds.has(key)) return kinds.get(key);
      const k = { down: false, across: false };
      const t = text(r, c);
      if (isFormula(t)) {
        try {
          (function walk(n) {
            if (!n || typeof n !== "object") return;
            if (n.k === "dir") { if (n.v === "左" || n.v === "右" || n.v === "行") k.across = true; else k.down = true; }
            if (n.k === "call") {
              if (!n.args.length && AGG.has(n.name)) k.down = true;
              if (!n.args.length && (n.name === "正答率" || n.name === "つなぐ")) k.across = true;
              if (AGG.has(n.name) && n.args[0] && n.args[0].k === "head") k.down = true;
              n.args.forEach(walk);
            }
            if (n.k === "bin") { walk(n.a); walk(n.b); }
            if (n.k === "neg") walk(n.a);
          })(parse(tokenize(t)));
        } catch (e) {}
      }
      kinds.set(key, k);
      return k;
    };
    const isTotal = (r, c, across) => (across ? totalKind(r, c).across : totalKind(r, c).down);
    const headings = (c) => { const out = []; for (let r = 0; r < Math.max(head, 1); r++) out.push(normalize(text(r, c)).trim()); return out; };
    function cellValue(r, c) {
      if (r < 0 || c < 0 || r >= rows.length || c >= width) fail(address(r, c) + " は表の外です");
      const t = text(r, c);
      if (!isFormula(t)) {
        const num = readNumber(t);
        return num ? { n: num.n, unit: num.unit } : t.trim();
      }
      const key = r + ":" + c;
      if (done.has(key)) { const d = done.get(key); if (d.error) fail(address(r, c) + " の式がまちがっています"); return d.value; }
      if (busy.has(key)) fail("式がぐるぐる回っています（" + address(r, c) + "）");
      busy.add(key);
      let res;
      try { res = { value: scalar(run(parse(tokenize(t)), { r, c })) }; }
      catch (e) { res = { error: e instanceof CalcError ? e.message : "式が長すぎるか、複雑すぎます" }; }
      busy.delete(key);
      done.set(key, res);
      if (res.error) fail(busy.size ? address(r, c) + " の式がまちがっています（" + res.error + "）" : res.error);
      return res.value;
    }
    // A place: a list of cells; own: the cell of the same row for a [見出し] column used in arithmetic.
    function place(cells, at, own) {
      return { list: true, cells: cells.filter(([r, c]) => !(r === at.r && c === at.c)), own };
    }
    function run(node, at) {
      switch (node.k) {
        case "num": return { n: node.v, unit: "" };
        case "str": return node.v;
        case "cell": return cellValue(node.r, node.c);
        case "range": {
          const cells = [];
          for (let r = Math.min(node.from.r, node.to.r); r <= Math.max(node.from.r, node.to.r); r++)
            for (let c = Math.min(node.from.c, node.to.c); c <= Math.max(node.from.c, node.to.c); c++) cells.push([r, c]);
          if (cells.length > 5000) fail("範囲が大きすぎます");
          return place(cells, at);
        }
        case "dir": {
          const cells = [];
          const v = node.v;
          if (v === "上") for (let r = head; r < at.r; r++) cells.push([r, at.c]);
          if (v === "下") for (let r = Math.max(head, at.r + 1); r < rows.length; r++) cells.push([r, at.c]);
          if (v === "左") for (let c = 0; c < at.c; c++) cells.push([at.r, c]);
          if (v === "右") for (let c = at.c + 1; c < width; c++) cells.push([at.r, c]);
          if (v === "列") for (let r = head; r < rows.length; r++) cells.push([r, at.c]);
          if (v === "行") for (let c = 0; c < width; c++) cells.push([at.r, c]);
          const across = v === "左" || v === "右" || v === "行";
          return place(cells.filter(([r, c]) => !isTotal(r, c, across)), at);
        }
        case "head": {
          const want = normalize(node.v).trim();
          let col = -1;
          for (let c = 0; c < width && col < 0; c++) if (headings(c).includes(want)) col = c;
          if (col < 0) fail("見出し「" + node.v + "」の列が見つかりません");
          const cells = [];
          for (let r = Math.max(head, 1); r < rows.length; r++) if (!isTotal(r, col)) cells.push([r, col]);
          return place(cells, at, at.r >= Math.max(head, 1) ? [at.r, col] : null);
        }
        case "neg": { const a = num(run(node.a, at)); return { n: -a.n, unit: a.unit }; }
        case "bin": return binary(node.op, run(node.a, at), run(node.b, at));
        case "call": return call(node.name, node.args, at);
      }
      fail("式が読めません");
    }
    // A place used where one value is wanted: its own row's cell, or its only cell.
    function scalar(v) {
      if (v && v.list) {
        if (v.own) return cellValue(v.own[0], v.own[1]);
        if (v.cells.length === 1) return cellValue(v.cells[0][0], v.cells[0][1]);
        fail("範囲は 合計( ) などの中で使ってください");
      }
      return v;
    }
    function values(v) {
      if (v && v.list) return v.cells.map(([r, c]) => cellValue(r, c));
      return [v];
    }
    function num(v, what) {
      v = scalar(v);
      if (v && typeof v === "object" && typeof v.n === "number") return v;
      if (typeof v === "boolean") return { n: v ? 1 : 0, unit: "" };
      const r = readNumber(v);
      if (r) return r;
      if (v === "" || v == null) return { n: 0, unit: "" };
      fail((what || "「" + String(v).slice(0, 12) + "」") + " は数ではありません");
    }
    const nums = (args) => {
      const out = [];
      args.forEach((a) => values(a).forEach((v) => { if (v && typeof v === "object" && typeof v.n === "number") out.push(v); }));
      return out;
    };
    const unitOf = (list) => (list.length && list.every((v) => v.unit === list[0].unit) ? list[0].unit : "");
    const plain = (v) => (v && typeof v === "object" && typeof v.n === "number" ? v.n : v);
    function binary(op, a, b) {
      if (op === "&") return show(scalar(a)) + show(scalar(b));
      if (["=", "<>", "<", ">", "<=", ">="].includes(op)) {
        let x = scalar(a), y = scalar(b);
        const nx = typeof x === "object" && x ? x : readNumber(x), ny = typeof y === "object" && y ? y : readNumber(y);
        if (nx && ny && typeof nx.n === "number" && typeof ny.n === "number") { x = nx.n; y = ny.n; }
        else { x = String(plain(x)).trim(); y = String(plain(y)).trim(); }
        return op === "=" ? x === y : op === "<>" ? x !== y : op === "<" ? x < y : op === ">" ? x > y : op === "<=" ? x <= y : x >= y;
      }
      const x = num(a), y = num(b);
      if (op === "/" && y.n === 0) fail("0 では割れません");
      const n = op === "+" ? x.n + y.n : op === "-" ? x.n - y.n : op === "*" ? x.n * y.n : op === "/" ? x.n / y.n : Math.pow(x.n, y.n);
      // (a unit carries over when it is clear: 80点+5 is 85点; 単価×個数 has none)
      const unit = op === "+" || op === "-" ? (x.unit && y.unit && x.unit !== y.unit ? "" : x.unit || y.unit) : op === "*" || op === "/" ? (x.unit && !y.unit ? x.unit : !x.unit && y.unit && op === "*" ? y.unit : "") : "";
      return { n, unit };
    }
    const arg = (args, i, at, dflt) => (args[i] ? run(args[i], at) : dflt);
    function cond(test) {
      const s = normalize(String(plain(test))).trim();
      const m = /^(>=|<=|<>|>|<|=)\s*(.*)$/.exec(s);
      const op = m ? m[1] : "=", rhs = m ? m[2] : s;
      return (v) => binary(op, v, rhs) === true;
    }
    const roundTo = (n, d, how) => { const f = Math.pow(10, d); const x = n * f; return (how === "down" ? Math.trunc(x) : how === "up" ? (x < 0 ? Math.floor(x) : Math.ceil(x - 1e-9)) : Math.round(x + (x >= 0 ? 1e-9 : -1e-9))) / f; };
    function rnd(at, salt) {
      let h = 2166136261;
      const s = seed + "|" + at.r + ":" + at.c + "|" + salt;
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
      return ((h >>> 0) % 100000) / 100000;
    }
    function call(name, args, at) {
      const place0 = () => (args.length ? args.map((a) => run(a, at)) : [run({ k: "dir", v: "上" }, at)]);
      switch (name) {
        case "合計": { const l = nums(place0()); return { n: l.reduce((s, v) => s + v.n, 0), unit: unitOf(l) }; }
        case "平均": { const l = nums(place0()); if (!l.length) fail("平均する数がありません"); return { n: l.reduce((s, v) => s + v.n, 0) / l.length, unit: unitOf(l) }; }
        case "最大": case "最小": { const l = nums(place0()); if (!l.length) fail("比べる数がありません"); const n = (name === "最大" ? Math.max : Math.min)(...l.map((v) => v.n)); return { n, unit: unitOf(l) }; }
        case "個数": return { n: nums(place0()).length, unit: "" };
        case "中央値": {
          const l = nums(place0()).map((v) => v.n).sort((a, b) => a - b);
          if (!l.length) fail("数がありません");
          const h = Math.floor(l.length / 2);
          return { n: l.length % 2 ? l[h] : (l[h - 1] + l[h]) / 2, unit: unitOf(nums(place0())) };
        }
        case "標準偏差": {
          const l = nums(place0()).map((v) => v.n);
          if (!l.length) fail("数がありません");
          const m = l.reduce((s, v) => s + v, 0) / l.length;
          return { n: Math.sqrt(l.reduce((s, v) => s + (v - m) * (v - m), 0) / l.length), unit: "" };
        }
        case "数える": {
          if (args.length < 2) fail("=数える(範囲, \"○\") のように、数える条件も書いてください");
          const test = cond(scalar(run(args[1], at)));
          return { n: values(run(args[0], at)).filter((v) => v !== "" && test(v)).length, unit: "" };
        }
        case "割合": {
          if (args.length < 2) fail("=割合(数, 全体) のように2つ書いてください");
          const a = num(run(args[0], at)), b = num(run(args[1], at));
          if (!b.n) fail("全体が 0 です");
          return { n: roundTo((a.n / b.n) * 100, 1), unit: "%" };
        }
        case "四捨五入": case "切り捨て": case "切り上げ": {
          const a = num(arg(args, 0, at, { n: 0, unit: "" })), d = args[1] ? num(run(args[1], at)).n : 0;
          return { n: roundTo(a.n, Math.max(-6, Math.min(6, Math.trunc(d))), name === "切り捨て" ? "down" : name === "切り上げ" ? "up" : ""), unit: a.unit };
        }
        case "絶対値": { const a = num(arg(args, 0, at, { n: 0, unit: "" })); return { n: Math.abs(a.n), unit: a.unit }; }
        case "平方根": { const a = num(arg(args, 0, at, { n: 0, unit: "" })); if (a.n < 0) fail("マイナスの数の√はありません"); return { n: Math.sqrt(a.n), unit: "" }; }
        case "もし": {
          if (!args.length) fail("=もし(条件, 合うとき, 合わないとき) のように書いてください");
          const t = scalar(run(args[0], at));
          const ok = typeof t === "boolean" ? t : t && typeof t === "object" ? t.n !== 0 : String(t).trim() !== "" && String(t).trim() !== "0";
          return ok ? (args[1] ? scalar(run(args[1], at)) : "○") : args[2] ? scalar(run(args[2], at)) : "";
        }
        case "順位": case "偏差値": {
          if (args.length < 2) fail("=" + name + "(数, 範囲) のように2つ書いてください");
          const x = num(run(args[0], at)).n, l = nums([run(args[1], at)]).map((v) => v.n);
          if (!l.length) fail("比べる数がありません");
          if (name === "順位") return { n: l.filter((v) => v > x).length + 1, unit: "位" };
          const m = l.reduce((s, v) => s + v, 0) / l.length, sd = Math.sqrt(l.reduce((s, v) => s + (v - m) * (v - m), 0) / l.length);
          return { n: roundTo(sd ? 50 + (10 * (x - m)) / sd : 50, 1), unit: "" };
        }
        case "正答率": {
          const marks = values(args.length ? run(args[0], at) : run({ k: "dir", v: "左" }, at)).map((v) => normalize(String(plain(v))).trim());
          const ok = marks.filter((v) => /^(○|〇|◯|⚪︎|⚪|o|O)$/.test(v)).length, so = marks.filter((v) => v === "△").length, bad = marks.filter((v) => /^(✕|×|x|X|✖|✗|\*)$/.test(v)).length;
          if (!(ok + so + bad)) fail("○△✕ がありません");
          return { n: roundTo((ok / (ok + so + bad)) * 100, 1), unit: "%" };
        }
        case "達成": {
          if (args.length < 2) fail("=達成(数, 目標) のように書いてください");
          const a = num(run(args[0], at)), goal = num(run(args[1], at));
          return a.n >= goal.n ? "達成！🎉" : "あと" + show({ n: goal.n - a.n, unit: goal.unit || a.unit });
        }
        case "棒": case "星": {
          const a = num(arg(args, 0, at, { n: 0, unit: "" })).n, max = args[1] ? num(run(args[1], at)).n : 100;
          if (!(max > 0)) fail("最大は 0 より大きくしてください");
          const len = name === "星" ? 5 : 10, k = Math.max(0, Math.min(len, Math.round((a / max) * len)));
          return (name === "星" ? "★" : "■").repeat(k) + (name === "星" ? "☆" : "□").repeat(len - k);
        }
        case "つなぐ": {
          const sep = args[1] ? show(scalar(run(args[1], at))) : "、";
          return values(args.length ? run(args[0], at) : run({ k: "dir", v: "左" }, at)).map(show).filter((s) => s !== "").join(sep);
        }
        case "文字数": return { n: [...show(scalar(arg(args, 0, at, "")))].length, unit: "" };
        case "選ぶ": {
          const l = values(args.length ? run(args[0], at) : run({ k: "dir", v: "上" }, at)).map(show).filter((s) => s !== "");
          if (!l.length) fail("選ぶものがありません");
          return l[Math.floor(rnd(at, "pick") * l.length)];
        }
        case "ランダム": {
          const lo = args[0] ? num(run(args[0], at)).n : 1, hi = args[1] ? num(run(args[1], at)).n : 100;
          const a = Math.ceil(Math.min(lo, hi)), b = Math.floor(Math.max(lo, hi));
          return { n: a + Math.floor(rnd(at, "int") * (b - a + 1)), unit: "" };
        }
        case "今日": return today.getFullYear() + "/" + (today.getMonth() + 1) + "/" + today.getDate();
        case "あと何日": {
          const d = readDate(plain(scalar(arg(args, 0, at, "")))) || fail("日付は \"2027/1/16\" のように書いてください");
          return { n: dayNum(d) - dayNum(today), unit: "日" };
        }
        case "日数": {
          if (args.length < 2) fail("=日数(始まり, 終わり) のように書いてください");
          const a = readDate(plain(scalar(run(args[0], at)))), b = readDate(plain(scalar(run(args[1], at))));
          if (!a || !b) fail("日付は \"2027/1/16\" のように書いてください");
          return { n: dayNum(b) - dayNum(a), unit: "日" };
        }
      }
      fail("「" + name + "」は使えません");
    }
    const out = rows.map((r, ri) => r.map((t, ci) => {
      if (!isFormula(t)) return null;
      try {
        const v = cellValue(ri, ci);
        return { value: v, text: show(v) };
      } catch (e) {
        const own = done.get(ri + ":" + ci);
        const message = own && own.error ? own.error : e instanceof CalcError ? e.message : "式が長すぎるか、複雑すぎます";
        return { error: message, text: "⚠" };
      }
    }));
    return out;
  }
  // A value as text: 1,234.5点, 2:45 (time), ○/✕ for yes and no.
  function fmt(n) {
    if (!isFinite(n)) return "∞";
    const r = Math.round(n * 100) / 100;
    return Math.abs(r) >= 10000 ? r.toLocaleString("ja-JP", { maximumFractionDigits: 2 }) : String(r);
  }
  function show(v) {
    if (v == null) return "";
    if (typeof v === "boolean") return v ? "○" : "✕";
    if (typeof v === "object" && typeof v.n === "number") {
      if (v.unit === "time") { const m = Math.round(v.n), s = m < 0 ? "-" : ""; return s + Math.floor(Math.abs(m) / 60) + ":" + String(Math.abs(m) % 60).padStart(2, "0"); }
      return fmt(v.n) + (v.unit || "");
    }
    return String(v);
  }
  // A cell's address (B3) and the names of the columns, for the guide.
  const api = Object.freeze({ evalGrid, isFormula, startsWithEqual, address, colName, readNumber, FUNCS, PLACES });
  root.NoteCalc = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
