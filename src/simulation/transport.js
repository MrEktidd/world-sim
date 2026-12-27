import {supplyTrail,verifySupplyTrail} from '../world/land-trail.js';
import {corridorFor,corridorLevel,recordCorridorTraffic} from './corridors.js';
import {roadLevels} from '../definitions/exchange.js';
import {arrivingQuantity,combineAges,splitAges,validAges} from './stock-age.js';
import {spoilCargo} from './perishables.js';
import {exportQuote} from './export-reserves.js';
import {settlementFood} from './food.js';
import {foodReserveDays} from './economic-policy.js';
import {regionalAuthorityBlocker} from './development.js';
import {registry} from '../resources/registry.js';
import {cohortTotal,eligibleWorkers} from './demographics.js';
import {assignedWorkplaceWorkers,economicCommand,localDepositPlan,localInventories} from './economy.js';
import {recordEconomicTransactions} from './economic-history.js';
import {inventoryId,availableQuantity,movedParcelAges,withdrawParcel,depositParcel,splitCondition,mergeCondition,validCondition} from './inventory.js';
import {addQuantity,measurement,quantityTicks,quantityFromTicks,validInventoryQuantity} from './quantity.js';

export const distributionTrailLimits=Object.freeze({maxDistanceM:180000,maxNodes:1000,maxSamples:12000});
export const transportActions=new Set(['configure-route','pause-route','remove-route','recall-route']);
const HOURS_PER_DAY=8, PACE_M_PER_HOUR=3000, KG_PER_CARRIER=25, M3_PER_CARRIER=.12;
const noRoutes=Object.freeze([]);
const routes=state=>state.transportRoutes??noRoutes;
const priorities=['high','normal','low'];
const stockKey=(townId,resourceId)=>JSON.stringify([townId,resourceId]);
const assignedRouteCrews=new WeakMap();
const settlementsById=new WeakMap();
function town(state,id){
 const settlements=state.settlements;
 if(!settlementsById.has(settlements))settlementsById.set(settlements,new Map(settlements.map(t=>[t.id,t])));
 return settlementsById.get(settlements).get(id);
}
const position=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Math.abs(p[0])<=180&&Number.isFinite(p[1])&&Math.abs(p[1])<=90;
const validId=id=>typeof id==='string'&&id.length>0;
const validPath=trail=>trail&&Array.isArray(trail.points)&&trail.points.length>=2&&trail.points.every(position)&&
 Number.isFinite(trail.distanceM)&&trail.distanceM>=0&&Number.isFinite(trail.effortM)&&trail.effortM>=trail.distanceM-1e-6;
const equals=(a,b)=>a===b||(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]));
const validLoad=(id,n)=>n>0&&validInventoryQuantity(id,n)&&!!storage(id);
const storage=id=>registry.definitions.get(id)?.components.storage??(id==='timber'?{massKg:5,volumeM3:.012}:null);
const foodValue=id=>registry.definitions.get(id)?.components.food?.hunger??0;
const tripHours=route=>route.trip?.travelHours??route.travelHours;
const levelEffect=level=>roadLevels[level-1];
const improvedHours=(route,level)=>Math.max(1,Math.ceil(route.travelHours/(levelEffect(level)?.pace??1)));
const travelHours=trail=>Math.max(1,Math.ceil(trail.effortM/PACE_M_PER_HOUR));
export const transportTrailDays=trail=>validPath(trail)?Math.ceil(travelHours(trail)/HOURS_PER_DAY):null;
function idleStatus(route,capacity=cargoLimit(route)){
 if(route.paused)return 'paused';
 if(!route.workers)return 'no-crew';
 if(quantityTicks(route.resourceId,route.minLoad??0)>capacity)return 'minimum-over-capacity';
 return capacity>0?'ready':'no-capacity';
}

export function routeCrews(state){
 const list=routes(state);
 if(!assignedRouteCrews.has(list)){
  const byOrigin=new Map(),towns=new Map(),byId=new Map(),active=new Map(),inboundByDestination=new Map(),byDestination=new Map();
  for(const r of list){
   // Validation also inspects imported records; malformed routes do not count here.
   if(!r||!Number.isSafeInteger(r.workers)||r.workers<0)continue;
   towns.set(r.originId,(towns.get(r.originId)??0)+r.workers);
   byId.set(r.id,r);
   if(!byOrigin.has(r.originId))byOrigin.set(r.originId,[]);
   byOrigin.get(r.originId).push(r);
   if(!byDestination.has(r.destinationId))byDestination.set(r.destinationId,[]);
   byDestination.get(r.destinationId).push(r);
   if(r.trip)active.set(r.originId,(active.get(r.originId)??0)+r.workers);
   if(r.trip?.cargo>0&&(r.trip.phase==='outbound'||r.trip.phase==='blocked')){
    if(!inboundByDestination.has(r.destinationId))inboundByDestination.set(r.destinationId,[]);
    inboundByDestination.get(r.destinationId).push(r);
   }
  }
  assignedRouteCrews.set(list,{towns,byId,active,byOrigin,inboundByDestination,byDestination});
 }
 return assignedRouteCrews.get(list);
}

