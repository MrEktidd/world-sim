// Run: node scripts/compare-lean-fixture.mjs <checkout> <saved-fixture.json> [days] [--check-days]
// Use the same fixture in baseline and candidate checkouts; exclude only version/history from canonical core comparison.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]),file=resolve(process.argv[3]),days=Number(process.argv[4]??60);
process.chdir(root); // benchmark-food-labour loads dependencies from cwd
const load=path=>import(pathToFileURL(resolve(root,path)));
const {landRecord}=await load('scripts/benchmark-food-labour.mjs');
const {advanceCampaign,restore}=await load('src/simulation/engine.js');
const {economicDays}=await load('src/simulation/economic-history.js');
const {quantityTicks}=await load('src/simulation/quantity.js');
const canonical=v=>Array.isArray(v)?v.map(canonical):v!==null&&typeof v==='object'?
 Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const bytes=v=>Buffer.byteLength(JSON.stringify(v));
const report=s=>{
 const {version,economicHistory,...rest}=s;
 const history=Object.entries(economicHistory).map(([tier,periods])=>({tier,periods:Object.keys(periods).length,rows:Object.values(periods).reduce((n,r)=>n+Object.keys(r).length,0),bytes:bytes(periods)}));
 const totals={};
 for(const periods of Object.values(economicHistory))for(const rows of Object.values(periods))for(const [key,value] of Object.entries(rows)){
  const [owner,,id,category]=JSON.parse(key),k=JSON.stringify([owner,id,category]);
  totals[k]=(totals[k]??0)+quantityTicks(id,value);
 }
 const windows={};
 for(const span of [7,30]){
  const rows=Object.fromEntries(s.nations.map(n=>[n.id,economicDays(economicHistory,n.id,Math.max(0,s.day-span+1),s.day)
    .sort((a,b)=>JSON.stringify(canonical(a)).localeCompare(JSON.stringify(canonical(b))))]));
  windows[span]={rows:Object.values(rows).reduce((n,r)=>n+r.length,0),hash:digest(rows)};
 }
 return {day:s.day,nations:s.nations.length,facilities:s.facilities.length,settlements:s.settlements.length,version,stateBytes:bytes(s),historyBytes:bytes(economicHistory),history,
  coreHash:digest(rest),historyHash:digest(totals),historyAggregateRows:Object.keys(totals).length,windows};
};
let state=restore(JSON.parse(readFileSync(file,'utf8')),landRecord.world),initial=report(state);
state=advanceCampaign(state,5,landRecord.world);
const wall=[],cpu=[],boundaries=[];
const checkDays=process.argv.includes('--check-days');
for(let i=0;i<days;i++){
 const now=performance.now(),used=process.cpuUsage();
 state=advanceCampaign(state,1,landRecord.world);
 wall.push(performance.now()-now);
 const delta=process.cpuUsage(used);cpu.push((delta.user+delta.system)/1000);
 if(checkDays&&[29,0,1].includes(state.day%30)){
  const {coreHash,historyHash,windows}=report(state);boundaries.push({day:state.day,coreHash,historyHash,windows});
 }
}
const stats=values=>{const rows=values.slice().sort((a,b)=>a-b);return {mean:+(values.reduce((n,v)=>n+v,0)/values.length).toFixed(3),p95:+rows[Math.ceil(rows.length*.95)-1].toFixed(3),max:+rows.at(-1).toFixed(3)};};
const final=report(state);
assert.deepEqual(restore(JSON.parse(JSON.stringify(state)),landRecord.world),state);
console.log(JSON.stringify({root,file,days,initial,final,boundaries,wall:stats(wall),cpu:stats(cpu)}));
