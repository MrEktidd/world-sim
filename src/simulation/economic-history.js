import {validRequester} from './inventory.js';
import {addQuantity,validInventoryQuantity} from './quantity.js';

export const RECENT_TRANSACTIONS=128;
const DAYS_PER_MONTH=30;
const MONTHS_PER_YEAR=12;
const MONTHS_RETAINED=24;
const DAYS_RETAINED_MONTHS=3;
const activityKinds=new Set(['initialization','production','consumption','loss','distributed-in','distributed-out','imported','exported']);
const operations=new Map([
 ['deposit',new Set(['initialization','production'])],
 ['withdraw',new Set(['consumption','loss'])],
 ['transfer',new Set(['distribution'])],
 ['delivery',new Set(['distribution'])],
 ['reserve',new Set(['reservation'])],
 ['release',new Set(['reservation'])],
 ['consume-reservation',new Set(['consumption','loss'])]
]);
export const emptyEconomicHistory=()=>({daily:{},monthly:{},annual:{}});
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const nonnegative=value=>Number.isSafeInteger(value)&&value>=0;
const reference=value=>typeof value==='string'&&value.length>0&&value.length<=100;
const scopeValid=scope=>record(scope)&&reference(scope.nationId)&&
 (scope.settlementId===null||reference(scope.settlementId));

export function validTransaction(event,day){
 if(!event||!nonnegative(event.day)||event.day>day||
  !operations.get(event.operation)?.has(event.reason)||!(event.amount>0)||
  !validInventoryQuantity(event.resourceId,event.amount))return false;
 if(event.reason==='distribution')return scopeValid(event.source)&&scopeValid(event.destination)&&reference(event.from)&&reference(event.to);
 if(event.operation==='deposit')return scopeValid(event.destination)&&reference(event.to);
 return scopeValid(event.source)&&reference(event.from)&&
  (!['reserve','release','consume-reservation'].includes(event.operation)||reference(event.reservationId)&&typeof event.purpose==='string'&&event.purpose.trim()&&
    event.purpose.length<=120&&validRequester(event.requester));
}

function keyFor(scope,resourceId,category){
 return JSON.stringify([scope.nationId,scope.settlementId,resourceId,category]);
}
function addRow(rows,key,amount){
 const [, ,resourceId]=JSON.parse(key);
 rows[key]=addQuantity(resourceId,rows[key]??0,amount);
}

export function recordEconomicTransactions(state,events){
 if(!events.length)return state;
 let totals;
 for(const event of events){
  if(!validTransaction(event,state.day)||event.day!==state.day)throw Error('Invalid economic transaction.');
  if(event.reason==='reservation')continue;
  totals??={...state.economicHistory.daily[state.day]};
  const add=(scope,category)=>addRow(totals,keyFor(scope,event.resourceId,category),event.amount);
  if(event.reason==='distribution'){
   add(event.source,'distributed-out');
   add(event.destination,'distributed-in');
   if(event.source.settlementId!==event.destination.settlementId||event.source.nationId!==event.destination.nationId){
    add(event.source,'exported');
    add(event.destination,'imported');
   }
  }else add(event.source??event.destination,event.reason);
 }
 const economicHistory=totals?{...state.economicHistory,daily:{...state.economicHistory.daily,[state.day]:totals}}:state.economicHistory;
 return {...state,economicHistory,transactions:[...state.transactions,...events].slice(-RECENT_TRANSACTIONS)};
}

function foldPeriods(source,destination, cutoff,interval){
 let remaining=source,rolled=destination;
 for(const [period,rows] of Object.entries(source)){
  if(Number(period)>=cutoff)continue;
  if(remaining===source)remaining={...source};
  if(rolled===destination)rolled={...destination};
  const target=Math.floor(Number(period)/interval);
  if(rolled[target]===destination[target])rolled[target]={...destination[target]};
  for(const [key,amount] of Object.entries(rows))addRow(rolled[target],key,amount);
  delete remaining[period];
 }
 return [remaining,rolled];
}

