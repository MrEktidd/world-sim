import {foodLabour} from './food-labour.js';
import {cropContent} from './crop-content.js';
import {registry} from '../resources/registry.js';

// Work rates use natural resource units per worker day. Yields use the
// inventory units of the output good per harvest lot.
const families=[
 {site:'food-gathering',groups:['Plants'],knowledge:'gathering',rate:6,recoveryDays:100},
 {site:'hunting',groups:['Wildlife'],knowledge:'hunting',recoveryDays:720},
 // New fishing placements require Fishing Methods; established grounds from earlier saves keep working.
 {site:'fishing',groups:['Freshwater','Marine'],knowledge:'gathering',rate:foodLabour.fishing.catchKgPerDay,recoveryDays:40},
 {site:'wood-gathering',groups:['Trees'],knowledge:'woodworking',rate:.36,recoveryDays:2400},
 {site:'stone-gathering',groups:['Stone and soil'],knowledge:'stone-tools',rate:.028,recoveryDays:0}
];
const productRecoveryDays=new Map([
 ['blueberries',100],['strawberries',100],['apples',100],['grapes',100],
 ['dates',100],['olives',100],['bees',45]
]);
export const recoveryDays=new Map();
export const renewableProducts=new Map();
function conversion(family,resource){
 const {id,group,components}=resource;
 if(group==='Plants'){
  const crop=cropContent.get(id);
  const hunger=registry.definitions.get(crop.harvestGood)?.components.food?.hunger;
  const rate=hunger?Math.min(family.rate,foodLabour.gathering.grossRationsPerDay/hunger):family.rate;
  const outputs={[crop.harvestGood]:.001};
  if(crop.seedName)outputs[crop.seedGood]=.0001;
  return {lot:.001,rate,outputs};
 }
 if(group==='Trees')return {lot:.12,outputs:{[id+'-logs']:1,wood:2}};
 if(group==='Stone and soil')return {lot:.001,outputs:{[id+'-raw']:.001}};
 if(family.site==='fishing')return {lot:.001,outputs:{[id+'-catch']:.001}};
 if(id==='bees')return {lot:50,rate:240,outputs:{'bees-honey':.025,'bees-wax':.004}};
 const mass=components.physical.typicalMassKg;
 const outputs={[id+'-meat']:Math.round(mass*450)/1000};
 if(registry.definitions.has(id+'-hide'))outputs[id+'-hide']=1;
 if(registry.definitions.has(id+'-feathers'))outputs[id+'-feathers']=Math.round(mass*35)/1000;
 const {referenceMassKg,referenceCatchPerDay,massExponent}=foodLabour.hunting;
 const hunting=foodLabour.hunting,scale=mass/referenceMassKg;
 const recoveryExponent=scale<1?hunting.underReferenceRecoveryExponent:hunting.overReferenceRecoveryExponent;
 return {lot:1,rate:referenceCatchPerDay/scale**massExponent,
  recoveryDays:Math.round(hunting.referenceRecoveryDays*scale**recoveryExponent),outputs};
}

export const extractionRecipes=new Map(families.map(family=>[family.site,
 new Map(registry.natural.filter(resource=>family.groups.includes(resource.group)
 ).map(resource=>{
  const details=conversion(family,resource);
  recoveryDays.set(resource.id,details.recoveryDays??
   (resource.group==='Freshwater'?foodLabour.fishing.freshwaterRecoveryDays:family.recoveryDays));
  const productRecovery=productRecoveryDays.get(resource.id);
  if(productRecovery){
   const key='yield:'+resource.id;
   renewableProducts.set(resource.id,key);
   recoveryDays.set(key,productRecovery);
  }
  return [resource.id,{stock:productRecovery?'product':resource.kind==='deposit'?'deposit':'population',id:family.site+'-'+resource.id,site:family.site,resourceId:resource.id,
   name:'Harvest '+resource.name.toLowerCase(),unit:resource.components.quantity.unit,knowledge:family.knowledge,
   rate:family.rate,...details}];
 }))
]));
export const extractionByResource=new Map([...extractionRecipes.values()].flatMap(recipes=>[...recipes]));
export const extractionAreaShare=site=>site==='fishing'?foodLabour.fishing.productiveAreaShare:productionBalance.areaShare;
export const extractionAbundanceShare=site=>
 (site==='hunting'?foodLabour.hunting.abundanceShare:site==='food-gathering'?foodLabour.gathering.abundanceShare:
  productionBalance.abundanceShare);
export const productionBalance=Object.freeze({distanceKm:6,areaShare:.35,abundanceShare:.3});
export const hauling=Object.freeze({speedKmH:3,kgPerTrip:25,m3PerTrip:.075,hoursPerWorker:8,loadingHours:.4});
