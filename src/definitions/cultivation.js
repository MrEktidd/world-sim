export const cultivationKnowledge=Object.freeze({
 id:'cultivation',name:'Cultivation',prerequisites:['gathering'],
 description:'Learn to sow and harvest crops in designated fields.',researchDays:12,
 starterGoods:{'barley-crop':4},unlocks:[{type:'place',id:'farm'}]
});

export const crops=new Map([['barley',Object.freeze({
 id:'barley',name:'Barley',knowledge:'cultivation',seedGood:'barley-crop',harvestGood:'barley-crop',
 days:90,maxAreaM2:10000,minAreaM2:400,seedPerHa:4,yieldPerHa:65,
 plantHoursPerHa:38,harvestHoursPerHa:62,minPlantHours:4,minHarvestHours:5,
 // Map biome ids. Unknown imported biomes use the fallback suitability.
 biomeFactors:[0,.38,.38,.84,1,.83,.94,.66,.82,.66,.4,0,.47],
 unknownBiome:.75,unmappedFertility:.85,elevationPenalty:{start:65,scale:100,max:.3}
})]]);
export const defaultFarmCropId='barley';
export const farmAreaLimitM2=10000;
export const barley=crops.get(defaultFarmCropId);
export const farmCrop=(site,id)=>crops.get(id??site?.farming?.cropId??defaultFarmCropId);
export const cropUnlocked=(crop,nation)=>Boolean(crop&&nation?.knowledge.includes(crop.knowledge));
export const cropKnows=(state,site,crop)=>cropUnlocked(crop,state.nations.find(n=>n.id===site.ownerId));
export const maxPlotArea=crop=>Math.min(farmAreaLimitM2,crop.maxAreaM2);
export const cropYield=(crop,area,fertility=1)=>Math.floor(area/10000*crop.yieldPerHa*fertility);
export const cropSeed=(crop,area)=>Math.max(1,Math.ceil(area/10000*crop.seedPerHa-1e-6));
