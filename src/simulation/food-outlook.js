import {settlementFood,rationScale} from './food.js';
import {cohortTotal} from './demographics.js';

const retainedDays=7;
const minimumIntervals=3;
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
    {day:state.day,rations:Math.round(pantry(report)*rationScale)}]
  };
 }
 return {...state,foodOutlook};
}

export function foodOutlook(state,town,radius){
 const report=settlementFood(state,town,radius),history=state.foodOutlook?.[town.id];
 const points=history?.samples??[],first=points[0],last=points.at(-1);
 const intervals=last&&first?last.day-first.day:0;
 const rations=pantry(report);
 return {...report,rations,days:report.demand?rations/report.demand:null,intervals,everDelivered:Boolean(history?.everDelivered),
  net:intervals>=minimumIntervals?(last.rations-first.rations)/rationScale/intervals:null};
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
   previous=point.day;return true;
  });
 });
}
