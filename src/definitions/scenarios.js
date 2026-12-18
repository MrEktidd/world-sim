import {inheritedKnowledge} from './technologies.js';
import {logGoods} from '../resources/timber.js';
export {inheritedKnowledge,learnedKnowledge,futureTechnologies,fishingKnowledge} from './technologies.js';
export const ageBands=Object.freeze([
 {name:'Children',min:0,max:14},
 {name:'Adolescents',min:15,max:17},
 {name:'Adults',min:18,max:59},
 {name:'Older adults',min:60,max:84}
]);
export const earlyTribe=Object.freeze({
 id:'early-tribe',name:'Early tribe',
 description:'A formerly nomadic tribe establishes its first permanent settlement with inherited skills and portable supplies.',
 knowledge:[...inheritedKnowledge.keys()],
 defaults:{population:120,foodDays:30,shelterPercent:100,timberLog:'pine-logs',logs:6,stone:40,tools:20,weights:[32,7,55,6],ageBias:[40,15,44,74]}
});
export const scenarios=new Map([[earlyTribe.id,earlyTribe]]);
export const defaultLaborPolicy=Object.freeze({minimumAge:16,retirementAge:65,schoolLeavingAge:15,militaryMinimumAge:18,militaryMaximumAge:45});

export function scenarioSettings(){
 return {id:earlyTribe.id,...structuredClone(earlyTribe.defaults)};
}
export const startingSupplyFields=Object.freeze(['population','foodDays','shelterPercent','logs','stone','tools']);
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
export function validScenario(value){
 return scenarios.has(value?.id)&&integer(value.population,25,500)&&integer(value.foodDays,0,365)&&
  integer(value.shelterPercent,0,200)&&['logs','stone','tools'].every(id=>integer(value[id],0,5000))&&
  logGoods.includes(value.timberLog)&&!Object.hasOwn(value,'wood')&&
  Array.isArray(value.weights)&&value.weights.length===ageBands.length&&value.weights.every(n=>integer(n,0,100))&&
  value.weights.some(Boolean)&&Array.isArray(value.ageBias)&&value.ageBias.length===ageBands.length&&
  value.ageBias.every(bias=>integer(bias,-95,95));
}
