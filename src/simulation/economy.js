import {distanceM} from '../world/operating-region.js';
import {geographicDefinitions,geographicRules} from '../definitions/geographic.js';
import {defaultLaborPolicy,earlyTribe,inheritedKnowledge,scenarioSettings,validScenario} from '../definitions/scenarios.js';
import {aggregateCohorts,cohortTotal,eligibleWorkers,seedCohorts,validCohorts,MAX_AGE} from './demographics.js';
import {availableQuantity,changeInventory,fits,inventoryId,inventoryUsage,makeInventory,validInventory} from './inventory.js';
import {addQuantity,measurement,quantityTicks} from './quantity.js';

export const economicActions=new Set(['configure-scenario','assign-workers','reassign-workers','update-demographics','deposit-goods',
 'withdraw-goods','reserve-goods','release-goods','transfer-goods','deposit-local-goods']);
const reasons=new Set(['initialization','production','consumption','transfer','reservation','loss']);
const historyLimit=128;
const nonnegative=value=>Number.isSafeInteger(value)&&value>=0;
const isRecord=value=>value&&typeof value==='object'&&!Array.isArray(value);
const indexes=new WeakMap();

export const initialEconomy=()=>({
 scenario:scenarioSettings(),laborPolicy:{...defaultLaborPolicy},inventories:{},assignments:{},transactions:[]
});
export function economicIndex(state){
 const key=state.facilities,cached=indexes.get(key);
 if(cached?.settlements===state.settlements)return cached;
 const holders=new Map([...state.settlements,...key].map(entity=>[entity.id,entity])),bySettlement=new Map();
 for(const site of key){
  if(!bySettlement.has(site.settlementId))bySettlement.set(site.settlementId,[]);
  bySettlement.get(site.settlementId).push(site);
 }
 const next={holders,bySettlement,settlements:state.settlements};
 indexes.set(key,next);
 return next;
}
const definition=entity=>geographicDefinitions.get(entity?.definitionId);
export function holderProfile(holder){
 if(holder?.definitionId==='settlement')return 'settlement';
 if(holder?.lifecycle!=='established')return null;
 return definition(holder)?.storageProfile??(holder.region?'field':null);
}
export function workplace(entity){
 return entity?.lifecycle==='established'?definition(entity)?.staffing??null:null;
}

export function startingSupplies(scenario){
 const goods={food:scenario.foodDays*scenario.population,wood:scenario.wood,stone:scenario.stone,tools:scenario.tools};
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
 return {...state,inventories:{[inventory.id]:inventory},
  transactions:Object.entries(goods).map(([resourceId,amount])=>({day:state.day,reason:'initialization',
   operation:'deposit',resourceId,amount,to:inventory.id}))};
}

export function localInventories(state,townId,radius){
 const index=economicIndex(state),town=index.holders.get(townId);
 if(!town||town.definitionId!=='settlement')return [];
 const linked=index.bySettlement.get(townId)??[];
 const local=linked.filter(site=>definition(site)?.storageProfile&&
  distanceM(town.position,site.position,radius)<=geographicRules.localStorageM);
 return [town,...local].flatMap(holder=>{
  const inventory=state.inventories[inventoryId(holder.id)];
  return inventory?[inventory]:[];
 });
}
export function inventoryTotals(inventories){
 const totals={};
 for(const inventory of inventories)for(const [resource,amount] of Object.entries(inventory.goods)){
  const row=totals[resource]??{stored:0,available:0,reserved:0};
  row.stored=addQuantity(resource,row.stored,amount);
  row.available=addQuantity(resource,row.available,availableQuantity(inventory,resource));
  row.reserved=addQuantity(resource,row.reserved,inventory.reserved[resource]??0);
  totals[resource]=row;
 }
 return totals;
}
export function workforceReport(state,town){
 const population=cohortTotal(town.cohorts),eligible=eligibleWorkers(town.cohorts,state.laborPolicy);
 const workplaces=(economicIndex(state).bySettlement.get(town.id)??[]).filter(workplace).map(site=>{
  const {required,maximum}=workplace(site),workers=state.assignments[site.id]?.workers??0;
  return {site,required,maximum,workers,status:workers>=required?'Fully staffed':'Understaffed'};
 });
 const assigned=workplaces.reduce((sum,item)=>sum+item.workers,0);
 return {population,eligible,assigned,unassigned:eligible-assigned,workplaces};
}
export function nationalEconomy(state,ownerId=state.playerId){
 const towns=state.settlements.filter(town=>town.ownerId===ownerId);
 const ids=new Set(towns.map(town=>town.id)),cohorts=aggregateCohorts(towns);
 const eligible=eligibleWorkers(cohorts,state.laborPolicy);
 const assigned=Object.values(state.assignments).reduce((sum,row)=>sum+(ids.has(row.settlementId)?row.workers:0),0);
 return {cohorts,population:cohortTotal(cohorts),eligible,assigned,unassigned:eligible-assigned,
  housing:towns.reduce((sum,town)=>sum+town.housing,0),
  unhoused:towns.reduce((sum,town)=>sum+Math.max(0,cohortTotal(town.cohorts)-town.housing),0),towns,
  inventories:Object.values(state.inventories).filter(inventory=>inventory.ownerId===ownerId)};
}

