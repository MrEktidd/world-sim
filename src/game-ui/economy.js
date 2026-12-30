import {foodForecastCard,selectsFoodWorksite} from './worksite-food.js';
import {foodOutlook} from '../simulation/food-outlook.js';
import {incomingFood} from '../simulation/food-security.js';
import {foodDays,foodFlowText,rationCount} from './food-alert.js';
import {bindCatalogueReference,catalogueLink,catalogueMaterials,illustratedLabel} from './catalogue.js';
import {contentIcon} from './content-icons.js';
import {dataChart} from './chart.js';
import {populationPanel} from './population-panel.js';
import {ageBands} from '../definitions/scenarios.js';
import {recipeMaterials,siteRecipes} from '../definitions/production.js';
import {facilityReport} from '../simulation/production.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {isPlayerResource,registry} from '../resources/registry.js';
import {cohortTotal,demographicBreakdown,MAX_AGE} from '../simulation/demographics.js';
import {economicIndex,inventoryTotals,localInventories,nationalEconomy,workforceReport,workforceSummary,workplaceReport} from '../simulation/economy.js';
import {inventoryId,inventoryUsage} from '../simulation/inventory.js';
import {formatQuantity,formatScaledQuantity} from '../simulation/quantity.js';
import {button,dataTable,element,stats} from './ui.js';

const numeric=value=>value.toLocaleString(undefined,{maximumFractionDigits:2});

const percent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});

export function demographicChart(cohorts){
 const total=cohortTotal(cohorts);
 const options={title:'Age distribution',xLabel:'Age (years)',yLabel:'Residents per year of age',
  exploreLabel:'Explore residents by year of age',emptyMessage:'No residents to chart.'};
 if(!total)return dataChart({...options,points:[]});
 const oldest=Math.max(...Object.keys(cohorts).filter(age=>cohorts[age]>0).map(Number));
 const lastAge=Math.min(MAX_AGE,Math.max(20,20*Math.ceil(oldest/20)));
 const points=Array.from({length:lastAge+1},(_,age)=>({
  label:String(age),value:cohorts[age]??0,tone:ageBands.findLastIndex(({min})=>age>=min),
 }));
 let cumulative=0,middleLow,middleHigh;
 for(const [age,{value}] of points.entries()){
  cumulative+=value;
  if(middleLow===undefined&&cumulative>=Math.ceil(total/2))middleLow=age;
  if(cumulative>Math.floor(total/2)){middleHigh=age;break;}
 }
 const xTicks=points.flatMap((_,age)=>age%20===0||age===lastAge?[age]:[]);
 return dataChart({...options,points,xTicks,initialIndex:middleHigh,
  defaultReadout:'Median age '+numeric((middleLow+middleHigh)/2),
  formatPoint:({label,value})=>'Age '+label+' · '+numeric(value)+(value===1?' resident':' residents'),
  formatValue:numeric,
  breakdown:demographicBreakdown(cohorts).map(({name,range,count},tone)=>({
   label:name,detail:'Ages '+range,value:numeric(count),share:percent.format(count/total),tone,
  })),
  table:{label:'Exact age counts',columns:['Age','Residents'],
   rows:()=>points.filter(({value})=>value>0).map(({label,value})=>[label,numeric(value)])},
 });
}

function capacitySummary(inventories,name,expanded){
 const section=element('section',undefined,'inventory-capacity');
 section.append(element('h3','Storage capacity','ledger-heading'));
 if(!inventories.length)section.append(element('p','No storage assigned.','ledger-empty'));
 for(const [index,inventory] of inventories.entries()){
  const {massKg,volumeM3,capacity,overcapacity}=inventoryUsage(inventory);
  const label=name?.(inventory.holderId)??(inventories.length>1?'Storage '+(index+1):'Local storage');
  const card=element(inventories.length>1?'details':'div',undefined,'storage-capacity-card');
  if(inventories.length>1){
   card.open=expanded.get(inventory.id)??(index===0);
   const summary=element('summary',label);
   if(overcapacity)summary.append(element('span','Over capacity','storage-warning'));
   card.append(summary);
   card.addEventListener('toggle',()=>{if(card.isConnected)expanded.set(inventory.id,card.open);});
  }else{
   const title=element('h4',label);
   if(overcapacity)title.append(element('span','Over capacity','storage-warning'));
   card.append(title);
  }

  const meters=element('div',undefined,'storage-capacity-metrics');
  for(const [name,used,limit,unit] of [['Mass',massKg,capacity.massKg,'kg'],['Space',volumeM3,capacity.volumeM3,'m³']]){
   const row=element('div',undefined,'storage-meter');
   const usedText=numeric(used)+' '+unit,limitText=limit===undefined?'No limit':numeric(limit)+' '+unit;
   const amount=element('div',undefined,'storage-meter-value');
   amount.append(element('strong',usedText),element('span',limit===undefined?'No limit':'of '+limitText));
   row.append(element('span',name,'storage-meter-label'),amount);
   if(limit!==undefined&&limit>0){
    const bar=element('meter');
    bar.max=limit;bar.value=Math.min(used,limit);bar.high=limit*.9;
    bar.setAttribute('aria-label',label+' '+name.toLowerCase()+': '+usedText+' of '+limitText);
    if(used>limit)row.dataset.over='true';
    row.append(bar);
   }
   meters.append(row);
  }
  card.append(meters);
  if(capacity.tags)card.append(element('p','Accepts '+capacity.tags.join(', '),'ledger-note'));
  section.append(card);
 }
 return section;
}

