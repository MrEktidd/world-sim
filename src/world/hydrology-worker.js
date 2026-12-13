import {generateLakes,buildHydrology} from './hydrology-generation.js';

self.onmessage=async({data:{surface,radius,settings}})=>{
 try{
  const features=settings.features??await generateLakes(surface,radius,settings);
  self.postMessage({result:{features,...buildHydrology(surface.cellData,features)}});
 }catch(error){
  self.postMessage({error:error.message});
 }
};
