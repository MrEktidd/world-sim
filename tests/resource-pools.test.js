import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {extractionByResource,extractionRecipes} from '../src/definitions/extraction.js';
import {landRecord} from '../scripts/benchmark-food-labour.mjs';
import {newStockModel,recoveredFraction,stockFraction,stockKey,stockResolutionFor,stockTile} from '../src/resources/stocks.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {shiftForecast,worksiteFoodForecast,worksiteStockAccess,worksiteTransitProgress} from '../src/simulation/extraction.js';
import {foodOutlook} from '../src/simulation/food-outlook.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {registry} from '../src/resources/registry.js';
import {destination} from '../src/world/operating-region.js';

import {game,contestedFood} from './resource-pool-fixture.js';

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

test('competing food forecasts account for an earlier crew with the sole accessible lot',()=>{
 const {world,ready,day}=contestedFood();
 const before=JSON.stringify(ready);
 const forecasts=ready.facilities.map(site=>worksiteFoodForecast(ready,world,site,undefined,{compareStaffing:false}));
 const after=day(ready);
 const amounts=ready.facilities.map(site=>after.worksiteActivity[site.id].output['rabbits-meat']??0);
 assert.equal(amounts.filter(Boolean).length,1);
 for(const [i,report] of forecasts.entries()){
  const site=ready.facilities[i];
  const town=ready.settlements.find(row=>row.id===site.settlementId);
  assert.equal(report.firstShiftCoverage,'prior-crews');
  assert.equal(report.firstCatchDays===1,amounts[i]>0);
  assert.equal(report.firstDeliveryDays===1,amounts[i]>0);
  assert.equal(report.pantryDays,foodOutlook(ready,town,world.radius).days);
  assert.equal(report.lastDelivery,null);
  assert.equal(JSON.stringify(ready),before);
 }
});

test('non-touching regions can access the same pool, with usable geometry before staffing',()=>{
 const {state,world,add,pool,position}=game();
 const west=destination(position,230,-Math.PI/2,world.radius);
 const east=destination(position,230,Math.PI/2,world.radius);
 const ready=add(add(state,'wood-gathering','oak',{at:west,metres:80,workers:0}),
  'wood-gathering','oak',{town:state.settlements[1],at:east,metres:80,workers:0});
 for(const site of ready.facilities){
  assert.equal(stockKey(...site.position,world.radius,1000),pool);
  assert.deepEqual(worksiteStockAccess(ready,world,site,{poolsOnly:true}),{oak:1});
  assert.equal(ready.worksiteActivity[site.id],undefined);
 }
});

test('model version 1 does not pool a deposit when its first harvest recipe is added',()=>{
 const {stockModel,stockResolutionM}=game().state;
 const iron=registry.definitions.get('iron');
 assert.ok(iron);
 const original=extractionByResource.get(iron.id);
 extractionByResource.set(iron.id,{stock:'deposit'});
 try{
  assert.equal(stockResolutionFor(iron.id,stockResolutionM,stockModel),stockResolutionM);
 }finally{
  if(original)extractionByResource.set(iron.id,original);
  else extractionByResource.delete(iron.id);
 }
});

test('an original v21 save keeps mixed angular depletion and dated fine-grid recovery through actual shifts and reload',()=>{
 const fixture=game({densities:{oak:5500,limestone:40000}});
 const saved=JSON.parse(readFileSync(new URL('./fixtures/v21-mixed-stock.json',import.meta.url),'utf8'));
 assert.equal(saved.version,21);
 const angular=Object.keys(saved.stocks).find(key=>!key.startsWith('physical'));
 const fine=Object.keys(saved.stockRecovery).find(key=>key.startsWith('physical'));
 assert.ok(angular&&fine);
 assert.ok(saved.stocks[angular].oak<saved.stocks[fine].oak);
 assert.equal(saved.stocks[angular].limestone,.75);
 const state=restore(saved,fixture.world);
 assert.equal(state.stockModel.poolResolutionM,null);
 assert.deepEqual(state.stocks,saved.stocks);
 assert.deepEqual(state.stockRecovery,saved.stockRecovery);
 const oak=state.facilities.find(site=>site.definitionId==='wood-gathering');
 const stone=state.facilities.find(site=>site.definitionId==='stone-gathering');
 assert.ok(stockFraction(state.stocks,state.stockRecovery,state.day+1,fine,'oak',angular)>saved.stocks[fine].oak);
 const after=fixture.day(state);
 assert.ok(after.worksiteActivity[oak.id].output['oak-logs']>0);
 assert.equal(after.worksiteActivity[stone.id].status,'depleted');
 assert.equal(after.worksiteActivity[stone.id].output['limestone-raw'],undefined);
 assert.deepEqual(after.stocks[angular],state.stocks[angular]);
 assert.ok(after.stocks[fine].oak<stockFraction(state.stocks,state.stockRecovery,after.day,fine,'oak',angular));
 assert.deepEqual(Object.keys(after.stocks).sort(),[angular,fine].sort());
 const reloaded=restore(JSON.parse(JSON.stringify(after)),fixture.world);
 assert.deepEqual(reloaded,after);
 assert.deepEqual(fixture.day(reloaded,3),fixture.day(after,3));
});

test('a crowded forecast reports conditional coverage when the dependency budget is exhausted',()=>{
 const {world,state,day,add}=game();
 let ready=state;
 for(let i=0;i<14;i++)ready=add(ready,'wood-gathering','oak',{workers:1});
 const warm=day(ready);
 const crowded={...warm,day:13};
 const last=crowded.facilities.toSorted((a,b)=>a.id.localeCompare(b.id)).at(-1);
 const before=JSON.stringify(crowded);
 assert.equal(shiftForecast(crowded,world,last,'oak-logs').coverage,'isolated');
 assert.equal(JSON.stringify(crowded),before);
});
