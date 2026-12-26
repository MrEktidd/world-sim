// Use the three onboarding portfolios with one additional joiner.
import {plans} from './playtest-first-year.mjs';
import {landRecord,found,year} from './benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {workforceSummary} from '../src/simulation/economy.js';
import {townReport} from '../src/simulation/council.js';
import {worth} from '../src/simulation/exchange.js';
import {destination} from '../src/world/operating-region.js';
import {processingRecipes} from '../src/definitions/production.js';
import {writeFileSync} from 'node:fs';
const {world}=landRecord;
for(const {cell,name,sites} of plans){
 let state=found(landRecord,cell);
 const run=(type,params)=>state=command(state,{type,...params},world);
 const town=()=>state.settlements[0];
 const place=(definitionId,distance,params={})=>{
  run('place-entity',{definitionId,position:destination(town().position,distance,0,world.radius),...params});
  return state.facilities.at(-1).id;
 };
 const id=place('woodworking-shelter',150);
 run('queue-construction',{id});
 run('assign-workers',{holderId:id,workers:1});
 let hunger=0,staffed=0,eligible=0,busy=0,issues=0;
 const start=JSON.stringify(state).length;
 for(let day=0;day<year*2;day++){
  for(const site of sites.filter(s=>s.day===day)){
   run('place-entity',{definitionId:site.definitionId,position:site.position(town()),resourceTargets:[site.id],region:{type:'circle',radiusM:site.radiusM}});
   run('assign-workers',{holderId:state.facilities.at(-1).id,workers:site.workers});
  }
  if(day===3){
   for(const [recipeId,target,priority] of [['saw-pine',1,1],['carve-housewares',12,2]])
    run('production-order',{id,action:'add',mode:'maintain',recipeId,target,priority});
  }
  state=advanceCampaign(state,1,world);
  const mill=state.facilities.find(x=>x.id===id);
  if(mill.batch||mill.lastBatchDay===state.day)busy++;
  const workforce=workforceSummary(state,town());
  staffed+=workforce.assigned;eligible+=workforce.eligible;
  if(state.meals[town().id].shortfall)hunger++;
  for(const e of state.transactions)if(e.day===state.day&&e.resourceId==='housewares'&&e.reason==='consumption')issues+=e.amount;
  if(day===30&&process.env.INDUSTRY_FIXTURE)writeFileSync(process.env.INDUSTRY_FIXTURE,JSON.stringify({state,radius:world.radius}));
 }
 const saved=JSON.stringify(state);
 state=restore(JSON.parse(saved),world);
 const {people,rank}=townReport(state,town(),world);
 console.log({name,hunger,people,rank,assignedPct:Math.round(staffed*100/eligible),busy,issues,
  output:state.facilities.find(x=>x.id===id).orders?.map(o=>o.produced),growthKiB:Math.round((saved.length-start)/1024)});
}
const recipe=processingRecipes.get('carve-housewares');
console.log({grossBarterMargin:Object.entries(recipe.outputs).reduce((n,[id,q])=>n+worth(id)*q,0)-worth('pine-planks'),workerHours:recipe.hours});
