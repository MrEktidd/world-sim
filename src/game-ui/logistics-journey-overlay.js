import {corridorLevel} from '../simulation/corridors.js';
import {routeCrews} from '../simulation/transport.js';
import {viewportProjector} from '../geo.js';
import {metresPerPixel} from '../scale-ruler.js';
import {pointOnLogisticsTrail,createLogisticsJourneyModel} from './logistics-journeys.js';

const overviewScale=160,selectedScale=420,maxMarkers=64;
const iconFiles={foot:new URL('../../assets/icons/transport/foot.svg',import.meta.url)};
const blockedPhases=new Set(['blocked','recall-blocked']);

// Independent canvas: shipment updates don't rerender the globe, facilities,
// or terrain. This is a display of committed simulation ticks, not a clock.
export class LogisticsJourneyOverlay {
 constructor(canvas){
  this.canvas=canvas;
  this.read=createLogisticsJourneyModel();
  this.images=new Map();
  this.iconRevision=0;
  this.hide();
 }

 image(mode){
  if(!this.images.has(mode)&&Object.hasOwn(iconFiles,mode)){
   const image=new Image();
   image.onload=()=>this.iconRevision++;
   image.src=iconFiles[mode];
   this.images.set(mode,image);
  }
  return this.images.get(mode);
 }

 hide(){
  this.canvas.hidden=true;
  this.canvas.dataset.journeyCount='0';
  delete this.canvas.dataset.journeyPhase;
  this.previous=null;this.motion=null;
 }