function updateLedgerQuantity(cell,id,value){
 const text=formatScaledQuantity(id,value),space=text.lastIndexOf(' ');
 cell.classList.toggle('ledger-zero',value===0);
 cell.firstElementChild.textContent=text.slice(0,space);
 cell.lastElementChild.textContent=text.slice(space+1);
}
function ledgerQuantity(id,value,field){
 const cell=element('span',undefined,'ledger-quantity');
 cell.dataset.field=field;
 cell.append(element('strong'),' ',element('small'));
 updateLedgerQuantity(cell,id,value);
 return cell;
}

export function inventoryPanel(inventories,{capacity=false,name,transit}={}){
 const root=element('section',undefined,'economic-panel stock-ledger');
 const national=transit!==undefined;
 if(national)root.classList.add('national-stock-ledger');
 let rows=[];
 const expanded=new Map();
 const capacitySlot=element('div');
 if(capacity)root.append(capacitySlot);
 const ledger=element('section',undefined,'ledger-list');
 const heading=element('div',undefined,'ledger-header');
 const title=element('h3',national?'Stock and cargo':'Stock on hand','ledger-heading');
 const count=element('span',undefined,'ledger-count');
 count.setAttribute('role','status');
 heading.append(title,count);
 const controls=element('div',undefined,'inventory-filters ledger-filters');
 const search=element('input'),category=element('select'),sort=element('select');
 search.type='search';search.placeholder='Find goods…';search.setAttribute('aria-label','Search goods');
 category.setAttribute('aria-label','Resource category');
 sort.setAttribute('aria-label','Sort inventory');
 sort.append(new Option('Name','name'),new Option('Category','category'),new Option('In stock first','available'),new Option('Stored mass','mass'));
 controls.append(search,category,sort);
 const table=element('table',undefined,'ui-table ledger-table');
 table.setAttribute('aria-label','Inventory quantities');
 const columns=element('colgroup');
 const fields=['stored','available','reserved',...(national?['transit']:[])];
 for(const field of ['goods',...fields])columns.append(element('col',undefined,'ledger-'+field+'-column'));
 const empty=element('p',undefined,'ledger-empty');
 const pagination=element('div',undefined,'geographic-actions ledger-pagination');
 const previous=button('Previous',()=>{page--;render();}),next=button('Next',()=>{page++;render();});
 pagination.append(previous,next);
 let page=0,painted=[];
 function render(){
  const query=search.value.trim().toLowerCase();
  const matched=rows.filter(({resource,id})=>(!category.value||resource.group===category.value)&&
   [resource.name,id,resource.group,...resource.tags].some(value=>value.toLowerCase().includes(query)));
  matched.sort((a,b)=>sort.value==='category'?a.resource.group.localeCompare(b.resource.group)||a.resource.name.localeCompare(b.resource.name):
   sort.value==='available'?Number(b.available>0)-Number(a.available>0)||a.resource.name.localeCompare(b.resource.name):
   sort.value==='mass'?(b.resource.components.storage?.massKg??5)*b.stored-(a.resource.components.storage?.massKg??5)*a.stored:
   a.resource.name.localeCompare(b.resource.name));
  page=Math.min(page,Math.max(0,Math.ceil(matched.length/40)-1));
  const start=page*40;
  const shown=matched.slice(start,start+40);
  // Preserve row identity (including catalogue links, focus and tooltips)
  // on clock updates. Only rebuild when filters, sort or stock membership
  // change the visible row order; quantities update in place.
  if(painted.length===shown.length&&shown.every((row,i)=>row.id===painted[i].row.id)&&table.tBodies.length){
   for(const [i,row] of shown.entries()){
    const prior=painted[i];
    for(const [j,key] of fields.entries())if(row[key]!==prior.row[key])
     updateLedgerQuantity(prior.cells[j],row.id,row[key]);
    prior.row=row;
   }
  }else{
   painted=[];
   dataTable(table,['Goods','Stored','Available','Reserved',...(national?['In transit']:[])],shown.map(row=>{
    const link=button(null,null,'ledger-item-link');
    bindCatalogueReference(link,row.id,'good');
    link.setAttribute('aria-label',row.resource.name);
    const text=element('span',undefined,'ledger-item-text');
    text.append(element('small',row.resource.group,'inventory-category'),
     element('span',row.resource.name,'ledger-item-name catalogue-term'));
    link.append(contentIcon(row.resource),text);
    const cells=fields.map(key=>ledgerQuantity(row.id,row[key],key));
    painted.push({row,cells});
    return [link,...cells];
   }));
   table.prepend(columns);
  }
  table.hidden=!matched.length;
  empty.hidden=Boolean(matched.length);
  empty.textContent=rows.length?'No goods match these filters.':national?'Nothing stored or in transit yet.':'Nothing in storage yet.';
  count.textContent=matched.length>40?String(start+1)+'–'+Math.min(start+40,matched.length)+' of '+matched.length:
   matched.length+' '+(matched.length===1?'entry':'entries');
  previous.disabled=!page;next.disabled=start+40>=matched.length;
  pagination.hidden=matched.length<=40;
 }
 search.oninput=category.onchange=sort.onchange=()=>{page=0;render();};
 ledger.append(heading,controls,table,empty,pagination,element('p',national?'Available stock excludes reserved goods. Cargo is counted separately until unloaded.':'Available stock excludes reserved goods.','ledger-note'));
 root.append(ledger);
 root.updateInventories=(next,inTransit=transit)=>{
  const totals=inventoryTotals(next);
  rows=[...new Set([...Object.keys(totals),...(inTransit?.keys()??[])])].filter(isPlayerResource)
   .map(id=>({id,resource:registry.definitions.get(id),stored:0,available:0,reserved:0,
    ...totals[id],transit:inTransit?.get(id)??0}));
  const groups=[...new Set(rows.map(({resource})=>resource.group))].sort(),prior=category.value;
  if(category.options.length!==groups.length+1||groups.some((group,i)=>category.options[i+1].value!==group)){
   category.replaceChildren(new Option('All types',''),...groups.map(group=>new Option(group,group)));
   category.value=groups.includes(prior)?prior:'';
  }
  if(capacity)capacitySlot.replaceChildren(capacitySummary(next,name,expanded));
  render();
 };
 root.updateInventories(inventories);
 return root;
}

