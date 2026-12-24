import test from 'node:test';
import assert from 'node:assert/strict';
import {extractionRecipes} from '../src/definitions/extraction.js';
import {landRecord} from '../scripts/benchmark-food-labour.mjs';
import {newStockModel,recoveredFraction,stockFraction,stockKey,stockResolutionFor,stockTile} from '../src/resources/stocks.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {shiftForecast,worksiteTransitProgress} from '../src/simulation/extraction.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {registry} from '../src/resources/registry.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

function game({densities={oak:5500},model=newStockModel}={}){
 const features=[0,1,2].map(id=>{
  const west=id*.2,east=(id+1)*.2;
  return {properties:{id,type:'land',neighbors:[id-1,id+1].filter(i=>i>=0&&i<3)},geometry:{type:'Polygon',
   coordinates:[[[west,0],[east,0],[east,.2],[west,.2],[west,0]]]}};
 });
 const radius=1180,world=foundation(buildCellData({features}),radius);
 const resolution=250;
 const resources={radius,point({lon,lat},{ids}){
  return [...ids].flatMap(id=>densities[id]?[{id,density:densities[id],habitat:'land',stockKey:stockKey(lon,lat,radius,resolution)}]:[]);
 }};
 world.geography={resources:()=>resources,hasDeposit:id=>Boolean(densities[id])};
 const run=(state,input)=>command(state,input,world);
 const init=run(null,{type:'initialize',id:'shared-pools',seed:53,stockResolutionM:resolution,stockModel:model});
 const founded=run({...init,rules:{...init.rules,maxCells:1}},{type:'found',cell:0,nation:'West',capital:'Haven',color:'#79ac91',rivals:1});
 assert.equal(founded.nations.length,2);
 // Use the day after the rival planning slot so the test controls both crews.
 const state={...founded,day:1};
 const pool=stockKey(.3,.1,radius,1000),tile=stockTile(pool,radius),position=[tile.lon,tile.lat];
 assert.deepEqual(Object.keys(state.owners),['0','2']);
 function add(current,definitionId,resourceId,{town=state.settlements[0],at=position,metres=400,workers=8}={}){
  const next=run(current,{type:'place-entity',definitionId,position:at,resourceTargets:[resourceId],
   region:{type:'circle',radiusM:metres},ownerId:town.ownerId,settlementId:town.id,associationMode:'manual'});
  return run(next,{type:'assign-workers',holderId:next.facilities.at(-1).id,ownerId:town.ownerId,workers});
 }
 const day=(state,days=1)=>advanceCampaign(state,days,world,{rivalPlanningInterval:1000});
 return {world,state,run,day,add,position,pool,tile};
}

test('overlapping player and rival timber crews share one reserve, and forecast through the daily planner',()=>{
 const {world,state,day,add,pool,tile}=game();
 const player=add(state,'wood-gathering','oak');
 const rival=add(state,'wood-gathering','oak',{town:state.settlements[1]});
 for(const only of [player,rival]){
  const site=only.facilities[0],before=JSON.stringify(only);
  const forecast=shiftForecast(only,world,site,'oak-logs');
  assert.equal(JSON.stringify(only),before);
  assert.ok(forecast.expected>0);
  assert.equal(day(only).worksiteActivity[site.id].output['oak-logs'],forecast.expected);
 }
 const both=add(player,'wood-gathering','oak',{town:state.settlements[1]});
 const after=day(both);
 assert.deepEqual(Object.keys(after.stocks),[pool]);
 assert.deepEqual(after.stockRecovery,{[pool]:{oak:after.day}});
 const lot=extractionRecipes.get('wood-gathering').get('oak').lot;
 let logs=0;
 for(const site of both.facilities){
  const activity=after.worksiteActivity[site.id];
  assert.ok(activity.output['oak-logs']>0);
  assert.ok(activity.hoursUsed<=both.assignments[site.id].workers*8);
  const field=after.inventories[inventoryId(site.id)].goods['oak-logs']??0;
  assert.equal(activity.output['oak-logs'],field+(activity.delivered['oak-logs']??0));
  logs+=activity.output['oak-logs'];
 }
 assert.ok(Math.abs(tile.areaKm2*5500*(1-after.stocks[pool].oak)-logs*lot)<1e-9);
 const reopened=restore(JSON.parse(JSON.stringify(after)),world);
 assert.deepEqual(reopened,after);
 assert.deepEqual(day(reopened,5),day(after,5));
});

