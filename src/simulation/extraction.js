import {wrap} from '../geo.js';
import {riversNear,riverAt} from '../resources/waterways.js';
import {extractionRecipes,hauling,recoveryDays} from '../definitions/extraction.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {registry} from '../resources/registry.js';
import {stockKey,stockTile,recoveredFraction} from '../resources/stocks.js';
import {productiveArea,productionSamples} from '../world/geographic-terrain.js';
import {distanceM} from '../world/operating-region.js';
import {worksiteSpatial} from './geographic.js';
import {deliveryRoute,economicIndex,supportedWorksite,workforceSummary,worksiteLedger} from './economy.js';
import {availableQuantity,depositCapacityTicks,inventoryUsage} from './inventory.js';
import {measurement,quantityTicks,quantityFromTicks,validInventoryQuantity} from './quantity.js';

const EPS=1e-9, footprints=new WeakMap(), activeCache=new WeakMap(), reserves=new WeakMap();
const scale=id=>10**measurement(id).precision;
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);

function activeWorksites(state,index){
 const cached=activeCache.get(state.assignments);
 if(cached?.index===index)return cached.sites;
 const sites=Object.keys(state.assignments).sort().map(id=>index.holders.get(id)).filter(site=>site?.region);
 activeCache.set(state.assignments,{index,sites});
 return sites;
}

function stockDraft(state){
 let {stocks,stockRecovery}=state;
 const touched=new Set();
 return {
  fraction(tile,id){
   return recoveredFraction(id,stocks[tile.key]?.[id]??state.stocks[tile.legacy]?.[id]??1,stockRecovery[tile.key]?.[id],state.day);
  },
  take(tile,id,fraction){
   if(!touched.has(tile.key)){
    if(!touched.size){stocks={...stocks};stockRecovery={...stockRecovery};}
    stocks[tile.key]={...stocks[tile.key]};
    if(recoveryDays.get(id)||stockRecovery[tile.key])stockRecovery[tile.key]={...stockRecovery[tile.key]};
    touched.add(tile.key);
   }
   stocks[tile.key][id]=Math.max(0,fraction);
   if(recoveryDays.get(id))(stockRecovery[tile.key]??={})[id]=state.day;
  },
  finish(){return {stocks,stockRecovery};}
 };
}

function footprint(state,world,site,resources){
 const old=footprints.get(site),spatial=worksiteSpatial(world,state.stockResolutionM);
 if(old?.spatial===spatial&&old.resources===resources)return old;
 const definition=geographicDefinitions.get(site.definitionId);
 const query=spatial.query(site.position,site.region),terrain=productiveArea(world.cells,site.position,query,world.radius);
 const ids=new Set(site.resourceTargets.filter(id=>extractionRecipes.get(site.definitionId).has(id)));
 const groups=new Map();
 for(const point of productionSamples(world.cells,query,terrain,definition.terrain,state.stockResolutionM)){
  for(const row of resources.point(point,{ids,ignoreStocks:true})){
   if(!(row.density>0)||point.habitat&&row.habitat!==point.habitat)continue;
   if(!groups.has(row.id))groups.set(row.id,new Map());
   const tiles=groups.get(row.id);
   let tile=tiles.get(row.stockKey);
   if(!tile){
    const geometry=stockTile(row.stockKey,world.radius);
    tile={key:row.stockKey,legacy:stockKey(geometry.lon,geometry.lat),amount:0,area:0};
    tiles.set(row.stockKey,tile);
   }
   tile.amount+=row.density*point.areaKm2;
   tile.area+=point.areaKm2;
  }
 }
 const targets=new Map([...groups].map(([id,tiles])=>[id,[...tiles.values()]
  .sort((a,b)=>b.amount-a.amount||a.key.localeCompare(b.key))]));
 const result={spatial,resources,productiveKm2:(definition.terrain==='land'?terrain.landM2:terrain.waterM2)/1e6,targets};
 footprints.set(site,result);
 return result;
}

