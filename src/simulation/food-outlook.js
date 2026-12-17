import {settlementFood,rationScale} from './food.js';
import {cohortTotal} from './demographics.js';
import {registry} from '../resources/registry.js';
import {foodSecurity} from '../definitions/food-security.js';

const {historyDays:retainedDays,trendMinimumIntervals:minimumIntervals}=foodSecurity;
export const foodRations=(id,amount)=>amount*(registry.definitions.get(id)?.components.food?.hunger??0);
export const rationTotal=goods=>Object.entries(goods??{}).reduce((total,[id,amount])=>total+foodRations(id,amount),0);
const rationTicks=rations=>Math.round(rations*rationScale);
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const pantry=report=>Math.max(0,(Math.round(report.rations*rationScale)-(report.meal?.credit??0))/rationScale);

// Take one end-of-day measurement after harvesting, meals, workshops, and
// dispatch. This records stock changes, not a promise of tomorrow's output.
export function sampleFoodOutlook(state,radius){
 const history=state.foodOutlook??{},foodOutlook={};
 for(const town of state.settlements){
  if(!cohortTotal(town.cohorts))continue;
  const prior=history[town.id],recent=prior?.samples??[],report=settlementFood(state,town,radius);
  const meal=report.meal;
  foodOutlook[town.id]={
   everDelivered:Boolean(prior?.everDelivered||meal?.day===state.day&&Object.keys(meal.delivered??{}).length),
   samples:[...recent.filter(point=>point.day<state.day&&point.day>state.day-retainedDays),
    {day:state.day,rations:rationTicks(pantry(report)),delivered:rationTicks(rationTotal(meal?.delivered)),
     eaten:rationTicks(meal?.met??0)}]
  };
 }
 return {...state,foodOutlook};
}

// Legacy samples still describe stock; only actual meal/arrival observations
// enter flow averages. We never interpret a missing measurement as zero.
export function foodFlow(samples){
 let delivered=0,eaten=0,readings=0;
 for(const point of samples??[]){
  if(point.delivered===undefined||point.eaten===undefined)continue;
  delivered+=point.delivered;eaten+=point.eaten;readings++;
 }
 return readings?{readings,delivered:delivered/rationScale/readings,eaten:eaten/rationScale/readings}:null;
}
export function pantryTrend(samples){
 const first=samples?.[0],last=samples?.at(-1),intervals=last&&first?last.day-first.day:0;
 return {intervals,net:intervals>=minimumIntervals?(last.rations-first.rations)/rationScale/intervals:null};
}

export function foodOutlook(state,town,radius){
 const report=settlementFood(state,town,radius),history=state.foodOutlook?.[town.id];
 const points=history?.samples??[];
 const rations=pantry(report);
 return {...report,rations,days:report.demand?rations/report.demand:null,everDelivered:Boolean(history?.everDelivered),
  ...pantryTrend(points),flow:foodFlow(points)};
}

export function validFoodOutlook(state){
 if(!record(state.foodOutlook))return false;
 const towns=new Set(state.settlements.map(town=>town.id));
 return Object.entries(state.foodOutlook).every(([id,entry])=>{
  if(!towns.has(id)||!record(entry)||typeof entry.everDelivered!=='boolean'||
    !Array.isArray(entry.samples)||entry.samples.length>retainedDays)return false;
  let previous=-1;
  return entry.samples.every(point=>{
   if(!record(point)||!Number.isSafeInteger(point.day)||point.day<=previous||point.day>state.day||
     point.day<=state.day-retainedDays||!Number.isSafeInteger(point.rations)||point.rations<0)return false;
   if(point.delivered!==undefined||point.eaten!==undefined){
    if(![point.delivered,point.eaten].every(n=>Number.isSafeInteger(n)&&n>=0))return false;
   }
   previous=point.day;return true;
  });
 });
}
