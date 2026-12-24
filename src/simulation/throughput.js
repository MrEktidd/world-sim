// Throughput is measured in recipe lots. Ledgers quote physical limits and
// commit inventory and reserve changes only for completed, funded lots.
export const lotEpsilon=1e-9;

export function productiveRate(baseRate,{technology=1,equipment=1,access=1}={}){
 return baseRate*technology*equipment*access;
}

export function wholeLots(potential,limit=Infinity){
 return Math.min(limit,Math.floor(potential+lotEpsilon));
}

export function planThroughput({capacity=Infinity,rate,hours,progress=0,limits={}}){
 let limit=capacity,bottleneck='capacity';
 for(const [name,available] of Object.entries(limits)){
  if(available<limit){limit=available;bottleneck=name;}
 }
 const potential=progress+hours*rate;
 const accrued=Math.min(limit,potential);
 const lots=wholeLots(accrued);
 return {potential,lots,progress:Math.max(0,accrued-lots),
  hours:rate<=0?0:accrued===potential?hours:Math.min(hours,Math.max(0,accrued-progress)/rate),
  bottleneck:limit<=potential?bottleneck:'labour'};
}
