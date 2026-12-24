import {combineAges,moveAges,splitAges,validAges,withAges} from './stock-age.js';
import {conditionMax} from '../definitions/tool-condition.js';
import {registry} from '../resources/registry.js';
import {addQuantity,measurement,quantityTicks,validInventoryQuantity} from './quantity.js';

export const storageProfiles=Object.freeze({
 settlement:{massKg:12000,volumeM3:30},
 stockpile:{massKg:5000,volumeM3:15},
 warehouse:{massKg:35000,volumeM3:100},
 granary:{shelfLife:2,massKg:16000,volumeM3:30,tags:['grain','seed','preserved'],preferCompatible:true},
 provisions:{shelfLife:1.5,massKg:2500,volumeM3:6,tags:['provisions','grain']},
 cellar:{shelfLife:3,massKg:4000,volumeM3:10,tags:['provisions'],preferCompatible:true},
 field:{massKg:500,volumeM3:2}
});
export const storageLife=inventory=>storageProfiles[inventory?.profile]?.shelfLife??1;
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
export function depositCapacityTicks(inventory,id,requested,usage){
 const dimensions=measured(id);
 if(!dimensions||!requested)return 0;
 const {capacity,massKg,volumeM3,overcapacity}=usage??inventoryUsage(inventory);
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
// Only worn pieces are recorded: fresh pieces are the difference between
// the physical quantity and the sum of the condition bins.
export function validCondition(id,condition,amount){
 if(condition===undefined)return true;
 const max=conditionMax(id);
 if(!max||!Array.isArray(condition)||!condition.length||!Number.isSafeInteger(amount))return false;
 let last=0,left=amount;
 for(const bin of condition){
  if(!record(bin)||!Number.isSafeInteger(bin.remaining)||bin.remaining<=last||bin.remaining>=max||
   !Number.isSafeInteger(bin.count)||bin.count<=0||bin.count>left)return false;
  last=bin.remaining;
  left-=bin.count;
 }
 return true;
}
export function splitCondition(id,condition,amount,quantity){
 if(!condition)return {taken:undefined,remaining:undefined};
 if(!validCondition(id,condition,quantity)||!Number.isSafeInteger(amount)||amount<0||amount>quantity)
  throw Error('Invalid tool condition split.');
 if(amount===0)return {taken:undefined,remaining:condition};
 if(amount===quantity)return {taken:condition,remaining:undefined};
 const taken=[],remaining=[];
 let left=amount;
 for(const bin of condition){
  const count=Math.min(left,bin.count);
  if(count)taken.push({remaining:bin.remaining,count});
  if(count<bin.count)remaining.push({remaining:bin.remaining,count:bin.count-count});
  left-=count;
 }
 return {taken:taken.length?taken:undefined,remaining:remaining.length?remaining:undefined};
}
export function mergeCondition(first,second){
 if(!first?.length)return second?.length?second:undefined;
 if(!second?.length)return first;
 const bins=[];
 let i=0,j=0;
 while(i<first.length||j<second.length){
  const a=first[i],b=second[j];
  if(!b||(a&&a.remaining<b.remaining)){bins.push(a);i++;}
  else if(!a||b.remaining<a.remaining){bins.push(b);j++;}
  else{bins.push({remaining:a.remaining,count:a.count+b.count});i++;j++;}
 }
 return bins;
}
function withFreeCondition(inventory,id,condition){
 if(inventory.conditions?.[id]===condition)return inventory;
 const next={...inventory},conditions={...inventory.conditions};
 if(condition)conditions[id]=condition;
 else delete conditions[id];
 if(Object.keys(conditions).length)next.conditions=conditions;
 else delete next.conditions;
 return next;
}
function heldSubset(reservation,amount,condition){
 const next={...reservation,amount};
 if(condition)next.condition=condition;
 else delete next.condition;
 return next;
}
function validReservation(inventory,reservation){
 return reservation&&/^reservation:[1-9]\d*$/.test(reservation.id)&&
  reservation.inventoryId===inventory.id&&label(reservation.purpose)&&validRequester(reservation.requester)&&
  reservation.amount>0&&validInventoryQuantity(reservation.resourceId,reservation.amount)&&
  validCondition(reservation.resourceId,reservation.condition,reservation.amount);
}

export function reserveInventory(inventory,reservation){
 if(!validReservation(inventory,reservation)||reservation.condition!==undefined||Object.hasOwn(inventory.reservations,reservation.id))
  throw Error('Choose a unique reservation with a purpose and requester.');
 const {resourceId,amount}=reservation,available=availableQuantity(inventory,resourceId);
 if(amount>available)throw Error('Insufficient available goods.');
 const {taken,remaining}=splitCondition(resourceId,inventory.conditions?.[resourceId],amount,available);
 const held=heldSubset(structuredClone(reservation),amount,taken);
 return withFreeCondition({...inventory,reservations:{...inventory.reservations,[reservation.id]:held}},resourceId,remaining);
}
function ownedReservation(inventory,id,requester){
 const reservation=inventory.reservations[id];
 if(!reservation||!validRequester(requester)||requester.type!==reservation.requester.type||requester.id!==reservation.requester.id)
  throw Error('Choose a reservation belonging to this requester.');
 return reservation;
}
function subtractGoods(goods,id,amount){
 const next={...goods},balance=addQuantity(id,goods[id],-amount);
 if(balance)next[id]=balance;
 else delete next[id];
 return next;
}

export function settleReservation(inventory,id,requester,operation,amount){
 const reservation=ownedReservation(inventory,id,requester);
 const {resourceId}=reservation;
 const quantity=operation==='cancel'||amount===undefined?reservation.amount:amount;
 if(!(quantity>0)||!validInventoryQuantity(resourceId,quantity)||quantity>reservation.amount)
  throw Error('The quantity exceeds this reservation or uses invalid units.');
 const rest=addQuantity(resourceId,reservation.amount,-quantity),reservations={...inventory.reservations};
 const {taken,remaining}=splitCondition(resourceId,reservation.condition,quantity,reservation.amount);
 if(rest)reservations[id]=heldSubset(reservation,rest,remaining);
 else delete reservations[id];
 if(operation!=='consume')return withFreeCondition({...inventory,reservations},resourceId,
  mergeCondition(inventory.conditions?.[resourceId],taken));
 return withAges({...inventory,goods:subtractGoods(inventory.goods,resourceId,quantity),reservations},resourceId,splitAges(inventory.ages?.[resourceId],resourceId,quantity).left);
}

// Apply the same used work time to each held piece. No changes to the free
// stock, and broken pieces are removed from both the hold and physical stock.
export function wearReservation(inventory,id,wearTicks,requester){
 const reservation=ownedReservation(inventory,id,requester);
 const {resourceId,amount,condition}=reservation,max=conditionMax(resourceId);
 if(!Number.isSafeInteger(wearTicks)||wearTicks<0)throw Error('Enter valid tool wear.');
 if(!wearTicks||!max)return {inventory,broken:0};
 const bins=[];
 let fresh=amount,broken=0;
 for(const bin of condition??[]){
  fresh-=bin.count;
  if(bin.remaining<=wearTicks)broken+=bin.count;
  else bins.push({remaining:bin.remaining-wearTicks,count:bin.count});
 }
 if(fresh){
  if(wearTicks>=max)broken+=fresh;
  else bins.push({remaining:max-wearTicks,count:fresh});
 }
 const reservations={...inventory.reservations};
 if(amount>broken)reservations[id]=heldSubset(reservation,amount-broken,bins.length?bins:undefined);
 else delete reservations[id];
 return {inventory:{...inventory,reservations,goods:broken?subtractGoods(inventory.goods,resourceId,broken):inventory.goods},broken};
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

// A missing endpoint means the parcel is travelling at ambient conditions.
export function movedParcelAges(state,id,amount,ages,from,to){
 return state.ageOfExchange?moveAges(id,ages,amount,state.day,storageLife(from),storageLife(to)):ages;
}

export function depositParcel(inventory,id,amount,condition,ages){
 if(!validInventoryQuantity(id,amount)||amount<=0)throw Error('Enter a positive quantity in the resource’s units.');
 if(!validCondition(id,condition,amount))throw Error('Invalid tool condition.');
 if(!fits(inventory,id,amount))throw Error('This storage cannot accommodate the goods.');
 const goods={...inventory.goods,[id]:addQuantity(id,inventory.goods[id]??0,amount)};
 if(!validAges(id,ages,amount))throw Error('Invalid age cohorts.');
 return withAges(withFreeCondition({...inventory,goods},id,mergeCondition(inventory.conditions?.[id],condition)),id,combineAges(inventory.ages?.[id],ages));
}
export function withdrawParcel(inventory,id,amount){
 if(!validInventoryQuantity(id,amount)||amount<=0)throw Error('Enter a positive quantity in the resource’s units.');
 const available=availableQuantity(inventory,id);
 if(amount>available)throw Error('Insufficient available goods.');
 const {taken,remaining}=splitCondition(id,inventory.conditions?.[id],amount,available);
 const age=splitAges(inventory.ages?.[id],id,amount);
 return {inventory:withAges(withFreeCondition({...inventory,goods:subtractGoods(inventory.goods,id,amount)},id,remaining),id,age.left),condition:taken,ages:age.taken};
}
export function changeInventory(inventory,operation,id,amount){
 if(operation==='deposit')return depositParcel(inventory,id,amount);
 if(operation==='withdraw')return withdrawParcel(inventory,id,amount).inventory;
 throw Error('Unknown inventory operation.');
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
  return Object.entries(reservedTotals(inventory)).every(([id,amount])=>amount<=inventory.goods[id])&&
   (inventory.ages===undefined||record(inventory.ages)&&Object.entries(inventory.ages).every(([id,ages])=>
    inventory.goods[id]>0&&validAges(id,ages,inventory.goods[id])))&&
   (inventory.conditions===undefined||record(inventory.conditions)&&
    Object.entries(inventory.conditions).every(([id,condition])=>Object.hasOwn(inventory.goods,id)&&
     Array.isArray(condition)&&validCondition(id,condition,availableQuantity(inventory,id))));
 }catch{return false;}
}
