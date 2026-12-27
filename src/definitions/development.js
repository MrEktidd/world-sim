// Development is earned through achievements at review. Each path is a
// distinct way to qualify, and several can be completed in the same campaign.
export const developmentStages=Object.freeze({
 tribe:{name:'Tribe',detail:'Build a livelihood and earn recognition for a village.'},
 settled:{name:'Settled communities',detail:'Build civic offices for local housing and settlement charters.'},
 commonwealth:{name:'Commonwealth',detail:'Coordinate development and commission regional seats to administer more districts.'}
});

export const developmentRequirements=Object.freeze({population:100,commonwealthPopulation:140,frontierResidents:12});
export const developmentPaths=Object.freeze({
 agriculture:{name:'Agriculture',study:'cultivation',evidence:'Farms that delivered a harvest',minimum:1},
 industry:{name:'Industry',study:'wedges',evidence:'Workshops that finished a manufacturing batch',minimum:1},
 territory:{name:'Territory',study:'colonies',evidence:'Inhabited, owned outposts',minimum:1},
 commerce:{name:'Commerce',study:'pack-trains',evidence:'Marketplaces with a completed foreign exchange',minimum:1}
});

const stageOrder=Object.keys(developmentStages);
export const developmentStage=nation=>nation?.development?.stage??'tribe';
export function developmentBuildingBlocker(definition,nation){
 const required=definition?.developmentStage;
 if(required&&stageOrder.indexOf(developmentStage(nation))<stageOrder.indexOf(required))return 'Earn '+developmentStages[required].name;
 return null;
}

export const settlementCharters=Object.freeze({
 agriculture:{name:'Agricultural charter',requirement:'A local farm has delivered crops.',detail:'Food processing +20% labour rate. Manufacturing −15% labour rate.',
  planning:'Retain seed and provisions. Approve grain or preserved food shipments from this town when its pantry has surplus.',
  factors:{food:1.2,manufacturing:.85}},
 industry:{name:'Industrial charter',requirement:'A local workshop has finished a manufacturing batch.',detail:'Manufacturing +20% labour rate. Food processing −15% labour rate.',
  planning:'Set a local stock objective for a workshop output and commission an export buffer for tools or building materials.',
  factors:{manufacturing:1.2,food:.85}},
 territory:{name:'Frontier charter',requirement:'An owned outpost with at least 12 inhabitants.',detail:'Timber and surface stone +15%. Research −10%. May use a staffed Public Works Office in another settlement.',
  planning:'Protect local construction stock and approve timber or stone deliveries to workshops. Use Public Works to bring finished materials back to placed plans.',
  factors:{'wood-gathering':1.15,'stone-gathering':1.15,research:.9}},
 learning:{name:'Learning charter',requirement:'A recognized village with its own staffed Records Office.',detail:'Deliberate research +15%. Manufacturing −15% labour rate.',
  factors:{research:1.15,manufacturing:.85}}
});

export const charterProductivity=(town,target)=>town?.charter?(settlementCharters[town.charter]?.factors[target]??1):1;
