// National commerce uses the same physical Council ledger as the trade workspace.
// Only the player's exchanges are shown here; rival-to-rival activity belongs
// on the Economic atlas and Commerce workspace, not in national totals.
import {registry,isPlayerResource} from '../resources/registry.js';
import {formatScaledQuantity,addQuantity} from '../simulation/quantity.js';
import {contractSuspension} from '../simulation/exchange.js';
import {catalogueLink} from './catalogue.js';
import {contentIcon} from './content-icons.js';
import {element,button,readPreference,savePreference} from './ui.js';
import {dismissHelpTipWithin} from './help-tooltip.js';

const preferencePrefix='world-sim.commerce-display.v1.';
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:0});
const compact=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1});
export const COMMERCE_METRICS=Object.freeze([
 {id:'agreements',label:'Active agreements',short:'deals'},
 {id:'caravans',label:'Caravans underway',short:'caravans'},
 {id:'partners',label:'Known contacts',short:'contacts'},
 {id:'completed',label:'Completed exchanges',short:'traded'},
 {id:'suspended',label:'Suspended or retrying agreements',short:'suspended'},
 {id:'disrupted',label:'Blocked or returning caravans',short:'stalled'}
]);
const defaults=Object.freeze(['agreements','caravans','partners','completed','suspended','disrupted']);
const metricIds=new Set(defaults);
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=150;
export function normalizeCommerceDisplay(raw={}){
 const fields=Array.isArray(raw?.fields)?[...new Set(raw.fields.filter(id=>metricIds.has(id)))]:[...defaults];
 return {headline:metricIds.has(raw?.headline)?raw.headline:'caravans',fields:fields.length?fields:['caravans'],
  watch:Array.isArray(raw?.watch)?[...new Set(raw.watch.filter(validId))].slice(0,200):null,
  goods:raw?.goods!==false};
}
const displayPresets={
 overview:{headline:'caravans',fields:defaults,goods:true},
 diplomacy:{headline:'partners',fields:['partners','agreements','suspended'],goods:false},
 logistics:{headline:'caravans',fields:['caravans','disrupted','completed'],goods:true}
};
const partnerRows=new WeakMap();
function baseRows(state){
 let cached=partnerRows.get(state);if(cached)return cached;
 const c=state.council??{},playerId=state.playerId,nations=new Map((state.nations??[]).map(n=>[n.id,n]));
 const towns=new Map((state.settlements??[]).map(t=>[t.id,t.ownerId]));
 const rows=new Map();
 for(const [id,relation] of Object.entries(c.relations??{})){
  if(id===playerId||!nations.has(id))continue;
  rows.set(id,{id,name:nations.get(id).name??id,color:nations.get(id).color,relation,agreements:0,caravans:0,
   partners:1,completed:0,suspended:0,disrupted:0,goods:new Map()});
 }
 function goods(row,id,field,amount){
  if(!isPlayerResource(id)||!registry.definitions.get(id)?.components.storage||!(amount>0))return;
  const g=row.goods.get(id)??{id,imports:0,exports:0,outbound:0,inbound:0};
  g[field]=addQuantity(id,g[field],amount);row.goods.set(id,g);
 }
 for(const a of c.contracts??[]){
  const row=rows.get(a.key);
  if(!row||a.actorId&&a.actorId!==playerId)continue;
  if(!a.lastSkip&&!contractSuspension(state,a))row.agreements++;
  else row.suspended++;
 }
 for(const m of c.missions??[]){
  const row=rows.get(m.key);
  if(!row||m.action!=='trade'||m.actorId&&m.actorId!==playerId||!m.cargo)continue;
  if(m.returning||m.blocked)row.disrupted++;else row.caravans++;
  // Returning parcels remain physical cargo but do not promise imports.
  if(m.returning)continue;
  for(const p of m.cargo){
   if(towns.get(p.from)===playerId)goods(row,p.id,'outbound',p.amount);
   else if(towns.get(p.to)===playerId)goods(row,p.id,'inbound',p.amount);
  }
 }
 const first=Math.max(0,(state.day??0)-89);
 for(const exchange of c.tradeHistory??[]){
  const row=rows.get(exchange.key);
  if(!row||exchange.day<first||exchange.day>state.day||exchange.actorId&&exchange.actorId!==playerId)continue;
  row.completed++;goods(row,exchange.give,'exports',exchange.q);goods(row,exchange.get,'imports',exchange.k);
 }
 cached=[...rows.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 partnerRows.set(state,cached);return cached;
}
export function commerceSnapshot(state,watch=null){
 const partners=baseRows(state),selected=watch===null?partners:partners.filter(row=>watch.includes(row.id));
 const totals=Object.fromEntries(defaults.map(id=>[id,0])),goods=new Map();
 for(const row of selected){
  for(const metric of defaults)totals[metric]+=row[metric];
  for(const [id,flow] of row.goods){
   const total=goods.get(id)??{id,imports:0,exports:0,inbound:0,outbound:0};
   for(const field of ['imports','exports','inbound','outbound'])total[field]=addQuantity(id,total[field],flow[field]);
   goods.set(id,total);
  }
 }
 return {totals,partners,selected,goods:[...goods.values()].sort((a,b)=>registry.definitions.get(a.id).name.localeCompare(registry.definitions.get(b.id).name)),span:Math.min((state.day??0)+1,90)};
}
export const commerceGamebarCategory={id:'commerce',label:'Commerce',icon:'commerce',
 available:({state})=>Object.keys(state.council?.relations??{}).length>0,
 value:({commerceSummary})=>commerceSummary.value,ariaLabel:({commerceSummary})=>commerceSummary.ariaLabel};

const quantity=(id,amount)=>amount?formatScaledQuantity(id,amount):'—';
const titleMetric=id=>COMMERCE_METRICS.find(m=>m.id===id);
const singularShort={agreements:'deal',caravans:'caravan',partners:'contact',completed:'traded',suspended:'suspended',disrupted:'stalled'};
const checkbox=(label,change)=>{
 const input=element('input');input.type='checkbox';input.setAttribute('aria-label',label);
 input.onchange=()=>change(input.checked);
 const wrapper=element('label');wrapper.append(input,element('span',label));return {wrapper,input};
};
export function createCommerceGamebar({hoverHost,panelHost,onNavigate,openPage}){
 let context,key,display=normalizeCommerceDisplay(),snapshot,hoverActive=false,anchor,lastPaint=-Infinity,bodySignature='',watchSignature='';
 let limit=16;
 const panel=element('section',null,'stockpile-floating commerce-floating');panel.id='gamebar-commerce-panel';panel.hidden=true;
 panel.dataset.helpSurface='';panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','commerce-window-title');
 const head=element('header',null,'stockpile-window-header'),heading=element('div'),title=element('h2','National commerce');title.id='commerce-window-title';
 heading.append(title,element('p','Physical exchanges · Partner watchlist'));
 const closeButton=button('×',()=>close(true),'stockpile-window-close');closeButton.setAttribute('aria-label','Close commerce');head.append(heading,closeButton);
 const controls=element('section',null,'stockpile-window-controls commerce-controls'),form=element('div',null,'stockpile-display-form');
 const custom=element('details',null,'stockpile-customize commerce-display-settings');custom.append(element('summary','Customize gamebar & tooltip'));
 const metrics=element('div',null,'stockpile-metric-checks'),headline=element('select');headline.setAttribute('aria-label','Commerce gamebar headline');
 for(const m of COMMERCE_METRICS){const opt=element('option',m.label);opt.value=m.id;headline.append(opt);}
 const headlineLabel=element('label');headlineLabel.append(element('span','Gamebar headline'),headline);
 const optionRow=element('div',null,'stockpile-display-options');optionRow.append(headlineLabel);
 headline.onchange=()=>{display.headline=headline.value;changed();};
 const checks=new Map();
 for(const m of COMMERCE_METRICS){const {wrapper,input}=checkbox('Show '+m.label.toLowerCase(),value=>{
   display.fields=value?[...display.fields,m.id]:display.fields.filter(id=>id!==m.id);if(!display.fields.length)display.fields=['caravans'];syncControls();changed();
  });checks.set(m.id,input);metrics.append(wrapper);}
 const goodsCheck=checkbox('Show goods breakdown',value=>{display.goods=value;changed();});optionRow.append(goodsCheck.wrapper);
 const presetRow=element('div',null,'stockpile-preset-bar');for(const [id,label] of [['overview','Overview'],['diplomacy','Diplomacy'],['logistics','Logistics']]){
  presetRow.append(button(label,()=>{display=normalizeCommerceDisplay({...display,...displayPresets[id]});syncControls();changed();},'stockpile-action'));
 }
 form.append(optionRow,metrics,presetRow);custom.append(form);controls.append(custom);
 const watchPanel=element('details',null,'stockpile-customize commerce-watch-settings');watchPanel.append(element('summary','Watch trading partners'));
 const search=element('input');search.type='search';search.placeholder='Find a known nation…';search.setAttribute('aria-label','Search commerce partners');
 const watchActions=element('div',null,'stockpile-watch-actions'),auto=button('Watch all known',()=>{display.watch=null;changed();},'stockpile-action'),clear=button('Clear watchlist',()=>{display.watch=[];changed();},'stockpile-action');
 const watchList=element('div',null,'commerce-watchlist'),watchStatus=element('p',null,'stockpile-watch-status');watchActions.append(auto,clear);
 watchPanel.append(search,watchActions,watchStatus,watchList);controls.append(watchPanel);
 const body=element('div',null,'commerce-panel-body');const foot=element('div',null,'commerce-footer'),workspace=button('Open Commerce workspace',()=>{
  close();onNavigate?.();openPage('trade-markets');
 },'stockpile-action');foot.append(workspace);
 panel.append(head,body,controls,foot);panelHost.append(panel);
 const hover=element('div',null,'commerce-hover');hoverHost.append(hover);
 function syncControls(){headline.value=display.headline;goodsCheck.input.checked=display.goods;for(const [id,c] of checks)c.checked=display.fields.includes(id);}
 function changed(){
  if(key)savePreference(preferencePrefix+key,display);
  snapshot=null;paint(true);
  // A changed headline is visible even while simulation is paused.
  if(anchor){const summary=summaryValue();anchor.querySelector('.gamebar-value').textContent=summary.value;anchor.setAttribute('aria-label',summary.ariaLabel);}
 }
 function current(){snapshot??=commerceSnapshot(context.state,display.watch);return snapshot;}
 function summaryValue(){
  if(!context)return {value:'—',ariaLabel:'Commerce unavailable'};
  const {totals}=current(),metric=titleMetric(display.headline);
  return {value:compact.format(totals[metric.id])+' '+(totals[metric.id]===1?singularShort[metric.id]:metric.short),ariaLabel:'Commerce: '+number.format(totals[metric.id])+' '+metric.label.toLowerCase()+(display.watch===null?' across known contacts':' across watched contacts')};
 }
 function togglePartner(id,checked){
  if(display.watch===null)display.watch=current().partners.map(row=>row.id);
  display.watch=checked?[...new Set([...display.watch,id])]:display.watch.filter(x=>x!==id);
  changed();
 }
 function renderWatch(){
  const report=current(),query=search.value.toLowerCase().trim(),selected=new Set(report.selected.map(row=>row.id));
  const rows=report.partners.filter(row=>row.name.toLowerCase().includes(query)),shown=rows.slice(0,limit);
  auto.setAttribute('aria-pressed',String(display.watch===null));
  watchStatus.textContent=report.selected.length+' / '+report.partners.length+' known contacts watched';
  const signature=JSON.stringify([shown.map(r=>[r.id,r.name,selected.has(r.id)]),rows.length,limit]);
  if(watchSignature===signature)return;watchSignature=signature;const focusedId=watchList.contains(document.activeElement)?document.activeElement.dataset.partnerId:null;watchList.replaceChildren();
  for(const row of shown){const {wrapper,input}=checkbox(row.name,value=>togglePartner(row.id,value));input.dataset.partnerId=row.id;input.checked=selected.has(row.id);watchList.append(wrapper);}
  if(rows.length>limit)watchList.append(button('Show '+Math.min(16,rows.length-limit)+' more',()=>{limit+=16;renderWatch();},'stockpile-action'));
  if(!rows.length)watchList.append(element('p',query?'No matches':'Discover other civilizations to watch their commerce.','stockpile-description'));
  if(focusedId)[...watchList.querySelectorAll('input[data-partner-id]')].find(input=>input.dataset.partnerId===focusedId)?.focus({preventScroll:true});
 }
 search.oninput=()=>{limit=16;watchSignature='';renderWatch();};
 function renderContent(target,report,full){
  const key=JSON.stringify([display.headline,display.fields,display.goods,display.watch===null,report.partners.length,report.totals,report.selected.map(r=>[r.id,r.name,r.color,r.agreements,r.caravans,r.completed,r.suspended,r.disrupted]),report.goods,report.span,full]);
  if(bodySignature===key)return;bodySignature=key;dismissHelpTipWithin(target);target.replaceChildren();
  const status=element('p',report.selected.length+' / '+report.partners.length+' contacts watched · '+(display.watch===null?'All known':'Custom watchlist'),'commerce-watch-summary');
  const tiles=element('div',null,'commerce-metrics');
  for(const id of display.fields){const m=titleMetric(id),row=element('div'),value=element('strong',number.format(report.totals[id]));
   row.dataset.metric=id;row.dataset.headline=String(id===display.headline);value.dataset.zero=String(report.totals[id]===0);
   if(id==='suspended'||id==='disrupted')value.dataset.warning=String(report.totals[id]>0);
   row.append(value,element('span',m.label));tiles.append(row);
  }
  target.append(status,tiles);
  if(report.selected.length){
   const rows=element('div',null,'commerce-partner-rows');
   const activity=report.selected.filter(row=>row.agreements||row.caravans||row.completed||row.suspended||row.disrupted);
   for(const row of activity.slice(0,full?20:5)){
    const line=element('div',null,'commerce-partner-row'),name=element('strong',row.name);
    if(row.color)name.style.setProperty('--commerce-partner-color',row.color);
    const details=[row.agreements?row.agreements+' active':null,row.caravans?row.caravans+' underway':null,row.completed?row.completed+' delivered':null,row.suspended?row.suspended+' suspended/retrying':null,row.disrupted?row.disrupted+' disrupted':null].filter(Boolean).join(' · ');
    line.append(name,element('span',details));rows.append(line);
   }
   if(activity.length>(full?20:5))rows.append(element('p','+'+(activity.length-(full?20:5))+' more active partners in the Commerce workspace.','stockpile-description'));
   if(!activity.length)rows.append(element('p','No exchanges recorded with watched contacts.','stockpile-description'));
   target.append(element('h4','Trading partners'),rows);
  }else target.append(element('p',report.partners.length?'No contacts watched. Customize the watchlist.':'Discover a civilization to establish commerce.','stockpile-description'));
  if(display.goods&&report.goods.length){
   const table=element('table',null,'commerce-flow-table'),head=element('thead'),header=element('tr');
   table.setAttribute('aria-label','Physical quantities by commodity');
   for(const label of ['Commodity','Imported','Exported','Transit in','Transit out']){const th=element('th',label);th.scope='col';header.append(th);}
   head.append(header);const rows=element('tbody');
   for(const good of report.goods.slice(0,full?60:8)){
    const tr=element('tr'),name=element('td'),goodLabel=element('span',null,'commerce-good');goodLabel.append(contentIcon(registry.definitions.get(good.id)),catalogueLink(good.id,null,'good'));name.append(goodLabel);tr.append(name);
    for(const field of ['imports','exports','inbound','outbound']){const cell=element('td',quantity(good.id,good[field]));cell.dataset.zero=String(!good[field]);tr.append(cell);}
    rows.append(tr);
   }
   table.append(head,rows);const flow=element('div',null,'commerce-flow-scroll');flow.append(table);
   target.append(element('h4','Commodity flows'),flow);
   if(report.goods.length>(full?60:8))target.append(element('p','+'+(report.goods.length-(full?60:8))+' more commodities in Commerce.','stockpile-description'));
  }
  target.append(element('p','Delivered: retained history, up to '+report.span+' days. Transit: loaded cargo only, excluding recalls. Quantities use each commodity’s own unit.','commerce-ledger-note'));
 }
 function position(){
  if(panel.hidden||!anchor?.isConnected)return;
  const box=anchor.getBoundingClientRect();
  panel.style.left=Math.max(8,Math.min(box.left,innerWidth-panel.offsetWidth-8))+'px';panel.style.top=Math.max(8,box.bottom+7)+'px';
  panel.style.maxHeight=Math.max(90,innerHeight-box.bottom-16)+'px';
 }
 function paint(force=false){
  if(!context||(!hoverActive&&panel.hidden))return;
  const now=performance.now();if(!force&&now-lastPaint<350)return;lastPaint=now;
  const full=!panel.hidden;renderContent(full?body:hover,current(),full);if(full){renderWatch();position();}
 }
 function close(focus=false){
  if(panel.hidden)return;
  dismissHelpTipWithin(panel);if(focus&&anchor?.isConnected)anchor.focus({preventScroll:true});
  panel.hidden=true;anchor?.setAttribute('aria-expanded','false');bodySignature='';
 }
 function hideHover(){dismissHelpTipWithin(hoverHost);hoverActive=false;hoverHost.hidden=true;bodySignature='';}
 function showHover(){if(!panel.hidden)return false;hoverHost.hidden=false;
  if(!hoverActive){hoverActive=true;bodySignature='';paint(true);}else paint();
  return true;
 }
 function toggle(control){if(!panel.hidden){close();return;}if(!context)return;
  hideHover();anchor=control;panel.hidden=false;anchor.setAttribute('aria-expanded','true');syncControls();watchSignature=bodySignature='';paint(true);position();
 }
 function reset(){context=null;key=null;display=normalizeCommerceDisplay();snapshot=null;lastPaint=-Infinity;bodySignature=watchSignature='';search.value='';limit=16;custom.open=watchPanel.open=false;hideHover();close();}
 addEventListener('resize',position);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden&&!document.querySelector('dialog[open]'))close(true);});
 panel.addEventListener('click',e=>{if(e.target.closest('[data-catalogue-ref]')){close();onNavigate?.();}},true);
 return {update(next){
  if(!next?.state?.playerId){reset();return;}
  const newKey=encodeURIComponent(next.projectId??next.state.id??'campaign')+':'+encodeURIComponent(next.state.playerId);
  if(newKey!==key){reset();key=newKey;display=normalizeCommerceDisplay(readPreference(preferencePrefix+key));syncControls();}
  if(context?.state!==next.state)snapshot=null;
  context=next;paint();
 },summary:summaryValue,showHover,hideHover,toggle,close,reset,isOpen:()=>!panel.hidden};
}
