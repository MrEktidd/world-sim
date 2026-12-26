import {captureCommandTarget} from '../simulation/worker-command-guard.js';
import {button,element as el} from './ui.js';
import {catalogueLink} from './catalogue.js';
import {contentIcon} from './content-icons.js';
import {formatQuantity as qty,measurement} from '../simulation/quantity.js';
import {registry} from '../resources/registry.js';
import {processingRecipes} from '../definitions/production.js';
import {settlementMarket,complementaryTrade} from '../simulation/market-summary.js';
import {exchangeTravel} from '../simulation/council.js';
import {contractSuspension} from '../simulation/exchange.js';

export const commercePages=['trade-markets','trade-opportunities','trade-contracts','trade-dependencies','trade-history'];
const good=id=>registry.definitions.get(id)?.name??id;
const nfmt=n=>Number(n??0).toLocaleString(undefined,{maximumFractionDigits:1});
const known=(state,id)=>id===state.playerId||Object.hasOwn(state.council?.relations??{},id);
const name=(rows,id,fallback='Unknown settlement')=>rows.find(r=>r.id===id)?.name??fallback;
const note=text=>el('p',text,'commerce-note');
const card=(title,tone)=>{
 const root=el('section',null,'commerce-card');
 if(tone)root.dataset.tone=tone;
 root.append(el('h3',title));
 return root;
};
const metric=(label,value)=>{
 const root=el('div',null,'commerce-metric');
 root.append(el('small',label),el('strong',String(value)));
 return root;
};
const grid=(rows)=>{
 const root=el('div',null,'commerce-metrics');
 root.append(...rows.map(([label,value])=>metric(label,value)));return root;
};
function terms(deal){
 const row=el('div',null,'commerce-terms');
 for(const [direction,id,amount] of [['Send',deal.give,deal.q],['Receive',deal.get,deal.k]]){
  const item=el('div',null,'commerce-parcel');
  item.append(el('small',direction),catalogueLink(id,null,'good'),el('strong',qty(id,amount)));
  row.append(item);
 }
 return row;
}
function selectField(title,rows,value,change){
 const label=el('label',title,'civic-picker'),select=el('select');
 select.setAttribute('aria-label',title);
 select.append(...rows.map(row=>new Option(row.name,row.id,false,row.id===value)));
 select.onchange=()=>change(select.value);label.append(select);return label;
}
// Exposure refers only to visible completed deliveries in retained history,
// not to a hypothetical national import share or a promise of future supply.
export function retainedCommerceHistory(state){
 const council=state.council??{};
 return [...(council.tradeHistory??[]).map(deal=>({...deal,actorId:state.playerId})),
  ...(council.foreignHistory??[]).filter(deal=>known(state,deal.actorId)&&known(state,deal.key))]
  .sort((a,b)=>b.day-a.day);
}

