import {localDecision} from '../src/simulation/administration.js';
import {develop} from '../src/simulation/rivals.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {processingRecipes,recipeInputGoods} from '../src/definitions/production.js';
import {stockKey} from '../src/resources/stocks.js';
import {catalogueEntries} from '../src/game-ui/catalogue.js';
import {economicIndex} from '../src/simulation/economy.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {availableQuantity,inventoryId,inventoryUsage,makeInventory} from '../src/simulation/inventory.js';
import {facilityReport,quoteProcessingBatch,orderReport} from '../src/simulation/production.js';
import {planThroughput} from '../src/simulation/throughput.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

function fixture(){
 const data=buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))});
 const world=foundation(data,1180);
 world.geography={resources:()=>({radius:world.radius,point({lon,lat},{ids}){
  return ids.has('oak')?[{id:'oak',density:9000,habitat:'land',stockKey:stockKey(lon,lat,world.radius,100)}]:[];
 }})};
 let state=command(null,{type:'initialize',id:'production',seed:17},world);
 const run=(type,payload={})=>state=command(state,{type,...payload},world);
 run('found',{cell:0,nation:'Banks',capital:'Haven',color:'#79ac91'});
 const town=state.settlements[0],store=inventoryId(town.id);
 const site=id=>economicIndex(state).holders.get(id);
 const goods=()=>state.inventories[store].goods;
 const place=(definitionId,meters,extra={})=>{
  run('place-entity',{definitionId,position:destination(town.position,meters,0,world.radius),...extra});
  return state.facilities.at(-1).id;
 };
 const staff=(holderId,workers)=>run('assign-workers',{holderId,workers});
 const queue=(definitionId,meters,workers=0)=>{
  const id=place(definitionId,meters);
  run('queue-construction',{id});
  if(workers)staff(id,workers);
  return id;
 };
 const tick=(days=1)=>state=advanceCampaign(state,days,world);
 const setGoods=(type,resourceId,amount,inventoryId=store)=>run(type,{inventoryId,resourceId,amount});
 return {world,town,store,run,goods,place,staff,queue,site,tick,get state(){return state;},
  deposit:(...args)=>setGoods('deposit-goods',...args),withdraw:(...args)=>setGoods('withdraw-goods',...args),
  roundTrip(){const saved=JSON.parse(JSON.stringify(state));state=restore(saved,world);assert.deepEqual(state,saved);}};
}

test('funded plans hold real stock, release it on cancellation and spend it once across save/reopen',()=>{
 const f=fixture(),id=f.place('woodworking-shelter',150);
 assert.equal(f.site(id).construction.phase,'plan');
 assert.throws(()=>f.run('set-facility-recipe',{id,recipeId:'saw-oak'}),/current batch|available recipe/);
 f.tick();
 assert.equal(f.goods()['pine-logs'],6);
 f.run('queue-construction',{id});
 f.tick();
 assert.equal(f.site(id).construction.phase,'waiting');
 assert.equal(f.site(id).construction.holds.length,2);
 assert.equal(availableQuantity(f.state.inventories[f.store],'pine-logs'),4);
 assert.equal(f.goods()['pine-logs'],6);
 assert.throws(()=>f.withdraw('pine-logs',5),/Insufficient available/);
 const hold=f.site(id).construction.holds[0];
 assert.throws(()=>f.run('cancel-reservation',{...hold,reservationId:hold.id,requester:{type:'project',id:'construction:'+id}}),/manages/);
 f.roundTrip();
 f.run('remove-entity',{id});
 assert.equal(availableQuantity(f.state.inventories[f.store],'pine-logs'),6);
 const next=f.queue('woodworking-shelter',150,1);
 f.tick();
 assert.equal(f.site(next).construction.phase,'building');
 assert.equal(f.site(next).construction.hours,8);
 assert.equal(f.goods()['pine-logs'],4);
 assert.equal(f.goods().stone,36);
 f.roundTrip();
 f.staff(next,0);
 f.tick();
 assert.equal(f.site(next).construction.hours,8);
 f.staff(next,1);
 f.tick(2);
 assert.equal(f.site(next).construction.phase,'operational');
 assert.equal(f.goods()['pine-logs'],4);
 assert.equal(f.state.transactions.filter(row=>row.operation==='consume-reservation').length,2);
});

