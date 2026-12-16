import {supportedSimulationVersions} from '../simulation/engine.js';
import {LAYER_KEYS} from '../world/map-layers.js';
import {Zip, ZipDeflate, inflateSync} from '../vendor/fflate.js';
import {validateManifest, validateEdits, validateRaster, MiB, MAX_ARCHIVE_ENTRY as MAX_ENTRY,
 MAX_ARCHIVE_CONTENTS as MAX_ARCHIVE, MODULES, APP_VERSION} from './project-schema.js?v=0.3.45';
import {emptyStudio,validateStudio,MAX_IMAGE_SIZE,IMAGE_TYPES} from '../studio/model.js?v=0.2.0';
import {hydrateArticle,splitArticle,upgradeStudio} from '../studio/storage.js?v=0.2.0';

const mediaPath=id=>'studio/media/'+id;
const mediaEntry=/^studio\/media\/[A-Za-z0-9_-]{1,128}$/;

const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
const properties={
 planet:'planet.json',
 rivers:'hydrology/river-edits.json',
 paint:'resources/paint.json',
 generation:'resources/generation.json',
 labels:'civilizations/label-positions.json',
 geology:'geography/geological-zones.json',
 studio:'studio/world.json'
};
const binary={
 data:['geography/surface.rgba',Uint8Array],
 temperature:['geography/temperature.bin',Uint8Array],
 riverSegments:['hydrology/source-segments.f32',Float32Array],
 ownership:['civilizations/ownership.u16',Uint16Array],
 boundaries:['civilizations/boundaries.f32',Float32Array]
};
const layerPath=kind=>'sources/'+kind+'.geojson';
const allowed=new Set(['simulation/state.json',...LAYER_KEYS.map(layerPath),'manifest.json','geography/raster.json','assets/thumbnail.webp',
 'sources/geography.json','sources/rivers.geojson',...Object.values(properties),...Object.values(binary).map(([path])=>path)]);
const bytes=value=>new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
const json=value=>encoder.encode(JSON.stringify(value));
const crcTable=Uint32Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;
 return n>>>0;
});
function crc32(data){
 let c=0xffffffff;
 for(const byte of data)c=(c>>>8)^crcTable[(c^byte)&255];
 return (c^0xffffffff)>>>0;
}

function archiveEntries(record) {
 const {project,foundation,edits}=record;
 const {foundationId,thumbnail,revision,...manifest}=project;
 Object.assign(manifest,{modules:MODULES,appVersion:APP_VERSION});
 if(foundation.type==='source')manifest.sourceNames=foundation.files.map(file=>file.name);
 const layers=Object.entries(edits.layers??{});
 if(layers.length)manifest.layerNames=Object.fromEntries(layers.map(([kind,file])=>[kind,file.name]));
 if(project.simulationVersion!==undefined&&project.simulationVersion!==edits.simulation?.version)
  throw Error('Missing or incompatible simulation module.');
 if(edits.simulation)manifest.simulationVersion=edits.simulation.version;
 const files=new Map([['manifest.json',json(manifest)]]);
 if(edits.simulation)files.set('simulation/state.json',json(edits.simulation));
 for(const [kind,file] of layers)files.set(layerPath(kind),file);
 for(const [key,path] of Object.entries(properties)){
  if(key!=='studio'){files.set(path,json(edits[key]));continue;}
  const studio=upgradeStudio(edits.studio);
  const articles=studio.articles.map(article=>splitArticle(article,(id,blob)=>{
   const name=mediaPath(id);
   if(files.has(name))throw Error('Duplicate article image ID.');
   files.set(name,blob);
  }));
  files.set(path,json({...studio,articles}));
 }
 if(thumbnail)files.set('assets/thumbnail.webp',thumbnail);
 if(foundation.type==='source'){
  const [geography,rivers]=foundation.files;
  files.set('sources/geography.json',geography);
  if(rivers)files.set('sources/rivers.geojson',rivers);
 } else {
  const {data,temperature,riverSegments,politics,cellData,...meta}=foundation.raster;
  const {ownership,boundaries,...political}=politics??{};
  if(politics)meta.politics=political;
  const arrays={data,temperature,riverSegments,ownership,boundaries};
  files.set('geography/raster.json',json(meta));
  for(const [name,[path]] of Object.entries(binary))if(arrays[name])files.set(path,bytes(arrays[name]));
 }
 return files;
}

const length=data=>data.byteLength??data.size;

function usage(entries) {
 let total=0,largest=0;
 for(const value of entries.values()){
  total+=length(value);
  largest=Math.max(largest,length(value));
 }
 return {total,largest,count:entries.size,limit:MAX_ARCHIVE,entryLimit:MAX_ENTRY,maxEntries:65535};
}

export function archiveUsage(record) {
 return usage(archiveEntries(record));
}

