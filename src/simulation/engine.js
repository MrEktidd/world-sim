import {charterCommand,validCharters} from './settlement-charters.js';
import {reviewDevelopment,validDevelopment} from './development.js';
import {commerceProductionCommand,commercialProductionDay,validCommercialProduction} from './commercial-production.js';
import {issueDomesticGoods,validDomestic} from './domestic.js';
import {militaryCommand,militaryDay,validMilitary} from './military.js';
import {formations} from './military-state.js';
import {administrationCommand,administrationDay,enactCivicHousing,validAdministration} from './administration.js';
import {regionalProgramCommand,validRegionalPrograms} from './regional-programs.js';
import {regionalWorksDay} from './regional-works.js';
import {regionalSeatCommand,validRegionalSeats} from './regional-seats.js';
import {clearCorridorEntity,orderRoad,validCorridors} from './corridors.js';
import {spoilStores,stampPerishables} from './perishables.js';
import {rivalPlanning} from '../definitions/national-economy.js';
import {approveDistributionPlan} from './distribution-plans.js';
import {economicPolicyCommand,validEconomicPolicies} from './economic-policy.js';
import {reviewSettlementRanks,restoreSettlementRanks,validSettlementRanks} from './settlement-rank.js';
import {advanceImmigration,clearRemovedImmigrationDestination,immigrationCommand,initializeImmigration,validImmigration} from './immigration.js';
import {locations,develop,rivalCount} from './rivals.js';
import {civicCommand,civicDay,validCouncil} from './council.js';
import {migrateTimber} from './timber-migration.js';
import {migrateAnimalProducts} from './animal-product-migration.js';
import {equip,reconcileEquipment,replenishEquipment,setEquipmentTarget,validEquipment,wearEquipment} from './equipment.js';
import {sampleFoodOutlook,validFoodOutlook} from './food-outlook.js';
import {researchActions,researchCommand,researchDay,validResearch,migrateResearch,activityLog} from './research.js';
import {cultivationActions,cultivationCommand,repeatFarmDay,validFarmCycles} from './cultivation.js';
import {inventoryId} from './inventory.js';
import {recordEconomicTransactions,migrateEconomicHistory,validEconomicHistory} from './economic-history.js';
import {worksiteDeliveryPlan} from './worksite-route.js';
import {sendFounders} from './founders.js';
import {supplyTrail} from '../world/land-trail.js';
import {advanceTransport,dispatchTransport,equipRouteFrames,transportActions,transportCommand,validTransport} from './transport.js';
import {facilityActions,facilityCommand,facilityDay,protectedConstructionStock,releaseBuildingMaterials,validFacilityJobs} from './production.js';
import {feedSettlements,validFoodState} from './food.js';
import {extractDay,manualWorksiteDelivery,reconcileLabour,reconcileWorksiteActivity,validWorksiteActivity} from './extraction.js';
import {advance,isMonthBoundary} from './clock.js';
import {advancePopulationMonth,initializePopulationDynamics,recordPopulationStaffing,samplePopulationMeals,
 synchronizePopulationDynamics,validPopulationDynamics} from './population.js';
import {reconcileArrivedStaffing,reconcilePopulationStaffing} from './population-staffing.js';
import {defaultMapView,validMapView} from '../game-ui/map-preferences.js';
import {landArea} from '../world/hydrology.js';
import {compactStockRecovery,upgradeAquaticRecovery,upgradeFoodRecovery,validStocks,validStockRecovery,stockKey,stockResolutionFor,validStockModel,legacyStockModel,validStockResolution,DEFAULT_STOCK_RESOLUTION_M} from '../resources/stocks.js';
import {economicIndex,transaction,economicActions,economicCommand,establishEconomy,initialEconomy,nationalEconomy,reconcileEconomy,upgradeEconomy,upgradeInventoryHolds,validEconomy,validLogistics} from './economy.js';
import {seedCohorts} from './demographics.js';
import {scenarios} from '../definitions/scenarios.js';
import {dawn} from '../definitions/dawn.js';
import {claim,settlementPosition} from './foundation.js';
import {applyGeographicCommand,geographicActions,removeEntity,renameGeographicEntity,settlementMetadata,validGeographicState} from './geographic.js';
import {placementTerrain} from '../world/geographic-terrain.js';
import {validPosition} from '../world/operating-region.js';

