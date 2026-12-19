// Learning data backup, restoration and durable save UI. Extracted from the retired battle module.
(function applySaveSystemPatch() {
"use strict";
if (window.__saveSystemApplied) return;
window.__saveSystemApplied = true;

var SAVE_INTERVAL = 3 * 60 * 1000;
var SLOTS = ['slot1', 'slot2', 'auto'];
var SLOT_NAMES = { slot1: 'セーブ1', slot2: 'セーブ2', auto: 'オートセーブ' };

/* ---------- ヘルパー ---------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function uid() {
  return (typeof myId !== 'undefined' && myId && myId !== 'GUEST-000') ? myId : null;
}
function nowDisplay() {
  var d = new Date();
  function p(n) { return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function saveKey(slot) {
  return 'save_studio_' + uid() + '_' + slot;
}
function toast(msg) {
  try { if (window.showToast) { window.showToast(msg, 'ok'); return; } } catch (e) {}
  try { console.log(msg); } catch (e) {}
}

/* ---------- 全データ収集 ---------- */
// クラウド自動保存は行わないが、教材を切り替える前の変更はメモリ上の下書きとして保持する。
// これが無いと、手動セーブ前に別の教材へ移動した時点で直前の単語帳編集が失われる。
window.__manualVocabDrafts = window.__manualVocabDrafts || {};
window.__manualVocabCloudId = function(bookKey){ return encodeURIComponent(String(bookKey||'default')); };
window.__manualVocabLocalKey = function(bookKey){
  var id=(typeof myId!=='undefined'&&myId)?myId:'GUEST-000';
  return 'core_v4_vocab_draft_'+id+'_'+encodeURIComponent(String(bookKey||'default'));
};
window.__vocabSavedAtMs = function(value){
  if(typeof value==='number')return isFinite(value)?value:0;
  return Date.parse(value||'')||0;
};
// 教材の下書きと理解度キャッシュのうち、新しい方を必ず採用する。
// タスクキル直前は理解度キャッシュだけが一瞬先に更新されることがあるため、
// 下書きだけを復元すると最後の操作が巻き戻ってしまう。
window.__mergeNewestLocalVocabProgress = function(bookKey,draft){
  if(!draft||typeof draft!=='object')return draft;
  // Masters are read-only here; merging ratings must not serialize the whole book.
  if(window.LearningData){draft=Object.assign({},draft);draft.progress=window.LearningData.restore(bookKey,draft.progress||{});return draft;}
  try{
    var progressKey=window.getVocabProgressStorageKey(bookKey);
    var progressMs=parseInt(localStorage.getItem(progressKey+'__ts')||'0')||0;
    var draftMs=window.__vocabSavedAtMs(draft.savedAt);
    var raw=localStorage.getItem(progressKey);
    if(raw&&progressMs>=draftMs){
      var progress=JSON.parse(raw);
      if(progress&&typeof progress==='object'){
        draft=Object.assign({},draft);
        draft.progress=progress;
        draft.savedAt=new Date(progressMs||Date.now()).toISOString();
      }
    }
  }catch(e){}
  return draft;
};
window.__manualVocabChunkSize = 180000;
window.__gameSaveChecksum = window.__gameSaveChecksum || function(text){
  var hash=2166136261;
  text=String(text||'');
  for(var i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return (hash>>>0).toString(16);
};
window.__applyManualVocabDraft = function(bookKey,draft){
  if(!draft||!Array.isArray(draft.master)||(!draft.master.length&&draft.emptyConfirmed!==true))return false;
  vocabList=(typeof window.migrateVocabData==='function')?window.migrateVocabData(draft.master.map(function(word){return Object.assign({},word);})):JSON.parse(JSON.stringify(draft.master));
  window.markVocabListBook&&window.markVocabListBook(vocabList,bookKey||'default');
  if(draft.progress){
    currentUserVocabProgress=JSON.parse(JSON.stringify(draft.progress));
    if(typeof window.applyUserProgressToVocabList==='function')window.applyUserProgressToVocabList();
  }
  window.__manualVocabDrafts[bookKey]=Object.assign({},draft);
  if(typeof window.renderVocabList==='function')window.renderVocabList();
  return true;
};
window.__captureManualVocabDraft = function() {
  try {
    var bookKey=(typeof currentTextbook!=='undefined'&&currentTextbook)?currentTextbook:'default';
    if(!currentTextbook&&vocabList.length===0)return;
    // (10.331) The words in memory are another book's (a switch not finished, a restore): never saved under this one.
    if(window.vocabListIsOtherBook&&window.vocabListIsOtherBook(bookKey))return;
    if(window.LearningData&&!window.LearningData.canSave(bookKey))return;
    if(window.LibraryState&&window.LibraryState.isDeleted('book',bookKey))return;
    if(window.VocabMaster&&!window.VocabMaster.canCapture(bookKey,vocabList))return;
    var master=(typeof window.stripVocabProgressFromWords==='function')
      ? window.stripVocabProgressFromWords(vocabList)
      : JSON.parse(JSON.stringify(vocabList||[]));
    var progress=(typeof window.extractUserProgressFromVocabList==='function')
      ? window.extractUserProgressFromVocabList()
      : {};
    // The displayed list can lag behind a completed rating or cloud response.
    // Capture the canonical ratings, retaining words not currently rendered.
    var canonical=JSON.parse(localStorage.getItem(window.getVocabProgressStorageKey(bookKey))||'{}');
    progress=Object.assign({},progress,canonical);
    var savedAt=new Date().toISOString();
    var draft={
      master:master,
      emptyConfirmed:master.length===0&&!!window.VocabMaster&&window.VocabMaster.canCapture(bookKey,master),
      progress:progress,
      savedAt:savedAt
    };
    window.__manualVocabDrafts[bookKey]=draft;
    // メモリだけではブラウザを閉じると消える。変更した瞬間に教材単位の完全な
    // スナップショットを端末へ同期保存し、クラウド通信の成否とは切り離す。
    localStorage.setItem(window.__manualVocabLocalKey(bookKey),JSON.stringify(draft));
    window.__manualVocabDraftRevisions=window.__manualVocabDraftRevisions||{};
    window.__manualVocabDraftRevisions[bookKey]=(window.__manualVocabDraftRevisions[bookKey]||0)+1;
    window.__dirtyManualVocabDrafts=window.__dirtyManualVocabDrafts||{};
    window.__dirtyManualVocabDrafts[bookKey]=window.__manualVocabDraftRevisions[bookKey];
    return draft;
  } catch(e) { console.warn('[save] vocab draft capture failed',e); }
};

// Commit small groups of immutable generation parts, sharing account checks.
// Metadata is still published only after every part has committed.
window.__writeSaveParts=async function(entries) {
  if(window.fbSetDocsProtected)return window.fbSetDocsProtected(entries);
  for(var entry of entries)await window.fbSetDoc(entry[0],entry[1],entry[2]);
};

// 単語帳を閉じる時だけ、変更された教材をクラウドへ確定する。
// 保存完了メタデータは全パーツ送信後に更新するため、途中送信を復元しない。
window.flushManualVocabDraft = async function(bookKey){
  var owner=myId;
  if(window.LearningData&&!window.LearningData.canSave(bookKey))return false;
  var dirty=window.__dirtyManualVocabDrafts&&window.__dirtyManualVocabDrafts[bookKey];
  var draft=window.__manualVocabDrafts&&window.__manualVocabDrafts[bookKey];
  if(!dirty||!draft)return false;
  if(!Array.isArray(draft.master)||(!draft.master.length&&draft.emptyConfirmed!==true))return false;
  if(typeof myId==='undefined'||!myId||myId==='GUEST-000'||!window.db||!window.fbSetDoc||!window.fbGetDoc||!window.fbDoc)return false;
  try {
  var cloudDraft=window.TextbookFiles?await window.TextbookFiles.packDraft(bookKey,draft,owner):draft;
  var raw=JSON.stringify(cloudDraft);
  var generation=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8);
  var parts=[];
  for(var i=0;i<raw.length;i+=window.__manualVocabChunkSize)parts.push(raw.slice(i,i+window.__manualVocabChunkSize));
  if(!parts.length)parts=[''];
    var cloudId=window.__manualVocabCloudId(bookKey);
    await window.__writeSaveParts(parts.map(function(part,pi){return [window.fbDoc(window.db,'users',owner,'vocabBooks',cloudId,'parts',generation+'_p'+pi),{d:part},{merge:false}];}));
    var meta={bookKey:bookKey,partCount:parts.length,generation:generation,rawLength:raw.length,checksum:window.__gameSaveChecksum(raw),updatedAt:draft.savedAt||new Date().toISOString()};
    var ref=window.fbDoc(window.db,'users',owner,'vocabBooks',cloudId);
    await window.fbSetDoc(ref,meta,{merge:false});
    var verify=await window.fbGetDoc(ref);
    if(!verify||!verify.exists()||!verify.data()||verify.data().generation!==generation)throw new Error('単語帳保存の完了確認に失敗しました');
    if(!window.LearningData||window.LearningData.hasAnswers(draft.progress))await window.fbSetDoc(window.fbDoc(window.db,'users',owner,'vocabProgress',bookKey),{wordsJson:JSON.stringify(draft.progress||{}),updatedAt:meta.updatedAt},{merge:false});
    if(myId!==owner)return false;
    if(window.__dirtyManualVocabDrafts[bookKey]===dirty)delete window.__dirtyManualVocabDrafts[bookKey];
    return true;
  }catch(error){console.error('単語帳の変更保存に失敗しました:',error);return false;}
};
var __flushDraftWithDeletionTracking=window.flushManualVocabDraft;
window.flushManualVocabDraft=function(bookKey){
  if(window.LibraryState&&window.LibraryState.isDeleted('book',bookKey))return Promise.resolve(false);
  var id=myId;return window.LibraryState?window.LibraryState.track(id,function(){return __flushDraftWithDeletionTracking(bookKey);}):__flushDraftWithDeletionTracking(bookKey);
};
// 手動セーブ前に教材を行き来しても、共有キャッシュではなく編集中の下書きを表示する。
if(!window.__manualDraftBookLoaderApplied&&typeof window.loadCurrentTextbookData==='function'){
  window.__manualDraftBookLoaderApplied=true;
  var __loadBookBeforeManualDraft=window.loadCurrentTextbookData;
  window.loadCurrentTextbookData=async function(){
    var bookKey=(typeof currentTextbook!=='undefined'&&currentTextbook)?currentTextbook:'default';
    var requestUserId=myId;
    var requestSequence=window.__manualDraftLoadSequence=(window.__manualDraftLoadSequence||0)+1;
    if(window.LibraryState&&window.LibraryState.isDeleted('book',bookKey,requestUserId))return;
    function isCurrentRequest(){
      return window.__manualDraftLoadSequence===requestSequence&&myId===requestUserId&&(currentTextbook||'default')===bookKey&&!(window.LibraryState&&window.LibraryState.isDeleted('book',bookKey,requestUserId));
    }
    function latestDraft(fallback){
      var latest=window.__manualVocabDrafts&&window.__manualVocabDrafts[bookKey];
      try{
        var stored=JSON.parse(localStorage.getItem(window.__manualVocabLocalKey(bookKey))||'null');
        if(stored&&Array.isArray(stored.master)&&(!latest||window.__vocabSavedAtMs(stored.savedAt)>window.__vocabSavedAtMs(latest.savedAt)))latest=stored;
      }catch(e){}
      if(!latest||window.__vocabSavedAtMs(fallback&&fallback.savedAt)>window.__vocabSavedAtMs(latest.savedAt))latest=fallback;
      latest=window.VocabMaster.resolve(bookKey,latest);
      return window.__mergeNewestLocalVocabProgress(bookKey,latest);
    }
    var draft=window.__manualVocabDrafts&&window.__manualVocabDrafts[bookKey];
    if(!draft){
      try{draft=JSON.parse(localStorage.getItem(window.__manualVocabLocalKey(bookKey))||'null');}catch(e){draft=null;}
      if(draft&&Array.isArray(draft.master))window.__manualVocabDrafts[bookKey]=Object.assign({},draft);
    }
    if(window.TextbookFiles){
      if(!draft)draft=await window.TextbookFiles.restoreBook(bookKey,requestUserId);
      else if(draft.masterRef&&!Array.isArray(draft.master))draft=await window.TextbookFiles.hydrate(bookKey,draft,requestUserId);
      if(!isCurrentRequest())return;
    }
    draft=window.VocabMaster.resolve(bookKey,draft);
    draft=window.__mergeNewestLocalVocabProgress(bookKey,draft);
    if(draft&&Array.isArray(draft.master))window.__manualVocabDrafts[bookKey]=Object.assign({},draft);
    // 同じ端末では、手動セーブ時に確定済みのローカル教材を最優先する。
    // Firebaseを待たずに初回画面を表示できる。
    if(!draft){
      try{
        var localMaster=JSON.parse(localStorage.getItem('core_v4_custom_words_'+myId+'_'+bookKey)||localStorage.getItem('core_v4_cache_'+bookKey)||'null');
        var localProgressRaw=(typeof window.getVocabProgressStorageKey==='function')?localStorage.getItem(window.getVocabProgressStorageKey(bookKey)):null;
        if(Array.isArray(localMaster)&&localMaster.length){
          draft={
            master:localMaster,
            progress:localProgressRaw?JSON.parse(localProgressRaw):{},
            savedAt:new Date(parseInt((typeof window.getVocabProgressStorageKey==='function'?localStorage.getItem(window.getVocabProgressStorageKey(bookKey)+'__ts'):0)||0)).toISOString()
          };
        }
      }catch(e){}
    }
    // ページを開き直した直後はメモリ下書きが無いため、ユーザー専用の
    // 単語帳ドキュメントを直接取得する。共有教材を復元元にはしない。
    if(!draft&&window.db&&window.fbGetDoc&&window.fbDoc&&typeof myId!=='undefined'&&myId&&myId!=='GUEST-000'){
      try{
        var snap=await window.fbGetDoc(window.fbDoc(window.db,'users',myId,'vocabBooks',window.__manualVocabCloudId(bookKey)));
        if(!isCurrentRequest())return;
        if(snap&&snap.exists()&&snap.data()){
          var cloud=snap.data();
          if(cloud.partCount){
            var draftRaw='';
            for(var pi=0;pi<cloud.partCount;pi++){
              var draftPartId=cloud.generation?cloud.generation+'_p'+pi:'p'+pi;
              var part=await window.fbGetDoc(window.fbDoc(window.db,'users',myId,'vocabBooks',window.__manualVocabCloudId(bookKey),'parts',draftPartId));
              if(!isCurrentRequest())return;
              if(!part||!part.exists())throw new Error('単語帳データの一部が見つかりません');
              draftRaw+=(part.data()&&part.data().d)||'';
            }
            if(cloud.rawLength!=null&&draftRaw.length!==cloud.rawLength)throw new Error('単語帳データの長さが一致しません');
            if(cloud.checksum&&window.__gameSaveChecksum(draftRaw)!==cloud.checksum)throw new Error('単語帳データの検証に失敗しました');
            draft=JSON.parse(draftRaw);
            if(window.TextbookFiles)draft=await window.TextbookFiles.hydrate(bookKey,draft,requestUserId);
            draft.savedAt=cloud.updatedAt||'';
          }else{
            draft={master:JSON.parse(cloud.masterJson||'[]'),progress:JSON.parse(cloud.progressJson||'{}'),emptyConfirmed:cloud.emptyConfirmed===true,savedAt:cloud.updatedAt||''};
          }
        }
      }catch(e){console.warn('[save] user vocab book load failed',e);throw e;}
    }
    if(!isCurrentRequest())return;
    draft=latestDraft(draft);
    // 通常ローダーを呼ぶ前にユーザー専用データをキャッシュへ配置する。
    // 以前は共有教材を一度描画してから差し替えていたため、起動直後に旧データが
    // 表示される瞬間や、後続処理が旧データを参照する競合が発生していた。
    if(draft&&Array.isArray(draft.master)){
      try{
        if(typeof textbooksCacheMap!=='undefined')textbooksCacheMap[bookKey]=draft.master;
        localStorage.setItem('core_v4_cache_'+bookKey,JSON.stringify(draft.master));
        localStorage.setItem('core_v4_custom_words_'+myId+'_'+bookKey,JSON.stringify(draft.master));
        if(draft.progress&&typeof window.getVocabProgressStorageKey==='function'){
          if(window.LearningData)draft.progress=window.LearningData.restore(bookKey,draft.progress);
          localStorage.setItem(window.getVocabProgressStorageKey(bookKey),JSON.stringify(draft.progress));
          var draftMs=Date.parse(draft.savedAt||'')||0;
          if(draftMs)localStorage.setItem(window.getVocabProgressStorageKey(bookKey)+'__ts',String(draftMs));
        }
      }catch(e){}
    }
    var displayedSavedAt=draft&&draft.savedAt;
    var hasLocalDraft=draft&&Array.isArray(draft.master)&&draft.progress&&(!window.LearningData||window.LearningData.hasAnswers(draft.progress));
    var result=hasLocalDraft
      ?await __loadBookBeforeManualDraft.call(this,{localProgress:draft.progress})
      :await __loadBookBeforeManualDraft.apply(this,arguments);
    // 通信中の編集を古いスナップショットで巻き戻さず、切替前の結果も適用しない。
    if(!isCurrentRequest())return result;
    draft=latestDraft(draft);
    if(draft&&Array.isArray(draft.master)){
      // 通常ローダーが同じ下書きを描画済みなら、カード一覧を作り直さない。
      if(draft.savedAt!==displayedSavedAt)window.__applyManualVocabDraft(bookKey,draft);
      else window.__manualVocabDrafts[bookKey]=Object.assign({},draft);
    }
    if(window.TextbookFiles&&isCurrentRequest()){
      var downloaded=window.VocabMaster.resolve(bookKey);
      if(downloaded)try{await window.TextbookFiles.cache(bookKey,downloaded,requestUserId);}catch(error){console.warn('[textbook] local file pending; legacy copy retained',error);}
    }
    return result;
  };
}
if(window.LearningData){
 const load=window.loadCurrentTextbookData;
 window.loadCurrentTextbookData=async function(){const token=window.LearningData.begin(currentTextbook||'default');try{const result=await load.apply(this,arguments);window.LearningData.finish(token);return result;}catch(error){throw error;}};
}

function collectAllData() {
  if(currentTextbook&&window.VocabMaster&&!window.VocabMaster.canCapture(currentTextbook,vocabList))throw new Error("単語データの読み込み前の保存を中止しました");
  window.__captureManualVocabDraft();
  var lsData = {};
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k) continue;
      if(k.indexOf('core_v4_word_duel_rating_')===0)continue;
      if(k.indexOf('core_v4_study_points_')===0&&k!=='core_v4_study_points_'+myId)continue;
      // The planner (10.163): only this account's own (another account's or a guest's on this device stays here).
      if(k.indexOf('aiglish_planner_')===0&&k!=='aiglish_planner_'+myId)continue;
      // 暗記シート (10.251): only this account's sheets, folders and follows. Device-only: the copies of followed folders
      // (fetched again when needed), and a shared folder's link and unsent changes (an old copy restored from the cloud
      // would send changes again or bring back a share that was stopped).
      if(k.indexOf('aiglish_sheetcache_')===0||k.indexOf('aiglish_sheet_folder_pending_')===0||k.indexOf('aiglish_sheet_folder_shared_')===0)continue;
      if((k.indexOf('aiglish_notes_')===0||k.indexOf('aiglish_note_')===0||k.indexOf('aiglish_study_sheets_')===0||k.indexOf('aiglish_study_sheet_folders_')===0||k.indexOf('aiglish_sheet_')===0)&&k!=='aiglish_sheet_quiz_count'&&!(myId&&k.slice(-(myId.length+1))==='_'+myId))continue;
      if(k==='aiglish_cloud_usage_v1'||k.indexOf('core_v4_group_chat_draft_')===0)continue;
      // (10.277) The device's safety copy of the study sheets: kept on this device only.
      if(k.indexOf('aiglish_safety_')===0)continue;
      // Device-only: the API key, and the cached shared account list.
      if(k==='core_v4_geminiKey'||k==='core_v4_users')continue;
      if (/^core_v4_(?:flash_queue|flash_cursor|group_synced)_/.test(k)) continue;
      if (k.indexOf('core_v4_textbook_file_') === 0) continue;
      // Copies that are fetched again when needed (shared explanations, stamp pictures) and what this device set aside: they only
      // made the full save bigger (a save too big for the device is what broke the bookshelf).
      if (k === 'aiglish_reader_shared_cache' || k === 'aiglish_shelf_lost' || k === 'aiglish_stamp_images' || k.indexOf('aiglish_stamp_image_') === 0) continue;
      if (k.indexOf('save_studio_') === 0 || k === 'aiglish_shared_background_catalog' || k === 'aiglish_profile_shop_catalog' || k === '__aiglish_render_guard' || k === '__aiglish_warmup_guard' || k === '__aiglish_deletion_guard' || k === '__aiglish_startup_diagnostic') continue;
      // 単語帳本体は memory.vocabBooks に正規化して保存する。同じ内容のキャッシュを
      // 何重にも含めるとセーブ容量と通信回数が数倍になるため、再生成可能な複製は除外する。
      if (k.indexOf('core_v4_cache_') === 0 ||
          k.indexOf('core_v4_custom_words_') === 0 ||
          k.indexOf('core_v4_user_vocab_book_') === 0 ||
          k.indexOf('core_v4_vocab_draft_') === 0) continue;
      try { lsData[k] = localStorage.getItem(k); } catch (e) {}
    }
  } catch (e) {}
  var memData = {};
  try { memData.totalExp = (typeof totalExp !== 'undefined') ? totalExp : 0; } catch (e) {}
  try { memData.myName = (typeof myName !== 'undefined') ? myName : ''; } catch (e) {}
  try { memData.myTarget = (typeof myTarget !== 'undefined') ? myTarget : ''; } catch (e) {}
  try { memData.selectedTitle = (typeof selectedTitle !== 'undefined') ? selectedTitle : ''; } catch (e) {}
  try { memData.myFriendList = (typeof myFriendList !== 'undefined') ? myFriendList : []; } catch (e) {}
  try { memData.userStats = (typeof userStats !== 'undefined') ? userStats : {}; } catch (e) {}
  try { memData.todayStudySeconds = (typeof todayStudySeconds !== 'undefined') ? todayStudySeconds : 0; } catch (e) {}
  try { memData.weeklyStudyMinutesLog = (typeof weeklyStudyMinutesLog !== 'undefined') ? weeklyStudyMinutesLog : [0,0,0,0,0,0,0]; } catch (e) {}
  try { memData.lastAccessDateStr = (typeof lastAccessDateStr !== 'undefined') ? lastAccessDateStr : ''; } catch (e) {}
  // vocabMaster + vocabProgress already preserve the entire displayed list.
  // Avoid serializing its meaning/history objects a second time per autosave.
  // 理解度は単語マスターとは別の専用スナップショットとしても保持する。
  // 起動中に通常の教材ロードが走って vocabList が置き換わっても、これを最後に適用できる。
  try {
    memData.vocabBookKey = (typeof currentTextbook !== 'undefined' && currentTextbook) ? currentTextbook : 'default';
    memData.vocabMaster = (typeof window.stripVocabProgressFromWords === 'function')
      ? window.stripVocabProgressFromWords(vocabList)
      : JSON.parse(JSON.stringify(vocabList || []));
    memData.vocabEmptyConfirmed = !!window.VocabMaster&&window.VocabMaster.canCapture(memData.vocabBookKey,memData.vocabMaster)&&memData.vocabMaster.length===0;
    memData.vocabProgress = (typeof window.extractUserProgressFromVocabList === 'function')
      ? window.extractUserProgressFromVocabList()
      : ((typeof currentUserVocabProgress !== 'undefined' && currentUserVocabProgress) ? currentUserVocabProgress : {});
  } catch (e) {}
  try {
    memData.vocabBooks=JSON.parse(JSON.stringify(window.__manualVocabDrafts||{}));
    var draftPrefix='core_v4_vocab_draft_'+((typeof myId!=='undefined'&&myId)?myId:'GUEST-000')+'_';
    for(var di=0;di<localStorage.length;di++){
      var draftKey=localStorage.key(di);
      if(!draftKey||draftKey.indexOf(draftPrefix)!==0)continue;
      var draftBookKey=decodeURIComponent(draftKey.slice(draftPrefix.length));
      if(!memData.vocabBooks[draftBookKey])memData.vocabBooks[draftBookKey]=JSON.parse(localStorage.getItem(draftKey)||'null');
    }
  } catch(e) {}
  try { memData.wordMemory = (typeof wordMemory !== 'undefined') ? wordMemory : {}; } catch (e) {}
  try { memData.textHistory = (typeof textHistory !== 'undefined') ? textHistory : []; } catch (e) {}
  try { memData.myBookshelf = (typeof myBookshelf !== 'undefined') ? myBookshelf : []; } catch (e) {}
  try { memData.myFolders = (typeof myFolders !== 'undefined') ? myFolders : []; } catch (e) {}
  try { memData.currentTextbook = (typeof currentTextbook !== 'undefined') ? currentTextbook : ''; } catch (e) {}
  try { memData.textbooksPool = (typeof textbooksPool !== 'undefined') ? textbooksPool : []; } catch (e) {}



  try { memData.geminiApiKey = (typeof geminiApiKey !== 'undefined') ? geminiApiKey : ''; } catch (e) {}
  return { localStorage: lsData, memory: memData };
}
window.__collectGameSaveData = collectAllData;

