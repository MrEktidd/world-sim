import {generateField,RESOURCES,W,H} from '../resource-model.js';
import {buildCoastField} from '../coast-field.js';
let surface,coast;
self.onmessage=({data})=>{
 if(data.surface){surface=data.surface;return;}
 const {sequence,id,radius,generation}=data;
 try{
  const resource=RESOURCES.find(r=>r.id===id);
  if(!resource||!surface)throw Error('Preview data is unavailable.');
  if(!resource.count&&resource.province!=='forest')coast??=buildCoastField(surface);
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
