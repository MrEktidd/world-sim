import {populationRules as rules} from '../definitions/population.js';
import {MAX_AGE,cohortTotal,eligibleWorkers} from './demographics.js';
import {daysPerMonth,isMonthBoundary,monthsPerYear} from './clock.js';

const {historyMonths,food,housing}=rules;
const maxMonth=(MAX_AGE+1)*monthsPerYear-1;
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const count=value=>Number.isSafeInteger(value)&&value>=0;
const share=value=>Number.isFinite(value)&&value>=0&&value<=1;
const unit=value=>Math.min(1,Math.max(0,value));
const add=(table,key,value)=>{if(value)table[key]=(table[key]??0)+value;};
const year=month=>Math.floor(Number(month)/monthsPerYear);
const projectAges=ages=>{
 const cohorts={};
 for(const [month,people] of Object.entries(ages))add(cohorts,year(month),people);
 return cohorts;
};
const sameCohorts=(a,b)=>a===b||Object.keys(a).length===Object.keys(b).length&&
 Object.entries(a).every(([age,people])=>b[age]===people);

function hashTown(seed,id){
 let hash=seed>>>0;
 for(let i=0;i<id.length;i++)hash=Math.imul(hash^id.charCodeAt(i),16777619);
 return hash>>>0;
}
function random01(seed,day,bucket,stream){
 let x=(seed^Math.imul(day|0,0x9e3779b1)^Math.imul(bucket+1,0x85ebca6b)^Math.imul(stream+1,0xc2b2ae35))>>>0;
 x=Math.imul(x^(x>>>16),0x21f0aaad);
 x=Math.imul(x^(x>>>15),0x735a2d97);
 return ((x^(x>>>15))>>>0)/4294967296;
}
function rounded(expected,seed,day,bucket,stream){
 const whole=Math.floor(expected);
 return whole+Number(random01(seed,day,bucket,stream)<expected-whole);
}

// Seed/migrate a whole-year age without rounding people away or making all
// birthdays fall on the same date. Founders keep these offsets later.
function stagger(ages,age,people,seed,day){
 const each=Math.floor(people/monthsPerYear),extra=people%monthsPerYear;
 const start=Math.floor(random01(seed,day,age,0)*monthsPerYear);
 for(let i=0;i<monthsPerYear;i++)
  add(ages,age*monthsPerYear+(start+i)%monthsPerYear,each+Number(i<extra));
}

function newTown(state,town){
 const seed=hashTown(state.seed,town.id),ages={};
 for(const [age,people] of Object.entries(town.cohorts))stagger(ages,Number(age),people,seed,state.day);
 return {ages,nutrition:{pressure:0,demand:0,unmet:0,sampledDay:null,lastShare:0,shortageShare:0},
  history:[],lastStaffing:null};
}

// Largest remainder at month precision while respecting the counts selected
// by the founding command's existing whole-age and workforce rules.
function takeAges(ages,age,wanted,seed,day,receiver){
 if(!wanted)return;
 const first=age*monthsPerYear,parts=[];
 let total=0;
 for(let month=first;month<first+monthsPerYear;month++){
  if(!ages[month])continue;
  total+=ages[month];
  parts.push({month,n:ages[month]});
 }
 for(const row of parts){
  const quota=row.n*(wanted/total);
  row.take=Math.floor(quota);
  row.fraction=quota-row.take;
  row.order=random01(seed,day,row.month,1);
 }
 let extra=wanted-parts.reduce((sum,row)=>sum+row.take,0);
 parts.sort((a,b)=>b.fraction-a.fraction||a.order-b.order||a.month-b.month);
 for(const row of parts){
  const n=row.take+Number(extra-->0);
  if(!n)continue;
  if(n===ages[row.month])delete ages[row.month];else ages[row.month]-=n;
  if(receiver)add(receiver,row.month,n);
 }
}

function adjustAges(entry,cohorts,seed,day){
 const current=projectAges(entry.ages);
 if(sameCohorts(current,cohorts))return entry;
 const ages={...entry.ages};
 for(const [age,people] of Object.entries(current))
  takeAges(ages,Number(age),Math.max(0,people-(cohorts[age]??0)),seed,day);
 for(const [age,people] of Object.entries(cohorts))
  stagger(ages,Number(age),Math.max(0,people-(current[age]??0)),seed,day);
 return {...entry,ages};
}

