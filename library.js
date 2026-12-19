// Personal vocabulary library. Shared teaching material stays available alongside it.
(function() {
    'use strict';
    function userId() { return myId || 'GUEST-000'; }
    // The distributed books as the index lists them, hidden ones included (the pool leaves those out).
    var sharedBooks = [];
    function key() { return 'core_v4_personal_library_' + userId(); }
    function readLibrary() {
        var raw = localStorage.getItem(key());
        if (!raw) return { books: [], hidden: [] };
        var data = JSON.parse(raw);
        if (!data || !Array.isArray(data.books) || !Array.isArray(data.hidden)) throw new Error('単語帳一覧を読み込めませんでした。再読み込みしてください。');
        if(window.LibraryState)data.books=data.books.filter(function(book){return !window.LibraryState.isDeleted('book',book.id);});
        return data;
    }
    function refreshPool() {
        var data = readLibrary();
        // Hidden distributed books are not in the pool, so the index's list brings one back when unhidden.
        var shared = textbooksPool.filter(function(book) { return !book.personal; });
        sharedBooks.forEach(function(book) { if (!shared.some(function(b) { return b.id === book.id; })) shared.push(book); });
        shared = shared.filter(function(book) { return !(window.LibraryState&&window.LibraryState.isDeleted('book',book.id)); });
        textbooksPool = shared.filter(function(book) { return data.hidden.indexOf(book.id) < 0; }).concat(data.books.filter(function(book){return data.hidden.indexOf(book.id)<0;}));
        // The player's own order for the list (10.181): a device-kept list of book ids; books not
        // in it keep their order, after the listed ones.
        try {
            var order = JSON.parse(localStorage.getItem('aiglish_book_order_' + userId()) || '[]');
            if (Array.isArray(order) && order.length) {
                var rank = new Map(order.map(function(id, i) { return [String(id), i]; }));
                textbooksPool = textbooksPool.map(function(book, i) { return { book: book, i: i }; }).sort(function(a, b) {
                    var ra = rank.has(String(a.book.id)) ? rank.get(String(a.book.id)) : Number.MAX_SAFE_INTEGER;
                    var rb = rank.has(String(b.book.id)) ? rank.get(String(b.book.id)) : Number.MAX_SAFE_INTEGER;
                    return ra - rb || a.i - b.i;
                }).map(function(x) { return x.book; });
            }
        } catch (e) {}
    }
    window.setBookOrder = function(ids) {
        try { localStorage.setItem('aiglish_book_order_' + userId(), JSON.stringify((ids || []).map(String))); } catch (e) {}
        refreshPool();
    };
    const pendingCatalogs=new Set();
    function persist(data) {
        pendingCatalogs.add(userId());
        if(window.LibraryState)data.books=data.books.filter(function(book){return !window.LibraryState.isDeleted('book',book.id);});
        data.savedAt = new Date().toISOString();
        data.books.forEach(function(book){book.updatedAt=data.savedAt;});
        localStorage.setItem(key(), JSON.stringify(data));
        if(window.queueBackgroundSave)window.queueBackgroundSave();
        syncLibraryCloud(data).catch(function(error){console.warn('単語帳一覧の同期を次回に再試行します',error);});
        refreshPool();
        window.renderVocabLibrarySelection();
        window.updateFlashcardSourceSelectOptions();
    }
    function mergeLibraries(local,remote,owner){
        return window.LibraryState.mergeCatalog(local,remote,owner||userId());
    }
    function setHidden(data,id,hidden){data.visibility=data.visibility||{};data.visibility[id]={hidden:!!hidden,updatedAt:Math.max(Date.now(),Number(data.visibility[id]&&data.visibility[id].updatedAt||0)+1)};data.hidden=(data.hidden||[]).filter(value=>value!==id);if(hidden)data.hidden.push(id);}
    async function syncLibraryCloud(snapshot){
        var owner=userId();if(owner==='GUEST-000'||!window.db||!window.fbRunTransaction)return;
        var ref=window.fbDoc(window.db,'users',owner,'library','catalog');
        var result=await window.fbRunTransaction(window.db,async function(tx){var doc=await tx.get(ref),remote=doc.exists()?JSON.parse(doc.data().libraryJson||'null'):null;var merged=mergeLibraries(snapshot,remote,owner);tx.set(ref,{libraryJson:JSON.stringify(merged)},{merge:true});return merged;});
        if(userId()===owner){localStorage.setItem(key(),JSON.stringify(mergeLibraries(readLibrary(),result)));if(readLibrary().savedAt===result.savedAt)pendingCatalogs.delete(owner);refreshPool();window.renderVocabLibrarySelection();}
    }
    function retryCatalog(){if(pendingCatalogs.has(userId()))syncLibraryCloud(readLibrary()).catch(function(error){console.warn('単語帳一覧の再同期を保留します',error);});}
    setInterval(retryCatalog,30000);window.addEventListener('online',retryCatalog);
    window.onAppLoaded(async function(){var owner=userId();if(owner==='GUEST-000'||!window.db||!window.fbGetDoc)return;try{var doc=await window.fbGetDoc(window.fbDoc(window.db,'users',owner,'library','catalog'));if(userId()!==owner)return;if(doc.exists()){localStorage.setItem(key(),JSON.stringify(mergeLibraries(readLibrary(),JSON.parse(doc.data().libraryJson||'null'))));refreshPool();window.renderVocabLibrarySelection();}await syncLibraryCloud(readLibrary());}catch(error){pendingCatalogs.add(owner);console.warn('単語帳一覧は端末の保存を使います',error);}});
    window.isPersonalTextbook = function(bookId) {
        return readLibrary().books.some(function(book) { return book.id === bookId; });
    };
    window.canEditCurrentTextbook = function() { return !!window.isAdmin || window.isPersonalTextbook(currentTextbook); };
    var originalSync = window.syncTextbooksIndexFromFirestore;
    window.syncTextbooksIndexFromFirestore = async function() {
        var shared = null;
        try { var result = await originalSync.apply(this, arguments); shared = textbooksPool.filter(function(b) { return b && b.id && !b.personal; }); sharedBooks = shared; return result; }
        finally { refreshPool(); window.renderVocabLibrarySelection(); if (shared) followSharedBooks(shared).catch(function(error) { console.warn('配信中の単語帳の変更を次回に反映します', error); }); }
    };
    // A copy of a distributed word book follows it: when the admin changes the distributed book
    // (its entry in shared/textbooks_index gets a newer updatedAt), every user's copy takes the
    // new words and the book's 用語・年号モード. Ratings, notes and sticky notes are kept by word
    // number. The index is read at start anyway, so an unchanged book costs no reads.
    function setCopyMaster(id, master) {
        var owner = userId();
        localStorage.setItem('core_v4_custom_words_' + owner + '_' + id, JSON.stringify(master));
        localStorage.setItem('core_v4_cache_' + id, JSON.stringify(master));
        textbooksCacheMap[id] = master;
        var draftKey = window.__manualVocabLocalKey(id), old = null;
        try { old = JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch (e) {}
        var progress = (old && old.progress) || (window.LearningData ? window.LearningData.read(id) : {}) || {};
        // An empty list is a state the original chose (an emptied public book), not a failed load.
        var draft = { master: master, emptyConfirmed: !master.length, progress: progress, savedAt: new Date().toISOString() };
        if (!master.length && window.VocabMaster && window.VocabMaster.confirmEmpty) window.VocabMaster.confirmEmpty(id);
        localStorage.setItem(draftKey, JSON.stringify(draft));
        window.__manualVocabDrafts[id] = draft;
        window.__dirtyManualVocabDrafts = window.__dirtyManualVocabDrafts || {};
        window.__manualVocabDraftRevisions = window.__manualVocabDraftRevisions || {};
        window.__manualVocabDraftRevisions[id] = (window.__manualVocabDraftRevisions[id] || 0) + 1;
        window.__dirtyManualVocabDrafts[id] = window.__manualVocabDraftRevisions[id];
    }
    // What a copy knows of its original (a fingerprint of each word as it was when the copy last
    // caught up, see copy-follow.js). It stays on the device and goes into the full save like any key.
    var copyBaseKey = function(owner, id) { return 'aiglish_copy_base_' + owner + '_' + id; };
    function readCopyBase(owner, id) {
        try { var base = JSON.parse(localStorage.getItem(copyBaseKey(owner, id)) || 'null'); return base && base.fp && typeof base.fp === 'object' ? base : null; } catch (e) { return null; }
    }
    function writeCopyBase(owner, id, base) { try { localStorage.setItem(copyBaseKey(owner, id), JSON.stringify(base)); } catch (e) {} }
    // The words of a copy as the player has them now (their edits included).
    function copyMaster(id) {
        var draft = window.VocabMaster && window.VocabMaster.resolve(id);
        return draft && Array.isArray(draft.master) ? window.stripVocabProgressFromWords(draft.master) : null;
    }
    var tidyUnit = function(unit) { return window.VocabOrder && window.VocabOrder.cleanUnit ? window.VocabOrder.cleanUnit(unit) : unit; };
    // A word of the original as a copy that keeps its numbers stores it: the same word, on `num` (a number of its
    // own when the player's word has the original's number).
    function identityWord(word, num) {
        var copy = Object.assign({}, word);
        if (String(num) !== String(word.num)) {
            copy.num = typeof word.num === 'number' ? Number(num) : String(num);
            copy.meanings = (Array.isArray(word.meanings) ? word.meanings : []).map(function(meaning, index) { return Object.assign({}, meaning, { id: num + '-' + index }); });
        }
        return copy;
    }
    // A replaced word keeps what is the player's own: its place in the order and its links.
    function keepOwn(word, old) {
        if (!old) return word;
        if (old.no !== undefined) word.no = old.no; else delete word.no;
        if (old.links) word.links = old.links;
        if (old.related) word.related = old.related;
        return word;
    }
    // What a follow found out (a source's mark and time, a mode), put on the catalog as it is NOW:
    // the one read before the network waits would overwrite whatever the player changed meanwhile.
    function applyCatalogNotes(owner, notes) {
        if (!Object.keys(notes).length || userId() !== owner) return false;
        var latest = readLibrary(), touched = false;
        latest.books.forEach(function(book) {
            var fields = notes[book.id];
            if (!fields) return;
            Object.keys(fields).forEach(function(name) { if (fields[name] === null) delete book[name]; else book[name] = fields[name]; });
            touched = true;
        });
        if (touched) persist(latest);
        return touched;
    }
    var following = false;
    async function followSharedBooks(shared) {
        if (following || !window.db || !window.fbGetDoc) return;
        following = true;
        try {
            var owner = userId(), data = readLibrary(), reopen = false, upd = {};
            var note = function(id, fields) { upd[id] = Object.assign(upd[id] || {}, fields); };
            var plainName = function(name) { return String(name || '').replace(/（自分用）$/, ''); };
            for (var i = 0; i < data.books.length && owner !== 'GUEST-000'; i++) {
                var copy = data.books[i];
                if (!copy.personal) continue;
                // Copies made before copiedFrom was kept are matched once by name.
                var source = shared.find(function(b) { return b.id === copy.copiedFrom; }) ||
                    (!copy.copiedFrom && /（自分用）$/.test(copy.name || '') ? shared.find(function(b) { return b.name === plainName(copy.name); }) : null);
                if (!source) continue;
                if (copy.copiedFrom !== source.id) note(copy.id, { copiedFrom: source.id });
                if (!!copy.termMode !== (source.termMode === true)) note(copy.id, { termMode: source.termMode === true ? true : null });
                var at = Date.parse(source.updatedAt || '') || 0;
                var base = readCopyBase(owner, copy.id);
                // A copy that has no base yet reads its original once to make one.
                if (!at || (base && at <= (Date.parse(copy.sourceSyncedAt || '') || 0))) continue;
                // The open book is not changed under the player's hands in a game; it waits for the next start.
                var open = currentTextbook === copy.id;
                if (open && document.body.classList.contains('in-game-active')) continue;
                try {
                    var snap = await window.fbGetDoc(window.fbDoc(window.db, 'shared', 'vocab_' + source.id));
                    if (userId() !== owner) return;
                    var words = snap.exists() && Array.isArray(snap.data().custom_words) ? window.stripVocabProgressFromWords(snap.data().custom_words) : null;
                    if (!words || !words.length) continue;
                    if (open && typeof window.__captureManualVocabDraft === 'function') window.__captureManualVocabDraft();
                    var mine = copyMaster(copy.id);
                    // A copy whose words are not on this device yet (synced from another one, not loaded) is not touched.
                    if (!mine) continue;
                    if (!base) {
                        // Without a base there is nothing to compare with. Only a copy made before bases were kept
                        // (it has no followBase mark) that is behind its original takes the original whole, once, as it
                        // always did. Any other copy keeps all of its words (a base made on another device may not
                        // have reached this one) and just starts over from the original as it is now.
                        if (!copy.followBase && at > (Date.parse(copy.sourceSyncedAt || '') || 0)) { setCopyMaster(copy.id, words); if (open) reopen = true; }
                        writeCopyBase(owner, copy.id, window.CopyFollow.baseOf(words, null, tidyUnit));
                    } else {
                        // Only what the original changed reaches the copy; what the player changed stays theirs.
                        var merged = window.CopyFollow.merge({ base: base, theirs: words, mine: mine, identity: true, cleanUnit: tidyUnit, makeWord: function(word, num, old) { return keepOwn(identityWord(word, num), old); } });
                        // The words first: if they cannot be stored, the base stays and the next start tries again.
                        if (merged.changed) { setCopyMaster(copy.id, merged.words); if (open) reopen = true; }
                        writeCopyBase(owner, copy.id, merged.base);
                    }
                    note(copy.id, { sourceSyncedAt: source.updatedAt, followBase: 1 });
                } catch (error) { console.warn('自分用の単語帳への反映を次回に再試行します', error); }
            }
            // The distributed book that is open catches up with the admin's changes.
            if (currentTextbook && !window.isPersonalTextbook(currentTextbook) && await refreshSharedMaster(currentTextbook) && userId() === owner) reopen = true;
            var changed = applyCatalogNotes(owner, upd);
            if (!changed && !reopen) return;
            if (reopen && !document.body.classList.contains('in-game-active') && typeof window.loadCurrentTextbookData === 'function') {
                await window.loadCurrentTextbookData();
                window.renderVocabList?.();
            }
        } finally { following = false; }
    }
    // A distributed book a device already has is read from the device, so the admin's changes
    // would never arrive. Its index entry's updatedAt says when it last changed; when that is newer
    // than this device's copy, the words are read once and replace the device copy (the cache, and
    // the master of its local draft; ratings, notes and sticky notes are stored apart and stay).
    var syncedKey = function(book) { return 'core_v4_shared_synced_' + book; };
    async function refreshSharedMaster(book) {
        if (!book || window.isPersonalTextbook(book) || !window.db || !window.fbGetDoc) return false;
        var entry = sharedBooks.find(function(b) { return b.id === book; }) || textbooksPool.find(function(b) { return b.id === book && !b.personal; });
        var at = Date.parse(entry && entry.updatedAt || '') || 0;
        if (!at || at <= (Number(localStorage.getItem(syncedKey(book))) || 0)) return false;
        var owner = userId(), snap = await window.fbGetDoc(window.fbDoc(window.db, 'shared', 'vocab_' + book));
        if (userId() !== owner) return false;
        var words = snap.exists() && Array.isArray(snap.data().custom_words) ? window.stripVocabProgressFromWords(snap.data().custom_words) : null;
        if (!words || !words.length) return false;
        textbooksCacheMap[book] = words;
        localStorage.setItem('core_v4_cache_' + book, JSON.stringify(words));
        if (localStorage.getItem('core_v4_custom_words_' + owner + '_' + book) !== null) localStorage.setItem('core_v4_custom_words_' + owner + '_' + book, JSON.stringify(words));
        var draftKey = window.__manualVocabLocalKey(book), draft = null;
        try { draft = JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch (e) {}
        if (draft) { draft.master = words; draft.savedAt = new Date().toISOString(); localStorage.setItem(draftKey, JSON.stringify(draft)); }
        if (window.__manualVocabDrafts && window.__manualVocabDrafts[book]) window.__manualVocabDrafts[book] = Object.assign({}, window.__manualVocabDrafts[book], { master: words, savedAt: new Date().toISOString() });
        localStorage.setItem(syncedKey(book), String(at));
        return true;
    }
    window.__refreshSharedMaster = refreshSharedMaster;
    // (10.332) A distributed book whose words on this device are another book's (the owner found システム英熟語's words in
    // システム英単語 after the switch bug of 10.314–10.330): its own words come back from the distribution. A player never
    // edits a distributed book (編集 makes a copy), so the device copy should be the distributed one. Checked once a day per
    // book when it opens (fewer than half of the headwords in common = another book's words), or on request (force).
    var checkedKey = function(book) { return 'aiglish_shared_checked_' + userId() + '_' + book; };
    function headwords(list) { var set = new Set(); (list || []).forEach(function(w) { var k = String(w && w.word || '').trim().toLowerCase(); if (k) set.add(k); }); return set; }
    async function repairSharedBook(book, force) {
        if (!book || window.isPersonalTextbook(book) || !window.db || !window.fbGetDoc || !window.fbDoc) return false;
        // (Not by itself for an admin: their edits of a distributed book may not have reached the distribution yet.)
        // force === true: the menu button; 'suspect': the ○✕ records did not fit the words (app.js), compared first.
        if (force !== true && (book === 'default' || window.isAdmin === true || window.__adminBookEditing === true || window.FirestoreReadGuard?.paused?.() || Date.now() - (Number(localStorage.getItem(checkedKey(book))) || 0) < 86400000)) return false;
        force = force === true;
        var owner = userId(), timer = 0;
        var snap = await Promise.race([window.fbGetDoc(window.fbDoc(window.db, 'shared', 'vocab_' + book)), new Promise(function(resolve) { timer = setTimeout(function() { resolve(null); }, 4000); })]);
        clearTimeout(timer);
        // No answer in 4 seconds: asked again in an hour (not at every opening).
        if (!snap && !force) { localStorage.setItem(checkedKey(book), String(Date.now() - 82800000)); return false; }
        if (userId() !== owner || !snap || !snap.exists()) return false;
        var words = Array.isArray(snap.data().custom_words) ? window.stripVocabProgressFromWords(snap.data().custom_words) : null;
        if (!words || !words.length) return false;
        var mine = window.VocabMaster.resolve(book), local = mine && Array.isArray(mine.master) ? mine.master : null;
        if (!force && !(local && local.length)) return false; // nothing on this device to repair
        if (!force) {
            var theirs = headwords(words), here = headwords(local), common = 0;
            here.forEach(function(k) { if (theirs.has(k)) common++; });
            if (common >= Math.min(theirs.size, here.size) * 0.5) { localStorage.setItem(checkedKey(book), String(Date.now())); return false; }
        }
        textbooksCacheMap[book] = words;
        localStorage.setItem('core_v4_cache_' + book, JSON.stringify(words));
        localStorage.setItem('core_v4_custom_words_' + owner + '_' + book, JSON.stringify(words));
        var draftKey = window.__manualVocabLocalKey(book), draft = null;
        try { draft = JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch (e) {}
        draft = Object.assign({}, draft || {}, { master: words, emptyConfirmed: false, savedAt: new Date().toISOString() });
        localStorage.setItem(draftKey, JSON.stringify(draft));
        window.__manualVocabDrafts = window.__manualVocabDrafts || {};
        window.__manualVocabDrafts[book] = draft;
        // The cloud copy of the draft is sent again with the next save (so another device gets the right words too).
        window.__dirtyManualVocabDrafts = window.__dirtyManualVocabDrafts || {};
        window.__manualVocabDraftRevisions = window.__manualVocabDraftRevisions || {};
        window.__manualVocabDraftRevisions[book] = (window.__manualVocabDraftRevisions[book] || 0) + 1;
        window.__dirtyManualVocabDrafts[book] = window.__manualVocabDraftRevisions[book];
        if (window.queueBackgroundSave) window.queueBackgroundSave();
        localStorage.setItem(checkedKey(book), String(Date.now()));
        return true;
    }
    window.__repairSharedBook = repairSharedBook;
    // Marks a distributed book as changed, so the copies follow it (above).
    window.__touchSharedBook = async function(bookId) {
        if (!window.db || !window.fbRunTransaction || !window.fbDoc || !bookId) return;
        var now = new Date().toISOString();
        await window.fbRunTransaction(window.db, async function(tx) {
            var ref = window.fbDoc(window.db, 'shared', 'textbooks_index'), snap = await tx.get(ref);
            var list = snap.exists() && Array.isArray(snap.data().textbooks) ? snap.data().textbooks.map(function(b) { return Object.assign({}, b); }) : [];
            var entry = list.find(function(b) { return b && b.id === bookId; });
            if (!entry) return;
            entry.updatedAt = now;
            tx.set(ref, { textbooks: list }, { merge: true });
        });
        // This device already has these words.
        textbooksPool.concat(sharedBooks).forEach(function(b) { if (b.id === bookId) b.updatedAt = now; });
        try { localStorage.setItem(syncedKey(bookId), String(Date.parse(now))); } catch (e) {}
    };
    var originalMasterSave = window.saveVocabMasterToStorage;
    window.saveVocabMasterToStorage = async function() {
        if (!window.isPersonalTextbook(currentTextbook)) return originalMasterSave.apply(this, arguments);
        if (window.vocabListIsOtherBook&&window.vocabListIsOtherBook(currentTextbook || 'default')) return false; // (10.331) another book's words
        if(!window.VocabMaster.canCapture(currentTextbook,vocabList))return false;
        var master = window.stripVocabProgressFromWords(vocabList);
        localStorage.setItem('core_v4_custom_words_' + userId() + '_' + currentTextbook, JSON.stringify(master));
        localStorage.setItem('core_v4_cache_' + currentTextbook, JSON.stringify(master));
        textbooksCacheMap[currentTextbook] = master;
        window.saveVocabProgressLocally();
        window.__captureManualVocabDraft();
    };
    ['saveVocabToStorage','saveUserVocabProgress','saveVocabMasterToStorage'].forEach(function(name){
        var original=window[name];
        window[name]=function(){
            if(!currentTextbook&&vocabList.length===0)return Promise.resolve(false);
            if(window.LibraryState&&window.LibraryState.isDeleted('book',currentTextbook||'default'))return Promise.resolve(false);
            var owner=userId(),self=this,args=arguments;
            return window.LibraryState?window.LibraryState.track(owner,function(){return original.apply(self,args);}):original.apply(self,args);
        };
    });
    var originalProgressLoad=window.loadUserVocabProgress;
    window.loadUserVocabProgress=function(bookKey){
        bookKey=bookKey||currentTextbook||'default';
        if(window.LibraryState&&window.LibraryState.isDeleted('book',bookKey))return Promise.resolve(false);
        var owner=userId(),self=this;
        return window.LibraryState?window.LibraryState.track(owner,function(){return originalProgressLoad.call(self,bookKey);}):originalProgressLoad.call(self,bookKey);
    };
    var dialog = null;
    var opener = null;
    function cloudAvailable() { return !!(window.db && window.fbDoc && window.fbSetDoc && window.fbGetDocs && window.fbCollection); }
    function publicRef(id) { return window.fbDoc(window.db, 'publicTextbooks', id); }
    async function publish(record, master, previous) {
        if(window.LibraryState&&window.LibraryState.isDeleted('book',record.id))throw new Error('この単語帳は削除済みです。');
        if (record.visibility === 'public') {
            if (userId() === 'GUEST-000') throw new Error('みんなに公開するにはログインしてください。自分だけの単語帳はゲストでも作れます。');
            if (!cloudAvailable()) throw new Error('公開先に接続できません。「自分だけ」で保存するか、つながってから、もう一度試してください。');
            await window.fbSetDoc(publicRef(record.id), { ownerId: userId(), name: record.name, cover: record.cover, coverType: record.coverType, masterJson: JSON.stringify(window.stripVocabProgressFromWords(master).map(function(word) { if (!Array.isArray(word.links)) return word; var links = word.links.filter(function(l) { return !l.book; }); var out = Object.assign({}, word); if (links.length) out.links = links; else delete out.links; return out; })), updatedAt: new Date().toISOString() }, { merge: false });
        } else if (previous && previous.visibility === 'public') {
            if (!cloudAvailable() || !window.fbDeleteDoc) throw new Error('公開の取り消しには接続が必要です。つながってから、もう一度試してください。');
            await window.fbDeleteDoc(publicRef(record.id));
        }
    }
    window.publishVocabEntryMaster = async function(bookId, master, owner) {
        if(userId()!==owner)throw new Error('ユーザーが切り替わりました。');
        if(window.LibraryState?.isDeleted('book',bookId,owner))throw new Error('この単語帳は削除済みです。');
        var book=readLibrary().books.find(function(b){return b.id===bookId;});
        if(book){await publish(book,master,book);return;}
        if(!window.isAdmin)throw new Error('教材の編集権限を確認してください。');
        if(!cloudAvailable()||owner==='GUEST-000')throw new Error('配信先に接続できません。次の保存時に再試行します。');
        await window.fbSetDoc(window.fbDoc(window.db,'shared','vocab_'+bookId),{custom_words:window.stripVocabProgressFromWords(master),emptyConfirmed:false,updatedAt:new Date().toISOString()},{merge:true});
        // The copies follow the book through its entry in the index.
        if (typeof window.__touchSharedBook === 'function') await window.__touchSharedBook(bookId).catch(function(error) { console.warn('配信の更新印は次回に付けます', error); });
    };
    function close() {
        if (!dialog) return;
        dialog.close(); dialog.remove(); dialog = null;
        if (opener && opener.isConnected) opener.focus();
    }
    function open(title, markup) {
        close(); opener = document.activeElement;
        dialog = document.createElement('dialog');
        dialog.className = 'library-editor-dialog';
        dialog.setAttribute('aria-labelledby', 'libraryEditorTitle');
        dialog.innerHTML = '<div class="library-editor-eyebrow"></div><h2 id="libraryEditorTitle"></h2>' + markup;
        dialog.querySelector('h2').textContent = title;
        document.body.appendChild(dialog);
        dialog.addEventListener('cancel', function(event) { event.preventDefault(); close(); });
        dialog.addEventListener('click', function(event) { if (event.target === dialog) close(); });
        dialog.querySelectorAll('[data-library-close]').forEach(function(button) { button.onclick = close; });
        dialog.showModal();
        return dialog;
    }
    window.openLibraryDialog = open;
    window.closeLibraryDialog = close;
    window.openLibraryBookEditor = function(bookId) {
        var editorUserId = userId();
        var book = textbooksPool.find(function(item) { return item.id === bookId; }) || readLibrary().books.find(function(item) { return item.id === bookId; });
        if (bookId && (!book || !window.isPersonalTextbook(bookId))) return;
        var modal = open(book ? '単語帳を編集' : '新しい単語帳',
            '<form id="libraryBookForm"><label for="libraryBookName">単語帳の名前</label><input id="libraryBookName" maxlength="80" required placeholder="例：英語・古文・日本史">' +
            '<label for="libraryBookCover">表紙の写真</label><input type="file" id="libraryBookCover" accept="image/*"><img id="libraryBookCoverPreview" class="library-cover-preview" alt="表紙プレビュー" hidden>' +
            '<label for="libraryBookVisibility">公開範囲</label><select id="libraryBookVisibility"><option value="private">自分だけ</option><option value="public">みんなに公開</option></select>' +
            '<label class="library-term-mode"><input type="checkbox" id="libraryBookTermMode">用語・年号モード<small>「」で囲んだ言葉と、行の頭の年号から問題を作ります（日本史・用語集など）。</small></label>' +
            '<label for="libraryBookWords">' + (book ? '単語を追加' : '最初の単語（あとから追加できます）') + '</label><textarea id="libraryBookWords" rows="5" placeholder="1:follow:①〜に従う②〜に続く:as follows 次のように…\n2:read:読む:read a book"></textarea>' +
            '<p class="library-editor-hint">番号:単語:意味:サブ情報（任意）。①②で複数の意味を登録できます。5つ目に「同=follow,obey 反=lead 関=leader」を付けると（例：1:follow:従う:サブ情報:同=obey 反=lead。サブ情報がなければ「::」）、同義語・反意語・関連も登録できます（この単語帳にある単語はジャンプできるリンク、ない単語はジャンプしない関連語になります）。同じ番号は更新されます。JSON配列は全項目の置き換えです。英単語帳用プロンプトの出力（{"words":…}）はそのまま貼り付けると、その番号の単語だけが追加・更新されます（用語・年号モードの単語帳で使います）。<button type="button" id="libraryCopyPhotoPrompt" class="library-prompt-copy">写真から抽出するAI用プロンプトをコピー</button><button type="button" id="libraryCopyEnglishPrompt" class="library-prompt-copy">英単語帳（熟語・派生語・語法を意味ごとのカードに）用プロンプトをコピー</button><button type="button" id="libraryCopyTermPrompt" class="library-prompt-copy">用語・年号モード（日本史・用語集など。年号と「」の問題に）用プロンプトをコピー</button>公開されるのは単語帳の内容だけです。</p><p class="library-editor-error" role="alert"></p>' +
            '<p class="library-editor-error" role="alert"></p><div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button><button type="submit" class="library-editor-primary">' + (book ? '変更を保存' : '単語帳を作る') + '</button></div></form>');
        var form = modal.querySelector('form');
        var cover = book && book.coverType === 'image' ? book.cover : '';
        var coverReady = Promise.resolve();
        function previewCover() { var preview=form.querySelector('#libraryBookCoverPreview');preview.hidden=!cover;if(cover)preview.src=cover; }
        previewCover();
        form.querySelector('#libraryBookCover').onchange=function(){
            var file=this.files[0];if(!file)return;
            coverReady=new Promise(function(resolve,reject){
                if(file.type&&!file.type.startsWith('image/')){reject(new Error('画像ファイルを選んでください。'));return;}
                var reader=new FileReader();reader.onerror=function(){reject(new Error('画像を読み込めませんでした。'));};
                reader.onload=function(){var image=new Image();image.onerror=function(){reject(new Error('画像を開けませんでした。'));};image.onload=function(){var scale=Math.min(1,240/Math.max(image.width,image.height));var canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);cover=canvas.toDataURL('image/jpeg',.8);previewCover();resolve();};image.src=reader.result;};reader.readAsDataURL(file);
            });
            coverReady.catch(function(error){var coverError=form.querySelector('.library-editor-error');if(coverError)coverError.textContent=error.message;});
        };
        form.querySelector('#libraryCopyPhotoPrompt').onclick=async function(){var button=this;var prompt="添付写真の教材を、このアプリの単語帳に登録できる形で抽出してください。英語に限らず、古文・漢文・歴史・理科などの単語、用語、一問一答を対象にします。\n\n【情報の選び方】\n・写真に載っている見出し語・用語・設問と、それに対応する主要な意味・答えを抽出します。主要な意味を勝手に増やさず、詳しい説明はサブ情報へ分けてください。\n・目的は定期試験・共通テストの基礎確認です。私が科目・学年・試験範囲・先生の指定を添えた場合は、その範囲を優先してください。範囲が不明な場合は写真の主要な内容を残し、出題されないと断定して省かないでください。\n・意味欄はフラッシュ単語や選択問題の答えになります。短く、単独で理解できる形にし、長い説明文、品詞表記、括弧だらけの注釈を混ぜないでください。区別に必要な条件は短く残してください。\n・同じ意味の言い換えは一つにまとめます。独立して覚える意味・答えだけを①②③で分けてください。この区切りごとに理解度を記録するため、説明の箇条書きには使わないでください。\n・サブ情報はタップして開く詳細欄なので、学習に役立つ情報を十分にまとめてください。写真の解説・用法・例文と訳・熟語・関連語・品詞・活用・注意点・紛らわしい項目との違いを、科目に応じて整理します。歴史なら背景・因果関係・関連人物や年代、理科なら原理・式・条件・単位などを入れてください。\n・写真の重要な補足は省略せずサブ情報へ入れてください。定期試験・共通テストでの理解や区別に役立つ説明・代表例は補って構いませんが、写真からの抽出と補足を「教材の補足」「理解の補足」のように区別してください。確信できない知識、無関係な雑学、範囲外の高度な専門情報を無理に足さず、同じ説明の重複を避けてください。サブ情報は「用法／例文／注意点」などの短い見出しと「・」「／」で読みやすくまとめ、詳しくても1項目1行を守ります。有用な補足が本当にない場合だけ空欄にしてください。\n\n【出力形式】\n1行に1項目、番号:単語・用語・短い設問:意味・答え:サブ情報\n・区切りは半角コロン3個。項目内のコロンは全角に置き換え、項目内で改行しないでください。サブ情報がなければ末尾のコロンだけ残します。\n・同義語・反意語・関連語があれば、5つ目に「同=obey,comply 反=lead 関=leader」の形で付けます（サブ情報がなければ「::」）。ここには単語そのものだけを書き、意味・かっこ書き・例文は付けません。意味や使い分けはサブ情報に「同義語・obey 〜に従う」のように書いてください。アプリが自動で、単語帳にある語はジャンプできるリンクに、ない語はジャンプしない関連語にします。\n・元の正の整数番号を保持します。番号がない場合だけ上から1、2、3…と付けます。同じ番号を複数の行に使わないでください。違う内容の同一番号がある場合は、私に番号の整理を確認してから出力してください。\n・見出し語を長い説明にせず、意味は①〜に従う②〜に続くのように分けます。一つの意味なら①は不要です。\n・写真で判読できない項目は推測せず、その項目を省略します。読み取れる主要な内容は漏らさないでください。\n・コードブロック、見出し、説明、JSON、理解度、履歴、個人メモは出力せず、登録用の行だけを返してください。\n\n形式例（意味は写真を優先し、補足は必要に応じて区別して記載すること）\n1:follow:①〜に従う②〜に続く:用法・follow＋指示や規則で「従う」／例文・Follow the rules. 規則に従いなさい。／熟語・as follows 次のように／同義語・obey 〈命令・規則〉に従う:同=obey 反=precede\n2:あはれなり:①しみじみと趣深い②かわいそうだ:品詞・形容動詞／注意点・文脈に応じて感動か同情かを判断する\n3:大化の改新が始まった年:645年:理解の補足・乙巳の変をきっかけに始まった政治改革／関連人物・中大兄皇子、中臣鎌足\n\nこの出力は同じ番号の項目を更新します。既存の単語帳へ追加する場合は、私が指定した未使用の開始番号や元の番号を守ってください。";try{await navigator.clipboard.writeText(prompt);button.textContent='コピーしました';}catch(e){var fallback=document.createElement('textarea');fallback.className='library-prompt-fallback';fallback.readOnly=true;fallback.value=prompt;button.after(fallback);fallback.select();button.textContent='下の文を選択してコピーしてください';}};
        // English word books: one card per meaning, phrases and patterns as English over Japanese
        // with 「」 on the part to ask; pasted back here it updates only the numbers it contains.
        form.querySelector('#libraryCopyEnglishPrompt').onclick=async function(){var button=this;var prompt="添付写真の英単語帳のページを、学習アプリの単語帳に登録できる形に変換してください。\n\n【出力】\n次の形のJSONだけを返してください。説明文は書かないでください。\n{\"words\":[{\"num\":見出し番号,\"word\":\"見出し語\",\"meanings\":[{\"text\":\"意味\",\"pos\":\"品詞\"}],\"sub\":\"サブ情報\"}]}\n\n【num と word】\n・num は本の見出し番号（写真の 1、2、3…）。番号がなければ上から 1、2、3…。\n・word は見出し語だけ。発音記号・チェック欄・赤シート用の印・手書きの書き込みは入れない。\n\n【meanings：1つが単語カード1枚になる】\n意味は覚える単位ごとに分けて、本の順に並べます。\n1. 見出し語そのものの意味（本の①②など）\n　・本の①②③は、1つずつ別の meanings の要素にする（1つの text に①②を並べない。text に①②の記号も書かない）。\n　　例：①発達する②〜を開発する → {\"text\":\"発達する，〜を発達させる\",\"pos\":\"動\"},{\"text\":\"〜を開発する\",\"pos\":\"動\"}\n　・日本語だけを書く。〈指示・方針など〉のような使い方の手がかりは短く残す。\n　・同じ意味の言い換えは「，」でつないで1つにする。\n　例：{\"text\":\"〈指示・方針など〉に従う\",\"pos\":\"動\"}\n2. 熟語・派生語・語法（◆ ◇ や ( + … ) の行）\n　・1行目に英語、改行（\\n）して2行目に日本語。\n　・英語全体を答える派生語・熟語は「」を付けない。\n　　例：{\"text\":\"following\\n次の，以下のような\",\"pos\":\"形\"}\n　・見出し語のあとに続く型は ＋ で始める。答えさせたい所（前置詞・Ving など）を「」で囲む。\n　　例：{\"text\":\"+ A + 「as」 B\\nAをBとみなす\",\"pos\":\"動\"}\n　　例：{\"text\":\"+ 「Ving」\\nVしようかと思う\",\"pos\":\"動\"}\n　・見出し語を含む熟語で、一部だけ答えさせたい所（前置詞など）は「」で囲む。\n　　例：{\"text\":\"A be followed 「by」 B\\nAの次にBが続く\",\"pos\":\"\"}\n　・( ) は省略できる語。( ) を外して書く：(be) → be、(as) → as。\n　・本に載っている具体的なフレーズ・例文（provide him with information、continue to grow fast のように、him・information などの具体的な語が入ったもの）は meanings に入れない。それは sub の「フレーズ・…」に書く。\n　・その代わり、フレーズの中の「型」を A・B・V・Ving で書いて meanings に入れ、前置詞・to V・Ving など答えさせたい所を「」で囲む。\n　　例：provide him with information（彼に情報を与える）→ {\"text\":\"+ A 「with」 B\\nAにBを与える\",\"pos\":\"動\"}\n　　例：continue to grow fast（急速に成長し続ける）→ {\"text\":\"+ 「to V」\\nVし続ける\",\"pos\":\"動\"}\n　・「」のない英語の行は、英語全体を答える問題になる。英語全体を答えさせるのは、派生語と、決まった形の短い熟語（as follows など）だけ。\n3. pos はその意味の品詞を1文字で：名 動 形 副 前 接 代 助 など。本の表示（名 形 前接 など）に従う。前接 は \"前\"。熟語などで品詞がなければ \"\"。\n4. 本で小さく載っているあまり使わない意味には \"minor\":true を付ける。\n\n【links：同義語・反意語・関連語】\n・本に載っている同義語（＝ ≒ など）・反意語（⇔ など）・関連語を \"links\":[{\"word\":\"obey\",\"kind\":\"syn\"}] の形で入れる。kind は syn（同義語）・ant（反意語）・rel（関連語）。\n・本に載っていなくても、いっしょに覚えるとよい基本的な同義語・反意語は、1つの見出し語に3個まで足してよい。\n・word には単語そのものだけを書く。辞書の見出しの形（動詞は原形、小文字）にして、意味・品詞・記号・かっこ書き・例文は付けない。熟語は be obedient to のように熟語だけ。\n　良い例：{\"word\":\"obey\",\"kind\":\"syn\"}\n　悪い例：{\"word\":\"obey（〜に従う）\",\"kind\":\"syn\"}　{\"word\":\"obeys\",\"kind\":\"syn\"}\n・その語の意味や使い分けを書きたいときは、links ではなく sub に「同義語・obey 〜に従う」「反意語・lead 〜を導く」のように書く。\n・見出し語そのものは入れない。同じ語を2回入れない。\n・アプリが自動で、この単語帳や私の別の単語帳に見出し語としてある語はジャンプできるリンクに、ない語はジャンプしない関連語にします。\n\n【sub：サブ情報】\n・meanings と links に入らない情報はすべて sub に入れる。\n・★ の注意（★consider to V は×）、多義・語法のメモ、MINIMAL PHRASES の例と訳、例文と訳、同義語・反意語の意味や使い分けを、「注意・…／フレーズ・…／同義語・…」のように短い見出しと「／」区切りで1行にまとめる。\n・meanings に入れたものは sub に重複して書かない。\n\n【注意】\n・写真で読めない所は推測せず省く。つづり・番号は写真どおり。\n・ページに複数の見出し語があれば全部出す。\n・出力はJSONのみ（コードブロックで囲んでも構いません）。\n\n【例】\n{\"words\":[\n{\"num\":1,\"word\":\"follow\",\"meanings\":[{\"text\":\"〜（の後）に続く\",\"pos\":\"動\"},{\"text\":\"〈指示・方針など〉に従う\",\"pos\":\"動\"},{\"text\":\"as follows\\n次のように\",\"pos\":\"\"},{\"text\":\"following\\n次の，以下のような\",\"pos\":\"形\"},{\"text\":\"A be followed 「by」 B\\nAの次にBが続く\",\"pos\":\"\"}],\"links\":[{\"word\":\"obey\",\"kind\":\"syn\"},{\"word\":\"precede\",\"kind\":\"ant\"}],\"sub\":\"フレーズ・follow her advice 彼女の助言に従う／同義語・obey 〈命令・規則〉に従う／反意語・precede 〜に先行する\"},\n{\"num\":2,\"word\":\"consider\",\"meanings\":[{\"text\":\"〜を考慮する\",\"pos\":\"動\"},{\"text\":\"+ 「Ving」\\nVしようかと思う\",\"pos\":\"動\"},{\"text\":\"+ A + 「as」 B\\nAをBとみなす\",\"pos\":\"動\"},{\"text\":\"consideration\\n考慮，思いやり\",\"pos\":\"名\"},{\"text\":\"considerate\\n思いやりのある\",\"pos\":\"形\"},{\"text\":\"considering\\n〜を考慮すると\",\"pos\":\"前\"}],\"sub\":\"注意・consider to V は×／フレーズ・consider the problem seriously 真剣にその問題を考える\"},\n{\"num\":3,\"word\":\"provide\",\"meanings\":[{\"text\":\"〜を供給する，与える\",\"pos\":\"動\"},{\"text\":\"+ A 「with」 B\\nAにBを与える\",\"pos\":\"動\"},{\"text\":\"+ B 「for」 A\\nAにBを与える\",\"pos\":\"動\"},{\"text\":\"provision\\n供給，用意\",\"pos\":\"名\"}],\"links\":[{\"word\":\"supply\",\"kind\":\"syn\"}],\"sub\":\"フレーズ・provide him with information 彼に情報を与える／同義語・supply 〜を供給する\"}\n]}\n\n既存の単語帳に追加するときは、私が指定した番号を守ってください。";try{await navigator.clipboard.writeText(prompt);button.textContent='コピーしました';}catch(e){var fallback=document.createElement('textarea');fallback.className='library-prompt-fallback';fallback.readOnly=true;fallback.value=prompt;button.after(fallback);fallback.select();button.textContent='下の文を選択してコピーしてください';}};
        // 用語・年号モード: years at the start of lines and 「」 terms (term-prompt.js).
        form.querySelector('#libraryCopyTermPrompt').onclick=async function(){var button=this;var prompt=window.TermPrompt?window.TermPrompt.text:'';if(!prompt)return;try{await navigator.clipboard.writeText(prompt);button.textContent='コピーしました';}catch(e){var fallback=document.createElement('textarea');fallback.className='library-prompt-fallback';fallback.readOnly=true;fallback.value=prompt;button.after(fallback);fallback.select();button.textContent='下の文を選択してコピーしてください';}};
        if (book) {
            form.querySelector('#libraryBookName').value = book.name;
            form.querySelector('#libraryBookVisibility').value = book.visibility || 'private';
            form.querySelector('#libraryBookTermMode').checked = book.termMode === true;
        }
        form.onsubmit = async function(event) {
            event.preventDefault();
            var submit = form.querySelector('[type="submit"]');
            if (submit.disabled) return;
            submit.disabled = true;
            try {
                if (userId() !== editorUserId) throw new Error('ユーザーが切り替わりました。単語帳一覧から開き直してください。');
                var name = form.querySelector('#libraryBookName').value.trim();
                if (!name) throw new Error('単語帳の名前を入力してください。');
                var id = bookId || 'personal_' + crypto.randomUUID();
                var master = [];
                var importText=form.querySelector('#libraryBookWords').value.trim();
                if(book){var recovered=window.VocabMaster.resolve(id);if(recovered)master=recovered.master;else if(importText[0]!=='[')throw new Error('単語データを読み込んでから編集してください。');}
                if(book&&importText[0]==='['&&!confirm('バックアップデータで完全に上書きしますか？'))return;
                var beforeImport=JSON.parse(JSON.stringify(master||[]));
                master=window.parseVocabImport(importText,master);
                // Related words that are headwords of the player's other books become links to them (10.154).
                try{if(window.WordRelationsUi)await window.WordRelationsUi.promote(master,id,beforeImport);}catch(e){console.warn('[relations] promote',e);}
                await coverReady.catch(function(){});
                var record = { id: id, name: name, cover: cover || '📔', coverType: cover ? 'image' : 'text', personal: true, visibility: form.querySelector('#libraryBookVisibility').value };
                if (form.querySelector('#libraryBookTermMode').checked) record.termMode = true;
                await publish(record, master, book);
                if (userId() !== editorUserId) throw new Error('ユーザーが切り替わりました。単語帳一覧から開き直してください。');
                if(window.LibraryState&&window.LibraryState.isDeleted('book',id)){if(record.visibility==='public'&&window.fbDeleteDoc)await window.fbDeleteDoc(publicRef(id));throw new Error('この単語帳は削除済みです。');}
                var data = readLibrary();
                var index = data.books.findIndex(function(item) { return item.id === id; });
                if (index < 0) data.books.push(record); else data.books[index] = record;
                localStorage.setItem('core_v4_custom_words_' + userId() + '_' + id, JSON.stringify(master));
                localStorage.setItem('core_v4_cache_' + id, JSON.stringify(master));
                textbooksCacheMap[id] = master;
                // Keep progress and a complete draft together for restart and manual cloud saves.
                var progress = JSON.parse(localStorage.getItem(window.getVocabProgressStorageKey(id)) || '{}');
                if(importText[0]==='['){progress={};master.forEach(function(w){var meanings={};(w.meanings||[]).forEach(function(m){meanings[m.id]={status:m.status||'none',history:m.history||[]};});progress[String(w.num)]={sig:window.buildWordSignature(w),status:w.status||'none',history:w.history||[],note:w.note||'',meanings:meanings};});localStorage.setItem(window.getVocabProgressStorageKey(id),JSON.stringify(progress));localStorage.setItem(window.getVocabProgressStorageKey(id)+'__ts',String(Date.now()));}
                var draft = { master: master, emptyConfirmed:master.length===0, progress: progress, savedAt: new Date().toISOString() };
                localStorage.setItem(window.__manualVocabLocalKey(id), JSON.stringify(draft));
                window.__manualVocabDrafts[id] = draft;
                window.__dirtyManualVocabDrafts = window.__dirtyManualVocabDrafts || {};
                window.__manualVocabDraftRevisions = window.__manualVocabDraftRevisions || {};
                window.__manualVocabDraftRevisions[id] = (window.__manualVocabDraftRevisions[id] || 0) + 1;
                window.__dirtyManualVocabDrafts[id] = window.__manualVocabDraftRevisions[id];
                persist(data);
                close();
            } catch (error) { var submitError = form.querySelector('.library-editor-error'); if (submitError) submitError.textContent = error.message; }
            finally { submit.disabled = false; }
        };
    };
    function bookStorageKeys(id) {
        var progress=window.getVocabProgressStorageKey(id);
        return ['core_v4_custom_words_'+userId()+'_'+id,'core_v4_cache_'+id,'core_v4_user_vocab_book_'+userId()+'_'+id,window.__manualVocabLocalKey(id),progress,progress+'__ts','aiglish_learning_recovery_'+userId()+'_'+id,'core_v4_term_progress_'+userId()+'_'+encodeURIComponent(id)];
    }
    function scrubSave(save,id,kind,owner) {
        if(window.LibraryState)return window.LibraryState.sanitizeSave(save,owner||userId());
        var data=save.data||save, storage=data.localStorage||{}, memory=data.memory||{};
        bookStorageKeys(id).forEach(function(k){delete storage[k];});
        if(storage[key()]){var library=JSON.parse(storage[key()]);library.books=library.books.filter(function(b){return b.id!==id;});if(library.hidden.indexOf(id)<0)library.hidden.push(id);library.savedAt=new Date().toISOString();storage[key()]=JSON.stringify(library);}
        if(memory.vocabBooks)delete memory.vocabBooks[id];
        if(memory.textbooksPool)memory.textbooksPool=memory.textbooksPool.filter(function(b){return b.id!==id;});
        if(memory.vocabBookKey===id||memory.currentTextbook===id){memory.vocabBookKey='';memory.currentTextbook='';memory.vocabList=[];memory.vocabMaster=[];memory.vocabProgress={};}
        if(storage.core_v4_current_textbook_id===id)storage.core_v4_current_textbook_id='';
        return save;
    }
    // A save that never mentions the item has nothing to remove: skip parsing and rewriting it.
    // Any match (even an unrelated substring) falls back to the full scrub.
    function mentions(raw,id){return typeof raw!=='string'||raw.indexOf(JSON.stringify(String(id)).slice(1,-1))!==-1;}
    async function eraseBook(id,book,kind) {
        kind=kind||'book';
        var uid=userId();
        if(window.LibraryState){await window.LibraryState.mark(kind,id,book,uid);window.LibraryState.cleanLocal(uid);await window.LibraryState.waitForWrites(uid);}
        if(window.TextbookFiles)await window.TextbookFiles.remove(uid,kind==='work'?window.TextbookFiles.workKey(id):id);

        var localSaves=[];
        for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.startsWith('save_studio_'+uid+'_')){var localRaw=localStorage.getItem(k);if(mentions(localRaw,id))localSaves.push([k,JSON.stringify(scrubSave(JSON.parse(localRaw),id,kind,uid))]);}}
        if(uid!=='GUEST-000') {
            if(!cloudAvailable()||!window.fbDeleteDoc)throw new Error('完全削除にはクラウド接続が必要です。つながってから、もう一度試してください。');
            var saves=await window.fbGetDocs(window.fbCollection(window.db,'users',uid,'saves'));
            var jobs=[];saves.forEach(function(doc){jobs.push(doc);});
            for(var doc of jobs){
                var meta=doc.data(), raw='', parts=[];
                if(meta.partCount){
                    var snapshot=await window.fbGetDocs(window.fbCollection(window.db,'users',uid,'saves',doc.id,'parts'));
                    snapshot.forEach(function(p){parts.push(p);});
                    for(var n=0;n<meta.partCount;n++){var part=parts.find(function(p){return p.id===(meta.generation?meta.generation+'_p'+n:'p'+n);});if(!part)throw new Error('古いセーブの読み込みに失敗しました。削除を中止しました。');raw+=part.data().d;}
                    if((meta.rawLength!=null&&meta.rawLength!==raw.length)||(meta.checksum&&meta.checksum!==window.__gameSaveChecksum(raw)))throw new Error('古いセーブを検証できません。削除を中止しました。');
                    if(!mentions(raw,id)){raw='';parts=[];continue;}
                    var clean=JSON.stringify(scrubSave(JSON.parse(raw),id,kind,uid));var generation='delete_'+crypto.randomUUID(),chunks=[];
                    for(var offset=0;offset<clean.length;offset+=280000)chunks.push(clean.slice(offset,offset+280000));
                    for(var p=0;p<chunks.length;p++)await window.fbSetDoc(window.fbDoc(window.db,'users',uid,'saves',doc.id,'parts',generation+'_p'+p),{d:chunks[p]},{merge:false});
                    await window.fbSetDoc(window.fbDoc(window.db,'users',uid,'saves',doc.id),Object.assign({},meta,{generation:generation,partCount:chunks.length,rawLength:clean.length,checksum:window.__gameSaveChecksum(clean)}),{merge:false});
                    for(var old of parts)await window.fbDeleteDoc(window.fbDoc(window.db,'users',uid,'saves',doc.id,'parts',old.id));
                }else if(meta.v===6){
                    // Itemized backup: rewrite only the items that mention it and remove the replaced ones
                    // now, so the deletion stays pending (and is retried) until the cloud copy is clean.
                    if(!window.__rewriteCloudSave)throw new Error('セーブを整理できません。削除を中止しました。');
                    await window.__rewriteCloudSave(uid,function(save){return mentions(JSON.stringify(save),id)?scrubSave(save,id,kind,uid):null;});
                }else if(meta.data&&mentions(JSON.stringify(meta),id)){await window.fbSetDoc(window.fbDoc(window.db,'users',uid,'saves',doc.id),scrubSave(meta,id,kind,uid),{merge:false});}
            }
            if(kind==='work'&&window.TextbookFiles){
                var workFileId=encodeURIComponent(window.TextbookFiles.workKey(id));
                var workFileParts=await window.fbGetDocs(window.fbCollection(window.db,'users',uid,'vocabBooks',workFileId,'parts'));
                var workFileRefs=[];workFileParts.forEach(function(part){workFileRefs.push(window.fbDoc(window.db,'users',uid,'vocabBooks',workFileId,'parts',part.id));});
                for(var workFileRef of workFileRefs)await window.fbDeleteDoc(workFileRef);
            }
            if(kind==='book'){
            var cloudId=window.__manualVocabCloudId(id);
            var bookParts=await window.fbGetDocs(window.fbCollection(window.db,'users',uid,'vocabBooks',cloudId,'parts'));
            var refs=[];bookParts.forEach(function(p){refs.push(window.fbDoc(window.db,'users',uid,'vocabBooks',cloudId,'parts',p.id));});
            for(var ref of refs)await window.fbDeleteDoc(ref);
            await window.fbDeleteDoc(window.fbDoc(window.db,'users',uid,'vocabBooks',cloudId));
            await window.fbDeleteDoc(window.fbDoc(window.db,'users',uid,'vocabProgress',id));
            if(book.personal){var publicBookRef=window.fbDoc(window.db,'publicTextbooks',id);var publicBook=await window.fbGetDoc(publicBookRef);if(publicBook.exists()&&publicBook.data().ownerId===uid)await window.fbDeleteDoc(publicBookRef);}
            }else{
                var publicWorkRef=window.fbDoc(window.db,'publicWorkbooks',id);
                if(window.fbGetDoc){var publicWork=await window.fbGetDoc(publicWorkRef);if(publicWork&&publicWork.exists()&&publicWork.data().ownerId===uid)await window.fbDeleteDoc(publicWorkRef);}
                else if(book.visibility==='public')await window.fbDeleteDoc(publicWorkRef);
                // Legacy workbooks were published in a shared array. Remove only this owner's entry atomically.
                if(window.fbRunTransaction){
                    var legacyRef=window.fbDoc(window.db,'public_works','all');
                    await window.fbRunTransaction(window.db,async function(transaction){
                        var legacy=await transaction.get(legacyRef);if(!legacy.exists()||!legacy.data().worksJson)return;
                        var records=JSON.parse(legacy.data().worksJson);if(!Array.isArray(records))throw new Error('従来の公開ワーク一覧を確認できませんでした。');
                        var kept=records.filter(function(record){return !(record.id===id&&record.sharedBy===uid);});
                        if(kept.length!==records.length)transaction.set(legacyRef,{worksJson:JSON.stringify(kept),updatedAt:Date.now()},{merge:true});
                    });
                }
            }

        }
        if(userId()!==uid)throw new Error('ユーザーが切り替わりました。開き直してください。');
        if(window.__pendingGameSaveMemory&&window.__pendingGameSaveMemory.id===uid)scrubSave({memory:window.__pendingGameSaveMemory.data},id,kind,uid);
        localSaves.forEach(function(save){localStorage.setItem(save[0],save[1]);});
        if(kind==='book')bookStorageKeys(id).forEach(function(k){localStorage.removeItem(k);});
        if(kind==='book')[textbooksCacheMap,window.__manualVocabDrafts,window.__dirtyManualVocabDrafts,window.__manualVocabDraftRevisions,window.__dirtyVocabProgress].forEach(function(map){if(map)delete map[id];});
        if(window.LibraryState){window.LibraryState.cleanLocal(uid);await window.LibraryState.complete(kind,id,uid);}
    }

    window.eraseLibraryItem=eraseBook;
    // The startup delay is separate from failure back-off: reconnecting skips back-off, never the delay.
    var retrying=false,retryFailures=0,nextRetryAt=0,startupUntil=Date.now()+60000;
    // If the page ended while pending deletions were being processed (an iOS termination
    // leaves no error), pause automatic processing for 24 hours. The deletions stay recorded.
    var deletionGuardKey='__aiglish_deletion_guard',suppressedUntil=0;
    function readDeletionGuard(){try{return JSON.parse(localStorage.getItem(deletionGuardKey)||'null')||{};}catch(e){return {};}}
    function writeDeletionGuard(value){try{localStorage.setItem(deletionGuardKey,JSON.stringify(value));}catch(e){}}
    (function(){var guard=readDeletionGuard();if(guard.startedAt){suppressedUntil=Date.now()+86400000;writeDeletionGuard({suppressUntil:suppressedUntil});}else suppressedUntil=Number(guard.suppressUntil)||0;})();
    // Each retry re-reads and rewrites every local and cloud save. A deletion that keeps
    // failing must not repeat that every 30 seconds: back off 1, 2, 4 ... up to 60 minutes.
    async function retryPendingDeletions(force){
        if(retrying||!window.LibraryState)return;
        if(Date.now()<suppressedUntil||Date.now()<startupUntil||document.hidden)return;
        if(force!==true&&Date.now()<nextRetryAt)return;
        retrying=true;var guarded=false;
        try{var owner=userId();await window.LibraryState.loadCloud(owner);if(userId()!==owner)return;for(var item of Object.values(window.LibraryState.read(owner))){if(userId()!==owner)return;if(item.pending){if(!guarded){guarded=true;writeDeletionGuard({startedAt:Date.now()});}await eraseBook(item.id,item.metadata,item.kind);}}window.LibraryState.cleanLocal(owner);retryFailures=0;nextRetryAt=0;}
        catch(e){retryFailures++;nextRetryAt=Date.now()+Math.min(3600000,60000*Math.pow(2,retryFailures-1));console.warn('削除の同期は接続後に再試行します',e);}
        finally{retrying=false;if(guarded)writeDeletionGuard({});}
    }
    setInterval(function(){if(window.LibraryState&&Object.values(window.LibraryState.read()).some(function(item){return item.pending;}))retryPendingDeletions();},30000);
    function applyDeletionVisibility(){
        if(!window.LibraryState)return;
        if(currentTextbook&&window.LibraryState.isDeleted('book',currentTextbook)){
            var play=document.getElementById('flashcard-play-screen');if(play&&play.style.display!=='none'&&window.finishFlashcardSession)window.finishFlashcardSession();
            currentTextbook='';vocabList=[];currentUserVocabProgress={};localStorage.setItem('core_v4_current_textbook_id','');window.showVocabLibrarySelection();
        }
        refreshPool();window.renderVocabLibrarySelection();
    }
    window.addEventListener('storage',function(event){if(window.LibraryState&&event.key===window.LibraryState.storageKey(userId()))applyDeletionVisibility();});
    window.addEventListener('online',function(){retryPendingDeletions(true);});
    // Not at launch: startup already loads the active book, background and warm-up.
    window.onAppLoaded(function(){setTimeout(retryPendingDeletions,60000);});
    // A shared word book copied into the user's own: same words, the understanding so far, and
    // editable from then on. The original can leave the list at the same time.
    async function copyBook(bookId, hideOriginal) {
        var owner = userId();
        var book = textbooksPool.find(function(item) { return item.id === bookId; });
        if (!book) throw new Error('単語帳が見つかりません。');
        var source = await window.__getBookMasterWords(bookId);
        if (userId() !== owner) throw new Error('ユーザーが切り替わりました。単語帳一覧から開き直してください。');
        if (!Array.isArray(source) || !source.length) throw new Error('単語を読み込めませんでした。つながってから、もう一度試してください。');
        var master = window.stripVocabProgressFromWords(source).map(function(w) { return Object.assign({}, w); });
        var id = 'personal_' + crypto.randomUUID();
        var record = { id: id, name: (book.name + '（自分用）').slice(0, 80), cover: book.cover || '📔', coverType: book.coverType === 'image' ? 'image' : 'text', personal: true, visibility: 'private', copiedFrom: bookId };
        if (book.termMode) record.termMode = true;
        record.followBase = 1;
        if (book.updatedAt) record.sourceSyncedAt = book.updatedAt;
        await publish(record, master, null);
        if (userId() !== owner) throw new Error('ユーザーが切り替わりました。単語帳一覧から開き直してください。');
        var progress = window.LearningData ? window.LearningData.read(bookId) : {};
        var progressRaw = JSON.stringify(progress || {});
        localStorage.setItem('core_v4_custom_words_' + owner + '_' + id, JSON.stringify(master));
        localStorage.setItem('core_v4_cache_' + id, JSON.stringify(master));
        localStorage.setItem(window.getVocabProgressStorageKey(id), progressRaw);
        if (window.LearningData && window.LearningData.recoveryKey) localStorage.setItem(window.LearningData.recoveryKey(id), progressRaw);
        textbooksCacheMap[id] = master;
        writeCopyBase(owner, id, window.CopyFollow.baseOf(window.stripVocabProgressFromWords(source), null, tidyUnit));
        var draft = { master: master, emptyConfirmed: false, progress: progress || {}, savedAt: new Date().toISOString() };
        localStorage.setItem(window.__manualVocabLocalKey(id), JSON.stringify(draft));
        window.__manualVocabDrafts[id] = draft;
        window.__dirtyManualVocabDrafts = window.__dirtyManualVocabDrafts || {};
        window.__manualVocabDraftRevisions = window.__manualVocabDraftRevisions || {};
        window.__manualVocabDraftRevisions[id] = (window.__manualVocabDraftRevisions[id] || 0) + 1;
        window.__dirtyManualVocabDrafts[id] = window.__manualVocabDraftRevisions[id];
        var data = readLibrary();
        data.books.push(record);
        if (hideOriginal) setHidden(data, bookId, true);
        persist(data);
        return record;
    }
    function openCopyBook(bookId) {
        var book = textbooksPool.find(function(item) { return item.id === bookId; });
        if (!book) return;
        var modal = open('編集', '<p class="library-editor-hint"></p>' +
            '<label class="library-term-mode"><input type="checkbox" id="libraryCopyHide">元の単語帳を一覧から外す<small>あとから「非表示の単語帳」で戻せます。</small></label>' +
            '<p class="library-editor-error" role="alert"></p><div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button><button type="button" id="libraryCopyConfirm" class="library-editor-primary">編集する</button></div>');
        modal.querySelector('.library-editor-hint').textContent = '配信されている「' + book.name + '」を、自分だけの単語帳にして編集します。元の単語帳は変わりません。元が直されると、あなたが直していない単語は自動で入ります。';
        var confirmButton = modal.querySelector('#libraryCopyConfirm');
        confirmButton.onclick = async function() {
            if (confirmButton.disabled) return;
            confirmButton.disabled = true;
            confirmButton.textContent = 'コピー中…';
            try {
                var record = await copyBook(bookId, modal.querySelector('#libraryCopyHide').checked);
                close();
                if (window.showToast) window.showToast('「' + record.name + '」を作りました。単語を自由に編集できます。', 'ok');
                window.selectVocabLibraryBook(record.id);
            } catch (error) {
                modal.querySelector('.library-editor-error').textContent = error.message;
                confirmButton.disabled = false;
                confirmButton.textContent = '編集する';
            }
        };
    }
    window.openCopyLibraryBook = openCopyBook;
    // 編集, the same button for every book. Your own book opens its editor; a distributed book is edited
    // as your own copy (the one you already made, or a new one), which keeps following the original.
    window.editLibraryBook = function(bookId) {
        if (window.isPersonalTextbook(bookId)) { window.openLibraryBookEditor(bookId); return; }
        var data = readLibrary(), made = data.books.find(function(item) { return item.personal && item.copiedFrom === bookId; });
        if (made) {
            close();
            // (10.322) A copy taken off the list earlier was opened out of sight: its name was not found (the header
            // said 共通単語帳) and it could not be seen in the list. It is put back in the list first.
            var wasHidden = data.hidden.indexOf(made.id) >= 0;
            if (wasHidden) { setHidden(data, made.id, false); persist(data); }
            window.showToast?.('「' + made.name + '」を' + (wasHidden ? '一覧に戻して' : '') + '開きました。単語を自由に編集できます。', 'ok');
            window.selectVocabLibraryBook(made.id);
            return;
        }
        openCopyBook(bookId);
    };

    // Admin editing mode: a word book the admin copied for themselves (to change it freely, or to
    // turn on 用語・年号モード) goes back to the distributed book everyone uses. The distributed
    // book's words become the copy's (numbers kept, so everyone's ratings stay on their words),
    // and its 用語・年号モード is set in the shared index, in one transaction. A book of the admin's
    // own that is not a copy can be distributed as a new book (targetId NEW_SHARED); from then on
    // it is linked to it like a copy.
    var NEW_SHARED = '__new__';
    async function pushToShared(copyId, targetId, termMode) {
        if (window.__adminBookEditing !== true || window.isAdmin !== true) throw new Error('管理者ツールで「配信中の単語帳を編集する」にしてから操作してください。');
        if (!window.db || !window.fbRunTransaction || !window.fbDoc) throw new Error('クラウドにつながっていません。');
        var master = currentTextbook === copyId && Array.isArray(vocabList) && vocabList.length ? window.stripVocabProgressFromWords(vocabList) : await window.__getBookMasterWords(copyId);
        if (!Array.isArray(master) || !master.length) throw new Error('反映する単語がありません。');
        var now = new Date().toISOString(), entry = null, created = targetId === NEW_SHARED;
        var own = readLibrary().books.find(function(b) { return b.id === copyId; });
        if (created) {
            if (!own) throw new Error('単語帳が見つかりません。');
            targetId = 'shared_' + crypto.randomUUID();
        }
        await window.fbRunTransaction(window.db, async function(tx) {
            var indexRef = window.fbDoc(window.db, 'shared', 'textbooks_index');
            var snap = await tx.get(indexRef);
            var list = snap.exists() && Array.isArray(snap.data().textbooks) ? snap.data().textbooks.map(function(b) { return Object.assign({}, b); }) : [];
            entry = list.find(function(b) { return b && b.id === targetId; });
            if (!entry && created) {
                entry = { id: targetId, name: String(own.name || '単語帳').replace(/（自分用）$/, '').slice(0, 80), cover: own.cover || '📔', coverType: own.coverType === 'image' ? 'image' : 'text' };
                list.push(entry);
            }
            if (!entry) throw new Error('配信中の単語帳が見つかりません。');
            if (termMode) entry.termMode = true; else delete entry.termMode;
            entry.updatedAt = now;
            tx.set(indexRef, { textbooks: list }, { merge: true });
            tx.set(window.fbDoc(window.db, 'shared', 'vocab_' + targetId), { custom_words: master, emptyConfirmed: false, updatedAt: now }, { merge: true });
        });
        // This device sees the new words and mode at once.
        textbooksCacheMap[targetId] = master;
        try { localStorage.setItem('core_v4_cache_' + targetId, JSON.stringify(master)); } catch (e) {}
        textbooksPool.concat(sharedBooks).forEach(function(b) { if (b.id === targetId) { if (termMode) b.termMode = true; else delete b.termMode; b.updatedAt = now; } });
        try { localStorage.setItem(syncedKey(targetId), String(Date.parse(now))); } catch (e) {}
        if (created) textbooksPool.push(Object.assign({}, entry));
        var mine = readLibrary(), self = mine.books.find(function(b) { return b.id === copyId; });
        // The admin keeps working in their own book; the new distributed one stays out of their list.
        if (created) setHidden(mine, targetId, true);
        if (self) { self.copiedFrom = targetId; self.sourceSyncedAt = now; if (termMode) self.termMode = true; else delete self.termMode; }
        if (self || created) persist(mine);
        return { name: entry.name, count: master.length };
    }
    async function openPushShared(copyId) {
        var copy = readLibrary().books.find(function(b) { return b.id === copyId; });
        if (!copy) return;
        var modal = open('全員に配信・反映', '<p class="library-editor-hint"></p><label for="libraryPushTarget">反映先</label><select id="libraryPushTarget"><option value="">読み込み中…</option></select>' +
            '<label class="library-term-mode"><input type="checkbox" id="libraryPushTermMode">用語・年号モード<small>「」で囲んだ言葉と、行の頭の年号から問題を作ります。</small></label>' +
            '<p class="library-editor-error" role="alert"></p><div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button><button type="button" id="libraryPushConfirm" class="library-editor-primary">全員に反映</button></div>');
        var hint = modal.querySelector('.library-editor-hint');
        var explain = function() {
            hint.textContent = select.value === NEW_SHARED
                ? '「' + copy.name + '」を新しい単語帳として全員に配信します。このあと直した内容も、ここからまた反映できます。'
                : '「' + copy.name + '」の単語で、配信中の単語帳を置き換えます。番号が同じ単語の理解度・メモ・付箋は、使っている人それぞれにそのまま残ります。';
        };
        modal.querySelector('#libraryPushTermMode').checked = copy.termMode === true;
        var select = modal.querySelector('#libraryPushTarget');
        explain();
        select.onchange = explain;
        var confirmButton = modal.querySelector('#libraryPushConfirm'), error = modal.querySelector('.library-editor-error');
        confirmButton.disabled = true;
        try {
            var snap = await window.fbGetDoc(window.fbDoc(window.db, 'shared', 'textbooks_index'));
            var list = snap.exists() && Array.isArray(snap.data().textbooks) ? snap.data().textbooks.filter(function(b) { return b && b.id && !b.personal; }) : [];
            var guess = list.find(function(b) { return b.id === copy.copiedFrom; }) || list.find(function(b) { return (b.name + '（自分用）') === copy.name || b.name === String(copy.name).replace(/（自分用）$/, ''); });
            select.replaceChildren();
            list.forEach(function(b) { var option = document.createElement('option'); option.value = b.id; option.textContent = b.name || b.id; select.append(option); });
            var fresh = document.createElement('option');
            fresh.value = NEW_SHARED;
            fresh.textContent = '＋ 新しく配信する';
            select.append(fresh);
            // A book that is not a copy of a distributed one starts as a new one.
            select.value = guess ? guess.id : NEW_SHARED;
            explain();
            confirmButton.disabled = false;
        } catch (e) { error.textContent = e.message || '配信中の単語帳を読み込めませんでした。'; return; }
        confirmButton.onclick = async function() {
            if (confirmButton.disabled) return;
            confirmButton.disabled = true;
            confirmButton.textContent = '反映しています…';
            error.textContent = '';
            try {
                var result = await pushToShared(copyId, select.value, modal.querySelector('#libraryPushTermMode').checked);
                close();
                window.showToast?.('「' + result.name + '」に' + result.count + '語を反映しました。', 'ok');
                window.renderVocabLibrarySelection?.();
            } catch (e) {
                error.textContent = e.message;
                confirmButton.disabled = false;
                confirmButton.textContent = '全員に反映';
            }
        };
    }
    // Admin editing mode: 用語・年号モード on a distributed book itself (everyone's app reads it from
    // the shared index), stamped as changed so copies of it follow too.
    async function setSharedTermMode(bookId, on) {
        if (window.__adminBookEditing !== true || window.isAdmin !== true) throw new Error('管理者ツールで「配信中の単語帳を編集する」にしてから操作してください。');
        if (!window.db || !window.fbRunTransaction || !window.fbDoc) throw new Error('クラウドにつながっていません。');
        var now = new Date().toISOString();
        await window.fbRunTransaction(window.db, async function(tx) {
            var ref = window.fbDoc(window.db, 'shared', 'textbooks_index'), snap = await tx.get(ref);
            var list = snap.exists() && Array.isArray(snap.data().textbooks) ? snap.data().textbooks.map(function(b) { return Object.assign({}, b); }) : [];
            var entry = list.find(function(b) { return b && b.id === bookId; });
            if (!entry) throw new Error('配信中の単語帳が見つかりません。');
            if (on) entry.termMode = true; else delete entry.termMode;
            entry.updatedAt = now;
            tx.set(ref, { textbooks: list }, { merge: true });
        });
        textbooksPool.concat(sharedBooks).forEach(function(b) { if (b.id === bookId) { if (on) b.termMode = true; else delete b.termMode; b.updatedAt = now; } });
        try { localStorage.setItem(syncedKey(bookId), String(Date.parse(now))); } catch (e) {}
    }
    window.LibraryPushShared = Object.freeze({ open: openPushShared, push: pushToShared, termMode: setSharedTermMode });

    window.openLibraryBookActions = function(bookId) {
        var actionUserId = userId();
        var book = textbooksPool.find(function(item) { return item.id === bookId; }) || readLibrary().books.find(function(item) { return item.id === bookId; });
        if (!book) return;
        var own = window.isPersonalTextbook(bookId);
        var modal = open(book.name, '<div class="library-editor-actions library-editor-actions-stack">' +
            '<button type="button" id="libraryEditBook">編集</button>' +
            (own && window.__adminBookEditing === true && window.isAdmin === true ? '<button type="button" id="libraryPushShared">全員に配信・反映</button>' : '') +
            (!own && window.__adminBookEditing === true && window.isAdmin === true ? '<button type="button" id="librarySharedTermMode">' + (book.termMode === true ? '用語・年号モードをオフにする' : '用語・年号モードにする') + '</button>' : '') +
            (readLibrary().hidden.indexOf(bookId) >= 0 ? '<button type="button" id="libraryRestoreBook">一覧に戻す</button>' : '') +
            (!own ? '<button type="button" id="libraryResetShared">配信元の内容に戻す</button>' : '') +
            '<button type="button" id="libraryRemoveBook" class="library-editor-danger">' + '自分の一覧から外す' + '</button>' + '<button type="button" id="libraryEraseBook" class="library-editor-danger">' + '単語帳を完全削除' + '</button>' + '<button type="button" data-library-close>閉じる</button></div>');
        modal.querySelector('#libraryEditBook').onclick = function() { window.editLibraryBook(bookId); };
        // (10.332) The words of this distributed book again from the distribution (○✕, notes and sticky notes stay).
        var resetShared = modal.querySelector('#libraryResetShared');
        if (resetShared) resetShared.onclick = async function() {
            if (!confirm('「' + book.name + '」の単語を、配信されている内容に戻しますか？\n○✕・メモ・付箋はそのまま残ります。')) return;
            resetShared.disabled = true;
            try {
                var done = await repairSharedBook(bookId, true);
                if (!done) throw new Error('配信元を読み込めませんでした。つながってから、もう一度試してください。');
                close();
                if (currentTextbook === bookId) await window.selectVocabLibraryBook(bookId);
                window.showToast?.('「' + book.name + '」を配信されている内容に戻しました。', 'ok');
            } catch (error) { resetShared.disabled = false; alert(error.message); }
        };
        var push = modal.querySelector('#libraryPushShared');
        if (push) push.onclick = function() { openPushShared(bookId); };
        var termSwitch = modal.querySelector('#librarySharedTermMode');
        if (termSwitch) termSwitch.onclick = async function() {
            var on = book.termMode !== true;
            termSwitch.disabled = true;
            try {
                await setSharedTermMode(bookId, on);
                close();
                window.showToast?.('「' + book.name + '」を' + (on ? '用語・年号モードにしました。「」で囲んだ言葉と行の頭の年号から問題を作ります。' : '通常の単語帳に戻しました。'), 'ok');
                if (currentTextbook === bookId) window.renderVocabList?.();
            } catch (error) { termSwitch.disabled = false; alert(error.message); }
        };
        var restore = modal.querySelector('#libraryRestoreBook');
        if (restore) restore.onclick = function() { var data = readLibrary(); setHidden(data,bookId,false); persist(data); close(); };
        function removeBook(permanent) {
            var confirmDialog = open('「' + book.name + '」を' + (permanent ? '完全削除しますか？' : '一覧から外しますか？'),
                '<p class="library-editor-hint">' + (permanent ? (own ? '単語・理解度・保存済みセーブ内のデータと公開一覧から削除します。元に戻せません。他の人が追加したコピーは残ります。' : 'この端末と自分のクラウドにある単語帳・学習データを削除します。他の人と配信用の原本は残ります。') : '一覧から非表示にします。単語と学習データは残ります。') + '</p><p class="library-editor-error" role="alert"></p><div class="library-editor-actions"><button type="button" data-library-close>キャンセル</button><button type="button" id="libraryConfirmRemove" class="library-editor-danger">' + (permanent ? '完全削除する' : '一覧から外す') + '</button></div>');
            confirmDialog.querySelector('#libraryConfirmRemove').onclick = async function() {
                var remove = confirmDialog.querySelector('#libraryConfirmRemove');
                if (remove.disabled) return;
                remove.disabled = true;
                var removeLabel = remove.textContent;
                remove.textContent = permanent ? '削除中…' : '変更中…';
                try {
                    if (userId() !== actionUserId) throw new Error('ユーザーが切り替わりました。単語帳一覧から開き直してください。');
                    if (permanent) await eraseBook(bookId,Object.assign({},book,{personal:own}));
                    if (userId() !== actionUserId) throw new Error('ユーザーが切り替わりました。単語帳一覧から開き直してください。');
                    var data = readLibrary();
                    if(permanent)data.books = data.books.filter(function(item) { return item.id !== bookId; });
                    setHidden(data,bookId,true);
                    persist(data);
                    if (currentTextbook === bookId) {
                        currentTextbook = ''; vocabList = []; currentUserVocabProgress = {};
                        localStorage.setItem('core_v4_current_textbook_id', '');
                    }
                    window.showVocabLibrarySelection(); close();
                } catch (error) { confirmDialog.querySelector('.library-editor-error').textContent = error.message;if(window.LibraryState&&window.LibraryState.isDeleted('book',bookId)){refreshPool();window.renderVocabLibrarySelection();} }
                finally { remove.disabled = false; remove.textContent = removeLabel; }
            };
        }
        modal.querySelector('#libraryRemoveBook').onclick=function(){removeBook(false);};
        modal.querySelector('#libraryEraseBook').onclick=function(){removeBook(true);};
    };
    window.openHiddenTextbookList = function() {
        var data = readLibrary();
        var modal = open('非表示の単語帳', '<div id="libraryHiddenBooks"></div><div class="library-editor-actions"><button type="button" data-library-close>閉じる</button></div>');
        var list = modal.querySelector('#libraryHiddenBooks');
        data.books.filter(function(book) { return data.hidden.indexOf(book.id) >= 0; }).forEach(function(book) {
            var row = document.createElement('div'); row.className = 'library-catalog-item';
            var name = document.createElement('div'); name.textContent = book.name;
            var manage = document.createElement('button'); manage.type = 'button'; manage.textContent = '管理';
            manage.onclick = function() { window.openLibraryBookActions(book.id); };
            row.append(name, manage); list.append(row);
        });
        // Distributed books taken off the list (for example when copied for oneself) come back here.
        sharedBooks.filter(function(book) { return data.hidden.indexOf(book.id) >= 0; }).forEach(function(book) {
            var row = document.createElement('div'); row.className = 'library-catalog-item';
            var name = document.createElement('div'); name.textContent = book.name;
            var tag = document.createElement('small'); tag.textContent = '配信中'; name.append(' ', tag);
            var restore = document.createElement('button'); restore.type = 'button'; restore.textContent = '一覧に戻す';
            restore.onclick = function() { var latest = readLibrary(); setHidden(latest, book.id, false); persist(latest); row.remove(); if (!list.children.length) list.textContent = '非表示の単語帳はありません。'; window.showToast?.('「' + book.name + '」を一覧に戻しました。', 'ok'); };
            row.append(name, restore); list.append(row);
        });
        if (!list.children.length) list.textContent = '非表示の単語帳はありません。';
    };
    window.openPublicTextbookCatalog = async function() {
        var catalog = open('みんなの単語帳', '<p class="library-editor-hint">公開された単語帳を、自分用に追加できます。</p><div id="libraryCatalog" aria-live="polite">読み込み中…</div><div class="library-editor-actions"><button type="button" data-library-close>閉じる</button></div>');
        var list = catalog.querySelector('#libraryCatalog');
        try {
            if (!cloudAvailable()) throw new Error('一覧に接続できません。つながってから、もう一度試してください。');
            var result = await window.fbGetDocs(window.fbCollection(window.db, 'publicTextbooks'));
            if (!catalog.isConnected) return;
            list.replaceChildren();
            result.forEach(function(doc) {
                var data = doc.data();
                if (!data || typeof data.name !== 'string' || typeof data.masterJson !== 'string') return;
                var master;
                try { master = JSON.parse(data.masterJson); } catch (e) { return; }
                if (!Array.isArray(master) || !master.every(function(word) { return word && Number.isInteger(Number(word.num)) && Number(word.num) > 0 && typeof word.word === 'string' && typeof word.meaning === 'string'; })) return;
                var row = document.createElement('div'); row.className = 'library-catalog-item';
                var details = document.createElement('div');
                var title = document.createElement('strong'); title.textContent = data.name;
                var count = document.createElement('small'); count.textContent = master.length + '語' + (data.ownerId === userId() ? ' ・ 自分が公開' : '');
                details.append(title, count);
                var add = document.createElement('button'); add.type = 'button'; add.textContent = '自分用に追加';
                add.onclick = function() {
                    try {
                        var id = 'personal_' + crypto.randomUUID();
                        // A copy numbers words in the order they are shown and keeps their units.
                        var ordered = window.VocabOrder ? window.VocabOrder.sort(master) : master;
                        // Links point at word numbers, which the copy renumbers.
                        var renumbered = new Map(ordered.map(function(word, index) { return [String(word.num), index + 1]; }));
                        var clean = ordered.map(function(word, index) {
                            return {num:index+1,...(window.VocabOrder&&window.VocabOrder.cleanUnit(word.unit)?{unit:window.VocabOrder.cleanUnit(word.unit)}:{}),...(word.importance>=1&&word.importance<=5?{importance:word.importance}:{}),word:word.word,meaning:word.meaning,sub:typeof word.sub==='string'?word.sub:'',meanings:(Array.isArray(word.meanings)&&word.meanings.length?word.meanings:[{text:word.meaning}]).map(function(meaning, i){return {id:(index+1)+'-'+i,text:String(meaning.text||''),partOfSpeech:String(meaning.partOfSpeech||meaning.pos||word.partOfSpeech||word.pos||''),...(meaning.minor===true?{minor:true}:{}),...(meaning.blankOnly===true?{blankOnly:true}:{})};}),...(Array.isArray(word.links)&&word.links.some(function(l){return !l.book&&renumbered.has(String(l.num));})?{links:word.links.filter(function(l){return !l.book&&renumbered.has(String(l.num));}).map(function(l){return {num:String(renumbered.get(String(l.num))),kind:l.kind};})}:{}),...(Array.isArray(word.related)&&word.related.length?{related:word.related.slice(0,20)}:{})};
                        });
                        writeCopyBase(userId(), id, window.CopyFollow.baseOf(ordered, function(word, index) { return index + 1; }, tidyUnit));
                        var draft = {master:clean,progress:{},savedAt:new Date().toISOString()};
                        localStorage.setItem('core_v4_custom_words_' + userId() + '_' + id, JSON.stringify(clean));
                        localStorage.setItem('core_v4_cache_' + id, JSON.stringify(clean));
                        localStorage.setItem(window.__manualVocabLocalKey(id), JSON.stringify(draft));
                        textbooksCacheMap[id] = clean; window.__manualVocabDrafts[id] = draft;
                        var ownLibrary = readLibrary();
                        ownLibrary.books.push({id:id,copiedFromPublic:doc.id,followBase:1,sourceSyncedAt:data.updatedAt||'',name:data.name,cover:data.coverType==='image'&&/^data:image\/(jpeg|png|webp);base64,/.test(data.cover||'')?data.cover:'📘',coverType:data.coverType==='image'&&/^data:image\/(jpeg|png|webp);base64,/.test(data.cover||'')?'image':'text',personal:true,visibility:'private'});
                        window.__dirtyManualVocabDrafts=window.__dirtyManualVocabDrafts||{};window.__dirtyManualVocabDrafts[id]=draft.savedAt;persist(ownLibrary); add.textContent = '追加済み'; add.disabled = true;
                    } catch (error) { list.textContent = '追加できませんでした。' + error.message; }
                };
                row.append(details, add); list.appendChild(row);
            });
            if (!list.children.length) list.textContent = '公開された単語帳はまだありません。';
        } catch (error) { list.textContent = error.message; }
    };
    // A copy made from a public word book ("自分用に追加") follows the public one the same way: its
    // owner's changes reach the copy, the player's own changes stay. The public book is looked at
    // once every few hours at most (one read for each copy).
    var CHECK_EVERY = 30 * 60e3;
    async function followPublicCopies() {
        var owner = userId();
        if (owner === 'GUEST-000' || !window.db || !window.fbGetDoc || !window.CopyFollow) return;
        var data = readLibrary(), reopen = false, upd = {};
        for (var i = 0; i < data.books.length; i++) {
            var copy = data.books[i];
            if (!copy.personal || !copy.copiedFromPublic) continue;
            var stamp = 'aiglish_copy_checked_' + owner + '_' + copy.id;
            if (Date.now() - (Number(localStorage.getItem(stamp)) || 0) < CHECK_EVERY) continue;
            // The open book is not changed under the player's hands in a game; it waits for the next check.
            var open = currentTextbook === copy.id;
            if (open && document.body.classList.contains('in-game-active')) continue;
            try {
                var snap = await window.fbGetDoc(publicRef(copy.copiedFromPublic));
                if (userId() !== owner) return;
                try { localStorage.setItem(stamp, String(Date.now())); } catch (e) {}
                if (!snap.exists()) continue;
                var pub = snap.data() || {}, at = Date.parse(pub.updatedAt || '') || 0;
                if (!at || at <= (Date.parse(copy.sourceSyncedAt || '') || 0)) continue;
                var theirs = null;
                try { theirs = JSON.parse(pub.masterJson); } catch (e) {}
                if (!Array.isArray(theirs) || !theirs.every(function(word) { return word && Number.isInteger(Number(word.num)) && Number(word.num) > 0 && typeof word.word === 'string' && typeof word.meaning === 'string'; })) continue;
                var base = readCopyBase(owner, copy.id);
                if (open && typeof window.__captureManualVocabDraft === 'function') window.__captureManualVocabDraft();
                var mine = copyMaster(copy.id);
                // Without the base (it has not reached this device) there is nothing to compare with: nothing is changed.
                if (!base || !mine) continue;
                // Links point at the copy's numbers, which a new word only has once the merge has given them out:
                // they are put on after it, from what each made word's original linked to.
                var made = {};
                var merged = window.CopyFollow.merge({
                    base: base, theirs: window.stripVocabProgressFromWords(theirs), mine: mine, identity: false, cleanUnit: tidyUnit,
                    makeWord: function(word, num, old) {
                        var n = Number(num), unit = tidyUnit(word.unit);
                        made[String(n)] = { links: Array.isArray(word.links) ? word.links : [], related: Array.isArray(word.related) ? word.related : [], own: !!(old && old.links), ownRelated: !!(old && old.related) };
                        return keepOwn(Object.assign({ num: n }, unit ? { unit: unit } : {}, word.importance >= 1 && word.importance <= 5 ? { importance: word.importance } : {}, {
                            word: word.word, meaning: word.meaning, sub: typeof word.sub === 'string' ? word.sub : '',
                            // Same shape as a distributed book: the word's own 品詞 is kept beside the ones of its meanings.
                            ...(word.partOfSpeech || word.pos ? { partOfSpeech: String(word.partOfSpeech || word.pos) } : {}),
                            meanings: (Array.isArray(word.meanings) && word.meanings.length ? word.meanings : [{ text: word.meaning }]).map(function(meaning, index) {
                                return Object.assign({ id: n + '-' + index, text: String(meaning.text || ''), partOfSpeech: String(meaning.partOfSpeech || meaning.pos || word.partOfSpeech || word.pos || '') }, meaning.minor === true ? { minor: true } : {}, meaning.blankOnly === true ? { blankOnly: true } : {});
                            })
                        }), old);
                    }
                });
                merged.words.forEach(function(word) {
                    var info = made[String(word.num)];
                    // Related words (not in any book) follow the original's word as its content does.
                    if (info) { if (info.related.length) word.related = info.related.slice(0, 20); else delete word.related; }
                    if (!info || info.own) return;
                    var links = info.links.filter(function(l) { return l.book || merged.base.map[String(l.num)] !== undefined; }).map(function(l) { return l.book ? Object.assign({}, l) : { num: String(merged.base.map[String(l.num)]), kind: l.kind }; });
                    if (links.length) word.links = links; else delete word.links;
                });
                // The words first: if they cannot be stored, the base stays and the next check tries again.
                if (merged.changed) { setCopyMaster(copy.id, merged.words); if (open) reopen = true; }
                writeCopyBase(owner, copy.id, merged.base);
                upd[copy.id] = { sourceSyncedAt: pub.updatedAt };
            } catch (error) { console.warn('公開された単語帳の変更を次回に再試行します', error); }
        }
        applyCatalogNotes(owner, upd);
        if (reopen && !document.body.classList.contains('in-game-active') && typeof window.loadCurrentTextbookData === 'function') {
            await window.loadCurrentTextbookData();
            window.renderVocabList?.();
        }
    }
    // One check at a time (the start-up check and any other never run side by side on the same copies).
    var publicQueue = Promise.resolve();
    function followPublicInTurn() {
        publicQueue = publicQueue.then(followPublicCopies, followPublicCopies);
        return publicQueue;
    }
    window.__followPublicCopies = followPublicInTurn;
    window.onAppLoaded(function() { setTimeout(function() { followPublicInTurn().catch(function(error) { console.warn('公開された単語帳の変更を次回に反映します', error); }); }, 8000); });
    // The creator's changes reach everybody who has the app open: the shared index (one read) and the
    // public originals of copies are looked at again every few minutes, when the app comes back to the
    // front, and when the connection returns. Nothing is read while hidden, offline, in a game, as a
    // guest, or while the cloud quota is paused.
    var AUTO_EVERY = 10 * 60e3, lastAuto = Date.now();
    function autoRefresh(afterGap) {
        var owner = userId();
        if (document.hidden || owner === 'GUEST-000' || !window.db || navigator.onLine === false) return false;
        if (window.FirestoreReadGuard && typeof window.FirestoreReadGuard.paused === 'function' && window.FirestoreReadGuard.paused()) return false;
        if (document.body && document.body.classList.contains('in-game-active')) return false;
        if (Date.now() - lastAuto < (afterGap ? 60e3 : AUTO_EVERY)) return false;
        lastAuto = Date.now();
        if (typeof window.syncTextbooksIndexFromFirestore === 'function') Promise.resolve(window.syncTextbooksIndexFromFirestore()).catch(function(error) { console.warn('配信中の単語帳の確認を次回に回します', error); });
        followPublicInTurn().catch(function(error) { console.warn('公開された単語帳の確認を次回に回します', error); });
        return true;
    }
    window.__autoRefreshBooks = autoRefresh;
    setInterval(function() { autoRefresh(false); }, 60e3);
    document.addEventListener('visibilitychange', function() { if (!document.hidden) autoRefresh(true); });
    window.addEventListener('online', function() { autoRefresh(true); });
    var render = window.renderVocabLibrarySelection;
    window.renderVocabLibrarySelection = function() { refreshPool(); var hidden = document.getElementById('libraryHiddenBooksButton'); if(hidden){var data=readLibrary();hidden.hidden=!data.books.concat(sharedBooks).some(function(book){return data.hidden.indexOf(book.id)>=0;});} return render.apply(this, arguments); };
    window.onAppLoaded(function() { refreshPool(); window.renderVocabLibrarySelection(); });
    window.renderVocabLibrarySelection();
})();
