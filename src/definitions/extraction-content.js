import {foodLabour} from './food-labour.js';
import {cropContent} from './crop-content.js';
import {registry} from '../resources/registry.js';
import {meatGood,hideGood,featherGood} from '../resources/animal-products.js';
import {logGood} from '../resources/timber.js';

// Work rates use natural resource units per worker day. Yields use the
// inventory units of the output good per harvest lot.
const families=[
 {site:'food-gathering',groups:['Plants'],rate:6,recoveryDays:100},
 {site:'hunting',groups:['Wildlife'],recoveryDays:720},
 // New fishing placements require Fishing Methods; established grounds from earlier saves keep working.
 {site:'fishing',groups:['Freshwater','Marine'],rate:foodLabour.fishing.catchKgPerDay,recoveryDays:40},
 {site:'wood-gathering',groups:['Trees'],rate:.36,recoveryDays:2400},
 {site:'stone-gathering',groups:['Stone and soil'],rate:.028,recoveryDays:0},
 {site:'quarry',groups:['Stone and soil'],rate:.048,recoveryDays:0}
];
// Keep useful incidental goods without treating them as mandatory cargo.
const seedReserveSowings=2, incidentalStock={hide:6,feathers:6,wax:6};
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
  return {lot:.001,rate,outputs,
   ...(crop.seedName?{incidental:{[crop.seedGood]:crop.seedPerHa*seedReserveSowings}}:{})};
 }
 if(group==='Trees'){
  const log=logGood(id),massKg=registry.definitions.get(log).components.storage.massKg;
  // Keep whole logs and compensate for the former 2 kg byproduct's mass
  // with a small species-specific increase in logs per unit of forest stock.
  return {lot:.12*massKg/(massKg+2),outputs:{[log]:1}};
 }
 if(group==='Stone and soil')return {lot:.001,outputs:{[id+'-raw']:.001}};
 if(family.site==='fishing')return {lot:.001,outputs:{[id+'-catch']:.001}};
 if(id==='bees')return {lot:50,rate:240,outputs:{'bees-honey':.025,'bees-wax':.004},incidental:{'bees-wax':incidentalStock.wax}};
 const mass=components.physical.typicalMassKg;
 const outputs={[meatGood(id)]:Math.round(mass*450)/1000},incidental={};
 const hide=hideGood(id),feathers=featherGood(id);
 if(registry.definitions.has(hide)){
  outputs[hide]=1;
  incidental[hide]=incidentalStock.hide;
 }
 if(registry.definitions.has(feathers)){
  outputs[feathers]=Math.round(mass*35)/1000;
  incidental[feathers]=incidentalStock.feathers;
 }
 const {referenceMassKg,referenceCatchPerDay,massExponent}=foodLabour.hunting;
 const hunting=foodLabour.hunting,scale=mass/referenceMassKg;
 const recoveryExponent=scale<1?hunting.underReferenceRecoveryExponent:hunting.overReferenceRecoveryExponent;
 return {lot:1,rate:referenceCatchPerDay/scale**massExponent,
  recoveryDays:Math.round(hunting.referenceRecoveryDays*scale**recoveryExponent),outputs,incidental};
}

export const extractionRecipeContent=new Map(families.map(family=>[family.site,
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
   name:'Harvest '+resource.name.toLowerCase(),unit:resource.components.quantity.unit,
   rate:family.rate,...details}];
 }))
]));
