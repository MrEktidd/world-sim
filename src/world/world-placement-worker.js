import {transformSurface} from './world-placement.js';
import {cellTransfers} from './cell-data.js';
self.onmessage=({data})=>{
 try{
  const result=transformSurface(data.surface,data.placement);
  const arrays=[result.data,result.temperature,result.riverSegments,result.politics?.ownership,result.politics?.boundaries];
  const transfer=[...new Set([...arrays.filter(Boolean).map(a=>a.buffer),...cellTransfers(result.cellData)])];
  self.postMessage({result},transfer);
 }catch(error){self.postMessage({error:error.message});}
};
