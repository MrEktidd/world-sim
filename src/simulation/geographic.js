import {geographicDefinitions} from '../definitions/geographic.js';
import {placementTerrain,productiveArea} from '../world/geographic-terrain.js';
import {distanceM,farthestDistance,validPosition,regionGeometry,regionContains} from '../world/operating-region.js';
import {WorksiteSpatial} from '../world/worksite-spatial.js';

export const geographicActions=new Set(['place-entity','correct-entity','edit-worksite','associate-entity']);
const isName=name=>typeof name==='string'&&name.length<=60&&Boolean(name.trim());
const isDay=(day,state)=>Number.isSafeInteger(day)&&day>=0&&day<=state.day;
export const entityCategory=entity=>geographicDefinitions.get(entity.definitionId)?.category;
export const geographicEntities=state=>[...state.settlements,...state.facilities];
export const geographicEntity=(state,id)=>state.settlements.find(town=>town.id===id)??state.facilities.find(site=>site.id===id);
const spatialCache=new WeakMap();

export function worksiteSpatial(world){
 const existing=spatialCache.get(world);
 const resolutionM=world.geography?.resolutionM;
 if(existing?.data===world.cells.data&&existing.radius===world.radius&&existing.resolutionM===(resolutionM??100))return existing;
 const spatial=new WorksiteSpatial(world.cells.data,world.radius,{resolutionM});
 spatialCache.set(world,spatial);
 return spatial;
}

function association(state,world,draft,existing,definition){
 const {position,ownerId}=draft;
 if(definition.category==='settlement')return {};
 const settlements=state.settlements.filter(town=>town.ownerId===ownerId&&!town.placementWarning);
 const mode=draft.associationMode??existing?.associationMode??'automatic';
 if(!['manual','automatic'].includes(mode))throw Error('Choose a settlement association mode.');
 const buildingId=Object.hasOwn(draft,'supportId')?draft.supportId:existing?.supportId??null;
 const support=buildingId==null?null:state.facilities.find(entity=>entity.id===buildingId&&entity.ownerId===ownerId&&
  geographicDefinitions.get(entity.definitionId)?.capabilities.includes('Worksite support'));
 if(buildingId!=null&&(!support||definition.category!=='worksite'))throw Error('Choose a supporting building belonging to the owner.');
 const activeSupport=support?.lifecycle==='established'?support:null;
 const region=draft.region??existing?.region;
 const rank=town=>world.geography?.accessCost?.(position,town.position)??distanceM(position,town.position,world.radius);
 const limits={...definition.limits,...world.geography?.limits?.(definition,ownerId,existing)};
 const distance=town=>farthestDistance((activeSupport??town).position,position,region,world.radius);
 const suitable=town=>!region||!limits.maxDistanceM||distance(town)<=limits.maxDistanceM+.001;
 const nearest=list=>list.reduce((best,town)=>!best||rank(town)<rank(best)?town:best,null);
 const settlement=mode==='manual'
  ?settlements.find(town=>town.id===(draft.settlementId??existing?.settlementId))
  :nearest(draft.complete?settlements.filter(suitable):settlements)??nearest(settlements);
 if(!settlement)throw Error('Choose a suitable settlement belonging to the facility owner.');
 const anchor=activeSupport??settlement;
 return {associationMode:mode,settlementId:settlement.id,supportId:support?.id??null,anchor,supportActive:Boolean(activeSupport),
  distanceM:distanceM(position,anchor.position,world.radius),
  farthestM:draft.complete&&region?distance(settlement):undefined,maxDistanceM:limits.maxDistanceM};
}

function updateAssociations(state,world,settlements,ownerId){
 return state.facilities.map(site=>{
  if(site.ownerId!==ownerId)return site;
  const next=association({...state,settlements},world,{...site,complete:true},site,geographicDefinitions.get(site.definitionId));
  if(next.farthestM>next.maxDistanceM+.001)throw Error('This correction would leave '+site.name+' beyond its permitted operating distance.');
  return next.settlementId===site.settlementId?site:{...site,settlementId:next.settlementId};
 });
}

