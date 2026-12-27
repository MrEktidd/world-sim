import {ranks} from '../definitions/civilization.js';
import {developmentStage,settlementCharters} from '../definitions/development.js';
import {cohortTotal} from './demographics.js';
import {regionalAuthorityBlocker,operationalInstitution} from './development.js';
import {economicIndex} from './economy.js';
import {routeCrews,transportReport} from './transport.js';

const village=ranks.find(rank=>rank.name==='Village');
export const regionalSeatRules=Object.freeze({districts:4,maxSeats:3,residents:village.residents});

const designations=nation=>nation?.regionalSeats??[];
const check=(label,met,detail)=>({label,met,detail});

function connectionBlocker(state,nation,town,route){
 const capitalId=nation.capitalId;
 if(!route||!(route.originId===capitalId&&route.destinationId===town.id||
   route.destinationId===capitalId&&route.originId===town.id))return 'Configure a direct domestic supply route with the capital.';
 const capital=economicIndex(state).holders.get(capitalId);
 if(!capital||capital.ownerId!==nation.id||capital.placementWarning||state.owners[capital.cell]!==nation.id)
  return 'The capital must still be operational in your territory.';
 if(!route.lastDelivery)return 'Complete a physical delivery on this route.';
 if(route.paused)return 'Resume the capital supply route.';
 if(['blocked','recalling','recall-blocked'].includes(route.trip?.phase))return 'Resolve the blocked or recalled delivery.';
 if(route.regionalProgram){
  const program=state.regionalPrograms?.[route.regionalProgram];
  if(!program||program.ownerId!==nation.id||program.paused||
    regionalAuthorityBlocker(state,route.regionalProgram,nation.id))return 'Resume the program operating this route.';
 }
 const transport=transportReport(state,route);
 if(!route.workers||transport.capacity<=0||transport.capacity<(route.minLoad??0))
  return 'Assign enough carriers to operate this route.';
 return null;
}

function seatChecks(state,nation,town,route){
 const owned=town?.definitionId==='settlement'&&town.ownerId===nation.id&&state.owners[town.cell]===nation.id;
 const people=owned?cohortTotal(town.cohorts):0;
 const charter=owned&&Object.hasOwn(settlementCharters,town.charter);
 const hall=owned&&operationalInstitution(state,'council-hall',nation.id,town.id);
 const office=owned&&operationalInstitution(state,'records-office',nation.id,town.id,{staffed:true});
 const recognized=owned&&['Village','Town','City'].includes(town.rank);
 const connection=owned?connectionBlocker(state,nation,town,route):'The seat must be an owned settlement.';
 const checks=[
  check('Commonwealth authority',developmentStage(nation)==='commonwealth'&&nation.knowledge.includes('charters'),'Earn Commonwealth recognition and research Town charters.'),
  check('Owned regional settlement',owned&&!town.capital&&town.id!==nation.capitalId&&!town.placementWarning,'Choose an active, owned non-capital settlement in your territory.'),
  check('Settlement charter',charter,charter?settlementCharters[town.charter].name:'Issue a charter to this settlement.'),
  check('Village or larger',recognized,recognized?town.rank:'Earn Village recognition or higher.'),
  check('Residents',people>=village.residents,people+' / '+village.residents),
  check('Completed shelter',people>0&&town.housing>=people,owned?town.housing+' places for '+people+' residents':'Unavailable'),
  check('Local Council hall',Boolean(hall),hall?'Operational':'Finish building a Council hall here.'),
  check('Local Records Office',Boolean(office),office?'One worker on duty':'Finish building and staff a Records Office here.'),
  check('Capital supply link',!connection,connection??'Staffed route with a completed delivery')
 ];
 return {checks,blocker:checks.find(row=>!row.met)??null,hall,office,people};
}