test('delivered logs fund a storehouse only from the day after the boards are produced',()=>{
 const f=fixture(),wood=f.place('wood-gathering',210,{region:{type:'circle',radiusM:480},resourceTargets:['oak']});
 const shelter=f.queue('woodworking-shelter',145,2);
 const storage=f.queue('plank-storehouse',180,4);
 f.staff(wood,6);
 f.tick(2);
 assert.ok(f.goods()['oak-logs']>=1);
 assert.equal(f.site(shelter).lifecycle,'established');
 assert.equal(f.site(storage).lifecycle,'planned');
 assert.equal(f.state.inventories[inventoryId(storage)],undefined);
 f.staff(wood,0);
 f.run('set-facility-recipe',{id:shelter,recipeId:'saw-oak'});
 const logs=f.goods()['oak-logs'];
 f.tick();
 assert.equal(f.goods()['oak-logs'],logs-1||undefined);
 assert.equal(f.site(shelter).batch.hours,12);
 assert.equal(f.goods()['oak-planks'],undefined);
 f.roundTrip();
 const before=f.state;
 const produced=f.tick();
 const reversed=advanceCampaign({...before,facilities:before.facilities.toReversed()},1,f.world);
 assert.deepEqual(produced.inventories,reversed.inventories);
 assert.deepEqual(produced.transactions,reversed.transactions);
 assert.equal(f.goods()['oak-planks'],6);
 assert.equal(f.goods().sawdust,2);
 assert.equal(f.site(storage).lifecycle,'planned');
 f.run('set-facility-recipe',{id:shelter,recipeId:null});
 f.tick();
 assert.equal(f.goods()['oak-planks'],undefined);
 assert.equal(f.site(storage).lifecycle,'established');
 assert.equal(f.state.inventories[inventoryId(storage)].profile,'warehouse');
 assert.equal(f.state.assignments[storage],undefined);
 assert.equal(f.state.worksiteLabour.idle[f.town.id],32);
 f.roundTrip();
});

test('builders and processors share the local workforce, stock reservations and knowledge gates',()=>{
 const f=fixture(),id=f.queue('woodworking-shelter',145,1);
 f.run('update-demographics',{settlementId:f.town.id,cohorts:{30:1}});
 const other=f.queue('woodworking-shelter',200);
 assert.throws(()=>f.staff(other,1),/too few/);
 f.tick(3);
 f.deposit('oak-logs',1);
 f.run('reserve-goods',{inventoryId:f.store,resourceId:'oak-logs',amount:1,purpose:'Hold for later',requester:{type:'project',id:'test'}});
 f.run('set-facility-recipe',{id,recipeId:'saw-oak'});
 assert.throws(()=>f.run('set-facility-recipe',{id,recipeId:'cook-trout'}),/available recipe/);
 f.tick();
 assert.equal(f.site(id).batch,undefined);
 assert.equal(f.goods()['oak-logs'],1);
 assert.match(facilityReport(f.state,f.site(id),f.world.radius).status,/Missing inputs/);
 assert.throws(()=>command({...f.state,nations:f.state.nations.map(nation=>({...nation,knowledge:[]}))},
  {type:'place-entity',definitionId:'communal-hearth',position:destination(f.town.position,240,0,f.world.radius)},f.world),/knowledge/);
});

test('a finished batch waits for compatible output capacity and never spends its inputs twice',()=>{
 const f=fixture(),id=f.queue('woodworking-shelter',145,1);
 f.tick(3);
 f.deposit('oak-logs',1);
 f.run('set-facility-recipe',{id,recipeId:'saw-oak'});
 f.tick();
 assert.equal(f.site(id).batch.hours,8);
 assert.throws(()=>f.run('set-facility-recipe',{id,recipeId:null}),/current batch/);
 // Maximize the mass used by a non-food good. Meals can free 10 kg a day,
 // still leaving insufficient room for even the six boards until emptied.
 const used=inventoryUsage(f.state.inventories[f.store]).massKg;
 f.deposit('pine-billets',12000-used);
 f.tick();
 assert.equal(f.site(id).batch.hours,12);
 assert.equal(f.goods()['oak-planks'],undefined);
 assert.equal(f.goods().sawdust,undefined);
 assert.equal(facilityReport(f.state,f.site(id),f.world.radius).status,'Output storage is full');
 f.roundTrip();
 f.withdraw('pine-billets',100);
 f.tick();
 assert.equal(f.site(id).batch,null);
 assert.equal(f.goods()['oak-planks'],6);
 assert.equal(f.goods().sawdust,2);
 assert.equal(f.state.transactions.filter(row=>row.resourceId==='oak-logs'&&row.operation==='withdraw').length,1);
});

