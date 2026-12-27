// Presentation-only projection of authorized regional programs. The game
// engine remains the authority; use actual paid work, route state and stocks
// rather than implying that an authorization is a successful operation.
import {regionalAuthorityBlocker} from '../simulation/development.js';
import {economicIndex,housingId,localInventories} from '../simulation/economy.js';
import {settlementFood} from '../simulation/food.js';
import {foodReserveDays} from '../simulation/economic-policy.js';
import {foodRations} from '../simulation/food-outlook.js';
import {routeCrews} from '../simulation/transport.js';
import {corridorFor,corridorLevel} from '../simulation/corridors.js';
import {processingRecipes} from '../definitions/production.js';
import {primaryGood,stockOf} from '../simulation/production-orders.js';
import {cohortTotal} from '../simulation/demographics.js';

const statusLabels={
 operating:'Operating',covered:'Reserve covered',fulfilled:'Target fulfilled',
 blocked:'Blocked',detached:'Manual route',unlinked:'Manual order',
 missing:'Missing commitment',waiting:'Waiting',paused:'Paused',
 'awaiting-authority':'Awaiting authority'
};
const attention=new Set(['blocked','detached','unlinked','missing']);
const samePoint=(a,b)=>a===b||a?.length===2&&b?.length===2&&a.every((value,index)=>value===b[index]);
const rowStatus=(townId,status,detail)=>({townId,status,label:statusLabels[status],detail});
const suspended=(townId,authorization,blocker)=>authorization==='paused'?
 rowStatus(townId,'paused','New work is paused. Existing paid work may finish.'):
 authorization==='awaiting-authority'?rowStatus(townId,authorization,blocker):null;

function foodRow(state,world,program,policy,town,authorization,blocker){
 const {byDestination}=routeCrews(state),scope=new Set(program.scope.map(row=>row.townId));
 const incoming=byDestination.get(town.id)??[];
 const route=incoming.find(route=>route.regionalProgram==='food');
 const base={reserve:Math.max(program.target,foodReserveDays(town)),managed:Boolean(route)};
 const food=settlementFood(state,town,world.radius);
 const describe=(status,detail)=>({...rowStatus(town.id,status,detail),...base,foodDays:food.days,routeId:route?.id});
 if(!cohortTotal(town.cohorts)||town.placementWarning)return describe('blocked','Settlement is inactive.');
 if(route?.trip){
  const phase=route.trip.phase;
  if(phase==='blocked')return describe('blocked','Cargo has arrived but cannot unload.');
  if(phase==='recall-blocked')return describe('blocked','Recalled cargo cannot unload at its origin.');
  if(phase==='outbound')return describe('operating','Carrying food to this settlement.');
  if(phase==='returning')return describe('operating','Carriers returning from their existing delivery.');
  if(phase==='recalling')return describe('operating','Carrying recalled cargo back to its origin.');
 }
 if((food.days??0)>=base.reserve)return describe('covered','Current local pantry covers the reserve goal.'+(!route?' No program-managed shipment is assigned.':''));
 if(!route){
  // The program stores town scope, not a log of old route identities. A
  // compatible manual route might be detached or have existed beforehand.
  // Do not pretend we know its history.
  const manual=incoming.some(r=>!r.regionalProgram&&scope.has(r.originId)&&foodRations(r.resourceId,1)>0);
  return manual?describe('detached','A manual food route exists; this town has no program-managed incoming shipment.'):
   describe('missing','No program-managed incoming shipment. Review or replace the authorization to add one.');
 }
 const held=suspended(town.id,authorization,blocker);
 if(held)return {...describe(held.status,held.detail)};
 if(route.paused)return describe('paused','The individual supply route is paused.');
 if(!route.workers)return describe('blocked','The route has no assigned carriers.');
 const reasons={
  'no-stock':'No available cargo at the origin.','no-crew':'No assigned carriers.',
  'no-capacity':'Carrier capacity is unavailable.','minimum-over-capacity':'The minimum load exceeds carrier capacity.',
  'construction-reserve':'Cargo is reserved for construction.','seed-reserve':'Cargo is reserved for planting.',
  'origin-reserve':'Protected origin stock prevents departure.','food-reserve':'Protected origin food reserves prevent departure.',
  'below-minimum':'Available cargo is below the minimum load.','program-storage':'Compatible destination storage is full.',
  'target-below-minimum':'Remaining destination need is below the minimum load.'
 };
 if(reasons[route.status])return describe('blocked',reasons[route.status]);
 if(['program-paused','program-authority'].includes(route.status))return describe('waiting','Authorization restored; waiting for the next dispatch review.');
 if(route.status==='target-met')return describe('waiting','Last dispatch found the target covered. The pantry is now below the target.');
 return describe('waiting','The route is authorized, but no shipment is currently underway.');
}

