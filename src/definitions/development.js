// Development is earned through achievements at review. Each path is a
// distinct way to qualify, and several can be completed in the same campaign.
export const developmentStages=Object.freeze({
 tribe:{name:'Tribe',detail:'Build a livelihood and earn recognition for a village.'},
 settled:{name:'Settled communities',detail:'Plan a Public Works Office and organize settlement charters.'},
 commonwealth:{name:'Commonwealth',detail:'Coordinate housing investment across settlements through Public Works.'}
});

export const developmentRequirements=Object.freeze({population:100,commonwealthPopulation:140,frontierResidents:12});
export const developmentPaths=Object.freeze({
 agriculture:{name:'Agriculture',study:'cultivation',evidence:'Farms that delivered a harvest',minimum:1},
 industry:{name:'Industry',study:'wedges',evidence:'Workshops that finished a batch',minimum:1},
 territory:{name:'Territory',study:'colonies',evidence:'Inhabited, owned outposts',minimum:1}
});

export const developmentStage=nation=>nation?.development?.stage??'tribe';
export function developmentBuildingBlocker(definition,nation){
 const required=definition?.developmentStage;
 if(required&&developmentStage(nation)==='tribe')return 'Earn '+developmentStages[required].name;
 return null;
}
