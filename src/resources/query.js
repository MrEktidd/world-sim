import {ruleKey} from '../resource-rules.js';
import {DEFAULT_STOCK_RESOLUTION_M,stockKey,stockResolution,stockTile,accessibleFraction,stockFraction,stockResolutionFor,poolStockKey} from './stocks.js';
import {visibleResources} from './registry.js';
import {renewableProducts} from '../definitions/extraction.js';
import {occurrenceSampler} from './ecology.js';
import {depositSampler} from '../resource-model.js';
import {wrap,sample} from '../geo.js';
import {riversNear} from './waterways.js';
import {visitLakeArea} from '../world/hydrology.js';

const rad=Math.PI/180;
const golden=Math.PI*(3-Math.sqrt(5));
export {stockKey,validStocks} from './stocks.js';
export function distanceKm(a,b,radius){
 const sin=Math.sin((b.lat-a.lat)*rad/2),east=Math.sin(wrap(b.lon-a.lon)*rad/2);
 return 2*radius*Math.asin(Math.sqrt(Math.min(1,sin*sin+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*east*east)));
}
function destination({lon,lat},angle,bearing){
 const phi=lat*rad;
 const next=Math.asin(Math.sin(phi)*Math.cos(angle)+Math.cos(phi)*Math.sin(angle)*Math.cos(bearing));
 return {lat:next/rad,lon:wrap(lon+Math.atan2(Math.sin(bearing)*Math.sin(angle)*Math.cos(phi),Math.cos(angle)-Math.sin(phi)*Math.sin(next))/rad)};
}
export class ResourceQuery {
 constructor(surface,generation,stocks={},coast,resolutionM=DEFAULT_STOCK_RESOLUTION_M){
  this.resolutionM=resolutionM;
  this.surface=surface;
  this.radius=surface.planet?.radiusKm||6371;
  this.stocks=stocks;
  this.coast=coast;
  this.entries=[];
  this.setStocks(stocks);
  this.setGeneration(generation);
 }
 setStocks(stocks={},renewal={},day=0,stockModel){
  Object.assign(this,{stocks,renewal,day,stockModel});
 }
 fraction(key,id,legacy,pooled=poolStockKey(key,this.stockModel)){
  return stockFraction(this.stocks,this.renewal,this.day,key,id,legacy,pooled);
 }
 availability(key,id){
  const resource=this.byId.get(id)?.resource;
  if(!resource)return 1;
  const product=renewableProducts.get(id);
  const full=accessibleFraction(resource,1);
  const natural=this.fraction(key,id);
  return full?accessibleFraction(resource,natural,product?this.fraction(key,product):1)/full:natural;
 }
 setGeneration(generation){
  const previous=new Map(this.entries.map(entry=>[entry.resource.id,entry]));
  this.entries=visibleResources(generation).flatMap(resource=>{
   const {id,kind,group}=resource,signature=ruleKey(generation,id,kind,group);
   const cached=previous.get(id);
   if(cached?.signature===signature)return [cached];
   const at=kind==='wild'?occurrenceSampler(this.surface,resource,generation):
    depositSampler(this.surface,resource,generation,this.coast);
   return at?[{resource,at,signature}]:[];
  });
  this.byId=new Map(this.entries.map(entry=>[entry.resource.id,entry]));
  if(this.entries.length!==previous.size||this.entries.some(entry=>previous.get(entry.resource.id)!==entry))
   this.revision={};
 }
 stockAt({lon,lat},resourceId){
  const resolution=resourceId?stockResolutionFor(resourceId,this.resolutionM,this.stockModel):this.resolutionM;
  const id=stockKey(lon,lat,this.radius,resolution);
  return {id,...stockTile(id,this.radius)};
 }
 point({lon,lat},{aquatic=false,river,ignoreStocks=false,ids,legacyOnly=false,compareLegacy=false}={}){
  let fineKey,poolKey,legacy;
  const entries=ids?[...ids].map(id=>this.byId.get(id)).filter(Boolean):this.entries;
  const rows=[];
  for(const {resource,at} of entries){
   const medium=resource.components.habitat?.medium;
   if(aquatic&&!['sea','fresh'].includes(medium))continue;
   const value=at(lon,lat,{river});
   if(!value||!value.potential)continue;
   const resolution=stockResolutionFor(resource.id,this.resolutionM,this.stockModel);
   const pooled=resolution!==this.resolutionM;
   const key=pooled?(poolKey??=stockKey(lon,lat,this.radius,resolution)):(fineKey??=stockKey(lon,lat,this.radius,resolution));
   const legacyKey=pooled||ignoreStocks?undefined:(legacy??=stockKey(lon,lat));
   const model=resource.components.quantity??{density:resource.components.geology?.reserveDensity??45000,unit:'t',fraction:.25};
   const reference=value.reference??1;
   const older=this.stocks[legacyKey]?.[resource.id]??1;
   const natural=ignoreStocks?1:legacyOnly?older:this.fraction(key,resource.id,legacyKey,pooled);
   const productKey=renewableProducts.get(resource.id);
   const product=ignoreStocks||legacyOnly||!productKey?1:this.fraction(key,productKey,undefined,pooled);
   const current=value.current*natural;
   const initialDensity=value.current/reference*model.density;
   const density=initialDensity*natural;
   rows.push({...value,id:resource.id,name:resource.name,current,procedural:value.current,initialDensity,stockKey:key,characteristics:resource.components,
    abundanceUnit:resource.unit,density,capacityDensity:value.potential/reference*model.density,
    extractableDensity:initialDensity*accessibleFraction(resource,natural,product),
    initialExtractableDensity:initialDensity*accessibleFraction(resource,1),
    ...(compareLegacy?{legacyDensity:initialDensity*older,legacyExtractableDensity:initialDensity*accessibleFraction(resource,older)}:{}),
    geologicalDensity:resource.kind==='deposit'?density:null,unit:model.unit,concentration:resource.kind==='deposit'?current:null});
  }
  return rows;
 }
 within(center,km,{samples=km<=2?512:128,aquatic=false,includeStocks=km<=2}={}){
  if(!Number.isFinite(km)||km<=0||!Number.isInteger(samples)||samples<1||samples>4096)throw Error('Invalid catchment');
  const angle=Math.min(Math.PI,km/this.radius);
  const area=4*Math.PI*this.radius**2*Math.sin(angle/2)**2;
  const {accumulate,results,adjust}=this.estimator(aquatic,includeStocks);
  for(let i=0;i<samples;i++){
   const point=destination(center,2*Math.asin(Math.sin(angle/2)*Math.sqrt((i+.5)/samples)),i*golden);
   const cell=sample(this.surface,point.lon,point.lat);
   // Generated lakes and rivers are integrated from their own geometry.
   const smallLake=cell.generatedLake&&cell.generatedLake.major*rad*this.radius<=km;
   if(!smallLake&&(!aquatic||cell.type!==1))accumulate(point,area/samples,cell.type===1?'land':null,undefined,km>.25);
  }
  for(const lake of this.surface.hydrology?.features??[]){
   if(lake.major*rad*this.radius>km||distanceKm(center,lake,this.radius)>km+2*lake.major*rad*this.radius)continue;
   visitLakeArea(lake,(lon,lat,solidAngle)=>{
    const point={lon,lat};
    if(distanceKm(center,point,this.radius)<=km)accumulate(point,solidAngle*this.radius**2,'lake',undefined,km>.25);
   });
  }
  for(const river of riversNear(this.surface,center,km)){
   // Intersect the local river strip with the circular catchment, including
   // cases where the catchment touches the bank but misses the centerline.
   const [lon,lat]=river.a;
   const scale=this.radius*rad;
   const ax=wrap(lon-center.lon)*river.cos*scale,ay=(lat-center.lat)*scale;
   const dx=(river.b[0]-lon)*river.cos*scale,dy=(river.b[1]-lat)*scale;
   const length=river.lengthKm;
   if(!length||Math.hypot(ax,ay)>km+length+river.widthKm/2)continue;
   const u=-(ax*dx+ay*dy)/length;
   const cross=(ax*dy-ay*dx)/length;
   const low=Math.max(-river.widthKm/2,-km-cross),high=Math.min(river.widthKm/2,km-cross);
   if(low>=high)continue;
   const lanes=km<=2?8:2;
   for(let lane=0;lane<lanes;lane++){
    const offset=low+(high-low)*(lane+.5)/lanes;
    const half=Math.sqrt(Math.max(0,km*km-(cross+offset)**2));
    const start=Math.max(0,u-half),end=Math.min(length,u+half);
    if(end<=start)continue;
    const pieces=Math.min(256,Math.max(2,Math.ceil((end-start)/(km<=2?.025:km/16))));
    for(let i=0;i<pieces;i++){
     const t=(start+(end-start)*(i+.5)/pieces)/length;
     const point={lon:wrap(lon+(river.b[0]-lon)*t+offset*dy/length/(river.cos*scale)),
      lat:lat+(river.b[1]-lat)*t-offset*dx/length/scale};
     accumulate(point,(end-start)*(high-low)/(lanes*pieces),'river',river);
    }
   }
  }
  if(km>.25)this.stockCorrections(adjust,{aquatic,contains:point=>distanceKm(center,point,this.radius)<=km,
   intersects:tile=>distanceKm(center,tile,this.radius)<=km+this.radius*rad*Math.hypot(tile.width,tile.height)/2});
  return results();
 }
 // Integrate caller-supplied geographical area samples, such as a territory mask.
 overArea(samples,{aquatic=false,contains,intersects,ids,localStocks=false}={}){
  const {accumulate,results,adjust}=this.estimator(aquatic,false,ids);
  for(const point of samples){
   if(!Number.isFinite(point.areaKm2)||point.areaKm2<=0)throw Error('Invalid area sample');
   accumulate(point,point.areaKm2,point.habitat,undefined,Boolean(contains)&&!localStocks&&point.habitat!=='river');
  }
  if(contains&&!localStocks)this.stockCorrections(adjust,{aquatic,contains,intersects,ids});
  return results();
 }
 // Integrate changed tiles independently of the base survey so a small
 // adjustment can affect a broad report even between its sample points.
 stockCorrections(adjust,{aquatic,contains,intersects=()=>true,ids:filter}){
  for(const [key,values] of Object.entries(this.stocks)){
   const tile=stockTile(key,this.radius);
   if(!tile||!intersects(tile))continue;
   const legacyOnly=stockResolution(key)===null;
   const ids=new Set(Object.keys(values).map(id=>id.startsWith('yield:')?id.slice(6):id)
    .filter(id=>!filter||filter.has(id)));
   if(!ids.size)continue;
   for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    const point={lon:tile.west+tile.width*(x+.5)/8,lat:tile.south+tile.height*(y+.5)/8};
    if(!contains(point))continue;
    for(const row of this.point(point,{aquatic,ids,legacyOnly,compareLegacy:!legacyOnly})){
     if(row.habitat==='river')continue;
     adjust(row,tile.areaKm2/64);
    }
   }
  }
 }
 estimator(aquatic,includeStocks=false,ids){
  const totals=new Map();
  const accumulate=(point,weight,habitat,river,ignoreStocks=false)=>{
   for(const row of this.point(point,{aquatic,river,ignoreStocks,ids})){
    if(!row.procedural||!row.capacityDensity||(habitat&&habitat!==row.habitat))continue;
    const total=totals.get(row.id)??{...row,areaKm2:0,quantity:0,geologicalReserve:row.geologicalDensity===null?null:0,carryingCapacity:0,extractable:0,weightedSuitability:0,habitats:new Set(),stockKeys:new Set()};
    total.areaKm2+=weight;
    total.quantity+=row.density*weight;
    if(total.geologicalReserve!==null)total.geologicalReserve+=row.geologicalDensity*weight;
    total.carryingCapacity+=row.capacityDensity*weight;
    total.extractable+=row.extractableDensity*weight;
    total.weightedSuitability+=row.suitability*weight;
    total.habitats.add(row.habitat);
    if(includeStocks)total.stockKeys.add(row.stockKey);
    totals.set(row.id,total);
   }
  };
  const adjust=(row,weight)=>{
   const total=totals.get(row.id);
   if(!total||!row.procedural)return;
   const initialDensity=row.legacyDensity??row.initialDensity;
   total.quantity+=(row.density-initialDensity)*weight;
   total.extractable+=(row.extractableDensity-(row.legacyExtractableDensity??row.initialExtractableDensity))*weight;
   if(total.geologicalReserve!==null)total.geologicalReserve=total.quantity;
  };
  const results=()=>[...totals.values()].map(({weightedSuitability,habitats,stockKeys,...row})=>({...row,
   quantity:Math.max(0,row.quantity),extractable:Math.max(0,Math.min(row.quantity,row.extractable)),
   geologicalReserve:row.geologicalReserve===null?null:Math.max(0,row.geologicalReserve),suitability:weightedSuitability/row.areaKm2,habitats:[...habitats],...(includeStocks?{stockKeys:[...stockKeys]}:{})}));
  return {accumulate,results,adjust};
 }
}
export function resourceSummary(row){
 const amount=new Intl.NumberFormat(undefined,{maximumSignificantDigits:3});
 return row.name+' · '+amount.format(row.quantity)+' '+row.unit+' · capacity '+amount.format(row.carryingCapacity)+
  ' · harvestable '+amount.format(row.extractable)+' · '+Math.round(row.suitability*100)+'% suitable';
}
