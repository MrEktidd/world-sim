import {cultivationKnowledge} from './cultivation.js';
export const ageBands=Object.freeze([
 {name:'Children',min:0,max:14},
 {name:'Adolescents',min:15,max:17},
 {name:'Adults',min:18,max:59},
 {name:'Older adults',min:60,max:84}
]);
export const earlyTribe=Object.freeze({
 id:'early-tribe',name:'Early tribe',
 description:'A formerly nomadic tribe establishes its first permanent settlement with inherited skills and portable supplies.',
 knowledge:['fire-making','stone-tools','hunting','gathering','woodworking','primitive-shelter'],
 defaults:{population:120,foodDays:30,shelterPercent:100,wood:60,stone:40,tools:20,weights:[32,7,55,6],ageBias:[40,15,44,74]}
});
export const scenarios=new Map([[earlyTribe.id,earlyTribe]]);
export const inheritedKnowledge=new Map(earlyTribe.knowledge.map(id=>[id,{
 id,name:id.replaceAll('-',' '),prerequisites:[],unlocks:[{type:'capability',id}]
}]));
export const fishingKnowledge=Object.freeze({
 id:'fishing',name:'Fishing Methods',prerequisites:['gathering'],researchDays:7,
 description:'Learn to provision the settlement from rivers and coasts. Survey the water and compare hauling time before committing a crew.',
 unlocks:[{type:'place',id:'fishing'}]
});
export const learnedKnowledge=new Map([fishingKnowledge,cultivationKnowledge].map(def=>[def.id,def]));
export const futureTechnologies=new Map([
 {id:'permanent-storage',name:'Permanent storage',prerequisites:['primitive-shelter'],description:'Purpose-built storage for larger reserves.'},
 {id:'stone-extraction',name:'Stone extraction',prerequisites:['stone-tools'],description:'Removing material from a deposit below the loose surface layer.'},
 {id:'route-surveying',name:'Route surveying',prerequisites:[],description:'Planning dependable routes between locations.'},
 {id:'road-construction',name:'Road construction',prerequisites:['route-surveying'],description:'Building maintained routes for movement and transport.'}
].map(definition=>[definition.id,definition]));
export const defaultLaborPolicy=Object.freeze({minimumAge:16,retirementAge:65,schoolLeavingAge:15,militaryMinimumAge:18,militaryMaximumAge:45});

export function scenarioSettings(){
 return {id:earlyTribe.id,...structuredClone(earlyTribe.defaults)};
}
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
export function validScenario(value){
 return scenarios.has(value?.id)&&integer(value.population,25,500)&&integer(value.foodDays,0,365)&&
  integer(value.shelterPercent,0,200)&&['wood','stone','tools'].every(id=>integer(value[id],0,5000))&&
  Array.isArray(value.weights)&&value.weights.length===ageBands.length&&value.weights.every(n=>integer(n,0,100))&&
  value.weights.some(Boolean)&&Array.isArray(value.ageBias)&&value.ageBias.length===ageBands.length&&
  value.ageBias.every(bias=>integer(bias,-95,95));
}