export function transportWorkers(state,townId,exceptId){
 const {towns,byId}=routeCrews(state),excluded=byId.get(exceptId);
 return (towns.get(townId)??0)-(excluded?.originId===townId?excluded.workers:0);
}

export function activeTransportWorkers(state,townId){
 return routeCrews(state).active.get(townId)??0;
}

// An in-flight carrier can finish a trip after aging out of the local
// workforce. The exception is only for committed carriers, not new jobs.
export function transportStaffingValid(state,town,workplaces){
 const active=activeTransportWorkers(state,town.id);
 return active<=cohortTotal(town.cohorts)&&
  workplaces+transportWorkers(state,town.id)<=Math.max(active,eligibleWorkers(town.cohorts,state.laborPolicy));
}

function canStaff(state,origin,prior,workers){
 if(!Number.isSafeInteger(workers)||workers<0)return false;
 if(prior?.originId===origin.id&&workers<=prior.workers)return true;
 return workers+assignedWorkplaceWorkers(state,origin.id)+transportWorkers(state,origin.id,prior?.id)<=
  eligibleWorkers(origin.cohorts,state.laborPolicy);
}

export function resizeTransportCrew(route,workers){
 const next={...route,workers};
 if(route.trip&&workers){
  const ticks=Math.min(quantityTicks(route.resourceId,route.trip.cargo),capacityTicks(route.resourceId,workers,route.trip.roadLevel,Math.min(workers,route.trip.packed??0)));
  if(ticks||route.trip.phase==='returning'){
   const cargo=quantityFromTicks(route.resourceId,ticks);
   const {condition,...trip}=route.trip;
   const kept=condition?splitCondition(route.resourceId,condition,cargo,trip.cargo).taken:undefined;
   next.trip={...trip,cargo,...(kept?{condition:kept}:{}),ages:splitAges(trip.ages,route.resourceId,cargo).taken};
   return next;
  }
  // No survivors can carry even one inventory unit. Discard the load,
  // but let survivors finish the return leg if they're not already home.
  if(route.trip.phase==='recall-blocked')return {...next,paused:true,status:'paused',trip:null};
  const remainingHours=route.trip.phase==='outbound'?Math.max(1,tripHours(route)-route.trip.remainingHours):
   ['recalling','recall-blocked'].includes(route.trip.phase)?Math.max(1,route.trip.remainingHours):route.travelHours;
  next.paused=true;
  next.status='returning';
  next.trip={phase:'returning',remainingHours,cargo:0};
  return next;
 }
 if(route.trip){next.paused=true;next.trip=null;}
 next.status=idleStatus(next);
 delete next.waitingQuantity;
 return next;
}

export const frameRequester=id=>({type:'project',id:'haul-frames:'+id});
const frameReservation=(state,route)=>state.inventories[inventoryId(route.originId)]?.reservations[route.frameHold];
const frames=(state,route)=>Math.min(route.workers,frameReservation(state,route)?.amount??0);
export function equipRouteFrames(state,{id,equipped},world){
 const route=routeCrews(state).byId.get(id),origin=town(state,route?.originId);
 if(!origin||origin.ownerId!==state.playerId||route.trip||typeof equipped!=='boolean')
  throw Error('Choose a route with its crew at home.');
 const inventoryIdValue=inventoryId(origin.id),requester=frameRequester(id);
 let next=state,frameHold;
 if(route.frameHold)next=economicCommand(next,{type:'release-reservation',reservationId:route.frameHold,
  requester,inventoryId:inventoryIdValue},world);
 if(equipped){
  if(!state.nations.find(n=>n.id===origin.ownerId)?.knowledge.includes('pack-trains'))throw Error('Research Pack trains first.');
  const amount=Math.min(route.workers,availableQuantity(next.inventories[inventoryIdValue],'pack-frame'));
  if(!amount)throw Error('Produce pack frames and keep them in the origin settlement’s store.');
  frameHold='reservation:'+next.nextReservationId;
  next=economicCommand(next,{type:'reserve-goods',inventoryId:inventoryIdValue,requester,
   resourceId:'pack-frame',amount,purpose:'Supply route pack frames'},world);
 }
 const {frameHold:previous,...rest}=route;
 const updated=frameHold?{...rest,frameHold}:rest;
 return {...next,transportRoutes:routes(next).map(row=>row.id===id?updated:row)};
}

