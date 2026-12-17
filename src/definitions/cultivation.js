export const cultivationKnowledge=Object.freeze({
 id:'cultivation',name:'Cultivation',prerequisites:['gathering'],
 description:'Plant and harvest barley in designated fields.',unlocks:[{type:'place',id:'farm'}]
});
export const cultivationDay=3, starterBarleyKg=4;
export const crops=new Map([['barley',Object.freeze({
 id:'barley',name:'Barley',good:'barley-crop',days:18,maxAreaM2:10000,minAreaM2:400,
 seedPerHa:4,yieldPerHa:65,plantHoursPerHa:38,harvestHoursPerHa:62
})]]);
export const barley=crops.get('barley');
