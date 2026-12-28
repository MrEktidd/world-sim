import {viewportProjector} from '../geo.js';
import {registry,isPlayerResource} from '../resources/registry.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {element,button} from './ui.js';
import {drawMapMarker,markerRevision} from './content-icons.js';
import {createEconomicMapModel,createGovernanceAtlasModel,economicMapLayers} from './economic-map-data.js';

const goods=[...registry.definitions.values()].filter(d=>isPlayerResource(d.id)&&d.components.storage).sort((a,b)=>a.name.localeCompare(b.name));
const maxMarkers=56,maxScarcityMarkers=20,maxRoutes=30;
const amountText=(id,amount)=>formatScaledQuantity(id,amount);
const routeText=route=>route.phase+' · '+(route.days===null?'ETA unknown':route.days===0?'Due today':route.days+' d remaining');
const colorOfRoute='#e3c080';
const civicColors={operational:'#7edcc0',blocked:'#efa18a',available:'#f3ce73',charter:'#c3b6e7'};
const civicLegend='Your civic atlas · teal operational · coral blocked · gold seat available · violet charter';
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
 constructor({canvas,toggle,enabled,layer,good,routes,summary,legend,routeList,focus,openRoute,inspectSupply}){
  Object.assign(this,{canvas,toggle,enabled,layer,good,routes,summary,legend,routeList,focus,openRoute,inspectSupply});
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
  const governance=this.layer.value==='governance';
  this.good.closest('label').hidden=governance||this.layer.value==='activity';
  const routesLabel=this.routes.closest('label')?.querySelector('span');
  if(routesLabel)routesLabel.textContent=governance?'Authorized civic supply links':'Active foreign caravans';
  this.routeList.setAttribute('aria-label',governance?'Visible civic markers and supply links':'Visible foreign caravans');
  const controls=this.routeList.parentElement,heading=controls?.querySelector('.section-title'),note=controls?.querySelector('.quality-note');
  if(heading)heading.textContent=governance?'GOVERNANCE ATLAS':'ECONOMIC MAP';
  if(note)note.textContent=governance?'Owned civic settlements and institutions only. Lines follow actual authorized supply trails; dashed links are paused or blocked. Click a marker to locate it.':
   'Marker size compares the selected figure. Click an owned marker to inspect supply. Known settlements only. Dashed links are schematic, not navigable trails.';

  this.readout=[];this.caption=null;
  this.previous=null;
 }

 setAvailable(available){
  this.toggle.hidden=!available;
  if(!available)this.reset();
 }

 reset(){
  this.enabled.checked=false;
  this.model=null;this.governanceModel=null;
  this.lastSource=null;this.governanceSource=null;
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
  this.summary.textContent='Choose an atlas layer.';
  this.legend.hidden=true;
 }

 draw(view,state,world,now){
  if(!this.active||!state?.playerId||!world)return;
  if(this.layer.value==='governance')return this.drawGovernance(view,state,now);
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

 drawGovernance(view,state,now){
  // Governance is opt-in and reads committed state at the same bounded UI cadence.
  // Seat eligibility, institution status and route lookup are never per frame.
  if(this.governanceSource!==state&&(!this.governanceModel||!this.previous||now-this.governanceRead>=200)){
   this.governanceModel=createGovernanceAtlasModel(state);
   this.governanceSource=state;this.governanceRead=now;
  }
  const model=this.governanceModel,{canvas}=this,w=canvas.parentElement.clientWidth,h=canvas.parentElement.clientHeight;
  if(!model||!w||!h)return;
  const {yaw,pitch,distance}=view,old=this.previous,routes=this.routes.checked,revision=markerRevision();
  if(!this.resized&&old?.model===model&&old.yaw===yaw&&old.pitch===pitch&&old.distance===distance&&
   old.routes===routes&&old.revision===revision)return;
  this.previous={model,yaw,pitch,distance,routes,revision};this.resized=false;
  const project=viewportProjector(w,h,view);
  const onScreen=p=>p&&p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h;
  const visible=model.markers.map(marker=>({...marker,p:project(...marker.position)})).filter(row=>onScreen(row.p));
  const markers=selectEconomicMarkers(visible);
  const links=routes?model.routes.filter(route=>onScreen(project(...route.origin.position))||
   onScreen(project(...route.destination.position))).slice(0,maxRoutes):[];
  canvas.hidden=!markers.length&&!links.length;
  canvas.dataset.markerCount=String(markers.length);canvas.dataset.routeCount=String(links.length);
  this.readout=markers;
  if(!canvas.hidden){
   const dpr=Math.min(globalThis.devicePixelRatio||1,2),dw=Math.round(w*dpr),dh=Math.round(h*dpr);
   if(canvas.width!==dw)canvas.width=dw;if(canvas.height!==dh)canvas.height=dh;
   const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
   for(const route of links){
    ctx.beginPath();ctx.strokeStyle=civicColors[route.status];ctx.lineWidth=1.8;
    ctx.globalAlpha=.82;ctx.setLineDash(route.status==='blocked'?[5,4]:[]);
    let prior=null;
    for(const position of route.points){
     const p=project(...position);
     if(p&&prior&&Math.hypot(p.x-prior.x,p.y-prior.y)<Math.max(w,h)*.74){
      ctx.moveTo(prior.x,prior.y);ctx.lineTo(p.x,p.y);
     }
     prior=p;
    }
    ctx.stroke();
   }
   ctx.setLineDash([]);ctx.globalAlpha=1;
   for(const row of [...markers].reverse()){
    const color=civicColors[row.status],{x,y}=row.p;
    // Existing map artwork stays recognizable within a distinct civic status halo.
    ctx.beginPath();ctx.arc(x,y,row.kind==='seat'?13:11,0,Math.PI*2);
    ctx.fillStyle='#171b1ce8';ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=2;
    if(row.status==='blocked')ctx.setLineDash([3,2]);
    ctx.stroke();ctx.setLineDash([]);
    if(!drawMapMarker(ctx,row.icon,row.p,color)){
     ctx.fillStyle=color;ctx.font='bold 10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
     ctx.fillText(row.kind==='seat'?'S':row.kind==='charter'?'C':'I',x,y);
     ctx.textAlign='start';ctx.textBaseline='alphabetic';
    }
    if(row.kind==='seat'){
     const label=row.status==='available'?'Seat available':row.status==='blocked'?'Seat suspended':'Regional seat';
     ctx.font='600 11px system-ui';ctx.lineWidth=3;ctx.strokeStyle='#151918';
     ctx.strokeText(label,x+15,y-9,120);ctx.fillStyle=color;ctx.fillText(label,x+15,y-9,120);
    }
   }
  }
  this.caption=civicLegend+' · '+markers.length+' visible'+(visible.length>markers.length?' · zoom in for more':'');
  if(this.summary.textContent!==this.caption)this.summary.textContent=this.caption;
  this.legend.hidden=false;if(this.legend.textContent!==this.caption)this.legend.textContent=this.caption;
  this.updateGovernanceList(markers.slice(0,8),links.slice(0,8));
 }

 updateGovernanceList(markers,links){
  const key=JSON.stringify(['governance',markers.map(row=>[row.id,row.title,row.detail,row.status]),links.map(row=>[row.id,row.detail,row.origin.name,row.destination.name,row.resourceId])]);
  if(this.routeKey===key)return;
  this.routeKey=key;
  const entries=markers.map(marker=>{
   const row=element('article',null,'economic-route');
   const name=element('strong',marker.title);name.style.color=civicColors[marker.status];
   row.append(name,element('small',marker.detail),button('Locate',()=>this.focus(marker.position),'studio-chip'));
   return row;
  });
  for(const link of links){
   const row=element('article',null,'economic-route');
   const name=element('strong',link.origin.name+' → '+link.destination.name);name.style.color=civicColors[link.status];
   row.append(name,element('small',link.detail+' · '+(registry.definitions.get(link.resourceId)?.name??link.resourceId)),
    button(this.openRoute?'Inspect supply route':'Locate origin',()=>this.openRoute?this.openRoute(link):this.focus(link.origin.position),'studio-chip'));
   entries.push(row);
  }
  this.routeList.replaceChildren(...entries);
 }

 pick(x,y){
  if(!this.active||this.layer.value==='activity')return false;
  const item=(this.readout??[]).find(row=>Math.hypot(row.p.x-x,row.p.y-y)<=13);
  if(!item)return false;
  if(this.layer.value==='governance'){this.focus(item.position);return true;}
  if(!this.inspectSupply||!item.town||item.town.ownerId!==this.lastSource?.playerId)return false;
  this.inspectSupply(this.good.value,item.town.id);
  return true;
 }

 hover(x,y){
  if(!this.active||!this.caption)return;
  if(this.layer.value==='governance'){
   const item=(this.readout??[]).find(row=>Math.hypot(row.p.x-x,row.p.y-y)<=13);
   const text=item?item.title+' · '+item.detail:this.caption;
   if(this.legend.textContent!==text)this.legend.textContent=text;
   return;
  }
  const item=(this.readout??[]).find(row=>Math.hypot(row.p.x-x,row.p.y-y)<=13);
  const text=item?item.town.name+' · '+(this.layer.value==='activity'?
   item.value+' recorded exchange'+(item.value===1?'':'s'):amountText(this.good.value,item.value)):this.caption;
  if(this.legend.textContent!==text)this.legend.textContent=text;
 }
}
