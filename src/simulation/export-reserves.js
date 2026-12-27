import {domesticRules} from '../definitions/domestic.js';
import {domesticNeeds} from './domestic.js';
import {registry} from '../resources/registry.js';
import {foodReserveDays,stockObjective,orderReserves} from './economic-policy.js';
import {settlementFood} from './food.js';
import {measurement,quantityTicks,quantityFromTicks} from './quantity.js';
import {seedReserveTargets} from './seed-reserves.js';

const householdGoods=new Set(domesticRules.map(rule=>rule.good));
const nutrition=id=>registry.definitions.get(id)?.components.food?.hunger??0;

// Both carrier networks and barter quote from the same stock floor. The
// caller supplies its own live inventory draft and queued material claims.
export function exportQuote(state,town,radius,id,stocked,claims,routeFloor=0,travelRations=0,reserveDays=0){
 const unreserved=stocked(id),construction=claims?.get(id)??0;
 const seed=seedReserveTargets(state).get(town.id)?.get(id)??0;
 const protectedExports=state.playerId===town.ownerId&&state.council?.policies.reserves?10:0;
 const reserve=Math.max(routeFloor,quantityTicks(id,Math.max(stockObjective(town,id),protectedExports,orderReserves(state,town.id).get(id)??0)));
 // Domestic issues draw only from stock above the player's objective.
 const household=householdGoods.has(id)?domesticNeeds(state,town).find(rule=>rule.good===id):null;
 const gap=household?Math.max(0,household.required-household.equipped):0;
 const local=Math.max(construction+seed,gap?quantityTicks(id,stockObjective(town,id))+quantityTicks(id,gap):0);
 let ticks=Math.max(0,unreserved-Math.max(reserve,local));
 let reason=unreserved&&!ticks?(reserve>local||gap?'origin-reserve':seed&&unreserved>construction?'seed-reserve':'construction-reserve'):'no-stock';
 const hunger=nutrition(id);
 if(hunger){
  const {demand,rations,meal}=settlementFood(state,town,radius);
  let held=0;
  for(const [good,qty] of claims??[])if(nutrition(good))held+=quantityFromTicks(good,Math.min(qty,stocked(good)))*nutrition(good);
  const buffer=demand*Math.max(1,foodReserveDays(town),reserveDays)+travelRations;
  const food=Math.max(0,Math.floor((rations-held-(meal?.credit??0)/1000-buffer)*10**measurement(id).precision/hunger+1e-8));
  if(ticks&&!food)reason='food-reserve';
  ticks=Math.min(ticks,food);
 }
 return {ticks,reason};
}