export async function exportArchive(record, progress=()=>{}) {
 validateManifest(record.project);
 validateEdits(record.edits);
 const entries=archiveEntries(record);
 const {total,largest,count,maxEntries}=usage(entries);
 if(count>maxEntries||total>MAX_ARCHIVE||largest>MAX_ENTRY){
  const size=(total/MiB).toFixed(1), entry=(largest/MiB).toFixed(1);
  throw Error('This world exceeds the portable archive limits. Expanded size: '+size+
   ' / 640 MiB. Largest entry: '+entry+' / 384 MiB. Files: '+count+' / '+maxEntries+'.');
 }
 const chunks=[];
 let error,finished=false,completed=0;
 const zip=new Zip((err,data,final)=>{
  if(err)error=err;
  if(data?.length)chunks.push(data);
  if(final)finished=true;
 });
 for(const [name,data] of entries){
  const file=new ZipDeflate(name,{level:3});
  zip.add(file);
  const size=length(data);
  // Read large source blobs in bounded chunks. This runs outside the UI thread.
  for(let offset=0;offset<size;offset+=1024*1024){
   const end=Math.min(size,offset+1024*1024);
   const chunk=data instanceof Blob?new Uint8Array(await data.slice(offset,end).arrayBuffer()):data.subarray(offset,end);
   file.push(chunk,false);
   if(error)throw error;
   completed+=chunk.length;
   progress(completed/total);
  }
  file.push(new Uint8Array(),true);
  if(error)throw error;
 }
 zip.end();
 if(error||!finished)throw error??Error('The world archive did not finish.');
 return new Blob(chunks,{type:'application/zip'});
}

// V1 accepts regular, single-volume ZIP entries. Central-directory sizes are
// checked before allocating buffers, then each extracted file is verified by CRC.
async function directory(blob){
 if(blob.size<22||blob.size>MAX_ARCHIVE+4*MiB)throw Error('Invalid world archive size.');
 const end=new DataView(await blob.slice(-22).arrayBuffer());
 if(end.getUint32(0,true)!==0x06054b50||end.getUint16(20,true)!==0||
  end.getUint16(4,true)||end.getUint16(6,true))throw Error('Invalid world archive directory.');
 const count=end.getUint16(10,true),size=end.getUint32(12,true),offset=end.getUint32(16,true);
 if(!count||count!==end.getUint16(8,true)||offset+size!==blob.size-22||size>16*MiB)throw Error('Invalid world archive directory.');
 const dir=new DataView(await blob.slice(offset,offset+size).arrayBuffer()),entries=new Map();
 let at=0,total=0;
 for(let i=0;i<count;i++){
  if(at+46>size||dir.getUint32(at,true)!==0x02014b50)throw Error('Truncated world archive directory.');
  const method=dir.getUint16(at+10,true),flags=dir.getUint16(at+8,true),crc=dir.getUint32(at+16,true),
   compressed=dir.getUint32(at+20,true),original=dir.getUint32(at+24,true),nameLength=dir.getUint16(at+28,true),
   extra=dir.getUint16(at+30,true),comment=dir.getUint16(at+32,true),local=dir.getUint32(at+42,true);
  const next=at+46+nameLength+extra+comment;
  if(next>size||local+30>offset||![0,8].includes(method)||(flags&1)||original>MAX_ENTRY)throw Error('Invalid world archive entry.');
  const name=decoder.decode(new Uint8Array(dir.buffer,at+46,nameLength));
  if((!allowed.has(name)&&!mediaEntry.test(name))||entries.has(name))throw Error('Unsupported or duplicate world archive entry.');
  total+=original;
  if(total>MAX_ARCHIVE)throw Error('Expanded world archive is too large.');
  entries.set(name,{method,crc,compressed,original,local,limit:offset});
  at=next;
 }
 if(at!==size)throw Error('Invalid world archive directory size.');
 return entries;
}

async function extract(blob,name,entry){
 const {local,limit,compressed,original,method,crc}=entry;
 const header=new DataView(await blob.slice(local,local+30).arrayBuffer());
 if(header.getUint32(0,true)!==0x04034b50||header.getUint16(8,true)!==method||header.getUint16(6,true)&1)
  throw Error('Invalid archive header for '+name+'.');
 const nameLength=header.getUint16(26,true),extra=header.getUint16(28,true);
 const start=local+30+nameLength+extra;
 if(start+compressed>limit||decoder.decode(await blob.slice(local+30,local+30+nameLength).arrayBuffer())!==name)
  throw Error('Invalid archive location for '+name+'.');
 const raw=new Uint8Array(await blob.slice(start,start+compressed).arrayBuffer());
 const data=method===0?raw:inflateSync(raw,{out:new Uint8Array(original+1)});
 if(data.length!==original||crc32(data)!==crc)throw Error('Corrupt project data in '+name+'.');
 return data;
}

