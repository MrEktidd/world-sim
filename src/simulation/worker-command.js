// Shared authoritative command execution for both simulation hosts. A
// receipt is a description of what the command actually committed, never
// a prediction based on the clicked target or guessed next entity ID.
import {command} from './engine.js';
import {validateCommandTarget} from './worker-command-guard.js';

const dispatchActions=new Set(['scout','expedition','trade','gift','exchange','charter-exchange']);

export function commandReceipt(state,next,input){
 const receipt={day:next.day,type:input.type,...(input.action!==undefined?{action:input.action}:{} )};
 // Events have no persisted event ID. Their append index is a receipt
 // locator within this committed revision, not another simulation key.
 const count=state?.events?.length??0,events=next.events??[];
 if(events.length>count){
  const eventIndex=events.length-1,event=events[eventIndex];
  Object.assign(receipt,{event,eventIndex,...(event.entityId!==undefined?{entityId:event.entityId}:{})});
 }
 if(input.type==='council'&&dispatchActions.has(input.action)){
  const before=state.council?.missions??[],after=next.council?.missions??[];
  const action=['exchange','charter-exchange'].includes(input.action)?'trade':input.action;
  if(after.length===before.length+1&&after.at(-1)?.action===action){
   const missionIndex=after.length-1,mission=after[missionIndex];
   Object.assign(receipt,{mission,missionIndex});
  }
 }
 return receipt;
}

export function executeSimulationCommand(state,input,world,expectedTarget){
 validateCommandTarget(state,input,expectedTarget);
 const next=command(state,input,world);
 return {state:next,receipt:commandReceipt(state,next,input)};
}
