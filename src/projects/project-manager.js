import {validateSourceFiles} from './project-schema.js';
import * as store from './project-store.js';

export function runWorker(path, data, progress=()=>{}){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL(path,import.meta.url),{type:'module'});
  const finish=(method,value)=>{worker.terminate();method(value);};
  worker.onmessage=({data:message})=>{
   if(message.progress!==undefined){progress(message.progress);return;}
   if(message.error)finish(reject,Error(message.error));
   else finish(resolve,message.surface??message.result);
  };
  worker.onerror=event=>finish(reject,Error(event.message||'The background task could not finish.'));
  worker.onmessageerror=()=>finish(reject,Error('The background task returned unreadable data.'));
  try{worker.postMessage(data);}
  catch(error){finish(reject,error);}
 });
}

export const importGeography=(files,progress)=>runWorker('../import-worker.js?v=0.2.1',{files},progress);
export const importLayers=(files,progress,expected)=>runWorker('../import-worker.js?v=0.2.1',{files,layersOnly:true,expected},progress);
export const importRiverGuides=(file,progress)=>runWorker('../import-worker.js?v=0.2.1',{files:[file],riversOnly:true},progress);
export const importCells=(file,progress)=>runWorker('../import-worker.js?v=0.2.1',{files:[file],cellsOnly:true},progress);
export const readArchive=(archive,progress)=>runWorker('./archive-worker.js?v=0.2.1',{archive},progress);
export const estimateArchive=record=>runWorker('./archive-worker.js?v=0.2.1',{record,usage:true});
export const writeArchive=(record,progress)=>runWorker('./archive-worker.js?v=0.2.1',{record},progress);

export class ProjectManager {
 saveThumbnail(id,thumbnail){return store.saveThumbnail(id,thumbnail);}
 constructor(status){
  this.status=status;
  this.pending={};
 }
 use(record){
  this.active=record;
  this.savedStudio=record.edits.studio;
  this.status('All changes saved locally',false);
 }
 update(patch){
  if(!this.active)return;
  if(this.active.edits.simulation?.playerId&&Object.keys(patch).some(key=>key!=='simulation'))
   throw Error('Dawn foundation settings are locked after founding.');
  Object.assign(this.active.edits,patch);
  Object.assign(this.pending,patch);
  this.onUpdate?.(patch,this.active);
  this.status('Saving changes…',false);
  if(this.timer)return;
  this.timer=setTimeout(()=>this.flush().catch(()=>{}),240);
 }
 flush(){
  clearTimeout(this.timer);
  this.timer=null;
  if(this.inFlight)return this.inFlight;
  const active=this.active;
  if(!active||!Object.keys(this.pending).length)return Promise.resolve();
  this.inFlight=this.commit(active).finally(()=>{this.inFlight=null;});
  return this.inFlight;
 }
 async commit(active){
  while(Object.keys(this.pending).length){
   this.status('Saving changes…',false);
   const patch=this.pending;
   this.pending={};
   const radius=active.edits.planet.radius??active.surface.planet?.radiusKm??null;
   const meta={planet:{radiusKm:radius}};
   if(active.thumbnail)meta.thumbnail=active.thumbnail;
   try{
    active.project=await store.saveEdits(active.project.id,active.project.revision,patch,meta,this.savedStudio);
    if(patch.studio)this.savedStudio=patch.studio;
   }catch(error){
    this.pending={...patch,...this.pending};
    this.status('Changes not saved. Export a backup.',true,error.message);
    throw error;
   }
  }
  this.status('All changes saved locally',false);
 }
 async updateLayers(files,progress,confirmReplacement,expected){
  const {active}=this;
  validateSourceFiles(files);
  const {layers,layerFiles}=await importLayers(files,progress,expected);
  const previous=active.edits.layers??{};
  const sources={...previous,...layerFiles};
  validateSourceFiles([...(active.foundation.files??[]),...Object.values(sources)]);
  const replacing=Object.keys(layerFiles).filter(key=>previous[key]);
  if(replacing.length&&!confirmReplacement(replacing))return;
  await this.saveLayers(sources,{...active.mapLayers,...layers});
  return layers;
 }
 async removeLayer(kind){
  const sources={...this.active.edits.layers},layers={...this.active.mapLayers};
  delete sources[kind];
  delete layers[kind];
  await this.saveLayers(sources,layers);
 }
 async saveLayers(sources,layers){
  const {active}=this;
  const previous=active.edits.layers;
  this.update({layers:sources});
  try{await this.flush();}
  catch(error){
   active.edits.layers=previous;
   delete this.pending.layers;
   throw error;
  }
  active.mapLayers=layers;
 }
 async close(){
  await this.flush();
  this.active=null;
 }
 leaveWithoutSaving(){
  clearTimeout(this.timer);
  this.timer=null;
  this.pending={};
  this.active=null;
 }
}
