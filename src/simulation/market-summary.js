import {assessNation} from './economic-assessment.js';
import {tradeableStock,worth,priceFor,referenceWorth,survivesJourney} from './exchange.js';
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
const localValue=(report,id)=>worth(id)*(1+rules.scarcityPremium*pressure(report,id));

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
  const exportable=shortage>0?0:floor(id,Math.min(tradeableStock(state,world,town,id),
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

function candidates(state,world,from,to,travel,provisions){
 const receiver=to.report;
 return from.offers.map(offer=>{
  const id=offer.id,need=hunger(id)?to.foodNeed/hunger(id):to.goods.get(id)?.shortage??0;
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
 const outbound=candidates(state,world,from,to,travel,travel*rules.crew);
 const inbound=candidates(state,world,to,from,travel,0);
 let best=null;
 for(const a of outbound)for(const b of inbound){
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
 }
 return best;
}
