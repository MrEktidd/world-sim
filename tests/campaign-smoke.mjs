import {project,DEFAULT_VIEW} from '../src/geo.js';
import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';

export async function checkCampaign(browser,url){
 const page=await browser.newPage({viewport:{width:1140,height:760},reducedMotion:'reduce'});
 const errors=[];
 page.setDefaultTimeout(60000);
 page.on('pageerror',e=>errors.push(e.message));
 const fixture=structuredClone(inspectorFixture);
 fixture.settings.distanceUnit='km';
 fixture.settings.distanceScale=Math.PI/9; // Imported radius is 20 km.
 fixture.pack.cells[0].c=[11];
 fixture.pack.cells[1].c=[10];
 const ready=()=>page.waitForSelector('#atlas-app:not([hidden]):not([inert])');
 const text=id=>page.innerText('#'+id);
 const click=id=>page.click('#'+id);
 const verify=async date=>{
  await ready();
  assert.equal(await text('date'),date);
  assert.equal(await text('pause'),'Resume');
  assert.match(await text('overview'),/Riva[\s\S]*240[\s\S]*144/);
  assert.equal(await page.locator('#inventory tr').filter({hasText:'Food'}).locator('td').last().textContent(),'480 rations');
  assert.equal(await page.locator('#entity-edit-settlement,.resource-brush,[data-workspace="library"],#edit-rivers,#territory-tools').count(),0);
  assert.equal(await page.isVisible('#planet-open'),false);
  assert.equal(await page.isVisible('#resource-rules-open'),false);
  await page.waitForFunction(()=>document.querySelector('#thematic-status').textContent==='');
  assert.equal(await page.isVisible('#politics-overlay'),true);
  assert.match(await text('thematic-keys'),/Sola/);
  await page.click('[data-workspace="history"]');
  assert.equal((await text('chronicle')).split('Sola was founded at Riva.').length,2);
  await page.click('[data-workspace="atlas"]');
  await page.getByRole('button',{name:'Overview',exact:true}).click();
 };
 try{
  await page.goto(url);
  await page.waitForSelector('#project-library[aria-busy=false]');
  await page.setInputFiles('#create-world-files',{name:'incomplete.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(inspectorFixture))});
  await page.waitForFunction(()=>document.querySelector('#project-message').textContent.includes('adjacency'));
  assert.equal(await page.locator('.project-card').count(),0);
  await page.setInputFiles('#create-world-files',{name:'dawn.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.waitForSelector('#campaign-setup[open]');
  assert.equal(await page.isVisible('#atlas-app'),false);
  await page.fill('#campaign-name','First dawn');
  await page.check('#keep-cultures');
  await page.uncheck('#setup-lakes-enabled');
  assert.equal(await page.isDisabled('#setup-lakes-seed'),true);
  await page.check('#setup-lakes-enabled');
  await page.fill('#setup-lakes-seed','Westmark lakes');
  await page.selectOption('#setup-lakes-size','large');
  const originalPreview=await page.locator('#setup-map').evaluate(c=>c.toDataURL());
  const landShare=()=>page.locator('#setup-metrics dt').filter({hasText:'Land / planet surface'}).evaluate(dt=>parseFloat(dt.nextElementSibling.textContent));
  const originalLand=await landShare();
  await page.fill('#setup-radius','40');
  assert.match(await text('setup-metrics'),/Diameter\s+80 km/);
  assert.ok(await landShare()<originalLand);
  assert.notEqual(await page.locator('#setup-map').evaluate(c=>c.toDataURL()),originalPreview);
  await click('setup-fit');
  assert.equal(await page.inputValue('#setup-radius'),'10');
  assert.match(await text('setup-polar-note'),/60° north\/south/);
  assert.ok(await page.locator('#setup-map').evaluate(canvas=>{
   const {width,height}=canvas;
   const pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
   for(let y=0;y<height;y++){
    if(y>=Math.floor(height/12)&&y<Math.ceil(height*11/12))continue;
    for(let x=0;x<width;x++){
     const i=(y*width+x)*4;
     if(pixels[i]!==36||pixels[i+1]!==59||pixels[i+2]!==75)return false;
    }
   }
   return true;
  }));
  assert.ok(await landShare()>originalLand);
  await page.fill('#setup-radius','40');
  await click('setup-next');
  await page.waitForFunction(()=>document.querySelector('#setup-preview-status').textContent.includes('area-weighted'));
  await page.locator('#setup-rule-frequency').evaluate(e=>{e.value=125;e.dispatchEvent(new Event('input'));});
  for(const id of ['setup-randomize','setup-randomize-individual']){
   assert.ok(await page.isVisible('#'+id));
   await page.click('#'+id,{trial:true});
  }
  const randomize=()=>page.locator('#setup-randomize').evaluate(button=>{
   const random=Math.random;
   try{Math.random=()=>.2;button.click();}finally{Math.random=random;}
  });
  await randomize();
  assert.equal(await page.inputValue('#setup-rule-frequency'),'80');
  assert.equal(await page.inputValue('#setup-rule-size'),'70');
  assert.equal(await page.inputValue('#setup-rule-richness'),'60');
  await page.selectOption('#setup-resource','iron');
  await page.check('#setup-override');
  await randomize();
  assert.equal(await page.isChecked('#setup-override'),false);
  await page.locator('#setup-randomize-individual').evaluate(button=>{
   const random=Math.random;
   let calls=0;
   try{Math.random=()=>calls++<3?.2:.6;button.click();}finally{Math.random=random;}
  });
  assert.equal(await page.isChecked('#setup-override'),true);
  assert.equal(await page.inputValue('#setup-rule-frequency'),'190');
  await page.selectOption('#setup-resource','copper');
  assert.equal(await page.inputValue('#setup-rule-frequency'),'80');
  await page.selectOption('#setup-resource','iron');
  await page.locator('#setup-rule-richness').evaluate(e=>{e.value=80;e.dispatchEvent(new Event('input'));});
  await click('setup-back');
  assert.equal(await page.inputValue('#setup-radius'),'40');
  await click('setup-next');
  await click('setup-next');
  await page.selectOption('#setup-resource','oak');
  assert.equal(await page.locator('#setup-world-roll').count(),0);
  assert.equal(await page.locator('#setup-randomize').innerText(),'Randomize ecosystems together');
  assert(!(await page.locator('#setup-local').isVisible()));
  await randomize();
  await click('setup-back');
  assert.equal(await page.inputValue('#setup-resource'),'iron');
  assert.equal(await page.inputValue('#setup-rule-richness'),'80');
  await click('setup-next');
  assert.equal(await page.inputValue('#setup-resource'),'oak');
  assert.equal(await page.inputValue('#setup-rule-richness'),'60');
  await page.check('#setup-guarantee');
  await page.locator('#setup-resource-advanced summary').click();
  await click('setup-local');
  await click('setup-next');
  await ready();
  assert.equal(await page.isVisible('#founding-guide'),true);
  const globe=page.locator('#globe');
  const fullSize=await globe.evaluate(canvas=>canvas.clientWidth);
  await page.waitForFunction(width=>document.querySelector('#globe').width===width,fullSize);
  await click('zoom-in');
  await page.waitForFunction(width=>document.querySelector('#globe').width<width,fullSize);
  await page.waitForFunction(width=>document.querySelector('#globe').width===width,fullSize);
  await click('reset');
  const catalog=()=>page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const [record]=await store.listProjects();
   const {edits}=await store.openProject(record.id);
   const eco=edits.generation.rules.ecosystem;
   if(!eco.guarantee||eco.offsets.oak!==1)throw Error('Lost ecosystem settings');
   return edits.planet.hydrology;
  });
  const lakes=await catalog();
  assert.equal(lakes.seed,'Westmark lakes');
  assert.ok(lakes.features.length>0);
  const {x,y,width,height}=await globe.boundingBox();
  const point=lakes.features.map(lake=>project(lake.lon,lake.lat,width,height,DEFAULT_VIEW))
   .find(p=>p&&p.x>40&&p.x<width-100&&p.y>150&&p.y<height-130);
  assert.ok(point,'there is a generated lake visible on the starting globe');
  await page.mouse.move(x+point.x,y+point.y);
  await page.waitForFunction(()=>document.querySelector('#political-tooltip').textContent==='Generated lake');
  await page.mouse.click(x+point.x,y+point.y);
  assert.match(await text('inspect-title'),/Generated lake/);
  assert.match(await text('inspect-data'),/Land coverage[\s\S]*Water coverage/);
  assert.match(await text('site'),/Select dry land/);

  await page.fill('#nation','Sola');
  await page.fill('#capital','Riva');
  assert.equal(await page.isVisible('#planet-open'),false);
  await page.selectOption('#atlas-thematic-mode','5');
  await page.waitForFunction(()=>document.querySelector('#thematic-status').textContent==='');
  assert.match(await text('thematic-keys'),/Valley kin/);
  await page.click('[data-mode="3"]');
  await page.waitForSelector('#resource-filters input',{state:'attached'});
  assert.match(await page.textContent('#resource-imported'),/Moonstone/);
  if(!await page.isVisible('#resource-search'))await click('studio-resource-toggle');
  await page.fill('#resource-search','oak');
  assert.equal(await page.locator('#resource-filters label').count(),1);
  await page.check('#resource-filters label input');
  await page.waitForSelector('#resource-progress',{state:'hidden'});
  await page.fill('#resource-search','Trees');
  const allTrees=page.locator('#resource-filters summary input');
  await allTrees.check();
  assert.equal(await page.locator('#resource-filters label input:checked').count(),10);
  await allTrees.uncheck();
  assert.equal(await page.locator('#resource-filters label input:checked').count(),0);
  await click('studio-resource-toggle');
  await page.click('[data-mode="0"]');
  await click('close-inspector');
  await click('globe');
  assert.match(await text('site'),/Cell 10 .*2 cells/);
  assert.match(await text('inspect-data'),/Moonstone/);
  await click('found');
  assert.equal(await page.isVisible('#founding-guide'),false);
  await click('capital-focus');
  assert.match(await text('entity-content'),/Sola[\s\S]*240[\s\S]*480/);
  await page.getByRole('button',{name:'Sola',exact:true}).first().click();
  assert.match(await text('entity-content'),/Rural population\s+0/);
  await click('entity-resources-tab');
  await page.waitForFunction(()=>document.querySelector('#entity-content').textContent.includes('Moonstone'));
  assert.match(await text('entity-content'),/Generated potential/i);
  await click('entity-close');
  await page.click('[data-workspace=population]');
  assert.match(await page.locator('#workforce-stats').innerText(),/240[\s\S]*144/);
  await page.keyboard.press('Control+k');
  await page.fill('#global-search-query','Riva');
  await page.keyboard.press('Enter');
  assert.equal(await text('entity-name'),'Riva');
  assert.equal(await page.locator('#population-page').isVisible(),true);
  await click('entity-pin');
  const viewport=await globe.boundingBox();
  const management=await page.locator('#map-chrome').boundingBox();
  const center={x:management.x+management.width/2,y:viewport.y+viewport.height/2};
  await page.mouse.click(center.x,center.y);
  assert.equal(await text('entity-name'),'Riva');
  await click('entity-pin');
  await click('entity-close');
  const clearMap=await page.locator('#map-chrome').boundingBox();
  await page.mouse.click(clearMap.x+clearMap.width/2,viewport.y+viewport.height/2,{button:'right'});
  assert.equal(await page.locator('#globe-context-menu').isVisible(),true);
  await page.locator('[data-action=measure]').click();
  assert.match(await text('measure-result'),/1 points/);
  await click('measure-close');
  await page.keyboard.press('Control+k');
  await page.fill('#global-search-query','opacity');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#appearance-page').isVisible(),true);
  const subnav=await page.locator('#management-navigation').boundingBox();
  const body=await page.locator('.management-panel').boundingBox();
  const rail=await page.locator('.rail').boundingBox();
  assert.ok(subnav.x>=rail.x+rail.width-1 && body.x>=subnav.x+subnav.width-1);
  assert.equal(subnav.y,body.y);
  await page.getByRole('button',{name:'Graphics',exact:true}).click();
  assert.ok(await page.locator('#graphics-page').isVisible());
  const graphicsWidth=(await page.locator('#management-content').boundingBox()).width;
  const branch=page.locator('#management-pages > li').filter({has:page.getByRole('button',{name:'Graphics',exact:true})});
  await branch.locator('ul').getByRole('button',{name:'Environment',exact:true}).click();
  assert.ok(await page.locator('#environment-page').isVisible());
  assert.notEqual((await page.locator('#management-content').boundingBox()).width,graphicsWidth);
  const resize=page.locator('#studio-sidebar-resize');
  await resize.press('ArrowRight');
  const resized=(await page.locator('#management-content').boundingBox()).width;
  await click('management-back');
  assert.ok(await page.locator('#graphics-page').isVisible());
  await branch.getByRole('button',{name:'Environment',exact:true}).click();
  assert.equal((await page.locator('#management-content').boundingBox()).width,resized);
  const title=page.locator('.studio-side-header');
  const toolbar=page.locator('#studio-mapbar');
  const contents=page.locator('#management-content');
  const initialTitle=await title.boundingBox();
  const initialToolbar=await toolbar.boundingBox();
  await resize.press('End');
  const expandedBody=await contents.boundingBox();
  const fixedToolbar=await toolbar.boundingBox();
  assert.deepEqual(await title.boundingBox(),initialTitle);
  assert.deepEqual(fixedToolbar,initialToolbar);
  assert.ok(expandedBody.width>resized && expandedBody.x+expandedBody.width>fixedToolbar.x);
  assert.ok(expandedBody.y>=fixedToolbar.y+fixedToolbar.height);
  assert.ok(await contents.evaluate(el=>getComputedStyle(el.querySelector('#environment-page label')).fontSize==='12px'));
  await click('show-layers');
  const layers=page.locator('#studio-layers');
  assert.ok(await layers.isVisible());
  await layers.locator('label').first().click({trial:true});
  await click('show-layers');
  await page.getByRole('button',{name:'Appearance',exact:true}).click();
  assert.equal(await page.locator('#environment-page').isVisible(),false);
  await page.click('[data-workspace=territory]');
  await page.getByRole('button',{name:'World data',exact:true}).click();
  await page.click('[data-workspace=atlas]');
  await page.click('[data-workspace=territory]');
  assert.equal(await page.locator('#source-page').isVisible(),true);
  await page.selectOption("#atlas-thematic-mode","7");
  await page.waitForFunction(()=>document.querySelector("#thematic-status").textContent==="");
  await page.selectOption("#atlas-thematic-mode","4");
  await page.selectOption('#speed','10');
  await click('pause');
  await page.waitForFunction(()=>!document.querySelector('#date').textContent.startsWith('Day 1 ·'));
  await click('pause');
  const date=await text('date');
  await verify(date);
  await page.click('[data-workspace=settings]');
  const surface=selector=>page.locator(selector).evaluate(el=>{
   const style=getComputedStyle(el);
   return [style.backgroundColor,style.backdropFilter];
  });
  const managementSurfaces=['#management-content','#management-navigation','.studio-side-header'];
  await page.fill('#ui-blur','0');
  for(const selector of managementSurfaces)assert.equal((await surface(selector))[1],'none');
  await click("appearance-reset");
  assert.equal(await page.inputValue("#ui-transparency"),"12");
  await page.fill('#ui-transparency','30');
  await page.fill('#ui-blur','8');
  await page.mouse.move(0,0);
  const selectedBefore=await surface("[data-workspace=settings]");
  await page.fill('#ui-highlight','#bb7030');
  assert.notDeepEqual(await surface("[data-workspace=settings]"),selectedBefore);
  for(const selector of managementSurfaces){
   const [background,blur]=await surface(selector);
   assert.equal(blur,'blur(8px)');
   assert.match(background,/0\.835/);
  }
  assert.match((await surface('#studio-mapbar'))[0],/0\.7/);
  await page.fill('#ui-transparency','90');
  for(const selector of managementSurfaces)assert.match((await surface(selector))[0],/0\.505/);
  assert.match((await surface('#world-inspector'))[0],/0\.505/);
  assert.match((await surface('#studio-mapbar'))[0],/0\.1/);
  await page.fill('#ui-transparency','30');
  assert.equal(await page.locator('#management-content').evaluate(el=>getComputedStyle(el).scrollbarWidth),'thin');
  const leftDock=await page.locator('#sidebar').boundingBox();
  const map=await globe.boundingBox();
  const chrome=await page.locator('#map-chrome').boundingBox();
  assert.ok(map.x < chrome.x && map.x <= leftDock.x);
  const iconOffsets=await page.locator('.rail-btn').evaluateAll(buttons=>buttons.map(button=>{
   const icon=button.firstElementChild.getBoundingClientRect();
   const label=button.lastElementChild.getBoundingClientRect();
   return Math.abs(icon.left+icon.width/2-label.left-label.width/2);
  }));
  assert.ok(iconOffsets.every(offset=>offset<1));
  for(const selector of ['#atlas-app .top','#atlas-app .rail','#atlas-app footer'])
   assert.match((await surface(selector))[0],/0\.97/);
  await page.click('[data-workspace=territory]');
  await click('project-save');
  const download=page.waitForEvent('download');
  await click('project-backup');
  const archive=await readFile(await (await download).path());
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector('#project-library[aria-busy=false]');
  assert.equal(await page.inputValue('#ui-highlight'),'#bb7030');
  assert.equal(await page.inputValue('#ui-blur'),'8');
  assert.equal(await page.inputValue('#ui-transparency'),'30');
  await page.getByRole('button',{name:'Open',exact:true}).first().click();
  await ready();
  assert.equal(await page.locator('#source-page').isVisible(),true);
  await verify(date);
  assert.deepEqual(await catalog(),lakes);
  await page.context().setOffline(false);
  await click('projects-back');
  await page.waitForSelector('#project-launcher:not([hidden]) #project-library[aria-busy=false]');
  await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const [original]=await store.listProjects();
   await store.createCheckpoint(original.id,'Dawn');
   const point=(await store.listCheckpoints(original.id)).find(c=>c.name==='Dawn');
   const copy=await store.duplicateProject(original.id,'Checkpoint test',point.id);
   const before=await store.openProject(original.id),after=await store.openProject(copy.id);
   if(before.edits.planet.placement?.scale!==.5||JSON.stringify(before.edits.planet)!==JSON.stringify(after.edits.planet)||
      JSON.stringify(before.edits.simulation)!==JSON.stringify(after.edits.simulation)||
      before.foundation.id!==after.foundation.id)throw Error('Checkpoint copy lost state.');
   await store.deleteProject(copy.id);
  });
  await page.setInputFiles('#world-archive-file',{name:'copy.world',mimeType:'application/zip',buffer:archive});
  await verify(date);
  assert.deepEqual(await catalog(),lakes);
  assert.equal(await page.evaluate(async()=>{const store=await import('/src/projects/project-store.js');return (await store.listProjects()).filter(p=>p.simulationVersion===2).length;}),2);
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#pause'),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log('Campaign import, founding, inspection, clock, offline reload, archive and narrow layout passed.');
 }catch(error){
  console.error(errors,await page.innerText('body'));
  throw error;
 }finally{await page.close();}
}

if(import.meta.main){
 const {chromium}=createRequire(import.meta.url)('playwright');
 const browser=await chromium.launch({executablePath:process.env.WORLDBUILDER_CHROMIUM??'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try{await checkCampaign(browser,process.env.WORLDBUILDER_TEST_URL??'http://localhost:8080');}
 finally{await browser.close();}
}
