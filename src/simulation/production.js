import {charterProductivity} from '../definitions/development.js';
import {aboveReserves,candidates,editOrders,finishOrder,lotsNeeded,primaryGood,stockOf,validOrders} from './production-orders.js';
import {afterSeedReserve} from './seed-reserves.js';
import {planThroughput,productiveRate,wholeLots} from './throughput.js';
import {foodWorkLoss} from './food.js';
import {hauling} from '../definitions/extraction.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {primitiveHousing} from '../definitions/housing.js';
import {cohortTotal} from './demographics.js';
import {routeCrews} from './transport.js';
import {processingRecipes,siteRecipes,recipeMaterials} from '../definitions/production.js';
import {economicIndex,housingId,localDepositPlan,localInventories,reconcileEconomy,storageReach,transaction} from './economy.js';
import {recordEconomicTransactions} from './economic-history.js';
import {budgetFor,labourForDay,reconcileLabour,spend} from './extraction.js';
import {availableQuantity,changeInventory,reserveInventory,settleReservation} from './inventory.js';
import {addQuantity,quantityFromTicks,quantityTicks} from './quantity.js';
import {industrialOrderBlocker} from './regional-industry.js';

export const facilityActions=new Set(['production-order','queue-construction','set-facility-recipe','queue-housing','cancel-housing']);
const isHousing=site=>site.definitionId===primitiveHousing.id;
const definition=site=>isHousing(site)?primitiveHousing:geographicDefinitions.get(site.definitionId);
const requesterFor=site=>({type:'project',id:'construction:'+site.id});
const ownerKnows=(state,site,id)=>state.nations.find(nation=>nation.id===site.ownerId)?.knowledge.includes(id);
const connected=(state,site,town,radius)=>town?.ownerId===site.ownerId&&
 storageReach(town,site.position,radius)<=state.logistics.localStorageM;
export {connected as storageConnected};

const canQueueHousing=(state,town)=>town?.definitionId==='settlement'&&town.ownerId===state.playerId&&
 !town.placementWarning&&!town.housingProject&&cohortTotal(town.cohorts)>0&&
 ownerKnows(state,town,primitiveHousing.knowledge)&&Number.isSafeInteger(town.housing+primitiveHousing.capacity);

function housingCommand(state,input,radius){
 const index=economicIndex(state),town=index.holders.get(input.settlementId);
 if(town?.definitionId!=='settlement'||town.ownerId!==state.playerId)throw Error('Choose an owned settlement.');
 if(input.type==='queue-housing'){
  const id=housingId(town.id);
  if(!canQueueHousing(state,town)||index.holders.has(id)||routeCrews(state).byId.has(id))
   throw Error('Choose an inhabited settlement with Primitive shelter and no active housing project.');
  const next={...town,housingProject:{phase:'waiting',hours:0,holds:[]}};
  return {...state,settlements:state.settlements.map(row=>row===town?next:row)};
 }
 const site=index.housingSites.get(town.id);
 if(site?.construction.phase!=='waiting')throw Error('Housing can only be cancelled before construction starts.');
 const cleared=releaseBuildingMaterials(state,{id:site.id},radius);
 const {housingProject,...next}=town;
 let assignments=cleared.assignments;
 if(assignments[site.id]){
  assignments={...assignments};
  delete assignments[site.id];
 }
 return reconcileLabour(state,{...cleared,assignments,settlements:cleared.settlements.map(row=>row===town?next:row)},input);
}

export function facilityCommand(state,input,radius){
 if(input.type==='queue-housing'||input.type==='cancel-housing')return housingCommand(state,input,radius);
 const site=economicIndex(state).holders.get(input.id);
 if(!site?.construction||isHousing(site)||site.ownerId!==state.playerId)throw Error('Choose an owned facility.');
 let next;
 if(input.type==='production-order')next=editOrders(site,state.nations.find(n=>n.id===site.ownerId).knowledge,input);
 else if(input.type==='queue-construction'){
  if(site.construction.phase!=='plan')throw Error('This plan is already queued.');
  next={...site,construction:{...site.construction,phase:'waiting'}};
 }else{
  if(site.orders)throw Error('Cancel production orders before selecting a manual recipe.');
  const recipe=processingRecipes.get(input.recipeId);
  if(site.lifecycle!=='established'||!siteRecipes.has(site.definitionId)||site.batch||input.recipeId!==null&&
   (recipe?.site!==site.definitionId||!ownerKnows(state,site,recipe.knowledge)))
   throw Error('Choose an available recipe after the current batch is complete.');
  next={...site,recipeId:input.recipeId};
  delete next.commerceManaged;
 }
 return {...state,facilities:state.facilities.map(entity=>entity===site?next:entity)};
}

