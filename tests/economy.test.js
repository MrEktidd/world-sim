import {createRegistry,registry,isPlayerResource} from '../src/resources/registry.js';
import {meatGood,hideGood,featherGood} from '../src/resources/animal-products.js';
import {goods} from '../src/definitions/dawn.js';
import {extractionRecipes} from '../src/definitions/extraction.js';
import {processingRecipes} from '../src/definitions/production.js';
import {cropContent} from '../src/definitions/crop-content.js';
import {perishability} from '../src/definitions/perishability.js';
import {normalizeStockpileDisplay} from '../src/game-ui/stockpile-display.js';
import {economicSeries} from '../src/simulation/economic-history.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarioSettings,defaultLaborPolicy} from '../src/definitions/scenarios.js';
import {aggregateCohorts,cohortTotal,eligibleWorkers,seedCohorts,validCohorts} from '../src/simulation/demographics.js';
import {economicActivity,inventoryTotals,localInventories,nationalEconomy,workforceReport,worksiteLedger} from '../src/simulation/economy.js';
import {availableQuantity,changeInventory,depositParcel,inventoryId,inventoryUsage,makeInventory,reservedTotals,validInventory} from '../src/simulation/inventory.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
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
 const initial=run(null,initialize),scenario={...scenarioSettings(),timberLog:'birch-logs',logs:4,population:155,foodDays:15,shelterPercent:50,weights:[5,10,70,15]};
 const configured=run(initial,{type:'configure-scenario',scenario});
 assert.deepEqual(restore(JSON.parse(JSON.stringify(configured)),world).scenario,scenario);
 assert.equal(Object.keys(configured.inventories).length,0);
 const founded=run(configured,found),town=capital(founded);
 assert.equal(cohortTotal(town.cohorts),155);
 assert.equal(town.housing,78);
 assert.equal(founded.inventories[store(founded)].goods['dried-apples'],193.75);
 assert.equal(founded.inventories[store(founded)].goods['birch-logs'],4);
 assert.ok(founded.inventories[store(founded)].goods['birch-billets']>0);
 assert.equal(registry.definitions.has('wood'),false);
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
 state=run(state,movement('reserve-goods',source,'dried-apples',150,{purpose:'Delivery supplies',requester:{type:'project',id:'delivery'}}));
 assert.equal(availableQuantity(state.inventories[source],'dried-apples'),150);
 const relocate=amount=>movement('transfer-goods',source,'dried-apples',amount,{toInventoryId:target});
 assert.throws(()=>run(state,relocate(300)),/Insufficient/);
 assert.equal(state.inventories[source].goods['dried-apples'],300);
 assert.equal(state.inventories[target].goods['dried-apples'],undefined);
 state=run(state,movement('release-reservation',source,'dried-apples',90,{reservationId:'reservation:1',requester:{type:'project',id:'delivery'}}));
 state=run(state,relocate(150));
 const totals=inventoryTotals(localInventories(state,capital(state).id,world.radius));
 assert.deepEqual(totals['dried-apples'],{stored:300,available:240,reserved:60});
 assert.throws(()=>run(state,movement('transfer-goods',source,'stone',1,{toInventoryId:target})),/accommodate/);
 const remote=place(state,'food-gathering',220,25);
 assert.throws(()=>run(remote,{...relocate(1),toInventoryId:inventoryId(remote.facilities[1].id)}),/storage network/);
 const distant=place(state,'food-storage',2400);
 const distantId=inventoryId(distant.facilities.at(-1).id);
 assert.throws(()=>run(distant,{...relocate(1),toInventoryId:distantId}),/storage network/);
 assert.equal(economicActivity(state.transactions).get('distribution').get('dried-apples'),150);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(state)),world),state);
});

