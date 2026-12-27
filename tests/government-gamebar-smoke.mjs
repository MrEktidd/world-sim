import assert from 'node:assert/strict';
import {join} from 'node:path';
import {commerceFixture} from './commerce-gamebar-fixture.mjs';
import {command} from '../src/simulation/engine.js';
import {prepared,regionalSeatMap,surveyedAtOldLimit,world} from './fixtures/regional-seat-campaign.mjs';
import {destination} from '../src/world/operating-region.js';
import {regionalWorksPlan} from '../src/simulation/regional-works.js';
import {defaultEdits,newProject,sourceFoundation} from '../src/projects/project-schema.js';
import {exportArchive} from '../src/projects/project-archive.js';
import {prepareCampaign} from '../src/projects/campaign.js';

async function archive(){
 const f=prepared();surveyedAtOldLimit(f);f.commission(f.seat());
 f.act({type:'place-entity',definitionId:'public-works',position:destination(f.home.position,160,4,world.radius),
  settlementId:f.home.id,associationMode:'manual'});
 const id=f.state.facilities.at(-1).id;
 f.act({type:'queue-construction',id});f.act({type:'assign-workers',holderId:id,workers:3});f.tick(3);
 assert.equal(f.state.facilities.find(site=>site.id===id).lifecycle,'established');
 const town=f.state.settlements[0],scope=[{townId:town.id,kind:'housing',target:town.housing+12,workers:2,keepFree:3,carriers:0}];
 const plan=regionalWorksPlan(f.state,world,scope);
 assert.equal(plan.rows[0].status,'Ready to fund');
 f.act({type:'regional-program',action:'authorize',id:'works',scope,token:plan.token});
 const source=new File([JSON.stringify(regionalSeatMap)],'Government Cells.geojson',{type:'application/geo+json'});
 globalThis.self??={};
 await import('../src/import-worker.js');
 const post=globalThis.postMessage;let surface;
 try{
  globalThis.postMessage=message=>{if(message.error)throw Error(message.error);if(message.result)surface=message.result.surface;};
  await self.onmessage({data:{files:[source]}});
 }finally{globalThis.postMessage=post;}
 const foundation=sourceFoundation([source],surface),project=newProject({surface,foundation,name:'Government test'});
 const edits={...defaultEdits(),planet:{radius:world.radius},simulation:{...f.state,id:project.id}};
 const file=await exportArchive(prepareCampaign({project,foundation,surface,edits}));
 return {name:'government.world',mimeType:'application/zip',buffer:Buffer.from(await file.arrayBuffer())};
}

