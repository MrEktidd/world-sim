import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceCampaign,command,restore,SIMULATION_VERSION} from '../src/simulation/engine.js';
import {aggregateCohorts,cohortTotal} from '../src/simulation/demographics.js';
import {workforceSummary} from '../src/simulation/economy.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {populationSummary,validPopulationDynamics} from '../src/simulation/population.js';
import {buildCellData} from '../src/world/cell-data.js';
import {registry} from '../src/resources/registry.js';
import {starterFood} from '../src/resources/goods.js';

const MONTH=30,YEAR=12*MONTH;
const hunger=registry.definitions.get(starterFood).components.food.hunger;
const clone=state=>JSON.parse(JSON.stringify(state));
const at=(state,id)=>state.settlements.find(town=>town.id===id);
const stock=(state,id)=>state.inventories[inventoryId(id)].goods[starterFood]??0;
const count=(state,id)=>cohortTotal(at(state,id).cohorts);

function fixture(seed=37){
 const coords=[[-.08,-.08],[.08,-.08],[.08,.08],[-.08,.08],[-.08,-.08]];
 const data=buildCellData({features:[34,99].map((id,i)=>({properties:{id,type:'land',height:25,neighbors:[i?34:99]},
  geometry:{type:'Polygon',coordinates:[coords.map(([x,y])=>[x+i*.16,y])]}}))});
 const world=foundation(data,1180);
 const act=(state,input)=>command(state,input,world);
 const state=act(act(null,{type:'initialize',seed,id:'living-settlement'}),
  {type:'found',nation:'River League',color:'#456789',capital:'Haven',cell:34});
 const id=state.settlements[0].id;
 const tick=(state,days)=>advanceCampaign(state,days,world);
 const reload=state=>restore(clone(state),world);
 const feed=(state,days,town=id)=>{
  const need=Math.ceil(count(state,town)*days/hunger);
  const amount=Math.max(0,need-stock(state,town));
  return amount?act(state,{type:'deposit-goods',inventoryId:inventoryId(town),resourceId:starterFood,amount}):state;
 };
 const fast=(state,days,town=id)=>{
  const amount=stock(state,town);
  if(amount)state=act(state,{type:'withdraw-goods',inventoryId:inventoryId(town),resourceId:starterFood,amount});
  return tick(state,days);
 };
 const secure=(state,days)=>{
  while(days>0){
   const batch=Math.min(days,MONTH-state.day%MONTH);
   state=tick(feed(state,batch),batch);
   assert.equal(state.meals[id].shortfall,0);
   days-=batch;
  }
  return state;
 };
 return {world,state,id,act,tick,reload,feed,fast,secure};
}

function checkDemography(state,id){
 const town=at(state,id),report=populationSummary(state,town);
 assert.ok(validPopulationDynamics(state));
 assert.equal(report.population,cohortTotal(town.cohorts));
 assert.equal(report.workforce,workforceSummary(state,town).eligible);
 assert.ok(report.history.length<=120);
 let day=0;
 for(const event of report.history){
  assert.ok(event.day>day&&event.day<=state.day&&event.day%MONTH===0);
  day=event.day;
  for(const column of ['populationBefore','population','births','naturalDeaths','hungerDeaths','workforce','workforceBefore'])
   assert.ok(Number.isSafeInteger(event[column])&&event[column]>=0,column+' was not a whole resident');
  assert.equal(event.populationBefore+event.births-event.naturalDeaths-event.hungerDeaths,event.population);
  assert.equal(event.workforce-event.workforceBefore,event.workforceDelta);
 }
 if(report.history.length)assert.deepEqual(report.latest,report.history.at(-1));
 return report;
}

test('a fed 120-person campaign changes over ten years and keeps a bounded, conservative ledger',()=>{
 const f=fixture();
 assert.equal(count(f.state,f.id),120);
 const healthy=f.secure(f.state,10*YEAR);
 const report=checkDemography(healthy,f.id);
 assert.equal(report.history.length,120);
 assert.ok(report.history.some(row=>row.births>0),'a small settlement did not round all births away');
 assert.ok(report.history.some(row=>row.naturalDeaths>0));
 assert.ok(report.history.some(row=>row.workforceDelta!==0));
 assert.ok(report.history.every(row=>row.hungerDeaths===0));
 assert.notDeepEqual(at(healthy,f.id).cohorts,at(f.state,f.id).cohorts);
 assert.deepEqual(f.reload(healthy),healthy);
});

