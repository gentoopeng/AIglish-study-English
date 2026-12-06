const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const type=process.env.BROWSER==='webkit'?webkit:chromium;
 const browser=await type.launch(type===chromium?{executablePath:require('fs').existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined,args:['--no-sandbox']}:{executablePath:process.env.WEBKIT_EXECUTABLE_PATH});
 try{
  const page=await browser.newPage({viewport:{width:393,height:852},deviceScaleFactor:3,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1'}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('crash',()=>errors.push('renderer crashed'));await page.route('https://**/*',r=>r.abort());
  await page.addInitScript(()=>{Object.defineProperty(navigator,'standalone',{value:true});window.__livePhotoUrls=new Set();window.__urlCreates=0;const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);URL.createObjectURL=blob=>{const url=create(blob);__urlCreates++;__livePhotoUrls.add(url);return url;};URL.revokeObjectURL=url=>{__livePhotoUrls.delete(url);revoke(url);};});
  await page.goto('http://127.0.0.1:8000');await page.getByRole('button',{name:'ゲストで試す'}).click();await page.waitForFunction(()=>window.__learningBootReady===true);await require('./helpers/shared-background-backend.cjs')(page);
  await page.evaluate(()=>{localStorage.setItem(getVocabProgressStorageKey('retained-background-test'),JSON.stringify({1:{status:'ok',note:'保持'},2:{status:'bad'}}));toggleSidebar(true);});
  assert.equal(await page.locator('#sidebarBackgroundAdmin, #backgroundAdminTemplate').count(),0);
  await page.evaluate(async()=>{const backgrounds=[];for(let i=0;i<12;i++){const c=document.createElement('canvas');c.width=960;c.height=540;const ctx=c.getContext('2d');ctx.fillStyle='hsl('+i*30+' 70% 40%)';ctx.fillRect(0,0,960,540);ctx.fillStyle='white';ctx.font='80px sans-serif';ctx.fillText(String(i),80,140);const image=c.toDataURL('image/jpeg',.6);c.width=320;c.height=180;ctx.fillStyle='hsl('+i*30+' 70% 40%)';ctx.fillRect(0,0,320,180);backgrounds.push({id:'budget-'+i,image,preview:c.toDataURL('image/jpeg',.5),position:30});}await BackgroundCatalog.publish({upserts:backgrounds,remove:(BackgroundCatalog.readCache()?.backgrounds||[]).map(item=>item.id)});localStorage.setItem('aiglish_app_background_'+myId,JSON.stringify({mode:'photo',selected:'budget-0',updatedAt:Date.now()}));toggleSidebar(true);toggleSidebar(false);});
  const session=type===chromium?await page.context().newCDPSession(page):null;
  if(session){await session.send('Performance.enable');await session.send('HeapProfiler.collectGarbage');}
  const heap=async()=>session?Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value])).JSHeapUsedSize:0;
  const beforeHeap=await heap();let maximumSources=0;
  for(let round=0;round<12;round++){
   await page.evaluate(()=>openSettingsDialog());await page.locator('#backgroundMenuButton').click();// 12 test photos plus the 10 bundled backgrounds (assets/background-*.webp).
   assert.equal(await page.locator('.background-preview').count(),22);assert.equal(await page.locator('.background-preview span').count(),0);
   for(const index of [0,6,11]){
    const button=page.locator('[data-background="budget-'+index+'"]');await button.scrollIntoViewIfNeeded();await button.click();await page.locator('#backgroundPickerStatus').filter({hasText:'背景を保存しました'}).waitFor();await page.waitForTimeout(40);
    const sources=await page.locator('.background-preview img[src]').count();maximumSources=Math.max(maximumSources,sources);assert.ok(sources<=3);assert.ok(await page.evaluate(()=>__livePhotoUrls.size)<=4);
   }
   await page.locator('#backgroundPickerClose').click();await page.locator('#backgroundPickerDialog').waitFor({state:'detached'});await page.locator('#settingsDialog [data-menu-dialog-close]').click();assert.equal(await page.locator('.background-preview img').count(),0);assert.equal(await page.evaluate(()=>__livePhotoUrls.size),1);
   // Native password field can reopen and accept edits repeatedly without touching the gallery.
   await page.evaluate(()=>{toggleSidebar(true);toggleSidebar(false);});assert.equal(await page.locator('#sidebarBackgroundAdmin, #backgroundAdminDialog').count(),0);
   await page.evaluate(()=>{for(const tab of ['vocab','reader','study','titles','vocab'])switchTab(tab);});
  }
  if(session)await session.send('HeapProfiler.collectGarbage');const growth=await heap()-beforeHeap;assert.ok(growth<8*1024*1024,'unbounded retained heap: '+growth);
  const beforeHide=await page.evaluate(()=>localStorage.getItem('aiglish_app_background_'+myId));await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});assert.equal(await page.evaluate(()=>__livePhotoUrls.size),0);assert.equal(await page.evaluate(()=>localStorage.getItem('aiglish_app_background_'+myId)),beforeHide);await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
  // The screen-sized copy comes back from the device cache asynchronously.
  await page.waitForFunction(()=>__livePhotoUrls.size===1,null,{timeout:5000});assert.equal(await page.evaluate(()=>__livePhotoUrls.size),1);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(getVocabProgressStorageKey('retained-background-test')))[1].status),'ok');// Recovery remains across a clean reload until an explicit photo choice, without erasing saved artwork.
  await page.addInitScript(()=>{if(localStorage.getItem('__force_photo_crash_once')){localStorage.setItem('__aiglish_render_guard',JSON.stringify({active:true,at:Date.now()}));localStorage.removeItem('__force_photo_crash_once');}});
  await page.evaluate(()=>localStorage.setItem('__force_photo_crash_once','1'));await page.reload();await page.waitForFunction(()=>window.__learningBootReady===true);assert.equal(await page.locator('html').evaluate(el=>el.classList.contains('pwa-recovery-rendering')),true);assert.equal(await page.evaluate(()=>__livePhotoUrls.size),0);
  await page.reload();await page.waitForFunction(()=>window.__learningBootReady===true);assert.equal(await page.locator('html').evaluate(el=>el.classList.contains('pwa-recovery-rendering')),true);assert.equal(await page.evaluate(()=>__livePhotoUrls.size),0);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(BackgroundCatalog.cacheKey)).backgrounds.length),12);
  await page.evaluate(()=>openSettingsDialog());await page.locator('#backgroundMenuButton').click();const restore=page.locator('[data-background="budget-11"]');await restore.scrollIntoViewIfNeeded();await restore.click();await page.locator('#backgroundPickerStatus').filter({hasText:'背景を保存しました'}).waitFor();assert.equal(await page.locator('html').evaluate(el=>el.classList.contains('pwa-recovery-rendering')),false);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('__aiglish_render_guard')).recovery),false);await page.locator('#backgroundPickerClose').click();await page.locator('#settingsDialog [data-menu-dialog-close]').click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(getVocabProgressStorageKey('retained-background-test')))[1].status),'ok');assert.deepEqual(errors,[]);
  console.log(JSON.stringify({result:'PASS '+type.name()+': DPR3 PWA; 12-photo gallery/36 switches/12 sidebar opens/60 tab changes; bounded image sources and revoked URLs; hidden-page release; learning retained',maximumSources,heapGrowth:session?growth:'not available in WebKit'}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
