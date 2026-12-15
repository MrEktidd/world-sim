import {ageBands} from '../definitions/scenarios.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {registry} from '../resources/registry.js';
import {cohortTotal,demographicBreakdown} from '../simulation/demographics.js';
import {economicIndex,inventoryTotals,localInventories,nationalEconomy,workforceReport} from '../simulation/economy.js';
import {inventoryId,inventoryUsage} from '../simulation/inventory.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {button,dataTable,element,stats} from './ui.js';

const numeric=value=>value.toLocaleString(undefined,{maximumFractionDigits:2});

export function demographicChart(cohorts){
 const figure=element('figure',undefined,'age-chart');
 figure.append(element('figcaption','Age distribution'));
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

const categoryIcons={Food:'◉',Seafood:'≈',Materials:'◆',Equipment:'⚒',Timber:'♣',Livestock:'●'};
function capacitySummary(inventories,name){
 const section=element('div',undefined,'inventory-capacity');
 for(const inventory of inventories){
  const {massKg,volumeM3,capacity,overcapacity}=inventoryUsage(inventory);
  const limits=[];
  if(capacity.massKg!==undefined)limits.push(numeric(massKg)+' / '+numeric(capacity.massKg)+' kg');
  if(capacity.volumeM3!==undefined)limits.push(numeric(volumeM3)+' / '+numeric(capacity.volumeM3)+' m³');
  section.append(element('p',(name?name(inventory.holderId)+' · ':'')+limits.join(' · ')+(overcapacity?' · Over capacity':'')+
   (capacity.tags?' · Accepts '+capacity.tags.join(', '):''),overcapacity?'geographic-warning':undefined));
 }
 return section;
}

export function inventoryPanel(inventories,{capacity=false,name}={}){
 const root=element('section',undefined,'economic-panel');
 const rows=Object.entries(inventoryTotals(inventories)).map(([id,values])=>({id,resource:registry.definitions.get(id),...values}));
 if(capacity)root.append(capacitySummary(inventories,name));
 const controls=element('div',undefined,'inventory-filters');
 const search=element('input'),category=element('select'),sort=element('select');
 search.type='search';search.placeholder='Search goods';search.setAttribute('aria-label','Search goods');
 category.setAttribute('aria-label','Resource category');
 category.append(new Option('All categories',''),...[...new Set(rows.map(({resource})=>resource.group))].sort().map(group=>new Option(group,group)));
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
  const start=page*40;
  dataTable(table,['Goods','Stored','Available','Reserved'],matched.slice(start,start+40).map(row=>{
   const name=element('span', (categoryIcons[row.resource.group]??row.resource.icon??'◆')+' '+row.resource.name);
   name.append(element('small',row.resource.group,'inventory-category'));
   return [name,...['stored','available','reserved'].map(key=>formatScaledQuantity(row.id,row[key]))];
  }));
  count.textContent=matched.length?String(start+1)+'–'+Math.min(start+40,matched.length)+' of '+matched.length:'No matching goods';
  previous.disabled=!page;next.disabled=start+40>=matched.length;
  previous.hidden=next.hidden=matched.length<=40;
 }
 search.oninput=category.onchange=sort.onchange=()=>{page=0;render();};
 root.append(controls,table,pagination);
 render();
 return root;
}

