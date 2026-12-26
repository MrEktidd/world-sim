import test from 'node:test';
import assert from 'node:assert/strict';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {commercialDemandTargets,reviewCommercialProduction} from '../src/simulation/commercial-production.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';
import {inventoryId} from '../src/simulation/inventory.js';

function fixture(){
 const world=foundation(buildCellData({features:[0,1].map(id=>({properties:{id,type:'land',neighbors:[1-id]},geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}}))}),1180);
 let state=command(null,{type:'initialize',id:'commerce-orders',seed:17},world);
 const run=(type,args)=>state=command(state,{type,...args},world);
 run('configure-scenario',{scenario:{...state.scenario,foodDays:100,logs:40,stone:85}});
 run('found',{cell:0,nation:'Vale',capital:'Haven',color:'#79ac91',rivals:0});
 const town=()=>state.settlements[0],store=inventoryId(town().id);
 const build=bearing=>{run('place-entity',{definitionId:'woodworking-shelter',position:destination(town().position,150,bearing,world.radius)});
  const id=state.facilities.at(-1).id;run('queue-construction',{id});run('assign-workers',{holderId:id,workers:2});return id;};
 const tick=days=>state=advanceCampaign(state,days,world);
 const review=obligations=>state=reviewCommercialProduction(state,world,town(),town().commerceProduction,obligations,command);
 const setPolicy=(enabled,releaseIdle)=>run('commerce-production-policy',{townId:town().id,enabled,releaseIdle,keepFree:4});
 const exportTarget=(resourceId,amount)=>run('commerce-export-target',{townId:town().id,resourceId,amount});
 return {world,town,run,build,tick,review,setPolicy,exportTarget,store,get state(){return state;},site:id=>state.facilities.find(s=>s.id===id),
  roundTrip(){const saved=JSON.parse(JSON.stringify(state));state=restore(saved,world);assert.deepEqual(state,saved);}};
}

test('contract, export and household needs combine without reserving or double-counting goods',()=>{
 const f=fixture(),id=f.town().id;
 f.run('set-economic-plan',{townId:id,resourceId:'pine-planks',amount:2});
 f.exportTarget('pine-planks',4);
 const obligations=[{originId:id,good:'pine-planks',amount:6,interval:30,due:f.state.day+1}];
 const target=commercialDemandTargets(f.state,f.town(),obligations).get('pine-planks');
 assert.deepEqual(target,{id:'pine-planks',target:8,local:0,foreign:6,exports:4});
 assert.ok(commercialDemandTargets(f.state,f.town(),[]).get('housewares').local>0);
 assert.throws(()=>f.run('commerce-production-policy',{townId:id,enabled:false,releaseIdle:true,keepFree:4}));
 assert.throws(()=>f.exportTarget('pine-planks',-1));
 f.roundTrip();
});

test('opt-in commercial workshop orders prepare contract stock, release idle workers and resume when demand changes',()=>{
 const f=fixture(),siteId=f.build(0);
 f.tick(4);f.setPolicy(true,true);
 const deal=amount=>[{originId:f.town().id,good:'pine-planks',amount,interval:30,due:f.state.day+1}];
 f.review(deal(6));
 assert.equal(f.site(siteId).orders[0].commercialDemand,true);
 assert.equal(f.site(siteId).orders[0].target,6);
 f.tick(5);assert.ok(f.state.inventories[f.store].goods['pine-planks']>=6);
 f.review(deal(6));
 assert.equal(f.state.assignments[siteId]?.workers??0,0,'covered commercial order may release crew');
 f.review(deal(18));
 assert.ok(f.state.assignments[siteId]?.workers>0,'reassign only free workers when demand resumes');
 assert.equal(f.site(siteId).orders[0].target,18);
 f.tick(1);assert.ok(f.site(siteId).batch,'a funded batch is underway');
 const paid=f.site(siteId).batch,logs=f.state.inventories[f.store].goods['pine-logs'];
 f.setPolicy(false,false);
 assert.equal(f.site(siteId).orders,undefined);
 assert.equal(f.site(siteId).batch.hours,paid.hours);
 assert.equal(f.state.inventories[f.store].goods['pine-logs'],logs);
 f.roundTrip();f.tick(3);assert.ok(!f.site(siteId).batch);
});

