import test from 'node:test';
import assert from 'node:assert/strict';
import {barley,cultivationKnowledge} from '../src/definitions/cultivation.js';
import {catalogueEntries} from '../src/game-ui/catalogue.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {inspectPlacement} from '../src/simulation/geographic.js';
import {farmStage} from '../src/simulation/cultivation.js';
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
  tick(cultivationKnowledge.researchDays);
  run('claim-research-supplies',{id:'cultivation'});
 };
 const assign=(holderId,workers)=>run('assign-workers',{holderId,workers});
 const count=(id=storage,good=barley.good)=>state.inventories[id].goods[good]??0;
 const total=good=>Object.values(state.inventories).reduce((sum,inventory)=>sum+(inventory.goods[good]??0),0);
 const roundTrip=()=>{const json=JSON.parse(JSON.stringify(state));state=restore(json,world);assert.deepEqual(state,json);};
 return {world,run,tick,unlock,town,storage,plot,place,assign,count,total,point,roundTrip,get state(){return state;}};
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
 assert.equal(f.state.research[f.state.playerId].project.days,4);
 f.run('pause-research',{paused:false});f.tick(cultivationKnowledge.researchDays-4);
 assert.equal(f.count(),0);
 f.run('claim-research-supplies',{id:'cultivation'});
 assert.equal(f.count(),4);
 assert.throws(()=>f.run('claim-research-supplies',{id:'cultivation'}),/No research supplies/);
 const id=f.place(220);
 assert.throws(()=>f.place(260),/cannot overlap/);
 const preview=inspectPlacement(f.state,{type:'edit-worksite',id},f.world);
 assert.ok(preview.cropPlot.yield>40&&preview.cropPlot.yield<=65);
 f.run('reserve-goods',{inventoryId:f.storage,resourceId:barley.good,amount:1,purpose:'Remainder for trade',requester:{type:'project',id:'trade'}});
 const reserved=f.state;
 assert.throws(()=>f.run('sow-farm',{id}),/unreserved barley/);
 assert.equal(f.state,reserved);
 f.run('deposit-goods',{inventoryId:f.storage,resourceId:barley.good,amount:1});
 f.run('sow-farm',{id});
 assert.equal(f.count(),1);
 assert.equal(availableQuantity(f.state.inventories[f.storage],barley.good),0);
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
 assert.equal(f.total(barley.good),0);
 f.assign(id,8);f.tick();
 assert.equal(f.state.farmCycles[id],undefined);
 assert.equal(f.total(barley.good),expected);
 assert.equal(f.count()+f.count(field),expected);
 f.tick(2);
 assert.equal(f.count(),expected);
 assert.equal(f.count(field),0);
 assert.deepEqual(f.state.stocks,{});
 const produced=f.state.transactions.filter(row=>row.reason==='production'&&row.resourceId===barley.good);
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
 f.run('deposit-goods',{inventoryId:field,resourceId:barley.good,amount:mass});
 f.run('reserve-goods',{inventoryId:field,resourceId:barley.good,amount:mass,purpose:'Hold to test a full field',requester:{type:'project',id:'full'}});
 const expected=f.state.farmCycles[id].expected;
 f.tick(barley.days+1);
 assert.equal(f.state.worksiteActivity[id].status,'storage');
 assert.equal(f.state.farmCycles[id].remaining,expected);
 f.roundTrip();
 const reservation=Object.values(f.state.inventories[field].reservations)[0];
 f.run('cancel-reservation',{inventoryId:field,reservationId:reservation.id,requester:reservation.requester});
 f.tick(4);
 assert.equal(f.total(barley.good),mass+expected);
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
 f.run('deposit-goods',{inventoryId:inventoryId(remote.id),resourceId:'wood',amount:15});
 f.run('deposit-goods',{inventoryId:inventoryId(remote.id),resourceId:'stone',amount:8});
 f.run('queue-construction',{id:hearth});f.assign(hearth,2);
 f.tick(3);f.run('set-facility-recipe',{id:hearth,recipeId:'make-barley-porridge'});
 const start=f.state.farmCycles[farm].maturesDay;
 f.tick(start-f.state.day);
 assert.equal(f.count(inventoryId(remote.id)),0);
 f.run('configure-route',{originId:f.town.id,destinationId:remote.id,resourceId:barley.good,
  workers:2,targetLoad:12,destinationTarget:12,originReserve:4});
 let fed=false;
 for(let i=0;i<10;i++){
  f.tick();
  if(f.state.meals[remote.id].eaten['barley-porridge']){fed=true;break;}
 }
 assert.equal(fed,true);
 assert.ok(f.count()>=4);
 assert.ok(f.state.transactions.some(row=>row.resourceId===barley.good&&row.source?.settlementId===f.town.id&&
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
