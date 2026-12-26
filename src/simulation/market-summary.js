import {assessNation} from './economic-assessment.js';
import {exportableStock,tradeableStock,worth,priceFor,referenceWorth,survivesJourney,scarcityPressure} from './exchange.js';
import {registry} from '../resources/registry.js';
import {measurement,quantityFromTicks} from './quantity.js';
import {exchangeRules as rules} from '../definitions/exchange.js';

const latest=new WeakMap();
const limit=8;
const hunger=id=>registry.definitions.get(id)?.components.food?.hunger??0;
const floor=(id,value)=>quantityFromTicks(id,Math.floor(Math.max(0,value)*10**measurement(id).precision+1e-8));
const descending=(key)=>(a,b)=>b[key]-a[key]||a.id.localeCompare(b.id);
const pressure=(s,id)=>Math.max(hunger(id)?Math.max(0,1-(s.food.days??14)/14):0,
 (s.goods.get(id)?.shortage??0)/(1+(s.goods.get(id)?.available??0)+(s.goods.get(id)?.shortage??0)));
const localValue=(report,id)=>worth(id)*(1+rules.scarcityPremium*scarcityPressure(report,id));

// Cache against the immutable simulation snapshot. A market is a projection
// of the authoritative inventories, not a second stock ledger. Only goods
// observed by the town assessment are visited, never the full catalogue.
export function settlementMarket(state,world,town){
 let cache=latest.get(state);
 if(!cache||cache.world!==world){cache={world,reports:new Map()};latest.set(state,cache);}
 if(cache.reports.has(town.id))return cache.reports.get(town.id);
 const report=assessNation(state,world,town.ownerId).byId.get(town.id);
 if(!report)return null;
 const {food}=report,shortageDay=food.forecast.firstShortage;
 // Pool edible goods as interchangeable rations. A new food type absent
 // from the town's catalogue rows may still resolve its actual shortage.
 const foodNeed=Math.max(0,food.shortage,
   shortageDay!==null&&shortageDay<=14&&(food.trend??0)<=0
   ?food.demand*(14-shortageDay+1):0);
 const goods=new Map(),offers=[],needs=[];
 for(const [id,row] of report.goods){
  if(!registry.definitions.get(id)?.components.storage)continue;
  const value=localValue(report,id);
  const ownUse=Math.max(0,row.projectedUse*14-(row.inbound??0));
  const shortage=hunger(id)?foodNeed/hunger(id):Math.max(0,row.shortage-(row.outputCapacity??0)*30);
  const urgency=Math.min(3,pressure(report,id)+Number(shortage>0)+(hunger(id)&&foodNeed>0?1:0));
  // Existing exportQuote remains authoritative regarding seeds, floors,
  // household issues and reservations. Keep a further planning buffer for
  // imminent consumption, rather than sell inputs for today's workshop.
  const exportable=shortage>0?0:floor(id,Math.min(exportableStock(state,world,town,id),
    Math.max(0,row.exportable-ownUse)));
  const amount=floor(id,shortage);
  const item={id,available:row.available,reserved:row.reserved,exportable,shortage,value,urgency,
    production:row.history.production,consumption:row.history.consumption};
  goods.set(id,item);
  if(exportable>0)offers.push({...item,amount:exportable,score:value*exportable});
  if(amount>0)needs.push({...item,amount,score:urgency*value*amount});
 }
 const result={townId:town.id,ownerId:town.ownerId,position:town.position,goods,
  foodNeed,offers:offers.sort(descending('score')),needs:needs.sort(descending('score')),specialization:report.specialization,
  report};
 cache.reports.set(town.id,result);return result;
}