export function initializePopulationDynamics(state){
 if(state.populationDynamics!==undefined)return state;
 return {...state,populationDynamics:Object.fromEntries(state.settlements.map(town=>[town.id,newTown(state,town)]))};
}

export function synchronizePopulationDynamics(previous,next,{originId,destinationId}={}){
 if(previous.settlements===next.settlements&&next.populationDynamics!==undefined)return next;
 const before=previous.populationDynamics??{},current=next.populationDynamics??before;
 const moved={};
 const origin=originId&&next.settlements.find(town=>town.id===originId);
 const destination=destinationId&&next.settlements.find(town=>town.id===destinationId);
 // Preserve the actual birthday offsets of the dispatched population rather
 // than independently reseeding origin and destination from age summaries.
 if(origin&&destination&&before[originId]){
  const ages={...before[originId].ages},arrived={...before[destinationId]?.ages};
  const prior=projectAges(ages);
  for(const [age,people] of Object.entries(prior))
   takeAges(ages,Number(age),Math.max(0,people-(origin.cohorts[age]??0)),
    hashTown(next.seed,originId),next.day,arrived);
  const target=before[destinationId]??newTown(next,destination);
  moved[originId]={...before[originId],ages};
  moved[destinationId]={...target,ages:arrived,
   nutrition:{...target.nutrition,pressure:Math.max(target.nutrition.pressure,before[originId].nutrition.pressure)}};
 }
 let table=current;
 if(Object.keys(current).length>next.settlements.length){
  const remaining=new Set(next.settlements.map(town=>town.id));
  table=Object.fromEntries(Object.entries(current).filter(([id])=>remaining.has(id)));
 }
 for(const town of next.settlements){
  const existing=Object.hasOwn(table,town.id)?table[town.id]:null;
  const entry=moved[town.id]??existing;
  const changed=entry?adjustAges(entry,town.cohorts,hashTown(next.seed,town.id),next.day):newTown(next,town);
  if(changed===existing)continue;
  if(table===current)table={...table};
  Object.defineProperty(table,town.id,{value:changed,enumerable:true,configurable:true,writable:true});
 }
 // A simultaneous replacement can have equal town counts.
 if(Object.keys(table).length!==next.settlements.length){
  const remaining=new Set(next.settlements.map(town=>town.id));
  table=Object.fromEntries(Object.entries(table).filter(([id])=>remaining.has(id)));
 }
 return table===next.populationDynamics?next:{...next,populationDynamics:table};
}

// Cohort tables are replaced when headcounts change, not on each daily tick.
const housingPopulations=new WeakMap();
function housingDemand(town){
 if(!Number.isSafeInteger(town.housing)||town.housing<0)return {population:0,unhoused:0};
 const cohorts=town.cohorts;
 if(!housingPopulations.has(cohorts))housingPopulations.set(cohorts,cohortTotal(cohorts));
 const population=housingPopulations.get(cohorts);
 return {population,unhoused:Math.max(0,population-town.housing)};
}

function crowdingFertilityLoss(unhousedShare){
 const points=housing.lossCurve;
 if(unhousedShare<=points[0].unhousedShare)return points[0].loss;
 for(let i=1;i<points.length;i++){
  const lower=points[i-1],upper=points[i];
  if(unhousedShare>upper.unhousedShare)continue;
  const t=(unhousedShare-lower.unhousedShare)/(upper.unhousedShare-lower.unhousedShare);
  return lower.loss+(upper.loss-lower.loss)*t;
 }
 return points.at(-1).loss;
}

export function housingPressure(state,town){
 const {population,unhoused}=housingDemand(town);
 const recent=state.populationDynamics?.[town.id]?.crowding;
 const days=unhoused&&recent?.sampledDay===state.day?recent.days:0;
 return {days,thresholdDays:housing.crowdingDays,unhoused,
  fertilityLoss:days>=housing.crowdingDays?crowdingFertilityLoss(unhoused/population):0};
}

function sampleCrowding(entry,town,day){
 if(day===0)return entry;
 const previous=entry.crowding;
 if(!housingDemand(town).unhoused){
  if(!previous)return entry;
  const {crowding,...rest}=entry;
  return rest;
 }
 if(previous?.sampledDay===day)return entry;
 // End-of-day observations happen after building work. Never credit earlier
 // days retroactively when a town moves, loads an older save, or starts short.
 const consecutive=previous?.sampledDay===day-1?previous.days+1:1;
 return {...entry,crowding:{sampledDay:day,days:Math.min(consecutive,housing.crowdingDays)}};
}

