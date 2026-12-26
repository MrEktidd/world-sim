import {captureCommandTarget} from '../simulation/worker-command-guard.js';
import {capabilities,categories,graph,order,children,requiredCount,effectText,meets,reachableTechnologies,researchProgress} from '../definitions/technologies.js';
import {researchView,eligible,projectedResearch} from '../simulation/research.js';
import {maxResearchWorkers,researchId,workforceSummary} from '../simulation/economy.js';
import {calendar,daysPerMonth} from '../simulation/clock.js';
import {formatQuantity} from '../simulation/quantity.js';
import {element,button,progress,revealWorkspace} from './ui.js';
import {bindCatalogueReference,catalogueLink,cataloguePreview,illustratedLabel} from './catalogue.js';
import {researchTooltip} from './research-tooltip.js';
import {technologyPhotograph} from './research-media.js';
import {layout,researchEdges,researchFitZoom,visibleResearchItems} from './research-layout.js';
export {layout} from './research-layout.js';
import {researchCardComparison} from './research-comparison.js';
import {durationLabel,researchCrewPlan} from './research-crew.js';
import {addHelpPreview} from './help-tooltip.js';
import {crops} from '../definitions/cultivation.js';
import {registry} from '../resources/registry.js';
import {availableDepartments} from './departments.js';

const all=order.map(id=>graph.get(id));
const iconSheet=new URL('../../assets/icons/research.svg',import.meta.url).href;
const svgNS='http://www.w3.org/2000/svg';
function technologyIcon(d){
 const icon=element('span',d.iconId?null:d.icon,'tech-node-icon');
 icon.setAttribute('aria-hidden','true');
 if(d.iconId){
  const svg=document.createElementNS(svgNS,'svg'),use=document.createElementNS(svgNS,'use');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('focusable','false');
  use.setAttribute('href',iconSheet+'#'+d.iconId);
  svg.append(use);icon.append(svg);
 }
 return icon;
}
const byCategory=new Map([...categories.keys()].map(key=>[key,all.filter(d=>d.category===key)]));
const researchPayoffs=new Map();
function payoff(d){
 if(!researchPayoffs.has(d.id)){
  const unlock=d.unlocks[0],effect=d.effects[0],planned=d.plans?.[0];
  const place=id=>cataloguePreview(id,'place')?.title??id;
  const label=unlock?('Unlocks '+(unlock.type==='capability'?capabilities.get(unlock.id).label:place(unlock.id))):
   effect?('+'+Math.round(effect.bonus*100)+'% '+effect.target.replaceAll('-',' ')):planned?'Planned: '+place(planned):'';
  researchPayoffs.set(d.id,label);
 }
 return researchPayoffs.get(d.id);
}
const searchIndex=new Map();
function searchable(d){
 if(!searchIndex.has(d.id)){
  const unlocks=d.unlocks.map(u=>u.type==='capability'?capabilities.get(u.id)?.label:cataloguePreview(u.id,'place')?.title);
  searchIndex.set(d.id,[d.name,d.description,categories.get(d.category),...unlocks,...d.effects.map(effectText)].join(' ').toLowerCase());
 }
 return searchIndex.get(d.id);
}
const resourceLimitNote=new Set(['food-gathering','fishing','hunting']);
const number=n=>Number(n.toFixed(2));
const cost=n=>n.toLocaleString(undefined,{maximumFractionDigits:2});
const action=(label,fn)=>button(label,fn,'entity-action');
const line=text=>element('p',text,'muted');
const names=['All technologies','Researched','Available now','Reachable future','In progress','Discoverable through experience'];
const date=day=>{
 const c=calendar(day);
 return 'Year '+c.year+' · month '+c.month+' · day '+c.day;
};
function relatives(id,links){
 const found=new Set(links(id));
 for(const key of found)for(const other of links(key))found.add(other);
 return found;
}