// Each requirement is an ordered list of alternatives in compatible units.
// Withdrawals and holds are planned for the complete cost before posting any.
function planInputs(network,requirements,available,{protectPartial=false,lots=1}={}){
 const debits=[],missing=[],used=new Map();
 for(const requirement of requirements){
  let choice,partial,closest=0;
  for(const option of [requirement,requirement.alternative].filter(Boolean)){
   const pulls=[];
   let remaining=lots===1?option.amount:quantityFromTicks(option.goods[0],quantityTicks(option.goods[0],option.amount)*lots);
   for(const id of option.goods){
    for(const inventory of network){
     if(!remaining)break;
     const key=inventory.id+'/'+id;
     const room=addQuantity(id,available(inventory,id),-(used.get(key)??0));
     const amount=Math.min(remaining,room);
     if(!amount)continue;
     pulls.push({inventory,id,key,amount});
     remaining=addQuantity(id,remaining,-amount);
    }
   }
   if(!remaining){choice=pulls;break;}
   if(protectPartial){
    const filled=1-remaining/option.amount;
    if(filled>closest){closest=filled;partial=pulls;}
   }
  }
  if(!choice){
   missing.push(requirement);
   if(!partial)continue;
   choice=partial;
  }
  for(const {id,key,amount} of choice)used.set(key,addQuantity(id,used.get(key)??0,amount));
  debits.push(...choice);
 }
 return {debits,missing};
}

// Plan the outstanding claim of each waiting project against the same goods
// once per inventory. This is not a persistent reservation: cancelled jobs and
// goods consumed by construction do not constrain the next allocation pass.
function constructionClaims(state,radius,{sites=economicIndex(state).jobSites,network,available=availableQuantity,origins,onQuote}={}){
 const totals=new Map(),claimed=new Map();
 if(origins&&!origins.size)return {totals,claimed};
 const {holders}=economicIndex(state),networks=new Map();
 for(const site of sites){
  if(site.construction.phase!=='waiting'||site.construction.holds.length||origins&&!origins.has(site.settlementId))continue;
  const town=holders.get(site.settlementId);
  if(!connected(state,site,town,radius))continue;
  if(!networks.has(town.id))networks.set(town.id,network?network(town):localInventories(state,town.id,radius));
  const requirements=definition(site).construction.materials;
  const {debits,missing}=planInputs(networks.get(town.id),requirements,
   (inventory,id)=>addQuantity(id,available(inventory,id),-(claimed.get(inventory.id)?.get(id)??0)),
   {protectPartial:true});
  onQuote?.(site,requirements,debits,missing);
  if(!debits.length)continue;
  if(!totals.has(town.id))totals.set(town.id,new Map());
  const goods=totals.get(town.id);
  for(const {inventory,id,amount} of debits){
   if(!claimed.has(inventory.id))claimed.set(inventory.id,new Map());
   const stored=claimed.get(inventory.id);
   stored.set(id,addQuantity(id,stored.get(id)??0,amount));
   goods.set(id,(goods.get(id)??0)+quantityTicks(id,amount));
  }
 }
 return {totals,claimed};
}

export function protectedConstructionStock(state,radius,origins){
 origins??=new Set((state.transportRoutes??[]).filter(route=>route.workers&&!route.trip&&!route.paused).map(route=>route.originId));
 return constructionClaims(state,radius,{origins}).totals;
}

const afterClaims=(available,claims)=>(inventory,id)=>
 addQuantity(id,available(inventory,id),-(claims.get(inventory.id)?.get(id)??0));

const claimReports=new WeakMap();
function reportedClaims(state,radius){
 const cached=claimReports.get(state);
 if(cached?.radius===radius)return cached.claimed;
 const {claimed}=constructionClaims(state,radius);
 claimReports.set(state,{radius,claimed});
 return claimed;
}

const holdsReachNetwork=(holds,network)=>holds.every(hold=>network.some(inventory=>inventory.id===hold.inventoryId));

function afterWithdrawals(network,debits){
 const draft=new Map();
 for(const {inventory,id,amount} of debits){
  draft.set(inventory.id,changeInventory(draft.get(inventory.id)??inventory,'withdraw',id,amount));
 }
 return network.map(inventory=>draft.get(inventory.id)??inventory);
}

export function constructionQuote(state,site,town,radius){
 const {materials,hours}=definition(site).construction;
 const base={materials,hours};
 if(!connected(state,site,town,radius))return {...base,blocker:'Outside the settlement storage network'};
 const network=localInventories(state,town.id,radius);
 const sites=(economicIndex(state).jobs.get(town.id)??[]).filter(site=>site.construction).sort((a,b)=>a.id.localeCompare(b.id));
 const {claimed}=constructionClaims(state,radius,{sites,network:()=>network});
 const {debits,missing}=planInputs(network,materials,afterClaims(availableQuantity,claimed),{protectPartial:true});
 return {...base,missing,commitment:debits.map(({inventory,id,amount})=>({inventoryId:inventory.id,id,amount})),
  demand:constructionMaterialDemand(site,debits,missing).filter(row=>row.missing>0)};
}

// Capacity is shared across all output goods. An incomplete plan commits nothing.
function planOutputs(network,outputs,lots=1){
 const draft=network.slice(),placements=[];
 const index=new Map(draft.map((inventory,i)=>[inventory.id,i]));
 for(const [id,amount] of Object.entries(outputs)){
  const plan=localDepositPlan(draft,id,quantityTicks(id,amount)*lots);
  if(plan.outstanding)return null;
  for(const {inventory,amount} of plan.placements){
   draft[index.get(inventory.id)]=changeInventory(inventory,'deposit',id,amount);
   placements.push({inventory,id,amount});
  }
 }
 return placements;
}