test('local transfers keep worn tool condition and reject incompatible destinations atomically',()=>{
 let state=place(place(start(),'stockpile',200),'food-storage',400);
 const id='hafted-stone-axe',source=store(state),target=inventoryId(state.facilities[0].id);
 const provisions=inventoryId(state.facilities[1].id),condition=[{remaining:10,count:1}];
 const stocked=depositParcel(state.inventories[source],id,2,condition);
 state={...state,inventories:{...state.inventories,[source]:stocked}};
 const transfer=toInventoryId=>movement('transfer-goods',source,id,1,{toInventoryId});
 assert.throws(()=>run(state,transfer(provisions)),/accommodate/);
 assert.deepEqual(state.inventories[source].conditions[id],condition);
 state=run(state,transfer(target));
 assert.equal(state.inventories[source].goods[id],1);
 assert.equal(state.inventories[source].conditions?.[id],undefined);
 assert.equal(state.inventories[target].goods[id],1);
 assert.deepEqual(state.inventories[target].conditions[id],condition);
});

test('worksite deliveries carry tool condition through split storage, leaving undelivered goods intact',()=>{
 let state=place(place(start(),'stockpile',200),'wood-gathering',400,100);
 const id='hafted-stone-axe',town=store(state),target=inventoryId(state.facilities[0].id);
 const site=state.facilities[1],field=inventoryId(site.id),inventories={...state.inventories};
 const mass=registry.definitions.get(id).components.storage.massKg;
 for(const destination of [town,target]){
  const inventory=inventories[destination];
  inventories[destination]={...inventory,capacity:{massKg:inventoryUsage(inventory).massKg+mass}};
 }
 const bins=[{remaining:10,count:1},{remaining:20,count:1},{remaining:30,count:1}];
 inventories[field]=depositParcel(inventories[field],id,3,bins);
 state={...state,inventories};
 const ledger=worksiteLedger(state,world.radius);
 assert.equal(ledger.deliver(site,id,3),2);
 const next=ledger.finish(state);
 for(const [destination,index] of [[town,0],[target,1],[field,2]]){
  assert.equal(next.inventories[destination].goods[id],1);
  assert.deepEqual(next.inventories[destination].conditions[id],[bins[index]]);
 }
 assert.equal(state.inventories[field].goods[id],3);
});

test('local deposits split across compatible storage and capacity loss retains existing goods',()=>{
 let state=place(start(),'food-storage',200);
 const id=store(state),food=inventoryId(state.facilities[0].id),town=capital(state);
 state={...state,inventories:{...state.inventories,[id]:{...state.inventories[id],capacity:{massKg:900,volumeM3:null}}}};
 const deposit=(resourceId,amount)=>({type:'deposit-local-goods',settlementId:town.id,resourceId,amount,reason:'production'});
 const next=run(state,deposit('dried-apples',800));
 assert.ok(next.inventories[food].goods['dried-apples']>0);
 assert.equal(inventoryTotals(localInventories(next,town.id,world.radius))['dried-apples'].stored,1100);
 assert.throws(()=>run(next,deposit('stone',5000)),/insufficient compatible storage/);
 const reduced={...next.inventories[id],capacity:{massKg:1,volumeM3:null}};
 assert.ok(validInventory(reduced));
 assert.ok(inventoryUsage(reduced).overcapacity);
 assert.throws(()=>changeInventory(reduced,'deposit','dried-apples',1),/cannot accommodate/);
 const withdrawn=changeInventory(reduced,'withdraw','dried-apples',12);
 assert.equal(withdrawn.goods['dried-apples'],reduced.goods['dried-apples']-12);
});

test('economic reporting aggregates sparse inventories and cohorts for a large nation',()=>{
 const town={...capital(start()),cohorts:seedCohorts(200000,[32,7,55,6])};
 const settlements=Array.from({length:2500},(_,i)=>({...town,id:'town-'+i}));
 const inventories=settlements.map(holder=>({...makeInventory(holder,'settlement'),goods:{food:3600,'pine-billets':12}}));
 assert.equal(cohortTotal(aggregateCohorts(settlements)),500000000);
 assert.equal(Object.keys(aggregateCohorts(settlements)).length,85);
 assert.equal(inventoryTotals(inventories).food.stored,9000000);
 assert.equal(inventoryTotals(inventories)['pine-billets'].stored,30000);
});

