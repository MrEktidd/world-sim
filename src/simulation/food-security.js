import {foodLabour} from '../definitions/food-labour.js';
import {foodSecurity as rules} from '../definitions/food-security.js';
import {cohortTotal} from './demographics.js';
import {rationScale} from './food.js';
import {foodFlow,foodRations,pantryTrend} from './food-outlook.js';
import {routeCrews,transportReport} from './transport.js';
import {worksiteFoodTrip,worksiteReserveSignals,worksiteFoodDecline} from './extraction.js';
import {economicIndex,localInventories} from './economy.js';
import {arrivingQuantity} from './stock-age.js';
import {projectPantry} from './food-forecast.js';
import {stockExpiry} from './perishables.js';

export {worksiteReserveSignals};

// Only existing, non-blocked shipments and underway worksite trips count.
// No forecast from planted acreage, remote storage, or hypothetical harvests.
export function routeArrival(state,route){
 const days=transportReport(state,route).etaDays;
 const {cargo,ages}=route.trip;
 return {days,amount:days===null?cargo:arrivingQuantity(route.resourceId,cargo,ages,state.day+days),ages};
}

export function incomingFood(state,town,{includeWorksites=true,includeRoutes=true,includeLots=false}={}){
 const shipments=[];
 for(const route of (includeRoutes?routeCrews(state).inboundByDestination.get(town.id)??[]:[])){
  const {days,amount,ages}=routeArrival(state,route);
  const rations=foodRations(route.resourceId,amount);
  if(rations>0)shipments.push({rations,days,...(includeLots&&ages?{good:route.resourceId,amount:route.trip.cargo,ages}:{}),kind:'route',id:route.id});
 }
 for(const site of (includeWorksites?economicIndex(state).bySettlement.get(town.id)??[]:[])){
  if(!site.region)continue;
  const delivery=worksiteFoodTrip(state,site);
  if(delivery){
   const {rations,days,...lots}=delivery;
   shipments.push({rations,days,...(includeLots?lots:{}),kind:'site',id:site.id});
  }
 }
 for(const [index,mission] of (state.council?.missions??[]).entries()){
  if(mission.returning||(!mission.blocked&&mission.cargo?.some(parcel=>
   arrivingQuantity(parcel.id,parcel.amount,parcel.ages,mission.due)<parcel.amount)))continue;
  for(const parcel of mission.cargo??[]){
   if(parcel.to!==town.id)continue;
   const rations=foodRations(parcel.id,parcel.amount);
   if(rations>0)shipments.push({rations,days:mission.blocked?null:mission.due-state.day,...(includeLots&&parcel.ages?{good:parcel.id,amount:parcel.amount,ages:parcel.ages}:{}),kind:'caravan',id:'caravan:'+index});
  }
 }
 return shipments.sort((a,b)=>(a.days??Infinity)-(b.days??Infinity)||a.id.localeCompare(b.id));
}

const runway=(rations,demand,net)=>{
 if(net!==null&&net<0)return rations/-net;
 return rations/demand;
};

export function foodCrisis({rations,demand,net,shortfall=0,shortageDays=0},arrivals){
 if(!demand)return null;
 if(shortfall>=demand*rules.alertShortfallShare||shortageDays>=rules.alertShortageDays)
  return {kind:'shortage',shortfall,shortageDays};
 const days=runway(rations,demand,net);
 if(days>rules.alertRunwayDays||net>=0&&net!==null&&!shortfall&&rations>0)return null;
 const burn=net!==null&&net<0?-net:demand;
 if(coveredByArrivals(rations,burn,rules.alertRunwayDays,arrivals))return null;
 return {kind:'forecast',days};
}

// A load must arrive before reserves are exhausted and materially extend runway.
function coveredByArrivals(rations,burn,threshold,arrivals){
 let coverage=rations;
 for(const item of arrivals?.()??[]){
  // Arrivals unload before that day's meal, not after.
  if(item.days===null||Math.max(0,item.days-1)*burn>coverage+1e-6)break;
  coverage+=item.rations;
  if(coverage/burn>threshold)return true;
 }
 return false;
}

export function decliningFoodRisk(state,town,{rations,demand,net,shortfall=0},arrivals){
 if(!demand||!(net<0)||shortfall)return null;
 const {expected,declining}=worksiteFoodDecline(state,town);
 if(!declining.length||expected>=demand)return null;
 // Require both evidence that the pantry is falling and a projected
 // shortfall from lower site output. The gentler burn is conservative when
 // shipments/processing offset some of the lost harvest.
 const burn=Math.min(-net,demand-expected),days=rations/burn;
 if(days>foodLabour.earlyWarningDays||coveredByArrivals(rations,burn,foodLabour.earlyWarningDays,arrivals))return null;
 const primary=declining.reduce((worst,row)=>!worst||row.peak-row.expected>worst.peak-worst.expected?row:worst,null);
 return {kind:'declining',days,site:primary.site,expected};
}

// Browser-owned episode latch. The simulation remains deterministic with or
// without warnings. Allow a repeated warning only after meaningful recovery.
export function foodCrisisMonitor(){
 const episodes=new Map();
 return (state,radius)=>{
  const alerts=[];
  for(const town of state.settlements){
   if(town.ownerId!==state.playerId)continue;
   const samples=state.foodOutlook[town.id]?.samples,latest=samples?.at(-1);
   const meal=state.meals[town.id],demand=cohortTotal(town.cohorts);
   if(!demand||!latest){episodes.delete(town.id);continue;}
   const rations=latest.rations/rationScale,{net}=pantryTrend(samples);
   const {shortfall=0,shortageDays=0}=meal??{};
   if(episodes.has(town.id)){
    const fed=shortfall?0:episodes.get(town.id)+1;
    if(fed>=rules.recoveryFedDays&&rations/demand>=rules.recoveryBufferDays)episodes.delete(town.id);
    else episodes.set(town.id,fed);
    continue;
   }
   const data={rations,demand,net,shortfall,shortageDays};
   let incoming;
   const arrivals=()=>incoming??=incomingFood(state,town,{includeLots:true});
   let risk=decliningFoodRisk(state,town,data,arrivals)??foodCrisis(data,arrivals);
   // When a large lot is about to expire, even a previously stable pantry
   // can become unsafe. Recent observed deliveries temper the warning; never
   // project hypothetical harvests. The full report assumes no future output.
   const horizon=Math.ceil(rules.alertRunwayDays);
   if(!risk&&radius&&state.ageOfExchange&&localInventories(state,town.id,radius)
    .some(store=>stockExpiry(store)<=state.day+horizon)){
    const flow=foodFlow(samples);
    const burn=net<0?Math.min(demand,-net):Math.max(0,demand-(flow?.readings>=3?flow.delivered:0));
    if(burn>0){
     const projected=projectPantry(state,town,radius,horizon,arrivals(),burn);
     if(projected.firstShortage&&projected.expired>0)risk={kind:'forecast',days:projected.firstShortage};
    }
   }
   if(!risk)continue;
   episodes.set(town.id,0);
   alerts.push({town,...risk});
  }
  return alerts;
 };
}