function facilityLedger(state,radius){
 const events=[],produced=new Map(),networks=new Map();
 let inventories=state.inventories,nextReservationId=state.nextReservationId;
 const write=inventory=>{
  if(inventories===state.inventories)inventories={...inventories};
  inventories[inventory.id]=inventory;
 };
 return {
  network(town){
   if(!networks.has(town.id))networks.set(town.id,localInventories(state,town.id,radius).map(inv=>inv.id));
   return networks.get(town.id).map(id=>inventories[id]);
  },
  // Keep newly produced stock physically present for capacity, while excluding
  // it from all input and construction costs for the rest of this day.
  available(inventory,id){
   return addQuantity(id,availableQuantity(inventory,id),-(produced.get(inventory.id)?.[id]??0));
  },
  withdraw(debits){
   for(const {inventory,id,amount} of debits){
    write(changeInventory(inventories[inventory.id],'withdraw',id,amount));
    events.push(transaction(state,'withdraw','consumption',id,amount,{from:inventory}));
   }
  },
  deposit(placements){
   for(const {inventory,id,amount} of placements){
    write(changeInventory(inventories[inventory.id],'deposit',id,amount));
    events.push(transaction(state,'deposit','production',id,amount,{to:inventory}));
    if(!produced.has(inventory.id))produced.set(inventory.id,{});
    const totals=produced.get(inventory.id);
    totals[id]=addQuantity(id,totals[id]??0,amount);
   }
  },
  reserve(site,debits){
   const requester=requesterFor(site);
   if(!Number.isSafeInteger(nextReservationId+debits.length))throw Error('Reservation ID space is exhausted.');
   return debits.map(({inventory,id:resourceId,amount})=>{
    const id='reservation:'+nextReservationId++,inventoryId=inventory.id;
    const reservation={id,inventoryId,resourceId,amount,requester,purpose:'Construction of '+site.name};
    write(reserveInventory(inventories[inventoryId],reservation));
    events.push(transaction(state,'reserve','reservation',resourceId,amount,{from:inventory,reservation}));
    return {inventoryId,id};
   });
  },
  settle(site,holds,consume){
   for(const {inventoryId,id} of holds){
    const from=inventories[inventoryId],reservation=from.reservations[id];
    write(settleReservation(from,id,requesterFor(site),consume?'consume':'cancel'));
    events.push(transaction(state,consume?'consume-reservation':'release',consume?'consumption':'reservation',
     reservation.resourceId,reservation.amount,{from,reservation}));
   }
  },
  finish(next){
   return recordEconomicTransactions({...next,inventories,nextReservationId},events);
  }
 };
}

export function releaseBuildingMaterials(state,input,radius){
 const site=economicIndex(state).holders.get(input.id);
 if(!site?.construction?.holds.length||site.ownerId!==(input.ownerId??state.playerId))return state;
 const ledger=facilityLedger(state,radius);
 ledger.settle(site,site.construction.holds,false);
 return ledger.finish(state);
}

function build(site,ledger,network,budget,state){
 const cost=definition(site).construction,job=site.construction;
 let {phase,hours,holds}=job;
 if(phase==='waiting'&&!holds.length){
  const {debits,missing}=planInputs(network,cost.materials,ledger.available);
  if(missing.length)return site;
  holds=ledger.reserve(site,debits);
 }
 if(!holdsReachNetwork(holds,network)||!budget)return holds===job.holds?site:{...site,construction:{...job,holds}};
 if(phase==='waiting'){
  ledger.settle(site,holds,true);
  phase='building';
  holds=[];
 }
 const spent=Math.min(cost.hours-hours,budget);
 hours+=spent;
 const complete=hours===cost.hours;
 return {...site,construction:{phase:complete?'operational':phase,hours,holds},
  ...(complete?{lifecycle:'established',establishedDay:state.day}:{})};
}

function batchCapacity(recipe){
 const capacity=recipe.capacityLots??1;
 // Multiple lots currently use a single aggregate bill. Alternative materials
 // need allocation per recipe option before these recipes can scale together.
 return capacity>1&&recipeMaterials(recipe).some(row=>row.alternative||row.goods.length>1)?1:capacity;
}
const batchHours=(recipe,batch)=>recipe.hours*(batch?.lots??1);

