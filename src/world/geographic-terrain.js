import {sample} from '../geo.js';
import {riversNear,riverAt,waterHabitat} from '../resources/waterways.js';
import {lakeAt,shorelineRadius} from './hydrology.js';
import {destination,distanceM} from './operating-region.js';
import {mappedIntersection} from './worksite-spatial.js';
import {intersectConvex,subtractConvex} from './operating-region.js';

const rad=Math.PI/180;
const productivityCache=new WeakMap();

export function placementTerrain(cells,position,row=cells.pick(...position)){
 const [lon,lat]=position,kind=cells.data.kinds[row];
 if(lakeAt(cells.hydrology,lon,lat))return {row,terrain:'water'};
 const surface=cells.placementSurface;
 const tile=surface?sample(surface,lon,lat):null;
 if(kind===0||kind===2||tile&&tile.type!==1)return {row,terrain:'water'};
 if(kind!==1)return {row,terrain:'unknown'};
 if(surface&&(riverAt(surface,lon,lat)||!surface.riverModel?.length&&tile.river>200))return {row,terrain:'water'};
 if(tile?.biome===11||tile?.height>=95)return {row,terrain:'unsuitable'};
 return {row,terrain:'land'};
}

export function searchDryLand(cells,origin,radius,limit,accept){
 const usable=position=>placementTerrain(cells,position).terrain==='land'&&accept(position);
 if(usable(origin))return origin;
 const distances=[10,30,80,160,300,600,1200,2400,4800,9600].filter(m=>m<limit);
 distances.push(limit);
 for(const metres of distances)for(let i=0;i<24;i++){
  const position=destination(origin,metres,i*Math.PI/12,radius);
  if(usable(position))return position;
 }
 return null;
}

function waterRings(cells,position,query,radius){
 const rings=[];
 const reach=Math.max(...query.outline.map(p=>distanceM(position,p,radius)))/1000;
 for(const lake of cells.hydrology?.features??[]){
  if(distanceM(position,[lake.lon,lake.lat],radius)>reach*1000+lake.major*1.29*rad*radius*1000)continue;
  const c=Math.cos(lake.angle),s=Math.sin(lake.angle),scale=Math.cos(lake.lat*rad);
  rings.push(Array.from({length:128},(_,i)=>{
   const theta=i*Math.PI/64,edge=shorelineRadius(theta,lake.phase);
   const x=Math.cos(theta)*lake.major*edge,y=Math.sin(theta)*lake.minor*edge;
   return [lake.lon+(x*c-y*s)/scale,lake.lat+x*s+y*c];
  }).flat());
 }
 if(cells.placementSurface)for(const river of riversNear(cells.placementSurface,{lon:position[0],lat:position[1]},reach+.5)){
  if(distanceM(position,river.a,radius)>1000*(reach+river.lengthKm+river.widthKm))continue;
  const dx=(river.b[0]-river.a[0])*river.cos,dy=river.b[1]-river.a[1],len=Math.hypot(dx,dy);
  if(!len)continue;
  const width=river.widthKm/(2*radius*rad),x=-dy/len*width/river.cos,y=dx/len*width;
  rings.push([river.a[0]+x,river.a[1]+y,river.b[0]+x,river.b[1]+y,
   river.b[0]-x,river.b[1]-y,river.a[0]-x,river.a[1]-y]);
 }
 return rings;
}

export function productiveArea(cells,position,query,radius){
 const previous=productivityCache.get(query);
 if(previous&&previous.surface===cells.placementSurface&&previous.hydrology===cells.hydrology)return previous.result;
 const water=waterRings(cells,position,query,radius)
  .flatMap(ring=>mappedIntersection(query,[ring]));
 let landM2=0,waterM2=0;
 const samples=[],triangles=[];
 const surface=cells.placementSurface;
 const visit=(parts,expected,row)=>{
  for(const part of parts){
   const origin=part[0];
   for(let i=1;i<part.length-1;i++){
    const triangle=[origin,part[i],part[i+1]],weight=query.area([triangle])/4;
    if(!weight)continue;
    triangles.push({triangle,expected,row,areaKm2:weight*4/1e6});
    for(const [u,v] of [[1/3,1/3],[1/6,1/6],[2/3,1/6],[1/6,2/3]]){
     const position=query.chart.unproject(origin.map((a,j)=>a+(part[i][j]-a)*u+(part[i+1][j]-a)*v));
     const terrain=expected??placementTerrain(cells,position,row).terrain;
     if(terrain==='land')landM2+=weight;
     if(terrain==='water')waterM2+=weight;
     if(terrain==='land'||terrain==='water'){
      const [lon,lat]=position;
      const habitat=terrain==='land'?'land':surface?waterHabitat(surface,lon,lat,sample(surface,lon,lat)):null;
      samples.push({lon,lat,terrain,habitat,areaKm2:weight/1e6});
     }
    }
   }
  }
 };
 let unmapped=query.parts;
 // Only zero-coverage regions or coastal candidates need the unmapped remainder.
 const mapped=query.intersections.reduce((sum,hit)=>sum+hit.areaM2,0);
 const coast=surface&&query.area(query.parts)-mapped>.001;
 for(const {row,parts} of query.intersections){
  if(coast)for(const part of parts)unmapped=unmapped.flatMap(piece=>subtractConvex(piece,part));
  const kind=cells.data.kinds[row];
  if(kind===0||kind===2){visit(parts,'water');continue;}
  if(kind!==1)continue;
  let remaining=parts;
  for(const wet of water){
   const flooded=remaining.map(part=>intersectConvex(part,wet)).filter(part=>part.length);
   visit(flooded,'water');
   remaining=remaining.flatMap(part=>subtractConvex(part,wet));
  }
  visit(remaining,surface?undefined:'land',row);
 }
 if(coast)visit(unmapped);
 const result={landM2:Math.min(query.areaM2,landM2),waterM2:Math.min(query.areaM2,waterM2),samples,triangles};
 productivityCache.set(query,{surface:cells.placementSurface,hydrology:cells.hydrology,result});
 return result;
}

// Subdivide the same productive terrain triangles for physical stock accounting.
export function* productionSamples(cells,query,terrain,type,resolutionM){
 const nominalArea=Math.max((resolutionM/1000)**2/2,query.areaM2/1e6/1500);
 const surface=cells.placementSurface;
 for(const {triangle:[a,b,c],expected,row,areaKm2} of terrain.triangles){
  if(expected&&expected!==type)continue;
  const steps=Math.max(1,Math.ceil(Math.sqrt(areaKm2/nominalArea)));
  const area=areaKm2/(steps*steps);
  const at=(u,v)=>query.chart.unproject(a.map((value,i)=>value+((b[i]-value)*u+(c[i]-value)*v)/steps));
  for(let i=0;i<steps;i++)for(let j=0;j<steps-i;j++){
   for(const shift of i+j===steps-1?[1/3]:[1/3,2/3]){
    const point=at(i+shift,j+shift);
    if((expected??placementTerrain(cells,point,row).terrain)!==type)continue;
    const [lon,lat]=point;
    const habitat=type==='land'?'land':surface?waterHabitat(surface,lon,lat,sample(surface,lon,lat)):null;
    yield {lon,lat,areaKm2:area,habitat};
   }
  }
 }
}
