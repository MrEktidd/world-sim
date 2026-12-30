import {farmWindow} from '../simulation/farm-calendar.js';
import {siteEquipment} from './site-equipment.js';
import {productivity} from '../definitions/technologies.js';
import {deliveryProgressCard,firstDeliveryAssumption,foodForecastCard,selectsFoodWorksite} from './worksite-food.js';
import {foodOutlook} from '../simulation/food-outlook.js';
import {foodSecurity} from '../definitions/food-security.js';
import {foodDays,rationCount} from './food-alert.js';
import {calendar} from '../simulation/clock.js';
import {farmCropPicker} from './crop-picker.js';
import {cropUnlocked,farmCrop} from '../definitions/cultivation.js';
import {seedStocks} from '../simulation/seed-sources.js';
import {processingRecipes,recipeInputGoods} from '../definitions/production.js';
import {farmSeedStatus} from '../simulation/seed-reserves.js';
import {farmPlot,farmStage} from '../simulation/cultivation.js';
import {extractionRecipes,hauling} from '../definitions/extraction.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {deliveryStatus,productionStatus,worksiteFoodForecast,worksiteDeliveryPlan,worksiteLoadHours,worksiteReserveSignals,worksiteStockAccess,worksiteTransitProgress} from '../simulation/extraction.js';
import {economicIndex} from '../simulation/economy.js';
import {registry} from '../resources/registry.js';
import {inventoryId} from '../simulation/inventory.js';
import {formatQuantity,formatScaledQuantity} from '../simulation/quantity.js';
import {button,element,stats} from './ui.js';
import {bindCatalogueReference,catalogueLink,illustratedLabel} from './catalogue.js';

const number=new Intl.NumberFormat(undefined,{maximumSignificantDigits:3});
const edible=id=>registry.definitions.get(id)?.components.food;
const foodRecipesByInput=Map.groupBy([...processingRecipes.values()].flatMap(recipe=>
 Object.keys(recipe.outputs).some(edible)?recipeInputGoods(recipe).map(id=>({id,recipe})):[]),row=>row.id);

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

const estimate=days=>'~'+foodDays(days);
const projected=days=>Number.isFinite(days)?'In '+estimate(days):'Not yet known';
const goodName=id=>registry.definitions.get(id)?.name??id;
const missingTrail=plan=>deliveryStatus[plan.kind==='no-land-trail'?'no-land-trail':'disconnected'];
const stage=(label,detail,status,progress)=>({label,detail,status,progress});

function physicalDelivery(transit,plan,town){
 if(!transit)return null;
 const payload=formatScaledQuantity(transit.good,transit.quantity)+' · '+goodName(transit.good);
 const blocker=!plan.hours?missingTrail(plan):transit.blocked
  ?transit.reason==='staffing'?'No crew available to finish hauling.':deliveryStatus[transit.reason]??deliveryStatus.blocked
  :!Number.isFinite(transit.days)?'No crew available to finish hauling.':null;
 return [
  stage('Harvested',payload,'complete'),
  stage(blocker?'Haul paused':'In transit',blocker??payload,blocker?'blocked':'active',transit.progress),
  stage(town?.name?'At '+town.name:'At town',blocker?'Waiting to unload':projected(transit.days),blocker?'blocked':'pending'),
 ];
}

