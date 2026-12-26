import {militaryWorkers,formationIndex,formations,legacyMilitia} from './military-state.js';
import {formationTypes} from '../definitions/military.js';
import {splitAges} from './stock-age.js';
import {reconcilePopulationStaffing} from './population-staffing.js';
import {primitiveHousing} from '../definitions/housing.js';
import {deliveryRoute,storageReach} from './worksite-route.js';
export {deliveryRoute,storageReach,supportedWorksite} from './worksite-route.js';
import {resizeTransportCrew,routeCrews,activeTransportWorkers,transportStaffingValid,transportWorkers} from './transport.js';
import {registry} from '../resources/registry.js';
import {starterFood} from '../resources/goods.js';
import {distanceM} from '../world/operating-region.js';
import {geographicDefinitions,geographicRules} from '../definitions/geographic.js';
import {defaultLaborPolicy,earlyTribe,inheritedKnowledge,learnedKnowledge,scenarioSettings,validScenario} from '../definitions/scenarios.js';
import {aggregateCohorts,cohortTotal,eligibleWorkers,seedCohorts,validCohorts,MAX_AGE} from './demographics.js';
import {availableQuantity,changeInventory,depositCapacityTicks,depositParcel,inventoryId,inventoryRelocationError,inventoryUsage,
 makeInventory,movedParcelAges,reserveInventory,reservedTotals,settleReservation,splitCondition,storageProfiles,validInventory,validRequester,withdrawParcel} from './inventory.js';
import {emptyEconomicHistory,recordEconomicTransactions,RECENT_TRANSACTIONS,validEconomicHistory,validTransaction} from './economic-history.js';
import {addQuantity,measurement,quantityFromTicks,quantityTicks} from './quantity.js';

export const economicActions=new Set(['set-retention','configure-scenario','assign-workers','reassign-workers','update-demographics','deposit-goods',
 'withdraw-goods','reserve-goods','release-reservation','consume-reservation','cancel-reservation',
 'transfer-goods','deposit-local-goods']);
const defaultLogistics={localStorageM:geographicRules.localStorageM,worksiteDeliveryM:24000};
export const validLogistics=policy=>policy&&Object.keys(defaultLogistics).every(key=>
 Number.isSafeInteger(policy[key])&&policy[key]>0&&policy[key]<=1000000);
const nonnegative=value=>Number.isSafeInteger(value)&&value>=0;
const isRecord=value=>value&&typeof value==='object'&&!Array.isArray(value);
const nationalLabour=new WeakMap();
const indexes=new WeakMap(),assignmentCounts=new WeakMap(),nationalDemographics=new WeakMap(),workforceBases=new WeakMap();
const noAssignments=Object.freeze({});

export const initialEconomy=(logistics=defaultLogistics)=>({
 scenario:scenarioSettings(),laborPolicy:{...defaultLaborPolicy},logistics:{...logistics},
 inventories:{},assignments:{},nextReservationId:1,transactions:[],economicHistory:emptyEconomicHistory(),meals:{},foodDeliveries:{}
});
export const researchId=owner=>'research:'+owner;
export const housingId=townId=>'housing:'+townId;
export const housingWorkplace=town=>({
 id:housingId(town.id),definitionId:primitiveHousing.id,name:primitiveHousing.name,
 ownerId:town.ownerId,settlementId:town.id,position:town.position,lifecycle:'planned',
 construction:town.housingProject,retention:town.housingProject.retention
});
export const maxResearchWorkers=8;
const researchJob={labourCategory:'research',staffing:{required:1,maximum:maxResearchWorkers}};
export function economicIndex(state){
 const key=state.facilities,cached=indexes.get(key);
 if(cached?.settlements===state.settlements&&(cached.research===state.research||
  state.nations.every(n=>cached.research?.[n.id]?.project===state.research?.[n.id]?.project))){
  cached.research=state.research;
  return cached;
 }
 const holders=new Map([...state.settlements,...key].map(entity=>[entity.id,entity])),bySettlement=new Map();
 const settlementsByOwner=Map.groupBy(state.settlements,town=>town.ownerId);
 for(const site of key){
  if(!bySettlement.has(site.settlementId))bySettlement.set(site.settlementId,[]);
  bySettlement.get(site.settlementId).push(site);
 }
 const jobSites=key.filter(site=>site.construction);
 const farmSites=key.filter(site=>site.definitionId==='farm');
 const jobs=new Map(bySettlement),housingSites=new Map();
 for(const town of state.settlements){
  if(!isRecord(town.housingProject))continue;
  const site=housingWorkplace(town);
  if(holders.has(site.id))continue;
  holders.set(site.id,site);
  jobs.set(town.id,[...(jobs.get(town.id)??[]),site]);
  housingSites.set(town.id,site);
  jobSites.push(site);
 }
 jobSites.sort((a,b)=>a.id.localeCompare(b.id));
 for(const [ownerId,row] of Object.entries(state.research??{})){
  const project=row?.project;
  if(!project||project.paused)continue;
  const {settlementId,retention}=project;
  const site={id:researchId(ownerId),definitionId:'research',ownerId,settlementId,retention,
   name:'Research · '+learnedKnowledge.get(project.id)?.name,lifecycle:'established'};
  holders.set(site.id,site);
  jobs.set(settlementId,[...(jobs.get(settlementId)??[]),site]);
 }
 const next={holders,bySettlement,settlementsByOwner,jobs,research:state.research,jobSites,housingSites,farmSites,settlements:state.settlements};
 indexes.set(key,next);
 return next;
}
const builderStaffing=Object.freeze({required:1,maximum:4});
const definition=entity=>entity?.definitionId==='research'?researchJob:
 entity?.definitionId===primitiveHousing.id?primitiveHousing:geographicDefinitions.get(entity?.definitionId);
