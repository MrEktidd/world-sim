import {advanceCampaign,restore} from './engine.js';
import {executeSimulationCommand} from './worker-command.js';
import {foodCrisisMonitor} from './food-security.js';
import {historyDelta} from './worker-history.js';
import {createWorkerWorld} from '../projects/worker-world.js';

const MAX_DAYS=30;
const changed=(before,after)=>Object.fromEntries(
 Object.entries(after).filter(([key,value])=>key!=='economicHistory'&&before[key]!==value)
);
const removed=(before,after)=>Object.keys(before).filter(key=>!Object.hasOwn(after,key));

export function createWorkerRuntime(){
 let session=null,state=null,world=null,revision=0,monitor=foodCrisisMonitor(),warningEnabled=false;
 const response=(id,fields)=>({session,id,revision,...fields});
 return {
  handle(message){
   const {session:incoming,id,type}=message??{};
   try{
    if(!Number.isSafeInteger(id)||id<1||typeof incoming!=='string'||!incoming)throw Error('Invalid simulation request.');
    if(type==='init'){
     if(state)throw Error('Simulation session already initialized.');
     const nextWorld=createWorkerWorld(message.worldInput,message.state);
     const nextState=restore(message.state,nextWorld);
     session=incoming;world=nextWorld;state=nextState;
     return response(id,{state,alerts:[]});
    }
    if(!state||session!==incoming)throw Error('Simulation session unavailable.');
    if(message.revision!==revision)throw Error('Stale simulation revision.');
    if(type==='snapshot')return response(id,{state,alerts:[]});
    const before=state;
    let alerts=[],next,receipt;
    if(type==='command')({state:next,receipt}=executeSimulationCommand(state,message.input,world,message.expectedTarget));
    else if(type==='advance'){
     const {days,foodCrisis=false}=message;
     if(!Number.isSafeInteger(days)||days<1||days>MAX_DAYS)throw Error('Invalid simulation day batch.');
     if(warningEnabled!==!!foodCrisis){monitor=foodCrisisMonitor();warningEnabled=!!foodCrisis;}
     const stopAfterDay=warningEnabled?value=>(alerts=monitor(value,world.radius)).length>0:undefined;
     next=advanceCampaign(state,days,world,{stopAfterDay});
    }else throw Error('Unknown simulation request.');
    const patch=changed(before,next),remove=removed(before,next),history=historyDelta(before.economicHistory,next.economicHistory);
    if(!Number.isSafeInteger(revision+1))throw Error('Simulation revision exhausted.');
    revision++;state=next;
    return response(id,{patch,remove,historyDelta:history,alerts,...(receipt?{receipt}:{})});
   }catch(error){
    return {session:incoming,id,revision,error:error?.message??String(error)};
   }
  }
 };
}
