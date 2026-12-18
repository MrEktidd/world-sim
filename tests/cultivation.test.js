import {withRemainingResearch} from './research-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {barley,crops} from '../src/definitions/cultivation.js';
import {catalogueEntries} from '../src/game-ui/catalogue.js';
import {advanceCampaign,command,restore,SIMULATION_VERSION} from '../src/simulation/engine.js';
import {inspectPlacement} from '../src/simulation/geographic.js';
import {farmStage} from '../src/simulation/cultivation.js';
import {facilityReport} from '../src/simulation/production.js';
import {farmSeedStatus} from '../src/simulation/seed-reserves.js';
import {foundation} from '../src/simulation/foundation.js';
import {availableQuantity,inventoryId,inventoryUsage} from '../src/simulation/inventory.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

function fixture(){
 const world=foundation(buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))}),1180);
 let state=command(null,{type:'initialize',id:'cultivation',seed:25},world);
 const run=(type,options)=>state=command(state,{type,...options},world);
 run('found',{cell:0,nation:'Vale',capital:'Hearthside',color:'#6f8faf'});
 const town=state.settlements[0],storage=inventoryId(town.id);
 const tick=(days=1)=>state=advanceCampaign(state,days,world);
 const point=(distance,bearing=0)=>destination(town.position,distance,bearing,world.radius);
 const plot=meters=>({type:'place-entity',definitionId:'farm',position:point(meters),region:{type:'circle',radiusM:55}});
 const place=meters=>{state=command(state,plot(meters),world);return state.facilities.at(-1).id;};
 const unlock=()=>{
  run('start-research',{id:'cultivation'});
  state=withRemainingResearch(state,'cultivation',8);tick(1);
  run('claim-research-supplies',{id:'cultivation'});
 };
 const assign=(holderId,workers)=>run('assign-workers',{holderId,workers});
 const count=(id=storage,good=barley.harvestGood)=>state.inventories[id].goods[good]??0;
 const total=good=>Object.values(state.inventories).reduce((sum,inventory)=>sum+(inventory.goods[good]??0),0);
 const roundTrip=()=>{const json=JSON.parse(JSON.stringify(state));state=restore(json,world);assert.deepEqual(state,json);};
 const nearCompletion=(tech,rp)=>state=withRemainingResearch(state,tech,rp);
 return {world,run,tick,unlock,nearCompletion,town,storage,plot,place,assign,count,total,point,roundTrip,get state(){return state;}};
}

test('cultivation unlock and sowing use a one-time allotment and never spend reserved seed',()=>{
 const f=fixture();
 assert.throws(()=>f.place(220),/Research Cultivation/);
 f.tick(40);
 assert.throws(()=>f.place(220),/Research Cultivation/);
 f.run('start-research',{id:'cultivation'});
 assert.throws(()=>f.run('start-research',{id:'cultivation'}),/slot/);
 f.tick(4);
 f.run('pause-research',{paused:true});f.tick(20);f.roundTrip();
 assert.equal(f.state.research[f.state.playerId].progress.cultivation.rp,32);
 f.run('pause-research',{paused:false});f.nearCompletion('cultivation',8);f.tick(1);
 assert.equal(f.count(),0);
 f.run('claim-research-supplies',{id:'cultivation'});
 assert.equal(f.count(),4);
 assert.throws(()=>f.run('claim-research-supplies',{id:'cultivation'}),/No research supplies/);
 const id=f.place(220);
 assert.throws(()=>f.place(260),/cannot overlap/);
 const preview=inspectPlacement(f.state,{type:'edit-worksite',id},f.world);
 assert.ok(preview.cropPlot.yield>40&&preview.cropPlot.yield<=65);
 f.run('reserve-goods',{inventoryId:f.storage,resourceId:barley.harvestGood,amount:1,purpose:'Remainder for trade',requester:{type:'project',id:'trade'}});
 const reserved=f.state;
 assert.throws(()=>f.run('sow-farm',{id}),/unreserved barley/);
 assert.equal(f.state,reserved);
 f.run('deposit-goods',{inventoryId:f.storage,resourceId:barley.harvestGood,amount:1});
 f.run('sow-farm',{id});
 assert.equal(f.count(),1);
 assert.equal(availableQuantity(f.state.inventories[f.storage],barley.harvestGood),0);
 assert.throws(()=>f.run('sow-farm',{id}),/current crop/);
 assert.throws(()=>f.run('remove-entity',{id}),/Harvest or clear/);
 assert.throws(()=>f.run('edit-worksite',{id,region:{type:'circle',radiusM:60}}),/Harvest or clear/);
 f.roundTrip();
 f.run('cancel-farm',{id});
 assert.equal(f.count(),1);
 assert.equal(f.state.farmCycles[id],undefined);
});

