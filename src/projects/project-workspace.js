import {command as simulate} from '../simulation/engine.js';
import {prepareCampaign} from './campaign.js';
import {identityPlacement,transformRenderEdits} from '../world/world-placement.js';
import {transformMapLayers} from '../world/map-layers.js';
import * as store from './project-store.js';
import {defaultEdits,newProject,rasterFoundation,sourceFoundation,validateRaster,validateSourceFiles} from './project-schema.js';
import {validCellCache} from '../world/cell-data.js';
import {runWorker,importLayers,importCells,importGeography,readArchive,writeArchive} from './project-manager.js';

async function loadLayers(edits,progress){
 const sources=edits.layers??{};
 const files=Object.values(sources);
 return files.length?(await importLayers(files,progress,Object.keys(sources))).layers:{};
}

export class ProjectWorkspace {
 constructor(mount,setup){this.mount=mount;this.setup=setup;}
 configure(record,config){
  record.project.name=config.name;
  record.project.keepCultures=config.keepCultures;
  record.project.planet={radiusKm:config.radius};
  const {planet}=record.edits;
  const saved=planet.hydrology;
  const sameSettings=saved&&Object.entries(config.hydrology).every(([key,value])=>saved[key]===value);
  const samePlacement=JSON.stringify(planet.placement??null)===JSON.stringify(config.placement);
  const hydrology=sameSettings&&samePlacement&&planet.radius===config.radius?saved:config.hydrology;
  record.edits.planet={...planet,radius:config.radius,placement:config.placement,hydrology};
  record.edits.generation=config.generation;
  record.edits.simulation=simulate(record.edits.simulation,{type:'configure-scenario',scenario:config.scenario},record.world);
 }
 async applyPlacement(record,progress){
  const p=record.edits.planet.placement;
  if(!identityPlacement(p)){
   progress('Rescaling campaign geography…');
   record.surface=validateRaster(await runWorker('../world/world-placement-worker.js',{surface:record.surface,placement:p}));
   record.mapLayers=transformMapLayers(record.mapLayers,p);
   record.renderEdits=transformRenderEdits(record.edits,p);
  }
 }
 async applyHydrology(record,progress){
  const {planet}=record.edits,settings=planet.hydrology;
  if(!settings?.enabled||!settings.abundance)return;
  progress(settings.features?'Indexing generated lakes…':'Finding basins and tracing shorelines…');
  const {width,height,data,cellData,name,planet:sourcePlanet,riverModel}=record.surface;
  const surface={width,height,data,cellData,name,planet:sourcePlanet,
   riverModel:(record.renderEdits??record.edits).rivers??riverModel};
  const {features,hydrology,lakeArea}=await runWorker('../world/hydrology-worker.js',{
   surface,radius:planet.radius??sourcePlanet?.radiusKm??6371,settings
  });
  planet.hydrology={...settings,features};
  record.surface={...record.surface,hydrology,cellData:{...cellData,lakeArea}};
 }
 async initialize(record,progress,save,beforeSetup,quick=false){
  if(record.edits.simulation?.playerId){
   await this.applyPlacement(record,progress);
   await this.applyHydrology(record,progress);
   progress('Restoring campaign state…');
   prepareCampaign(record);
   await save?.(record);
   return this.mount(record);
  }
  prepareCampaign(record);
  progress('Configure your new world.');
  beforeSetup?.();
  return this.setup.open(record,async (config,reportStage)=>{
   // Keep the original geography and edits available for a fresh attempt.
   const attempt={...record,project:{...record.project},edits:{...record.edits}};
   this.configure(attempt,config);
   await this.applyPlacement(attempt,reportStage);
   await this.applyHydrology(attempt,reportStage);
   reportStage('Preparing the campaign…');
   prepareCampaign(attempt);
   await this.mount(attempt,()=>save(attempt));
  },quick);
 }
 async open(id,progress,beforeSetup){
  progress('Reading saved campaign…');
  const record=await store.openProject(id);
  progress('Preparing saved geography…');
  const {foundation}=record;
  if(foundation.type==='raster')record.surface=foundation.raster;
  else {
   try{
    const cached=await store.getCache(foundation.id);
    if(cached)record.surface=validateRaster(cached);
   }catch{}
   if(!record.surface){
    const {surface}=await importGeography(foundation.files,progress);
    record.surface=validateRaster(surface);
    await store.cacheSurface(foundation.id,surface).catch(()=>{}); // Optional; the source remains available.
   }else if(!validCellCache(record.surface.cellData)){
    try{
     const cellData=await importCells(foundation.files[0],progress);
     record.surface={...record.surface,cellData};
     await store.cacheSurface(foundation.id,record.surface).catch(()=>{});
    }catch{
     record.surface={...record.surface,cellData:null,notes:[...record.surface.notes,
      'Source cells could not be indexed. The existing atlas cache is still available.']};
    }
   }
  }
  if(Object.keys(record.edits.layers??{}).length)progress('Restoring map layers…');
  record.mapLayers=await loadLayers(record.edits,progress);
  const legacy=!record.project.simulationVersion;
  if(legacy)record.project.name=record.project.name.slice(0,85)+' (Dawn)';
  let legacyCopy;
  await this.initialize(record,progress,async attempt=>{
   if(attempt.edits.simulation.playerId)return;
   const {name,keepCultures,planet,revision}=attempt.project;
   if(legacy&&!legacyCopy){
    legacyCopy=await store.duplicateProject(id,name,null,()=>attempt.edits);
    await store.updateMetadata(legacyCopy.id,{keepCultures});
    attempt.project={...legacyCopy,keepCultures};
   }else{
    const {planet:settings,generation,simulation}=attempt.edits;
    attempt.project=await store.saveEdits(legacyCopy?.id??id,legacyCopy?.revision??revision,
     {planet:settings,generation,simulation},{name,keepCultures,planet});
   }
  },beforeSetup);
 }
 async create(files,progress,previous,quick=false){
  validateSourceFiles(files);
  const {surface,sourceFiles,layers,layerFiles}=await importGeography(files,progress);
  validateRaster(surface);
  const foundation=sourceFoundation(sourceFiles,surface);
  let project,edits;
  if(previous){
   const old=await store.openProject(previous);
   const raster=old.foundation.raster;
   const oldId=raster?.planet?.id, oldSeed=raster?.planet?.seed;
   const sameId=oldId&&oldId===surface.planet?.id;
   const sameSeed=oldSeed&&oldSeed===surface.planet?.seed&&raster.name===surface.name;
   if(foundation.provider!=='azgaar'||(!sameId&&!sameSeed))
    throw Error('The original Azgaar export could not be matched to this recovered world.');
   project=newProject({surface,foundation,name:old.project.name.slice(0,86)+' (source copy)',
    description:old.project.description});
   edits=old.edits;
   project.planet.radiusKm=edits.planet.radius??project.planet.radiusKm;
  }else{
   project=newProject({surface,foundation});
   edits=defaultEdits();
   project.keepCultures=false;
  }
  edits.layers={...edits.layers,...layerFiles};
  const mapLayers=previous?await loadLayers(edits,progress):layers;
  validateSourceFiles([...sourceFiles,...Object.values(edits.layers)]);
  const record={project,foundation,edits,surface,mapLayers};
  await this.initialize(record,progress,async attempt=>{
   progress('Saving the new campaign…');
   await store.createProject(attempt);
   store.cacheSurface(foundation.id,surface).catch(()=>{});
  },null,quick);
 }
 async import(file,progress){
  const restored=await readArchive(file,fraction=>progress('Checking archive · '+Math.round(fraction*100)+'%'));
  let {surface}=restored;
  if(restored.files){
   ({surface}=await importGeography(restored.files,progress));
   validateRaster(surface);
  }
  const foundation=restored.files?sourceFoundation(restored.files,surface):rasterFoundation(surface,restored.project.provider);
  const {name,description,createdAt,thumbnail}=restored.project;
  const project=newProject({surface,foundation,name,description,createdAt});
  project.planet.radiusKm=restored.edits.planet.radius??surface.planet?.radiusKm??null;
  if(thumbnail)project.thumbnail=thumbnail;
  const history=restored.project.geographyImports;
  for(const kind of ['full','cells']){
   if(typeof history?.[kind]==='string'){
    project.geographyImports??={};
    project.geographyImports[kind]=history[kind];
   }
  }
  const mapLayers=await loadLayers(restored.edits,progress);
  const record={project,foundation,edits:restored.edits,surface,mapLayers};
  project.keepCultures=restored.project.keepCultures===true;
  await this.initialize(record,progress,async attempt=>{
   progress('Saving the imported campaign…');
   await store.createProject(attempt);
   if(foundation.type==='source')store.cacheSurface(foundation.id,surface).catch(()=>{});
  });
 }
 async export(id,progress,active){
  const {project,foundation,edits}=active??await store.openProject(id);
  const archive=await writeArchive({project,foundation,edits},fraction=>progress('Packing world · '+Math.round(fraction*100)+'%'));
  const url=URL.createObjectURL(archive);
  const a=document.createElement('a');
  a.href=url;
  a.download=(project.name.replace(/[<>:"/\\|?*]/g,'-').trim()||'World')+'.world';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
}
