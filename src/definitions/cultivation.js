import {graph,recipeKnowledge} from './technologies.js';
import {cropContent} from './crop-content.js';
import {species} from '../resources/species.js';

export const farmAreaLimitM2=10000;
export const fieldSystemsAreaLimitM2=80000;
export const farmAreaLimit=nation=>nation?.knowledge.includes('field-systems')?fieldSystemsAreaLimitM2:farmAreaLimitM2;

export const cultivationKnowledge=graph.get('cultivation');
export const crops=new Map(species.filter(row=>row.tags.includes('cultivable')).map(species=>{
 const content=cropContent.get(species.id);
 if(!content)throw Error('Missing cultivation definition for '+species.id);
 return [species.id,Object.freeze({...content,name:species.name,resourceId:species.id,knowledge:recipeKnowledge('farm'),
  maxAreaM2:fieldSystemsAreaLimitM2,minAreaM2:400,minPlantHours:4,minHarvestHours:5,
  unknownBiome:.75,unmappedFertility:.85,elevationPenalty:{start:65,scale:100,max:.3}})];
}));
export const defaultFarmCropId='barley';
export const barley=crops.get(defaultFarmCropId);
export const farmCrop=(site,id)=>crops.get(id??site?.farming?.cropId??defaultFarmCropId);
export const cropUnlocked=(crop,nation)=>Boolean(crop&&nation?.knowledge.includes(crop.knowledge));
export const cropKnows=(state,site,crop)=>cropUnlocked(crop,state.nations.find(n=>n.id===site.ownerId));
export const maxPlotArea=(crop,limit=farmAreaLimitM2)=>Math.min(limit,crop.maxAreaM2);
export const cropYield=(crop,area,fertility=1)=>Math.floor(area/10000*crop.yieldPerHa*fertility);
export const cropSeed=(crop,area)=>Math.max(1,Math.ceil(area/10000*crop.seedPerHa-1e-6));
