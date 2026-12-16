import {catalogueLink,illustratedLabel} from './catalogue.js';
import {ageBands} from '../definitions/scenarios.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {registry} from '../resources/registry.js';
import {cohortTotal,demographicBreakdown,MAX_AGE} from '../simulation/demographics.js';
import {economicIndex,inventoryTotals,localInventories,nationalEconomy,workforceReport,workforceSummary,workplaceReport} from '../simulation/economy.js';
import {inventoryId,inventoryUsage} from '../simulation/inventory.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {button,dataTable,element,stats} from './ui.js';

const numeric=value=>value.toLocaleString(undefined,{maximumFractionDigits:2});

export function demographicChart(cohorts){
 const figure=element('figure',undefined,'age-chart');
 figure.append(element('figcaption','Age distribution'));
 const counts=Array.from({length:MAX_AGE+1},(_,age)=>cohorts[age]??0);
 const peak=Math.max(1,...counts),annual=element('div',undefined,'age-year-chart');
 annual.setAttribute('role','img');annual.setAttribute('aria-label','Residents by individual year of age. Peak cohort '+numeric(peak)+'.');
 const detail=element('details'),years=element('table',undefined,'ui-table');
 detail.append(element('summary','Exact age counts'),years);
 dataTable(years,['Age','Residents'],counts.flatMap((count,age)=>count?[[age,count]]:[]));
 for(const [age,count] of counts.entries()){
  const bar=element('span');
  bar.style.setProperty('--cohort-height',100*count/peak+'%');
  bar.title='Age '+age+' · '+numeric(count)+' residents';
  bar.setAttribute('aria-hidden','true');
  annual.append(bar);
 }
 const axis=element('div',undefined,'age-year-axis');
 axis.append(...[0,20,40,60,80,100,120].map(age=>element('span',String(age))));
 figure.append(annual,axis,detail);
 const total=cohortTotal(cohorts);
 for(const {name,range,count} of demographicBreakdown(cohorts)){
  const line=element('div',undefined,'age-band'),bar=element('meter');
  bar.min=0;bar.max=Math.max(1,total);bar.value=count;
  bar.setAttribute('aria-label',name+' ages '+range);
  line.append(element('span',name+' · '+range),bar,element('strong',numeric(count)));
  figure.append(line);
 }
 return figure;
}

function capacitySummary(inventories,name){
 const section=element('div',undefined,'inventory-capacity');
 for(const inventory of inventories){
  const {massKg,volumeM3,capacity,overcapacity}=inventoryUsage(inventory);
  if(name)section.append(element('h4',name(inventory.holderId)));
  for(const [label,used,limit,unit] of [['Mass',massKg,capacity.massKg,'kg'],['Volume',volumeM3,capacity.volumeM3,'m³']]){
   const row=element('div',undefined,'storage-meter');
   const title=label+' · '+numeric(used)+(limit===undefined?'':' / '+numeric(limit))+' '+unit;
   row.append(element('span',title));
   if(limit!==undefined&&limit>0){
    const bar=element('meter');
    bar.max=limit;bar.value=Math.min(used,limit);bar.high=limit*.9;
    bar.setAttribute('aria-label',title);
    row.append(bar);
   }
   section.append(row);
  }
  if(overcapacity)section.append(element('p','Storage is over capacity','geographic-warning'));
  if(capacity.tags)section.append(element('p','Accepts '+capacity.tags.join(', '),'muted'));
 }
 return section;
}

export function inventoryPanel(inventories,{capacity=false,name}={}){
 const root=element('section',undefined,'economic-panel');
 let rows=[];
 const capacitySlot=element('div');
 if(capacity)root.append(capacitySlot);
 const controls=element('div',undefined,'inventory-filters');
 const search=element('input'),category=element('select'),sort=element('select');
 search.type='search';search.placeholder='Search goods';search.setAttribute('aria-label','Search goods');
 category.setAttribute('aria-label','Resource category');

 sort.setAttribute('aria-label','Sort inventory');
 sort.append(new Option('Name','name'),new Option('Category','category'),new Option('In stock first','available'),new Option('Stored mass','mass'));
 controls.append(search,category,sort);
 const table=element('table',undefined,'ui-table');
 table.setAttribute('aria-label','Inventory quantities');
 const pagination=element('div',undefined,'geographic-actions'),previous=button('Previous',()=>{page--;render();}),next=button('Next',()=>{page++;render();});
 const count=element('span');
 pagination.append(previous,count,next);
 let page=0;
 function render(){
  const query=search.value.trim().toLowerCase();
  const matched=rows.filter(({resource,id})=>(!category.value||resource.group===category.value)&&
   [resource.name,id,...resource.tags].some(value=>value.toLowerCase().includes(query)));
  matched.sort((a,b)=>sort.value==='category'?a.resource.group.localeCompare(b.resource.group)||a.resource.name.localeCompare(b.resource.name):
   sort.value==='available'?Number(b.available>0)-Number(a.available>0)||a.resource.name.localeCompare(b.resource.name):
   sort.value==='mass'?(b.resource.components.storage?.massKg??5)*b.stored-(a.resource.components.storage?.massKg??5)*a.stored:
   a.resource.name.localeCompare(b.resource.name));
  page=Math.min(page,Math.max(0,Math.ceil(matched.length/40)-1));
  const start=page*40;
  dataTable(table,['Goods','Stored','Available','Reserved'],matched.slice(start,start+40).map(row=>{
   const name=element('span');
   const link=catalogueLink(row.id,null);
   link.append(illustratedLabel(row.id,row.resource.name));
   name.append(link);
   name.append(element('small',row.resource.group,'inventory-category'));
   return [name,...['stored','available','reserved'].map(key=>formatScaledQuantity(row.id,row[key]))];
  }));
  count.textContent=matched.length?String(start+1)+'–'+Math.min(start+40,matched.length)+' of '+matched.length:'No matching goods';
  previous.disabled=!page;next.disabled=start+40>=matched.length;
  previous.hidden=next.hidden=matched.length<=40;
 }
 search.oninput=category.onchange=sort.onchange=()=>{page=0;render();};
 root.append(controls,table,pagination);
 root.updateInventories=next=>{
  rows=Object.entries(inventoryTotals(next)).map(([id,values])=>({id,resource:registry.definitions.get(id),...values}));
  const groups=[...new Set(rows.map(({resource})=>resource.group))].sort(),prior=category.value;
  if(category.options.length!==groups.length+1||groups.some((group,i)=>category.options[i+1].value!==group)){
   category.replaceChildren(new Option('All categories',''),...groups.map(group=>new Option(group,group)));
   category.value=groups.includes(prior)?prior:'';
  }
  if(capacity)capacitySlot.replaceChildren(capacitySummary(next,name));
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
