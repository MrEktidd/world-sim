import test from 'node:test';
import assert from 'node:assert/strict';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {buildCellData} from '../src/world/cell-data.js';
import {cohortTotal} from '../src/simulation/demographics.js';
import {annualImmigrationLimit,immigrationOutlook} from '../src/simulation/immigration.js';
import {immigrationRules as rules} from '../src/definitions/immigration.js';

const world=foundation(buildCellData({features:[0,1,2].map(id=>({
 properties:{id,type:id===1?'ocean':'land',neighbors:[id-1,id+1].filter(i=>i>=0&&i<=2)},
 geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
}))}),1180);
const id=rules.technologyId;
const run=(s,type,input={})=>command(s,{type,...input},world);
const days=(s,d)=>advanceCampaign(s,d,world);
const reload=s=>restore(JSON.parse(JSON.stringify(s)),world);
const home=s=>s.settlements[0];
const report=s=>immigrationOutlook(s,world);
const policy=(s,p={})=>run(s,'immigration',{...report(s).policy,...p});
function fresh({foodDays=365,shelterPercent=200}={}){
 let s=run(null,'initialize',{seed:1,id:'immigration-test'});
 s=run(s,'configure-scenario',{scenario:{...s.scenario,foodDays,shelterPercent}});
 return run(s,'found',{cell:0,nation:'Vale',capital:'Hearth',color:'#5c789a',rivals:0});
}
const research=s=>days(run(s,'start-research',{id,workers:5}),30);

test('solo immigration unlocks through real research and remains opt-in',()=>{
 const starting=fresh();
 assert.equal(report(starting).unlocked,false);
 assert.throws(()=>policy(starting,{percentage:25}),/Research Welcoming Customs/);
 const unlocked=research(starting);
 assert.equal(report(unlocked).unlocked,true);
 assert.equal(report(unlocked).openingPopulation,120);
 assert.equal(report(unlocked).policy.percentage,0);
 assert.equal(days(unlocked,30).immigration.admissions.length,0);
 assert.throws(()=>policy(unlocked,{percentage:26}),/intake percentage/);
 assert.throws(()=>policy(unlocked,{minAge:41,maxAge:40}),/age range/);
 assert.throws(()=>policy(unlocked,{minAge:17}),/age range/);
 assert.throws(()=>policy(unlocked,{townId:'not-owned'}),/your settlements/);
});

test('an inclusive lead-only age filter admits whole households and preserves restorable cohorts',()=>{
 const baseline=research(fresh());
 let configured;
 for(let age=rules.minimumLeadAge;age<=rules.maximumLeadAge;age++){
  const trial=policy(baseline,{percentage:25,minAge:age,maxAge:age});
  const {eligiblePeople,eligibleWorkers,canWelcomePeople}=report(trial);
  if(eligiblePeople>eligibleWorkers&&canWelcomePeople>1){configured=trial;break;}
 }
 assert.ok(configured,'an age exactly matches a lead adult with an ineligible child or older dependent');
 const expected=report(configured);
 assert.equal(expected.annualLimit,30);
 assert.ok(expected.eligiblePeople>expected.eligibleWorkers);
 const before=days(configured,29),after=days(before,1);
 assert.deepEqual(days(reload(before),1),after);
 assert.deepEqual(reload(after),after);
 assert.equal(after.immigration.admissions.length,expected.eligibleHouseholds);
 assert.equal(report(after).admitted,expected.canWelcomePeople);
 assert.equal(cohortTotal(home(after).cohorts)-cohortTotal(home(days(baseline,30)).cohorts),expected.canWelcomePeople);
 assert.equal(after.nations.length,1);
 const [first]=after.immigration.admissions;
 assert.throws(()=>reload({...after,immigration:{...after.immigration,admissions:[first,first]}}),/Invalid campaign state/);
});

