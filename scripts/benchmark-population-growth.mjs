// Paired four-year benchmark for housing's effect on a typical starting
// population. Food is deliberately kept ample; this does not model a colony's
// ability to sustain its pantry, to build the housing, or to attract migrants.
import assert from 'node:assert/strict';
import {populationRules} from '../src/definitions/population.js';
import {daysPerMonth,monthsPerYear} from '../src/simulation/clock.js';
import {cohortTotal,eligibleWorkers} from '../src/simulation/demographics.js';
import {advanceCampaign,command} from '../src/simulation/engine.js';
import {foundation} from '../src/simulation/foundation.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {housingPressure} from '../src/simulation/population.js';
import {buildCellData} from '../src/world/cell-data.js';

const years=4,seedCount=24,year=daysPerMonth*monthsPerYear,end=years*year;
const fits=[
 {name:'Housed',shelterPercent:200},
 {name:'Moderately crowded',shelterPercent:75},
 {name:'Severely crowded',shelterPercent:25}
];
const data=buildCellData({features:[0,1].map(id=>({properties:{id,type:'land',neighbors:[1-id]},
 geometry:{type:'Polygon',coordinates:[[[id,0],[id+1,0],[id+1,1],[id,1],[id,0]]]}}))});
const world=foundation(data,1180);
const townOf=state=>state.settlements[0];
const modelOf=state=>state.populationDynamics[townOf(state).id];

function start(seed,shelterPercent){
 let state=command(null,{type:'initialize',id:'population-benchmark',seed},world);
 state=command(state,{type:'configure-scenario',scenario:{...state.scenario,shelterPercent}},world);
 return command(state,{type:'found',cell:0,nation:'Housing Trial',capital:'Haven',color:'#79ac91'},world);
}

function expectedBirths(before,after){
 const ages=modelOf(after).ages;
 if(cohortTotal(ages)-(ages[0]??0)<populationRules.minimumBirthPopulation)return 0;
 let total=0;
 // The monthly census shifts survivors from month N to N+1; births only
 // enter age 0. Use live survivors, not a second mortality approximation.
 for(const bucket of Object.keys(modelOf(before).ages)){
  const month=Number(bucket),age=Math.floor(month/monthsPerYear);
  const rate=populationRules.fertility.find(band=>age<=band.through).annual/monthsPerYear;
  total+=(ages[month+1]??0)*rate;
 }
 const pressure=housingPressure(after,townOf(before));
 return total*(1-pressure.fertilityLoss); // Pantries keep food hardship at zero.
}

function simulate(initial){
 let state=initial, births=0, expected=0, deaths=0, firstAffectedCensus=null, fertilityLoss=0;
 const town=townOf(state),startPeople=cohortTotal(town.cohorts),store=inventoryId(town.id);
 for(let day=1;day<=end;day++){
  if((state.inventories[store].goods['dried-apples']??0)<200)
   state=command(state,{type:'deposit-goods',inventoryId:store,resourceId:'dried-apples',amount:400},world);
  const before=state;
  state=advanceCampaign(state,1,world);
  assert.equal(state.meals[town.id].shortfall,0);
  assert.equal(modelOf(state).nutrition.pressure,0);
  if(day%daysPerMonth===0){
   const report=modelOf(state).history.at(-1);
   births+=report.births;
   deaths+=report.naturalDeaths;
   assert.equal(report.hungerDeaths,0);
   expected+=expectedBirths(before,state);
   const reduction=housingPressure(state,townOf(before)).fertilityLoss;
   fertilityLoss+=reduction;
   if(reduction>0)firstAffectedCensus??=day;
  }
 }
 const final=townOf(state),people=cohortTotal(final.cohorts);
 assert.equal(people,startPeople+births-deaths);
 return {people,births,expected,deaths,firstAffectedCensus,fertilityLoss:fertilityLoss/(years*monthsPerYear),
  workers:eligibleWorkers(final.cohorts,state.laborPolicy),annualGrowth:(people/startPeople)**(1/years)-1};
}

const runs=fits.map(({name,shelterPercent})=>({name,shelterPercent,seeds:[]}));
for(let seed=1;seed<=seedCount;seed++){
 const starts=fits.map(({shelterPercent})=>start(seed,shelterPercent));
 for(const state of starts){
  assert.deepEqual(modelOf(state).ages,modelOf(starts[0]).ages);
  assert.deepEqual(townOf(state).position,townOf(starts[0]).position);
 }
 for(let i=0;i<runs.length;i++)runs[i].seeds.push({seed,...simulate(starts[i])});
}

const round=n=>Number(n.toFixed(2));
const mean=(rows,key)=>rows.reduce((sum,row)=>sum+row[key],0)/rows.length;
function quantile(values,q){
 const sorted=[...values].sort((a,b)=>a-b),index=(sorted.length-1)*q;
 const low=Math.floor(index),high=Math.ceil(index);
 return sorted[low]+(sorted[high]-sorted[low])*(index-low);
}
const results=runs.map(({name,shelterPercent,seeds})=>{
 const growth=seeds.map(row=>row.annualGrowth*100);
 const housingGap=seeds.map((row,i)=>runs[0].seeds[i].people-row.people);
 const summary={scenario:name,seedCount,years,shelterPercent,
  annualGrowthMedianPct:round(quantile(growth,.5)),annualGrowthP10Pct:round(quantile(growth,.1)),
  annualGrowthP90Pct:round(quantile(growth,.9)),endPopulationMean:round(mean(seeds,'people')),
  endWorkerMean:round(mean(seeds,'workers')),birthsMean:round(mean(seeds,'births')),
  expectedBirthsMean:round(mean(seeds,'expected')),naturalDeathsMean:round(mean(seeds,'deaths')),
  meanFertilityReductionPct:round(mean(seeds,'fertilityLoss')*100),
  pairedPeopleGapMean:round(housingGap.reduce((sum,gap)=>sum+gap,0)/seedCount)};
 return {summary,seeds};
});
if(process.argv.includes('--json'))console.log(JSON.stringify(results,null,2));
else console.table(results.map(row=>row.summary));
