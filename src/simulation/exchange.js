import {exchangeRules as rules} from '../definitions/exchange.js';
import {economicIndex,localInventories,workforceSummary} from './economy.js';
import {protectedConstructionStock} from './production.js';
import {inventoryId,availableQuantity,movedParcelAges} from './inventory.js';
import {measurement,quantityFromTicks,quantityTicks,validInventoryQuantity} from './quantity.js';
import {exportQuote} from './export-reserves.js';
import {routeCrews,transportCapacity} from './transport.js';
import {settlementFood} from './food.js';
import {assessNation} from './economic-assessment.js';
import {arrivingQuantity,splitAges} from './stock-age.js';
import {registry,isPlayerResource} from '../resources/registry.js';
import {atWar} from './military-state.js';

const amount=(id,value,round=Math.floor)=>quantityFromTicks(id,round(Math.max(0,value)*10**measurement(id).precision+1e-8));
const limits=new WeakMap();

export function tradeTowns(state,key,from,to,actorId=state.playerId){
 const {holders,settlementsByOwner}=economicIndex(state);
 const local=settlementsByOwner.get(actorId)??[],foreign=settlementsByOwner.get(key)??[];
 return {origin:from===undefined?local.find(t=>t.capital):holders.get(from),
  destination:to===undefined?foreign.find(t=>t.capital):holders.get(to),local,foreign};
}

function exportContext(state,world,town){
 let info=limits.get(state);
 if(!info||info.radius!==world.radius){info={radius:world.radius,towns:new Map()};limits.set(state,info);}
 if(info.towns.has(town.id))return info.towns.get(town.id);
 const claims=protectedConstructionStock(state,world.radius,new Set([town.id])).get(town.id),store=new Map(),floors=new Map();
 const network=localInventories(state,town.id,world.radius);
 for(const route of routeCrews(state).byOrigin.get(town.id)??[])
  if(!route.paused)floors.set(route.resourceId,Math.max(floors.get(route.resourceId)??0,route.originReserve??0));
 const data={claims,floors,stocked(id){
  if(!store.has(id))store.set(id,network.reduce((sum,i)=>sum+quantityTicks(id,availableQuantity(i,id)),0));
  return store.get(id);
 }};
 info.towns.set(town.id,data);
 return data;
}
export function exportableStock(state,world,town,id,travel=0){
 const ctx=exportContext(state,world,town);
 const {ticks}=exportQuote(state,town,world.radius,id,ctx.stocked,ctx.claims,quantityTicks(id,ctx.floors.get(id)??0),travel);
 return Math.min(quantityFromTicks(id,ticks),
  availableQuantity(state.inventories[inventoryId(town.id)],id));
}
// Quotes use at most one real caravan; market stock is the total loadable surplus.
export function tradeableStock(state,world,town,id,travel=0){
 return Math.min(exportableStock(state,world,town,id,travel),transportCapacity(id,rules.crew));
}

export function worth(id){
 const def=registry.definitions.get(id);
 const unit=def.components.storage;
 return def.components.food?.hunger??def.components.exchangeValue??Math.max(2,unit.massKg*.55,unit.volumeM3*140);
}
export const priceFor=(state,origin,relation)=>Math.max(1+rules.minimumSpread,1+rules.baseSpread-relation.standing*.004-(relation.tradePact?.04:0)-
 ((economicIndex(state).bySettlement.get(origin.id)??[]).some(site=>site.definitionId==='marketplace'&&site.lifecycle==='established')?.03:0));
function demand(report,id){
 const row=report.goods.get(id);
 const food=registry.definitions.get(id).components.food;
 // An empty shelf alone is not demand. Incidental byproducts would
 // otherwise displace staples even where no workshop uses them.
 const shortage=row?.shortage>0?(row.available?1:1.5):0;
 return Math.min(3,1+shortage+(food&&report.food.days<14?1:0));
}
// The same unit has one reference value for these two depots, no matter
// which way it travels. Local demand affects it, but cannot be counted as
// a full premium on buying without also affecting the cost on selling.
// Prices reflect physically realized supply and use; editable orders,
// targets and reservations are planning signals, not new scarcity. Otherwise
// queue/cancel can inflate a sale, then reverse the same trade at a profit.
const settledFoodRations=new WeakMap();
export function scarcityPressure(report,id){
 const row=report.goods.get(id),stock=row?.stored??0;
 const need=Math.max(row?.domestic??0,(row?.history.consumption??0)*14);
 const hunger=registry.definitions.get(id)?.components.food?.hunger??0;
 let runway=0;
 if(hunger&&report.food.demand>0){
  let rations=settledFoodRations.get(report);
  if(rations===undefined){
   rations=0;
   for(const [good,entry] of report.goods)
    rations+=(registry.definitions.get(good)?.components.food?.hunger??0)*(entry.stored??0);
   settledFoodRations.set(report,rations);
  }
  runway=Math.max(0,1-rations/(report.food.demand*14));
 }
 return Math.max(runway,need/(1+stock+need));
}
export function referenceWorth(home,abroad,id){
 return worth(id)*(1+rules.scarcityPremium*(scarcityPressure(home,id)+scarcityPressure(abroad,id))/2);
}

