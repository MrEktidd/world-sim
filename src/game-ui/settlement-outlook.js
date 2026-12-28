import {strategicIssues} from '../simulation/advisories.js';
import {projectedResearch,projectedResearchForCrew} from '../simulation/research.js';
import {learnedKnowledge} from '../definitions/scenarios.js';
import {crops,farmCrop} from '../definitions/cultivation.js';
import {processingRecipes} from '../definitions/production.js';
import {localCropStock,seedReserveTargets} from '../simulation/seed-reserves.js';
import {formatQuantity,quantityFromTicks} from '../simulation/quantity.js';
import {extractionRecipes} from '../definitions/extraction.js';
import {registry} from '../resources/registry.js';
import {farmStage,canCultivate} from '../simulation/cultivation.js';
import {farmWindow} from '../simulation/farm-calendar.js';
import {economicIndex,researchId,workforceSummary} from '../simulation/economy.js';
import {foodOutlook} from '../simulation/food-outlook.js';
import {townDevelopmentFacts,developmentReport} from '../simulation/development.js';
import {developmentPaths,developmentRequirements} from '../definitions/development.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {logGoods} from '../resources/timber.js';
import {inventoryId,availableQuantity} from '../simulation/inventory.js';
import {facilityReport,housingReport} from '../simulation/production.js';
import {growthHeadroom} from '../simulation/growth-headroom.js';
import {growthHeadroomCard} from './growth-headroom.js';
import {incomingFood,worksiteReserveSignals,decliningFoodRisk} from '../simulation/food-security.js';
import {foodSecurity} from '../definitions/food-security.js';
import {foodDays,foodFlowText,rationCount} from './food-alert.js';
import {worksiteDeliveryPlan} from '../simulation/worksite-route.js';
import {button,element,readPreference,savePreference} from './ui.js';
import {provisioningAction,provisioningCard} from './provisioning-outlook.js';
import {measuredFoodCoversMeals} from '../simulation/provisioning.js';
import {populationOutlook} from './population-panel.js';

const edible=id=>registry.definitions.get(id)?.components.food;
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const fmt=n=>number.format(n);
const days=n=>fmt(n)+' '+(n===1?'day':'days');
const shortageDays=foodSecurity.recoveryBufferDays;
const guideKey='world-sim-first-settlement-guide';
const foodOutput=def=>Object.keys(def.outputs).some(edible);
const harvestGoods=new Set([...crops.values()].map(crop=>crop.harvestGood));
const cropRecipes=Map.groupBy([...processingRecipes.values()].flatMap(recipe=>
 foodOutput(recipe)?Object.keys(recipe.inputs??{}).filter(id=>harvestGoods.has(id)).map(good=>({good,recipe})):[]),row=>row.good);
const goodName=id=>registry.definitions.get(id)?.name??id;

