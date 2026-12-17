import {foodSecurity as rules} from '../definitions/food-security.js';
import {cohortTotal} from './demographics.js';
import {rationScale} from './food.js';
import {foodRations,pantryTrend} from './food-outlook.js';
import {transportReport} from './transport.js';
import {worksiteFoodTrip,worksiteReserveSignals} from './extraction.js';
import {economicIndex} from './economy.js';

export {worksiteReserveSignals};

// Only existing, non-blocked shipments and underway worksite trips count.
// No forecast from planted acreage, remote storage, or hypothetical harvests.
export function incomingFood(state,town){
 const shipments=[];
 for(const route of state.transportRoutes??[]){
  const trip=route.trip;
  if(route.destinationId!==town.id||!trip||!['outbound','blocked'].includes(trip.phase))continue;
  const rations=foodRations(route.resourceId,trip.cargo);
  if(rations>0)shipments.push({rations,days:transportReport(state,route).etaDays,kind:'route',id:route.id});
 }
 for(const site of economicIndex(state).bySettlement.get(town.id)??[]){
  if(!site.region)continue;
  const delivery=worksiteFoodTrip(state,site);
  if(delivery)shipments.push({...delivery,kind:'site',id:site.id});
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
 // A load must arrive before reserves are exhausted and materially extend runway.
 // Include the natural order of arrivals without counting unconfirmed/blocked cargo.
 const burn=net!==null&&net<0?-net:demand;
 let coverage=rations;
 for(const item of arrivals?.()??[]){
  // Arrivals unload before that day's meal. For tomorrow's load, today's
  // meal was already paid; an empty pantry can still be safely replenished.
  if(item.days===null||Math.max(0,item.days-1)*burn>coverage+1e-6)break;
  coverage+=item.rations;
  if(coverage/burn>rules.alertRunwayDays)return null;
 }
 return {kind:'forecast',days};
}

// Browser-owned episode latch. The simulation remains deterministic with or
// without warnings. Allow a repeated warning only after meaningful recovery.
export function foodCrisisMonitor(){
 const episodes=new Map();
 return state=>{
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
   const risk=foodCrisis({rations,demand,net,shortfall,shortageDays},()=>incomingFood(state,town));
   if(!risk)continue;
   episodes.set(town.id,0);
   alerts.push({town,...risk});
  }
  return alerts;
 };
}