function industryRow(state,world,policy,town,authorization,blocker){
 const {holders}=economicIndex(state),site=holders.get(policy.siteId),recipe=processingRecipes.get(policy.recipeId);
 const index=site?.orders?.findIndex(order=>order.regionalProgram==='industry'&&order.recipeId===policy.recipeId)??-1;
 const order=index>=0?site.orders[index]:null;
 const describe=(status,detail)=>({...rowStatus(town.id,status,detail),siteId:site?.id,recipeId:policy.recipeId,orderIndex:index});
 if(!site||site.settlementId!==town.id||site.ownerId!==town.ownerId||site.lifecycle!=='established'||site.placementWarning)
  return describe('missing','The approved workshop is missing, unavailable or no longer belongs to this settlement.');
 if(!order){
  const manual=site.orders?.some(row=>row.recipeId===policy.recipeId)||site.recipeId===policy.recipeId&&!site.finishOnly;
  return manual?describe('unlinked','The selected recipe is no longer commissioned by this program. Manual work remains independent.'):
   describe('missing','No program order remains. Review or replace the authorization.');
 }
 const workers=state.assignments[site.id]?.workers??0;
 if(site.batch?.orderIndex===index){
  const paid=site.batch,work=recipe?.hours*(paid.lots??1);
  if(Number.isFinite(work)&&paid.hours>=work-1e-9)return describe('waiting','Funded batch has enough labour; awaiting recipe duration or receiving storage.');
  if(!workers)return describe('blocked','Funded batch is waiting for assigned workers.');
  return describe('operating','A funded batch has assigned workers; existing paid work may finish independently of new authorization.');
 }
 if(recipe&&stockOf(localInventories(state,town.id,world.radius),primaryGood(recipe))>=order.target)
  return describe('covered','Current local stock covers the commissioned output target.');
 const held=suspended(town.id,authorization,blocker);
 if(held)return describe(held.status,held.detail);
 if(order.paused)return describe('paused','The commissioned order is paused.');
 if(!workers)return describe('blocked','No workers are assigned to this workshop.');
 if(workers>policy.workers)return describe('blocked','Assigned crew exceeds the approved program cap.');
 if(site.batch)return describe('waiting','Another funded batch is underway at this workshop.');
 return describe('waiting','A commissioned order is waiting for its next fundable batch; inspect production for material and storage details.');
}

function worksRow(state,policy,town,authorization,blocker){
 const {holders}=economicIndex(state);
 const describe=(status,detail,extra={})=>({...rowStatus(town.id,status,detail),...extra});
 const held=suspended(town.id,authorization,blocker);
 if(!cohortTotal(town.cohorts)||town.placementWarning)return describe('blocked','Settlement is inactive.');
 const projectStatus=(project,id,extra)=>{
  const workers=state.assignments[id]?.workers??0;
  if(project.phase==='building'&&workers)return describe('operating','Funded construction has assigned builders.',extra);
  if(!workers)return describe('blocked','Existing construction is waiting for builders.',extra);
  return describe('waiting','Construction is queued with builders; awaiting physical funding.',extra);
 };
 if(policy.kind==='housing'){
  if(town.housing>=policy.target&&!town.housingProject)return describe('fulfilled','The settlement has reached its approved shelter target.');
  if(town.housingProject)return projectStatus(town.housingProject,housingId(town.id));
  if(held)return held;
  if(town.administration?.roles.includes('housing'))return describe('blocked','Local administration already controls housing.');
  return describe('waiting','No shelter is currently funded. The next review checks materials, workers and eligibility.');
 }
 if(policy.kind==='site'){
  const site=holders.get(policy.siteId),extra={siteId:site?.id};
  if(site?.ownerId!==town.ownerId||site.settlementId!==town.id||!site.construction||site.placementWarning||!samePoint(site.position,policy.position))
   return describe('missing','The approved placed construction plan changed or was removed.',extra);
  if(site.lifecycle==='established')return describe('fulfilled','The approved construction is completed.',extra);
  if(site.construction.phase!=='plan')return projectStatus(site.construction,site.id,extra);
  if(state.assignments[site.id]?.workers)return describe('blocked','Builders are already assigned manually.',extra);
  return held?describe(held.status,held.detail,extra):describe('waiting','The approved plan is not yet funded. The next review checks materials and builders.',extra);
 }
 const route=routeCrews(state).byId.get(policy.routeId),extra={routeId:route?.id};
 if(route?.originId!==town.id||route.destinationId!==policy.destinationId||!samePoint(route.waypoint,policy.waypoint))
  return describe('missing','The approved corridor changed or was removed.',extra);
 if(corridorLevel(state,route)>=policy.level)return describe('fulfilled','The approved road standard has been achieved.',extra);
 const site=holders.get(corridorFor(state,route)?.project);
 if(site?.construction&&site.lifecycle==='planned')return projectStatus(site.construction,site.id,{...extra,siteId:site.id});
 return held?describe(held.status,held.detail,extra):describe('waiting','The road upgrade is not funded yet. The next review checks the route, materials and builders.',extra);
}

