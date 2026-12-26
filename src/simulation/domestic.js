import {domesticRules} from '../definitions/domestic.js';
import {daysPerMonth,monthsPerYear} from './clock.js';
import {cohortTotal} from './demographics.js';
import {stockObjective} from './economic-policy.js';
import {localInventories,transaction} from './economy.js';
import {availableQuantity,changeInventory} from './inventory.js';
import {recordEconomicTransactions} from './economic-history.js';

const liveLots=(town,id,month)=>town.domestic?.issued[id]?.lots.filter(row=>row.expires>month)??[];
export function domesticNeeds(state,town){
 const month=Math.floor(state.day/daysPerMonth),latitude=town.position[1];
 const local=(month+(latitude<0?monthsPerYear/2:0))%monthsPerYear;
 const winter=Math.min(local,monthsPerYear-local)<(Math.abs(latitude)>=55?4:2);
 const cold=Math.abs(latitude)>=27&&winter;
 const residents=cohortTotal(town.cohorts);
 const developed=town.rank&&town.rank!=='Encampment';
 const knowledge=state.nations.find(n=>n.id===town.ownerId)?.knowledge??[];
 const sewing=knowledge.includes('guilds')||knowledge.includes('food-preservation');
 return domesticRules.map(rule=>{
  const {id,people}=rule;
  // Camps can use imports. More residents seek garments as local craft
  // knowledge spreads and permanent housing replaces temporary shelters.
  const active=residents>0&&(id!=='warmth'||cold);
  const scale=id==='household'?(developed?1:.5):id==='warmth'?1:(sewing||developed?1:.5);
  const required=active?Math.ceil(residents*scale/people):0;
  const equipped=liveLots(town,id,month).reduce((sum,row)=>sum+row.amount,0);
  return {...rule,required,equipped,active};
 });
}

// At most one cohort per good per month, independent of population size.
// Issued goods leave inventory permanently and never become exportable again.
export function issueDomesticGoods(state,radius){
 const month=Math.floor(state.day/daysPerMonth),events=[];
 let inventories=state.inventories,changed=false;
 const settlements=state.settlements.map(town=>{
  if(town.domestic?.month===month)return town;
  const issued={},network=localInventories(state,town.id,radius);
  for(const {id,good,months,required,equipped} of domesticNeeds(state,town)){
   const lots=liveLots(town,id,month);
   const available=network.reduce((sum,store)=>sum+availableQuantity(store,good),0);
   const amount=Math.max(0,Math.min(required-equipped,available-stockObjective(town,good)));
   let remaining=amount;
   for(const store of network){
    if(!remaining)break;
    const take=Math.min(remaining,availableQuantity(store,good));
    if(!take)continue;
    if(inventories===state.inventories)inventories={...inventories};
    inventories[store.id]=changeInventory(inventories[store.id],'withdraw',good,take);
    events.push({...transaction(state,'withdraw','consumption',good,take,{from:store}),purpose:'Domestic issue · '+id});
    remaining-=take;
   }
   if(amount)lots.push({amount,expires:month+months});
   if(lots.length)issued[id]={lots,required};
  }
  if(!Object.keys(issued).length&&!town.domestic)return town;
  changed=true;
  const next={...town};
  if(Object.keys(issued).length)next.domestic={month,issued};
  else delete next.domestic;
  return next;
 });
 return changed?recordEconomicTransactions({...state,inventories,settlements},events):state;
}

const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
export function validDomestic(state){
 const month=Math.floor(state.day/daysPerMonth);
 return state.settlements.every(({domestic:d})=>d===undefined||record(d)&&d.month===month&&record(d.issued)&&
  Object.entries(d.issued).every(([id,row])=>{
   const rule=domesticRules.find(rule=>rule.id===id);
   return rule&&record(row)&&Number.isSafeInteger(row.required)&&row.required>=0&&Array.isArray(row.lots)&&
    row.lots.length>0&&row.lots.length<=rule.months&&row.lots.every((lot,i)=>record(lot)&&
     Number.isSafeInteger(lot.amount)&&lot.amount>0&&Number.isSafeInteger(lot.expires)&&
     lot.expires>(row.lots[i-1]?.expires??month)&&lot.expires<=month+rule.months);
  }));
}