// Preview, approval and route creation use a common physical trail. Existing
// trips and corridors are not silently reshaped; multiple goods moving along
// the same connection should continue to share the same actual road.
const corridorTrailCache=new WeakMap();
export function supplyRouteTrail(state,world,origin,destination,options={},findTrail=supplyTrail){
 const waypoint=options.waypoint??null,limit=options.maxDistanceM??Infinity;
 const sameConnection=row=>row.originId===origin.id&&row.destinationId===destination.id||
  row.originId===destination.id&&row.destinationId===origin.id;
 const index=routeCrews(state).byOrigin;
 const compatible=[...(index.get(origin.id)??[]),...(index.get(destination.id)??[])].filter(row=>sameConnection(row)&&equals(row.waypoint??null,waypoint)&&
  validPath(row.trail)&&row.trail.distanceM<=limit);
 const savedTrail=saved=>saved.originId===origin.id?saved.trail:{...saved.trail,points:saved.trail.points.toReversed()};
 const paid=compatible.find(route=>corridorFor(state,route));
 if(paid)return savedTrail(paid);
 // An old corridor can outlive all its cargo routes. Preserve the road
 // instead of losing the invested level when a new commodity uses it.
 if(waypoint===null){
  const pair=[origin.id,destination.id].sort(),row=state.corridors?.[JSON.stringify(pair)];
  if(row?.path)try{
   const reverse=origin.id!==row.from;
   let prior=corridorTrailCache.get(row);
   if(prior?.cells!==world.cells||prior?.surface!==world.cells.placementSurface||prior?.hydrology!==world.cells.hydrology||prior?.radius!==world.radius){
    const trail=verifySupplyTrail(world,JSON.parse(row.path),options);
    if(trail){prior={cells:world.cells,surface:world.cells.placementSurface,hydrology:world.cells.hydrology,radius:world.radius,trail};corridorTrailCache.set(row,prior);}
    else prior=null;
   }
   const retained=prior?.trail;
   if(retained&&retained.distanceM<=limit){
    const points=reverse?retained.points.toReversed():retained.points;
    if(equals(points[0],origin.position)&&equals(points.at(-1),destination.position))
     return reverse?{...retained,points}:retained;
   }
  }catch{/* An invalid or inaccessible old trail is not authoritative for a new trip. */}
 }
 if(compatible.length)return savedTrail(compatible[0]);
 return findTrail(world,origin.position,destination.position,options);
}

