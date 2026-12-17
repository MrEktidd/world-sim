import {test} from 'node:test';
import assert from 'node:assert/strict';
import {populationRules} from '../src/definitions/population.js';
import {isMonthBoundary} from '../src/simulation/clock.js';
import {initializePopulationDynamics,synchronizePopulationDynamics,samplePopulationMeals,advancePopulationMonth,
 recordPopulationStaffing,validPopulationDynamics,populationSummary} from '../src/simulation/population.js';

const town=(id,cohorts)=>({id,cohorts,ownerId:'nation'});
const fixture=(cohorts={0:8,15:12,25:45,40:40,64:9,75:6})=>initializePopulationDynamics({
 day:0,seed:56789,playerId:'nation',settlements:[town('parent',cohorts)],meals:{},
 laborPolicy:{minimumAge:16,schoolLeavingAge:12,retirementAge:65}
});
const total=table=>Object.values(table).reduce((s,n)=>s+n,0);
const step=(state,days=1,shortfall=0)=>{
 let next=state;
 for(let i=0;i<days;i++){
  const day=next.day+1,meals=Object.fromEntries(next.settlements.map(town=>{
   const demand=total(town.cohorts);
   return [town.id,{day,demand,shortfall:demand*shortfall}];
  }));
  next=samplePopulationMeals({...next,day,meals});
  if(isMonthBoundary(day))next=advancePopulationMonth(next);
 }
 return next;
};

test('monthly ages initialize without changing any whole-age projections',()=>{
 const snapshot={...fixture(),populationDynamics:undefined};
 const hydrated=initializePopulationDynamics(snapshot);
 assert.strictEqual(hydrated.settlements,snapshot.settlements);
 assert.ok(validPopulationDynamics(hydrated));
 assert.equal(total(hydrated.populationDynamics.parent.ages),120);
 assert.ok(Object.keys(hydrated.populationDynamics.parent.ages).length>6);
});

test('founders retain exact monthly age buckets in both settlements',()=>{
 const before=fixture({0:8,18:12,44:3});
 const next={...before,settlements:[town('parent',{0:6,18:8,44:1}),town('outpost',{0:2,18:4,44:2})]};
 const moved=synchronizePopulationDynamics(before,next,{originId:'parent',destinationId:'outpost'});
 assert.ok(validPopulationDynamics(moved));
 for(const [month,people] of Object.entries(before.populationDynamics.parent.ages))
  assert.equal((moved.populationDynamics.parent.ages[month]??0)+(moved.populationDynamics.outpost.ages[month]??0),people);
 assert.equal(populationSummary(moved).population,23);
});

test('aging crossings count actual workers leaving and entering',()=>{
 let state=fixture({15:20,64:20});
 state={...state,populationDynamics:{parent:{...state.populationDynamics.parent,ages:{191:20,779:20}}}};
 state=step(state,30);
 const row=populationSummary(state,'parent').latest;
 assert.ok(row.enteredWorkforce>15);
 assert.ok(row.leftWorkforce>15);
 assert.equal(row.workforceDelta,row.workersGained-row.workersLost);
 assert.ok(validPopulationDynamics(state));
});

test('one brief shortage is recoverable; sustained shortages eventually cause direct losses',()=>{
 const baseline=fixture();
 const brief=step(step(baseline,6,1),24,0);
 assert.equal(populationSummary(brief).latest.hungerDeaths,0);
 assert.equal(populationSummary(brief).hardshipStatus,'stable');
 const starved=step(baseline,120,1);
 const bad=populationSummary(starved);
 assert.equal(bad.hardshipStatus,'severe');
 assert.ok(bad.history.some(row=>row.hungerDeaths>0));
 assert.ok(bad.population<populationSummary(step(baseline,120)).population);
 const recovering=step(starved,10);
 assert.equal(populationSummary(recovering).hardshipStatus,'recovering');
 assert.equal(populationSummary(step(recovering,100)).hardshipStatus,'stable');
 assert.ok(validPopulationDynamics(starved));
});

test('persistent moderate shortages build hardship without directly causing hunger deaths',()=>{
 const moderate=step(fixture(),120,.3);
 const report=populationSummary(moderate);
 assert.ok(report.hardship>report.nutritionThresholds.fertility);
 assert.equal(report.hardshipStatus,'strained');
 assert.ok(report.history.every(row=>row.hungerDeaths===0));
 const recovered=populationSummary(step(moderate,120,.05));
 assert.equal(recovered.hardship,0);
 assert.equal(recovered.hardshipStatus,'stable');
 assert.ok(recovered.history.every(row=>row.hungerDeaths===0));
});

test('history remains bounded, ledger balances, and JSON reload does not change seeded outcomes',()=>{
 const baseline=fixture();
 const start=step(baseline,1500);
 const restored=JSON.parse(JSON.stringify(start));
 const due=step(restored,2400);
 assert.deepEqual(due,step(baseline,3900));
 const report=populationSummary(due);
 assert.equal(report.history.length,populationRules.historyMonths);
 assert.ok(report.history.some(row=>row.births>0));
 assert.ok(report.history.some(row=>row.naturalDeaths>0));
 assert.ok(report.history.every(row=>row.populationBefore+row.births-row.naturalDeaths-row.hungerDeaths===row.population));
 assert.ok(validPopulationDynamics(due));
});

test('collapse cannot invent housing, workers or new residents',()=>{
 const start=fixture({120:1});
 const forced={...start,populationDynamics:{parent:{...start.populationDynamics.parent,ages:{1451:1}}}};
 const ended=step(forced,720);
 assert.deepEqual(ended.settlements[0].cohorts,{});
 assert.equal(populationSummary(ended).workforce,0);
 assert.ok(validPopulationDynamics(ended));
});

test('staffing notes accumulate same-day entries and are replaced by later reductions',()=>{
 const initial=fixture();
 const cut={released:2,routes:1,workplaces:1,lostShipments:0,details:[{id:'route',type:'route',workers:2}]};
 const once=recordPopulationStaffing(initial,new Map([['parent',cut]]));
 const twice=recordPopulationStaffing(once,new Map([['parent',cut]]));
 assert.equal(populationSummary(twice).lastStaffing.released,4);
 const later=recordPopulationStaffing({...twice,day:1},new Map([['parent',cut]]));
 assert.equal(populationSummary(later,'parent').lastStaffing.released,2);
 assert.ok(validPopulationDynamics(later));
});