test('pool recovery is dated, and a depleted pool does not grant access to its neighbour',()=>{
 const {world,state,run,day,add,position,pool}=game();
 const [lon,lat]=position;
 const used=day(add(state,'wood-gathering','oak'));
 assert.ok(used.stocks[pool].oak<1);
 const fraction=recoveredFraction('oak',used.stocks[pool].oak,used.stockRecovery[pool].oak,used.day+100,undefined,true);
 assert.ok(fraction>used.stocks[pool].oak&&fraction<1);
 let blocked=run(state,{type:'set-resource-stock',lon,lat,id:'oak',fraction:0});
 blocked=add(blocked,'wood-gathering','oak');
 const empty=day(blocked);
 assert.equal(empty.stocks[pool].oak,0);
 assert.equal(empty.worksiteActivity[empty.facilities[0].id].status,'depleted');
 const moved=destination(position,1100,Math.PI/2,world.radius);
 const expanded=day(add(blocked,'wood-gathering','oak',{at:moved}));
 const neighbour=stockKey(...moved,world.radius,1000);
 assert.notEqual(neighbour,pool);
 assert.ok(expanded.stocks[neighbour].oak<1);
 assert.equal(expanded.stocks[pool].oak,0);
});

test('a timber load stays in the field until its saved haul completes',()=>{
 const {world,state,run,day,add,position}=game({densities:{}});
 let ready=add(state,'wood-gathering','oak',{workers:1});
 const site=ready.facilities[0],field=inventoryId(site.id),town=inventoryId(site.settlementId);
 ready=run(ready,{type:'deposit-goods',inventoryId:field,resourceId:'oak-logs',amount:1});
 const before=ready.inventories[town].goods['oak-logs']??0;
 const travelling=day(ready),transit=worksiteTransitProgress(travelling,site);
 assert.ok(transit?.progress>0);
 assert.equal(travelling.inventories[field].goods['oak-logs'],1);
 assert.equal(travelling.inventories[town].goods['oak-logs']??0,before);
 const reopened=restore(JSON.parse(JSON.stringify(travelling)),world);
 const arrival=day(reopened,transit.days);
 assert.deepEqual(arrival,day(travelling,transit.days));
 assert.equal(arrival.inventories[field].goods['oak-logs'],undefined);
 assert.equal(arrival.inventories[town].goods['oak-logs'],before+1);
});

test('stock resolution validation prevents parallel fine and pooled balances for a timber reserve',()=>{
 const {world,state,run,position,pool}=game();
 const [lon,lat]=position;
 const pooled=run(state,{type:'set-resource-stock',lon,lat,id:'oak',fraction:.25});
 assert.equal(pooled.stocks[pool].oak,.25);
 const fineKey=stockKey(lon,lat,world.radius,state.stockResolutionM);
 assert.throws(()=>restore({...pooled,stocks:{...pooled.stocks,[fineKey]:{oak:.5}}},world),/Invalid campaign/);
 assert.throws(()=>restore({...pooled,stockModel:undefined},world),/Invalid campaign/);
 const legacy=restore({...state,version:21,stocks:{[fineKey]:{oak:0}}},world);
 assert.equal(stockResolutionFor('oak',legacy.stockResolutionM,legacy.stockModel),250);
 assert.deepEqual(legacy.stocks,{[fineKey]:{oak:0}});
});