function extractionDelivery({site,report,plan,status,activity,town,transit,fieldGoods}){
 if(!report)return null;
 const inTransit=physicalDelivery(transit,plan,town);
 const warning=report.shortfallBeforeDelivery?
  'The pantry holds '+foodDays(report.pantryDays)+' of meals. Without other deliveries it could run out before this one gets home.':undefined;
 if(inTransit)return {stages:inTransit,warning:edible(transit.good)?warning:undefined};
 const start=site.definitionId==='hunting'?'Estimated next catch':'Estimated next harvest';
 const fieldFood=Object.entries(fieldGoods??{}).reduce((n,[id,amount])=>n+amount*(edible(id)?.hunger??0),0);
 const waiting=fieldFood>0;
 const issue=status==='storage'?productionStatus.storage:status==='knowledge'?productionStatus.knowledge:
  report.reason==='no-stock'&&!report.timingPending&&!Number.isFinite(report.firstCatchDays)?'Not enough accessible stock for a full harvest.':
  report.reason==='no-crew'?'Assign enough workers to harvest.':
  report.reason==='unavailable'?'There isn’t enough information to forecast a harvest.':null;
 const haulIssue=!plan.hours?missingTrail(plan):activity?.delivery==='blocked'&&waiting?deliveryStatus.blocked:
  report.reason==='no-crew'&&waiting?'No crew available to haul field goods.':null;
 const timing=days=>report.timingPending?'Calculating…':projected(days);
 const catchDays=report.firstCatchDays,deliveryDays=haulIssue||(!waiting&&issue)?null:report.firstDeliveryDays;
 const haulDays=!waiting&&Number.isFinite(deliveryDays)&&Number.isFinite(catchDays)?Math.max(0,deliveryDays-catchDays):null;
 const haulDetail=haulDays===0?'Same day as harvest':haulDays>0?estimate(haulDays)+' after harvest':waiting?'Load not yet underway':'After harvest';
 const arrival=Number.isFinite(deliveryDays)?projected(deliveryDays):report.timingPending?'Calculating…':
  !haulIssue&&!issue&&report.firstDeliveryHorizon?'No delivery estimated within '+foodDays(report.firstDeliveryHorizon):'Not yet known';
 return {stages:[
  waiting?stage('Harvested',rationCount(fieldFood)+' waiting in the field','complete'):
   stage(start,issue??timing(catchDays),issue?'blocked':'active',issue?undefined:report.catchProgress),
  stage('Haul',haulIssue??haulDetail,haulIssue?'blocked':'pending'),
  stage('Estimated arrival '+(town?.name?'at '+town.name:'at town'),arrival,'pending'),
 ],warning,note:firstDeliveryAssumption(report)};
}

