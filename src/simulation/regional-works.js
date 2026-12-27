import {regionalPrograms} from '../definitions/regional-programs.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {primitiveHousing} from '../definitions/housing.js';
import {roadLevels} from '../definitions/exchange.js';
import {corridorFor,corridorLevel,roadWorkPlan} from './corridors.js';
import {regionalAuthorityBlocker} from './development.js';
import {economicIndex,housingWorkplace,workforceSummary,workplace} from './economy.js';
import {constructionQuote,facilityReport,housingReport} from './production.js';
import {validRegionalScope} from './regional-programs.js';
import {routeCrews} from './transport.js';

const maxBuilders=12;
const maxExtraShelter=120;
const cap=workers=>Number.isSafeInteger(workers)&&workers>=1&&workers<=maxBuilders;
const housingTarget=target=>Number.isSafeInteger(target)&&target>0;
const samePoint=(a,b)=>a===b||a?.length===2&&b?.length===2&&a.every((value,index)=>value===b[index]);

export function regionalRoadOptions(state,townId){
 return (routeCrews(state).byOrigin.get(townId)??[]).map(route=>({route,level:corridorLevel(state,route)+1}))
  .filter(row=>row.level<=roadLevels.length);
}

function roadStatus(state,world,town,policy,free){
 const route=routeCrews(state).byId.get(policy.routeId);
 const row={town,policy,route};
 if(route?.originId!==town.id||route.destinationId!==policy.destinationId||!samePoint(route.waypoint,policy.waypoint))
  return {...row,status:'The approved corridor changed or was removed'};
 const level=corridorLevel(state,route);
 if(level>=policy.level)return {...row,status:'Road standard met'};
 const corridor=corridorFor(state,route),site=economicIndex(state).holders.get(corridor?.project);
 if(site?.lifecycle==='planned'){
  const {status}=facilityReport(state,site,world.radius);
  return {...row,site,status,progress:site.construction.hours,hours:geographicDefinitions.get(site.definitionId).construction.hours};
 }
 const spec=roadLevels[policy.level-1],workers=Math.min(4,policy.workers,free);
 const staging={definitionId:spec.id,ownerId:town.ownerId,position:town.position};
 const quote=constructionQuote(state,staging,town,world.radius);
 const road=workers?roadWorkPlan(state,{routeId:route.id,workers},world,{preview:true}):null;
 const status=road?.blocker??quote.blocker??(quote.missing.length?'Waiting for local materials':!workers?'Waiting for free builders':'Ready to fund');
 return {...row,quote,workers,status};
}

function workStatus(state,world,policy){
 const {holders}=economicIndex(state),town=holders.get(policy.townId);
 const workforce=workforceSummary(state,town);
 const free=Math.max(0,workforce.unassigned-policy.keepFree);
 if(town.placementWarning||!workforce.population)return {town,policy,status:'Settlement is inactive'};
 if(policy.kind==='road')return roadStatus(state,world,town,policy,free);
 const housing=policy.kind==='housing';
 const site=housing?housingWorkplace({...town,housingProject:town.housingProject??{phase:'plan',hours:0,holds:[]}}):holders.get(policy.siteId);
 const row={town,site,policy};
 if(!housing&&(site?.ownerId!==town.ownerId||site.settlementId!==town.id||!site.construction||site.placementWarning||
   !samePoint(site.position,policy.position)))
  return {...row,status:'The placed plan is unavailable'};
 if(housing){
  const report=housingReport(state,town,world.radius);
  if(report.project)return {...row,progress:report.project.hours,hours:report.project.targetHours,status:report.project.status};
  if(town.housing>=policy.target)return {...row,status:'Shelter target met'};
  if(town.administration?.roles.includes('housing'))return {...row,status:'Local administration already controls housing'};
  if(!report.canQueue)return {...row,status:'Shelter cannot be queued at this settlement'};
 }else if(site.construction.phase!=='plan'){
  const {status}=facilityReport(state,site,world.radius);
  return {...row,status,progress:site.construction.hours,hours:geographicDefinitions.get(site.definitionId).construction.hours};
 }
 if(!housing&&state.assignments[site.id]?.workers)return {...row,status:'Builders already assigned manually'};
 // The ordinary construction planner draws from the same physical network
 // after manual and previously queued work has claimed its materials.
 const quote=constructionQuote(state,site,town,world.radius);
 const capacity=housing?primitiveHousing.construction.staffing:workplace(site);
 const workers=Math.min(policy.workers,capacity.maximum,free);
 const status=quote.blocker??(quote.missing.length?'Waiting for local materials':!workers?'Waiting for free builders':'Ready to fund');
 return {...row,quote,workers,status};
}

