import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {SimulationWorker} from '../src/simulation/worker-host.js';
import {workerWorldInput} from '../src/projects/worker-world.js';

export async function createNodeWorkerClient(state,record){
 const native=new Worker(new URL('./simulation-worker-thread.mjs',import.meta.url),{type:'module'});
 let terminated;
 const adapter={
  addEventListener(event,callback){
   if(event==='message')native.on('message',data=>callback({data}));
   else native.on(event,error=>callback({message:error?.message,preventDefault(){}}));
  },
  postMessage(message){native.postMessage(message);},
  terminate(){terminated??=native.terminate();return terminated;}
 };
 const host=new SimulationWorker({worker:adapter});
 try{
  const ready=await host.init({state,worldInput:workerWorldInput(record)});
  assert.deepEqual(ready.state,state,'Worker init reconstruction must preserve the exact saved state');
 }catch(error){host.close();await terminated;throw error;}
 return {
  advance:(days,options={foodCrisis:false})=>host.advance(days,options),
  command:(input,options)=>host.command(input,options),
  snapshot:()=>host.snapshot(),
  async close(){host.close();await terminated;}
 };
}