test('hearth uses surplus after meals and cooked food reaches residents the following day',()=>{
 const f=fixture(),hearth=f.queue('communal-hearth',150,2);
 f.tick();
 f.run('set-facility-recipe',{id:hearth,recipeId:'cook-trout'});
 f.run('update-demographics',{settlementId:f.town.id,cohorts:{30:10}});
 f.withdraw('dried-apples',f.goods()['dried-apples']);
 f.deposit('trout-catch',.75);
 f.tick();
 assert.deepEqual(f.state.meals[f.town.id].eaten,{'trout-catch':.75});
 assert.equal(f.state.meals[f.town.id].shortfall,2.5);
 assert.equal(f.goods()['pine-billets'],8);
 assert.equal(f.goods()['cooked-fish'],undefined);
 f.deposit('trout-catch',3);
 f.tick();
 assert.deepEqual(f.state.meals[f.town.id].eaten,{'trout-catch':1});
 assert.equal(f.goods()['cooked-fish'],2);
 assert.equal(f.goods()['pine-billets'],7);
 assert.equal(f.goods()['trout-catch'],undefined);
 const today=f.state.transactions.filter(row=>row.day===f.state.day);
 assert.deepEqual(today.map(row=>[row.operation,row.resourceId,row.amount]),[
  ['withdraw','trout-catch',1],['withdraw','trout-catch',2],['withdraw','pine-billets',1],['deposit','cooked-fish',2]
 ]);
 f.tick();
 assert.deepEqual(f.state.meals[f.town.id].eaten,{'cooked-fish':.91});
 assert.equal(f.goods()['cooked-fish'],1.09);
 f.roundTrip();
 for(const recipe of processingRecipes.values()){
  assert.ok(catalogueEntries().get('recipe/'+recipe.id).processing);
  assert.ok(catalogueEntries().has('place/'+recipe.site));
  for(const id of [...recipeInputGoods(recipe),...Object.keys(recipe.outputs)])assert.ok(catalogueEntries().has('good/'+id));
 }
});

test('funding stays local and can combine raw construction materials from connected storage',()=>{
 const f=fixture();
 f.withdraw('stone',40);
 f.run('place-entity',{definitionId:'settlement',name:'Outpost',position:destination(f.town.position,2100,0,f.world.radius)});
 const outpost=inventoryId(f.state.settlements.at(-1).id);
 f.deposit('stone',40,outpost);
 const id=f.queue('communal-hearth',150,1),pile=f.place('stockpile',185);
 f.tick();
 assert.equal(f.site(id).construction.phase,'waiting');
 assert.equal(f.site(id).construction.holds.length,0);
 assert.equal(f.goods()['pine-logs'],6);
 f.deposit('limestone-raw',.05);
 f.deposit('obsidian-raw',.03,inventoryId(pile));
 f.tick();
 assert.equal(f.site(id).construction.phase,'building');
 assert.equal(f.goods()['limestone-raw'],undefined);
 assert.equal(f.state.inventories[inventoryId(pile)].goods['obsidian-raw'],undefined);
 assert.equal(f.state.inventories[outpost].goods.stone,40);
});

test('sustained hunger slows non-food workshop hours and a full meal clears the effect',()=>{
 const f=fixture(),shelter=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 assert.equal(f.site(shelter).lifecycle,'established');
 const food=f.goods()['dried-apples'];
 f.withdraw('dried-apples',food);
 f.tick(2);
 f.deposit('oak-logs',2);
 f.staff(shelter,1);
 f.run('set-facility-recipe',{id:shelter,recipeId:'saw-oak'});
 f.tick();
 assert.equal(f.state.meals[f.town.id].shortageDays,3);
 assert.equal(f.site(shelter).batch.hours,5.2);
 assert.equal(facilityReport(f.state,f.site(shelter),f.world.radius).workLoss,.35);
 f.deposit('dried-apples',10);
 f.tick();
 assert.equal(f.state.meals[f.town.id].shortageDays,0);
 assert.equal(facilityReport(f.state,f.site(shelter),f.world.radius).workLoss,0);
 assert.equal(f.goods()['oak-planks'],6);
});