test('barley matures without a crew, then physical hauling and Hearth cooking conserve every kilogram',()=>{
 const f=fixture();
 f.unlock();
 const id=f.place(440),field=inventoryId(id);
 f.run('sow-farm',{id});
 const expected=f.state.farmCycles[id].expected;
 f.tick(3);
 assert.equal(farmStage(f.state.farmCycles[id],f.state.day),'planting');
 assert.equal(f.state.farmCycles[id].work,0);
 f.assign(id,4);f.tick(2);
 const ripe=f.state.farmCycles[id].maturesDay;
 assert.equal(farmStage(f.state.farmCycles[id],f.state.day),'growing');
 f.assign(id,0);f.tick(7);f.roundTrip();
 f.tick(ripe-f.state.day);
 assert.equal(farmStage(f.state.farmCycles[id],f.state.day),'harvest');
 assert.equal(f.total(barley.harvestGood),0);
 f.assign(id,8);f.tick();
 assert.equal(f.state.farmCycles[id],undefined);
 assert.equal(f.total(barley.harvestGood),expected);
 assert.equal(f.count()+f.count(field),expected);
 f.tick(2);
 assert.equal(f.count(),expected);
 assert.equal(f.count(field),0);
 assert.deepEqual(f.state.stocks,{});
 const produced=f.state.transactions.filter(row=>row.reason==='production'&&row.resourceId===barley.harvestGood);
 assert.equal(produced.reduce((sum,row)=>sum+row.amount,0),expected);
 f.run('place-entity',{definitionId:'communal-hearth',position:f.point(220,1)});
 const hearth=f.state.facilities.at(-1).id;
 f.run('queue-construction',{id:hearth});f.assign(hearth,2);f.tick(3);
 f.run('set-facility-recipe',{id:hearth,recipeId:'make-barley-porridge'});f.tick();
 assert.equal(f.count(),expected-6);
 assert.equal(f.count(f.storage,'barley-porridge'),6);
 f.tick();
 assert.equal(f.state.meals[f.town.id].eaten['barley-porridge'],6);
 f.run('sow-farm',{id});
 assert.equal(f.count(),expected-16);
 f.roundTrip();
});