export function holderProfile(holder){
 if(holder?.definitionId==='settlement')return 'settlement';
 if(holder?.lifecycle!=='established')return null;
 return definition(holder)?.storageProfile??(holder.region?'field':null);
}
export function workplace(entity){
 const build=definition(entity)?.construction;
 if(entity?.lifecycle==='planned'&&build)return build.staffing??builderStaffing;
 return entity?.lifecycle==='established'?definition(entity)?.staffing??null:null;
}

export function startingSupplies(scenario){
 const hunger=registry.definitions.get(starterFood).components.food.hunger;
 const ticks=Math.ceil(scenario.foodDays*scenario.population*10**measurement(starterFood).precision/hunger);
 const billetId=scenario.timberLog.replace(/-logs$/,'-billets');
 const goods={[starterFood]:quantityFromTicks(starterFood,ticks),[scenario.timberLog]:scenario.logs,
  [billetId]:Math.min(8,scenario.logs*2),stone:scenario.stone,tools:scenario.tools};
 return Object.fromEntries(Object.entries(goods).filter(([,amount])=>amount));
}
export function validateStartingSupplies(scenario){
 if(!validScenario(scenario))throw Error('Enter valid starting civilization settings.');
 const stocked={...makeInventory({id:'start',ownerId:'start'},'settlement'),goods:startingSupplies(scenario)};
 if(inventoryUsage(stocked).overcapacity)throw Error('Starting provisions exceed the settlement’s storage. Reduce food days or raw supplies.');
}
export function establishEconomy(state,capital){
 const goods=startingSupplies(state.scenario);
 const inventory={...makeInventory(capital,'settlement'),goods};
 return recordEconomicTransactions({...state,inventories:{...state.inventories,[inventory.id]:inventory}},
  Object.entries(goods).map(([resourceId,amount])=>({
   day:state.day,reason:'initialization',operation:'deposit',resourceId,amount,to:inventory.id,
   destination:{nationId:capital.ownerId,settlementId:capital.id}
  })));
}

export function localInventories(state,townId,radius){
 const index=economicIndex(state),town=index.holders.get(townId);
 if(!town||town.definitionId!=='settlement')return [];
 const linked=index.bySettlement.get(townId)??[];
 const local=linked.filter(site=>definition(site)?.storageProfile&&
  storageReach(town,site.position,radius)<=state.logistics.localStorageM).sort((a,b)=>a.id.localeCompare(b.id));
 return [town,...local].flatMap(holder=>{
  const inventory=state.inventories[inventoryId(holder.id)];
  return inventory?[inventory]:[];
 });
}
export function inventoryTotals(inventories){
 const totals={};
 for(const inventory of inventories){
  const reserved=reservedTotals(inventory);
  for(const [resource,amount] of Object.entries(inventory.goods)){
   const row=totals[resource]??{stored:0,reserved:0};
   row.stored+=quantityTicks(resource,amount);
   if(reserved[resource])row.reserved+=quantityTicks(resource,reserved[resource]);
   totals[resource]=row;
  }
 }
 for(const [resource,row] of Object.entries(totals)){
  totals[resource]={stored:quantityFromTicks(resource,row.stored),
   reserved:quantityFromTicks(resource,row.reserved),available:quantityFromTicks(resource,row.stored-row.reserved)};
 }
 return totals;
}
function assignedBySettlement(assignments){
 if(assignmentCounts.has(assignments))return assignmentCounts.get(assignments);
 const counts=new Map();
 for(const {settlementId,workers} of Object.values(assignments))
  counts.set(settlementId,(counts.get(settlementId)??0)+workers);
 assignmentCounts.set(assignments,counts);
 return counts;
}

export function assignedWorkplaceWorkers(state,townId){
 return (assignedBySettlement(state.assignments??noAssignments).get(townId)??0)+(state.council?.duty?.[townId]??0)+militaryWorkers(state,townId);
}

