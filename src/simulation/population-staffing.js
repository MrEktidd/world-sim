import {militaryWorkers,militaryEligible,legacyMilitia,reduceFormations} from './military-state.js';
import {crops} from '../definitions/cultivation.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {siteRecipes} from '../definitions/production.js';
import {registry} from '../resources/registry.js';
import {economicIndex,workforceSummary} from './economy.js';
import {recordEconomicTransactions} from './economic-history.js';
import {quantityFromTicks,quantityTicks} from './quantity.js';
import {resizeTransportCrew} from './transport.js';

const detailLimit=16;
const noCuts=new Map();
const food=id=>Boolean(registry.definitions.get(id)?.components.food?.hunger);
const foodOutputs=recipe=>recipe&&Object.keys(recipe.outputs).some(food);
const harvestFeeds=new Set([...crops.values()].map(crop=>crop.harvestGood));
const priority={low:0,normal:1,high:2};
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const routePriority=(a,b)=>Number(food(a.resourceId))-Number(food(b.resourceId))||
 Number(b.paused)-Number(a.paused)||(priority[a.priority??'normal']??1)-(priority[b.priority??'normal']??1)||byId(a,b);

function foodWorkplace(site){
 if(site.farming&&crops.has(site.farming.cropId))return true;
 const group=extractionRecipes.get(site.definitionId);
 if(group&&site.resourceTargets?.some(id=>{
  const recipe=group.get(id);
  return foodOutputs(recipe)||recipe&&Object.keys(recipe.outputs).some(good=>harvestFeeds.has(good));
 }))return true;
 return Boolean(siteRecipes.get(site.definitionId)?.some(foodOutputs));
}

function householdShortage(state,town){
 const work=workforceSummary(state,town);
 return work.activeCarriers>work.population||work.assigned>Math.max(work.eligible,work.activeCarriers)?work:null;
}