test('generated point and survey quantities read the same timber pool as the stock command',()=>{
 const {world,edits}=landRecord,initial=edits.simulation;
 const query=world.geography.resources(initial),ids=new Set(['oak']);
 let location;
 for(let i=0;i<world.cells.data.ids.length;i++){
  const [lon,lat]=world.cells.data.centers.subarray(i*2,i*2+2);
  const [row]=query.point({lon,lat},{ids});
  if(row?.density>0){location={lon,lat,row};break;}
 }
 assert.ok(location);
 const {lon,lat,row}=location;
 const depleted=command(initial,{type:'set-resource-stock',lon,lat,id:'oak',fraction:.25},world);
 const live=world.geography.resources(depleted);
 const [point]=live.point({lon,lat},{ids});
 const [survey]=live.overArea([{lon,lat,areaKm2:1}],{ids,localStocks:true});
 assert.equal(point.stockKey,row.stockKey);
 assert.equal(live.stockAt({lon,lat},'oak').id,row.stockKey);
 assert.deepEqual(depleted.stocks,{[row.stockKey]:{oak:.25}});
 assert.equal(point.extractableDensity,row.extractableDensity*.25);
 assert.equal(survey.extractable,point.extractableDensity);
});

test('a region spanning two pools uses both, while another species has its own reserve',()=>{
 const {state,add,day,tile,pool,world}=game({densities:{oak:5500,pine:5500}});
 const at=[tile.west+tile.width,tile.lat];
 const next=day(add(state,'wood-gathering','oak',{at}));
 const site=next.facilities[0];
 assert.equal(next.worksiteActivity[site.id].calculation.targets.oak.poolCount,2);
 assert.ok(Object.values(next.stocks).every(row=>row.pine===undefined));
 const east=stockKey(at[0]+tile.width/4,at[1],world.radius,1000);
 assert.notEqual(east,pool);
 assert.ok([pool,east].includes(Object.keys(next.stocks)[0]));
});

test('surface stone cannot harvest buried reserves, even after monthly cleanup and reload',()=>{
 const {world,state,day,add,run,position,pool}=game({densities:{limestone:40000}});
 const rock=registry.definitions.get('limestone');
 const underground=1-rock.components.quantity.fraction;
 const [lon,lat]=position;
 const adjusted=run(state,{type:'set-resource-stock',lon,lat,id:rock.id,fraction:underground});
 const ready=add(adjusted,'stone-gathering',rock.id);
 const played=day(restore(JSON.parse(JSON.stringify(ready)),world),32);
 assert.equal(played.stocks[pool].limestone,underground);
 assert.equal(played.stockRecovery[pool]?.limestone,undefined);
 assert.equal(played.worksiteActivity[played.facilities[0].id].status,'depleted');
 assert.equal(played.worksiteActivity[played.facilities[0].id].output['limestone-raw'],undefined);
});

test('renewable yield debits are separate from the natural stock and recover only with elapsed time',()=>{
 const {state,add,day,pool}=game({densities:{blueberries:15000}});
 const ready=add(state,'food-gathering','blueberries');
 const next=day(ready);
 const yieldKey='yield:blueberries';
 assert.ok(next.worksiteActivity[ready.facilities[0].id].output['blueberries-crop']>0);
 assert.ok(next.stocks[pool][yieldKey]<1);
 assert.equal(next.stocks[pool].blueberries,undefined);
 assert.equal(next.stockRecovery[pool][yieldKey],next.day);
 const later=stockFraction(next.stocks,next.stockRecovery,next.day+20,pool,yieldKey,undefined,true);
 assert.ok(later>next.stocks[pool][yieldKey]&&later<1);
});

test('a shift forecast includes a competing crew that acts first on shared stock',()=>{
 const {world,state,run,day,add,position,tile}=game();
 const [lon,lat]=position;
 let ready=run(state,{type:'set-resource-stock',lon,lat,id:'oak',fraction:.26/(5500*tile.areaKm2)});
 ready=add(add(ready,'wood-gathering','oak'),'wood-gathering','oak',{town:state.settlements[1]});
 ready={...ready,worksiteActivity:Object.fromEntries(ready.facilities.map(site=>[site.id,{progress:{oak:.99999999}}]))};
 const before=JSON.stringify(ready);
 const forecasts=ready.facilities.map(site=>shiftForecast(ready,world,site,'oak-logs').expected);
 assert.deepEqual(forecasts.toSorted(),[0,1]);
 assert.equal(JSON.stringify(ready),before);
 const after=day(ready);
 assert.deepEqual(ready.facilities.map(site=>after.worksiteActivity[site.id].output['oak-logs']??0),forecasts);
});
