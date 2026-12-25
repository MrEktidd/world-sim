// Stockpile layout and preset data are view preferences, not campaign simulation.
// Custom named presets are shared across local campaigns; active customization
// is stored by the stockpile controller under its existing campaign preference.
import {canonicalAnimalGood} from '../resources/animal-products.js';
import {formatScaledQuantity} from '../simulation/quantity.js';
import {cargoByGood} from './logistics.js';
import {readPreference,savePreference} from './ui.js';

export const STOCKPILE_FIELDS=Object.freeze([
 {id:'stored',label:'On hand',short:'Stock',title:'Physical stock including reservations',minWidth:63},
 {id:'available',label:'Available',short:'Free',title:'Unreserved physical stock',minWidth:63},
 {id:'reserved',label:'Reserved',short:'Res.',title:'Stock committed to reservations',minWidth:66},
 {id:'transit',label:'In transit',short:'Cargo',title:'Owned cargo in transit, not promised imports',minWidth:65},
 {id:'production',label:'Produced/day',short:'Made/d',title:'Observed gross production per day over up to seven completed days',minWidth:68},
 {id:'consumption',label:'Consumed/day',short:'Used/d',title:'Observed consumption per day over up to seven completed days',minWidth:68},
 {id:'balance',label:'Production balance/day',short:'Net/d',title:'Produced minus consumed per day; excludes trade, transfers and spoilage',minWidth:68},
 {id:'days',label:'Days of supply',short:'Days',title:'Unreserved stock divided by recent consumption; no estimate without observed usage',minWidth:48}
]);
const fieldIds=new Set(STOCKPILE_FIELDS.map(field=>field.id));
const defaultFields=Object.freeze(['stored','production','consumption']);
export const DEFAULT_STOCKPILE_DISPLAY=Object.freeze({
 fields:defaultFields,columns:'auto',density:'compact',icons:true,colors:true,groupBy:'category',
 showDepleted:true,watch:null,favorites:Object.freeze([])
});
const preset=(id,name,fields)=>Object.freeze({id,name,config:Object.freeze({...DEFAULT_STOCKPILE_DISPLAY,fields:Object.freeze(fields)})});
export const BUILTIN_STOCKPILE_PRESETS=Object.freeze([
 preset('inventory','Inventory',['stored']),
 preset('production','Production',['stored','production','consumption','balance']),
 preset('supply','Supply security',['available','transit','consumption','days'])
]);
const presetKey='world-sim.stockpile-presets.v1';
const builtinIds=new Set(BUILTIN_STOCKPILE_PRESETS.map(p=>p.id));
const validId=(id,ids)=>typeof id==='string'&&(!ids||ids.has(id));
const cleanIds=(list,ids)=>Array.isArray(list)?[...new Set(list.map(canonicalAnimalGood).filter(id=>validId(id,ids)))]:[];
export function normalizeStockpileDisplay(value,validIds){
 const raw=value&&typeof value==='object'?value:{};
 const fields=Array.isArray(raw.fields)?[...new Set(raw.fields.filter(id=>fieldIds.has(id)))]:[...defaultFields];
 const numeric=Number(raw.columns);
 const columns=Number.isInteger(numeric)&&numeric>=1&&numeric<=4?numeric:'auto';
 const watch=Object.hasOwn(raw,'watch')?raw.watch:raw.ids; // 0.4.03 compatibility.
 const favorites=cleanIds(raw.favorites,validIds);
 const manual=Array.isArray(watch)?[...new Set([...cleanIds(watch,validIds),...favorites])]:null;
 return {
  fields:fields.length?fields:['stored'],columns,density:raw.density==='comfortable'?'comfortable':'compact',
  icons:raw.icons!==false,colors:raw.colors!==false,groupBy:raw.groupBy==='alphabetical'?'alphabetical':'category',
  showDepleted:raw.showDepleted!==false,watch:manual,favorites
 };
}
export function normalizeStockpilePresets(value,validIds){
 const seenIds=new Set(),seenNames=new Set();
 return (Array.isArray(value)?value:[]).flatMap(item=>{
  if(!item||typeof item.id!=='string'||typeof item.name!=='string')return [];
  const id=item.id.trim(),name=item.name.trim().slice(0,64),nameKey=name.toLocaleLowerCase();
  if(!id||id.length>100||!name||builtinIds.has(id)||seenIds.has(id)||seenNames.has(nameKey))return [];
  seenIds.add(id);seenNames.add(nameKey);
  return [{id,name,config:normalizeStockpileDisplay(item.config,validIds)}];
 }).slice(0,100);
}
export function loadStockpilePresets(validIds){
 return normalizeStockpilePresets(readPreference(presetKey).presets,validIds);
}
export function saveStockpilePresets(custom,validIds){
 const presets=normalizeStockpilePresets(custom,validIds);
 savePreference(presetKey,{presets});
 return presets;
}
export function stockpileTransit(state,report){
 if(!state?.playerId)return new Map();
 const source=report?.towns??state.settlements??[];
 const towns=new Set(source.filter(town=>town.ownerId===state.playerId).map(town=>town.id));
 return cargoByGood(state.transportRoutes??[],towns,state.council?.missions??[]);
}
export function stockpileDisplayStats(row,transit=0){
 const production=row.production,consumption=row.consumption;
 return {...row,transit,balance:production==null||consumption==null?null:production-consumption,
  days:consumption>0?Math.max(0,row.available??0)/consumption:null};
}
const daysNumber=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
export function formatStockpileField(row,field){
 const value=row[field];
 if(value==null||!Number.isFinite(value))return '—';
 if(field==='days')return (value>0&&value<.1?'<0.1':daysNumber.format(value))+'d';
 if(field==='balance'){
  if(value===0)return formatScaledQuantity(row.id,0);
  return (value<0?'−':'+')+formatScaledQuantity(row.id,Math.abs(value));
 }
 if((field==='production'||field==='consumption')&&value===0)return '—';
 return formatScaledQuantity(row.id,value);
}
