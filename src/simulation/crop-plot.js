import {clamp,sample} from '../geo.js';
import {barley} from '../definitions/cultivation.js';
import {intersectConvex,regionGeometry,regionContains} from '../world/operating-region.js';

// Climate proxies from the terrain already generated for the map. These
// affect yield only; unknown imported biomes remain viable at a neutral rate.
const factors=[0,.38,.38,.84,1,.83,.94,.66,.82,.66,.4,0,.47];
export function cropPlot(cells,position,geometry,terrain){
 const surface=cells.placementSurface;
 let suitable=0;
 for(const point of terrain.samples){
  if(point.terrain!=='land')continue;
  const tile=surface?sample(surface,point.lon,point.lat):null;
  const fertility=tile?(factors[tile.biome]??.75)*(1-clamp((tile.height-65)/100,0,.3)):.85;
  suitable+=point.areaKm2*1e6*fertility;
 }
 const area=Math.min(terrain.landM2,barley.maxAreaM2);
 const fertility=terrain.landM2?clamp(suitable/terrain.landM2,0,1):0;
 const scale=area/10000;
 return {area,fertility,seed:Math.max(1,Math.ceil(scale*barley.seedPerHa-1e-6)),
  yield:Math.floor(scale*barley.yieldPerHa*fertility),valid:regionContains(geometry,position)&&area>=barley.minAreaM2-.01&&
   Math.floor(scale*barley.yieldPerHa*fertility)>0,plantHours:Math.max(4,Math.ceil(scale*barley.plantHoursPerHa)),
  harvestHours:Math.max(5,Math.ceil(scale*barley.harvestHoursPerHa))};
}

export function overlapFarm(position,region,other,radius,shape){
 // New farms are circular. Legacy polygons remain supported without treating
 // the whole bounding circle as occupied land.
 if(region.type==='circle'&&other.region.type==='circle'){
  const [x,y]=shape.chart.project(other.position)??[Infinity,Infinity];
  if(Math.hypot(x,y)>=region.radiusM+other.region.radiusM)return false;
 }
 const old=regionGeometry(other.position,other.region,radius);
 const parts=old.parts.map(part=>part.map(point=>shape.chart.project(old.chart.unproject(point)))).filter(points=>points.every(Boolean));
 return parts.some(part=>shape.parts.some(piece=>shape.area([intersectConvex(piece,part)].filter(x=>x.length))>.1));
}