export function workforceSummary(state,town){
 const policy=state.laborPolicy;
 let base=workforceBases.get(town.cohorts);
 if(!base||base.policy!==policy){
  base={policy,population:cohortTotal(town.cohorts),eligible:eligibleWorkers(town.cohorts,policy)};
  workforceBases.set(town.cohorts,base);
 }
 const {population,eligible}=base;
 const activeCarriers=activeTransportWorkers(state,town.id),assigned=assignedWorkplaceWorkers(state,town.id)+transportWorkers(state,town.id);
 const overcommitted=Math.max(0,activeCarriers-eligible);
 return {population,eligible,assigned,activeCarriers,overcommitted,unassigned:Math.max(0,eligible-assigned)};
}
export function workplaceReport(state,site){
 const capacity=workplace(site);
 if(!capacity)return null;
 const workers=state.assignments[site.id]?.workers??0;
 const planningOnly=definition(site)?.planningOnly;
 const gate=definition(site)?.operationKnowledge??(definition(site)?.cultivation?'cultivation':null);
 const locked=gate&&!state.nations.find(n=>n.id===site.ownerId)?.knowledge.includes(gate);
 return {site,...capacity,workers,maximum:planningOnly||locked?workers:capacity.maximum,planningOnly:planningOnly||locked,
  status:planningOnly?'Planned only · no production yet':locked?'Research the worksite technology first':workers>=capacity.required?'Fully staffed':'Understaffed'};
}
export const labourCategories=[
 ['food','Food Production'],
 ['materials','Material Extraction'],
 ['processing','Manufacturing & Processing'],
 ['construction','Construction'],
 ['logistics','Logistics'],
 ['research','Research & Knowledge'],
 ['services','Services'],
 ['government','Government & Administration'],
 ['military','Military'],
 ['other','Other workplaces']
];
const jobCategories=new Set(labourCategories.map(([id])=>id));
export function workforceReport(state,town){
 const index=economicIndex(state),summary=workforceSummary(state,town);
 const workplaces=[],groups=new Map();
 function add(job){
  workplaces.push(job);
  if(!groups.has(job.category))groups.set(job.category,[]);
  groups.get(job.category).push(job);
 }
 const duty=state.council?.duty?.[town.id]??0;
 if(duty){
  const force=legacyMilitia(state,town);
  for(const [name,workers,category] of [['Militia',force,'military'],['Scouts and caravans',duty-force,'logistics']]){
   if(workers)add({site:{name,id:'duty:'+category},workers,category,required:workers,maximum:workers,
    committed:true,duty:true,status:force&&category==='military'?'Manage in Military':'Committed until return'});
  }
 }
 for(const unit of formationIndex(state).byTown.get(town.id)??[])add({site:{name:formationTypes.get(unit.type)?.name??'Formation',id:unit.id},workers:unit.members,category:'military',required:unit.members,maximum:unit.members,committed:true,duty:true,status:'Manage in Military'});
 for(const site of index.jobs.get(town.id)??[]){
  const job=workplaceReport(state,site);
  if(!job)continue;
  const configured=definition(site)?.labourCategory;
  const category=site.lifecycle==='planned'?'construction':jobCategories.has(configured)?configured:'other';
  add({...job,category,embedded:Boolean(site.region&&!site.farming)});
 }
 for(const route of routeCrews(state).byOrigin.get(town.id)??[]){
  const name=(registry.definitions.get(route.resourceId)?.name??route.resourceId)+' → '+index.holders.get(route.destinationId)?.name;
  add({site:{...route,name},category:'logistics',workers:route.workers,required:1,
   maximum:route.trip?route.workers:summary.eligible,committed:Boolean(route.trip),
   status:route.trip?'Committed until return':route.status.replaceAll('-',' ')});
 }
 const categories=labourCategories.flatMap(([id,label])=>{
  const jobs=groups.get(id)??[];
  return jobs.length?[{id,label,jobs,workers:jobs.reduce((sum,job)=>sum+job.workers,0)}]:[];
 });
 return {...summary,workplaces,categories};
}
export function nationalEconomy(state,ownerId=state.playerId){
 if(!nationalDemographics.has(state.settlements))nationalDemographics.set(state.settlements,new Map());
 const reports=nationalDemographics.get(state.settlements);
 if(!reports.has(ownerId)){
  const towns=state.settlements.filter(town=>town.ownerId===ownerId),cohorts=aggregateCohorts(towns);
  reports.set(ownerId,{cohorts,population:cohortTotal(cohorts),
   housing:towns.reduce((sum,town)=>sum+town.housing,0),
   unhoused:towns.reduce((sum,town)=>sum+Math.max(0,cohortTotal(town.cohorts)-town.housing),0),towns});
 }
 const population=reports.get(ownerId);
 // An inventory change alone does not invalidate any headcounts.
 const previous=nationalLabour.get(population);
 let totals=previous?.totals;
 if(!previous||previous.assignments!==state.assignments||previous.routes!==state.transportRoutes||previous.duty!==state.council?.duty||previous.formations!==formations(state)||previous.policy!==state.laborPolicy){
  totals={eligible:0,assigned:0,activeCarriers:0,overcommitted:0,unassigned:0};
  for(const town of population.towns){
   const labour=workforceSummary(state,town);
   totals.eligible+=labour.eligible;
   totals.assigned+=labour.assigned;
   totals.activeCarriers+=labour.activeCarriers;
   totals.overcommitted+=labour.overcommitted;
   totals.unassigned+=labour.unassigned;
  }
  nationalLabour.set(population,{duty:state.council?.duty,formations:formations(state),assignments:state.assignments,routes:state.transportRoutes,policy:state.laborPolicy,totals});
 }
 return {...population,...totals,
  inventories:Object.values(state.inventories).filter(inventory=>inventory.ownerId===ownerId)};
}

