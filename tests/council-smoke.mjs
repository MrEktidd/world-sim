import assert from 'node:assert/strict';

// Isolate the shared management panels from the globe so this interaction
// can run against a fixed border and deterministic days on software renderers.
export async function checkCouncil(browser,url){
 const page=await browser.newPage({serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.route('**/tests/council-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
  await page.goto(url+'/tests/council-fixture');
  await page.evaluate(async()=>{
   const {command,advanceCampaign,restore}=await import('/src/simulation/engine.js');
   const {foundation}=await import('/src/simulation/foundation.js');
   const {buildCellData}=await import('/src/world/cell-data.js');
   const {bindCouncil}=await import('/src/game-ui/council.js');
   const world=foundation(buildCellData({features:[0,1,2].map(id=>({
    properties:{id,type:'land',neighbors:id===1?[0,2]:[1]},
    geometry:{type:'Polygon',coordinates:[[[2*id,0],[2*id+2,0],[2*id+2,2],[2*id,2],[2*id,0]]]}
   }))}),1180);
   const pages=['council','frontier','relations','barter','forces'];
   const panels=pages.map(id=>{
    const root=document.createElement('section');
    root.hidden=true;root.id=id+'-page';
    document.body.append(root);
    return root;
   });
   const layout={openPage(id){panels.forEach((panel,i)=>panel.hidden=pages[i]!==id);}};
   const start=command(null,{type:'initialize',id:'smoke',seed:6},world);
   const app={record:{world},api:{layout},state:command(start,{type:'found',nation:'Vale',capital:'Cove',cell:0,color:'#663322',rivals:1},world),
    economic(input){app.state=command(app.state,input,world);refresh();}};
   const refresh=bindCouncil(app);
   window.openPanel=layout.openPage;
   window.step=()=>{
    app.state=restore(JSON.parse(JSON.stringify(advanceCampaign(app.state,8,world))),world);
    refresh();
    return app.state.council;
   };
   layout.openPage('council');
  });
  page.setDefaultTimeout(6000);
  const press=name=>page.getByRole('button',{name}).first().click();
  await press('Survey the frontier');
  await press('Scout · 2 workers');
  const next=page.getByRole('button',{name:'Review foreign relations'});
  await next.focus();
  await next.evaluate(node=>window.councilFocusBeforeTick=node);
  const survey=await page.evaluate(()=>window.step());
  assert.equal(await next.evaluate(node=>node===window.councilFocusBeforeTick&&document.activeElement===node),true,
   'Council keeps the same focused control when a day update changes the panel');
  assert.equal(Object.keys(survey.relations).length,1);
  await press('Review foreign relations');
  await press('Propose barter');
  await press(/2 tools ⇄ 6 stone/);
  const returned=await page.evaluate(()=>window.step());
  assert.equal(returned.trades,1);
  await page.evaluate(()=>window.openPanel('forces'));
  await press('Recruit 4 adults');
  await press('Patrol ·');
  const force=await page.evaluate(()=>window.step());
  assert.equal(force.force,4);
  assert.ok(force.patrol);
  await press('Stand down');
  assert.equal((await page.evaluate(()=>window.step())).force,0);
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
