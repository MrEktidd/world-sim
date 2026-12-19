import {farmWindow} from './farm-calendar.js';
import {seedStocks} from './seed-sources.js';
import {crops,cropKnows,cropYield,cultivationKnowledge,farmAreaLimit,farmCrop,maxPlotArea} from '../definitions/cultivation.js';
import {economicIndex,localInventories,transaction} from './economy.js';
import {availableQuantity,changeInventory,depositCapacityTicks} from './inventory.js';
import {formatQuantity,measurement,quantityFromTicks,quantityTicks} from './quantity.js';
import {recordEconomicTransactions} from './economic-history.js';
import {farmPotential,inspectPlacement} from './geographic.js';
import {supportedWorksite,worksiteDeliveryPlan} from './worksite-route.js';

export const cultivationActions=new Set(['sow-farm','cancel-farm','configure-farm']);
const eps=1e-8;
export const canCultivate=nation=>Boolean(nation?.knowledge.includes(cultivationKnowledge.id));
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);

const plots=new WeakMap();
export function farmPlot(state,world,site,cropId=farmCrop(site)?.id){
 const previous=plots.get(site);
 if(previous?.cropId===cropId&&previous?.cells===world.cells&&previous.surface===world.cells.placementSurface&&previous.hydrology===world.cells.hydrology)return previous.plot;
 const result=inspectPlacement(state,{type:'edit-worksite',id:site.id,cropId},world,{farmSurvey:true});
 plots.set(site,{cropId,cells:world.cells,surface:world.cells.placementSurface,hydrology:world.cells.hydrology,plot:result.cropPlot??null});
 return result.cropPlot??null;
}

export function farmStage(cycle,day){
 return !cycle?'fallow':cycle.maturesDay===null?'planting':day<cycle.maturesDay?'growing':'harvest';
}

function setFarm(state,site,farming){
 return {...state,facilities:state.facilities.map(row=>row===site?{...site,farming}:row)};
}
function sowingDraft(state,radius){
 let {inventories,farmCycles}=state;
 const events=[],networks=new Map();
 return {
  sow(site,town,crop,plot){
   if(!networks.has(town.id))networks.set(town.id,localInventories(state,town.id,radius).map(inventory=>inventory.id));
   const id=crop.seedGood,debits=[];
   let remaining=quantityTicks(id,plot.seed);
   for(const inventoryId of networks.get(town.id)){
    const inventory=inventories[inventoryId];
    const take=Math.min(remaining,quantityTicks(id,availableQuantity(inventory,id)));
    if(!take)continue;
    debits.push({inventory,amount:quantityFromTicks(id,take)});
    remaining-=take;
    if(!remaining)break;
   }
   if(remaining)return false;
   if(inventories===state.inventories)inventories={...inventories};
   for(const {inventory,amount} of debits){
    inventories[inventory.id]=changeInventory(inventory,'withdraw',id,amount);
    events.push(transaction(state,'withdraw','consumption',id,amount,{from:inventory}));
   }
   if(farmCycles===state.farmCycles)farmCycles={...farmCycles};
   farmCycles[site.id]={cropId:crop.id,startedDay:state.day,maturesDay:null,
    plantHours:plot.plantHours,harvestHours:plot.harvestHours,work:0,expected:plot.yield,remaining:plot.yield};
   return true;
  },
  finish(){
   return events.length?recordEconomicTransactions({...state,inventories,farmCycles},events):state;
  }
 };
}