export function reconcileEconomy(previous,next){
 if(previous.settlements===next.settlements&&previous.facilities===next.facilities)return next;
 const index=economicIndex(next),old=economicIndex(previous);
 const inventories={...next.inventories};
 for(const inventory of Object.values(inventories)){
  const holder=index.holders.get(inventory.holderId),former=old.holders.get(inventory.holderId);
  const stocked=Object.keys(inventory.goods).length>0;
  if(!holderProfile(holder)){
   if(stocked)throw Error('Empty this inventory before removing its holder.');
   delete inventories[inventory.id];
  }else if(stocked&&holder.region&&former&&
    (holder.settlementId!==former.settlementId||holder.position.some((value,i)=>value!==former.position[i]))){
   throw Error('Empty the worksite inventory before relocating it or changing its settlement.');
  }
 }
 for(const holder of index.holders.values()){
  const profile=holderProfile(holder),id=inventoryId(holder.id);
  if(profile)inventories[id]??=makeInventory(holder,profile);
 }
 const remaining=new Map(next.settlements.map(town=>[town.id,eligibleWorkers(town.cohorts,next.laborPolicy)])),assignments={};
 for(const [id,assignment] of Object.entries(next.assignments).sort(([a],[b])=>a.localeCompare(b))){
  const site=index.holders.get(id),capacity=workplace(site);
  if(!capacity||site.settlementId!==assignment.settlementId)continue;
  const workers=Math.min(assignment.workers,capacity.maximum,remaining.get(assignment.settlementId)??0);
  if(!workers)continue;
  assignments[id]={...assignment,workers};
  remaining.set(assignment.settlementId,remaining.get(assignment.settlementId)-workers);
 }
 return {...next,inventories,assignments};
}

function assign(state,input,owner){
 const site=economicIndex(state).holders.get(input.holderId),capacity=workplace(site);
 if(!capacity||site.ownerId!==owner||!nonnegative(input.workers)||input.workers>capacity.maximum)
  throw Error('Choose a valid workplace staffing level.');
 const town=economicIndex(state).holders.get(site.settlementId);
 const report=workforceReport(state,town),current=state.assignments[site.id]?.workers??0;
 if(input.workers>report.unassigned+current)throw Error('This settlement has too few unassigned eligible workers.');
 const assignments={...state.assignments};
 if(input.workers)assignments[site.id]={settlementId:town.id,workers:input.workers};
 else delete assignments[site.id];
 return {...state,assignments};
}

function transaction(state,operation,reason,resourceId,amount,from,to){
 const event={day:state.day,operation,reason,resourceId,amount,...(from?{from}:{}),...(to?{to}:{})};
 return [...state.transactions.slice(1-historyLimit),event];
}

function depositLocal(state,town,resource,amount,reason,radius){
 const {precision}=measurement(resource),scale=10**precision;
 let remaining=quantityTicks(resource,amount);
 if(remaining<=0)throw Error('Enter a positive quantity.');
 const inventories={...state.inventories};
 let history=state.transactions;
 for(const inventory of localInventories(state,town.id,radius)){
  if(!remaining)break;
  let low=0,high=remaining;
  while(low<high){
   const mid=low+Math.ceil((high-low)/2);
   if(fits(inventory,resource,mid/scale))low=mid;
   else high=mid-1;
  }
  if(!low)continue;
  inventories[inventory.id]=changeInventory(inventory,'deposit',resource,low/scale);
  history=transaction({...state,transactions:history},'deposit',reason,resource,low/scale,null,inventory.id);
  remaining-=low;
 }
 if(remaining)throw Error('The settlement has insufficient compatible storage capacity.');
 return {...state,inventories,transactions:history};
}

