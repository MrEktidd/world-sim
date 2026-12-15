import {viewportProjector} from '../geo.js';
import {metresPerPixel} from '../scale-ruler.js';
import {buildCellIndex,cellsInView} from '../world/cell-index.js';
import {capBounds,distanceM,regionOutline} from '../world/operating-region.js';

const within=(p,w,h)=>p&&p.x>=-10&&p.y>=-10&&p.x<=w+10&&p.y<=h+10;

export class GeographicOverlay {
 constructor(canvas){
  this.canvas=canvas;
  this.context=canvas.getContext('2d');
  this.bind([],1);
 }

 bind(facilities,radius){
  if(this.facilities===facilities&&this.radius===radius)return;
  this.facilities=facilities;
  this.radius=radius;
  this.byId=new Map();
  this.bounds=new Float64Array(facilities.length*4);
  this.outlines=new Map();
  facilities.forEach((entity,i)=>{
   this.byId.set(entity.id,entity);
   let reach=0;
   if(entity.region){
    const outline=regionOutline(entity.position,entity.region,radius);
    this.outlines.set(entity.id,outline);
    reach=entity.region.type==='circle'?entity.region.radiusM:Math.max(...outline.map(p=>distanceM(entity.position,p,radius)));
   }
   this.bounds.set(capBounds(entity.position,reach,radius),i*4);
  });
  this.index=buildCellIndex(this.bounds);
  this.key=null;
 }

 draw(view,{selected,editor,buildings,worksites}){
  const {canvas,context}=this,{clientWidth:w,clientHeight:h}=canvas;
  if(!w||!h)return;
  const dpr=Math.min(devicePixelRatio||1,2);
  const key=[w,h,dpr,view.yaw,view.pitch,view.distance,selected?.id,editor?.revision,buildings,worksites].join(',');
  if(this.key===key)return;
  this.key=key;
  if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr);
  if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr);
  context.setTransform(dpr,0,0,dpr,0,0);
  context.clearRect(0,0,w,h);
  const project=viewportProjector(w,h,view);
  const mpp=metresPerPixel(view,h,this.radius);
  this.hits=[];
  this.handles=[];
  this.dpr=dpr;
  function marker(position,color,category,planned=false,label){
   if(!position)return;
   const {x,y}=position;
   context.beginPath();
   if(category==='worksite')context.arc(x,y,4.5,0,2*Math.PI);
   else if(category==='settlement'){
    context.moveTo(x,y-6);context.lineTo(x+6,y);context.lineTo(x,y+6);context.lineTo(x-6,y);context.closePath();
   }else context.rect(x-4,y-4,8,8);
   context.strokeStyle='#151918';
   context.lineWidth=3;
   context.stroke();
   context.fillStyle=planned?'#252523':color;
   context.fill();
   context.strokeStyle=color;
   context.lineWidth=1.5;
   context.stroke();
   if(label){
    context.font='600 12px system-ui';
    context.lineWidth=3;
    context.strokeStyle='#171717';
    context.strokeText(label,x+10,y-7,190);
    context.fillStyle=color;
    context.fillText(label,x+10,y-7,190);
   }
  }
  function path(points,closed,color){
   if(points.length<2)return null;
   const projected=points.map(p=>project(...p,closed));
   if(projected.some(p=>!p))return null;
   const shape=new Path2D();
   projected.forEach(({x,y},i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));
   if(closed){
    shape.closePath();
    context.fillStyle=color+'28';
    context.fill(shape);
   }
   context.lineWidth=1.6;
   context.strokeStyle=color;
   context.stroke(shape);
   return closed?shape:null;
  }
  const drawEntity=(entity,active)=>{
   if(editor?.id===entity.id)return;
   const worksite=Boolean(entity.region);
   const point=project(...entity.position);
   const color=active?'#d5f7e9':entity.extraterritorial?'#e5bd80':worksite?'#8cdbac':'#ead5a8';
   const outline=this.outlines.get(entity.id);
   const shape=outline&&(mpp<135||active)&&path(outline,true,color);
   const visible=within(point,w,h);
   if(visible)marker(point,color,worksite?'worksite':'building',entity.lifecycle==='planned',active||mpp<18?entity.name:null);
   if(visible||shape)this.hits.push({entity,point:visible?point:null,shape});
  };
  if((buildings&&mpp<180||worksites&&mpp<320)&&this.facilities.length){
   const candidates=cellsInView(this.index,view,w/h,Infinity,this.bounds);
   for(const i of candidates){
    const entity=this.facilities[i];
    if(entity.id===selected?.id)continue;
    if(entity.region?worksites&&mpp<320:buildings&&mpp<180)drawEntity(entity,false);
   }
  }
  if(selected&&this.byId.has(selected.id))drawEntity(selected,true);
  if(!editor)return;
  const {position,anchor,original,region,closed,cursor,category,result,activeVertex}=editor;
  const color=result.errors.length?'#ff8f87':'#8fe3ab';
  if(anchor&&position)path([anchor.position,position],false,'#e9d4a6');
  if(original){
   path([original,position??original],false,'#ead5a8');
   marker(project(...original),'#ead5a8',category,true,'Original');
  }
  if(position)marker(project(...position),color,category,false,original?'Proposed':null);
  if(!region)return;
  const outline=region.type==='polygon'?region.vertices:position?regionOutline(position,region,this.radius):[];
  path(outline,outline.length>=3,color);
  if(result.excessM2>0&&region.type==='polygon'&&editor.previousOutline?.length>=3){
   path(editor.previousOutline,true,'#8fe3ab');
   path(outline.slice(-2),false,'#ff8f87');
  }
  if(!closed&&region.type==='polygon'&&cursor&&outline.length)path([outline.at(-1),cursor],false,color);
  if(region.type==='polygon')outline.forEach((vertex,i)=>{
   const point=project(...vertex);
   if(within(point,w,h)){
    this.handles.push({i,point});
    marker(point,i===activeVertex?'#fff0bc':color,'worksite',true);
   }
  });
 }

 vertexAt(x,y){
  return this.handles?.find(({point})=>Math.hypot(point.x-x,point.y-y)<=9)?.i;
 }

 hit(x,y){
  const hits=this.hits??[];
  let nearest=null,limit=9;
  for(const {entity,point} of hits){
   if(!point)continue;
   const distance=Math.hypot(point.x-x,point.y-y);
   if(distance<limit){nearest=entity;limit=distance;}
  }
  return nearest??hits.findLast(({shape})=>shape&&this.context.isPointInPath(shape,x*this.dpr,y*this.dpr))?.entity;
 }
}