export function compactEconomicHistory(history,day){
 const month=Math.floor(day/DAYS_PER_MONTH);
 const [daily,newMonthly]=foldPeriods(history.daily,history.monthly,(month-DAYS_RETAINED_MONTHS+1)*DAYS_PER_MONTH,DAYS_PER_MONTH);
 const [monthly,annual]=foldPeriods(newMonthly,history.annual,month-MONTHS_RETAINED+1,MONTHS_PER_YEAR);
 return daily===history.daily&&monthly===history.monthly&&annual===history.annual?history:{daily,monthly,annual};
}

// Daily and monthly reports contain only periods still retained at their
// requested detail. Annual reports also include those finer buckets.
// Reuse parsed immutable day buckets across planning turns and UI refreshes.
const dayIndexes=new WeakMap();
export function economicDays(history,ownerId,first,last){
 const result=[];
 for(let day=first;day<=last;day++){
  const bucket=history.daily[day];
  if(!bucket)continue;
  if(!dayIndexes.has(bucket)){
   const rows=new Map();
   for(const [key,amount] of Object.entries(bucket)){
    const [owner,town,id,category]=JSON.parse(key);
    if(!rows.has(owner))rows.set(owner,[]);
    rows.get(owner).push({day,town,id,category,amount});
   }
   dayIndexes.set(bucket,rows);
  }
  result.push(...(dayIndexes.get(bucket).get(ownerId)??[]));
 }
 return result;
}

export function economicSeries(history,interval,{nationId,settlementId,resourceId,groupBy='settlement'}={}){
 const scales={daily:1,monthly:DAYS_PER_MONTH,annual:DAYS_PER_MONTH*MONTHS_PER_YEAR};
 if(!Object.hasOwn(scales,interval)||!['settlement','nation'].includes(groupBy))throw Error('Unknown economic reporting view.');
 const periods=new Map();
 for(const [tier,scale] of Object.entries(scales)){
  if(scale>scales[interval])continue;
  for(const [period,rows] of Object.entries(history[tier])){
   for(const [key,amount] of Object.entries(rows)){
    const [owner,town,resource,category]=JSON.parse(key);
    if(nationId!==undefined&&owner!==nationId||settlementId!==undefined&&town!==settlementId||
     resourceId!==undefined&&resource!==resourceId||category==='imported'||category==='exported')continue;
    const bucket=Math.floor(Number(period)*scale/scales[interval]);
    if(!periods.has(bucket))periods.set(bucket,new Map());
    const entries=periods.get(bucket);
    const scope={nationId:owner,settlementId:groupBy==='nation'?null:town};
    const groupingKey=groupBy==='nation'?keyFor(scope,resource,category):key;
    const row=entries.get(groupingKey)??{...scope,resourceId:resource,category,amount:0};
    row.amount=addQuantity(resource,row.amount,amount);
    entries.set(groupingKey,row);
   }
  }
 }
 return [...periods].sort(([a],[b])=>a-b).map(([period,rows])=>({period,rows:[...rows.values()]}));
}

export function validEconomicHistory(history,day){
 const month=Math.floor(day/DAYS_PER_MONTH);
 const limits={daily:[Math.max(0,(month-DAYS_RETAINED_MONTHS+1)*DAYS_PER_MONTH),day],
  monthly:[Math.max(0,month-MONTHS_RETAINED+1),month-DAYS_RETAINED_MONTHS],
  annual:[0,Math.floor((month-MONTHS_RETAINED)/MONTHS_PER_YEAR)]};
 if(!record(history))return false;
 return Object.entries(limits).every(([tier,[minimum,maximum]])=>record(history[tier])&&
  Object.entries(history[tier]).every(([period,rows])=>{
   if(!/^(0|[1-9]\d*)$/.test(period)||Number(period)<minimum||Number(period)>maximum||!record(rows)||!Object.keys(rows).length)
    return false;
   return Object.entries(rows).every(([key,amount])=>{
    try{
     const values=JSON.parse(key);
     return Array.isArray(values)&&values.length===4&&JSON.stringify(values)===key&&
      scopeValid({nationId:values[0],settlementId:values[1]})&&activityKinds.has(values[3])&&
      amount>0&&validInventoryQuantity(values[2],amount);
    }catch{return false;}
   });
  }));
}
