import {foodSecurity} from '../definitions/food-security.js';
import {measuredFoodCoversMeals} from './provisioning.js';

const minimumPantryDays=foodSecurity.recoveryBufferDays;
const nonnegative=value=>Number.isFinite(value)&&value>=0;

function foodHeadroom(food,provisioning,residents){
 const demand=nonnegative(food?.demand)?food.demand:null;
 const pantryDays=nonnegative(food?.days)?food.days:null;
 const complete=provisioning&&!provisioning.limited&&!provisioning.pending&&
  provisioning.forecastSiteCount>0&&nonnegative(provisioning.settled);
 const settled=complete?provisioning.settled:null;
 let reason=null,net=null;

 if(!residents)reason='no-residents';
 else if(food?.meal?.shortfall>0||provisioning?.warning)reason='meal-risk';
 else if(pantryDays!==null&&pantryDays<minimumPantryDays)reason='low-reserve';
 else if(!food?.everDelivered)reason='no-delivery-yet';
 else if(provisioning?.limited)reason='limited-estimates';
 else if(provisioning?.pending)reason='pending-estimates';
 else if(settled===null||!(demand>0)||pantryDays===null)reason='no-estimate';
 // A falling pantry is stronger evidence than an apparent wild-food surplus.
 else if(settled>=demand&&food?.net<0)reason='falling-pantry';
 // Wild grounds do not model farming, processing or imports. Don't present a
 // wild-food shortfall as the town's growth ceiling when actual meals are covered.
 else if(settled<demand&&measuredFoodCoversMeals(food))reason='coverage-mismatch';
 else net=Math.floor(settled/(demand/residents)+1e-6)-residents;

 return {net,settled,demand,pantryDays,minimumPantryDays,reason};
}

// A readout of completed shelter and already requested food forecasts, not a
// growth forecast or a population cap. No replay or state changes.
export function growthHeadroom({shelter,workforce,food,provisioning}){
 const residents=shelter?.residents??workforce?.population??0;
 const completed=shelter?.capacity??0,pending=shelter?.project?.addedCapacity??0;
 const room={completed,pending,net:completed-residents};
 const meals=foodHeadroom(food,provisioning,residents);
 const limiter=meals.reason==='meal-risk'||meals.reason==='low-reserve'?'food':
  meals.net===null?(room.net<0?'shelter':'unknown'):
  meals.net<room.net?'food':meals.net>room.net?'shelter':'balanced';
 return {residents,eligible:workforce?.eligible??0,unassigned:workforce?.unassigned??0,
  shelter:room,food:meals,limiter};
}
