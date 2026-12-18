import {capabilities,categories,graph,order,children,requiredCount,effectText,meets,reachableTechnologies} from '../definitions/technologies.js';
import {researchView,eligible,projectedResearch,projectedResearchForCrew} from '../simulation/research.js';
import {researchId,workforceSummary} from '../simulation/economy.js';
import {calendar} from '../simulation/clock.js';
import {element,button,progress} from './ui.js';
import {catalogueLink} from './catalogue.js';
import {addHelpPreview} from './help-tooltip.js';
import {crops} from '../definitions/cultivation.js';
import {registry} from '../resources/registry.js';
import {availableDepartments} from './departments.js';

const all=order.map(id=>graph.get(id));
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
 for(const d of rows){
  const depth=d.prerequisites.reduce((max,id)=>Math.max(max,(points.get(id)?.depth??-1)+1),0);
  counts[depth]=(counts[depth]??0)+1;
  points.set(d.id,{depth,x:8+depth*198,y:8+(counts[depth]-1)*80});
 }
 return {points,width:Math.max(1,counts.length)*198,height:Math.max(1,...counts)*80+8};
}
export function researchPanel(root,api){
 const intro=element('div',null,'tech-overview'),toolbar=element('div',null,'tech-tools'),search=element('input'),filter=element('select');
 search.type='search';search.placeholder='Find technology';search.setAttribute('aria-label',search.placeholder);
 filter.setAttribute('aria-label','Technology filter');
 names.forEach(name=>filter.add(new Option(name)));
 const viewport=element('div',null,'tech-viewport'),canvas=element('div',null,'tech-canvas'),detail=element('div');
 viewport.append(canvas);
 let state,selected,zoom=1,list=false,drag,support;
 let introKey,treeKey,detailKey,introLive=[],detailLive=[],live;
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
 const mode=action('List',()=>{list=!list;render();});
 const resize=delta=>{zoom=Math.max(.55,Math.min(1.6,zoom+delta));canvas.style.zoom=zoom;};
 const zoomOut=action('−',()=>resize(-.15)),zoomIn=action('+',()=>resize(.15));
 zoomOut.setAttribute('aria-label','Zoom out');zoomIn.setAttribute('aria-label','Zoom in');
 toolbar.append(search,filter,mode,zoomOut,zoomIn);
 root.append(intro,toolbar,viewport,detail);
 viewport.onpointerdown=e=>{
  if(list||e.button!==0||e.target.closest('button'))return;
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
  if(event?.detail===0)detail.querySelector('h3[tabindex]')?.focus({preventScroll:true});
  detail.querySelector('h3')?.scrollIntoView({block:'nearest'});
 }
 function render(){
  if(root.hidden||!state?.playerId)return;
  const {nation,project,rewards,progress:points,rates}=researchView(state);
  if(!nation)return;
  const category=root.dataset.category,known=new Set(nation.knowledge);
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
   if(!category){
    const current=element('section',null,'tech-current');
    current.append(element('h3',project?'Current project':'No active project'));
    if(project){
     const caption=line(),d=graph.get(project.id);
     current.append(reference(project.id),caption);
     introLive.push(view=>caption.textContent=statusCaption(view));
     meter(current,d,'rp',introLive);
    }else current.append(line('Choose a technology to compare research time and see what it unlocks.'));
    content.append(current);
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
  const rows=all.filter(d=>(!category||category===d.category)&&
   (d.name+' '+d.description).toLowerCase().includes(search.value.trim().toLowerCase())&&
   [true,known.has(d.id),status(d)==='Available',reachable?.has(d.id)&&status(d)==='Locked',
    !known.has(d.id)&&(project?.id===d.id||points[d.id]?.rp||points[d.id]?.xp),!!d.xp][filter.selectedIndex]);
  const focus=rows.some(d=>d.id===selected)?selected:null;
  const ancestors=focus?relatives(focus,id=>graph.get(id).prerequisites):new Set();
  const descendants=focus?relatives(focus,id=>children.get(id)):new Set();
  const rowStatuses=rows.map(d=>[d.id,status(d)]);
  const shape=JSON.stringify([list,rowStatuses]);
  if(shape!==treeKey){
   treeKey=shape;
   const {points:coords,width,height}=layout(rows);
   mode.textContent=list?'Tree':'List';
   mode.setAttribute('aria-label',list?'Show technology tree':'Show technology list');
   zoomIn.hidden=zoomOut.hidden=list;
   viewport.classList.toggle('tech-list-view',list);
   canvas.classList.toggle('tech-list',list);
   canvas.style.zoom=list?1:zoom;
   canvas.style.width=list?'auto':width+'px';
   canvas.style.height=list?'auto':height+'px';
   const content=document.createDocumentFragment();
   if(!rows.length)content.append(line('No matching technologies.'));
   for(const [id,phase] of rowStatuses){
    const d=graph.get(id),{x,y}=coords.get(id);
    const node=action(d.icon+' '+d.name,event=>select(id,event));
    node.dataset.tech=id;
    node.dataset.status=phase;
    node.dataset.researchFocus='node:'+id;
    node.append(element('small',phase));
    addHelpPreview(node,{title:d.name,text:d.description,hint:categories.get(d.category)});
    if(!list){
     node.style.left=x+'px';node.style.top=y+'px';
     for(const id of d.prerequisites){
      const parent=coords.get(id);
      if(!parent)continue;
      const edge=element('i'),dx=x-parent.x-166,dy=y-parent.y;
      edge.style.cssText='left:'+(parent.x+166)+'px;top:'+(parent.y+30)+'px;width:'+Math.hypot(dx,dy)+'px;transform:rotate('+Math.atan2(dy,dx)+'rad)';
      content.append(edge);
     }
    }
    content.append(node);
   }
   replace(canvas,content);
  }
  for(const node of canvas.querySelectorAll('[data-tech]')){
   const id=node.dataset.tech;
   node.setAttribute('aria-pressed',String(id===focus));
   node.classList.toggle('related',ancestors.has(id)||descendants.has(id));
  }
  const cards=focus?[graph.get(focus)]:rows.filter(d=>project?.id===d.id||rewards.includes(d.id)||!category&&d.rp&&d.unlocks.length);
  const inspectorShape=JSON.stringify([cards.map(d=>[d.id,status(d)]),project,towns.map(t=>[t.id,t.name]),rewards,nation.knowledge]);
  if(inspectorShape!==detailKey){
   detailKey=inspectorShape;detailLive=[];
   const content=document.createDocumentFragment();
   content.append(...cards.map(inspector));
   if(!cards.length)content.append(line('Select a technology for requirements and progress.'));
   replace(detail,content);
  }
  for(const update of detailLive)update(live);
  function inspector(d){
   const card=element('section',null,'cultivation-unlock');
   const active=project?.id===d.id,done=known.has(d.id);
   const heading=element('h3',d.name);
   heading.tabIndex=-1;
   heading.dataset.researchFocus='heading:'+d.id;
   card.append(heading,line(status(d)==='Researched'?'Researched · unlocks available':status(d)),line(d.description));
   const link=catalogueLink(d.id,'World Catalogue','knowledge');
   link.dataset.researchFocus='catalogue:'+d.id;
   card.append(link);
   if(d.prerequisites.length)card.append(line('Requires '+requiredCount(d)+' of '+d.prerequisites.length+' · ✓ known'),...d.prerequisites.map(reference));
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
   const places=d.unlocks.filter(u=>u.type==='place');
   const grants=new Set(d.unlocks.filter(u=>u.type==='capability').map(u=>u.id));
   if(places.length)card.append(line('Permits construction or placement'),...places.map(u=>catalogueLink(u.id,null,'place')));
   for(const id of grants){
    const capability=capabilities.get(id);
    card.append(line('Unlocks '+capability.label+' · '+capability.description));
   }
   if(d.recipes?.length)card.append(line('Operating knowledge for'),...d.recipes.map(id=>catalogueLink(id,null,'place')));
   for(const e of d.effects){
    card.append(line(effectText(e)));
    if(e.type==='productivity'&&resourceLimitNote.has(e.target))
     card.append(line('Harvests faster while resources are available. Regrowth and hauling can limit long-term deliveries.'));
   }
   if(children.get(d.id).length)card.append(line('Leads to'),...children.get(d.id).map(reference));
   const send=input=>api.economic(input);
   const control=(key,label,fn)=>{
    const node=action(label,fn);
    node.dataset.researchFocus=d.id+':'+key;
    return node;
   };
   if(active){
    if(!project.paused){
     const caption=line();
     card.append(caption);
     detailLive.push(view=>caption.textContent=statusCaption(view)+' · '+workforceSummary(state,view.town).unassigned+' free');
     for(const delta of [-1,1]){
      const staff=control('staff'+delta,delta===1?'Add researcher':'Release researcher',()=>{
       const current=state.assignments[holderId]?.workers??0;
       send({type:'assign-workers',holderId,workers:current+delta});
      });
      detailLive.push(({town,workers})=>staff.disabled=delta===1?workers>=8||!workforceSummary(state,town).unassigned:!workers);
      card.append(staff);
     }
    }else{
     const resume=line();
     card.append(resume);
     detailLive.push(({town,project})=>{
      const requested=project.resumeWorkers??1,available=Math.min(requested,workforceSummary(state,town).unassigned);
      resume.textContent=requested===0?'Resume without assigning staff.':
       'Resume will restore '+available+' of '+requested+' previous '+(requested===1?'researcher':'researchers')+' as staffing allows.';
     });
    }
    card.append(control('pause',project.paused?'Resume research':'Pause research',()=>send({type:'pause-research',paused:!project.paused})),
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
     card.append(control('start','Switch to '+d.name+' unstaffed',()=>submit(false)));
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
     card.append(carry,note);
    }else card.append(control('start','Research '+d.name,()=>submit(false)));
   }
   if(rewards.includes(d.id)){
    const key=Object.keys(d.starterGoods)[0],name=[...crops.values()].find(c=>c.seedGood===key)?.name??registry.definitions.get(key).name;
    card.append(control('claim','Collect starter '+name.toLowerCase(),()=>send({type:'claim-research-supplies',id:d.id})));
   }else if(done&&places.length)card.append(control('build','Open construction catalogue',()=>api.openPage('development')));
   if(done&&grants.size){
    for(const department of availableDepartments({founded:true,nation}))for(const page of department.pages){
     if(page.requires?.some(id=>grants.has(id)))card.append(control(page.id,'Open '+page.label,()=>api.openPage(page.id)));
    }
   }
   return card;
  }
 }
 return next=>{state=next;render();};
}
