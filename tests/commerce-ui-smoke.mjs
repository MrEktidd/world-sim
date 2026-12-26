import assert from 'node:assert/strict';

// Real founding state, authoritative command and commerce entry-point; isolate
// UI from renderer so the same smoke can run on software graphics runners.
export async function checkCommerceUI(browser,url){
 const page=await browser.newPage({viewport:{width:1280,height:900},serviceWorkers:'block'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.route('**/tests/commerce-ui-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><style>body{min-width:320px;min-height:480px}section:not([hidden]){display:block}</style></head><body></body></html>'}));
  await page.goto(url+'/tests/commerce-ui-fixture');
  await page.evaluate(async()=>{
   const [{commerceWorkspace,commercePages},{command},{foundation},{buildCellData},{availableDepartments}]=await Promise.all([
    import('/src/game-ui/commerce.js'),import('/src/simulation/engine.js'),import('/src/simulation/foundation.js'),
    import('/src/world/cell-data.js'),import('/src/game-ui/departments.js')
   ]);
   const world=foundation(buildCellData({features:[0,1].map(id=>({
    properties:{id,type:'land',neighbors:[1-id]},
    geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
   }))}),1180);
   let state=command(null,{type:'initialize',id:'commerce-ui',seed:6},world);
   state=command(state,{type:'found',nation:'Vale',capital:'Cove',cell:0,color:'#663322'},world);
   const dept=availableDepartments({founded:true,nation:state.nations[0]}).find(d=>d.id==='trade');
   window.commerceNav={label:dept.label,pages:dept.pages.map(row=>row.id)};
   const hosts=new Map(commercePages.map(id=>{
    const el=document.createElement('section');el.id=id+'-page';el.hidden=true;document.body.append(el);return [id,el];
   }));
   const open=id=>{for(const [key,el] of hosts)el.hidden=key!==id;workspace.update(state,world,'fixture');};
   const workspace=commerceWorkspace({host:id=>hosts.get(id),open,negotiate:()=>{},submit:input=>{
    state=command(state,input,world);workspace.update(state,world,'fixture');
   }});
   window.openCommerce=open;
   window.policy=()=>state.settlements[0].commerceProduction;
   open('trade-markets');
  });
  const nav=await page.evaluate(()=>window.commerceNav);
  assert.equal(nav.label,'Commerce');
  for(const id of ['trade-markets','trade-opportunities','barter','trade-contracts','caravans','trade-dependencies','trade-history'])assert.ok(nav.pages.includes(id));
  // Dom-level interactions also work on software/headless builds that
  // report zero rects or empty innerText even for attached visible nodes.
  const markets=page.locator('#trade-markets-page');
  assert.equal(await markets.evaluate(el=>!el.hidden&&el.querySelector('h2').textContent==='Settlement markets'),true);
  const search=markets.locator('[aria-label="Search settlement market"]');
  const fill=value=>search.evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
  await fill('does-not-match-any-good');
  assert.match(await markets.textContent(),/No goods match these filters/);
  await fill('');
  assert.ok(await markets.locator('table[aria-label="Market stock, demand and reference values"]').count());
  await markets.locator('[aria-label="Sort by Good"]').evaluate(el=>el.click());
  assert.equal(await markets.locator('th[aria-sort]').getAttribute('aria-sort'),'ascending');
  await markets.locator('.commerce-delegation>summary').evaluate(el=>el.click());
  const toggle=label=>markets.locator('input[aria-label="'+label+'"]').evaluate(el=>{if(el.disabled)throw Error('Control disabled');el.click();});
  await toggle('Automatically plan commercial orders');
  assert.equal((await page.evaluate(()=>window.policy())).enabled,true);
  await toggle('Release idle managed workshop crews');
  assert.equal((await page.evaluate(()=>window.policy())).releaseIdle,true);
  await toggle('Automatically plan commercial orders');
  const policy=await page.evaluate(()=>window.policy());
  assert.ok(!policy?.enabled&&!policy?.releaseIdle);
  await page.evaluate(()=>window.openCommerce('trade-opportunities'));
  assert.match(await page.locator('#trade-opportunities-page').textContent(),/No known commercial partners/);
  await page.evaluate(()=>window.openCommerce('trade-history'));
  assert.match(await page.locator('#trade-history-page').textContent(),/No known caravan has completed a barter yet/);
  assert.deepEqual(errors,[]);
  console.log('PASS Commerce navigation, search, delegated production opt-in and empty state.');
 }finally{await page.close();}
}