function farmDelivery({stage:phase,cycle,crop,position,day,workers,plan,town,transit,activity,fieldGoods,learned,outlook}){
 const actual=physicalDelivery(transit,plan,town);
 const townLabel=town?.name?'At '+town.name:'At town';
 const budget=workers*hauling.hoursPerWorker;
 const harvestName=edible(crop.harvestGood)?'Food at '+(town?.name??'town'):townLabel;
 const waiting=(fieldGoods?.[crop.harvestGood]??0)>0;
 const routeIssue=!plan.hours?missingTrail(plan):null;
 const loadIssue=routeIssue??(activity?.delivery==='blocked'&&waiting?deliveryStatus.blocked:null)??(!workers?'Assign a crew to haul.':null);
 const harvestIssue=!workers?'Assign a harvest crew.':activity?.status==='storage'?productionStatus.storage:null;
 const growthLeft=phase==='growing'?cycle.maturesDay-day:null;
 const growDay=growthLeft!==null?Math.max(0,crop.days-growthLeft):null;
 const plantingHours=phase==='planting'?Math.max(0,cycle.plantHours-cycle.work):0;
 const harvestHours=cycle?cycle.harvestHours-(phase==='harvest'?cycle.work:0):null;
 const haulHours=plan.hours?worksiteLoadHours(crop.harvestGood,plan.hours):null;
 const plantingDays=budget?Math.ceil(plantingHours/budget):null;
 const untilMature=phase==='harvest'?0:phase==='growing'?growthLeft:plantingDays+crop.days;
 const harvestWindow=farmWindow(crop,position,day+untilMature,'harvest');
 const untilHarvest=harvestWindow.next-day;
 const harvestDelay=!budget||!cycle?null:untilHarvest+Math.max(0,Math.ceil(harvestHours/budget)-(phase==='harvest'?0:1));
 const seasonNote=harvestWindow.open?null:'Harvest window opens in '+foodDays(untilHarvest)+'.';
 // A round trip is counted against the crew's shared work hours, not
 // treated as time the goods have already been travelling.
 const arrivalDelay=((cycle&&!harvestIssue)||waiting)&&!loadIssue&&Number.isFinite(haulHours)
  ?Math.max(1,(waiting?0:harvestDelay)+Math.ceil(haulHours/budget)):null;
 const days=actual&&Number.isFinite(transit.days)&&!transit.blocked?transit.days:arrivalDelay;
 const feedsTown=actual?edible(transit.good):edible(crop.harvestGood);
 const warning=feedsTown&&Number.isFinite(outlook?.days)&&Number.isFinite(days)&&Math.max(0,days-1)>outlook.days
  ?'Without other food deliveries, the pantry may run out before this load gets home.':undefined;
 if(actual){
  // A previous load can be travelling while the next crop grows. Preserve
  // the growing bar as a separate stage and never label that crop in transit.
  if(phase==='growing')actual[0]=stage('Crop growing','Day '+growDay+' of '+crop.days+' · '+foodDays(growthLeft)+' to maturity','active',growDay/crop.days);
  return {stages:actual,warning};
 }
 const haul=stage('Haul',loadIssue??(waiting?'Field stock ready to load':
  Number.isFinite(haulHours)&&budget?estimate(Math.ceil(haulHours/budget))+' after harvest':'After harvest'),loadIssue?'blocked':'pending');
 const arrival=stage(harvestName,projected(arrivalDelay),'pending');
 if(phase==='fallow')return waiting?{stages:[stage('Harvested',formatScaledQuantity(crop.harvestGood,fieldGoods[crop.harvestGood]),'complete'),haul,arrival],warning}:
  {stages:[stage('Fallow',learned?'Sow a crop to begin.':'Research crop knowledge to sow.',learned?'pending':'blocked'),stage('Harvest','No crop planted','pending'),stage(townLabel,'No delivery scheduled','pending')]};
 const planting=stage('Planting',budget?number.format(plantingHours)+' worker-hours remaining':'Assign a crew to plant.',budget?'active':'blocked',cycle.work/cycle.plantHours);
 const growing=stage('Growing','Day '+growDay+' of '+crop.days+' · '+foodDays(growthLeft)+' to maturity','active',growDay/crop.days);
 const harvesting=stage('Harvest',harvestIssue??seasonNote??(harvestHours>0?number.format(harvestHours)+' worker-hours remaining':'Standing crop ready to collect'),
  harvestIssue||seasonNote?'blocked':'active',cycle.harvestHours>0?cycle.work/cycle.harvestHours:1);
 const phaseStages=phase==='planting'?[planting,stage('Grow',foodDays(crop.days)+' after planting','pending')]:
  phase==='growing'?[growing,stage('Harvest',harvestIssue??seasonNote??'After maturity',harvestIssue?'blocked':'pending')]:[harvesting];
 return {stages:[...phaseStages,haul,arrival],warning,note:!loadIssue&&Number.isFinite(arrivalDelay)?
  'Arrival is an estimate for the first load, if the crew has time and there is room to unload.':undefined};
}

