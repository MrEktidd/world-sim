import {landFraction} from './hydrology.js';
import {BIOMES,viewportProjector} from '../geo.js';
import {cellResources} from '../game-ui/cell-resources.js';
import {renderDimensions} from '../render-quality.js';
import {cellsInView,viewportRaySlope} from './cell-index.js';

const $=id=>document.getElementById(id);
const format=value=>value.toLocaleString(undefined,{maximumFractionDigits:2});
const make=(tag,text)=>{
 const element=document.createElement(tag);
 if(text!==undefined)element.textContent=text;
 return element;
};
const kinds={0:'Ocean',1:'Land',2:'Lake'};
const MAX_CELL_OUTLINES=3600, MAX_CELL_FILLS=16000;

export class CellInspector {
 constructor(canvas,api) {
  this.canvas=canvas;
  this.context=canvas.getContext('2d');
  this.fills=document.createElement('canvas');
  this.api=api;
  this.selected=-1;
  this.hover=-1;
  $('cell-boundaries').onchange=()=>{
   this.key=null;
   this.api.redraw();
   this.api.remember();
  };
 }

 setWorld(cells){
  this.cells=cells;
  this.selected=this.hover=-1;
  this.key=this.viewKey=null;
  this.visibleCells=null;
  this.fillLayer=this.fillColors=this.fillKey=null;
  this.colors=null;
  this.draft=null;
  this.position=null;
  this.lastCell=null;
  $('cell-boundaries').disabled=!cells?.data;
  $('cell-inspect-mode').disabled=!cells?.data;
  this.toggleTool(false);
 }

 get active(){return $('cell-inspect-mode').getAttribute('aria-pressed')==='true';}

 toggleTool(active){
  $('cell-inspect-mode').setAttribute('aria-pressed',String(active));
  $('globe').classList.toggle('inspecting-cells',active);
  this.api.redraw();
 }

 clear(){
  this.position=null;
  this.selected=-1;
  this.api.redraw();
 }

 hoverAt(position){
  const index=$('cell-boundaries').checked&&position?this.cells?.pick(position.lon,position.lat)??-1:-1;
  if(this.hover===index)return;
  this.hover=index;
  this.api.redraw();
 }

 inspect(position){
  this.position=position;
  const index=this.selected=this.cells?.pick(position.lon,position.lat)??-1;
  return index>=0;
 }

