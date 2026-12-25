// Read the campaign's existing ledgers. This module never runs a simulation or
// forecast; daily pantry snapshots already sampled by the engine are reused.
import {cohortTotal} from '../simulation/demographics.js';
import {workforceReport,labourCategories} from '../simulation/economy.js';
import {foodOutlook,foodRations} from '../simulation/food-outlook.js';
import {edibleStock,rationScale} from '../simulation/food.js';
import {economicDays} from '../simulation/economic-history.js';
import {registry} from '../resources/registry.js';

export function nationPantries(state,world,towns,{sampled=false}={}){
 let rations=0,demand=0,atRisk=0;
 const settlements=towns.map(town=>{
  const population=cohortTotal(town.cohorts);
  const sample=sampled&&state.foodOutlook?.[town.id]?.samples.at(-1);
  const stocked=sample&&sample.day===state.day?sample.rations/rationScale:foodOutlook(state,town,world.radius).rations;
  const days=population?stocked/population:null;
  rations+=stocked;demand+=population;
  if(days!==null&&days<7)atRisk++;
  return {town,rations:stocked,demand:population,days};
 });
 return {settlements,rations,demand,days:demand?rations/demand:null,atRisk};
}

export function nationWorkforceDetail(state,towns){
 const groups=new Map(labourCategories.map(([id,label])=>[id,{id,label,workers:0}]));
 const total={population:0,eligible:0,assigned:0,unassigned:0,activeCarriers:0,overcommitted:0};
 for(const town of towns){
  const report=workforceReport(state,town);
  for(const key of Object.keys(total))total[key]+=report[key];
  for(const group of report.categories)groups.get(group.id).workers+=group.workers;
 }
 return {...total,categories:[...groups.values()]};
}

export function nationFoodDetail(state,world,pantries){
 const stored=new Map(),produced=new Map();
 const span=Math.min(7,state.day);
 for(const {town} of pantries.settlements)
  for(const {id,ticks,hunger} of edibleStock(state,town,world.radius,{ordered:false}))
   stored.set(id,(stored.get(id)??0)+ticks*hunger/rationScale);
 // Production ledger counts actual edible output (including processing), not
 // inbound shipments or initialization. Zero-output days still count.
 if(span)for(const {id,category,amount} of economicDays(state.economicHistory,state.playerId,state.day-span+1,state.day)){
  if(category!=='production')continue;
  const rations=foodRations(id,amount);
  if(rations)produced.set(id,(produced.get(id)??0)+rations/span);
 }
 const types=[...new Set([...stored.keys(),...produced.keys()])].map(id=>({
  id,name:registry.definitions.get(id)?.name??id,stored:stored.get(id)??0,produced:produced.get(id)??0
 })).sort((a,b)=>b.stored-a.stored||b.produced-a.produced||a.name.localeCompare(b.name));
 return {span,types,output:span?types.reduce((sum,row)=>sum+row.produced,0):null};
}
