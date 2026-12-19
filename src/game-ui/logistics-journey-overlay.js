import {corridorLevel} from '../simulation/corridors.js';
import {routeCrews} from '../simulation/transport.js';
import {viewportProjector} from '../geo.js';
import {metresPerPixel} from '../scale-ruler.js';
import {createLogisticsJourneyModel} from './logistics-journeys.js';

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
  this.previous=null;
 }

 draw(view,state,radius,{selectedId,showAll,accent}){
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
  if(prev&&prev.journeys===journeys&&prev.corridors===state.corridors&&prev.facilities===state.facilities&&prev.yaw===yaw&&prev.pitch===pitch&&prev.distance===distance&&
     prev.w===w&&prev.h===h&&prev.dpr===dpr&&prev.selectedId===selectedId&&
     prev.showAll===showAll&&prev.accent===accent&&prev.revision===this.iconRevision)return;
  this.previous={journeys,corridors:state.corridors,facilities:state.facilities,yaw,pitch,distance,w,h,dpr,selectedId,showAll,accent,revision:this.iconRevision};

  const project=viewportProjector(w,h,view);
  const visible=marker=>{
   const p=project(...marker.position);
   return p&&p.x>=0&&p.x<w&&p.y>=0&&p.y<h?p:null;
  };
  const selected=selectedId?journeys.find(journey=>journey.id===selectedId):null;
  const selectedPoint=selected&&visible(selected);
  const others=[];
  if(showAll){
   const slot=({x,y})=>Math.floor(x/28)+','+Math.floor(y/28);
   const occupied=new Set(selectedPoint?[slot(selectedPoint)]:[]);
   for(const journey of journeys){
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