/* ---------- セーブ情報取得 ---------- */
function getSaveInfo(slot) {
  var id = uid(); if (!id) return null;
  var raw = localStorage.getItem(saveKey(slot));
  if (!raw) return null;
  try {
    var s = JSON.parse(raw);
    return { savedAtDisplay: s.savedAtDisplay || '不明' };
  } catch (e) { return null; }
}

/* ---------- セーブ実行 ---------- */
function doSave(slot) {
  var id = uid();
  if (!id) return false;
  var data = collectAllData();
  var save = {
    slot: slot,
    savedAt: new Date().toISOString(),
    savedAtDisplay: nowDisplay(),
    data: data
  };
  var raw;
  try { raw = JSON.stringify(save); } catch (e) { return false; }
  try {
    localStorage.setItem(saveKey(slot), raw);
  } catch (e) {
    console.warn('save localStorage err', e);
    return false;
  }
  saveToFirebase(slot, save);
  return true;
}

function saveToFirebase(slot, save) {
  if (!window.db || !window.fbSetDoc || !window.fbDoc) return;
  var id = uid(); if (!id) return;
  try {
    var ref = window.fbDoc(window.db, 'users', id, 'saves', slot);
    var payload = {
      savedAt: save.savedAt,
      savedAtDisplay: save.savedAtDisplay,
      data: save.data
    };
    if (typeof window.__sanitizeForFirestore === 'function') {
      try { payload = window.__sanitizeForFirestore(payload); } catch (e) {}
    }
    window.fbSetDoc(ref, payload, { merge: true }).catch(function (e) {
      console.warn('save firebase err', e);
    });
  } catch (e) { console.warn('save firebase err', e); }
}

/* ---------- ロード実行 ---------- */
function doLoad(slot) {
  var id = uid();
  if (!id) { toast('先にログインしてください'); return; }
  var raw = localStorage.getItem(saveKey(slot));
  if (!raw) {
    loadFromFirebase(slot, function (save) {
      if (save) applyLoad(save);
      else toast('セーブデータがありません');
    });
    return;
  }
  var save;
  try { save = JSON.parse(raw); } catch (e) { toast('セーブデータが破損しています'); return; }
  applyLoad(save);
}

function loadFromFirebase(slot, cb) {
  if (!window.db || !window.fbGetDoc || !window.fbDoc) { cb(null); return; }
  var id = uid(); if (!id) { cb(null); return; }
  try {
    var ref = window.fbDoc(window.db, 'users', id, 'saves', slot);
    window.fbGetDoc(ref).then(function (snap) {
      if (snap && snap.exists() && snap.data()) cb(snap.data());
      else cb(null);
    }).catch(function () { cb(null); });
  } catch (e) { cb(null); }
}

function applyLoad(save) {
  if (!save || !save.data) { toast('セーブデータが破損しています'); return; }
  var lsData = save.data.localStorage || {};
  var memData = save.data.memory || {};
  for (var k in lsData) {
    if(window.LearningSessionsStorage?.restore(k,lsData[k]))continue;
    if(k==='aiglish_shared_background_catalog'||k==='__aiglish_startup_diagnostic'||k==='__aiglish_render_guard'||k==='__aiglish_warmup_guard'||k==='__aiglish_deletion_guard')continue;
    if(window.VocabMaster&&!window.VocabMaster.canRestoreStorage(k,lsData[k],memData,uid()))continue;
    try { localStorage.setItem(k, lsData[k]); } catch (e) {}
  }
  if (window.db && window.fbSetDoc && window.fbDoc) {
    try {
      var id = uid();
      if (id) {
        var fbPayload = {
          totalExp: memData.totalExp || 0,
          playerName: memData.myName || '',
          selectedTitle: memData.selectedTitle || '',
          userTarget: memData.myTarget || '',
          userStats: memData.userStats || {},
          friendList: memData.myFriendList || [],
          updatedAt: new Date().toISOString()
        };
        if (typeof window.__sanitizeForFirestore === 'function') {
          try { fbPayload = window.__sanitizeForFirestore(fbPayload); } catch (e) {}
        }
        window.fbSetDoc(window.fbDoc(window.db, 'users', id), fbPayload, { merge: true }).catch(function () {});
      }
    } catch (e) {}
  }
  toast('読み込み中。しばらくお待ちください…');
  setTimeout(function () { location.reload(); }, 600);
}
window.__applyGameSaveData = applyLoad;

/* ---------- UI ---------- */
var __svCurrentTab = 'save';

function closeSavePanel() {
  var m = document.getElementById('svModal');
  if (m && m.parentNode) m.parentNode.removeChild(m);
}
window.closeSavePanel = closeSavePanel;

function openSavePanel() {
  closeSavePanel();
  if (!uid()) { toast('先にログインしてください'); return; }
  var m = document.createElement('div');
  m.id = 'svModal';
  m.className = 'sv-modal';
  m.innerHTML =
    '<div class="sv-card">' +
      '<div class="sv-head">' +
        '<div class="sv-title">💾 データ保存 / 読み込み</div>' +
        '<button class="sv-close" id="svCloseBtn">✕</button>' +
      '</div>' +
      '<div class="sv-tabs">' +
        '<button class="sv-tab on" id="svTabSave">セーブ</button>' +
        '<button class="sv-tab" id="svTabLoad">ロード</button>' +
      '</div>' +
      '<div class="sv-body" id="svBody"></div>' +
      '<div class="sv-note">オートセーブは3分ごと・データ変更時・画面を閉じる時に行います。<br>端末とクラウドの両方に保存するので、機種変更しても引き継げます。</div>' +
    '</div>';
  document.body.appendChild(m);
  m.querySelector('#svCloseBtn').addEventListener('click', closeSavePanel);
  m.querySelector('#svTabSave').addEventListener('click', function () { switchSvTab('save'); });
  m.querySelector('#svTabLoad').addEventListener('click', function () { switchSvTab('load'); });
  m.addEventListener('click', function (e) { if (e.target === m) closeSavePanel(); });
  switchSvTab('save');
}

function switchSvTab(tab) {
  __svCurrentTab = tab;
  var ts = document.getElementById('svTabSave');
  var tl = document.getElementById('svTabLoad');
  if (ts) ts.className = 'sv-tab' + (tab === 'save' ? ' on' : '');
  if (tl) tl.className = 'sv-tab' + (tab === 'load' ? ' on' : '');
  renderSvBody();
}

function renderSvBody() {
  var body = document.getElementById('svBody');
  if (!body) return;
  var html = '';
  SLOTS.forEach(function (slot) {
    var info = getSaveInfo(slot);
    var dateStr = info ? info.savedAtDisplay : '未セーブ';
    if (__svCurrentTab === 'save') {
      html +=
        '<div class="sv-slot">' +
          '<div class="sv-slot-info">' +
            '<div class="sv-slot-name">' + esc(SLOT_NAMES[slot]) + '</div>' +
            '<div class="sv-slot-date">' + esc(dateStr) + '</div>' +
          '</div>' +
          '<button class="sv-btn" data-svsave="' + slot + '">' + (info ? '上書き' : 'セーブ') + '</button>' +
        '</div>';
    } else {
      html +=
        '<div class="sv-slot">' +
          '<div class="sv-slot-info">' +
            '<div class="sv-slot-name">' + esc(SLOT_NAMES[slot]) + '</div>' +
            '<div class="sv-slot-date">' + esc(dateStr) + '</div>' +
          '</div>' +
          (info
            ? '<button class="sv-btn sv-load" data-svload="' + slot + '">ロード</button>'
            : '<button class="sv-btn sv-disabled" disabled>データなし</button>') +
        '</div>';
    }
  });
  body.innerHTML = html;
  body.querySelectorAll('[data-svsave]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var slot = btn.getAttribute('data-svsave');
      var info = getSaveInfo(slot);
      if (info) {
        if (!confirm(SLOT_NAMES[slot] + ' には既にデータがあります（' + info.savedAtDisplay + '）。\n上書きしますか？')) return;
      }
      if (doSave(slot)) {
        toast('💾 保存しました');
        renderSvBody();
      } else {
        toast('保存に失敗しました');
      }
    });
  });
  body.querySelectorAll('[data-svload]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var slot = btn.getAttribute('data-svload');
      if (!confirm(SLOT_NAMES[slot] + ' を読み込みますか？\n現在のセーブしていないデータは失われます。')) return;
      doLoad(slot);
    });
  });
}

