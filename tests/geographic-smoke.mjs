import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';

export async function checkGeographic(browser,url){
 const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'reduce'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.setDefaultTimeout(30000);
 const $=id=>page.locator('#'+id);
 const click=id=>$(id).click();
 const department=id=>page.locator('[data-workspace="'+id+'"]').click();
 const action=name=>page.getByRole('button',{name,exact:true});
 const mapPoint=async(dx=0,dy=0)=>{
  const {x,y,width,height}=await $('globe').boundingBox();
  return [x+width/2+dx,y+height/2+dy];
 };
 const mapClick=async(dx,dy,button='left')=>page.mouse.click(...await mapPoint(dx,dy),{button});
 const assertValid=async()=>{
  await page.waitForFunction(()=>!document.getElementById('geographic-confirm').disabled);
  assert.match(await $('geographic-validation').innerText(),/Placement valid/);
 };
 const save=async()=>{
  await click('project-save');
  await page.waitForFunction(()=>document.getElementById('project-save-state').textContent==='All changes saved locally');
 };
 const state=()=>page.evaluate(async()=>{
  const store=await import('/src/projects/project-store.js');
  const [record]=await store.listProjects();
  return (await store.openProject(record.id)).edits.simulation;
 });
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.settings.distanceUnit='km';
  fixture.settings.distanceScale=Math.PI/9;
  fixture.pack.cells[0].c=[11];
  fixture.pack.cells[1].c=[10];
  await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'Geography.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.locator('#campaign-setup[open]').waitFor();
  await $('setup-lakes-enabled').uncheck();
  for(let i=0;i<3;i++)await click('setup-next');
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
  await click('found-suggest');
  await $('nation').fill('Westmark');
  await $('capital').fill('Harbour');
  await click('found');
  await click('capital-focus');
  await save();
  const original=(await state()).settlements[0];

  await department('development');
  await $('development-upcoming').check();
  await $('development-search').fill('road');
  assert.ok(await action('Road').isDisabled());
  await $('development-search').fill('warehouse');
  await action('Warehouse').click();
  await $('geographic-editor').waitFor();
  await $('geographic-name').fill('Harbour Warehouse');
  await mapClick(34,0);
  await assertValid();
  await click('geographic-confirm');
  assert.equal(await $('entity-name').innerText(),'Harbour Warehouse');
  assert.match(await $('entity-content').innerText(),/Planned/);

  await department('economy');
  await action('Designate gathering ground').click();
  await mapClick(72,0);
  await $('geographic-radius').fill('6000');
  assert.ok(await $('geographic-confirm').isDisabled());
  assert.match(await $('geographic-details').innerText(),/Excess area/);
  await $('geographic-radius').fill('150');
  await assertValid();
  await click('geographic-confirm');
  assert.match(await $('entity-content').innerText(),/Productive area estimate/);
  await action('Edit operating region').click();
  await click('geographic-focus');
  await $('geographic-shape').selectOption('polygon');
  await mapClick(-45,-36);
  await mapClick(45,-36);
  await mapClick(45,36);
  await mapClick(-45,36);
  assert.ok(await $('geographic-confirm').isDisabled());
  await click('geographic-complete');
  await assertValid();
  await click('geographic-remove');
  await click('geographic-undo');
  await assertValid();
  await page.mouse.move(...await mapPoint(45,36));
  await page.mouse.down();
  await page.mouse.move(...await mapPoint(60,45),{steps:5});
  await page.mouse.up();
  await assertValid();
  await click('geographic-confirm');

  await click('entity-close');
  await mapClick(95,0,'right');
  await page.locator('[data-action=plan-building]').click();
  assert.equal(await $('geographic-definition').inputValue(),'stockpile');
  await $('geographic-name').fill('Eastern stockpile');
  await assertValid();
  await click('geographic-confirm');
  await click('entity-close');

  await department('atlas');
  await action('Overview').click();
  await click('capital-focus');
  await action('Correct position').click();
  await click('geographic-focus');
  await mapClick(-36,28);
  assert.match(await $('geographic-details').innerText(),/Displacement/);
  await assertValid();
  await click('geographic-confirm');
  await save();
  const saved=await state();
  assert.equal(saved.settlements[0].id,original.id);
  assert.notDeepEqual(saved.settlements[0].position,original.position);
  assert.deepEqual(saved.facilities.map(entity=>entity.lifecycle),['planned','established','planned']);
  assert.equal(saved.facilities[1].region.vertices.length,4);
  assert.equal(saved.facilities[0].settlementId,original.id);
  await click('projects-back');
  await page.getByRole('button',{name:'Open',exact:true}).click();
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
  assert.deepEqual(await state(),saved);
  assert.deepEqual(errors,[]);
  console.log('Geographic catalogue, department and context placement, polygon editing, correction and reload passed.');
 }finally{await page.close();}
}
