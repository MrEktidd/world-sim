import {barley} from '../definitions/cultivation.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {registry} from '../resources/registry.js';
import {farmStage,localBarley,canCultivate} from '../simulation/cultivation.js';
import {economicIndex,workforceSummary} from '../simulation/economy.js';
import {foodOutlook} from '../simulation/food-outlook.js';
import {inventoryId} from '../simulation/inventory.js';
import {facilityReport} from '../simulation/production.js';
import {transportReport} from '../simulation/transport.js';
import {worksiteDeliveryPlan} from '../simulation/worksite-route.js';
import {button,element,readPreference,savePreference} from './ui.js';

const edible=id=>registry.definitions.get(id)?.components.food;
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const fmt=n=>number.format(n);
const days=n=>fmt(n)+' '+(n===1?'day':'days');
const shortageDays=7;
const guideKey='world-sim-first-settlement-guide';
const foodOutput=def=>Object.keys(def.outputs).some(edible);

export function settlementOutlook(state,world,town){
 const food=foodOutlook(state,town,world.radius),workforce=workforceSummary(state,town);
 const sites=economicIndex(state).bySettlement.get(town.id)??[];
 const farms=sites.filter(site=>site.definitionId==='farm'&&state.farmCycles?.[site.id]).map(site=>{
  const cycle=state.farmCycles[site.id],stage=farmStage(cycle,state.day);
  return {site,cycle,stage,remaining:stage==='growing'?cycle.maturesDay-state.day:null};
 });
 const growing=farms.filter(row=>row.stage==='growing').sort((a,b)=>a.remaining-b.remaining);
 const farmsById=new Map(farms.map(farm=>[farm.site.id,farm]));
 const ready=farms.find(row=>row.stage==='harvest');
 const routes=(state.transportRoutes??[]).filter(route=>route.destinationId===town.id&&route.trip?.cargo>0&&
  ['outbound','blocked'].includes(route.trip.phase)&&edible(route.resourceId));
 const inCargo=routes.reduce((sum,route)=>sum+route.trip.cargo*edible(route.resourceId).hunger,0);
 const eta=routes.map(route=>transportReport(state,route).etaDays).filter(n=>n!==null);
 const barleyKg=localBarley(state,town,world.radius);
 const foodSites=sites.filter(site=>{
  const recipes=extractionRecipes.get(site.definitionId);
  return site.region&&site.resourceTargets?.some(id=>recipes?.get(id)&&foodOutput(recipes.get(id)));
 });
 const issues=[];
 const add=(rank,key,title,detail,action)=>issues.push({rank,key,title,detail,action});
 const low=food.days!==null&&food.days<=shortageDays;
 if(food.meal?.shortfall) add(0,'shortfall','People went hungry',
  fmt(food.meal.shortfall)+' rations short at the last meal. Only edible goods already in local storage can feed this town.',{type:'inventory',label:'Open food stores'});
 if(low&&!food.meal?.shortfall)add(1,'low-food','Food reserves are low',
  'You have '+days(food.days)+' of food at current demand, without new deliveries.',{type:'build',label:'Find food worksites'});
 if(low&&growing[0]?.remaining>food.days)add(2,'too-late','Barley won’t arrive in time',
  'The first crop matures in '+days(growing[0].remaining)+', before harvest, hauling or cooking. Keep gathering or bring in food now.',
  {type:'site',id:growing[0].site.id,label:'Inspect farm'});
 const foodAndFarm=new Map([...foodSites,...farms.map(x=>x.site)].map(site=>[site.id,site]));
 for(const site of foodAndFarm.values()){
  const field=state.inventories[inventoryId(site.id)],goods=Object.entries(field?.goods??{});
  const fieldFood=goods.reduce((sum,[id,amount])=>sum+amount*(edible(id)?.hunger??0),0);
  const fieldGrain=field?.goods[barley.good]??0;
  const workers=state.assignments[site.id]?.workers??0;
  const farm=farmsById.get(site.id);
  if((fieldFood||fieldGrain)&&!worksiteDeliveryPlan(state,world,site,town).hours)
   add(2,'no-trail:'+site.id,site.name+' has no delivery route',
    'Goods are still in field storage and do not count toward meals.',{type:'site',id:site.id,label:'Inspect worksite'});
  else if(farm?.stage==='harvest'&&state.worksiteActivity[site.id]?.status==='storage')
   add(2,'field-full:'+site.id,site.name+' cannot finish harvesting',
    'Field storage is full. Make room by delivering the goods already there.',{type:'site',id:site.id,label:'Inspect farm'});
  else if(!workers&&(farm?.stage==='harvest'||farm?.stage==='planting'||fieldFood||fieldGrain))
   add(3,'crew:'+site.id,site.name+(farm?.stage==='harvest'?' is ready to harvest':' needs a crew'),
    farm?.stage==='harvest'?'The grain is still standing. Assign workers to harvest it.':'There are no workers assigned to plant or deliver goods.',
    {type:'workforce',label:'Assign workers'});
 }
 if(routes.some(route=>route.trip.phase==='blocked'))add(2,'cargo-blocked','A food shipment can’t unload',
  'Its goods are still with the carriers. Check compatible destination storage.',{type:'logistics',label:'Open Logistics'});
 if(barleyKg>=6){
  const hearths=sites.filter(site=>site.definitionId==='communal-hearth'&&site.lifecycle==='established');
  const configured=hearths.find(site=>site.recipeId==='make-barley-porridge');
  if(configured){
   const report=facilityReport(state,configured,world.radius);
   if(/Missing inputs|Inputs held back|No crew|storage is full|Outside the settlement/i.test(report.status)){
    const lackFuel=report.status==='Missing inputs'&&report.missing.some(row=>row.goods.includes('wood'));
    add(4,'hearth:'+configured.id,lackFuel?'The Hearth needs firewood':configured.name+' cannot make porridge',
     lackFuel?'Barley must be cooked before it can feed anyone.':report.status,
     {type:'site',id:configured.id,label:'Open Hearth'});
   }
  }else add(4,'uncooked','Stored barley isn’t ready to eat',
   'Keep grain for seed, or make porridge at a Communal Hearth.',
   hearths[0]?{type:'site',id:hearths[0].id,label:'Open Hearth'}:{type:'build',label:'Find a Hearth'});
 }
 const nation=state.nations.find(n=>n.id===town.ownerId);
 const project=state.research?.[nation?.id]?.project;
 const guide=[
  {done:foodSites.some(site=>state.assignments[site.id]?.workers>0)||food.everDelivered,title:'Find a reliable food source',
   detail:'Pick an available food resource nearby. Place a gathering, fishing or hunting site, then assign a crew.',
   action:{type:foodSites.length?'workforce':'build',label:foodSites.length?'Open Workforce':'Open construction'}},
  {done:food.everDelivered,title:'Check what reached town',
   detail:'A harvest at a worksite isn’t a meal yet. See what the crew delivered and what people ate in settlement storage.',
   action:{type:'inventory',label:'Open food stores'}},
  {done:canCultivate(nation)||project?.id==='cultivation',title:'Try Cultivation when you’re ready',
   detail:'Optional. Research it while gathering continues, and plan for barley’s long growing season.',
   action:{type:'research',label:'Open Research'}}
 ];
 return {food,workforce,growing:growing[0]??null,ready:ready??null,barleyKg,inCargo,eta:eta.length?Math.min(...eta):null,
  issues:issues.sort((a,b)=>a.rank-b.rank||a.key.localeCompare(b.key)),guide};
}

