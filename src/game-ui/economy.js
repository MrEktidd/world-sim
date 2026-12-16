import {settlementFood} from '../simulation/food.js';
import {catalogueLink} from './catalogue.js';
import {contentIcon} from './content-icons.js';
import {ageBands} from '../definitions/scenarios.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {isPlayerResource,registry} from '../resources/registry.js';
import {cohortTotal,demographicBreakdown,MAX_AGE} from '../simulation/demographics.js';
import {economicIndex,inventoryTotals,localInventories,nationalEconomy,workforceReport,workforceSummary,workplaceReport} from '../simulation/economy.js';
import {inventoryId,inventoryUsage} from '../simulation/inventory.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {button,dataTable,element,stats} from './ui.js';

const numeric=value=>value.toLocaleString(undefined,{maximumFractionDigits:2});

const ageChartColors=['sage','blue','gold','rose'];
const percent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});
const axisNumber=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1});

function cohortTickStep(peak){
 const target=Math.max(1,peak/4), magnitude=10**Math.floor(Math.log10(target));
 return [1,2,5,10].map(n=>n*magnitude).find(n=>n>=target);
}

export function demographicChart(cohorts){
 const figure=element('figure',undefined,'age-chart');
 const total=cohortTotal(cohorts);
 const caption=element('figcaption');
 const heading=element('div',undefined,'age-chart-heading');
 heading.append(element('strong','Age distribution'),element('span','Population profile','age-chart-kicker'));
 const population=element('div',undefined,'age-chart-population');
 population.append(element('strong',numeric(total)),element('span','Residents'));
 caption.append(heading,population);
 figure.append(caption);

 if(!total){
  figure.append(element('p','No residents to chart.','age-chart-empty'));
  return figure;
 }
 const oldest=Math.max(...Object.keys(cohorts).map(Number));
 const lastAge=Math.min(MAX_AGE,Math.max(20,20*Math.ceil((oldest+1)/20)));
 const counts=Array.from({length:lastAge+1},(_,age)=>cohorts[age]??0);
 const peak=Math.max(...counts),step=cohortTickStep(peak),top=step*Math.ceil(peak/step);
 const chart=element('div',undefined,'age-chart-plot');
 const toolbar=element('div',undefined,'age-chart-toolbar');
 const readout=element('span',undefined,'age-chart-readout');
 let cumulative=0, middleLow, middleHigh;
 for(const [age,count] of counts.entries()){
  cumulative+=count;
  if(middleLow===undefined&&cumulative>=Math.ceil(total/2))middleLow=age;
  if(cumulative>Math.floor(total/2)){middleHigh=age;break;}
 }
 const resting='Median age '+numeric((middleLow+middleHigh)/2);
 readout.textContent=resting;
 toolbar.append(element('span','Residents per age','age-chart-axis-title'),readout);
 chart.append(toolbar);
 const plot=element('div',undefined,'age-chart-grid');
 plot.setAttribute('role','slider');
 plot.setAttribute('aria-label','Explore residents by year of age');
 plot.setAttribute('aria-valuemin','0');
 plot.setAttribute('aria-valuemax',String(lastAge));
 plot.tabIndex=0;
 const bars=element('div',undefined,'age-chart-bars');
 bars.style.setProperty('--age-columns',counts.length);
 for(const [age,count] of counts.entries()){
  const bar=element('span');
  const band=ageBands.findIndex(({max})=>age<=max);
  bar.dataset.tone=ageChartColors[band<0?ageBands.length-1:band];
  bar.style.setProperty('--cohort-height',100*count/top+'%');
  bars.append(bar);
 }
 for(let n=0;n<=top;n+=step){
  const tick=element('div',undefined,'age-chart-gridline');
  tick.style.bottom=100*n/top+'%';
  tick.append(element('span',axisNumber.format(n)));
  plot.append(tick);
 }
 const indicator=element('span',undefined,'age-chart-indicator');
 indicator.hidden=true;
 plot.append(bars,indicator);
 const ageCenter=age=>100*(age+.5)/counts.length+'%';
 let chosen=null, active=middleHigh, painted=null;
 function inspect(age,show=true){
  active=age;
  const count=counts[age], value='Age '+age+' · '+numeric(count)+(count===1?' resident':' residents');
  plot.setAttribute('aria-valuenow',String(age));
  plot.setAttribute('aria-valuetext',value);
  if(painted!==null)bars.children[painted].classList.remove('age-chart-selected');
  painted=show?age:null;
  readout.textContent=show?value:resting;
  indicator.hidden=!show;
  if(show){
   bars.children[age].classList.add('age-chart-selected');
   indicator.style.left=ageCenter(age);
  }
 }
 function pointerAge(event){
  const bounds=bars.getBoundingClientRect();
  return Math.max(0,Math.min(lastAge,Math.floor((event.clientX-bounds.left)*counts.length/bounds.width)));
 }
 plot.addEventListener('pointermove',event=>{
  if(event.pointerType==='mouse'||event.pointerType==='pen')inspect(pointerAge(event));
 });
 plot.addEventListener('pointerleave',()=>inspect(chosen??middleHigh,chosen!==null||document.activeElement===plot));
 plot.addEventListener('click',event=>{chosen=pointerAge(event);inspect(chosen);});
 plot.addEventListener('focus',()=>inspect(chosen??active));
 plot.addEventListener('blur',()=>inspect(chosen??middleHigh,chosen!==null));
 plot.addEventListener('keydown',event=>{
  const offsets={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-10,PageUp:10};
  const next=event.key==='Home'?0:event.key==='End'?lastAge:
   Object.hasOwn(offsets,event.key)?active+offsets[event.key]:null;
  if(next===null)return;
  event.preventDefault();
  chosen=Math.max(0,Math.min(lastAge,next));
  inspect(chosen);
 });
 inspect(middleHigh,false);
 const axis=element('div',undefined,'age-chart-age-axis');
 for(let age=0;age<=lastAge;age+=10){
  const tick=element('span',String(age),age%20?'age-chart-minor-tick':'');
  tick.style.left=ageCenter(age);
  axis.append(tick);
 }
 plot.append(axis);
 chart.append(plot,element('span','Age (years)','age-chart-axis-foot'));
 figure.append(chart);
 const bands=element('ul',undefined,'age-chart-bands');
 for(const [{name,range,count},color] of demographicBreakdown(cohorts).map((band,i)=>[band,ageChartColors[i]])){
  const row=element('li',undefined,'age-chart-band');
  row.dataset.tone=color;
  const label=element('div',undefined,'age-chart-band-label');
  const swatch=element('span',undefined,'age-chart-swatch');
  swatch.setAttribute('aria-hidden','true');
  label.append(swatch,element('strong',name));
  const value=element('div',undefined,'age-chart-value');
  const share=total?count/total:0;
  value.append(element('strong',numeric(count)),element('span',percent.format(share)));
  row.append(label,element('small','Ages '+range),value);
  bands.append(row);
 }
 figure.append(bands);

 figure.append(bands);
 const detail=element('details',undefined,'age-chart-detail');
 detail.append(element('summary','Exact age counts'));
 detail.addEventListener('toggle',()=>{
  if(!detail.open||detail.querySelector('table'))return;
  const years=element('table',undefined,'ui-table');
  years.setAttribute('aria-label','Exact age counts');
  dataTable(years,['Age','Residents'],counts.flatMap((count,age)=>count?[[age,numeric(count)]]:[]));
  detail.append(years);
 });
 figure.append(detail);
 return figure;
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

function ledgerQuantity(id,value,field){
 const text=formatScaledQuantity(id,value),space=text.lastIndexOf(' ');
 const cell=element('span',undefined,'ledger-quantity');
 cell.dataset.field=field;
 if(value===0)cell.classList.add('ledger-zero');
 cell.append(element('strong',text.slice(0,space)),' ',element('small',text.slice(space+1)));
 return cell;
}

export function inventoryPanel(inventories,{capacity=false,name}={}){
 const root=element('section',undefined,'economic-panel stock-ledger');
 let rows=[];
 const expanded=new Map();
 const capacitySlot=element('div');
 if(capacity)root.append(capacitySlot);
 const ledger=element('section',undefined,'ledger-list');
 const heading=element('div',undefined,'ledger-header');
 const title=element('h3','Stock on hand','ledger-heading');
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
 for(const field of ['goods','stored','available','reserved'])columns.append(element('col',undefined,'ledger-'+field+'-column'));
 const empty=element('p',undefined,'ledger-empty');
 const pagination=element('div',undefined,'geographic-actions ledger-pagination');
 const previous=button('Previous',()=>{page--;render();}),next=button('Next',()=>{page++;render();});
 pagination.append(previous,next);
 let page=0;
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
  dataTable(table,['Goods','Stored','Available','Reserved'],matched.slice(start,start+40).map(row=>{
   const link=catalogueLink(row.id,null);
   link.className='ledger-item-link';
   link.setAttribute('aria-label',row.resource.name);
   const text=element('span',undefined,'ledger-item-text');
   text.append(element('small',row.resource.group,'inventory-category'),
    element('span',row.resource.name,'ledger-item-name'));
   link.append(contentIcon(row.resource),text);
   return [link,...['stored','available','reserved'].map(key=>ledgerQuantity(row.id,row[key],key))];
  }));
  table.prepend(columns);
  table.hidden=!matched.length;
  empty.hidden=Boolean(matched.length);
  empty.textContent=rows.length?'No goods match these filters.':'Nothing in storage yet.';
  count.textContent=matched.length>40?String(start+1)+'–'+Math.min(start+40,matched.length)+' of '+matched.length:
   matched.length+' '+(matched.length===1?'entry':'entries');
  previous.disabled=!page;next.disabled=start+40>=matched.length;
  pagination.hidden=matched.length<=40;
 }
 search.oninput=category.onchange=sort.onchange=()=>{page=0;render();};
 ledger.append(heading,controls,table,empty,pagination,element('p','Available stock excludes reserved goods.','ledger-note'));
 root.append(ledger);
 root.updateInventories=next=>{
  rows=Object.entries(inventoryTotals(next)).filter(([id])=>isPlayerResource(id)).map(([id,values])=>({id,resource:registry.definitions.get(id),...values}));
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

export function workforcePanel(report,assign,reassign){
 const root=element('section',undefined,'economic-panel'),summary=element('dl');
 stats(summary,[['Population',report.population],['Eligible workers',report.eligible],
  ['Assigned',report.assigned],['Unassigned',report.unassigned]]);
 root.append(summary);
 const jobs=report.workplaces;
 if(!jobs)return root;
 if(!jobs.length){
  root.append(element('p','No active workplaces in this settlement.'));
  return root;
 }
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
 const candidates=jobs.filter(job=>job.workers>0);
 const byId=new Map(candidates.map(job=>[job.site.id,job]));
 let target;
 function updateLimits(){
  const source=byId.get(from.value);
  amount.max=source?Math.min(target.maximum-target.workers,source.workers):0;
  if(source&&(!amount.valueAsNumber||amount.valueAsNumber>Number(amount.max)))amount.value=1;
  amount.disabled=moveSubmit.disabled=!source;
 }
 function updateSources(){
  const query=sourceSearch.value.trim().toLowerCase();
  from.replaceChildren(...candidates.filter(job=>job.site.id!==target.site.id&&job.site.name.toLowerCase().includes(query))
   .slice(0,100).map(job=>new Option(job.site.name+' · '+job.workers+' assigned',job.site.id)));
  updateLimits();
 }
 function chooseTarget(job){
  target=job;
  heading.textContent='Reassign to '+job.site.name;
  sourceSearch.value='';amount.value=1;
  updateSources();
  move.hidden=false;
  sourceSearch.focus();
 }
 from.onchange=updateLimits;sourceSearch.oninput=updateSources;
 move.onsubmit=event=>{
  event.preventDefault();
  reassign(from.value,target.site.id,amount.valueAsNumber);
 };
 move.hidden=true;
 move.append(heading,sourceSearch,from,amount,moveSubmit,button('Cancel',()=>{move.hidden=true;}));

 const pagination=element('div',undefined,'geographic-actions'),count=element('span');
 const previous=button('Previous',()=>{page--;render();}),next=button('Next',()=>{page++;render();});
 pagination.append(previous,count,next);
 let page=0;
 function render(){
  const query=search.value.trim().toLowerCase();
  const matches=jobs.filter(job=>job.site.name.toLowerCase().includes(query)&&
   (!staffing.value||(staffing.value==='empty'?job.workers===0:staffing.value==='under'?job.workers<job.required:job.workers>=job.required)));
  const start=page*pageSize;
  list.replaceChildren(...matches.slice(start,start+pageSize).map(job=>{
   const {site,workers,required,maximum,status}=job;
   const form=element('form',undefined,'staffing-form'),label=element('label',site.name);
   const number=element('input');
   number.type='number';number.min=0;number.max=Math.min(maximum,workers+report.unassigned);number.step=1;number.value=workers;number.required=true;
   number.title='Enter 0–'+number.max+' workers using this settlement’s unassigned labour pool.';
   label.append(number);
   const save=element('button','Assign');save.type='submit';
   form.append(label,save,element('small',status+' · '+required+' needed · '+maximum+' maximum',
    workers<required?'geographic-warning':undefined));
   form.onsubmit=event=>{event.preventDefault();assign(site.id,number.valueAsNumber);};
   if(reassign&&workers<maximum&&candidates.length>Number(workers>0))
    form.append(button('Move workers here',()=>chooseTarget(job)));
   return form;
  }));
  count.textContent=matches.length?String(start+1)+'–'+Math.min(start+pageSize,matches.length)+' of '+matches.length:'No matching workplaces';
  previous.disabled=!page;next.disabled=start+pageSize>=matches.length;
  previous.hidden=next.hidden=matches.length<=pageSize;
 }
 search.oninput=staffing.onchange=()=>{page=0;render();};
 root.append(filters,move,list,pagination);
 render();
 return root;
}

export function settlementPanel(state,town,tab,{assign,reassign,select,radius}){
 if(tab==='population')return demographicChart(town.cohorts);
 if(tab==='workforce')return workforcePanel(workforceReport(state,town),assign,reassign);
 if(tab==='storage'){
  const panel=inventoryPanel(localInventories(state,town.id,radius),{capacity:true,name:id=>economicIndex(state).holders.get(id)?.name});
  panel.dataset.settlementInventory=town.id;
  const food=element('section',undefined,'entity-section');
  const rows=element('dl');
  food.append(element('h3','Food supply'),rows);
  panel.prepend(food);
  panel.updateFood=(current,settlement)=>{
   const {meal,days,rations,demand}=settlementFood(current,settlement,radius);
   const portions=items=>Object.entries(items??{}).map(([id,amount])=>
    registry.definitions.get(id).name+' · '+formatScaledQuantity(id,amount)).join(', ')||'None';
   const status=meal?.shortfall?numeric(meal.shortfall)+' rations short · '+meal.shortageDays+
    (meal.shortageDays===1?' consecutive day':' consecutive days'):
    !meal?'Meals begin on the next day':meal.demand?'Everyone fed':'No residents';
   stats(rows,[['Days of food',days===null?'No daily demand':numeric(days)+' days'],
    ['Available food',numeric(rations)+' rations'],['Daily demand',demand+' rations'],
    ['Yesterday’s deliveries',meal?portions(meal.delivered):'No meal recorded'],
    ['Yesterday’s meals',meal?portions(meal.eaten):'No meal recorded'],['Food status',status]]);
  };
  panel.updateFood(state,town);
  return panel;
 }
 const list=element('ul',undefined,'economic-entities');
 const linked=(economicIndex(state).bySettlement.get(town.id)??[]).filter(site=>Boolean(site.region)===(tab==='worksites'));
 for(const site of linked){
  const item=element('li');
  item.append(button(site.name,()=>select(site),'entity-action'),
   element('small',site.lifecycle==='planned'?'Planned':geographicDefinitions.get(site.definitionId).name));
  list.append(item);
 }
 if(linked.length)return list;
 return element('p',tab==='worksites'?'No associated worksites.':'No associated buildings.');
}

export function nationalPanels(state,{assign,select},changed,report=nationalEconomy(state)){
 const panels={};
 if(changed.inventory)panels.inventory=inventoryPanel(report.inventories);
 if(changed.demographics){
  const demographics=element('div'),settlements=element('dl');
  stats(settlements,[['Population',report.population],['Shelter capacity',report.housing],['Residents without shelter',report.unhoused]]);
  demographics.append(settlements,demographicChart(report.cohorts));
  panels.demographics=demographics;
 }
 if(!changed.workforce)return panels;
 const workforce=workforcePanel(report,assign),towns=element('ul',undefined,'economic-entities');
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
    element('small',detail.unassigned+' eligible workers unassigned'));
   return item;
  }));
  previous.disabled=!page;next.disabled=(page+1)*40>=filtered.length;
  previous.hidden=next.hidden=filtered.length<=40;
 }
 search.oninput=()=>{page=0;renderTowns();};
 controls.append(search,previous,next);
 workforce.append(controls,towns);
 renderTowns();
 panels.workforce=workforce;
 return panels;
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
