import {landRecord} from './benchmark-food-labour.mjs';
import {advanceCampaign,restore} from '../src/simulation/engine.js';
import {readFileSync,writeFileSync} from 'node:fs';
import {Session} from 'node:inspector';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
const [fixture,output,count='90']=process.argv.slice(2);
let state=restore(JSON.parse(readFileSync(fixture,'utf8')),landRecord.world);
state=advanceCampaign(state,5,landRecord.world);
const session=new Session();session.connect();
const post=promisify(session.post.bind(session));
await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:250});await post('Profiler.start');
const timings=[],extraction=[],cpu=process.cpuUsage();
for(let i=0;i<+count;i++){
 const start=performance.now();
 state=advanceCampaign(state,1,landRecord.world,{profileStage:(name,ms)=>{if(name==='extraction')extraction.push(ms);}});
 timings.push(performance.now()-start);
}
const used=process.cpuUsage(cpu);
const {profile}=await post('Profiler.stop');session.disconnect();
writeFileSync(output,JSON.stringify(profile));
const nodes=new Map(profile.nodes.map(row=>[row.id,row])),parent=new Map(),self=new Map(),inclusive=new Map();
for(const node of profile.nodes)for(const child of node.children??[])parent.set(child,node.id);
for(let i=0;i<profile.samples.length;i++){
 const id=profile.samples[i],dt=profile.timeDeltas[i]/1000;
 let ancestry=[],cursor=id;
 while(cursor){ancestry.push(cursor);cursor=parent.get(cursor);}
 if(!ancestry.some(k=>nodes.get(k).callFrame.functionName==='runExtraction'))continue;
 const label=k=>{const {functionName,url}=nodes.get(k).callFrame;return (functionName||'(anonymous)')+' @ '+url.split('/').at(-1);};
 self.set(label(id),(self.get(label(id))??0)+dt);
 for(const key of new Set(ancestry.map(label)))inclusive.set(key,(inclusive.get(key)??0)+dt);
}
const top=map=>[...map].sort((a,b)=>b[1]-a[1]).slice(0,25).map(([name,ms])=>[name,+ms.toFixed(1)]);
console.log(JSON.stringify({day:state.day,sha:createHash('sha256').update(JSON.stringify(state)).digest('hex'),elapsedMs:timings.reduce((s,x)=>s+x,0),extractionMs:extraction.reduce((s,x)=>s+x,0),cpuMs:(used.user+used.system)/1000,self:top(self),inclusive:top(inclusive)}));
