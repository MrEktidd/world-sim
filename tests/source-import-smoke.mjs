import {showCampaignActions} from './campaign-actions.mjs';
import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';

const upload=(name,json)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json))});

export async function checkSourceImport(browser,baseUrl){
 const page=await browser.newPage({viewport:{width:1160,height:780},reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const $=id=>page.locator('#'+id);
 const panel=page.getByRole('dialog',{name:'Import world data'});
 const open=async ()=>{
  await page.getByRole('button',{name:'Import',exact:true}).click();
  await panel.waitFor();
 };
 const ready=()=>page.waitForFunction(()=>!document.querySelector('#atlas-app').hidden&&
  document.querySelector('#status').textContent==='Atlas ready'&&!document.querySelector('#projects-back').disabled,
  null,{timeout:60000});
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.info.mapName='Source refresh test';
  const river={type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',
   coordinates:[[-32,11],[-31.5,10.8]]},properties:{id:31,name:'Retained river'}}]};
  const geography=upload('original-full.json',fixture);
  const cells=upload('updated-cells.geojson',{type:'FeatureCollection',features:[{type:'Feature',
   geometry:{type:'Polygon',coordinates:[[[-75,-20],[0,-20],[0,50],[-75,50],[-75,-20]]]},
   properties:{id:24,type:'island',height:700,biome:6,population:400}}]});
  await page.goto(baseUrl);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles([geography,upload('original-rivers.geojson',river)]);
  await ready();
  await page.locator('[data-workspace=library]').click();
  await $('studio-new-article').click();
  await page.getByLabel('Title',{exact:true}).fill('Survey notes');
  await page.getByRole('button',{name:'Create article',exact:true}).click();
  await $('studio-article-title').waitFor();
  await page.getByRole('button',{name:'Minimize article',exact:true}).click();
  await open();
  await panel.getByText('✓ Imported · original-full.json',{exact:true}).waitFor();
  await panel.getByText('✓ Imported · original-rivers.geojson',{exact:true}).waitFor();
  for(const name of ['Choose Full JSON','Choose Cells GeoJSON','Choose Rivers GeoJSON'])
   await panel.getByRole('button',{name}).waitFor();
  await $('import-full-file').setInputFiles(cells);
  await panel.getByRole('status').getByText('Choose an Azgaar Full JSON export.',{exact:true}).waitFor();

  const unrelated=structuredClone(fixture);
  Object.assign(unrelated.info,{mapId:'different-world',seed:'different-seed'});
  await $('import-full-file').setInputFiles(upload('different-full.json',unrelated));
  await panel.getByRole('status').getByText(/belongs? to a different world/).waitFor();

  const updated=structuredClone(fixture);
  updated.pack.cells[0].h=48;
  const chooser=page.waitForEvent('filechooser');
  await panel.getByRole('button',{name:'Choose Full JSON'}).click();
  await (await chooser).setFiles(upload('updated-full.json',updated));
  await panel.getByRole('status').getByText('Opened the updated source copy.').waitFor({timeout:60000});
  await ready();
  await $('world-name').getByText('Source refresh test (source copy)',{exact:true}).waitFor();
  await $('studio-library').getByText('Survey notes',{exact:true}).waitFor();
  await panel.getByText('✓ Imported · updated-full.json',{exact:true}).waitFor();
  await panel.getByText('✓ Imported · original-rivers.geojson',{exact:true}).waitFor();
  await $('import-cells-file').setInputFiles(cells);
  await panel.getByRole('status').getByText('Opened the updated source copy.').waitFor({timeout:60000});
  await ready();
  assert.equal(await $('source').textContent(),'Cell GeoJSON');
  await panel.getByText('✓ Imported · updated-cells.geojson',{exact:true}).waitFor();
  await panel.getByText('✓ Previously imported · updated-full.json',{exact:true}).waitFor();
  assert.equal(await $('import-cells-file').evaluate(input=>input.parentElement.querySelector('#world-import-status')?.textContent),'Opened the updated source copy.');
  await page.keyboard.press('Escape');
  await open();
  await panel.getByText('✓ Previously imported · updated-full.json',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  const worlds=await page.evaluate(async()=>{
   const store=await import('../src/projects/project-store.js');
   const projects=await store.listProjects();
   return Promise.all(projects.map(({id})=>store.openProject(id).then(({foundation,edits})=>({
    files:foundation.files.map(file=>file.name),article:edits.studio.articles[0]?.title
   }))));
  });
  worlds.sort((a,b)=>a.files[0].localeCompare(b.files[0]));
  assert.deepEqual(worlds,['original-full.json','updated-cells.geojson','updated-full.json'].map(file=>({
   files:[file,'original-rivers.geojson'],article:'Survey notes'
  })));
  await page.setViewportSize({width:320,height:680});
  await showCampaignActions(page);
  const backup=await $('project-backup').boundingBox();
  assert.ok(backup.x+backup.width<=320,'Settings keeps campaign actions in view on a narrow screen');
  await open();
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS: top-banner import, validation, updated geography copies, and retained articles and river files.');
 }finally{await page.close();}
}