export function cultivationCommand(state,input,world){
 const {holders}=economicIndex(state),site=holders.get(input.id);
 if(site?.definitionId!=='farm'||site.ownerId!==state.playerId)throw Error('Choose one of your farms.');
 const current=state.farmCycles[site.id];
 if(input.type==='cancel-farm'){
  if(!current)throw Error('There is no active crop to clear.');
  const farmCycles={...state.farmCycles};
  delete farmCycles[site.id];
  const next=site.farming?.repeat?setFarm(state,site,{...site.farming,repeat:false}):state;
  return {...next,farmCycles,events:[...state.events,{day:state.day,type:'clear-crop',
   text:site.name+' cleared its standing crop. No seed was returned.'}]};
 }
 const crop=farmCrop(site,input.type==='configure-farm'?input.cropId:undefined);
 if(!cropKnows(state,site,crop))throw Error('Research the required knowledge before choosing this crop.');
 const town=holders.get(site.settlementId);
 if(!supportedWorksite(site,town))throw Error('Choose a supporting settlement first.');
 if(input.type==='configure-farm'){
  if(current&&current.cropId!==crop.id)throw Error('Finish or clear the current crop before choosing another.');
  if(farmCrop(site)?.id!==crop.id&&!(seedStocks(state,site.ownerId).get(crop.seedGood)?.available>0))
   throw Error('No unreserved planting stock for '+crop.name+' in this nation.');
  const protectSeed=input.protectSeed??site.farming?.protectSeed??true,repeat=input.repeat??site.farming?.repeat??false;
  if(typeof protectSeed!=='boolean'||typeof repeat!=='boolean')throw Error('Choose valid farming settings.');
  const plot=farmPlot(state,world,site,crop.id);
  if(!plot?.valid)throw Error('This plot is not suitable for '+crop.name+'.');
  return setFarm(state,site,{cropId:crop.id,seed:plot.seed,protectSeed,repeat,potential:farmPotential(plot)});
 }
 if(current)throw Error('Finish the current crop before sowing again.');
 const season=farmWindow(crop,site.position,state.day,'sow');
 if(!season.open)throw Error('The next sowing window begins in '+(season.next-state.day)+' days.');
 const placement=inspectPlacement(state,{type:'edit-worksite',id:site.id},world);
 const plot=placement.cropPlot;
 if(placement.errors.length||!plot?.valid)throw Error(placement.errors.join(' ')||'Choose suitable land before sowing.');
 const draft=sowingDraft(state,world.radius);
 if(!draft.sow(site,town,crop,plot))throw Error('This settlement needs '+formatQuantity(crop.seedGood,plot.seed)+' of unreserved '+crop.name.toLowerCase()+' seed to sow.');
 const next=draft.finish();
 return site.farming?.potential?next:setFarm(next,site,{cropId:crop.id,seed:plot.seed,protectSeed:true,repeat:false,potential:farmPotential(plot)});
}

// Repeat orders share one physical stock draft. Rotate first claim between
// fields, and don't sow the same day a field finishes harvesting.
export function repeatFarmDay(state,world,previousCycles){
 const {farmSites,holders}=economicIndex(state);
 if(!farmSites.length)return state;
 const draft=sowingDraft(state,world.radius),start=state.day%farmSites.length;
 for(let n=0;n<farmSites.length;n++){
  const site=farmSites[(start+n)%farmSites.length];
  if(!site.farming?.repeat||state.farmCycles[site.id]||previousCycles[site.id]||!state.assignments[site.id]?.workers)continue;
  const crop=farmCrop(site),town=holders.get(site.settlementId);
  if(!cropKnows(state,site,crop)||!supportedWorksite(site,town)||!worksiteDeliveryPlan(state,world,site,town).hours)continue;
  const plot=farmPlot(state,world,site);
  if(plot?.valid&&farmWindow(crop,site.position,state.day,'sow').open)draft.sow(site,town,crop,plot);
 }
 return draft.finish();
}

