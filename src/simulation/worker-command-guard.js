// Live commands carry the intent observed by the player, not the most recent
// mirror's revision. Stable IDs remain authoritative in the engine. Only
// operations whose meaning can silently shift need a mandatory precondition.
import {economicIndex,researchId} from './economy.js';
import {inventoryId} from './inventory.js';

const stale=()=>Error('This target changed while the simulation was running. Review the updated selection and try again.');
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?
 Object.fromEntries(Object.keys(value).sort().filter(key=>value[key]!==undefined).map(key=>[key,stable(value[key])])):value;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
function orderTargetMatches(expected,current){
 if(expected?.kind!=='order'||current?.kind!=='order'||!expected.data||!current.data)return false;
 const {id,index,orders}=current.data,prior=expected.data;
 if(prior.id!==id||prior.index!==index||!Array.isArray(prior.orders)||prior.orders.length!==orders.length)return false;
 const signature=({produced,...terms})=>JSON.stringify(stable(terms));
 if(!prior.orders.every(order=>order&&typeof order==='object'))return false;
 const signatures=orders.map(signature),counts=new Map();
 for(const key of signatures)counts.set(key,(counts.get(key)??0)+1);
 return orders.every((order,i)=>{
  const old=prior.orders[i],key=signatures[i];
  if(signature(old)!==key||!Number.isFinite(old.produced)||!Number.isFinite(order.produced))return false;
  // Unique terms identify the selected row throughout ordinary production.
  // Ambiguous duplicate terms still require their exact displayed progress.
  return counts.get(key)===1?order.produced>=old.produced:order.produced===old.produced;
 });
}
const entity=(state,id)=>economicIndex(state).holders.get(id);
const route=(state,id)=>state.transportRoutes?.find(row=>row.id===id);
const identity=row=>row?{id:row.id,ownerId:row.ownerId,definitionId:row.definitionId,settlementId:row.settlementId,
 name:row.name,position:row.position,region:row.region}:null;
const project=state=>state.research?.[state.playerId]?.project??null;
const researchCrew=state=>state.assignments?.[researchId(state.playerId)]?.workers??0;
const researchIntent=state=>({project:project(state),crew:researchCrew(state)});
const crew=(state,id)=>({holder:identity(entity(state,id)),route:route(state,id)?routeIdentity(route(state,id)):null,
 workers:route(state,id)?.workers??state.assignments?.[id]?.workers??0,
 ...(id===researchId(state.playerId)?{research:researchIntent(state)}:{})});
