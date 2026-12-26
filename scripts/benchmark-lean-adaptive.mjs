// Paired lean starts: identical geography and one joiner, with a fixed
// portfolio versus a bounded monthly player's provisioning decision.
// No stock grants, force-unlocked technologies, or changes to simulation.
import assert from 'node:assert/strict';
import {plans} from './playtest-first-year.mjs';
import {landRecord,found,year} from './benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {workforceSummary} from '../src/simulation/economy.js';
import {settlementFood} from '../src/simulation/food.js';
import {townReport} from '../src/simulation/council.js';
import {foodRations} from '../src/simulation/food-outlook.js';
import {worksiteResources} from '../src/simulation/geographic.js';
import {geographicDefinitions} from '../src/definitions/geographic.js';
import {destination,distanceM} from '../src/world/operating-region.js';
import {worksiteFoodForecast} from '../src/simulation/extraction.js';

const plan=plans.find(p=>p.name==='lean'),{world}=landRecord;
const round=n=>Math.round(n*100)/100;
function play(managed){
 let state=found(landRecord,plan.cell);
 const run=(type,args={})=>state=command(state,{type,...args},world);
 const town=()=>state.settlements[0];
 const place=(definitionId,position,args={})=>{
  run('place-entity',{definitionId,position,...args});
  return state.facilities.at(-1).id;
 };
 const staff=(holderId,workers)=>run('assign-workers',{holderId,workers});
 const mill=place('woodworking-shelter',destination(town().position,150,0,world.radius));
 run('queue-construction',{id:mill});staff(mill,1);
 const decisions=[];
 let hunger=0,unmet=0,required=0,lateHunger=0,lateDemand=0,lateDelivery=0,workerDays=0,eligibleDays=0,busy=0,maxConsecutive=0;
 const foodSites=()=>state.facilities.filter(site=>['food-gathering','hunting'].includes(site.definitionId));
 const assigned=site=>state.assignments[site.id]?.workers??0;
 const activeFood=()=>foodSites().filter(site=>assigned(site));
 const delivered=site=>(state.worksiteActivity[site.id]?.foodSupply?.samples??[]).reduce((n,s)=>n+s.rations,0)/14;
 let search=0;
 function addOrRotate(){
  const crews=activeFood(),free=Math.max(0,workforceSummary(state,town()).unassigned-4);
  const old=free>=6?null:[...crews].sort((a,b)=>delivered(a)/assigned(a)-delivered(b)/assigned(b))[0];
  const workers=old?assigned(old):Math.min(8,free);
  if(workers<3)return;
  const def=geographicDefinitions.get('food-gathering'),region={type:'circle',radiusM:790};
  const turn=search++;
  const grounds=Array.from({length:24},(_,i)=>destination(town().position,1700+(turn%5)*1050,(i+turn*.37)*Math.PI/12,world.radius))
   .filter(position=>foodSites().filter(s=>s.definitionId==='food-gathering').every(s=>distanceM(position,s.position,world.radius)>1580))
   .flatMap(position=>worksiteResources(state,world,def,position,region)
    .filter(row=>['apples','blueberries'].includes(row.id)&&row.quantity>0)
    .map(source=>({position,source,score:source.quantity/(1+distanceM(position,town().position,world.radius)/3000)})))
   .sort((a,b)=>b.score-a.score).slice(0,5);
  const previews=[];
  for(const ground of grounds){
   try {
    let preview=command(state,{type:'place-entity',definitionId:def.id,position:ground.position,region,resourceTargets:[ground.source.id]},world);
    const site=preview.facilities.at(-1);
    const forecast=worksiteFoodForecast(preview,world,site,workers,{compareStaffing:false});
    if(forecast?.expected>0&&forecast.firstDeliveryDays!==null)previews.push({site,preview,forecast});
   }catch{/* candidate unavailable at this location */}
  }
  previews.sort((a,b)=>(b.forecast.settled??b.forecast.expected)-(a.forecast.settled??a.forecast.expected));
  const chosen=previews[0];
  if(!chosen)return;
  const expected=chosen.forecast.settled??chosen.forecast.expected;
  if(old&&expected<delivered(old)*1.2)return;
  state=chosen.preview;
  if(old)staff(old.id,0);
  staff(chosen.site.id,workers);
  decisions.push({day:state.day,kind:old?'rotate':'expand',workers,resource:chosen.site.resourceTargets[0],forecast:round(expected),...(old?{previous:round(delivered(old))}:{})});
 }
 for(let day=0;day<year*2;day++){
  for(const site of plan.sites.filter(s=>s.day===day)){
   staff(place(site.definitionId,site.position(town()),{resourceTargets:[site.id],region:{type:'circle',radiusM:site.radiusM}}),site.workers);
  }
  if(day===3)for(const [recipeId,target,priority] of [['saw-pine',1,1],['carve-housewares',12,2]])
   run('production-order',{id:mill,action:'add',mode:'maintain',recipeId,target,priority});
  if(managed&&day>=30&&day%30===0){
   const food=settlementFood(state,town(),world.radius);
   if(food.days<45){
    if(town().priority!=='provisions'){
     run('council',{action:'priority',key:'provisions',townId:town().id});
     decisions.push({day,kind:'provisions'});
    }
    addOrRotate();
   }
  }
  // Round trip at a monthly boundary to ensure this is normal campaign state.
  if(day===year){
   const saved=JSON.parse(JSON.stringify(state));
   state=restore(saved,world);
   assert.deepEqual(state,saved);
  }
  state=advanceCampaign(state,1,world);
  const meal=state.meals[town().id],workforce=workforceSummary(state,town());
  workerDays+=workforce.assigned;eligibleDays+=workforce.eligible;
  if(meal.shortfall){hunger++;if(day>=year*2-90)lateHunger++;}
  maxConsecutive=Math.max(maxConsecutive,meal.shortageDays);
  unmet+=meal.shortfall;required+=meal.demand;
  if(day>=year*2-90){
   lateDemand+=meal.demand;
   lateDelivery+=Object.entries(meal.delivered).reduce((n,[id,q])=>n+foodRations(id,q),0);
  }
  const workshop=state.facilities.find(site=>site.id===mill);
  if(workshop.batch||workshop.lastBatchDay===state.day)busy++;
 }
 const report=townReport(state,town(),world);
 return {mode:managed?'adaptive':'fixed',hunger,unmet:round(unmet),unmetShare:round(unmet/required*100),
  lateHunger,maxConsecutive,lateDemand:round(lateDemand/90),lateDelivery:round(lateDelivery/90),
  finalPopulation:report.people,rank:report.rank,pantryDays:round(report.days),assignedPct:round(workerDays/eligibleDays*100),
  foodSites:activeFood().length,busy,decisions};
}
const fixed=play(false),adaptive=play(true);
console.log(JSON.stringify({fixed,adaptive},null,2));
if(process.argv.includes('--verify')){
 assert.ok(adaptive.decisions.some(d=>d.kind==='expand'||d.kind==='rotate'),'Adaptive test must actually change provisioning');
 assert.ok(adaptive.hunger<fixed.hunger&&adaptive.unmetShare<fixed.unmetShare,'Managed strategy should improve both frequency and severity');
 assert.ok(adaptive.lateHunger===0,'Managed fixture should recover by the final season');
}
