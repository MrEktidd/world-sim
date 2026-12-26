import {manageSurplus} from '../src/simulation/rivals.js';
import {tradeableStock} from '../src/simulation/exchange.js';
import {logGoods} from '../src/resources/timber.js';
import {equipmentIndex,equipmentBySite} from '../src/definitions/equipment.js';
import {equipmentFactor} from '../src/simulation/equipment.js';
import {shiftForecast} from '../src/simulation/extraction.js';
import {productivity} from '../src/definitions/technologies.js';

import {withRemainingResearch} from './research-fixture.js';
import {inspectPlacement} from '../src/simulation/geographic.js';
import {fromGeoJSON} from '../src/river-model.js';
import {splitResourceRules} from '../src/resource-rules.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {extractionRecipes,recoveryDays,hauling,renewableProducts} from '../src/definitions/extraction.js';
import {catalogueEntries,catalogueKey} from '../src/game-ui/catalogue.js';
import {resolveItemIcon} from '../src/game-ui/content-icons.js';
import {registry} from '../src/resources/registry.js';
import {legacyStockModel,newStockModel,recoveredFraction,stockKey,stockResolution,stockTile} from '../src/resources/stocks.js';
import {economicSeries} from '../src/simulation/economic-history.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {inventoryId,inventoryUsage,availableQuantity,makeInventory} from '../src/simulation/inventory.js';
import {quantityTicks} from '../src/simulation/quantity.js';
import {ResourceQuery} from '../src/resources/query.js';
import {worksiteDeliveryPlan,worksiteProductionReport,worksiteFoodForecast,worksiteTransitProgress} from '../src/simulation/extraction.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination,distanceM} from '../src/world/operating-region.js';

function fixture({densities={blueberries:30,apples:30},resolution=100,radius=1180}={}){
 const data=buildCellData({features:[0,1].map(id=>{
  const west=id*.2,east=west+.2;
  return {properties:{id,type:'land',neighbors:[1-id]},geometry:{type:'Polygon',
   coordinates:[[[west,0],[east,0],[east,.2],[west,.2],[west,0]]]}};
 })});
 const world=foundation(data,radius);
 const resources={radius,point({lon,lat},{ids}){
  return [...ids].flatMap(id=>densities[id]?[{id,density:densities[id],habitat:'land',stockKey:stockKey(lon,lat,radius,resolution)}]:[]);
 }};
 world.geography={resources:()=>resources,hasDeposit:id=>Boolean(densities[id])};
 const run=(state,input)=>command(state,input,world);
 const initial=run(null,{type:'initialize',id:'extraction',seed:53,stockResolutionM:resolution});
 const state=run(initial,{type:'found',cell:0,nation:'Banks',capital:'Haven',color:'#79ac91'});
 const town=state.settlements[0],position=destination(town.position,220,0,radius);
 function add(current,definitionId,targets,{workers=12,region=130,at=position}={}){
  let next=run(current,{type:'place-entity',definitionId,position:at,resourceTargets:targets,region:{type:'circle',radiusM:region}});
  if(workers)next=run(next,{type:'assign-workers',holderId:next.facilities.at(-1).id,workers});
  return next;
 }
 return {world,run,state,add,position,town};
}
const totals=(state,resourceId,category)=>economicSeries(state.economicHistory,'annual',{resourceId,groupBy:'nation'})
 .flatMap(period=>period.entries??period.rows??[])
 .filter(row=>row.category===category).reduce((sum,row)=>sum+row.amount,0);
const sumGoods=(state,id)=>Object.values(state.inventories).reduce((sum,inventory)=>sum+(inventory.goods[id]??0),0);

test('extraction recipes use valid inventory conversion lots and natural units',()=>{
 for(const recipes of extractionRecipes.values())for(const recipe of recipes.values()){
  assert.equal(recipe.unit,registry.definitions.get(recipe.resourceId).components.quantity.unit);
  assert.ok(recipe.lot>0&&recipe.rate>0);
  for(const [id,value] of Object.entries(recipe.outputs))assert.ok(quantityTicks(id,value)>0);
 }
 const deer=extractionRecipes.get('hunting').get('deer');
 assert.deepEqual(deer.outputs,{'deer-meat':40.5,'deer-hide':1});
 assert.equal(extractionRecipes.get('fishing').get('trout').outputs['trout-catch'],.001);
 assert.equal(extractionRecipes.get('wood-gathering').get('oak').outputs['oak-logs'],1);
 assert.equal(extractionRecipes.has('farm'),false);
 assert.equal(extractionRecipes.get('quarry').get('limestone').knowledge,'stone-extraction');
});

test('harvesting consumes only deposited lots across overlapping crews and campaign resolutions',()=>{
 for(const [resolution,radius] of [[100,1180],[160,10800],[250,1180]]){
  const {world,state,add}=fixture({densities:{blueberries:30},resolution,radius});
  let ready=add(state,'food-gathering',['blueberries']);
  ready=add(ready,'food-gathering',['blueberries']);
  const forward=advanceCampaign(ready,1,world);
  const reverse=advanceCampaign({...ready,facilities:ready.facilities.toReversed()},1,world);
  assert.deepEqual(forward.stocks,reverse.stocks);
  assert.deepEqual(forward.worksiteActivity,reverse.worksiteActivity);
  const yieldKey=renewableProducts.get('blueberries');
  const removed=Object.entries(forward.stocks).reduce((sum,[id,values])=>{
   assert.equal(stockResolution(id),resolution);
   assert.equal(values.blueberries,undefined);
   return sum+stockTile(id,radius).areaKm2*30*.3*(1-values[yieldKey]);
  },0);
  const eaten=totals(forward,'blueberries-crop','consumption');
  const goods=sumGoods(forward,'blueberries-crop')+eaten;
  assert.ok(goods>0);
  assert.ok(Math.abs(removed-goods)<1e-8);
  assert.ok(goods<=Math.PI*.13**2*30*1.5,'overlapping footprint shares available stock');
  assert.equal(totals(forward,'blueberries-crop','production'),goods);
  assert.equal(eaten,forward.meals[state.settlements[0].id].eaten['blueberries-crop']);
  assert.equal(totals(forward,'blueberries-crop','distributed-in'),goods);
  assert.deepEqual(restore(JSON.parse(JSON.stringify(forward)),world),forward);
  const paused=restore(JSON.parse(JSON.stringify(forward)),world);
  assert.deepEqual(advanceCampaign(paused,3,world),advanceCampaign(forward,3,world));
 }
});

test('wild byproducts reserve useful stock across crews without stopping food or touching reservations',()=>{
 const {world,state,run,add,town}=fixture({densities:{apples:12000}});
 const id='apples-seed',capital=inventoryId(town.id),crop='apples-crop';
 const keep=extractionRecipes.get('food-gathering').get('apples').incidental[id];
 let ready=add(add(state,'food-gathering',['apples'],{workers:8,region:500}),
  'food-gathering',['apples'],{workers:8,region:500});
 ready=run(ready,{type:'deposit-goods',inventoryId:capital,resourceId:id,amount:keep-.01});
 ready=run(ready,{type:'reserve-goods',inventoryId:capital,resourceId:id,amount:1,
  purpose:'Hold planting stock',requester:{type:'project',id:'seed-test'}});
 const first=advanceCampaign(ready,1,world);
 assert.equal(quantityTicks(id,sumGoods(first,id)),quantityTicks(id,keep));
 assert.equal(Object.values(first.inventories[capital].reservations)[0].amount,1);
 const again=advanceCampaign(first,14,world);
 assert.equal(quantityTicks(id,sumGoods(again,id)),quantityTicks(id,keep));
 assert.ok(totals(again,crop,'production')>totals(first,crop,'production'));
 assert.equal(totals(again,id,'loss'),0);
 const used=run(again,{type:'withdraw-goods',inventoryId:capital,resourceId:id,amount:1,reason:'consumption'});
 const replenished=advanceCampaign(used,14,world);
 assert.equal(quantityTicks(id,sumGoods(replenished,id)),quantityTicks(id,keep));
 assert.deepEqual(restore(JSON.parse(JSON.stringify(replenished)),world),replenished);
});