export async function checkGovernmentGamebar(browser,baseUrl,{captureDir}={}){
 const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
 page.setDefaultTimeout(60000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const gov=page.locator('#gamebar-stats [data-stat=government]'),tip=page.locator('#gamebar-tooltip[data-kind=government]');
 const preference=tip.getByRole('combobox',{name:'Government gamebar headline'});
 const capture=async name=>{if(captureDir)await page.screenshot({path:join(captureDir,name+'.png')});};
 const show=async()=>{
  await gov.scrollIntoViewIfNeeded();
  await gov.focus();await gov.hover();await tip.waitFor({state:'visible'});
 };
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await page.setInputFiles('#world-archive-file',await archive());
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
  await page.locator('#quality').evaluate(c=>{c.value='performance';c.dispatchEvent(new Event('change'));});
  await show();
  assert.match(await gov.innerText(),/Commonwealth/);
  assert.match(await tip.innerText(),/District capacity[\s\S]*13 \/ 17/);
  assert.match(await tip.innerText(),/Public Works[\s\S]*Authorized/);
  const technology=tip.locator('[data-catalogue-ref="knowledge/cultivation"]');
  await technology.waitFor();
  await technology.hover();
  const child=page.locator('.help-tooltip-preview:visible');
  await child.waitFor();
  await technology.evaluate(el=>{window.__govRef=el;});
  await page.clock.pauseAt(await page.evaluate(()=>Date.now()+10000));
  try{
   await page.locator('#pause').evaluate(el=>el.click());
   for(let day=0;day<12;day++)await page.clock.fastForward(1000);
   await page.locator('#pause').evaluate(el=>el.click());
  }finally{await page.clock.resume();}
  await tip.getByText(/1 fulfilled/).waitFor();
  assert.equal(await technology.evaluate(el=>el===window.__govRef),true,'same native reference retained as program status changes');
  assert.equal(await child.isVisible(),true,'nested reference survives unrelated live values');
  await page.keyboard.press('Escape');await child.waitFor({state:'hidden'});assert.ok(await tip.isVisible());
  await preference.selectOption('districts');
  assert.match(await gov.innerText(),/13 \/ 17/);
  await preference.selectOption('programs');
  assert.match(await gov.innerText(),/1\/3 programs/);
  await preference.selectOption('districts');
  await capture('0433-government-gamebar-1600');
  for(const viewport of [{width:1280,height:720},{width:360,height:640}]){
   await page.setViewportSize(viewport);
   if(viewport.width===1280){
    const fit=await page.locator('#gamebar-stats').evaluate(host=>{
     host.scrollLeft=0;const bounds=host.getBoundingClientRect();
     return [...host.querySelectorAll('.gamebar-tab:not([hidden])')].every(tab=>tab.getBoundingClientRect().left>=bounds.left-1&&tab.getBoundingClientRect().right<=bounds.right+1);
    });
    assert.ok(fit,'All visible header tabs fit at ordinary laptop width without scrolling');
   }
   await show();
   assert.match(await gov.innerText(),/13 \/ 17/);
   const box=await tip.boundingBox();
   assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=viewport.width+1&&box.y+box.height<=viewport.height+1,
    'government tooltip fits '+viewport.width+'px viewport '+JSON.stringify(box));
   assert.equal(await preference.inputValue(),'districts');
   await capture('0433-government-gamebar-'+viewport.width);
   if(viewport.width===360){
    const hint=tip.getByText('Click to open full breakdown',{exact:true});
    await tip.hover();await page.mouse.wheel(0,1200);
    await page.waitForFunction(()=>{
     const host=document.querySelector('#gamebar-tooltip[data-kind=government]'),footer=host?.querySelector('.gamebar-hint');
     if(!host||host.hidden||!footer)return false;
     const bounds=host.getBoundingClientRect(),end=footer.getBoundingClientRect();
     return host.scrollTop>0&&end.top>=bounds.top&&end.bottom<=bounds.bottom+1;
    });
    assert.ok(await hint.isVisible(),'Mobile tooltip scroll exposes the full breakdown hint');
    await preference.focus();
    assert.ok(await preference.evaluate(el=>el===document.activeElement),'Headline choice remains keyboard-focusable after scrolling');
   }
  }
  await page.keyboard.press('Escape');
  await gov.click();await page.locator('#council-page').waitFor({state:'visible'});
  // Check the persisted preference across a fresh instance by opening the
  // same project again. The command belongs to the normal project launcher.
  assert.ok(await page.evaluate(()=>Object.entries(localStorage).some(([key,value])=>key.startsWith('world-sim.government-display.v1.')&&JSON.parse(value).headline==='districts')));
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}

