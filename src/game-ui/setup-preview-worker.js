import {generateField,RESOURCES,W,H} from '../resource-model.js';
import {buildCoastField} from '../coast-field.js';
import {resampleSurface,identityPlacement,transformRivers} from '../world/world-placement.js';
import {deriveRivers,applyRiverAlpha} from '../river-model.js';
let source,surface,coast,placementKey;
self.onmessage=({data})=>{
 if(data.surface){source=data.surface;surface=null;coast=null;placementKey=null;return;}
 const {sequence,id,radius,generation,placement}=data;
 try{
  const resource=RESOURCES.find(r=>r.id===id);
  if(!resource||!source)throw Error('Preview data is unavailable.');
  const key=JSON.stringify(placement);
  if(!surface||key!==placementKey){
   const raster=identityPlacement(placement)?source:resampleSurface(source,placement);
   if(!identityPlacement(placement)){
    const {alpha}=deriveRivers(transformRivers(source.riverModel??[],placement),source.width,source.height);
    applyRiverAlpha(raster.data,alpha);
   }
   surface={...source,data:raster.data,temperature:raster.temperature};
   coast=null;placementKey=key;
  }
  if(resource.kind!=="wild"&&!resource.count&&resource.province!=='forest')coast??=buildCoastField(surface);
  const scaled={...surface,planet:{...surface.planet,radiusKm:radius}};
  const field=generateField(scaled,resource,W,H,coast,generation);
  let covered=0,total=0;
  for(let y=0;y<H;y++){
   const weight=Math.cos((y+.5)*Math.PI/H-Math.PI/2);
   total+=weight*W;
   for(let x=0;x<W;x++)if(field[y*W+x]>=26)covered+=weight;
  }
  self.postMessage({sequence,id,coverage:100*covered/total,field},[field.buffer]);
 }catch(error){self.postMessage({sequence,error:error.message});}
};
