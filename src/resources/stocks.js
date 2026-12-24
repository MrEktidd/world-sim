import {wrap} from '../geo.js';
import {registry} from './registry.js';
import {extractionByResource,recoveryDays,renewableProducts} from '../definitions/extraction.js';

const rad=Math.PI/180;
function grid(radius,tileKm){
 const rows=Math.ceil(Math.PI*radius/tileKm);
 return {rows,step:180/rows};
}
function columns(row,rows,radius,tileKm){
 return Math.max(1,Math.ceil(2*Math.PI*radius*Math.cos(Math.PI*((row+.5)/rows-.5))/tileKm));
}
// Bands have roughly resolutionM height and latitude-adjusted longitude widths.
export function stockKey(lon,lat,radius,resolutionM=100){
 if(radius===undefined) // Read the Alpha 0.3.01 coordinate keys.
  return Math.floor((wrap(lon)+180)*1000)+','+Math.min(179999,Math.floor((lat+90)*1000));
 const tileKm=resolutionM/1000,{rows,step}=grid(radius,tileKm);
 const row=Math.min(rows-1,Math.floor((lat+90)/step));
 const count=columns(row,rows,radius,tileKm);
 return (resolutionM===100?'physical:':'physical-'+resolutionM+':')+row+','+Math.min(count-1,Math.floor((wrap(lon)+180)/360*count));
}
export function stockTile(key,radius){
 const match=/^(?:(physical)(?:-([1-9]\d{0,5}))?:)?(\d+),(\d+)$/.exec(key);
 if(!match)return null;
 const [,physical,resolution,aText,bText]=match;
 const a=Number(aText),b=Number(bText),tileKm=Number(resolution??100)/1000;
 const {rows,step}=grid(radius,tileKm),count=physical?columns(a,rows,radius,tileKm):360000;
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)|| (physical?(a>=rows||b>=count):(a>=360000||b>=180000)))return null;
 const width=360/count,height=physical?step:.001;
 const west=(physical?b:a)*width-180,south=(physical?a*step:b*.001)-90;
 return {west,south,width,height,lon:west+width/2,lat:south+height/2,
  areaKm2:radius**2*width*rad*(Math.sin((south+height)*rad)-Math.sin(south*rad))};
}
// Keep the legacy key format and restore fallback at 100 m. New campaigns
// select a coarser local stock cohort; existing saves retain their resolution.
export const DEFAULT_STOCK_RESOLUTION_M=100;
export const NEW_CAMPAIGN_STOCK_RESOLUTION_M=250;
export const validStockResolution=value=>Number.isInteger(value)&&value>=1&&value<=100000;
export const legacyStockModel=Object.freeze({version:1,poolResolutionM:null,groups:Object.freeze([])});
// Version 1 assigns these identities to pools for the life of the save.
// A later recipe or catalogue group change requires an explicit stock-model decision.
const stockGroupsV1=new Map(Object.entries({
 Plants:['wheat','barley','rice','maize','potatoes','tomatoes','flax','cotton','blueberries','strawberries','apples','grapes','dates','olives','carrots'],
 Wildlife:['wild-cattle','wild-goats','wild-sheep','wild-boar','deer','elk','bison','wild-horses','wild-chickens','rabbits','wild-ducks','bees'],
 Freshwater:['salmon','trout','pike','perch','carp'],
 Marine:['cod','tuna','herring','mackerel','sardines','crab','lobster','oysters','mussels','shrimp'],
 Trees:['oak','pine','birch','spruce','cedar','maple','willow','acacia','palm','mahogany'],
 'Stone and soil':['salt','limestone','clay','gypsum','phosphate','obsidian']
}));
const poolGroupV1=new Map([...stockGroupsV1].flatMap(([group,ids])=>ids.map(id=>[id,group])));
export const newStockModel=Object.freeze({version:1,poolResolutionM:1000,groups:Object.freeze([...stockGroupsV1.keys()])});

export function validStockModel(model,resolution){
 return model?.version===1&&Array.isArray(model.groups)&&
  new Set(model.groups).size===model.groups.length&&
  model.groups.every(group=>stockGroupsV1.has(group))&&
  (model.groups.length?validStockResolution(model.poolResolutionM)&&model.poolResolutionM>resolution:model.poolResolutionM===null);
}

export function stockResolutionFor(id,resolution,model){
 if(model?.version!==1||!model.groups.length)return resolution;
 const resourceId=id.startsWith('yield:')?id.slice(6):id;
 return model.groups.includes(poolGroupV1.get(resourceId))?model.poolResolutionM:resolution;
}
export function stockResolution(key){
 const match=/^physical(?:-([1-9]\d{0,5}))?:/.exec(key);
 return match?Number(match[1]??DEFAULT_STOCK_RESOLUTION_M):null;
}
// All fractions are relative to the generated stock in a physical tile.
export function accessibleFraction(resource,natural,product=1){
 const method=extractionByResource.get(resource.id);
 if(!method)return 0;
 const fraction=resource.components.quantity.fraction;
 if(method.stock==='deposit')return Math.max(0,natural-(1-fraction));
 if(method.stock==='product')return natural*fraction*product;
 return natural;
}

export function poolStockKey(key,model){
 return Boolean(model?.poolResolutionM)&&stockResolution(key)===model.poolResolutionM;
}

