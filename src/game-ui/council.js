import {strategicIssues} from '../simulation/advisories.js';
import {element,button,stats,status,progress} from './ui.js';
import {council,completed,capacity,townReport,explorationFrontier,borderStrength,market,reach,frontierPlan,caravanDays,caravanBlocker} from '../simulation/council.js';
import {policies,projects,diplomacy} from '../definitions/civilization.js';
import {inventoryId,availableQuantity} from '../simulation/inventory.js';
import {workforceSummary} from '../simulation/economy.js';
import {ranks,priorities} from '../definitions/civilization.js';

const pages=['council','frontier','relations','barter','forces'];
// Keep controls and their focus when the simulation refreshes the panel.
// Action keys distinguish offers even when their order changes.
function reconcileCouncil(parent,next){
 const prior=[...parent.childNodes],key=node=>node.dataset?.councilKey;
 const keyed=new Map(prior.filter(key).map(node=>[key(node),node]));
 const plain=prior.filter(node=>!key(node));
 const keep=new Set();
 let cursor=parent.firstChild;
 for(const desired of [...next.childNodes]){
  let node=key(desired)?keyed.get(key(desired)):plain.shift();
  if(node?.nodeName!==desired.nodeName)node=desired;
  else if(node.nodeType===Node.TEXT_NODE){
   if(node.data!==desired.data)node.data=desired.data;
  }else{
   for(const name of node.getAttributeNames())if(!desired.hasAttribute(name))node.removeAttribute(name);
   for(const {name,value} of desired.attributes)if(node.getAttribute(name)!==value)node.setAttribute(name,value);
   if(node.tagName==='BUTTON')node.onclick=desired.onclick;
   reconcileCouncil(node,desired);
  }
  if(node!==cursor)parent.insertBefore(node,cursor);
  keep.add(node);
  cursor=node.nextSibling;
 }
 for(const node of prior)if(!keep.has(node))node.remove();
}