test('a full field holds the harvest until space frees; v10 saves gain an empty cycle table',()=>{
 const f=fixture();
 const old=structuredClone(f.state);old.version=10;delete old.farmCycles;
 assert.deepEqual(restore(old,f.world).farmCycles,{});
 f.unlock();
 const id=f.place(220),field=inventoryId(id);
 f.run('sow-farm',{id});f.assign(id,8);f.tick();
 // Reserve all field grain so nothing can be hauled. Fill available mass
 // using the field ledger's actual capacity rather than changing capacity.
 const mass=inventoryUsage(f.state.inventories[field]).capacity.massKg;
 f.run('deposit-goods',{inventoryId:field,resourceId:barley.harvestGood,amount:mass});
 f.run('reserve-goods',{inventoryId:field,resourceId:barley.harvestGood,amount:mass,purpose:'Hold to test a full field',requester:{type:'project',id:'full'}});
 const expected=f.state.farmCycles[id].expected;
 f.tick(barley.days+1);
 assert.equal(f.state.worksiteActivity[id].status,'storage');
 assert.equal(f.state.farmCycles[id].remaining,expected);
 f.roundTrip();
 const reservation=Object.values(f.state.inventories[field].reservations)[0];
 f.run('cancel-reservation',{inventoryId:field,reservationId:reservation.id,requester:reservation.requester});
 f.tick(4);
 assert.equal(f.total(barley.harvestGood),mass+expected);
 assert.equal(f.state.farmCycles[id],undefined);
 const corrupt=structuredClone(f.state);
 corrupt.farmCycles[id]={cropId:'barley',startedDay:0,maturesDay:1,expected:1000,remaining:1000,work:0};
 assert.throws(()=>restore(corrupt,f.world),/Invalid campaign/);
 assert.equal(catalogueEntries().get('recipe/grow-barley').active,true);
});

test('a second settlement eats Hearth porridge made from shipped home-grown grain',()=>{
 const f=fixture();
 f.run('place-entity',{definitionId:'settlement',name:'Riverbank',position:f.point(1400)});
 const remote=f.state.settlements.at(-1);
 f.run('send-founders',{originId:f.town.id,destinationId:remote.id,population:20,foodDays:7});
 f.unlock();
 const farm=f.place(440);
 f.run('sow-farm',{id:farm});f.assign(farm,8);
 f.run('place-entity',{definitionId:'communal-hearth',position:f.point(1530),associationMode:'manual',settlementId:remote.id});
 const hearth=f.state.facilities.at(-1).id;
 // Deliver construction starter materials explicitly in this fixture. The
 // grain itself must come from the farm and move along the supply route.
 f.run('deposit-goods',{inventoryId:inventoryId(remote.id),resourceId:'pine-logs',amount:1});
 f.run('deposit-goods',{inventoryId:inventoryId(remote.id),resourceId:'pine-billets',amount:15});
 f.run('deposit-goods',{inventoryId:inventoryId(remote.id),resourceId:'stone',amount:8});
 f.run('queue-construction',{id:hearth});f.assign(hearth,2);
 f.tick(3);f.run('set-facility-recipe',{id:hearth,recipeId:'make-barley-porridge'});
 const start=f.state.farmCycles[farm].maturesDay;
 f.tick(start-f.state.day);
 assert.equal(f.count(inventoryId(remote.id)),0);
 f.run('configure-route',{originId:f.town.id,destinationId:remote.id,resourceId:barley.harvestGood,
  workers:2,targetLoad:12,destinationTarget:12,originReserve:4});
 let fed=false;
 for(let i=0;i<10;i++){
  f.tick();
  if(f.state.meals[remote.id].eaten['barley-porridge']){fed=true;break;}
 }
 assert.equal(fed,true);
 assert.ok(f.count()>=4);
 assert.ok(f.state.transactions.some(row=>row.resourceId===barley.harvestGood&&row.source?.settlementId===f.town.id&&
  row.destination?.settlementId===remote.id));
 f.roundTrip();
});

test('a farm preview uses mapped terrain instead of relying on wild barley being present',()=>{
 const f=fixture();
 f.unlock();
 function setBiome(biome){
  const width=360,height=180,data=new Uint8Array(width*height*4);
  for(let i=0;i<data.length;i+=4)data.set([30,biome,1,0],i);
  f.world.cells.placementSurface={data,width,height,planet:{radiusKm:f.world.radius}};
 }
 setBiome(4);
 const good=inspectPlacement(f.state,f.plot(220),f.world);
 assert.deepEqual(good.errors,[]);
 setBiome(1);
 const poor=inspectPlacement(f.state,f.plot(220),f.world);
 assert.deepEqual(poor.errors,[]);
 assert.ok(poor.cropPlot.yield>0&&poor.cropPlot.yield<good.cropPlot.yield);
 assert.equal(poor.cropPlot.seed,good.cropPlot.seed);
 setBiome(11);
 const frozen=inspectPlacement(f.state,f.plot(220),f.world);
 assert.match(frozen.errors.join(' '),/suitable dry land/);
});

