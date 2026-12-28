import {governmentDetail,governmentHeadlineSummary,governmentHeadlineSelect,governmentHeadlineKey,governmentHeadlineEvent,loadGovernmentHeadline} from './gamebar-government.js';
import {nationPantries,nationWorkforceDetail,nationFoodDetail} from './gamebar-data.js';
import {foodDays} from './food-alert.js';
import {researchGamebarCategory} from './gamebar-research.js';
import {createStockpileGamebar} from './gamebar-stockpile.js';
import {createCommerceGamebar,commerceGamebarCategory} from './gamebar-commerce.js';
import {element,button,dataTable,stats} from './ui.js';
import {catalogueLink} from './catalogue.js';
import {hasHelpTipWithin,dismissHelpTipWithin,helpTipContains} from './help-tooltip.js';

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
  ...d.types.slice(0,8).map(row=>[{id:row.id,type:'good',label:row.name},fmt(row.stored)+' · '+(d.span?fmt(row.produced)+'/d':'—')])],
  note:'Local edible reserves only; excludes seed reserves, cargo and distant field stock. Output is actual gross production over the last '+(d.span||'7')+' campaign days (not net supply). Food types: stock · output/day.'};
}
// Add a definition for future stats without changing the clock or the header.
export const gamebarCategories=[
 {id:'population',label:'Population',page:'workforce',icon:'population',
  value:({population})=>short(population),detail:populationDetail,ariaLabel:({population})=>'Population '+fmt(population)},
 {id:'workforce',label:'Workforce',page:'workforce',icon:'workforce',value:({report})=>short(report.unassigned)+' free',
  detail:populationDetail,ariaLabel:({report})=>'Workforce '+fmt(report.unassigned)+' unassigned of '+fmt(report.eligible)},
 {id:'food',label:'Food',page:'food-overview',icon:'food',
  value:({pantries})=>days(pantries.days),tone:({pantries})=>pantries.atRisk?'warning':pantries.days==null?'neutral':'food',
  detail:foodDetail,ariaLabel:({pantries})=>'Food on hand '+(pantries.days==null?'unavailable':foodDays(pantries.days))+
   (pantries.atRisk?', '+pantries.atRisk+' settlements below 7 days':'')},
 researchGamebarCategory,
 {id:'stockpile',label:'Stockpile',icon:'stockpile',value:({stockpileSummary})=>stockpileSummary.value,
  ariaLabel:({stockpileSummary})=>stockpileSummary.ariaLabel},
 commerceGamebarCategory,
 {id:'government',label:'Government',page:'council',icon:'government',detail:governmentDetail,
  value:({governmentSummary})=>governmentSummary.value,tone:({governmentSummary})=>governmentSummary.tone,
  ariaLabel:({governmentSummary})=>governmentSummary.label}
];

