import {politicalGeometry} from './political-geometry.js';
import {rasterizeCellSlots} from './thematic-data.js';

let cells,width,height,raster;
self.onmessage=({data})=>{
 if(data.cells){({cells,width,height}=data);raster=null;return;}
 const {sequence,key}=data;
 try{
  raster??=rasterizeCellSlots(cells,width,height);
  const result=politicalGeometry(cells,raster,data);
  self.postMessage({sequence,key,width,height,...result},[result.ownership.buffer,result.boundaries.buffer,result.coastalEdges.buffer]);
 }catch(error){self.postMessage({sequence,error:error.message});}
};
