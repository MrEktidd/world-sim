import {foodObjective,specializations} from '../definitions/national-economy.js';
import {registry} from '../resources/registry.js';
import {orderComplete,syncLinkedStockOrders} from './production-orders.js';
import {economicIndex} from './economy.js';
import {validInventoryQuantity} from './quantity.js';

export const foodReserveDays=town=>town.economicPlan?.foodDays??0;
export const stockObjective=(town,id)=>town.economicPlan?.goods[id]??0;
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const validStock=(id,value)=>Boolean(registry.definitions.get(id)?.components.storage)&&validInventoryQuantity(id,value);

export function economicPolicyCommand(state,{townId,specialization,foodDays,resourceId,amount}){
 const town=economicIndex(state).holders.get(townId);
 if(town?.definitionId!=='settlement'||town.ownerId!==state.playerId)throw Error('Choose one of your settlements.');
 const plan=town.economicPlan??{specialization:'generalist',foodDays:0,goods:{}};
 if(specialization!==undefined&&!specializations.has(specialization))throw Error('Choose a settlement specialization.');
 if(foodDays!==undefined&&(!Number.isSafeInteger(foodDays)||foodDays<0||foodDays>foodObjective.max))
  throw Error('Choose a food reserve from 0 to '+foodObjective.max+' days.');
 if((resourceId!==undefined||amount!==undefined)&&!validStock(resourceId,amount))
  throw Error('Choose a storable good and enter a nonnegative quantity in its inventory units.');
 const goods={...plan.goods};
 if(resourceId!==undefined){
  if(amount)goods[resourceId]=amount;
  else delete goods[resourceId];
 }
 const economicPlan={specialization:specialization??plan.specialization,foodDays:foodDays??plan.foodDays,goods};
 let facilities=state.facilities;
 if(resourceId!==undefined){
  const knowledge=state.nations.find(n=>n.id===town.ownerId).knowledge;
  for(let i=0;i<state.facilities.length;i++){
   const site=state.facilities[i];
   if(site.settlementId!==town.id||!site.orders?.some(order=>order.linkedStockTarget))continue;
   const next=syncLinkedStockOrders(site,knowledge,goods);
   if(next!==site){if(facilities===state.facilities)facilities=facilities.slice();facilities[i]=next;}
  }
 }
 return {...state,facilities,settlements:state.settlements.map(row=>row===town?{...row,economicPlan}:row)};
}

export function validEconomicPolicies(state){
 return state.settlements.every(({economicPlan:plan})=>plan===undefined||
  record(plan)&&specializations.has(plan.specialization)&&Number.isSafeInteger(plan.foodDays)&&
  plan.foodDays>=0&&plan.foodDays<=foodObjective.max&&record(plan.goods)&&
  Object.entries(plan.goods).every(([id,value])=>value>0&&validStock(id,value)));
}

// Standing orders describe a shared floor, not separate claims on the same
// units. Retain it through pauses, and drop it on completion or cancellation.
const reservesBySites=new WeakMap();
export function orderReserves(state,townId){
 let byTown=reservesBySites.get(state.facilities);
 if(!byTown){
  byTown=new Map();
  reservesBySites.set(state.facilities,byTown);
 }
 if(!byTown.has(townId)){
  const reserves=new Map();
  for(const site of economicIndex(state).bySettlement.get(townId)??[]){
   for(const order of site.orders??[]){
    if(orderComplete(order))continue;
    for(const [id,amount] of Object.entries(order.reserves??{}))
     reserves.set(id,Math.max(reserves.get(id)??0,amount));
   }
  }
  byTown.set(townId,reserves);
 }
 return byTown.get(townId);
}
