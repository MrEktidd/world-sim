import {validHydrology} from '../world/hydrology.js';
import {goods} from '../definitions/dawn.js';
import {LAYER_KEYS} from '../world/map-layers.js';
import {RESOURCE_GENERATION_VERSION,validResourceGeneration} from '../resource-rules.js';
import {validPlacement} from '../world/world-placement.js';

import {emptyStudio,validateStudio} from '../studio/model.js?v=0.2.61';

export const APP_VERSION = '0.2.61';
export const FORMAT_VERSION = 1;
const LEGACY_MODULES = {geography:1, hydrology:1, resources:1, politics:1};
export const MODULES = Object.freeze({...LEGACY_MODULES, studio:4});
export const EDIT_MODULES = ['planet', 'rivers', 'paint', 'geology', 'labels', 'generation', 'studio'];
export const MiB = 1024 * 1024;
export const MAX_ARCHIVE_ENTRY = 384 * MiB;
export const MAX_ARCHIVE_CONTENTS = 640 * MiB;
// Leave room in a portable archive for the project's authored modules.
export const MAX_SOURCE_CONTENTS = 576 * MiB;

export function validateSourceFiles(files) {
 if (!files.length || files.length > 5 || files.some(file => file.size > MAX_ARCHIVE_ENTRY))
  throw Error('Choose one geography export and optional Rivers, Routes, Markers and Zones GeoJSON (up to 384 MiB per file).');
 if (files.reduce((sum, file) => sum + file.size, 0) > MAX_SOURCE_CONTENTS)
  throw Error('Choose source files totaling 576 MiB or less to leave room for world edits in a backup.');
}

export function defaultEdits() {
 return {simulation:null,layers:{}, planet:{}, rivers:null, paint:[], geology:[], labels:[], generation:{resources:RESOURCE_GENERATION_VERSION}, studio:emptyStudio()};
}

export function metadata(name, description = '') {
 name = String(name).trim();
 if (!name || name.length > 100) throw Error('Enter a campaign name between 1 and 100 characters.');
 if (typeof description !== 'string' || description.length > 1000) throw Error('Keep the description under 1,000 characters.');
 return {name, description:description.trim()};
}

export function newProject({surface, foundation, name, description = '', createdAt}) {
 const now = new Date().toISOString();
 return {
  format:'worldbuilder', formatVersion:FORMAT_VERSION, appVersion:APP_VERSION,
  id:crypto.randomUUID(), foundationId:foundation.id, ...metadata(name ?? surface.name ?? 'Untitled World', description),
  createdAt:createdAt ?? now, modifiedAt:now, archived:false, revision:0, modules:{...MODULES},
  seed:String(surface.planet?.seed ?? surface.planet?.id ?? ''),
  planet:{radiusKm:surface.planet?.radiusKm ?? null},
  foundationType:foundation.type, provider:foundation.provider, foundationBytes:foundation.bytes
 };
}

const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const point = (v, length) => Array.isArray(v) && v.length === length && v.every(Number.isFinite);
const validDate = v => typeof v === 'string' && Number.isFinite(Date.parse(v));
const accept = (condition, name) => { if (!condition) throw Error('Invalid project '+name+'.'); };

export function validateManifest(value) {
 accept(object(value) && value.format === 'worldbuilder', 'manifest');
 if (value.formatVersion !== FORMAT_VERSION) throw Error('Unsupported world format version '+String(value.formatVersion)+'.');
 const studioVersion=value.modules?.studio;
 const versions=[1,2,3].includes(studioVersion)?{...LEGACY_MODULES,studio:studioVersion}:
  Object.hasOwn(value.modules??{},'studio')?MODULES:LEGACY_MODULES;
 accept(object(value.modules) && Object.keys(value.modules).length === Object.keys(versions).length &&
  Object.entries(versions).every(([key, version]) => value.modules[key] === version), 'module versions');
 const names = metadata(value.name, value.description);
 accept(typeof value.name === 'string' && typeof value.id === 'string' && value.id.length <= 128 &&
  validDate(value.createdAt) && validDate(value.modifiedAt), 'identity');
 accept(['source','raster'].includes(value.foundationType) && typeof value.provider === 'string' &&
  typeof value.seed === 'string' && value.seed.length <= 256 && object(value.planet), 'foundation metadata');
 return {...value,...names};
}

