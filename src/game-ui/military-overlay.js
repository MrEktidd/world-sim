import {formations} from '../simulation/military-state.js';
import {viewportProjector} from '../geo.js';
import {pointOnLogisticsTrail} from './logistics-journeys.js';

export function formationPosition(state,unit){
 const order=unit.order;
 if(!order||!['outbound','returning'].includes(unit.phase))return unit.position;
 const fraction=Math.max(0,Math.min(1,(order.due-state.day)/order.days));
 return pointOnLogisticsTrail(order.points,unit.phase==='outbound'?1-fraction:fraction)??unit.position;
}

// One separate, cached, pointer-transparent overlay. Only known units are
// rendered, and only committed daily progress drives the saved trail marker.
export class MilitaryOverlay{
 constructor(canvas){this.canvas=canvas;this.hide();}
 hide(){this.canvas.hidden=true;this.previous=null;this.canvas.dataset.formationCount='0';}
 draw(view,state,accent){
  if(!state?.playerId||!formations(state).length||view.distance>=2){if(!this.canvas.hidden)this.hide();return;}
  const {canvas}=this,w=canvas.parentElement.clientWidth,h=canvas.parentElement.clientHeight,dpr=Math.min(globalThis.devicePixelRatio||1,2);
  const {yaw,pitch,distance}=view,rows=formations(state),contacts=state.council?.relations;
  const key=[rows,state.day,contacts,yaw,pitch,distance,w,h,dpr,accent];
  if(this.previous?.every((v,i)=>v===key[i]))return;
  this.previous=key;
  const project=viewportProjector(w,h,view),occupied=new Map(),markers=[];
  for(const unit of [...rows.filter(row=>row.ownerId===state.playerId),...rows.filter(row=>row.ownerId!==state.playerId)]){
   if(unit.phase==='home'||unit.ownerId!==state.playerId&&(!contacts?.[unit.ownerId]||unit.order?.host!==state.playerId&&unit.order?.host&&!contacts?.[unit.order.host]))continue;
   const p=project(...formationPosition(state,unit));
   if(!p||p.x<0||p.x>w||p.y<0||p.y>h)continue;
   const slot=Math.round(p.x/24)+','+Math.round(p.y/24);
   if(occupied.has(slot)){occupied.get(slot).count++;continue;}
   if(markers.length>=64)continue;
   const marker={unit,p,count:1};occupied.set(slot,marker);markers.push(marker);
  }
  canvas.hidden=!markers.length;canvas.dataset.formationCount=String(markers.length);
  if(!markers.length)return;
  if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr);
  if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  for(const {unit,p:{x,y},count} of markers){
   ctx.fillStyle=unit.ownerId===state.playerId?accent:'#d18d7b';ctx.strokeStyle='#151719';ctx.lineWidth=2;
   ctx.beginPath();ctx.moveTo(x,y-10);ctx.lineTo(x+8,y-6);ctx.lineTo(x+7,y+5);ctx.lineTo(x,y+11);ctx.lineTo(x-7,y+5);ctx.lineTo(x-8,y-6);ctx.closePath();ctx.fill();ctx.stroke();
   ctx.fillStyle='#151719';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(count>1?'+'+count:String(unit.members),x,y);
  }
 }
}