 render(){
  const i=this.selected, d=this.cells.data, planet=this.api.planet();
  const directory=this.api.directory();
  const root=$('inspect-data');
  const open=new Map();
  if(this.lastCell!==null){
   for(const card of root.querySelectorAll('details[data-cell-open]')){
    const key=card.dataset.cellOpen;
    if(this.lastCell===d.ids[i]||key.startsWith('section:'))open.set(key,card.open);
   }
  }
  this.lastCell=d.ids[i];
  const value=key=>this.cells.value(i,key);
  const position=this.position;
  const population=this.cells.population(i,planet.radius);
  const authoredPopulation=this.cells.patches.get(d.ids[i])?.population!==undefined;
  const center=d.centers.subarray(i*2,i*2+2);
  const square=d.areas[i]*planet.radius**2;
  const fraction=landFraction(d,i);
  const lake=this.api.lake?.(position);
  const share=value=>format(value*100)+'%';
  const field=(key,unit='')=>value(key)===null?null:format(value(key))+unit;
  const ref=(type,id,{zeroIsNone=true}={})=>{
   if(id==null)return null;
   if(id===0&&zeroIsNone)return 'Unassigned';
   const key=type+':'+id, entry=directory.entry(key);
   if(!entry)return 'Unresolved · '+id;
   const button=make('button',entry.name);
   button.type='button';button.className='entity-link';
   button.onclick=()=>this.api.open(entry);
   return button;
  };
  const group=(label,rows,defaultOpen=true)=>{
   rows=rows.filter(([,value])=>value!=null);
   if(!rows.length)return;
   const section=make('details');
   section.className='cell-fact-section';
   section.dataset.cellOpen='section:'+label;
   section.open=open.get(section.dataset.cellOpen)??defaultOpen;
   const title=make('summary'),arrow=make('span','›');
   arrow.className='cell-chevron';
   arrow.setAttribute('aria-hidden','true');
   title.append(arrow,make('strong',label));
   const list=make('dl');
   list.className='cell-facts';
   for(const [name,value] of rows){
    const fact=make('div'),info=make('dd');
    info.append(value);
    fact.append(make('dt',name),info);
    list.append(fact);
   }
   section.append(title,list);
   return section;
  };
  const neighbors=this.cells.neighbors(i);
  const full=d.format==='fmg';
  const elevation=value('elevation');
  const physical=full&&elevation!==null?planet.elevation({height:elevation,type:d.kinds[i]}):null;
  const locations=this.api.settlements(i);
  const residents=locations.reduce((sum,town)=>sum+town.population,0);
  const routeLink=!this.cells.mask.has('route')&&value('routeLinks')!==null;
  const routes=Array.from(d.routeIds.subarray(d.routes[i],d.routes[i+1]),id=>ref('route',id,{zeroIsNone:false}));
  const list=values=>{
   const items=make('span');items.className='cell-ref-list';
   for(const value of values)if(value!=null)items.append(value instanceof Node?value:make('span',value));
   return items;
  };
  const layers=directory.layersAt(i).map(record=>ref(record.layer==='zones'?'zone':'poi',record.id,{zeroIsNone:false}));
  const geo=group('Geography',[
   ['Markers & zones',layers.length?list(layers):null],
   ['Coordinates',this.api.coordinates(position)],
   ['Source center',Number.isFinite(center[0])?this.api.coordinates({lon:center[0],lat:center[1]}):null],
   ['Surface',lake?'Generated lake':kinds[d.kinds[i]]],['Cell area',square>0?'≈ '+planet.area(square):null],
   ['Land coverage',share(fraction)],['Water coverage',share(1-fraction)],
   ['Lake source',lake?(lake.origin==='spillway'?'River spill basin':'Generated inland basin'):null],
   [full?'Relative elevation':'Exported elevation',field('elevation',full?' / 100':'')],
   ['Source elevation',physical],['Biome',BIOMES[value('biome')]],
   ['Temperature',field('temperature',' '+d.temperatureUnit)],['Precipitation',field('precipitation',' · Azgaar scale')],
   ['Feature',ref('feature',value('feature'),{zeroIsNone:false})],['River',ref('river',value('river'))],
   ['Adjacent cells',neighbors?String(neighbors.length):null]
  ]);
  const civilization=group('Civilization',[
   ['Territorial nation',ref('state',value('state'))],['Province',ref('province',value('province'))],
   ['Culture',ref('culture',value('culture'))],['Religion',ref('religion',value('religion'))],
   ['Settlements',locations.length?list(locations.map(record=>ref('burg',record.id))):value('burg')>0?'Source site moved, removed or unavailable':null],
   [authoredPopulation||this.cells.mask.has('population')?'Rural population':full?'Imported rural population':'Exported population',population===null?(value('population')===null?null:'Scale unavailable'):format(population)],
   ['Population density',population!==null&&square*fraction>0?format((population+residents)/(square*fraction))+' people/km²':null]
  ]);
  const imported=this.api.imported(value('good'));
  const resources=cellResources(this.api.resources(position),this.api.painted(position),imported,open,this.api.onResource);
  const economy=group('Trade and development',[
   ['Imported good',imported?null:ref('good',value('good'))],
   ['Development',field('development')],['Prosperity',field('prosperity')],
   ['Market',ref('market',value('market'))],['Routes',routeLink?(routes.length?list(routes):'None'):null]
  ],false);
  const status=make('p',authoredPopulation?'Scenario rural density.':
   this.cells.mask.has('population')?'Imported population is inactive for Dawn.':full?'Azgaar Full JSON · cell population excludes settlements.':
   'Cells GeoJSON · exported population includes settlements. Named entity records may be unavailable.');
  status.className='quality-note';
  $('inspect-title').textContent=(lake?'Generated lake · cell ':'Cell ')+d.ids[i];
  root.replaceChildren(...[geo,civilization,resources,economy,status].filter(Boolean));
  $('inspector').dataset.cell='true';
 }

 preview(draft){
  this.draft=draft;
  this.key=null;
  this.api.redraw();
 }