export function validateEdits(edits) {
 accept(object(edits) && EDIT_MODULES.every(key => Object.hasOwn(edits,key)), 'authored modules');
 if(edits.layers!==undefined)accept(object(edits.layers)&&Object.entries(edits.layers).every(([key,file])=>
  LAYER_KEYS.includes(key)&&file instanceof File&&file.size<=MAX_ARCHIVE_ENTRY),'map layers');
 accept(object(edits.planet) && (edits.planet.radius == null ||
  (Number.isFinite(edits.planet.radius) && edits.planet.radius >= 10 && edits.planet.radius <= 10000000)) && validPlacement(edits.planet.placement), 'planet settings');
 accept(validHydrology(edits.planet.hydrology),'generated lake catalog');
 accept(edits.rivers === null || (Array.isArray(edits.rivers) && edits.rivers.every(river =>
  object(river) && typeof river.id === 'string' && typeof river.name === 'string' &&
  Number.isFinite(river.widthScale) && Array.isArray(river.nodes) && river.nodes.length >= 2 &&
  river.nodes.every(node=>point(node,2)) && object(river.properties))), 'river edits');
 accept(Array.isArray(edits.paint) && edits.paint.every(stroke => object(stroke) && typeof stroke.resource === 'string' &&
  Number.isFinite(stroke.radius) && stroke.radius > 0 && stroke.radius <= .12 && Number.isFinite(stroke.phase) &&
  Array.isArray(stroke.centers) && stroke.centers.length && stroke.centers.every(center => point(center,3) &&
   Math.abs(Math.hypot(...center)-1)<.001) && (stroke.breaks === undefined || (Array.isArray(stroke.breaks) &&
   stroke.breaks.every(index => Number.isInteger(index) && index > 0 && index < stroke.centers.length)))), 'resource paint');
 accept(Array.isArray(edits.labels) && edits.labels.every(row => Array.isArray(row) && row.length === 2 &&
  /^(?:state|burg):(?:[0-9]+|wb-[a-f0-9-]{36})$/.test(row[0]) && point(row[1],2) &&
  Math.abs(row[1][0]) <= 180 && Math.abs(row[1][1]) <= 90), 'label positions');
 accept(Array.isArray(edits.geology) && edits.geology.every(zone=>object(zone) &&
  Number.isInteger(zone.profile) && zone.profile>=1 && zone.profile<=4 && point(zone.position,4) &&
  zone.position[3]>=Math.cos(Math.PI/30) && zone.position[3]<1), 'geological zones');
 accept(validResourceGeneration(edits.generation), 'resource generation rules');
 if(edits.simulation!=null){
  const state=edits.simulation;
  accept(state.version===1,'simulation version');
  accept(Number.isSafeInteger(state.day)&&state.day>=0&&Array.isArray(state.nations)&&
   Array.isArray(state.events)&&Array.isArray(state.settlements)&&object(state.owners),'campaign state');
  for(const town of state.settlements){
   accept(Number.isSafeInteger(town?.population)&&town.population>=0,'settlement population');
   accept(object(town.inventory)&&Object.entries(town.inventory).every(([id,quantity])=>
    Object.hasOwn(goods,id)&&Number.isSafeInteger(quantity)&&quantity>=0),'settlement inventory');
  }
 }
 validateStudio(edits.studio);
 return edits;
}

export function validateRaster(surface) {
 const {width,height,data,temperature,riverSegments,politics,goods} = surface ?? {};
 accept(Number.isInteger(width) && width>0 && width<=4096 && Number.isInteger(height) && height>0 && height<=2048 &&
  data instanceof Uint8Array && data.length===width*height*4 && typeof surface.name==='string' &&
  typeof surface.source==='string' && Number.isInteger(surface.cells) && Number.isInteger(surface.rivers) &&
  Array.isArray(surface.notes) && surface.notes.every(note=>typeof note==='string'), 'geography raster');
 accept(!temperature || (temperature instanceof Uint8Array && temperature.length===width*height), 'climate raster');
 accept(!riverSegments || (riverSegments instanceof Float32Array && riverSegments.length%6===0), 'river geometry');
 accept(!politics || (politics.version===1 && politics.width===width && politics.height===height &&
  politics.ownership instanceof Uint16Array && [0,width*height].includes(politics.ownership.length) &&
  politics.boundaries instanceof Float32Array && politics.boundaries.length%4===0 &&
  (politics.boundaryOwners===undefined || (Array.isArray(politics.boundaryOwners) &&
   politics.boundaryOwners.length===politics.boundaries.length/2 &&
   politics.boundaryOwners.every(id=>Number.isSafeInteger(id)&&id>=0))) &&
  Array.isArray(politics.states) && Array.isArray(politics.burgs) &&
  [...politics.states,...politics.burgs].every(r=>object(r)&&typeof r.name==='string'&&object(r.source)&&
   (r.position===null||point(r.position,2)))), 'political data');
 accept(!goods || (goods.version===1 && Array.isArray(goods.goods) && Array.isArray(goods.deposits) &&
  goods.deposits.every(deposit=>object(deposit)&&point(deposit.position,2))), 'original deposits');
 if (surface.riverModel) validateEdits({...defaultEdits(),rivers:surface.riverModel});
 return surface;
}

export function rasterFoundation(surface, provider) {
 return {id:crypto.randomUUID(), type:'raster', provider, raster:validateRaster(surface),
  bytes:surface.data.byteLength+(surface.temperature?.byteLength??0)+(surface.politics?.ownership.byteLength??0)+
   (surface.politics?.boundaries.byteLength??0)+(surface.riverSegments?.byteLength??0)};
}

export function sourceFoundation(files, surface) {
 return {id:crypto.randomUUID(), type:'source', provider:surface.source==='FMG full JSON'?'azgaar':'cells-geojson',
  files, bytes:files.reduce((sum,file)=>sum+file.size,0)};
}