test('transaction history stays bounded while conservation holds',()=>{
 let state=start(),id=store(state);
 for(let i=0;i<140;i++){
  state=run(state,movement('deposit-goods',id,'pine-billets',1,{reason:'production'}));
  state=run(state,movement('withdraw-goods',id,'pine-billets',1,{reason:'loss'}));
 }
 assert.equal(state.transactions.length,128);
 assert.equal(state.inventories[id].goods['pine-billets'],8);
 assert.equal(economicActivity(state.transactions).get('loss').get('pine-billets'),64);
});

test('resource storage overrides merge with defaults and different bulk changes capacity',()=>{
 const resource={id:'sample-good',name:'Sample',group:'Test',kind:'harvest',unit:'t',
  components:{storage:{volumeM3:2},measurement:{precision:4}}};
 const registered=createRegistry({version:1,resources:[resource]}).definitions.get(resource.id);
 assert.deepEqual(registered.components.storage,{massKg:1000,volumeM3:2});
 assert.equal(registered.components.measurement.precision,4);
 assert.deepEqual(resource.components.storage,{volumeM3:2});
 for(const override of [{massKg:0},{volumeM3:Infinity},{volumeM3:null},{massKg:'400'}]){
  assert.throws(()=>createRegistry({version:1,resources:[{...resource,components:{storage:override}}]}),/storage dimensions/);
 }
 const empty={...makeInventory(capital(start()),'settlement'),capacity:{massKg:2000,volumeM3:.5}};
 assert.throws(()=>changeInventory(empty,'deposit','coal-raw',1),/accommodate/);
 const gold=changeInventory(empty,'deposit','gold-refined',1);
 assert.equal(inventoryUsage(gold).massKg,1000);
 assert.ok(inventoryUsage(gold).volumeM3<.1);
 const dimensions=id=>registry.definitions.get(id).components.storage;
 assert.ok(dimensions('cattle').massKg>dimensions('sheep').massKg);
 assert.ok(dimensions('cattle').volumeM3>dimensions('goats').volumeM3);
 assert.ok(dimensions('oak-logs').massKg>dimensions('pine-logs').massKg);
 assert.ok(dimensions('flour').volumeM3>dimensions('wheat-crop').volumeM3);
});

test('reservations are independent, requester-specific, and consumed or released in parts',()=>{
 let state=start(),id=store(state);
 state=run(state,movement('deposit-goods',id,'pine-billets',52));
 const kiln={type:'project',id:'kiln'},wall={type:'project',id:'wall'};
 const reserve=(requester,amount)=>movement('reserve-goods',id,'pine-billets',amount,{requester,purpose:'Construction materials'});
 const action=(type,reservationId,requester,amount)=>({type,inventoryId:id,reservationId,requester,amount});
 state=run(state,reserve(kiln,28));
 state=run(state,reserve(wall,20));
 assert.equal(availableQuantity(state.inventories[id],'pine-billets'),12);
 assert.throws(()=>run(state,reserve(kiln,13)),/Insufficient available/);
 assert.throws(()=>run(state,movement('withdraw-goods',id,'pine-billets',13)),/Insufficient available/);
 const wrong=action('cancel-reservation','reservation:2',kiln);
 assert.throws(()=>run(state,wrong),/belonging to this requester/);
 state=run(state,action('consume-reservation','reservation:1',kiln,8));
 state=run(state,action('release-reservation','reservation:2',wall,3));
 assert.equal(state.inventories[id].goods['pine-billets'],52);
 assert.deepEqual(reservedTotals(state.inventories[id]),{'pine-billets':37});
 assert.equal(state.inventories[id].reservations['reservation:2'].amount,17);
 assert.throws(()=>run(state,action('release-reservation','reservation:2',wall,18)),/exceeds this reservation/);
 state=run(state,action('consume-reservation','reservation:1',kiln));
 assert.equal(state.inventories[id].goods['pine-billets'],32);
 state=run(state,action('cancel-reservation','reservation:2',wall));
 assert.equal(availableQuantity(state.inventories[id],'pine-billets'),32);
 assert.equal(state.nextReservationId,3);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(state)),world),state);
});