export function transportCommand(state,input,world,identify,findTrail){
 const prior=routes(state).find(r=>r.id===input.id);
 if(input.id&&!prior)throw Error('Select an existing supply route.');
 if(prior&&town(state,prior.originId)?.ownerId!==state.playerId)throw Error('Select one of your supply routes.');
 const replace=(route,random=state.random)=>({...state,random,transportRoutes:prior?
  routes(state).map(r=>r===prior?route:r):[...routes(state),route]});
 if(input.type==='remove-route'){
  if(!prior)throw Error('Select a supply route.');
  if(prior.frameHold)throw Error('Release the route’s pack frames first.');
  if(prior.trip)throw Error('The carriers must finish their trip before removing this route.');
  return {...state,transportRoutes:routes(state).filter(r=>r!==prior)};
 }
 if(input.type==='recall-route'){
  if(!prior?.trip||!['outbound','blocked'].includes(prior.trip.phase))
   throw Error('Only cargo on the way to its destination can be recalled.');
  const remainingHours=tripHours(prior)-prior.trip.remainingHours;
  return replace({...prior,paused:true,status:'recalling',
   trip:{...prior.trip,phase:'recalling',remainingHours}});
 }
 if(input.type==='pause-route'){
  if(!prior||typeof input.paused!=='boolean')throw Error('Select a supply route and whether to pause.');
  if(!input.paused&&['recalling','recall-blocked'].includes(prior.trip?.phase))
   throw Error('Wait for the recalled cargo to unload before resuming.');
  const updated={...prior,paused:input.paused};
  if(!prior.trip){updated.status=idleStatus(updated);delete updated.waitingQuantity;}
  return replace(updated);
 }
 if(input.type!=='configure-route')throw Error('Unknown supply route action.');
 const originId=input.originId??prior?.originId,destinationId=input.destinationId??prior?.destinationId;
 const resourceId=input.resourceId??prior?.resourceId,workers=input.workers??prior?.workers,targetLoad=input.targetLoad??prior?.targetLoad;
 const sameGood=resourceId===prior?.resourceId;
 const stockTarget=input.stockTarget===undefined?(sameGood?prior.stockTarget??null:null):input.stockTarget;
 const minLoad=input.minLoad??(sameGood?prior.minLoad??0:0);
 const originReserve=input.originReserve??(sameGood?prior.originReserve??0:0);
 const priority=input.priority??prior?.priority??'normal';
 const waypoint=input.waypoint===undefined?prior?.waypoint??null:input.waypoint;
 const origin=town(state,originId),destination=town(state,destinationId);
 if(!origin||!destination||origin===destination||origin.ownerId!==state.playerId||destination.ownerId!==state.playerId||
   origin.placementWarning||destination.placementWarning)throw Error('Choose two different settlements in your nation.');
 if(!validLoad(resourceId,targetLoad))throw Error('Choose a storable good and a valid positive load.');
 if(stockTarget!==null&&!validLoad(resourceId,stockTarget))throw Error('Enter a positive destination stock target or leave it blank.');
 if(!validInventoryQuantity(resourceId,minLoad)||minLoad>targetLoad)
  throw Error('Minimum departure load must be between zero and the maximum load.');
 if(stockTarget!==null&&minLoad>stockTarget)throw Error('Minimum departure load must not exceed the destination stock target.');
 if(!validInventoryQuantity(resourceId,originReserve))throw Error('Enter a valid nonnegative origin reserve.');
 if(!priorities.includes(priority))throw Error('Choose a shipment priority.');
 if(waypoint!==null&&!position(waypoint))throw Error('Choose a valid land waypoint.');
 if(!canStaff(state,origin,prior,workers))throw Error('There are not enough unassigned eligible workers at the origin.');
 if(prior?.frameHold&&originId!==prior.originId)throw Error('Release pack frames before moving the origin.');
 const pathChanged=!prior||prior.originId!==originId||prior.destinationId!==destinationId||!equals(prior.waypoint,waypoint);
 if(prior?.trip&&workers!==prior.workers)
  throw Error('Carriers stay assigned until they return and unload.');
 if(prior?.trip&&(pathChanged||prior.resourceId!==resourceId||prior.targetLoad!==targetLoad))
  throw Error('Wait for the carriers to return before changing the route or its cargo.');
 const surveyOptions=input.surveyMode==='distribution'?{...distributionTrailLimits,waypoint}:{waypoint};
 const trail=pathChanged?supplyRouteTrail(state,world,origin,destination,surveyOptions,findTrail):prior.trail;
 if(!validPath(trail))throw Error('No usable land trail between these settlements.');
 if(input.surveyMode==='distribution'&&input.surveyDays!==transportTrailDays(trail))throw Error('This supply journey has changed. Review the proposal again.');
 const [id,random]=prior?[prior.id,state.random]:identify(state.random);
 const route={...(prior?.frameHold?{frameHold:prior.frameHold}:{}),...(prior?.retention?{retention:prior.retention}:{}),id,originId,destinationId,resourceId,targetLoad,minLoad,stockTarget,originReserve,priority,workers,waypoint,trail,travelHours:travelHours(trail),
  paused:prior?.paused??false,lastDispatchDay:prior?.lastDispatchDay??null,trip:prior?.trip??null,lastDelivery:!pathChanged&&prior?.resourceId===resourceId?prior.lastDelivery:null};
 route.status=route.trip?.phase??idleStatus(route);
 return replace(route,random);
}

const outboundEtaDays=route=>route.trip?.phase==='outbound'?Math.ceil(route.trip.remainingHours/HOURS_PER_DAY):null;

// Loaded cargo only. A blocked load has physically arrived at the town but
// does not count as stock, and neither a planned nor a recalled load is inbound.
export function inboundTransport(state,townId,resourceId){
 let inTransit=0,blocked=0,nextArrivalDays=null,next=null,unload=null;
 for(const route of routeCrews(state).inboundByDestination.get(townId)??[]){
  if(route.resourceId!==resourceId)continue;
  if(route.trip.phase==='blocked'){
   blocked=addQuantity(resourceId,blocked,route.trip.cargo);
   unload??=route;
  }else{
   inTransit=addQuantity(resourceId,inTransit,route.trip.cargo);
   const days=outboundEtaDays(route);
   if(nextArrivalDays===null||days<nextArrivalDays){
    nextArrivalDays=days;
    next=route;
   }
  }
 }
 const action=unload??next;
 return {inTransit,blocked,nextArrivalDays,
  route:action?{routeId:action.id,originTownId:action.originId,phase:action.trip.phase}:null};
}

export function transportReport(state,routeId){
 const r=typeof routeId==='object'?routeId:routes(state).find(r=>r.id===routeId);
 const level=r?corridorLevel(state,r):0;
 return r?{...r,roadLevel:level,frames:frames(state,r),travelHours:r.trip?tripHours(r):improvedHours(r,level),capacity:quantityFromTicks(r.resourceId,capacityTicks(r.resourceId,r.workers,level,frames(state,r))),etaDays:outboundEtaDays(r),
  recallDays:r.trip?.phase==='recalling'?Math.max(1,Math.ceil(r.trip.remainingHours/HOURS_PER_DAY)):null,
  oneWayDays:Math.ceil((r.trip?tripHours(r):improvedHours(r,level))/HOURS_PER_DAY),returnDays:r.trip?.phase==='returning'?Math.ceil(r.trip.remainingHours/HOURS_PER_DAY):null}:null;
}