// The full tile reserve is measured at identical positions for every site,
// independent of footprint, geometry, assignment and simulation order.
function riverDensity(resources,tile,ids){
 const rad=Math.PI/180,km=resources.radius*rad;
 const {lon,lat,width,height}=tile;
 const reach=Math.hypot(width*Math.cos(lat*rad),height)*km;
 let quantity=0;
 for(const river of riversNear(resources.surface,tile,reach)){
  const dx=(river.b[0]-river.a[0])*river.cos,dy=river.b[1]-river.a[1],length=Math.hypot(dx,dy);
  if(!length)continue;
  // Clip several equal-width lanes of the river strip to the physical tile.
  // This captures streams thinner than the regular reserve sampling grid.
  for(const lane of [-1/3,0,1/3]){
   const offset=river.widthKm/km*lane;
   const x=wrap(river.a[0]-lon)-offset*dy/(length*river.cos),vx=dx/river.cos;
   const y=river.a[1]-lat+offset*dx/length;
   let low=0,high=1;
   for(const [origin,velocity,half] of [[x,vx,width/2],[y,dy,height/2]]){
    if(!velocity){if(Math.abs(origin)>half)high=0;continue;}
    const first=(-half-origin)/velocity,last=(half-origin)/velocity;
    low=Math.max(low,Math.min(first,last));high=Math.min(high,Math.max(first,last));
   }
   if(high<=low)continue;
   const mid=(low+high)/2,point={lon:wrap(lon+x+vx*mid),lat:lat+y+dy*mid};
   // Use the same segment precedence as the habitat sampler at confluences.
   if(riverAt(resources.surface,point.lon,point.lat)!==river)continue;
   const row=resources.point(point,{ids,ignoreStocks:true,river})[0];
   if(row?.habitat==='river')quantity+=row.density*river.lengthKm*river.widthKm*(high-low)/3;
  }
 }
 return quantity/tile.areaKm2;
}

function reserveDensity(resources,geometry,id){
 const ids=new Set([id]),fresh=resources.surface&&registry.definitions.get(id).group==='Freshwater';
 let density=0;
 for(let y=0;y<4;y++)for(let x=0;x<4;x++){
  const point={lon:geometry.west+geometry.width*(x+.5)/4,lat:geometry.south+geometry.height*(y+.5)/4};
  const row=resources.point(point,{ids,ignoreStocks:true})[0];
  if(row&&(!fresh||row.habitat!=='river'))density+=row.density;
 }
 return density/16+(fresh?riverDensity(resources,geometry,ids):0);
}

function tileCapacity(resources,tile,id){
 if(tile.capacity!==undefined)return tile.capacity;
 const geometry=stockTile(tile.key,resources.radius);
 if(!reserves.has(resources))reserves.set(resources,new Map());
 const cache=reserves.get(resources),key=tile.key+'/'+id;
 if(!cache.has(key)){
  if(cache.size>=12000)cache.delete(cache.keys().next().value);
  cache.set(key,reserveDensity(resources,geometry,id));
 }
 tile.capacity=cache.get(key)*geometry.areaKm2;
 // The footprint already weights productive habitat area, including narrow
 // water strips. The canonical tile caps access at the shared reserve.
 tile.access=Math.min(tile.amount,tile.capacity);
 return tile.capacity;
}

function harvestPlan(resources,tiles,id,wanted,stocks){
 let amount=0;
 const draws=[];
 const resource=registry.definitions.get(id);
 const reserve=resource.kind==='deposit'?1-resource.components.quantity.fraction:0;
 for(const tile of tiles){
  const capacity=tileCapacity(resources,tile,id);
  if(capacity<=EPS)continue;
  const fraction=stocks.fraction(tile,id);
  const take=Math.min(tile.access*Math.max(0,fraction-reserve),wanted-amount);
  if(take<=EPS)continue;
  amount+=take;
  draws.push({tile,capacity,fraction,take});
  if(amount>=wanted-EPS)break;
 }
 return {amount,draws};
}

