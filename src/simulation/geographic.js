import {developmentBuildingBlocker} from '../definitions/development.js';
import {cropKnows,cropSeed,cropYield,farmAreaLimit,farmCrop,maxPlotArea} from '../definitions/cultivation.js';
import {learnedKnowledge} from '../definitions/scenarios.js';
import {cropPlot,overlapFarm} from './crop-plot.js';
import {inventoryContainsGoods,inventoryId,inventoryRelocationError} from './inventory.js';
import {storageReach,worksiteDeliveryPlan} from './worksite-route.js';
import {cohortTotal} from './demographics.js';
import {eligibleResources,geographicDefinitions} from '../definitions/geographic.js';
import {placementTerrain,productiveArea} from '../world/geographic-terrain.js';
import {distanceM,farthestDistance,validPosition,regionGeometry,regionContains} from '../world/operating-region.js';
import {buildCellIndex,cellsInBounds} from '../world/cell-index.js';
import {capBounds} from '../world/operating-region.js';
import {cellRings} from '../world/cell-data.js';
import {angle,cross,dot,vector} from '../planet-model.js';
import {WorksiteSpatial} from '../world/worksite-spatial.js';

export const geographicActions=new Set(['place-entity','correct-entity','edit-worksite','associate-entity']);
const isName=name=>typeof name==='string'&&name.length<=60&&Boolean(name.trim());
const isDay=(day,state)=>Number.isSafeInteger(day)&&day>=0&&day<=state.day;
export const entityCategory=entity=>geographicDefinitions.get(entity.definitionId)?.category;
export const geographicEntities=state=>[...state.settlements,...state.facilities];
export const geographicEntity=(state,id)=>state.settlements.find(town=>town.id===id)??state.facilities.find(site=>site.id===id);
/** Names are metadata, not geometry. Do not revalidate a placement or reset
 * a worksite's haul, paid batch, active crop, inventory or labour to rename it. */
export function renameGeographicEntity(state,input){
 const entity=geographicEntity(state,input.id);
 if(!state.playerId||!entity||entity.ownerId!==state.playerId)throw Error('Only your own settlement or facility can be renamed.');
 if(!isName(input.name))throw Error('Enter a name of 1–60 characters.');
 const name=input.name.trim();
 if(name===entity.name)return state;
 const key=entityCategory(entity)==='settlement'?'settlements':'facilities';
 return {...state,[key]:state[key].map(row=>row===entity?{...entity,name}:row),
  events:[...state.events,{type:'rename-entity',day:state.day,entityId:entity.id,ownerId:entity.ownerId,
   previousName:entity.name,name,text:entity.name+' renamed to '+name+'.'}]};
}

const spatialCache=new WeakMap(),spacingCache=new WeakMap();
function nearbyPermanent(state,position,radius,reach){
 let index=spacingCache.get(state.facilities);
 if(index?.settlements!==state.settlements){
  const entities=geographicEntities(state).filter(entity=>entityCategory(entity)!=='worksite');
  const bounds=Float64Array.from(entities.flatMap(({position:[lon,lat]})=>[lon,lat,lon,lat]));
  index={settlements:state.settlements,entities,bounds,cells:buildCellIndex(bounds)};
  spacingCache.set(state.facilities,index);
 }
 return [...cellsInBounds(index.cells,index.bounds,capBounds(position,reach,radius))].map(i=>index.entities[i]);
}
const maxSpacing=Math.max(...[...geographicDefinitions.values()].map(def=>def.spacingM??0));

export function worksiteSpatial(world,resolutionM=world.geography?.resolutionM){
 const existing=spatialCache.get(world);
 if(existing?.data===world.cells.data&&existing.radius===world.radius&&existing.resolutionM===(resolutionM??100))return existing;
 const spatial=new WorksiteSpatial(world.cells.data,world.radius,{resolutionM});
 spatialCache.set(world,spatial);
 return spatial;
}

export const borderReportingRangeM=125000;

