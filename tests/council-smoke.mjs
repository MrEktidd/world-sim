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
   const {inventoryId}=await import('/src/simulation/inventory.js');
   const {immigrationOutlook}=await import('/src/simulation/immigration.js');
   const {immigrationRules}=await import('/src/definitions/immigration.js');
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
   const app={record:{world},api:{layout,focusSite:()=>{}},state:command(start,{type:'found',nation:'Vale',capital:'Cove',cell:0,color:'#663322',rivals:1},world),
    economic(input){
     try{
      app.state=command(app.state,input,world);
      refresh();
      return true;
     }catch(error){
      window.commandError=error.message;
      return false;
     }
    }};
   const capitalInventory=()=>app.state.inventories[inventoryId(app.state.settlements[0].id)];
   const editInventory=changes=>{
    const inv=capitalInventory();
    app.state={...app.state,inventories:{...app.state.inventories,[inv.id]:{...inv,...changes}}};
   };
   let capitalGoods,capitalCapacity;
   window.hideExportTools=()=>{
    capitalGoods=capitalInventory().goods;
    const {tools,...goods}=capitalGoods;
    editInventory({goods});
   };
   window.restoreExportTools=()=>editInventory({goods:capitalGoods});
   window.provisionExchange=()=>{
    editInventory({goods:{...capitalInventory().goods,'dried-apples':300}});
    const council={...app.state.council,relations:Object.fromEntries(
     Object.entries(app.state.council.relations).map(([id,relation])=>[id,{...relation,tradePact:true,standing:30}]))};
    app.state={...app.state,council};
   };
   window.blockReceivingStore=()=>{
    capitalCapacity=capitalInventory().capacity;
    editInventory({capacity:{...capitalCapacity,massKg:0}});
   };
   window.clearReceivingStore=()=>editInventory({capacity:capitalCapacity});
   window.peekFormations=()=>app.state.military?.formations??[];
   window.peekWars=()=>app.state.military?.wars??[];
   window.peekTrade=()=>{
    const {missions,trades}=app.state.council;
    return {mission:missions.find(m=>m.cargo),trades,day:app.state.day,stone:capitalInventory().goods.stone};
   };
   let branch;
   window.cacheBranch=()=>{branch=app.state;};
   window.resetBranch=()=>{app.state=branch;refresh();};
   window.reopen=()=>{
    app.state=restore(JSON.parse(JSON.stringify(app.state)),world);
    refresh();
   };
   const refresh=bindCouncil(app);
   window.openPanel=layout.openPage;
   window.immigrationOutlook=()=>immigrationOutlook(app.state,world);
   window.peekGovernance=()=>({policies:{...app.state.council?.policies},own:app.state.settlements.filter(t=>t.ownerId===app.state.playerId).map(t=>t.priority??'balanced'),foreign:app.state.settlements.filter(t=>t.ownerId!==app.state.playerId).map(t=>t.priority??'balanced')});
   window.grantRecordKeeping=()=>{
    app.state={...app.state,nations:app.state.nations.map(n=>n.id===app.state.playerId?{...n,knowledge:[...n.knowledge,'record-keeping']}:n)};refresh();
   };

   window.grantImmigration=()=>{
    app.state={...app.state,nations:app.state.nations.map(nation=>nation.id!==app.state.playerId?nation:
     {...nation,knowledge:[...nation.knowledge,immigrationRules.technologyId]})};
    refresh();
   };
   window.step=(days=8)=>{
    app.state=advanceCampaign(app.state,days,world);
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
  // National direction is a preview first. An unavailable local focus is
  // visibly skipped, then becomes a separate deliberate change after study.
  await page.evaluate(()=>window.cacheBranch());
  const direction=page.locator('[data-council-key="card:national-direction"]');
  const strategy=direction.getByLabel('Direction',{exact:true});
  const scope=direction.getByLabel('Settlement scope',{exact:true});
  const enact=direction.getByRole('button',{name:'Apply available direction'});
  await strategy.selectOption('learning');
  await scope.selectOption({label:'Cove · Capital'});
  await direction.getByText('Requires Record Keeping',{exact:true}).waitFor();
  const charter=direction.getByRole('checkbox',{name:/Include eligible/});
  await charter.check();
  assert.equal(await charter.isChecked(),true,'the current strategy can explicitly include charters');
  await strategy.selectOption('industry');
  assert.equal(await charter.isChecked(),false,'changing strategy resets charter approval');
  await charter.check();
  await scope.selectOption('all');
  assert.equal(await charter.isChecked(),false,'changing settlement scope resets charter approval');
  await strategy.selectOption('learning');
  await scope.selectOption({label:'Cove · Capital'});

  const before=await page.evaluate(()=>window.peekGovernance());
  assert.equal(before.own[0],'balanced');
  await scope.focus();await scope.evaluate(node=>window.scopeFocusBeforeTick=node);
  await page.evaluate(()=>window.step(1));
  assert.equal(await scope.evaluate(node=>node===window.scopeFocusBeforeTick&&document.activeElement===node),true,'national mandate draft keeps focus during a tick');
  assert.deepEqual(await page.evaluate(()=>window.peekGovernance()),before,'preview never changes saved laws or focus');
  await enact.click();
  let applied=await page.evaluate(()=>window.peekGovernance());
  assert.equal(applied.policies.reserves,true);
  assert.equal(applied.own[0],'balanced','locked focus was not applied');
  await page.evaluate(()=>window.grantRecordKeeping());
  await direction.getByText('Balanced → Knowledge',{exact:true}).waitFor();
  await enact.click();
  applied=await page.evaluate(()=>window.peekGovernance());
  assert.equal(applied.own[0],'knowledge');
  assert.deepEqual(applied.foreign,before.foreign);
  await page.evaluate(()=>window.reopen());
  assert.equal((await page.evaluate(()=>window.peekGovernance())).own[0],'knowledge');
  await page.evaluate(()=>window.resetBranch());
  await strategy.selectOption('stability');
  await scope.selectOption('national');

  const immigration=page.locator('[data-council-key="card:immigration"]');
  const savePolicy=immigration.getByRole('button',{name:'Apply immigration policy'});
  await immigration.getByRole('button',{name:/Research Welcoming Customs/i}).waitFor();
  assert.equal(await savePolicy.count(),0,'unresearched immigration cannot be configured');
  await page.evaluate(()=>{window.cacheBranch();window.grantImmigration();});
  await savePolicy.waitFor();
  const percentage=immigration.getByLabel('Annual intake limit (%)');
  const minimum=immigration.getByLabel('Minimum age');
  const maximum=immigration.getByLabel('Maximum age');
  await percentage.fill('25');
  await immigration.getByText(/At 25% the yearly ceiling is 30 people/).waitFor();
  await minimum.fill('45');
  await maximum.fill('40');
  await maximum.evaluate(node=>window.immigrationFocusBeforeTick=node);
  await page.evaluate(()=>window.step(1));
  assert.equal(await maximum.evaluate(node=>node===window.immigrationFocusBeforeTick&&document.activeElement===node),true,
   'Policy edits retain the same focused control across a simulation refresh');
  assert.equal(await percentage.inputValue(),'25','a tick preserves unsaved policy edits');
  assert.equal((await page.evaluate(()=>window.immigrationOutlook())).policy.percentage,0,
   'editing the form never changes the saved policy');
  await savePolicy.click();
  await immigration.getByText('Minimum age must be at or below maximum age.').waitFor();
  assert.equal((await page.evaluate(()=>window.immigrationOutlook())).policy.percentage,0);
  await minimum.fill('18');
  await immigration.getByLabel('Receiving settlement').selectOption({label:'Cove'});
  await savePolicy.click();
  await immigration.getByText('Immigration policy saved.').waitFor();
  const report=await page.evaluate(()=>window.immigrationOutlook());
  assert.equal(report.policy.percentage,25);
  assert.equal(report.policy.minAge,18);
  assert.equal(report.policy.maxAge,40);
  assert.equal(report.annualLimit,30);
  assert.equal(report.townOptions.find(town=>town.name==='Cove').id,report.policy.townId);
  await page.evaluate(()=>{window.resetBranch();window.openPanel('civic-settlements');});
  await page.getByRole('heading',{name:'Cove',exact:true}).waitFor();
  await page.locator('#civic-settlements-page .civic-rank-promotion').getByRole('heading',{name:/Next rank:/}).waitFor();
  await page.evaluate(()=>window.openPanel('council'));
  await press('Survey the frontier');
  await press('Scout · 2 workers');
  await page.locator('#frontier-page .dispatch-receipt').getByRole('heading',{name:'Scout dispatched'}).waitFor();
  await press('Track scout');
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
  const barter=page.locator('#barter-page');
  const receipt=barter.locator('.dispatch-receipt');
  const send=/2 tools ⇄ 6 stone/;
  await barter.getByText('Fixed barter offers',{exact:true}).click();
  // Simulate an offer going stale between render and click. The real
  // simulation must reject it, and the UI must not issue a success receipt.
  await page.evaluate(()=>window.hideExportTools());
  await press(send);
  assert.match(await page.evaluate(()=>window.commandError),/stock|exportable/i);
  assert.equal(await receipt.count(),0);
  assert.equal((await page.evaluate(()=>window.peekTrade())).mission,undefined);
  assert.equal(await barter.isVisible(),true);
  await page.evaluate(()=>window.restoreExportTools());
  await press(send);
  await receipt.getByRole('heading',{name:'Caravan dispatched',exact:true}).waitFor();
  assert.equal(await barter.isVisible(),true,'dispatch does not force a submenu change');
  const dispatched=await page.evaluate(()=>window.peekTrade());
  assert.deepEqual(dispatched.mission.cargo.map(({id,amount})=>[id,amount]),[['tools',2],['stone',6]]);
  assert.equal(dispatched.trades,0);
  await press('Track caravan');
  const card=page.getByRole('heading',{name:'Barter with '+contact,exact:true});
  const delivered=page.getByRole('heading',{name:'Barter delivered',exact:true});
  await card.waitFor();
  await page.evaluate(()=>window.reopen());
  await card.waitFor();
  await page.getByText('On the trail',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.peekTrade()),dispatched);
  assert.equal(await delivered.count(),0,'departures are not deliveries');
  await page.evaluate(days=>{window.blockReceivingStore();window.step(days);},dispatched.mission.due-dispatched.day);
  await page.getByText('Waiting for storage',{exact:true}).waitFor();
  assert.equal(await delivered.count(),0,'blocked unloading is not a delivery');
  const blocked=await page.evaluate(()=>window.peekTrade());
  assert.equal(blocked.mission.blocked,true);
  assert.equal(blocked.stone,dispatched.stone);
  assert.equal(blocked.trades,0);
  await page.evaluate(()=>window.cacheBranch());
  await press('Recall caravan');
  await page.getByText('Returning cargo',{exact:true}).waitFor();
  const recall=await page.evaluate(()=>window.peekTrade());
  await page.evaluate(days=>{window.clearReceivingStore();window.step(days);},recall.mission.due-recall.day);
  await page.getByRole('heading',{name:'Cargo returned',exact:true}).waitFor();
  assert.equal(await delivered.count(),0,'recall returns the original lots, not a completed barter');
  assert.equal((await page.evaluate(()=>window.peekTrade())).stone,blocked.stone);
  await page.evaluate(()=>window.resetBranch());
  await page.getByText('Waiting for storage',{exact:true}).waitFor();
  await page.evaluate(()=>window.toggleCivic());
  const returned=await page.evaluate(()=>{window.clearReceivingStore();return window.step(1);});
  assert.equal(returned.trades,1);
  assert.equal(await card.count(),1,'a closed civic workspace skips tick renders');
  await page.evaluate(()=>window.toggleCivic());
  await delivered.waitFor();
  const unloaded=await page.evaluate(()=>window.peekTrade());
  assert.equal(unloaded.mission,undefined);
  assert.equal(unloaded.stone,dispatched.stone+6);
  await page.evaluate(()=>window.step(1));
  assert.equal(await delivered.count(),1,'delivery appears once across repeated renders');
  await page.evaluate(()=>window.openPanel('forces'));
  await press('Recruit 4 adults');
  await press('Patrol ·');
  const force=await page.evaluate(()=>window.step());
  assert.equal(force.force,4);
  assert.ok(force.patrol);
  await press('Stand down');
  assert.equal((await page.evaluate(()=>window.step())).force,0);
  await page.evaluate(()=>{window.cacheBranch();window.provisionExchange();window.openPanel('forces');});
  await press('Raise Warband');
  const formations=await page.evaluate(()=>window.peekFormations());
  assert.equal(formations.length,1);
  const search=page.getByLabel('Search deployment targets');
  await search.fill('No such district');
  await page.getByText(/No matching targets/).waitFor();
  assert.equal(await page.getByLabel('Deployment district').locator('option').count(),1,'the selected target remains accessible');
  await search.fill('Cove');
  await page.getByText(/matching targets/).waitFor();
  assert.match(await page.getByLabel('Deployment district').locator('option').first().textContent(),/Cove/);
  const declare=page.getByRole('button',{name:/Declare war on/}).first();
  await declare.waitFor();
  if(await declare.isEnabled()){
   page.once('dialog',dialog=>dialog.dismiss());
   await declare.click();
   assert.equal((await page.evaluate(()=>window.peekWars())).length,0,'canceling war confirmation has no effects');
  }
  await press('Dispatch garrison');
  assert.equal((await page.evaluate(()=>window.peekFormations()))[0].phase,'outbound');
  await page.evaluate(()=>window.reopen());
  await page.evaluate(()=>window.step(1));
  assert.equal((await page.evaluate(()=>window.peekFormations()))[0].phase,'stationed');
  await press('Return home');
  await page.evaluate(()=>window.step(1));
  await page.locator('#forces-page').getByRole('button',{name:'Stand down',exact:true}).click();
  assert.equal((await page.evaluate(()=>window.peekFormations())).length,0);
  await page.evaluate(()=>window.resetBranch());
  await page.evaluate(()=>{window.provisionExchange();window.commandError=null;window.openPanel('barter');});
  await barter.getByRole('heading',{name:'Negotiate an exchange'}).waitFor();
  const quote=barter.locator('form').filter({has:page.getByRole('button',{name:'Send negotiated caravan'})}).first();
  const sendAmount=quote.getByRole('spinbutton',{name:/Send/});
  await sendAmount.waitFor();
  const interval=quote.getByRole('combobox',{name:'Recurring agreement'});
  await interval.selectOption('90');
  await page.evaluate(()=>window.step(1));
  assert.equal(await interval.inputValue(),'90','a tick preserves an unsaved recurring exchange cadence');
  const currentAmount=await sendAmount.inputValue(),sendNegotiated=quote.getByRole('button',{name:'Send negotiated caravan'});
  await sendAmount.fill('0');
  assert.ok(await sendNegotiated.isDisabled(),'a zero-quantity draft cannot dispatch');
  await sendAmount.fill('1000000');
  assert.ok(await sendNegotiated.isDisabled(),'an infeasible draft is flagged before dispatch');
  assert.match(await quote.locator('[data-exchange-readiness]').textContent(),/carry|stock/);
  await sendAmount.fill(currentAmount);
  await quote.getByRole('button',{name:'Send negotiated caravan'}).click();
  const exchange=await page.evaluate(()=>window.peekTrade());
  assert.ok(exchange.mission?.negotiated,await page.evaluate(()=>window.commandError));
  await barter.getByRole('heading',{name:'Caravan dispatched'}).waitFor();
  assert.equal(exchange.trades,1);
  await page.evaluate(()=>window.step());
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