test('brief shortages recover; prolonged shortages have distinct demographic consequences',()=>{
 const f=fixture();
 const base=f.secure(f.state,YEAR);
 const control=f.secure(base,6*MONTH);
 const short=f.secure(f.fast(base,7),6*MONTH-7);
 const famine=f.fast(base,4*MONTH);
 const recovered=f.secure(famine,2*MONTH);
 const historySince=state=>checkDemography(state,f.id).history.filter(row=>row.day>base.day);
 const losses=state=>historySince(state).reduce((sum,row)=>sum+row.hungerDeaths,0);
 assert.equal(losses(control),0);
 assert.equal(losses(short),0,'one bad week does not directly kill residents');
 assert.ok(losses(famine)>0,'prolonged food shortages should cost lives');
 const starving=checkDemography(famine,f.id),healing=checkDemography(recovered,f.id);
 assert.ok(starving.hardship>healing.hardship,'recovery lowers accumulated food pressure');
 assert.equal(recovered.meals[f.id].shortfall,0);

 // Both branches continue with food for the rest of the same ten-year start.
 // Do not assume one exact final total: births and mortality are seeded.
 const healthy=f.secure(control,10*YEAR-control.day);
 const postFamine=f.secure(recovered,10*YEAR-recovered.day);
 const finalControl=checkDemography(healthy,f.id),finalFamine=checkDemography(postFamine,f.id);
 assert.ok(finalControl.history.every(row=>row.hungerDeaths===0));
 assert.ok(finalFamine.history.some(row=>row.hungerDeaths>0));
 assert.ok(finalFamine.history.slice(-12).every(row=>row.hungerDeaths===0),'a recovery is not a permanent death spiral');
 assert.equal(postFamine.day,healthy.day);
 assert.deepEqual(f.reload(postFamine),postFamine);
});

test('play speed and reopening mid-month do not change ages, births, deaths or food pressure',()=>{
 const f=fixture(19);
 const stocked=f.feed(f.state,180);
 const run=f.tick(stocked,180);
 let split=f.tick(stocked,47);
 split=f.reload(split);
 for(let i=47;i<180;i++)split=f.tick(split,1);
 assert.deepEqual(split.settlements,run.settlements);
 assert.deepEqual(split.populationDynamics,run.populationDynamics);
 assert.deepEqual(split.meals,run.meals);
 assert.deepEqual(checkDemography(split,f.id),checkDemography(run,f.id));
});

test('v12 archive migration keeps exact whole-year age totals, and current saves reject conflicting cohort totals',async()=>{
 const f=fixture();
 assert.ok(SIMULATION_VERSION>=13);
 const prior={...clone(f.state),version:12};
 delete prior.populationDynamics;
 const {defaultEdits,newProject,sourceFoundation}=await import('../src/projects/project-schema.js');
 const {exportArchive,importArchive}=await import('../src/projects/project-archive.js');
 const surface={name:'River League',source:'FMG full JSON',width:4,height:1,cells:2,rivers:0,notes:[]};
 const origin=sourceFoundation([new File(['{}'],'source.json')],surface);
 const project=newProject({surface,foundation:origin});
 const portable=async simulation=>importArchive(await exportArchive({project,foundation:origin,edits:{...defaultEdits(),simulation}}));
 const old=(await portable(prior)).edits.simulation;
 assert.equal(old.version,12);
 const converted=f.reload(old);
 assert.deepEqual(at(converted,f.id).cohorts,at(prior,f.id).cohorts);
 assert.equal(converted.version,SIMULATION_VERSION);
 assert.deepEqual(f.reload(converted),converted);
 const observed=f.secure(converted,65);
 const current=(await portable(observed)).edits.simulation;
 assert.equal(current.version,SIMULATION_VERSION);
 assert.deepEqual(f.reload(current).populationDynamics,observed.populationDynamics);
 const corrupt=clone(converted);
 const age=Object.keys(at(corrupt,f.id).cohorts)[0];
 at(corrupt,f.id).cohorts[age]++;
 assert.throws(()=>f.reload(corrupt),/Invalid campaign|population/i);
});

test('founding parties preserve exact ages across both towns; empty outposts do not generate people',()=>{
 const f=fixture();
 let before=f.secure(f.state,53);
 before=f.act(before,{type:'place-entity',definitionId:'settlement',position:[.02,0],name:'Ridge'});
 const outpost=before.settlements[1].id;
 before=f.feed(f.secure(before,7),1);
 assert.equal(count(before,outpost),0);
 assert.ok(checkDemography(before,outpost).history.every(row=>row.births===0));
 const ages=nations=>nations.reduce((all,entry)=>{
  for(const [age,value] of Object.entries(entry.ages))all[age]=(all[age]??0)+value;
  return all;
 },{});
 const moved=f.act(before,{type:'send-founders',originId:f.id,destinationId:outpost,population:12,foodDays:5});
 assert.equal(count(moved,outpost),12);
 assert.deepEqual(aggregateCohorts(moved.settlements),aggregateCohorts(before.settlements));
 assert.deepEqual(ages(Object.values(moved.populationDynamics)),ages(Object.values(before.populationDynamics)));
 assert.deepEqual(f.reload(moved),moved);
 const next=f.secure(moved,MONTH);
 checkDemography(next,f.id);
 checkDemography(next,outpost);
});

test('an elderly cohort of one can die without fractional people, spontaneous births or phantom workers',()=>{
 const f=fixture();
 const tiny={...clone(f.state),version:12};
 delete tiny.populationDynamics;
 at(tiny,f.id).cohorts={120:1};
 let state=f.reload(tiny);
 assert.equal(count(state,f.id),1);
 assert.equal(checkDemography(state,f.id).workforce,0);
 state=f.secure(state,2*YEAR);
 assert.equal(count(state,f.id),0);
 const report=checkDemography(state,f.id);
 assert.equal(report.workforce,0);
 assert.ok(report.history.some(row=>row.naturalDeaths===1));
 assert.ok(report.history.every(row=>row.births===0));
 assert.deepEqual(f.reload(state),state);
});
