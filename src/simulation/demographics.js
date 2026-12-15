import {ageBands} from '../definitions/scenarios.js';

export const MAX_AGE=120;
export const cohortTotal=cohorts=>Object.values(cohorts).reduce((sum,count)=>sum+count,0);
export function validCohorts(cohorts){
 return cohorts&&typeof cohorts==='object'&&!Array.isArray(cohorts)&&
  Object.entries(cohorts).every(([age,count])=>/^(0|[1-9]\d*)$/.test(age)&&Number(age)<=MAX_AGE&&
   Number.isSafeInteger(count)&&count>0)&&Number.isSafeInteger(cohortTotal(cohorts));
}

export function seedCohorts(population,weights){
 const weight=weights.reduce((sum,n)=>sum+n,0);
 const shares=weights.map((n,i)=>{
  const quota=population*n/weight;
  return {i,count:Math.floor(quota),fraction:quota%1};
 });
 let left=population-shares.reduce((sum,band)=>sum+band.count,0);
 for(const band of [...shares].sort((a,b)=>b.fraction-a.fraction||a.i-b.i)){
  if(left--<=0)break;
  band.count++;
 }
 const cohorts={};
 for(const {i,count} of shares){
  const {min,max}=ageBands[i],span=max-min+1;
  for(let age=min;age<=max;age++){
   const index=age-min;
   const residents=Math.floor(count*(index+1)/span)-Math.floor(count*index/span);
   if(residents)cohorts[age]=residents;
  }
 }
 return cohorts;
}

export function aggregateCohorts(settlements){
 const total={};
 for(const town of settlements)for(const [age,count] of Object.entries(town.cohorts))
  total[age]=(total[age]??0)+count;
 return total;
}
export function eligibleWorkers(cohorts,policy){
 const minimum=Math.max(policy.minimumAge,policy.schoolLeavingAge);
 return Object.entries(cohorts).reduce((sum,[age,count])=>sum+(Number(age)>=minimum&&Number(age)<policy.retirementAge?count:0),0);
}
export function demographicBreakdown(cohorts){
 return ageBands.map(({name,min,max},i)=>{
  const upper=i===ageBands.length-1?MAX_AGE:max;
  const count=Object.entries(cohorts).reduce((sum,[age,n])=>sum+(Number(age)>=min&&Number(age)<=upper?n:0),0);
  return {name,range:i===ageBands.length-1?min+'+':min+'–'+upper,count};
 });
}
