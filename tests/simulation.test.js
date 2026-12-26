import {inventoryId} from '../src/simulation/inventory.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectorFixture} from './world-inspector-smoke.mjs';
import {buildCellData} from '../src/world/cell-data.js';
import {WorldEntities} from '../src/world-entities.js';
import {command,restore,SIMULATION_VERSION,totals} from '../src/simulation/engine.js';
import {advance,Clock,calendar,preferredDayDuration} from '../src/simulation/clock.js';
import {destination} from '../src/world/operating-region.js';
import {foundation,claim,settlementPosition} from '../src/simulation/foundation.js';
import {prepareCampaign,projection} from '../src/projects/campaign.js';
import {NEW_CAMPAIGN_STOCK_RESOLUTION_M,DEFAULT_STOCK_RESOLUTION_M,stockKey} from '../src/resources/stocks.js';
import {defaultEdits,newProject,sourceFoundation} from '../src/projects/project-schema.js';
import {exportArchive,importArchive} from '../src/projects/project-archive.js';

const source=structuredClone(inspectorFixture);
source.pack.cells[0].c=[11];
source.pack.cells[1].c=[10];
const geography=()=>buildCellData(source,([x,y])=>[x-180,90-y]);
const initialize={type:'initialize',seed:52,id:'test'};
const found={type:'found',nation:'Nara',capital:'Bay',color:'#225599',cell:10};
function start(world){
 const initial=command(null,initialize,world);
 return command(initial,found,world);
}

test('Dawn validates the geographic cache and rejects unknown or missing adjacency',()=>{
 assert.throws(()=>foundation(null,6371),/Full JSON/);
 for(const corrupt of [
  data=>data.areas[0]=NaN,data=>data.columns.adjacency[1]=NaN,
  data=>data.kinds[1]=255,data=>data.adjacency[0]=5
 ]){
  const data=geography();
  corrupt(data);
  assert.throws(()=>foundation(data,6371));
 }
});

test('founding is deterministic, atomic and cannot be repeated',()=>{
 const data=geography();
 data.kinds[1]=2;
 const world=foundation(data,20),initial=command(null,initialize,world);
 const before=structuredClone(initial);
 for(const patch of [{type:'build'},{cell:11},{cell:-1},{cell:'10'},{nation:' '},{color:'red'},{capital:null}]){
  assert.throws(()=>command(initial,{...found,...patch},world));
  assert.deepEqual(initial,before);
 }
 assert.throws(()=>claim(world,10,initial.rules,{10:'occupied'}),/unoccupied/);
 const state=command(initial,found,world);
 assert.deepEqual(state,start(world));
 assert.notEqual(state.random,state.seed);
 assert.equal(state.settlements.length,1);
 assert.notEqual(state.playerId,state.settlements[0].id);
 assert.equal(state.events[0].text,'Nara was founded at Bay.');
 assert.deepEqual(Object.keys(state.owners),['10']);
 assert.throws(()=>command(state,found,world),/already/);
 assert.throws(()=>command(state,initialize,world));
 assert.deepEqual(initial,before);
});

test('contiguous sparse claims respect physical scale and resolve once without mutating geography',()=>{
 const data=geography(),before=structuredClone(data);
 const world=foundation(data,20),state=start(world);
 assert.deepEqual(Object.keys(state.owners),['10','11']);
 assert.equal(world.cells.neighbors(0)[0],11);
 assert.equal(Object.keys(start(foundation(data,6371)).owners).length,1);
 const directory=new WorldEntities(null);
 directory.update({cellData:data},projection(state,true));
 directory.refreshGeography(20);
 const nation=directory.get('state:'+state.playerId);
 assert.equal(directory.states.size,1);
 assert.equal(directory.burgs.size,1);
 assert.equal(directory.capital(nation.record).name,'Bay');
 assert.equal(directory.population(nation),120);
 assert.equal(directory.cells.value(0,'culture'),1);
 for(let i=0;i<2;i++)assert.equal(directory.cells.value(i,'state'),state.playerId);
 const stats=totals(state,world);
 assert.equal(stats.population,120);
 assert.equal(stats.available,stats.unassigned+stats.assigned);
 assert.equal(stats.area,(data.areas[0]+data.areas[1])*400);
 assert.ok(Object.values(state.inventories[inventoryId(state.settlements[0].id)].goods).every(n=>n>=0));
 advance(state,10000);
 assert.deepEqual(data,before);
});

test('calendar boundaries, system cadence and chunk independence',()=>{
 const state=start(foundation(geography(),20));
 assert.deepEqual(calendar(29),{day:30,month:1,year:1});
 assert.deepEqual(calendar(30),{day:1,month:2,year:1});
 assert.deepEqual(calendar(360),{day:1,month:1,year:2});
 const counts={daily:0,weekly:0,monthly:0,seasonal:0,annual:0};
 const systems=Object.fromEntries(Object.keys(counts).map(key=>[key,s=>{counts[key]++;return s;}]));
 assert.deepEqual(advance(state,360,systems),advance(advance(state,159),201));
 assert.deepEqual(counts,{daily:360,weekly:51,monthly:12,seasonal:4,annual:1});
 assert.equal(state.day,0);
 assert.throws(()=>advance(state,-1));
});