export function campaignGamebar(root,tooltip,openPage,openTown,inspectSupply){
 let context,active,signature='',closeTimer,detailPaintAt=0,suppressFocus=false;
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
 const stockpileHover=element('div',null,'gamebar-stockpile-hover');stockpileHover.hidden=true;
 const commerceHover=element('div',null,'gamebar-commerce-hover');commerceHover.hidden=true;
 const governmentSettings=element('div',null,'gamebar-government-settings');governmentSettings.hidden=true;
 tooltip.append(title,rows,stockpileHover,commerceHover,note,governmentSettings,hint);
 let governmentKey,governmentHeadline='stage',governmentSampleAt=-Infinity,governmentSummary;
 function applyGovernmentSummary(){
  if(!context)return;
  context.governmentSummary=governmentSummary=governmentHeadlineSummary(context,governmentHeadline);
  const tab=tabs.find(({def})=>def.id==='government');
  if(tab){
   tab.value.textContent=governmentSummary.value;
   tab.control.dataset.tone=governmentSummary.tone;
   tab.control.setAttribute('aria-label',governmentSummary.label);
  }
 }
 window.addEventListener(governmentHeadlineEvent,event=>{
  if(!context||event.detail.key!==governmentKey)return;
  governmentHeadline=event.detail.headline;governmentSampleAt=-Infinity;applyGovernmentSummary();
  const select=governmentSettings.querySelector('select');
  if(select&&select.value!==governmentHeadline)select.value=governmentHeadline;
 });
 tooltip.dataset.helpSurface='';tooltip.setAttribute('role','region');tooltip.setAttribute('aria-label','National statistics details');
 const stockpile=createStockpileGamebar({hoverHost:stockpileHover,panelHost:document.getElementById('atlas-app'),onNavigate:hide,inspectSupply});
 const commerce=createCommerceGamebar({hoverHost:commerceHover,panelHost:document.getElementById('atlas-app'),onNavigate:hide,openPage});
 const overlayFor=id=>id==='stockpile'?stockpile:id==='commerce'?commerce:null;
 const tabs=gamebarCategories.map(def=>{
  const icon=element('span',null,'gamebar-icon');icon.dataset.icon=def.icon;icon.setAttribute('aria-hidden','true');
  const label=element('span',def.label,'gamebar-label'),value=element('strong','—','gamebar-value');
  const control=button(null,()=>{
   hide();const overlay=overlayFor(def.id);
   if(overlay){if(overlay===stockpile)commerce.close();else stockpile.close();overlay.toggle(control);}
   else openPage(def.page);
  },'gamebar-tab');
  if(overlayFor(def.id)){control.setAttribute('aria-expanded','false');control.setAttribute('aria-controls','gamebar-'+def.id+'-panel');}
  control.hidden=Boolean(def.available);control.dataset.stat=def.id;control.append(icon,label,value);
  const extra=def.mount?.({control,label,value});
  return {def,control,value,extra};
 });
 function cancelClose(){clearTimeout(closeTimer);}
 function hide(){
  cancelClose();const old=active;active=null;dismissHelpTipWithin(tooltip);
  const overlay=overlayFor(old?.def.id);
  old?.control.removeAttribute('aria-controls');if(!overlay)old?.control.removeAttribute('aria-expanded');
  if(overlay){old.control.setAttribute('aria-controls','gamebar-'+old.def.id+'-panel');overlay.hideHover();}
  tooltip.hidden=true;signature='';
 }
 function retained(){return active&&(active.control.matches(':hover,:focus-visible')||tooltip.matches(':hover')||tooltip.contains(document.activeElement)||hasHelpTipWithin(tooltip));}
 function delayClose(){cancelClose();closeTimer=setTimeout(()=>{if(!retained())hide();},280);}
 const links=()=>[...tooltip.querySelectorAll('button:not(:disabled),a[href],select:not(:disabled)')].filter(el=>el.getClientRects().length);
 const detailRows=new Map();
 function patchCell(cell,value){
  const key=JSON.stringify(value??'');
  if(cell.dataset.detailValue===key)return;
  cell.dataset.detailValue=key;
  delete cell.dataset.tone;cell.removeAttribute('title');
  if(value&&typeof value==='object'&&value.id)cell.replaceChildren(catalogueLink(value.id,value.label,value.type));
  else if(value&&typeof value==='object'&&value.page)cell.replaceChildren(button(value.label,()=>{
   hide();
   if(openPage(value.page)!==false&&value.program)document.dispatchEvent(new CustomEvent('government-program-focus',{detail:{id:value.program}}));
  },'gamebar-detail-link'));
  else if(value&&typeof value==='object'){
   cell.textContent=value.text??'';
   if(value.tone)cell.dataset.tone=value.tone;
   if(value.title)cell.title=value.title;
  }else cell.textContent=value??'';
 }
 function patchDetailRows(data){
  const desired=[],seen=new Map(),keys=new Set();
  for(const [name,value,explicit] of data){
   const identity=explicit??(typeof name==='object'?JSON.stringify([name.id,name.type,name.page,name.label]):String(name));
   const count=seen.get(identity)??0;seen.set(identity,count+1);
   const key=JSON.stringify([active.def.id,identity,count]);keys.add(key);
   let pair=detailRows.get(key);
   if(!pair){pair=[element('dt'),element('dd')];detailRows.set(key,pair);}
   patchCell(pair[0],name);patchCell(pair[1],value);desired.push(...pair);
  }
  // Keep an unchanged link and its nested help preview mounted even while
  // unrelated values evolve. Removed anchors are invalidated by the shared
  // help-surface observer, not by dismissing every preview on every tick.
  for(const [key,pair] of detailRows)if(!keys.has(key)){
   for(const cell of pair)cell.remove();detailRows.delete(key);
  }
  const focused=rows.contains(document.activeElement)?document.activeElement:null;
  let cursor=rows.firstChild;
  for(const cell of desired){
   if(cell!==cursor)rows.insertBefore(cell,cursor);
   cursor=cell.nextSibling;
  }
  if(focused?.isConnected&&document.activeElement!==focused)focused.focus({preventScroll:true});
 }
 function position(){
  if(!active)return;
  const box=active.control.getBoundingClientRect(),view=window.visualViewport;
  const left=view?.offsetLeft??0,top=view?.offsetTop??0,right=left+(view?.width??innerWidth),bottom=top+(view?.height??innerHeight);
  const width=tooltip.offsetWidth;
  tooltip.style.left=Math.max(left+8,Math.min(box.left,right-width-8))+'px';
  tooltip.style.top=box.bottom+6+'px';
  tooltip.style.maxHeight=Math.max(1,bottom-box.bottom-(overlayFor(active.def.id)?44:14))+'px';
 }
 function paint(){
  if(!active||!context)return;
  if(active.def.id==='stockpile'){
   title.textContent='Stockpile · Nation';rows.hidden=note.hidden=governmentSettings.hidden=true;stockpileHover.hidden=false;commerceHover.hidden=true;
   hint.textContent='Click to open stockpile and customize your watchlist';stockpile.showHover();position();return;
  }
  if(active.def.id==='commerce'){
   title.textContent='Commerce · Nation';rows.hidden=note.hidden=governmentSettings.hidden=true;stockpileHover.hidden=true;commerceHover.hidden=false;
   hint.textContent='Click to open national commerce and customize your watchlist';commerce.showHover();position();return;
  }
  rows.hidden=note.hidden=false;stockpileHover.hidden=commerceHover.hidden=true;hint.textContent='Click to open full breakdown';
  governmentSettings.hidden=active.def.id!=='government';
  if(!governmentSettings.hidden){
   const select=governmentSettings.querySelector('select');
   if(governmentSettings.dataset.key!==governmentKey||!select){
    governmentSettings.dataset.key=governmentKey;
    governmentSettings.replaceChildren(governmentHeadlineSelect(context.projectId,context.state.playerId));
   }else if(select.value!==governmentHeadline)select.value=governmentHeadline;
  }
  const data=active.def.detail(context),key=JSON.stringify([active.def.id,data]);
  if(signature===key)return;
  signature=key;title.textContent=active.def.label+' · Nation';
  patchDetailRows(data.rows);
  note.textContent=data.note;position();
 }
 function show(tab){
  if(!context||tab.control.hidden)return;
  if(overlayFor(tab.def.id)?.isOpen()){hide();return;}
  cancelClose();
  const changed=active!==tab;
  if(changed){hide();active=tab;signature='';}
  tooltip.dataset.kind=tab.def.id;
  tooltip.hidden=false;
  if(!overlayFor(tab.def.id)){tab.control.setAttribute('aria-controls',tooltip.id);tab.control.setAttribute('aria-expanded','true');}
  paint();position();if(changed)tooltip.scrollTop=0;
 }
 for(const tab of tabs){
  tab.control.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')show(tab);});
  tab.control.addEventListener('pointerleave',delayClose);
  tab.control.addEventListener('focus',()=>{if(!suppressFocus)show(tab);});
  tab.control.addEventListener('blur',delayClose);
  tab.control.addEventListener('keydown',event=>{
   if(event.key!=='ArrowDown'&&!(event.key==='Tab'&&!event.shiftKey))return;
   if(active!==tab)show(tab);
   const first=links()[0];if(!first)return;
   event.preventDefault();first.focus();
  });
  root.append(tab.control);
 }
 tooltip.addEventListener('pointerenter',cancelClose);
 tooltip.addEventListener('pointerleave',delayClose);
 tooltip.addEventListener('focusin',cancelClose);
 tooltip.addEventListener('focusout',delayClose);
 tooltip.addEventListener('help-tip-change',()=>{if(active&&!retained())delayClose();});
 tooltip.addEventListener('keydown',event=>{
  if(event.key==='Tab'&&event.shiftKey&&event.target===links()[0]&&active){event.preventDefault();active.control.focus({preventScroll:true});}
 });
 tooltip.addEventListener('click',event=>{if(event.target.closest('[data-catalogue-ref]'))hide();},true);
 document.addEventListener('pointerdown',event=>{
  if(active&&!tooltip.contains(event.target)&&!active.control.contains(event.target)&&!helpTipContains(tooltip,event.target))hide();
 },true);
 window.addEventListener('resize',position);
 root.addEventListener('scroll',hide);
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!active)return;
  const tab=active,restore=tooltip.contains(document.activeElement);
  hide();
  if(restore){suppressFocus=true;tab.control.focus({preventScroll:true});suppressFocus=false;}
 });
 return {
  update(state,world,report,sampled=false,projectId=state?.id){
   if(!state?.playerId){context=null;hide();stockpile.reset();commerce.reset();for(const {def,control} of tabs)if(def.available)control.hidden=true;return;}
   const towns=report.towns;
   const nation=state.nations.find(row=>row.id===state.playerId);
   context={state,world,towns,nation,report,projectId,population:report.population,pantries:nationPantries(state,world,towns,{sampled})};
   const key=governmentHeadlineKey(projectId,state.playerId);
   if(key!==governmentKey){governmentKey=key;governmentHeadline=loadGovernmentHeadline(projectId,state.playerId);governmentSampleAt=-Infinity;governmentSummary=null;}
   const now=performance.now();
   if(!governmentSummary||!sampled||governmentHeadline==='stage'||now-governmentSampleAt>=350){
    governmentSampleAt=now;governmentSummary=governmentHeadlineSummary(context,governmentHeadline);
   }
   context.governmentSummary=governmentSummary;
   stockpile.update(context);context.stockpileSummary=stockpile.summary();
   commerce.update(context);context.commerceSummary=commerce.summary();
   for(const {def,control,value,extra} of tabs){
    control.hidden=!(def.available?.(context)??true);
    if(control.hidden){if(active?.control===control)hide();overlayFor(def.id)?.close();continue;}
    const next=def.value(context);
    if(value.textContent!==next)value.textContent=next;
    control.dataset.tone=def.tone?.(context)??def.id;
    extra?.update(context);
    const accessible=def.ariaLabel?.(context)??def.label+' '+next;
    if(control.getAttribute('aria-label')!==accessible)control.setAttribute('aria-label',accessible);
   }
   if(!sampled||performance.now()-detailPaintAt>=350){
    detailPaintAt=performance.now();
    if(active)paint();
    paintFull();
   }
  },hide,reset(){context=null;governmentKey=null;governmentSummary=null;governmentSampleAt=-Infinity;lastFull=null;detailContext=null;townSignature=foodSignature='';search.value='';page=0;hide();stockpile.reset();commerce.reset();for(const {def,control} of tabs)if(def.available)control.hidden=true;}
 };
}