export function economicCommand(state,input,world){
 const owner=input.ownerId??state.playerId;
 if(input.type==='configure-scenario'){
  if(state.playerId)throw Error('Starting civilization settings are locked after founding.');
  validateStartingSupplies(input.scenario);
  return {...state,scenario:structuredClone(input.scenario)};
 }
 if(!state.nations.some(nation=>nation.id===owner))throw Error('Choose an existing owner.');
 if(input.type==='assign-workers')return assign(state,input,owner);
 if(input.type==='reassign-workers'){
  const {fromHolderId,holderId,workers}=input;
  const source=state.assignments[fromHolderId],target=economicIndex(state).holders.get(holderId);
  if(fromHolderId===holderId||!source||!target||target.settlementId!==source.settlementId||
   !nonnegative(workers)||workers===0||workers>source.workers)throw Error('Choose workers in the same settlement labour pool.');
  const interim=assign(state,{holderId:fromHolderId,workers:source.workers-workers},owner);
  return assign(interim,{holderId,workers:(state.assignments[holderId]?.workers??0)+workers},owner);
 }

 const index=economicIndex(state);
 const town=index.holders.get(input.settlementId);
 if(input.type==='update-demographics'){
  if(town?.definitionId!=='settlement'||town.ownerId!==owner||!validCohorts(input.cohorts))throw Error('Invalid settlement demographics.');
  return reconcileEconomy(state,{...state,settlements:state.settlements.map(record=>record.id===town.id?
   {...record,cohorts:{...input.cohorts}}:record)});
 }
 const {resourceId,amount}=input;
 const operation=input.type.replace('-goods','');
 const reason=input.reason??({transfer:'transfer',reserve:'reservation',release:'reservation',withdraw:'consumption'}[operation]);
 if(!reasons.has(reason))throw Error('Choose a valid inventory transaction reason.');
 if(input.type==='deposit-local-goods'){
  if(town?.definitionId!=='settlement'||town.ownerId!==owner)throw Error('Choose an owned settlement.');
  return depositLocal(state,town,resourceId,amount,reason,world.radius);
 }
 const inventory=state.inventories[input.inventoryId];
 if(!inventory||inventory.ownerId!==owner)throw Error('Choose an owned inventory.');
 if(operation==='transfer'){
  const target=state.inventories[input.toInventoryId];
  const local=townId=>localInventories(state,townId,world.radius).map(value=>value.id);
  const sourceHolder=index.holders.get(inventory.holderId);
  const network=local(sourceHolder.settlementId??sourceHolder.id);
  if(!target||target===inventory||target.ownerId!==owner||!network.includes(inventory.id)||!network.includes(target.id)||
   distanceM(sourceHolder.position,index.holders.get(target.holderId).position,world.radius)>geographicRules.localStorageM)
   throw Error('Transfers require two inventories in the same settlement storage network.');
  const source=changeInventory(inventory,'withdraw',resourceId,amount);
  const destination=changeInventory(target,'deposit',resourceId,amount);
  return {...state,inventories:{...state.inventories,[inventory.id]:source,[target.id]:destination},
   transactions:transaction(state,operation,reason,resourceId,amount,inventory.id,target.id)};
 }
 return {...state,inventories:{...state.inventories,[inventory.id]:changeInventory(inventory,operation,resourceId,amount)},
  transactions:transaction(state,operation,reason,resourceId,amount,operation==='deposit'?null:inventory.id,operation==='deposit'?inventory.id:null)};
}

export function validEconomy(state){
 if(!validScenario(state.scenario)||!isRecord(state.laborPolicy)||
  !Object.keys(defaultLaborPolicy).every(key=>nonnegative(state.laborPolicy[key])&&state.laborPolicy[key]<=MAX_AGE+1)||
  state.laborPolicy.retirementAge<=state.laborPolicy.minimumAge||!isRecord(state.inventories)||!isRecord(state.assignments)||
  !Array.isArray(state.transactions)||state.transactions.length>historyLimit||
  !state.nations.every(nation=>Array.isArray(nation.knowledge)&&new Set(nation.knowledge).size===nation.knowledge.length&&
   nation.knowledge.every(id=>inheritedKnowledge.has(id))))return false;
 const {holders}=economicIndex(state);
 if(!state.settlements.every(town=>validCohorts(town.cohorts)&&nonnegative(town.housing)))return false;
 for(const [id,inventory] of Object.entries(state.inventories)){
  const holder=holders.get(inventory?.holderId);
  if(!validInventory(inventory)||id!==inventory.id||!holder||holder.ownerId!==inventory.ownerId||
   holderProfile(holder)!==inventory.profile)return false;
 }
 for(const holder of holders.values())if(holderProfile(holder)&&!Object.hasOwn(state.inventories,inventoryId(holder.id)))return false;
 const counts=new Map();
 for(const [id,assignment] of Object.entries(state.assignments)){
  const site=holders.get(id),capacity=workplace(site);
  if(!capacity||!assignment||site.settlementId!==assignment.settlementId||!nonnegative(assignment.workers)||
   !assignment.workers||assignment.workers>capacity.maximum)return false;
  counts.set(site.settlementId,(counts.get(site.settlementId)??0)+assignment.workers);
 }
 if(state.settlements.some(town=>(counts.get(town.id)??0)>eligibleWorkers(town.cohorts,state.laborPolicy)))return false;
 return state.transactions.every(event=>event&&nonnegative(event.day)&&event.day<=state.day&&reasons.has(event.reason)&&
  ['deposit','withdraw','reserve','release','transfer'].includes(event.operation)&&event.amount>0&&
  (()=>{try{return quantityTicks(event.resourceId,event.amount)>0;}catch{return false;}})());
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
