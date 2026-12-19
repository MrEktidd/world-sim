import {foodObjective,specializations} from '../definitions/national-economy.js';
import {registry} from '../resources/registry.js';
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
 return {...state,settlements:state.settlements.map(row=>row===town?{...row,economicPlan}:row)};
}

export function validEconomicPolicies(state){
 return state.settlements.every(({economicPlan:plan})=>plan===undefined||
  record(plan)&&specializations.has(plan.specialization)&&Number.isSafeInteger(plan.foodDays)&&
  plan.foodDays>=0&&plan.foodDays<=foodObjective.max&&record(plan.goods)&&
  Object.entries(plan.goods).every(([id,value])=>value>0&&validStock(id,value)));
}