test('queued local construction has first claim on timber before routes dispatch',()=>{
 const f=fixture(),shelter=f.queue('woodworking-shelter',145,1);
 const origin=f.town.id;
 f.run('place-entity',{definitionId:'settlement',position:destination(f.town.position,480,0,f.world.radius),name:'Upland'});
 const dest=f.state.settlements.find(town=>town.id!==origin).id;
 f.run('send-founders',{originId:origin,destinationId:dest,population:8,foodDays:0});
 f.withdraw('pine-logs',4);
 f.run('configure-route',{originId:origin,destinationId:dest,resourceId:'pine-logs',targetLoad:1,workers:2});
 f.tick();
 assert.equal(f.site(shelter).construction.phase,'building');
 assert.equal(f.goods()['pine-logs'],undefined);
 assert.equal(f.state.transportRoutes[0].trip,null);
});

test('exports spare partially collected building materials but can carry the surplus',()=>{
 const f=fixture(),shelter=f.queue('woodworking-shelter',145,1);
 const origin=f.town.id;
 f.run('place-entity',{definitionId:'settlement',position:destination(f.town.position,480,0,f.world.radius),name:'Upland'});
 const dest=f.state.settlements.find(town=>town.id!==origin).id;
 f.run('send-founders',{originId:origin,destinationId:dest,population:8,foodDays:0});
 f.withdraw('pine-logs',6);
 f.withdraw('stone',40);
 f.run('configure-route',{originId:origin,destinationId:dest,resourceId:'pine-logs',targetLoad:1,workers:2});
 for(const [incoming,onHand] of [[1,1],[1,2],[1,2]]){
  f.deposit('pine-logs',incoming);
  f.tick();
  assert.equal(f.goods()['pine-logs'],onHand);
  assert.equal(f.site(shelter).construction.holds.length,0);
  assert.equal(f.site(shelter).construction.phase,'waiting');
 }
 assert.equal(f.state.transportRoutes[0].trip.cargo,1);
 f.deposit('stone',4);
 f.tick(3);
 assert.equal(f.site(shelter).lifecycle,'established');
 assert.equal(f.state.inventories[inventoryId(dest)].goods['pine-logs'],1);
});

test('sustained severe hunger changes a saw batch from two to three days even with two workers',()=>{
 for(const workers of [1,2])for(const hungry of [false,true]){
  const f=fixture(),shelter=f.queue('woodworking-shelter',145,2);
  f.tick(2);
  if(hungry){
   f.withdraw('dried-apples',f.goods()['dried-apples']);
   f.tick(2);
  }
  f.deposit('oak-logs',1);
  f.staff(shelter,workers);
  f.run('set-facility-recipe',{id:shelter,recipeId:'saw-oak'});
  f.tick(2);
  assert.equal(f.goods()['oak-planks'],hungry?undefined:6);
  assert.equal(facilityReport(f.state,f.site(shelter),f.world.radius).minimumDays,hungry?3:2);
  if(hungry){
   f.roundTrip();
   f.tick();
   assert.equal(f.goods()['oak-planks'],6);
  }
 }
});

test('partly funded projects protect logs from split recipes, which can still use any surplus',()=>{
 const f=fixture(),shelter=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 f.withdraw('stone',f.goods().stone);
 f.withdraw('pine-logs',1);
 const first=f.queue('woodworking-shelter',180,3);
 const second=f.queue('woodworking-shelter',210,3);
 f.run('set-facility-recipe',{id:shelter,recipeId:'split-pine'});
 f.tick();
 assert.equal(f.goods()['pine-logs'],3);
 assert.equal(f.goods()['pine-billets'],8);
 assert.equal(facilityReport(f.state,f.site(shelter),f.world.radius).status,'Inputs held back for queued construction');
 for(const id of [first,second])assert.deepEqual(f.site(id).construction.holds,[]);

 f.deposit('pine-logs',2);
 f.tick();
 assert.equal(f.goods()['pine-logs'],4);
 assert.ok(f.goods()['pine-billets']>8);

 f.deposit('stone',8);
 f.tick();
 assert.equal(f.goods()['pine-logs'],undefined);
 for(const id of [first,second])assert.equal(f.site(id).construction.phase,'operational');
 assert.equal(facilityReport(f.state,f.site(shelter),f.world.radius).status,'Missing inputs');
 f.roundTrip();
});

