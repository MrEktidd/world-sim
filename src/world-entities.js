import {settlementFootprintTier} from './game-ui/settlement-footprint.js';
import {cohortTotal} from './simulation/demographics.js';
import {geographicDefinitions} from './definitions/geographic.js';
import {LAYER_TYPES} from './world/map-layers.js';
import {labelKey} from './politics-model.js';
import {visibleResources} from './resources/registry.js';
import {toGeographic} from './river-model.js';
import {ENTITY_NAMES} from './studio/model.js';
import {geographicId,readGeographicId} from './world/civilization.js';
import {ResolvedCells} from './world/territory.js';
import {AUTHORED_SETTLEMENT_ID,AFFILIATIONS} from './world/settlements.js';

function scaled(value, scale) {
 return Number.isFinite(value)&&value>=0&&Number.isFinite(scale)&&scale>0&&Number.isFinite(value*scale)?value*scale:null;
}
const numberOrMissing=value=>geographicId(value)?value:null;
const EMPTY=[];
const preferred=(patch,key,fallback)=>Object.hasOwn(patch,key)?patch[key]:fallback;
const flag=(record,key)=>record[key]==null?null:Boolean(record[key]);

export class WorldEntities {
 constructor(model,geography=[],authored=()=>null) {
  this.model=model;
  this.legacy=authored;
  this.importedGeography=new Map((model?.states??[]).map((record,index)=>[record.id,geography[index+1]]));
  this.radius=6371;
  this.update(null,{});
 }

