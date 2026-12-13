import {TERRAIN_START_RANGE} from '../terrain-camera.js';
import {viewportProjector,clamp} from '../geo.js';
import {vector,dot} from '../planet-model.js';
import {viewportRadius} from '../world/cell-index.js';
import {LAYER_KEYS} from '../world/map-layers.js';
import {terrainProject,regionOutline} from './map-overlay.js';

const $=id=>document.getElementById(id);
const toggle=kind=>$('layer-'+kind);
const palette=['#fbd779','#eb8ab3','#de9764','#bd9dfb','#8ae1c2','#89cafc','#e8b5ff','#c3df7c'];
const color=(value,fallback)=>/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)?value:fallback;
const groups={
 roads:['Roads','#ffdb91',[]],trails:['Trails','#e4c296',[2,3]],paths:['Paths','#e4c296',[2,3]],
 searoutes:['Sea routes','#8bdaff',[6,5]],airroutes:['Air routes','#dfc0ff',[2,5]],
 traderoutes:['Trade routes','#ffaf73',[8,3,2,3]]
};
function routeStyle(type){
 return Object.hasOwn(groups,type)?groups[type]:[type,'#ffcf98',[4,2]];
}

export function inView(record,center,span){
 return record.radius+span>=Math.PI||dot(center,record.center)>=Math.cos(record.radius+span);
}

// Compare projected length to a CSS-pixel budget. Short local links and trails
// emerge later than main roads, with a gradual fade at each threshold.
export function routeOpacity(record,scale,range){
 const threshold=clamp(55*range,2,100);
 const priority=record.type==='roads'?2:record.type==='searoutes'?0.7:1;
 return clamp(record.radians*scale*priority/threshold-0.5,0,1);
}

function nearSegment(x,y,a,b){
 const dx=b.x-a.x,dy=b.y-a.y;
 const t=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
 return (a.x+t*dx-x)**2+(a.y+t*dy-y)**2;
}

// Subdivide near the terrain target only. At local zoom even one source
// segment can cross the entire viewport with both endpoints offscreen.
export function terrainLine(outline,terrain,w,h){
 const {camera}=terrain;
 const result=[];
 const unit=([lon,lat])=>vector({lon,lat});
 const projectPoint=p=>terrainProject(p,w,h,terrain,false);
 const walk=(b,u,v,depth)=>{
  const chord=Math.hypot(u[0]-v[0],u[1]-v[1],u[2]-v[2]);
  const d=Math.sqrt(Math.max(0,2-2*dot(camera.center,u)));
  if(d>camera.span+chord){result.push(null);return;}
  if(depth<14&&chord>Math.max(camera.range*.08,(d-chord)*.12)){
   const x=u[0]+v[0],y=u[1]+v[1],z=u[2]+v[2];
   const mid=[Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI];
   const m=unit(mid);
   walk(mid,u,m,depth+1);
   walk(b,m,v,depth+1);
  }else result.push(projectPoint(b));
 };
 result.push(projectPoint(outline[0]));
 for(let i=1;i<outline.length;i++)walk(outline[i],unit(outline[i-1]),unit(outline[i]),0);
 return result;
}

export class AzgaarOverlay {
 constructor(canvas,changed){
  this.canvas=canvas;
  this.ctx=canvas.getContext('2d');
  this.outlines=new WeakMap();
  this.group=$('layer-group');
  this.changed=changed;
  for(const control of [...LAYER_KEYS.map(toggle),this.group])control.onchange=()=>{
   this.group.disabled=!toggle('routes').checked;
   this.changed();
  };
  this.clear();
 }

 clear(){
  this.key=null;
  this.entries=null;
  this.pins=[];
  this.edges=[];
  this.areas=[];
 }

 release(){
  this.clear();
  this.directory=null;
  this.canvas.hidden=true;
 }

 settings(){
  return {...Object.fromEntries(LAYER_KEYS.filter(k=>!toggle(k).disabled).map(k=>[k,toggle(k).checked])),group:this.group.value};
 }