test('construction can mix timber species and Hearth works without any pine billets',()=>{
 const f=fixture();
 f.withdraw('pine-logs',5);
 f.withdraw('pine-billets',8);
 f.deposit('birch-logs',2);
 const shelter=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 assert.equal(f.site(shelter).lifecycle,'established');
 assert.equal(f.goods()['pine-logs'],undefined);
 assert.equal(f.goods()['birch-logs'],1);
 const hearth=f.queue('communal-hearth',200,2);
 f.tick();
 assert.equal(f.site(hearth).lifecycle,'established');
 assert.equal(f.goods()['birch-logs'],undefined);
 f.deposit('birch-billets',2);
 f.deposit('trout-catch',3);
 f.run('set-facility-recipe',{id:hearth,recipeId:'cook-trout'});
 f.tick();
 assert.equal(f.goods()['birch-billets'],1);
 assert.equal(f.goods()['cooked-fish'],2);
});

test('production outlook distinguishes the crew work rate from the recipe time floor',()=>{
 const f=fixture(),shelter=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 f.run('set-facility-recipe',{id:shelter,recipeId:'saw-oak'});
 for(const workers of [0,1,2]){
  f.staff(shelter,workers);
  const {crewHours,expectedDays,minimumDays,workersForFastestBatch}=facilityReport(f.state,f.site(shelter),f.world.radius);
  assert.equal(crewHours,workers*8);
  assert.equal(minimumDays,2);
  assert.equal(workersForFastestBatch,1);
  assert.equal(expectedDays,workers?2:null);
 }
});

test('an industrial-capacity quote plans one million lots with the same ledger reads as one lot',()=>{
 const make=(lots,massKg=1e9)=>({...makeInventory({id:'works',ownerId:'nation'},'warehouse'),
  goods:{'pine-logs':lots},capacity:{massKg,volumeM3:1e9}});
 const recipe={inputs:{'pine-logs':1},outputs:{'pine-planks':6,sawdust:2},hours:2,days:1,capacityLots:1_000_000};
 const quote=(input,budget)=>{
  let reads=0;
  const plan=quoteProcessingBatch(recipe,[input],budget,recipe.days,(inventory,id)=>{
   reads++;
   return availableQuantity(inventory,id);
  });
  return {plan,reads};
 };
 const one=quote(make(1),2),bulk=quote(make(1_000_000),2_000_000);
 assert.equal(one.reads,1);
 assert.equal(bulk.reads,one.reads);
 assert.equal(bulk.plan.lots,1_000_000);
 assert.equal(bulk.plan.debits[0].amount,1_000_000);
 assert.deepEqual(bulk.plan.output.map(row=>[row.id,row.amount]),[['pine-planks',6_000_000],['sawdust',2_000_000]]);
 const lacks=quote(make(400_000),2_000_000);
 assert.equal(lacks.plan.lots,400_000);
 assert.equal(lacks.plan.bottleneck,'inputs');
 assert.ok(lacks.reads<24);
 const blocked=quote(make(4,0),8);
 assert.equal(blocked.plan.lots,0);
 assert.equal(blocked.plan.bottleneck,'storage');
 const shipment=planThroughput({capacity:1_000_000,rate:100,hours:10_000,limits:{transport:200,storage:500}});
 assert.equal(shipment.lots,200);
 assert.equal(shipment.hours,2);
 assert.equal(shipment.bottleneck,'transport');
});

