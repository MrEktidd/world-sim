import {equipmentBySite} from '../definitions/equipment.js';
import {hasCapability} from '../definitions/technologies.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {economicCommand,economicIndex,localInventories,supportedWorksite,transaction} from './economy.js';
import {availableQuantity,wearReservation} from './inventory.js';
import {conditionMax,conditionTicksPerHour} from '../definitions/tool-condition.js';
import {recordEconomicTransactions} from './economic-history.js';
import {inboundTransport} from './transport.js';

const requester=id=>({type:'project',id:'equipment:'+id});
const holds=(state,id)=>state.equipment?.[id]??[];
const reservation=(state,ref)=>state.inventories[ref.inventoryId]?.reservations[ref.reservationId];
const count=(state,id,good)=>holds(state,id).reduce((sum,ref)=>{
 const row=reservation(state,ref);
 return sum+(row?.resourceId===good?row.amount:0);
},0);
const limit=(workers,rule)=>Math.ceil(workers/rule.workersPerUnit);
const covered=(units,workers,rule)=>Math.min(workers,units*rule.workersPerUnit);
const targetFor=(state,id,good)=>state.equipmentTargets?.[id]?.[good]??null;
const limitFor=rule=>limit(geographicDefinitions.get(rule.site).staffing.maximum,rule);
const validTarget=(units,rule)=>Number.isSafeInteger(units)&&units>=1&&units<=limitFor(rule);
const record=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const knows=(state,site,rule)=>hasCapability(state.nations.find(nation=>nation.id===site.ownerId),rule.capability);
const localSpareCount=(inventories,good)=>inventories.reduce((sum,inventory)=>
 sum+availableQuantity(inventory,good),0);

function saveTarget(state,id,good,units){
 if(targetFor(state,id,good)===units)return state;
 const targets={...state.equipmentTargets};
 const site={...targets[id]};
 if(units===null)delete site[good];
 else site[good]=units;
 if(Object.keys(site).length)targets[id]=site;
 else delete targets[id];
 return {...state,equipmentTargets:targets};
}


export function equipmentFactor(state,site,workers){
 if(!workers||!state.equipment?.[site.id])return 1;
 let factor=1;
 for(const rule of equipmentBySite.get(site.definitionId).values())
  factor+=rule.bonus*covered(count(state,site.id,rule.good),workers,rule)/workers;
 return factor;
}

function equipmentCondition(state,id,good,max){
 if(!max)return [];
 const bins=new Map();
 const add=(remaining,n)=>{if(n)bins.set(remaining,(bins.get(remaining)??0)+n);};
 for(const ref of holds(state,id)){
  const row=reservation(state,ref);
  if(row?.resourceId!==good)continue;
  let fresh=row.amount;
  for(const {remaining,count} of row.condition??[]){
   add(remaining,count);
   fresh-=count;
  }
  add(max,fresh);
 }
 return [...bins].sort(([left],[right])=>right-left).map(([remaining,count])=>({remaining,count}));
}

const nearBreakPercent=20;
const nearBreakCount=(bins,max)=>bins?.reduce((sum,{remaining,count})=>
 sum+(remaining*100<=max*nearBreakPercent?count:0),0)??0;

function replacementReport(state,site,rule,report,index,town){
 const {conditionMax:max,condition,available:localFree,target,maximum,units}=report;
 const nearBreak=nearBreakCount(condition,max);
 let sharedNearBreak=nearBreak;
 // Read the supporting town's worksites, not every site on the map. Count
 // each worn hold once and compare against the same physical stock pool.
 for(const sibling of index.bySettlement.get(town.id)??[]){
  if(sibling.id===site.id||!state.equipment?.[sibling.id]||!supportedWorksite(sibling,town))continue;
  for(const ref of holds(state,sibling.id)){
   const row=reservation(state,ref);
   if(row?.resourceId===rule.good)sharedNearBreak+=nearBreakCount(row.condition,max);
  }
 }
 const shortfall=Math.max(0,sharedNearBreak-localFree);
 const needsShipment=shortfall>0||(target!==null&&Math.min(target,maximum)-units>localFree);
 const inbound=needsShipment?inboundTransport(state,town.id,rule.good):null;
 return {thresholdPercent:nearBreakPercent,nearBreak,sharedNearBreak,localFree,shortfall,inbound};
}

