import {arrivingQuantity,splitAges} from './stock-age.js';
import {lotEpsilon as EPS,planThroughput,productiveRate,wholeLots} from './throughput.js';
import {equipmentFactor} from './equipment.js';
import {productivity} from '../definitions/technologies.js';
import {routeCrews} from './transport.js';
import {foodLabour} from '../definitions/food-labour.js';
import {daysPerMonth,monthsPerYear} from './clock.js';
import {foodOutlook} from './food-outlook.js';
import {orderReserves,stockObjective} from './economic-policy.js';
import {seedReserveTargets} from './seed-reserves.js';
import {cohortTotal} from './demographics.js';
import {farmWork} from './cultivation.js';
import {wrap} from '../geo.js';
import {riversNear,riverAt} from '../resources/waterways.js';
import {extractionRecipes,extractionByResource,hauling,recoveryDays,renewableProducts,productionBalance,extractionAreaShare,extractionAbundanceShare} from '../definitions/extraction.js';
import {geographicDefinitions} from '../definitions/geographic.js';
import {foodSecurity} from '../definitions/food-security.js';
import {registry} from '../resources/registry.js';
import {stockKey,stockTile,stockFraction,recoveredFraction,accessibleFraction,stockResolutionFor} from '../resources/stocks.js';
import {productiveArea,productionSamples} from '../world/geographic-terrain.js';
import {distanceM} from '../world/operating-region.js';
import {worksiteDeliveryPlan} from './worksite-route.js';
export {worksiteDeliveryPlan} from './worksite-route.js';
import {worksiteSpatial} from './geographic.js';
import {economicIndex,supportedWorksite,workforceSummary,worksiteLedger} from './economy.js';
import {availableQuantity,changeInventory,depositCapacityTicks,inventoryId,inventoryUsage,makeInventory} from './inventory.js';
import {addQuantity,measurement,quantityTicks,quantityFromTicks,validInventoryQuantity} from './quantity.js';

const foodForecasts=new WeakMap(), settledForecasts=new WeakMap(), shiftProjections=new WeakMap();
const footprints=new WeakMap(), productionGeometries=new WeakMap(), activeCache=new WeakMap(), reserves=new WeakMap(), loads=new Map();
const mandatoryOutputs=new WeakMap();
const scale=id=>10**measurement(id).precision;
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);

function activeWorksites(state,index){
 const cached=activeCache.get(state.assignments);
 if(cached?.index===index)return cached.sites;
 const sites=Object.keys(state.assignments).sort().map(id=>index.holders.get(id)).filter(site=>site?.region);
 activeCache.set(state.assignments,{index,sites});
 return sites;
}

// Preserve immutable snapshots without spreading a large sparse stock dictionary.
function copyStocks(rows){
 const next={};
 for(const key of Object.keys(rows))next[key]=rows[key];
 return next;
}