// Durable payment can have genuine utility even if funded future output
// reduced today's reported shortage. Require observed use or a real queued
// requirement, and cap the purchase at small coverage; no pure surplus swaps.
function paymentNeed(market,id){
 if(hunger(id))return 0;
 const row=market.report.goods.get(id);
 if(!row)return 0;
 const observed=market.report.observedDays>=7?Math.max(0,row.history.consumption??0):0;
 const goal=Math.max(observed*14,row.projectedUse*14,row.processingNext??0,row.constructionMissing??0);
 return Math.max(0,goal-row.available-(row.inbound??0));
}
// Fixed recurring quantities do not silently reprice. At least one side
// must still need the agreed good, and the other must need it or have real
// durable payment use at its present coverage.
export function usefulTradeTerms(state,world,origin,destination,terms){
 const from=settlementMarket(state,world,origin),to=settlementMarket(state,world,destination);
 if(!from||!to)return false;
 const strict=(market,id)=>hunger(id)?market.foodNeed/hunger(id):market.goods.get(id)?.shortage??0;
 const a=strict(to,terms.give),b=strict(from,terms.get);
 return a>0&&(b>0||paymentNeed(from,terms.get)>=terms.k)||b>0&&paymentNeed(to,terms.give)>=terms.q;
}
function candidates(state,world,from,to,travel,provisions,allowPayment=false){
 const receiver=to.report;
 return from.offers.map(offer=>{
  const id=offer.id,strict=hunger(id)?to.foodNeed/hunger(id):to.goods.get(id)?.shortage??0;
  const need=allowPayment?paymentNeed(to,id):strict;
  if(!need)return null;
  const available=floor(id,Math.min(offer.amount,need,
    tradeableStock(state,world,from.report.town,id,provisions)));
  if(!available||!survivesJourney(state,from.report.town,id,available,travel))return null;
  const utility=localValue(receiver,id),urgency=to.goods.get(id)?.urgency??(hunger(id)?2:1);
  return {id,amount:available,utility,urgency,score:utility*available*(1+urgency)};
 }).filter(Boolean).sort(descending('score')).slice(0,limit);
}

// The caller discovers and verifies a geographically plausible route and
// diplomacy first. This only compares the two endpoints and at most 8x8
// ranked meaningful commodity pairs, not every possible world good.
export function complementaryTrade(state,world,origin,destination,travel,relation={}){
 if(!origin||!destination||origin.ownerId===destination.ownerId||!Number.isSafeInteger(travel)||travel<=0||relation.embargo)return null;
 const from=settlementMarket(state,world,origin),to=settlementMarket(state,world,destination);
 if(!from||!to||from.report.workforce.unassigned<rules.crew||
  from.report.food.rations<travel*rules.crew)return null;
 const standing=relation.standing??0;
 if(standing<rules.minimumStanding)return null;
 const price=priceFor(state,origin,{...relation,standing});
 const allowed=rows=>rows.filter(row=>!relation.exportBlocked?.includes(row.id));
 const outbound=allowed(candidates(state,world,from,to,travel,travel*rules.crew));
 const inbound=candidates(state,world,to,from,travel,0);
 let best=null;
 const compare=(sales,purchases)=>{for(const a of sales)for(const b of purchases){
  if(a.id===b.id)continue;
  // A shared bilateral reference value avoids reversing a scarcity premium
  // when the buyer becomes a seller. Keep the original minimum price spread.
  const rate=referenceWorth(from.report,to.report,b.id)*price/referenceWorth(from.report,to.report,a.id);
  const q=floor(a.id,Math.min(a.amount,b.amount*rate));
  const k=floor(b.id,Math.min(b.amount,q/rate));
  if(!q||!k||!survivesJourney(state,origin,a.id,q,travel)||!survivesJourney(state,destination,b.id,k,travel))continue;
  // Favor useful deliveries with modest labour burden, not nominal turnover.
  const score=(q*a.utility*(1+a.urgency)+k*b.utility*(1+b.urgency))/(1+travel/14);
  if(!best||score>best.score)best={give:a.id,q,get:b.id,k,score,exchangeRate:rate};
 } };
 compare(outbound,inbound);
 if(!best){
  if(outbound.length)compare(outbound,candidates(state,world,to,from,travel,0,true));
  if(inbound.length)compare(allowed(candidates(state,world,from,to,travel,travel*rules.crew,true)),inbound);
 }
 return best;
}

// Foreign investment is driven by identifiable demand, not a blanket
// increase to every production target. Query only a small local market set,
// and do not treat an undiscovered human capital as public intelligence.
import {processingRecipes,recipeMaterials} from '../definitions/production.js';
import {economicIndex} from './economy.js';
import {distanceM} from '../world/operating-region.js';
import {journey} from './council.js';
import {atWar} from './military-state.js';