function fitLots(inventory,recipe,wanted){
 const usage=inventoryUsage(inventory);
 let mass=0,volume=0,lots=wanted;
 for(const [id,amount] of Object.entries(recipe.outputs)){
  const dimensions=registry.definitions.get(id).components.storage;
  mass+=amount*dimensions.massKg;volume+=amount*dimensions.volumeM3;
  const ticks=quantityTicks(id,amount);
  lots=Math.min(lots,Math.floor(depositCapacityTicks(inventory,id,wanted*ticks)/ticks));
 }
 return Math.max(0,Math.min(lots,
  Math.floor(((usage.capacity.massKg??Infinity)-usage.massKg+EPS)/mass),
  Math.floor(((usage.capacity.volumeM3??Infinity)-usage.volumeM3+EPS)/volume)));
}

function extract(state,world,site,town,recipes,workers,hours,prior,ledger,stocks,resources){
 const progress={...prior},output={},abundance={};
 if(!recipes)return {status:'locked',progress:{},output,abundance,efficiency:0};
 if(!supportedWorksite(site,town))
  return {status:'unsupported',progress,output,abundance,efficiency:0};
 const targets=site.resourceTargets.map(id=>recipes.get(id)).filter(Boolean);
 if(!targets.length)return {status:'targets',progress:{},output,abundance,efficiency:0};
 const nation=state.nations.find(nation=>nation.id===site.ownerId);
 if(targets.some(recipe=>!nation?.knowledge.includes(recipe.knowledge)))return {status:'knowledge',progress,output,abundance,efficiency:0};
 const def=geographicDefinitions.get(site.definitionId);
 if(workers<def.staffing.required)return {status:'staffing',progress,output,abundance,efficiency:0};
 if(!resources)return {status:'unavailable',progress,output,abundance,efficiency:0};
 const {productiveKm2,targets:footprints}=footprint(state,world,site,resources);
 const commute=distanceM(site.position,town.position,world.radius)/1000;
 const reach=1/(1+commute/6);
 const area=Math.min(1,Math.sqrt(productiveKm2/(def.limits.maxAreaM2/1e6*.35)));
 const working=targets.filter(recipe=>footprints.has(recipe.resourceId)).map(recipe=>{
  const tiles=footprints.get(recipe.resourceId);
  let density=0,weight=0;
  for(const tile of tiles){
   density+=tile.amount*stocks.fraction(tile,recipe.resourceId);
   weight+=tile.area;
  }
  const resource=registry.definitions.get(recipe.resourceId);
  const richness=Math.min(1,density/(weight*resource.components.quantity.density*.3));
  abundance[recipe.resourceId]=richness;
  return {recipe,richness,tiles};
 }).filter(row=>row.richness>EPS);
 const efficiency=reach*area;
 let status='depleted';
 for(const {recipe,richness,tiles} of working){
  const {resourceId,lot}=recipe;
  // Divide labour across productive targets, never multiply it per target.
  const work=hours/hauling.hoursPerWorker*efficiency*richness*recipe.rate/working.length;
  const accrued=(progress[resourceId]??0)+work/lot;
  const carry=Math.max(0,accrued-Math.floor(accrued+EPS));
  const capacity=fitLots(ledger.inventory(site),recipe,Math.max(1,Math.floor(accrued+EPS)));
  if(!capacity){if(status!=='producing')status='storage';continue;}
  const desired=Math.min(capacity,Math.floor(accrued+EPS));
  const plan=harvestPlan(resources,tiles,resourceId,Math.max(1,desired)*lot,stocks);
  if(plan.amount+EPS<lot)continue;
  if(carry>EPS)progress[resourceId]=carry;
  else delete progress[resourceId];
  const lots=Math.min(desired,Math.floor((plan.amount+EPS)/lot));
  if(!lots){if(status==='depleted')status='accumulating';continue;}
  status='producing';
  let remaining=lots*lot;
  for(const {tile,capacity,fraction,take} of plan.draws){
   const drawn=Math.min(remaining,take);
   stocks.take(tile,resourceId,fraction-drawn/capacity);
   remaining-=drawn;
   if(remaining<=EPS)break;
  }
  for(const [id,perLot] of Object.entries(recipe.outputs)){
   const amount=quantityFromTicks(id,quantityTicks(id,perLot)*lots);
   ledger.harvest(site,id,amount);
   output[id]=amount;
  }
 }
 return {status,progress,output,abundance,efficiency};
}