 bind(directory,settings={}){
  this.clear();
  this.directory=directory;
  const {layers,cells}=directory;
  const masked=cells.mask.has('route');
  $('azgaar-layers').hidden=!LAYER_KEYS.some(kind=>layers[kind]?.length);
  for(const kind of LAYER_KEYS){
   const control=toggle(kind),count=layers[kind]?.length??0;
   control.parentElement.hidden=!count;
   control.disabled=!count||kind==='routes'&&masked;
   control.checked=!control.disabled&&settings[kind]!==false;
   control.previousElementSibling.textContent=kind[0].toUpperCase()+kind.slice(1)+' · '+count.toLocaleString();
  }
  const types=[...new Set(layers.routes?.map(record=>record.type))].sort();
  this.group.replaceChildren(new Option('All routes',''),...types.map(type=>new Option(routeStyle(type)[0],type)));
  this.group.value=types.includes(settings.group)?settings.group:'';
  this.group.hidden=toggle('routes').disabled;
  this.group.disabled=!toggle('routes').checked;
  $('layer-hint').textContent=masked&&layers.routes?'Imported routes are inactive in this world.':
   'Zoom in for local routes and marker names. Select a feature to inspect it.';
 }

 reveal(record){
  if(!record.layer)return;
  toggle(record.layer).checked=true;
  if(record.layer==='routes'){
   this.group.disabled=false;
   if(this.group.value!==record.type)this.group.value='';
  }
  this.changed();
 }

