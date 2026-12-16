import assert from 'node:assert/strict';

// Exercise the real inspector and command together against a small, deterministic
// river that cannot be forded. The separate campaign smoke tests the app shell.
export async function checkWorksiteRecovery(browser,url){
 const page=await browser.newPage();
 try{
  await page.route('**/worksite-recovery-fixture',route=>route.fulfill({
   contentType:'text/html',body:'<!doctype html><meta charset=utf-8><main></main>'
  }));
  await page.goto(url+'/worksite-recovery-fixture');
  await page.evaluate(async()=>{
   const [
    {worksiteProduction},{fromGeoJSON},{buildCellData},{foundation},
    {command,advanceCampaign},{destination},{stockKey},{inventoryId}
   ]=await Promise.all([
    import('/src/game-ui/worksite-production.js'),import('/src/river-model.js'),import('/src/world/cell-data.js'),
    import('/src/simulation/foundation.js'),import('/src/simulation/engine.js'),import('/src/world/operating-region.js'),
    import('/src/resources/stocks.js'),import('/src/simulation/inventory.js')
   ]);
   const radius=1180,world=foundation(buildCellData({features:[0,1].map(id=>{
    const west=id*.2,east=west+.2;
    return {properties:{id,type:'land',neighbors:[1-id]},geometry:{type:'Polygon',
     coordinates:[[[west,0],[east,0],[east,.2],[west,.2],[west,0]]]}};
   })}),radius);
   world.geography={resources:()=>({radius,point({lon,lat}){
    return [{id:'blueberries',density:3000,habitat:'land',stockKey:stockKey(lon,lat,radius,100)}];
   }})};
   let state=command(null,{type:'initialize',id:'recovery-smoke',seed:53},world);
   const run=input=>state=command(state,input,world);
   run({type:'found',cell:0,nation:'Banks',capital:'Haven',color:'#79ac91'});
   const town=state.settlements[0],position=destination(town.position,1500,Math.PI/2,radius);
   const width=360,height=180,data=new Uint8Array(width*height*4),lon=(town.position[0]+position[0])/2;
   for(let i=0;i<data.length;i+=4)data.set([30,4,1,0],i);
   world.cells.placementSurface={width,height,data,planet:{radiusKm:radius},riverModel:fromGeoJSON({features:[
    {geometry:{type:'LineString',coordinates:[[lon,-1],[lon,1]]},properties:{discharge:10,worldbuilderWidth:4}}
   ]})};
   run({type:'place-entity',definitionId:'food-gathering',position,name:'Far bank',
    region:{type:'circle',radiusM:130},resourceTargets:['blueberries']});
   const site=state.facilities[0];
   run({type:'assign-workers',holderId:site.id,workers:12});
   state=advanceCampaign(state,1,world);
   const before=state.inventories[inventoryId(town.id)];
   const panel=worksiteProduction(site,()=>state,world,()=>{},()=>{
    run({type:'abandon-worksite',id:site.id});
    if(state.inventories[inventoryId(town.id)]!==before)throw Error('Goods teleported.');
    if(state.assignments[site.id]||state.inventories[inventoryId(site.id)])throw Error('Worksite not removed.');
    panel.replaceChildren(document.createTextNode(state.events.at(-1).text));
   });
   document.querySelector('main').append(panel);
  });
  const action=page.getByRole('button',{name:'Abandon worksite',exact:true});
  assert.ok(await page.getByRole('button',{name:'Deliver field goods',exact:true}).isDisabled());
  const first=page.waitForEvent('dialog').then(async dialog=>{
   assert.match(dialog.message(),/permanently discards.+blueberries/i);
   assert.match(dialog.message(),/Nothing will be moved to the settlement/);
   await dialog.dismiss();
  });
  await action.click();await first;
  assert.ok(await action.isVisible());
  const second=page.waitForEvent('dialog').then(dialog=>dialog.accept());
  await action.click();await second;
  await page.getByText('Far bank abandoned. Field stock was lost.').waitFor();
  console.log('Stranded field-stock confirmation, cancellation, abandonment and conservation passed.');
 }finally{await page.close();}
}
