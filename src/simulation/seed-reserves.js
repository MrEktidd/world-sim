import {cropSeed,farmCrop,maxPlotArea} from '../definitions/cultivation.js';
import {economicIndex,localInventories} from './economy.js';
import {availableQuantity} from './inventory.js';
import {addQuantity,quantityFromTicks,quantityTicks} from './quantity.js';

const targetsBySites=new WeakMap();
export function seedReserveTargets(state){
 let targets=targetsBySites.get(state.facilities);
 if(targets)return targets;
 targets=new Map();
 for(const site of economicIndex(state).farmSites){
  if(site.farming?.protectSeed===false||!site.settlementId)continue;
  const crop=farmCrop(site);
  if(!crop)continue;
  const amount=site.farming?.seed??cropSeed(crop,maxPlotArea(crop));
  if(!targets.has(site.settlementId))targets.set(site.settlementId,new Map());
  const goods=targets.get(site.settlementId),id=crop.seedGood;
  goods.set(id,(goods.get(id)??0)+quantityTicks(id,amount));
 }
 targetsBySites.set(state.facilities,targets);
 return targets;
}

export function localCropStock(state,town,radius,id){
 if(!town)return 0;
 return quantityFromTicks(id,localInventories(state,town.id,radius).reduce((sum,inventory)=>
  sum+quantityTicks(id,availableQuantity(inventory,id)),0));
}

// These are standing local stock floors, not inventory reservations. Allocate
// each floor once across the network, so no inventory creates extra claims.
export function afterSeedReserve(state,townId,network,available=availableQuantity){
 const targets=seedReserveTargets(state).get(townId);
 if(!targets?.size)return available;
 const protectedByInventory=new Map();
 for(const [id,ticks] of targets){
  let remaining=ticks;
  for(const inventory of network){
   const keep=Math.min(remaining,quantityTicks(id,available(inventory,id)));
   if(!keep)continue;
   if(!protectedByInventory.has(inventory.id))protectedByInventory.set(inventory.id,new Map());
   protectedByInventory.get(inventory.id).set(id,quantityFromTicks(id,keep));
   remaining-=keep;
   if(!remaining)break;
  }
 }
 return (inventory,id)=>addQuantity(id,available(inventory,id),-(protectedByInventory.get(inventory.id)?.get(id)??0));
}

export function farmSeedStatus(state,town,radius,crop){
 const stock=localCropStock(state,town,radius,crop.seedGood);
 const target=quantityFromTicks(crop.seedGood,seedReserveTargets(state).get(town?.id)?.get(crop.seedGood)??0);
 return {stock,target,protected:Math.min(stock,target)};
}