export function settlementOutlook(state,world,town,provisioning=null){
 const food=foodOutlook(state,town,world.radius),workforce=workforceSummary(state,town);
 const sites=economicIndex(state).bySettlement.get(town.id)??[];
 const farmSites=sites.filter(site=>site.definitionId==='farm');
 const farms=farmSites.filter(site=>state.farmCycles?.[site.id]).map(site=>{
  const cycle=state.farmCycles[site.id],stage=farmStage(cycle,state.day);
  const harvest=stage==='harvest'?farmWindow(farmCrop(site,cycle.cropId),site.position,state.day,'harvest'):null;
  if(harvest&&!harvest.open)return {site,cycle,stage:'awaiting-season',remaining:harvest.next-state.day};
  return {site,cycle,stage,remaining:stage==='growing'?cycle.maturesDay-state.day:null};
 });
 const growing=farms.filter(row=>row.stage==='growing').sort((a,b)=>a.remaining-b.remaining);
 const farmsById=new Map(farms.map(farm=>[farm.site.id,farm]));
 const ready=farms.find(row=>row.stage==='harvest');
 const waitingSeason=farms.filter(row=>row.stage==='awaiting-season').sort((a,b)=>a.remaining-b.remaining)[0];
 const inbound=incomingFood(state,town);
 const nextDelivery=inbound.find(item=>item.days!==null)??null;
 const blocked=inbound.filter(item=>item.days===null);
 const seeds=seedReserveTargets(state).get(town.id);
 const stored=[...harvestGoods].filter(id=>!edible(id)).flatMap(id=>{
  const stock=localCropStock(state,town,world.radius,id);
  return stock?[{id,stock,held:Math.min(stock,quantityFromTicks(id,seeds?.get(id)??0))}]:[];
 });
 const foodCandidates=sites.filter(site=>site.region&&
  Array.from(extractionRecipes.get(site.definitionId)?.values()??[]).some(foodOutput));
 const foodSites=foodCandidates.filter(site=>{
  const recipes=extractionRecipes.get(site.definitionId);
  return site.resourceTargets?.some(id=>recipes.has(id)&&foodOutput(recipes.get(id)));
 });
 const firstFoodSite=foodSites[0]??foodCandidates[0];
 const issues=strategicIssues(state,town,workforce);
 const add=(rank,key,title,detail,action)=>issues.push({rank,key,title,detail,action});
 const low=food.days!==null&&food.days<=shortageDays;
 const decline=decliningFoodRisk(state,town,{...food,shortfall:food.meal?.shortfall},()=>inbound);
 if(decline)add(0,'food-source-falling',decline.site.name+' can no longer deliver as much food',
  'At the current rate, food could run out in about '+days(Math.ceil(decline.days))+
  '. Move crews to better grounds or add another food source.',
  {type:'site',id:decline.site.id,label:'Inspect food source'});
 if(food.meal?.shortfall) add(0,'shortfall','People went hungry',
  fmt(food.meal.shortfall)+' rations short at the last meal. Only edible goods already in local storage can feed this town.',{type:'inventory',label:'Open food stores'});
 if(low&&!food.meal?.shortfall)add(1,'low-food','Food reserves are low',
  'You have '+days(food.days)+' of food at current demand, without new deliveries.',  {type:'survey-food',label:'Survey nearby food grounds'});
 const drawdown=food.net<0?food.rations/-food.net:Infinity;
 if(workforce.unassigned>0&&(low||food.meal?.shortfall||drawdown<=30))add(3,'available-food-labour',
  fmt(workforce.unassigned)+' available workers can help secure food',
  'Compare nearby food grounds with a separate reserve and a short delivery trail. Use the first-haul and ration forecasts before assigning more workers; expanding the same depleted ground may not improve output. Provisions focus can also improve food delivery at the expense of materials.',
  {type:'survey-food',label:'Survey nearby food grounds'});
 if(!low&&drawdown<=14)add(1,'falling-food','Food stores are trending down',
  'At the recent rate, your stores would last about '+days(Math.ceil(drawdown))+'. A delivery or demand change can move that estimate.',
  {type:'inventory',label:'Open food stores'});
 if(low&&growing[0]?.remaining>food.days)add(2,'too-late','Food may run out before the crop matures',
  'The first crop matures in '+days(growing[0].remaining)+', before harvest, hauling or cooking. Keep gathering or bring in food now.',
  {type:'site',id:growing[0].site.id,label:'Inspect farm'});
 const foodAndFarm=new Map([...foodSites,...farmSites].map(site=>[site.id,site]));
 for(const site of foodAndFarm.values()){
  const field=state.inventories[inventoryId(site.id)],goods=Object.entries(field?.goods??{});
  const fieldFood=goods.reduce((sum,[id,amount])=>sum+amount*(edible(id)?.hunger??0),0);
  const fieldGrain=goods.some(([id,amount])=>harvestGoods.has(id)&&amount>0);
  const workers=state.assignments[site.id]?.workers??0;
  const farm=farmsById.get(site.id);
  const activity=state.worksiteActivity[site.id];
  const reserve=workers?worksiteReserveSignals(state,site):[];
  if(reserve.length) add(low?1:3,'low-reserve:'+site.id,site.name+' is running low',
   reserve.map(({id})=>goodName(id)).join(', ')+': little of this area’s original accessible stock remains. Survey a fresh area or diversify your food supply.',
   {type:'site',id:site.id,label:'Inspect worksite'});
  else if(workers&&low&&activity?.status==='accumulating'&&!Object.keys(activity.delivered??{}).some(edible))
   add(2,'slow-harvest:'+site.id,site.name+' hasn’t delivered food today',
    'Harvest progress doesn’t feed the town. Check the targets, crew and hauling time, or add a second source.',
    {type:'site',id:site.id,label:'Inspect worksite'});
  if((fieldFood||fieldGrain)&&!worksiteDeliveryPlan(state,world,site,town).hours)
   add(2,'no-trail:'+site.id,site.name+' has no delivery route',
    'Goods are still in field storage and do not count toward meals.',{type:'site',id:site.id,label:'Inspect worksite'});
  else if(farm?.stage==='harvest'&&state.worksiteActivity[site.id]?.status==='storage')
   add(2,'field-full:'+site.id,site.name+' cannot finish harvesting',
    'Field storage is full. Make room by delivering the goods already there.',{type:'site',id:site.id,label:'Inspect farm'});
  else if(!workers&&(farm?.stage==='harvest'||farm?.stage==='planting'||fieldFood||fieldGrain))
   add(3,'crew:'+site.id,site.name+(farm?.stage==='harvest'?' is ready to harvest':' needs a crew'),
    farm?.stage==='harvest'?'The grain is still standing. Assign workers to harvest it.':'There are no workers assigned to plant or deliver goods.',
    {type:'site',id:site.id,label:'Inspect worksite crew'});
 }
 for(const [id,ticks] of seeds??[]){
  const repeating=farmSites.find(site=>site.farming?.repeat&&!state.farmCycles?.[site.id]&&
   crops.get(site.farming.cropId)?.seedGood===id);
  if(!repeating)continue;
  const stock=localCropStock(state,town,world.radius,id);
  if(stock<repeating.farming.seed)add(3,'seed:'+id,'A farm is waiting for seed',
   formatQuantity(id,stock)+' in local storage. The repeat order needs '+formatQuantity(id,repeating.farming.seed)+' to start.',
   {type:'site',id:repeating.id,label:'Inspect farm'});
 }
 if(blocked.some(item=>item.kind!=='caravan'))add(2,'cargo-blocked','A food shipment can’t unload',
  'Its goods are still with the carriers. Check compatible destination storage.',{type:'logistics',label:'Open Logistics'});
 for(const {id,stock,held} of stored){
  const options=(cropRecipes.get(id)??[]).filter(({recipe})=>recipe.inputs[id]<=stock);
  if(!options.length)continue;
  const buildings=sites.filter(site=>site.lifecycle==='established'&&options.some(({recipe})=>recipe.site===site.definitionId));
  const configured=buildings.find(site=>options.some(({recipe})=>site.recipeId===recipe.id));
  if(configured){
   const report=facilityReport(state,configured,world.radius);
   if(/Missing inputs|Inputs held back|No crew|storage is full|Outside the settlement/i.test(report.status)){
    add(4,'processor:'+configured.id,configured.name+' cannot process '+goodName(id).toLowerCase(),
     report.status,{type:'site',id:configured.id,label:'Open facility'});
   }
  }else if(options.some(({recipe})=>recipe.inputs[id]<=stock-held))add(4,'uncooked:'+id,goodName(id)+' isn’t ready to eat',
   'Choose a food recipe to process the surplus. Seed held for sowing stays in storage.',
   buildings[0]?{type:'site',id:buildings[0].id,label:'Open facility'}:{type:'build-workshops',label:'Find a processing site'});
 }
 const nation=state.nations.find(n=>n.id===town.ownerId);
 const research=state.research?.[nation?.id],project=research?.project;
 const season=farms.find(row=>row.stage==='planting')??ready??waitingSeason??growing[0];
 const firstFarm=farmSites[0],idleFarm=farmSites.find(site=>!farmsById.has(site.id));
 let cultivationNext=null;
 const researchAction={type:'research',label:'Open Research'};
 const cultivationAction={type:'research',id:'cultivation',label:'Open Cultivation'};
 if(project?.settlementId===town.id&&!project.paused&&!state.assignments[researchId(nation.id)]?.workers)
  add(5,'research-unstaffed','No researchers assigned','This project will not earn RP until a researcher is assigned.',researchAction);
 if(!canCultivate(nation)&&project?.id==='cultivation'){
  const rate=projectedResearch(state,nation),remaining=learnedKnowledge.get('cultivation').rp-(research.progress.cultivation?.rp??0);
  cultivationNext={title:project.paused?'Resume Cultivation research':'Cultivation is underway',
   detail:rate?days(Math.ceil(remaining/rate))+' of research left. Keep gathering food while research runs.':
    'Assign researchers to continue. '+remaining.toFixed(1)+' RP remaining.',action:cultivationAction};
 }else if(research?.rewards.includes('cultivation')){
  cultivationNext={title:'Collect the starter seed',
   detail:'Cultivation is ready. Claim the one-time starter seed at the capital in Research.',action:cultivationAction};
 }else if(canCultivate(nation)&&!firstFarm){
  cultivationNext={title:'Survey a farm plot',detail:'Compare fertile sites with a delivery trail to town.',
   action:{type:'build-worksites',label:'Find farms in Build'}};
 }else if(season){
  const {site,stage,remaining}=season;
  const working=state.assignments[site.id]?.workers??0;
  if(stage!=='growing'||!working) cultivationNext={title:stage==='planting'?(working?'Plant the crop':'Staff the farm to finish planting'):
    stage==='harvest'?(working?'Bring in the harvest':'Assign a harvest crew'):
    stage==='awaiting-season'?'Wait for the harvest window':'Keep food coming while the crop grows',
   detail:stage==='growing'?'Matures in '+days(remaining)+'. Growing doesn’t need workers, but harvesting and hauling do.':
    stage==='awaiting-season'?'Mature crop standing. The harvest window opens in '+days(remaining)+'. Keep other food coming.':
    'The crop isn’t yet in the settlement’s food stores.',action:{type:'site',id:site.id,label:'Inspect farm'}};
 }else if(idleFarm){
  const crop=farmCrop(idleFarm);
  cultivationNext={title:'Choose what to sow',detail:'The farm shows the seed needed and whether '+crop.name.toLowerCase()+' can be sown from local stock.',
   action:{type:'site',id:idleFarm.id,label:'Open farm'}};
 }
 const guideAdvice=provisioningAction(provisioning);
 const reliable=measuredFoodCoversMeals(food);
 const buffered=food.everDelivered&&food.days!==null&&food.days>=shortageDays&&
  (!provisioning||provisioning.limited||reliable||(provisioning.coverage>=1&&!provisioning.warning));
 const learned=nation.knowledge.filter(id=>learnedKnowledge.has(id));
 const facts=townDevelopmentFacts(state,town,sites);
 const contacts=nation.id===state.playerId?Object.keys(state.council?.relations??{}).length:0;
 const workshop=sites.find(s=>s.definitionId==='woodworking-shelter');
 const store=state.inventories[inventoryId(town.id)];
 const logs=store?logGoods.reduce((n,id)=>n+availableQuantity(store,id),0):0;
 const stone=store?availableQuantity(store,'stone'):0;
 const achievements=[
  food.everDelivered&&'Food delivered',
  learned.length&&(learned.length===1?learnedKnowledge.get(learned[0]).name+' learned':learned.length+' discoveries'),
  facts.agriculture&&'Harvest delivered',
  facts.industry&&'Manufacturing batch completed',
  contacts&&'Neighbour contacted',
  nation.id===state.playerId&&((state.council?.trades??0)>0||Boolean(state.council?.tradeHistory?.length))&&'Foreign exchange completed',
  ...Object.keys(nation.development?.paths??{}).map(id=>developmentPaths[id].name+' recognized')
 ].filter(Boolean);
 const directions=[];
 if(buffered){
  const national=developmentReport(state,nation.id);
  const {materials,hours}=geographicDefinitions.get('woodworking-shelter').construction;
  const workshopAdvice=workshop?.lifecycle!=='established'?'Finish construction and assign a worker before funding a batch.':
   'Fund a manufacturing order and assign a worker. Finished goods can meet household needs.';
  const options=[
   ['industry',workshop?workshopAdvice:
    'Woodworking Shelter · '+materials[0].amount+' logs, '+materials[1].amount+' stone, '+hours+' work hours. Free in town · '+fmt(logs)+' logs, '+fmt(stone)+' stone. Reserve a worker to process timber.',
    workshop?{type:'site',id:workshop.id,label:'Inspect shelter'}:{type:'build',label:'Open construction'}],
   ['agriculture',cultivationNext?.detail??'Keep gathering until your first harvest. Check seed and the planting window.',cultivationNext?.action??{type:'build-worksites',label:'Review plots'}],
   ['territory','Budget provisions for scouting. An owned outpost needs at least '+developmentRequirements.frontierResidents+' residents to count.',{type:'frontier',label:'Inspect frontier'}],
   contacts?['commerce','Compare offers after contact. Keep enough food for the return trip. Recognition also requires an established marketplace and completed foreign exchange.',{type:'trade-opportunities',label:'Check offers'}]:
    ['commerce','First make contact with a neighbouring nation. Recognition requires a marketplace and a completed foreign exchange.',{type:'frontier',label:'Find neighbours'}]
  ];
  for(const [key,detail,action] of options){
   if(nation.development?.paths?.[key]!==undefined)continue;
   const {study,name}=developmentPaths[key],tech=learnedKnowledge.get(study);
   const studyNeeded=!nation.knowledge.includes(study);
   const prerequisite=tech.prerequisites.find(id=>!nation.knowledge.includes(id));
   const target=prerequisite??study,subject=learnedKnowledge.get(target);
   const remaining=subject.rp-(research?.progress?.[target]?.rp??0);
   const crew=Math.min(3,workforce.unassigned);
   const estimate=crew>0?' About '+days(Math.ceil(remaining/projectedResearchForCrew(nation,crew,town)))+' with '+crew+' free workers.':' Reassign labour to start.';
   const requirement=studyNeeded?' Recognition needs '+tech.name+'. '+(prerequisite?'First study '+subject.name+'. ':'')+fmt(remaining)+' RP remaining.'+estimate:'';
   const evidence=national.paths.find(path=>path.id===key)?.checks[1]?.met;
   directions.push({title:name,detail:(evidence?'National development evidence met.':detail)+requirement,
    action:evidence?{type:'government-development',label:'Check recognition'}:action,
    study:studyNeeded?{type:'research',id:target,label:'Review '+subject.name}:null});
  }
 }
 const guide=[
  {done:food.everDelivered,title:'Find a reliable food source',
   detail:firstFoodSite?(!foodSites.length?'Open '+firstFoodSite.name+' and choose an edible harvest target.':
    !(state.assignments[firstFoodSite.id]?.workers>0)?'Assign a crew to '+firstFoodSite.name+' so it can harvest and deliver food.':
    'Compare the first arrival with the pantry. A nearby gathering ground can bring in food while a hunt gets underway.'):
    'Hunt or gather to start. This step completes when edible goods actually reach town.',
   action:firstFoodSite?{type:'site',id:firstFoodSite.id,label:'Inspect food worksite'}:{type:'survey-food',label:'Survey nearby food grounds'},
   alternate:firstFoodSite?{type:'survey-food',label:'Survey nearby food grounds'}:{type:'build-worksites',label:'Open construction'}},
  {done:buffered,title:'Build a dependable food supply',
   detail:guideAdvice?.detail??'Aim for at least seven days of edible reserves, with ongoing deliveries that cover meals. Field stock and unprocessed crops do not count.',
   action:guideAdvice?.action?.type==='build-worksites'?{type:'survey-food',label:'Survey nearby food grounds'}:guideAdvice?.action??{type:'inventory',label:'Open food stores'},
   alternate:guideAdvice?.action?.type==='build-worksites'?guideAdvice.action:!buffered?{type:'survey-food',label:'Survey nearby food grounds'}:null},
  {done:learned.length>0,title:'Complete your first research',
   detail:'Fishing opens a new food source. Cultivation is a separate branch for a slower, more predictable harvest. Both are optional.',
   action:researchAction}
 ];
 const shelter=housingReport(state,town,world.radius);
 return {food,workforce,headroom:growthHeadroom({shelter,workforce,food,provisioning}),population:populationOutlook(state,town),growing:growing[0]??null,ready:ready??null,waitingSeason:waitingSeason??null,stored,nextDelivery,blocked:blocked.length,
  issues:issues.sort((a,b)=>a.rank-b.rank||a.key.localeCompare(b.key)),guide,cultivationNext,provisioning,directions,achievements};
}

