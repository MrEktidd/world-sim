import {buildRenderFields} from './render-fields.js?v=0.1.63';
import {buildRiverAtlas} from './river-geometry.js?v=0.1.69';
import {applyRiverAlpha,deriveRivers} from './river-model.js?v=0.1.69';
import {buildLakeLevels} from './lake-levels.js';
import {routeRiverNetwork} from './drainage.js';
import {buildPoolAtlas} from './drainage-pools.js';
import {makeDrainageSampler} from './drainage-sampler.js';
import {measureNationGeography} from './nation-geography.js';

self.onmessage=async({data})=>{
 try{
  let sourceRiver;
  if(data.regenerateRivers){
   sourceRiver=deriveRivers(data.riverModel,data.width,data.height);
   applyRiverAlpha(data.data,sourceRiver.alpha);
   data.riverSegments=sourceRiver.segments;
  }
  const fields=buildRenderFields(data);
  if(data.ownership?.length)fields.nationGeography=measureNationGeography(data,data.ownership,data.stateCount);
  fields.lakes=buildLakeLevels(data);
  const transfer=[fields.color.buffer,fields.relief.buffer,fields.climate.buffer,fields.coast.data.buffer,fields.temperature.data.buffer,fields.lakes.data.buffer];
  if(data.riverModel?.length&&data.profile){
   self.postMessage({progress:'Routing rivers and finding lake spillways'});
   const sampler=await makeDrainageSampler(data,fields,data.profile);
   try{
    let lastProgress=0;
    const {model,routed,pools,lakeCount}=await routeRiverNetwork(data,data.profile,points=>sampler.sample(points),(done,total)=>{
     const now=performance.now();
     if(now-lastProgress<350)return;
     lastProgress=now;self.postMessage({progress:'Routing rivers '+done.toLocaleString()+' / '+total.toLocaleString()});
    },{emitPools:!data.geographicHydrology,emitBasins:false});
    const {segments,alpha,stages}=deriveRivers(model,data.width,data.height);
    const atlas=buildRiverAtlas(segments,stages);
    if(atlas.gridWidth>1){
     fields.riverAtlas=atlas;
     if(!data.geographicHydrology)fields.poolAtlas=buildPoolAtlas(pools);
     fields.routing={model,alpha,routed,lakeCount,regional:!sampler.exact};
     transfer.push(alpha.buffer);
     if(fields.poolAtlas)transfer.push(fields.poolAtlas.data.buffer);
    }else fields.routingNote='This dense network uses the original river layer.';
   }catch(error){
    console.warn('River routing unavailable',error);
    fields.routingNote='Terrain routing was unavailable. Showing imported river routes.';
   }finally{sampler.close();}
  }
  fields.riverAtlas??=buildRiverAtlas(data.riverSegments);
  if(sourceRiver){
   fields.sourceRiver={alpha:sourceRiver.alpha,segments:sourceRiver.segments};
   transfer.push(sourceRiver.alpha.buffer,sourceRiver.segments.buffer);
  }
  transfer.push(fields.riverAtlas.grid.buffer,fields.riverAtlas.records.buffer);
  self.postMessage({fields},transfer);
 }catch(error){self.postMessage({error:error.message});}
};
