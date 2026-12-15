import {sample} from '../geo.js';
import {riversNear,riverAt} from '../resources/waterways.js';
import {lakeAt,shorelineRadius} from './hydrology.js';
import {destination,distanceM} from './operating-region.js';
import {mappedIntersection} from './worksite-spatial.js';
import {subtractConvex} from './operating-region.js';

const rad=Math.PI/180;
const productivityCache=new WeakMap();

export function placementTerrain(cells,position){
 const [lon,lat]=position,row=cells.pick(lon,lat),kind=cells.data.kinds[row];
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
 let landM2=0,waterM2=0,mappedM2=0;
 for(const {row,parts,areaM2} of query.intersections){
  mappedM2+=areaM2;
  if(cells.data.kinds[row]===0||cells.data.kinds[row]===2){waterM2+=areaM2;continue;}
  if(cells.data.kinds[row]!==1)continue;
  let remaining=parts;
  for(const wet of water)remaining=remaining.flatMap(part=>subtractConvex(part,wet));
  waterM2+=Math.max(0,areaM2-query.area(remaining));
  if(!cells.placementSurface){landM2+=query.area(remaining);continue;}
  // Weight remaining geometry by deterministic samples of raster coast and
  // terrain masks. Generated lakes and river strips are already accounted for.
  for(const part of remaining){
   const anchor=part[0];
   for(let i=1;i<part.length-1;i++){
    const triangle=[anchor,part[i],part[i+1]],quarter=query.area([triangle])/4;
    for(const [u,v] of [[1/3,1/3],[1/6,1/6],[2/3,1/6],[1/6,2/3]]){
     const p=anchor.map((a,j)=>a+(part[i][j]-a)*u+(part[i+1][j]-a)*v);
     const {terrain}=placementTerrain(cells,query.chart.unproject(p));
     if(terrain==='land')landM2+=quarter;
     if(terrain==='water')waterM2+=quarter;
    }
   }
  }
 }
 // Ocean outside the imported world footprint can still be designated.
 if(cells.placementSurface&&sample(cells.placementSurface,...position).type===0)
  waterM2+=Math.max(0,query.area(query.parts)-mappedM2);
 const result={landM2:Math.min(query.areaM2,landM2),waterM2:Math.min(query.areaM2,waterM2)};
 productivityCache.set(query,{surface:cells.placementSurface,hydrology:cells.hydrology,result});
 return result;
}
