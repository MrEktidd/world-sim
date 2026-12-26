import {viewportProjector} from '../geo.js';
import {registry,isPlayerResource} from '../resources/registry.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {element,button} from './ui.js';
import {createEconomicMapModel,economicMapLayers} from './economic-map-data.js';

const goods=[...registry.definitions.values()].filter(d=>isPlayerResource(d.id)&&d.components.storage).sort((a,b)=>a.name.localeCompare(b.name));
const maxMarkers=56,maxScarcityMarkers=20,maxRoutes=30;
const amountText=(id,amount)=>formatScaledQuantity(id,amount);
const routeText=route=>route.phase+' · '+(route.days===null?'ETA unknown':route.days===0?'Due today':route.days+' d remaining');
const colorOfRoute='#e3c080';
// Resolve overlapping markers only after checking their values. A zero-value
// town must never occupy the tile of an actual producer or trading hub.
export function selectEconomicMarkers(rows,limit=maxMarkers){
 const tiles=new Set();
 return rows.filter(row=>row.value>0).sort((a,b)=>b.value-a.value).filter(row=>{
  const tile=Math.floor(row.p.x/26)+'|'+Math.floor(row.p.y/26);
  if(tiles.has(tile))return false;tiles.add(tile);return true;
 }).slice(0,limit);
}

export class EconomicMapOverlay{
 constructor({canvas,toggle,enabled,layer,good,routes,summary,legend,routeList,focus}){
  Object.assign(this,{canvas,toggle,enabled,layer,good,routes,summary,legend,routeList,focus});
  this.choicesPending=true;
  for(const [id,layerData] of Object.entries(economicMapLayers))layer.add(new Option(layerData.name,id));
  for(const d of goods)good.add(new Option(d.name,d.id));
  good.value='stone';
  this.enabled.onchange=()=>{
   this.sync();
   if(!this.active)this.hide();
  };
  this.layer.onchange=()=>{this.choicesPending=true;this.sync();};
  this.good.onchange=()=>{this.choicesPending=false;this.sync();};
  this.routes.onchange=()=>this.sync();
  new ResizeObserver(()=>{this.resized=true;}).observe(canvas.parentElement);
  this.sync();
  this.hide();
 }

 sync(){
  this.active=this.enabled.checked;
  this.toggle.setAttribute('aria-pressed',String(this.active));
  this.good.closest('label').hidden=this.layer.value==='activity';
  this.previous=null;
 }

 setAvailable(available){
  this.toggle.hidden=!available;
  if(!available)this.reset();
 }

 reset(){
  this.enabled.checked=false;
  this.model=null;
  this.lastSource=null;
  this.choicesPending=true;
  this.sync();
  this.hide();
 }

 hide(){
  this.canvas.hidden=true;
  this.canvas.dataset.markerCount='0';
  this.canvas.dataset.routeCount='0';
  this.previous=null;
  this.readout=[];
  this.routeKey=null;
  this.routeList.replaceChildren();
  this.summary.textContent='Choose a layer to see settlement figures.';
  this.legend.hidden=true;
 }

