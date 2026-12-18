import {capabilities,categories,graph,order,children,requiredCount,effectText,meets,reachableTechnologies} from '../definitions/technologies.js';
import {researchView,eligible,projectedResearch,projectedResearchForCrew} from '../simulation/research.js';
import {researchId,workforceSummary} from '../simulation/economy.js';
import {calendar} from '../simulation/clock.js';
import {element,button,progress} from './ui.js';
import {catalogueLink,cataloguePreview} from './catalogue.js';
import {researchTooltip} from './research-tooltip.js';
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
const nodeWidth=190,nodeHeight=72,stepX=240,stepY=94,inset=18;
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

// Keep each layer in registry order, with cross-category edges in the inspector.
export function layout(rows){
 const points=new Map(),counts=[];
 let height=1;
 for(const d of rows){
  const depth=d.prerequisites.reduce((max,id)=>Math.max(max,(points.get(id)?.depth??-1)+1),0);
  counts[depth]=(counts[depth]??0)+1;
  height=Math.max(height,counts[depth]);
  points.set(d.id,{depth,x:inset+depth*stepX,y:inset+(counts[depth]-1)*stepY});
 }
 // Center shorter layers against the tallest one (e.g. one prerequisite
 // feeding three branches), without overlaps or altering topological order.
 for(const point of points.values())point.y+=(height-counts[point.depth])*stepY/2;
 return {points,width:Math.max(0,counts.length-1)*stepX+nodeWidth+2*inset,height:(height-1)*stepY+nodeHeight+2*inset};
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
 const header=element('div',null,'tech-heading');header.append(kicker,heading);
 viewport.setAttribute('aria-label','Technology diagram');
 detail.setAttribute('aria-label','Selected technology');
 const legend=element('div',null,'tech-legend');
 for(const [label,key] of [['Known','known'],['Available','available'],['Locked','locked'],['Planned','planned']]){
  const item=element('span',label);item.dataset.legend=key;legend.append(item);
 }
 viewport.append(canvas);
 let state,selected,zoom=1,list=false,drag,support;
 let introKey,treeKey,detailKey,introLive=[],detailLive=[],live,extent,nodeViews=[],edgeViews=[],selectionKey;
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
  list=next;viewport.scrollTo(0,0);render();
 };
 const modeTree=action('Tree',()=>setMode(false)),modeList=action('List',()=>setMode(true));
 modeTree.setAttribute('aria-label','Show technology tree');modeList.setAttribute('aria-label','Show technology list');
 const zoomLabel=element('span','100%','tech-zoom-label');
 const resize=(next,center=true)=>{
  const x=(viewport.scrollLeft+(center?viewport.clientWidth/2:0))/zoom;
  const y=(viewport.scrollTop+(center?viewport.clientHeight/2:0))/zoom;
  zoom=Math.max(.45,Math.min(1.7,next));
  canvas.style.zoom=zoom;
  zoomLabel.textContent=Math.round(zoom*100)+'%';
  if(center)viewport.scrollTo(x*zoom-viewport.clientWidth/2,y*zoom-viewport.clientHeight/2);
  else viewport.scrollTo(0,0);
 };
 const zoomOut=action('−',()=>resize(zoom-.15)),zoomIn=action('+',()=>resize(zoom+.15));
 const fit=action('Fit',()=>{if(extent)resize(Math.min(1,viewport.clientWidth/extent.width,viewport.clientHeight/extent.height),false);});
 zoomOut.setAttribute('aria-label','Zoom out');zoomIn.setAttribute('aria-label','Zoom in');
 fit.setAttribute('aria-label','Fit technology tree');
 const modes=element('div',null,'tech-toolbar-group tech-mode');
 const magnify=element('div',null,'tech-toolbar-group tech-zoom');
 modes.setAttribute('role','group');modes.setAttribute('aria-label','View');
 magnify.setAttribute('role','group');magnify.setAttribute('aria-label','Diagram zoom');
 modes.append(modeTree,modeList);magnify.append(zoomOut,zoomLabel,zoomIn,fit);
 toolbar.append(search,filter,modes,magnify);
 main.append(toolbar,viewport,legend);workspace.append(main,detail);
 root.append(header,intro,workspace);
 viewport.onpointerdown=e=>{
  if(list||e.pointerType==='touch'||e.button!==0||e.target.closest('button'))return;
  drag=[e.clientX+viewport.scrollLeft,e.clientY+viewport.scrollTop];
  viewport.setPointerCapture(e.pointerId);
 };
 viewport.onpointermove=e=>{
  if(drag)viewport.scrollTo(drag[0]-e.clientX,drag[1]-e.clientY);
 };
 viewport.onlostpointercapture=()=>drag=null;
 search.oninput=filter.onchange=()=>{selected=null;render();};
 new MutationObserver(()=>render()).observe(root,{attributes:true,attributeFilter:['hidden','data-category']});
 function select(id,event){
  selected=id;
  const d=graph.get(id);
  if(!canvas.querySelector('[data-tech="'+id+'"]')){
   search.value='';filter.selectedIndex=0;
  }
  if(root.dataset.category&&root.dataset.category!==d.category){
   api.openPage('research-'+d.category);
  }
  render();
  const node=canvas.querySelector('[data-tech="'+id+'"]');
  if(node&&(!event||!canvas.contains(event.currentTarget))){
   const box=node.getBoundingClientRect(),frame=viewport.getBoundingClientRect();
   if(box.left<frame.left||box.right>frame.right)viewport.scrollLeft+=box.left-frame.left-12;
   if(box.top<frame.top||box.bottom>frame.bottom)viewport.scrollTop+=box.top-frame.top-12;
  }
  if(event?.detail===0)detail.querySelector('h3[tabindex]')?.focus({preventScroll:true});
 }
 function render(){
  if(root.hidden||!state?.playerId)return;
  const {nation,project,rewards,progress:points,rates}=researchView(state);
  if(!nation)return;
  const category=root.dataset.category,known=new Set(nation.knowledge);
  const title=categories.get(category)??'Research overview';
  if(heading.textContent!==title)heading.textContent=title;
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
    text.textContent=number(value)+' / '+total+' '+path.toUpperCase()+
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
    info.append(element('span','Current project','tech-kicker'),reference(project.id));
    stats.append(caption,remaining);
    current.append(info,stats);
    introLive.push(view=>{
     caption.textContent=statusCaption(view);
     const d=graph.get(view.project.id),value=view.points[d.id]?.rp??0;
     remaining.textContent=Math.floor(100*value/d.rp)+'% RP';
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
  const rows=all.filter(d=>(!category||category===d.category)&&
   (!query||searchable(d).includes(query))&&
   [true,known.has(d.id),status(d)==='Available',reachable?.has(d.id)&&status(d)==='Locked',
    !known.has(d.id)&&(project?.id===d.id||points[d.id]?.rp||points[d.id]?.xp),!!d.xp][filter.selectedIndex]);
  const focus=rows.find(d=>d.id===selected)?.id??rows.find(d=>d.id===project?.id)?.id??
   rows.find(d=>status(d)==='Available')?.id??rows[0]?.id??null;
  const rowStatuses=rows.map(d=>[d.id,status(d)]);
  const shape=JSON.stringify([list,rowStatuses]);
  if(shape!==treeKey){
   treeKey=shape;
   extent=layout(rows);
   const {points:coords,width,height}=extent;
   modeTree.setAttribute('aria-pressed',String(!list));modeList.setAttribute('aria-pressed',String(list));
   magnify.hidden=list;nodeViews=[];edgeViews=[];selectionKey=null;
   viewport.classList.toggle('tech-list-view',list);
   canvas.classList.toggle('tech-list',list);
   canvas.style.zoom=list?1:zoom;
   canvas.style.width=list?'auto':width+'px';
   canvas.style.height=list?'auto':height+'px';
   const content=document.createDocumentFragment();
   if(!rows.length)content.append(line('No matching technologies.'));
   for(const [id,phase] of rowStatuses){
    const d=graph.get(id),{x,y}=coords.get(id);
    const node=action(null,event=>select(id,event));
    const title=element('span',null,'tech-node-name');
    title.append(technologyIcon(d),element('span',d.name));node.append(title);
    node.dataset.tech=id;
    node.dataset.status=phase;
    node.dataset.researchFocus='node:'+id;
    const badge=element('small',phase);
    const bar=element('span',null,'tech-node-progress');bar.setAttribute('aria-hidden','true');
    node.append(badge,bar);nodeViews.push({id,node,badge,bar,d,phase});
    addHelpPreview(node,researchTooltip(d,()=>live,()=>state));
    if(!list){
     node.style.left=x+'px';node.style.top=y+'px';
     for(const id of d.prerequisites){
      const parent=coords.get(id);
      if(!parent)continue;
      const edge=document.createElementNS(svgNS,'svg');
      const path=document.createElementNS(edge.namespaceURI,'path');
      const left=parent.x+nodeWidth,top=Math.min(y,parent.y)+nodeHeight/2-2;
      const w=x-left,h=Math.abs(y-parent.y)+4,from=parent.y+nodeHeight/2-top,to=y+nodeHeight/2-top;
      edge.setAttribute('aria-hidden','true');edge.setAttribute('class','tech-edge');
      edge.setAttribute('width',w);edge.setAttribute('height',h);
      edge.style.left=left+'px';edge.style.top=top+'px';
      path.setAttribute('d','M 0 '+from+' C '+w*.55+' '+from+' '+w*.45+' '+to+' '+w+' '+to);
      edge.append(path);edgeViews.push({edge,parent:id,child:d.id});
      content.append(edge);
     }
    }
    content.append(node);
   }
   replace(canvas,content);
  }
  if(selectionKey!==focus){
   selectionKey=focus;
   const ancestors=focus?relatives(focus,id=>graph.get(id).prerequisites):new Set();
   const descendants=focus?relatives(focus,id=>children.get(id)):new Set();

   for(const {id,node} of nodeViews){
    node.setAttribute('aria-pressed',String(id===focus));
    node.classList.toggle('related',ancestors.has(id)||descendants.has(id));
   }
   for(const {edge,parent,child} of edgeViews){
    edge.dataset.highlight=String((child===focus||ancestors.has(child))&&ancestors.has(parent)||
     (parent===focus||descendants.has(parent))&&descendants.has(child));
   }
  }
  for(const {id,badge,bar,d,phase} of nodeViews){
   const progress=Math.min(1,Math.max(d.rp?(points[id]?.rp??0)/d.rp:0,d.xp?(points[id]?.xp??0)/d.xp:0));
   const percent=Math.floor(progress*100);
   const label=phase+(percent&&!known.has(id)?' · '+percent+'%':'');
   if(badge.textContent!==label){badge.textContent=label;bar.style.width=percent+'%';}
   bar.hidden=!percent||known.has(id);
  }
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
   const link=catalogueLink(d.id,'World Catalogue','knowledge');
   link.dataset.researchFocus='catalogue:'+d.id;
   const places=d.unlocks.filter(u=>u.type==='place');
   const grants=new Set(d.unlocks.filter(u=>u.type==='capability').map(u=>u.id));
   const benefits=element('div',null,'tech-unlocks');
   if(places.length)benefits.append(element('h4','Unlocks placement'),...places.map(u=>catalogueLink(u.id,null,'place')));
   for(const id of grants){
    const capability=capabilities.get(id);
    benefits.append(element('h4','Unlocks '+capability.label),line(capability.description));
   }
   for(const e of d.effects){
    benefits.append(element('h4',effectText(e)));
    if(e.type==='productivity'&&resourceLimitNote.has(e.target))
     benefits.append(line('Harvests faster while resources are available. Regrowth and hauling can limit long-term deliveries.'));
   }
   if(benefits.childElementCount)card.append(benefits);
   if(d.prerequisites.length){
    const requirements=element('div',null,'tech-requirements');
    requirements.append(element('h4','Prerequisites · '+d.prerequisites.filter(id=>known.has(id)).length+' / '+requiredCount(d)+' met'),
     ...d.prerequisites.map(reference));card.append(requirements);
   }
   for(const [id,amount] of Object.entries(d.materials??{}))card.append(line('Capital stock · '+amount+' '+id));
   for(const id of d.infrastructure??[])card.append(line('Requires established'),catalogueLink(id,null,'place'));
   if(d.rp||d.xp)card.append(element('h4',d.rp&&d.xp?'Research or practical discovery':d.rp?'Deliberate research':'Practical discovery'));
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
   const send=input=>api.economic(input);
   const control=(key,label,fn)=>{
    const node=action(label,fn);
    node.dataset.researchFocus=d.id+':'+key;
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
       const current=state.assignments[holderId]?.workers??0;
       send({type:'assign-workers',holderId,workers:current+delta});
      });
      detailLive.push(({town,workers})=>staff.disabled=delta===1?workers>=8||!workforceSummary(state,town).unassigned:!workers);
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
    const selectTown=element('select');
    selectTown.setAttribute('aria-label','Supporting settlement for '+d.name);
    selectTown.dataset.researchFocus=d.id+':settlement';
    towns.forEach(t=>selectTown.add(new Option(t.name,t.id)));
    if(towns.some(t=>t.id===support))selectTown.value=support;
    const estimate=element('div',null,'tech-forecast');
    const forecast=element('div',null,'tech-forecast-grid');
    const options=[1,3,5].map(count=>{
     const node=element('div',null,'tech-forecast-option');
     const time=element('strong');
     node.append(element('span',count+' '+(count===1?'researcher':'researchers')),time);
     return {count,node,time};
    });
    forecast.append(...options.map(o=>o.node));
    const detailLine=line();
    estimate.append(element('h4','With a full workday'),forecast,detailLine);
    const updateForecast=({points,nation,project,workers,towns})=>{
     const target=towns.find(t=>t.id===selectTown.value);
     const capacity=target?workforceSummary(state,target).unassigned+
      (project?.settlementId===target.id?workers:0):0;
     const remaining=Math.max(0,d.rp-(points[d.id]?.rp??0));
     for(const {count,time,node} of options){
      time.textContent='~'+Math.ceil(remaining/projectedResearchForCrew(nation,count))+' days';
      node.classList.toggle('tech-forecast-limited',count>capacity);
     }
     detailLine.textContent=capacity+' '+(capacity===1?'worker':'workers')+
      ' available here without reassigning other jobs. Faded estimates need more staff.';
    };
    selectTown.onchange=()=>{support=selectTown.value;updateForecast(live);};
    detailLive.push(updateForecast);
    card.append(selectTown,estimate,line(project?'Progress stays with each technology when you switch.':'Starts with one free worker, if available.'));
    const submit=carryCrew=>send({type:'start-research',id:d.id,settlementId:selectTown.value,...(carryCrew?{carryCrew}:{})});
    if(project){
     actions.append(control('start','Switch to '+d.name+' unstaffed',()=>submit(false)));
     const carry=control('carry','Switch and carry crew',()=>submit(true));
     const note=line();
     const describe=({project,workers,towns})=>{
      const target=towns.find(t=>t.id===selectTown.value);
      const requested=project.paused?project.resumeWorkers??1:workers;
      const available=target?workforceSummary(state,target).unassigned+
       (project.settlementId===target.id?workers:0):0;
      const count=Math.min(requested,available);
      carry.disabled=!count;
      carry.textContent=count?'Switch with '+count+' '+(count===1?'researcher':'researchers'):'Switch and carry crew';
      note.textContent=requested?'Can keep '+count+' of '+requested+' research positions staffed at the selected settlement.':
       'The current project has no crew to carry over.';
     };
     detailLive.push(describe);
     const select=selectTown.onchange;
     selectTown.onchange=()=>{select();describe(live);};
     actions.prepend(carry);actions.append(note);
    }else actions.append(control('start','Research '+d.name,()=>submit(false)));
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
   if(children.get(d.id).length)related.append(element('h4','Leads to'),...children.get(d.id).map(reference));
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
   search.value='';filter.selectedIndex=0;
   select(id);
   detail.querySelector('h3[tabindex]')?.focus({preventScroll:true});
   return true;
  }
 };
}
