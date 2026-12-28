import {distanceM} from '../world/operating-region.js';
import {assessNation} from './economic-assessment.js';
import {localDepositPlan} from './economy.js';
import {foodRations} from './food-outlook.js';
import {measurement,quantityFromTicks,quantityTicks} from './quantity.js';
import {distributionTrailLimits,routeCrews,supplyRouteTrail,transportCapacity,transportTrailDays} from './transport.js';
import {regionalWorksNeed} from './regional-works.js';

const candidateLimit=5,carrierLimit=12;
const planningDistanceM=distributionTrailLimits.maxDistanceM;
const urgentFoodDays=7;
const approvalFields=['workers','targetLoad','stockTarget','originReserve','priority','surveyDays'];
const toUnits=(id,amount,direction=Math.floor)=>quantityFromTicks(id,
 Math.min(Number.MAX_SAFE_INTEGER,direction(Math.max(0,amount)*10**measurement(id).precision+(direction===Math.ceil?-1e-8:1e-8))));
const loadLimit=(network,id,value)=>localDepositPlan(network,id,quantityTicks(id,value)).accepted;

function foodNeed(food){
 const floor=Math.max(food.target,food.demand*urgentFoodDays);
 // An arrival after the first missing meal cannot cover that meal, even
 // if its cargo is enough to fill the entire reserve. The forecast already
 // excludes unreachable cargo and accounts for when current food goes bad.
 const shortage=food.forecast.firstShortage;
 const near=shortage!==null&&shortage<=Math.max(food.targetDays,urgentFoodDays);
 return Math.max(0,floor-food.rations-food.incoming,near?food.demand:0);
}

function proposalsFor(report,town,radius,approved=[],resourceId){
 const requests=[],materials=new Map();
 for(const job of approved.length?town.jobs.concat(approved):town.jobs){
  if(job.kind!=='materials')continue;
  // A focused request must honour the selected valid construction material,
  // even if the general review would recommend a different substitute.
  const match=resourceId?job.alternates.find(option=>option.id===resourceId)??(job.id===resourceId?job:null):
   job.alternates.find(option=>report.resources.get(option.id)?.some(({town:origin,row})=>
    origin!==town&&row.exportable>=option.amount&&distanceM(origin.town.position,town.town.position,radius)<=planningDistanceM))??job;
  if(!match)continue;
  const {id,amount}=match;
  materials.set(id,(materials.get(id)??0)+amount);
 }
 for(const [id,amount] of materials){
  const wanted=amount-(town.goods.get(id)?.inbound??0);
  if(wanted>0)requests.push({id,wanted,priority:'normal'});
 }
 for(const row of town.goods.values()){
  const wanted=Math.max(Math.max(row.objective+row.domestic,row.orderReserve)-row.available-row.inbound,
   row.seed-row.available-row.inbound,
   row.processingPerDay>0?Math.max(row.processingNext,row.processingPerDay*urgentFoodDays)+Math.max(row.orderReserve,row.seed)+row.constructionCommitted-row.available-row.inbound:0);
  if(wanted>0)requests.push({id:row.id,wanted,priority:row.seed>row.available?'high':'normal'});
 }
 const need=foodNeed(town.food);
 if(need){
  for(const [id,rows] of report.resources){
   const nutrition=foodRations(id,1);
   if(!nutrition||!rows.some(({row})=>row.exportable>0))continue;
   requests.push({id,wanted:need/nutrition,priority:'high',food:true});
  }
 }
 return requests;
}