export function workforcePanel(report,assign,reassign){
 const root=element('section',undefined,'economic-panel'),summary=element('dl');
 stats(summary,[['Population',report.population],['Eligible workers',report.eligible],
  ['Assigned',report.assigned],['Unassigned',report.unassigned]]);
 root.append(summary);
 for(const {site,workers,required,maximum,status} of report.workplaces??[]){
  const form=element('form',undefined,'staffing-form');
  const label=element('label',site.name);
  const number=element('input');
  number.type='number';number.min=0;number.max=maximum;number.step=1;number.value=workers;number.required=true;
  label.append(number);
  const save=element('button','Assign');save.type='submit';
  form.append(label,save,element('small',status+' · '+required+' needed · '+maximum+' maximum'));
  form.onsubmit=event=>{event.preventDefault();assign(site.id,number.valueAsNumber);};
  root.append(form);
  const sources=report.workplaces.filter(other=>other.site.id!==site.id&&other.workers>0);
  if(reassign&&sources.length&&workers<maximum){
   const move=element('form',undefined,'staffing-form'),from=element('select'),amount=element('input');
   from.setAttribute('aria-label','Move workers from');
   from.append(...sources.map(other=>new Option(other.site.name,other.site.id)));
   amount.type='number';amount.min=1;amount.step=1;amount.value=1;amount.required=true;
   amount.setAttribute('aria-label','Workers to reassign');
   const update=()=>{amount.max=Math.min(maximum-workers,sources.find(other=>other.site.id===from.value).workers);};
   from.onchange=update;update();
   const submit=element('button','Reassign to '+site.name);submit.type='submit';
   move.onsubmit=event=>{event.preventDefault();reassign(from.value,site.id,amount.valueAsNumber);};
   move.append(from,amount,submit);root.append(move);
  }
 }
 if(report.workplaces&&!report.workplaces.length)root.append(element('p','No active workplaces in this settlement.'));
 return root;
}

export function settlementPanel(state,town,tab,{assign,reassign,select,radius}){
 if(tab==='population')return demographicChart(town.cohorts);
 if(tab==='workforce')return workforcePanel(workforceReport(state,town),assign,reassign);
 if(tab==='storage')return inventoryPanel(localInventories(state,town.id,radius),{capacity:true,name:id=>economicIndex(state).holders.get(id)?.name});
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

export function nationalPanels(state,{assign,select}){
 const report=nationalEconomy(state);
 const demographics=element('div');
 demographics.append(demographicChart(report.cohorts));
 const settlements=element('dl');
 stats(settlements,[['Population',report.population],['Shelter capacity',report.housing],['Residents without shelter',report.unhoused]]);
 demographics.prepend(settlements);
 const workforce=workforcePanel(report,assign),towns=element('ul',undefined,'economic-entities');
 const search=element('input');
 search.type='search';search.placeholder='Find a settlement';search.setAttribute('aria-label','Find a settlement labour pool');
 const controls=element('div',undefined,'inventory-filters');
 const previous=button('Previous',()=>{page--;renderTowns();}),next=button('Next',()=>{page++;renderTowns();});
 let page=0;
 function renderTowns(){
  const query=search.value.trim().toLowerCase(),filtered=report.towns.filter(town=>town.name.toLowerCase().includes(query));
  towns.replaceChildren(...filtered.slice(page*40,page*40+40).map(town=>{
   const detail=workforceReport(state,town),item=element('li');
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
 return {demographics,workforce,inventory:inventoryPanel(report.inventories)};
}

export function facilityWorkforce(state,entity,select){
 const town=economicIndex(state).holders.get(entity.settlementId);
 if(!town)return null;
 const row=workforceReport(state,town).workplaces.find(({site})=>site.id===entity.id);
 if(!row)return null;
 const panel=element('section',undefined,'entity-section');
 panel.append(element('h3','Workplace staffing'),
  element('p',row.status+' · '+row.workers+' assigned · '+row.required+' needed · '+row.maximum+' maximum'),
  button('Manage '+town.name+' workforce',()=>select(town,'workforce'),'entity-action'));
 return panel;
}

export function facilityInventory(state,entity){
 const inventory=state.inventories[inventoryId(entity.id)];
 return inventory?inventoryPanel([inventory],{capacity:true}):null;
}

export function startingDemographicsControls(container,change){
 const inputs=ageBands.map(band=>{
  const label=element('label',band.name);
  const input=element('input');input.type='number';input.min=0;input.max=100;input.step=1;
  input.oninput=change;label.append(input);container.append(label);
  return input;
 });
 return inputs;
}
