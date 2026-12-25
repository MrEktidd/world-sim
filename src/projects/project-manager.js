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

export const importGeography=(files,progress)=>runWorker('../import-worker.js',{files},progress);
export const importLayers=(files,progress,expected)=>runWorker('../import-worker.js',{files,layersOnly:true,expected},progress);
export const importRiverGuides=(file,progress)=>runWorker('../import-worker.js',{files:[file],riversOnly:true},progress);
export const importCells=(file,progress)=>runWorker('../import-worker.js',{files:[file],cellsOnly:true},progress);
export const readArchive=(archive,progress)=>runWorker('./archive-worker.js',{archive},progress);
export const estimateArchive=record=>runWorker('./archive-worker.js',{record,usage:true});
export const writeArchive=(record,progress)=>runWorker('./archive-worker.js',{record},progress);

export const SIMULATION_AUTOSAVE_MS=30_000;
const EDIT_AUTOSAVE_MS=240;

export class ProjectManager {
 saveThumbnail(id,thumbnail){return store.saveThumbnail(id,thumbnail);}
 constructor(status,{saveEdits=store.saveEdits}={}){
  this.status=status;
  this.saveEdits=saveEdits;
  this.pending={};
 }
 use(record){
  this.active=record;
  this.savedStudio=record.edits.studio;
  this.status('All changes saved locally',false);
 }
 update(patch,{background=false}={}){
  if(!this.active)return;
  if(this.active.edits.simulation?.playerId&&Object.keys(patch).some(key=>key!=='simulation'))
   throw Error('Dawn foundation settings are locked after founding.');
  const wasPending=Object.keys(this.pending).length>0;
  Object.assign(this.active.edits,patch);
  Object.assign(this.pending,patch);
  this.onUpdate?.(patch,this.active);
  if(!wasPending&&!this.inFlight)this.status('Autosave pending',false);
  this.schedule(background);
 }
 schedule(background){
  // A player edit may bring an existing periodic save forward; background
  // ticks never postpone it, so continuous play has a bounded save interval.
  if(this.timer&&(background||!this.backgroundTimer))return;
  clearTimeout(this.timer);
  this.backgroundTimer=background;
  this.timer=setTimeout(()=>this.flush({drain:false}).catch(()=>{}),
   background?SIMULATION_AUTOSAVE_MS:EDIT_AUTOSAVE_MS);
 }
 flush({drain=true}={}){
  clearTimeout(this.timer);
  this.timer=null;
  if(this.inFlight)return drain?this.inFlight.then(()=>this.flush()):this.inFlight;
  const active=this.active;
  if(!active||!Object.keys(this.pending).length)return Promise.resolve();
  this.inFlight=this.commit(active).finally(()=>{this.inFlight=null;});
  return this.inFlight.then(()=>{
   if(!Object.keys(this.pending).length)return;
   if(drain)return this.flush();
   // Do not continuously serialize a running campaign if storage is slow.
   if(!this.timer)this.schedule(true);
  });
 }
 async commit(active){
  this.status('Saving changes…',false);
  const patch=this.pending;
  this.pending={};
  const radius=active.edits.planet.radius??active.surface.planet?.radiusKm??null;
  const meta={planet:{radiusKm:radius}};
  if(active.thumbnail)meta.thumbnail=active.thumbnail;
  try{
   active.project=await this.saveEdits(active.project.id,active.project.revision,patch,meta,this.savedStudio);
   if(patch.studio)this.savedStudio=patch.studio;
  }catch(error){
   this.pending={...patch,...this.pending};
   this.status('Changes not saved. Export a backup.',true,error.message);
   throw error;
  }
  this.status(Object.keys(this.pending).length?'Autosave pending':'All changes saved locally',false);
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