test('a funded multi-lot batch saves, waits for elapsed days and posts each output once',()=>{
 const f=fixture(),id=f.queue('woodworking-shelter',145,1);
 f.tick(3);
 const recipe={...processingRecipes.get('saw-oak'),id:'capacity-fixture',hours:4,capacityLots:1_000_000};
 processingRecipes.set(recipe.id,recipe);
 try{
  f.deposit('oak-logs',10);
  f.run('set-facility-recipe',{id,recipeId:recipe.id});
  f.tick();
  assert.equal(f.goods()['oak-logs'],6);
  assert.equal(f.goods()['oak-planks'],undefined);
  assert.equal(f.site(id).batch.lots,4);
  assert.equal(f.site(id).batch.hours,8);
  f.roundTrip();
  f.tick();
  assert.equal(f.site(id).batch,null);
  assert.equal(f.goods()['oak-planks'],24);
  assert.equal(f.goods().sawdust,8);
  assert.equal(f.goods()['oak-logs'],6);
 }finally{
  processingRecipes.delete(recipe.id);
 }
});

test('mixed-alternative processing keeps one lot even when given a larger configured capacity',()=>{
 const recipe={hours:2,days:1,capacityLots:100,
  ingredients:[{goods:['pine-logs','oak-logs'],amount:1}],outputs:{sawdust:1}};
 const network=[{...makeInventory({id:'mixed',ownerId:'nation'},'warehouse'),goods:{'pine-logs':2,'oak-logs':2}}];
 const funded=quoteProcessingBatch(recipe,network,50,recipe.days);
 assert.equal(funded.lots,1);
 assert.equal(funded.debits.reduce((sum,{amount})=>sum+amount,0),1);
});

test('queued work survives saves, honours priority and reserves, and preserves paid inputs after cancellation',()=>{
 const f=fixture(),id=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 const order=(action,extra)=>f.run('production-order',{id,action,...extra});
 const add=(mode,extra)=>order('add',{recipeId:'saw-pine',mode,...extra});
 assert.throws(()=>add('surplus',{reserves:{stone:3}}));
 assert.throws(()=>add('surplus',{reserves:{'pine-logs':1.2}}));
 assert.throws(()=>add('quantity',{target:-1}));
 add('surplus',{reserves:{'pine-logs':3}});
 add('quantity',{priority:2,target:6});
 f.tick();
 assert.equal(f.site(id).batch.orderIndex,1);
 const invalid=structuredClone(f.state);
 invalid.facilities.find(s=>s.id===id).batch.orderIndex=7;
 assert.throws(()=>restore(invalid,f.world));
 order('up',{index:1});
 assert.equal(f.site(id).batch.orderIndex,0);
 f.roundTrip();
 f.tick(3);
 assert.equal(f.site(id).orders[0].produced,6);
 assert.equal(f.goods()['pine-logs'],3);
 assert.match(orderReport(f.state,f.site(id),1,f.world.radius).status,/reserve/);
 assert.match(facilityReport(f.state,f.site(id),f.world.radius).status,/reserve/);
 f.deposit('pine-logs',1);
 order('pause',{index:1});
 f.tick();
 assert.equal(f.goods()['pine-logs'],4);
 order('resume',{index:1});
 f.tick();
 assert.equal(f.goods()['pine-logs'],3);
 order('cancel',{index:1});
 order('cancel',{index:0});
 f.roundTrip();
 f.tick(4);
 assert.equal(f.goods()['pine-planks'],12);
 assert.equal(f.site(id).recipeId,null);
 f.roundTrip();
});

test('two maintain orders count funded lots once and resume after withdrawal',()=>{
 const f=fixture(),a=f.queue('woodworking-shelter',145,2),b=f.queue('woodworking-shelter',180,2);
 f.tick(2);
 for(const id of [a,b])f.run('production-order',{id,action:'add',recipeId:'saw-pine',mode:'maintain',target:6});
 f.tick(5);
 assert.equal(f.goods()['pine-planks'],6);
 assert.equal(f.goods()['pine-logs'],1);
 f.withdraw('pine-planks',5);
 f.tick(3);
 assert.equal(f.goods()['pine-planks'],7);
 f.roundTrip();
});

test('blocked orders yield to fundable alternatives while cross-workshop priority protects scarce inputs',()=>{
 const f=fixture(),a=f.queue('woodworking-shelter',145,2),b=f.queue('woodworking-shelter',180,2);
 f.tick(2);
 f.withdraw('pine-logs',1);
 for(const [id,priority,recipeId] of [[a,1,'saw-pine'],[b,2,'saw-oak'],[b,2,'saw-pine']])
  f.run('production-order',{id,action:'add',recipeId,mode:'continuous',priority});
 f.tick(2);
 assert.equal(f.site(b).orders[1].produced,6);
 assert.equal(f.site(a).orders[0].produced,0);
});

