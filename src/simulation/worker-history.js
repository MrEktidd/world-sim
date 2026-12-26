// Lossless transport only. The simulation remains the sole writer of
// economic history; existing period compaction and reporting are unchanged.
import {validEconomicHistory} from './economic-history.js';
const tiers=['daily','monthly','annual'];
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const sameKeys=(value,keys)=>record(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const validPeriod=value=>typeof value==='string'&&/^(0|[1-9]\d*)$/.test(value)&&Number.isSafeInteger(Number(value));
const check=(condition)=>{if(!condition)throw Error('Invalid simulation history delta.');};

// Current economic history uses exactly these tiers. Preserve any older
// accepted unexpected fields losslessly rather than trying to interpret them.
export function historyDelta(before,after){
 if(before===after)return null;
 if(!sameKeys(before,tiers)||!sameKeys(after,tiers))return {replace:after};
 const changes={};
 for(const tier of tiers){
  const prior=before[tier],next=after[tier];
  if(prior===next)continue;
  changes[tier]={
   set:Object.fromEntries(Object.entries(next).filter(([period,rows])=>prior[period]!==rows)),
   remove:Object.keys(prior).filter(period=>!Object.hasOwn(next,period)),
   order:Object.keys(next)
  };
 }
 // Explicit order preserves JSON byte parity, even for future period keys
 // beyond JavaScript's integer-index range. Keep bucket rows intact.
 return {changes,order:Object.keys(after)};
}

export function applyHistoryDelta(before,delta,day){
 if(delta===null)return before;
 if(sameKeys(delta,['replace'])){
  check(validEconomicHistory(delta.replace,day));
  return delta.replace;
 }
 check(sameKeys(delta,['changes','order'])&&sameKeys(before,tiers)&&record(delta.changes)&&Array.isArray(delta.order));
 check(delta.order.length===tiers.length&&new Set(delta.order).size===tiers.length&&delta.order.every(tier=>tiers.includes(tier)));
 check(Object.keys(delta.changes).every(tier=>tiers.includes(tier)));
 const partial={daily:{},monthly:{},annual:{}},next={};
 for(const tier of delta.order){
  const prior=before[tier],change=delta.changes[tier];
  if(!Object.hasOwn(delta.changes,tier)){next[tier]=prior;continue;}
  check(sameKeys(change,['set','remove','order'])&&record(change.set)&&Array.isArray(change.remove)&&Array.isArray(change.order));
  const add=Object.keys(change.set),remove=new Set(change.remove),order=new Set(change.order);
  check(add.every(validPeriod)&&change.remove.every(validPeriod)&&change.order.every(validPeriod));
  check(remove.size===change.remove.length&&order.size===change.order.length);
  check([...remove].every(period=>Object.hasOwn(prior,period)&&!Object.hasOwn(change.set,period)));
  const expected=new Set([...Object.keys(prior).filter(period=>!remove.has(period)),...add]);
  check(order.size===expected.size&&[...order].every(period=>expected.has(period)));
  partial[tier]=change.set;
  next[tier]=Object.fromEntries(change.order.map(period=>[period,Object.hasOwn(change.set,period)?change.set[period]:prior[period]]));
 }
 // Validate just newly transmitted buckets with the authoritative validator,
 // instead of reparsing every retained transaction on every UI update.
 check(validEconomicHistory(partial,day));
 return next;
}