function haul(state,world,site,town,ledger,budget){
 const output={};let hours=0;
 const inventory=ledger.inventory(site);
 if(!inventory||!Object.keys(inventory.goods).length)return {status:'empty',hours,output};
 if(!deliveryRoute(state,site,town,world.radius))return {status:'disconnected',hours,output};
 const distance=distanceM(site.position,town.position,world.radius)/1000;
 const tripHours=hauling.loadingHours+2*distance/hauling.speedKmH;
 let loads=budget/tripHours,status=budget>EPS?'blocked':'staffing';
 for(const id of Object.keys(inventory.goods).sort()){
  const amount=availableQuantity(inventory,id);
  if(!amount)continue;
  const dimensions=registry.definitions.get(id).components.storage;
  const load=Math.max(dimensions.massKg/hauling.kgPerTrip,dimensions.volumeM3/hauling.m3PerTrip);
  const ticks=Math.min(quantityTicks(id,amount),Math.floor((loads+EPS)/load*scale(id)));
  if(!ticks){if(!hours)status='capacity';continue;}
  const delivered=ledger.deliver(site,id,ticks);
  if(!delivered)continue;
  output[id]=delivered;
  loads-=delivered*load;
  hours+=delivered*load*tripHours;
  status='delivered';
 }
 return {status,hours,output};
}

export const productionStatus={
 ready:'Ready for the next day',producing:'Producing',accumulating:'Accumulating progress toward the next harvest',staffing:'Insufficient workforce',
 storage:'Field storage is full or cannot fit the harvest',depleted:'No accessible harvestable reserves',
 unsupported:'No usable supporting settlement',targets:'Select a resource with an implemented harvest',
 knowledge:'Missing required knowledge',locked:'Production is technology-locked',unavailable:'No generated resource data'
};
export const deliveryStatus={delivered:'Delivered',empty:'No goods awaiting delivery',disconnected:'No eligible delivery route',
 blocked:'Destination has insufficient compatible storage or goods are reserved',staffing:'No hauling hours available',
 capacity:'The available hauling hours cannot carry one unit'};

export function extractDay(state,world){
 const index=economicIndex(state),sites=activeWorksites(state,index);
 if(!sites.length)return state;
 const resources=world.geography?.resources?.(state);
 const ledger=worksiteLedger(state,world.radius),stocks=stockDraft(state),worksiteActivity={...state.worksiteActivity};
 const labour={day:state.day,hours:{}};
 // Stable rotation prevents command or array order from setting a permanent
 // priority when multiple crews have access to the same physical reserves.
 const start=state.day%sites.length;
 for(let i=0;i<sites.length;i++){
  const site=sites[(start+i)%sites.length],town=index.holders.get(site.settlementId);
  if(!ledger.inventory(site))continue;
  const workers=state.assignments[site.id].workers,totalHours=workers*hauling.hoursPerWorker;
  const canDeliver=deliveryRoute(state,site,town,world.radius);
  const haulHours=canDeliver?totalHours*hauling.workFraction:0;
  const earlier=haul(state,world,site,town,ledger,haulHours);
  const harvestHours=extractionRecipes.has(site.definitionId)&&workers>=geographicDefinitions.get(site.definitionId).staffing.required?
   totalHours-haulHours:0;
  const report=extract(state,world,site,town,extractionRecipes.get(site.definitionId),workers,harvestHours,
   state.worksiteActivity[site.id]?.progress??{},ledger,stocks,resources);
  const later=haul(state,world,site,town,ledger,totalHours-harvestHours-earlier.hours);
  const delivered={...earlier.output};
  for(const [id,amount] of Object.entries(later.output))
   delivered[id]=quantityFromTicks(id,quantityTicks(id,delivered[id]??0)+quantityTicks(id,amount));
  const hoursUsed=harvestHours+earlier.hours+later.hours;
  worksiteActivity[site.id]={day:state.day,...report,delivered,delivery:earlier.hours||later.hours?'delivered':later.status,hoursUsed};
  if(hoursUsed>EPS&&town)labour.hours[town.id]=(labour.hours[town.id]??0)+hoursUsed;
 }
 return ledger.finish({...state,...stocks.finish(),worksiteActivity,worksiteLabour:labour});
}