test('delegated workshops choose a fundable target and preserve local inputs',()=>{
 const f=fixture(),id=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 for(const [resourceId,amount] of [['pine-logs',4],['pine-planks',12]])f.run('set-economic-plan',{townId:f.town.id,resourceId,amount});
 const policy={roles:['industry'],priority:'building',keepFree:0};
 const plan=()=>localDecision(f.state,f.world,f.state.settlements[0],policy);
 assert.equal(plan(),null);
 f.deposit('pine-logs',1);
 const action=plan();
 assert.equal(action.id,id);
 assert.equal(action.recipeId,'saw-pine');
 assert.deepEqual(action.reserves,{'pine-logs':4});
 f.run(action.type,action);
 f.tick(4);
 assert.equal(f.goods()['pine-logs'],4);
 assert.equal(f.goods()['pine-planks'],6);
 assert.equal(plan(),null);
});

test('a prosperous rival schedules timber from local stock and turns boards into housewares',()=>{
 const f=fixture(),id=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 f.run('update-demographics',{settlementId:f.town.id,cohorts:{30:5}});
 const state=develop(f.state,f.world,{...f.state.nations[0],personality:'Artisan'},command);
 const orders=economicIndex(state).holders.get(id).orders;
 assert.deepEqual(orders?.map(o=>o.recipeId),['saw-pine','carve-housewares']);
 const advanced=advanceCampaign(state,4,f.world);
 assert.equal(advanced.inventories[f.store].goods.housewares,4);
 assert.equal(advanced.inventories[f.store].goods['pine-logs'],3);
});

test('an Artisan with two logs can finish joinery while retaining a building log',()=>{
 const f=fixture(),id=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 f.withdraw('pine-logs',2);
 f.run('update-demographics',{settlementId:f.town.id,cohorts:{30:5}});
 const developAs=personality=>develop(f.state,f.world,{...f.state.nations[0],personality},command);
 assert.equal(economicIndex(developAs('Merchant')).holders.get(id).orders,undefined);
 const state=developAs('Artisan');
 assert.equal(economicIndex(state).holders.get(id).orders[0].reserves['pine-logs'],1);
 const after=advanceCampaign(state,8,f.world);
 assert.equal(after.inventories[f.store].goods['pine-logs'],1);
 assert.equal(after.inventories[f.store].goods.housewares,4);
});

test('national forecasts stop when a maintain target is met, without erasing measured consumption',async()=>{
 const {assessNation}=await import('../src/simulation/economic-assessment.js');
 const f=fixture(),id=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 const order=(action,options={})=>f.run('production-order',{id,action,...options});
 const row=good=>assessNation(f.state,f.world).byId.get(f.town.id).goods.get(good);
 order('add',{recipeId:'saw-pine',mode:'maintain',target:6});
 f.tick(5);
 assert.equal(f.goods()['pine-planks'],6);
 assert.equal(orderReport(f.state,f.site(id),0,f.world.radius).status,'Stock target met');
 assert.equal(row('pine-logs').processingPerDay,0);
 assert.equal(row('pine-logs').projectedUse,0);
 assert.equal(row('pine-logs').shortage,0);
 assert.ok(row('pine-logs').history.consumption>0);
 f.withdraw('pine-planks',5);
 assert.equal(row('pine-logs').processingPerDay,1/30);
 order('pause',{index:0});
 assert.equal(row('pine-logs').processingPerDay,0);
 order('resume',{index:0});
 assert.equal(row('pine-logs').processingPerDay,1/30);
 f.tick();
 assert.ok(f.site(id).batch);
 assert.equal(row('pine-logs').processingPerDay,0,'funded lot is not charged twice');
 assert.equal(row('pine-logs').batchInputs,1);
 f.roundTrip();
 assert.equal(row('pine-logs').projectedUse,0);
});