export function quoteProcessingBatch(recipe,network,budget,minimumDays,available=availableQuantity,limit=Infinity){
 if(budget<=0)return {lots:0,bottleneck:'labour'};
 const requirements=recipeMaterials(recipe);
 const capacity=batchCapacity(recipe);
 const safeLots=capacity===1?1:Math.min(capacity,
  ...requirements.flatMap(row=>[row,row.alternative].filter(Boolean)
   .map(option=>Math.floor(Number.MAX_SAFE_INTEGER/quantityTicks(option.goods[0],option.amount)))),
  ...Object.entries(recipe.outputs).map(([id,amount])=>Math.floor(Number.MAX_SAFE_INTEGER/quantityTicks(id,amount))));
 const staffed=wholeLots(budget*minimumDays/recipe.hours);
 // A small crew can prepay one lot and finish it over more than the minimum days.
 const ceiling=Math.min(limit,safeLots,Math.max(1,staffed));
 const attempt=lots=>{
  const {debits,missing}=planInputs(network,requirements,available,{lots});
  if(missing.length)return {bottleneck:'inputs',missing};
  const destination=afterWithdrawals(network,debits);
  const output=planOutputs(destination,recipe.outputs,lots);
  return output?{lots,debits,destination,output}:{bottleneck:'storage'};
 };
 const maximum=attempt(ceiling);
 if(maximum.lots)return {...maximum,bottleneck:ceiling===capacity?'capacity':'labour'};
 // Find a fundable batch by quoting a bounded number of aggregate plans.
 // Each successful quote commits the exact list of withdrawals and deposits.
 let low=0,high=ceiling,best,lastFailure=maximum;
 while(high-low>1){
  const middle=low+Math.floor((high-low)/2);
  const quote=attempt(middle);
  if(quote.lots){low=middle;best=quote;}
  else{high=middle;lastFailure=quote;}
 }
 return best?{...best,bottleneck:lastFailure.bottleneck}:{lots:0,...lastFailure};
}

function process(site,ledger,network,budget,state,minimumDays,available,limit){
 const recipe=processingRecipes.get(site.recipeId);
 let batch=site.batch,quote;
 if(!recipe||!ownerKnows(state,site,recipe.knowledge))return {site,spent:0};
 if(!batch){
  quote=quoteProcessingBatch(recipe,network,budget,minimumDays,available,limit);
  if(!quote.lots)return {site,spent:0};
  ledger.withdraw(quote.debits);
  batch={hours:0,startedDay:state.day,...(quote.lots>1?{lots:quote.lots}:{})};
 }
 const {lots=1}=batch,target=batchHours(recipe,batch);
 const remaining=target-batch.hours;
 // Funded work keeps its progress while it waits for the recipe's duration or storage.
 const work=planThroughput({capacity:lots,rate:1/recipe.hours,hours:budget,progress:batch.hours/recipe.hours});
 const completed=budget>=remaining;
 const spent=completed?remaining:work.hours;
 const hours=completed?target:batch.hours+spent;
 const output=completed&&state.day-batch.startedDay+1>=minimumDays?
  (quote?.output??planOutputs(network,recipe.outputs,lots)):null;
 if(output){
  ledger.deposit(output);
  return {site:{...site,batch:null,lastBatchDay:state.day,
   ...(recipe.workClass==='manufacturing'?{lastManufacturingBatchDay:state.day}:{})},spent,lots};
 }
 return {site:hours!==site.batch?.hours?{...site,batch:{...batch,hours}}:site,spent};
}

function manufacturingWorkLoss(state,site,recipe=processingRecipes.get(site.recipeId)){
 return recipe?.workClass==='manufacturing'?foodWorkLoss(state.meals?.[site.settlementId]):0;
}

// At sustained severe hunger the physical work also takes at least one
// extra day for a two-day recipe, even if extra workers cover its hours.
const processingDays=(recipe,workLoss)=>recipe?Math.floor(recipe.days/(1-workLoss)+1e-9):null;

