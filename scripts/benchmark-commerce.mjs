// Run from repository root: node scripts/benchmark-commerce.mjs --rivals=3,10,30 --days=730
// --geographies=ordinary,continental,islands runs matched shape/biome fixtures.
// Optional --days=3600 and --warmup=N. --controlled exercises two AI partners.
// Actual normal campaign ticks; no player orders in the organic arm.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.cwd());
const load=path=>import(pathToFileURL(resolve(root,path)));
const {landRecord:r,foodBenchmarkMap}=await load('scripts/benchmark-food-labour.mjs');
const {prepareCampaign}=await load('src/projects/campaign.js');
const {splitResourceRules}=await load('src/resource-rules.js');
const {command,advanceCampaign,restore}=await load('src/simulation/engine.js');
const {workforceSummary}=await load('src/simulation/economy.js');
const {foundation}=await load('src/simulation/foundation.js');
const {buildCellData}=await load('src/world/cell-data.js');
const {inventoryId}=await load('src/simulation/inventory.js');
const arg=(key,fallback)=>process.argv.find(a=>a.startsWith('--'+key+'='))?.split('=')[1]??fallback;
const counts=String(arg('rivals','3,10,30')).split(',').map(Number);
const days=Number(arg('days',730)),warmup=Number(arg('warmup',0));
assert.ok(counts.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=200)&&Number.isSafeInteger(days)&&days>0&&Number.isSafeInteger(warmup)&&warmup>=0);
const round=n=>Math.round(n*100)/100;
const geographies=String(arg('geographies','ordinary')).split(',');
async function geography(name){
 if(name==='ordinary')return r;
 const map=structuredClone(foodBenchmarkMap),side=24;
 map.info.mapName='Commerce '+name;map.info.seed=name==='continental'?'876':'495';
 if(!['continental','islands'].includes(name))throw Error('Unknown geography '+name);
 for(const cell of map.pack.cells){
  const x=cell.i%side,y=Math.floor(cell.i/side),edge=Math.min(x,side-1-x,y,side-1-y);
  if(name==='continental'){
   cell.h=edge<1?12:Math.round(26+10*Math.sin(x*.21)*Math.cos(y*.34)+.8*edge);
   cell.biome=cell.h<20?0:x<8?6:x<16?4:5;
  }else{
   // Two nearby archipelagos separated by a genuine sea corridor and
   // distinct humid/dry biome zones. No pre-seeded resource inventories.
   const island=Math.min(Math.hypot((x-5)/1.2,y-5),Math.hypot((x-17)/1.2,y-5),Math.hypot((x-7)/1.1,y-17),Math.hypot((x-18)/1.2,y-17));
   cell.h=island<5?Math.round(34-island*2):12;
   cell.biome=cell.h<20?0:y<12?6:7;
  }
  cell.f=cell.h<20?0:1;
 }
 let imported;
 globalThis.postMessage=message=>{if(message.error)throw Error(message.error);if(message.result)imported=message.result;};
 await self.onmessage({data:{files:[{name:map.info.mapName+'.json',text:async()=>JSON.stringify(map)}]}});
 return prepareCampaign({project:{id:'commerce-'+name,seed:map.info.seed},surface:imported.surface,
  edits:{planet:{radius:1180},generation:{resources:3,rules:splitResourceRules()}}});
}

