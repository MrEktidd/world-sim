import {clamp,sample} from '../geo.js';
import {cropSeed,cropYield,maxPlotArea} from '../definitions/cultivation.js';
import {intersectConvex,regionGeometry,regionContains} from '../world/operating-region.js';

// Map climate is a yield modifier, independent of wild seed availability.
export function cropPlot(cells,position,geometry,terrain,crop,limit){
 const surface=cells.placementSurface;
 let suitable=0;
 for(const point of terrain.samples){
  if(point.terrain!=='land')continue;
  const tile=surface?sample(surface,point.lon,point.lat):null;
  const {start,scale,max}=crop.elevationPenalty;
  const fertility=tile?(crop.biomeFactors[tile.biome]??crop.unknownBiome)*
   (1-clamp((tile.height-start)/scale,0,max)):crop.unmappedFertility;
  suitable+=point.areaKm2*1e6*fertility;
 }
 const area=Math.min(terrain.landM2,maxPlotArea(crop,limit));
 const fertility=terrain.landM2?clamp(suitable/terrain.landM2,0,1):0;
 const scale=area/10000,yieldAmount=cropYield(crop,area,fertility);
 return {cropId:crop.id,maxAreaM2:maxPlotArea(crop,limit),area,fertility,seed:cropSeed(crop,area),
  yield:yieldAmount,valid:regionContains(geometry,position)&&area>=crop.minAreaM2-.01&&yieldAmount>0,
  plantHours:Math.max(crop.minPlantHours,Math.ceil(scale*crop.plantHoursPerHa)),
  harvestHours:Math.max(crop.minHarvestHours,Math.ceil(scale*crop.harvestHoursPerHa))};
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