test('a main harvest fits even when there is no room for its incidental output',()=>{
 const {world,state,add}=fixture({densities:{apples:12000}});
 // Use an isolated field with precisely one gram of storage so nothing is
 // delivered and even one seed tick would have stopped the old harvest.
 const ready=add({...state,logistics:{...state.logistics,worksiteDeliveryM:100}},
  'food-gathering',['apples'],{workers:8,region:500});
 const id=ready.facilities.at(-1).id,fieldId=inventoryId(id),field=ready.inventories[fieldId];
 const cramped={...ready,inventories:{...ready.inventories,[fieldId]:{...field,capacity:{massKg:.001}}}};
 const harvest=advanceCampaign(cramped,1,world);
 assert.equal(harvest.inventories[fieldId].goods['apples-crop'],.001);
 assert.equal(harvest.inventories[fieldId].goods['apples-seed'],undefined);
});

test('staffing, technology and absence block production and multiple targets divide labour',()=>{
 const {world,state,run,add}=fixture({densities:{blueberries:12000,apples:12000,limestone:30000}});
 const ready=add(state,'food-gathering',['blueberries'],{workers:2,region:500});
 let result=advanceCampaign(ready,1,world);
 assert.equal(result.worksiteActivity[ready.facilities[0].id].status,'staffing');
 assert.deepEqual(result.stocks,{});
 const locked={...ready,nations:[{...ready.nations[0],knowledge:[]}]};
 const fullCrew={...locked,assignments:{[ready.facilities[0].id]:{settlementId:state.settlements[0].id,workers:8}}};
 result=advanceCampaign(fullCrew,1,world);
 assert.equal(result.worksiteActivity[ready.facilities[0].id].status,'knowledge');
 assert.throws(()=>add(state,'farm',[],{workers:0}),/Research Cultivation/);
 for(const [type,target] of [['quarry','limestone']]){
  const plan=add(state,type,[target],{workers:0}),id=plan.facilities[0].id;
  assert.throws(()=>run(plan,{type:'assign-workers',holderId:id,workers:12}),/planned only/);
  assert.equal(advanceCampaign(plan,1,world).worksiteActivity[id],undefined);
  const legacy={...plan,assignments:{[id]:{settlementId:state.settlements[0].id,workers:2}}};
  assert.deepEqual(restore(JSON.parse(JSON.stringify(legacy)),world),legacy);
  assert.equal(advanceCampaign(legacy,1,world).worksiteActivity[id].status,'locked');
  assert.equal(run(legacy,{type:'assign-workers',holderId:id,workers:0}).assignments[id],undefined);
  const learned={...plan,nations:[{...plan.nations[0],knowledge:[...plan.nations[0].knowledge,'stone-extraction']}]};
  const staffed=run(learned,{type:'assign-workers',holderId:id,workers:8});
  assert.ok(advanceCampaign(staffed,2,world).worksiteActivity[id].output['limestone-raw']>0);

 }
 const absent=add(state,'food-gathering',['grapes']);
 assert.equal(advanceCampaign(absent,1,world).worksiteActivity[absent.facilities[0].id].status,'depleted');
 const isolated={...state,logistics:{...state.logistics,worksiteDeliveryM:100}};
 const single=advanceCampaign(add(isolated,'food-gathering',['apples'],{region:500}),1,world);
 const mixed=advanceCampaign(add(isolated,'food-gathering',['apples','blueberries'],{region:500}),1,world);
 assert.ok(sumGoods(mixed,'apples-crop')>0&&sumGoods(mixed,'blueberries-crop')>0);
 assert.ok(Math.abs(sumGoods(single,'apples-crop')-sumGoods(mixed,'apples-crop')-sumGoods(mixed,'blueberries-crop'))<=.00101);
});

test('indivisible timber and wildlife accumulate progress and conserve byproducts',()=>{
 const {state,world,add}=fixture({densities:{oak:9000,deer:14}});
 const ready=add(add(state,'hunting',['deer'],{workers:3,region:900}),'wood-gathering',['oak'],{workers:3,region:500});
 const first=advanceCampaign(ready,1,world),hunt=ready.facilities[0].id;
 assert.equal(first.worksiteActivity[hunt].status,'accumulating');
 assert.ok(first.worksiteActivity[hunt].progress.deer>0);
 assert.equal(sumGoods(first,'deer-hide'),0);
 const later=advanceCampaign(first,28,world);
 assert.ok(sumGoods(later,'oak-logs')>0);
 assert.ok(sumGoods(later,'deer-hide')>0);
 assert.equal(sumGoods(later,'deer-hide')*40.5,totals(later,'deer-meat','production'));
});

test('full storage stops extraction, deliveries respect reservations and manual hauling shares a daily budget',()=>{
 const {world,state,run,add,town}=fixture({densities:{limestone:60000}});
 const ready=add(state,'stone-gathering',['limestone'],{region:400});
 const site=ready.facilities[0],field=inventoryId(site.id),capital=inventoryId(town.id);
 const stocked=run(ready,{type:'deposit-goods',inventoryId:field,resourceId:'limestone-raw',amount:.5});
 const reserved=run(stocked,{type:'reserve-goods',inventoryId:field,resourceId:'limestone-raw',amount:.499,
  purpose:'Future project',requester:{type:'project',id:'project-1'}});
 const filled={...reserved,inventories:{...reserved.inventories,[capital]:{
  ...reserved.inventories[capital],capacity:{massKg:1}}}};
 const blocked=advanceCampaign(filled,1,world);
 assert.equal(blocked.worksiteActivity[site.id].status,'storage');
 assert.deepEqual(blocked.stocks,{});
 const calculation=worksiteProductionReport(blocked,site.id);
 assert.equal(calculation.unusedHours,calculation.availableHours);
 assert.equal(calculation.haulingHours+calculation.extractionHours,0);
 assert.equal(blocked.inventories[field].goods['limestone-raw'],.5);
 const moved=run(reserved,{type:'haul-worksite-goods',id:site.id});
 assert.equal(moved.inventories[field].goods['limestone-raw'],.499);
 assert.equal(moved.inventories[capital].goods['limestone-raw'],.001);
 assert.equal(moved.worksiteActivity[site.id].delivered['limestone-raw'],.001);
 assert.throws(()=>run(moved,{type:'haul-worksite-goods',id:site.id}),/reserved/);
 const remote={...stocked,logistics:{...stocked.logistics,worksiteDeliveryM:100}};
 assert.throws(()=>run(remote,{type:'haul-worksite-goods',id:site.id}),/route/);
 assert.equal(advanceCampaign(remote,1,world).worksiteActivity[site.id].delivery,'disconnected');
});

test('last worksite delivery records real unloads, survives idle days and clears on new support',()=>{
 const {world,state,run,add,town}=fixture({densities:{}});
 let next=add(state,'stone-gathering',['limestone'],{region:120});
 const site=next.facilities[0],field=inventoryId(site.id),good='limestone-raw';
 const unload=()=>next=run(next,{type:'deliver-worksite-goods',inventoryId:field,
  settlementId:town.id,resourceId:good,amount:.001});
 next=run(next,{type:'deposit-goods',inventoryId:field,resourceId:good,amount:.002});
 unload();
 assert.deepEqual(next.worksiteActivity[site.id].lastDelivery,{day:0,settlementId:town.id,goods:{[good]:.001}});
 unload();
 const delivered={day:0,settlementId:town.id,goods:{[good]:.002}};
 assert.deepEqual(next.worksiteActivity[site.id].lastDelivery,delivered);
 next=advanceCampaign(next,1,world);
 assert.deepEqual(next.worksiteActivity[site.id].delivered,{});
 assert.deepEqual(next.worksiteActivity[site.id].lastDelivery,delivered);
 next=run(next,{type:'assign-workers',holderId:site.id,workers:0});
 next=advanceCampaign(next,1,world);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(next)),world),next);
 const legacy=structuredClone(next);
 delete legacy.worksiteActivity[site.id].lastDelivery;
 assert.deepEqual(restore(legacy,world),legacy);
 for(const update of [{day:next.day+1},{goods:{}},{goods:{[good]:.0000001}},{settlementId:'other'}]){
  const bad=structuredClone(next);
  Object.assign(bad.worksiteActivity[site.id].lastDelivery,update);
  assert.throws(()=>restore(bad,world));
 }
 next=run(next,{type:'place-entity',definitionId:'settlement',position:site.position,name:'Nearer'});
 assert.equal(next.facilities[0].settlementId,next.settlements[1].id);
 assert.equal(next.worksiteActivity[site.id].lastDelivery,undefined);
 assert.deepEqual(next.worksiteActivity[site.id].delivered,{});
 assert.deepEqual(restore(JSON.parse(JSON.stringify(next)),world),next);
});