function capacityTicks(resourceId,workers,level,packed=0){
 const dimensions=storage(resourceId);
 if(!dimensions||!Number.isSafeInteger(workers)||workers<=0||!validInventoryQuantity(resourceId,0))return 0;
 const {massKg,volumeM3}=dimensions;
 const scale=10**measurement(resourceId).precision*(levelEffect(level)?.capacity??1);
 return Math.floor(Math.min(Number.MAX_SAFE_INTEGER,
  massKg>0?(workers*KG_PER_CARRIER+packed*8)/massKg*scale:Infinity,
  volumeM3>0?(workers*M3_PER_CARRIER+packed*.035)/volumeM3*scale:Infinity));
}

export function transportCapacity(resourceId,workers){
 const ticks=capacityTicks(resourceId,workers);
 return ticks?ticks/10**measurement(resourceId).precision:0;
}

function cargoLimit({resourceId,workers,targetLoad},level,packed){
 return Math.min(quantityTicks(resourceId,targetLoad),capacityTicks(resourceId,workers,level,packed));
}

// Max-min share of one origin's available item. Fill smaller requests first,
// then share any indivisible remainder with the routes that waited longest.
function shareCargo(group,stock){
 const total=group.reduce((sum,entry)=>sum+entry.capacity,0);
 if(stock>=total)return new Map(group.map(({route,capacity})=>[route.id,capacity]));
 let low=0,high=Math.min(stock,group.reduce((max,entry)=>Math.max(max,entry.capacity),0));
 while(low<high){
  const middle=low+Math.ceil((high-low)/2);
  const sum=group.reduce((n,entry)=>n+Math.min(entry.capacity,middle),0);
  if(sum<=stock)low=middle;
  else high=middle-1;
 }
 const result=new Map(group.map(({route,capacity})=>[route.id,Math.min(capacity,low)]));
 let leftovers=stock-[...result.values()].reduce((sum,amount)=>sum+amount,0);
 const waiting=[...group].sort((a,b)=>
  (a.route.lastDispatchDay??-1)-(b.route.lastDispatchDay??-1)||
  (a.route.id<b.route.id?-1:a.route.id>b.route.id?1:0));
 for(const {route,capacity} of waiting){
  if(!leftovers)break;
  const allocated=result.get(route.id);
  if(allocated<capacity){result.set(route.id,allocated+1);leftovers--;}
 }
 return result;
}