function metric(label,value){
 const row=element('div',undefined,'settlement-outlook-metric');
 row.append(element('dt',label),element('dd',value));return row;
}

// Overview is national; this card deliberately reports only the capital pantry.
export function capitalOutlookSummary(open,showOutlook){
 const root=element('section',undefined,'settlement-outlook');
 const card=element('div',undefined,'settlement-outlook-heading');
 const runway=element('p',undefined,'settlement-outlook-runway');
 const alert=element('div',undefined,'settlement-outlook-issue');
 const headline=element('strong'),actionRow=element('div');
 let issue,town;
 const act=button('',()=>open(issue.action,town),'entity-action');
 actionRow.append(act);
 alert.append(headline,actionRow);
 alert.hidden=true;
 card.append(element('h3','Capital food reserves'),runway,
  element('p','At current demand, without new deliveries.','muted'),
  alert,button('Open capital outlook',showOutlook,'entity-action'));
 root.append(card);
 const update=({food,issues},settlement)=>{
  town=settlement;
  runway.textContent=food.days===null?'No residents':days(food.days)+' of food on hand';
  issue=issues.find(row=>row.key==='shortfall')??issues.find(row=>row.rank<=2);
  alert.hidden=!issue;
  if(issue){
   headline.textContent=issue.title;
   act.textContent=issue.action.label;
  }
 };
 return {root,update};
}