export function reconcileEconomy(previous,next){
 if(previous.settlements===next.settlements&&previous.facilities===next.facilities)return next;
 const index=economicIndex(next),old=economicIndex(previous);
 let inventories=next.inventories;
 const editableInventories=()=>{
  if(inventories===next.inventories)inventories={...inventories};
  return inventories;
 };
 for(const inventory of Object.values(inventories)){
  const holder=index.holders.get(inventory.holderId),former=old.holders.get(inventory.holderId);
  const reason=inventoryRelocationError(inventory,former,holderProfile(holder)?holder:null);
  if(reason)throw Error(reason);
  if(!holderProfile(holder))delete editableInventories()[inventory.id];
  for(const entry of Object.values(inventory.reservations)){
   if(entry.requester.type==='entity'&&!index.holders.has(entry.requester.id))
    throw Error('Clear this entity’s inventory reservations before removing it.');
  }
 }
 for(const holder of index.holders.values()){
  const profile=holderProfile(holder),id=inventoryId(holder.id);
  if(profile&&!inventories[id])editableInventories()[id]=makeInventory(holder,profile);
 }
 const remaining=new Map(next.settlements.map(town=>[town.id,Math.max(0,eligibleWorkers(town.cohorts,next.laborPolicy)-(next.council?.duty?.[town.id]??0)-militaryWorkers(next,town.id)-transportWorkers(next,town.id))])),assignments={};
 for(const [id,assignment] of Object.entries(next.assignments).sort(([a],[b])=>a.localeCompare(b))){
  const site=index.holders.get(id),capacity=workplace(site);
  if(!capacity||site.settlementId!==assignment.settlementId)continue;
  const workers=Math.min(assignment.workers,capacity.maximum,remaining.get(assignment.settlementId)??0);
  if(!workers)continue;
  assignments[id]={...assignment,workers};
  remaining.set(assignment.settlementId,remaining.get(assignment.settlementId)-workers);
 }
 const sameAssignments=Object.keys(assignments).length===Object.keys(next.assignments).length&&
  Object.entries(assignments).every(([id,{settlementId,workers}])=>
   next.assignments[id]?.settlementId===settlementId&&next.assignments[id].workers===workers);
 return {...next,inventories,assignments:sameAssignments?next.assignments:assignments};
}

function assign(state,input,owner){
 const site=economicIndex(state).holders.get(input.holderId),capacity=workplace(site);
 if(!capacity||site.ownerId!==owner||!nonnegative(input.workers)||input.workers>capacity.maximum)
  throw Error('Choose a valid workplace staffing level.');
 const town=economicIndex(state).holders.get(site.settlementId);
 const report=workforceSummary(state,town),current=state.assignments[site.id]?.workers??0;
 if(input.workers>current&&workplaceReport(state,site).planningOnly)throw Error('This worksite is planned only and cannot take workers yet.');
 if(input.workers>report.unassigned+current)throw Error('This settlement has too few unassigned eligible workers.');
 const assignments={...state.assignments};
 if(input.workers)assignments[site.id]={settlementId:town.id,workers:input.workers};
 else delete assignments[site.id];
 return {...state,assignments};
}

function inventoryScope(state,inventory){
 const holder=economicIndex(state).holders.get(inventory.holderId);
 return {nationId:inventory.ownerId,settlementId:holder.definitionId==='settlement'?holder.id:holder.settlementId??null};
}

export function transaction(state,operation,reason,resourceId,amount,{from,to,reservation}={}){
 return {day:state.day,operation,reason,resourceId,amount,
  ...(from?{from:from.id,source:inventoryScope(state,from)}:{}),
  ...(to?{to:to.id,destination:inventoryScope(state,to)}:{}),
  ...(reservation?{reservationId:reservation.id,purpose:reservation.purpose,requester:{...reservation.requester}}:{})};
}

