import {splitResourceRules} from '../src/resource-rules.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {extractionRecipes,recoveryDays} from '../src/definitions/extraction.js';
import {catalogueEntries,catalogueKey} from '../src/game-ui/catalogue.js';
import {resolveItemIcon} from '../src/game-ui/content-icons.js';
import {registry} from '../src/resources/registry.js';
import {recoveredFraction,stockKey,stockResolution,stockTile} from '../src/resources/stocks.js';
import {economicSeries} from '../src/simulation/economic-history.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {quantityTicks} from '../src/simulation/quantity.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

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
 assert.equal(extractionRecipes.has('farm')||extractionRecipes.has('quarry'),false);
});

test('harvesting consumes only deposited lots across overlapping crews and campaign resolutions',()=>{
 for(const [resolution,radius] of [[100,1180],[160,10800]]){
  const {world,state,add}=fixture({densities:{blueberries:30},resolution,radius});
  let ready=add(state,'food-gathering',['blueberries']);
  ready=add(ready,'food-gathering',['blueberries']);
  const forward=advanceCampaign(ready,1,world);
  const reverse=advanceCampaign({...ready,facilities:ready.facilities.toReversed()},1,world);
  assert.deepEqual(forward.stocks,reverse.stocks);
  assert.deepEqual(forward.worksiteActivity,reverse.worksiteActivity);
  const removed=Object.entries(forward.stocks).reduce((sum,[id,values])=>{
   assert.equal(stockResolution(id),resolution);
   return sum+stockTile(id,radius).areaKm2*30*(1-values.blueberries);
  },0);
  const goods=sumGoods(forward,'blueberries-crop');
  assert.ok(goods>0);
  assert.ok(Math.abs(removed-goods)<1e-8);
  assert.ok(goods<=Math.PI*.13**2*30*1.5,'overlapping footprint shares available stock');
  assert.equal(totals(forward,'blueberries-crop','production'),goods);
  assert.equal(totals(forward,'blueberries-crop','consumption'),0);
  assert.equal(totals(forward,'blueberries-crop','distributed-in'),goods);
  assert.deepEqual(restore(JSON.parse(JSON.stringify(forward)),world),forward);
  const paused=restore(JSON.parse(JSON.stringify(forward)),world);
  assert.deepEqual(advanceCampaign(paused,3,world),advanceCampaign(forward,3,world));
 }
});

