import {foodLabour} from '../definitions/food-labour.js';
import {foodRations,foodOutlook} from './food-outlook.js';
import {incomingFood} from './food-security.js';
import {economicIndex} from './economy.js';
import {worksiteTransitProgress} from './extraction.js';

const EPS=1e-6;
const nonnegative=n=>Number.isFinite(n)&&n>=0;
const timed=arr=>Number.isFinite(arr.days)&&arr.days>=1;
const byArrival=(a,b)=>a.days-b.days||
 Number(b.confirmed)-Number(a.confirmed)||String(a.id??'').localeCompare(String(b.id??''));

// Only cargo already underway can extend the pantry calculation. One meal per
// day comes out after arrivals, so a load on day 5 can serve the fifth meal.
function runwayWithCargo(rations,demand,arrivals){
 if(!demand)return null;
 let available=rations;
 for(const load of arrivals){
  if((load.days-1)*demand>available+EPS)break;
  available+=load.rations;
 }
 return available/demand;
}

export function measuredFoodCoversMeals(outlook){
 return Boolean(outlook?.demand>0&&outlook.flow?.readings>=4&&outlook.flow.delivered>=outlook.demand&&
  outlook.net!==null&&outlook.net>=0);
}

// This is a read-only report. Callers supply site projections already requested
// by their UI; no replay, world queries or day ticks happen here.
export function summarizeProvisioning(outlook,sites=[],arrivals=[],{limited=false}={}){
 const demand=nonnegative(outlook?.demand)?outlook.demand:0;
 const rations=nonnegative(outlook?.rations)?outlook.rations:0;
 const planned=sites.filter(entry=>entry.site);
 const staffed=planned.filter(entry=>entry.workers>0);
 const workers=staffed.reduce((count,entry)=>count+entry.workers,0);
 const siteById=new Map(planned.map(entry=>[entry.site.id,entry.site]));
 let knownSettled=0,unknown=0,calculating=0,unknownTiming=0,largest=null;
 const estimates=[];
 const knownArrivals=arrivals.filter(item=>timed(item)&&nonnegative(item.rations)&&item.rations>0)
  .map(item=>({...item,site:siteById.get(item.id)??item.site??null,confirmed:true})).sort(byArrival);
 const loadsBySite=new Map(knownArrivals.filter(item=>item.kind==='site').map(item=>[item.id,item]));
 for(const {site,forecast} of staffed){
  if(!forecast?.settledPending&&nonnegative(forecast?.settled)){
   knownSettled+=forecast.settled;
   if(forecast.settled>0&&(!largest||forecast.settled>largest.rations))
    largest={site,rations:forecast.settled};
  }else{
   unknown++;
   if(!forecast||forecast.settledPending)calculating++;
  }
  if(!forecast||forecast.timingPending||forecast.reason==='unavailable')unknownTiming++;
  else if(timed({days:forecast.firstDeliveryDays})&&
    (loadsBySite.get(site.id)?.days??Infinity)>forecast.firstDeliveryDays)
   estimates.push({site,id:site.id,kind:'site',days:forecast.firstDeliveryDays,confirmed:false,rations:null});
 }
 const firstProjected=estimates.sort(byArrival)[0]??null;
 const firstConfirmed=knownArrivals[0]??null;
 const nextDelivery=firstProjected&&(!firstConfirmed||byArrival(firstProjected,firstConfirmed)<0)?firstProjected:firstConfirmed;
 const pantryDays=demand?rations/demand:null,knownRunway=runwayWithCargo(rations,demand,knownArrivals);
 const timingPending=unknownTiming>0,pending=unknown>0;
 const settled=pending?null:knownSettled,coverage=demand&&settled!==null?settled/demand:null;
 if(largest&&!pending)largest.share=largest.rations/knownSettled;
 else largest=null;

 // A small load arriving on time can still leave a gap before the
 // next harvest. Look past reachable cargo without assuming a quantity for
 // any unconfirmed harvest. If an unconfirmed delivery may arrive in time,
 // don't claim a later missed meal from this timeline.
 const firstLateConfirmed=demand?knownArrivals.find(item=>item.days-1>knownRunway+EPS):null;
 const canBridgeWithEstimate=demand&&firstProjected&&firstProjected.days-1<=knownRunway+EPS;
 const laterWorksite=demand&&firstProjected&&!canBridgeWithEstimate?firstProjected:null;
 const late=canBridgeWithEstimate?null:
  laterWorksite&&(!firstLateConfirmed||byArrival(laterWorksite,firstLateConfirmed)<0)?laterWorksite:firstLateConfirmed;
 let warning=null;
 if(demand){
  const {shortfall=0}=outlook.meal??{};
  if(shortfall>EPS)warning={kind:'current-shortfall',shortfall};
  else if(late)
   warning={kind:'meal-gap',days:knownRunway,deliveryDays:late.days,conditional:timingPending||!late.confirmed};
  else if(!nextDelivery&&!timingPending&&knownRunway<=foodLabour.earlyWarningDays)
   warning={kind:'no-delivery',days:knownRunway};
 }

 const issue=entry=>entry.forecast?.reason;
 const hauling=staffed.find(entry=>issue(entry)==='no-route'||entry.forecast?.reason==='storage'||entry.delivery==='blocked');
 const unstaffed=planned.find(entry=>entry.workers<=0||issue(entry)==='no-crew');
 const poor=staffed.find(entry=>issue(entry)==='no-stock'&&entry.forecast?.settled===0);
 const urgent=Boolean(warning);
 // Processing, crops or imports can cover what wild extraction doesn't. A
 // sustained measured inflow plus a non-falling pantry is better evidence
 // than demanding an arbitrary percentage of food from wild grounds.
 const measuredEnough=measuredFoodCoversMeals(outlook);
 const needsSource=urgent||coverage!==null&&coverage<1&&!measuredEnough;
 const advice=!demand?{kind:'none'}:
  needsSource&&hauling?{kind:'resolve-hauling',site:hauling.site}:
  needsSource&&unstaffed?{kind:'staff-site',site:unstaffed.site}:
  needsSource&&poor?{kind:'find-ground',site:poor.site}:
  needsSource?{kind:'add-source',gap:coverage!==null?Math.max(0,demand-settled):null,largest:largest?.site??null}:
  pending||timingPending?{kind:'waiting-for-estimates'}:{kind:'hold-course'};
 // Expose a compact row per local source from the data already considered above.
 const projectedBySite=new Map(estimates.map(item=>[item.id,item]));
 const sources=planned.map(({site,workers,forecast,blocked})=>{
  const confirmed=loadsBySite.get(site.id),estimate=projectedBySite.get(site.id);
  const arrival=confirmed??(!limited?estimate:null);
  const delivery=blocked?{days:null,rations:blocked.rations,confirmed:false,blocked:true,reason:blocked.reason}:
   arrival?{days:arrival.days,rations:arrival.rations,confirmed:Boolean(confirmed),blocked:false}:null;
  const issue=workers<=0||forecast?.reason==='no-crew'?'no-crew':
   forecast?.reason==='no-route'?'no-route':blocked?'blocked':forecast?.reason==='no-stock'?'no-stock':null;
  return {site:{id:site.id,name:site.name},workers,delivery,issue,
   settled:!limited&&workers>0&&!forecast?.settledPending&&nonnegative(forecast?.settled)?forecast.settled:null,
   pending:!limited&&workers>0&&(!forecast||Boolean(forecast.settledPending||forecast.timingPending)),
   // A delivery on the first uncovered day can still serve that day's meal.
   late:Boolean(delivery&&!delivery.blocked&&demand&&(delivery.days-1)*demand>rations+EPS)};
 });
 return {demand,rations,pantryDays,knownRunway,knownArrivals,settled,knownSettled,coverage,pending,sources,
  calculating:calculating>0,unavailable:unknown>calculating,timingPending,
  siteCount:planned.length,forecastSiteCount:staffed.length,workers,largest,
  firstProjected,firstConfirmed,nextDelivery,warning,advice,nextAction:advice};
}

export function provisioningPlan(state,town,radius,sites=[],outlook,options){
 if(!town)return summarizeProvisioning(null);
 const {holders}=economicIndex(state);
 const payloads=new Map();
 const payloadOf=site=>{
  if(!site)return null;
  if(!payloads.has(site.id))payloads.set(site.id,worksiteTransitProgress(state,site));
  return payloads.get(site.id);
 };
 const arrivals=incomingFood(state,town).filter(item=>{
  if(item.kind!=='site')return true;
  const payload=payloadOf(holders.get(item.id));
  // An old activity entry is not proof the cargo still exists.
  return payload&&!payload.blocked;
 });
 const entries=sites.map(entry=>{
  const payload=payloadOf(entry.site);
  const rations=payload?.blocked?foodRations(payload.good,payload.quantity):0;
  return {...entry,delivery:state.worksiteActivity[entry.site?.id]?.delivery,
   blocked:rations>0?{rations,reason:payload.reason}:null};
 });
 return summarizeProvisioning(outlook??foodOutlook(state,town,radius),entries,arrivals,options);
}
