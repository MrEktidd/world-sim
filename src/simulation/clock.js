import {compactEconomicHistory} from './economic-history.js';

export const calendar=day=>({
 year:1+Math.floor(day/360),month:1+Math.floor(day%360/30),day:1+day%30
});
const periods={daily:1,weekly:7,monthly:30,seasonal:90,annual:360};
export function advance(state,days,systems={}){
 if(!state.playerId||!Number.isSafeInteger(days)||days<0||!Number.isSafeInteger(state.day+days))
  throw Error('Invalid campaign advancement.');
 const schedule=Object.entries(periods).filter(([name])=>systems[name]);
 let next=state;
 for(let i=0;i<days;i++){
  next={...next,day:next.day+1};
  if(schedule.length&&next.economicHistory&&next.day%30===0)
   next.economicHistory=compactEconomicHistory(next.economicHistory,next.day);
  for(const [name,interval] of schedule)if(next.day%interval===0)next=systems[name](next);
 }
 if(next.economicHistory&&Math.floor(next.day/30)!==Math.floor(state.day/30)){
  const history=compactEconomicHistory(next.economicHistory,next.day);
  if(history!==next.economicHistory)next={...next,economicHistory:history};
 }
 return next;
}

// Monotonic elapsed time only. Drop stalls instead of simulating offline time.
export class Clock {
 constructor(millisecondsPerDay){
  if(!Number.isFinite(millisecondsPerDay)||millisecondsPerDay<10)throw Error('Invalid day duration.');
  this.duration=millisecondsPerDay;
  this.speed=1;
  this.partial=0;
  this.pause();
 }
 pause(){this.last=null;}
 resume(now){this.last=now;}
 setSpeed(speed){
  if(![1,2,5,10].includes(speed))throw Error('Invalid speed.');
  this.speed=speed;
 }
 poll(now){
  if(this.last===null)return 0;
  const elapsed=now-this.last;
  this.last=now;
  if(elapsed<0||elapsed>2000)return 0;
  this.partial+=elapsed*this.speed;
  const ticks=Math.floor(this.partial/this.duration);
  this.partial%=this.duration;
  return Math.min(30,ticks);
 }
}
