import {worldSeed} from '../terrain-lod.js';
import {foundation} from '../simulation/foundation.js';
import {command,restore,SIMULATION_VERSION,supportedSimulationVersions} from '../simulation/engine.js';
import {ResourceQuery} from '../resources/query.js';
import {emptyStudio} from '../studio/model.js';

export function prepareCampaign(record){
 const {project,surface,edits}=record;
 const source={...surface,riverModel:(record.renderEdits??edits).rivers??surface.riverModel};
 const world=foundation(surface.cellData,edits.planet.radius??surface.planet?.radiusKm??6371,surface.hydrology,source);
 let query;
 world.geography={hasDeposit(id,[lon,lat],state){
  if(query?.surface!==world.cells.placementSurface)
   query=new ResourceQuery(world.cells.placementSurface,edits.generation);
  query.stocks=state.stocks;
  return query.point({lon,lat},{ids:new Set([id])}).some(value=>value.current>0);
 }};
 if(project.simulationVersion!==undefined&&!supportedSimulationVersions.includes(project.simulationVersion))throw Error('Unsupported simulation version.');
 if(project.simulationVersion&&!edits.simulation)throw Error('Missing campaign state.');
 if(edits.simulation?.playerId&&edits.simulation.version<SIMULATION_VERSION)record.legacySimulation=edits.simulation;
 edits.simulation=edits.simulation?restore(edits.simulation,world):command(null,{
  type:'initialize',id:project.id,seed:worldSeed(project.seed||surface.name)
 },world);
 project.simulationVersion=edits.simulation.version;
 record.world=world;
 // Legacy authoring data never participates in Dawn projections.
 edits.studio=emptyStudio();
 edits.labels=[];
 return record;
}

export function projection(state,keepCultures){
 const sourceMask=['state','province','burg','population','route'];
 if(!keepCultures)sourceMask.push('culture','religion');
 return {...emptyStudio(),sourceMask,
  civilizations:state.nations.map(({id,name,color,capitalId})=>({
   id:'state:'+id,name,color,capitalSettlement:capitalId,populationMode:'calculated'
  })),
  settlements:state.settlements,
  facilities:state.facilities,
  territory:Object.entries(state.owners).map(([id,state])=>[Number(id),{state}])
 };
}
