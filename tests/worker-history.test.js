import test from 'node:test';
import assert from 'node:assert/strict';
import {historyDelta,applyHistoryDelta} from '../src/simulation/worker-history.js';
import {compactEconomicHistory,emptyEconomicHistory,recordEconomicTransactions,validEconomicHistory} from '../src/simulation/economic-history.js';

const key=JSON.stringify(['nation','town','stone','production']);
const bucket=amount=>({[key]:amount});
const transfer=(before,after,day)=>applyHistoryDelta(before,structuredClone(historyDelta(before,after)),day);

test('append and same-day replacement preserve history exactly and retain old bucket references',()=>{
 const one=bucket(3),prior={daily:{10:one},monthly:{},annual:{}};
 const next={...prior,daily:{...prior.daily,11:bucket(6)}};
 const received=transfer(prior,next,11);
 assert.deepEqual(received,next);assert.equal(received.daily[10],one);
 assert.equal(received.monthly,prior.monthly);assert.equal(received.annual,prior.annual);
 assert.equal(JSON.stringify(received),JSON.stringify(next));
 const replacement={...next,daily:{...next.daily,11:bucket(8)}};
 const replaced=transfer(received,replacement,11);
 assert.deepEqual(replaced,replacement);assert.equal(replaced.daily[10],one);
 assert.equal(transfer(replaced,replaced,11),replaced);
});

test('period compaction removes expired daily and monthly buckets, merging monthly/annual totals exactly',()=>{
 const prior={daily:{0:bucket(3),60:bucket(6),89:bucket(9)},monthly:{},annual:{}};
 const compacted=compactEconomicHistory(prior,90);
 const received=transfer(prior,compacted,90);
 assert.deepEqual(received,compacted);assert.equal(received.daily[60],prior.daily[60]);
 assert.equal(received.annual,prior.annual);assert.equal(received.monthly[0][key],3);
 assert.equal(Object.hasOwn(received.daily,'0'),false);assert.ok(validEconomicHistory(received,90));
 const old={daily:{690:bucket(7),719:bucket(9)},monthly:{0:bucket(2),1:bucket(3),20:bucket(4)},annual:{}};
 const year=compactEconomicHistory(old,720);
 const result=transfer(old,year,720);
 assert.equal(JSON.stringify(result),JSON.stringify(year));
 assert.equal(result.annual[0][key],2);
 assert.equal(Object.hasOwn(result.monthly,'0'),false);
 assert.equal(result.monthly[1],old.monthly[1]);
 assert.ok(validEconomicHistory(result,720));
});

test('explicit ordering, deletion and touched bucket validation reject malformed deltas',()=>{
 const prior={annual:{},daily:{10:bucket(3)},monthly:{}};
 const next={daily:{10:prior.daily[10],11:bucket(1)},monthly:prior.monthly,annual:prior.annual};
 assert.equal(JSON.stringify(transfer(prior,next,11)),JSON.stringify(next));
 const valid=historyDelta(prior,next);
 for(const mutate of [
  x=>delete x.order,
  x=>x.changes.daily.remove.push('999'),
  x=>x.changes.daily.order.push('10'),
  x=>x.changes.daily.set['__proto__']=bucket(1),
  x=>x.changes.daily.set[11][key]=-1,
  x=>delete x.changes.daily.set[11]
 ]){
  const malformed=structuredClone(valid);mutate(malformed);
  // Assigning __proto__ via ordinary assignment changes only the prototype;
  // force an enumerable hostile field for real wire data instead.
  if(Object.getPrototypeOf(malformed.changes.daily.set)!==Object.prototype)
   Object.defineProperty(malformed.changes.daily.set,'__proto__',{value:bucket(1),enumerable:true});
  assert.throws(()=>applyHistoryDelta(prior,malformed,11),/history delta/);
 }
});