test('renewal is sparse, time-aware and specific to ecosystems',()=>{
 const {world,state,add}=fixture({densities:{blueberries:3000,limestone:60000}});
 const ready=add(add(state,'food-gathering',['blueberries'],{region:400}),'stone-gathering',['limestone'],{region:400});
 const next=advanceCampaign(ready,1,world);
 const key=renewableProducts.get('blueberries');
 const plants=Object.entries(next.stocks).find(([,stock])=>stock[key]!==undefined);
 const stone=Object.entries(next.stocks).find(([,stock])=>stock.limestone!==undefined);
 assert.ok(plants&&stone);
 assert.equal(next.stockRecovery[plants[0]][key],1);
 assert.equal(next.stockRecovery[stone[0]]?.limestone,undefined);
 assert.equal(recoveredFraction('limestone',.2,1,500),.2);
 const rates=['trout','blueberries','deer','oak'].map(id=>recoveredFraction(id,.2,1,401));
 assert.ok(rates.every((rate,i)=>!i||rate<rates[i-1]));
 assert.ok(recoveryDays.get('oak')>recoveryDays.get('blueberries'));
 const idle=advanceCampaign({...next,assignments:{}},120,world);
 assert.equal(idle.stocks,next.stocks);
 assert.equal(idle.stockRecovery,next.stockRecovery);
 assert.deepEqual(restore({...next,version:5,stockRecovery:undefined,worksiteActivity:undefined},world).economicHistory,next.economicHistory);
});

test('Catalogue is registry-driven and supports missing icons and related definitions',()=>{
 const entries=catalogueEntries();
 for(const id of ['timber','fish']){
  assert(!entries.has('natural/'+id));
  assert(!entries.has('good/'+id));
 }
 for(const id of ['oak','spruce','salmon','crab'])assert(entries.has('natural/'+id));
 assert.ok(entries.has(catalogueKey('blueberries-crop')));
 assert.ok(entries.has('knowledge/gathering'));
 assert.ok(entries.has('recipe/food-gathering-blueberries'));
 assert.ok(entries.get('recipe/food-gathering-blueberries').active);
 assert.ok(entries.has('place/road'));
 assert.match(resolveItemIcon(registry.definitions.get('oak-logs')).src,/oak_logs\.png$/);
 assert.match(resolveItemIcon(registry.definitions.get('pine-logs')).src,/wood_scrap\.png$/);
 assert.deepEqual(resolveItemIcon({id:'missing',group:'Food'}),{src:null,glyph:'◉'});
});

test('tiny streams can sustain freshwater harvest on either stock grid without exposing land or marine resources',async()=>{
 for(const stockModel of [legacyStockModel,newStockModel]){
  const {world,state,add,town}=fixture();
  state.stockModel=stockModel;
  const {geoPoint,makeRiver}=await import('../src/river-model.js');
  const [lon,lat]=destination(town.position,300,Math.PI/2,world.radius);
  const river=makeRiver('creek',[geoPoint(lon,lat-.04),geoPoint(lon,lat+.04)],{discharge:40,widthScale:.17});
  const surface={name:'creek fixture',planet:{radiusKm:world.radius,seed:'fish'},width:1,height:1,
   data:Uint8Array.of(25,5,1,0),temperature:Uint8Array.of(87),riverModel:[river]};
  world.cells.placementSurface=surface;
  const rules=splitResourceRules();
  Object.assign(rules.ecosystem,{guarantee:true,isolation:0,species:{trout:1}});
  const query=new ResourceQuery(surface,{rules});
  world.geography.resources=current=>{query.setStocks(current.stocks,current.stockRecovery,current.day,current.stockModel);return query;};
  const licensed={...state,nations:state.nations.map(n=>({...n,knowledge:[...n.knowledge,'fishing']}))};
  const placed=add(licensed,'fishing',['trout','cod'],{at:[lon,lat],region:300});
  // The same already-built site in a pre-0.3.722 save keeps producing.
  const fishing=restore({...placed,nations:state.nations},world);
  assert.ok(query.point({lon,lat}).some(row=>row.id==='trout'&&row.habitat==='river'&&row.density>0));
  const after=advanceCampaign(fishing,5,world);
  assert.ok(sumGoods(after,'trout-catch')>0);
  assert.equal(sumGoods(after,'cod-catch'),0);
  assert.ok(Object.values(after.stocks).every(tile=>Object.keys(tile).every(id=>id==='trout')));
  assert.ok(Object.keys(after.stocks).every(key=>stockResolution(key)===(stockModel.poolResolutionM??state.stockResolutionM)));
 }
});

test('a fresh coastal settlement can put fish on the table throughout its first year',()=>{
 const radius=1180;
 const data=buildCellData({features:['land','ocean'].map((type,id)=>({
  properties:{id,type,neighbors:[1-id]},geometry:{type:'Polygon',
   coordinates:[[[id*.2,0],[id*.2+.2,0],[id*.2+.2,.2],[id*.2,.2],[id*.2,0]]]}
 }))});
 const world=foundation(data,radius);
 const resources={radius,point({lon,lat},{ids}){
  return lon>=.2&&ids.has('cod')?[{id:'cod',density:450,habitat:'coast',stockKey:stockKey(lon,lat,radius,200)}]:[];
 }};
 world.geography={resources:()=>resources};
 const run=(state,input)=>command(state,input,world);
 let current=run(null,{type:'initialize',id:'first-coastal-year',seed:53,stockResolutionM:200});
 current=run(current,{type:'found',cell:0,nation:'Shoals',capital:'Dockside',color:'#79ac91'});
 current={...current,nations:current.nations.map(n=>({...n,knowledge:[...n.knowledge,'fishing']}))};
 const town=current.settlements[0];
 current=run(current,{type:'place-entity',definitionId:'fishing',position:[.235,.1],
  resourceTargets:['cod'],region:{type:'circle',radiusM:1250}});
 const site=current.facilities[0];
 assert.ok(worksiteDeliveryPlan(current,world,site,town).hours>0);
 current=run(current,{type:'assign-workers',holderId:site.id,workers:12});
 let deliveries=0,fishMeals=0;
 for(let day=1;day<=365;day++){
  current=advanceCampaign(current,1,world);
  deliveries+=current.meals[town.id]?.delivered?.['cod-catch']??0;
  fishMeals+=Number((current.meals[town.id]?.eaten?.['cod-catch']??0)>0);
 }
 assert.equal(current.day,365);
 assert.ok(deliveries>0&&fishMeals>180,'fish physically reach local meals beyond the first harvest');
 assert.ok(current.foodOutlook[town.id].everDelivered);
});

test('a 100 km hunting expedition returns deer through multi-day, terrain-aware hauling',()=>{
 const {world,state,town,add}=fixture({radius:60000,resolution:200,densities:{deer:180}});
 const at=destination(town.position,98000,Math.PI/2,world.radius);
 const hunting=add(state,'hunting',['deer'],{at,region:1500,workers:6}),site=hunting.facilities.at(-1);
 const plan=worksiteDeliveryPlan(hunting,world,site,town);
 assert.equal(plan.kind,'land');
 assert.ok(plan.hours>6*hauling.hoursPerWorker,'the entire crew cannot finish the trip in one day');
 let current=advanceCampaign(hunting,1,world);
 assert.equal(current.worksiteActivity[site.id].delivered['deer-meat'],undefined);
 let delivered=0;
 for(let day=0;day<40&&!delivered;day++){
  current=advanceCampaign(current,1,world);
  delivered=current.worksiteActivity[site.id].delivered['deer-meat']??0;
 }
 assert.ok(delivered>0,'the deer eventually arrive at the settlement');
 assert.ok(current.meals[town.id].delivered['deer-meat']>0,'actual deliveries become meal inputs');
});