export function manualWorksiteDelivery(state,id,world){
 const {holders}=economicIndex(state),site=holders.get(id),town=holders.get(site?.settlementId);
 if(site?.ownerId!==state.playerId||!deliveryRoute(state,site,town,world.radius))throw Error(deliveryStatus.disconnected);
 const ledger=worksiteLedger(state,world.radius),previous=state.worksiteActivity[id];
 const sameDay=previous?.day===state.day,hoursUsed=sameDay?previous.hoursUsed:0;
 const labour=state.worksiteLabour.day===state.day?state.worksiteLabour.hours:{};
 const used=labour[town.id]??0;
 const pool=workforceSummary(state,town).eligible*hauling.hoursPerWorker-used;
 const crew=(state.assignments[id]?.workers??0)*hauling.hoursPerWorker-hoursUsed;
 const result=haul(state,world,site,town,ledger,Math.max(0,Math.min(pool,crew)));
 if(!result.hours)throw Error(deliveryStatus[result.status]);
 const delivered={...(sameDay?previous.delivered:{})};
 for(const [id,amount] of Object.entries(result.output))
  delivered[id]=quantityFromTicks(id,quantityTicks(id,delivered[id]??0)+quantityTicks(id,amount));
 return ledger.finish({...state,worksiteLabour:{day:state.day,hours:{...labour,[town.id]:used+result.hours}},
  worksiteActivity:{...state.worksiteActivity,[id]:{
  status:sameDay?previous.status:'ready',efficiency:sameDay?previous.efficiency:0,progress:previous?.progress??{},
  output:sameDay?previous.output:{},abundance:sameDay?previous.abundance:{},day:state.day,
  delivered,delivery:'delivered',hoursUsed:hoursUsed+result.hours
 }}});
}

export function reconcileWorksiteActivity(previous,state,id){
 if(!previous.worksiteActivity[id])return state;
 const worksiteActivity={...state.worksiteActivity},site=economicIndex(state).holders.get(id),former=economicIndex(previous).holders.get(id);
 if(!site)delete worksiteActivity[id];
 else if(JSON.stringify([site.position,site.region,site.resourceTargets,site.settlementId])!==
  JSON.stringify([former.position,former.region,former.resourceTargets,former.settlementId]))
  worksiteActivity[id]={...worksiteActivity[id],progress:{},abundance:{}};
 return {...state,worksiteActivity};
}

export function validWorksiteActivity(state){
 const labour=state.worksiteLabour;
 if(!record(state.worksiteActivity)||!record(labour)||!Number.isSafeInteger(labour.day)||labour.day<0||labour.day>state.day||
  !record(labour.hours)||Object.entries(labour.hours).some(([id,hours])=>!id||id.length>60||!Number.isFinite(hours)||hours<=0))return false;
 const {holders}=economicIndex(state);
 const amounts=rows=>record(rows)&&Object.entries(rows).every(([id,amount])=>validInventoryQuantity(id,amount)&&amount>0);
 const fractions=(rows,site,max)=>record(rows)&&Object.entries(rows).every(([id,value])=>
  site.resourceTargets.includes(id)&&Number.isFinite(value)&&value>=0&&value<=max);
 return Object.entries(state.worksiteActivity).every(([id,row])=>{
  const site=holders.get(id);
  return site?.region&&row&&Number.isSafeInteger(row.day)&&row.day>=0&&row.day<=state.day&&
   Object.hasOwn(productionStatus,row.status)&&Object.hasOwn(deliveryStatus,row.delivery)&&
   Number.isFinite(row.efficiency)&&row.efficiency>=0&&row.efficiency<=1&&
   Number.isFinite(row.hoursUsed)&&row.hoursUsed>=0&&row.hoursUsed<=geographicDefinitions.get(site.definitionId).staffing.maximum*hauling.hoursPerWorker+EPS&&
   amounts(row.output)&&amounts(row.delivered)&&fractions(row.progress,site,1)&&fractions(row.abundance,site,1);
 });
}
