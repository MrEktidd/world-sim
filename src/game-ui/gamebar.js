import {nationPantries,nationWorkforceDetail,nationFoodDetail} from './gamebar-data.js';
import {foodDays} from './food-alert.js';
import {element,button,dataTable,stats} from './ui.js';

const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const compact=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1});
const fmt=n=>n==null?'—':number.format(n);
const short=n=>n==null?'—':compact.format(n);
const days=n=>n==null?'—':n>0&&n<.1?'<0.1d':short(n)+'d';

function populationDetail({state,towns}){
 const d=nationWorkforceDetail(state,towns),group=id=>d.categories.find(g=>g.id===id).workers;
 return {rows:[['Total population',fmt(d.population)],['Eligible workers',fmt(d.eligible)],
  ['Assigned workers',fmt(d.assigned)],['Unassigned workers',fmt(d.unassigned)],
  ['Researchers',fmt(group('research'))],['Military personnel',fmt(group('military'))],
  ...d.categories.filter(g=>!['research','military'].includes(g.id)&&g.workers).map(g=>[g.label,fmt(g.workers)]),
  ['Settlements',fmt(towns.length)]],note:'Research and military are included in assigned workforce.'};
}
function foodDetail({state,world,pantries}){
 const d=nationFoodDetail(state,world,pantries);
 return {rows:[['Food on hand',fmt(pantries.rations)+' rations'],['Daily requirements',fmt(pantries.demand)+' rations'],
  ['Recorded edible output / day',d.output==null?'Awaiting first day':fmt(d.output)+' rations'],
  ['Settlements below 7 days',fmt(pantries.atRisk)],
  ...d.types.slice(0,8).map(row=>[row.name,fmt(row.stored)+' · '+(d.span?fmt(row.produced)+'/d':'—')])],
  note:'Local edible reserves only; excludes seed reserves, cargo and distant field stock. Output is actual gross production over the last '+(d.span||'7')+' campaign days (not net supply). Food types: stock · output/day.'};
}
// Add a definition for future stats without changing the clock or the header.
export const gamebarCategories=[
 {id:'population',label:'Population',page:'workforce',icon:'population',
  value:({population})=>short(population),detail:populationDetail},
 {id:'food',label:'Food on hand',page:'food-overview',icon:'food',
  value:({pantries})=>days(pantries.days),tone:({pantries})=>pantries.atRisk?'warning':pantries.days==null?'neutral':'food',
  detail:foodDetail}
];