export function dispatchTransport(state,world,protectedStock){
 if(!routes(state).length)return state;
 let next=state;
 const groups=new Map(),changes=new Map(),incoming=new Map(),shelf=new Map(),traffic=[];
 const reserves=new Map();
 const foodProgram=state.regionalPrograms?.food;
 const foodIncoming=foodProgram?new Map(foodProgram.scope.map(({townId})=>[townId,0])):null;
 let programStatus;
 const inboundKey=route=>stockKey(route.destinationId,route.resourceId);
 const stocked=(townId,id,candidates)=>{
  const key=stockKey(townId,id);
  if(!shelf.has(key))shelf.set(key,(candidates??localInventories(next,townId,world.radius))
   .reduce((n,i)=>n+quantityTicks(id,availableQuantity(i,id)),0));
  return shelf.get(key);
 };
 const addIncoming=(route,ticks)=>{
  const key=inboundKey(route);
  incoming.set(key,(incoming.get(key)??0)+ticks);
  if(foodIncoming?.has(route.destinationId)&&route.trip?.phase==='outbound'&&foodValue(route.resourceId)){
   const {cargo,ages}=route.trip;
   const arrives=arrivingQuantity(route.resourceId,cargo,ages,state.day+outboundEtaDays(route));
   const rations=arrives*foodValue(route.resourceId);
   foodIncoming.set(route.destinationId,(foodIncoming.get(route.destinationId)??0)+rations);
  }
 };
 for(const route of routes(state)){
  // This is a floor for the origin and good, not an amount earmarked for one
  // carrier. Respect the highest enabled reserve even between departures.
  if(!route.paused&&route.originReserve>0){
   const key=stockKey(route.originId,route.resourceId);
   reserves.set(key,Math.max(reserves.get(key)??0,quantityTicks(route.resourceId,route.originReserve)));
  }
  if(['outbound','blocked'].includes(route.trip?.phase))
   addIncoming(route,quantityTicks(route.resourceId,route.trip.cargo));
 }
 const room=route=>{
  if(route.regionalProgram==='food'){
   const destination=town(next,route.destinationId),id=route.resourceId;
   const {demand,rations}=settlementFood(next,destination,world.radius);
   const missing=demand*Math.max(foodProgram.target,foodReserveDays(destination))-rations-(foodIncoming.get(destination.id)??0);
   return Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Math.ceil(missing/foodValue(id)*10**measurement(id).precision-1e-8)));
  }
  if(route.stockTarget==null)return Infinity;
  const id=route.resourceId;
  const actual=stocked(route.destinationId,id);
  return Math.max(0,quantityTicks(id,route.stockTarget)-actual-(incoming.get(inboundKey(route))??0));
 };
 const status=(route,value,waitingQuantity)=>{
  if(route.status===value&&route.waitingQuantity===waitingQuantity)return;
  const updated={...route,status:value};
  if(waitingQuantity===undefined)delete updated.waitingQuantity;
  else updated.waitingQuantity=waitingQuantity;
  changes.set(route.id,updated);
 };
 for(const route of routes(state)){
  if(route.trip)continue;
  const capacity=cargoLimit(route,corridorLevel(state,route),frames(state,route)),readiness=idleStatus(route,capacity);
  if(readiness!=='ready'){status(route,readiness);continue;}
  if(route.regionalProgram==='food'){
   programStatus??=foodProgram.paused?'program-paused':regionalAuthorityBlocker(state,'food',foodProgram.ownerId)?'program-authority':'ready';
   if(programStatus!=='ready'){status(route,programStatus);continue;}
  }
  const key=stockKey(route.originId,route.resourceId);
  const priority=priorities.indexOf(route.priority??'normal');
  const groupKey=priority+':'+key+(route.regionalProgram?':'+route.regionalProgram:'');
  if(!groups.has(groupKey))groups.set(groupKey,{key,priority,group:[]});
  groups.get(groupKey).group.push({route,capacity});
 }
 // Distinct foods can draw on the same calorie reserve. Process item groups
 // in longest-waiting order and recalculate that reserve from remaining stock.
 const ready=[...groups.values()].map(entry=>({...entry,oldest:entry.group.reduce((oldest,{route})=>Math.min(oldest,route.lastDispatchDay??-1),Infinity)}));
 ready.sort((a,b)=>a.priority-b.priority||a.oldest-b.oldest||(a.key<b.key?-1:a.key>b.key?1:0));
 for(const {key,group} of ready){
  const {originId,resourceId:resource}=group[0].route;
  const origin=town(next,originId);
  const candidates=localInventories(next,originId,world.radius);
  const quote=exportQuote(next,origin,world.radius,resource,id=>stocked(originId,id,candidates),protectedStock?.get(originId),reserves.get(key),0,
   group[0].route.regionalProgram==='food'?foodProgram.target:0);
  let stock=quote.ticks;
  const unavailable=quote.reason;
  let index=0;
  const waiting=(a,b)=>(a.route.lastDispatchDay??-1)-(b.route.lastDispatchDay??-1)||
   (a.route.id<b.route.id?-1:a.route.id>b.route.id?1:0);
  let pending=group.map(entry=>({...entry,min:quantityTicks(resource,entry.route.minLoad??0)})).sort(waiting);
  while(pending.length){
   let candidatesForShare=[];
   for(const entry of pending){
    const {route,min}=entry,need=room(route);
    if(!need){status(route,'target-met');continue;}
    const space=route.regionalProgram==='food'?
     localDepositPlan(localInventories(next,route.destinationId,world.radius),resource,Math.min(need,entry.capacity)).accepted:Infinity;
    const capacity=Math.min(need,entry.capacity,space===Infinity?Infinity:quantityTicks(resource,space));
    if(!capacity){status(route,'program-storage');continue;}
    if(need<min){status(route,'target-below-minimum',quantityFromTicks(resource,need));continue;}
    if(!stock){status(route,unavailable);continue;}
    if(Math.min(capacity,stock)<min){status(route,'below-minimum',quantityFromTicks(resource,stock));continue;}
    candidatesForShare.push({...entry,capacity});
   }
   if(!candidatesForShare.length)break;
   // Preserve the existing max-min split when every minimum is satisfied.
   // Otherwise give floors to the longest-waiting feasible routes, and
   // redistribute all remaining stock rather than strand undersized shares.
   let shares=shareCargo(candidatesForShare,stock);
   if(candidatesForShare.some(entry=>shares.get(entry.route.id)<entry.min)){
    let leftover=stock;
    const chosen=candidatesForShare.filter(({min})=>{
     if(min>leftover)return false;
     leftover-=min;return true;
    });
    shares=shareCargo(chosen.map(entry=>({...entry,capacity:entry.capacity-entry.min})),leftover);
    for(const {route,min} of chosen)shares.set(route.id,shares.get(route.id)+min);
   }
   // With no competing destination targets, commit the whole fair batch.
   // Otherwise re-evaluate shared destination room as each shipment leaves.
   const destinations=new Set(),capped=new Set();
   for(const {route} of candidatesForShare)if(route.stockTarget!=null)capped.add(route.destinationId);
   const contested=candidatesForShare.some(({route})=>{
    const id=route.destinationId;
    if(!capped.has(id))return false;
    if(destinations.has(id))return true;
    destinations.add(id);
    return false;
   });
   const selected=candidatesForShare.filter(({route})=>(shares.get(route.id)??0)>0);
   if(!selected.length){for(const {route} of candidatesForShare)status(route,'below-minimum');break;}
   const batch=contested?selected.slice(0,1):selected;
   const dispatched=new Set(batch.map(({route})=>route.id));
   pending=contested?candidatesForShare.filter(({route})=>!dispatched.has(route.id)):[];
   if(!contested)for(const {route,min} of candidatesForShare){
    if(!dispatched.has(route.id))status(route,min?'below-minimum':'no-stock');
   }
   for(const {route} of batch){
    const load=shares.get(route.id);
    stock-=load;
    shelf.set(key,shelf.get(key)-load);
    if(next===state)next={...state,inventories:{...state.inventories}};
    let remaining=load,condition,ages;
    while(remaining&&index<candidates.length){
     const inventory=next.inventories[candidates[index].id];
     const available=quantityTicks(resource,availableQuantity(inventory,resource));
     const take=Math.min(remaining,available);
     if(take){
      const amount=quantityFromTicks(resource,take),parcel=withdrawParcel(inventory,resource,amount);
      next.inventories[inventory.id]=parcel.inventory;
      if(parcel.condition)condition=mergeCondition(condition,parcel.condition);
      ages=combineAges(ages,movedParcelAges(state,resource,amount,parcel.ages,inventory));
     }
     remaining-=take;
     if(take===available)index++;
    }
    const level=corridorLevel(state,route),hours=improvedHours(route,level);
    traffic.push(route);
    const departing={...route,status:'outbound',lastDispatchDay:state.day,
     trip:{phase:'outbound',remainingHours:hours,...(level?{roadLevel:level,travelHours:hours}:{}),...(frames(state,route)?{packed:frames(state,route)}:{}),cargo:quantityFromTicks(resource,load),...(condition?{condition}:{}),...(ages?{ages}:{})}};
    addIncoming(departing,load);
    delete departing.waitingQuantity;
    changes.set(route.id,departing);
   }
  }
 }
 return changes.size?recordCorridorTraffic({...next,transportRoutes:routes(state).map(route=>changes.get(route.id)??route)},traffic):next;
}

