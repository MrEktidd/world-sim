// Consolidate obsolete livestock meat and hide placeholders into live
// hunting commodities. Counted quantities retain their original units. This
// load-only migration leaves habitat, harvest rates and recipe IDs unchanged.
import {canonicalAnimalGood,retiredAnimalGoods} from '../resources/animal-products.js';
import {addQuantity} from './quantity.js';
import {combineAges} from './stock-age.js';
import {registry} from '../resources/registry.js';
import {validTradeTerms} from './exchange.js';

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const mapRecord=(rows,fn)=>record(rows)?Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,fn(v,k)])):rows;
const mapArray=(rows,fn)=>Array.isArray(rows)?rows.map(fn):rows;
const mapId=(row,key)=>record(row)&&Object.hasOwn(retiredAnimalGoods,row[key])?{...row,[key]:canonicalAnimalGood(row[key])}:row;
function quantities(rows,combine=(id,a,b)=>addQuantity(id,a,b)){
 if(!record(rows)||!Object.keys(retiredAnimalGoods).some(id=>Object.hasOwn(rows,id)))return rows;
 const next={...rows};
 for(const [from,to] of Object.entries(retiredAnimalGoods)){
  if(!Object.hasOwn(next,from))continue;
  next[to]=Object.hasOwn(next,to)?combine(to,next[to],next[from]):next[from];
  delete next[from];
 }
 return next;
}
const approximate=(id,a,b)=>a+b;
function historyRows(rows){
 if(!record(rows))return rows;
 const next={...rows};
 for(const [key,amount] of Object.entries(rows)){
  let scope;
  try{scope=JSON.parse(key);}catch{continue;}
  if(!Array.isArray(scope)||scope.length!==4||!Object.hasOwn(retiredAnimalGoods,scope[2]))continue;
  scope[2]=canonicalAnimalGood(scope[2]);
  const target=JSON.stringify(scope);
  next[target]=addQuantity(scope[2],next[target]??0,amount);
  delete next[key];
 }
 return next;
}
function activity(row){
 if(!record(row))return row;
 const next={...row,output:quantities(row.output),delivered:quantities(row.delivered)};
 if(row.trip&&Object.hasOwn(retiredAnimalGoods,row.trip.good)&&row.trip.good.endsWith('-hide')){
  // The old domestic hide used a placeholder 3 kg load size. Goods remain
  // in the worksite ledger, so restart the carry job at the real species size.
  delete next.trip;
  if(next.delivery==='in-transit')next.delivery='empty';
 }else if(row.trip)next.trip=mapId(row.trip,'good');
 if(row.lastDelivery)next.lastDelivery={...row.lastDelivery,goods:quantities(row.lastDelivery.goods)};
 if(row.calculation)next.calculation={...row.calculation,targets:mapRecord(row.calculation.targets,target=>record(target)?
  {...target,expected:quantities(target.expected,approximate),actual:quantities(target.actual,approximate)}:target)};
 return next;
}
function migrateCouncil(c){
 if(!record(c))return c;
 const terms=deal=>mapId(mapId(deal,'give'),'get');
 const next={...c,missions:mapArray(c.missions,mission=>{
  if(!Array.isArray(mission.cargo))return mission;
  const cargo=mission.cargo.map(row=>mapId(row,'id'));
  // A previously distinct barter can become a same-good exchange. Recall
  // both existing cargo parcels without loss, rather than invalidating saves.
  const changed=cargo.some((row,i)=>row!==mission.cargo[i]);
  const [out,back]=cargo;
  return changed&&cargo.length===2&&!validTradeTerms({give:out.id,get:back.id,q:out.amount,k:back.amount})?
   {...mission,cargo,returning:true,consolidated:true,blocked:false}:{...mission,cargo};
 })};
 // A same-good recurring agreement is redundant. Past completed trades are
 // retained as history; new trades still require two distinct commodities.
 const validMigrated=(rows,check)=>rows.flatMap(deal=>{
  const migrated=terms(deal);return migrated===deal||check(migrated)?[migrated]:[];
 });
 if(Array.isArray(c.contracts))next.contracts=validMigrated(c.contracts,deal=>validTradeTerms(deal));
 if(Array.isArray(c.invitations))next.invitations=validMigrated(c.invitations,deal=>validTradeTerms(deal)&&
  (!deal.need||!registry.definitions.get(deal.get)?.components.food));
 if(Array.isArray(c.tradeHistory))next.tradeHistory=c.tradeHistory.map(deal=>{
  const mapped=terms(deal);
  return mapped!==deal?{...mapped,consolidated:true}:mapped;
 });
 return next;
}
export function migrateAnimalProducts(state){
 return {...state,
  settlements:mapArray(state.settlements,town=>{
   const next={...town};
   if(town.inventory)next.inventory=quantities(town.inventory);
   if(town.economicPlan)next.economicPlan={...town.economicPlan,goods:quantities(town.economicPlan.goods)};
   return next;
  }),
  inventories:mapRecord(state.inventories,inventory=>{
   if(!record(inventory))return inventory;
   const next={...inventory,goods:quantities(inventory.goods)};
   if(inventory.reserved)next.reserved=quantities(inventory.reserved);
   if(inventory.reservations)next.reservations=mapRecord(inventory.reservations,row=>mapId(row,'resourceId'));
   if(inventory.ages)next.ages=quantities(inventory.ages,(_id,a,b)=>combineAges(a,b));
   return next;
  }),
  transactions:mapArray(state.transactions,row=>mapId(row,'resourceId')),
  transportRoutes:mapArray(state.transportRoutes,row=>mapId(row,'resourceId')),
  economicHistory:mapRecord(state.economicHistory,periods=>mapRecord(periods,historyRows)),
  worksiteActivity:mapRecord(state.worksiteActivity,activity),
  meals:mapRecord(state.meals,row=>({...row,eaten:quantities(row.eaten),delivered:quantities(row.delivered)})),
  foodDeliveries:mapRecord(state.foodDeliveries,row=>quantities(row)),
  ...(state.council!==undefined?{council:migrateCouncil(state.council)}:{})
 };
}
