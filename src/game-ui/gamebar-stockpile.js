// The gamebar and its pinned ledger share one national inventory model and row renderer.
// All totals are physical stock; observed rates never run extraction or a forecast.
import {canonicalAnimalGood} from '../resources/animal-products.js';
import {registry,isPlayerResource} from '../resources/registry.js';
import {goods} from '../definitions/dawn.js';
import {inventoryTotals} from '../simulation/economy.js';
import {quantityTicks,quantityFromTicks,formatScaledQuantity} from '../simulation/quantity.js';
import {dismissHelpTip,dismissHelpTipWithin} from './help-tooltip.js';
import {economicDays} from '../simulation/economic-history.js';
import {STOCKPILE_FIELDS,DEFAULT_STOCKPILE_DISPLAY,BUILTIN_STOCKPILE_PRESETS,normalizeStockpileDisplay,loadStockpilePresets,saveStockpilePresets,stockpileTransit,stockpileDisplayStats,formatStockpileField} from './stockpile-display.js';
import {bindCatalogueReference,catalogueGoodRelationshipPreview,catalogueLink,setCatalogueItemPreviewProvider} from './catalogue.js';
import {contentIcon} from './content-icons.js';
import {element,button,readPreference,savePreference} from './ui.js';

const preferencePrefix='world-sim.stockpile-watch.v1.';
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const catalog=[...registry.definitions.values()].filter(r=>isPlayerResource(r.id)&&Object.hasOwn(goods,r.id)&&r.components.storage)
 .sort((a,b)=>a.group.localeCompare(b.group)||a.name.localeCompare(b.name));
const catalogIds=new Set(catalog.map(r=>r.id));
// These suffixes describe how a good was harvested, not how it is identified
// in the stockpile. Keep every canonical ID/name for searching and previews.
// Check the entire catalogue so favorites/alphabetical lists remain unambiguous.
const compactCandidates=new Map(catalog.map(r=>[r.id,/-(crop|catch)$/.test(r.id)?r.name.replace(/ (crop|catch)$/i,''):r.name]));
const compactCounts=new Map();
for(const name of compactCandidates.values())compactCounts.set(name.toLowerCase(),(compactCounts.get(name.toLowerCase())??0)+1);
export function stockpileDisplayName(resource){
 const candidate=compactCandidates.get(resource.id)??resource.name;
 return compactCounts.get(candidate.toLowerCase())===1?candidate:resource.name;
}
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
export function stockpileSnapshot(state,report,balances=inventoryTotals(playerInventories(state,report)),rates=stockpileRates(state),transit=stockpileTransit(state,report)){
 const entries=new Map();
 for(const resource of catalog){
  const totals=balances[resource.id]??{stored:0,reserved:0,available:0};
  const flows=rates.amounts.get(resource.id);
  entries.set(resource.id,stockpileDisplayStats({resource,id:resource.id,...totals,
   production:rates.span?(flows?.production??0)/rates.span:null,consumption:rates.span?(flows?.consumption??0)/rates.span:null},transit.get(resource.id)??0));
 }
 return {span:rates.span,entries,owned:[...entries.values()].filter(row=>row.stored>0).length};
}
export const isStockActive=row=>Boolean(row.stored||row.production||row.consumption||row.transit);
export function normalizedStockpileWatch(value){
 return Array.isArray(value?.ids)?new Set(value.ids.map(canonicalAnimalGood).filter(id=>catalogIds.has(id))):null;
}
export function trackedStockpileIds(snapshot,watch){
 return watch===null?new Set([...snapshot.entries.values()].filter(isStockActive).map(row=>row.id)):new Set([...watch].filter(id=>snapshot.entries.has(id)));
}