// Review schedules and skip reasons can change whilst a contract is visible.
// Match its actual terms, never the stale position displayed in the list.
export function currentContractIndex(contracts,visible){
 const fields=['key','from','to','give','q','get','k','interval'];
 return (contracts??[]).findIndex(contract=>fields.every(field=>contract[field]===visible[field]));
}
const editing=control=>control?.matches('input:not([type=checkbox]):not([type=radio]),select,textarea,[contenteditable=true]');
const focusKey=control=>control?.dataset?.focusKey||control?.getAttribute('aria-label')||control?.textContent?.trim();
export function commerceWorkspace({host,open,negotiate,submit}){
 let state,world,campaign,localId,foreignId,view='all',search='',last=0,pendingPage=null;
 let sortKey='shortage',sortDirection=-1,shownLimit=30,delegationOpen=false,exportsOpen=false,restrictionsOpen=false;
 const townName=id=>name(state.settlements,id);
 const nationName=id=>name(state.nations,id,'Unknown partner');
 const getLocal=()=>state.settlements.filter(town=>town.ownerId===state.playerId);
 const foreignTowns=()=>state.settlements.filter(town=>town.ownerId!==state.playerId&&known(state,town.ownerId)).sort((a,b)=>Number(Boolean(state.council.relations[b.ownerId]?.preferred))-Number(Boolean(state.council.relations[a.ownerId]?.preferred))||nationName(a.ownerId).localeCompare(nationName(b.ownerId))||a.name.localeCompare(b.name));
 function render(page){
  const root=host(page);
  if(!root||root.hidden||!state?.playerId)return;
  const displayedState=state,displayedCampaign=campaign;
  const send=async input=>{
   const ok=await submit(input,{expectedTarget:captureCommandTarget(displayedState,input)});
   if(campaign===displayedCampaign&&!root.hidden)paint(page);
   return ok;
  };
  const local=getLocal(),town=local.find(t=>t.id===localId)??local[0];
  if(!town)return;
  localId=town.id;
  const chooseLocal=()=>selectField('Settlement',local,localId,id=>{localId=id;render(page);});
  const top=el('header',null,'commerce-header');
  root.replaceChildren(top);
  const heading={ 'trade-markets':'Settlement markets','trade-opportunities':'Commercial opportunities','trade-contracts':'Recurring contracts','trade-dependencies':'Supply dependencies','trade-history':'Delivered exchanges'}[page];
  top.append(el('p','Commerce','civic-kicker'),el('h2',heading));
  if(page==='trade-markets'){
   root.append(chooseLocal());
   const report=settlementMarket(state,world,town),goods=[...report.goods.values()];
   const summary=el('section',null,'commerce-market-summary');
   summary.append(el('h3',town.name));
   summary.append(grid([['Actual specialization',report.specialization?.definition?.name??'Generalist'],['Local export offers',report.offers.length],['Goods in demand',report.needs.length]]),
    note('Exportable stock includes local reserve protections; travel and cargo limits can reduce what ships. Reference values are per unit, not money.'),
    button('Compare opportunities',()=>open('trade-opportunities')));
   root.append(summary);
   const filters=el('div',null,'commerce-filters');
   const query=el('input');query.type='search';query.placeholder='Find a good';query.setAttribute('aria-label','Search settlement market');query.value=search;
   const choices=el('div',null,'commerce-filter-buttons');
   const marketRows=el('div',null,'commerce-goods');

   for(const [id,label] of [['all','All goods'],['needs','Demand'],['offers','Exportable']]){
    const control=button(label,()=>{view=id;shownLimit=30;for(const child of choices.children)child.setAttribute('aria-pressed',String(child===control));paintGoods();});
    control.setAttribute('aria-pressed',String(view===id));choices.append(control);
   }
   const columns=[
    ['id','Good','Open a catalogue entry for this commodity.'],
    ['available','Available','Unreserved local stock.'],
    ['reserved','Reserved','Stock committed to existing uses.'],
    ['exportable','Exportable','Estimated exportable amount after local market protections.'],
    ['shortage','Shortage','Estimated required amount; food types may be alternatives.'],
    ['value','Value / unit','Relative barter reference value. Not a currency.']
   ];
   function paintGoods(){
    const shown=goods.filter(row=>(view==='all'||view==='needs'&&row.shortage>0||view==='offers'&&row.exportable>0)&&good(row.id).toLowerCase().includes(search.toLowerCase()))
     .sort((a,b)=>sortDirection*(sortKey==='id'?good(a.id).localeCompare(good(b.id)):(a[sortKey]??0)-(b[sortKey]??0))||good(a.id).localeCompare(good(b.id)));
    marketRows.replaceChildren();
    const count=el('p',shown.length+' '+(shown.length===1?'good':'goods')+' · '+(view==='needs'?'In demand':view==='offers'?'Exportable':'All market entries'),'commerce-ledger-count');
    marketRows.append(count);
    if(!shown.length){marketRows.append(note('No goods match these filters.'));return;}
    const scroll=el('div',null,'commerce-ledger-scroll');
    scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Scrollable settlement market ledger');
    const table=el('table',null,'commerce-ledger');
    table.setAttribute('aria-label','Market stock, demand and reference values');
    const thead=el('thead'),headers=el('tr');
    for(const [key,label,hint] of columns){
     const cell=el('th');cell.scope='col';cell.title=hint;
     if(sortKey===key)cell.setAttribute('aria-sort',sortDirection===1?'ascending':'descending');
     const sort=button(label+(sortKey===key?(sortDirection===1?' ↑':' ↓'):''),()=>{
      sortDirection=sortKey===key?-sortDirection:key==='id'?1:-1;sortKey=key;paintGoods();
      marketRows.querySelector('[data-sort="'+key+'"]')?.focus({preventScroll:true});
     });
     sort.dataset.sort=key;sort.setAttribute('aria-label','Sort by '+label);cell.append(sort);headers.append(cell);
    }
    thead.append(headers);table.append(thead);
    const tbody=el('tbody');
    for(const row of shown.slice(0,shownLimit)){
     const line=el('tr');
     const item=el('th');item.scope='row';
     const label=el('div',null,'commerce-ledger-item');
     const definition=registry.definitions.get(row.id);
     if(definition)label.append(contentIcon(definition));
     label.append(catalogueLink(row.id,null,'good'));item.append(label);
     if(row.production||row.consumption){
      const flow=el('small', (row.production?'+ '+qty(row.id,row.production):'')+(row.production&&row.consumption?' / ':'')+(row.consumption?'− '+qty(row.id,row.consumption):'')+' / d','commerce-ledger-flow');
      flow.title='Recorded daily production / consumption averages';item.append(flow);
     }
     line.append(item);
     for(const [key] of columns.slice(1)){
      const amount=row[key]??0;
      const cell=el('td',key==='value'?nfmt(amount):qty(row.id,amount));
      if(amount===0)cell.dataset.tone='zero';
      else if(key==='shortage')cell.dataset.tone='warning';
      else if(key==='exportable')cell.dataset.tone='surplus';
      else if(key==='reserved')cell.dataset.tone='reserved';
      line.append(cell);
     }
     tbody.append(line);
    }
    table.append(tbody);scroll.append(table);marketRows.append(scroll);
    if(shown.length>shownLimit)marketRows.append(button('Show more · '+(shown.length-shownLimit),()=>{shownLimit+=30;paintGoods();}));
   }
   query.oninput=()=>{search=query.value;shownLimit=30;paintGoods();};filters.append(query,choices);root.append(filters,marketRows);paintGoods();
   const policy={enabled:false,releaseIdle:false,keepFree:4,...(town.commerceProduction?.automaticRival?{}:town.commerceProduction)};
   const delegation=el('details',null,'commerce-delegation');
   delegation.open=delegationOpen;
   delegation.ontoggle=()=>{if(delegation.isConnected)delegationOpen=delegation.open;};
   const headline=el('summary');
   headline.append('Workshop delegation',el('span',policy.enabled?'Enabled':'Off','civic-badge'));
   delegation.append(headline);
   delegation.append(note('Optional: plan workshop orders for actual contracts and household replacement due within 30 days. Manually owned orders stay yours.'));
   const save=(enabled,releaseIdle,keepFree)=>send({type:'commerce-production-policy',townId:town.id,enabled,releaseIdle,keepFree});
   const toggle=(title,checked,change,disabled=false)=>{
    const label=el('label',title,'toggle'),control=el('input');control.type='checkbox';control.checked=checked;control.disabled=disabled;
    control.setAttribute('aria-label',title);control.onchange=()=>{const requested=control.checked;control.checked=checked;change(requested);};label.append(control,el('span',null,'switch'));return label;
   };
   delegation.append(toggle('Automatically plan commercial orders',policy.enabled,enabled=>save(enabled,enabled&&policy.releaseIdle,policy.keepFree)),
    toggle('Release idle managed workshop crews',policy.releaseIdle,releaseIdle=>save(policy.enabled,releaseIdle,policy.keepFree),!policy.enabled));
   const reserve=el('label','Keep free workers','civic-picker'),count=el('input');
   count.type='number';count.min=0;count.max=100;count.step=1;count.value=policy.keepFree;count.disabled=!policy.enabled;
   count.onchange=()=>{if(count.reportValidity())save(policy.enabled,policy.releaseIdle,count.valueAsNumber);};reserve.append(count);
   delegation.append(reserve,note('Disabling delegation preserves paid batches. Worker release affects only the orders managed by delegation.'),button('Manage workshop orders',()=>open('industry')));
   const exports=policy.exports??{};
   const owner=state.nations.find(n=>n.id===state.playerId);
   const producible=new Set([...processingRecipes.values()].filter(recipe=>owner?.knowledge.includes(recipe.knowledge)).flatMap(recipe=>Object.keys(recipe.outputs)));
   for(const id of Object.keys(exports))producible.add(id);
   const exportTargets=el('details');
   exportTargets.open=exportsOpen;
   exportTargets.ontoggle=()=>{if(exportTargets.isConnected)exportsOpen=exportTargets.open;};
   exportTargets.append(el('summary','Export stock targets · '+Object.keys(exports).length),
    note('An export target encourages surplus production, not a protected reserve or guaranteed contract.'));
   if(producible.size){
    const choose=el('select');choose.setAttribute('aria-label','Export good');
    choose.append(...[...producible].sort((a,b)=>good(a).localeCompare(good(b))).map(id=>new Option(good(id),id)));
    const amount=el('input');amount.type='number';amount.min=0;amount.required=true;amount.setAttribute('aria-label','Export target quantity');
    const field=el('label',null,'civic-picker'),unit=el('span');field.append(unit,amount);
    const update=()=>{const id=choose.value;unit.textContent='Target ('+measurement(id).unit+')';amount.step=String(10**-measurement(id).precision);amount.value=exports[id]??0;};
    choose.onchange=update;update();
    exportTargets.append(choose,field,button('Set target',()=>{if(amount.reportValidity())send({type:'commerce-export-target',townId:town.id,resourceId:choose.value,amount:amount.valueAsNumber});}));
    for(const [id,quantity] of Object.entries(exports)){
     const line=el('div',null,'commerce-export-row');line.append(catalogueLink(id,null,'good'),el('strong',qty(id,quantity)),button('Remove',()=>send({type:'commerce-export-target',townId:town.id,resourceId:id,amount:0})));
     exportTargets.append(line);
    }
   }else exportTargets.append(note('Research a manufacturing recipe to establish an export target.'));
   delegation.append(exportTargets);
   root.append(delegation);
  }else if(page==='trade-opportunities'){
   root.append(chooseLocal());
   const foreign=foreignTowns(),destination=foreign.find(t=>t.id===foreignId)??foreign[0];
   if(!destination){root.append(note('No known commercial partners. Survey the frontier to establish a contact.'),button('Survey frontier',()=>open('frontier')));return;}
   foreignId=destination.id;
   root.append(selectField('Foreign settlement',foreign.map(t=>({...t,name:(state.council.relations[t.ownerId]?.preferred?'★ ':'')+t.name+' · '+nationName(t.ownerId)})),foreignId,id=>{foreignId=id;render(page);}));
   const key=destination.ownerId,relation=state.council.relations[key];
   const travel=exchangeTravel(state,world,key,town.id,destination.id);
   const tile=card(town.name+' ↔ '+destination.name);
   const choice=!relation?.embargo&&travel?complementaryTrade(state,world,town,destination,travel,relation):null;
   if(relation?.embargo)tile.append(note('Embargo · new trade suspended.'));
   else if(!travel)tile.append(note('No reachable trail for these settlements.'));
   else if(choice){tile.append(terms(choice),grid([['Round trip',travel+' days']]),note('Suggested terms reflect current market conditions. Final reserve, standing, labor and cargo checks occur in negotiation.'));}
   else tile.append(note('No complementary offer meets the current market conditions.'));
   tile.append(button('Negotiate exchange',()=>negotiate(key,town.id,destination.id),'primary'),button('View diplomatic contacts',()=>open('relations')));
   root.append(tile);
   const policy=card('Commercial relationship · '+nationName(key));
   const preference=el('label','Preferred commercial partner','toggle'),preferred=el('input');
   preferred.type='checkbox';preferred.checked=Boolean(relation?.preferred);
   preferred.setAttribute('aria-label','Preferred commercial partner');
   preferred.onchange=()=>{const requested=preferred.checked;preferred.checked=Boolean(relation?.preferred);send({type:'council',action:'prefer-partner',key,preferred:requested});};
   preference.append(preferred,el('span',null,'switch'));
   policy.append(preference,note('Preferred contacts appear first. You can still negotiate with other eligible partners.'));
   const restrictions=el('details');
   restrictions.open=restrictionsOpen;restrictions.ontoggle=()=>{if(restrictions.isConnected)restrictionsOpen=restrictions.open;};
   const blocked=relation?.exportBlocked??[];
   restrictions.append(el('summary','Restricted exports · '+blocked.length),
    note('Block selected goods on new outbound exchanges to this partner. Existing cargo in transit is unaffected.'));
   const localGoods=settlementMarket(state,world,town)?.goods??new Map();
   const goods=[...localGoods.keys()].filter(id=>!blocked.includes(id)).sort((a,b)=>good(a).localeCompare(good(b)));
   if(goods.length){
    const select=el('select');select.setAttribute('aria-label','Good to restrict');
    select.append(...goods.map(id=>new Option(good(id),id)));
    restrictions.append(select,button('Restrict export',()=>send({type:'council',action:'restrict-export',key,resourceId:select.value,restricted:true})));
   }else restrictions.append(note('No additional goods appear in the selected local market.'));
   for(const id of blocked){
    const line=el('div',null,'commerce-export-row');line.append(catalogueLink(id,null,'good'),button('Allow export',()=>send({type:'council',action:'restrict-export',key,resourceId:id,restricted:false})));restrictions.append(line);
   }
   policy.append(restrictions);root.append(policy);
  }else if(page==='trade-contracts'){
   const contracts=(state.council?.contracts??[]).map((row,index)=>({row,index}));
   const foreign=(state.council?.foreignContracts??[]).filter(row=>known(state,row.actorId)&&known(state,row.key)).map(row=>({row}));
   if(!contracts.length&&!foreign.length)root.append(note('No known recurring agreements.'),button('Find opportunities',()=>open('trade-opportunities')));
   for(const {row,index} of [...contracts,...foreign]){
    const yours=index!==undefined;
    const tile=card(townName(row.from)+' ↔ '+townName(row.to));
    tile.append(note(yours?'Your agreement':'Known foreign agreement'),terms(row),
     grid([['Review interval',row.interval+' days'],['Next review','Day '+(row.due+1)]]));
    const suspension=contractSuspension(state,row);if(suspension)tile.append(note('Suspended · '+suspension));
    if(row.lastSkip)tile.append(note('Last review skipped: '+row.lastSkip));
    if(yours){
     const cancel=button('End agreement',()=>{
      // The index belongs to the shown row; the worker checks its exact
      // immutable terms before changing the authoritative agreement.
      send({type:'council',action:'cancel-exchange',key:row.key,index});
     });
     cancel.dataset.focusKey=JSON.stringify(['end',row.key,row.from,row.to,row.give,row.get,row.q,row.k,row.interval]);
     tile.append(cancel,button('View caravans',()=>open('caravans')));
    }
    root.append(tile);
   }
  }else{
   const history=retainedCommerceHistory(state);
   if(page==='trade-history'){
    root.append(note('Completed exchanges only · retained transaction history.'));
    if(!history.length)root.append(note('No known caravan has completed a barter yet.'));
    for(const deal of history){
     const tile=card(townName(deal.from)+' ↔ '+townName(deal.to));
     tile.append(note('Day '+(deal.day+1)+' · '+(deal.actorId===state.playerId?'Your exchange':'Known foreign exchange')),terms(deal));root.append(tile);
    }
   }else{
    root.append(chooseLocal(),note('Track actual imported goods and current commitments for this settlement. A shortage is a market estimate; it does not prove a disrupted agreement caused it.'));
    const recent=history.filter(row=>row.actorId===state.playerId&&row.from===town.id);
    const commitments=(state.council?.contracts??[]).filter(row=>row.from===town.id);
    const groups=Map.groupBy([...recent,...commitments],row=>row.get);
    const market=settlementMarket(state,world,town);
    if(!groups.size)root.append(note('No completed imports or signed recurring exchanges for this settlement.'));
    for(const [id,rows] of groups){
     const tile=card(good(id));tile.append(catalogueLink(id,null,'good'));
     const local=market?.goods.get(id);
     if(local)tile.append(grid([['Available locally',qty(id,local.available)],['Estimated shortage',qty(id,local.shortage)]]));
     else tile.append(note('No current local market estimate for this good.'));
     const partners=Map.groupBy(rows,row=>row.key);
     for(const [key] of partners){
      const received=recent.filter(row=>row.get===id&&row.key===key);
      const signed=commitments.filter(row=>row.get===id&&row.key===key);
      const rel=state.council.relations[key],source=el('div',null,'commerce-dependency-source');
      source.append(el('strong',nationName(key)),grid([['Retained deliveries',received.length],['Received',qty(id,received.reduce((sum,row)=>sum+row.k,0))],['Current agreements',signed.length]]));
      for(const contract of signed){const status=contractSuspension(state,contract);source.append(note((status?'Suspended · '+status:'Recurring · '+qty(id,contract.k)+' every '+contract.interval+' days')+(contract.lastSkip?' · '+contract.lastSkip:'')));}
      if(!signed.length)source.append(note('Prior supplier · no current recurring agreement'+(rel?.embargo?' · embargo in force':'')));
      tile.append(source);
     }
     if(partners.size===1)tile.append(note('One source in the retained record and current agreements. Consider alternatives.'));
     tile.append(button('Compare alternatives',()=>open('trade-opportunities')),button('Review agreements',()=>open('trade-contracts')));
     root.append(tile);
    }
   }
  }
 }
 function paint(page){
  const root=host(page);
  if(!root||root.hidden)return;
  const scroll=root.querySelector('.commerce-ledger-scroll');
  const left=scroll?.scrollLeft??0,top=scroll?.scrollTop??0;
  const before=document.activeElement,focused=root.contains(before)?focusKey(before):null;
  pendingPage=null;
  last=performance.now();render(page);
  const nextScroll=root.querySelector('.commerce-ledger-scroll');
  if(nextScroll){nextScroll.scrollLeft=left;nextScroll.scrollTop=top;}
  // Keep keyboard navigation stable on a live rebuild. Avoid guessing when
  // several controls share the same label.
  if(focused){
   const matches=[...root.querySelectorAll('button,input,select,summary')].filter(control=>focusKey(control)===focused);
   if(matches.length===1&&!matches[0].disabled)matches[0].focus({preventScroll:true});
  }
 }
 // The next live update flushes a pending repaint as soon as an editor is
 // left. Don't rebuild synchronously on blur: that can remove the button
 // the player has just pressed, before its click event runs.
 return {reset(){campaign=null;localId=foreignId=null;view='all';search='';last=0;pendingPage=null;sortKey='shortage';sortDirection=-1;shownLimit=30;delegationOpen=false;exportsOpen=false;restrictionsOpen=false;},
  update(next,size,id,fromClock=false){
   if(campaign!==id){campaign=id;pendingPage=null;localId=foreignId=null;view='all';search='';sortKey='shortage';sortDirection=-1;shownLimit=30;delegationOpen=false;exportsOpen=false;restrictionsOpen=false;}
   state=next;world=size;
   const page=commercePages.find(id=>host(id)&&!host(id).hidden);
   if(!page)return;
   if(fromClock){
    if(host(page).contains(document.activeElement)&&editing(document.activeElement)){pendingPage=page;return;}
    if(pendingPage!==page&&performance.now()-last<500)return;
   }
   paint(page);
  }};
}