 update(surface,data,goods,layers={},generation) {
  this.data=data;
  this.censusRevision=(this.censusRevision??0)+1;
  this.housingVisualRevision=(this.housingVisualRevision??0)+1;
  this.overrides=new Map((data.overrides??[]).map(record=>[record.id,record]));
  this.civilizations=new Map((data.civilizations??EMPTY).map(record=>[record.id,record]));
  this.burgs=new Map();
  const imported=surface?.cellData??null, rows=data.territory??EMPTY, mask=data.sourceMask??EMPTY;
  if(this.cells?.data!==imported)this.cells=new ResolvedCells(imported,rows,mask);
  else this.cells.update(rows,mask);
  this.states=new Map((this.cells.mask.has('state')?[]:this.model?.states??[]).map(record=>
   [record.id,this.resolveState(record.id,record)]));
  for(const key of this.civilizations.keys()){
   const [type,id]=key.split(':');
   if(type==='state'&&typeof readGeographicId(id)==='string')this.states.set(id,this.resolveState(id));
  }
  this.importedBurgs=new Map((this.cells.mask.has('burg')?[]:this.model?.burgs??[]).map(record=>[String(record.id),record]));
  const edits=new Map((data.settlements??[]).map(record=>[record.id,record]));
  this.removed=new Map();
  for(const [key,record] of this.importedBurgs)this.resolveSettlement(record.id,record,edits.get(key));
  for(const [id,edit] of edits){
   if(AUTHORED_SETTLEMENT_ID.test(id))this.resolveSettlement(id,null,edit);
  }
  this.byCell=null;
  this.settlements=new Map();
  this.capitals=new Map();
  for(const burg of this.burgs.values()){
   if(!this.settlements.has(burg.stateId))this.settlements.set(burg.stateId,[]);
   this.settlements.get(burg.stateId).push(burg);
   if(burg.capital&&this.states.has(burg.stateId)){
    const previous=this.capitals.get(burg.stateId);
    const score=this.capitalPriority(burg);
    if(!previous||score>this.capitalPriority(previous))this.capitals.set(burg.stateId,burg);
   }
  }
  for(const list of this.settlements.values()){
   for(const burg of list){
    if(burg.capital&&this.states.has(burg.stateId)&&this.capitals.get(burg.stateId)!==burg)burg.capital=false;
   }
   list.sort((a,b)=>(b.population??-1)-(a.population??-1)||a.name.localeCompare(b.name));
  }

  this.entries=new Map();
  const add=(type,id,name,record,{position=null,kind=ENTITY_NAMES[type],provenance='imported'}={})=>{
   const key=type+':'+id, override=this.override(key);
   const resolved=type==='burg'||this.civilizations.has(key)?name:override?.name??name;
   const related=override?.related??[];
   const entry={id:key,type,name:resolved,kind,position,record,related,provenance,override,
    alternateNames:[...new Set([name,record?.name,...(override?.alternateNames??[])].filter(value=>value&&value!==resolved))],
    properties:this.civilizations.get(key)?.properties??override?.properties??null,search:[name,record?.name,...(override?.alternateNames??[]),override?.notes].filter(Boolean).join(' ')};
   this.entries.set(key,entry);
   return entry;
  };
  for(const record of this.states.values()){
   const stats=this.cells.stats(record.id,this.radius);
   const first=this.cells.members?.get(record.id)?.values().next().value;
   record.area=stats?.area??record.area;
   record.position??=this.capital(record)?.position??this.cellPosition(first);
   add('state',record.id,record.source.fullName||record.name,record,{position:record.position,
    provenance:record.imported?'imported':'authored'});
  }
  for(const record of this.burgs.values())add('burg',record.id,record.name,record,{position:record.position,
   provenance:record.imported?'imported':'authored'});
  for(const record of data.facilities??[]){
   const definition=geographicDefinitions.get(record.definitionId);
   add(definition.category,record.id,record.name,record,{position:record.position,kind:definition.name,provenance:'campaign'});
  }
  const catalogs=this.cells.data?.catalogs;
  for(const [type,kind] of [['culture','cultures'],['religion','religions'],['province','provinces'],
   ['market','markets'],['route','routes'],['feature','features']]){
   if(this.cells.mask.has(type))continue;
   for(const record of catalogs?.[kind]??[]){
    if(record.i===0&&['culture','religion','province'].includes(type))continue;
    const resolved={...record,...this.civilizations.get(type+':'+record.i),id:record.i};
    add(type,record.i,resolved.name||ENTITY_NAMES[type]+' '+record.i,resolved,{position:this.cellPosition(this.cells.row(record.center??-1))});
   }
   for(const [id,name] of Object.entries(this.model?.[kind]??{})){
    if(!this.entries.has(type+':'+id)){
     const record={i:Number(id),name,...this.civilizations.get(type+':'+id),id:Number(id)};
     add(type,id,record.name,record);
    }
   }
  }
  for(const [key,record] of this.civilizations){
   const [type,id]=key.split(':');
   if(type==='state'||typeof readGeographicId(id)!=='string')continue;
   add(type,id,record.name,{...record,id,i:id},{position:record.position,provenance:'authored'});
  }
  this.layers=layers;
  for(const [kind,type] of Object.entries(LAYER_TYPES)){
   if(this.cells.mask.has(type))continue;
   for(const record of layers[kind]??[]){
    const catalog=this.entries.get(record.key)?.record;
    const name=record.name||catalog?.name||ENTITY_NAMES[type]+' '+record.id;
    const entry=add(type,record.id,name,record,{position:record.position});
    entry.search+=' '+[record.type,record.note,catalog?.name].filter(Boolean).join(' ');
   }
  }
  this.layerCells=null;
  this.refreshGeography(this.radius);
  for(const river of surface?.riverModel??[]){
   add('river',river.id,river.name,river,{position:toGeographic(river.nodes[Math.floor(river.nodes.length/2)])});
  }
  for(const place of data.places??[])add(place.type,place.id,place.name,place,{position:place.position,provenance:'authored'});
  for(const entity of data.entities??[])add('custom',entity.id,entity.name,entity,
   {position:entity.position,kind:entity.kind||'Entity',provenance:'authored'});
  for(const resource of visibleResources(generation))add('resource',resource.id,resource.name,resource,{provenance:'calculated'});
  const firstDeposit=new Map();
  for(const deposit of surface?.goods?.deposits??[]){
   const id=String(deposit.goodId);
   if(!firstDeposit.has(id))firstDeposit.set(id,deposit.position);
  }
  for(const good of goods?.values()??[]){
   const entry=add('good',good.id,good.name,good,{position:firstDeposit.get(good.id)??null});
   entry.search+=' deposit';
  }
 }

