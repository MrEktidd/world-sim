import assert from 'node:assert/strict';
import {checkInventoryLedger} from './inventory-ledger-smoke.mjs';
import {checkCommerceGamebarFixture} from './commerce-gamebar-smoke.mjs';
import {inspectorFixture} from './world-inspector-smoke.mjs';
import {campaignAction} from './campaign-actions.mjs';
import {createRequire} from 'node:module';
import {join} from 'node:path';

export async function checkGamebarStockpile(browser,url,{captureDir}={}){
 await checkInventoryLedger(browser,url);
 await checkCommerceGamebarFixture(browser,url,{captureDir});
 const page=await browser.newPage({viewport:{width:1907,height:912},reducedMotion:'reduce',serviceWorkers:'block',locale:'en-US'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(60000);
 const $=id=>page.locator('#'+id),click=id=>$(id).click();
 const ready=()=>page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
 const stock=page.locator('#gamebar-stats [data-stat=stockpile]'),research=page.locator('#gamebar-stats [data-stat=research]');
 const tip=$('gamebar-tooltip'),panel=$('gamebar-stockpile-panel');
 const secondary=page.locator('.help-tooltip-preview:visible');
 const previewTitle=()=>secondary.locator('.help-tooltip-title').innerText();
 const expectPreview=async(name)=>{
  // A prior item may remain during the intentional hover transition grace.
  await page.waitForFunction(name=>[...document.querySelectorAll('.help-tooltip-preview:not([hidden]) .help-tooltip-title')].some(el=>el.textContent===name),name);
  assert.equal(await secondary.count(),1,'only one secondary preview is mounted');
  assert.equal(await previewTitle(),name);
 };
 const expectPreviewClamped=async()=>{
  const b=await secondary.boundingBox(),{width,height}=page.viewportSize();
  assert.ok(b&&b.x>=-1&&b.y>=-1&&b.x+b.width<=width+1&&b.y+b.height<=height+1,'secondary preview fits viewport');
 };
 const expectWatermark=async(asset,{generic=false}={})=>{
  assert.equal(await secondary.evaluate(el=>el.classList.contains('help-tooltip-item-art')),true,'good preview uses the shared artwork');
  const target=generic?secondary:secondary.locator('.stockpile-preview-metrics');
  assert.equal(await target.count(),1,'one decorative art surface');
  const paint=await target.evaluate(el=>{
   const layer=getComputedStyle(el,'::before');
   return {image:layer.backgroundImage,opacity:Number(layer.opacity),display:layer.display,
    pointer:layer.pointerEvents,readable:getComputedStyle(el).opacity,
    suppressed:matchMedia('(forced-colors:active)').matches||matchMedia('(prefers-contrast:more)').matches};
  });
  if(asset)assert.ok(paint.image.endsWith('/'+asset+'.png")'),'the actual authored artwork is reused: '+paint.image);
  else assert.match(paint.image,/^url\(/,'item preview has resolved image art');
  assert.equal(paint.pointer,'none','decoration never takes pointer input');
  assert.equal(paint.readable,'1','text and controls stay fully opaque');
  if(paint.suppressed)assert.equal(paint.display,'none','high-contrast users can suppress decoration');
  else assert.ok(paint.display!=='none'&&paint.opacity>0&&paint.opacity<=.2,'watermark remains subtle');
 };
 const capture=async name=>{if(captureDir)await page.screenshot({path:join(captureDir,name+'.png')});};
 const hover=async tab=>{await tab.scrollIntoViewIfNeeded();await tab.hover();await tip.waitFor({state:'visible'});};
 const closeStock=async()=>{if(await panel.isVisible())await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});};
 const customize=async()=>{
  const details=panel.locator('.stockpile-customize');
  if(!await details.evaluate(el=>el.open))await details.locator('summary').click();
 };
 const preset=panel.getByRole('combobox',{name:'Stockpile preset'});
 const applyPreset=async value=>{await customize();await preset.selectOption(value);await panel.getByRole('button',{name:'Apply preset',exact:true}).click();};
 const columns=panel.getByRole('combobox',{name:'Columns',exact:true});
 const metric=label=>panel.getByRole('checkbox',{name:'Show '+label,exact:true});
 const firstVisibleRows=()=>tip.evaluate(host=>{
  const visible=host.getBoundingClientRect();
  return [...host.querySelectorAll('[data-resource-id]')].filter(row=>{const r=row.getBoundingClientRect();return r.top>=visible.top&&r.bottom<=visible.bottom+1&&r.left>=visible.left&&r.right<=visible.right+1;}).length;
 });

 const restoreOverview=async()=>{
  const nation=page.locator('[data-workspace=atlas]');
  if(await nation.getAttribute('aria-pressed')!=='true')await nation.click();
  const overview=page.locator('[data-management-page=overview]');
  if(await overview.getAttribute('aria-current')!=='page')await overview.click();
 };
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.info.mapName='Tyrike';fixture.settings.distanceUnit='km';fixture.settings.distanceScale=Math.PI/9;
  fixture.pack.cells[0].c=[11];fixture.pack.cells[1].c=[10];
  await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'Tyrike.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.locator('#campaign-setup[open]').waitFor();
  await $('setup-lakes-enabled').uncheck();
  for(let i=0;i<4;i++)await click('setup-next');
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor({timeout:180000});
  await $('quality').evaluate(c=>{c.value='performance';c.dispatchEvent(new Event('change'));});
  await click('found-suggest');await $('nation').fill('Ektonia');await $('capital').fill('Tyr');await click('found');
  assert.deepEqual(await page.locator('#gamebar-stats .gamebar-tab').evaluateAll(tabs=>tabs.filter(tab=>!tab.hidden).map(tab=>tab.dataset.stat)),['population','workforce','food','research','stockpile','government']);
  assert.equal(await page.locator('#gamebar-stats [data-stat=commerce]').isHidden(),true);
  assert.match(await research.innerText(),/No active project/);
  // Inspect the starter watchlist while the real campaign uses its ordinary five goods.
  await click('studio-fold');
  await hover(stock);
  assert.match(await tip.innerText(),/Dried apples/i);
  assert.match(await tip.innerText(),/Pine logs/i);
  assert.match(await tip.innerText(),/Stone/i);
  assert.doesNotMatch(await tip.innerText(),/Amethyst/i);
  const starterFoodIcon=tip.locator('[data-resource-id=dried-apples] .content-icon img');
  await starterFoodIcon.waitFor();
  assert.equal(await starterFoodIcon.evaluate(img=>img.complete&&img.naturalWidth===32&&img.naturalHeight===32&&img.src.endsWith('/assets/icons/items/dried-apples.png')),true,'starter stockpile displays decoded authored food icon');

  await capture('0404-starter-stockpile-hover');
  // A hover elsewhere in the game must expose exactly the same live inventory
  // snapshot, not a second simplified (or fabricated) set of item facts.
  await tip.locator('[data-resource-id=dried-apples] button[data-catalogue-ref]').hover();
  await expectPreview('Dried apples');
  const starterMetrics=await secondary.locator('[data-stockpile-field]').evaluateAll(fields=>
   Object.fromEntries(fields.map(el=>[el.dataset.stockpileField,el.textContent])));
  assert.equal(Object.keys(starterMetrics).length,8);
  assert.ok(parseFloat(starterMetrics.stored)>0,'starter food really has stock');
  await page.keyboard.press('Escape');await secondary.waitFor({state:'hidden'});
  await stock.click();await panel.waitFor();
  assert.equal(await stock.getAttribute('aria-expanded'),'true');
  await capture('0404-starter-stockpile-window');
  await closeStock();
  const food=page.locator('#gamebar-stats [data-stat=food]');
  await hover(food);
  const foodRef=tip.locator('dl:visible button[data-catalogue-ref="good/dried-apples"]');
  await foodRef.hover();await expectPreview('Dried apples');
  await expectWatermark('dried-apples');
  assert.equal(await secondary.locator('.stockpile-preview-details').getAttribute('data-stockpile-good'),'dried-apples');
  for(const [field,value] of Object.entries(starterMetrics)){
   assert.equal(await secondary.locator('[data-stockpile-field="'+field+'"]').innerText(),value,'food-bar live preview metric '+field);
  }
  await capture('0439-food-reference-watermark');
  await page.keyboard.press('Escape');await secondary.waitFor({state:'hidden'});
  assert.equal(await tip.isVisible(),true);
  await page.keyboard.press('Escape');await tip.waitFor({state:'hidden'});
  // Research opens the existing management workspace; advance actual campaign days.
  await research.click();
  await $('research-page').waitFor();
  // Ordinary (non-gamebar) help bubbles also support child catalogue links.
  // Field Systems requires Cultivation, which is not known on day one.
  const techSearch=page.getByRole('searchbox',{name:'Find technology'});
  await techSearch.fill('Field Systems');
  await page.locator('#research-page [data-tech=field-systems]').hover();
  const techParent=page.locator('.help-tooltip-preview:visible').filter({has:page.locator('.tech-tip-facts')});
  await techParent.waitFor({state:'visible'});
  const prerequisite=techParent.locator('button[data-catalogue-ref="knowledge/cultivation"]');
  await prerequisite.hover();
  const prereqTip=page.locator('.help-tooltip-preview:visible').filter({has:page.locator('.help-tooltip-title',{hasText:'Cultivation'})});
  await prereqTip.waitFor({state:'visible'});
  assert.equal(await secondary.count(),2,'ordinary help retains its parent and one child');
  assert.equal(await prereqTip.evaluate(el=>el.classList.contains('help-tooltip-item-art')),false,'technology help is not painted with item artwork');
  await prereqTip.hover({position:{x:10,y:10}});await page.waitForTimeout(450);
  assert.equal(await techParent.isVisible(),true);
  assert.equal(await prereqTip.isVisible(),true);
  await page.keyboard.press('Escape');await prereqTip.waitFor({state:'hidden'});
  assert.equal(await techParent.isVisible(),true);
  await page.keyboard.press('Escape');await techParent.waitFor({state:'hidden'});
  await techSearch.clear();
  await page.locator('#research-page [data-tech=fishing]').click();
  await page.getByRole('button',{name:'Research Fishing Methods',exact:true}).click();
  assert.match(await research.innerText(),/Fishing Methods/i);
  assert.match(await research.innerText(),/8 RP\/day/);
  await page.clock.pauseAt(await page.evaluate(()=>Date.now()+10000));
  try{
   await $('pause').evaluate(el=>el.click());
   for(let i=0;i<5;i++)await page.clock.fastForward(1000);
   await $('pause').evaluate(el=>el.click());
  }finally{await page.clock.resume();}
  assert.ok(await research.locator('.ui-progress-indicator-fill').evaluate(el=>Number(el.style.transform.match(/scaleX\(([^)]+)\)/)[1])>0));
  await restoreOverview();
  await click('studio-fold');
  await hover(research);
  assert.match(await tip.innerText(),/Research points[\s\S]*40 \/ /);
  await capture('0404-research-progress');
  await tip.locator('button[data-catalogue-ref="knowledge/fishing"]').hover();
  await expectPreview('Fishing Methods');
  await page.keyboard.press('Escape');await secondary.waitFor({state:'hidden'});
  assert.equal(await tip.isVisible(),true);
  await page.mouse.move(1200,400);
  await campaignAction(page,'project-save');
  await page.waitForFunction(()=>document.getElementById('project-save-state').textContent==='All changes saved locally');
  await campaignAction(page,'projects-back');
  await page.locator('#project-library[aria-busy=false]').waitFor();
  // Dedicated synthetic inventory fixture. Only a throwaway copy is modified:
  // use valid capacity overrides and actual economy commands for every storable
  // definition so the normal save/load and live renderer exercise the real data.
  const filled=await page.evaluate(async()=>{
   const [store,{registry,isPlayerResource},{command},{inventoryId},{stockpileSnapshot},{STOCKPILE_FIELDS,formatStockpileField}]=await Promise.all([
    import('/src/projects/project-store.js'),import('/src/resources/registry.js'),
    import('/src/simulation/engine.js'),import('/src/simulation/inventory.js'),
    import('/src/game-ui/gamebar-stockpile.js'),import('/src/game-ui/stockpile-display.js')
   ]);
   const [project]=await store.listProjects(),record=await store.openProject(project.id);
   let state=record.edits.simulation;
   const town=state.settlements.find(t=>t.ownerId===state.playerId),id=inventoryId(town.id);
   state={...state,inventories:{...state.inventories,[id]:{...state.inventories[id],capacity:{massKg:null,volumeM3:null}}}};
   const goods=[...registry.definitions.values()].filter(d=>isPlayerResource(d.id)&&d.components.storage);
   for(const [index,def] of goods.entries()){
    // Whole-number quantities are valid for each resource's configured unit.
    // Record real synthetic production and consumption, not fabricated UI data.
    state=command(state,{type:'deposit-goods',inventoryId:id,resourceId:def.id,amount:20+index});
    if(index%3===0)state=command(state,{type:'withdraw-goods',inventoryId:id,resourceId:def.id,amount:2});
   }
   await store.saveEdits(project.id,project.revision,{simulation:state});
   const apple=stockpileSnapshot(state).entries.get('dried-apples');
   const expected=Object.fromEntries(STOCKPILE_FIELDS.map(({id})=>[id,formatStockpileField(apple,id)]));
   return {count:goods.length,names:goods.map(d=>d.name),town:town.name,expected};
  });
  assert.ok(filled.count>100);
  await page.getByRole('button',{name:'Open',exact:true}).click();await ready();
  // Collapse active management panel so the gamebar and globe are unimpeded.
  if(await page.locator('#sidebar').isVisible())await click('studio-fold');
  assert.match(await stock.innerText(),new RegExp(filled.count+' kinds'));
  await hover(stock);
  assert.match(await tip.innerText(),/Dried apples/i);
  assert.match(await tip.innerText(),new RegExp(filled.count+' watched'));
  // A dense layout should reveal far more than the old single-column 20 rows.
  await page.waitForFunction(()=>document.querySelectorAll('#gamebar-tooltip [data-resource-id]').length>=100);
  const visibleDefault=await firstVisibleRows();
  console.log('Default ledger visible goods:',visibleDefault,'columns:',await tip.locator('.stockpile-ledger-column').count());
  assert.ok(visibleDefault>=65,'compact ledger shows at least three times the old visible rows');
  await capture('0404-full-stockpile-hover');
  // The full ledger remains an ordinary interactive parent, while only the
  // actually hovered good lazily mounts a secondary preview.
  assert.equal(await secondary.count(),0,'no secondary popup merely for opening the parent');
  const appleRef=tip.locator('[data-resource-id=dried-apples] button[data-catalogue-ref]');
  assert.equal(await appleRef.getAttribute('data-catalogue-ref'),'good/dried-apples');
  await appleRef.hover();await expectPreview('Dried apples');await expectPreviewClamped();
  await expectWatermark('dried-apples');
  for(const [field,value] of Object.entries(filled.expected)){
   assert.equal(await secondary.locator('[data-stockpile-field="'+field+'"]').innerText(),value,'live preview metric '+field);
  }
  assert.match(await secondary.locator('.stockpile-preview-locations').innerText(),new RegExp(filled.town));
  await capture('0406-nested-stockpile-preview');
  // Moving into the separate top-layer popover must retain its parent and
  // child beyond the ordinary dismissal grace period.
  await secondary.hover({position:{x:10,y:10}});
  await page.waitForTimeout(450);
  assert.equal(await tip.isVisible(),true);
  await expectPreview('Dried apples');
  // Pick a different currently visible, uncovered hotlink, even when a
  // secondary must overlap the wide ledger because the screen is full.
  const siblingKey=await tip.evaluate(host=>{
   const viewport=host.getBoundingClientRect();
   return [...host.querySelectorAll('button[data-catalogue-ref]')].find(ref=>{
    const r=ref.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    return ref.dataset.catalogueRef!=='good/dried-apples'&&r.width>0&&r.height>0&&
     x>=viewport.left&&x<=viewport.right&&y>=viewport.top&&y<=viewport.bottom&&ref.contains(document.elementFromPoint(x,y));
   })?.dataset.catalogueRef;
  });
  assert.ok(siblingKey,'there is another accessible resource hotlink');
  const sibling=tip.locator('button.stockpile-item-link[data-catalogue-ref="'+siblingKey+'"]');
  const siblingName=await sibling.getAttribute('aria-label');
  await sibling.hover();
  await page.waitForFunction(name=>[...document.querySelectorAll('.help-tooltip-preview:not([hidden]) .help-tooltip-title')].some(el=>el.textContent===name),siblingName);
  await expectPreview(siblingName);
  await page.keyboard.press('Escape');await secondary.waitFor({state:'hidden'});
  assert.equal(await tip.isVisible(),true,'Escape closes the secondary before the parent');
  // Scrolling the parent must invalidate an anchored child rather than leave
  // stale data floating over a different row.
  await page.mouse.move(1900,905);await hover(stock);
  await appleRef.hover();await expectPreview('Dried apples');
  const priorPreview=await secondary.getAttribute('id');
  await tip.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  // A different good can enter under a stationary pointer during scrolling.
  await page.locator('#'+priorPreview).waitFor({state:'hidden'});
  assert.equal(await tip.isVisible(),true);
  await tip.evaluate(el=>{el.scrollTop=0;});
  // A direct click from the hover ledger opens the correct explicit catalogue
  // entry and dismisses both levels; keyboard navigation does the same.
  await appleRef.click();
  await $('catalogue-page').waitFor();
  await page.waitForFunction(()=>{const panel=document.getElementById('catalogue-page'),detail=panel.querySelector('.catalogue-detail');return !panel.hidden&&!detail.hidden&&[...detail.querySelectorAll('h2 span')].some(node=>node.textContent==='Dried apples');});
  assert.equal(await page.locator('#catalogue-page .catalogue-detail h2').getByText('Dried apples',{exact:true}).textContent(),'Dried apples');
  await tip.waitFor({state:'hidden'});await secondary.waitFor({state:'hidden'});
  await page.mouse.move(1200,400);await stock.focus();await stock.press('ArrowDown');
  assert.equal(await tip.locator('button.stockpile-item-link[data-catalogue-ref]').first().evaluate(el=>el===document.activeElement),true,'keyboard enters the hover ledger');
  await secondary.waitFor({state:'visible'});
  const keyboardName=await previewTitle();
  await page.keyboard.press('Enter');
  await $('catalogue-page').waitFor();
  await page.waitForFunction(name=>{const panel=document.getElementById('catalogue-page'),detail=panel.querySelector('.catalogue-detail');return !panel.hidden&&!detail.hidden&&[...detail.querySelectorAll('h2 span')].some(node=>node.textContent===name);},keyboardName);
  assert.equal(await page.locator('#catalogue-page .catalogue-detail h2').getByText(keyboardName,{exact:true}).textContent(),keyboardName);
  await tip.waitFor({state:'hidden'});await secondary.waitFor({state:'hidden'});
  await page.mouse.move(1200,400);await hover(stock);
  await appleRef.hover();await expectPreview('Dried apples');
  // Footer lies below the bounded parent panel and is not a navigation action.
  await page.mouse.click(1900,905);
  await tip.waitFor({state:'hidden'});await secondary.waitFor({state:'hidden'});
  await hover(stock);
  // The watchlist mounts in bounded chunks; all entries become reachable.
  await tip.hover({position:{x:100,y:50}});
  for(let i=0;i<6;i++){
   const before=await tip.locator('[data-resource-id]').count();
   if(before===filled.count)break;
   await tip.evaluate(el=>{el.scrollTop=el.scrollHeight;});
   await page.waitForFunction(previous=>document.querySelectorAll('#gamebar-tooltip [data-resource-id]').length>previous,before);
  }
  assert.equal(await tip.locator('[data-resource-id]').count(),filled.count);
  // At the fully populated ledger every storable good now has an actual
  // independently decodable native pixel image, not a glyph or shared alias.
  await page.waitForFunction(count=>{
   const rows=[...document.querySelectorAll('#gamebar-tooltip [data-resource-id]')];
   return rows.length===count&&rows.every(row=>{
    const img=row.querySelector('.content-icon img');
    return img?.complete&&img.naturalWidth===32&&img.naturalHeight===32;
   });
  },filled.count);
  const iconUrls=await tip.locator('[data-resource-id] .content-icon img').evaluateAll(imgs=>imgs.map(img=>img.src));
  assert.equal(new Set(iconUrls).size,filled.count,'all displayed inventory goods have distinct decoded artwork');

  // Full catalogue names and IDs remain available even when the row label is shorter.
  async function assertReadableLabels(surface){
   for(const [id,short,canonical] of [['wheat-crop','wheat','wheat crop'],['trout-catch','trout','trout catch'],['wild-horses-meat','Horse meat','Horse meat'],['wild-sheep-hide','Sheep hide','Sheep hide'],['wild-cattle-hide','Cattle hide','Cattle hide']]){
    const ref=surface.locator('[data-resource-id="'+id+'"] button.stockpile-item-link');
    assert.equal(await ref.locator('.stockpile-name').innerText(),short);
    assert.equal(await ref.getAttribute('aria-label'),canonical);
    assert.equal(await ref.getAttribute('data-catalogue-ref'),'good/'+id);
   }
   const clipped=await surface.locator('.stockpile-name').evaluateAll(names=>names.filter(el=>el.clientWidth>0&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)).map(el=>el.textContent));
   assert.deepEqual(clipped,[],'stockpile labels must remain readable instead of clipping');
  }
  await assertReadableLabels(tip);
  await stock.click();await panel.waitFor();
  // Expand any bounded category so the same labels can be checked in the pinned ledger.
  for(const more of await panel.locator('.stockpile-category .stockpile-more-button').all())await more.click();
  await assertReadableLabels(panel);
  for(const id of ['wheat-crop','trout-catch','wild-horses-meat','smoked-meat']){
   const icon=panel.locator('[data-resource-id="'+id+'"] .content-icon img');
   await icon.waitFor();
   assert.equal(await icon.evaluate((img,id)=>img.complete&&img.naturalWidth===32&&img.naturalHeight===32&&img.src.endsWith('/assets/icons/items/'+id+'.png'),id),true,'full stockpile loads '+id+' artwork');
  }

  await capture('0404-full-stockpile-window');
  // Recreate Jake's maize preview with the real icon behind its live stockpile
  // data, then dismiss without disturbing the parent inventory or preferences.
  const maizeSearch=panel.getByRole('searchbox',{name:'Search stockpile goods'});
  await maizeSearch.fill('maize');
  const maizeRef=panel.locator('[data-resource-id="maize-crop"] button.stockpile-item-link');
  await maizeRef.hover();await expectPreview(await maizeRef.getAttribute('aria-label'));
  await expectPreviewClamped();await expectWatermark('maize-crop');
  await capture('0439-maize-watermark');
  // The action remains directly reachable inside the real secondary popover.
  const maizeInspect=secondary.getByRole('button',{name:'Inspect supply'});
  await maizeInspect.click({trial:true});
  await secondary.hover({position:{x:10,y:10}});await page.waitForTimeout(450);
  assert.equal(await panel.isVisible(),true,'watermark does not affect pointer transit into item previews');
  await page.keyboard.press('Escape');await secondary.waitFor({state:'hidden'});
  await maizeSearch.clear();
  await applyPreset('builtin:inventory');
  assert.equal(await metric('On hand').isChecked(),true);
  assert.equal(await metric('Produced/day').isChecked(),false);
  await columns.selectOption('4');
  await closeStock();await page.mouse.move(1200,400);await hover(stock);
  await page.waitForFunction(()=>document.querySelectorAll('#gamebar-tooltip [data-resource-id]').length>=100);
  await capture('0404-inventory-four-columns');
  const visibleInventory=await firstVisibleRows();
  console.log('Inventory preset visible goods:',visibleInventory,'columns:',await tip.locator('.stockpile-ledger-column').count());
  assert.ok(visibleInventory>=100,'inventory preset fits at least 100 exact quantities at once: '+visibleInventory);
  await stock.click();await panel.waitFor();
  await applyPreset('builtin:production');
  assert.equal(await metric('Production balance/day').isChecked(),true);
  await applyPreset('builtin:supply');
  assert.equal(await metric('Days of supply').isChecked(),true);
  assert.equal(await metric('In transit').isChecked(),true);
  await applyPreset('builtin:inventory');
  // Watchlist checks follow after synthetic screenshots, preserving auto mode in captures.
  const search=panel.getByRole('searchbox',{name:'Search stockpile goods'});
  await search.fill('Dried apples');
  const apples=panel.getByRole('checkbox',{name:'Watch Dried apples',exact:true});
  assert.equal(await apples.isChecked(),true);
  await apples.uncheck();
  await closeStock();
  await page.mouse.move(1200,400);await hover(stock);
  assert.equal(await tip.locator('[data-resource-id=dried-apples]').count(),0);
  await page.mouse.move(1200,400);
  await campaignAction(page,'projects-back');
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await page.getByRole('button',{name:'Open',exact:true}).click();await ready();
  await hover(stock);
  assert.equal(await tip.locator('[data-resource-id=dried-apples]').count(),0,'watch selection persists after reopening');
  await stock.click();await panel.waitFor();
  await search.fill('Dried apples');
  assert.equal(await apples.isChecked(),false);
  await panel.getByRole('checkbox',{name:'Watch all Food',exact:true}).check();
  assert.equal(await apples.isChecked(),true,'category changes watchlist, not only filtered rows');
  const catalogueLink=panel.locator('[data-resource-id=dried-apples] button.catalogue-inline');
  await catalogueLink.hover();await expectPreview('Dried apples');await expectPreviewClamped();
  await search.fill('Stone');await secondary.waitFor({state:'hidden'});
  assert.equal(await panel.isVisible(),true,'filter repaint removes a stale child without closing the stockpile');
  await search.fill('Dried apples');await catalogueLink.hover();await expectPreview('Dried apples');
  await catalogueLink.click();
  await panel.waitFor({state:'hidden'});await $('catalogue-page').waitFor();await secondary.waitFor({state:'hidden'});
  await page.waitForFunction(()=>{const panel=document.getElementById('catalogue-page'),detail=panel.querySelector('.catalogue-detail');return !panel.hidden&&!detail.hidden&&[...detail.querySelectorAll('h2 span')].some(node=>node.textContent==='Dried apples');});
  assert.equal(await page.locator('#catalogue-page .catalogue-detail h2').getByText('Dried apples',{exact:true}).textContent(),'Dried apples');
  await stock.click();await panel.waitFor();
  await panel.getByRole('button',{name:'Auto-watch active'}).click();
  await closeStock();

  // A custom preset includes both the presentation and the player's watch/favorite set.
  await stock.click();await panel.waitFor();await applyPreset('builtin:inventory');
  await columns.selectOption('3');
  await metric('Available').check();
  await metric('Days of supply').check();
  await panel.getByRole('combobox',{name:'Group by',exact:true}).selectOption('alphabetical');
  await panel.getByRole('checkbox',{name:'Show icons',exact:true}).uncheck();
  await panel.getByRole('button',{name:'Clear watchlist',exact:true}).click();
  await search.fill('Dried apples');
  const appleStar=panel.getByRole('button',{name:'Favorite Dried apples',exact:true});
  await appleStar.click();assert.equal(await appleStar.getAttribute('aria-pressed'),'true');
  assert.equal(await apples.isChecked(),true,'favoriting an item also watches it');
  await search.fill('Stone');
  await panel.getByRole('checkbox',{name:'Watch Stone',exact:true}).check();
  await panel.getByRole('textbox',{name:'Preset name',exact:true}).fill('Construction priorities');
  await panel.getByRole('button',{name:'Save preset',exact:true}).click();
  const customId=await preset.inputValue();
  assert.match(customId,/^custom:/);
  await capture('0404-preset-editor');
  await closeStock();await page.mouse.move(1200,400);await hover(stock);
  assert.equal(await tip.locator('[data-resource-id]').count(),2);
  assert.equal(await tip.locator('[data-resource-id=dried-apples]').count(),1);
  assert.equal(await tip.locator('[data-category=Favorites] [data-resource-id=dried-apples]').count(),1);
  assert.equal(await tip.locator('[data-resource-id]').first().getAttribute('data-resource-id'),'dried-apples');
  await capture('0404-favorite-watchlist');

  // The preset must be available in a different project and after an actual reload.
  await page.mouse.move(1200,400);await campaignAction(page,'projects-back');
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const [project]=await store.listProjects();await store.duplicateProject(project.id,'Preset portability test');
  });
  await page.reload();await page.locator('#project-library[aria-busy=false]').waitFor();
  await page.locator('.project-card').filter({has:page.getByRole('heading',{name:'Preset portability test',exact:true})}).getByRole('button',{name:'Open',exact:true}).click();
  await ready();await stock.click();await panel.waitFor();await applyPreset(customId);
  assert.equal(await metric('Available').isChecked(),true);
  assert.equal(await metric('Days of supply').isChecked(),true);
  assert.equal(await metric('Produced/day').isChecked(),false);
  assert.equal(await columns.inputValue(),'3');
  assert.equal(await panel.getByRole('combobox',{name:'Group by',exact:true}).inputValue(),'alphabetical');
  assert.equal(await panel.getByRole('checkbox',{name:'Show icons',exact:true}).isChecked(),false);
  await closeStock();await page.mouse.move(1200,400);await hover(stock);
  assert.equal(await tip.locator('[data-resource-id]').count(),2);
  assert.equal(await tip.locator('[data-category=Favorites] [data-resource-id=dried-apples]').count(),1);
  assert.equal(await tip.locator('[data-resource-id=stone]').count(),1);
  await stock.click();await panel.waitFor();await customize();await preset.selectOption(customId);
  await panel.getByRole('button',{name:'Delete preset',exact:true}).click();
  assert.equal(await preset.locator('option[value="'+customId+'"]').count(),0);
  await applyPreset('builtin:inventory');
  for(const label of ['Available','Reserved','In transit','Produced/day','Consumed/day','Production balance/day','Days of supply'])await metric(label).check();
  await closeStock();

  for(const width of [1140,760,390]){
   await page.setViewportSize({width,height:760});
   await stock.scrollIntoViewIfNeeded();await stock.click();await panel.waitFor();
   const box=await panel.boundingBox();
   assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=760+1,'stockpile fits '+width+'px');
   const firstRef=panel.locator('button[data-catalogue-ref]').first();
   await firstRef.hover();await secondary.waitFor({state:'visible'});await expectPreviewClamped();
   await expectWatermark();
   if(width===390)await capture('0439-compact-watermark');
   await page.keyboard.press('Escape');await secondary.waitFor({state:'hidden'});
   if(width===390){const scroll=await panel.locator('.stockpile-view-full').evaluate(el=>{el.scrollLeft=el.scrollWidth;return el.scrollLeft;});assert.ok(scroll>0,'eight fields retain a horizontal scroll fallback on mobile');}
   await closeStock();
  }
  await page.setViewportSize({width:1440,height:900});
  await stock.click();await panel.waitFor();
  const item=panel.locator("button[data-catalogue-ref]").first();
  const good=(await item.getAttribute("data-catalogue-ref")).split("/")[1];
  await item.hover();await secondary.waitFor({state:"visible"});
  await expectWatermark();
  await secondary.getByRole("button",{name:"Inspect supply"}).click();
  const economy=$("national-economy-page");await economy.waitFor();
  assert.equal(await economy.getByRole("combobox",{name:"Compare a resource"}).inputValue(),good);
  await capture("0437-supply");
  // The shared relationship links navigate without keeping the inventory overlay open.
  await stock.click();await panel.waitFor();
  const maizeAgain=panel.getByRole('searchbox',{name:'Search stockpile goods'});
  await maizeAgain.fill('maize');
  await panel.locator('[data-resource-id="maize-crop"] button.stockpile-item-link').hover();
  await expectPreview('maize crop');
  const use=secondary.locator('[data-relationship="used-in-recipes"]');
  assert.match(await use.innerText(),/Communal Hearth/);
  assert.match(await use.innerText(),/Grain Kitchen/);
  await use.locator('button[data-catalogue-ref="recipe/cook-maize"]').click();
  await panel.waitFor({state:'hidden'});await secondary.waitFor({state:'hidden'});
  await $('catalogue-page').waitFor();
  assert.match(await $('catalogue-page').locator('.catalogue-detail h2').innerText(),/Cook maize/);
  await $('catalogue-page').locator('.catalogue-facts button[data-catalogue-ref="place/communal-hearth"]').click();
  assert.match(await $('catalogue-page').locator('.catalogue-detail h2').innerText(),/Communal Hearth/);
  assert.deepEqual(errors,[]);
  console.log('Gamebar smoke passed: starter and '+filled.count+' goods, multi-column density, all eight fields, favorites, reusable presets across different saves, nested catalogue previews with exact metrics, pointer/keyboard transit, focus/dismissal and responsive layout.');
 }finally{await page.close();}
}

if(import.meta.main){
 const {chromium}=createRequire(import.meta.url)('playwright');
 const executablePath=process.env.WORLDBUILDER_CHROMIUM;
 const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{await checkGamebarStockpile(browser,process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080',{captureDir:process.env.WORLDSIM_GAMEBAR_SCREENSHOTS});}finally{await browser.close();}
}
