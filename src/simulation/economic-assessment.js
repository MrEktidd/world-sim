import {domesticRules} from '../definitions/domestic.js';
import {domesticNeeds} from './domestic.js';
import {farmWindow} from './farm-calendar.js';
import {immigrationRules} from '../definitions/immigration.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {hauling} from '../definitions/extraction.js';
import {planningDays,specializations,specializationBySite} from '../definitions/national-economy.js';
import {crops} from '../definitions/cultivation.js';
import {recipeMaterials,processingRecipes,recipeInputGoods} from '../definitions/production.js';
import {economicIndex,inventoryTotals,localInventories,workforceSummary,workplace} from './economy.js';
import {economicDays} from './economic-history.js';
import {foodReserveDays,orderReserves} from './economic-policy.js';
import {incomingFood,routeArrival} from './food-security.js';
import {projectPantry} from './food-forecast.js';
import {worksiteTransitProgress} from './extraction.js';
import {foodOutlook,foodRations} from './food-outlook.js';
import {inventoryId,inventoryUsage} from './inventory.js';
import {constructionDemand,workshopOutlook} from './production.js';
import {quantityFromTicks} from './quantity.js';
import {seedReserveTargets} from './seed-reserves.js';
import {routeCrews} from './transport.js';

const commerceEvidence=new WeakMap();
function foreignCommerceEvidence(state){
 if(!commerceEvidence.has(state)){
  const table=new Map();
  const record=id=>{if(!table.has(id))table.set(id,{workers:0,active:0});return table.get(id);};
  for(const m of state.council?.missions??[])if(m.action==='trade'&&m.originId&&!m.returning){record(m.originId).workers+=m.crew;}
  for(const r of [...(state.council?.tradeHistory??[]),...(state.council?.foreignHistory??[])])if(r.day>state.day-planningDays){record(r.from).active++;record(r.to).active++;}
  commerceEvidence.set(state,table);
 }
 return commerceEvidence.get(state);
}
const latest=new WeakMap(),householdGoods=new Set(domesticRules.map(rule=>rule.good));
const workshopInputs=new Set([...processingRecipes.values()].flatMap(recipeInputGoods));
const stockFields=['stored','reserved','available','field','fieldCommitted','construction','constructionMissing','constructionCommitted',
 'seed','domestic','orderReserve','objective','routeReserve','inbound','blocked','outbound','recall','batchInputs','outputCapacity','processingPerDay','processingNext','seedPerDay'];
const historyFields=['production','consumption','imported','exported','loss'];
const amount=(id,ticks)=>quantityFromTicks(id,ticks??0);
const sum=(rows,key)=>rows.reduce((total,row)=>total+row[key],0);
const group=(map,key,value)=>(map.get(key)??map.set(key,[]).get(key)).push(value);

function timeline(stock,use,cargo,days){
 let balance=stock,firstShortage=null,elapsed=0;
 const arrivals=new Map();
 for(const load of cargo){
  if(load.days===null||load.days>days)continue;
  const day=Math.max(1,load.days);
  arrivals.set(day,(arrivals.get(day)??0)+load.amount);
 }
 const consume=through=>{
  const untilShortage=use>0?Math.floor((balance+1e-8)/use)+1:Infinity;
  if(firstShortage===null&&elapsed+untilShortage<=through)firstShortage=elapsed+untilShortage;
  balance-=(through-elapsed)*use;
  elapsed=through;
 };
 for(const [day,amount] of [...arrivals].sort(([a],[b])=>a-b)){
  consume(day-1);
  balance+=amount;
 }
 consume(days);
 return {firstShortage,balance};
}

