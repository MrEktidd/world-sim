// Simulation-world construction. Use the same source geometry and resource
// sampling implementation as prepareCampaign, never a second economy.
import {foundation} from '../simulation/foundation.js';
import {ResourceQuery} from '../resources/query.js';

export function createCampaignWorld({data,radius,hydrology,surface,generation,coast,resolutionM}){
 const world=foundation(data,radius,hydrology,surface);
 let query;
 const resources=state=>{
  if(query?.surface!==world.cells.placementSurface)
   query=new ResourceQuery(world.cells.placementSurface,generation,state.stocks,world.geography.coast,state.stockResolutionM);
  query.setStocks(state.stocks,state.stockRecovery,state.day,state.stockModel);
  return query;
 };
 world.geography={
  coast,resolutionM,
  hasDeposit(id,[lon,lat],state){
   return resources(state).point({lon,lat},{ids:new Set([id])}).some(value=>value.procedural>0);
  },
  resources,
  survey(state,samples,options){return resources(state).overArea(samples,options);}
 };
 return world;
}

// Capture the actual placement surface (including edited/routed rivers),
// not the original import. No transfer list: the renderer still owns and
// uses its typed arrays. The message creates a one-time clone.
export function workerWorldInput(record){
 const {world,edits}=record;
 if(!world?.cells?.placementSurface)throw Error('Prepare the campaign surface before starting simulation.');
 return {data:world.cells.data,radius:world.radius,hydrology:world.cells.hydrology,
  surface:world.cells.placementSurface,generation:edits.generation,coast:world.geography.coast,
  resolutionM:world.geography.resolutionM??edits.simulation?.stockResolutionM};
}

export function createWorkerWorld(input,state){
 return createCampaignWorld({...input,resolutionM:state.stockResolutionM});
}