function routeIdentity(row){
 return row?{id:row.id,originId:row.originId,destinationId:row.destinationId,resourceId:row.resourceId}:null;
}
function target(state,input){
 const {type,id,action,key,index,holderId,fromHolderId}=input;
 if(type==='production-order'&&action!=='add'){
  const site=entity(state,id),orders=site?.orders;
  // Whole queue, including duplicate rows and relative neighbours. A change
  // before or after the selected row must not silently shift its numeric index.
  return {kind:'order',required:true,data:orders?.[index]?{id,index,orders}:null};
 }
 if(type==='council'){
  if(action==='cancel-exchange'){
   const deal=state.council?.contracts?.[index];
   return {kind:'agreement',required:true,data:deal?.key===key?{index,key,from:deal.from,to:deal.to,give:deal.give,get:deal.get,q:deal.q,k:deal.k,interval:deal.interval}:null};
  }
  if(action==='recall'){
   const mission=state.council?.missions?.[key];
   if(!mission?.blocked||mission.returning||mission.actorId||!mission.cargo)return {kind:'caravan',required:true,data:null};
   // Due is just the next unload retry for blocked negotiated caravans.
   // Legacy missions have no departure day: retain due to fail conservatively.
   const {due,...rest}=mission;
   return {kind:'caravan',required:true,data:{index:key,mission:mission.departureDay===undefined?mission:rest}};
  }
  if(['policy','embargo','patrol','cede-dispute'].includes(action)){
   const c=state.council;
   const value=action==='policy'?Boolean(c?.policies?.[key]):action==='embargo'?Boolean(c?.relations?.[key]?.embargo):
    action==='patrol'?{enabled:Boolean(c?.patrol),force:c?.force??0}:c?.relations?.[key]?.dispute??null;
   return {kind:'council-toggle',required:true,data:{action,key,value}};
  }
 }
 if(['start-research','pause-research','cancel-research'].includes(type))
  return {kind:'research',required:true,data:researchIntent(state)};
 if(['assign-workers','reassign-workers','set-retention'].includes(type)){
  const research=holderId===researchId(state.playerId)||fromHolderId===researchId(state.playerId);
  return {kind:'crew',required:research,data:{target:crew(state,holderId),...(fromHolderId?{source:crew(state,fromHolderId)}:{})}};
 }
 if(['set-equipment','set-equipment-target'].includes(type)){
  const site=entity(state,id),good=input.good,units=(state.equipment?.[id]??[]).reduce((sum,ref)=>{
   const row=state.inventories?.[ref.inventoryId]?.reservations?.[ref.reservationId];
   return sum+(row?.resourceId===good?row.amount:0);
  },0);
  return {kind:'equipment',required:true,data:site?{site:identity(site),good,units,workers:state.assignments?.[id]?.workers??0,target:state.equipmentTargets?.[id]?.[good]??null}:null};
 }
 if(type==='abandon-worksite'||type==='remove-entity'){
  const site=entity(state,id),store=state.inventories?.[inventoryId(id)];
  return {kind:'entity',required:type==='abandon-worksite',data:site?{site:identity(site),...(type==='abandon-worksite'?{goods:store?.goods??{},reservations:store?.reservations??{}}:{})}:null};
 }
 if(['equip-route-frames','recall-route','pause-route','remove-route','configure-route'].includes(type)&&id){
  const row=route(state,id),required=type==='equip-route-frames'||type==='recall-route';
  // A dispatch date identifies the same load while hours/age advance. Only
  // outbound/blocked trips remain recallable. Legacy trips lack the date:
  // retain their full trip to avoid mistaking a renewed run for the old one.
  if(type==='recall-route'&&!['outbound','blocked'].includes(row?.trip?.phase))
   return {kind:'route',required,data:null};
  if(type==='equip-route-frames'&&row?.trip)return {kind:'route',required,data:null};
  return {kind:'route',required,data:row?{route:routeIdentity(row),
   ...(type==='recall-route'?(Number.isSafeInteger(row.lastDispatchDay)?{lastDispatchDay:row.lastDispatchDay}:{trip:row.trip}):
    type==='equip-route-frames'?{frameHold:row.frameHold??null,workers:row.workers,trip:null}:
    {paused:row.paused,workers:row.workers,targetLoad:row.targetLoad,stockTarget:row.stockTarget,minLoad:row.minLoad,
     originReserve:row.originReserve,priority:row.priority,waypoint:row.waypoint})}:null};
 }
 if(type==='cancel-farm'||type==='cancel-housing'){
  const row=type==='cancel-farm'?state.farmCycles?.[id]:entity(state,input.settlementId)?.housingProject;
  // Crop identity includes its start date. Growth and harvesting do not
  // change that identity; clearing a replacement crop must still reject.
  // Housing has no project ID/start date: keep its full waiting project.
  return {kind:type,required:true,data:!row?null:type==='cancel-farm'&&Number.isInteger(row.startedDay)?
   {id,cropId:row.cropId,startedDay:row.startedDay}:row};
 }
 return null;
}

// Call from the rendered snapshot or displayed row, before any async wait.
// The descriptor is detached so in-place UI form edits cannot rewrite intent.
export function captureCommandTarget(state,input){
 if(!state||!input)return null;
 const row=target(state,input);
 return row?structuredClone({kind:row.kind,data:row.data}):null;
}

export function validateCommandTarget(state,input,expectedTarget){
 const row=target(state,input);
 if(!row){
  if(expectedTarget!=null)throw stale();
  return;
 }
 if(expectedTarget==null){
  if(row.required)throw stale();
  return;
 }
 const current={kind:row.kind,data:row.data};
 if(row.data===null||!(row.kind==='order'?orderTargetMatches(expectedTarget,current):same(expectedTarget,current)))throw stale();
}
