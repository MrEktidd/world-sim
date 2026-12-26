// Run from candidate checkout; --baseline=/absolute/or/relative/old/checkout
// compares real imported worlds at equal seed/horizon, excluding only
// intentionally changed history detail and simulation schema version.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {quantityTicks,quantityFromTicks} from '../src/simulation/quantity.js';
import {migrateEconomicHistory} from '../src/simulation/economic-history.js';
const get=(k,f)=>process.argv.find(v=>v.startsWith('--'+k+'='))?.split('=')[1]??f;
const baseline=get('baseline',null),counts=get('rivals','3,10,30').split(',').map(Number),days=Number(get('days','730'));
const initialDir=resolve('.');
const load=async(root,path)=>import(pathToFileURL(resolve(root,path)));
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
function sums(h,playerId){
 const totals={};
 for(const [tier,scale] of Object.entries({daily:1,monthly:30,annual:360}))for(const [period,rows] of Object.entries(h[tier]))for(const [key,amount] of Object.entries(rows)){
  const [owner,town,resource,category]=JSON.parse(key);
  const scope=JSON.stringify([Math.floor(Number(period)*scale/360),owner,owner===playerId?town:null,resource,category]);
  totals[scope]=(totals[scope]??0)+quantityTicks(resource,amount);
 }
 return Object.fromEntries(Object.entries(totals).sort(([a],[b])=>a.localeCompare(b)));
}
function rollingProjection(h,day){
 // Attribute size to rolling day cutoff independently from rival aggregation.
 const copy=structuredClone(h);
 for(const [period,rows] of Object.entries(copy.daily)){
  if(Number(period)>day-30)continue;
  const month=Math.floor(Number(period)/30),bucket=copy.monthly[month]??={};
  for(const [key,amount] of Object.entries(rows)){
   const [, ,resource]=JSON.parse(key);
   bucket[key]=quantityFromTicks(resource,quantityTicks(resource,bucket[key]??0)+quantityTicks(resource,amount));
  }
  delete copy.daily[period];
 }
 return copy;
}
async function run(root,rivals){
 // Fixture imports honor process.cwd(); use the matching checkout rather
 // than accidentally initializing a baseline campaign with the new schema.
 process.chdir(root);
 const {landRecord}=await load(root,'scripts/benchmark-food-labour.mjs');
 const {command,advanceCampaign,restore}=await load(root,'src/simulation/engine.js');
 const world=landRecord.world;
 let state=command(landRecord.edits.simulation,{type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals},world);
 let timings=[];
 const cpu=process.cpuUsage(),start=performance.now();
 for(let i=0;i<days;i++){
  const t=performance.now();state=advanceCampaign(state,1,world);timings.push(performance.now()-t);
 }
 const elapsed=performance.now()-start,used=process.cpuUsage(cpu),raw=JSON.stringify(state),restoreStart=performance.now();
 const restored=restore(JSON.parse(raw),world),restoreMs=performance.now()-restoreStart;
 assert.deepEqual(restored,state);
 const {economicHistory:h,version,...game}=state;
 const sorted=timings.toSorted((a,b)=>a-b);
 const projection=rollingProjection(h,state.day),aggregate=migrateEconomicHistory(h,state.day,state.playerId);
 process.chdir(initialDir);
 return {state,gameHash:sha(game),totals:sums(h,state.playerId),rolling:projection,stats:{rivals,days,version,saveBytes:bytes(state),
  historyBytes:bytes(h),rollingOnlyHistoryBytes:bytes(projection),rollingAggregateHistoryBytes:bytes(aggregate),
  tiers:Object.fromEntries(Object.entries(h).map(([k,v])=>[k,{periods:Object.keys(v).length,rows:Object.values(v).reduce((n,r)=>n+Object.keys(r).length,0),bytes:bytes(v)}])),
  elapsedMs:elapsed,cpuMs:(used.user+used.system)/1000,p95Ms:sorted[Math.ceil(.95*days)-1],restoreMs}};
}
for(const rivals of counts){
 let before;
 if(baseline){
  before=await run(resolve(baseline),rivals);
  console.log(JSON.stringify({variant:'baseline',hash:before.gameHash,...before.stats}));
 }
 const after=await run(initialDir,rivals);
 console.log(JSON.stringify({variant:'rolling-aggregate',hash:after.gameHash,...after.stats}));
 if(before){
  assert.equal(after.gameHash,before.gameHash,'Non-history gameplay must match');
  assert.deepEqual(after.totals,before.totals,'Historical national and player settlement annual counts must conserve');
  assert.deepEqual(after.state.economicHistory.daily,before.rolling.daily,'Exact detailed recent daily history must match');
  console.log(JSON.stringify({rivals,days,exactGameplay:true,exactHistoryTotals:true,exactRecentDays:true}));
 }
}