export function rivalExportOpportunities(state,world,town){
 const nation=state.nations.find(n=>n.id===town.ownerId);
 if(!nation||nation.id===state.playerId)return [];
 const market=settlementMarket(state,world,town);
 if(!market||market.report.workforce.unassigned<2||market.report.food.days<21)return [];
 const range=85000*(nation.knowledge.includes('pathfinding')?2:1);
 const index=economicIndex(state),relations=state.council?.foreignRelations??{};
 const partners=state.nations.filter(n=>n.id!==nation.id&&n.id!==state.playerId&&
  !atWar(state,nation.id,n.id)&&!relations[JSON.stringify([nation.id,n.id].sort())]?.embargo)
  .map(n=>index.holders.get(n.capitalId)).filter(Boolean)
  .map(t=>({town:t,distance:distanceM(town.position,t.position,world.radius)}))
  .filter(p=>p.distance<=range).sort((a,b)=>a.distance-b.distance||a.town.id.localeCompare(b.town.id))
  .slice(0,3).flatMap(p=>{
   const travel=journey(world,town.position,p.town.position,range);
   const buyer=travel?settlementMarket(state,world,p.town):null;
   return buyer?[{...p,buyer,travel}]:[];
  });
 if(!partners.length)return [];
 const sites=(index.bySettlement.get(town.id)??[]).filter(s=>s.lifecycle==='established');
 const known=recipe=>nation.knowledge.includes(recipe.knowledge);
 const recipes=[...processingRecipes.values()].filter(known);
 const have=id=>{
  const row=market.report.goods.get(id);
  return Math.max(0,(row?.available??0)-(row?.constructionCommitted??0));
 };
 const usable=(id,amount)=>have(id)>=amount||sites.some(site=>recipes.some(recipe=>
  recipe.site===site.definitionId&&recipe.outputs[id]>0&&(market.report.goods.get(id)?.outputCapacity??0)>0));
 const fundable=req=>[req,req.alternative].filter(Boolean).some(group=>
  group.goods.some(id=>usable(id,group.amount)));
 const opportunities=[];
 for(const recipe of recipes){
  const [good,lot]=Object.entries(recipe.outputs)[0];
  if(!lot||!recipeMaterials(recipe).every(fundable))continue;
  // Don't propose shipping today's perishables on a lengthy trip as a
  // speculative export investment. Food matching remains handled live.
  if(hunger(good))continue;
  for(const {buyer,travel,town:partner} of partners){
   const demand=buyer.goods.get(good)?.shortage??0;
   if(!demand||buyer.goods.get(good)?.exportable>0)continue;
   const target=Math.min(4*lot,Math.max(lot,Math.ceil(demand/lot)*lot));
   // Score reciprocity when we can genuinely use something they have.
   // No requirement to create a fabricated stock objective for payment.
   const reciprocal=buyer.offers.find(row=>(market.goods.get(row.id)?.shortage??0)>0||hunger(row.id)&&market.foodNeed>0);
   const material=recipeMaterials(recipe).reduce((sum,req)=>sum+Math.min(...[req,req.alternative].filter(Boolean)
    .flatMap(group=>group.goods.map(id=>worth(id)*group.amount))),0);
   const margin=Math.max(.1,(localValue(buyer.report,good)*lot-material)/Math.max(1,recipe.hours));
   const installed=sites.some(site=>site.definitionId===recipe.site);
   const score=(1+Math.min(3,demand/lot))*margin*(installed?1.5:1)*(reciprocal?1.5:1)
    /(1+travel/14);
   opportunities.push({good,target,recipeId:recipe.id,score,partner:partner.id,...(reciprocal?{payment:reciprocal.id}:{})});
  }
 }
 // One best partner and recipe per produced good, with stable ties.
 const seen=new Set();
 return opportunities.sort((a,b)=>b.score-a.score||a.good.localeCompare(b.good)||a.recipeId.localeCompare(b.recipeId)||a.partner.localeCompare(b.partner))
  .filter(row=>!seen.has(row.good)&&seen.add(row.good)).slice(0,4);
}
