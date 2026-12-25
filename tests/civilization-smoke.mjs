import {campaignAction} from './campaign-actions.mjs';
import assert from 'node:assert/strict';
import {DEFAULT_VIEW,project} from '../src/geo.js';
import {inspectorFixture} from './world-inspector-smoke.mjs';

export async function checkCivilization(browser,url){
 const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US',reducedMotion:'reduce',
  acceptDownloads:true,serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const $=id=>page.locator('#'+id);
 const dialog=$('studio-dialog'), inspector=$('world-inspector');
 const button=(parent,name)=>parent.getByRole('button',{name,exact:true});
 const field=name=>dialog.getByLabel(name,{exact:true});
 const mode=async expected=>page.waitForFunction(expected=>document.querySelector('#mode-label').textContent===expected&&
  document.querySelector('#thematic-status').textContent==='',expected);
 const ready=()=>page.waitForFunction(()=>!document.querySelector('#atlas-app').hidden&&
  document.querySelector('#status').textContent==='Atlas ready'&&!document.querySelector('#projects-back').disabled,
  null,{timeout:60000});
 const radial=async(...names)=>{
  for(const name of names)await page.getByRole('menuitem',{name,exact:true}).click();
 };
 const globe=async(lon,lat,button='left')=>{
  const box=await $('globe').boundingBox();
  const location=project(lon,lat,box.width,box.height,DEFAULT_VIEW);
  assert.ok(location);
  await page.mouse.click(box.x+location.x,box.y+location.y,{button});
 };
 const painting=async(lon,lat)=>{
  await globe(lon,lat);
  await $('territory-summary').getByText(/1 cell/).waitFor();
  await $('territory-apply').click();
  await $('territory-close').click();
 };
 const createGroup=async(kind,name)=>{
  await $('studio-new-civilization').click();
  await button(dialog,'Create '+kind).click();
  await field('Name').fill(name);
  await button(dialog,'Create '+kind).click();
 };
 const openNation=async()=>{
  await page.keyboard.press('Control+k');
  await field('Search world').fill('Saltwatch Crown');
  await button(dialog,'Saltwatch Crown Nation').click();
  await inspector.waitFor();
 };
 const addBlock=async(type)=>{
  await $('studio-insert').click();
  await radial('World data',type);
  await button(dialog,'Saltwatch Crown Nation').click();
 };
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.info.mapName='Lake Endless';
  fixture.pack.cells[0].c=[11];
  fixture.pack.cells[1].c=[10];
  fixture.pack.cells[0].pop=8;
  await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await page.getByText('Civilization import options',{exact:true}).click();
  await $('civilization-preset').selectOption('uninhabited');
  await $('create-world-files').setInputFiles({name:'lake-endless.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(fixture))});
  await ready();
  await page.locator('[data-workspace=data]').click();
  await $('studio-data-kind').selectOption('state');
  await $('studio-data').getByText('No nations in this world.').waitFor();

  await createGroup('culture','Salt Shore');
  await button(dialog,'Paint territory').click();
  await mode('CULTURES');
  await painting(-41,8);
  await createGroup('religion','Circle of the Lake');
  await button(dialog,'Paint territory').click();
  await mode('RELIGIONS');
  await painting(-41,8);

  await globe(-44,7,'right');
  await radial('Places','Create settlement');
  await field('Name').fill('Saltwatch');
  assert.equal(await field('Culture').locator('option:checked').textContent(),'Salt Shore');
  assert.equal(await field('Religion').locator('option:checked').textContent(),'Circle of the Lake');
  await field('Population').fill('75');
  await button(dialog,'Create settlement').click();
  await $('entity-close').click();

  await globe(-41,8,'right');
  await radial('Civilization','Create nation');
  await field('Name').fill('Saltwatch Crown');
  await field('Short name').fill('Saltwatch');
  await field('Government').fill('Federation');
  await field('Capital settlement').selectOption({label:'Saltwatch'});
  await field('Primary culture').selectOption({label:'Salt Shore'});
  await field('State religion').selectOption({label:'Circle of the Lake'});
  await button(dialog,'Create nation').click();
  await $('entity-name').getByText('Saltwatch Crown').waitFor();
  assert.match(await $('entity-content').textContent(),/Claimed cells0/);
  assert.match(await $('entity-content').textContent(),/CapitalSaltwatch/);
  await inspector.getByRole('tab',{name:'Article',exact:true}).click();
  await button(inspector,'Create linked article').click();
  await button(dialog,'Create article').click();
  await addBlock('Live population');
  await addBlock('Geography report');
  await addBlock('Resource report');
  await $('studio-blocks').getByText('75 inhabitants',{exact:true}).waitFor();
  await $('studio-blocks').getByText('No territory data available.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Minimize article',exact:true}).click();
  await button(inspector,'Paint territory').click();
  await $('reset').click();
  await painting(-41,8);
  await $('studio-data-undo').click();
  await $('studio-resume').click();
  await $('studio-blocks').getByText('No territory data available.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Minimize article',exact:true}).click();
  await $('studio-data-redo').click();
  await $('studio-resume').click();
  await $('studio-blocks').getByText(/Temperate deciduous forest/).waitFor();
  await $('studio-blocks').getByText(/Moonstone/).waitFor({timeout:60000});
  await page.getByRole('button',{name:'Minimize article',exact:true}).click();

  await globe(-41,8,'right');
  await radial('Inspect cell');
  await $('inspect-title').getByText('Cell 10',{exact:true}).waitFor();
  const cell=await $('inspect-data').textContent();
  for(const value of ['Saltwatch Crown','Salt Shore','Circle of the Lake','Saltwatch'])assert.ok(cell.includes(value));

  await campaignAction(page,'project-save');
  await $('project-save-state').getByText('All changes saved locally',{exact:true}).waitFor();
  const [file]=await Promise.all([page.waitForEvent('download'),campaignAction(page,'project-backup')]);
  const archive=await file.path();
  await campaignAction(page,'projects-back');
  await $('world-archive-file').setInputFiles(archive);
  await ready();
  await openNation();
  assert.match(await $('entity-content').textContent(),/Claimed cells1/);
  await inspector.getByRole('tab',{name:'Article',exact:true}).click();
  await button(inspector,'Open article').click();
  await $('studio-blocks').getByText(/Moonstone/).waitFor({timeout:60000});
  await campaignAction(page,'projects-back');
  const savedWorld=page.locator('.project-card').filter({has:page.getByRole('heading',{name:'Lake Endless',exact:true})}).first();
  await savedWorld.locator('summary').click();
  await button(savedWorld,'Make uninhabited copy').click();
  await page.getByRole('heading',{name:'Lake Endless (uninhabited)',exact:true}).waitFor();
  const copies=await page.evaluate(async()=>{
   const store=await import('/src/projects/project-store.js');
   const projects=await store.listProjects();
   const copy=projects.find(row=>row.name==='Lake Endless (uninhabited)');
   const original=projects.find(row=>row.name==='Lake Endless'&&row.foundationId===copy.foundationId);
   const {edits}=await store.openProject(copy.id);
   return {shared:copy.foundationId===original.foundationId,states:edits.studio.civilizations.length,
    cells:edits.studio.territory.length,articles:edits.studio.articles.length};
  });
  assert.deepEqual(copies,{shared:true,states:0,cells:0,articles:1});
  assert.deepEqual(errors,[]);
  console.log('PASS: uninhabited import, culture and religion brush, nation and capital, live population/geography/resources, and archive restore.');
 }catch(error){
  console.error('Civilization browser state',await page.evaluate(()=>({
   dialog:document.querySelector('#studio-dialog-title').textContent,
   formError:document.querySelector('.studio-form-error')?.textContent,
   entity:document.querySelector('#entity-name').textContent,
   status:document.querySelector('#toast').textContent,
   summary:document.querySelector('#territory-summary').textContent
  })).catch(()=>null),errors);
  throw error;
 }finally{await page.close();}
}