const categoryGlyph={food:'❧',materials:'◆',processing:'⚙',construction:'⚒',logistics:'⇄',services:'⌂'};
function labourMeter(workers,report){
 const meter=element('span',undefined,'labour-meter');
 meter.style.setProperty('--share',100*workers/Math.max(1,report.eligible,report.assigned)+'%');
 return meter;
}

export function workforcePanel(report,assign,reassign,forecastFor,retain){
 const root=element('section',undefined,'economic-panel'),summary=element('dl');
 stats(summary,[['Population',report.population],['Eligible workers',report.eligible],
  ['Assigned',report.assigned],['Free · unassigned',report.unassigned],
  ['Supply carriers away · included in assigned',report.activeCarriers]]);
 root.append(summary);
 if(report.overcommitted)root.append(element('p',report.overcommitted+' more carriers committed than locally eligible. Free labour elsewhere cannot cover this shortfall.','geographic-warning'));
 const jobs=report.workplaces;
 if(!jobs)return root;
 if(!jobs.length){
  root.append(element('p','No active workplaces in this settlement.'));
  return root;
 }
 const distribution=element('div',undefined,'labour-distribution');
 for(const group of [...report.categories,{id:'free',label:'Free',workers:report.unassigned}]){
  const item=element('span',(categoryGlyph[group.id]??'○')+' '+group.label+' · '+group.workers);
  item.append(labourMeter(group.workers,report));
  distribution.append(item);
 }
 root.append(distribution);
 const names=new Map();
 for(const {site} of jobs)names.set(site.name,(names.get(site.name)??0)+1);
 const displayName=site=>names.get(site.name)>1?site.name+' · '+site.id.slice(-8):site.name;
 const pageSize=30;
 const search=element('input'),staffing=element('select'),list=element('div');
 search.type='search';search.placeholder='Search workplaces';search.setAttribute('aria-label','Search workplaces');
 staffing.setAttribute('aria-label','Filter staffing');
 staffing.append(new Option('All staffing levels',''),new Option('Understaffed','under'),
  new Option('Fully staffed','full'),new Option('Unstaffed','empty'));
 const filters=element('div',undefined,'inventory-filters');
 filters.append(search,staffing);

 const move=element('form',undefined,'staffing-form');
 const heading=element('strong'),sourceSearch=element('input'),from=element('select'),amount=element('input');
 sourceSearch.type='search';sourceSearch.placeholder='Find a staffed workplace';sourceSearch.setAttribute('aria-label','Find a staffed source workplace');
 from.setAttribute('aria-label','Move workers from');
 amount.type='number';amount.min=1;amount.step=1;amount.required=true;amount.setAttribute('aria-label','Workers to reassign');
 const moveSubmit=element('button','Reassign');moveSubmit.type='submit';
 const moveForecast=foodForecastCard({title:'If reassigned',compact:true,showActual:false});
 function previewMove(){
  const count=amount.valueAsNumber;
  const enabled=target&&!amount.disabled&&amount.validity.valid&&Number.isSafeInteger(count)&&selectsFoodWorksite(target.site)&&forecastFor;
  moveForecast.update(enabled?forecastFor(target.site,target.workers+count,refreshMoveForecast):null);
 }
 const refreshMoveForecast=()=>{if(move.isConnected)previewMove();};
 const candidates=jobs.filter(job=>job.workers>0&&!job.committed);
 const byId=new Map(candidates.map(job=>[job.site.id,job]));
 let target;
 function updateLimits(){
  const source=byId.get(from.value);
  amount.max=source?Math.min(target.maximum-target.workers,source.workers):0;
  if(source&&(!amount.valueAsNumber||amount.valueAsNumber>Number(amount.max)))amount.value=1;
  amount.disabled=moveSubmit.disabled=!source;
  previewMove();
 }
 function updateSources(){
  const query=sourceSearch.value.trim().toLowerCase();
  from.replaceChildren(...candidates.filter(job=>job.site.id!==target.site.id&&displayName(job.site).toLowerCase().includes(query))
   .slice(0,100).map(job=>new Option(displayName(job.site)+' · '+job.workers+' assigned',job.site.id)));
  updateLimits();
 }
 function chooseTarget(job){
  target=job;
  heading.textContent='Reassign to '+displayName(job.site);
  sourceSearch.value='';amount.value=1;
  updateSources();
  move.hidden=false;
  sourceSearch.focus();
 }
 from.onchange=updateLimits;sourceSearch.oninput=updateSources;amount.oninput=previewMove;
 move.onsubmit=event=>{
  event.preventDefault();
  reassign(from.value,target.site.id,amount.valueAsNumber);
 };
 move.hidden=true;
 move.append(heading,sourceSearch,from,amount,moveSubmit,button('Cancel',()=>{move.hidden=true;}),moveForecast.root);

 const pagination=element('div',undefined,'geographic-actions'),count=element('span');
 const previous=button('Previous',()=>{page--;render();}),next=button('Next',()=>{page++;render();});
 pagination.append(previous,count,next);
 let page=0;
 function render(){
  const query=search.value.trim().toLowerCase();
  const matches=jobs.filter(job=>displayName(job.site).toLowerCase().includes(query)&&
   (!staffing.value||(staffing.value==='empty'?job.workers===0:staffing.value==='under'?job.workers<job.required:job.workers>=job.required)));
  const start=page*pageSize;
  const visible=new Set(matches.slice(start,start+pageSize));
  list.replaceChildren();
  for(const group of report.categories){
   const rows=group.jobs.filter(job=>visible.has(job));
   if(!rows.length)continue;
   const section=element('details',undefined,'labour-group');
   const title=element('summary',group.label+' · '+group.workers);
   section.append(title);
   const populate=()=>{
    if(section.open&&section.childElementCount===1)section.append(...rows.map(jobForm));
   };
   section.ontoggle=populate;
   section.open=jobs.length<=10||Boolean(query||staffing.value);
   populate();
   list.append(section);
  }
  function jobForm(job){
   const {site,workers,required,maximum,status}=job;
   const form=element('form',undefined,'staffing-form'),label=element('label',displayName(site));
   const number=element('input');
   number.type='number';number.min=0;number.max=Math.min(maximum,workers+report.unassigned);number.step=1;number.value=workers;number.required=true;
   number.title='Enter 0–'+number.max+' workers using this settlement’s unassigned labour pool.';
   label.append(number);
   const save=element('button','Assign');save.type='submit';
   number.disabled=save.disabled=Boolean(job.committed||job.planningOnly&&!workers);
   const priority=element('select');
   priority.setAttribute('aria-label','Retention for '+displayName(site));
   for(const level of ['low','normal','high'])priority.append(new Option(level,level));
   priority.value=site.retention??'normal';
   priority.disabled=Boolean(job.planningOnly&&!workers);
   let savedRetention=priority.value;
   priority.onchange=()=>{
    if(retain(site.id,priority.value))savedRetention=priority.value;
    else priority.value=savedRetention;
   };
   const retention=element('label','Retention ');
   retention.append(priority);
   form.append(label,save,element('small',job.planningOnly?status:status+' · '+required+' needed · '+maximum+' maximum',
    !job.planningOnly&&workers<required?'geographic-warning':undefined));
   if(workers&&!job.committed)form.append(button('Release all',()=>assign(site.id,0)));
   if(retain&&!job.duty)form.append(retention);
   if(job.embedded)form.append(element('small','Includes worksite hauling'));
   if(site.lifecycle==='planned'&&site.construction)form.append(element('small',site.construction.phase==='plan'?
    'Queue construction at this site to begin.':'Construction · '+site.construction.phase));
   if(!report.unassigned&&workers<maximum)form.append(element('small','No free workers here'));
   if(forecastFor&&!job.planningOnly&&selectsFoodWorksite(site)){
    const preview=foodForecastCard({title:'If assigned',compact:true,showActual:false});
    form.append(preview.root);
    let timer;
    const refresh=()=>preview.update(number.validity.valid&&Number.isSafeInteger(number.valueAsNumber)?
     forecastFor(site,number.valueAsNumber,refreshAssignedForecast):null);
    const refreshAssignedForecast=()=>{if(form.isConnected)refresh();};
    number.addEventListener('focus',refresh);
    number.addEventListener('input',()=>{
     clearTimeout(timer);
     timer=setTimeout(()=>{if(form.isConnected)refresh();},100);
    });
   }
   form.onsubmit=event=>{event.preventDefault();assign(site.id,number.valueAsNumber);};
   if(reassign&&workers<maximum&&candidates.length>Number(workers>0))
    form.append(button('Move workers here',()=>chooseTarget(job)));
   return form;
  }
  count.textContent=matches.length?String(start+1)+'–'+Math.min(start+pageSize,matches.length)+' of '+matches.length:'No matching workplaces';
  previous.disabled=!page;next.disabled=start+pageSize>=matches.length;
  previous.hidden=next.hidden=matches.length<=pageSize;
 }
 search.oninput=staffing.onchange=()=>{page=0;render();};
 root.append(element('small','Retention applies only when labour falls. Active trips and food protection come first.'),filters,move,list,pagination);
 render();
 return root;
}

