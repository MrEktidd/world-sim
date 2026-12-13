import {collectionKind,LAYER_KEYS,parseLayer} from './world/map-layers.js';
// The raster is a derived render cache, not the canonical world model.
import {derivePlanet} from './planet-model.js';
import {makeRiver,fromGeoJSON,deriveRivers,applyRiverAlpha} from './river-model.js';
import {importPolitics,importPoliticalDetails} from './politics-model.js?v=0.2.0';
import {buildCellData,cellRings,cellTransfers} from './world/cell-data.js';
import {importGoods} from './resource-model.js?v=0.1.72';
const W=4096,H=2048;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let current=null;
function make(name,source){return {width:W,height:H,data:new Uint8Array(W*H*4),name,source,cells:0,rivers:0,notes:[]}}
function xy(lon,lat){return [(lon+180)/360*W,(90-lat)/180*H]}
function poly(data, rings, elevation, biome, type, temperature = null, temp = 0, ownership = null, state = 0) {
 const [points]=rings;
 if (points.length < 3) return;
 const min = clamp(Math.floor(Math.min(...points.map(p => p[1]))), 0, H - 1);
 const max = clamp(Math.ceil(Math.max(...points.map(p => p[1]))), 0, H - 1);
 for (let y = min; y <= max; y++) {
  const hits = [];
  for(const ring of rings){
   for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j], scan = y + .5;
    if ((a[1] > scan) !== (b[1] > scan)) hits.push(a[0] + (scan - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
   }
  }
  hits.sort((a, b) => a - b);
  for (let k = 0; k + 1 < hits.length; k += 2) {
   const start = Math.max(0, Math.ceil(hits[k] - .5));
   const end = Math.min(W - 1, Math.floor(hits[k + 1] - .5));
   for (let x = start; x <= end; x++) {
    const pixel = y * W + x, i = pixel * 4;
    data[i] = elevation;
    data[i + 1] = biome;
    data[i + 2] = type;
    if (temperature) temperature[pixel] = temp;
    if (ownership) ownership[pixel] = state;
   }
  }
 }
}
function line(data,points){for(let j=1;j<points.length;j++){const a=points[j-1],b=points[j];const d=Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])));if(d>W/2)continue;for(let k=0;k<=d;k++){const t=d?k/d:0,x=Math.round(a[0]+(b[0]-a[0])*t),y=Math.round(a[1]+(b[1]-a[1])*t);if(x>=0&&x<W&&y>=0&&y<H)data[(y*W+x)*4+3]=255;}}}
function fmgCoordinates(j){
 const p=j.pack;
 const geo=j.mapCoordinates||j.settings?.options?.map?.geography?.coordinates,w=j.info.width,h=j.info.height;
 if(!geo||!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||!['lonW','lonT','latN','latT'].every(key=>Number.isFinite(geo[key]))||!Array.isArray(p.vertices)||!p.cells?.length||!Array.isArray(p.cells))throw Error('Invalid FMG full export');
 return ([x,y])=>[geo.lonW+x/w*geo.lonT,geo.latN-y/h*geo.latT];
}
function fromFMG(j){
 const s=make(j.info.mapName||'Imported world','FMG full JSON'),p=j.pack;
 const geographic=fmgCoordinates(j);
 s.cellData=buildCellData(j,geographic);
 const pos=point=>xy(...geographic(point));
 s.goods=importGoods(j,geographic);
 const politics=importPolitics(p,geographic,W,H);
 if (politics) {
  s.politics = politics.model;
  importPoliticalDetails(s.politics,j.settings??{},p);
 }
 const ownership=politics?.model.ownership.length?politics.model.ownership:null;
 const vertices=p.vertices.some((v,i)=>v?.i!=null&&v.i!==i)?new Map(p.vertices.map((v,i)=>[v?.i??i,v?.p])):null;
 const vertex=id=>vertices?vertices.get(id):p.vertices[id]?.p;
 const centers=p.cells.some((c,i)=>c.i!=null&&c.i!==i)?new Map(p.cells.map((c,i)=>[c.i??i,c.p])):null;
 const center=id=>centers?centers.get(id):p.cells[id]?.p;
 for(const [index,c] of p.cells.entries()){
  const type=c.h>=20?1:p.features?.[c.f]?.type==='lake'?2:0;
  const value=s.cellData.columns.temperature?.[index];
  const temp=type===1&&typeof value==='number'&&Number.isFinite(value)?Math.round(clamp(value,-79,60))+81:0;
  if(temp&&!s.temperature)s.temperature=new Uint8Array(W*H);
  const state=type===1?politics?.slots.get(c.state)??0:0;
  poly(s.data,[(c.v??[]).map(vertex).filter(Boolean).map(pos)],clamp(c.h,0,100),c.biome||0,type,s.temperature,temp,ownership,state);
 }
 s.planet=derivePlanet(j);s.cells=p.cells.length;s.riverModel=[];
 for(const r of p.rivers||[]){
  if(!r?.cells)continue;
  const points=r.cells.map(center).filter(Boolean).map(pos);
  const record=makeRiver(r.i??r.id??'river-'+s.riverModel.length,points,r);
  if(record.nodes.length>=2)s.riverModel.push(record);
 }
 refreshRivers(s);
 s.notes.push('River centerlines approximated from FMG cell centers. Import river GeoJSON for exact paths.');
 return s;
}
function fromCells(json,name){
 const s=make(name,'Cell GeoJSON');
 const data=s.cellData=buildCellData(json);
 for(let index=0;index<data.ids.length;index++){
  const type=data.kinds[index];
  if(type===255)continue;
  const v=data.columns.elevation?.[index]??0, h=type===1?
   18+Math.sqrt(Math.max(0,v/3.28084)):clamp(19+v/100,0,19);
  const value=data.columns.temperature?.[index];
  const temp=type===1&&Number.isFinite(value)?Math.round(clamp(value,-79,60))+81:0;
  if(temp&&!s.temperature)s.temperature=new Uint8Array(W*H);
  const rings=cellRings(data,index);
  if(!rings.length)continue;
  const start=Math.floor((data.bounds[index*4]+180)/360),end=Math.floor((data.bounds[index*4+2]+180)/360);
  for(let turn=start;turn<=end;turn++){
   const points=rings.map(ring=>Array.from({length:ring.length/2},(_,i)=>xy(ring[i*2]-360*turn,ring[i*2+1])));
   poly(s.data,points,Number.isFinite(h)?clamp(Math.round(h),0,100):0,data.columns.biome?.[index]||0,type,s.temperature,temp);
  }
 }
 s.cells=data.ids.length;s.riverModel=[];
 s.notes.push('GeoJSON elevations are approximated from exported height values; full FMG JSON is preferred.');
 return s;
}
function refreshRivers(s){const {segments,alpha}=deriveRivers(s.riverModel,s.width,s.height);applyRiverAlpha(s.data,alpha);s.riverSegments=segments;s.rivers=s.riverModel.length;s.riverEdited=false;}
function addRivers(s,j){s.riverModel=fromGeoJSON(j);refreshRivers(s);s.notes=s.notes.filter(n=>!n.startsWith('River centerlines')&&!n.startsWith('River paths from GeoJSON'));s.notes.push('Editable river paths from GeoJSON; visual widths estimated from discharge.');}
self.onmessage=async ({data})=>{
 try {
  if(Object.hasOwn(data,'restore')){current=data.restore;return;}
  const task=!Array.isArray(data);
  const files=task?data.files:data;
  const layers={},layerFiles={};
  let full=null,cells=null,rivers=null;
  for(const file of files){
   postMessage({progress:'Reading '+file.name});
   if(!/\.geojson$|\.json$/i.test(file.name))throw Error('Choose an Azgaar Full JSON or a compatible GeoJSON export.');
   const json=JSON.parse(await file.text());
   if(json?.pack&&json.info){
    if(full||cells)throw Error('Choose one geography export per world.');
    full={json,file};
   }else if(json?.type==='FeatureCollection'&&Array.isArray(json.features)){
    const kind=collectionKind(json);
    if(LAYER_KEYS.includes(kind)){
     if(layers[kind])throw Error('Choose only one '+kind+' GeoJSON export.');
     layers[kind]=parseLayer(kind,json);
     layerFiles[kind]=file;
    }else if(kind==='cells'){
     if(full||cells)throw Error('Choose one geography export per world.');
     cells={json,file};
    }else if(kind==='rivers'){
     if(rivers)throw Error('Choose one Rivers GeoJSON export.');
     rivers={json,file};
    }else throw Error('Unsupported GeoJSON geometry.');
   }else throw Error('Unsupported world export.');
  }
  if(task&&data.layersOnly){
   if(full||cells||rivers||!Object.keys(layers).length)throw Error('Choose Routes, Markers or Zones GeoJSON.');
   for(const [i,key] of (data.expected??[]).entries()){
    if(layerFiles[key]!==files[i])throw Error('Incorrect source file for '+key+'.');
   }
   postMessage({result:{layers,layerFiles}});
   return;
  }
  if(task&&data.riversOnly){
   if(full||cells||!rivers)throw Error('Choose Rivers GeoJSON. To import another geography, create a new world.');
   postMessage({result:fromGeoJSON(rivers.json)});
   return;
  }
  if(task&&data.cellsOnly){
   postMessage({progress:'Indexing retained source cells'});
   const cellData=full?buildCellData(full.json,fmgCoordinates(full.json)):cells?buildCellData(cells.json):null;
   if(!cellData)throw Error('The retained source has no geographical cells.');
   postMessage({result:cellData},cellTransfers(cellData));
   return;
  }
  postMessage({progress:'Rasterizing world geography'});
  let surface;
  if(full)surface=fromFMG(full.json);
  else if(cells)surface=fromCells(cells.json,cells.file.name.replace(/\s+Cells.*|\.geojson$/i,''));
  const base=task?null:current;
  if(!surface&&rivers&&base)surface={...base,data:base.data.slice(),notes:[...base.notes]};
  if(!surface)throw Error('Choose an Azgaar Full JSON or Cells GeoJSON geography export.');
  if(rivers)addRivers(surface,rivers.json);
  if(task){
   const sourceFiles=[(full??cells)?.file,rivers?.file].filter(Boolean);
   postMessage({result:{surface,sourceFiles,layers,layerFiles}},[surface.data.buffer,...(surface.cellData?cellTransfers(surface.cellData):[])]);
  }else{
   current=surface;
   const copy=surface.data.slice();
   postMessage({surface:{...surface,data:copy}},[copy.buffer]);
  }
 }catch(error){postMessage({error:error.message});}
};
