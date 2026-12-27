import {farmStage} from '../simulation/cultivation.js';
import {drawMapMarker,markerRevision} from './content-icons.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {viewportProjector} from '../geo.js';
import {metresPerPixel} from '../scale-ruler.js';
import {buildCellIndex,cellsInView} from '../world/cell-index.js';
import {capBounds,distanceM,regionOutline,splitRegionArea} from '../world/operating-region.js';

export const sameFacilityGeometry=(before,after)=>before===after||
 Boolean(before&&before.length===after.length&&before.every((entity,i)=>{
  const next=after[i];
  return entity.id===next.id&&entity.position===next.position&&entity.region===next.region;
 }));
export const sameFacilityPresentation=(before,after)=>sameFacilityGeometry(before,after)&&before.every((entity,i)=>{
 const next=after[i];
 return entity.name===next.name&&entity.lifecycle===next.lifecycle&&entity.ownerId===next.ownerId&&
  entity.extraterritorial===next.extraterritorial&&entity.definitionId===next.definitionId&&
  entity.construction?.phase===next.construction?.phase;
});

const crops={
 fallow:['#63432d66','#c09e7666',9],planting:['#76452688','#e2ba88aa',6],
 growing:['#51753499','#a9cd73bb',5],harvest:['#bf882ba6','#ffdf84ca',4]
};
function field(ctx,shape,point,stage,seed,extent){
 const [soil,row,baseSpacing]=crops[stage];
 const range=Math.max(12,Math.ceil(extent)+3),spacing=Math.max(baseSpacing,Math.ceil(range/30));
 ctx.save();ctx.clip(shape);
 ctx.fillStyle=soil;ctx.fill(shape);
 ctx.translate(point.x,point.y);ctx.rotate((seed%5-2)*.24+.12);
 ctx.fillStyle=row;
 const width=Math.max(1.25,spacing*.19);
 for(let x=-range;x<=range;x+=spacing){
  ctx.fillRect(x,-range,width,range-2);
  ctx.fillRect(x,2,width,range-2);
 }
 ctx.fillStyle='#c19e6566';ctx.fillRect(-range,-1.5,range*2,3);
 ctx.restore();
}

const within=(p,w,h)=>p&&p.x>=-10&&p.y>=-10&&p.x<=w+10&&p.y<=h+10;

export class GeographicOverlay {
 constructor(canvas){
  this.canvas=canvas;
  this.context=canvas.getContext('2d');
  this.bind([],1);
 }