export function facilityDay(state,radius){
 const index=economicIndex(state);
 const active=index.jobSites.filter(site=>site.construction.phase==='waiting'||site.construction.phase==='building'||
  site.lifecycle==='established'&&site.recipeId);
 if(!active.length)return state;
 const ledger=facilityLedger(state,radius),labour=labourForDay(state),changed=new Map(),completed=[];
 let assignments=state.assignments,housingChanges,activatedFacility=false;
 // Rotate within each class, but give queued local construction first claim.
 // Only fully funded jobs create real holds; the remainder is applied when
 // starting new batches. An already-started batch has paid for its inputs.
 const start=state.day%active.length, workshops=[], awaiting=new Set();
 for(let i=0;i<active.length;i++){
  const site=active[(start+i)%active.length],town=index.holders.get(site.settlementId);
  if(!connected(state,site,town,radius))continue;
  if(site.lifecycle==='established'){
   workshops.push({site,town});
   continue;
  }
  const budget=budgetFor(state,labour,site,town,state.assignments[site.id]?.workers??0);
  const next=build(site,ledger,ledger.network(town),budget,state);
  if(next.construction.phase==='waiting'&&!next.construction.holds.length)awaiting.add(site);
  if(next===site)continue;
  const housing=isHousing(site),complete=next.lifecycle==='established';
  if(housing){
   housingChanges??=new Map();
   if(complete){
    const {housingProject,...rest}=town;
    housingChanges.set(town.id,{...rest,housing:town.housing+primitiveHousing.capacity});
   }else housingChanges.set(town.id,{...town,housingProject:{...site.construction,...next.construction}});
  }else changed.set(site.id,next);
  spend(labour,site,town,next.construction.hours-site.construction.hours);
  if(complete){
   if(housing)completed.push({type:'complete-housing',day:state.day,entityId:town.id,ownerId:town.ownerId,
    text:town.name+' added shelter for '+primitiveHousing.capacity+' residents.'});
   else{
    activatedFacility=true;
    completed.push({type:'complete-construction',day:state.day,entityId:site.id,text:site.name+' became operational.'});
   }
   const workers=assignments[site.id]?.workers??0,max=definition(site).staffing?.maximum??0;
   if(workers>max){
    if(assignments===state.assignments)assignments={...assignments};
    if(max)assignments[site.id]={...assignments[site.id],workers:max};
    else delete assignments[site.id];
   }
  }
 }
 if(workshops.length){
  const {claimed}=constructionClaims(state,radius,{sites:active.filter(site=>awaiting.has(site)),available:ledger.available,network:ledger.network});
  const available=afterClaims(ledger.available,claimed),seedAvailability=new Map();
  const busy=new Set(),pending=new Map();
  const track=(town,site,direction)=>{
   if(!site.batch)return;
   for(const [id,value] of Object.entries(processingRecipes.get(site.recipeId).outputs)){
    const key=town.id+'/'+id;
    pending.set(key,(pending.get(key)??0)+direction*value*(site.batch.lots??1));
   }
  };
  for(const {site,town} of workshops)track(town,site,1);
  for(const {site,town,index} of candidates(workshops)){
   if(busy.has(site))continue;
   const order=site.orders?.[index];
   if(!site.batch&&order?.regionalProgram&&industrialOrderBlocker(state,site))continue;
   const budget=budgetFor(state,labour,site,town,state.assignments[site.id]?.workers??0);
   const recipe=processingRecipes.get(order?.recipeId??site.recipeId),workLoss=manufacturingWorkLoss(state,site,recipe);
   const charterRate=charterProductivity(town,recipe?.workClass);
   const multiplier=(1-workLoss)*charterRate;
   const network=ledger.network(town);
   if(!seedAvailability.has(town.id))seedAvailability.set(town.id,afterSeedReserve(state,town.id,network,available));
   const limit=order&&!site.batch?lotsNeeded(recipe,order,network,pending.get(town.id+'/'+primaryGood(recipe))):Infinity;
   if(limit<=0)continue;
   const inputs=seedAvailability.get(town.id);
   const availableStock=order&&!site.batch?aboveReserves(network,inputs,order.reserves):inputs;
   const current=order&&!site.batch?{...site,recipeId:order.recipeId}:site;
   const result=process(current,ledger,network,productiveRate(budget,{access:multiplier}),state,processingDays(recipe,workLoss),availableStock,limit);
   if(result.site===current)continue;
   busy.add(site);
   track(town,site,-1);
   track(town,result.site,1);
   if(site.orders||site.finishOnly){
    if(result.site.batch){
     if(!site.batch)result.site.batch.orderIndex=index;
    }else result.site=finishOrder(result.site,index,recipe,result.lots);
   }
   if(result.site!==site)changed.set(site.id,result.site);
   spend(labour,site,town,result.spent/charterRate);
  }
 }
 const next=ledger.finish({...state,worksiteLabour:labour,
  facilities:changed.size?state.facilities.map(site=>changed.get(site.id)??site):state.facilities,
  settlements:housingChanges?state.settlements.map(town=>housingChanges.get(town.id)??town):state.settlements,
  events:completed.length?[...state.events,...completed]:state.events});
 if(!completed.length)return next;
 const operational=activatedFacility?reconcileEconomy(state,{...next,assignments}):{...next,assignments};
 return reconcileLabour(next,operational,{type:'complete-construction'});
}

// A fresh batch needs both elapsed days and enough worker-hours.
function productionTiming(state,site,recipe,town=economicIndex(state).holders.get(site.settlementId)){
 const workLoss=manufacturingWorkLoss(state,site,recipe);
 const minimumDays=processingDays(recipe,workLoss);
 const hoursPerWorker=hauling.hoursPerWorker*(1-workLoss)*charterProductivity(town,recipe?.workClass);
 const crewHours=(state.assignments[site.id]?.workers??0)*hoursPerWorker;
 const requiredHours=recipe?batchHours(recipe,site.batch):null;
 const expectedDays=recipe&&crewHours>0?Math.max(minimumDays,Math.ceil(requiredHours/crewHours-1e-9)):null;
 const workersForFastestBatch=recipe?Math.ceil(requiredHours/(minimumDays*hoursPerWorker)-1e-9):null;
 return {workLoss,minimumDays,crewHours,expectedDays,workersForFastestBatch,requiredHours,
  capacityLots:recipe?batchCapacity(recipe):null};
}

export function staffedProductionDays(state,site,recipe){
 return productionTiming(state,site,recipe).expectedDays;
}