export function samplePopulationMeals(state){
 const ready=initializePopulationDynamics(state);
 let next=ready.populationDynamics;
 for(const town of ready.settlements){
  const entry=next[town.id],meal=ready.meals?.[town.id];
  if(!entry)continue;
  let sampled=sampleCrowding(entry,town,ready.day);
  if(meal?.demand&&meal.day===ready.day&&entry.nutrition.sampledDay!==ready.day){
   const prior=entry.nutrition,lastShare=unit(meal.shortfall/meal.demand);
   const tolerance=food.recoveryMealShare;
   const change=lastShare>tolerance?(lastShare-tolerance)/Math.max(Number.EPSILON,1-tolerance):
    -food.recoveryPerDay*(1-lastShare/Math.max(Number.EPSILON,tolerance));
   const pressure=Math.min(food.maximum,Math.max(0,prior.pressure+change));
   const nutrition={...prior,pressure,lastShare,sampledDay:ready.day,
    demand:prior.demand+meal.demand,unmet:prior.unmet+meal.shortfall};
   sampled={...sampled,nutrition};
  }
  if(sampled===entry)continue;
  if(next===ready.populationDynamics)next={...next};
  next[town.id]=sampled;
 }
 return next===ready.populationDynamics?ready:{...ready,populationDynamics:next};
}

const monthlyMortality=Array.from({length:MAX_AGE+1},(_,age)=>
 1-(1-rules.mortality.find(band=>age<=band.through).annual)**(1/monthsPerYear));
const monthlyFertility=Array.from({length:MAX_AGE+1},(_,age)=>
 rules.fertility.find(band=>age<=band.through).annual/monthsPerYear);
const hungerMultiplier=Array.from({length:MAX_AGE+1},(_,age)=>
 food.vulnerability.find(band=>age<=band.through).multiplier);
const workingAge=(age,policy)=>age>=Math.max(policy.minimumAge,policy.schoolLeavingAge)&&age<policy.retirementAge;
const nutritionThresholds=Object.freeze({fertility:food.fertility,severe:food.severe,maximum:food.maximum});

export function advancePopulationMonth(state){
 if(!state.day||!isMonthBoundary(state.day))return state;
 const ready=initializePopulationDynamics(state);
 const table={...ready.populationDynamics};
 let changed=false,advanced=false;
 const settlements=ready.settlements.map(town=>{
  const prior=table[town.id];
  if(!prior||prior.history.at(-1)?.day===ready.day||!Object.keys(prior.ages).length&&!prior.history.length)return town;
  const seed=hashTown(ready.seed,town.id),day=ready.day,policy=ready.laborPolicy;
  const populationBefore=cohortTotal(town.cohorts),workforceBefore=eligibleWorkers(town.cohorts,policy);
  const n=prior.nutrition,shortageShare=n.demand?unit(n.unmet/n.demand):0;
  const foodFactor=1-food.fertilityLoss*unit((n.pressure-food.fertility)/(food.severe-food.fertility));
  const fertilityFactor=foodFactor*(1-housingPressure(ready,town).fertilityLoss);
  const starvation=n.pressure>=food.severe&&shortageShare>=food.severeShare?
   food.severeMonthlyMortality*shortageShare*unit((n.pressure-food.severe)/(food.maximum-food.severe)):0;
  const ages={};
  let naturalDeaths=0,hungerDeaths=0,enteredWorkforce=0,leftWorkforce=0,deathsOfWorkers=0,birthExpectation=0;
  for(const [bucket,people] of Object.entries(prior.ages)){
   const month=Number(bucket),age=year(month);
   const natural=month===maxMonth?people:rounded(people*monthlyMortality[age],seed,day,month,2);
   const remaining=people-natural;
   const hunger=rounded(remaining*unit(starvation*hungerMultiplier[age]),seed,day,month,3);
   const survivors=remaining-hunger;
   naturalDeaths+=natural;hungerDeaths+=hunger;
   birthExpectation+=survivors*monthlyFertility[age];
   const isWorker=workingAge(age,policy),willWork=workingAge(year(month+1),policy);
   if(isWorker)deathsOfWorkers+=natural+hunger;
   if(!isWorker&&willWork)enteredWorkforce+=survivors;
   if(isWorker&&!willWork)leftWorkforce+=survivors;
   add(ages,month+1,survivors);
  }
  const eligibleForBirth=populationBefore-naturalDeaths-hungerDeaths>=rules.minimumBirthPopulation;
  const births=eligibleForBirth?rounded(birthExpectation*fertilityFactor,seed,day,0,4):0;
  add(ages,0,births);
  const projection=projectAges(ages),workforce=eligibleWorkers(projection,policy);
  const population=populationBefore+births-naturalDeaths-hungerDeaths;
  const report={day,populationBefore,population,births,naturalDeaths,hungerDeaths,workforceBefore,workforce,
   workforceDelta:workforce-workforceBefore,enteredWorkforce,leftWorkforce,
   workersGained:enteredWorkforce+(workingAge(0,policy)?births:0),workersLost:leftWorkforce+deathsOfWorkers};
  table[town.id]={...prior,ages,nutrition:{...n,demand:0,unmet:0,shortageShare},
   history:[...prior.history.slice(1-historyMonths),report]};
  advanced=true;
  if(sameCohorts(projection,town.cohorts))return town;
  changed=true;
  return {...town,cohorts:projection};
 });
 return advanced?{...ready,populationDynamics:table,settlements:changed?settlements:ready.settlements}:ready;
}