export function equipmentReport(state,site,rule,radius,{replacement=false}={}){
 const workers=state.assignments[site.id]?.workers??0;
 const units=count(state,site.id,rule.good);
 const available=localSpareCount(localInventories(state,site.settlementId,radius),rule.good);
 const maxCondition=conditionMax(rule.good);
 const index=economicIndex(state),town=index.holders.get(site.settlementId);
 const report={workers,units,available,condition:equipmentCondition(state,site.id,rule.good,maxCondition),conditionMax:maxCondition,equipped:covered(units,workers,rule),maximum:limit(workers,rule),
  target:targetFor(state,site.id,rule.good),
  unlocked:knows(state,site,rule)&&supportedWorksite(site,town)};
 if(replacement&&maxCondition&&report.unlocked)report.replacement=replacementReport(state,site,rule,report,index,town);
 return report;
}

// A hold keeps the unit and its storage space at the supporting settlement.
// The per-site index contains references only. Release never needs a deposit.
function resize(state,id,good,delta,world){
 const refs=[...holds(state,id)],owner=requester(id);
 if(delta>0){
  const site=economicIndex(state).holders.get(id);
  for(const inv of localInventories(state,site.settlementId,world.radius)){
   const amount=Math.min(delta,availableQuantity(inv,good));
   if(!amount)continue;
   const ref={inventoryId:inv.id,reservationId:'reservation:'+state.nextReservationId};
   state=economicCommand(state,{type:'reserve-goods',inventoryId:inv.id,resourceId:good,amount,
    purpose:'Crew equipment',requester:owner,ownerId:inv.ownerId},world);
   refs.push(ref);
   delta-=amount;
   if(!delta)break;
  }
 }else for(let i=refs.length-1;i>=0&&delta;i--){
  const row=reservation(state,refs[i]);
  if(row.resourceId!==good)continue;
  const amount=Math.min(-delta,row.amount);
  state=economicCommand(state,{type:'release-reservation',...refs[i],amount,requester:owner,ownerId:state.inventories[refs[i].inventoryId].ownerId},world);
  if(amount===row.amount)refs.splice(i,1);
  delta+=amount;
 }
 if(delta)throw Error('Insufficient local equipment.');
 const equipment={...state.equipment};
 if(refs.length)equipment[id]=refs;
 else delete equipment[id];
 return {...state,equipment};
}

export function equip(state,{id,good,units},world){
 const site=economicIndex(state).holders.get(id);
 const rule=equipmentBySite.get(site?.definitionId)?.get(good);
 if(!rule||site.ownerId!==state.playerId)throw Error('Choose a compatible worksite.');
 const report=equipmentReport(state,site,rule,world.radius);
 if(!report.unlocked||!Number.isSafeInteger(units)||units<0||units>report.maximum)
  throw Error('Check crew size and equipment knowledge.');
 if(units===report.units)return state;
 const next=resize(state,id,good,units-report.units,world);
 return report.target===null?next:saveTarget(next,id,good,units||null);
}

export function setEquipmentTarget(state,{id,good,units},world){
 const site=economicIndex(state).holders.get(id);
 const rule=equipmentBySite.get(site?.definitionId)?.get(good);
 if(!rule||site.ownerId!==state.playerId)throw Error('Choose a compatible worksite.');
 if(units===null)return saveTarget(state,id,good,null);
 const report=equipmentReport(state,site,rule,world.radius);
 if(!report.unlocked||!validTarget(units,rule))throw Error('Choose a valid local equipment target.');
 const delta=Math.min(report.available,Math.min(units,report.maximum)-report.units);
 return saveTarget(delta?resize(state,id,good,delta,world):state,id,good,units);
}