// Straight-line distance from an outside marker to its nearest owned cell
// edge. Measure only on demand, not during the simulation or while hovering.
export function distanceOutsideTerritory(state,world,ownerId,position){
 const {cells,radius}=world,{data}=cells;
 const row=cells.pick(...position);
 if(state.owners[data.ids[row]]===ownerId)return 0;
 const asVector=(lon,lat)=>vector({lon,lat});
 const centre=asVector(...position),bounds=capBounds(position,borderReportingRangeM,radius);
 let nearest=Infinity;
 for(const row of cellsInBounds(data.index,data.bounds,bounds)){
  if(state.owners[data.ids[row]]!==ownerId)continue;
  for(const ring of cellRings(data,row)){
   let a=asVector(ring.at(-2),ring.at(-1));
   for(let i=0;i<ring.length;i+=2){
    const b=asVector(ring[i],ring[i+1]),normal=cross(a,b),size=Math.hypot(...normal);
    nearest=Math.min(nearest,angle(centre,b));
    if(size>1e-12){
     const unit=normal.map(v=>v/size),tangent=cross(unit,a);
     const x=dot(centre,a),y=dot(centre,tangent),along=Math.atan2(y,x);
     if(along>0&&along<Math.atan2(size,dot(a,b)))
      nearest=Math.min(nearest,Math.atan2(Math.abs(dot(centre,unit)),Math.hypot(x,y)));
    }
    a=b;
   }
  }
 }
 const metres=nearest*radius*1000;
 return metres<=borderReportingRangeM?metres:null;
}

