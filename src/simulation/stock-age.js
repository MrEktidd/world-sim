import {perishability} from '../definitions/perishability.js';
import {quantityTicks,quantityFromTicks} from './quantity.js';

export function combineAges(left,right){
 if(!right?.length)return left;
 if(!left?.length)return right;
 return normalizeAges([...left,...right]);
}

function normalizeAges(rows){
 rows.sort((a,b)=>a.born-b.born||a.expiry-b.expiry);
 const merged=[];
 for(const row of rows){
  const last=merged.at(-1);
  if(last?.born===row.born&&last.expiry===row.expiry)merged[merged.length-1]={...last,ticks:last.ticks+row.ticks};
  else merged.push(row);
 }
 return merged;
}

export function splitAges(ages,id,amount){
 if(!ages?.length)return {taken:undefined,left:undefined};
 let remaining=quantityTicks(id,amount);
 const taken=[],left=[];
 for(const row of ages){
  const pull=Math.min(remaining,row.ticks);
  if(pull)taken.push({...row,ticks:pull});
  if(row.ticks>pull)left.push({...row,ticks:row.ticks-pull});
  remaining-=pull;
 }
 return {taken:taken.length?taken:undefined,left:left.length?left:undefined};
}

export function withAges(inventory,id,ages){
 if(inventory.ages?.[id]===ages)return inventory;
 const stocks={...inventory.ages},next={...inventory};
 if(ages?.length)stocks[id]=ages;
 else delete stocks[id];
 if(Object.keys(stocks).length)next.ages=stocks;
 else delete next.ages;
 return next;
}

export function validAges(id,rows,total,day=Infinity){
 if(rows===undefined)return true;
 if(!perishability.has(id)||!Array.isArray(rows)||!rows.length)return false;
 let available=quantityTicks(id,total),prior;
 for(const row of rows){
  if(!row||!Number.isSafeInteger(row.born)||row.born<0||row.born>day||
   !Number.isFinite(row.expiry)||row.expiry>Number.MAX_SAFE_INTEGER||row.expiry<=row.born||
   !Number.isSafeInteger(row.ticks)||row.ticks<1||row.ticks>available||
   prior&&(prior.born>row.born||prior.born===row.born&&prior.expiry>=row.expiry))return false;
  available-=row.ticks;prior=row;
 }
 return true;
}

export function ageQuantity(id,ages){
 return quantityFromTicks(id,ages?.reduce((sum,row)=>sum+row.ticks,0)??0);
}


// Shelf-life multipliers slow future aging; they do not reverse age already
// accumulated. Fractional expiry avoids gaining free freshness on round trips.
export function moveAges(id,ages,amount,day,sourceRate=1,destinationRate=1){
 const life=perishability.get(id);
 if(!life)return ages;
 const undated=quantityTicks(id,amount)-quantityTicks(id,ageQuantity(id,ages));
 let next=ages;
 if(sourceRate!==destinationRate&&ages?.length){
  next=ages.map(row=>row.expiry<=day?row:{
   ...row,expiry:day+(row.expiry-day)*destinationRate/sourceRate
  });
  // Previously expired rows can share a birth day with surviving rows.
  next=normalizeAges(next);
 }
 return undated>0?combineAges(next,[{born:day,expiry:day+life*destinationRate,ticks:undated}]):next;
}

// Spoilage is processed before unloading on the arrival day. Any part of an
// old save that has not yet been dated is not treated as already spoiled.
export function arrivingQuantity(id,amount,ages,arrivalDay){
 if(!ages?.length)return amount;
 const expired=ages.reduce((ticks,row)=>ticks+(row.expiry<=arrivalDay?row.ticks:0),0);
 return quantityFromTicks(id,Math.max(0,quantityTicks(id,amount)-expired));
}