export function settlementPanel(state,town,tab,{assign,reassign,select,radius,forecastFor,retain}){
 if(tab==='population')return populationPanel(state,town,demographicChart);
 if(tab==='workforce')return workforcePanel(workforceReport(state,town),assign,reassign,forecastFor,retain);
 if(tab==='storage'){
  const panel=inventoryPanel(localInventories(state,town.id,radius),{capacity:true,name:id=>economicIndex(state).holders.get(id)?.name});
  panel.dataset.settlementInventory=town.id;
  const food=element('section',undefined,'entity-section');
  const rows=element('dl');
  food.append(element('h3','Food supply'),rows);
  panel.prepend(food);
  panel.updateFood=(current,settlement)=>{
   const {meal,days,rations,demand,workLoss,flow}=foodOutlook(current,settlement,radius);
   const incoming=incomingFood(current,settlement),delivery=incoming.find(item=>item.days!==null);
   const portions=items=>{
    const pairs=Object.entries(items??{});
    if(!pairs.length)return 'None';
    const value=element('span');
    pairs.forEach(([id,amount],index)=>{
     if(index)value.append(', ');
     value.append(catalogueLink(id,null,'good'),' · '+formatScaledQuantity(id,amount));
    });
    return value;
   };
   const status=meal?.shortfall?numeric(meal.shortfall)+' rations short · '+meal.shortageDays+
    (meal.shortageDays===1?' consecutive day':' consecutive days'):
    !meal?'Meals begin on the next day':meal.demand?'Everyone fed':'No residents';
   stats(rows,[['Days of food',days===null?'No daily demand':numeric(days)+' days'],
    ['Available food',numeric(rations)+' rations'],['Daily demand',demand+' rations'],
    ['Recent supply',foodFlowText(flow)],
    ['Next expected delivery',delivery?rationCount(delivery.rations)+' in ~'+foodDays(delivery.days):
     incoming.length?'Food waiting to unload':'None underway'],
    ['Yesterday’s deliveries',meal?portions(meal.delivered):'No meal recorded'],
    ['Yesterday’s meals',meal?portions(meal.eaten):'No meal recorded'],['Food status',status],
    ...(workLoss?[['Hunger effect',numeric(workLoss*100)+'% fewer non-food workshop hours']]:[])]);
  };
  panel.updateFood(state,town);
  return panel;
 }
 const list=element('ul',undefined,'economic-entities');
 const linked=(economicIndex(state).bySettlement.get(town.id)??[]).filter(site=>Boolean(site.region)===(tab==='worksites'));
 for(const site of linked){
  const item=element('li');
  item.append(button(site.name,()=>select(site),'entity-action'),
   element('small',site.construction?facilityPhase[site.construction.phase]:site.lifecycle==='planned'?'Planned':geographicDefinitions.get(site.definitionId).name));
  list.append(item);
 }
 if(linked.length)return list;
 return element('p',tab==='worksites'?'No associated worksites.':'No associated buildings.');
}