test('portable campaigns preserve production, renewal, reservations and pre-extraction history',async()=>{
 const {defaultEdits,newProject,sourceFoundation}=await import('../src/projects/project-schema.js');
 const {exportArchive,importArchive}=await import('../src/projects/project-archive.js');
 const {world,state,add,town,run}=fixture({densities:{blueberries:8000,deer:14}});
 const staffed=add(add(state,'food-gathering',['blueberries'],{region:420}),'hunting',['deer'],{workers:3,region:800});
 const held=run(staffed,{type:'reserve-goods',inventoryId:inventoryId(town.id),resourceId:'dried-apples',amount:45,
  purpose:'Winter provisions',requester:{type:'project',id:'winter'}});
 const populated=advanceCampaign(held,3,world);
 assert.ok(Object.keys(populated.stockRecovery).length>0);
 assert.ok(Object.keys(populated.worksiteActivity).length>0);
 const surface={name:'Archive fixture',source:'FMG full JSON',width:4,height:1,cells:2,rivers:0,notes:[]};
 const file=new File(['{}'],'source.json');
 const foundation=sourceFoundation([file],surface),project=newProject({surface,foundation});
 for(const simulation of [populated,{...populated,version:6,worksiteLabour:{day:populated.day,hours:populated.worksiteLabour.hours}},
  {...held,version:5,worksiteActivity:undefined,stockRecovery:undefined}]){
  const archive=await exportArchive({project,foundation,edits:{...defaultEdits(),simulation}});
  const imported=await importArchive(archive);
  assert.equal(imported.project.simulationVersion,simulation.version);
  const restored=restore(imported.edits.simulation,world);
  assert.deepEqual(restored,restore(simulation,world));
  assert.deepEqual(restored.inventories,simulation.inventories);
  assert.deepEqual(restored.settlements,simulation.settlements);
  assert.deepEqual(restored.economicHistory,simulation.economicHistory);
 }
});

test('reassigning a crew cannot spend the same settlement labour hours twice',()=>{
 const {world,state,run,town,add}=fixture();
 const reduced=run(state,{type:'update-demographics',settlementId:town.id,cohorts:{30:3}});
 const distant=destination(town.position,1500,0,world.radius);
 let ready=add(add(reduced,'stone-gathering',['limestone'],{workers:3,at:distant}),
  'stone-gathering',['limestone'],{workers:0,at:distant});
 const [first,second]=ready.facilities;
 for(const site of ready.facilities)
  ready=run(ready,{type:'deposit-goods',inventoryId:inventoryId(site.id),resourceId:'limestone-raw',amount:.5});
 const delivered=run(ready,{type:'haul-worksite-goods',id:first.id});
 const reassigned=run(delivered,{type:'reassign-workers',fromHolderId:first.id,holderId:second.id,workers:3});
 assert.ok(reassigned.worksiteLabour.hours[town.id]>23.99);
 assert.throws(()=>run(reassigned,{type:'haul-worksite-goods',id:second.id}),/hauling hours/);
 assert.equal(reassigned.inventories[inventoryId(second.id)].goods['limestone-raw'],.5);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(reassigned)),world),reassigned);
});

test('surface reserve depletion agrees in extraction, point data and catchment estimates',()=>{
 const {world,state,add,position}=fixture();
 const surface={width:1,height:1,data:Uint8Array.of(25,6,1,0),planet:{radiusKm:world.radius,seed:'stone'}};
 const query=new ResourceQuery(surface,{rules:splitResourceRules()});
 query.byId.get('limestone').at=()=>({current:.8,potential:1,suitability:1,habitat:'land'});
 world.geography={hasDeposit:id=>id==='limestone',resources:current=>{
  query.setStocks(current.stocks,current.stockRecovery,current.day);
  return query;
 }};
 const center={lon:position[0],lat:position[1]},ids=new Set(['limestone']);
 const tile=query.stockAt(center);
 const fresh=query.point(center,{ids})[0];
 assert.equal(fresh.extractableDensity,fresh.geologicalDensity*.25);
 const inside={lon:tile.lon,lat:tile.lat,areaKm2:tile.areaKm2};
 query.setStocks({[tile.id]:{limestone:.75}});
 const exhausted=query.point(inside,{ids})[0];
 assert.equal(exhausted.extractableDensity,0);
 assert.ok(exhausted.geologicalDensity>0);
 assert.equal(query.availability(tile.id,'limestone'),0);
 const local=query.within(inside,.02).find(row=>row.id==='limestone');
 assert.equal(local.extractable,0);
 assert.ok(local.geologicalReserve>0);
 const surveyed=query.overArea([inside],{ids,contains:()=>true})[0];
 assert.ok(surveyed.extractable<1e-8);
 assert.ok(surveyed.geologicalReserve>0);

 const site=add(state,'stone-gathering',['limestone'],{at:[tile.lon,tile.lat],region:30});
 const depleted=advanceCampaign({...site,stocks:{[tile.id]:{limestone:.75}}},1,world);
 assert.equal(sumGoods(depleted,'limestone-raw'),0);
 assert.equal(depleted.worksiteActivity[site.facilities[0].id].status,'depleted');
 assert.deepEqual(depleted.stocks,{[tile.id]:{limestone:.75}});
});

test('indivisible logs pay for a round trip across days and both commands use that budget',()=>{
 const {world,state,run,town,add}=fixture({radius:6371});
 const at=destination(town.position,10000,0,world.radius);
 let ready=add(state,'wood-gathering',['oak'],{workers:1,at});
 const site=ready.facilities[0],field=inventoryId(site.id),capital=inventoryId(town.id);
 ready=run(ready,{type:'deposit-goods',inventoryId:field,resourceId:'oak-logs',amount:1});
 const legacy={type:'deliver-worksite-goods',inventoryId:field,settlementId:town.id,resourceId:'oak-logs',amount:1};
 assert.throws(()=>run(ready,legacy),/Insufficient hauling hours/);
 const started=run(ready,{...legacy,allowPartial:true});
 assert.equal(started.worksiteActivity[site.id].hoursUsed,hauling.hoursPerWorker);
 assert.equal(started.inventories[field].goods['oak-logs'],1);
 assert.throws(()=>run(started,{type:'haul-worksite-goods',id:site.id}),/hauling hours/);
 const midway=advanceCampaign(started,1,world);
 assert.equal(midway.inventories[field].goods['oak-logs'],1);
 const reloaded=restore(JSON.parse(JSON.stringify(midway)),world);
 const complete=advanceCampaign(reloaded,1,world);
 assert.deepEqual(complete,advanceCampaign(midway,1,world));
 assert.equal(complete.inventories[capital].goods['oak-logs'],1);
 assert.equal(complete.worksiteActivity[site.id].trip,undefined);
 const total=[started,midway,complete].reduce((hours,snapshot)=>hours+snapshot.worksiteActivity[site.id].hoursUsed,0);
 assert.ok(Math.abs(total-3*(hauling.loadingHours+20/hauling.speedKmH))<1e-8);
});

test('dynamic allocation spends labour only on feasible work and responds to distance and storage',()=>{
 const {world,state,add,town}=fixture({densities:{apples:30000}});
 const near=add(state,'food-gathering',['apples'],{region:600});
 const far=add(state,'food-gathering',['apples'],{region:600,at:destination(town.position,1600,0,world.radius)});
 const nearReport=worksiteProductionReport(advanceCampaign(near,1,world),near.facilities[0].id);
 const farReport=worksiteProductionReport(advanceCampaign(far,1,world),far.facilities[0].id);
 for(const report of [nearReport,farReport]){
  assert.ok(report.extractionHours>report.availableHours/2);
  assert.ok(report.haulingHours>0);
  assert.ok(Math.abs(report.extractionHours+report.haulingHours+report.unusedHours-report.availableHours)<1e-8);
  assert.equal(report.targets.apples.baseRate,extractionRecipes.get('food-gathering').get('apples').rate);
  assert.ok(report.targets.apples.expected['apples-crop']>=report.targets.apples.actual['apples-crop']);
 }
 assert.ok(farReport.modifiers.distance<nearReport.modifiers.distance);
 assert.ok(farReport.tripHours>nearReport.tripHours);
 const id=inventoryId(town.id);
 const noStorage={...near,inventories:{...near.inventories,[id]:{...near.inventories[id],capacity:{massKg:1}}}};
 const fieldOnly=worksiteProductionReport(advanceCampaign(noStorage,1,world),near.facilities[0].id);
 assert.equal(fieldOnly.haulingHours,0);
 assert.ok(fieldOnly.extractionHours>nearReport.extractionHours);
});