export function operatingLimits(world,definition,ownerId,existing,state){
 const configured=world.geography?.limits?.(definition,ownerId,existing);
 const limits={...definition.limits,...configured};
 if(definition.cultivation&&state){
  const allowed=farmAreaLimit(state.nations.find(nation=>nation.id===ownerId));
  limits.maxAreaM2=Math.min(allowed,configured?.maxAreaM2??allowed);
 }
 return limits;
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
 const limits=operatingLimits(world,definition,ownerId,existing,state);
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

function updateAssociations(state,world,settlements,ownerId,affected=()=>true){
 return state.facilities.map(site=>{
  if(site.ownerId!==ownerId||!affected(site))return site;
  const inventory=state.inventories?.[inventoryId(site.id)];
  const retainsAssociation=state.assignments?.[site.id]||fundedJob(site)||inventory&&inventoryContainsGoods(inventory);
  const mode=retainsAssociation&&site.settlementId?'manual':site.associationMode;
  const next=association({...state,settlements},world,{...site,associationMode:mode,complete:true},site,geographicDefinitions.get(site.definitionId));
  if(next.farthestM>next.maxDistanceM+.001)throw Error('This correction would leave '+site.name+' beyond its permitted operating distance.');
  return next.settlementId===site.settlementId?site:{...site,settlementId:next.settlementId};
 });
}

function representativeSamples(samples,limit=192){
 if(samples.length<=limit)return samples;
 const groups=Map.groupBy(samples,sample=>sample.habitat);
 return [...groups.values()].flatMap(group=>{
  const pieces=Math.min(group.length,Math.max(4,Math.round(limit*group.length/samples.length)));
  const total=group.reduce((sum,sample)=>sum+sample.areaKm2,0),step=total/pieces;
  let i=0,edge=group[0].areaKm2;
  return Array.from({length:pieces},(_,j)=>{
   while(i+1<group.length&&edge<(j+.5)*step)edge+=group[++i].areaKm2;
   return {...group[i],areaKm2:step};
  });
 });
}

const surveys=new WeakMap();
export function worksiteResources(state,world,definition,position,region){
 const catalog=eligibleResources(definition);
 if(!catalog.length||!world.geography?.survey)return [];
 const geometry=worksiteSpatial(world,state.stockResolutionM).query(position,region);
 const terrain=productiveArea(world.cells,position,geometry,world.radius);
 let cache=surveys.get(terrain);
 if(cache?.stocks!==state.stocks||cache?.day!==state.day&&Object.keys(state.stockRecovery??{}).length){
  cache={stocks:state.stocks,day:state.day,reports:new Map()};
  surveys.set(terrain,cache);
 }
 if(cache.reports.has(definition.id))return cache.reports.get(definition.id);
 const [west,south,east,north]=geometry.bounds;
 const samples=terrain.samples.filter(sample=>sample.terrain===definition.terrain);
 const reports=world.geography.survey(state,representativeSamples(samples),{
  ids:new Set(catalog.map(resource=>resource.id)),aquatic:definition.terrain==='water',
  localStocks:geometry.areaM2<=4*state.stockResolutionM**2,
  contains:({lon,lat})=>regionContains(geometry,[lon,lat]),
  intersects:tile=>tile.south<=north&&tile.south+tile.height>=south&&
   Math.abs(((tile.lon-(west+east)/2+540)%360)-180)<=(east-west+tile.width)/2
 });
 const byId=new Map(reports.map(row=>[row.id,row]));
 const rows=catalog.map(resource=>{
  const result=byId.get(resource.id),medium=resource.components.habitat?.medium;
  const suitable=samples.some(sample=>medium==='fresh'?['lake','river'].includes(sample.habitat):
   medium==='sea'?['ocean','coast'].includes(sample.habitat):sample.terrain==='land');
  const status=!suitable?'Unsuitable':!result?'Absent':result.quantity<=0?'Depleted':
   result.suitability<.35||result.quantity<result.carryingCapacity*.25?'Scarce':'Abundant';
  return {id:resource.id,name:resource.name,unit:result?.unit??resource.components.quantity?.unit??resource.unit,
   quantity:result?.quantity??0,status};
 });
 cache.reports.set(definition.id,rows);
 return rows;
}

function fundedJob(site){
 return Boolean(site?.batch||site?.construction?.phase==='building'||site?.construction?.holds?.length);
}

// Passage permits temporary gathering and hunting, never permanent
// structures or cultivation. The host retains jurisdiction.
function hasPassage(state,ownerId,host,definition){
 return ownerId===state.playerId&&definition.category==='worksite'&&!definition.cultivation&&
  state.council?.relations[host]?.access===true;
}
export function inspectPlacement(state,input,world,{geometryOnly=false,farmSurvey=false,skipDelivery=false}={}){
 const errors=[],warnings=[],result={errors,warnings};
 const existing=input.id?geographicEntity(state,input.id):null;
 const definition=geographicDefinitions.get(existing?.definitionId??input.definitionId);
 const ownerId=input.ownerId??existing?.ownerId??state.playerId;
 const position=Object.hasOwn(input,'position')?input.position:existing?.position;
 const region=input.region??existing?.region;
 const {cells,radius}=world;
 const inspectDelivery=()=>{
  if(geometryOnly||skipDelivery||definition?.category!=='worksite'||errors.length||!result.settlementId)return;
  if(definition.planningOnly){
   warnings.push('Planned only: this worksite cannot hire workers or produce goods yet.');
   return;
  }
  const town=state.settlements.find(candidate=>candidate.id===result.settlementId);
  const site={id:existing?.id,ownerId,definitionId:definition.id,position,region,
   settlementId:result.settlementId,lifecycle:'established'};
  result.deliveryPlan=worksiteDeliveryPlan(state,world,site,town);
  if(result.deliveryPlan.kind==='no-land-trail')
   warnings.push('No usable land trail to the supporting settlement. Harvest will stay at this worksite.');
  else if(!result.deliveryPlan.hours)
   warnings.push('Outside delivery range. Harvest will stay at this worksite.');
 };
 const nation=state.nations.find(nation=>nation.id===ownerId);
 if(!geographicActions.has(input.type))errors.push('Unknown placement action.');
 if(!definition||definition.upcoming)errors.push('Choose an available geographic entity.');
 if(!nation)errors.push('Choose an existing owner.');
 if(input.type==='place-entity'?Boolean(input.id):!existing||existing.ownerId!==ownerId)
  errors.push('Only the owner can modify this entity.');
 if(input.type==='edit-worksite'&&definition?.category!=='worksite')errors.push('Select a worksite to edit its operating region.');
 if(input.type==='associate-entity'&&definition?.category==='settlement')errors.push('Select a facility to reassign.');
 if(input.type==='associate-entity'&&(input.position||input.region))errors.push('Change geometry using the placement tools.');
 if(input.type==='correct-entity'&&definition?.category==='worksite')errors.push('Use Edit operating region to move a worksite.');
 if(!validPosition(position))errors.push('Select a position on the globe.');
 if(input.name!==undefined&&!isName(input.name))errors.push('Enter a name of 1–60 characters.');
 const developmentLock=developmentBuildingBlocker(definition,nation);
 if(developmentLock&&input.type==='place-entity')errors.push(developmentLock+' before placing this building.');
 const gate=definition?.placementKnowledge;
 if(gate&&input.type==='place-entity'&&!nation?.knowledge.includes(gate))
  errors.push('Research '+learnedKnowledge.get(gate).name+' before placing '+(definition.cultivation?'a farm':'a '+definition.name.toLowerCase())+'.');
 if(definition?.construction&&definition.technology.some(id=>!nation?.knowledge.includes(id)))
  errors.push('The owner is missing required building knowledge.');
 if(!definition||errors.length)return result;
 const category=definition.category;
 const targets=input.resourceTargets??existing?.resourceTargets??[];
 if(!Array.isArray(targets)||new Set(targets).size!==targets.length||
  targets.some(id=>!eligibleResources(definition).some(resource=>resource.id===id)))
  errors.push('Choose resources eligible for this worksite.');
 if(input.type==='associate-entity')try{
  const link=association(state,world,{...input,position,ownerId,complete:true},existing,definition);
  if(link.farthestM>link.maxDistanceM+.001)errors.push('Part of the region is beyond the permitted operating distance.');
  const restriction=inventoryRelocationError(state.inventories?.[inventoryId(existing.id)],existing,{...existing,settlementId:link.settlementId});
  if(restriction)errors.push(restriction);
  if(fundedJob(existing)&&link.settlementId!==existing.settlementId)errors.push('Finish the funded job before changing settlements.');
  if(definition.construction&&storageReach(link.anchor,position,radius)>state.logistics.localStorageM)
   errors.push('Choose a supporting settlement within local storage range.');
  Object.assign(result,link,{cell:existing.cell,jurisdictionId:existing.jurisdictionId,extraterritorial:existing.extraterritorial});
  inspectDelivery();
  return result;
 }catch(error){errors.push(error.message);return result;}
 const {row,terrain}=placementTerrain(cells,position),cell=cells.data.ids[row]??null;
 const jurisdictionId=state.owners[cell]??null;
 Object.assign(result,{cell,jurisdictionId,extraterritorial:jurisdictionId===null,terrain});
 if(jurisdictionId&&ownerId!==jurisdictionId&&!hasPassage(state,ownerId,jurisdictionId,definition))errors.push('This position lies in another nation’s territory.');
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
  if(nearbyPermanent(state,position,radius,maxSpacing).some(entity=>entity.id!==existing?.id&&
    distanceM(entity.position,position,radius)<Math.max(definition.spacingM,geographicDefinitions.get(entity.definitionId)?.spacingM??0)))
   errors.push('This position is too close to an existing permanent entity.');
 }
 try{Object.assign(result,association(state,world,{...input,position,ownerId},existing,definition));}
 catch(error){errors.push(error.message);}
 if(definition.construction&&result.anchor&&storageReach(result.anchor,position,radius)>state.logistics.localStorageM)
  errors.push('Place this building within local storage range of its supporting settlement.');
 if(existing){
  if(state.farmCycles?.[existing.id]&&input.type==='edit-worksite'&&
    JSON.stringify([position,region])!==JSON.stringify([existing.position,existing.region]))
   errors.push('Harvest or clear the active crop before moving or resizing this farm.');
  if(fundedJob(existing)&&result.settlementId!==existing.settlementId)errors.push('Finish the funded job before changing settlements.');
  const restriction=inventoryRelocationError(state.inventories?.[inventoryId(existing.id)],existing,{
   ...existing,position,settlementId:result.settlementId??existing.settlementId
  });
  if(restriction)errors.push(restriction);
 }
 if(category==='settlement'&&existing&&!errors.length)try{
  updateAssociations(state,world,state.settlements.map(town=>town.id===existing.id?{...town,position,placementWarning:null}:town),ownerId);
 }catch(error){errors.push(error.message);}
 if(category==='building'&&existing&&!errors.length)try{
  const facilities=state.facilities.map(site=>site.id===existing.id?{...site,position}:site);
  updateAssociations({...state,facilities},world,state.settlements,ownerId,site=>site.supportId===existing.id);
 }catch(error){errors.push(error.message);}
 if(category!=='worksite')return result;
 const limits=operatingLimits(world,definition,ownerId,existing,state);
 result.permittedM2=limits.maxAreaM2;
 result.maxDistanceM=limits.maxDistanceM;
 if(!region){errors.push('Set an operating region.');return result;}
 try{
  const index=worksiteSpatial(world,state.stockResolutionM),query=index.shape(position,region);
  result.areaM2=query.areaM2;
  result.geometry=query;
  result.excessM2=Math.max(0,query.areaM2-limits.maxAreaM2);
  if(result.excessM2>.001)errors.push('The region exceeds the permitted operating area.');
  if(result.anchor){
   Object.assign(result,association(state,world,{...input,position,ownerId,complete:true},existing,definition));
   if(result.farthestM>limits.maxDistanceM+.001)errors.push('Part of the region is beyond the permitted operating distance.');
  }
  // Validation while drawing an oversized site does not query distant cells.
  if(errors.length||geometryOnly)return result;
  const spatial=index.query(position,region);
  let coveredM2=0,foreign=false;
  for(const hit of spatial.intersections){
   const owner=state.owners[hit.cell];
   foreign ||= Boolean(owner&&owner!==ownerId&&!hasPassage(state,ownerId,owner,definition));
   if(owner===ownerId)coveredM2+=hit.areaM2;
  }
  result.intersections=spatial.intersections;
  result.extraterritorial ||= spatial.area(spatial.parts)-coveredM2>.01;
  if(foreign)errors.push('The operating region overlaps another nation’s territory.');
  const productive=productiveArea(cells,position,spatial,radius);
 const {landM2,waterM2}=productive;
 if(definition.cultivation){
  const crop=farmCrop(existing,input.cropId);
  if(!crop){errors.push('Choose a valid crop.');return result;}
  result.cropPlot=cropPlot(cells,position,spatial,productive,crop,limits.maxAreaM2);
  if(terrain!=='land'||!result.cropPlot.valid)errors.push('Choose suitable dry land for '+crop.name+' (at least '+crop.minAreaM2+' m²).');
  if(!farmSurvey&&!errors.length&&state.facilities.some(site=>site.id!==existing?.id&&site.definitionId==='farm'&&
    overlapFarm(position,region,site,radius,spatial)))errors.push('Farms cannot overlap. Choose a different plot.');
 }
  result.productiveM2=definition.terrain==='water'?waterM2:landM2;
  if(result.productiveM2<=.001)errors.push(definition.terrain==='water'?'Include accessible water in the operating region.':'Include suitable dry land in the operating region.');
  if(definition.requiresDeposit){
   const available=targets.length?targets:eligibleResources(definition).map(resource=>resource.id);
   if(!regionContains(spatial,position)||terrain!=='land'||
    !available.some(id=>world.geography?.hasDeposit?.(id,position,state)))
    errors.push('Place the worksite marker on an accessible stone deposit inside the region.');
  }
 }catch(error){errors.push(error.message);}
 inspectDelivery();
 return result;
}