function stockDraft(state){
 let {stocks,stockRecovery}=state;
 const touched=new Set();
 return {
  fraction(tile,id){
   return stockFraction(stocks,stockRecovery,state.day,tile.key,id,tile.legacy,tile.pooled);
  },
  fractionFor(id){
   const duration=recoveryDays.get(id)??0;
   return tile=>recoveredFraction(id,stocks[tile.key]?.[id]??stocks[tile.legacy]?.[id]??1,stockRecovery[tile.key]?.[id],state.day,duration,tile.pooled);
  },
  take(tile,id,fraction){
   if(!touched.has(tile.key)){
    if(!touched.size){stocks=copyStocks(stocks);stockRecovery=copyStocks(stockRecovery);}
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
 if(old?.spatial===spatial&&old.resources===resources&&old.revision===resources.revision&&old.stockModel===state.stockModel)return old;
 const definition=geographicDefinitions.get(site.definitionId);
 const query=spatial.query(site.position,site.region),terrain=productiveArea(world.cells,site.position,query,world.radius);
 const ids=new Set(site.resourceTargets.filter(id=>extractionRecipes.get(site.definitionId).has(id)));
 const groups=new Map();
 const queryUsesStockModel=resources.stockModel===state.stockModel;
 for(const point of productionSamples(world.cells,query,terrain,definition.terrain,state.stockResolutionM)){
  let fallbackPool;
  for(const row of resources.point(point,{ids,ignoreStocks:true})){
   if(!(row.density>0)||point.habitat&&row.habitat!==point.habitat)continue;
   if(!groups.has(row.id))groups.set(row.id,new Map());
   const tiles=groups.get(row.id);
   const resolution=stockResolutionFor(row.id,state.stockResolutionM,state.stockModel);
   const pooled=resolution!==state.stockResolutionM;
   const key=pooled&&!queryUsesStockModel?(fallbackPool??=stockKey(point.lon,point.lat,world.radius,resolution)):row.stockKey;
   let tile=tiles.get(key);
   if(!tile){
    const geometry=stockTile(key,world.radius);
    // Keep the reserve sampling density when a pool covers several fine tiles.
    const samples=pooled?Math.min(16,Math.ceil(4*resolution/state.stockResolutionM)):4;
    tile={key,legacy:pooled?undefined:stockKey(geometry.lon,geometry.lat),pooled,samples,amount:0,area:0};
    tiles.set(key,tile);
   }
   tile.amount+=row.density*point.areaKm2;
   tile.area+=point.areaKm2;
  }
 }
 const targets=new Map([...groups].map(([id,tiles])=>[id,[...tiles.values()]
  .sort((a,b)=>b.amount-a.amount||a.key.localeCompare(b.key))]));
 const result={spatial,resources,revision:resources.revision,stockModel:state.stockModel,productiveKm2:(definition.terrain==='land'?terrain.landM2:terrain.waterM2)/1e6,targets};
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

function reserveDensity(resources,geometry,id,samples){
 const ids=new Set([id]),fresh=resources.surface&&registry.definitions.get(id).group==='Freshwater';
 let density=0;
 for(let y=0;y<samples;y++)for(let x=0;x<samples;x++){
  const point={lon:geometry.west+geometry.width*(x+.5)/samples,lat:geometry.south+geometry.height*(y+.5)/samples};
  const row=resources.point(point,{ids,ignoreStocks:true})[0];
  if(row&&(!fresh||row.habitat!=='river'))density+=row.density;
 }
 return density/(samples*samples)+(fresh?riverDensity(resources,geometry,ids):0);
}

function tileCapacity(resources,tile,id){
 if(tile.capacity!==undefined)return tile.capacity;
 const geometry=stockTile(tile.key,resources.radius);
 const identity=resources.revision??resources;
 if(!reserves.has(identity))reserves.set(identity,new Map());
 const cache=reserves.get(identity),key=tile.key+'/'+id+'/'+tile.samples;
 if(!cache.has(key)){
  if(cache.size>=12000)cache.delete(cache.keys().next().value);
  cache.set(key,reserveDensity(resources,geometry,id,tile.samples));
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
 const resource=registry.definitions.get(id),productKey=renewableProducts.get(id);
 for(const tile of tiles){
  const capacity=tileCapacity(resources,tile,id);
  if(capacity<=EPS)continue;
  const natural=stocks.fraction(tile,id);
  const fraction=productKey?stocks.fraction(tile,productKey):natural;
  const accessible=accessibleFraction(resource,natural,fraction);
  const take=Math.min(tile.access*accessible,wanted-amount);
  if(take<=EPS)continue;
  const depletionCapacity=productKey?capacity*accessibleFraction(resource,natural):capacity;
  amount+=take;
  draws.push({tile,capacity:depletionCapacity,fraction,take});
  if(amount>=wanted-EPS)break;
 }
 return {amount,draws,stockId:productKey??id};
}

function collectionTarget(state,site,good,base){
 const town=economicIndex(state).holders.get(site.settlementId);
 // Keep collecting a working supply above protected workshop inputs.
 // Stopping at the reserve itself would deadlock a surplus order.
 const working=quantityTicks(good,base);
 const reserve=quantityTicks(good,orderReserves(state,site.settlementId).get(good)??0);
 const objective=quantityTicks(good,town?stockObjective(town,good):0);
 const seed=seedReserveTargets(state).get(site.settlementId)?.get(good)??0;
 return Math.min(Number.MAX_SAFE_INTEGER,Math.max(objective,working+reserve,seed));
}

function fitLots(inventory,recipe,wanted,usage=inventoryUsage(inventory)){
 let outputs=mandatoryOutputs.get(recipe);
 if(!outputs){
  let mass=0,volume=0;
  const goods=[];
  for(const [id,amount] of Object.entries(recipe.outputs)){
   if(Object.hasOwn(recipe.incidental??{},id))continue;
   const dimensions=registry.definitions.get(id).components.storage;
   mass+=amount*dimensions.massKg;
   volume+=amount*dimensions.volumeM3;
   goods.push({id,ticks:quantityTicks(id,amount)});
  }
  outputs={goods,mass,volume};
  mandatoryOutputs.set(recipe,outputs);
 }
 let lots=wanted;
 const {goods,mass,volume}=outputs;
 for(const {id,ticks} of goods)lots=Math.min(lots,Math.floor(depositCapacityTicks(inventory,id,wanted*ticks,usage)/ticks));
 return Math.max(0,Math.min(lots,
  Math.floor(((usage.capacity.massKg??Infinity)-usage.massKg+EPS)/mass),
  Math.floor(((usage.capacity.volumeM3??Infinity)-usage.volumeM3+EPS)/volume)));
}

export function worksiteStockAccess(state,world,site,{poolsOnly=false}={}){
 const recipes=extractionRecipes.get(site.definitionId);
 if(!recipes)return {};
 const selected=site.resourceTargets.filter(id=>recipes.has(id)&&(!poolsOnly||
  stockResolutionFor(id,state.stockResolutionM,state.stockModel)!==state.stockResolutionM));
 if(!selected.length)return {};
 const resources=world.geography?.resources?.(state);
 if(!resources)return Object.fromEntries(selected.map(id=>[id,null]));
 const {targets}=footprint(state,world,site,resources);
 return Object.fromEntries(selected.map(id=>[id,targets.get(id)?.length??0]));
}

function productionGeometry(state,world,site,town,resources){
 const access=footprint(state,world,site,resources);
 const previous=productionGeometries.get(site);
 if(previous?.access===access&&previous.townPosition===town.position)return previous.geometry;
 const {productiveKm2,targets}=access;
 const def=geographicDefinitions.get(site.definitionId);
 const distanceKm=distanceM(site.position,town.position,world.radius)/1000;
 // Long expeditions already pay for every kilometre in hauling time.
 const distance=1/(1+Math.min(distanceKm,def.maxProductionDistancePenaltyKm??Infinity)/productionBalance.distanceKm);
 const area=Math.min(1,Math.sqrt(productiveKm2/(def.limits.maxAreaM2/1e6*extractionAreaShare(site.definitionId))));
 const geometry={targets,modifiers:{productiveKm2,distanceKm,area,distance},efficiency:distance*area};
 productionGeometries.set(site,{access,townPosition:town.position,geometry});
 return geometry;
}

// Geometry does not change when stocks recover or deplete. Cache its two
// static reductions, and bind the stock method/recovery rate per target rather
// than looking them up for every tile on every day. Actual richness and harvest
// still use live, daily physical stocks; the reduction order is unchanged.
const richnessGeometry=new WeakMap();
function targetRichness(id,tiles,stocks,site){
 const resource=registry.definitions.get(id),productKey=renewableProducts.get(id);
 const normal=accessibleFraction(resource,1);
 let geometry=richnessGeometry.get(tiles);
 if(!geometry){
  let original=0,weight=0;
  for(const tile of tiles){original+=tile.amount*normal;weight+=tile.area;}
  geometry={original,weight};richnessGeometry.set(tiles,geometry);
 }
 const {original,weight}=geometry;
 const recipe=extractionByResource.get(id),method=recipe?.stock,fraction=resource.components.quantity.fraction;
 const naturalAt=stocks.fractionFor(id),productAt=productKey?stocks.fractionFor(productKey):null;
 let density=0;
 for(const tile of tiles){
  const natural=naturalAt(tile);
  const accessible=method==='deposit'?Math.max(0,natural-(1-fraction)):
   method==='product'?natural*fraction*(productAt?productAt(tile):1):recipe?natural:0;
  density+=tile.amount*accessible;
 }
 const richness=weight?Math.min(1,density/(weight*normal*resource.components.quantity.density*extractionAbundanceShare(site))):0;
 return {richness,reserveShare:original>0?Math.max(0,Math.min(1,density/original)):undefined};
}

function productionPlan(state,world,site,town,workers,budget,prior,ledger,stocks,resources,priorGeometry,factor=equipmentFactor(state,site,workers)){
 const recipes=extractionRecipes.get(site.definitionId);
 const targets=recipes?site.resourceTargets.map(id=>recipes.get(id)).filter(Boolean):[];
 const report={progress:{...prior},output:{},abundance:{},efficiency:0,hours:0,
  targets:Object.fromEntries(targets.map(recipe=>[recipe.resourceId,{
   baseRate:recipe.rate,unit:recipe.unit,lot:recipe.lot,stock:recipe.stock,abundance:0,expected:{},actual:{},
   hours:0,status:'depleted',limits:{fieldLots:0,reserveLots:0}
  }])),modifiers:{productiveKm2:0,distanceKm:0,area:0,distance:0}};
 const candidates=[];
 const finish=status=>{
  if(!candidates.length&&status!=='storage')for(const target of Object.values(report.targets))target.status=status;
  return {candidates,report:{...report,status}};
 };
 if(!recipes)return finish('locked');
 if(!supportedWorksite(site,town))return finish('unsupported');
 if(!targets.length)return finish('targets');
 const nation=state.nations.find(nation=>nation.id===site.ownerId);
 const def=geographicDefinitions.get(site.definitionId);
 if(def.operationKnowledge&&!nation?.knowledge.includes(def.operationKnowledge))return finish('locked');
 if(targets.some(recipe=>!nation?.knowledge.includes(recipe.knowledge)))return finish('knowledge');
 if(workers<def.staffing.required)return finish('staffing');
 if(!resources)return finish('unavailable');
 const geometry=priorGeometry??productionGeometry(state,world,site,town,resources);
 report.modifiers=geometry.modifiers;
 report.efficiency=geometry.efficiency;
 let status='depleted';
 const technology=productivity(nation,site.definitionId,town);
 // Planning never changes the field inventory; all targets share the
 // same exact measurement until extract() begins staging physical lots.
 let fieldUsage;
 for(const recipe of targets){
  const {resourceId:id,lot}=recipe;
  const target=report.targets[id],tiles=geometry.targets.get(id);
  if(!tiles)continue;
  if(tiles[0].pooled)target.poolCount=tiles.length;
  const {richness,reserveShare}=targetRichness(id,tiles,stocks,site.definitionId);
  if(reserveShare!==undefined)target.reserveShare=reserveShare;
  target.abundance=report.abundance[id]=richness;
  const rate=harvestRate(recipe,technology,factor,report.efficiency,richness);
  if(!(rate>EPS))continue;
  const progress=prior[id]??0;
  const wanted=Math.max(1,wholeLots(progress+budget*rate));
  const field=ledger.inventory(site);
  const capacity=fitLots(field,recipe,wanted,fieldUsage??=inventoryUsage(field));
  const harvest=harvestPlan(resources,tiles,id,Math.max(1,capacity)*lot,stocks);
  const reserveLots=Math.floor((harvest.amount+EPS)/lot);
  target.limits={fieldLots:capacity,reserveLots};
  if(!reserveLots)continue;
  if(!capacity){status=target.status='storage';continue;}
  const collection=Object.fromEntries(Object.entries(recipe.incidental??{}).map(([good,base])=>{
   const limit=collectionTarget(state,site,good,base);
   return [good,{limit,room:ledger.collectionCapacity(site,good,limit)}];
  }));
  candidates.push({recipe,target,rate,progress,harvest,reserveLots,collection,maxLots:Math.min(capacity,reserveLots)});
 }
 return finish(candidates.length?'accumulating':status);
}

function harvestRate(recipe,technology,equipment,efficiency,richness){
 const productive=productiveRate(recipe.rate,{technology,equipment,access:efficiency});
 return productive*richness/(hauling.hoursPerWorker*recipe.lot);
}

function expectedLots(candidate,hours){
 return wholeLots(candidate.progress+hours*candidate.rate,candidate.maxLots);
}

// Estimate the labour needed to take planned output home. Destination
// capacity is quoted from the same inventory draft used to post deliveries.
function extractionBudget(site,ledger,candidates,budget,tripHours){
 if(!tripHours||!candidates.length)return budget;
 const destination=candidates.map(candidate=>Object.entries(candidate.recipe.outputs).map(([id,amount])=>{
  const perLot=quantityTicks(id,amount);
  const wanted=perLot*expectedLots(candidate,budget/candidates.length);
  const ticks=ledger.deliveryCapacity(site,id,Math.min(wanted,candidate.collection[id]?.room??wanted));
  return {id,perLot,ticks};
 }));
 const cost=hours=>candidates.reduce((sum,candidate,index)=>{
  const lots=expectedLots(candidate,hours/candidates.length);
  for(const {id,perLot,ticks} of destination[index])
   sum+=tripCost(id,Math.min(ticks,lots*perLot),tripHours);
  return sum;
 },0);
 if(!cost(budget))return budget;
 let low=0,high=budget;
 for(let i=0;i<10;i++){
  const middle=(low+high)/2;
  if(middle+cost(middle)<=budget)low=middle;
  else high=middle;
 }
 // If a first lot can be produced today but needs a later delivery,
 // keep producing so an oversized item never stalls at the lot boundary.
 if(candidates.every(candidate=>!expectedLots(candidate,low/candidates.length)))return budget;
 return low;
}

function extract(site,ledger,stocks,plan,hours,observe){
 const {candidates,report}=plan;
 let remainingHours=hours;
 for(let i=0;i<candidates.length;i++){
  const candidate=candidates[i],{recipe,target,rate,progress,harvest}=candidate;
  const share=remainingHours/(candidates.length-i);
  const capacity=i===0?candidate.maxLots:fitLots(ledger.inventory(site),recipe,candidate.maxLots);
  const cap=Math.min(capacity,candidate.maxLots);
  const potential=progress+share*rate;
  if(observe)observe(candidate,ledger.inventory(site),cap,potential);
  for(const [id,amount] of Object.entries(recipe.outputs)){
   const room=candidate.collection[id]?.room;
   target.expected[id]=room===undefined?potential*amount:Math.min(potential*amount,quantityFromTicks(id,room));
  }
  if(!cap){target.status='storage';continue;}
  const {lots,progress:carry,hours:used}=planThroughput({capacity:candidate.reserveLots,rate,hours:share,progress,
   limits:{storage:capacity}});
  remainingHours-=used;
  report.hours+=used;
  target.hours=used;
  if(carry>EPS)report.progress[recipe.resourceId]=carry;
  else delete report.progress[recipe.resourceId];
  target.status=lots?'producing':'accumulating';
  if(!lots)continue;
  report.status='producing';
  let remaining=lots*recipe.lot;
  for(const {tile,capacity,fraction,take} of harvest.draws){
   const drawn=Math.min(remaining,take);
   stocks.take(tile,harvest.stockId,fraction-drawn/capacity);
   remaining-=drawn;
   if(remaining<=EPS)break;
  }
  function output(id,amount){
   report.output[id]=addQuantity(id,report.output[id]??0,amount);
   target.actual[id]=amount;
  }
  for(const [id,perLot] of Object.entries(recipe.outputs)){
   if(candidate.collection[id])continue;
   const amount=quantityFromTicks(id,quantityTicks(id,perLot)*lots);
   ledger.harvest(site,id,amount);
   output(id,amount);
  }
  for(const [id,{limit}] of Object.entries(candidate.collection)){
   const wanted=Math.min(quantityTicks(id,recipe.outputs[id])*lots,ledger.collectionCapacity(site,id,limit));
   const ticks=depositCapacityTicks(ledger.inventory(site),id,wanted);
   if(!ticks)continue;
   ledger.collect(site,id,ticks);
   output(id,quantityFromTicks(id,ticks));
  }
 }
 return report;
}

// A trip carries an integer number of inventory ticks. An oversized tick
// uses a larger crew, expressed as additional worker-hours on the same trip.
function loadSize(id){
 if(loads.has(id))return loads.get(id);
 const {massKg,volumeM3}=registry.definitions.get(id).components.storage;
 const share=Math.max(massKg/hauling.kgPerTrip,volumeM3/hauling.m3PerTrip)/scale(id);
 const load={ticks:Math.max(1,Math.floor(1/share+EPS)),crew:Math.max(1,Math.ceil(share-EPS))};
 loads.set(id,load);
 return load;
}

const foodIn=(good,quantity)=>quantity*(registry.definitions.get(good)?.components.food?.hunger??0);
const rationsIn=goods=>Object.entries(goods).reduce((total,[good,quantity])=>total+foodIn(good,quantity),0);
const foodRecipes=new Set([...extractionRecipes.values()].flatMap(recipes=>[...recipes.values()])
 .filter(recipe=>rationsIn(recipe.outputs)>0).map(recipe=>recipe.id));

// Long-run rate, not today's discrete catch. All co-produced goods, including
// retained seed and hides, use hauling time. The same recipe, richness, route and load
// parameters drive the actual daily simulation.
function rationRate(candidates,workers,tripHours){
 if(!tripHours||!candidates.length||!workers)return 0;
 let weightedRations=0,haulPerFieldHour=0;
 for(const {recipe,rate,collection} of candidates){
  weightedRations+=rate*rationsIn(recipe.outputs);
  for(const [id,quantity] of Object.entries(recipe.outputs)){
   const load=loadSize(id);
   const ticks=Math.min(quantityTicks(id,quantity),collection?.[id]?.room??Infinity);
   haulPerFieldHour+=rate*ticks*load.crew*tripHours/load.ticks;
  }
 }
 return workers*hauling.hoursPerWorker*weightedRations/(candidates.length+haulPerFieldHour);
}

function observedFood(activity,day){
 const samples=(activity?.foodSupply?.samples??[]).filter(point=>point.day>day-foodLabour.deliveryHistoryDays);
 const lastDelivery=activity?.foodSupply?.lastDelivery??samples.findLast(point=>point.rations>0)??null;
 return {readings:samples.length,lastDelivery,actual:samples.length?samples.reduce((total,point)=>total+point.rations,0)/samples.length:null};
}
function foodRecipesAt(site){
 const recipes=extractionRecipes.get(site.definitionId);
 return recipes?(site.resourceTargets??[]).map(id=>recipes.get(id)).filter(Boolean):[];
}

// Replay only this site's stock, field inventory and crew; no world ticks,
// transactions, construction, demographic churn or simulation-state writes.
// Fixed crew and room at town are explicit assumptions, not guaranteed supply.
// Explicit survey only. The caller owns the iterator so cancelled surveys
// can drop it without evicting any live inspector forecasts.
export function* surveyDelivery(state,world,site,town,crew,good){
 const route=worksiteDeliveryPlan(state,world,site,town);
 const resources=world.geography?.resources?.(state);
 if(!resources||!route.hours)return null;
 const geometry=productionGeometry(state,world,site,town,resources);
 const measure=good?output=>output[good]??0:rationsIn;
 const replay=settled=>forecastReplay(state,world,site,town,crew,route,geometry,resources,{settled,measure});
 const timing=yield* replay(false);
 if(!timing.firstDeliveryDays)return null;
 const baseline=yield* replay(true);
 return {hours:route.hours,first:timing.firstDeliveryDays,rate:baseline.settled};
}

function* forecastReplay(state,world,site,town,crew,route,geometry,resources,{settled=false,measure=rationsIn}={}){
 // Start timing from the available next-shift snapshot. Subsequent days
 // remain a conditional replay with the selected crew alone.
 const firstShift=!settled&&crew===state.assignments[site.id]?.workers?
  sharedShiftProjection(state,world,site,geometry,resources):null;
 const stockBase=firstShift?.state??state;
 const year=daysPerMonth*monthsPerYear;
 const horizon=settled?2*year:foodLabour.firstDeliveryHorizon;
 const start=settled?0:state.day;
 const goods=state.inventories[inventoryId(site.id)];
 let inventory=settled||!goods?makeInventory(site,'field'):goods;
 const liveLedger=settled?null:worksiteLedger(stockBase,world.radius);
 const capacity=new Map(),collection=new Map();
 const baseCapacity=id=>{
  if(!capacity.has(id))capacity.set(id,liveLedger.deliveryCapacity(site,id,Number.MAX_SAFE_INTEGER));
  return capacity.get(id);
 };
 const ledger={
  inventory:()=>inventory,
  harvest:(_site,id,amount)=>{inventory=changeInventory(inventory,'deposit',id,amount);},
  collectionCapacity(_site,id,limit){
   // The steady-state baseline assumes crews already filled their seasonal reserve.
   if(!collection.has(id))collection.set(id,settled?0:liveLedger.collectionCapacity(site,id,limit));
   return collection.get(id);
  },
  collect(_site,id,ticks){
   this.harvest(site,id,quantityFromTicks(id,ticks));
   collection.set(id,collection.get(id)-ticks);
  },
  deliveryCapacity:(_site,id,ticks)=>settled?ticks:Math.min(baseCapacity(id),ticks),
  deliver:(_site,id,ticks)=>{
   const amount=quantityFromTicks(id,ticks);
   inventory=changeInventory(inventory,'withdraw',id,amount);
   return amount;
  }
 };
 let day=start;
 const edits=new Map();
 const key=(tile,id)=>tile.key+'/'+id;
 const stocks={
  fraction(tile,id){
   const edit=edits.get(key(tile,id));
   if(edit)return recoveredFraction(id,edit.fraction,edit.day,day,undefined,tile.pooled);
   return settled?1:stockFraction(stockBase.stocks,stockBase.stockRecovery,day,tile.key,id,tile.legacy,tile.pooled);
  },
  fractionFor(id){return tile=>this.fraction(tile,id);},
  take(tile,id,fraction){edits.set(key(tile,id),{fraction:Math.max(0,fraction),day});}
 };
 const activity=settled?null:state.worksiteActivity[site.id];
 let progress=activity?.progress??{},trip=activity?.trip,firstCatchDays=null,firstDeliveryDays=null,catchProgress=null;
 let deliveries=0;
 const dailyHours=crew*hauling.hoursPerWorker;
 for(let elapsed=1;elapsed<=horizon;elapsed++){
  day=start+elapsed;
  const hours=elapsed===1&&firstShift?budgetFor(stockBase,labourForDay(stockBase),site,town,crew):dailyHours;
  const before=haul(site,town,ledger,hours,route,trip);
  const available=hours-before.hours;
  const plan=productionPlan(state,world,site,town,crew,available,progress,ledger,stocks,resources,geometry);
  const allocated=extractionBudget(site,ledger,plan.candidates,available,route.hours);
  const work=extract(site,ledger,stocks,plan,allocated);
  if(firstCatchDays===null&&rationsIn(work.output)>0){
   firstCatchDays=elapsed;
   const target=plan.candidates.find(candidate=>Object.values(candidate.target.actual).some(n=>n>0)&&
    rationsIn(candidate.target.actual)>0);
   catchProgress=target?(activity?.progress?.[target.recipe.resourceId]??0):null;
  }
  progress=work.progress;
  const after=haul(site,town,ledger,Math.max(0,available-work.hours),route,before.trip);
  trip=after.trip;
  const delivered=measure(before.output)+measure(after.output);
  if(delivered>EPS){
   firstDeliveryDays??=elapsed;
   if(!settled)break;
  }
  if(settled&&elapsed>year)deliveries+=delivered;
  yield;
 }
 return {settled:deliveries/year,firstCatchDays,firstDeliveryDays,catchProgress,firstShiftCoverage:firstShift?.coverage??'isolated'};
}

// Keep an unusually wide or multi-target survey off the input/render path.
// Browser callers opt in to short slices; benchmarks use the same replay
// synchronously. A superseded draft/state does not replace current numbers.
const projectionQueue=[], projectionSubscriptions=new WeakMap();
let projectionTimer=null;
function discardProjection(job,reason){
 if(job.cancelled)return;
 const index=projectionQueue.indexOf(job);
 if(index!==-1)projectionQueue.splice(index,1);
 job.cancelled=true;job.listeners.clear();job.iterator=null;job.current=null;
 const notify=job.onDiscard;
 job.onDiscard=null;
 if(!projectionQueue.length&&projectionTimer!==null){
  clearTimeout(projectionTimer);projectionTimer=null;
 }
 if(reason)notify?.(reason);
}
function enqueueProjection(job){
 if(projectionQueue.length>=16)discardProjection(projectionQueue[0],'busy');
 // Timing previews first, explicit surveys next, long-run background forecasts last.
 // Preserve newest-first ordering within each priority.
 const firstHigher=projectionQueue.findIndex(candidate=>candidate.priority>job.priority);
 projectionQueue.splice(firstHigher===-1?projectionQueue.length:firstHigher,0,job);
 projectionTimer??=setTimeout(runProjectionQueue,0);
}
function runProjectionQueue(){
 projectionTimer=null;
 const deadline=performance.now()+6;
 while(projectionQueue.length&&performance.now()<deadline){
  const job=projectionQueue.at(-1);
  if(!job.listeners.size||!job.current()){
   discardProjection(job,'stale');continue;
  }
  let next;
  try{next=job.iterator.next();}
  catch(error){
   if(!job.onDiscard)throw error;
   discardProjection(job,'error');continue;
  }
  if(!next.done)continue;
  projectionQueue.pop();
  job.value=next.value;job.iterator=null;job.current=null;job.onDiscard=null;
  for(const notify of job.listeners)notify();
  job.listeners.clear();
 }
 if(projectionQueue.length&&projectionTimer===null)projectionTimer=setTimeout(runProjectionQueue,12);
}
// Explicit surveys use the same capped queue/deadline as inspector forecasts.
// The panel owns cancellation; no result survives a changed campaign snapshot.
export function queueSurveyProjection(iterator,{current,onComplete,onDiscard}){
 const job={iterator,current,listeners:new Set(),priority:1,onDiscard};
 job.listeners.add(()=>onComplete(job.value));
 enqueueProjection(job);
 return ()=>discardProjection(job);
}
function projectedReplay(values,key,create,{onUpdate,current=()=>true,slot='settled'}={}){
 let job=values.get(key);
 const priority=slot==='timing'?2:0;
 let subscriptions;
 if(onUpdate){
  subscriptions=projectionSubscriptions.get(onUpdate);
  if(!subscriptions){subscriptions=new Map();projectionSubscriptions.set(onUpdate,subscriptions);}
  const previous=subscriptions.get(slot);
  if(previous!==job){previous?.listeners.delete(onUpdate);subscriptions.delete(slot);}
 }
 if(job?.value)return job.value;
 if(!onUpdate){
  const iterator=create();
  let step;
  do{step=iterator.next();}while(!step.done);
  if(job)discardProjection(job);
  values.set(key,{value:step.value});
  return step.value;
 }
 if(!job||job.cancelled){
  job={iterator:create(),current:()=>!job.cancelled&&current(),listeners:new Set(),priority};
  values.set(key,job);
  enqueueProjection(job);
 }
 job.listeners.add(onUpdate);
 subscriptions.set(slot,job);
 return null;
}

function settledFoodForecast(state,world,site,town,crew,route,resources,geometry,{compareStaffing,onUpdate,technologyFactor}){
 const footprintKey=footprint(state,world,site,resources);
 // Fixed baseline ecology makes this independent of the current day/save
 // stock. Crew changes reuse results; geometry, route or productivity changes invalidate.
 let cache=settledForecasts.get(footprintKey);
 const key=[town.id,route.hours,geometry.efficiency,technologyFactor].join('/');
 if(cache?.key!==key){cache={key,values:new Map()};settledForecasts.set(footprintKey,cache);}
 const at=(workers,slot)=>projectedReplay(cache.values,workers,
  ()=>forecastReplay(state,world,site,town,workers,route,geometry,resources,{settled:true}),{onUpdate,current:()=>settledForecasts.get(footprintKey)===cache,slot})?.settled??null;
 const settled=at(crew),more=Math.min(crew+2,geographicDefinitions.get(site.definitionId).staffing.maximum);
 const extra=compareStaffing&&settled>0&&more>crew?at(more,'comparison'):null;
 const diminishingReturns=extra!==null&&extra>=settled*.9&&extra<=settled*1.08?{workers:more,settled:extra}:null;
 return {settled,settledPending:settled===null,diminishingReturns};
}

export function worksiteFoodForecast(state,world,site,workers=state.assignments[site.id]?.workers??0,{compareStaffing=true,onUpdate,localOutlook}={}){
 const recipes=foodRecipesAt(site);
 if(!recipes.some(recipe=>foodRecipes.has(recipe.id))||!site.region)return null;
 const town=state.settlements.find(town=>town.id===site.settlementId);
 const def=geographicDefinitions.get(site.definitionId);
 const crew=Math.max(0,Math.min(def.staffing.maximum,Math.floor(workers)||0));
 const activity=state.worksiteActivity[site.id],supply=activity?.foodSupply;
 const falling=supply?.workers===crew&&supply.samples.length>=foodLabour.comparisonMinimumDays&&
  supply.peak>0&&supply.expected<=supply.peak*(1-foodLabour.declineFraction);
 const base={expected:null,settled:null,firstCatchDays:null,firstDeliveryDays:null,catchProgress:null,
  demand:town?cohortTotal(town.cohorts):0,workers:crew,falling,
  pantryDays:town?(localOutlook??foodOutlook(state,town,world.radius)).days:null,
  sharedReserves:recipes.some(({resourceId})=>stockResolutionFor(resourceId,state.stockResolutionM,state.stockModel)!==state.stockResolutionM),
  ...observedFood(activity,state.day)};
 const route=worksiteDeliveryPlan(state,world,site,town);
 if(!route.hours)return {...base,expected:0,settled:0,reason:'no-route'};
 if(crew<def.staffing.required)return {...base,expected:0,settled:0,reason:'no-crew'};
 const resources=world.geography?.resources?.(state);
 const nation=state.nations.find(nation=>nation.id===site.ownerId);
 if(!resources||recipes.some(recipe=>!nation?.knowledge.includes(recipe.knowledge)))return {...base,reason:'unavailable'};
 const technologyFactor=productivity(nation,site.definitionId,town);
 let cache=foodForecasts.get(site);
 if(cache?.state!==state||cache.world!==world||cache.radius!==world.radius){
  const geometry=productionGeometry(state,world,site,town,resources),stocks=stockDraft(state);
  const ledger=worksiteLedger(state,world.radius);
  const candidates=recipes.flatMap(recipe=>{
   const tiles=geometry.targets.get(recipe.resourceId);
   if(!tiles)return [];
   const {richness}=targetRichness(recipe.resourceId,tiles,stocks,site.definitionId);
   const rate=harvestRate(recipe,technologyFactor,1,geometry.efficiency,richness);
   if(rate<=EPS||harvestPlan(resources,tiles,recipe.resourceId,recipe.lot,stocks).amount+EPS<recipe.lot)return [];
   const collection=Object.fromEntries(Object.entries(recipe.incidental??{}).map(([good,base])=>{
    const limit=collectionTarget(state,site,good,base);
    return [good,{room:ledger.collectionCapacity(site,good,limit)}];
   }));
   return [{recipe,rate,collection}];
  });
  cache={state,world,radius:world.radius,candidates,geometry,crew:new Map()};
  foodForecasts.set(site,cache);
 }
 const timing=projectedReplay(cache.crew,crew,
  ()=>forecastReplay(state,world,site,town,crew,route,cache.geometry,resources),{
   onUpdate,current:()=>foodForecasts.get(site)===cache,slot:'timing'});
 const {firstCatchDays=null,firstDeliveryDays=null,catchProgress=null,firstShiftCoverage=null}=timing??{};
 const expected=activity?.day===state.day&&supply?.workers===crew?supply.expected: rationRate(cache.candidates,crew,route.hours);
 const {pantryDays}=base;
 return {...base,expected,...settledFoodForecast(state,world,site,town,crew,route,resources,cache.geometry,{compareStaffing,onUpdate,technologyFactor}),
  firstCatchDays,firstDeliveryDays,catchProgress,firstShiftCoverage,timingPending:!timing,
  firstDeliveryHorizon:foodLabour.firstDeliveryHorizon,
  shortfallBeforeDelivery:firstDeliveryDays!==null&&pantryDays!==null&&firstDeliveryDays-1>pantryDays+EPS,
  ...(!expected?{reason:'no-stock'}:{})};
}

function foodSupplyDay(previous,day,workers,expected,delivered){
 const prior=previous?.foodSupply;
 const peak=prior?.workers===workers?Math.max(prior.peak,expected):expected;
 const samples=(prior?.samples??[]).filter(point=>point.day<day&&point.day>day-foodLabour.deliveryHistoryDays);
 const rations=rationsIn(delivered);
 const sameDay=prior?.samples?.at(-1);
 const total=rations+(sameDay?.day===day?sameDay.rations:0);
 samples.push({day,rations:total});
 const lastDelivery=total>0?{day,rations:total}:prior?.lastDelivery??prior?.samples?.findLast(point=>point.rations>0);
 return {peak,expected,workers,samples,...(lastDelivery?{lastDelivery}:{})};
}

export function worksiteFoodDecline(state,town){
 const sites=economicIndex(state).bySettlement.get(town.id)??[];
 let expected=0;
 const declining=[];
 for(const site of sites){
  const supply=state.worksiteActivity[site.id]?.foodSupply;
  if(!supply||!state.assignments[site.id]?.workers)continue;
  expected+=supply.expected;
  if(supply.samples.length>=foodLabour.comparisonMinimumDays&&supply.peak>0&&
     supply.expected<=supply.peak*(1-foodLabour.declineFraction))declining.push({site,expected:supply.expected,peak:supply.peak});
 }
 return {expected,declining};
}

function tripCost(id,ticks,tripHours){
 if(!ticks)return 0;
 const load=loadSize(id);
 return Math.ceil(ticks/load.ticks)*load.crew*tripHours;
}

function haul(site,town,ledger,budget,deliveryPlan,previous,request){
 const tripHours=deliveryPlan.hours;
 const output={};
 let hours=0,trip=previous,status='blocked';
 const inventory=ledger.inventory(site);
 if(!tripHours)return {status:deliveryPlan.kind==='no-land-trail'?'no-land-trail':'disconnected',hours,output};
 if(!Object.keys(inventory.goods).length)return {status:'empty',hours,output};
 const route=JSON.stringify([town.id,site.position,town.position]);
 if(trip){
  const available=quantityTicks(trip.good,availableQuantity(inventory,trip.good));
  const ticks=trip.ticks??Math.min(available,loadSize(trip.good).ticks);
  trip=trip.duration===tripHours&&(!trip.route||trip.route===route)&&ticks&&available>=ticks?
   {...trip,ticks,route}:undefined;
 }
 const goods=request?[request.id]:Object.keys(inventory.goods).sort();
 if(trip&&goods.includes(trip.good))goods.unshift(...goods.splice(goods.indexOf(trip.good),1));
 for(const id of goods){
  const amount=quantityTicks(id,availableQuantity(inventory,id));
  let wanted=Math.min(amount,request?.ticks??amount);
  const load=loadSize(id),duration=load.crew*tripHours;
  if(trip?.good===id){
   if(wanted<trip.ticks||ledger.deliveryCapacity(site,id,trip.ticks)<trip.ticks)continue;
   const needed=duration-trip.hours;
   const spent=Math.min(needed,Math.max(0,budget-hours));
   hours+=spent;
   if(spent+EPS<needed){
    trip={...trip,hours:trip.hours+spent};
    if(spent>0)status='in-transit';
    continue;
   }
   output[id]=ledger.deliver(site,id,trip.ticks);
   wanted-=trip.ticks;
   trip=undefined;
  }
  const fitting=ledger.deliveryCapacity(site,id,wanted);
  if(!fitting)continue;
  const remaining=Math.max(0,budget-hours);
  const ticks=Math.min(fitting,Math.floor((remaining+EPS)/duration)*load.ticks);
  if(ticks){
   hours+=Math.ceil(ticks/load.ticks)*duration;
   output[id]=addQuantity(id,output[id]??0,ledger.deliver(site,id,ticks));
  }
  const unused=Math.max(0,budget-hours);
  if(fitting>ticks&&unused>EPS&&!trip){
   trip={good:id,ticks:Math.min(fitting-ticks,load.ticks),hours:unused,duration:tripHours,route};
   hours+=unused;
  }
  status=hours>EPS?'in-transit':'staffing';
 }
 if(Object.keys(output).length)status='delivered';
 return {status,hours,output,trip};
}

export const productionStatus={
 fallow:'Fallow · sow a crop to begin',planting:'Planting',growing:'Growing',harvest:'Harvesting',
 idle:'Idle · no workers assigned',ready:'Ready for the next day',producing:'Producing',accumulating:'Harvest not ready · progress carries forward',staffing:'Insufficient workforce',
 storage:'Field storage is full or cannot fit the harvest',depleted:'No accessible harvestable reserves',
 unsupported:'No usable supporting settlement',targets:'Select a resource with an implemented harvest',
 knowledge:'Missing required knowledge',locked:'Production is technology-locked',unavailable:'No generated resource data'
};
export const deliveryStatus={delivered:'Delivered',empty:'No goods awaiting delivery',disconnected:'No eligible route within delivery range',
 'no-land-trail':'No usable land trail to the supporting settlement',
 blocked:'Destination has insufficient compatible storage or goods are reserved',staffing:'No hauling hours available',
 capacity:'The available hauling hours cannot carry one unit', 'in-transit':'Labour committed toward the next delivery'};

export function worksiteReserveSignals(state,site){
 const targets=state.worksiteActivity[site.id]?.calculation?.targets??{};
 return Object.entries(targets).flatMap(([id,target])=>{
  const share=target.reserveShare;
  if(share===undefined||share>foodSecurity.lowReserveShare)return [];
  return [{id,share,depleted:target.status==='depleted'}];
 });
}

export function worksiteLoadHours(good,tripHours){
 return loadSize(good).crew*tripHours;
}

// Physical load already committed by the simulation; gives no arrival date
// when paused or blocked. This is also used by the farm inspector.
export function worksiteTransitProgress(state,site,workers=state.assignments[site.id]?.workers??0){
 const activity=state.worksiteActivity[site.id],trip=activity?.trip;
 if(!trip)return null;
 const duration=worksiteLoadHours(trip.good,trip.duration);
 const blocked=!workers||!['in-transit','delivered'].includes(activity.delivery);
 const inventory=state.inventories[inventoryId(site.id)];
 const available=inventory?quantityTicks(trip.good,availableQuantity(inventory,trip.good)):0;
 const ticks=trip.ticks??Math.min(available,loadSize(trip.good).ticks);
 if(!ticks||available<ticks)return null;
 const quantity=quantityFromTicks(trip.good,ticks);
 const days=blocked?null:Math.max(1,Math.ceil((duration-trip.hours)/(workers*hauling.hoursPerWorker)));
 const ages=splitAges(inventory.ages?.[trip.good],trip.good,quantity).taken;
 return {good:trip.good,quantity,progress:trip.hours/duration,blocked,reason:!workers?'staffing':blocked?activity.delivery:null,
  days,ages,arrivalQuantity:days===null?0:arrivingQuantity(trip.good,quantity,ages,state.day+days)};
}

export function worksiteFoodTrip(state,site){
 const load=worksiteTransitProgress(state,site);
 const hunger=registry.definitions.get(load?.good)?.components.food?.hunger;
 if(!hunger||!load.arrivalQuantity)return null;
 return {rations:load.arrivalQuantity*hunger,days:load.days,good:load.good,amount:load.quantity,ages:load.ages};
}

export function worksiteProductionReport(state,id){
 const lastWorkDay=state.worksiteActivity[id];
 if(!state.assignments[id]?.workers)return {production:'idle',availableHours:0,extractionHours:0,haulingHours:0,
  unusedHours:0,output:{},targets:{},lastWorkDay:lastWorkDay?.day??null};
 return lastWorkDay?.calculation??null;
}

function mergeDelivered(into,result){
 for(const [id,amount] of Object.entries(result))
  into[id]=addQuantity(id,into[id]??0,amount);
 return into;
}

// Keep only the most recent day goods physically reached the supporting town.
function rememberDelivery(previous,day,settlementId,goods){
 const recorded=previous?.lastDelivery;
 const last=recorded&&recorded.settlementId===settlementId?recorded:undefined;
 if(!Object.keys(goods).length)return last;
 return {day,settlementId,goods:last?.day===day?mergeDelivered({...last.goods},goods):goods};
}

export function labourForDay(state){
 if(state.worksiteLabour.day!==state.day)return {day:state.day,hours:{},crews:{},idle:{}};
 return {...state.worksiteLabour,hours:{...state.worksiteLabour.hours},
  crews:{...state.worksiteLabour.crews},idle:{...state.worksiteLabour.idle}};
}

export function budgetFor(state,labour,site,town,workers){
 if(!town)return 0;
 return Math.max(0,Math.min(
  workforceSummary(state,town).eligible*hauling.hoursPerWorker-(labour.hours[town.id]??0),
  workers*hauling.hoursPerWorker-(labour.crews[site.id]??0)));
}

export function spend(labour,site,town,hours){
 if(hours<=EPS)return;
 labour.hours[town.id]=(labour.hours[town.id]??0)+hours;
 labour.crews[site.id]=(labour.crews[site.id]??0)+hours;
}

// Crews are population counts. Transfer the same share of the crew's
// spent hours as its headcount, including moves through the unassigned pool.
export function reconcileLabour(previous,state,input){
 const routesChanged=previous.transportRoutes!==state.transportRoutes&&
  ['assign-workers','reassign-workers','configure-route','remove-route'].includes(input.type);
 if(previous.assignments===state.assignments&&!routesChanged||previous.worksiteLabour.day!==state.day||!Object.keys(previous.worksiteLabour.hours).length)return state;
 const labour=labourForDay(previous);
 const move=(source,target,workers,headcount)=>{
  if(!source[0][source[1]]||!workers)return;
  const used=source[0][source[1]]*workers/Math.max(workers,headcount);
  source[0][source[1]]-=used;
  if(source[0][source[1]]<=EPS)delete source[0][source[1]];
  target[0][target[1]]=(target[0][target[1]]??0)+used;
 };
 if(input.type==='reassign-workers'){
  move([labour.crews,input.fromHolderId],[labour.crews,input.holderId],input.workers,
   previous.assignments[input.fromHolderId]?.workers??routeCrews(previous).byId.get(input.fromHolderId).workers);
 }else{
  const {holders}=economicIndex(state);
  const ids=new Set([...Object.keys(previous.assignments),...Object.keys(state.assignments)]);
  if(routesChanged)for(const snapshot of [previous,state])
   for(const id of routeCrews(snapshot).byId.keys())ids.add(id);
  const crew=(snapshot,id)=>{
   const route=routesChanged&&routeCrews(snapshot).byId.get(id);
   return route?{settlementId:route.originId,workers:route.workers}:snapshot.assignments[id];
  };
  for(const id of ids){
   const before=crew(previous,id),after=crew(state,id);
   const oldTown=before?.settlementId,newTown=after?.settlementId;
   const removed=(before?.workers??0)-(oldTown===newTown?after?.workers??0:0);
   if(removed>0)move([labour.crews,id],[labour.idle,oldTown],removed,before.workers);
   const added=(after?.workers??0)-(oldTown===newTown?before?.workers??0:0);
   const town=holders.get(newTown);
   if(added>0&&town){
    const idle=workforceSummary(state,town).unassigned+added;
    move([labour.idle,newTown],[labour.crews,id],added,idle);
   }
  }
 }
 return {...state,worksiteLabour:labour};
}

export function extractDay(state,world,recordActivity){
 return runExtraction(state,world,recordActivity);
}

function runExtraction(state,world,recordActivity,ordered){
 const index=economicIndex(state),sites=ordered??activeWorksites(state,index);
 if(!sites.length)return state;
 const resources=world.geography?.resources?.(state);
 const ledger=worksiteLedger(state,world.radius),stocks=stockDraft(state),worksiteActivity={...state.worksiteActivity};
 const labour=labourForDay(state);
 let farmCycles=state.farmCycles;
 // Rotate priority deterministically among crews sharing a tile or storage.
 const start=ordered?0:state.day%sites.length;
 for(let i=0;i<sites.length;i++){
  const site=sites[(start+i)%sites.length],town=index.holders.get(site.settlementId);
  if(!ledger.inventory(site))continue;
  const workers=state.assignments[site.id].workers,budget=budgetFor(state,labour,site,town,workers);
  const deliveryPlan=worksiteDeliveryPlan(state,world,site,town),tripHours=deliveryPlan.hours,previous=state.worksiteActivity[site.id];
  const earlier=haul(site,town,ledger,budget,deliveryPlan,previous?.trip);
  const available=budget-earlier.hours;
  let work,expectedRations;
  if(site.definitionId==='farm'){
   const prior=farmCycles[site.id];
   const {cycle,...result}=farmWork(state,site,town,workers,available,ledger,prior);
   work=result;
   if(cycle!==prior){
    if(farmCycles===state.farmCycles)farmCycles={...farmCycles};
    if(cycle)farmCycles[site.id]=cycle;
    else delete farmCycles[site.id];
   }
  }else{
   const plan=productionPlan(state,world,site,town,workers,available,previous?.progress??{},ledger,stocks,resources);
   if(foodRecipesAt(site).some(recipe=>foodRecipes.has(recipe.id))){
    // Measure ability to feed the town even on days a discrete kill hasn't
    // landed. Use physical first-lot availability already checked in planning.
    expectedRations=rationRate(plan.candidates,workers,tripHours);
   }
   const allocated=extractionBudget(site,ledger,plan.candidates,available,tripHours);
   work=extract(site,ledger,stocks,plan,allocated);
  }
  const {hours:extractionHours,targets,modifiers,...report}=work;
  if(recordActivity&&extractionHours>0&&report.status!=='storage'){
   recordActivity(site.ownerId,'hours:'+site.definitionId,extractionHours);
   for(const [id,amount] of Object.entries(report.output))recordActivity(site.ownerId,'output:'+id,amount);
   if(Object.keys(report.output).length)recordActivity(site.ownerId,'completed:'+site.definitionId,1);
  }
  const later=haul(site,town,ledger,Math.max(0,available-extractionHours),deliveryPlan,earlier.trip);
  const delivered=mergeDelivered(earlier.output,later.output);
  const haulingHours=earlier.hours+later.hours,hoursUsed=extractionHours+haulingHours;
  const delivery=Object.keys(delivered).length?'delivered':later.trip&&(earlier.hours||later.hours)?'in-transit':later.status;
  const calculation={availableHours:budget,extractionHours,haulingHours,unusedHours:Math.max(0,budget-hoursUsed),
   tripHours,modifiers,targets,production:report.status,delivery};
  const lastDelivery=rememberDelivery(previous,state.day,town?.id,delivered);
  worksiteActivity[site.id]={day:state.day,...report,delivered,delivery,hoursUsed,calculation,
   ...(lastDelivery?{lastDelivery}:{}),
   ...(expectedRations!==undefined?{foodSupply:foodSupplyDay(previous,state.day,workers,expectedRations,delivered)}:{}),
   ...(later.trip?{trip:later.trip}:{})};
  spend(labour,site,town,hoursUsed);
 }
 return ledger.finish({...state,...stocks.finish(),farmCycles,worksiteActivity,worksiteLabour:labour});
}

export function manualWorksiteDelivery(state,input,world){
 const {holders}=economicIndex(state);
 const legacy=input.type==='deliver-worksite-goods';
 const owner=(legacy?input.ownerId:undefined)??state.playerId;
 const inventory=legacy?state.inventories[input.inventoryId]:null;
 const id=legacy?inventory?.holderId:input.id,site=holders.get(id),town=holders.get(site?.settlementId);
 if(!state.nations.some(nation=>nation.id===owner))throw Error('Choose an existing owner.');
 if(!site||site.ownerId!==owner||legacy&&(inventory.profile!=='field'||town?.id!==input.settlementId))
  throw Error('Deliveries require an established worksite and its supporting settlement within delivery range.');
 const deliveryPlan=worksiteDeliveryPlan(state,world,site,town),tripHours=deliveryPlan.hours;
 if(!tripHours)throw Error(deliveryStatus[deliveryPlan.kind==='no-land-trail'?'no-land-trail':'disconnected']);
 const ledger=worksiteLedger(state,world.radius),previous=state.worksiteActivity[id];
 const sameDay=previous?.day===state.day,hoursUsed=sameDay?previous.hoursUsed:0;
 const labour=labourForDay(state),workers=state.assignments[id]?.workers??0;
 const budget=budgetFor(state,labour,site,town,workers);
 let request;
 if(legacy){
  const {resourceId:good,amount,allowPartial}=input;
  if(allowPartial!==undefined&&typeof allowPartial!=='boolean')throw Error('Invalid partial delivery setting.');
  const ticks=quantityTicks(good,amount);
  if(ticks<=0)throw Error('Enter a positive quantity.');
  if(!allowPartial){
   if(availableQuantity(inventory,good)<amount)throw Error('Insufficient available goods in the worksite.');
   if(ledger.deliveryCapacity(site,good,ticks)<ticks)throw Error('The settlement has insufficient compatible storage capacity.');
  }
  request={id:good,ticks};
 }
 if(budget<=EPS)throw Error(deliveryStatus.staffing);
 const result=haul(site,town,ledger,budget,deliveryPlan,previous?.trip,request);
 if(!result.hours)throw Error(deliveryStatus[result.status]);
 if(request&&!input.allowPartial&&(result.output[request.id]??0)!==input.amount)
  throw Error('Insufficient hauling hours for the requested delivery.');
 const delivered=mergeDelivered(sameDay?{...previous.delivered}:{},result.output);
 const lastDelivery=rememberDelivery(previous,state.day,town.id,result.output);
 spend(labour,site,town,result.hours);
 const prior=sameDay?previous.calculation:null;
 const foodSupply=previous?.foodSupply;
 const observed=foodSupply?foodSupplyDay(previous,state.day,foodSupply.workers,foodSupply.expected,result.output):undefined;
 const calculation={...prior,availableHours:hoursUsed+budget,extractionHours:prior?.extractionHours??0,
  haulingHours:(prior?.haulingHours??0)+result.hours,unusedHours:Math.max(0,budget-result.hours),
  production:sameDay?previous.status:'ready',delivery:result.status,tripHours,targets:prior?.targets??{},modifiers:prior?.modifiers??null};
 return ledger.finish({...state,worksiteLabour:labour,
  worksiteActivity:{...state.worksiteActivity,[id]:{
   status:calculation.production,efficiency:sameDay?previous.efficiency:0,progress:previous?.progress??{},
   output:sameDay?previous.output:{},abundance:sameDay?previous.abundance:{},day:state.day,
   delivered,delivery:result.status,hoursUsed:hoursUsed+result.hours,calculation,
   ...(lastDelivery?{lastDelivery}:{}),...(observed?{foodSupply:observed}:{}),...(result.trip?{trip:result.trip}:{})
  }}});
}

export function reconcileWorksiteActivity(previous,state,id){
 const activity=state.worksiteActivity;
 if(!activity[id]&&previous.facilities===state.facilities)return state;
 const before=economicIndex(previous).holders,after=economicIndex(state).holders;
 let changed=activity;
 const save=(key,value)=>{
  if(changed===activity)changed={...activity};
  if(value)changed[key]=value;
  else delete changed[key];
 };
 const reset=(key,site,former)=>{
  const prior=activity[key];
  if(!prior)return;
  if(!site){save(key);return;}
  const {trip,calculation,foodSupply,lastDelivery,...rest}=prior;
  const moved=site.settlementId!==former.settlementId;
  save(key,{...rest,progress:{},abundance:{},
   ...(moved?{delivered:{},delivery:'empty'}:lastDelivery?{lastDelivery}:{})});
 };
 const former=before.get(id),site=after.get(id);
 if(activity[id]&&(!site||JSON.stringify([site.position,site.region,site.resourceTargets,site.settlementId])!==
  JSON.stringify([former.position,former.region,former.resourceTargets,former.settlementId])))reset(id,site,former);
 // Creating or moving a town can also change automatic support at a different
 // worksite. Only inspect these associations when the facilities changed.
 if(previous.facilities!==state.facilities)for(const candidate of state.facilities){
  if(!candidate.region||candidate.id===id||!activity[candidate.id])continue;
  const old=before.get(candidate.id);
  if(old&&old.settlementId!==candidate.settlementId){
   const {lastDelivery,...rest}=activity[candidate.id];
   save(candidate.id,{...rest,delivered:{},delivery:'empty'});
  }
 }
 return changed===activity?state:{...state,worksiteActivity:changed};
}

function validCalculation(report,site){
 const nonnegative=value=>Number.isFinite(value)&&value>=0;
 const quantities=rows=>record(rows)&&Object.entries(rows).every(([id,value])=>validInventoryQuantity(id,0)&&nonnegative(value));
 return record(report)&&[report.availableHours,report.extractionHours,report.haulingHours,report.unusedHours,report.tripHours].every(nonnegative)&&
  Object.hasOwn(productionStatus,report.production)&&Object.hasOwn(deliveryStatus,report.delivery)&&
  (report.modifiers===null||record(report.modifiers)&&
   [report.modifiers.productiveKm2,report.modifiers.distanceKm,report.modifiers.area,report.modifiers.distance].every(nonnegative))&&
  record(report.targets)&&Object.entries(report.targets).every(([id,target])=>
   site.resourceTargets.includes(id)&&record(target)&&typeof target.unit==='string'&&
   [target.baseRate,target.lot,target.abundance,target.hours,target.limits?.fieldLots,target.limits?.reserveLots].every(nonnegative)&&
   (target.poolCount===undefined||Number.isSafeInteger(target.poolCount)&&target.poolCount>0)&&
   (target.reserveShare===undefined||nonnegative(target.reserveShare)&&target.reserveShare<=1)&&
   Object.hasOwn(productionStatus,target.status)&&quantities(target.expected)&&quantities(target.actual));
}

function validFoodSupply(supply,day){
 const quantity=n=>Number.isFinite(n)&&n>=0;
 if(!record(supply)||!quantity(supply.expected)||!quantity(supply.peak)||supply.peak<supply.expected||
    !Number.isSafeInteger(supply.workers)||supply.workers<1||!Array.isArray(supply.samples)||
    supply.samples.length>foodLabour.deliveryHistoryDays)return false;
 const last=supply.lastDelivery;
 if(last!==undefined&&(!record(last)||!Number.isSafeInteger(last.day)||last.day<0||last.day>day||
   !Number.isFinite(last.rations)||last.rations<=0))return false;
 let prior=day-foodLabour.deliveryHistoryDays;
 return supply.samples.every(point=>{
  if(!record(point)||!Number.isSafeInteger(point.day)||point.day<=prior||point.day>day||!quantity(point.rations))return false;
  prior=point.day;
  return true;
 });
}

export function validWorksiteActivity(state){
 const labour=state.worksiteLabour;
 if(!record(state.worksiteActivity)||!record(labour)||!Number.isSafeInteger(labour.day)||labour.day<0||labour.day>state.day||
  !record(labour.hours)||Object.entries(labour.hours).some(([id,hours])=>!id||id.length>60||!Number.isFinite(hours)||hours<=0))return false;
 const spending=(rows,housing=false)=>record(rows)&&Object.entries(rows).every(([id,hours])=>id&&
  (id.length<=60||housing&&id.startsWith('housing:')&&id.length<=68)&&Number.isFinite(hours)&&hours>0);
 if(!spending(labour.crews,true)||!spending(labour.idle))return false;
 const {holders}=economicIndex(state);
 const amounts=rows=>record(rows)&&Object.entries(rows).every(([id,amount])=>validInventoryQuantity(id,amount)&&amount>0);
 const fractions=(rows,site,max)=>record(rows)&&Object.entries(rows).every(([id,value])=>
  site.resourceTargets.includes(id)&&Number.isFinite(value)&&value>=0&&value<=max);
 return Object.entries(state.worksiteActivity).every(([id,row])=>{
  const site=holders.get(id);
  return site?.region&&row&&Number.isSafeInteger(row.day)&&row.day>=0&&row.day<=state.day&&
   Object.hasOwn(productionStatus,row.status)&&Object.hasOwn(deliveryStatus,row.delivery)&&
   Number.isFinite(row.efficiency)&&row.efficiency>=0&&row.efficiency<=1&&
   Number.isFinite(row.hoursUsed)&&row.hoursUsed>=0&&
   (row.trip===undefined||record(row.trip)&&validInventoryQuantity(row.trip.good,0)&&
    Number.isFinite(row.trip.duration)&&row.trip.duration>=hauling.loadingHours&&
    (row.trip.ticks===undefined&&row.trip.route===undefined||
     Number.isSafeInteger(row.trip.ticks)&&row.trip.ticks>0&&row.trip.ticks<=loadSize(row.trip.good).ticks&&
     typeof row.trip.route==='string'&&row.trip.route.length<250)&&
    Number.isFinite(row.trip.hours)&&row.trip.hours>0&&row.trip.hours<loadSize(row.trip.good).crew*row.trip.duration)&&
   (row.calculation===undefined||validCalculation(row.calculation,site))&&
   (row.foodSupply===undefined||validFoodSupply(row.foodSupply,row.day))&&
   (row.lastDelivery===undefined||record(row.lastDelivery)&&row.lastDelivery.settlementId===site.settlementId&&
    typeof row.lastDelivery.settlementId==='string'&&Number.isSafeInteger(row.lastDelivery.day)&&
    row.lastDelivery.day>=0&&row.lastDelivery.day<=row.day&&amounts(row.lastDelivery.goods)&&Object.keys(row.lastDelivery.goods).length>0)&&
   amounts(row.output)&&amounts(row.delivered)&&fractions(row.progress,site,1)&&fractions(row.abundance,site,1);
 });
}

// Return the first storage issue we can demonstrate on this local draft.
// One check per field good, including byproducts, never just the headline good.
function blockedTownGood(site,ledger){
 const inventory=ledger.inventory(site);
 for(const id of Object.keys(inventory?.goods??{})){
  const ticks=quantityTicks(id,availableQuantity(inventory,id));
  if(ticks>0&&ledger.deliveryCapacity(site,id,ticks)<ticks)return id;
 }
 return null;
}

// A prior crew matters if it can draw on a required reserve or uses the same
// town's workforce and storage. Walk backwards so transitive dependencies are
// discovered before use. On a cold or crowded graph, bound inspector work and
// publish an explicitly isolated estimate.
function priorShiftCrews(state,world,site,geometry,resources){
 const sites=activeWorksites(state,economicIndex(state));
 const index=sites.findIndex(candidate=>candidate.id===site.id);
 if(index<0)return null;
 const start=state.day%sites.length,prefix=(index-start+sites.length)%sites.length;
 const towns=new Set([site.settlementId]),required=new Map(),earlier=[];
 const spatial=resources&&worksiteSpatial(world,state.stockResolutionM);
 const add=targets=>{
  for(const [id,pools] of targets??[]){
   if(!required.has(id))required.set(id,new Set());
   const keys=required.get(id);
   for(const {key} of pools)keys.add(key);
  }
 };
 add(geometry?.targets);
 let cold=0;
 for(let rank=prefix-1;rank>=0;rank--){
  const candidate=sites[(start+rank)%sites.length];
  const sameTown=towns.has(candidate.settlementId);
  const targetsResource=candidate.resourceTargets?.some(id=>required.has(id));
  if(!sameTown&&!targetsResource)continue;
  let access;
  if(resources&&extractionRecipes.has(candidate.definitionId)){
   access=footprints.get(candidate);
   if(access?.spatial!==spatial||access.resources!==resources||access.revision!==resources.revision||access.stockModel!==state.stockModel){
    if(++cold>2)return null;
    access=footprint(state,world,candidate,resources);
   }
  }
  const shares=targetsResource&&[...required].some(([id,keys])=>access?.targets.get(id)?.some(pool=>keys.has(pool.key)));
  if(!sameTown&&!shares)continue;
  if(earlier.length>=12)return null;
  earlier.push(candidate);
  towns.add(candidate.settlementId);
  add(access?.targets);
 }
 return earlier.reverse();
}

function sharedShiftProjection(current,world,site,geometry,resources){
 let sites=shiftProjections.get(current);
 if(!sites){sites=new WeakMap();shiftProjections.set(current,sites);}
 const previous=sites.get(site);
 if(previous?.world===world&&previous.geometry===geometry)return previous;
 const state={...current,day:current.day+1};
 const crews=priorShiftCrews(state,world,site,geometry,resources);
 const projection={world,geometry,coverage:crews===null?'isolated':'prior-crews',
  state:crews?.length?runExtraction(state,world,null,crews):state};
 sites.set(site,projection);
 return projection;
}

export function shiftForecast(current,world,site,outputGoods){
 const goods=Array.isArray(outputGoods)?outputGoods:[outputGoods];
 const sum=output=>goods.reduce((total,id)=>total+(output[id]??0),0);
 const town=economicIndex(current).holders.get(site.settlementId);
 const workers=current.assignments[site.id]?.workers??0;
 if(!workers||!town)return {baseline:0,expected:0,diagnostic:!town?{kind:'no-trail'}:null,partial:null,coverage:'prior-crews'};
 const resources=world.geography?.resources?.(current);
 const geometry=resources&&productionGeometry(current,world,site,town,resources);
 const {state,coverage}=sharedShiftProjection(current,world,site,geometry,resources);
 const previous=state.worksiteActivity[site.id],delivery=worksiteDeliveryPlan(state,world,site,town);
 const budget=budgetFor(state,labourForDay(state),site,town,workers);
 const simulate=(factor,diagnose)=>{
  const ledger=worksiteLedger(state,world.radius),stocks=stockDraft(state);
  const earlier=haul(site,town,ledger,budget,delivery,previous?.trip);
  const available=budget-earlier.hours;
  const plan=productionPlan(state,world,site,town,workers,available,previous?.progress??{},ledger,stocks,resources,geometry,factor);
  const hours=extractionBudget(site,ledger,plan.candidates,available,delivery.hours);
  let field=null,haulLimited=false;
  const report=extract(site,ledger,stocks,plan,hours,diagnose?(candidate,inventory,cap,potential)=>{
   const whole=Math.floor(potential+EPS);
   if(whole>cap&&fitLots(inventory,candidate.recipe,cap+1)<=cap)field??=candidate.recipe.resourceId;
   // Only infer hauling for a single target: with several targets their
   // remaining hours depend on the other recipes' cut time and field space.
   if(plan.candidates.length===1&&delivery.hours&&hours<budget-EPS&&
    expectedLots(candidate,budget)>Math.min(cap,whole))haulLimited=true;
  }:null);
  if(!diagnose)return {report};
  const blocked=delivery.hours&&blockedTownGood(site,ledger);
  const diagnostic=!delivery.hours?{kind:'no-trail'}:
   blocked?{kind:'town-storage',good:blocked}:
   field||report.status==='storage'?{kind:'field-storage',resourceId:field}:
   haulLimited?{kind:'hauling',tripHours:delivery.hours}:
   report.status==='depleted'?{kind:'depleted'}:null;
  return {report,diagnostic};
 };
 const factor=equipmentFactor(state,site,workers);
 const standard=simulate(1,factor===1),equipped=factor===1?standard:simulate(factor,true);
 const baseline=sum(standard.report.output),expected=sum(equipped.report.output);
 let partial=null;
 if(factor!==1&&expected===baseline)for(const [id,target] of Object.entries(equipped.report.targets)){
  const base=standard.report.targets[id];
  if(!base||!goods.some(id=>Object.hasOwn(target.expected,id))||sum(target.actual)!==sum(base.actual))continue;
  const before=standard.report.progress[id]??0,after=equipped.report.progress[id]??0;
  if(after>before+EPS){partial={resourceId:id,baseline:before,expected:after};break;}
 }
 return {baseline,expected,diagnostic:equipped.diagnostic,partial,coverage};
}
