// Fixed-ecology comparison: the passive 10-year storage regression and
// paired managed ordinary settlements, not a claim about every map seed.
import assert from 'node:assert/strict';
import {landRecord,found,year} from './benchmark-food-labour.mjs';
import {plans} from './playtest-first-year.mjs';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';
import {inventoryId} from '../src/simulation/inventory.js';
import {settlementFood} from '../src/simulation/food.js';
import {housingId,workforceSummary} from '../src/simulation/economy.js';
import {townReport} from '../src/simulation/council.js';
import {immigrationOutlook} from '../src/simulation/immigration.js';
import {worksiteResources} from '../src/simulation/geographic.js';
import {geographicDefinitions} from '../src/definitions/geographic.js';
import {destination,distanceM} from '../src/world/operating-region.js';

const {world}=landRecord;
function play(plan,{years,managed=false,percentage=0,minAge=null,maxAge=null}){
 let state=found(landRecord,plan.cell);
 const capital=()=>state.settlements[0], jobs=()=>state.nations[0].knowledge;
 const act=input=>{state=command(state,input,world);};
 for(const site of plan.sites){
  act({type:'place-entity',definitionId:site.definitionId,position:site.position(capital()),
   resourceTargets:[site.id],region:{type:'circle',radiusM:site.radiusM}});
  act({type:'assign-workers',holderId:state.facilities.at(-1).id,workers:site.workers});
 }
 if(managed){
  const region={type:'circle',radiusM:790};
  const def=geographicDefinitions.get('stone-gathering');
  const positions=Array.from({length:8},(_,i)=>destination(capital().position,1400,i*Math.PI/4,world.radius));
  const ground=positions.map(position=>({position,source:worksiteResources(state,world,def,position,region)
   .filter(row=>row.quantity>0).sort((a,b)=>b.quantity-a.quantity)[0]})).find(row=>row.source);
  assert.ok(ground,'The ordinary fixture needs a surveyed materials source.');
  act({type:'place-entity',definitionId:def.id,position:ground.position,region,resourceTargets:[ground.source.id]});
  act({type:'assign-workers',holderId:state.facilities.at(-1).id,workers:3});
  if(percentage)act({type:'start-research',id:'welcoming-customs',workers:5});
 }
 // First-year fixtures are deliberately lean over years two–four.
 // A managed town surveys more food rather than assuming those original
 // grounds keep producing forever. The same expansion runs in each arm.
 let ring=0;
 const expandFood=(count,available,rotate=false)=>{
  const region={type:'circle',radiusM:790},definition=geographicDefinitions.get('food-gathering');
  const turn=ring++;
  const positions=Array.from({length:16},(_,i)=>destination(capital().position,3300+1100*(turn%4),(i+.35*turn)*Math.PI/8,world.radius));
  const candidates=state.facilities.filter(site=>site.definitionId==='food-gathering'&&(state.assignments[site.id]?.workers??0)>0);
  const switchable=rotate?[...candidates].sort((a,b)=>{
   const delivery=site=>state.worksiteActivity[site.id]?.lastDelivery?.day??0;
   return delivery(a)-delivery(b)||a.establishedDay-b.establishedDay;
  }):[];
  const grounds=positions.flatMap(position=>worksiteResources(state,world,definition,position,region)
   .filter(row=>['apples','blueberries'].includes(row.id)&&row.quantity>0)
   .map(source=>({position,source}))).sort((a,b)=>b.source.quantity-a.source.quantity);
  const used=new Set(),placed=[];
  for(const {position,source} of grounds){
   const key=position.join(',');
   if(used.has(key)||[...candidates,...placed].some(site=>distanceM(position,site.position,world.radius)<1580))continue;
   try{
    act({type:'place-entity',definitionId:definition.id,position,region,resourceTargets:[source.id]});
   }catch{continue;}
   const site=state.facilities.at(-1);
   const old=switchable[used.size],workers=old?state.assignments[old.id].workers:Math.min(8,available);
   if(old)act({type:'assign-workers',holderId:old.id,workers:0});
   if(!workers)break;
   act({type:'assign-workers',holderId:site.id,workers});
   if(!old)available-=workers;
   used.add(key);placed.push(site);
   if(used.size===count)break;
  }
  return used.size;
 };
 let firstTown=null,firstMiss=null,admitted=0,configured=false,lastReported=0,lastYear=0;
 for(let day=1;day<=years*year;day++){
  if(managed&&day===120)
   assert.equal(expandFood(3,24),3,'The managed fixture needs three surveyed food grounds.');
  if(managed&&day>120&&day%90===0&&settlementFood(state,capital(),world.radius).days<65){
   if(capital().priority!=='provisions')act({type:'council',action:'priority',key:'provisions',townId:capital().id});
   const free=Math.max(0,workforceSummary(state,capital()).unassigned-4);
   if(free>=8)expandFood(1,8);
   else expandFood(2,0,true);
  }
  if(managed&&capital().housing-Object.values(capital().cohorts).reduce((sum,count)=>sum+count,0)<16&&!capital().housingProject){
   const stored=state.inventories[inventoryId(capital().id)].goods['pine-logs']??0;
   if(stored>=2){
    act({type:'queue-housing',settlementId:capital().id});
    act({type:'assign-workers',holderId:housingId(capital().id),workers:2});
   }
  }
  if(percentage&&!configured){
   if(jobs().includes('welcoming-customs')){
    act({type:'immigration',percentage,minAge,maxAge,townId:capital().id});
    configured=true;
   }
  }
  state=advanceCampaign(state,1,world);
  if(state.meals[capital().id]?.shortfall>0)firstMiss??=day;
  if(day%30===0){
   const outlook=immigrationOutlook(state,world);
   const {rank}=townReport(state,capital(),world);
   if(rank==='Town'||rank==='City')firstTown??=day;
   if(outlook.year!==lastYear){lastYear=outlook.year;lastReported=0;}
   admitted+=outlook.admitted-lastReported;
   lastReported=outlook.admitted;
  }
  if(day===2*year+1){
   const saved=JSON.parse(JSON.stringify(state));
   state=restore(saved,world);
   assert.deepEqual(state,saved,'Town readiness and household intake survive a save round-trip.');
  }
 }
 const stock=state.inventories[inventoryId(capital().id)];
 const report=townReport(state,capital(),world);
 return {case:plan.name+(managed?(percentage?(minAge===null?' open':' restricted'):' managed'):' passive'),
  firstTown,firstMiss,population:report.people,foodDays:Math.round(report.days),admitted,
  appleSeeds:Math.round(stock.goods['apples-seed']??0)};
}

const results=[
 play(plans[0],{years:10}),
 play(plans[1],{years:4,managed:true}),
 play(plans[1],{years:4,managed:true,percentage:25}),
 play(plans[1],{years:4,managed:true,percentage:25,minAge:18,maxAge:40})
];
console.table(results);
if(process.argv.includes('--verify')){
 const [passive,managed,open,restricted]=results;
 assert.equal(passive.firstMiss,null,'A generous start must not starve because seeds fill storage.');
 assert.ok(managed.firstTown!==null&&managed.firstTown<=4*year,'Town is reachable without immigration.');
 assert.ok(open.admitted>0&&restricted.admitted<=open.admitted,'Intake adds people and age rules filter candidates.');
}
