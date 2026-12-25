import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';
import {campaignAction} from './campaign-actions.mjs';
import {createRequire} from 'node:module';
import {join} from 'node:path';

export async function checkGamebarStockpile(browser,url,{captureDir}={}){
 const page=await browser.newPage({viewport:{width:1907,height:912},reducedMotion:'reduce',serviceWorkers:'block',locale:'en-US'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(60000);
 const $=id=>page.locator('#'+id),click=id=>$(id).click();
 const ready=()=>page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
 const stock=page.locator('#gamebar-stats [data-stat=stockpile]'),research=page.locator('#gamebar-stats [data-stat=research]');
 const tip=$('gamebar-tooltip'),panel=$('gamebar-stockpile-panel');
 const capture=async name=>{if(captureDir)await page.screenshot({path:join(captureDir,name+'.png')});};
 const hover=async tab=>{await tab.scrollIntoViewIfNeeded();await tab.hover();await tip.waitFor({state:'visible'});};
 const closeStock=async()=>{if(await panel.isVisible())await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});};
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
  await ready();
  await $('quality').evaluate(c=>{c.value='performance';c.dispatchEvent(new Event('change'));});
  await click('found-suggest');await $('nation').fill('Ektonia');await $('capital').fill('Tyr');await click('found');
  assert.deepEqual(await page.locator('#gamebar-stats .gamebar-tab').evaluateAll(tabs=>tabs.map(tab=>tab.dataset.stat)),['population','food','research','stockpile']);
  assert.match(await research.innerText(),/No active project/);
  // Inspect the starter watchlist while the real campaign uses its ordinary five goods.
  await click('studio-fold');
  await hover(stock);
  assert.match(await tip.innerText(),/Dried apples/i);
  assert.match(await tip.innerText(),/Pine logs/i);
  assert.match(await tip.innerText(),/Stone/i);
  assert.doesNotMatch(await tip.innerText(),/Amethyst/i);
  await capture('0403-starter-stockpile-hover');
  await stock.click();await panel.waitFor();
  assert.equal(await stock.getAttribute('aria-expanded'),'true');
  await capture('0403-starter-stockpile-window');
  await closeStock();
  // Research opens the existing management workspace; advance actual campaign days.
  await research.click();
  await $('research-page').waitFor();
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
  await capture('0403-research-progress');
  await page.mouse.move(1200,400);
  await campaignAction(page,'project-save');
  await page.waitForFunction(()=>document.getElementById('project-save-state').textContent==='All changes saved locally');
  await campaignAction(page,'projects-back');
  await page.locator('#project-library[aria-busy=false]').waitFor();
  // Dedicated synthetic inventory fixture. Only a throwaway copy is modified:
  // use valid capacity overrides and actual economy commands for every storable
  // definition so the normal save/load and live renderer exercise the real data.
  const filled=await page.evaluate(async()=>{
   const [store,{registry,isPlayerResource},{command},{inventoryId}]=await Promise.all([
    import('/src/projects/project-store.js'),import('/src/resources/registry.js'),
    import('/src/simulation/engine.js'),import('/src/simulation/inventory.js')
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
   return {count:goods.length,names:goods.map(d=>d.name)};
  });
  assert.ok(filled.count>100);
  await page.getByRole('button',{name:'Open',exact:true}).click();await ready();
  // Collapse active management panel so the gamebar and globe are unimpeded.
  if(await page.locator('#sidebar').isVisible())await click('studio-fold');
  assert.match(await stock.innerText(),new RegExp(filled.count+' kinds'));
  await hover(stock);
  assert.match(await tip.innerText(),/Dried apples/i);
  assert.match(await tip.innerText(),new RegExp(filled.count+' watched'));
  await capture('0403-full-stockpile-hover');
  // The watchlist mounts in bounded chunks; all entries become reachable.
  await tip.hover({position:{x:100,y:50}});
  for(let i=0;i<6;i++){
   const before=await tip.locator('[data-resource-id]').count();
   if(before===filled.count)break;
   await tip.evaluate(el=>{el.scrollTop=el.scrollHeight;});
   await page.waitForFunction(previous=>document.querySelectorAll('#gamebar-tooltip [data-resource-id]').length>previous,before);
  }
  assert.equal(await tip.locator('[data-resource-id]').count(),filled.count);
  await stock.click();await panel.waitFor();
  await capture('0403-full-stockpile-window');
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
  await catalogueLink.click();
  await panel.waitFor({state:'hidden'});await $('catalogue-page').waitFor();
  await stock.click();await panel.waitFor();
  await panel.getByRole('button',{name:'Auto-watch active'}).click();
  await closeStock();

  for(const width of [1140,760,390]){
   await page.setViewportSize({width,height:760});
   await stock.scrollIntoViewIfNeeded();await stock.click();await panel.waitFor();
   const box=await panel.boundingBox();
   assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=760+1,'stockpile fits '+width+'px');
   await closeStock();
  }
  assert.deepEqual(errors,[]);
  console.log('Gamebar smoke passed: starter and '+filled.count+' storable items, actual research, catalogue/stockpile panel, responsive layout.');
 }finally{await page.close();}
}

if(import.meta.main){
 const {chromium}=createRequire(import.meta.url)('playwright');
 const executablePath=process.env.WORLDBUILDER_CHROMIUM;
 const browser=await chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{await checkGamebarStockpile(browser,process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080',{captureDir:process.env.WORLDSIM_GAMEBAR_SCREENSHOTS});}finally{await browser.close();}
}
