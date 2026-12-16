import {stockTile} from './resources/stocks.js';
import {buildCellIndex,cellsInView} from './world/cell-index.js';
import {metresPerPixel} from './scale-ruler.js';
import {visibleResources} from './resources/registry.js';
import {freshwaterColor} from './resources/water-color.js';
import {ResourceQuery} from './resources/query.js';
import {waterways} from './resources/waterways.js';
import {lakeAt} from './world/hydrology.js';
import {RESOURCES,W,H,fieldAt,compositeFields} from './resource-model.js?v=0.1.77-r4';
import {viewportProjector,sample} from './geo.js';
import {ResourcePainter} from './resource-painter.js?v=0.1.78-r3';
import {rulesFor,changedResourceFields,sameResourceRules} from './resource-rules.js?v=0.1.77-r2';
import {ResourceRulesDialog} from './resource-rules-dialog.js?v=0.1.77-r3';
const $=id=>document.getElementById(id);
const fishColor=RESOURCES.find(resource=>resource.id==='fish').color;
const fishRGB=[1,3,5].map(offset=>parseInt(fishColor.slice(offset,offset+2),16)/255);
export class ResourceView {
 constructor(gl,program,change,saveEdits,savePreferences=()=>{}){
  this.savePreferences=savePreferences;
  this.gl=gl;this.change=change;this.texture=gl.createTexture();this.fields=new Map();this.selected=new Set(['copper']);this.imported=new Set();
  this.pending=new Set();this.failed=new Set();
  this.fishUniform=gl.getUniformLocation(program,'fishAtlas');
  this.fishRichnessUniform=gl.getUniformLocation(program,'fishRichness');
  this.canvas=$('resource-overlay');this.ctx=this.canvas.getContext('2d');this.generated=$('resource-generated');
  this.painter=new ResourcePainter(gl,change,()=>{});
  this.saveEdits=saveEdits;
  this.rules=new ResourceRulesDialog(RESOURCES,(generation,target,clearPaint)=>this.regenerate(generation,target,clearPaint));
  $('resource-rules-open').onclick=()=>{
   if(this.surface&&!$('resource-rules-open').hidden)this.rules.open(this.generation,
    this.painter.resource?.id??this.selected.values().next().value,this.painter.strokes.length>0);
  };
  $('resource-search').oninput=()=>this.naturalFilters();
  this.generated.onchange=()=>this.changeLayers();this.naturalFilters();
  $('resource-clear').onclick=()=>{this.stopPainting();this.selected.clear();this.naturalFilters();this.changeLayers();};
 }
 filters(container,records,selection,change){
  container.replaceChildren(...records.map(r=>{
   const label=document.createElement('label');label.className='resource-filter';
   const input=document.createElement('input');input.type='checkbox';input.checked=selection.has(r.id);
   input.onchange=()=>{
    if(input.checked)selection.add(r.id);
    else {
     selection.delete(r.id);
    }
    change();
   };
   const dot=document.createElement('span');dot.className='resource-dot';dot.style.backgroundColor=r.color;
   const name=document.createElement('span');name.textContent=r.name;label.append(input,dot,name);
   return label;
  }));
 }
 naturalFilters(){
  const container=$('resource-filters');
  const query=$('resource-search').value.trim().toLowerCase();
  const groups=Map.groupBy(visibleResources(this.generation),r=>r.group);
  const expanded=new Set([...container.querySelectorAll('details[open]')].map(d=>d.dataset.group));
  container.replaceChildren();
  for(const [name,items] of groups){
   const matches=items.filter(r=>[r.name,name,...r.tags].join(' ').toLowerCase().includes(query));
   if(!matches.length)continue;
   const section=document.createElement('details'),title=document.createElement('summary');
   section.dataset.group=name;
   section.open=!!query||expanded.has(name);
   const all=document.createElement('input');
   all.type='checkbox';all.setAttribute('aria-label','Show all '+name);
   const filters=document.createElement('div');
   filters.className='resource-filters';
   const update=()=>{
    all.checked=items.every(r=>this.selected.has(r.id));
    all.indeterminate=!all.checked&&items.some(r=>this.selected.has(r.id));
   };
   const render=()=>this.filters(filters,matches,this.selected,()=>{update();this.changeLayers();});
   all.onchange=()=>{
    for(const r of items)this.selected[all.checked?'add':'delete'](r.id);
    render();update();this.changeLayers();
   };
   title.append(all,' '+name+' · '+matches.length);
   update();render();section.append(title,filters);container.append(section);
  }
 }
 stopPainting(){
  this.painter.stop();
  this.change();
 }
 clearWorld(){
  this.rules.clear();
  this.worker?.terminate();
  this.worker=null;
  this.pending.clear();this.failed.clear();this.fields.clear();
  this.surface=null;this.coast=null;
  this.goods=[];this.imported.clear();this.byId?.clear();
  this.painter.setWorld([]);
  this.selected=new Set(['copper']);
  this.generated.checked=true;
  this.naturalFilters();
  this.setEnabled(false);
  const gl=this.gl;
  gl.activeTexture(gl.TEXTURE0+16);
  gl.bindTexture(gl.TEXTURE_2D,this.texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,2,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(8));
  gl.activeTexture(gl.TEXTURE0);
 }
 setSurface(surface,coast,edits){
  this.worker?.terminate();
  this.worker=null;
  this.pending.clear();this.failed.clear();this.coast=coast;
  this.surface=surface;this.fields.clear();
  const preferences=edits.simulation?.mapView?.resources;
  this.generated.checked=preferences?.generated??true;
  this.selected=new Set(preferences?.natural??['copper']);
  this.imported=new Set(preferences?.imported??[]);
  const deposits=surface.goods?.deposits??[],ids=new Set(deposits.map(d=>String(d.goodId)));
  this.goods=(surface.goods?.goods??[]).filter(g=>ids.has(String(g.i))).map(g=>({id:String(g.i),name:String(g.name??'Unknown good'),color:/^#[0-9a-f]{6}$/i.test(g.color)?g.color:'#ddd'}));
  this.byId=new Map(this.goods.map(g=>[g.id,g]));
  this.filters($('resource-imported-filters'),this.goods,this.imported,()=>this.changeLayers());
  $('resource-source').textContent=surface.goods?deposits.length.toLocaleString()+' original Azgaar deposit locations. Filter below.':'No imported goods data. Reimport Full JSON to recover it.';
  $('resource-imported').hidden=!this.goods.length;
  this.generation=edits.generation;
  this.stockOverlay=null;
  this.query=new ResourceQuery(surface,this.generation,edits.simulation?.stocks,coast,edits.simulation?.stockResolutionM);
  this.query.setStocks(edits.simulation?.stocks,edits.simulation?.stockRecovery,edits.simulation?.day);
  this.waterSelection=null;
  $('resource-search').value='';
  this.naturalFilters();
  this.fishRichness=rulesFor(this.generation,'fish').richness/100;
  this.painter.setWorld(edits.paint);
  this.refresh();
 }
 setEnabled(enabled){this.enabled=enabled;$('resource-controls').hidden=!enabled;this.canvas.hidden=!enabled;if(enabled){this.failed.clear();this.refresh();}else{this.rules.close();this.stopPainting();}}
 changeLayers(){
  this.savePreferences({generated:this.generated.checked,natural:[...this.selected],imported:[...this.imported]});
  this.refresh();
 }
 showResource(id,source){
  if(source==='imported'){
   this.imported.add(id);
   this.filters($('resource-imported-filters'),this.goods,this.imported,()=>this.changeLayers());
  }else{
   this.selected.add(id);
   if(source==='generated')this.generated.checked=true;
   this.naturalFilters();
  }
  this.changeLayers();
 }
 regenerate(generation,target,clearPaint){
  if(!this.surface)return false;
  const affected=changedResourceFields(RESOURCES,this.generation,generation);
  if(affected.some(({id})=>this.pending.has(id))){
   this.worker?.terminate();
   this.worker=null;
   this.pending.clear();
  }
  for(const {id} of affected)this.fields.delete(id);
  this.failed.clear();
  const changed=!sameResourceRules(this.generation,generation);
  const edits={};
  if(changed){
   this.generation=generation;
   this.query.setGeneration(generation);
   this.waterSelection=null;
   this.fishRichness=rulesFor(generation,'fish').richness/100;
   edits.generation=generation;
  }
  if(clearPaint){
   this.painter.setWorld([]);
   edits.paint=[];
  }
  if(changed||clearPaint)this.saveEdits(edits);
  const preview=target??affected[0]?.id??'copper';
  if((!this.selected.size||affected.some(({id})=>id===target))&&!this.selected.has(preview)){
   this.selected.add(preview);
   this.naturalFilters();
  }
  this.generated.checked=true;
  this.refresh();
  return changed;
 }
 requestField(id){
  if(!this.worker){
   const worker=new Worker(new URL('./resource-worker.js?v=0.3.35',import.meta.url),{type:'module'});
   this.worker=worker;
   worker.onmessage=({data})=>{
    if(this.worker!==worker)return;
    this.pending.delete(data.id);
    if(data.error)this.failed.add(data.id);
    else if(this.selected.has(data.id))this.fields.set(data.id,data.field);
    // Composite once when the selected batch is ready.
    if(this.selected.has(data.id)&&![...this.pending].some(id=>this.selected.has(id)))this.refresh();
   };
   worker.onerror=()=>{
    if(this.worker!==worker)return;
    for(const pending of this.pending)this.failed.add(pending);
    this.pending.clear();
    worker.terminate();
    this.worker=null;
    this.refresh();
   };
   const {width,height,data,temperature,name,source,planet,hydrology}=this.surface;
   worker.postMessage({surface:{width,height,data,temperature,name,source,planet,hydrology},coast:this.coast});
  }
  this.pending.add(id);
  this.worker.postMessage({id,generation:this.generation});
 }
 refresh(){
  for(const id of this.failed)if(!this.selected.has(id))this.failed.delete(id);
  for(const id of this.fields.keys())if(!this.selected.has(id))this.fields.delete(id);
  if(this.enabled&&this.surface){
   const chosen=this.generated.checked?RESOURCES.filter(resource=>this.selected.has(resource.id)):[];
   const land=[],water=[],fresh=[];
   for(const resource of chosen){
    if(this.fields.has(resource.id)){
     const layer={resource,field:this.fields.get(resource.id)};
     if(resource.province!=='water')land.push(layer);
     else if(resource.components.habitat?.medium==='fresh')fresh.push(layer);
     else {
      water.push(layer);
      if(resource.kind==='legacy')fresh.push(layer);
     }
    }else if(!this.pending.has(resource.id)&&!this.failed.has(resource.id)){
     this.requestField(resource.id);
    }
   }
   const status=$('resource-progress');
   const loading=chosen.some(resource=>this.pending.has(resource.id));
   const failed=chosen.some(resource=>this.failed.has(resource.id));
   status.textContent=loading?'Building resource fields…':failed?'A resource field could not load. Toggle its filter to retry.':'';
   status.hidden=!status.textContent;
   const legend=$('resource-legend');
   legend.style.setProperty('--resource-key-color',chosen.length===1?chosen[0].color:chosen.length?'#92c9df':'#778897');
   const gl=this.gl;
   gl.activeTexture(gl.TEXTURE0+16);
   gl.bindTexture(gl.TEXTURE_2D,this.texture);
   if(land.length||water.length||fresh.length){
    // Pack separate masks in one texture unit. Land and water are clipped by the globe's shoreline.
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,W,H*3,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    if(land.length)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,compositeFields(land));
    if(fresh.length)gl.texSubImage2D(gl.TEXTURE_2D,0,0,H*2,W,H,gl.RGBA,gl.UNSIGNED_BYTE,compositeFields(fresh));
    if(water.length)gl.texSubImage2D(gl.TEXTURE_2D,0,0,H,W,H,gl.RGBA,gl.UNSIGNED_BYTE,compositeFields(water));
   }else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,2,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(8));
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);
  }this.change();
 }
 bind(){
  const gl=this.gl;
  const fish=this.generated.checked&&this.selected.has('fish')&&this.fields.has('fish');
  gl.uniform3fv(this.fishUniform,fish?fishRGB:[0,0,0]);
  gl.uniform1f(this.fishRichnessUniform,this.fishRichness);
  gl.activeTexture(gl.TEXTURE0+16);gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.activeTexture(gl.TEXTURE0);
 }
 setStocks(stocks,renewal,day){
  if(!this.query)return false;
  const changed=this.query.stocks!==stocks;
  const recovering=this.query.renewal!==renewal||this.query.day!==day&&Object.keys(renewal??{}).length>0;
  this.query.setStocks(stocks,renewal,day);
  if(changed)this.stockOverlay=null;
  if(changed||recovering)this.waterSelection=null;
  return changed||recovering;
 }
 details(p){
  if(!this.surface||!p)return [];
  const native=this.query.point(p).filter(r=>r.procedural>0).map(r=>r.name+' · current '+r.current.toPrecision(2)+' · capacity '+
   r.potential.toPrecision(2)+' '+r.abundanceUnit+' · '+Math.round(r.suitability*100)+'% suitable · '+
   r.extractableDensity.toPrecision(2)+' '+r.unit+'/km² extractable'+
   (r.current!==r.procedural?' · initial '+r.procedural.toPrecision(2)+' '+r.abundanceUnit:''));
  if(!this.enabled)return native;
  const paint=this.painter.valuesAt(p,this.selected);
  const details=RESOURCES.filter(r=>paint.get(r.id)>=.01)
   .map(r=>r.name+' paint: '+Math.round(paint.get(r.id)*100)+' / 100');
  if(!this.generated.checked)return native.concat(details);
  const type=sample(this.surface,p.lon,p.lat).type;
  return native.concat(details,RESOURCES.filter(r=>r.kind==="legacy"&&this.selected.has(r.id)&&this.fields.has(r.id)).map(resource=>{
   const fish=resource.province==='water';
   const matchesTerrain=fish?type!==1:type===1;
   const field=matchesTerrain?fieldAt(this.fields.get(resource.id),p.lon,p.lat):0;
   const minimum=fish&&matchesTerrain?Math.min(1,(type===2?.20:.075)*this.fishRichness):0;
   return resource.name+' potential: '+Math.round(Math.max(minimum,field)*100)+' / 100 (synthetic)';
  }));
 }
 drawStockTiles(view,project,w,h){
  if(!this.query||!this.generated.checked||metresPerPixel(view,h,this.query.radius)>35)return;
  if(!this.stockOverlay){
   const tiles=Object.entries(this.query.stocks).flatMap(([id,values])=>{
    const tile=stockTile(id,this.query.radius);
    return tile?[{...tile,id,values}]:[];
   });
   const bounds=Float64Array.from(tiles.flatMap(tile=>[tile.west,tile.south,tile.west+tile.width,tile.south+tile.height]));
   this.stockOverlay={tiles,bounds,index:buildCellIndex(bounds)};
  }
  const {tiles,bounds,index}=this.stockOverlay,ctx=this.ctx;
  for(const i of cellsInView(index,view,w/h,Infinity,bounds)){
   const {id:key,west,south,width,height,values}=tiles[i];
   const fractions=[...new Set(Object.keys(values).map(id=>id.startsWith('yield:')?id.slice(6):id))]
    .filter(id=>this.selected.has(id)).map(id=>this.query.availability(key,id));
   if(!fractions.length)continue;
   const points=[[west,south],[west+width,south],[west+width,south+height],[west,south+height]].map(p=>project(...p));
   if(points.some(point=>!point))continue;
   ctx.beginPath();
   points.forEach(({x,y},j)=>j?ctx.lineTo(x,y):ctx.moveTo(x,y));
   ctx.closePath();
   ctx.fillStyle='rgba(20,20,22,'+(.8*(1-Math.min(...fractions)))+')';
   ctx.fill();
  }
 }
 draw(view,visible){
  this.canvas.hidden=!visible;if(!visible)return;
  this.painter.draw(view,this.selected);
  const c=this.canvas,w=c.clientWidth,h=c.clientHeight,d=Math.min(2,devicePixelRatio||1),ctx=this.ctx;
  if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d);}
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);const occupied=new Set();
  const project=viewportProjector(w,h,view);
  this.drawStockTiles(view,project,w,h);
  for(const dep of this.surface?.goods?.deposits??[]){
   const id=String(dep.goodId);if(!this.imported.has(id)||lakeAt(this.surface.hydrology,...dep.position))continue;
   const p=project(...dep.position);if(!p||p.x<0||p.y<0||p.x>w||p.y>h)continue;
   const key=Math.floor(p.x/7)+','+Math.floor(p.y/7)+','+id;if(occupied.has(key))continue;occupied.add(key);
   ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);ctx.fillStyle=this.byId.get(id)?.color??'#ddd';ctx.fill();ctx.lineWidth=1.3;ctx.strokeStyle='#fff';ctx.stroke();
  }
  if(this.generated.checked&&this.query){
   const fresh=new Set(RESOURCES.filter(r=>r.components.habitat?.medium==='fresh'&&this.selected.has(r.id)).map(r=>r.id));
   const key=[...fresh].join(',');
   if(key!==this.waterSelection){
    this.waterSelection=key;
    this.waterMarks=[];
    if(fresh.size){
     const mark=(coordinates,point,medium,river)=>{
      const rows=this.query.point(point,{aquatic:true,river,ids:fresh}).filter(r=>r.habitat===medium&&r.current>0);
      const color=freshwaterColor(rows);
      if(color)this.waterMarks.push({coordinates,color});
     };
     for(const river of waterways(this.surface).segments){
      const [lon,lat]=river.a.map((x,i)=>(x+river.b[i])/2);
      mark([river.a,river.b],{lon,lat},'river',river);
     }
     for(const lake of this.surface.hydrology?.features??[])mark([[lake.lon,lake.lat]],lake,'lake');
    }
   }
   for(const {coordinates,color} of this.waterMarks??[]){
    const a=project(...coordinates[0]);
    if(!a)continue;
    ctx.strokeStyle=ctx.fillStyle=color;
    if(coordinates.length===1){ctx.fillRect(a.x-1,a.y-1,2,2);continue;}
    const b=project(...coordinates[1]);
    if(b){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
   }
  }
  this.painter.preview(ctx,w,h,view);
 }
}
