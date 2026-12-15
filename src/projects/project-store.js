import {APP_VERSION,MODULES,defaultEdits} from './project-schema.js';
import {ARTICLE_ROW,IMAGE_ROW,INDEX_ROW,unpackStudioRows,upgradeStudio,writeStudioRows} from '../studio/storage.js';

const DATABASE = 'worldbuilder-projects';
const STORES = ['projects','foundations','edits','caches','checkpoints','system'];
const RECOVERY_CHECKPOINTS = new Set(['previous-autosave','before-restore']);
export const RASTER_CACHE_VERSION = 2;

const request = req => new Promise((resolve, reject) => {
 req.onsuccess = () => resolve(req.result);
 req.onerror = () => reject(req.error);
});

function open() {
 return new Promise((resolve,reject) => {
  const req = indexedDB.open(DATABASE,4);
  req.onblocked = () => reject(Error('World storage is blocked by another tab.'));
  req.onerror = () => reject(req.error);
  req.onupgradeneeded = event => {
   // Version 4 retains all stores and prevents older shells from writing pre-settlement schemas.
   if(event.oldVersion!==0)return;
   const db=req.result;
   db.createObjectStore('projects',{keyPath:'id'}).createIndex('foundation','foundationId');
   db.createObjectStore('foundations',{keyPath:'id'});
   db.createObjectStore('edits',{keyPath:['projectId','module']}).createIndex('project','projectId');
   db.createObjectStore('checkpoints',{keyPath:['projectId','id']}).createIndex('project','projectId');
   db.createObjectStore('caches');
   db.createObjectStore('system');
  };
  req.onsuccess = () => resolve(req.result);
 });
}

export async function transaction(names, mode, operation) {
 const db=await open();
 try {
  const tx=db.transaction(names,mode);
  const complete=new Promise((resolve,reject) => {
   tx.oncomplete=resolve;
   tx.onabort=()=>reject(tx.error??Error('The world transaction was interrupted.'));
  });
  // An IndexedDB request can reject before the transaction itself aborts.
  complete.catch(()=>{});
  const stores=Object.fromEntries(names.map(name=>[name,tx.objectStore(name)]));
  let value;
  try {value=await operation(stores);}
  catch(error) {
   try {tx.abort();} catch {}
   await complete.catch(()=>{});
   throw error;
  }
  await complete;
  return value;
 } finally {db.close();}
}

function putEdits(store, projectId, patch,previousStudio) {
 const put=(module,value)=>store.put({projectId,module,value});
 const remove=module=>store.delete([projectId,module]);
 for(const [module,value] of Object.entries(patch)){
  if(module==='studio')writeStudioRows(upgradeStudio(value),previousStudio,put,remove);
  else put(module,value);
 }
}

async function getEdits(store, id) {
 const rows=await request(store.index('project').getAll(id));
 const values=new Map(rows.map(({module,value})=>[module,value]));
 const studio=unpackStudioRows(values);
 return {...defaultEdits(),...Object.fromEntries(rows.filter(({module})=>!module.startsWith('studio:')).map(({module,value})=>[module,value])),studio};
}

export function listProjects() {
 return transaction(['projects'],'readonly',({projects})=>request(projects.getAll()));
}

export function migrationDone() {
 return transaction(['system'],'readonly',({system})=>request(system.get('legacy-v4')));
}

export function openProject(id) {
 return transaction(['projects','foundations','edits'],'readonly',async stores=>{
  const project=await request(stores.projects.get(id));
  if(!project)throw Error('This world no longer exists.');
  const [foundation,edits]=await Promise.all([
   request(stores.foundations.get(project.foundationId)),getEdits(stores.edits,id)
  ]);
  if(!foundation)throw Error('The foundation of this world is missing.');
  return {project,foundation,edits};
 });
}

export function getCache(id) {
 return transaction(['caches'],'readonly',async ({caches})=>{
  const cache=await request(caches.get(id));
  return cache?.version===RASTER_CACHE_VERSION?cache.surface:null;
 });
}

export function cacheSurface(id,surface) {
 return transaction(['caches','foundations'],'readwrite',async ({caches,foundations})=>{
  if(await request(foundations.getKey(id)))caches.put({version:RASTER_CACHE_VERSION,surface},id);
 });
}

function insert(stores,{project,foundation,edits}) {
 stores.foundations.add(foundation);
 stores.projects.add(project);
 putEdits(stores.edits,project.id,edits);
}

export function createProject(record) {
 return transaction(['projects','foundations','edits'],'readwrite',stores=>insert(stores,record));
}

export function migrateLibrary(records) {
 return transaction(STORES,'readwrite',async stores=>{
  if(await request(stores.system.get('legacy-v4')))return;
  for(const record of records)insert(stores,record);
  stores.system.put(true,'legacy-v4');
 });
}

async function existing(store,id) {
 const project=await request(store.get(id));
 if(!project)throw Error('This world no longer exists.');
 return project;
}

