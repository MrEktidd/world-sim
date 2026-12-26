import {cohortTotal} from '../simulation/demographics.js';
import {worldSeed} from '../terrain-lod.js';
import {createCampaignWorld} from './worker-world.js';
import {command,restore,supportedSimulationVersions} from '../simulation/engine.js';
import {NEW_CAMPAIGN_STOCK_RESOLUTION_M,newStockModel} from '../resources/stocks.js';
import {emptyStudio} from '../studio/model.js';

export function prepareCampaign(record){
 const {project,surface,edits}=record;
 const source={...surface,riverModel:(record.renderEdits??edits).rivers??surface.riverModel};
 const world=createCampaignWorld({data:surface.cellData,radius:edits.planet.radius??surface.planet?.radiusKm??6371,
  hydrology:surface.hydrology,surface:source,generation:edits.generation});
 if(project.simulationVersion!==undefined&&!supportedSimulationVersions.includes(project.simulationVersion))throw Error('Unsupported simulation version.');
 if(project.simulationVersion&&!edits.simulation)throw Error('Missing campaign state.');
 if(edits.simulation?.playerId&&edits.simulation.version<3)record.legacySimulation=edits.simulation;
 edits.simulation=edits.simulation?restore(edits.simulation,world):command(null,{
  type:'initialize',id:project.id,seed:worldSeed(project.seed||surface.name),stockResolutionM:NEW_CAMPAIGN_STOCK_RESOLUTION_M,stockModel:newStockModel
 },world);
 world.geography.resolutionM=edits.simulation.stockResolutionM;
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
  settlements:state.settlements.map(town=>({...town,population:cohortTotal(town.cohorts),cohorts:town.cohorts})),
  facilities:state.facilities,
  territory:Object.entries(state.owners).map(([id,state])=>[Number(id),{state}])
 };
}
