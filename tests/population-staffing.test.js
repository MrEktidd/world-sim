import {command} from '../src/simulation/engine.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {geographicDefinitions} from '../src/definitions/geographic.js';
import {defaultLaborPolicy,earlyTribe} from '../src/definitions/scenarios.js';
import {economicCommand,labourCategories,workforceReport,initialEconomy,nationalEconomy,validEconomy,workforceSummary} from '../src/simulation/economy.js';
import {makeInventory,inventoryId} from '../src/simulation/inventory.js';
import {reconcileArrivedStaffing,reconcilePopulationStaffing} from '../src/simulation/population-staffing.js';
import {advanceTransport,dispatchTransport,transportCommand,validTransport} from '../src/simulation/transport.js';

const billets='pine-billets';
const world={radius:1000};
const trail=(world,from,to)=>({points:[from,to],distanceM:12000,effortM:27000});
const [a,b]=['a','b'].map((id,i)=>({id,name:id,definitionId:'settlement',ownerId:'owner',position:[i*.1,0],
 cohorts:{30:20},housing:20}));
const aid=inventoryId('a'),bid=inventoryId('b');
const initial=()=>({...initialEconomy(),day:0,random:1,playerId:'owner',settlements:[a,b],
 laborPolicy:{...defaultLaborPolicy},nations:[{id:'owner',knowledge:[...earlyTribe.knowledge]}],facilities:[],transportRoutes:[],events:[],
 inventories:{[aid]:{...makeInventory(a,'settlement'),goods:{[billets]:100}},[bid]:makeInventory(b,'settlement')}});
const configure=(state,patch={})=>transportCommand(state,{type:'configure-route',originId:a.id,destinationId:b.id,
 resourceId:billets,workers:2,targetLoad:50,...patch},world,n=>['r'+n,n+1],trail);
const age=(state,cohorts)=>({...state,settlements:[{...state.settlements[0],cohorts},b]});
const travel=state=>{
 const before={...state,day:state.day+1};
 return reconcileArrivedStaffing(before,advanceTransport(before,world));
};

test('continued trips may exceed working-age pool but never expand or immediately depart again',()=>{
 const embarked=dispatchTransport(configure(initial()),world);
 const loaded=embarked.transportRoutes[0].trip.cargo;
 assert.ok(loaded>0);
 assert.equal(reconcilePopulationStaffing(embarked).state,embarked,'normal labour changes allocate no new state');
 const state=age(embarked,{70:2,11:2});
 const kept=reconcilePopulationStaffing(state);
 assert.equal(kept.state,state);
 assert.equal(kept.cuts.size,0);
 const cloned=JSON.parse(JSON.stringify(state));
 const report=workforceReport(cloned,cloned.settlements[0]);
 assert.deepEqual(report.categories.map(c=>[c.id,c.workers]),[['logistics',2]]);
 assert.equal(nationalEconomy(cloned).overcommitted,2);
 assert.throws(()=>economicCommand(cloned,{type:'assign-workers',holderId:'r1',workers:0}),/Committed until return/);
 assert.equal(cloned.transportRoutes[0].trip.cargo,loaded);
 assert.ok(validTransport(cloned));
 assert.ok(validEconomy(cloned));
 assert.deepEqual(workforceSummary(cloned,cloned.settlements[0]),{
  population:4,eligible:0,assigned:2,activeCarriers:2,overcommitted:2,unassigned:0});
 assert.equal(nationalEconomy(cloned).unassigned,20,'other settlements do not absorb the retirement deficit');
 assert.throws(()=>configure(cloned,{workers:1}),/unassigned/);
 const paused=transportCommand(cloned,{type:'pause-route',id:'r1',paused:true},world,()=>null,trail);
 assert.equal(paused.transportRoutes[0].trip.cargo,loaded);
 let returning=travel(travel(cloned).state).state;
 assert.equal(returning.transportRoutes[0].trip.phase,'returning');
 assert.equal(returning.inventories[bid].goods[billets],loaded);
 const home=travel(travel(returning).state);
 assert.equal(home.cuts.get('a').released,2);
 assert.equal(travel(home.state).cuts.size,0);
 assert.equal(nationalEconomy(home.state).activeCarriers,0);
 assert.equal(home.state.transportRoutes[0].trip,null);
 assert.equal(home.state.transportRoutes[0].workers,0);
 assert.equal(home.state.transportRoutes[0].status,'no-crew');
 assert.equal(dispatchTransport(home.state,world),home.state);
 assert.ok(validTransport(home.state));
 assert.ok(validEconomy(home.state));
});