// Immutable state snapshots are already the engine's cache boundary. Use
// existing route/workplace indexes; only look at the at-most-12 authorized
// towns, not all nation economies or the world. No forecasts or quotes on
// the gamebar path; the opened program pane can display its full reports.
const cached=new WeakMap();
export function governmentProgramStatus(state,world,id){
 const program=state.regionalPrograms?.[id];
 if(!program||program.ownerId!==state.playerId||!['food','industry','works'].includes(id))return null;
 let results=cached.get(state);
 if(!results){results=new Map();cached.set(state,results);}
 const cacheKey=id+':'+world.radius;
 if(results.has(cacheKey))return results.get(cacheKey);
 const blocker=regionalAuthorityBlocker(state,id,program.ownerId);
 const authorization=program.paused?'paused':blocker?'awaiting-authority':'authorized';
 const {holders}=economicIndex(state);
 const rows=program.scope.map(policy=>{
  const town=holders.get(policy.townId);
  if(town?.definitionId!=='settlement'||town.ownerId!==program.ownerId)return rowStatus(policy.townId,'missing','The approved settlement is no longer available.');
  if(id==='food')return foodRow(state,world,program,policy,town,authorization,blocker);
  if(id==='industry')return industryRow(state,world,policy,town,authorization,blocker);
  return worksRow(state,policy,town,authorization,blocker);
 });
 const counts=Object.fromEntries(Object.keys(statusLabels).map(status=>[status,0]));
 for(const row of rows)counts[row.status]++;
 const total=rows.length,managed=id==='food'?rows.filter(row=>row.managed).length:undefined;
 const needsAttention=rows.filter(row=>attention.has(row.status)||authorization==='authorized'&&row.status==='paused').length;
 const status=authorization==='paused'?'paused':authorization==='awaiting-authority'?'awaiting-authority':
  needsAttention||id==='food'&&!managed?'needs-attention':counts.operating?'operating':
  counts.covered===total?'covered':counts.fulfilled===total?'fulfilled':'waiting';
 const headline=authorization==='paused'?'Paused':authorization==='awaiting-authority'?'Awaiting authority':'Authorized';
 const parts=[];
 if(id==='food')parts.push(managed+' program '+(managed===1?'route':'routes'));
 if(counts.operating)parts.push(counts.operating+' operating');
 if(counts.covered)parts.push(counts.covered+' covered');
 if(counts.fulfilled)parts.push(counts.fulfilled+' fulfilled');
 if(needsAttention)parts.push(needsAttention+' need attention');
 if(counts.waiting)parts.push(counts.waiting+' waiting');
 const result={id,authorization,blocker,status,label:[headline,...parts].join(' · '),detail:
  status==='paused'?'New program work is paused. Paid and in-flight obligations are separate.':
  status==='awaiting-authority'?blocker:
  id==='food'&&!managed?'No program-managed routes remain. Current pantry coverage does not mean the program can dispatch food.':
  'Current authorized settlement statuses; operating indicates an existing committed task, not guaranteed completion.',
  counts,total,rows,needsAttention,...(id==='food'?{managed}:{} )};
 results.set(cacheKey,result);
 return result;
}