 draw(view,state,radius,{selectedId,showAll,accent,ms=0,duration=0,roadsVisible=false}){
  const {canvas}=this;
  const w=canvas.parentElement.clientWidth,h=canvas.parentElement.clientHeight;
  const mpp=metresPerPixel(view,h,radius);
  showAll=showAll&&mpp<=overviewScale;
  selectedId=mpp<=selectedScale?selectedId:null;
  if(!state?.playerId||(!showAll&&!selectedId)||!w||!h||view.distance>=1.25){
   if(!canvas.hidden)this.hide();
   return;
  }
  const journeys=this.read(state,showAll?null:selectedId);
  if(!journeys.length){
   if(!canvas.hidden)this.hide();
   return;
  }
  const {yaw,pitch,distance}=view,dpr=Math.min(globalThis.devicePixelRatio||1,2);
  const prev=this.previous;
  if(this.roadsVisible!==roadsVisible)this.iconRevision++;
  this.roadsVisible=roadsVisible;
  if(!duration)this.motion=null;
  if(duration&&prev&&prev.journeys!==journeys){
   const prior=new Map(prev.visible?.map(j=>[j.id,j]));
   const moves=new Map();
   for(const j of journeys){
    const old=prior.get(j.id);
    if(!old||old.phase!==j.phase||blockedPhases.has(j.phase)||old.progress===j.progress||
     old.originId!==j.originId||old.destinationId!==j.destinationId)continue;
    if((j.progress>old.progress)!==(j.phase==='outbound'))continue;
    moves.set(j.id,old.progress);
   }
   this.motion=moves.size?{moves,start:ms,duration}:null;
  }
  const motion=this.motion;
  const fraction=motion?Math.min(1,(ms-motion.start)/motion.duration):1;
  const animate=motion&&ms-(this.paintTime??0)>=40;
  if(fraction===1)this.motion=null;
  if(!animate&&!prev?.interpolating&&prev&&prev.journeys===journeys&&prev.corridors===state.corridors&&prev.facilities===state.facilities&&prev.yaw===yaw&&prev.pitch===pitch&&prev.distance===distance&&
     prev.w===w&&prev.h===h&&prev.dpr===dpr&&prev.selectedId===selectedId&&
     prev.showAll===showAll&&prev.accent===accent&&prev.revision===this.iconRevision)return;
  if(prev?.interpolating&&motion&&!animate&&fraction<1&&prev.journeys===journeys&&prev.distance===distance&&prev.yaw===yaw&&prev.pitch===pitch)return;
  this.paintTime=ms;
  this.previous={journeys,corridors:state.corridors,facilities:state.facilities,yaw,pitch,distance,w,h,dpr,selectedId,showAll,accent,revision:this.iconRevision};

  const project=viewportProjector(w,h,view);
  const visible=marker=>{
   const from=motion?.moves.get(marker.id);
   const trail=from!==undefined&&routeCrews(state).byId.get(marker.id)?.trail;
   const position=trail&&pointOnLogisticsTrail(trail.points,from+(marker.progress-from)*fraction);
   const p=project(...(position||marker.position));
   return p&&p.x>=0&&p.x<w&&p.y>=0&&p.y<h?p:null;
  };
  // Between commits only revisit the culled set. Recheck all candidates
  // on camera changes and once at the final committed positions.
  const candidates=fraction<1&&prev?.visible&&prev.journeys===journeys&&
   prev.yaw===yaw&&prev.pitch===pitch&&prev.distance===distance&&prev.w===w&&prev.h===h&&
   prev.selectedId===selectedId&&prev.showAll===showAll?prev.visible:journeys;
  const selected=selectedId?candidates.find(journey=>journey.id===selectedId):null;
  const selectedPoint=selected&&visible(selected);
  const others=[];
  if(showAll){
   const slot=({x,y})=>Math.floor(x/28)+','+Math.floor(y/28);
   const occupied=new Set(selectedPoint?[slot(selectedPoint)]:[]);
   for(const journey of candidates){
    if(journey===selected)continue;
    const p=visible(journey);
    if(!p)continue;
    const key=slot(p);
    if(occupied.has(key))continue;
    occupied.add(key);
    others.push([journey,p]);
    if(others.length>=maxMarkers-Number(Boolean(selectedPoint)))break;
   }
  }
  this.previous.visible=others.map(([j])=>j);
  if(selectedPoint)this.previous.visible.push(selected);
  this.previous.interpolating=fraction<1;
  const count=others.length+Number(Boolean(selectedPoint));
  if(!count){
   if(!canvas.hidden){
    this.hide();
    // Keep the negative viewport result cached until state or camera changes.
    this.previous={journeys,corridors:state.corridors,facilities:state.facilities,yaw,pitch,distance,w,h,dpr,selectedId,showAll,accent,revision:this.iconRevision};
   }
   return;
  }
  canvas.hidden=false;
  if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr);
  if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  for(const [journey] of [...others,...(selectedPoint?[[selected,selectedPoint]]:[])]){
   const route=routeCrews(state).byId.get(journey.id);
   if(!route)continue;
   const level=corridorLevel(state,route);
   if(level&&journey!==selected&&this.roadsVisible)continue;
   ctx.beginPath();ctx.lineWidth=1+level;ctx.globalAlpha=journey===selected ? .7 : .38;
   ctx.strokeStyle=accent;ctx.setLineDash(level?[]:[3,4]);
   let previous=null;
   for(const point of route.trail.points){
    const p=project(...point);
    if(p&&previous&&Math.hypot(previous.x-p.x,previous.y-p.y)<w/2){ctx.moveTo(previous.x,previous.y);ctx.lineTo(p.x,p.y);}
    previous=p;
   }
   ctx.stroke();ctx.globalAlpha=1;ctx.setLineDash([]);
  }
  for(const [journey,p] of others)this.marker(ctx,journey,p,false,accent);
  if(selectedPoint)this.marker(ctx,selected,selectedPoint,true,accent);
  canvas.dataset.journeyCount=String(count);
  if(selectedPoint)canvas.dataset.journeyPhase=selected.phase;
  else delete canvas.dataset.journeyPhase;
 }

 marker(ctx,journey,{x,y},selected,accent){
  const blocked=blockedPhases.has(journey.phase),radius=selected?12:9;
  ctx.beginPath();
  ctx.arc(x,y,radius,0,2*Math.PI);
  ctx.fillStyle='#181c1b';
  ctx.fill();
  ctx.strokeStyle=blocked?'#f1bb82':selected?accent:'#d6ded5';
  ctx.lineWidth=selected?2:1.3;
  ctx.stroke();
  const image=this.image(journey.transportMode);
  if(image?.complete&&image.naturalWidth){
   const size=radius*1.65;
   ctx.drawImage(image,x-size/2,y-size/2,size,size);
  }else{
   ctx.fillStyle='#f5ecd9';
   ctx.font='700 11px system-ui';
   ctx.textAlign='center';
   ctx.fillText('•',x,y+3);
  }
  if(journey.phase==='returning'||journey.phase==='recalling'){
   ctx.fillStyle=journey.phase==='recalling'?'#ffc678':'#ffffff';
   ctx.font='bold 14px system-ui';ctx.fillText('↩',x+radius-3,y-radius+3);
  }
  if(blocked){
   // A badge, not just a colour change, for waiting cargo.
   ctx.fillStyle='#f1bb82';
   ctx.fillRect(x+radius-6,y-radius-3,9,11);
   ctx.fillStyle='#181c1b';
   ctx.font='800 9px system-ui';
   ctx.textAlign='center';
   ctx.fillText('!',x+radius-1.5,y-radius+5.5);
  }
 }
}