export const farmPotential=({yield:amount,plantHours,harvestHours})=>({yield:amount,plantHours,harvestHours});

export function applyGeographicCommand(state,input,world,identify){
 const result=inspectPlacement(state,input,world);
 if(result.errors.length)throw Error(result.errors.join(' '));
 if(input.cropId!==undefined)throw Error('Choose crops in the farm inspector.');
 const existing=input.id?geographicEntity(state,input.id):null;
 const definition=geographicDefinitions.get(existing?.definitionId??input.definitionId);
 const [id,random]=existing?[existing.id,state.random]:identify(state.random);
 const ownerId=input.ownerId??existing?.ownerId??state.playerId;
 const position=(input.position??existing?.position).slice();
 const created=!existing;
 const {category}=definition;
 const planned=category==='building'&&definition.activation!=='immediate';
 const entity={...existing,id,name:input.name?.trim()??existing?.name??definition.name,
  definitionId:definition.id,position,cell:result.cell,ownerId,jurisdictionId:result.jurisdictionId,
  extraterritorial:result.extraterritorial,establishedDay:existing?existing.establishedDay:planned?null:state.day,
  lifecycle:existing?.lifecycle??(planned?'planned':'established'),
  anchorPosition:(existing?.anchorPosition??position).slice()};
 delete entity.placementWarning;
 if(category==='settlement')Object.assign(entity,{stateId:ownerId,capital:existing?.capital??false,
  cohorts:existing?.cohorts??{},housing:existing?.housing??0,rank:existing?.rank??'Encampment',
  ...(existing?.rankReview?{rankReview:existing.rankReview}:{})});
 else Object.assign(entity,{settlementId:result.settlementId,associationMode:result.associationMode,supportId:result.supportId});
 if(created&&definition.construction)entity.construction={phase:'plan',hours:0,holds:[]};
 if(category==='worksite'){
  entity.region=structuredClone(input.region??existing.region);
  if(result.cropPlot)entity.farming={cropId:result.cropPlot.cropId,seed:result.cropPlot.seed,
   protectSeed:existing?.farming?.protectSeed??true,repeat:existing?.farming?.repeat??false,potential:farmPotential(result.cropPlot)};
  entity.resourceTargets=definition.cultivation?[]:[...(input.resourceTargets??existing?.resourceTargets??[])];
 }
 const list=category==='settlement'?'settlements':'facilities';
 const action={
  'place-entity':planned?'planned':'established',
  'correct-entity':'corrected',
  'edit-worksite':'updated its operating region',
  'associate-entity':'changed its associations'
 }[input.type];
 const settlements=list==='settlements'?(created?[...state.settlements,entity]:state.settlements.map(town=>town.id===id?entity:town)):state.settlements;
 let facilities=list==='facilities'?(created?[...state.facilities,entity]:state.facilities.map(site=>site.id===id?entity:site)):state.facilities;
 if(category==='settlement')facilities=updateAssociations(state,world,settlements,ownerId);
 return {...state,random,settlements,facilities,
  events:[...state.events,{type:input.type,day:state.day,entityId:id,ownerId,
   ...(existing?{previousPosition:existing.position,previousSettlementId:existing.settlementId??null,previousSupportId:existing.supportId??null,
    ...(existing.region?{previousRegion:existing.region}:{})}:{}),
   position,settlementId:entity.settlementId??null,supportId:entity.supportId??null,...(entity.resourceTargets?{resourceTargets:entity.resourceTargets}:{}),...(entity.region?{region:entity.region}:{}),
   text:entity.name+' · '+action+'.'}]};
}