// Allocate only real, unreserved local stock. Round-robin spare units among
// competing opt-in sites with a daily rotating starting position, then post
// one bulk reservation per site. No work is done for unopened policies.
export function replenishEquipment(state,world){
 const targets=state.equipmentTargets;
 if(!targets)return state;
 const ids=Object.keys(targets).sort();
 if(!ids.length)return state;
 const {holders}=economicIndex(state),groups=new Map(),networks=new Map();
 for(const id of ids){
  const site=holders.get(id),town=holders.get(site?.settlementId);
  const workers=state.assignments[id]?.workers??0;
  if(!workers||!supportedWorksite(site,town))continue;
  for(const [good,units] of Object.entries(targets[id])){
   const rule=equipmentBySite.get(site.definitionId)?.get(good);
   if(!rule||!knows(state,site,rule))continue;
   const shortage=Math.min(units,limit(workers,rule))-count(state,id,good);
   if(shortage<=0)continue;
   const key=town.id+'/'+good;
   if(!groups.has(key))groups.set(key,{townId:town.id,good,requests:[]});
   groups.get(key).requests.push({id,shortage,grant:0});
  }
 }
 for(const {townId,good,requests} of groups.values()){
  if(!networks.has(townId))networks.set(townId,localInventories(state,townId,world.radius));
  let spare=localSpareCount(networks.get(townId),good);
  const start=state.day%requests.length;
  while(spare>0){
   let placed=0;
   for(let i=0;i<requests.length&&spare>0;i++){
    const request=requests[(i+start)%requests.length];
    if(request.grant>=request.shortage)continue;
    request.grant++;
    spare--;
    placed++;
   }
   if(!placed)break;
  }
  for(const {id,grant} of requests)if(grant)state=resize(state,id,good,grant,world);
 }
 return state;
}

function reconcileTargets(before,state){
 if(!state.equipmentTargets||before.facilities===state.facilities&&before.settlements===state.settlements)return state;
 const prior=economicIndex(before).holders,next=economicIndex(state).holders;
 let targets=state.equipmentTargets;
 for(const id of Object.keys(targets)){
  const site=next.get(id);
  if(site&&site.settlementId===prior.get(id)?.settlementId&&site.ownerId===prior.get(id)?.ownerId)continue;
  if(targets===state.equipmentTargets)targets={...targets};
  delete targets[id];
 }
 return targets===state.equipmentTargets?state:{...state,equipmentTargets:targets};
}

export function reconcileEquipment(before,state,world,checkNetwork=false){
 if(checkNetwork&&before)state=reconcileTargets(before,state);
 if(!before?.equipment||before.assignments===state.assignments&&before.facilities===state.facilities&&before.settlements===state.settlements)return state;
 for(const id of Object.keys(before.equipment)){
  const old=economicIndex(before).holders.get(id),site=economicIndex(state).holders.get(id);
  let workers=site?.settlementId===old.settlementId&&site.ownerId===old.ownerId?state.assignments[id]?.workers??0:0;
  if(workers&&checkNetwork){
   const town=economicIndex(state).holders.get(site.settlementId);
   const local=new Set(localInventories(state,site.settlementId,world.radius).map(inv=>inv.id));
   if(!supportedWorksite(site,town)||holds(state,id).some(ref=>!local.has(ref.inventoryId)))workers=0;
  }
  for(const rule of equipmentBySite.get(old.definitionId).values()){
   const excess=count(state,id,rule.good)-limit(workers,rule);
   if(excess>0)state=resize(state,id,rule.good,-excess,world);
  }
 }
 return state;
}

