import {geographicDefinitions} from '../definitions/geographic.js';
import {hauling} from '../definitions/extraction.js';
import {landTrail} from '../world/land-trail.js';
import {distanceM} from '../world/operating-region.js';

// An anchor-bounded correction can disconnect storage, but never extends
// the distance goods can travel from the settlement's original location.
export function storageReach(town,position,radius){
 if(!town||town.placementWarning)return Infinity;
 return Math.max(distanceM(town.position,position,radius),distanceM(town.anchorPosition??town.position,position,radius));
}

export function supportedWorksite(site,town){
 return site?.lifecycle==='established'&&site.region&&!site.placementWarning&&town?.definitionId==='settlement'&&
  !town.placementWarning&&site.ownerId===town.ownerId&&site.settlementId===town.id;
}

// Some crews travel on longer expeditions; their daily labour and cargo
// still use the same hauling budget and accumulate over multiple days.
export function worksiteDeliveryRange(state,site){
 return Math.max(state.logistics.worksiteDeliveryM,geographicDefinitions.get(site.definitionId)?.expeditionDeliveryM??0);
}

export function deliveryRoute(state,site,town,radius){
 return supportedWorksite(site,town)&&storageReach(town,site.position,radius)<=worksiteDeliveryRange(state,site);
}

// One route summary per worksite and world. Position, map surface, and
// planet-scale changes replace the entry rather than creating daily paths.
const fieldTrails=new WeakMap();
const noDelivery=Object.freeze({hours:0,kind:'out-of-range'});
export function worksiteDeliveryPlan(state,world,site,town){
 if(!world||!deliveryRoute(state,site,town,world.radius))return noDelivery;
 let cache=fieldTrails.get(world);
 const {cells,radius}=world;
 if(!cache||cache.cells!==cells||cache.surface!==cells?.placementSurface||
    cache.hydrology!==cells?.hydrology||cache.radius!==radius){
  cache={cells,surface:cells?.placementSurface,hydrology:cells?.hydrology,radius,entries:new Map()};
  fieldTrails.set(world,cache);
 }
 const maxDistanceM=worksiteDeliveryRange(state,site);
 const key=[town.id,...site.position,...town.position,site.definitionId,maxDistanceM].join('/');
 const found=cache.entries.get(site.id);
 if(found?.key===key){
  // Touch on use so an abandoned worksite is evicted before an active one.
  cache.entries.delete(site.id);cache.entries.set(site.id,found);
  return found.plan;
 }
 // Fishing begins at an aquatic operating point. Keep its existing abstract
 // shoreline delivery until the game can model the water-to-land handoff.
 const aquatic=site.definitionId==='fishing';
 const trail=aquatic?null:landTrail(world,site.position,town.position,{maxNodes:192,maxSamples:12000,
  maxDistanceM});
 const effortM=aquatic?distanceM(site.position,town.position,radius):trail?.effortM;
 const plan=Object.freeze(effortM===undefined?{hours:0,kind:'no-land-trail'}:{
  hours:hauling.loadingHours+2*effortM/1000/hauling.speedKmH,
  kind:aquatic?'aquatic':'land',crossings:trail?.crossings??0
 });
 // Bound the cache even if many sites are deleted or moved over a long campaign.
 const capacity=Math.max(2048,(state.facilities?.length??0)+1024);
 if(!found&&cache.entries.size>=capacity)cache.entries.delete(cache.entries.keys().next().value);
 else if(found)cache.entries.delete(site.id);
 cache.entries.set(site.id,{key,plan});
 return plan;
}

