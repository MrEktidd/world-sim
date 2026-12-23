// Cheap read model shared by workforce, commands, restoration and UI.
// It does not import the economy or the simulation command dispatcher.
const empty=Object.freeze([]);
const cache=new WeakMap();
export const formations=s=>s.military?.formations??empty;
export const wars=s=>s.military?.wars??empty;
export const pairKey=(a,b)=>JSON.stringify([a,b].sort());
export const warBetween=(s,a,b)=>wars(s).find(row=>row.key===pairKey(a,b));
export const atWar=(s,a,b)=>warBetween(s,a,b)?.status==='war';
export function formationIndex(state){
 const rows=formations(state);
 if(!cache.has(rows)){
  const byTown=new Map(),workers=new Map(),byId=new Map();
  for(const row of rows){
   if(!byTown.has(row.homeId))byTown.set(row.homeId,[]);
   byTown.get(row.homeId).push(row);
   byId.set(row.id,row);
   workers.set(row.homeId,(workers.get(row.homeId)??0)+row.members);
  }
  cache.set(rows,{byTown,workers,byId});
 }
 return cache.get(rows);
}
export const militaryWorkers=(s,id)=>formationIndex(s).workers.get(id)??0;
export function militaryEligible(s,town){
 const p=s.laborPolicy,min=Math.max(p.minimumAge,p.schoolLeavingAge,p.militaryMinimumAge);
 const max=Math.min(p.retirementAge-1,p.militaryMaximumAge);
 return Object.entries(town.cohorts).reduce((sum,[age,n])=>sum+(+age>=min&&+age<=max?n:0),0);
}
export const legacyMilitia=(s,town)=>town.capital&&town.ownerId===s.nations[0]?.id?s.council?.force??0:0;
export const militaryRoom=(s,town)=>Math.max(0,militaryEligible(s,town)-legacyMilitia(s,town)-militaryWorkers(s,town.id));
export function reduceFormations(state,townId,count){
 if(!count)return state;
 let remaining=count;
 const rows=[...formations(state)];
 // Most recently recruited formations release members first.
 for(let i=rows.length-1;i>=0&&remaining;i--){
  const unit=rows[i];
  if(unit.homeId!==townId)continue;
  const released=Math.min(unit.members,remaining);remaining-=released;
  if(released===unit.members)rows.splice(i,1);
  else rows[i]={...unit,members:unit.members-released};
 }
 return remaining===count?state:{...state,military:{...state.military,formations:rows}};
}
