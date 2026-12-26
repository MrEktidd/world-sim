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

// Reachability uses fixed geometry, not daily population or inventory.
// Validate support every time; only cache the exact physical distance test.
const deliveryReachability=new WeakMap();
export function deliveryRoute(state,site,town,radius){
 if(!supportedWorksite(site,town))return false;
 const range=worksiteDeliveryRange(state,site);
 const cached=deliveryReachability.get(site);
 const sitePosition=site.position,townPosition=town.position,anchorPosition=town.anchorPosition??townPosition;
 if(cached&&cached.radius===radius&&cached.range===range&&cached.sitePosition===sitePosition&&
  cached.townPosition===townPosition&&cached.anchorPosition===anchorPosition)return cached.reachable;
 const reachable=storageReach(town,sitePosition,radius)<=range;
 deliveryReachability.set(site,{radius,range,sitePosition,townPosition,anchorPosition,reachable});
 return reachable;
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
 // Compare the same fields as the old joined key without generating
 // a temporary array/string every day. Coordinate-equivalent restored
 // objects still reuse the exact original route.
 const [siteLon,siteLat]=site.position,[townLon,townLat]=town.position;
 const found=cache.entries.get(site.id);
 if(found&&found.townId===town.id&&found.definitionId===site.definitionId&&
  found.siteLon===siteLon&&found.siteLat===siteLat&&found.townLon===townLon&&found.townLat===townLat&&
  found.maxDistanceM===maxDistanceM){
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
 cache.entries.set(site.id,{townId:town.id,definitionId:site.definitionId,siteLon,siteLat,townLon,townLat,maxDistanceM,plan});
 return plan;
}