test('renewable product yields recover without changing the population that supplies them',()=>{
 const {world,state,add}=fixture({densities:{bees:32000,oak:9000,deer:14}});
 let ready=add(state,'hunting',['bees'],{region:800});
 ready=add(ready,'wood-gathering',['oak'],{region:700});
 ready=add(ready,'hunting',['deer'],{region:1000});
 const after=advanceCampaign(ready,28,world),honey=totals(after,'bees-honey','production'),wax=sumGoods(after,'bees-wax');
 assert.ok(honey>0&&wax>0);
 assert.equal(Math.round(honey*1000)/25,Math.round(wax*1000)/4);
 const keys=Object.values(after.stocks).flatMap(Object.keys);
 assert.ok(keys.includes('yield:bees')&&keys.includes('oak')&&keys.includes('deer'));
 assert.ok(!keys.includes('bees'));
 const query=new ResourceQuery({width:1,height:1,data:Uint8Array.of(25,6,1,0),
  planet:{radiusKm:world.radius,seed:'bees'}},{rules:splitResourceRules()});
 query.byId.get('bees').at=()=>({current:12000,potential:12000,reference:12000,suitability:1,habitat:'land'});
 const point={lon:0,lat:.1},ids=new Set(['bees']),key=query.stockAt(point).id;
 const fresh=query.point(point,{ids})[0];
 query.setStocks({[key]:{'yield:bees':0}},{[key]:{'yield:bees':1}},1);
 const spent=query.point(point,{ids})[0];
 assert.equal(spent.current,fresh.current);
 assert.equal(spent.extractableDensity,0);
 query.setStocks(query.stocks,query.renewal,30);
 assert.ok(query.point(point,{ids})[0].extractableDensity>0);
});

test('explicit reassignment carries spent hours even with additional eligible workers',()=>{
 const {world,state,run,town,add}=fixture({radius:6371});
 const at=destination(town.position,10000,0,world.radius);
 let ready=add(add(state,'wood-gathering',['oak'],{workers:1,at}),
  'wood-gathering',['oak'],{workers:0,at});
 const [first,second]=ready.facilities;
 for(const site of ready.facilities)
  ready=run(ready,{type:'deposit-goods',inventoryId:inventoryId(site.id),resourceId:'oak-logs',amount:1});
 const started=run(ready,{type:'haul-worksite-goods',id:first.id});
 const reassigned=run(started,{type:'reassign-workers',fromHolderId:first.id,holderId:second.id,workers:1});
 assert.throws(()=>run(reassigned,{type:'haul-worksite-goods',id:second.id}),/hauling hours/);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(reassigned)),world),reassigned);
});

test('removing goods from an unfinished haul frees the route for another good',()=>{
 const {world,state,run,town,add}=fixture({radius:6371});
 const at=destination(town.position,10000,0,world.radius);
 const ready=add(state,'wood-gathering',['oak'],{workers:1,at});
 const site=ready.facilities[0],field=inventoryId(site.id);
 const stocked=run(ready,{type:'deposit-goods',inventoryId:field,resourceId:'oak-logs',amount:1});
 const started=run(stocked,{type:'haul-worksite-goods',id:site.id});
 const removed=run(started,{type:'withdraw-goods',inventoryId:field,resourceId:'oak-logs',amount:1});
 const replaced=run(removed,{type:'deposit-goods',inventoryId:field,resourceId:'pine-logs',amount:1});
 const next=advanceCampaign(replaced,1,world);
 assert.equal(next.worksiteActivity[site.id].trip.good,'pine-logs');
 assert.equal(next.inventories[field].goods['pine-logs'],1);
 const finished=advanceCampaign(next,1,world);
 assert.equal(finished.inventories[inventoryId(town.id)].goods['pine-logs'],state.inventories[inventoryId(town.id)].goods['pine-logs']+1);
});

test('a storage blockage preserves the same unfinished load without charging hours',()=>{
 const {world,state,run,town,add}=fixture({radius:6371});
 const at=destination(town.position,10000,0,world.radius);
 const staffed=add(state,'wood-gathering',['oak'],{workers:1,at});
 const site=staffed.facilities[0],field=inventoryId(site.id),capital=inventoryId(town.id);
 const stocked=run(staffed,{type:'deposit-goods',inventoryId:field,resourceId:'oak-logs',amount:1});
 const begun=run(stocked,{type:'haul-worksite-goods',id:site.id});
 const previous=begun.worksiteActivity[site.id].trip;
 const original=begun.inventories[capital].capacity;
 const capacity=(current,value)=>({...current,inventories:{...current.inventories,
  [capital]:{...current.inventories[capital],capacity:value}}});
 const blocked=advanceCampaign(capacity(begun,{massKg:1}),2,world);
 assert.deepEqual(blocked.worksiteActivity[site.id].trip,previous);
 assert.equal(blocked.worksiteActivity[site.id].hoursUsed,0);
 assert.equal(blocked.worksiteActivity[site.id].delivery,'blocked');
 const shipment=worksiteTransitProgress(blocked,site);
 assert.equal(shipment.good,'oak-logs');
 assert.equal(shipment.quantity,1);
 assert.ok(shipment.progress>0&&shipment.progress<1);
 assert.equal(shipment.blocked,true);
 assert.equal(shipment.days,null);
 assert.equal(blocked.inventories[field].goods['oak-logs'],1);

 const reopened=capacity(restore(JSON.parse(JSON.stringify(blocked)),world),original);
 const resumed=advanceCampaign(reopened,2,world);
 assert.equal(resumed.inventories[capital].goods['oak-logs'],1);
 assert.equal(resumed.inventories[field].goods['oak-logs'],undefined);
 const invalid={...blocked,logistics:{...blocked.logistics,worksiteDeliveryM:500}};
 assert.equal(advanceCampaign(invalid,1,world).worksiteActivity[site.id].trip,undefined);
});

test('an unstaffed worksite reports zero current production and retains its history',()=>{
 const {world,state,run,add}=fixture({densities:{apples:30000}});
 const active=add(state,'food-gathering',['apples'],{region:600});
 const site=active.facilities[0];
 const worked=advanceCampaign(active,1,world);
 const history=worked.worksiteActivity[site.id];
 assert.ok(history.output['apples-crop']>0);
 const idle=run(worked,{type:'assign-workers',holderId:site.id,workers:0});
 assert.deepEqual(worksiteProductionReport(idle,site.id).output,{});
 assert.equal(worksiteProductionReport(idle,site.id).production,'idle');
 assert.equal(worksiteProductionReport(idle,site.id).extractionHours,0);
 assert.deepEqual(advanceCampaign(idle,2,world).worksiteActivity[site.id],history);
});


test('cached worksite delivery reach revalidates anchor, warning, support, range and radius',()=>{
 const {world,add,state,town}=fixture({densities:{blueberries:3000}});
 const at=destination(town.position,1500,Math.PI/2,world.radius);
 const ready=add(state,'food-gathering',['blueberries'],{at}),site=ready.facilities.at(-1);
 const original=worksiteDeliveryPlan(ready,world,site,town);
 assert.ok(original.hours>0);
 const anchor=destination(town.position,ready.logistics.worksiteDeliveryM*2,3*Math.PI/2,world.radius);
 assert.equal(worksiteDeliveryPlan(ready,world,site,{...town,anchorPosition:anchor}).kind,'out-of-range');
 assert.equal(worksiteDeliveryPlan(ready,world,site,{...town,placementWarning:'invalid'}).kind,'out-of-range');
 assert.equal(worksiteDeliveryPlan(ready,world,{...site,lifecycle:'planned'},town).kind,'out-of-range');
 assert.equal(worksiteDeliveryPlan(ready,world,{...site,ownerId:'foreign'},town).kind,'out-of-range');
 assert.equal(worksiteDeliveryPlan(ready,world,site,{...town,id:'elsewhere'}).kind,'out-of-range');
 assert.equal(worksiteDeliveryPlan({...ready,logistics:{...ready.logistics,worksiteDeliveryM:500}},world,site,town).kind,'out-of-range');
 assert.equal(worksiteDeliveryPlan(ready,{...world,radius:world.radius*100},site,town).kind,'out-of-range');
 assert.equal(worksiteDeliveryPlan(ready,world,site,town),original,'restoring original geometry restores exact cached land trail');
});

