// The gamebar and its pinned ledger share one national inventory model and row renderer.
// All totals are physical stock; observed rates never run extraction or a forecast.
import {registry,isPlayerResource} from '../resources/registry.js';
import {goods} from '../definitions/dawn.js';
import {inventoryTotals} from '../simulation/economy.js';
import {economicDays} from '../simulation/economic-history.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {bindCatalogueReference} from './catalogue.js';
import {contentIcon} from './content-icons.js';
import {element,button,readPreference,savePreference} from './ui.js';

const preferencePrefix='world-sim.stockpile-watch.v1.';
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const catalog=[...registry.definitions.values()].filter(r=>isPlayerResource(r.id)&&Object.hasOwn(goods,r.id)&&r.components.storage)
 .sort((a,b)=>a.group.localeCompare(b.group)||a.name.localeCompare(b.name));
const catalogIds=new Set(catalog.map(r=>r.id));
const groups=new Map();
for(const resource of catalog){
 if(!groups.has(resource.group))groups.set(resource.group,[]);
 groups.get(resource.group).push(resource);
}
const groupOrder=['Food','Seafood','Timber','Materials','Raw materials','Refined metals','Fibre','Textiles','Livestock','Hides','Byproducts','Ingredients','Seeds and planting stock','Equipment','Storage goods'];
const rank=name=>groupOrder.includes(name)?groupOrder.indexOf(name):groupOrder.length;
const orderedGroups=[...groups].sort(([a],[b])=>rank(a)-rank(b)||a.localeCompare(b));

const playerInventories=(state,report)=>report?.inventories?.filter(inv=>inv.ownerId===state.playerId)??Object.values(state.inventories??{}).filter(inv=>inv.ownerId===state.playerId);
export function stockpileKindCount(state,report){
 if(!state?.playerId)return 0;
 const ids=new Set();
 for(const inventory of playerInventories(state,report))for(const [id,amount] of Object.entries(inventory.goods??{}))
  if(amount>0&&catalogIds.has(id))ids.add(id);
 return ids.size;
}
export function stockpileRates(state){
 const span=Math.min(7,state.day??0),amounts=new Map();
 if(span&&state.playerId&&state.economicHistory?.daily)for(const {id,category,amount} of economicDays(state.economicHistory,state.playerId,state.day-span+1,state.day)){
  if(!catalogIds.has(id)||!['production','consumption'].includes(category))continue;
  const row=amounts.get(id)??{production:0,consumption:0};
  row[category]+=amount;
  amounts.set(id,row);
 }
 return {span,amounts};
}
export function stockpileSnapshot(state,report,balances=inventoryTotals(playerInventories(state,report)),rates=stockpileRates(state)){
 const entries=new Map();
 for(const resource of catalog){
  const totals=balances[resource.id]??{stored:0,reserved:0,available:0};
  const flows=rates.amounts.get(resource.id);
  entries.set(resource.id,{resource,id:resource.id,...totals,
   production:rates.span?(flows?.production??0)/rates.span:null,consumption:rates.span?(flows?.consumption??0)/rates.span:null});
 }
 return {span:rates.span,entries,owned:[...entries.values()].filter(row=>row.stored>0).length};
}
export const isStockActive=row=>Boolean(row.stored||row.production||row.consumption);
export function normalizedStockpileWatch(value){
 return Array.isArray(value?.ids)?new Set(value.ids.filter(id=>catalogIds.has(id))):null;
}
export function trackedStockpileIds(snapshot,watch){
 return watch===null?new Set([...snapshot.entries.values()].filter(isStockActive).map(row=>row.id)):new Set([...watch].filter(id=>snapshot.entries.has(id)));
}

const format=(id,value)=>formatScaledQuantity(id,value);
const meaning=(id,value)=>value==null||value===0?'—':format(id,value);