export function regionalSeatPlan(state,townId,routeId){
 const nation=state.nations.find(row=>row.id===state.playerId);
 if(!nation)return {ready:false,blocker:'Found a nation first.',checks:[]};
 const town=economicIndex(state).holders.get(townId);
 const seats=designations(nation),existing=seats.find(seat=>seat.townId===townId);
 const {byId,byOrigin,byDestination}=routeCrews(state);
 const candidates=town?[...(byOrigin.get(townId)??[]),...(byDestination.get(townId)??[])]
  .filter(route=>route.originId===nation.capitalId||route.destinationId===nation.capitalId):[];
 const chosen=existing?.routeId??routeId;
 const route=chosen!==undefined?byId.get(chosen):candidates.find(route=>!connectionBlocker(state,nation,town,route))??candidates[0];
 const details=seatChecks(state,nation,town,route);
 const used=Object.keys(state.council?.claims??{}).length;
 const active=operationalRegionalSeats(state,nation.id);
 const slotBlocked=!existing&&seats.length>=regionalSeatRules.maxSeats;
 const consent=existing?JSON.stringify(existing):JSON.stringify([
  nation.id,townId,town?.charter,town?.rank,details.people,town?.housing,details.hall?.id,details.office?.id,
  route?.id,route?.resourceId,route?.waypoint,route?.workers,seats.map(seat=>seat.sequence),active.length,used
 ]);
 return {...details,town,route,existing,token:consent,
  ready:!existing&&!details.blocker&&!slotBlocked,
  blocker:details.blocker?.detail??(slotBlocked?'Revoke a seat to free one of the three slots.':null)};
}

const reports=new WeakMap();
export function regionalSeatStatuses(state,ownerId=state.playerId){
 const nation=state.nations.find(row=>row.id===ownerId);
 const seats=designations(nation);
 if(!seats.length)return [];
 if(!reports.has(state))reports.set(state,new Map());
 const cache=reports.get(state);
 if(!cache.has(ownerId)){
  const {holders}=economicIndex(state),{byId}=routeCrews(state);
  cache.set(ownerId,seats.map(seat=>{
   const town=holders.get(seat.townId),route=byId.get(seat.routeId);
   const {blocker}=seatChecks(state,nation,town,route);
   return {seat,town,route,active:!blocker,blocker};
  }));
 }
 return cache.get(ownerId);
}

export function operationalRegionalSeats(state,ownerId=state.playerId){
 return regionalSeatStatuses(state,ownerId).filter(row=>row.active);
}

export function regionalSeatCommand(state,{action,townId,routeId,token}){
 const nation=state.nations.find(row=>row.id===state.playerId);
 if(!nation)throw Error('Found a nation first.');
 const seats=designations(nation),existing=seats.find(seat=>seat.townId===townId);
 let nextSeats;
 if(action==='commission'){
  if(existing)throw Error('This settlement already has a regional seat.');
  const plan=regionalSeatPlan(state,townId,routeId);
  if(!plan.ready)throw Error(plan.blocker);
  if(token!==plan.token)throw Error('The seat proposal has changed. Review it again.');
  nextSeats=[...seats,{townId,routeId:plan.route.id,day:state.day,sequence:state.events.length}];
 }else if(action==='revoke'){
  if(!existing)throw Error('Choose an existing regional seat.');
  if(token!==JSON.stringify(existing))throw Error('The seat designation has changed. Review it again.');
  nextSeats=seats.filter(seat=>seat!==existing);
 }else throw Error('Choose whether to commission or revoke the regional seat.');
 const {regionalSeats,...base}=nation;
 const replacement=nextSeats.length?{...base,regionalSeats:nextSeats}:base;
 const town=economicIndex(state).holders.get(townId);
 const text=(action==='commission'?'Commissioned a regional seat at ':'Revoked the regional seat at ')+(town?.name??'the former settlement')+'.';
 return {...state,nations:state.nations.map(row=>row===nation?replacement:row),
  events:[...state.events,{type:'council',day:state.day,ownerId:nation.id,entityId:townId,text}]};
}

export function validRegionalSeats(state){
 return state.nations.every(nation=>{
  const seats=nation.regionalSeats;
  if(seats===undefined)return true;
  if(!Array.isArray(seats)||!seats.length||seats.length>regionalSeatRules.maxSeats||
    developmentStage(nation)!=='commonwealth'||!nation.knowledge.includes('charters'))return false;
  const {holders}=economicIndex(state),towns=new Set(),routes=new Set(),sequences=new Set();
  return seats.every(seat=>{
   if(!seat||typeof seat.townId!=='string'||seat.townId===nation.capitalId||
     holders.get(seat.townId)?.definitionId!=='settlement'||towns.has(seat.townId)||
     typeof seat.routeId!=='string'||!seat.routeId||routes.has(seat.routeId)||
     !Number.isSafeInteger(seat.day)||seat.day<0||seat.day>state.day||
     !Number.isSafeInteger(seat.sequence)||seat.sequence<0||seat.sequence>=state.events.length||sequences.has(seat.sequence))return false;
   towns.add(seat.townId);routes.add(seat.routeId);sequences.add(seat.sequence);
   return true;
  });
 });
}
