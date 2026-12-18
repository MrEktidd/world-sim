// Historical Dawn saves stored mixed wood in kilograms. Convert it once to
// a single species of handled timber, in the same units; it is not a live ID.
import {registry} from '../resources/registry.js';
import {addQuantity} from './quantity.js';

const retired='wood', replacement='pine-billets', starter='pine-logs';
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

function quantities(rows){
 if(!record(rows)||!Object.hasOwn(rows,retired))return rows;
 const {[retired]:amount,...rest}=rows;
 rest[replacement]=Object.hasOwn(rest,replacement)?addQuantity(replacement,rest[replacement],amount):amount;
 return rest;
}

function replaceId(row){
 return row?.resourceId===retired?{...row,resourceId:replacement}:row;
}

function historyRows(rows){
 if(!record(rows))return rows;
 const changed=[];
 for(const key of Object.keys(rows)){
  let scope;
  try{scope=JSON.parse(key);}catch{continue;}
  if(Array.isArray(scope)&&scope.length===4&&JSON.stringify(scope)===key&&scope[2]===retired){
   scope[2]=replacement;
   changed.push([key,JSON.stringify(scope)]);
  }
 }
 if(!changed.length)return rows;
 const next={...rows};
 for(const [from,to] of changed){
  next[to]=Object.hasOwn(next,to)?addQuantity(replacement,next[to],next[from]):next[from];
  delete next[from];
 }
 return next;
}

function mapRecord(rows,transform){
 if(!record(rows))return rows;
 let next=rows;
 for(const [key,value] of Object.entries(rows)){
  const mapped=transform(value,key);
  if(mapped===value)continue;
  if(next===rows)next={...rows};
  next[key]=mapped;
 }
 return next;
}

function migrateScenario(scenario){
 if(!record(scenario)||!Object.hasOwn(scenario,retired))return scenario;
 const {wood,...rest}=scenario;
 // Supply preferences are whole logs; holdings below convert exactly instead.
 const mass=registry.definitions.get(starter).components.storage.massKg;
 const logs=Number.isSafeInteger(wood)&&wood>=0&&wood<=5000?
  (wood===0?0:Math.max(1,Math.round(wood/mass))):null;
 return {...rest,timberLog:starter,logs};
}

function activityRow(row){
 if(!record(row))return row;
 const result={...row,output:quantities(row.output),delivered:quantities(row.delivered)};
 if(row.lastDelivery)result.lastDelivery={...row.lastDelivery,goods:quantities(row.lastDelivery.goods)};
 if(row.calculation){
  const report=row.calculation;
  result.calculation={
   ...report,targets:mapRecord(report.targets,target=>record(target)?
    {...target,expected:quantities(target.expected),actual:quantities(target.actual)}:target)
  };
 }
 if(row.trip?.good===retired){
  // Worksite cargo is still on the field ledger until delivered. Restart the
  // unfinished journey under the replacement good's actual load limits.
  delete result.trip;
  if(result.delivery==='in-transit')result.delivery='empty';
 }
 return result;
}

export function migrateTimber(state){
 const release=new Set();
 const facilities=Array.isArray(state.facilities)?state.facilities.map(site=>{
  const construction=site?.construction;
  if(construction?.phase!=='waiting'||!Array.isArray(construction.holds))return site;
  const heldWood=construction.holds.some(ref=>state.inventories?.[ref?.inventoryId]?.reservations?.[ref?.id]?.resourceId===retired);
  if(!heldWood)return site;
  // A waiting project can have both wood and stone holds. Release the set
  // together, so it reserves the new recipe only when all supplies exist.
  for(const ref of construction.holds)release.add(ref?.id);
  return {...site,construction:{...construction,holds:[]}};
 }):state.facilities;
 const inventories=mapRecord(state.inventories,inventory=>{
  if(!record(inventory))return inventory;
  const goods=quantities(inventory.goods);
  let reservations=inventory.reservations;
  if(record(reservations)){
   let mapped=reservations;
   for(const [id,row] of Object.entries(reservations)){
    const reservation=replaceId(row);
    if(reservation===row&&!release.has(id))continue;
    if(mapped===reservations)mapped={...reservations};
    if(release.has(id))delete mapped[id];
    else mapped[id]=reservation;
   }
   reservations=mapped;
  }
  return goods===inventory.goods&&reservations===inventory.reservations?inventory:{...inventory,goods,reservations};
 });
 return {
  ...state,facilities,inventories,
  scenario:migrateScenario(state.scenario),
  transactions:Array.isArray(state.transactions)?state.transactions.map(replaceId):state.transactions,
  transportRoutes:Array.isArray(state.transportRoutes)?state.transportRoutes.map(replaceId):state.transportRoutes,
  economicHistory:mapRecord(state.economicHistory,periods=>mapRecord(periods,historyRows)),
  worksiteActivity:mapRecord(state.worksiteActivity,activityRow)
 };
}
