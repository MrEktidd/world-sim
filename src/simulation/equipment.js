import {equipmentBySite} from '../definitions/equipment.js';
import {hasCapability} from '../definitions/technologies.js';
import {economicCommand,economicIndex,localInventories,supportedWorksite} from './economy.js';
import {availableQuantity} from './inventory.js';

const requester=id=>({type:'project',id:'equipment:'+id});
const holds=(state,id)=>state.equipment?.[id]??[];
const reservation=(state,ref)=>state.inventories[ref.inventoryId]?.reservations[ref.reservationId];
const count=(state,id,good)=>holds(state,id).reduce((sum,ref)=>{
 const row=reservation(state,ref);
 return sum+(row.resourceId===good?row.amount:0);
},0);
const limit=(workers,rule)=>Math.ceil(workers/rule.workersPerUnit);
const covered=(units,workers,rule)=>Math.min(workers,units*rule.workersPerUnit);

export function equipmentFactor(state,site,workers){
 if(!workers||!state.equipment?.[site.id])return 1;
 let factor=1;
 for(const rule of equipmentBySite.get(site.definitionId).values())
  factor+=rule.bonus*covered(count(state,site.id,rule.good),workers,rule)/workers;
 return factor;
}

export function equipmentReport(state,site,rule,radius){
 const workers=state.assignments[site.id]?.workers??0;
 const units=count(state,site.id,rule.good);
 const nation=state.nations.find(n=>n.id===site.ownerId);
 const available=localInventories(state,site.settlementId,radius)
  .reduce((sum,inv)=>sum+availableQuantity(inv,rule.good),0);
 return {workers,units,available,equipped:covered(units,workers,rule),maximum:limit(workers,rule),
  unlocked:hasCapability(nation,rule.capability)&&supportedWorksite(site,economicIndex(state).holders.get(site.settlementId))};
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
    purpose:'Crew equipment',requester:owner},world);
   refs.push(ref);
   delta-=amount;
   if(!delta)break;
  }
 }else for(let i=refs.length-1;i>=0&&delta;i--){
  const row=reservation(state,refs[i]);
  if(row.resourceId!==good)continue;
  const amount=Math.min(-delta,row.amount);
  state=economicCommand(state,{type:'release-reservation',...refs[i],amount,requester:owner},world);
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
 return resize(state,id,good,units-report.units,world);
}

export function reconcileEquipment(before,state,world,checkNetwork=false){
 if(!before?.equipment||before.assignments===state.assignments&&before.facilities===state.facilities&&before.settlements===state.settlements)return state;
 for(const id of Object.keys(before.equipment)){
  const old=economicIndex(before).holders.get(id),site=economicIndex(state).holders.get(id);
  let workers=site?.settlementId===old.settlementId?state.assignments[id]?.workers??0:0;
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

export function validEquipment(state,world){
 const seen=new Set();
 if(state.equipment!==undefined&&(!state.equipment||typeof state.equipment!=='object'||Array.isArray(state.equipment)))return false;
 for(const [id,refs] of Object.entries(state.equipment??{})){
  const site=economicIndex(state).holders.get(id);
  if(!site||site.ownerId!==state.playerId||!Array.isArray(refs)||!refs.length)return false;
  const local=new Set(localInventories(state,site.settlementId,world?.radius).map(inv=>inv.id));
  for(const ref of refs){
   if(!ref||!local.has(ref.inventoryId))return false;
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
