import {trailCellIds} from '../world/land-trail.js';
import {roadLevels} from '../definitions/exchange.js';
import {economicIndex,workforceSummary} from './economy.js';
import {destination} from '../world/operating-region.js';
import {routeCrews} from './transport.js';
import {inspectPlacement} from './geographic.js';

const corridorKey=(from,to)=>JSON.stringify(from<to?[from,to]:[to,from]);
const pathKey=route=>JSON.stringify(route.originId<route.destinationId?route.trail.points:route.trail.points.toReversed());

export function corridorFor(state,route){
 const row=state.corridors?.[corridorKey(route.originId,route.destinationId)];
 return row&&route.trail&&row.path===physicalPath(route)?row:null;
}
export function corridorLevel(state,route){
 const row=corridorFor(state,route);
 if(!row)return 0;
 const active=row.project&&economicIndex(state).holders.get(row.project)?.lifecycle==='established';
 return active?Math.max(row.level,row.upgrade):row.level;
}
const paths=new WeakMap();
function physicalPath(route){
 if(!paths.has(route.trail))paths.set(route.trail,pathKey(route));
 return paths.get(route.trail);
}

export function recordCorridorTraffic(state,routes){
 if(!state.ageOfExchange||!routes.length)return state;
 const corridors={...state.corridors};
 for(const route of routes){
  const key=corridorKey(route.originId,route.destinationId),path=physicalPath(route),old=corridors[key];
  if(old&&old.path!==path)continue;
  const [from,to]=JSON.parse(key);
  const row=old??{from,to,path,visits:0,level:0};
  const visits=Math.min(1000000,row.visits+1);
  corridors[key]={...row,visits,level:Math.max(row.level,visits>=roadLevels[0].visits?1:0)};
 }
 return {...state,corridors};
}

function* stagingPlans(origin,spec,world){
 for(let bearing=0;bearing<6;bearing++)yield {type:'place-entity',definitionId:spec.id,
  position:destination(origin.position,120,bearing,world.radius),settlementId:origin.id,associationMode:'manual'};
}

export function roadWorkPlan(state,{routeId,workers},world,{preview=false}={}){
 const route=routeCrews(state).byId.get(routeId);
 const {holders}=economicIndex(state),origin=holders.get(route?.originId);
 if(!route||origin?.ownerId!==state.playerId)return {blocker:'Choose one of your supply corridors.'};
 const level=corridorLevel(state,route),current=corridorFor(state,route);
 // Natural traffic produces a track. A player can fund one immediately,
 // or grade a track once the corresponding technology is known.
 const spec=roadLevels[level];
 if(!spec)return {blocker:'This corridor has reached its current road standard.'};
 if(current?.project&&holders.get(current.project)?.lifecycle==='planned')return {blocker:'Work is already underway on this corridor.'};
 const cells=trailCellIds(world,route.trail.points);
 if(!cells||cells.some(id=>state.owners[id]&&state.owners[id]!==origin.ownerId))
  return {blocker:'Road work requires a verified corridor outside foreign territory.'};
 if(!Number.isInteger(workers)||workers<1||workers>4||workforceSummary(state,origin).unassigned<workers)
  return {blocker:'Choose 1–4 available builders at the origin.'};
 const nation=state.nations.find(n=>n.id===origin.ownerId);
 if(!nation.knowledge.includes(spec.knowledge))return {blocker:'Research '+(level?'Road construction':'Route surveying')+' first.'};
 if(preview&&![...stagingPlans(origin,spec,world)].some(input=>!inspectPlacement(state,input,world).errors.length))
  return {blocker:'There is no available staging location near the route origin.'};
 return {route,origin,level,current,spec};
}

export function orderRoad(state,input,world,command){
 const {route,origin,level,current,spec,blocker}=roadWorkPlan(state,input,world);
 if(blocker)throw Error(blocker);
 const {workers}=input;
 for(const placement of stagingPlans(origin,spec,world)){
  try{
   const planned=command(state,placement,world);
   const id=planned.facilities.at(-1).id;
   const queued=command(planned,{type:'queue-construction',id},world);
   const staffed=command(queued,{type:'assign-workers',holderId:id,workers},world);
   const key=corridorKey(route.originId,route.destinationId),[from,to]=JSON.parse(key);
   return {...staffed,corridors:{...staffed.corridors,[key]:{from,to,path:physicalPath(route),visits:current?.visits??0,
    level,project:id,upgrade:level+1}}};
  }catch{/* Other works may occupy this local staging location. */}
 }
 throw Error('There is no available staging location near the route origin.');
}

export function clearCorridorEntity(state,id){
 if(!state.corridors)return state;
 let corridors=state.corridors;
 for(const [key,row] of Object.entries(corridors)){
  if(row.project!==id&&row.from!==id&&row.to!==id)continue;
  if(corridors===state.corridors)corridors={...corridors};
  if(row.from===id||row.to===id)delete corridors[key];
  else{
   const {project,upgrade,...route}=row;
   corridors[key]=route;
  }
 }
 return corridors===state.corridors?state:{...state,corridors};
}

export function validCorridors(state){
 if(state.corridors===undefined)return true;
 if(!state.corridors||typeof state.corridors!=='object'||Array.isArray(state.corridors))return false;
 const {holders}=economicIndex(state);
 return Object.entries(state.corridors).every(([key,row])=>{
  if(!row||key!==corridorKey(row.from,row.to)||row.from===row.to||holders.get(row.from)?.definitionId!=='settlement'||
   holders.get(row.to)?.definitionId!=='settlement'||holders.get(row.from).ownerId!==holders.get(row.to).ownerId||
   !Number.isInteger(row.level)||row.level<0||row.level>roadLevels.length||!Number.isSafeInteger(row.visits)||row.visits<0)return false;
  try{
   const points=JSON.parse(row.path);
   if(!Array.isArray(points)||points.length<2||!points.every(p=>Array.isArray(p)&&p.length===2&&
    Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90))return false;
  }catch{return false;}
  return row.project===undefined?row.upgrade===undefined:
   roadLevels[row.upgrade-1]?.id===holders.get(row.project)?.definitionId&&
   holders.get(row.project)?.ownerId===holders.get(row.from).ownerId&&Number.isInteger(row.upgrade)&&
   row.upgrade>=row.level&&row.upgrade<=row.level+1;
 });
}
