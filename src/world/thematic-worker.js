import {rasterizeCellSlots,themeCellColors,themePixels} from './thematic-data.js?v=0.3.42';

let cells,slots;
const width=2048,height=1024;
self.onmessage=({data:message})=>{
 if(message.cells){cells=message.cells;slots=null;return;}
 const {request,settings}=message;
 try{
  slots??=rasterizeCellSlots(cells,width,height);
  const cellColors=themeCellColors(cells,settings);
  const pixels=themePixels(cells,slots,settings,cellColors);
  self.postMessage({request,pixels,cellColors,width,height},[pixels.buffer,cellColors.buffer]);
 }catch(error){self.postMessage({request,error:error.message});}
};