function classify(town,scores,workers){
 const total=sum([...scores.values()],'workers');
 const ranked=[...scores].map(([id,row])=>[id,row.workers/Math.max(1,total,workers.assigned)*.72+
  Math.min(3,row.active)*.12+Math.min(3,row.infrastructure)*.05]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const [first,second]=ranked,designated=town.economicPlan?.specialization??'generalist';
 const dominant=first&&scores.get(first[0]);
 const established=dominant&&(dominant.active>0||dominant.infrastructure>=2||dominant.infrastructure&&dominant.workers>=2);
 const actual=established&&first[1]>=.36&&first[1]-(second?.[1]??0)>=.14?first[0]:
  !ranked.length&&!town.capital&&workers.population>0?'frontier':'generalist';
 return {designated,actual,evidence:scores,definition:specializations.get(actual)};
}

function assessTown(state,world,town,history,index){
 const workforce=workforceSummary(state,town),network=localInventories(state,town.id,world.radius);
 const goods=new Map(),scores=new Map(),jobs=[],cropsUnderway=[];
 const foodCargo=incomingFood(state,town,{includeLots:true}).filter(load=>load.days!==null);
 const good=id=>{
  if(!goods.has(id))goods.set(id,{id,...Object.fromEntries(stockFields.map(key=>[key,0])),
   history:Object.fromEntries(historyFields.map(key=>[key,0])),loads:[]});
  return goods.get(id);
 };
 const score=(id,workers,active,infrastructure)=>{
  if(!id)return;
  const tally=scores.get(id)??{workers:0,active:0,infrastructure:0};
  tally.workers+=workers;tally.active+=Number(active);tally.infrastructure+=Number(infrastructure);
  scores.set(id,tally);
 };
 for(const [id,row] of Object.entries(inventoryTotals(network)))Object.assign(good(id),row);
 for(const [id,value] of Object.entries(town.economicPlan?.goods??{}))good(id).objective=value;
 for(const {good:id,required,equipped} of domesticNeeds(state,town))
  if(required>equipped)good(id).domestic+=required-equipped;
 for(const [id,amount] of orderReserves(state,town.id))good(id).orderReserve=amount;
 for(const [id,ticks] of seedReserveTargets(state).get(town.id)??[])good(id).seed=amount(id,ticks);
 const observedDays=Math.min(planningDays,state.day-town.establishedDay);
 for(const {id,category,amount:value} of history??[]){
  if(historyFields.includes(category))good(id).history[category]+=value;
 }
 for(const item of constructionDemand(state,town,network,world.radius)){
  const row=good(item.id);
  row.construction+=item.required;
  row.constructionMissing+=item.missing;
  row.constructionCommitted+=item.committed;
  if(item.missing)jobs.push({kind:'materials',site:item.site,id:item.id,amount:item.missing,alternates:item.alternates});
 }
 let vacantJobs=0;
 for(const site of index.jobs.get(town.id)??[]){
  const workers=state.assignments[site.id]?.workers??0,capacity=workplace(site);
  if(capacity&&!geographicDefinitions.get(site.definitionId)?.planningOnly){
   const shortage=Math.max(0,capacity.required-workers);
   vacantJobs+=shortage;
   if(shortage)jobs.push({kind:'staff',site,shortage});
  }
  if(site.lifecycle!=='established')continue;
  const activity=state.worksiteActivity[site.id];
  const farm=crops.get(site.farming?.cropId),cycle=state.farmCycles[site.id];
  if(cycle&&farm)cropsUnderway.push({site,crop:farm,remaining:cycle.remaining,
   maturity:cycle.maturesDay===null?null:farmWindow(farm,site.position,Math.max(cycle.maturesDay,state.day),'harvest').next-state.day});
  const active=Boolean(activity?.day>=state.day-planningDays&&Object.keys(activity.output??{}).length||
   site.lastBatchDay>=state.day-planningDays||cycle&&workers>0);
  const specialization=specializationBySite.get(site.definitionId);
  if(specialization){
   score(specialization,workers,active,true);
  }
  if(site.region){
   const field=state.inventories[inventoryId(site.id)];
   for(const [id,stored] of Object.entries(field?.goods??{}))good(id).field+=stored;
   const cargo=worksiteTransitProgress(state,site);
   if(cargo&&!cargo.blocked){
    good(cargo.good).fieldCommitted+=cargo.quantity;

   }
  }
  const plot=site.farming?.potential;
  if(farm&&workers&&(plot||cycle)){
   const yieldAmount=plot?.yield??cycle.expected;
   const duration=farm.days+Math.ceil((plot?.plantHours??cycle.plantHours)/(hauling.hoursPerWorker*workers))+
    Math.ceil((plot?.harvestHours??cycle.harvestHours)/(hauling.hoursPerWorker*workers))+1;
   good(farm.harvestGood).outputCapacity+=yieldAmount/duration;
   if(farm.seedGood!==farm.harvestGood)good(farm.seedGood).outputCapacity+=yieldAmount*farm.seedFraction/duration;
   if(site.farming.repeat)good(farm.seedGood).seedPerDay+=site.farming.seed/duration;
  }
 }
 for(const {recipe,paid,output,inputs} of workshopOutlook(state,town,network,world.radius,planningDays)){
  for(const {id,amount,next} of inputs){
   good(id).processingPerDay+=amount;
   good(id).processingNext+=next;
  }
  if(paid)for(const req of recipeMaterials(recipe))
   if(req.goods.length===1&&!req.alternative)good(req.goods[0]).batchInputs+=req.amount*paid;
  if(output)for(const [id,value] of Object.entries(recipe.outputs))good(id).outputCapacity+=value*output;
 }
 const activity=foreignCommerceEvidence(state).get(town.id);
 if(activity){for(let i=0;i<Math.min(3,activity.active);i++)score('commerce',0,true,false);if(activity.workers)score('commerce',activity.workers,false,false);}
 const routes=routeCrews(state),blocked=[];
 for(const route of routes.byOrigin.get(town.id)??[]){
  const row=good(route.resourceId);
  if(!route.paused)row.routeReserve=Math.max(row.routeReserve,route.originReserve??0);
  score('commerce',route.workers,route.lastDelivery?.day>=state.day-planningDays,false);
  if(route.trip?.cargo>0){
   if(['outbound','blocked'].includes(route.trip.phase)){
    row.outbound+=route.trip.cargo;
    if(route.trip.phase==='blocked')blocked.push(route);
   }else row.recall+=route.trip.cargo;
  }
 }
 for(const route of routes.byDestination.get(town.id)??[]){
  const row=good(route.resourceId);
  if(route.trip?.phase==='blocked')row.blocked+=route.trip.cargo;
  if(route.trip?.phase==='outbound'){
   const {days,amount}=routeArrival(state,route);
   row.inbound+=amount;
   row.inboundAtRisk=(row.inboundAtRisk??0)+route.trip.cargo-amount;
   if(amount>0)row.loads.push({route,days,amount});
  }
 }
 const pantry=foodOutlook(state,town,world.radius),foodDays=foodReserveDays(town);
 const target=pantry.demand*foodDays;
 let foodCapacity=0;
 for(const row of goods.values()){
  const {id}=row;
  for(const key of historyFields)row.history[key]=observedDays?row.history[key]/observedDays:null;
  foodCapacity+=foodRations(id,row.outputCapacity)-foodRations(id,row.processingPerDay+row.seedPerDay);
  row.desired=Math.max(row.orderReserve,row.objective+row.domestic,row.routeReserve,row.seed+row.constructionCommitted);
  row.exportable=Math.max(0,row.available-row.desired);
  if(foodRations(id,1)){
   const foodSurplus=Math.max(0,pantry.rations-Math.max(target,pantry.demand));
   row.exportable=Math.min(row.exportable,foodSurplus/foodRations(id,1));
  }
  // Past construction, paid batches and household issues are not recurring
  // workshop demand. For edible ingredients retain the actual latest meal;
  // other goods without workshop use retain their observed consumption.
  const otherUse=householdGoods.has(id)?0:workshopInputs.has(id)?
   (state.meals[town.id]?.eaten[id]??0):row.history.consumption??0;
  row.projectedUse=workshopInputs.has(id)?row.processingPerDay+row.seedPerDay+otherUse:
   Math.max(row.processingPerDay+row.seedPerDay,otherUse);
  row.forecast=timeline(Math.max(0,row.available-row.constructionCommitted),row.projectedUse,row.loads,planningDays);
  const expectedUse=row.projectedUse*planningDays;
  const availableByHorizon=row.available+sum(row.loads.filter(load=>load.days<=planningDays),'amount');
  const needed=expectedUse+row.constructionMissing+row.constructionCommitted+Math.max(row.objective+row.domestic,row.orderReserve,row.seed);
  const earlyGap=row.forecast.firstShortage===null?0:row.projectedUse;
  row.shortage=Math.max(0,earlyGap,needed-availableByHorizon);
 }
 const foodForecast=state.ageOfExchange?
  projectPantry(state,town,world.radius,planningDays,foodCargo,pantry.demand):
  timeline(pantry.rations,pantry.demand,foodCargo.map(load=>({...load,amount:load.rations})),planningDays);
 const latestFood=state.foodOutlook[town.id]?.samples??[];
 const from=latestFood[0],to=latestFood.at(-1);
 const foodTrend=from&&to&&to.day-from.day>=4?pantry.net:null;
 const food={...pantry,targetDays:foodDays,target,forecast:foodForecast,trend:foodTrend,
  capacity:Math.max(0,foodCapacity),incoming:sum(foodCargo,'rations'),
  shortage:Math.max(0,target-pantry.rations-sum(foodCargo,'rations')),
  immigrationRoom:Math.max(0,Math.floor(pantry.rations/immigrationRules.minimumFoodDays)-workforce.population)};
 const usages=network.map(inventory=>({inventory,...inventoryUsage(inventory)}));
 return {town,goods,observedDays,food,network,usages,workforce,vacantJobs,jobs,blocked,cropsUnderway,
  housing:{available:Math.max(0,town.housing-workforce.population),unhoused:Math.max(0,workforce.population-town.housing)},
  specialization:classify(town,scores,workforce)};
}

export function assessNation(state,world,ownerId=state.playerId){
 let cache=latest.get(state);
 if(!cache||cache.radius!==world.radius){
  cache={radius:world.radius,reports:new Map()};
  latest.set(state,cache);
 }
 if(cache.reports.has(ownerId))return cache.reports.get(ownerId);
 const index=economicIndex(state),history=new Map(),towns=[];
 for(const row of economicDays(state.economicHistory,ownerId,Math.max(1,state.day-planningDays+1),state.day))
  group(history,row.town,row);
 for(const town of index.settlementsByOwner.get(ownerId)??[])towns.push(assessTown(state,world,town,history.get(town.id),index));
 const resources=new Map();
 for(const town of towns)for(const [id,row] of town.goods)group(resources,id,{town,row});
 const report={ownerId,towns,resources,day:state.day,byId:new Map(towns.map(t=>[t.town.id,t]))};
 cache.reports.set(ownerId,report);
 return report;
}
