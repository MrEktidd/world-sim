import assert from 'node:assert/strict';
import test from 'node:test';
import {economicIndex,housingId,workforceSummary} from '../src/simulation/economy.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {availableQuantity,inventoryId} from '../src/simulation/inventory.js';
import {housingReport} from '../src/simulation/production.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

function fixture(){
 const data=buildCellData({features:[0,1].map(id=>({
  properties:{id,type:'land',neighbors:[1-id]},
  geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
 }))});
 const world=foundation(data,1180);
 let state=command(null,{type:'initialize',id:'housing-acceptance',seed:83},world);
 const run=(type,payload={})=>state=command(state,{type,...payload},world);
 run('found',{cell:0,nation:'Banks',capital:'Haven',color:'#79ac91'});
 const capital=state.settlements[0].id;
 const town=id=>state.settlements.find(t=>t.id===id);
 const report=id=>housingReport(state,town(id),world.radius);
 const tick=(days=1)=>state=advanceCampaign(state,days,world);
 const until=(label,ready,maxDays=7)=>{
  for(let day=0;day<maxDays&&!ready();day++)tick();
  assert.ok(ready(),label);
 };
 const reload=()=>{
  const saved=JSON.parse(JSON.stringify(state));
  state=restore(saved,world);
  assert.deepEqual(state,saved);
 };
 const at=(id,meters,bearing=0)=>destination(town(id).position,meters,bearing,world.radius);
 const inventory=id=>state.inventories[inventoryId(id)];
 const goods=(id,good)=>inventory(id).goods[good]??0;
 const free=(id,good)=>availableQuantity(inventory(id),good);
 const staff=(id,workers)=>run('assign-workers',{holderId:housingId(id),workers});
 const queue=settlementId=>run('queue-housing',{settlementId});
 const cancel=settlementId=>run('cancel-housing',{settlementId});
 const store=(id,resourceId,amount)=>run('deposit-goods',{inventoryId:inventoryId(id),resourceId,amount});
 const workforce=id=>workforceSummary(state,town(id));
 return {run,town,report,tick,until,reload,at,inventory,goods,free,staff,queue,cancel,store,capital,workforce,
  get state(){return state;}};
}

test('Preparation reserves actual logs; cancel before construction returns them and frees the builders',()=>{
 const f=fixture(),id=f.capital;
 const original=f.report(id).capacity,stock=f.goods(id,'pine-logs');
 const freeWorkers=f.workforce(id).unassigned;
 f.queue(id);
 assert.throws(()=>f.queue(id),'A town cannot order a second housing expansion at the same time');
 assert.throws(()=>f.staff(id,5),'The expected maximum is four builders');
 f.tick();
 assert.equal(f.report(id).capacity,original);
 assert.equal(f.report(id).project.hours,0);
 assert.equal(f.goods(id,'pine-logs'),stock);
 assert.equal(f.free(id,'pine-logs'),stock-2,'Queued housing holds two physical logs');
 assert.equal(f.town(id).housingProject.holds.length,1);
 f.staff(id,1);
 assert.equal(f.workforce(id).unassigned,freeWorkers-1);
 f.reload();
 f.cancel(id);
 assert.equal(f.town(id).housingProject,undefined);
 assert.equal(f.workforce(id).unassigned,freeWorkers);
 assert.equal(f.goods(id,'pine-logs'),stock);
 assert.equal(f.free(id,'pine-logs'),stock);
 assert.equal(f.report(id).capacity,original);
 f.reload();
});