test('release non-food idle crews and jobs before farms, deterministically',()=>{
 let state=configure(configure(initial(),{workers:2}),{workers:3,resourceId:'dried-apples',targetLoad:20});
 const site=(id,definitionId,targets=[])=>({id,name:id,definitionId,lifecycle:'established',ownerId:'owner',settlementId:'a',region:{type:'circle',radiusM:100},resourceTargets:targets});
 const lumber=site('lumber','wood-gathering',['oak']),farm={...site('farm','farm'),farming:{cropId:'barley'}};
 state={...state,facilities:[farm,lumber],assignments:{
  farm:{settlementId:'a',workers:4},lumber:{settlementId:'a',workers:4}}};
 const result=reconcilePopulationStaffing(age(state,{30:8}));
 assert.equal(result.state.transportRoutes.find(route=>route.resourceId===billets).workers,0);
 assert.equal(result.state.transportRoutes.find(route=>route.resourceId==='dried-apples').workers,3);
 assert.equal(result.state.assignments.farm.workers,4);
 assert.equal(result.state.assignments.lumber.workers,1);
 assert.deepEqual(result.cuts.get('a'),{released:5,routes:1,workplaces:1,lostShipments:0,details:[
  {id:'r1',type:'route',name:'pine billets route',workers:2},{id:'lumber',type:'workplace',name:'lumber',workers:3}]});
 const reversed={...state,transportRoutes:state.transportRoutes.toReversed(),facilities:state.facilities.toReversed()};
 assert.deepEqual(reconcilePopulationStaffing(age(reversed,{30:8})).cuts,result.cuts);
});

test('crew losses conserve cargo and route state, including total origin collapse',()=>{
 const embarked=dispatchTransport(configure(initial()),world);
 const loaded=embarked.transportRoutes[0].trip.cargo;
 const partiallyLost=reconcilePopulationStaffing(age(embarked,{70:1}));
 const route=partiallyLost.state.transportRoutes[0];
 assert.equal(route.workers,1);
 assert.equal(route.trip.phase,'outbound');
 assert.ok(route.trip.cargo>0&&route.trip.cargo<loaded);
 assert.equal(partiallyLost.cuts.get('a').lostShipments,1);
 const loss=partiallyLost.state.transactions.find(entry=>entry.reason==='loss');
 assert.equal(loss.amount+route.trip.cargo,loaded);
 assert.equal(loss.from,'cargo:r1');
 assert.ok(validTransport(structuredClone(partiallyLost.state)));
 assert.ok(validEconomy(structuredClone(partiallyLost.state)));

 const collapsed=reconcilePopulationStaffing(age(embarked,{}));
 const cancelled=collapsed.state.transportRoutes[0];
 assert.equal(cancelled.workers,0);
 assert.equal(cancelled.trip,null);
 assert.equal(cancelled.paused,true);
 assert.equal(collapsed.state.transactions.find(entry=>entry.reason==='loss').amount,loaded);
 assert.equal(collapsed.state.events.at(-1).type,'transport-loss');
 assert.ok(validTransport(structuredClone(collapsed.state)));
 assert.ok(validEconomy(structuredClone(collapsed.state)));
 const after=travel(travel(collapsed.state).state).state;
 assert.equal(after.inventories[bid].goods[billets],undefined);
 assert.equal(after.inventories[aid].goods[billets]+loaded,100);
});

