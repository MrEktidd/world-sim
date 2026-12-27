import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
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
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  const {cell,archive}=await archiveAtOldLimit();
  await page.setInputFiles('#world-archive-file',archive);
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');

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
  await local.getByRole('button',{name:'Review regional seat',exact:true}).click();
  await local.getByText(/Capacity 13 → 17/).waitFor();
  await local.getByRole('button',{name:'Commission regional seat',exact:true}).click();
  await local.getByText('Operational · +4 districts',{exact:true}).waitFor();

  const government=page.getByRole('button',{name:'Government · Commonwealth',exact:true});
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
  await local.getByRole('button',{name:'Revoke regional seat',exact:true}).click();
  await local.getByText('14 / 13',{exact:true}).waitFor();
  await openFrontier();
  await frontier.getByText(/1 over capacity/).waitFor();
  await seekDistrict();
  await district.getByText('Your district',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
