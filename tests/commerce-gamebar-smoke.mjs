import assert from 'node:assert/strict';
import {join} from 'node:path';
import {commerceFixture} from './commerce-gamebar-fixture.mjs';

// Exercise the production campaignGamebar controller and styles with an actual
// engine-created state. Fixture page isolates UI from GPU timing and avoids
// altering a saved player world. Screenshot only the real rendered surfaces.
export async function checkCommerceGamebarFixture(browser,url,{captureDir}={}){
 const page=await browser.newPage({viewport:{width:1320,height:900},locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  const {initial,state,report,world}=commerceFixture();
  const paths=['theme.css','studio/studio.css','game-ui/game.css','game-ui/identity.css','game-ui/gamebar.css','game-ui/gamebar-research.css','game-ui/progress-indicator.css','game-ui/gamebar-stockpile.css','game-ui/gamebar-commerce.css','game-ui/catalogue.css','game-ui/help-tooltip.css'];
  const shell='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Actual commerce regression fixture</title>'+paths.map(path=>'<link rel="stylesheet" href="/src/'+path+'">').join('')+'</head><body><main id="atlas-app" class="app"><header class="top gamebar"><div class="gamebar-identity"><div id="world-name">Commerce fixture</div><div id="nation-summary">Vale</div></div><div id="gamebar-stats"></div><div id="gamebar-clock"><time>Day 195</time></div></header><section id="food-overview-page" hidden></section><div id="gamebar-tooltip" hidden></div></main></body></html>';
  await page.route('**/tests/commerce-gamebar-fixture',route=>route.fulfill({contentType:'text/html',body:shell}));
  await page.goto(url+'/tests/commerce-gamebar-fixture');
  await page.evaluate(async({initial,state,radius})=>{
   const [{campaignGamebar},{nationalEconomy}]=await Promise.all([import('/src/game-ui/gamebar.js'),import('/src/simulation/economy.js')]);
   const bar=campaignGamebar(document.querySelector('#gamebar-stats'),document.querySelector('#gamebar-tooltip'),id=>window.selectedPage=id,()=>{});
   bar.update(initial,{radius},nationalEconomy(initial),true,'commerce-fixture');
   window.showKnownCommerce=()=>bar.update(state,{radius},nationalEconomy(state),true,'commerce-fixture');
  },{initial,state,radius:world.radius});
  const tab=page.locator('#gamebar-stats [data-stat=commerce]'),tip=page.locator('#gamebar-tooltip'),panel=page.locator('#gamebar-commerce-panel');
  assert.equal(await tab.isHidden(),true);
  await page.evaluate(()=>window.showKnownCommerce());
  await tab.waitFor();
  await tab.hover();await tip.waitFor();
  for(const [id,value] of Object.entries(report.totals))assert.equal(await tip.locator('[data-metric="'+id+'"] strong').textContent(),String(value));
  assert.equal(await tip.locator('.commerce-partner-row').count(),2);
  assert.equal(await tip.locator('.commerce-flow-table tbody tr').count(),3);
  assert.equal(await tip.locator('button[data-catalogue-ref="good/housewares"]').count(),1);
  if(captureDir)await tip.screenshot({path:join(captureDir,'042-commerce-populated-tooltip.png')});
  await tab.click();await panel.waitFor();
  assert.equal(await panel.locator('.commerce-display-settings').evaluate(el=>el.open),false);
  assert.equal(await panel.locator('.commerce-watch-settings').evaluate(el=>el.open),false);
  if(captureDir)await panel.screenshot({path:join(captureDir,'042-commerce-populated-panel.png')});
  await panel.getByText('Customize gamebar & tooltip',{exact:true}).click();
  await panel.getByText('Watch trading partners',{exact:true}).click();
  if(captureDir)await panel.screenshot({path:join(captureDir,'042-commerce-populated-customize.png')});
  await panel.getByRole('checkbox',{name:report.partners[0].name,exact:true}).uncheck();
  assert.equal(await panel.locator('[data-metric="partners"] strong').textContent(),'1');
  await panel.getByRole('combobox',{name:'Commerce gamebar headline',exact:true}).selectOption('partners');
  assert.match(await tab.textContent(),/1 contact/);
  await panel.getByRole('checkbox',{name:report.partners[0].name,exact:true}).check();
  assert.match(await panel.locator('.commerce-watch-summary').textContent(),/2 \/ 2 contacts watched · Custom watchlist/);
  await panel.getByRole('button',{name:'Watch all known',exact:true}).click();
  assert.match(await panel.locator('.commerce-watch-summary').textContent(),/2 \/ 2 contacts watched · All known/);
  await panel.getByRole('button',{name:'Open Commerce workspace',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.selectedPage),'trade-markets');
  await panel.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS populated Commerce gamebar, real trade, watchlist, headline, workspace navigation.');
 }finally{await page.close();}
}