export async function importArchive(blob,progress=()=>{}){
 const entries=await directory(blob);
 let count=0;
 const read=async name=>{
  if(!entries.has(name))throw Error('Missing '+name+' in the world archive.');
  const data=await extract(blob,name,entries.get(name));
  progress(++count/entries.size);
  return data;
 };
 const readJson=async path=>JSON.parse(decoder.decode(await read(path)));
 const project=validateManifest(await readJson('manifest.json'));
 if(project.simulationVersion!==undefined&&!supportedSimulationVersions.includes(project.simulationVersion))throw Error('Unsupported simulation module.');
 if(entries.has('simulation/state.json')!==Boolean(project.simulationVersion))throw Error('Missing or unexpected simulation module.');
 const edits={layers:{},simulation:project.simulationVersion?await readJson('simulation/state.json'):null};
 if(project.simulationVersion&&!edits.simulation)throw Error('Missing simulation state.');
 if(project.layerNames!==undefined){
  if(!project.layerNames||typeof project.layerNames!=='object'||Array.isArray(project.layerNames))throw Error('Invalid layer manifest.');
  for(const [kind,name] of Object.entries(project.layerNames)){
   if(!LAYER_KEYS.includes(kind)||typeof name!=='string')throw Error('Unknown map layer.');
   edits.layers[kind]=new File([await read(layerPath(kind))],/\.(geo)?json$/i.test(name)?name:kind+'.geojson',{type:'application/geo+json'});
  }
 }
 for(const [key,path] of Object.entries(properties)){
  if(key==='studio'){
   if(!project.modules.studio){edits.studio=emptyStudio();continue;}
   const studio=await readJson(path);
   if(project.modules.studio===1){
    validateStudio(studio,true);
    edits.studio=upgradeStudio(studio);
   }else{
    if(!Array.isArray(studio?.articles))throw Error('Invalid studio articles.');
    if(project.modules.studio>=3&&!Array.isArray(studio.settlements))throw Error('Invalid studio settlements.');
    if(project.modules.studio>=4&&!['civilizations','territory','sourceMask'].every(key=>Array.isArray(studio[key])))
     throw Error('Invalid authored civilization data.');
    const images=new Map();
    for(const [name,entry] of entries){
     if(!mediaEntry.test(name))continue;
     if(entry.original>MAX_IMAGE_SIZE)throw Error('An article image is too large.');
     images.set(name,await read(name));
    }
    const articles=studio.articles.map(article=>hydrateArticle(article,(id,type)=>{
     const name=mediaPath(id);
     const bytes=images.get(name);
     if(!bytes||!IMAGE_TYPES.has(type))throw Error('Missing or invalid article image.');
     images.delete(name);
     return new Blob([bytes],{type});
    }));
    if(images.size)throw Error('Unexpected article images.');
    edits.studio=upgradeStudio({...studio,articles});
   }
   continue;
  }
  edits[key]=await readJson(path);
 }
 validateEdits(edits);
 if(entries.has('assets/thumbnail.webp')){
  if(entries.get('assets/thumbnail.webp').original>MiB)throw Error('Project thumbnail is too large.');
  const thumbnail=await read('assets/thumbnail.webp');
  if(thumbnail.length<12||decoder.decode(thumbnail.subarray(0,4))!=='RIFF'||
   decoder.decode(thumbnail.subarray(8,12))!=='WEBP')throw Error('Invalid project thumbnail.');
  project.thumbnail=new Blob([thumbnail],{type:'image/webp'});
 }
 if(project.foundationType==='source'){
  const sourceName=(index,fallback)=>{
   const name=project.sourceNames?.[index];
   return typeof name==='string'&&name.length<=300&&/\.(geo)?json$/i.test(name)?name:fallback;
  };
  const files=[new File([await read('sources/geography.json')],sourceName(0,'world-geography.json'),{type:'application/json'})];
  if(entries.has('sources/rivers.geojson'))files.push(new File([await read('sources/rivers.geojson')],sourceName(1,'world-rivers.geojson')));
  if(count!==entries.size)throw Error('Unexpected data for a source project.');
  return {project,edits,files};
 }
 const surface=await readJson('geography/raster.json');
 for(const [key,[path,Type]] of Object.entries(binary)){
  if(!entries.has(path))continue;
  const data=await read(path);
  if(data.length%Type.BYTES_PER_ELEMENT)throw Error('Invalid raster data in '+path+'.');
  const array=new Type(data.buffer,data.byteOffset,data.byteLength/Type.BYTES_PER_ELEMENT);
  if(key==='ownership'||key==='boundaries'){
   if(!surface.politics)throw Error('Missing political metadata.');
   surface.politics[key]=array;
  }else surface[key]=array;
 }
 if(count!==entries.size)throw Error('Unexpected data for a raster project.');
 return {project,edits,surface:validateRaster(surface)};
}
