import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarioSettings,defaultLaborPolicy} from '../src/definitions/scenarios.js';
import {aggregateCohorts,cohortTotal,eligibleWorkers,seedCohorts,validCohorts} from '../src/simulation/demographics.js';
import {economicActivity,inventoryTotals,localInventories,nationalEconomy,workforceReport} from '../src/simulation/economy.js';
import {availableQuantity,changeInventory,inventoryId,inventoryUsage,makeInventory,validInventory} from '../src/simulation/inventory.js';
import {command,restore} from '../src/simulation/engine.js';
import {advance} from '../src/simulation/clock.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

const data=buildCellData({features:[0,1].map(id=>({
 properties:{id,type:'land',neighbors:[1-id]},
 geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
}))});
const world=foundation(data,1180);
const initialize={type:'initialize',id:'economy-fixture',seed:32};
const found={type:'found',cell:0,nation:'Harbour',capital:'Haven',color:'#448855'};
const run=(state,input)=>command(state,input,world);
const start=()=>run(run(null,initialize),found);
const capital=state=>state.settlements[0];
const store=state=>inventoryId(capital(state).id);
function place(state,definitionId,distance,region){
 const position=destination(capital(state).position,distance,0,world.radius);
 return run(state,{type:'place-entity',definitionId,position,...(region?{region:{type:'circle',radiusM:region}}:{})});
}
const movement=(type,inventoryId,resourceId,amount,extra={})=>({type,inventoryId,resourceId,amount,...extra});

test('starting scenario settings survive setup and seed population, housing and supplies once',()=>{
 const initial=run(null,initialize),scenario={...scenarioSettings(),population:155,foodDays:15,shelterPercent:50,weights:[5,10,70,15]};
 const configured=run(initial,{type:'configure-scenario',scenario});
 assert.deepEqual(restore(JSON.parse(JSON.stringify(configured)),world).scenario,scenario);
 assert.equal(Object.keys(configured.inventories).length,0);
 const founded=run(configured,found),town=capital(founded);
 assert.equal(cohortTotal(town.cohorts),155);
 assert.equal(town.housing,78);
 assert.equal(founded.inventories[store(founded)].goods.food,2325);
 assert.ok(founded.nations[0].knowledge.includes('stone-tools'));
 assert.throws(()=>run(founded,found),/already/);
 assert.throws(()=>run(founded,{type:'configure-scenario',scenario}),/locked/);
 const later=advance(founded,100000);
 assert.deepEqual(later.settlements,founded.settlements);
 assert.equal(later.inventories,founded.inventories);
});

test('year-of-age cohorts conserve residents and eligibility follows policy',()=>{
 for(const population of [25,120,500,10000000]){
  const cohorts=seedCohorts(population,[32,7,55,6]);
  assert.ok(validCohorts(cohorts));
  assert.equal(cohortTotal(cohorts),population);
  assert.equal(eligibleWorkers(cohorts,{...defaultLaborPolicy,schoolLeavingAge:65}),0);
  assert.ok(eligibleWorkers(cohorts,defaultLaborPolicy)>0);
 }
 assert.equal(validCohorts({9:-1}),false);
 assert.equal(validCohorts({121:2}),false);
});

test('workers can move atomically between local workplaces and are released on removal',()=>{
 let state=place(start(),'food-gathering',160,80);
 state=place(state,'hunting',350,80);
 const [gather,hunt]=state.facilities;
 const assign=(current,holderId,workers)=>run(current,{type:'assign-workers',holderId,workers});
 state=assign(state,gather.id,8);
 assert.throws(()=>assign(state,gather.id,13),/staffing level/);
 const transfer={type:'reassign-workers',fromHolderId:gather.id,holderId:hunt.id,workers:3};
 state=run(state,transfer);
 assert.deepEqual([state.assignments[gather.id].workers,state.assignments[hunt.id].workers],[5,3]);
 assert.equal(nationalEconomy(state).assigned,8);
 assert.throws(()=>run(state,{...transfer,workers:8}),/same settlement/);
 state=run(state,{type:'update-demographics',settlementId:capital(state).id,cohorts:{15:40,30:2}});
 assert.equal(nationalEconomy(state).assigned,2);
 assert.equal(nationalEconomy(state).population,42);
 assert.ok(workforceReport(state,capital(state)).workplaces.every(site=>site.status==='Understaffed'));
 const held=Object.keys(state.assignments)[0];
 state=run(state,{type:'remove-entity',id:held});
 assert.equal(nationalEconomy(state).assigned,0);
 assert.equal(nationalEconomy(state).unassigned,2);
});