export function nationalPanels(state,{select},changed,report=nationalEconomy(state),transit=new Map()){
 const panels={};
 if(changed.inventory)panels.inventory=inventoryPanel(report.inventories,{transit});
 if(changed.demographics){
  const demographics=element('div'),settlements=element('dl');
  const updateShelter=next=>stats(settlements,[['Shelter capacity',next.housing],['Residents without shelter',next.unhoused]]);
  updateShelter(report);
  const population=populationPanel(state,null,demographicChart,report.cohorts);
  demographics.append(settlements,population);
  demographics.updateDemographics=(current,next,cohortsChanged)=>{
   population.updatePopulation(current,null,cohortsChanged?next.cohorts:null);
   if(cohortsChanged)updateShelter(next);
  };
  panels.demographics=demographics;
 }
 if(!changed.workforce)return panels;
 const workforce=workforcePanel(report),towns=element('ul',undefined,'economic-entities');
 const search=element('input');
 search.type='search';search.placeholder='Find a settlement';search.setAttribute('aria-label','Find a settlement labour pool');
 const controls=element('div',undefined,'inventory-filters');
 const previous=button('Previous',()=>{page--;renderTowns();}),next=button('Next',()=>{page++;renderTowns();});
 let page=0;
 function renderTowns(){
  const query=search.value.trim().toLowerCase(),filtered=report.towns.filter(town=>town.name.toLowerCase().includes(query));
  towns.replaceChildren(...filtered.slice(page*40,page*40+40).map(town=>{
   const detail=workforceSummary(state,town),item=element('li');
   item.append(button(town.name,()=>select(town,'workforce'),'entity-action'),
    element('small',detail.population+' residents · '+detail.eligible+' eligible · '+detail.unassigned+' free · '+detail.assigned+' assigned · '+detail.activeCarriers+' committed'+
     (detail.overcommitted?' · short '+detail.overcommitted:'')));
   return item;
  }));
  previous.disabled=!page;next.disabled=(page+1)*40>=filtered.length;
  previous.hidden=next.hidden=filtered.length<=40;
 }
 search.oninput=()=>{page=0;renderTowns();};
 controls.append(search,previous,next);
 workforce.append(element('p','Workers stay in their settlement. Select a town to manage its jobs.'),controls,towns);
 renderTowns();
 panels.workforce=workforce;
 return panels;
}