test('staffing, technology and absence block production and multiple targets divide labour',()=>{
 const {world,state,add}=fixture({densities:{blueberries:12000,apples:12000,limestone:30000}});
 const ready=add(state,'food-gathering',['blueberries'],{workers:2,region:500});
 let result=advanceCampaign(ready,1,world);
 assert.equal(result.worksiteActivity[ready.facilities[0].id].status,'staffing');
 assert.deepEqual(result.stocks,{});
 const locked={...ready,nations:[{...ready.nations[0],knowledge:[]}]};
 const fullCrew={...locked,assignments:{[ready.facilities[0].id]:{settlementId:state.settlements[0].id,workers:8}}};
 result=advanceCampaign(fullCrew,1,world);
 assert.equal(result.worksiteActivity[ready.facilities[0].id].status,'knowledge');
 const farm=add(state,'farm',['apples']);
 assert.equal(advanceCampaign(farm,1,world).worksiteActivity[farm.facilities[0].id].status,'locked');
 const quarry=add(state,'quarry',['limestone']);
 assert.equal(advanceCampaign(quarry,1,world).worksiteActivity[quarry.facilities[0].id].status,'locked');
 const absent=add(state,'food-gathering',['grapes']);
 assert.equal(advanceCampaign(absent,1,world).worksiteActivity[absent.facilities[0].id].status,'depleted');
 const single=advanceCampaign(add(state,'food-gathering',['apples'],{region:500}),1,world);
 const mixed=advanceCampaign(add(state,'food-gathering',['apples','blueberries'],{region:500}),1,world);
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
 assert.equal(sumGoods(later,'deer-hide')*40.5,sumGoods(later,'deer-meat'));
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

test('renewal is sparse, time-aware and specific to ecosystems',()=>{
 const {world,state,add}=fixture({densities:{blueberries:3000,limestone:60000}});
 const ready=add(add(state,'food-gathering',['blueberries'],{region:400}),'stone-gathering',['limestone'],{region:400});
 const next=advanceCampaign(ready,1,world);
 const plants=Object.entries(next.stocks).find(([,stock])=>stock.blueberries!==undefined);
 const stone=Object.entries(next.stocks).find(([,stock])=>stock.limestone!==undefined);
 assert.ok(plants&&stone);
 assert.equal(next.stockRecovery[plants[0]].blueberries,1);
 assert.equal(next.stockRecovery[stone[0]]?.limestone,undefined);
 assert.equal(recoveredFraction('limestone',.2,1,500),.2);
 const rates=['blueberries','trout','deer','oak'].map(id=>recoveredFraction(id,.2,1,401));
 assert.ok(rates.every((rate,i)=>!i||rate<rates[i-1]));
 assert.ok(recoveryDays.get('oak')>recoveryDays.get('blueberries'));
 const idle=advanceCampaign({...next,assignments:{}},120,world);
 assert.equal(idle.stocks,next.stocks);
 assert.equal(idle.stockRecovery,next.stockRecovery);
 assert.deepEqual(restore({...next,version:5,stockRecovery:undefined,worksiteActivity:undefined},world).economicHistory,next.economicHistory);
});

test('Catalogue is registry-driven and supports missing icons and related definitions',()=>{
 const entries=catalogueEntries();
 assert.ok(entries.has(catalogueKey('blueberries-crop')));
 assert.ok(entries.has('knowledge/gathering'));
 assert.ok(entries.has('recipe/food-gathering-blueberries'));
 assert.ok(entries.get('recipe/food-gathering-blueberries').active);
 assert.ok(entries.has('place/road'));
 assert.match(resolveItemIcon(registry.definitions.get('oak-logs')).src,/oak_logs\.png$/);
 assert.match(resolveItemIcon(registry.definitions.get('pine-logs')).src,/wood_scrap\.png$/);
 assert.deepEqual(resolveItemIcon({id:'missing',group:'Food'}),{src:null,glyph:'◉'});
});

test('tiny streams can sustain freshwater harvest without exposing land or marine resources',async()=>{
 const {world,state,add,town}=fixture();
 const {ResourceQuery}=await import('../src/resources/query.js');
 const {geoPoint,makeRiver}=await import('../src/river-model.js');
 const [lon,lat]=destination(town.position,300,Math.PI/2,world.radius);
 const river=makeRiver('creek',[geoPoint(lon,lat-.04),geoPoint(lon,lat+.04)],{discharge:40,widthScale:.17});
 const surface={name:'creek fixture',planet:{radiusKm:world.radius,seed:'fish'},width:1,height:1,
  data:Uint8Array.of(25,5,1,0),temperature:Uint8Array.of(87),riverModel:[river]};
 world.cells.placementSurface=surface;
 const rules=splitResourceRules();
 Object.assign(rules.ecosystem,{guarantee:true,isolation:0,species:{trout:1}});
 const query=new ResourceQuery(surface,{rules});
 world.geography.resources=current=>{query.setStocks(current.stocks,current.stockRecovery,current.day);return query;};
 const fishing=add(state,'fishing',['trout','cod'],{at:[lon,lat],region:300});
 assert.ok(query.point({lon,lat}).some(row=>row.id==='trout'&&row.habitat==='river'&&row.density>0));
 const after=advanceCampaign(fishing,5,world);
 assert.ok(sumGoods(after,'trout-catch')>0);
 assert.equal(sumGoods(after,'cod-catch'),0);
 assert.ok(Object.values(after.stocks).every(tile=>Object.keys(tile).every(id=>id==='trout')));
});

test('portable campaigns preserve production, renewal, reservations and pre-extraction history',async()=>{
 const {defaultEdits,newProject,sourceFoundation}=await import('../src/projects/project-schema.js');
 const {exportArchive,importArchive}=await import('../src/projects/project-archive.js');
 const {world,state,add,town,run}=fixture({densities:{blueberries:8000,deer:14}});
 const staffed=add(add(state,'food-gathering',['blueberries'],{region:420}),'hunting',['deer'],{workers:3,region:800});
 const held=run(staffed,{type:'reserve-goods',inventoryId:inventoryId(town.id),resourceId:'food',amount:45,
  purpose:'Winter provisions',requester:{type:'project',id:'winter'}});
 const populated=advanceCampaign(held,3,world);
 assert.ok(Object.keys(populated.stockRecovery).length>0);
 assert.ok(Object.keys(populated.worksiteActivity).length>0);
 const surface={name:'Archive fixture',source:'FMG full JSON',width:4,height:1,cells:2,rivers:0,notes:[]};
 const file=new File(['{}'],'source.json');
 const foundation=sourceFoundation([file],surface),project=newProject({surface,foundation});
 for(const simulation of [populated,{...held,version:5,worksiteActivity:undefined,stockRecovery:undefined}]){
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