// The advisor is an alternate view, not an additional simulation forecast.
// It reads the same current target, shift and delivery facts as the overview.
function worksiteAdvisor(site,getState,world,{openStorage,openSupply,editTargets,editRegion,openWorkforce}={}){
 const section=element('section',undefined,'entity-section facility-operation worksite-advisor');
 section.dataset.production=site.id;
 const heading=element('h3','Worksite advice','ledger-heading');
 const list=element('div',undefined,'facility-advice-list');
 const actions=element('div',undefined,'geographic-actions worksite-target-actions');
 section.append(heading,list,actions);
 if(openWorkforce)actions.append(button('Manage workforce',openWorkforce,'entity-action'));
 if(editTargets)actions.append(button('Edit harvest targets',editTargets,'entity-action'));
 if(editRegion)actions.append(button('Edit operating region',editRegion,'entity-action'));
 let lastKey;
 section.refresh=()=>{
  const state=getState(),current=economicIndex(state).holders.get(site.id)??site;
  const definition=geographicDefinitions.get(current.definitionId);
  const workers=state.assignments[site.id]?.workers??0;
  const nation=state.nations.find(row=>row.id===current.ownerId),town=economicIndex(state).holders.get(current.settlementId);
  const plan=worksiteDeliveryPlan(state,world,current,town);
  const hasRoute=plan.hours>0,activity=state.worksiteActivity[current.id];
  const advice=[];
  if(definition.planningOnly)advice.push(['neutral','Planning only','This site has no implemented production yet. Do not assign more workers until that changes.']);
  else{
   if(!workers||workers<definition.staffing.required)advice.push(['warning','Insufficient workforce','Assign at least '+definition.staffing.required+' workers to operate this site.']);
   if(!hasRoute)advice.push(['warning','No delivery route',missingTrail(plan)+'. Field goods cannot reach settlement stores until a valid delivery trail is available.']);
   if(definition.cultivation){
    const cycle=state.farmCycles[site.id],phase=farmStage(cycle,state.day),crop=farmCrop(current,cycle?.cropId);
    if(!cropUnlocked(crop,nation))advice.push(['warning','Research crop knowledge','This crop cannot be planted with the current knowledge.']);
    else if(phase==='fallow'){
     const window=farmWindow(crop,site.position,state.day,'sow');
     if(!window.open)advice.push(['neutral','Waiting for sowing season','The next sowing window opens in '+(window.next-state.day)+' days.']);
     else if(town){
      const plot=farmPlot(state,world,current),seed=farmSeedStatus(state,town,world.radius,crop);
      if(!plot?.valid)advice.push(['warning','Check the field','The current plot is not suitable for sowing. Review its crop and operating region.']);
      else if(seed.stock<plot.seed)advice.push(['warning','Obtain seed',formatQuantity(crop.seedGood,plot.seed)+' required; '+formatQuantity(crop.seedGood,seed.stock)+' currently available locally.']);
      else advice.push(['neutral','Ready for sowing','Review the crop and start sowing, or enable repeat sowing from the Overview.']);
     }
    }
   }else{
    const recipes=extractionRecipes.get(site.definitionId),selected=current.resourceTargets.map(id=>recipes?.get(id)).filter(Boolean);
    if(!selected.length)advice.push(['warning','Choose harvest targets','A crew only harvests selected resources. Edit targets to choose from local resources.']);
    else if(selected.some(recipe=>!nation?.knowledge.includes(recipe.knowledge)))advice.push(['warning','Harvest method unavailable','One or more selected resources require research. Review their methods in the Catalogue.']);
    if(activity?.status==='depleted')advice.push(['warning','Resource supply is low','The last recorded shift found too little accessible stock. Survey alternative targets or another operating region.']);
   }
   if(activity?.status==='storage'||activity?.delivery==='blocked')advice.push(['warning','Check storage and delivery','The last recorded shift could not finish normal delivery. Inspect the supporting settlement’s supply and storage.']);
  }
  if(!advice.length)advice.push(['neutral','No immediate intervention','Monitor actual harvests, field stock and deliveries before changing the crew or operating region.']);
  const key=JSON.stringify([town?.id,advice]);
  if(key===lastKey)return;
  lastKey=key;
  list.replaceChildren(...advice.map(([tone,title,copy])=>{
   const card=element('article',undefined,'facility-advice-card');card.dataset.tone=tone;
   card.append(element('strong',title),element('p',copy));
   return card;
  }));
  for(const btn of actions.querySelectorAll('.worksite-advisor-supply'))btn.remove();
  if(town&&site.ownerId===state.playerId){
   if(openStorage)actions.append(button('Inspect storage',()=>openStorage(town),'entity-action worksite-advisor-supply'));
   if(openSupply)actions.append(button('Inspect supply',()=>openSupply(town),'entity-action worksite-advisor-supply'));
  }
 };
 section.refresh();return section;
}