test('a second crop definition controls sowing, yield, elapsed days, harvest good and restore',()=>{
 const crop={...barley,id:'test-crop',name:'Test crop',seedGood:'wheat-crop',harvestGood:'rice-crop',
  minAreaM2:200,maxAreaM2:7800,seedPerHa:2,yieldPerHa:30,days:5,
  plantHoursPerHa:5,harvestHoursPerHa:7,minPlantHours:1,minHarvestHours:2};
 crops.set(crop.id,crop);
 try{
  const f=fixture();
  f.unlock();
  const id=f.place(220);
  f.run('deposit-goods',{inventoryId:f.storage,resourceId:crop.seedGood,amount:2});
  f.run('configure-farm',{id,cropId:crop.id});
  f.run('sow-farm',{id});
  assert.equal(f.count(),4,'The barley grant was not consumed.');
  assert.equal(f.count(f.storage,crop.seedGood),0);
  assert.equal(f.state.farmCycles[id].expected,19);
  assert.equal(f.state.farmCycles[id].plantHours,4);
  assert.throws(()=>f.run('configure-farm',{id,cropId:barley.id}),/current crop/);
  f.assign(id,8);f.tick();
  assert.equal(f.state.farmCycles[id].maturesDay,f.state.day+crop.days);
  f.roundTrip();f.tick(crop.days+1);
  assert.equal(f.total(crop.harvestGood),19);
  assert.equal(f.state.farmCycles[id],undefined);
  assert.equal(f.total(barley.harvestGood),4);
 }finally{crops.delete(crop.id);}
});

test('queued farms share real seed, wait for another crop and stop repeating when cleared',()=>{
 const f=fixture();
 f.unlock();
 const first=f.place(220),second=f.place(440);
 for(const id of [first,second]){
  f.run('configure-farm',{id,repeat:true});f.assign(id,4);
 }
 f.roundTrip();
 f.tick();
 let [started]=Object.keys(f.state.farmCycles);
 assert.ok([first,second].includes(started));
 assert.equal(Object.keys(f.state.farmCycles).length,1);
 assert.equal(f.count(),0);
 f.tick(2);f.roundTrip();
 const finish=f.state.farmCycles[started].maturesDay;
 f.tick(finish-f.state.day+2);
 assert.ok(f.state.farmCycles[first]||f.state.farmCycles[second],'A repeat order used delivered seed.');
 for(const id of [first,second])if(f.state.farmCycles[id]){
  const stock=f.count();
  f.run('cancel-farm',{id});
  assert.equal(f.count(),stock);
  assert.equal(f.state.facilities.find(site=>site.id===id).farming.repeat,false);
 }
 f.roundTrip();
});

