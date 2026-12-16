// Restore overflow storage before any application module reads its saved state.
(function(){
'use strict';
const scripts=[...document.querySelectorAll('script[data-app-src]')],status=document.getElementById('appStartupStatus');
const buttons=[...document.querySelectorAll('#auth-gate-screen button')];buttons.forEach(button=>button.disabled=true);
// The splash's gauge: the saved data, then each app script (up to 85%; app-splash.js does the rest).
window.AppSplash?.progress(.05,'保存データを読み込み中…');let loaded=0;
window.appScriptsReady=window.AppStorage.ready.then(()=>{window.StartupMonitor?.mark?.('scripts-loading');window.AppSplash?.progress(.12,'アプリを読み込み中…');return Promise.all(scripts.map(placeholder=>new Promise((resolve,reject)=>{const script=document.createElement('script');script.async=false;script.src=placeholder.dataset.appSrc;script.onload=()=>{loaded++;window.AppSplash?.progress(.12+.73*loaded/scripts.length);resolve();};script.onerror=()=>reject(Error('スクリプトを読み込めませんでした：'+placeholder.dataset.appSrc.split('?')[0]));document.body.append(script);})));});
// Home-screen apps have no reload control. Retry automatically with a fresh document URL (a stale cached file, or a
// file missing for a moment while a new version is being published), then offer a button.
// (10.319) Twice, after 3 and then 8 seconds: one retry at once could fall inside the same publish (the owner saw
// copy-follow.js fail at the minute 10.318 went out).
function reload(){window.AppStorage.flush().catch(()=>{}).finally(()=>location.replace(location.pathname+'?reload='+Date.now()));}
const retryKey='aiglish_loader_retried';
window.appScriptsReady.then(()=>{try{sessionStorage.removeItem(retryKey);}catch{}window.StartupMonitor?.mark?.('scripts-ready');status.hidden=true;buttons.forEach(button=>button.disabled=false);}).catch(error=>{status.classList.add('is-error');window.AppSplash?.hide();console.error('起動を停止しました。保存データは保持されています。',error);
 // The marker survives failed startups however slowly they fail; only success clears it.
 let tries=2;try{tries=Number(sessionStorage.getItem(retryKey))||0;if(tries<2)sessionStorage.setItem(retryKey,String(tries+1));}catch{}
 if(tries<2){status.textContent='最新のファイルを読み込み直しています…';setTimeout(reload,tries?8000:3000);return;}
 status.textContent=error.message+' ';const button=document.createElement('button');button.type='button';button.textContent='再読み込み';button.onclick=reload;status.append(button);});
})();