// Estimate current order-driven demand without running the simulation. A funded
// batch has already paid for its materials; count its output toward targets.
// One candidate per workshop shares the same priority and reserve rules as
// facilityDay. Missing inputs are prospective demand, not physical stock.
export function workshopOutlook(state,town,network,radius,horizon){
 const sites=(economicIndex(state).jobs.get(town.id)??[]).filter(site=>
  site.lifecycle==='established'&&site.recipeId&&connected(state,site,town,radius));
 if(!sites.length)return [];
 const pending=new Map(),rows=[],ready=[],delays=new Map();
 const addPending=(recipe,lots)=>{
  for(const [id,amount] of Object.entries(recipe.outputs))
   pending.set(id,(pending.get(id)??0)+amount*lots);
 };
 for(const site of sites){
  if(!site.batch){ready.push({site,town});continue;}
  const recipe=processingRecipes.get(site.recipeId),lots=site.batch.lots??1;
  addPending(recipe,lots);
  const timing=productionTiming(state,site,recipe,town);
  const remainingHours=timing.requiredHours-site.batch.hours;
  const workDays=remainingHours<=1e-9?0:timing.crewHours?
   Math.ceil(remainingHours/timing.crewHours-1e-9):Infinity;
  const remaining=Math.max(1,workDays,timing.minimumDays-(state.day-site.batch.startedDay+1));
  delays.set(site.id,remaining);
  rows.push({recipe,paid:lots,output:remaining<=horizon?lots/horizon:0,inputs:[]});
  if(site.finishOnly||remaining>=horizon)continue;
  const after=site.orders?finishOrder(site,site.batch.orderIndex,recipe,lots):site;
  ready.push({site:{...after,batch:null},town});
 }
 const seeded=afterSeedReserve(state,town.id,network,afterClaims(availableQuantity,reportedClaims(state,radius)));
 const chosen=new Set(),fallback=new Map();
 const take=(site,recipe,order,inputs,limit)=>{
  const days=productionTiming(state,site,recipe,town).expectedDays;
  if(!days||limit<=0)return;
  const time=Math.max(0,horizon-(delays.get(site.id)??0));
  const lots=Math.min(limit,time/days);
  if(!(lots>0))return;
  const rate=lots/horizon;
  chosen.add(site.id);
  rows.push({recipe,paid:0,output:rate,inputs:inputs.map(({id,amount})=>({id,amount:amount*rate,next:amount}))});
  // Whole lots are committed against other maintain-stock requests. This
  // reflects the same shared target rather than promising duplicate output.
  if(order)addPending(recipe,lots);
 };
 for(const {site,index} of candidates(ready)){
  if(chosen.has(site.id)||!state.assignments[site.id]?.workers)continue;
  const order=site.orders?.[index],recipe=processingRecipes.get(order?.recipeId??site.recipeId);
  if(order?.regionalProgram&&industrialOrderBlocker(state,site))continue;
  if(!recipe||!ownerKnows(state,site,recipe.knowledge))continue;
  const limit=order?lotsNeeded(recipe,order,network,pending.get(primaryGood(recipe))):Infinity;
  if(limit<=0)continue;
  const available=order?aboveReserves(network,seeded,order.reserves):seeded;
  const requirements=recipeMaterials(recipe);
  const {debits,missing}=planInputs(network,requirements,available);
  if(!missing.length&&(!order||planOutputs(afterWithdrawals(network,debits),recipe.outputs))){
   // Surplus orders consume existing excess only, not hypothetical imports.
   let max=limit;
   if(order?.mode==='surplus'){
    const totals=new Map();
    for(const {id,amount} of debits)totals.set(id,(totals.get(id)??0)+amount);
    for(const [id,amount] of totals){
     const stock=network.reduce((sum,store)=>sum+available(store,id),0);
     max=Math.min(max,Math.floor(stock/amount+1e-9));
    }
   }
   take(site,recipe,order,debits,max);
  }else if((missing.length||!order)&&order?.mode!=='surplus'&&!fallback.has(site.id)){
   // A blocked order may yield to a lower-priority ready order. If none
   // can start, estimate its missing material using the same alternatives.
   const inputs=requirements.map(req=>{
    const options=[req,req.alternative].filter(Boolean);
    const ranked=options.map(option=>({option,stock:option.goods.reduce((n,id)=>
     n+network.reduce((total,store)=>total+available(store,id),0),0)/option.amount}));
    const {option}=ranked.reduce((a,b)=>b.stock>a.stock?b:a);
    const id=option.goods.find(id=>network.some(store=>available(store,id)>0))??option.goods[0];
    return {id,amount:option.amount};
   });
   fallback.set(site.id,{site,recipe,order,inputs,limit});
  }
 }
 for(const {site,recipe,order,inputs,limit} of fallback.values())
  if(!chosen.has(site.id))take(site,recipe,order,inputs,order?lotsNeeded(recipe,order,network,pending.get(primaryGood(recipe))):limit);
 return rows;
}

export function constructionDemand(state,town,network,radius){
 const sites=(economicIndex(state).jobs.get(town.id)??[]).filter(site=>site.construction?.phase==='waiting')
  .sort((a,b)=>a.id.localeCompare(b.id));
 const rows=[];
 constructionClaims(state,radius,{sites,network:()=>network,onQuote(site,requirements,debits,missing){
  rows.push(...constructionMaterialDemand(site,debits,missing));
 }});
 return rows;
}