test('deliveries respect the designated town, ownership, available stock and atomic capacity',()=>{
 let state=place(start(),'food-gathering',2600,60);
 const site=state.facilities[0],source=inventoryId(site.id),target=store(state),town=capital(state);
 state=run(state,movement('deposit-goods',source,'pine-billets',40));
 state=run(state,movement('reserve-goods',source,'pine-billets',10,{purpose:'Keep at the field camp',requester:{type:'entity',id:site.id}}));
 const usage=inventoryUsage(state.inventories[target]);
 state={...state,inventories:{...state.inventories,[target]:{...state.inventories[target],capacity:{massKg:usage.massKg+12}}}};
 const input=movement('deliver-worksite-goods',source,'pine-billets',33,{settlementId:town.id});
 assert.throws(()=>run(state,input),/Insufficient available/);
 assert.throws(()=>run(state,{...input,amount:30}),/insufficient compatible storage/);
 assert.throws(()=>run(state,{...input,settlementId:'other-town',allowPartial:true}),/supporting settlement/);
 assert.throws(()=>run(state,{...input,ownerId:'other-owner'}),/existing owner/);
 assert.throws(()=>run({...state,logistics:{...state.logistics,worksiteDeliveryM:500}},{...input,allowPartial:true}),/delivery range/);
 assert.throws(()=>run(state,movement('transfer-goods',source,'pine-billets',1,{toInventoryId:target})),/storage network/);
 assert.throws(()=>run(state,{...input,allowPartial:true}),/hauling hours/);
 state=run(state,{type:'assign-workers',holderId:site.id,workers:1});
 const partial=run(state,{...input,allowPartial:true});
 assert.equal(state.inventories[source].goods['pine-billets'],40);
 assert.ok(partial.worksiteActivity[site.id].hoursUsed>0);
 assert.equal(partial.inventories[source].goods['pine-billets'],28);
 assert.equal(partial.inventories[target].goods['pine-billets'],20);
 assert.equal(reservedTotals(partial.inventories[source])['pine-billets'],10);
 const report=economicSeries(partial.economicHistory,'annual',{nationId:town.ownerId,resourceId:'pine-billets',groupBy:'nation'})[0];
 assert.deepEqual(Object.fromEntries(report.rows.map(row=>[row.category,row.amount])),{
  initialization:8,production:40,'distributed-out':12,'distributed-in':12
 });
 assert.equal(partial.transactions.at(-1).operation,'delivery');
 assert.deepEqual(restore(JSON.parse(JSON.stringify(partial)),world),partial);
});

test('stocked holders cannot relocate, reassign or disappear, while network changes retain disconnected stock',()=>{
 let state=place(start(),'food-storage',900);
 const storage=state.facilities[0],id=inventoryId(storage.id),town=capital(state);
 state=run(state,movement('deposit-goods',id,'food',5));
 const newTownPosition=destination(town.position,1600,Math.PI/2,world.radius);
 state=run(state,{type:'place-entity',definitionId:'settlement',position:newTownPosition});
 const correction={type:'correct-entity',id:storage.id,position:destination(storage.position,50,0,world.radius)};
 assert.throws(()=>run(state,correction),/Empty the inventory/);
 assert.throws(()=>run(state,{type:'associate-entity',id:storage.id,associationMode:'manual',settlementId:state.settlements[1].id}),/Empty the inventory/);
 const corrected=run(state,{type:'correct-entity',id:town.id,position:destination(town.position,50,0,world.radius)});
 assert.deepEqual(corrected.inventories,state.inventories);
 assert.throws(()=>run(corrected,{type:'correct-entity',id:town.id,position:destination(town.position,270,0,world.radius)}),/permanent correction limit/);
 const disconnected={...state,logistics:{...state.logistics,localStorageM:500}};
 assert.ok(!localInventories(disconnected,town.id,world.radius).some(inventory=>inventory.id===id));
 assert.equal(disconnected.inventories[id].goods.food,5);
 assert.throws(()=>run(disconnected,movement('transfer-goods',store(state),'food',1,{toInventoryId:id})),/storage network/);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(disconnected)),world),disconnected);
 state=place(state,'food-gathering',220,40);
 const site=state.facilities.at(-1),field=inventoryId(site.id);
 state=run(state,movement('deposit-goods',field,'food',1));
 assert.throws(()=>run(state,{type:'remove-entity',id:site.id}),/Empty the inventory/);
 state=run(state,movement('withdraw-goods',field,'food',1));
 const removed=run(state,{type:'remove-entity',id:site.id});
 assert.ok(!Object.hasOwn(removed.inventories,field));
});