export function removalLabel(entity){
 if(entity.capital)return null;
 if(entityCategory(entity)==='settlement'){
  return !cohortTotal(entity.cohorts??{})?'Cancel settlement':null;
 }
 if(entity.region)return 'Remove worksite';
 return entity.lifecycle==='planned'&&entity.construction?.phase!=='building'?'Cancel building plan':null;
}

export function removeEntity(state,input,world){
 const entity=geographicEntity(state,input.id),ownerId=input.ownerId??state.playerId;
 if(!entity||entity.ownerId!==ownerId||!removalLabel(entity))throw Error('This entity cannot be removed.');
 const restriction=inventoryRelocationError(state.inventories?.[inventoryId(entity.id)],entity,null);
 if(restriction)throw Error(restriction);
 if(state.research?.[ownerId]?.project?.settlementId===entity.id)
  throw Error('Cancel or switch this settlement’s research project before removing it.');
 if(fundedJob({construction:entity.housingProject})||state.facilities.some(site=>site.settlementId===entity.id&&fundedJob(site)))
  throw Error('Finish or cancel this settlement’s funded jobs before removing it.');
 const settlements=state.settlements.filter(town=>town.id!==entity.id);
 const affected=site=>site.settlementId===entity.id||site.supportId===entity.id;
 const changed=new Set();
 const facilities=state.facilities.filter(site=>site.id!==entity.id).map(site=>{
  if(!affected(site))return site;
  changed.add(site.id);
  return {...site,...(site.settlementId===entity.id?{associationMode:'automatic',settlementId:null}:{}),
   ...(site.supportId===entity.id?{supportId:null}:{})};
 });
 const next=updateAssociations({...state,facilities},world,settlements,ownerId,site=>changed.has(site.id));
 let {foodOutlook}=state;
 if(foodOutlook?.[entity.id]){foodOutlook={...foodOutlook};delete foodOutlook[entity.id];}
 const meals={...state.meals},foodDeliveries={...state.foodDeliveries};
 delete meals[entity.id];
 delete foodDeliveries[entity.id];
 return {...state,settlements,meals,foodDeliveries,foodOutlook,facilities:next,removedEntities:[...state.removedEntities,
  {id:entity.id,name:entity.name,definitionId:entity.definitionId,removedDay:state.day}],
  events:[...state.events,{type:'remove-entity',day:state.day,entityId:entity.id,ownerId,position:entity.position,
   text:entity.name+' · '+(entity.region?'removed.':'placement cancelled.')}]};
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
   entity.jurisdictionId!==null&&entity.jurisdictionId!==entity.ownerId&&
   !hasPassage(state,entity.ownerId,entity.jurisdictionId,geographicDefinitions.get(entity.definitionId)))return false;
  if(town&&(entity.ownerId!==entity.stateId||entity.cell===null||
    (entity.capital&&state.owners[entity.cell]!==entity.ownerId)))return false;
  if(entity.placementWarning!==undefined&&(typeof entity.placementWarning!=='string'||!town))return false;
  if(!town&&(towns.get(entity.settlementId)?.ownerId!==entity.ownerId||!['automatic','manual'].includes(entity.associationMode)))return false;
  if(entity.supportId!=null){
   const support=state.facilities.find(site=>site?.id===entity.supportId);
   if(category!=='worksite'||entityCategory(support??{})!=='building'||support.ownerId!==entity.ownerId||
    !geographicDefinitions.get(support.definitionId).capabilities.includes('Worksite support'))return false;
  }
  if(entity.farming!==undefined){
   const crop=farmCrop(entity,entity.farming?.cropId);
   const limit=crop&&maxPlotArea(crop,farmAreaLimit(state.nations.find(nation=>nation.id===entity.ownerId)));
   const potential=entity.farming?.potential;
   if(potential!==undefined&&(!potential||!crop||!Number.isSafeInteger(potential.yield)||potential.yield<1||
    potential.yield>cropYield(crop,limit)||!Number.isSafeInteger(potential.plantHours)||potential.plantHours<crop.minPlantHours||
    potential.plantHours>Math.ceil(limit/10000*crop.plantHoursPerHa)||
    !Number.isSafeInteger(potential.harvestHours)||potential.harvestHours<crop.minHarvestHours||
    potential.harvestHours>Math.ceil(limit/10000*crop.harvestHoursPerHa)))return false;
   if(entity.definitionId!=='farm'||!crop||entity.farming?.cropId!==crop.id||
    !cropKnows(state,entity,crop)||!Number.isSafeInteger(entity.farming.seed)||
    entity.farming.seed<1||entity.farming.seed>cropSeed(crop,limit)||
    typeof entity.farming.protectSeed!=='boolean'||typeof entity.farming.repeat!=='boolean')return false;
  }
  if(category==='worksite'){
   const targets=entity.resourceTargets??[];
   const eligible=eligibleResources(geographicDefinitions.get(entity.definitionId));
   if(!Array.isArray(targets)||new Set(targets).size!==targets.length||targets.some(id=>!eligible.some(resource=>resource.id===id)))return false;
   try{
    const geometry=regionGeometry(entity.position,entity.region,world?.radius??10000000);
    if(world&&geographicDefinitions.get(entity.definitionId).cultivation&&
     geometry.areaM2>operatingLimits(world,geographicDefinitions.get(entity.definitionId),entity.ownerId,entity,state).maxAreaM2+.001)return false;
   }
   catch{return false;}
  }else if(entity.region!==undefined)return false;
  if(world&&world.cells.data.ids[world.cells.pick(...entity.position)]!==(entity.cell??undefined)&&!entity.placementWarning)return false;
 }
 if(!Array.isArray(state.removedEntities))return false;
 const removed=new Map();
 for(const entry of state.removedEntities){
  if(!entry||!isName(entry.id)||!isName(entry.name)||!geographicDefinitions.has(entry.definitionId)||
   ids.has(entry.id)||removed.has(entry.id)||!isDay(entry.removedDay,state))return false;
  removed.set(entry.id,entry);
 }
 const historicalTown=id=>towns.has(id)||removed.get(id)?.definitionId==='settlement';
 return state.events.every(event=>!(geographicActions.has(event.type)||event.type==='remove-entity')||
  (ids.has(event.entityId)||removed.has(event.entityId))&&owners.has(event.ownerId)&&validPosition(event.position)&&
  (event.previousPosition===undefined||validPosition(event.previousPosition))&&
  (event.settlementId==null||historicalTown(event.settlementId))&&
  (event.previousSettlementId==null||historicalTown(event.previousSettlementId)));
}

export function settlementMetadata(town,day,jurisdictionId=town.stateId){
 return {...town,definitionId:'settlement',ownerId:town.stateId,jurisdictionId,extraterritorial:jurisdictionId==null,
  establishedDay:day,lifecycle:'established',anchorPosition:town.position.slice()};
}