export function inspectPlacement(state,input,world){
 const errors=[],result={errors};
 const existing=input.id?geographicEntity(state,input.id):null;
 const definition=geographicDefinitions.get(existing?.definitionId??input.definitionId);
 const ownerId=input.ownerId??existing?.ownerId??state.playerId;
 const position=Object.hasOwn(input,'position')?input.position:existing?.position;
 const region=input.region??existing?.region;
 const {cells,radius}=world;
 if(!geographicActions.has(input.type))errors.push('Unknown placement action.');
 if(!definition||definition.upcoming)errors.push('Choose an available geographic entity.');
 if(!state.nations.some(nation=>nation.id===ownerId))errors.push('Choose an existing owner.');
 if(input.type==='place-entity'?Boolean(input.id):!existing||existing.ownerId!==ownerId)
  errors.push('Only the owner can modify this entity.');
 if(input.type==='edit-worksite'&&definition?.category!=='worksite')errors.push('Select a worksite to edit its operating region.');
 if(input.type==='associate-entity'&&definition?.category==='settlement')errors.push('Select a facility to reassign.');
 if(input.type==='associate-entity'&&(input.position||input.region))errors.push('Change geometry using the placement tools.');
 if(input.type==='correct-entity'&&definition?.category==='worksite')errors.push('Use Edit operating region to move a worksite.');
 if(!validPosition(position))errors.push('Select a position on the globe.');
 if(input.name!==undefined&&!isName(input.name))errors.push('Enter a name of 1–60 characters.');
 if(!definition||errors.length)return result;
 const category=definition.category;
 if(input.type==='associate-entity')try{
  const link=association(state,world,{...input,position,ownerId,complete:true},existing,definition);
  if(link.farthestM>link.maxDistanceM+.001)errors.push('Part of the region is beyond the permitted operating distance.');
  return {...result,...link,cell:existing.cell,jurisdictionId:existing.jurisdictionId,extraterritorial:existing.extraterritorial};
 }catch(error){errors.push(error.message);return result;}
 const {row,terrain}=placementTerrain(cells,position),cell=cells.data.ids[row]??null;
 const jurisdictionId=state.owners[cell]??null;
 Object.assign(result,{cell,jurisdictionId,extraterritorial:jurisdictionId===null,terrain});
 if(jurisdictionId&&ownerId!==jurisdictionId)errors.push('This position lies in another nation’s territory.');
 if(existing?.capital&&jurisdictionId!==ownerId)errors.push('A capital must remain inside its nation’s territory.');
 if(category!=='worksite'&&terrain!==definition.terrain)errors.push('Choose suitable dry land away from water, glaciers and high peaks.');
 if(category!=='worksite'){
  const limit=world.geography?.correctionM?.[definition.id]??definition.correctionM;
  if(existing){
   result.displacementM=distanceM(existing.position,position,radius);
   if(existing.lifecycle==='established'){
    result.correctionM=limit;
    if(!existing.placementWarning&&existing.jurisdictionId!==jurisdictionId)
     errors.push('Permanent corrections must stay within the original jurisdiction.');
    if(distanceM(existing.anchorPosition,position,radius)>limit+.001)errors.push('Exceeds the permanent correction limit.');
   }
  }
  if(geographicEntities(state).some(entity=>entity.id!==existing?.id&&entityCategory(entity)!=='worksite'&&
    distanceM(entity.position,position,radius)<Math.max(definition.spacingM,geographicDefinitions.get(entity.definitionId)?.spacingM??0)))
   errors.push('This position is too close to an existing permanent entity.');
 }
 try{Object.assign(result,association(state,world,{...input,position,ownerId},existing,definition));}
 catch(error){errors.push(error.message);}
 if(category==='settlement'&&existing&&!errors.length)try{
  updateAssociations(state,world,state.settlements.map(town=>town.id===existing.id?{...town,position,placementWarning:null}:town),ownerId);
 }catch(error){errors.push(error.message);}
 if(category!=='worksite')return result;
 const limits={...definition.limits,...world.geography?.limits?.(definition,ownerId,existing)};
 result.permittedM2=limits.maxAreaM2;
 result.maxDistanceM=limits.maxDistanceM;
 if(!region){errors.push('Set an operating region.');return result;}
 try{
  const index=worksiteSpatial(world),query=index.shape(position,region);
  result.areaM2=query.areaM2;
  result.excessM2=Math.max(0,query.areaM2-limits.maxAreaM2);
  if(result.excessM2>.001)errors.push('The region exceeds the permitted operating area.');
  if(result.anchor){
   Object.assign(result,association(state,world,{...input,position,ownerId,complete:true},existing,definition));
   if(result.farthestM>limits.maxDistanceM+.001)errors.push('Part of the region is beyond the permitted operating distance.');
  }
  // Validation while drawing an oversized site does not query distant cells.
  if(errors.length)return result;
  const spatial=index.query(position,region);
  let coveredM2=0,foreign=false;
  for(const hit of spatial.intersections){
   const owner=state.owners[hit.cell];
   foreign ||= Boolean(owner&&owner!==ownerId);
   if(owner===ownerId)coveredM2+=hit.areaM2;
  }
  result.intersections=spatial.intersections;
  result.extraterritorial ||= spatial.area(spatial.parts)-coveredM2>.01;
  if(foreign)errors.push('The operating region overlaps another nation’s territory.');
  const {landM2,waterM2}=productiveArea(cells,position,spatial,radius);
  result.productiveM2=definition.terrain==='water'?waterM2:landM2;
  if(result.productiveM2<=.001)errors.push(definition.terrain==='water'?'Include accessible water in the operating region.':'Include suitable dry land in the operating region.');
  if(definition.deposit){
   if(!regionContains(spatial,position)||terrain!=='land'||!world.geography?.hasDeposit?.(definition.deposit,position,state))
    errors.push('Place the worksite marker on an accessible '+definition.deposit+' deposit inside the region.');
  }
 }catch(error){errors.push(error.message);}
 return result;
}