function planFor(state,world,destination,origin,row,request,existing,limit=carrierLimit,reserveDays=urgentFoodDays){
 const id=row.id;
 if(existing?.trip||existing?.paused)return {kind:'route',route:existing,reason:existing.paused?'Route is paused':'Wait for the current trip'};
 const input={type:'configure-route',originId:origin.town.id,destinationId:destination.town.id,resourceId:id};
 const destinationRow=destination.goods.get(id);
 let surplus=row.exportable;
 const nutrition=request.food?foodRations(id,1):0;
 if(nutrition){
  const safety=Math.max(origin.food.target,origin.food.demand*reserveDays);
  surplus=Math.min(surplus,Math.max(0,origin.food.rations-safety)/nutrition);
 }
 const free=Math.min(limit,carrierLimit,origin.workforce.unassigned+(existing?.workers??0));
 if(!free&&surplus>0)return {kind:'crew',town:origin.town,id};
 const possible=toUnits(id,Math.min(surplus,transportCapacity(id,free)));
 if(!possible)return null;
 const desired=toUnits(id,request.wanted,Math.ceil);
 const load=loadLimit(destination.network,id,Math.min(possible,desired));
 if(!load)return {kind:'storage',town:destination.town,id};
 const trail=existing?.trail??supplyRouteTrail(state,world,origin.town,destination.town,
  distributionTrailLimits);
 const days=transportTrailDays(trail);
 if(!days)return null;
 let workers=1;
 while(transportCapacity(id,workers)<load)workers++;
 const available=destinationRow?.available??0;
 const stockTarget=toUnits(id,available+(destinationRow?.inbound??0)+desired,Math.ceil);
 const safetyReserve=nutrition?Math.max(0,origin.food.demand*urgentFoodDays-(origin.food.rations-row.available*nutrition))/nutrition:0;
 const originReserve=Math.max(existing?.originReserve??0,row.objective,toUnits(id,safetyReserve,Math.ceil));
 const cargo={...input,...(existing?{id:existing.id}:{}),workers,targetLoad:load,minLoad:0,stockTarget,
  originReserve,priority:request.priority,surveyMode:'distribution',surveyDays:days};
 if(existing&&existing.workers===workers&&existing.targetLoad===load&&existing.stockTarget===stockTarget&&
    existing.originReserve===originReserve&&existing.minLoad===0&&existing.priority===cargo.priority)
  return {kind:'route',route:existing,reason:'Route already set to meet this need'};
 // Transport departs after the next day's meal and first moves the day
 // after dispatch. A one-day trail cannot feed tomorrow's settlement.
 const firstDeliveryDay=days+1;
 const missedMeals=request.food&&destination.food.forecast.firstShortage!==null&&destination.food.forecast.firstShortage<firstDeliveryDay;
 const rate=load/(2*days);
 return {kind:existing?'adjust-route':'new-route',origin:origin.town,destination:destination.town,id,days,load,workers,
  rate,firstDeliveryDay,missedMeals,cargo};
}

