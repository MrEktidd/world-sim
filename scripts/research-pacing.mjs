// Same opening and staffing across runs; no laboratory food subsidy and no
// accelerated time in the simulation. This probes pacing, not optimal play.
import assert from 'node:assert/strict';
import {graph} from '../src/definitions/technologies.js';
import {hauling} from '../src/definitions/extraction.js';
import {play,plans} from './playtest-first-year.mjs';

const sequence=['fishing','cultivation','seasonal-rounds','wedges','axes','shoals','beats','signals'];
const ordinaryPlan=plans.find(plan=>plan.name==='ordinary');
const rows=plans.flatMap(plan=>[0,2,3,5,8].map(workers=>{
 const {discoveries,firstMiss,finalPopulation}=play(plan,{workers,sequence});
 return {case:plan.name,workers,discoveries,firstMiss,finalPopulation};
}));
const prioritized=play(ordinaryPlan,{workers:5,sequence:['seasonal-rounds']});
rows.push({case:'ordinary: rush Seasonal Rounds',workers:5,discoveries:prioritized.discoveries,
 firstMiss:prioritized.firstMiss,finalPopulation:prioritized.finalPopulation});
const theory=(id,workers)=>Math.ceil(graph.get(id).rp/(workers*hauling.hoursPerWorker));
if(process.argv.includes('--verify')){
 // Definition windows reserve the upper end for lean/stressed towns.
 for(const crew of [3,5]){
  assert.ok(theory('fishing',crew)>=60&&theory('fishing',crew)<=105);
  assert.ok(theory('cultivation',crew)>=180&&theory('cultivation',crew)<=360);
 }
 const ordinary=workers=>rows.find(row=>row.case==='ordinary'&&row.workers===workers);
 assert.ok(ordinary(3).discoveries.fishing.day>=67&&ordinary(3).discoveries.fishing.day<=112);
 assert.ok(ordinary(5).discoveries.cultivation.day>=247&&ordinary(5).discoveries.cultivation.day<=290);
 const passive=ordinary(0).discoveries['seasonal-rounds'];
 assert.equal(passive?.method,'XP');
 assert.ok(passive.day>=55&&passive.day<=155,'ordinary practice should pay off over months, not in week one');
 const rushed=prioritized.discoveries['seasonal-rounds'];
 assert.equal(rushed?.method,'RP');
 assert.ok(rushed.day<passive.day,'a dedicated crew can beat passive practice');
 assert.ok(Object.keys(ordinary(8).discoveries).length<=6,'max crew must not burn through the tree in year one');
 assert.ok(!ordinary(8).discoveries.apprentices,
  'a one-year baseline queue should not reach late research without farming');
}
if(process.argv.includes('--json'))console.log(JSON.stringify(rows,null,2));
else console.table(rows.map(({case:name,workers,discoveries,firstMiss,finalPopulation})=>({
 case:name,workers,fishing:discoveries.fishing?.day,cultivation:discoveries.cultivation?.day,
 seasonal:discoveries['seasonal-rounds']&&`${discoveries['seasonal-rounds'].day} (${discoveries['seasonal-rounds'].method})`,
 further:Object.entries(discoveries).filter(([id])=>!['fishing','cultivation','seasonal-rounds'].includes(id)).map(([id,v])=>id+': '+v.day).join(', '),
 firstMiss,finalPopulation
})));
