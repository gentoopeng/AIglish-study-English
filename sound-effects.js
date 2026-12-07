// Two lazy media channels share one context; no autoplay, preload sweep or cloud reads.
(function(){
'use strict';
const key='aiglish_sound_settings',files={menu:'menu',tap:'tap',confirm:'confirm',back:'back',navigate:'navigate',open:'open','swipe-right':'swipe-right','swipe-left':'swipe-left'};
const musicKey='aiglish_music_settings';
// The app's own songs; the 運営 can take them out of everyone's list and add songs (media-catalog.js, 10.252).
const builtins=[['hitohira','sokoniai wo hitohira'],['in-that-mood','In That Mood'],['in-that-mood-narr','In That Mood — Narr'],['let-it-happen','Let It Happen'],['let-it-happen-narr','Let It Happen — Narr'],['haru-slow','Haru Ha Utatane — Slow'],['haru-fast','Haru Ha Utatane — Fast']].map(([id,title])=>Object.freeze({id,title}));
window.MusicTracks=Object.freeze({builtins,visible:()=>visibleTracks()});
// The songs a player can choose now: the app's own not hidden, then the added ones.
function visibleTracks(){const c=window.MediaCatalog?.cached(),hidden=new Set(c?.hiddenTracks||[]);return [...builtins.filter(t=>!hidden.has(t.id)).map(t=>({...t,builtin:true})),...(c?.tracks||[]).map(t=>({id:t.id,title:t.title,builtin:false}))];}
// The song to play: the one chosen if it is still in the list, else the first one. The choice itself is kept as it was
// (a song hidden for a while comes back when it is restored; an added song is kept before the list is read).
function effectiveTrack(){const list=visibleTracks();return list.find(t=>t.id===musicSettings.track)||list[0]||null;}
let settings={enabled:true,volume:.3},musicSettings={enabled:false,volume:.2,track:builtins[0].id},player=null,music=null,context=null,gain=null,musicGain=null,last=-Infinity,unlocked=false,musicId='',musicUrl='',musicToken=0,musicReady=false;
function suspend(){if((player&&!player.paused)||(music&&!music.paused))return;if(context?.state==='running')context.suspend().catch(()=>{});}
function setVolume(){if(gain)gain.gain.value=settings.volume;else if(player)player.volume=settings.volume;}
function createPlayer(volume,loop){
 const media=new Audio();media.preload='none';media.loop=loop;
 let node=null;
 const AudioContext=window.AudioContext||window.webkitAudioContext;
 // Both channels share one lazy context; iOS volume uses separate GainNodes.
 try{if(!context&&AudioContext)context=new AudioContext();if(context){node=context.createGain();context.createMediaElementSource(media).connect(node);node.connect(context.destination);node.gain.value=volume;media.volume=1;}else media.volume=volume;}catch{media.volume=volume;}
 media.addEventListener('ended',()=>{if(media.ended)suspend();});
 media.addEventListener('error',()=>{if(media.error){media.pause();suspend();}});
 return {media,node};
}
function initialize(){const channel=createPlayer(settings.volume,false);player=channel.media;gain=channel.node;}
function releaseUrl(){if(musicUrl){URL.revokeObjectURL(musicUrl);musicUrl='';}}
function stopMusic(release=false){if(!music)return;music.pause();if(release){musicToken++;music.removeAttribute('src');music.load();musicId='';musicReady=false;releaseUrl();}suspend();}
function musicNote(text){const note=document.getElementById('musicTrackNote');if(note){note.textContent=text;note.hidden=!text;}}
// A play refused (iOS, after a song read from the cloud): the next tap anywhere starts it.
let waitingTap=false;
function playLater(){if(waitingTap)return;waitingTap=true;musicNote('タップで再生します');document.addEventListener('pointerdown',()=>{waitingTap=false;musicNote('');playMusic();},{once:true,capture:true});}
// Only a play the browser refused (no tap yet) waits for a tap; one cut short by a change of song does not.
function start(){if(!musicReady)return;if(context?.state==='suspended')context.resume().catch(()=>{});if(music.paused){const token=musicToken,pending=music.play();pending?.catch(error=>{if(token!==musicToken||!music.paused)return;suspend();if(error?.name==='NotAllowedError'&&musicId&&musicSettings.enabled)playLater();});}}
function playMusic(){
 if(!unlocked||!musicSettings.enabled||musicSettings.volume===0||document.hidden)return;
 try{
  const track=effectiveTrack();
  if(!track){stopMusic(true);musicNote('選べる曲がありません');return;}
  if(!music){const channel=createPlayer(musicSettings.volume,true);music=channel.media;musicGain=channel.node;}
  if(musicGain)musicGain.gain.value=musicSettings.volume;else music.volume=musicSettings.volume;
  // Resumed inside the tap even when the song is still to be read (iOS allows play only from a tap).
  if(context?.state==='suspended')context.resume().catch(()=>{});
  if(musicId===track.id){start();return;}
  music.pause();musicId=track.id;const token=++musicToken;
  if(track.builtin){releaseUrl();music.src=new URL('assets/music/'+track.id+'.mp3',document.baseURI).href;musicReady=true;musicNote('');start();return;}
  // Until the song is read, nothing plays (not the previous song still loaded, even on a tap).
  musicReady=false;music.removeAttribute('src');music.load();releaseUrl();
  musicNote('曲を読み込んでいます…');
  window.MediaCatalog.blobOf(track.id).then(blob=>{
   if(token!==musicToken)return;
   releaseUrl();musicUrl=URL.createObjectURL(blob);music.src=musicUrl;musicReady=true;musicNote('');start();
  },error=>{if(token!==musicToken)return;musicId='';musicNote(error.message);});
 }catch{stopMusic();}
}
function renderMusic(){
 const enabled=document.getElementById('musicEnabled'),volume=document.getElementById('musicVolume'),track=document.getElementById('musicTrack');
 enabled.checked=musicSettings.enabled;volume.value=String(Math.round(musicSettings.volume*100));volume.disabled=!musicSettings.enabled;
 // The choices: what is in the list now (titles as text).
 const list=visibleTracks(),now=effectiveTrack();
 if(track.dataset.list!==JSON.stringify(list)){track.replaceChildren(...list.map(t=>{const o=document.createElement('option');o.value=t.id;o.textContent=t.title;return o;}));track.dataset.list=JSON.stringify(list);}
 track.value=now?now.id:'';track.disabled=!list.length;
 document.getElementById('musicVolumeValue').textContent=volume.value+'%';
}
function readMusic(){try{const saved=JSON.parse(localStorage.getItem(musicKey)||'null');musicSettings={enabled:saved?.enabled===true,volume:Number.isFinite(saved?.volume)?Math.max(0,Math.min(1,saved.volume)):.2,track:typeof saved?.track==='string'&&/^[a-z0-9-]{1,40}$/.test(saved.track)?saved.track:builtins[0].id};}catch{}renderMusic();if(!musicSettings.enabled||musicSettings.volume===0)stopMusic(true);else if(music&&musicId&&musicId!==effectiveTrack()?.id)stopMusic(true);}
function saveMusic(){try{localStorage.setItem(musicKey,JSON.stringify(musicSettings));}catch{}renderMusic();if(!musicSettings.enabled||musicSettings.volume===0)stopMusic(true);else playMusic();}
const musicEnabled=document.getElementById('musicEnabled'),musicVolume=document.getElementById('musicVolume'),musicTrack=document.getElementById('musicTrack');
musicEnabled.addEventListener('change',event=>{if(event.isTrusted)unlocked=true;musicSettings.enabled=musicEnabled.checked;saveMusic();});
musicTrack.addEventListener('change',event=>{if(event.isTrusted)unlocked=true;if(visibleTracks().some(t=>t.id===musicTrack.value))musicSettings.track=musicTrack.value;saveMusic();});
// The list changed (the 運営 added, removed or hid a song): the choices follow, and the song if it is gone.
window.addEventListener('media-catalog-changed',()=>{renderMusic();if(music&&musicId&&musicId!==effectiveTrack()?.id){const playing=!music.paused;stopMusic(true);if(playing)playMusic();}});
musicVolume.addEventListener('input',()=>{musicSettings.volume=Number(musicVolume.value)/100;if(musicGain)musicGain.gain.value=musicSettings.volume;else if(music)music.volume=musicSettings.volume;document.getElementById('musicVolumeValue').textContent=musicVolume.value+'%';if(musicSettings.volume===0)stopMusic(true);});
musicVolume.addEventListener('change',saveMusic);
// Opening the song list reads the list again (at most every 10 minutes).
musicTrack.addEventListener('pointerdown',()=>{window.MediaCatalog?.refresh().catch(()=>{});});
function read(){try{const saved=JSON.parse(localStorage.getItem(key)||'null');settings={enabled:saved?.enabled!==false,volume:Number.isFinite(saved?.volume)?Math.max(0,Math.min(1,saved.volume)):.3};}catch{}render();}
function stop(release=false){if(!player)return;try{player.pause();if(player.readyState)player.currentTime=0;}catch{}if(release){try{player.removeAttribute('src');player.load();}catch{}suspend();}}
function play(kind='tap'){
 if(!settings.enabled||settings.volume===0||document.hidden||!Object.hasOwn(files,kind))return false;
 const now=performance.now();if(now-last<70)return false;
 try{
  if(!player)initialize();
  stop();setVolume();if(context?.state==='suspended')context.resume().catch(()=>{});
  const url=new URL('assets/sounds/'+files[kind]+'.mp3',document.baseURI).href;
  if(player.src!==url)player.src=url;
  last=now;
  // Called directly in the input event. Safari rejection never blocks studying.
  const pending=player.play();if(pending?.catch)pending.catch(()=>{if(player.paused)suspend();});
  return true;
 }catch{return false;}
}
function render(){const enabled=document.getElementById('soundEnabled'),volume=document.getElementById('soundVolume'),label=document.getElementById('soundVolumeValue');if(enabled)enabled.checked=settings.enabled;if(volume){volume.value=String(Math.round(settings.volume*100));volume.disabled=!settings.enabled;}if(label)label.textContent=Math.round(settings.volume*100)+'%';}
function save(){try{localStorage.setItem(key,JSON.stringify(settings));}catch{}render();if(!settings.enabled||settings.volume===0)stop(true);}
const enabled=document.getElementById('soundEnabled'),volume=document.getElementById('soundVolume');
enabled.addEventListener('change',()=>{settings.enabled=enabled.checked;save();if(settings.enabled)play('tap');});
volume.addEventListener('input',()=>{settings.volume=Number(volume.value)/100;setVolume();document.getElementById('soundVolumeValue').textContent=volume.value+'%';if(settings.volume===0)stop(true);});
volume.addEventListener('change',()=>{save();play('tap');});
function kindFor(button){
 if(button.dataset.sound)return button.dataset.sound;
 if(button.matches('.nav-item,.auth-tab-btn,[data-background]'))return 'navigate';
 if(button.matches('#headerSaveBtn,button[type=submit]'))return 'confirm';
 if(button.matches('.menu-trigger'))return 'menu';
 if(button.matches('.vocab-library-flash-button,.flashcard-info-button,.learning-podium-place,.podium-place,.people-row,.ranking-mini-self'))return 'open';
 const text=(button.getAttribute('aria-label')||button.textContent||'').trim();
 if(/閉じる|戻る|キャンセル|前の単語|ひとつ前/.test(text)||/Close$/.test(button.id))return 'back';
 if(/保存|登録|追加|適用|開始|決定/.test(text))return 'confirm';
 if(/詳細|メモ|すべて表示/.test(text))return 'open';
 return 'tap';
}
document.addEventListener('click',event=>{
 if(event.isTrusted){unlocked=true;if(!event.target.closest?.('#musicEnabled'))playMusic();}
 const target=event.target instanceof Element?event.target.closest('button,[role=button],a[href],.textbook-list-item'):null;
 if(!target||target.matches(':disabled,[aria-disabled=true],[data-sound=none]')||target.closest('#activeFlashcard')||target.hasAttribute('onpointerdown')&&/updateMeaningStatus/.test(target.getAttribute('onpointerdown')))return;
 play(kindFor(target));
},{capture:true});
document.addEventListener('pointerdown',event=>{
 const button=event.target instanceof Element?event.target.closest('button[onpointerdown]'):null;
 if(button&&!button.disabled&&/updateMeaningStatus/.test(button.getAttribute('onpointerdown')))play('tap');
},{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop(true);stopMusic(true);}});
window.addEventListener('pagehide',()=>{stop(true);stopMusic(true);});
window.addEventListener('storage',event=>{if(event.key===key){read();if(!settings.enabled||settings.volume===0)stop(true);}if(event.key===musicKey)readMusic();});
window.AppSounds=Object.freeze({play,stop});read();readMusic();window.onAppLoaded?.(()=>{read();readMusic();});
})();