export function worksiteProduction(site,getState,world,deliver,abandon,economic,options={}){
 const {openStorage,openSupply,editTargets,editRegion,advisorOnly}=options;
 if(advisorOnly)return worksiteAdvisor(site,getState,world,options);
 const section=element('section',undefined,'entity-section worksite-production');
 section.dataset.production=site.id;
 const rows=element('dl',undefined,'worksite-metrics worksite-primary-metrics'),rates=element('ul',undefined,'worksite-output');
 const history=element('details',undefined,'worksite-history');
 const historyRows=element('dl',undefined,'worksite-metrics');
 history.append(element('summary','Last shift details'),historyRows);
 const definition=geographicDefinitions.get(site.definitionId);
 const recipes=extractionRecipes.get(site.definitionId),selected=site.resourceTargets.map(id=>recipes?.get(id)).filter(Boolean);
 const manual=button('Deliver field goods',deliver,'entity-action');
 manual.title='Use the crew’s remaining hauling hours to deliver available field goods to its supporting settlement.';
 const forecast=foodForecastCard(),delivery=deliveryProgressCard();
 const equipment=siteEquipment(site,definition,getState,world,economic,{
  openStorage,openSupply,deliver:{run:deliver,ready:()=>!manual.disabled&&!manual.hidden}
 });
 const overview=element('div',undefined,'worksite-summary');
 const condition=element('strong',undefined,'worksite-condition');
 const title=element('h3',definition.cultivation?'Cultivation':'Production and delivery');
 const stateLine=element('div',undefined,'worksite-state');
 stateLine.append(condition);
 const recent=element('div',undefined,'worksite-last-delivery');
 const recentTitle=element('strong','Last delivery');
 const recentDate=element('span',undefined,'muted');
 const recentGoods=element('div');
 recent.append(recentTitle,recentDate,recentGoods);
 recent.hidden=Boolean(definition.planningOnly);
 const targetActions=element('div',undefined,'geographic-actions worksite-target-actions');
 if(editTargets)targetActions.append(button('Edit harvest targets',editTargets,'entity-action'));
 if(editRegion)targetActions.append(button('Edit operating region',editRegion,'entity-action'));
 overview.append(stateLine,rows);
 if(targetActions.childElementCount)overview.append(targetActions);
 overview.append(recent);
 let lastDelivery,lastTown;
 section.append(title,overview,delivery.root,forecast.root,equipment.root,history);
 const farmActions=element('div',undefined,'geographic-actions farm-actions');
 const sowNote=element('p',undefined,'farm-sow-note muted');
 const sow=button('Sow crop',()=>economic?.({type:'sow-farm',id:site.id}),'entity-action');
 const clear=button('Clear standing crop',()=>{
  if(window.confirm('Clear this crop? Uncollected harvest and seed already sown will be lost. Repeat sowing will turn off. Field storage will not change.'))
   economic?.({type:'cancel-farm',id:site.id});
 },'entity-action');
 const liveFarm=()=>economicIndex(getState()).holders.get(site.id);
 const configure=patch=>economic?.({type:'configure-farm',id:site.id,...patch});
 const policy=element('div',undefined,'farm-policy');
 const picker=definition.cultivation?farmCropPicker(getState,liveFarm,world,cropId=>configure({cropId})):null;
 const protect=button('Release seed reserve',()=>{
  if(liveFarm()?.farming?.protectSeed===false)configure({protectSeed:true});
  else if(window.confirm('Release this farm’s seed reserve? The grain stays in storage, but meals, workshops and exports can now use it.'))
   configure({protectSeed:false});
 },'entity-action');
 const repeat=button('Repeat sowing: Off',()=>configure({repeat:!liveFarm()?.farming?.repeat}),'entity-action');
 const policyNote=element('p',undefined,'muted');
 repeat.title='Start another crop automatically when the field is fallow, staffed, connected and has local seed.';
 if(picker)section.insertBefore(picker.root,overview);
 policy.append(protect,repeat,policyNote);
 if(definition.cultivation){sow.setAttribute('aria-describedby','farm-sow-note');sowNote.id='farm-sow-note';
  farmActions.append(sow,clear);section.append(sowNote,farmActions,policy);}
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
 const refreshForecast=()=>{if(section.isConnected)section.refresh();};
 section.refresh=()=>{
  const state=getState();
  const current=economicIndex(state).holders.get(site.id)??site;
  const workers=state.assignments[site.id]?.workers??0;
  const town=economicIndex(state).holders.get(current.settlementId),nation=state.nations.find(n=>n.id===site.ownerId);
  const siteActivity=state.worksiteActivity[site.id];
  const record=siteActivity?.lastDelivery;
  const last=record&&record.settlementId===town?.id?record:null;
  if(last!==lastDelivery||town?.name!==lastTown){
   lastDelivery=last;
   lastTown=town?.name;
   recentTitle.textContent=town?'Last delivery to '+town.name:'Last delivery';
   const date=last?calendar(last.day):null;
   recentDate.textContent=date?'Day '+date.day+' · Month '+date.month+' · Year '+date.year:'';
   recentGoods.replaceChildren(last?outputs(last.goods,'No goods recorded'):'No delivery recorded');
  }
  const foodReport=selectsFoodWorksite(current)?worksiteFoodForecast(state,world,current,workers,{onUpdate:refreshForecast}):null;
  forecast.update(foodReport,{settlement:town?.name,day:state.day});
  const plan=worksiteDeliveryPlan(state,world,current,town),hasRoute=plan.hours>0;
  const fieldGoods=state.inventories[inventoryId(site.id)]?.goods;
  const transit=definition.cultivation||foodReport?worksiteTransitProgress(state,current,workers):null;
  const outlook=town&&(definition.cultivation||foodReport)?foodOutlook(state,town,world.radius):null;
  const status=definition.planningOnly?'planned':!workers?'idle':!recipes?'locked':!selected.length?'targets':selected.some(recipe=>!nation?.knowledge.includes(recipe.knowledge))?'knowledge':
   workers<definition.staffing.required?'staffing':siteActivity?.status;
  condition.textContent=(status==='planned'?'Planned only · no production yet':productionStatus[status])??'Ready for the next day';
  condition.hidden=Boolean(definition.cultivation);
  stateLine.hidden=condition.hidden;
  condition.classList.toggle('is-blocked',['idle','staffing','storage','locked','knowledge','depleted','targets'].includes(status));
  const bonus=Math.round((productivity(nation,site.definitionId,town)-1)*100);
  const metrics=[...(bonus?[['Knowledge and policy',(bonus>0?'+':'')+bonus+'% productivity']]:[]),
   ['Crew',definition.planningOnly?(workers?workers+' assigned · can be released':'Staffing unavailable'):workers+' assigned · '+definition.staffing.required+' needed'],
   ['Delivers to',town?.name??'No supporting settlement'],
   ['Delivery',!hasRoute?deliveryStatus[plan.kind==='no-land-trail'?'no-land-trail':'disconnected']:
    siteActivity?deliveryStatus[siteActivity.delivery]:'Awaiting field goods']];
  if(!definition.cultivation&&!definition.planningOnly){
   const targets=element('span',undefined,'worksite-target-links');
   for(const recipe of selected){
    const link=button(null,null,'catalogue-inline');
    link.append(illustratedLabel(recipe.resourceId));
    bindCatalogueReference(link,recipe.resourceId,'natural');targets.append(link);
   }
   metrics.unshift(['Harvest targets',selected.length?targets:'None selected · choose what the crew will harvest']);
   const targetPools=Object.entries(worksiteStockAccess(state,world,current,{poolsOnly:true}));
   if(targetPools.length){
    const summary=element('span');
    targetPools.forEach(([id,count],i)=>{
     if(i)summary.append(' · ');
     const access=count===null?'access unavailable':count===0?'no accessible pool':count===1?'1 accessible pool':count+' accessible pools';
     summary.append(catalogueLink(id,null,'natural'),' ('+access+')');
    });
    summary.append(element('p','Shared reserves are local, not owned by a nation. Nearby crews, including rival crews, can reduce the amount available here even when their regions do not touch. Changes in availability alone do not identify which crew harvested the resource.','muted'));
    metrics.push(['Shared reserves',summary]);
   }
  }
  if(!definition.cultivation)delivery.update(extractionDelivery({site:current,report:foodReport,plan,status,activity:siteActivity,town,transit,fieldGoods}));
  if(definition.cultivation){
   const cycle=state.farmCycles[site.id],stage=farmStage(cycle,state.day),live=liveFarm()??site;
   const crop=farmCrop(live,cycle?.cropId),learned=cropUnlocked(crop,nation);
   delivery.update(farmDelivery({stage,cycle,crop,position:site.position,day:state.day,workers,plan,town,transit,activity:siteActivity,fieldGoods,learned,outlook}));
   const plot=farmPlot(state,world,live),seed=farmSeedStatus(state,town,world.radius,crop);
   const amount=value=>formatQuantity(crop.seedGood,value);
   const harvest=value=>formatQuantity(crop.harvestGood,value);
   const sowWindow=farmWindow(crop,site.position,state.day,'sow');
   const harvestWindow=farmWindow(crop,site.position,Math.max(state.day,cycle?.maturesDay??state.day),'harvest');
   const phase=stage==='fallow'?'Fallow':stage==='planting'?'Planting':stage==='growing'?'Growing':
    harvestWindow.open?'Ready to harvest':'Standing crop · waiting for harvest season';
   metrics.unshift(['Crop',catalogueLink('grow-'+crop.id,crop.name,'recipe')],['Stage',!learned?'Locked · missing crop knowledge':phase],
    ['Expected harvest',harvest(cycle?.expected??plot?.yield??0)]);
   metrics.push(['Sowing window',sowWindow.open?'Open':'Opens in '+(sowWindow.next-state.day)+' days']);
   if(cycle?.maturesDay&&!harvestWindow.open)
    metrics.push(['Harvest window','Opens in '+(harvestWindow.next-state.day)+' days']);
   const foodMethod=(foodRecipesByInput.get(crop.harvestGood)??[])[0]?.recipe;
   const use=element('span');
   if(edible(crop.harvestGood))use.append('Feeds residents once delivered to local storage.');
   else if(foodMethod)use.append('Not edible as harvested. ',catalogueLink(foodMethod.id,foodMethod.name,'recipe'),
    ' at '+geographicDefinitions.get(foodMethod.site).name+'.');
   else use.append('Not edible as harvested. No playable meal recipe for this crop yet.');
   metrics.push(['Use after harvest',use]);
   metrics.push(['Town seed reserve',amount(seed.protected)+' held back · '+amount(seed.target)+' target']);
   if(stage==='harvest')metrics.push(['Standing crop',harvest(cycle.remaining)]);
   picker.update(state,live,crop,nation,Boolean(cycle));
   const repeats=Boolean(live.farming?.repeat),protectedSeed=live.farming?.protectSeed!==false;
   sow.textContent='Sow '+crop.name.toLowerCase();
   sow.hidden=Boolean(cycle)||site.ownerId!==state.playerId;
   sow.disabled=!learned||!plot?.valid||seed.stock<plot.seed||!sowWindow.open;
   sowNote.hidden=sow.hidden;
   let note=!sowWindow.open?'Wait for the sowing window.':!learned?'Research this crop before sowing.':!plot?.valid?'Choose a suitable plot before sowing.':
    amount(plot.seed)+' needed · '+amount(seed.stock)+' available in '+(town?.name??'local storage')+'.';
   if(learned&&plot?.valid&&seed.stock<plot.seed){
    const stock=seedStocks(state,site.ownerId).get(crop.seedGood);
    if(!stock?.stored)note+=' None in national storage. Check the crop picker for seed sources.';
    else if(stock.available<plot.seed)note+=' National stock is too low or partly reserved. Check Seed locations.';
    else note+=' More is stored elsewhere. Use Seed locations to find it, then send it to this settlement.';
   }
   if(learned&&plot?.valid&&!hasRoute)note+=' No delivery route: a harvest would stay in the field.';
   else if(!sow.disabled&&!workers)note+=' Assign workers after sowing to start planting.';
   if(sowNote.textContent!==note)sowNote.textContent=note;
   sow.title=note;
   clear.hidden=!cycle||site.ownerId!==state.playerId;
   policy.hidden=site.ownerId!==state.playerId||!learned;
   picker.root.hidden=policy.hidden;
   protect.textContent=protectedSeed?'Release seed reserve':'Protect seed';
   repeat.textContent='Repeat sowing: '+(repeats?'On':'Off');
   repeat.setAttribute('aria-pressed',String(repeats));
   policyNote.textContent=repeats&&stage==='fallow'?(!workers?'Repeat order waiting for workers.':!hasRoute?'Repeat order waiting for a delivery trail.':
    !plot?.valid?'Repeat order waiting for a suitable plot.':seed.stock<plot.seed?'Repeat order waiting for local seed.':
    !sowWindow.open?'Repeat order waiting for the sowing window in '+(sowWindow.next-state.day)+' days.':'Repeat order ready for the next day.'):
    protectedSeed?'Stock is held for sowing as it becomes available. Workshops and exports can use the surplus.':'This farm’s seed is not protected from other uses.';

  }
  if(!definition.cultivation&&!definition.planningOnly&&workers){
   const reserves=worksiteReserveSignals(state,site);
   if(reserves.length){
    const note=element('span');
    reserves.forEach(({id,depleted},i)=>{
     if(i)note.append(' · ');
     note.append(catalogueLink(id,null,'natural'),depleted?': no full harvest available':': scarce in this area');
    });
    metrics.push(['Reserves on day '+number.format(siteActivity.day+1),note]);
   }else if(status==='depleted')metrics.push(['Reserves on day '+number.format(siteActivity.day+1),'The recorded shift found too little accessible stock for a harvest.']);
   if(outlook?.demand&&outlook.days<foodSecurity.recoveryBufferDays&&!foodReport?.shortfallBeforeDelivery&&
     (outlook.net<0||outlook.meal?.shortfall||outlook.flow&&outlook.flow.delivered<outlook.demand&&outlook.net===null))
    metrics.push(['Town food supply','Local food is running short. A harvest only helps once it reaches town.']);
  }
  if(hasRoute)metrics.push(['Hauling trip',number.format(plan.hours)+' hours round trip · '+
   (plan.kind==='aquatic'?'Aquatic delivery':'Land trail'+(plan.crossings?' · '+plan.crossings+' stream '+(plan.crossings===1?'crossing':'crossings'):''))]);
  const historyMetrics=[];
  history.hidden=!siteActivity;
  if(siteActivity){
   historyMetrics.push(['Last work day',number.format(siteActivity.day+1)],
    ...(!definition.cultivation?[['Last work day efficiency',Math.round(siteActivity.efficiency*100)+'% before resource abundance']]:[]),
    ['Last work day harvest',outputs(siteActivity.output,'None')],
    ['Last work day deliveries',outputs(siteActivity.delivered,'None')]);
   const reserves=Object.entries(siteActivity.calculation?.targets??{})
    .filter(([,target])=>target.poolCount&&Number.isFinite(target.reserveShare));
   if(reserves.length){
    const readings=element('span');
    reserves.forEach(([id,target],i)=>{
     if(i)readings.append(' · ');
     readings.append(catalogueLink(id,null,'natural'),' '+Math.round(target.reserveShare*100)+'% of original accessible reserves');
    });
    historyMetrics.push(['Recorded reserves on day '+number.format(siteActivity.day+1),readings]);
   }
   const abundance=Object.entries(siteActivity.abundance);
   if(abundance.length){
    const values=element('span');
    abundance.forEach(([id,value],index)=>{
     if(index)values.append(' · ');
     values.append(catalogueLink(id,null,'natural'),' '+Math.round(value*100)+'%');
    });
    historyMetrics.push(['Last work day abundance',values]);
   }
  }
  // Pair values with their labels in compact cards so they scan as a unit.
  const cards=document.createDocumentFragment();
  for(const metric of metrics){
   const card=element('div');
   card.dataset.metric=metric[0].toLowerCase().replaceAll(' ','-');
   stats(card,[metric]);
   cards.append(card);
  }
  rows.replaceChildren(cards);
  stats(historyRows,historyMetrics);
  const inventory=state.inventories[inventoryId(site.id)];
  manual.disabled=!hasRoute||!Object.keys(inventory?.goods??{}).length||workers*hauling.hoursPerWorker<=
   (siteActivity?.day===state.day?siteActivity.hoursUsed+1e-9:0);
  manual.hidden=site.ownerId!==state.playerId||definition.planningOnly;
  equipment.update(state,current);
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
