import {compactEconomicHistory} from './economic-history.js';

const periods={daily:1,weekly:7,monthly:30,seasonal:90,annual:360};
export const daysPerMonth=periods.monthly;
export const monthsPerYear=periods.annual/daysPerMonth;
export const isMonthBoundary=day=>day%daysPerMonth===0;
export const calendar=day=>({
 year:1+Math.floor(day/periods.annual),
 month:1+Math.floor(day%periods.annual/daysPerMonth),
 day:1+day%daysPerMonth
});
export function advance(state,days,systems={},stopAfterDay){
 if(!state.playerId||!Number.isSafeInteger(days)||days<0||!Number.isSafeInteger(state.day+days))
  throw Error('Invalid campaign advancement.');
 const schedule=Object.entries(periods).filter(([name])=>systems[name]);
 let next=state;
 for(let i=0;i<days;i++){
  next={...next,day:next.day+1};
  if(schedule.length&&next.economicHistory&&isMonthBoundary(next.day))
   next.economicHistory=compactEconomicHistory(next.economicHistory,next.day);
  for(const [name,interval] of schedule)if(next.day%interval===0)next=systems[name](next);
  if(stopAfterDay?.(next))break;
 }
 if(next.economicHistory&&Math.floor(next.day/daysPerMonth)!==Math.floor(state.day/daysPerMonth)){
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
