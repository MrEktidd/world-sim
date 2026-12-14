import {visibleResources,registry} from './registry.js';
import {occurrenceSampler} from './ecology.js';
import {depositSampler} from '../resource-model.js';
import {wrap,sample} from '../geo.js';
import {riversNear} from './waterways.js';
import {visitLakeArea} from '../world/hydrology.js';

const rad=Math.PI/180;
const golden=Math.PI*(3-Math.sqrt(5));
const uint=n=>Number.isSafeInteger(n)&&n>=0;
export const stockKey=(lon,lat)=>Math.floor((wrap(lon)+180)*1000)+','+Math.min(179999,Math.floor((lat+90)*1000));
export function validStocks(stocks){
 return stocks&&typeof stocks==='object'&&!Array.isArray(stocks)&&Object.entries(stocks).every(([key,values])=>{
  const [x,y]=key.split(',').map(Number);
  return /^\d+,\d+$/.test(key)&&uint(x)&&x<360000&&uint(y)&&y<180000&&values&&typeof values==='object'&&
   !Array.isArray(values)&&Object.entries(values).every(([id,fraction])=>
    ['deposit','wild'].includes(registry.definitions.get(id)?.kind)&&Number.isFinite(fraction)&&fraction>=0&&fraction<=1);
 });
}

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
 constructor(surface,generation,stocks={},coast){
  this.surface=surface;
  this.radius=surface.planet?.radiusKm||6371;
  this.stocks=stocks;
  this.entries=visibleResources(generation).filter(r=>r.kind!=='legacy').flatMap(resource=>{
   const at=resource.kind==='wild'?occurrenceSampler(surface,resource,generation):depositSampler(surface,resource,generation,coast);
   return at?[{resource,at}]:[];
  });
 }
 point({lon,lat},{aquatic=false,river}={}){
  const stocks=this.stocks[stockKey(lon,lat)];
  const rows=[];
  for(const {resource,at} of this.entries){
   const medium=resource.components.habitat?.medium;
   if(aquatic&&!['sea','fresh'].includes(medium))continue;
   const value=at(lon,lat,{river});
   if(!value||!value.potential)continue;
   const model=resource.components.quantity??{density:resource.components.geology?.reserveDensity??45000,unit:'t',fraction:.25};
   const reference=value.reference??1;
   const current=value.current*(stocks?.[resource.id]??1);
   const density=current/reference*model.density;
   rows.push({...value,id:resource.id,name:resource.name,current,characteristics:resource.components,
    abundanceUnit:resource.unit,density,capacityDensity:value.potential/reference*model.density,
    extractableDensity:density*model.fraction,unit:model.unit,concentration:resource.kind==='deposit'?current:null});
  }
  return rows;
 }
 within(center,km,{samples=128,aquatic=false}={}){
  if(!Number.isFinite(km)||km<=0||!Number.isInteger(samples)||samples<1||samples>4096)throw Error('Invalid catchment');
  const angle=Math.min(Math.PI,km/this.radius);
  const area=4*Math.PI*this.radius**2*Math.sin(angle/2)**2;
  const {accumulate,results}=this.estimator(aquatic);
  for(let i=0;i<samples;i++){
   const point=destination(center,2*Math.asin(Math.sin(angle/2)*Math.sqrt((i+.5)/samples)),i*golden);
   const cell=sample(this.surface,point.lon,point.lat);
   // Generated lakes and rivers are integrated from their own geometry.
   if(!cell.generatedLake&&(!aquatic||cell.type!==1))accumulate(point,area/samples,cell.type===1?'land':null);
  }
  for(const lake of this.surface.hydrology?.features??[]){
   if(distanceKm(center,lake,this.radius)>km+2*lake.major*rad*this.radius)continue;
   visitLakeArea(lake,(lon,lat,solidAngle)=>{
    const point={lon,lat};
    if(distanceKm(center,point,this.radius)<=km)accumulate(point,solidAngle*this.radius**2,'lake');
   });
  }
  for(const river of riversNear(this.surface,center,km)){
   const [lon,lat]=river.a;
   if(distanceKm(center,{lon,lat},this.radius)>km+river.lengthKm)continue;
   const pieces=Math.min(100,Math.max(1,Math.ceil(river.lengthKm/km*8)));
   for(let i=0;i<pieces;i++){
    const t=(i+.5)/pieces;
    const point={lon:wrap(lon+(river.b[0]-lon)*t),lat:lat+(river.b[1]-lat)*t};
    if(distanceKm(center,point,this.radius)<=km)accumulate(point,river.widthKm*river.lengthKm/pieces,'river',river);
   }
  }
  return results();
 }
 // Integrate caller-supplied geographical area samples, such as a territory mask.
 overArea(samples,{aquatic=false}={}){
  const {accumulate,results}=this.estimator(aquatic);
  for(const point of samples){
   if(!Number.isFinite(point.areaKm2)||point.areaKm2<=0)throw Error('Invalid area sample');
   accumulate(point,point.areaKm2,point.habitat);
  }
  return results();
 }
 estimator(aquatic){
  const totals=new Map();
  const accumulate=(point,weight,habitat,river)=>{
   for(const row of this.point(point,{aquatic,river})){
    if(!row.density||(habitat&&habitat!==row.habitat))continue;
    const total=totals.get(row.id)??{...row,areaKm2:0,quantity:0,carryingCapacity:0,extractable:0,weightedSuitability:0,habitats:new Set()};
    total.areaKm2+=weight;
    total.quantity+=row.density*weight;
    total.carryingCapacity+=row.capacityDensity*weight;
    total.extractable+=row.extractableDensity*weight;
    total.weightedSuitability+=row.suitability*weight;
    total.habitats.add(row.habitat);
    totals.set(row.id,total);
   }
  };
  const results=()=>[...totals.values()].map(({weightedSuitability,habitats,...row})=>({...row,
   suitability:weightedSuitability/row.areaKm2,habitats:[...habitats]}));
  return {accumulate,results};
 }
}
export function resourceSummary(row){
 const amount=new Intl.NumberFormat(undefined,{maximumSignificantDigits:3});
 return row.name+' · '+amount.format(row.quantity)+' '+row.unit+' · capacity '+amount.format(row.carryingCapacity)+
  ' · harvestable '+amount.format(row.extractable)+' · '+Math.round(row.suitability*100)+'% suitable';
}
