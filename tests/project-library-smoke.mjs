import {campaignAction} from './campaign-actions.mjs';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const fixture={
 info:{mapName:'Independent world',width:90,height:60,mapId:'independent',seed:'321'},
 mapCoordinates:{lonW:-90,lonT:180,latN:60,latT:120},
 pack:{vertices:[{p:[0,0]},{p:[90,0]},{p:[90,60]},{p:[0,60]}],
  cells:[{i:0,p:[45,30],v:[0,1,2,3],h:36,biome:6,good:1}],goods:[{i:1,name:'Copper',color:'#cc8844'}],
  states:[{i:0}],burgs:[{i:0}]}
};

export async function checkProjectLibrary(browser,baseUrl='http://localhost:8080'){
 const dir=await mkdtemp(join(tmpdir(),'worldbuilder-project-'));
 const page=await browser.newPage({viewport:{width:1050,height:760},reducedMotion:'reduce',acceptDownloads:true});
 const issues=[];
 page.on('pageerror',error=>issues.push(error.message));
 let fresh;
 const card=(page,name)=>page.locator('.project-card', {has:page.getByRole('heading',{name,exact:true})});
 const atlasReady=page=>page.waitForFunction(()=>document.getElementById('status').textContent==='Atlas ready'&&
  !document.getElementById('atlas-app').hidden&&!document.getElementById('projects-back').disabled,null,{timeout:60000});
 const record=(page,name)=>page.evaluate(async name=>{
  const store=await import('/src/projects/project-store.js');
  const project=(await store.listProjects()).find(project=>project.name===name);
  const value=await store.openProject(project.id);
  return {project:value.project,edits:value.edits,type:value.foundation.type,foundationId:value.foundation.id};
 },name);
 const flush=async page=>{
  await campaignAction(page,'project-save');
  await page.waitForFunction(()=>document.getElementById('project-save-state').textContent==='All changes saved locally');
 };
 try{
  await page.addInitScript(()=>{
   window.gpuAllocations={textures:0,buffers:0};
   for(const [method,key] of [['createTexture','textures'],['createBuffer','buffers']]){
    const native=WebGL2RenderingContext.prototype[method];
    WebGL2RenderingContext.prototype[method]=function(...args){
     if(this.canvas instanceof HTMLCanvasElement&&this.canvas.id==='globe')window.gpuAllocations[key]++;
     return native.apply(this,args);
    };
   }
  });
  // Seed the previous browser format before the launcher has run.
  await page.goto(baseUrl+'/package.json');
  const legacy=await page.evaluate(async()=>{
   const {loadPreview}=await import('/src/preview.js');
   const {writeSurface,writeResourcePaint}=await import('/src/surface-cache.js');
   const {legacyPlanetKey}=await import('/src/planet-settings.js');
   const {saveLabelPositions}=await import('/src/politics-model.js');
   const {saveGeology}=await import('/src/geology.js');
   const {makeRiver}=await import('/src/river-model.js');
   const surface={...await loadPreview(),name:'Recovered Damia',source:'FMG full JSON',
    planet:{id:'migration-example',seed:'123',radiusKm:8032},riverEdited:true,
    riverModel:[makeRiver('new-route',[[1920,880],[1940,892]],{name:'Edited River'})]};
   surface.rivers=1;
   const key=legacyPlanetKey(surface);
   const paint=[{resource:'copper',radius:.01,phase:1,centers:[[0,0,1]],breaks:[]}];
   const geology=[{profile:1,position:[0,0,1,.999]}];
   const labels=[['state:10',[20,30]]];
   await writeSurface(surface);
   await writeResourcePaint(key,paint);
   localStorage.setItem(key,JSON.stringify({radius:8200,units:'km'}));
   saveLabelPositions(key,new Map(labels));
   saveGeology(surface,geology);
   return {rivers:surface.riverModel,paint,geology,labels};
  });
  await page.goto(baseUrl);
  const recovered=card(page,'Recovered Damia');
  await recovered.waitFor();
  const migrated=await record(page,'Recovered Damia');
  assert.equal(migrated.edits.planet.radius,8200);
  for(const key of Object.keys(legacy))assert.deepEqual(migrated.edits[key],legacy[key]);
  const other=await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const project=(await store.listProjects())[0];
   // Abort after queuing a write to verify it never becomes a visible partial save.
   try{
    await store.transaction(['projects','edits'],'readwrite',({projects,edits})=>{
     projects.put({...project,name:'Corrupt partial write'});
     edits.put({projectId:project.id,module:'paint',value:[]});
     throw Error('simulated interruption');
    });
   }catch{}
   return await store.openProject(project.id).then(record=>[record.project.name,record.edits.paint.length]);
  });
  assert.deepEqual(other,['Recovered Damia',1]);

  await page.locator('#create-world-files').setInputFiles({name:'independent.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(fixture))});
  await atlasReady(page);
  assert.equal(await page.locator('#world-name').textContent(),'Independent world');
  await page.locator('[data-mode="3"]').click();
  await page.locator('#resource-imported summary').click();
  const originalCopper=page.locator('#resource-imported-filters input');
  const generatedCopper=page.locator('#resource-filters').getByRole('checkbox',{name:'Copper',exact:true});
  assert.equal(await generatedCopper.isChecked(),true);
  assert.equal(await originalCopper.isChecked(),false,'Imported goods start unchecked independently of generated resources');
  await originalCopper.check();
  const resources=page.locator('[data-mode="3"]');
  const filters=page.locator('#studio-resource-panel');
  await resources.click();
  await filters.waitFor({state:'hidden'});
  assert.equal(await resources.getAttribute('aria-pressed'),'true');
  await resources.click();
  await filters.waitFor({state:'visible'});
  assert.equal(await originalCopper.isChecked(),true,'Closing filters retains resource selections');
  await page.locator('#resource-generated').uncheck();
  await page.getByRole('button',{name:'Paint Copper',exact:true}).click();
  const box=await page.locator('#globe').boundingBox();
  await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
  await flush(page);
  const independent=await record(page,'Independent world');
  assert.equal(independent.type,'source');
  assert.equal(independent.edits.paint.length,1);
  assert.equal(independent.edits.rivers,null);
  assert.equal(independent.edits.labels.length,0);
  await campaignAction(page,'projects-back');
  const independentCard=card(page,'Independent world');
  await independentCard.waitFor();
  await independentCard.locator('img').waitFor({state:'attached'});
  await independentCard.getByRole('button',{name:'Open',exact:true}).click();
  await atlasReady(page);
  await page.locator('[data-mode="3"]').click();
  assert.equal(await originalCopper.isChecked(),false,'Reopening the world clears imported filters');
  assert.equal(await page.locator('#resource-undo-paint').isVisible(),true,'Stored paint is restored');
  const allocations=await page.evaluate(()=>window.gpuAllocations);
  await campaignAction(page,'projects-back');
  await independentCard.getByRole('button',{name:'Open',exact:true}).click();
  await atlasReady(page);
  assert.deepEqual(await page.evaluate(()=>window.gpuAllocations),allocations,'Project switches reuse the globe GPU objects');
  await campaignAction(page,'projects-back');
  await recovered.waitFor();

  const versioning=await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const project=(await store.listProjects()).find(world=>world.name==='Independent world');
   await store.createCheckpoint(project.id,'Before experiments');
   for(let i=1;i<5;i++)await store.createCheckpoint(project.id,'Version '+i);
   const name=(await store.listCheckpoints(project.id)).find(entry=>entry.name==='Before experiments');
   await store.saveEdits(project.id,project.revision,{paint:[]});
   await store.restoreCheckpoint(project.id,name.id);
   const restored=await store.openProject(project.id);
   const copy=await store.duplicateProject(project.id,'Experiment',name.id);
   await store.saveEdits(copy.id,0,{paint:[]});
   const duplicate=await store.openProject(copy.id);
   let staleRejected=false;
   try{await store.saveEdits(project.id,project.revision,{paint:[]});}
   catch{staleRejected=true;}
   const checkpoints=await store.listCheckpoints(project.id);
   if(checkpoints.filter(entry=>entry.id==='before-restore').length!==1)throw Error('Missing pre-restore recovery point.');
   return [restored.edits.paint.length,duplicate.edits.paint.length,restored.foundation.id===duplicate.foundation.id,staleRejected];
  });
  assert.deepEqual(versioning,[1,0,true,true]);

  await recovered.locator('summary').click();
  const downloadPromise=page.waitForEvent('download',{timeout:60000});
  await recovered.getByRole('button',{name:'Export .world',exact:true}).click();
  const download=await downloadPromise;
  const path=join(dir,'Recovered Damia.world');
  await download.saveAs(path);
  fresh=await browser.newPage({viewport:{width:900,height:720},reducedMotion:'reduce'});
  await fresh.goto(baseUrl);
  await fresh.locator('#project-library[aria-busy=false]').waitFor();
  await fresh.locator('#world-list-empty').waitFor();
  await fresh.locator('#world-archive-file').setInputFiles(path);
  await atlasReady(fresh);
  const restored=await record(fresh,'Recovered Damia');
  assert.notEqual(restored.project.id,migrated.project.id);
  for(const key of Object.keys(legacy))assert.deepEqual(restored.edits[key],legacy[key]);
  await campaignAction(fresh,'projects-back');
  const bytes=await readFile(path);
  await fresh.locator('#world-archive-file').setInputFiles({name:'corrupt.world',mimeType:'application/zip',buffer:bytes.subarray(0,-8)});
  await fresh.waitForFunction(()=>document.getElementById('project-message').classList.contains('project-error'));
  assert.equal(await fresh.locator('.project-card').count(),1);
  assert.deepEqual(await record(fresh,'Recovered Damia').then(record=>record.edits),restored.edits);
  const sourceCard=card(page,'Independent world');
  await sourceCard.locator('summary').click();
  const sourceDownload=page.waitForEvent('download',{timeout:60000});
  await sourceCard.getByRole('button',{name:'Export .world',exact:true}).click();
  const sourcePath=join(dir,'Independent world.world');
  await (await sourceDownload).saveAs(sourcePath);
  await fresh.locator('#world-archive-file').setInputFiles(sourcePath);
  await atlasReady(fresh);
  assert.equal(await fresh.locator('#world-name').textContent(),'Independent world');
  assert.equal((await record(fresh,'Independent world')).edits.paint.length,1);
  if(await recovered.locator('details').getAttribute('open')===null)await recovered.locator('summary').click();
  const sourceChooser=page.waitForEvent('filechooser');
  await recovered.getByRole('button',{name:'Copy with original source',exact:true}).click();
  const original=await sourceChooser;
  await original.setFiles({name:'damia-full.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify({...fixture,info:{...fixture.info,mapName:'Recovered Damia',mapId:'migration-example'}}))});
  await atlasReady(page);
  const upgraded=await record(page,'Recovered Damia (source copy)');
  assert.equal(upgraded.type,'source');
  for(const key of Object.keys(legacy))assert.deepEqual(upgraded.edits[key],legacy[key]);
  assert.deepEqual(issues,[]);
  console.log('PASS: legacy migration, atomic saves, world isolation, checkpoints, independent duplication, GPU reuse, portable river edits, and corrupt archive rejection.');
 } finally {
  await page.close();
  await fresh?.close();
  await rm(dir,{recursive:true,force:true});
 }
}