export function localDepositPlan(inventories,resource,requested,usageFor){
 const scale=10**measurement(resource).precision;
 let outstanding=requested;
 const placements=[];
 const hasDedicatedStorage=inventories.some(inventory=>storageProfiles[inventory.profile]?.preferCompatible);
 const ordered=hasDedicatedStorage?inventories.toSorted((a,b)=>
  Number(!!storageProfiles[b.profile]?.preferCompatible)-Number(!!storageProfiles[a.profile]?.preferCompatible)):inventories;
 for(const inventory of ordered){
  if(!outstanding)break;
  const ticks=depositCapacityTicks(inventory,resource,outstanding,usageFor?.(inventory));
  if(!ticks)continue;
  placements.push({inventory,amount:ticks/scale});
  outstanding-=ticks;
 }
 return {placements,accepted:(requested-outstanding)/scale,outstanding};
}

function depositIntoNetwork(state,town,input,radius){
 const {resourceId,amount}=input;
 const requested=quantityTicks(resourceId,amount);
 if(requested<=0)throw Error('Enter a positive quantity.');
 const plan=localDepositPlan(localInventories(state,town.id,radius),resourceId,requested);
 if(plan.outstanding)throw Error('The settlement has insufficient compatible storage capacity.');
 const inventories={...state.inventories};
 const events=plan.placements.map(({inventory,amount:placed})=>{
  inventories[inventory.id]=changeInventory(inventory,'deposit',resourceId,placed);
  return transaction(state,'deposit',input.reason,resourceId,placed,{to:inventory});
 });
 return recordEconomicTransactions({...state,inventories},events);
}

// A simulation day stages all production and deliveries in one inventory draft.
export function worksiteLedger(state,radius){
 const {holders,bySettlement}=economicIndex(state),networks=new Map(),collection=new Map(),events=[],food=new Map();
 const capacityByTown=new Map(),reachable=new Map();
 // Capacity is a pure measurement of one immutable inventory version.
 // Different material previews can share it; every staged deposit replaces
 // the object, so no stale capacity survives a physical balance change.
 const usages=new WeakMap(),usageFor=inventory=>{
  let usage=usages.get(inventory);
  if(!usage){usage=inventoryUsage(inventory);usages.set(inventory,usage);}
  return usage;
 };
 let inventories=state.inventories;
 const network=townId=>{
  if(!networks.has(townId))networks.set(townId,localInventories(state,townId,radius).map(inv=>inv.id));
  return networks.get(townId);
 };
 const canDeliver=site=>{
  if(!reachable.has(site.id))reachable.set(site.id,deliveryRoute(state,site,holders.get(site.settlementId),radius));
  return reachable.get(site.id);
 };
 const destinationPlan=(site,resourceId,ticks)=>canDeliver(site)?
  localDepositPlan(network(site.settlementId).map(id=>inventories[id]),resourceId,ticks,usageFor):null;
 // Capacity-only previews do not need a sorted placement plan. The total
 // available integer ticks are identical regardless of compatible-dedicated
 // inventory priority. Cache that total for this day's immutable geometry
 // and current staged destination balances, invalidate on actual delivery.
 const deliveryRoom=(townId,resourceId)=>{
  if(!capacityByTown.has(townId))capacityByTown.set(townId,new Map());
  const goods=capacityByTown.get(townId);
  if(!goods.has(resourceId)){
   let room=0;
   for(const id of network(townId)){
    const inventory=inventories[id];
    room+=depositCapacityTicks(inventory,resourceId,Number.MAX_SAFE_INTEGER-room,usageFor(inventory));
    if(room===Number.MAX_SAFE_INTEGER)break;
   }
   goods.set(resourceId,room);
  }
  return goods.get(resourceId);
 };
 const write=inventory=>{
  if(inventories===state.inventories)inventories={...inventories};
  inventories[inventory.id]=inventory;
 };
 return {
  inventory(site){return inventories[inventoryId(site.id)];},
  harvest(site,resourceId,amount){
   const to=this.inventory(site);
   write(changeInventory(to,'deposit',resourceId,amount));
   events.push(transaction(state,'deposit','production',resourceId,amount,{to}));
  },
  collectionCapacity(site,resourceId,target){
   const townId=site.settlementId;
   if(!collection.has(townId))collection.set(townId,new Map());
   const goods=collection.get(townId);
   if(!goods.has(resourceId)){
    // Staged field stock and reservations already occupy real space.
    let stocked=0;
    for(const id of network(townId))stocked+=quantityTicks(resourceId,inventories[id].goods[resourceId]??0);
    for(const field of bySettlement.get(townId)??[]){
     if(field.region)stocked+=quantityTicks(resourceId,this.inventory(field)?.goods[resourceId]??0);
    }
    goods.set(resourceId,stocked);
   }
   return Math.max(0,target-goods.get(resourceId));
  },
  collect(site,resourceId,ticks){
   this.harvest(site,resourceId,quantityFromTicks(resourceId,ticks));
   const goods=collection.get(site.settlementId);
   goods.set(resourceId,goods.get(resourceId)+ticks);
  },
  deliveryCapacity(site,resourceId,ticks){
   return ticks&&canDeliver(site)?Math.min(ticks,deliveryRoom(site.settlementId,resourceId)):0;
  },
  deliver(site,resourceId,ticks){
   const from=this.inventory(site);
   if(!from)return 0;
   const plan=destinationPlan(site,resourceId,Math.min(ticks,quantityTicks(resourceId,availableQuantity(from,resourceId))));
   if(!plan?.accepted)return 0;
   capacityByTown.delete(site.settlementId);
   const parcel=withdrawParcel(from,resourceId,plan.accepted);
   write(parcel.inventory);
   let condition=parcel.condition,ages=parcel.ages,left=plan.accepted;
   for(const {inventory:to,amount} of plan.placements){
    let taken;
    if(condition){
     const part=splitCondition(resourceId,condition,amount,left);
     taken=part.taken;
     condition=part.remaining;
     left-=amount; // Condition-tracked goods are whole pieces.
    }
    const age=splitAges(ages,resourceId,amount);ages=age.left;
    write(depositParcel(to,resourceId,amount,taken,movedParcelAges(state,resourceId,amount,age.taken,from,to)));
    events.push(transaction(state,'delivery','distribution',resourceId,amount,{from,to}));
   }
   if(registry.definitions.get(resourceId).components.food){
    const delivered=food.get(site.settlementId)??{...state.foodDeliveries?.[site.settlementId]};
    delivered[resourceId]=addQuantity(resourceId,delivered[resourceId]??0,plan.accepted);
    food.set(site.settlementId,delivered);
   }
   return plan.accepted;
  },
  finish(next){
   const foodDeliveries=food.size?{...next.foodDeliveries,...Object.fromEntries(food)}:next.foodDeliveries;
   return recordEconomicTransactions({...next,inventories,foodDeliveries},events);
  }
 };
}

