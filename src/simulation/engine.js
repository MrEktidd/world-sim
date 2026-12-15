import {defaultMapView,validMapView} from '../game-ui/map-preferences.js';
import {landArea} from '../world/hydrology.js';
import {validStocks,stockKey,validStockResolution,DEFAULT_STOCK_RESOLUTION_M} from '../resources/stocks.js';
import {validInventoryQuantity} from './quantity.js';
import {dawn} from '../definitions/dawn.js';
import {claim,settlementPosition} from './foundation.js';
import {applyGeographicCommand,geographicActions,removeEntity,settlementMetadata,validGeographicState} from './geographic.js';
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

export function command(state,input,world){
 if(input?.type==='initialize'){
  const stockResolutionM=input.stockResolutionM??DEFAULT_STOCK_RESOLUTION_M;
  if(state||!world?.cells||!name(input.id)||!uint(input.seed)||!validStockResolution(stockResolutionM))throw Error('Invalid campaign initialization.');
  return {version:SIMULATION_VERSION,facilities:[],mapView:defaultMapView(),stockResolutionM,removedEntities:[],stocks:{},mode:'dawn',id:input.id,seed:input.seed,random:input.seed,day:0,
   playerId:null,nations:[],settlements:[],owners:{},events:[],rules:dawn};
 }
 if(state&&input?.type==='set-map-view'){
  if(!validMapView(input.view))throw Error('Invalid campaign map preferences.');
  return {...state,mapView:structuredClone(input.view)};
 }
 if(input?.type==='set-resource-stock'&&state){
  const {lon,lat,id,fraction}=input;
  if(!validPosition([lon,lat]))throw Error('Invalid stock position.');
  const key=stockKey(lon,lat,world.radius,state.stockResolutionM);
  const stocks={...state.stocks,[key]:{...state.stocks[key],[id]:fraction}};
  if(!validStocks(stocks,state.stockResolutionM,world.radius))throw Error('Invalid resource stock.');
  return {...state,stocks};
 }
 if(state&&input?.type==='remove-entity')return removeEntity(state,input,world);
 if(state&&geographicActions.has(input?.type))return applyGeographicCommand(state,input,world,identity);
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
  population:state.rules.population,assigned:0,inventory:{...state.rules.inventory}},state.day);
 const country={id:playerId,name:nation.trim(),color,capitalId};
 return {...state,random,playerId,nations:[country],settlements:[settlement],
  owners:Object.fromEntries(ids.map(id=>[id,playerId])),
  events:[{type:'found',day:state.day,nationId:playerId,settlementId:capitalId,
   text:country.name+' was founded at '+settlement.name+'.'}]};
}

export const SIMULATION_VERSION=3;
export const supportedSimulationVersions=[1,2,SIMULATION_VERSION];
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const quantity=value=>Number.isSafeInteger(value)&&value>=0;
export function restore(saved,world){
 const legacy=saved?.version===1||saved?.version===2;
 const fail=()=>{throw Error('Invalid campaign state, inventory or geography.');};
 let state=legacy?{...saved,version:SIMULATION_VERSION,facilities:[],stocks:saved.version===1?{}:saved.stocks}:saved;
 if(state?.version===SIMULATION_VERSION){
  state={mapView:defaultMapView(),stockResolutionM:DEFAULT_STOCK_RESOLUTION_M,removedEntities:[],...state};
  if(!validMapView(state.mapView))fail();
 }
 if(state?.version!==SIMULATION_VERSION||state.mode!=='dawn'||!name(state.id)||!uint(state.seed)||!uint(state.random)||
  !quantity(state.day)||![state.nations,state.settlements,state.events].every(Array.isArray)||
  !record(state.owners)||!validStocks(state.stocks,state.stockResolutionM,world?.radius)||!record(state.rules)||
  !Number.isFinite(state.rules.workforceFraction)||state.rules.workforceFraction<0||state.rules.workforceFraction>1||
  !quantity(state.rules.population)||!quantity(state.rules.maxCells)||state.rules.maxCells<1||
  !Number.isFinite(state.rules.areaKm2)||state.rules.areaKm2<=0||
  !Number.isFinite(state.rules.millisecondsPerDay)||state.rules.millisecondsPerDay<=0||
  !record(state.rules.inventory)||!Object.entries(state.rules.inventory).every(([id,n])=>validInventoryQuantity(id,n)))fail();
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
   (t.capital||legacy)&&state.owners[t.cell]!==t.stateId||!validPosition(t.position)||typeof t.capital!=='boolean'||
   !quantity(t.population)||!quantity(t.assigned)||t.assigned>Math.floor(t.population*state.rules.workforceFraction)||
   !record(t.inventory)||!Object.entries(t.inventory).every(([id,n])=>validInventoryQuantity(id,n)))fail();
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
 if(!validGeographicState(state,world))fail();
 return state;
}

export function processCommands(state,inputs,world){
 return inputs.reduce((current,input)=>command(current,input,world),state);
}

export function totals(state,world,id=state.playerId){
 const towns=state.settlements.filter(t=>t.stateId===id);
 const population=towns.reduce((sum,t)=>sum+t.population,0);
 const assigned=towns.reduce((sum,t)=>sum+t.assigned,0);
 const available=Math.floor(population*state.rules.workforceFraction);
 let area=0;
 for(const [cell,owner] of Object.entries(state.owners))
  if(owner===id)area+=landArea(world.cells.data,world.cells.row(Number(cell)))*world.radius**2;
 return {population,available,assigned,unassigned:available-assigned,area,count:towns.length};
}
