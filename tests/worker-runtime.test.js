import test from 'node:test';
import assert from 'node:assert/strict';
import {landRecord,found} from '../scripts/benchmark-food-labour.mjs';
import {workerWorldInput,createWorkerWorld} from '../src/projects/worker-world.js';
import {createWorkerRuntime} from '../src/simulation/worker-runtime.js';
import {SimulationWorker} from '../src/simulation/worker-host.js';
import {applyHistoryDelta} from '../src/simulation/worker-history.js';
import {advanceCampaign,command,restore} from '../src/simulation/engine.js';

const fixture=()=>{
 const state=found(landRecord,130),worldInput=workerWorldInput(landRecord);
 return {state,worldInput};
};
const call=(runtime,id,type,fields={})=>runtime.handle(structuredClone({session:'test',id,type,...fields}));

test('worker geometry reconstructs real resource and placement methods without transferring source data',()=>{
 const {state,worldInput}=fixture(),copied=structuredClone(worldInput);
 const rebuilt=createWorkerWorld(copied,state),town=state.settlements[0],p=town.position;
 assert.notEqual(rebuilt.cells,landRecord.world.cells);
 assert.equal(rebuilt.cells.pick(...p),landRecord.world.cells.pick(...p));
 assert.deepEqual(rebuilt.geography.resources(state).point({lon:p[0],lat:p[1]}),
  landRecord.world.geography.resources(state).point({lon:p[0],lat:p[1]}));
 assert.ok(worldInput.data.vertices.byteLength>0);
});

test('worker revisions reject stale, invalid or other-session commands; same-state save matches direct simulation',()=>{
 const {state,worldInput}=fixture(),runtime=createWorkerRuntime();
 const init=call(runtime,1,'init',{state,worldInput});
 assert.equal(init.revision,0);assert.deepEqual(init.state,state);
 const duplicate=call(runtime,2,'init',{state,worldInput});assert.match(duplicate.error,/already initialized/);
 const wrong=runtime.handle({session:'wrong',id:3,type:'advance',days:1,revision:0});assert.match(wrong.error,/unavailable/);
 const bad=call(runtime,4,'command',{revision:0,input:{type:'not-a-command'}});assert.ok(bad.error);assert.equal(bad.revision,0);
 const oversized=call(runtime,5,'advance',{revision:0,days:31});assert.ok(oversized.error);
 const advanced=call(runtime,6,'advance',{revision:0,days:5});assert.equal(advanced.revision,1);
 assert.deepEqual({...init.state,...advanced.patch,economicHistory:applyHistoryDelta(init.state.economicHistory,advanced.historyDelta,advanced.patch.day)},advanceCampaign(state,5,landRecord.world));
 assert.ok(Object.keys(advanced.patch).length<Object.keys(state).length);
 const stale=call(runtime,7,'advance',{revision:0,days:1});assert.match(stale.error,/Stale/);
 const absent=call(runtime,9,'advance',{days:1});assert.match(absent.error,/Stale/);
 const saved=call(runtime,8,'snapshot',{revision:1});
 assert.equal(saved.revision,1);assert.deepEqual(saved.state,advanceCampaign(state,5,landRecord.world));
 assert.deepEqual(restore(JSON.parse(JSON.stringify(saved.state)),landRecord.world),saved.state);
});

class FakeWorker {
 constructor(){this.runtime=createWorkerRuntime();this.events=new Map();this.queue=[];this.terminated=false;}
 addEventListener(type,fn){this.events.set(type,fn);}
 postMessage(message){this.queue.push(structuredClone(message));}
 respond(){
  const message=this.queue.shift(),data=structuredClone(this.runtime.handle(message));
  this.events.get('message')({data});
 }
 terminate(){this.terminated=true;}
}

test('host limits requests, merges unchanged references, and retains last acknowledged save after failure',async()=>{
 const transport=new FakeWorker(),host=new SimulationWorker({worker:transport,session:'test'}),{state,worldInput}=fixture();
 const init=host.init({state,worldInput});assert.ok(host.busy);
 await assert.rejects(host.init({state,worldInput}),/already processing/);
 transport.respond();const initial=await init;assert.equal(host.revision,0);
 const next=host.advance(1);await assert.rejects(host.advance(1),/already processing/);
 // Ignore a spurious reply from another session without clearing the real pending request.
 transport.events.get('message')({data:{session:'old',id:2,revision:1,patch:{day:900},remove:[]}});
 assert.equal(host.state.day,state.day);assert.ok(host.busy);
 transport.respond();const updated=await next;
 assert.deepEqual(updated.state,advanceCampaign(state,1,landRecord.world));
 assert.equal(updated.state.rules,initial.state.rules);
 const bad=host.command({type:'not-a-command'});transport.respond();await assert.rejects(bad);
 assert.equal(host.state,updated.state);assert.equal(host.revision,1);
 const pending=host.advance(1);transport.events.get('error')({message:'worker crashed'});
 await assert.rejects(pending,/crashed/);assert.equal(host.state,updated.state);
 assert.equal(host.revision,1);assert.ok(transport.terminated);
 await assert.rejects(host.advance(1),/crashed/);
});

test('closing host rejects pending work and ignores late replies',async()=>{
 const transport=new FakeWorker(),host=new SimulationWorker({worker:transport,session:'test'}),{state,worldInput}=fixture();
 const pending=host.init({state,worldInput});host.close();
 await assert.rejects(pending,/closed/);transport.respond();
 assert.equal(host.state,null);assert.ok(transport.terminated);
});


test('malformed or absent history deltas fail closed without committing revision',async()=>{
 for(const history of [undefined,{changes:{daily:{set:{},remove:['999999'],order:[]}},order:['daily','monthly','annual']}]){
  const transport=new FakeWorker(),host=new SimulationWorker({worker:transport,session:'test'}),{state,worldInput}=fixture();
  const init=host.init({state,worldInput});transport.respond();const confirmed=(await init).state;
  const pending=host.advance(1);
  const message=transport.queue.shift(),data=structuredClone(transport.runtime.handle(message));
  if(history===undefined)delete data.historyDelta;else data.historyDelta=history;
  transport.events.get('message')({data});
  await assert.rejects(pending,/history delta/);
  assert.equal(host.state,confirmed);assert.equal(host.revision,0);assert.ok(transport.terminated);
 }
});

test('corrupted command receipt fails closed; no optimistic or uncertain revision committed',async()=>{
 const transport=new FakeWorker(),host=new SimulationWorker({worker:transport,session:'test'}),{state,worldInput}=fixture();
 const init=host.init({state,worldInput});transport.respond();const confirmed=(await init).state;
 const input={type:'set-economic-plan',townId:state.settlements[0].id,foodDays:21};
 const pending=host.command(input);
 const message=transport.queue.shift(),data=structuredClone(transport.runtime.handle(message));
 assert.ok(data.receipt);
 data.receipt.day++;
 transport.events.get('message')({data});
 await assert.rejects(pending,/command receipt/);
 assert.equal(host.revision,0);assert.equal(host.state,confirmed);assert.ok(transport.terminated);
});
