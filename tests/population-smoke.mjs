import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';

export async function checkPopulation(browser,url){
 const page=await browser.newPage({viewport:{width:1500,height:900},locale:'en-US',
  reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.setDefaultTimeout(20000);
 const $=id=>page.locator('#'+id),click=id=>$(id).click();
 const action=name=>page.getByRole('button',{name,exact:true});
 const read=async()=>JSON.parse(await $('snapshot').textContent());
 try{
  const fixture=structuredClone(inspectorFixture);
  fixture.settings.distanceUnit='km';
  fixture.settings.distanceScale=Math.PI/9;
  fixture.pack.cells[0].c=[11];fixture.pack.cells[1].c=[10];
  await page.clock.install();
  await page.goto(url);
  await page.locator('#project-library[aria-busy=false]').waitFor();
  await $('create-world-files').setInputFiles({name:'Population.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(fixture))});
  await page.locator('#campaign-setup[open]').waitFor();
  await $('setup-lakes-enabled').uncheck();
  for(let i=0;i<3;i++)await click('setup-next');
  await $('start-foodDays').fill('4');
  await click('setup-next');
  await page.locator('#atlas-app:not([hidden]):not([inert])').waitFor({timeout:60000});
  await $('quality').evaluate(control=>{control.value='performance';control.dispatchEvent(new Event('change'));});
  await click('found-suggest');
  await $('nation').fill('River League');
  await $('capital').fill('Haven');
  await click('found');
  await $('developer').evaluate(box=>{box.checked=true;box.dispatchEvent(new Event('change'));});
  const initial=await read(),id=initial.settlements[0].id;
  await page.locator('[data-workspace=population]').click();
  assert.equal(await $('management-pages').getByRole('button',{name:'Settlement trends',exact:true}).count(),0);
  await click('global-search-open');
  await $('global-search-query').fill('Settlement trends');
  assert.equal(await $('global-search-results').getByRole('button').count(),0);
  await $('global-search').evaluate(dialog=>dialog.close());
  await action('Demographics').click();
  const panel=page.locator('#national-demographics .population-insight');
  await panel.getByText('Monthly changes appear once the campaign advances.',{exact:true}).waitFor();
  assert.equal(await panel.locator('.population-history').getByText('Recorded population',{exact:true}).count(),0);
  // Exercise the real campaign timer rather than stamping a history row through the test.
  // Reading the game's diagnostics is independent of the production panel.
  await page.clock.pauseAt(await page.evaluate(()=>Date.now()+4000));
  try{
   await $('speed').evaluate(control=>{control.value='10';control.dispatchEvent(new Event('change'));});
   await $('pause').evaluate(button=>button.click());
   await page.clock.runFor(1300);
   const foodAlert=page.locator('#food-crisis[open]');
   assert.equal(await foodAlert.count(),1);
   assert.match(await foodAlert.innerText(),/Haven.*current rate/s);
   const stopped=await read();
   assert.ok(stopped.day>0&&stopped.day<4);
   assert.equal(stopped.meals[id].shortfall,0,'warn before anyone misses a meal');
   assert.equal(await $('pause').textContent(),'Resume');
   await foodAlert.getByRole('button',{name:'Open food stores'}).evaluate(button=>button.click());
   assert.equal(await foodAlert.count(),0);
   assert.match(await page.locator('#entity-content').innerText(),/Food supply.*Recent supply.*Next expected delivery/is);
   await $('pause').evaluate(button=>button.click());
   await page.clock.runFor(6500);
   assert.equal(await foodAlert.count(),0,'the same crisis must not halt a second time');
   await $('pause').evaluate(button=>button.click());
  }finally{await page.clock.resume();}
  const advanced=await read();
  assert.ok(advanced.day>=60&&advanced.day<90);
  const records=advanced.populationDynamics[id].history;
  assert.equal(records.length,2);
  assert.ok(records[1].hungerDeaths>0);
  assert.match(await panel.innerText(),/Latest month recorded: Year 1 · Month 2/);
  assert.match(await panel.innerText(),/deaths? from hunger/);
  await panel.locator('.population-history summary').evaluate(summary=>summary.click());
  await panel.getByText('Recorded population',{exact:true}).waitFor();
  const plot=panel.getByRole('slider',{name:'Explore recorded monthly population'});
  await plot.waitFor();
  await plot.press('Home');
  assert.equal(await plot.getAttribute('aria-valuenow'),'0');
  await page.locator('[data-workspace=atlas]').evaluate(node=>node.click());
  await action('Overview').evaluate(node=>node.click());
  await $('capital-summary').getByText('People went hungry',{exact:true}).waitFor();
  await action('Capital outlook').evaluate(node=>node.click());
  const outlook=$('capital-outlook').locator('.settlement-outlook-population');
  await outlook.getByText('Population and workforce',{exact:true}).waitFor();
  await outlook.getByRole('button',{name:'Open population',exact:true}).evaluate(node=>node.click());
  const settlement=$('entity-content').locator('.population-insight[data-population-insight]');
  await settlement.getByText('Population change',{exact:true}).waitFor();
  assert.match(await settlement.innerText(),/deaths? from hunger/);
  await page.locator('[data-workspace=settings]').click();
  await action('Gameplay').click();
  await $('pause-food-crisis').uncheck();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('world-sim-food-alert-settings')).autoPause),false);
  // Re-enabling now would reset the crisis monitor and pause the already hungry fixture.
  const activate=async control=>{
   await control.waitFor({state:'visible'});
   assert.ok(await control.isEnabled());
   await control.evaluate(node=>node.click());
  };
  await activate(page.locator('[data-workspace=research]'));
  await activate($('management-pages').getByRole('button',{name:'Society & Governance',exact:true}));
  await activate($('research-page').locator('[data-tech=record-keeping]'));
  assert.match(await $('research-page').innerText(),/Unlocks Settlement trends/);
  await activate(action('Research Record Keeping'));
  for(let i=0;i<7;i++)await activate(action('Add researcher'));
  await page.clock.pauseAt(await page.evaluate(()=>Date.now()+4000));
  try{
   await $('speed').evaluate(control=>{control.value='10';control.dispatchEvent(new Event('change'));});
   await $('pause').evaluate(button=>button.click());
   await page.clock.runFor(4900);
   await $('pause').evaluate(button=>button.click());
   const unlocked=await read();
   assert.ok(unlocked.nations[0].knowledge.includes('record-keeping'),JSON.stringify({day:unlocked.day,started:advanced.day,project:unlocked.research[unlocked.playerId],assignments:unlocked.assignments}));
   await activate($('toast').getByRole('button',{name:'Open Settlement trends'}));
  }finally{await page.clock.resume();}
  const trends=$('settlement-trends-page');
  assert.equal(await trends.isVisible(),true);
  await trends.getByText('Latest recorded residents',{exact:true}).waitFor();
  await trends.getByRole('combobox',{name:'Settlement scope'}).selectOption(id);
  await trends.getByRole('combobox',{name:'Trend to chart'}).selectOption('naturalChange');
  await trends.getByText('Births minus deaths',{exact:true}).last().waitFor();
  await activate($('global-search-open'));
  await $('global-search-query').fill('Settlement trends');
  await activate($('global-search-results').getByRole('button',{name:/Settlement trends/}));
  assert.equal(await trends.isVisible(),true);
  await activate(page.locator('[data-workspace=settings]'));
  await activate(action('Gameplay'));
  await $('pause-food-crisis').check();
  assert.deepEqual(errors,[]);
  console.log('Population browser flow passed: monthly records, hunger, research-gated report and search.');
 }finally{
  await page.close();
 }
}
