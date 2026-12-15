import {pick} from './geo.js';
import {distance} from './planet-model.js';

// 118 m above the datum reproduces the closest Skjira scale at the same viewport size.
export const closestCameraRange=radius=>.118/radius;
export const metresPerPixel=(view,height,radius)=>(view.distance-1)*radius*960/Math.max(1,height);

// Camera rays use the same projection as the terrain mesh. The CPU relief
// sampler estimates the rendered surface; this is not an exact GPU depth pick.
export function sphereHit(origin,dir,radius){
 const b=origin.reduce((s,v,i)=>s+v*dir[i],0),c=origin.reduce((s,v)=>s+v*v,0)-radius*radius;
 const disc=b*b-c;if(disc<0)return null;const t=-b-Math.sqrt(disc);
 return t>=0?origin.map((v,i)=>v+t*dir[i]):null;
}
export function terrainRulerPoint(x,y,w,h,cam,elevation){
 const sx=(2*x-w)/h*.48,sy=(h-2*y)/h*.48;
 const ray=cam.forward.map((v,i)=>v+sx*cam.right[i]+sy*cam.up[i]),len=Math.hypot(...ray),dir=ray.map(v=>v/len);
 const origin=[cam.eye[0],cam.eye[1],1+cam.eye[2]];
 let radius=1+(cam.local?cam.targetHeight??0:0),point=null;
 for(let i=0;i<5;i++){
  const p=sphereHit(origin,dir,radius);if(!p)return null;
  const world=cam.center.map((v,j)=>v*p[2]+cam.east[j]*p[0]+cam.north[j]*p[1]);
  const lon=Math.atan2(world[0],world[2]),lat=Math.atan2(world[1],Math.hypot(world[0],world[2]));
  point={lon:lon*180/Math.PI,lat:lat*180/Math.PI};
  const height=elevation(lon,lat);if(!Number.isFinite(height))return null;
  if(Math.abs(1+height-radius)<1e-7)break;
  radius=1+height;
 }
 return point;
}
export class ScaleRuler {
 constructor({canvas,view,planet,terrain,zoom,stopSpin}) {
  Object.assign(this,{canvas,view,planet,terrain,zoom,stopSpin});
  this.el=document.getElementById('scale-ruler');this.label=document.getElementById('scale-ruler-label');this.note=document.getElementById('scale-ruler-note');
  this.angle=0;this.pointer=null;
  this.el.addEventListener('pointerdown',e=>this.down(e));
  this.el.addEventListener('pointermove',e=>this.move(e));
  for(const event of ['pointerup','pointercancel','lostpointercapture'])this.el.addEventListener(event,e=>{if(e.pointerId===this.pointer)this.release();});
  this.el.addEventListener('wheel',e=>{e.preventDefault();if(this.pointer!==null){this.angle+=(e.deltaY>0?1:-1)*Math.PI/18;this.position();this.refresh();}else this.zoom(Math.exp(Math.max(-100,Math.min(100,e.deltaY))*.0028));},{passive:false});
  this.el.addEventListener('keydown',e=>{if(this.pointer===null)return;if(e.key==='Escape'){e.preventDefault();this.release();}else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();this.angle+=(e.key==='ArrowLeft'?-1:1)*Math.PI/18;this.position();this.refresh();}});
  window.addEventListener('blur',()=>this.release());
 }
 down(e){
  if(e.button!==0||this.pointer!==null)return;
  e.preventDefault();this.stopSpin();const rect=this.el.getBoundingClientRect(),map=this.canvas.getBoundingClientRect();
  this.x=rect.left+rect.width/2-map.left;this.y=rect.top+rect.height/2-map.top;
  this.dx=e.clientX-map.left-this.x;this.dy=e.clientY-map.top-this.y;
  this.pointer=e.pointerId;this.el.setPointerCapture(e.pointerId);this.el.focus({preventScroll:true});this.el.classList.add('dragging');this.position();this.refresh();
 }
 move(e){
  if(e.pointerId!==this.pointer)return;
  const map=this.canvas.getBoundingClientRect();
  this.x=Math.max(0,Math.min(map.width,e.clientX-map.left-this.dx));this.y=Math.max(0,Math.min(map.height,e.clientY-map.top-this.dy));
  this.position();this.refresh();
 }
 position(){
  const map=this.canvas.getBoundingClientRect();
  const dock=this.el.offsetParent.getBoundingClientRect();
  this.el.style.left=(this.x+map.left-dock.left)+'px';
  this.el.style.top=(this.y+map.top-dock.top)+'px';
  this.el.style.transform='translate(-50%,-50%) rotate('+this.angle+'rad)';
  this.el.style.setProperty('--ruler-angle',-this.angle+'rad');
 }
 release(){
  if(this.pointer===null)return;const p=this.pointer;this.pointer=null;this.angle=0;
  if(this.el.hasPointerCapture(p))this.el.releasePointerCapture(p);
  this.el.classList.remove('dragging');this.el.style.left='';this.el.style.top='';this.el.style.transform='';this.el.style.removeProperty('--ruler-angle');this.refresh();
 }
 refresh(){
  const w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!w||!h||!this.planet.radius)return;
  const width=this.el.clientWidth;if(!width)return;
  const terrain=this.terrain(),dragging=this.pointer!==null;
  // Docked scales are calibrated at viewport centre, where the camera looks.
  // During a drag, use the actual endpoints (not the centre reference).
  const x=dragging?this.x:w/2,y=dragging?this.y:h/2,angle=dragging?this.angle:0;
  const dx=Math.cos(angle)*width/2,dy=Math.sin(angle)*width/2;
  const hit=(x,y)=>x>=0&&x<=w&&y>=0&&y<=h?(terrain?terrainRulerPoint(x,y,w,h,terrain.camera,terrain.elevation):pick(x,y,w,h,this.view)):null;
  const a=hit(x-dx,y-dy),b=hit(x+dx,y+dy);
  this.label.textContent=a&&b?(terrain?'≈ ':'')+this.planet.length(distance(a,b,this.planet.radius)):'—';
  this.note.textContent=a&&b?(dragging?(terrain?'Estimated surface span':'Great-circle span'):(terrain?'Approx. centre scale · drag':'Centre scale · drag')):'Both ends must be on the surface';
  this.el.classList.toggle('unavailable',!a||!b);
 }
}
