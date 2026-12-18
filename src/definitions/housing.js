import {logGoods} from '../resources/timber.js';

export const foundingCampShelter=8;
export const foundingShelterCapacity=town=>Math.max(town?.housing??0,foundingCampShelter);

// This is an internal construction workplace, not a map placement.
export const primitiveHousing=Object.freeze({
 id:'settlement-housing',name:'Primitive shelter',knowledge:'primitive-shelter',capacity:12,
 construction:Object.freeze({
  hours:24,staffing:Object.freeze({required:1,maximum:4}),
  materials:Object.freeze([Object.freeze({goods:logGoods,amount:2,label:'Any timber logs'})])
 })
});
