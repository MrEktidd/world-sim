import {afterSeedReserve} from './seed-reserves.js';
import {registry} from '../resources/registry.js';
import {cohortTotal} from './demographics.js';
import {localInventories} from './economy.js';
import {recordEconomicTransactions} from './economic-history.js';
import {changeInventory} from './inventory.js';
import {addQuantity,measurement,quantityFromTicks,quantityTicks,validInventoryQuantity} from './quantity.js';

export const rationScale=1000;
const foodValues=new Map();
for(const {id,components} of registry.definitions.values()){
 if(components.food)foodValues.set(id,components.food.hunger*rationScale/10**measurement(id).precision);
}
const maxCredit=Math.max(...foodValues.values())-1;

export function* edibleStock(state,town,radius,{ordered=true}={}){
 const network=localInventories(state,town.id,radius).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const available=afterSeedReserve(state,town.id,network);
 const shelf=[];
 for(const inventory of network){
  for(const id of Object.keys(inventory.goods).sort()){
   const hunger=foodValues.get(id);
   if(!hunger)continue;
   const ticks=quantityTicks(id,available(inventory,id));
   if(!ticks)continue;
   const ages=ordered&&state.ageOfExchange?inventory.ages?.[id]:null;
   let remaining=ticks;
   for(const age of ages??[]){
    const take=Math.min(remaining,age.ticks);
    if(take)shelf.push({inventory,id,hunger,ticks:take,born:age.born,expiry:age.expiry});
    remaining-=take;
    if(!remaining)break;
   }
   if(remaining)shelf.push({inventory,id,hunger,ticks:remaining,born:state.day});
  }
 }
 if(ordered&&state.ageOfExchange)shelf.sort((a,b)=>a.born-b.born);
 yield* shelf;
}

// Keep the recovery jobs untouched: applies only to non-food processing.
export function foodWorkLoss(meal){
 if(!meal?.demand||meal.shortageDays<3)return 0;
 return 0.35*Math.min(1,Math.max(0,meal.shortfall/meal.demand));
}

export function settlementFood(state,town,radius){
 const meal=state.meals?.[town.id];
 const demand=cohortTotal(town.cohorts);
 let available=meal?.credit??0;
 for(const {hunger,ticks} of edibleStock(state,town,radius,{ordered:false}))available+=hunger*ticks;
 return {meal,demand,rations:available/rationScale,days:demand?available/rationScale/demand:null,workLoss:foodWorkLoss(meal)};
}

export function feedSettlements(state,radius){
 const meals={},events=[];
 let inventories=state.inventories;
 for(const town of state.settlements){
  const prior=state.meals[town.id];
  const measured=state.council?.policies.food&&town.ownerId===state.playerId&&settlementFood(state,town,radius).days<10;
  const demand=Math.ceil(cohortTotal(town.cohorts)*(measured?.8:1))*rationScale;
  let balance=(prior?.credit??0)-demand;
  const eaten={};
  if(balance<0){
   for(const {inventory,id,hunger,ticks} of edibleStock(state,town,radius)){
    const serving=Math.min(ticks,Math.ceil(-balance/hunger));
    const amount=quantityFromTicks(id,serving);
    if(inventories===state.inventories)inventories={...inventories};
    inventories[inventory.id]=changeInventory(inventories[inventory.id],'withdraw',id,amount);
    eaten[id]=addQuantity(id,eaten[id]??0,amount);
    events.push({day:state.day,operation:'withdraw',reason:'consumption',resourceId:id,amount,
     from:inventory.id,source:{nationId:town.ownerId,settlementId:town.id}});
    balance+=serving*hunger;
    if(balance>=0)break;
   }
  }
  const unmet=Math.max(0,-balance),shortfall=unmet/rationScale;
  meals[town.id]={day:state.day,demand:demand/rationScale,met:(demand-unmet)/rationScale,shortfall,
   shortageDays:shortfall?(prior?.shortageDays??0)+1:0,credit:Math.max(0,balance),eaten,
   delivered:state.foodDeliveries[town.id]??{}};
 }
 return recordEconomicTransactions({...state,inventories,meals,foodDeliveries:{}},events);
}

export function validFoodState(state){
 const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
 const integer=n=>Number.isSafeInteger(n)&&n>=0;
 const ration=n=>Number.isFinite(n)&&n>=0&&Math.abs(n*rationScale-Math.round(n*rationScale))<1e-6;
 const amounts=row=>record(row)&&Object.entries(row).every(([id,amount])=>
  foodValues.get(id)>0&&amount>0&&validInventoryQuantity(id,amount));
 const towns=new Set(state.settlements.map(town=>town.id));
 return record(state.meals)&&record(state.foodDeliveries)&&
  Object.entries(state.foodDeliveries).every(([id,row])=>towns.has(id)&&amounts(row))&&
  Object.entries(state.meals).every(([id,row])=>towns.has(id)&&record(row)&&integer(row.day)&&row.day<=state.day&&
   integer(row.demand)&&ration(row.met)&&ration(row.shortfall)&&Math.abs(row.met+row.shortfall-row.demand)<1e-9&&
   integer(row.credit)&&row.credit<=maxCredit&&integer(row.shortageDays)&&row.shortageDays<=row.day&&
   Boolean(row.shortageDays)===Boolean(row.shortfall)&&amounts(row.eaten)&&amounts(row.delivered));
}