// A shift uses the equipment it began with. Settle wear once from the
// extraction hours actually billed, before arrivals or any new allocations.
export function wearEquipment(state){
 if(!state.equipment)return state;
 let inventories=state.inventories,equipment=state.equipment;
 const losses=[];
 for(const [id,refs] of Object.entries(state.equipment)){
  const activity=state.worksiteActivity[id],workers=state.assignments[id]?.workers??0;
  if(!workers||activity?.day!==state.day||!(activity.calculation?.extractionHours>0))continue;
  const wear=Math.round(activity.calculation.extractionHours/workers*conditionTicksPerHour);
  if(!wear)continue;
  let remainingRefs=refs;
  for(const ref of refs){
   const inventory=inventories[ref.inventoryId],row=inventory.reservations[ref.reservationId];
   if(!conditionMax(row.resourceId))continue;
   const result=wearReservation(inventory,ref.reservationId,wear,requester(id));
   if(result.inventory===inventory)continue;
   if(inventories===state.inventories)inventories={...inventories};
   inventories[ref.inventoryId]=result.inventory;
   if(result.broken)losses.push(transaction(state,'consume-reservation','loss',row.resourceId,result.broken,
    {from:inventory,reservation:row}));
   if(!result.inventory.reservations[ref.reservationId]){
    if(remainingRefs===refs)remainingRefs=[...refs];
    remainingRefs.splice(remainingRefs.indexOf(ref),1);
   }
  }
  if(remainingRefs!==refs){
   if(equipment===state.equipment)equipment={...equipment};
   if(remainingRefs.length)equipment[id]=remainingRefs;
   else delete equipment[id];
  }
 }
 if(inventories===state.inventories)return state;
 return recordEconomicTransactions({...state,inventories,equipment},losses);
}

export function validEquipment(state,world){
 const seen=new Set();
 if(state.equipmentTargets!==undefined){
  if(!record(state.equipmentTargets))return false;
  const {holders}=economicIndex(state);
  for(const [id,targets] of Object.entries(state.equipmentTargets)){
   const site=holders.get(id);
   if(!site?.region||!state.nations.some(n=>n.id===site.ownerId)||holders.get(site.settlementId)?.ownerId!==site.ownerId||!record(targets)||!Object.keys(targets).length)return false;
   for(const [good,units] of Object.entries(targets)){
    const rule=equipmentBySite.get(site.definitionId)?.get(good);
    if(!rule||!validTarget(units,rule)||!knows(state,site,rule)||count(state,id,good)>units)return false;
   }
  }
 }
 if(state.equipment!==undefined&&(!state.equipment||typeof state.equipment!=='object'||Array.isArray(state.equipment)))return false;
 for(const [id,refs] of Object.entries(state.equipment??{})){
  const site=economicIndex(state).holders.get(id);
  if(!site?.region||!state.nations.some(n=>n.id===site.ownerId)||economicIndex(state).holders.get(site.settlementId)?.ownerId!==site.ownerId||!Array.isArray(refs)||!refs.length)return false;
  const local=new Set(localInventories(state,site.settlementId,world?.radius).map(inv=>inv.id));
  for(const ref of refs){
   if(!ref||!local.has(ref.inventoryId)||state.inventories[ref.inventoryId]?.ownerId!==site.ownerId)return false;
   const row=reservation(state,ref);
   if(!row||seen.has(row.id)||row.requester.type!=='project'||row.requester.id!==requester(id).id||
    !equipmentBySite.get(site.definitionId)?.has(row.resourceId))return false;
   seen.add(row.id);
  }
  for(const rule of equipmentBySite.get(site.definitionId).values()){
   const report=equipmentReport(state,site,rule,world?.radius);
   if(report.units&&(!report.unlocked||report.units>report.maximum))return false;
  }
 }
 return Object.values(state.inventories).every(inv=>Object.values(inv.reservations).every(row=>
  row.requester.type!=='project'||!row.requester.id.startsWith('equipment:')||seen.has(row.id)));
}