export function researchPanel(root,api){
 const intro=element('div',null,'tech-overview'),toolbar=element('div',null,'tech-tools'),search=element('input'),filter=element('select');
 search.type='search';search.placeholder='Find technology';search.setAttribute('aria-label',search.placeholder);
 filter.setAttribute('aria-label','Technology filter');
 names.forEach(name=>filter.add(new Option(name)));
 const viewport=element('div',null,'tech-viewport'),canvas=element('div',null,'tech-canvas');
 const detail=element('div',null,'tech-detail'),workspace=element('div',null,'tech-workspace');
 const main=element('div',null,'tech-main'),heading=element('h2','Research','tech-view-heading');
 const kicker=element('span','Technology atlas','tech-kicker');
 const header=element('div',null,'tech-heading'),titleRow=element('div',null,'tech-branch-heading');
 const count=element('span',null,'tech-knowledge-count');
 titleRow.append(heading,count);header.append(kicker,titleRow);
 const pathBanner=element('p',null,'tech-path-banner');pathBanner.hidden=true;
 viewport.setAttribute('aria-label','Technology diagram');
 detail.setAttribute('aria-label','Selected technology');
 const legend=element('div',null,'tech-legend');
 for(const [label,key] of [['Known / inherited','known'],['Available','available'],['Researching','active'],['Locked','locked'],['Planned content','planned'],['Alternative prerequisite','alternative']]){
  const item=element('span',label);item.dataset.legend=key;legend.append(item);
 }
 viewport.append(canvas);
 let state,selected,zoom=1,list=false,drag,support,pendingCommand=null;
 const draftedCrews=new Map();
 let introKey,treeKey,detailKey,introLive=[],detailLive=[],live,extent,viewKey,manualZoom=false;
 let pathTarget=null,previousSelection=null,pathMembers=new Set(),focusId,ancestors=new Set(),descendants=new Set();
 let rowById=new Map(),links=[],nodeViews=new Map(),edgeViews=new Map(),layer,noMatches,virtual=false;
 let refreshFrame=0;
 const setText=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
 // Rebuild only when the controls or graph change. Live counters and dates
 // update in place, so a game day cannot replace the controls mid-interaction.
 function replace(host,content){
  const active=document.activeElement;
  const key=host.contains(active)?active.dataset.researchFocus:null;
  host.replaceChildren(content);
  if(key){
   const next=[...host.querySelectorAll('[data-research-focus]')].find(node=>node.dataset.researchFocus===key&&!node.disabled);
   (next??host.querySelector('h3[tabindex]')??search).focus({preventScroll:true});
  }
 }
 const setMode=next=>{
  if(list===next)return;
  list=next;viewport.scrollTo(0,0);render();if(!list&&focusId)reveal(focusId);
  revealWorkspace(viewport,{shift:false});
 };
 const modeTree=action('Tree',()=>setMode(false)),modeList=action('List',()=>setMode(true));
 modeTree.setAttribute('aria-label','Show technology tree');modeList.setAttribute('aria-label','Show technology list');
 const zoomLabel=element('span','100%','tech-zoom-label');
 const resize=(next,center=true,point)=>{
  const frame=viewport.getBoundingClientRect(),box=canvas.getBoundingClientRect();
  const x=point?.clientX??(frame.left+viewport.clientLeft+viewport.clientWidth/2);
  const y=point?.clientY??(frame.top+viewport.clientTop+viewport.clientHeight/2);
  const worldX=(x-box.left)/zoom,worldY=(y-box.top)/zoom;
  zoom=Math.max(.55,Math.min(1.8,next));
  canvas.style.zoom=list?1:zoom;
  setText(zoomLabel,Math.round(zoom*100)+'%');
  if(center){
   const resized=canvas.getBoundingClientRect();
   viewport.scrollBy(resized.left+worldX*zoom-x,resized.top+worldY*zoom-y);
  }else viewport.scrollTo(0,0);
  queueScene();
 };
 const zoomOut=action('−',()=>{manualZoom=true;resize(zoom-.15);});
 const zoomIn=action('+',()=>{manualZoom=true;resize(zoom+.15);});
 function fitDiagram(){
  if(!extent||list||!viewport.clientWidth||!viewport.clientHeight)return;
  resize(researchFitZoom(extent,viewport.clientWidth,viewport.clientHeight),false);
 }
 const fit=action('Fit',()=>{manualZoom=false;fitDiagram();if(focusId)reveal(focusId);});
 const jump=action('Locate',()=>{if(focusId)reveal(focusId,true);});
 jump.setAttribute('aria-label','Locate selected technology');
 const pathButton=action('Path',()=>setPath(pathTarget?null:focusId));
 pathButton.setAttribute('aria-label','Show technology path');
 zoomOut.setAttribute('aria-label','Zoom out');zoomIn.setAttribute('aria-label','Zoom in');
 fit.setAttribute('aria-label','Fit technology tree');
 const modes=element('div',null,'tech-toolbar-group tech-mode');
 const magnify=element('div',null,'tech-toolbar-group tech-zoom');
 modes.setAttribute('role','group');modes.setAttribute('aria-label','View');
 magnify.setAttribute('role','group');magnify.setAttribute('aria-label','Diagram zoom');
 modes.append(modeTree,modeList,pathButton);magnify.append(zoomOut,zoomLabel,zoomIn,fit,jump);
 toolbar.append(search,filter,modes,magnify);
 main.append(toolbar,pathBanner,viewport,legend);workspace.append(main,detail);
 const commandStatus=element('p','', 'quality-note research-command-status');
 commandStatus.setAttribute('role','status');commandStatus.hidden=true;
 root.append(header,intro,commandStatus,workspace);
 function syncCommandPending(){
  const pending=Boolean(pendingCommand);
  detail.setAttribute('aria-busy',String(pending));
  commandStatus.hidden=!pending;
  setText(commandStatus,pending?'Research command awaiting confirmation…':'');
  for(const control of detail.querySelectorAll('[data-research-command]')){
   if(pending){
    if(control.dataset.pendingDisabled===undefined)control.dataset.pendingDisabled=String(control.disabled);
    control.disabled=true;
   }else if(control.dataset.pendingDisabled!==undefined){
    control.disabled=control.dataset.pendingDisabled==='true';
    delete control.dataset.pendingDisabled;
   }
  }
 }
 async function performResearch(input,displayed){
  if(pendingCommand)return false;
  const token={},focus=document.activeElement?.dataset?.researchFocus;
  const expectedTarget=captureCommandTarget(displayed,input);
  pendingCommand=token;syncCommandPending();
  try{return await api.economic(input,{expectedTarget});}
  finally{
   if(pendingCommand===token){
    pendingCommand=null;syncCommandPending();render();
    if(!root.hidden&&focus&&document.activeElement===document.body){
     [...detail.querySelectorAll('[data-research-focus]')].find(node=>node.dataset.researchFocus===focus&&!node.disabled)?.focus({preventScroll:true});
    }
   }
  }
 }
 const app=root.closest('#atlas-app');
 app?.addEventListener('contextmenu',event=>{
  if(!app.classList.contains('research-workspace'))return;
  event.preventDefault();
  event.stopPropagation();
 },true);
 let suppressClick=false;
 viewport.addEventListener('pointerdown',event=>{
  if(list||!event.isPrimary||event.button!==0)return;
  suppressClick=false;
  drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop,started:false};
 });
 viewport.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId)return;
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
  if(!drag.started){
   if(Math.hypot(dx,dy)<5)return;
   drag.started=true;
   suppressClick=true;
   viewport.setPointerCapture(event.pointerId);
   viewport.classList.add('tech-panning');
  }
  viewport.scrollTo(drag.left-dx,drag.top-dy);
 });
 const endDrag=event=>{
  if(drag?.id!==event.pointerId)return;
  drag=null;
  viewport.classList.remove('tech-panning');
 };
 for(const name of ['pointerup','pointercancel','pointerleave'])
  viewport.addEventListener(name,endDrag);
 viewport.addEventListener('lostpointercapture',event=>{if(event.target===viewport)endDrag(event);});
 viewport.addEventListener('click',event=>{
  if(!suppressClick||!event.detail)return;
  suppressClick=false;
  event.preventDefault();
  event.stopPropagation();
 },true);
 viewport.addEventListener('wheel',event=>{
  if(list||!event.deltaY||event.ctrlKey)return;
  event.preventDefault();
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?viewport.clientHeight:1);
  manualZoom=true;
  resize(zoom*Math.exp(-Math.max(-150,Math.min(150,delta))*.0025),true,event);
 },{passive:false});
 viewport.addEventListener('scroll',queueScene,{passive:true});
 new ResizeObserver(()=>{
  if(!manualZoom&&!list&&extent&&viewport.clientWidth&&viewport.clientHeight){
   const next=researchFitZoom(extent,viewport.clientWidth,viewport.clientHeight);
   if(Math.abs(next-zoom)>.01)resize(next);
  }
  queueScene();
 }).observe(viewport);
 search.oninput=filter.onchange=()=>{selected=null;render();if(focusId)reveal(focusId);};
 new MutationObserver(records=>{
  if(pathTarget&&records.some(r=>r.attributeName==='data-category'&&r.oldValue!==root.dataset.category)){
   pathTarget=null;pathMembers.clear();
  }
  render();
 }).observe(root,{attributes:true,attributeOldValue:true,attributeFilter:['hidden','data-category']});
 function setPath(id){
  if(id===pathTarget)return;
  if(id&&!pathTarget)previousSelection=selected;
  pathTarget=id;
  selected=id??previousSelection;
  pathMembers=id?new Set([id,...relatives(id,key=>graph.get(key).prerequisites),...children.get(id)]):new Set();
  render();
  if(id)reveal(id);
  revealWorkspace(viewport,{shift:false});
 }
 function select(id,event){
  const d=graph.get(id);
  if(!d)return;
  selected=id;
  if(!pathTarget&&(!rowById.has(id)||root.dataset.category&&root.dataset.category!==d.category)){
   search.value='';filter.selectedIndex=0;
  }
  if(!pathTarget&&root.dataset.category&&root.dataset.category!==d.category)api.openPage('research-'+d.category);
  render();
  if(!event||!canvas.contains(event.currentTarget))reveal(id);
  if(event?.detail===0)detail.querySelector('h3[tabindex]')?.focus({preventScroll:true});
 }
 // The scrollable graph retains its true dimensions. Only its nearby cards and
 // edges are mounted, and the connector SVG itself never exceeds the view slice.
 function bounds(){
  const frame=viewport.getBoundingClientRect(),box=canvas.getBoundingClientRect();
  const left=Math.max(0,(frame.left+viewport.clientLeft-box.left)/zoom);
  const top=Math.max(0,(frame.top+viewport.clientTop-box.top)/zoom);
  return {left,top,right:Math.min(extent.width,left+viewport.clientWidth/zoom),
   bottom:Math.min(extent.height,top+viewport.clientHeight/zoom)};
 }
 function queueScene(){
  if(refreshFrame)return;
  refreshFrame=requestAnimationFrame(()=>{refreshFrame=0;paintScene();});
 }
 function reveal(id,center=false){
  const point=extent?.points.get(id);
  if(!point)return;
  if(list){
   nodeViews.get(id)?.node.scrollIntoView({block:'nearest'});
   return;
  }
  const b=bounds();
  if(center||point.x<b.left||point.x+extent.nodeWidth>b.right)
   viewport.scrollLeft=Math.max(0,(point.x+extent.nodeWidth/2)*zoom-viewport.clientWidth/2);
  if(center||point.y<b.top||point.y+extent.nodeHeight>b.bottom)
   viewport.scrollTop=Math.max(0,(point.y+extent.nodeHeight/2)*zoom-viewport.clientHeight/2);
  paintScene();
 }
 function updateNodes(){
  for(const {id,node,badge,bar,d,phase,meta,outcome} of nodeViews.values()){
   const pressed=id===focusId,related=ancestors.has(id)||descendants.has(id);
   const path=pressed?'selected':related?'related':focusId?'muted':'';
   if(node.getAttribute('aria-pressed')!==String(pressed))node.setAttribute('aria-pressed',String(pressed));
   if(node.dataset.path!==path)node.dataset.path=path;
   const points=live.points[id]??{};
   const ratio=Math.min(1,Math.max(d.rp?(points.rp??0)/d.rp:0,d.xp?(points.xp??0)/d.xp:0));
   const percent=Math.floor(ratio*100);
   setText(badge,phase+(percent&&!live.known.has(id)?' · '+percent+'%':''));
   const comparison=researchCardComparison(d,phase,live,state);
   setText(meta,comparison.cost);meta.hidden=!comparison.cost;
   setText(outcome,comparison.blocker||payoff(d));outcome.hidden=!outcome.textContent;
   node.dataset.blocked=String(phase==='Locked');
   if(bar.dataset.percent!==String(percent)){
    bar.dataset.percent=String(percent);bar.style.width=percent+'%';
   }
   bar.hidden=!percent||live.known.has(id);
  }
  for(const {path,parent,child} of edgeViews.values()){
   const highlight=String((child===focusId||ancestors.has(child))&&ancestors.has(parent)||
    (parent===focusId||descendants.has(parent))&&descendants.has(child));
   if(path.dataset.highlight!==highlight)path.dataset.highlight=highlight;
  }
 }
 function paintScene(retainId){
  if(root.hidden||!extent||!live||!viewport.clientWidth)return;
  const b=list?null:bounds();
  const windowed=!list&&virtual?visibleResearchItems(extent,links,b):null;
  const ids=windowed?new Set([...windowed.ids].filter(id=>rowById.has(id))):new Set(rowById.keys());
  // Never unmount the keyboard's active card just because the pointer panned.
  const active=document.activeElement?.closest('.tech-canvas button[data-tech]');
  if(active&&canvas.contains(active)&&rowById.has(active.dataset.tech))ids.add(active.dataset.tech);
  if(retainId&&rowById.has(retainId))ids.add(retainId);
  if(layer&&!list){
   const left=Math.max(0,b.left-150),top=Math.max(0,b.top-150);
   const w=Math.max(1,Math.min(extent.width,b.right+150)-left),h=Math.max(1,Math.min(extent.height,b.bottom+150)-top);
   layer.setAttribute('viewBox',left+' '+top+' '+w+' '+h);
   layer.setAttribute('width',w);layer.setAttribute('height',h);
   layer.style.left=left+'px';layer.style.top=top+'px';
   const visible=windowed?.edges??links;
   const edgeKeys=new Set(visible.map(e=>e.parent+':'+e.child));
   for(const [id,item] of edgeViews)if(!edgeKeys.has(id)){item.path.remove();edgeViews.delete(id);}
   for(const edge of visible){
    const key=edge.parent+':'+edge.child;
    if(edgeViews.has(key))continue;
    const path=document.createElementNS(svgNS,'path');
    path.setAttribute('d',edge.path);path.setAttribute('class','tech-edge');
    path.dataset.conditional=String(requiredCount(graph.get(edge.child))<graph.get(edge.child).prerequisites.length);
    layer.append(path);edgeViews.set(key,{...edge,path});
   }
  }
  for(const [id,view] of nodeViews)if(!ids.has(id)){view.node.remove();nodeViews.delete(id);}
  for(const id of ids){
   if(nodeViews.has(id))continue;
   const {d,phase}=rowById.get(id),{x,y}=extent.points.get(id);
   const node=action(null,event=>select(id,event));
   node.dataset.tech=id;node.dataset.status=phase;node.dataset.researchFocus='node:'+id;
   const title=element('span',null,'tech-node-name'),copy=element('span',null,'tech-node-copy');
   const badge=element('small',phase),meta=element('span',null,'tech-node-cost');
   const outcome=element('span',null,'tech-node-payoff'),statusRow=element('span',null,'tech-node-status-row');
   statusRow.append(badge,meta);
   copy.append(element('span',d.name,'tech-node-title'),statusRow,outcome);
   title.append(technologyIcon(d),copy);
   const bar=element('span',null,'tech-node-progress');bar.setAttribute('aria-hidden','true');
   node.append(title,bar);
   if(!list){node.style.left=x+'px';node.style.top=y+'px';}
   addHelpPreview(node,researchTooltip(d,()=>live,()=>state));
   canvas.append(node);nodeViews.set(id,{id,node,badge,bar,d,phase,meta,outcome});
  }
  if(noMatches)noMatches.hidden=Boolean(rowById.size);
  updateNodes();
 }
 function render(){
  if(root.hidden||!state?.playerId)return;
  const {nation,project,rewards,progress:points,rates}=researchView(state);
  if(!nation)return;
  const category=root.dataset.category,known=new Set(nation.knowledge);
  const branch=byCategory.get(category)??all;
  const progressSummary=researchProgress(nation.knowledge).get(category||'');
  const title=categories.get(category)??'Research overview';
  setText(heading,title);
  setText(count,progressSummary.total?progressSummary.known+' / '+progressSummary.total+' known':'Planned content only');
  pathButton.setAttribute('aria-pressed',String(Boolean(pathTarget)));
  pathButton.textContent=pathTarget?'Exit path':'Path';
  pathBanner.hidden=!pathTarget;
  if(pathTarget)setText(pathBanner,'Path to '+graph.get(pathTarget).name+' · includes prerequisites and direct successors');
  search.disabled=filter.disabled=Boolean(pathTarget);
  const reachable=filter.selectedIndex===3?reachableTechnologies(known):null;
  const holderId=researchId(nation.id),workers=state.assignments[holderId]?.workers??0;
  const towns=state.settlements.filter(t=>t.ownerId===nation.id);
  const town=towns.find(t=>t.id===project?.settlementId);
  const status=d=>d.planned?'Planned':known.has(d.id)?d.inherited?'Inherited':'Researched':
   project?.id===d.id?project.paused?'Paused':'Researching':eligible(state,nation,d,known)?'Available':'Locked';
  const reference=id=>{
   const node=action((known.has(id)?'✓ ':'')+graph.get(id).name,event=>select(id,event));
   node.dataset.researchFocus='reference:'+id;
   return node;
  };
  live={points,rates,project,known,workers,town,towns,nation};
  const statusCaption=({town,workers,project})=>{
   const phase=project.paused?'Paused':workers?'Researching':'No researchers assigned';
   return (town?.name?town.name+' · ':'')+(project.paused?phase:workers?workers+' '+(workers===1?'researcher':'researchers')+' · '+phase:phase);
  };
  const meter=(node,d,path,updates)=>{
   const text=line();
   const bar=progress(d.name+' '+path.toUpperCase()),total=d[path];
   bar.max=total;node.append(text,bar);
   updates.push(({points,rates,project,known,nation})=>{
    const value=points[d.id]?.[path]??0,rate=rates[d.id]?.[path]??0;
    const speed=path==='xp'?rate:project?.id===d.id?projectedResearch(state,nation):0;
    bar.value=value;
    const duration=speed?Math.ceil(Math.max(0,total-value)/speed):0;
    text.textContent=cost(value)+' / '+cost(total)+' '+path.toUpperCase()+
     (rate?' · +'+number(rate)+' last day':'')+
     (path==='rp'&&speed?' · '+number(speed)+' RP/day':'')+
     (!known.has(d.id)&&duration?' · ~'+duration+' days ('+date(state.day+duration)+')':'');
   });
  };
  const near=category?[]:all.filter(d=>d.xp&&!known.has(d.id)&&points[d.id]?.xp)
   .sort((a,b)=>points[b.id].xp/b.xp-points[a.id].xp/a.xp).slice(0,3);
  const recent=[];
  if(!category)for(let i=state.events.length-1;i>=0&&recent.length<3;i--){
   const e=state.events[i];
   if(e.nationId===nation.id&&graph.has(e.technology))recent.push(e);
  }
  const overview=JSON.stringify([category??'',project,town?.name,nation.knowledge,near.map(d=>d.id),recent.map(e=>e.technology)]);
  if(overview!==introKey){
   introKey=overview;introLive=[];
   const content=document.createDocumentFragment();
   const activityWasOpen=intro.querySelector('details')?.open??false;
   if(project){
    const current=element('section',null,'tech-current'),info=element('div'),stats=element('div');
    const caption=element('span',null,'muted'),remaining=element('span');
    const projectBar=progress('Current research progress');
    projectBar.classList.add('tech-current-progress');
    info.append(element('span','Current project','tech-kicker'),reference(project.id));
    stats.append(caption,remaining);
    current.append(info,stats,projectBar);
    introLive.push(view=>{
     caption.textContent=statusCaption(view);
     const d=graph.get(view.project.id),value=view.points[d.id]?.rp??0;
     remaining.textContent=Math.floor(100*value/d.rp)+'% RP';
     projectBar.max=d.rp;projectBar.value=value;
    });
    content.append(current);
   }
   if(!category){
    if(near.length||recent.length){
     const activity=element('details',null,'tech-activity');
     activity.open=activityWasOpen;
     activity.append(element('summary','Discovery activity'));
     if(near.length){
      activity.append(line('Approaching discovery'));
      for(const d of near){
       const percent=element('span');
       activity.append(reference(d.id),percent);
       introLive.push(({points})=>percent.textContent=' '+Math.floor(100*points[d.id].xp/d.xp)+'% ');
      }
     }
     if(recent.length)activity.append(line('Recent discoveries'),...recent.map(e=>reference(e.technology)));
     content.append(activity);
    }
   }
   replace(intro,content);
  }
  for(const update of introLive)update(live);
  const query=search.value.trim().toLowerCase();
  const scope=pathTarget?all.filter(d=>pathMembers.has(d.id)):branch;
  const rows=pathTarget?scope:scope.filter(d=>(!query||searchable(d).includes(query))&&
   [true,known.has(d.id),status(d)==='Available',reachable?.has(d.id)&&status(d)==='Locked',
    !known.has(d.id)&&(project?.id===d.id||points[d.id]?.rp||points[d.id]?.xp),!!d.xp][filter.selectedIndex]);
  const focus=rows.find(d=>d.id===selected)?.id??rows.find(d=>d.id===project?.id)?.id??
   rows.find(d=>status(d)==='Available')?.id??rows[0]?.id??null;
  pathButton.disabled=!focus&&!pathTarget;
  jump.disabled=!focus;
  if(focus!==focusId){
   focusId=focus;
   ancestors=focus?relatives(focus,id=>graph.get(id).prerequisites):new Set();
   descendants=new Set(focus?children.get(focus):[]);
  }
  const rowStatuses=rows.map(d=>[d,status(d)]);
  const location=pathTarget?'path:'+pathTarget:'branch:'+category;
  const changedLocation=viewKey!==location;
  const shape=JSON.stringify([location,list,rowStatuses.map(([d,phase])=>[d.id,phase])]);
  if(changedLocation){viewKey=location;manualZoom=false;}
  if(shape!==treeKey){
   treeKey=shape;
   extent=layout(scope);
   rowById=new Map(rowStatuses.map(([d,phase])=>[d.id,{d,phase}]));
   links=researchEdges(rows,extent);
   virtual=scope.length>85;
   modeTree.setAttribute('aria-pressed',String(!list));modeList.setAttribute('aria-pressed',String(list));
   magnify.hidden=list;
   viewport.classList.toggle('tech-list-view',list);
   canvas.classList.toggle('tech-list',list);
   canvas.style.zoom=list?1:zoom;
   canvas.style.width=list?'auto':extent.width+'px';
   canvas.style.height=list?'auto':extent.height+'px';
   canvas.style.setProperty('--tech-node-width',extent.nodeWidth+'px');
   canvas.style.setProperty('--tech-node-height',extent.nodeHeight+'px');
   const active=canvas.contains(document.activeElement)?document.activeElement.dataset.tech:null;
   const fragment=document.createDocumentFragment();
   layer=null;
   if(!list){
    layer=document.createElementNS(svgNS,'svg');
    layer.setAttribute('aria-hidden','true');layer.setAttribute('class','tech-connections');
    fragment.append(layer);
   }
   noMatches=element('p','No matching technologies.','muted');fragment.append(noMatches);
   nodeViews.clear();edgeViews.clear();canvas.replaceChildren(fragment);
   if(changedLocation&&!list)fitDiagram();
   // A state change can replace a card (e.g. research finishing) while it has focus.
   paintScene(active);
   if(active)(nodeViews.get(active)?.node??search).focus({preventScroll:true});
  }else updateNodes();
  const cards=focus?[graph.get(focus)]:[];
  const inspectorShape=JSON.stringify([cards.map(d=>[d.id,status(d)]),project,towns.map(t=>[t.id,t.name]),rewards,nation.knowledge]);
  if(inspectorShape!==detailKey){
   detailKey=inspectorShape;detailLive=[];
   const content=document.createDocumentFragment();
   content.append(...cards.map(inspector));
   if(!cards.length)content.append(line('Select a technology for requirements and progress.'));
   const reset=detail.dataset.inspectedTech!==focus;
   detail.dataset.inspectedTech=focus??'';
   replace(detail,content);
   if(reset)detail.scrollTop=0;
  }
  for(const update of detailLive)update(live);
  syncCommandPending();
  function relation(id,category){
   const target=graph.get(id),node=reference(id);
   if(target.category!==category){
    node.setAttribute('aria-label',node.textContent);
    node.setAttribute('aria-description','Research category: '+categories.get(target.category));
    node.append(element('small',categories.get(target.category),'tech-reference-category'));
   }
   return node;
  }
  function inspector(d){
   const card=element('section',null,'cultivation-unlock'), actions=element('div',null,'tech-actions');
   const active=project?.id===d.id,done=known.has(d.id);
   const heading=element('h3',d.name);
   heading.tabIndex=-1;
   heading.dataset.researchFocus='heading:'+d.id;
   const phase=status(d),badge=element('span',phase,'tech-status');
   badge.dataset.status=phase;
   const headingRow=element('div',null,'tech-dossier-heading'),headingCopy=element('div');
   headingCopy.append(element('span',categories.get(d.category),'tech-kicker'),heading);
   headingRow.append(technologyIcon(d),headingCopy);
   card.append(headingRow,badge,line(d.description));
   const photograph=technologyPhotograph(d.imageTexture);
   if(photograph)card.append(photograph);
   const link=catalogueLink(d.id,'World Catalogue','knowledge');
   link.dataset.researchFocus='catalogue:'+d.id;
   const places=d.unlocks.filter(u=>u.type==='place');
   const grants=new Set(d.unlocks.filter(u=>u.type==='capability').map(u=>u.id));
   const benefits=element('div',null,'tech-rewards');
   function rewardRow(label,hint,id,type){
    const row=element(id?'button':'div',null,'tech-reward-row');
    if(id){row.type='button';bindCatalogueReference(row,id,type);}
    const labelNode=id?illustratedLabel(id,label):element('strong',label);
    row.append(labelNode,element('small',hint));
    benefits.append(row);
   }
   for(const {id} of places)rewardRow(cataloguePreview(id,'place')?.title??id,'Unlocks placement',id,'place');
   for(const id of grants){
    const capability=capabilities.get(id);
    rewardRow('Unlocks '+capability.label,capability.description);
   }
   for(const [id,amount] of Object.entries(d.starterGoods??{})){
    const name=[...crops.values()].find(c=>c.seedGood===id)?.name??registry.definitions.get(id)?.name??id;
    const label='Starter '+name.toLowerCase()+' · '+formatQuantity(id,amount);
    rewardRow(label,done&&!rewards.includes(d.id)?'Already claimed':rewards.includes(d.id)?'Ready to collect':'One-time claim after research',id,'good');
   }
   for(const e of d.effects){
    rewardRow(effectText(e),e.type==='productivity'&&resourceLimitNote.has(e.target)?
     'Harvests faster when resources are available. Regrowth and hauling still limit deliveries.':'Improves output when this technology is known.');
   }
   if(benefits.childElementCount){
    benefits.prepend(element('h4','What it unlocks'));
    card.append(benefits);
   }
   if(d.prerequisites.length){
    const requirements=element('div',null,'tech-requirements');
    const needed=requiredCount(d),met=d.prerequisites.filter(id=>known.has(id)).length;
    requirements.append(element('h4','Prerequisites · '+Math.min(met,needed)+' / '+needed+' met'));
    if(needed<d.prerequisites.length)requirements.append(line('Any '+needed+' of these '+d.prerequisites.length+' count.'));
    const refs=element('div',null,'tech-cross-links');
    for(const id of d.prerequisites)refs.append(relation(id,d.category));
    requirements.append(refs);card.append(requirements);
   }
   for(const [id,amount] of Object.entries(d.materials??{}))card.append(line('Capital stock · '+amount+' '+id));
   for(const id of d.infrastructure??[])card.append(line('Requires established'),catalogueLink(id,null,'place'));
   if(d.rp||d.xp){
    const label=element('h4',d.rp&&d.xp?'Research or practical discovery':d.rp?'Deliberate research':'Practical discovery','tech-research-label');
    const help=element('button','?','help-tip-trigger');
    help.type='button';
    help.setAttribute('aria-label','Help: Research points and practical experience');
    addHelpPreview(help,{title:'Research points and practical experience',inspect:true,text:
     'Research points (RP) come from assigned researchers. Experience points (XP) come from the listed practical work. If a technology shows both paths, finishing either one unlocks it.'});
    label.append(help);card.append(label);
   }
   if(d.rp)meter(card,d,'rp',detailLive);
   if(d.xp){
    meter(card,d,'xp',detailLive);
    const evidenceText=d.sources.map(s=>{
     const [type,id]=s.event.split(':');
     const source=id.replaceAll('-',' ');
     return type==='hours'?'productive work at '+source:source+' ('+type+')';
    });
    card.append(line('Practice: '+evidenceText.join(', ')+'. Extra work each day earns less XP per hour.'));
    if(!done&&!meets(d,known)){
     const missing=d.prerequisites.filter(id=>!known.has(id)).map(id=>graph.get(id).name);
     const needed=requiredCount(d)-d.prerequisites.length+missing.length;
     card.append(line('Practice does not count yet. Learn '+(missing.length>needed?needed+' of: ':'')+missing.join(', ')+'.'));
    }else if(!done&&!eligible(state,nation,d,known)){
     card.append(line('Practice does not count until the material and infrastructure requirements are met.'));
    }
   }
   // Detail cards may stay mounted while sampled updates change staffing.
   // Keep the state/view that actually painted the current control.
   let displayed=state,displayedView=live;
   detailLive.push(view=>{displayed=state;displayedView=view;});
   const send=input=>performResearch(input,displayed);
   const control=(key,label,fn)=>{
    const node=action(label,fn);
    node.dataset.researchFocus=d.id+':'+key;
    if(['start','carry','pause','cancel','claim','switch-empty','staff-1','staff1'].includes(key))node.dataset.researchCommand='';
    if(['start','carry','pause','claim','build'].includes(key))node.classList.add('tech-primary');
    return node;
   };
   if(active){
    if(!project.paused){
     const caption=line();
     actions.append(caption);
     detailLive.push(view=>caption.textContent=statusCaption(view)+' · '+workforceSummary(state,view.town).unassigned+' free');
     for(const delta of [-1,1]){
      const staff=control('staff'+delta,delta===1?'Add researcher':'Release researcher',()=>{
       const current=displayed.assignments[holderId]?.workers??0;
       send({type:'assign-workers',holderId,workers:current+delta});
      });
      detailLive.push(({town,workers})=>staff.disabled=delta===1?workers>=maxResearchWorkers||!workforceSummary(state,town).unassigned:!workers);
      actions.append(staff);
     }
    }else{
     const resume=line();
     actions.append(resume);
     detailLive.push(({town,project})=>{
      const requested=project.resumeWorkers??1,available=Math.min(requested,workforceSummary(state,town).unassigned);
      resume.textContent=requested===0?'Resume without assigning staff.':
       'Resume will restore '+available+' of '+requested+' previous '+(requested===1?'researcher':'researchers')+' as staffing allows.';
     });
    }
    actions.append(control('pause',project.paused?'Resume research':'Pause research',()=>send({type:'pause-research',paused:!project.paused})),
     control('cancel','Cancel research',()=>send({type:'cancel-research'})));
   }else if(d.rp&&status(d)==='Available'){
    const estimate=element('section',null,'tech-crew-plan');
    estimate.append(element('h4','Plan the crew'));
    const selectTown=element('select');
    selectTown.setAttribute('aria-label','Supporting settlement for '+d.name);
    selectTown.dataset.researchFocus=d.id+':settlement';
    towns.forEach(t=>selectTown.add(new Option(t.name,t.id)));
    if(towns.some(t=>t.id===support))selectTown.value=support;
    const townLabel=element('label','Supporting settlement','tech-crew-town');
    townLabel.append(selectTown);
    const crew=element('input'),crewLabel=element('label','Researchers');
    crew.type='number';crew.min='1';crew.max=String(maxResearchWorkers);crew.step='1';
    crew.value=String(draftedCrews.get(d.id)??(project?.paused?project.resumeWorkers||1:workers||1));
    crew.setAttribute('aria-label','Researchers for '+d.name);
    crew.dataset.researchFocus=d.id+':crew';
    crew.id='tech-crew-size';
    crewLabel.htmlFor=crew.id;
    const stepper=element('div',null,'tech-crew-stepper');
    const step=(delta,label)=>control('crew-step:'+delta,label,()=>{
     crew.value=String(Math.max(1,Math.min(maxResearchWorkers,(crew.valueAsNumber||1)+delta)));
     crew.oninput();
    });
    const minus=step(-1,'−'),plus=step(1,'+');
    minus.setAttribute('aria-label','Choose fewer researchers');plus.setAttribute('aria-label','Choose more researchers');
    stepper.append(minus,crew,plus);
    const fields=element('div',null,'tech-crew-fields'),crewField=element('div');
    crewField.append(crewLabel,stepper);fields.append(townLabel,crewField);
    const timing=element('div',null,'tech-crew-timing'),eta=element('strong'),dateLine=element('span');
    timing.append(element('span','Projected completion','tech-kicker'),eta,dateLine);
    const note=line(),explain=line('Knowledge is shared by the nation. This settlement supplies the workers.');
    const submit=(count,carryCrew)=>send({type:'start-research',id:d.id,settlementId:selectTown.value,workers:count,carryCrew});
    const start=control('start','Research '+d.name,()=>{
     const plan=researchCrewPlan(displayed,displayedView,d,displayedView.towns.find(t=>t.id===selectTown.value),crew.valueAsNumber);
     if(plan?.canStart)submit(crew.valueAsNumber,plan.reusable>0);
    });
    const workforce=control('workforce','Review settlement workforce',()=>{
     const town=live.towns.find(t=>t.id===selectTown.value);
     if(town)api.openResearchWorkforce(town);
    });
    workforce.hidden=true;
    estimate.append(fields,timing,note,explain);
    const updatePlan=view=>{
     const target=view.towns.find(t=>t.id===selectTown.value),count=crew.valueAsNumber;
     const plan=researchCrewPlan(state,view,d,target,count);
     start.disabled=!plan?.canStart;
     minus.disabled=count<=1;plus.disabled=count>=maxResearchWorkers;
     if(view.project&&plan?.valid)setText(start,'Switch with '+count+' '+(count===1?'researcher':'researchers'));
     else setText(start,'Research '+d.name);
     if(!plan?.valid){
      setText(eta,'Choose 1–'+maxResearchWorkers+' researchers');
      setText(dateLine,'');setText(note,'');workforce.hidden=true;
      return;
     }
     setText(eta,'~'+cost(plan.days)+' days'+(plan.days>=daysPerMonth?' · '+durationLabel(plan.days):''));
     setText(dateLine,date(state.day+plan.days)+' at '+cost(plan.rate)+' RP/day, assuming full workdays');
     const reusable=plan.reusable?' + '+plan.reusable+' current research crew':'';
     const free=plan.free+' free at '+target.name+reusable;
     setText(note,plan.canStart?free+' → '+plan.after+' free after '+(view.project?'switching.':'assigning this crew.'):
      free+'. Free up '+plan.needed+' more '+(plan.needed===1?'worker.':'workers.'));
     note.classList.toggle('tech-crew-shortage',!plan.canStart);
     workforce.hidden=plan.canStart;
    };
    selectTown.onchange=()=>{support=selectTown.value;updatePlan(live);};
    crew.oninput=()=>{
     if(Number.isInteger(crew.valueAsNumber)&&crew.valueAsNumber>=1&&crew.valueAsNumber<=maxResearchWorkers)
      draftedCrews.set(d.id,crew.valueAsNumber);
     updatePlan(live);
    };
    detailLive.push(updatePlan);
    if(benefits.parentElement===card)benefits.after(estimate);
    else if(photograph)photograph.after(estimate);
    else card.insertBefore(estimate,badge.nextElementSibling?.nextElementSibling??null);
    actions.append(start,workforce);
    if(project)actions.append(control('switch-empty','Switch unstaffed',()=>submit(0,false)));
   }
   if(phase==='Locked'){
    const reason=researchCardComparison(d,phase,live,state).blocker;
    if(reason)actions.append(line(reason));
   }
   if(rewards.includes(d.id)){
    const key=Object.keys(d.starterGoods)[0],name=[...crops.values()].find(c=>c.seedGood===key)?.name??registry.definitions.get(key).name;
    actions.append(control('claim','Collect starter '+name.toLowerCase(),()=>send({type:'claim-research-supplies',id:d.id})));
   }else if(done&&places.length)actions.append(control('build','Open construction catalogue',()=>api.openPage('development')));
   if(done&&grants.size){
    for(const department of availableDepartments({founded:true,nation}))for(const page of department.pages){
     if(page.requires?.some(id=>grants.has(id)))actions.append(control(page.id,'Open '+page.label,()=>api.openPage(page.id)));
    }
   }
   const body=element('div',null,'tech-detail-body');
   body.append(...card.children);
   const related=element('details',null,'tech-related');
   related.append(element('summary','Catalogue & related technologies'),link);
   if(d.recipes?.length)related.append(element('h4','Operating knowledge for'),...d.recipes.map(id=>catalogueLink(id,null,'place')));
   const successors=children.get(d.id);
   if(successors.length){
    const next=element('div',null,'tech-cross-links');
    next.append(...successors.map(id=>relation(id,d.category)));
    // Cross-category successors are useful even with the local branch selected.
    body.append(element('h4','Leads to'),next);
   }
   body.append(related);card.append(body);
   if(actions.childElementCount)card.append(actions);
   return card;
  }
 }
 return {
  update(next){state=next;render();},
  open(id){
   const d=graph.get(id);
   if(!d||!api.openPage('research-'+d.category))return false;
   pathTarget=null;pathMembers.clear();
   search.value='';filter.selectedIndex=0;
   select(id);
   detail.querySelector('h3[tabindex]')?.focus({preventScroll:true});
   return true;
  }
 };
}