const name=value=>typeof value==='string'&&value.trim()&&value.length<=60;
const uint=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
export const randomStep=value=>(Math.imul(1664525,value)+1013904223)>>>0;

function identity(seed){
 let random=seed;
 const hex=Array.from({length:4},()=> (random=randomStep(random)).toString(16).padStart(8,'0')).join('');
 return ['wb-'+[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-'),random];
}

// Discard only stranded field stock, then take the normal removal path so
// this releases workers, removes hauling progress, and preserves history.
function abandonWorksite(state,input,world){
 const {holders}=economicIndex(state);
 const site=holders.get(input.id),town=holders.get(site?.settlementId);
 const inventory=site&&state.inventories[inventoryId(site.id)];
 if(!site?.region||site.ownerId!==state.playerId||inventory?.profile!=='field')
  throw Error('Choose an owned worksite with field storage.');
 if(worksiteDeliveryPlan(state,world,site,town).hours>0)
  throw Error('This worksite can still haul its goods. Deliver them before removing it.');
 if(Object.keys(inventory.reservations).length)
  throw Error('Clear the field stock reservations before abandoning it.');
 const goods=Object.entries(inventory.goods);
 if(!goods.length)throw Error('No stranded stock remains. Use Remove worksite instead.');
 const loss=goods.map(([id,amount])=>transaction(state,'withdraw','loss',id,amount,{from:inventory}));
 const {conditions,ages,...emptyField}=inventory;
 const cleared={...state,inventories:{...state.inventories,[inventory.id]:{...emptyField,goods:{}}}};
 const removed=removeEntity(cleared,input,world);
 const {events}=removed;
 const event={...events.at(-1),type:'abandon-worksite',text:site.name+' abandoned. Field stock was lost.'};
 return recordEconomicTransactions({...removed,events:[...events.slice(0,-1),event]},loss);
}

export function command(state,input,world){
 if(state&&input?.type==='rename-entity')return renameGeographicEntity(state,input);
 if(state&&input?.type==='equip-route-frames')return equipRouteFrames(state,input,world);
 if(input?.type==='set-equipment')return equip(state,input,world);
 if(input?.type==='set-equipment-target')return setEquipmentTarget(state,input,world);
 if(input?.requester?.type==='project'&&['equipment:','haul-frames:'].some(prefix=>String(input.requester.id).startsWith(prefix)))throw Error('Return equipment at its worksite.');
 const geographyChanged=geographicActions.has(input?.type)||['remove-entity','abandon-worksite'].includes(input?.type);
 return reconcileEquipment(state,applyCommand(state,input,world),world,geographyChanged);
}
function applyCommand(state,input,world){
 if(state&&input?.type==='military')return militaryCommand(state,input,world,command);
 if(input?.type==='council')return civicCommand(state,input,world,command);
 if(state&&input?.type==='approve-distribution-plan')return approveDistributionPlan(state,world,input,command);
 if(state&&input?.type==='set-charter')return charterCommand(state,input);
 if(state&&input?.type==='apply-civic-housing')return enactCivicHousing(state,input);
 if(state&&input?.type==='regional-program')return regionalProgramCommand(state,world,input,command);
 if(state&&input?.type==='regional-seat')return regionalSeatCommand(state,input);
 if(state&&input?.type==='set-administration')return administrationCommand(state,input);
 if(state&&input?.type==='order-road')return orderRoad(state,input,world,command);
 if(state&&['commerce-production-policy','commerce-export-target'].includes(input?.type))return commerceProductionCommand(state,input);
 if(state&&input?.type==='set-economic-plan')return economicPolicyCommand(state,input);
 if(input?.type==='immigration')return immigrationCommand(state,input,world);
 if(input?.type==='initialize'){
  const stockResolutionM=input.stockResolutionM??DEFAULT_STOCK_RESOLUTION_M;
  const stockModel=input.stockModel??legacyStockModel;
  if(state||!world?.cells||!name(input.id)||!uint(input.seed)||!validStockResolution(stockResolutionM)||
   !validStockModel(stockModel,stockResolutionM)||input.logistics!==undefined&&!validLogistics(input.logistics))throw Error('Invalid campaign initialization.');
  return {version:SIMULATION_VERSION,ageOfExchange:true,populationDynamics:{},foodOutlook:{},research:{},farmCycles:{},facilities:[],transportRoutes:[],mapView:defaultMapView(),stockResolutionM,stockModel:structuredClone(stockModel),removedEntities:[],stocks:{},stockRecovery:{},worksiteActivity:{},worksiteLabour:{day:0,hours:{},crews:{},idle:{}},mode:'dawn',id:input.id,seed:input.seed,random:input.seed,day:0,
   playerId:null,nations:[],settlements:[],owners:{},events:[],rules:dawn,...initialEconomy(input.logistics)};
 }
 if(state&&input?.type==='set-map-view'){
  if(!validMapView(input.view))throw Error('Invalid campaign map preferences.');
  return {...state,mapView:structuredClone(input.view)};
 }
 if(input?.type==='set-resource-stock'&&state){
  const {lon,lat,id,fraction}=input;
  if(!validPosition([lon,lat])||typeof id!=='string')throw Error('Invalid stock position or resource.');
  const resolution=stockResolutionFor(id,state.stockResolutionM,state.stockModel);
  const key=stockKey(lon,lat,world.radius,resolution);
  const stocks={...state.stocks,[key]:{...state.stocks[key],[id]:fraction}};
  if(!validStocks(stocks,state.stockResolutionM,world.radius,state.stockModel))throw Error('Invalid resource stock.');
  const stockRecovery={...state.stockRecovery};
  if(stockRecovery[key]){
   const times={...stockRecovery[key]};
   delete times[id];
   if(Object.keys(times).length)stockRecovery[key]=times;
   else delete stockRecovery[key];
  }
  return {...state,stocks,stockRecovery};
 }
 if(state&&['haul-worksite-goods','deliver-worksite-goods'].includes(input?.type))return manualWorksiteDelivery(state,input,world);
 if(state&&researchActions.has(input?.type))return researchCommand(state,input,world);
 if(state&&cultivationActions.has(input?.type))return cultivationCommand(state,input,world);
 if(state&&input?.type==='send-founders'){
  const next=sendFounders(state,input,world);
  return synchronizePopulationDynamics(state,next,{originId:input.originId,destinationId:input.destinationId});
 }
 if(state&&transportActions.has(input?.type))return reconcileLabour(state,transportCommand(state,input,world,identity,supplyTrail),input);
 if(state&&facilityActions.has(input?.type))return facilityCommand(state,input,world.radius);
 if(state&&economicActions.has(input?.type)){
  let next=economicCommand(state,input,world);
  if(input.type==='update-demographics')next=synchronizePopulationDynamics(state,next);
  return ['assign-workers','reassign-workers','update-demographics'].includes(input.type)?reconcileLabour(state,next,input):next;
 }
 if(state&&(['remove-entity','abandon-worksite'].includes(input?.type)||geographicActions.has(input?.type))){
  if(['remove-entity','abandon-worksite'].includes(input.type)&&state.farmCycles?.[input.id])
   throw Error('Harvest or clear the active crop before removing this farm.');
  if(['remove-entity','correct-entity'].includes(input.type)&&formations(state).some(unit=>unit.homeId===input.id))throw Error('Stand down all formations based here first.');
  if(input.type==='remove-entity'&&(state.council?.missions?.some(m=>m.cargo?.some(p=>p.from===input.id||p.to===input.id))||
   state.council?.contracts?.some(c=>c.from===input.id||c.to===input.id)||state.council?.foreignContracts?.some(c=>c.from===input.id||c.to===input.id)||state.council?.foreignHistory?.some(c=>c.from===input.id||c.to===input.id)))
   throw Error('Close active exchanges and trade agreements before removing this settlement.');
  if(input.type==='correct-entity'&&Object.values(state.corridors??{}).some(row=>row.project&&(row.from===input.id||row.to===input.id)))
   throw Error('A permanent road anchors this settlement to its current site.');
  if(['remove-entity','correct-entity'].includes(input.type)&&state.transportRoutes.some(route=>
   route.originId===input.id||route.destinationId===input.id))
   throw Error('Remove this settlement’s supply routes before moving or removing it.');
  if(input.type==='remove-entity'&&state.regionalPrograms&&Object.values(state.regionalPrograms).some(program=>
   program.scope.some(row=>row.townId===input.id)))throw Error('Revoke this settlement’s regional program before removing it.');
  if(input.type==='remove-entity'&&state.nations.some(nation=>nation.regionalSeats?.some(seat=>seat.townId===input.id)))
   throw Error('Revoke the regional seat before removing this settlement.');
  const changed=input.type==='abandon-worksite'?abandonWorksite(state,input,world):input.type==='remove-entity'?removeEntity(releaseBuildingMaterials(state,input,world.radius),input,world):applyGeographicCommand(state,input,world,identity);
  const destinationChecked=input.type==='remove-entity'?clearRemovedImmigrationDestination(clearCorridorEntity(changed,input.id),input.id):changed;
  const next=reconcileLabour(state,reconcileWorksiteActivity(state,reconcileEconomy(state,destinationChecked),input.id),input);
  return state.settlements===next.settlements?next:synchronizePopulationDynamics(state,next);
 }
 if(input?.type!=='found'||!state)throw Error('Unknown campaign command.');
 if(state.playerId||state.nations.length||state.settlements.length)throw Error('This campaign already has a capital.');
 const {nation,color,capital,cell}=input;
 if(!name(nation)||!name(capital)||typeof color!=='string'||!/^#[a-f0-9]{6}$/i.test(color))
  throw Error('Enter nation and capital names and choose a national color.');
 const {ids}=claim(world,cell,state.rules,state.owners);
 if(input.position!==undefined&&!validPosition(input.position))throw Error('Select a valid founding position.');
 const position=settlementPosition(world.cells,cell,input.position);
 const [playerId,seed]=identity(state.random),[capitalId,random]=identity(seed);
 const settlement=settlementMetadata({id:capitalId,name:capital.trim(),cell,position,stateId:playerId,capital:true,
  cohorts:seedCohorts(state.scenario.population,state.scenario.weights,state.scenario.ageBias),
  housing:Math.round(state.scenario.population*state.scenario.shelterPercent/100),rank:'Encampment'},state.day);
 const country={id:playerId,name:nation.trim(),color,capitalId,knowledge:[...scenarios.get(state.scenario.id).knowledge]};
 let next=initializePopulationDynamics(establishEconomy({...state,populationDynamics:undefined,random,playerId,nations:[country],settlements:[settlement],
  owners:Object.fromEntries(ids.map(id=>[id,playerId])),
  events:[{type:'found',day:state.day,nationId:playerId,settlementId:capitalId,
   text:country.name+' was founded at '+settlement.name+'.'}]},settlement));
 next=initializeImmigration(next);
 const count=rivalCount(world,input.rivals,input.rivalArea);
 if(!count)return next;
 for(const site of locations(world,next,count)){
  const [id,step]=identity(next.random),[townId,random]=identity(step);
  const town=settlementMetadata({...settlement,id:townId,name:site.name+' Vale',cell:site.cell,position:site.position,
   cohorts:{...settlement.cohorts},stateId:id},state.day);
  const rival={id,capitalId:townId,name:site.name,color:site.color,personality:site.personality,knowledge:[...country.knowledge]};
  const owners={...next.owners};
  for(const cell of claim(world,site.cell,state.rules,owners).ids)owners[cell]=id;
  next=establishEconomy({...next,random,owners,nations:[...next.nations,rival],settlements:[...next.settlements,town]},town);
 }
 return initializePopulationDynamics({...next,populationDynamics:undefined});

}

export const SIMULATION_VERSION=27;
export const supportedSimulationVersions=Array.from({length:SIMULATION_VERSION},(_,index)=>index+1);
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const quantity=value=>Number.isSafeInteger(value)&&value>=0;
export function restore(saved,world){
 const legacy=saved?.version===1||saved?.version===2;
 const upgrade=legacy||saved?.version===3;
 const fail=()=>{throw Error('Invalid campaign state, inventory or geography.');};
 let state=saved;
 if(legacy)state={...saved,version:SIMULATION_VERSION,facilities:[],stocks:saved.version===1?{}:saved.stocks};
 else if(saved?.version!==SIMULATION_VERSION&&supportedSimulationVersions.includes(saved?.version))state={...saved,version:SIMULATION_VERSION};
 if(state?.version===SIMULATION_VERSION){
  state={ageOfExchange:true,foodOutlook:{},research:{},mapView:defaultMapView(),stockResolutionM:DEFAULT_STOCK_RESOLUTION_M,removedEntities:[],...state};
  if(saved.version<22)state={...state,stockModel:legacyStockModel};
  if(saved.version<11)state={...state,farmCycles:{}};
  if(saved.version<10)state={...state,transportRoutes:[]};
  if(saved.version<8)state={...state,meals:{},foodDeliveries:{}};
  if(saved.version<6)state={...state,stockRecovery:{},worksiteActivity:{},worksiteLabour:{day:0,hours:{},crews:{},idle:{}}};
  if(saved.version===6&&record(saved.worksiteLabour)&&record(saved.worksiteActivity)){
   const {day,hours}=saved.worksiteLabour;
   const crews=Object.fromEntries(Object.entries(saved.worksiteActivity)
    .filter(([,row])=>row?.day===day&&row.hoursUsed>0).map(([id,row])=>[id,row.hoursUsed]));
   state={...state,worksiteLabour:{day,hours,crews,idle:{}}};
  }
  if(!validMapView(state.mapView))fail();
 }
 if(state?.version!==SIMULATION_VERSION||state.ageOfExchange!==true||state.mode!=='dawn'||!name(state.id)||!uint(state.seed)||!uint(state.random)||
  !quantity(state.day)||![state.nations,state.settlements,state.events].every(Array.isArray)||
  !record(state.owners)||!validStockModel(state.stockModel,state.stockResolutionM)||
  !validStocks(state.stocks,state.stockResolutionM,world?.radius,state.stockModel)||!record(state.rules)||
  !quantity(state.rules.maxCells)||state.rules.maxCells<1||
  !Number.isFinite(state.rules.areaKm2)||state.rules.areaKm2<=0||
  !Number.isFinite(state.rules.millisecondsPerDay)||state.rules.millisecondsPerDay<=0)fail();
 const nations=new Map(),towns=new Map();
 for(const n of state.nations){
  if(!name(n?.id)||!name(n.name)||!/^#[a-f0-9]{6}$/i.test(n.color)||nations.has(n.id))fail();
  nations.set(n.id,n);
 }
 if(state.playerId===null?nations.size>0:!nations.has(state.playerId))fail();
 for(const [cell,id] of Object.entries(state.owners)){
  if(!/^\d+$/.test(cell)||!nations.has(id))fail();
  if(world&&(world.cells.row(Number(cell))<0||!landArea(world.cells.data,world.cells.row(Number(cell)))))fail();
 }
 for(const t of state.settlements){
  if(!name(t?.id)||!name(t.name)||towns.has(t.id)||!nations.has(t.stateId)||!quantity(t.cell)||
   (t.capital||legacy)&&state.owners[t.cell]!==t.stateId||!validPosition(t.position)||typeof t.capital!=='boolean')fail();
  if(t.catchmentKm!==undefined&&(!Number.isFinite(t.catchmentKm)||t.catchmentKm<=0))fail();
  if(world&&world.cells.row(t.cell)<0)fail();
  towns.set(t.id,t);
 }
 for(const n of nations.values()){
  const capital=towns.get(n.capitalId);
  if(!capital?.capital||capital.stateId!==n.id)fail();
 }
 for(const t of towns.values())if(t.capital&&nations.get(t.stateId).capitalId!==t.id)fail();
 let last=-1;
 const founded=new Set();
 for(const event of state.events){
  if(!record(event)||!quantity(event.day)||event.day<last||event.day>state.day||typeof event.text!=='string'||!name(event.type))fail();
  if(event.type==='found'){
   if(founded.has(event.nationId)||nations.get(event.nationId)?.capitalId!==event.settlementId||!towns.has(event.settlementId))fail();
   founded.add(event.nationId);
  }
  last=event.day;
 }
 if(legacy){
  const events=[...state.events];
  const settlements=state.settlements.map(town=>{
   const day=events.find(event=>event.type==='found'&&event.settlementId===town.id)?.day??0;
   let updated=settlementMetadata(town,day);
   if(!world)return updated;
   const site=placementTerrain(world.cells,town.position);
   if(site.terrain==='land'&&site.row===world.cells.row(town.cell))return updated;
   try{
    updated=settlementMetadata({...town,position:settlementPosition(world.cells,town.cell,town.position)},day);
    events.push({type:'correct-entity',day:state.day,entityId:town.id,ownerId:town.stateId,
     previousPosition:town.position,position:updated.position,text:town.name+' · corrected an invalid legacy site.'});
   }catch(error){updated.placementWarning=error.message;}
   return updated;
  });
  state={...state,settlements,events};
 }
 if(saved.version<24)state=migrateAnimalProducts(state);
 if(!validMilitary(state,world)||!validCouncil(state,world)||!validGeographicState(state,world))fail();
 if(upgrade)state=upgradeEconomy(state);
 if(saved?.version===4)state=upgradeInventoryHolds(state);
 if(saved.version<15)state=migrateResearch(state);
 if(saved.version<16)state=migrateTimber(state);
 if(saved.version<25){
  if(!validEconomicHistory(state.economicHistory,state.day,{legacy:true}))fail();
  state={...state,economicHistory:migrateEconomicHistory(state.economicHistory,state.day,state.playerId)};
 }
 if(!validTransport(state)||!validEconomy(state)||!validEquipment(state,world)||!validFacilityJobs(state)||!validFoodState(state)||!validFoodOutlook(state)||!validResearch(state)||!validFarmCycles(state)||!validStockRecovery(state.stockRecovery,state.stocks,state.day)||!validWorksiteActivity(state))fail();
 if(saved.version<13)state=initializePopulationDynamics({...state,populationDynamics:undefined});
 if(!validPopulationDynamics(state)||!validImmigration(state,world))fail();
 if(!validDomestic(state)||!validSettlementRanks(state)||!validEconomicPolicies(state)||!validCommercialProduction(state)||!validCorridors(state)||!validAdministration(state)||!validDevelopment(state)||!validCharters(state)||!validRegionalPrograms(state)||!validRegionalSeats(state))fail();
 state=restoreSettlementRanks(state);
 if(saved.version<8)state=upgradeAquaticRecovery(state);
 return saved.version<14?upgradeFoodRecovery(state):state;
}

export function advanceCampaign(state,days,world,{stopAfterDay,practicalDiscovery=true,profileStage,observeCivic,rivalPlanningInterval=rivalPlanning.interval}={}){
 const configured=Number.isSafeInteger(rivalPlanningInterval)&&rivalPlanningInterval>0?rivalPlanningInterval:rivalPlanning.interval;
 const interval=Math.max(configured,Math.ceil((state.nations.length-1)/rivalPlanning.maxTurnsPerDay));
 const settings={...rivalPlanning,interval,observeCivic};
 return advance(state,days,{
  daily(next){
   const mark=profileStage?(()=>{let start=performance.now();return name=>{const now=performance.now();profileStage(name,now-start);start=now;};})():()=>{};
   next=stampPerishables(spoilStores(next));mark('spoil-and-stamp');
   const slot=1+(next.day-1)%interval;
   for(let i=slot;i<next.nations.length;i+=interval)
    if(next.nations[i].personality)next=develop(next,world,next.nations[i],command,settings,slot,i);
   mark('rival-development');
   next=militaryDay(administrationDay(civicDay(next,world,command),world,command),world,command);
   next=commercialProductionDay(next,world,command);
   next=regionalWorksDay(next,world,command);
   mark('civic-admin-military');
   const activity=practicalDiscovery?activityLog():null;
   const extracted=extractDay(next,world,activity?.record);mark('extraction');
   const delivered=wearEquipment(extracted);mark('tool-wear');
   const arrivals=reconcileArrivedStaffing(delivered,advanceTransport(delivered,world));
   const arrived=recordPopulationStaffing(reconcileLabour(delivered,arrivals.state,{}),arrivals.cuts);
   mark('transport-arrivals');
   const fed=feedSettlements(repeatFarmDay(arrived,world,next.farmCycles??{}),world.radius);
   mark('farm-and-meals');
   let produced=researchDay(samplePopulationMeals(facilityDay(fed,world.radius)),activity?.totals);
   mark('facility-population-research');
   if(isMonthBoundary(next.day)){
    const prior=produced;
    const aged=advancePopulationMonth(prior);
    if(aged.settlements!==prior.settlements){
     const staffed=reconcilePopulationStaffing(aged);
     produced=recordPopulationStaffing(reconcileLabour(prior,staffed.state,{}),staffed.cuts);
    }else produced=aged;
    produced=compactStockRecovery(advanceImmigration(produced,world),world.radius);
    produced=issueDomesticGoods(reviewSettlementRanks(produced,world.radius),world.radius);
    produced=reviewDevelopment(produced,produced.nations.find(nation=>nation.id===produced.playerId));
   }
   mark('monthly');
   produced=replenishEquipment(reconcileEquipment(next,produced,world),world);
   mark('equipment');
   produced=stampPerishables(produced);mark('stamp');
   const dispatched=dispatchTransport(produced,world,protectedConstructionStock(produced,world.radius));mark('dispatch');
   const sampled=sampleFoodOutlook(dispatched,world.radius);mark('outlook');
   return sampled;
  }
 },stopAfterDay);
}

export function processCommands(state,inputs,world){
 return inputs.reduce((current,input)=>command(current,input,world),state);
}

const territoryTotals=new WeakMap();
export function totals(state,world,id=state.playerId,economy=nationalEconomy(state,id)){
 const {population,eligible,assigned,unassigned,towns}=economy;
 let cached=territoryTotals.get(state.owners);
 if(cached?.cells!==world.cells||cached.radius!==world.radius){
  const areas=new Map();
  for(const [cell,owner] of Object.entries(state.owners)){
   const area=landArea(world.cells.data,world.cells.row(Number(cell)))*world.radius**2;
   areas.set(owner,(areas.get(owner)??0)+area);
  }
  cached={cells:world.cells,radius:world.radius,areas};
  territoryTotals.set(state.owners,cached);
 }
 return {population,available:eligible,assigned,unassigned,area:cached.areas.get(id)??0,count:towns.length};
}
