import test from 'node:test';
import assert from 'node:assert/strict';
import {ProjectManager,SIMULATION_AUTOSAVE_MS} from '../src/projects/project-manager.js';

function fixture(t,save){
 const calls=[],statuses=[];
 t.mock.timers.enable({apis:['setTimeout']});
 const manager=new ProjectManager((...args)=>statuses.push(args),{saveEdits:async(id,revision,patch)=>{
  calls.push({revision,day:patch.simulation.day});
  await save?.(patch);
  return {id,revision:revision+1};
 }});
 manager.use({project:{id:'campaign',revision:0},edits:{planet:{radius:20},simulation:{day:0,playerId:'player'}},surface:{}});
 const update=(day,background=true)=>manager.update({simulation:{day,playerId:'player'}},{background});
 const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve));};
 return {manager,calls,statuses,update,tick};
}
test('continuous simulation stays live but saves only the latest snapshot every 30 seconds',async t=>{
 const f=fixture(t);
 for(let day=1;day<=30;day++){f.update(day);await f.tick(1000);}
 assert.deepEqual(f.calls,[{revision:0,day:30}]);
 assert.equal(f.manager.active.edits.simulation.day,30);
 assert.equal(f.statuses.filter(([s])=>s==='Saving changes…').length,1);
 for(let day=31;day<=60;day++){f.update(day);await f.tick(1000);}
 assert.deepEqual(f.calls,[{revision:0,day:30},{revision:1,day:60}]);
 assert.equal(f.statuses.at(-1)[0],'All changes saved locally');
 await f.manager.close();
});
test('player edits bring forward the pending save; manual flush and close persist latest state',async t=>{
 const f=fixture(t);
 f.update(1);await f.tick(1000);assert.equal(f.calls.length,0);
 f.update(2,false);await f.tick(239);assert.equal(f.calls.length,0);
 await f.tick(1);assert.deepEqual(f.calls,[{revision:0,day:2}]);
 f.update(3);await f.manager.flush();assert.equal(f.calls.at(-1).day,3);
 f.update(4);await f.manager.close();assert.equal(f.calls.at(-1).day,4);
 await f.tick(SIMULATION_AUTOSAVE_MS);assert.equal(f.calls.length,3);
});
test('slow automatic write does not chain writes but explicit flush drains newer updates',async t=>{
 let release;
 const f=fixture(t,()=>new Promise(resolve=>{release=resolve;}));
 f.update(1);await f.tick(SIMULATION_AUTOSAVE_MS);
 assert.equal(f.calls.length,1);
 f.update(2);f.update(3);release();await f.tick(0);
 assert.equal(f.calls.length,1);
 assert.equal(f.statuses.at(-1)[0],'Autosave pending');
 const flushing=f.manager.flush();await f.tick(0);
 f.update(4);release();await f.tick(0);
 assert.deepEqual(f.calls.map(c=>c.day),[1,3,4]);
 release();await flushing;
 assert.equal(f.statuses.at(-1)[0],'All changes saved locally');
});
test('failed write preserves the newest pending snapshot and can be retried',async t=>{
 let fail=true;
 const f=fixture(t,()=>{if(fail)throw Error('disk full');});
 f.update(1);
 await assert.rejects(f.manager.flush(),/disk full/);
 assert.equal(f.statuses.at(-1)[1],true);
 f.update(2);fail=false;
 await f.manager.flush();
 assert.deepEqual(f.calls,[{revision:0,day:1},{revision:0,day:2}]);
});
