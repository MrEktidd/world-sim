import assert from 'node:assert/strict';
import {geographicDefinitions} from '../src/definitions/geographic.js';
import {assessNation} from '../src/simulation/economic-assessment.js';
import {advanceCampaign} from '../src/simulation/engine.js';
import {initialEconomy} from '../src/simulation/economy.js';
import {inventoryId,makeInventory} from '../src/simulation/inventory.js';
import {quantityTicks} from '../src/simulation/quantity.js';

const world={radius:6371};
const days=60;
const resource='oak-logs',cargo='pine-billets';
function scenario(size,sitesPerTown,routeCount){
 const settlements=Array.from({length:size},(_,i)=>({
  id:'town-'+i,definitionId:'settlement',ownerId:'player',name:'Town '+i,cohorts:{30:120},
  position:[i*.01,0],lifecycle:'established',establishedDay:0,housing:140
 }));
 const facilities=[],assignments={},inventories={},transportRoutes=[];
 for(const [i,town] of settlements.entries()){
  const inventory=makeInventory(town,'settlement');
  inventories[inventory.id]={...inventory,capacity:{massKg:30000,volumeM3:100},
   goods:{[cargo]:400,stone:100,'dried-apples':1200,[resource]:60}};
  for(let k=0;k<sitesPerTown;k++){
   const definitionId=k%3===0?'plank-storehouse':'woodworking-shelter';
   const build=geographicDefinitions.get(definitionId).construction;
   const active=definitionId==='woodworking-shelter';
   const id=town.id+'/facility-'+k;
   facilities.push({id,ownerId:'player',settlementId:town.id,definitionId,name:'Facility '+k,
    position:[town.position[0],.001+k*.0001],lifecycle:active?'established':'planned',establishedDay:active?0:null,
    construction:{phase:active?'operational':'waiting',hours:active?build.hours:0,holds:[]},
    ...(active?{recipeId:'saw-oak'}:{})});
   assignments[id]={settlementId:town.id,workers:active?2:1};
  }
  for(let k=0;k<Math.ceil(routeCount/size)&&transportRoutes.length<routeCount;k++){
   // Round robin: every settlement both sends and receives.
   if(k*size+i>=routeCount)break;
   const destination=settlements[(i+1+k) % size===i?(i+1) % size:(i+1+k)%size];
   const distance=1112*Math.abs(i-settlements.indexOf(destination));
   transportRoutes.push({
    id:town.id+'/route-'+k,originId:town.id,destinationId:destination.id,resourceId:cargo,
    workers:2,targetLoad:22,minLoad:5,stockTarget:k%2?400:null,originReserve:20,priority:k===0?'high':'normal',
    waypoint:null,trail:{points:[town.position,destination.position],distanceM:distance,effortM:distance*1.5},
    travelHours:Math.max(1,Math.ceil(distance*1.5/3000)),paused:false,status:'ready',lastDelivery:null,trip:null
   });
  }
 }
 assert.equal(transportRoutes.length,routeCount);
 return {...initialEconomy(),version:21,ageOfExchange:true,day:0,playerId:'player',settlements,facilities,assignments,inventories,transportRoutes,farmCycles:{},foodOutlook:{},
  nations:[{id:'player',knowledge:['woodworking','primitive-shelter']}],events:[],stocks:{},stockRecovery:{},worksiteActivity:{},worksiteLabour:{day:0,hours:{},crews:{},idle:{}}};
}
const total=(state,id)=>Object.values(state.inventories).reduce((n,inv)=>n+quantityTicks(id,inv.goods[id]??0),0)+
 state.transportRoutes.reduce((n,r)=>n+(r.resourceId===id?quantityTicks(id,r.trip?.cargo??0):0),0);
for(const [label,size,facilities,routes] of [['Early civilization',3,10,5],['Regional kingdom',50,10,100],['Large empire',250,10,1000]]){
 const initial=scenario(size,facilities,routes);
 const warmed=advanceCampaign(initial,5,world);
 const start=performance.now();
 const final=advanceCampaign(warmed,days,world);
 const elapsed=performance.now()-start;
 const samples=[];
 for(let sample=0;sample<5;sample++){
  const snapshot={...final};
  const start=performance.now();
  const report=assessNation(snapshot,world);
  samples.push(performance.now()-start);
  assert.equal(report.towns.length,size);
  assert.equal(report.resources.get(cargo).length,size);
  assert.equal(report,assessNation(snapshot,world));
 }
 const assessmentMs=Number(samples.slice(1).sort((a,b)=>a-b)[2].toFixed(2));
 assert.equal(total(final,cargo),total(initial,cargo),'Stored and in-transit pine billets must balance');
 assert.ok(final.facilities.some(site=>site.lastBatchDay>5),'no manufacturing completed');
 assert.ok(final.facilities.some(site=>site.definitionId==='plank-storehouse'&&site.lifecycle==='established'),'no construction completed');
 assert.ok(final.transportRoutes.some(route=>route.lastDelivery?.day>5),'no recent shipments delivered');
 assert.ok(final.inventories[inventoryId(final.settlements[0].id)]);
 console.log(JSON.stringify({scenario:label,settlements:size,facilities:size*facilities,routes,days,
  meanDayMs:Number((elapsed/days).toFixed(2)),assessmentMs,saveMiB:Number((Buffer.byteLength(JSON.stringify(final))/2**20).toFixed(2))}));
}
