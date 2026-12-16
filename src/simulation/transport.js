import {registry} from '../resources/registry.js';
import {eligibleWorkers} from './demographics.js';
import {localDepositPlan,localInventories} from './economy.js';
import {recordEconomicTransactions} from './economic-history.js';
import {settlementFood} from './food.js';
import {availableQuantity,changeInventory} from './inventory.js';
import {addQuantity,measurement,quantityTicks,quantityFromTicks,validInventoryQuantity} from './quantity.js';

export const transportActions=new Set(['configure-route','pause-route','remove-route']);
const HOURS_PER_DAY=8, PACE_M_PER_HOUR=3000, KG_PER_CARRIER=25, M3_PER_CARRIER=.12;
const noRoutes=Object.freeze([]);
const routes=state=>state.transportRoutes??noRoutes;
const assignedRouteCrews=new WeakMap();
const town=(state,id)=>state.settlements.find(t=>t.id===id);
const position=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Math.abs(p[0])<=180&&Number.isFinite(p[1])&&Math.abs(p[1])<=90;
const validId=id=>typeof id==='string'&&id.length>0;
const validPath=trail=>trail&&Array.isArray(trail.points)&&trail.points.length>=2&&trail.points.every(position)&&
 Number.isFinite(trail.distanceM)&&trail.distanceM>=0&&Number.isFinite(trail.effortM)&&trail.effortM>=trail.distanceM-1e-6;
const equals=(a,b)=>a===b||(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]));
const validLoad=(id,n)=>n>0&&validInventoryQuantity(id,n)&&!!storage(id);
const storage=id=>registry.definitions.get(id)?.components.storage??(id==='timber'?{massKg:5,volumeM3:.012}:null);
const foodValue=id=>registry.definitions.get(id)?.components.food?.hunger??0;
const travelHours=trail=>Math.max(1,Math.ceil(trail.effortM/PACE_M_PER_HOUR));
export const transportTrailDays=trail=>validPath(trail)?Math.ceil(travelHours(trail)/HOURS_PER_DAY):null;
const idleStatus=r=>r.paused?'paused':r.workers?'ready':'no-crew';

export function transportWorkers(state,townId,exceptId){
 const list=routes(state);
 if(!assignedRouteCrews.has(list)){
  const towns=new Map(),byId=new Map();
  for(const r of list){
   // Validation also inspects imported records; malformed routes do not count here.
   if(!r||!Number.isSafeInteger(r.workers)||r.workers<0)continue;
   towns.set(r.originId,(towns.get(r.originId)??0)+r.workers);
   byId.set(r.id,r);
  }
  assignedRouteCrews.set(list,{towns,byId});
 }
 const {towns,byId}=assignedRouteCrews.get(list),excluded=byId.get(exceptId);
 return (towns.get(townId)??0)-(excluded?.originId===townId?excluded.workers:0);
}

function canStaff(state, origin, id, workers){
 const assigned=Object.values(state.assignments??{}).reduce((n,a)=>n+(a.settlementId===origin.id?a.workers:0),0);
 return Number.isSafeInteger(workers)&&workers>=0&&workers+assigned+transportWorkers(state,origin.id,id)<=eligibleWorkers(origin.cohorts,state.laborPolicy);
}