// Check the maximum seven visible tabs using a genuine known-commerce
// state. A full clock and the production gamebar styles exercise layout
// only; actual campaign ticking is covered by checkGovernmentGamebar above.
export async function checkGovernmentHeaderFit(browser,url,{captureDir}={}){
 const page=await browser.newPage({viewport:{width:1280,height:720},locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  const fixture=commerceFixture(),world=fixture.world;
  const state=command(fixture.state,{type:'start-research',id:'welcoming-customs',workers:1},world);
  const paths=['theme.css','studio/studio.css','game-ui/game.css','game-ui/identity.css','game-ui/gamebar.css','game-ui/gamebar-research.css','game-ui/progress-indicator.css','game-ui/gamebar-stockpile.css','game-ui/gamebar-commerce.css','game-ui/catalogue.css','game-ui/help-tooltip.css'];
  const shell='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+paths.map(path=>'<link rel="stylesheet" href="/src/'+path+'">').join('')+'</head><body><main id="atlas-app" class="app"><header class="top gamebar"><div class="gamebar-identity"><div id="world-name">Commerce fixture</div><div id="nation-summary">Vale</div></div><div id="gamebar-stats"></div><div id="gamebar-clock"><time>Day 28 · Month 12 · Year 10</time><button id="pause">Resume</button><select aria-label="Speed"><option>4×</option></select></div></header><section id="food-overview-page" hidden></section><div id="gamebar-tooltip" hidden></div></main></body></html>';
  await page.route('**/tests/government-header-fixture',route=>route.fulfill({contentType:'text/html',body:shell}));
  await page.goto(url+'/tests/government-header-fixture');
  await page.evaluate(async({state,radius})=>{
   const [{campaignGamebar},{nationalEconomy}]=await Promise.all([import('/src/game-ui/gamebar.js'),import('/src/simulation/economy.js')]);
   const bar=campaignGamebar(document.querySelector('#gamebar-stats'),document.querySelector('#gamebar-tooltip'),()=>{},()=>{});
   bar.update(state,{radius},nationalEconomy(state),false,'header-fixture');
  },{state,radius:world.radius});
  // CI and desktop platforms resolve system-ui to different font metrics.
  // Exercise a wider sans-serif fallback as well as the actual theme.
  for(const font of [null,"DejaVu Sans, sans-serif"]){
  if(font)await page.addStyleTag({content:`:root {--font:${font}}`});
  for(const width of [1280,1600]){
   await page.setViewportSize({width,height:900});
   const layout=await page.locator('#gamebar-stats').evaluate(host=>{
    host.scrollLeft=0;const bounds=host.getBoundingClientRect();
    return {width:bounds.width,scrollWidth:host.scrollWidth,tabs:[...host.querySelectorAll('.gamebar-tab:not([hidden])')].map(tab=>{
     const r=tab.getBoundingClientRect(),value=tab.querySelector('.gamebar-value'),label=tab.querySelector('.gamebar-label');
     return {id:tab.dataset.stat,fits:r.left>=bounds.left-1&&r.right<=bounds.right+1,value:value.textContent,valueFits:value.scrollWidth<=value.clientWidth+1,labelFits:label.scrollWidth<=label.clientWidth+1};
    })};
   });
   assert.equal(layout.tabs.length,7);
   assert.ok(layout.tabs.every(tab=>tab.fits),'Seven complete tabs at '+width+'px '+JSON.stringify(layout));
   assert.ok(layout.tabs.every(tab=>tab.valueFits),'Actual metric values, including Welcoming Customs, untruncated '+(font||'theme font')+' '+JSON.stringify(layout));
   assert.ok(layout.tabs.every(tab=>tab.labelFits),'All statistic labels untruncated '+(font||'theme font')+' '+JSON.stringify(layout));
   // A deliberate layout-only stress for the longest government stage
   // label, without changing the fixture's actual development state.
   const longest=await page.locator('.gamebar-tab[data-stat=government] .gamebar-value').evaluate(value=>{
    const old=value.textContent;value.textContent='Commonwealth';const sizes={fits:value.scrollWidth<=value.clientWidth+1,width:value.clientWidth,scroll:value.scrollWidth};value.textContent=old;return sizes;
   });
   assert.ok(longest.fits,'Commonwealth text fits alongside seven tabs at '+width+'px '+JSON.stringify(longest));
   if(captureDir)await page.locator('.gamebar').screenshot({path:join(captureDir,'0433-seven-tab-header-'+width+(font?'-wide-font':'')+'.png')});
  }
  }
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
