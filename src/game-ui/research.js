import {categories,graph,order,children,requiredCount,effectText} from '../definitions/technologies.js';
import {researchView,eligible,projectedResearch} from '../simulation/research.js';
import {researchId,workforceSummary} from '../simulation/economy.js';
import {calendar} from '../simulation/clock.js';
import {element,button,progress} from './ui.js';
import {catalogueLink} from './catalogue.js';
import {addHelpPreview} from './help-tooltip.js';
import {crops} from '../definitions/cultivation.js';
import {registry} from '../resources/registry.js';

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
 const intro=element('div'),toolbar=element('div',null,'tech-tools'),search=element('input'),filter=element('select');
 search.type='search';search.placeholder='Find technology';search.setAttribute('aria-label',search.placeholder);
 filter.setAttribute('aria-label','Technology filter');
 names.forEach(name=>filter.add(new Option(name)));
 const viewport=element('div',null,'tech-viewport'),canvas=element('div',null,'tech-canvas'),detail=element('div');
 viewport.append(canvas);
 let state,selected,zoom=1,list=false,drag,support;
 const mode=action('List',()=>{list=!list;render();});
 const resize=delta=>{zoom=Math.max(.55,Math.min(1.6,zoom+delta));canvas.style.zoom=zoom;};
 toolbar.append(search,filter,mode,action('−',()=>resize(-.15)),action('+',()=>resize(.15)));
 root.append(intro,toolbar,viewport,detail);
 viewport.onpointerdown=e=>{
  if(e.target.closest('button'))return;
  drag=[e.clientX+viewport.scrollLeft,e.clientY+viewport.scrollTop];
  viewport.setPointerCapture(e.pointerId);
 };
 viewport.onpointermove=e=>{
  if(drag)viewport.scrollTo(drag[0]-e.clientX,drag[1]-e.clientY);
 };
 viewport.onlostpointercapture=()=>drag=null;
 search.oninput=filter.onchange=()=>{selected=null;render();};
 new MutationObserver(()=>render()).observe(root,{attributes:true,attributeFilter:['hidden','data-category']});
 function select(id){
  selected=id;
  const d=graph.get(id);
  if(!canvas.querySelector('[data-tech="'+id+'"]')){
   search.value='';filter.selectedIndex=0;
  }
  if(root.dataset.category&&root.dataset.category!==d.category){
   api.openPage('research-'+d.category);
  }
  render();
  detail.scrollIntoView({block:'nearest'});
 }
 function render(){
  if(root.hidden||!state?.playerId)return;
  const {nation,project,rewards,progress:points,rates}=researchView(state);
  const category=root.dataset.category,known=new Set(nation.knowledge),all=order.map(id=>graph.get(id));
  const holderId=researchId(nation.id),workers=state.assignments[holderId]?.workers??0;
  const towns=state.settlements.filter(t=>t.ownerId===nation.id);
  const town=towns.find(t=>t.id===project?.settlementId);
  const status=d=>d.planned?'Planned':known.has(d.id)?d.inherited?'Inherited':'Researched':
   project?.id===d.id?project.paused?'Paused':'Researching':eligible(state,nation,d,known)?'Available':'Locked';
  const reference=id=>action((known.has(id)?'✓ ':'')+graph.get(id).name,()=>select(id));
  const meter=(node,d,path)=>{
   const value=points[d.id]?.[path]??0,rate=rates[d.id]?.[path]??0,total=d[path];
   const speed=path==='xp'?rate:project?.id===d.id?projectedResearch(state,nation):0;
   const bar=progress(d.name+' '+path.toUpperCase());
   bar.max=total;bar.value=value;
   node.append(line(number(value)+' / '+total+' '+path.toUpperCase()+' · +'+number(rate)+' last day'+
    (path==='rp'&&speed?' · '+number(speed)+' RP/day':'')+
    (known.has(d.id)?'':speed?' · ~'+date(state.day+Math.ceil((total-value)/speed)):' · no estimate')),bar);
  };
  intro.replaceChildren();
  if(!category){
   intro.append(element('h3',project?'Current project':'No active project'));
   if(project){
    intro.append(reference(project.id),line(town.name+' · '+workers+' researchers · '+status(graph.get(project.id))));
    meter(intro,graph.get(project.id),'rp');
   }
   const near=all.filter(d=>d.xp&&!known.has(d.id)&&points[d.id]?.xp)
    .sort((a,b)=>points[b.id].xp/b.xp-points[a.id].xp/a.xp).slice(0,3);
   if(near.length){
    intro.append(line('Approaching discovery'));
    for(const d of near)intro.append(reference(d.id),' '+Math.floor(100*points[d.id].xp/d.xp)+'% ');
   }
   const recent=[];
   for(let i=state.events.length-1;i>=0&&recent.length<3;i--){
    const e=state.events[i];
    if(e.nationId===nation.id&&graph.has(e.technology))recent.push(e);
   }
   if(recent.length)intro.append(line('Recent discoveries'),...recent.map(e=>reference(e.technology)));
   const links=element('div',null,'tech-links');
   for(const [key,label] of categories){
    const playable=all.filter(d=>d.category===key&&!d.planned);
    links.append(action(label+' · '+(playable.length?playable.filter(d=>known.has(d.id)).length+'/'+playable.length:'Planned'),
     ()=>api.openPage('research-'+key)));
   }
   intro.append(links);
  }
  const rows=all.filter(d=>(!category||category===d.category)&&
   (d.name+' '+d.description).toLowerCase().includes(search.value.trim().toLowerCase())&&
   [true,known.has(d.id),status(d)==='Available',status(d)==='Locked',
    !known.has(d.id)&&(project?.id===d.id||points[d.id]?.rp||points[d.id]?.xp),!!d.xp][filter.selectedIndex]);
  const {points:coords,width,height}=layout(rows);
  const focus=coords.has(selected)?selected:null;
  const ancestors=focus?relatives(focus,id=>graph.get(id).prerequisites):new Set();
  const descendants=focus?relatives(focus,id=>children.get(id)):new Set();
  mode.textContent=list?'Tree':'List';
  canvas.classList.toggle('tech-list',list);
  canvas.style.width=list?'auto':width+'px';
  canvas.style.height=list?'auto':height+'px';
  const content=document.createDocumentFragment();
  if(!rows.length)content.append(line('No matching technologies.'));
  for(const d of rows){
   const {x,y}=coords.get(d.id);
   const node=action(d.icon+' '+d.name,()=>select(d.id));
   node.dataset.tech=d.id;
   node.dataset.status=status(d);
   node.setAttribute('aria-pressed',String(d.id===focus));
   if(ancestors.has(d.id)||descendants.has(d.id))node.classList.add('related');
   node.append(element('small',status(d)));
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
  canvas.replaceChildren(content);
  const cards=focus?[graph.get(focus)]:rows.filter(d=>project?.id===d.id||rewards.includes(d.id)||!category&&d.rp&&d.unlocks.length);
  detail.replaceChildren(...cards.map(inspector));
  if(!cards.length)detail.append(line('Select a technology for requirements and progress.'));
  function inspector(d){
   const card=element('section',null,'cultivation-unlock');
   const active=project?.id===d.id,done=known.has(d.id);
   card.append(element('h3',d.name),line(status(d)==='Researched'?'Researched · unlocks available':status(d)),line(d.description));
   card.append(catalogueLink(d.id,'World Catalogue','knowledge'));
   if(d.prerequisites.length)card.append(line('Requires '+requiredCount(d)+' of '+d.prerequisites.length+' · ✓ known'),...d.prerequisites.map(reference));
   for(const [id,amount] of Object.entries(d.materials??{}))card.append(line('Capital stock · '+amount+' '+id));
   for(const id of d.infrastructure??[])card.append(line('Requires established'),catalogueLink(id,null,'place'));
   if(d.rp||d.xp)card.append(element('h4',d.rp&&d.xp?'Research or practical discovery':d.rp?'Deliberate research':'Practical discovery'));
   if(d.rp)meter(card,d,'rp');
   if(d.xp){
    meter(card,d,'xp');
    card.append(line('Evidence · '+d.sources.map(s=>s.event.replace(':',' · ').replaceAll('-',' ')).join(', ')+' · diminishing daily returns'));
   }
   if(d.unlocks.length)card.append(line('Permits construction or placement'),...d.unlocks.map(u=>catalogueLink(u.id,null,'place')));
   if(d.recipes?.length)card.append(line('Operating knowledge for'),...d.recipes.map(id=>catalogueLink(id,null,'place')));
   for(const e of d.effects)card.append(line(effectText(e)));
   if(children.get(d.id).length)card.append(line('Leads to'),...children.get(d.id).map(reference));
   const send=input=>api.economic(input);
   if(active){
    if(!project.paused){
     card.append(line(town.name+' · '+workers+' researchers · '+workforceSummary(state,town).unassigned+' free'));
     for(const delta of [-1,1]){
      const control=action(delta===1?'Add researcher':'Release researcher',()=>send({type:'assign-workers',holderId,workers:workers+delta}));
      control.disabled=delta===1?workers>=8||!workforceSummary(state,town).unassigned:!workers;
      card.append(control);
     }
    }
    card.append(action(project.paused?'Resume research':'Pause research',()=>send({type:'pause-research',paused:!project.paused})),
     action('Cancel research',()=>send({type:'cancel-research'})));
   }else if(d.rp&&status(d)==='Available'){
    const selectTown=element('select');
    selectTown.setAttribute('aria-label','Supporting settlement for '+d.name);
    towns.forEach(t=>selectTown.add(new Option(t.name,t.id)));
    if(towns.some(t=>t.id===support))selectTown.value=support;
    selectTown.onchange=()=>support=selectTown.value;
    card.append(line(project?'Switching releases the current crew. Assign new staff after switching.':'Assign one free worker if available.'),selectTown,
     action((project?'Switch to ':'Research ')+d.name,()=>send({type:'start-research',id:d.id,settlementId:selectTown.value})));
   }
   if(rewards.includes(d.id)){
    const key=Object.keys(d.starterGoods)[0],name=[...crops.values()].find(c=>c.seedGood===key)?.name??registry.definitions.get(key).name;
    card.append(action('Collect starter '+name.toLowerCase(),()=>send({type:'claim-research-supplies',id:d.id})));
   }else if(done&&d.unlocks.length)card.append(action('Open construction catalogue',()=>api.openPage('development')));
   return card;
  }
 }
 return next=>{state=next;render();};
}
