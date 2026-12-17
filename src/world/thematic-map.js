import {landArea} from './hydrology.js';
import {readGeographicId} from './civilization.js';
import {DENSITY_STOPS,THEMATIC_FIELDS,UNKNOWN_COLOR,UNASSIGNED_COLOR,thematicColor} from './thematic-data.js';

const $=id=>document.getElementById(id);
const names={state:'Political',culture:'Cultures',religion:'Religions',province:'Provinces',population:'Population density'};
export class ThematicMap {
 constructor(onChange,open){
  this.onChange=onChange;
  this.open=open;
  this.mode=0;
  this.request=0;
  this.select=$('thematic-selection');
  this.select.onchange=()=>this.switch(this.mode,this.directory,this.radius);
  $('thematic-open').onclick=()=>this.open(this.kind+':'+this.select.value);
 }

 reset(cells,politics){
  this.worker?.terminate();
  this.worker=null;
  this.cells=cells;
  this.politics=politics;
  this.key=null;
  this.image=null;
  this.selectionKind=null;
  this.values=new Map();
  this.request++;
  this.refreshAvailability();
 }

 get texture(){return this.key?.startsWith(this.kind+'/')?this.image:null;}

 refreshAvailability(){
  for(const option of $('atlas-thematic-mode').options){
   const kind=THEMATIC_FIELDS[option.value];
   if(kind)option.disabled=!this.supported(kind)||(['culture','religion','province'].includes(kind)&&(this.directory?.cells.mask.has(kind)||!this.cells?.columns[kind]));
  }
 }
 supported(kind) {
  return Boolean(kind==='state'&&this.politics?.ownership.length||this.cells&&
   (kind!=='population'||this.cells.populationScale!==null||this.directory?.cells.layers.has('population')));
 }

 switch(mode,directory,radius){
  this.mode=mode;
  this.directory=directory;
  this.radius=radius;
  this.refreshAvailability();
  this.kind=THEMATIC_FIELDS[mode];
  $('thematic-legend').hidden=!this.kind;
  if(!this.kind)return;
  const {kind,cells}=this, supported=this.supported(kind);
  $('thematic-title').textContent=names[kind];
  $('thematic-status').textContent=supported?'':'This world has no source data for this view.';
  const rasterPolitics=kind==='state'&&!cells&&supported;
  const field=kind!=='population'&&supported&&!rasterPolitics;
  this.select.hidden=!field;
  if(field){
   const resolved=directory.cells;
   const weightsKey=kind+'/'+resolved.layerRevision(kind);
   if(!this.values.has(weightsKey)){
    const weights=new Map();
    for(let index=0;index<cells.ids.length;index++){
     const value=resolved.value(index,kind);
     const area=landArea(cells,index);
     if(value&&cells.kinds[index]!==0&&cells.kinds[index]!==2)weights.set(value,(weights.get(value)??0)+(area>0?area:0));
    }
    for(const key of this.values.keys())if(key.startsWith(kind+'/'))this.values.delete(key);
    this.values.set(weightsKey,[...weights.keys()].sort((a,b)=>weights.get(b)-weights.get(a)));
   }
   const previous=this.selectionKind===kind?this.select.value:'';
   this.legendValues=this.values.get(weightsKey);
   const options=this.legendValues.map(id=>[id,directory.entry(kind+':'+id)?.name??'Unresolved · '+id]);
   options.sort((a,b)=>a[1].localeCompare(b[1]));
   this.select.replaceChildren(new Option('All '+names[kind].toLowerCase(),''),...options.map(([id,name])=>new Option(name,id)));
   this.select.value=options.some(([id])=>String(id)===previous)?previous:'';
  }
  this.selectionKind=kind;
  const selected=field&&this.select.value!==''?readGeographicId(this.select.value):null;
  const colors=Object.fromEntries([...directory.entries.values()].filter(entry=>entry.type===kind)
   .map(entry=>[entry.record.id??entry.record.i,entry.record.source?.color??entry.record.color]));
  const census=kind==='population'&&directory.cells.mask.has(kind)?directory.censusRevision:'';
  const key=[kind,census,selected,directory.cells.layerRevision(kind),JSON.stringify(colors),kind==='population'?radius:''].join('/');
  $('thematic-open').hidden=!field||!selected||!directory.entry(kind+':'+selected);
  this.renderLegend(kind,selected,colors,field);
  if(rasterPolitics)$('thematic-note').textContent='Imported territory · atlas raster';
  if(!supported||rasterPolitics||key===this.key)return;
  this.key=key;
  this.image=null;
  $('thematic-status').textContent='Preparing map…';
  if(!this.worker){
   this.worker=new Worker(new URL('./thematic-worker.js?v=0.3.71',import.meta.url),{type:'module'});
   this.worker.postMessage({cells});
   this.worker.onmessage=({data})=>{
    if(data.request!==this.request)return;
    if(data.error){this.failed();return;}
    this.image=data;
    $('thematic-status').textContent='';
    this.onChange();
   };
   this.worker.onerror=()=>this.failed();
  }
  const patches=directory.cells.rowPatches().flatMap(([row,patch])=>Object.hasOwn(patch,kind)?[[row,patch[kind]]]:[]);
  if(kind==='population'&&directory.cells.mask.has(kind)){
   const censusByCell=new Map();
   for(const town of directory.burgs.values()){
    if(!town.position)continue;
    const row=directory.cells.pick(...town.position);
    if(row>=0)censusByCell.set(row,(censusByCell.get(row)??0)+(town.population??0));
   }
   for(const [row,population] of censusByCell){
    const area=landArea(cells,row)*radius**2;
    if(area>0)patches.push([row,population/area]);
   }
  }
  this.worker.postMessage({request:++this.request,settings:{kind,radius,selected,colors,patches,
   masked:directory.cells.mask.has(kind)}});
  this.onChange();
 }

 failed(){
  this.key=null;
  this.worker?.terminate();
  this.worker=null;
  $('thematic-status').textContent='This thematic view could not be prepared.';
  this.onChange();
 }

 renderLegend(kind,selected,colors,field){
  const legend=$('thematic-keys');
  legend.replaceChildren();
  const swatch=(label,color)=>{
   const item=document.createElement('span'),square=document.createElement('i');
   square.style.backgroundColor=color;
   item.append(square,label);
   legend.append(item);
  };
  if(kind==='population'){
   for(const [value,color] of DENSITY_STOPS)swatch(String(value)+(value===500?'+':''),color);
   $('thematic-note').textContent=this.directory.cells.layers.has('population')?
    'People/km² · settlement population divided by cell area.':this.cells?.format==='geojson'?
    'People/km² · exported population includes settlements.':'People/km² · imported rural population with settlements excluded.';
  }else{
   const visible=selected?[selected]:field?this.legendValues.slice(0,5):[];
   for(const id of visible)swatch(this.directory.entry(kind+':'+id)?.name??'Unresolved · '+id,thematicColor(kind,id,colors[id]));
   swatch('Unassigned',UNASSIGNED_COLOR);
   $('thematic-note').textContent='Resolved territory';
  }
  swatch('Missing data',UNKNOWN_COLOR);
 }
}