test('land delivery shares ford costs, caches geometry and stops goods at a wide river',()=>{
 const {world,add,state,town}=fixture({densities:{blueberries:3000}});
 const at=destination(town.position,1500,Math.PI/2,world.radius),width=360,height=180;
 const ready=add(state,'food-gathering',['blueberries'],{at});
 const site=ready.facilities.at(-1),data=new Uint8Array(width*height*4);
 for(let i=0;i<data.length;i+=4)data.set([30,4,1,0],i);
 const plain=worksiteDeliveryPlan(ready,world,site,town);
 assert.ok(plain.hours>0);
 assert.equal(plain.crossings,0);
 assert.ok(Math.abs(plain.hours-hauling.loadingHours-
  2*distanceM(town.position,site.position,world.radius)/1000/hauling.speedKmH)<1e-6);
 const installRiver=worldbuilderWidth=>{
  const lon=(town.position[0]+site.position[0])/2;
  world.cells.placementSurface={width,height,data,planet:{radiusKm:world.radius},
   riverModel:fromGeoJSON({features:[{geometry:{type:'LineString',coordinates:[[lon,-1],[lon,1]]},
    properties:{discharge:10,worldbuilderWidth}}]})};
 };
 installRiver(1);
 const ford=worksiteDeliveryPlan(ready,world,site,town);
 assert.equal(ford.crossings,1);
 assert.ok(ford.hours>plain.hours);
 assert.equal(worksiteDeliveryPlan({...ready,day:1},world,{...site,position:[...site.position]},town),ford);
 installRiver(4);
 const draft={type:'place-entity',definitionId:'food-gathering',position:at,
  region:{type:'circle',radiusM:130},resourceTargets:['blueberries']};
 const preview=inspectPlacement(state,draft,world);
 assert.deepEqual(preview.errors,[]);
 assert.equal(preview.deliveryPlan.kind,'no-land-trail');
 assert.match(preview.warnings.join(' '),/Harvest will stay/);
 assert.equal(inspectPlacement(state,draft,world,{geometryOnly:true}).deliveryPlan,undefined);
 assert.equal(worksiteDeliveryPlan(ready,world,site,town).kind,'no-land-trail');
 const isolated=advanceCampaign(ready,1,world);
 assert.equal(isolated.worksiteActivity[site.id].delivery,'no-land-trail');
 assert.ok(isolated.inventories[inventoryId(site.id)].goods['blueberries-crop']>0);
 assert.deepEqual(isolated.worksiteActivity[site.id].delivered,{});
 assert.throws(()=>command(isolated,{type:'haul-worksite-goods',id:site.id},world),/No usable land trail/);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(isolated)),world),isolated);
 const field=inventoryId(site.id),good='blueberries-crop',amount=isolated.inventories[field].goods[good];
 const abandon={type:'abandon-worksite',id:site.id};
 assert.throws(()=>command(isolated,{type:'remove-entity',id:site.id},world),/Empty the inventory/);
 assert.throws(()=>command(isolated,{...abandon,id:town.id},world),/owned worksite/);
 assert.throws(()=>command(ready,abandon,world),/No stranded stock remains/);
 const held=command(isolated,{type:'reserve-goods',inventoryId:field,resourceId:good,amount:.001,
  requester:{type:'project',id:'test'},purpose:'Hold field stock'},world);
 assert.throws(()=>command(held,abandon,world),/reservations/);
 installRiver(1);
 assert.throws(()=>command(isolated,abandon,world),/still haul/);
 installRiver(4);
 const removed=command(isolated,abandon,world);
 assert.equal(removed.facilities.length,0);
 assert.equal(removed.inventories[field],undefined);
 assert.equal(removed.assignments[site.id],undefined);
 assert.equal(removed.worksiteActivity[site.id],undefined);
 assert.deepEqual(removed.inventories[inventoryId(town.id)],isolated.inventories[inventoryId(town.id)]);
 assert.equal(removed.events.at(-1).type,'abandon-worksite');
 assert.equal(removed.transactions.findLast(row=>row.resourceId===good).amount,amount);
 assert.equal(removed.transactions.at(-1).reason,'loss');
 assert.equal(totals(removed,'blueberries-seed','loss'),isolated.inventories[field].goods['blueberries-seed']);
 assert.equal(totals(removed,good,'loss'),amount);
 assert.equal(isolated.inventories[field].goods[good],amount);
 assert.throws(()=>command(removed,abandon,world),/owned worksite/);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(removed)),world),removed);
});

test('hunt recipes use mass-dependent catch rates and bound large game’s gross advantage',()=>{
 const hunts=extractionRecipes.get('hunting'),rabbits=hunts.get('rabbits'),deer=hunts.get('deer'),bison=hunts.get('bison');
 assert.ok(rabbits.rate>deer.rate&&deer.rate>bison.rate);
 const gross=recipe=>recipe.rate*Object.entries(recipe.outputs)
  .reduce((total,[id,kg])=>total+kg*(registry.definitions.get(id).components.food?.hunger??0),0);
 assert.ok(gross(bison)>gross(rabbits)&&gross(bison)<=gross(rabbits)*3);
});

test('a proposed crew predicts rations delivered against demand, with lower yield on a longer trail',()=>{
 const {world,state,add,town}=fixture({densities:{apples:30000}});
 const setup=distance=>add(state,'food-gathering',['apples'],
  {at:destination(town.position,distance,0,world.radius),workers:0,region:600});
 const near=setup(300),far=setup(1600),site=near.facilities[0];
 const preview=worksiteFoodForecast(near,world,site,6);
 assert.equal(preview.demand,120);
 assert.equal(preview.actual,null);
 assert.equal(worksiteFoodForecast(near,world,site,0).reason,'no-crew');
 assert.ok(preview.expected>0);
 assert.ok(worksiteFoodForecast(near,world,site,4).expected<preview.expected);
 assert.ok(worksiteFoodForecast(far,world,far.facilities[0],6).expected<preview.expected);
 const staffed=command(near,{type:'assign-workers',holderId:site.id,workers:6},world);
 const played=advanceCampaign(staffed,18,world);
 const live=worksiteFoodForecast(played,world,played.facilities[0]);
 assert.equal(live.readings,14);
 assert.ok(live.actual>0);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(played)),world),played);
});

test('older saves retain previous recovery already accrued for wildlife and freshwater',()=>{
 const {world,state,town}=fixture();
 const key=stockKey(town.position[0],town.position[1],world.radius);
 const prior={...advanceCampaign(state,20,world),version:13,
  stocks:{[key]:{rabbits:.4,trout:.3}},stockRecovery:{[key]:{rabbits:10,trout:10}}};
 const renewed=restore(prior,world);
 assert.equal(renewed.stocks[key].rabbits,recoveredFraction('rabbits',.4,10,20,720));
 assert.equal(renewed.stocks[key].trout,recoveredFraction('trout',.3,10,20,40));
 assert.deepEqual(renewed.stockRecovery[key],{rabbits:20,trout:20});
});

test('food projection follows a slow hunt through harvest and delivery without writing campaign stock',()=>{
 const {world,state,add}=fixture({densities:{bison:1200}});
 const ready=add(state,'hunting',['bison'],{workers:3,region:1100});
 const site=ready.facilities[0],snapshot=JSON.stringify(ready);
 const estimate=worksiteFoodForecast(ready,world,site);
 assert.equal(JSON.stringify(ready),snapshot);
 assert.ok(estimate.firstCatchDays>14);
 assert.ok(estimate.firstDeliveryDays>=estimate.firstCatchDays);
 assert.ok(estimate.settled>0);
 assert.ok(estimate.firstDeliveryDays-1>estimate.pantryDays);
 assert.equal(estimate.shortfallBeforeDelivery,true);
 let played=ready,firstCatch=null,firstDelivery=null;
 for(let i=1;i<=estimate.firstDeliveryDays;i++){
  played=advanceCampaign(played,1,world);
  const activity=played.worksiteActivity[site.id];
  if(activity.output['bison-meat'])firstCatch??=i;
  if(activity.delivered['bison-meat'])firstDelivery??=i;
 }
 assert.equal(firstCatch,estimate.firstCatchDays);
 assert.equal(firstDelivery,estimate.firstDeliveryDays);
 const delivery=worksiteFoodForecast(played,world,played.facilities[0]).lastDelivery;
 assert.equal(delivery.day,firstDelivery);
 assert.ok(delivery.rations>0);
 const saved=restore(JSON.parse(JSON.stringify(played)),world);
 assert.deepEqual(worksiteFoodForecast(saved,world,saved.facilities[0]).lastDelivery,delivery);
 const afterHaul=advanceCampaign(saved,3,world);
 const latest=worksiteFoodForecast(afterHaul,world,afterHaul.facilities[0]).lastDelivery;
 const waiting=advanceCampaign(afterHaul,17,world);
 const report=worksiteFoodForecast(waiting,world,waiting.facilities[0]);
 // Past the rolling average, the most recent positive delivery is not lost.
 assert.equal(report.actual,0);
 assert.deepEqual(report.lastDelivery,latest);
});