export function regionalWorksPlan(state,world,scope){
 const id='works',blocker=regionalAuthorityBlocker(state,id);
 if(blocker)return {blocker,rows:[]};
 if(state.regionalPrograms?.[id])return {blocker:'Revoke the current program before authorizing a replacement.',rows:[]};
 if(!validRegionalScope(state,scope,state.playerId)||!scope.every(validWorksSelection))
  return {blocker:'Choose up to 12 owned settlements with valid project and worker limits.',rows:[]};
 const {holders}=economicIndex(state);
 const normalized=scope.map(({townId,kind,siteId,target,routeId,level,workers,keepFree})=>{
  const base={townId,kind,workers,keepFree,carriers:0};
  if(kind==='housing')return {...base,target};
  if(kind==='site')return {...base,siteId,position:holders.get(siteId)?.position};
  const route=routeCrews(state).byId.get(routeId);
  return {...base,routeId,level,destinationId:route?.destinationId,waypoint:route?.waypoint};
 }).sort((a,b)=>a.townId.localeCompare(b.townId));
 const rows=normalized.map(policy=>{
  const row=workStatus(state,world,policy);
  const issue=policy.kind==='road'?
   row.route?.originId!==row.town.id||corridorLevel(state,row.route)+1!==policy.level?
    'Select an owned supply corridor and its next road standard.':null:policy.kind==='housing'?
   policy.target<=row.town.housing||policy.target-row.town.housing>maxExtraShelter?'Choose up to 120 additional shelter places.':null:
   row.site?.ownerId!==state.playerId||row.site.settlementId!==row.town.id||row.site.construction?.phase!=='plan'||row.site.placementWarning?
    'Select one of the settlement’s unqueued construction plans.':null;
  return {...row,issue};
 });
 const token=JSON.stringify(rows.map(row=>[row.policy,row.status,row.workers,row.quote,row.progress,row.issue]));
 return {rows,scope:normalized,token};
}

function validWorksSelection(row){
 if(!cap(row.workers)||row.carriers!==0)return false;
 if(row.kind==='housing')return housingTarget(row.target);
 if(row.kind==='site')return typeof row.siteId==='string'&&row.siteId.length>0;
 return row.kind==='road'&&typeof row.routeId==='string'&&Number.isInteger(row.level)&&row.level>=1&&row.level<=roadLevels.length;
}

export function validRegionalWorks(program){
 const point=value=>Array.isArray(value)&&value.length===2&&value.every(Number.isFinite);
 return program.scope.every(row=>validWorksSelection(row)&&
  (row.kind==='site'?point(row.position):row.kind!=='road'||typeof row.destinationId==='string'&&(row.waypoint===null||point(row.waypoint))));
}

export function regionalWorksReport(state,world){
 const program=state.regionalPrograms?.works;
 if(program?.ownerId!==state.playerId)return null;
 const rows=program.scope.map(policy=>workStatus(state,world,policy));
 return {program,rows,blocker:regionalAuthorityBlocker(state,'works')};
}

export function regionalWorksNeed(state,world,town){
 const program=state.regionalPrograms?.works;
 if(!program||program.paused||program.ownerId!==town.ownerId)return [];
 const policy=program.scope.find(row=>row.townId===town.id);
 if(!policy||regionalAuthorityBlocker(state,'works',program.ownerId))return [];
 const demand=workStatus(state,world,policy).quote?.demand??[];
 return demand.map(row=>({kind:'materials',id:row.id,amount:row.missing,alternates:row.alternates}));
}

export function regionalWorksDay(state,world,command){
 const program=state.regionalPrograms?.works;
 if(!program||program.paused)return state;
 const interval=Math.max(regionalPrograms.works.reviewDays,program.scope.length);
 const policy=program.scope[(state.day-1)%interval];
 if(!policy||regionalAuthorityBlocker(state,'works',program.ownerId))return state;
 const row=workStatus(state,world,policy);
 if(row.status!=='Ready to fund')return state;
 try{
  if(policy.kind==='road')return command(state,{type:'order-road',routeId:policy.routeId,workers:row.workers},world);
  const action=policy.kind==='housing'?{type:'queue-housing',settlementId:policy.townId}:{type:'queue-construction',id:row.site.id};
  const next=command(state,action,world);
  return command(next,{type:'assign-workers',holderId:row.site.id,workers:row.workers},world);
 }catch{
  // If ordinary validation rejects either step, keep the original draft.
  return state;
 }
}