test('settlement labour pools prevent double assignment across workplaces',()=>{
 let state=place(place(start(),'food-gathering',160,40),'hunting',350,40);
 state=run(state,{type:'update-demographics',settlementId:capital(state).id,cohorts:{18:4,8:400}});
 state=run(state,{type:'assign-workers',holderId:state.facilities[0].id,workers:3});
 assert.throws(()=>run(state,{type:'assign-workers',holderId:state.facilities[1].id,workers:2}),/too few/);
 assert.equal(workforceReport(state,capital(state)).unassigned,1);
 assert.equal(workforceReport(state,capital(state)).workplaces[0].status,'Fully staffed');
});

test('reservations and local transfers are atomic and conserve physical inventory',()=>{
 let state=place(start(),'food-storage',200);
 const source=store(state),target=inventoryId(state.facilities[0].id);
 state=run(state,movement('reserve-goods',source,'food',150));
 assert.equal(availableQuantity(state.inventories[source],'food'),3450);
 const relocate=amount=>movement('transfer-goods',source,'food',amount,{toInventoryId:target});
 assert.throws(()=>run(state,relocate(3600)),/Insufficient/);
 assert.equal(state.inventories[source].goods.food,3600);
 assert.equal(state.inventories[target].goods.food,undefined);
 state=run(state,movement('release-goods',source,'food',90));
 state=run(state,relocate(150));
 const totals=inventoryTotals(localInventories(state,capital(state).id,world.radius));
 assert.deepEqual(totals.food,{stored:3600,available:3540,reserved:60});
 assert.throws(()=>run(state,movement('transfer-goods',source,'stone',1,{toInventoryId:target})),/accommodate/);
 const remote=place(state,'food-gathering',220,25);
 assert.throws(()=>run(remote,{...relocate(1),toInventoryId:inventoryId(remote.facilities[1].id)}),/storage network/);
 const distant=place(state,'food-storage',2400);
 const distantId=inventoryId(distant.facilities.at(-1).id);
 assert.throws(()=>run(distant,{...relocate(1),toInventoryId:distantId}),/storage network/);
 assert.equal(economicActivity(state.transactions).get('transfer').get('food'),150);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(state)),world),state);
});

test('local deposits split across compatible storage and capacity loss retains existing goods',()=>{
 let state=place(start(),'food-storage',200);
 const id=store(state),food=inventoryId(state.facilities[0].id),town=capital(state);
 state={...state,inventories:{...state.inventories,[id]:{...state.inventories[id],capacity:{massKg:2600,volumeM3:null}}}};
 const deposit=(resourceId,amount)=>({type:'deposit-local-goods',settlementId:town.id,resourceId,amount,reason:'production'});
 const next=run(state,deposit('food',800));
 assert.ok(next.inventories[food].goods.food>0);
 assert.equal(inventoryTotals(localInventories(next,town.id,world.radius)).food.stored,4400);
 assert.throws(()=>run(next,deposit('stone',5000)),/insufficient compatible storage/);
 const reduced={...next.inventories[id],capacity:{massKg:1,volumeM3:null}};
 assert.ok(validInventory(reduced));
 assert.ok(inventoryUsage(reduced).overcapacity);
 assert.throws(()=>changeInventory(reduced,'deposit','food',1),/cannot accommodate/);
 const withdrawn=changeInventory(reduced,'withdraw','food',12);
 assert.equal(withdrawn.goods.food,reduced.goods.food-12);
});

test('economic reporting aggregates sparse inventories and cohorts for a large nation',()=>{
 const town={...capital(start()),cohorts:seedCohorts(200000,[32,7,55,6])};
 const settlements=Array.from({length:2500},(_,i)=>({...town,id:'town-'+i}));
 const inventories=settlements.map(holder=>({...makeInventory(holder,'settlement'),goods:{food:3600,wood:12}}));
 assert.equal(cohortTotal(aggregateCohorts(settlements)),500000000);
 assert.equal(Object.keys(aggregateCohorts(settlements)).length,85);
 assert.equal(inventoryTotals(inventories).food.stored,9000000);
 assert.equal(inventoryTotals(inventories).wood.stored,30000);
});

test('transaction history stays bounded while conservation holds',()=>{
 let state=start(),id=store(state);
 for(let i=0;i<140;i++){
  state=run(state,movement('deposit-goods',id,'wood',1,{reason:'production'}));
  state=run(state,movement('withdraw-goods',id,'wood',1,{reason:'loss'}));
 }
 assert.equal(state.transactions.length,128);
 assert.equal(state.inventories[id].goods.wood,60);
 assert.equal(economicActivity(state.transactions).get('loss').get('wood'),64);
});