test('interactive food forecasts yield, then show the same figures as the benchmark',async()=>{
 const {world,state,add}=fixture({densities:{apples:6000}});
 // A distinct site object ensures the sliced path has to do the replay.
 const first=add(state,'food-gathering',['apples'],{workers:6,region:400});
 const site=first.facilities[0];
 let report;
 await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Interactive forecast did not settle')),5000);
  const read=()=>{
   report=worksiteFoodForecast(first,world,site,6,{onUpdate:read,compareStaffing:false});
   if(!report.timingPending&&!report.settledPending){clearTimeout(timeout);resolve();}
  };
  read();
  assert.equal(report.timingPending,true);
  assert.equal(report.settledPending,true);
  assert.ok(report.expected>0,'the light current estimate is available immediately');
 });
 const expected=worksiteFoodForecast(first,world,{...site},6,{compareStaffing:false});
 assert.equal(report.settled,expected.settled);
 assert.equal(report.firstDeliveryDays,expected.firstDeliveryDays);
});

test('the crew preview flags diminishing returns on a slow-recovering ground',()=>{
 const {world,state,add}=fixture({densities:{bison:5}});
 const ready=add(state,'hunting',['bison'],{workers:8,region:600});
 const report=worksiteFoodForecast(ready,world,ready.facilities[0]);
 assert.ok(report.settled>0);
 assert.deepEqual(report.diminishingReturns,{workers:10,settled:report.settled});
});


test('settled food forecasts refresh when research improves a worksite',()=>{
 const options={densities:{apples:30000}},first=fixture(options),fresh=fixture(options);
 const {world,state,add,town,run}=first;
 const placed=add(state,'food-gathering',['apples'],{
  at:destination(town.position,300,0,world.radius),workers:0,region:600});
 const site=placed.facilities[0],previewOptions={compareStaffing:false};
 const before=worksiteFoodForecast(placed,world,site,6,previewOptions);
 const learning=run(placed,{type:'start-research',id:'seasonal-rounds',workers:8});
 const researched=advanceCampaign(withRemainingResearch(learning,'seasonal-rounds',8),1,world);
 assert.ok(researched.nations[0].knowledge.includes('seasonal-rounds'));
 const after=worksiteFoodForecast(researched,world,site,6,previewOptions);
 const cold=worksiteFoodForecast(researched,fresh.world,site,6,previewOptions);
 assert.ok(after.expected>before.expected);
 assert.ok(after.settled>before.settled);
 assert.equal(after.settled,cold.settled);
});

for(const region of [180,800])test('Age of Tools from founding to return · radius '+region,()=>{
 const {state,world,run,add,town,position}=fixture({densities:{oak:9000,limestone:60000}});
 const store=inventoryId(town.id),good='hafted-stone-axe';
 let s=state;
 const act=(type,data)=>s=run(s,{type,...data});
 const tick=days=>s=advanceCampaign(s,days,world);
 const stock=()=>s.inventories[store].goods;
 const free=()=>availableQuantity(s.inventories[store],good);
 const staff=(holderId,workers)=>act('assign-workers',{holderId,workers});
 const build=()=>act('place-entity',{definitionId:'toolmaker',position:destination(town.position,110,0,world.radius)});
 assert.throws(build);
 assert.equal(stock().tools,20);
 for(const [id,days] of [['wedges',55],['axes',66]]){
  act('start-research',{id,workers:8});
  tick(days);
  assert.ok(s.nations[0].knowledge.includes(id));
 }
 assert.equal(free(),0);
 assert.equal(productivity(s.nations[0],'wood-gathering'),1);
 for(const resourceId of ['pine-logs','pine-billets','stone'])act('withdraw-goods',{inventoryId:store,resourceId,amount:stock()[resourceId]});
 s=add(s,'wood-gathering',['oak'],{workers:6,region});
 s=add(s,'stone-gathering',['limestone'],{region:400});
 const [site,quarry]=s.facilities;
 const equip=(units,id=site.id)=>act('set-equipment',{id,good,units});
 assert.throws(()=>equip(1));
 assert.equal(equipmentFactor(s,site,6),1);
 tick(12);
 assert.ok(stock()['oak-logs']>=5&&stock()['limestone-raw']>=.066,JSON.stringify(stock()));
 staff(quarry.id,0);
 act('place-entity',{definitionId:'woodworking-shelter',position:destination(town.position,120,180,world.radius)});
 const shelter=s.facilities.at(-1).id;
 act('queue-construction',{id:shelter});
 staff(shelter,2);
 tick(2);
 act('set-facility-recipe',{id:shelter,recipeId:'split-oak'});
 tick(1);
 assert.ok(stock()['oak-billets']>=4);
 assert.equal(stock().wood,undefined);
 staff(shelter,0);
 build();
 const id=s.facilities.at(-1).id;
 act('queue-construction',{id});
 staff(id,2);
 tick(1);
 act('set-facility-recipe',{id,recipeId:'haft-limestone-raw'});
 tick(6);
 assert.equal(free(),2);
 equip(2);
 assert.equal(free(),0);
 assert.equal(equipmentFactor(s,site,6),1.06);
 assert.throws(()=>act('withdraw-goods',{inventoryId:store,resourceId:good,amount:1}));
 s=restore(JSON.parse(JSON.stringify(s)),world);
 const corrupt=structuredClone(s);
 corrupt.equipment[site.id].push(corrupt.equipment[site.id][0]);
 assert.throws(()=>restore(corrupt,world));
 assert.throws(()=>act('cancel-reservation',{...s.equipment[site.id][0],requester:{type:'project',id:'equipment:'+site.id}}));
 s=add(s,'wood-gathering',['oak'],{workers:3,at:destination(position,150,0,world.radius)});
 const other=s.facilities.at(-1);
 assert.throws(()=>equip(1,other.id));
 const remote={...town,id:'remote'};
 const inventory={...makeInventory(remote,'settlement'),goods:{[good]:10}};
 assert.throws(()=>run({...s,settlements:[town,remote],inventories:{...s.inventories,[inventory.id]:inventory}},
  {type:'set-equipment',id:other.id,good,units:1}));
 staff(other.id,0);
 for(let i=0;i<20&&stock()[good]<6;i++)tick(1);
 act('withdraw-goods',{inventoryId:store,resourceId:'oak-logs',amount:stock()['oak-logs']});
 staff(id,0);
 let gain=false;
 for(const units of [0,2,6]){
  equip(units);
  assert.equal(equipmentFactor(s,site,6),1+.18*units/6);
  for(let i=0;i<5;i++){
   const {baseline,expected}=shiftForecast(s,world,site,logGoods);
   if(!units)assert.equal(expected,baseline);
   if(expected>baseline)gain=true;
   tick(1);
   assert.equal(s.worksiteActivity[site.id].output['oak-logs']??0,expected);
  }
 }
 // The larger area saturates field capacity even without equipment.
 assert.equal(gain,region===180);
 s={...s,inventories:{...s.inventories,[store]:{...s.inventories[store],capacity:{massKg:1}}}};
 staff(site.id,2);
 assert.equal(free(),4);
 assert.equal(shiftForecast(s,world,site,logGoods).expected,0);
 equip(0);
 assert.equal(free(),6);
 staff(other.id,3);
 equip(3,other.id);
 act('remove-entity',{id:other.id});
 assert.equal(free(),6);
 assert.equal(stock().tools,20);
});

test('equipment definitions require an existing producer, grant and compatible harvest',()=>{
 const rule=equipmentBySite.get('wood-gathering').get('hafted-stone-axe');
 for(const invalid of [{good:'tools'},{outputGoods:['stone']},{site:'toolmaker'},{capability:'missing'},
  {workersPerUnit:0},{workersPerUnit:.5},{bonus:Infinity}]){
  assert.throws(()=>equipmentIndex([{...rule,...invalid}]),/Invalid equipment/);
 }
 assert.throws(()=>equipmentIndex([rule,rule]),/Duplicate equipment/);
});