test('older economic periods consolidate and remain accurate after detailed history expires',()=>{
 let state=start(),id=store(state);
 for(let i=0;i<280;i++){
  state=run(state,movement(i%2?'withdraw-goods':'deposit-goods',id,'pine-billets',1,{reason:i%2?'consumption':'production'}));
 }
 assert.equal(state.transactions.length,128);
 const read=(view,s=state)=>economicSeries(s.economicHistory,view,{resourceId:'pine-billets',settlementId:capital(s).id});
 const aggregate=rows=>Object.fromEntries(rows.map(row=>[row.category,row.amount]));
 assert.deepEqual(aggregate(read('daily')[0].rows),{initialization:8,production:140,consumption:140});
 state=advance(state,101);
 assert.deepEqual(read('daily'),[]);
 assert.equal(read('monthly')[0].period,0);
 state=advance(state,720);
 assert.deepEqual(read('monthly'),[]);
 assert.deepEqual(aggregate(read('annual')[0].rows),{initialization:8,production:140,consumption:140});
 assert.throws(()=>run(state,movement('withdraw-goods',id,'pine-billets',1,{reason:'production'})),/Invalid economic transaction/);
 assert.throws(()=>run(state,movement('deposit-goods',id,'pine-billets',1,{reason:'consumption'})),/Invalid economic transaction/);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(state)),world),state);
});

test('age curves are deterministic, configurable and preserve exact totals',()=>{
 const weights=[25,10,55,10],young=seedCohorts(500,weights,[90,90,90,90]),old=seedCohorts(500,weights,[-90,-90,-90,-90]);
 const average=cohorts=>Object.entries(cohorts).reduce((sum,[age,count])=>sum+Number(age)*count,0)/cohortTotal(cohorts);
 assert.equal(cohortTotal(young),500);
 assert.equal(cohortTotal(old),500);
 assert.ok(average(young)<average(old));
 assert.deepEqual(young,seedCohorts(500,weights,[90,90,90,90]));
 assert.deepEqual(Object.keys(young).every(age=>Number.isInteger(Number(age))),true);
 assert.ok(defaultLaborPolicy.militaryMaximumAge>defaultLaborPolicy.militaryMinimumAge);
});

test('two gatherers build a shelter and become its operators at completion',()=>{
 let state=place(place(start(),'food-gathering',160,80),'woodworking-shelter',350);
 const [gather,build]=state.facilities;
 state=run(state,{type:'queue-construction',id:build.id});
 state=run(state,{type:'assign-workers',holderId:gather.id,workers:6});
 const move={type:'reassign-workers',fromHolderId:gather.id,holderId:build.id,workers:2};
 const before=structuredClone(state);
 assert.throws(()=>run(state,{...move,workers:5}),/limit/);
 assert.deepEqual(state,before);
 state=run(state,move);
 state=run(state,{type:'set-retention',holderId:build.id,retention:'high'});
 state=restore(JSON.parse(JSON.stringify(state)),world);
 const distribution=()=>workforceReport(state,capital(state)).categories.map(c=>[c.id,c.workers]);
 assert.deepEqual(distribution(),[['food',4],['construction',2]]);
 state=advanceCampaign(state,2,world);
 assert.deepEqual(distribution(),[['food',4],['processing',2]]);
 assert.equal(state.assignments[build.id].workers,2);
 assert.equal(state.facilities[1].retention,'high');
});