function summarize(state){
 const c=state.council??{},ranks={},production={},industry={},workforce={eligible:0,assigned:0,unassigned:0};
 const towns=new Set();
 for(const town of state.settlements){
  ranks[town.rank??'Encampment']=(ranks[town.rank??'Encampment']??0)+1;
  const f=workforceSummary(state,town);
  for(const key of Object.keys(workforce))workforce[key]+=f[key]??0;
 }
 for(const [tier,periods] of Object.entries(state.economicHistory??{}))for(const [period,rows] of Object.entries(periods))for(const [key,amount] of Object.entries(rows)){
  const [owner,town,id,category]=JSON.parse(key);
  if(category==='production'&&amount>0){production[id]=(production[id]??0)+amount;if(tier==='daily'&&Number(period)>state.day-30&&town!==null)towns.add(town);}
 }
 for(const site of state.facilities)for(const order of site.orders??[])industry[order.recipeId]=(industry[order.recipeId]??0)+(order.produced??0);
 const skips={};
 for(const deal of c.foreignContracts??[])if(deal.lastSkip)skips[deal.lastSkip]=(skips[deal.lastSkip]??0)+1;
 return {ranks,workforce,unassignedPercent:round(workforce.unassigned/Math.max(1,workforce.eligible)*100),
  recognizedRivals:state.nations.filter(nation=>nation.personality&&nation.development).length,
  rivalCharters:state.settlements.filter(town=>town.ownerId!==state.playerId&&town.charter).length,
  staffedRivalOffices:state.facilities.filter(site=>site.ownerId!==state.playerId&&site.lifecycle==='established'&&
   ['records-office','public-works'].includes(site.definitionId)&&state.assignments[site.id]?.workers).length,
  productionTowns:towns.size,productionTownsWindowDays:30,productionByCommodity:Object.fromEntries(Object.entries(production).map(([id,amount])=>[id,round(amount)])),
  manufacturingByRecipe:industry,orderedWorkshops:state.facilities.filter(s=>s.orders?.length).length,
  equippedTowns:state.settlements.filter(t=>t.domestic).length,activeRelationships:Object.keys(c.foreignRelations??{}).length,
  contracts:c.foreignContracts?.length??0,activeContracts:c.foreignContracts?.filter(d=>!d.paused&&!d.lastSkip).length??0,
  contractBlockers:skips,activeForeignMissions:c.missions?.filter(m=>m.actorId).length??0,
  playerCompletedTrades:c.trades??0,retainedForeignHistory:c.foreignHistory?.length??0};
}
function measure(state,world,days,{controlled=false}={}){
 const seen=new Set(),pairs=new Map(),commodities={},timings=[];
 let blockedDays=0,recalledDays=0,contractRepeat=0,peakActive=0,hungryRivalTownDays=0,rivalTownDays=0,shortfall=0,required=0;
 const {day:fromDay}=state;
 const startSize=Buffer.byteLength(JSON.stringify(state)),cpu=process.cpuUsage();
 for(let i=0;i<days;i++){
  const start=performance.now();state=advanceCampaign(state,1,world);timings.push(performance.now()-start);
  for(const town of state.settlements){
   if(town.ownerId===state.playerId||!state.meals[town.id])continue;
   const meal=state.meals[town.id];rivalTownDays++;if(meal.shortfall>0)hungryRivalTownDays++;
   shortfall+=meal.shortfall;required+=meal.demand;
  }
  const c=state.council??{},missions=c.missions?.filter(m=>m.actorId)??[];
  peakActive=Math.max(peakActive,missions.length);
  if(missions.some(m=>m.blocked))blockedDays++;
  if(missions.some(m=>m.returning))recalledDays++;
  // History is bounded; sample after each day so the benchmark still counts
  // completed exchanges beyond retention without introducing persisted data.
  for(const row of c.foreignHistory??[]){
   if(row.day!==state.day)continue;
   const key=JSON.stringify(row);
   if(seen.has(key))continue;seen.add(key);
   const pair=JSON.stringify([row.actorId,row.key].sort());
   pairs.set(pair,(pairs.get(pair)??0)+1);
   for(const [id,amount] of [[row.give,row.q],[row.get,row.k]])commodities[id]=(commodities[id]??0)+amount;
  }
  if(controlled&&i===Math.floor(days/2)){
   const saved=JSON.parse(JSON.stringify(state));state=restore(saved,world);
   assert.deepEqual(state,saved);
  }
 }
 const elapsed=process.cpuUsage(cpu),saved=JSON.stringify(state),endSize=Buffer.byteLength(saved);
 const loadStart=performance.now();restore(JSON.parse(saved),world);const restoreMs=performance.now()-loadStart;
 assert.equal(state.day,fromDay+days);
 timings.sort((a,b)=>a-b);
 contractRepeat=[...pairs.values()].filter(n=>n>1).length;
 return {state,result:{fromDay:fromDay+1,toDay:state.day,meanDayMs:round(timings.reduce((a,b)=>a+b,0)/days),
  p50DayMs:round(timings[Math.ceil(days*.5)-1]),p95DayMs:round(timings[Math.ceil(days*.95)-1]),maxDayMs:round(timings.at(-1)),
  cpuMsPerDay:round((elapsed.user+elapsed.system)/1000/days),saveKiB:round(endSize/1024),saveGrowthKiB:round((endSize-startSize)/1024),restoreMs:round(restoreMs),
  hungryRivalTownDays,rivalTownDays,missedRationPercent:round(shortfall/Math.max(1,required)*100),completedForeignExchanges:seen.size,tradingPairs:pairs.size,repeatTradingPairs:contractRepeat,blockedDays,recalledDays,peakActive,
  tradedByCommodity:Object.fromEntries(Object.entries(commodities).map(([id,amount])=>[id,round(amount)])),
  towns:state.settlements.length,worksites:state.facilities.filter(s=>s.region).length,...summarize(state)}};
}
if(process.argv.includes('--controlled')){
 // Actual locally reachable compact terrain, ample starting raw materials,
 // two different stock objectives. No dispatch, diplomacy, or history grants.
 const width=24,side=.16;
 const world=foundation(buildCellData({features:Array.from({length:144},(_,id)=>{
  const col=id%width,row=Math.floor(id/width),x=col*side,y=row*side;
  return {properties:{id,type:'land',suitability:100-row,neighbors:[
   ...(col?[id-1]:[]),...(col+1<width?[id+1]:[]),...(row?[id-width]:[]),...(row<5?[id+width]:[])]},
   geometry:{type:'Polygon',coordinates:[[[x,y],[x+side,y],[x+side,y+side],[x,y+side],[x,y]]]}};
 })}),1180);
 let state;
 const act=(type,args)=>state=command(state??null,{type,...args},world);
 act('initialize',{id:'commerce-benchmark',seed:25});
 act('configure-scenario',{scenario:{...state.scenario,foodDays:365,population:90,shelterPercent:200,logs:40,stone:85}});
 act('found',{cell:50,nation:'Vale',capital:'Hearth',color:'#676a99',rivals:2});
 const rivals=state.nations.slice(1),towns=rivals.map(n=>state.settlements.find(t=>t.id===n.capitalId));
 for(const town of towns){
  for(const resourceId of ['tools','stone'])act('deposit-goods',{inventoryId:inventoryId(town.id),resourceId,amount:80,ownerId:town.ownerId,reason:'initialization'});
  act('deposit-goods',{inventoryId:inventoryId(town.id),resourceId:'dried-apples',amount:1000,ownerId:town.ownerId,reason:'initialization'});
 }
 state={...state,settlements:state.settlements.map(t=>towns.some(x=>x.id===t.id)?{...t,economicPlan:{specialization:'generalist',foodDays:0,goods:t.id===towns[0].id?{tools:200}:{stone:200}}}:t)};
 const result=measure(state,world,days,{controlled:true});
 console.log(JSON.stringify({fixture:'controlled complementary AI',...result.result}));
 if(process.argv.includes('--verify')){
  assert.ok(result.result.completedForeignExchanges>=2,'Autonomous recurring deliveries must go beyond a single exchange');
  assert.ok(result.result.repeatTradingPairs>=1);
  assert.equal(result.result.playerCompletedTrades,0);
 }
}else for(const name of geographies)for(const rivals of counts){
 const record=await geography(name),world=record.world,start=performance.now();
 const cell=name==='islands'?5*24+5:130;
 let state=command(record.edits.simulation,{type:'found',cell,nation:'Spring',capital:'Ash',color:'#203040',rivals},world);
 const foundingMs=round(performance.now()-start);
 if(warmup)state=advanceCampaign(state,warmup,world);
 const result=measure(state,world,days);
 assert.equal(result.state.nations.length,rivals+1);
 // Isolation can legitimately produce zero trade; enforce the existing
 // organic release fixture only on its original ordinary geography.
 if(process.argv.includes('--verify')&&name==='ordinary'&&rivals>=3&&days>=730)assert.ok(result.result.completedForeignExchanges>0,'Organic benchmark should demonstrate autonomous exchanges');
 console.log(JSON.stringify({fixture:'organic geography, no player actions',geography:name,rivals,foundingMs,...result.result}));
}
