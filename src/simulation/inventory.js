import {registry} from '../resources/registry.js';
import {addQuantity,validInventoryQuantity} from './quantity.js';

export const storageProfiles=Object.freeze({
 settlement:{massKg:12000,volumeM3:30},
 stockpile:{massKg:5000,volumeM3:15},
 warehouse:{massKg:35000,volumeM3:100},
 provisions:{massKg:2500,volumeM3:6,tags:['provisions','grain']},
 field:{massKg:500,volumeM3:2}
});
export const inventoryId=holderId=>'inventory:'+holderId;
export const makeInventory=(holder,profile)=>({
 id:inventoryId(holder.id),holderId:holder.id,ownerId:holder.ownerId,profile,goods:{},reserved:{}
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

export function availableQuantity(inventory,id){
 return addQuantity(id,inventory.goods[id]??0,-(inventory.reserved[id]??0));
}

export function fits(inventory,id,amount){
 if(!validInventoryQuantity(id,amount)||!measured(id))return false;
 const {capacity,massKg,volumeM3,overcapacity}=inventoryUsage(inventory);
 if(overcapacity||capacity.tags&&!registry.definitions.get(id)?.tags.some(tag=>capacity.tags.includes(tag)))return false;
 const measurement=measured(id);
 return massKg+amount*measurement.massKg<=(capacity.massKg??Infinity)+1e-8&&
  volumeM3+amount*measurement.volumeM3<=(capacity.volumeM3??Infinity)+1e-8;
}

export function changeInventory(inventory,operation,id,amount){
 if(!validInventoryQuantity(id,amount)||amount<=0)throw Error('Enter a positive quantity in the resource’s units.');
 const goods={...inventory.goods},reserved={...inventory.reserved};
 const balance=goods[id]??0,held=reserved[id]??0;
 if(operation==='deposit'&&!fits(inventory,id,amount))throw Error('This storage cannot accommodate the goods.');
 if(['withdraw','reserve'].includes(operation)&&amount>availableQuantity(inventory,id))
  throw Error('Insufficient available goods.');
 switch(operation){
  case 'deposit': goods[id]=addQuantity(id,balance,amount);break;
  case 'withdraw': goods[id]=addQuantity(id,balance,-amount);break;
  case 'reserve': reserved[id]=addQuantity(id,held,amount);break;
  case 'release': reserved[id]=addQuantity(id,held,-amount);break;
  default:throw Error('Unknown inventory operation.');
 }
 if(goods[id]===0)delete goods[id];
 if(reserved[id]===0)delete reserved[id];
 return {...inventory,goods,reserved};
}

export function validInventory(inventory){
 const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
 return inventory?.id===inventoryId(inventory?.holderId)&&Object.hasOwn(storageProfiles,inventory.profile)&&
  (inventory.capacity===undefined||record(inventory.capacity)&&
   Object.entries(inventory.capacity).every(([key,value])=>['massKg','volumeM3'].includes(key)&&
    (value===null||Number.isFinite(value)&&value>=0)))&&
  record(inventory.goods)&&record(inventory.reserved)&&
  Object.entries(inventory.goods).every(([id,amount])=>measured(id)&&amount>0&&validInventoryQuantity(id,amount))&&
  Object.entries(inventory.reserved).every(([id,amount])=>amount>0&&validInventoryQuantity(id,amount)&&amount<=inventory.goods[id]);
}