export function transportCommand(state,input,world,identify,findTrail){
 const prior=routes(state).find(r=>r.id===input.id);
 if(input.id&&!prior)throw Error('Select an existing supply route.');
 if(prior&&town(state,prior.originId)?.ownerId!==state.playerId)throw Error('Select one of your supply routes.');
 const replace=(route,random=state.random)=>({...state,random,transportRoutes:prior?
  routes(state).map(r=>r===prior?route:r):[...routes(state),route]});
 if(input.type==='remove-route'){
  if(!prior)throw Error('Select a supply route.');
  if(prior.trip)throw Error('The carriers must finish their trip before removing this route.');
  return {...state,transportRoutes:routes(state).filter(r=>r!==prior)};
 }
 if(input.type==='pause-route'){
  if(!prior||typeof input.paused!=='boolean')throw Error('Select a supply route and whether to pause.');
  const updated={...prior,paused:input.paused};
  if(!prior.trip)updated.status=idleStatus(updated);
  return replace(updated);
 }
 if(input.type!=='configure-route')throw Error('Unknown supply route action.');
 const originId=input.originId??prior?.originId,destinationId=input.destinationId??prior?.destinationId;
 const resourceId=input.resourceId??prior?.resourceId,workers=input.workers??prior?.workers,targetLoad=input.targetLoad??prior?.targetLoad;
 const waypoint=input.waypoint===undefined?prior?.waypoint??null:input.waypoint;
 const origin=town(state,originId),destination=town(state,destinationId);
 if(!origin||!destination||origin===destination||origin.ownerId!==state.playerId||destination.ownerId!==state.playerId||
   origin.placementWarning||destination.placementWarning)throw Error('Choose two different settlements in your nation.');
 if(!validLoad(resourceId,targetLoad))throw Error('Choose a storable good and a valid positive load.');
 if(waypoint!==null&&!position(waypoint))throw Error('Choose a valid land waypoint.');
 if(!canStaff(state,origin,prior?.id,workers))throw Error('There are not enough unassigned eligible workers at the origin.');
 const pathChanged=!prior||prior.originId!==originId||prior.destinationId!==destinationId||!equals(prior.waypoint,waypoint);
 if(prior?.trip&&(pathChanged||prior.resourceId!==resourceId||prior.targetLoad!==targetLoad||!workers))
  throw Error('Wait for the carriers to return before changing the route or its cargo.');
 const trail=pathChanged?findTrail(world,origin.position,destination.position,{waypoint}):prior.trail;
 if(!validPath(trail))throw Error('No usable land trail between these settlements.');
 const [id,random]=prior?[prior.id,state.random]:identify(state.random);
 const route={id,originId,destinationId,resourceId,targetLoad,workers,waypoint,trail,travelHours:travelHours(trail),
  paused:prior?.paused??false,trip:prior?.trip??null,lastDelivery:!pathChanged&&prior?.resourceId===resourceId?prior.lastDelivery:null};
 route.status=route.trip?.phase??idleStatus(route);
 return replace(route,random);
}

export function transportReport(state,routeId){
 const r=typeof routeId==='object'?routeId:routes(state).find(r=>r.id===routeId);
 return r?{...r,etaDays:r.trip?.phase==='outbound'?Math.ceil(r.trip.remainingHours/HOURS_PER_DAY):null,
  oneWayDays:Math.ceil(r.travelHours/HOURS_PER_DAY),returnDays:r.trip?.phase==='returning'?Math.ceil(r.trip.remainingHours/HOURS_PER_DAY):null}:null;
}

function cargoLimit(route){
 const {resourceId,workers,targetLoad}=route;
 const {massKg,volumeM3}=storage(resourceId);
 const scale=10**measurement(resourceId).precision;
 return Math.floor(Math.min(quantityTicks(resourceId,targetLoad),
  massKg>0?workers*KG_PER_CARRIER/massKg*scale:Infinity,
  volumeM3>0?workers*M3_PER_CARRIER/volumeM3*scale:Infinity));
}

export function dispatchTransport(state,world){
 if(!routes(state).length)return state;
 let next=state;
 const updated=routes(state).map(r=>{
  if(r.trip)return r;
  if(r.paused||!r.workers)return r.status===idleStatus(r)?r:{...r,status:idleStatus(r)};
  const resource=r.resourceId,origin=town(next,r.originId);
  const candidates=localInventories(next,origin.id,world.radius);
  const scale=10**measurement(resource).precision,hunger=foodValue(resource);
  let maximum=cargoLimit(r);
  if(hunger){
   const {demand,rations,meal}=settlementFood(next,origin,world.radius);
   maximum=Math.min(maximum,Math.floor((rations-(meal?.credit??0)/1000-demand)*scale/hunger+1e-8));
  }
  let remaining=maximum;
  for(const inventory of candidates){
   if(remaining<=0)break;
   const take=Math.min(remaining,quantityTicks(resource,availableQuantity(inventory,resource)));
   if(!take)continue;
   if(next===state)next={...state,inventories:{...state.inventories}};
   next.inventories[inventory.id]=changeInventory(inventory,'withdraw',resource,quantityFromTicks(resource,take));
   remaining-=take;
  }
  const loaded=maximum-remaining;
  if(!loaded)return r.status==='no-stock'?r:{...r,status:'no-stock'};
  return {...r,status:'outbound',trip:{phase:'outbound',remainingHours:r.travelHours,cargo:quantityFromTicks(resource,loaded)}};
 });
 return updated.every((r,i)=>r===routes(state)[i])?next:{...next,transportRoutes:updated};
}

