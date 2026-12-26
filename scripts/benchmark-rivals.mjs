import {landRecord as r} from './benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import assert from 'node:assert/strict';
const world=r.world;
const option=(key,fallback)=>process.argv.find(a=>a.startsWith('--'+key+'='))?.split('=')[1]??fallback;
const modest=process.argv.includes('--steady');
const counts=String(option('rivals',modest?'3,30,100':'3,30,100,200')).split(',').map(Number);
const warmup=Number(option('warmup',modest?360:0)), days=Number(option('days',modest?60:30));
assert.ok(counts.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=200)&&Number.isSafeInteger(warmup)&&warmup>=0&&Number.isSafeInteger(days)&&days>0);
const bytes=s=>Buffer.byteLength(JSON.stringify(s));
const round=n=>Math.round(n*100)/100;
for(const count of counts){
 const start=performance.now();
 let state=command(r.edits.simulation,{type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals:count},world);
 const foundingMs=round(performance.now()-start);
 if(warmup)state=advanceCampaign(state,warmup,world);
 const initialDay=state.day,startSize=bytes(state),timings=[],cpu=process.cpuUsage();
 for(let i=0;i<days;i++){
  const before=performance.now();
  state=advanceCampaign(state,1,world);
  timings.push(performance.now()-before);
 }
 const elapsed=process.cpuUsage(cpu);
 timings.sort((a,b)=>a-b);
 const saved=JSON.stringify(state),endSize=Buffer.byteLength(saved);
 restore(JSON.parse(saved),world);
 assert.equal(state.nations.length,count+1);
 assert.equal(state.day,initialDay+days);
 const council=state.council;
 console.log(JSON.stringify({rivals:count,fromDay:initialDay+1,toDay:state.day,foundingMs,
  meanDayMs:round(timings.reduce((a,b)=>a+b,0)/days),p50DayMs:round(timings[Math.ceil(days*.5)-1]),
  p95DayMs:round(timings[Math.ceil(days*.95)-1]),maxDayMs:round(timings.at(-1)),
  cpuMsPerDay:round((elapsed.user+elapsed.system)/1000/days),orderedWorkshops:state.facilities.filter(s=>s.orders?.length).length,
  equippedTowns:state.settlements.filter(t=>t.domestic).length,
  towns:state.settlements.length,worksites:state.facilities.filter(site=>site.region).length,
  activeTradeMissions:council?.missions?.filter(m=>m.action==='trade').length??0,
  completedTrades:council?.trades??0,saveKiB:round(endSize/1024),saveGrowthKiB:round((endSize-startSize)/1024)}));
}
