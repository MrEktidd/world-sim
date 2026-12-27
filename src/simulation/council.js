import {policyBlocker,priorityBlocker,applyGovernancePlan} from './governance-plan.js';
import {atWar,militaryRoom,warBetween,stationedStrength,retreatForeignGarrisons} from './military-state.js';
import {spoilCargo} from './perishables.js';
import {splitAges,validAges} from './stock-age.js';
import {exchangeRules} from '../definitions/exchange.js';
import {complementaryTrade,usefulTradeTerms} from './market-summary.js';
import {foodReserveDays} from './economic-policy.js';
import {rivalFoodInvitation,invitationBlocker,tradeableStock,tradeTowns,validateDeal,validTradeTerms,validExchange,survivesJourney,contractSuspension} from './exchange.js';
import {registry,isPlayerResource} from '../resources/registry.js';
import {worksiteSpatial} from './geographic.js';
import {manageSurplus} from './rivals.js';
import {transportCapacity,transportTrailDays} from './transport.js';
import {priorities,offers,parties,agreements,strategies,militia,policies,projects,situations} from '../definitions/civilization.js';
import {economicIndex,localDepositPlan,localInventories,workforceSummary,transaction} from './economy.js';
import {recordEconomicTransactions} from './economic-history.js';
import {inventoryId,availableQuantity,movedParcelAges,withdrawParcel,depositParcel,splitCondition,validCondition} from './inventory.js';
import {edibleStock,rationScale,settlementFood} from './food.js';
import {addQuantity,quantityFromTicks,quantityTicks,validInventoryQuantity} from './quantity.js';
import {cohortTotal} from './demographics.js';
import {settlementPosition} from './foundation.js';
import {landTrail} from '../world/land-trail.js';
import {distanceM} from '../world/operating-region.js';
import {landArea} from '../world/hydrology.js';
import {worksiteFoodDecline} from './extraction.js';
import {synchronizePopulationDynamics} from './population.js';
import {establishOutpost,foundingPartyPlan} from './founders.js';
import {recentFoodCoverage,settlementRankFacts,settlementRecognition} from './settlement-rank.js';
import {regionalSeatRules,regionalSeatStatuses} from './regional-seats.js';

