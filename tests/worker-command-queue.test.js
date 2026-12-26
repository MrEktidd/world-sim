import test from 'node:test';
import assert from 'node:assert/strict';
import {Campaign} from '../src/game-ui/campaign.js';

const deferred=()=>{
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const prior=globalThis.document;
 const nodes=new Map(['pause','simulation-worker-enabled','simulation-worker-status'].map(id=>[id,
  {disabled:false,checked:id==='simulation-worker-enabled',textContent:'',dataset:{}}]));
 globalThis.document={hidden:false,getElementById:id=>nodes.get(id)};
 const app=Object.create(Campaign.prototype);
 const calls=[],toasts=[],paints=[],advance=deferred(),commands=[];
 app.state={playerId:'p',day:0};app.record={world:{radius:100}};
 app.clock={last:1,poll:()=>1,pause(){this.last=null;}};
 app.workerDebt=0;app.workerPhase='running';
 app.refreshNationalPlanning=()=>{};
 app.foodAlert={enabled:()=>false,close(){}};
 app.gamebar={reset(){}};
 app.api={toast:text=>toasts.push(text)};
 app.applyAdvance=()=>paints.push(['advance',app.state.day]);
 app.publishCommand=(input,receipt)=>paints.push(['command',input.type,receipt.day]);
 const host=app.worker={
  failed:null,
  advance(days){calls.push(['advance',days]);return advance.promise;},
  command(input,options){calls.push(['command',input,options]);const pending=deferred();commands.push(pending);return pending.promise;},
  close(){calls.push(['close']);}
 };
 return {app,nodes,host,calls,toasts,paints,advance,commands,cleanup(){globalThis.document=prior;}};
}

test('accepted live command waits for current day, beats further days, and drains through save/close barrier',async()=>{
 const {app,nodes,calls,paints,advance,commands,cleanup}=fixture();
 try{
  app.tick();
  const input={type:'assign-workers',holderId:'farm',workers:2},expectedTarget={workers:1};
  const receipt=app.executeCommand(input,{expectedTarget});
  input.workers=99;expectedTarget.workers=99;
  assert.equal(await app.economic({type:'assign-workers',holderId:'farm',workers:3}),false);
  assert.deepEqual(calls,[['advance',1]]);
  assert.equal(app.state.day,0,'no optimistic state change');
  let durable=null;const write=deferred();
  const save=app.persist(async()=>{durable=app.state;await write.promise;},{close:true});
  assert.equal(nodes.get('pause').disabled,true);
  assert.equal(commands.length,0);
  advance.resolve({state:{playerId:'p',day:1}});
  await turn();
  assert.deepEqual(calls,[['advance',1],['command',{type:'assign-workers',holderId:'farm',workers:2},{expectedTarget:{workers:1}}]]);
  assert.equal(durable,null,'save waits for the accepted command as well as the day');
  commands[0].resolve({state:{playerId:'p',day:1,assigned:2},receipt:{type:'assign-workers',day:1}});
  assert.deepEqual(await receipt,{type:'assign-workers',day:1});
  await turn();
  assert.deepEqual(paints,[['advance',1],['command','assign-workers',1]]);
  assert.deepEqual(durable,{playerId:'p',day:1,assigned:2});
  assert.equal(nodes.get('pause').disabled,true,'save lock persists after drain');
  assert.deepEqual(calls.at(-1),['close']);
  write.resolve();await save;
  assert.equal(nodes.get('pause').disabled,false);
  assert.equal(app.worker,null);
 }finally{cleanup();}
});

test('domain refusal leaves worker running and terminal failure stops without optimistic mutation or replay',async()=>{
 const {app,host,calls,commands,toasts,cleanup}=fixture();
 try{
  const refused=app.economic({type:'test-invalid'});
  commands[0].reject(Error('Displayed order changed'));
  assert.equal(await refused,false);
  await turn();
  assert.equal(app.worker,host);
  assert.equal(app.state.day,0);
  assert.equal(app.workerCommand,null);
  const second=app.dispatchEconomic({type:'council',action:'scout'});
  commands[1].resolve({state:{playerId:'p',day:0,scouted:true},receipt:{type:'council',day:0,mission:{action:'scout'}}});
  assert.deepEqual(await second,{type:'council',day:0,mission:{action:'scout'}});
  await turn();
  const failed=app.economic({type:'test-terminal'});
  host.failed=Error('Worker gone');
  commands[2].reject(host.failed);
  assert.equal(await failed,false);
  await turn();
  assert.equal(app.worker,null);
  assert.equal(app.workerPhase,'error');
  assert.deepEqual(app.state,{playerId:'p',day:0,scouted:true});
  assert.equal(calls.filter(c=>c[0]==='command').length,3);
  assert.ok(toasts.some(t=>t.includes('Last acknowledged day retained')));
 }finally{cleanup();}
});

test('pause drains a command already submitted to the worker; stale ACK after disposal cannot affect another campaign',async()=>{
 const {app,calls,commands,cleanup}=fixture();
 try{
  const result=app.geographic({type:'place-entity'});
  const pause=app.pause();
  assert.equal(app.workerBusy,true);
  commands[0].resolve({state:{playerId:'p',day:0,placed:true},receipt:{day:0,type:'place-entity',entityId:'new-site'}});
  assert.equal(await result,'new-site');
  await pause;
  assert.equal(app.worker,null);
  assert.deepEqual(calls.at(-1),['close']);
  const oldWorker=app.worker={command(input,options){const pending=deferred();commands.push(pending);return pending.promise;},close(){}};
  app.clock={last:1,pause(){this.last=null;}};
  const stale=app.economic({type:'old-command'});
  app.close();app.state={playerId:'other',day:0};
  assert.equal(await stale,false);
  commands[1].resolve({state:{playerId:'p',day:99},receipt:{day:99}});
  await turn();
  assert.deepEqual(app.state,{playerId:'other',day:0});
  assert.notEqual(app.worker,oldWorker);
 }finally{cleanup();}
});