test('An over-capacity outpost builds only after physical logistics, and resumes work after reopening',()=>{
 const f=fixture(),capital=f.capital;
 const initialCapacity=f.report(capital).capacity;
 f.run('place-entity',{definitionId:'settlement',position:f.at(capital,7000,Math.PI/2),name:'Upland'});
 const outpost=f.state.settlements.at(-1).id;
 f.run('send-founders',{originId:capital,destinationId:outpost,population:22,foodDays:7});
 assert.equal(f.report(capital).capacity,initialCapacity);
 assert.equal(f.report(outpost).capacity,8,'New outposts keep their starter camp capacity when populated');
 assert.equal(f.report(outpost).unhoused,14,'It is possible to found and manage a crowded camp');
 const workforce=f.workforce(outpost).unassigned;
 f.run('place-entity',{definitionId:'stockpile',settlementId:outpost,position:f.at(outpost,175)});
 const stockpile=f.state.facilities.at(-1).id;
 // Fixture: one log left at an existing linked store, not enough to build.
 f.store(stockpile,'oak-logs',1);
 f.queue(outpost);
 f.staff(outpost,1);
 assert.equal(f.workforce(outpost).unassigned,workforce-1);
 assert.equal(economicIndex(f.state).holders.get(housingId(outpost)).settlementId,outpost);
 const startingPine=f.goods(capital,'pine-logs');
 f.tick(2);
 assert.equal(f.report(outpost).project.hours,0);
 assert.equal(f.report(outpost).capacity,8);
 assert.equal(f.goods(stockpile,'oak-logs'),1);
 assert.equal(f.goods(capital,'pine-logs'),startingPine,'No remote logs claimed or consumed');
 assert.equal(f.state.assignments[housingId(capital)],undefined);
 assert.equal(f.state.facilities.length,1,'Housing adds no facility or map node');

 f.run('configure-route',{originId:capital,destinationId:outpost,resourceId:'pine-logs',
  targetLoad:1,stockTarget:1,workers:2});
 f.until('The pine log leaves the capital physically',()=>f.state.transportRoutes[0].trip?.cargo===1);
 assert.equal(f.goods(capital,'pine-logs'),startingPine-1);
 assert.equal(f.goods(outpost,'pine-logs'),0);
 assert.equal(f.report(outpost).project.hours,0,'Cargo on the trail cannot start construction');
 f.run('pause-route',{id:f.state.transportRoutes[0].id,paused:true});
 f.reload();
 f.until('One crew starts when the arriving log is usable',()=>f.report(outpost).project.hours>0);
 assert.equal(f.report(outpost).capacity,8,'In-progress shelter provides no places until completion');
 assert.equal(f.goods(stockpile,'oak-logs'),0);
 assert.equal(f.goods(outpost,'pine-logs'),0);
 const paidTotals=()=>{
  const consumed=f.state.transactions.filter(row=>row.operation==='consume-reservation'&&
   row.source?.settlementId===outpost&&['oak-logs','pine-logs'].includes(row.resourceId));
  return Object.fromEntries(consumed.map(row=>[row.resourceId,consumed.filter(tx=>tx.resourceId===row.resourceId)
   .reduce((sum,tx)=>sum+tx.amount,0)]));
 };
 assert.deepEqual(paidTotals(),{'pine-logs':1,'oak-logs':1},'The builder consumes one local log of each species');
 const hours=f.report(outpost).project.hours;
 assert.ok(hours>0&&hours<24);
 f.reload();
 f.staff(outpost,0);
 f.tick();
 assert.equal(f.report(outpost).project.hours,hours,'No builders means no progress');
 f.staff(outpost,1);
 f.until('Completed shelter becomes available',()=>f.report(outpost).capacity===20);
 assert.equal(f.report(outpost).unhoused,2);
 assert.equal(f.report(capital).capacity,initialCapacity);
 assert.equal(f.goods(capital,'pine-logs'),startingPine-1);
 assert.deepEqual(paidTotals(),{'pine-logs':1,'oak-logs':1},'Save and completion cannot repeat consumption');
 assert.equal(f.workforce(outpost).unassigned,workforce,'Builders return to the local workforce on completion');
 assert.equal(f.town(outpost).housingProject,undefined);
 assert.equal(f.state.facilities.length,1);
 f.reload();
});