 draw(view,visible,colors,scale=1){
  const d=this.cells?.data, enabled=$('cell-boundaries').checked;
  const showBoundaries=enabled&&view.distance<1.18;
  const {clientWidth:width,clientHeight:height}=this.canvas.parentElement;
  const ratio=Math.min(devicePixelRatio||1,2), aspect=width/height;
  // Continue filling polygons as long as the globe covers the viewport,
  // with a margin so the projected horizon stays outside the canvas.
  const regionalFill=Boolean(colors&&viewportRaySlope(aspect)*Math.sqrt(view.distance**2-1)<.97);
  const cellLimit=regionalFill?MAX_CELL_FILLS:MAX_CELL_OUTLINES;
  const showOutlines=showBoundaries||this.selected>=0||Boolean(this.draft?.size);
  const canDraw=visible&&d&&width&&height;
  this.canvas.hidden=!canDraw||!showOutlines;
  if(!canDraw||(!regionalFill&&!showOutlines)){this.key=null;return null;}
  const viewKey=[view.yaw,view.pitch,view.distance,width,height,ratio,cellLimit].join('/');
  const key=[viewKey,this.selected,this.hover,enabled,scale].join('/');
  if(key===this.key&&colors===this.colors)return this.fillLayer;
  this.key=key;
  this.colors=colors;
  if((regionalFill||showBoundaries)&&this.viewKey!==viewKey){
   this.viewKey=viewKey;
   this.visibleCells=cellsInView(d.index,view,aspect,cellLimit+1,d.bounds);
  }
  this.polygonFill=regionalFill&&this.visibleCells?.size<=MAX_CELL_FILLS;
  const {w,h}=renderDimensions(width,height,ratio,scale);
  const prepare=(canvas,context)=>{
   if(canvas.width!==w)canvas.width=w;
   if(canvas.height!==h)canvas.height=h;
   context.setTransform(w/width,0,0,h/height,0,0);
   context.clearRect(0,0,width,height);
  };
  const context=this.context;
  if(showOutlines)prepare(this.canvas,context);
  const project=viewportProjector(width,height,view);
  const {cellRings,ringStarts,ringVertices,vertices}=d;
  const trace=(target,index,fill=false)=>{
   for(let ring=cellRings[index];ring<cellRings[index+1];ring++){
    const start=ringStarts[ring],end=ringStarts[ring+1];
    let a=ringVertices[end-1]*2,previous=null;
    for(let i=start;i<end;i++){
     const b=ringVertices[i]*2;
     const ax=vertices[a],ay=vertices[a+1],dx=vertices[b]-ax,dy=vertices[b+1]-ay;
     const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/1.5));
     for(let step=0;step<steps;step++){
      const point=project(ax+step/steps*dx,ay+step/steps*dy,fill);
      if(point){
       if(previous)target.lineTo(point.x,point.y);
       else target.moveTo(point.x,point.y);
      }
      previous=point;
     }
     a=b;
    }
    if(fill)target.closePath();
    else if(previous){
     const point=project(vertices[a],vertices[a+1]);
     if(point)target.lineTo(point.x,point.y);
    }
   }
  };
  const fillKey=this.polygonFill?viewKey+'/'+w+'/'+h:null;
  if(fillKey&&(fillKey!==this.fillKey||colors!==this.fillColors)){
   const target=this.fills.getContext('2d');
   prepare(this.fills,target);
   const groups=new Map();
   for(const index of this.visibleCells){
    if(d.kinds[index]!==1)continue;
    const color=colors[index+1];
    if(!groups.has(color))groups.set(color,[]);
    groups.get(color).push(index);
   }
   for(const [color,indices] of groups){
    target.beginPath();
    for(const index of indices)trace(target,index,true);
    target.fillStyle='rgba('+[color&255,(color>>>8)&255,(color>>>16)&255,(color>>>24)/255].join(',')+')';
    target.fill('evenodd');
   }
   this.fillLayer={canvas:this.fills};
   this.fillColors=colors;
  }
  this.fillKey=fillKey;
  if(!fillKey)this.fillLayer=null;
  if(this.draft?.size){
   context.beginPath();
   for(const index of this.draft.keys())trace(context,index);
   context.lineWidth=2;context.strokeStyle='#fff0a9';context.stroke();
  }
  if(showBoundaries&&this.visibleCells?.size<=MAX_CELL_OUTLINES){
   context.beginPath();
   for(const index of this.visibleCells)trace(context,index);
   context.lineWidth=.8;context.strokeStyle='#d0e9e075';context.stroke();
  }
  for(const [index,color] of [[enabled?this.hover:-1,'#c9d9ec'],[this.selected,'#99f0dd']]){
   if(index<0)continue;
   context.beginPath();trace(context,index);
   context.strokeStyle='#141b26';context.lineWidth=3.5;context.stroke();
   context.strokeStyle=color;context.lineWidth=1.7;context.stroke();
  }
  return this.fillLayer;
 }
}