export function saveEdits(id,revision,patch,metadata = {},previousStudio) {
 return transaction(['projects','edits','checkpoints'],'readwrite',async ({projects,edits,checkpoints})=>{
  const current=await existing(projects,id);
  if(current.revision!==revision)throw Error('This campaign changed in another tab. Export this session as a backup before reopening.');
  const now=new Date();
  const next={...current,...metadata,...(patch.simulation?{simulationVersion:patch.simulation.version}:{}),
   appVersion:APP_VERSION,modules:MODULES,revision:revision+1,modifiedAt:now.toISOString()};
  // Keep one automatic recovery point. Larger authored modules are copied at
  // most once per interval, and immutable geography is always shared.
  if(!current.recoveredAt||now-Date.parse(current.recoveredAt)>=15*60*1000){
   checkpoints.put({projectId:id,id:'previous-autosave',name:'Before autosave',createdAt:current.modifiedAt,
    planet:current.planet,edits:await getEdits(edits,id)});
   next.recoveredAt=now.toISOString();
  }
  const hasIndex=patch.studio&&await request(edits.getKey([id,INDEX_ROW]));
  const prior=hasIndex?(previousStudio??(await getEdits(edits,id)).studio):undefined;
  putEdits(edits,id,patch,prior);
  projects.put(next);
  return next;
 });
}

export function updateMetadata(id,patch) {
 return transaction(['projects'],'readwrite',async ({projects})=>{
  projects.put({...await existing(projects,id),...patch,modifiedAt:new Date().toISOString()});
 });
}

export function duplicateProject(id,name,checkpointId,transform) {
 return transaction(['projects','edits','checkpoints'],'readwrite',async stores=>{
  const project=await existing(stores.projects,id);
  const checkpoint=checkpointId&&await request(stores.checkpoints.get([id,checkpointId]));
  if(checkpointId&&!checkpoint)throw Error('This checkpoint no longer exists.');
  const now=new Date().toISOString();
  const source=checkpoint?.edits??await getEdits(stores.edits,id);
  const edits=transform?transform(source):source;
  const {recoveredAt,...metadata}=project;
  const copy={...metadata,...(edits.simulation?{simulationVersion:edits.simulation.version}:{}),id:crypto.randomUUID(),name,createdAt:now,modifiedAt:now,archived:false,revision:0,
   planet:{radiusKm:edits.planet.radius??(checkpoint?.planet??project.planet).radiusKm}};
  stores.projects.add(copy);
  putEdits(stores.edits,copy.id,edits);
  return copy;
 });
}

export function deleteProject(id) {
 return transaction(STORES,'readwrite',async stores=>{
  const project=await existing(stores.projects,id);
  const [edits,checkpoints,owners]=await Promise.all([
   request(stores.edits.index('project').getAllKeys(id)),
   request(stores.checkpoints.index('project').getAllKeys(id)),
   request(stores.projects.index('foundation').count(project.foundationId))
  ]);
  for(const key of edits)stores.edits.delete(key);
  for(const key of checkpoints)stores.checkpoints.delete(key);
  stores.projects.delete(id);
  if(owners===1){
   stores.foundations.delete(project.foundationId);
   stores.caches.delete(project.foundationId);
  }
 });
}

export function listCheckpoints(id) {
 return transaction(['checkpoints'],'readonly',({checkpoints})=>new Promise((resolve,reject)=>{
  const req=checkpoints.index('project').openCursor(IDBKeyRange.only(id));
  const rows=[];
  req.onsuccess=()=>{
   const cursor=req.result;
   if(!cursor)return resolve(rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));
   const {id,name,createdAt}=cursor.value;
   rows.push({id,name,createdAt});
   cursor.continue();
  };
  req.onerror=()=>reject(req.error);
 }));
}

async function checkpoint(stores,project,name,recoveryId) {
 if(!recoveryId){
  const ids=await request(stores.checkpoints.index('project').getAllKeys(project.id));
  const count=ids.filter(key=>!RECOVERY_CHECKPOINTS.has(key[1])).length;
  if(count>=5)throw Error('A campaign can hold five named checkpoints. Remove one before creating another.');
 }
 const edits=await getEdits(stores.edits,project.id);
 stores.checkpoints.put({projectId:project.id,id:recoveryId??crypto.randomUUID(),name,createdAt:new Date().toISOString(),planet:project.planet,edits});
}

export function createCheckpoint(id,name) {
 return transaction(['projects','edits','checkpoints'],'readwrite',async stores=>{
  await checkpoint(stores,await existing(stores.projects,id),name);
 });
}

export function deleteCheckpoint(id,checkpointId) {
 return transaction(['checkpoints'],'readwrite',({checkpoints})=>{checkpoints.delete([id,checkpointId]);});
}

export function restoreCheckpoint(id,checkpointId) {
 return transaction(['projects','edits','checkpoints'],'readwrite',async stores=>{
  const project=await existing(stores.projects,id);
  const target=await request(stores.checkpoints.get([id,checkpointId]));
  if(!target)throw Error('This checkpoint no longer exists.');
  await checkpoint(stores,project,'Before last restore','before-restore');
  const keys=await request(stores.edits.index('project').getAllKeys(id));
  for(const key of keys)if(key[1].startsWith(ARTICLE_ROW)||key[1].startsWith(IMAGE_ROW)||key[1]===INDEX_ROW)stores.edits.delete(key);
  putEdits(stores.edits,id,{...defaultEdits(),...target.edits});
  stores.projects.put({...project,simulationVersion:target.edits.simulation?.version,
   planet:target.planet,revision:project.revision+1,modifiedAt:new Date().toISOString()});
 });
}

export function saveThumbnail(id, thumbnail) {
 return transaction(['projects'],'readwrite',async ({projects})=>{
  const current=await request(projects.get(id));
  if(current&&!current.thumbnail)projects.put({...current,thumbnail});
 });
}