function reservationCommand(state,input,inventory,owner){
 const {requester,resourceId,amount}=input;
 if(requester?.type==='project'&&typeof requester.id==='string'&&requester.id.startsWith('construction:'))
  throw Error('Construction manages these reservations.');
 if(input.type==='reserve-goods'){
  if(!Number.isSafeInteger(state.nextReservationId+1))throw Error('Reservation ID space is exhausted.');
  if(!validRequester(requester)||requester.type==='entity'&&(requester.id===researchId(owner)||economicIndex(state).holders.get(requester.id)?.ownerId!==owner))
   throw Error('Choose an owned requesting entity or a project reference.');
  const id='reservation:'+state.nextReservationId;
  const reservation={id,inventoryId:inventory.id,resourceId,amount,purpose:input.purpose,requester};
  const next=reserveInventory(inventory,reservation);
  const event=transaction(state,'reserve','reservation',resourceId,amount,{from:inventory,reservation});
  return recordEconomicTransactions({...state,nextReservationId:state.nextReservationId+1,
   inventories:{...state.inventories,[inventory.id]:next}},[event]);
 }
 const reservation=inventory.reservations[input.reservationId];
 const consume=input.type==='consume-reservation';
 const cancel=input.type==='cancel-reservation';
 const next=settleReservation(inventory,input.reservationId,requester,consume?'consume':cancel?'cancel':'release',amount);
 const event=transaction(state,consume?'consume-reservation':'release',consume?input.reason??'consumption':'reservation',
  reservation.resourceId,cancel?reservation.amount:amount??reservation.amount,{from:inventory,reservation});
 return recordEconomicTransactions({...state,inventories:{...state.inventories,[inventory.id]:next}},[event]);
}