function metric(label,value){
 const row=element('div',undefined,'settlement-outlook-metric');
 row.append(element('dt',label),element('dd',value));return row;
}

export function settlementOutlookPanel(open){
 const root=element('section',undefined,'settlement-outlook');
 const alternate=element('div');
 const heading=element('header',undefined,'settlement-outlook-heading');
 const title=element('h3','Settlement outlook'),runway=element('p',undefined,'settlement-outlook-runway');
 const trend=element('p',undefined,'muted');
 heading.append(title,runway,trend);
 const detail=element('dl',undefined,'settlement-outlook-metrics');
 const priority=element('div',undefined,'settlement-outlook-priorities');
 const guide=element('details',undefined,'settlement-outlook-guide');
 const guideTitle=element('summary','First Settlement guide');guide.append(guideTitle);
 const guideBody=element('div');guide.append(guideBody);
 const manage=button('Hide First Settlement guide',()=>persist(!dismissed),'entity-action');
 const actionLink=action=>button(action.label,()=>open(action,town),'entity-action');
 root.append(heading,detail,priority,guide,alternate);
 alternate.append(manage);
 let current,lastKey,lastIssues,lastGuide,town,dismissed=false;
 function persist(hide){
  const prior=readPreference(guideKey)??{};
  savePreference(guideKey,{...prior,[current]:hide});
  dismissed=hide;
  guide.hidden=hide;
  manage.textContent=hide?'Show First Settlement guide':'Hide First Settlement guide';
  if(!hide)guide.open=true;
 }
 function update(report,recordId,settlement){
  town=settlement;
  if(current!==recordId){
   current=recordId;dismissed=Boolean(readPreference(guideKey)?.[current]);guide.hidden=dismissed;
   guide.open=!dismissed;manage.textContent=dismissed?'Show First Settlement guide':'Hide First Settlement guide';
   lastKey=lastIssues=lastGuide=null;
  }
  const stable={...report,growing:report.growing?{remaining:report.growing.remaining,site:{name:report.growing.site.name}}:null,
   ready:report.ready?.site.name??null,food:{...report.food,meal:{shortfall:report.food.meal?.shortfall}}};
  const key=JSON.stringify(stable);
  if(lastKey===key)return;
  lastKey=key;
  const {food,workforce,growing,ready,barleyKg,inCargo,eta,issues,guide:steps}=report;
  runway.textContent=food.days===null?'No residents':days(food.days)+' of food on hand';
  trend.textContent=food.net===null?'No new deliveries assumed. A stock trend appears after four daily readings.':
   'Observed over '+days(food.intervals)+': '+(Math.abs(food.net)<.05?'stock steady':
    (food.net<0?'falling ':'rising ')+fmt(Math.abs(food.net))+' rations/day')+'. Not a forecast.';
  detail.replaceChildren(metric('Edible food in storage',fmt(food.rations)+' rations'),
   metric('Daily food demand',fmt(food.demand)+' rations'),metric('Unassigned workers',fmt(workforce.unassigned)),
   ...(growing?[metric('Next crop matures',days(growing.remaining)+' · not yet food')]:ready?[metric('Barley','Ready to harvest · not yet food')]:[]),
   ...(barleyKg?[metric('Uncooked barley',fmt(barleyKg)+' kg · not yet food')]:[]),
   ...(inCargo?[metric('Food in transit',fmt(inCargo)+' rations'+(eta!==null?' · first arrival ~'+days(eta):' · unloading blocked'))]:[]));
  const issueKey=JSON.stringify(issues);
  if(lastIssues!==issueKey){
   lastIssues=issueKey;
   const title=element('h4','What needs attention');
   if(!issues.length)priority.replaceChildren(title,element('p','No urgent food or farm blockers.','muted'));
   else priority.replaceChildren(title,...issues.slice(0,4).map(issue=>{
    const row=element('article',undefined,'settlement-outlook-issue');
    row.dataset.issue=issue.key;
    row.append(element('strong',issue.title),element('p',issue.detail),actionLink(issue.action));return row;
   }),...(issues.length>4?[element('p',fmt(issues.length-4)+' more in settlement and worksite inspectors.','muted')]:[]));
  }
  const guideState=JSON.stringify(steps);
  if(lastGuide===guideState)return;
  lastGuide=guideState;
  const completed=steps.filter(step=>step.done).length;
  guideTitle.textContent='First Settlement guide · '+completed+'/'+steps.length;
  const next=steps.find(step=>!step.done);
  guideBody.replaceChildren();
  if(next)guideBody.append(element('strong',next.title),element('p',next.detail),actionLink(next.action));
  else guideBody.append(element('p','You’ve set up a food source and started planning ahead. Keep an eye on your reserves as the settlement grows.'));
  const checklist=element('ol');
  steps.forEach(step=>checklist.append(element('li',step.title+(step.done?' · Done':''))));
  guideBody.append(checklist);
 }
 return {root,update};
}
