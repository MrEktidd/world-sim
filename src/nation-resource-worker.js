import {generateField,RESOURCES,W,H} from './resource-model.js?v=0.1.77-r4';
import {importedResources,paintedResources,territoryWeights,generatedShare} from './nation-resource-report.js';

let surface,coast;


self.onmessage=({data})=>{
 if(data.surface){
  ({surface,coast}=data);
  return;
 }
 if(data.ownership){surface.ownership=data.ownership;return;}
 const {slot,id,paint,generation}=data;
 try{
  const imported=importedResources(surface,slot);
  const painted=paintedResources(surface,slot,paint);
  const territory=territoryWeights(surface,slot,W,H);
  const generated=[];
  if(territory.land){
   for(const resource of RESOURCES){
    if(resource.province==='water')continue;
    const field=generateField(surface,resource,W,H,coast,generation,territory.weights);
    const share=generatedShare(field,territory);
    if(share>0)generated.push({id:resource.id,share});
   }
  }
  generated.sort((a,b)=>b.share-a.share);
  self.postMessage({slot,id,result:{imported,painted,generated}});
 }catch{
  self.postMessage({slot,id,error:true});
 }
};
