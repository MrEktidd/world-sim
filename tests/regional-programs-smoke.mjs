import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {foodBenchmarkMap,landRecord} from '../scripts/benchmark-food-labour.mjs';
import {defaultEdits,newProject,sourceFoundation} from '../src/projects/project-schema.js';
import {exportArchive} from '../src/projects/project-archive.js';
import {command,advanceCampaign} from '../src/simulation/engine.js';
import {destination} from '../src/world/operating-region.js';
import {campaignAction} from './campaign-actions.mjs';

async function campaignArchive(){
 const {world,surface,edits}=landRecord;
 const files=[new File([JSON.stringify(foodBenchmarkMap)],'regional-campaign.json',{type:'application/json'})];
 const foundation=sourceFoundation(files,surface);
 const project=newProject({surface,foundation,name:'Commonwealth browser checkpoint'});
 let state=command({...edits.simulation,id:project.id,scenario:{...edits.simulation.scenario,foodDays:180,logs:28,stone:90}},
  {type:'found',cell:130,nation:'Commonwealth',capital:'Hearth',color:'#739c8a'},world);
 const act=input=>{state=command(state,input,world);};
 const advance=days=>{state=advanceCampaign(state,days,world);};
 const home=state.settlements[0];
 const point=(town,metres,bearing)=>destination(town.position,metres,bearing,world.radius);
 for(const [name,bearing] of [['Ridge',1],['Fieldstead',4]]){
  act({type:'place-entity',definitionId:'settlement',name,position:point(home,6500,bearing)});
  act({type:'send-founders',originId:home.id,destinationId:state.settlements.at(-1).id,population:24,foodDays:0});
 }
 advance(1);
 // Seed only the civic gate so this browser test starts at the program controls.
 state={...state,nations:state.nations.map(nation=>({...nation,knowledge:[...nation.knowledge,'record-keeping','charters'],
  development:{stage:'commonwealth',stageDay:1,paths:{industry:1}}}))};
 const place=(definitionId,town,metres,bearing)=>{
  act({type:'place-entity',definitionId,position:point(town,metres,bearing),settlementId:town.id,associationMode:'manual'});
  return state.facilities.at(-1).id;
 };
 for(const [definitionId,bearing] of [['records-office',0],['public-works',2],['woodworking-shelter',4]]){
  const id=place(definitionId,home,145,bearing);
  act({type:'queue-construction',id});act({type:'assign-workers',holderId:id,workers:3});
 }
 advance(4);
 place('plank-storehouse',state.settlements[1],145,2);
 act({type:'set-economic-plan',townId:home.id,resourceId:'pine-planks',amount:3,specialization:'manufacturing'});
 const archive=await exportArchive({project,foundation,edits:{...defaultEdits(),...edits,simulation:state}});
 return {name:'regional-campaign.world',mimeType:'application/zip',buffer:Buffer.from(await archive.arrayBuffer())};
}

