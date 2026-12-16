import {registry} from '../resources/registry.js';
import {addQuantity,measurement,quantityTicks,validInventoryQuantity} from './quantity.js';

export const storageProfiles=Object.freeze({
 settlement:{massKg:12000,volumeM3:30},
 stockpile:{massKg:5000,volumeM3:15},
 warehouse:{massKg:35000,volumeM3:100},
 provisions:{massKg:2500,volumeM3:6,tags:['provisions','grain']},
 field:{massKg:500,volumeM3:2}
});
export const inventoryId=holderId=>'inventory:'+holderId;
export const makeInventory=(holder,profile)=>({
 id:inventoryId(holder.id),holderId:holder.id,ownerId:holder.ownerId,profile,goods:{},reservations:{}
});

function measured(id){
 return registry.definitions.get(id)?.components.storage??(id==='timber'?{massKg:5,volumeM3:.012}:null);
}

export function inventoryUsage(inventory){
 let massKg=0,volumeM3=0;
 for(const [id,amount] of Object.entries(inventory.goods)){
  const measurement=measured(id);
  if(!measurement)throw Error('Storage dimensions are missing for '+id+'.');
  massKg+=measurement.massKg*amount;
  volumeM3+=measurement.volumeM3*amount;
 }
 const capacity={...storageProfiles[inventory.profile],...inventory.capacity};
 for(const dimension of ['massKg','volumeM3'])if(capacity[dimension]===null)delete capacity[dimension];
 return {massKg,volumeM3,capacity,overcapacity:massKg>(capacity.massKg??Infinity)+1e-8||volumeM3>(capacity.volumeM3??Infinity)+1e-8};
}

const reservedCache=new WeakMap();
export function reservedTotals(inventory){
 const reservations=inventory.reservations;
 if(reservedCache.has(reservations))return reservedCache.get(reservations);
 const totals={};
 for(const {resourceId,amount} of Object.values(reservations))
  totals[resourceId]=addQuantity(resourceId,totals[resourceId]??0,amount);
 reservedCache.set(reservations,Object.freeze(totals));
 return totals;
}
export function availableQuantity(inventory,id){
 return addQuantity(id,inventory.goods[id]??0,-(reservedTotals(inventory)[id]??0));
}

function compatible(capacity,id){
 return !capacity.tags||registry.definitions.get(id)?.tags.some(tag=>capacity.tags.includes(tag));
}
const capacityTolerance=1e-8;
export function fits(inventory,id,amount){
 const dimensions=measured(id);
 if(!validInventoryQuantity(id,amount)||!dimensions)return false;
 const {capacity,massKg,volumeM3,overcapacity}=inventoryUsage(inventory);
 return !overcapacity&&compatible(capacity,id)&&
  massKg+amount*dimensions.massKg<=(capacity.massKg??Infinity)+capacityTolerance&&
  volumeM3+amount*dimensions.volumeM3<=(capacity.volumeM3??Infinity)+capacityTolerance;
}

// Work in integer ticks and measure each destination once when planning a deposit.
export function depositCapacityTicks(inventory,id,requested){
 const dimensions=measured(id);
 if(!dimensions||!requested)return 0;
 const {capacity,massKg,volumeM3,overcapacity}=inventoryUsage(inventory);
 if(overcapacity||!compatible(capacity,id))return 0;
 const scale=10**measurement(id).precision;
 const room=Math.min(((capacity.massKg??Infinity)-massKg+capacityTolerance)/dimensions.massKg,
  ((capacity.volumeM3??Infinity)-volumeM3+capacityTolerance)/dimensions.volumeM3);
 return Math.max(0,Math.min(requested,Math.floor(room*scale),
  Number.MAX_SAFE_INTEGER-quantityTicks(id,inventory.goods[id]??0)));
}

const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const label=value=>typeof value==='string'&&value.trim()&&value.length<=120;
export function validRequester(requester){
 return record(requester)&&['entity','project'].includes(requester.type)&&label(requester.id);
}
function validReservation(inventory,reservation){
 return reservation&&/^reservation:[1-9]\d*$/.test(reservation.id)&&
  reservation.inventoryId===inventory.id&&label(reservation.purpose)&&validRequester(reservation.requester)&&
  reservation.amount>0&&validInventoryQuantity(reservation.resourceId,reservation.amount);
}

