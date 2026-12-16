import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';

export async function checkSupply(browser,url){
 const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
 page.setDefaultTimeout(30000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const $=id=>page.locator('#'+id),click=id=>$(id).click();
 const button=name=>page.getByRole('button',{name,exact:true});
 const read=async()=>JSON.parse(await $('snapshot').textContent());
 const diagnostics=()=>$('developer').evaluate(box=>{box.checked=true;box.dispatchEvent(new Event('change'));});
 const atlas=()=>page.locator('#atlas-app:not([hidden]):not([inert])').waitFor();
 const performance=()=>$('quality').evaluate(control=>{control.value='performance';control.dispatchEvent(new Event('change'));});
 const step=async days=>{
  const start=(await read()).day;
  await page.clock.pauseAt(await page.evaluate(()=>Date.now()+10000));
  try{
   await $('pause').evaluate(button=>button.click());
   for(let i=0;i<days;i++)await page.clock.fastForward(1000);
   await $('pause').evaluate(button=>button.click());
   const state=await read();
   assert.equal(state.day,start+days);
   return state;
  }finally{await page.clock.resume();}
 };
 const dept=async id=>{
  const c=page.locator('[data-workspace="'+id+'"]');
  if(await c.getAttribute('aria-pressed')!=='true')await c.click();
 };
 const capital=async()=>{
  await dept('atlas');
  await button('Overview').click();
  await click('capital-focus');
 };
 const find=async name=>{
  await dept('development');
  await $('development-search').fill(name);
  if(!await $('development-entities').isVisible())await page.locator('#development-page details summary').click();
  await $('development-entities').getByRole('button',{name,exact:true}).click();
 };
 const population=town=>Object.values(town.cohorts).reduce((a,b)=>a+b,0);
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.settings.distanceUnit='km';
  fixture.settings.distanceScale=Math.PI/9;
  fixture.pack.cells[0].c=[11];
  fixture.pack.cells[1].c=[10];
  fixture.pack.cells[1].biome=6;
  await page.clock.install();
  await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'Supply League.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.locator('#campaign-setup[open]').waitFor();
  await $('setup-lakes-enabled').uncheck();
  for(let i=0;i<4;i++)await click('setup-next');
  await atlas();await performance();
  await click('found-suggest');
  await $('nation').fill('Supply League');
  await $('capital').fill('Harbour');
  await click('found');await diagnostics();
  await capital();
  await dept('development');
  await $('development-search').fill('Settlement');
  await $('development-catalogue').getByRole('button',{name:'Settlement',exact:true}).click();
  const {x,y,width,height}=await $('globe').boundingBox();
  await page.mouse.click(x+width/2+85,y+height/2+25);
  await $('geographic-name').fill('Ridge Camp');
  await click('geographic-confirm');
  await click('entity-supply-tab');
  await page.getByRole('spinbutton',{name:'Residents to move'}).fill('12');
  await page.getByRole('spinbutton',{name:'Days of carried food'}).fill('1');
  await button('Send founders').click();
  const founded=await read(),[origin,outpost]=founded.settlements;
  assert.equal(population(origin),108);
  assert.equal(population(outpost),12);
  assert.match(await page.locator('.supply-runway').innerText(),/1 day/);
  await capital();await click('entity-supply-tab');
  await page.getByRole('combobox',{name:'Goods',exact:true}).selectOption('dried-apples');
  await page.getByRole('spinbutton',{name:/Target load/}).fill('20');
  await button('Preview trail').click();
  assert.match(await page.locator('.supply-form [role=status]').innerText(),/km trail · 1 day/);
  await button('Create route').click();
  assert.equal((await read()).transportRoutes.length,1);
  const loaded=await step(1);
  assert.equal(loaded.transportRoutes[0].trip.phase,'outbound');
  assert.equal(loaded.transportRoutes[0].trip.cargo,20);
  await click('project-save');
  await page.waitForFunction(()=>document.getElementById('project-save-state').textContent==='All changes saved locally');
  await click('projects-back');await button('Open').click();await atlas();await performance();await diagnostics();
  assert.deepEqual(await read(),loaded);
  await find(outpost.name);await click('entity-supply-tab');
  assert.match(await page.locator('.supply-panel').innerText(),/Next food delivery in 1 day/);
  await button('Show trail').click();
  if(process.env.WORLDSIM_SUPPLY_VISUAL)await page.screenshot({path:process.env.WORLDSIM_SUPPLY_VISUAL});
  const delivered=await step(1);
  assert.equal(delivered.transportRoutes[0].trip.phase,'returning');
  assert.equal(delivered.meals[outpost.id].delivered['dried-apples'],20);
  assert.equal(delivered.meals[outpost.id].shortfall,0);
  await capital();await click('entity-supply-tab');
  await page.locator('.supply-editor > summary').click();
  await page.getByRole('combobox',{name:'Goods',exact:true}).selectOption('oak-logs');
  await page.getByRole('spinbutton',{name:/Target load/}).fill('1');
  await button('Create route').click();
  await page.getByText('Load too heavy for this crew · assign more carriers',{exact:false}).waitFor();
  assert.equal((await read()).transportRoutes.find(r=>r.resourceId==='oak-logs').status,'no-capacity');
  assert.deepEqual(errors,[]);
  console.log('Supply campaign: 120-person founding, real stock shipment, land preview, save/reopen in transit, and same-day meals passed.');
 }finally{await page.close();}
}