 draw(view,terrain,active,enabled,terrainAvailable){
  const {canvas,ctx,directory}=this;
  const visible=enabled?LAYER_KEYS.filter(kind=>toggle(kind).checked):[];
  canvas.hidden=!visible.length;
  if(canvas.hidden){this.clear();return;}
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
  const camera=terrain?.camera;
  const key=[w,h,dpr,view.yaw,view.pitch,view.distance,camera?.eye,camera?.forward,camera?.right,
   camera?.local,camera?.targetHeight,terrainAvailable,visible,this.group.value,active].join('|');
  if(this.key===key&&this.entries===directory.entries)return;
  this.clear();
  this.key=key;
  this.entries=directory.entries;
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr);
   canvas.height=Math.round(h*dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  ctx.lineCap=ctx.lineJoin='round';
  const {layers}=directory;
  const range=camera?.range??view.distance-1,scale=h/(.96*range);
  const center=camera?.center??vector({lon:view.yaw*180/Math.PI,lat:view.pitch*180/Math.PI});
  const span=camera?.span??viewportRadius(view,w/h);
  const candidate=record=>inView(record,center,span);
  const project=viewportProjector(w,h,view);
  const screen=terrain?p=>terrainProject(p,w,h,terrain):p=>project(p[0],p[1]);
  const trace=(record,points,path,fill)=>{
   if(!this.outlines.has(points))this.outlines.set(points,regionOutline(points,false));
   const outline=this.outlines.get(points);
   const dots=terrain?terrainLine(outline,terrain,w,h):outline.map(screen);
   if(fill&&!dots.some(Boolean))return;
   let previous=null,seen=false,first=true;
   for(let i=0;i<dots.length;i++){
    const p=dots[i];
    if(fill){
     const q=p??project(outline[i][0],outline[i][1],true);
     if(q){if(first)fill.moveTo(q.x,q.y);else fill.lineTo(q.x,q.y);first=false;}
    }
    if(p&&previous&&Math.max(p.x,previous.x)>=-8&&Math.min(p.x,previous.x)<=w+8&&
     Math.max(p.y,previous.y)>=-8&&Math.min(p.y,previous.y)<=h+8){
     if(!seen)path.moveTo(previous.x,previous.y);
     path.lineTo(p.x,p.y);
     this.edges.push({a:previous,b:p,key:record.key});
     seen=true;
    }else seen=false;
    previous=p;
   }
   if(fill)fill.closePath();
  };

  if(visible.includes('zones'))for(const zone of layers.zones){
   if(!candidate(zone))continue;
   const selected=zone.key===active;
   const hatch=zone.color.match(/^url\(#hatch(\d+)\)$/);
   const tint=color(zone.color,palette[(hatch?Number(hatch[1]):zone.id)%palette.length]);
   const path=new Path2D();
   for(const polygon of zone.polygons){
    // Fade out cartographic tints before switching to the oblique 3D
    // camera. Keep sampled outlines without painting across the sky.
    const opacity=terrainAvailable?clamp((range-TERRAIN_START_RANGE)/.018,0,1):1;
    const fill=terrain||!opacity?null:new Path2D();
    for(const ring of polygon)trace(zone,ring,path,fill);
    if(!fill)continue;
    this.areas.push({key:zone.key,fill});
    ctx.fillStyle=tint;
    ctx.globalAlpha=(selected?0.38:0.22)*opacity;
    ctx.fill(fill,'evenodd');
    ctx.globalAlpha=1;
    if(hatch){
     ctx.save();
     ctx.clip(fill,'evenodd');
     ctx.strokeStyle=tint;
     ctx.globalAlpha=.45*opacity;
     ctx.lineWidth=1;
     ctx.beginPath();
     const offset=Number(hatch[1])%2?h:-h;
     for(let x=-h;x<w+h;x+=10){ctx.moveTo(x,0);ctx.lineTo(x+offset,h);}
     ctx.stroke();
     ctx.restore();
    }
   }
   ctx.strokeStyle=selected?'#fff7d0':tint;
   ctx.lineWidth=selected?3:1.6;
   ctx.stroke(path);
  }
  if(visible.includes('routes'))for(const route of layers.routes){
   if(this.group.value&&route.type!==this.group.value||!candidate(route))continue;
   const selected=route.key===active;
   const alpha=selected?1:routeOpacity(route,scale,range);
   if(!alpha)continue;
   const start=this.edges.length,path=new Path2D();
   trace(route,route.points,path);
   if(this.edges.length===start)continue;
   const [,tint,dash]=routeStyle(route.type);
   const width=selected?3.5:range<.035?2.3:range<.25?1.65:1.15;
   ctx.globalAlpha=alpha;
   ctx.setLineDash(dash);
   ctx.lineWidth=width+1.6;
   ctx.strokeStyle='#0c162590';
   ctx.stroke(path);
   ctx.lineWidth=width;
   ctx.strokeStyle=selected?'#ffffd5':tint;
   ctx.stroke(path);
  }
  ctx.globalAlpha=1;
  ctx.setLineDash([]);
  if(visible.includes('markers')){
   const occupied=new Map(),spacing=clamp(20+range*32,22,70);
   const pins=[];
   for(const record of layers.markers){
    if(!candidate(record))continue;
    const p=screen(record.position);
    if(!p||p.x<0||p.x>w||p.y<0||p.y>h)continue;
    const selected=record.key===active;
    const col=Math.floor(p.x/spacing),row=Math.floor(p.y/spacing);
    let blocked=false;
    for(let i=col-1;i<=col+1;i++)for(let j=row-1;j<=row+1;j++){
     const other=occupied.get(i+':'+j);
     if(other&&(other.x-p.x)**2+(other.y-p.y)**2<spacing**2)blocked=true;
    }
    if(!selected&&blocked)continue;
    occupied.set(col+':'+row,p);
    pins.push({...p,key:record.key,record,selected});
   }
   this.pins=pins.sort((a,b)=>Number(a.selected)-Number(b.selected));
   const labels=[];
   for(const {x,y,record,key,selected} of this.pins){
    const radius=selected?12:range>=1?4:range>=.25?6:clamp((record.size??20)/2,8,12);
    ctx.beginPath();
    ctx.arc(x,y,radius,0,2*Math.PI);
    ctx.fillStyle=selected?'#ffedac':color(record.fill, radius<8?'#facb91':'#192332');
    ctx.fill();
    ctx.lineWidth=1.6;
    ctx.strokeStyle=color(record.stroke,radius<8?'#152030':'#ffda9c');
    ctx.stroke();
    if(radius>=8){
     ctx.fillStyle=selected?'#122031':'#ffe5ac';
     ctx.font=(radius+3)+'px system-ui';
     ctx.textAlign='center';
     ctx.fillText(record.glyph,x,y+4,radius*1.65);
     ctx.textAlign='left';
    }
    if(selected||range<.035){
     if(!selected&&labels.some(p=>Math.abs(x-p.x)<170&&Math.abs(y-p.y)<18))continue;
     labels.push({x,y});
     const label=directory.entry(key)?.name;
     ctx.font='600 12px system-ui';
     ctx.lineWidth=3;
     ctx.strokeStyle='#101722';
     ctx.strokeText(label,x+radius+4,y+4,150);
     ctx.fillStyle='#fff2d2';
     ctx.fillText(label,x+radius+4,y+4,150);
    }
   }
  }
 }

 hit(x,y){
  for(let i=this.pins.length-1;i>=0;i--){
   const pin=this.pins[i];
   if((x-pin.x)**2+(y-pin.y)**2<144)return pin.key;
  }
  let key=null,best=25;
  for(const edge of this.edges){
   const distance=nearSegment(x,y,edge.a,edge.b);
   if(distance<=best){best=distance;key=edge.key;}
  }
  if(key)return key;
  if(!this.areas.length)return null;
  const dpr=this.ctx.getTransform().a;
  for(let i=this.areas.length-1;i>=0;i--){
   const {key,fill}=this.areas[i];
   if(this.ctx.isPointInPath(fill,x*dpr,y*dpr,'evenodd'))return key;
  }
  return null;
 }
}