export function recordPopulationStaffing(state,cuts){
 if(!cuts?.size)return state;
 let table=state.populationDynamics;
 for(const [id,cut] of cuts){
  if(!cut.released&&!cut.lostShipments||!Object.hasOwn(table,id))continue;
  const entry=table[id],prior=entry.lastStaffing?.day===state.day?entry.lastStaffing:null;
  const {released=0,routes=0,workplaces=0,lostShipments=0,details=[]}=cut;
  const report={day:state.day,released:released+(prior?.released??0),routes:routes+(prior?.routes??0),
   workplaces:workplaces+(prior?.workplaces??0),lostShipments:lostShipments+(prior?.lostShipments??0),
   details:[...(prior?.details??[]),...details].slice(0,rules.staffingDetails)};
  if(table===state.populationDynamics)table={...table};
  table[id]={...entry,lastStaffing:report};
 }
 return table===state.populationDynamics?state:{...state,populationDynamics:table};
}

const historyKeys=['populationBefore','population','births','naturalDeaths','hungerDeaths',
 'workforceBefore','workforce','workforceDelta','enteredWorkforce','leftWorkforce','workersGained','workersLost'];
function validReport(row,previous,day){
 return record(row)&&count(row.day)&&row.day>previous&&row.day<=day&&
  historyKeys.every(key=>key==='workforceDelta'?Number.isSafeInteger(row[key]):count(row[key]))&&
  row.population===row.populationBefore+row.births-row.naturalDeaths-row.hungerDeaths&&
  row.workforce<=row.population&&row.workforceBefore<=row.populationBefore&&
  row.workforceDelta===row.workforce-row.workforceBefore&&row.workforceDelta===row.workersGained-row.workersLost&&
  row.enteredWorkforce<=row.workersGained&&row.leftWorkforce<=row.workersLost;
}
function validStaffing(report,day){
 return report===null||record(report)&&count(report.day)&&report.day<=day&&
  ['released','routes','workplaces','lostShipments'].every(key=>count(report[key]))&&Array.isArray(report.details)&&
  report.details.length<=rules.staffingDetails&&report.details.every(row=>record(row)&&
   typeof row.id==='string'&&typeof row.type==='string'&&count(row.workers));
}
function validCrowding(value,day){
 return value===undefined||record(value)&&count(value.sampledDay)&&value.sampledDay<=day&&
  count(value.days)&&value.days>0&&value.days<=housing.crowdingDays&&value.days<=value.sampledDay;
}
export function validPopulationDynamics(state){
 const data=state.populationDynamics,day=state.day;
 if(!record(data)||Object.keys(data).length!==state.settlements.length)return false;
 return state.settlements.every(town=>{
  if(!Object.hasOwn(data,town.id)||!record(town.cohorts))return false;
  const entry=data[town.id],n=entry?.nutrition,history=entry?.history;
  return record(entry)&&record(entry.ages)&&Object.entries(entry.ages).every(([age,people])=>
    /^(0|[1-9]\d*)$/.test(age)&&Number(age)<=maxMonth&&count(people)&&people>0)&&sameCohorts(projectAges(entry.ages),town.cohorts)&&
   record(n)&&Number.isFinite(n.pressure)&&n.pressure>=0&&n.pressure<=food.maximum&&
   Number.isFinite(n.demand)&&n.demand>=0&&Number.isFinite(n.unmet)&&n.unmet>=0&&n.unmet<=n.demand+1e-6&&
   (n.sampledDay===null||count(n.sampledDay)&&n.sampledDay<=day)&&share(n.lastShare)&&share(n.shortageShare)&&
   Array.isArray(history)&&history.length<=historyMonths&&history.every((row,i)=>validReport(row,history[i-1]?.day??-1,day))&&
   validStaffing(entry.lastStaffing,day)&&validCrowding(entry.crowding,day);
 });
}