const metricLabels=Object.fromEntries(STOCKPILE_FIELDS.map(f=>[f.id,f.label]));
const metricShort=Object.fromEntries(STOCKPILE_FIELDS.map(f=>[f.id,f.short]));
const defaults=()=>normalizeStockpileDisplay(DEFAULT_STOCKPILE_DISPLAY,catalogIds);
// This breakdown is computed only for the explicitly inspected good. Group physical
// stock under its associated owned settlement; retain remote/unlinked owned stores.
function stockpileOwnerHolders(state){
 const towns=new Map((state.settlements??[]).filter(t=>t.ownerId===state.playerId).map(t=>[t.id,t]));
 const holders=new Map([...towns,...(state.facilities??[]).filter(f=>f.ownerId===state.playerId).map(f=>[f.id,f])]);
 return {towns,holders};
}
export function stockpileStorageLocations(state,report,id,limit=5,scope){
 if(!state?.playerId||!catalogIds.has(id))return {shown:[],remaining:0,remainingStored:0};
 const owned=(scope?.inventories??playerInventories(state,report)).filter(inv=>(inv.goods?.[id]??0)>0);
 if(!owned.length)return {shown:[],remaining:0,remainingStored:0};
 const {towns,holders}=scope??stockpileOwnerHolders(state);
 const grouped=new Map();
 for(const inv of owned){
  const holder=holders.get(inv.holderId),location=towns.get(holder?.settlementId)??holder;
  const key=location?.id??null,row=grouped.get(key)??{name:location?.name??'Other owned storage',ticks:0};
  row.ticks+=quantityTicks(id,inv.goods[id]);grouped.set(key,row);
 }
 const rows=[...grouped.values()].sort((a,b)=>b.ticks-a.ticks||a.name.localeCompare(b.name));
 const shown=rows.slice(0,limit).map(row=>({name:row.name,stored:quantityFromTicks(id,row.ticks)}));
 const remaining=rows.slice(limit);
 return {shown,remaining:remaining.length,remainingStored:quantityFromTicks(id,remaining.reduce((n,r)=>n+r.ticks,0))};
}
function previewStockpileGood(context,snapshot,id,inspect,openCatalogue,{natural=false,otherGoods=[],locations}={}){
 const row=snapshot.entries.get(id);
 if(!row)return null;
 const extra=element('div',null,'stockpile-preview-details'),metrics=element('dl',null,'stockpile-preview-metrics');
 extra.dataset.stockpileGood=id;
 if(natural){
  const heading=element('strong','National stockpile · ','stockpile-preview-heading');
  heading.append(catalogueLink(id,null,'good',openCatalogue));extra.append(heading);
 }
 metrics.setAttribute('aria-label','National stockpile quantities');
 for(const field of STOCKPILE_FIELDS){
  const value=row[field.id],dd=element('dd',formatStockpileField(row,field.id),'stockpile-'+field.id);
  dd.dataset.stockpileField=field.id;dd.dataset.active=String(Boolean(value));dd.dataset.sign=value>0?'positive':value<0?'negative':'neutral';
  metrics.append(element('dt',field.label),dd);
 }
 if(inspect)extra.append(button('Inspect supply',inspect));
 extra.append(metrics);
 locations??=stockpileStorageLocations(context.state,context.report,id);
 if(locations.shown.length){
  const local=element('dl',null,'stockpile-preview-locations');local.setAttribute('aria-label','Stock by settlement or storage site');
  for(const {name,stored} of locations.shown)local.append(element('dt',name),element('dd',formatScaledQuantity(id,stored)));
  if(locations.remaining)local.append(element('dt',locations.remaining+' other location'+(locations.remaining===1?'':'s')),element('dd',formatScaledQuantity(id,locations.remainingStored)));
  extra.append(element('strong','Stored by settlement or site','stockpile-preview-heading'),local);
 }
 if(natural&&otherGoods.length){
  const other=element('p',null,'stockpile-preview-note');
  other.append('Other harvested goods on hand: ');
  otherGoods.forEach((good,i)=>{
   if(i)other.append(' · ');
   other.append(catalogueLink(good,null,'good',openCatalogue));
   const product=snapshot.entries.get(good);
   if(product)other.append(' '+formatStockpileField(product,'stored'));
  });
  extra.append(other);
 }
 const nation=context.state.nations?.find(n=>n.id===context.state.playerId);
 const relationships=catalogueGoodRelationshipPreview(id,nation,openCatalogue);
 if(relationships)extra.append(relationships);
 extra.append(element('p','Stock snapshot when opened. '+(snapshot.span?'Rates: last '+snapshot.span+' completed day'+(snapshot.span===1?'':'s')+'. ':'Rates: awaiting first completed day. ')+'Net excludes trade and losses; supply uses free stock / observed use. — means no recorded rate or estimate.','stockpile-preview-note'));
 return {extra};
}
function createRow(resource,display,{configurable=false,onWatch,onFavorite,onCatalogue,onPreview}={}){
 const row=element('div',null,'stockpile-grid-row');row.dataset.resourceId=resource.id;row.setAttribute('role','row');
 const cell=className=>{const node=element('span',null,className);node.setAttribute('role','cell');return node;};
 let watch,star;
 if(configurable){
  const track=cell('stockpile-check-cell');watch=element('input');watch.type='checkbox';watch.setAttribute('aria-label','Watch '+resource.name);
  watch.addEventListener('change',()=>onWatch(resource.id,watch.checked));
  star=button('☆',()=>onFavorite(resource.id),'stockpile-star');star.setAttribute('aria-label','Favorite '+resource.name);
  track.append(watch,star);row.append(track);
 }
 const item=cell('stockpile-item'),name=element('span',stockpileDisplayName(resource),'stockpile-name');name.style.setProperty('--stockpile-item-color',resource.color);
 const icon=display.icons?contentIcon(resource):null;
 const ref=button(null,null,'catalogue-inline stockpile-item-link');ref.setAttribute('aria-label',resource.name);if(icon)ref.append(icon);ref.append(name);
 ref.addEventListener('click',onCatalogue);bindCatalogueReference(ref,resource.id,'good',undefined,{content:()=>onPreview(resource.id),side:'near'});item.append(ref);
 row.append(item);
 const cells=new Map();
 for(const key of display.fields){const c=cell('stockpile-quantity stockpile-'+key);c.setAttribute('aria-label',metricLabels[key]);row.append(c);cells.set(key,c);}
 let previous;
 return {row,update(data,tracked,favorite){
  if(watch&&watch.checked!==tracked)watch.checked=tracked;
  if(star){star.textContent=favorite?'★':'☆';star.setAttribute('aria-pressed',String(favorite));}
  if(previous&&display.fields.every(key=>previous[key]===data[key]))return;
  previous=data;row.dataset.empty=String(!isStockActive(data));
  for(const [key,c] of cells){let value=data[key];c.textContent=formatStockpileField(data,key);c.dataset.active=String(Boolean(value));c.dataset.sign=value>0?'positive':value<0?'negative':'neutral';c.title=metricLabels[key]+': '+c.textContent;}
 }};
}
function columnHead(display,configurable){
 const row=element('div',null,'stockpile-grid-row stockpile-columns');row.setAttribute('role','row');
 if(configurable){const c=element('span','', 'stockpile-check-cell');c.setAttribute('role','columnheader');c.setAttribute('aria-label','Track and favorite');row.append(c);}
 const good=element('span','Good');good.setAttribute('role','columnheader');row.append(good);
 for(const key of display.fields){const field=STOCKPILE_FIELDS.find(f=>f.id===key),cell=element('span',metricShort[key]);cell.setAttribute('role','columnheader');cell.setAttribute('aria-label',field.label);cell.title=field.title;row.append(cell);}
 return row;
}
function categoryLabel(label,count){const row=element('div',null,'stockpile-group-label');row.append(element('strong',label),element('small',count));return row;}
export function createStockpileGamebar({hoverHost,panelHost,onNavigate,inspectSupply}){
 let context,campaignKey,watch=null,favorites=new Set(),display=defaults(),snapshot,summaryCount=0,summaryInventories,summaryOwner,lastPaint=-Infinity,
 balanceRef,balanceOwner,balances,ownedInventories,holderScope,scopeTowns,scopeFacilities,scopeOwner,
 historyRef,historyOwner,historyDay,rates,routeRef,missionRef,transit,hoverActive=false,anchor,hoverLimit=0,observer;
 let presets=loadStockpilePresets(catalogIds);
 const panel=element('section',null,'stockpile-floating');panel.id='gamebar-stockpile-panel';panel.dataset.helpSurface='';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','stockpile-window-title');
 const head=element('header',null,'stockpile-window-header'),titleBlock=element('div'),title=element('h2','National stockpile');title.id='stockpile-window-title';
 titleBlock.append(title,element('p','Physical inventory and watched goods'));
 const closeButton=button('×',()=>close(true),'stockpile-window-close');closeButton.setAttribute('aria-label','Close stockpile');head.append(titleBlock,closeButton);
 const controls=element('div',null,'stockpile-window-controls'),search=element('input');search.type='search';search.placeholder='Find a good…';search.setAttribute('aria-label','Search stockpile goods');
 const auto=button('Auto-watch active',()=>{watch=null;persist();paint(true);},'stockpile-action'),clear=button('Clear watchlist',()=>{watch=new Set();favorites.clear();persist();paint(true);},'stockpile-action');
 const status=element('p',null,'stockpile-watch-status');status.setAttribute('role','status');
 const showAll=element('input');showAll.type='checkbox';showAll.setAttribute('aria-label','Show all catalogue goods');const allLabel=element('label',null,'stockpile-show-all');allLabel.append(showAll,element('span','Show all goods'));
 const actions=element('div',null,'stockpile-watch-actions');actions.append(auto,clear,allLabel);
 const customize=element('details',null,'stockpile-customize');customize.append(element('summary','Display & presets'));
 const form=element('div',null,'stockpile-display-form');customize.append(form);
 const metricControls=new Map(),displayChecks=new Map(),selects=new Map();
 const labelControl=(label,input)=>{const l=element('label');l.append(input,element('span',label));return l;};
 const changeDisplay=()=>{persist();paint(true);};
 const checks=element('div',null,'stockpile-metric-checks');
 for(const [key,label] of Object.entries(metricLabels)){const input=element('input');input.type='checkbox';input.setAttribute('aria-label','Show '+label);input.onchange=()=>{display.fields=Object.keys(metricLabels).filter(k=>metricControls.get(k)?.checked);if(!display.fields.length)display.fields=['stored'];syncControls();changeDisplay();};metricControls.set(key,input);checks.append(labelControl(label,input));}
 form.append(checks);
 const options=element('div',null,'stockpile-display-options');
 for(const [key,label,values] of [['columns','Columns',['auto','1','2','3','4']],['density','Density',['compact','comfortable']],['groupBy','Group by',['category','alphabetical']]]){
  const input=element('select');input.setAttribute('aria-label',label);
  for(const value of values){const option=element('option',value[0].toUpperCase()+value.slice(1));option.value=value;input.append(option);}
  input.onchange=()=>{display[key]=key==='columns'&&input.value!=='auto'?Number(input.value):input.value;changeDisplay();};selects.set(key,input);options.append(labelControl(label,input));
 }
 for(const [key,label] of [['icons','Show icons'],['colors','Resource colors'],['showDepleted','Show watched depleted goods']]){const input=element('input');input.type='checkbox';input.setAttribute('aria-label',label);input.onchange=()=>{display[key]=input.checked;changeDisplay();};displayChecks.set(key,input);options.append(labelControl(label,input));}
 form.append(options);
 const presetBar=element('div',null,'stockpile-preset-bar'),presetSelect=element('select'),presetName=element('input');presetSelect.setAttribute('aria-label','Stockpile preset');presetName.placeholder='Preset name';presetName.setAttribute('aria-label','Preset name');presetName.maxLength=60;
 const apply=button('Apply preset',()=>applyPreset(),'stockpile-action'),save=button('Save preset',()=>savePreset(),'stockpile-action'),remove=button('Delete preset',()=>deletePreset(),'stockpile-action');presetBar.append(presetSelect,apply,presetName,save,remove);form.append(presetBar);
 controls.append(search,actions,status,customize);
 const full=element('div',null,'stockpile-view stockpile-view-full'),fullGroups=element('div',null,'stockpile-groups');full.append(fullGroups);full.setAttribute('role','table');full.setAttribute('aria-label','National stockpile');
 const panelNote=element('p',null,'stockpile-description');panel.append(head,controls,full,panelNote);panelHost.append(panel);
 const hover=element('div',null,'stockpile-hover'),hoverStatus=element('p',null,'stockpile-watch-status'),hoverView=element('div',null,'stockpile-view'),hoverGroups=element('div',null,'stockpile-groups'),hoverNote=element('p',null,'stockpile-description');
 hoverView.setAttribute('role','table');hoverView.setAttribute('aria-label','Watched national stockpile');hoverView.append(hoverGroups);hover.append(hoverStatus,hoverView,hoverNote);hoverHost.append(hover);
 const views=new Map(),expanded=new Map(),loaded=new Map();let signature='';
 function tracked(){return new Set([...trackedStockpileIds(snapshot,watch),...favorites]);}
 function config(){return normalizeStockpileDisplay({...display,watch:watch===null?null:[...watch],favorites:[...favorites]},catalogIds);}
 function persist(){if(campaignKey)savePreference(preferencePrefix+campaignKey,config());}
 function makeCustom(){if(watch===null)watch=tracked();}
 function setWatch(id,checked){makeCustom();if(checked)watch.add(id);else{watch.delete(id);favorites.delete(id);}persist();paint(true);}
 function setCategory(ids,checked){makeCustom();for(const id of ids){if(checked)watch.add(id);else{watch.delete(id);favorites.delete(id);}}persist();paint(true);}
 function setFavorite(id){if(favorites.has(id))favorites.delete(id);else{favorites.add(id);if(watch)watch.add(id);}persist();paint(true);}
 function syncControls(){for(const [key,input] of metricControls)input.checked=display.fields.includes(key);for(const [key,input] of displayChecks)input.checked=display[key];for(const [key,input] of selects)input.value=String(display[key]);}
 function refreshPresets(selected=''){presetSelect.replaceChildren();for(const [value,label] of [['','Choose preset…'],...BUILTIN_STOCKPILE_PRESETS.map(p=>['builtin:'+p.id,p.name]),...presets.map(p=>['custom:'+p.id,p.name])]){const opt=element('option',label);opt.value=value;presetSelect.append(opt);}presetSelect.value=selected;remove.disabled=!presetSelect.value.startsWith('custom:');}
 presetSelect.onchange=()=>{remove.disabled=!presetSelect.value.startsWith('custom:');};
 function loadConfig(raw){display=normalizeStockpileDisplay(raw,catalogIds);watch=display.watch===null?null:new Set(display.watch);favorites=new Set(display.favorites);syncControls();}
 function applyPreset(){const value=presetSelect.value,p=(value.startsWith('builtin:')?BUILTIN_STOCKPILE_PRESETS:presets).find(p=>p.id===value.slice(value.indexOf(':')+1));if(!p)return;loadConfig(p.config);changeDisplay();}
 function savePreset(){const name=presetName.value.trim();if(!name)return;const old=presets.find(p=>p.name.toLowerCase()===name.toLowerCase()),id=old?.id??('user-'+crypto.randomUUID());presets=saveStockpilePresets([...presets.filter(p=>p.id!==id),{id,name,config:config()}],catalogIds);refreshPresets('custom:'+id);presetName.value='';status.textContent='Preset saved: '+name;}
 function deletePreset(){if(!presetSelect.value.startsWith('custom:'))return;presets=saveStockpilePresets(presets.filter(p=>p.id!==presetSelect.value.slice(7)),catalogIds);refreshPresets();}
 function close(focus=false){dismissHelpTipWithin(panel);if(focus&&anchor?.isConnected)anchor.focus({preventScroll:true});panel.hidden=true;anchor?.setAttribute('aria-expanded','false');signature='';}
 function position(){if(panel.hidden||!anchor?.isConnected)return;const box=anchor.getBoundingClientRect();panel.style.left=Math.max(8,Math.min(box.left,innerWidth-panel.offsetWidth-8))+'px';panel.style.top=Math.max(8,box.bottom+7)+'px';panel.style.maxHeight=Math.max(90,innerHeight-box.bottom-16)+'px';}
 addEventListener('resize',()=>{paint(true);position();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden&&!document.querySelector('dialog[open]'))close(true);});
 function toggle(anchorButton){if(!panel.hidden){close();return;}if(!context)return;hideHover();anchor=anchorButton;panel.hidden=false;anchor?.setAttribute('aria-expanded','true');syncControls();paint(true);position();}
 function ensureSnapshot(){
  const {state,report}=context;
  if(balanceRef!==state.inventories||balanceOwner!==state.playerId||!balances){balanceRef=state.inventories;balanceOwner=state.playerId;ownedInventories=playerInventories(state,report);balances=inventoryTotals(ownedInventories);snapshot=null;}
  if(historyRef!==state.economicHistory||historyOwner!==state.playerId||historyDay!==state.day||!rates){historyRef=state.economicHistory;historyOwner=state.playerId;historyDay=state.day;rates=stockpileRates(state);snapshot=null;}
  if(routeRef!==state.transportRoutes||missionRef!==state.council?.missions||!transit){routeRef=state.transportRoutes;missionRef=state.council?.missions;transit=stockpileTransit(state,report);snapshot=null;}
  snapshot??=stockpileSnapshot(state,report,balances,rates,transit);return snapshot;
 }
 function itemPreview(id,inspect,openCatalogue,options={}){
  if(!context?.state?.playerId||!catalogIds.has(id))return null;
  const {state,report}=context;
  if(!state.nations?.some(n=>n.id===state.playerId))return null;
  const current=ensureSnapshot();
  let locations={shown:[],remaining:0,remainingStored:0};
  if((current.entries.get(id)?.stored??0)>0){
   if(scopeTowns!==state.settlements||scopeFacilities!==state.facilities||scopeOwner!==state.playerId||!holderScope){
    scopeTowns=state.settlements;scopeFacilities=state.facilities;scopeOwner=state.playerId;
    holderScope=stockpileOwnerHolders(state);
   }
   locations=stockpileStorageLocations(state,report,id,5,{...holderScope,inventories:ownedInventories});
  }
  return previewStockpileGood(context,current,id,inspect,openCatalogue,{...options,locations});
 }
 function note(){
  const fields=display.fields,parts=[];
  if(fields.includes('stored'))parts.push('Stock includes reservations.');
  if(fields.includes('transit'))parts.push('Cargo is owned goods in transit.');
  if(fields.some(id=>['production','consumption','balance','days'].includes(id)))parts.push('Rates: observed over '+(snapshot.span||'up to 7')+' completed days.');
  if(fields.includes('balance'))parts.push('Net = made − used, excluding trade and losses.');
  if(fields.includes('days'))parts.push('Days = free stock / observed use.');
  return parts.join(' ');
 }
 function paint(force=false){
  if(!context||(!hoverActive&&panel.hidden))return;
  const now=performance.now();if(!force&&now-lastPaint<350)return;lastPaint=now;ensureSnapshot();
  const selected=tracked(),configurable=!panel.hidden,query=search.value.trim().toLowerCase(),source=configurable?catalog.filter(r=>query?[r.name,r.id,r.group,...r.tags].some(value=>value?.toLowerCase().includes(query)):showAll.checked||isStockActive(snapshot.entries.get(r.id))||selected.has(r.id)):catalog.filter(r=>selected.has(r.id)&&(display.showDepleted||snapshot.entries.get(r.id).stored>0||snapshot.entries.get(r.id).transit>0||favorites.has(r.id)));
  const grouped=configurable?orderedGroups.map(([name,r])=>[name,source.filter(s=>s.group===name),r]):[['Favorites',source.filter(r=>favorites.has(r.id)),[]],...orderedGroups.map(([name,r])=>[name,source.filter(s=>s.group===name&&!favorites.has(s.id)),r])];
  if(display.groupBy==='alphabetical'){const alphabetical=source.filter(r=>configurable||!favorites.has(r.id)).sort((a,b)=>a.name.localeCompare(b.name));grouped.splice(configurable?0:1,grouped.length,...[...new Set(alphabetical.map(r=>r.name[0].toUpperCase()))].map(letter=>[letter,alphabetical.filter(r=>r.name[0].toUpperCase()===letter),catalog.filter(r=>r.name[0].toUpperCase()===letter)]));}
  const groupsShown=grouped.filter(([,items])=>items.length||(configurable&&!query&&display.groupBy==='category'));
  const view=configurable?full:hoverView,container=configurable?fullGroups:hoverGroups,host=configurable?panel:hoverHost.closest('#gamebar-tooltip'),minWidth=(configurable?155:134)+STOCKPILE_FIELDS.filter(f=>display.fields.includes(f.id)).reduce((sum,f)=>sum+f.minWidth,0),desired=display.columns==='auto'?Math.min(4,Math.max(1,Math.ceil(source.length/20))):Number(display.columns)||1,columns=Math.max(1,Math.min(desired,Math.max(1,source.length),Math.floor((innerWidth-40)/minWidth)));
  // Give dense multi-column views enough name space to avoid wrapping
  // routine item names into two rows. The width is still clamped to viewport.
  const roomyWidth=columns>1?Math.max(minWidth+16,display.fields.length===1?260:minWidth+66):minWidth+16;
  host?.style.setProperty('--stockpile-width',Math.min(innerWidth-16,columns*roomyWidth+30)+'px');view.style.setProperty('--ledger-columns',columns);view.style.setProperty('--metric-count',display.fields.length);view.style.setProperty('--ledger-min-width',minWidth+'px');view.dataset.density=display.density;view.dataset.colors=String(display.colors);view.dataset.configurable=String(configurable);view.dataset.columns=String(columns);if(!configurable)hoverLimit=Math.max(hoverLimit,columns*35);
  status.textContent=selected.size+' watched · '+favorites.size+' favorites · '+summaryCount+' goods in stock · '+catalog.length+' catalogue goods';hoverStatus.textContent=selected.size+' watched · '+favorites.size+' favorites · '+(watch===null?'Auto-watch active goods':'Custom watchlist');
  panelNote.textContent=hoverNote.textContent=note();auto.setAttribute('aria-pressed',String(watch===null));
  const next=JSON.stringify([configurable,display,query,showAll.checked,groupsShown.map(([n,r])=>[n,r.map(x=>x.id)]),[...favorites],columns,hoverLimit,[...loaded]]);
  if(next!==signature){
   signature=next;observer?.disconnect();dismissHelpTipWithin(container);container.replaceChildren();views.clear();
   function appendRows(body,items){
    const currentSelection=tracked();for(const resource of items){const row=createRow(resource,display,{configurable,onWatch:setWatch,onFavorite:setFavorite,onCatalogue:()=>{close();hideHover();onNavigate?.();},onPreview:id=>itemPreview(id,()=>{
     close();hideHover();onNavigate?.();inspectSupply(id);
    },()=>{close();hideHover();onNavigate?.();})??{}});row.update(snapshot.entries.get(resource.id),currentSelection.has(resource.id),favorites.has(resource.id));views.set(resource.id,row);body.append(row.row);}
   }
   if(configurable){
    for(const [group,items,allResources] of groupsShown){
     const section=element('details',null,'stockpile-category');section.dataset.category=group;
     const label=categoryLabel(group,''),summary=element('summary',null,'stockpile-category-summary'),check=element('input');check.type='checkbox';check.setAttribute('aria-label','Watch all '+group);
     const ids=allResources.map(r=>r.id),n=ids.filter(id=>selected.has(id)).length;
     check.checked=n===ids.length&&n>0;check.indeterminate=n>0&&n<ids.length;label.lastChild.textContent=n+' / '+ids.length+' watched';
     check.onclick=e=>e.stopPropagation();check.onchange=()=>setCategory(ids,check.checked);summary.append(check,label);
     const body=element('div',null,'stockpile-category-body');section.append(summary,body);
     function populate(){
      for(const r of items)views.delete(r.id);
      dismissHelpTipWithin(body);body.replaceChildren();if(!section.open)return;
      const limit=loaded.get(group)??40;
      if(items.length){body.append(columnHead(display,true));appendRows(body,items.slice(0,limit));if(items.length>limit)body.append(button('Show '+Math.min(40,items.length-limit)+' more',()=>{loaded.set(group,limit+40);paint(true);},'stockpile-more-button'));}
      else body.append(element('p','No held or tracked goods here. Enable Show all goods to browse this category.','stockpile-description'));
     }
     section.open=query?true:expanded.get(group)??items.some(r=>isStockActive(snapshot.entries.get(r.id))||selected.has(r.id));
     section.ontoggle=()=>{if(!section.isConnected)return;if(!query)expanded.set(group,section.open);if(section.open!==Boolean(body.firstChild))populate();};
     populate();container.append(section);
    }
   }else{
    // Partition the visible row stream into approximately equal-height columns.
    // Account for group headers and repeat headings when a category spans columns.
    let remaining=hoverLimit;
    const queue=groupsShown.flatMap(([name,items])=>{
     const slice=items.slice(0,Math.max(0,remaining));remaining-=slice.length;
     return slice.length?[{name,items:slice,total:items.length,offset:0}]:[];
    });
    for(let c=0;c<columns&&queue.length;c++){
     const column=element('div',null,'stockpile-ledger-column');column.dataset.column=String(c+1);column.append(columnHead(display,false));container.append(column);
     const weight=queue.reduce((sum,g)=>sum+g.items.length-g.offset+1,0);
     const target=Math.ceil(weight/(columns-c));let used=0;
     while(queue.length){
      const part=queue[0],left=part.items.length-part.offset;
      if(c<columns-1&&used>0&&used+2>target)break;
      const take=c===columns-1?left:Math.min(left,Math.max(1,target-used-1));
      const section=element('section',null,'stockpile-category');section.dataset.category=part.name;
      section.append(categoryLabel(part.name+(part.offset?' · continued':''),part.total+' watched'));
      appendRows(section,part.items.slice(part.offset,part.offset+take));column.append(section);
      part.offset+=take;used+=take+1;if(part.offset===part.items.length)queue.shift();
      if(c<columns-1&&used>=target)break;
     }
    }
    if(source.length>hoverLimit){const sentinel=button('Show more watched goods…',()=>{hoverLimit+=columns*35;paint(true);},'stockpile-more-button stockpile-more-all');container.append(sentinel);if(typeof IntersectionObserver==='function'){observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){hoverLimit+=columns*35;paint(true);}},{root:hoverHost.closest('#gamebar-tooltip'),rootMargin:'100px'});observer.observe(sentinel);}}
   }
   if(!container.firstChild)container.append(element('p',configurable?'No goods match your search.':'No goods watched. Open Stockpile to choose goods.','stockpile-description'));
  }else for(const [id,row]of views)row.update(snapshot.entries.get(id),selected.has(id),favorites.has(id));
  // Refresh group checks even if the set of visible rows did not change.
  if(configurable)for(const [group,,allResources]of groupsShown){const section=[...container.children].find(node=>node.dataset.category===group);if(!section)continue;const check=section.querySelector('summary input'),label=section.querySelector('.stockpile-group-label small'),n=allResources.filter(r=>selected.has(r.id)).length;check.checked=n===allResources.length&&n>0;check.indeterminate=n>0&&n<allResources.length;label.textContent=n+' / '+allResources.length+' watched';}
  position();
 }
 search.oninput=()=>{loaded.clear();paint(true);};showAll.onchange=()=>{loaded.clear();paint(true);};
 function showHover(){if(!panel.hidden)return false;if(hoverActive){paint();return true;}hoverActive=true;hoverHost.hidden=false;hoverLimit=0;signature='';paint(true);return true;}
 function hideHover(){dismissHelpTipWithin(hoverHost);hoverActive=false;observer?.disconnect();signature='';hoverHost.hidden=true;}
 function reset(){context=null;campaignKey=null;watch=null;favorites=new Set();display=defaults();snapshot=null;balances=rates=transit=ownedInventories=holderScope=null;summaryCount=0;summaryInventories=null;summaryOwner=null;lastPaint=-Infinity;signature='';views.clear();expanded.clear();loaded.clear();hoverGroups.replaceChildren();fullGroups.replaceChildren();search.value='';showAll.checked=false;hideHover();close();}
 refreshPresets();
 // Generic Catalogue references lazy-open the exact same item snapshot as
 // ledger rows, without closing unrelated UI or re-running economic forecasts.
 setCatalogueItemPreviewProvider((id,options)=>itemPreview(id,inspectSupply?()=>{
  dismissHelpTip();inspectSupply(id);
 }:undefined,undefined,options));
 return {update(next){if(!next?.state?.playerId){reset();return;}const key=encodeURIComponent(next.projectId??next.state.id??'campaign')+':'+encodeURIComponent(next.state.playerId);
  if(key!==campaignKey){reset();campaignKey=key;const p=readPreference(preferencePrefix+key);loadConfig(p);}
  context=next;if(summaryInventories!==next.state.inventories||summaryOwner!==next.state.playerId){summaryInventories=next.state.inventories;summaryOwner=next.state.playerId;summaryCount=stockpileKindCount(next.state,next.report);}paint();
 },summary:()=>({value:number.format(summaryCount)+' kinds',ariaLabel:'Stockpile: '+number.format(summaryCount)+' distinct goods in stock'}),showHover,hideHover,toggle,close,reset,isOpen:()=>!panel.hidden};
}