export function reserveInventory(inventory,reservation){
 if(!validReservation(inventory,reservation)||Object.hasOwn(inventory.reservations,reservation.id))
  throw Error('Choose a unique reservation with a purpose and requester.');
 if(reservation.amount>availableQuantity(inventory,reservation.resourceId))throw Error('Insufficient available goods.');
 return {...inventory,reservations:{...inventory.reservations,[reservation.id]:structuredClone(reservation)}};
}

export function settleReservation(inventory,id,requester,operation,amount){
 const reservation=inventory.reservations[id];
 if(!reservation||!validRequester(requester)||requester.type!==reservation.requester.type||requester.id!==reservation.requester.id)
  throw Error('Choose a reservation belonging to this requester.');
 const {resourceId}=reservation;
 const quantity=operation==='cancel'||amount===undefined?reservation.amount:amount;
 if(!(quantity>0)||!validInventoryQuantity(resourceId,quantity)||quantity>reservation.amount)
  throw Error('The quantity exceeds this reservation or uses invalid units.');
 const rest=addQuantity(resourceId,reservation.amount,-quantity),reservations={...inventory.reservations};
 if(rest)reservations[id]={...reservation,amount:rest};
 else delete reservations[id];
 if(operation!=='consume')return {...inventory,reservations};
 const goods={...inventory.goods},balance=addQuantity(resourceId,goods[resourceId],-quantity);
 if(balance)goods[resourceId]=balance;
 else delete goods[resourceId];
 return {...inventory,goods,reservations};
}

export function inventoryContainsGoods(inventory){
 return Object.keys(inventory.goods).length>0||Object.keys(inventory.reservations).length>0;
}

// Also used by placement previews so the same restrictions apply before and
// after the command. Changes to a remote town's position need no stock move.
export function inventoryRelocationError(inventory,former,holder){
 if(!inventory||!former||!inventoryContainsGoods(inventory))return null;
 if(!holder)return 'Empty the inventory and clear its reservations before removing this entity.';
 // Settlement storage stays with the same town during its anchor-bounded correction.
 if(former.definitionId==='settlement'&&holder.definitionId==='settlement')return null;
 if(former.position.some((value,i)=>value!==holder.position[i])||former.settlementId!==holder.settlementId)
  return 'Empty the inventory and clear its reservations before correcting the position or changing the supporting settlement.';
 return null;
}

export function changeInventory(inventory,operation,id,amount){
 if(!validInventoryQuantity(id,amount)||amount<=0)throw Error('Enter a positive quantity in the resource’s units.');
 const goods={...inventory.goods},balance=goods[id]??0;
 if(operation==='deposit'){
  if(!fits(inventory,id,amount))throw Error('This storage cannot accommodate the goods.');
  goods[id]=addQuantity(id,balance,amount);
 }else if(operation==='withdraw'){
  if(amount>availableQuantity(inventory,id))throw Error('Insufficient available goods.');
  goods[id]=addQuantity(id,balance,-amount);
 }else throw Error('Unknown inventory operation.');
 if(goods[id]===0)delete goods[id];
 return {...inventory,goods};
}

export function validInventory(inventory){
 if(!inventory||inventory.id!==inventoryId(inventory.holderId)||!Object.hasOwn(storageProfiles,inventory.profile)||
  !(inventory.capacity===undefined||record(inventory.capacity)&&
   Object.entries(inventory.capacity).every(([key,value])=>['massKg','volumeM3'].includes(key)&&
    (value===null||Number.isFinite(value)&&value>=0)))||
  !record(inventory.goods)||!record(inventory.reservations)||
  !Object.entries(inventory.goods).every(([id,amount])=>measured(id)&&amount>0&&validInventoryQuantity(id,amount))||
  !Object.entries(inventory.reservations).every(([id,entry])=>id===entry?.id&&validReservation(inventory,entry)))return false;
 try{
  return Object.entries(reservedTotals(inventory)).every(([id,amount])=>amount<=inventory.goods[id]);
 }catch{return false;}
}
