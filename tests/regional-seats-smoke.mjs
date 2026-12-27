import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {prepared,regionalSeatMap,surveyedAtOldLimit,world} from './fixtures/regional-seat-campaign.mjs';
import {defaultEdits,newProject,sourceFoundation} from '../src/projects/project-schema.js';
import {exportArchive} from '../src/projects/project-archive.js';
import {prepareCampaign} from '../src/projects/campaign.js';
import {campaignAction} from './campaign-actions.mjs';

async function archiveAtOldLimit(){
 const fixture=prepared(),cell=surveyedAtOldLimit(fixture);
 const source=new File([JSON.stringify(regionalSeatMap)],'Vale Cells.geojson',{type:'application/geo+json'});
 globalThis.self??={};
 await import('../src/import-worker.js');
 let surface;
 const post=globalThis.postMessage;
 try{
  globalThis.postMessage=message=>{
   if(message.error)throw Error(message.error);
   if(message.result)surface=message.result.surface;
  };
  await self.onmessage({data:{files:[source]}});
 }finally{globalThis.postMessage=post;}
 const foundation=sourceFoundation([source],surface);
 const project=newProject({surface,foundation,name:'Regional Powers test'});
 const edits={...defaultEdits(),planet:{radius:world.radius},simulation:{...fixture.state,id:project.id}};
 const restored=prepareCampaign({project,foundation,surface,edits});
 const file=await exportArchive(restored);
 return {cell,archive:{name:'regional-powers.world',mimeType:'application/zip',buffer:Buffer.from(await file.arrayBuffer())}};
}

