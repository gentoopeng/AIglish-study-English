// Static backgrounds: a bounded, shared gallery; dialogs and previews are mounted on demand.
(function(){
'use strict';
const owner=()=>typeof myId==='string'&&myId?myId:'GUEST-000',key=id=>'aiglish_app_background_'+id,catalogKey=id=>'aiglish_app_background_catalog_'+id;
const picker=document.getElementById('backgroundPickerTemplate').content.firstElementChild;
const slides=picker.querySelector('#backgroundPickerSlides');
// Static assets are available to every account without a Firestore image read.
const bundled=[
 {id:'bundled-classroom',image:'assets/background-classroom.webp',preview:'assets/background-classroom-preview.webp',position:30,bundled:true},
 {id:'bundled-mountain-lake',image:'assets/background-mountain-lake.webp',preview:'assets/background-mountain-lake-preview.webp',position:50,bundled:true},
 {id:'bundled-winter-terrace',image:'assets/background-winter-terrace.webp',preview:'assets/background-winter-terrace-preview.webp',position:60,bundled:true},
 {id:'bundled-night-cafe',image:'assets/background-night-cafe.webp',preview:'assets/background-night-cafe-preview.webp',position:40,bundled:true}
,
 {id:'bundled-added-1',image:'assets/background-added-1.webp',preview:'assets/background-added-1-preview.webp',position:50,bundled:true},
 {id:'bundled-added-2',image:'assets/background-added-2.webp',preview:'assets/background-added-2-preview.webp',position:50,bundled:true},
 {id:'bundled-added-3',image:'assets/background-added-3.webp',preview:'assets/background-added-3-preview.webp',position:50,bundled:true},
 {id:'bundled-added-4',image:'assets/background-added-4.webp',preview:'assets/background-added-4-preview.webp',position:50,bundled:true},
 {id:'bundled-added-5',image:'assets/background-added-5.webp',preview:'assets/background-added-5-preview.webp',position:50,bundled:true}
].map(Object.freeze);
const empty=()=>({mode:'default',selected:'',backgrounds:[],updatedAt:0});
const validImage=value=>typeof value==='string'&&value.length<=1000000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(value);
const focus=value=>Math.max(0,Math.min(100,Number.isFinite(Number(value))?Number(value):30));
let account='',settings=empty(),saveRevision=0,loadedPreferences,loadedCatalog,loadedShared;
let backgroundUrl='',backgroundSource='',previewFrame=0;
const previews=new Map(),previewCache=new Map();
const label=item=>item.id==='default'?'いつもの背景':'背景 '+(settings.backgrounds.indexOf(item)+1);
const selected=()=>settings.backgrounds.find(item=>item.id===settings.selected);
function message(text){picker.querySelector('#backgroundPickerStatus').textContent=text;}
function read(id){
 try{
  const preferences=JSON.parse(localStorage.getItem(key(id))||'null');
  const catalog=JSON.parse(localStorage.getItem(catalogKey(id))||'null');
  // A missing preference must not hide the independently durable photo catalogue.
  const value=preferences||catalog||{};
  const entries=catalog&&Array.isArray(catalog.backgrounds)?catalog.backgrounds:value.backgrounds;
  const backgrounds=[],ids=new Set();
  for(const item of Array.isArray(entries)?entries.slice(0,12):[]){
   if(!item||typeof item.id!=='string'||ids.has(item.id)||!validImage(item.image))continue;
   ids.add(item.id);backgrounds.push({id:item.id==='legacy-photo'?'legacy-photo-'+encodeURIComponent(id):item.id,name:String(item.name||'背景').slice(0,24),image:item.image,preview:validImage(item.preview)?item.preview:'',position:focus(item.position)});
  }
  // Keep the previously registered photo without writing or resetting anything during startup.
  if(!backgrounds.length&&validImage(value.image))backgrounds.push({id:'legacy-photo-'+encodeURIComponent(id),name:'選んだ写真',image:value.image,preview:'',position:focus(value.position)});
  const shared=window.BackgroundCatalog?.readCache();
  if(shared){const privateItems=backgrounds.filter(item=>!shared.knownIds.includes(item.id));backgrounds.splice(0,backgrounds.length,...shared.backgrounds,...privateItems);}
  const dynamic=backgrounds.filter(item=>!bundled.some(asset=>asset.id===item.id));
  // The app's own backgrounds the 運営 hid for everyone (10.252) are left out; a player's choice of one stays saved, and
  // the usual background shows until it is brought back.
  const hidden=new Set(shared?.hiddenBundled||[]);
  backgrounds.splice(0,backgrounds.length,...bundled.filter(asset=>!hidden.has(asset.id)),...dynamic);
  const wanted=value.selected==='legacy-photo'?'legacy-photo-'+encodeURIComponent(id):value.selected;
  const chosen=backgrounds.find(item=>item.id===wanted)||(!wanted?dynamic[0]:null);
  return {mode:value.mode==='photo'&&chosen?'photo':'default',selected:chosen?.id||value.selected||'',backgrounds,updatedAt:Number(value.updatedAt)||0};
 }catch(error){message('背景設定を読み取れませんでした。');return {...empty(),backgrounds:[...bundled]};}
}
// Revocable URLs release obsolete photo resources on switches and suspension.
function photoUrl(data){const binary=atob(data.slice(data.indexOf(',')+1)),bytes=new Uint8Array(binary.length);for(let index=0;index<binary.length;index++)bytes[index]=binary.charCodeAt(index);return URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));}
let renderToken=0;
function releaseBackground(){renderToken++;document.documentElement.style.setProperty('--app-background-image','none');if(backgroundUrl)URL.revokeObjectURL(backgroundUrl);backgroundUrl='';backgroundSource='';}
// The startup splash and the login screen show the background last used on this device: a bundled
// asset by its path, a photo as a small copy (under 60KB, so it stays in localStorage).
const splashKey='aiglish_splash_background';let splashFor='';
function keepSplash(url,owned,position,id){
 // A photo is copied once per choice (its blob URL changes on every render); a newer render wins.
 const mark=(owned?id:url)+'|'+position;if(splashFor===mark)return;splashFor=mark;const token=renderToken;
 const write=src=>{try{const old=JSON.parse(localStorage.getItem(splashKey)||'null');if(old&&old.src===src&&old.position===position)return;localStorage.setItem(splashKey,JSON.stringify({src,position}));document.documentElement.style.setProperty('--splash-image','url("'+src+'")');document.documentElement.style.setProperty('--splash-position',position+'% center');}catch{}};
 if(!owned){if(/^assets\/[\w.-]+\.webp$/.test(url))write(url);return;}
 const image=new Image();image.onload=()=>{if(token!==renderToken)return;try{const w=Math.min(540,image.naturalWidth||540),h=Math.round(w*(image.naturalHeight||1)/(image.naturalWidth||1)),canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;canvas.getContext('2d').drawImage(image,0,0,w,h);for(const q of [.6,.45,.3]){const data=canvas.toDataURL('image/jpeg',q);if(data.length<60000){write(data);break;}}canvas.width=canvas.height=0;}catch{}};image.src=url;
}
function showBackground(url,owned){
 const previous=backgroundUrl;backgroundUrl=owned?url:'';
 document.documentElement.style.setProperty('--app-background-image','url("'+url+'")');
 const item=settings.mode==='photo'?selected():null;keepSplash(url,owned,item?item.position:50,item?item.id:'default');
 if(previous&&previous!==url)URL.revokeObjectURL(previous);
}
function renderBackground(item){
 if(document.hidden||document.documentElement.classList.contains('pwa-recovery-rendering')){releaseBackground();return;}
 const source=item?item.image:'default';if(source===backgroundSource)return;
 backgroundSource=source;const token=++renderToken;
 if(!item||item.bundled){showBackground(item?item.image:'assets/background-night.webp',false);return;}
 // Photos are shown from a screen-sized copy, never decoded at full resolution.
 const ready=window.BackgroundRenderCache?window.BackgroundRenderCache.url(item.image):Promise.resolve(photoUrl(item.image));
 ready.catch(()=>photoUrl(item.image)).then(url=>{if(token!==renderToken){URL.revokeObjectURL(url);return;}showBackground(url,true);});
}
function apply(){
 const item=settings.mode==='photo'?selected():null;renderBackground(item);
 document.documentElement.style.setProperty('--app-background-position',item?item.position+'% center':'center');
 slides.querySelectorAll('[data-background]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.background===(item?item.id:'default'))));
 const headerButton=document.getElementById('headerBackgroundButton');if(headerButton)headerButton.setAttribute('aria-label','背景を選ぶ：'+(item?label(item):'いつもの背景'));
 const menuValue=document.getElementById('backgroundMenuValue');if(menuValue)menuValue.textContent=item?label(item):'いつもの背景';
 const menuButton=document.getElementById('backgroundMenuButton');if(menuButton)menuButton.setAttribute('aria-label','背景：'+(item?label(item):'いつもの背景')+'。押すと選べます');
}
function load(){
 const next=owner();if(account!==next){account=next;saveRevision++;if(picker.open)picker.close();loadedPreferences=undefined;loadedCatalog=undefined;loadedShared=undefined;previewCache.clear();message('');}
 const preferences=localStorage.getItem(key(account)),catalog=localStorage.getItem(catalogKey(account));
 const shared=localStorage.getItem(window.BackgroundCatalog.cacheKey);
 if(preferences!==loadedPreferences||catalog!==loadedCatalog||shared!==loadedShared){if(shared!==loadedShared)previewCache.clear();settings=read(account);loadedPreferences=preferences;loadedCatalog=catalog;loadedShared=shared;}apply();
 if(document.documentElement.classList.contains('pwa-recovery-rendering'))message('前回の終了を確認できなかったため、背景を一時停止しています。選び直すと再表示します。');
}
async function save(next,success='背景を保存しました。'){
 const id=account,token=++saveRevision;next.updatedAt=Math.max(Date.now(),settings.updatedAt+1);message('保存しています…');
 try{
  // Selecting a photo writes only small preferences, not the entire image gallery.
  if(!window.BackgroundCatalog.readCache()&&!localStorage.getItem(catalogKey(id)))localStorage.setItem(catalogKey(id),JSON.stringify({backgrounds:next.backgrounds.filter(item=>!item.bundled),mode:next.mode,selected:next.selected,updatedAt:next.updatedAt}));
  localStorage.setItem(key(id),JSON.stringify({mode:next.mode,selected:next.selected,updatedAt:next.updatedAt}));settings=next;loadedPreferences=localStorage.getItem(key(id));loadedCatalog=localStorage.getItem(catalogKey(id));apply();
  if(window.AppStorage)await window.AppStorage.flush();
  if(owner()!==id||token!==saveRevision)return false;
  message(success);window.queueBackgroundSave?.();return true;
 }catch(error){if(owner()===id&&token===saveRevision)message('保存できませんでした。'+error.message);console.warn('背景設定の保存に失敗しました',error);return false;}
}
function releasePreview(button){
 const resource=previews.get(button);if(!resource)return;
 previews.delete(button);button.querySelector('img').removeAttribute('src');if(resource.url)URL.revokeObjectURL(resource.url);
}
function releasePreviews(){
 if(previewFrame){cancelAnimationFrame(previewFrame);previewFrame=0;}
 for(const button of [...previews.keys()])releasePreview(button);
}
async function showPreview(button){
 if(previews.has(button))return;
 const resource={url:''};previews.set(button,resource);
 const current=()=>picker.open&&previews.get(button)===resource;
 try{
  const item=button._backgroundItem;let source=item.preview;
  if(item.bundled){if(current())button.querySelector('img').src=item.preview;return;}
  if(item.id==='default'){if(current())button.querySelector('img').src='assets/background-night-preview.webp';return;}
  if(!source){
   source=previewCache.get(item.image);
   if(!source){const blob=await (await fetch(item.image)).blob();if(!current())return;source=await window.ProfileImages.imageFile(blob,320,'image/jpeg',current,.5);if(!current())return;previewCache.set(item.image,source);}
  }
  if(!current())return;resource.url=photoUrl(source);button.querySelector('img').src=resource.url;
 }catch(error){if(current())message('プレビューを表示できませんでした。背景は削除していません。');}
}
function visiblePreviews(){
 if(!picker.open||document.hidden)return;
 const viewport=slides.getBoundingClientRect(),center=(viewport.left+viewport.right)/2;
 const candidates=[...slides.children].map(button=>({button,rect:button.getBoundingClientRect()})).filter(({rect})=>rect.right>viewport.left&&rect.left<viewport.right).sort((a,b)=>Math.abs((a.rect.left+a.rect.right)/2-center)-Math.abs((b.rect.left+b.rect.right)/2-center));
 const visible=new Set(candidates.slice(0,3).map(item=>item.button));
 for(const button of [...previews.keys()])if(!visible.has(button))releasePreview(button);
 for(const button of visible)showPreview(button);
}
slides.addEventListener('scroll',()=>{if(!previewFrame)previewFrame=requestAnimationFrame(()=>{previewFrame=0;visiblePreviews();});},{passive:true});
function card(item){
 const button=document.createElement('button');button.type='button';button.className='background-preview';button.dataset.background=item.id;button.setAttribute('aria-label',label(item));button._backgroundItem=item;
 const image=document.createElement('img');image.alt='';image.decoding='async';image.style.objectPosition=item.position+'% center';button.append(image);return button;
}
// The picker is opened from the settings dialog's 背景 row (the header button was
// retired in 10.241); the function is also exposed for tests and other entrances.
function openPicker(){
 load();releasePreviews();slides.replaceChildren(card({id:'default',position:50}),...settings.backgrounds.map(card));
 // Portrait previews match the current phone viewport rather than stretching landscape photos.
 picker.style.setProperty('--preview-ratio',innerWidth+'/'+innerHeight);document.body.append(picker);picker.showModal();apply();
 refreshShared();
 const current=slides.querySelector('[aria-pressed="true"]');if(current)slides.scrollLeft+=current.getBoundingClientRect().left-slides.getBoundingClientRect().left-(slides.clientWidth-current.offsetWidth)/2;visiblePreviews();
}
window.openBackgroundPicker=openPicker;
const headerButton=document.getElementById('headerBackgroundButton');if(headerButton)headerButton.onclick=openPicker;
document.getElementById('backgroundMenuButton')?.addEventListener('click',openPicker);
slides.onclick=event=>{
 const button=event.target.closest('[data-background]');if(!button||!slides.contains(button))return;
 if(owner()!==account){load();return;}
 document.documentElement.classList.remove('pwa-recovery-rendering');window.RenderSafety?.resumePhoto();
 save({...settings,mode:button.dataset.background==='default'?'default':'photo',selected:button.dataset.background==='default'?settings.selected:button.dataset.background});
};
picker.querySelector('#backgroundPickerClose').onclick=()=>picker.close();
// (The close event comes a moment after closing: when the picker was opened again in between, it is left as it is.)
picker.addEventListener('close',()=>{if(picker.open)return;releasePreviews();slides.replaceChildren();picker.remove();});
function redraw(){load();if(picker.open){releasePreviews();slides.replaceChildren(card({id:'default',position:50}),...settings.backgrounds.map(card));apply();visiblePreviews();}}
async function refreshShared(force=false){try{await window.BackgroundCatalog.refresh(force);}catch(error){message('共有背景を更新できませんでした。保存済みの背景を表示しています。');}}
window.addEventListener('background-catalog-changed',redraw);
window.onAppLoaded(()=>{load();refreshShared();});const toggle=window.toggleSidebar;window.toggleSidebar=function(open){if(open)load();return toggle.apply(this,arguments);};
window.addEventListener('pagehide',()=>{releasePreviews();releaseBackground();});
window.addEventListener('pageshow',()=>{apply();visiblePreviews();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){releasePreviews();releaseBackground();}else{apply();visiblePreviews();refreshShared();}});
window.BundledBackgrounds=bundled;
window.addEventListener('storage',event=>{if(event.key===key(owner())||event.key===catalogKey(owner())||event.key===window.BackgroundCatalog.cacheKey)redraw();});load();
})();
