import {campaignAction} from './campaign-actions.mjs';
import assert from 'node:assert/strict';
import {DEFAULT_VIEW,project} from '../src/geo.js';

const upload=(name,type,coordinates,properties)=>({name:name+'.geojson',mimeType:'application/geo+json',
 buffer:Buffer.from(JSON.stringify({type:'FeatureCollection',features:[{type:'Feature',
  geometry:{type,coordinates},properties}]}))});

export async function checkMapLayers(browser,baseUrl){
 const page=await browser.newPage({viewport:{width:1240,height:800},reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const $=id=>page.locator('#'+id);
 const dialog=$('studio-dialog');
 const ready=()=>page.waitForFunction(()=>!document.getElementById('atlas-app').hidden&&
  !document.getElementById('projects-back').disabled&&!document.getElementById('azgaar-overlay').hidden,null,{timeout:60000});
 try{
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  const cells=upload('Survey Cells','Polygon',[[[-75,-20],[10,-20],[10,50],[-75,50],[-75,-20]]],{id:24,height:120,biome:4});
  const rivers=upload('Water','LineString',[[-24,7],[-21,4]],{id:0,group:'rivers',discharge:250});
  const route=upload('Links','LineString',[[-43,-1],[-43,27]],{id:0,group:'roads',name:'Post Road'});
  const marker=name=>upload('Sites','Point',[-22,13],{id:0,name,type:'tower',icon:'glyph-1f3f0',
   note:'A <b>safe</b> site.<iframe src="https://invalid.example"></iframe>'});
  const zone=upload('Districts','Polygon',[[[-13,6],[2,6],[2,24],[-13,24],[-13,6]]],
   {id:0,name:'Marches',type:'Frontier',cells:[24],color:'url(#hatch2)'});
  await $('create-world-files').setInputFiles([route,marker('Watchtower'),zone,cells,rivers]);
  await ready();
  assert.equal(await $('river-count').textContent(),'1');
  const map=await $('globe').boundingBox();
  for(const [lon,name] of [[-43,'Post Road'],[-6,'Marches'],[-22,'Watchtower']]){
   const p=project(lon,13,map.width,map.height,DEFAULT_VIEW);
   await page.mouse.click(map.x+p.x,map.y+p.y);
   await dialog.waitFor();
   assert.equal(await $('studio-dialog-title').textContent(),name);
   if(name==='Watchtower'){
    assert.match(await dialog.textContent(),/A safe site/);
    assert.equal(await dialog.locator('iframe').count(),0);
    await dialog.getByRole('button',{name:'Edit azgaar marker'}).click();
    await dialog.getByLabel('Name',{exact:true}).fill('High Watch');
    await dialog.getByRole('button',{name:'Save',exact:true}).click();
   }else await page.keyboard.press('Escape');
   await dialog.waitFor({state:'hidden'});
  }
  await $('show-layers').click();
  await $('layer-group').selectOption('roads');
  if(await $('layer-markers').isChecked())await $('layer-markers').evaluate(control=>control.click());
  await $('show-layers').click();
  await page.mouse.click(map.x+map.width/2,map.y+map.height/2);
  await $('inspect-data').getByRole('button',{name:'High Watch'}).waitFor();
  await $('inspect-data').getByRole('button',{name:'Marches'}).waitFor();
  await $('import').click();
  await page.getByText('✓ Imported · Links.geojson',{exact:true}).waitFor();
  await $('import-markers-file').setInputFiles(route);
  await $('world-import-status').getByText(/Incorrect source file for markers/).waitFor();
  page.once('dialog',prompt=>prompt.accept());
  await $('import-markers-file').setInputFiles(marker('New source title'));
  await $('world-import-status').getByText('Imported 1 markers.').waitFor();
  await page.keyboard.press('Escape');
  await $('world-import-dialog').waitFor({state:'hidden'});
  await page.locator('[data-workspace=data]').click();
  for(const [kind,name] of [['route','Post Road'],['zone','Marches'],['poi','High Watch']]){
   await $('studio-data-kind').selectOption(kind);
   await $('studio-data').getByRole('button',{name,exact:true}).waitFor();
  }
  const check=await page.evaluate(async()=>{
   const store=await import('./src/projects/project-store.js');
   const {exportArchive,importArchive}=await import('./src/projects/project-archive.js');
   const {id}=(await store.listProjects())[0];
   await store.createCheckpoint(id,'Layer survey');
   const copy=await store.duplicateProject(id,'Check copy');
   const data=await store.openProject(copy.id);
   const restored=await importArchive(await exportArchive(data));
   const {layers,studio}=restored.edits;
   return [Object.keys(layers).sort(),JSON.parse(await layers.markers.text()).features[0].properties.name,studio.overrides[0].name];
  });
  assert.deepEqual(check,[['markers','routes','zones'],'New source title','High Watch']);
  await $('import').click();
  page.once('dialog',prompt=>prompt.accept());
  await $('world-import-dialog').getByRole('button',{name:'Remove markers'}).click();
  await $('world-import-status').getByText('Removed markers from this world.').waitFor();
  await page.keyboard.press('Escape');
  await $('world-import-dialog').waitFor({state:'hidden'});
  await $('studio-data').getByText('No entities in this view.').waitFor();
  await campaignAction(page,'projects-back');
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await page.evaluate(async()=>{
   const store=await import('./src/projects/project-store.js');
   const {id}=(await store.listProjects()).find(project=>project.name!=='Check copy');
   const checkpoint=(await store.listCheckpoints(id)).find(row=>row.name==='Layer survey');
   await store.restoreCheckpoint(id,checkpoint.id);
  });
  await page.locator('.project-card').filter({hasText:'Survey'}).getByRole('button',{name:'Open',exact:true}).click();
  await ready();
  assert.equal(await $('layer-markers').isChecked(),true);
  if(!await $('studio-data-kind').isVisible())await page.locator('[data-workspace=data]').click();
  await $('studio-data-kind').selectOption('poi');
  await $('studio-data').getByRole('button',{name:'High Watch',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: five-file GeoJSON import, feature picking, cell links, safe notes, replacement, duplication, backups and checkpoint recovery.');
 }finally{await page.close();}
}
