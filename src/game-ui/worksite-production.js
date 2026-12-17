import {crops,cropUnlocked,farmCrop} from '../definitions/cultivation.js';
import {farmSeedStatus} from '../simulation/seed-reserves.js';
import {farmPlot,farmStage} from '../simulation/cultivation.js';
import {extractionRecipes,hauling} from '../definitions/extraction.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {deliveryStatus,productionStatus,worksiteDeliveryPlan} from '../simulation/extraction.js';
import {economicIndex} from '../simulation/economy.js';
import {registry} from '../resources/registry.js';
import {inventoryId} from '../simulation/inventory.js';
import {formatQuantity,formatScaledQuantity} from '../simulation/quantity.js';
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
 section.append(element('h3',definition.cultivation?'Cultivation':'Production and delivery'),rows);
 const farmActions=element('div',undefined,'geographic-actions farm-actions');
 const sow=button('Sow crop',()=>economic?.({type:'sow-farm',id:site.id}),'entity-action');
 const clear=button('Clear standing crop',()=>{
  if(window.confirm('Clear this crop? Uncollected harvest and seed already sown will be lost. Repeat sowing will turn off. Field storage will not change.'))
   economic?.({type:'cancel-farm',id:site.id});
 },'entity-action');
 const liveFarm=()=>economicIndex(getState()).holders.get(site.id);
 const configure=patch=>economic?.({type:'configure-farm',id:site.id,...patch});
 const policy=element('div',undefined,'farm-policy');
 const choice=element('label','Crop'),select=element('select');
 choice.append(select);
 select.onchange=()=>configure({cropId:select.value});
 const protect=button('Release seed reserve',()=>{
  if(liveFarm()?.farming?.protectSeed===false)configure({protectSeed:true});
  else if(window.confirm('Release this farm’s seed reserve? The grain stays in storage, but meals, workshops and exports can now use it.'))
   configure({protectSeed:false});
 },'entity-action');
 const repeat=button('Repeat sowing: Off',()=>configure({repeat:!liveFarm()?.farming?.repeat}),'entity-action');
 const policyNote=element('p',undefined,'muted');
 repeat.title='Start another crop automatically when the field is fallow, staffed, connected and has local seed.';
 policy.append(choice,protect,repeat,policyNote);
 if(definition.cultivation){farmActions.append(sow,clear);section.append(farmActions,policy);}
 let cropChoices;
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
   const cycle=state.farmCycles[site.id],stage=farmStage(cycle,state.day),live=liveFarm()??site;
   const crop=farmCrop(live,cycle?.cropId),learned=cropUnlocked(crop,nation);
   const plot=farmPlot(state,world,live),seed=farmSeedStatus(state,town,world.radius,crop);
   const amount=value=>formatQuantity(crop.seedGood,value);
   const harvest=value=>formatQuantity(crop.harvestGood,value);
   const phase=stage==='fallow'?'Fallow':stage==='planting'?'Planting':stage==='growing'?'Growing':'Ready to harvest';
   metrics.unshift(['Crop',catalogueLink('grow-'+crop.id,crop.name,'recipe')],['Stage',!learned?'Locked · missing crop knowledge':phase],
    ['Expected harvest',harvest(cycle?.expected??plot?.yield??0)]);
   if(stage==='fallow')metrics.push(['Seed',plot?amount(plot.seed)+' needed · '+amount(seed.stock)+' available locally':'Choose a viable dry plot']);
   metrics.push(['Town seed reserve',amount(seed.protected)+' held back · '+amount(seed.target)+' target']);
   if(stage==='planting')metrics.push(['Next',workers?number.format(cycle.plantHours-cycle.work)+' worker-hours to finish planting':'Assign a crew to plant']);
   if(stage==='growing')metrics.push(['Matures in',(cycle.maturesDay-state.day)+' days · no workers needed to grow']);
   if(stage==='harvest')metrics.push(['Standing crop',harvest(cycle.remaining)],
    ['Next',!workers?'Assign a harvest crew':siteActivity?.status==='storage'?'Make room in field storage':'Harvest and deliver']);
   const available=[...crops.values()].filter(row=>cropUnlocked(row,nation));
   const key=available.map(row=>row.id).join(',');
   if(cropChoices!==key){
    select.replaceChildren(...available.map(row=>Object.assign(element('option',row.name),{value:row.id})));
    cropChoices=key;
   }
   select.value=crop.id;
   select.disabled=Boolean(cycle);
   choice.hidden=available.length<2;
   const repeats=Boolean(live.farming?.repeat),protectedSeed=live.farming?.protectSeed!==false;
   sow.textContent='Sow '+crop.name.toLowerCase();
   sow.hidden=Boolean(cycle)||site.ownerId!==state.playerId;
   sow.disabled=!learned||!plot?.valid||seed.stock<plot.seed;
   sow.title=sow.disabled?'Choose suitable land and keep enough unreserved seed in the supporting settlement.':'Use local seed now. Assign workers to start planting.';
   clear.hidden=!cycle||site.ownerId!==state.playerId;
   policy.hidden=site.ownerId!==state.playerId||!learned;
   protect.textContent=protectedSeed?'Release seed reserve':'Protect seed';
   repeat.textContent='Repeat sowing: '+(repeats?'On':'Off');
   repeat.setAttribute('aria-pressed',String(repeats));
   policyNote.textContent=repeats&&stage==='fallow'?(!workers?'Repeat order waiting for workers.':!hasRoute?'Repeat order waiting for a delivery trail.':
    !plot?.valid?'Repeat order waiting for a suitable plot.':seed.stock<plot.seed?'Repeat order waiting for local seed.':'Repeat order ready for the next day.'):
    protectedSeed?'Reserves cover the next sowing. Workshops and exports can use the surplus.':'This farm’s seed is not protected from other uses.';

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
