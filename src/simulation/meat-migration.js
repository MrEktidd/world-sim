// Consolidate obsolete placeholder livestock meat into the already-live
// hunting commodity. Both use kg with the same precision. This is a load-only
// migration; it does not touch habitat, harvest rates, or recipe IDs.
import {canonicalMeatGood,retiredMeatGoods} from '../resources/meat.js';
import {addQuantity} from './quantity.js';
import {combineAges} from './stock-age.js';
import {registry} from '../resources/registry.js';

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const mapRecord=(rows,fn)=>record(rows)?Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,fn(v,k)])):rows;
const mapArray=(rows,fn)=>Array.isArray(rows)?rows.map(fn):rows;
const mapId=(row,key)=>record(row)&&Object.hasOwn(retiredMeatGoods,row[key])?{...row,[key]:canonicalMeatGood(row[key])}:row;
function quantities(rows,combine=(id,a,b)=>addQuantity(id,a,b)){
 if(!record(rows)||!Object.keys(retiredMeatGoods).some(id=>Object.hasOwn(rows,id)))return rows;
 const next={...rows};
 for(const [from,to] of Object.entries(retiredMeatGoods)){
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
  if(!Array.isArray(scope)||scope.length!==4||!Object.hasOwn(retiredMeatGoods,scope[2]))continue;
  scope[2]=canonicalMeatGood(scope[2]);
  const target=JSON.stringify(scope);
  next[target]=addQuantity(scope[2],next[target]??0,amount);
  delete next[key];
 }
 return next;
}
function activity(row){
 if(!record(row))return row;
 const next={...row,output:quantities(row.output),delivered:quantities(row.delivered)};
 if(row.trip)next.trip=mapId(row.trip,'good');
 if(row.lastDelivery)next.lastDelivery={...row.lastDelivery,goods:quantities(row.lastDelivery.goods)};
 if(row.calculation)next.calculation={...row.calculation,targets:mapRecord(row.calculation.targets,target=>record(target)?
  {...target,expected:quantities(target.expected,approximate),actual:quantities(target.actual,approximate)}:target)};
 return next;
}
function migrateCouncil(c){
 if(!record(c))return c;
 const terms=deal=>mapId(mapId(deal,'give'),'get');
 const same=deal=>deal.give===deal.get;
 const next={...c,missions:mapArray(c.missions,mission=>{
  if(!Array.isArray(mission.cargo))return mission;
  const cargo=mission.cargo.map(row=>mapId(row,'id'));
  // A previously distinct barter can become a same-good exchange. Recall
  // both existing cargo parcels without loss, rather than invalidating saves.
  return cargo.length===2&&cargo[0].id===cargo[1].id&&mission.cargo[0].id!==mission.cargo[1].id?
   {...mission,cargo,returning:true,consolidated:true,blocked:false}:{...mission,cargo};
 })};
 // A same-good recurring agreement is redundant. Past completed trades are
 // retained as history; new trades still require two distinct commodities.
 if(Array.isArray(c.contracts))next.contracts=c.contracts.map(terms).filter(deal=>!same(deal));
 if(Array.isArray(c.invitations))next.invitations=c.invitations.map(terms).filter(deal=>!same(deal)&&
  (!deal.need||!registry.definitions.get(deal.get)?.components.food));
 if(Array.isArray(c.tradeHistory))next.tradeHistory=c.tradeHistory.map(deal=>{
  const mapped=terms(deal);
  return same(mapped)&&!same(deal)?{...mapped,consolidated:true}:mapped;
 });
 return next;
}
export function migrateMeat(state){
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
