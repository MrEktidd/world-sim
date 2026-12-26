import {landRecord as r} from './benchmark-food-labour.mjs';
import {command,advanceCampaign,restore} from '../src/simulation/engine.js';
import {militaryCommand} from '../src/simulation/military.js';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {stockResolution} from '../src/resources/stocks.js';
const world=r.world;
const opt=(key,fallback)=>process.argv.find(a=>a.startsWith('--'+key+'='))?.split('=')[1]??fallback;
const counts=opt('rivals','3,10,30').split(',').map(Number),warmup=+opt('warmup',720),days=+opt('days',30);
const fixture=opt('fixture',''),reuse=process.argv.includes('--reuse');
const round=n=>+n.toFixed(2);
for(const rivals of counts){
 let state;
 const path=fixture&&fixture+'-'+rivals+'.json';
 if(reuse&&path)state=restore(JSON.parse(readFileSync(path,'utf8')),world);
 else {
  state=command(r.edits.simulation,{type:'found',cell:130,nation:'Spring',capital:'Ash',color:'#203040',rivals},world);
  state=advanceCampaign(state,warmup,world);
  if(path)writeFileSync(path,JSON.stringify(state));
 }
 if(reuse)state=advanceCampaign(state,5,world);
 if(process.argv.includes('--wars')){
  // Explicitly declare wars between bordering rivals: this is a stress-test,
  // not evidence of organic AI war frequency. Keep population/stock untouched.
  const used=new Set();
  for(const [cell,owner] of Object.entries(state.owners)){
   if(owner===state.playerId||used.has(owner))continue;
   const enemy=world.cells.neighbors(world.cells.row(+cell)).map(id=>state.owners[id])
    .find(id=>id&&id!==state.playerId&&id!==owner&&!used.has(id));
   if(!enemy)continue;
   try{state=militaryCommand(state,{action:'declare-war',otherId:enemy},world,command,owner);}
   catch{continue;}
   used.add(owner);used.add(enemy);
   if(used.size>=6)break;
  }
  // The fixed benchmark map often has no touching foreign territories even
  // after two years. Exercise the war review scheduler with legal declared
  // foreign pairs anyway, without claiming a contested-border stress test.
  const others=state.nations.filter(n=>n.id!==state.playerId&&!used.has(n.id));
  for(let i=0;i+1<others.length&&used.size<6;i+=2){
   try{
    state=militaryCommand(state,{action:'declare-war',otherId:others[i+1].id},world,command,others[i].id);
    used.add(others[i].id);used.add(others[i+1].id);
   }catch{/* A prior truce can block the fixture pair. */}
  }
 }

 const stages=new Map(),timings=[],cpuTimings=[],activeWars=[];
 const startDay=state.day;
 for(let i=0;i<days;i++){
  const start=performance.now(),cpuStart=process.cpuUsage();
  state=advanceCampaign(state,1,world,{profileStage:(name,ms)=>{if(!stages.has(name))stages.set(name,[]);stages.get(name).push(ms);}});
  timings.push(performance.now()-start);
  const used=process.cpuUsage(cpuStart);cpuTimings.push((used.user+used.system)/1000);
  activeWars.push(state.military?.wars?.filter(w=>w.status==='war').length??0);
 }
 const stats=rows=>{
  const sorted=[...rows].sort((a,b)=>a-b);
  return {mean:round(rows.reduce((s,x)=>s+x,0)/rows.length),p95:round(sorted[Math.ceil(rows.length*.95)-1]),max:round(sorted.at(-1))};
 };
 const saved=JSON.stringify(state);
 restore(JSON.parse(saved),world);
 assert.equal(state.nations.length,rivals+1);
 const keys=Object.keys(state.stocks);
 const changedPools=keys.filter(key=>stockResolution(key)===state.stockModel?.poolResolutionM).length;
 const sitePoolLinks=Object.values(state.worksiteActivity).flatMap(row=>Object.values(row.calculation?.targets??{}))
  .reduce((sum,target)=>sum+(target.poolCount??0),0);
 console.log(JSON.stringify({rivals,stockResolutionM:state.stockResolutionM,poolResolutionM:state.stockModel?.poolResolutionM,
  stockTiles:keys.length-changedPools,changedPools,sitePoolLinks,fromDay:startDay+1,toDay:state.day,towns:state.settlements.length,worksites:state.facilities.length,activeWars:Math.max(...activeWars),formations:state.military?.formations?.length??0,size:Buffer.byteLength(saved),stateSHA256:createHash('sha256').update(saved).digest('hex'),total:stats(timings),cpuDay:stats(cpuTimings),stages:Object.fromEntries([...stages].map(([name,rows])=>[name,stats(rows)]))}));
}
