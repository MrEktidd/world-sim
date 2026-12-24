import {sample,toUV} from './geo.js';
import {ruleKey} from './resource-rules.js';
import {ResourceQuery} from './resources/query.js';
import {visibleResources} from './resources/registry.js';
import {generateField,W,H} from './resource-model.js';
import {importedResources,paintedResources,territoryWeights,generatedShare} from './nation-resource-report.js';

let surface,coast,query;
const potential=new Map();
const surveyQuantity=({id,name,unit,quantity,geologicalReserve,carryingCapacity,extractable,suitability})=>
 ({id,name,unit,quantity,geologicalReserve,carryingCapacity,extractable,suitability});


self.onmessage=({data})=>{
 if(data.surface){
  ({surface,coast}=data);
  query=undefined;
  potential.clear();
  return;
 }
 if(data.ownership){surface.ownership=data.ownership;potential.clear();return;}
 const {slot,id,paint,generation,site,stocks,renewal,day,resolutionM,stockModel}=data;
 try{
  const imported=importedResources(surface,slot);
  const painted=paintedResources(surface,slot,paint);
  let cached=potential.get(slot);
  if(!cached){
   cached={territory:territoryWeights(surface,slot,W,H),shares:new Map()};
   if(potential.size>=4)potential.delete(potential.keys().next().value);
   potential.set(slot,cached);
  }
  const {territory,shares}=cached,generated=[];
  if(territory.land){
   for(const resource of visibleResources(generation)){
    if(resource.province==='water')continue;
    const {id,kind,group}=resource,key=ruleKey(generation,id,kind,group);
    let entry=shares.get(id);
    if(entry?.key!==key){
     const field=generateField(surface,resource,W,H,coast,generation,territory.weights);
     entry={key,share:generatedShare(field,territory)};
     shares.set(id,entry);
    }
    if(entry.share>0)generated.push({id,share:entry.share});
   }
  }
  generated.sort((a,b)=>b.share-a.share);
  if(!query||query.resolutionM!==resolutionM&&resolutionM!==undefined)
   query=new ResourceQuery(surface,generation,stocks,coast,resolutionM);
  else query.setGeneration(generation);
  query.setStocks(stocks,renewal,day,stockModel);
  const accessible=site?query.within(site,site.km,{aquatic:true}).map(surveyQuantity):[];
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
  const contains=({lon,lat})=>{
   const [u,v]=toUV(lon,lat);
   const row=Math.min(surface.height-1,Math.floor(v*surface.height));
   return surface.ownership[row*surface.width+Math.floor(u*surface.width)]===slot&&sample(surface,lon,lat).type===1;
  };
  const quantities=query.overArea(samples,{contains}).map(surveyQuantity);
  self.postMessage({slot,id,result:{imported,painted,generated,accessible,quantities,capitalKm:site?.km??null}});
 }catch{
  self.postMessage({slot,id,error:true});
 }
};
