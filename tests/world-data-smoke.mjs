import {campaignAction} from './campaign-actions.mjs';
import assert from 'node:assert/strict';
import {project,DEFAULT_VIEW} from '../src/geo.js';
import {inspectorFixture} from './world-inspector-smoke.mjs';

export async function checkAtlasZoom(browser,baseUrl){
 const page=await browser.newPage({viewport:{width:1200,height:800},serviceWorkers:'block'});
 const $=id=>page.locator('#'+id);
 const zoom=(direction,count)=>$('zoom-'+direction).evaluate((button,count)=>{
  for(let i=0;i<count;i++)button.click();
 },count);
 try{
  // Two land cells share a diagonal, with an ocean cell along their northern shore.
  const fixture=structuredClone(inspectorFixture);
  const x=180+DEFAULT_VIEW.yaw*180/Math.PI,y=90-DEFAULT_VIEW.pitch*180/Math.PI;
  fixture.pack.vertices=[[-5,-5],[5,-5],[5,5],[-5,5],[-5,-14],[5,-14]].map(([dx,dy])=>({p:[x+dx,y+dy]}));
  fixture.pack.cells=[
   {i:10,p:[x+3,y-3],v:[0,1,2],h:40,biome:6,culture:1},
   {i:11,p:[x-3,y+3],v:[0,2,3],h:46,biome:4,culture:2},
   {i:12,p:[x,y-9],v:[4,5,1,0],h:12,biome:0}
  ];
  fixture.pack.cultures=[{i:1,name:'East',color:'#cc3366'},{i:2,name:'West',color:'#3366cc'}];
  fixture.pack.burgs=[];
  fixture.pack.states=[];
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'diagonal.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(fixture))});
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Atlas ready',null,{timeout:60000});
  await $('atlas-thematic-mode').selectOption('5',{force:true});
  await page.waitForFunction(()=>document.querySelector('#thematic-status').textContent==='');
  await $('legend-toggle').click();
  assert.equal(await $('legend-detail').isVisible(),false);
  await $('legend-toggle').click();
  assert.equal(await $('legend-detail').isVisible(),true);
  await zoom('in',6); // Settles near distance 1.29, outside the old polygon cutoff of 1.18.
  await page.waitForFunction(()=>{
   if(!document.querySelector('#scale').textContent.startsWith('NEAR ORBIT'))return false;
   const overlay=document.querySelector('#cell-overlay');
   if(overlay.hidden)return false;
   const {width,height}=overlay,ctx=overlay.getContext('2d');
   const color=(x,y)=>ctx.getImageData(width/2+x,height/2+y,1,1).data.join(',');
   return color(70,0)==='204,51,102,255'&&color(-70,0)==='51,102,204,255'&&
    color(0,-70)==='204,51,102,255'&&color(0,70)==='51,102,204,255'&&
    color(0,-280)==='14,27,41,255';
  },null,{timeout:30000});
  await zoom('in',4);
  await page.waitForFunction(()=>document.querySelector('#scale').textContent.startsWith('REGIONAL VIEW'));
  await zoom('out',4);
  await page.waitForFunction(()=>document.querySelector('#scale').textContent.startsWith('NEAR ORBIT')&&
   !document.querySelector('#cell-overlay').hidden);
  await zoom('in',4);

  await page.locator('[data-mode="0"]').click();
  await page.evaluate(()=>{
   const indicator=document.querySelector('#terrain-loading');
   window.terrainPreparationStarts=0;
   new MutationObserver(records=>{
    window.terrainPreparationStarts+=records.filter(record=>record.oldValue!==null).length;
   }).observe(indicator,{attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
  });
  await zoom('in',4);
  await page.waitForFunction(()=>document.querySelector('#view-kind').textContent==='3D TERRAIN'&&
   document.querySelector('#terrain-loading').hidden,null,{timeout:60000});
  assert.equal(await page.evaluate(()=>window.terrainPreparationStarts),1);
  await zoom('out',4);
  await page.waitForFunction(()=>document.querySelector('#view-kind').textContent==='ORBITAL VIEW');
  await zoom('in',4);
  await page.waitForFunction(()=>document.querySelector('#view-kind').textContent==='3D TERRAIN',null,{timeout:60000});
  assert.equal(await page.evaluate(()=>window.terrainPreparationStarts),1);
  console.log('PASS: regional polygon fills follow a diagonal border and coastline; terrain preparation appears once per session.');
 }finally{await page.close();}
}

export async function checkWorldData(browser,baseUrl='http://localhost:8080'){
 const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US',reducedMotion:'reduce',
  acceptDownloads:true,serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const $=id=>page.locator('#'+id);
 const dialog=$('studio-dialog');
 const button=(locator,name)=>locator.getByRole('button',{name,exact:true});
 const input=name=>dialog.getByLabel(name,{exact:true});
 const ready=()=>page.waitForFunction(()=>!document.getElementById('atlas-app').hidden&&
  document.getElementById('status').textContent==='Atlas ready'&&!document.getElementById('projects-back').disabled,
  null,{timeout:60000});
 const importWorld=async fixture=>{
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'foundations.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(fixture))});
  await ready();
 };
 const edit=()=>$('entity-edit-settlement').click();
 const atlasClick=async(lon,lat,button='left')=>{
  const box=await $('globe').boundingBox();
  const point=project(lon,lat,box.width,box.height,DEFAULT_VIEW);
  assert.ok(point);
  await page.mouse.click(box.x+point.x,box.y+point.y,{button});
 };
 const radial=async (...actions)=>{
  for(const name of actions)await page.getByRole('menuitem',{name,exact:true}).click();
 };
 const settlement=async name=>$('entity-name').getByText(name,{exact:true}).waitFor();
 const persist=async()=>{
  await campaignAction(page,'project-save');
  await $('project-save-state').getByText('All changes saved locally',{exact:true}).waitFor();
 };
 const worldName='Civilization foundations';
 const search=async (name,kind='Settlement')=>{
  await page.keyboard.press('Control+k');
  await input('Search world').fill(name);
  await button(dialog,name+' '+kind).click();
 };
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.info.mapName=worldName;
  fixture.pack.cells[0]= {...fixture.pack.cells[0],c:[11],pop:8,burg:12,g:0,market:1,development:0,
   prosperity:23,province:1,routes:{11:4}};
  fixture.pack.cells[1]= {...fixture.pack.cells[1],c:[10],pop:0,burg:30,religion:0,culture:0};
  fixture.grid={cells:[{i:0,temp:12,prec:35}]};
  fixture.pack.provinces=[{i:1,name:'Northern Reach',state:7}];
  fixture.pack.markets=[{i:1,name:'West Market'}];
  fixture.pack.routes=[{i:4,name:'Ridge Road'}];
  await page.goto(baseUrl);
  await importWorld(fixture);
  await atlasClick(-45,3,'right');
  await radial('Inspect cell');
  await $('inspect-title').getByText('Cell 10',{exact:true}).waitFor();
  assert.match(await $('inspect-data').textContent(),/12 °C/);
  assert.match(await $('inspect-data').textContent(),/Imported rural population8,000/);
  await button($('inspect-data'),'Valley kin').click();
  await $('studio-dialog-title').getByText('Valley kin',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await button($('inspect-data'),'Kingdom of Westmark').click();
  await settlement('Kingdom of Westmark');
  await $('entity-close').click();

  for(const mode of ['4','5','6','7']){
   await $('atlas-thematic-mode').selectOption(mode,{force:true});
   await $('thematic-legend').waitFor();
   await page.waitForFunction(()=>document.querySelector('#thematic-status').textContent==='',null,{timeout:15000});
   if(mode==='5'){
    await $('thematic-selection').selectOption('1');
    await button($('thematic-legend'),'Inspect').click();
    await $('studio-dialog-title').getByText('Valley kin',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
   }
   if(mode==='7')assert.match(await $('thematic-note').textContent(),/settlements excluded/);
  }
  await page.locator('[data-mode="0"]').click();

  await atlasClick(-46,4,'right');
  await radial('Places','Create settlement');
  await input('Name').fill('Tidecross');
  await input('Settlement type').fill('River city');
  await input('Population').fill('6500');
  assert.equal(await input('Nation').inputValue(),'7','The cell offers nation defaults');
  assert.equal(await input('Province').inputValue(),'1');
  assert.equal(await input('Culture').inputValue(),'1');
  assert.equal(await input('Religion').inputValue(),'1');
  await input('Capital').selectOption('true');
  await input('Port').selectOption('true');
  await input('Fortification').selectOption('false');
  await button(dialog,'Create settlement').click();
  await dialog.getByText(/Westport is the current capital/).waitFor();
  await input('Capital conflict').selectOption('replace');
  await button(dialog,'Create settlement').click();
  await settlement('Tidecross');
  assert.match(await $('entity-content').textContent(),/6,500/);
  await $('entity-close').click();
  await atlasClick(-46,4);
  await settlement('Tidecross');
  await $('entity-close').click();

  await page.locator('[data-workspace=data]').click();
  await $('studio-data-kind').selectOption('burg');
  await $('studio-data-filter').fill('no matching settlement');
  await $('studio-clear-filters').click();
  assert.equal(await $('studio-data-filter').inputValue(),'');
  assert.equal(await $('studio-data-kind').inputValue(),'burg');
  const rows=$('studio-data').locator('tbody tr');
  await rows.first().locator('td').nth(1).click();
  assert.equal(await rows.first().locator('button').getAttribute('aria-pressed'),'true');
  await rows.first().locator('button').press('ArrowDown');
  assert.ok(await rows.nth(1).locator('button').evaluate(control=>document.activeElement===control));
  await page.keyboard.press('Escape');
  assert.equal(await $('studio-data').locator('.database-selected').count(),0);
  await $('studio-data-affiliation').selectOption('7');
  await button($('studio-data'),'Population').click();
  await button($('studio-data'),'Population').click();
  assert.equal(await $('studio-data').locator('tbody tr').first().locator('button').textContent(),'Tidecross');
  assert.equal(await button($('studio-data'),'Eastford').count(),0);
  await button($('studio-data'),'Tidecross').click();
  await button($('studio-data'),'Article').click();
  await button(dialog,'Create article').click();
  await $('studio-article-title').waitFor();
  await $('studio-insert').click();
  await radial('World data','Live population');
  await input('Insert live population').fill('Tidecross');
  await button(dialog,'Tidecross Settlement').click();
  await $('studio-blocks').getByText('6,500 inhabitants',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Minimize article',exact:true}).click();
  await page.keyboard.press('Control+k');
  await input('Search category').selectOption({label:'Settlement'});
  await input('Search world').fill('Tidecross');
  await input('Search world').press('Enter');
  await settlement('Tidecross');
  await edit();
  await input('Population').fill('8400');
  await button(dialog,'Save').click();
  await $('studio-resume').click();
  await $('studio-blocks').getByText('8,400 inhabitants',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Minimize article',exact:true}).click();

  await $('reset').click();
  await edit();
  await button(dialog,'Choose on globe').click();
  await $('studio-placebar').waitFor();
  await atlasClick(-36,4);
  assert.ok(Math.abs(Number(await input('Longitude').inputValue())+36)<.4);
  await button(dialog,'Save').click();
  await $('entity-close').click();
  await atlasClick(-36,4);
  await settlement('Tidecross');
  await $('entity-close').click();
  await page.keyboard.press('Control+z');
  await atlasClick(-46,4);
  await settlement('Tidecross');
  await $('entity-close').click();
  await page.keyboard.press('Control+Shift+z');
  await atlasClick(-36,4);
  await settlement('Tidecross');

  await persist();
  const [download]=await Promise.all([page.waitForEvent('download'),campaignAction(page,'project-backup')]);
  const path=await download.path();
  await page.reload();
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('world-list').locator('.project-card').filter({has:page.getByRole('heading',{name:worldName,exact:true})})
   .getByRole('button',{name:'Open',exact:true}).click();
  await ready();
  await search('Tidecross');
  await settlement('Tidecross');
  assert.match(await $('entity-content').textContent(),/8,400/);

  await campaignAction(page,'projects-back');
  const stored=await page.evaluate(async name=>{
   const store=await import('/src/projects/project-store.js');
   const project=(await store.listProjects()).find(row=>row.name===name);
   await store.createCheckpoint(project.id,'Settlement test');
   const checkpoint=(await store.listCheckpoints(project.id)).find(row=>row.name==='Settlement test');
   const original=await store.openProject(project.id);
   await store.saveEdits(project.id,original.project.revision,{studio:{...original.edits.studio,settlements:[]}});
   await store.restoreCheckpoint(project.id,checkpoint.id);
   const restored=await store.openProject(project.id);
   const copy=await store.duplicateProject(project.id,'Settlement duplicate',checkpoint.id);
   const duplicate=await store.openProject(copy.id);
   await store.transaction(['caches'],'readwrite',({caches})=>new Promise((resolve,reject)=>{
    const read=caches.get(original.foundation.id);
    read.onsuccess=()=>{
     const cache=read.result;
     delete cache.surface.cellData;
     const write=caches.put(cache,original.foundation.id);
     write.onsuccess=resolve;write.onerror=reject;
    };
    read.onerror=reject;
   }));
   return {restored:restored.edits.studio.settlements,duplicate:duplicate.edits.studio.settlements};
  },worldName);
  assert.deepEqual(stored.restored,stored.duplicate);
  assert.equal(stored.restored.find(row=>row.name==='Tidecross').population,8400);
  await $('world-list').locator('.project-card').filter({has:page.getByRole('heading',{name:worldName,exact:true})})
   .getByRole('button',{name:'Open',exact:true}).click();
  await ready();
  await $('reset').click();
  await atlasClick(-46,4,'right');
  await radial('Inspect cell');
  await $('inspect-title').getByText('Cell 10',{exact:true}).waitFor();
  await campaignAction(page,'projects-back');

  await $('world-archive-file').setInputFiles(path);
  await ready();
  await search('Tidecross');
  await settlement('Tidecross');
  assert.match(await $('entity-content').textContent(),/8,400/);
  await $('entity-article-tab').click();
  await button($('entity-content'),'Open article').click();
  await $('studio-blocks').getByText('8,400 inhabitants',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Minimize article',exact:true}).click();
  await edit();
  await button(dialog,'Remove settlement').click();
  await $('world-inspector').waitFor({state:'hidden'});
  await page.locator('[data-workspace=data]').click();
  await button($('sidebar'),'Restore settlement').click();
  await button(dialog,'Tidecross Authored settlement').click();
  await settlement('Tidecross');
  await campaignAction(page,'projects-back');

  const empty=structuredClone(inspectorFixture);
  empty.info.mapName='Uninhabited';
  empty.pack.states=[];empty.pack.burgs=[];
  for(const cell of empty.pack.cells){cell.state=0;cell.burg=0;}
  await importWorld(empty);
  await page.locator('[data-workspace=data]').click();
  await $('studio-add-settlement').click();
  await $('studio-place-center').click();
  await input('Name').fill('First landing');
  await button(dialog,'Create settlement').click();
  await settlement('First landing');
  await persist();
  assert.deepEqual(errors,[]);
  console.log('PASS: cell inspection, four thematic modes, settlement creation, capital conflict, database and search, live article updates, relocation undo/redo, cache migration, refresh, checkpoints, duplication and portable archives.');
 }catch(error){
  console.error('World data browser state',await page.evaluate(()=>({
   entity:document.querySelector('#entity-name').textContent,cell:document.querySelector('#inspect-title').textContent,
   dialog:document.querySelector('#studio-dialog-title').textContent,
   error:document.querySelector('.studio-form-error')?.textContent,
   toast:document.querySelector('#toast').textContent
  })).catch(()=>null),errors);
  throw error;
 }finally{await page.close();}
}

export async function checkOfflineWorldData(browser,baseUrl){
 const context=await browser.newContext({viewport:{width:1000,height:720},reducedMotion:'reduce'});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null,null,{timeout:30000});
  const missing=await page.evaluate(async()=>{
   const {scope}=await navigator.serviceWorker.ready;
   const prefix='worldbuilder-shell-'+encodeURIComponent(scope)+'-';
   const keys=(await caches.keys()).filter(name=>name.startsWith(prefix));
   if(keys.length!==1)return ['expected one active shell cache'];
   const cache=await caches.open(keys[0]);
   const required=['src/world/map-layers.js','src/studio/azgaar-overlay.js','src/world/cell-data.js','src/world/thematic-worker.js','src/world/political-worker.js','src/world/territory-editor.js',
    'src/world/cell-inspector.js','src/game-ui/campaign.js','src/studio/world-database.js','src/projects/archive-worker.js'];
   const matches=await Promise.all(required.map(path=>cache.match(new URL(path,location.href).href)));
   return required.filter((_,index)=>!matches[index]);
  });
  assert.deepEqual(missing,[]);
  await context.setOffline(true);
  await page.reload();
  await page.locator('#project-library[aria-busy=false]').waitFor();
  const markers={type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Point',coordinates:[-20,10]},
   properties:{id:0,name:'Offline refuge',type:'inn'}}]};
  await page.locator('#create-world-files').setInputFiles([
   {name:'offline.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(inspectorFixture))},
   {name:'markers.geojson',mimeType:'application/geo+json',buffer:Buffer.from(JSON.stringify(markers))}
  ]);
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Atlas ready'&&
   !document.getElementById('projects-back').disabled,null,{timeout:60000});
  await page.locator('#atlas-thematic-mode').selectOption('5',{force:true});
  await page.waitForFunction(()=>document.querySelector('#thematic-status').textContent==='',null,{timeout:15000});
  await page.locator('[data-workspace=data]').click();
  await page.locator('#studio-data-kind').selectOption('burg');
  await page.locator('#studio-data').getByRole('button',{name:'Westport',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  await page.locator('#studio-data-kind').selectOption('poi');
  await page.locator('#studio-data').getByRole('button',{name:'Offline refuge',exact:true}).waitFor();
  console.log('PASS: offline shell, source import, thematic worker, settlements and marker table from '+baseUrl);
 }finally{await context.close();}
}

export async function checkCellsGeoJSON(browser,baseUrl){
 const page=await browser.newPage({viewport:{width:1120,height:770},reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  const feature={
   type:'Feature',geometry:{type:'Polygon',coordinates:[[[-75,-20],[0,-20],[0,50],[-75,50],[-75,-20]]]},
   properties:{id:24,type:'island',height:700,biome:6,population:400,state:0,culture:12,religion:0,neighbors:[]}
  };
  await page.locator('#create-world-files').setInputFiles({name:'standalone-cells.geojson',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify({type:'FeatureCollection',features:[feature]}))});
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Atlas ready'&&
   !document.querySelector('#projects-back').disabled,null,{timeout:60000});
  await page.locator('#atlas-thematic-mode').selectOption('7',{force:true});
  await page.waitForFunction(()=>document.querySelector('#thematic-status').textContent==='',null,{timeout:15000});
  assert.match(await page.locator('#thematic-note').textContent(),/includes settlements/);
  const map=await page.locator('#globe').boundingBox();
  await page.mouse.click(map.x+map.width/2,map.y+map.height/2);
  await page.locator('#inspect-title').getByText('Cell 24',{exact:true}).waitFor();
  const inspector=await page.locator('#inspect-data').textContent();
  assert.match(inspector,/Exported population400/);
  assert.match(inspector,/Territorial nationUnassigned/);
  assert.match(inspector,/CultureUnresolved · 12/);
  const river={type:'Feature',geometry:{type:'LineString',coordinates:[[-32,11],[-31.5,10.8]]},
   properties:{id:31,name:'Offshore guide'}};
  await page.getByRole('button',{name:'Import',exact:true}).click();
  await page.getByRole('dialog',{name:'Import world data'}).getByRole('button',{name:'Choose Rivers GeoJSON'}).waitFor();
  await page.locator('#files').setInputFiles({name:'optional-rivers.geojson',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify({type:'FeatureCollection',features:[river]}))});
  await page.waitForFunction(()=>document.querySelector('#river-count').textContent==='1'&&
   !document.querySelector('#projects-back').disabled,null,{timeout:60000});
  await page.getByText('✓ Saved river guides',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS: standalone Cells GeoJSON, combined population density, unresolved civilization IDs and Rivers GeoJSON.');
 }finally{await page.close();}
}
