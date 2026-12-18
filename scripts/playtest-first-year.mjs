// Three fixed first-year portfolios intended to test onboarding, not to
// certify the viability of a random map or rebalance the food simulation.
import {pathToFileURL} from 'node:url';
import {landRecord,found,plot,year} from './benchmark-food-labour.mjs';
import {command,advanceCampaign} from '../src/simulation/engine.js';
import {workforceSummary} from '../src/simulation/economy.js';
import {settlementFood} from '../src/simulation/food.js';
import {foodCrisisMonitor} from '../src/simulation/food-security.js';
import {worksiteDeliveryPlan,worksiteFoodForecast} from '../src/simulation/extraction.js';
import {registry} from '../src/resources/registry.js';

const at=(day,workers,id,definition,radius,distance,bearing)=>({day,workers,...plot(id,definition,radius,distance,bearing)});
const gather=(day,workers,id,distance,bearing)=>at(day,workers,id,'food-gathering',790,distance,bearing);
const hunt=(day,workers,id,distance,bearing)=>at(day,workers,id,'hunting',1500,distance,bearing);
export const plans=[
 {name:'generous',cell:241,research:'fishing',sites:[
  gather(0,8,'apples',1300,0),hunt(2,8,'bison',2200,Math.PI),gather(4,8,'apples',2200,Math.PI/2)
 ]},
 {name:'ordinary',cell:130,research:'fishing',sites:[
  gather(0,8,'apples',1550,0),hunt(2,8,'deer',2200,Math.PI),
  gather(4,6,'blueberries',2100,Math.PI*1.5),gather(6,8,'apples',1900,Math.PI/2)
 ]},
 {name:'lean',cell:67,research:'fishing',sites:[
  gather(0,8,'blueberries',1700,0),hunt(2,8,'rabbits',4700,Math.PI),
  gather(4,6,'blueberries',3850,Math.PI*1.5),hunt(6,8,'deer',4200,Math.PI/2)
 ]}
];
const round=(n,d=1)=>n==null?null:Number(n.toFixed(d));
const rations=goods=>Object.entries(goods??{}).reduce((total,[id,quantity])=>
 total+quantity*(registry.definitions.get(id)?.components.food?.hunger??0),0);