test('Hearth and carriers respect seed floors across the local network; release makes that grain spendable',()=>{
 const f=fixture();
 f.run('place-entity',{definitionId:'settlement',name:'Riverbank',position:f.point(1400)});
 const remote=f.state.settlements.at(-1);
 f.run('send-founders',{originId:f.town.id,destinationId:remote.id,population:20,foodDays:7});
 f.unlock();
 const field=f.place(440);
 const seeds=farmSeedStatus(f.state,f.town,f.world.radius,barley);
 assert.equal(seeds.target,4);assert.equal(seeds.protected,4);
 f.run('place-entity',{definitionId:'communal-hearth',position:f.point(150,1)});
 const hearth=f.state.facilities.at(-1).id;
 f.run('queue-construction',{id:hearth});f.assign(hearth,2);f.tick(3);
 f.run('deposit-goods',{inventoryId:f.storage,resourceId:barley.seedGood,amount:5});
 f.run('set-facility-recipe',{id:hearth,recipeId:'make-barley-porridge'});
 const report=()=>facilityReport(f.state,f.state.facilities.find(site=>site.id===hearth),f.world.radius);
 assert.equal(report().status,'Inputs held back for seed');
 f.run('configure-route',{originId:f.town.id,destinationId:remote.id,resourceId:barley.seedGood,
  workers:2,targetLoad:30});
 f.tick();
 assert.equal(f.state.transportRoutes[0].trip.cargo,5);
 assert.equal(f.count(),4);
 for(let i=0;i<10&&f.state.transportRoutes[0].trip;i++)f.tick();
 f.tick();
 assert.equal(f.state.transportRoutes[0].status,'seed-reserve');
 f.roundTrip();
 f.run('configure-farm',{id:field,protectSeed:false});
 assert.deepEqual(farmSeedStatus(f.state,f.town,f.world.radius,barley),{stock:4,target:0,protected:0});
 f.run('deposit-goods',{inventoryId:f.storage,resourceId:barley.seedGood,amount:2});
 f.tick();
 assert.equal(f.count(f.storage,'barley-porridge'),6);
});

test('v11 crops migrate with their progress intact; corrupt farming policies are rejected',()=>{
 const f=fixture();
 f.unlock();
 const id=f.place(220);
 f.run('sow-farm',{id});
 f.assign(id,8);f.tick();
 const old=structuredClone(f.state);
 old.version=11;
 delete old.facilities[0].farming;
 const migrated=restore(old,f.world);
 assert.equal(migrated.version,SIMULATION_VERSION);
 assert.deepEqual(migrated.farmCycles[id],old.farmCycles[id]);
 const corrupt=structuredClone(f.state);
 corrupt.facilities[0].farming.seed=999;
 assert.throws(()=>restore(corrupt,f.world),/Invalid campaign/);
});

test('carrots require planting stock, then harvest both roots and enough seed to sow again',()=>{
 const f=fixture();
 f.unlock();
 const id=f.place(220),crop=crops.get('carrots');
 assert.throws(()=>f.run('configure-farm',{id,cropId:crop.id}),/No unreserved planting stock/);
 f.run('deposit-goods',{inventoryId:f.storage,resourceId:crop.seedGood,amount:2});
 f.run('configure-farm',{id,cropId:crop.id});
 f.run('sow-farm',{id});f.assign(id,8);
 const expected=f.state.farmCycles[id].expected;
 assert.equal(f.count(f.storage,crop.seedGood),0);
 f.tick(crop.days+3);
 const produce=f.state.transactions.filter(row=>row.resourceId===crop.harvestGood&&row.reason==='production');
 assert.equal(produce.reduce((n,row)=>n+row.amount,0),expected);
 assert.equal(f.total(crop.seedGood),Math.floor(expected*.12*1000+1e-8)/1000);
 assert.equal(f.count(),4);
 f.roundTrip();
 f.run('sow-farm',{id});
 assert.equal(f.state.farmCycles[id].cropId,crop.id);
});

test('only productive farming earns Field notes, and transferring researchers preserves spent hours',()=>{
 const f=fixture();f.unlock();
 const id=f.place(220),owner=f.state.playerId,holderId='research:'+owner;
 f.assign(id,4);f.tick();
 assert.equal(f.state.research[owner].progress['field-notes'],undefined);
 f.run('start-research',{id:'fishing'});
 f.tick();
 f.run('reassign-workers',{fromHolderId:holderId,holderId:id,workers:1});
 assert.equal(f.state.worksiteLabour.crews[id],8);
 f.run('sow-farm',{id});f.tick();
 const earned=f.state.research[owner].progress['field-notes'].xp;
 assert.ok(earned>0);
 f.roundTrip();f.tick();
 assert.equal(f.state.research[owner].progress['field-notes'].xp,earned);
 assert.equal(f.state.research[owner].progress.fishing.rp,8);
});