export async function checkRegionalSeats(browser,baseUrl){
 const page=await browser.newPage({viewport:{width:1280,height:830},reducedMotion:'reduce'});
 page.setDefaultTimeout(45000);
 const errors=[];
 const screenshotDir=process.env.WORLDSIM_GOVERNING_SCREENSHOTS;
 if(screenshotDir)await mkdir(screenshotDir,{recursive:true});
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  const {cell,archive}=await archiveAtOldLimit();
  await page.setInputFiles('#world-archive-file',archive);
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');

  const government=page.getByRole('button',{name:'Government · Commonwealth',exact:true});
  await government.click();
  const nav=page.locator('#management-pages');
  await nav.getByRole('button',{name:'Development',exact:true}).click();
  const development=page.locator('#government-development-page');
  await development.getByRole('heading',{name:'Commonwealth',exact:true}).waitFor();
  assert.equal(await development.locator('.civic-stage-point[data-state=earned]').count(),2);
  assert.equal(await development.locator('.civic-stage-point[aria-current=step]').count(),1);
  for(const width of [1600,1280,360]){
   await page.setViewportSize({width,height:width===360?800:900});
   if(!await development.isVisible()){
    await page.locator('[data-workspace="government"]').click();
    if(!await development.isVisible())await nav.getByRole('button',{name:'Development',exact:true}).click();
   }
   await development.waitFor({state:'visible'});
   assert.ok(await development.locator('.civic-stage-band').evaluate(band=>band.scrollWidth<=band.clientWidth+2),'Stage progression fits viewport');
   if(screenshotDir)await page.screenshot({path:join(screenshotDir,'development-'+width+'.png')});
  }
  await page.setViewportSize({width:1280,height:830});
  const frontier=page.locator('#frontier-page');
  const district=frontier.locator('[data-council-key="card:district:'+cell+'"]');
  const claim=district.getByRole('button',{name:'Claim territory',exact:true});
  const seekDistrict=async()=>{
   const previous=frontier.getByRole('button',{name:'Previous districts'});
   while(await previous.isVisible()&&await previous.isEnabled())await previous.click();
   for(let index=0;index<8&&!await district.isVisible();index++){
    const next=frontier.getByRole('button',{name:'Next districts'});
    assert.ok(await next.isEnabled(),'The surveyed test district is on the Frontier list');
    await next.click();
   }
   await district.waitFor();
  };
  const openFrontier=async()=>{
   if(!await frontier.isVisible())await page.locator('[data-workspace="territory"]').click();
   if(!await frontier.isVisible())await page.locator('#management-pages').getByRole('button',{name:'Frontier',exact:true}).click();
   await frontier.getByRole('heading',{name:'Frontier',exact:true}).waitFor();
  };
  await openFrontier();
  await frontier.getByText('13 / 13',{exact:true}).waitFor();
  await seekDistrict();
  assert.equal(await claim.isEnabled(),false);

  await frontier.getByRole('button',{name:'Review regional seats'}).click();
  const local=page.locator('#civic-settlements-page');
  const search=local.getByRole('searchbox',{name:'Find settlements'});
  await search.fill('Ridge');
  await local.getByRole('button',{name:'Select Ridge',exact:true}).click();
  await search.fill('');
  assert.equal(await search.inputValue(),'','Search rerender preserves control identity and value');
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,'settlements-1280.png')});
  assert.equal(await local.locator('.civic-settlement-detail').count(),1,'Only selected settlement renders detail');
  await local.getByRole('button',{name:'Review regional seat',exact:true}).click();
  await local.getByText(/Capacity 13 → 17/).waitFor();
  await page.setViewportSize({width:360,height:800});
  if(!await local.isVisible()){
   await page.locator('[data-workspace="government"]').click();
   if(!await local.isVisible())await nav.getByRole('button',{name:'Settlements',exact:true}).click();
  }
  await local.waitFor({state:'visible'});
  const detail=local.locator('.civic-settlement-detail');
  const mobileContainment=()=>detail.evaluate(node=>{
   const bounds=node.getBoundingClientRect(),limit=Math.min(innerWidth,bounds.right);
   const offenders=[];
   for(const child of node.querySelectorAll('p,h3,h4,h5,li,button,label,select')){
    const box=child.getBoundingClientRect();
    if(!box.width||!box.height)continue;
    if(box.left<bounds.left-2||box.right>limit+2||child.scrollWidth>child.clientWidth+2)offenders.push(child.textContent.trim().slice(0,60)+' [element]');
    if(child.matches('select'))continue;
    const walker=document.createTreeWalker(child,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
     const range=document.createRange();range.selectNodeContents(walker.currentNode);
     if([...range.getClientRects()].some(r=>r.right>limit+2||r.left<bounds.left-2))offenders.push(walker.currentNode.textContent.trim().slice(0,60)+' [text]');
    }
   }
   return offenders;
  });
  assert.deepEqual(await mobileContainment(),[],'All settlement detail text and controls remain inside the visible pane');
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,'settlements-mobile.png')});
  assert.ok(await local.locator('.civic-seat-checks').evaluate(checks=>checks.scrollWidth<=checks.clientWidth+2&&[...checks.querySelectorAll('strong')].every(node=>getComputedStyle(node).whiteSpace==='normal')),'Seat requirements fit narrow mobile layout');
  await local.locator('.civic-seat-checks').scrollIntoViewIfNeeded();
  assert.deepEqual(await mobileContainment(),[],'Scrolling to seat checks cannot horizontally shift the selected detail');
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,'seat-checks-mobile.png')});
  await page.setViewportSize({width:1280,height:830});
  await local.getByRole('button',{name:'Commission regional seat',exact:true}).click();
  await local.getByText('Operational · +4 districts',{exact:true}).waitFor();

  // Governance is an optional overlay, not a replacement for the normal map mode.
  const mode=await page.locator('[data-mode][aria-pressed=true]').getAttribute('data-mode');
  const atlas=page.locator('#economic-map-open');
  await atlas.click();await page.locator('#economic-map-layer').selectOption('governance');
  await page.waitForFunction(()=>document.querySelector('#economic-map-caption').textContent.includes('Your civic atlas'));
  assert.equal(await page.locator('#economic-map-good').isVisible(),false);
  assert.equal(await page.locator('#economic-map-controls .section-title').textContent(),'GOVERNANCE ATLAS');
  assert.match(await page.locator('#economic-map-controls .quality-note').textContent(),/actual authorized supply trails/);
  assert.equal(await page.locator('[data-mode="'+mode+'"]').getAttribute('aria-pressed'),'true');
  await page.waitForFunction(()=>Number(document.querySelector('#economic-map-overlay').dataset.markerCount)>0);
  await page.locator('#economic-map-active-routes').getByText(/Regional seat · \+4 districts/).waitFor();
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,'governance-atlas-1280.png')});
  await page.locator('#economic-map-active-routes').getByRole('button',{name:'Inspect supply route'}).click();
  await page.locator('#logistics-page').waitFor();
  await atlas.click();await page.locator('#economic-map-layer').selectOption('activity');
  await page.waitForFunction(()=>document.querySelector('#economic-map-caption').textContent.includes('Recorded foreign exchanges'));
  assert.equal(await page.locator('#economic-map-controls .section-title').textContent(),'ECONOMIC MAP');
  await page.locator('#economic-map-enabled').uncheck();await atlas.click();
  assert.equal(await page.locator('#economic-map-overlay').isVisible(),false);



  await government.focus();
  await page.locator('#gamebar-tooltip[data-kind=government]:visible').getByText('13 / 17',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await openFrontier();
  await seekDistrict();
  assert.equal(await claim.isEnabled(),true);
  await claim.click();
  await frontier.getByText('14 / 17',{exact:true}).waitFor();
  await seekDistrict();
  await district.getByText('Your district',{exact:true}).waitFor();

  const download=page.waitForEvent('download');
  await campaignAction(page,'project-backup');
  const saved=await readFile(await (await download).path());
  await campaignAction(page,'projects-back');
  await page.waitForSelector('#project-launcher:not([hidden]) #project-library[aria-busy=false]');
  await page.setInputFiles('#world-archive-file',{name:'regional-seat-reload.world',mimeType:'application/zip',buffer:saved});
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
  await openFrontier();
  await frontier.getByText('14 / 17',{exact:true}).waitFor();
  await frontier.getByRole('button',{name:'Review regional seats'}).click();
  await local.getByRole('button',{name:'Select Ridge',exact:true}).click();
  await local.getByRole('button',{name:'Revoke regional seat',exact:true}).click();
  await local.getByText('14 / 13',{exact:true}).waitFor();
  await openFrontier();
  await frontier.getByText(/1 over capacity/).waitFor();
  await seekDistrict();
  await district.getByText('Your district',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