test('commercial delegation never rewrites manually selected workshop orders',()=>{
 const f=fixture(),siteId=f.build(0);f.tick(4);
 f.run('production-order',{id:siteId,action:'add',recipeId:'saw-pine',mode:'maintain',target:6});
 f.setPolicy(true,true);f.exportTarget('pine-planks',18);f.review([]);
 assert.equal(f.site(siteId).orders[0].target,6);
 assert.equal(f.site(siteId).orders[0].commercialDemand,undefined);
 f.setPolicy(false,false);assert.equal(f.site(siteId).orders.length,1);
});

test('blocked managed work returns idle crews until actual inputs arrive, without dropping the order',()=>{
 const f=fixture(),siteId=f.build(0);f.tick(4);
 const logs=f.state.inventories[f.store].goods['pine-logs'];
 f.run('withdraw-goods',{inventoryId:f.store,resourceId:'pine-logs',amount:logs,reason:'consumption'});
 f.setPolicy(true,true);
 const deal=[{originId:f.town().id,good:'pine-planks',amount:6,interval:30,due:f.state.day+1}];
 f.review(deal);
 assert.ok(f.site(siteId).orders.some(o=>o.recipeId==='saw-pine'&&o.commercialDemand));
 f.review(deal);
 assert.equal(f.state.assignments[siteId]?.workers??0,0,'No ready or paid work: blocked managed crew must be released');
 assert.equal(f.site(siteId).orders.find(o=>o.recipeId==='saw-pine').target,6);
 const previous=f.state;
 for(let i=0;i<3;i++)f.review(deal);
 assert.equal(f.state.assignments[siteId]?.workers??0,0,'Repeated blocked reviews do not commit any staffing');
 assert.deepEqual(f.state.assignments,previous.assignments,'No committed staffing changes');
 assert.deepEqual(f.state.worksiteLabour,previous.worksiteLabour,'No labour consumed by readiness previews');
 assert.deepEqual(f.state.transactions,previous.transactions,'No input or output moves during readiness previews');
 f.run('deposit-goods',{inventoryId:f.store,resourceId:'pine-logs',amount:2});
 f.review(deal);assert.ok(f.state.assignments[siteId]?.workers>0);
 f.tick(1);assert.ok(f.site(siteId).batch);
 f.review(deal);assert.ok(f.state.assignments[siteId]?.workers>0,'Paid batch keeps its crew');
 f.roundTrip();
});

test('a ready alternative prevents release and manual blocked orders keep their crew',()=>{
 const f=fixture(),siteId=f.build(0);f.tick(4);
 f.setPolicy(true,true);
 const deal=[{originId:f.town().id,good:'pine-planks',amount:6,interval:30,due:f.state.day+1}];
 f.review(deal);
 // Remove saw inputs, then let the first automatic housewares order be
 // proposed while neither recipe can operate.
 f.run('withdraw-goods',{inventoryId:f.store,resourceId:'pine-logs',amount:f.state.inventories[f.store].goods['pine-logs'],reason:'consumption'});
 f.review(deal);f.review(deal);
 assert.ok(f.site(siteId).orders.some(o=>o.recipeId==='weave-baskets'));
 f.run('deposit-goods',{inventoryId:f.store,resourceId:'birch-planks',amount:1});
 f.review(deal);f.review(deal);
 assert.ok(f.site(siteId).orders.some(o=>o.recipeId==='carve-housewares'));
 // Once the ready alternative exists, even a blocked priority order must not
 // release the worker. An initially released crew may be reclaimed on review.
 f.review(deal);
 assert.ok(f.state.assignments[siteId]?.workers>0);
 f.tick(1);assert.ok(f.site(siteId).batch);
 const g=fixture(),manual=g.build(0);g.tick(4);
 g.run('withdraw-goods',{inventoryId:g.store,resourceId:'pine-logs',amount:g.state.inventories[g.store].goods['pine-logs'],reason:'consumption'});
 g.run('production-order',{id:manual,action:'add',recipeId:'saw-pine',mode:'maintain',target:6});
 g.setPolicy(true,true);g.review([]);g.review([]);
 assert.ok(g.state.assignments[manual]?.workers>0,'Manual blocked work is not controlled by commercial delegation');
});
