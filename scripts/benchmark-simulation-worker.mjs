// Real imported-map campaign snapshots shared by main and Worker runs.
// Run from repository root. --mode=main captures baseline before runtime exists.
// --mode=worker exercises actual separate thread + linked deterministic main.
// --fixture-dir=/tmp/world-sim-worker --reuse avoids regenerating mature worlds.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {landRecord as record} from './benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
const {world}=record;
const opt=(key,fallback)=>process.argv.find(a=>a.startsWith('--'+key+'='))?.split('=')[1]??fallback;
const counts=opt('rivals','10,20,30').split(',').map(Number);
const warmup=Number(opt('warmup',360)),days=Number(opt('days',60)),batch=Number(opt('batch',1));
const directory=opt('fixture-dir',join(tmpdir(),'world-sim-worker'));
const mode=opt('mode','main');
assert.ok(['main','worker'].includes(mode));
assert.ok(counts.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=200));
assert.ok([warmup,days,batch].every(Number.isSafeInteger)&&warmup>=0&&days>0&&batch>0&&batch<=30);
mkdirSync(directory,{recursive:true});
const round=n=>+n.toFixed(2),hash=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
const stats=rows=>{const sorted=[...rows].sort((a,b)=>a-b);return {mean:round(rows.reduce((a,b)=>a+b,0)/rows.length),
 p50:round(sorted[Math.ceil(rows.length*.5)-1]),p95:round(sorted[Math.ceil(rows.length*.95)-1]),max:round(sorted.at(-1))};};
function initial(rivals){
 const path=join(directory,'world-'+rivals+'-day-'+warmup+'.json');
 if(process.argv.includes('--reuse'))return restore(JSON.parse(readFileSync(path,'utf8')),world);
 let state=command(record.edits.simulation,{type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals},world);
 state=advanceCampaign(state,warmup,world);
 writeFileSync(path,JSON.stringify(state));
 return restore(JSON.parse(JSON.stringify(state)),world);
}
function inputFor(state,offset){
 const town=state.settlements.find(t=>t.ownerId===state.playerId&&t.capital);
 if(offset===0)return {type:'set-economic-plan',townId:town.id,foodDays:21};
 if(offset===Math.floor(days/3))return {type:'council',action:'priority',key:'provisions',townId:town.id};
 if(offset===Math.floor(days*2/3))return {type:'set-economic-plan',townId:town.id,foodDays:7};
}
for(const rivals of counts){
 const begin=performance.now(),start=initial(rivals),warmupMs=round(performance.now()-begin);
 let main=start,worker=null;
 if(mode==='worker'){
  const {createNodeWorkerClient}=await import('./simulation-worker-node-client.mjs');
  worker=await createNodeWorkerClient(start,record);
 }
 const workerMs=[],workerCpu=[],mainMs=[],mainCpu=[],snapshotBytes=[],wireBytes=[];
 let offset=0,commands=0;
 const checkpoints=[0,Math.floor(days/3),Math.floor(days*2/3),days].filter((n,i,a)=>!i||n!==a[i-1]);
 try{
  while(offset<days){
   if(checkpoints.includes(offset)){
    const input=inputFor(main,offset);
    if(input){
     main=command(main,input,world);commands++;
     if(worker){const received=await worker.command(input);assert.deepEqual(received.state,main);}
    }
   }
   const nextCheckpoint=checkpoints.find(n=>n>offset)??days;
   const count=Math.min(batch,days-offset,nextCheckpoint-offset);
   const startTime=performance.now(),cpu=process.cpuUsage();
   main=advanceCampaign(main,count,world);
   const used=process.cpuUsage(cpu);
   mainMs.push((performance.now()-startTime)/count);mainCpu.push((used.user+used.system)/1000/count);
   if(worker){
    const startWorker=performance.now(),workerCpuStart=process.cpuUsage(),received=await worker.advance(count);
    workerMs.push((performance.now()-startWorker)/count);
    const cpuUsed=process.cpuUsage(workerCpuStart);workerCpu.push((cpuUsed.user+cpuUsed.system)/1000/count);
    assert.equal(received.state.day,main.day);
    assert.deepEqual(received.state,main,'Worker must reach identical authoritative state at offset '+offset);
    snapshotBytes.push(Buffer.byteLength(JSON.stringify(received.state)));
    const {state:mirror,...wire}=received;wireBytes.push(Buffer.byteLength(JSON.stringify(wire)));
   }
   offset+=count;
  }
  let workerSHA256;
  if(worker){
   const confirmed=await worker.snapshot();
   assert.deepEqual(confirmed.state,main,'Final full worker snapshot must exactly match the mirrored patches');
   workerSHA256=hash(confirmed.state);
   assert.equal(workerSHA256,hash(main),'Worker serialized state hash must agree exactly');
  }
  const saved=JSON.stringify(main),restored=restore(JSON.parse(saved),world);
  assert.deepEqual(restored,main);
  console.log(JSON.stringify({mode,rivals,fromDay:start.day+1,toDay:main.day,commands,batch,warmupMs,
   towns:main.settlements.length,sites:main.facilities.length,main:stats(mainMs),cpu:stats(mainCpu),
   coldMainMs:round(mainMs[0]),steadyMain:stats(mainMs.slice(1).length?mainMs.slice(1):mainMs),mainDaysPerSecond:round(1000/stats(mainMs).mean),stateBytes:Buffer.byteLength(saved),stateSHA256:hash(main),
   ...(worker?{workerSHA256,coldWorkerMs:round(workerMs[0]),steadyWorkerRoundTrip:stats(workerMs.slice(1).length?workerMs.slice(1):workerMs),workerRoundTripPerDay:stats(workerMs),workerProcessCpuPerDay:stats(workerCpu),workerDaysPerSecond:round(1000/stats(workerMs).mean),snapshotBytes:stats(snapshotBytes),patchJsonBytes:stats(wireBytes)}:{})}));
 }finally{await worker?.close();}
}
