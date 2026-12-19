// ================================================================
// vocab_ui.js —— 単語帳表示・操作関連（完全版）
// 読み込み順: app.js → game_core.js → vocab_ui.js
// ================================================================
(function() {
    "use strict";
    window.escapeVocabText = function(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function(char) {
            return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char];
        });
    };
    // A meaning may take several lines (a phrase, then its Japanese). Each line is trimmed and
    // empty lines dropped, so a stray Enter leaves no gap.
    window.cleanMeaningText = function(value) {
        return String(value == null ? '' : value).split(/\r?\n/).map(function(line) { return line.trim(); }).filter(Boolean).join('\n');
    };
    // Meaning boxes are text areas: Enter adds a line break and the box grows to fit.
    window.growMeaningBox = function(box) {
        var fit = function() { box.style.height = 'auto'; box.style.height = Math.max(36, box.scrollHeight + 2) + 'px'; };
        box.addEventListener('input', fit);
        requestAnimationFrame(fit);
    };

    // ================================================================
    // 1. データ変換・ユーティリティ
    // ================================================================

    window.migrateVocabData = function(words) {
        return words.map(function(w) {
            if (!w.meanings || w.meanings.length === 0) {
                w.meanings = [];
                var mStr = w.meaning || "";
                var hasCircle = /[①-⑳]/.test(mStr);
                if (hasCircle) {
                    var parts = mStr.split(/(?=[①-⑳])/).map(function(p) {
                        return p.replace(/[①-⑳]/g, '').trim();
                    }).filter(function(p) { return p; });
                    // 「［まれ］」 at the start of a meaning marks it seldom used (pasted or typed lists).
                    w.meanings = parts.map(function(p, i) {
                        var minor = /^[［\[]まれ[］\]]\s*/.test(p);
                        var m = { id: w.num + "-" + i, text: p.replace(/^[［\[]まれ[］\]]\s*/, ''), status: 'none', history: [] };
                        if (minor) m.minor = true;
                        return m;
                    });
                } else {
                    w.meanings.push({ id: w.num + "-0", text: mStr.trim(), status: 'none', history: [] });
                }
            }
            return w;
        });
    };

    window.formatWordForDisplay = function(str) {
        return str.replace(/[;；].*$/g, '')
            .replace(/（[^）]*）/g, '')
            .replace(/\([^)]*\)/g, '')
            .replace(/(動|名|形|副|代|接|前|自動|他動)[:：]\s*/g, '')
            .replace(/〜[をにがとへでや]\s*/g, '')
            .replace(/^[ ,　]+/, '')
            .trim();
    };

    window.stemWord = function(word) {
        var w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
        if (w.length < 4) return w;
        if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
        if (w.length > 5 && w.endsWith('ing')) {
            var s = w.slice(0, -3);
            if (s.length >= 3 && s[s.length - 1] === s[s.length - 2] && !/[aeiou]/.test(s[s.length - 1])) s = s.slice(0, -1);
            if (s.length >= 3) return s;
        }
        if (w.length > 4 && w.endsWith('ed')) {
            var s2 = w.slice(0, -2);
            if (s2.length >= 3 && s2[s2.length - 1] === s2[s2.length - 2] && !/[aeiou]/.test(s2[s2.length - 1])) s2 = s2.slice(0, -1);
            if (s2.length >= 3) return s2;
        }
        if (w.length > 5 && w.endsWith('est')) return w.slice(0, -3);
        if (w.length > 4 && w.endsWith('er')) return w.slice(0, -2);
        if (w.length > 4 && w.endsWith('ly')) return w.slice(0, -2);
        if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
        if (w.length > 4 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
        return w;
    };

    window.rebuildVocabStemIndex = function() {
        window._vocabStemIndex = {};
        if (!Array.isArray(vocabList)) return;
        vocabList.forEach(function(v) {
            var sk = window.stemWord(v.word);
            if (sk && sk.length >= 4 && !window._vocabStemIndex[sk]) window._vocabStemIndex[sk] = v;
        });
    };

    window.findVocabByToken = function(cleanKey) {
        if (!cleanKey) return null;
        var m = vocabList.find(function(v) { return v.word.toLowerCase() === cleanKey; });
        if (m) return m;
        var sk = window.stemWord(cleanKey);
        if (sk && sk.length >= 4 && window._vocabStemIndex && window._vocabStemIndex[sk]) return window._vocabStemIndex[sk];
        // Plain inflections the stem rules miss: apples, studies, chatted, making, tried.
        var forms = [], w = cleanKey;
        if (/s$/.test(w)) forms.push(w.slice(0, -1));
        if (/ies$/.test(w)) forms.push(w.slice(0, -3) + 'y');
        if (/ied$/.test(w)) forms.push(w.slice(0, -3) + 'y');
        if (/ed$/.test(w)) forms.push(w.slice(0, -1), w.slice(0, -2));
        if (/ing$/.test(w)) forms.push(w.slice(0, -3), w.slice(0, -3) + 'e');
        if (/([bcdfgklmnprstvz])\1(ed|ing)$/.test(w)) forms.push(w.replace(/([bcdfgklmnprstvz])\1(ed|ing)$/, '$1'));
        for (var i = 0; i < forms.length; i++) {
            var form = forms[i];
            if (form.length < 2) continue;
            var hit = vocabList.find(function(v) { return String(v.word || '').toLowerCase() === form; });
            if (hit) return hit;
        }
        return null;
    };

    // ================================================================
    // 2. UIラベル・範囲適用
    // ================================================================

    window.relabelUiText = function() {
        var pairs = [['和訳', '意味'], ['英訳', '単語'], ['(1〜100)', '(1〜)'], ['（1〜100）', '(1〜)']];
        var protect = ['和訳未取得', '総和訳'];
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode: function(node) {
                var p = node.parentElement;
                if (!p) return NodeFilter.FILTER_REJECT;
                var tag = p.tagName;
                if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT') return NodeFilter.FILTER_REJECT;
                // The reader translates English, so 和訳 stays 和訳 there.
                if (p.closest('#view-reader, #penguinLoadingOverlay')) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        var targets = [];
        var n;
        while ((n = walker.nextNode())) targets.push(n);
        targets.forEach(function(node) {
            var t = node.nodeValue;
            protect.forEach(function(p, i) {
                if (t.indexOf(p) !== -1) t = t.split(p).join('�P' + i + '�');
            });
            var changed = false;
            pairs.forEach(function(pair) {
                if (t.indexOf(pair[0]) !== -1) { t = t.split(pair[0]).join(pair[1]); changed = true; }
            });
            protect.forEach(function(p, i) {
                var tok = '�P' + i + '�';
                if (t.indexOf(tok) !== -1) { t = t.split(tok).join(p); changed = true; }
            });
            if (changed) node.nodeValue = t;
        });
    };

    window.applyVocabMaxRange = function() {
        var maxNum = window.VocabOrder ? window.VocabOrder.maxNo(vocabList) : vocabList.reduce(function(m, w) {
            var n = parseInt(w.num);
            return isNaN(n) ? m : Math.max(m, n);
        }, 0);
        if (maxNum <= 0) return;
        ['flashcardRangeEnd', 'vocabRangeEnd'].forEach(function(id) {
            var el = document.getElementById(id);
            if (el) el.value = maxNum;
        });
    };

    // ================================================================
    // 3. 単語状態・統計
    // ================================================================

    window.wordOverallStatus = function(w) {
        if (!w.meanings || w.meanings.length === 0) return 'none';
        var sts = w.meanings.map(function(m) { return m.status || 'none'; });
        if (sts.every(function(s) { return s === 'ok'; })) return 'ok';
        if (sts.some(function(s) { return s === 'bad'; })) return 'bad';
        if (sts.some(function(s) { return s === 'so'; })) return 'so';
        // 一部の意味だけが定着している単語を「定着済み」に含めない。
        if (sts.some(function(s) { return s === 'ok'; })) return 'so';
        return 'none';
    };

    window.showVocabStatsPopup = function() {
        var old = document.getElementById('vocabStatsOverlay');
        if (old) old.remove();
        var meanings=vocabList.flatMap(function(w){return w.meanings&&w.meanings.length?w.meanings:[w];});
        var total=meanings.length,ok=0,so=0,bad=0,none=0;meanings.forEach(function(m){if(m.status==='ok')ok++;else if(m.status==='so')so++;else if(m.status==='bad')bad++;else none++;});
        var denom = total || 1;
        var pct = function(v) { return total ? Math.round(v / denom * 100) : 0; };
        var segs = [
            { value: ok, color: '#10B981', label: '○' },
            { value: so, color: '#F59E0B', label: '△' },
            { value: bad, color: '#EF4444', label: '✕' },
            { value: none, color: '#64748B', label: 'ー' }
        ];
        var r = 42,
            c = 2 * Math.PI * r,
            offset = 0,
            circles = '';
        segs.forEach(function(seg) {
            var frac = seg.value / denom;
            var len = frac * c;
            if (len > 0) circles += '<circle r="' + r + '" cx="60" cy="60" fill="none" stroke="' + seg.color + '" stroke-width="14" stroke-dasharray="' + len + ' ' + (c - len) + '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 60 60)"/>';
            offset += len;
        });
        if (total === 0) circles = '<circle r="' + r + '" cx="60" cy="60" fill="none" stroke="#334155" stroke-width="14"/>';
        var listHtml = '';
        segs.forEach(function(seg) {
            listHtml += '<div style="display:flex; align-items:center; justify-content:space-between; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.08); font-size:13px;"><span style="display:flex; align-items:center; gap:8px;"><span style="width:12px; height:12px; border-radius:3px; background:' + seg.color + '; display:inline-block;"></span>' + seg.label + '</span><span style="font-weight:800;">' + seg.value + '件 <span style="color:var(--text-sub); font-weight:600;">(' + pct(seg.value) + '%)</span></span></div>';
        });
        var ov = document.createElement('div');
        ov.id = 'vocabStatsOverlay';
        ov.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.75); z-index:99999; display:flex; align-items:center; justify-content:center; backdrop-filter:blur(5px);";
        var box = document.createElement('div');
        box.style.cssText = "background:var(--card-bg); border:1px solid var(--cosmic-cyan); border-radius:16px; padding:20px; width:88%; max-width:340px; color:#fff; box-shadow:0 10px 30px rgba(0,0,0,0.6);";
        var currentBook = (typeof textbooksPool !== 'undefined' && Array.isArray(textbooksPool)) ? textbooksPool.find(function(b) { return b.id === currentTextbook; }) : null;
        var bookName = window.escapeVocabText(currentBook ? currentBook.name : '共通単語帳');
        box.innerHTML = '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;"><div style="font-size:16px; font-weight:900;">単語帳の詳細</div><button id="vocabStatsClose" style="background:none; border:none; color:var(--text-sub); font-size:20px; cursor:pointer; line-height:1;">×</button></div><div style="text-align:center; font-size:12px; color:var(--cosmic-purple-light); font-weight:800; margin-bottom:8px;">📔 ' + bookName + '</div><div style="text-align:center; font-size:13px; margin-bottom:12px;">登録された意味: <strong style="color:var(--cosmic-cyan); font-size:18px;">' + total + '</strong> 件</div><div style="display:flex; justify-content:center; margin-bottom:14px;"><svg width="120" height="120" viewBox="0 0 120 120">' + circles + '<text x="60" y="64" text-anchor="middle" fill="#fff" font-size="16" font-weight="900">' + total + '</text></svg></div>' + listHtml + '<div id="vocabStatsPeers"></div>';
        ov.appendChild(box);
        document.body.appendChild(ov);
        ov.querySelector('#vocabStatsClose').onclick = function() { ov.remove(); };
        ov.onclick = function(e) { if (e.target === ov) ov.remove(); };
        // Everyone's donuts on this book, mine included, best ○ rate first (10.176).
        // The comparison covers every player (the friends/all toggle went away with
        // the friend feature in 10.241).
        (async function() {
            var host = ov.querySelector('#vocabStatsPeers');
            if (!host || !window.BookProgress || typeof window.BookProgress.everyone !== 'function') return;
            var bookId = String(currentTextbook || '');
            var bookTitle = currentBook ? String(currentBook.name || '') : '';
            var rate = function(c) { return c.total ? c.ok / c.total : 0; };
            var donut = function(c) {
                var r2 = 26, circ = 2 * Math.PI * r2, off = 0, parts = '';
                [[c.ok, '#10B981'], [c.so, '#F59E0B'], [c.bad, '#EF4444'], [c.none, '#64748B']].forEach(function(seg) {
                    var len = c.total ? seg[0] / c.total * circ : 0;
                    if (len > 0) parts += '<circle r="' + r2 + '" cx="32" cy="32" fill="none" stroke="' + seg[1] + '" stroke-width="9" stroke-dasharray="' + len + ' ' + (circ - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 32 32)"/>';
                    off += len;
                });
                if (!c.total) parts = '<circle r="' + r2 + '" cx="32" cy="32" fill="none" stroke="#334155" stroke-width="9"/>';
                return '<svg width="64" height="64" viewBox="0 0 64 64">' + parts + '<text x="32" y="36" text-anchor="middle" fill="#fff" font-size="12" font-weight="900">' + Math.round(rate(c) * 100) + '%</text></svg>';
            };
            var drawToken = 0;
            async function draw() {
                var token = ++drawToken;
                host.innerHTML = '';
                var head = document.createElement('div');
                head.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:14px;';
                var title = document.createElement('div');
                title.style.cssText = 'font-size:12.5px; font-weight:900;';
                title.textContent = 'みんなの進み具合';
                head.append(title);
                var body = document.createElement('div');
                body.innerHTML = '<div style="margin-top:10px; font-size:11.5px; color:var(--text-sub); text-align:center;">読み込み中…</div>';
                host.append(head, body);
                var people = [];
                try { people = await window.BookProgress.everyone(); } catch (e) { people = []; }
                if (!ov.isConnected || token !== drawToken) return;
                var rows = [{ name: 'あなた', mine: true, counts: { ok: ok, so: so, bad: bad, none: none, total: total } }];
                (Array.isArray(people) ? people : []).forEach(function(p) {
                    var books = p.books || [];
                    // The same book under another id (a copy kept under the same name) counts too (10.184).
                    var b = books.find(function(x) { return x.id === bookId; }) || (bookTitle ? books.find(function(x) { return x.name === bookTitle || x.name === bookTitle.slice(0, 60); }) : null);
                    if (!b) return;
                    // Older summaries carry no ○/△/✕/ー split: draw from the learned-word count instead.
                    var counts = b.counts || { ok: b.done || 0, so: 0, bad: 0, none: Math.max(0, (b.total || 0) - (b.done || 0)), total: b.total || 0 };
                    if (counts.total) rows.push({ name: p.name, mine: false, counts: counts });
                });
                if (rows.length < 2) {
                    body.innerHTML = '<div style="margin-top:12px; font-size:11.5px; color:var(--text-sub); text-align:center;">' + 'この本をやっている人はまだいません' + '</div>';
                    return;
                }
                rows.sort(function(a, b) { return rate(b.counts) - rate(a.counts); });
                var shown = rows.slice(0, 30);
                var html = '';
                shown.forEach(function(row) {
                    html += '<div style="display:flex; align-items:center; gap:10px; padding:7px 0; border-bottom:1px solid rgba(255,255,255,0.08);">' + donut(row.counts) + '<div style="min-width:0;"><div style="font-size:13px; font-weight:800; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;' + (row.mine ? ' color:var(--cosmic-cyan);' : '') + '">' + window.escapeVocabText(row.name) + '</div><div style="font-size:11.5px; color:var(--text-sub);">○' + row.counts.ok + ' △' + row.counts.so + ' ✕' + row.counts.bad + ' ー' + row.counts.none + '</div></div></div>';
                });
                if (rows.length > shown.length) html += '<div style="margin-top:8px; font-size:11px; color:var(--text-sub); text-align:center;">○率の高い順に' + shown.length + '人まで表示しています</div>';
                body.innerHTML = html;
            }
            draw();
        })();
    };

    window.injectVocabStatsButton = function() {
        if (document.getElementById('vocabStatsBtn')) return;
        var titleEl = document.getElementById('vocabBookTitle');
        if (!titleEl) return;
        var row = titleEl.closest ? titleEl.closest('.vocab-book-heading') : null;
        var parent = row || titleEl.parentElement;
        if (!parent) return;
        var btn = document.createElement('button');
        btn.id = 'vocabStatsBtn';
        btn.setAttribute('aria-label', '単語帳の詳細');
        btn.type = 'button';
        btn.className = 'vocab-add-word';
        btn.style.cssText = "flex-shrink:0;";
        btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-5M13 17V7M18 17v-8"/></svg>';
        btn.onclick = function(e) { e.stopPropagation(); window.showVocabStatsPopup(); };
        if (row) {
            var addBtn = document.getElementById('vocabAddWord');
            if (addBtn && addBtn.parentElement === row) row.insertBefore(btn, addBtn); else row.appendChild(btn);
        } else {
            if (getComputedStyle(parent).display === 'block') {
                parent.style.display = 'flex';
                parent.style.alignItems = 'center';
                parent.style.gap = '8px';
            }
            parent.appendChild(btn);
        }
    };

    // ================================================================
    // 4. 一括インポート・削除・リセット
    // ================================================================


    // Words from an AI (the 英単語帳 and 用語・年号 prompts): {"words":[{num, word, meanings:[{text, pos, minor, blankOnly}], sub}]}.
    // Each meaning becomes one card; a line break in a meaning is kept. Only the numbers given are
    // added or replaced, and a replaced word keeps its unit, display number and links.
    function importAiWords(data, existing) {
        var list = data && Array.isArray(data.words) ? data.words : null;
        if (!list) throw new Error('「words」の一覧が見つかりません。AIの出力をそのまま貼り付けてください。');
        var words = JSON.parse(JSON.stringify(existing || [])), pendingNames = [];
        list.forEach(function(item, index) {
            var num = Number(item && item.num), head = String(item && item.word || '').trim();
            if (!Number.isInteger(num) || num < 1 || !head) throw new Error((index + 1) + '件目に番号と単語がありません。');
            // Senses numbered ①② inside one text (an AI often does this) are separate cards: split them, each
            // keeping the 品詞 and marks. A two-line phrase (English, then Japanese) is never split.
            var given = [];
            (Array.isArray(item.meanings) ? item.meanings : []).forEach(function(m) {
                m = typeof m === 'string' ? { text: m } : (m || {});
                var text = String(m.text || '').replace(/\\n/g, '\n').trim();
                if (text.indexOf('\n') < 0 && /^[①-⑳]/.test(text) && /.[①-⑳]/.test(text))
                    text.split(/(?=[①-⑳])/).forEach(function(part) { part = part.replace(/^[①-⑳]\s*/, '').trim(); if (part) given.push(Object.assign({}, m, { text: part })); });
                else given.push(m);
            });
            var meanings = given.map(function(m) {
                m = typeof m === 'string' ? { text: m } : (m || {});
                var lines = String(m.text || '').replace(/\\n/g, '\n').split(/\r?\n/).map(function(l) { return l.trim(); }).filter(Boolean);
                return lines.length ? { text: lines.join('\n'), partOfSpeech: String(m.pos || m.partOfSpeech || '').trim(), minor: m.minor === true, blankOnly: m.blankOnly === true } : null;
            }).filter(Boolean).map(function(m, k) {
                var meaning = { id: num + '-' + k, text: m.text, status: 'none', history: [] };
                if (m.partOfSpeech) meaning.partOfSpeech = m.partOfSpeech;
                if (m.minor) meaning.minor = true;
                // 用語・年号モード: a line that asks only its 「」 terms (the 用語・年号 prompt).
                if (m.blankOnly) meaning.blankOnly = true;
                return meaning;
            });
            if (!meanings.length) throw new Error('「' + head + '」に意味がありません。');
            var word = { num: num, word: head, meaning: meanings.length === 1 ? meanings[0].text : meanings.map(function(m, k) { return (k < 20 ? String.fromCharCode(0x2460 + k) : '(' + (k + 1) + ')') + m.text.split('\n').join(' '); }).join(''), meanings: meanings, sub: String(item.sub || '').trim() };
            var givenImportance = Number(item.importance);
            if (Number.isInteger(givenImportance) && givenImportance >= 1 && givenImportance <= 5) word.importance = givenImportance;
            var at = words.findIndex(function(w) { return Number(w.num) === num; });
            if (at >= 0) ['unit', 'no', 'links', 'related'].forEach(function(key) { if (words[at][key] !== undefined) word[key] = words[at][key]; });
            if (word.importance === undefined && at >= 0 && words[at].importance !== undefined) word.importance = words[at].importance;
            // Related words by name (10.153): "links":[{"word":"obey","kind":"syn"}] or "related":[…]; a word of this book
            // becomes a link, any other a related word.
            var given = [].concat(Array.isArray(item.links) ? item.links : [], Array.isArray(item.related) ? item.related : []).map(function(r) {
                return typeof r === 'string' ? { name: r, kind: 'rel' } : { name: String((r && (r.word || r.text)) || '').trim().slice(0, 60), kind: r && r.kind };
            }).filter(function(r) { return r.name; });
            if (given.length && window.WordRelations) pendingNames.push([num, given.map(function(r) { return { name: r.name, kind: window.WordRelations.kindOf(r.kind) }; })]);
            if (at < 0 && item.unit && window.VocabOrder && window.VocabOrder.cleanUnit(item.unit)) word.unit = window.VocabOrder.cleanUnit(item.unit);
            if (at >= 0) words[at] = word; else words.push(word);
        });
        pendingNames.forEach(function(entry) { window.WordRelations.applyNames(words, entry[0], entry[1]); });
        words.sort(function(a, b) { return Number(a.num) - Number(b.num); });
        return words;
    }
    window.importAiWords = importAiWords;

    window.parseVocabImport = function(text, existing) {
        text = text.trim();
        if (!text) return JSON.parse(JSON.stringify(existing || []));
        // An AI answer may come in a code block.
        var unfenced = text.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
        if (unfenced[0] === '{') {
            var data;
            try { data = JSON.parse(unfenced); } catch (e) { throw new Error('AIの出力を読み取れませんでした。最初の { から最後の } までをそのまま貼り付けてください。'); }
            return importAiWords(data, existing);
        }
        if (text[0] === '[') {
            var parsed = JSON.parse(text);
            if (!Array.isArray(parsed) || !parsed.every(function(w) { return w && w.word && Number.isInteger(Number(w.num)) && Number(w.num) > 0; })) throw new Error('JSONには番号と単語を指定してください。');
            return window.migrateVocabData(parsed);
        }
        var words = JSON.parse(JSON.stringify(existing || [])), names = [];
        text.split('\n').forEach(function(line, index) {
            if (!line.trim()) return;
            var parts = line.split(':');
            // An optional last part with the related words: 「同=follow,obey 反=lead 関=leader」 (10.153).
            // (only as a fifth part, 番号:単語:意味:サブ情報:同=…, so a サブ情報 that starts with 同= stays サブ情報)
            var relation = parts.length > 4 && window.WordRelations && window.WordRelations.isRelationField(parts[parts.length - 1]) ? parts.pop() : '';
            if (parts.length < 3 || !Number.isInteger(Number(parts[0])) || Number(parts[0]) < 1 || !parts[1].trim() || !parts[2].trim()) throw new Error((index + 1) + '行目を「番号:単語:意味:サブ情報」で入力してください。');
            var num = parts[0].trim();
            var meaning = parts[2].trim().replace(/(動|名|形|副|代|接|前|自動|他動)[:：]\s*/g, '').replace(/^[ ,　]+/, '');
            var word = window.migrateVocabData([{num:num,word:parts[1].trim(),meaning:meaning,sub:parts.slice(3).join(':').trim(),status:'none',history:[]}])[0];
            var at = words.findIndex(function(w) { return String(w.num) === String(num); });
            // A replaced word keeps what is its own here: its place, unit and relations (before 10.153 they were lost).
            if (at >= 0) ['no', 'unit', 'links', 'related'].forEach(function(key) { if (words[at][key] !== undefined) word[key] = words[at][key]; });
            if (at >= 0) words[at] = word; else words.push(word);
            if (relation) names.push([num, window.WordRelations.parseRelationField(relation)]);
        });
        // Relations once every word is in: a word of this book is a link (both ways), any other a related word.
        names.forEach(function(entry) { window.WordRelations.applyNames(words, entry[0], entry[1]); });
        words.sort(function(a,b) { return Number(a.num) - Number(b.num); });
        return words;
    };

    window.handleBulkWordImport = async function() {
        var input = document.getElementById('bulkWordInput');
        if (!input) return;
        var text = input.value.trim();
        if (!text) return;
        if (text[0] === '[' && !confirm("バックアップデータで完全に上書きしますか？")) return;
        var beforeImport = JSON.parse(JSON.stringify(vocabList || []));
        try { vocabList = window.parseVocabImport(text, vocabList); }
        catch (error) { alert(error.message); return; }
        // Related words that are headwords of the player's other books become links to them.
        try { await promote(vocabList, currentTextbook, beforeImport); } catch (e) { console.warn('[relations] promote', e); }
        if(!vocabList.length)window.VocabMaster.confirmEmpty(currentTextbook||"default");
        userStats.vocab_reg = vocabList.length;
        window.saveUserStats();
        // 管理者の教材登録は通常の「手動セーブ待ち」に入れず、教材本体を
        // その場で共有保存先へ確定する。新規教材でも直後から読み直せる。
        if (typeof window.saveVocabMasterToStorage === 'function') await window.saveVocabMasterToStorage();
        if (typeof window.saveVocabProgressLocally === 'function') window.saveVocabProgressLocally();
        if (typeof window.__captureManualVocabDraft === 'function') window.__captureManualVocabDraft();
        window.renderVocabList();
        window.renderBulkDeleteList();
        input.value = "";
        alert("一括インポートが完了しました。");
    };

    window.renderBulkDeleteList = function() {
        var c = document.getElementById('bulkDeleteListContainer');
        if (!c) return;
        c.innerHTML = "";
        (window.VocabOrder ? window.VocabOrder.sort(vocabList) : vocabList).forEach(function(w) {
            var row = document.createElement('div');
            row.style.cssText = "display:flex; align-items:center; gap:8px; padding:6px; border-bottom:1px solid rgba(255,255,255,0.05); font-size:13px;";
            row.innerHTML = '<input type="checkbox" class="bulk-delete-chk" value="' + w.num + '"><span style="color:var(--text-sub);">#' + (window.VocabOrder ? window.VocabOrder.no(w) : w.num) + '</span><strong>' + window.escapeVocabText(w.word) + '</strong>';
            c.appendChild(row);
        });
    };


    window.showCustomBulkDeleteConfirm = function(count, numsToDelete) {
        if (document.getElementById('bulkDelOverlayLayer')) return;
        var overlay = document.createElement('div');
        overlay.id = 'bulkDelOverlayLayer';
        overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.75); z-index:99999; display:flex; align-items:center; justify-content:center; backdrop-filter: blur(5px);";
        var box = document.createElement('div');
        box.style.cssText = "background:var(--card-bg); border:1px solid #EF4444; border-radius:16px; padding:24px; width:85%; max-width:320px; text-align:center; box-shadow: 0 10px 30px rgba(0,0,0,0.6);";
        box.innerHTML = '<div style="color:white; font-size:18px; font-weight:800; margin-bottom:12px;">一括削除</div> <div style="color:var(--text-sub); font-size:13px; margin-bottom:24px; line-height:1.5;">選択された <strong style="color:white;">' + count + '</strong> 件の単語を完全に削除しますか？</div> <div style="display:flex; gap:12px;"> <button style="flex:1; padding:12px; border-radius:10px; border:none; background:var(--input-bg); color:var(--text-main); font-weight:700; cursor:pointer;" id="cancelBulkDelBtn">キャンセル</button> <button style="flex:1; padding:12px; border-radius:10px; border:none; background:#EF4444; color:white; font-weight:700; cursor:pointer;" id="confirmBulkDelBtn">削除する</button> </div>';
        overlay.appendChild(box);
        document.body.appendChild(overlay);
        document.getElementById('cancelBulkDelBtn').onclick = function() { document.body.removeChild(overlay); };
        document.getElementById('confirmBulkDelBtn').onclick = function() {
            vocabList = vocabList.filter(function(w) { return !numsToDelete.includes(String(w.num)); });
            if(!vocabList.length)window.VocabMaster.confirmEmpty(currentTextbook||"default");
            userStats.delete_count += numsToDelete.length;
            userStats.vocab_reg = vocabList.length;
            window.saveUserStats();
            window.saveVocabToStorage();
            window.renderVocabList();
            window.renderBulkDeleteList();
            document.body.removeChild(overlay);
        };
    };


    window.showCustomBulkResetConfirm = function(count, numsToReset) {
        if (document.getElementById('bulkResetOverlayLayer')) return;
        var overlay = document.createElement('div');
        overlay.id = 'bulkResetOverlayLayer';
        overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.75); z-index:99999; display:flex; align-items:center; justify-content:center; backdrop-filter: blur(5px);";
        var box = document.createElement('div');
        box.style.cssText = "background:var(--card-bg); border:1px solid #10B981; border-radius:16px; padding:24px; width:85%; max-width:320px; text-align:center; box-shadow: 0 10px 30px rgba(0,0,0,0.6);";
        box.innerHTML = '<div style="color:white; font-size:18px; font-weight:800; margin-bottom:12px;">🔄 理解度の一括リセット</div> <div style="color:var(--text-sub); font-size:13px; margin-bottom:24px; line-height:1.5;">選択された <strong style="color:white;">' + count + '</strong> 件の単語の理解度を初期状態に戻しますか？</div> <div style="display:flex; gap:12px;"> <button style="flex:1; padding:12px; border-radius:10px; border:none; background:var(--input-bg); color:var(--text-main); font-weight:700; cursor:pointer;" id="cancelBulkResetBtn">やめる</button> <button style="flex:1; padding:12px; border-radius:10px; border:none; background:#10B981; color:white; font-weight:700; cursor:pointer;" id="confirmBulkResetBtn">リセット</button> </div>';
        overlay.appendChild(box);
        document.body.appendChild(overlay);
        document.getElementById('cancelBulkResetBtn').onclick = function() { document.body.removeChild(overlay); };
        document.getElementById('confirmBulkResetBtn').onclick = function() {
            vocabList.forEach(function(w) {
                if (numsToReset.includes(String(w.num))) {
                    w.status = "none";
                    w.history = [];
                    if (w.meanings) w.meanings.forEach(function(m) { m.status = "none";
                        m.history = []; });
                }
            });
            userStats.vocab_fixed = vocabList.filter(function(w) { return w.meanings && w.meanings.some(function(m) { return m.status === 'ok'; }); }).length;
            window.saveUserStats();
            window.saveVocabToStorage();
            window.renderVocabList();
            window.renderBulkDeleteList();
            document.body.removeChild(overlay);
        };
    };


    // ================================================================
    // 5. フィルタ・削除確認
    // ================================================================

    var selectedUnderstanding=new Set(),selectedExtras=new Set(),noteScope=0,selectedUnit='',selectedUnitNums=null;
    // (10.330) 正答率で絞る: '' or 'ge70' / 'lt50' (the ○ share of every answer kept for the word's meanings).
    var rateFilter='';
    window.vocabAnswerRate=function(w){var ok=0,all=0;var list=(w&&w.meanings&&w.meanings.length)?w.meanings:[w||{}];list.forEach(function(m){(Array.isArray(m&&m.history)?m.history:[]).forEach(function(x){if(x==='ok'||x==='so'||x==='bad'){all++;if(x==='ok')ok++;}});});return all?ok/all:null;};
    function rateMatches(w){if(!rateFilter)return true;var r=window.vocabAnswerRate(w);if(r===null)return false;var m=/^(ge|lt)(\d+)$/.exec(rateFilter);if(!m)return true;var pct=r*100,n=Number(m[2]);return m[1]==='ge'?pct>=n:pct<n;}
    window.setVocabRate=function(value){rateFilter=/^(ge|lt)\d+$/.test(String(value||''))?String(value):'';var sel=document.getElementById('vocabRateFilter');if(sel){sel.value=rateFilter;sel.classList.toggle('active',!!rateFilter);}vocabFilter=JSON.stringify([[...selectedUnderstanding],[...selectedExtras],noteScope,rateFilter]);window.renderVocabList();};
    // Units: one chip per unit (an unbroken run of numbers with one name; the same name used again
    // further on is its own unit) with its range, size and how much is ○; choosing one filters the
    // list. 目次 lists them like a book's contents. Editors set a range's unit, and change a unit's
    // name or range from the contents. The units are part of the book's words, so they reach
    // everyone with the book (the admin editing mode, or 全員に配信・反映).
    function unitProgress(unit){var nums=new Set(unit.nums),meanings=[].concat.apply([],vocabList.filter(function(w){return nums.has(String(w.num));}).map(function(w){return w.meanings||[];})),ok=meanings.filter(function(m){return m.status==='ok';}).length;return meanings.length?Math.round(ok/meanings.length*100):0;}
    function applyUnits(result,message){
        if(!result.changed){alert('その範囲に単語がありません。');return false;}
        var units=new Map(result.words.map(function(w){return [String(w.num),w.unit];}));
        vocabList.forEach(function(w){var unit=units.get(String(w.num));if(unit)w.unit=unit;else delete w.unit;});
        window.saveVocabToStorage();if(window.__captureManualVocabDraft)window.__captureManualVocabDraft();
        window.showToast?.(message||result.changed+'語の単元を設定しました。','ok');window.renderVocabList();return true;
    }
    var unitShape=function(){return vocabList.map(function(w){var x={num:w.num};if(w.no!==undefined)x.no=w.no;if(w.unit)x.unit=w.unit;return x;});};
    function selectUnit(key){selectedUnit=key;vocabPage=0;window.renderVocabList();}
    function openUnitContents(){
        var units=window.VocabOrder.units(vocabList),editable=window.canEditCurrentTextbook?window.canEditCurrentTextbook():window.isAdmin;
        var modal=window.openLibraryDialog('目次','<ol class="vocab-unit-toc"></ol><div class="library-editor-actions"><button type="button" data-library-close>閉じる</button></div>');
        modal.classList.add('vocab-unit-toc-dialog');
        var list=modal.querySelector('.vocab-unit-toc');
        var row=function(key,name,detail,unit){
            var li=document.createElement('li');if(selectedUnit===key)li.className='is-current';
            var open=document.createElement('button');open.type='button';open.className='vocab-unit-toc-open';
            var title=document.createElement('strong');title.textContent=name;var small=document.createElement('small');small.textContent=detail;open.append(title,small);
            open.onclick=function(){window.closeLibraryDialog();selectUnit(key);};
            li.append(open);
            if(unit&&editable){
                var edit=document.createElement('button');edit.type='button';edit.className='vocab-unit-toc-edit';edit.textContent='編集';edit.setAttribute('aria-label',name+'を編集');
                edit.onclick=function(){
                    if(li.querySelector('form'))return;
                    var form=document.createElement('form');form.className='vocab-unit-toc-form';
                    form.innerHTML='<label>名前<input type="text" maxlength="60" data-unit-edit-name></label><label>番号<input type="number" min="1" step="1" data-unit-edit-from></label><span>〜</span><label><input type="number" min="1" step="1" data-unit-edit-to aria-label="最後の番号"></label><button type="submit">保存</button><button type="button" data-unit-remove>単元を外す</button>';
                    form.querySelector('[data-unit-edit-name]').value=unit.name;form.querySelector('[data-unit-edit-from]').value=unit.from;form.querySelector('[data-unit-edit-to]').value=unit.to;
                    var save=function(name){
                        try{
                            var result=window.VocabOrder.editUnit(unitShape(),unit.key,{name:name,from:form.querySelector('[data-unit-edit-from]').value,to:form.querySelector('[data-unit-edit-to]').value});
                            if(selectedUnit===unit.key)selectedUnit='';
                            if(applyUnits(result,name.trim()?'「'+name.trim()+'」を保存しました。':'「'+unit.name+'」を外しました。'))openUnitContents();
                        }catch(error){alert(error.message);}
                    };
                    form.onsubmit=function(event){event.preventDefault();var name=form.querySelector('[data-unit-edit-name]').value;if(!name.trim()){alert('名前を入れてください（外すときは「単元を外す」）。');return;}save(name);};
                    form.querySelector('[data-unit-remove]').onclick=function(){save('');};
                    li.append(form);form.querySelector('[data-unit-edit-name]').focus();
                };
                li.append(edit);
            }
            list.append(li);
        };
        row('','すべて',vocabList.length+'語');
        units.forEach(function(unit){row(unit.key,unit.name,'#'+unit.from+'–'+unit.to+' · '+unit.count+'語 · ○'+unitProgress(unit)+'%',unit);});
        if(!units.length){var empty=document.createElement('li');empty.className='vocab-unit-toc-empty';empty.textContent='まだ単元がありません。'+(editable?'一覧の上の「番号の範囲に単元を付ける」から作れます。':'');list.append(empty);}
    }
    window.openVocabUnitContents=openUnitContents;
    function unitContents(list){
        // Its own element just above the list, so the list itself still starts with its pages.
        var container=document.getElementById('vocabUnitContents');
        if(!container){container=document.createElement('div');container.id='vocabUnitContents';list.before(container);}
        container.replaceChildren();
        var units=window.VocabOrder?window.VocabOrder.units(vocabList):[];
        var options=document.createElement('datalist');options.id='vocabUnitOptions';
        Array.from(new Set(units.map(function(unit){return unit.name;}))).forEach(function(name){var option=document.createElement('option');option.value=name;options.append(option);});
        container.append(options);
        var current=selectedUnit?units.find(function(unit){return unit.key===selectedUnit;}):null;
        if(!current)selectedUnit='';
        selectedUnitNums=current?new Set(current.nums):null;
        var editable=window.canEditCurrentTextbook?window.canEditCurrentTextbook():window.isAdmin;
        if(!units.length&&!editable)return;
        var box=document.createElement('section');box.className='vocab-unit-contents';box.setAttribute('aria-label','単元');
        if(units.length){
            var row=document.createElement('div');row.className='vocab-unit-chips';
            var toc=document.createElement('button');toc.type='button';toc.className='vocab-unit-chip vocab-unit-toc-button';toc.innerHTML='<strong>目次</strong><small></small>';toc.querySelector('small').textContent=units.length+'単元';toc.onclick=openUnitContents;
            row.append(toc);
            var chip=function(key,label,detail){var button=document.createElement('button');button.type='button';button.className='vocab-unit-chip';button.setAttribute('aria-pressed',String(selectedUnit===key));button.dataset.unit=key;var title=document.createElement('strong');title.textContent=label;button.append(title);if(detail){var small=document.createElement('small');small.textContent=detail;button.append(small);}button.onclick=function(){selectUnit(key);};return button;};
            row.append(chip('','すべて',vocabList.length+'語'));
            units.forEach(function(unit){row.append(chip(unit.key,unit.name,'#'+unit.from+'–'+unit.to+' · '+unit.count+'語 · ○'+unitProgress(unit)+'%'));});
            box.append(row);
        }
        if(editable){
            var details=document.createElement('details');details.className='vocab-unit-assign';
            details.innerHTML='<summary>番号の範囲に単元を付ける</summary><div><label>番号<input type="number" min="1" step="1" data-unit-from aria-label="単元にする最初の番号"></label><span>〜</span><label><input type="number" min="1" step="1" data-unit-to aria-label="単元にする最後の番号"></label><label>単元<input type="text" maxlength="60" list="vocabUnitOptions" data-unit-name aria-label="単元の名前" placeholder="空欄で単元を外す"></label><button type="button" data-unit-apply>付ける</button></div>';
            details.querySelector('[data-unit-apply]').onclick=function(){
                try{
                    var from=Number(details.querySelector('[data-unit-from]').value),to=Number(details.querySelector('[data-unit-to]').value),name=details.querySelector('[data-unit-name]').value;
                    applyUnits(window.VocabOrder.assignUnit(unitShape(),from,to,name));
                }catch(error){alert(error.message);}
            };
            box.append(details);
        }
        container.append(box);
    }
    window.setVocabFilter = function(filter) {
        if(filter==='all'){selectedUnderstanding.clear();selectedExtras.clear();noteScope=0;rateFilter='';var rateSel=document.getElementById('vocabRateFilter');if(rateSel){rateSel.value='';rateSel.classList.remove('active');}}
        else if(filter==='note'){noteScope=(noteScope+1)%3;if(noteScope)selectedExtras.add('note');else selectedExtras.delete('note');}
        else {var group=['sticky'].includes(filter)?selectedExtras:selectedUnderstanding;if(group.has(filter))group.delete(filter);else group.add(filter);}
        document.querySelectorAll('.filter-scroller .pill-btn').forEach(function(button){var active=selectedUnderstanding.has(button.id.slice(7))||selectedExtras.has(button.id.slice(7));button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
        var noteButton=document.getElementById('filter-note');if(noteButton){noteButton.textContent=noteScope===1?'メモ · 自分':noteScope===2?'メモ · 全員':'メモ';noteButton.dataset.scope=String(noteScope);}
        vocabFilter=JSON.stringify([[...selectedUnderstanding],[...selectedExtras],noteScope,rateFilter]);
        window.renderVocabList();
    };

    window.showCustomDeleteConfirm = function(numStr) {
        if (document.getElementById('delOverlayLayer')) return;
        var overlay = document.createElement('div');
        overlay.id = 'delOverlayLayer';
        overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.75); z-index:99999; display:flex; align-items:center; justify-content:center; backdrop-filter: blur(5px);";
        var box = document.createElement('div');
        box.style.cssText = "background:var(--card-bg); border:1px solid #EF4444; border-radius:16px; padding:24px; width:85%; max-width:320px; text-align:center; box-shadow: 0 10px 30px rgba(0,0,0,0.6);";
        box.innerHTML = '<div style="color:white; font-size:18px; font-weight:800; margin-bottom:12px;">単語の削除</div> <div style="color:white; font-size:13px; margin-bottom:24px; line-height:1.5;">単語 <strong style="color:white;">#' + numStr + '</strong> を完全に削除しますか？</div> <div style="display:flex; gap:12px;"> <button style="flex:1; padding:12px; border-radius:10px; border:none; background:var(--input-bg); color:var(--text-main); font-weight:700; cursor:pointer;" id="cancelDelBtn">やめる</button> <button style="flex:1; padding:12px; border-radius:10px; border:none; background:#EF4444; color:white; font-weight:700; cursor:pointer;" id="confirmDelBtn">削除する</button> </div>';
        overlay.appendChild(box);
        document.body.appendChild(overlay);
        document.getElementById('cancelDelBtn').onclick = function() { document.body.removeChild(overlay); };
        document.getElementById('confirmDelBtn').onclick = function() {
            vocabList = vocabList.filter(function(w) { return String(w.num) !== String(numStr); });
            if(!vocabList.length)window.VocabMaster.confirmEmpty(currentTextbook||"default");
            userStats.delete_count++;
            userStats.vocab_reg = vocabList.length;
            window.saveUserStats();
            window.saveVocabToStorage();
            window.renderVocabList();
            window.renderBulkDeleteList();
            document.body.removeChild(overlay);
        };
    };

    // ================================================================
    // 6. カードスタイル
    // ================================================================

    window.getCardStyleByHistory = function(wordObj) {
        var defaultBg = "rgba(30, 41, 59, 0.85)";
        var allHistory = [];
        if (wordObj.meanings && wordObj.meanings.length > 0) {
            wordObj.meanings.forEach(function(m) {
                if (m.history && m.history.length > 0) allHistory = allHistory.concat(m.history);
            });
        }
        if (allHistory.length === 0) return 'background: ' + defaultBg + ';';
        var totalScore = 0;
        allHistory.forEach(function(h) {
            if (h === 'ok') totalScore += 1;
            else if (h === 'so') totalScore += 4;
            else if (h === 'bad') totalScore += 9;
        });
        var avg = totalScore / allHistory.length;
        var green = [16, 185, 129],
            yellow = [245, 158, 11],
            red = [239, 68, 68];
        var r, g, b;
        if (avg <= 5) {
            var ratio = (avg - 1) / (5 - 1);
            r = Math.round(green[0] + (yellow[0] - green[0]) * ratio);
            g = Math.round(green[1] + (yellow[1] - green[1]) * ratio);
            b = Math.round(green[2] + (yellow[2] - green[2]) * ratio);
        } else {
            var ratio2 = (avg - 5) / (9 - 5);
            r = Math.round(yellow[0] + (red[0] - yellow[0]) * ratio2);
            g = Math.round(yellow[1] + (red[1] - yellow[1]) * ratio2);
            b = Math.round(yellow[2] + (red[2] - yellow[2]) * ratio2);
        }
        return 'background: linear-gradient(135deg, rgba(' + r + ', ' + g + ', ' + b + ', 0.22) 0%, rgba(30, 41, 59, 0.9) 75%);';
    };

    window.getFlashcardStyleByHistory = function(wordData) {
        var cleanKey = String(wordData.en||'').toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()\[\]\"']/g, "");
        var vocabMatch = vocabList.find(function(v) { return wordData.num!=null?String(v.num)===String(wordData.num):v.word.toLowerCase()===cleanKey; });
        var targetMeaning=vocabMatch&&wordData.meaningId!=null&&(vocabMatch.meanings||[]).find(function(m){return String(m.id)===String(wordData.meaningId);});
        var allHistory = [];
        if(targetMeaning)allHistory=targetMeaning.history||[];
        else if (vocabMatch) {
            if (vocabMatch.history) allHistory = allHistory.concat(vocabMatch.history);
            (vocabMatch.meanings||[]).forEach(function(m){allHistory=allHistory.concat(m.history||[]);});
        } else {
            var memStatus = wordMemory[cleanKey];
            if (memStatus && memStatus !== 'none') allHistory.push(memStatus);
        }
        allHistory=allHistory.filter(function(h){return h==='ok'||h==='so'||h==='bad';});
        if (allHistory.length === 0) {
            var status=targetMeaning?targetMeaning.status:(vocabMatch&&vocabMatch.status);
            var rim={ok:'#10b981',so:'#f59e0b',bad:'#ef4444'}[status]||'#94a3b8';
            return "--flashcard-rim-color:"+rim+";background: radial-gradient(circle at center, rgba(255, 255, 255, 0.04) 0%, #130a24 75%, #090514 100%) !important; border: none !important; box-shadow: inset 0 0 0 2px "+rim+" !important;";
        }
        var totalScore = 0;
        allHistory.forEach(function(h) {
            if (h === 'ok') totalScore += 1;
            else if (h === 'so') totalScore += 4;
            else if (h === 'bad') totalScore += 9;
        });
        var avg = totalScore / allHistory.length;
        var green = [16, 185, 129],
            yellow = [245, 158, 11],
            red = [239, 68, 68];
        var r, g, b;
        if (avg <= 5) {
            var ratio = (avg - 1) / (5 - 1);
            r = Math.round(green[0] + (yellow[0] - green[0]) * ratio);
            g = Math.round(green[1] + (yellow[1] - green[1]) * ratio);
            b = Math.round(green[2] + (yellow[2] - green[2]) * ratio);
        } else {
            var ratio2 = (avg - 5) / (9 - 5);
            r = Math.round(yellow[0] + (red[0] - yellow[0]) * ratio2);
            g = Math.round(yellow[1] + (red[1] - yellow[1]) * ratio2);
            b = Math.round(yellow[2] + (red[2] - yellow[2]) * ratio2);
        }
        return '--flashcard-rim-color:rgb('+r+','+g+','+b+');background: radial-gradient(circle at center, rgba(' + r + ', ' + g + ', ' + b + ', 0.22) 0%, rgba(' + r + ', ' + g + ', ' + b + ', 0.12) 50%, rgba(' + r + ', ' + g + ', ' + b + ', 0) 100%);';
    };

    // The card's current understanding status, resolved the same way as the rim
    // colour above: the asked meaning first, then the word, then wordMemory.
    window.flashcardWordStatus = function(wordData) {
        var cleanKey = String(wordData.en||'').toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()\[\]\"']/g, "");
        var vocabMatch = vocabList.find(function(v) { return wordData.num!=null?String(v.num)===String(wordData.num):v.word.toLowerCase()===cleanKey; });
        var targetMeaning=vocabMatch&&wordData.meaningId!=null&&(vocabMatch.meanings||[]).find(function(m){return String(m.id)===String(wordData.meaningId);});
        var status=targetMeaning?targetMeaning.status:(vocabMatch?(vocabMatch.status||(typeof window.wordOverallStatus==='function'?window.wordOverallStatus(vocabMatch):null)):null);
        if(!status&&!vocabMatch){var memStatus=wordMemory[cleanKey];if(memStatus)status=memStatus;}
        return (status==='ok'||status==='so'||status==='bad')?status:'none';
    };

    // ================================================================
    // 7. 理解度更新（コア）
    // ================================================================

    window.updateMeaningStatus = function(wordNum, meaningId, status, event) {
        if(window.LearningData&&!window.LearningData.canSave(currentTextbook||'default'))return;
        if (event) { event.preventDefault(); event.stopPropagation(); }
        var wIdx = vocabList.findIndex(function(w) { return String(w.num) === String(wordNum); });
        if (wIdx >= 0) {
            var mIdx = vocabList[wIdx].meanings.findIndex(function(m) { return String(m.id) === String(meaningId); });
            if (mIdx >= 0) {
                if (status === 'none') {
                    vocabList[wIdx].meanings[mIdx].status = 'none';
                    vocabList[wIdx].meanings[mIdx].history = [];
                } else {
                    vocabList[wIdx].meanings[mIdx].status = status;
                    if (!vocabList[wIdx].meanings[mIdx].history) vocabList[wIdx].meanings[mIdx].history = [];
                    vocabList[wIdx].meanings[mIdx].history.push(status);

                }
                if (status !== 'none' && window.recordRankedWord) window.recordRankedWord(currentTextbook, wordNum);
                var combinedHistory = [];
                vocabList[wIdx].meanings.forEach(function(meaning) {
                    if (meaning.history && meaning.history.length) combinedHistory = combinedHistory.concat(meaning.history);
                });
                vocabList[wIdx].history = combinedHistory.slice(-20);
                if (typeof window.wordOverallStatus === 'function') {
                    vocabList[wIdx].status = window.wordOverallStatus(vocabList[wIdx]);
                }
                // 理解度はボタンを押した同じ処理内で端末へ確定する。
                // 通信・タイマー・手動セーブを待たないため、直後に画面を閉じても失われない。
                try {
                    var bookKey = (typeof currentTextbook !== 'undefined' && currentTextbook) ? currentTextbook : 'default';
                    var progressKey = window.getVocabProgressStorageKey(bookKey);
                    var progress = {};
                    try { progress = JSON.parse(localStorage.getItem(progressKey) || '{}') || {}; } catch (readError) { progress = {}; }
                    var changedWord = vocabList[wIdx];
                    var wordProgress = {
                        sig: window.buildWordSignature(changedWord),
                        status: changedWord.status || 'none',
                        history: Array.isArray(changedWord.history) ? changedWord.history.slice(-20) : [],
                        note: String(changedWord.note || ''),
                        sticky: !!changedWord.sticky,
                        meanings: {}
                    };
                    (changedWord.meanings || []).forEach(function(meaning) {
                        wordProgress.meanings[meaning.id] = {
                            status: meaning.status || 'none',
                            history: Array.isArray(meaning.history) ? meaning.history.slice(-20) : []
                        };
                    });
                    progress[String(changedWord.num)] = wordProgress;
                    currentUserVocabProgress = progress;
                    var changedAt = Date.now();
                    if(window.LearningData){
                        progress=window.LearningData.commit(bookKey,{[String(changedWord.num)]:wordProgress},changedWord.num);
                        changedAt=progress[String(changedWord.num)].editedAt;
                        currentUserVocabProgress=progress;
                    }
                    localStorage.setItem(progressKey, JSON.stringify(progress));
                    localStorage.setItem(progressKey + '__ts', String(changedAt));
                    window.__vocabProgressRevisionByBook = window.__vocabProgressRevisionByBook || {};
                    window.__vocabProgressRevisionByBook[bookKey] = (window.__vocabProgressRevisionByBook[bookKey] || 0) + 1;
                    if (typeof window.markVocabProgressDirty === 'function') window.markVocabProgressDirty(bookKey, changedWord.num);
                } catch (saveError) {
                    console.error('理解度の即時保存に失敗しました:', saveError);
                }
                // Rating a meaning in the book pays 1pt (10.192, per meaning since 10.193):
                // the claim key is word:meaning, once per meaning per day.
                if (status !== 'none' && window.StudyPoints) {
                    try {
                        var rewardBook = (typeof currentTextbook !== 'undefined' && currentTextbook) ? currentTextbook : 'default';
                        var rewardPool = typeof textbooksPool !== 'undefined' ? textbooksPool : [];
                        window.StudyPoints.reward('vocab', rewardBook, String(vocabList[wIdx].num) + ':' + String(meaningId), (typeof myId !== 'undefined' && myId) ? myId : 'GUEST-000', { word: vocabList[wIdx].word, bookName: (rewardPool.find(function(b) { return b.id === rewardBook; }) || {}).name });
                    } catch (pointError) { console.warn('理解度のポイント記録を確認してください', pointError); }
                }
                // 教材切替より前に、変更した教材の状態を同期的に退避する。
                // 後段の100msタイマーに任せると、その間に教材を切り替えた場合、
                // 切替先の教材として保存されて元の教材の変更が失われる。
                if (typeof window.__captureManualVocabDraft === 'function') {
                    window.__captureManualVocabDraft();
                }
                // 押したボタンだけを先に更新し、一覧全体の描画や通信を待たせない。
                if (event && event.currentTarget && event.currentTarget.parentElement) {
                    var colors = { ok: 'var(--word-ok)', so: 'var(--word-so)', bad: 'var(--word-bad)', none: 'rgba(255,255,255,0.3)' };
                    Array.prototype.forEach.call(event.currentTarget.parentElement.children, function(button) {
                        button.style.background = 'rgba(0,0,0,0.5)';
                        button.style.color = 'white';
                    });
                    event.currentTarget.style.background = colors[status] || colors.none;
                    event.currentTarget.style.color = status === 'bad' ? '#FFF' : (status === 'none' ? 'white' : '#000');
                    var card = event.currentTarget.closest ? event.currentTarget.closest('.word-row-container') : null;
                    if (card) card.setAttribute('style', window.getCardStyleByHistory(vocabList[wIdx]));
                }
                // 履歴部分も対象カードだけ即時更新し、一覧全体を作り直さない。
                var historyRows = document.querySelectorAll('[data-vocab-history="' + CSS.escape(String(wordNum)) + '"]');
                if (historyRows.length) {
                    var historyHtml = '';
                    vocabList[wIdx].meanings.forEach(function(meaning, meaningIndex) {
                        var marks = '';
                        (meaning.history || []).slice(-5).forEach(function(value) {
                            var mark = value === 'ok' ? '◯' : value === 'so' ? '△' : '✕';
                            var bg = value === 'ok' ? '#10B981' : value === 'so' ? '#F59E0B' : '#EF4444';
                            var color = value === 'so' ? '#0F172A' : 'white';
                            marks += '<span style="padding:2px 4px;border-radius:4px;font-size:9px;font-weight:800;background:' + bg + ';color:' + color + ';">' + mark + '</span>';
                        });
                        if (!marks) marks = '<span style="color:var(--text-sub);font-size:10px;padding:0 4px;">-</span>';
                        historyHtml += '<div style="display:flex;gap:2px;align-items:center;">' + marks + '</div>';
                        if (meaningIndex < vocabList[wIdx].meanings.length - 1) historyHtml += '<span style="color:rgba(255,255,255,0.2);font-size:12px;font-weight:bold;">/</span>';
                    });
                    historyRows.forEach(function(row){row.innerHTML=historyHtml;});
                }
                if (typeof window.updateVocabCardUi === 'function') window.updateVocabCardUi(wordNum);
                // 原因だった全単語の集計・端末保存・一覧再描画は、描画後に1回へまとめる。
                var queueWork = function() {
                    if (window.__meaningStatusWorkTimer) clearTimeout(window.__meaningStatusWorkTimer);
                    window.__meaningStatusWorkTimer = setTimeout(function() {
                        window.__meaningStatusWorkTimer = null;
                        userStats.vocab_fixed = vocabList.filter(function(w) {
                            return w.meanings && w.meanings.some(function(m) { return m.status === 'ok'; });
                        }).length;
                        window.saveUserStats();
                        window.checkAndRewardTitleBonusXP();
                        window.saveVocabToStorage();
                        if (typeof window.scheduleUserStatsRefresh === 'function') window.scheduleUserStatsRefresh(1000);
                        else {
                            window.applyProfileToUi();
                            window.renderLeaderboard();
                        }
                    }, 100);
                };
                if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(queueWork);
                else queueWork();
            }
        }
    };

    // ================================================================
    // 8. ポップオーバー
    // ================================================================

    window.openWordPopoverFromVocab = function(event, vocabItem, originalText) {
        if (!vocabItem) return;
        if (event) event.stopPropagation();
        currentTargetWordToken = vocabItem.word.toLowerCase();
        currentTargetVocabNum = vocabItem.num;
        document.getElementById('popWord').innerText = originalText;
        document.getElementById('popWordNum').innerText = '#' + vocabItem.num;
        var meaningHtml = "";
        vocabItem.meanings.forEach(function(m) {
            meaningHtml += '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.2); padding-bottom:6px;"> <span style="font-size:14px; color:white; flex:1; line-height:1.4;">' + m.text + '</span> <div style="display:flex; gap:4px; flex-shrink:0; margin-left:8px;"> <button style="width:26px; height:26px; border-radius:50%; border:1px solid rgba(255,255,255,0.3); background:' + (m.status === 'ok' ? 'var(--word-ok)' : 'rgba(0,0,0,0.5)') + '; color:' + (m.status === 'ok' ? '#000' : 'white') + '; font-size:10px; font-weight:900; cursor:pointer;" onpointerdown="window.updateMeaningStatusFromPopover(\'' + vocabItem.num + '\', \'' + m.id + '\', \'ok\', event)">⚪︎</button> <button style="width:26px; height:26px; border-radius:50%; border:1px solid rgba(255,255,255,0.3); background:' + (m.status === 'so' ? 'var(--word-so)' : 'rgba(0,0,0,0.5)') + '; color:' + (m.status === 'so' ? '#000' : 'white') + '; font-size:10px; font-weight:900; cursor:pointer;" onpointerdown="window.updateMeaningStatusFromPopover(\'' + vocabItem.num + '\', \'' + m.id + '\', \'so\', event)">△</button> <button style="width:26px; height:26px; border-radius:50%; border:1px solid rgba(255,255,255,0.3); background:' + (m.status === 'bad' ? 'var(--word-bad)' : 'rgba(0,0,0,0.5)') + '; color:' + (m.status === 'bad' ? '#FFF' : 'white') + '; font-size:10px; font-weight:900; cursor:pointer;" onpointerdown="window.updateMeaningStatusFromPopover(\'' + vocabItem.num + '\', \'' + m.id + '\', \'bad\', event)">✕</button> <button style="width:26px; height:26px; border-radius:50%; border:1px solid rgba(255,255,255,0.3); color:white; font-size:10px; font-weight:900; cursor:pointer;" onpointerdown="window.updateMeaningStatusFromPopover(\'' + vocabItem.num + '\', \'' + m.id + '\', \'none\', event)">ー</button> </div> </div>';
        });
        document.getElementById('popMeaning').innerHTML = meaningHtml;
        document.getElementById('popoverStatusBtns').style.display = "none";
        var pop = document.getElementById('wordPopover');
        pop.style.display = 'flex';
        pop.classList.add('show');
    };

    window.updateMeaningStatusFromPopover = function(wordNum, meaningId, status, event) {
        if (event) event.stopPropagation();
        window.updateMeaningStatus(wordNum, meaningId, status, event);
        var vocabItem = vocabList.find(function(w) { return String(w.num) === String(wordNum); });
        if (vocabItem) {
            window.openWordPopoverFromVocab(null, vocabItem, document.getElementById('popWord').innerText);
            window.updateReaderWordColors();
        }
    };

    // ================================================================
    // 9. 展開・ガイドトグル
    // ================================================================

    window.coreSystemToggleExpand = function(event, btn) {
        if (event) event.stopPropagation();
        var ex = btn.nextElementSibling;
        if (ex.style.display === 'none' || !ex.style.display) {
            ex.style.display = 'block';
            btn.innerHTML = '閉じる <i data-lucide="chevron-up" size="12"></i>';
        } else {
            ex.style.display = 'none';
            btn.innerHTML = 'サブ情報を展開 <i data-lucide="chevron-down" size="12"></i>';
        }
        window.initLucide();
    };


    // ================================================================
    // 10. 管理者インライン編集
    // ================================================================

    window.toggleInlineWordEdit = function(event, wordNum) {
        if (!(window.canEditCurrentTextbook ? window.canEditCurrentTextbook() : window.isAdmin)) return;
        if (event) event.stopPropagation();
        var cardBody = document.getElementById('wordCardBody-' + wordNum);
        var cardForm = document.getElementById('wordCardForm-' + wordNum);
        if (cardBody && cardForm) {
            if (cardForm.style.display === 'none' || !cardForm.style.display) {
                cardBody.style.display = 'none';
                cardForm.style.display = 'block';
                window.renderInlineEditFormMeanings(wordNum);
                window.renderInlineLinksEditor(wordNum);
            } else {
                cardBody.style.display = 'block';
                cardForm.style.display = 'none';
            }
        }
        window.initLucide();
    };

    // Links to other words of this book (同義語・反意語・関連). A link holds the other word's number,
    // so it follows that word when its text or position changes.
    var LINK_KINDS = { syn: '同義語', ant: '反意語', rel: '関連' };
    window.WORD_LINK_KINDS = LINK_KINDS;
    function linkTarget(text) {
        var t = String(text || '').trim().replace(/^[#＃]/, '');
        if (!t) return null;
        if (/^[0-9０-９]+$/.test(t)) {
            var n = Number(t.replace(/[０-９]/g, function(d) { return String.fromCharCode(d.charCodeAt(0) - 0xfee0); }));
            return vocabList.find(function(w) { return (window.VocabOrder ? window.VocabOrder.no(w) : Number(w.num)) === n; }) || null;
        }
        var lower = t.toLowerCase();
        return vocabList.find(function(w) { return String(w.word || '').trim().toLowerCase() === lower; }) || null;
    }
    // The books the player has, by id: { id, name } (deleted ones left out).
    function booksHere() {
        var pool = typeof textbooksPool !== 'undefined' && Array.isArray(textbooksPool) ? textbooksPool : [];
        var seen = {};
        return pool.filter(function(b) {
            if (!b || !b.id || seen[b.id]) return false;
            seen[b.id] = true;
            return !(window.LibraryState && window.LibraryState.isDeleted && window.LibraryState.isDeleted('book', b.id));
        }).map(function(b) { return { id: b.id, name: String(b.name || b.id) }; });
    }
    function bookName(id) { var b = booksHere().find(function(x) { return x.id === id; }); return b ? b.name : '別の単語帳'; }
    // A book's words: the open one from the list, any other as stored (it may be read from the cloud).
    // (Other books are kept for five minutes, so searching again does not read them again.)
    var wordsCache = {};
    async function wordsOf(id) {
        if (id === currentTextbook) return vocabList;
        var kept = wordsCache[id];
        if (kept && Date.now() - kept.at < 300000) return kept.words;
        try { var words = (await window.__getBookMasterWords(id)) || []; wordsCache[id] = { at: Date.now(), words: words }; return words; } catch (e) { return []; }
    }
    // A related word that an import added (by name, from a bulk line or the AI) and that is a headword of another of the
    // player's books becomes a link to it, so it can be opened (10.154). `before`: what the words were before the import
    // (only the related words added since are looked at; ones the player entered as related stay as they are).
    function relatedKeys(words) {
        var keys = {};
        (words || []).forEach(function(w) { (w.related || []).forEach(function(r) { keys[String(w.num) + '\u0000' + String(r.text).toLowerCase()] = true; }); });
        return keys;
    }
    async function promote(words, selfBook, before) {
        if (!window.WordRelations) return 0;
        var old = relatedKeys(before), wanted = [];
        (words || []).forEach(function(w) { (w.related || []).forEach(function(r) { if (!old[String(w.num) + '\u0000' + String(r.text).toLowerCase()]) wanted.push([w, r]); }); });
        if (!wanted.length) return 0;
        // Headwords of the other books (the first book that has it wins).
        var index = {};
        for (var b of booksHere()) {
            if (b.id === selfBook) continue;
            (await wordsOf(b.id)).forEach(function(x) { var k = String(x.word || '').trim().toLowerCase(); if (k && !index[k]) index[k] = { book: b.id, num: String(x.num), word: String(x.word).trim() }; });
        }
        var moved = 0;
        wanted.forEach(function(pair) {
            var w = pair[0], r = pair[1], hit = index[String(r.text).trim().toLowerCase()];
            if (!hit || (w.links || []).length >= 20) return;
            w.links = window.WordRelations.cleanLinks((w.links || []).concat([{ num: hit.num, kind: r.kind, book: hit.book, word: hit.word }]), w.num, selfBook);
            w.related = (w.related || []).filter(function(x) { return x !== r; });
            if (!w.related.length) delete w.related;
            moved++;
        });
        return moved;
    }
    window.WordRelationsUi = { booksHere: booksHere, wordsOf: wordsOf, promote: promote };
    // Editing a word's relations (10.153): two lists. Above, words that can be opened (in this book or another one);
    // a word found in no book is refused there, with a pointer to the list below. Below, words just shown.
    window.renderInlineLinksEditor = function(wordNum, draft, draftRelated) {
        var holder = document.getElementById('inlineEditLinks-' + wordNum);
        if (!holder) return;
        var word = vocabList.find(function(w) { return String(w.num) === String(wordNum); });
        var links = draft || (word && Array.isArray(word.links) ? word.links.map(function(l) { return Object.assign({ num: String(l.num), kind: l.kind }, l.book ? { book: l.book, word: l.word || '' } : {}); }) : []);
        var related = draftRelated || (word && Array.isArray(word.related) ? word.related.map(function(r) { return { text: r.text, kind: r.kind }; }) : []);
        holder.__links = links;
        holder.__related = related;
        holder.replaceChildren();
        var again = function() { window.renderInlineLinksEditor(wordNum, links, related); };
        var kindSelect = function(label, cls) {
            var kind = document.createElement('select'); kind.className = cls; kind.setAttribute('aria-label', label);
            Object.keys(LINK_KINDS).forEach(function(key) { kind.append(new Option(LINK_KINDS[key], key)); });
            return kind;
        };
        // 1. Words that can be opened.
        var title = document.createElement('p'); title.className = 'inline-links-title'; title.textContent = 'ジャンプできる単語（単語帳にある単語。ほかの単語帳も可）';
        var list = document.createElement('div'); list.className = 'inline-links-list';
        links.forEach(function(link, index) {
            var target = link.book ? null : vocabList.find(function(w) { return String(w.num) === link.num; });
            var name = link.book ? (link.word || '#' + link.num) + '（' + bookName(link.book) + '）' : (target ? target.word : '#' + link.num + '（見つかりません）');
            var chip = document.createElement('span'); chip.className = 'inline-link-chip is-jump';
            chip.textContent = (LINK_KINDS[link.kind] || '関連') + '：' + name;
            var remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×';
            remove.setAttribute('aria-label', name + 'へのリンクを外す');
            remove.onclick = function(e) { e.stopPropagation(); links.splice(index, 1); again(); };
            chip.append(remove); list.append(chip);
        });
        var row = document.createElement('div'); row.className = 'inline-links-add';
        var kind = kindSelect('リンクの種類', 'inline-link-kind');
        var input = document.createElement('input'); input.type = 'text'; input.className = 'search-input inline-link-input';
        input.placeholder = '単語または番号'; input.setAttribute('aria-label', 'リンクする単語または番号');
        var add = document.createElement('button'); add.type = 'button'; add.className = 'list-action-link'; add.textContent = '追加';
        var message = document.createElement('p'); message.className = 'inline-links-message'; message.setAttribute('role', 'status');
        var choices = document.createElement('div'); choices.className = 'inline-link-choices';
        var push = function(link, label) {
            if (links.length >= 20) { message.textContent = 'リンクは20個までです。'; return; }
            if (links.some(function(l) { return l.num === link.num && (l.book || '') === (link.book || ''); })) { message.textContent = '「' + label + '」はもうリンクしています。'; return; }
            links.push(link);
            again();
            var next = document.querySelector('#inlineEditLinks-' + wordNum + ' .inline-link-input'); if (next) next.focus();
        };
        add.onclick = async function(e) {
            e.stopPropagation();
            var typed = input.value.trim();
            if (!typed) return;
            choices.replaceChildren();
            var target = linkTarget(typed);
            if (target) {
                if (String(target.num) === String(wordNum)) { message.textContent = '自分自身にはリンクできません。'; return; }
                return push({ num: String(target.num), kind: kind.value }, target.word);
            }
            if (/^[#＃]?[0-9０-９]+$/.test(typed)) { message.textContent = 'この単語帳に「' + typed + '」番の単語が見つかりません。'; return; }
            // Not in this book: the same word in the player's other books.
            message.textContent = 'ほかの単語帳を探しています…';
            var lower = typed.toLowerCase(), found = [];
            for (var b of booksHere()) {
                if (b.id === currentTextbook) continue;
                var words = await wordsOf(b.id);
                words.forEach(function(w) { if (String(w.word || '').trim().toLowerCase() === lower) found.push({ book: b, word: w }); });
                if (found.length >= 8) break;
            }
            if (!holder.isConnected) return;
            if (!found.length) { message.textContent = 'どの単語帳にも「' + typed + '」が見つかりません（単語帳にないです）。ジャンプしない関連語なら、下の欄に入れてください。'; return; }
            message.textContent = 'ほかの単語帳にありました。リンクするものを選んでください。';
            found.forEach(function(f) {
                var b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'list-action-link';
                b2.textContent = f.word.word + '（' + f.book.name + ' #' + (window.VocabOrder ? window.VocabOrder.no(f.word) : f.word.num) + '）';
                b2.onclick = function(ev) { ev.stopPropagation(); push({ num: String(f.word.num), kind: kind.value, book: f.book.id, word: String(f.word.word || '') }, f.word.word); };
                choices.append(b2);
            });
        };
        input.onkeydown = function(e) { if (e.key === 'Enter') { e.preventDefault(); add.click(); } };
        row.append(kind, input, add);
        // 2. Words just shown (not in any book is fine).
        var title2 = document.createElement('p'); title2.className = 'inline-links-title'; title2.textContent = 'ジャンプしない関連語（単語帳にない単語も入れられます）';
        var list2 = document.createElement('div'); list2.className = 'inline-links-list';
        related.forEach(function(r, index) {
            var chip = document.createElement('span'); chip.className = 'inline-link-chip is-plain';
            chip.textContent = (LINK_KINDS[r.kind] || '関連') + '：' + r.text;
            var remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×';
            remove.setAttribute('aria-label', r.text + 'を外す');
            remove.onclick = function(e) { e.stopPropagation(); related.splice(index, 1); again(); };
            chip.append(remove); list2.append(chip);
        });
        var row2 = document.createElement('div'); row2.className = 'inline-links-add';
        var kind2 = kindSelect('関連語の種類', 'inline-related-kind');
        var input2 = document.createElement('input'); input2.type = 'text'; input2.className = 'search-input inline-related-input';
        input2.placeholder = '単語（自由に入力）'; input2.setAttribute('aria-label', 'ジャンプしない関連語');
        var add2 = document.createElement('button'); add2.type = 'button'; add2.className = 'list-action-link'; add2.textContent = '追加'; add2.setAttribute('aria-label', '関連語を追加');
        var message2 = document.createElement('p'); message2.className = 'inline-related-message'; message2.setAttribute('role', 'status');
        add2.onclick = function(e) {
            e.stopPropagation();
            var t = input2.value.replace(/\s+/g, ' ').trim().slice(0, 60);
            if (!t) return;
            if (word && t.toLowerCase() === String(word.word || '').trim().toLowerCase()) { message2.textContent = '自分自身は入れられません。'; return; }
            if (related.some(function(r) { return r.text.toLowerCase() === t.toLowerCase(); })) { message2.textContent = '「' + t + '」はもう入っています。'; return; }
            if (related.length >= 20) { message2.textContent = '関連語は20個までです。'; return; }
            related.push({ text: t, kind: kind2.value });
            again();
            var next = document.querySelector('#inlineEditLinks-' + wordNum + ' .inline-related-input'); if (next) next.focus();
        };
        input2.onkeydown = function(e) { if (e.key === 'Enter') { e.preventDefault(); add2.click(); } };
        row2.append(kind2, input2, add2);
        holder.append(title, list, row, choices, message, title2, list2, row2, message2);
    };
    // Saving a word's links: a 同義語/反意語 link inside the book is the same both ways, so the other word gets (or
    // loses) the link back to this one. A link to another book is this word's alone.
    function saveWordLinks(word, links) {
        var before = Array.isArray(word.links) ? word.links : [];
        var mine = String(word.num);
        var here = function(l) { return !l.book; };
        links = window.WordRelations ? window.WordRelations.cleanLinks(links, word.num) : links.slice(0, 20);
        if (links.length) word.links = links; else delete word.links;
        before.filter(here).forEach(function(old) {
            if (links.some(function(l) { return here(l) && l.num === String(old.num); })) return;
            var other = vocabList.find(function(w) { return String(w.num) === String(old.num); });
            if (other && Array.isArray(other.links)) { other.links = other.links.filter(function(l) { return l.book || String(l.num) !== mine; }); if (!other.links.length) delete other.links; }
        });
        links.filter(here).forEach(function(link) {
            var other = vocabList.find(function(w) { return String(w.num) === link.num; });
            if (!other) return;
            var back = (other.links || []).filter(function(l) { return l.book || String(l.num) !== mine; });
            if (back.length < 20) back.push({ num: mine, kind: link.kind });
            other.links = back;
        });
    }
    function saveRelated(word, related) {
        var list = window.WordRelations ? window.WordRelations.cleanRelated(related, word.word) : related.slice(0, 20);
        if (list.length) word.related = list; else delete word.related;
    }
    // Opening a word of a book: this book's in its sheet; another book is opened first (it becomes the current one).
    window.jumpToBookWord = async function(book, num, host) {
        if (!book || book === currentTextbook) {
            var w = vocabList.find(function(x) { return String(x.num) === String(num); });
            if (w) window.openVocabDetailsSheet(w, null, host ? { host: host } : undefined);
            return !!w;
        }
        if (!booksHere().some(function(b) { return b.id === book; })) { alert('その単語帳はもうありません。'); return false; }
        // Not in the middle of a card session or a game, and not over a word being edited (its changes would be lost).
        if (document.body.classList.contains('in-game-active')) { alert('学習中はほかの単語帳に移れません。終わってから開いてください。'); return false; }
        var editing = Array.prototype.some.call(document.querySelectorAll('[id^="wordCardForm-"]'), function(f) { return f.style.display !== 'none'; });
        if (editing && !confirm('編集中の内容は保存されません。ほかの単語帳に移りますか？')) return false;
        if (window.__captureManualVocabDraft) window.__captureManualVocabDraft();
        document.querySelectorAll('dialog[open]').forEach(function(d) { try { d.close(); } catch (e) {} });
        await window.switchTextbookContext(book);
        if (window.switchTab) window.switchTab('vocab');
        var found = vocabList.find(function(x) { return String(x.num) === String(num); });
        if (!found) { alert('その単語は、もうその単語帳にありません。'); return false; }
        window.openVocabDetailsSheet(found);
        return true;
    };
    // Where a word is used, in every book (its word, meanings and 補足): a list to open from.
    window.openWordUses = async function(term) {
        term = String(term || '').trim();
        if (!term || !window.openLibraryDialog || !window.WordRelations) return;
        var modal = window.openLibraryDialog('「' + term + '」が使われている単語', '<p class="library-editor-hint" data-uses-status>全部の単語帳を探しています…</p><ol class="word-uses-list" data-uses-list></ol><div class="library-editor-actions"><button type="button" data-library-close>閉じる</button></div>');
        var status = modal.querySelector('[data-uses-status]'), list = modal.querySelector('[data-uses-list]');
        var books = booksHere(), all = [];
        for (var i = 0; i < books.length; i++) {
            if (!modal.isConnected) return;
            status.textContent = '探しています…（' + (i + 1) + '／' + books.length + '）';
            all.push({ id: books[i].id, name: books[i].name, words: await wordsOf(books[i].id) });
        }
        if (!modal.isConnected) return;
        var self = vocabList.find(function(w) { return String(w.word || '').trim().toLowerCase() === term.toLowerCase(); });
        var found = window.WordRelations.findUses(term, all, self ? { book: currentTextbook, num: self.num } : {});
        status.textContent = found.length ? found.length + '件ありました（' + books.length + '冊を探しました）' : 'ほかに使われている単語はありませんでした（' + books.length + '冊を探しました）';
        found.forEach(function(f) {
            var li = document.createElement('li'), b = document.createElement('button');
            b.type = 'button'; b.className = 'word-use';
            var head = document.createElement('strong'); head.textContent = f.word;
            var where = document.createElement('small'); where.textContent = f.name + ' #' + (f.no || f.num) + '・' + f.where;
            var snip = document.createElement('span'); snip.textContent = f.snippet;
            b.append(head, where, snip);
            b.onclick = function() { if (window.closeLibraryDialog) window.closeLibraryDialog(); window.jumpToBookWord(f.book, f.num); };
            li.append(b); list.append(li);
        });
    };

    window.renderInlineEditFormMeanings = function(wordNum) {
        var listContainer = document.getElementById('inlineEditMeaningsList-' + wordNum);
        if (!listContainer) return;
        listContainer.innerHTML = "";
        var wEl = vocabList.find(function(w) { return String(w.num) === String(wordNum); });
        if (!wEl || !wEl.meanings) return;
        // 用語・年号モード: the year at the start of a line gets its own digits-only box.
        var termMode = !!(window.TermProgress && window.TermQuestions && window.TermProgress.enabled(currentTextbook));
        wEl.meanings.forEach(function(m, index) {
            var itemRow = document.createElement('div');
            itemRow.style.cssText = "display:flex; justify-content:space-between; align-items:center; padding:8px; border-bottom:1px solid rgba(255,255,255,0.1); font-size:12px;";
            itemRow.innerHTML = '<textarea rows="1" class="search-input inline-m-input inline-m-input-' + wordNum + '" style="margin:0; flex:1;">' + window.escapeVocabText(m.text) + '</textarea><button class="list-action-link" style="background:#EF4444; color:white; border:none; padding:0 10px; height:36px; display:flex; align-items:center;" onclick="window.removeInlineMeaningField(event, \'' + wordNum + '\', ' + index + ')"><i data-lucide="trash-2" size="14"></i></button>';
            // A meaning may run over several lines: Enter adds a line break, and the box grows with it.
            var meaningBox=itemRow.querySelector('textarea');meaningBox.style.minWidth='0';window.growMeaningBox(meaningBox);
            var posSelect=document.createElement('select');posSelect.className='inline-pos-input';posSelect.setAttribute('aria-label','意味'+(index+1)+'の品詞');
            [['','品詞未設定'],['名','名詞'],['動','動詞'],['形','形容詞'],['形動','形容動詞'],['助詞','助詞'],['連','連体詞'],['副','副詞'],['前','前置詞'],['接','接続詞'],['代','代名詞'],['冠','冠詞'],['助','助動詞'],['間','間投詞']].forEach(function(item){var option=document.createElement('option');option.value=item[0];option.textContent=item[1];posSelect.appendChild(option);});
            var registered=window.getFlashcardPartOfSpeech?window.getFlashcardPartOfSpeech(wEl,m):null;if(registered&&!Array.from(posSelect.options).some(function(option){return option.value===registered.short;})){var compound=document.createElement('option');compound.value=registered.short;compound.textContent=registered.name;posSelect.appendChild(compound);}posSelect.value=registered&&registered.short||'';
            itemRow.insertBefore(posSelect,itemRow.lastElementChild);
            var minorBox=document.createElement('label');minorBox.className='inline-minor-input';minorBox.innerHTML='<input type="checkbox">あまり使わない';minorBox.querySelector('input').checked=m.minor===true;minorBox.querySelector('input').setAttribute('aria-label','意味'+(index+1)+'はあまり使わない意味');
            itemRow.style.flexWrap='wrap';itemRow.appendChild(minorBox);
            if (termMode) {
                var parsed = window.TermQuestions.parseLine(m.text), textInput = itemRow.querySelector('textarea');
                var year = document.createElement('input');
                year.type = 'text'; year.maxLength = 12;
                year.className = 'search-input inline-year-input'; year.placeholder = '年・世紀・時代'; year.autocomplete = 'off';
                year.title = '1582 / 12世紀 / 平安時代 のように入れます';
                year.setAttribute('aria-label', '説明' + (index + 1) + 'の年・世紀・時代');
                year.value = parsed.when ? (parsed.when.kind === 'year' ? parsed.year : parsed.when.label) : '';
                // Said back in the form a line starts with once the box is left ("平安" → "平安時代").
                year.onchange = function() {
                    var text = window.TermQuestions.whenText(year.value);
                    year.classList.toggle('is-invalid', text === null);
                    if (text !== null) year.value = text;
                };
                if (parsed.when) textInput.value = parsed.body;
                textInput.setAttribute('aria-label', '説明' + (index + 1));
                itemRow.insertBefore(year, textInput);
                itemRow.classList.add('is-term-row');
                // Asked by its 「」 only: no "which headword?" card for this line.
                var onlyBox = document.createElement('label'); onlyBox.className = 'inline-minor-input inline-blank-only';
                onlyBox.innerHTML = '<input type="checkbox">「」の問題だけ出す';
                onlyBox.querySelector('input').checked = m.blankOnly === true;
                onlyBox.querySelector('input').setAttribute('aria-label', '説明' + (index + 1) + 'は「」の問題だけ出す');
                itemRow.appendChild(onlyBox);
            }
            listContainer.appendChild(itemRow);
        });
        window.initLucide();
    };

    window.removeInlineMeaningField = function(event, wordNum, index) {
        if (event) event.stopPropagation();
        var wEl = vocabList.find(function(w) { return String(w.num) === String(wordNum); });
        if (wEl && wEl.meanings) {
            wEl.meanings.splice(index, 1);
            window.renderInlineEditFormMeanings(wordNum);
        }
    };

    window.addInlineMeaningField = function(event, wordNum) {
        if (event) event.stopPropagation();
        var wEl = vocabList.find(function(w) { return String(w.num) === String(wordNum); });
        if (wEl) {
            if (!wEl.meanings) wEl.meanings = [];
            wEl.meanings.push({ id: wordNum + '-' + Date.now(), text: "", status: "none", history: [] });
            window.renderInlineEditFormMeanings(wordNum);
        }
    };

    window.saveInlineWordEdit = function(event, wordNum) {
        if (event) event.stopPropagation();
        var wIdx = vocabList.findIndex(function(w) { return String(w.num) === String(wordNum); });
        if (wIdx === -1) return;
        var wordInput = document.getElementById('inlineEditWordInput-' + wordNum);
        var subInput = document.getElementById('inlineEditSubInput-' + wordNum);
        var mInputs = document.querySelectorAll('.inline-m-input-' + wordNum);
        // The boxes for a year, a century or an era are checked before anything is changed.
        var badWhen = null;
        mInputs.forEach(function(inp) {
            var box = inp.parentElement.querySelector('.inline-year-input');
            if (!badWhen && box && window.TermQuestions && window.TermQuestions.whenText(box.value) === null) badWhen = box;
        });
        if (badWhen) { badWhen.classList.add('is-invalid'); badWhen.focus(); alert('年・世紀・時代は「1582」「12世紀」「平安時代」の形で入れてください。'); return; }
        if (wordInput) vocabList[wIdx].word = wordInput.value.trim();
        if (subInput) vocabList[wIdx].sub = subInput.value.trim();
        var importanceRow = document.querySelector('#wordCardForm-' + wordNum + ' .inline-importance-row');
        if (importanceRow) {
            var importance = Number(importanceRow.dataset.value) || 0;
            if (importance >= 1 && importance <= 5) vocabList[wIdx].importance = importance;
            else delete vocabList[wIdx].importance;
        }
        var linksHolder = document.getElementById('inlineEditLinks-' + wordNum);
        if (linksHolder && linksHolder.__links) saveWordLinks(vocabList[wIdx], linksHolder.__links);
        if (linksHolder && linksHolder.__related) saveRelated(vocabList[wIdx], linksHolder.__related);
        var unitInput = document.getElementById('inlineEditUnitInput-' + wordNum);
        if (unitInput && window.VocabOrder) {
            var unit = window.VocabOrder.cleanUnit(unitInput.value);
            if (unit) vocabList[wIdx].unit = unit; else delete vocabList[wIdx].unit;
        }
        // Changing the number moves the word; the identity number and its records stay the same.
        var noInput = document.getElementById('inlineEditNoInput-' + wordNum);
        if (noInput && window.VocabOrder && noInput.value !== '') {
            var wanted = Number(noInput.value), current = window.VocabOrder.no(vocabList[wIdx]);
            if (!Number.isSafeInteger(wanted) || wanted < 1) { alert('番号は1以上の整数で入力してください。'); return; }
            if (wanted !== current) {
                var taken = vocabList.some(function(w) { return String(w.num) !== String(wordNum) && window.VocabOrder.no(w) === wanted; });
                if (taken && !confirm(wanted + '番は使用中です。ここに移動して、それ以降の番号を1つずつずらしますか？')) return;
                var placed = window.VocabOrder.place(vocabList.map(function(w) { return w.no === undefined ? { num: w.num } : { num: w.num, no: w.no }; }), vocabList[wIdx].num, wanted);
                var shown = new Map(placed.map(function(w) { return [String(w.num), w]; }));
                vocabList.forEach(function(w) { var p = shown.get(String(w.num)); if (p && p.no !== undefined) w.no = p.no; else delete w.no; });
            }
        }
        var updatedMeanings = [];
        mInputs.forEach(function(inp, idx) {
            var txt = window.cleanMeaningText(inp.value);
            // The year box goes back at the start of the line, as in the add form.
            var yearBox = inp.parentElement.querySelector('.inline-year-input');
            var yearValue = yearBox && window.TermQuestions ? window.TermQuestions.whenText(yearBox.value) : '';
            if (yearValue === null) yearValue = '';
            if (txt && yearValue) txt = yearValue + ' ' + txt;
            if (txt) {
                var oldM = vocabList[wIdx].meanings[idx];
                updatedMeanings.push({
                    id: oldM ? oldM.id : wordNum + '-' + idx + '-' + Date.now(),
                    text: txt,
                    partOfSpeech: inp.parentElement.querySelector('.inline-pos-input').value,
                    minor: !!(inp.parentElement.querySelector('.inline-minor-input input') && inp.parentElement.querySelector('.inline-minor-input input').checked),
                    blankOnly: !!(inp.parentElement.querySelector('.inline-blank-only input') && inp.parentElement.querySelector('.inline-blank-only input').checked),
                    status: oldM ? oldM.status : "none",
                    history: oldM ? oldM.history : []
                });
            }
        });
        vocabList[wIdx].meanings = updatedMeanings;
        vocabList[wIdx].meaning = updatedMeanings.map(function(m, i) { return (updatedMeanings.length > 1 ? '①②③④⑤⑥⑦⑧⑨⑩' [i] + m.text : m.text); }).join("");
        window.saveVocabToStorage();
        if(window.__captureManualVocabDraft)window.__captureManualVocabDraft();
        window.renderVocabList();
        alert("単語情報を更新しました。");
    };

    // ================================================================
    // 11. ユーザー個人の単語メモ
    // ================================================================

    window.toggleVocabNoteEditor = function(event, wordNum, forceClose) {
        if (event) { event.preventDefault(); event.stopPropagation(); }
        // フラッシュ単語の詳細には単語帳と同じカードが複製されるため、IDだけで
        // 探すと背面にある単語帳側の入力欄を取得してしまう。押したカードを優先する。
        var section = event && event.currentTarget && event.currentTarget.closest
            ? event.currentTarget.closest('.vocab-note-section') : null;
        var editor = section ? section.querySelector('.vocab-note-editor') : document.getElementById('vocabNoteEditor-' + wordNum);
        var textarea = section ? section.querySelector('.vocab-note-input') : document.getElementById('vocabNoteInput-' + wordNum);
        var word = vocabList.find(function(item) { return String(item.num) === String(wordNum); });
        if (!editor || !textarea || !word) return;
        var shouldOpen = !forceClose && editor.style.display === 'none';
        editor.style.display = shouldOpen ? 'block' : 'none';
        if (shouldOpen) {
            textarea.value = String(word.note || '');
            requestAnimationFrame(function() { textarea.focus(); });
            if (section) section.dispatchEvent(new Event('vocab-note-open'));
        } else if(section) section.dispatchEvent(new Event('vocab-note-close'));
    };

    window.saveVocabNote = function(event, wordNum) {
        if (event) { event.preventDefault(); event.stopPropagation(); }
        var word = vocabList.find(function(item) { return String(item.num) === String(wordNum); });
        var section = event && event.currentTarget && event.currentTarget.closest
            ? event.currentTarget.closest('.vocab-note-section') : null;
        var textarea = section ? section.querySelector('.vocab-note-input') : document.getElementById('vocabNoteInput-' + wordNum);
        var editor = section ? section.querySelector('.vocab-note-editor') : document.getElementById('vocabNoteEditor-' + wordNum);
        if (!word || !textarea) return;
        word.note = textarea.value.trim().slice(0, 500);
        var text = section ? section.querySelector('.vocab-note-text') : document.getElementById('vocabNoteText-' + wordNum);
        var button = section ? section.querySelector('.vocab-note-toggle') : document.getElementById('vocabNoteButton-' + wordNum);
        if (text) {
            text.textContent = word.note;
            text.style.display = word.note ? 'block' : 'none';
        }
        if (button) button.classList.toggle('has-note', !!word.note);if(section){var more=section.querySelector('.vocab-note-expand');if(more)requestAnimationFrame(function(){more.hidden=text.scrollHeight<=text.clientHeight+1;});}
        if (editor) editor.style.display = 'none';
        if (typeof window.saveVocabProgressLocally === 'function') window.saveVocabProgressLocally(word.num);
        if (typeof window.__captureManualVocabDraft === 'function') window.__captureManualVocabDraft();
    };

    window.createVocabNoteSection = function(word, handlers) {
        var section = document.createElement('div');
        section.className = 'vocab-note-section';
        var button = document.createElement('button');
        button.type = 'button';
        button.id = 'vocabNoteButton-' + word.num;
        button.className = 'vocab-note-toggle';
        button.textContent = 'メモ';
        button.classList.toggle('has-note', !!word.note);
        button.onclick = function(event) { window.toggleVocabNoteEditor(event, word.num, false); };
        var noteText = document.createElement('div');
        noteText.id = 'vocabNoteText-' + word.num;
        noteText.className = 'vocab-note-text';
        noteText.textContent = String(word.note || '');
        noteText.style.display = word.note ? 'block' : 'none';
        var editor = document.createElement('div');
        editor.id = 'vocabNoteEditor-' + word.num;
        editor.className = 'vocab-note-editor';
        editor.style.display = 'none';
        var textarea = document.createElement('textarea');
        textarea.id = 'vocabNoteInput-' + word.num;
        textarea.className = 'modern-textarea vocab-note-input';
        textarea.maxLength = 500;
        textarea.placeholder = '覚えておきたいことを入力（500文字まで）';
        var actions = document.createElement('div');
        actions.className = 'vocab-note-actions';
        var cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'list-action-link';
        cancel.textContent = 'キャンセル';
        cancel.onclick = function(event) { window.toggleVocabNoteEditor(event, word.num, true); };
        var save = document.createElement('button');
        save.type = 'button';
        save.className = 'list-action-link vocab-note-save';
        save.textContent = 'メモを保存';
        save.onclick = function(event) { window.saveVocabNote(event, word.num); };
        actions.appendChild(cancel);
        actions.appendChild(save);
        editor.appendChild(textarea);
        editor.appendChild(actions);
        section.appendChild(button);
        section.appendChild(noteText);
        var expand=document.createElement('button');expand.type='button';expand.className='vocab-note-expand';expand.textContent='すべて表示';expand.onclick=function(e){e.stopPropagation();noteText.classList.toggle('expanded');expand.textContent=noteText.classList.contains('expanded')?'折りたたむ':'すべて表示';};section.appendChild(expand);requestAnimationFrame(function(){if(section.isConnected)expand.hidden=noteText.scrollHeight<=noteText.clientHeight+1;});
        section.appendChild(editor);
        if (handlers) {
            // Workbooks use this exact note UI with their own storage callback.
            [button, noteText, editor, textarea].forEach(function(el) { el.removeAttribute('id'); });
            function toggle(open) {
                editor.style.display = open ? 'block' : 'none';
                if (open) { textarea.value = String(word.note || ''); requestAnimationFrame(function() { textarea.focus(); }); }
            }
            button.onclick = function(event) { event.preventDefault(); event.stopPropagation(); toggle(editor.style.display === 'none'); };
            cancel.onclick = function(event) { event.preventDefault(); event.stopPropagation(); toggle(false); };
            save.onclick = function(event) {
                event.preventDefault(); event.stopPropagation();
                var note = textarea.value.trim().slice(0, 500);
                if (handlers.save(note) === false) return;
                word.note = note; noteText.textContent = note; noteText.style.display = note ? 'block' : 'none';
                button.classList.toggle('has-note', !!note); toggle(false);
            };
        }
        if (!handlers && window.attachSharedVocabNotes) window.attachSharedVocabNotes(section, word);
        return section;
    };

    // ================================================================
    // 12. renderVocabList（メイン表示）
    // ================================================================

    // 単語帳とフラッシュカード詳細で同じカードUIを共有する。
    // 表示ごとに別実装を持たせないことで、見た目と操作の差を防ぐ。
    window.createVocabCard = function(w) {
        var cardStyle = window.getCardStyleByHistory(w);
        // Display user-supplied text as text, including imported public textbooks.
        w = Object.assign({}, w, {
            word: window.escapeVocabText(w.word),
            meaning: window.escapeVocabText(w.meaning),
            sub: window.escapeVocabText(w.sub),
            meanings: (w.meanings || []).map(function(m) { return Object.assign({}, m, {text:window.escapeVocabText(m.text)}); }),
            unit: window.escapeVocabText(w.unit || ''),
            shownNo: window.VocabOrder ? window.VocabOrder.no(w) : w.num
        });
        var card = document.createElement('div');
        card.className = "word-row-container";
        card.dataset.wordNum=w.num;card.classList.toggle("has-sticky",!!w.sticky);
        card.setAttribute('style', cardStyle);
        var hasAnyHistory = w.meanings && w.meanings.some(function(m) { return m.history && m.history.length > 0; });
        var dotsHtml = "";
        if (hasAnyHistory) {
            var groupsHtml = [];
            w.meanings.forEach(function(m) {
                var groupHtml = '<div style="display:flex; gap:2px; align-items:center;">';
                if (m.history && m.history.length > 0) {
                    m.history.slice(-5).forEach(function(h) {
                        var mark = h === 'ok' ? '◯' : h === 'so' ? '△' : '✕';
                        var bg = h === 'ok' ? '#10B981' : h === 'so' ? '#F59E0B' : '#EF4444';
                        var color = h === 'so' ? '#0F172A' : 'white';
                        groupHtml += '<span style="padding:2px 4px; border-radius:4px; font-size:9px; font-weight:800; background:' + bg + '; color:' + color + ';">' + mark + '</span>';
                    });
                } else {
                    groupHtml += '<span style="color:var(--text-sub); font-size:10px; padding:0 4px;">-</span>';
                }
                groupHtml += '</div>';
                groupsHtml.push(groupHtml);
            });
            dotsHtml = '<div style="display:flex; flex-wrap:wrap; gap:4px; align-items:center; justify-content:flex-end; margin-top:0;">';
            groupsHtml.forEach(function(gh, i) {
                dotsHtml += gh;
                if (i < groupsHtml.length - 1) {
                    if ((i + 1) % 3 === 0) {
                        dotsHtml += '<div style="flex-basis:100%; height:0;"></div>';
                    } else {
                        dotsHtml += '<span style="color:rgba(255,255,255,0.2); font-size:12px; font-weight:bold;">/</span>';
                    }
                }
            });
            dotsHtml += '</div>';
        }
        var meaningsHtml = '<div style="margin-top: 10px; border-top: 1px solid rgba(255,255,255,0.2); padding-top: 6px;">';
        // 用語・年号モード: the year and each 「」 term carry a light marker coloured by that question's results.
        var termResults = window.TermProgress && window.TermProgress.enabled(currentTextbook) ? (window.TermProgress.read(currentTextbook)[String(w.num)] || {}) : null;
        function marked(m) {
            if (!termResults || !window.TermQuestions) return m.text;
            var mid = String(m.id), symbol = { ok: '○', so: '△', bad: '×' };
            var mark = function(key, text) {
                var result = termResults[key], tone = result && window.TermQuestions.shade(result.history);
                var history = result ? (result.history || []).map(function(h) { return symbol[h] || ''; }).join('') : '';
                return '<mark class="term-mark' + (tone ? ' is-rated' : '') + '"' + (tone ? ' style="--mark:' + tone.join(',') + '"' : '') + ' data-term-history="' + history + '">' + text + '</mark>';
            };
            var term = -1;
            var whenKey = function(raw) { return (/世紀$/.test(raw) ? 'c:' : /時代$/.test(raw) ? 'e:' : 'y:') + mid; };
            var found = window.TermQuestions.splitWhen(m.text);
            return (found ? found.lead + mark(whenKey(found.raw), found.raw) + found.rest + m.text.slice(found.length) : m.text)
                .replace(/「([^「」]+)」/g, function(all, text) { term++; return mark('t:' + mid + ':' + term, text); });
        }
        // Main meanings first; seldom-used ones (minor) under them, smaller, each still rated on its own.
        function meaningRow(m, minor) {
            var pos = window.getFlashcardPartOfSpeech ? window.getFlashcardPartOfSpeech(w, m) : null;
            var posHtml = pos && pos.short ? '<span class="vocab-meaning-pos" title="' + window.escapeVocabText(pos.name || pos.short) + '">' + window.escapeVocabText(pos.short) + '</span>' : '';
            return '<div' + (minor ? ' class="vocab-meaning-minor"' : '') + ' style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px; border-bottom:1px dashed rgba(255,255,255,0.1); padding-bottom:4px;"><span class="vocab-meaning-text" style="font-size:14px; color:white; font-weight:600; flex:1; line-height:1.4; white-space:pre-line;">' + posHtml + marked(m) + '</span><div style="display:flex; gap:4px; flex-shrink:0; margin-left:8px;"><button style="width:24px; height:24px; border-radius:50%; border:1px solid rgba(255,255,255,0.3); background:' + (m.status === 'ok' ? 'var(--word-ok)' : 'rgba(0,0,0,0.5)') + '; color:' + (m.status === 'ok' ? '#000' : 'white') + '; font-size:10px; font-weight:900; cursor:pointer;" onpointerdown="window.updateMeaningStatus(\'' + w.num + '\', \'' + m.id + '\', \'ok\', event)">⚪︎</button><button style="width:24px; height:24px; border-radius:50%; border:1px solid rgba(255,255,255,0.3); background:' + (m.status === 'so' ? 'var(--word-so)' : 'rgba(0,0,0,0.5)') + '; color:' + (m.status === 'so' ? '#000' : 'white') + '; font-size:10px; font-weight:900; cursor:pointer;" onpointerdown="window.updateMeaningStatus(\'' + w.num + '\', \'' + m.id + '\', \'so\', event)">△</button><button style="width:24px; height:24px; border-radius:50%; border:1px solid rgba(255,255,255,0.3); background:' + (m.status === 'bad' ? 'var(--word-bad)' : 'rgba(0,0,0,0.5)') + '; color:' + (m.status === 'bad' ? '#FFF' : 'white') + '; font-size:10px; font-weight:900; cursor:pointer;" onpointerdown="window.updateMeaningStatus(\'' + w.num + '\', \'' + m.id + '\', \'bad\', event)">✕</button><button style="width:24px; height:24px; border-radius:50%; border:1px solid rgba(255,255,255,0.3); background:' + (m.status === 'none' ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.5)') + '; color:white; font-size:10px; font-weight:900; cursor:pointer;" onpointerdown="window.updateMeaningStatus(\'' + w.num + '\', \'' + m.id + '\', \'none\', event)">ー</button></div></div>';
        }
        var minorMeanings = w.meanings.filter(function(m) { return m.minor === true; });
        w.meanings.forEach(function(m) { if (m.minor !== true) meaningsHtml += meaningRow(m, false); });
        if (minorMeanings.length) {
            meaningsHtml += '<p class="vocab-minor-heading">あまり使わない意味</p>';
            minorMeanings.forEach(function(m) { meaningsHtml += meaningRow(m, true); });
        }
        meaningsHtml += '</div>';
        var adminActionButtons = "";
        if (window.canEditCurrentTextbook ? window.canEditCurrentTextbook() : window.isAdmin) {
            adminActionButtons = '<span class="vocab-card-admin" style="display:inline-flex; gap:2px; align-items:center;"><button class="card-edit-btn" style="background:none; border:none; color:var(--text-sub); padding:6px; cursor:pointer;" onclick="window.toggleInlineWordEdit(event, \'' + w.num + '\')"><i data-lucide="edit-3" size="18"></i></button><button class="card-delete-btn" style="background:none; border:none; color:var(--text-sub); padding:6px; cursor:pointer;" onclick="event.stopPropagation(); window.showCustomDeleteConfirm(\'' + w.num + '\')"><i data-lucide="trash-2" size="18"></i></button></span>';
        }
        var importanceValue = (w.importance >= 1 && w.importance <= 5) ? Math.floor(w.importance) : 0;
        var importanceBadgeHtml = importanceValue ? '<span class="vocab-importance" role="img" aria-label="重要度' + importanceValue + '">' + '★'.repeat(importanceValue) + '☆'.repeat(5 - importanceValue) + '</span>' : '';
        var importanceStarsHtml = '';
        for (var starI = 1; starI <= 5; starI++) importanceStarsHtml += '<button type="button" class="inline-importance-star' + (starI <= importanceValue ? ' is-on' : '') + '" data-star="' + starI + '" aria-label="重要度' + starI + '">' + (starI <= importanceValue ? '★' : '☆') + '</button>';
        var importanceFormHtml = '<div class="inline-importance-row" data-value="' + importanceValue + '" style="display:flex; align-items:center; gap:8px; margin-bottom:12px;"><label style="font-size:11px; color:#FBBF24; font-weight:700;">重要度</label><span style="display:inline-flex; gap:2px;">' + importanceStarsHtml + '</span><span class="inline-importance-label" style="font-size:11px; color:var(--text-sub);">' + (importanceValue ? importanceValue + ' / 5' : '未設定') + '</span></div>';
        card.innerHTML = '<div id="wordCardBody-' + w.num + '"><div class="word-main-line" style="display:flex; justify-content:space-between; align-items:center;"><div style="display:flex; align-items:center; gap:8px;"><span class="word-num-badge" style="background:rgba(255,255,255,0.3); color:white; font-size:11px; font-weight:700; padding:2px 6px; border-radius:4px;">' + w.shownNo + '</span><span class="word-title"><span class="vocab-word-text" style="font-size:18px; font-weight:800; color:white;">' + w.word + '</span><button type="button" class="pronounce-button word-speak-button" data-sound="none" data-say="' + w.word + '" aria-label="発音を聞く"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg></button></span></div>' + importanceBadgeHtml + '</div>' + meaningsHtml + (w.sub ? '<div class="word-static-info" style="margin-top:4px; padding-top:0; border:none;"><button class="word-expand-toggle" style="background:none; border:none; color:#C7D2FE; font-size:11px; font-weight:700; cursor:pointer; padding:4px 0; display:inline-flex; align-items:center; gap:4px; z-index:40;" onclick="window.coreSystemToggleExpand(event, this)">サブ情報を展開 <i data-lucide="chevron-down" size="12"></i></button><div class="word-meaning-extra" style="display:none; font-size:12.5px; color:#FFF; line-height:1.6; margin-top:6px; padding-top:6px; border-top:1px dashed rgba(255,255,255,0.25); white-space:pre-line;"><div class="sub-info-block" style="background:rgba(0, 0, 0, 0.45); padding:6px 10px; border-radius:6px; font-size:12px; color:#FFF;">' + w.sub + '</div></div></div>' : '') + '<div data-vocab-history="' + w.num + '" style="display:flex; flex-wrap:wrap; gap:4px; justify-content:flex-end; align-items:center; margin-top:12px; padding-top:8px; border-top:1px dashed rgba(255,255,255,0.1);">' + dotsHtml + '</div></div><div id="wordCardForm-' + w.num + '" style="display:none; padding-top:12px;"><div style="margin-bottom:12px;"><label style="font-size:11px; color:var(--cosmic-cyan); font-weight:700; display:block; margin-bottom:4px;">単語</label><input type="text" id="inlineEditWordInput-' + w.num + '" class="search-input" style="margin:0;" value="' + w.word + '"></div><div class="inline-edit-place"><label>番号<input type="number" min="1" step="1" id="inlineEditNoInput-' + w.num + '" class="search-input" value="' + w.shownNo + '"></label><label>単元<input type="text" maxlength="60" list="vocabUnitOptions" id="inlineEditUnitInput-' + w.num + '" class="search-input" value="' + w.unit + '" placeholder="なし"></label></div>' + importanceFormHtml + '<div style="margin-bottom:12px;"><label style="font-size:11px; color:var(--cosmic-purple-light); font-weight:700; display:block; margin-bottom:4px;">意味の編集 (パーツ個別管理)</label><div id="inlineEditMeaningsList-' + w.num + '"></div><button class="list-action-link" style="width:100%; text-align:center; height:32px; border-style:dashed; margin-top:4px;" onclick="window.addInlineMeaningField(event, \'' + w.num + '\')"><i data-lucide="plus" size="12" style="vertical-align:middle;"></i> 意味を追加</button></div><div class="inline-links" id="inlineEditLinks-' + w.num + '"></div><div style="margin-bottom:14px;"><label style="font-size:11px; color:var(--text-sub); font-weight:700; display:block; margin-bottom:4px;">サブ情報</label><textarea id="inlineEditSubInput-' + w.num + '" class="modern-textarea" style="height:60px; margin:0;">' + (w.sub || "") + '</textarea></div><div style="display:flex; gap:8px;"><button class="list-action-link" style="flex:1; text-align:center; height:36px; background:rgba(255,255,255,0.05); border:1px solid var(--border);" onclick="window.toggleInlineWordEdit(event, \'' + w.num + '\')">キャンセル</button><button class="list-action-link" style="flex:1; text-align:center; height:36px; background:var(--accent); color:white; border:none;" onclick="window.saveInlineWordEdit(event, \'' + w.num + '\')">保存する</button></div></div>';
        var cardBody = card.querySelector('#wordCardBody-' + w.num);
        var history = cardBody ? cardBody.querySelector('[data-vocab-history]') : null;
        if (cardBody) {
            var noteSection = window.createVocabNoteSection(w);
            cardBody.insertBefore(noteSection, history || null);
            // The rating history sits to the right of the メモ button, on one line; the memo
            // and its editor open full width below.
            var toggle = noteSection.querySelector('.vocab-note-toggle');
            if (history && toggle) {
                var head = document.createElement('div');
                head.className = 'vocab-note-head';
                noteSection.insertBefore(head, toggle);
                head.append(toggle, history);
            }
        }
        // Related words (10.153): the ones that can be opened (this book, or another book with its name) as buttons with
        // ↗; the ones just shown as plain marks. And a search for where this word is used in every book.
        var linked = (Array.isArray(w.links) ? w.links : []).map(function(l) {
            if (l.book) return { kind: l.kind, book: l.book, num: l.num, label: l.word || '#' + l.num };
            var x = (typeof vocabList !== 'undefined' ? vocabList : []).find(function(v) { return String(v.num) === String(l.num); });
            return x ? { kind: l.kind, word: x, label: x.word } : null;
        }).filter(Boolean);
        var plain = Array.isArray(w.related) ? w.related : [];
        var pin=document.createElement('button');pin.type='button';pin.className='vocab-sticky-button';pin.setAttribute('aria-label','付箋を付ける');pin.setAttribute('aria-pressed',String(!!w.sticky));pin.innerHTML='<i data-lucide="sticky-note" size="13"></i>';
        pin.onclick=function(e){e.stopPropagation();if(window.LearningData&&!LearningData.canSave(currentTextbook))return;var actual=vocabList.find(function(word){return String(word.num)===String(w.num);});if(!actual)return;actual.sticky=!actual.sticky;w.sticky=actual.sticky;window.saveVocabProgressLocally(actual.num);if(window.__captureManualVocabDraft)window.__captureManualVocabDraft();
        // This card may sit outside the list (the flashcard's detail sheet), so it shows the change itself.
        pin.setAttribute('aria-pressed',String(actual.sticky));card.classList.toggle('has-sticky',actual.sticky);window.renderVocabList();};
        if (cardBody) {
            var linksRow = document.createElement('div'); linksRow.className = 'vocab-word-links';
            Object.keys(LINK_KINDS).forEach(function(key) {
                var group = linked.filter(function(x) { return (LINK_KINDS[x.kind] ? x.kind : 'rel') === key; });
                var shown = plain.filter(function(r) { return (LINK_KINDS[r.kind] ? r.kind : 'rel') === key; });
                if (!group.length && !shown.length) return;
                var label = document.createElement('span'); label.className = 'vocab-link-kind'; label.textContent = LINK_KINDS[key];
                linksRow.append(label);
                group.forEach(function(x) {
                    var b = document.createElement('button'); b.type = 'button'; b.className = 'vocab-link' + (x.book ? ' is-other-book' : '');
                    b.textContent = x.label;
                    if (x.book) { var from = document.createElement('small'); from.textContent = bookName(x.book); b.append(from); }
                    b.setAttribute('aria-label', LINK_KINDS[key] + '「' + x.label + '」' + (x.book ? '（' + bookName(x.book) + '）' : '') + 'のカードを開く');
                    b.onclick = function(e) {
                        e.stopPropagation();
                        var host = card.closest('dialog[open]');
                        if (x.book) window.jumpToBookWord(x.book, x.num);
                        else window.openVocabDetailsSheet(x.word, null, host ? { host: host } : undefined);
                    };
                    linksRow.append(b);
                });
                shown.forEach(function(r) {
                    var span = document.createElement('span'); span.className = 'vocab-related'; span.textContent = r.text;
                    span.setAttribute('aria-label', LINK_KINDS[key] + '「' + r.text + '」（単語帳にない単語）');
                    linksRow.append(span);
                });
            });
            var uses = document.createElement('button'); uses.type = 'button'; uses.className = 'vocab-find-uses';
            uses.textContent = '全単語帳で探す'; uses.setAttribute('aria-label', '「' + w.word + '」が使われている単語を全単語帳から探す');
            uses.onclick = function(e) { e.stopPropagation(); window.openWordUses(w.word); };
            // The sticky / edit / delete buttons and 全単語帳で探す share one row of their own
            // (10.221): the row takes a full line under any link chips, so chip wrapping never
            // shifts the buttons. Icons at the left end, search at the right (10.220).
            var actionsRow = document.createElement('div'); actionsRow.className = 'vocab-card-actions-row';
            var tail = document.createElement('span'); tail.className = 'vocab-card-tail';
            tail.append(pin);
            if (adminActionButtons) { var adminHost = document.createElement('span'); adminHost.innerHTML = adminActionButtons; tail.append(adminHost.firstChild); }
            actionsRow.append(tail);
            actionsRow.append(uses);
            // (10.328) The pin / edit buttons and 全単語帳で探す go on the メモ line (they took a line of their own in every
            // card); the history marks stay at its right end.
            var noteBox = cardBody.querySelector('.vocab-note-section'), noteHead = noteBox && noteBox.querySelector('.vocab-note-head');
            var noteToggle = noteBox && noteBox.querySelector('.vocab-note-toggle');
            if (noteBox && noteToggle && !noteHead) { noteHead = document.createElement('div'); noteHead.className = 'vocab-note-head'; noteBox.insertBefore(noteHead, noteToggle); noteHead.append(noteToggle); }
            if (noteHead && noteToggle) { noteHead.classList.add('has-actions'); noteToggle.after(tail, uses); }
            // (10.330) While 正答率 narrows the list, each card says its rate.
            if (rateFilter && noteHead) { var rate = window.vocabAnswerRate(w); if (rate !== null) { var rateTag = document.createElement('span'); rateTag.className = 'vocab-rate-tag'; rateTag.textContent = '正答率 ' + Math.round(rate * 100) + '%'; uses.after(rateTag); } }
            else linksRow.append(actionsRow);
            var noteSection = cardBody.querySelector('.vocab-note-section') || history || null;
            if (linksRow.childNodes.length) cardBody.insertBefore(linksRow, noteSection && noteSection.parentNode === cardBody ? noteSection : history || null);
        }
        return card;
    };

    var vocabPage=0,vocabPageFilter="";
    // Words shown under the current filter stay shown while those conditions last
    // (10.196): rating the last matching meaning must not make the row vanish.
    var vocabStickyNums=new Set(),vocabStickySignature="";
    const vocabPageSize=40;
    // Resume where the reader left off: the topmost visible word's num is kept per
    // book on this device, and opening a book again (another book in between, or the
    // app relaunched) jumps back to the page holding that word and scrolls to it.
    var vocabLastBook=null,vocabResumeScrollNum=null;
    function vocabResumeKey(){ try { return 'aiglish_vocab_resume_' + (typeof myId !== 'undefined' && myId ? myId + '_' : '') + currentTextbook; } catch (e) { return null; } }
    // The position is measured only once scrolling settles (and on pagehide):
    // reading card rects on every scroll frame made the phone paint the fixed
    // tab bar late, and positions cached at render time drift from the real
    // layout. A single measurement with live rects, after the scroll stops,
    // is both cheap and exact.
    function saveVocabResume() {
        var box = document.getElementById('vocabListContainer');
        if (!box || !box.getClientRects().length) return;
        var contents = document.getElementById('vocabBookContents');
        if (contents && contents.hidden) return;
        var cards = box.querySelectorAll('.word-row-container[data-word-num]');
        if (!cards.length) return;
        var pick = cards[cards.length - 1];
        for (var i = 0; i < cards.length; i++) { if (cards[i].getBoundingClientRect().bottom > 120) { pick = cards[i]; break; } }
        var key = vocabResumeKey();
        if (key && pick) { try { localStorage.setItem(key, String(pick.dataset.wordNum)); } catch (e) {} }
    }
    var vocabResumeSettle=0;
    window.addEventListener('scroll', function() {
        clearTimeout(vocabResumeSettle);
        vocabResumeSettle = setTimeout(saveVocabResume, 180);
    }, { passive: true });
    window.addEventListener('pagehide', saveVocabResume);
    // 暗記モード: hide every word or every meaning in the list behind a blur; a tap on one
    // reveals just that one (tap again to hide it). The choice is kept on this device.
    var vocabHideMode = 'off';
    try { vocabHideMode = localStorage.getItem('aiglish_vocab_hide_mode') || 'off'; } catch (e) {}
    if (['off', 'word', 'meaning'].indexOf(vocabHideMode) < 0) vocabHideMode = 'off';
    function syncVocabHideMode() {
        document.querySelectorAll('.vocab-hide-modes [data-hide-mode]').forEach(function(b) {
            b.setAttribute('aria-pressed', String(b.dataset.hideMode === vocabHideMode));
        });
        var box = document.getElementById('vocabListContainer');
        if (box) {
            box.classList.toggle('hide-word', vocabHideMode === 'word');
            box.classList.toggle('hide-meaning', vocabHideMode === 'meaning');
        }
    }
    window.setVocabHideMode = function(mode) {
        vocabHideMode = ['off', 'word', 'meaning'].indexOf(mode) >= 0 ? mode : 'off';
        try { localStorage.setItem('aiglish_vocab_hide_mode', vocabHideMode); } catch (e) {}
        syncVocabHideMode();
    };
    // Importance stars in the word editor: tap a star to set the level, tap the
    // current level again to clear it. The value rides on the row until 保存する.
    document.addEventListener('click', function(event) {
        var star = event.target && event.target.closest ? event.target.closest('.inline-importance-star') : null;
        if (!star) return;
        var row = star.closest('.inline-importance-row');
        if (!row) return;
        var n = Number(star.dataset.star) || 0;
        var next = Number(row.dataset.value) === n ? 0 : n;
        row.dataset.value = String(next);
        row.querySelectorAll('.inline-importance-star').forEach(function(b) {
            var on = Number(b.dataset.star) <= next;
            b.classList.toggle('is-on', on);
            b.textContent = on ? '★' : '☆';
        });
        var label = row.querySelector('.inline-importance-label');
        if (label) label.textContent = next ? next + ' / 5' : '未設定';
    });
    document.addEventListener('click', function(event) {
        var t = event.target;
        if (!t || !t.closest) return;
        var modeButton = t.closest('.vocab-hide-modes [data-hide-mode]');
        if (modeButton) { window.setVocabHideMode(modeButton.dataset.hideMode); return; }
        var box = document.getElementById('vocabListContainer');
        if (!box || t.closest('button, a, input, textarea, select')) return;
        var selector = box.classList.contains('hide-word') ? '.vocab-word-text' : box.classList.contains('hide-meaning') ? '.vocab-meaning-text' : null;
        if (!selector) return;
        var el = t.closest(selector);
        if (el && box.contains(el)) el.classList.toggle('is-revealed');
    });

    window.renderVocabList = function() {
        var container = document.getElementById('vocabListContainer');
        if (!container) return;
        // (10.323) While another book is being opened, the words in memory are still the previous book's: they are not
        // drawn under the new book's name (the owner saw 古文単語315's words under システム英単語 for a moment).
        // (10.331) Also after a switch that did not finish (or a restore of another book): the words are never drawn under
        // another book's name; a failed load says so instead of showing them.
        if (window.vocabListIsOtherBook&&window.vocabListIsOtherBook(currentTextbook || 'default')) {
            container.replaceChildren();
            container.textContent = window.__vocabSelectionRequest ? '単語を読み込んでいます…' : 'この単語帳を読み込めませんでした。単語帳の一覧から開き直してください。';
            return;
        }
        syncVocabHideMode();
        container.innerHTML = "";
        document.getElementById('vocabUnitContents')?.replaceChildren();
        if (window.VocabReorder) window.VocabReorder.sync();
        if (vocabList.length === 0) {
            container.innerHTML = "<div style='text-align:center; padding:40px 20px; color:var(--text-sub); font-size:13px;'>現在、この単語帳には単語が登録されていません。<br>" + (window.canEditCurrentTextbook?.() ? '上の「＋ 追加」から登録できます。' : '管理者からの単語の配信をお待ちください。') + "</div>";
            return;
        }
        var startRange = parseInt(document.getElementById('vocabRangeStart').value) || 0;
        var endRange = parseInt(document.getElementById('vocabRangeEnd').value) || 99999;
        var searchKeyword = document.getElementById('vocabSearchInput').value.toLowerCase().trim();
        if(noteScope===2&&window.SharedVocabNotes&&!SharedVocabNotes.ready(vocabList)){
            container.textContent='共有メモを確認しています…';var book=currentTextbook;
            SharedVocabNotes.prepare(vocabList).then(function(){if(currentTextbook===book&&selectedExtras.has('note'))window.renderVocabList();}).catch(function(){if(currentTextbook===book){container.textContent='共有メモを読み込めませんでした。絞り込みを解除するか、つながってから、もう一度試してください。';}});return;
        }
        unitContents(container);
        // Resume on a book opening: a different book than last rendered, or an
        // explicit selection of this book (reopening the same book from the library
        // list counts too — the in-memory page alone does not restore the scroll).
        var bookOpened = vocabLastBook !== currentTextbook || window.__vocabResumeBook === currentTextbook;
        vocabLastBook = currentTextbook;
        var filterSignature=JSON.stringify([currentTextbook,startRange,endRange,searchKeyword,vocabFilter,selectedUnit]);
        if(filterSignature!==vocabStickySignature){vocabStickySignature=filterSignature;vocabStickyNums=new Set();}
        var filtered = (window.VocabOrder ? window.VocabOrder.sort(vocabList) : vocabList).filter(function(w) {
            var n = window.VocabOrder ? window.VocabOrder.no(w) : parseInt(w.num);
            if (selectedUnitNums && !selectedUnitNums.has(String(w.num))) return false;
            if (!isNaN(n) && (n < startRange || n > endRange)) return false;
            if(vocabStickyNums.has(String(w.num)))return true;
            if(selectedUnderstanding.size && !(w.meanings||[]).some(function(m){return selectedUnderstanding.has(m.status||'none');}))return false;
            if(selectedExtras.has('sticky')&&!w.sticky)return false;
            if(!rateMatches(w))return false;
            if(selectedExtras.has('note')&&!String(w.note||'').trim()&&!(noteScope===2&&window.SharedVocabNotes?.has(w)))return false;
            if (searchKeyword && !(w.word.toLowerCase().includes(searchKeyword) || w.meaning.includes(searchKeyword) || String(w.note || '').toLowerCase().includes(searchKeyword))) return false;
            return true;
        });
        filtered.forEach(function(w){vocabStickyNums.add(String(w.num));});
        // 並び替えモード: the same filtered words, as short rows to drag or move one place.
        if (window.VocabReorder && window.VocabReorder.active()) { window.VocabReorder.render(container, filtered); return; }
        var signature=JSON.stringify([currentTextbook,startRange,endRange,searchKeyword,vocabFilter,selectedUnit]);
        if(signature!==vocabPageFilter){vocabPage=0;vocabPageFilter=signature;}
        vocabResumeScrollNum=null;
        if(window.__vocabResumeBook === currentTextbook) window.__vocabResumeBook = null;
        if(bookOpened){
            var resumeKey=vocabResumeKey(),savedNum=null;
            try { savedNum = resumeKey ? localStorage.getItem(resumeKey) : null; } catch (e) {}
            if(savedNum!=null){
                var resumeIdx=filtered.findIndex(function(w){return String(w.num)===String(savedNum);});
                if(resumeIdx>=0){vocabPage=Math.floor(resumeIdx/vocabPageSize);vocabResumeScrollNum=String(savedNum);}
            }
        }
        // A jump to one word (the site search, a 暗記シート's underlined word; 10.279): that word's page, the word in the
        // middle of the screen. Kept until the word is in the list (the book may still be loading), and for a moment
        // after (the filters are cleared just after the book opens, which draws the list again from page 1).
        var focusCenter=false,focus=window.__vocabFocus;
        if(focus&&focus.seen&&Date.now()-focus.seen>1500)focus=window.__vocabFocus=null;
        if(focus&&focus.book===currentTextbook){
            var focusIdx=filtered.findIndex(function(w){return String(w.num)===String(focus.num);});
            if(focusIdx>=0){vocabPage=Math.floor(focusIdx/vocabPageSize);vocabResumeScrollNum=String(focus.num);focusCenter=true;focus.seen=focus.seen||Date.now();}
        }
        vocabPage=Math.min(vocabPage,Math.max(0,Math.ceil(filtered.length/vocabPageSize)-1));
        var fragment=document.createDocumentFragment();
        // Where words can be added, a small ＋ after each card puts a new word right there.
        var canInsert=!!(window.VocabWordEntry&&window.VocabWordEntry.canAdd&&window.VocabWordEntry.canAdd());
        filtered.slice(vocabPage*vocabPageSize,(vocabPage+1)*vocabPageSize).forEach(function(w) {
            fragment.appendChild(window.createVocabCard(w));
            if(canInsert){
                var no=window.VocabOrder?window.VocabOrder.no(w):w.num,add=document.createElement('button');
                add.type='button';add.className='vocab-insert';add.innerHTML='<span aria-hidden="true">＋</span>';
                add.title='ここに単語を追加';add.setAttribute('aria-label','#'+no+' '+w.word+' の次に単語を追加');
                add.onclick=function(){window.openVocabWordEntry({after:w});};
                fragment.appendChild(add);
            }
        });
        function pageNavigation(position){
            const nav=document.createElement('nav');nav.className='vocab-pages';nav.setAttribute('aria-label','単語一覧のページ（'+position+'）');
            const previous=document.createElement('button'),next=document.createElement('button'),label=document.createElement('span');
            previous.type=next.type='button';previous.textContent='前へ';next.textContent='次へ';previous.disabled=vocabPage===0;next.disabled=(vocabPage+1)*vocabPageSize>=filtered.length;
            label.textContent=(vocabPage*vocabPageSize+1)+'–'+Math.min((vocabPage+1)*vocabPageSize,filtered.length)+' / '+filtered.length;
            function change(delta){vocabPage+=delta;window.renderVocabList();container.querySelector('.vocab-pages')?.scrollIntoView({block:'start'});}
            previous.onclick=()=>change(-1);next.onclick=()=>change(1);nav.append(previous,label,next);return nav;
        }
        if(filtered.length>vocabPageSize)container.append(pageNavigation('上部'));
        container.appendChild(fragment);
        if(filtered.length>vocabPageSize)container.append(pageNavigation('下部'));
        window.initLucide();
        if(vocabResumeScrollNum){
            var resumeTarget=vocabResumeScrollNum;vocabResumeScrollNum=null;
            requestAnimationFrame(function(){
                var card=container.querySelector('.word-row-container[data-word-num="' + resumeTarget + '"]');
                if(card)card.scrollIntoView({block:focusCenter?'center':'start'});
            });
        }
    };

    console.log('📚 vocab_ui.js 読み込み完了');
})();
