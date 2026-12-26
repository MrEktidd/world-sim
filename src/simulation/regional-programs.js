import {regionalLimits,regionalPrograms} from '../definitions/regional-programs.js';
import {developmentStage} from '../definitions/development.js';
import {staffedInstitution} from './development.js';
import {distributionPlans} from './distribution-plans.js';
import {assessNation} from './economic-assessment.js';
import {economicIndex} from './economy.js';
import {exportQuote} from './export-reserves.js';
import {foodRations} from './food-outlook.js';
import {availableQuantity} from './inventory.js';
import {protectedConstructionStock} from './production.js';
import {quantityFromTicks,quantityTicks} from './quantity.js';
import {routeCrews} from './transport.js';

const integer=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const definition=id=>Object.hasOwn(regionalPrograms,id)?regionalPrograms[id]:null;

export function regionalAuthorityBlocker(state,id,ownerId=state.playerId){
 const rule=definition(id),nation=state.nations.find(nation=>nation.id===ownerId);
 if(!rule||developmentStage(nation)!=='commonwealth'||!nation.knowledge.includes('charters'))
  return 'Earn Commonwealth recognition and research Town charters.';
 if(!staffedInstitution(state,rule.institution,ownerId))return 'Staff a Public Works Office.';
 return null;
}

function validScope(state,scope,ownerId){
 if(!Array.isArray(scope)||!integer(scope.length,2,regionalLimits.towns))return false;
 const {holders}=economicIndex(state),seen=new Set();
 return scope.every(town=>{
  if(!record(town)||typeof town.townId!=='string'||seen.has(town.townId)||
    !integer(town.carriers,0,regionalLimits.carriers)||!integer(town.keepFree,0,regionalLimits.keepFree))return false;
  seen.add(town.townId);
  const holder=holders.get(town.townId);
  return holder?.definitionId==='settlement'&&holder.ownerId===ownerId;
 });
}

function validTarget(id,target){
 const rule=definition(id);
 return rule&&integer(target,rule.minimumDays,rule.maximumDays);
}

export function regionalFoodPlan(state,world,{target,scope}){
 const id='food',blocker=regionalAuthorityBlocker(state,id);
 if(blocker)return {blocker,rows:[],shipments:[]};
 if(state.regionalPrograms?.[id])return {blocker:'Revoke the current program before authorizing a replacement.',rows:[],shipments:[]};
 if(!validTarget(id,target)||!validScope(state,scope,state.playerId))
  return {blocker:'Choose 2–12 owned settlements and valid reserve and workforce limits.',rows:[],shipments:[]};

 const normalized=scope.map(({townId,carriers,keepFree})=>({townId,carriers,keepFree})).sort((a,b)=>a.townId.localeCompare(b.townId));
 const report=assessNation(state,world);
 const caps=new Map(normalized.map(row=>[row.townId,row]));
 const claims=protectedConstructionStock(state,world.radius,new Set(caps.keys()));
 const committed=new Map(),rationsCommitted=new Map(),workersCommitted=new Map(),shipments=[];
 const key=(townId,good)=>JSON.stringify([townId,good]);
 const exportable=(origin,row)=>{
  const town=origin.town,nutrition=foodRations(row.id,1);
  const stocked=good=>origin.network.reduce((total,inventory)=>total+quantityTicks(good,availableQuantity(inventory,good)),0);
  const quote=exportQuote(state,town,world.radius,row.id,stocked,claims.get(town.id),quantityTicks(row.id,row.routeReserve),0,target);
  const material=quantityFromTicks(row.id,quote.ticks)-(committed.get(key(town.id,row.id))??0);
  const food=(origin.food.rations-origin.food.demand*Math.max(target,origin.food.targetDays)-(rationsCommitted.get(town.id)??0))/nutrition;
  return Math.min(material,food);
 };
 const workerLimit=origin=>{
  const policy=caps.get(origin.town.id);
  return policy&&!origin.town.placementWarning&&origin.workforce.population?
   Math.max(0,Math.min(policy.carriers,origin.workforce.unassigned-policy.keepFree)-(workersCommitted.get(origin.town.id)??0)):0;
 };
 const rows=normalized.map(({townId,carriers,keepFree})=>{
  const {town,food,workforce,network}=report.byId.get(townId);
  const reserve=Math.max(food.targetDays,target),missing=Math.max(0,reserve*food.demand-food.rations-food.incoming);
  return {town,food,reserve,missing,carriers,keepFree,workforce,network};
 }).sort((a,b)=>(a.food.forecast.firstShortage??Infinity)-(b.food.forecast.firstShortage??Infinity)||
  b.missing-a.missing||a.town.id.localeCompare(b.town.id));
 for(const row of rows){
  if(!row.workforce.population||row.town.placementWarning){row.blocker='Settlement is uninhabited or inactive.';continue;}
  if(!row.missing)continue;
  const plans=distributionPlans(state,world,{townId:row.town.id,limit:6,newRouteWorkerLimit:workerLimit,
   foodProgram:{days:target,limitStock:exportable}});
  const shipment=plans.find(plan=>plan.kind==='new-route');
  if(!shipment){
   const manual=(routeCrews(state).byDestination.get(row.town.id)??[]).some(route=>caps.has(route.originId)&&foodRations(route.resourceId,1));
   row.blocker=plans.some(plan=>plan.kind==='storage')?'Compatible receiving storage is full.':
    manual?'Review existing food routes in Logistics.':
    'No reachable surplus with carriers available within the approved limits.';
   continue;
  }
  const {origin,id:good,load,workers}=shipment,parcel=key(origin.id,good);
  shipment.cargo={...shipment.cargo,stockTarget:null,originReserve:0};
  shipments.push(shipment);
  committed.set(parcel,(committed.get(parcel)??0)+load);
  rationsCommitted.set(origin.id,(rationsCommitted.get(origin.id)??0)+foodRations(good,load));
  workersCommitted.set(origin.id,(workersCommitted.get(origin.id)??0)+workers);
  row.shipment=shipment;
 }
 const token=JSON.stringify([id,target,normalized,shipments.map(plan=>[plan.cargo,plan.days])]);
 return {rows,shipments,token,scope:normalized,target};
}

