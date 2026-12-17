import {barley,crops,cultivationKnowledge,cultivationDay,starterBarleyKg} from '../definitions/cultivation.js';
import {economicCommand,economicIndex,localInventories,transaction} from './economy.js';
import {availableQuantity,changeInventory,depositCapacityTicks} from './inventory.js';
import {quantityFromTicks,quantityTicks} from './quantity.js';
import {recordEconomicTransactions} from './economic-history.js';
import {inspectPlacement} from './geographic.js';
import {supportedWorksite} from './worksite-route.js';

export const cultivationActions=new Set(['learn-cultivation','sow-farm','cancel-farm']);
const eps=1e-8;
export const canCultivate=nation=>Boolean(nation?.knowledge.includes(cultivationKnowledge.id));
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);

export function cultivationUnlock(state){
 const nation=state?.nations.find(n=>n.id===state.playerId);
 if(canCultivate(nation))return {learned:true};
 if(!nation||!cultivationKnowledge.prerequisites.every(id=>nation.knowledge.includes(id)))
  return {ready:false,message:'Found a settlement with Gathering before learning Cultivation.'};
 const remaining=Math.max(0,cultivationDay-state.day);
 return {ready:remaining===0,nation,message:remaining?'Ready in '+remaining+' '+(remaining===1?'day':'days')+'.':
  'Learn Cultivation and receive 4 kg of starter barley at the capital.'};
}

const plots=new WeakMap();
export function farmPlot(state,world,site){
 const previous=plots.get(site);
 if(previous?.cells===world.cells&&previous.surface===world.cells.placementSurface&&previous.hydrology===world.cells.hydrology)return previous.plot;
 const result=inspectPlacement(state,{type:'edit-worksite',id:site.id},world,{farmSurvey:true});
 plots.set(site,{cells:world.cells,surface:world.cells.placementSurface,hydrology:world.cells.hydrology,plot:result.cropPlot??null});
 return result.cropPlot??null;
}

export function farmStage(cycle,day){
 return !cycle?'fallow':cycle.maturesDay===null?'planting':day<cycle.maturesDay?'growing':'harvest';
}

export function localBarley(state,town,radius){
 return town?quantityFromTicks(barley.good,localInventories(state,town.id,radius).reduce((sum,inventory)=>
  sum+quantityTicks(barley.good,availableQuantity(inventory,barley.good)),0)):0;
}

function replaceCycle(state,id,cycle){
 const farmCycles={...state.farmCycles};
 if(cycle)farmCycles[id]=cycle;
 else delete farmCycles[id];
 return {...state,farmCycles};
}
export function cultivationCommand(state,input,world){
 if(input.type==='learn-cultivation'){
  const unlock=cultivationUnlock(state);
  if(unlock.learned)throw Error('Cultivation is already known.');
  if(!unlock.ready)throw Error(unlock.message);
  const {nation}=unlock;
  const supplied=economicCommand(state,{type:'deposit-local-goods',settlementId:nation.capitalId,
   resourceId:barley.good,amount:starterBarleyKg,reason:'initialization'},world);
  return {...supplied,nations:state.nations.map(row=>row.id===nation.id?{...row,knowledge:[...row.knowledge,cultivationKnowledge.id]}:row),
   events:[...state.events,{day:state.day,type:'learn-cultivation',text:nation.name+' learned Cultivation and received 4 kg of starter barley.'}]};
 }
 const {holders}=economicIndex(state),site=holders.get(input.id);
 if(site?.definitionId!=='farm'||site.ownerId!==state.playerId)throw Error('Choose one of your farms.');
 const current=state.farmCycles[site.id];
 if(input.type==='cancel-farm'){
  if(!current)throw Error('There is no active crop to clear.');
  return {...replaceCycle(state,site.id,null),events:[...state.events,{day:state.day,type:'clear-crop',
   text:site.name+' cleared its standing crop. No seed was returned.'}]};
 }
 const nation=state.nations.find(n=>n.id===site.ownerId),town=holders.get(site.settlementId);
 if(!canCultivate(nation))throw Error('Learn Cultivation before sowing a field.');
 if(current)throw Error('Finish the current crop before sowing again.');
 if(!supportedWorksite(site,town))throw Error('Choose a supporting settlement before sowing.');
 const placement=inspectPlacement(state,{type:'edit-worksite',id:site.id},world);
 const plot=placement.cropPlot;
 if(placement.errors.length||!plot?.valid)throw Error(placement.errors.join(' ')||'Choose suitable land before sowing.');
 let remaining=quantityTicks(barley.good,plot.seed);
 const inventories={...state.inventories},events=[];
 for(const inventory of localInventories(state,town.id,world.radius)){
  const take=Math.min(remaining,quantityTicks(barley.good,availableQuantity(inventory,barley.good)));
  if(take<=0)continue;
  const amount=quantityFromTicks(barley.good,take);
  inventories[inventory.id]=changeInventory(inventory,'withdraw',barley.good,amount);
  events.push(transaction(state,'withdraw','consumption',barley.good,amount,{from:inventory}));
  remaining-=take;
  if(!remaining)break;
 }
 if(remaining)throw Error('This settlement needs '+plot.seed+' kg of unreserved barley to sow.');
 const cycle={cropId:barley.id,startedDay:state.day,maturesDay:null,plantHours:plot.plantHours,harvestHours:plot.harvestHours,
  work:0,expected:plot.yield,remaining:plot.yield};
 return recordEconomicTransactions(replaceCycle({...state,inventories},site.id,cycle),events);
}