test('wild and domestic animals share one harvested meat commodity, and gathered and cultivated crops already share their output',()=>{
 for(const [animal,label] of [['cattle','Beef'],['sheep','Mutton'],['goats','Goat meat']]){
  const wild='wild-'+animal,canonical=meatGood(animal);
  assert.equal(canonical,meatGood(wild));
  assert.equal(goods[canonical],label);
  assert.equal(isPlayerResource(animal+'-meat'),false);
  assert.equal(Object.hasOwn(goods,animal+'-meat'),false);
  assert.ok(extractionRecipes.get('hunting').get(wild).outputs[canonical]>0);
  assert.equal(processingRecipes.get('cook-'+wild).inputs[canonical],2);
  assert.ok(registry.definitions.get(canonical).components.food.hunger>0);
  assert.ok(perishability.has(canonical));
  assert.ok(registry.definitions.has(wild)&&registry.definitions.has(animal),'living animal types remain separate');
 }
 assert.equal(goods['wild-horses-meat'],'Horse meat');
 for(const [id,crop] of cropContent){
  assert.ok(extractionRecipes.get('food-gathering').get(id).outputs[crop.harvestGood]>0);
  assert.ok(Object.hasOwn(goods,crop.harvestGood));
  if(crop.seedName)assert.notEqual(crop.seedGood,crop.harvestGood);
 }
 const display=normalizeStockpileDisplay({watch:['cattle-meat','wild-cattle-meat'],favorites:['cattle-meat']},new Set(Object.keys(goods)));
 assert.deepEqual(display.watch,['wild-cattle-meat']);
 assert.deepEqual(display.favorites,['wild-cattle-meat']);
});

test('legacy separate cattle meat is pooled exactly on restore with reservations, ages and production history',()=>{
 const beef=meatGood('cattle'),alias='cattle-meat';
 let state=start(),id=store(state);
 state=run(state,movement('deposit-goods',id,beef,5.125));
 state=run(state,movement('deposit-goods',id,beef,2.25));
 state=run(state,movement('reserve-goods',id,beef,1.125,{purpose:'Preserve stock',requester:{type:'project',id:'meat-test'}}));
 const old=JSON.parse(JSON.stringify(state));old.version=22;
 const inv=old.inventories[id];
 inv.goods[beef]=5.125;inv.goods[alias]=2.25;
 inv.ages={[beef]:[{born:0,expiry:16,ticks:5125}]};
 const reservation=Object.values(inv.reservations)[0];reservation.resourceId=alias;
 old.transactions.at(-1).resourceId=alias;
 old.transactions.at(-2).resourceId=alias;
 const town=capital(state);
 const key=resource=>JSON.stringify([state.playerId,town.id,resource,'production']);
 old.economicHistory.daily[0][key(beef)]=5.125;
 old.economicHistory.daily[0][key(alias)]=2.25;
 const restored=restore(old,world),result=restored.inventories[id];
 assert.equal(result.goods[beef],7.375);
 assert.equal(Object.hasOwn(result.goods,alias),false);
 assert.equal(availableQuantity(result,beef),6.25);
 assert.equal(Object.values(result.reservations)[0].resourceId,beef);
 assert.deepEqual(result.ages[beef],[{born:0,expiry:16,ticks:5125}]);
 assert.equal(restored.economicHistory.daily[0][key(beef)],7.375);
 assert.equal(Object.hasOwn(restored.economicHistory.daily[0],key(alias)),false);
 assert.ok(restored.transactions.every(tx=>tx.resourceId!==alias));
 assert.deepEqual(restore(JSON.parse(JSON.stringify(restored)),world).inventories,restored.inventories);
});

test('animal hides are shared by source without losing species-specific storage dimensions or unique byproducts',()=>{
 for(const [animal,label,mass] of [['cattle','Cattle hide',49.6],['goats','Goat hide',4.4],['sheep','Sheep hide',5.44]]){
  const wild='wild-'+animal,id=hideGood(animal);
  assert.equal(id,hideGood(wild));
  assert.equal(goods[id],label);
  assert.equal(Object.hasOwn(goods,animal+'-hide'),false);
  assert.equal(isPlayerResource(animal+'-hide'),false);
  assert.equal(extractionRecipes.get('hunting').get(wild).outputs[id],1);
  assert.equal(registry.definitions.get(id).components.storage.massKg,mass);
  assert.equal(registry.definitions.get(id).unit,'hides');
 }
 assert.equal(goods[hideGood('horses')],'Horse hide');
 assert.equal(goods[featherGood('chickens')],'Chicken feathers');
 assert.equal(goods[featherGood('ducks')],'Duck feathers');
 const catalogue=[...registry.definitions.values()].filter(r=>isPlayerResource(r.id)&&Object.hasOwn(goods,r.id)&&r.components.storage);
 assert.equal(catalogue.filter(r=>r.group==='Hides').length,9);
 assert.equal(catalogue.filter(r=>/wild/i.test(r.name)).length,0);
 const cfg=normalizeStockpileDisplay({watch:['sheep-hide','wild-sheep-hide'],favorites:['sheep-hide']},new Set(Object.keys(goods)));
 assert.deepEqual(cfg.watch,['wild-sheep-hide']);
 assert.deepEqual(cfg.favorites,['wild-sheep-hide']);
});

