import {registry} from '../resources/registry.js';

// Work rates use natural resource units per worker day. Yields use the
// inventory units of the output good per harvest lot.
const families=[
 {site:'food-gathering',groups:['Plants'],knowledge:'gathering',rate:6,recoveryDays:100},
 {site:'hunting',groups:['Wildlife'],knowledge:'hunting',rate:.16,recoveryDays:720},
 {site:'fishing',groups:['Freshwater','Marine'],knowledge:'gathering',rate:4,recoveryDays:240},
 {site:'wood-gathering',groups:['Trees'],knowledge:'woodworking',rate:.36,recoveryDays:2400},
 {site:'stone-gathering',groups:['Stone and soil'],knowledge:'stone-tools',rate:.028,recoveryDays:0}
];
export const recoveryDays=new Map();
function conversion(family,resource){
 const {id,group,components}=resource;
 if(group==='Plants')return {lot:.001,outputs:{[id+'-crop']:.001}};
 if(group==='Trees')return {lot:.12,outputs:{[id+'-logs']:1}};
 if(group==='Stone and soil')return {lot:.001,outputs:{[id+'-raw']:.001}};
 if(family.site==='fishing')return {lot:.001,outputs:{[id+'-catch']:.001}};
 if(id==='bees')return {lot:50,rate:240,outputs:{'bees-honey':.025,'bees-wax':.004}};
 const mass=components.physical.typicalMassKg;
 const outputs={[id+'-meat']:Math.round(mass*450)/1000};
 if(registry.definitions.has(id+'-hide'))outputs[id+'-hide']=1;
 if(registry.definitions.has(id+'-feathers'))outputs[id+'-feathers']=Math.round(mass*35)/1000;
 return {lot:1,outputs};
}

export const extractionRecipes=new Map(families.map(family=>[family.site,
 new Map(registry.natural.filter(resource=>family.groups.includes(resource.group)&&
  (family.site!=='food-gathering'||registry.definitions.get(resource.id+'-crop')?.group==='Food')).map(resource=>{
  const details=conversion(family,resource);
  recoveryDays.set(resource.id,family.recoveryDays);
  return [resource.id,{id:family.site+'-'+resource.id,site:family.site,resourceId:resource.id,
   name:'Harvest '+resource.name.toLowerCase(),unit:resource.components.quantity.unit,knowledge:family.knowledge,
   rate:family.rate,...details}];
 }))
]));
export const hauling=Object.freeze({speedKmH:3,kgPerTrip:25,m3PerTrip:.075,hoursPerWorker:8,loadingHours:.4,workFraction:.5});
