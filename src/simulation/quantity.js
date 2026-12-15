import {registry} from '../resources/registry.js';
import {goods} from '../definitions/dawn.js';

const defaults={kg:3,L:3,t:6,'m³':3};
const measurements=new Map();
export function measurement(id){
 if(measurements.has(id))return measurements.get(id);
 if(!Object.hasOwn(goods,id))throw Error('Unknown inventory good '+id);
 const resource=registry.definitions.get(id),unit=id==='timber'?'units':resource.unit;
 const precision=resource.components.measurement?.precision??defaults[unit]??0;
 const metadata=Object.freeze({unit,precision});
 measurements.set(id,metadata);
 return metadata;
}

// Persist decimal quantities in their catalogue units. Convert to checked safe
// integers at the arithmetic boundary, then convert back for serialization.
export function quantityTicks(id,value){
 const {precision}=measurement(id);
 const scale=10**precision;
 const ticks=Math.round(value*scale);
 if(!Number.isFinite(value)||!Number.isSafeInteger(ticks)||ticks/scale!==value)
  throw Error('Invalid precision or range for '+id);
 return ticks;
}
export function validInventoryQuantity(id,value){
 try{return value>=0&&quantityTicks(id,value)>=0;}catch{return false;}
}
export function quantityFromTicks(id,ticks){
 if(!Number.isSafeInteger(ticks)||ticks<0)throw Error('Invalid inventory balance');
 const amount=ticks/10**measurement(id).precision;
 if(quantityTicks(id,amount)!==ticks)throw Error('Inventory precision overflow');
 return amount;
}
export function addQuantity(id,current,delta){
 return quantityFromTicks(id,quantityTicks(id,current)+quantityTicks(id,delta));
}
export function formatQuantity(id,value){
 const {unit,precision}=measurement(id);
 return new Intl.NumberFormat(undefined,{maximumFractionDigits:precision}).format(value)+' '+unit;
}

export function formatScaledQuantity(id,value){
 const {unit}=measurement(id);
 let amount=value,label=unit;
 if(unit==='kg'&&value>=1000){amount=value/1000;label='t';}
 if(unit==='t'&&value>0&&value<1){amount=value*1000;label='kg';}
 if(unit==='L'&&value>=1000){amount=value/1000;label='m³';}
 return new Intl.NumberFormat(undefined,{maximumSignificantDigits:5}).format(amount)+' '+label;
}