export function applyGeographicCommand(state,input,world,identify){
 const result=inspectPlacement(state,input,world);
 if(result.errors.length)throw Error(result.errors.join(' '));
 const existing=input.id?geographicEntity(state,input.id):null;
 const definition=geographicDefinitions.get(existing?.definitionId??input.definitionId);
 const [id,random]=existing?[existing.id,state.random]:identify(state.random);
 const ownerId=input.ownerId??existing?.ownerId??state.playerId;
 const position=(input.position??existing?.position).slice();
 const created=!existing;
 const {category}=definition;
 const entity={...existing,id,name:input.name?.trim()??existing?.name??definition.name,
  definitionId:definition.id,position,cell:result.cell,ownerId,jurisdictionId:result.jurisdictionId,
  extraterritorial:result.extraterritorial,establishedDay:existing?existing.establishedDay:category==='building'?null:state.day,
  lifecycle:existing?.lifecycle??(category==='building'?'planned':'established'),
  anchorPosition:(existing?.anchorPosition??position).slice()};
 delete entity.placementWarning;
 if(category==='settlement')Object.assign(entity,{stateId:ownerId,capital:existing?.capital??false,
  population:existing?.population??0,assigned:existing?.assigned??0,inventory:existing?.inventory??{}});
 else Object.assign(entity,{settlementId:result.settlementId,associationMode:result.associationMode,supportId:result.supportId});
 if(category==='worksite')entity.region=structuredClone(input.region??existing.region);
 const list=category==='settlement'?'settlements':'facilities';
 const action={
  'place-entity':category==='building'?'planned':'established',
  'correct-entity':'corrected',
  'edit-worksite':'updated its operating region',
  'associate-entity':'changed its associations'
 }[input.type];
 const settlements=list==='settlements'?(created?[...state.settlements,entity]:state.settlements.map(town=>town.id===id?entity:town)):state.settlements;
 let facilities=list==='facilities'?(created?[...state.facilities,entity]:state.facilities.map(site=>site.id===id?entity:site)):state.facilities;
 if(category==='settlement')facilities=updateAssociations(state,world,settlements,ownerId);
 return {...state,random,settlements,facilities,
  events:[...state.events,{type:input.type,day:state.day,entityId:id,ownerId,
   ...(existing?{previousPosition:existing.position,previousSettlementId:existing.settlementId??null,
    ...(existing.region?{previousRegion:existing.region}:{})}:{}),
   position,settlementId:entity.settlementId??null,...(entity.region?{region:entity.region}:{}),
   text:entity.name+' · '+action+'.'}]};
}

