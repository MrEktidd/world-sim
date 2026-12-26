import {regionalLimits,regionalPrograms} from '../definitions/regional-programs.js';
import {regionalAuthorityBlocker} from './development.js';
import {distributionPlans} from './distribution-plans.js';
import {assessNation} from './economic-assessment.js';
import {economicIndex} from './economy.js';
import {exportQuote} from './export-reserves.js';
import {foodRations} from './food-outlook.js';
import {availableQuantity} from './inventory.js';
import {protectedConstructionStock} from './production.js';
import {quantityFromTicks,quantityTicks} from './quantity.js';
import {routeCrews} from './transport.js';
import {regionalIndustryPlan,enactRegionalIndustry,revokeRegionalIndustry,validRegionalIndustry} from './regional-industry.js';
import {regionalWorksPlan,validRegionalWorks} from './regional-works.js';

const integer=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const definition=id=>Object.hasOwn(regionalPrograms,id)?regionalPrograms[id]:null;

export function validRegionalScope(state,scope,ownerId,minimum=1){
 if(!Array.isArray(scope)||!integer(scope.length,minimum,regionalLimits.towns))return false;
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
 if(!validTarget(id,target)||!validRegionalScope(state,scope,state.playerId,2))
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
  const {town,food,workforce}=report.byId.get(townId);
  const reserve=Math.max(food.targetDays,target),missing=Math.max(0,reserve*food.demand-food.rations-food.incoming);
  return {town,food,reserve,missing,carriers,keepFree,workforce};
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
 if(action==='authorize'&&id==='industry'){
  const plan=regionalIndustryPlan(state,world,input.scope);
  if(plan.blocker)throw Error(plan.blocker);
  if(!input.token||plan.token!==input.token)throw Error('The regional proposal has changed. Review it again.');
  if(!plan.rows.length||plan.rows.some(row=>row.blocker))throw Error('Resolve the workshop bottlenecks before authorizing.');
  return enactRegionalIndustry(state,world,plan,command);
 }
 if(action==='authorize'&&id==='works'){
  const plan=regionalWorksPlan(state,world,input.scope);
  if(plan.blocker)throw Error(plan.blocker);
  if(!input.token||plan.token!==input.token)throw Error('The regional proposal has changed. Review it again.');
  if(plan.rows.some(row=>row.issue))throw Error('Resolve invalid project selections before authorizing.');
  return {...state,regionalPrograms:{...state.regionalPrograms,[id]:{ownerId:state.playerId,scope:plan.scope,paused:false}}};
 }
 if(program?.ownerId!==state.playerId)throw Error('Choose one of your authorized programs.');
 if(action==='pause'||action==='resume'){
  const blocker=action==='resume'&&regionalAuthorityBlocker(state,id);
  if(blocker)throw Error(blocker);
  return {...state,regionalPrograms:{...state.regionalPrograms,[id]:{...program,paused:action==='pause'}}};
 }
 if(action!=='revoke')throw Error('Choose a valid program action.');
 if(id==='industry')return omitProgram(revokeRegionalIndustry(state,world,program,command),id);
 if(id==='works')return omitProgram(state,id);
 let next=state;
 for(const route of state.transportRoutes){
  if(route.regionalProgram!==id)continue;
  next=route.trip||route.frameHold?
   command(next,{type:'pause-route',id:route.id,paused:true},world):
   command(next,{type:'remove-route',id:route.id},world);
 }
 return {...omitProgram(next,id),
  transportRoutes:next.transportRoutes.map(route=>{
   if(route.regionalProgram!==id)return route;
   const {regionalProgram,...manual}=route;
   return manual;
  })};
}

function omitProgram(state,id){
 const {regionalPrograms,...rest}=state;
 const programs={...regionalPrograms};
 delete programs[id];
 return Object.keys(programs).length?{...rest,regionalPrograms:programs}:rest;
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
  record(p)&&p.ownerId===state.playerId&&typeof p.paused==='boolean'&&validRegionalScope(state,p.scope,p.ownerId,id==='food'?2:1)&&
  (id==='food'?validTarget(id,p.target):id==='industry'||id==='works'&&validRegionalWorks(p)))))return false;
 if(!validRegionalIndustry(state,programs?.industry))return false;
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