test('crew forecast only names field and town storage with evidence on the local draft',()=>{
 const {state,world,add,town}=fixture({densities:{oak:9000}});
 const full=add(state,'wood-gathering',['oak'],{workers:8,region:800});
 const site=full.facilities[0],store=inventoryId(town.id);
 const moreRoom={...full,inventories:{...full.inventories,
  [store]:{...full.inventories[store],capacity:{massKg:null,volumeM3:null}}}};
 const first=shiftForecast(moreRoom,world,site,logGoods);
 assert.equal(first.diagnostic.kind,'field-storage');
 assert.equal(first.expected,advanceCampaign(moreRoom,1,world).worksiteActivity[site.id].output['oak-logs']);
 const packed={...full,inventories:{...full.inventories,
  [store]:{...full.inventories[store],capacity:{massKg:0}}}};
 const second=shiftForecast(packed,world,site,logGoods);
 assert.equal(second.diagnostic.kind,'town-storage');
 assert.equal(second.diagnostic.good,'oak-logs');
 assert.equal(second.expected,advanceCampaign(packed,1,world).worksiteActivity[site.id].output['oak-logs']);
 assert.deepEqual(packed.stocks,{},'Preview did not consume real stock');
});

test('a tied forecast does not blame hauling or storage without a planner constraint',()=>{
 const {state,world,add}=fixture({densities:{oak:9000}});
 const ready=add(state,'wood-gathering',['oak'],{workers:3,region:100});
 const site=ready.facilities[0],forecast=shiftForecast(ready,world,site,logGoods);
 assert.equal(forecast.baseline,forecast.expected);
 assert.equal(forecast.diagnostic,null);
 assert.equal(forecast.partial,null);
});

test('haul-constrained forecast preserves a measured gain in progress when completed lots tie',()=>{
 const {state,world,add,town,run}=fixture({densities:{oak:9000}});
 const unlocked={...state,nations:[{...state.nations[0],knowledge:[...state.nations[0].knowledge,'axes']}]};
 const ready=add(unlocked,'wood-gathering',['oak'],{workers:6,region:180,
  at:destination(town.position,3000,90,world.radius)});
 const site=ready.facilities[0],good='hafted-stone-axe';
 const stocked=run(ready,{type:'deposit-goods',inventoryId:inventoryId(town.id),resourceId:good,amount:2});
 const equipped=run(stocked,{type:'set-equipment',id:site.id,good,units:2});
 const forecast=shiftForecast(equipped,world,site,logGoods);
 assert.equal(forecast.baseline,forecast.expected);
 assert.ok(forecast.expected>0);
 assert.equal(forecast.diagnostic.kind,'hauling');
 assert.ok(forecast.diagnostic.tripHours>2);
 assert.equal(forecast.partial.resourceId,'oak');
 assert.ok(forecast.partial.expected>forecast.partial.baseline);
 const day=advanceCampaign(equipped,1,world).worksiteActivity[site.id];
 assert.equal(day.output['oak-logs'],forecast.expected);
 assert.ok(Math.abs(day.progress.oak-forecast.partial.expected)<1e-9);
});

test('a wild collection target overrides the incidental cap without inventing goods',()=>{
 const {state,world,town,run,add}=fixture({densities:{apples:12000}});
 const resourceId='apples-seed',keep=extractionRecipes.get('food-gathering').get('apples').incidental[resourceId];
 let s=add(state,'food-gathering',['apples'],{workers:8,region:500});
 s=run(s,{type:'deposit-goods',inventoryId:inventoryId(town.id),resourceId,amount:keep});
 s=run(s,{type:'set-economic-plan',townId:town.id,resourceId,amount:keep+.01});
 const harvested=advanceCampaign(s,2,world);
 assert.equal(quantityTicks(resourceId,sumGoods(harvested,resourceId)),quantityTicks(resourceId,keep+.01));
 assert.equal(totals(harvested,resourceId,'production'),keep+.01);
});

test('Council frees only space needed by blocked food, never reserved or targeted stock',()=>{
 const {state,world,town,run,add}=fixture({densities:{apples:12000}});
 const resourceId='apples-seed',capital=inventoryId(town.id);
 let s=add(state,'food-gathering',['apples'],{workers:8,region:500});
 const site=s.facilities.at(-1);
 s=run(s,{type:'deposit-goods',inventoryId:capital,resourceId,amount:100});
 s=run(s,{type:'reserve-goods',inventoryId:capital,resourceId,amount:5,purpose:'Seed trial',requester:{type:'project',id:'trial'}});
 s=run(s,{type:'deposit-goods',inventoryId:inventoryId(site.id),resourceId:'apples-crop',amount:4.025});
 const manage=s=>manageSurplus(s,s.settlements[0],command,world,true);
 assert.equal(manage(s),s);
 s={...s,worksiteActivity:{[site.id]:{delivery:'blocked'}}};
 assert.equal(manage(s),s,'other stores can still take the load');
 const inv=s.inventories[capital],{massKg}=inventoryUsage(inv);
 s={...s,inventories:{...s.inventories,[capital]:{...inv,capacity:{massKg}}}};
 const relieved=manage(s);
 assert.equal(totals(relieved,resourceId,'loss'),4.025);
 assert.equal(availableQuantity(relieved.inventories[capital],resourceId),90.975);
 assert.match(relieved.events.at(-1).text,/blocked apples crop/);
 assert.equal(manage(relieved),relieved);
 s=run(s,{type:'set-economic-plan',townId:town.id,resourceId,amount:94.75});
 const limited=manage(s);
 assert.equal(totals(limited,resourceId,'loss'),.25);
 assert.equal(availableQuantity(limited.inventories[capital],resourceId),94.75);
 assert.equal(manage(limited),limited);
});

test('queued tanning protects all eligible hide inputs during congestion and export respects its floor',()=>{
 const {state,world,town,run,add}=fixture({densities:{apples:12000}});
 const resourceId='deer-hide',capital=inventoryId(town.id);
 let s=add(state,'food-gathering',['apples'],{workers:8,region:500});
 const site=s.facilities.at(-1);
 s=run(s,{type:'deposit-goods',inventoryId:capital,resourceId,amount:60});
 s=run(s,{type:'deposit-goods',inventoryId:inventoryId(site.id),resourceId:'apples-crop',amount:50});
 const inv=s.inventories[capital],{massKg}=inventoryUsage(inv);
 s={...s,worksiteActivity:{[site.id]:{delivery:'blocked'}},inventories:{...s.inventories,[capital]:{...inv,capacity:{massKg}}}};
 assert.ok(tradeableStock(s,world,town,resourceId)>0);
 const queued={...s,facilities:[...s.facilities,{id:'tanner',settlementId:town.id,ownerId:town.ownerId,definitionId:'drying-shed',
  lifecycle:'established',position:town.position,orders:[{recipeId:'tan-hides',mode:'continuous',paused:true,reserves:{[resourceId]:60}}]}]};
 assert.equal(tradeableStock(queued,world,town,resourceId),0);
 const unfloored={...queued,facilities:[site,{...queued.facilities.at(-1),orders:[{recipeId:'tan-hides',reserves:{}}]}]};
 assert.equal(manageSurplus(unfloored,town,command,world,true),unfloored);
 assert.equal(totals(manageSurplus(s,town,command,world,true),resourceId,'loss'),7);
});

test('hunters collect above a tanning reserve and release it when the order finishes',()=>{
 const {state,world,run,add,town}=fixture({densities:{deer:14}});
 let ready=add(state,'hunting',['deer'],{workers:3,region:900});
 const resourceId='deer-hide',reserve=10;
 ready=run(ready,{type:'deposit-goods',inventoryId:inventoryId(town.id),resourceId,amount:reserve});
 const queued=produced=>({...ready,facilities:[...ready.facilities,{id:'tanner',settlementId:town.id,ownerId:town.ownerId,
  definitionId:'drying-shed',lifecycle:'established',position:town.position,orders:[{recipeId:'tan-hides',
   mode:'quantity',target:3,produced,paused:false,reserves:{[resourceId]:reserve}}]}]});
 assert.equal(tradeableStock(queued(0),world,town,resourceId),0);
 assert.ok(tradeableStock(queued(3),world,town,resourceId)>0);
 assert.ok(sumGoods(advanceCampaign(queued(0),28,world),resourceId)>reserve);
 assert.equal(sumGoods(advanceCampaign(queued(3),28,world),resourceId),reserve);
});