function constructionMaterialDemand(site,debits,missing){
 const partial=new Map();
 for(const {id,amount} of debits)partial.set(id,addQuantity(id,partial.get(id)??0,amount));
 const rows=[...partial].map(([id,committed])=>({site,id,committed,required:committed,missing:0}));
 for(const requirement of missing){
  const options=[requirement,requirement.alternative].filter(Boolean);
  const covered=option=>option.goods.reduce((sum,id)=>sum+(partial.get(id)??0),0);
  const preferred=options.reduce((best,option)=>covered(option)/option.amount>covered(best)/best.amount?option:best);
  const id=preferred.goods[0],needed=addQuantity(id,preferred.amount,-covered(preferred));
  const alternates=options.flatMap(option=>option.goods.map(resource=>({id:resource,amount:option===preferred?needed:option.amount})));
  rows.push({site,id,committed:0,required:needed,missing:needed,alternates});
 }
 return rows;
}

export function orderReport(state,site,index,radius){
 const order=site.orders[index],recipe=processingRecipes.get(order.recipeId);
 const network=localInventories(state,site.settlementId,radius);
 const stock=stockOf(network,primaryGood(recipe));
 const funded=site.batch?.orderIndex===index;
 const report=facilityReport(state,{...site,recipeId:order.recipeId,batch:funded?site.batch:null},radius,order);
 if(!funded){
  const blocker=order.regionalProgram&&industrialOrderBlocker(state,site);
  if(blocker){report.status=blocker;report.missing=[];}
  else if(lotsNeeded(recipe,order,network)<=0)report.status=order.mode==='quantity'?'Complete':'Stock target met';
  else if(order.paused)report.status='Paused';
  else if(site.batch)report.status='Waiting for current batch';
 }
 if(!funded&&(order.paused||report.status==='Complete'||report.status==='Stock target met'))report.missing=[];
 return {...report,stock};
}

export function facilityReport(state,site,radius,order){
 // The inspector and order desk must agree about protected inputs and
 // target completion. A blocked head order can yield to the next one.
 if(!order&&site.orders&&!site.batch){
  let first;
  for(const {index} of candidates([{site}])){
   const row=orderReport(state,site,index,radius);
   if(row.status==='Ready for the next day')return row;
   first??=row;
  }
  if(first)return first;
 }
 const town=economicIndex(state).holders.get(site.settlementId);
 const workers=state.assignments[site.id]?.workers??0;
 const job=site.construction,recipe=processingRecipes.get(site.recipeId);
 const network=localInventories(state,site.settlementId,radius);
 let status,missing=[],materials=[];
 if(job.phase==='plan')status='Ready to queue construction';
 else if(!connected(state,site,town,radius)||!holdsReachNetwork(job.holds,network))status='Outside the settlement storage network';
 else if(job.phase==='waiting'||job.phase==='building'){
  if(job.phase==='waiting'&&!job.holds.length)({missing}=planInputs(network,definition(site).construction.materials,availableQuantity));
  status=missing.length?'Waiting for materials':!workers?'No builders assigned':job.phase==='waiting'?'Ready to build':'Building';
 }else if(!siteRecipes.has(site.definitionId))status='Operational';
 else if(!recipe)status=site.orders?'All orders paused or complete':'Choose a recipe';
 else if(!ownerKnows(state,site,recipe.knowledge))status='Missing recipe knowledge';
 else if(!workers&&site.batch?.hours!==batchHours(recipe,site.batch))status='No crew assigned';
 else{
  let destination=network,constructionFirst=false,seedFirst=false;
  if(!site.batch){
   const requirements=recipeMaterials(recipe),claims=reportedClaims(state,radius);
   const beforeSeed=afterClaims(availableQuantity,claims);
   const seeded=afterSeedReserve(state,site.settlementId,network,beforeSeed);
   const {debits,missing:lacking}=planInputs(network,requirements,order?aboveReserves(network,seeded,order.reserves):seeded);
   if(order&&lacking.length&&!planInputs(network,requirements,seeded).missing.length)status='Inputs protected by order reserve';
   missing=lacking;
   seedFirst=Boolean(missing.length&&!planInputs(network,requirements,beforeSeed).missing.length);
   constructionFirst=Boolean(missing.length&&claims.size&&!planInputs(network,requirements,availableQuantity).missing.length);
   if(!missing.length){
    destination=afterWithdrawals(network,debits);
    if(order)materials=debits.map(({inventory,id,amount})=>({inventoryId:inventory.id,id,amount}));
   }
  }
  status??=seedFirst?'Inputs held back for seed':constructionFirst?'Inputs held back for queued construction':missing.length?'Missing inputs':!planOutputs(destination,recipe.outputs,site.batch?.lots)?'Output storage is full':
   site.batch?'Batch in progress':'Ready for the next day';
 }
 return {status,workers,recipe,missing,...(order?{materials}:{}),...productionTiming(state,site,recipe,town)};
}