 // A monthly census changes attributes, not cell ownership or marker geometry.
 updateCampaignCensus(towns){
  let changed=false,housingChanged=false;
  for(const town of towns){
   const record=this.burgs.get(town.id);
   if(!record||record.cohorts===town.cohorts&&record.housing===town.housing)continue;
   const population=cohortTotal(town.cohorts);
   changed ||= population!==record.population;
   housingChanged ||= !record.imported&&settlementFootprintTier(record.housing)!==settlementFootprintTier(town.housing);
   Object.assign(record,{population,cohorts:town.cohorts,housing:town.housing});
   record.edit={...record.edit,population,cohorts:town.cohorts,housing:town.housing};
  }
  if(housingChanged)this.housingVisualRevision++;
  if(changed){
   this.censusRevision++;
   for(const list of this.settlements.values())list.sort((a,b)=>(b.population??-1)-(a.population??-1)||a.name.localeCompare(b.name));
  }
  return changed;
 }

 override(key){return this.overrides.get(key)??this.legacy(key);}
 entry(key){return this.entries.get(key);}
 key(place){return labelKey(place);}
 get(key){return this.entry(key)??null;}

 cellPosition(row){
  if(row==null||row<0||!this.cells.data)return null;
  const [lon,lat]=this.cells.data.centers.subarray(row*2,row*2+2);
  if(Number.isFinite(lon))return [lon,lat];
  const [west,south,east,north]=this.cells.data.bounds.subarray(row*4,row*4+4);
  return Number.isFinite(west)?[((west+east)/2+540)%360-180,(south+north)/2]:null;
 }

 resolveState(id,imported){
  const patch=this.civilizations.get('state:'+id);
  const source={...imported?.source,...patch};
  if(patch?.name)source.fullName=patch.name;
  for(const kind of ['culture','religion'])if(this.cells.mask.has(kind)&&!Object.hasOwn(patch??{},kind))delete source[kind];
  if(this.cells.mask.has('burg'))delete source.capital;
  return {...imported,id,imported,patch,source,
   name:patch?.shortName||patch?.name||imported?.name,
   position:patch?.position??imported?.position??null};
 }

 refreshGeography(radius){
  this.radius=radius;
  this.geography=new Map();
  this.dominance=new Map();
  const territorial=this.cells.layers.has('state');
  for(const [id,record] of this.states){
   const stats=this.cells.stats(id,radius);
   const previous=this.importedGeography.get(id);
   if(territorial||!record.imported||!previous){
    if(stats?.area)this.geography.set(id,{...stats,cellBased:true});
   }else if(previous)this.geography.set(id,{...previous,count:stats?.count,
    neighbours:new Set([...previous.neighbours].map(slot=>this.model?.states[slot-1]?.id).filter(Boolean))});
   if(!stats)continue;
   const dominant={};
   for(const kind of ['culture','religion']){
    let area=0;
    for(const [value,weight] of stats[kind]){
     if(weight>area){area=weight;dominant[kind]=value;}
    }
   }
   this.dominance.set(id,dominant);
  }
 }

 resolveSettlement(id,imported,edit={}) {
  const override=this.override('burg:'+id);
  const source=imported?.source??{};
  const cell=source.cell==null?-1:this.cells.row(source.cell);
  const sourcePopulation=this.cells.mask.has('population')?null:scaled(source.population,this.model?.populationScale);
  const population=preferred(edit,'population',override?.population??sourcePopulation);
  const record={id,imported,source,edit,sourcePopulation,population,
   populationSource:Object.hasOwn(edit,'population')||override?.population!=null?'authored':'imported',
   name:edit.name??override?.name??imported?.name,
   position:preferred(edit,'position',imported?.position??null),
   type:preferred(edit,'type',typeof source.type==='string'?source.type:null),
   capital:preferred(edit,'capital',imported?.capital??null),
   port:preferred(edit,'port',flag(source,'port')),walls:preferred(edit,'walls',flag(source,'walls')),
   notes:edit.notes??override?.notes??''};
  for(const [key,kind] of Object.entries(AFFILIATIONS)){
   record[key]=preferred(edit,key,numberOrMissing(this.cells.mask.has(kind)?0:imported?.[key]??this.cells.base(cell,kind)));
  }
  for(const key of ['definitionId','ownerId','jurisdictionId','establishedDay','lifecycle','cell','placementWarning','extraterritorial','cohorts','housing','rank','charter']){
   if(Object.hasOwn(edit,key))record[key]=edit[key];
  }
  (edit.deleted?this.removed:this.burgs).set(id,record);
 }