// Keep existing assignments where possible. Never redraw trails, assign new
// workers, or disturb a surviving active trip just because its crew aged out.
export function reconcilePopulationStaffing(state,{townIds}={}){
 let index;
 const lookup=()=>index??=economicIndex(state);
 const constrained=new Map();
 const towns=townIds?[...townIds].map(id=>lookup().holders.get(id)).filter(Boolean):state.settlements;
 const ageCuts=new Map();
 for(const town of towns){
  const serving=militaryWorkers(state,town.id);
  const excess=serving?Math.max(0,serving-Math.max(0,militaryEligible(state,town)-legacyMilitia(state,town))):0;
  if(excess){
   state=reduceFormations(state,town.id,excess);
   ageCuts.set(town.id,{released:excess,routes:0,workplaces:1,lostShipments:0,details:[{id:'duty:formations',type:'workplace',name:'Military formations',workers:excess}]});
  }
  const work=householdShortage(state,town);
  if(work)constrained.set(town.id,{town,...work,routeList:[]});
 }
 if(!constrained.size)return {state,cuts:ageCuts.size?ageCuts:noCuts};
 for(const route of state.transportRoutes??[])constrained.get(route.originId)?.routeList.push(route);
 const routeChanges=new Map(),cuts=ageCuts,losses=[],chronicle=[];
 let assignments=state.assignments,council=state.council;
 for(const {town,population,eligible,activeCarriers,assigned,routeList} of constrained.values()){
  const report=cuts.get(town.id)??{released:0,routes:0,workplaces:0,lostShipments:0,details:[]};
  const active=routeList.filter(route=>route.trip).sort(routePriority);
  const idle=routeList.filter(route=>!route.trip).sort(routePriority);
  const workplaces=(lookup().jobs.get(town.id)??[]).filter(site=>assignments[site.id]).sort(byId);
  const cut=(id,type,name,workers)=>{
   if(!workers)return;
   report.released+=workers;
   if(type==='route')report.routes++;
   else report.workplaces++;
   if(report.details.length<detailLimit)report.details.push({id,type,name,workers});
  };
  function reduceRoute(route,remaining){
   const next=resizeTransportCrew(route,remaining);
   routeChanges.set(route.id,next);
   const name=(registry.definitions.get(route.resourceId)?.name??route.resourceId)+' route';
   cut(route.id,'route',name,route.workers-remaining);
   if(!route.trip?.cargo)return;
   const lost=quantityTicks(route.resourceId,route.trip.cargo)-quantityTicks(route.resourceId,next.trip?.cargo??0);
   if(!lost)return;
   report.lostShipments++;
   losses.push({day:state.day,operation:'withdraw',reason:'loss',resourceId:route.resourceId,
    amount:quantityFromTicks(route.resourceId,lost),from:'cargo:'+route.id,
    source:{nationId:town.ownerId,settlementId:town.id}});
  }
  // Only a shortfall in actual surviving people can deplete active crews.
  let activeCount=activeCarriers,remainingJobs=assigned;
  for(const route of active){
   if(activeCount<=population)break;
   const removed=Math.min(route.workers,activeCount-population);
   reduceRoute(route,route.workers-removed);
   activeCount-=removed;remainingJobs-=removed;
  }
  let shortage=Math.max(0,remainingJobs-Math.max(eligible,activeCount));
  const militaryCut=Math.min(shortage,militaryWorkers(state,town.id));
  if(militaryCut){
   state=reduceFormations(state,town.id,militaryCut);
   shortage-=militaryCut;cut('duty:formations','workplace','Military formations',militaryCut);
  }
  // Release militia before closing civilian jobs. If remaining missions
  // cannot be staffed even after all cuts, recall complete parties.
  if(council?.duty[town.id]&&shortage){
   council=structuredClone(council);
   const released=town.capital&&town.ownerId===state.playerId?Math.min(shortage,council.force):0;
   if(released){
    council.force-=released;
    council.duty[town.id]-=released;
    if(!council.force)council.patrol=false;
    shortage-=released;
    cut('duty:military','workplace','Militia',released);
   }
   const room=Math.max(0,eligible-activeCount);
   while(council.duty[town.id]>room&&council.missions.length){
    const index=council.missions.findLastIndex(m=>m.originId===town.id||!m.originId&&town.capital&&town.ownerId===state.playerId);
    if(index<0)break;
    const [mission]=council.missions.splice(index,1);
    council.duty[town.id]-=mission.crew;
    shortage=Math.max(0,shortage-mission.crew);
    cut('duty:logistics','workplace','Expedition',mission.crew);
    for(const parcel of mission.cargo??[]){
     const owner=lookup().holders.get(parcel.from);
     losses.push({day:state.day,operation:'withdraw',reason:'loss',resourceId:parcel.id,amount:parcel.amount,
      from:'cargo:caravan',source:{nationId:owner.ownerId,settlementId:owner.id}});
    }
    if(!council.duty[town.id]&&!(town.capital&&town.ownerId===state.playerId))delete council.duty[town.id];
    if(!mission.actorId)chronicle.push({type:'council',day:state.day,text:'Too few workers to maintain the '+mission.action+
     (mission.cargo?'. Its cargo was lost.':'. The party returned.')});
   }
  }
  const reduceIdle=route=>{
   if(!shortage)return;
   const removed=Math.min(route.workers,shortage);
   if(!removed)return;
   reduceRoute(route,route.workers-removed);shortage-=removed;
  };
  const reduceWorkplace=site=>{
   if(!shortage)return;
   const current=assignments[site.id],removed=Math.min(current.workers,shortage);
   if(assignments===state.assignments)assignments={...assignments};
   if(removed===current.workers)delete assignments[site.id];
   else assignments[site.id]={...current,workers:current.workers-removed};
   cut(site.id,'workplace',site.name,removed);
   shortage-=removed;
  };
  // Stable ties retain the original route-first, dispatch and id ordering.
  const jobs=[...idle.map(row=>({row,protectedFood:food(row.resourceId),reduce:reduceIdle})),
   ...workplaces.map(row=>({row,protectedFood:foodWorkplace(row),reduce:reduceWorkplace}))];
  jobs.sort((a,b)=>Number(a.protectedFood)-Number(b.protectedFood)||
   priority[a.row.retention??'normal']-priority[b.row.retention??'normal']);
  for(const {row,reduce} of jobs)reduce(row);
  if(report.lostShipments)chronicle.push({day:state.day,type:'transport-loss',entityId:town.id,ownerId:town.ownerId,
   text:town.name+' lost some cargo on '+report.lostShipments+' supply '+(report.lostShipments===1?'route':'routes')+
    ' because too few carriers survived to move the load.'});
  if(report.released)cuts.set(town.id,report);
 }
 if(!cuts.size)return {state,cuts};
 const next={...state,assignments,...(council?{council}:{}),
  ...(routeChanges.size?{transportRoutes:state.transportRoutes.map(route=>routeChanges.get(route.id)??route)}:{}),
  ...(chronicle.length?{events:[...(state.events??[]),...chronicle]}:{})};
 return {state:recordEconomicTransactions(next,losses),cuts};
}

// Travel progression preserves route order. Only departures that became
// idle can turn temporary active-crew overhang into a local staffing deficit.
export function reconcileArrivedStaffing(before,after){
 if(before.transportRoutes===after.transportRoutes)return {state:after,cuts:noCuts};
 const townIds=new Set();
 for(let i=0;i<after.transportRoutes.length;i++){
  const route=after.transportRoutes[i],prior=before.transportRoutes[i];
  if(prior!==route&&prior?.id===route.id&&prior.trip&&!route.trip)townIds.add(route.originId);
 }
 return townIds.size?reconcilePopulationStaffing(after,{townIds}):{state:after,cuts:noCuts};
}
