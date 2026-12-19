import {splitAges} from './stock-age.js';
import {cohortTotal,eligibleWorkers} from './demographics.js';
import {localDepositPlan,localInventories,transaction,workforceSummary} from './economy.js';
import {recordEconomicTransactions} from './economic-history.js';
import {edibleStock,rationScale} from './food.js';
import {depositParcel,movedParcelAges,withdrawParcel} from './inventory.js';
import {quantityFromTicks} from './quantity.js';
import {settlementPosition} from './foundation.js';
import {landTrail} from '../world/land-trail.js';
import {foundingShelterCapacity} from '../definitions/housing.js';

function splitCohorts(cohorts,population,total,policy){
 // Largest remainder gives a deterministic, proportionate mix without creating ages.
 const order=Object.entries(cohorts).map(([age,count])=>{
  const share=count*population/total;
  return {age,count,move:Math.floor(share),fraction:share%1};
 }).sort((a,b)=>b.fraction-a.fraction||Number(a.age)-Number(b.age));
 const remaining=population-order.reduce((sum,row)=>sum+row.move,0);
 order.slice(0,remaining).forEach(row=>row.move++);
 // A small proportionate party can round to all children. Swap one cohort
 // member for a worker before checking the origin's committed workforce.
 const working=row=>eligibleWorkers({[row.age]:1},policy)>0;
 if(!order.some(row=>row.move&&working(row))){
  const worker=order.find(row=>row.count>row.move&&working(row));
  const member=order.findLast(row=>row.move);
  if(worker&&member){worker.move++;member.move--;}
 }
 return [
  Object.fromEntries(order.filter(row=>row.count>row.move).map(row=>[row.age,row.count-row.move])),
  Object.fromEntries(order.filter(row=>row.move).map(row=>[row.age,row.move]))
 ];
}

// Shared by the departure preview and the command. This checks the people
// and workforce only; the command still verifies trail, provisions and storage.
export function foundingPartyPlan(state,origin,population){
 if(!origin||!Number.isSafeInteger(population)||population<1)return null;
 const total=cohortTotal(origin.cohorts);
 if(population>=total)return null;
 const [remaining,party]=splitCohorts(origin.cohorts,population,total,state.laborPolicy);
 const workersMoving=eligibleWorkers(party,state.laborPolicy);
 const workersRemaining=eligibleWorkers(remaining,state.laborPolicy);
 const assigned=workforceSummary(state,origin).assigned;
 return {remaining,party,residentsRemaining:total-population,workersMoving,workersRemaining,assigned};
}

export function sendFounders(state,{originId,destinationId,population,foodDays=7},world){
 const origin=state.settlements.find(town=>town.id===originId);
 const destination=state.settlements.find(town=>town.id===destinationId);
 if(!state.playerId||origin?.ownerId!==state.playerId||destination?.ownerId!==state.playerId||origin===destination||
  origin.placementWarning||destination.placementWarning||cohortTotal(destination.cohorts))
  throw Error('Choose an inhabited settlement and an empty owned outpost.');
 const plan=foundingPartyPlan(state,origin,population);
 if(!plan||!Number.isSafeInteger(foodDays)||foodDays<0||foodDays>7)
  throw Error('Leave residents at the origin and choose 0–7 days of carried provisions.');
 const {remaining,party,workersMoving,workersRemaining,assigned}=plan;
 if(workersRemaining<assigned)
  throw Error('The party would leave too few workers for current jobs. Reduce the party size or free workers first.');
 if(!workersMoving)throw Error('The founding party needs at least one eligible worker.');
 if(!landTrail(world,origin.position,destination.position))throw Error('No verified land trail reaches this outpost.');

 let needed=foodDays*population*rationScale;
 const inventories={...state.inventories},events=[];
 const targetIds=localInventories(state,destination.id,world.radius).map(inventory=>inventory.id);
 for(const {inventory,id,hunger,ticks} of edibleStock(state,origin,world.radius)){
  if(!needed)break;
  const wanted=Math.min(ticks,Math.ceil(needed/hunger));
  const {placements,outstanding}=localDepositPlan(targetIds.map(key=>inventories[key]),id,wanted);
  if(wanted===outstanding)continue;
  const moved=quantityFromTicks(id,wanted-outstanding);
  const parcel=withdrawParcel(inventories[inventory.id],id,moved);
  inventories[inventory.id]=parcel.inventory;
  let ages=parcel.ages;
  for(const {inventory:target,amount} of placements){
   const age=splitAges(ages,id,amount);ages=age.left;
   inventories[target.id]=depositParcel(inventories[target.id],id,amount,undefined,movedParcelAges(state,id,amount,age.taken,inventory,inventories[target.id]));
   events.push(transaction(state,'transfer','distribution',id,amount,{from:inventory,to:target}));
  }
  needed=Math.max(0,needed-(wanted-outstanding)*hunger);
 }
 if(needed)throw Error('There is not enough unreserved food or destination storage for these provisions. Choose fewer days.');
 const settlements=state.settlements.map(town=>town===origin?{...town,cohorts:remaining}:
  town===destination?{...town,cohorts:party,housing:foundingShelterCapacity(town)}:town);
 return recordEconomicTransactions({...state,settlements,inventories,events:[...state.events,{
  day:state.day,type:'send-founders',entityId:destination.id,ownerId:state.playerId,
  text:population+' people settled '+destination.name+' from '+origin.name+'.'
 }]},events);
}


// Both council and rival planners use this atomic sequence. A failed
// departure leaves no empty plan and spends no resources.
export function establishOutpost(state,world,{originId,cell,rangeM,population,foodDays,name},command){
 const origin=state.settlements.find(town=>town.id===originId);
 const nation=state.nations.find(owner=>owner.id===state.playerId);
 if(!nation?.knowledge.includes('colonies'))throw Error('Research Colonization first.');
 if(!origin||origin.ownerId!==nation.id||state.owners[cell]!==nation.id)
  throw Error('Claim the district before settling it.');
 if(state.settlements.some(town=>town.cell===cell))throw Error('A settlement already occupies this district.');
 const position=settlementPosition(world.cells,cell);
 const trail=landTrail(world,origin.position,position,{maxDistanceM:rangeM,maxNodes:1500,maxSamples:24000});
 if(!trail||trail.effortM>rangeM)throw Error('No verified land trail within settlement supply range.');
 const planned=command(state,{type:'place-entity',definitionId:'settlement',position,name},world);
 return command(planned,{type:'send-founders',originId,destinationId:planned.settlements.at(-1).id,population,foodDays},world);
}