function createRow(resource,{configurable=false,onWatch,onCatalogue}={}){
 const row=element('div',null,'stockpile-grid-row');
 row.dataset.resourceId=resource.id;row.setAttribute('role','row');
 const cell=className=>{const node=element('span',null,className);node.setAttribute('role','cell');return node;};
 let watch;
 if(configurable){
  const track=cell('stockpile-check-cell');
  watch=element('input');watch.type='checkbox';watch.setAttribute('aria-label','Watch '+resource.name);
  watch.addEventListener('change',()=>onWatch(resource.id,watch.checked));
  track.append(watch);row.append(track);
 }
 const item=cell('stockpile-item');
 const name=element('span',resource.name,'stockpile-name');
 name.style.setProperty('--stockpile-item-color',resource.color);
 if(configurable){
  const reference=button(null,null,'catalogue-inline stockpile-item-link');
  reference.append(contentIcon(resource),name);
  reference.addEventListener('click',onCatalogue);
  bindCatalogueReference(reference,resource.id,'good');
  item.append(reference);
 }else item.append(contentIcon(resource),name);
 const stored=cell('stockpile-quantity'),stock=element('strong'),available=element('small',null,'stockpile-free');
 stored.append(stock,available);
 const output=cell('stockpile-quantity stockpile-output'),use=cell('stockpile-quantity stockpile-use');
 row.append(item,stored,output,use);
 let previous;
 function update(data,tracked){
  if(watch&&watch.checked!==tracked)watch.checked=tracked;
  // Reuse mounted cells and avoid reformatting hundreds of unchanged amounts.
  if(previous&&['stored','available','reserved','production','consumption'].every(key=>previous[key]===data[key]))return;
  previous=data;
  stock.textContent=format(data.id,data.stored);
  available.hidden=!data.reserved;
  if(data.reserved)available.textContent=format(data.id,data.available)+' free';
  stored.title=data.reserved?format(data.id,data.reserved)+' reserved; '+format(data.id,data.available)+' available':format(data.id,data.stored)+' on hand';
  output.textContent=meaning(data.id,data.production);use.textContent=meaning(data.id,data.consumption);
  output.dataset.active=String(Boolean(data.production));use.dataset.active=String(Boolean(data.consumption));
  output.title=data.production==null?'Awaiting first completed day':format(data.id,data.production)+' produced per day';
  use.title=data.consumption==null?'Awaiting first completed day':format(data.id,data.consumption)+' consumed per day';
  row.dataset.empty=String(!isStockActive(data));
 }
 return {row,update};
}
function columnHead(configurable){
 const row=element('div',null,'stockpile-grid-row stockpile-columns');
 row.setAttribute('role','row');
 if(configurable){const blank=element('span','', 'stockpile-check-cell');blank.setAttribute('role','columnheader');blank.setAttribute('aria-label','Track');row.append(blank);}
 for(const value of ['Good','On hand','Made / day','Used / day']){
  const cell=element('span',value);cell.setAttribute('role','columnheader');row.append(cell);
 }
 return row;
}
function categoryLabel(label,count){const row=element('div',null,'stockpile-group-label');row.append(element('strong',label),element('small',count));return row;}