test('clock preserves fractional progress on pause, drops stalls and bounds work',()=>{
 const clock=new Clock(500);
 assert.equal(clock.poll(900),0);
 clock.resume(1000);
 assert.equal(clock.poll(1250),0);
 clock.pause();
 assert.equal(clock.poll(10000),0);
 clock.resume(20000);
 assert.equal(clock.poll(20250),1);
 let now=20250;
 for(const speed of [1,2,5,10]){
  clock.setSpeed(speed);
  assert.equal(clock.poll(now+=500),speed);
 }
 assert.throws(()=>clock.setSpeed(7));
 assert.equal(clock.poll(now+99999),0);
 const fast=new Clock(10);
 fast.resume(0);
 assert.equal(fast.poll(2000),30);
 assert.equal(fast.poll(2001),0);
});

test('pacing preferences preserve saved rules by default and retain fractional days across pace changes',()=>{
 assert.equal(preferredDayDuration(null,500),500);
 assert.equal(preferredDayDuration(9000,1000),1000);
 assert.equal(preferredDayDuration(2000,1000),2000);
 const clock=new Clock(1000);
 clock.resume(0);
 assert.equal(clock.poll(250),0);
 clock.setDuration(2000);
 assert.equal(clock.partial,500);
 clock.setSpeed(2);
 assert.equal(clock.poll(1000),1);
 clock.pause();
 clock.setDuration(5000);
 clock.resume(3000);
 assert.equal(clock.poll(4000),0);
 clock.setDuration(1000);
 assert.equal(clock.poll(4300),1);
 assert.throws(()=>clock.setDuration(0));
 assert.equal(clock.speed,2);
});

test('new map campaigns use larger stock cohorts; old physical reserves keep their original resolution',()=>{
 const surface={name:'Westmark',source:'FMG full JSON',cellData:geography()};
 const project=newProject({foundation:sourceFoundation([new File([JSON.stringify(source)],'map.json')],surface),surface});
 const fresh=prepareCampaign({project,edits:defaultEdits(),surface});
 assert.equal(fresh.edits.simulation.stockResolutionM,NEW_CAMPAIGN_STOCK_RESOLUTION_M);
 assert.equal(fresh.edits.simulation.stockModel.poolResolutionM,1000);
 const old=command(null,initialize,fresh.world);
 const location=[-1,0],legacy=command(old,{type:'set-resource-stock',lon:location[0],lat:location[1],id:'oak',fraction:.25},fresh.world);
 const key=stockKey(...location,fresh.world.radius,DEFAULT_STOCK_RESOLUTION_M);
 assert.equal(legacy.stocks[key].oak,.25);
 const {stockResolutionM,...v20}=legacy;
 const loaded=restore(JSON.parse(JSON.stringify({...v20,version:20})),fresh.world);
 assert.equal(loaded.stockResolutionM,DEFAULT_STOCK_RESOLUTION_M);
 assert.deepEqual(loaded.stocks,legacy.stocks);
});

test('versioned archive restores the exact snapshot and rejects inconsistent references',async()=>{
 const surface={name:'Westmark',source:'FMG full JSON',cellData:geography()};
 const foundation=sourceFoundation([new File([JSON.stringify(source)],'map.json')],surface);
 const project=newProject({foundation,surface}),edits=defaultEdits();
 const record=prepareCampaign({project,edits,surface,foundation});
 assert.equal(edits.simulation.playerId,null);
 const start=advance(command(edits.simulation,found,record.world),843);
 const original=start.settlements[0];
 const founded=command(start,{type:'update-demographics',settlementId:original.id,
  cohorts:{...original.cohorts,25:(original.cohorts[25]??0)+12}},record.world);
 const town=founded.settlements[0];
 const stocked=founded.inventories[inventoryId(town.id)].goods;
 stocked['oak-logs']=15;stocked.flour=1.375;stocked['iron-ore']=.000124;
 town.catchmentKm=70;
 const [lon,lat]=town.position;
 const position=destination(town.position,300,0,record.world.radius);
 const planned=command(founded,{type:'place-entity',definitionId:'warehouse',position},record.world);
 const support=planned.facilities[0];
 const region={type:'polygon',vertices:[0,90,180,270].map(a=>destination(position,100,a*Math.PI/180,record.world.radius))};
 const operated=command(planned,{type:'place-entity',definitionId:'food-gathering',position,region,supportId:support.id,
  associationMode:'manual',settlementId:town.id,resourceTargets:['apples','blueberries']},record.world);
 const employed=command(operated,{type:'assign-workers',holderId:operated.facilities[1].id,workers:4},record.world);
 const reserved=command(employed,{type:'reserve-goods',inventoryId:inventoryId(town.id),resourceId:'dried-apples',amount:14,purpose:'Test project',requester:{type:'project',id:'test-project'}},record.world);
 const configured=command(reserved,{type:'set-map-view',view:{mode:2,layers:{'cell-boundaries':true,
  'geographic-worksites':false},overlayOpacity:65}},record.world);
 const saved=command(configured,{type:'set-resource-stock',lon,lat,id:'oak',fraction:.62},record.world);
 edits.simulation=saved;
 const archive=await exportArchive(record);
 const result=await importArchive(archive);
 const copy=prepareCampaign({...result,surface});
 assert.deepEqual(copy.edits.simulation,saved);
 assert.deepEqual(restore(JSON.parse(JSON.stringify(saved)),record.world),saved);
 assert.equal(copy.edits.simulation.events.length,3);
 assert.equal(copy.edits.simulation.facilities[0].establishedDay,null);
 assert.equal(copy.edits.simulation.facilities[1].establishedDay,843);
 assert.equal(copy.edits.simulation.facilities[1].supportId,support.id);
 assert.deepEqual(copy.edits.simulation.facilities[1].region,region);
 assert.equal(copy.edits.studio.territory.length,0);
 assert.equal(await result.files[0].text(),JSON.stringify(source));
 for(const corrupt of [s=>s.inventories[inventoryId(town.id)].goods['dried-apples']=-1,s=>s.inventories[inventoryId(town.id)].goods.tools=1.2,s=>s.inventories[inventoryId(town.id)].goods.flour=.0001,s=>s.day=-1,s=>s.events.push(s.events[0]),
  s=>s.version=SIMULATION_VERSION+1,s=>s.random=-1,s=>s.facilities[1].supportId='missing',s=>s.playerId='other',s=>delete s.owners[s.settlements[0].cell],s=>s.assignments[s.facilities[1].id].workers=100000])
 {
  const broken=structuredClone(saved);
  corrupt(broken);
  assert.throws(()=>restore(broken,record.world));
 }
});

