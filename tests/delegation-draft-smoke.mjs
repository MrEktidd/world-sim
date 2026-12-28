import assert from 'node:assert/strict';

// A focused real DOM regression: mount the shipped National Economy panel
// against the real engine, then change authority while the form is open.
// No globe/WebGL is needed for this specific control interaction.
export async function checkDelegationDraft(browser,baseUrl){
 const page=await browser.newPage({viewport:{width:360,height:800}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(new URL('README.md',baseUrl).href);
  await page.setContent('<main id="fixture"></main>');
  await page.evaluate(async base=>{
   const load=path=>import(new URL(path,base).href);
   const [{nationalEconomyPanel},{foundation},{buildCellData},{command,advanceCampaign},{destination}]=await Promise.all([
    load('src/game-ui/national-economy.js'),load('src/simulation/foundation.js'),load('src/world/cell-data.js'),
    load('src/simulation/engine.js'),load('src/world/operating-region.js')
   ]);
   const width=24,height=6,side=.16;
   const world=foundation(buildCellData({features:Array.from({length:width*height},(_,id)=>{
    const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
    return {properties:{id,type:'land',suitability:100-row,neighbors:[
     ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row+1<height?[id+width]:[])]},
     geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
   })}),1180);
   let state;
   const act=input=>state=command(state??null,input,world);
   act({type:'initialize',id:'delegation-form',seed:25});
   act({type:'configure-scenario',scenario:{...state.scenario,foodDays:365,population:60,shelterPercent:100,logs:40,stone:85}});
   act({type:'found',cell:50,nation:'Vale',capital:'Hearth',color:'#676a99'});
   state=advanceCampaign(state,1,world);
   state={...state,nations:state.nations.map(n=>({...n,knowledge:[...new Set([...n.knowledge,'record-keeping','charters'])],
    development:{stage:'commonwealth',stageDay:state.day,paths:{industry:state.day}}}))};
   const town=state.settlements[0],townId=town.id;
   act({type:'place-entity',definitionId:'public-works',position:destination(town.position,140,1.5,world.radius)});
   const {id:office}=state.facilities.at(-1);
   act({type:'queue-construction',id:office});act({type:'assign-workers',holderId:office,workers:3});
   state=advanceCampaign(state,3,world);
   const policy={roles:['housing'],keepFree:4,carriers:2,priority:'building',housingTarget:72};
   act({type:'set-administration',townId,policy});
   let panel;
   const submit=input=>{act(input);panel.update(state,world);return true;};
   panel=nationalEconomyPanel({openTown:()=>{},openSite:()=>{},openRoute:()=>{},openPage:()=>{},openProduction:()=>{},submit});
   document.getElementById('fixture').append(panel);panel.update(state,world);
   window.delegationFixture={
    unstaff(){act({type:'assign-workers',holderId:office,workers:0});panel.update(state,world);},
    external(){act({type:'set-administration',townId,policy:{...policy,keepFree:9}});panel.update(state,world);},
    policy(){return state.settlements[0].administration;},
    focusGood(id){panel.focusResource(id,townId);},
    tick(){state=advanceCampaign(state,1,world);panel.update(state,world);}
   };
  },baseUrl);
  await page.getByText('Local administration',{exact:true}).click();
  const free=page.getByLabel('Keep workers unassigned'),beds=page.getByLabel('Target shelter places');
  const save=page.getByRole('button',{name:'Save authority',exact:true});
  await free.fill('7');await beds.fill('84');
  await page.evaluate(()=>window.delegationFixture.unstaff());
  assert.equal(await free.inputValue(),'7');
  assert.equal(await beds.inputValue(),'84');
  assert.equal(await save.isDisabled(),true);
  await page.getByText(/Staff Public Works before enabling housing/).waitFor();
  await beds.fill('60');
  assert.equal(await save.isDisabled(),false);
  await page.evaluate(()=>window.delegationFixture.external());
  assert.equal(await free.inputValue(),'7');
  assert.equal(await beds.inputValue(),'60');
  assert.equal(await save.isDisabled(),true);
  await page.getByText(/Current authorization: .*9 kept free/).waitFor();
  await page.getByRole('button',{name:'Keep draft with updated authority'}).click();
  assert.equal(await save.isDisabled(),false);
  await save.click();
  const applied=await page.evaluate(()=>window.delegationFixture.policy());
  assert.equal(applied.keepFree,7);assert.equal(applied.housingTarget,60);
  await page.getByText(/Housing authority is unavailable\. No new delegated housing/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Discard draft',exact:true}).count(),0,'Successful save clears the draft');
  // The focused goods actions and expanded data must survive live day updates.
  await page.evaluate(()=>window.delegationFixture.focusGood('dried-apples'));
  const good=page.getByRole('combobox',{name:'Compare a resource'});
  const review=page.getByRole('button',{name:'Review supply proposals',exact:true});
  await review.focus();
  await page.evaluate(()=>window.delegationFixture.tick());
  assert.equal(await review.evaluate(node=>node===document.activeElement),true,'Focused supply action survives a live day');
  await page.keyboard.press('Enter');
  await page.getByText(/Dried apples · Options assessed on campaign day/).waitFor();
  await good.selectOption('stone');
  assert.equal(await page.getByText(/Dried apples · Options assessed on campaign day/).count(),0,'Changing good clears the old proposal');
  const ledger=page.getByText('Technical ledger',{exact:true});
  await ledger.click();await ledger.focus();
  await page.evaluate(()=>window.delegationFixture.tick());
  assert.equal(await ledger.evaluate(node=>node.parentElement.open&&node===document.activeElement),true,'Expanded ledger and focused summary survive live day');
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