export const facilityPhase={plan:'Plan',waiting:'Waiting for materials',building:'Building',operational:'Operational'};

// A small flow diagram shows the exact recipe and its actual input blockers.
// The recipe's alternative requirements are kept intact: a representative icon
// is decorative, not a promise that one particular eligible good is required.
function recipeMaterialRow(requirement,failed=false){
 const row=element('li',undefined,'facility-flow-material');
 row.dataset.blocked=String(failed);
 const id=requirement.goods[0];
 if(requirement.goods.length===1&&!requirement.alternative){
  const link=button(null,null,'catalogue-inline');
  link.append(illustratedLabel(id));
  bindCatalogueReference(link,id,'good');
  row.append(link,element('strong',formatQuantity(id,requirement.amount),'facility-flow-quantity'));
 }else{
  const icon=contentIcon(registry.definitions.get(id)??{id},{item:true});
  icon.title='Example compatible material';
  row.append(icon,catalogueMaterials([requirement]));
 }
 if(failed)row.append(element('small','Not covered','facility-flow-short'));
 return row;
}

function facilityProgress(label,unit){
 const root=element('div',undefined,'facility-progress'),head=element('div',undefined,'facility-progress-head');
 const value=element('span'),bar=element('progress');
 bar.max=1;bar.value=0;bar.setAttribute('aria-label',label);
 head.append(element('span',label),value);root.append(head,bar);
 return {root,update(current,total){
  value.textContent=numeric(current)+' / '+numeric(total)+' '+unit;
  bar.max=Math.max(total,1);bar.value=Math.max(0,Math.min(current,total));
  bar.setAttribute('aria-valuetext',value.textContent);
 }};
}

function facilityAdvisorReadout(report,live){
 const {status,workers,recipe,missing,workLoss,workersForFastestBatch}=report;
 const advice=[];
 if(missing.length)advice.push(['warning','Supply first',
  'These requirements are not fully covered by usable local stock. Nearby goods may be reserved or earmarked; secure enough for '+
  (live.construction.phase==='operational'?'the complete batch.':'the construction cost.')]);
 else if(status==='Output storage is full')advice.push(['warning','Make room for production','Free local storage or arrange delivery to another settlement so the next output can be stored.']);
 else if(status==='Outside the settlement storage network')advice.push(['warning','Reconnect this workplace','It needs a valid connection to its supporting settlement before materials can move.']);
 else if(status==='Missing recipe knowledge')advice.push(['warning','Research is required','Choose a known recipe or complete the research needed for this one.']);
 else if(status==='Choose a recipe')advice.push(['neutral','Choose a recipe','Compare the recipe inputs and outputs, then explicitly assign the recipe that serves local demand.']);
 else if(status==='No crew assigned'||status==='No builders assigned')advice.push(['warning','Assign labour','Move available workers here using the supporting settlement workforce controls.']);
 else if(status==='Ready to queue construction')advice.push(['neutral','Queue the plan','Authorize construction when the settlement has materials and workers to spare.']);
 else if(status==='All orders paused or complete'||status==='Complete'||status==='Stock target met'||status==='Paused')
  advice.push(['neutral','No active work required','Review the active production orders if you want this workplace to continue making goods.']);
 if(recipe&&Number.isFinite(workersForFastestBatch)&&workersForFastestBatch>0&&workers>workersForFastestBatch){
  const excess=workers-workersForFastestBatch;
  advice.push(['neutral','Possible labour reallocation',workersForFastestBatch+' '+(workersForFastestBatch===1?'worker reaches':'workers reach')+
   ' the fastest batch time. Consider reassigning '+excess+' '+(excess===1?'worker':'workers')+' if needed elsewhere.']);
 }
 if(workLoss)advice.push(['warning','Hunger is reducing productivity',numeric(workLoss*100)+'% fewer workshop hours. Improve local food supply to restore pace.']);
 if(!advice.length)advice.push(['neutral',live.batch?'Batch underway':'No immediate intervention','Monitor supply, labour and demand before commissioning more production.']);
 return advice;
}