export function housingReport(state,town,radius){
 const hours=primitiveHousing.construction.hours,capacity=town.housing,residents=cohortTotal(town.cohorts);
 const maxWorkers=primitiveHousing.construction.staffing.maximum,materials=primitiveHousing.construction.materials;
 const plan={capacity:primitiveHousing.capacity,hours,maxWorkers,materials};
 const site=economicIndex(state).housingSites.get(town.id);
 let project=null;
 if(site){
  const {status,workers,missing}=facilityReport(state,site,radius);
  const {phase,hours:progress,holds}=site.construction;
  const network=localInventories(state,town.id,radius);
  const localMaterials=materials.map(requirement=>network.reduce((total,inventory)=>
   total+requirement.goods.reduce((sum,id)=>sum+availableQuantity(inventory,id),0),0)+
   holds.reduce((sum,hold)=>{
    const row=state.inventories[hold.inventoryId]?.reservations[hold.id];
    return sum+(requirement.goods.includes(row?.resourceId)?row.amount:0);
   },0));
  project={id:site.id,status,phase,hours:progress,workers,missing,maxWorkers,targetHours:hours,
   addedCapacity:primitiveHousing.capacity,localMaterials};
 }
 return {capacity,residents,unhoused:Math.max(0,residents-capacity),available:Math.max(0,capacity-residents),
  canQueue:Boolean(canQueueHousing(state,town)),project,plan};
}

export function validFacilityJobs(state){
 const index=economicIndex(state),held=new Set();
 for(const town of state.settlements){
  const project=town.housingProject;
  if(project===undefined)continue;
  const site=index.housingSites.get(town.id);
  if(!site||routeCrews(state).byId.has(site.id)||!ownerKnows(state,town,primitiveHousing.knowledge)||
   !Number.isSafeInteger(town.housing+primitiveHousing.capacity)||!['waiting','building'].includes(project.phase)||
   project.retention!==undefined&&!['low','normal','high'].includes(project.retention))return false;
 }
 const day=value=>Number.isSafeInteger(value)&&value>=1&&value<=state.day;
 for(const site of [...state.facilities,...index.housingSites.values()]){
  if(!validOrders(site,site.orders&&state.nations.find(n=>n.id===site.ownerId)?.knowledge))return false;
  if(site.lastManufacturingBatchDay!==undefined&&(!day(site.lastManufacturingBatchDay)||
    !day(site.lastBatchDay)||site.lastManufacturingBatchDay>site.lastBatchDay||
    site.lastManufacturingBatchDay<=site.establishedDay||site.lifecycle!=='established'||
    !(siteRecipes.get(site.definitionId)??[]).some(recipe=>recipe.workClass==='manufacturing')))return false;
  const cost=definition(site).construction,job=site.construction;
  if(!cost){
   if(job!==undefined||site.recipeId!==undefined||site.batch!==undefined||site.lastBatchDay!==undefined)return false;
   continue;
  }
  if(!job||!Array.isArray(job.holds)||!Number.isFinite(job.hours))return false;
  const {phase,hours,holds}=job;
  if(phase==='operational'){
   if(site.lifecycle!=='established'||hours!==cost.hours)return false;
  }else{
   if(site.lifecycle!=='planned'||site.recipeId!==undefined||site.batch!==undefined||site.lastBatchDay!==undefined)return false;
   if(phase==='building'?(hours<=0||hours>=cost.hours):!['plan','waiting'].includes(phase)||hours!==0)return false;
  }
  if(holds.length){
   if(phase!=='waiting')return false;
   const totals={};
   for(const hold of holds){
    const inventory=state.inventories[hold?.inventoryId],reservation=inventory?.reservations[hold?.id];
    const holder=index.holders.get(inventory?.holderId);
    if(!reservation||held.has(hold.id)||inventory.ownerId!==site.ownerId||
     (holder?.settlementId??holder?.id)!==site.settlementId||
     reservation.requester.type!=='project'||reservation.requester.id!==requesterFor(site).id)return false;
    held.add(hold.id);
    const {resourceId:id,amount}=reservation;
    totals[id]=addQuantity(id,totals[id]??0,amount);
   }
   const {debits,missing}=planInputs([totals],cost.materials,(stock,id)=>stock[id]??0);
   if(missing.length)return false;
   for(const {id,amount} of debits)totals[id]=addQuantity(id,totals[id],-amount);
   if(Object.values(totals).some(Boolean))return false;
  }
  const recipe=processingRecipes.get(site.recipeId);
  if(site.recipeId!=null&&(recipe?.site!==site.definitionId||!ownerKnows(state,site,recipe.knowledge)))return false;
  if(site.lastBatchDay!==undefined&&(!siteRecipes.has(site.definitionId)||!day(site.lastBatchDay)||site.lastBatchDay<=site.establishedDay))return false;
  if(site.batch!=null&&(!recipe||!day(site.batch.startedDay)||site.batch.startedDay<=(site.lastBatchDay??site.establishedDay)||
   !Number.isSafeInteger(site.batch.lots??1)||(site.batch.lots??1)<1||(site.batch.lots??1)>batchCapacity(recipe)||
   !Number.isFinite(site.batch.hours)||site.batch.hours<=0||site.batch.hours>batchHours(recipe,site.batch)))return false;
 }
 return Object.values(state.inventories).every(inventory=>Object.values(inventory.reservations).every(reservation=>
  reservation.requester.type!=='project'||!reservation.requester.id.startsWith('construction:')||held.has(reservation.id)));
}
