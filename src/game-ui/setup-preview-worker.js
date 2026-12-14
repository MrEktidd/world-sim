import {generateLakes} from '../world/hydrology-generation.js';
import {indexLakes} from '../world/hydrology.js';
import {waterways} from '../resources/waterways.js';
import {occurrenceSampler} from '../resources/ecology.js';
import {generateField,RESOURCES,W,H} from '../resource-model.js';
import {buildCoastField} from '../coast-field.js';
import {transformSurface,identityPlacement} from '../world/world-placement.js';
let source,surface,coast,placementKey,lakeCache;
self.onmessage=async({data})=>{
 if(data.surface){source=data.surface;surface=null;coast=null;placementKey=null;return;}
 const {sequence,id,radius,generation,placement,hydrology}=data;
 try{
  const resource=RESOURCES.find(r=>r.id===id);
  if(!resource||!source)throw Error('Preview data is unavailable.');
  const key=JSON.stringify(placement);
  if(!surface||key!==placementKey){
   surface=identityPlacement(placement)?source:transformSurface(source,placement);
   coast=null;placementKey=key;lakeCache=null;
  }
  if(resource.kind!=="wild"&&!resource.count&&resource.province!=='forest')coast??=buildCoastField(surface);
  const scaled={...surface,planet:{...surface.planet,radiusKm:radius}};
  if(hydrology?.enabled&&scaled.cellData){
   const key=JSON.stringify([placementKey,radius,hydrology]);
   if(lakeCache?.key!==key)lakeCache={key,value:generateLakes(scaled,radius,hydrology).then(indexLakes)};
   scaled.hydrology=await lakeCache.value;
  }
  const lines=[],lakes=[];
  if(resource.components.habitat?.medium==='fresh'){
   const at=occurrenceSampler(scaled,resource,generation);
   if(at){
    for(const river of waterways(scaled).segments){
     const p=river.a.map((x,i)=>(x+river.b[i])/2);
     const value=at(...p,{river});
     if(value?.habitat==='river'&&value.current)lines.push([river.a,river.b,value.current/value.reference]);
    }
    for(const lake of scaled.hydrology?.features??[]){
     const value=at(lake.lon,lake.lat);
     if(value?.current)lakes.push([lake.lon,lake.lat,value.current/value.reference]);
    }
   }
  }
  const field=generateField(scaled,resource,W,H,coast,generation);
  let covered=0,total=0;
  for(let y=0;y<H;y++){
   const weight=Math.cos((y+.5)*Math.PI/H-Math.PI/2);
   total+=weight*W;
   for(let x=0;x<W;x++)if(field[y*W+x]>=26)covered+=weight;
  }
  self.postMessage({sequence,id,coverage:100*covered/total,field,lines,lakes},[field.buffer]);
 }catch(error){self.postMessage({sequence,error:error.message});}
};
