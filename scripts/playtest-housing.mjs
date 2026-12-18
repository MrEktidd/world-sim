// Controlled paired housing decisions, not a fresh-world ecology benchmark.
// Run with: node scripts/playtest-housing.mjs
import assert from 'node:assert/strict';
import {primitiveHousing} from '../src/definitions/housing.js';
import {starterFood} from '../src/resources/goods.js';
import {housingId} from '../src/simulation/economy.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {housingPressure} from '../src/simulation/population.js';
import {housingReport} from '../src/simulation/production.js';
import {buildCellData} from '../src/world/cell-data.js';
import {destination} from '../src/world/operating-region.js';

const days=60,timber='pine-logs';
const world=foundation(buildCellData({features:[0,1].map(id=>({
 properties:{id,type:'land',neighbors:[1-id]},
 geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}
}))}),1180);
const scenarios=[
 {name:'Only outpost crowded',shelterPercent:100,population:22,logs:2},
 {name:'Only home crowded',shelterPercent:85,population:8,logs:2},
 {name:'Both crowded, more at outpost',shelterPercent:75,population:22,logs:2},
 {name:'Both crowded, close call',shelterPercent:72,population:22,logs:2},
 {name:'One log only',shelterPercent:75,population:22,logs:1}
];

function trial(scenario,option){
 let state=command(null,{type:'initialize',id:'shelter-choice',seed:83},world);
 const run=(type,payload)=>{state=command(state,{type,...payload},world);};
 run('configure-scenario',{scenario:{...state.scenario,logs:scenario.logs,
  shelterPercent:scenario.shelterPercent,foodDays:200}});
 run('found',{cell:0,nation:'Banks',capital:'Haven',color:'#79ac91'});
 const origin=state.settlements[0];
 run('place-entity',{definitionId:'settlement',position:destination(origin.position,7000,Math.PI/2,world.radius),name:'Upland'});
 const outpost=state.settlements[1];
 run('send-founders',{originId:origin.id,destinationId:outpost.id,population:scenario.population,foodDays:7});
 run('configure-route',{originId:origin.id,destinationId:outpost.id,resourceId:starterFood,
  targetLoad:40,stockTarget:40,workers:2});
 const target=option==='outpost'?outpost:origin,job=housingId(target.id);
 if(option==='outpost')run('configure-route',{originId:origin.id,destinationId:outpost.id,resourceId:timber,
  targetLoad:2,stockTarget:2,workers:2});
 const route=()=>state.transportRoutes.find(r=>r.resourceId===timber);
 run('queue-housing',{settlementId:target.id});
 run('assign-workers',{holderId:job,workers:1});

 const unsheltered=[0,0],arrivals=[];
 let usedLogs=0,builderHours=0,builderDays=0,carrierDays=0;
 for(let day=1;day<=days;day++){
  builderDays+=state.assignments[job]?.workers??0;
  carrierDays+=route()?.workers??0;
  const before=state.settlements.find(town=>town.id===target.id).housingProject?.hours??0;
  state=advanceCampaign(state,1,world);
  const finished=state.events.at(-1)?.type==='complete-housing'&&state.events.at(-1).day===day;
  const after=finished?primitiveHousing.construction.hours:
   state.settlements.find(town=>town.id===target.id).housingProject?.hours??0;
  builderHours+=after-before;
  for(const event of state.transactions){
   if(event.day===day&&event.resourceId===timber&&event.operation==='consume-reservation')
    usedLogs+=event.amount;
  }
  const shipment=route(),delivery=shipment?.lastDelivery;
  if(delivery?.day===day)arrivals.push({day,logs:delivery.amount});
  if(shipment&&!shipment.trip&&arrivals.reduce((sum,entry)=>sum+entry.logs,0)===scenario.logs)
   run('remove-route',{id:shipment.id}); // Release these carriers once their last load gets home.
  const stored=Object.values(state.inventories).reduce((sum,inventory)=>sum+(inventory.goods[timber]??0),0);
  assert.equal(stored+(route()?.trip?.cargo??0)+usedLogs,scenario.logs,'Every log is still stored, travelling or legitimately consumed');
  state.settlements.forEach((town,i)=>{
   assert.equal(state.meals[town.id].shortfall,0,'Housing trials should not be confounded by hunger');
   unsheltered[i]+=Math.max(0,Object.values(town.cohorts).reduce((sum,n)=>sum+n,0)-town.housing);
  });
  if(day===35){
   const saved=JSON.parse(JSON.stringify(state));
   state=restore(saved,world);
   assert.deepEqual(state,saved,'Reopening preserves any pending project and overcrowding');
  }
 }
 const completedDay=state.events.find(e=>e.type==='complete-housing')?.day??null;
 const reports=state.settlements.map(town=>housingReport(state,town,world.radius));
 assert.equal(usedLogs,completedDay===null?0:2);
 assert.equal(builderHours,completedDay===null?0:primitiveHousing.construction.hours);
 return {scenario:scenario.name,option,completedDay,arrivals,usedLogs,builderHours,builderDays,carrierDays,
  unsheltered,unhoused:reports.map(r=>r.unhoused),
  expectedBirthLoss:state.settlements.map(t=>+(housingPressure(state,t).fertilityLoss*100).toFixed(2)),
  births:state.settlements.map(t=>state.populationDynamics[t.id].history.reduce((sum,month)=>sum+month.births,0)),
  project:reports[option==='outpost'?1:0].project?.status??null};
}

const results=scenarios.flatMap(s=>[trial(s,'home'),trial(s,'outpost')]);
if(process.argv.includes('--json')){
 console.log(JSON.stringify(results,null,2));
}else{
 console.table(results.map(r=>({
  scenario:r.scenario,build:r.option,ready:r.completedDay??'waiting',logs:r.usedLogs,builderHours:r.builderHours,
  builderDays:r.builderDays,carrierDays:r.carrierDays,homeUnhousedDays:r.unsheltered[0],
  outpostUnhousedDays:r.unsheltered[1],totalUnhousedDays:r.unsheltered[0]+r.unsheltered[1]
 })));
}