export function regionalProgramCommand(state,world,input,command){
 const {id,action}=input;
 const program=state.regionalPrograms?.[id];
 if(!definition(id))throw Error('Choose a regional program.');
 if(action==='authorize'&&id==='food'){
  const plan=regionalFoodPlan(state,world,input);
  if(plan.blocker)throw Error(plan.blocker);
  if(!input.token||plan.token!==input.token)throw Error('The regional proposal has changed. Review it again.');
  if(!plan.shipments.length)throw Error('There are no fundable shipments in this proposal.');
  let next=state;
  const created=new Set();
  for(const {cargo} of plan.shipments){
   next=command(next,cargo,world);
   created.add(next.transportRoutes.at(-1).id);
  }
  return {...next,regionalPrograms:{...next.regionalPrograms,[id]:{ownerId:state.playerId,target:plan.target,scope:plan.scope,paused:false}},
   transportRoutes:next.transportRoutes.map(route=>created.has(route.id)?{...route,regionalProgram:id}:route)};
 }
 if(program?.ownerId!==state.playerId)throw Error('Choose one of your authorized programs.');
 if(action==='pause'||action==='resume'){
  const blocker=action==='resume'&&regionalAuthorityBlocker(state,id);
  if(blocker)throw Error(blocker);
  return {...state,regionalPrograms:{...state.regionalPrograms,[id]:{...program,paused:action==='pause'}}};
 }
 if(action!=='revoke')throw Error('Choose a valid program action.');
 let next=state;
 for(const route of state.transportRoutes){
  if(route.regionalProgram!==id)continue;
  next=route.trip||route.frameHold?
   command(next,{type:'pause-route',id:route.id,paused:true},world):
   command(next,{type:'remove-route',id:route.id},world);
 }
 const programs={...next.regionalPrograms};
 delete programs[id];
 const {regionalPrograms:prior,...rest}=next;
 return {...rest,...(Object.keys(programs).length?{regionalPrograms:programs}:{}),
  transportRoutes:next.transportRoutes.map(route=>{
   if(route.regionalProgram!==id)return route;
   const {regionalProgram,...manual}=route;
   return manual;
  })};
}

export function regionalFoodReport(state,world){
 const program=state.regionalPrograms?.food;
 if(program?.ownerId!==state.playerId)return null;
 const report=assessNation(state,world);
 const routes=state.transportRoutes.filter(route=>route.regionalProgram==='food');
 const rows=program.scope.map(policy=>{
  const town=report.byId.get(policy.townId);
  return {...policy,town:town.town,food:town.food,reserve:Math.max(program.target,town.food.targetDays),
   routes:routes.filter(route=>route.destinationId===policy.townId),
   carriersUsed:routes.filter(route=>route.originId===policy.townId).reduce((sum,route)=>sum+route.workers,0)};
 });
 return {program,rows,blocker:regionalAuthorityBlocker(state,'food')};
}

export function validRegionalPrograms(state){
 const programs=state.regionalPrograms;
 if(programs!==undefined&&(!record(programs)||!Object.entries(programs).every(([id,p])=>
  record(p)&&p.ownerId===state.playerId&&validTarget(id,p.target)&&validScope(state,p.scope,p.ownerId)&&typeof p.paused==='boolean')))return false;
 const carrierUse=new Map(),destinations=new Set();
 return state.transportRoutes.every(route=>{
  const id=route.regionalProgram;
  if(id===undefined)return true;
  const p=programs?.[id];
  if(id!=='food'||!p||!foodRations(route.resourceId,1)||destinations.has(route.destinationId))return false;
  const origin=p.scope.find(row=>row.townId===route.originId);
  if(!origin||!p.scope.some(row=>row.townId===route.destinationId))return false;
  destinations.add(route.destinationId);
  const used=(carrierUse.get(route.originId)??0)+route.workers;
  carrierUse.set(route.originId,used);
  return used<=origin.carriers;
 });
}
