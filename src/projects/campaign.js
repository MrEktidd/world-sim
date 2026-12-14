import {worldSeed} from '../terrain-lod.js';
import {foundation} from '../simulation/foundation.js';
import {command,restore} from '../simulation/engine.js';
import {emptyStudio} from '../studio/model.js';

export function prepareCampaign(record){
 const {project,surface,edits}=record;
 const world=foundation(surface.cellData,edits.planet.radius??surface.planet?.radiusKm??6371,surface.hydrology);
 if(project.simulationVersion!==undefined&&![1,2].includes(project.simulationVersion))throw Error('Unsupported simulation version.');
 if(project.simulationVersion&&!edits.simulation)throw Error('Missing campaign state.');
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
  settlements:state.settlements.map(({id,name,position,stateId,population,capital})=>
   ({id,name,position,stateId,population,capital})),
  territory:Object.entries(state.owners).map(([id,state])=>[Number(id),{state}])
 };
}