export function advanceTransport(state,world){
 if(!routes(state).length)return state;
 let next=state;
 const events=[];
 const updated=routes(state).map(r=>{
  if(!r.trip)return r;
  const {phase,cargo}=r.trip,remainingHours=Math.max(0,r.trip.remainingHours-HOURS_PER_DAY);
  if(remainingHours)return {...r,trip:{...r.trip,remainingHours}};
  if(phase==='returning')return {...r,status:idleStatus(r),trip:null};
  const resource=r.resourceId,origin=town(next,r.originId),destination=town(next,r.destinationId);
  const plan=localDepositPlan(localInventories(next,r.destinationId,world.radius),resource,quantityTicks(resource,cargo));
  if(plan.outstanding)return phase==='blocked'?r:{...r,status:'blocked',trip:{phase:'blocked',remainingHours:0,cargo}};
  if(next===state)next={...state,inventories:{...state.inventories},foodDeliveries:{...state.foodDeliveries}};
  for(const {inventory,amount} of plan.placements){
   next.inventories[inventory.id]=changeInventory(inventory,'deposit',resource,amount);
   events.push({day:state.day,operation:'transfer',reason:'distribution',resourceId:resource,amount,
    from:"cargo:"+r.id,to:inventory.id,source:{nationId:origin.ownerId,settlementId:origin.id},
    destination:{nationId:destination.ownerId,settlementId:destination.id}});
  }
  if(foodValue(resource)){
   const delivered=next.foodDeliveries[destination.id]??{};
   next.foodDeliveries[destination.id]={...delivered,[resource]:addQuantity(resource,delivered[resource]??0,cargo)};
  }
  return {...r,status:'returning',lastDelivery:{day:state.day,amount:cargo},
   trip:{phase:'returning',remainingHours:r.travelHours,cargo:0}};
 });
 if(updated.every((r,i)=>r===routes(state)[i]))return next;
 return recordEconomicTransactions({...next,transportRoutes:updated},events);
}

export function validTransport(state){
 if(!Array.isArray(state.transportRoutes))return false;
 const seen=new Set();
 return state.transportRoutes.every(r=>{
  if(!r||!validId(r.id)||seen.has(r.id))return false;
  seen.add(r.id);
  const o=town(state,r.originId),d=town(state,r.destinationId);
  if(!o||!d||o===d||o.ownerId!==state.playerId||d.ownerId!==state.playerId||
   !equals(r.trail?.points?.[0],o.position)||!equals(r.trail?.points?.at(-1),d.position)||!canStaff(state,o,r.id,r.workers)||!validLoad(r.resourceId,r.targetLoad)||
   !(r.waypoint===null||position(r.waypoint))||!validPath(r.trail)||r.travelHours!==travelHours(r.trail)||typeof r.paused!=='boolean')return false;
  if(r.lastDelivery!==null&&(!r.lastDelivery||!Number.isSafeInteger(r.lastDelivery.day)||r.lastDelivery.day<0||r.lastDelivery.day>state.day||
   !validLoad(r.resourceId,r.lastDelivery.amount)))return false;
  if(r.trip===null)return ['ready','paused','no-stock','no-crew'].includes(r.status);
  const t=r.trip;
  if(!t||!r.workers||r.status!==t.phase||!Number.isInteger(t.remainingHours)||t.remainingHours>r.travelHours)return false;
  if(t.phase==='returning')return t.cargo===0&&t.remainingHours>0;
  return validLoad(r.resourceId,t.cargo)&&t.cargo<=r.targetLoad&&
   (t.phase==='outbound'?t.remainingHours>0:t.phase==='blocked'&&t.remainingHours===0);
 });
}