export function economicCommand(state,input,world){
 const owner=input.ownerId??state.playerId;
 if(input.type==='configure-scenario'){
  if(state.playerId)throw Error('Starting civilization settings are locked after founding.');
  validateStartingSupplies(input.scenario);
  return {...state,scenario:structuredClone(input.scenario)};
 }
 if(!state.nations.some(nation=>nation.id===owner))throw Error('Choose an existing owner.');
 if(['assign-workers','reassign-workers','set-retention'].includes(input.type)){
  const {fromHolderId,holderId,workers,retention}=input;
  const {holders}=economicIndex(state);
  function job(id){
   const route=routeCrews(state).byId.get(id),site=route??holders.get(id);
   const town=holders.get(route?route.originId:site?.settlementId);
   if(!town||town.ownerId!==owner||!route&&(!workplace(site)||site.ownerId!==owner))
    throw Error('Choose a valid workplace staffing level.');
   return {route,site,town,count:route?route.workers:state.assignments[id]?.workers??0};
  }
  function replace(current,entry,next){
   if(entry.site.definitionId==='research'){
    const row=current.research[owner];
    return {...current,research:{...current.research,[owner]:{...row,project:{...row.project,retention:next.retention}}}};
   }
   if(entry.site.definitionId===primitiveHousing.id){
    return {...current,settlements:current.settlements.map(town=>town.id===entry.town.id?
     {...town,housingProject:{...town.housingProject,retention:next.retention}}:town)};
   }
   const key=entry.route?'transportRoutes':'facilities';
   return {...current,[key]:current[key].map(row=>row===entry.site?next:row)};
  }
  function resize(current,entry,count){
   if(entry.route?.trip)throw Error('Committed until return');
   if(!entry.route)return assign(current,{holderId:entry.site.id,workers:count},owner);
   if(!nonnegative(count)||count>entry.count+workforceSummary(current,entry.town).unassigned)
    throw Error('Not enough free workers at this origin.');
   return replace(current,entry,resizeTransportCrew(entry.route,count));
  }
  const target=job(holderId);
  if(input.type==='set-retention'){
   if(!['low','normal','high'].includes(retention))throw Error('Choose low, normal or high retention.');
   return replace(state,target,{...target.site,retention});
  }
  if(input.type==='assign-workers')return resize(state,target,workers);
  const source=job(fromHolderId);
  if(source.site===target.site||source.town!==target.town||!nonnegative(workers)||!workers||workers>source.count)
   throw Error('Choose available workers in the same settlement labour pool.');
  if(source.route?.trip||target.route?.trip)throw Error('Committed until return');
  if(!target.route&&target.count+workers>workplace(target.site).maximum)
   throw Error('The destination workplace would exceed its staffing limit.');
  // The intermediate state is immutable and never published or reconciled.
  return resize(resize(state,source,source.count-workers),target,target.count+workers);
 }

 const index=economicIndex(state);
 const town=index.holders.get(input.settlementId);
 if(input.type==='update-demographics'){
  if(town?.definitionId!=='settlement'||town.ownerId!==owner||!validCohorts(input.cohorts))throw Error('Invalid settlement demographics.');
  if(eligibleWorkers(input.cohorts,state.laborPolicy)<transportWorkers(state,town.id))
   throw Error('Reduce the settlement’s supply-route crews before changing its workforce.');
  const next={...state,settlements:state.settlements.map(record=>record.id===town.id?
   {...record,cohorts:{...input.cohorts}}:record)};
  return reconcilePopulationStaffing(next,{townIds:[town.id]}).state;
 }
 const {resourceId,amount}=input;
 if(input.type==='deposit-local-goods'){
  if(town?.definitionId!=='settlement'||town.ownerId!==owner)throw Error('Choose an owned settlement.');
  return depositIntoNetwork(state,town,input,world.radius);
 }
 const inventory=state.inventories[input.inventoryId];
 if(!inventory||inventory.ownerId!==owner)throw Error('Choose an owned inventory.');
 if(input.type==='reserve-goods'||input.type.endsWith('-reservation'))return reservationCommand(state,input,inventory,owner);
 const sourceHolder=index.holders.get(inventory.holderId);
 if(input.type==='transfer-goods'){
  const target=state.inventories[input.toInventoryId];
  const network=localInventories(state,sourceHolder.settlementId??sourceHolder.id,world.radius);
  if(!target||target===inventory||target.ownerId!==owner||!network.includes(inventory)||!network.includes(target)||
   distanceM(sourceHolder.position,index.holders.get(target.holderId).position,world.radius)>state.logistics.localStorageM)
   throw Error('Transfers require two inventories in the same settlement storage network.');
  const {inventory:source,condition,ages}=withdrawParcel(inventory,resourceId,amount);
  const destination=depositParcel(target,resourceId,amount,condition,movedParcelAges(state,resourceId,amount,ages,inventory,target));
  const event=transaction(state,'transfer','distribution',resourceId,amount,{from:inventory,to:target});
  return recordEconomicTransactions({...state,inventories:{...state.inventories,[inventory.id]:source,[target.id]:destination}},[event]);
 }
 const deposit=input.type==='deposit-goods';
 const operation=deposit?'deposit':'withdraw';
 const reason=input.reason??(deposit?'production':'consumption');
 const restored=changeInventory(inventory,operation,resourceId,amount);
 const event=transaction(state,operation,reason,resourceId,amount,deposit?{to:inventory}:{from:inventory});
 return recordEconomicTransactions({...state,inventories:{...state.inventories,[inventory.id]:restored}},[event]);
}