const rationValue=id=>registry.definitions.get(id)?.components.food?.hunger??0;
function foodNeed(state,world,town){
 const food=assessNation(state,world,town.ownerId).byId.get(town.id)?.food;
 const days=food?.forecast.firstShortage;
 return Number.isInteger(days)&&days>=1&&days<=rules.invitationReviewDays&&food.demand>0?
  {days,rations:food.demand*(rules.invitationReviewDays-days+1)}:null;
}
export function survivesJourney(state,town,id,value,travel){
 const inv=state.inventories[inventoryId(town.id)];
 const {taken}=splitAges(inv.ages?.[id],id,value);
 const ages=movedParcelAges(state,id,value,taken,inv);
 return arrivingQuantity(id,value,ages,state.day+travel)>=value;
}

export function dynamicMarket(state,world,key,origin,destination,travel,{reliefRations=0}={}){
 const relation=state.council?.relations[key];
 if(!relation||relation.embargo||relation.standing<rules.minimumStanding||!origin||!destination||!travel)return [];
 const home=assessNation(state,world).byId.get(origin.id);
 const abroad=assessNation(state,world,key).byId.get(destination.id);
 if(!home||!abroad||settlementFood(state,origin,world.radius).rations<travel*rules.crew)return [];
 const exports=(town,buyer,days,include)=>Object.keys(state.inventories[inventoryId(town.id)].goods)
  .filter(id=>registry.definitions.get(id)?.components.storage&&include(id)).map(id=>{
   const stock=tradeableStock(state,world,town,id,days*rules.crew);
   const row=buyer.goods.get(id),need=demand(buyer,id),rate=worth(id,row)*need;
   const signal=row?.history.consumption??0;
   return {id,stock,rate,score:need+Math.min(1,signal/Math.max(stock,.01))+.1*Math.log1p(rate*stock)};
  }).filter(item=>item.stock>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,4);
 const sales=exports(origin,abroad,travel,id=>!relation.exportBlocked?.includes(id)&&(!reliefRations||rationValue(id)>0));
 const purchases=exports(destination,home,0,id=>!reliefRations||!rationValue(id));
 const price=priceFor(state,origin,relation);
 const rows=[];
 for(const out of sales)for(const back of purchases){
  if(out.id===back.id)continue;
  const exchangeRate=referenceWorth(home,abroad,back.id)*price/referenceWorth(home,abroad,out.id);
  const qmax=Math.min(out.stock,back.stock*exchangeRate),give=amount(out.id,qmax*.75);
  const send=reliefRations?Math.min(give,amount(out.id,reliefRations/rationValue(out.id))):give;
   const get=amount(back.id,send/exchangeRate);
   if(reliefRations&&(!survivesJourney(state,origin,out.id,send,travel)||
    !survivesJourney(state,destination,back.id,get,travel)))continue;
  if(get>0)rows.push({give:out.id,get:back.id,q:send,k:get,exchangeRate,score:out.score+back.score});
 }
 return rows.sort((a,b)=>(reliefRations?b.q*rationValue(b.give)-a.q*rationValue(a.give):0)||
  b.score-a.score).slice(0,rules.offerLimit);
}

export function rivalFoodInvitation(state,world,key,origin,destination,travel){
 if(!origin||!destination||!travel||!(state.council?.relations[key]?.standing>=0)||
  workforceSummary(state,origin).unassigned<rules.crew)return null;
 const need=foodNeed(state,world,destination);
 if(!need)return null;
 const offer=dynamicMarket(state,world,key,origin,destination,travel,{reliefRations:need.rations})[0];
 if(!offer)return null;
 const {give,get,q,k}=offer;
 return {day:state.day,key,from:origin.id,to:destination.id,give,get,q,k,need:{kind:'food',days:need.days}};
}

export function invitationBlocker(state,world,terms,travel){
 const invite=(state.council?.invitations??[]).find(row=>row.day===terms.invitationDay&&
  ['key','from','to','give','get','q','k'].every(key=>row[key]===terms[key]));
 if(!invite||state.day>=invite.day+rules.invitationLifetime)return 'This invitation is no longer available. Ask for a new exchange quote.';
 if(state.council?.relations[invite.key]?.exportBlocked?.includes(invite.give))return 'This good is restricted for exports to this partner.';
 if(!invite.need&&!travel)return null;
 const {origin,destination}=tradeTowns(state,invite.key,invite.from,invite.to);
 if(invite.need&&(!destination||!foodNeed(state,world,destination)))
  return 'This settlement no longer expects a near-term meal shortage.';
 if(travel&&origin&&
  (!survivesJourney(state,origin,invite.give,invite.q,travel)||
   !survivesJourney(state,destination,invite.get,invite.k,travel)))
  return 'The quoted cargo would now expire before reaching the other settlement.';
 return null;
}

