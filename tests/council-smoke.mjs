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
   const pages=Object.keys((await import('/src/game-ui/council.js')).civicPages);
   const panels=pages.map(id=>{
    const root=document.createElement('section');
    root.hidden=true;root.id=id+'-page';
    document.body.append(root);
    return root;
   });
   let expanded=true;
   const layout={expanded:()=>expanded,openPage(id){panels.forEach((panel,i)=>panel.hidden=pages[i]!==id);}};
   window.toggleCivic=()=>{expanded=!expanded;refresh();};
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
  await press('Review policies');
  await press('Adopt Protect reserves');
  await page.getByText('Active',{exact:true}).first().waitFor();
  await press('Revoke Protect reserves');
  await page.evaluate(()=>window.openPanel('civic-settlements'));
  await page.getByRole('heading',{name:'Cove',exact:true}).waitFor();
  await page.evaluate(()=>window.openPanel('council'));
  await press('Survey the frontier');
  await press('Scout · 2 workers');
  await press(/View expeditions/);
  await page.getByText('Away',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Recall caravan',exact:true}).count(),0);
  await page.evaluate(()=>window.openPanel('frontier'));
  const next=page.getByRole('button',{name:'Review foreign relations'});
  await next.focus();
  await next.evaluate(node=>window.councilFocusBeforeTick=node);
  const survey=await page.evaluate(()=>window.step());
  assert.equal(await next.evaluate(node=>node===window.councilFocusBeforeTick&&document.activeElement===node),true,
   'Council keeps the same focused control when a day update changes the panel');
  assert.equal(Object.keys(survey.relations).length,1);
  await press('Review foreign relations');
  const contact=await page.locator('#relations-page .civic-card h3').first().textContent();
  await press('Review treaties');
  await page.getByRole('heading',{name:contact,exact:true}).waitFor();
  await press('Back to contacts');
  await press('Propose barter');
  await page.getByRole('heading',{name:contact,exact:true}).waitFor();
  await press(/2 tools ⇄ 6 stone/);
  await press(/View caravans/);
  const card=page.getByRole('heading',{name:'Barter with '+contact,exact:true});
  await card.waitFor();
  await page.evaluate(()=>window.toggleCivic());
  const returned=await page.evaluate(()=>window.step());
  assert.equal(returned.trades,1);
  assert.equal(await card.count(),1,'a closed civic workspace skips tick renders');
  await page.evaluate(()=>window.toggleCivic());
  await page.getByRole('heading',{name:'No caravans underway',exact:true}).waitFor();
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