export function stockFraction(stocks,recovery,day,key,id,legacy,pooled=false){
 return recoveredFraction(id,stocks[key]?.[id]??stocks[legacy]?.[id]??1,recovery[key]?.[id],day,undefined,pooled);
}

export function validStocks(stocks,resolution=DEFAULT_STOCK_RESOLUTION_M,radius,model){
 return validStockResolution(resolution)&&stocks&&typeof stocks==='object'&&!Array.isArray(stocks)&&
  Object.entries(stocks).every(([key,values])=>{
   const match=/^(?:(physical(?:-[1-9]\d{0,5})?):)?(0|[1-9]\d*),(0|[1-9]\d*)$/.exec(key);
   if(!match)return false;
   const [,prefix,x,y]=match;
   const coordinates=[Number(x),Number(y)];
   const keyedResolution=stockResolution(key);
   const canonical=keyedResolution===DEFAULT_STOCK_RESOLUTION_M?'physical':'physical-'+keyedResolution;
   const allowed=prefix===canonical&&(keyedResolution===resolution||keyedResolution===model?.poolResolutionM);
   return coordinates.every(Number.isSafeInteger)&&(prefix?allowed:coordinates[0]<360000&&coordinates[1]<180000)&&
    (!radius||Boolean(stockTile(key,radius)))&&values&&typeof values==='object'&&!Array.isArray(values)&&
    Object.entries(values).every(([id,fraction])=>{
     const stockResolution=stockResolutionFor(id,resolution,model);
     return (prefix?keyedResolution===stockResolution:stockResolution===resolution)&&
      (['deposit','wild'].includes(registry.definitions.get(id)?.kind)||renewableProducts.get(id.slice(6))===id)&&
      Number.isFinite(fraction)&&fraction>=0&&fraction<=1;
    });
  });
}

// Recovery approaches the original generated stock. Missing timestamps
// describe fixed adjustments, including all pre-extraction campaign stocks.
export function recoveredFraction(id,fraction,lastDay,day,duration=recoveryDays.get(id),pooled=false){
 if(!duration||lastDay===undefined||day<=lastDay)return fraction;
 const recovered=1-(1-fraction)*Math.exp(-(day-lastDay)/duration);
 // On a large pool the old relative cleanup threshold can erase a
 // complete harvest overnight. Let pool recovery approach capacity naturally.
 return !pooled&&recovered>=.9999?1:recovered;
}

// Settle recovery accrued under the old rate before starting the new clock.
export function upgradeAquaticRecovery(state){
 return settlePriorRecovery(state,id=>['fresh','sea'].includes(registry.definitions.get(id)?.components.habitat?.medium)?240:null);
}

export function upgradeFoodRecovery(state){
 return settlePriorRecovery(state,id=>{
  const resource=registry.definitions.get(id);
  if(resource?.group==='Freshwater')return 40;
  if(resource?.group==='Wildlife'&&extractionByResource.get(id)?.recoveryDays!=null)return 720;
  return null;
 });
}

function settlePriorRecovery(state,previousDays){
 let {stocks,stockRecovery}=state;
 for(const [key,times] of Object.entries(state.stockRecovery)){
  const changed=Object.entries(times).map(([id,lastDay])=>[id,lastDay,previousDays(id)])
   .filter(([,lastDay,duration])=>lastDay<state.day&&duration);
  if(!changed.length)continue;
  if(stocks===state.stocks){
   stocks={...stocks};
   stockRecovery={...stockRecovery};
  }
  stocks[key]={...stocks[key]};
  stockRecovery[key]={...times};
  for(const [id,lastDay,duration] of changed){
   stocks[key][id]=recoveredFraction(id,stocks[key][id],lastDay,state.day,duration);
   stockRecovery[key][id]=state.day;
  }
 }
 return stocks===state.stocks?state:{...state,stocks,stockRecovery};
}

export function validStockRecovery(renewal,stocks,day){
 return renewal&&typeof renewal==='object'&&!Array.isArray(renewal)&&Object.entries(renewal).every(([key,ids])=>
  stocks[key]&&ids&&typeof ids==='object'&&!Array.isArray(ids)&&Object.entries(ids).every(([id,lastDay])=>
   Object.hasOwn(stocks[key],id)&&recoveryDays.get(id)>0&&Number.isSafeInteger(lastDay)&&lastDay>=0&&lastDay<=day));
}

// Sweep only modified renewable tiles at month boundaries. A rested tile
// drops out of the save once it is back at generation's initial fraction.
export function compactStockRecovery(state,radius){
 let {stocks,stockRecovery}=state;
 for(const [key,ids] of Object.entries(state.stockRecovery)){
  let values,times;
  for(const [id,day] of Object.entries(ids)){
   if(recoveredFraction(id,state.stocks[key][id],day,state.day,undefined,poolStockKey(key,state.stockModel))!==1)continue;
   if(stocks===state.stocks){stocks={...stocks};stockRecovery={...stockRecovery};}
   values??={...stocks[key]};times??={...ids};
   const tile=stockTile(key,radius);
   if(tile&&state.stocks[stockKey(tile.lon,tile.lat)]?.[id]!==undefined)values[id]=1;
   else delete values[id];
   delete times[id];
  }
  if(!values)continue;
  if(Object.keys(values).length)stocks[key]=values;
  else delete stocks[key];
  if(Object.keys(times).length)stockRecovery[key]=times;
  else delete stockRecovery[key];
 }
 return stocks===state.stocks?state:{...state,stocks,stockRecovery};
}
