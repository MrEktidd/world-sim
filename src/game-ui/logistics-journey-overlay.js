import {corridorFor,corridorLevel} from '../simulation/corridors.js';
import {routeCrews} from '../simulation/transport.js';
import {viewportProjector} from '../geo.js';
import {buildCellIndex,cellsInView,nearLongitude} from '../world/cell-index.js';
import {metresPerPixel} from '../scale-ruler.js';
import {pointOnLogisticsTrail,createLogisticsJourneyModel} from './logistics-journeys.js';

const overviewScale=160,selectedScale=420,maxMarkers=64;
const iconFiles={foot:new URL('../../assets/icons/transport/foot.svg',import.meta.url)};
const blockedPhases=new Set(['blocked','recall-blocked']);
const EMPTY_ROADS=new Set();
const roadKey=row=>JSON.stringify([row.from,row.to]);
const sameLeg=(a,b)=>a&&a.phase===b.phase&&!blockedPhases.has(b.phase)&&
 a.originId===b.originId&&a.destinationId===b.destinationId&&a.trail===b.trail&&a.dispatchDay===b.dispatchDay;
const maxRoads=128,maxSegments=4096,chunkSize=32;
// Chunks follow the original polyline; longitude bounds unwrap at the seam.
function pathChunks(points,visit){
 for(let start=0;start+1<points.length;start+=chunkSize){
  const end=Math.min(start+chunkSize,points.length-1);
  let west=points[start][0],east=west,south=points[start][1],north=south,lon=west;
  for(let j=start+1;j<=end;j++){
   lon=nearLongitude(points[j][0],lon);
   west=Math.min(west,lon);east=Math.max(east,lon);south=Math.min(south,points[j][1]);north=Math.max(north,points[j][1]);
  }
  visit(start,end,west,south,east,north);
 }
}
const trailIndices=new WeakMap();
function visibleTrailChunks(points,view,aspect){
 if(points.length<=chunkSize+1)return [[0,points.length-1]];
 if(!trailIndices.has(points)){
  const chunks=[],bounds=[];
  pathChunks(points,(start,end,...box)=>{chunks.push([start,end]);bounds.push(...box);});
  const packed=Float64Array.from(bounds);
  trailIndices.set(points,{chunks,bounds:packed,index:buildCellIndex(packed)});
 }
 const {chunks,bounds,index}=trailIndices.get(points);
 return [...cellsInView(index,view,aspect,128,bounds)].map(i=>chunks[i]);
}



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

 draw(view,state,radius,{selectedId,showAll,accent,ms=0,duration=0,drawnRoads=EMPTY_ROADS}){
  const {canvas}=this;
  const w=canvas.parentElement.clientWidth,h=canvas.parentElement.clientHeight;
  const mpp=metresPerPixel(view,h,radius);
  showAll=showAll&&mpp<=overviewScale;
  selectedId=mpp<=selectedScale?selectedId:null;
  if(!state?.playerId||(!showAll&&!selectedId)||!w||!h||view.distance>=1.25){
   if(!canvas.hidden||this.previous)this.hide();
   return;
  }
  const journeys=this.read(state,showAll?null:selectedId);
  if(!journeys.length){if(!canvas.hidden||this.previous)this.hide();return;}
  const {yaw,pitch,distance}=view,dpr=Math.min(globalThis.devicePixelRatio||1,2);
  const prev=this.previous;
  const sameCamera=prev&&prev.yaw===yaw&&prev.pitch===pitch&&prev.distance===distance&&prev.w===w&&prev.h===h&&prev.dpr===dpr;
  const samePresentation=sameCamera&&prev.selectedId===selectedId&&prev.showAll===showAll&&prev.accent===accent&&
   prev.drawnRoads===drawnRoads&&prev.revision===this.iconRevision&&prev.corridors===state.corridors&&prev.facilities===state.facilities;
  const speedChanged=prev&&prev.duration!==duration;
  const newSnapshot=prev&&prev.journeys!==journeys;
  if(!duration||speedChanged||prev?.playerId!==state.playerId||prev?.campaignId!==state.id)this.motion=null;
  // Interpolate causally between actual observations. An interrupted tween
  // starts at what was last painted, not the previously committed destination.
  if(duration&&newSnapshot&&!speedChanged&&prev.playerId===state.playerId&&prev.campaignId===state.id){
   const prior=new Map((prev.visible??[]).map(j=>[j.id,j])),moves=new Map();
   for(const j of journeys){
    const old=prior.get(j.id);
    if(!sameLeg(old,j)||old.progress===j.progress||
       (j.progress>old.progress)!==(j.phase==='outbound'))continue;
    const painted=prev.painted?.get(j.id)??old.progress;
    if((j.progress>painted)===(j.phase==='outbound'))moves.set(j.id,painted);
   }
   this.motion=moves.size?{moves,start:ms,duration:Math.min(320,duration)}:null;
  }
  const motion=this.motion;
  const fraction=motion?Math.max(0,Math.min(1,(ms-motion.start)/motion.duration)):1;
  if(fraction===1)this.motion=null;
  if(samePresentation&&!newSnapshot&&!speedChanged&&prev?.journeys===journeys){
   if(!motion&&!prev.interpolating)return;
   // Finish immediately on pause/speed/phase changes; otherwise cap animation
   // to 15 frames/s and don't throttle visibility/selection/camera changes.
   if(motion&&fraction<1&&ms-(this.paintTime??0)<67)return;
  }
  this.paintTime=ms;
  this.previous={journeys,corridors:state.corridors,facilities:state.facilities,playerId:state.playerId,campaignId:state.id,
   yaw,pitch,distance,w,h,dpr,selectedId,showAll,accent,drawnRoads,revision:this.iconRevision,duration,painted:new Map()};
  if(!sameCamera)this.traceCache=new WeakMap();
  const project=viewportProjector(w,h,view);
  const visible=marker=>{
   const from=motion?.moves.get(marker.id);
   const progress=from===undefined?marker.progress:from+(marker.progress-from)*fraction;
   const position=from!==undefined?pointOnLogisticsTrail(marker.trail.points,progress):marker.position;
   const p=project(...position);
   if(!p||p.x<0||p.x>=w||p.y<0||p.y>=h)return null;
   this.previous.painted.set(marker.id,progress);
   return p;
  };
  const candidates=fraction<1&&samePresentation&&prev?.visible&&prev.journeys===journeys?prev.visible:journeys;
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
   canvas.hidden=true;canvas.dataset.journeyCount='0';delete canvas.dataset.journeyPhase;
   return;
  }
  canvas.hidden=false;
  if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr);
  if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.lineCap='round';ctx.lineJoin='round';
  ctx.clearRect(0,0,w,h);
  let traceBudget=maxSegments;
  for(const [journey] of [...(selectedPoint?[[selected,selectedPoint]]:[]),...others]){
   if(traceBudget<=0)break;
   const route=routeCrews(state).byId.get(journey.id);
   if(!route)continue;
   const level=corridorLevel(state,route);
   const corridor=corridorFor(state,route);
   if(level&&journey!==selected&&corridor&&drawnRoads.has(roadKey(corridor)))continue;
   ctx.beginPath();ctx.lineWidth=1+level;ctx.globalAlpha=journey===selected ? .7 : .38;
   ctx.strokeStyle=accent;ctx.setLineDash(level?[]:[3,4]);
   const points=route.trail.points;
   let trace=this.traceCache.get(points);
   if(!trace){
    const lines=[];let projectedCount=0,exhausted=false;
    for(const [start,end] of visibleTrailChunks(points,view,w/h)){
     if(projectedCount>=traceBudget){exhausted=true;break;}
     let last=project(...points[start]);
     for(let i=start+1;i<=end;i++){
      if(projectedCount>=traceBudget){exhausted=true;break;}
      const p=project(...points[i]);projectedCount++;
      if(p&&last&&Math.hypot(last.x-p.x,last.y-p.y)<w/2)lines.push([last,p]);
      last=p;
     }
    }
    trace={lines,cost:projectedCount};
    // Do not cache a route truncated by another route's budget.
    if(!exhausted)this.traceCache.set(points,trace);
   }
   const remaining=traceBudget;traceBudget=Math.max(0,traceBudget-trace.cost);
   for(let i=0;i<Math.min(remaining,trace.lines.length);i++){const [last,p]=trace.lines[i];ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);}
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