/* ---------- 💾ボタン ---------- */
function ensureSaveButton() {
  // Saving is automatic; the header has no save button.
  var stale = document.getElementById('headerSaveBtn');
  if (stale) stale.remove();
  return null;
  var btn = stale;
  var header = document.querySelector('.app-header');
  if (!header) return null;
  btn = document.createElement('button');
  btn.id = 'headerSaveBtn';
  btn.innerHTML = '💾';
  btn.style.cssText = 'position:absolute;right:16px;top:50%;transform:translateY(-50%);background:rgba(255,255,255,.05);border:1px solid rgba(0,240,255,.4);color:#00F0FF;width:36px;height:36px;border-radius:8px;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:1001;box-shadow:0 0 10px rgba(0,240,255,.2);';
  header.appendChild(btn);
  return btn;
}

function bindSaveButton() {
  var btn = ensureSaveButton();
  if (btn) btn.__svBound = true;
}

/* ---------- 保存要求の調停は save-coordinator.js に集約 ---------- */

/* ---------- 読み込み完了後 → ボタン紐付け＋初期オートセーブ ---------- */
window.onAppLoaded(function () {
  setTimeout(function () {
    bindSaveButton();
  }, 1500);
});

/* ---------- CSS ---------- */
function injectSvCss() {
  if (document.getElementById('svCss')) return;
  var s = document.createElement('style');
  s.id = 'svCss';
  s.textContent = [
    '.sv-modal{position:fixed;inset:0;z-index:60050;display:flex;align-items:center;justify-content:center;background:rgba(5,3,12,.8);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);padding:20px;}',
    '.sv-card{width:min(92vw,400px);max-height:85vh;overflow-y:auto;border-radius:18px;padding:22px 18px;background:linear-gradient(168deg,rgba(46,38,28,.96),rgba(24,18,12,.98));border:1px solid rgba(200,144,42,.4);box-shadow:0 24px 64px rgba(0,0,0,.6),0 0 30px rgba(200,144,42,.15);-webkit-overflow-scrolling:touch;}',
    '.sv-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;}',
    '.sv-title{font-family:"Noto Serif JP",serif;font-size:18px;font-weight:900;color:#f3e5c0;letter-spacing:.06em;}',
    '.sv-close{width:32px;height:32px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.05);color:#a89880;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .2s;}',
    '.sv-close:active{transform:scale(.9);color:#f3e5c0;}',
    '.sv-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px;}',
    '.sv-tab{padding:11px;border-radius:10px;border:1.5px solid rgba(255,255,255,.15);background:rgba(0,0,0,.3);color:#a89880;font-family:"Noto Serif JP",serif;font-size:13px;font-weight:900;letter-spacing:.1em;cursor:pointer;transition:all .2s;}',
    '.sv-tab.on{border-color:rgba(245,196,81,.7);background:linear-gradient(180deg,rgba(245,196,81,.15),rgba(200,144,42,.08));color:#fde68a;box-shadow:0 0 14px rgba(245,196,81,.25);}',
    '.sv-body{display:flex;flex-direction:column;gap:10px;}',
    '.sv-slot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:rgba(0,0,0,.25);transition:border-color .2s;}',
    '.sv-slot:active{border-color:rgba(200,144,42,.4);}',
    '.sv-slot-info{flex:1;min-width:0;}',
    '.sv-slot-name{font-family:"Noto Serif JP",serif;font-size:14px;font-weight:900;color:#f3e5c0;}',
    '.sv-slot-date{font-family:"Chakra Petch",ui-monospace,monospace;font-size:11px;font-weight:600;color:#8a7a5f;margin-top:3px;}',
    '.sv-btn{flex:0 0 auto;padding:9px 18px;border-radius:9px;border:1.5px solid rgba(245,196,81,.5);background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(0,0,0,.15) 45%),linear-gradient(180deg,#4a3b24,#2e2415 55%,#1f1809);color:#fde68a;font-family:"Noto Serif JP",serif;font-size:12px;font-weight:900;letter-spacing:.08em;cursor:pointer;transition:all .15s;text-shadow:0 1px 0 rgba(0,0,0,.9);}',
    '.sv-btn:active{transform:translateY(1px) scale(.97);}',
    '.sv-btn.sv-load{border-color:rgba(52,231,228,.5);background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(0,0,0,.15) 45%),linear-gradient(180deg,#1a3a3a,#0e2424 55%,#081616);color:#9af6f1;}',
    '.sv-btn.sv-disabled{border-color:rgba(255,255,255,.1);background:rgba(0,0,0,.3);color:#5a5040;cursor:not-allowed;text-shadow:none;}',
    '.sv-note{margin-top:14px;padding:10px 12px;border-radius:9px;background:rgba(200,144,42,.06);border:1px dashed rgba(200,144,42,.25);font-family:"Noto Sans JP",sans-serif;font-size:10.5px;font-weight:600;color:#a89880;line-height:1.6;}'
  ].join('\n');
  (document.head || document.documentElement).appendChild(s);
}

/* ---------- 起動 ---------- */
function bootSv() {
  injectSvCss();
  bindSaveButton();
}
if (document.readyState !== 'loading') setTimeout(bootSv, 600);
else document.addEventListener('DOMContentLoaded', function () { setTimeout(bootSv, 600); });

var __svBindInterval = setInterval(function () {
  var btn = document.getElementById('headerSaveBtn');
  if (btn && !btn.__svBound) bindSaveButton();
}, 800);
setTimeout(function () { clearInterval(__svBindInterval); }, 30000);

console.log('💾 セーブ/ロードシステム 適用完了');
})();

(function applyFixPatch3() {
"use strict";
if (window.__fixPatch3Applied) return;
window.__fixPatch3Applied = true;

/* ==================================================================
【1】セーブ失敗の根治
    原因：collectAllData() が localStorage 全キーを収集し、
    容量制限（約5MB）を超えて QuotaExceededError が発生
    対策：巨大キャッシュキーを除外＋サイズチェック＋再試行
================================================================== */
(function fixSaveOverflow() {

/* 収集時に除外する巨大キャッシュキーのプレフィックス */
var EXCLUDE_PREFIXES = [
'core_v4_geminiKey', // The API key stays on this device.
'core_v4_users', // Cached shared account list, not part of a personal save.
'__aiglish_startup_diagnostic',
'__aiglish_render_guard',
'__aiglish_warmup_guard',
'__aiglish_deletion_guard',
'aiglish_cloud_usage_v1',
'aiglish_collection_', // (10.288) the gacha collection: its own cloud document is the real one.
'aiglish_gacha_inflight_', // (10.288) a pull waiting for its result, on this device only.
'aiglish_badges_sent_', // (10.291) what this device last wrote to the public card.
'core_v4_group_chat_draft_',
'aiglish_shared_background_catalog', // Shared photographs are fetched independently of personal backups.
'aiglish_profile_shop_catalog', // Global artwork is fetched separately, never duplicated in personal backups.
'core_v4_flash_queue_', // Device-only resume position is saved once, not uploaded with every backup.
'core_v4_flash_cursor_',
'core_v4_group_synced_',
'save_studio_',      // セーブデータ本体（自分自身を含めない）
'core_v4_cache_',    // 単語帳キャッシュ（巨大）
'core_v4_user_avatar_' // アバター画像base64（巨大）
];

function isExcludedKey(key) {
for (var i = 0; i < EXCLUDE_PREFIXES.length; i++) {
if (key.indexOf(EXCLUDE_PREFIXES[i]) === 0) return true;
}
return false;
}

/* localStorage サイズ推定（バイト単位） */
function estimateLocalStorageSize() {
var total = 0;
try {
for (var i = 0; i < localStorage.length; i++) {
var k = localStorage.key(i);
if (k && !isExcludedKey(k)) {
total += (localStorage.getItem(k) || '').length * 2;
}
}
} catch (e) {}
return total;
}

/* collectAllData を上書き：巨大キャッシュ除外＋サイズ安全化 */
if (typeof window.collectAllData === 'function' && !window.collectAllData.__fixPatched) {
var origCollect = window.collectAllData;
window.collectAllData = function() {
var lsData = {};
try {
for (var i = 0; i < localStorage.length; i++) {
var k = localStorage.key(i);
if (!k || isExcludedKey(k)) continue;
try { lsData[k] = localStorage.getItem(k); } catch (e) {}
}
} catch (e) {}
var memData = {};
try { memData.totalExp = (typeof totalExp !== 'undefined') ? totalExp : 0; } catch (e) {}
try { memData.myName = (typeof myName !== 'undefined') ? myName : ''; } catch (e) {}
try { memData.myTarget = (typeof myTarget !== 'undefined') ? myTarget : ''; } catch (e) {}
try { memData.selectedTitle = (typeof selectedTitle !== 'undefined') ? selectedTitle : ''; } catch (e) {}
try { memData.myFriendList = (typeof myFriendList !== 'undefined') ? myFriendList : []; } catch (e) {}
try { memData.userStats = (typeof userStats !== 'undefined') ? userStats : {}; } catch (e) {}
try { memData.todayStudySeconds = (typeof todayStudySeconds !== 'undefined') ? todayStudySeconds : 0; } catch (e) {}
try { memData.weeklyStudyMinutesLog = (typeof weeklyStudyMinutesLog !== 'undefined') ? weeklyStudyMinutesLog : [0,0,0,0,0,0,0]; } catch (e) {}
try { memData.lastAccessDateStr = (typeof lastAccessDateStr !== 'undefined') ? lastAccessDateStr : ''; } catch (e) {}
try { memData.wordMemory = (typeof wordMemory !== 'undefined') ? wordMemory : {}; } catch (e) {}
try { memData.textHistory = (typeof textHistory !== 'undefined') ? textHistory : []; } catch (e) {}
try { memData.myBookshelf = (typeof myBookshelf !== 'undefined') ? myBookshelf : []; } catch (e) {}
try { memData.myFolders = (typeof myFolders !== 'undefined') ? myFolders : []; } catch (e) {}
try { memData.currentTextbook = (typeof currentTextbook !== 'undefined') ? currentTextbook : ''; } catch (e) {}
try { memData.textbooksPool = (typeof textbooksPool !== 'undefined') ? textbooksPool : []; } catch (e) {}



try { memData.geminiApiKey = (typeof geminiApiKey !== 'undefined') ? geminiApiKey : ''; } catch (e) {}
return { localStorage: lsData, memory: memData };
};
window.collectAllData.__fixPatched = true;
}

/* doSave を上書き：QuotaExceededError 対策＋インジケーター */
if (typeof window.doSave === 'function' && !window.doSave.__fixPatched) {
var origDoSave = window.doSave;
window.doSave = function(slot) {
/* オートセーブ開始インジケーター */
updateSaveIndicator('saving');
var id = (typeof myId !== 'undefined' && myId && myId !== 'GUEST-000') ? myId : null;
if (!id) {
updateSaveIndicator('idle');
return false;
}
var data = window.collectAllData();
var save = {
slot: slot,
savedAt: new Date().toISOString(),
savedAtDisplay: (function() {
var d = new Date();
function p(n) { return (n < 10 ? '0' : '') + n; }
return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
})(),
data: data
};
var raw;
try { raw = JSON.stringify(save); } catch (e) {
updateSaveIndicator('error');
return false;
}
/* サイズチェック：4MB超なら警告 */
var sizeMB = (raw.length * 2) / (1024 * 1024);
if (sizeMB > 4) {
console.warn('[save] データサイズ ' + sizeMB.toFixed(2) + 'MB - 容量制限に近いです');
}
try {
localStorage.setItem('save_studio_' + id + '_' + slot, raw);
updateSaveIndicator('done');
} catch (e) {
console.error('[save] localStorage 保存失敗:', e);
/* 再試行：テキスト履歴と本棚を除外して軽量化 */
try {
if (save.data.localStorage) {
delete save.data.localStorage['textHistory'];
delete save.data.localStorage['myBookshelf'];
}
var raw2 = JSON.stringify(save);
localStorage.setItem('save_studio_' + id + '_' + slot, raw2);
updateSaveIndicator('done');
} catch (e2) {
console.error('[save] 再試行も失敗:', e2);
updateSaveIndicator('error');
return false;
}
}
/* Firebase保存は非同期で失敗無視（ローカル優先） */
try { saveToFirebase(slot, save); } catch (e) {}
return true;
};
window.doSave.__fixPatched = true;
}

/* saveToFirebase を非同期・失敗無視に（存在すれば上書き） */
if (typeof window.saveToFirebase === 'function' && !window.saveToFirebase.__fixPatched) {
var origFbSave = window.saveToFirebase;
window.saveToFirebase = function(slot, save) {
try {
if (!window.db || !window.fbSetDoc || !window.fbDoc) return;
var id = (typeof myId !== 'undefined' && myId && myId !== 'GUEST-000') ? myId : null;
if (!id) return;
var ref = window.fbDoc(window.db, 'users', id, 'saves', slot);
var payload = {
savedAt: save.savedAt,
savedAtDisplay: save.savedAtDisplay,
data: save.data
};
if (typeof window.__sanitizeForFirestore === 'function') {
try { payload = window.__sanitizeForFirestore(payload); } catch (e) {}
}
/* Promise を返すが、呼び出し側では catch しない（非同期処理） */
window.fbSetDoc(ref, payload, { merge: true }).catch(function(e) {
console.warn('[save] Firebase同期失敗（ローカルには保存済み）:', e);
});
} catch (e) {}
};
window.saveToFirebase.__fixPatched = true;
}

/* --- オートセーブインジケーター --- */
var indicatorEl = null;
function ensureIndicator() {
if (indicatorEl && document.body.contains(indicatorEl)) return indicatorEl;
indicatorEl = document.createElement('div');
indicatorEl.id = 'svAutoIndicator';
indicatorEl.style.cssText = 'position:fixed;top:62px;right:12px;z-index:1002;display:flex;align-items:center;gap:5px;padding:4px 10px;border-radius:20px;background:rgba(0,0,0,.6);border:1px solid rgba(255,255,255,.15);font-size:10px;font-weight:700;color:#a89880;opacity:0;transform:translateY(-4px);transition:opacity .3s,transform .3s;pointer-events:none;backdrop-filter:blur(6px);';
indicatorEl.innerHTML = '<span id="svAutoIcon">💾</span><span id="svAutoText"></span>';
document.body.appendChild(indicatorEl);
return indicatorEl;
}
function updateSaveIndicator(state) {
return;
var el = ensureIndicator();
if (!el) return;
var icon = document.getElementById('svAutoIcon');
var text = document.getElementById('svAutoText');
if (state === 'saving') {
el.style.opacity = '1'; el.style.transform = 'translateY(0)';
el.style.borderColor = 'rgba(52,231,228,.4)';
if (icon) icon.textContent = '🔄';
if (text) text.textContent = '保存中…';
} else if (state === 'done') {
el.style.opacity = '1'; el.style.transform = 'translateY(0)';
el.style.borderColor = 'rgba(74,222,128,.4)';
if (icon) icon.textContent = '✅';
if (text) text.textContent = '保存完了';
setTimeout(function() { el.style.opacity = '0'; el.style.transform = 'translateY(-4px)'; }, 2000);
} else if (state === 'error') {
el.style.opacity = '1'; el.style.transform = 'translateY(0)';
el.style.borderColor = 'rgba(239,68,68,.4)';
if (icon) icon.textContent = '⚠️';
if (text) text.textContent = '保存失敗';
setTimeout(function() { el.style.opacity = '0'; el.style.transform = 'translateY(-4px)'; }, 3000);
} else {
el.style.opacity = '0'; el.style.transform = 'translateY(-4px)';
}
}
window.__updateSaveIndicator = updateSaveIndicator;

/* オートセーブ（3分間隔）のラップ：インジケーター付き */
if (typeof window.markDirty === 'function' && !window.markDirty.__fixPatched) {
/* 既存のオートセーブインターバルはそのまま。doSave上書きでインジケーターが動く */
window.markDirty.__fixPatched = true;
}
})();

console.log('🔧 修正パッチ③（セーブ容量保護）適用完了');
})();