export function createStockpileGamebar({hoverHost,panelHost}){
 let context,campaignKey,watch=null,snapshot,summaryCount=0,summaryInventories,summaryOwner,lastPaint=-Infinity,
  balanceRef,balanceOwner,balances,historyRef,historyOwner,historyDay,rates,hoverActive=false,anchor;
 // Keep the full view out of the scrolling gamebar, as a nonmodal map overlay.
 const panel=element('section',null,'stockpile-floating');panel.id='gamebar-stockpile-panel';panel.hidden=true;
 panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','stockpile-window-title');
 const head=element('header',null,'stockpile-window-header'),titleBlock=element('div');
 const title=element('h2','National stockpile');title.id='stockpile-window-title';
 const sub=element('p','Physical inventory and watched goods');
 titleBlock.append(title,sub);
 const closeButton=button('×',()=>close(true),'stockpile-window-close');closeButton.setAttribute('aria-label','Close stockpile');
 head.append(titleBlock,closeButton);
 const controls=element('div',null,'stockpile-window-controls'),search=element('input');
 search.type='search';search.placeholder='Find a good…';search.setAttribute('aria-label','Search stockpile goods');
 const auto=button('Auto-watch active',()=>{watch=null;persist();paint(true);},'stockpile-action');
 const all=button('Clear watchlist',()=>{watch=new Set();persist();paint(true);},'stockpile-action');
 const status=element('p',null,'stockpile-watch-status');status.setAttribute('role','status');
 const showAll=element('input');showAll.type='checkbox';showAll.setAttribute('aria-label','Show all catalogue goods');
 const allLabel=element('label',null,'stockpile-show-all');allLabel.append(showAll,element('span','Show all goods'));
 controls.append(search,element('div',null,'stockpile-watch-actions'));controls.lastChild.append(auto,all,allLabel);controls.append(status);
 const full=element('div',null,'stockpile-view stockpile-view-full');full.setAttribute('role','table');full.setAttribute('aria-label','National stockpile');
 const fullGroups=element('div',null,'stockpile-groups');full.append(columnHead(true),fullGroups);
 const panelNote=element('p',null,'stockpile-description');
 panel.append(head,controls,full,panelNote);panelHost.append(panel);
 const hover=element('div',null,'stockpile-hover');
 const hoverStatus=element('p',null,'stockpile-watch-status');
 const hoverView=element('div',null,'stockpile-view');hoverView.setAttribute('role','table');hoverView.setAttribute('aria-label','Watched national stockpile');
 const hoverGroups=element('div',null,'stockpile-groups');
 hoverView.append(columnHead(false),hoverGroups);
 const hoverNote=element('p',null,'stockpile-description');
 hover.append(hoverStatus,hoverView,hoverNote);hoverHost.append(hover);
 const panelViews=new Map(),hoverViews=new Map(),expanded=new Map(),loaded=new Map();
 let hoverStructure='',panelStructure='',hoverQueue=[],hoverObserver;
 const tracked=()=>trackedStockpileIds(snapshot,watch);
 function persist(){if(campaignKey)savePreference(preferencePrefix+campaignKey,{ids:watch===null?null:[...watch]});}
 function makeCustom(){if(watch===null)watch=tracked();}
 function setWatch(id,checked){makeCustom();checked?watch.add(id):watch.delete(id);persist();paint(true);}
 function setCategory(ids,checked){makeCustom();for(const id of ids)checked?watch.add(id):watch.delete(id);persist();paint(true);}
 function close(focus=false){
  // Anchor focus while still open so its hover is not reopened by Escape.
  if(focus&&anchor?.isConnected)anchor.focus({preventScroll:true});
  panel.hidden=true;
  anchor?.setAttribute('aria-expanded','false');
 }
 function position(){
  if(panel.hidden||!anchor?.isConnected)return;
  const box=anchor.getBoundingClientRect();
  panel.style.left=Math.max(8,Math.min(box.left,innerWidth-panel.offsetWidth-8))+'px';
  panel.style.top=Math.max(8,box.bottom+7)+'px';
  panel.style.maxHeight=Math.max(90,innerHeight-box.bottom-16)+'px';
 }
 addEventListener('resize',position);
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!panel.hidden&&!document.querySelector('dialog[open]')){close(true);}
 });
 function show(anchorButton){
  if(!context)return;
  hideHover();anchor=anchorButton;panel.hidden=false;anchor?.setAttribute('aria-expanded','true');
  paint(true);position();
 }
 function toggle(anchorButton){if(panel.hidden)show(anchorButton);else close();}
 function ensureSnapshot(){
  const {state,report}=context;
  if(balanceRef!==state.inventories||balanceOwner!==state.playerId||!balances){
   balanceRef=state.inventories;balanceOwner=state.playerId;balances=inventoryTotals(playerInventories(state,report));snapshot=null;
  }
  if(historyRef!==state.economicHistory||historyOwner!==state.playerId||historyDay!==state.day||!rates){
   historyRef=state.economicHistory;historyOwner=state.playerId;historyDay=state.day;rates=stockpileRates(state);snapshot=null;
  }
  snapshot??=stockpileSnapshot(state,report,balances,rates);
  return snapshot;
 }
 function note(data){
  return 'On hand includes reserved goods; free stock is noted below. Made and used are observed gross production and consumption averaged over '+(data.span?data.span+' completed day'+(data.span===1?'':'s'):'up to 7 completed days')+'. Excludes transfers, cargo and losses.';
 }
 function updateExisting(views,selected){
  for(const [id,view] of views)view.update(snapshot.entries.get(id),selected.has(id));
 }
 function addHoverChunk(){
  if(!hoverActive||!hoverQueue.length)return;
  // Render only the visible tranche, then progressively append as the tooltip scrolls.
  hoverObserver?.disconnect();
  hoverGroups.querySelector('.stockpile-more')?.remove();
  const selected=tracked();
  let count=0,container=hoverGroups.lastElementChild;
  while(hoverQueue.length&&count<55){
   const item=hoverQueue.shift();
   if(item.group){
    container=element('section',null,'stockpile-category');
    container.append(categoryLabel(item.group,item.count+' watched'));hoverGroups.append(container);
   }else{
    const view=createRow(item.resource);
    view.update(snapshot.entries.get(item.resource.id),selected.has(item.resource.id));
    hoverViews.set(item.resource.id,view);container.append(view.row);count++;
   }
  }
  if(hoverQueue.length){
   const sentinel=element('p','Scroll for more watched goods…','stockpile-more');
   hoverGroups.append(sentinel);
   // Root tooltip is itself scrollable; native observation is cheap offscreen.
   if(typeof IntersectionObserver==='function'){
    hoverObserver=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))addHoverChunk();},{root: hoverHost.closest('#gamebar-tooltip'),rootMargin:'100px'});
    hoverObserver.observe(sentinel);
   }else addHoverChunk();
  }
 }
 function paintHover(selected){
  if(!hoverActive)return;
  hoverStatus.textContent=selected.size+' watched · '+(watch===null?'Auto-watch active goods':'Custom watchlist');
  hoverNote.textContent=note(snapshot)+' Click Stockpile to change your watchlist.';
  const structure=[...selected].sort().join('|');
  if(hoverStructure!==structure||!hoverGroups.firstChild){
   hoverStructure=structure;hoverObserver?.disconnect();hoverViews.clear();hoverGroups.replaceChildren();hoverQueue=[];
   for(const [name,resources] of orderedGroups){
    const filtered=resources.filter(resource=>selected.has(resource.id));
    if(!filtered.length)continue;
    hoverQueue.push({group:name,count:filtered.length},...filtered.map(resource=>({resource})));
   }
   hoverView.hidden=!hoverQueue.length;
   if(hoverQueue.length)addHoverChunk();
   else hoverStatus.textContent='No goods watched. Open Stockpile to choose goods or return to auto-watch.';
  }else updateExisting(hoverViews,selected);
 }
 function mountGroup(name,resources,selected){
  const section=element('details',null,'stockpile-category');section.dataset.category=name;
  const summary=element('summary',null,'stockpile-category-summary'),categoryCheck=element('input');
  categoryCheck.type='checkbox';categoryCheck.setAttribute('aria-label','Watch all '+name);
  const allResources=groups.get(name),ids=allResources.map(r=>r.id);
  const label=categoryLabel(name,'');
  summary.append(categoryCheck,label);
  const body=element('div',null,'stockpile-category-body');
  section.append(summary,body);
  function refreshCheck(selectedIds){
   const checked=ids.filter(id=>selectedIds.has(id)).length;
   categoryCheck.checked=checked===ids.length;categoryCheck.indeterminate=checked>0&&checked<ids.length;
   label.lastChild.textContent=checked+' / '+ids.length+' watched';
  }
  function populate(){
   for(const resource of resources)panelViews.delete(resource.id);
   body.replaceChildren();
   if(!section.open)return;
   if(!resources.length){body.append(element('p','No held or tracked goods here. Enable Show all goods to browse this category.','stockpile-description'));return;}
   const limit=loaded.get(name)??40,selection=tracked();
   for(const resource of resources.slice(0,limit)){
    const view=createRow(resource,{configurable:true,onWatch:setWatch,onCatalogue:()=>close()});
    view.update(snapshot.entries.get(resource.id),selection.has(resource.id));
    panelViews.set(resource.id,view);body.append(view.row);
   }
   if(resources.length>limit)body.append(button('Show '+Math.min(40,resources.length-limit)+' more',()=>{loaded.set(name,limit+40);populate();},'stockpile-more-button'));
  }
  section.open=search.value.trim()?true:expanded.get(name)??resources.some(r=>isStockActive(snapshot.entries.get(r.id)));
  categoryCheck.addEventListener('click',event=>event.stopPropagation());
  categoryCheck.addEventListener('change',()=>setCategory(ids,categoryCheck.checked));
  section.addEventListener('toggle',()=>{if(!section.isConnected)return;if(!search.value.trim())expanded.set(name,section.open);populate();});
  refreshCheck(selected);populate();
  return {section,refreshCheck};
 }
 const groupViews=new Map();
 function paintPanel(selected){
  if(panel.hidden)return;
  status.textContent=selected.size+' watched · '+summaryCount+' goods in stock · '+catalog.length+' catalogue goods';
  panelNote.textContent=note(snapshot)+' Checking a category tracks all its goods, including depleted stock.';
  auto.setAttribute('aria-pressed',String(watch===null));
  const query=search.value.trim().toLocaleLowerCase();
  // Keep zero-only items out of the default view. Searching always includes
  // the full catalogue, as does the explicit Show all goods toggle.
  const shown=orderedGroups.map(([name,resources])=>[name,resources.filter(resource=>
   query?[resource.name,resource.id,resource.group,...resource.tags].some(value=>value?.toLocaleLowerCase().includes(query)):
    showAll.checked||isStockActive(snapshot.entries.get(resource.id))||selected.has(resource.id))]);
  const structure=JSON.stringify([query,showAll.checked,shown.map(([name,items])=>[name,items.map(r=>r.id)])]);
  if(panelStructure!==structure||!fullGroups.firstChild){
   panelStructure=structure;panelViews.clear();groupViews.clear();fullGroups.replaceChildren();
   for(const [name,filtered] of shown){
    if(query&&!filtered.length)continue;
    const view=mountGroup(name,filtered,selected);groupViews.set(name,view);fullGroups.append(view.section);
   }
   if(!fullGroups.firstChild)fullGroups.append(element('p','No goods match your search.','stockpile-description'));
  }else{
   for(const view of groupViews.values())view.refreshCheck(selected);
   updateExisting(panelViews,selected);
  }
 }
 search.addEventListener('input',()=>{loaded.clear();paint(true);});
 showAll.addEventListener('change',()=>{loaded.clear();paint(true);});
 function paint(force=false){
  if(!context||(!hoverActive&&panel.hidden))return;
  const now=performance.now();
  if(!force&&now-lastPaint<350)return;
  lastPaint=now;ensureSnapshot();
  const selected=tracked();
  paintHover(selected);paintPanel(selected);
 }
 function showHover(){if(!panel.hidden)return false;if(hoverActive){paint();return true;}hoverActive=true;hoverHost.hidden=false;paint(true);return true;}
 function hideHover(){hoverActive=false;hoverObserver?.disconnect();hoverStructure='';hoverHost.hidden=true;}
 function reset(){
  context=null;campaignKey=null;watch=null;snapshot=null;balances=rates=null;summaryCount=0;summaryInventories=null;summaryOwner=null;lastPaint=-Infinity;
  hoverStructure=panelStructure='';hoverQueue=[];hoverViews.clear();panelViews.clear();groupViews.clear();expanded.clear();loaded.clear();hoverGroups.replaceChildren();fullGroups.replaceChildren();search.value='';showAll.checked=false;hideHover();close();
 }
 return {
  update(next){
   if(!next?.state?.playerId){reset();return;}
   const key=encodeURIComponent(next.projectId??next.state.id??'campaign')+':'+encodeURIComponent(next.state.playerId);
   if(key!==campaignKey){reset();campaignKey=key;watch=normalizedStockpileWatch(readPreference(preferencePrefix+key));}
   context=next;
   if(summaryInventories!==next.state.inventories||summaryOwner!==next.state.playerId){
    summaryInventories=next.state.inventories;summaryOwner=next.state.playerId;
    summaryCount=stockpileKindCount(next.state,next.report);
   }
   paint();
  },
  summary:()=>({value:number.format(summaryCount)+' kinds',ariaLabel:'Stockpile: '+number.format(summaryCount)+' distinct goods in stock'}),
  showHover,hideHover,toggle,close,reset,isOpen:()=>!panel.hidden
 };
}