export function advanceTransport(state,world){
 if(!routes(state).length)return state;
 let next=state;
 const events=[];
 const updated=routes(state).map(current=>{
  let r=current;
  if(!r.trip)return r;
  if(r.trip.ages){
   const {lost,ages}=spoilCargo(r.resourceId,r.trip.ages,state.day);
   if(lost){
    const cargo=addQuantity(r.resourceId,r.trip.cargo,-lost),origin=town(state,r.originId);
    events.push({day:state.day,operation:'withdraw',reason:'loss',resourceId:r.resourceId,amount:lost,
     from:'cargo:'+r.id,source:{nationId:origin.ownerId,settlementId:origin.id}});
    if(!cargo)return {...r,status:'returning',trip:{phase:'returning',remainingHours:Math.max(1,r.travelHours),cargo:0}};
    r={...r,trip:{...r.trip,cargo,ages}};
   }
  }
  const {phase,cargo,condition}=r.trip,remainingHours=Math.max(0,r.trip.remainingHours-HOURS_PER_DAY);
  if(remainingHours)return {...r,trip:{...r.trip,remainingHours}};
  if(phase==='returning')return {...r,status:idleStatus(r),trip:null};
  const resource=r.resourceId,origin=town(next,r.originId),destination=town(next,r.destinationId);
  const recalling=phase==='recalling'||phase==='recall-blocked';
  const plan=localDepositPlan(localInventories(next,recalling?r.originId:r.destinationId,world.radius),resource,quantityTicks(resource,cargo));
  const blocked=recalling?'recall-blocked':'blocked';
  if(plan.outstanding)return phase===blocked?r:{...r,status:blocked,trip:{...r.trip,phase:blocked,remainingHours:0}};
  if(next===state)next={...state,inventories:{...state.inventories},foodDeliveries:{...state.foodDeliveries}};
  let remainingCondition=condition,ages=r.trip.ages,left=cargo;
  for(const {inventory,amount} of plan.placements){
   let taken;
   if(remainingCondition){
    const parcel=splitCondition(resource,remainingCondition,amount,left);
    taken=parcel.taken;
    remainingCondition=parcel.remaining;
    left-=amount; // Condition-tracked goods are whole pieces.
   }
   const age=splitAges(ages,resource,amount);ages=age.left;
   next.inventories[inventory.id]=depositParcel(inventory,resource,amount,taken,movedParcelAges(state,resource,amount,age.taken,null,inventory));
   if(!recalling)events.push({day:state.day,operation:'transfer',reason:'distribution',resourceId:resource,amount,
    from:"cargo:"+r.id,to:inventory.id,source:{nationId:origin.ownerId,settlementId:origin.id},
    destination:{nationId:destination.ownerId,settlementId:destination.id}});
  }
  if(recalling)return {...r,paused:true,status:'paused',trip:null};
  if(foodValue(resource)){
   const delivered=next.foodDeliveries[destination.id]??{};
   next.foodDeliveries[destination.id]={...delivered,[resource]:addQuantity(resource,delivered[resource]??0,cargo)};
  }
  return {...r,status:'returning',lastDelivery:{day:state.day,amount:cargo},
   trip:{phase:'returning',remainingHours:tripHours(r),...(r.trip.roadLevel?{roadLevel:r.trip.roadLevel,travelHours:tripHours(r)}:{}),cargo:0}};
 });
 if(updated.every((r,i)=>r===routes(state)[i]))return next;
 return recordEconomicTransactions({...next,transportRoutes:updated},events);
}