// Corridors survive their trips. Build an index of bounded path chunks only
// when owned physical geometry changes; never scan every road vertex on pan.
export class RoadOverlay {
 constructor(canvas){this.canvas=canvas;this.reset();}
 reset(){this.canvas.hidden=true;this.key=null;this.rows=null;this.towns=null;this.player=null;this.geometry=null;this.chunks=[];this.routes=null;this.levels=null;this.bounds=null;this.index=null;this.drawn=EMPTY_ROADS;this.lastProjectedSegments=0;this.facilities=null;this.settlements=null;this.fallback=null;this.revision=0;}
 update(state,towns){
  if(this.rows===state.corridors&&this.towns===towns&&this.player===state.playerId&&this.facilities===state.facilities)return;
  this.rows=state.corridors;this.towns=towns;this.player=state.playerId;this.facilities=state.facilities;
  const owned=Object.values(state.corridors??{}).filter(row=>towns.get(row.from)?.ownerId===state.playerId&&towns.get(row.to)?.ownerId===state.playerId);
  const keys=owned.map(roadKey);
  const geometry=owned.map((row,i)=>[keys[i],row.path]);
  const sameGeometry=this.geometry&&geometry.length===this.geometry.length&&geometry.every(([key,path],i)=>key===this.geometry[i][0]&&path===this.geometry[i][1]);
  if(!sameGeometry){this.geometry=geometry;this.chunks=[];this.routes=new Map();
  const bounds=[];
  for(let i=0;i<owned.length;i++){
   const row=owned[i],points=JSON.parse(row.path),route={originId:row.from,destinationId:row.to,trail:{points}};
   this.routes.set(keys[i],route);
   pathChunks(points,(start,end,...box)=>{bounds.push(...box);this.chunks.push({key:keys[i],route,start,end});});
  }
  this.bounds=Float64Array.from(bounds);this.index=buildCellIndex(this.bounds);
  }
  const levels=new Map(owned.map((row,i)=>[keys[i],row.project?corridorLevel(state,this.routes.get(keys[i])):row.level]));
  if(!sameGeometry||!this.levels||levels.size!==this.levels.size||[...levels].some(([key,level])=>this.levels.get(key)!==level))this.revision++;
  this.levels=levels;
 }
 draw(view,state,radius,enabled,burgs){
  const c=this.canvas,w=c.parentElement.clientWidth,h=c.parentElement.clientHeight;
  if(!enabled||!state?.playerId||!w||!h||view.distance>=1.25||metresPerPixel(view,h,radius)>220){
   c.hidden=true;this.key=null;this.drawn=EMPTY_ROADS;return;
  }
  const d=Math.min(globalThis.devicePixelRatio||1,2);
  if(!burgs&&this.settlements!==state.settlements){this.settlements=state.settlements;this.fallback=new Map(state.settlements.map(t=>[t.id,t]));}
  const towns=burgs??this.fallback;
  this.update(state,towns);
  const key=[view.yaw,view.pitch,view.distance,w,h,d,state.playerId,this.revision];
  if(this.key&&key.every((v,i)=>v===this.key[i]))return;
  this.key=key;
  const project=viewportProjector(w,h,view),ctx=c.getContext('2d');
  if(c.width!==Math.round(w*d))c.width=Math.round(w*d);
  if(c.height!==Math.round(h*d))c.height=Math.round(h*d);
  ctx.setTransform(d,0,0,d,0,0);ctx.lineCap='round';ctx.lineJoin='round';
  const drawn=new Set(),pending=new Map();
  const candidates=cellsInView(this.index,view,w/h,maxSegments,this.bounds);
  for(const i of candidates){const key=this.chunks[i].key;pending.set(key,(pending.get(key)??0)+1);}
  let segments=0;
  for(const i of candidates){
   if(segments>=maxSegments)break;
   const {key,route,start,end}=this.chunks[i];
   if(!drawn.has(key)&&drawn.size>=maxRoads)continue;
   const level=this.levels.get(key);if(!level)continue;
   let last=project(...route.trail.points[start]),visible=false,examined=0,connected=false;
   ctx.beginPath();
   for(let j=start+1;j<=end&&segments<maxSegments;j++,segments++,examined++){
    const p=project(...route.trail.points[j]);
    if(p&&last&&Math.max(p.x,last.x)>=0&&Math.min(p.x,last.x)<=w&&Math.max(p.y,last.y)>=0&&Math.min(p.y,last.y)<=h){
     if(!connected)ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);visible=true;connected=true;
    }else connected=false;
    last=p;
   }
   if(examined===end-start)pending.set(key,pending.get(key)-1);
   if(!visible)continue;
   if(!drawn.size)ctx.clearRect(0,0,w,h);
   // Earthy shoulders and lighter worn surfaces distinguish a dirt trail
   // from an established graded road without painting over the terrain.
   ctx.setLineDash([]);
   ctx.strokeStyle=level===1?'#49351e90':'#493c28bb';ctx.lineWidth=level===1?3.4:5;ctx.stroke();
   ctx.setLineDash(level===1?[5,3]:[]);
   ctx.strokeStyle=level===1?'#d3af7a':'#e5cca0';ctx.lineWidth=level===1?1.6:2.8;ctx.stroke();drawn.add(key);
  }
  // Suppress a crew trace only if every candidate chunk for that corridor
  // was examined; otherwise its own trace remains a fallback.
  const complete=candidates.size>=maxSegments?[]:[...drawn].filter(key=>pending.get(key)===0);
  this.drawn=complete.length?new Set(complete):EMPTY_ROADS;c.hidden=!drawn.size;
  this.lastProjectedSegments=segments;
 }
}