 bind(facilities,radius,nations=[]){
  if(this.facilities===facilities&&this.radius===radius)return;
  const reusable=this.radius===radius&&sameFacilityGeometry(this.facilities,facilities);
  const redraw=!sameFacilityPresentation(this.facilities,facilities)||this.nations!==nations;
  this.facilities=facilities;
  this.nations=nations;
  if(reusable){
   this.byId=new Map(facilities.map(entity=>[entity.id,entity]));
   if(redraw){
    this.colors=new Map(nations.map(nation=>[nation.id,nation.color]));
    this.key=null;
   }
   return;
  }
  this.colors=new Map(nations.map(nation=>[nation.id,nation.color]));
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

 updateCrops(state){
  this.crops=state.farmCycles;
  this.day=state.day;
  for(const [id,stage] of this.visibleFields??[]){
   if(stage!==farmStage(this.crops?.[id],this.day)){
    this.key=null;return true;
   }
  }
  return false;
 }

 draw(view,{selected,editor,buildings,worksites,trail,accent,details=true}){
  const {canvas,context}=this,{clientWidth:w,clientHeight:h}=canvas;
  if(!w||!h)return;
  const dpr=Math.min(devicePixelRatio||1,2);
  const key=[details,w,h,dpr,view.yaw,view.pitch,view.distance,selected?.id,editor?.revision,buildings,worksites,this.hovered?.id,markerRevision(),accent].join(',');
  if(this.key===key&&this.trail===trail)return;
  this.key=key;
  this.trail=trail;
  if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr);
  if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr);
  context.setTransform(dpr,0,0,dpr,0,0);
  context.clearRect(0,0,w,h);
  const project=viewportProjector(w,h,view);
  const mpp=metresPerPixel(view,h,this.radius);
  this.visibleFields=new Map();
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
  function path(points,closed,color,stroke=true,fill=true){
   if(points.length<2)return null;
   const projected=points.map(p=>project(...p,closed));
   if(projected.some(p=>!p))return null;
   const shape=new Path2D();
   projected.forEach(({x,y},i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));
   if(closed){
    shape.closePath();
    context.fillStyle=color+'28';
    if(fill)context.fill(shape);
   }
   context.lineWidth=1.6;
   context.strokeStyle=color;
   if(stroke)context.stroke(shape);
   return closed?shape:null;
  }
  if(trail?.points?.length){
   context.save();
   context.lineJoin='round';context.lineCap='round';
   context.beginPath();
   let connected=false;
   for(const point of trail.points){
    const p=project(...point);
    if(!p){connected=false;continue;}
    if(connected)context.lineTo(p.x,p.y);
    else context.moveTo(p.x,p.y);
    connected=true;
   }
   context.strokeStyle='#121715';context.lineWidth=6;context.stroke();
   context.strokeStyle=accent||'#a5e4c0';context.lineWidth=2.5;context.stroke();
   context.restore();
  }
  const occupied=new Set();
  const box=(x,y)=>Math.floor(x/20)+','+Math.floor(y/20);
  const drawEntity=(entity,active)=>{
   if(editor?.id===entity.id)return;
   const worksite=Boolean(entity.region);
   const point=project(...entity.position);
   const hovered=this.hovered?.id===entity.id;
   const color=active||hovered?'#d5f7e9':entity.extraterritorial?'#e5bd80':this.colors.get(entity.ownerId)??(worksite?'#8cdbac':'#ead5a8');
   const outline=this.outlines.get(entity.id);
   const slot=point&&box(point.x,point.y);
   const visible=within(point,w,h)&&(active||!occupied.has(slot));
   const shape=outline&&(active||mpp<135&&(visible||!within(point,w,h)))&&path(outline,true,color);
   if(details&&shape&&visible&&mpp<90&&entity.definitionId==='farm'&&entity.lifecycle==='established'&&this.visibleFields.size<48){
    const stage=farmStage(this.crops?.[entity.id],this.day);
    const extent=outline.reduce((max,vertex)=>{const p=project(...vertex,true);return p?Math.max(max,Math.hypot(p.x-point.x,p.y-point.y)):max;},0);
    field(context,shape,point,stage,String(entity.id).at(-1).charCodeAt(0),Math.min(Math.hypot(w,h),extent));
    this.visibleFields.set(entity.id,stage);
   }
   if(visible)occupied.add(slot);
   if(visible){
    const phase=entity.construction?.phase;
    if(details&&mpp<100&&entity.lifecycle==='planned'){
     context.save();context.translate(point.x,point.y);
     context.strokeStyle=phase==='building'?'#ffbd68':'#ffe9be';
     context.lineWidth=phase==='building'?2:1;
     context.setLineDash(phase==='plan'?[3,4]:phase==='waiting'?[1,2]:[]);
     context.strokeRect(-13,-13,26,26);
     if(phase==='building'){
      context.beginPath();context.moveTo(-13,13);context.lineTo(-6,6);
      context.moveTo(13,-13);context.lineTo(6,-6);context.stroke();
     }
     context.restore();
    }
    const svg=drawMapMarker(context,entity.definitionId,point,color,{selected:active,hovered,planned:entity.lifecycle==='planned'});
    if(!svg)marker(point,color,worksite?'worksite':'building',entity.lifecycle==='planned',active?entity.name:null);
    else if(active){
     context.font='600 12px system-ui';
     context.strokeStyle='#171717';context.lineWidth=3;
     context.strokeText(entity.name,point.x+14,point.y-7,190);
     context.fillStyle=color;context.fillText(entity.name,point.x+14,point.y-7,190);
    }
   }
   if(visible||shape)this.hits.push({entity,point:visible?point:null,shape});
  };
  if(selected&&this.byId.has(selected.id)){
   const point=project(...selected.position);
   if(point)occupied.add(box(point.x,point.y));
  }
  if(view.distance<1.7&&(buildings&&mpp<420||worksites&&mpp<320)&&this.facilities.length){
   const candidates=cellsInView(this.index,view,w/h,Infinity,this.bounds);
   const priority=i=>geographicDefinitions.get(this.facilities[i].definitionId)?.significance??0;
   for(const i of [...candidates].sort((a,b)=>priority(b)-priority(a))){
    const entity=this.facilities[i];
    if(entity.id===selected?.id)continue;
    if(entity.region?worksites&&mpp<320:buildings&&mpp<(priority(i)?420:180))drawEntity(entity,false);
   }
  }
  if(selected&&this.byId.has(selected.id))drawEntity(selected,true);
  if(!editor)return;
  const {position,anchor,original,region,closed,cursor,category,result,activeVertex,surveyCursor,maxRadiusM}=editor;
  const overCircle=region?.type==='circle'&&region.radiusM>maxRadiusM;
  const drawAreaLimit=center=>{
   const outer=path(regionOutline(center,region,this.radius),true,'#ff8f87',true,false);
   const inner=path(regionOutline(center,{type:'circle',radiusM:maxRadiusM},this.radius),true,'#8fe3ab');
   if(!outer||!inner)return;
   const ring=new Path2D(outer);ring.addPath(inner);
   context.fillStyle='#ff8f8740';context.fill(ring,'evenodd');
  };
  if(surveyCursor&&region?.type==='circle'){
   const color='#d8e7eb';
   context.save();
   context.setLineDash([5,4]);
   if(overCircle)drawAreaLimit(surveyCursor);
   else path(regionOutline(surveyCursor,region,this.radius),true,color);
   context.restore();
   marker(project(...surveyCursor),color,category,true);
  }
  const color=result.errors.some(e=>e.includes('territory'))?'#d8a0ef':
   result.errors.some(e=>e.includes('distance'))?'#f0c283':result.errors.length?'#ff8f87':'#8fe3ab';
  if(anchor&&position)path([anchor.position,position],false,'#e9d4a6');
  if(original){
   path([original,position??original],false,'#ead5a8');
   marker(project(...original),'#ead5a8',category,true,'Original');
  }
  if(position)marker(project(...position),color,category,false,original?'Proposed':null);
  if(!region)return;
  const outline=region.type==='polygon'?region.vertices:position?regionOutline(position,region,this.radius):[];
  if(overCircle&&position)drawAreaLimit(position);
  else if(result.excessM2>0&&result.geometry){
   const split=splitRegionArea(result.geometry,result.permittedM2);
   for(const part of split.valid)path(part,true,'#8fe3ab',false);
   for(const part of split.excess)path(part,true,'#ff8f87',false);
   path(outline,false,color);
  }else path(outline,outline.length>=3,color);
  if(!closed&&region.type==='polygon'&&cursor&&outline.length){
   const last=outline.at(-1)===cursor?outline.at(-2):outline.at(-1);
   if(last)path([last,cursor],false,color);
  }
  if(region.type==='polygon')outline.filter(vertex=>vertex!==cursor).forEach((vertex,i)=>{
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
  let nearest=null,limit=11;
  for(const {entity,point} of hits){
   if(!point)continue;
   const distance=Math.hypot(point.x-x,point.y-y);
   if(distance<limit){nearest=entity;limit=distance;}
  }
  const entity=nearest??hits.findLast(({shape})=>shape&&this.context.isPointInPath(shape,x*this.dpr,y*this.dpr))?.entity;
  return entity?this.byId.get(entity.id):undefined;
 }
}
