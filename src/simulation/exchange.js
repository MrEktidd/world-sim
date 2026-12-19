import {exchangeRules as rules} from '../definitions/exchange.js';
import {economicIndex,localInventories,workforceSummary} from './economy.js';
import {protectedConstructionStock} from './production.js';
import {inventoryId,availableQuantity} from './inventory.js';
import {measurement,quantityFromTicks,quantityTicks,validInventoryQuantity} from './quantity.js';
import {exportQuote} from './export-reserves.js';
import {routeCrews,transportCapacity} from './transport.js';
import {settlementFood} from './food.js';
import {assessNation} from './economic-assessment.js';
import {registry} from '../resources/registry.js';

const amount=(id,value,round=Math.floor)=>quantityFromTicks(id,round(Math.max(0,value)*10**measurement(id).precision+1e-8));
const limits=new WeakMap();

export function tradeTowns(state,key,from,to){
 const {holders,settlementsByOwner}=economicIndex(state);
 const local=settlementsByOwner.get(state.playerId)??[],foreign=settlementsByOwner.get(key)??[];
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
export function tradeableStock(state,world,town,id,travel=0){
 const ctx=exportContext(state,world,town);
 const {ticks}=exportQuote(state,town,world.radius,id,ctx.stocked,ctx.claims,quantityTicks(id,ctx.floors.get(id)??0),travel);
 return Math.min(quantityFromTicks(id,ticks),
  availableQuantity(state.inventories[inventoryId(town.id)],id),transportCapacity(id,rules.crew));
}

function worth(id){
 const def=registry.definitions.get(id);
 const unit=def.components.storage;
 return def.components.food?.hunger??Math.max(2,unit.massKg*.55,unit.volumeM3*140);
}
const priceFor=(state,origin,relation)=>Math.max(.8,1.2-relation.standing*.013-(relation.tradePact?.12:0)-
 ((economicIndex(state).bySettlement.get(origin.id)??[]).some(site=>site.definitionId==='marketplace'&&site.lifecycle==='established')?.08:0));
function demand(report,id){
 const row=report.goods.get(id);
 const food=registry.definitions.get(id).components.food;
 return Math.min(3,1+(row?.shortage>0?1:.0)+(food&&report.food.days<14?1:0)+(row?.available?0:.5));
}
export function dynamicMarket(state,world,key,origin,destination,travel){
 const relation=state.council?.relations[key];
 if(!relation||relation.embargo||relation.standing<rules.minimumStanding||!origin||!destination||!travel)return [];
 const home=assessNation(state,world).byId.get(origin.id);
 const abroad=assessNation(state,world,key).byId.get(destination.id);
 if(!home||!abroad||settlementFood(state,origin,world.radius).rations<travel*rules.crew)return [];
 const exports=(town,buyer,days)=>Object.keys(state.inventories[inventoryId(town.id)].goods)
  .filter(id=>registry.definitions.get(id)?.components.storage).map(id=>{
   const stock=tradeableStock(state,world,town,id,days*rules.crew);
   const row=buyer.goods.get(id),need=demand(buyer,id),rate=worth(id,row)*need;
   const signal=row?.history.consumption??0;
   return {id,stock,rate,score:need+Math.min(1,signal/Math.max(stock,.01))+.1*Math.log1p(rate*stock)};
  }).filter(item=>item.stock>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,4);
 const sales=exports(origin,abroad,travel),purchases=exports(destination,home,0);
 const price=priceFor(state,origin,relation);
 const rows=[];
 for(const out of sales)for(const back of purchases){
  if(out.id===back.id)continue;
  const exchangeRate=worth(back.id,home.goods.get(back.id))*price/out.rate;
  const qmax=Math.min(out.stock,back.stock*exchangeRate),give=amount(out.id,qmax*.75);
  const get=amount(back.id,give/exchangeRate);
  if(get>0)rows.push({give:out.id,get:back.id,q:give,k:get,exchangeRate,score:out.score+back.score});
 }
 return rows.sort((a,b)=>b.score-a.score).slice(0,rules.offerLimit);
}

export function validateDeal(state,world,terms,travel,{contract=false}={}){
 const {key,from,to,give,get,q,k}=terms,{origin,destination}=tradeTowns(state,key,from,to);
 const relation=state.council?.relations[key];
 if(!relation||relation.embargo||relation.standing<rules.minimumStanding)throw Error('Trade is suspended with this civilization.');
 if(!origin||!destination||origin.ownerId!==state.playerId||destination.ownerId!==key||
  !origin.cohorts||!Object.keys(origin.cohorts).length||!Object.keys(destination.cohorts).length||!travel)
  throw Error('Choose inhabited settlements with a reachable land trail.');
 if(!validTradeTerms(terms))throw Error('Enter two distinct goods and quantities the crew can carry.');
 if(workforceSummary(state,origin).unassigned<rules.crew)throw Error('Free two eligible workers at the sending settlement.');
 if(tradeableStock(state,world,origin,give,travel*rules.crew)<q||tradeableStock(state,world,destination,get)<k)
  throw Error('The exchange would draw on protected stock or exceed available inventory.');
 if(!contract){
  const abroad=assessNation(state,world,key).byId.get(to),home=assessNation(state,world).byId.get(from);
  const price=priceFor(state,origin,relation);
  if(q*worth(give)*demand(abroad,give)+1e-9<k*worth(get)*price)
   throw Error('The offer does not cover the partner’s asking price.');
 }
 return {origin,destination};
}

export function validTradeTerms({give,get,q,k}={}){
 return give!==get&&[give,get].every(id=>registry.definitions.get(id)?.components.storage)&&
  validInventoryQuantity(give,q)&&validInventoryQuantity(get,k)&&q>0&&k>0&&
  q<=transportCapacity(give,rules.crew)&&k<=transportCapacity(get,rules.crew);
}
export function validExchange(state){
 const c=state.council;
 if(!c)return true;
 const contracts=c.contracts??[],history=c.tradeHistory??[];
 const towns=new Map(state.settlements.map(town=>[town.id,town.ownerId]));
 const parties=deal=>c.relations[deal.key]&&towns.get(deal.from)===state.playerId&&towns.get(deal.to)===deal.key;
 const invitations=c.invitations??[];
 if(!Array.isArray(invitations)||invitations.length>12||!invitations.every(deal=>validTradeTerms(deal)&&parties(deal)&&
   Number.isSafeInteger(deal.day)&&deal.day>=0&&deal.day<=state.day))return false;
 return Array.isArray(contracts)&&contracts.length<=rules.contractLimit&&contracts.every(deal=>validTradeTerms(deal)&&parties(deal)&&
   rules.intervals.includes(deal.interval)&&typeof deal.paused==='boolean'&&Number.isSafeInteger(deal.due)&&deal.due>=0)&&
  Array.isArray(history)&&history.length<=rules.historyLimit&&history.every(entry=>validTradeTerms(entry)&&
   state.nations.some(n=>n.id===entry.key)&&Number.isSafeInteger(entry.day)&&entry.day>=0&&entry.day<=state.day)&&
  Object.values(c.relations).every(rel=>['embargo','tradePact'].every(id=>rel[id]===undefined||typeof rel[id]==='boolean')&&
   (rel.grievances===undefined||Number.isSafeInteger(rel.grievances)&&rel.grievances>=0));
}