export function campaignGamebar(root,tooltip,openPage,openTown){
 let context,active,signature='',closeTimer,detailPaintAt=0;
 const panel=document.getElementById('food-overview-page');
 const national=element('dl',null,'gamebar-food-summary');
 const foods=element('table',null,'ui-table'),townsTable=element('table',null,'ui-table');
 foods.setAttribute('aria-label','Food types and output');townsTable.setAttribute('aria-label','Settlement food reserves');
 const limits=element('p',null,'quality-note');
 const search=element('input');search.type='search';search.placeholder='Find a settlement';search.setAttribute('aria-label','Find a settlement food reserve');
 const controls=element('div',null,'geographic-actions'),pagination=element('span');
 let page=0,detailContext,lastFull,townSignature='',foodSignature='';
 const back=button('Previous',()=>{page--;paintTowns();}),next=button('Next',()=>{page++;paintTowns();});
 controls.append(back,pagination,next);
 function paintTowns(){
  if(!context)return;
  const list=context.pantries.settlements.filter(({town})=>town.name.toLowerCase().includes(search.value.trim().toLowerCase()))
   .sort((a,b)=>(a.days??Infinity)-(b.days??Infinity)||a.town.name.localeCompare(b.town.name));
  page=Math.max(0,Math.min(page,Math.ceil(list.length/30)-1));
  const shown=list.slice(page*30,page*30+30);
  const key=JSON.stringify(shown.map(({town,rations,demand,days:runway})=>[town.id,town.name,fmt(rations),fmt(demand),runway==null?'—':foodDays(runway)]));
  const entries=shown.map(({town,rations,demand,days:runway})=>[
   button(town.name,()=>openTown(town),'entity-action'),fmt(rations),fmt(demand),runway==null?'—':foodDays(runway)
  ]);
  if(townSignature!==key){townSignature=key;dataTable(townsTable,['Settlement','Rations','Daily need','On hand'],entries);}
  back.disabled=page===0;next.disabled=(page+1)*30>=list.length;
  pagination.textContent=list.length?'Page '+(page+1)+' of '+Math.ceil(list.length/30):'No settlements';
 }
 function paintFull(){
  if(!context||panel.hidden||lastFull===context.state)return;
  lastFull=context.state;
  const d=detailContext?.state===context.state?detailContext.data:nationFoodDetail(context.state,context.world,context.pantries);
  detailContext={state:context.state,data:d};
  const summary=[['Food on hand',fmt(context.pantries.rations)+' rations'],['Daily requirements',fmt(context.pantries.demand)+' rations'],
   ['Days on hand',context.pantries.days==null?'—':foodDays(context.pantries.days)],
   ['Settlements below 7 days',fmt(context.pantries.atRisk)],['Gross edible output / day',d.output==null?'Awaiting first day':fmt(d.output)+' rations']];
  const foodRows=d.types.map(row=>[row.name,fmt(row.stored),d.span?fmt(row.produced):'—']);
  const key=JSON.stringify([summary,foodRows]);
  if(key!==foodSignature){foodSignature=key;stats(national,summary);dataTable(foods,['Food type','Local rations','Output / day'],foodRows);}
  limits.textContent='Actual gross recorded output over '+(d.span||'up to 7')+' campaign days; not net supply. Only edible local stock counts toward days on hand, not cargo, seed reserves or remote field stock. National coverage does not guarantee that every settlement has enough.';
  paintTowns();
 }
 search.addEventListener('input',()=>{page=0;paintTowns();});
 panel.append(national,limits,element('h3','Food types'),foods,element('h3','Settlement reserves'),search,townsTable,controls,
  button('Open national economy',()=>openPage('national-economy')));
 new MutationObserver(()=>{if(!panel.hidden){lastFull=null;paintFull();}}).observe(panel,{attributes:true,attributeFilter:['hidden']});
 const title=element('h3'),rows=element('dl'),note=element('p',null,'gamebar-note'),hint=element('p','Click to open full breakdown','gamebar-hint');
 tooltip.append(title,rows,note,hint);
 const tabs=gamebarCategories.map(def=>{
  const icon=element('span',null,'gamebar-icon');icon.dataset.icon=def.icon;icon.setAttribute('aria-hidden','true');
  const label=element('span',def.label,'gamebar-label'),value=element('strong','—','gamebar-value');
  const control=button(null,()=>{hide();openPage(def.page);},'gamebar-tab');
  control.dataset.stat=def.id;control.append(icon,label,value);
  return {def,control,value};
 });
 function cancelClose(){clearTimeout(closeTimer);}
 function hide(){cancelClose();active?.control.removeAttribute('aria-describedby');active=null;tooltip.hidden=true;signature='';}
 function delayClose(){cancelClose();closeTimer=setTimeout(hide,100);}
 function position(){
  if(!active)return;
  const box=active.control.getBoundingClientRect(),width=tooltip.offsetWidth;
  tooltip.style.left=Math.max(8,Math.min(box.left,innerWidth-width-8))+'px';
  tooltip.style.top=box.bottom+6+'px';
 }
 function paint(){
  if(!active||!context)return;
  const data=active.def.detail(context),key=JSON.stringify(data);
  if(signature===key)return;
  signature=key;title.textContent=active.def.label+' · Nation';
  rows.replaceChildren(...data.rows.flatMap(([name,value])=>[element('dt',name),element('dd',value)]));
  note.textContent=data.note;position();
 }
 function show(tab){
  if(!context)return;
  cancelClose();
  if(active!==tab){hide();active=tab;signature='';}
  tooltip.hidden=false;
  tab.control.setAttribute('aria-describedby',tooltip.id);paint();position();
 }
 for(const tab of tabs){
  tab.control.addEventListener('pointerenter',()=>show(tab));
  tab.control.addEventListener('pointerleave',delayClose);
  tab.control.addEventListener('focus',()=>show(tab));
  tab.control.addEventListener('blur',delayClose);
  root.append(tab.control);
 }
 tooltip.addEventListener('pointerenter',cancelClose);
 tooltip.addEventListener('pointerleave',delayClose);
 window.addEventListener('resize',position);
 root.addEventListener('scroll',hide);
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&active)hide();});
 return {
  update(state,world,report,sampled=false){
   if(!state?.playerId){context=null;hide();return;}
   const towns=report.towns;
   context={state,world,towns,population:report.population,pantries:nationPantries(state,world,towns,{sampled})};
   for(const {def,control,value} of tabs){
    const next=def.value(context);
    if(value.textContent!==next)value.textContent=next;
    control.dataset.tone=def.tone?.(context)??def.id;
    // Exact current figures stay available even when compact formatting is used.
    control.setAttribute('aria-label',def.id==='population'?'Population '+fmt(context.population):
     'Food on hand '+(context.pantries.days==null?'unavailable':foodDays(context.pantries.days))+
     (context.pantries.atRisk?', '+context.pantries.atRisk+' settlements below 7 days':''));
   }
   if(!sampled||performance.now()-detailPaintAt>=350){
    detailPaintAt=performance.now();
    if(active)paint();
    paintFull();
   }
  },hide,reset(){context=null;lastFull=null;detailContext=null;townSignature=foodSignature='';search.value='';page=0;hide();}
 };
}