export function distributionPlans(state,world,{ownerId=state.playerId,townId,resourceId,limit=6,newRouteWorkerLimit,foodProgram}={}){
 const report=assessNation(state,world,ownerId);
 const destinations=townId?[report.byId.get(townId)].filter(Boolean):report.towns;
 const advice=[],routes=routeCrews(state);
 for(const town of destinations){
  const selected=[],loading=new Map();
  for(const route of routes.byDestination.get(town.town.id)??[]){
   if(!newRouteWorkerLimit&&route.trip?.phase==='blocked'&&(!resourceId||route.resourceId===resourceId))
    selected.push({kind:'route',route,reason:'Cargo is waiting for compatible storage'});
   const key=route.originId+'|'+route.resourceId;
   if(!loading.has(key)||loading.get(key).paused&&!route.paused)loading.set(key,route);
  }
  const destinationFood=foodProgram?{...town.food,target:Math.max(town.food.target,town.food.demand*foodProgram.days)}:town.food;
  const requests=(foodProgram?[...report.resources.keys()].flatMap(id=>{
   const nutrition=foodRations(id,1),wanted=nutrition&&(destinationFood.target-destinationFood.rations-destinationFood.incoming)/nutrition;
   return wanted>0?[{id,wanted,priority:'high',food:true}]:[];
  }):proposalsFor(report,town,world.radius,regionalWorksNeed(state,world,town.town),resourceId)).filter(row=>!resourceId||resourceId===row.id);
  const unique=new Map();
  for(const request of requests){
   const old=unique.get(request.id);
   if(!old||request.food||request.wanted>old.wanted)unique.set(request.id,request);
  }
  let foodPlan,foodFallback,attempted=0;
  const compare=(a,b)=>Number(a.missedMeals)-Number(b.missedMeals)||
   (a.missedMeals?a.firstDeliveryDay-b.firstDeliveryDay:0)||
   Number(b.kind==='adjust-route')-Number(a.kind==='adjust-route')||b.rate-a.rate||a.days-b.days;
  const ranked=[...unique.values()].sort((a,b)=>Number(b.food??false)-Number(a.food??false)||
   Number(b.priority==='high')-Number(a.priority==='high'));
  for(const request of ranked){
   if((!request.food&&selected.length+(foodPlan?1:0)>=limit)||attempted>=limit*3)break;
   if(!foodProgram&&foodPlan&&!foodPlan.missedMeals&&request.food)continue;
   attempted++;
   const candidates=(report.resources.get(request.id)??[]).filter(entry=>entry.town!==town&&entry.row.exportable>0)
    .map(({town:origin,row})=>({origin,row,km:distanceM(origin.town.position,town.town.position,world.radius),
     existing:loading.get(origin.town.id+'|'+request.id),cap:newRouteWorkerLimit?.(origin)??carrierLimit}))
    .filter(({km,cap,existing})=>km<=planningDistanceM&&cap>0&&(!newRouteWorkerLimit||!existing))
    .sort((a,b)=>a.km-b.km).slice(0,candidateLimit);
   const choices=[];
   for(const {origin,row,existing,cap} of candidates){
    const available=foodProgram?foodProgram.limitStock(origin,row):row.exportable;
    const plan=planFor(state,world,town,origin,foodProgram?{...row,exportable:available}:row,request,existing,cap,foodProgram?.days);
    if(plan)choices.push(plan);
   }
   const actionable=choices.filter(plan=>plan.cargo).sort(compare)[0];
   const fallback=choices.find(plan=>plan.kind==='route')??choices[0]??
    {kind:'source',town:town.town,id:request.id,amount:request.wanted};
   if(request.food){
    if(actionable&&(!foodPlan||compare(actionable,foodPlan)<0))foodPlan=actionable;
    if(!foodFallback&&(resourceId||fallback.kind!=='source'||unique.size===1))foodFallback=fallback;
   }else selected.push(actionable??fallback);
  }
  if(foodPlan||foodFallback)selected.unshift(foodPlan??foodFallback);
  const shortage=town.food.forecast.firstShortage;
  if(!resourceId&&(!foodPlan||foodPlan.missedMeals)&&foodNeed(town.food)>0&&selected.length<limit)
   selected.splice(foodPlan||foodFallback?1:0,0,{kind:'food',town:town.town,shortage});
  advice.push(...selected.slice(0,limit));
 }
 return advice;
}

export function approveDistributionPlan(state,world,{townId,resourceId,originId,routeId,expected},command){
 const exact=item=>item.cargo&&item.origin.id===originId&&item.destination.id===townId&&item.id===resourceId&&
  (item.cargo.id??null)===(routeId??null)&&expected?.originId===originId&&expected.destinationId===townId&&
  expected.resourceId===resourceId&&(expected.id??null)===(routeId??null)&&
  approvalFields.every(key=>expected[key]===item.cargo[key]);
 // The focused review can include more construction needs for one material
 // than the general review, which distributes them among valid substitutes.
 // Either current view can be approved, but the complete quote must match.
 const plan=distributionPlans(state,world,{townId,resourceId,limit:6}).find(exact)??
  distributionPlans(state,world,{townId,limit:6}).find(exact);
 if(!plan)
  throw Error('This proposal has changed. Find supply options again.');
 return command(state,plan.cargo,world);
}
