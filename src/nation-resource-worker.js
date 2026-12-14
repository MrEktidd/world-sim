import {ResourceQuery,resourceSummary} from './resources/query.js';
import {generateField,RESOURCES,W,H} from './resource-model.js?v=0.1.77-r4';
import {importedResources,paintedResources,territoryWeights,generatedShare} from './nation-resource-report.js';

let surface,coast;


self.onmessage=({data})=>{
 if(data.surface){
  ({surface,coast}=data);
  return;
 }
 if(data.ownership){surface.ownership=data.ownership;return;}
 const {slot,id,paint,generation,site,stocks}=data;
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
  const query=new ResourceQuery(surface,generation,stocks,coast);
  const accessible=site?query.within(site,site.km,{aquatic:true}).map(row=>
   ({id:row.id,name:row.name,label:resourceSummary({...row,name:''}).slice(3)})):[];
  const samples=[];
  if(territory.land){
   // Systematic area-weighted samples over the existing territorial land mask.
   const step=territory.land/96,areaKm2=step*(2*Math.PI/surface.width)*query.radius**2;
   let total=0,target=step/2;
   for(let i=0;i<territory.weights.length&&samples.length<96;i++){
    total+=territory.weights[i];
    if(total<target)continue;
    const lon=(i%W+.5)*360/W-180,lat=90-(Math.floor(i/W)+.5)*180/H;
    while(total>=target&&samples.length<96){
     samples.push({lon,lat,habitat:'land',areaKm2});
     target+=step;
    }
   }
  }
  const quantities=query.overArea(samples).map(row=>({id:row.id,name:row.name,label:resourceSummary({...row,name:''}).slice(3)}));
  self.postMessage({slot,id,result:{imported,painted,generated,accessible,quantities}});
 }catch{
  self.postMessage({slot,id,error:true});
 }
};