test('legacy conversion masks authored and imported inhabitants while retaining original files',async()=>{
 const surface={name:'Legacy',source:'FMG full JSON',cellData:geography()};
 const foundation=sourceFoundation([new File([JSON.stringify(source)],'map.json')],surface);
 const project=newProject({surface,foundation}),edits=defaultEdits();
 edits.studio.territory=[[10,{state:7}]];
 const legacy=await exportArchive({project,edits,foundation});
 const restored=await importArchive(legacy);
 const record=prepareCampaign({...restored,surface});
 const registry=new WorldEntities(null);
 registry.update(surface,projection(record.edits.simulation,false));
 assert.equal(registry.burgs.size,0);
 assert.equal(registry.states.size,0);
 assert.equal(registry.cells.value(0,'culture'),0);
 assert.equal(registry.cells.value(0,'good'),1);
 assert.equal(registry.cells.population(0,6371),0);
 const original=await importArchive(legacy);
 assert.equal(original.edits.simulation,null);
 assert.deepEqual(original.edits.studio.territory,edits.studio.territory);
});

test('GeoJSON land with neighbors can use a verified polygon midpoint',()=>{
 const data=buildCellData({features:[0,1].map(i=>({
  properties:{id:i,neighbors:[1-i],type:'land'},
  geometry:{type:'Polygon',coordinates:[[[i,0],[i+1,0],[i+1,1],[i,1],[i,0]]]}
 }))});
 const world=foundation(data,100);
 const state=command(command(null,initialize,world),{...found,cell:0},world);
 assert.deepEqual(state.settlements[0].position,[.5,.5]);
 assert.deepEqual(Object.keys(state.owners),['0','1']);
});

test('portable backup refuses a lost module or an invalid stock count',async()=>{
 const surface={name:'Island',source:'FMG full JSON',cellData:geography()};
 const foundation=sourceFoundation([new File([JSON.stringify(source)],'map.json')],surface);
 const project=newProject({surface,foundation}),edits=defaultEdits();
 const record=prepareCampaign({project,edits,surface,foundation});
 edits.simulation=command(edits.simulation,found,record.world);
 edits.simulation.inventories[inventoryId(edits.simulation.settlements[0].id)].goods.tools=-1;
 await assert.rejects(exportArchive(record),/inventory/);
 edits.simulation=null;
 await assert.rejects(exportArchive(record),/simulation module/);
});

test('claim expansion cannot cross water or another owner to reach free land',()=>{
 const data=buildCellData({features:[0,1,2,3].map(i=>({
  properties:{id:i,neighbors:[i-1,i+1].filter(n=>n>=0&&n<=3),type:i===2?'lake':'land'},
  geometry:{type:'Polygon',coordinates:[[[i,0],[i+1,0],[i+1,1],[i,1],[i,0]]]}
 }))});
 const world=foundation(data,100),state=command(null,initialize,world);
 assert.deepEqual(claim(world,0,state.rules,{}).ids,[0,1]);
 assert.deepEqual(claim(world,0,state.rules,{1:'other'}).ids,[0]);
});

test('founding recovers a valid site when a source cell center is outside its polygon',()=>{
 const data=geography();
 data.centers.set([179,89],0);
 const world=foundation(data,20);
 const pos=settlementPosition(world.cells,10);
 assert.equal(world.cells.pick(...pos),world.cells.row(10));
 const state=start(world);
 assert.deepEqual(state.settlements[0].position,pos);
 assert.deepEqual(restore(state,world),state);
});
