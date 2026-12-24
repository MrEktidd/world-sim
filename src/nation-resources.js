export class NationResources {
 constructor(){
  this.requests=new Map();
  this.sequence=0;
 }
 setWorld(surface,coast,edits){
  this.reset();
  this.surface=surface;
  this.coast=coast;
  this.edits=edits;
  this.simulation=edits?.simulation;
  this.setPolitics(surface?.politics);
 }
 setPolitics(model){
  if(model?.ownership!==this.model?.ownership){
   this.clearReports();
   if(this.worker)this.worker.postMessage({ownership:model?.ownership??new Uint16Array()});
  }
  this.model=model;
  this.slots=new Map((model?.states??[]).map((state,index)=>[state.id,index+1]));
 }
 reset(){
  this.worker?.terminate();
  this.worker=null;
  this.clearReports();
 }
 clearReports(){
  for(const request of this.requests.values())request.resolve(null);
  this.requests.clear();
 }
 setSimulation(simulation){
  const previous=this.simulation;
  this.simulation=simulation;
  // Broad, worker-backed reports are monthly snapshots during production.
  // Between snapshots they still reflect manual edits to stocks and sites.
  const dayChanged=previous?.day!==simulation?.day;
  const monthChanged=Math.floor((previous?.day??0)/30)!==Math.floor((simulation?.day??0)/30);
  if(!dayChanged&&previous?.stocks!==simulation?.stocks||monthChanged){
   this.clearReports();
   return true;
  }
  let changed=false;
  for(const [slot,request] of this.requests){
   if(request.siteKey===JSON.stringify(this.site(request.stateId)))continue;
   request.resolve(null);
   this.requests.delete(slot);
   changed=true;
  }
  return changed;
 }
 site(stateId){
  const nation=this.simulation?.nations.find(n=>n.id===stateId);
  const town=this.simulation?.settlements.find(t=>t.id===nation?.capitalId);
  return town?{lon:town.position[0],lat:town.position[1],km:town.catchmentKm??50}:null;
 }
 report(stateId){
  const model=this.model;
  const slot=this.slots?.get(stateId);
  if(!slot||!model?.ownership.length)return Promise.resolve(null);
  if(this.requests.has(slot))return this.requests.get(slot).promise;
  if(!this.worker){
   const worker=new Worker(new URL('./nation-resource-worker.js',import.meta.url),{type:'module'});
   this.worker=worker;
   worker.onmessage=({data})=>{
    if(this.worker!==worker)return;
    const request=this.requests.get(data.slot);
    if(request?.id!==data.id)return;
    if(data.error){
     this.requests.delete(data.slot);
     request?.resolve(null);
    }else request?.resolve(data.result);
   };
   worker.onerror=()=>{if(this.worker===worker)this.reset();};
   const {width,height,data,temperature,name,source,planet,goods,hydrology,riverModel}=this.surface;
   worker.postMessage({surface:{width,height,data,temperature,ownership:model.ownership,name,source,planet,goods,hydrology,riverModel},coast:this.coast});
  }
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  const id=++this.sequence;
  const site=this.site(stateId);
  this.requests.set(slot,{id,promise,resolve,stateId,siteKey:JSON.stringify(site)});
  this.worker.postMessage({slot,id,site,stocks:this.simulation?.stocks,renewal:this.simulation?.stockRecovery,day:this.simulation?.day,resolutionM:this.simulation?.stockResolutionM,stockModel:this.simulation?.stockModel,paint:this.edits.paint,generation:this.edits.generation});
  return promise;
 }
}