test('changing an intake cap cannot admit a fraction or take back earlier admissions',()=>{
 const baseline=research(fresh());
 const paused=days(policy(baseline,{percentage:1}),30);
 assert.equal(report(paused).annualLimit,1);
 assert.ok(report(paused).admitted<=1);
 const opened=days(policy(paused,{percentage:25}),30);
 const count=report(opened).admitted;
 assert.ok(count>1&&count<=30);
 assert.equal(report(opened).openingPopulation,120);
 const closed=policy(opened,{percentage:0});
 assert.equal(report(closed).admitted,count);
 assert.equal(report(closed).remaining,0);
 assert.deepEqual(days(closed,30).immigration.admissions,opened.immigration.admissions);
 assert.equal(annualImmigrationLimit(100,7),7);
 assert.equal(annualImmigrationLimit(121,25),30);
 const newYear=days(closed,360-closed.day);
 assert.equal(report(newYear).year,2);
 assert.equal(report(newYear).admitted,0);
 assert.equal(report(newYear).openingPopulation,cohortTotal(home(newYear).cohorts));
});

test('housing and actual pantry food independently prevent arrivals; missing old fields restore closed',()=>{
 for(const [terms,warning] of [[{shelterPercent:1},/finished shelter/],[{foodDays:45},/local food/]]){
  const state=policy(research(fresh(terms)),{percentage:25});
  assert.match(report(state).status,warning);
  assert.equal(report(state).canWelcomePeople,0);
  assert.equal(days(state,30).immigration.admissions.length,0);
 }
 const {immigration,...old}=fresh();
 assert.equal(reload(old).immigration,undefined);
 assert.equal(report(reload(old)).policy.percentage,0);
});

test('nearby households do not cross a strait and removing a destination closes intake',()=>{
 const baseline=research(fresh());
 const [lon,lat]=home(baseline).position;
 const shore=run(baseline,'place-entity',{definitionId:'settlement',position:[2.5,.5],name:'Across the water'});
 const other=shore.settlements.at(-1);
 assert.ok(report(shore).townOptions.some(t=>t.id===other.id),'the strait is within geographical range');
 assert.throws(()=>policy(shore,{percentage:25,townId:other.id}),/No verified land trail/);
 const nearby=run(baseline,'place-entity',{definitionId:'settlement',position:[lon+.1,lat],name:'Next village'});
 const destination=nearby.settlements.at(-1);
 const configured=policy(nearby,{percentage:25,townId:destination.id});
 const cancelled=run(configured,'remove-entity',{id:destination.id});
 assert.equal(report(cancelled).policy.percentage,0);
 assert.equal(report(cancelled).policy.townId,home(baseline).id);
 assert.equal(reload(cancelled).immigration.policy.percentage,0);
});

test('households only add cohorts at the chosen reachable outpost with local supplies',()=>{
 const baseline=research(fresh()),origin=home(baseline);
 let state=run(baseline,'place-entity',{definitionId:'settlement',position:[origin.position[0]+.1,origin.position[1]],name:'Next village'});
 const destination=state.settlements.at(-1);
 state=run(state,'send-founders',{originId:origin.id,destinationId:destination.id,population:4,foodDays:7});
 const open=policy(state,{percentage:25,townId:destination.id});
 assert.equal(report(open).canWelcomePeople,0,'the full capital pantry is not available at the outpost');
 const provisioned=run(open,'deposit-goods',{inventoryId:'inventory:'+destination.id,resourceId:'dried-apples',amount:100});
 assert.ok(report(provisioned).canWelcomePeople>0);
 const arrived=days(provisioned,30),control=days(policy(provisioned,{percentage:0}),30);
 assert.ok(cohortTotal(arrived.settlements.at(-1).cohorts)>cohortTotal(control.settlements.at(-1).cohorts));
 assert.deepEqual(home(arrived).cohorts,home(control).cohorts);
 assert.ok(report(arrived).admitted>0);
});
