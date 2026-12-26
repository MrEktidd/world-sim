import {daysPerMonth,monthsPerYear} from '../simulation/clock.js';
import {maxResearchWorkers,workforceSummary} from '../simulation/economy.js';
import {projectedResearchForCrew} from '../simulation/research.js';

export function durationLabel(days){
 const yearLength=daysPerMonth*monthsPerYear;
 const years=Math.floor(days/yearLength),months=Math.floor(days%yearLength/daysPerMonth),extra=days%daysPerMonth;
 const parts=[[years,'yr'],[months,'mo'],[extra,'d']].filter(([n])=>n>0).map(([n,unit])=>n+' '+unit);
 return parts.join(' ')||'0 d';
}

// A same-town switch can reuse the existing crew; it cannot borrow workers
// from another settlement or displace people assigned to another job.
export function researchCrewPlan(state,live,d,town,count){
 if(!town)return null;
 const free=workforceSummary(state,town).unassigned;
 const reusable=live.project&&!live.project.paused&&live.project.settlementId===town.id?live.workers:0;
 const valid=Number.isInteger(count)&&count>=1&&count<=maxResearchWorkers;
 const needed=valid?Math.max(0,count-free-reusable):0;
 const remaining=Math.max(0,d.rp-(live.points[d.id]?.rp??0));
 const rate=valid?projectedResearchForCrew(live.nation,count,town):0;
 return {valid,needed,free,reusable,after:valid?free+reusable-count:free,rate,
  days:rate?Math.ceil(remaining/rate):null,canStart:valid&&needed===0};
}
