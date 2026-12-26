import {planningDays} from '../definitions/national-economy.js';
import {registry} from '../resources/registry.js';
import {assessNation} from '../simulation/economic-assessment.js';
import {economicDays} from '../simulation/economic-history.js';

export const economicMapLayers=Object.freeze({
 production:{name:'Production',caption:'Produced in the last 30 days',color:'#6ecaba'},
 scarcity:{name:'Scarcity',caption:'Projected 30-day shortfall',color:'#ef9b83'},
 imports:{name:'Imports',caption:'Recorded foreign arrivals · up to 30 days',color:'#8bbcf1'},
 exports:{name:'Exports',caption:'Recorded foreign deliveries · up to 30 days',color:'#e8be79'},
 activity:{name:'Trade activity',caption:'Recorded foreign exchanges · up to 30 days',color:'#beaceb'}
});

const knownGood=id=>registry.definitions.has(id)&&Boolean(registry.definitions.get(id).components.storage);
const increment=(table,key,count)=>table.set(key,(table.get(key)??0)+count);

// This model accepts the *authoritative* state for simulation assessment but
// indexes only the projecting player's visible settlements. A mission or
// exchange appears only when both endpoints are known.
export function createEconomicMapModel(state,{settlements=state.settlements}={}){
 const visible=new Set([state.playerId,...Object.keys(state.council?.relations??{})]);
 const towns=new Map(settlements.filter(t=>visible.has(t.ownerId)).map(t=>[t.id,t]));
 const names=new Map(state.nations.filter(n=>visible.has(n.id)).map(n=>[n.id,n.name]));
 const first=Math.max(1,state.day-planningDays+1);
 const production=new Map(),deliveries=[],routeRows=[];
 for(const source of [state.council?.tradeHistory??[],state.council?.foreignHistory??[]]){
  for(const row of source){
   const from=towns.get(row.from),to=towns.get(row.to);
   if(row.day<first||row.day>state.day||!from||!to||from.ownerId===to.ownerId)continue;
   if(row.actorId&&row.actorId!==from.ownerId||row.key&&row.key!==to.ownerId)continue;
   deliveries.push(row);
  }
 }
 const capitals=new Map(state.nations.map(n=>[n.id,n.capitalId]));
 for(const [index,mission] of (state.council?.missions??[]).entries()){
  if(mission.action!=='trade'&&!mission.contractId)continue;
  const actor=mission.actorId??state.playerId;
  if(!visible.has(actor)||!visible.has(mission.key))continue;
  const cargo=(mission.cargo??[]).filter(p=>towns.has(p.from)&&towns.has(p.to)&&p.amount>0&&knownGood(p.id));
  const origin=towns.get(mission.originId??capitals.get(actor));
  const destination=towns.get(cargo.find(p=>p.from===origin?.id)?.to??capitals.get(mission.key));
  if(!origin||!destination||origin.ownerId!==actor||destination.ownerId!==mission.key||!cargo.length)continue;
  const start=mission.departureDay;
  const total=mission.due-start;
  const progress=mission.blocked||mission.returning||!Number.isFinite(start)||total<=0?null:
   Math.max(0,Math.min(1,(state.day-start)/total));
  const trail=mission.trail?.points;
  routeRows.push({id:mission.id??index,origin,destination,cargo,progress,
   points:Array.isArray(trail)&&trail.length>=2?trail:null,
   phase:mission.blocked?'Waiting to unload':mission.returning?'Returning':'Underway',
   days:mission.blocked?null:Math.max(0,mission.due-state.day)});
 }
 const goods=new Set();
 const amounts=new Map();
 const add=(layer,good,town,amount)=>{
  if(!knownGood(good)||!Number.isFinite(amount)||amount<=0)return;
  goods.add(good);
  const key=layer+'|'+good;
  if(!amounts.has(key))amounts.set(key,new Map());
  increment(amounts.get(key),town,amount);
 };
 const trades=new Map();
 for(const row of deliveries){
  add('exports',row.give,row.from,row.q);add('imports',row.give,row.to,row.q);
  add('exports',row.get,row.to,row.k);add('imports',row.get,row.from,row.k);
  increment(trades,row.from,1);increment(trades,row.to,1);
 }
 const loadProduction=()=>{
  if(production.size)return;
  for(const nation of names.keys()){
   const rows=economicDays(state.economicHistory??{daily:{}},nation,first,state.day);
   production.set(nation,rows);
   for(const row of rows)if(row.category==='production'&&towns.has(row.town))
    add('production',row.id,row.town,row.amount);
  }
 };
 const assessments=new Map();
 const scarcity=(town,good,world)=>{
  if(!world)return 0;
  if(!assessments.has(town.ownerId)){
   assessments.set(town.ownerId,new Map(assessNation(state,world,town.ownerId).towns.map(r=>[r.town.id,r.goods])));
  }
  return assessments.get(town.ownerId)?.get(town.id)?.get(good)?.shortage??0;
 };
 return {towns,names,routes:routeRows,
  values(layer,good,candidates,world){
   if(layer==='scarcity')return new Map(candidates.map(t=>[t.id,scarcity(t,good,world)]));
   if(layer==='activity')return trades;
   if(layer==='production')loadProduction();
   return amounts.get(layer+'|'+good)??new Map();
  },
  choice(layer,current){
   if(layer==='production')loadProduction();
   if(layer==='scarcity')return current;
   if(layer==='activity'||amounts.has(layer+'|'+current))return current;
   return [...goods].filter(id=>amounts.has(layer+'|'+id))
    .sort((a,b)=>registry.definitions.get(a).name.localeCompare(registry.definitions.get(b).name))[0]??current;
  }
 };
}