test('v23 hides merge exactly with stock, holds and ledger history preserved',()=>{
 const hide=hideGood('sheep'),alias='sheep-hide';
 let state=start(),id=store(state);
 state=run(state,movement('deposit-goods',id,hide,5));
 state=run(state,movement('deposit-goods',id,hide,3));
 state=run(state,movement('reserve-goods',id,hide,2,{purpose:'Preserve hides',requester:{type:'project',id:'hide-test'}}));
 const old=JSON.parse(JSON.stringify(state));old.version=23;
 const inv=old.inventories[id];
 inv.goods[hide]=5;inv.goods[alias]=3;
 Object.values(inv.reservations)[0].resourceId=alias;
 old.transactions.at(-1).resourceId=alias;
 old.transactions.at(-2).resourceId=alias;
 const town=capital(state),key=resource=>JSON.stringify([state.playerId,town.id,resource,'production']);
 old.economicHistory.daily[0][key(hide)]=5;
 old.economicHistory.daily[0][key(alias)]=3;
 const restored=restore(old,world),result=restored.inventories[id];
 assert.equal(result.goods[hide],8);
 assert.equal(Object.hasOwn(result.goods,alias),false);
 assert.equal(availableQuantity(result,hide),6);
 assert.equal(Object.values(result.reservations)[0].resourceId,hide);
 assert.equal(restored.economicHistory.daily[0][key(hide)],8);
 assert.equal(Object.hasOwn(restored.economicHistory.daily[0],key(alias)),false);
 assert.ok(restored.transactions.every(tx=>tx.resourceId!==alias));
 assert.deepEqual(restore(JSON.parse(JSON.stringify(restored)),world).inventories,restored.inventories);
});

test('same-day capacity-only previews invalidate across crews and mixed deliveries',()=>{
 let state=place(place(place(start(),'stockpile',200),'wood-gathering',400,100),'wood-gathering',650,100);
 const [depot,a,b]=state.facilities,townId=store(state),depotId=inventoryId(depot.id);
 const inventories={...state.inventories};
 // Exactly five kilograms of space in each destination.
 for(const id of [townId,depotId]){
  const inv=inventories[id];
  inventories[id]={...inv,capacity:{massKg:inventoryUsage(inv).massKg+5,volumeM3:null}};
 }
 inventories[inventoryId(a.id)]=changeInventory(inventories[inventoryId(a.id)],'deposit','dried-apples',4);
 inventories[inventoryId(b.id)]=changeInventory(inventories[inventoryId(b.id)],'deposit','stone',2);
 state={...state,inventories};
 const ledger=worksiteLedger(state,world.radius);
 // Prime both capacities before an actual deposit into the shared stores.
 assert.equal(ledger.deliveryCapacity(a,'dried-apples',10000),10000);
 assert.equal(ledger.deliveryCapacity(b,'stone',2),2);
 assert.equal(ledger.deliver(a,'dried-apples',4000),4);
 assert.equal(ledger.deliveryCapacity(b,'stone',2),1);
 assert.equal(ledger.deliver(b,'stone',2),1);
 assert.equal(ledger.deliveryCapacity(a,'dried-apples',10000),3000);
 const next=ledger.finish(state);
 for(const id of ['dried-apples','stone']){
  const total=s=>Object.values(s.inventories).reduce((sum,inv)=>sum+(inv.goods[id]??0),0);
  assert.equal(total(next),total(state),'Physical inventory conserved for '+id);
 }
 assert.equal(next.inventories[inventoryId(b.id)].goods.stone,1);
 assert.doesNotThrow(()=>restore(JSON.parse(JSON.stringify(next)),world));
});