export function settlementOutlookPanel(open){
 const root=element('section',undefined,'settlement-outlook');
 const alternate=element('div');
 const heading=element('header',undefined,'settlement-outlook-heading');
 const title=element('h3','Settlement outlook'),runway=element('p',undefined,'settlement-outlook-runway');
 const trend=element('p',undefined,'muted'),flow=element('p',undefined,'muted');
 heading.append(title,runway,trend,flow);
 const detail=element('dl',undefined,'settlement-outlook-metrics');
 const priority=element('div',undefined,'settlement-outlook-priorities');
 const primaryIssue=element('div'),otherIssues=element('details'),otherTitle=element('summary'),otherRows=element('div');
 otherIssues.append(otherTitle,otherRows);
 priority.append(element('h4','What needs attention'),primaryIssue,otherIssues);
 const issueNodes=new Map();
 function paintPriorities(issues){
  const focus=document.activeElement,wasInside=priority.contains(focus);
  const rows=issues.map(issue=>{
   let row=issueNodes.get(issue.key);
   if(!row){
    const root=element('article',undefined,'settlement-outlook-issue');
    root.dataset.issue=issue.key;
    row={root,title:element('strong'),detail:element('p'),link:button('',null,'entity-action')};
    root.append(row.title,row.detail,row.link);
    issueNodes.set(issue.key,row);
   }
   row.title.textContent=issue.title;
   row.detail.textContent=issue.detail;
   row.link.textContent=issue.action.label;
   row.link.onclick=()=>open(issue.action,town);
   return row.root;
  });
  const first=rows.shift();
  if(first&&primaryIssue.firstChild!==first)primaryIssue.replaceChildren(first);
  else if(!first)primaryIssue.replaceChildren(element('p','Nothing needs immediate attention.','muted'));
  const expected=new Set(rows);
  for(const node of [...otherRows.children])if(!expected.has(node))node.remove();
  rows.forEach((node,index)=>{
   if(otherRows.children[index]!==node)otherRows.insertBefore(node,otherRows.children[index]??null);
  });
  for(const [key,{root}] of issueNodes)if(root!==first&&!expected.has(root))issueNodes.delete(key);
  otherTitle.textContent='More advisories ('+rows.length+')';
  otherIssues.hidden=!rows.length;
  if(wasInside&&!focus.closest('[hidden],details:not([open])')&&focus.isConnected){
   if(document.activeElement!==focus)focus.focus({preventScroll:true});
  }else if(wasInside&&document.activeElement!==focus){
   (otherIssues.hidden?primaryIssue.querySelector('button'):otherTitle)?.focus({preventScroll:true});
  }
 }
 const population=element('aside',undefined,'settlement-outlook-population');
 const guide=element('details',undefined,'settlement-outlook-guide');
 const guideTitle=element('summary','First Settlement guide');guide.append(guideTitle);
 const guideBody=element('div');guide.append(guideBody);
 const manage=button('Hide First Settlement guide',()=>persist(!dismissed),'entity-action');
 const actionLink=action=>button(action.label,()=>open(action,town),'entity-action');
 const foodPlan=provisioningCard(action=>open(action,town));
 const headroom=growthHeadroomCard(action=>open(action,town));
 root.append(heading,priority,headroom.root,detail,foodPlan.root,population,guide,alternate);
 alternate.append(manage);
 let current,lastKey,lastIssues,lastGuide,lastPopulation,town,dismissed=false;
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
   otherIssues.open=false;
   lastKey=lastIssues=lastGuide=lastPopulation=null;
  }
  const stable={...report,growing:report.growing?{remaining:report.growing.remaining,site:{name:report.growing.site.name}}:null,
   ready:report.ready?.site.name??null,waitingSeason:report.waitingSeason?.remaining??null,food:{...report.food,meal:{shortfall:report.food.meal?.shortfall}}};
  const key=JSON.stringify(stable);
  if(lastKey===key)return;
  lastKey=key;
  const {food,workforce,growing,ready,waitingSeason,stored,nextDelivery,blocked,issues,guide:steps,cultivationNext}=report;
  foodPlan.update(report.provisioning);
  headroom.update(report.headroom,{provisioning:report.provisioning,change:report.population});
  runway.textContent=food.days===null?'No residents':days(food.days)+' of food on hand';
  trend.textContent=food.net===null?'No new deliveries assumed. A stock trend appears after four daily readings.':
   'Observed over '+days(food.intervals)+': '+(Math.abs(food.net)<.05?'stock steady':
    (food.net<0?'falling ':'rising ')+fmt(Math.abs(food.net))+' rations/day')+'. Not a forecast.';
  flow.textContent=foodFlowText(food.flow);
  detail.replaceChildren(metric('Edible food in storage',fmt(food.rations)+' rations'),
   metric('Daily food demand',fmt(food.demand)+' rations'),metric('Unassigned workers',fmt(workforce.unassigned)),
   ...(ready?[metric('Standing crop','Ready to harvest · not yet food')]:
    waitingSeason?[metric('Standing crop','Harvest window opens in '+days(waitingSeason.remaining)+' · not yet food')]:
    growing?[metric('Next crop matures',days(growing.remaining)+' · not yet food')]:[]),
   ...stored.map(({id,stock,held})=>metric(goodName(id),formatQuantity(id,stock)+(held?' · '+formatQuantity(id,held)+' held for seed':' · not yet food'))),
   metric('Next expected delivery',nextDelivery?rationCount(nextDelivery.rations)+' in ~'+foodDays(nextDelivery.days):
    blocked?'Food waiting to unload':'None underway'));
  const issueKey=JSON.stringify(issues);
  if(lastIssues!==issueKey){
   lastIssues=issueKey;
   paintPriorities(issues);
  }
  const change=report.population??{};
  const populationKey=JSON.stringify(change);
  if(lastPopulation!==populationKey){
   lastPopulation=populationKey;
   const notes=[
    change.monthly?'Latest month: '+change.monthly+'.':null,
    change.context,change.cuts,
    change.overcommitted?fmt(change.overcommitted)+' workers are still committed to returning supply crews.':null
   ].filter(Boolean);
   population.hidden=!notes.length;
   population.replaceChildren();
   if(notes.length)population.append(element('h4','Population and workforce'),
    ...notes.map(note=>element('p',note,'muted')),actionLink({type:'population',label:'Open population'}));
  }
  const guideState=JSON.stringify([steps,cultivationNext,report.achievements,report.directions,workforce.unassigned]);
  if(lastGuide===guideState)return;
  lastGuide=guideState;
  const completed=steps.filter(step=>step.done).length;
  guideTitle.textContent='First Settlement guide · '+completed+'/'+steps.length;
  const firstIncomplete=steps.findIndex(step=>!step.done);
  const next=firstIncomplete===0||firstIncomplete===1?steps[firstIncomplete]:cultivationNext??steps[firstIncomplete];
  const focused=guideBody.contains(document.activeElement)?document.activeElement.textContent:null;
  const expanded=new Set([...guideBody.querySelectorAll('details[open] summary')].map(node=>node.textContent));
  guideBody.replaceChildren();
  if(next)guideBody.append(element('strong',next.title),element('p',next.detail),actionLink(next.action));
  else guideBody.append(element('p','Keep an eye on your reserves as the settlement grows.'),actionLink({type:'research',label:'Open Research'}));
  if(next?.alternate)guideBody.append(actionLink(next.alternate));
  const checklist=element('ol');
  steps.forEach(step=>checklist.append(element('li',step.title+(step.done?' · Done':''))));
  guideBody.append(checklist);
  if(report.achievements.length)guideBody.append(element('p','✓ '+report.achievements.join(' · '),'patch-present'));
  if(report.directions.length){
   guideBody.append(element('h3','First generation · '+workforce.unassigned+' free workers'),
    element('p','Researchers and builders draw from the same workforce as food crews. Choose any direction.'));
   for(const choice of report.directions){
    const card=element('details');
    card.open=expanded.has(choice.title);
    card.append(element('summary',choice.title),element('p',choice.detail),actionLink(choice.action));
    if(choice.study)card.append(actionLink(choice.study));
    guideBody.append(card);
   }
   guideBody.append(actionLink({type:'government-development',label:'Review development evidence'}));
  }
  if(focused)([...guideBody.querySelectorAll('summary,button')].find(node=>node.textContent===focused)??guideTitle).focus({preventScroll:true});
 }
 return {root,update};
}