export function validEconomy(state){
 if([state.facilities,state.transportRoutes??[]].some(rows=>!Array.isArray(rows)||
  rows.some(row=>row?.retention!==undefined&&!['normal','low','high'].includes(row.retention))))return false;
 if(!validScenario(state.scenario)||!isRecord(state.laborPolicy)||
  !Object.keys(defaultLaborPolicy).every(key=>nonnegative(state.laborPolicy[key])&&state.laborPolicy[key]<=MAX_AGE+1)||
  state.laborPolicy.retirementAge<=state.laborPolicy.minimumAge||
  state.laborPolicy.militaryMaximumAge<state.laborPolicy.militaryMinimumAge||!validLogistics(state.logistics)||
  !Number.isSafeInteger(state.nextReservationId)||state.nextReservationId<1||
  !validEconomicHistory(state.economicHistory,state.day,{playerId:state.playerId})||!isRecord(state.inventories)||!isRecord(state.assignments)||
  !Array.isArray(state.transactions)||state.transactions.length>RECENT_TRANSACTIONS||
  !state.nations.every(nation=>Array.isArray(nation.knowledge)&&new Set(nation.knowledge).size===nation.knowledge.length&&
   nation.knowledge.every(id=>inheritedKnowledge.has(id)||learnedKnowledge.has(id))))return false;
 const {holders}=economicIndex(state);
 if(!state.settlements.every(town=>validCohorts(town.cohorts)&&nonnegative(town.housing)))return false;
 const reservationIds=new Set();
 for(const [id,inventory] of Object.entries(state.inventories)){
  const holder=holders.get(inventory?.holderId);
  if(!validInventory(inventory)||id!==inventory.id||!holder||holder.ownerId!==inventory.ownerId||
   holderProfile(holder)!==inventory.profile)return false;
  for(const {id:reservationId,requester} of Object.values(inventory.reservations)){
   if(Number(reservationId.split(':')[1])>=state.nextReservationId||reservationIds.has(reservationId)||
    requester.type==='entity'&&(requester.id===researchId(inventory.ownerId)||holders.get(requester.id)?.ownerId!==inventory.ownerId))return false;
   reservationIds.add(reservationId);
  }
 }
 for(const holder of holders.values())if(holderProfile(holder)&&!Object.hasOwn(state.inventories,inventoryId(holder.id)))return false;
 const counts=new Map();
 for(const [id,assignment] of Object.entries(state.assignments)){
  const site=holders.get(id),capacity=workplace(site);
  if(!capacity||!assignment||site.settlementId!==assignment.settlementId||!nonnegative(assignment.workers)||
   !assignment.workers||assignment.workers>capacity.maximum)return false;
  counts.set(site.settlementId,(counts.get(site.settlementId)??0)+assignment.workers);
 }
 if(state.settlements.some(town=>!transportStaffingValid(state,town,(counts.get(town.id)??0)+(state.council?.duty?.[town.id]??0)+militaryWorkers(state,town.id))))return false;
 return state.transactions.every((event,i)=>validTransaction(event,state.day)&&
  (event.reservationId===undefined||/^reservation:[1-9][0-9]*$/.test(event.reservationId)&&
   Number(event.reservationId.split(':')[1])<state.nextReservationId)&&
  (i===0||state.transactions[i-1].day<=event.day));
}

// Version 4 already stored physical balances, but used one hold per good.
export function upgradeInventoryHolds(state){
 let nextReservationId=1;
 const inventories=Object.fromEntries(Object.entries(state.inventories).map(([id,{reserved,...inventory}])=>{
  const reservations={};
  for(const [resourceId,amount] of Object.entries(reserved??{})){
   const key='reservation:'+nextReservationId++;
   reservations[key]={id:key,inventoryId:id,resourceId,amount,purpose:'Imported inventory hold',
    requester:{type:'project',id:'imported-hold'}};
  }
  return [id,{...inventory,reservations}];
 }));
 return {...state,inventories,nextReservationId,logistics:{...defaultLogistics},
  scenario:{...scenarioSettings(),...state.scenario},
  laborPolicy:{...defaultLaborPolicy,...state.laborPolicy},economicHistory:emptyEconomicHistory(),transactions:[]};
}

export function upgradeEconomy(state){
 const defaults=initialEconomy(),inventories={};
 const settlements=state.settlements.map(({population=0,inventory={},assigned,...town})=>{
  const record={...town,cohorts:seedCohorts(population,earlyTribe.defaults.weights),housing:population};
  const storage=makeInventory(record,'settlement');
  inventories[storage.id]={...storage,goods:Object.fromEntries(Object.entries(inventory).filter(([,amount])=>amount>0))};
  return record;
 });
 const next={...state,...defaults,settlements,inventories,
  nations:state.nations.map(nation=>({...nation,knowledge:[...earlyTribe.knowledge]})),rules:{...state.rules}};
 delete next.rules.population;delete next.rules.inventory;delete next.rules.workforceFraction;
 return reconcileEconomy(state,next);
}


export function economicActivity(transactions){
 const byReason=new Map();
 for(const event of transactions){
  if(!byReason.has(event.reason))byReason.set(event.reason,new Map());
  const resources=byReason.get(event.reason),current=resources.get(event.resourceId)??0;
  resources.set(event.resourceId,addQuantity(event.resourceId,current,event.amount));
 }
 return byReason;
}