test('forecasts choose a fundable fallback, respect finite orders and do not invent surplus demand',async()=>{
 const {assessNation}=await import('../src/simulation/economic-assessment.js');
 const f=fixture(),id=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 const order=(action,options={})=>f.run('production-order',{id,action,...options});
 const row=good=>assessNation(f.state,f.world).byId.get(f.town.id).goods.get(good);
 order('add',{recipeId:'saw-oak',mode:'continuous',priority:2});
 order('add',{recipeId:'saw-pine',mode:'quantity',target:6,priority:1});
 assert.equal(row('pine-logs').processingPerDay,1/30);
 assert.equal(row('oak-logs')?.processingPerDay??0,0);
 order('pause',{index:0});
 f.tick(3);
 assert.equal(row('pine-logs').processingPerDay,0);
 assert.equal(f.site(id).orders[1].produced,6);
 order('add',{recipeId:'saw-pine',mode:'surplus',reserves:{'pine-logs':f.goods()['pine-logs']}});
 assert.equal(row('pine-logs').processingPerDay,0);
 assert.equal(row('pine-logs').shortage,0);
});

test('shared maintain orders forecast only one funded replacement across workshops',async()=>{
 const {assessNation}=await import('../src/simulation/economic-assessment.js');
 const f=fixture(),a=f.queue('woodworking-shelter',145,2),b=f.queue('woodworking-shelter',180,2);
 f.tick(2);
 for(const id of [a,b])f.run('production-order',{id,action:'add',recipeId:'saw-pine',mode:'maintain',target:6});
 const row=()=>assessNation(f.state,f.world).byId.get(f.town.id).goods.get('pine-logs');
 assert.equal(row().processingPerDay,1/30);
 f.tick();
 assert.equal(row().processingPerDay,0);
 assert.equal(row().batchInputs,1);
});

test('delegated stock orders follow target and input floor edits, preserve paid work and allow unlinking',()=>{
 const f=fixture(),id=f.queue('woodworking-shelter',145,2);
 f.tick(2);
 const set=(resourceId,amount)=>f.run('set-economic-plan',{townId:f.town.id,resourceId,amount});
 const order=(action,extra={})=>f.run('production-order',{id,action,...extra});
 set('pine-logs',1);set('pine-planks',12);
 const delegated=localDecision(f.state,f.world,f.state.settlements[0],{roles:['industry'],priority:'building',keepFree:0});
 assert.equal(delegated.linkedStockTarget,true);
 f.run(delegated.type,delegated);
 order('add',{recipeId:'carve-housewares',mode:'maintain',target:4});
 set('pine-planks',18);set('pine-logs',2);set('housewares',12);
 assert.equal(f.site(id).orders[0].target,18);
 assert.deepEqual(f.site(id).orders[0].reserves,{'pine-logs':2});
 assert.equal(f.site(id).orders[1].target,4,'manual order is unaffected');
 order('pause',{index:0});set('pine-planks',6);
 assert.equal(f.site(id).orders[0].paused,true);
 order('resume',{index:0});
 f.tick();
 assert.ok(f.site(id).batch);
 const paid=structuredClone(f.site(id).batch),logs=f.goods()['pine-logs'];
 set('pine-planks',0);
 assert.equal(f.site(id).orders.length,1);
 assert.equal(f.site(id).orders[0].recipeId,'carve-housewares');
 delete paid.orderIndex;
 assert.deepEqual(f.site(id).batch,paid);
 assert.equal(f.goods()['pine-logs'],logs);
 f.roundTrip();
 f.tick(2);
 assert.ok(f.goods()['pine-planks']>0||f.site(id).batch?.orderIndex===0||f.goods().housewares>0,'paid boards were delivered');
 // A manually unlinked order keeps its previous target and floor, even on deletion.
 const b=f.queue('woodworking-shelter',180,2);f.tick(3);
 set('pine-planks',24);set('pine-logs',1);
 f.run('production-order',{id:b,action:'add',recipeId:'saw-pine',mode:'maintain',target:24,reserves:{'pine-logs':1},linkedStockTarget:true});
 f.run('production-order',{id:b,action:'unlink',index:0});
 set('pine-planks',0);set('pine-logs',0);
 assert.equal(f.site(b).orders[0].linkedStockTarget,undefined);
 assert.equal(f.site(b).orders[0].target,24);
 assert.deepEqual(f.site(b).orders[0].reserves,{'pine-logs':1});
 f.roundTrip();
});