const summaryCache=new WeakMap(),townLookup=new WeakMap();
const hardshipStatus=n=>n.pressure<=food.fertility?'stable':n.lastShare<=food.recoveryMealShare?'recovering':
 n.pressure>=food.severe&&n.lastShare>=food.severeShare?'severe':'strained';
const statusRank={stable:0,recovering:1,strained:2,severe:3};
export function populationSummary(state,townOrNull=null){
 let entries=summaryCache.get(state);
 if(!entries)summaryCache.set(state,entries=new Map());
 const id=typeof townOrNull==='string'?townOrNull:townOrNull?.id??null;
 if(entries.has(id))return entries.get(id);
 if(id!==null){
  if(!townLookup.has(state.settlements))townLookup.set(state.settlements,new Map(state.settlements.map(town=>[town.id,town])));
  const town=townLookup.get(state.settlements).get(id),entry=state.populationDynamics?.[id],n=entry?.nutrition;
  const history=entry?.history??[];
  const result={population:town?cohortTotal(town.cohorts):0,
   workforce:town?eligibleWorkers(town.cohorts,state.laborPolicy):0,
   hardship:n?.pressure??0,hardshipStatus:n?hardshipStatus(n):'stable',
   shortageShare:n?.shortageShare??0,nutritionThresholds,history,latest:history.at(-1)??null,
   lastStaffing:entry?.lastStaffing??null};
  entries.set(id,result);
  return result;
 }
 const towns=state.settlements.filter(town=>(town.ownerId??town.stateId)===state.playerId);
 if(towns.length===1){
  const result=populationSummary(state,towns[0]);
  entries.set(id,result);
  return result;
 }
 let hardship=0,status='stable',shortageShare=0,population=0,workforce=0,lastStaffing=null;
 const series=new Map();
 for(const town of towns){
  population+=cohortTotal(town.cohorts);
  workforce+=eligibleWorkers(town.cohorts,state.laborPolicy);
  const entry=state.populationDynamics?.[town.id];
  if(!entry)continue;
  const n=entry.nutrition,condition=hardshipStatus(n);
  hardship=Math.max(hardship,n.pressure);
  if(statusRank[condition]>statusRank[status])status=condition;
  shortageShare=Math.max(shortageShare,n.shortageShare);
  if(entry.lastStaffing&&(lastStaffing===null||entry.lastStaffing.day>lastStaffing.day))lastStaffing=entry.lastStaffing;
  else if(entry.lastStaffing&&entry.lastStaffing.day===lastStaffing.day){
   const prior=lastStaffing,add=entry.lastStaffing;
   lastStaffing={day:prior.day,released:prior.released+add.released,routes:prior.routes+add.routes,
    workplaces:prior.workplaces+add.workplaces,lostShipments:prior.lostShipments+add.lostShipments,
    details:[...prior.details,...add.details].slice(0,rules.staffingDetails)};
  }
  for(const row of entry.history){
   const current=series.get(row.day);
   if(!current)series.set(row.day,{...row});
   else for(const key of historyKeys)current[key]+=row[key];
  }
 }
 const history=[...series.values()].sort((a,b)=>a.day-b.day).slice(-historyMonths);
 const result={population,workforce,hardship,hardshipStatus:status,shortageShare,nutritionThresholds,
  history,latest:history.at(-1)??null,lastStaffing};
 entries.set(id,result);
 return result;
}

export const populationMonthDays=daysPerMonth;