export async function checkRegionalPrograms(browser,baseUrl){
 const page=await browser.newPage({viewport:{width:1380,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
 page.setDefaultTimeout(35000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const screenshotDir=process.env.WORLDSIM_PROGRAM_SCREENSHOTS;
 if(screenshotDir)await mkdir(screenshotDir,{recursive:true});
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await page.setInputFiles('#world-archive-file',await campaignArchive());
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
  const governing=page.getByRole('button',{name:'Government · Commonwealth',exact:true});
  const showPrograms=async()=>{await governing.click();await page.locator('#management-pages').getByRole('button',{name:'Programs',exact:true}).click();};
  await showPrograms();
  const panel=page.locator('#government-programs-page');
  await panel.getByRole('heading',{name:'Programs',exact:true}).waitFor();
  const section=id=>panel.locator('details[data-council-key="regional-'+id+'"]');
  const expand=async id=>{
   const details=section(id);
   if(!await details.evaluate(node=>node.open))await details.locator('summary').click();
   await details.locator('.civic-program-body').waitFor();
   return details;
  };

  const food=await expand('food');
  await food.getByRole('checkbox',{name:'Hearth',exact:true}).check();
  await food.getByRole('checkbox',{name:'Ridge',exact:true}).check();
  await food.getByRole('button',{name:'Review Food Security plan'}).click();
  await food.getByText(/first delivery in/).waitFor();
  await food.getByLabel('Target days of food').selectOption('30');
  assert.equal(await food.getByRole('button',{name:'Authorize Food Security'}).count(),0,'Changing reserve target invalidates prior consent');
  await food.getByLabel('Target days of food').selectOption('21');
  await food.getByRole('button',{name:'Review Food Security plan'}).click();
  await food.getByText(/first delivery in/).waitFor();
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,'food-security.png')});
  await food.getByRole('button',{name:'Authorize Food Security'}).click();
  await food.getByRole('button',{name:'Pause program'}).click();
  await food.getByText(/Paused · carriers finish/).waitFor();
  await food.getByRole('button',{name:'Resume program'}).click();
  await food.getByRole('button',{name:'Inspect shipment'}).click();
  const logistics=page.locator('#logistics-page');
  const foodRoute=logistics.locator('[data-logistics-route]').filter({hasText:'Managed by Food Security'});
  await foodRoute.getByText(/Saving a manual edit/).waitFor();
  await foodRoute.getByRole('button',{name:'Manage at origin'}).click();
  const supply=page.locator('.supply-panel');
  await supply.getByRole('button',{name:'Edit route',exact:true}).click();
  await supply.getByText(/Saving takes manual control of this route/).waitFor();
  await supply.getByRole('button',{name:'Save route · take manual control',exact:true}).waitFor();
  await supply.getByRole('button',{name:'Cancel',exact:true}).click();

  await showPrograms();
  const industry=await expand('industry');
  await industry.getByLabel('Workshop recipe').selectOption({label:'Woodworking Shelter · Saw pine'});
  const buffer=industry.getByLabel('Export buffer (boards)');
  await buffer.fill('8');await buffer.press('Tab');
  await industry.getByRole('button',{name:'Review Industrial Development plan'}).click();
  await industry.getByText(/protected locally/).waitFor();
  await industry.getByRole('button',{name:'Authorize Industrial Development'}).click();
  await industry.getByRole('button',{name:'Inspect production order'}).waitFor();

  const works=await expand('works');
  assert.equal(await industry.evaluate(node=>node.open),false);
  await works.getByLabel('Project for Ridge',{exact:true}).selectOption({label:'Plank Storehouse'});
  await works.getByRole('button',{name:'Review Public Works plan'}).click();
  await works.getByText('Waiting for local materials',{exact:true}).waitFor();
  await works.getByRole('button',{name:'Authorize Public Works'}).click();
  await works.getByRole('button',{name:'Find material supply'}).click();
  await page.locator('#national-economy-page').getByRole('heading',{name:'Supply options'}).waitFor();

  await governing.focus();
  const tip=page.locator('#gamebar-tooltip[data-kind=government]:visible');
  for(const title of ['Food Security','Industrial Development','Public Works'])await tip.getByText(title,{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:360,height:800});
  await showPrograms();
  const mobileWorks=await expand('works');
  assert.ok(await mobileWorks.evaluate(node=>node.scrollWidth<=node.clientWidth+2),'Public Works fits a 360 px view');
  const readable=async section=>section.locator('.civic-program-entry').evaluateAll(rows=>rows.length>0&&rows.every(row=>{
   const contentWidth=row.clientWidth-parseFloat(getComputedStyle(row).paddingLeft)-parseFloat(getComputedStyle(row).paddingRight);
   const wide=[...row.children].filter(child=>child.matches('p,.civic-actions,.civic-project-cost,.civic-picker'));
   return getComputedStyle(row).gridTemplateColumns.split(' ').length===1&&wide.every(child=>child.getBoundingClientRect().width>=contentWidth*.94);
  }));
  assert.ok(await readable(mobileWorks),'Public Works status, costs and actions use the full content width');
  const cost=mobileWorks.locator('.civic-project-cost');
  await cost.getByText('Any wooden planks',{exact:true}).waitFor();
  assert.equal(await cost.getByText('Birch planks',{exact:true}).count(),0,'Compatible planks use a compact grouped link');
  if(screenshotDir)await mobileWorks.screenshot({path:join(screenshotDir,'public-works-mobile.png')});
  const mobileIndustry=await expand('industry');
  assert.ok(await readable(mobileIndustry),'Industry status, costs and actions use the full content width');
  assert.equal(await mobileIndustry.locator('summary .civic-development-status').evaluate(node=>getComputedStyle(node).whiteSpace),'nowrap','Program status stays on one line at mobile width');
  if(screenshotDir)await mobileIndustry.screenshot({path:join(screenshotDir,'industry-mobile.png')});
  await page.setViewportSize({width:1380,height:900});
  const download=page.waitForEvent('download');
  await campaignAction(page,'project-backup');
  const archive=await readFile(await (await download).path());
  await campaignAction(page,'projects-back');
  await page.waitForSelector('#project-launcher:not([hidden]) #project-library[aria-busy=false]');
  await page.setInputFiles('#world-archive-file',{name:'commonwealth-reload.world',mimeType:'application/zip',buffer:archive});
  await page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
  await showPrograms();
  for(const id of ['food','industry','works'])await section(id).locator('summary [data-authorization=authorized]').waitFor();
  const restoredFood=await expand('food');
  await restoredFood.getByRole('button',{name:'Inspect shipment'}).click();
  await foodRoute.getByRole('button',{name:'Manage at origin'}).click();
  const manual=supply.locator('.supply-route').filter({hasText:'Food Security'});
  const heading=await manual.locator('h4').textContent();
  await manual.getByRole('button',{name:'Edit route',exact:true}).click();
  const confirm=supply.getByRole('button',{name:'Save route · take manual control',exact:true});
  await confirm.click();
  await supply.locator('.supply-route').filter({has:page.getByRole('heading',{name:heading,exact:true})}).waitFor();
  assert.equal(await supply.locator('.supply-route').filter({hasText:'Food Security'}).count(),0,'Manual edit keeps route but removes program ownership');
  await showPrograms();
  await section('food').locator('summary [data-authorization=authorized]').waitFor();
  await section('food').locator('summary').getByText('Needs attention',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
