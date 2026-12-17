import {canCultivate,farmPlot,farmStage,localBarley} from '../simulation/cultivation.js';
import {extractionRecipes,hauling} from '../definitions/extraction.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {deliveryStatus,productionStatus,worksiteDeliveryPlan} from '../simulation/extraction.js';
import {economicIndex} from '../simulation/economy.js';
import {registry} from '../resources/registry.js';
import {inventoryId} from '../simulation/inventory.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {button,element,stats} from './ui.js';
import {bindCatalogueReference,catalogueLink,illustratedLabel} from './catalogue.js';

const number=new Intl.NumberFormat(undefined,{maximumSignificantDigits:3});

function outputs(values,empty){
 const list=element('ul',undefined,'worksite-output');
 for(const [id,amount] of Object.entries(values??{})){
  const row=element('li'),link=button(null,null,'catalogue-inline');
  bindCatalogueReference(link,id,'good');
  link.append(illustratedLabel(id));
  row.append(link,element('span',formatScaledQuantity(id,amount)));
  list.append(row);
 }
 return list.childElementCount?list:empty;
}

export function worksiteProduction(site,getState,world,deliver,abandon,economic){
 const section=element('section',undefined,'entity-section worksite-production');
 section.dataset.production=site.id;
 const rows=element('dl'),rates=element('ul',undefined,'worksite-output');
 const definition=geographicDefinitions.get(site.definitionId);
 const recipes=extractionRecipes.get(site.definitionId),selected=site.resourceTargets.map(id=>recipes?.get(id)).filter(Boolean);
 const manual=button('Deliver field goods',deliver,'entity-action');
 manual.title='Use the crew’s remaining hauling hours to deliver available field goods to its supporting settlement.';
 section.append(element('h3',definition.cultivation?'Barley field':'Production and delivery'),rows);
 const farmActions=element('div',undefined,'geographic-actions farm-actions');
 const sow=button('Sow barley',()=>economic?.({type:'sow-farm',id:site.id}),'entity-action');
 const clear=button('Clear standing crop',()=>{
  if(window.confirm('Clear this crop? Uncollected barley and seed already sown will be lost. Field storage will not be changed.'))
   economic?.({type:'cancel-farm',id:site.id});
 },'entity-action');
 if(definition.cultivation){farmActions.append(sow,clear);section.append(farmActions);}
 if(selected.length){
  const details=element('details');
  details.append(element('summary','Base rates by resource'),rates);
  for(const recipe of selected){
   const row=element('li');
   const title=button(null,null,'catalogue-inline');
   title.append(illustratedLabel(recipe.resourceId));
   bindCatalogueReference(title,recipe.resourceId,'natural');
   const metric=element('span',number.format(recipe.rate)+' '+recipe.unit+' / worker day');
   metric.append(' · ',catalogueLink(recipe.id,'Method','recipe'));
   row.append(title,metric);
   rates.append(row);
  }
  section.append(details);
 }
 section.append(manual);
 const recovery=element('div',undefined,'worksite-recovery');
 const recoveryNote=element('p',undefined,'placement-caution');
 const discard=button('Abandon worksite',()=>{
  const inventory=getState().inventories[inventoryId(site.id)];
  const goods=Object.entries(inventory?.goods??{}).map(([id,amount])=>
   formatScaledQuantity(id,amount)+' of '+(registry.definitions.get(id)?.name??id));
  if(goods.length&&window.confirm('Abandon “'+site.name+'”? This permanently discards '+goods.join(', ')+
    '. Nothing will be moved to the settlement.'))abandon?.();
 },'entity-action');
 recovery.append(recoveryNote,discard);
 recovery.hidden=true;
 section.append(recovery);
 section.refresh=()=>{
  const state=getState();
  const workers=state.assignments[site.id]?.workers??0;
  const town=economicIndex(state).holders.get(site.settlementId),nation=state.nations.find(n=>n.id===site.ownerId);
  const siteActivity=state.worksiteActivity[site.id];
  const plan=worksiteDeliveryPlan(state,world,site,town),hasRoute=plan.hours>0;
  const status=definition.planningOnly?'planned':!workers?'idle':!recipes?'locked':!selected.length?'targets':selected.some(recipe=>!nation?.knowledge.includes(recipe.knowledge))?'knowledge':
   workers<definition.staffing.required?'staffing':siteActivity?.status;
  const metrics=[['Production',(status==='planned'?'Planned only · no production yet':productionStatus[status])??'Ready for the next day'],
   ['Crew',definition.planningOnly?(workers?workers+' assigned · can be released':'Staffing unavailable'):workers+' assigned · '+definition.staffing.required+' needed'],
   ['Delivery',!hasRoute?deliveryStatus[plan.kind==='no-land-trail'?'no-land-trail':'disconnected']:siteActivity?deliveryStatus[siteActivity.delivery]:'Awaiting field goods']];
  if(definition.cultivation){
   metrics.shift();
   const cycle=state.farmCycles[site.id],stage=farmStage(cycle,state.day),learned=canCultivate(nation);
   const live=economicIndex(state).holders.get(site.id)??site;
   const plot=farmPlot(state,world,live),stock=localBarley(state,town,world.radius);
   const phase=stage==='fallow'?'Fallow':stage==='planting'?'Planting':stage==='growing'?'Growing':'Ready to harvest';
   metrics.unshift(['Stage',!learned?'Locked · research Cultivation':phase],
    ['Expected grain',(cycle?.expected??plot?.yield??0)+' kg']);
   if(stage==='fallow')metrics.splice(2,0,['Seed',plot?plot.seed+' kg needed · '+number.format(stock)+' kg local and unreserved':'Choose a viable dry plot']);
   if(stage==='planting')metrics.splice(2,0,['Next',workers?number.format(cycle.plantHours-cycle.work)+' worker-hours to finish planting':'Assign a crew to plant']);
   if(stage==='growing')metrics.splice(2,0,['Matures in',(cycle.maturesDay-state.day)+' days · no workers needed to grow']);
   if(stage==='harvest')metrics.splice(2,0,['Standing grain',number.format(cycle.remaining)+' kg'],
    ['Next',!workers?'Assign a harvest crew':siteActivity?.status==='storage'?'Make room in field storage':'Harvest and deliver']);
   sow.hidden=Boolean(cycle)||site.ownerId!==state.playerId;
   sow.disabled=!learned||!plot?.valid||stock<plot.seed;
   sow.title=sow.disabled?'Research Cultivation, choose suitable land, and keep enough unreserved barley at the settlement.':'Use local barley as seed. Assign workers to start planting.';
   clear.hidden=!cycle||site.ownerId!==state.playerId;
  }
  if(hasRoute)metrics.push(['Hauling trip',number.format(plan.hours)+' hours round trip · '+
   (plan.kind==='aquatic'?'Aquatic delivery':'Land trail'+(plan.crossings?' · '+plan.crossings+' stream '+(plan.crossings===1?'crossing':'crossings'):''))]);
  if(!workers&&!definition.cultivation)metrics.push(['Current harvest','None']);
  if(siteActivity){
   metrics.push(['Last work day',number.format(siteActivity.day+1)],
    ...(!definition.cultivation?[['Last work day efficiency',Math.round(siteActivity.efficiency*100)+'% before resource abundance']]:[]),
    ['Last work day harvest',outputs(siteActivity.output,'None')],
    ['Last work day deliveries',outputs(siteActivity.delivered,'None')]);
   const abundance=Object.entries(siteActivity.abundance);
   if(abundance.length){
    const values=element('span');
    abundance.forEach(([id,value],index)=>{
     if(index)values.append(' · ');
     values.append(catalogueLink(id,null,'natural'),' '+Math.round(value*100)+'%');
    });
    metrics.push(['Last work day abundance',values]);
   }
  }
  stats(rows,metrics);
  const inventory=state.inventories[inventoryId(site.id)];
  manual.disabled=!hasRoute||!Object.keys(inventory?.goods??{}).length||workers*hauling.hoursPerWorker<=
   (siteActivity?.day===state.day?siteActivity.hoursUsed+1e-9:0);
  manual.hidden=site.ownerId!==state.playerId||definition.planningOnly;
  const reserved=Object.keys(inventory?.reservations??{}).length>0;
  recovery.hidden=site.ownerId!==state.playerId||hasRoute||!Object.keys(inventory?.goods??{}).length;
  if(!recovery.hidden){
   const activeCrop=Boolean(state.farmCycles?.[site.id]);
   discard.disabled=reserved||activeCrop;
   recoveryNote.textContent=activeCrop?'Harvest or clear the standing crop before abandoning this site.':reserved?'Clear field stock reservations before abandoning this site.':
    'No delivery route. Abandoning the site releases its crew and discards all field goods.';
  }
 };
 section.refresh();
 return section;
}