 capitalPriority(burg) {
  if(burg.edit.capital===true)return 2;
  return this.states.get(burg.stateId)?.source.capital===burg.id?1:0;
 }
 capital(state){return this.capitals.get(state.id);}

 populationDetails(place,sourceOnly=false) {
  const {type,record}=place;
  if(type==='burg')return sourceOnly?{value:record.sourcePopulation,provenance:'imported'}:
   {value:record.population,provenance:record.populationSource};
  const authored=type==='state'?record.patch:null;
  if(!sourceOnly&&authored?.populationMode==='unknown')return {value:null,provenance:'unknown'};
  if(!sourceOnly&&authored?.populationMode==='manual')return {value:authored.population,provenance:'authored'};
  const override=authored?.populationMode?null:this.override(this.key(place));
  if(!sourceOnly&&override?.population!=null)return {value:override.population,provenance:'authored'};
  if(type!=='state')return {value:null,provenance:'imported'};
  let rural=scaled(record.source.rural,this.model?.ruralPopulationScale);
  const changed=this.cells.layers.has('state')||this.cells.layers.has('population');
  const calculated=!sourceOnly&&(authored?.populationMode==='calculated'||override?.populationMode==='calculated'||
   !record.imported&&!authored?.populationMode);
  let urban=scaled(record.source.urban,this.model?.populationScale);
  if(calculated){
   if(changed||!record.imported)rural=this.cells.stats(record.id,this.radius)?.rural??null;

   const settlements=this.settlements.get(record.id)??[];
   urban=(this.cells.mask.has('burg')||this.model?.settlementCoverage!==false)&&settlements.every(burg=>burg.population!==null)?settlements.reduce((sum,burg)=>sum+burg.population,0):null;
  }
  if(!calculated&&this.cells.mask.has('population'))return {value:null,provenance:'unknown'};
  return {value:rural!==null&&urban!==null&&Number.isFinite(rural+urban)?rural+urban:null,
   rural,urban,provenance:calculated?'calculated':'imported'};
 }
 population(place,sourceOnly=false){return this.populationDetails(place,sourceOnly).value;}
 name(place,short=false){
  if(place.type!=='state')return place.record.name;
  const {record}=place;
  if(record.patch?.name)return short?record.name:record.patch.name;
  return this.override(this.key(place))?.name??(short?record.name:record.source.fullName||record.name);
 }
 affiliation(kind,id){
  const type={cultures:'culture',religions:'religion',provinces:'province'}[kind]??kind;
  return this.entry(type+':'+id)?.name??null;
 }

 layersAt(index){
  if(!this.layerCells){
   this.layerCells=new Map();
   const link=(id,record)=>{
    if(!this.layerCells.has(id))this.layerCells.set(id,[]);
    this.layerCells.get(id).push(record);
   };
   for(const zone of this.layers.zones??[])for(const id of zone.cells??[])link(id,zone);
   for(const marker of this.layers.markers??[]){
    const row=this.cells.pick(...marker.position);
    if(row>=0)link(this.cells.data.ids[row],marker);
   }
  }
  return this.layerCells.get(this.cells.data.ids[index])??EMPTY;
 }

 settlementsAt(index){
  if(!this.byCell){
   this.byCell=new Map();
   for(const burg of this.burgs.values()){
    const importedCell=burg.source.cell;
    const cell=importedCell!=null&&!Object.hasOwn(burg.edit,'position')?this.cells.row(importedCell):
     burg.position?this.cells.pick(...burg.position):-1;
    if(cell<0)continue;
    if(!this.byCell.has(cell))this.byCell.set(cell,[]);
    this.byCell.get(cell).push(burg);
   }
  }
  return this.byCell.get(index)??[];
 }

 references(key) {
  const records=this.data.articles??[];
  return records.filter(article=>article.entity===key).map(article=>article.id);
 }
}