test('retention breaks ties after food protection and never affects shipment priority',()=>{
 const site=(id,definitionId,resourceTargets)=>({id,definitionId,resourceTargets,ownerId:'owner',settlementId:'a',lifecycle:'established'});
 const state={...configure(initial()),facilities:[site('x','wood-gathering',['oak']),site('y','food-gathering',['apples'])],
  assignments:{x:{settlementId:'a',workers:2},y:{settlementId:'a',workers:2}},worksiteActivity:{x:{trip:{good:billets}}}};
 const keep=economicCommand(state,{type:'set-retention',holderId:'r1',retention:'high'});
 const competition=configure(keep,{priority:'high',workers:3,targetLoad:75});
 const opposite=economicCommand(competition,{type:'set-retention',holderId:'r2',retention:'low'});
 const cargo=snapshot=>dispatchTransport(snapshot,world).transportRoutes.map(route=>route.trip?.cargo);
 assert.deepEqual(cargo(opposite),cargo(competition));
 assert.ok(cargo(opposite)[1]>cargo(opposite)[0]);
 assert.equal(keep.transportRoutes[0].priority,state.transportRoutes[0].priority);
 assert.deepEqual(workforceReport(keep,a).categories.map(c=>c.workers),[2,2,2]);
 assert.equal(reconcilePopulationStaffing(age(keep,{30:4})).state.assignments.x,undefined);
 assert.equal(economicCommand(keep,{type:'update-demographics',settlementId:'a',cohorts:{30:4}}).assignments.x,undefined);
 assert.equal(reconcilePopulationStaffing(age(keep,{30:2})).state.assignments.y.workers,2);
 const move={type:'reassign-workers',fromHolderId:'r1',holderId:'x',workers:1};
 const moved=economicCommand(keep,move);
 assert.equal(moved.assignments.x.workers,3);
 assert.equal(moved.transportRoutes[0].workers,1);
 const active=dispatchTransport(keep,world);
 const prior=structuredClone(active);
 assert.throws(()=>economicCommand(active,move),/Committed until return/);
 assert.deepEqual(active,prior);
});

test('hours follow workers through an idle route and a foreign town cannot take them',()=>{
 const site=(id,settlementId)=>({id,settlementId,ownerId:'owner',definitionId:'wood-gathering',lifecycle:'established'});
 const state={...configure(initial()),facilities:[site('x','a'),site('y','a'),site('z','b')],
  assignments:{x:{settlementId:'a',workers:2}},worksiteLabour:{day:0,hours:{a:16},crews:{x:16},idle:{}}};
 const move=(current,fromHolderId,holderId,workers)=>command(current,{type:'reassign-workers',fromHolderId,holderId,workers},world);
 const combined=move(state,'x','r1',2);
 assert.equal(combined.transportRoutes[0].workers,4);
 assert.deepEqual(combined.worksiteLabour.crews,{r1:16});
 assert.throws(()=>move(combined,'r1','z',1),/same settlement/);
 const split=move(combined,'r1','y',2);
 assert.deepEqual(split.worksiteLabour.crews,{r1:8,y:8});
 assert.equal(workforceSummary(split,a).assigned,4);
 assert.equal(workforceSummary(split,b).assigned,0);
});

test('manual edits and aging share low-first retention and stable ties within the same job class',()=>{
 const ids=['job-z','job-x','job-a'];
 const facilities=ids.map(id=>({id,name:id,definitionId:'wood-gathering',
  settlementId:'a',ownerId:'owner',lifecycle:'established'}));
 const base={...initial(),facilities,assignments:Object.fromEntries(ids.map(id=>[id,{settlementId:'a',workers:2}]))};
 const retain=(state,holderId,retention)=>economicCommand(state,{type:'set-retention',holderId,retention});
 const configured=retain(retain(base,'job-z','low'),'job-a','high');
 for(const [state,count,expected] of [
  [base,4,{'job-x':2,'job-z':2}],
  [retain(base,'job-z','high'),4,{'job-x':2,'job-z':2}],
  [configured,3,{'job-a':2,'job-x':1}],
  [configured,1,{'job-a':1}]
 ]){
  const cohorts={30:count};
  const counts=snapshot=>Object.fromEntries(Object.entries(snapshot.assignments).map(([id,job])=>[id,job.workers]));
  assert.deepEqual(counts(reconcilePopulationStaffing(age(state,cohorts)).state),expected);
  assert.deepEqual(counts(economicCommand(state,{type:'update-demographics',settlementId:'a',cohorts})),expected);
 }
});

test('every staffed geographic definition declares a visible workforce category',()=>{
 const categories=new Set(labourCategories.filter(([id])=>id!=='other').map(([id])=>id));
 const facilities=[...geographicDefinitions.values()].filter(def=>def.staffing).map(def=>{
  assert.ok(categories.has(def.labourCategory),def.id+' needs a workforce category');
  return {id:def.id,name:def.name,definitionId:def.id,ownerId:'owner',settlementId:'a',lifecycle:'established'};
 });
 const state={...initial(),facilities};
 const jobs=workforceReport(state,a).categories.flatMap(category=>category.jobs);
 assert.deepEqual(jobs.map(job=>job.site.id).sort(),facilities.map(site=>site.id).sort());
 assert.equal(jobs.find(job=>job.site.id==='quarry')?.status,'Research the worksite technology first');
});