(function applyFirebaseSavePatch() {
"use strict";
if (window.__fbSaveApplied) return;
window.__fbSaveApplied = true;

var SLOT = 'main';
// Firestoreの上限を超えない範囲で1パーツを大きくし、往復回数を抑える。
var CHUNK = 280000;
var lastProgressPercent=0,lastRemainingSeconds=null;
function uid() { return (typeof myId !== 'undefined' && myId && myId !== 'GUEST-000') ? myId : null; }
function loginUid() { var id=uid(); if(id)return id; try{id=localStorage.getItem('core_v4_userId');}catch(e){} return id&&id!=='GUEST-000'?id:null; }
function fbOk() { return !!(window.db && window.fbSetDoc && window.fbGetDoc && window.fbDoc); }
function localKey(id) { return 'save_studio_' + (id||uid()) + '_' + SLOT; }
function localMetaKey(id) { return 'game_save_meta_' + (id||uid()); }
function cloudMetaKey(id) { return 'game_save_cloud_meta_' + (id||uid()); }
function nowDisplay() { var d=new Date(),p=function(n){return n<10?'0'+n:n;}; return d.getFullYear()+'/'+p(d.getMonth()+1)+'/'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes()); }
function saveGeneration(savedAt) { return String(savedAt||Date.now()).replace(/[^0-9A-Za-z]/g,'')+'_'+Math.random().toString(36).slice(2,8); }
function saveChecksum(text) {
  return window.__gameSaveChecksum(text);
}
/* ---------- 差分セーブ（v6） ----------
   全データを毎回1つの文字列にして送る代わりに、保存項目ごとに分けて送る。
   前回と同じ内容の項目は前回の保存をそのまま参照し、変わった項目だけを送る。
   各項目は世代ごとの別ドキュメントに書き、最後に目次（saves/main）を差し替える。
   途中で通信が切れても、目次は前回の完全なセーブを指したまま残る。 */
var ENTRY_LARGE=20000,ENTRY_COLLECTION='saveEntries';
function entryRef(id,gen,index){return window.fbDoc(window.db,'users',id,ENTRY_COLLECTION,gen+'_'+index);}
function entryGeneration(){return Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8);}
function entryTime(gen){var value=parseInt(String(gen||'').split('_')[0],36);return Number.isFinite(value)?value:0;}
// Large values travel alone; small ones share one bundle so a restore stays a few reads.
function saveEntries(cloudSave){
  var stored=(cloudSave.data&&cloudSave.data.localStorage)||{},small={},entries=[];
  Object.keys(stored).forEach(function(key){var value=stored[key];if(typeof value!=='string')return;if(value.length>=ENTRY_LARGE)entries.push({k:'ls:'+key,value:value});else small[key]=value;});
  entries.push({k:'small',value:JSON.stringify(small)});
  // Large memory fields (word list, its understanding, word book drafts) change independently.
  var memory=(cloudSave.data&&cloudSave.data.memory)||{},rest={};
  Object.keys(memory).forEach(function(field){
    // Each word book is its own item: studying one book does not resend the others.
    if(field==='vocabBooks'&&memory.vocabBooks&&typeof memory.vocabBooks==='object'&&!Array.isArray(memory.vocabBooks)){
      rest.vocabBooks={};
      Object.keys(memory.vocabBooks).forEach(function(book){var text=JSON.stringify(memory.vocabBooks[book]);if(text===undefined)return;if(text.length>=ENTRY_LARGE)entries.push({k:'book:'+book,value:text});else rest.vocabBooks[book]=memory.vocabBooks[book];});
      return;
    }
    var text=JSON.stringify(memory[field]);if(text===undefined)return;if(text.length>=ENTRY_LARGE)entries.push({k:'mem:'+field,value:text});else rest[field]=memory[field];
  });
  entries.push({k:'memory',value:JSON.stringify(rest)});
  return entries;
}
async function uploadSaveEntries(id,cloudSave,previous,started){
  var reused={};((previous&&previous.v===6&&Array.isArray(previous.entries))?previous.entries:[]).forEach(function(entry){if(entry&&entry.k)reused[entry.k]=entry;});
  var entries=saveEntries(cloudSave),manifest=[],sent=0;
  for(var i=0;i<entries.length;i++){
    var entry=entries[i],value=entry.value,sum=saveChecksum(value),old=reused[entry.k];
    entry.value=null;
    if(old&&old.sum===sum&&old.len===value.length&&old.g){manifest.push({k:entry.k,g:old.g,n:old.n,len:old.len,sum:old.sum});continue;}
    var gen=entryGeneration(),count=Math.max(1,Math.ceil(value.length/CHUNK));
    for(var n=0;n<count;n+=4){
      var group=[];for(var g=n;g<Math.min(n+4,count);g++)group.push([entryRef(id,gen,g),{k:entry.k,g:gen,i:g,n:count,d:value.slice(g*CHUNK,(g+1)*CHUNK)},{merge:false}]);
      await window.__writeSaveParts(group);group=null;sent+=Math.min(4,count-n);
    }
    manifest.push({k:entry.k,g:gen,n:count,len:value.length,sum:sum});
    if(started)progress(15+((i+1)/entries.length)*80,started,'クラウドへ保存中');
  }
  return {entries:manifest,sent:sent};
}
async function readSaveEntries(id,meta){
  var stored={},memory={},books={};
  for(var e=0;e<meta.entries.length;e++){
    var entry=meta.entries[e],raw='';
    for(var i=0;i<entry.n;i++){
      var part=await window.fbGetDoc(entryRef(id,entry.g,i));
      if(!part||!part.exists()||!part.data()||part.data().g!==entry.g)throw new Error('セーブデータの一部が見つかりません');
      raw+=part.data().d||'';
    }
    if(raw.length!==entry.len||saveChecksum(raw)!==entry.sum)throw new Error('セーブデータの検証に失敗しました');
    if(entry.k==='small')Object.assign(stored,JSON.parse(raw||'{}'));
    else if(entry.k==='memory')Object.assign(memory,JSON.parse(raw||'{}'));
    else if(entry.k.indexOf('mem:')===0)memory[entry.k.slice(4)]=JSON.parse(raw);
    else if(entry.k.indexOf('book:')===0)books[entry.k.slice(5)]=JSON.parse(raw);
    else if(entry.k.indexOf('ls:')===0)stored[entry.k.slice(3)]=raw;
  }
  if(Object.keys(books).length)memory.vocabBooks=Object.assign({},memory.vocabBooks||{},books);
  return {slot:SLOT,savedAt:meta.savedAt,savedAtDisplay:meta.savedAtDisplay,data:{localStorage:stored,memory:memory}};
}
function manifestRef(id){return window.fbDoc(window.db,'users',id,'saves',SLOT);}
function saveConflict(){var error=new Error('別の端末の保存と重なったため保存をやり直します');error.saveConflict=true;return error;}
// The manifest is replaced only if it is still the one this save planned its reuse against.
// A save that read an older manifest cannot publish references to items retired since then.
async function publishManifest(id,meta,expected){
  var ref=manifestRef(id),want=(expected&&expected.generation)||null;
  if(!window.fbRunTransaction){await window.fbSetDoc(ref,meta,{merge:false});return;}
  await window.fbRunTransaction(window.db,async function(tx){
    var snap=await tx.get(ref),current=snap&&snap.exists()?snap.data():null;
    if(((current&&current.generation)||null)!==want)throw saveConflict();
    tx.set(ref,meta,{merge:false});
  });
}
async function currentManifest(id){
  var read=window.fbGetDocFromServer||window.fbGetDoc,snap=await read(manifestRef(id));
  var meta=snap&&snap.exists()?snap.data():null;
  if(!meta||meta.v!==6||!Array.isArray(meta.entries))throw new Error('現在のセーブの目次を確認できません');
  return meta;
}
// Items the previous manifest pointed to and the current one no longer does are removed
// right away. Saves that planned against that older manifest can no longer publish, so
// nothing can come to reference them again.
async function retireEntries(id,previous){
  if(!previous||previous.v!==6||!Array.isArray(previous.entries)||!window.fbDeleteDoc)return;
  var keep={};(await currentManifest(id)).entries.forEach(function(entry){keep[entry.g]=true;});
  for(var e=0;e<previous.entries.length;e++){
    var entry=previous.entries[e];if(!entry||!entry.g||keep[entry.g])continue;
    for(var i=0;i<(entry.n||1);i++){if(uid()!==id)return;await window.fbDeleteDoc(entryRef(id,entry.g,i));}
  }
}
// Orphans of interrupted saves are swept at most once a day. They are checked against the
// manifest on the server at sweep time, and only items older than an hour are removed, so a
// save still being written by another device is never deleted underneath it.
async function collectSaveEntries(id){
  try{
    var key='save_studio_entries_gc_'+id,last=Number(localStorage.getItem(key))||0;
    if(Date.now()-last<86400000||!window.fbGetDocs||!window.fbCollection||!window.fbDeleteDoc)return;
    localStorage.setItem(key,String(Date.now()));
    var keep={};(await currentManifest(id)).entries.forEach(function(entry){keep[entry.g]=true;});
    var snapshot=await window.fbGetDocs(window.fbCollection(window.db,'users',id,ENTRY_COLLECTION)),stale=[];
    snapshot.forEach(function(doc){var gen=doc.data()&&doc.data().g;if(gen&&!keep[gen]&&Date.now()-entryTime(gen)>3600000)stale.push(doc.ref);});
    for(var i=0;i<stale.length;i++){if(uid()!==id)return;await window.fbDeleteDoc(stale[i]);}
  }catch(e){console.warn('[save] old backup entries kept for a later cleanup',e);}
}
// Permanent deletion rewrites the itemized cloud backup itself and removes the replaced
// items, instead of relying on a later save. Resolves false when there is nothing to change.
window.__rewriteCloudSave=async function(id,transform){
  for(var attempt=0;;attempt++){
    var snap=await window.fbGetDoc(manifestRef(id)),meta=snap&&snap.exists()?snap.data():null;
    if(!meta||meta.v!==6||!Array.isArray(meta.entries))return false;
    var next=transform(await readSaveEntries(id,meta));if(!next)return false;
    var uploaded=await uploadSaveEntries(id,next,meta,null);
    var out=Object.assign({},meta,{entries:uploaded.entries,sentParts:uploaded.sent,generation:'delete_'+entryGeneration()});
    try{await publishManifest(id,out,meta);}catch(e){if(e&&e.saveConflict&&attempt<2)continue;throw e;}
    await retireEntries(id,meta);
    return true;
  }
};
function closePanel() { var m=document.getElementById('fbsvModal'); if(m&&m.parentNode)m.parentNode.removeChild(m); }
function progress(percent, startedAt, text) {
  var box=document.getElementById('fbsvProgress'),fill=document.getElementById('fbsvProgressFill'),label=document.getElementById('fbsvProgressText');
  if(!box||!fill||!label)return;
  percent=Math.max(lastProgressPercent,Math.max(0,Math.min(100,percent)));lastProgressPercent=percent;
  box.style.display='block'; fill.style.width=percent+'%';
  var elapsed=Math.max(0.1,(Date.now()-startedAt)/1000), estimated=elapsed>=1&&percent>=5&&percent<100?Math.max(1,Math.ceil(elapsed*(100-percent)/percent)):0;
  if(estimated)lastRemainingSeconds=lastRemainingSeconds==null?estimated:Math.min(lastRemainingSeconds,estimated);
  var remaining=percent>=100?0:(lastRemainingSeconds||0);
  label.textContent=text+' '+Math.round(percent)+'%'+(remaining?'（残り約'+remaining+'秒）':'');
}
function collectAll() {
  if(typeof window.__collectGameSaveData==='function') return window.__collectGameSaveData();
  var ls={}; for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k!=='aiglish_cloud_usage_v1'&&k!=='core_v4_geminiKey'&&k!=='core_v4_users'&&k.indexOf('core_v4_group_chat_draft_')!==0)ls[k]=localStorage.getItem(k);} return {localStorage:ls,memory:{}};
}
async function markCloudPending(id){try{localStorage.setItem('core_v4_autosave_pending_'+id,'1');if(window.AppStorage)await window.AppStorage.flush();}catch(error){console.warn('同期待ちの端末記録を保存できませんでした',error);}}
var pendingSave=null;
function saveAll(force) {if(pendingSave)return pendingSave;window.StartupMonitor?.event?.('save:start');var task=window.LibraryState?window.LibraryState.track(uid(),()=>saveAllContents(force)):saveAllContents(force);pendingSave=Promise.resolve(task).then(function(value){window.StartupMonitor?.event?.('save:done');return value;},function(error){window.StartupMonitor?.event?.('save:error');throw error;}).finally(function(){pendingSave=null;});return pendingSave;}
window.__backgroundSaveAll=()=>saveAll(false);
async function saveAllContents(force) {
  var id=uid(); if(!id)throw new Error('先にログインしてください');
  if(window.LearningData&&!window.LearningData.canSave(currentTextbook||'default'))throw new Error('読み込み中のため保存を保留しました');
  if(force){await window.StudyPoints?.flush(id);await window.VocabWordEntry?.flushPublications(id);if(id!==uid())throw Error("アカウントが変更されたため保存を中止しました");}
  lastProgressPercent=0;lastRemainingSeconds=null;
  var started=Date.now(); progress(2,started,'データを準備中');
  // 手動セーブ自身がメモリと端末の最新値を収集するため、ここで旧個別保存の
  // ネットワーク完了を待たない。二重送信が長時間化の主因だった。
  try { if(typeof window.saveVocabProgressLocally==='function')window.saveVocabProgressLocally(null,true); } catch(e) {}
  // collectAllData captures the draft once; do not allocate it twice per backup.
  progress(8,started,'全データを整理中');
  if(window.syncRankingMetrics)window.syncRankingMetrics();
  var data=collectAll();
  var dirtyBooks=Object.assign({},window.__dirtyManualVocabDrafts||{});
  var dirtyProgress=Object.fromEntries(Object.entries(window.__dirtyVocabProgress||{}).map(([book,entry])=>[book,entry.revision]));
  var save={slot:SLOT,savedAt:new Date().toISOString(),savedAtDisplay:nowDisplay(),data:data};
  if(window.LibraryState)window.LibraryState.sanitizeSave(save,id);
  var generation=saveGeneration(save.savedAt);
  // 手動セーブ時点の理解度を、その場で正規のローカル領域にも確定する。
  // 100ms の遅延処理や別の自動保存処理には依存させない。
  try {
    var savedProgress=data.memory&&data.memory.vocabProgress;
    if(savedProgress){var progressBook=data.memory.vocabBookKey||'default';var cachedProgress=JSON.parse(localStorage.getItem(window.getVocabProgressStorageKey(progressBook))||'{}');savedProgress=Object.assign({},savedProgress,cachedProgress);data.memory.vocabProgress=savedProgress;}
    var savedBook=data.memory&&data.memory.vocabBookKey||'default';
    if(savedProgress&&typeof window.getVocabProgressStorageKey==='function'){
      localStorage.setItem(window.getVocabProgressStorageKey(savedBook),JSON.stringify(savedProgress));
      // A backup is not a new rating: keep the actual last-edit timestamp.
    }
  } catch(e) { console.warn('[save] vocab snapshot write failed',e); }
  var raw=JSON.stringify(save);
  var localSaved=false, cloudSaved=false, localError=null, cloudError=null;
  try { localStorage.setItem(localKey(),raw);if(window.AppStorage)await window.AppStorage.flush();localSaved=true; }
  catch(e) { localError=e; console.warn('[save] local save failed',e);
    // The full save did not fit on the device: it is not left in the write queue (the cloud copy below is the backup then).
    try{if(window.AppStorage&&window.AppStorage.discard)await window.AppStorage.discard(localKey());}catch(discardError){} }
  if(localSaved){
    try { localStorage.setItem(localMetaKey(id),JSON.stringify({savedAt:save.savedAt,savedAtDisplay:save.savedAtDisplay,source:'local'})); } catch(e) {}
  }
  if(!fbOk()||window.FirestoreReadGuard?.paused?.()) {
    if(localSaved){await markCloudPending(id);progress(100,started,window.FirestoreReadGuard?.paused?.()?'端末へ保存完了（利用上限でクラウド同期待ち）':'端末へ保存完了');return {localSaved:true,cloudSaved:false};}
    throw localError||new Error('保存先に接続できません');
  }
  // The local text is no longer needed; release it before the long cloud upload.
  raw=null;
  var meta={savedAt:save.savedAt,savedAtDisplay:save.savedAtDisplay,partCount:0,generation:generation,rawLength:0,checksum:'',v:4};
  try {
    // 編集した全教材をユーザー専用ドキュメントへ個別保存する。
    // ページ再起動後の教材切替はこの確定データを直接読むため、巨大な統合セーブや
    // 共有教材キャッシュの状態に左右されない。
    var cloudSave=window.TextbookFiles?await window.TextbookFiles.packSave(save,id):save;
    if(window.TextbookFiles)meta.v=5;
    meta.v=6;
    var savedBooks=(cloudSave.data.memory&&cloudSave.data.memory.vocabBooks)||{};
    var savedBookKeys=Object.keys(savedBooks).filter(function(key){return !!dirtyBooks[key]||key===savedBook;});
    for(var bi=0;bi<savedBookKeys.length;bi++){
      var savedBookKey=savedBookKeys[bi];
      if(window.LibraryState&&window.LibraryState.isDeleted('book',savedBookKey,id))continue;
      var bookDraft=savedBooks[savedBookKey]||{};
      var bookRaw=JSON.stringify(bookDraft);
      var bookGeneration=saveGeneration(save.savedAt+'_'+savedBookKey);
      var bookParts=[];
      for(var bp=0;bp<bookRaw.length;bp+=window.__manualVocabChunkSize)bookParts.push(bookRaw.slice(bp,bp+window.__manualVocabChunkSize));
      if(!bookParts.length)bookParts=[''];
      await window.__writeSaveParts(bookParts.map(function(part,bpi){return [window.fbDoc(window.db,'users',id,'vocabBooks',window.__manualVocabCloudId(savedBookKey),'parts',bookGeneration+'_p'+bpi),{d:part},{merge:false}];}));
      await window.fbSetDoc(
        window.fbDoc(window.db,'users',id,'vocabBooks',window.__manualVocabCloudId(savedBookKey)),
        {
          bookKey:savedBookKey,
          partCount:bookParts.length,
          generation:bookGeneration,
          rawLength:bookRaw.length,
          checksum:saveChecksum(bookRaw),
          updatedAt:save.savedAt
        },
        {merge:false}
      );
      if(window.__dirtyManualVocabDrafts&&window.__dirtyManualVocabDrafts[savedBookKey]===dirtyBooks[savedBookKey])delete window.__dirtyManualVocabDrafts[savedBookKey];
      progress(10+((bi+1)/Math.max(1,savedBookKeys.length))*15,started,'単語帳を保存中');
    }
    // アプリ本体が起動時に読む正規の理解度ドキュメントも同じ操作内で更新する。
    // フルセーブだけを更新すると、その後の教材ロードが古い理解度で上書きしてしまう。
    window.__vocabCloudAcknowledged=window.__vocabCloudAcknowledged||{};
    var progressBooks=Array.from(new Set([savedBook,...Object.keys(dirtyProgress),...Object.keys(dirtyBooks)]));
    for(const progressBook of progressBooks){
    const bookProgress=progressBook===savedBook?savedProgress:savedBooks[progressBook]?.progress;
    var progressAckKey=id+'\n'+progressBook,progressRaw=JSON.stringify(bookProgress||{});
    if(bookProgress&&(force!==false||window.__vocabCloudAcknowledged[progressAckKey]!==progressRaw)&&!(window.LibraryState&&window.LibraryState.isDeleted('book',progressBook,id))){
      var progressRef=window.fbDoc(window.db,'users',id,'vocabProgress',progressBook);
      var progressEditedAt=Number(data.localStorage&&data.localStorage[window.getVocabProgressStorageKey(progressBook)+'__ts'])||0;
      if(window.fbRunTransaction)await window.fbRunTransaction(window.db,async function(tx){
        var doc=await tx.get(progressRef),remote=doc.exists()?doc.data():{},remoteWords={};
        remoteWords=remote.wordsJson?JSON.parse(remote.wordsJson):(remote.words||{});
        if(!remoteWords||typeof remoteWords!=='object'||Array.isArray(remoteWords))throw Error('クラウドの理解度を確認できません。端末の記録を保持しています。');
        var remoteAt=Number(remote.updatedAtMs)||Date.parse(remote.updatedAt||'')||0;
        var merged=window.LearningData?window.LearningData.merge(bookProgress,remoteWords):(remoteAt>progressEditedAt?Object.assign({},bookProgress,remoteWords):Object.assign({},remoteWords,bookProgress));
        tx.set(progressRef,{wordsJson:JSON.stringify(merged),updatedAt:new Date(Math.max(remoteAt,progressEditedAt)).toISOString(),updatedAtMs:Math.max(remoteAt,progressEditedAt)},{merge:true});
      });
      else if(progressEditedAt&&(!window.LearningData||window.LearningData.hasAnswers(bookProgress)))await window.fbSetDoc(progressRef,{wordsJson:JSON.stringify(bookProgress),updatedAt:new Date(progressEditedAt).toISOString()},{merge:true});
      window.__vocabCloudAcknowledged[progressAckKey]=progressRaw;
      progress(15,started,'理解度を保存中');
    }
    }
    // 変わった項目だけを送り、最後に目次を差し替える。途中で通信が切れても
    // ローダーは前回の完全な目次を読み続ける。
    var previousSnap=await window.fbGetDoc(manifestRef(id));
    var previousMeta=previousSnap&&previousSnap.exists()?previousSnap.data():null;
    var uploaded=await uploadSaveEntries(id,cloudSave,previousMeta,started);
    meta.entries=uploaded.entries;meta.sentParts=uploaded.sent;
    // Full backups and public ranking must commit the same captured learning record.
    if(window.LearningRankingModel&&window.fbRunTransaction){
      var rankingRecord=window.LearningRankingModel.merge(null,data.localStorage&&data.localStorage['core_v4_learning_ranking_v2_'+id]);
      meta.learningRankingV2Json=JSON.stringify(rankingRecord);
      await window.fbRunTransaction(window.db,async function(tx){var ref=window.fbDoc(window.db,'users',id),snap=await tx.get(ref);var merged=window.LearningRankingModel.merge(window.LearningRankingModel.fromProfile(snap.exists()?snap.data():{}),rankingRecord);tx.set(ref,{learningRankingV2Json:JSON.stringify(merged)},{merge:true});});
    }
    if(window.UserProfileModel&&window.fbRunTransaction){
      await window.fbRunTransaction(window.db,async function(tx){
        var ref=window.fbDoc(window.db,'users',id),snap=await tx.get(ref),current=snap.exists()?snap.data():{};
        var profile=window.UserProfileModel.merge(current.profileCustomizationJson,(data.localStorage||{})['core_v4_profile_customization_'+id]);
        tx.set(ref,{profileCustomizationJson:JSON.stringify(profile)},{merge:true});
      });
    }
    for(var attempt=0;;attempt++){
      try{await publishManifest(id,meta,previousMeta);break;}
      catch(e){
        if(!e||!e.saveConflict||attempt>=2)throw e;
        // Another device published meanwhile: plan reuse against its manifest and retry.
        previousSnap=await window.fbGetDoc(manifestRef(id));previousMeta=previousSnap&&previousSnap.exists()?previousSnap.data():null;
        uploaded=await uploadSaveEntries(id,cloudSave,previousMeta,started);meta.entries=uploaded.entries;meta.sentParts=uploaded.sent;
      }
    }
    var verify=await window.fbGetDoc(window.fbDoc(window.db,'users',id,'saves',SLOT));
    if(!verify||!verify.exists()||!verify.data()||verify.data().generation!==generation)throw new Error('クラウド保存の完了確認に失敗しました');
    cloudSaved=true;
    // The previous whole-text backup is no longer referenced once the itemized one is committed.
    if(previousMeta&&previousMeta.v!==6&&previousMeta.generation&&previousMeta.partCount&&window.fbDeleteDoc){
      for(var op=0;op<previousMeta.partCount;op++){try{await window.fbDeleteDoc(window.fbDoc(window.db,'users',id,'saves',SLOT,'parts',previousMeta.generation+'_p'+op));}catch(e){break;}}
    }
    try{await retireEntries(id,previousMeta);}catch(e){console.warn('[save] replaced backup entries kept for a later cleanup',e);}
    await collectSaveEntries(id);
    Object.keys(dirtyProgress).forEach(function(book){
      if((savedBooks[book]||book===savedBook)&&window.__dirtyVocabProgress?.[book]?.revision===dirtyProgress[book])delete window.__dirtyVocabProgress[book];
    });
  } catch(e) {
    cloudError=e; console.warn('[save] cloud save failed',e);
  }
  if(cloudSaved){
    if(window.endOnlyCloudSaves&&uid()===id){await window.LearningRanking?.sync();await window.UserProfile?.sync();await window.StudyGroups?.publish(true); }
    try { localStorage.setItem(cloudMetaKey(id),JSON.stringify({savedAt:save.savedAt,savedAtDisplay:save.savedAtDisplay,generation:generation})); } catch(e) {}
    if(!localSaved){try { localStorage.setItem(localMetaKey(id),JSON.stringify({savedAt:save.savedAt,savedAtDisplay:save.savedAtDisplay,source:'cloud'})); } catch(e) {}}
    progress(100,started,'保存完了');return {localSaved:localSaved,cloudSaved:true};
  }
  if(localSaved){await markCloudPending(id);progress(100,started,window.FirestoreReadGuard?.paused?.()?'端末へ保存完了（利用上限でクラウド同期待ち）':'端末へ保存完了（クラウド未接続）');return {localSaved:true,cloudSaved:false};}
  throw cloudError||localError||new Error('保存に失敗しました');
}
window.__fetchCloudSave=function(id){return fetchCloudSave(id);};
async function fetchCloudSave(id) {
  id=id||loginUid(); if(!id||!fbOk())return null;
  var snap=await window.fbGetDoc(window.fbDoc(window.db,'users',id,'saves',SLOT));
  if(!snap||!snap.exists())return null;
  var meta=snap.data()||{}, raw='';
  if(meta.v===6&&Array.isArray(meta.entries))return readSaveEntries(id,meta);
  for(var i=0;i<(meta.partCount||0);i++){
    var partId=meta.generation?meta.generation+'_p'+i:'p'+i;
    var part=await window.fbGetDoc(window.fbDoc(window.db,'users',id,'saves',SLOT,'parts',partId));
    if(!part||!part.exists()||!part.data())throw new Error('セーブデータの一部が見つかりません');
    raw+=part.data().d||'';
  }
  if(meta.rawLength!=null&&raw.length!==meta.rawLength)throw new Error('セーブデータの長さが一致しません');
  if(meta.checksum&&saveChecksum(raw)!==meta.checksum)throw new Error('セーブデータの検証に失敗しました');
  return raw?JSON.parse(raw):null;
}
window.__readLearningRankingBackup=async function(id){
  var manifest=await window.fbGetDoc(window.fbDoc(window.db,'users',id,'saves',SLOT));
  if(manifest.exists()&&manifest.data().learningRankingV2Json)return window.LearningRankingModel.merge(null,manifest.data().learningRankingV2Json);
  var save=await fetchCloudSave(id),data=save&&save.data||{};
  return window.LearningRankingModel.merge(data.localStorage&&data.localStorage['core_v4_learning_ranking_v2_'+id],data.memory&&data.memory.userStats&&data.memory.userStats.learning_ranking_v2_json);
};
function applySavedMemory(memory,id,savedAt) {
  if(!memory||typeof memory!=='object')return;
  var readerLocal=newerReaderData(id,savedAt);
  // The shelf and folders were merged with this backup (restoreSaveStorage): what is in memory now (this device's copy, and anything
  // done since) is merged in once more, and the result is what the app uses and what the device keeps.
  var shelfMerge=window.__readerShelfMerge&&window.__readerShelfMerge.id===id?mergeReaderMemory(window.__readerShelfMerge):null;
  if(shelfMerge){memory.myBookshelf=shelfMerge.shelf;memory.myFolders=shelfMerge.folders;}
  else{
    try{
      var ownMark=readerJson(localStorage.getItem('aiglish_reader_local')),ownMeta=readerJson(localStorage.getItem('aiglish_shelf_meta'));
      // (10.261) The shelf's own owner mark decides when there is one: another account's shelf on this device is not kept.
      if(ownMeta&&ownMeta.owner?ownMeta.owner===id:(ownMark&&ownMark.owner===id)){
        var deviceShelf=readerJson(localStorage.getItem('myBookshelf')),deviceFolders=readerJson(localStorage.getItem('myFolders'));
        if(Array.isArray(deviceShelf))memory.myBookshelf=deviceShelf;
        if(Array.isArray(deviceFolders))memory.myFolders=deviceFolders;
      }
    }catch(e){}
  }
  if(readerLocal)(shelfMerge?['textHistory']:['textHistory','myBookshelf','myFolders']).forEach(function(key){if(readerLocal[key])memory[key]=readerLocal[key];});
  if(window.LibraryState)window.LibraryState.sanitizeSave({memory:memory},id);
  try{if(memory.totalExp!=null)totalExp=memory.totalExp;}catch(e){}
  try{if(memory.myName!=null)myName=memory.myName;}catch(e){}
  // (10.257) The profile's name (with its own time) wins over the name kept in an older backup.
  try{if(window.applyProfileToUi)window.applyProfileToUi();}catch(e){}
  try{if(memory.myTarget!=null)myTarget=memory.myTarget;}catch(e){}
  try{if(memory.selectedTitle!=null)selectedTitle=memory.selectedTitle;}catch(e){}
  try{if(Array.isArray(memory.myFriendList))myFriendList=memory.myFriendList;}catch(e){}
  try{if(memory.userStats){userStats=memory.userStats;if(window.StudyTime&&loginUid()===id&&memory.userStats.study_calendar_v2)window.StudyTime.mergeCloud(memory.userStats.study_calendar_v2);}}catch(e){}
  try{if(memory.todayStudySeconds!=null)todayStudySeconds=memory.todayStudySeconds;}catch(e){}
  try{if(Array.isArray(memory.weeklyStudyMinutesLog))weeklyStudyMinutesLog=memory.weeklyStudyMinutesLog;}catch(e){}
  try{if(memory.lastAccessDateStr!=null)lastAccessDateStr=memory.lastAccessDateStr;}catch(e){}
  try{if(Array.isArray(memory.vocabList)){vocabList=memory.vocabList;window.markVocabListBook&&window.markVocabListBook(vocabList,memory.vocabBookKey||memory.currentTextbook||'default');}}catch(e){}
  try{if(memory.wordMemory)wordMemory=memory.wordMemory;}catch(e){}
  try{if(Array.isArray(memory.textHistory))textHistory=memory.textHistory;}catch(e){}
  try{if(Array.isArray(memory.myBookshelf))myBookshelf=memory.myBookshelf;}catch(e){}
  try{if(Array.isArray(memory.myFolders))myFolders=memory.myFolders;}catch(e){}
  try{if(memory.currentTextbook!=null)currentTextbook=memory.currentTextbook;}catch(e){}
  try{if(Array.isArray(memory.textbooksPool))textbooksPool=memory.textbooksPool;}catch(e){}



  try{
    localStorage.setItem('core_v4_totalExp',String(memory.totalExp||0));
    localStorage.setItem('core_v4_userName',memory.myName||'');
    localStorage.setItem('core_v4_userTarget',memory.myTarget||'');
    localStorage.setItem('core_v4_userTitle',memory.selectedTitle||'');
    if(memory.userStats)localStorage.setItem('core_v4_user_stats_'+id,JSON.stringify(memory.userStats));
    if(memory.myFriendList)localStorage.setItem('core_v4_friend_list',JSON.stringify(memory.myFriendList));
  }catch(e){}
}
// (Tests: a backup put back on this device, as a restore does.)
window.__restoreSaveStorage = function(save,id){ return restoreSaveStorage(save,id); };
function restoreSaveStorage(save,id){
  var liveFirst=arguments[2]===true; // (10.314, see autoLoadOnce)
  if(save&&save.data&&save.data.localStorage){
    var stored=save.data.localStorage;
    // The reader's shelf, folders and history changed on this device after this backup stay as
    // they are; the backup's copy (and its old change mark) must not overwrite them first.
    var keepReader=!!newerReaderData(id,save.savedAt);
    // When both copies of the shelf can be merged (reader-shelf-merge.js), they are: neither replaces the other.
    var shelfMerged=mergeReaderShelf(save,id),shelfKeys=['myBookshelf','myFolders','aiglish_shelf_meta','aiglish_shelf_deleted','aiglish_shelf_folder_ops','aiglish_shelf_folder_covers'];
    var shelfDeviceOwned=false;
    try{var ownMark2=readerJson(localStorage.getItem('aiglish_reader_local')),ownMeta2=readerJson(localStorage.getItem('aiglish_shelf_meta'));shelfDeviceOwned=!!(ownMeta2&&ownMeta2.owner?ownMeta2.owner===id:(ownMark2&&ownMark2.owner===id));}catch(e){}
    window.__readerShelfMerge=shelfMerged?{id:id,merged:shelfMerged}:null;
    if(shelfMerged)keepLostReaderTexts(save,id,shelfMerged.shelf,shelfMerged.deleted);
    else if(!keepReader){var savedSide=savedReaderSide(save);keepLostReaderTexts(save,id,savedSide.shelf,savedSide.deleted);}
    // 10.274: the study sheets are merged with the backup, not replaced by it (an empty or older list in the backup —
    // 10.271 could save one — must not wipe this device's sheets, nor this device's an older backup's).
    mergeStudySheets(save,id,stored);
    for(var key in stored){
      // (10.314) Live first: this device's data already comes from this backup and was changed since (the app was closed
      // without a full save, e.g. swiped away). What the device has stays; only what it lacks is put back.
      // (The reader's shelf, folders and history keep their own owner marks and merges below.)
      if(liveFirst&&localStorage.getItem(key)!==null&&shelfKeys.indexOf(key)<0&&key!=='textHistory'&&key!=='aiglish_reader_local'&&key!=='aiglish_reader_changed')continue;
      if(key==='aiglish_reader_local'||key==='aiglish_reader_changed')continue; // This device's own change marks.
      // (the sheets, their 削除 marks, the sheets left out of the recovery offer and this device's save time: merged above, never replaced)
      if(key==='aiglish_study_sheets_'+id||key==='aiglish_sheet_deleted_'+id||key==='aiglish_sheet_saved_at_'+id||key==='aiglish_sheet_recover_skip_'+id)continue;
      // (the deleted sheets whose sharing this device still has to stop: this device's own, never replaced by a backup — Codex, PR #636)
      if(key==='aiglish_sheet_unshare_pending_'+id)continue;
      // (10.306) What was bet each day (and the forgiven excess): merged day by day, the larger wins, never replaced by the
      // backup's — an older backup took this device's bets away, and the header's 「賭け あと○pt」 showed far too much
      // until the casino was opened (which reads the cloud's record). A backup from before an operator reset that this
      // device has taken does not bring the old bets back. The reset mark: the later one.
      if(key==='aiglish_casino_staked_'+id||key==='aiglish_casino_staked_offset_'+id){try{var seenHere=Number(localStorage.getItem('aiglish_casino_reset_seen_'+id))||0,seenThere=Number(stored['aiglish_casino_reset_seen_'+id])||0;// (a backup that has taken a reset this device has not: its copy is taken whole, with its mark, so the reset holds)
// (a backup from before a reset this device has taken: only its days that were not reset since — 10.307, Codex PR #667;
// a device that does not know which days were reset yet keeps its own record)
var theirsText=stored[key];if(seenThere<seenHere){var resetDays=null;try{var rd=JSON.parse(localStorage.getItem('aiglish_casino_reset_days_'+id)||'null');resetDays=rd&&rd.days&&typeof rd.days==='object'?rd.days:null;}catch(e){}if(!resetDays)theirsText=null;else{try{var tv=JSON.parse(theirsText||'null'),td=tv&&tv.days&&typeof tv.days==='object'?tv.days:(tv&&typeof tv.day==='string'?(function(){var o={};o[tv.day]=Number(tv.amount)||0;return o;})():null);if(td){var keep={};Object.keys(td).forEach(function(d){if(!((Number(resetDays[d])||0)>seenThere))keep[d]=td[d];});theirsText=JSON.stringify({days:keep});}else theirsText=null;}catch(e){theirsText=null;}}}
var cm=seenThere>seenHere?(stored[key]!=null?String(stored[key]):null):mergeCasinoDays(localStorage.getItem(key),theirsText);if(cm!=null)localStorage.setItem(key,cm);}catch(e){}continue;}
      // (10.307) Which days were reset: both sides' (the later time of each day).
      if(key==='aiglish_casino_reset_days_'+id){try{var rdm=mergeCasinoDays(localStorage.getItem(key),stored[key]);if(rdm!=null)localStorage.setItem(key,rdm);}catch(e){}continue;}
      if(key==='aiglish_casino_reset_seen_'+id){try{var rs=Math.max(Number(localStorage.getItem(key))||0,Number(stored[key])||0);if(rs)localStorage.setItem(key,String(rs));}catch(e){}continue;}
      // (10.304) The marks of followed folders' sheets: merged, never replaced by the backup's.
      // (a merge that differs from the backup is sent to the cloud too, so other devices get it — Codex, PR #665)
      if(key==='aiglish_sheet_follow_state_'+id){try{var fs=mergeFollowState(localStorage.getItem(key),stored[key]);if(fs!=null){localStorage.setItem(key,fs);var fsBackup=null;try{fsBackup=JSON.stringify(JSON.parse(stored[key]||'{}'));}catch(e){}if(fs!==fsBackup)setTimeout(function(){if(window.queueBackgroundSave)window.queueBackgroundSave();},0);}}catch(e){}continue;}
      if(key.indexOf('core_v4_profile_customization_')===0)continue; // The profile (name/photo) is this device's own, synced by profile.js; a backup must not bring back a name from before a rename.
      if(key==='aiglish_shelf_lost')continue; // What this device set aside.
      if((shelfMerged||keepReader||shelfDeviceOwned)&&shelfKeys.indexOf(key)>=0)continue;
      if(keepReader&&key==='textHistory')continue;
      // Solved questions: per passage, the newer of the two (the backup does not replace what this device solved since).
      if(key==='aiglish_reader_questions'){try{var localQ=JSON.parse(localStorage.getItem(key)||'{}')||{},savedQ=JSON.parse(stored[key]||'{}')||{};for(var qk in savedQ){if(!localQ[qk]||(Number(savedQ[qk]&&savedQ[qk].at)||0)>(Number(localQ[qk].at)||0))localQ[qk]=savedQ[qk];}localStorage.setItem(key,JSON.stringify(localQ));}catch(e){}continue;}
      if(key.indexOf("core_v4_word_duel_rating_")===0)continue;
      if(key.indexOf('core_v4_study_points_')===0){if(key==='core_v4_study_points_'+id&&window.StudyPoints){try{window.StudyPoints.restore(JSON.parse(stored[key]||'{}'),id);}catch(error){console.warn('ポイントの復元を保留しました。端末の記録を保持します。',error);}}continue;}
      if(window.LearningSessionsStorage?.restore(key,stored[key]))continue;
      if(key==='aiglish_shared_background_catalog'||key==='__aiglish_startup_diagnostic'||key==='__aiglish_render_guard'||key==='__aiglish_warmup_guard'||key==='__aiglish_deletion_guard')continue;
      if(window.VocabMaster&&!window.VocabMaster.canRestoreStorage(key,stored[key],save.data.memory,id))continue;
      if(key==='core_v4_vocab_entry_publications_'+id&&window.VocabWordEntry){try{window.VocabWordEntry.restorePublications(JSON.parse(stored[key]),id);}catch(error){console.warn('公開更新の記録は端末の最新値を保持します',error);}continue;}
      if(key.indexOf('aiglish_learning_recovery_')===0)continue;
      if(key.indexOf('aiglish_app_background_')===0){try{var currentBackground=JSON.parse(localStorage.getItem(key)||'null'),savedBackground=JSON.parse(stored[key]||'null');if(currentBackground&&(Number(currentBackground.updatedAt)||0)>=(Number(savedBackground&&savedBackground.updatedAt)||0))continue;}catch(e){if(localStorage.getItem(key))continue;}}
      if(key==='aiglish_ranking_device')continue; // Device counters must keep this browser's identity.
      if(key==='core_v4_learning_ranking_'+id&&localStorage.getItem(key))continue;
      if(key==='core_v4_learning_ranking_v2_'+id&&window.LearningRankingModel){
        try{localStorage.setItem(key,JSON.stringify(window.LearningRankingModel.merge(JSON.parse(localStorage.getItem(key)||'null'),JSON.parse(stored[key]||'null'))));}catch(e){}
        continue;
      }
      if(window.LibraryState&&key===window.LibraryState.storageKey(id)){localStorage.setItem(key,JSON.stringify(window.LibraryState.merge(window.LibraryState.read(id),JSON.parse(stored[key]))));continue;}
      // 理解度は回答のたびに専用領域へ即時保存される。統合セーブはそれより古い
      // 場合があるため、ここで一括復元するとタスクキル後に回答が消えてしまう。
      if(key.indexOf('core_v4_user_vocab_progress_')===0){
        var ownProgressPrefix='core_v4_user_vocab_progress_'+id+'_';
        if(window.LearningData&&key.indexOf(ownProgressPrefix)===0&&!key.endsWith('__ts')){
          try{window.LearningData.restore(key.slice(ownProgressPrefix.length),JSON.parse(stored[key]||'{}'));}catch(e){console.warn('[save] rating recovery stopped',e);}
        }
        continue;
      }
      // The planner: only this account's, merged item by item with this device's (window.PlannerModel.merge), so neither
      // side's new days are lost. When the merge has more than the backup, the next cloud save sends it.
      if(key.indexOf('aiglish_planner_')===0){
        if(key!=='aiglish_planner_'+id||!window.PlannerModel)continue;
        try{
          var localPlan=JSON.parse(localStorage.getItem(key)||'null'),savedPlan=JSON.parse(stored[key]||'null');
          var mergedPlan=window.PlannerModel.merge(localPlan||{},savedPlan||{});
          localStorage.setItem(key,JSON.stringify(Object.assign({},mergedPlan,{updatedAt:Math.max(Number(localPlan&&localPlan.updatedAt)||0,Number(savedPlan&&savedPlan.updatedAt)||0)})));
          if(JSON.stringify(mergedPlan)!==JSON.stringify(window.PlannerModel.clean(savedPlan||{})))window.queueBackgroundSave?.();
        }catch(e){}
        continue;
      }
      if(key.indexOf('aiglish_study_ledger_')===0){
        try{
          var localStudy=JSON.parse(localStorage.getItem(key)||'null');
          var savedStudy=JSON.parse(stored[key]||'null');
          if(localStudy&&(Number(localStudy.updatedAt)||0)>(Number(savedStudy&&savedStudy.updatedAt)||0))continue;
        }catch(e){if(localStorage.getItem(key))continue;}
      }
      if(key.indexOf('vv4_works_')===0){
        var workStampKey=key.endsWith('__ts')?key:key+'__ts';
        var localWorkMs=Number(localStorage.getItem(workStampKey))||0;
        var savedWorkMs=Number(stored[workStampKey])||Date.parse(save.savedAt||'')||0;
        if(localWorkMs>savedWorkMs)continue;
      }
      if(key.indexOf('core_v4_word_duel_pending_')===0&&localStorage.getItem(key)!==null)continue;
      if(key.indexOf('core_v4_vocab_note_sharing_')===0){
        try{
          var localSharing=JSON.parse(localStorage.getItem(key)||'null');
          var savedSharing=JSON.parse(stored[key]||'null');
          if(localSharing&&(Date.parse(localSharing.savedAt||'')||0)>(Date.parse(savedSharing&&savedSharing.savedAt||save.savedAt||'')||0))continue;
        }catch(e){if(localStorage.getItem(key))continue;}
      }
      if(key.indexOf('core_v4_personal_library_')===0){
        try{
          var localLibrary=JSON.parse(localStorage.getItem(key)||'null');
          var savedLibrary=JSON.parse(stored[key]||'null');
          if(localLibrary&&(Date.parse(localLibrary.savedAt||'')||0)>(Date.parse(savedLibrary&&savedLibrary.savedAt||save.savedAt||'')||0))continue;
        }catch(e){if(localStorage.getItem(key))continue;}
      }
      if(key.indexOf('core_v4_vocab_draft_')===0){
        try{
          var existingDraft=JSON.parse(localStorage.getItem(key)||'null');
          var savedDraft=JSON.parse(stored[key]||'null');
          if(existingDraft&&(Date.parse(existingDraft.savedAt||'')||0)>(Date.parse(savedDraft&&savedDraft.savedAt||'')||0))continue;
        }catch(e){
          // 壊れた統合セーブで、端末に残る下書きを上書きしない。
          if(localStorage.getItem(key))continue;
        }
      }
      try{localStorage.setItem(key,stored[key]);}catch(e){}
    }
    if(shelfMerged)writeReaderShelf(shelfMerged);
    // 10.273: the study sheets kept in memory are read again from what was just restored (a list from before must not be
    // saved back over it).
    try{if(window.StudySheetsApi&&window.StudySheetsApi.reload)window.StudySheetsApi.reload();}catch(e){}
  }
}
// ---- Study sheets: merged with the backup (10.274) ---------------------------------------------------------------------
// One list by sheet id: a sheet on both sides — the one changed later (updatedAt, else createdAt); on a tie, the side saved
// later (the backup's time against this device's last save of the sheets). A sheet on one side only is kept unless it was
// deleted (the 削除 marks of both sides, kept a year). The merged list and marks are written here; when they differ from
// the backup, a save is queued so the cloud has them too.
function mergeStudySheets(save,id,stored){
  if(!id)return;
  var sheetKey='aiglish_study_sheets_'+id,deadKey='aiglish_sheet_deleted_'+id,savedKey='aiglish_sheet_saved_at_'+id,skipKey='aiglish_sheet_recover_skip_'+id;
  function list(text){try{var v=JSON.parse(text||'[]');return Array.isArray(v)?v.filter(function(x){return x&&typeof x==='object'&&typeof x.id==='string'&&x.id;}):null;}catch(e){return null;}}
  function marks(text){try{var v=JSON.parse(text||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch(e){return {};}}
  function union(a,b){var out={},now=Date.now();[a,b].forEach(function(m){for(var k in m){if(Object.prototype.hasOwnProperty.call(m,k)&&(Number(m[k])||0)>(Number(out[k])||0))out[k]=Number(m[k])||0;}});for(var k2 in out){if(now-out[k2]>365*86400000)delete out[k2];}return out;}
  // The 削除 marks and the sheets left out of the recovery offer: both sides' (a backup never takes one away).
  var dead=union(marks(localStorage.getItem(deadKey)),marks(stored[deadKey]));
  var skip=union(marks(localStorage.getItem(skipKey)),marks(stored[skipKey]));
  try{localStorage.setItem(deadKey,JSON.stringify(dead));localStorage.setItem(skipKey,JSON.stringify(skip));}catch(e){}
  // (a backup without the sheets — from before them, or one that left them out: this device's sheets are kept and sent
  // to the cloud, so another device or a later restore has them too — Codex, PR #635)
  if(stored[sheetKey]==null){
    var onlyMine=list(localStorage.getItem(sheetKey));
    if(onlyMine&&onlyMine.length){try{setTimeout(function(){if(window.queueBackgroundSave)window.queueBackgroundSave();},0);}catch(e){}}
    return;
  }
  var mine=list(localStorage.getItem(sheetKey)),theirs=list(stored[sheetKey]);
  // (a broken copy on either side: this device's list is left as it is)
  if(!theirs||!mine&&localStorage.getItem(sheetKey))return;
  if(!mine)mine=[];
  var backupAt=Date.parse(save&&save.savedAt||'')||0,localAt=Number(localStorage.getItem(savedKey))||0,backupLater=backupAt>localAt;
  var stamp=function(x){return Number(x.updatedAt)||Number(x.createdAt)||0;};
  var byId={},order=[],first=backupLater?theirs:mine,second=backupLater?mine:theirs;
  first.concat(second).forEach(function(x){if(order.indexOf(x.id)<0)order.push(x.id);});
  mine.forEach(function(x){byId[x.id]={mine:x};});
  theirs.forEach(function(x){(byId[x.id]=byId[x.id]||{}).theirs=x;});
  var merged=[];
  order.forEach(function(sid){
    if(dead[sid])return;
    var pair=byId[sid];
    // (10.304) Whichever copy is kept, the ○△✕ marks are merged word by word (the later mark of each word wins):
    // a mark is never lost because the other copy of the sheet was saved later — a player's 暗記 went back to 0%.
    if(pair.mine&&pair.theirs){var a=stamp(pair.mine),b=stamp(pair.theirs),kept=a>b?pair.mine:b>a?pair.theirs:backupLater?pair.theirs:pair.mine;var both=Object.assign({},kept);both.marks=mergeSheetMarks(pair.mine.marks,pair.theirs.marks);merged.push(both);}
    else merged.push(pair.mine||pair.theirs);
  });
  // (storage full: this device's list is left as it is, never the backup's written instead)
  try{localStorage.setItem(sheetKey,JSON.stringify(merged));}catch(e){return;}
  if(JSON.stringify(merged)!==JSON.stringify(theirs)){try{setTimeout(function(){if(window.queueBackgroundSave)window.queueBackgroundSave();},0);}catch(e){}}
}
// (10.304) Two copies of a sheet's marks { word: { s, at } }: for each word, the one marked later (a removed mark is kept
// as { s:"none", at } so it is not brought back by an older copy). Odd keys are left out.
function mergeSheetMarks(a,b){
  var out={},odd=function(w){return w==='__proto__'||w==='constructor'||w==='prototype'||/^__.*__$/.test(w);};
  [a,b].forEach(function(m){if(!m||typeof m!=='object'||Array.isArray(m))return;Object.keys(m).forEach(function(w){var v=m[w];if(odd(w)||!v||typeof v!=='object'||['ok','so','bad','none'].indexOf(v.s)<0)return;var at=Number(v.at)||0;if(!out[w]||at>(Number(out[w].at)||0))out[w]={s:v.s,at:at};});});
  return out;
}
// (10.306) Two copies of { days: { "YYYY-MM-DD": amount } }: per day the larger amount (the newest 15 days kept, as casino.js
// does). A broken or missing backup copy leaves this device's as it is.
function mergeCasinoDays(mineText,theirsText){
  // (the older form { day, amount } is read too, as casino.js does)
  var read=function(t){try{var v=JSON.parse(t||'null');if(!v||typeof v!=='object')return null;if(v.days&&typeof v.days==='object')return v.days;if(typeof v.day==='string'){var o={};o[v.day]=Number(v.amount)||0;return o;}return null;}catch(e){return null;}};
  var theirs=read(theirsText);if(!theirs)return null;
  var mine=read(mineText)||{},out={};
  [mine,theirs].forEach(function(d){Object.keys(d).forEach(function(day){if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;var v=Math.max(0,Number(d[day])||0);if(!(day in out)||v>out[day])out[day]=v;});});
  var kept=Object.keys(out).sort().slice(-15),days={};kept.forEach(function(d){days[d]=out[d];});
  return JSON.stringify({days:days});
}
// (10.304) A followed folder's sheets: this player's opened words and marks, by "folder|sheet". Both copies are kept, the
// marks merged word by word; the opened words of the copy made for the same text are joined.
function mergeFollowState(mineText,theirsText){
  var mine,theirs;try{mine=JSON.parse(mineText||'{}');}catch(e){mine=null;}try{theirs=JSON.parse(theirsText||'{}');}catch(e){theirs=null;}
  if(!theirs||typeof theirs!=='object'||Array.isArray(theirs))return mineText;
  if(!mine||typeof mine!=='object'||Array.isArray(mine))mine={};
  var out={};
  Object.keys(theirs).concat(Object.keys(mine)).forEach(function(k){
    if(k==='__proto__'||k==='constructor'||k==='prototype'||Object.prototype.hasOwnProperty.call(out,k))return;
    var x=mine[k],y=theirs[k];
    if(!x||typeof x!=='object'){out[k]=y;return;}
    if(!y||typeof y!=='object'){out[k]=x;return;}
    var open=Array.isArray(x.open)?x.open.slice():[];
    if(x.h===y.h&&Array.isArray(y.open))y.open.forEach(function(w){if(open.indexOf(w)<0)open.push(w);});
    out[k]={open:open.slice(0,2000),h:x.h,marks:mergeSheetMarks(x.marks,y.marks)};
  });
  return JSON.stringify(out);
}
// ---- The reader's shelf: merged with the backup (reader-shelf-merge.js) -------------------------------------------------
function readerJson(text){try{return JSON.parse(text||'null');}catch(e){return null;}}
function localReaderSide(){
  return {shelf:readerJson(localStorage.getItem('myBookshelf'))||[],folders:readerJson(localStorage.getItem('myFolders'))||[],deleted:readerJson(localStorage.getItem('aiglish_shelf_deleted')),ops:readerJson(localStorage.getItem('aiglish_shelf_folder_ops'))||{},covers:readerJson(localStorage.getItem('aiglish_shelf_folder_covers'))||{},meta:readerJson(localStorage.getItem('aiglish_shelf_meta'))};
}
// The merged shelf, or null when the old rule has to decide (another account's device copy, or a copy an older version of the app
// wrote: it leaves no trace of what was deleted, so "which copy is newer" is all there is).
function savedReaderSide(save){
  var stored=save.data.localStorage||{},memory=save.data.memory||{},storedShelf=readerJson(stored.myBookshelf);
  // The backup's memory copy is the shelf as it was (the device key can be older, or without the analyses, when the device was full).
  return {storedShelf:storedShelf||[],shelf:Array.isArray(memory.myBookshelf)?memory.myBookshelf:(storedShelf||[]),folders:Array.isArray(memory.myFolders)?memory.myFolders:(readerJson(stored.myFolders)||[]),deleted:readerJson(stored.aiglish_shelf_deleted),ops:readerJson(stored.aiglish_shelf_folder_ops)||{},covers:readerJson(stored.aiglish_shelf_folder_covers)||{},meta:readerJson(stored.aiglish_shelf_meta)};
}
function mergeReaderShelf(save,id){
  var diag=window.__restoreDiag||(window.__restoreDiag={});
  try{
    var M=window.ReaderShelfMerge,mark=readerJson(localStorage.getItem('aiglish_reader_local'));
    var changedMark=readerJson(localStorage.getItem('aiglish_reader_changed'));
    if((!mark||mark.owner!==id)&&changedMark&&changedMark.owner===id&&(!mark||Number(changedMark.at)>Number(mark.at||0)))mark=changedMark;
    if(!M){diag.merge='module';return null;}
    if(!save||!save.data){diag.merge='nosave';return null;}
    if(!mark){diag.merge='nomark';return null;}
    if(mark.owner!==id){diag.merge='mark-owner';return null;}
    var saved=savedReaderSide(save),local=localReaderSide();
    // The device copy must be this account's own (the shelf keys are per device: another account may have used it).
    if(local.meta&&local.meta.owner&&local.meta.owner!==id){diag.merge='meta-owner';return null;}
    if(!M.isNew(local)){
      // The device meta can describe a newer shelf than the one storage actually holds: the meta is a
      // small native write, while the shelf itself reaches IndexedDB a moment later, and a kill in
      // between leaves them describing different shelves. The shelf on the device is the real data, and
      // its tombstones (a key always written with it) say the copy is in the new form: rebuild the meta
      // from the shelf and merge anyway. Giving up here let the backup replace the shelf whole, which
      // rolled the shelf back to an old backup. (An old version's copy has no tombstones: still null.)
      if(!Array.isArray(local.deleted)||!Array.isArray(local.shelf)){diag.merge='old-format';return null;}
      local.meta=M.meta(local.shelf,id);
      if(!M.isNew(local)){diag.merge='meta-mismatch';return null;}
    }
    var savedNew=M.isNew(saved)||M.isNew({shelf:saved.storedShelf,deleted:saved.deleted,meta:saved.meta});
    // A backup in the old form (another device that has not saved the shelf with this version, or an old backup) knows nothing of
    // what was deleted: it must not take this device's texts away (it used to replace the shelf whole, even with an empty one). Its
    // texts are added; what this device deleted stays deleted (this device's tombstones).
    if(!savedNew)saved={shelf:saved.shelf,folders:saved.folders,deleted:[],ops:{},covers:{},meta:null};
    var localNewer=Math.max(Number(mark.at)||0,(changedMark&&changedMark.owner===id)?Number(changedMark.at)||0:0)>(Date.parse(save.savedAt||'')||0);
    var merged=localNewer?M.merge(local,saved):M.merge(saved,local);
    // The backup on this device joins in as well when the cloud backup was chosen: its shelf
    // can be newer than the cloud one's, and a merge only ever unions (per-item stamps and
    // this device's tombstones decide), so nothing the cloud copy has is lost either.
    var alt=window.__altLocalSave;
    if(alt&&alt!==save){
      try{
        var altSide=savedReaderSide(alt),altNew=M.isNew(altSide)||M.isNew({shelf:altSide.storedShelf,deleted:altSide.deleted,meta:altSide.meta});
        if(!altNew)altSide={shelf:altSide.shelf,folders:altSide.folders,deleted:[],ops:{},covers:{}};
        merged=M.merge(merged,altSide);
        diag.alt=alt.savedAt||'';
      }catch(e){}
    }
    if(!merged.ops)merged.ops={};
    for(var fi=0;fi<local.folders.length;fi++){var fname=local.folders[fi];if(!fname||fname==='未分類'||merged.folders.indexOf(fname)>=0)continue;merged.folders.push(fname);merged.ops[fname]={at:Date.now(),deleted:false};}
    var devOps=local.ops||{};
    for(var dname of Object.keys(devOps)){
      var dop=devOps[dname];
      if(!dop||!dop.deleted||dname==='未分類'||local.folders.indexOf(dname)>=0)continue;
      // A folder made again (on another device) after this device deleted it stays: only an older one goes. The
      // delete keeps its own time, so it never looks newer than it is.
      var mop=merged.ops[dname];if(mop&&!mop.deleted&&(Number(mop.at)||0)>(Number(dop.at)||0))continue;
      merged.shelf=merged.shelf.map(function(it){return it&&!it.bookId&&it.folder===dname?Object.assign({},it,{folder:'未分類',folderAt:Date.now()}):it;});
      merged.folders=merged.folders.filter(function(f){return f!==dname;});
      merged.ops[dname]={at:Number(dop.at)||Date.now(),deleted:true};
    }
    diag.shelf={saved:saved.shelf.length,device:local.shelf.length,merged:merged.shelf.length};
    diag.folders={saved:saved.folders.length,device:local.folders.length,merged:merged.folders.length};
    merged.meta=M.meta(merged.shelf,id);
    merged.changed=M.signature(merged)!==M.signature(saved);
    diag.merge='ok';
    return merged;
  }catch(e){diag.merge='error';console.warn('[save] shelf merge skipped',e);return null;}
}
// Texts this account had on this device that the restore is about to take away without a delete on record: kept aside (texts only,
// at most 30), so they can be put back from the shelf ("消えた長文を戻す"). Nothing is ever lost silently.
function keepLostReaderTexts(save,id,finalShelf,deleted){
  try{
    var M=window.ReaderShelfMerge,mark=readerJson(localStorage.getItem('aiglish_reader_local'));
    if(!M||!mark||mark.owner!==id||!Array.isArray(finalShelf))return;
    var before=readerJson(localStorage.getItem('myBookshelf'));
    if(!Array.isArray(before)||!before.length)return;
    var kept=new Set(M.idsOf(finalShelf)),texts=new Set(finalShelf.map(function(i){return i&&i.text;})),gone=new Set((Array.isArray(deleted)?deleted:[]).concat(readerJson(localStorage.getItem('aiglish_shelf_deleted'))||[]).map(function(t){return String(t&&t.id);}));
    var lost=before.filter(function(i){return i&&typeof i.text==='string'&&i.text&&!kept.has(String(i.id))&&!texts.has(i.text)&&!gone.has(String(i.id));});
    if(!lost.length)return;
    var held=readerJson(localStorage.getItem('aiglish_shelf_lost')),items=held&&held.owner===id&&Array.isArray(held.items)?held.items:[];
    lost.forEach(function(i){if(!items.some(function(h){return h.text===i.text;}))items.push({id:i.id,folder:i.folder||'',title:i.title||'無題',text:i.text,lostAt:Date.now()});});
    localStorage.setItem('aiglish_shelf_lost',JSON.stringify({owner:id,items:items.slice(-30)}));
  }catch(e){}
}
function writeReaderShelf(merged){
  var small=function(){try{localStorage.setItem('aiglish_shelf_deleted',JSON.stringify(merged.deleted));localStorage.setItem('aiglish_shelf_folder_ops',JSON.stringify(merged.ops));localStorage.setItem('aiglish_shelf_folder_covers',JSON.stringify(merged.covers||{}));localStorage.setItem('myFolders',JSON.stringify(merged.folders));}catch(e){}};
  small();
  try{localStorage.setItem('myBookshelf',JSON.stringify(merged.shelf));}
  catch(e){try{localStorage.setItem('myBookshelf',JSON.stringify(merged.shelf.map(function(item){var rest=Object.assign({},item);delete rest.aiAnalysisData;return rest;})));}catch(e2){return;}}
  try{localStorage.setItem('aiglish_shelf_meta',JSON.stringify(merged.meta));}catch(e){}
}
var readerMergeBackupQueued=false;
function mergeReaderMemory(state){
  try{
    var M=window.ReaderShelfMerge,local=localReaderSide(),current={shelf:(typeof myBookshelf!=='undefined'&&Array.isArray(myBookshelf))?myBookshelf:[],folders:(typeof myFolders!=='undefined'&&Array.isArray(myFolders))?myFolders:[],deleted:local.deleted||[],ops:local.ops,covers:local.covers||{}};
    var result=M.merge(state.merged,current);
    if(!result.ops)result.ops={};
    for(var fi2=0;fi2<current.folders.length;fi2++){var fname2=current.folders[fi2];if(!fname2||fname2==='未分類'||result.folders.indexOf(fname2)>=0)continue;result.folders.push(fname2);result.ops[fname2]={at:Date.now(),deleted:false};}
    var devOps2=local.ops||{};
    for(var dname2 of Object.keys(devOps2)){
      var dop2=devOps2[dname2];
      if(!dop2||!dop2.deleted||dname2==='未分類'||local.folders.indexOf(dname2)>=0)continue;
      var mop2=result.ops[dname2];if(mop2&&!mop2.deleted&&(Number(mop2.at)||0)>(Number(dop2.at)||0))continue; // made again later elsewhere
      result.shelf=result.shelf.map(function(it){return it&&!it.bookId&&it.folder===dname2?Object.assign({},it,{folder:'未分類',folderAt:Date.now()}):it;});
      result.folders=result.folders.filter(function(f){return f!==dname2;});
      result.ops[dname2]={at:Number(dop2.at)||Date.now(),deleted:true};
    }
    result.meta=M.meta(result.shelf,state.id);
    writeReaderShelf(result);
    // The cloud gets the merged shelf once (only when it differs from the backup in more than the order).
    if(state.merged.changed&&!readerMergeBackupQueued){readerMergeBackupQueued=true;setTimeout(function(){if(loginUid()===state.id)window.markReaderDataChanged&&window.markReaderDataChanged();},4000);}
    state.merged=Object.assign(result,{changed:state.merged.changed});
    return result;
  }catch(e){console.warn('[save] shelf merge skipped',e);return null;}
}
// The reader's bookshelf, folders and history on this device, when this account changed them
// after the backup being restored (reader-shelf.js stamps each change); otherwise null.
function newerReaderData(id,savedAt){
  try{
    var mark=JSON.parse(localStorage.getItem('aiglish_reader_local')||'null');
    var changed=JSON.parse(localStorage.getItem('aiglish_reader_changed')||'null');
    if(changed&&changed.owner===id&&(!mark||Number(changed.at)>Number(mark.at||0)))mark=changed;
    if(!mark||mark.owner!==id||!(Number(mark.at)>(Date.parse(savedAt||'')||0)))return null;
    var read=function(key){var value=JSON.parse(localStorage.getItem(key)||'null');return Array.isArray(value)?value:null;};
    return {textHistory:read('textHistory'),myBookshelf:read('myBookshelf'),myFolders:read('myFolders')};
  }catch(e){return null;}
}
async function autoLoadOnce() {
  var id=loginUid(); if(!id)return;
  if(window.__gameSaveLoadedFor===id)return;
  window.__gameSaveLoadedFor=id;
  // (10.326) At most 5 seconds: a read that never answers (it happens on a phone) kept the start at 88% for good. The list
  // of deleted books is read again next time (and this read, if it answers later, still merges in).
  if(window.LibraryState){var libraryTimer=0,timers=typeof setTimeout==='function';try{var libraryRead=window.LibraryState.loadCloud(id);await (timers?Promise.race([libraryRead,new Promise(function(_,reject){libraryTimer=setTimeout(function(){reject(new Error('削除の記録の読み込みに時間がかかっています'));},5000);})]):libraryRead);if(timers)clearTimeout(libraryTimer);if(loginUid()!==id)return;window.LibraryState.cleanLocal(id);}catch(e){if(timers)clearTimeout(libraryTimer);console.warn('[save] deletion history sync deferred',e);}}
  var cloudSave=null,localSave=null,save=null,cloudMarker=null;
  if(!window.__learningBootReady)window.StartupMonitor?.mark?.('full-save-parse');
  try{localSave=JSON.parse(localStorage.getItem(localKey(id))||'null');}catch(e){}
  try{cloudMarker=JSON.parse(localStorage.getItem(cloudMetaKey(id))||'null');}catch(e){}
  if(!cloudMarker){
    try{
      var fallbackMeta=JSON.parse(localStorage.getItem(localMetaKey(id))||'null');
      if(fallbackMeta&&fallbackMeta.source==='cloud')cloudMarker=fallbackMeta;
    }catch(e){}
  }
  var localTime=Date.parse(localSave&&localSave.savedAt||'')||0;
  var markedCloudTime=Date.parse(cloudMarker&&cloudMarker.savedAt||'')||0;
  // 端末保存に失敗してクラウドだけ成功した場合、古い端末セーブを優先しない。
  if(!localSave||markedCloudTime>localTime){
    try{cloudSave=await fetchCloudSave(id);}catch(e){console.warn('[save] cloud load failed',e);}
    save=cloudSave||localSave;
  }else{
    save=localSave;
  }
  window.__altLocalSave=(save&&localSave&&save!==localSave)?localSave:null;
  if(loginUid()!==id)return;
  if(save&&window.LibraryState)window.LibraryState.sanitizeSave(save,id);
  if(!window.__learningBootReady)window.StartupMonitor?.mark?.('textbook-restore');
  if(save&&window.TextbookFiles)await window.TextbookFiles.prepareRestore(save,id);
  if(loginUid()!==id)return;
  if(!window.__learningBootReady)window.StartupMonitor?.mark?.('save-storage-restore');
  try{var mk=JSON.parse(localStorage.getItem('aiglish_reader_local')||'null');window.__restoreDiag={src:cloudSave?'cloud':(save?'local':'none'),savedAt:save?save.savedAt:'',markAt:mk&&mk.at?new Date(mk.at).toISOString():''};}catch(e){}
  // (10.314) The device's data comes from this account's last start here (LIVE_OWNER), so it is newer than this device's
  // own full save: changes made after the last full save (the app swiped away before the next one) are kept, not rolled back.
  var liveFirst=!!(save&&save===localSave&&liveOwner()===id);
  window.__restoreLiveFirst=liveFirst;
  setLiveOwner('');
  restoreSaveStorage(save,id,liveFirst);
  if(save&&save.data&&save.data.memory){
    var memory=liveFirst?liveMemory(save.data.memory,id):save.data.memory;
    window.__pendingGameSaveMemory={id:id,savedAt:save.savedAt||'',data:memory};
    applySavedMemory(memory,id,save.savedAt);
  }
  if(loginUid()===id)setLiveOwner(id);
}
// Whose data this device holds now: set once an account's start here has put its save back, cleared while a restore runs
// and at logout. A short value: app-storage.js writes it to the browser's storage at once, so a swipe-away cannot lose it.
var LIVE_OWNER='aiglish_live_owner';
function liveOwner(){try{return localStorage.getItem(LIVE_OWNER)||'';}catch(e){return '';}}
function setLiveOwner(id){try{if(id)localStorage.setItem(LIVE_OWNER,id);else localStorage.removeItem(LIVE_OWNER);}catch(e){}}
window.__liveOwner=liveOwner;
// The backup's memory with this device's newer values where the device keeps them.
function liveMemory(memory,id){
  var out=Object.assign({},memory);
  var json=function(key){try{var v=localStorage.getItem(key);return v==null?undefined:JSON.parse(v);}catch(e){return undefined;}};
  var text=function(key){var v=localStorage.getItem(key);return v==null?undefined:v;};
  var put=function(field,value){if(value!==undefined&&value!==null)out[field]=value;};
  var exp=text('core_v4_totalExp');if(exp!==undefined&&isFinite(Number(exp)))put('totalExp',Number(exp));
  put('myName',text('core_v4_userName'));
  put('myTarget',text('core_v4_userTarget'));
  put('selectedTitle',text('core_v4_userTitle'));
  var friends=json('core_v4_friend_list');if(Array.isArray(friends))put('myFriendList',friends);
  // The stats: this device's, with each counter the larger of the two (Codex, PR #675: a counter can be counted in memory
  // and caught by the full save before the device's stats key is written), and the backup's
  // study-time ledger merged in (study-time keeps the larger of each source).
  var stats=json('core_v4_user_stats_'+id);
  if(stats&&typeof stats==='object'&&!Array.isArray(stats)){
    var saved=memory.userStats&&typeof memory.userStats==='object'?memory.userStats:{};
    stats=Object.assign({},stats);
    // (Codex, PR #678) Only the counts that only grow: the ones worked out from what exists now (words registered or
    // learned, friends, level) and the season lists (a season reset clears them) stay as the device has them.
    ['test_count','combo_max','high_score','mistake_count','delete_count','reader_open','flash_count','gold_spent'].forEach(function(k){var a=parseInt(stats[k],10)||0,b=parseInt(saved[k],10)||0;if(b>a)stats[k]=b;});
    try{if(saved.study_calendar_v2&&window.StudyTime&&loginUid()===id)window.StudyTime.mergeCloud(saved.study_calendar_v2);}catch(e){}
    put('userStats',stats);
  }
  var words=json('wordMemory');if(words&&typeof words==='object')put('wordMemory',words);
  // (The reader's shelf, folders and history: applySavedMemory decides by their own owner marks.)
  put('currentTextbook',text('core_v4_current_textbook_id'));
  // (10.331) The backup's word list belongs to the book open at that save. When this device has opened another book since,
  // that list must not come back as the open book's words (the owner saw one book's words under another's name).
  if(out.currentTextbook!==memory.currentTextbook){delete out.vocabList;}
  // Today's study time and the week (study-time.js rewrites these keys as it counts).
  var today=text('core_v4_study_today_secs');if(today!==undefined&&isFinite(parseInt(today,10)))put('todayStudySeconds',parseInt(today,10));
  var week=json('core_v4_study_weekly_log');if(Array.isArray(week))put('weeklyStudyMinutesLog',week);
  put('lastAccessDateStr',text('core_v4_study_last_date'));
  return out;
}
function openPanel() {
  closePanel();
  if(!uid())return;
  var m=document.createElement('div');m.id='fbsvModal';m.className='fbsv-modal';
  var last='未セーブ';try{var oldMeta=JSON.parse(localStorage.getItem(localMetaKey())||'null');if(oldMeta)last=oldMeta.savedAtDisplay||last;else{var old=JSON.parse(localStorage.getItem(localKey())||'null');if(old)last=old.savedAtDisplay||last;}}catch(e){}
  m.innerHTML='<div class="fbsv-card"><div class="fbsv-head"><div class="fbsv-title">💾 セーブ</div><button class="fbsv-close" id="fbsvClose">✕</button></div><div class="fbsv-row"><div><div class="fbsv-name">セーブデータ</div><div class="fbsv-date">最終保存: '+last+'</div></div><button class="fbsv-btn" id="fbsvSave">セーブする</button></div><div id="fbsvProgress" style="display:none;margin-top:12px"><div id="fbsvProgressText" style="font-size:11px;color:#fde68a;margin-bottom:6px">準備中 0%</div><div style="height:8px;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden"><div id="fbsvProgressFill" style="height:100%;width:0;background:linear-gradient(90deg,#00F0FF,#C084FC);transition:width .2s"></div></div></div><div class="fbsv-note">教材は自動で端末に保存し、本文は変更時だけクラウドへ送ります。理解度・メモなどは端末へ保存した後にクラウドへ同期します。利用上限・切断時は端末の記録と同期待ちを残します。クラウド未同期の間はサイトデータを削除せず、同じ端末で使ってください。</div></div>';
  document.body.appendChild(m);window.FileBackups?.attach(m);m.querySelector('#fbsvClose').onclick=closePanel;m.onclick=function(e){if(e.target===m)closePanel();};
  m.querySelector('#fbsvSave').onclick=async function(){var b=this;b.disabled=true;try{var result=await saveAll();b.textContent=result.cloudSaved?'保存完了':'端末に保存完了・クラウド同期待ち';if(!result.cloudSaved)window.queueBackgroundSave?.();}catch(e){progress(0,Date.now(),'保存失敗');b.textContent='もう一度試す';console.error(e);}finally{b.disabled=false;}};
}
// No header save button any more: saving is automatic and the file backup lives in データとバックアップ.
function ensureBtn(){var b=document.getElementById('headerSaveBtn'),h=document.querySelector('.app-header');if(b)b.remove();return null;if(!b&&h){b=document.createElement('button');b.id='headerSaveBtn';b.type='button';b.innerHTML='💾';b.style.cssText='position:absolute;right:16px;top:50%;transform:translateY(-50%);width:36px;height:36px;border-radius:8px;background:rgba(255,255,255,.05);border:1px solid rgba(0,240,255,.4);color:#00F0FF;font-size:16px;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:1001;';h.appendChild(b);}return b;}
document.addEventListener('click',function(e){var t=e.target;if(t&&t.closest&&t.closest('#headerSaveBtn')){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();openPanel();}},true);
window.onBeforeAppLoad(autoLoadOnce);
function restorePendingSaveMemory(){
  ensureBtn();
  var pending=window.__pendingGameSaveMemory;
  if(!pending)return;
  if(!window.__learningBootReady)window.StartupMonitor?.mark?.('saved-books-restore');
  if(window.LibraryState)window.LibraryState.sanitizeSave({memory:pending.data},pending.id);
  applySavedMemory(pending.data,pending.id,pending.savedAt);
  var restoredSuccessfully=true;
  try{
    var bookKey=pending.data.vocabBookKey||((typeof currentTextbook!=='undefined'&&currentTextbook)?currentTextbook:'default');
    if(pending.data.vocabBookDeleted)bookKey=null;
    // セーブ時に編集されていた全教材を復元する。現在開いている1冊だけではなく、
    // セーブ前に切り替えた教材の追加・削除・理解度も対象にする。
    if(pending.data.vocabBooks&&typeof pending.data.vocabBooks==='object'){
      window.__manualVocabDrafts=window.__manualVocabDrafts||{};
      Object.keys(pending.data.vocabBooks).forEach(function(savedBookKey){
        var savedBook=pending.data.vocabBooks[savedBookKey]||{};
        var fullSaveMs=window.__vocabSavedAtMs(savedBook.savedAt||pending.savedAt);
        var localDraft=null;
        try{localDraft=JSON.parse(localStorage.getItem(window.__manualVocabLocalKey(savedBookKey))||'null');}catch(e){}
        localDraft=window.__mergeNewestLocalVocabProgress(savedBookKey,localDraft);
        var localMs=window.__vocabSavedAtMs(localDraft&&localDraft.savedAt);
        var chosen=(localDraft&&localMs>fullSaveMs)?localDraft:savedBook;
        chosen=chosen.masterRef&&!Array.isArray(chosen.master)?chosen:(window.VocabMaster.resolve(savedBookKey,chosen)||{progress:chosen.progress,savedAt:chosen.savedAt});
        // 下書き作成の直前にアプリが終了しても、先に同期保存された理解度本体は残る。
        // 下書きの有無にかかわらず、この専用スナップショットを最後に比較する。
        try{
          var directProgressKey=window.getVocabProgressStorageKey(savedBookKey);
          var directProgressMs=parseInt(localStorage.getItem(directProgressKey+'__ts')||'0')||0;
          var chosenMsBeforeDirect=window.__vocabSavedAtMs(chosen&&chosen.savedAt)||fullSaveMs;
          if(directProgressMs>chosenMsBeforeDirect){
            var directProgress=JSON.parse(localStorage.getItem(directProgressKey)||'{}');
            chosen=JSON.parse(JSON.stringify(chosen||{}));
            chosen.progress=directProgress&&typeof directProgress==='object'?directProgress:{};
            chosen.savedAt=new Date(directProgressMs).toISOString();
          }
        }catch(e){}
        if(chosen.progress&&typeof window.getVocabProgressStorageKey==='function'){
          var chosenMs=window.__vocabSavedAtMs(chosen.savedAt)||fullSaveMs;
          if(window.LearningData)chosen.progress=window.LearningData.restore(savedBookKey,chosen.progress);
          localStorage.setItem(window.getVocabProgressStorageKey(savedBookKey),JSON.stringify(chosen.progress));
          if(chosenMs)localStorage.setItem(window.getVocabProgressStorageKey(savedBookKey)+'__ts',String(chosenMs));
          if(savedBookKey===bookKey)currentUserVocabProgress=JSON.parse(JSON.stringify(chosen.progress));
        }
        // Retain only the open book as objects. Older saves contain every book's
        // full master: expanding these into three caches at login multiplies
        // memory before Safari can paint. A durable per-book draft preserves
        // unopened books and is resolved by the normal loader on demand.
        if(savedBookKey===bookKey){
          window.__manualVocabDrafts[savedBookKey]=JSON.parse(JSON.stringify(chosen));
          if(Array.isArray(chosen.master)){
            if(typeof textbooksCacheMap!=='undefined')textbooksCacheMap[savedBookKey]=chosen.master;
            localStorage.setItem('core_v4_cache_'+savedBookKey,JSON.stringify(chosen.master));
            localStorage.setItem('core_v4_custom_words_'+pending.id+'_'+savedBookKey,JSON.stringify(chosen.master));
          }
        }else{
          localStorage.setItem(window.__manualVocabLocalKey(savedBookKey),JSON.stringify(chosen));
        }
      });
    }
    // 単語帳本体もユーザー用キャッシュへ戻す。vocabList だけを戻すと、
    // 次の教材ロードで共有キャッシュに置き換わり、追加・編集した単語が消えていた。
    if(bookKey&&Array.isArray(pending.data.vocabMaster)){
      var restoredMaster=pending.data.vocabMaster;
      var currentDraft=window.__manualVocabDrafts&&window.__manualVocabDrafts[bookKey];
      if(currentDraft&&Array.isArray(currentDraft.master)&&window.__vocabSavedAtMs(currentDraft.savedAt)>window.__vocabSavedAtMs(pending.savedAt)){
        restoredMaster=currentDraft.master;
      }
      var safeMaster=window.VocabMaster.resolve(bookKey,{master:restoredMaster,emptyConfirmed:pending.data.vocabEmptyConfirmed===true});
      if(!safeMaster)throw new Error('空の教材バックアップの復元を中止しました');
      restoredMaster=safeMaster.master;
      if(typeof textbooksCacheMap!=='undefined')textbooksCacheMap[bookKey]=restoredMaster;
      localStorage.setItem('core_v4_cache_'+bookKey,JSON.stringify(restoredMaster));
      localStorage.setItem('core_v4_custom_words_'+pending.id+'_'+bookKey,JSON.stringify(restoredMaster));
      // (10.331) Only the open book's list becomes the words in memory; another book's is kept in its own storage above.
      if(bookKey===((typeof currentTextbook!=='undefined'&&currentTextbook)||'default')){vocabList=(typeof window.migrateVocabData==='function')?window.migrateVocabData(restoredMaster):restoredMaster;window.markVocabListBook&&window.markVocabListBook(vocabList,bookKey);}
    }
    // 保存時に確定した理解度を使う。起動途中で読み込まれた古い vocabList から
    // 再抽出すると巻き戻るため、vocabProgress がある場合は再抽出しない。
    // (10.331) The save's progress belongs to its book (bookKey). It becomes the progress in memory only when that book is
    // the open one; for another book it is kept in that book's own storage, and the open book's ○✕ are left alone.
    var openBook=bookKey===((typeof currentTextbook!=='undefined'&&currentTextbook)||'default'),bookProgress=null;
    if(bookKey&&pending.data.vocabProgress&&typeof pending.data.vocabProgress==='object'){
      var pendingMs=window.__vocabSavedAtMs(pending.savedAt);
      var currentProgressKey=window.getVocabProgressStorageKey(bookKey);
      var currentLocalMs=parseInt(localStorage.getItem(currentProgressKey+'__ts')||'0')||0;
      if(currentLocalMs<=pendingMs){
        bookProgress=window.LearningData?window.LearningData.restore(bookKey,pending.data.vocabProgress):pending.data.vocabProgress;
      }else{
        try{bookProgress=JSON.parse(localStorage.getItem(currentProgressKey)||'{}')||{};}catch(e){bookProgress={};}
      }
      if(openBook){currentUserVocabProgress=bookProgress;if(typeof window.applyUserProgressToVocabList==='function')window.applyUserProgressToVocabList();}
    }else if(bookKey&&openBook&&typeof window.extractUserProgressFromVocabList==='function'){
      currentUserVocabProgress=window.extractUserProgressFromVocabList();
    }
    if(openBook)bookProgress=currentUserVocabProgress;
    if(bookKey&&bookProgress&&typeof window.getVocabProgressStorageKey==='function'){
      var finalProgressKey=window.getVocabProgressStorageKey(bookKey);
      var existingMs=parseInt(localStorage.getItem(finalProgressKey+'__ts')||'0')||0;
      var restoredMs=window.__vocabSavedAtMs(pending.savedAt);
      // 古い統合セーブの日時で、新しい理解度の日時を戻さない。
      if(existingMs<=restoredMs){
        if(window.LearningData)bookProgress=window.LearningData.restore(bookKey,bookProgress||{});
        if(openBook)currentUserVocabProgress=bookProgress;
        localStorage.setItem(finalProgressKey,JSON.stringify(bookProgress||{}));
        if(restoredMs)localStorage.setItem(finalProgressKey+'__ts',String(restoredMs));
      }
    }
    if(window.LearningData&&bookKey&&(currentTextbook||'default')===bookKey){currentUserVocabProgress=window.LearningData.read(bookKey);if(typeof window.applyUserProgressToVocabList==='function')window.applyUserProgressToVocabList();}
  }catch(e){restoredSuccessfully=false;console.warn('[save] vocab progress restore failed',e);}
  try{if(typeof window.applyProfileToUi==='function')window.applyProfileToUi();}catch(e){}
  try{if(typeof window.renderVocabList==='function')window.renderVocabList();}catch(e){}
  try{if(typeof window.renderLeaderboard==='function')window.renderLeaderboard();}catch(e){}
  try{if(typeof window.renderBookshelf==='function')window.renderBookshelf();}catch(e){}
  if(restoredSuccessfully&&window.__pendingGameSaveMemory===pending)window.__pendingGameSaveMemory=null;
}
window.onAppLoaded(restorePendingSaveMemory);

// File restoration shares the same timestamp-aware learning recovery path and performs no cloud fetch.
window.__restoreLearningFile=async function(save,id){
 if((myId||'GUEST-000')!==id||(localStorage.getItem('core_v4_userId')&&localStorage.getItem('core_v4_userId')!==id)||window.__learningBootReady!==true||!window.LearningData.canSave(currentTextbook))throw Error('読み込みが終わってから同じアカウントで復元してください。');
 window.__captureManualVocabDraft();
 if(window.LibraryState)window.LibraryState.sanitizeSave(save,id);
 var memory=save.data.memory||{};
 if(memory.userStats){var ledger=window.StudyTimeModel.mergeCurrent(window.StudyTime.snapshot(),memory.userStats.study_calendar_v2);memory.userStats={...userStats,...memory.userStats,study_calendar_v2:ledger};}
 if(Array.isArray(memory.textbooksPool))memory.textbooksPool=Array.from(new Map([...memory.textbooksPool,...textbooksPool].map(book=>[book.id,book])).values());
 // A restored file replaces the reader's data on this device too.
 try{localStorage.removeItem('aiglish_reader_local');}catch(e){}
 restoreSaveStorage(save,id);
 window.switchTab('vocab');window.__pendingGameSaveMemory={id:id,savedAt:save.savedAt,data:memory};restorePendingSaveMemory();
 if(window.__pendingGameSaveMemory)throw Error('復元の一部が完了していません。元のファイルを保管して再試行してください。');
 window.StudyTime.init();window.syncRankingMetrics();window.showVocabLibrarySelection();
 var restored={slot:SLOT,savedAt:new Date().toISOString(),savedAtDisplay:nowDisplay(),data:collectAll()};localStorage.setItem(localKey(id),JSON.stringify(restored));localStorage.setItem(localMetaKey(id),JSON.stringify({savedAt:restored.savedAt,savedAtDisplay:restored.savedAtDisplay,source:'local'}));await markCloudPending(id);
 await window.AppStorage?.flush();window.queueBackgroundSave?.();return true;
};
if(document.readyState!=='loading')setTimeout(ensureBtn,400);else document.addEventListener('DOMContentLoaded',function(){setTimeout(ensureBtn,400);});
console.log('☁️ 単一セーブ＋ログイン時自動ロード適用完了');
})();