export function facilityProduction(state,site,radius,command,{advisorOnly=false,openWorkforce}={}){
 const root=element('section',undefined,'entity-section facility-operation');
 const def=geographicDefinitions.get(site.definitionId);
 const {construction:job}=site,owned=site.ownerId===state.playerId;
 const building=job.phase!=='operational',recipes=siteRecipes.get(site.definitionId);
 const report=element('dl',undefined,'facility-facts');
 const statusLine=element('p',null,'supply-runway facility-status');
 const flow=element('div',undefined,'facility-flow');
 const flowHeading=element('div',undefined,'facility-flow-heading');
 const flowBody=element('div',undefined,'facility-flow-body');
 const input=element('section',undefined,'facility-flow-input'),inputRows=element('ul',undefined,'facility-flow-list');
 const process=element('section',undefined,'facility-flow-process'),processTitle=element('strong'),work=facilityProgress('Work done','worker-hours'),elapsed=facilityProgress('Elapsed time','days minimum');
 const output=element('section',undefined,'facility-flow-output'),outputRows=element('ul',undefined,'facility-flow-list');
 const inputHeading=element('h4','Inputs per batch'),outputHeading=element('h4','Outputs per batch');
 input.append(inputHeading,inputRows);
 const processIcon=contentIcon(def,{item:false});
 process.append(processIcon,processTitle,work.root,elapsed.root);
 output.append(outputHeading,outputRows);
 const arrow=()=>{const span=element('span','›','facility-flow-arrow');span.setAttribute('aria-hidden','true');return span;};
 flowBody.append(input,arrow(),process,arrow(),output);flow.append(flowHeading,flowBody);
 const advisor=element('section',undefined,'facility-advice');
 advisor.append(element('h3','Advisor','ledger-heading'));
 const advisorRows=element('div',undefined,'facility-advice-list');advisor.append(advisorRows);
 let refreshForm,flowKey,adviceKey,reportKey;
 root.dataset.facilityProduction=site.id;
 root.append(element('h3',advisorOnly?(building?'Construction advice':'Production advice'):!building&&recipes?'Processing':'Construction','ledger-heading'),statusLine);
 if(!advisorOnly&&owned&&job.phase==='plan')root.append(button('Queue construction',()=>command({type:'queue-construction',id:site.id}),'entity-action'));
 if(!advisorOnly&&owned&&!building&&recipes){
  const form=element('form',undefined,'staffing-form facility-recipe-form'),label=element('label','Assigned recipe'),select=element('select');
  const nation=state.nations.find(nation=>nation.id===site.ownerId);
  select.append(new Option('No recipe',''));
  const groups=new Map();
  for(const recipe of recipes.filter(row=>nation.knowledge.includes(row.knowledge))){
   if(recipe.family&&!groups.has(recipe.family)){
    const group=element('optgroup');
    group.label=recipe.family;groups.set(recipe.family,group);select.append(group);
   }
   (groups.get(recipe.family)??select).append(new Option(recipe.name,recipe.id));
  }
  select.value=site.recipeId??'';
  const submit=element('button','Set recipe'),lock=element('small',undefined,'facility-recipe-lock');
  const refreshSelectionNote=()=>{
   const pending=!select.disabled&&select.value!==(displayedRecipe??'');
   lock.hidden=!select.disabled&&!pending;
   if(pending)lock.textContent='Selection not applied. The current recipe is shown below until Set recipe is pressed.';
  };
  select.onchange=refreshSelectionNote;
  submit.type='submit';
  form.onsubmit=event=>{
   event.preventDefault();
   command({type:'set-facility-recipe',id:site.id,recipeId:select.value||null});
  };
  let displayedRecipe=site.recipeId;
  refreshForm=live=>{
   if(displayedRecipe!==live.recipeId){displayedRecipe=live.recipeId;select.value=live.recipeId??'';}
   select.disabled=submit.disabled=Boolean(live.batch||live.orders?.length);
   lock.textContent=live.batch?'Recipe locked until the current batch finishes.':live.orders?.length?'Manage queued recipes in the Industry orders panel.':'';
   refreshSelectionNote();
  };
  label.append(select);form.append(label,submit,lock);root.append(form);
 }
 if(!advisorOnly)root.append(report,flow);
 if(advisorOnly){advisor.querySelector('h3').hidden=true;root.append(advisor);}
 // Keep local workforce action visible without requiring an unrelated tab.
 if(owned&&openWorkforce)root.append(button('Manage workforce',openWorkforce,'entity-action facility-workforce-link'));
 root.refresh=current=>{
  const live=economicIndex(current).holders.get(site.id);
  if(!live?.construction)return;
  const job=live.construction;
  refreshForm?.(live);
  const result=facilityReport(current,live,radius);
  const {status,workers,recipe,missing,workLoss,minimumDays,crewHours,expectedDays,workersForFastestBatch,requiredHours,capacityLots}=result;
  statusLine.textContent=status;
  const blocked=Boolean(missing.length||status==='Output storage is full'||status==='Outside the settlement storage network'||status.startsWith('No ')||status==='Missing recipe knowledge');
  statusLine.classList.toggle('geographic-warning',blocked);
  statusLine.dataset.blocked=String(blocked);
  if(advisorOnly){
   const notes=facilityAdvisorReadout(result,live),key=JSON.stringify([notes,missing]);
   if(key!==adviceKey){
    adviceKey=key;
    advisorRows.replaceChildren(...notes.map(([tone,title,copy])=>{
     const card=element('article',undefined,'facility-advice-card');card.dataset.tone=tone;
     card.append(element('strong',title),element('p',copy));
     if(title==='Supply first'&&missing.length){const needs=element('p');needs.append('Requirements not covered: ',catalogueMaterials(missing));card.append(needs);}
     return card;
    }));
   }
   return;
  }
  const rows=[['Stage',facilityPhase[job.phase]]];
  flow.hidden=building||!recipe;
  if(building){
   rows.push(['Materials',catalogueMaterials(def.construction.materials)],
    ['Funding',job.phase==='building'?'Materials consumed':job.holds.length?'Materials reserved':'Awaiting reservation'],
    ['Builders',workers],['Progress',numeric(job.hours)+' / '+def.construction.hours+' worker-hours']);
  }else if(recipes){
   rows.push(['Crew',workers+(recipe?' · '+numeric(crewHours)+' effective work hours/day':'')]);
   if(workLoss)rows.push(['Hunger effect',numeric(workLoss*100)+'% fewer workshop hours'+(recipe&&minimumDays>recipe.days?' · at least '+minimumDays+' days per batch':'')]);
   if(recipe){
    rows.push(['Processing pace',expectedDays?('About '+expectedDays+(expectedDays===1?' day':' days')+' per batch · one batch at a time'):'One batch at a time · assign workers to begin']);
    if(capacityLots>1)rows.push(['Batch capacity',numeric(capacityLots)+' lots · '+numeric(live.batch?.lots??0)+' underway']);
    if(Number.isFinite(workersForFastestBatch)&&workersForFastestBatch>0&&workers>workersForFastestBatch)rows.push(['Staffing tip',workersForFastestBatch+' '+(workersForFastestBatch===1?'worker reaches':'workers reach')+' the fastest batch time']);
    if(live.lastBatchDay!==undefined)rows.push(['Last batch','Campaign day '+(live.lastBatchDay+1)]);
    const materials=recipeMaterials(recipe);
    // Missing rows are canonical cached requirements, not a count of missing
    // units. Mark an uncovered requirement and show its full recipe quantity.
    const key=JSON.stringify([recipe.id,missing,Boolean(live.batch)]);
    if(flowKey!==key){
     flowKey=key;
     flowHeading.replaceChildren(element('span','Recipe','facility-flow-kicker'),catalogueLink(recipe.id,null,'recipe'));
     inputRows.replaceChildren(...materials.map(req=>recipeMaterialRow(req,missing.includes(req))));
     outputRows.replaceChildren(...Object.entries(recipe.outputs).map(([id,amount])=>recipeMaterialRow({goods:[id],amount})));
    }
    inputHeading.textContent=capacityLots>1?'Inputs per lot':'Inputs per batch';
    outputHeading.textContent=capacityLots>1?'Outputs per lot':'Outputs per batch';
    processTitle.textContent=live.batch?'Batch in progress'+(live.batch.lots>1?' · '+live.batch.lots+' lots':''):def.name;
    work.update(live.batch?.hours??0,requiredHours);
    elapsed.update(Math.min(live.batch?current.day-live.batch.startedDay+1:0,minimumDays),minimumDays);
   }
  }
  if(missing.length)rows.push([building?'Construction requirements not covered':'Needed for batch',catalogueMaterials(missing)]);
  // Refresh only when values visibly change so catalogue hovers stay anchored.
  const probe=element('dl');stats(probe,rows);
  const key=JSON.stringify([recipe?.id,probe.textContent,[...probe.querySelectorAll('[data-catalogue-ref]')].map(el=>el.dataset.catalogueRef)]);
  if(key!==reportKey){reportKey=key;report.replaceChildren(...probe.childNodes);}
 };
 root.refresh(state);
 return root;
}

