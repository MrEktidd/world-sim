import {landRecord as r} from './benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const world=r.world;
const option=(key,fallback)=>process.argv.find(a=>a.startsWith('--'+key+'='))?.split('=')[1]??fallback;
const modest=process.argv.includes('--steady');
const counts=String(option('rivals',modest?'3,30,100':'3,30,100,200')).split(',').map(Number);
const warmup=Number(option('warmup',modest?360:0)), days=Number(option('days',modest?60:30));
assert.ok(counts.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=200)&&Number.isSafeInteger(warmup)&&warmup>=0&&Number.isSafeInteger(days)&&days>0);
const loadFixtures=option('load-fixtures'),saveFixtures=option('save-fixtures');
const traceCivics=process.argv.includes('--trace-civics');
if(saveFixtures)await mkdir(saveFixtures,{recursive:true});
const bytes=s=>Buffer.byteLength(JSON.stringify(s));
const round=n=>Math.round(n*100)/100;
for(const count of counts){
 const start=performance.now();
 const fixtureName='rivals-'+count+'.json';
 let state;
 if(loadFixtures)state=restore(JSON.parse(await readFile(join(loadFixtures,fixtureName),'utf8')),world);
 else state=command(r.edits.simulation,{type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals:count},world);
 const foundingMs=loadFixtures?null:round(performance.now()-start);
 if(warmup)state=advanceCampaign(state,warmup,world);
 if(saveFixtures)await writeFile(join(saveFixtures,fixtureName),JSON.stringify(state));
 const initialDay=state.day,startSize=bytes(state),timings=[],cpu=process.cpuUsage();
 const civicReviews={before:[],gate:[]};
 const observeCivic=traceCivics?row=>civicReviews[row.point].push(row):undefined;
 for(let i=0;i<days;i++){
  const before=performance.now();
  state=advanceCampaign(state,1,world,{observeCivic});
  timings.push(performance.now()-before);
 }
 const elapsed=process.cpuUsage(cpu);
 timings.sort((a,b)=>a-b);
 const saved=JSON.stringify(state),endSize=Buffer.byteLength(saved);
 restore(JSON.parse(saved),world);
 assert.equal(state.nations.length,count+1);
 assert.equal(state.day,initialDay+days);
 const council=state.council;
 const civics=Object.fromEntries(Object.entries(civicReviews).map(([point,rows])=>{
  const reasons=Map.groupBy(rows,row=>row.reason);
  const mean=key=>round(rows.reduce((sum,row)=>sum+(row[key]??0),0)/Math.max(1,rows.length));
  return [point,{total:rows.length,firstBlockersOrActions:Object.fromEntries([...reasons].map(([reason,rows])=>[reason,rows.length])),
   meanPantryDays:mean('pantryDays'),meanFreeWorkers:mean('unassigned'),shortMealReviews:rows.filter(row=>row.shortfall>0).length}];
 }));
 console.log(JSON.stringify({rivals:count,fromDay:initialDay+1,toDay:state.day,foundingMs,
  meanDayMs:round(timings.reduce((a,b)=>a+b,0)/days),p50DayMs:round(timings[Math.ceil(days*.5)-1]),
  p95DayMs:round(timings[Math.ceil(days*.95)-1]),maxDayMs:round(timings.at(-1)),
  cpuMsPerDay:round((elapsed.user+elapsed.system)/1000/days),orderedWorkshops:state.facilities.filter(s=>s.orders?.length).length,
  equippedTowns:state.settlements.filter(t=>t.domestic).length,
  towns:state.settlements.length,worksites:state.facilities.filter(site=>site.region).length,
  recognizedNations:state.nations.filter(nation=>nation.development).length,
  charteredTowns:state.settlements.filter(town=>town.charter).length,
  establishedCivicOffices:state.facilities.filter(site=>['records-office','public-works'].includes(site.definitionId)&&site.lifecycle==='established').length,
  activeTradeMissions:council?.missions?.filter(m=>m.action==='trade').length??0,
  completedTrades:council?.trades??0,retainedForeignExchanges:council?.foreignHistory?.length??0,
  saveKiB:round(endSize/1024),saveGrowthKiB:round((endSize-startSize)/1024),...(traceCivics?{civics}:{})}));
}
