import {perishability} from '../definitions/perishability.js';
import {availableQuantity,changeInventory,storageProfiles} from './inventory.js';
import {transaction} from './economy.js';
import {recordEconomicTransactions} from './economic-history.js';
import {ageQuantity,combineAges,withAges} from './stock-age.js';
import {quantityFromTicks,quantityTicks} from './quantity.js';

const fullyDated=new WeakSet(),earliestExpiry=new WeakMap();

export function stampPerishables(state){
 if(!state.ageOfExchange)return state;
 let inventories=state.inventories;
 for(const inventory of Object.values(state.inventories)){
  if(fullyDated.has(inventory))continue;
  let next=inventory;
  for(const [id,amount] of Object.entries(inventory.goods)){
   const life=perishability.get(id);
   if(!life)continue;
   const prior=next.ages?.[id];
   const ticks=quantityTicks(id,amount)-quantityTicks(id,ageQuantity(id,prior));
   if(!ticks)continue;
   const modifier=storageProfiles[inventory.profile].shelfLife??1;
   next=withAges(next,id,combineAges(prior,[{born:state.day,expiry:state.day+Math.ceil(life*modifier),ticks}]));
  }
  fullyDated.add(next);
  if(next===inventory)continue;
  if(inventories===state.inventories)inventories={...inventories};
  inventories[inventory.id]=next;
 }
 return inventories===state.inventories?state:{...state,inventories};
}

export function stockExpiry(inventory){
 if(!inventory.ages)return Infinity;
 if(!earliestExpiry.has(inventory.ages)){
  let due=Infinity;
  for(const rows of Object.values(inventory.ages))for(const row of rows)due=Math.min(due,row.expiry);
  earliestExpiry.set(inventory.ages,due);
 }
 return earliestExpiry.get(inventory.ages);
}

export function spoilStores(state){
 if(!state.ageOfExchange)return state;
 let inventories=state.inventories;
 const events=[];
 for(const inventory of Object.values(inventories)){
  if(stockExpiry(inventory)>state.day)continue;
  let next=inventory;
  for(const [id,ages] of Object.entries(inventory.ages??{})){
   const available=quantityTicks(id,availableQuantity(next,id));
   let lose=0;
   const retained=[];
   for(const age of ages){
    const expired=age.expiry<=state.day?Math.min(age.ticks,available-lose):0;
    lose+=expired;
    if(age.ticks>expired)retained.push({...age,ticks:age.ticks-expired});
   }
   if(!lose)continue;
   const amount=quantityFromTicks(id,lose);
   next=withAges(changeInventory(next,'withdraw',id,amount),id,retained);
   events.push(transaction(state,'withdraw','loss',id,amount,{from:inventory}));
  }
  if(next===inventory)continue;
  if(inventories===state.inventories)inventories={...inventories};
  inventories[inventory.id]=next;
 }
 return events.length?recordEconomicTransactions({...state,inventories},events):state;
}

export function spoilCargo(id,ages,day){
 const kept=ages?.filter(row=>row.expiry>day);
 const lost=ageQuantity(id,ages?.filter(row=>row.expiry<=day));
 return {lost,ages:kept?.length?kept:undefined};
}
