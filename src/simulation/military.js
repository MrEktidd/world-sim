import {formationTypes,militaryRules as rules} from '../definitions/military.js';
import {formations,wars,formationIndex,militaryRoom,militaryEligible,legacyMilitia,militaryWorkers,pairKey,warBetween,atWar,formationStrength,retreatForeignGarrisons} from './military-state.js';
import {economicIndex,workforceSummary} from './economy.js';
import {inventoryId,availableQuantity} from './inventory.js';
import {edibleStock,rationScale,settlementFood} from './food.js';
import {quantityFromTicks} from './quantity.js';
import {landTrail} from '../world/land-trail.js';
import {distanceM,validPosition} from '../world/operating-region.js';
import {transportTrailDays} from './transport.js';
import {settlementPosition} from './foundation.js';
import {capacity} from './council.js';
import {worksiteSpatial} from './geographic.js';

const check=(ok,message)=>{if(!ok)throw Error(message);};
const data=s=>s.military??{nextId:1,formations:[],wars:[]};
const holder=(s,id)=>economicIndex(s).holders.get(id);
const nation=(s,id)=>s.nations.find(n=>n.id===id);
const event=(s,text,info)=>({...s,events:[...s.events,{day:s.day,type:'military',text,...info}]});
const update=(s,unit)=>({...s,military:{...data(s),formations:formations(s).map(row=>row.id===unit.id?unit:row)}});
const homeUnit=(unit,town)=>({...unit,phase:'home',cell:town.cell,position:town.position,order:null});
const occupied=(s,cell)=>s.settlements.some(t=>t.cell===cell)||s.facilities.some(t=>t.cell===cell);
const adjacent=(s,w,cell,id)=>w.cells.neighbors(w.cells.row(cell)).some(n=>s.owners[n]===id);
const playerContact=(s,id)=>s.council?.relations[id];
const label=(s,id)=>nation(s,id)?.name??'Unknown civilization';
function withdraw(s,town,good,amount,command,w){
 return command(s,{type:'withdraw-goods',inventoryId:inventoryId(town.id),ownerId:town.ownerId,resourceId:good,amount,reason:'consumption'},w);
}
function provision(s,town,rations,command,w){
 let left=rations*rationScale;
 // The travel budget is consumed at departure, as with existing expeditions.
 // It is extra field provisioning; ordinary resident meals remain unchanged.
 for(const {inventory,id,hunger,ticks} of edibleStock(s,town,w.radius)){
  const take=Math.min(ticks,Math.ceil(left/hunger));
  if(take)s=command(s,{type:'withdraw-goods',inventoryId:inventory.id,ownerId:town.ownerId,resourceId:id,amount:quantityFromTicks(id,take),reason:'consumption'},w);
  left-=take*hunger;
  if(left<=0)return s;
 }
 throw Error('Not enough unreserved field provisions.');
}
export function recruitmentPlan(s,w,townId,type){
 const town=holder(s,townId),def=formationTypes.get(type);
 if(town?.definitionId!=='settlement'||!def)return {blocker:'Choose a settlement and formation type.'};
 const stock=s.inventories[inventoryId(town.id)],n=nation(s,town.ownerId);
 const available=Math.min(workforceSummary(s,town).unassigned,militaryRoom(s,town));
 const cost=def.members*3;
 const pantryBlocked=()=>{const pantry=settlementFood(s,town,w.radius);return pantry.rations<cost+pantry.demand*rules.reserveDays;};
 const blocker=!n.knowledge.includes(def.knowledge)?'Research '+def.knowledge+' first.':
  (formationIndex(s).byTown.get(town.id)?.length??0)>=rules.maxPerTown?'Formation limit reached at this settlement.':
  available<def.members?'Not enough free military-age workers.':
  Object.entries(def.equipment).some(([id,q])=>availableQuantity(stock,id)<q)?'Missing equipment in local depot.':
  pantryBlocked()?'Recruitment would breach the local food reserve.':null;
 return {town,def,available,cost,blocker};
}
const trailCache=new WeakMap();
function travel(w,from,to,range){
 if(distanceM(from,to,w.radius)>range)return null;
 let cache=trailCache.get(w);
 if(!cache){cache=new Map();trailCache.set(w,cache);}
 const key=[...from,...to,range].join(',');
 if(cache.has(key))return cache.get(key);
 const trail=landTrail(w,from,to,{maxDistanceM:range,maxNodes:1500,maxSamples:24000});
 const days=trail&&trail.effortM<=range?transportTrailDays(trail):null;
 const result=days?{days,points:trail.points}:null;
 if(cache.size>=256)cache.delete(cache.keys().next().value);
 cache.set(key,result);return result;
}
export function deploymentPlan(s,w,unit,cell,intent){
 const town=holder(s,unit.homeId),id=unit.ownerId;
 if(unit.phase!=='home'||!town||!Number.isSafeInteger(cell)||w.cells.row(cell)<0)return {blocker:'Choose a formation at home and a valid district.'};
 const host=s.owners[cell];
 if(intent==='garrison'&&host!==id)return {blocker:'Garrisons must be in your territory.'};
 if(intent==='raid'&&(!host||host===id||!atWar(s,id,host)||!adjacent(s,w,cell,id)||!s.settlements.some(t=>t.cell===cell&&t.ownerId===host)))
  return {blocker:'Raid an adjacent enemy settlement during war.'};
 if(intent==='contest'&&(!host||host===id||!atWar(s,id,host)||!adjacent(s,w,cell,id)||occupied(s,cell)))
  return {blocker:'Contest an unoccupied adjacent enemy district during war.'};
 if(intent==='contest'&&id===s.playerId&&Object.keys(s.council?.claims??{}).length>=capacity(s))
  return {blocker:'Administration at capacity. Research Town charters.'};
 if(!['garrison','contest','raid'].includes(intent))return {blocker:'Unknown deployment order.'};
 let position;
 try{position=cell===town.cell?town.position:settlementPosition(w.cells,cell);}catch{return {blocker:'No suitable land position.'};}
 const range=rules.rangeM*(nation(s,id).knowledge.includes('pathfinding')?2:1);
 const route=cell===town.cell?{days:1,points:[town.position,town.position]}:travel(w,town.position,position,range);
 if(!route)return {blocker:'No verified land trail in military supply range.'};
 const {days,points}=route;
 const cost=unit.members*(2*days+(intent==='raid'?1:rules.stationDays));
 const pantry=settlementFood(s,town,w.radius);
 return {position,days,points,cost,host,blocker:pantry.rations<cost+pantry.demand*rules.reserveDays?'Deployment would breach the local food reserve.':null};
}
function setWar(s,a,b,status){
 const key=pairKey(a,b),prior=warBetween(s,a,b);
 const row={key,a:[a,b].sort()[0],b:[a,b].sort()[1],status,since:s.day,turn:0,truceUntil:status==='peace'?s.day+rules.truceDays:0};
 return {...s,military:{...data(s),wars:prior?wars(s).map(x=>x.key===key?row:x):[...wars(s),row]}};
}
function councilAfterWar(s,other){
 const c=structuredClone(s.council);
 const relation=c.relations[other];
 relation.standing-=20;relation.embargo=true;relation.tradePact=false;relation.access=false;relation.pact=false;
 relation.grievances=(relation.grievances??0)+1;
 delete relation.dispute;
 return {...s,council:c};
}
export function warDeclarationBlocker(s,w,otherId,actor=s.playerId){
 if(!nation(s,actor)||!nation(s,otherId)||actor===otherId)return 'Choose another nation.';
 const playerPair=actor===s.playerId||otherId===s.playerId;
 const rel=playerContact(s,actor===s.playerId?otherId:actor);
 if(playerPair&&!rel)return 'Discover this civilization first.';
 const prior=warBetween(s,actor,otherId);
 if(prior?.status==='war'||prior?.truceUntil>s.day)return 'Already at war or protected by a truce.';
 if(playerPair&&rel.pact)return 'A non-aggression pact protects this civilization.';
 if(playerPair&&rel.access){
  const other=actor===s.playerId?otherId:actor;
  const spatial=worksiteSpatial(w,s.stockResolutionM);
  if(s.facilities.some(site=>site.ownerId===s.playerId&&site.region&&spatial.query(site.position,site.region).intersections.some(hit=>s.owners[hit.cell]===other)))
   return 'Withdraw foreign worksites before declaring war.';
 }
 return null;
}
export function militaryCommand(s,input,w,command,actor=s.playerId){
 const {action,id,otherId,cell,formationType,intent}=input;
 check(nation(s,actor),'Found a nation first.');
 if(action==='declare-war'||action==='peace'){
  check(nation(s,otherId)&&actor!==otherId,'Choose another nation.');
  const playerPair=actor===s.playerId||otherId===s.playerId;
  const other=actor===s.playerId?otherId:actor,rel=playerContact(s,other);
  if(playerPair)check(rel,'Discover this civilization first.');
  const prior=warBetween(s,actor,otherId);
  if(action==='declare-war'){
   const blocker=warDeclarationBlocker(s,w,otherId,actor);
   check(!blocker,blocker);
   s=setWar(s,actor,otherId,'war');
   if(playerPair)s=councilAfterWar(s,other);
  }else{
   check(prior?.status==='war'&&s.day-prior.since>=rules.minimumPeaceDays,'Peace is available after the minimum war period.');
   s=setWar(s,actor,otherId,'peace');
  }
  return event(s,label(s,actor)+(action==='declare-war'?' declared war on ':' concluded peace with ')+label(s,otherId)+'.',
   {ownerId:playerPair?s.playerId:actor,otherId,actorId:actor});
 }
 if(action==='recruit'){
  const plan=recruitmentPlan(s,w,input.townId,formationType);
  check(plan.town?.ownerId===actor,'Choose your settlement.');
  check(!plan.blocker,plan.blocker);
  const {town,def,cost}=plan;
  let next=provision(s,town,cost,command,w);
  for(const [good,amount] of Object.entries(def.equipment))next=withdraw(next,town,good,amount,command,w);
  const m=data(next),unit={id:'formation:'+m.nextId,ownerId:actor,homeId:town.id,type:formationType,members:def.members,phase:'home',cell:town.cell,position:town.position,order:null};
  next={...next,military:{...m,nextId:m.nextId+1,formations:[...m.formations,unit]}};
  return event(next,town.name+' raised a '+def.name+'.',{ownerId:actor,entityId:unit.id,cell:town.cell});
 }
 const unit=formationIndex(s).byId.get(id);
 check(unit?.ownerId===actor,'Choose your formation.');
 const town=holder(s,unit.homeId);
 if(action==='dismiss'){
  check(unit.phase==='home','Recall the formation before standing it down.');
  return event({...s,military:{...data(s),formations:formations(s).filter(row=>row!==unit)}},formationTypes.get(unit.type).name+' stood down.',{ownerId:actor,entityId:id});
 }
 if(action==='deploy'){
  const plan=deploymentPlan(s,w,unit,cell,intent);
  check(!plan.blocker,plan.blocker);
  let next=provision(s,town,plan.cost,command,w);
  const order={cell,position:plan.position,intent,host:plan.host,days:plan.days,points:plan.points,due:s.day+plan.days};
  return event(update(next,{...unit,phase:'outbound',order}),formationTypes.get(unit.type).name+' is marching to district '+cell+'.',{ownerId:actor,entityId:id,cell});
 }
 if(action==='recall'){
  check(unit.phase==='stationed','Only a stationed formation can be recalled; outbound orders finish their march first.');
  return update(s,{...unit,phase:'returning',order:{...unit.order,due:s.day+unit.order.days}});
 }
 throw Error('Unknown military order.');
}
export {formationStrength} from './military-state.js';
function loseOne(s,unit,command,w){
 const town=holder(s,unit.homeId),p=s.laborPolicy;
 const age=Object.keys(town.cohorts).find(a=>+a>=Math.max(p.minimumAge,p.schoolLeavingAge,p.militaryMinimumAge)&&+a<=Math.min(p.retirementAge-1,p.militaryMaximumAge));
 if(age===undefined)return s;
 const nextUnit={...unit,members:unit.members-1};
 s=nextUnit.members?update(s,nextUnit):{...s,military:{...data(s),formations:formations(s).filter(row=>row.id!==unit.id)}};
 const cohorts={...town.cohorts};if(!--cohorts[age])delete cohorts[age];
 return command(s,{type:'update-demographics',ownerId:town.ownerId,settlementId:town.id,cohorts},w);
}
function contest(s,w,unit,command){
 const {cell,host}=unit.order,id=unit.ownerId;
 const blocked=s.owners[cell]!==host?'district ownership changed':!atWar(s,id,host)?'war ended':!adjacent(s,w,cell,id)?'border changed':occupied(s,cell)?'district is occupied':
  id===s.playerId&&Object.keys(s.council?.claims??{}).length>=capacity(s)?'administration at capacity':null;
 if(blocked)return cancelMarch(s,unit,blocked);
 const defenders=formations(s).filter(row=>row.ownerId===host&&row.cell===cell&&['stationed','home'].includes(row.phase));
 const defense=defenders.reduce((sum,row)=>sum+formationStrength(s,row),0);
 const won=formationStrength(s,unit)>defense;
 if(won){
  if(defenders.length)s=loseOne(s,defenders[0],command,w);
  // Retreat surviving defenders; no formation teleports into enemy service.
  for(const row of formations(s).filter(row=>row.ownerId===host&&row.cell===cell&&row.phase==='stationed'))
   s=update(s,{...row,phase:'returning',order:{...row.order,due:s.day+row.order.days}});
  const c=s.council?structuredClone(s.council):null;
  if(c&&host===s.playerId)delete c.claims[cell];
  if(c&&id===s.playerId)c.claims[cell]=true;
  s=retreatForeignGarrisons({...s,owners:{...s.owners,[cell]:id},...(c?{council:c}:{})},cell,id);
 }else s=loseOne(s,unit,command,w);
 return event(s,label(s,id)+(won?' secured district ':' was repulsed at district ')+cell+'.',
  {ownerId:id===s.playerId||host===s.playerId?s.playerId:id,actorId:id,otherId:host,entityId:unit.id,cell});
}
// A raid disrupts existing unreserved stocks, never grants invented loot
// or changes ownership of an inhabited district.
function raid(s,w,unit,command){
 const {cell,host}=unit.order,id=unit.ownerId;
 const target=s.settlements.find(t=>t.cell===cell&&t.ownerId===host);
 const blocked=!target||s.owners[cell]!==host?'target ownership changed':!atWar(s,id,host)?'war ended':!adjacent(s,w,cell,id)?'border changed':null;
 if(blocked)return cancelMarch(s,unit,blocked);
 const defenders=formations(s).filter(row=>row.ownerId===host&&row.cell===cell&&['stationed','home'].includes(row.phase));
 const militia=legacyMilitia(s,target);
 const palisade=s.facilities.some(site=>site.settlementId===target.id&&site.definitionId==='palisade'&&site.lifecycle==='established');
 const defense=defenders.reduce((sum,row)=>sum+formationStrength(s,row),0)+militia+4*Number(palisade);
 if(formationStrength(s,unit)<=defense){
  s=loseOne(s,unit,command,w);
  return event(s,label(s,id)+' was repulsed near '+target.name+'.',{ownerId:id===s.playerId||host===s.playerId?s.playerId:id,actorId:id,otherId:host,cell});
 }
 let budget=unit.members*2,losses=0;
 for(const good of ['tools','stone']){
  const amount=Math.min(budget,Math.floor(availableQuantity(s.inventories[inventoryId(target.id)],good)));
  if(!amount)continue;
  s=command(s,{type:'withdraw-goods',inventoryId:inventoryId(target.id),ownerId:host,resourceId:good,amount,reason:'loss'},w);
  budget-=amount;losses+=amount;
  if(!budget)break;
 }
 return event(s,label(s,id)+' raided '+target.name+'; '+losses+' units of unreserved tools or stone were lost.',{ownerId:id===s.playerId||host===s.playerId?s.playerId:id,actorId:id,otherId:host,cell});
}
function cancelMarch(s,unit,reason){
 s=update(s,{...unit,phase:'returning',order:{...unit.order,due:s.day+unit.order.days}});
 return event(s,formationTypes.get(unit.type).name+' returned without completing its order: '+reason+'.',
  {ownerId:unit.ownerId,actorId:unit.ownerId,entityId:unit.id,cell:unit.order.cell});
}
const ownedCellsCache=new WeakMap();
function ownedCells(s,id){
 let byOwner=ownedCellsCache.get(s.owners);
 if(!byOwner){byOwner=new Map();for(const [cell,owner] of Object.entries(s.owners)){
  if(!byOwner.has(owner))byOwner.set(owner,[]);byOwner.get(owner).push(Number(cell));
 }ownedCellsCache.set(s.owners,byOwner);}
 return byOwner.get(id)??[];
}
function borderCandidates(s,w,actor,enemy,turn){
 const cells=ownedCells(s,actor),candidates=new Set();
 const offset=(turn*64)%Math.max(1,cells.length);
 for(let i=0;i<Math.min(64,cells.length);i++)for(const cell of w.cells.neighbors(w.cells.row(cells[(offset+i)%cells.length])))
  if(s.owners[cell]===enemy)candidates.add(cell);
 const ordered=[...candidates],start=(turn*3)%Math.max(1,ordered.length);
 return Array.from({length:Math.min(3,ordered.length)},(_,i)=>ordered[(start+i)%ordered.length]);
}
function rivalRecruitment(s,w,capital){
 const units=formationIndex(s).byTown.get(capital.id)??[];
 const room=Math.min(workforceSummary(s,capital).unassigned,militaryRoom(s,capital));
 const spare=Math.max(0,room-4);
 const total=units.reduce((sum,row)=>sum+row.members,0),ceiling=Math.max(4,Math.floor(militaryEligible(s,capital)/4));
 // Preserve workers for civilian production; scale at most to three formations.
 if(units.length>=3||total>=ceiling)return null;
 for(const type of ['spearmen','warband']){
  const plan=recruitmentPlan(s,w,capital.id,type);
  if(!plan.blocker&&spare>=plan.def.members&&total+plan.def.members<=ceiling)return type;
 }
 return null;
}
export function militaryDay(s,w,command){
 // A single independent border review every 90 days after year one.
 // Only rivals adjacent to each other and with a purposeful advantage act.
 if(s.day>360&&s.day%90===0&&s.nations.length>1){
  const rivals=s.nations.slice(1),actor=rivals[Math.floor(s.day/90)%rivals.length];
  if(actor.personality==='Pioneer'&&!wars(s).some(row=>row.status==='war'&&(row.a===actor.id||row.b===actor.id))){
   const border=new Set();
   const cells=ownedCells(s,actor.id),start=(Math.floor(s.day/90)*64)%Math.max(1,cells.length);
   for(const cell of Array.from({length:Math.min(64,cells.length)},(_,i)=>cells[(start+i)%cells.length]))
    for(const neighbor of w.cells.neighbors(w.cells.row(cell))){
     const host=s.owners[neighbor];
     if(host&&host!==actor.id&&!occupied(s,neighbor)){
      const rel=playerContact(s,actor.id);
      if(host!==s.playerId||rel&&rel.standing<=-30&&(rel.grievances??0)>0&&!rel.pact&&!rel.access)border.add(host);
     }
    }
   const town=holder(s,actor.capitalId);
   if(town&&settlementFood(s,town,w.radius).days>=21&&!recruitmentPlan(s,w,town.id,'warband').blocker){
    const enemy=[...border].find(id=>!wars(s).some(row=>row.status==='war'&&(row.a===id||row.b===id))&&!(warBetween(s,actor.id,id)?.truceUntil>s.day));
    if(enemy){
     const hypothetical=setWar(s,actor.id,enemy,'war');
     const unit={ownerId:actor.id,homeId:town.id,type:'warband',members:4,phase:'home'};
     const feasible=borderCandidates(s,w,actor.id,enemy,Math.floor(s.day/90)).some(cell=>!occupied(s,cell)&&!deploymentPlan(hypothetical,w,unit,cell,'contest').blocker);
     if(feasible)try{s=militaryCommand(s,{action:'declare-war',otherId:enemy},w,command,actor);}catch{}
    }
   }
  }
 }
 if(!s.military)return s;
 for(const previous of formations(s)){
  const unit=formationIndex(s).byId.get(previous.id);
  if(!unit||!unit.order||unit.order.due>s.day)continue;
  const town=holder(s,unit.homeId),order=unit.order;
  if(unit.phase==='returning'){s=update(s,homeUnit(unit,town));continue;}
  if(unit.phase==='stationed'){s=update(s,{...unit,phase:'returning',order:{...order,due:s.day+order.days}});continue;}
  if(unit.phase==='outbound'){
   const arrived={...unit,cell:order.cell,position:order.position,phase:'stationed',order:{...order,due:s.day+rules.stationDays}};
   s=update(s,arrived);
   if(order.intent==='garrison'&&s.owners[order.cell]!==unit.ownerId)s=cancelMarch(s,arrived,'district ownership changed');
   if(order.intent==='contest')s=contest(s,w,arrived,command);
   if(order.intent==='raid')s=raid(s,w,arrived,command);
   const live=formationIndex(s).byId.get(unit.id);
   if(live?.phase==='stationed'&&(order.intent==='raid'||s.owners[live.cell]!==live.ownerId))
    s=update(s,{...live,phase:'returning',order:{...order,due:s.day+order.days}});
  }
 }
 // Bounded, staggered response: one active war and one decision per review.
 const active=wars(s).filter(row=>row.status==='war');
 if(!active.length||s.day%rules.reviewDays!==0)return s;
 const conflict=active[Math.floor(s.day/rules.reviewDays)%active.length];
 if(conflict.a!==s.playerId&&conflict.b!==s.playerId&&s.day-conflict.since>=120)
  return militaryCommand(s,{action:'peace',otherId:conflict.b},w,command,conflict.a);
 const actors=[conflict.a,conflict.b].filter(id=>id!==s.playerId),turn=conflict.turn??0;
 const actor=actors[turn%actors.length];
 s={...s,military:{...data(s),wars:wars(s).map(row=>row.key===conflict.key?{...row,turn:turn+1}:row)}};
 const enemy=actor===conflict.a?conflict.b:conflict.a;
 const capital=holder(s,nation(s,actor)?.capitalId);
 if(!capital||settlementFood(s,capital,w.radius).days<10)return s;
 const units=formationIndex(s).byTown.get(capital.id)??[];
 const ready=units.find(row=>row.phase==='home');
 try{
  const threat=formations(s).find(row=>row.ownerId===enemy&&row.order?.host===actor&&row.phase==='outbound');
  if(threat&&ready&&!deploymentPlan(s,w,ready,threat.order.cell,'garrison').blocker)return militaryCommand(s,{action:'deploy',id:ready.id,cell:threat.order.cell,intent:'garrison'},w,command,actor);
  const recruit=rivalRecruitment(s,w,capital);
  if(recruit)return militaryCommand(s,{action:'recruit',townId:capital.id,formationType:recruit},w,command,actor);
  if(!ready)return s;
  // Use a bounded set of adjacent border districts, not a world-wide search.
  for(const cell of borderCandidates(s,w,actor,enemy,turn)){
   const intent=occupied(s,cell)?'raid':'contest';
   if(!deploymentPlan(s,w,ready,cell,intent).blocker)
    return militaryCommand(s,{action:'deploy',id:ready.id,cell,intent},w,command,actor);
  }
 }catch{/* Next review checks live conditions. */}
 return s;
}
export function validMilitary(s,w){
 if(s.military===undefined)return true;
 const m=s.military,ids=new Set(),pairs=new Set(),towns=new Map(s.settlements.map(t=>[t.id,t])),owners=new Set(s.nations.map(n=>n.id));
 if(!m||!Number.isSafeInteger(m.nextId)||m.nextId<1||!Array.isArray(m.formations)||!Array.isArray(m.wars))return false;
 const validCell=cell=>Number.isSafeInteger(cell)&&cell>=0&&(!w||w.cells.row(cell)>=0);
 for(const row of m.formations){
  const town=towns.get(row?.homeId),def=formationTypes.get(row?.type);
  if(!town||town.ownerId!==row.ownerId||!def||!/^formation:[1-9]\d*$/.test(row.id)||+row.id.split(':')[1]>=m.nextId||ids.has(row.id)||
   !Number.isSafeInteger(row.members)||row.members<1||row.members>def.members||!validCell(row.cell)||!validPosition(row.position)||
   !['home','outbound','stationed','returning'].includes(row.phase))return false;
  ids.add(row.id);
  if(row.phase==='stationed'&&s.owners[row.cell]!==row.ownerId)return false;
  if(row.phase==='outbound'&&(row.cell!==town.cell||!row.position.every((p,i)=>p===town.position[i])))return false;
  if(row.phase==='home'){if(row.order!==null||row.cell!==town.cell||row.position.some((p,i)=>p!==town.position[i]))return false;}
  else{
   const o=row.order;
   if(!o||!validCell(o.cell)||!validPosition(o.position)||!['contest','garrison','raid'].includes(o.intent)||!owners.has(o.host)||
    !Array.isArray(o.points)||o.points.length<2||o.points.length>3000||!o.points.every(validPosition)||
    !o.points[0].every((p,i)=>p===town.position[i])||!o.points.at(-1).every((p,i)=>p===o.position[i])||
    !Number.isSafeInteger(o.days)||o.days<1||!Number.isSafeInteger(o.due)||o.due<=s.day||o.due-s.day>(row.phase==='stationed'?rules.stationDays:o.days))return false;
   if(w){
    const range=rules.rangeM*(nation(s,row.ownerId).knowledge.includes('pathfinding')?2:1);
    const length=o.points.slice(1).reduce((sum,p,i)=>sum+distanceM(o.points[i],p,w.radius),0);
    const maxDays=transportTrailDays({points:[town.position,o.position],distanceM:range,effortM:range});
    if(w.cells.pick(...o.position)!==w.cells.row(o.cell)||length>range+1||o.days>maxDays)return false;
   }
   if(row.phase!=='outbound'&&(row.cell!==o.cell||!row.position.every((p,i)=>p===o.position[i])))return false;
  }
 }
 for(const town of towns.values())if(militaryWorkers(s,town.id)>Math.max(0,militaryEligible(s,town)-legacyMilitia(s,town))||
  (formationIndex(s).byTown.get(town.id)?.length??0)>rules.maxPerTown)return false;
 for(const row of m.wars){
  if(!row||!owners.has(row.a)||!owners.has(row.b)||row.a>=row.b||row.key!==pairKey(row.a,row.b)||pairs.has(row.key)||
   !['war','peace'].includes(row.status)||row.turn!==undefined&&(!Number.isSafeInteger(row.turn)||row.turn<0)||!Number.isSafeInteger(row.since)||row.since<0||row.since>s.day||
   row.truceUntil!==(row.status==='peace'?row.since+rules.truceDays:0))return false;
  if(row.status==='war'&&(row.a===s.playerId||row.b===s.playerId)){
   const rel=s.council?.relations[row.a===s.playerId?row.b:row.a];
   if(!rel?.embargo||rel.pact||rel.access||rel.tradePact)return false;
  }
  pairs.add(row.key);
 }
 return true;
}