export function bindCouncil(app){
 const panels=pages.map(id=>document.getElementById(id+'-page'));
 const refresh=()=>{
  if(!app.state?.playerId)return;
  const index=panels.findIndex(panel=>!panel.hidden);
  if(index<0)return;
  render(panels[index],pages[index],app.state,app.record.world,
   input=>app.economic({type:'council',...input}),id=>app.api.layout.openPage(id),app.api);
 };
 const observer=new MutationObserver(refresh);
 for(const panel of panels)observer.observe(panel,{attributes:true,attributeFilter:['hidden']});
 return refresh;
}
function render(panel,page,s,w,act,open,api){
 const c=council(s),t=s.settlements[0],me=s.nations[0],contacts=s.nations.filter(n=>c.relations[n.id]);
 const known=id=>!id||me.knowledge.includes(id);
 const content=document.createDocumentFragment();
 const add=(...nodes)=>content.append(...nodes);
 const keys=new Map();
 const control=(key,label,handler)=>{
  const occurrence=keys.get(key)??0;
  keys.set(key,occurrence+1);
  const b=button(label,handler);
  b.dataset.councilKey=key+':'+occurrence;
  return b;
 };
 const title=text=>add(element('h3',text));
 const note=text=>add(status(text));
 const list=rows=>{const dl=element('dl');stats(dl,rows);add(dl);};
 const action=(label,action,params={},disabled=false)=>{
  const b=control('action:'+action+':'+JSON.stringify(params),label,()=>act({action,...params}));
  b.disabled=disabled;
  add(b);
 };
 const link=(label,id)=>add(control('link:'+id,label,()=>open(id)));
 const claims=Object.keys(c.claims).length;
 add(element('h2',({council:'Council',frontier:'Frontier',relations:'Foreign relations',barter:'Caravans',forces:'Militia'})[page]));
 list([['Capital workers available',workforceSummary(s,t).unassigned],['On duty',c.duty[t.id]??0]]);
 for(const [key,m] of c.missions.entries()){
  const state=m.returning?(m.blocked?'Return blocked · clear storage at origin · ':'Returning cargo to its owners · '):(m.blocked?'Waiting for storage · ':'');
  const timing=m.blocked?'':' · '+Math.max(0,m.due-s.day)+' days';
  note(state+m.action+' · '+m.crew+' away'+timing+(m.cargo?' · '+m.cargo.map(p=>p.amount+' '+p.id).join(' ⇄ '):' · cell '+m.cell));
  if(m.blocked&&m.cargo&&!m.returning)action('Recall caravan · return cargo','recall',{key});
 }
 if(page==='council'){
  const towns=s.settlements.filter(a=>a.ownerId===s.playerId);
  const goals=[[contacts.length,'Make contact'],[claims,'Extend your border'],[c.trades,'Complete a barter'],[towns.length>1,'Found another settlement']];
  const bar=progress('Optional milestones');bar.max=goals.length;bar.value=goals.filter(([v])=>v).length;
  title('Optional milestones · '+bar.value+' / '+bar.max);
  add(bar);
  note(goals.map(([v,label])=>(v?'✓ ':'○ ')+label).join(' · '));
  for(const {detail,action} of strategicIssues(s,t,workforceSummary(s,t))){
   note(detail);
   if(action.type!==page)link(action.label,action.type);
  }
  link('Survey the frontier','frontier');
  for(const town of towns){
   const r=townReport(s,town,w);
   title(town.name+' · '+r.rank);
   list([['People / shelter',r.people+' / '+town.housing],['Local focus',r.focus.replaceAll('-',' ')],['Wellbeing',r.wellbeing+' / 100'],['Food at full rations',r.days.toFixed(1)+' days']]);
   const target=ranks[ranks.findIndex(([name])=>name===r.rank)-1];
   if(target)note(target[0]+' requires '+target[1]+' residents, '+target[2]+' established sites and '+target[3]+' staffed industries.');
   r.alerts.forEach(note);
   const choices=element('nav',null,'management-links');
   for(const [key,{label}] of Object.entries(priorities)){
    const b=control('priority:'+town.id+':'+key,label,()=>act({action:'priority',townId:town.id,key}));
    b.disabled=(town.priority??'balanced')===key;
    choices.append(b);
   }
   note('Provisions · +15% wild food, −20% wood and stone. Materials · +20% wood and stone, −15% wild food.');
   add(choices);
   add(control('manage:'+town.id,'Manage '+town.name,()=>api.selectSettlement(town,'overview')));
  }
  link('Plan construction','development');
  title('Policies');
  for(const [key,[name,tech,detail]] of Object.entries(policies)){
   action((c.policies[key]?'✓ Active · ':'Adopt · ')+name,'policy',{key},!known(tech));
   note(detail+'.'+(known(tech)?'':' Requires '+tech+'.'));
  }
  title('Public works');
  for(const [key,{name,effect}] of Object.entries(projects)){
   note(name+' · '+(completed(s,key)?'Built':known(key)?'Available':'Requires '+key)+' · '+effect);
  }
  link('Plan public works','build-infrastructure');
  link('Plan spear workshop','build-workshops');
  link('Choose research','research');
 }
 if(page==='frontier'){
  list([['Administration',claims+' / '+capacity(s)],['Land supply range',reach(s)/1000+' km']]);
  note('Scouts survey one cell. Expeditions include its neighbours. Each traveller uses one ration per day at 24 km/day before terrain costs.');
  const cells=[...new Set([...Object.keys(c.claims).map(Number),...explorationFrontier(s,w)])];
  const size=10,last=Math.max(0,Math.ceil(cells.length/size)-1);
  const offset=Math.min(Number(panel.dataset.offset??0),last);
  if(cells.length>size){
   const nav=element('nav',null,'management-links');
   for(const [label,delta] of [['Previous',-1],['Next',1]]){
    const b=control('page:'+delta,label,()=>{
     panel.dataset.offset=offset+delta;
     render(panel,page,s,w,act,open,api);
    });
    b.disabled=offset+delta<0||offset+delta>last;
    nav.append(b);
   }
   note('Page '+(offset+1)+' of '+(last+1)+' · '+cells.length+' districts');
   add(nav);
  }
  for(const cell of cells.slice(offset*size,(offset+1)*size)){
   let plan;
   try{plan=frontierPlan(s,w,cell);}catch{note('Cell '+cell+' has no habitable site.');continue;}
   const {km,position,area,days,stone}=plan;
   const owner=s.nations.find(n=>n.id===s.owners[cell]),seen=c.surveyed.includes(cell);
   title('Cell '+cell+' · '+Math.round(km)+' km · '+Math.ceil(area)+' km²');
   add(control('locate:'+cell,'Locate on globe',()=>api.focusSite(position)));
   if(!days){note('No verified trail in range. Try Pathfinding or Frontier mandate.');continue;}
   if(c.missions.some(m=>m.cell===cell)){note('Survey underway.');continue;}
   if(!seen){
    note(2*days+' days round trip · '+4*days+' scout rations or '+8*days+' expedition rations');
    action('Scout · 2 workers','scout',{cell});
    action('Expedition · 4 workers','expedition',{cell});
   }else if(owner===me){
    if(!s.settlements.some(a=>a.cell===cell))action('Outpost · 12 founders, 7 days of food · Colonization','outpost',{cell},!known('colonies'));
    else note('Settled');
   }else{
    note((owner?.name??'Unclaimed')+' · '+stone+' stone, 3 free workers and '+6*days+' rations');
    if(owner&&s.settlements.some(a=>a.cell===cell))note('Settlements are protected.');
    else{
     if(owner)note('Border strength '+borderStrength(s,owner,w)+' · You need more strength to win.');
     action(owner?'Contest · risk casualties and −30 standing':'Claim territory',owner?'contest':'claim',{cell});
    }
   }
  }
  link('Review foreign relations','relations');
 }
 if(page==='relations'||page==='barter'){
  if(!contacts.length){note('Survey a neighbouring civilization to open talks.');link('Send scouts','frontier');}
  for(const n of contacts){
   const key=n.id,r=c.relations[key];
   title(n.name+' · '+n.personality);
   note('Standing '+r.standing+(r.access?' · Passage granted':'')+(r.pact?' · Non-aggression':'')+(r.dispute!=null?' · Dispute over '+r.dispute:''));
   const days=caravanDays(s,w,n);
   note(days?days+' days round trip · '+2*days+' rations':'No caravan trail in range.');
   if(page==='relations'){
    const giftBlocker=caravanBlocker(s,w,n,days,['tools',2]);
    for(const id of ['gift','access','pact'])action(diplomacy[id],id,{key},r[id]||id==='gift'&&Boolean(giftBlocker));
    if(giftBlocker)note('Gift unavailable. '+giftBlocker);
    note('Gifts earn 10 standing on arrival. Passage permits temporary worksites on foreign land and triples caravan range. A pact protects borders.');
    link('Propose barter','barter');
   }else{
    note('Give ⇄ receive · 2 workers · +3 standing on delivery');
    if(r.standing< -10)note('Trade suspended. Offer gifts to restore standing to −10.');
    const rows=market(s,n,w);
    const preferred=rows[0]?.score?rows[0].offer:null;
    const blockers=new Set();
    rows.forEach(({give,q,get,k:count,offer,accepted:ok,enough})=>{
     const blocker=ok&&enough?caravanBlocker(s,w,n,days,[give,q,get,count]):null;
     if(blocker)blockers.add(blocker);
     action((preferred===offer?n.name+' proposes · ':'')+q+' '+give+' ⇄ '+count+' '+get+(!ok?' · declined':!enough?' · short':blocker?' · unavailable':''),'trade',{key,offer},!ok||!enough||Boolean(blocker));
    });
    for(const blocker of blockers)note(blocker);
   }
  }
 }
 if(page==='forces'){
  list([['Serving',c.force],['Spear kits',availableQuantity(s.inventories[inventoryId(t.id)],'spear-kit')],['Palisade',completed(s,'palisades')?'Built':'Absent'],['Monthly rations',c.force*(c.patrol?6:3)]]);
  note('Attack '+(c.force*(known('drill')?2:1)+(c.patrol?2:0))+' · Defence '+(c.force*(known('drill')?2:1)+(c.patrol?3:0)+(completed(s,'palisades')?4:0)));
  note('Equipment costs one spear kit or two tools. Issue three rations per recruit. Without supplies the militia disbands.');
  if(!c.force)action('Recruit '+(c.policies.recruitment?8:4)+' adults','recruit');
  else{
   action(c.patrol?'Return to settlement defence':'Patrol · double upkeep, stronger borders','patrol');
   action('Stand down · release workers','dismiss');
  }
  link('Set recruitment policy and craft equipment','council');
  link('Inspect borders','frontier');
 }
 const focused=document.activeElement,retained=panel.contains(focused);
 reconcileCouncil(panel,content);
 if(retained&&panel.contains(focused)&&!focused.disabled&&document.activeElement!==focused)focused.focus({preventScroll:true});
}
