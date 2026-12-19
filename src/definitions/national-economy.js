export const planningDays=30;

const profiles=[
 ['generalist','Generalist','Develop a mixed economy or establish a livelihood before specializing.',[],[]],
 ['agriculture','Agriculture','Cultivate crops, retain seed and turn harvests into provisions.',
  ['farm','granary','drying-shed','grain-kitchen'],['cultivation','field-systems','granaries','food-preservation','grain-processing']],
 ['forestry','Forestry','Supply timber from staffed woodland worksites.',
  ['wood-gathering','logging-camp'],['woodworking','axes']],
 ['extraction','Extraction','Develop local stone and mineral sources for other settlements.',
  ['stone-gathering','quarry'],['stone-tools','wedges']],
 ['manufacturing','Manufacturing','Use workshops to convert delivered materials into finished goods.',
  ['woodworking-shelter','toolmaker','spear-workshop','pottery-kiln','loom-house'],['woodworking','axes','guilds']],
 ['commerce','Commerce & distribution','Move cargo through staffed routes and storage hubs.',
  ['stockpile','warehouse','plank-storehouse','marketplace'],['pack-trains']],
 ['frontier','Frontier development','Establish a livelihood in a new outpost and build permanent infrastructure.',
  ['worker-camp','palisade','council-hall'],['pathfinding','colonies','charters']]
];
export const specializations=new Map(profiles.map(([id,name,description,sites,technology])=>
 [id,Object.freeze({id,name,description,sites,technology})]));
export const specializationBySite=new Map();
for(const profile of specializations.values())for(const id of profile.sites)specializationBySite.set(id,profile.id);

export const stockObjectives=Object.freeze([
 {id:'food',name:'Food reserve',unit:'days',suggested:21,max:365},
 {id:'hafted-stone-axe',name:'Spare axes',suggested:4},
 {id:'stone',name:'Stone blocks',suggested:12}
]);
export const foodObjective=stockObjectives[0];

export const rivalPlanning=Object.freeze({interval:12,maxTurnsPerDay:20,outpostInterval:90,
 maxSettlements:2,founders:12,departureFoodDays:7,capitalFoodDays:21});