export const council=s=>s.council??{policies:{},relations:{},surveyed:[],claims:{},missions:[],duty:{},force:0,trades:0};
const capital=(s,n=s.nations[0])=>economicIndex(s).holders.get(n.capitalId);
const stock=(s,t)=>s.inventories[inventoryId(t.id)];
const knows=(s,id)=>s.nations[0].knowledge.includes(id);
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
// Keep existing chronicle text stable for restored campaigns.
export const caravanOutcomeText=Object.freeze({
 trade:'Caravan returned · trade completed.',
 gift:'Caravan returned · gift completed.',
 recall:'Cancelled exchange cargo returned to its original owners.'
});
const log=(s,text)=>({...s,events:[...s.events,{type:'council',day:s.day,text}]});
export const completed=(s,key)=>s.facilities.some(site=>site.ownerId===s.playerId&&site.lifecycle==='established'&&site.definitionId===projects[key].id);
const baseCapacity=s=>3+4*Number(Boolean(s.nations.find(nation=>nation.id===s.playerId)?.knowledge.includes('charters')))+6*Number(completed(s,'councils'));
const seatBonus=seats=>regionalSeatRules.districts*seats.filter(seat=>seat.active).length;
export const capacity=s=>baseCapacity(s)+seatBonus(regionalSeatStatuses(s));
export function territorialAdministration(s){
 const seats=regionalSeatStatuses(s),base=baseCapacity(s),bonus=seatBonus(seats),used=Object.keys(council(s).claims).length;
 const limit=base+bonus;
 return {base,bonus,limit,used,available:Math.max(0,limit-used),overCapacity:Math.max(0,used-limit),seats};
}
export function townReport(s,t,w){
 const facts=settlementRankFacts(s,t);
 const {jobs,people}=facts,types=Object.keys(jobs);
 const focus=types.sort((a,b)=>jobs[b]-jobs[a])[0]??'Subsistence';
 const days=settlementFood(s,t,w.radius).days??0;
 const {rank,promotion}=settlementRecognition(s,t,days,facts);
 const p=t.ownerId===s.playerId?council(s).policies:{};
 const wellbeing=Math.max(0,Math.min(100,Math.round(40*Math.min(1,t.housing/(people||1))+Math.min(40,days*4)+
  Math.min(20,types.length*5)+(p.reserves?5:0)-(p.recruitment?10:0)-(p.food&&days<10?10:0))));
 const alerts=[];
 if(days<7)alerts.push(situations.hunger);
 if(t.housing<people)alerts.push(situations.housing);
 if(worksiteFoodDecline(s,t).declining.length)alerts.push(situations.decline);
 return {rank,promotion,people,days,focus,wellbeing,alerts,mealCoverage:recentFoodCoverage(s,t),shortfall:s.meals[t.id]?.shortfall??0};
}
function pay(s,t,goods,command,w){
 for(const [resourceId,amount] of Object.entries(goods)){
  check(availableQuantity(stock(s,t),resourceId)>=amount,'Requires '+amount+' '+resourceId+' at '+t.name+'.');
  s=command(s,{type:'withdraw-goods',inventoryId:inventoryId(t.id),ownerId:t.ownerId,resourceId,amount},w);
 }
 return s;
}
function provision(s,t,rations,command,w){
 let left=rations*rationScale;
 for(const {inventory,id,hunger,ticks} of edibleStock(s,t,w.radius)){
  const take=Math.min(ticks,Math.ceil(left/hunger));
  s=command(s,{type:'withdraw-goods',ownerId:t.ownerId,inventoryId:inventory.id,resourceId:id,amount:quantityFromTicks(id,take)},w);
  left-=take*hunger;
  if(left<=0)return s;
 }
 throw Error('Requires '+rations+' unreserved rations at '+t.name+'.');
}
function contact(c,n){
 return c.relations[n.id]??={standing:n.personality==='Merchant'?5:0,access:false,pact:false};
}
function transferCell(s,cell,id){
 const update=row=>row.cell===cell?{...row,jurisdictionId:id,extraterritorial:false}:row;
 check(![...s.settlements,...s.facilities].some(a=>a.cell===cell&&a.ownerId!==id),'Occupied sites cannot be annexed.');
 return retreatForeignGarrisons({...s,owners:{...s.owners,[cell]:id},settlements:s.settlements.map(update),facilities:s.facilities.map(update)},cell,id);
}
export function frontier(s,w,id=s.playerId){
 const cells=new Set();
 for(const [cell,owner] of Object.entries(s.owners)){
  if(owner!==id)continue;
  for(const near of w.cells.neighbors(w.cells.row(+cell))){
   if(s.owners[near]!==id&&landArea(w.cells.data,w.cells.row(near)))cells.add(near);
  }
 }
 return [...cells];
}
// Survey parties may continue beyond a known, open district without
// annexing it. Claims still have to touch the current political border.
export function explorationFrontier(s,w){
 const c=council(s),seen=new Set(c.surveyed),result=new Set(frontier(s,w));
 for(const cell of seen){
  const host=s.owners[cell];
  if(host&&host!==s.playerId&&!c.relations[host]?.access)continue;
  for(const id of w.cells.neighbors(w.cells.row(cell))){
   if(!seen.has(id)&&s.owners[id]!==s.playerId&&landArea(w.cells.data,w.cells.row(id)))result.add(id);
  }
 }
 return [...result];
}
const trails=new WeakMap();
export function journey(w,from,to,range=250000){
 const key=[...from,...to,range,w.radius].join(',');
 if(!trails.has(w))trails.set(w,new Map());
 const cache=trails.get(w);
 if(cache.has(key))return cache.get(key);
 const days=estimate(w,from,to,range);
 if(cache.size>=512)cache.delete(cache.keys().next().value);
 cache.set(key,days);
 return days;
}
function estimate(w,from,to,range){
 if(distanceM(from,to,w.radius)>range)return null;
 const trail=landTrail(w,from,to,{maxDistanceM:range,maxNodes:1500,maxSamples:24000});
 return trail&&trail.effortM<=range?transportTrailDays(trail):null;
}
export function reach(s){
 return 85000*(knows(s,'pathfinding')?2:1)*(council(s).policies.expansion?2:1);
}
export function caravanDays(s,w,n,origin=capital(s),destination=capital(s,n)){
 const range=reach(s)*(council(s).relations[n.id]?.access?3:1);
 const days=journey(w,origin.position,destination.position,range);
 return days?Math.ceil(days*2/(knows(s,'pack-trains')?2:1)):null;
}
export function frontierPlan(s,w,cell){
 const row=w.cells.row(cell),area=landArea(w.cells.data,row)*w.radius**2;
 const position=settlementPosition(w.cells,cell);
 const days=journey(w,capital(s).position,position,reach(s));
 const km=distanceM(capital(s).position,position,w.radius)/1000;
 return {area,position,days,km,stone:Math.max(1,Math.ceil(area/1000))};
}
function mobilize(s,c){
 const t=capital(s);
 c.duty=missionDuty(t.id,c);
 return {...s,council:c};
}
function missionDuty(capitalId,c){
 const duty={[capitalId]:c.force};
 for(const m of c.missions){
  const origin=m.originId??capitalId;
  duty[origin]=(duty[origin]??0)+m.crew;
 }
 return duty;
}
export function exchangeTravel(state,world,key,from,to){
 const n=state.nations.find(n=>n.id===key),{origin,destination}=tradeTowns(state,key,from,to);
 return n&&origin?.ownerId===state.playerId&&destination?.ownerId===key?caravanDays(state,world,n,origin,destination):null;
}
function sendExchange(state,w,terms,command,{actorId=state.playerId,relation=state.council?.relations[terms.key],contractId,travel}={}){
 const days=travel??exchangeTravel(state,w,terms.key,terms.from,terms.to);
 const {origin,destination}=validateDeal(state,w,terms,days,{actorId,relation});
 if(actorId!==state.playerId){
  const food=settlementFood(state,origin,w.radius),partnerFood=settlementFood(state,destination,w.radius);
  const edible=id=>Boolean(registry.definitions.get(id)?.components.food);
  check((food.days>=7||edible(terms.get))&&(partnerFood.days>=7||edible(terms.give)),'Food-insecure settlements suspend ordinary exports until supplies recover.');
  check(food.rations>=food.demand*Math.max(1,foodReserveDays(origin))+days*exchangeRules.crew+(registry.definitions.get(terms.give)?.components.food?.hunger??0)*terms.q,'Travel provisions would draw on protected food.');
  check(survivesJourney(state,origin,terms.give,terms.q,days)&&survivesJourney(state,destination,terms.get,terms.k,days),'Cargo would spoil before arrival.');
 }
 // Quotes include travel rations. Commit the parcels before drawing those
 // rations so the same food cannot pay both purposes.
 let next=state,out,back;
 [next,out]=load(next,origin,destination,terms.give,terms.q);
 [next,back]=load(next,destination,origin,terms.get,terms.k);
 next=provision(next,origin,days*exchangeRules.crew,command,w);
 const c=next.council;
 c.missions.push({action:'trade',key:terms.key,originId:origin.id,negotiated:true,
  crew:exchangeRules.crew,due:state.day+days,departureDay:state.day,returnDays:Math.max(1,Math.ceil(days/2)),cargo:[out,back],
  ...(actorId!==state.playerId?{actorId,contractId}:{} )});
 return mobilize(next,c);
}
// One inventory and food assessment per partner, shared by proposal
// ranking and the player's acceptance preview. Re-evaluate on departure.
export function market(s,n,w){
 const t=capital(s,n),inv=stock(s,t),ours=stock(s,capital(s));
 const hungry=settlementFood(s,t,w.radius).days<10;
 const rel=council(s).relations[n.id];
 const floor=council(s).policies.reserves?10:0;
 const edible=id=>Boolean(registry.definitions.get(id)?.components.food);
 const rows=[];
 for(const [offer,[give,q,get,k]] of offers.entries()){
  const available=availableQuantity(ours,give),surplus=availableQuantity(inv,get);
  const wanted=availableQuantity(inv,give);
  if(offer>=5&&(!available||!surplus))continue;
  const need=hungry&&edible(give);
  const accepted=!rel?.exportBlocked?.includes(give)&&rel?.standing>=-10&&surplus>=k+(get==='tools'?4:2)&&
   !(hungry&&edible(get))&&(need||n.personality==='Merchant'||wanted<q*6||surplus>k*4);
  const enough=available>=q+floor;
  const score=accepted&&enough?(need?10:1)*surplus/k/(1+wanted/q):0;
  rows.push({offer,give,q,get,k,accepted,enough,score});
 }
 return rows.sort((a,b)=>b.score-a.score);
}
export function caravanBlocker(s,w,n,days,[id,amount,get,count]){
 if(council(s).relations[n.id]?.exportBlocked?.includes(id))return 'This good is restricted for exports to this partner.';
 if(!days)return 'No reachable caravan trail.';
 const t=capital(s),crew=parties.trade;
 if(workforceSummary(s,t).unassigned<crew)return 'Free '+crew+' capital workers.';
 if(amount>transportCapacity(id,crew)||(get&&count>transportCapacity(get,crew)))return 'The load exceeds caravan capacity.';
 if(availableQuantity(stock(s,t),id)<amount+(council(s).policies.reserves?10:0))return 'Insufficient exportable '+id+'.';
 // Outgoing food cannot simultaneously supply the travellers.
 const supply=registry.definitions.get(id)?.components.food?load(s,t,capital(s,n),id,amount)[0]:s;
 const needed=days*crew;
 let left=needed*rationScale;
 for(const {hunger,ticks} of edibleStock(supply,t,w.radius)){
  left-=hunger*ticks;
  if(left<=0)return tradeableStock(s,w,t,id,needed)>=amount?null:'Insufficient exportable '+id+'.';
 }
 return 'Requires '+needed+' unreserved rations at '+t.name+'.';
}
function load(s,t,to,id,amount){
 const inv=stock(s,t),parcel=withdrawParcel(inv,id,amount);
 const ages=movedParcelAges(s,id,amount,parcel.ages,inv);
 return [{...s,inventories:{...s.inventories,[inv.id]:parcel.inventory}},{from:t.id,to:to.id,id,amount,condition:parcel.condition??null,...(ages?{ages}:{})}];
}
function receiveCaravan(state,world,mission){
 const inventories={...state.inventories},foodDeliveries={...state.foodDeliveries},events=[];
 for(const parcel of mission.cargo){
  const {from,to,id,amount}=parcel;
  const target=mission.returning?from:to,source=inventories[inventoryId(from)];
  const candidates=mission.negotiated?localInventories(state,target,world.radius).map(i=>inventories[i.id]):[inventories[inventoryId(target)]];
  const {placements,outstanding}=localDepositPlan(candidates,id,quantityTicks(id,amount));
  if(outstanding)return null;
  let condition=parcel.condition??undefined,ages=parcel.ages,left=amount;
  for(const {inventory,amount:quantity} of placements){
   const wear=splitCondition(id,condition,quantity,left),age=splitAges(ages,id,quantity);
   inventories[inventory.id]=depositParcel(inventory,id,quantity,wear.taken,movedParcelAges(state,id,quantity,age.taken,null,inventory));
   condition=wear.remaining;ages=age.left;left-=quantity;
   if(!mission.returning)events.push(transaction(state,'delivery','distribution',id,quantity,{from:source,to:inventory}));
  }
  if(!mission.returning&&registry.definitions.get(id)?.components.food){
   const delivered=foodDeliveries[to]??{};
   foodDeliveries[to]={...delivered,[id]:addQuantity(id,delivered[id]??0,amount)};
  }
 }
 return recordEconomicTransactions({...state,inventories,foodDeliveries},events);
}
export function civicCommand(state,input,w,command){
 const {action,key,cell}=input;
 check(state?.playerId,'Found a capital first.');
 const c=structuredClone(council(state)),t=capital(state);
 check(cohortTotal(t.cohorts)>0,'Your capital needs residents.');
 let s={...state,council:c};
 const free=workforceSummary(s,t).unassigned;
 const requireStudy=id=>check(!id||knows(s,id),'Research '+id+' first.');
 const send=(mission,days,crew)=>{
  check(free>=crew,'Free '+crew+' capital workers.');
  s=provision(s,t,days*crew,command,w);
  c.missions.push({...mission,crew,due:s.day+days});
 };
 if(action==='recall'){
  const mission=c.missions[key];
  check(!mission?.actorId,'Choose your own caravan.');
  check(mission?.blocked&&mission.cargo&&!mission.returning,'Choose a caravan waiting to unload.');
  c.missions[key]={...mission,returning:true,blocked:false,due:s.day+(mission.returnDays??1)};
  s=log(s,'Exchange cancelled. The caravan is returning each lot to its original owner.');
 }else if(action==='mandate'){
  const enacted=applyGovernancePlan(s,input);
  return mobilize(enacted,enacted.council);
 }else if(action==='priority'){
  const town=economicIndex(s).holders.get(input.townId);
  check(town?.definitionId==='settlement'&&town.ownerId===s.playerId&&Object.hasOwn(priorities,key),'Choose your settlement and a priority.');
  requireStudy(priorities[key].knowledge);
  s={...s,settlements:s.settlements.map(row=>row===town?{...town,priority:key}:row)};
 }else if(action==='policy'){
  check(Object.hasOwn(policies,key),'Unknown policy.');
  const blocked=policyBlocker(s,s.nations.find(n=>n.id===s.playerId),key,!c.policies[key]);
  if(blocked?.type==='research')requireStudy(blocked.id);
  check(blocked?.type!=='militia','Stand down the militia before changing recruitment.');
  c.policies[key]=!c.policies[key];
  if(key==='labour')s={...s,nations:s.nations.map(n=>n.id===s.playerId?{...n,guildLabour:c.policies[key]}:n)};
 }else if(action==='recruit'){
  const size=c.policies.recruitment?militia.levy:militia.regular;
  const {militaryMinimumAge:min,militaryMaximumAge:max}=s.laborPolicy;
  const adults=Object.entries(t.cohorts).reduce((a,[age,count])=>a+(+age>=min&&+age<=max?count:0),0);
  check(!c.force&&free>=size&&adults>=size&&militaryRoom(s,t)>=size,'Free '+size+' workers and ensure enough adults aged '+min+'–'+max+'.');
  s=provision(s,t,size*3,command,w);
  if(availableQuantity(stock(s,t),'spear-kit')>=1)s=pay(s,t,{'spear-kit':1},command,w);
  else s=pay(s,t,{tools:militia.tools},command,w);
  c.force=size;
 }else if(action==='dismiss'){
  c.force=0;c.patrol=false;
 }else if(action==='patrol'){
  check(c.force,'Recruit militia first.');
  if(!c.patrol)s=provision(s,t,c.force,command,w);
  c.patrol=!c.patrol;
 }else if(['scout','expedition','claim','outpost','contest'].includes(action)){
  const scouting=action==='scout'||action==='expedition';
  const options=scouting?explorationFrontier(s,w):frontier(s,w);
  check(options.includes(cell)||action==='outpost'&&s.owners[cell]===s.playerId,'Select an adjacent land cell.');
  const {days,stone}=frontierPlan(s,w,cell);
  check(days,'Beyond land supply range. Research Pathfinding or adopt Frontier mandate.');
  const foreign=s.nations.find(n=>n.id===s.owners[cell]&&n.id!==s.playerId);
  if(scouting){
   check(!c.missions.some(m=>m.cell===cell),'Party already en route.');
   send({action,cell},days*2,parties[action]);
  }else{
   check(c.surveyed.includes(cell),'Survey this cell first.');
   if(action==='outpost'){
    s=establishOutpost(s,w,{originId:t.id,cell,rangeM:reach(s),population:12,foodDays:7,name:'March '+cell},command);
   }else{
    check(Object.keys(c.claims).length<capacity(s),'Administration at capacity. Review Council halls and regional seats in Government.');
    check(free>=3,'Free three workers for the claim.');
    s=provision(s,t,days*6,command,w);
    s=pay(s,t,{stone},command,w);
    let won=true;
    if(foreign){
     const rel=contact(c,foreign);
     check(!atWar(s,s.playerId,foreign.id)&&!(warBetween(s,s.playerId,foreign.id)?.truceUntil>s.day),'Use Military formations during war; respect the truce.');
     check(action==='contest'&&c.force&&!rel.pact,'Requires militia and no non-aggression pact.');
     check(!s.settlements.some(a=>a.cell===cell),'Settlements cannot be captured.');
     if(rel.access){
      const spatial=worksiteSpatial(w,s.stockResolutionM);
      check(!s.facilities.some(a=>a.ownerId===s.playerId&&a.region&&
       spatial.query(a.position,a.region).intersections.some(hit=>s.owners[hit.cell]===foreign.id)),
       'Withdraw your worksites from this nation before revoking passage.');
     }
     const defence=borderStrength(s,foreign,w)+stationedStrength(s,cell,foreign.id);
     won=c.force*(knows(s,'drill')?2:1)+(c.patrol?2:0)>defence;
     rel.standing-=30;rel.access=false;rel.grievances=(rel.grievances??0)+1;
     s=casualty(s,c,won?capital(s,foreign):t,command,w);
     s=log(s,won?'Militia secured cell '+cell+'.':'Repulsed at cell '+cell+'.');
    }
    if(won){
     s=transferCell(s,cell,s.playerId);
     c.claims[cell]=true;
     s=log(s,'Claimed cell '+cell+'.');
     if(c.policies.expansion)for(const rel of Object.values(c.relations))rel.standing-=3;
    }
   }
  }
 }else{
  const n=s.nations.find(n=>n.id===key),rel=c.relations[key];
  check(n&&rel,'Discover this civilization first.');
  if(atWar(s,s.playerId,key))check(['recall','cancel-exchange','prefer-partner','restrict-export'].includes(action),'End the war before opening diplomatic or trade agreements.');
  if(action==='prefer-partner'){
   check(typeof input.preferred==='boolean','Choose whether to prefer this trading partner.');
   rel.preferred=input.preferred;
  }else if(action==='restrict-export'){
   const {resourceId,restricted}=input;
   check(typeof restricted==='boolean'&&isPlayerResource(resourceId)&&registry.definitions.get(resourceId)?.components.storage,'Choose a storable good and export policy.');
   const ids=new Set(rel.exportBlocked??[]);if(restricted)ids.add(resourceId);else ids.delete(resourceId);
   rel.exportBlocked=[...ids].sort();
  }else if(action==='exchange'||action==='charter-exchange'){
   const {from,to,give,get,q,k,interval}=input,terms={key,from,to,give,get,q,k};
   if(action==='charter-exchange'){
    check(rel.tradePact&&exchangeRules.intervals.includes(interval),'Agree a trade pact and choose a valid interval.');
    check((c.contracts?.length??0)<exchangeRules.contractLimit,'There are too many recurring agreements.');
    check(!c.contracts?.some(row=>row.from===from&&row.to===to&&row.give===give&&row.get===get),'This exchange already has a recurring agreement.');
    s=sendExchange(s,w,terms,command);
    c.contracts=[...(c.contracts??[]),{...terms,interval,due:s.day+interval,paused:false}];
   }else{
    if(input.invitationDay!==undefined){
     const reason=invitationBlocker(s,w,{...terms,invitationDay:input.invitationDay},exchangeTravel(s,w,key,from,to));
     check(!reason,reason);
    }
    s=sendExchange(s,w,terms,command);
   }
   if(action==='exchange'&&c.invitations)c.invitations=c.invitations.filter(offer=>offer.key!==key);
  }else if(action==='cede-dispute'){
   check(rel.dispute!==undefined&&c.claims[rel.dispute],'There is no outstanding territorial demand.');
   check(!s.settlements.some(town=>town.cell===rel.dispute)&&!s.facilities.some(site=>site.cell===rel.dispute),
    'Remove local facilities before ceding the district.');
   const district=rel.dispute;
   s=transferCell(s,district,key);
   delete c.claims[district];delete rel.dispute;
   rel.standing+=8;
   rel.grievances=Math.max(0,(rel.grievances??0)-1);
   s=log(s,'Ceded district '+district+' to '+n.name+'.');
  }else if(action==='cancel-exchange'){
   const index=input.index;
   check(Number.isInteger(index)&&c.contracts?.[index]?.key===key,'Choose an agreement with this civilization.');
   c.contracts.splice(index,1);
  }else if(action==='embargo'){
   rel.embargo=!rel.embargo;
   if(rel.embargo){rel.tradePact=false;rel.grievances=(rel.grievances??0)+1;rel.standing-=8;}
   s=log(s,(rel.embargo?'Embargo imposed on ':'Embargo lifted against ')+n.name+'.');
  }else if(action==='trade-pact'){
   check(!rel.embargo&&rel.standing>=exchangeRules.treatyStanding,'Build standing and lift any embargo first.');
   rel.tradePact=true;
   s=log(s,n.name+' agreed to a trade pact.');
  }else if(action==='access'||action==='pact'){
   if(action==='pact')requireStudy('envoys');
   check(rel.standing>=agreements[action],'Improve standing with a gift or trade.');
   rel[action]=true;
   delete rel.dispute;
   s=log(s,n.name+' accepted '+(action==='access'?'territorial access':'non-aggression')+'.');
  }else{
   check(action==='gift'||action==='trade','Unknown diplomatic action.');
   check(action==='gift'||!rel.embargo,'Trade is suspended under the embargo.');
   const other=capital(s,n),days=caravanDays(s,w,n);
   check(days,'No reachable caravan trail.');
   const gift=action==='gift',offer=gift?['tools',2]:Number.isInteger(input.offer)&&offers[input.offer];
   check(Array.isArray(offer)&&(gift||market(s,n,w).find(row=>row.offer===input.offer)?.accepted),'Offer declined. Check foreign reserves.');
   const [id,amount,get,count]=offer;
   const blocker=caravanBlocker(s,w,n,days,offer);
   if(!gift)check(tradeableStock(s,w,other,get)>=count,'The partner must keep their local reserves.');
   check(!blocker,blocker);
   let parcel;
   [s,parcel]=load(s,t,other,id,amount);
   const cargo=[parcel];
   if(!gift){
    [s,parcel]=load(s,other,t,get,count);
    cargo.push(parcel);
   }
   send({action,key,cargo,returnDays:Math.max(1,Math.ceil(days/2))},days,parties[action]);
  }
 }
 return mobilize(s,c);
}
function casualty(s,c,t,command,w){
 const cohorts={...t.cohorts};
 const age=Object.keys(cohorts).find(a=>+a>=18&&+a<=45&&cohorts[a]);
 if(!age)return s;
 if(!--cohorts[age])delete cohorts[age];
 if(t.ownerId===s.playerId&&c.force&&!--c.force)c.patrol=false;
 s=mobilize(s,c);
 return command(s,{type:'update-demographics',ownerId:t.ownerId,settlementId:t.id,cohorts},w);
}
function migrate(s,w){
 const towns=s.settlements.filter(t=>t.ownerId===s.playerId&&cohortTotal(t.cohorts));
 if(towns.length<2)return s;
 const rows=towns.map(t=>({t,...townReport(s,t,w)})).sort((a,b)=>a.wellbeing-b.wellbeing);
 const from=rows[0],to=rows.at(-1);
 if(to.wellbeing-from.wellbeing<10||to.days<7||to.t.housing-to.people<2||!journey(w,from.t.position,to.t.position))return s;
 const plan=foundingPartyPlan(s,from.t,2);
 if(!plan||plan.workersRemaining<plan.assigned)return s;
 const cohorts={...to.t.cohorts};
 for(const [age,count] of Object.entries(plan.party))cohorts[age]=(cohorts[age]??0)+count;
 const settlements=s.settlements.map(t=>t===from.t?{...t,cohorts:plan.remaining}:t===to.t?{...t,cohorts}:t);
 return synchronizePopulationDynamics(s,{...s,settlements},{originId:from.t.id,destinationId:to.t.id});
}
export function borderStrength(s,n,w){
 const t=capital(s,n),staff=workforceSummary(s,t);
 const recruits=Math.min(staff.unassigned,strategies[n.personality]?.defence??4);
 return Math.min(recruits,availableQuantity(stock(s,t),'tools')*2)*
  (settlementFood(s,t,w.radius).days>=3?1:.5)*(n.knowledge.includes('drill')?1.5:1);
}
function expand(s,c,n,w,command){
 const t=capital(s,n);
 if(settlementFood(s,t,w.radius).days<12||workforceSummary(s,t).unassigned<3)return s;
 const candidates=frontier(s,w,n.id);
 const rel=c.relations[n.id];
 const open=candidates.filter(id=>!s.owners[id]);
 const militaryConflict=warBetween(s,s.playerId,n.id);
 const disputed=candidates.filter(id=>c.claims[id]&&!rel?.pact&&!rel?.access&&militaryConflict?.status!=='war'&&!(militaryConflict?.truceUntil>s.day));
 const pool=disputed.length?disputed:open;
 if(!pool.length)return s;
 const cell=disputed.includes(rel?.dispute)?rel.dispute:pool[Math.floor(s.day/90)%pool.length];
 if(s.facilities.some(a=>a.cell===cell&&a.ownerId!==n.id)||s.settlements.some(a=>a.cell===cell))return s;
 let position;
 try{position=settlementPosition(w.cells,cell);}catch{return s;}
 const days=journey(w,t.position,position,n.knowledge.includes('pathfinding')?170000:85000);
 if(!days||settlementFood(s,t,w.radius).rations<days*6)return s;
 const stone=Math.max(1,Math.ceil(landArea(w.cells.data,w.cells.row(cell))*w.radius**2/1000));
 if(availableQuantity(stock(s,t),'stone')<stone)return s;
 s=provision(s,t,days*6,command,w);
 if(c.claims[cell]){
  const rel=contact(c,n);
  if(rel.dispute!==cell){
   rel.dispute=cell;
   return log(s,n.name+' contests cell '+cell+'. Negotiate passage or prepare a defence.');
  }
  rel.standing-=5;
  const defence=c.force*(knows(s,'drill')?2:1)+(c.patrol?3:0)+(completed(s,'palisades')?4:0)+stationedStrength(s,cell,s.playerId);
  if(defence>=borderStrength(s,n,w))return log(casualty(s,c,t,command,w),'Defenders held cell '+cell+' against '+n.name+'.');
  delete c.claims[cell];
  if(c.force)s=casualty(s,c,capital(s),command,w);
  s=log(s,n.name+' took cell '+cell+'.');
 }
 s=pay(s,t,{stone},command,w);
 return transferCell(s,cell,n.id);
}
const foreignKey=(a,b)=>JSON.stringify([a,b].sort());
const foreignRelation=(c,a,b)=>c.foreignRelations?.[foreignKey(a,b)]??{standing:0,tradePact:false,embargo:false};
const foreignLegal=(s,c,a,b)=>!atWar(s,a,b)&&!foreignRelation(c,a,b).embargo;
const foreignTravel=(s,w,origin,destination)=>{
 const actor=s.nations.find(n=>n.id===origin.ownerId);
 const distance=85000*(actor.knowledge.includes('pathfinding')?2:1);
 const days=journey(w,origin.position,destination.position,distance);
 return days?Math.ceil(days*2/(actor.knowledge.includes('pack-trains')?2:1)):null;
};
export function commercialObligations(state){
 const c=council(state);
 const local=(c.contracts??[]).filter(d=>!contractSuspension(state,d));
 const foreign=(c.foreignContracts??[]).filter(d=>!contractSuspension(state,d));
 return [...local,...foreign].flatMap(d=>[[d.from,d.to,d.give,d.q],[d.to,d.from,d.get,d.k]].map(([originId,destinationId,good,amount])=>({
  contractId:d.id??JSON.stringify([d.from,d.to,d.give,d.get]),originId,destinationId,good,amount,interval:d.interval,due:d.due
 })));
}
function foreignCommerce(s,w,command,c){
 const actors=s.nations.slice(1);
 if(actors.length<2)return s;
 let contracts=c.foreignContracts??[];const active=c.missions;
 // One recurring dispatch and one geographically bounded market review per day.
 const agreement=contracts.find(row=>!row.paused&&row.due<=s.day);
 if(agreement){
  try{
   check(foreignLegal(s,c,agreement.actorId,agreement.key),'Trade suspended.');
   if(active.some(m=>m.contractId===agreement.id)){agreement.due=s.day+7;throw Error('Previous caravan still underway.');}
   const {origin,destination}=tradeTowns(s,agreement.key,agreement.from,agreement.to,agreement.actorId);
   check(origin&&destination,'Settlement unavailable.');
   const travel=foreignTravel(s,w,origin,destination);
   check(usefulTradeTerms(s,w,origin,destination,agreement),'The agreed goods no longer meet both settlements’ current demand or useful payment needs.');
   s=sendExchange(s,w,agreement,command,{actorId:agreement.actorId,relation:foreignRelation(c,agreement.actorId,agreement.key),contractId:agreement.id,travel});
   agreement.due=s.day+agreement.interval;delete agreement.lastSkip;delete agreement.failedReviews;
  }catch(error){
   agreement.due=s.day+7;agreement.lastSkip=String(error.message).slice(0,160);
   if(!active.some(m=>m.contractId===agreement.id)){
    agreement.failedReviews=(agreement.failedReviews??0)+1;
    if(agreement.failedReviews>=4){contracts=contracts.filter(d=>d!==agreement);c.foreignContracts=contracts;}
   }
  }
 }
 if(s.day%3!==0)return s;
 const actor=actors[(Math.floor(s.day/3)-1)%actors.length],origin=capital(s,actor);
 if(!origin||s.day<30||contracts.length>=actors.length*2||
  active.some(m=>m.actorId===actor.id)||workforceSummary(s,origin).unassigned<exchangeRules.crew)return s;
 const nearest=actors.filter(n=>n.id!==actor.id&&foreignLegal(s,c,actor.id,n.id)&&!contracts.some(d=>d.actorId===actor.id&&d.key===n.id||d.actorId===n.id&&d.key===actor.id))
  .map(n=>({n,t:capital(s,n)})).filter(row=>row.t)
  .map(row=>({...row,distance:distanceM(origin.position,row.t.position,w.radius)}))
  .filter(row=>row.distance<=85000*(actor.knowledge.includes('pathfinding')?2:1))
  .sort((a,b)=>a.distance-b.distance||a.n.id.localeCompare(b.n.id)).slice(0,3);
 for(const {n,t} of nearest){
  const travel=foreignTravel(s,w,origin,t);
  if(!travel)continue;
  const rel=foreignRelation(c,actor.id,n.id),offer=complementaryTrade(s,w,origin,t,travel,rel);
  if(!offer)continue;
  const {give,get,q,k}=offer;
  const id=JSON.stringify([actor.id,n.id,origin.id,t.id,give,get]);
  const terms={id,actorId:actor.id,key:n.id,from:origin.id,to:t.id,give,get,q,k,interval:30,due:s.day+30,paused:false};
  try{s=sendExchange(s,w,terms,command,{actorId:actor.id,relation:rel,contractId:id,travel});}
  catch{continue;}
  c.foreignRelations??={};c.foreignRelations[foreignKey(actor.id,n.id)]=rel;
  c.foreignContracts=[...contracts,terms];
  break;
 }
 return s;
}
export function civicDay(state,w,command){
 if(!state.council&&state.nations.length<2)return state;
 const prior=council(state);
 const monthly=state.day%30===0;
 const rivals=[];
 for(let i=1+(state.day-1)%90;i<state.nations.length;i+=90){
  const n=state.nations[i];
  if(strategies[n.personality]&&state.day>60&&(state.day-i)%strategies[n.personality].interval===0)rivals.push(n);
 }
 const outreach=state.ageOfExchange&&state.day%exchangeRules.invitationReviewDays===0&&Object.keys(prior.relations).length>0;
 const agreementIndex=prior.contracts?.findIndex(deal=>deal.due<=state.day&&!contractSuspension(state,deal))??-1;
 const foreignReview=state.nations.length>2&&state.day>=30&&(state.day%3===0||(prior.foreignContracts??[]).some(d=>!d.paused&&d.due<=state.day));
 if(!foreignReview&&!outreach&&agreementIndex<0&&!rivals.length&&!prior.missions.some(m=>m.due<=state.day||m.cargo?.some(p=>p.ages?.some(a=>a.expiry<=state.day)))&&!(monthly&&(prior.force||prior.policies.migration||prior.policies.reserves)))return state;
 const c=structuredClone(prior);
 let s={...state,council:c};
 const pending=[];
 for(let m of c.missions){
  if(m.cargo?.some(p=>p.ages?.some(a=>a.expiry<=s.day))){
   const cargo=[],losses=[];
   for(const parcel of m.cargo){
    const {id,from}=parcel,{lost,ages}=spoilCargo(id,parcel.ages,s.day);
    const amount=addQuantity(id,parcel.amount,-lost);
    if(amount)cargo.push({...parcel,amount,ages});
    if(lost)losses.push(transaction(s,'withdraw','loss',id,lost,{from:s.inventories[inventoryId(from)]}));
   }
   s=recordEconomicTransactions(s,losses);
   if(!m.actorId)s=log(s,'Caravan provisions spoiled. The crew is returning with the remaining cargo.');
   m={...m,returning:true,spoiled:true,blocked:false,due:s.day+(m.returnDays??1),cargo};
  }
  if(m.actorId&&!m.returning&&atWar(s,m.actorId,m.key)){
   m={...m,returning:true,blocked:false,due:s.day+(m.returnDays??1)};
  }
  if(m.due>s.day){pending.push(m);continue;}
  if(m.cargo){
   const arrived=receiveCaravan(s,w,m);
   if(!arrived){
    if(m.actorId&&!m.returning&&m.blockedSince!==undefined&&s.day-m.blockedSince>=7)
     pending.push({...m,returning:true,blocked:false,due:s.day+(m.returnDays??1)});
    else pending.push({...m,blocked:true,due:s.day+1,...(m.actorId?{blockedSince:m.blockedSince??s.day}:{})});
    continue;
   }
   if(m.actorId){
    s=arrived;
    if(!m.returning){
     const [out,back]=m.cargo,rel=foreignRelation(c,m.actorId,m.key);
     c.foreignRelations??={};c.foreignRelations[foreignKey(m.actorId,m.key)]={...rel,standing:rel.standing+3};
     c.foreignHistory=[...(c.foreignHistory??[]),{day:s.day,id:m.contractId,actorId:m.actorId,key:m.key,from:out.from,to:out.to,give:out.id,q:out.amount,get:back.id,k:back.amount}].slice(-240);
    }
   }else if(m.returning)s=log(arrived,caravanOutcomeText.recall);
   else{
    s=log(arrived,caravanOutcomeText[m.action]);
    c.relations[m.key].standing+=m.action==='gift'?10:3;
    if(m.action==='trade'){
     c.trades++;
     const [out,back]=m.cargo;
     c.tradeHistory=[...(c.tradeHistory??[]),{day:s.day,key:m.key,from:out.from,to:out.to,give:out.id,q:out.amount,get:back.id,k:back.amount}].slice(-exchangeRules.historyLimit);
    }
   }
  }else{
   const cells=[m.cell];
   if(m.action==='expedition')cells.push(...w.cells.neighbors(w.cells.row(m.cell)));
   for(const id of cells){
    if(!c.surveyed.includes(id))c.surveyed.push(id);
    const n=s.nations.find(n=>n.id===s.owners[id]&&n.id!==s.playerId);
    if(n&&!c.relations[n.id]){
     contact(c,n);
     s=log(s,'First contact with '+n.name+'.');
    }
   }
   s=log(s,'Survey returned from cell '+m.cell+'.');
  }
 }
 c.missions=pending;
 s=mobilize(s,c);
 if(agreementIndex>=0){
  const agreement=c.contracts[agreementIndex];
  const busy=c.missions.some(m=>m.negotiated&&m.originId===agreement.from&&m.key===agreement.key);
  try{
   if(busy)throw Error('Previous caravan still underway.');
   s=sendExchange(s,w,agreement,command);
   agreement.due=s.day+agreement.interval;
   delete agreement.lastSkip;
  }catch(error){
   agreement.lastSkip=String(error?.message??'The exchange could not depart.').slice(0,160);
   agreement.due=s.day+7;
  }
 }
 if(monthly&&c.force){
  try{s=provision(s,capital(s),c.force*(c.patrol?6:3),command,w);}
  catch{c.force=0;c.patrol=false;s=log(s,'Militia disbanded for lack of provisions.');}
 }
 s=mobilize(s,c);
 if(monthly&&c.policies.reserves)s=manageSurplus(s,capital(s),command,w,true);
 if(monthly&&c.policies.migration)s=migrate(s,w);
 for(const n of rivals)s=expand(s,c,n,w,command);
 if(foreignReview)s=foreignCommerce(s,w,command,c);
 if(outreach){
  const ids=Object.keys(c.relations).flatMap(id=>c.relations[id].preferred?[id,id]:[id]),key=ids[Math.floor(s.day/exchangeRules.invitationReviewDays)%ids.length];
  const partner=s.nations.find(n=>n.id===key);
  const a=capital(s),b=capital(s,partner),days=caravanDays(s,w,partner,a,b);
  let proposal;
  if(!atWar(s,s.playerId,key)){
   proposal=rivalFoodInvitation(s,w,key,a,b,days);
   // A known partner may also suggest ordinary complementary exchanges.
   // The offer is projected only; the existing player-authorized acceptance
   // command remains the only dispatch path for these invitations.
   if(!proposal&&days){
    const offer=complementaryTrade(s,w,a,b,days,c.relations[key]);
    if(offer){const {give,get,q,k}=offer;proposal={day:s.day,key,from:a.id,to:b.id,give,get,q,k};}
   }
  }
  c.invitations=(c.invitations??[]).filter(offer=>offer.key!==key&&offer.day+exchangeRules.invitationLifetime>s.day);
  if(proposal)c.invitations=[...c.invitations,proposal].slice(-exchangeRules.invitationLimit);
 }
 return s;
}
export function validCouncil(s,world){
 const c=s.council;
 if(s.settlements.some(t=>t.priority!==undefined&&(!Object.hasOwn(priorities,t.priority)||
  (priorities[t.priority].knowledge&&!s.nations.find(n=>n.id===t.ownerId)?.knowledge.includes(priorities[t.priority].knowledge)))))return false;
 if(s.nations.some(n=>n.personality!==undefined&&!Object.hasOwn(strategies,n.personality)))return false;
 if(c===undefined)return true;
 const count=x=>Number.isSafeInteger(x)&&x>=0;
 const validCell=x=>count(x)&&(!world||world.cells.row(x)>=0);
 try{
  const player=s.nations.find(n=>n.id===s.playerId);
  const validMission=m=>{
   if(!count(m.due)||m.due<=s.day||!Object.hasOwn(parties,m.action)||m.crew!==parties[m.action])return false;
   if(['scout','expedition'].includes(m.action))return !m.cargo&&!m.returning&&m.returnDays===undefined&&validCell(m.cell);
   if((m.returning!==undefined&&typeof m.returning!=='boolean')||(m.blocked!==undefined&&typeof m.blocked!=='boolean')||
      (m.returnDays!==undefined&&(!count(m.returnDays)||m.returnDays<1)))return false;
   const foreign=s.nations.find(n=>n.id===m.key);
   if(!foreign||!Array.isArray(m.cargo))return false;
   const actor=m.actorId??s.playerId;
   if(m.actorId?(actor===s.playerId||m.key===s.playerId||actor===m.key||!m.negotiated||m.action!=='trade'||typeof m.contractId!=='string'||!s.nations.some(n=>n.id===actor)||!c.foreignRelations?.[foreignKey(actor,m.key)]||economicIndex(s).holders.get(m.originId)?.ownerId!==actor):!c.relations[m.key])return false;
   const [out,back]=m.cargo;
   const holders=economicIndex(s).holders;
   if(m.spoiled===true||m.consolidated===true)return m.returning===true&&m.cargo.length<=2&&m.cargo.every(p=>
    validInventoryQuantity(p.id,p.amount)&&p.amount>0&&validAges(p.id,p.ages,p.amount,s.day)&&
    [holders.get(p.from)?.ownerId,holders.get(p.to)?.ownerId].sort().join('|')===[m.key,actor].sort().join('|'));
   if(m.cargo.some(p=>!validAges(p.id,p.ages,p.amount,s.day)))return false;
   if(m.negotiated){
    const {holders}=economicIndex(s);
    return m.action==='trade'&&m.cargo.length===2&&m.originId===out.from&&
     holders.get(out.from)?.ownerId===actor&&holders.get(out.to)?.ownerId===m.key&&
     back.from===out.to&&back.to===out.from&&validTradeTerms({give:out.id,q:out.amount,get:back.id,k:back.amount})&&
     [out,back].every(p=>validCondition(p.id,p.condition??undefined,p.amount));
   }
   if(out.from!==player.capitalId||out.to!==foreign.capitalId||out.condition!=null)return false;
   if(m.action==='gift')return m.cargo.length===1&&out.id==='tools'&&out.amount===2;
   return m.cargo.length===2&&back.from===foreign.capitalId&&back.to===player.capitalId&&back.condition==null&&
    offers.some(([give,q,get,k])=>give===out.id&&q===out.amount&&get===back.id&&k===back.amount);
  };
  const validForeignParty=d=>d.actorId!==s.playerId&&d.key!==s.playerId&&d.actorId!==d.key&&
   s.nations.some(n=>n.id===d.actorId)&&s.nations.some(n=>n.id===d.key)&&
   economicIndex(s).holders.get(d.from)?.ownerId===d.actorId&&economicIndex(s).holders.get(d.to)?.ownerId===d.key&&
   typeof d.id==='string'&&d.id.length<512&&validTradeTerms(d)&&!!c.foreignRelations?.[foreignKey(d.actorId,d.key)];
  const foreignContracts=c.foreignContracts??[],foreignHistory=c.foreignHistory??[];
  if(!Array.isArray(foreignContracts)||foreignContracts.length>400||new Set(foreignContracts.map(d=>d.id)).size!==foreignContracts.length||
   !foreignContracts.every(d=>validForeignParty(d)&&exchangeRules.intervals.includes(d.interval)&&typeof d.paused==='boolean'&&count(d.due)&&(d.failedReviews===undefined||count(d.failedReviews)&&d.failedReviews<4))||
   !Array.isArray(foreignHistory)||foreignHistory.length>240||!foreignHistory.every(d=>validForeignParty(d)&&count(d.day)&&d.day<=s.day)||
   !Object.entries(c.foreignRelations??{}).every(([k,r])=>{const a=JSON.parse(k);return Array.isArray(a)&&a.length===2&&a[0]!==a[1]&&a.every(id=>id!==s.playerId&&s.nations.some(n=>n.id===id))&&Number.isSafeInteger(r.standing)&&typeof r.embargo==='boolean'&&typeof r.tradePact==='boolean';}))return false;
  return [c.force,c.trades].every(count)&&c.force<=militia.levy&&(!c.patrol||c.force>0)&&
   Boolean(player.guildLabour)===Boolean(c.policies.labour)&&
   Object.entries(c.policies).every(([id,v])=>Object.hasOwn(policies,id)&&typeof v==='boolean'&&
    (!v||!policies[id][1]||player.knowledge.includes(policies[id][1])))&&
   Object.entries(c.relations).every(([id,r])=>s.nations.some(n=>n.id===id&&id!==s.playerId)&&Number.isSafeInteger(r.standing)&&
    typeof r.pact==='boolean'&&typeof r.access==='boolean')&&
   c.surveyed.every(validCell)&&Object.keys(c.claims).every(id=>s.owners[id]===s.playerId)&&
   c.missions.every(validMission)&&validExchange(s)&&(()=>{
    const expected=missionDuty(player.capitalId,c);
    return Object.keys(expected).length===Object.keys(c.duty).length&&Object.entries(expected).every(([id,crew])=>c.duty[id]===crew);
   })();
 }catch{return false;}
}