// The same daily field ledger and labour pool handle cultivation and hauling.
export function farmWork(state,site,town,workers,budget,ledger,cycle){
 const report={status:'fallow',progress:{},output:{},abundance:{},efficiency:0,hours:0,targets:{},modifiers:null,cycle};
 if(!supportedWorksite(site,town))return {...report,status:'unsupported'};
 const phase=farmStage(cycle,state.day);
 if(phase==='fallow'||phase==='growing')return {...report,status:phase};
 if(!workers)return {...report,status:'staffing'};
 const crop=crops.get(cycle.cropId);
 if(phase==='harvest'&&!farmWindow(crop,site.position,state.day,'harvest').open)return {...report,status:'growing'};
 const required=phase==='planting'?cycle.plantHours:cycle.harvestHours;
 const hours=Math.min(budget,Math.max(0,required-cycle.work));
 report.hours=hours;
 const total=cycle.work+hours;
 if(total+eps<required)return {...report,status:phase,cycle:hours?{...cycle,work:total}:cycle};
 if(phase==='planting')return {...report,status:'growing',cycle:{...cycle,maturesDay:state.day+crop.days,work:0}};
 const id=crop.harvestGood,seedId=crop.seedGood;
 const want=quantityTicks(id,cycle.remaining),field=ledger.inventory(site);
 let fit=depositCapacityTicks(field,id,want),recovered=0;
 if(fit&&crop.seedFraction>0&&seedId!==id){
  const completed=quantityTicks(id,cycle.expected)-want;
  const seedScale=10**measurement(seedId).precision;
  const seedFor=harvested=>Math.floor(quantityFromTicks(id,harvested)*crop.seedFraction*seedScale+eps);
  const alreadyRecovered=seedFor(completed);
  const seedForBatch=ticks=>seedFor(completed+ticks)-alreadyRecovered;
  const fits=ticks=>{
   const seed=seedForBatch(ticks);
   if(!seed)return true;
   const next=changeInventory(field,'deposit',id,quantityFromTicks(id,ticks));
   return depositCapacityTicks(next,seedId,seed)===seed;
  };
  if(!fits(fit)){
   let low=0,high=fit-1;
   while(low<high){
    const mid=Math.ceil((low+high)/2);
    if(fits(mid))low=mid;else high=mid-1;
   }
   fit=low;
  }
  recovered=seedForBatch(fit);
 }
 if(!fit)return {...report,status:'storage',cycle:cycle.work===required?cycle:{...cycle,work:required}};
 const amount=quantityFromTicks(id,fit),output={[id]:amount};
 ledger.harvest(site,id,amount);
 if(recovered){
  output[seedId]=quantityFromTicks(seedId,recovered);
  ledger.harvest(site,seedId,output[seedId]);
 }
 return {...report,status:'producing',efficiency:1,output,
  cycle:fit===want?null:{...cycle,work:required,remaining:quantityFromTicks(id,want-fit)}};
}

export function validFarmCycles(state){
 const rows=state.farmCycles;
 if(!record(rows))return false;
 const {holders}=economicIndex(state);
 const day=n=>Number.isSafeInteger(n)&&n>=0&&n<=state.day;
 return Object.entries(rows).every(([id,cycle])=>{
  const site=holders.get(id),crop=crops.get(cycle?.cropId);
  if(site?.definitionId!=='farm'||!crop||!cropKnows(state,site,crop)||farmCrop(site)?.id!==crop.id)return false;
  const limit=maxPlotArea(crop,farmAreaLimit(state.nations.find(nation=>nation.id===site.ownerId)));
  const {startedDay,maturesDay,plantHours,harvestHours,work,expected,remaining}=cycle;
  if(!day(startedDay)||!Number.isInteger(plantHours)||plantHours<crop.minPlantHours||plantHours>Math.max(crop.minPlantHours,Math.ceil(limit/10000*crop.plantHoursPerHa))||
     !Number.isInteger(harvestHours)||harvestHours<crop.minHarvestHours||harvestHours>Math.max(crop.minHarvestHours,Math.ceil(limit/10000*crop.harvestHoursPerHa))||
     !Number.isInteger(expected)||expected<1||expected>cropYield(crop,limit)||
     !Number.isFinite(work)||work<0||!Number.isFinite(remaining)||remaining<=0||remaining>expected)return false;
  try{quantityTicks(crop.harvestGood,remaining);}catch{return false;}
  if(maturesDay===null)return work<plantHours&&remaining===expected;
  if(!Number.isSafeInteger(maturesDay)||maturesDay<startedDay+crop.days||maturesDay>state.day+crop.days||work>harvestHours)return false;
  if(maturesDay>state.day)return work===0&&remaining===expected;
  return remaining===expected||work===harvestHours;
 });
}