export function validTransport(state){
 if(!Array.isArray(state.transportRoutes))return false;
 const seen=new Set(), origins=new Set();
 const valid=state.transportRoutes.every(r=>{
  if(!r||!validId(r.id)||seen.has(r.id))return false;
  seen.add(r.id);
  const o=town(state,r.originId),d=town(state,r.destinationId);
  if(o)origins.add(o);
  if(!o||!d||o===d||o.ownerId!==d.ownerId||
   !equals(r.trail?.points?.[0],o.position)||!equals(r.trail?.points?.at(-1),d.position)||!Number.isSafeInteger(r.workers)||r.workers<0||!validLoad(r.resourceId,r.targetLoad)||
   !(r.waypoint===null||position(r.waypoint))||!validPath(r.trail)||r.travelHours!==travelHours(r.trail)||typeof r.paused!=='boolean')return false;
  if(r.frameHold!==undefined){
   const hold=frameReservation(state,r);
   if(hold?.resourceId!=='pack-frame'||hold.requester.type!=='project'||hold.requester.id!==frameRequester(r.id).id)return false;
  }
  if((r.stockTarget!=null&&!validLoad(r.resourceId,r.stockTarget))||
    !validInventoryQuantity(r.resourceId,r.originReserve??0)||!priorities.includes(r.priority??'normal')||
    (r.waitingQuantity!==undefined&&(!['target-below-minimum','below-minimum'].includes(r.status)||
     !validLoad(r.resourceId,r.waitingQuantity)||r.waitingQuantity>=(r.minLoad??0)))||
    !validInventoryQuantity(r.resourceId,r.minLoad??0)||(r.minLoad??0)>r.targetLoad||
    (r.stockTarget!=null&&(r.minLoad??0)>r.stockTarget))return false;
  if(r.lastDelivery!==null&&(!r.lastDelivery||!Number.isSafeInteger(r.lastDelivery.day)||r.lastDelivery.day<0||r.lastDelivery.day>state.day||
   !validLoad(r.resourceId,r.lastDelivery.amount)))return false;
  if(r.lastDispatchDay!=null&&(!Number.isSafeInteger(r.lastDispatchDay)||r.lastDispatchDay<0||r.lastDispatchDay>state.day))return false;
  if(r.trip===null)return ['ready','paused','no-stock','no-crew','no-capacity','minimum-over-capacity','construction-reserve','seed-reserve','origin-reserve','food-reserve','target-met','target-below-minimum','below-minimum','program-paused','program-authority','program-storage'].includes(r.status);
  const t=r.trip;
  if(!t||!r.workers||r.status!==t.phase||!Number.isInteger(t.remainingHours)||t.remainingHours>tripHours(r)||
   (t.roadLevel!==undefined?(!Number.isInteger(t.roadLevel)||!levelEffect(t.roadLevel)||t.travelHours!==improvedHours(r,t.roadLevel)):t.travelHours!==undefined))return false;
  if(t.phase==='returning')return t.cargo===0&&t.remainingHours>0&&t.condition===undefined;
  if(!validAges(r.resourceId,t.ages,t.cargo,state.day)||
   t.packed!==undefined&&(!Number.isInteger(t.packed)||t.packed<1||!r.frameHold))return false;
  if(t.condition!==undefined&&!validCondition(r.resourceId,t.condition,t.cargo))return false;
  if(t.phase==='recalling'||t.phase==='recall-blocked')return r.paused&&validLoad(r.resourceId,t.cargo)&&
   t.cargo<=r.targetLoad&&(t.phase==='recall-blocked'?t.remainingHours===0:t.remainingHours>=0);
  return validLoad(r.resourceId,t.cargo)&&t.cargo<=r.targetLoad&&
   (t.phase==='outbound'?t.remainingHours>0:t.phase==='blocked'&&t.remainingHours===0);
 });
 return valid&&[...origins].every(origin=>transportStaffingValid(state,origin,assignedWorkplaceWorkers(state,origin.id)));
}

