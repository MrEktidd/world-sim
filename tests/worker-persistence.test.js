import test from 'node:test';
import assert from 'node:assert/strict';
import {Campaign} from '../src/game-ui/campaign.js';

const deferred=()=>{
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
};
function fixture(){
 const nodes=new Map(['pause','simulation-worker-enabled','simulation-worker-status'].map(id=>[id,
  {disabled:false,checked:id==='simulation-worker-enabled',textContent:'',dataset:{}}]));
 const previous=globalThis.document;
 globalThis.document={getElementById:id=>nodes.get(id)};
 const app=Object.create(Campaign.prototype);
 app.clock={last:1,pause(){this.last=null;}};
 app.workerPhase='running';
 app.refreshNationalPlanning=()=>{};
 app.api={toast:()=>{}};
 return {app,nodes,cleanup(){globalThis.document=previous;}};
}
const turn=()=>new Promise(resolve=>setImmediate(resolve));

test('worker save holds edit and resume lock through the acknowledged day AND the subsequent write',async()=>{
 const {app,nodes,cleanup}=fixture();
 try{
  const ack=deferred(),save=deferred();
  let terminated=0,writes=0;
  app.worker={close(){terminated++;}};app.workerPending=ack.promise;
  const pending=app.persist(async()=>{writes++;await save.promise;});
  assert.equal(app.persistenceLock,true);
  assert.equal(nodes.get('pause').disabled,true);
  assert.equal(app.editAllowed(),false);
  assert.equal(writes,0);
  ack.resolve();
  await turn();
  assert.equal(terminated,1);assert.equal(writes,1);
  assert.equal(app.worker,null);
  assert.equal(nodes.get('pause').disabled,true,'ACK does not release persistence lock');
  assert.equal(app.editAllowed(),false,'no edits while persistence is writing');
  await assert.rejects(app.persist(()=>{throw Error('duplicate executed');}),/already in progress/);
  save.resolve();await pending;
  assert.equal(app.persistenceLock,false);
  assert.equal(nodes.get('pause').disabled,false);
  assert.equal(app.editAllowed(),true);
 }finally{cleanup();}
});

test('ordinary save does not pause the normal clock; close locks it and failed writes release the lock',async()=>{
 const {app,nodes,cleanup}=fixture();
 try{
  const normal=deferred();
  const task=app.persist(()=>normal.promise);
  assert.equal(app.clock.last,1);
  assert.equal(app.persistenceLock,false);
  normal.resolve();await task;
  const close=deferred();
  const pending=app.persist(()=>close.promise,{close:true});
  assert.equal(app.clock.last,null);
  assert.equal(nodes.get('pause').disabled,true);
  assert.equal(app.editAllowed(),false);
  close.reject(Error('write failed'));
  await assert.rejects(pending,/write failed/);
  assert.equal(app.persistenceLock,false);
  assert.equal(app.persistenceTask,null);
  assert.equal(nodes.get('pause').disabled,false);
  assert.equal(app.editAllowed(),true);
 }finally{cleanup();}
});