export function play(plan,{workers=4,sequence=[plan.research]}={}){
 let state=found(landRecord,plan.cell),firstMiss=null,firstFood=null,firstAlert=null,hungryDays=0;
 const {world}=landRecord,townId=state.settlements[0].id;
 const town=()=>state.settlements.find(row=>row.id===townId);
 const initial=workforceSummary(state,town());
 const initialPantry=settlementFood(state,town(),world.radius).days;
 const startsLocked=!state.nations[0].knowledge.includes('fishing')&&!state.nations[0].knowledge.includes('cultivation');
 const sites=[],crisis=foodCrisisMonitor(),checkpoints=[],discoveries={};
 let researchStart,researchDone,seenEvents=0,delivery=0,demand=0,lateDelivery=0,lateDemand=0;
 const act=input=>{state=command(state,input,world);};
 for(let day=0;day<=year;day++){
  for(const order of plan.sites.filter(order=>order.day===day)){
   act({type:'place-entity',definitionId:order.definitionId,position:order.position(town()),
    resourceTargets:[order.id],region:{type:'circle',radiusM:order.radiusM}});
   const site=state.facilities.at(-1);
   const route=worksiteDeliveryPlan(state,world,site,town());
   if(!route.hours)throw Error(plan.name+': no delivery route for '+order.id+' on day '+day);
   act({type:'assign-workers',holderId:site.id,workers:order.workers});
   const forecast=worksiteFoodForecast(state,world,site,order.workers,{compareStaffing:false});
   sites.push({id:site.id,resource:order.id,workers:order.workers,placedDay:day,
    tripHours:round(route.hours,2),firstHarvest:null,firstDelivery:null,harvestRations:0,deliveredRations:0,
    forecastFirstDelivery:forecast?.firstDeliveryDays==null?null:day+forecast.firstDeliveryDays,
    forecastSettledRate:round(forecast?.settled)});
  }
  if(day>0){
   const meal=state.meals[townId],actual=rations(meal.delivered);
   delivery+=actual;demand+=meal.demand;
   if(day>year-90){lateDelivery+=actual;lateDemand+=meal.demand;}
   if(actual>0)firstFood??=day;
   if(meal.shortfall>0){firstMiss??=day;hungryDays++;}
   const warning=crisis(state)[0];
   if(warning)firstAlert??=day;
   for(const site of sites){
    const activity=state.worksiteActivity[site.id];
    if(activity?.day!==day)continue;
    const harvested=rations(activity.output),delivered=rations(activity.delivered);
    if(harvested>0)site.firstHarvest??=day;
    if(delivered>0)site.firstDelivery??=day;
    site.harvestRations+=harvested;site.deliveredRations+=delivered;
   }
  }
  if(day===7){
   const workforce=workforceSummary(state,town());
   researchStart={day,unassigned:workforce.unassigned,pantryDays:round(settlementFood(state,town(),world.radius).days)};
  }
  const knowledge=state.nations[0].knowledge;
  if(!researchDone&&knowledge.includes(plan.research))researchDone=day;
  for(const event of state.events.slice(seenEvents)){
   if(event.day===day&&event.nationId===state.playerId&&['research-complete','discovery'].includes(event.type))
    discoveries[event.technology]={day,method:event.type==='discovery'?'XP':'RP'};
  }
  seenEvents=state.events.length;
  if(day>=7&&day<year&&workers&&!state.research[state.playerId]?.project){
   const id=sequence.find(id=>!knowledge.includes(id));
   const crew=Math.min(workers,workforceSummary(state,town()).unassigned);
   if(id&&crew)act({type:'start-research',id,workers:crew});
  }
  if([0,30,90,180,270,year].includes(day))checkpoints.push({
   day,pantryDays:round(settlementFood(state,town(),world.radius).days),...workforceSummary(state,town())
  });
  if(day<year)state=advanceCampaign(state,1,world);
 }
 const final=workforceSummary(state,town());
 return {case:plan.name,cell:plan.cell,days:year,startsLocked,initialPopulation:initial.population,initialWorkers:initial.eligible,
  initialPantry,foodWorkers:sum(sites.map(site=>site.workers)),siteCount:sites.length,
  settledRationsPerDay:round(sum(sites.map(site=>site.forecastSettledRate??0))),
  research:plan.research,researchStart,researchDone,discoveries,firstFood,firstAlert,firstMiss,hungryDays,
  deliveredRationsPerDay:round(delivery/year),demandPerDay:round(demand/year),
  lateDeliveredRationsPerDay:round(lateDelivery/90),lateDemandPerDay:round(lateDemand/90),
  finalPopulation:final.population,finalPantry:round(settlementFood(state,town(),world.radius).days),
  finalFreeWorkers:final.unassigned,checkpoints,sites:sites.map(site=>{
   const {id,...result}=site;
   const targets=state.worksiteActivity[id]?.calculation?.targets;
   return {...result,harvestRations:round(site.harvestRations),deliveredRations:round(site.deliveredRations),
    groundRemainingPercent:targets?.[site.resource]?.reserveShare===undefined?null:round(targets[site.resource].reserveShare*100)};
  })};
}
const sum=values=>values.reduce((total,n)=>total+n,0);
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2);
 const verify=args.includes('--verify');
 const casesArg=args.indexOf('--case');
 const only=casesArg>=0?args[casesArg+1]:null;
 if(casesArg>=0&&!plans.some(plan=>plan.name===only))throw Error('Choose --case generous, ordinary, or lean.');
 const results=plans.filter(plan=>!only||plan.name===only).map(plan=>play(plan));
 if(verify){
  const stable=results.filter(row=>row.case!=='lean');
  if(only||results.some(row=>!row.startsLocked||row.researchDone===null||row.researchStart.unassigned===0||
    row.firstFood===null||row.sites.some(site=>site.firstDelivery===null))||
    stable.some(row=>row.hungryDays>0)||results.some(row=>row.case==='lean'&&
     !(row.firstAlert!==null&&row.firstMiss!==null&&row.firstAlert<row.firstMiss)))
   throw Error('First-year fixture did not demonstrate the expected survival, warning and research outcomes.');
 }
 if(args.includes('--json'))console.log(JSON.stringify(results,null,2));
 else{
  console.table(results.map(row=>({
   case:row.case,days:row.days,sites:row.siteCount,foodWorkers:row.foodWorkers,availableAtResearch:row.researchStart.unassigned,
   researchDone:row.researchDone,firstFood:row.firstFood,firstAlert:row.firstAlert,firstMiss:row.firstMiss,
   hungryDays:row.hungryDays,finalPopulation:row.finalPopulation,finalPantryDays:row.finalPantry,
   settledForecast:row.settledRationsPerDay,last90Food:row.lateDeliveredRationsPerDay,last90Need:row.lateDemandPerDay
  })));
 }
}