 draw(view,state,world,now){
  if(!this.active||!state?.playerId||!world)return;
  // The UI can display the latest cached observation briefly during fast time.
  // Never fetch summaries or reconstruct graphs inside the map projection loop.
  if(this.lastSource!==state&&(!this.model||!this.previous||now-this.lastRead>=200)){
   this.model=createEconomicMapModel(state);
   this.lastSource=state;this.lastRead=now;
  }
  const model=this.model;
  if(this.choicesPending){
   const id=model.choice(this.layer.value,this.good.value);
   this.choicesPending=!id;
   if(id)this.good.value=id;
  }
  const {yaw,pitch,distance}=view;
  const old=this.previous,layer=this.layer.value,good=this.good.value,routes=this.routes.checked;
  if(!this.resized&&old?.model===model&&old.yaw===yaw&&old.pitch===pitch&&old.distance===distance&&
   old.layer===layer&&old.good===good&&old.routes===routes)return;
  const {canvas}=this,w=canvas.parentElement.clientWidth,h=canvas.parentElement.clientHeight;
  if(!w||!h)return;
  this.previous={yaw,pitch,distance,model,layer,good,routes};this.resized=false;
  const raw=viewportProjector(w,h,view);
  const project=position=>raw(...position);
  const onScreen=p=>p&&p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h;
  const centers=new Map(),visible=[];
  for(const town of model.towns.values()){
   const p=project(town.position);centers.set(town.id,p);
   if(onScreen(p))visible.push(town);
  }
  const scarce=layer==='scarcity';
  const inScope=scarce?visible.slice(0,maxScarcityMarkers):visible;
  const totals=model.values(layer,good,inScope,world);
  const positive=inScope.map(town=>({town,p:centers.get(town.id),value:totals.get(town.id)??0})).filter(row=>row.value>0);
  const markers=selectEconomicMarkers(positive);
  const liveRoutes=routes?model.routes.filter(r=>onScreen(centers.get(r.origin.id))||onScreen(centers.get(r.destination.id))).slice(0,maxRoutes):[];
  const divisor=markers.reduce((max,row)=>Math.max(max,row.value),1);
  const dpr=Math.min(globalThis.devicePixelRatio||1,2);
  canvas.hidden=!markers.length&&!liveRoutes.length;
  canvas.dataset.markerCount=String(markers.length);
  canvas.dataset.routeCount=String(liveRoutes.length);
  this.readout=markers;
  if(!canvas.hidden){
   const dw=Math.round(w*dpr),dh=Math.round(h*dpr);
   if(canvas.width!==dw)canvas.width=dw;
   if(canvas.height!==dh)canvas.height=dh;
   const ctx=canvas.getContext('2d');
   ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
   for(const route of liveRoutes){
    ctx.beginPath();ctx.strokeStyle=colorOfRoute;ctx.lineWidth=route.points?1.8:1.4;
    ctx.globalAlpha=.82;ctx.setLineDash(route.points?[]:[5,4]);
    let prior=null;
    const stops=route.points??[route.origin.position,route.destination.position];
    for(const position of stops){
     const p=project(position);
     if(p&&prior&&Math.hypot(p.x-prior.x,p.y-prior.y)<Math.max(w,h)*.74){
      ctx.moveTo(prior.x,prior.y);ctx.lineTo(p.x,p.y);
     }
     prior=p;
    }
    ctx.stroke();
   }
   ctx.setLineDash([]);ctx.globalAlpha=1;
   for(const row of markers){
    const {x,y}=row.p,radius=4+8*Math.sqrt(row.value/divisor);
    ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fillStyle=economicMapLayers[layer].color;ctx.fill();
    ctx.strokeStyle='#171b1c';ctx.lineWidth=1.6;ctx.stroke();
   }
  }
  const caption=economicMapLayers[layer].caption+(layer==='activity'?'':' · '+(registry.definitions.get(good)?.name??'Select a good'));
  this.caption=caption+(markers.length?' · '+markers.length+' visible':' · none visible')+
   (scarce&&inScope.length<visible.length?' · '+inScope.length+' of '+visible.length+' settlements assessed; zoom in for more':positive.length>markers.length?' · zoom in for more':'');
  if(this.summary.textContent!==this.caption)this.summary.textContent=this.caption;
  this.legend.hidden=false;
  if(this.legend.textContent!==this.caption)this.legend.textContent=this.caption;
  this.updateRoutes(liveRoutes.slice(0,8));
 }

 updateRoutes(routes){
  const key=JSON.stringify(routes.map(r=>[r.id,r.phase,r.days,r.progress,r.cargo.map(p=>[p.id,p.amount])]));
  if(this.routeKey===key)return;
  this.routeKey=key;
  this.routeList.replaceChildren(...routes.map(route=>{
   const row=element('article',null,'economic-route');
   const name=element('strong',route.origin.name+' → '+route.destination.name);
   const details=element('small',routeText(route)+(route.points?'':' · schematic link'));
   const cargo=element('small',route.cargo.map(p=>amountText(p.id,p.amount)+' '+registry.definitions.get(p.id).name).join(' · '));
   row.append(name,details,cargo);
   if(route.progress!==null){
    const progress=document.createElement('progress');
    progress.max=1;progress.value=route.progress;
    progress.setAttribute('aria-label','Scheduled travel elapsed');
    row.append(progress);
   }
   const locate=button('Locate origin',()=>this.focus(route.origin.position),'studio-chip');
   row.append(locate);
   return row;
  }));
 }

 hover(x,y){
  if(!this.active||!this.caption)return;
  const item=(this.readout??[]).find(row=>Math.hypot(row.p.x-x,row.p.y-y)<=13);
  const text=item?item.town.name+' · '+(this.layer.value==='activity'?
   item.value+' recorded exchange'+(item.value===1?'':'s'):amountText(this.good.value,item.value)):this.caption;
  if(this.legend.textContent!==text)this.legend.textContent=text;
 }
}
