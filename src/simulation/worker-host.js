import {applyHistoryDelta} from './worker-history.js';
import {commandReceipt} from './worker-command.js';

// A single authoritative simulation session. The main thread owns only a
// committed mirror and never replays an uncertain command automatically.
export class SimulationWorker {
 constructor({worker,session=globalThis.crypto?.randomUUID?.()??'simulation-'+Date.now()+'-'+Math.random(),timeoutMs=120000}={}){
  this.worker=worker??new Worker(new URL('./simulation-worker.js',import.meta.url),{type:'module'});
  this.session=session;this.timeoutMs=timeoutMs;this.revision=0;this.state=null;
  this.nextId=1;this.pending=null;this.failed=null;this.closed=false;
  this.worker.addEventListener('message',event=>this.receive(event.data));
  this.worker.addEventListener('error',event=>{event.preventDefault?.();this.fail(Error(event.message||'Simulation worker failed.'));});
  this.worker.addEventListener('messageerror',()=>this.fail(Error('Simulation worker message could not be decoded.')));
 }
 get busy(){return !!this.pending;}
 request(type,fields={}){
  if(this.closed||this.failed)return Promise.reject(this.failed??Error('Simulation worker closed.'));
  if(this.pending)return Promise.reject(Error('Simulation worker already processing a request.'));
  if(type!=='init'&&!this.state)return Promise.reject(Error('Simulation worker not initialized.'));
  const id=this.nextId++,revision=this.revision;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>this.fail(Error('Simulation worker timed out; last confirmed state retained.')),this.timeoutMs);
   this.pending={id,type,revision,resolve,reject,timer,commandType:fields.input?.type,commandAction:fields.input?.action};
   try{this.worker.postMessage({session:this.session,id,type,revision,...fields});}
   catch(error){this.fail(error);}
  });
 }
 receive(message){
  const pending=this.pending;
  if(!pending||this.closed||message?.session!==this.session||message.id!==pending.id)return;
  if(message.error){
   if(message.revision!==pending.revision)return this.fail(Error('Uncertain simulation revision.'));
   clearTimeout(pending.timer);this.pending=null;
   pending.reject(Error(message.error));return;
  }
  const full=pending.type==='init'||pending.type==='snapshot';
  const expected=pending.revision+(full?0:1);
  if(message.revision!==expected||full&&!message.state||!full&&(!message.patch||!Array.isArray(message.remove)))
   return this.fail(Error('Invalid simulation worker response.'));
  let next;
  try{
   if(full)next=message.state;
   else {
    if(!Object.hasOwn(message,'historyDelta')||Object.hasOwn(message.patch,'economicHistory')||message.remove.includes('economicHistory'))
     throw Error('Missing or conflicting simulation history delta.');
    next={...this.state,...message.patch};
    for(const key of message.remove)delete next[key];
    next.economicHistory=applyHistoryDelta(this.state.economicHistory,message.historyDelta,next.day);
   }
   if(pending.type==='command'){
    const receipt=commandReceipt(this.state,next,{type:pending.commandType,action:pending.commandAction});
    if(JSON.stringify(message.receipt)!==JSON.stringify(receipt))
     throw Error('Invalid simulation command receipt.');
   }
  }catch(error){return this.fail(error);}
  clearTimeout(pending.timer);this.pending=null;
  this.revision=message.revision;this.state=next;
  pending.resolve({...message,state:this.state});
 }
 fail(error){
  if(this.closed||this.failed)return;
  this.failed=error instanceof Error?error:Error(String(error));
  const pending=this.pending;this.pending=null;
  this.worker.terminate();
  if(pending){clearTimeout(pending.timer);pending.reject(this.failed);}
 }
 init({state,worldInput}){return this.request('init',{state,worldInput});}
 advance(days,{foodCrisis=false}={}){return this.request('advance',{days,foodCrisis});}
 command(input,{expectedTarget}={}){return this.request('command',{input,expectedTarget});}
 snapshot(){return this.request('snapshot');}
 close(){
  if(this.closed)return;
  this.closed=true;this.worker.terminate();
  const pending=this.pending;this.pending=null;
  if(pending){clearTimeout(pending.timer);pending.reject(Error('Simulation worker closed.'));}
 }
}