// Corridors survive the route that established them. Only use owned endpoints.
const paths=new Map();
export class RoadOverlay {
 constructor(canvas){this.canvas=canvas;}
 draw(view,state,radius,enabled,burgs){
  const c=this.canvas,w=c.parentElement.clientWidth,h=c.parentElement.clientHeight;
  if(!enabled||!state?.playerId||!w||!h||view.distance>=1.25||metresPerPixel(view,h,radius)>220){
   if(!c.hidden)c.hidden=true;this.key=null;return;
  }
  const d=Math.min(globalThis.devicePixelRatio||1,2);
  const key=[view.yaw,view.pitch,view.distance,w,h,d,state.playerId,state.corridors,burgs??state.facilities,burgs??state.settlements];
  if(this.key&&key.every((v,i)=>v===this.key[i]))return;
  this.key=key;
  const towns=burgs??new Map(state.settlements.map(t=>[t.id,t]));
  const owns=id=>towns.get(id)?.ownerId===state.playerId;
  const project=viewportProjector(w,h,view);
  const ctx=c.getContext('2d');
  if(c.width!==Math.round(w*d))c.width=Math.round(w*d);
  if(c.height!==Math.round(h*d))c.height=Math.round(h*d);
  ctx.setTransform(d,0,0,d,0,0);
  ctx.lineCap='round';
  let count=0;
  for(const row of Object.values(state.corridors??{})){
   if(!owns(row.from)||!owns(row.to)||!row.level&&!row.project)continue;
   if(!paths.has(row.path)){
    if(paths.size>=512)paths.delete(paths.keys().next().value);
    paths.set(row.path,{originId:row.from,destinationId:row.to,trail:{points:JSON.parse(row.path)}});
   }
   const route=paths.get(row.path),level=corridorLevel(state,route);
   if(!level)continue;
   let last,visible=false;
   ctx.beginPath();
   for(const point of route.trail.points){
    const p=project(...point);
    if(p&&last&&Math.max(p.x,last.x)>=0&&Math.min(p.x,last.x)<=w&&Math.max(p.y,last.y)>=0&&Math.min(p.y,last.y)<=h){
     ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);visible=true;
    }
    last=p;
   }
   if(!visible)continue;
   if(!count)ctx.clearRect(0,0,w,h);
   ctx.setLineDash(level===1?[5,3]:[]);
   ctx.strokeStyle='#231b14aa';ctx.lineWidth=level+2;ctx.stroke();
   ctx.strokeStyle=level===1?'#c49b67':'#ead3a0';ctx.lineWidth=level===1?1.3:2.6;ctx.stroke();
   if(++count>=128)break;
  }
  c.hidden=!count;
 }
}