export function facilityWorkforce(state,entity,select){
 const town=economicIndex(state).holders.get(entity.settlementId);
 if(!town)return null;
 const row=workplaceReport(state,entity);
 if(!row)return null;
 const panel=element('section',undefined,'entity-section');
 panel.append(element('h3','Workplace staffing'),
  element('p',row.status+' · '+row.workers+' assigned · '+row.required+' needed · '+row.maximum+' maximum'),
  button('Manage '+town.name+' workforce',()=>select(town,'workforce'),'entity-action'));
 return panel;
}

export function facilityInventory(state,entity,radius){
 const inventory=state.inventories[inventoryId(entity.id)];
 if(!inventory)return null;
 const panel=inventoryPanel([inventory],{capacity:true});
 panel.dataset.facilityInventory=entity.id;
 if(inventory.profile!=='field'&&!localInventories(state,entity.settlementId,radius).includes(inventory))
  panel.prepend(element('p','Disconnected from the supporting settlement’s storage network. Goods remain here.','geographic-warning'));
 return panel;
}

export function startingDemographicsControls(container,change,{min=0,max=100}={}){
 const inputs=ageBands.map(band=>{
  const label=element('label',band.name);
  const input=element('input');input.type='number';input.min=min;input.max=max;input.step=1;
  input.oninput=change;label.append(input);container.append(label);
  return input;
 });
 return inputs;
}