export function validGeographicState(state,world){
 const isCell=value=>value===null||Number.isSafeInteger(value)&&value>=0;
 const ids=new Set(),towns=new Map(state.settlements.map(town=>[town.id,town]));
 const owners=new Set(state.nations.map(nation=>nation.id));
 if(!Array.isArray(state.facilities))return false;
 for(const entity of geographicEntities(state)){
  if(!entity||!isName(entity.id)||!isName(entity.name)||ids.has(entity.id))return false;
  ids.add(entity.id);
  const category=entityCategory(entity),town=towns.has(entity.id);
  if(!category||geographicDefinitions.get(entity.definitionId).upcoming||
   (town?category!=='settlement':!['worksite','building'].includes(category))||
   !validPosition(entity.position)||!validPosition(entity.anchorPosition)||!owners.has(entity.ownerId)||
   !isCell(entity.cell)||entity.jurisdictionId!==null&&!owners.has(entity.jurisdictionId)||
   typeof entity.extraterritorial!=='boolean'||!['planned','established'].includes(entity.lifecycle)||
   (entity.lifecycle==='planned'?category!=='building'||entity.establishedDay!==null:!isDay(entity.establishedDay,state)))return false;
  if((state.owners[entity.cell]??null)!==entity.jurisdictionId||!entity.jurisdictionId&&!entity.extraterritorial||
   entity.jurisdictionId!==null&&entity.jurisdictionId!==entity.ownerId)return false;
  if(town&&(entity.ownerId!==entity.stateId||entity.cell===null||
    (entity.capital&&state.owners[entity.cell]!==entity.ownerId)))return false;
  if(entity.placementWarning!==undefined&&(typeof entity.placementWarning!=='string'||!town))return false;
  if(!town&&(towns.get(entity.settlementId)?.ownerId!==entity.ownerId||!['automatic','manual'].includes(entity.associationMode)))return false;
  if(entity.supportId!=null){
   const support=state.facilities.find(site=>site?.id===entity.supportId);
   if(category!=='worksite'||entityCategory(support??{})!=='building'||support.ownerId!==entity.ownerId||
    !geographicDefinitions.get(support.definitionId).capabilities.includes('Worksite support'))return false;
  }
  if(category==='worksite'){
   try{regionGeometry(entity.position,entity.region,world?.radius??10000000);}
   catch{return false;}
  }else if(entity.region!==undefined)return false;
  if(world&&world.cells.data.ids[world.cells.pick(...entity.position)]!==(entity.cell??undefined)&&!entity.placementWarning)return false;
 }
 return state.events.every(event=>!geographicActions.has(event.type)||
  ids.has(event.entityId)&&owners.has(event.ownerId)&&validPosition(event.position)&&
  (event.previousPosition===undefined||validPosition(event.previousPosition))&&
  (event.settlementId==null||towns.has(event.settlementId))&&
  (event.previousSettlementId==null||towns.has(event.previousSettlementId)));
}

export function settlementMetadata(town,day,jurisdictionId=town.stateId){
 return {...town,definitionId:'settlement',ownerId:town.stateId,jurisdictionId,extraterritorial:jurisdictionId==null,
  establishedDay:day,lifecycle:'established',anchorPosition:town.position.slice()};
}
