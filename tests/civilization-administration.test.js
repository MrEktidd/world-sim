import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord as record} from '../scripts/benchmark-food-labour.mjs';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {localDecision,publicWorksAuthority} from '../src/simulation/administration.js';
import {reviewRivalCivilization} from '../src/simulation/rivals.js';
import {rivalPlanning} from '../src/definitions/national-economy.js';
import {housingId,workforceSummary} from '../src/simulation/economy.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {destination} from '../src/world/operating-region.js';

// Focused controlled fixtures start at the newly unlocked administration
// stage; actual civic construction, charter commands and material accounting
// thereafter use the production engine.
function fixture(scenario={}){
 const {world,edits}=record;
 let state=command({...edits.simulation,scenario:{...edits.simulation.scenario,logs:21,stone:90,...scenario}},
  {type:'found',nation:'Vale',capital:'Cove',cell:130,color:'#663322'},world);
 state=advanceCampaign(state,1,world);
 state={...state,nations:state.nations.map(n=>({...n,
  knowledge:[...new Set([...n.knowledge,'record-keeping','charters','wedges','colonies','pathfinding'])],
  development:{stage:'settled',stageDay:1,paths:{industry:1}}}))};
 const capital=()=>state.settlements[0];
 const act=input=>state=command(state,input,world);
 const tick=days=>state=advanceCampaign(state,days,world);
 const workers=(holderId,workers)=>act({type:'assign-workers',holderId,workers});
 const structure=(definitionId,days)=>{
  act({type:'place-entity',definitionId,position:destination(capital().position,140,1,world.radius)});
  const {id}=state.facilities.at(-1);
  act({type:'queue-construction',id});
  workers(id,3);tick(days);
  assert.equal(state.facilities.at(-1).lifecycle,'established');
  assert.equal(state.assignments[id].workers,1);
  return id;
 };
 const towns=population=>{
  for(const bearing of [1,4]){
   act({type:'place-entity',definitionId:'settlement',position:destination(capital().position,7000,bearing,world.radius)});
   if(population)act({type:'send-founders',originId:capital().id,destinationId:state.settlements.at(-1).id,population,foodDays:0});
  }
  assert.equal(state.settlements.length,3);
 };
 return {world,act,tick,workers,structure,towns,capital,get state(){return state;},
  reload(){state=restore(JSON.parse(JSON.stringify(state)),world);}};
}

test('all three stagger offsets allow a three-town rival to build an office at its capital',()=>{
 const f=fixture();f.towns(0);
 for(let offset=0;offset<3;offset++){
  const nation={...f.state.nations[0],personality:'Guardian'};
  const state={...f.state,nations:[nation],day:1+12*offset};
  const next=reviewRivalCivilization(state,f.world,nation,command,rivalPlanning,1,offset+1);
  const site=next.facilities.find(row=>row.definitionId==='records-office');
  assert.ok(site,'Review offset '+offset+' can fund a capital office');
  assert.equal(site.settlementId,f.capital().id);
  assert.equal(site.construction.phase,'waiting');
  assert.equal(next.assignments[site.id].workers,2);
  assert.equal(state.facilities.length,0,'Independent reviews do not mutate their input state');
 }
});

test('a provisioned rival can fund a one-builder office and still keep a free worker',()=>{
 const f=fixture({population:16,foodDays:10});
 const capital=f.capital(),free=workforceSummary(f.state,capital).unassigned;
 f.act({type:'start-research',id:'pack-trains',workers:Math.min(free-2,8)});
 assert.equal(workforceSummary(f.state,capital).unassigned,2);
 const nation={...f.state.nations[0],personality:'Guardian'},state={...f.state,nations:[nation]};
 const observed=[];
 const review=input=>reviewRivalCivilization(input,f.world,nation,command,
  {...rivalPlanning,observeCivic:row=>observed.push(row)},1,1);
 const store=state.inventories[inventoryId(capital.id)],hungry=command(state,{type:'withdraw-goods',inventoryId:store.id,
  resourceId:'dried-apples',amount:store.goods['dried-apples'],reason:'loss'},f.world);
 assert.equal(review(hungry),hungry);
 assert.equal(observed.at(-1).reason,'pantry');
 let built=review(state);
 const site=built.facilities.at(-1);
 assert.equal(site.definitionId,'records-office');
 assert.equal(built.assignments[site.id].workers,1);
 assert.equal(workforceSummary(built,capital).unassigned,1);
 assert.equal(observed.at(-1).reason,'office started');
 built=advanceCampaign({...built,nations:f.state.nations},4,f.world);
 assert.equal(built.facilities.at(-1).lifecycle,'established');
 const ledger=built.inventories[store.id].goods;
 assert.equal(ledger['pine-logs'],store.goods['pine-logs']-2);
 assert.equal(ledger.stone,store.goods.stone-5);
});

test('independent civic review rotation reaches every eligible settlement in a three-town rival',()=>{
 const f=fixture();f.structure('records-office',2);f.towns(12);
 for(let offset=0;offset<3;offset++){
  const nation={...f.state.nations[0],personality:'Pioneer'};
  let state={...f.state,nations:[nation]};
  for(let review=0;review<3;review++){
   const day=1+12*(offset+3*review);
   // The synthetic date only controls which review turn is selected.
   state=reviewRivalCivilization({...state,day},f.world,state.nations[0],command,rivalPlanning,1,offset+1);
  }
  assert.deepEqual(state.settlements.slice(1).map(town=>town.charter),['territory','territory'],'Review offset '+offset);
 }
});

test('delegated housing resumes paid partially-built shelter without consuming logs twice',()=>{
 const f=fixture(),works=f.structure('public-works',3),townId=f.capital().id,job=housingId(townId);
 const original=f.capital().housing;
 const policy={roles:['housing'],keepFree:3,carriers:0,priority:'building',housingTarget:original+12};
 const logs=()=>f.state.inventories[inventoryId(townId)].goods['pine-logs'];
 const before=logs();
 f.act({type:'set-administration',townId,policy});
 const decision=()=>localDecision(f.state,f.world,f.capital(),policy);
 f.act(decision());
 f.workers(job,1);
 f.tick(1);
 assert.equal(f.capital().housingProject.phase,'building');
 const hours=f.capital().housingProject.hours;
 assert.ok(hours>0&&hours<24);
 assert.equal(logs(),before-2);
 f.workers(job,0);
 f.reload();
 f.workers(works,0);
 assert.equal(publicWorksAuthority(f.state,f.capital()),false);
 assert.equal(decision(),null,'No automatic crew assignment while authorization is inactive');
 assert.throws(()=>f.act({type:'set-administration',townId,policy:{...policy,housingTarget:policy.housingTarget+12}}),/Public Works/);
 f.act({type:'set-administration',townId,policy:{...policy,housingTarget:original}});
 f.tick(1);
 assert.equal(f.capital().housingProject.hours,hours);
 f.workers(works,1);
 const lowered=f.capital().administration;
 const resume=localDecision(f.state,f.world,f.capital(),lowered);
 assert.equal(resume.holderId,job,'Finish paid project even after lowering target');
 f.act(resume);
 f.tick(2);
 assert.equal(f.capital().housing,original+12);
 assert.equal(f.capital().housingProject,undefined);
 assert.equal(logs(),before-2);
 assert.equal(localDecision(f.state,f.world,f.capital(),lowered),null,'No new project once target is met');
 f.reload();
});