// The same daily field ledger and labour pool handle cultivation and hauling.
export function farmWork(state,site,town,workers,budget,ledger,cycle){
 const report={status:'fallow',progress:{},output:{},abundance:{},efficiency:0,hours:0,targets:{},modifiers:null,cycle};
 if(!supportedWorksite(site,town))return {...report,status:'unsupported'};
 const phase=farmStage(cycle,state.day);
 if(phase==='fallow'||phase==='growing')return {...report,status:phase};
 if(!workers)return {...report,status:'staffing'};
 const crop=crops.get(cycle.cropId);
 const required=phase==='planting'?cycle.plantHours:cycle.harvestHours;
 const hours=Math.min(budget,Math.max(0,required-cycle.work));
 report.hours=hours;
 const total=cycle.work+hours;
 if(total+eps<required)return {...report,status:phase,cycle:hours?{...cycle,work:total}:cycle};
 if(phase==='planting')return {...report,status:'growing',cycle:{...cycle,maturesDay:state.day+crop.days,work:0}};
 const want=quantityTicks(crop.good,cycle.remaining);
 const fit=depositCapacityTicks(ledger.inventory(site),crop.good,want);
 if(fit<=0)return {...report,status:'storage',cycle:cycle.work===required?cycle:{...cycle,work:required}};
 const amount=quantityFromTicks(crop.good,fit);
 ledger.harvest(site,crop.good,amount);
 return {...report,status:'producing',efficiency:1,output:{[crop.good]:amount},
  cycle:fit===want?null:{...cycle,work:required,remaining:quantityFromTicks(crop.good,want-fit)}};
}

export function validFarmCycles(state){
 const rows=state.farmCycles;
 if(!record(rows))return false;
 const {holders}=economicIndex(state);
 const day=n=>Number.isSafeInteger(n)&&n>=0&&n<=state.day;
 return Object.entries(rows).every(([id,cycle])=>{
  const site=holders.get(id),crop=crops.get(cycle?.cropId);
  if(site?.definitionId!=='farm'||!crop||!canCultivate(state.nations.find(n=>n.id===site.ownerId)))return false;
  const {startedDay,maturesDay,plantHours,harvestHours,work,expected,remaining}=cycle;
  if(!day(startedDay)||!Number.isInteger(plantHours)||plantHours<4||plantHours>crop.plantHoursPerHa||
     !Number.isInteger(harvestHours)||harvestHours<5||harvestHours>crop.harvestHoursPerHa||
     !Number.isInteger(expected)||expected<1||expected>crop.yieldPerHa||
     !Number.isFinite(work)||work<0||!Number.isFinite(remaining)||remaining<=0||remaining>expected)return false;
  try{quantityTicks(crop.good,remaining);}catch{return false;}
  if(maturesDay===null)return work<plantHours&&remaining===expected;
  if(!Number.isSafeInteger(maturesDay)||maturesDay<startedDay+crop.days||maturesDay>state.day+crop.days||work>harvestHours)return false;
  if(maturesDay>state.day)return work===0&&remaining===expected;
  return remaining===expected||work===harvestHours;
 });
}