export function validateDeal(state,world,terms,travel,{actorId=state.playerId,relation=state.council?.relations[terms.key]}={}){
 const {key,from,to,give,get,q,k}=terms,{origin,destination}=tradeTowns(state,key,from,to,actorId);
 if(!relation||relation.embargo||relation.standing<rules.minimumStanding||atWar(state,actorId,key))throw Error('Trade is suspended with this civilization.');
 if(!origin||!destination||origin.ownerId!==actorId||destination.ownerId!==key||actorId===key||
  !origin.cohorts||!Object.keys(origin.cohorts).length||!Object.keys(destination.cohorts).length||!travel)
  throw Error('Choose inhabited settlements with a reachable land trail.');
 if(!validTradeTerms(terms))throw Error('Enter two distinct goods and quantities the crew can carry.');
 if(relation.exportBlocked?.includes(give))throw Error('This good is restricted for exports to this partner.');
 if(workforceSummary(state,origin).unassigned<rules.crew)throw Error('Free two eligible workers at the sending settlement.');
 if(tradeableStock(state,world,origin,give,travel*rules.crew)<q||tradeableStock(state,world,destination,get)<k)
  throw Error('The exchange would draw on protected stock or exceed available inventory.');
 const abroad=assessNation(state,world,key).byId.get(destination.id);
 const home=assessNation(state,world,actorId).byId.get(origin.id);
 const price=priceFor(state,origin,relation);
 if(q*referenceWorth(home,abroad,give)+1e-9<k*referenceWorth(home,abroad,get)*price)
  throw Error('The offer does not cover the partner’s asking price.');
 return {origin,destination};
}

// A contractual restriction takes effect immediately, even if the next
// dispatch has not been attempted. Retry errors are separate: a temporarily
// understocked agreement still represents demand for managed workshops.
export function contractSuspension(state,deal){
 if(deal.paused)return 'Paused';
 const actor=deal.actorId??state.playerId;
 const player=actor===state.playerId;
 const c=state.council;
 const relation=player?c?.relations?.[deal.key]:c?.foreignRelations?.[JSON.stringify([actor,deal.key].sort())];
 if(atWar(state,actor,deal.key))return 'At war';
 if(relation?.embargo)return 'Embargo';
 if(player&&!relation?.tradePact)return 'Trade pact unavailable';
 if(!player&&!relation)return 'Contact unavailable';
 if(relation?.exportBlocked?.includes(deal.give))return 'Export restricted';
 return null;
}

export function validTradeTerms({give,get,q,k}={},historical=false){
 return (historical||give!==get)&&[give,get].every(id=>registry.definitions.get(id)?.components.storage)&&
  validInventoryQuantity(give,q)&&validInventoryQuantity(get,k)&&q>0&&k>0&&
  (historical||q<=transportCapacity(give,rules.crew)&&k<=transportCapacity(get,rules.crew));
}
export function validExchange(state){
 const c=state.council;
 if(!c)return true;
 const contracts=c.contracts??[],history=c.tradeHistory??[];
 const towns=new Map(state.settlements.map(town=>[town.id,town.ownerId]));
 const parties=deal=>c.relations[deal.key]&&towns.get(deal.from)===state.playerId&&towns.get(deal.to)===deal.key;
 const invitations=c.invitations??[];
 if(!Array.isArray(invitations)||invitations.length>rules.invitationLimit||!invitations.every(deal=>validTradeTerms(deal)&&parties(deal)&&
   Number.isSafeInteger(deal.day)&&deal.day>=0&&deal.day<=state.day&&
   (deal.need===undefined||deal.need?.kind==='food'&&rationValue(deal.give)>0&&!rationValue(deal.get)&&
    Number.isInteger(deal.need.days)&&deal.need.days>=1&&deal.need.days<=rules.invitationReviewDays)))return false;
 return Array.isArray(contracts)&&contracts.length<=rules.contractLimit&&contracts.every(deal=>validTradeTerms(deal)&&parties(deal)&&
   rules.intervals.includes(deal.interval)&&typeof deal.paused==='boolean'&&(deal.lastSkip===undefined||typeof deal.lastSkip==='string'&&deal.lastSkip.length<=160)&&Number.isSafeInteger(deal.due)&&deal.due>=0)&&
  Array.isArray(history)&&history.length<=rules.historyLimit&&history.every(entry=>validTradeTerms(entry,entry.consolidated===true)&&
   state.nations.some(n=>n.id===entry.key)&&Number.isSafeInteger(entry.day)&&entry.day>=0&&entry.day<=state.day)&&
  Object.values(c.relations).every(rel=>['embargo','tradePact','preferred'].every(id=>rel[id]===undefined||typeof rel[id]==='boolean')&&
   (rel.exportBlocked===undefined||Array.isArray(rel.exportBlocked)&&rel.exportBlocked.length<=registry.definitions.size&&new Set(rel.exportBlocked).size===rel.exportBlocked.length&&rel.exportBlocked.every(id=>isPlayerResource(id)&&registry.definitions.get(id)?.components.storage))&&
   (rel.grievances===undefined||Number.isSafeInteger(rel.grievances)&&rel.grievances>=0));
}
